const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mountPomodoro } = require("../plugin/pomodoro-panel.js");
function fixture(t) {
  let now=0,next=0,available=true,visible=true;
  const elements=new Map(),handlers=new Map(),settings=new Map(),intervals=new Map();
  t.mock.method(globalThis.performance,"now",()=>now);
  t.mock.method(globalThis,"setInterval",(fn,ms)=>{const id=++next;intervals.set(id,{fn,ms});return id;});
  t.mock.method(globalThis,"clearInterval",id=>intervals.delete(id));
  function byId(id) {
    if(!elements.has(id)) elements.set(id,{textContent:"",style:{},attributes:{},listeners:new Map(),
      setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k];},
      addEventListener(k,fn){this.listeners.set(k,fn);}});
    return elements.get(id);
  }
  const get=id=>byId("pomodoro-"+id);
  const click=id=>{const el=get(id);if(el.attributes["aria-disabled"]!=="true")handlers.get(el)?.();};
  const event=(id,name,extra={})=>get(id).listeners.get(name)?.({preventDefault(){},...extra});
  const advance=ms=>{now+=ms;for(const [id,{fn}] of [...intervals])if(intervals.has(id))fn();};
  const panel=mountPomodoro({byId,wirePress:(el,fn)=>handlers.set(el,fn),
    cache:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    isAvailable:()=>available,isVisible:()=>visible});
  return {get,click,event,advance,panel,settings,intervals,setAvailable:v=>{available=v;},setVisible:v=>{visible=v;},clock:()=>get("digits").textContent+":"+get("seconds").textContent};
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
  for(const id of ["ring","timer","digits","seconds","phase","round","progress","dot-12","disclaimer","toggle","toggle-label","toggle-enabled-art","toggle-pause-art","toggle-disabled-art","restart","skip","skip-enabled-art","skip-disabled-art","reset","reset-track","reset-fill","reset-label","reset-tooltip","reset-enabled-art","reset-disabled-art","settings","form","apply","cancel","focus","short","long","rounds","error","notice"])assert.ok(ids.includes("pomodoro-"+id),id);
  assert.ok(!ids.includes("pomodoro-completed"));assert.ok(!ids.includes("pomodoro-auto-focus"));assert.ok(!ids.includes("pomodoro-auto-break"));
  const reset=html.slice(html.indexOf('id="pomodoro-reset"'),html.indexOf('id="pomodoro-settings"'));
  for(const asset of ["wide-danger","wide-progress","wide-disabled"]) assert.ok(reset.includes("assets/transport/"+asset+".png"));
  assert.ok(!/type="number"/.test(html));assert.ok(html.indexOf('id="pomodoro-disclaimer"')>html.indexOf('id="pomodoro-settings"'));
});
