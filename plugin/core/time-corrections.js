const MAX_REASON = 200;

function validateCorrection(deltaMs, reason) {
  if (!Number.isSafeInteger(deltaMs) || deltaMs === 0) {
    throw new Error("A correção precisa ter uma duração maior que zero.");
  }
  if (typeof reason !== "string" || !reason || reason.length > MAX_REASON || reason.trim() !== reason) {
    throw new Error("Informe um motivo de até " + MAX_REASON + " caracteres.");
  }
}

function validateCorrectedBalances(sessions, corrections) {
  const totals = new Map();
  for (const { artistId, stageId, elapsedMs } of sessions) {
    const key = JSON.stringify([artistId, stageId]);
    totals.set(key, (totals.get(key) ?? 0n) + BigInt(elapsedMs));
  }
  for (const { artistId, stageId, deltaMs } of corrections) {
    const key = JSON.stringify([artistId, stageId]);
    const next = (totals.get(key) ?? 0n) + BigInt(deltaMs);
    if (next < 0n) throw new Error("A correção excede o tempo registrado para este artista nesta etapa.");
    totals.set(key, next);
  }
}

function recordedTime({ sessions, corrections = [] }) {
  const tracked = sessions.reduce((total, { elapsedMs }) => total + BigInt(elapsedMs), 0n);
  return corrections.reduce((total, { deltaMs }) => total + BigInt(deltaMs), tracked);
}

function parseCorrectionDuration(text) {
  const match = /^(\d+):([0-5]\d)(?::([0-5]\d)(?:[,.](\d{1,3}))?)?$/.exec(text.trim());
  if (match) {
    const [, hours, minutes, seconds = "0", fraction = ""] = match;
    const milliseconds = ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
      + Number(fraction.padEnd(3, "0"));
    if (Number.isSafeInteger(milliseconds) && milliseconds > 0) return milliseconds;
  }
  throw new Error("Informe a duração no formato hh:mm ou hh:mm:ss, por exemplo 00:15.");
}

module.exports = { validateCorrection, validateCorrectedBalances, recordedTime, parseCorrectionDuration };
