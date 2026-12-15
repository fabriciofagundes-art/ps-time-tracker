const { readTrackingPolicy } = require("./timer.js");
const { isAmount, isLegacyRate } = require("./billing.js");
const { validateCorrection, validateCorrectedBalances } = require("./time-corrections.js");

// Limit both parser input and the serialized output accepted by this schema.
const MAX_TEXT = 1024 * 1024;

function fields(record, names) {
  if (!record || typeof record !== "object" || Array.isArray(record)
      || Object.keys(record).length !== names.length
      || !names.every((name) => Object.prototype.hasOwnProperty.call(record, name))) {
    throw new Error("Unrecognized work-log fields.");
  }
}

function string(value) {
  if (typeof value !== "string" || !value.length || value.trim() !== value) {
    throw new Error("Invalid work-log text or ID.");
  }
  return value;
}

// Retain only a local calendar date, not an exact clock timestamp.
function validateRecordDate(value) {
  const parts = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) throw new Error("Invalid work-log record date.");
  const [, y, m, d] = parts.map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > days[m - 1]) throw new Error("Invalid work-log record date.");
  return value;
}
function decodeWorkLog(text) {
  if (typeof text !== "string" || text.length > MAX_TEXT) throw new Error("Invalid work-log size.");
  const data = JSON.parse(text);
  if (![1, 2, 3, 4, 5].includes(data?.schemaVersion)) throw new Error("Unsupported work-log schema.");
  const dated = data.schemaVersion === 5;
  const owns = (key) => Object.prototype.hasOwnProperty.call(data, key);
  const corrected = data.schemaVersion === 4 || (dated && owns("corrections"));
  const projectBudget = data.schemaVersion === 3 || (data.schemaVersion >= 4 && owns("projectBudget"));
  const legacyBilling = data.schemaVersion === 2 || (data.schemaVersion >= 3 && owns("billing"));
  const logFields = ["schemaVersion", "documentId", "artists", "stages", "sessions"];
  if (legacyBilling) logFields.push("billing");
  if (projectBudget) logFields.push("projectBudget");
  if (corrected) logFields.push("corrections");
  fields(data, logFields);
  if (projectBudget) {
    const { projectBudget: budget } = data;
    fields(budget, ["enabled", "hourlyCents", "budgetCents"]);
    if (typeof budget.enabled !== "boolean"
        || ![budget.hourlyCents, budget.budgetCents].every((value) => value === null || isAmount(value))) {
      throw new Error("Invalid project budget.");
    }
  }
  string(data.documentId);
  const artists = new Set();
  const stages = new Set();
  const recordIds = new Set();
  function unique(set, id) {
    string(id);
    if (set.has(id)) throw new Error("Duplicate work-log ID.");
    set.add(id);
  }
  if (![data.artists, data.stages, data.sessions].every(Array.isArray)) throw new Error("Invalid work-log lists.");
  for (const artist of data.artists) {
    fields(artist, ["id", "displayName"]);
    unique(artists, artist.id);
    if (artist.displayName !== null) string(artist.displayName);
  }
  function validateRate(rate) {
    fields(rate, ["currency", "centsPerHour"]);
    if (!isLegacyRate(rate)) throw new Error("Invalid legacy hourly rate.");
  }
  if (legacyBilling) {
    const { billing } = data;
    fields(billing, ["enabled", "defaultRate", "artistRates"]);
    if (typeof billing.enabled !== "boolean" || !Array.isArray(billing.artistRates)) {
      throw new Error("Invalid document billing settings.");
    }
    if (billing.defaultRate !== null) validateRate(billing.defaultRate);
    const ratedArtists = new Set();
    for (const entry of billing.artistRates) {
      fields(entry, ["artistId", "rate"]);
      const { artistId, rate } = entry;
      if (!artists.has(artistId)) throw new Error("Unknown billed artist.");
      unique(ratedArtists, artistId);
      validateRate(rate);
    }
  }
  for (const stage of data.stages) {
    fields(stage, ["id", "name", "policy", "archived"]);
    unique(recordIds, stage.id);
    stages.add(stage.id);
    string(stage.name);
    if (typeof stage.archived !== "boolean") throw new Error("Invalid stage archive status.");
    fields(stage.policy, ["mode", "idleAfterSeconds", "autoResumeAfterIdle"]);
    readTrackingPolicy(stage.policy);
  }
  for (const session of data.sessions) {
    const sessionFields = ["id", "artistId", "stageId", "elapsedMs"];
    const rated = legacyBilling && Object.prototype.hasOwnProperty.call(session ?? {}, "rate");
    if (rated) sessionFields.push("rate");
    if (dated && Object.prototype.hasOwnProperty.call(session ?? {}, "date")) {
      sessionFields.push("date");
      validateRecordDate(session.date);
    }
    fields(session, sessionFields);
    if (rated) validateRate(session.rate);
    unique(recordIds, session.id);
    if (!artists.has(session.artistId) || !stages.has(session.stageId)
        || !Number.isSafeInteger(session.elapsedMs) || session.elapsedMs <= 0) throw new Error("Invalid work-log session.");
  }
  if (corrected) {
    if (!Array.isArray(data.corrections) || !data.corrections.length) throw new Error("Invalid time corrections.");
    for (const correction of data.corrections) {
      const correctionFields = ["id", "artistId", "stageId", "deltaMs", "reason"];
      if (dated && Object.prototype.hasOwnProperty.call(correction ?? {}, "date")) {
        correctionFields.push("date");
        validateRecordDate(correction.date);
      }
      fields(correction, correctionFields);
      unique(recordIds, correction.id);
      if (!artists.has(correction.artistId) || !stages.has(correction.stageId)) {
        throw new Error("Invalid time correction attribution.");
      }
      validateCorrection(correction.deltaMs, correction.reason);
    }
    validateCorrectedBalances(data.sessions, data.corrections);
  }
  return data;
}

module.exports = { decodeWorkLog, MAX_TEXT, validateRecordDate };
