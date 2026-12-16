const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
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
  t.after(async () => {
    try { await panel.dispose(); }
    finally { globalThis.document = previousDocument; }
  });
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
  assert.equal(element("panel-tabs").style.display, "none");
  assert.deepEqual(new Set(reads), new Set([101, 102]));
});

test("requests the native resize handle only for the requested plugin panel", async () => {
  const calls = [];
  const core = { suppressResizeGripper: async (options) => calls.push(options) };
  assert.equal(await showResizeGripper(core, "hostTest"), true);
  assert.deepEqual(calls, [{ type: "panel", target: "hostTest", value: false }]);
  assert.equal(await showResizeGripper({}, "hostTest"), false);
});

test("the summary adds time and imports it into an empty PSD without older panel controls", async (t) => {
  function control() {
    const children = [];
    return {
      style: {}, selectedIndex: -1, textContent: "",
      get firstChild() { return children[0]; },
      get children() { return children; },
      get value() { return children[this.selectedIndex]?.value ?? ""; },
      appendChild(child) { children.push(child); },
      removeChild(child) { children.splice(children.indexOf(child), 1); },
      setAttribute(name, value) { Object.defineProperty(this, name, { value, configurable: true }); },
      addEventListener(event, listener) { this[event] = listener; }
    };
  }
  const controls = new Map();
  function element(id) {
    if (!controls.has(id)) controls.set(id, control());
    return controls.get(id);
  }
  function input(id, value) { element(id).setAttribute("value", value); }
  t.mock.method(globalThis, "setInterval", () => 0);
  const previous = { document: globalThis.document, window: globalThis.window };
  globalThis.document = { getElementById: element, createElement: control };
  globalThis.window = { crypto: { randomUUID } };
  t.after(() => Object.assign(globalThis, previous));

  const a = { id: 201, name: "A.psd", saved: true };
  const b = { id: 202, name: "B.psd", saved: true };
  const c = { id: 203, name: "C.psd", saved: true };
  const app = { documents: [a, b, c], activeDocument: a };
  const xmpPackets = new Map([[a.id, JSON.stringify({
    schemaVersion: 1, documentId: "test-source", artists: [{ id: "a", displayName: null }],
    stages: [{ id: "original-stage", name: "Draft", archived: false,
      policy: { mode: "document", idleAfterSeconds: 60, autoResumeAfterIdle: true } }],
    sessions: [{ id: "s", artistId: "a", stageId: "original-stage", elapsedMs: 1000 }]
  })]]);
  const writes = [];
  const cache = new Map();
  const panel = mountPanel({
    chooseImport: async () => {
      const source = JSON.parse(xmpPackets.get(a.id));
      source.projectBudget = { enabled: true, hourlyCents: 12000, budgetCents: 50000 };
      source.corrections[0].reason = "Private legacy note";
      return JSON.stringify(source);
    },
    photoshop: {
      app, core: { executeAsModal: (callback) => callback() },
      action: { async batchPlay([request]) {
        const id = request._target[1]._id;
        if (request._obj === "get") return [{ XMPMetadataAsUTF8: xmpPackets.get(id) ?? "" }];
        assert.ok(id === a.id || id === c.id);
        writes.push(id);
        app.documents.find((item) => item.id === id).saved = false;
        xmpPackets.set(id, request.to.XMPMetadataAsUTF8);
        return [{}];
      } }
    },
    xmp: { XMPMeta: class {
      constructor(text) { this.text = text; }
      static registerNamespace() {}
      getProperty() { return this.text ? { value: this.text } : undefined; }
      setProperty(ns, key, value) { this.text = value; }
      serialize() { return this.text; }
    } },
    cache: { getItem: (key) => cache.get(key), setItem: (key, value) => cache.set(key, value), removeItem: (key) => cache.delete(key) }
  });
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(element("history-summary").style.display, "block");
    await element("adjust-time").click();
    const stagePicker = element("stage-shell");
    const stageMenu = element("stage-menu");
    assert.equal(element("stage-selected").textContent, "Draft");
    stagePicker.click();
    assert.equal(stageMenu.style.display, "block");
    assert.equal(stagePicker["aria-expanded"], "true");
    stageMenu.children[0].click();
    assert.equal(stageMenu.style.display, "none");
    assert.equal(element("stage").selectedIndex, 0);
    assert.equal(element("stage-selected").textContent, "Draft");
    stagePicker.keydown({key:"ArrowDown", preventDefault(){}});
    assert.equal(stageMenu.style.display, "block");
    stagePicker.keydown({key:"Escape", preventDefault(){}, stopPropagation(){}});
    assert.equal(stageMenu.style.display, "none");
    input("correction-duration", "00:15");
    await element("apply-correction").click();
    const extended = JSON.parse(xmpPackets.get(a.id));
    assert.equal(element("error").textContent, "");
    assert.equal(element("history").textContent, "00:15:01,000");
    assert.equal(extended.corrections[0].deltaMs, 900000);
    assert.equal(extended.schemaVersion, 5);
    assert.match(extended.corrections[0].date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(extended.sessions[0].date, undefined);
    assert.equal(extended.corrections[0].reason, "Inclusão manual");
    assert.equal(extended.corrections[0].stageId, "original-stage");
    assert.equal(controls.has("correction-reason"), false);
    assert.equal(element("clock-seconds").textContent, "01");
    assert.equal(element("clock-view")["aria-label"], "Tempo de trabalho 00:15:01,000");
    assert.equal(element("clock-seconds").title, undefined);
    assert.equal(element("panel-tabs").style.display, "none");
    app.activeDocument = c;
    panel.refresh();
    await new Promise((resolve) => setImmediate(resolve));
    await element("import-record").click();
    const copied = JSON.parse(xmpPackets.get(c.id));
    assert.notEqual(copied.documentId, extended.documentId);
    assert.deepEqual(copied.artists, extended.artists);
    assert.deepEqual(copied.stages, extended.stages);
    assert.equal(copied.corrections[0].deltaMs, extended.corrections[0].deltaMs);
    assert.equal(copied.corrections[0].reason, "Importado");
    assert.equal(copied.corrections[0].date, extended.corrections[0].date);
    assert.equal(copied.schemaVersion, 5);
    assert.equal(copied.projectBudget, undefined);
    assert.equal(JSON.parse(xmpPackets.get(a.id)).corrections[0].reason, "Inclusão manual");
    await element("import-record").click();
    assert.deepEqual(writes, [a.id, c.id]);
  } finally {
    await panel.dispose();
  }
});
