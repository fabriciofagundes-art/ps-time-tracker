const { test } = require("node:test");
const assert = require("node:assert/strict");
const { colors, clockBands, drawRing, drawBudget, eraseProgress, ringStageAt, slideOffsets, CLOCK_SLIDE_MS, financialIcon, financialStatus, clockViewDuration, CLOCK_DIGIT_REFRESH_MS, tabGeometry, BUDGET_REFRESH_MS, liveBudgetElapsed, ringBandAt, ringHoverFrame, RING_HOVER_MS, RING_HOVER_WIDTH, buildHistoryReport, historyBars, historyDuration, historyDate, localRecordDate } = require("../plugin/panel-display.js");

function fakePlot() {
  const children = [];
  let mutations = 0;
  return {
    children,
    get mutations() { return mutations; },
    ownerDocument: {
      createElementNS(ns, tag) {
        assert.equal(ns, "http://www.w3.org/2000/svg");
        return { tag, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; mutations++; } };
      }
    },
    appendChild(node) { children.push(node); mutations++; },
    replaceChild(node, old) { children[children.indexOf(old)] = node; mutations++; },
    removeChild(node) { children.splice(children.indexOf(node), 1); mutations++; }
  };
}

test("clock stages keep their colors and newest begins at twelve o'clock, clockwise", () => {
  const stages = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const bands = clockBands(stages, new Map([["a", 3n], ["b", 2n]]), "c", 1n);
  assert.deepEqual(bands.map(b => b.id), ["c", "b", "a"]);
  assert.deepEqual(bands.map(b => b.color), [colors[2], colors[1], colors[0]]);
  assert.equal(bands[0].thick, true);
  const plot = fakePlot();
  drawRing(plot, bands);
  assert.match(plot.children[0].attributes.d, /^M 104\.000 9\.000 A 95 95 0 0 1 /);
  assert.ok(Number(plot.children[0].attributes.d.split(" ").at(-2)) > 104);
});

test("full and segmented rings are transparent and reuse mounted marks as time changes", () => {
  const plot = fakePlot();
  const bands = [{ time: 1n, color: "#ffbb4d", thick: false }];
  drawRing(plot, bands);
  const first = plot.children[0];
  assert.equal(first.attributes.fill, "none");
  assert.equal(first.attributes["stroke-width"], "5");
  assert.equal((first.attributes.d.match(/ A /g) ?? []).length, 2);
  const count = plot.mutations;
  drawRing(plot, bands);
  assert.equal(plot.mutations, count);
  bands.push({ time: 3n, color: "#0abfbc", thick: true });
  drawRing(plot, bands);
  assert.equal(plot.children[0], first);
  const second = plot.children[1];
  assert.equal(second.attributes["stroke-width"], "14");
  const oldPath = second.attributes.d;
  bands[1].time = 4n;
  drawRing(plot, bands);
  assert.equal(plot.children[1], second);
  assert.notEqual(second.attributes.d, oldPath);
  drawRing(plot, bands.slice(0, 1));
  assert.equal(plot.children.length, 1);
  assert.equal(plot.children[0], first);
});

test("budget retains transparent marks and updates only changed geometry", () => {
  const plot = fakePlot();
  const { budgetY, costY } = drawBudget(plot, 350000, 176795n);
  assert.ok(costY > budgetY);
  const nodes = [...plot.children];
  assert.equal(nodes.length, 6);
  assert.equal(nodes[0].attributes.fill, "#458dd9");
  assert.equal(nodes[1].attributes.fill, "#ffbb4d");
  assert.equal(nodes[2].attributes.fill, "none");
  assert.equal(nodes[2].attributes.stroke, "#ff0000");
  const count = plot.mutations;
  drawBudget(plot, 350000, 176795n);
  assert.equal(plot.mutations, count);
  const next = drawBudget(plot, 350000, 180000n);
  assert.ok(next.costY < costY);
  assert.equal(plot.children.length, nodes.length);
  plot.children.forEach((node, i) => assert.equal(node, nodes[i]));
  assert.equal(nodes[1].attributes.y, String(next.costY));
});

test("over-budget cost is painted before the red hatch and all marks stay mounted", () => {
  const plot = fakePlot();
  drawBudget(plot, 10000, 5000n);
  const nodes = [...plot.children];
  const { budgetY, costY } = drawBudget(plot, 10000, 15000n);
  assert.ok(costY < budgetY);
  const yellow = plot.children.findIndex(n => n.attributes.fill === "#ffbb4d");
  const hatch = plot.children.findIndex(n => n.attributes.stroke === "#ff0000");
  assert.ok(yellow >= 0 && hatch > yellow);
  assert.equal(plot.children[yellow].attributes.y, String(costY));
  plot.children.forEach((node, i) => assert.equal(node, nodes[i]));
});

