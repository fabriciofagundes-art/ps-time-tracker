const { readTrackingPolicy } = require("./timer.js");
const { readRate } = require("./billing.js");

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

function decodeWorkLog(text) {
  if (typeof text !== "string" || text.length > MAX_TEXT) throw new Error("Invalid work-log size.");
  const data = JSON.parse(text);
  if (data?.schemaVersion !== 1 && data?.schemaVersion !== 2) throw new Error("Unsupported work-log schema.");
  const financial = data.schemaVersion === 2;
  const logFields = ["schemaVersion", "documentId", "artists", "stages", "sessions"];
  fields(data, financial ? [...logFields, "billing"] : logFields);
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
    readRate(rate);
  }
  if (financial) {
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
    const rated = financial && Object.prototype.hasOwnProperty.call(session ?? {}, "rate");
    fields(session, rated ? [...sessionFields, "rate"] : sessionFields);
    if (rated) validateRate(session.rate);
    unique(recordIds, session.id);
    if (!artists.has(session.artistId) || !stages.has(session.stageId)
        || !Number.isSafeInteger(session.elapsedMs) || session.elapsedMs <= 0) throw new Error("Invalid work-log session.");
  }
  return data;
}

module.exports = { decodeWorkLog, MAX_TEXT };
