const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mountPanel, showResizeGripper, lastStage, clock, stagePolicy } = require("../plugin/panel.js");

test("artist selection prefers that artist's latest available stage", () => {
  const data = {
    stages: [{ id: "a" }, { id: "b" }, { id: "old", archived: true }],
    sessions: [{ artistId: "1", stageId: "b" }, { artistId: "1", stageId: "old" }, { artistId: "2", stageId: "a" }]
  };
  assert.equal(lastStage(data, "1"), "b");
  assert.equal(lastStage(data, "2"), "a");
  assert.equal(lastStage(data, "new"), "a");
  assert.equal(lastStage({ stages: [], sessions: [] }, "new"), undefined);
});

test("all recording modes use optional minutes while work logs retain seconds", () => {
  for (const mode of ["free", "photoshop", "document"]) {
    assert.deepEqual(stagePolicy(mode, " 2 "), { mode, idleAfterSeconds: 120, autoResumeAfterIdle: true });
    assert.deepEqual(stagePolicy(mode, ""), { mode, idleAfterSeconds: null, autoResumeAfterIdle: false });
    assert.equal(stagePolicy(mode, "0,5").idleAfterSeconds, 30);
    assert.equal(stagePolicy(mode, "0,016667").idleAfterSeconds, 1);
  }
  for (const invalid of ["0", "-1", "0.001", "3e2", "NaN"]) assert.throws(() => stagePolicy("document", invalid));
  assert.throws(() => stagePolicy("unknown", ""));
});

test("elapsed display includes hours and carries minutes without wrapping after one day", () => {
  assert.equal(clock(0), "00:00:00");
  assert.equal(clock(61050), "00:01:01");
  assert.equal(clock(90000001), "25:00:00");
  assert.equal(clock(375, true), "00:00:00,375");
  assert.equal(clock(90000001, true), "25:00:00,001");
});

test("saved time is shown at exact precision on open and is isolated by document", async (t) => {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, { style: {}, textContent: "", addEventListener() {} });
    return elements.get(id);
  }
  t.mock.method(globalThis, "setInterval", () => 0);
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: element };
  t.after(() => { globalThis.document = previousDocument; });

  const a = { id: 101, name: "A.psd", saved: true };
  const b = { id: 102, name: "B.psd", saved: true };
  const app = { documents: [a, b], activeDocument: a };
  const data = JSON.stringify({
    schemaVersion: 3, documentId: "synthetic-a", artists: [{ id: "artist", displayName: null }],
    projectBudget: { enabled: true, hourlyCents: 360000, budgetCents: 500 },
    stages: [{ id: "draft", name: "Draft", archived: false, policy: { mode: "free", idleAfterSeconds: null,
      autoResumeAfterIdle: false } }],
    sessions: [{ id: "one", artistId: "artist", stageId: "draft", elapsedMs: 1375 },
      { id: "two", artistId: "artist", stageId: "draft", elapsedMs: 1697 }]
  });
  let finishRead;
  const gate = new Promise((resolve) => { finishRead = resolve; });
  const reads = [];
  const panel = mountPanel({
    photoshop: { app, action: { async batchPlay([request]) {
      assert.equal(request._obj, "get");
      const id = request._target[1]._id;
      reads.push(id);
      if (id === a.id) await gate;
      return [{ XMPMetadataAsUTF8: id === b.id ? "" : data }];
    } } },
    xmp: { XMPMeta: class {
      constructor(text) { this.text = text; }
      static registerNamespace() {}
      getProperty() { return this.text ? { value: this.text } : undefined; }
    } },
    cache: { getItem() { return null; } }
  });
  t.after(() => panel.dispose());
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  app.activeDocument = b;
  panel.refresh();
  finishRead();
  await flush();
  assert.equal(element("history-summary").style.display, "none");
  assert.equal(element("project-finances").style.display, "none");
  app.activeDocument = a;
  panel.refresh();
  assert.equal(element("history-summary").style.display, "block");
  assert.equal(element("history").textContent, "00:00:03,072");
  assert.equal(element("session-count").textContent, "2 sessões");
  assert.equal(element("project-finances").style.display, "block");
  assert.equal(element("project-cost").textContent, "Custo estimado · 3,07");
  assert.equal(element("budget-total").textContent, "Orçamento do projeto · 5,00");
  assert.equal(element("budget-status").textContent, "Dentro do orçamento · folga de 1,93");
  assert.equal(element("storage").textContent, "Histórico salvo no PSD.");
  assert.equal(element("transport").style.display, "none");
  assert.equal(element("recovery").style.display, "none");
  assert.deepEqual(reads, [101, 102]);
});

test("requests the native resize handle only for the requested plugin panel", async () => {
  const calls = [];
  const core = { suppressResizeGripper: async (options) => calls.push(options) };
  assert.equal(await showResizeGripper(core, "hostTest"), true);
  assert.deepEqual(calls, [{ type: "panel", target: "hostTest", value: false }]);
  assert.equal(await showResizeGripper({}, "hostTest"), false);
});
