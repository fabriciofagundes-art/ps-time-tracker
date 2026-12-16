const test = require("node:test");
const assert = require("node:assert/strict");
const { png } = require("../scripts/generate-transport-art.cjs");

// Generator writes one uncompressed zlib block with filter-zero RGBA rows.
function pixel(bytes, x, y) {
  const offset = 48 + y * (85 * 4 + 1) + 1 + x * 4;
  return Array.from(bytes.slice(offset, offset + 4));
}
test("disabled transport icons use the same gray, with transparent interiors", () => {
  const play = png("play-disabled"), skip = png("skip-disabled"), check = png("check-disabled");
  assert.deepEqual(pixel(play,40,16), [179,179,179,255]);
  assert.deepEqual(pixel(skip,48,16), pixel(play,40,16));
  assert.deepEqual(pixel(check,39,22), pixel(play,40,16));
  assert.deepEqual(pixel(skip,20,16), [0,0,0,0]);
});
test("enabled skip retains the filled gray secondary style", () => {
  const skip = png("skip");
  assert.deepEqual(pixel(skip,20,16), [179,179,179,255]);
  assert.deepEqual(pixel(skip,48,16), [83,83,83,255]);
});
