// Owner-supplied palette, sampled from the reference image in creation order.
const colors = ["#ffba4d","#0abfbb","#fe4d84","#a6d946","#29231e","#fdf7c5","#8b41e7"];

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

// Keep the SVG and its marks mounted. Replacing an image URL for every timer
// tick forces UXP to reload the whole graphic and can briefly blank the panel.
const plots = new WeakMap();
const svgNS = "http://www.w3.org/2000/svg";

function updatePlot(plot, shapes) {
  let nodes = plots.get(plot);
  if (!nodes) {
    nodes = [];
    plots.set(plot, nodes);
  }
  for (const [index, shape] of shapes.entries()) {
    let item = nodes[index];
    if (!item || item.tag !== shape.tag) {
      const node = plot.ownerDocument.createElementNS(svgNS, shape.tag);
      const previous = item;
      item = { tag: shape.tag, node, attributes: {} };
      // Populate attributes before attaching a new mark.
      for (const [name, value] of Object.entries(shape.attributes)) {
        node.setAttribute(name, String(value));
        item.attributes[name] = String(value);
      }
      if (previous) plot.replaceChild(node, previous.node);
      else plot.appendChild(node);
      nodes[index] = item;
    } else {
      for (const [name, value] of Object.entries(shape.attributes)) {
        const next = String(value);
        if (item.attributes[name] === next) continue;
        item.node.setAttribute(name, next);
        item.attributes[name] = next;
      }
    }
  }
  while (nodes.length > shapes.length) plot.removeChild(nodes.pop().node);
}

const path = (d, stroke, width) => ({
  tag: "path", attributes: { d, fill: "none", stroke, "stroke-width": width }
});
const rect = (x, y, width, height, fill) => ({
  tag: "rect", attributes: { x, y, width, height, fill }
});

// Newest stage begins at twelve o'clock; the arcs grow clockwise.
// Assign colors using the original stage indices before reversing the display.
function clockBands(stages, totals, currentStage, live) {
  return stages.map(({ id, name }, index) => ({
    name,
    time: (totals.get(id) ?? 0n) + (id === currentStage ? live : 0n),
    color: colors[index % colors.length],
    thick: id === currentStage,
    id
  })).reverse();
}

// Numeric-only refresh: keep the full host/graph reconciliation at its
// existing cadence, and sample the same monotonic timer more often for digits.
const CLOCK_DIGIT_REFRESH_MS = 100;
const BUDGET_REFRESH_MS = 250;
// A presentation sample must belong to the tracked document. Paused
// samples are valid, but a stopped timer must be reconciled by the controller.
function liveBudgetElapsed(timer, documentId, recordedMs) {
  if (!timer || timer.documentId !== documentId ||
      !["active", "manual-paused", "auto-paused"].includes(timer.state)) return null;
  return BigInt(recordedMs) + BigInt(timer.elapsedMs);
}
function clockViewDuration(page, live, stageTotal, recordedTotal) {
  const elapsed = BigInt(live);
  if (page === 0) return elapsed;
  return BigInt(page === 1 ? stageTotal : recordedTotal) + elapsed;
}

// Tab outlines are drawn in the actual CSS-pixel width, not stretched
// from a fixed 100-unit drawing. Only the straight horizontal spans grow.
function tabGeometry(width) {
  if (!Number.isFinite(width) || width < 20) return null;
  const w = Math.round(width * 1000) / 1000;
  const right = offset => Math.round((w - offset) * 1000) / 1000;
  return {
    width: w,
    viewBox: "0 0 " + w + " 28",
    active: "M 0 27.5 Q 4 27.5 4 23.5 V 5.5 Q 4 0.5 9 0.5 H " +
      right(9) + " Q " + right(4) + " 0.5 " + right(4) + " 5.5 V 23.5 Q " +
      right(4) + " 27.5 " + w + " 27.5",
    inactive: "M 0.5 27 V 5.5 Q 0.5 0.5 5.5 0.5 H " +
      right(5.5) + " Q " + right(0.5) + " 0.5 " + right(0.5) + " 5.5 V 27"
  };
}

