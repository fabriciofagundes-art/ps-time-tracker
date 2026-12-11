const { decodeWorkLog, MAX_TEXT } = require("../core/work-log-schema.js");

const CHECKPOINT_MS = 15000;
const recoveryKey = (documentId) => "pstt.recovery.v1." + documentId;

function removeWorkLogRecovery(cache, documentId) {
  cache.removeItem(recoveryKey(documentId));
}

// host.read() reads the open document; host.replace() compares and edits it in one modal scope.
// saved is true only when Photoshop also reports that the document is clean.
async function openWorkLogStore({ documentId, host, cache }) {
  const key = recoveryKey(documentId);
  function validate(text) {
    if (decodeWorkLog(text).documentId !== documentId) throw new Error("Work-log document identity differs.");
  }
  const initial = await host.read();
  if (initial.text !== null) validate(initial.text);
  let expected = initial.text;
  let base = initial.text;
  let previous = cache.getItem(key) ?? null;
  let recoveryText = null;
  let awaitingReadback = null;
  let status = expected === null ? "empty" : initial.saved ? "saved" : "pending-save";
  let queue = Promise.resolve();
  let interval = null;
  let scheduled = false;

  function updateCache(next) {
    if ((cache.getItem(key) ?? null) !== previous) throw new Error("Recovery cache changed in another writer.");
    if (previous === next) return;
    if (next === null) cache.removeItem(key);
    else cache.setItem(key, next);
    previous = next;
  }
  if (previous !== null) {
    if (previous.length > MAX_TEXT * 12 + 128) throw new Error("Invalid recovery cache size.");
    const record = JSON.parse(previous);
    if (record?.version !== 1 || Object.keys(record).length !== 3) throw new Error("Unsupported recovery cache.");
    if (record.base !== null) validate(record.base);
    validate(record.pending);
    if (expected === null || (expected !== record.base && expected !== record.pending)) {
      throw new Error("Recovery conflicts with missing or changed embedded history.");
    }
    base = record.base;
    if (expected === record.pending) {
      if (initial.saved) { base = expected; updateCache(null); }
    } else {
      recoveryText = record.pending;
      status = "recovery-available";
    }
  }

  async function persist(text) {
    if (recoveryText !== null) throw new Error("Review the available recovery before tracking.");
    const current = await host.read();
    if (awaitingReadback !== null && current.text === awaitingReadback) expected = awaitingReadback;
    awaitingReadback = null;
    if (current.text !== expected && current.text !== text) throw new Error("Embedded history changed.");
    if (current.text === expected && current.saved) base = expected;
    if (current.text === text && current.saved) {
      updateCache(null);
      expected = base = text;
      status = "saved";
      return status;
    }
    const journal = JSON.stringify({ version: 1, base, pending: text });
    updateCache(journal);
    status = "cached";
    if (current.text !== text) {
      awaitingReadback = text;
      await host.replace(current.text, text);
      expected = text;
    }
    const after = await host.read();
    if (after.text !== text) throw new Error("Embedded history readback failed.");
    expected = text;
    awaitingReadback = null;
    status = "pending-save";
    if (after.saved) {
      updateCache(null);
      base = text;
      status = "saved";
    }
    return status;
  }

  function checkpoint(snapshot) {
    const text = JSON.stringify(snapshot);
    validate(text);
    const result = queue.then(() => persist(text));
    queue = result.catch(() => {});
    return result;
  }

  function stopPeriodic() {
    if (interval !== null) clearInterval(interval);
    interval = null;
    return queue;
  }

  return {
    get status() { return status; },
    get embeddedText() { return expected; },
    get recoveryText() { return recoveryText; },
    acceptRecovery() {
      if (recoveryText === null) throw new Error("No recovery is available.");
      const text = recoveryText;
      recoveryText = null;
      status = "cached";
      return text;
    },
    discardRecovery() {
      if (recoveryText === null) throw new Error("No recovery is available.");
      updateCache(null);
      recoveryText = null;
      status = initial.saved ? "saved" : "pending-save";
    },
    checkpoint,
    confirmSaved() {
      const result = queue.then(async () => {
        if (expected === null || recoveryText !== null || status === "cached") return false;
        const current = await host.read();
        if (current.text !== expected || !current.saved) return false;
        updateCache(null);
        base = expected;
        status = "saved";
        return true;
      });
      queue = result.catch(() => {});
      return result;
    },
    startPeriodic(snapshot, onError) {
      if (interval !== null || recoveryText !== null) throw new Error("Periodic recovery cannot start.");
      interval = setInterval(async () => {
        if (scheduled) return;
        scheduled = true;
        try { await checkpoint(snapshot()); }
        catch (error) { onError(error); }
        finally { scheduled = false; }
      }, CHECKPOINT_MS);
    },
    stopPeriodic
  };
}

module.exports = { openWorkLogStore, removeWorkLogRecovery, CHECKPOINT_MS };
