"use strict";
// Recreate the original local cues: node scripts/generate-pomodoro-sounds.cjs
const RATE = 22050, DURATION = 1.45, PEAK = 0.22;
// Single soft bell strike: quiet inharmonic modes and a warm decaying tail.
const pitches = Object.freeze({ focus: 440, break: 523.25 });
const modes = [
  [0.5, 0.12, 0.48], [1, 0.52, 0.46], [1.5, 0.19, 0.32],
  [2.04, 0.10, 0.21], [2.76, 0.05, 0.13], [4.07, 0.02, 0.075]
];
function wav(kind) {
  if (!Object.hasOwn(pitches, kind)) throw new Error("Unknown cue");
  const frames = Math.round(RATE * DURATION);
  const out = new Uint8Array(44 + frames * 2);
  const v = new DataView(out.buffer);
  const tag = (offset, value) => { for (let i=0;i<value.length;i++) out[offset+i]=value.charCodeAt(i); };
  tag(0,"RIFF"); v.setUint32(4,out.length-8,true); tag(8,"WAVE");
  tag(12,"fmt "); v.setUint32(16,16,true); v.setUint16(20,1,true);
  v.setUint16(22,1,true); v.setUint32(24,RATE,true); v.setUint32(28,RATE*2,true);
  v.setUint16(32,2,true); v.setUint16(34,16,true); tag(36,"data"); v.setUint32(40,frames*2,true);
  for (let i=0;i<frames;i++) {
    const t=i/RATE;
    let sample=0;
    for (const [ratio, amplitude, decay] of modes) {
      sample += amplitude*Math.exp(-t/decay)*Math.sin(2*Math.PI*pitches[kind]*ratio*t);
    }
    const ramp=Math.max(0,Math.min(1,t/0.024,(DURATION-t)/0.30));
    sample *= 0.78*PEAK*(0.5-0.5*Math.cos(Math.PI*ramp));
    v.setInt16(44+i*2,Math.round(32767*sample),true);
  }
  return out;
}
module.exports = { wav, RATE, DURATION, PEAK };
if (typeof require !== "undefined" && require.main===module) {
  const fs=require("node:fs"), path=require("node:path");
  const dir=path.join(__dirname,"../plugin/assets/sounds");
  fs.mkdirSync(dir,{recursive:true});
  for (const kind of Object.keys(pitches)) fs.writeFileSync(path.join(dir,kind+".wav"),wav(kind));
}