const CLOCK_SLIDE_MS = 300;
function slideOffsets(elapsed, distance, direction) {
  const progress = Math.max(0, Math.min(1, elapsed / CLOCK_SLIDE_MS));
  // Quintic smootherstep: zero velocity and acceleration at both ends.
  // More pronounced ease-in/ease-out without overshoot or bounce.
  const eased = progress * progress * progress * (10 + progress * (-15 + 6 * progress));
  return { outgoing: eased === 0 ? 0 : -direction * distance * eased, incoming: eased === 1 ? 0 : direction * distance * (1 - eased), done: progress === 1 };
}
const ERASE_HOLD_MS = 1200;
function eraseProgress(elapsed) {
  return Math.max(0, Math.min(1, elapsed / ERASE_HOLD_MS));
}
const RING_HOVER_MS = 200;
const RING_HOVER_WIDTH = 14;
const RING_BASE_WIDTH = 5;

// Interpolate from the currently painted widths, including when the cursor
// moves directly between two stages before the previous animation settles.
function ringHoverFrame(from, targetId, elapsed) {
  const progress = Math.max(0, Math.min(1, elapsed / RING_HOVER_MS));
  const eased = progress * progress * (3 - 2 * progress);
  const ids = new Set(from.keys());
  if (targetId != null) ids.add(targetId);
  const widths = new Map();
  for (const id of ids) {
    const start = from.get(id) ?? RING_BASE_WIDTH;
    const end = id === targetId ? RING_HOVER_WIDTH : RING_BASE_WIDTH;
    const width = Math.round((start + (end - start) * eased) * 100) / 100;
    if (width > RING_BASE_WIDTH) widths.set(id, width);
  }
  return { widths, done: progress === 1 };
}

function ringBandAt(bands, x, y, widths = new Map()) {
  const dx = x - 104, dy = y - 104;
  const radius = Math.hypot(dx, dy);
  const turn = Math.PI * 2;
  const angle = (Math.atan2(dy, dx) + Math.PI / 2 + turn) % turn;
  const total = bands.reduce((sum, band) => sum + band.time, 0n);
  if (total <= 0n) return null;
  let start = 0;
  for (const band of bands) {
    if (band.time <= 0n) continue;
    const end = start + turn * Number(band.time) / Number(total);
    if (angle >= start && angle < end) {
      const centerRadius = band.thick ? 95 : 94.5;
      const width = band.thick ? 14 : widths.get(band.id) ?? RING_BASE_WIDTH;
      const tolerance = width / 2 + 1;
      return Math.abs(radius - centerRadius) <= tolerance ? band : null;
    }
    start = end;
  }
  return null;
}
function ringStageAt(bands, x, y) {
  return ringBandAt(bands, x, y)?.name ?? null;
}
function drawRing(plot, bands, widths = new Map()) {
  const center = 104;
  const turn = 2 * Math.PI;
  const total = bands.reduce((sum, band) => sum + band.time, 0n);
  const shapes = [];
  let start = -Math.PI / 2;
  for (const { id, time, color, thick } of bands) {
    if (time <= 0n) continue;
    const radius = thick ? center - 9 : center - 9.5;
    const sweep = turn * (Number(time) / Number(total));
    const end = start + sweep;
    const point = (angle) => (center + radius * Math.cos(angle)).toFixed(3) + " " +
      (center + radius * Math.sin(angle)).toFixed(3);
    const arc = (angle, large) => " A " + radius + " " + radius + " 0 " + large + " 1 " + point(angle);
    // Two half-arcs for a complete circle; keep the same element type
    // when a second stage changes the full circle into a partial arc.
    const d = "M " + point(start) + (time === total
      ? arc(start + Math.PI, 0) + arc(end, 0)
      : arc(end, sweep > Math.PI ? 1 : 0));
    shapes.push(path(d, color, thick ? 14 : widths.get(id) ?? RING_BASE_WIDTH));
    start = end;
  }
  updatePlot(plot, shapes);
}

// Compare integer cents exactly; both ends of the 95–105% window are inclusive.
function financialStatus(budgetCents, costCents) {
  if (budgetCents == null || costCents == null) return "sem orçamento para comparar";
  const budget = BigInt(budgetCents);
  const cost = BigInt(costCents) * 100n;
  if (cost < budget * 95n) return "dentro do orçamento";
  if (cost > budget * 105n) return "acima do orçamento";
  return "no limite do orçamento";
}

