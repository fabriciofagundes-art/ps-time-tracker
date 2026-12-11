const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createArtistProfiles, createWorkLog } = require("../plugin/core/work-log.js");
const { decodeWorkLog } = require("../plugin/core/work-log-schema.js");
const { openWorkLogStore } = require("../plugin/storage/work-log-store.js");
const { createSessionTracker } = require("../plugin/core/session-tracker.js");
const { createTimer } = require("../plugin/core/timer.js");

function setup() {
  let count = 0;
  const newId = () => "fixture-" + (++count);
  const profiles = createArtistProfiles(newId);
  const work = createWorkLog({ documentId: "fixture-doc", profiles, newId });
  const a = profiles.create("Artist");
  const stage = work.addStage("Draft");
  work.addArtist(a.id);
  const record = (ms) => work.beginSession(a.id, stage.id).complete(ms);
  record(25);
  const first = work.snapshot();
  const state = { text: JSON.stringify(first), saved: true };
  const cache = new Map();
  const host = {
    read: async () => ({ ...state }),
    async replace(expected, text) {
      assert.equal(expected, state.text);
      if (state.reject) throw new Error("Write failed.");
      Object.assign(state, { text, saved: false });
    }
  };
  const options = { host, documentId: first.documentId, cache: {
    getItem: (key) => cache.get(key) ?? null,
    setItem: (key, value) => cache.set(key, value),
    removeItem: (key) => cache.delete(key)
  } };
  return { first, work, profiles, newId, state, cache, options, record, a, stage, open: () => openWorkLogStore(options) };
}

test("malformed and unsupported data is rejected before restoration", () => {
  const { first } = setup();
  for (const mutate of [
    (log) => { log.schemaVersion = 2; }, (log) => { log.extras = {}; },
    (log) => { delete log.stages[0].archived; }, (log) => { log.stages[0].policy.mode = "other"; },
    (log) => { log.sessions[0].artistId = "unknown"; }, (log) => { log.sessions[0].elapsedMs = -1; },
    (log) => { log.sessions.push(log.sessions[0]); }, (log) => { log.artists.push(log.artists[0]); }
  ]) {
    const copy = structuredClone(first);
    mutate(copy);
    assert.throws(() => decodeWorkLog(JSON.stringify(copy)));
  }
  assert.throws(() => decodeWorkLog("{"));
  assert.throws(() => decodeWorkLog(" ".repeat(1048577)));
});

test("a restored stage and session retain their IDs and stay editable", () => {
  const f = setup();
  const work = createWorkLog({ documentId: f.first.documentId, profiles: createArtistProfiles(f.newId),
    newId: f.newId, storedText: JSON.stringify(f.first) });
  assert.deepEqual(work.snapshot(), f.first);
  work.renameStage(f.stage.id, "Paint");
  work.beginSession(f.a.id, f.stage.id).complete(30);
  assert.deepEqual(work.snapshot().sessions.map((s) => s.elapsedMs), [25, 30]);
});

test("v1 PSD recovery accepts v2 billing and preserves the original period rates", async () => {
  const f = setup();
  const brl = { currency: "BRL", centsPerHour: 6000 };
  const usd = { currency: "USD", centsPerHour: 2500 };
  const store = await f.open();
  f.work.setBilling(true, brl);
  const current = f.work.beginSession(f.a.id, f.stage.id);
  f.work.setArtistRate(f.a.id, usd);
  assert.deepEqual(current.checkpoint(100).rate, brl);
  current.complete(200);
  f.record(300);
  f.work.setBilling(false);
  f.record(400);
  const next = f.work.snapshot();
  assert.equal(next.schemaVersion, 2);
  assert.equal(next.billing.enabled, false);
  assert.deepEqual(next.sessions.map((s) => s.rate), [undefined, brl, usd, undefined]);
  await store.checkpoint(next);
  Object.assign(f.state, { text: JSON.stringify(f.first), saved: true });
  const journal = await f.open();
  const restored = createWorkLog({ documentId: f.first.documentId, profiles: f.profiles,
    newId: f.newId, storedText: journal.acceptRecovery() });
  assert.deepEqual(restored.snapshot(), next);
  await journal.checkpoint(restored.snapshot());
  f.state.saved = true;
  assert.equal(await journal.confirmSaved(), true);
  assert.deepEqual(decodeWorkLog(f.state.text), next);
  assert.equal(f.cache.size, 0);
});

test("billing rejects unknown currencies, fields and duplicate or unknown artist rates", () => {
  const f = setup();
  f.work.setBilling(true, { currency: "BRL", centsPerHour: 100 });
  f.work.setArtistRate(f.a.id, { currency: "USD", centsPerHour: 0 });
  f.record(100);
  for (const mutate of [
    (log) => { log.sessions[1].rate.currency = "EUR"; },
    (log) => { log.billing.defaultRate.centsPerHour = 2.5; },
    (log) => { log.billing.artistRates[0].artistId = "unknown"; },
    (log) => { log.billing.artistRates.push(log.billing.artistRates[0]); },
    (log) => { log.billing.defaultRate.extra = true; }
  ]) {
    const data = f.work.snapshot();
    mutate(data);
    assert.throws(() => decodeWorkLog(JSON.stringify(data)));
  }
});

