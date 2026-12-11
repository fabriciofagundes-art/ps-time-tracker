const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createWorkLogXmp } = require("../plugin/storage/work-log-xmp.js");

function fixture({ rejectWrite = false, existingCopy = false } = {}) {
  const documents = [];
  const registered = new Set();
  const writes = [];
  const data = new Map([[1, "tracker"], [2, "tracker"]]);
  const source = { id: 1, name: "Project.psd", async duplicate(name, merge) {
    assert.equal(name, "Project - entrega");
    assert.equal(merge, false);
    if (existingCopy) return source;
    const copy = { id: 2, name };
    documents.push(copy);
    return copy;
  } };
  documents.push(source);
  const photoshop = {
    app: { documents },
    core: { async executeAsModal(callback) {
      const hostControl = {
        async registerAutoCloseDocument(id) { registered.add(id); },
        async unregisterAutoCloseDocument(id) { registered.delete(id); }
      };
      try { return await callback({ hostControl }); }
      finally {
        for (const id of registered) documents.splice(documents.findIndex((doc) => doc.id === id), 1);
      }
    } },
    action: { async batchPlay([request]) {
      const id = request._target[1]._id;
      if (request._obj === "get") return [{ XMPMetadataAsUTF8: data.get(id) }];
      writes.push(id);
      if (rejectWrite) return [{ _obj: "error" }];
      data.set(id, request.to.XMPMetadataAsUTF8);
      return [{}];
    } }
  };
  const xmp = {
    XMPConst: { ITERATOR_JUST_CHILDREN: 1, REMOVE_ALL_PROPERTIES: 2 },
    XMPUtils: { removeProperties(meta) { meta.packet = "clean"; } },
    XMPMeta: class {
      constructor(packet) { this.packet = packet; }
      static registerNamespace() {}
      iterator() { return { next: () => this.packet === "tracker" ? {} : null }; }
      serialize() { return this.packet; }
    }
  };
  return { documents, registered, writes, data,
    adapter: createWorkLogXmp({ photoshop, xmp, documentId: 1, requireDocument: () => source }) };
}

test("clean copy writes to the newly returned document and keeps the original untouched", async () => {
  const f = fixture();
  assert.deepEqual(await f.adapter.duplicateClean(), { id: 2, name: "Project - entrega" });
  assert.deepEqual(f.writes, [2]);
  assert.equal(f.data.get(1), "tracker");
  assert.equal(f.data.get(2), "clean");
  assert.deepEqual(f.documents.map(({ id }) => id), [1, 2]);
});

test("cleanup failure discards only the temporary duplicate and refuses any existing ID", async () => {
  const f = fixture({ rejectWrite: true });
  await assert.rejects(f.adapter.duplicateClean(), /rejected/);
  assert.deepEqual(f.documents.map(({ id }) => id), [1]);
  assert.equal(f.data.get(1), "tracker");
  const existing = fixture({ existingCopy: true });
  await assert.rejects(existing.adapter.duplicateClean(), /identidade/);
  assert.deepEqual(existing.writes, []);
  assert.equal(existing.registered.size, 0);
});
