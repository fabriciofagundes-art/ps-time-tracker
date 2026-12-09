function samePath(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string") return false;
  const normalize = (value) => value.replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
  return normalize(actual) === normalize(expected);
}

function assertEmpty(app) {
  if (app.documents.length !== 0) throw new Error("The test requires zero open documents.");
}

function createDocumentGuard(app) {
  const owned = new Map();

  function assertSession() {
    for (let i = 0; i < app.documents.length; i += 1) {
      const current = app.documents[i];
      if (!owned.has(current.id)) throw new Error("An unknown document is open. Stopping test mutations.");
    }
  }

  function track(doc, fixture, onDisk) {
    if (!Number.isSafeInteger(doc?.id) || doc.id <= 0 || owned.has(doc.id)) {
      throw new Error("The fixture must have a distinct Photoshop document ID.");
    }
    owned.set(doc.id, { doc, fixture, onDisk });
    assertSession();
    return requireOwned(doc.id);
  }

  function requireOwned(id) {
    assertSession();
    const record = owned.get(id);
    if (!record) throw new Error("The target was not created or opened by this run.");
    const { doc, fixture, onDisk } = record;
    const validReference = Array.from(app.documents).some((current) => current.id === id);
    if (!validReference || doc.id !== id || doc.cloudDocument
        || (onDisk ? !samePath(doc.path, fixture.path) : doc.name !== fixture.title)) {
      throw new Error("The Photoshop fixture no longer matches its recorded identity.");
    }
    return doc;
  }

  function markSaved(id) {
    const record = owned.get(id);
    if (!record) throw new Error("Cannot validate an unowned fixture path.");
    record.onDisk = true;
    requireOwned(id);
  }

  return { assertSession, track, requireOwned, markSaved, forget(id) { owned.delete(id); } };
}

module.exports = { assertEmpty, createDocumentGuard, samePath };
