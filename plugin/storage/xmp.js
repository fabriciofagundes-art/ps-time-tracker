const PROPERTY = "XMPMetadataAsUTF8";
const NS = "https://pstimetracker.org/ns/test/1.0/";
const KEY = "probe";

function createXmpAdapter(action, xmp) {
  const { XMPMeta, XMPConst } = xmp;
  XMPMeta.registerNamespace(NS, "pstt-test");

  function target(documentId) {
    if (!Number.isSafeInteger(documentId) || documentId <= 0) {
      throw new Error("XMP requires an explicit document ID.");
    }
    return [{ _ref: "property", _property: PROPERTY }, { _ref: "document", _id: documentId }];
  }

  async function read(documentId) {
    const [descriptor] = await action.batchPlay([{ _obj: "get", _target: target(documentId) }], {});
    if (typeof descriptor?.[PROPERTY] !== "string") {
      throw new Error("Photoshop did not return an XMP packet.");
    }
    const packet = descriptor[PROPERTY];
    return packet ? new XMPMeta(packet) : new XMPMeta();
  }

  async function write(documentId, meta) {
    const [result] = await action.batchPlay([{
      _obj: "set",
      _target: target(documentId),
      to: { _obj: "document", [PROPERTY]: meta.serialize() }
    }], {});
    if (!result || result._obj === "error") {
      throw new Error("Photoshop rejected the XMP update.");
    }
  }

  function values(meta) {
    return {
      probe: meta.getProperty(NS, KEY)?.value,
      unrelated: meta.getProperty(XMPConst.NS_XMP, "Label")?.value
    };
  }

  return {
    read, write, values,
    setProbe(meta, value) { meta.setProperty(NS, KEY, value); },
    removeProbe(meta) { meta.deleteProperty(NS, KEY); },
    seedUnrelated(meta, value) { meta.setProperty(XMPConst.NS_XMP, "Label", value); }
  };
}

module.exports = { createXmpAdapter };
