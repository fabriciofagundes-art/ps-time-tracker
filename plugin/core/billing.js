const currencies = ["BRL", "USD"];
const hourInMs = 3600000n;

function readRate(rate) {
  if (!rate || !currencies.includes(rate.currency)
      || !Number.isSafeInteger(rate.centsPerHour) || rate.centsPerHour < 0) {
    throw new TypeError("Invalid hourly rate.");
  }
  return { currency: rate.currency, centsPerHour: rate.centsPerHour };
}

function parseRate(currency, input) {
  const text = input.trim();
  if (text === "") return null;
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(text);
  if (match) {
    const centsPerHour = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
    if (currencies.includes(currency) && Number.isSafeInteger(centsPerHour)) {
      return { currency, centsPerHour };
    }
  }
  throw new Error("Informe um valor por hora válido, com até duas casas decimais.");
}

function billingTotals(sessions) {
  const numerators = new Map();
  for (const { rate, elapsedMs } of sessions) {
    if (!rate) continue;
    const share = BigInt(rate.centsPerHour) * BigInt(elapsedMs);
    numerators.set(rate.currency, (numerators.get(rate.currency) ?? 0n) + share);
  }
  return currencies.filter((currency) => numerators.has(currency)).map((currency) => ({
    currency,
    cents: (numerators.get(currency) + hourInMs / 2n) / hourInMs
  }));
}

function decimalAmount(cents) {
  const value = String(cents).padStart(3, "0");
  return value.slice(0, -2) + "," + value.slice(-2);
}

module.exports = { readRate, parseRate, billingTotals, decimalAmount };
