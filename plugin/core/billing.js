const currencies = ["BRL", "USD"];
const hourInMs = 3600000n;

function isAmount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isLegacyRate(rate) {
  return currencies.includes(rate.currency) && isAmount(rate.centsPerHour);
}

function parseAmount(input) {
  const text = input.trim();
  if (text === "") return null;
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(text);
  if (match) {
    const cents = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
    if (isAmount(cents)) return cents;
  }
  throw new Error("Informe um valor não negativo com até duas casas decimais.");
}

function estimateProject({ hourlyCents, budgetCents }, elapsedMs) {
  const costCents = hourlyCents === null ? null : (BigInt(hourlyCents) * BigInt(elapsedMs) + hourInMs / 2n) / hourInMs;
  const balanceCents = budgetCents === null || costCents === null ? null : BigInt(budgetCents) - costCents;
  return { costCents, balanceCents };
}

function decimalAmount(cents) {
  const value = String(cents).padStart(3, "0");
  return value.slice(0, -2) + "," + value.slice(-2);
}

module.exports = { isAmount, isLegacyRate, parseAmount, estimateProject, decimalAmount };
