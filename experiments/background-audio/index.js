"use strict";
const uxp = require("uxp");
const {app, core} = require("photoshop");
const config = require("./config.js");
const {makeLifecycleProbe} = require("./lifecycle.js");
const {createPomodoro} = require("./pomodoro.js");
const {createPomodoroSound} = require("./pomodoro-sound.js");
const byId = id => document.getElementById(id);
function emit(fields) {
  console.log("[PS Time Tracker Host] " + JSON.stringify({
    runId:config.runId, at:Date.now(), monoMs:Math.round(performance.now()), ...fields
  }));
}
const lifecycle = makeLifecycleProbe(config, emit);
globalThis.psttLifecycle = lifecycle;
const timer = createPomodoro({settings:{focus:1,short:1,long:1,rounds:2}});
let interval, due, backend, index = 0, seq = 0, web, ready = false, initialEmpty = false;
const cleanups = [];
const native = createPomodoroSound({
  byId, onError: detail => emit({phase:"native-error", detail}),
  createMedia(kind) {
    const media = document.createElement("video");
    emit({phase:"native-create", kind, load:typeof media.load, play:typeof media.play});
    for (const event of ["loadeddata","play","timeupdate","ended","error"]) {
      media.addEventListener(event, () => emit({phase:"media-" + event, kind,
        position:media.currentTime, code:media.error?.code}));
    }
    return media;
  }
});
function safe() {
  const state = lifecycle.fixtureSnapshot();
  return initialEmpty && state.safe && state.docs.length === 1 && state.active === "a";
}
function message({data, source}) {
  if (source !== web || !data || !["ready","stopped","context","resume-request","source-start","ended",
    "error","expired","gesture","gesture-failed"].includes(data.event)) return;
  if (data.event === "ready") ready = true;
  emit({phase:"web-" + data.event, id:data.id, detail:String(data.detail).slice(0,40)});
}
function mountWeb() {
  if (!web) {
    web = byId("audio");
    window.addEventListener("message", message);
    web.addEventListener("loaderror", () => emit({phase:"web-loaderror"}));
    web.src = "plugin:/audio.html";
  }
}
function stop() {
  clearInterval(interval);
  interval = undefined;
  native.stop();
  if (ready) web.postMessage({op:"stop", id:++seq});
  timer.reset();
}
function cue(kind) {
  emit({phase:"attempt", backend, kind, index});
  if (backend === "native") native.play(kind);
  else if (ready) web.postMessage({op:"play", id:++seq, kind, expiresAt:Date.now()+1000});
  else emit({phase:"web-unavailable"});
}
function start(choice, preview) {
  if (!safe()) throw Error("Open only synthetic fixture A from this run.");
  stop();
  backend = choice;
  if (backend === "web") mountWeb();
  if (preview && backend === "web" && !ready) throw Error("WebView loading; retry the preview after ready.");
  index = 0;
  if (preview) cue("focus");
  else { timer.start(); due = performance.now() + 60000; }
  let last = performance.now();
  interval = setInterval(() => {
    const now = performance.now();
    if (now-last > 1000) emit({phase:"callback-gap", gapMs:Math.round(now-last)});
    last = now;
    native.check();
    const before = timer.snapshot(), after = timer.tick();
    if (before.revision === after.revision) return;
    if (!safe()) { stop(); return; }
    index++;
    emit({phase:"transition", from:before.phase, to:after.phase, index, backend,
      expectedMonoMs:Math.round(due), lateMs:Math.round(now-due)});
    due = now + after.remainingMs;
    cue(before.phase === "focus" ? "focus" : "break");
    if (index === 10) timer.pause();
  }, 100);
}
async function command(op, request) {
  try {
    if (op === "stop") stop();
    else if (op === "show") {
      if (!safe()) throw Error("Expected fixture A.");
      await uxp.entrypoints.getPanel("hostTest").show();
    } else if (op === "unlock") {
      if (!safe()) throw Error("Expected fixture A.");
      mountWeb(); web.setAttribute("width","240"); web.setAttribute("height","40");
    } else start(op.includes("web") ? "web" : "native", op.includes("preview"));
    emit({phase:"audio-command", request, op, result:"PASS"});
  } catch (error) { emit({phase:"audio-command", request, op, result:"FAIL", reason:error.message}); }
}
globalThis.psttAudio = command;
uxp.entrypoints.setup({
  plugin:{
    async create() {
      initialEmpty = app.documents.length === 0;
      emit({phase:"audio-load", empty:initialEmpty, photoshop:uxp.host.version, uxp:uxp.versions.uxp});
      if (!initialEmpty) return;
      for (const [group, events] of [["OS",["activationChanged"]],["UI",["minimizeAppWindow","panelVisibilityChanged"]]]) {
        const listener = (event, details) => emit({phase:"host-event", event,
          active:typeof details?.active === "boolean" ? details.active : undefined});
        try {
          await core.addNotificationListener(group,events,listener);
          cleanups.push(() => core.removeNotificationListener(group,events,listener));
        } catch { emit({phase:"host-event-unavailable",group}); }
      }
    },
    async destroy() {
      stop(); native.dispose();
      window.removeEventListener("message", message);
      await Promise.allSettled(cleanups.map(remove => remove()));
    }
  },
  panels:{hostTest:{show(){ emit({phase:"panel-show"}); }, hide(){ emit({phase:"panel-hide"}); }}}
});
for (const id of ["native","web","stop"]) byId(id).addEventListener("click", () => command(id));
