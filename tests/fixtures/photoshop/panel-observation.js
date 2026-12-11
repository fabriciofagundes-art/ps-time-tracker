const photoshop = require("photoshop");
const { xmp } = require("uxp");
const { mountPanel } = require("./panel.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { assertEmpty } = require("./safety.js");

function makePanelObservation(lifecycle) {
  let panel;
  let firstElapsedMs;
  const prefix = require("./config.js").runId + ".";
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
    check(state.safe && state.docs.some((doc) => doc.id === id && doc.label === "a"), "Expected generated fixture A.");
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
  const visible = (id) => el(id).style.display === "block";
  async function click(id, predicate) {
    el(id).click();
    await until(predicate, id);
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
    panel.refresh();
  }
  async function panelConnect() {
    assertEmpty(photoshop.app);
    panel = mountPanel({ photoshop, xmp, cache, requireDocument: target, synthetic: true });
    return { empty: !visible("welcome") };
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
    await until(() => visible("welcome"), "onboarding");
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
    check(!el("billing-enabled").checked && !visible("billing-fields"), "Billing must default to off.");
    check(!el("document-currency") && !el("artist-currency"), "Project amounts should have no currency selector.");
    el("billing-enabled").checked = true;
    await until(() => visible("billing-fields"), "billing opt-in");
    el("document-rate").value = "120.5";
    el("project-budget").value = "2500";
    await click("apply-billing", () => visible("project-finances"));
    check(el("document-rate").value === "120,50" && el("project-budget").value === "2500,00",
      "Expected both inputs formatted to two decimal places.");
    check(el("budget-status").textContent === "Dentro do orçamento · folga de 2500,00",
      "Expected an untouched budget before recording any time.");
    await click("start", () => visible("transport"));
    await wait(120);
    await click("pause", () => visible("resume"));
    await click("resume", () => visible("pause"));
    await click("stop", () => visible("setup"));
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
    return { optOutClean: true, timerControls: true, savedSessions: 1, budgetSaved: true, decimalFormat: true };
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
    await click("inspect", () => visible("setup"));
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
    await click("stop", () => visible("setup"));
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
    el("billing-enabled").checked = false;
    await click("apply-billing", () => !visible("billing-fields") && !visible("project-finances"));
    await click("start", () => visible("transport"));
    await wait(120);
    await click("stop", () => visible("setup"));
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
  async function panelCleanup() {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe && state.docs.every((doc) => doc.label === "a"), "Test cleanup refused an unknown document.");
    await panel?.dispose();
    for (const { id } of state.docs) {
      await photoshop.core.executeAsModal(() => target(id).closeWithoutSaving(), { commandName: "Close generated panel fixture" });
    }
    assertEmpty(photoshop.app);
    cache.removeItem("pstt.default-mode.v1");
    cache.removeItem("pstt.remembered-artist.v1");
    return { openDocuments: 0 };
  }
  return { panelConnect, panelLayout, panelFirst, panelNext, panelRecover, panelKeep, panelCleanup };
}
module.exports = { makePanelObservation };
