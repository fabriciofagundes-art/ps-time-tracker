const { createXmpAdapter } = require("./xmp.js");
const { decodeWorkLog } = require("../core/work-log-schema.js");

const PRODUCT_NS = "https://pstimetracker.org/ns/worklog/1.0/";
const TEST_NS = "https://pstimetracker.org/ns/test/1.0/";
const KEY = "workLog";

function createWorkLogXmp({ photoshop, xmp, documentId, requireDocument, synthetic = false }) {
  const ns = synthetic ? TEST_NS : PRODUCT_NS;
  xmp.XMPMeta.registerNamespace(ns, synthetic ? "pstt-test" : "pstt");
  const adapter = createXmpAdapter(photoshop.action, xmp);
  function target() {
    const doc = requireDocument(documentId);
    if (!doc || doc.id !== documentId) throw new Error("The XMP target is no longer open.");
    return doc;
  }
  function extract(meta) {
    const prop = meta.getProperty(ns, KEY);
    if (prop == null) return null;
    const text = prop.value;
    decodeWorkLog(text);
    return text;
  }
  return {
    async read() {
      target();
      const meta = await adapter.read(documentId);
      return { text: extract(meta), saved: target().saved === true };
    },
    async replace(expected, next) {
      const data = decodeWorkLog(next);
      if (expected !== null && decodeWorkLog(expected).documentId !== data.documentId) {
        throw new Error("Cannot replace another work log.");
      }
      await photoshop.core.executeAsModal(async () => {
        target();
        const meta = await adapter.read(documentId);
        if (extract(meta) !== expected) throw new Error("Embedded history changed before writing.");
        meta.setProperty(ns, KEY, next);
        target();
        await adapter.write(documentId, meta);
      }, { commandName: "Update PS Time Tracker metadata" });
    }
  };
}

module.exports = { createWorkLogXmp };
