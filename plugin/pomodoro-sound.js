"use strict";

// Load the mounted, single-use native player before calling play.
const sources = Object.freeze({
  focus: "plugin:/assets/sounds/focus.wav",
  break: "plugin:/assets/sounds/break.wav"
});
function createPomodoroSound({ byId, createMedia = () => document.createElement("video"),
  now = () => performance.now(), onError = () => {} }) {
  const host = byId("pomodoro-sound-host");
  let active = null, disposed = false;
  function release(state, completed = false) {
    if (!state || active !== state) return;
    active = null;
    const {media, handlers} = state;
    for (const [event, fn] of Object.entries(handlers)) {
      try { media.removeEventListener?.(event, fn); } catch {}
    }
    // Do not seek/reset a completed decoder before removing it.
    if (!completed) {
      try {
        if (typeof media.pause === "function") media.pause();
        else media.stop?.();
      } catch {}
    }
    try { if (media.parentNode === host) host.removeChild(media); } catch {}
  }
  function stop() { release(active); }
  function failure(state, reason) {
    if (disposed || active !== state) return;
    let code;
    try { code = state.media.error?.code; } catch {}
    const detail = state.kind + ":" + state.phase + ":" + reason +
      (Number.isInteger(code) && code > 0 ? ":E" + code : "");
    release(state);
    onError(detail);
  }
  function start(state) {
    if (active !== state || state.phase !== "load") return;
    state.phase = "play"; state.started = now();
    try {
      const promise = state.media.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => failure(state,"rejected"));
    } catch { failure(state,"exception"); }
  }
  function play(kind) {
    if (disposed) return;
    stop();
    if (!Object.prototype.hasOwnProperty.call(sources,kind)) return;
    let state;
    try {
      const media = createMedia(kind);
      if (!host || typeof media?.play !== "function" || typeof media.load !== "function")
        throw Error("Media unavailable");
      state = {media, kind, phase:"load", started:now(), handlers:{}};
      state.handlers = {
        loadeddata: () => start(state),
        play: () => { if (active === state && state.phase === "play") { state.phase = "playing"; state.started = now(); } },
        error: () => failure(state,"native"),
        ended: () => { if (state.phase !== "load") release(state,true); }
      };
      active = state;
      for (const [event,fn] of Object.entries(state.handlers)) media.addEventListener(event,fn);
      for (const [key,value] of Object.entries({"class":"pomodoro-media","aria-hidden":"true","tabindex":"-1","width":"1","height":"1","preload":"none"}))
        media.setAttribute(key,value);
      host.appendChild(media);
      media.loop = false;
      media.muted = false;
      media.src = sources[kind];
      media.setAttribute("preload","auto");
      if (active === state && state.phase === "load") {
        const promise = media.load();
        if (promise && typeof promise.catch === "function") promise.catch(() => failure(state,"load-rejected"));
      }
    } catch {
      if (state && active === state) failure(state,"exception");
      else if (!state) onError(kind+":setup:unavailable");
    }
  }
  function check() {
    const state = active;
    if (!state) return;
    try {
      if (state.phase !== "load" && state.media.ended === true) { release(state,true); return; }
      if (now() - state.started > 8000) {
        if (state.phase !== "load" && state.media.duration > 0 &&
            state.media.currentTime >= state.media.duration - 0.05) release(state,true);
        else failure(state,"timeout");
      }
    } catch { failure(state,"exception"); }
  }
  return {play,stop,check,dispose() { disposed = true; stop(); }};
}
module.exports = { createPomodoroSound };
