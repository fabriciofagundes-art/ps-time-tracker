const { test } = require("node:test");
const assert = require("node:assert/strict");
const { drawRing, drawBudget } = require("../plugin/panel-display.js");

function plot(image) {
  assert.match(image.src, /^data:image\/svg\+xml;base64,/);
  return atob(image.src.split(",")[1]);
}

test("the timer draws only colored strokes, including full and partial rings", () => {
  const image = {};
  drawRing(image, [{ time: 1n, color: "#ffbb4d", thick: false }]);
  assert.match(plot(image), /<circle[^>]+fill="none" stroke="#ffbb4d" stroke-width="5"/);
  drawRing(image, [
    { time: 1n, color: "#ffbb4d", thick: false },
    { time: 3n, color: "#0abfbc", thick: true }
  ]);
  const svg = plot(image);
  assert.equal((svg.match(/fill="none"/g) ?? []).length, 2);
  assert.match(svg, /stroke="#0abfbc" stroke-width="14"/);
  assert.doesNotMatch(svg, /<rect/);
});

test("the budget plot paints only the chart marks and keeps the available area transparent", () => {
  const image = {};
  const { budgetY, costY } = drawBudget(image, 350000, 176795n);
  assert.ok(costY > budgetY);
  const svg = plot(image);
  assert.match(svg, /fill="none" stroke="#ff0000"/);
  assert.match(svg, /width="45" height="[^"]+" fill="#458dd9"/);
  assert.match(svg, /width="45" height="[^"]+" fill="#ffbb4d"/);
  assert.doesNotMatch(svg, /<rect x="0" y="0" width="304"/);
});