function financialIcon(status) {
  if (status === "acima do orçamento") return "❌";
  if (status === "no limite do orçamento") return "⚠️";
  if (status === "dentro do orçamento") return "✔️";
  return "";
}

function drawBudget(plot, budget, cost) {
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
  updatePlot(plot, [
    rect(85, budgetY, 45, bottom - budgetY, "#458dd9"),
    rect(142, costY, 45, bottom - costY, "#ffbb4d"),
    // SVG paints in document order: the excess-cost hatch overlays the bars.
    path(lines.join(" "), "#ff0000", 2),
    rect(40, bottom - 1, 222, 2, "#424242"),
    rect(0, budgetY, 130, 1, "#fff"),
    rect(142, costY, 162, 1, "#fff")
  ]);
  return { budgetY, costY };
}


function localRecordDate(date = new Date()) {
  return String(date.getFullYear()).padStart(4,"0") + "-" +
    String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
}
function historyDate(date) {
  return date ? date.slice(8,10) + "/" + date.slice(5,7) + "/" + date.slice(0,4) : "—";
}
function historyDuration(ms) {
  const value = BigInt(ms);
  const minutes = (value < 0n ? -value : value) / 60000n;
  return (value < 0n ? "−" : "") + String(minutes / 60n).padStart(2,"0") +
    "h" + String(minutes % 60n).padStart(2,"0") + "m";
}
function buildHistoryReport(data) {
  const artists = data.artists.map((artist,i) => ({
    id: artist.id, name: artist.displayName || "Artista " + (i+1), color: colors[i % colors.length]
  }));
  const stages = data.stages.map(stage => ({id:stage.id,name:stage.name}));
  const artistNames = new Map(artists.map(a=>[a.id,a.name]));
  const stageNames = new Map(stages.map(s=>[s.id,s.name]));
  const totals = new Map(artists.map(a=>[a.id,0n]));
  const byStage = new Map(stages.map(s=>[s.id,new Map(totals)]));
  const rows = [];
  function add(record, ms, kind) {
    const stage = byStage.get(record.stageId);
    stage.set(record.artistId,stage.get(record.artistId)+ms);
    totals.set(record.artistId,totals.get(record.artistId)+ms);
    rows.push({id:record.id, artist:artistNames.get(record.artistId), stage:stageNames.get(record.stageId),
      date:record.date, ms, kind, order:rows.length});
  }
  for (const session of data.sessions) add(session,BigInt(session.elapsedMs),"session");
  for (const correction of data.corrections ?? []) add(correction,BigInt(correction.deltaMs),"manual");
  rows.sort((a,b) => (b.date ?? "").localeCompare(a.date ?? "") || b.order-a.order);
  return {artists,stages,totals,byStage,rows};
}
function historyBars(report, live) {
  const results = [{id:null,name:"Total",values:report.totals},
    ...report.stages.map(s=>({...s,values:report.byStage.get(s.id)}))];
  return results.map(row=>{
    const amounts = report.artists.map(artist=>{
      const extra = live && live.artistId === artist.id && (row.id === null || row.id === live.stageId)
        ? BigInt(live.elapsedMs) : 0n;
      return (row.values.get(artist.id) ?? 0n)+extra;
    });
    const total = amounts.reduce((sum,ms)=>sum+ms,0n);
    const segments = amounts.map((ms,i)=>({id:report.artists[i].id,ms,
      percent:total > 0n ? Number(ms)*100/Number(total) : 0}));
    return {id:row.id,name:row.name,total,segments};
  });
}

module.exports = { localRecordDate, historyDate, historyDuration, buildHistoryReport, historyBars, colors, stageTotals, recentWork, clockBands, drawRing, drawBudget, ERASE_HOLD_MS, eraseProgress, ringStageAt, slideOffsets, CLOCK_SLIDE_MS, financialIcon, financialStatus, clockViewDuration, CLOCK_DIGIT_REFRESH_MS, tabGeometry, BUDGET_REFRESH_MS, liveBudgetElapsed, ringBandAt, ringHoverFrame, RING_HOVER_MS, RING_HOVER_WIDTH };