test("erase fill follows the existing 1200 ms threshold", () => {
  assert.equal(eraseProgress(-5), 0);
  assert.equal(eraseProgress(600), 0.5);
  assert.ok(eraseProgress(1199) < 1);
  assert.equal(eraseProgress(1200), 1);
  assert.equal(eraseProgress(2000), 1);
});
test("total ring tooltip identifies clockwise segments and excludes center or empty space", () => {
  const bands = [{ time: 1n, name: "New", thick: true }, { time: 3n, name: "Old", thick: false }];
  assert.equal(ringStageAt(bands, 171, 37), "New");
  assert.equal(ringStageAt(bands, 104, 198.5), "Old");
  assert.equal(ringStageAt(bands, 104, 104), null);
  assert.equal(ringStageAt(bands, 104, 0), null);
  assert.equal(ringStageAt([], 171, 37), null);
});

test("clock slide travels in opposite directions and settles at the original center", () => {
  for (const direction of [-1, 1]) {
    const start = slideOffsets(0, 304, direction);
    assert.equal(start.outgoing, 0);
    assert.equal(start.incoming, direction * 304);
    assert.equal(start.done, false);
    const middle = slideOffsets(CLOCK_SLIDE_MS / 2, 304, direction);
    assert.equal(middle.outgoing, -direction * 152);
    assert.equal(middle.incoming, direction * 152);
    assert.equal(middle.done, false);
    const finish = slideOffsets(CLOCK_SLIDE_MS + 100, 304, direction);
    assert.equal(finish.outgoing, -direction * 304);
    assert.equal(finish.incoming, 0);
    assert.equal(finish.done, true);
  }
});

test("financial emoji distinguishes excess, within and near budget", () => {
  assert.equal(financialIcon("dentro do orçamento"), "✔️");
  assert.equal(financialIcon("no limite do orçamento"), "⚠️");
  assert.equal(financialIcon("acima do orçamento"), "❌");
  assert.equal(financialIcon("sem orçamento para comparar"), "");
  assert.equal(financialIcon(""), "");
});

test("financial status uses inclusive 95–105 percent window with exact integer cents", () => {
  for (const [cost, expected] of [
    [94999n, "dentro do orçamento"], [95000n, "no limite do orçamento"],
    [100000n, "no limite do orçamento"], [105000n, "no limite do orçamento"],
    [105001n, "acima do orçamento"]
  ]) assert.equal(financialStatus(100000, cost), expected);
  assert.equal(financialStatus(101, 95n), "dentro do orçamento");
  assert.equal(financialStatus(101, 96n), "no limite do orçamento");
  assert.equal(financialStatus(101, 106n), "no limite do orçamento");
  assert.equal(financialStatus(101, 107n), "acima do orçamento");
  assert.equal(financialStatus(0, 0n), "no limite do orçamento");
  assert.equal(financialStatus(0, 1n), "acima do orçamento");
  assert.equal(financialStatus(null, 1n), "sem orçamento para comparar");
  assert.equal(financialStatus(100, null), "sem orçamento para comparar");
});

test("seven reference colors repeat in stage creation order, including archived and empty stages", () => {
  const expected = ["#ffba4d","#0abfbb","#fe4d84","#a6d946","#29231e","#fdf7c5","#8b41e7"];
  assert.deepEqual(colors, expected);
  const stages = Array.from({length: 16}, (_, i) => ({id: String(i), name: "Stage " + i, archived: i === 1}));
  const totals = new Map(stages.map((s,i) => [s.id, i === 3 ? 0n : 1000n]));
  const bands = clockBands(stages, totals, "15", 100n);
  for (let i = 0; i < stages.length; i++) {
    assert.equal(bands.find(b => b.id === String(i)).color, expected[i % 7]);
  }
  assert.equal(bands[0].id, "15");
  assert.equal(bands[0].thick, true);
});

test("numeric refresh uses the current elapsed sample and exact offsets for all three views", () => {
  assert.equal(CLOCK_DIGIT_REFRESH_MS, 100);
  for (const live of [0, 999, 1000, 1500, 2000, 63421]) {
    assert.equal(clockViewDuration(0, live, 375n, 19625n), BigInt(live));
    assert.equal(clockViewDuration(1, live, 375n, 19625n), BigInt(live) + 375n);
    assert.equal(clockViewDuration(2, live, 375n, 19625n), BigInt(live) + 19625n);
  }
  assert.equal(clockViewDuration(1, 625, 375n, 19625n), 1000n);
  assert.equal(clockViewDuration(2, 375, 375n, 19625n), 20000n);
});
test("100 ms sampling avoids the 750 ms alternating display cadence in a simulated active session", () => {
  function changes(period) {
    const result = [];
    let last = 0n;
    for (let time = 0; time <= 6000; time += period) {
      const seconds = clockViewDuration(0, time, 0n, 0n) / 1000n;
      if (seconds !== last) { result.push(time); last = seconds; }
    }
    return result;
  }
  assert.deepEqual(changes(750), [1500,2250,3000,4500,5250,6000]);
  assert.deepEqual(changes(CLOCK_DIGIT_REFRESH_MS), [1000,2000,3000,4000,5000,6000]);
});

