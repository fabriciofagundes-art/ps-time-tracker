"use strict";
const { defaults, validateSettings, createPomodoro, countdown, progressPath } = require("./core/pomodoro.js");
const key = "ps-time-tracker.pomodoro.preferences.v1";
const labels = { focus:"Foco", short:"Pausa curta", long:"Pausa longa" };
const finished = { focus:"Foco concluído.", short:"Pausa curta concluída.", long:"Pausa longa concluída." };
const phaseColors = { focus:"#ffba4d", short:"#0abfbb", long:"#a6d946" };

function mountPomodoro({ byId, wirePress, cache, isAvailable, isVisible }) {
  let settings = defaults;
  try { const saved = cache?.getItem(key); if (saved) settings = validateSettings(JSON.parse(saved)); } catch { /* invalid or unavailable local preferences */ }
  const timer = createPomodoro({settings});
  let opened = false, disposed = false, notice = "", previousRevision = 0, previousPhase = "focus", signature = "";
  const fields = ["focus","short","long","rounds"];
  const e = id => byId("pomodoro-" + id);
  function text(id, value) { const node = e(id); if (node.textContent !== value) node.textContent = value; }
  function show(id, visible) { const node = e(id); const display = visible ? "block" : "none"; if (node.style.display !== display) node.style.display = display; }
  function attr(node, name, value) { node.setAttribute?.(name, String(value)); }
  function disabled(id, value) {
    const node = e(id);
    if (node.getAttribute?.("aria-disabled") === String(value)) return;
    attr(node,"aria-disabled",value); attr(node,"tabindex",value ? -1 : 0);
    if (id === "toggle" || id === "reset") {
      show(id + "-enabled-art", !value);
      show(id + "-disabled-art", value);
    }
  }
  function fill() {
    const settings = timer.snapshot().settings;
    for (const field of fields) e(field).value = String(settings[field]);
  }
  function paint(state) {
    if (disposed) return;
    // The notice is outside the tab so an ended round is visible in Tracker,
    // History and Budget as well. No alerts or changes to the work log.
    text("notice", notice);
    show("notice", Boolean(notice) && isAvailable());
    if (!isVisible()) return;
    const seconds = countdown(state.remainingMs);
    const sig = [state.phase, state.round, state.running, seconds, state.durationMs, opened].join("|");
    if (sig === signature) return;
    signature = sig;
    text("phase", labels[state.phase]);
    const [minutes, remainder] = seconds.split(":");
    text("digits", minutes);
    text("seconds", remainder);
    attr(e("timer"), "aria-label", labels[state.phase] + ", " + seconds);
    text("round", "Rodada " + state.round + " de " + state.settings.rounds);
    text("toggle-label", state.running ? "Pausar" : state.remainingMs === state.durationMs ? "Iniciar" : "Retomar");
    attr(e("toggle"),"aria-label",state.running ? "Pausar Pomodoro" : "Iniciar ou retomar Pomodoro");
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
    const state = available ? timer.tick() : before.running ? timer.pause() : before;
    if (!available) notice = "";
    if (state.revision !== previousRevision) {
      notice = available ? finished[previousPhase] + " " + labels[state.phase] +
        (state.running ? " em andamento." : ": inicie quando estiver pronto.") : "";
    }
    previousRevision = state.revision;
    previousPhase = state.phase;
    paint(state);
  }
  function action(fn) {
    if (disposed || !isAvailable()) return;
    notice = "";
    const state = fn();
    previousRevision = state.revision;
    previousPhase = state.phase;
    signature = "";
    paint(state);
  }
  function bind(id, fn) { wirePress(e(id), () => { if (!disposed && isAvailable()) fn(); }); }
  bind("toggle", () => { if (!opened) { update(); action(() => timer.snapshot().running ? timer.pause() : timer.start()); } });
  bind("restart", () => { if (!opened) action(timer.restart); });
  bind("skip", () => { if (!opened) action(timer.skip); });
  bind("reset", () => { if (!opened) action(timer.reset); });
  function settingsOpen(value) {
    opened = value; signature = "";
    show("form", value);
    text("error", ""); show("error", false);
    if (value) fill();
    paint(timer.snapshot());
  }
  bind("settings", () => { if (!timer.snapshot().running) settingsOpen(!opened); });
  bind("cancel", () => settingsOpen(false));
  bind("apply", () => {
    if (!opened) return;
    try {
      const next = validateSettings({
        ...Object.fromEntries(fields.map(field => [field, e(field).value]))
      });
      action(() => timer.configure(next));
      let saved = true;
      try { if (!cache?.setItem) saved = false; else cache.setItem(key,JSON.stringify(next)); } catch { saved = false; }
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
  return { refresh:update, dispose() { disposed = true; clearInterval(interval); } };
}
module.exports = { mountPomodoro };
