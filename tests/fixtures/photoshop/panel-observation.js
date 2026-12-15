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
  function selectChoice(id, index) {
    el(id).selectedIndex = index;
    el(id).dispatchEvent(new Event("change"));
  }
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
    return { empty: !visible("setup") && !visible("history-summary") && !visible("transport") };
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
      && data.artists.length === 1 && data.stages.length === 1 && !data.projectBudget && /^\d{4}-\d{2}-\d{2}$/.test(data.sessions[0].date),
    "Import must preserve the source time and attribution and exclude its budget.");
    await save(id);
    await close(id);
    return { importedMs: firstElapsedMs, attributionPreserved: true, budgetExcluded: true, openDocuments: 0 };
  }
  async function layout(ids) {
    await wait(200);
    const origin = el("panel-scroll").getBoundingClientRect();
    return Object.fromEntries(ids.map((id) => {
      const box = (el(id + "-shell") ?? el(id)).getBoundingClientRect();
      return [id, [box.left - origin.left, box.top - origin.top, box.width, box.height].map(Math.round)];
    }));
  }
  function panelLayout() {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe, "Panel layout test requires the dedicated synthetic session.");
    const bounds = el("panel-scroll").getBoundingClientRect();
    return { width: Math.round(bounds.width), height: Math.round(bounds.height) };
  }
  async function panelPreviewBudget() {
    const id = photoshop.app.activeDocument.id;
    check(target(id).saved && photoshop.app.documents.length === 1, "Expected only the saved synthetic PSD.");
    await until(() => visible("history-summary"), "recorded summary");
    await click("continue-stage", () => visible("transport"));
    await click("pause", () => visible("resume"));
    await click("tab-budget", () => visible("page-budget") && visible("budget-chart"));
    const chart = await layout(["budget-chart"]);
    return { budgetVisible: true, chart: chart["budget-chart"] };
  }
  async function panelFirst() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("setup"), "onboarding");
    check((await host(id).read()).text === null && target(id).saved, "Setup modified the fixture before registration.");
    const home = await layout(["panel-scroll", "doc-title", "doc-subtitle", "artist", "stage", "mode", "idle", "document-rate", "project-budget", "start", "import-record", "privacy-warning"]);
    const warning = await layout(["privacy-warning-icon", "privacy-warning-copy"]);
    check(el("privacy-warning-default").style.display === "flex" &&
      warning["privacy-warning-copy"][0] - warning["privacy-warning-icon"][0] === 14,
      "Metadata warning must have an independent icon and a shared left edge for all text lines.");
    check(!el("options") && !el("inspect") && !el("stage-presets") && !el("retry") && !el("privacy"),
      "A legacy control is still present.");
    check(el("enable-idle").checked && el("idle").value === "3", "Expected the mockup inactivity default.");
    const pickerOptions = ["artist", "stage", "mode"].map((id) => {
      const button = el(id);
      const options = Array.from(button.children, (item) => item.textContent.trim());
      return { placeholder: el(id + "-placeholder").textContent, selection: button.selectedIndex, options };
    });
    check(JSON.stringify(pickerOptions.map(({ options }) => options)) === JSON.stringify([
      ["Adicionar artista…"], ["Criar etapa…"], ["Contínuo", "Janela ativa", "Documento ativo"]
    ]) && pickerOptions.every(({ placeholder, selection }) => placeholder && selection === -1),
    "Empty fields should show their title without including it as a choice.");
    await click("artist-shell", () => visible("artist-menu"));
    await click("artist-option-0", () => !visible("artist-menu") && el("artist").selectedIndex === 0);
    el("artist-name").value = "Synthetic panel artist";
    await click("stage-shell", () => visible("stage-menu"));
    await click("stage-option-0", () => !visible("stage-menu") && el("stage").selectedIndex === 0);
    el("stage-name").value = "";
    selectChoice("mode", 0);
    el("start").click();
    await until(() => visible("stage-name-error"), "inline stage validation");
    check(!el("error").textContent && el("stage-name").getAttribute("aria-invalid") === "true", "Stage error must belong to its field.");
    check(el("stage-name-shell").getAttribute("class").includes("invalid"), "Invalid field must select its red frame.");
    el("stage-name").value = "Layout";
    el("stage-name").dispatchEvent(new Event("input"));
    check(!visible("stage-name-error") && !el("stage-name-shell").getAttribute("class").includes("invalid"), "Editing the stage should clear its error and red frame.");
    check(["artist", "stage", "mode"].every((id) => !visible(id + "-placeholder")), "The field title covered a selected value.");
    el("idle").value = "1";
    check(!el("billing-enabled").checked && el("document-rate").disabled, "Billing must default to off.");
    el("billing-enabled").checked = true;
    await until(() => !el("document-rate").disabled, "billing opt-in");
    el("document-rate").value = "120.5";
    el("project-budget").value = "2500";
    await click("start", () => visible("transport"));
    check(el("document-rate").value === "120,50" && el("project-budget").value === "2.500,00",
      "Expected both inputs formatted to two decimal places.");
    check(el("budget-status").textContent.startsWith("Dentro do orçamento"), "Expected a budget status.");
    check(el("clock-label").textContent === "Esta sessão" && el("stop").getAttribute("aria-disabled") === "true",
      "Expected session view with recording controls.");
    check(el("financial-indicator").textContent === "✔️", "Expected within-budget check emoji.");
    check(!visible("stop-enabled") && visible("stop-disabled"),
      "Expected disabled vector transport styling.");
    check(visible("tab-tracker-active") && !visible("tab-tracker-inactive") && !visible("tab-tracker-baseline") && visible("tab-history-baseline"), "Active tab must use the open-bottom art and only inactive tabs have a baseline.");
    const running = await layout(["panel-tabs", "doc-title", "clock-ring", "pause", "stop", "session-info"]);
    const cluster = await layout(["clock-view", "clock-previous", "clock-next", "clock-ring"]);
    const [clusterX, , clusterW] = cluster["clock-view"];
    const [leftX, , leftW] = cluster["clock-previous"];
    const [rightX, , rightW] = cluster["clock-next"];
    check(clusterW <= 305 && Math.abs(leftX - clusterX) <= 2 &&
      Math.abs(rightX + rightW - clusterX - clusterW) <= 2 &&
      Math.abs(leftW - rightW) <= 1, "Tracker arrows must stay inside a centered 304 px maximum cluster.");
    for (const tab of ["tracker", "history", "budget", "pomodoro"]) {
      const width = el("tab-" + tab).getBoundingClientRect().width;
      for (const state of ["active", "inactive"]) {
        const viewBox = el("tab-" + tab + "-" + state).getAttribute("viewBox").split(" ").map(Number);
        check(Math.abs(viewBox[2] - width) <= 0.5 && viewBox[3] === 28,
          "Tab artwork must use actual width rather than stretch its corners.");
      }
    }
    check(el("clock-ring").firstChild?.getAttribute("fill") === "none", "The clock did not produce a transparent vector.");
    await click("clock-next", () => el("clock-label").textContent === "Layout");
    await until(() => !visible("clock-outgoing") && el("clock-current").style.left === "0px", "forward slide settled");
    await click("clock-previous", () => el("clock-label").textContent === "Esta sessão");
    await until(() => !visible("clock-outgoing") && el("clock-current").style.left === "0px", "backward slide settled");
    await click("clock-next", () => el("clock-label").textContent === "Layout");
    await click("clock-next", () => el("clock-label").textContent === "Tempo total");
    await until(() => !visible("clock-outgoing") && el("clock-current").style.left === "0px", "rapid navigation settled");
    await click("tab-history", () => visible("page-history") && !visible("page-tracker"));
    check(el("history-legend").children.length === 1 && el("history-bars").children.length === 2 &&
      visible("history-active-row") && el("history-active-stage").textContent === "Layout" &&
      /^\d{2}\/\d{2}\/\d{4}$/.test(el("history-active-date").textContent), "History must show live artist and stage totals and a dated current session.");
    check(el("history-record-rows").children.length === 0, "Live session must not be duplicated in saved rows.");
    await click("tab-pomodoro", () => visible("page-pomodoro") && !visible("page-history"));
    await click("tab-budget", () => visible("page-budget") && visible("budget-chart"));
    check(visible("tab-budget-active") && !visible("tab-budget-inactive") && visible("tab-tracker-inactive") && !visible("tab-budget-baseline") && visible("tab-tracker-baseline"), "Tab art and baseline must follow selection.");
    const budgetLayout = await layout(["budget-rate", "budget-price", "budget-chart", "budget-legend"]);
    const titleLayout = await layout(["budget-zone-title", "chart-plot"]);
    const [titleX, titleY, titleW, titleH] = titleLayout["budget-zone-title"];
    const [plotX, plotY, plotW] = titleLayout["chart-plot"];
    check(el("budget-zone-title").textContent === "Acima do orçamento" &&
      Math.abs(titleX - (plotX + plotW * 40 / 304)) <= 2 &&
      Math.abs(titleW - plotW * 222 / 304) <= 2 &&
      Math.abs(titleY + titleH - plotY) <= 2, "Budget zone heading must align with the hatch.");
    check(el("chart-plot").children.length === 6 && el("chart-plot").children[2]?.getAttribute("stroke") === "#ff0000", "The budget did not produce the expected transparent vector marks.");
    const liveBar = el("chart-plot").children[1];
    const initialCost = el("chart-cost-value").textContent;
    const initialHeight = Number(liveBar.getAttribute("height"));
    // Do not call panel.refresh(): verify actual scheduled updates while
    // the Budget tab remains visible and the timer is still active.
    let advanced = false;
    for (let i = 0; i < 30; i++) {
      await wait(100);
      if (el("error").textContent) throw new Error(el("error").textContent);
      if (el("chart-cost-value").textContent !== initialCost &&
          Number(liveBar.getAttribute("height")) > initialHeight) {
        advanced = true; break;
      }
    }
    check(advanced && el("chart-plot").children[1] === liveBar, "The budget must update on its own without replacing the cost bar.");
    el("budget-rate").dispatchEvent(new Event("blur"));
    await click("tab-tracker", () => visible("page-tracker"));
    await wait(120);
    await click("pause", () => visible("resume"));
    check(visible("stop-enabled") && !visible("stop-disabled"),
      "Expected enabled vector transport styling.");
    await click("resume", () => visible("pause"));
    await finishSession();
    check(!visible("panel-tabs"), "Summary must not display the recording tabs.");
    const summary = await layout(["doc-title", "clock-ring", "session-info", "continue-stage", "new-stage", "adjust-time", "erase-record"]);
    const data = JSON.parse((await host(id).read()).text);
    check(data.sessions.length === 1 && data.sessions[0].elapsedMs > 0 && !target(id).saved, "Expected one pending timed session.");
    check(data.stages[0].policy.idleAfterSeconds === 60, "Expected one minute saved as 60 seconds.");
    check(data.stages[0].policy.autoResumeAfterIdle === true, "Expected automatic idle resume for older readers.");
    check(data.schemaVersion === 5 && /^\d{4}-\d{2}-\d{2}$/.test(data.sessions[0].date) && data.projectBudget.hourlyCents === 12050
      && data.projectBudget.budgetCents === 250000 && !data.sessions[0].rate, "Expected a document-level project budget.");
    firstElapsedMs = data.sessions[0].elapsedMs;
    await save(id);
    await until(() => el("storage").textContent === "Histórico salvo no PSD.", "saved");
    await close(id);
    return { passiveSetup: true, timerControls: true, savedSessions: 1, budgetSaved: true, decimalFormat: true,
      clockViews: 3, placeholderTabs: 1, historyReport: true, budgetChart: true, pickerOptions, home, running, budgetLayout, summary };
  }
  async function panelNext() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary") && el("storage").textContent === "Histórico salvo no PSD.", "automatic saved history");
    const parts = /^(\d+):(\d{2}):(\d{2}),(\d{3})$/.exec(el("history").textContent);
    check(parts && ((Number(parts[1]) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000
      + Number(parts[4]) === firstElapsedMs, "Automatic preview lost recorded milliseconds.");
    check(!visible("transport") && target(id).saved, "Reading saved time modified the file.");
    const originalThreshold = await photoshop.core.getUserIdleTime();
    await click("continue-stage", () => visible("transport"));
    check(await photoshop.core.getUserIdleTime() === 60, "Expected the saved idle policy when continuing.");
    await click("tab-budget", () => visible("page-budget"));
    el("budget-rate").value = "3600";
    el("budget-price").value = "0";
    el("budget-price").dispatchEvent(new Event("blur"));
    await until(() => el("budget-status").textContent.startsWith("Acima do orçamento"), "live budget update");
    await click("tab-tracker", () => visible("page-tracker"));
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
    return { autoDisplayedMs: firstElapsedMs, idleThresholdRestored: true, reusedArtistAndStage: true,
      discardedPendingEdit: true, totalTimeUsedForCost: true, aboveBudget: true };
  }
  async function panelRecover() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary"), "saved history after reload");
    el("adjust-time").click();
    await until(() => el("recovery-summary").textContent.includes("cópia local"), "recovery choice");
    await wait(300);
    el("recover").click();
    await until(() => visible("correction-form"), "manual time after recovery");
    check(JSON.parse((await host(id).read()).text).sessions.length === 2, "Recovery did not restore two sessions.");
    await save(id);
    await click("cancel-correction", () => visible("history-summary"));
    await click("continue-stage", () => visible("transport"));
    await wait(120);
    await finishSession();
    const unsaved = JSON.parse((await host(id).read()).text);
    check(unsaved.sessions.length === 3 && !target(id).saved,
      "Expected a third unsaved session in the recovery journal.");
    await close(id);
    return { recoveredSessions: 2, openDocuments: 0 };
  }
  async function panelKeep() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary"), "reopen before discard");
    el("adjust-time").click();
    await until(() => el("recovery-summary").textContent.includes("cópia local"), "recovery choice");
    await wait(300);
    el("keep").click();
    await until(() => visible("correction-form"), "return from discarded recovery");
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
    const addition = await layout(["doc-title", "artist", "stage", "correction-duration", "apply-correction", "cancel-correction"]);
    el("correction-duration").value = "00:15";
    await click("apply-correction", () => visible("history-summary"));
    const data = JSON.parse((await host(id).read()).text);
    const session = before.sessions[0];
    check(data.schemaVersion === 5 && /^\d{4}-\d{2}-\d{2}$/.test(data.corrections[0].date) && JSON.stringify(data.sessions) === JSON.stringify(before.sessions)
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
    return { additions: 1, addedMs: 900000, sessionsPreserved: true, costRecalculated: true, addition };
  }
  async function panelVerifyCorrections() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    await until(() => visible("history-summary"), "saved corrections preview");
    check(el("history").textContent === clock(firstElapsedMs + 900000, true)
      && el("storage").textContent === "Histórico salvo no PSD." && target(id).saved,
      "The PSD did not reopen with the adjusted duration.");
    const stored = JSON.parse((await host(id).read()).text);
    check(stored.corrections[0].reason === "Inclusão manual", "The recorded adjustment was lost.");
    await close(id);
    return { adjustedTimeRestored: true, auditRestored: true, openDocuments: 0 };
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
    const { documentId } = JSON.parse((await host(id).read()).text);
    const key = "pstt.recovery.v1." + documentId;
    const button = el("erase-record");
    button.dispatchEvent(new Event("pointerdown"));
    button.dispatchEvent(new Event("pointerup"));
    check((await host(id).privacyStatus()).present, "A quick click erased tracker data.");
    button.dispatchEvent(new Event("pointerdown"));
    await wait(500);
    check(parseFloat(el("erase-fill").style.width) > 0 && parseFloat(el("erase-fill").style.width) < 100, "Hold progress did not advance.");
    button.dispatchEvent(new Event("pointercancel"));
    check(parseFloat(el("erase-fill").style.width) === 0 && (await host(id).privacyStatus()).present, "Cancellation did not reset safely.");
    button.dispatchEvent(new Event("pointerdown"));
    await wait(1300);
    button.dispatchEvent(new Event("pointerup"));
    await until(() => el("privacy-status").textContent.includes("Salve o PSD"), "held erase");
    check(!visible("transport") && !visible("history-summary") && !visible("project-finances"), "Erasure left tracker UI active.");
    check(cache.getItem(key) === null, "Erasure left a matching recovery checkpoint.");
    check(!(await host(id).privacyStatus()).present && !target(id).saved, "Erasure did not clear the unsaved document.");
    const remaining = adapter.values(await adapter.read(id));
    check(remaining.probe === undefined && remaining.unrelated === "Synthetic label for PS Time Tracker",
      "Erasure did not preserve unrelated XMP or left an extra tracker property.");
    await save(id);
    await until(() => el("privacy-status").textContent.includes("confirmada"), "verified save");
    await close(id);
    return { holdToErase: true, quickClickDidNotErase: true, recoveryRemoved: true, namespaceRemoved: true };
  }
  async function panelVerifyErase() {
    const id = photoshop.app.activeDocument.id;
    target(id);
    check(!(await host(id).privacyStatus()).present, "Saved tracker metadata reappeared.");
    await until(() => visible("setup"), "clean onboarding");
    check(!visible("history-summary") && !visible("project-finances"),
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
    return { openDocuments: 0 };
  }
  return { panelConnect, panelLayout, panelFirst, panelNext, panelRecover, panelKeep, panelCopy, panelErase,
    panelVerifyErase, panelWatchPrivacy, panelCloseWarning, panelChooseReopen, panelConfirmReopened, panelCleanup,
    panelPreviewDelivery: () => panelCopy(true), panelSaveDelivery, panelCorrectTime, panelVerifyCorrections,
    panelImport, panelPreviewBudget };
}
module.exports = { makePanelObservation };
