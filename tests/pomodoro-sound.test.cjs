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

function nativeFixture(autoLoad = true) {
  const host={children:[],appendChild(m){this.children.push(m);m.parentNode=this;},removeChild(m){this.children.splice(this.children.indexOf(m),1);m.parentNode=null;}};
  const created=[], details=[]; let errors=0, time=0;
  const createMedia=kind=>{
    const media={kind,events:new Map(),plays:0,stops:0,ended:false,currentTime:0,duration:1.45,
      loads:0, loaded:false,
      load(){if(!this.parentNode)throw Error("not mounted");this.loads++;if(autoLoad){this.loaded=true;this.events.get("loadeddata")?.();}},
      play(){if(!this.loaded || this.plays)throw Error("decoder not ready or cannot replay");this.plays++;this.events.get("play")?.();},
      stop(){this.stops++;},setAttribute(){},
      addEventListener(k,f){this.events.set(k,f);},removeEventListener(k){this.events.delete(k);}};
    created.push(media);return media;
  };
  const sound=createPomodoroSound({byId:()=>host,createMedia,now:()=>time,onError:detail=>{errors++;details.push(detail);}});
  return {host,created,sound,details,errors:()=>errors,advance:ms=>{time+=ms;sound.check();}};
}
test("each alert gets a fresh single-use decoder, including repeated same-phase alerts",()=>{
  const f=nativeFixture();
  for (const kind of ["focus","break","focus","break","focus","focus","break","focus"]) {
    f.sound.play(kind);
    const m=f.created.at(-1);
    assert.equal(m.loads,1);
    assert.equal(m.plays,1);
    assert.equal(m.src,"plugin:/assets/sounds/"+kind+".wav");
    assert.equal(f.host.children.length,1);
    m.ended=true;m.events.get("ended")();
    assert.equal(f.host.children.length,0);assert.equal(m.events.size,0);
    assert.equal(m.stops,0);
  }
  assert.equal(new Set(f.created).size,8);assert.equal(f.errors(),0);
  f.sound.dispose();f.sound.play("focus");assert.equal(f.created.length,8);
});
test("rapid previews release the old decoder and ignore stale events",()=>{
  const f=nativeFixture();
  f.sound.play("focus");
  const first=f.created[0], lateError=first.events.get("error"), lateEnd=first.events.get("ended");
  f.sound.play("break");
  assert.equal(first.stops,1);assert.equal(f.host.children.length,1);
  lateError();lateEnd();assert.equal(f.errors(),0);assert.equal(f.host.children[0],f.created[1]);
  f.created[1].events.get("error")();assert.equal(f.errors(),1);
  assert.equal(f.host.children.length,0);
  f.sound.play("focus");f.sound.dispose();assert.equal(f.host.children.length,0);
});
test("missing completion events are cleaned up or reported and do not block future cues",()=>{
  const f=nativeFixture();
  f.sound.play("focus");f.created[0].ended=true;f.advance(2000);
  assert.equal(f.host.children.length,0);assert.equal(f.errors(),0);
  f.sound.play("break");f.advance(8100);assert.equal(f.errors(),1);assert.equal(f.host.children.length,0);
  f.sound.play("focus");f.created[2].currentTime=1.45;f.advance(8100);
  assert.equal(f.errors(),1);assert.equal(f.host.children.length,0);
});
test("missing native media and rejected playback preserve the caller",async()=>{
  let errors=0;
  const host={appendChild(m){m.parentNode=this;},removeChild(m){m.parentNode=null;}};
  const media={events:new Map(),load(){this.events.get("loadeddata")();},play:()=>Promise.reject(Error("unsupported")),stop(){},setAttribute(){},addEventListener(k,fn){this.events.set(k,fn);}};
  const sound=createPomodoroSound({byId:()=>host,createMedia:kind=>kind==="focus"?{}:media,onError:()=>errors++});
  sound.play("focus");assert.equal(errors,1);
  sound.play("break");await Promise.resolve();assert.equal(errors,2);
  sound.dispose();
});

test("wait for delayed loadeddata before playing exactly once and ignore cancelled load",()=>{
  const f=nativeFixture(false);
  f.sound.play("focus");
  const first=f.created[0], late=first.events.get("loadeddata");
  assert.equal(first.loads,1);assert.equal(first.plays,0);
  f.sound.play("break");
  late();assert.equal(first.plays,0);
  const next=f.created[1];assert.equal(next.plays,0);
  next.loaded=true;
  next.events.get("loadeddata")();next.events.get("loadeddata")();
  assert.equal(next.plays,1);
  next.events.get("ended")();assert.equal(f.host.children.length,0);
  assert.equal(f.errors(),0);
});
test("failure diagnostics distinguish loading, native errors and stalled playback",()=>{
  const f=nativeFixture(false);
  f.sound.play("focus");f.advance(8100);
  assert.equal(f.details[0],"focus:load:timeout");
  f.sound.play("break");f.created[1].error={code:4};f.created[1].events.get("error")();
  assert.equal(f.details[1],"break:load:native:E4");
  f.sound.play("focus");f.created[2].loaded=true;f.created[2].events.get("loadeddata")();f.advance(8100);
  assert.equal(f.details[2],"focus:playing:timeout");
  assert.equal(f.host.children.length,0);
});