test("clock slide eases in and out symmetrically with gentle endpoints and no overshoot", () => {
  assert.equal(CLOCK_SLIDE_MS, 300);
  const distance = 256;
  const at = fraction => slideOffsets(CLOCK_SLIDE_MS * fraction, distance, 1);
  assert.equal(at(0.25).outgoing, -26.5);
  assert.equal(at(0.75).outgoing, -229.5);
  assert.ok(-at(0.1).outgoing < distance * 0.01);
  assert.ok(at(0.9).incoming < distance * 0.01);
  let previous = 0;
  for (let ms = 0; ms <= CLOCK_SLIDE_MS; ms++) {
    const frame = slideOffsets(ms, distance, 1);
    const moved = -frame.outgoing;
    assert.ok(moved >= previous && moved <= distance);
    assert.ok(Math.abs(frame.incoming + moved - distance) < 1e-9);
    previous = moved;
  }
  assert.equal(at(-1).outgoing, 0);
  assert.equal(at(2).incoming, 0);
});

test("active and inactive tab corners retain fixed pixel geometry when width changes", () => {
  for (const width of [48, 74, 100, 270, 480]) {
    const g = tabGeometry(width);
    assert.equal(g.width, width);
    assert.equal(g.viewBox, "0 0 " + width + " 28");
    assert.equal(g.active, "M 0 27.5 Q 4 27.5 4 23.5 V 5.5 Q 4 0.5 9 0.5 H " +
      (width-9) + " Q " + (width-4) + " 0.5 " + (width-4) + " 5.5 V 23.5 Q " +
      (width-4) + " 27.5 " + width + " 27.5");
    assert.equal(g.inactive, "M 0.5 27 V 5.5 Q 0.5 0.5 5.5 0.5 H " +
      (width-5.5) + " Q " + (width-0.5) + " 0.5 " + (width-0.5) + " 5.5 V 27");
    assert.ok(!g.active.endsWith("Z"));
  }
  assert.equal(tabGeometry(0), null);
  assert.equal(tabGeometry(undefined), null);
  assert.equal(tabGeometry(73.3333).width, 73.333);
});

test("live budget samples include recorded time, freeze on pauses and reject stale sessions", () => {
  assert.equal(BUDGET_REFRESH_MS, 250);
  const sample = (state, elapsedMs, documentId = 7) => ({state, elapsedMs, documentId});
  assert.equal(liveBudgetElapsed(sample("active", 1000), 7, 5000n), 6000n);
  assert.equal(liveBudgetElapsed(sample("active", 1250), 7, 5000n), 6250n);
  assert.equal(liveBudgetElapsed(sample("manual-paused", 1250), 7, 5000n), 6250n);
  assert.equal(liveBudgetElapsed(sample("auto-paused", 1250), 7, 5000n), 6250n);
  assert.equal(liveBudgetElapsed(sample("active", 1500), 7, 5000n), 6500n);
  assert.equal(liveBudgetElapsed(sample("active", 1500, 8), 7, 5000n), null);
  assert.equal(liveBudgetElapsed(sample("stopped", 1500), 7, 5000n), null);
  assert.equal(liveBudgetElapsed(null, 7, 5000n), null);
});

test("successive live budget samples grow the mounted cost bar, and paused samples leave it unchanged", () => {
  const plot = fakePlot();
  // 3600 currency units/hour = 1 unit/second, 100 cents/second.
  const paint = (elapsed, state) => {
    const ms = liveBudgetElapsed({documentId: 7, state, elapsedMs: elapsed}, 7, 3000n);
    const cents = (360000n * ms + 1800000n) / 3600000n;
    return drawBudget(plot, 10000, cents);
  };
  const first = paint(1000, "active");
  const nodes = [...plot.children];
  const later = paint(2000, "active");
  assert.ok(later.costY < first.costY);
  const mutations = plot.mutations;
  assert.equal(paint(2000, "manual-paused").costY, later.costY);
  assert.equal(plot.mutations, mutations);
  assert.ok(paint(3000, "active").costY < later.costY);
  plot.children.forEach((node,i) => assert.equal(node,nodes[i]));
});

