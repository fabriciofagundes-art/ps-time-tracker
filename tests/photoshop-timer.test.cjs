const assert = require("node:assert/strict");
const { test } = require("node:test");
const { connectPhotoshopTimer } = require("../plugin/host/photoshop-timer.js");

function photoshopFixture() {
  const documentHandlers = new Set();
  const coreHandlers = new Map();
  const windowHandlers = new Map();
  const app = { documents: [{ id: 1 }, { id: 2 }], activeDocument: { id: 1 } };
  const action = {
    async addNotificationListener(events, handler) { documentHandlers.add(handler); },
    async removeNotificationListener(events, handler) { documentHandlers.delete(handler); }
  };
  let threshold = 3;
  const core = {
    async addNotificationListener(group, events, handler) { coreHandlers.set(group, handler); },
    async removeNotificationListener(group) { coreHandlers.delete(group); },
    async getUserIdleTime() { return threshold; },
    async setUserIdleTime(seconds) { threshold = seconds; }
  };
  const eventTarget = {
    addEventListener(name, handler) { windowHandlers.set(name, handler); },
    removeEventListener(name) { windowHandlers.delete(name); }
  };
  let clock = 0;
  return {
    app, core, action,
    connect() { return connectPhotoshopTimer({ app, action, core }, { eventTarget, now: () => clock }); },
    at(ms) { clock = ms; },
    notifyDoc(event, descriptor = {}) { for (const handler of documentHandlers) handler(event, descriptor); },
    focus(active) { coreHandlers.get("OS")("activationChanged", { active }); },
    idle(end) { coreHandlers.get("UI")("userIdle", { idleEnd: end }); },
    minimize(descriptor = {}) { coreHandlers.get("UI")("minimizeAppWindow", descriptor); },
    workspaceFocus(active) { coreHandlers.get("UI")("activationChanged", { active }); },
    input(event) { windowHandlers.get(event)({ isTrusted: true }); },
    power(event) { windowHandlers.get(event)(); },
    observerCount() { return documentHandlers.size + coreHandlers.size + windowHandlers.size; }
  };
}

test("host foreground and document signals gate the Document timer", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  assert.equal(f.observerCount(), 9);
  assert.equal((await timer.start({ documentId: 1, mode: "document" })).state, "auto-paused");
  f.focus(true);
  f.at(100);
  f.app.activeDocument = { id: 2 };
  f.notifyDoc("select");
  assert.equal(timer.snapshot().elapsedMs, 100);
  assert.deepEqual(timer.snapshot().pauseReasons, ["document-inactive"]);
  f.at(500);
  f.app.activeDocument = { id: 1 };
  f.notifyDoc("select");
  assert.equal(timer.snapshot().state, "active");
  f.at(600);
  f.notifyDoc("close", { documentID: [1] });
  assert.equal(timer.snapshot().stopReason, "document-closed");
  assert.equal(timer.snapshot().elapsedMs, 200);
  await timer.disconnect();
  assert.equal(f.observerCount(), 0);
});

test("host reconciliation stops on an unannounced close and remembers sleep boundaries", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  await timer.start({ documentId: 1, mode: "free" });
  f.at(200);
  f.power("sleep");
  f.at(900);
  f.power("awake");
  f.at(1000);
  f.app.documents.shift();
  f.app.activeDocument = { id: 2 };
  const closed = timer.snapshot();
  assert.equal(closed.stopReason, "document-closed");
  assert.equal(closed.elapsedMs, 300);
  await timer.disconnect();
});

test("adapter verifies an opt-in idle threshold and consumes Photoshop's idle-end event", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  f.focus(true);
  await timer.start({ documentId: 1, mode: "photoshop", idleAfterSeconds: 3, autoResumeAfterIdle: true });
  f.at(3_000);
  f.idle(false);
  assert.equal(timer.snapshot().elapsedMs, 3_000);
  assert.deepEqual(timer.snapshot().pauseReasons, ["inactive"]);
  f.at(7_000);
  f.idle(true);
  assert.equal(timer.snapshot().state, "active");
  assert.equal(timer.snapshot().elapsedMs, 3_000);
  await timer.disconnect();
});

