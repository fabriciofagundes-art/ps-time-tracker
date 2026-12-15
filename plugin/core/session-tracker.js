// Own one timer for all open documents. Work logs hold portable IDs; timer IDs are host-local.
function createSessionTracker(timer) {
  let current = null;
  let starting = false;
  let disconnecting;

  function reconcile(state) {
    if (current && !starting && state.state === "stopped") {
      if (state.documentId !== current.hostDocumentId) throw new Error("The timer no longer matches its session.");
      current.reservation.complete(state.elapsedMs);
      current = null;
    }
    return state;
  }

  function snapshot() { return reconcile(timer.snapshot()); }

  function requireReady() {
    if (starting) throw new Error("Wait for the timer to finish starting.");
    if (disconnecting) throw new Error("The session tracker is disconnected.");
  }

  return {
    async start({ workLog, hostDocumentId, artistId, stageId, date }) {
      requireReady();
      snapshot();
      if (current) throw new Error("Stop the current session before starting another.");
      const reservation = workLog.beginSession(artistId, stageId, date);
      current = { reservation, hostDocumentId, workLog };
      starting = true;
      try {
        await timer.start({ ...reservation.policy, documentId: hostDocumentId });
      } catch (error) {
        reservation.cancel();
        current = null;
        throw error;
      } finally {
        starting = false;
      }
      return snapshot();
    },
    pause() { requireReady(); return reconcile(timer.pause()); },
    resume() { requireReady(); return reconcile(timer.resume()); },
    stop() { requireReady(); return reconcile(timer.stop()); },
    snapshot,
    checkpoint(workLog) {
      const state = snapshot();
      const data = workLog.snapshot();
      if (!starting && current?.workLog === workLog) {
        const session = current.reservation.checkpoint(state.elapsedMs);
        if (session) {
          data.sessions.push(session);
          if (session.date) data.schemaVersion = 5;
        }
      }
      return data;
    },
    disconnect() {
      if (!disconnecting) {
        requireReady();
        disconnecting = Promise.resolve().then(() => timer.disconnect()).then(reconcile, (error) => {
          // The adapter can stop successfully even when removing an observer fails.
          snapshot();
          throw error;
        });
      }
      return disconnecting;
    }
  };
}

module.exports = { createSessionTracker };
