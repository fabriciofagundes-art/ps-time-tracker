const { readTrackingPolicy } = require("./timer.js");
const { decodeWorkLog, validateRecordDate } = require("./work-log-schema.js");
const { isAmount } = require("./billing.js");
const { validateCorrection } = require("./time-corrections.js");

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
  const corrections = [];
  let legacyBilling;
  let projectBudget;
  let pending = null;
  if (storedText !== undefined) {
    const data = decodeWorkLog(storedText);
    if (data.documentId !== documentId) throw new Error("Stored document identity differs.");
    legacyBilling = data.billing;
    projectBudget = data.projectBudget;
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
    for (const correction of data.corrections ?? []) {
      usedIds.add(correction.id);
      corrections.push(correction);
    }
  }

  function stageIndex(id) {
    const index = stages.findIndex((stage) => stage.id === id);
    if (index === -1) throw new Error("Unknown stage.");
    return index;
  }

  function snapshot() {
    return {
      schemaVersion: sessions.some(record => record.date) || corrections.some(record => record.date)
        ? 5 : corrections.length ? 4 : projectBudget ? 3 : legacyBilling ? 2 : 1,
      documentId,
      artists: Array.from(artistIds, (id) => ({ ...(embeddedArtists.get(id) ?? profiles.get(id)) })),
      stages: stages.map((stage) => ({ ...stage, policy: { ...stage.policy } })),
      sessions: sessions.map((session) => session.rate ? { ...session, rate: { ...session.rate } } : { ...session }),
      ...(legacyBilling && { billing: {
        ...legacyBilling,
        defaultRate: legacyBilling.defaultRate && { ...legacyBilling.defaultRate },
        artistRates: legacyBilling.artistRates.map(({ artistId, rate }) => ({ artistId, rate: { ...rate } }))
      } }),
      ...(projectBudget && { projectBudget: { ...projectBudget } }),
      ...(corrections.length > 0 && { corrections: corrections.map((item) => ({ ...item })) })
    };
  }

  return {
    addArtist(id) {
      profiles.get(id);
      artistIds.add(id);
    },
    setProjectBudget(enabled, hourlyCents = null, budgetCents = null) {
      if (typeof enabled !== "boolean" || ![hourlyCents, budgetCents].every((value) => value === null || isAmount(value))) {
        throw new TypeError("Invalid project budget.");
      }
      if (enabled) projectBudget = { enabled, hourlyCents, budgetCents };
      else if (projectBudget) projectBudget = { ...projectBudget, enabled };
      else if (legacyBilling?.enabled) projectBudget = { enabled, hourlyCents, budgetCents };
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
      if (pending?.stageId === id || sessions.some((session) => session.stageId === id)
          || corrections.some((correction) => correction.stageId === id)) {
        throw new Error("This stage is in use. Stop its timer and archive it to preserve its history.");
      }
      stages.splice(index, 1);
    },
    addManualTime(artistId, stageId, elapsedMs, reason = "Inclusão manual", date) {
      if (pending) throw new Error("Encerre a sessão antes de incluir horas.");
      if (!artistIds.has(artistId)) throw new Error("Escolha um artista deste documento.");
      stageIndex(stageId);
      if (!Number.isSafeInteger(elapsedMs) || elapsedMs <= 0) {
        throw new Error("Use uma duração positiva para incluir horas.");
      }
      validateCorrection(elapsedMs, reason);
      if (date !== undefined) validateRecordDate(date);
      corrections.push({ id: allocateId(newId, usedIds), artistId, stageId, deltaMs: elapsedMs, reason,
        ...(date !== undefined && { date }) });
    },
    beginSession(artistId, stageId, date) {
      if (pending) throw new Error("This document already has a session in progress.");
      if (!artistIds.has(artistId)) throw new Error("This artist is not assigned to the document.");
      const stage = stages[stageIndex(stageId)];
      if (stage.archived) throw new Error("Restore the archived stage before tracking it.");
      if (date !== undefined) validateRecordDate(date);
      const entry = { id: allocateId(newId, usedIds), artistId, stageId, ...(date !== undefined && { date }) };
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
