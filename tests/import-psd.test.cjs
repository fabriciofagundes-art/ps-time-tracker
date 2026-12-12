const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readPsdWorkLog } = require("../plugin/storage/import-psd.js");

function resource(id, payload, name = "") {
  const paddedName = Buffer.alloc(Math.ceil((name.length + 1) / 2) * 2);
  paddedName[0] = name.length;
  paddedName.write(name, 1);
  const header = Buffer.alloc(6);
  header.write("8BIM");
  header.writeUInt16BE(id, 4);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(payload.length);
  return Buffer.concat([header, paddedName, length, payload, Buffer.alloc(payload.length % 2)]);
}

function psd(resources) {
  const header = Buffer.alloc(34);
  header.write("8BPS");
  header.writeUInt16BE(1, 4);
  header.writeUInt32BE(resources.length, 30);
  return Buffer.concat([header, resources, Buffer.alloc(64)]);
}

test("PSD import uses the selected read-only entry and parses only the XMP payload", async () => {
  const source = JSON.stringify({ schemaVersion: 1, documentId: "source", artists: [], stages: [], sessions: [] });
  const xmp = { XMPMeta: class {
    constructor(packet) { assert.equal(packet, "synthetic XMP"); }
    static registerNamespace() {}
    getProperty() { return { value: source }; }
  } };
  const other = resource(1061, Buffer.alloc(2047, 42), "XY");
  const tracker = resource(1060, Buffer.from("synthetic XMP"));
  let fileData = psd(Buffer.concat([other, tracker]));
  const storage = { formats: { binary: Symbol("binary") } };
  let reads = 0;
  const file = {
    getMetadata: async () => ({ size: fileData.length }),
    async read(options) {
      reads++;
      assert.equal(options.format, storage.formats.binary);
      return Uint8Array.from(fileData).buffer;
    }
  };
  assert.equal(await readPsdWorkLog(file, { storage, xmp }), source);
  fileData = fileData.subarray(0, 34 + other.length + 12);
  await assert.rejects(() => readPsdWorkLog(file, { storage, xmp }), /inválida/);
  file.getMetadata = async () => ({ size: 129 * 1024 * 1024 });
  await assert.rejects(() => readPsdWorkLog(file, { storage, xmp }), /128 MiB/);
  assert.equal(reads, 2);
});
