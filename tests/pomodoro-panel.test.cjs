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
      setAttribute(k,v){this.attributes[k]=v;}, getAttribute(k){return this.attributes[k];}, addEventListener(){} });
    return elements.get(id);
  }
  const get = id => byId("pomodoro-" + id);
  const click = id => { const control=get(id); if(control.attributes["aria-disabled"]!=="true") handlers.get(control)(); };
  const panel = mountPomodoro({byId, wirePress:(el,fn)=>handlers.set(el,fn),
    cache:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    isAvailable:()=>available, isVisible:()=>visible});
  try {
    const clock = () => get("digits").textContent + ":" + get("seconds").textContent;
    assert.equal(clock(),"25:00");
    click("toggle"); now+=1200; callback(); assert.equal(clock(),"24:59");
    click("toggle"); now+=10000; callback(); assert.equal(clock(),"24:59");
    click("settings");
    for (const id of ["toggle","reset"]) {
      assert.equal(get(id+"-enabled-art").style.display,"none");
      assert.equal(get(id+"-disabled-art").style.display,"block");
    }
    click("cancel");
    for (const id of ["toggle","reset"]) {
      assert.equal(get(id+"-enabled-art").style.display,"block");
      assert.equal(get(id+"-disabled-art").style.display,"none");
    }
    click("settings"); get("focus").value="0"; click("apply");
    assert.equal(get("error").style.display,"block"); assert.equal(settings.size,0);
    get("focus").value="1"; click("apply");
    assert.equal(clock(),"01:00"); assert.equal(settings.size,1);
    click("toggle"); visible=false; now+=60000; callback();
    assert.equal(get("notice").style.display,"block");
    visible=true; callback(); assert.equal(get("phase").textContent,"Pausa curta");
    assert.equal(get("toggle-label").textContent,"Pausar");
    available=false; callback(); assert.equal(get("notice").style.display,"none");
    now+=20000; callback(); assert.equal(clock(),"05:00");
    available=true; callback(); assert.equal(get("notice").style.display,"none");
    assert.equal(get("toggle-label").textContent,"Iniciar");
  } finally { panel.dispose(); }
  assert.equal(cleared,true);
});

test("Pomodoro UI IDs are unique and mounted by existing panel lifecycle", () => {
  const html = fs.readFileSync(path.join(__dirname,"../plugin/index.html"),"utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  for (const id of ids.filter(id=>id.startsWith("pomodoro-"))) assert.equal(ids.filter(other=>other===id).length,1);
  for (const id of ["ring","timer","digits","seconds","phase","round","disclaimer","toggle","toggle-label","toggle-enabled-art","toggle-disabled-art","restart","skip","reset","reset-enabled-art","reset-disabled-art","settings","form","apply","cancel","focus","short","long","rounds","error","notice"]) assert.ok(ids.includes("pomodoro-"+id),id);
  assert.ok(!ids.includes("pomodoro-completed"));
  assert.ok(!ids.includes("pomodoro-auto-focus"));
  assert.ok(!ids.includes("pomodoro-auto-break"));
  assert.ok(!/type="number"/.test(html));
  assert.ok(html.indexOf('id="pomodoro-disclaimer"') < html.indexOf('id="pomodoro-ring"'));
});
