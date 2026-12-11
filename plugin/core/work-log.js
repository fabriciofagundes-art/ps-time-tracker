const { readTrackingPolicy } = require("./timer.js");
const { decodeWorkLog } = require("./work-log-schema.js");
const { readRate } = require("./billing.js");

function durableId() { return window.crypto.randomUUID(); }

function requiredId(id) {
  if (typeof id !== "string" || id.trim() !== id || !id) throw new TypeError("Expected a stable ID.");
  return id;
}

function label(value) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Expected a nonempty label.");
  return value.trim();
}

function allocateId(newId, used) {
  const id = requiredId(newId());
  if (used.has(id)) throw new Error("The ID generator returned a duplicate ID.");
  used.add(id);
  return id;
}

function createArtistProfiles(newId = durableId) {
  const profiles = new Map();
  const ids = new Set();

  function get(id) {
    const profile = profiles.get(id);
    if (!profile) throw new Error("Unknown artist.");
    return profile;
  }

  return {
    create(displayName = null) {
      const name = displayName === null ? null : label(displayName);
      const id = allocateId(newId, ids);
      const profile = Object.freeze({ id, displayName: name });
      profiles.set(id, profile);
      return profile;
    },
    importArtist({ id, displayName }) {
      requiredId(id);
      if (!profiles.has(id)) {
        const name = displayName === null ? null : label(displayName);
        profiles.set(id, Object.freeze({ id, displayName: name }));
        ids.add(id);
      }
    },
    rename(id, displayName) {
      const profile = Object.freeze({ ...get(id), displayName: displayName === null ? null : label(displayName) });
      profiles.set(id, profile);
      return profile;
    },
    get
  };
}

function createWorkLog({ newId = durableId, documentId = newId(), profiles, storedText }) {
  requiredId(documentId);
  const artistIds = new Set();
  const embeddedArtists = new Map();
  const usedIds = new Set();
  const stages = [];
  const sessions = [];
  let billing = null;
  const artistRates = new Map();
  let pending = null;
  if (storedText !== undefined) {
    const data = decodeWorkLog(storedText);
    if (data.documentId !== documentId) throw new Error("Stored document identity differs.");
    if (data.billing) {
      billing = { enabled: data.billing.enabled, defaultRate: data.billing.defaultRate };
      for (const { artistId, rate } of data.billing.artistRates) artistRates.set(artistId, rate);
    }
    for (const artist of data.artists) {
      profiles.importArtist(artist);
      // A local profile must not reintroduce a name removed from a portable document.
      if (artist.displayName === null || profiles.get(artist.id).displayName !== artist.displayName) {
        embeddedArtists.set(artist.id, artist);
      }
      artistIds.add(artist.id);
    }
    for (const stage of data.stages) {
      usedIds.add(stage.id);
      stages.push(Object.freeze({ ...stage, policy: Object.freeze(stage.policy) }));
    }
    for (const session of data.sessions) {
      usedIds.add(session.id);
      sessions.push(session);
    }
  }

  function stageIndex(id) {
    const index = stages.findIndex((stage) => stage.id === id);
    if (index === -1) throw new Error("Unknown stage.");
    return index;
  }

  function snapshot() {
    return {
      schemaVersion: billing ? 2 : 1,
      documentId,
      artists: Array.from(artistIds, (id) => ({ ...(embeddedArtists.get(id) ?? profiles.get(id)) })),
      stages: stages.map((stage) => ({ ...stage, policy: { ...stage.policy } })),
      sessions: sessions.map((session) => session.rate ? { ...session, rate: { ...session.rate } } : { ...session }),
      ...(billing && { billing: {
        enabled: billing.enabled,
        defaultRate: billing.defaultRate && { ...billing.defaultRate },
        artistRates: Array.from(artistRates, ([artistId, rate]) => ({ artistId, rate: { ...rate } }))
      } })
    };
  }

  return {
    addArtist(id) {
      profiles.get(id);
      artistIds.add(id);
    },
    setBilling(enabled, defaultRate = null) {
      if (typeof enabled !== "boolean") throw new TypeError("Invalid billing setting.");
      if (enabled) billing = { enabled, defaultRate: defaultRate === null ? null : readRate(defaultRate) };
      else if (billing) billing = { ...billing, enabled };
    },
    setArtistRate(artistId, rate) {
      if (!billing?.enabled || !artistIds.has(artistId)) throw new Error("Expected a billed artist in this document.");
      if (rate === null) artistRates.delete(artistId);
      else artistRates.set(artistId, readRate(rate));
    },
    addStage(name, policy = { mode: "free" }) {
      const title = label(name);
      const trackingPolicy = Object.freeze(readTrackingPolicy(policy));
      const stage = Object.freeze({ id: allocateId(newId, usedIds), name: title, policy: trackingPolicy, archived: false });
      stages.push(stage);
      return stage;
    },
    renameStage(id, name) {
      const index = stageIndex(id);
      stages[index] = Object.freeze({ ...stages[index], name: label(name) });
    },
    updateStagePolicy(id, policy) {
      const index = stageIndex(id);
      stages[index] = Object.freeze({ ...stages[index], policy: Object.freeze(readTrackingPolicy(policy)) });
    },
    moveStage(id, toIndex) {
      const index = stageIndex(id);
      if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= stages.length) {
        throw new RangeError("Stage position is outside this document's stage list.");
      }
      const [stage] = stages.splice(index, 1);
      stages.splice(toIndex, 0, stage);
    },
    setStageArchived(id, archived) {
      const index = stageIndex(id);
      if (typeof archived !== "boolean") throw new TypeError("Expected an archive status.");
      if (archived && pending?.stageId === id) throw new Error("Stop the stage's timer before archiving it.");
      stages[index] = Object.freeze({ ...stages[index], archived });
    },
    removeStage(id) {
      const index = stageIndex(id);
      if (pending?.stageId === id || sessions.some((session) => session.stageId === id)) {
        throw new Error("This stage is in use. Stop its timer and archive it to preserve its history.");
      }
      stages.splice(index, 1);
    },
    beginSession(artistId, stageId) {
      if (pending) throw new Error("This document already has a session in progress.");
      if (!artistIds.has(artistId)) throw new Error("This artist is not assigned to the document.");
      const stage = stages[stageIndex(stageId)];
      if (stage.archived) throw new Error("Restore the archived stage before tracking it.");
      const entry = { id: allocateId(newId, usedIds), artistId, stageId };
      const rate = billing?.enabled ? artistRates.get(artistId) ?? billing.defaultRate : null;
      if (rate) entry.rate = Object.freeze({ ...rate });
      pending = entry;

      return {
        policy: stage.policy,
        checkpoint(elapsedMs) {
          if (pending !== entry || elapsedMs === 0) return null;
          if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) throw new TypeError("Invalid session duration.");
          return { ...entry, elapsedMs };
        },
        complete(elapsedMs) {
          if (pending !== entry) return null;
          if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) throw new TypeError("Invalid session duration.");
          const session = elapsedMs === 0 ? null : { ...entry, elapsedMs };
          if (session) sessions.push(session);
          pending = null;
          return session ? { ...session } : null;
        },
        cancel() { if (pending === entry) pending = null; }
      };
    },
    snapshot
  };
}

module.exports = { createArtistProfiles, createWorkLog, durableId };
