"use strict";
const { defaults, validateSettings, createPomodoro, countdown, progressPath } = require("./core/pomodoro.js");
const key = "ps-time-tracker.pomodoro.preferences.v1";
const { ERASE_HOLD_MS, eraseProgress } = require("./panel-display.js");
const { createPomodoroSound } = require("./pomodoro-sound.js");
const { createWebSound } = require("./pomodoro-web-sound.js");
const labels = { focus:"Foco", short:"Pausa curta", long:"Pausa longa" };
const finished = { focus:"Foco concluído.", short:"Pausa curta concluída.", long:"Pausa longa concluída." };
const phaseColors = { focus:"#ffba4d", short:"#0abfbb", long:"#a6d946" };

function mountPomodoro({ byId, wirePress, cache, isAvailable, isVisible, createMedia }) {
  let settings = defaults, soundEnabled = true;
  try {
    const saved = cache?.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      settings = validateSettings(parsed);
      soundEnabled = parsed.soundEnabled !== false;
    }
  } catch { /* invalid or unavailable local preferences */ }
  const timer = createPomodoro({settings});
  let opened = false, disposed = false, notice = "", previousRevision = 0, previousPhase = "focus", signature = "";
  let resetHold, resetAnimation, soundProblem = false;
  const soundWarning = () => "Não foi possível reproduzir o alerta sonoro neste Photoshop." +
    (typeof soundProblem === "string" ? " [" + soundProblem + "]" : "");
  const fields = ["focus","short","long","rounds"];
  const e = id => byId("pomodoro-" + id);
  function text(id, value) { const node = e(id); if (node.textContent !== value) node.textContent = value; }
  function show(id, visible) { const node = e(id); const display = visible ? "block" : "none"; if (node.style.display !== display) node.style.display = display; }
  function attr(node, name, value) { node.setAttribute?.(name, String(value)); }
  function paintSoundStatus() {
    text("sound-status", soundProblem ? soundWarning() : "");
    show("sound-status", opened && soundProblem);
    text("notice", notice + (notice && soundProblem ? " " + soundWarning() : ""));
    show("notice", Boolean(notice) && isAvailable());
  }
  const onSoundError = (detail) => {
    if (!disposed) { soundProblem = detail || true; paintSoundStatus(); }
  };
  const view = e("audio-view");
  const sound = typeof view?.postMessage === "function"
    ? createWebSound({view, events:window, onError:onSoundError})
    : createPomodoroSound({byId, createMedia, onError:onSoundError});
  function playCue(kind, expiresAt) {
    soundProblem = false;
    sound.play(kind, expiresAt);
    paintSoundStatus();
  }
  function disabled(id, value) {
    const node = e(id);
    if (node.getAttribute?.("aria-disabled") === String(value)) return;
    attr(node,"aria-disabled",value); attr(node,"tabindex",value ? -1 : 0);
    if (id === "skip" || id === "reset") {
      show(id + "-enabled-art", !value);
      show(id + "-disabled-art", value);
    }
  }
  function fill() {
    const settings = timer.snapshot().settings;
    for (const field of fields) e(field).value = String(settings[field]);
    e("sound-enabled").checked = soundEnabled;
  }
  function paint(state) {
    if (disposed) return;
    // The notice is outside the tab so an ended round is visible in Tracker,
    // History and Budget as well. No alerts or changes to the work log.
    paintSoundStatus();
    if (!isVisible()) return;
    const seconds = countdown(state.remainingMs);
    const sig = [state.phase, state.round, state.settings.rounds, state.running, seconds, state.durationMs, opened].join("|");
    if (sig === signature) return;
    signature = sig;
    text("phase", labels[state.phase]);
    const [minutes, remainder] = seconds.split(":");
    text("digits", minutes);
    text("seconds", remainder);
    attr(e("timer"), "aria-label", labels[state.phase] + ", " + seconds);
    text("round", "Rodada " + state.round + " de " + state.settings.rounds);
    for (let i = 1; i <= 12; i++) {
      show("dot-" + i, i <= state.settings.rounds);
      const current = i === state.round, done = i < state.round;
      const color = current ? phaseColors[state.phase] : done ? "#b3b3b3" : "#838383";
      attr(e("dot-ring-" + i), "stroke", color);
      attr(e("dot-ring-" + i), "fill", done ? color : "none");
      attr(e("dot-center-" + i), "fill", current ? color : "none");
    }
    const toggleLabel = state.running ? "Pausar" : state.remainingMs === state.durationMs ? "Iniciar" : "Retomar";
    text("toggle-label", toggleLabel);
    attr(e("toggle"),"aria-label",toggleLabel + " Pomodoro");
    show("toggle-enabled-art", !opened && !state.running);
    show("toggle-pause-art", !opened && state.running);
    show("toggle-disabled-art", opened);
    attr(e("ring"),"d",progressPath(state.remainingMs,state.durationMs));
    attr(e("ring"),"stroke",phaseColors[state.phase]);
    disabled("settings", state.running);
    disabled("toggle", opened);
    disabled("skip", opened);
    disabled("restart", opened);
    disabled("reset", opened);
  }
  function update() {
    if (disposed) return;
    const before = timer.snapshot();
    const available = isAvailable();
    if (!available || !isVisible() || opened) {
      if (resetHold) cancelResetHold();
      else show("reset-tooltip", false);
    }
    const state = available ? timer.tick() : before.running ? timer.pause() : before;
    if (!available) { notice = ""; sound.stop(); soundProblem = false; }
    else sound.check();
    const naturalEnd = available && state.revision !== previousRevision;
    const completedPhase = previousPhase;
    if (state.revision !== previousRevision) {
      notice = available ? finished[completedPhase] + " " + labels[state.phase] +
        (state.running ? " em andamento." : ": inicie quando estiver pronto.") : "";
    }
    previousRevision = state.revision;
    previousPhase = state.phase;
    // Only tick-driven completion is audible; manual actions update the revision
    // separately. This runs even when another Tracker tab is selected.
    if (naturalEnd && soundEnabled && state.overdueMs < 1000) {
      playCue(completedPhase === "focus" ? "focus" : "break", Date.now() + 1000 - state.overdueMs);
    }
    paint(state);
  }
  function action(fn) {
    if (disposed || !isAvailable()) return;
    notice = "";
    sound.stop();
    soundProblem = false;
    const state = fn();
    previousRevision = state.revision;
    previousPhase = state.phase;
    signature = "";
    paint(state);
  }
  function bind(id, fn) { wirePress(e(id), () => { if (!disposed && isAvailable()) fn(); }); }
  bind("toggle", () => {
    if (!opened) action(() => timer.snapshot().running ? timer.pause() : timer.start());
  });
  bind("restart", () => { if (!opened) action(timer.restart); });
  bind("skip", () => { if (!opened) action(timer.skip); });
  // Reset requires a deliberate hold and release, for pointer and keyboard.
  const reset = e("reset");
  function canReset() { return !disposed && !opened && isAvailable() && isVisible(); }
  function cancelResetHold() {
    if (resetAnimation !== undefined) clearInterval(resetAnimation);
    resetAnimation = undefined;
    resetHold = undefined;
    e("reset-fill").style.width = "0%";
    show("reset-tooltip", false);
  }
  function paintResetHold() {
    if (!resetHold || !canReset()) { cancelResetHold(); return; }
    const progress = eraseProgress(performance.now() - resetHold.when);
    e("reset-fill").style.width = (progress * 100).toFixed(2) + "%";
    if (progress === 1 && resetAnimation !== undefined) {
      clearInterval(resetAnimation);
      resetAnimation = undefined;
    }
  }
  function beginResetHold(kind, id) {
    if (!canReset() || resetHold) return;
    show("reset-tooltip", false);
    resetHold = { kind, id, when: performance.now() };
    paintResetHold();
    resetAnimation = setInterval(paintResetHold, 25);
  }
  function finishResetHold(kind, id) {
    if (!resetHold || resetHold.kind !== kind || resetHold.id !== id) return;
    const confirmed = canReset() && performance.now() - resetHold.when >= ERASE_HOLD_MS;
    cancelResetHold();
    if (confirmed) action(timer.reset);
  }
  for (const event of ["pointerenter","mouseenter","focus"]) {
    reset.addEventListener(event, () => { if (canReset() && !resetHold) show("reset-tooltip", true); });
  }
  reset.addEventListener("pointerdown", event => {
    if (event.button > 0) return;
    beginResetHold("pointer", event.pointerId);
  });
  reset.addEventListener("pointerup", event => finishResetHold("pointer", event.pointerId));
  for (const event of ["pointercancel","pointerleave","mouseleave","blur"]) reset.addEventListener(event, cancelResetHold);
  reset.addEventListener("keydown", event => {
    if (event.key === "Escape") { cancelResetHold(); return; }
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) beginResetHold("key", event.key);
  });
  reset.addEventListener("keyup", event => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    finishResetHold("key", event.key);
  });
  function settingsOpen(value) {
    cancelResetHold();
    sound.stop();
    soundProblem = false;
    opened = value; signature = "";
    show("form", value);
    attr(e("settings"),"aria-expanded",value);
    text("error", ""); show("error", false);
    if (value) fill();
    paint(timer.snapshot());
  }
  bind("settings", () => { if (!timer.snapshot().running) settingsOpen(!opened); });
  bind("cancel", () => settingsOpen(false));
  for (const kind of ["focus","break"]) {
    bind("preview-" + kind, () => { if (opened && isVisible()) playCue(kind); });
  }
  bind("apply", () => {
    if (!opened) return;
    try {
      const next = validateSettings({
        ...Object.fromEntries(fields.map(field => [field, e(field).value]))
      });
      action(() => timer.configure(next));
      let saved = true;
      soundEnabled = !!e("sound-enabled").checked;
      try { if (!cache?.setItem) saved = false; else cache.setItem(key,JSON.stringify({...next,soundEnabled})); } catch { saved = false; }
      settingsOpen(false);
      if (!saved) { notice = "Configuração aplicada nesta sessão; não foi possível salvá-la localmente."; paint(timer.snapshot()); }
    } catch (error) { text("error", error.message); show("error",true); }
  });
  for (const field of fields) {
    const input = e(field);
    input.addEventListener("focus", () => attr(e(field+"-shell"),"class","text-field-shell focused"));
    input.addEventListener("blur", () => attr(e(field+"-shell"),"class","text-field-shell"));
  }
  show("form",false); show("error",false);
  const interval = setInterval(update,100);
  update();
  return { refresh:update, dispose() { disposed = true; sound.dispose(); cancelResetHold(); clearInterval(interval); } };
}
module.exports = { mountPomodoro };
