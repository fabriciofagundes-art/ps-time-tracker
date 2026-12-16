"use strict";
// The page has no PSD API, external domains, or durable state.
const report = (event, id = 0, detail = "") => window.uxpHost.postMessage({event, id, detail});
let context, playing, current = 0;
const buffers = new Map();
function cancel() {
  if (playing) { playing.onended = null; playing.stop(); playing.disconnect(); playing = null; }
}
function audioContext() {
  if (!context) {
    context = new AudioContext();
    context.onstatechange = () => report("context", current, context.state);
  }
  return context;
}
async function buffer(kind) {
  if (!buffers.has(kind)) {
    const response = await fetch("./assets/sounds/" + kind + ".wav");
    if (!response.ok && response.status !== 0) throw Error("resource");
    const decoded = await audioContext().decodeAudioData(await response.arrayBuffer());
    buffers.set(kind, decoded);
  }
  return buffers.get(kind);
}
async function play(id, kind, expiresAt) {
  try {
    const ctx = audioContext();
    report("resume-request", id, ctx.state);
    await ctx.resume();
    if (id !== current) return;
    const decoded = await buffer(kind);
    if (id !== current) return;
    if (Date.now() > expiresAt) { report("expired", id); return; }
    const node = ctx.createBufferSource();
    node.buffer = decoded;
    node.connect(ctx.destination);
    playing = node;
    node.onended = () => {
      node.disconnect();
      if (playing === node) playing = null;
      report("ended", id);
    };
    node.start();
    report("source-start", id, ctx.state);
  } catch (error) { report("error", id, error.name); }
}
window.addEventListener("message", ({data, source}) => {
  if (source !== window.uxpHost || !Number.isSafeInteger(data?.id) || data.id <= current) return;
  current = data.id;
  cancel();
  if (data.op === "stop") { report("stopped", current); return; }
  if (data.op === "play" && ["focus","break"].includes(data.kind) && Number.isFinite(data.expiresAt)) {
    void play(current, data.kind, data.expiresAt);
  }
});
const unlock = document.getElementById("unlock");
if (unlock) unlock.onclick = () => audioContext().resume().then(
  () => report("gesture", current, context.state), () => report("gesture-failed", current));
window.addEventListener("pagehide", () => { current++; cancel(); if (context) void context.close(); });
report("ready");
