const photoshop = require("photoshop");
const { app, core } = photoshop;
const { connectPhotoshopTimer } = require("./host/photoshop-timer.js");
const { createArtistProfiles, createWorkLog } = require("./core/work-log.js");
const { createSessionTracker } = require("./core/session-tracker.js");
const { assertEmpty } = require("./safety.js");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function makeTimerObservation(emit, lifecycle) {
  let timer;
  let freeElapsedMs;
  let counter = 0;
  const newId = () => "fixture-id-" + (++counter);
  const profiles = createArtistProfiles(newId);
  const artistA = profiles.create("Synthetic artist A");
  const artistB = profiles.create("Synthetic artist B");
  const workLog = createWorkLog({ documentId: "synthetic-document-a", newId, profiles });
  workLog.addArtist(artistA.id);
  workLog.addArtist(artistB.id);
  const draft = workLog.addStage("Draft");
  const review = workLog.addStage("Review");

  function start(documentId, artistId, stageId) {
    return timer.start({ workLog, hostDocumentId: documentId, artistId, stageId });
  }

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
    timer = createSessionTracker(await connectPhotoshopTimer(photoshop));
    return { idleSeconds: await core.getUserIdleTime() };
  }

  async function exerciseFree() {
    const { id } = targetA(fixtureState());
    await start(id, artistA.id, draft.id);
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
    await start(id, artistB.id, review.id);
    await wait(80);
    timer.stop();

    const [first, second] = workLog.snapshot().sessions;
    check(first?.artistId === artistA.id && first.stageId === draft.id && first.elapsedMs >= free.elapsedMs,
      "The first session lost its elapsed time or attribution.");
    check(second?.artistId === artistB.id && second.stageId === review.id && second.elapsedMs > 0,
      "The second session was not assigned to the new artist and stage.");
    workLog.setStageArchived(draft.id, true);
    workLog.moveStage(review.id, 0);
    workLog.updateStagePolicy(review.id, { mode: "document" });
    const waiting = await start(id, artistB.id, review.id);
    check(waiting.state === "auto-paused" && waiting.pauseReasons.includes("document-inactive"),
      "Document mode did not pause with B active.");
    return {
      freeMs: free.elapsedMs, documentPauseReasons: waiting.pauseReasons,
      artistStageSessions: [{ artist: "A", stage: "Draft", elapsedMs: first.elapsedMs },
        { artist: "B", stage: "Review", elapsedMs: second.elapsedMs }]
    };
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

  async function focusStart() {
    const { id } = targetA(fixtureState());
    if (timer.snapshot().state !== "idle") timer.stop();
    workLog.updateStagePolicy(review.id, { mode: "document" });
    return start(id, artistA.id, review.id);
  }

  function focusSample() {
    fixtureState();
    return timer.snapshot();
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
    const { sessions, stages } = workLog.snapshot();
    return {
      stopReason: closed?.stopReason ?? null, openDocuments: 0, sessionCount: sessions.length,
      archivedStageRetained: stages.some((stage) => stage.id === draft.id && stage.archived)
        && sessions.some((session) => session.stageId === draft.id && session.artistId === artistA.id)
    };
  }

  const operations = { focusStart, focusSample, connect, exerciseFree, exerciseSwitch, exerciseReactivation, finish,
    ...require("./storage-observation.js").makeStorageObservation(lifecycle) };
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
