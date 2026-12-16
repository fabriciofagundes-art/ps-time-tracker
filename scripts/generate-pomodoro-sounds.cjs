"use strict";
// Recreate the original local cues: node scripts/generate-pomodoro-sounds.cjs
const RATE = 22050, DURATION = 0.95, PEAK = 0.22;
const melodies = Object.freeze({ focus: [440, 329.63], break: [329.63, 440] });
function wav(kind) {
  if (!Object.hasOwn(melodies, kind)) throw new Error("Unknown cue");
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
    for (const [j,hz] of melodies[kind].entries()) {
      const x=t-j*0.33, length=0.58;
      if (x<=0 || x>=length) continue;
      const ramp=Math.min(1,x/0.055,(length-x)/0.22);
      const envelope=(0.5-0.5*Math.cos(Math.PI*ramp))*Math.exp(-1.8*x);
      const phase=2*Math.PI*hz*x;
      const tone=(Math.sin(phase)+0.10*Math.sin(2*phase))/1.10;
      sample += 0.5*PEAK*envelope*tone;
    }
    v.setInt16(44+i*2,Math.round(32767*sample),true);
  }
  return out;
}
module.exports = { wav, RATE, DURATION, PEAK };
if (typeof require !== "undefined" && require.main===module) {
  const fs=require("node:fs"), path=require("node:path");
  const dir=path.join(__dirname,"../plugin/assets/sounds");
  fs.mkdirSync(dir,{recursive:true});
  for (const kind of Object.keys(melodies)) fs.writeFileSync(path.join(dir,kind+".wav"),wav(kind));
}
