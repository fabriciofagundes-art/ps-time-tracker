const test = require("node:test");
const assert = require("node:assert/strict");
const { defaults, validateSettings, createPomodoro, countdown, progressPath } = require("../plugin/core/pomodoro.js");
function fixture(settings = defaults) {
  let time = 0;
  return { timer:createPomodoro({settings,now:()=>time}), advance(ms){time+=ms;} };
}
test("defaults, elapsed samples and manual pause/resume", () => {
  const {timer,advance}=fixture();
  assert.equal(countdown(timer.snapshot().remainingMs),"25:00");
  timer.start(); advance(2350); assert.equal(timer.tick().remainingMs,1497650);
  timer.pause(); advance(20000); assert.equal(timer.tick().remainingMs,1497650);
  timer.start(); advance(650); assert.equal(countdown(timer.tick().remainingMs),"24:57");
});
test("four focus rounds alternate short and long breaks", () => {
  const {timer,advance}=fixture();
  for(let i=1;i<=4;i++){
    assert.equal(timer.snapshot().round,i);
    timer.start(); advance(25*60000); const b=timer.tick();
    assert.equal(b.phase,i===4?"long":"short"); assert.equal(b.running,true);
    timer.start(); advance((i===4?15:5)*60000); const f=timer.tick();
    assert.equal(f.phase,"focus"); assert.equal(f.round,i===4?1:i+1); assert.equal(f.running,true);
  }
});
test("auto-start is mandatory even with legacy flags; delayed callbacks do not cascade rounds", () => {
  const {timer,advance}=fixture({...defaults,autoBreak:false,autoFocus:false});
  timer.start(); advance(60*60000); let b=timer.tick();
  assert.equal(b.phase,"short"); assert.equal(b.remainingMs,300000); assert.equal(b.running,true);
  advance(300000); b=timer.tick(); assert.equal(b.phase,"focus"); assert.equal(b.running,true);
});
test("skip preserves manual pause or running state; restart and reset stop", () => {
  const {timer,advance}=fixture();
  timer.start(); advance(5000); timer.tick(); assert.equal(timer.restart().remainingMs,1500000);
  assert.equal(timer.skip().phase,"short"); assert.equal(timer.snapshot().running,false);
  timer.start(); assert.equal(timer.skip().round,2); assert.equal(timer.snapshot().running,true);
  assert.equal(timer.reset().round,1);
  assert.equal(timer.snapshot().running,false);
});
test("validates settings and never mutates running timer on rejected changes", () => {
  const {timer}=fixture();
  for(const value of ["",0,-1,1.5,181,Infinity]) assert.throws(()=>validateSettings({...defaults,focus:value}));
  assert.throws(()=>validateSettings({...defaults,rounds:13}));
  timer.start(); assert.throws(()=>timer.configure({...defaults,focus:10}));
  timer.pause(); assert.equal(timer.configure({...defaults,focus:"10"}).remainingMs,600000);
});
test("backward clock sample does not add time and visual formatting is bounded", () => {
  const {timer,advance}=fixture(); timer.start(); advance(1000); timer.tick();
  advance(-500); assert.equal(timer.tick().remainingMs,1499000);
  assert.equal(countdown(1),"00:01"); assert.equal(countdown(0),"00:00");
  assert.equal(progressPath(0,100),""); assert.equal((progressPath(100,100).match(/ A /g)||[]).length,2);
  assert.match(progressPath(50,100),/^M /);
});
