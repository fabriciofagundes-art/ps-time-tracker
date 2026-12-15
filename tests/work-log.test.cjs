const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createTimer } = require("../plugin/core/timer.js");
const { createArtistProfiles, createWorkLog } = require("../plugin/core/work-log.js");
const { createSessionTracker } = require("../plugin/core/session-tracker.js");

function setup() {
  let id = 0;
  let ms = 0;
  const newId = () => "synthetic-" + (++id);
  const profiles = createArtistProfiles(newId);
  const a = profiles.create("Artist A");
  const b = profiles.create();
  const workLog = createWorkLog({ documentId: "document-a", newId, profiles });
  workLog.addArtist(a.id);
  const draft = workLog.addStage("Draft");
  const color = workLog.addStage("Color", { mode: "document" });
  const timer = createTimer(() => ms);
  const tracker = createSessionTracker(timer);
  const start = (artistId, stageId, hostDocumentId = 4, log = workLog) =>
    tracker.start({ workLog: log, hostDocumentId, artistId, stageId });
  return { profiles, a, b, workLog, draft, color, timer, tracker, start, newId, at(value) { ms = value; } };
}

test("artists share stable IDs across documents, including when renamed or unnamed", () => {
  const f = setup();
  const other = createWorkLog({ documentId: "document-b", newId: f.newId, profiles: f.profiles });
  other.addArtist(f.a.id);
  f.workLog.addArtist(f.b.id);
  f.profiles.rename(f.a.id, "Renamed");
  assert.deepEqual(other.snapshot().artists, [{ id: f.a.id, displayName: "Renamed" }]);
  assert.deepEqual(f.workLog.snapshot().artists, [...other.snapshot().artists, { id: f.b.id, displayName: null }]);
});

test("stage order, labels and policy are editable and snapshots are detached", () => {
  const f = setup();
  f.workLog.moveStage(f.color.id, 0);
  f.workLog.renameStage(f.color.id, "Paint");
  f.workLog.updateStagePolicy(f.draft.id, { mode: "photoshop", idleAfterSeconds: 5 });
  const snapshot = f.workLog.snapshot();
  assert.deepEqual(snapshot.stages.map(({ id }) => id), [f.color.id, f.draft.id]);
  assert.equal(snapshot.stages[0].name, "Paint");
  assert.equal(snapshot.stages[1].policy.idleAfterSeconds, 5);
  snapshot.stages[1].policy.mode = "free";
  assert.equal(f.workLog.snapshot().stages[1].policy.mode, "photoshop");
  f.workLog.removeStage(f.draft.id);
  assert.equal(f.workLog.snapshot().stages.length, 1);
  assert.throws(() => f.workLog.updateStagePolicy(f.color.id, { mode: "invalid" }), /policy/);
});

test("session reservation safely protects its stage and archived stages retain their history", () => {
  const f = setup();
  const pending = f.workLog.beginSession(f.a.id, f.draft.id);
  assert.throws(() => f.workLog.removeStage(f.draft.id), /in use/);
  assert.throws(() => f.workLog.setStageArchived(f.draft.id, true), /timer/);
  assert.throws(() => pending.complete(-1), /duration/);
  const entry = pending.complete(30);
  assert.equal(pending.complete(30), null);
  f.workLog.renameStage(f.draft.id, "New name");
  f.workLog.setStageArchived(f.draft.id, true);
  assert.throws(() => f.workLog.removeStage(f.draft.id), /in use/);
  assert.throws(() => f.workLog.beginSession(f.a.id, f.draft.id), /archived/);
  assert.deepEqual(f.workLog.snapshot().sessions, [entry]);
  f.workLog.setStageArchived(f.draft.id, false);
  assert.equal(f.workLog.beginSession(f.a.id, f.draft.id).complete(0), null);
  assert.deepEqual(f.workLog.snapshot().sessions, [entry]);
});

test("stopping and switching artists and stages preserves elapsed time and attribution", async () => {
  const f = setup();
  f.workLog.addArtist(f.b.id);
  f.timer.updateContext({ activeDocumentId: 4, foreground: true });
  await f.start(f.a.id, f.draft.id);
  f.at(100);
  f.tracker.pause();
  f.at(400);
  f.tracker.resume();
  f.at(500);
  f.tracker.stop();
  await f.start(f.b.id, f.color.id);
  f.at(550);
  f.timer.updateContext({ activeDocumentId: 12 });
  f.at(900);
  f.timer.updateContext({ activeDocumentId: 4 });
  f.at(950);
  f.timer.documentClosed(4);
  f.tracker.snapshot();
  f.tracker.stop();
  const entries = f.workLog.snapshot().sessions;
  assert.equal(new Set(entries.map(({ id }) => id)).size, 2);
  assert.deepEqual(entries.map(({ artistId, stageId, elapsedMs }) => [artistId, stageId, elapsedMs]), [
    [f.a.id, f.draft.id, 200],
    [f.b.id, f.color.id, 100]
  ]);
});

