const { entrypoints, host, versions } = require("uxp");
const { app, core } = require("photoshop");
const { showResizeGripper } = require("./panel.js");
const { makeLifecycleProbe } = require("./lifecycle.js");
const { makePanelObservation } = require("./panel-observation.js");
const { runId } = require("./config.js");

function emit(data) {
  console.log("[PS Time Tracker Host] " + JSON.stringify({ runId, ...data }));
}
const lifecycle = makeLifecycleProbe(require("./config.js"), emit);
const operations = makePanelObservation(lifecycle);
globalThis.psttLifecycle = lifecycle;
globalThis.psttTimer = async (operation, request) => {
  try {
    const result = await operations[operation]();
    emit({ phase: operation, request, result: "PASS", ...result });
  } catch (error) {
    emit({ phase: operation, request, result: "FAIL", reason: error.message.slice(0, 160) });
  }
};
entrypoints.setup({
  plugin: { create: () => emit({ phase: "loaded", openDocuments: app.documents.length }) },
  panels: { hostTest: { async show() {
    emit({ phase: "panel-shown", gripperRequested: await showResizeGripper(core, "hostTest") });
  } } }
});
document.getElementById("probe").addEventListener("click", () => {
  document.getElementById("status").textContent = "Photoshop " + host.version + " · UXP " + versions.uxp;
});
