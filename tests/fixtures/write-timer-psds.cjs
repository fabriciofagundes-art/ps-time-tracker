const fs = require("node:fs");
const path = require("node:path");

const runId = process.argv[2];
if (!/^run-[0-9a-f]{32}$/.test(runId ?? "")) throw new Error("Expected a prepared fixture run ID.");
const folder = path.resolve(__dirname, "../../sandbox", runId, "fixtures");
if (path.relative(folder, fs.realpathSync(folder)) !== "" || fs.readdirSync(folder).length) {
  throw new Error("Expected an empty, non-redirected fixture directory.");
}

// PSD header, empty color/resource/layer sections, and raw planar RGB pixels.
for (const [label, value] of [["a", 255], ["b", 224]]) {
  const bytes = Buffer.alloc(40 + 3 * 32 * 32);
  bytes.write("8BPS", 0);
  bytes.writeUInt16BE(1, 4);
  bytes.writeUInt16BE(3, 12);
  bytes.writeUInt32BE(32, 14);
  bytes.writeUInt32BE(32, 18);
  bytes.writeUInt16BE(8, 22);
  bytes.writeUInt16BE(3, 24);
  bytes.fill(value, 40);
  fs.writeFileSync(path.join(folder, runId + "-" + label + ".psd"), bytes, { flag: "wx" });
}
