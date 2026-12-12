const colors = ["#ffba51", "#0fbec0", "#fb417b", "#a3d94f", "#428fd4", "#bd8fef"];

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
    context.arc(center, center, center - 9, start, end);
    context.strokeStyle = color;
    context.lineWidth = thick ? 14 : 5;
    context.stroke();
    start = end;
  }
}

module.exports = { colors, stageTotals, recentWork, drawRing };
