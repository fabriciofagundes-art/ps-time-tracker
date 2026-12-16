"use strict";

// Avoid reusing a completed native decoder or preloading competing players.
// At most one single-use media element is mounted per alert.
const sources = Object.freeze({
  focus: "plugin:/assets/sounds/focus.wav",
  break: "plugin:/assets/sounds/break.wav"
});
function createPomodoroSound({ byId, createMedia = () => document.createElement("video"),
  now = () => performance.now(), onError = () => {} }) {
  const host = byId("pomodoro-sound-host");
  let active = null, disposed = false;
  function release(state) {
    if (!state || active !== state) return;
    active = null;
    const {media,error,ended} = state;
    try { media.removeEventListener?.("error",error); } catch {}
    try { media.removeEventListener?.("ended",ended); } catch {}
    try {
      if (typeof media.stop === "function") media.stop();
      else media.pause?.();
    } catch {}
    try { if (media.parentNode === host) host.removeChild(media); } catch {}
  }
  function stop() { release(active); }
  function failure(state) {
    if (disposed || active !== state) return;
    release(state);
    onError();
  }
  function play(kind) {
    if (disposed) return;
    stop();
    if (!Object.prototype.hasOwnProperty.call(sources,kind)) return;
    let state;
    try {
      const media = createMedia(kind);
      if (!host || typeof media?.play !== "function") throw Error("Media unavailable");
      state = {media, started:now()};
      state.error = () => failure(state);
      state.ended = () => release(state);
      active = state;
      media.addEventListener("error",state.error);
      media.addEventListener("ended",state.ended);
      for (const [key,value] of Object.entries({"class":"pomodoro-media","aria-hidden":"true","tabindex":"-1","width":"1","height":"1","preload":"none"}))
        media.setAttribute(key,value);
      media.loop = false;
      media.muted = false;
      media.src = sources[kind];
      host.appendChild(media);
      if (active !== state) return;
      // play initiates loading. UXP can resolve its promise despite failure;
      // also handle native error and completion events.
      const promise = media.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => failure(state));
    } catch {
      if (state && active === state) failure(state);
      else if (!state) onError();
    }
  }
  function check() {
    const state = active;
    if (!state) return;
    try {
      if (state.media.ended === true) { release(state); return; }
      if (now() - state.started > 8000) {
        if (state.media.duration > 0 && state.media.currentTime >= state.media.duration - 0.05) release(state);
        else failure(state);
      }
    } catch { failure(state); }
  }
  return {play,stop,check,dispose() { disposed = true; stop(); }};
}
module.exports = { createPomodoroSound };
