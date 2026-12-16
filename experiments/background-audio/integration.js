"use strict";
const photoshop = require("photoshop");
const uxp = require("uxp");
const config = require("./config.js");
const { makeLifecycleProbe } = require("./lifecycle.js");
const { samePath } = require("./safety.js");
const el = id => document.getElementById(id);
const emit = fields => console.log("[PS Time Tracker Host] " + JSON.stringify({
  runId:config.runId, at:Date.now(), ...fields
}));
const lifecycle = makeLifecycleProbe(config, emit);
globalThis.psttLifecycle = lifecycle;
let panel, sessionTimer, emptyAtLoad, ownedId, sequence = 0;
const core = require("./core/pomodoro.js");
const original = core.createPomodoro;
core.createPomodoro = options => {
  const timer = original(options);
  sessionTimer = timer;
  const tick = timer.tick;
  timer.tick = () => {
    const before = timer.snapshot();
    const after = tick();
    if (after.revision !== before.revision) emit({
      phase:"transition", index:++sequence, from:before.phase, to:after.phase,
      tab:el("tab-pomodoro").getAttribute("aria-selected") === "true" ? "pomodoro" : "tracker",
      lateMs:Math.round(after.overdueMs), expectedAt:Date.now()-Math.round(after.overdueMs)
    });
    return after;
  };
  return timer;
};
function fixture(id) {
  const {app} = photoshop;
  if (!emptyAtLoad || app.documents.length !== 1 || id !== ownedId) throw Error("Expected fixture A only.");
  const doc = app.activeDocument;
  const expected = config.fixtures + "/" + config.runId + "-a.psd";
  if (doc.id !== id || doc.cloudDocument || !samePath(doc.path,expected)) throw Error("Fixture identity changed.");
  return doc;
}
async function until(test) {
  for (let i=0; i<50; i++) {
    fixture(ownedId);
    if (test()) return;
    await new Promise(resolve => setTimeout(resolve,100));
  }
  throw Error("Panel state timed out.");
}
function press(id) { fixture(ownedId); el(id).click(); }
async function begin() {
  const state = lifecycle.fixtureSnapshot();
  if (panel || !emptyAtLoad || !state.safe || state.active !== "a" || state.docs.length !== 1 || !state.docs[0].saved) {
    throw Error("Expected a fresh, saved fixture A.");
  }
  ownedId = state.docs[0].id;
  const cache = new Map([["ps-time-tracker.pomodoro.preferences.v1",
    JSON.stringify({focus:1,short:1,long:1,rounds:2,soundEnabled:true})]]);
  const {mountPanel} = require("./panel.js");
  panel = mountPanel({photoshop,xmp:uxp.xmp,synthetic:true,requireDocument:fixture,
    cache:{getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value),removeItem:key=>cache.delete(key)}});
  await until(() => el("setup").style.display === "block");
  for (const id of ["artist","stage","mode"]) {
    el(id).selectedIndex = 0;
    el(id).dispatchEvent(new Event("change"));
  }
  el("artist-name").value = "Audio test";
  el("stage-name").value = "Audio test";
  el("enable-idle").checked = false;
  press("start");
  await until(() => el("transport").style.display === "flex");
  press("tab-pomodoro");
  press("pomodoro-toggle");
  await until(() => sessionTimer?.snapshot().running);
}
async function finish() {
  if (panel && el("transport").style.display === "flex") {
    press("tab-tracker");
    if (el("stop").getAttribute("aria-disabled") === "true") press("pause");
    await until(() => el("stop").getAttribute("aria-disabled") === "false");
    press("stop");
    await until(() => el("history-summary").style.display === "block");
  }
}
globalThis.psttAudio = async (op, request) => {
  try {
    if (op === "begin") await begin();
    else {
      fixture(ownedId);
      if (["tracker","pomodoro"].includes(op)) press("tab-" + op);
      else if (["toggle","restart","skip","settings","apply","preview-focus","preview-break"].includes(op)) press("pomodoro-" + op);
      else if (op === "mute") { el("pomodoro-sound-enabled").checked = false; press("pomodoro-apply"); }
      else if (op === "finish") await finish();
      else if (op === "close") {
        await finish();
        await panel.dispose();
        panel = undefined;
        await photoshop.core.executeAsModal(() => fixture(ownedId).closeWithoutSaving(), {commandName:"Close synthetic audio fixture"});
      } else throw Error("Unknown integration operation.");
    }
    const state = sessionTimer?.snapshot();
    emit({phase:"audio-command",op,request,result:"PASS",running:state?.running,phaseName:state?.phase});
  } catch (err) { emit({phase:"audio-command",op,request,result:"FAIL",reason:err.message}); }
};
window.addEventListener("message", ({data,source}) => {
  if (source === el("pomodoro-audio-view") && ["ready","source-start","ended","expired","error","resume-request","stopped"].includes(data?.event)) {
    emit({phase:"web-"+data.event,id:data.id,detail:data.detail});
  }
});
uxp.entrypoints.setup({
  plugin:{
    create(){ emptyAtLoad = photoshop.app.documents.length === 0; emit({phase:"audio-load", empty:emptyAtLoad, photoshop:uxp.host.version,uxp:uxp.versions.uxp}); },
    async destroy(){ await panel?.dispose(); }
  },
  panels:{hostTest:{show(){emit({phase:"panel-show"});},hide(){emit({phase:"panel-hide"});}}}
});
