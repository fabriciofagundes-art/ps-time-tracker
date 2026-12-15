const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createArtistProfiles, createWorkLog } = require("../plugin/core/work-log.js");
const { decodeWorkLog } = require("../plugin/core/work-log-schema.js");
const { openWorkLogStore } = require("../plugin/storage/work-log-store.js");
const { createSessionTracker } = require("../plugin/core/session-tracker.js");
const { createTimer } = require("../plugin/core/timer.js");
const { parseCorrectionDuration, recordedTime } = require("../plugin/core/time-corrections.js");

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

test("manual hours keep sessions intact and recover once after a discarded save", async () => {
  const f = setup();
  const store = await f.open();
  f.work.addManualTime(f.a.id, f.stage.id, parseCorrectionDuration("00:15:00"), "Offline sketch");
  const next = f.work.snapshot();
  assert.equal(next.schemaVersion, 4);
  assert.deepEqual(next.sessions, f.first.sessions);
  assert.equal(recordedTime(next), 900025n);
  await store.checkpoint(next);
  Object.assign(f.state, { text: JSON.stringify(f.first), saved: true });
  const recovered = await f.open();
  assert.deepEqual(decodeWorkLog(recovered.acceptRecovery()), next);
  await recovered.checkpoint(next);
  f.state.saved = true;
  assert.equal(await recovered.confirmSaved(), true);
  assert.equal((await f.open()).recoveryText, null);
  assert.deepEqual(decodeWorkLog(f.state.text), next);
});

test("manual additions reject negative input and preserve valid historical subtractions", () => {
  const f = setup();
  const other = f.work.addStage("Ink");
  for (const input of ["00:00:00", "00:60:00", "1:0", "-1:20:00", "9007199254740991:00:00"]) {
    assert.throws(() => parseCorrectionDuration(input), /formato/);
  }
  assert.equal(parseCorrectionDuration("25:00:00,375"), 90000375);
  assert.equal(parseCorrectionDuration("1:00"), 3600000);
  assert.throws(() => f.work.addManualTime(f.a.id, other.id, -1, "Wrong stage"), /positiva/);
  assert.throws(() => f.work.addManualTime(f.a.id, other.id, 1, ""), /motivo/);
  f.work.addManualTime(f.a.id, other.id, 10, "Manual addition");
  assert.throws(() => f.work.removeStage(other.id), /in use/);
  const legacy = f.work.snapshot();
  legacy.corrections.push({ id: "legacy-subtraction", artistId: f.a.id, stageId: other.id, deltaMs: -10, reason: "Earlier subtraction" });
  const restored = createWorkLog({ documentId: legacy.documentId, profiles: f.profiles,
    newId: f.newId, storedText: JSON.stringify(legacy) });
  assert.equal(recordedTime(restored.snapshot()), 25n);
  restored.addManualTime(f.a.id, other.id, 2, "Additional time");
  assert.equal(recordedTime(restored.snapshot()), 27n);
  assert.deepEqual(restored.snapshot().corrections.slice(0, 2), legacy.corrections);
  legacy.corrections[1].deltaMs = -11;
  assert.throws(() => decodeWorkLog(JSON.stringify(legacy)), /excede/);
  legacy.corrections[1].deltaMs = -10;
  legacy.corrections[1].id = legacy.sessions[0].id;
  assert.throws(() => decodeWorkLog(JSON.stringify(legacy)), /Duplicate/);
});

