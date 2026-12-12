const colors = ["#ffbb4d", "#0abfbc", "#ff4d85", "#a5d945", "#458dd9", "#bd8fef"];

function stageTotals(data) {
  const totals = new Map(data.stages.map(({ id }) => [id, 0n]));
  for (const { stageId, elapsedMs } of data.sessions) {
    totals.set(stageId, totals.get(stageId) + BigInt(elapsedMs));
  }
  for (const { stageId, deltaMs } of data.corrections ?? []) {
    totals.set(stageId, totals.get(stageId) + BigInt(deltaMs));
  }
  return totals;
}

function recentWork(data) {
  const session = data.sessions[data.sessions.length - 1];
  if (session) return { ...session, timed: true };
  for (let index = (data.corrections?.length ?? 0) - 1; index >= 0; index--) {
    const addition = data.corrections[index];
    if (addition.deltaMs > 0) return { ...addition, elapsedMs: addition.deltaMs, timed: false };
  }
  return null;
}

function showPlot(image, width, height, shapes) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + " " + height + '" preserveAspectRatio="none">' + shapes.join("") + "</svg>";
  image.src = "data:image/svg+xml;base64," + btoa(svg);
}

function drawRing(image, bands) {
  const size = 208;
  const center = size / 2;
  const turn = 2 * Math.PI;
  const total = bands.reduce((sum, band) => sum + band.time, 0n);
  const shapes = [];
  let start = -Math.PI / 2;
  for (const { time, color, thick } of bands) {
    if (time === 0n) continue;
    const stroke = ' fill="none" stroke="' + color + '" stroke-width="' + (thick ? 14 : 5) + '"/>';
    const radius = thick ? center - 9 : center - 9.5;
    const sweep = turn * (Number(time) / Number(total));
    const end = start + sweep;
    if (time === total) {
      shapes.push('<circle cx="' + center + '" cy="' + center + '" r="' + radius + '"' + stroke);
    } else {
      const point = (angle) => (center + radius * Math.cos(angle)).toFixed(3) + " " +
        (center + radius * Math.sin(angle)).toFixed(3);
      shapes.push('<path d="M ' + point(start) + " A " + radius + " " + radius + " 0 " +
        (sweep > Math.PI ? 1 : 0) + " 1 " + point(end) + '"' + stroke);
    }
    start = end;
  }
  showPlot(image, size, size, shapes);
}

function drawBudget(image, budget, cost) {
  const bottom = 192;
  const ceiling = Math.max(Number(budget), Number(cost), 1) * 1.4;
  const budgetY = bottom - bottom * Number(budget) / ceiling;
  const costY = bottom - bottom * Number(cost) / ceiling;
  const lines = [];
  for (let x = 40 - budgetY; x < 262; x += 9) {
    const start = Math.max(0, 40 - x);
    const end = Math.min(budgetY, 262 - x);
    lines.push("M " + (x + start) + " " + start + " L " + (x + end) + " " + end);
  }
  const rect = (x, y, width, height, fill) => '<rect x="' + x + '" y="' + y + '" width="' + width +
    '" height="' + height + '" fill="' + fill + '"/>';
  showPlot(image, 304, 193, [
    '<path d="' + lines.join(" ") + '" fill="none" stroke="#ff0000" stroke-width="2"/>',
    rect(85, budgetY, 45, bottom - budgetY, "#458dd9"),
    rect(142, costY, 45, bottom - costY, "#ffbb4d"),
    rect(40, bottom - 1, 222, 2, "#424242"),
    rect(0, budgetY, 130, 1, "#fff"),
    rect(142, costY, 162, 1, "#fff")
  ]);
  return { budgetY, costY };
}

module.exports = { colors, stageTotals, recentWork, drawRing, drawBudget };
