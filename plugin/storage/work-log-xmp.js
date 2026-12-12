const { createXmpAdapter } = require("./xmp.js");
const { decodeWorkLog } = require("../core/work-log-schema.js");

const PRODUCT_NS = "https://pstimetracker.org/ns/worklog/1.0/";
const TEST_NS = "https://pstimetracker.org/ns/test/1.0/";
const KEY = "workLog";

function trackerProperty(meta, namespace) {
  const text = meta.getProperty(namespace, KEY)?.value;
  if (text === undefined) return null;
  decodeWorkLog(text);
  return text;
}

function readWorkLogProperty(xmp, packet, synthetic) {
  const namespace = synthetic ? TEST_NS : PRODUCT_NS;
  xmp.XMPMeta.registerNamespace(namespace, synthetic ? "pstt-test" : "pstt");
  return trackerProperty(new xmp.XMPMeta(packet), namespace);
}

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
    return trackerProperty(meta, ns);
  }
  function hasData(meta) {
    return meta.iterator(xmp.XMPConst.ITERATOR_JUST_CHILDREN, ns, "").next() != null;
  }
  async function eraseNamespace(id, meta, requireTarget) {
    if (!hasData(meta)) return;
    xmp.XMPUtils.removeProperties(meta, ns, "", xmp.XMPConst.REMOVE_ALL_PROPERTIES);
    requireTarget();
    await adapter.write(id, meta);
    if (hasData(await adapter.read(id))) throw new Error("O Photoshop não confirmou a remoção do histórico.");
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
        await eraseNamespace(documentId, meta, target);
        return { saved: target().saved === true };
      }, { commandName: "Remove PS Time Tracker metadata" });
    },
    async duplicateClean() {
      return photoshop.core.executeAsModal(async ({ hostControl }) => {
        const source = target();
        const existingIds = new Set(Array.from(photoshop.app.documents, (doc) => doc.id));
        const name = source.name.replace(/\.(psd|psb)$/i, "") + " - entrega";
        const copy = await source.duplicate(name, false);
        const id = copy?.id;
        function requireCopy() {
          const docs = Array.from(photoshop.app.documents);
          if (!Number.isSafeInteger(id) || id <= 0 || existingIds.has(id)
              || !docs.some((doc) => doc.id === id) || !docs.some((doc) => doc.id === documentId)
              || docs.some((doc) => doc.id !== id && !existingIds.has(doc.id))) {
            throw new Error("O Photoshop não confirmou a identidade da cópia.");
          }
        }
        requireCopy();
        await hostControl.registerAutoCloseDocument(id);
        await eraseNamespace(id, await adapter.read(id), requireCopy);
        requireCopy();
        await hostControl.unregisterAutoCloseDocument(id);
        return { id, name: copy.name };
      }, { commandName: "Create a clean PS Time Tracker copy" });
    }
  };
}

module.exports = { createWorkLogXmp, readWorkLogProperty };