for (const mode of ["free", "photoshop", "document"]) {
  test(mode + " applies a chosen minute, pauses, resumes and restores the host threshold", async () => {
    const f = photoshopFixture();
    const timer = await f.connect();
    f.focus(true);
    await timer.start({ documentId: 1, mode, idleAfterSeconds: 60, autoResumeAfterIdle: true });
    assert.equal(await f.core.getUserIdleTime(), 60);
    f.at(60_000);
    f.idle(false);
    f.at(70_000);
    assert.deepEqual(timer.snapshot().pauseReasons, ["inactive"]);
    assert.equal(timer.snapshot().elapsedMs, 60_000);
    f.focus(false);
    f.idle(false);
    f.at(80_000);
    assert.equal(timer.snapshot().elapsedMs, mode === "free" ? 70_000 : 60_000);
    f.focus(true);
    f.idle(true);
    assert.equal(timer.snapshot().state, "active");
    timer.stop();
    await timer.start({ documentId: 1, mode });
    assert.equal(await f.core.getUserIdleTime(), 3);
    await timer.disconnect();
  });
}

test("closing the target restores its idle threshold and preserves later external changes", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  await timer.start({ documentId: 1, mode: "free", idleAfterSeconds: 60 });
  f.notifyDoc("close", { documentID: 1 });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await f.core.getUserIdleTime(), 3);
  await timer.start({ documentId: 2, mode: "free", idleAfterSeconds: 120 });
  await f.core.setUserIdleTime(8);
  await timer.disconnect();
  assert.equal(await f.core.getUserIdleTime(), 8);
});

test("a target closed during idle configuration rolls back before another session starts", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  const set = f.core.setUserIdleTime;
  f.core.setUserIdleTime = async (seconds) => {
    await set(seconds);
    if (seconds === 60) {
      f.app.documents.shift();
      f.app.activeDocument = { id: 2 };
    }
  };
  await assert.rejects(timer.start({ documentId: 1, mode: "free", idleAfterSeconds: 60 }), /must be open/);
  assert.equal(timer.snapshot().state, "idle");
  assert.equal(await f.core.getUserIdleTime(), 3);
  await timer.start({ documentId: 2, mode: "free" });
  await timer.disconnect();
});

test("an asynchronous host start cannot override a later stop", async () => {
  const f = photoshopFixture();
  let resolveIdle;
  f.core.getUserIdleTime = () => new Promise((resolve) => { resolveIdle = resolve; });
  const timer = await f.connect();
  const starting = timer.start({ documentId: 1, mode: "photoshop", idleAfterSeconds: 3 });
  await new Promise((resolve) => setImmediate(resolve));
  timer.stop();
  resolveIdle(3);
  await assert.rejects(starting, /cancelled/);
  assert.equal(timer.snapshot().state, "idle");
  await timer.disconnect();
});

test("partial registration is rolled back and unplugging stops an active timer", async () => {
  const failed = photoshopFixture();
  failed.core.addNotificationListener = async () => { throw new Error("host unavailable"); };
  await assert.rejects(failed.connect(), /host unavailable/);
  assert.equal(failed.observerCount(), 0);

  const f = photoshopFixture();
  const timer = await f.connect();
  await timer.start({ documentId: 1, mode: "free" });
  f.at(20);
  const stopped = await timer.disconnect();
  f.at(100);
  assert.equal(stopped.stopReason, "host-unloaded");
  assert.equal(timer.snapshot().elapsedMs, 20);
  await assert.rejects(timer.start({ documentId: 1, mode: "free" }), /disconnected/);
});

