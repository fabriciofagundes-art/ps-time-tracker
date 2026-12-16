const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mountPomodoro } = require("../plugin/pomodoro-panel.js");
function fixture(t, savedPreferences) {
  let now=0,next=0,available=true,visible=true;
  const elements=new Map(),handlers=new Map(),settings=new Map(),intervals=new Map(),sounds=[],players=[],failKinds=new Set();
  if(savedPreferences) settings.set("ps-time-tracker.pomodoro.preferences.v1",JSON.stringify(savedPreferences));
  t.mock.method(globalThis.performance,"now",()=>now);
  t.mock.method(globalThis,"setInterval",(fn,ms)=>{const id=++next;intervals.set(id,{fn,ms});return id;});
  t.mock.method(globalThis,"clearInterval",id=>intervals.delete(id));
  function byId(id) {
    if(!elements.has(id)) elements.set(id,{textContent:"",style:{},attributes:{},listeners:new Map(),
      setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k];},
      addEventListener(k,fn){this.listeners.set(k,fn);}});
    const el=elements.get(id);
    if (id==="pomodoro-sound-host") {
      el.children ??= [];
      el.appendChild ??= m=>{el.children.push(m);m.parentNode=el;};
      el.removeChild ??= m=>{el.children.splice(el.children.indexOf(m),1);m.parentNode=null;};
    }
    return el;
  }
  const get=id=>byId("pomodoro-"+id);
  const click=id=>{const el=get(id);if(el.attributes["aria-disabled"]!=="true")handlers.get(el)?.();};
  const event=(id,name,extra={})=>get(id).listeners.get(name)?.({preventDefault(){},...extra});
  const advance=ms=>{
    now+=ms;
    for(const m of players) if(m.parentNode && m.started!==undefined && now-m.started>=1450) {
      m.ended=true;m.listeners.get("ended")?.();
    }
    for(const [id,{fn}] of [...intervals])if(intervals.has(id))fn();
  };
  function createMedia(kind) {
    const media={kind,listeners:new Map(),ended:false,
      setAttribute(){},addEventListener(k,fn){this.listeners.set(k,fn);},
      removeEventListener(k){this.listeners.delete(k);},stop(){},
      load(){if(!this.parentNode)throw Error("not mounted");this.loaded=true;this.listeners.get("loadeddata")?.();},
      play(){
        if(!this.loaded || this.started!==undefined || failKinds.has(kind)) throw Error("unsupported");
        this.started=now;sounds.push(kind);this.listeners.get("play")?.();
      }};
    players.push(media);return media;
  }
  const panel=mountPomodoro({byId,wirePress:(el,fn)=>handlers.set(el,fn),
    cache:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    isAvailable:()=>available,isVisible:()=>visible,createMedia});
  return {get,click,event,advance,panel,settings,intervals,sounds,players,failKinds,
    advanceWithoutCallback:ms=>{now+=ms;},setAvailable:v=>{available=v;},
    setVisible:v=>{visible=v;},clock:()=>get("digits").textContent+":"+get("seconds").textContent};
}
test("Pomodoro artwork, settings, background phases, progress dots and teardown",t=>{
  const f=fixture(t),{get,click,advance,clock}=f;
  try {
    assert.equal(clock(),"25:00");assert.equal(get("toggle-enabled-art").style.display,"block");
    assert.equal(get("dot-center-1").attributes.fill,"#ffba4d");assert.equal(get("dot-5").style.display,"none");
    click("toggle");advance(1200);assert.equal(clock(),"24:59");
    assert.equal(get("toggle-pause-art").style.display,"block");assert.equal(get("toggle-enabled-art").style.display,"none");
    click("toggle");advance(10000);assert.equal(clock(),"24:59");assert.equal(get("toggle-label").textContent,"Retomar");
    click("settings");
    for(const id of ["toggle","skip"]){assert.equal(get(id+"-enabled-art").style.display,"none");assert.equal(get(id+"-disabled-art").style.display,"block");}
    assert.equal(get("reset").attributes["aria-disabled"],"true");
    assert.equal(get("reset-enabled-art").style.display,"none");
    assert.equal(get("reset-disabled-art").style.display,"block");
    click("cancel");
    assert.equal(get("reset-enabled-art").style.display,"block");
    assert.equal(get("reset-disabled-art").style.display,"none");
    for(const id of ["toggle","skip"]){assert.equal(get(id+"-enabled-art").style.display,"block");assert.equal(get(id+"-disabled-art").style.display,"none");}
    click("settings");get("focus").value="0";click("apply");assert.equal(get("error").style.display,"block");assert.equal(f.settings.size,0);
    get("focus").value="1";get("rounds").value="6";click("apply");assert.equal(clock(),"01:00");assert.equal(f.settings.size,1);
    assert.equal(get("dot-6").style.display,"block");assert.equal(get("dot-7").style.display,"none");
    click("toggle");f.setVisible(false);advance(60000);assert.equal(get("notice").style.display,"block");
    f.setVisible(true);advance(0);assert.equal(get("phase").textContent,"Pausa curta");assert.equal(get("toggle-label").textContent,"Pausar");
    click("skip");assert.equal(get("round").textContent,"Rodada 2 de 6");
    assert.equal(get("dot-ring-1").attributes.fill,"#b3b3b3");assert.equal(get("dot-center-2").attributes.fill,"#ffba4d");
    click("restart");assert.equal(clock(),"01:00");assert.equal(get("toggle-label").textContent,"Iniciar");
    click("toggle");f.setAvailable(false);advance(0);assert.equal(get("notice").style.display,"none");
    advance(20000);assert.equal(clock(),"01:00");f.setAvailable(true);advance(0);assert.equal(get("toggle-label").textContent,"Iniciar");
  }finally{f.panel.dispose();}
  assert.equal(f.intervals.size,0);
});
test("reset hold animates, cancels and requires release; pointer and keyboard",t=>{
  const f=fixture(t),{get,click,event,advance}=f;
  const down=()=>event("reset","pointerdown",{button:0,pointerId:1}),up=()=>event("reset","pointerup",{pointerId:1}),round=()=>get("round").textContent;
  try{
    click("skip");click("skip");assert.equal(round(),"Rodada 2 de 4");
    click("reset");assert.equal(round(),"Rodada 2 de 4");
    event("reset","pointerenter");assert.equal(get("reset-tooltip").style.display,"block");
    event("reset","pointerleave");assert.equal(get("reset-tooltip").style.display,"none");
    event("reset","pointerenter");down();assert.equal(get("reset-tooltip").style.display,"none");
    advance(600);assert.equal(parseFloat(get("reset-fill").style.width),50);up();assert.equal(round(),"Rodada 2 de 4");assert.equal(get("reset-fill").style.width,"0%");
    down();advance(1300);assert.equal(round(),"Rodada 2 de 4");event("reset","pointerleave");up();assert.equal(round(),"Rodada 2 de 4");
    down();advance(1200);f.setVisible(false);f.panel.refresh();f.setVisible(true);up();assert.equal(round(),"Rodada 2 de 4");
    down();advance(1200);assert.equal(parseFloat(get("reset-fill").style.width),100);assert.equal(round(),"Rodada 2 de 4");up();assert.equal(round(),"Rodada 1 de 4");
    click("skip");click("skip");event("reset","keydown",{key:" "});advance(1200);event("reset","keyup",{key:" "});assert.equal(round(),"Rodada 1 de 4");
    down();assert.equal(f.intervals.size,2);
  }finally{f.panel.dispose();}
  assert.equal(f.intervals.size,0);
});
test("Pomodoro UI IDs are unique and controls follow the agreed hierarchy",()=>{
  const html=fs.readFileSync(path.join(__dirname,"../plugin/index.html"),"utf8");
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  for(const id of ids.filter(id=>id.startsWith("pomodoro-")))assert.equal(ids.filter(other=>other===id).length,1);
  for(const id of ["ring","timer","digits","seconds","phase","round","progress","dot-12","disclaimer","toggle","toggle-label","toggle-enabled-art","toggle-pause-art","toggle-disabled-art","restart","skip","skip-enabled-art","skip-disabled-art","reset","reset-track","reset-fill","reset-label","reset-tooltip","reset-enabled-art","reset-disabled-art","settings","sound-enabled","sound-host","preview-focus","preview-break","sound-status","form","apply","cancel","focus","short","long","rounds","error","notice"])assert.ok(ids.includes("pomodoro-"+id),id);
  assert.ok(!ids.includes("pomodoro-completed"));assert.ok(!ids.includes("pomodoro-auto-focus"));assert.ok(!ids.includes("pomodoro-auto-break"));
  const reset=html.slice(html.indexOf('id="pomodoro-reset"'),html.indexOf('id="pomodoro-settings"'));
  for(const asset of ["wide-danger","wide-progress","wide-disabled"]) assert.ok(reset.includes("assets/transport/"+asset+".png"));
  assert.ok(!/type="number"/.test(html));assert.ok(html.indexOf('id="pomodoro-disclaimer"')>html.indexOf('id="pomodoro-settings"'));
});

