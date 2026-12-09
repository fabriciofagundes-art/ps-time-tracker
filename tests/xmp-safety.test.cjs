const assert = require("node:assert/strict");
const { test } = require("node:test");
const { xmpResource } = require("../scripts/check-psd-xmp.cjs");
const { assertEmpty, createDocumentGuard } = require("./fixtures/photoshop/safety.js");

test("fixture guard refuses an unknown document and an owned document moved outside the run", () => {
  const app = { documents: [] };
  assertEmpty(app);
  const guard = createDocumentGuard(app);
  const document = { id: 7, name: "fixture-a", cloudDocument: false };
  app.documents.push(document);
  const fixture = { title: "fixture-a", path: "F:\\Sandbox\\fixture-a.psd" };
  guard.track(document, fixture, false);
  assert.equal(guard.requireOwned(7), document);
  assert.throws(() => assertEmpty(app), /zero open documents/);
  app.documents.push({ id: 8 });
  assert.throws(() => guard.requireOwned(7), /unknown document/);
  app.documents.pop();
  document.path = "f:/sandbox/fixture-a.psd";
  guard.markSaved(7);
  document.path = "f:/sandbox-other/fixture-a.psd";
  assert.throws(() => guard.requireOwned(7), /fixture no longer matches/);
});

test("independent PSD reader extracts the XMP resource and rejects truncation", () => {
  const header = Buffer.alloc(34);
  header.write("8BPS");
  header.writeUInt16BE(1, 4);
  header.writeUInt32BE(32, 14);
  header.writeUInt32BE(32, 18);
  const resource = Buffer.alloc(12);
  resource.write("8BIM");
  resource.writeUInt16BE(1060, 4);
  const xml = Buffer.from("<xmp>ok</xmp>");
  const padded = Buffer.alloc(xml.length % 2);
  resource.writeUInt32BE(xml.length, 8);
  header.writeUInt32BE(resource.length + xml.length + padded.length, 30);
  const psd = Buffer.concat([header, resource, xml, padded]);
  assert.equal(xmpResource(psd), xml.toString());
  assert.throws(() => xmpResource(psd.subarray(0, -2)), /Truncated PSD resource section/);
});
