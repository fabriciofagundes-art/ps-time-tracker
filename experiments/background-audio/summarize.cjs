"use strict";
const fs = require("node:fs");
const path = require("node:path");

function readRows(dir, name) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/)
    .filter(Boolean).map(line => JSON.parse(line));
}

function summarize(directory) {
  const matrix = readRows(directory, "conditions.jsonl");
  const extension = readRows(directory, "matrix-meter-extension.jsonl");
  const cutover = extension[0]?.at ?? Infinity;
  const meter = readRows(directory, "matrix-meter.jsonl").filter(row => row.at < cutover).concat(extension);
  const windowSamples = meter.filter(row => typeof row.minimized === "boolean");
  const peaks = meter.filter(row => row.signal === true);
  const runs = matrix.filter(row => Number.isInteger(row.goal));
  return runs.map((run, index) => {
    const nextRun = runs.slice(index + 1).find(row => row.condition === run.condition);
    const done = matrix.find(row => row.condition === run.condition && row.at >= run.at &&
      row.at < (nextRun?.at ?? Infinity) && row.completedIndex >= run.goal);
    const host = readRows(directory, run.condition + "-host.jsonl");
    const transitions = host.filter(row => row.phase === "transition" &&
      row.index > run.startIndex && row.index <= run.goal);
    const requiredTab = run.condition === "foreground-tracker" ? "tracker" : "pomodoro";
    const starts = host.filter(row => row.phase === "web-source-start");
    const trials = transitions.map(row => {
      const matchingStarts = starts.filter(source => source.at >= row.at && source.at < row.expectedAt + 1000);
      const start = matchingStarts[0];
      const matchingPeaks = peaks.filter(sample => sample.at >= row.expectedAt &&
        sample.at <= row.expectedAt + 2000);
      const peak = start && matchingPeaks.find(sample => sample.at >= start.at - 160);
      const window = windowSamples.findLast(sample => sample.at <= row.expectedAt);
      const changed = windowSamples.some(sample => sample.at > row.expectedAt &&
        sample.at <= (peak?.at ?? row.expectedAt + 1000));
      const expectedWindow = window && !changed && window.minimized === (run.condition === "minimized") &&
        window.foreground === run.condition.startsWith("foreground");
      return {
        index:row.index, from:row.from, callbackMs:row.lateMs,
        validCondition:!!expectedWindow && row.tab === requiredTab,
        sourceStarts:matchingStarts.length, peakOnsets:matchingPeaks.length,
        outputMs:peak ? peak.at - row.expectedAt : null
      };
    });
    const expected = run.goal - run.startIndex;
    const valid = trials.filter(row => row.validCondition);
    const onTime = valid.filter(row => row.sourceStarts === 1 && row.peakOnsets === 1 &&
      row.outputMs !== null && row.outputMs < 1000);
    return {condition:run.condition, status:!done ? (nextRun ? "SUPERSEDED" : "INCOMPLETE") :
      onTime.length === expected ? "PASS (output meter)" : "REVIEW",
    expected, observed:trials.length, onTime:onTime.length, trials};
  });
}

const runId = process.argv[2];
if (!/^run-[0-9a-f]{32}$/.test(runId ?? "")) throw Error("Pass a generated run ID.");
const dir = path.resolve(__dirname, "../../logs", runId);
console.log(JSON.stringify(summarize(dir), null, 2));
