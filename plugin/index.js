const photoshop = require("photoshop");
const { app } = photoshop;
const uxp = require("uxp");

const instance = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);

function report(stage) {
  const runtime = uxp.versions.uxp;
  const version = runtime.match(/^(?:uxp-)?(\d+\.\d+\.\d+)(?:-\d+)?$/)?.[1] ?? runtime;
  const status = {
    stage,
    instance,
    photoshop: uxp.host.version,
    uxp: version,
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

let panel;
function showPanel() {
  report("panel-show");
  if (!panel) {
    try {
      panel = require("./panel.js").mountPanel({ photoshop, xmp: uxp.xmp, cache: window.localStorage });
    } catch (error) { document.getElementById("error").textContent = error.message; }
  }
}

uxp.entrypoints.setup({
  plugin: { create: () => report("plugin-load"), destroy: () => panel?.dispose() },
  panels: { diagnostics: { show: showPanel } }
});

document.getElementById("probe").addEventListener("click", () => report("manual-probe"));
