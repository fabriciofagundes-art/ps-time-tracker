const { createWorkLog, createArtistProfiles, durableId } = require("./core/work-log.js");
const { decodeWorkLog } = require("./core/work-log-schema.js");
const { createSessionTracker } = require("./core/session-tracker.js");
const { connectPhotoshopTimer } = require("./host/photoshop-timer.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { openWorkLogStore, removeWorkLogRecovery } = require("./storage/work-log-store.js");
const { parseAmount, estimateProject, decimalAmount } = require("./core/billing.js");
const { recordedTime, parseCorrectionDuration } = require("./core/time-corrections.js");
const { requestPrivacyChoice, cancelPrivacyChoice } = require("./privacy-dialog.js");
const { localRecordDate, historyDate, historyDuration, buildHistoryReport, historyBars, colors, stageTotals, recentWork, clockBands, drawRing, drawBudget, ERASE_HOLD_MS, eraseProgress, slideOffsets, financialIcon, financialStatus, clockViewDuration, CLOCK_DIGIT_REFRESH_MS, tabGeometry, BUDGET_REFRESH_MS, liveBudgetElapsed, ringBandAt, ringHoverFrame } = require("./panel-display.js");

const { mountPomodoro } = require("./pomodoro-panel.js");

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

function mountPanel({ photoshop, xmp, cache, requireDocument, synthetic = false, closePrivacy, chooseImport }) {
  const { app } = photoshop;
  const byId = (id) => document.getElementById(id);
  function show(id, visible, layout = "block") {
    const { style } = byId(id);
    const display = visible ? layout : "none";
    if (style.display !== display) style.display = display;
  }
  function say(id, text) {
    const element = byId(id);
    if (element.textContent !== text) element.textContent = text;
    if (id === "activity" || id === "error") show(id, !!text);
  }
  const fieldIds = ["artist","artist-name","stage","stage-name","mode","idle","document-rate","project-budget","correction-duration","budget-rate","budget-price"];
  const invalidFields = new Set();
  function fieldFailure(field, error) {
    const failure = new Error(typeof error === "string" ? error : error.message);
    failure.fieldId = field;
    return failure;
  }
  function readField(field, read) {
    try { return read(); } catch (error) { throw fieldFailure(field, error); }
  }
  const focusedFields = new Set();
  function updateFieldFrame(field) {
    const picker = ["artist", "stage", "mode"].includes(field);
    const shell = byId(field + "-shell");
    shell.setAttribute?.("class", "text-field-shell" + (picker ? " picker-shell" : "") +
      (focusedFields.has(field) ? " focused" : "") + (invalidFields.has(field) ? " invalid" : ""));
    if (picker) shell.setAttribute?.("aria-invalid", String(invalidFields.has(field)));
  }
  function clearFieldError(field) {
    if (!invalidFields.delete(field)) return;
    say(field + "-error", "");
    show(field + "-error", false);
    byId(field).setAttribute?.("aria-invalid", "false");
    updateFieldFrame(field);
  }
  function clearFieldErrors() {
    for (const field of [...invalidFields]) clearFieldError(field);
  }
  function reportFieldError(error) {
    if (!fieldIds.includes(error.fieldId)) return false;
    const field = error.fieldId;
    invalidFields.add(field);
    byId(field).setAttribute?.("aria-invalid", "true");
    updateFieldFrame(field);
    say(field + "-error", error.message);
    show(field + "-error", true);
    return true;
  }
  const active = () => app.documents.length ? app.activeDocument.id : null;
  const entries = new Map();
  const inspected = new Map();
  const privacyChecks = new Map();
  const profiles = createArtistProfiles();
  let adapter;
  let tracker;
  let tracking;
  let shownId;
  let formEntry;
  let editingEntry;
  let correctingEntry;
  const pickerItems = new Map();
  const pickerRows = new Map();
  let openPicker;
  let pickerHighlight = -1;
  let artistChoices = [];
  let stageChoices = [];
  let summarizedHistory;
  let recordedMs = 0n;
  let totals = new Map();
  let recent = null;
  let clockPage = 0;
  let drawnRing = "";
  let lastClockBands = [];
  let clockSlide;
  let selectedTab = "tracker";
  let pomodoro;
  let budgetSource;
  let historyReportSource;
  let historyReport;
  let historyBarNodes = [];
  let drawnBudget;
  let recoveryDialog;
  let heldErase;
  let eraseAnimation;
  let tooltipBands = [];
  let ringPointer;
  let summaryHover = false;
  let hoverTarget = null;
  let hoverWidths = new Map();
  let hoverAnimation;
  let lastPointerErase = 0;
  let busy = false;
  let closedNotice = "";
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
    pickerItems.set(id, available);
    const menu = byId(id + "-menu");
    while (menu.firstChild) menu.removeChild(menu.firstChild);
    const rows = available.map((label, index) => {
      const row = document.createElement("div");
      row.setAttribute("id", id + "-option-" + index);
      row.setAttribute("role", "option");
      row.setAttribute("class", "picker-option");
      row.setAttribute("aria-selected", String(index === selected));
      row.textContent = label;
      row.addEventListener("click", () => choosePicker(id, index));
      menu.appendChild(row);
      return row;
    });
    pickerRows.set(id, rows);
    if (openPicker === id) closePicker();
    showPickerTitle(id);
  }

  const selectedChoice = (id) => byId(id).selectedIndex;
  function showPickerTitle(id) {
    const index = selectedChoice(id);
    const value = pickerItems.get(id)?.[index];
    show(id + "-placeholder", value === undefined);
    say(id + "-selected", value ?? "");
    show(id + "-selected", value !== undefined);
    for (const [i, row] of (pickerRows.get(id) ?? []).entries()) {
      row.setAttribute("aria-selected", String(i === index));
    }
  }
  function closePicker() {
    if (!openPicker) return;
    const id = openPicker;
    openPicker = undefined;
    pickerHighlight = -1;
    show(id + "-menu", false);
    const shell = byId(id + "-shell");
    shell.setAttribute?.("aria-expanded", "false");
    shell.removeAttribute?.("aria-activedescendant");
  }
  function highlightPicker(index) {
    if (!openPicker) return;
    const id = openPicker;
    const rows = pickerRows.get(id) ?? [];
    if (!rows.length) return;
    pickerHighlight = Math.max(0, Math.min(rows.length - 1, index));
    for (const [i, row] of rows.entries()) row.setAttribute("class", "picker-option" + (i === pickerHighlight ? " highlighted" : ""));
    byId(id + "-shell").setAttribute?.("aria-activedescendant", id + "-option-" + pickerHighlight);
    rows[pickerHighlight].scrollIntoView?.({ block: "nearest" });
  }
  function expandPicker(id) {
    if (busy || disposed || !(pickerItems.get(id)?.length)) return;
    closePicker();
    openPicker = id;
    show(id + "-menu", true);
    byId(id + "-shell").setAttribute?.("aria-expanded", "true");
    highlightPicker(Math.max(0, selectedChoice(id)));
  }
  function choosePicker(id, index) {
    if (busy || disposed || openPicker !== id || !Number.isInteger(index) || index < 0 || index >= (pickerItems.get(id)?.length ?? 0)) return;
    const select = byId(id);
    select.selectedIndex = index;
    closePicker();
    pickerChanged(id);
    byId(id + "-shell").focus?.();
  }
  function pickerChanged(id) {
    clearFieldError(id);
    showPickerTitle(id);
    if (id === "artist") {
      clearFieldError("artist-name"); clearFieldError("stage"); clearFieldError("stage-name");
      artistFields();
    } else if (id === "stage") {
      clearFieldError("stage-name"); clearFieldError("mode"); clearFieldError("idle");
      stageFields();
    }
  }
  function artistChoice() { return artistChoices[selectedChoice("artist")]; }
  function stageChoice() { return stageChoices[selectedChoice("stage")]; }
  function setActionDisabled(id, disabled) {
    const element = byId(id);
    if (element.getAttribute?.("aria-disabled") === String(disabled)) return;
    element.setAttribute?.("aria-disabled", String(disabled));
    element.setAttribute?.("tabindex", disabled ? "-1" : "0");
    if (id === "stop") {
      show("stop-enabled", !disabled);
      show("stop-disabled", disabled);
    } else if (["continue-stage", "new-stage", "adjust-time"].includes(id)) {
      show(id + "-enabled-art", !disabled);
      show(id + "-disabled-art", disabled);
    }
  }
  const money = (cents) => decimalAmount(cents).replace(/\B(?=(\d{3})+,)/g, ".");
  const amount = (value) => parseAmount(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(value.trim())
    ? value.replaceAll(".", "") : value);
  const financeEnabled = (data) => data.projectBudget?.enabled ?? data.billing?.enabled ?? false;
  function billingFields() {
    for (const [toggle, ...inputs] of [["billing-enabled", "document-rate", "project-budget"], ["budget-enabled", "budget-rate", "budget-price"]]) {
      const enabled = byId(toggle).checked;
      for (const input of inputs) {
        byId(input).disabled = !enabled;
      }
    }
  }
  function applyBilling(work, [toggle, rate, price] = ["billing-enabled", "document-rate", "project-budget"]) {
    if (!byId(toggle).checked) {
      work.setProjectBudget(false);
      return;
    }
    const hourlyCents = readField(rate, () => amount(byId(rate).value));
    const budgetCents = readField(price, () => amount(byId(price).value));
    work.setProjectBudget(true, hourlyCents, budgetCents);
    byId(rate).value = hourlyCents === null ? "" : money(hourlyCents);
    byId(price).value = budgetCents === null ? "" : money(budgetCents);
  }
  function showProjectBudget(budget, elapsedMs) {
    const hasValues = budget?.enabled && (budget.hourlyCents !== null || budget.budgetCents !== null);
    show("project-finances", !!hasValues);
    if (!hasValues) {
      drawnBudget = undefined;
      return "";
    }
    const { costCents, balanceCents } = estimateProject(budget, elapsedMs);
    show("budget-total", budget.budgetCents !== null);
    if (budget.budgetCents !== null) say("budget-total", "Orçamento do projeto · " + decimalAmount(budget.budgetCents));
    show("project-cost", costCents !== null);
    if (costCents !== null) say("project-cost", "Custo estimado · " + decimalAmount(costCents));
    show("budget-status", balanceCents !== null);
    show("budget-chart", balanceCents !== null);
    if (balanceCents === null) {
      drawnBudget = undefined;
      return "sem orçamento para comparar";
    }
    const signature = budget.budgetCents + ":" + costCents;
    if (selectedTab === "budget" && drawnBudget !== signature) {
      const { budgetY, costY } = drawBudget(byId("chart-plot"), budget.budgetCents, costCents);
      byId("chart-budget-value").style.top = (budgetY + 2) + "px";
      byId("chart-cost-value").style.top = (costY + 2) + "px";
      say("chart-budget-value", money(budget.budgetCents));
      say("chart-cost-value", money(costCents));
      drawnBudget = signature;
    }
    const status = financialStatus(budget.budgetCents, costCents);
    const title = status[0].toUpperCase() + status.slice(1);
    const detail = balanceCents > 0n ? " · folga de " + decimalAmount(balanceCents)
      : balanceCents < 0n ? " · excedente de " + decimalAmount(-balanceCents) : "";
    say("budget-status", title + detail);
    return status;
  }

  function refreshLiveBudget() {
    if (disposed || busy || !tracking || selectedTab !== "budget" || !adapter) return;
    try {
      const history = tracking.data;
      if (!history) return;
      const timer = adapter.peekElapsed();
      const elapsed = liveBudgetElapsed(timer, tracking.id,
        history === summarizedHistory ? recordedMs : recordedTime(history));
      if (elapsed === null) return;
      // Same committed settings and cost arithmetic as the full refresh,
      // without touching forms, other plots, host APIs or metadata.
      showProjectBudget(history.projectBudget, elapsed);
    } catch (error) {
      say("error", error.message);
      // Do not mark a failed draw as complete; the next sample retries.
    }
  }


  function historyNode(parent, tag, className, content, role) {
    const node = document.createElement(tag);
    if (className) node.setAttribute("class",className);
    if (role) node.setAttribute("role",role);
    if (content !== undefined) node.textContent = content;
    parent.appendChild(node);
    return node;
  }
  function clearChildren(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function historyExact(ms) {
    const n = BigInt(ms);
    return (n < 0n ? "−" : "") + clock(n < 0n ? -n : n, true);
  }
  function renderHistory(data, timer) {
    if (!data) return;
    if (historyReportSource !== data) {
      const report = buildHistoryReport(data);
      const legend = byId("history-legend"), chart = byId("history-bars"), records = byId("history-record-rows");
      clearChildren(legend); clearChildren(chart); clearChildren(records);
      for (const artist of report.artists) {
        const item = historyNode(legend,"div","history-legend-item");
        const dot = historyNode(item,"span","history-legend-dot");
        dot.style.backgroundColor = artist.color;
        dot.setAttribute("aria-hidden","true");
        historyNode(item,"span","history-legend-name",artist.name);
      }
      historyBarNodes = historyBars(report).map((row,index)=>{
        const section = historyNode(chart,"div","history-bar-row"+(index===0?" history-total":""));
        const head = historyNode(section,"div","history-bar-head");
        historyNode(head,"span","history-bar-name",row.name);
        const duration = historyNode(head,"span","history-bar-duration");
        if (index===0) duration.setAttribute("id","history-total-value");
        const bar = historyNode(section,"div","history-bar");
        bar.setAttribute("aria-hidden","true");
        const segments = report.artists.map(artist=>{
          const node = historyNode(bar,"div","history-bar-segment");
          node.style.backgroundColor = artist.color;
          return node;
        });
        return {section,duration,segments};
      });
      for (const row of report.rows) {
        const node = historyNode(records,"div","history-record",undefined,"row");
        node.setAttribute("aria-label",(row.kind==="manual"?"Ajuste de tempo, ":"Sessão, ")+
          row.artist+", "+(row.date?historyDate(row.date):"data não registrada")+", "+row.stage+", "+historyExact(row.ms));
        historyNode(node,"span","history-cell history-artist",row.artist,"cell");
        historyNode(node,"span","history-cell history-date",historyDate(row.date),"cell");
        historyNode(node,"span","history-cell history-stage",row.stage,"cell");
        historyNode(node,"span","history-cell history-time",historyDuration(row.ms),"cell");
      }
      historyReport = report;
      historyReportSource = data;
    }
    const live = tracking && timer && timer.documentId === tracking.id &&
      ["active","manual-paused","auto-paused"].includes(timer.state) ? {
        artistId:tracking.artist.id,stageId:tracking.stage.id,elapsedMs:timer.elapsedMs
      } : null;
    for (const [index,row] of historyBars(historyReport,live).entries()) {
      const view = historyBarNodes[index];
      const duration = historyDuration(row.total);
      if (view.duration.textContent !== duration) view.duration.textContent = duration;
      view.section.setAttribute("aria-label",row.name+", "+historyExact(row.total)+": "+
        row.segments.map((segment,i)=>historyReport.artists[i].name+" "+historyExact(segment.ms)).join(", "));
      for (const [i,segment] of row.segments.entries()) {
        const width = segment.percent.toFixed(6)+"%";
        if (view.segments[i].style.width !== width) view.segments[i].style.width = width;
      }
    }
    show("history-active-row",!!live,"flex");
    if (live) {
      const artist = historyReport.artists.find(a=>a.id===live.artistId)?.name ?? tracking.artist.displayName ?? "Artista sem nome";
      say("history-active-artist",artist);
      say("history-active-date",historyDate(tracking.sessionDate));
      say("history-active-stage",tracking.stage.name);
      say("history-active-time",historyDuration(live.elapsedMs));
      byId("history-active-row").setAttribute("aria-label","Sessão em andamento, "+artist+", "+
        historyDate(tracking.sessionDate)+", "+tracking.stage.name+", "+historyExact(live.elapsedMs));
      byId("history-active-time").setAttribute("aria-label",historyExact(live.elapsedMs));
    }
    show("history-empty",!live && historyReport.rows.length===0);
  }

  function displayedDuration(timer) {
    return tracking ? clockViewDuration(clockPage, timer.elapsedMs, totals.get(tracking.stage.id) ?? 0n, recordedMs) : recordedMs;
  }
  function showClockDigits(duration, exactLabel = false) {
    const [hours, minutes, seconds] = clock(duration).split(":");
    const changed = byId("clock-hours").textContent !== hours ||
      byId("clock-minutes").textContent !== minutes || byId("clock-seconds").textContent !== seconds;
    if (changed) {
      say("clock-hours", hours);
      say("clock-minutes", minutes);
      say("clock-seconds", seconds);
    }
    if (changed || exactLabel) {
      byId("clock-view").setAttribute?.("aria-label", "Tempo de trabalho " + clock(duration, true));
    }
  }
  function refreshClockDigits() {
    // No rendering of forms, graphs, no persistence and no host document
    // enumeration on this fast path. The outgoing slide remains a snapshot.
    if (disposed || busy || !tracking || selectedTab !== "tracker" || !adapter) return;
    try {
      const timer = adapter.peekElapsed();
      if (timer.documentId !== tracking.id || !["active", "manual-paused", "auto-paused"].includes(timer.state)) return;
      showClockDigits(displayedDuration(timer));
    } catch {
      // The regular refresh retains error reporting and host reconciliation.
    }
  }
  function showClock(history, timer, hasHistory) {
    const live = tracking ? BigInt(timer.elapsedMs) : 0n;
    const currentStage = tracking?.stage.id;
    const session = tracking && clockPage === 0;
    const stage = tracking && clockPage === 1;
    say("clock-label", session ? "Esta sessão" : stage ? tracking.stage.name : "Tempo total");
    showClockDigits(displayedDuration(timer), true);
    show("clock-previous", !!tracking, "flex");
    show("clock-next", !!tracking, "flex");
    if (!tracking && !hasHistory) return;
    const bands = session ? [] : clockBands(history.stages, totals, currentStage, live);
    const visibleBands = stage ? bands.filter(({ id }) => id === currentStage) : bands;
    if (!visibleBands.some(({ time }) => time > 0n)) {
      visibleBands.push({ time: 1n, color: stage ? visibleBands[0]?.color ?? colors[0] : "#b3b3b3", thick: !!stage });
    }
    lastClockBands = visibleBands;
    tooltipBands = !session && !stage ? visibleBands : [];
    updateRingTooltip();
    paintClockRing(visibleBands);
  }
  function paintClockRing(bands) {
    const widths = summaryHover ? hoverWidths : new Map();
    const signature = bands.map(({ id, time, color, thick }) =>
      [bands.length === 1 ? 1 : time, color, thick, widths.get(id) ?? 5].join(":")).join(";");
    if (signature === drawnRing) return;
    try {
      drawRing(byId("clock-ring"), bands, widths);
      drawnRing = signature;
    } catch { /* The numeric clock is independent of graphics support. */ }
  }
  function stageFields() {
    const stage = stageChoice();
    show("stage-fields", selectedChoice("stage") === stageChoices.length);
    const policy = stage?.policy;
    choices("mode", [...modes.values()], [...modes.keys()].indexOf(policy?.mode));
    const enabled = policy ? policy.idleAfterSeconds != null : true;
    byId("enable-idle").checked = enabled;
    byId("idle").value = policy?.idleAfterSeconds ? String(Number((policy.idleAfterSeconds / 60).toFixed(6))) : "3";
  }
  function artistFields(selectedStageId, newStage = false) {
    const artist = artistChoice();
    show("artist-fields", selectedChoice("artist") === artistChoices.length);
    const data = formEntry.work.snapshot();
    stageChoices = data.stages.filter((stage) => !stage.archived || correctingEntry === formEntry);
    const preferred = stageChoices.some((stage) => stage.id === selectedStageId)
      ? selectedStageId : lastStage(data, artist?.id);
    const index = stageChoices.findIndex((stage) => stage.id === preferred);
    choices("stage", stageChoices.map((stage) => stage.name + (stage.archived ? " (arquivada)" : "")),
      newStage ? stageChoices.length : index, "Criar etapa…");
    stageFields();
  }
  function populate(entry, newStage = false) {
    formEntry = entry;
    const data = entry.work.snapshot();
    artistChoices = [...data.artists];
    const last = recentWork(data);
    const preferred = artistChoices.findIndex((artist) => artist.id === last?.artistId);
    choices("artist", artistChoices.map((artist, i) => artist.displayName || "Artista " + (i + 1)),
      preferred, "Adicionar artista…");
    byId("artist-name").value = "";
    byId("stage-name").value = "";
    byId("billing-enabled").checked = financeEnabled(data);
    const { hourlyCents = null, budgetCents = null } = data.projectBudget ?? {};
    byId("document-rate").value = hourlyCents === null ? "" : money(hourlyCents);
    byId("project-budget").value = budgetCents === null ? "" : money(budgetCents);
    billingFields();
    artistFields(last?.stageId, newStage);
  }
  function restore(entry, text) {
    entry.work = createWorkLog({ profiles, documentId: entry.documentId, storedText: text ?? undefined });
    entry.data = entry.work.snapshot();
  }

  async function write(entry) {
    entry.needsRetry = true;
    closePrivacy?.mark(entry.id);
    try {
      await entry.store.checkpoint(tracker ? tracker.checkpoint(entry.work) : entry.work.snapshot());
    } catch (error) {
      if (!entry.retried) entry.retryAfter = Date.now() + 1600;
      throw error;
    }
    entry.needsRetry = false;
    entry.retried = false;
    entry.retryAfter = null;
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

  async function reviewPrivacy(id, entry, confirmedChoice) {
    const host = documentHost(id);
    const { present, saved: alreadySaved } = await host.privacyStatus();
    if (present) {
      privacyChecks.delete(id);
      closePrivacy?.mark(id);
    } else if (alreadySaved && privacyChecks.has(id)) {
      privacyChecks.set(id, { status: "saved" });
      closePrivacy?.cleared(id);
    }
    const choice = confirmedChoice ?? await requestPrivacyChoice({
      name: target(id).name, offerErase: present || !!entry?.written
    });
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
    formEntry = null;
    editingEntry = null;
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
    if (shownId !== id) {
      cancelClockSlide();
      lastClockBands = [];
      cancelErase();
      closePicker();
      clearRingTooltip();
      clearFieldErrors();
      shownId = id;
      formEntry = null;
      editingEntry = null;
      correctingEntry = null;
      clockPage = 0;
      budgetSource = undefined;
      historyReportSource = undefined;
      selectTab("tracker");
      say("error", "");
    }
    if (activeId !== null && !entries.has(activeId)) checkHistory(activeId);
    const preview = inspected.get(id);
    const history = entry?.data ?? preview?.data;
    const sessions = history?.sessions;
    const hasHistory = !!(sessions?.length || history?.corrections?.length);
    if (!tracking && !entry && !hasHistory && preview && !preview.preparing
        && ["empty", "saved", "pending-save"].includes(preview.status)) {
      preview.preparing = true;
      inspect(id).catch((error) => {
        preview.preparing = false;
        if (active() !== id) return;
        preview.status = "unreadable";
        say("error", error.message);
      }).finally(refresh);
    }
    if (history !== summarizedHistory) {
      summarizedHistory = history;
      recordedMs = history ? recordedTime(history) : 0n;
      totals = history ? stageTotals(history) : new Map();
      recent = history ? recentWork(history) : null;
    }
    const editing = !!entry && !tracking && (!hasHistory || editingEntry === entry || correctingEntry === entry);
    const summary = hasHistory && !tracking && !editing;
    if (summaryHover !== summary) {
      clearRingTooltip();
      summaryHover = summary;
    }
    if (!summary && heldErase) cancelErase();
    if (!tracking && !summary) clearRingTooltip();
    const correcting = editing && correctingEntry === entry;
    const layout = tracking ? "running" : summary ? "summary" : correcting ? "correction" : "home";
    byId("panel-scroll").setAttribute?.("class", layout + (byId("error").textContent ? " error" : ""));
    if (!tracking && selectedTab !== "tracker") selectTab("tracker");
    show("panel-tabs", !!tracking, "flex");
    pomodoro?.refresh();
    if (tracking) onPanelResize();
    if (!editing) closePicker();
    show("setup", editing);
    show("transport", !!tracking, "flex");
    show("pause", !!tracking && timer.state !== "manual-paused", "flex");
    show("resume", !!tracking && timer.state === "manual-paused", "flex");
    setActionDisabled("stop", timer?.state !== "manual-paused");
    if (editing && formEntry !== entry) populate(entry);
    if (editing) {
      show("tracking-setup", !correcting);
      show("correction-form", correcting);
      show("import-record", !!chooseImport && !hasHistory && preview?.status === "empty" && !entry.written, "flex");
      show("privacy-warning", !correcting);
      byId("idle").disabled = !byId("enable-idle").checked;
    }
    const doc = id == null ? null : target(id);
    say("doc-title", doc?.name ?? "");
    say("doc-subtitle", tracking ? tracking.artist.displayName || "Artista sem nome" : correcting ? "Adicionar tempo"
      : editing && hasHistory ? "Nova etapa" : summary ? "Histórico de registro encontrado"
      : editing ? "Nenhum registro encontrado" : "");
    const privacy = doc ? privacyNotice(id, entry, preview, doc) : "";
    say("privacy-status", privacy);
    const erased = privacyChecks.has(id);
    show("privacy-warning-default", !erased, "flex");
    show("privacy-warning-result", erased, "inline");
    say("privacy-warning-result", erased ? privacy : "");
    show("elapsed", !!tracking);
    if (tracking) say("elapsed", clock(timer.elapsedMs, true));
    let activity = "";
    if (!doc) activity = "Abra ou crie um documento para começar.";
    else if (preview?.status === "unreadable") activity = "Não foi possível ler o histórico deste documento.";
    else if (preview?.status === "reading") activity = "Lendo histórico do documento…";
    if (tracking && timer.state === "auto-paused") {
      activity = states[timer.state];
      if (timer.pauseReasons.includes("inactive")) activity += " · Pausado por inatividade.";
      if (activeId !== id) activity += " · O cronômetro pertence ao documento indicado acima.";
      if (timer.pauseReasons.includes("foreground-unconfirmed")) activity += " · Aguardando confirmação de foco.";
    }
    say("activity", closedNotice || activity);
    if (entry && !tracking && entry.store.status === "pending-save" && doc.saved && !entry.confirming && !entry.needsRetry
        && !entry.checkedClean) {
      entry.confirming = true;
      entry.checkedClean = true;
      entry.store.confirmSaved().catch((error) => say("error", error.message)).finally(() => { entry.confirming = false; });
    }
    if (entry && !doc.saved) entry.checkedClean = false;
    if (entry?.retryAfter && Date.now() >= entry.retryAfter && id === activeId) {
      entry.retryAfter = null;
      entry.retried = true;
      void runAction(id, () => write(entry));
    }
    show("history-summary", summary);
    if (!tracking && clockSlide) cancelClockSlide();
    show("clock-view", !!tracking || summary);
    show("session-info", !!tracking || summary);
    if ((tracking || summary) && selectedTab === "tracker") showClock(history, timer, hasHistory);
    if (tracking && selectedTab === "history") renderHistory(history, timer);
    if (hasHistory) {
      say("history", clock(recordedMs, true));
      say("session-count", sessions.length + (sessions.length === 1 ? " sessão" : " sessões"));
    }
    const lastStage = history?.stages.find((stage) => stage.id === recent?.stageId);
    const lastArtist = history?.artists.find((artist) => artist.id === recent?.artistId);
    setActionDisabled("continue-stage", !lastStage || lastStage.archived || !!entry?.needsRetry);
    setActionDisabled("adjust-time", !!entry?.needsRetry);
    setActionDisabled("new-stage", !!entry?.needsRetry);
    const budget = history?.projectBudget;
    const finance = showProjectBudget(budget, recordedMs + BigInt(tracking ? timer.elapsedMs : 0));
    if (history !== budgetSource) {
      budgetSource = history;
      byId("budget-enabled").checked = !!history && financeEnabled(history);
      byId("budget-rate").value = budget?.hourlyCents != null ? money(budget.hourlyCents) : "";
      byId("budget-price").value = budget?.budgetCents != null ? money(budget.budgetCents) : "";
    }
    billingFields();
    byId("budget-enabled").disabled = !!tracking && activeId !== id;
    if (byId("budget-enabled").disabled) {
      byId("budget-rate").disabled = true;
      byId("budget-price").disabled = true;
    }
    if (tracking || summary) {
      const policy = tracking?.stage.policy ?? lastStage?.policy;
      say("session-info-label", tracking ? "Informações da sessão" : recent?.timed ? "Informações da última sessão" : "Última inclusão de tempo");
      show("session-person", summary && !!lastArtist);
      show("session-stage", summary && !!lastStage);
      show("session-duration", summary && !!recent);
      say("session-person", lastArtist?.displayName || "Artista sem nome");
      say("session-stage", lastStage?.name ?? "");
      say("session-duration", recent ? clock(recent.elapsedMs) : "");
      say("session-mode", modes.get(policy?.mode) ?? "");
      show("session-idle", !!policy);
      say("session-idle-value", policy?.idleAfterSeconds == null ? "desativado"
        : String(Number((policy.idleAfterSeconds / 60).toFixed(3))).replace(".", ",") + " min");
      show("session-financial", !!finance);
      const icon = financialIcon(finance);
      say("financial-indicator", icon);
      show("financial-indicator", !!icon, "inline");
      say("financial-result", finance);
    }
    let storageText = preview?.data
      ? preview.status === "saved" && doc.saved ? "Histórico salvo no PSD." : "Histórico no documento aberto."
      : "";
    if (entry) {
      if (entry.needsRetry) storageText = "Gravação pendente. Aguarde a verificação dos dados.";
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
    if (entries.has(id)) return entries.get(id);
    const host = documentHost(id);
    const { text } = await host.read();
    const documentId = text ? decodeWorkLog(text).documentId : durableId();
    const store = await openWorkLogStore({ documentId, host, cache });
    if (active() !== id) throw new Error("O documento ativo mudou. Selecione o documento desejado.");
    const entry = { id, documentId, store };
    restore(entry, store.embeddedText);
    entries.set(id, entry);
    return entry;
  }

  async function resolveRecovery(entry) {
    if (!entry.store.recoveryText) return true;
    const count = decodeWorkLog(entry.store.recoveryText).sessions.length;
    say("recovery-summary", "Sessões no PSD: " + entry.data.sessions.length + ". Na cópia local: " + count + ".");
    const dialog = byId("recovery-dialog");
    recoveryDialog = dialog;
    let choice;
    try {
      choice = await dialog.uxpShowModal({ title: "PS Time Tracker", resize: "none", size: { width: 400, height: 180 } });
    } finally { recoveryDialog = null; }
    if (active() !== entry.id || disposed) return false;
    if (choice === "recover") {
      restore(entry, entry.store.acceptRecovery());
      entry.written = true;
      await write(entry);
    } else if (choice === "keep") entry.store.discardRecovery();
    else return false;
    return true;
  }

  async function start(entry, fromPanelClick, previous) {
    const work = cloneWork(entry);
    let artist;
    let stage;
    if (previous) {
      artist = entry.data.artists.find(({ id }) => id === previous.artistId);
      stage = entry.data.stages.find(({ id, archived }) => id === previous.stageId && !archived);
      if (!artist || !stage) throw new Error("Escolha uma etapa disponível para continuar.");
    } else {
      const name = byId("stage-name").value.trim();
      const chosenStage = stageChoice();
      if (!chosenStage && !name) throw fieldFailure(selectedChoice("stage") === stageChoices.length ? "stage-name" : "stage",
        selectedChoice("stage") === stageChoices.length ? "Digite o nome da etapa para iniciar." : "Escolha ou crie uma etapa para iniciar.");
      artist = artistChoice() ?? profiles.create(byId("artist-name").value.trim() || null);
      work.addArtist(artist.id);
      applyBilling(work);
      const idle = byId("enable-idle").checked ? byId("idle").value.trim() : "";
      if (byId("enable-idle").checked && !idle) throw fieldFailure("idle", "Informe após quantos minutos deseja pausar.");
      const mode = [...modes.keys()][selectedChoice("mode")];
      const policy = readField(modes.has(mode) ? "idle" : "mode", () => stagePolicy(mode, idle));
      stage = chosenStage ? { ...chosenStage, policy } : work.addStage(name, policy);
      if (chosenStage) work.updateStagePolicy(stage.id, policy);
    }
    if (!tracker) {
      adapter = await connectPhotoshopTimer(photoshop, { initialForeground: fromPanelClick ? true : null });
      tracker = createSessionTracker(adapter);
    } else if (fromPanelClick) {
      adapter.confirmForeground();
    }
    if (active() !== entry.id) throw new Error("Selecione novamente o documento para iniciar.");
    target(entry.id);
    const date = localRecordDate();
    await tracker.start({ workLog: work, hostDocumentId: entry.id, artistId: artist.id, stageId: stage.id, date });
    entry.sessionDate = date;
    privacyChecks.delete(entry.id);
    entry.work = work;
    entry.artist = artist;
    entry.stage = stage;
    tracking = entry;
    clockPage = 0;
    editingEntry = null;
    formEntry = null;
    entry.written = true;
    entry.store.startPeriodic(() => tracker.checkpoint(work), () => { entry.needsRetry = true; refresh(); });
    await write(entry);
  }

  function cloneWork(entry) {
    return createWorkLog({ documentId: entry.documentId, profiles, storedText: JSON.stringify(entry.work.snapshot()) });
  }

  async function applyCorrection(id, entry) {
    if (!entry || correctingEntry !== entry || tracking || entry.needsRetry || entry.store.recoveryText) return;
    const duration = readField("correction-duration", () => parseCorrectionDuration(byId("correction-duration").value));
    const chosenArtist = artistChoice();
    const chosenStage = stageChoice();
    const name = byId("stage-name").value.trim();
    if (!chosenStage && !name) throw fieldFailure(selectedChoice("stage") === stageChoices.length ? "stage-name" : "stage",
      selectedChoice("stage") === stageChoices.length ? "Digite o nome da etapa para adicionar tempo." : "Escolha ou crie uma etapa para adicionar tempo.");
    const work = cloneWork(entry);
    const artist = chosenArtist ?? profiles.create(byId("artist-name").value.trim() || null);
    work.addArtist(artist.id);
    const stage = chosenStage ?? work.addStage(name, { mode: "free" });
    work.addManualTime(artist.id, stage.id, duration, "Inclusão manual", localRecordDate());
    privacyChecks.delete(id);
    entry.work = work;
    entry.written = true;
    correctingEntry = null;
    editingEntry = null;
    formEntry = null;
    await write(entry);
  }

  async function stopTracking(entry) {
    tracker.stop();
    await entry.store.stopPeriodic();
    tracking = null;
    await write(entry);
  }

  const actions = {
    async "continue-stage"(id, entry, event) {
      entry ??= await inspect(id);
      if (!await resolveRecovery(entry) || entry.needsRetry) return;
      const previous = recentWork(entry.data);
      if (previous) return start(entry, event?.isTrusted === true, previous);
    },
    async "new-stage"(id, entry) {
      entry ??= await inspect(id);
      if (!await resolveRecovery(entry) || entry.needsRetry) return;
      editingEntry = entry;
      populate(entry, true);
    },
    async "adjust-time"(id, entry) {
      entry ??= await inspect(id);
      if (tracking || !await resolveRecovery(entry) || entry.needsRetry) return;
      correctingEntry = entry;
      populate(entry);
      byId("correction-duration").value = "";
    },
    "cancel-correction"(id, entry) {
      if (correctingEntry !== entry) return;
      correctingEntry = null;
      formEntry = null;
    },
    "apply-correction": applyCorrection,
    async "import-record"(id, entry) {
      if (!chooseImport || !entry || entry.written || entry.store.embeddedText || entry.store.recoveryText) return;
      let text;
      try { text = await chooseImport(); }
      catch (error) {
        const protectedMessage = /^(O PSD|A seção|Escolha um arquivo)/.test(error.message);
        throw new Error(protectedMessage ? error.message : "Não foi possível ler o registro salvo no PSD escolhido.");
      }
      if (text == null) return;
      if (active() !== id) throw new Error("O documento ativo mudou. Selecione novamente o destino.");
      const { artists, stages, sessions, corrections } = decodeWorkLog(text);
      if (!sessions.length && !corrections?.length) throw new Error("O PSD escolhido não tem tempo registrado.");
      const imported = {
        schemaVersion: sessions.some(record => record.date) || corrections?.some(record => record.date) ? 5 : corrections ? 4 : 1,
        documentId: entry.documentId, artists, stages,
        sessions: sessions.map(({ id, artistId, stageId, elapsedMs, date }) => ({
          id, artistId, stageId, elapsedMs, ...(date !== undefined && { date })
        })),
        ...(corrections && { corrections: corrections.map((item) => ({ ...item, reason: "Importado" })) })
      };
      restore(entry, JSON.stringify(imported));
      formEntry = null;
      editingEntry = null;
      entry.written = true;
      privacyChecks.delete(id);
      await write(entry);
    },
    async start(id, entry, event) {
      if (entry && correctingEntry !== entry && await resolveRecovery(entry) && !entry.needsRetry) {
        return start(entry, event?.isTrusted === true);
      }
    },
    pause() { tracker.pause(); },
    resume() { tracker.resume(); },
    stop(id, entry) {
      if (tracker.snapshot().state === "manual-paused") return stopTracking(entry);
    }
  };
  async function runAction(id, action, event) {
      if (busy || disposed) return;
      busy = true;
      let complete;
      actionDone = new Promise((resolve) => { complete = resolve; });
      closedNotice = "";
      closePicker();
      clearFieldErrors();
      say("error", "");
      try {
        target(id);
        return await action(id, entries.get(id), event);
      } catch (error) {
        if (!reportFieldError(error)) say("error", error.message);
      }
      finally { busy = false; complete(); refresh(); }
  }
  function wirePress(control, activate) {
    const press = (event) => {
      if (control.getAttribute?.("aria-disabled") !== "true") return activate(event);
    };
    control.addEventListener("click", press);
    control.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (event.key === "Enter" && !event.repeat) return press(event);
    });
    control.addEventListener("keyup", (event) => {
      if (event.key === " ") { event.preventDefault(); return press(event); }
    });
  }
  for (const [button, action] of Object.entries(actions)) {
    wirePress(byId(button), (event) => {
      const id = shownId;
      const liveId = tracking?.id ?? active();
      if (id == null || id !== liveId || !Array.from(app.documents).some((doc) => doc.id === id)) { refresh(); return; }
      return runAction(id, action, event);
    });
  }
  const tabs = ["tracker", "history", "budget", "pomodoro"];
  const tabWidths = new Map();
  function resizeTabArt() {
    if (disposed || !tracking) return;
    for (const tab of tabs) {
      const bounds = byId("tab-" + tab).getBoundingClientRect?.();
      const geometry = tabGeometry(bounds?.width);
      if (!geometry || tabWidths.get(tab) === geometry.width) continue;
      for (const state of ["active", "inactive"]) {
        const svg = byId("tab-" + tab + "-" + state);
        svg.setAttribute("viewBox", geometry.viewBox);
        svg.setAttribute("width", String(geometry.width));
        byId("tab-" + tab + "-" + state + "-path").setAttribute("d", geometry[state]);
      }
      tabWidths.set(tab, geometry.width);
    }
  }
  function onPanelResize() {
    if (disposed) return;
    try {
      resizeTabArt();
      if (clockSlide) {
        const width = byId("clock-viewport").getBoundingClientRect?.()?.width;
        if (Number.isFinite(width) && Math.abs(width - clockSlide.distance) > 0.5) cancelClockSlide();
      }
    } catch { /* Regular panel refresh retries geometry reconciliation. */ }
  }
  let tabResizeObserver;
  if (typeof window !== "undefined" && typeof window.ResizeObserver === "function") {
    try {
      tabResizeObserver = new window.ResizeObserver(onPanelResize);
      tabResizeObserver.observe(byId("panel-tabs"));
      tabResizeObserver.observe(byId("panel-scroll"));
    } catch {
      tabResizeObserver?.disconnect();
      tabResizeObserver = undefined;
    }
  }
  function selectTab(next) {
    if (!tabs.includes(next)) return;
    cancelClockSlide();
    cancelErase();
    clearRingTooltip();
    if (selectedTab !== next) {
      clearFieldErrors();
      if (next === "budget") drawnBudget = undefined;
    }
    selectedTab = next;
    for (const tab of tabs) {
      show("page-" + tab, tab === next);
      show("tab-" + tab + "-active", tab === next);
      show("tab-" + tab + "-inactive", tab !== next);
      show("tab-" + tab + "-baseline", tab !== next);
      byId("tab-" + tab).setAttribute?.("aria-selected", String(tab === next));
      byId("tab-" + tab).setAttribute?.("tabindex", tab === next ? "0" : "-1");
    }
    if (next === "budget") refreshLiveBudget();
    if (next === "pomodoro" && tracking && !pomodoro) {
      pomodoro = mountPomodoro({ byId, wirePress, cache, isAvailable: () => !!tracking, isVisible: () => selectedTab === "pomodoro" });
    }
    pomodoro?.refresh();
  }
  for (const [index, tab] of tabs.entries()) {
    const button = byId("tab-" + tab);
    wirePress(button, () => { if (tracking) { selectTab(tab); refresh(); } });
    button.addEventListener("keydown", (event) => {
      const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!tracking || !offset) return;
      event.preventDefault();
      const next = tabs[(index + offset + tabs.length) % tabs.length];
      selectTab(next);
      refresh();
      byId("tab-" + next).focus?.();
    });
  }
  function cancelClockSlide() {
    if (clockSlide) clearInterval(clockSlide.interval);
    clockSlide = undefined;
    byId("clock-current").style.left = "0px";
    show("clock-outgoing", false);
  }
  function navigateClock(offset) {
    if (!tracking || selectedTab !== "tracker" || busy || disposed) return;
    cancelClockSlide();
    clearRingTooltip();
    const viewport = byId("clock-viewport").getBoundingClientRect?.();
    const distance = viewport?.width ?? 0;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    let animate = distance > 0 && lastClockBands.length > 0 && !reduced;
    if (animate) {
      try {
        for (const part of ["label", "hours", "minutes", "seconds"]) {
          say("clock-old-" + part, byId("clock-" + part).textContent);
        }
        drawRing(byId("clock-old-ring"), lastClockBands);
      } catch { animate = false; }
    }
    clockPage = (clockPage + offset + 3) % 3;
    if (!animate) { refresh(); return; }
    const outgoing = byId("clock-outgoing");
    const incoming = byId("clock-current");
    outgoing.style.left = "0px";
    incoming.style.left = offset * distance + "px";
    show("clock-outgoing", true);
    const state = { when: Date.now(), distance, interval: undefined };
    clockSlide = state;
    refresh();
    state.interval = setInterval(() => {
      if (clockSlide !== state) return;
      if (!tracking || selectedTab !== "tracker" || disposed) { cancelClockSlide(); return; }
      const frame = slideOffsets(Date.now() - state.when, distance, offset);
      if (frame.done) { cancelClockSlide(); return; }
      outgoing.style.left = frame.outgoing.toFixed(2) + "px";
      incoming.style.left = frame.incoming.toFixed(2) + "px";
    }, 16);
  }
  for (const [button, offset] of [["clock-previous", -1], ["clock-next", 1]]) {
    wirePress(byId(button), () => navigateClock(offset));
  }
  function resetRingHover() {
    if (hoverAnimation !== undefined) clearInterval(hoverAnimation);
    hoverAnimation = undefined;
    hoverTarget = null;
    if (hoverWidths.size) drawnRing = "";
    hoverWidths = new Map();
  }
  function setRingHover(id) {
    if (!summaryHover || tracking || disposed || busy) return;
    if (id === hoverTarget) return;
    if (hoverAnimation !== undefined) clearInterval(hoverAnimation);
    hoverAnimation = undefined;
    hoverTarget = id;
    const from = new Map(hoverWidths);
    const when = Date.now();
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const frame = () => {
      if (disposed || !summaryHover || tracking || busy || selectedTab !== "tracker") {
        resetRingHover();
        return;
      }
      const next = ringHoverFrame(from, id, reduced ? Infinity : Date.now() - when);
      hoverWidths = next.widths;
      paintClockRing(lastClockBands);
      if (next.done && hoverAnimation !== undefined) {
        clearInterval(hoverAnimation);
        hoverAnimation = undefined;
      }
    };
    if (reduced) frame();
    else hoverAnimation = setInterval(frame, 16);
  }
  function clearRingTooltip() {
    resetRingHover();
    ringPointer = undefined;
    tooltipBands = [];
    show("clock-tooltip", false);
  }
  function updateRingTooltip() {
    const band = !clockSlide && ringPointer && selectedTab === "tracker"
      ? ringBandAt(tooltipBands, ringPointer.x, ringPointer.y, summaryHover ? hoverWidths : undefined) : null;
    const name = band?.name;
    if (name) say("clock-tooltip", name);
    show("clock-tooltip", !!name);
    if (summaryHover) setRingHover(band?.id ?? null);
  }
  const ring = byId("clock-ring");
  function pointRing(event) {
    if (clockSlide) return;
    const box = ring.getBoundingClientRect?.();
    if (!box?.width || !box.height || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    ringPointer = { x: (event.clientX - box.left) * 208 / box.width, y: (event.clientY - box.top) * 208 / box.height };
    updateRingTooltip();
  }
  ring.addEventListener("pointermove", pointRing);
  ring.addEventListener("mousemove", pointRing);
  function leaveRing() { ringPointer = undefined; updateRingTooltip(); }
  ring.addEventListener("pointerleave", leaveRing);
  ring.addEventListener("mouseleave", leaveRing);
  const erase = byId("erase-record");
  function updateErase() {
    if (!heldErase || busy || disposed || tracking || heldErase.id !== active()) { cancelErase(); return; }
    const progress = eraseProgress(Date.now() - heldErase.when);
    byId("erase-fill").style.width = (progress * 100).toFixed(2) + "%";
    if (progress === 1) {
      clearInterval(eraseAnimation);
      eraseAnimation = undefined;
    }
  }
  erase.addEventListener("pointerenter", () => show("erase-tooltip", true));
  erase.addEventListener("mouseenter", () => show("erase-tooltip", true));
  erase.addEventListener("focus", () => show("erase-tooltip", true));
  erase.addEventListener("pointerdown", (event) => {
    if (event.button > 0 || busy || disposed || shownId == null || shownId !== active() || tracking) return;
    cancelErase();
    heldErase = { id: shownId, when: Date.now() };
    say("erase-hint", "Mantenha pressionado por 1,2 segundo e solte para apagar.");
    show("erase-hint", true);
    updateErase();
    eraseAnimation = setInterval(updateErase, 25);
  });
  function cancelErase() {
    if (eraseAnimation !== undefined) clearInterval(eraseAnimation);
    eraseAnimation = undefined;
    heldErase = undefined;
    byId("erase-fill").style.width = "0%";
    show("erase-hint", false);
    show("erase-tooltip", false);
  }
  erase.addEventListener("pointerleave", cancelErase);
  erase.addEventListener("mouseleave", cancelErase);
  erase.addEventListener("pointercancel", cancelErase);
  erase.addEventListener("blur", cancelErase);
  erase.addEventListener("pointerup", () => {
    const hold = heldErase;
    lastPointerErase = Date.now();
    cancelErase();
    if (hold?.id == null || hold.id !== active() || tracking || lastPointerErase - hold.when < ERASE_HOLD_MS) return;
    return runAction(hold.id, (id, entry) => reviewPrivacy(id, entry, "erase"));
  });
  wirePress(erase, (event) => {
    if (event?.detail > 0 || Date.now() - lastPointerErase < 500 || shownId == null || active() !== shownId || tracking) return;
    return runAction(shownId, (id, entry) => reviewPrivacy(id, entry));
  });
  for (const field of fieldIds) {
    const picker = ["artist", "stage", "mode"].includes(field);
    const control = byId(picker ? field + "-shell" : field);
    control.addEventListener("focus", () => { focusedFields.add(field); updateFieldFrame(field); });
    control.addEventListener("blur", () => { focusedFields.delete(field); updateFieldFrame(field); });
    if (!picker) {
      control.addEventListener("input", () => clearFieldError(field));
      control.addEventListener("change", () => clearFieldError(field));
      continue;
    }
    byId(field).addEventListener("change", () => pickerChanged(field));
    control.addEventListener("click", () => {
      if (openPicker === field) closePicker(); else expandPicker(field);
    });
    control.addEventListener("keydown", (event) => {
      const key = event.key;
      if (key === "Tab") { closePicker(); return; }
      if (key === "Escape" && openPicker === field) {
        event.preventDefault(); event.stopPropagation?.(); closePicker(); return;
      }
      if (!["Enter", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
      event.preventDefault();
      if (openPicker !== field) { expandPicker(field); return; }
      if (key === "Enter" || key === " ") { if (!event.repeat) choosePicker(field, pickerHighlight); return; }
      if (key === "Home") highlightPicker(0);
      else if (key === "End") highlightPicker((pickerItems.get(field)?.length ?? 1) - 1);
      else highlightPicker(pickerHighlight + (key === "ArrowDown" ? 1 : -1));
    });
  }
  byId("panel-scroll").addEventListener("pointerdown", (event) => {
    if (!openPicker || !event.target) return;
    const shell = byId(openPicker + "-shell"), menu = byId(openPicker + "-menu");
    for (let node = event.target; node; node = node.parentNode) {
      if (node === shell || node === menu) return;
    }
    closePicker();
  });
  byId("setup").addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !editingEntry || correctingEntry || busy) return;
    editingEntry = null;
    formEntry = null;
    clearFieldErrors();
    refresh();
    byId("new-stage").focus?.();
  });
  byId("enable-idle").addEventListener("change", () => { clearFieldError("idle"); byId("idle").disabled = !byId("enable-idle").checked; });
  byId("billing-enabled").addEventListener("change", () => { clearFieldError("document-rate"); clearFieldError("project-budget"); billingFields(); });
  for (const id of ["recover", "keep"]) byId(id).addEventListener("click", () => recoveryDialog?.close(id));
  async function commitBudget() {
    const entry = tracking;
    if (!entry || disposed) return;
    if (busy) await actionDone;
    if (tracking !== entry || disposed || active() !== entry.id) return;
    return runAction(entry.id, async () => {
      const before = entry.work.snapshot().projectBudget;
      applyBilling(entry.work, ["budget-enabled", "budget-rate", "budget-price"]);
      const after = entry.work.snapshot().projectBudget;
      if (JSON.stringify(before) !== JSON.stringify(after)) await write(entry);
    });
  }
  byId("budget-enabled").addEventListener("change", () => { billingFields(); void commitBudget(); });
  for (const id of ["document-rate", "project-budget", "budget-rate", "budget-price"]) {
    const input = byId(id);
    input.addEventListener("blur", () => {
      try {
        const cents = amount(input.value);
        input.value = cents === null ? "" : money(cents);
      } catch (error) {
        reportFieldError(fieldFailure(id, error));
      }
      if (id === "budget-rate" || id === "budget-price") return commitBudget();
    });
  }
  refresh();
  const interval = setInterval(refresh, 750);
  const digitInterval = setInterval(refreshClockDigits, CLOCK_DIGIT_REFRESH_MS);
  const budgetInterval = setInterval(refreshLiveBudget, BUDGET_REFRESH_MS);
  return { refresh, reviewReopened: (id) => runAction(id, reviewPrivacy), async dispose() {
    disposed = true;
    clearInterval(interval);
    clearInterval(digitInterval);
    clearInterval(budgetInterval);
    pomodoro?.dispose();
    tabResizeObserver?.disconnect();
    closePicker();
    cancelClockSlide();
    cancelErase();
    clearRingTooltip();
    cancelPrivacyChoice();
    recoveryDialog?.close("cancel");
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
