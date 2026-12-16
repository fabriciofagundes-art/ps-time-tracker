"use strict";

// Each play/stop supersedes every earlier request in both runtimes.
function createWebSound({view, events, onError, now = Date.now}) {
  let serial = 0, ready = false, disposed = false, current;
  function send(message) { view.postMessage(message); }
  function stop() {
    if (!current) return;
    current = undefined;
    if (ready) {
      try { send({op:"stop", id:++serial}); } catch { /* page already unloaded */ }
    }
  }
  function fail(reason) {
    if (!current) return;
    const {kind} = current;
    stop();
    onError(kind + ":web:" + reason);
  }
  function dispatch() {
    if (!ready || !current || current.sent) return;
    if (now() >= current.expiresAt) { fail("expired"); return; }
    current.sent = true;
    try { send({op:"play", id:current.id, kind:current.kind, expiresAt:current.expiresAt}); }
    catch { fail("bridge"); }
  }
  function receive({source, data}) {
    if (disposed || source !== view || !data) return;
    if (data.event === "ready") { ready = true; dispatch(); return; }
    if (!current || data.id !== current.id) return;
    if (data.event === "source-start") current.started = true;
    if (data.event === "ended") current = undefined;
    if (data.event === "error" || data.event === "expired") fail(data.event);
  }
  function loadError() { ready = false; fail("load"); }
  events.addEventListener("message", receive);
  view.addEventListener("loaderror", loadError);
  view.src = "plugin:/pomodoro-audio.html";
  return {
    play(kind, expiresAt = now() + 1000) {
      if (disposed || !["focus","break"].includes(kind)) return;
      stop();
      current = {kind, id:++serial, expiresAt, sent:false, started:false};
      dispatch();
    },
    stop,
    check() {
      if (!current) return;
      // Allow for the return trip of a start acknowledgement. The page enforces
      // the original deadline immediately before starting the output node.
      if (now() > current.expiresAt + (current.started ? 4000 : 1000)) fail("timeout");
    },
    dispose() {
      stop(); disposed = true;
      events.removeEventListener("message", receive);
      view.removeEventListener("loaderror", loadError);
      view.remove();
    }
  };
}
module.exports = { createWebSound };
