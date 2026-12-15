const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mountPomodoro } = require("../plugin/pomodoro-panel.js");

test("Pomodoro controls, local preferences, background phase transitions and teardown", (t) => {
  let now = 0, callback, cleared = false, available = true, visible = true;
  const elements = new Map(), handlers = new Map(), settings = new Map();
  t.mock.method(globalThis.performance, "now", () => now);
  t.mock.method(globalThis, "setInterval", fn => { callback = fn; return 123; });
  t.mock.method(globalThis, "clearInterval", id => { cleared = id === 123; });
  function byId(id) {
    if (!elements.has(id)) elements.set(id, { textContent:"", style:{}, attributes:{},
      setAttribute(k,v){this.attributes[k]=v;}, addEventListener(){} });
    return elements.get(id);
  }
  const get = id => byId("pomodoro-" + id);
  const click = id => { const control=get(id); if(control.attributes["aria-disabled"]!=="true") handlers.get(control)(); };
  const panel = mountPomodoro({byId, wirePress:(el,fn)=>handlers.set(el,fn),
    cache:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    isAvailable:()=>available, isVisible:()=>visible});
  try {
    assert.equal(get("digits").textContent,"25:00");
    click("toggle"); now+=1200; callback(); assert.equal(get("digits").textContent,"24:59");
    click("toggle"); now+=10000; callback(); assert.equal(get("digits").textContent,"24:59");
    click("settings"); get("focus").value="0"; click("apply");
    assert.equal(get("error").style.display,"block"); assert.equal(settings.size,0);
    get("focus").value="1"; get("auto-break").checked=true; click("apply");
    assert.equal(get("digits").textContent,"01:00"); assert.equal(settings.size,1);
    click("toggle"); visible=false; now+=60000; callback();
    assert.equal(get("notice").style.display,"block");
    visible=true; callback(); assert.equal(get("phase").textContent,"Pausa curta");
    assert.equal(get("toggle-label").textContent,"Pausar");
    available=false; callback(); assert.equal(get("notice").style.display,"none");
    now+=20000; callback(); assert.equal(get("digits").textContent,"05:00");
    available=true; callback(); assert.equal(get("notice").style.display,"none");
    assert.equal(get("toggle-label").textContent,"Iniciar");
  } finally { panel.dispose(); }
  assert.equal(cleared,true);
});

test("Pomodoro UI IDs are unique and mounted by existing panel lifecycle", () => {
  const html = fs.readFileSync(path.join(__dirname,"../plugin/index.html"),"utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  for (const id of ids.filter(id=>id.startsWith("pomodoro-"))) assert.equal(ids.filter(other=>other===id).length,1);
  for (const id of ["ring","digits","phase","round","completed","toggle","toggle-label","restart","skip","reset","settings","form","apply","cancel","focus","short","long","rounds","auto-focus","auto-break","error","notice"]) assert.ok(ids.includes("pomodoro-"+id),id);
});
