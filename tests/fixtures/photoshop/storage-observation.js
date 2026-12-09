const photoshop = require("photoshop");
const { xmp } = require("uxp");
const { createWorkLog, createArtistProfiles } = require("./core/work-log.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { createXmpAdapter } = require("./storage/xmp.js");
const { openWorkLogStore } = require("./storage/work-log-store.js");
const { decodeWorkLog } = require("./core/work-log-schema.js");
const { assertEmpty } = require("./safety.js");

const sentinel = "Synthetic storage control";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function check(condition, message) { if (!condition) throw new Error(message); }

function makeStorageObservation(lifecycle) {
  function target(id) {
    const state = lifecycle.fixtureSnapshot();
    check(state.safe && state.docs.length === 1 && state.docs[0].label === "a"
      && state.docs[0].id === id && state.active === "a", "Expected only the active synthetic fixture A.");
    return Array.from(photoshop.app.documents).find((doc) => doc.id === id);
  }
  function context() {
    const id = lifecycle.fixtureSnapshot().docs[0]?.id;
    target(id);
    return { id, host: createWorkLogXmp({ photoshop, xmp, documentId: id, requireDocument: target, synthetic: true }) };
  }
  function store(host, documentId) {
    return openWorkLogStore({ host, documentId, cache: window.localStorage });
  }
  async function save(id) {
    await photoshop.core.executeAsModal(() => target(id).save(), { commandName: "Save synthetic storage fixture" });
    check(target(id).saved, "Fixture save did not complete.");
  }
  async function close(id) {
    await photoshop.core.executeAsModal(() => target(id).closeWithoutSaving(), { commandName: "Close synthetic storage fixture" });
    assertEmpty(photoshop.app);
  }
  const packet = createXmpAdapter(photoshop.action, xmp);

  async function storageWrite() {
    const { id, host } = context();
    check(target(id).saved && (await host.read()).text === null, "Expected a fresh generated PSD.");
    await photoshop.core.executeAsModal(async () => {
      target(id);
      const meta = await packet.read(id);
      packet.seedUnrelated(meta, sentinel);
      target(id);
      await packet.write(id, meta);
    }, { commandName: "Seed synthetic XMP label" });
    const profiles = createArtistProfiles();
    const work = createWorkLog({ profiles });
    const artist = profiles.create("Synthetic artist");
    const stage = work.addStage("Draft");
    work.addArtist(artist.id);
    const journal = await store(host, work.snapshot().documentId);
    work.beginSession(artist.id, stage.id).complete(125);
    check(await journal.checkpoint(work.snapshot()) === "pending-save", "Expected pending metadata.");
    await save(id);
    check(await journal.checkpoint(work.snapshot()) === "saved", "Expected a saved baseline.");
    work.beginSession(artist.id, stage.id).complete(375);
    let failure;
    journal.startPeriodic(() => work.snapshot(), (error) => { failure = error; });
    try {
      for (let attempt = 0; attempt < 100 && !failure && journal.status === "saved"; attempt++) await wait(250);
      if (failure) throw failure;
    } finally { await journal.stopPeriodic(); }
    check(journal.status === "pending-save" && !target(id).saved, "Periodic checkpoint did not reach the open PSD.");
    await close(id); // Deliberately discard only this known fixture's last unsaved change.
    return { savedSessions: 1, checkpointSessions: 2, discardedUnsavedFixture: true };
  }

  async function storageRecover() {
    const { id, host } = context();
    const before = decodeWorkLog((await host.read()).text);
    check(before.sessions.length === 1, "Discarded fixture did not reopen at the saved baseline.");
    const journal = await store(host, before.documentId);
    check(journal.status === "recovery-available", "The pending recovery was not found.");
    const work = createWorkLog({ documentId: before.documentId, storedText: journal.acceptRecovery(), profiles: createArtistProfiles() });
    const data = work.snapshot();
    check(data.sessions.length === 2 && data.sessions[0].id === before.sessions[0].id
      && data.sessions[1].elapsedMs === 375, "Recovered sessions differ.");
    await journal.checkpoint(data);
    await journal.checkpoint(data);
    await save(id);
    check(await journal.checkpoint(data) === "saved", "Recovered history is still pending.");
    await close(id);
    return { recoveredSessions: 2 };
  }

  async function storageVerify() {
    const { id, host } = context();
    const data = decodeWorkLog((await host.read()).text);
    const journal = await store(host, data.documentId);
    const totalMs = data.sessions.reduce((sum, session) => sum + session.elapsedMs, 0);
    check(data.sessions.length === 2 && totalMs === 500 && journal.status === "saved" && journal.recoveryText === null,
      "Final fixture history or cache state differs.");
    target(id);
    check(packet.values(await packet.read(id)).unrelated === sentinel, "Unrelated XMP changed.");
    await close(id);
    return { totalMs, sessions: 2, unrelatedXmpPreserved: true, openDocuments: 0 };
  }
  return { storageWrite, storageRecover, storageVerify };
}

module.exports = { makeStorageObservation };
