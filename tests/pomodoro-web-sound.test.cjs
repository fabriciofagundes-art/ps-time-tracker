const test = require("node:test");
const assert = require("node:assert/strict");
const {createWebSound} = require("../plugin/pomodoro-web-sound.js");
function fixture() {
  let time = 2000;
  const messages = [], errors = [];
  const events = new EventTarget(), view = new EventTarget();
  view.postMessage = data => messages.push(data);
  view.remove = () => { view.removed = true; };
  const adapter = createWebSound({view, events, now:() => time, onError:e => errors.push(e)});
  function emit(event, id, source = view) {
    const message = new Event("message");
    Object.assign(message, {source, data:{event,id}});
    events.dispatchEvent(message);
  }
  return {adapter,view,messages,errors,emit,advance:ms => {time += ms; adapter.check();}};
}
test("only the current on-time cue is dispatched when the local WebView becomes ready", () => {
  const f = fixture();
  f.adapter.play("focus"); f.adapter.stop(); f.adapter.play("break");
  f.emit("ready",0,{}); assert.deepEqual(f.messages,[]);
  f.emit("ready",0); f.emit("ready",0);
  assert.equal(f.messages.length,1);
  assert.equal(f.messages[0].kind,"break");
  const first = f.messages[0].id;
  f.adapter.play("focus");
  const latest = f.messages.at(-1);
  assert.ok(latest.id > first);
  assert.deepEqual(f.messages.map(m=>m.op),["play","stop","play"]);
  f.emit("error",first); f.emit("ended",first);
  f.emit("source-start",latest.id); f.emit("ended",latest.id);
  f.advance(9000); f.adapter.dispose();
  assert.equal(f.view.removed,true);
  assert.deepEqual(f.errors,[]);
});
test("expired requests and an unresponsive bridge cannot replay later", () => {
  const f = fixture();
  f.adapter.play("focus"); f.advance(1100); f.emit("ready",0);
  assert.equal(f.messages.filter(m=>m.op==="play").length,0);
  assert.deepEqual(f.errors,["focus:web:expired"]);
  f.adapter.play("break"); f.advance(2001);
  assert.equal(f.messages.at(-1).op,"stop");
  f.adapter.dispose(); f.adapter.play("focus"); f.emit("ready",0);
  assert.equal(f.messages.filter(m=>m.op==="play").length,1);
});
test("an ended Tracker session cancels in-flight decoding and ignores a late acknowledgement", () => {
  const f = fixture();
  f.emit("ready",0); f.adapter.play("focus");
  const [play] = f.messages;
  f.adapter.stop();
  const stop = f.messages.at(-1);
  assert.ok(stop.id > play.id); assert.equal(stop.op,"stop");
  f.emit("source-start",play.id); f.emit("error",play.id); f.advance(9000);
  assert.deepEqual(f.errors,[]);
});
