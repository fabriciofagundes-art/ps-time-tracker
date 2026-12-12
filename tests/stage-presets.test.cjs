const { test } = require("node:test");
const assert = require("node:assert/strict");
const { openStagePresets, stagesToAdd } = require("../plugin/core/stage-presets.js");

test("a named preset survives reload with only active stage names and policies", () => {
  const items = new Map();
  const cache = { getItem: (key) => items.get(key), setItem: (key, value) => items.set(key, value) };
  const store = openStagePresets(cache);
  store.save("  Illustration  ", [
    { id: "draft-1", name: "Draft", policy: { mode: "document", idleAfterSeconds: 60 } },
    { id: "paint-1", name: "Paint", policy: { mode: "free" } },
    { id: "archived-1", name: "Archive", policy: { mode: "free" }, archived: true }
  ]);
  const [saved] = openStagePresets(cache).list();
  assert.equal(saved.name, "Illustration");
  assert.deepEqual(saved.stages, [
    { name: "Draft", policy: { mode: "document", idleAfterSeconds: 60, autoResumeAfterIdle: true } },
    { name: "Paint", policy: { mode: "free", idleAfterSeconds: null, autoResumeAfterIdle: false } }
  ]);
  assert.throws(() => store.save("illustration", saved.stages), /Já existe/);
  store.remove(saved.name);
  assert.deepEqual(store.list(), []);
});

test("applying presets preserves existing names and policies and avoids repeated imports", () => {
  const preset = { stages: [
    { name: "Draft", policy: { mode: "document" } },
    { name: "Review", policy: { mode: "photoshop" } },
    { name: "Draft", policy: { mode: "free" } }
  ] };
  const current = [{ id: "first", name: "draft", policy: { mode: "free" } }];
  const additions = stagesToAdd(preset, current);
  assert.deepEqual(additions, preset.stages.slice(1));
  assert.deepEqual(stagesToAdd(preset, [...current, ...additions]), []);
  assert.deepEqual(current, [{ id: "first", name: "draft", policy: { mode: "free" } }]);
});
