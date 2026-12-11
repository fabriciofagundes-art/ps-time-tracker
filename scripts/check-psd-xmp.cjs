const fs = require("node:fs");
const path = require("node:path");

function xmpResource(bytes) {
  const headerSize = 26;
  if (bytes.length < headerSize + 8 || bytes.toString("ascii", 0, 4) !== "8BPS"
      || bytes.readUInt16BE(4) !== 1
      || bytes.readUInt32BE(14) !== 32 || bytes.readUInt32BE(18) !== 32) {
    throw new Error("Expected a 32 by 32 PSD fixture.");
  }

  const resourceHeader = headerSize + 4 + bytes.readUInt32BE(headerSize);
  if (resourceHeader + 4 > bytes.length) throw new Error("Invalid PSD resource header.");
  let offset = resourceHeader + 4;
  const end = offset + bytes.readUInt32BE(resourceHeader);
  if (end > bytes.length) throw new Error("Truncated PSD resource section.");

  while (offset + 7 <= end) {
    if (bytes.toString("ascii", offset, offset + 4) !== "8BIM") {
      throw new Error("Unexpected PSD resource signature.");
    }
    const id = bytes.readUInt16BE(offset + 4);
    // The Pascal resource name and resource data are separately padded to even lengths.
    const nameSize = 1 + bytes[offset + 6];
    const lengthOffset = offset + 6 + nameSize + (nameSize % 2);
    if (lengthOffset + 4 > end) throw new Error("Truncated PSD resource name.");
    const length = bytes.readUInt32BE(lengthOffset);
    const data = lengthOffset + 4;
    offset = data + length + (length % 2);
    if (offset > end) throw new Error("Truncated PSD resource data.");
    if (id === 1060) return bytes.toString("utf8", data, data + length);
  }
  throw new Error("The PSD contains no XMP resource.");
}

function checkDisk(runId, variant) {
  if (!/^run-[0-9a-f]{32}$/.test(runId ?? "")) throw new Error("Invalid fixture run ID.");
  if (variant !== undefined && variant !== "--delivery") throw new Error("Expected an optional --delivery selector.");
  const suffix = variant === "--delivery" ? "-delivery.psd" : "-a.psd";
  const file = path.resolve(__dirname, "../sandbox", runId, "fixtures", runId + suffix);
  if (path.relative(file, fs.realpathSync(file)) !== "") throw new Error("The fixture path is redirected.");
  const status = fs.lstatSync(file);
  if (!status.isFile() || status.size > 1024 * 1024) throw new Error("Expected a small regular fixture file.");
  const xmp = xmpResource(fs.readFileSync(file));
  const unrelated = xmp.includes("Synthetic label for PS Time Tracker");
  const probeAbsent = !xmp.includes("https://pstimetracker.org/ns/test/1.0/");
  return { result: unrelated && probeAbsent ? "PASS" : "FAIL", unrelated, probeAbsent };
}

if (require.main === module) {
  try {
    const result = checkDisk(process.argv[2], process.argv[3]);
    console.log(JSON.stringify(result));
    if (result.result !== "PASS") process.exitCode = 1;
  } catch (error) {
    console.error(error.code ? "Could not read the generated PSD fixture." : error.message);
    process.exitCode = 1;
  }
}

module.exports = { xmpResource };
