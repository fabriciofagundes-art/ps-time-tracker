const { createWorkLog, createArtistProfiles, durableId } = require("./core/work-log.js");
const { decodeWorkLog } = require("./core/work-log-schema.js");
const { createSessionTracker } = require("./core/session-tracker.js");
const { connectPhotoshopTimer } = require("./host/photoshop-timer.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { openWorkLogStore, removeWorkLogRecovery } = require("./storage/work-log-store.js");
const { parseAmount, estimateProject, decimalAmount } = require("./core/billing.js");
const { recordedTime, parseCorrectionDuration, validateCorrection } = require("./core/time-corrections.js");
const { openStagePresets, stagesToAdd } = require("./core/stage-presets.js");
const { requestPrivacyChoice, cancelPrivacyChoice } = require("./privacy-dialog.js");

const modes = new Map([["free", "Contínuo"], ["photoshop", "Janela ativa"], ["document", "Documento ativo"]]);
const states = { active: "Contando tempo", "manual-paused": "Pausa manual", "auto-paused": "Pausa automática" };
function clock(ms, exact = false) {
  const duration = BigInt(ms);
  const seconds = duration / 1000n;
  const time = [seconds / 3600n, seconds / 60n % 60n, seconds % 60n]
    .map((part) => String(part).padStart(2, "0")).join(":");
  return exact ? time + "," + String(duration % 1000n).padStart(3, "0") : time;
}

function lastStage(data, artistId) {
  const available = new Set(data.stages.filter((stage) => !stage.archived).map((stage) => stage.id));
  for (let i = data.sessions.length - 1; i >= 0; i--) {
    const session = data.sessions[i];
    if (session.artistId === artistId && available.has(session.stageId)) return session.stageId;
  }
  return available.values().next().value;
}

function stagePolicy(mode, idle) {
  if (!modes.has(mode)) throw new Error("Escolha um modo de registro.");
  const text = idle.trim();
  const seconds = text ? Math.round(Number(text.replace(",", ".")) * 60) : null;
  if (seconds !== null && (!/^\d+(?:[.,]\d+)?$/.test(text) || !Number.isSafeInteger(seconds) || seconds <= 0)) {
    throw new Error("Informe um número de minutos positivo, equivalente a pelo menos um segundo.");
  }
  return { mode, idleAfterSeconds: seconds, autoResumeAfterIdle: seconds !== null };
}

async function showResizeGripper(core, panelId) {
  try {
    if (typeof core?.suppressResizeGripper !== "function") return false;
    await core.suppressResizeGripper({ type: "panel", target: panelId, value: false });
    return true;
  } catch {
    return false;
  }
}

function mountPanel({ photoshop, xmp, cache, requireDocument, synthetic = false, closePrivacy }) {
  const { app } = photoshop;
  const byId = (id) => document.getElementById(id);
  function show(id, visible) {
    const { style } = byId(id);
    const display = visible ? "block" : "none";
    if (style.display !== display) style.display = display;
  }
  const say = (id, text) => { if (byId(id).textContent !== text) byId(id).textContent = text; };
  const active = () => app.documents.length ? app.activeDocument.id : null;
  const entries = new Map();
  const skipped = new Set();
  const inspected = new Map();
  const privacyChecks = new Map();
  const profiles = createArtistProfiles();
  const presets = openStagePresets(cache);
  const modeKey = "pstt.default-mode.v1";
  const artistKey = "pstt.remembered-artist.v1";
  let mode = cache.getItem(modeKey) || "free";
  if (!modes.has(mode)) mode = "free";
  let remembered = null;
  const storedArtist = cache.getItem(artistKey);
  if (storedArtist) {
    remembered = JSON.parse(storedArtist);
    profiles.importArtist(remembered);
  }
  let adapter;
  let tracker;
  let tracking;
  let shownId;
  let formEntry;
  let correctingEntry;
  let presetEntry;
  let presetChoices = [];
  let artistChoices = [];
  let stageChoices = [];
  let summarizedHistory;
  let recordedMs = 0n;
  let correctionPage = null;
  let displayedHistory;
  let displayedPage;
  const pageSize = 10;
  let busy = false;
  let closedNotice = "";
  let settingsOpen = false;
  let disposed = false;
  let actionDone = Promise.resolve();

  function target(id) {
    const doc = requireDocument ? requireDocument(id) : Array.from(app.documents).find((item) => item.id === id);
    if (!doc || doc.id !== id) throw new Error("O documento foi fechado.");
    return doc;
  }

  function choices(id, items, selected, extra) {
    const select = byId(id);
    while (select.firstChild) select.removeChild(select.firstChild);
    const available = extra === undefined ? items : [...items, extra];
    for (const [index, item] of available.entries()) {
      const option = document.createElement("option");
      option.setAttribute("value", String(index));
      option.textContent = item;
      if (index === selected) option.setAttribute("selected", "selected");
      select.appendChild(option);
    }
    select.selectedIndex = selected;
  }

  function artistChoice() { return artistChoices[Number(byId("artist").value)]; }
  function stageChoice() { return stageChoices[Number(byId("stage").value)]; }
  function selectedPreset() { return presetChoices[byId("preset-list").selectedIndex]; }
  function refreshPresetList(selectedName) {
    presetChoices = presets.list();
    const selected = presetChoices.findIndex((item) => item.name === selectedName);
    const index = selected < 0 && presetChoices.length ? 0 : selected;
    choices("preset-list", presetChoices.map(({ name }) => name), index);
    show("preset-options", presetChoices.length > 0);
    if (!presetChoices.length) say("preset-status", "Nenhum preset salvo neste computador.");
  }
  const financeEnabled = (data) => data.projectBudget?.enabled ?? data.billing?.enabled ?? false;
  function billingFields() {
    show("billing-fields", byId("billing-enabled").checked);
    show("apply-billing", byId("billing-enabled").checked || !!formEntry && financeEnabled(formEntry.data));
  }
  function applyBilling(work) {
    if (!byId("billing-enabled").checked) {
      work.setProjectBudget(false);
      return;
    }
    const hourlyCents = parseAmount(byId("document-rate").value);
    const budgetCents = parseAmount(byId("project-budget").value);
    work.setProjectBudget(true, hourlyCents, budgetCents);
    byId("document-rate").value = hourlyCents === null ? "" : decimalAmount(hourlyCents);
    byId("project-budget").value = budgetCents === null ? "" : decimalAmount(budgetCents);
  }
  function showProjectBudget(budget, elapsedMs) {
    const hasValues = budget?.enabled && (budget.hourlyCents !== null || budget.budgetCents !== null);
    show("project-finances", !!hasValues);
    if (!hasValues) return;
    const { costCents, balanceCents } = estimateProject(budget, elapsedMs);
    show("budget-total", budget.budgetCents !== null);
    if (budget.budgetCents !== null) say("budget-total", "Orçamento do projeto · " + decimalAmount(budget.budgetCents));
    show("project-cost", costCents !== null);
    if (costCents !== null) say("project-cost", "Custo estimado · " + decimalAmount(costCents));
    show("budget-status", balanceCents !== null);
    if (balanceCents === null) return;
    if (balanceCents === 0n) say("budget-status", "No limite do orçamento");
    else if (balanceCents > 0n) say("budget-status", "Dentro do orçamento · folga de " + decimalAmount(balanceCents));
    else say("budget-status", "Acima do orçamento · excedente de " + decimalAmount(-balanceCents));
  }
  function stageFields() {
    const stage = stageChoice();
    show("stage-fields", !stage);
    const policy = stage?.policy ?? { mode };
    byId("mode").selectedIndex = [...modes.keys()].indexOf(policy.mode);
    const enabled = policy.idleAfterSeconds != null;
    byId("enable-idle").checked = enabled;
    byId("idle").value = enabled ? String(Number((policy.idleAfterSeconds / 60).toFixed(6))).replace(".", ",") : "5";
  }
  function artistFields(selectedStageId) {
    const artist = artistChoice();
    show("artist-fields", !artist);
    show("remember-fields", !artist || artist.id !== remembered?.id);
    const data = formEntry.work.snapshot();
    stageChoices = data.stages.filter((stage) => !stage.archived || correctingEntry === formEntry);
    const preferred = stageChoices.some((stage) => stage.id === selectedStageId)
      ? selectedStageId : lastStage(data, artist?.id);
    const index = stageChoices.findIndex((stage) => stage.id === preferred);
    choices("stage", stageChoices.map((stage) => stage.name + (stage.archived ? " (arquivada)" : "")),
      index < 0 ? stageChoices.length : index, "Criar etapa…");
    stageFields();
  }
  function populate(entry) {
    formEntry = entry;
    const data = entry.work.snapshot();
    artistChoices = [...data.artists];
    if (remembered && !artistChoices.some((artist) => artist.id === remembered.id)) artistChoices.push(remembered);
    const preferred = artistChoices.findIndex((artist) => artist.id === remembered?.id);
    choices("artist", artistChoices.map((artist, i) => artist.displayName || "Artista " + (i + 1)),
      preferred < 0 ? 0 : preferred, "Adicionar artista…");
    byId("artist-name").value = "";
    byId("stage-name").value = "";
    byId("remember").checked = false;
    byId("billing-enabled").checked = financeEnabled(data);
    const { hourlyCents = null, budgetCents = null } = data.projectBudget ?? {};
    byId("document-rate").value = hourlyCents === null ? "" : decimalAmount(hourlyCents);
    byId("project-budget").value = budgetCents === null ? "" : decimalAmount(budgetCents);
    billingFields();
    artistFields();
  }
  function restore(entry, text) {
    entry.work = createWorkLog({ profiles, documentId: entry.documentId, storedText: text ?? undefined });
    entry.data = entry.work.snapshot();
  }

  function showCorrections(history) {
    const corrections = history?.corrections ?? [];
    const expanded = corrections.length > 0 && correctionPage !== null;
    show("correction-history", corrections.length > 0);
    show("correction-log", expanded);
    if (!corrections.length) return;
    say("toggle-correction-log", expanded ? "Ocultar correções" : "Ver correções (" + corrections.length + ")");
    if (!expanded || (history === displayedHistory && correctionPage === displayedPage)) return;
    displayedHistory = history;
    displayedPage = correctionPage;
    const end = corrections.length - correctionPage * pageSize;
    const items = byId("correction-items");
    while (items.firstChild) items.removeChild(items.firstChild);
    const artists = new Map(history.artists.map(({ id, displayName }) => [id, displayName || "Artista sem nome"]));
    const stages = new Map(history.stages.map(({ id, name }) => [id, name]));
    for (const correction of corrections.slice(Math.max(0, end - pageSize), end).reverse()) {
      const row = document.createElement("p");
      const { deltaMs, artistId, stageId, reason } = correction;
      row.textContent = (deltaMs > 0 ? "+" : "−") + clock(Math.abs(deltaMs), true) + " · "
        + artists.get(artistId) + " · " + stages.get(stageId) + " · " + reason;
      items.appendChild(row);
    }
    show("newer-corrections", correctionPage > 0);
    show("older-corrections", end > pageSize);
  }

  async function write(entry) {
    entry.needsRetry = true;
    closePrivacy?.mark(entry.id);
    await entry.store.checkpoint(tracker ? tracker.checkpoint(entry.work) : entry.work.snapshot());
    entry.needsRetry = false;
    entry.data = entry.work.snapshot();
  }

  function documentHost(id) {
    return createWorkLogXmp({ photoshop, xmp, documentId: id, requireDocument: target, synthetic });
  }

  function checkHistory(id) {
    if (inspected.has(id)) return;
    const preview = { status: "reading", data: null };
    inspected.set(id, preview);
    Promise.resolve().then(() => documentHost(id).read()).then(({ text, saved }) => {
      preview.data = text === null ? null : decodeWorkLog(text);
      preview.status = preview.data ? saved ? "saved" : "pending-save" : "empty";
    }).catch(() => { preview.status = "unreadable"; }).finally(refresh);
  }

  function privacyNotice(id, entry, preview, doc) {
    const check = privacyChecks.get(id);
    if (check) {
      if (check.status === "removed" && doc.saved) {
        check.status = "verifying";
        documentHost(id).privacyStatus().then(({ present, saved }) => {
          if (privacyChecks.get(id) !== check) return;
          if (present) {
            privacyChecks.delete(id);
            closePrivacy?.mark(id);
            inspected.delete(id);
          } else if (saved) {
            check.status = "saved";
            closePrivacy?.cleared(id);
          } else check.status = "removed";
        }).catch(() => { check.status = "unverified"; }).finally(refresh);
      }
      if (check.status === "saved" && !doc.saved) check.status = "removed";
      if (check.status === "saved") return "Remoção do histórico confirmada no PSD salvo.";
      if (check.status === "unverified") return "Não foi possível confirmar a limpeza. Abra a opção de privacidade para conferir.";
      return "Dados apagados do documento aberto. Salve o PSD antes de compartilhar.";
    }
    if (entry?.written || preview?.data) return "Este documento contém dados do tracker. Revise a privacidade antes de compartilhar.";
    if (preview?.status === "unreadable") return "Não foi possível verificar o histórico. Revise a privacidade antes de compartilhar.";
    return "";
  }

  async function reviewPrivacy(id, entry, offerClose = true) {
    const host = documentHost(id);
    const { present, saved: alreadySaved } = await host.privacyStatus();
    if (present) {
      privacyChecks.delete(id);
      closePrivacy?.mark(id);
    } else if (alreadySaved && privacyChecks.has(id)) {
      privacyChecks.set(id, { status: "saved" });
      closePrivacy?.cleared(id);
    }
    const choice = await requestPrivacyChoice({
      name: target(id).name, offerClose, offerErase: present || !!entry?.written, offerCopy: present && offerClose
    });
    if (choice === "copy" && present && offerClose) {
      const copy = await host.duplicateClean();
      privacyChecks.set(copy.id, { status: "removed" });
      closePrivacy?.cleared(copy.id);
      await app.showAlert("A cópia “" + copy.name + "” está sem dados do tracker. Salve essa aba como um novo PSD para entregar.");
      return;
    }
    if (choice === "keep" && offerClose) {
      if (tracking && tracking === entry) await stopTracking(entry);
      const close = () => photoshop.core.executeAsModal(() => target(id).close(),
        { commandName: "Close Photoshop document", interactive: true });
      await (closePrivacy ? closePrivacy.closeWithDisclosure(id, close) : close());
    }
    if (choice !== "erase" || (!present && !entry?.written)) return;
    if (tracking === entry && tracking) {
      tracker.stop();
      tracking = null;
    }
    if (entry) await entry.store.stopPeriodic();
    entries.delete(id);
    inspected.delete(id);
    privacyChecks.delete(id);
    if (correctingEntry === entry) correctingEntry = null;
    if (presetEntry === entry) presetEntry = null;
    formEntry = null;
    const knownId = entry?.documentId;
    const { saved } = await host.erase((portableId) => {
      if (knownId && portableId && portableId !== knownId) throw new Error("O histórico mudou. Abra a opção de privacidade novamente.");
      if (portableId ?? knownId) removeWorkLogRecovery(cache, portableId ?? knownId);
    });
    privacyChecks.set(id, { status: saved ? "saved" : "removed" });
    if (saved) closePrivacy?.cleared(id);
    else closePrivacy?.mark(id);
    return saved ? "saved" : "removed";
  }

  function render() {
    if (disposed || busy) return;
    const activeId = active();
    const timer = tracker?.snapshot();
    const ids = new Set(Array.from(app.documents, (doc) => doc.id));
    for (const id of inspected.keys()) if (!ids.has(id)) inspected.delete(id);
    for (const id of skipped) if (!ids.has(id)) skipped.delete(id);
    for (const id of privacyChecks.keys()) if (!ids.has(id)) privacyChecks.delete(id);
    for (const [id, entry] of entries) {
      if (!ids.has(id)) {
        entry.store.stopPeriodic();
        if (tracking === entry) {
          tracking = null;
          closedNotice = "Documento fechado durante a sessão. A recuperação depende da última cópia local.";
        }
        entries.delete(id);
      }
    }
    const id = tracking?.id ?? activeId;
    const entry = entries.get(id);
    const changed = shownId !== id;
    if (changed) {
      shownId = id;
      formEntry = null;
      correctingEntry = null;
      presetEntry = null;
      correctionPage = null;
      say("error", "");
    }
    if (activeId !== null && !entries.has(activeId)) checkHistory(activeId);
    const preview = inspected.get(id);
    const reviewing = !!entry?.store.recoveryText;
    const setup = !!entry && !tracking && !reviewing;
    show("welcome", id != null && !entry);
    show("skip", id != null && !skipped.has(id));
    show("recovery", reviewing);
    show("setup", setup);
    show("transport", !!tracking);
    show("pause", !!tracking && timer.state !== "manual-paused");
    show("resume", !!tracking && timer.state === "manual-paused");
    show("retry", !!entry?.needsRetry || (!!entry?.written && !tracking && entry.store.status === "pending-save"));
    if (setup && formEntry !== entry) populate(entry);
    if (setup) {
      const correcting = correctingEntry === entry;
      show("tracking-setup", !correcting);
      show("adjust-time", !correcting && !entry.needsRetry);
      show("correction-form", correcting);
      show("stage-presets", !correcting && !entry.needsRetry);
      show("preset-form", !correcting && presetEntry === entry);
      show("save-preset-fields", entry.data.stages.some((stage) => !stage.archived));
      show("idle-fields", byId("enable-idle").checked);
      billingFields();
    }
    const doc = id == null ? null : target(id);
    say("doc-title", doc?.name ?? "Tempo de trabalho");
    show("privacy", !!doc);
    say("privacy-status", doc ? privacyNotice(id, entry, preview, doc) : "");
    show("elapsed", !!tracking);
    if (tracking) say("elapsed", clock(timer.elapsedMs, true));
    let activity = "Abra ou crie um documento para começar.";
    if (doc) activity = skipped.has(id) ? "Acompanhamento desativado neste documento." : "Deseja registrar tempo neste documento?";
    if (doc && !entry && !skipped.has(id)) {
      if (preview?.status === "reading") activity = "Lendo histórico do documento…";
      if (preview?.data) activity = "Deseja iniciar uma nova sessão neste documento?";
      if (preview?.status === "unreadable") activity = "Não foi possível ler o histórico deste documento.";
    }
    if (entry) activity = reviewing ? "Escolha o histórico para continuar." : "Escolha o artista e a etapa da sessão.";
    if (tracking) {
      activity = states[timer.state] + " · " + tracking.attribution;
      if (timer.pauseReasons.includes("inactive")) activity += " · Pausado por inatividade.";
      if (activeId !== id) activity += " · O cronômetro pertence ao documento indicado acima.";
      if (timer.pauseReasons?.includes("foreground-unconfirmed")) activity += " · Aguardando confirmação de foco.";
    }
    say("activity", closedNotice || activity);
    if (entry && !tracking && entry.store.status === "pending-save" && doc.saved && !entry.confirming && !entry.needsRetry
        && !entry.checkedClean) {
      entry.confirming = true;
      entry.checkedClean = true;
      entry.store.confirmSaved().catch((error) => say("error", error.message)).finally(() => { entry.confirming = false; });
    }
    if (entry && !doc.saved) entry.checkedClean = false;
    const history = entry?.data ?? preview?.data;
    const sessions = history?.sessions;
    if (history !== summarizedHistory) {
      summarizedHistory = history;
      recordedMs = history ? recordedTime(history) : 0n;
    }
    const hasHistory = !!(sessions?.length || history?.corrections?.length);
    show("history-summary", hasHistory);
    if (hasHistory) {
      say("history", clock(recordedMs, true));
      say("session-count", sessions.length + (sessions.length === 1 ? " sessão" : " sessões"));
    }
    showCorrections(history);
    showProjectBudget(history?.projectBudget, recordedMs + BigInt(tracking ? timer.elapsedMs : 0));
    if (reviewing) {
      const count = decodeWorkLog(entry.store.recoveryText).sessions.length;
      say("recovery-summary", "Sessões no PSD: " + entry.data.sessions.length + ". Na cópia local: " + count + ".");
    }
    let storageText = preview?.data
      ? preview.status === "saved" && doc.saved ? "Histórico salvo no PSD." : "Histórico no documento aberto."
      : "";
    if (entry) {
      if (entry.needsRetry) storageText = "Gravação pendente. Tente novamente.";
      else if (entry.store.status === "pending-save") storageText = "Histórico no documento. Salve o PSD para gravá-lo no arquivo.";
      else if (entry.store.status === "saved" && doc.saved) storageText = "Histórico salvo no PSD.";
      else if (entry.store.embeddedText) storageText = "O documento contém histórico de trabalho.";
      if (tracking) storageText = "Encerre a sessão e salve o PSD para gravar o tempo completo.";
    }
    say("storage", storageText);
  }

  function refresh() {
    try { render(); } catch (error) { say("error", error.message); }
  }

  async function inspect(id) {
    const host = documentHost(id);
    const { text } = await host.read();
    const documentId = text ? decodeWorkLog(text).documentId : durableId();
    const store = await openWorkLogStore({ documentId, host, cache });
    if (active() !== id) throw new Error("O documento ativo mudou. Selecione o documento desejado.");
    const entry = { id, documentId, store };
    restore(entry, store.embeddedText);
    entries.set(id, entry);
    skipped.delete(id);
  }

  async function start(entry, fromPanelClick) {
    const name = byId("stage-name").value.trim();
    const chosenStage = stageChoice();
    if (!chosenStage && !name) throw new Error("Digite o nome da etapa para iniciar.");
    if (!tracker) {
      adapter = await connectPhotoshopTimer(photoshop, { initialForeground: fromPanelClick ? true : null });
      tracker = createSessionTracker(adapter);
    } else if (fromPanelClick) {
      adapter.confirmForeground();
    }
    if (active() !== entry.id) throw new Error("Selecione novamente o documento para iniciar.");
    target(entry.id);
    const work = cloneWork(entry);
    const artist = artistChoice() ?? profiles.create(byId("artist-name").value.trim() || null);
    work.addArtist(artist.id);
    applyBilling(work);
    const idle = byId("enable-idle").checked ? byId("idle").value.trim() : "";
    if (byId("enable-idle").checked && !idle) throw new Error("Informe após quantos minutos deseja pausar.");
    const policy = stagePolicy(byId("mode").value, idle);
    const stage = chosenStage ?? work.addStage(name, policy);
    if (chosenStage) work.updateStagePolicy(stage.id, policy);
    await tracker.start({ workLog: work, hostDocumentId: entry.id, artistId: artist.id, stageId: stage.id });
    privacyChecks.delete(entry.id);
    entry.work = work;
    entry.attribution = (artist.displayName || "Artista sem nome") + " · " + stage.name;
    tracking = entry;
    formEntry = null;
    entry.written = true;
    entry.store.startPeriodic(() => tracker.checkpoint(work), () => { entry.needsRetry = true; refresh(); });
    await write(entry);
    if (byId("remember").checked) {
      cache.setItem(artistKey, JSON.stringify(artist));
      remembered = artist;
    }
  }

  function cloneWork(entry) {
    return createWorkLog({ documentId: entry.documentId, profiles, storedText: JSON.stringify(entry.work.snapshot()) });
  }

  async function applyCorrection(id, entry) {
    if (!entry || correctingEntry !== entry || tracking || entry.needsRetry || entry.store.recoveryText) return;
    const duration = parseCorrectionDuration(byId("correction-duration").value);
    const reason = byId("correction-reason").value.trim();
    validateCorrection(duration, reason);
    const chosenArtist = artistChoice();
    const chosenStage = stageChoice();
    const name = byId("stage-name").value.trim();
    if (!chosenStage && !name) throw new Error("Digite o nome da etapa para registrar a correção.");
    const work = cloneWork(entry);
    const artist = chosenArtist ?? profiles.create(byId("artist-name").value.trim() || null);
    work.addArtist(artist.id);
    const stage = chosenStage ?? work.addStage(name, { mode });
    work.addManualTime(artist.id, stage.id, duration, reason);
    privacyChecks.delete(id);
    entry.work = work;
    entry.written = true;
    correctingEntry = null;
    formEntry = null;
    correctionPage = 0;
    await write(entry);
    if (byId("remember").checked) {
      cache.setItem(artistKey, JSON.stringify(artist));
      remembered = artist;
    }
  }

  async function stopTracking(entry) {
    tracker.stop();
    await entry.store.stopPeriodic();
    tracking = null;
    await write(entry);
  }

  const actions = {
    inspect,
    privacy: (id, entry) => reviewPrivacy(id, entry),
    skip(id) { skipped.add(id); },
    async leave(id, entry) {
      if (entry.needsRetry) throw new Error("Conclua a gravação pendente antes de sair.");
      entries.delete(id);
      inspected.delete(id);
      skipped.add(id);
      if (correctingEntry === entry) correctingEntry = null;
      if (presetEntry === entry) presetEntry = null;
      formEntry = null;
    },
    async recover(id, entry) {
      restore(entry, entry.store.acceptRecovery());
      entry.written = true;
      await write(entry);
    },
    keep(id, entry) { entry.store.discardRecovery(); },
    "adjust-time"(id, entry) {
      if (!entry || tracking || entry.needsRetry || entry.store.recoveryText) return;
      const selectedStageId = stageChoice()?.id;
      correctingEntry = entry;
      byId("correction-duration").value = "";
      byId("correction-reason").value = "";
      artistFields(selectedStageId);
    },
    "cancel-correction"(id, entry) {
      if (correctingEntry !== entry) return;
      const selectedStageId = stageChoice()?.id;
      correctingEntry = null;
      artistFields(selectedStageId);
    },
    "apply-correction": applyCorrection,
    "stage-presets"(id, entry) {
      if (!entry || tracking || entry.needsRetry || entry.store.recoveryText) return;
      if (presetEntry === entry) {
        presetEntry = null;
        return;
      }
      byId("preset-name").value = "";
      say("preset-status", "");
      refreshPresetList();
      presetEntry = entry;
    },
    "save-preset"(id, entry) {
      if (!entry || presetEntry !== entry || entry.needsRetry) return;
      const name = byId("preset-name").value.trim();
      presets.save(name, entry.data.stages);
      byId("preset-name").value = "";
      refreshPresetList(name);
      say("preset-status", "Preset salvo neste computador.");
    },
    "delete-preset"(id, entry) {
      const selected = selectedPreset();
      if (!entry || presetEntry !== entry || !selected) return;
      presets.remove(selected.name);
      say("preset-status", "Preset excluído.");
      refreshPresetList();
    },
    async "apply-preset"(id, entry) {
      const selected = selectedPreset();
      if (!entry || presetEntry !== entry || !selected || tracking || entry.needsRetry || entry.store.recoveryText) return;
      const stages = stagesToAdd(selected, entry.data.stages);
      if (!stages.length) {
        say("preset-status", "Este PSD já tem as etapas do preset.");
        return;
      }
      const work = cloneWork(entry);
      for (const { name, policy } of stages) work.addStage(name, policy);
      decodeWorkLog(JSON.stringify(work.snapshot()));
      privacyChecks.delete(id);
      entry.work = work;
      entry.written = true;
      formEntry = null;
      await write(entry);
      say("preset-status", "Etapas adicionadas. Salve o PSD para gravá-las.");
    },
    async "apply-billing"(id, entry) {
      if (tracking || !entry || entry.store.recoveryText) return;
      const work = cloneWork(entry);
      applyBilling(work);
      privacyChecks.delete(id);
      entry.work = work;
      entry.written = true;
      await write(entry);
    },
    start(id, entry, event) {
      if (entry && correctingEntry !== entry) return start(entry, event?.isTrusted === true);
    },
    pause() { tracker.pause(); },
    resume() { tracker.resume(); },
    stop(id, entry) { return stopTracking(entry); },
    retry(id, entry) { return entry.needsRetry ? write(entry) : entry.store.confirmSaved(); }
  };
  async function runAction(id, action, event) {
      if (busy || disposed) return;
      busy = true;
      let complete;
      actionDone = new Promise((resolve) => { complete = resolve; });
      closedNotice = "";
      say("error", "");
      try {
        target(id);
        return await action(id, entries.get(id), event);
      } catch (error) {
        say("error", error.message);
      }
      finally { busy = false; complete(); refresh(); }
  }
  for (const [button, action] of Object.entries(actions)) {
    byId(button).addEventListener("click", (event) => {
      const id = shownId;
      const liveId = tracking?.id ?? active();
      if (id == null || id !== liveId || !Array.from(app.documents).some((doc) => doc.id === id)) { refresh(); return; }
      return runAction(id, action, event);
    });
  }
  byId("artist").addEventListener("change", () => artistFields());
  byId("toggle-correction-log").addEventListener("click", () => { correctionPage = correctionPage === null ? 0 : null; refresh(); });
  byId("newer-corrections").addEventListener("click", () => { if (correctionPage > 0) correctionPage -= 1; refresh(); });
  byId("older-corrections").addEventListener("click", () => {
    if (correctionPage !== null && summarizedHistory?.corrections?.length > (correctionPage + 1) * pageSize) correctionPage += 1;
    refresh();
  });
  byId("stage").addEventListener("change", stageFields);
  byId("enable-idle").addEventListener("change", () => show("idle-fields", byId("enable-idle").checked));
  byId("billing-enabled").addEventListener("change", billingFields);
  for (const id of ["document-rate", "project-budget"]) {
    const input = byId(id);
    input.addEventListener("blur", () => {
      try {
        const cents = parseAmount(input.value);
        input.value = cents === null ? "" : decimalAmount(cents);
      } catch {
        // Keep invalid text editable. Applying or starting reports the error.
      }
    });
  }
  byId("forget").addEventListener("click", () => {
    try {
      cache.removeItem(artistKey);
      remembered = null;
      show("forget", false);
      if (formEntry && !tracking) populate(formEntry);
    } catch (error) { say("error", error.message); }
  });
  byId("options").addEventListener("click", () => {
    settingsOpen = !settingsOpen;
    show("settings", settingsOpen);
    show("forget", remembered !== null);
    byId("default-mode").selectedIndex = [...modes.keys()].indexOf(mode);
  });
  byId("save-settings").addEventListener("click", () => {
    const next = byId("default-mode").value;
    if (!modes.has(next)) return;
    try {
      cache.setItem(modeKey, next);
      mode = next;
      if (formEntry) stageFields();
      show("settings", false);
      settingsOpen = false;
    } catch (error) { say("error", error.message); }
  });
  refresh();
  const interval = setInterval(refresh, 750);
  return { refresh, reviewReopened: (id) => runAction(id, (targetId, entry) => reviewPrivacy(targetId, entry, false)), async dispose() {
    disposed = true;
    clearInterval(interval);
    cancelPrivacyChoice();
    await actionDone;
    try {
      if (tracking) {
        const entry = tracking;
        tracker.stop();
        await entry.store.stopPeriodic();
        if (Array.from(app.documents).some((doc) => doc.id === entry.id)) await write(entry);
      }
    } finally { await tracker?.disconnect(); }
  } };
}

module.exports = { mountPanel, lastStage, clock, stagePolicy, showResizeGripper };