test("saved baseline plus recovery survives discard, retry and reopen once", async () => {
  const f = setup();
  const journal = await f.open();
  f.record(75);
  const next = f.work.snapshot();
  assert.equal(await journal.checkpoint(next), "pending-save");
  assert.equal(f.cache.size, 1);
  f.state.text = JSON.stringify(f.first);
  f.state.saved = true;
  const restored = await f.open();
  assert.equal(restored.status, "recovery-available");
  await assert.rejects(restored.checkpoint(f.first), /Review/);
  assert.deepEqual(JSON.parse(restored.acceptRecovery()), next);
  await Promise.all([restored.checkpoint(next), restored.checkpoint(next)]);
  assert.equal(JSON.parse(f.state.text).sessions.length, 2);
  f.state.saved = true;
  assert.equal(await restored.checkpoint(next), "saved");
  assert.equal(f.cache.size, 0);
  assert.equal((await f.open()).recoveryText, null);
});

test("changed, stripped, malformed and unsupported PSD data cannot revive a stale cache", async () => {
  const f = setup();
  const journal = await f.open();
  f.record(75);
  await journal.checkpoint(f.work.snapshot());
  for (const text of [null, "{", '{"schemaVersion":8}', JSON.stringify({ ...f.first, sessions: [] })]) {
    f.state.text = text;
    await assert.rejects(f.open());
    await assert.rejects(journal.checkpoint(f.work.snapshot()));
    assert.equal(f.state.text, text);
  }
});

test("cache failure prevents embedding and failed XMP can be retried from the cache", async () => {
  const f = setup();
  const journal = await f.open();
  f.record(75);
  const next = f.work.snapshot();
  const write = f.options.cache.setItem;
  f.options.cache.setItem = () => { throw new Error("Cache full."); };
  await assert.rejects(journal.checkpoint(next), /Cache full/);
  assert.equal(f.state.text, JSON.stringify(f.first));
  f.options.cache.setItem = write;
  f.state.reject = true;
  await assert.rejects(journal.checkpoint(next), /Write failed/);
  assert.equal((await f.open()).status, "recovery-available");
  f.state.reject = false;
  assert.equal(await journal.checkpoint(next), "pending-save");
});

test("corrupt cache stays untouched and conflicting writers cannot displace a recovery", async () => {
  const f = setup();
  const journal = await f.open();
  f.cache.set("pstt.recovery.v1.fixture-doc", "broken");
  await assert.rejects(f.open());
  await assert.rejects(journal.checkpoint(f.first), /another writer/);
  assert.deepEqual([...f.cache.values()], ["broken"]);
});

test("discarding a recovery leaves the embedded baseline intact", async () => {
  const f = setup();
  const journal = await f.open();
  f.record(100);
  await journal.checkpoint(f.work.snapshot());
  Object.assign(f.state, { text: JSON.stringify(f.first), saved: true });
  (await f.open()).discardRecovery();
  assert.equal(f.cache.size, 0);
  assert.deepEqual(JSON.parse(f.state.text), f.first);
});

test("active checkpoints freeze elapsed time at the last sample and share the final session ID", async () => {
  const f = setup();
  let now = 0;
  const tracker = createSessionTracker(createTimer(() => now));
  await tracker.start({ workLog: f.work, hostDocumentId: 1, artistId: f.a.id, stageId: f.stage.id });
  now = 50;
  const sampled = tracker.checkpoint(f.work);
  assert.equal(sampled.sessions[1].elapsedMs, 50);
  assert.equal(f.work.snapshot().sessions.length, 1);
  tracker.pause();
  now = 150;
  assert.deepEqual(tracker.checkpoint(f.work), sampled);
  tracker.resume();
  now = 175;
  tracker.stop();
  const final = tracker.checkpoint(f.work);
  assert.equal(final.sessions.length, 2);
  assert.deepEqual(final.sessions[1], { ...sampled.sessions[1], elapsedMs: 75 });
});

test("restoring an unnamed document artist does not re-embed the local profile name", () => {
  const f = setup();
  f.first.artists[0].displayName = null;
  const restored = createWorkLog({ documentId: f.first.documentId, profiles: f.profiles, newId: f.newId,
    storedText: JSON.stringify(f.first) });
  assert.equal(restored.snapshot().artists[0].displayName, null);
  assert.equal(f.profiles.get(f.a.id).displayName, "Artist");
  f.profiles.rename(f.a.id, null);
  const unnamed = createWorkLog({ documentId: f.first.documentId, profiles: f.profiles, newId: f.newId,
    storedText: JSON.stringify(f.first) });
  f.profiles.rename(f.a.id, "Local name");
  assert.equal(unnamed.snapshot().artists[0].displayName, null);
});

test("a readback failure after writing can be retried with a newer checkpoint", async () => {
  const f = setup();
  const journal = await f.open();
  f.record(40);
  const read = f.options.host.read;
  let calls = 0;
  f.options.host.read = () => {
    if (++calls === 2) throw new Error("Host unavailable.");
    return read();
  };
  await assert.rejects(journal.checkpoint(f.work.snapshot()), /unavailable/);
  f.record(60);
  assert.equal(await journal.checkpoint(f.work.snapshot()), "pending-save");
  assert.deepEqual(JSON.parse(f.state.text), f.work.snapshot());
});

test("checking a Photoshop save never rewrites divergent metadata or retires pending recovery", async () => {
  const f = setup();
  const store = await f.open();
  f.record(70);
  await store.checkpoint(f.work.snapshot());
  assert.equal(await store.confirmSaved(), false);
  const expected = f.state.text;
  f.state.text = null;
  f.state.saved = true;
  assert.equal(await store.confirmSaved(), false);
  assert.equal(f.state.text, null);
  assert.equal(f.cache.size, 1);
  f.state.text = expected;
  assert.equal(await store.confirmSaved(), true);
  assert.equal(f.cache.size, 0);
});
