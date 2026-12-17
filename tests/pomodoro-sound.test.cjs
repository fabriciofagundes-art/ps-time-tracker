const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {createPomodoroSound}=require("../plugin/pomodoro-sound.js");
test("the bundled focus and break cues use the same audible PCM bell",()=>{
  const directory=path.join(__dirname,"../plugin/assets/sounds");
  const bell=fs.readFileSync(path.join(directory,"focus.wav"));
  assert.deepEqual(fs.readFileSync(path.join(directory,"break.wav")),bell);
  assert.equal(bell.toString("ascii",0,4),"RIFF");
  assert.equal(bell.readUInt32LE(4),bell.length-8);
  assert.equal(bell.toString("ascii",8,12),"WAVE");
  assert.equal(bell.readUInt16LE(20),1);
  assert.equal(bell.readUInt16LE(22),1);
  assert.equal(bell.readUInt32LE(24),22050);
  assert.equal(bell.readUInt16LE(34),16);
  assert.equal(bell.toString("ascii",36,40),"data");
  assert.equal(bell.readUInt32LE(40),bell.length-44);
  let peak=0;
  for (let offset=44; offset<bell.length; offset+=2) {
    peak=Math.max(peak,Math.abs(bell.readInt16LE(offset)));
  }
  assert.ok(peak>1000 && peak<=0.22*32767);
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
