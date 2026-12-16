const test=require("node:test");
const assert=require("node:assert/strict");
const {wav,RATE,DURATION,PEAK}=require("../scripts/generate-pomodoro-sounds.cjs");
const {createPomodoroSound}=require("../plugin/pomodoro-sound.js");
test("original cues have a bounded amplitude, valid PCM header and smooth silent endpoints",()=>{
  for(const kind of ["focus","break"]){
    const bytes=wav(kind),v=new DataView(bytes.buffer);
    assert.equal(String.fromCharCode(...bytes.slice(0,4)),"RIFF");
    assert.equal(v.getUint32(4,true),bytes.length-8);
    assert.equal(v.getUint32(24,true),RATE);
    assert.equal(v.getUint16(22,true),1);
    assert.equal(v.getUint16(34,true),16);
    assert.equal(v.getUint32(40,true),bytes.length-44);
    assert.equal((bytes.length-44)/2,Math.round(RATE*DURATION));
    let peak=0,step=0,prior=0;
    for(let i=44;i<bytes.length;i+=2){const sample=v.getInt16(i,true);peak=Math.max(peak,Math.abs(sample));step=Math.max(step,Math.abs(sample-prior));prior=sample;}
    assert.ok(peak>1000 && peak<=PEAK*32767);
    assert.ok(step<1500);
    assert.equal(v.getInt16(44,true),0);assert.equal(v.getInt16(bytes.length-2,true),0);
  }
  assert.ok(wav("focus").some((v,i)=>i>44 && v!==wav("break")[i]));
});
test("sound adapter stops previous player, replays from zero, handles media errors and disposes",()=>{
  let errors=0;
  const make=()=>({events:new Map(),plays:0,stops:0,currentTime:0,play(){this.plays++;},stop(){this.stops++;},addEventListener(k,f){this.events.set(k,f);},removeEventListener(k){this.events.delete(k);}});
  const focus=make(),rest=make();
  const sound=createPomodoroSound({byId:id=>id.endsWith("focus")?focus:rest,onError:()=>errors++});
  sound.play("focus");sound.play("break");assert.equal(focus.stops,1);assert.equal(rest.plays,1);
  focus.currentTime=0.7;sound.play("focus");assert.equal(rest.stops,1);assert.equal(focus.currentTime,0);
  focus.events.get("ended")();sound.play("focus");assert.equal(focus.plays,3);
  focus.events.get("error")();assert.equal(errors,1);
  rest.play=()=>{throw Error("bad media")};sound.play("break");assert.equal(errors,2);
  sound.dispose();sound.play("focus");assert.equal(focus.plays,3);assert.equal(focus.events.size,0);
});
test("missing native media and rejected playback preserve the caller",async()=>{
  let errors=0;
  const media={play:()=>Promise.reject(Error("unsupported")),stop(){},addEventListener(){}};
  const sound=createPomodoroSound({byId:id=>id.endsWith("focus")?{}:media,onError:()=>errors++});
  sound.play("focus");assert.equal(errors,1);
  sound.play("break");await Promise.resolve();assert.equal(errors,2);
  sound.dispose();
});
