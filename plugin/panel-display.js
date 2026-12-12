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

function drawRing(canvas, bands) {
  const context = canvas.getContext?.("2d");
  if (!context) return;
  const center = canvas.width / 2;
  const turn = 2 * Math.PI;
  const total = bands.reduce((sum, band) => sum + band.time, 0n);
  let start = -Math.PI / 2;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const { time, color, thick } of bands) {
    if (time === 0n) continue;
    const end = start + turn * (Number(time) / Number(total));
    context.beginPath();
    context.arc(center, center, thick ? center - 9 : center - 9.5, start, end);
    context.strokeStyle = color;
    context.lineWidth = thick ? 14 : 5;
    context.stroke();
    start = end;
  }
}

function drawBudget(canvas, budget, cost) {
  const bottom = 192;
  const ceiling = Math.max(Number(budget), Number(cost), 1) * 1.4;
  const budgetY = bottom - bottom * Number(budget) / ceiling;
  const costY = bottom - bottom * Number(cost) / ceiling;
  const ctx = canvas.getContext?.("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#ff0000";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 40 - budgetY; x < 262; x += 9) {
      const start = Math.max(0, 40 - x);
      const end = Math.min(budgetY, 262 - x);
      ctx.moveTo(x + start, start);
      ctx.lineTo(x + end, end);
    }
    ctx.stroke();
    ctx.fillStyle = "#458dd9";
    ctx.fillRect(85, budgetY, 45, bottom - budgetY);
    ctx.fillStyle = "#ffbb4d";
    ctx.fillRect(142, costY, 45, bottom - costY);
    ctx.fillStyle = "#424242";
    ctx.fillRect(40, bottom - 1, 222, 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, budgetY, 130, 1);
    ctx.fillRect(142, costY, 162, 1);
  }
  return { budgetY, costY };
}

module.exports = { colors, stageTotals, recentWork, drawRing, drawBudget };
