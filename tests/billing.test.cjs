const { test } = require("node:test");
const assert = require("node:assert/strict");
const { estimateProject, parseAmount, decimalAmount } = require("../plugin/core/billing.js");

test("financial inputs use exact cents and accept comma or period decimals", () => {
  assert.equal(parseAmount(" 75,13 "), 7513);
  assert.equal(parseAmount("0"), 0);
  assert.equal(parseAmount("12.3"), 1230);
  assert.equal(decimalAmount(parseAmount("12.3")), "12,30");
  assert.equal(parseAmount(" "), null);
  for (const invalid of ["-1", "1e2", "1,001", "1.000,00", "90071992547409,92"]) {
    assert.throws(() => parseAmount(invalid), /duas casas/);
  }
});

test("project estimate multiplies total time once and detects all three budget outcomes", () => {
  const budget = { hourlyCents: 8000, budgetCents: 100000 };
  assert.deepEqual(estimateProject(budget, 36_000_000n), { costCents: 80000n, balanceCents: 20000n });
  assert.deepEqual(estimateProject(budget, 45_000_000n), { costCents: 100000n, balanceCents: 0n });
  assert.deepEqual(estimateProject(budget, 54_000_000n), { costCents: 120000n, balanceCents: -20000n });
  assert.deepEqual(estimateProject({ hourlyCents: 100, budgetCents: 0 }, 18_000n),
    { costCents: 1n, balanceCents: -1n });
});

test("blank fields stay unset and large project estimates retain exact cents", () => {
  assert.deepEqual(estimateProject({ hourlyCents: null, budgetCents: 0 }, 3_600_000n),
    { costCents: null, balanceCents: null });
  assert.deepEqual(estimateProject({ hourlyCents: 0, budgetCents: null }, 3_600_000n),
    { costCents: 0n, balanceCents: null });
  const { costCents } = estimateProject({ hourlyCents: Number.MAX_SAFE_INTEGER, budgetCents: null }, 7_200_000n);
  assert.equal(decimalAmount(costCents), "180143985094819,82");
});