test("rejected starts release the reservation and a tracker rejects overlap across documents", async () => {
  const f = setup();
  await assert.rejects(f.start(f.b.id, f.draft.id), /not assigned/);
  await assert.rejects(f.start(f.a.id, f.draft.id, 0), /document ID/);
  const other = createWorkLog({ documentId: "document-b", profiles: f.profiles, newId: f.newId });
  other.addArtist(f.a.id);
  const stage = other.addStage("Draft");
  const starting = f.start(f.a.id, f.draft.id);
  assert.throws(() => f.tracker.stop(), /starting/);
  await assert.rejects(f.start(f.a.id, stage.id, 9, other), /starting/);
  await starting;
  await assert.rejects(f.start(f.a.id, stage.id, 9, other), /current session/);
  f.at(20);
  f.tracker.stop();
  await f.start(f.a.id, stage.id, 9, other);
  f.at(45);
  f.tracker.stop();
  assert.equal(f.workLog.snapshot().sessions[0].elapsedMs, 20);
  assert.equal(other.snapshot().sessions[0].elapsedMs, 25);
});

test("disconnect records an active session at most once, including after observer cleanup fails", async () => {
  const f = setup();
  f.timer.disconnect = async () => {
    f.timer.stop("host-unloaded");
    throw new Error("Observer cleanup failed.");
  };
  await f.start(f.a.id, f.draft.id);
  f.at(25);
  await assert.rejects(f.tracker.disconnect(), /Observer cleanup/);
  await assert.rejects(f.tracker.disconnect(), /Observer cleanup/);
  f.tracker.snapshot();
  assert.equal(f.workLog.snapshot().sessions.length, 1);
  assert.equal(f.workLog.snapshot().sessions[0].elapsedMs, 25);
});

test("a duplicate ID cannot replace an artist or a stage", () => {
  const profiles = createArtistProfiles(() => "duplicate");
  profiles.create("First");
  assert.throws(() => profiles.create("Second"), /duplicate/);
  const log = createWorkLog({ documentId: "document", profiles, newId: () => "duplicate" });
  log.addStage("Draft");
  assert.throws(() => log.addStage("Color"), /duplicate/);
  assert.equal(log.snapshot().stages[0].name, "Draft");
});

test("dated sessions survive checkpoint, stop, reopen and manual inclusion",async()=>{
  const {decodeWorkLog}=require("../plugin/core/work-log-schema.js");
  const f=setup();
  f.workLog.beginSession(f.a.id,f.draft.id).complete(500);
  const old=f.workLog.snapshot();
  assert.equal(old.schemaVersion,1);
  assert.equal(old.sessions[0].date,undefined);
  await f.tracker.start({workLog:f.workLog,hostDocumentId:4,artistId:f.a.id,stageId:f.draft.id,date:"2026-12-14"});
  f.at(1000);
  const checkpoint=f.tracker.checkpoint(f.workLog);
  assert.equal(checkpoint.schemaVersion,5);
  assert.equal(checkpoint.sessions[1].date,"2026-12-14");
  assert.deepEqual(decodeWorkLog(JSON.stringify(checkpoint)),checkpoint);
  assert.equal(f.workLog.snapshot().sessions.length,1);
  f.at(1500);
  f.tracker.stop();
  f.workLog.addManualTime(f.a.id,f.draft.id,60000,"Inclusão manual","2026-12-15");
  const saved=f.workLog.snapshot();
  assert.deepEqual(saved.sessions[0],old.sessions[0]);
  assert.equal(saved.sessions[1].elapsedMs,1500);
  assert.equal(saved.sessions[1].date,"2026-12-14");
  assert.equal(saved.corrections[0].date,"2026-12-15");
  const reopened=createWorkLog({documentId:saved.documentId,profiles:f.profiles,newId:f.newId,storedText:JSON.stringify(saved)});
  assert.deepEqual(reopened.snapshot(),saved);
  f.workLog.setProjectBudget(true,12000,50000);
  assert.deepEqual(decodeWorkLog(JSON.stringify(f.workLog.snapshot())).projectBudget,{enabled:true,hourlyCents:12000,budgetCents:50000});
  assert.throws(()=>f.workLog.beginSession(f.a.id,f.draft.id,"2026-02-29"),/record date/);
  assert.throws(()=>f.workLog.addManualTime(f.a.id,f.draft.id,1,"test","2026-13-01"),/record date/);
  const invalid=JSON.parse(JSON.stringify(saved));invalid.sessions[1].date="2026-04-31";
  assert.throws(()=>decodeWorkLog(JSON.stringify(invalid)),/record date/);
  invalid.sessions[1].date="2024-02-29";
  assert.equal(decodeWorkLog(JSON.stringify(invalid)).sessions[1].date,"2024-02-29");
  invalid.schemaVersion=4;
  assert.throws(()=>decodeWorkLog(JSON.stringify(invalid)),/fields/);
});
