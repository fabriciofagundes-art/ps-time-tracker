"use strict";

// UXP 9.1+ documents audio playback via HTMLVideoElement, not new Audio().
// The two preloaded, non-interactive media nodes live outside tab content.
function createPomodoroSound({ byId, onError = () => {} }) {
  const players = { focus: byId("pomodoro-sound-focus"), break: byId("pomodoro-sound-break") };
  let active = null, generation = 0, disposed = false;
  const played = new Set(), listeners = [];
  function failure(token) {
    if (disposed || token !== generation || !active) return;
    stop();
    onError();
  }
  function stop() {
    generation++;
    const media = active;
    active = null;
    if (!media) return;
    try {
      if (typeof media.stop === "function") media.stop();
      else media.pause?.();
    } catch { /* Audio failure must never interrupt the countdown. */ }
  }
  for (const media of Object.values(players)) {
    const error = () => { if (active === media) failure(generation); };
    const ended = () => { if (active === media) { active = null; generation++; } };
    try {
      media?.addEventListener?.("error",error);
      media?.addEventListener?.("ended",ended);
      listeners.push({media,error,ended});
    } catch { /* Feature detection at playback also covers older UXP. */ }
  }
  function play(kind) {
    if (disposed) return;
    stop();
    const media = players[kind];
    if (!media || typeof media.play !== "function") { onError(); return; }
    const token = ++generation;
    active = media;
    try {
      if (media.error) { failure(token); return; }
      // Audio assets themselves are low-level. Do not rely on volume support.
      media.loop = false;
      media.muted = false;
      if (played.has(media)) media.currentTime = 0;
      played.add(media);
      // UXP may resolve play() even on failure; listen to error as well.
      const promise = media.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => failure(token));
    } catch { failure(token); }
  }
  return { play, stop, dispose() {
    stop(); disposed = true;
    for (const {media,error,ended} of listeners) {
      try { media?.removeEventListener?.("error",error); media?.removeEventListener?.("ended",ended); } catch {}
    }
  }};
}
module.exports = { createPomodoroSound };
