const photoshop = require("photoshop");
const { app, core } = photoshop;
const { connectPhotoshopTimer } = require("./host/photoshop-timer.js");
const { assertEmpty } = require("./safety.js");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function makeTimerObservation(emit, lifecycle) {
  let timer;
  let freeElapsedMs;

  function fixtureState() {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe, "An unknown Photoshop document is open.");
    return state;
  }

  function targetA(state) {
    const a = state.docs.find(({ label }) => label === "a");
    check(a, "Fixture A is not open.");
    return a;
  }

  async function connect() {
    assertEmpty(app);
    check(!timer, "The timer observation already has a connection.");
    timer = await connectPhotoshopTimer(photoshop);
    return { idleSeconds: await core.getUserIdleTime() };
  }

  async function exerciseFree() {
    const { id } = targetA(fixtureState());
    await timer.start({ documentId: id, mode: "free" });
    await wait(80);
    const paused = timer.pause();
    await wait(80);
    const frozen = timer.snapshot();
    check(paused.elapsedMs > 0 && paused.state === "manual-paused"
      && frozen.elapsedMs === paused.elapsedMs, "Manual pause did not freeze elapsed time.");
    timer.resume();
    await wait(80);
    const resumed = timer.snapshot();
    check(resumed.state === "active" && resumed.elapsedMs > frozen.elapsedMs,
      "Manual resume did not restart elapsed time.");
    freeElapsedMs = resumed.elapsedMs;
    return { pausedMs: paused.elapsedMs, frozenMs: frozen.elapsedMs, resumedMs: resumed.elapsedMs };
  }

  async function exerciseSwitch() {
    const state = fixtureState();
    const { id } = targetA(state);
    const free = timer.snapshot();
    check(state.active === "b" && free.documentId === id && free.state === "active"
      && free.elapsedMs > freeElapsedMs, "Free mode lost attribution or paused when B became active.");
    timer.stop();
    const waiting = await timer.start({ documentId: id, mode: "document" });
    check(waiting.state === "auto-paused" && waiting.pauseReasons.includes("document-inactive"),
      "Document mode did not pause with B active.");
    return { freeMs: free.elapsedMs, documentPauseReasons: waiting.pauseReasons };
  }

  async function exerciseReactivation() {
    const state = fixtureState();
    check(state.active === "a", "Fixture A was not activated.");
    const document = timer.snapshot();
    check(!document.pauseReasons.includes("document-inactive"), "Document mode did not observe A.");
    await core.executeAsModal(() => {
      check(fixtureState().active === "a", "Fixture A must remain active before bringing Photoshop forward.");
      app.bringToFront();
    }, { commandName: "Activate PS Time Tracker fixture", interactive: true });
    await wait(160);
    const observed = timer.snapshot();
    return { state: observed.state, elapsedMs: observed.elapsedMs, pauseReasons: observed.pauseReasons };
  }

  async function finish() {
    const current = fixtureState();
    if (current.docs.length > 0) await core.executeAsModal(async () => {
      for (const { id, label } of fixtureState().docs) {
        const found = fixtureState().docs.find((item) => item.id === id && item.label === label && item.saved);
        check(found, "Only saved fixtures can be closed.");
        const doc = Array.from(app.documents).find((item) => item.id === id);
        check(doc, "The fixture closed before cleanup.");
        doc.closeWithoutSaving();
      }
    }, { commandName: "Close PS Time Tracker timer fixtures" });
    assertEmpty(app);
    const closed = timer?.snapshot();
    await timer?.disconnect();
    timer = null;
    return { stopReason: closed?.stopReason ?? null, openDocuments: 0 };
  }

  const operations = { connect, exerciseFree, exerciseSwitch, exerciseReactivation, finish };
  return async function observe(operation, request) {
    try {
      const observation = await operations[operation]();
      emit({ phase: "timer-" + operation, request, result: "PASS", ...observation });
    } catch (error) {
      emit({ phase: "timer-" + operation, request, result: "FAIL",
        reason: String(error.message ?? error).slice(0, 140) });
    }
  };
}

module.exports = { makeTimerObservation };
