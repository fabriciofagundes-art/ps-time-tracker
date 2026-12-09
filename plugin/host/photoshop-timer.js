const { createTimer } = require("../core/timer.js");

const documentEvents = ["open", "make", "select", "close"];

function monotonicNow() {
  if (typeof globalThis.performance?.now !== "function") {
    throw new Error("This UXP runtime does not expose a monotonic clock.");
  }
  return Math.floor(globalThis.performance.now());
}

async function connectPhotoshopTimer({ app, action, core }, { eventTarget = globalThis.window, now = monotonicNow } = {}) {
  const timer = createTimer(now);
  // Fail early on runtimes without a usable clock, before registering any observers.
  timer.snapshot();
  let connected = true;
  let startRequest = 0;
  let disconnecting;
  const unsubscribe = [];

  function isOpen(documentId) {
    return Array.from(app.documents).some((doc) => doc.id === documentId);
  }

  function refresh(context = {}) {
    const current = timer.snapshot();
    if (!connected) return current;
    if (current.documentId !== null && current.state !== "stopped" && !isOpen(current.documentId)) {
      timer.documentClosed(current.documentId);
    }
    const activeDocumentId = app.documents.length ? app.activeDocument?.id ?? null : null;
    return timer.updateContext({ activeDocumentId, ...context });
  }

  function onDocuments(event, descriptor) {
    if (!connected) return;
    if (event === "close") {
      const ids = Array.isArray(descriptor?.documentID) ? descriptor.documentID : [descriptor?.documentID];
      // A missing descriptor ID is handled by reconciling the live document list.
      for (const id of ids) if (Number.isSafeInteger(id) && id > 0) timer.documentClosed(id);
    }
    refresh();
  }

  function onForeground(event, descriptor) {
    if (event === "activationChanged" && typeof descriptor?.active === "boolean") {
      refresh({ foreground: descriptor.active });
    }
  }

  function onIdle(event, descriptor) {
    if (event === "userIdle") refresh({ idle: descriptor?.idleEnd !== true });
  }

  function onSleep() { refresh({ suspended: true, foreground: null }); }
  function onWake() { refresh({ suspended: false, foreground: null }); }

  function disconnect() {
    if (disconnecting) return disconnecting;
    connected = false;
    startRequest += 1;
    disconnecting = (async () => {
      try {
        return timer.stop("host-unloaded");
      } finally {
        const cleanup = await Promise.allSettled(unsubscribe.map((remove) => Promise.resolve().then(remove)));
        if (cleanup.some(({ status }) => status === "rejected")) {
          throw new Error("A Photoshop timer observer could not be removed.");
        }
      }
    })();
    return disconnecting;
  }

  const listeners = [
    [action, [documentEvents], onDocuments],
    [core, ["OS", ["activationChanged"]], onForeground],
    [core, ["UI", ["userIdle"]], onIdle]
  ];

  try {
    for (const [api, events, listener] of listeners) {
      await api.addNotificationListener(...events, listener);
      unsubscribe.push(() => api.removeNotificationListener(...events, listener));
    }
    for (const [event, listener] of [["sleep", onSleep], ["awake", onWake]]) {
      eventTarget.addEventListener(event, listener);
      unsubscribe.push(() => eventTarget.removeEventListener(event, listener));
    }
    refresh();
  } catch (error) {
    try { await disconnect(); } catch {}
    throw error;
  }

  return {
    async start(policy) {
      if (!connected) throw new Error("The Photoshop timer is disconnected.");
      const request = ++startRequest;
      const threshold = policy.idleAfterSeconds;
      if (policy.mode !== "free" && threshold != null) {
        if (!Number.isSafeInteger(threshold) || threshold < 1
            || await core.getUserIdleTime() !== threshold) {
          throw new Error("Photoshop's idle notification threshold does not match the requested policy.");
        }
      }
      if (request !== startRequest) throw new Error("The timer start request was cancelled.");
      if (!isOpen(policy.documentId)) throw new Error("The tracked document must be open in Photoshop.");
      refresh();
      return timer.start(policy);
    },
    pause() { refresh(); return timer.pause(); },
    resume() { refresh(); return timer.resume(); },
    stop() { startRequest += 1; refresh(); return timer.stop(); },
    snapshot() { return refresh(); },
    disconnect
  };
}

module.exports = { connectPhotoshopTimer };
