const { test } = require("node:test");
const assert = require("node:assert/strict");
const { billingTotals, parseRate, decimalAmount } = require("../plugin/core/billing.js");

test("hourly rates accept decimal input without floating-point conversion", () => {
  assert.deepEqual(parseRate("BRL", " 75,13 "), { currency: "BRL", centsPerHour: 7513 });
  assert.deepEqual(parseRate("USD", "0"), { currency: "USD", centsPerHour: 0 });
  assert.deepEqual(parseRate("USD", "12.3"), { currency: "USD", centsPerHour: 1230 });
  assert.equal(parseRate("BRL", " "), null);
  for (const invalid of ["-1", "1e2", "1,001", "1.000,00", "90071992547409,92"]) {
    assert.throws(() => parseRate("BRL", invalid), /valor por hora/);
  }
  assert.throws(() => parseRate("EUR", "30"), /valor por hora/);
});

test("totals round once per currency and preserve exact cents for large values", () => {
  const brl = parseRate("BRL", "1");
  const usd = parseRate("USD", "90");
  const totals = billingTotals([
    { elapsedMs: 18_000, rate: brl },
    { elapsedMs: 18_000, rate: brl },
    { elapsedMs: 1_800_000, rate: usd },
    { elapsedMs: 1_800_000 },
    { elapsedMs: 3_600_000, rate: { currency: "USD", centsPerHour: Number.MAX_SAFE_INTEGER } }
  ]);
  assert.deepEqual(totals, [{ currency: "BRL", cents: 1n }, { currency: "USD", cents: 9007199254745491n }]);
  assert.equal(decimalAmount(totals[0].cents), "0,01");
  assert.equal(decimalAmount(totals[1].cents), "90071992547454,91");
});
