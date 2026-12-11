const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createTimer } = require("../plugin/core/timer.js");

function fixture() {
  let now = 0;
  return { timer: createTimer(() => now), at(ms) { now = ms; } };
}

test("elapsed time comes from intervals and survives delayed reads", () => {
  const { timer, at } = fixture();
  assert.equal(timer.snapshot().state, "idle");
  at(50);
  timer.start({ documentId: 7, mode: "free" });
  at(85_050);
  assert.equal(timer.snapshot().elapsedMs, 85_000);
  at(90_050);
  assert.equal(timer.stop().elapsedMs, 90_000);
  at(120_050);
  assert.equal(timer.snapshot().elapsedMs, 90_000);
});

test("Photoshop counts with another document active and pauses when backgrounded", () => {
  const { timer, at } = fixture();
  const start = timer.start({ documentId: 7, mode: "photoshop" });
  assert.deepEqual(start.pauseReasons, ["foreground-unconfirmed"]);
  at(100);
  timer.updateContext({ foreground: true, activeDocumentId: 9 });
  at(350);
  const background = timer.updateContext({ foreground: false });
  assert.equal(background.elapsedMs, 250);
  assert.equal(background.state, "auto-paused");
  at(650);
  timer.updateContext({ foreground: true });
  at(950);
  const state = timer.snapshot();
  assert.equal(state.documentId, 7);
  assert.equal(state.elapsedMs, 550);
});

test("Document pauses and resumes on target changes while retaining attribution", () => {
  const { timer, at } = fixture();
  timer.updateContext({ foreground: true, activeDocumentId: 7 });
  timer.start({ documentId: 7, mode: "document" });
  at(100);
  const other = timer.updateContext({ activeDocumentId: 9 });
  assert.deepEqual(other.pauseReasons, ["document-inactive"]);
  assert.equal(other.elapsedMs, 100);
  at(150);
  timer.updateContext({ foreground: false, activeDocumentId: 7 });
  at(500);
  timer.updateContext({ foreground: true });
  at(550);
  assert.equal(timer.snapshot().elapsedMs, 150);
  assert.equal(timer.snapshot().documentId, 7);
});

test("manual pause survives autofocus, idle end and wake until explicit resume", () => {
  const { timer, at } = fixture();
  timer.updateContext({ foreground: true });
  timer.start({ documentId: 7, mode: "photoshop", idleAfterSeconds: 30, autoResumeAfterIdle: true });
  at(25);
  timer.pause();
  timer.updateContext({ idle: true, foreground: false, suspended: true });
  at(2_500);
  const awaitingUser = timer.updateContext({ idle: false, foreground: true, suspended: false });
  assert.deepEqual(awaitingUser.pauseReasons, ["manual"]);
  assert.equal(awaitingUser.state, "manual-paused");
  assert.equal(awaitingUser.elapsedMs, 25);
  timer.resume();
  at(2_650);
  assert.equal(timer.snapshot().elapsedMs, 175);
});

test("counts the inactivity grace period and resumes only after the idle end event", () => {
  const { timer, at } = fixture();
  timer.updateContext({ foreground: true });
  timer.start({ documentId: 7, mode: "photoshop", idleAfterSeconds: 5, autoResumeAfterIdle: true });
  at(5_000);
  const idle = timer.updateContext({ idle: true });
  assert.deepEqual(idle.pauseReasons, ["inactive"]);
  assert.equal(idle.elapsedMs, 5_000);
  assert.equal(timer.resume().state, "auto-paused");
  at(10_000);
  timer.updateContext({ idle: false });
  at(11_000);
  assert.equal(timer.snapshot().elapsedMs, 6_000);
});

test("a legacy false value still resumes automatically while respecting the active document", () => {
  const { timer, at } = fixture();
  timer.updateContext({ foreground: true, activeDocumentId: 7 });
  timer.start({ documentId: 7, mode: "document", idleAfterSeconds: 2, autoResumeAfterIdle: false });
  at(2_000);
  timer.updateContext({ idle: true });
  at(3_000);
  timer.updateContext({ activeDocumentId: 9 });
  at(4_000);
  assert.deepEqual(timer.updateContext({ idle: false }).pauseReasons, ["document-inactive"]);
  at(5_000);
  assert.equal(timer.updateContext({ activeDocumentId: 7 }).state, "active");
  at(6_000);
  assert.equal(timer.snapshot().elapsedMs, 3_000);
});

test("Continuous without optional idle pause counts across focus and document changes but excludes sleep", () => {
  const { timer, at } = fixture();
  timer.start({ documentId: 7, mode: "free" });
  at(2_000);
  const workingElsewhere = timer.updateContext({ idle: true, foreground: false, activeDocumentId: 9 });
  assert.equal(workingElsewhere.state, "active");
  at(3_000);
  timer.updateContext({ suspended: true });
  at(43_000);
  const awake = timer.updateContext({ suspended: false });
  assert.equal(awake.elapsedMs, 3_000);
  at(44_000);
  assert.equal(timer.snapshot().elapsedMs, 4_000);
});

test("disabled inactivity policy ignores idle notifications", () => {
  const { timer, at } = fixture();
  timer.updateContext({ foreground: true });
  timer.start({ documentId: 7, mode: "photoshop" });
  at(30_000);
  assert.equal(timer.updateContext({ idle: true }).state, "active");
  at(40_000);
  assert.equal(timer.snapshot().elapsedMs, 40_000);
});

test("another document cannot replace or stop a running session", () => {
  const { timer, at } = fixture();
  timer.start({ documentId: 7, mode: "free" });
  assert.throws(() => timer.start({ documentId: 9, mode: "free" }), /current timer/);
  at(100);
  assert.equal(timer.documentClosed(9).state, "active");
  const closed = timer.documentClosed(7);
  assert.equal(closed.state, "stopped");
  assert.equal(closed.stopReason, "document-closed");
  assert.equal(closed.elapsedMs, 100);
  at(500);
  assert.deepEqual(timer.resume(), closed);
  assert.equal(timer.start({ documentId: 9, mode: "free" }).elapsedMs, 0);
  assert.equal(timer.stop("host-unloaded").stopReason, "host-unloaded");
});

test("a backwards clock sample cannot subtract or double-count elapsed time", () => {
  const { timer, at } = fixture();
  at(1_000);
  timer.start({ documentId: 7, mode: "free" });
  at(1_200);
  assert.equal(timer.snapshot().elapsedMs, 200);
  at(500);
  assert.equal(timer.pause().elapsedMs, 200);
  at(800);
  timer.resume();
  at(1_300);
  assert.equal(timer.snapshot().elapsedMs, 300);
});

test("invalid clock, policy or context fails before changing the session", () => {
  const { timer, at } = fixture();
  assert.throws(() => createTimer(null), /clock/);
  assert.throws(() => timer.start({ documentId: 7, mode: "photoshop", idleAfterSeconds: 0 }), /policy/);
  timer.start({ documentId: 7, mode: "free" });
  assert.throws(() => timer.updateContext({ activeDocumentId: "8" }), /context/);
  at(Number.NaN);
  assert.throws(() => timer.pause(), /clock/);
  at(15);
  assert.equal(timer.snapshot().state, "active");
  assert.equal(timer.snapshot().elapsedMs, 15);
});
