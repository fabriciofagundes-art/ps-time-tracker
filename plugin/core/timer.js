const modes = new Set(["free", "photoshop", "document"]);
const stopReasons = new Set(["manual", "document-closed", "host-unloaded"]);

function isDocumentId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function readTrackingPolicy({ mode, idleAfterSeconds = null, autoResumeAfterIdle = false }) {
  if (!modes.has(mode)
      || (idleAfterSeconds !== null && (!Number.isSafeInteger(idleAfterSeconds) || idleAfterSeconds < 1))
      || typeof autoResumeAfterIdle !== "boolean") {
    throw new TypeError("Invalid timer policy.");
  }
  return { mode, idleAfterSeconds, autoResumeAfterIdle };
}

function createTimer(now) {
  if (typeof now !== "function") throw new TypeError("A millisecond clock is required.");

  let lastTimestamp = 0;
  const context = { foreground: null, activeDocumentId: null, idle: false, suspended: false };
  let session = null;

  function readTime() {
    const timestamp = now();
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new RangeError("The clock must return nonnegative integer milliseconds.");
    }
    lastTimestamp = Math.max(lastTimestamp, timestamp);
    return lastTimestamp;
  }

  function pauseReasons() {
    if (!session || session.stopReason) return [];
    const reasons = [];
    if (session.manuallyPaused) reasons.push("manual");
    if (context.suspended) reasons.push("suspended");
    if (session.mode !== "free") {
      if (context.foreground === null) reasons.push("foreground-unconfirmed");
      else if (!context.foreground) reasons.push("photoshop-background");
      if (session.mode === "document" && context.activeDocumentId !== session.documentId) {
        reasons.push("document-inactive");
      }
      if (session.idleAfterSeconds !== null && (context.idle || session.idleResumeRequired)) {
        reasons.push("inactive");
      }
    }
    return reasons;
  }

  function snapshotAt(timestamp) {
    const reasons = pauseReasons();
    let state = "idle";
    if (session?.stopReason) state = "stopped";
    else if (session?.manuallyPaused) state = "manual-paused";
    else if (reasons.length) state = "auto-paused";
    else if (session) state = "active";

    const activeMs = session?.activeSince == null ? 0 : timestamp - session.activeSince;
    return {
      state,
      documentId: session?.documentId ?? null,
      mode: session?.mode ?? null,
      elapsedMs: (session?.elapsedMs ?? 0) + activeMs,
      pauseReasons: reasons,
      stopReason: session?.stopReason ?? null
    };
  }

  function transition(change) {
    const timestamp = readTime();
    if (session?.activeSince != null) {
      session.elapsedMs += timestamp - session.activeSince;
      session.activeSince = null;
    }
    change();
    if (session && !session.stopReason && pauseReasons().length === 0) {
      session.activeSince = timestamp;
    }
    return snapshotAt(timestamp);
  }

  function start({ documentId, ...policy }) {
    if (session && !session.stopReason) throw new Error("Stop the current timer before starting another.");
    if (!isDocumentId(documentId)) throw new TypeError("Invalid Photoshop document ID.");
    const { mode, idleAfterSeconds, autoResumeAfterIdle } = readTrackingPolicy(policy);
    return transition(() => {
      const idleEnabled = mode !== "free" && idleAfterSeconds !== null;
      session = {
        documentId, mode, autoResumeAfterIdle,
        idleAfterSeconds: idleEnabled ? idleAfterSeconds : null,
        idleResumeRequired: idleEnabled && context.idle && !autoResumeAfterIdle,
        manuallyPaused: false, activeSince: null, elapsedMs: 0, stopReason: null
      };
    });
  }

  function updateContext({
    foreground = context.foreground,
    activeDocumentId = context.activeDocumentId,
    idle = context.idle,
    suspended = context.suspended
  }) {
    if ((foreground !== null && typeof foreground !== "boolean")
        || (activeDocumentId !== null && !isDocumentId(activeDocumentId))
        || typeof idle !== "boolean" || typeof suspended !== "boolean") {
      throw new TypeError("Invalid Photoshop timing context.");
    }
    return transition(() => {
      Object.assign(context, { foreground, activeDocumentId, idle, suspended });
      if (idle && session && !session.stopReason && session.idleAfterSeconds !== null
          && !session.autoResumeAfterIdle) {
        session.idleResumeRequired = true;
      }
    });
  }

  function pause() {
    return transition(() => {
      if (session && !session.stopReason) session.manuallyPaused = true;
    });
  }

  function resume() {
    return transition(() => {
      if (!session || session.stopReason) return;
      session.manuallyPaused = false;
      if (!context.idle) session.idleResumeRequired = false;
    });
  }

  function stop(reason = "manual") {
    if (!stopReasons.has(reason)) throw new TypeError("Invalid timer stop reason.");
    return transition(() => {
      if (session && !session.stopReason) session.stopReason = reason;
    });
  }

  return {
    start, updateContext, pause, resume, stop,
    documentClosed(documentId) {
      return session?.documentId === documentId ? stop("document-closed") : snapshotAt(readTime());
    },
    snapshot() { return snapshotAt(readTime()); }
  };
}

module.exports = { createTimer, readTrackingPolicy };