for (const mode of ["photoshop", "document"]) {
  test(mode + " pauses on minimize without OS activation and rejects a stale idle end", async () => {
    const f = photoshopFixture();
    const timer = await f.connect();
    f.focus(true);
    await timer.start({ documentId: 1, mode });
    f.at(100);
    f.minimize();
    f.idle(true);
    f.at(10000);
    assert.equal(timer.snapshot().elapsedMs, 100);
    assert.deepEqual(timer.snapshot().pauseReasons, ["photoshop-background"]);
    f.focus(true);
    f.at(10100);
    assert.equal(timer.snapshot().elapsedMs, 200);
    timer.pause();
    f.minimize();
    f.focus(true);
    assert.equal(timer.snapshot().state, "manual-paused");
    await timer.disconnect();
  });

  test(mode + " respects panel mouse and keyboard activity before a native idle notification", async () => {
    const f = photoshopFixture();
    const timer = await f.connect();
    f.focus(true);
    await timer.start({ documentId: 1, mode, idleAfterSeconds: 3, autoResumeAfterIdle: true });
    f.at(2000);
    f.input("mousemove");
    f.at(3000);
    f.idle(false);
    assert.equal(timer.snapshot().state, "active");
    f.at(4000);
    f.input("keydown");
    f.at(6999);
    assert.equal(timer.snapshot().state, "active");
    f.at(7000);
    assert.equal(timer.snapshot().state, "auto-paused");
    f.at(9000);
    assert.equal(timer.snapshot().elapsedMs, 7000);
    f.input("pointermove");
    assert.equal(timer.snapshot().state, "active");
    timer.pause();
    f.input("keydown");
    assert.equal(timer.snapshot().state, "manual-paused");
    await timer.disconnect();
  });
}

test("minimizing leaves Continuous counting", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  await timer.start({ documentId: 1, mode: "free" });
  f.at(100);
  f.minimize();
  f.at(200);
  assert.equal(timer.snapshot().elapsedMs, 200);
  assert.equal(timer.snapshot().state, "active");
  await timer.disconnect();
});

for (const restore of ["workspace", "panel-input", "native-restore"]) {
  test("restoration through " + restore + " clears the minimize latch while respecting document and manual pauses", async () => {
    const f = photoshopFixture();
    const timer = await f.connect();
    f.focus(true);
    await timer.start({ documentId: 1, mode: "document" });
    f.at(100);
    f.minimize();
    f.at(1000);
    const restoreWindow = () => {
      if (restore === "native-restore") f.minimize({ didMinimizeWindow: false });
      if (restore === "workspace") f.workspaceFocus(true);
      if (restore === "panel-input") f.input("mousemove");
    };
    restoreWindow();
    f.at(1100);
    assert.equal(timer.snapshot().state, "active");
    assert.equal(timer.snapshot().elapsedMs, 200);
    timer.pause();
    f.minimize();
    restoreWindow();
    assert.equal(timer.snapshot().state, "manual-paused");
    timer.resume();
    f.app.activeDocument = { id: 2 };
    f.notifyDoc("select");
    f.minimize();
    restoreWindow();
    assert.deepEqual(timer.snapshot().pauseReasons, ["document-inactive"]);
    await timer.disconnect();
  });
}

test("the observed didMinimizeWindow sequence freezes and resumes without pointer input", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  f.focus(true);
  await timer.start({ documentId: 1, mode: "photoshop" });
  f.at(100);
  f.minimize({ didMinimizeWindow: true });
  f.at(10000);
  assert.equal(timer.snapshot().elapsedMs, 100);
  f.minimize({ didMinimizeWindow: false });
  f.at(10100);
  assert.equal(timer.snapshot().elapsedMs, 200);
  assert.equal(timer.snapshot().state, "active");
  await timer.disconnect();
});

test("presentation samples are exact after delayed callbacks and do not enumerate host documents", async () => {
  const f = photoshopFixture();
  const timer = await f.connect();
  try {
    f.focus(true);
    await timer.start({ documentId: 1, mode: "document" });
    const docs = f.app.documents;
    let enumerations = 0;
    Object.defineProperty(f.app, "documents", { configurable: true, get() { enumerations++; return docs; } });
    for (const ms of [100, 750, 1000, 1100, 2000, 5500, 60420]) {
      f.at(ms);
      assert.equal(timer.peekElapsed().elapsedMs, ms);
    }
    assert.equal(enumerations, 0);
    timer.pause();
    f.at(65420);
    assert.equal(timer.peekElapsed().elapsedMs, 60420);
    assert.equal(timer.peekElapsed().state, "manual-paused");
    timer.resume();
    f.at(66420);
    assert.equal(timer.peekElapsed().elapsedMs, 61420);
    f.focus(false);
    f.at(70000);
    assert.equal(timer.peekElapsed().elapsedMs, 61420);
    assert.equal(timer.peekElapsed().state, "auto-paused");
    f.focus(true);
    f.at(71000);
    assert.equal(timer.snapshot().elapsedMs, 62420);
  } finally { await timer.disconnect(); }
});
