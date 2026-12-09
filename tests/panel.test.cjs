const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lastStage, clock, stagePolicy } = require("../plugin/panel.js");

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

test("stage settings accept positive integer seconds and ignore Photoshop idle in Free", () => {
  assert.deepEqual(stagePolicy("document", " 12 ", true), { mode: "document", idleAfterSeconds: 12, autoResumeAfterIdle: true });
  assert.deepEqual(stagePolicy("free", "5", true), { mode: "free", idleAfterSeconds: null, autoResumeAfterIdle: false });
  assert.deepEqual(stagePolicy("photoshop", "", true), { mode: "photoshop", idleAfterSeconds: null, autoResumeAfterIdle: false });
  for (const invalid of ["0", "-1", "1.5", "3e2"]) assert.throws(() => stagePolicy("document", invalid, false));
  assert.throws(() => stagePolicy("unknown", "", false));
});

test("elapsed display includes hours and carries minutes without wrapping after one day", () => {
  assert.equal(clock(0), "00:00:00");
  assert.equal(clock(61050), "00:01:01");
  assert.equal(clock(90000001), "25:00:00");
});
