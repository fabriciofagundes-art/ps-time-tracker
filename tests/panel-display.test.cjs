const { test } = require("node:test");
const assert = require("node:assert/strict");
const { colors, clockBands, drawRing, drawBudget, eraseProgress, ringStageAt, slideOffsets, CLOCK_SLIDE_MS, financialIcon } = require("../plugin/panel-display.js");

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

test("financial emoji distinguishes excess from within or exactly at budget", () => {
  assert.equal(financialIcon("dentro do orçamento"), "✔️");
  assert.equal(financialIcon("no limite do orçamento"), "✔️");
  assert.equal(financialIcon("acima do orçamento"), "❌");
  assert.equal(financialIcon("sem orçamento para comparar"), "");
  assert.equal(financialIcon(""), "");
});
