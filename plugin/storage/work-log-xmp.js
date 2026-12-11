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
  function hasData(meta) {
    return meta.iterator(xmp.XMPConst.ITERATOR_JUST_CHILDREN, ns, "").next() != null;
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
    },
    async privacyStatus() {
      target();
      const present = hasData(await adapter.read(documentId));
      return { present, saved: target().saved === true };
    },
    async erase(beforeErase = () => {}) {
      return photoshop.core.executeAsModal(async () => {
        target();
        const meta = await adapter.read(documentId);
        let portableId;
        const raw = meta.getProperty(ns, KEY)?.value;
        if (raw !== undefined) {
          // A malformed or newer record can still be removed as opaque XMP.
          try { portableId = decodeWorkLog(raw).documentId; } catch {}
        }
        beforeErase(portableId);
        if (hasData(meta)) {
          xmp.XMPUtils.removeProperties(meta, ns, "", xmp.XMPConst.REMOVE_ALL_PROPERTIES);
          target();
          await adapter.write(documentId, meta);
          if (hasData(await adapter.read(documentId))) throw new Error("O Photoshop não confirmou a remoção do histórico.");
        }
        return { saved: target().saved === true };
      }, { commandName: "Remove PS Time Tracker metadata" });
    }
  };
}

module.exports = { createWorkLogXmp };