test("v2 PSD recovery accepts a project budget while preserving the legacy rates and elapsed time", async () => {
  const f = setup();
  const brl = { currency: "BRL", centsPerHour: 6000 };
  const usd = { currency: "USD", centsPerHour: 2500 };
  const legacy = { ...f.first, schemaVersion: 2,
    billing: { enabled: true, defaultRate: brl, artistRates: [{ artistId: f.a.id, rate: usd }] },
    sessions: f.first.sessions.map((session) => ({ ...session, rate: usd })) };
  const legacyText = JSON.stringify(legacy);
  f.state.text = legacyText;
  const store = await f.open();
  const work = createWorkLog({ documentId: f.first.documentId, profiles: f.profiles,
    newId: f.newId, storedText: legacyText });
  assert.deepEqual(work.snapshot(), legacy);
  work.setProjectBudget(true, 8000, 100000);
  work.beginSession(f.a.id, f.stage.id).complete(300);
  const next = work.snapshot();
  assert.equal(next.schemaVersion, 3);
  assert.deepEqual(next.billing, legacy.billing);
  assert.deepEqual(next.projectBudget, { enabled: true, hourlyCents: 8000, budgetCents: 100000 });
  assert.deepEqual(next.sessions.map((s) => s.rate), [usd, undefined]);
  await store.checkpoint(next);
  Object.assign(f.state, { text: legacyText, saved: true });
  const journal = await f.open();
  const restored = createWorkLog({ documentId: f.first.documentId, profiles: f.profiles,
    newId: f.newId, storedText: journal.acceptRecovery() });
  assert.deepEqual(restored.snapshot(), next);
  await journal.checkpoint(restored.snapshot());
  f.state.saved = true;
  assert.equal(await journal.confirmSaved(), true);
  assert.deepEqual(decodeWorkLog(f.state.text), next);
  assert.equal(f.cache.size, 0);
  restored.setProjectBudget(false);
  assert.deepEqual(restored.snapshot().projectBudget, { ...next.projectBudget, enabled: false });
  assert.deepEqual(restored.snapshot().sessions, next.sessions);
});

test("billing rejects malformed legacy rates and malformed budgets", () => {
  const f = setup();
  const rate = { currency: "USD", centsPerHour: 5000 };
  const baseline = { ...f.first, schemaVersion: 3,
    billing: { enabled: true, defaultRate: rate, artistRates: [{ artistId: f.a.id, rate }] },
    projectBudget: { enabled: true, hourlyCents: 8000, budgetCents: 100000 },
    sessions: f.first.sessions.map((session) => ({ ...session, rate })) };
  for (const mutate of [
    (log) => { log.sessions[0].rate.currency = "EUR"; },
    (log) => { log.billing.defaultRate.centsPerHour = 2.5; },
    (log) => { log.billing.artistRates[0].artistId = "unknown"; },
    (log) => { log.billing.artistRates.push(log.billing.artistRates[0]); },
    (log) => { log.billing.defaultRate.extra = true; },
    (log) => { log.projectBudget.budgetCents = -10; },
    (log) => { log.projectBudget.hourlyCents = "80,00"; },
    (log) => { delete log.projectBudget.enabled; }
  ]) {
    const data = structuredClone(baseline);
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

test("dated checkpoint recovers over an undated saved baseline without duplicating time",async()=>{
  const f=setup();
  const store=await f.open();
  const timer=createTimer(()=>now);
  let now=0;
  const tracker=createSessionTracker(timer);
  await tracker.start({workLog:f.work,hostDocumentId:9,artistId:f.a.id,stageId:f.stage.id,date:"2026-12-14"});
  now=12345;
  const pending=tracker.checkpoint(f.work);
  assert.equal(pending.schemaVersion,5);
  assert.equal(pending.sessions[1].date,"2026-12-14");
  await store.checkpoint(pending);
  Object.assign(f.state,{text:JSON.stringify(f.first),saved:true});
  const recovered=await f.open();
  const restored=decodeWorkLog(recovered.acceptRecovery());
  assert.deepEqual(restored,pending);
  assert.equal(restored.sessions[0].date,undefined);
  assert.equal(recordedTime(restored),12370n);
  await recovered.checkpoint(restored);
  f.state.saved=true;
  assert.equal(await recovered.confirmSaved(),true);
  assert.equal((await f.open()).recoveryText,null);
});
