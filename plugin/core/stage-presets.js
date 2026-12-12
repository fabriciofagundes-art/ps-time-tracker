const { readTrackingPolicy } = require("./timer.js");

const key = "pstt.stage-presets.v1";
const normalized = (name) => name.toLowerCase();

function label(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Informe um nome para o preset e suas etapas.");
  return value.trim();
}

function presetFrom(name, stages) {
  if (!Array.isArray(stages) || !stages.length) throw new Error("O preset precisa de pelo menos uma etapa.");
  return {
    name: label(name),
    stages: stages.map(({ name: stageName, policy }) => ({ name: label(stageName), policy: readTrackingPolicy(policy) }))
  };
}

function openStagePresets(cache) {
  function list() {
    const text = cache.getItem(key);
    if (text === null || text === undefined) return [];
    const saved = JSON.parse(text);
    if (!Array.isArray(saved)) throw new Error("Não foi possível ler os presets locais.");
    return saved.map(({ name, stages }) => presetFrom(name, stages));
  }

  return {
    list,
    save(name, stages) {
      const preset = presetFrom(name, stages.filter((stage) => !stage.archived));
      const presets = list();
      if (presets.some((item) => normalized(item.name) === normalized(preset.name))) {
        throw new Error("Já existe um preset com esse nome.");
      }
      cache.setItem(key, JSON.stringify([...presets, preset]));
    },
    remove(name) {
      cache.setItem(key, JSON.stringify(list().filter((item) => item.name !== name)));
    }
  };
}

function stagesToAdd(preset, currentStages) {
  const counts = new Map();
  for (const { name } of currentStages) {
    const key = normalized(name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // Match repeated names by occurrence so applying the same preset twice is idempotent.
  return preset.stages.filter(({ name }) => {
    const key = normalized(name);
    const remaining = counts.get(key) ?? 0;
    if (remaining === 0) return true;
    counts.set(key, remaining - 1);
    return false;
  });
}

module.exports = { openStagePresets, stagesToAdd };
