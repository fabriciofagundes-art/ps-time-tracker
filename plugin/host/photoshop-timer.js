const { createTimer, readTrackingPolicy } = require("../core/timer.js");

const documentEvents = ["open", "make", "select", "close"];

function monotonicNow() {
  if (typeof globalThis.performance?.now !== "function") {
    throw new Error("This UXP runtime does not expose a monotonic clock.");
  }
  return Math.floor(globalThis.performance.now());
}

async function connectPhotoshopTimer({ app, action, core }, { eventTarget = globalThis.window, now = monotonicNow, initialForeground = null } = {}) {
  const timer = createTimer(now);
  // Fail early on runtimes without a usable clock, before registering any observers.
  timer.snapshot();
  let connected = true;
  let startRequest = 0;
  let disconnecting;
  const unsubscribe = [];
  let foreground = initialForeground;
  let idleOverride = null;
  let pending = Promise.resolve();

  // Serialize configuration and restoration, including stops during an async start.
  function enqueue(task) {
    const operation = pending.then(task);
    pending = operation.catch(() => {});
    return operation;
  }

  async function restoreIdleThreshold() {
    if (!idleOverride) return;
    const { original, requested } = idleOverride;
    if (await core.getUserIdleTime() === requested) await core.setUserIdleTime(original);
    idleOverride = null;
  }

  function queueIdleRestoration() {
    const previous = idleOverride;
    if (previous) enqueue(() => previous === idleOverride && restoreIdleThreshold());
  }

  function finishDocument(id) {
    const current = timer.snapshot();
    if (current.documentId === id && current.state !== "stopped") {
      timer.documentClosed(id);
      queueIdleRestoration();
    }
  }

  function isOpen(documentId) {
    return Array.from(app.documents).some((doc) => doc.id === documentId);
  }

  function refresh(context = {}) {
    const current = timer.snapshot();
    if (!connected) return current;
    if (current.documentId !== null && current.state !== "stopped" && !isOpen(current.documentId)) {
      finishDocument(current.documentId);
    }
    const activeDocumentId = app.documents.length ? app.activeDocument?.id ?? null : null;
    return timer.updateContext({ activeDocumentId, foreground, ...context });
  }

  function onDocuments(event, descriptor) {
    if (!connected) return;
    if (event === "close") {
      const ids = Array.isArray(descriptor?.documentID) ? descriptor.documentID : [descriptor?.documentID];
      // A missing descriptor ID is handled by reconciling the live document list.
      for (const id of ids) if (Number.isSafeInteger(id) && id > 0) finishDocument(id);
    }
    refresh();
  }

  function onForeground(event, descriptor) {
    if (event === "activationChanged" && typeof descriptor?.active === "boolean") {
      const changed = foreground !== descriptor.active;
      foreground = descriptor.active;
      refresh(changed ? { idle: false } : {});
    }
  }

  function onIdle(event, descriptor) {
    if (event === "userIdle" && foreground !== false) {
      // Photoshop emits this notification only while it is in the foreground.
      foreground = true;
      refresh({ idle: descriptor?.idleEnd !== true });
    }
  }

  function onSleep() { foreground = null; refresh({ suspended: true, idle: false }); }
  function onWake() { foreground = null; refresh({ suspended: false, idle: false }); }

  function disconnect() {
    if (disconnecting) return disconnecting;
    connected = false;
    startRequest += 1;
    disconnecting = (async () => {
      try {
        const stopped = timer.stop("host-unloaded");
        await enqueue(restoreIdleThreshold);
        return stopped;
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
      const { idleAfterSeconds } = readTrackingPolicy(policy);
      const ensureCurrent = () => {
        if (request !== startRequest) throw new Error("The timer start request was cancelled.");
        if (!isOpen(policy.documentId)) throw new Error("The tracked document must be open in Photoshop.");
      };
      return enqueue(async () => {
        ensureCurrent();
        const current = refresh();
        if (current.state !== "idle" && current.state !== "stopped") throw new Error("Stop the current timer before starting another.");
        await restoreIdleThreshold();
        try {
          if (idleAfterSeconds !== null) {
            const original = await core.getUserIdleTime();
            ensureCurrent();
            if (!Number.isSafeInteger(original) || original < 0) throw new Error("Não foi possível consultar o intervalo de inatividade do Photoshop.");
            if (original !== idleAfterSeconds) {
              idleOverride = { original, requested: idleAfterSeconds };
              await core.setUserIdleTime(idleAfterSeconds);
              if (await core.getUserIdleTime() !== idleAfterSeconds) throw new Error("O Photoshop não aceitou o intervalo de inatividade.");
            }
          }
          ensureCurrent();
          refresh({ idle: false });
          return timer.start(policy);
        } catch (error) {
          await restoreIdleThreshold();
          throw error;
        }
      });
    },
    confirmForeground() { foreground = true; refresh(); },
    pause() { refresh(); return timer.pause(); },
    resume() { refresh(); return timer.resume(); },
    stop() {
      startRequest += 1;
      refresh();
      const stopped = timer.stop();
      queueIdleRestoration();
      return stopped;
    },
    snapshot() { return refresh(); },
    disconnect
  };
}

module.exports = { connectPhotoshopTimer };
