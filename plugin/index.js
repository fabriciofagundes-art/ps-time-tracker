const { app } = require("photoshop");
const uxp = require("uxp");

const instance = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);

function report(stage) {
  const status = {
    stage,
    instance,
    photoshop: app.version,
    uxp: uxp.versions.uxp,
    openDocuments: app.documents.length,
    xmpAvailable: typeof uxp.xmp?.XMPMeta === "function"
  };
  const line = "[PS Time Tracker] " + JSON.stringify(status);
  console.log(line);
  const output = document.getElementById("status");
  if (output) {
    output.textContent = line;
  }
}

uxp.entrypoints.setup({
  plugin: { create: () => report("plugin-load") },
  panels: { diagnostics: { show: () => report("panel-show") } }
});

document.getElementById("probe").addEventListener("click", () => report("manual-probe"));