test("natural focus and break completions sound once across tabs; manual controls are silent",t=>{
  const f=fixture(t,{focus:1,short:1,long:1,rounds:2});
  try {
    f.click("toggle"); f.setVisible(false); f.advance(60000);
    assert.deepEqual(f.sounds,["focus"]);
    f.advance(0); f.advance(1000); assert.deepEqual(f.sounds,["focus"]);
    f.advance(59000); assert.deepEqual(f.sounds,["focus","break"]);
    f.advance(60000); assert.deepEqual(f.sounds,["focus","break","focus"]);
    f.advance(60000); assert.deepEqual(f.sounds,["focus","break","focus","break"]);
    assert.equal(new Set(f.players).size,4);
    assert.equal(f.get("sound-host").children.length,1);
    f.setVisible(true); f.click("toggle"); f.click("skip"); f.click("restart");
    f.event("reset","pointerdown",{button:0,pointerId:1}); f.advance(1200);
    f.event("reset","pointerup",{pointerId:1});
    assert.equal(f.sounds.length,4);
    f.click("toggle"); f.advance(59999); f.setAvailable(false); f.advance(1);
    f.advance(60000); assert.equal(f.sounds.length,4);
  } finally {f.panel.dispose();}
});
test("settings preview both cues, persist mute and leave timer independent",t=>{
  const f=fixture(t,{focus:1,short:1,long:1,rounds:2,soundEnabled:false});
  try {
    f.click("settings");
    assert.equal(f.get("sound-enabled").checked,false);
    f.click("preview-focus"); f.click("preview-break"); assert.deepEqual(f.sounds,["focus","break"]);
    assert.equal(f.clock(),"01:00");
    f.click("cancel"); f.click("toggle"); f.advance(60000); assert.equal(f.sounds.length,2);
    f.click("toggle"); f.click("settings"); f.get("sound-enabled").checked=true; f.click("apply");
    assert.equal(JSON.parse([...f.settings.values()][0]).soundEnabled,true);
    f.click("toggle"); f.advance(60000); assert.equal(f.sounds.at(-1),"focus");
    f.click("toggle"); f.click("settings"); f.get("sound-enabled").checked=false; f.click("apply");
    assert.equal(JSON.parse([...f.settings.values()][0]).soundEnabled,false);
    f.click("toggle"); f.advance(60000); assert.equal(f.sounds.length,3);
  } finally {f.panel.dispose();}
});
test("native media errors are reported without interrupting automatic transitions",t=>{
  const f=fixture(t,{focus:1,short:1,long:1,rounds:2});
  try {
    f.failKinds.add("focus");
    f.click("toggle"); f.advance(60000);
    assert.equal(f.get("phase").textContent,"Pausa curta");
    assert.match(f.get("notice").textContent,/Não foi possível reproduzir/);
    assert.match(f.get("notice").textContent,/focus:play:exception/);
    f.advance(60000); assert.equal(f.get("phase").textContent,"Foco");
    assert.deepEqual(f.sounds,["break"]);
    f.players.at(-1).listeners.get("error")();
    assert.match(f.get("notice").textContent,/Não foi possível reproduzir/);
    f.click("toggle"); f.click("settings"); f.click("preview-focus");
    assert.equal(f.get("sound-status").style.display,"block");
    f.click("cancel"); assert.equal(f.get("sound-status").style.display,"none");
  } finally {f.panel.dispose();}
});

test("a delayed callback advances the phase without replaying a missed cue", t => {
  const f = fixture(t, {focus:1, short:1, long:1, rounds:2});
  t.after(() => f.panel.dispose());
  f.click("toggle");
  f.advance(61000);
  assert.deepEqual(f.sounds, []);
  assert.equal(f.get("phase").textContent, "Pausa curta");
  f.advance(60000);
  assert.deepEqual(f.sounds, ["break"]);
});

test("manual pause at the deadline stays silent if it precedes the timer callback", t => {
  const f = fixture(t, {focus:1, short:1, long:1, rounds:2});
  t.after(() => f.panel.dispose());
  f.click("toggle");
  f.advanceWithoutCallback(60000);
  f.click("toggle");
  f.advance(10000);
  assert.deepEqual(f.sounds, []);
  assert.equal(f.get("toggle-label").textContent, "Iniciar");
});
