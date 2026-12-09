const assert = require("node:assert/strict");
const { test } = require("node:test");
const { checkHostEvidence } = require("../scripts/check-host-evidence.cjs");

function marker(stage, instance, extra = {}) {
  return "index.js [PS Time Tracker] " + JSON.stringify({
    stage, instance, photoshop: "28.0.1", uxp: "9.4.1", openDocuments: 0,
    xmpAvailable: true, ...extra
  });
}

const load = marker("plugin-load", "first-load");
const reload = marker("plugin-load", "second-load");
const panel = marker("panel-show", "second-load");

test("checks supplied evidence for load, reload and panel on the same host", () => {
  const result = checkHostEvidence([load, "unrelated log", reload, panel].join("\n"));
  assert.deepEqual(result, { result: "PASS", photoshop: "28.0.1", uxp: "9.4.1" });
});

test("reports insufficient, unsafe or inconsistent evidence as blocked", () => {
  for (const sample of [
    [load],
    [load, load, panel],
    [load, reload, marker("panel-show", "first-load")],
    [load, reload, panel, marker("manual-probe", "second-load", { openDocuments: 1 })],
    [load, marker("plugin-load", "second-load", { photoshop: "27.0.0" }), panel]
  ]) {
    assert.equal(checkHostEvidence(sample.join("\n")).result, "BLOCKED");
  }
});
