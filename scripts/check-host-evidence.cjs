const prefix = "[PS Time Tracker] ";
const stages = new Set(["plugin-load", "panel-show", "manual-probe"]);
const version = /^\d+(?:\.\d+){1,3}$/;
const instance = /^[a-z0-9]+-[a-z0-9]+$/;

function checkHostEvidence(input) {
  const runs = [];
  let current;
  for (const line of input.split(/\r?\n/)) {
    const start = line.indexOf(prefix);
    if (start === -1) continue;
    const entry = JSON.parse(line.slice(start + prefix.length));
    if (!entry || !stages.has(entry.stage) || typeof entry.instance !== "string"
        || !instance.test(entry.instance) || typeof entry.photoshop !== "string"
        || !version.test(entry.photoshop) || typeof entry.uxp !== "string"
        || !version.test(entry.uxp) || !Number.isSafeInteger(entry.openDocuments)
        || entry.openDocuments < 0 || typeof entry.xmpAvailable !== "boolean") {
      throw new Error("Invalid development probe marker.");
    }
    if (entry.stage === "plugin-load") {
      current = { ...entry, panel: false };
      runs.push(current);
    } else if (current?.instance === entry.instance
        && current.photoshop === entry.photoshop && current.uxp === entry.uxp) {
      current.panel ||= entry.stage === "panel-show";
      current.openDocuments = entry.openDocuments;
      current.xmpAvailable = entry.xmpAvailable;
    }
  }

  const [initial, latest] = runs.slice(-2);
  if (!latest || latest.instance === initial.instance) {
    return { result: "BLOCKED", reason: "Two distinct plugin-load markers are required." };
  }
  if (latest.photoshop !== initial.photoshop || latest.uxp !== initial.uxp) {
    return { result: "BLOCKED", reason: "Both loads must use the same Photoshop and UXP versions." };
  }
  if (!latest.panel) {
    return { result: "BLOCKED", reason: "The most recent instance must report panel-show." };
  }
  if (latest.openDocuments !== 0 || !latest.xmpAvailable) {
    return { result: "BLOCKED", reason: "The latest probe requires zero open documents and XMPMeta." };
  }
  return { result: "PASS", photoshop: latest.photoshop, uxp: latest.uxp };
}

if (require.main === module) {
  const fs = require("node:fs");
  try {
    const result = checkHostEvidence(fs.readFileSync(0, "utf8"));
    console.log(JSON.stringify(result));
    if (result.result !== "PASS") process.exitCode = 1;
  } catch {
    console.log(JSON.stringify({ result: "FAIL", reason: "Unreadable or malformed probe log." }));
    process.exitCode = 1;
  }
}

module.exports = { checkHostEvidence };