test("summary ring thickens and returns smoothly without recreating arcs or moving their centers", () => {
  const plot = fakePlot();
  const bands = [{id:"a",name:"Draft",time:1n,color:colors[0]}, {id:"b",name:"Render",time:3n,color:colors[1]}];
  drawRing(plot,bands);
  const nodes = [...plot.children], paths = nodes.map(n=>n.attributes.d);
  const middle = ringHoverFrame(new Map(), "a", RING_HOVER_MS / 2);
  assert.equal(middle.widths.get("a"), 9.5);
  assert.equal(middle.done,false);
  drawRing(plot,bands,middle.widths);
  assert.equal(nodes[0].attributes["stroke-width"], "9.5");
  assert.equal(nodes[1].attributes["stroke-width"], "5");
  const full = ringHoverFrame(new Map(), "a", RING_HOVER_MS);
  assert.equal(full.widths.get("a"), RING_HOVER_WIDTH);
  drawRing(plot,bands,full.widths);
  assert.equal(nodes[0].attributes["stroke-width"], "14");
  const exit = ringHoverFrame(full.widths, null, RING_HOVER_MS);
  assert.equal(exit.widths.size,0);
  drawRing(plot,bands,exit.widths);
  assert.equal(nodes[0].attributes["stroke-width"],"5");
  plot.children.forEach((node,i)=>{assert.equal(node,nodes[i]);assert.equal(node.attributes.d,paths[i]);});
});
test("hover changes use stable IDs, preserve current width, and recognize expanded geometry", () => {
  const bands = [{id:"a",name:"Same",time:1n}, {id:"b",name:"Same",time:3n}];
  const first = ringHoverFrame(new Map(),"a",100).widths;
  const change = ringHoverFrame(first,"b",0);
  assert.equal(change.widths.get("a"),first.get("a"));
  const middle = ringHoverFrame(first,"b",100);
  assert.ok(middle.widths.get("a") < first.get("a"));
  assert.equal(middle.widths.get("b"),9.5);
  const end = ringHoverFrame(first,"b",Infinity);
  assert.equal(end.widths.size,1);
  assert.equal(end.widths.get("b"),14);
  assert.equal(ringBandAt(bands,104,9.5)?.id,"a");
  assert.equal(ringBandAt(bands,104,204),null);
  assert.equal(ringBandAt(bands,104,204,end.widths)?.id,"b");
  assert.equal(ringBandAt(bands,104,104,end.widths),null);
  assert.equal(ringHoverFrame(end.widths,null,200).widths.size,0);
});

test("history totals reconcile artists, stages, signed manual adjustments and current time", () => {
  const data = {artists:[{id:"a",displayName:"Artist A"},{id:"b",displayName:null}],
    stages:[{id:"s",name:"Draft"},{id:"r",name:"Render",archived:true},{id:"z",name:"Unused"}],
    sessions:[{id:"1",artistId:"a",stageId:"s",elapsedMs:3600000,date:"2026-12-12"},
      {id:"2",artistId:"b",stageId:"s",elapsedMs:1800000,date:"2026-12-14"},
      {id:"3",artistId:"b",stageId:"r",elapsedMs:900000}],
    corrections:[{id:"4",artistId:"a",stageId:"s",deltaMs:-600000,date:"2026-12-13"}]};
  const report=buildHistoryReport(data);
  assert.equal(report.artists[1].name,"Artista 2");
  assert.deepEqual(report.artists.map(a=>a.color),colors.slice(0,2));
  assert.deepEqual(report.rows.map(r=>r.id),["2","4","1","3"]);
  const saved=historyBars(report);
  assert.equal(saved[0].total,5700000n);
  assert.equal(saved[1].total,4800000n);
  assert.equal(saved[2].total,900000n);
  assert.equal(saved[3].total,0n);
  assert.equal(saved[3].segments[0].percent,0);
  const live=historyBars(report,{artistId:"a",stageId:"r",elapsedMs:300000});
  assert.equal(live[0].total,6000000n);
  assert.equal(live[1].total,4800000n);
  assert.equal(live[2].total,1200000n);
  assert.equal(live[2].segments[0].percent,25);
  assert.equal(live[2].segments[1].percent,75);
  assert.equal(historyBars(report)[0].total,5700000n);
});
test("history formats dates without timezone conversion and durations without changing precision",()=>{
  assert.equal(historyDate("2026-12-14"),"14/12/2026");
  assert.equal(historyDate(undefined),"—");
  assert.equal(localRecordDate(new Date(2026,11,14,23,55)),"2026-12-14");
  assert.equal(historyDuration(67020000n),"18h37m");
  assert.equal(historyDuration(-60000n),"−00h01m");
  assert.equal(historyDuration(360000000n),"100h00m");
  assert.equal(historyDuration(59999n),"00h00m");
});
