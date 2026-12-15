"use strict";

// A countdown is independent of the PSD work log. Sample elapsed time,
// never subtract one second per callback. At most one round advances per sample.
const defaults = Object.freeze({ focus:25, short:5, long:15, rounds:4, autoFocus:false, autoBreak:false });
function validateSettings(input) {
  const result = {};
  for (const key of ["focus","short","long","rounds"]) {
    const value = input?.[key];
    if ((typeof value !== "number" && typeof value !== "string") ||
        !/^\d+$/.test(String(value)) || !Number.isInteger(Number(value)) ||
        Number(value) < 1 || Number(value) > (key === "rounds" ? 12 : 180)) {
      throw new Error("Informe minutos inteiros de 1 a 180 e ciclos de 1 a 12.");
    }
    result[key] = Number(value);
  }
  for (const key of ["autoFocus","autoBreak"]) {
    if (typeof input[key] !== "boolean") throw new Error("Configuração inválida.");
    result[key] = input[key];
  }
  return result;
}
function createPomodoro({ now = () => performance.now(), settings = defaults } = {}) {
  let config = validateSettings(settings);
  let phase = "focus", round = 1, running = false, completed = 0;
  let remaining = config.focus * 60000, last = 0, revision = 0;
  const duration = () => config[phase] * 60000;
  function snapshot() {
    return { phase, round, completed, running, remainingMs:remaining,
      durationMs:duration(), revision, settings:{ ...config } };
  }
  function advance(at, natural) {
    if (phase === "focus") {
      if (natural) completed++;
      phase = round === config.rounds ? "long" : "short";
    } else {
      round = phase === "long" ? 1 : round + 1;
      phase = "focus";
    }
    remaining = duration();
    running = natural && (phase === "focus" ? config.autoFocus : config.autoBreak);
    last = at;
    revision++;
  }
  function tick() {
    if (!running) return snapshot();
    const at = now();
    if (!Number.isFinite(at) || at < last) return snapshot();
    remaining = Math.max(0, remaining - (at - last));
    last = at;
    if (remaining === 0) advance(at, true);
    return snapshot();
  }
  function start() {
    if (!running) { const at = now(); if (Number.isFinite(at)) { last = at; running = true; } }
    return snapshot();
  }
  function pause() { tick(); running = false; return snapshot(); }
  function skip() { advance(now(), false); return snapshot(); }
  function restart() { running = false; remaining = duration(); revision++; return snapshot(); }
  function reset() {
    phase = "focus"; round = 1; running = false; completed = 0;
    remaining = duration(); revision++; return snapshot();
  }
  function configure(input) {
    if (running) throw new Error("Pause o Pomodoro antes de alterar as configurações.");
    config = validateSettings(input);
    return reset();
  }
  return { snapshot, tick, start, pause, skip, restart, reset, configure };
}
function countdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(seconds / 60)).padStart(2,"0") + ":" + String(seconds % 60).padStart(2,"0");
}
function progressPath(remaining, duration) {
  const fraction = Math.max(0, Math.min(1, remaining / duration));
  if (!Number.isFinite(fraction) || fraction === 0) return "";
  const r = 95, center = 104, start = -Math.PI / 2;
  const point = a => (center + r * Math.cos(a)).toFixed(3) + " " + (center + r * Math.sin(a)).toFixed(3);
  const arc = (a, large) => " A 95 95 0 " + large + " 1 " + point(a);
  return "M " + point(start) + (fraction === 1
    ? arc(start + Math.PI,0) + arc(start + Math.PI * 2,0)
    : arc(start + fraction * Math.PI * 2, fraction > .5 ? 1 : 0));
}
module.exports = { defaults, validateSettings, createPomodoro, countdown, progressPath };
