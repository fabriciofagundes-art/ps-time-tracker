const photoshop = require("photoshop");
const uxp = require("uxp");
const { xmp } = uxp;
const { mountPanel, clock } = require("./panel.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { createXmpAdapter } = require("./storage/xmp.js");
const { readPsdWorkLog } = require("./storage/import-psd.js");
const { assertEmpty, samePath } = require("./safety.js");
const { observePrivacyCloses } = require("./host/close-privacy.js");
const { reviewAfterNativeClose, cancelPrivacyChoice } = require("./privacy-dialog.js");

function makePanelObservation(lifecycle) {
  let panel;
  let firstElapsedMs;
  let privacyWatcher;
  let closeWarning;
  let deliveryCopy;
  let importFailure;
  const config = require("./config.js");
  const prefix = config.runId + ".";
  const deliveryPath = config.fixtures + "\\" + config.runId + "-delivery.psd";
  const importPath = config.fixtures + "\\" + config.runId + "-a.psd";
  const cache = {
    getItem: (key) => window.localStorage.getItem(prefix + key),
    setItem: (key, value) => window.localStorage.setItem(prefix + key, value),
    removeItem: (key) => window.localStorage.removeItem(prefix + key)
  };
  const el = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function check(condition, message) { if (!condition) throw new Error(message); }
  function target(id) {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe && state.docs.some((doc) => doc.id === id), "Expected a generated fixture.");
    return Array.from(photoshop.app.documents).find((doc) => doc.id === id);
  }
  async function until(predicate, label) {
    for (let i = 0; i < 120; i++) {
      panel.refresh();
      if (el("error").textContent) throw new Error(el("error").textContent);
      if (predicate()) return;
      await wait(50);
    }
    throw new Error("Panel did not reach " + label);
  }
  const visible = (id) => ["block", "flex", "inline-block"].includes(el(id).style.display);
  async function click(id, predicate) {
    el(id).click();
    await until(predicate, id);
  }
  async function finishSession() {
    if (!visible("resume")) await click("pause", () => visible("resume"));
    await click("stop", () => visible("history-summary"));
  }
  function host(id) {
    return createWorkLogXmp({ photoshop, xmp, documentId: id, requireDocument: target, synthetic: true });
  }
  async function save(id) {
    await photoshop.core.executeAsModal(() => target(id).save(), { commandName: "Save synthetic panel fixture" });
    check(target(id).saved, "Fixture save did not complete.");
  }
  async function close(id) {
    await photoshop.core.executeAsModal(() => target(id).closeWithoutSaving(), { commandName: "Close synthetic panel fixture" });
    assertEmpty(photoshop.app);
    panel?.refresh();
  }
  async function panelConnect() {
    assertEmpty(photoshop.app);
    panel = mountPanel({ photoshop, xmp, cache, requireDocument: target, synthetic: true,
      async chooseImport() {
        try {
          const file = await uxp.storage.localFileSystem.getFileForOpening({ types: ["psd"] });
          if (!file || !samePath(file.nativePath, importPath)) throw new Error("Select only the generated fixture A.");
          return await readPsdWorkLog(file, uxp, true);
        } catch (error) { importFailure = error; throw error; }
      }
    });
    return { empty: !visible("welcome") };
  }
  async function panelImport() {
    const id = photoshop.app.activeDocument.id;
    check(lifecycle.fixtureSnapshot().active === "b" && (await host(id).read()).text === null,
      "Import requires blank generated fixture B.");
    await until(() => visible("import-record"), "import destination");
    el("import-record").click();
    for (let index = 0; index < 480 && !visible("history-summary"); index++) {
      if (el("error").textContent) throw importFailure ?? new Error(el("error").textContent);
      await wait(200);
    }
    check(visible("history-summary"), "PSD selection did not produce the imported summary.");
    const data = JSON.parse((await host(id).read()).text);
    check(data.sessions.length === 1 && data.sessions[0].elapsedMs === firstElapsedMs
      && data.artists.length === 1 && data.stages.length === 1 && !data.projectBudget,
    "Import must preserve the source time and attribution and exclude its budget.");
    await save(id);
    await close(id);
    return { importedMs: firstElapsedMs, attributionPreserved: true, budgetExcluded: true, openDocuments: 0 };
  }
  function panelLayout() {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe, "Panel layout test requires the dedicated synthetic session.");
    const bounds = el("panel-scroll").getBoundingClientRect();
    return { width: Math.round(bounds.width), height: Math.round(bounds.height) };
  }
  async function panelFirst() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("setup"), "onboarding");
    await click("skip", () => !visible("skip"));
    check((await host(id).read()).text === null && target(id).saved, "Opt-out modified the fixture.");
    await click("inspect", () => visible("setup"));
    await click("options", () => visible("settings"));
    el("default-mode").selectedIndex = 0;
    await click("save-settings", () => !visible("settings"));
    check(!el("enable-idle").checked, "Inactivity should default to off.");
    check(!el("auto-resume"), "Automatic idle resume needs no checkbox.");
    el("enable-idle").checked = true;
    await until(() => visible("idle-fields"), "inactivity options in Continuous mode");
    el("idle").value = "1";
    el("artist-name").value = "Synthetic panel artist";
    el("stage-name").value = "Layout";
    check(!el("billing-enabled").checked && el("document-rate").disabled, "Billing must default to off.");
    check(!el("document-currency") && !el("artist-currency"), "Project amounts should have no currency selector.");
    el("billing-enabled").checked = true;
    await until(() => !el("document-rate").disabled, "billing opt-in");
    el("document-rate").value = "120.5";
    el("project-budget").value = "2500";
    await click("start", () => visible("transport"));
    check(el("document-rate").value === "120,50" && el("project-budget").value === "2500,00",
      "Expected both inputs formatted to two decimal places.");
    check(el("budget-status").textContent.startsWith("Dentro do orçamento"), "Expected a budget status.");
    check(el("clock-label").textContent === "Esta sessão" && el("stop").disabled, "Expected session view with recording controls.");
    await click("clock-next", () => el("clock-label").textContent === "Layout");
    await click("clock-next", () => el("clock-label").textContent === "Tempo total");
    await click("tab-history", () => visible("page-history") && !visible("page-tracker"));
    await click("tab-pomodoro", () => visible("page-pomodoro") && !visible("page-history"));
    await click("tab-budget", () => visible("page-budget") && visible("budget-chart"));
    await click("tab-tracker", () => visible("page-tracker"));
    await wait(120);
    await click("pause", () => visible("resume"));
    await click("resume", () => visible("pause"));
    await finishSession();
    const data = JSON.parse((await host(id).read()).text);
    check(data.sessions.length === 1 && data.sessions[0].elapsedMs > 0 && !target(id).saved, "Expected one pending timed session.");
    check(data.stages[0].policy.idleAfterSeconds === 60, "Expected one minute saved as 60 seconds.");
    check(data.stages[0].policy.autoResumeAfterIdle === true, "Expected automatic idle resume for older readers.");
    check(data.schemaVersion === 3 && data.projectBudget.hourlyCents === 12050
      && data.projectBudget.budgetCents === 250000 && !data.sessions[0].rate, "Expected a document-level project budget.");
    firstElapsedMs = data.sessions[0].elapsedMs;
    await save(id);
    await until(() => el("storage").textContent === "Histórico salvo no PSD.", "saved");
    await click("options", () => visible("settings"));
    el("default-mode").selectedIndex = 2;
    check(el("default-mode").value === "document", "UXP did not select Document mode.");
    await click("save-settings", () => !visible("settings"));
    check(cache.getItem("pstt.default-mode.v1") === "document", "Default mode did not reach local storage.");
    await close(id);
    return { optOutClean: true, timerControls: true, savedSessions: 1, budgetSaved: true, decimalFormat: true,
      clockViews: 3, placeholderTabs: 2, budgetChart: true };
  }
  async function panelNext() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary") && el("storage").textContent === "Histórico salvo no PSD.", "automatic saved history");
    const parts = /^(\d+):(\d{2}):(\d{2}),(\d{3})$/.exec(el("history").textContent);
    check(parts && ((Number(parts[1]) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000
      + Number(parts[4]) === firstElapsedMs, "Automatic preview lost recorded milliseconds.");
    check(visible("welcome") && !visible("transport") && !visible("recovery") && target(id).saved,
      "Reading saved time started tracking, offered recovery or modified the file.");
    await click("inspect", () => visible("session-fields"));
    check(el("enable-idle").checked && el("idle").value === "1", "Expected one minute on reopen.");
    check(el("billing-enabled").checked && el("document-rate").value === "120,50"
      && el("project-budget").value === "2500,00", "Expected saved hourly rate and project budget.");
    el("document-rate").value = "3600";
    el("project-budget").value = "0";
    const originalThreshold = await photoshop.core.getUserIdleTime();
    el("idle").value = "0,05";
    await click("start", () => visible("transport"));
    check(await photoshop.core.getUserIdleTime() === 3, "Expected three seconds for 0.05 minutes.");
    await wait(4500);
    panel.refresh();
    const observedIdle = el("activity").textContent.includes("Pausado por inatividade");
    if (observedIdle) {
      const elapsed = el("elapsed").textContent;
      await wait(300);
      panel.refresh();
      check(el("elapsed").textContent === elapsed && !visible("resume"), "Idle pause must freeze the timer and wait for activity.");
    }
    await finishSession();
    const data = JSON.parse((await host(id).read()).text);
    check(await photoshop.core.getUserIdleTime() === originalThreshold, "Idle threshold was not restored.");
    check(data.sessions.length === 2 && data.artists.length === 1 && data.stages.length === 1, "Reopened selection differs.");
    const expectedCents = Math.round((data.sessions[0].elapsedMs + data.sessions[1].elapsedMs) / 10);
    const shown = /^(?:Custo estimado · )(\d+),(\d{2})$/.exec(el("project-cost").textContent);
    check(shown && Number(shown[1]) * 100 + Number(shown[2]) === expectedCents,
      "Expected the current project rate applied to all elapsed time.");
    check(el("budget-status").textContent.startsWith("Acima do orçamento"), "Expected spending above the zero budget.");
    await close(id);
    return { autoDisplayedMs: firstElapsedMs, observedIdle, idleThresholdRestored: true, reusedArtistAndStage: true,
      discardedPendingEdit: true, totalTimeUsedForCost: true, aboveBudget: true };
  }
  async function panelRecover() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary"), "automatic saved history after reload");
    check(cache.getItem("pstt.default-mode.v1") === "document", "Stored setting unavailable after reload.");
    await click("options", () => visible("settings"));
    check(el("default-mode").value === "document", "Default mode did not survive reload.");
    await click("options", () => !visible("settings"));
    await click("inspect", () => visible("recovery"));
    await click("recover", () => visible("setup"));
    check(JSON.parse((await host(id).read()).text).sessions.length === 2, "Panel recovery failed.");
    await save(id);
    await until(() => el("storage").textContent === "Histórico salvo no PSD.", "saved recovery");
    await click("cancel-setup", () => visible("history-summary"));
    await click("tab-budget", () => visible("page-budget"));
    el("budget-enabled").checked = false;
    await click("apply-billing", () => !visible("project-finances"));
    await click("tab-tracker", () => visible("page-tracker"));
    await click("continue-stage", () => visible("transport"));
    await wait(120);
    await finishSession();
    const disabled = JSON.parse((await host(id).read()).text);
    check(!disabled.projectBudget.enabled && disabled.projectBudget.hourlyCents === 360000
      && disabled.projectBudget.budgetCents === 0 && disabled.sessions.length === 3,
      "Disabling should hide the estimate and preserve recovered values and elapsed time.");
    await close(id);
    return { recoveredSessions: 2, settingsSurvivedReload: true, financialHistoryPreserved: true, openDocuments: 0 };
  }
  async function panelKeep() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("welcome"), "reopen before discard");
    await click("inspect", () => visible("recovery"));
    await click("keep", () => visible("setup"));
    check(JSON.parse((await host(id).read()).text).sessions.length === 2 && target(id).saved,
      "Keeping the PSD changed the file or restored discarded time.");
    await close(id);
    return { preservedSessions: 2, openDocuments: 0 };
  }
  async function panelCorrectTime() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    const before = JSON.parse((await host(id).read()).text);
    await until(() => visible("history-summary"), "recorded summary");
    await click("adjust-time", () => visible("correction-form"));
    check(!el("correction-operation") && !el("correction-reason"), "Manual time should only require attribution and duration.");
    el("correction-duration").value = "00:15";
    await click("apply-correction", () => visible("history-summary"));
    await click("toggle-correction-log", () => visible("correction-log"));
    check(el("correction-items").textContent.includes("Inclusão manual"), "The addition is absent from the audit history.");
    const data = JSON.parse((await host(id).read()).text);
    const session = before.sessions[0];
    check(data.schemaVersion === 4 && JSON.stringify(data.sessions) === JSON.stringify(before.sessions)
      && data.corrections.length === 1 && data.corrections[0].deltaMs === 900000
      && data.corrections[0].artistId === session.artistId && data.corrections[0].stageId === session.stageId,
      "The corrections modified original sessions or changed attribution.");
    const adjusted = firstElapsedMs + 900000;
    const labor = String(Math.round(adjusted * 12050 / 3600000)).padStart(3, "0");
    check(el("history").textContent === clock(adjusted, true)
      && el("project-cost").textContent.endsWith(labor.slice(0, -2) + "," + labor.slice(-2)),
      "The adjusted time or cost is incorrect.");
    await save(id);
    await until(() => el("storage").textContent === "Histórico salvo no PSD.", "saved corrections");
    await close(id);
    return { additions: 1, addedMs: 900000, sessionsPreserved: true, costRecalculated: true };
  }
  async function panelVerifyCorrections() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("correction-history"), "saved corrections preview");
    check(el("history").textContent === clock(firstElapsedMs + 900000, true)
      && el("storage").textContent === "Histórico salvo no PSD." && target(id).saved,
      "The PSD did not reopen with the adjusted duration.");
    await click("toggle-correction-log", () => visible("correction-log"));
    check(el("correction-items").textContent.includes("Inclusão manual"), "The audit entry did not survive save and reopen.");
    await close(id);
    return { adjustedTimeRestored: true, auditRestored: true, openDocuments: 0 };
  }
  async function panelSavePreset() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    const source = JSON.parse((await host(id).read()).text);
    await until(() => visible("history-summary"), "recorded summary");
    await click("adjust-time", () => visible("correction-form"));
    el("stage").selectedIndex = source.stages.length;
    el("stage-name").value = "Synthetic review";
    el("correction-duration").value = "00:01:00";
    await click("apply-correction", () => !visible("correction-form"));
    await click("stage-presets", () => visible("preset-form"));
    el("preset-name").value = "Synthetic workflow";
    await click("save-preset", () => visible("preset-options"));
    const presets = JSON.parse(cache.getItem("pstt.stage-presets.v1"));
    check(presets.length === 1 && presets[0].name === "Synthetic workflow"
      && presets[0].stages.map(({ name }) => name).join("|") === "Layout|Synthetic review"
      && presets[0].stages[0].policy.idleAfterSeconds === 60, "The preset lost source stages or their policies.");
    await save(id);
    await close(id);
    return { presetSaved: true, stageCount: 2 };
  }
  async function panelApplyPreset() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    check(lifecycle.fixtureSnapshot().active === "b" && (await host(id).read()).text === null,
      "Expected blank generated fixture B.");
    await until(() => visible("setup"), "onboarding");
    await click("stage-presets", () => visible("preset-options"));
    await click("apply-preset", () => el("preset-status").textContent.includes("Etapas adicionadas"));
    const data = await host(id).read();
    const log = JSON.parse(data.text);
    check(log.stages.map(({ name }) => name).join("|") === "Layout|Synthetic review"
      && log.stages[0].policy.idleAfterSeconds === 60 && log.artists.length === 0 && log.sessions.length === 0
      && !log.corrections && !log.projectBudget, "The preset did not preserve stages independently of source history.");
    await click("apply-preset", () => el("preset-status").textContent.includes("já tem"));
    check((await host(id).read()).text === data.text, "A repeated preset application duplicated stages.");
    await save(id);
    await close(id);
    return { presetReusedAfterReload: true, addedStages: 2, repeatedApplyUnchanged: true };
  }
  async function panelVerifyPreset() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    const { text, saved } = await host(id).read();
    check(saved && JSON.parse(text).stages.length === 2, "The saved preset stages did not survive reopen.");
    await until(() => visible("welcome"), "saved settings");
    await click("inspect", () => visible("session-fields"));
    await click("stage-presets", () => visible("preset-options"));
    await click("delete-preset", () => !visible("preset-options"));
    check((await host(id).read()).text === text, "Deleting a local preset modified the PSD.");
    await close(id);
    return { presetStagesRestored: true, localDeletionPreservedDocument: true, openDocuments: 0 };
  }
  async function seedPrivacyTest(id, withLayer = false) {
    const adapter = createXmpAdapter(photoshop.action, xmp);
    await photoshop.core.executeAsModal(async () => {
      if (withLayer) await target(id).createLayer({ name: "Synthetic delivery layer" });
      target(id);
      const meta = await adapter.read(id);
      adapter.seedUnrelated(meta, "Synthetic label for PS Time Tracker");
      adapter.setProbe(meta, "Extra synthetic tracker property");
      target(id);
      await adapter.write(id, meta);
    }, { commandName: "Seed synthetic privacy metadata" });
    return adapter;
  }
  async function panelCopy(keepOpen = false) {
    const id = photoshop.app.activeDocument.id;
    const source = target(id);
    const adapter = await seedPrivacyTest(id, true);
    const before = (await adapter.read(id)).serialize();
    const layers = source.layers.length;
    const { id: copyId, name } = await host(id).duplicateClean();
    function copyTarget() {
      const docs = Array.from(photoshop.app.documents);
      const result = docs.find((doc) => doc.id === copyId);
      check(docs.length === 2 && docs.some((doc) => doc.id === id) && result
        && (result.saved ? samePath(result.path, deliveryPath) : result.name === name)
        && name === source.name.replace(/\.psd$/i, "") + " - entrega",
      "Expected only the synthetic source and the newly generated delivery copy.");
      return result;
    }
    try {
      const copied = copyTarget();
      check(copied.layers.length === layers && layers > 1 && copied.width === 32 && copied.height === 32,
        "The delivery copy did not preserve the layered fixture.");
      const copyMetadata = createWorkLogXmp({ photoshop, xmp, documentId: copyId, requireDocument: copyTarget, synthetic: true });
      check(!(await copyMetadata.privacyStatus()).present, "The delivery copy contains tracker data.");
      check(adapter.values(await adapter.read(copyId)).unrelated === "Synthetic label for PS Time Tracker",
        "The delivery copy lost unrelated metadata.");
      check((await adapter.read(id)).serialize() === before && !source.saved,
        "Copying modified or saved the source.");
      if (keepOpen) deliveryCopy = { copyTarget, sourceId: id };
    } finally {
      if (!deliveryCopy) {
        await photoshop.core.executeAsModal(() => copyTarget().closeWithoutSaving(), { commandName: "Close synthetic delivery copy" });
      }
    }
    if (!deliveryCopy) await close(id);
    return { copyTrackerAbsent: true, sourceIntact: true, layersPreserved: layers, unrelatedPreserved: true };
  }
  async function panelSaveDelivery() {
    check(deliveryCopy, "Expected the guarded delivery copy.");
    const { copyTarget, sourceId } = deliveryCopy;
    await photoshop.core.executeAsModal(() => copyTarget().save(),
      { commandName: "Save the synthetic delivery copy", interactive: true });
    check(copyTarget().saved, "Expected the synthetic delivery PSD to be saved.");
    await photoshop.core.executeAsModal(() => copyTarget().close(), { commandName: "Close saved synthetic delivery copy" });
    deliveryCopy = undefined;
    await close(sourceId);
    return { deliverySaved: true, openDocuments: 0 };
  }
  async function panelErase() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    const adapter = await seedPrivacyTest(id);
    await until(() => visible("history-summary"), "privacy summary");
    await click("inspect", () => visible("session-fields"));
    await click("start", () => visible("transport"));
    const { documentId } = JSON.parse((await host(id).read()).text);
    const key = "pstt.recovery.v1." + documentId;
    check(cache.getItem(key) !== null, "Expected a pending checkpoint before erasure.");
    el("privacy").click();
    await until(() => visible("transport") && el("privacy-erase").style.display === "inline-block", "privacy dialog");
    await wait(250);
    el("privacy-dialog").close("erase");
    await until(() => el("privacy-status").textContent.includes("Salve o PSD"), "unsaved erasure");
    check(!visible("transport") && !visible("history-summary") && !visible("project-finances"), "Erasure left tracking active.");
    check(cache.getItem(key) === null, "Erasure left a matching recovery checkpoint.");
    check(!(await host(id).privacyStatus()).present && !target(id).saved, "Erasure did not clear the unsaved document.");
    const remaining = adapter.values(await adapter.read(id));
    check(remaining.probe === undefined && remaining.unrelated === "Synthetic label for PS Time Tracker",
      "Erasure did not preserve unrelated XMP or left an extra tracker property.");
    await save(id);
    await until(() => el("privacy-status").textContent.includes("confirmada"), "verified save");
    await close(id);
    return { privacyDialog: true, trackingStopped: true, recoveryRemoved: true, namespaceRemoved: true };
  }
  async function panelVerifyErase() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    check(!(await host(id).privacyStatus()).present, "Saved tracker metadata reappeared.");
    await until(() => visible("setup"), "clean onboarding");
    check(!visible("recovery") && !visible("history-summary") && !visible("project-finances"),
      "Clean PSD offered deleted tracker information.");
    await close(id);
    return { reopenedWithoutTracker: true, recoveryAbsent: true, openDocuments: 0 };
  }
  async function panelWatchPrivacy() {
    const id = photoshop.app.activeDocument.id;
    check(target(id).saved && (await host(id).privacyStatus()).present, "Expected a saved fixture containing tracker data.");
    privacyWatcher = await observePrivacyCloses(photoshop, (docId) => host(docId).privacyStatus(), async () => {
      const openDocuments = photoshop.app.documents.length;
      try {
        const result = await reviewAfterNativeClose(photoshop, async (reopenedId) => {
          check(target(reopenedId).saved && (await host(reopenedId).privacyStatus()).present,
            "The reopened document did not match the saved synthetic fixture.");
          closeWarning = { openDocuments, reopened: true, awaitingChoice: true };
          const outcome = await panel.reviewReopened(reopenedId);
          return { reopened: true, outcome: outcome ?? "cancel" };
        });
        closeWarning = { openDocuments, ...(result ?? { reopened: false }) };
      } catch (error) {
        closeWarning = { openDocuments, error: String(error?.message ?? error) };
      }
    });
    await wait(300);
    return { watching: true };
  }
  function panelCloseWarning() {
    check(closeWarning, "No native close warning result was observed.");
    check(!closeWarning.error, closeWarning.error);
    return closeWarning;
  }
  function panelChooseReopen() {
    assertEmpty(photoshop.app);
    check(el("privacy-reopen").style.display === "inline-block", "Expected the native close warning.");
    el("privacy-dialog").close("reopen");
    return { openingPicker: true };
  }
  function panelConfirmReopened() {
    const id = photoshop.app.activeDocument.id;
    check(closeWarning?.awaitingChoice && target(id).saved, "Expected a privacy review for the reopened synthetic PSD.");
    check(el("privacy-message").textContent.includes(config.runId + "-a.psd")
      && el("privacy-erase").style.display === "inline-block", "The privacy review is not showing the expected fixture.");
    el("privacy-dialog").close("erase");
    return { reviewingFixture: true };
  }
  async function panelCleanup() {
    if (deliveryCopy) {
      await photoshop.core.executeAsModal(() => deliveryCopy.copyTarget().closeWithoutSaving(),
        { commandName: "Close synthetic delivery copy" });
      deliveryCopy = undefined;
    }
    const state = lifecycle.fixtureSnapshot();
    check(state.safe, "Test cleanup refused an unknown document.");
    cancelPrivacyChoice();
    await privacyWatcher?.dispose();
    await panel?.dispose();
    for (const { id } of state.docs) {
      await photoshop.core.executeAsModal(() => target(id).closeWithoutSaving(), { commandName: "Close generated panel fixture" });
    }
    assertEmpty(photoshop.app);
    cache.removeItem("pstt.default-mode.v1");
    cache.removeItem("pstt.remembered-artist.v1");
    cache.removeItem("pstt.stage-presets.v1");
    return { openDocuments: 0 };
  }
  return { panelConnect, panelLayout, panelFirst, panelNext, panelRecover, panelKeep, panelCopy, panelErase,
    panelVerifyErase, panelWatchPrivacy, panelCloseWarning, panelChooseReopen, panelConfirmReopened, panelCleanup,
    panelPreviewDelivery: () => panelCopy(true), panelSaveDelivery, panelCorrectTime, panelVerifyCorrections,
    panelSavePreset, panelApplyPreset, panelVerifyPreset, panelImport };
}
module.exports = { makePanelObservation };
