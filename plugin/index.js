const photoshop = require("photoshop");
const { app } = photoshop;
const uxp = require("uxp");
const { observePrivacyCloses } = require("./host/close-privacy.js");
const { createWorkLogXmp } = require("./storage/work-log-xmp.js");
const { reviewAfterNativeClose, cancelPrivacyChoice } = require("./privacy-dialog.js");
const { readPsdWorkLog } = require("./storage/import-psd.js");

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
let privacyObserver;
let privacyReady;
function target(id) {
  return Array.from(app.documents).find((doc) => doc.id === id);
}
function ensurePanel() {
  if (!panel) {
    const { mountPanel } = require("./panel.js");
    panel = mountPanel({
      photoshop, xmp: uxp.xmp, cache: window.localStorage,
      async chooseImport() {
        const file = await uxp.storage.localFileSystem.getFileForOpening({ types: ["psd"] });
        return file ? readPsdWorkLog(file, uxp) : null;
      },
      closePrivacy: {
        mark: (id) => privacyObserver?.mark(id),
        cleared: (id) => privacyObserver?.cleared(id),
        closeWithDisclosure: (id, close) => privacyObserver ? privacyObserver.closeWithDisclosure(id, close) : close()
      }
    });
  }
  return panel;
}

async function warnAfterClose() {
  try {
    const result = await reviewAfterNativeClose(photoshop, (id) => ensurePanel().reviewReopened(id));
    if (result === "removed") await app.showAlert("Dados do tracker apagados do documento aberto. Salve o PSD antes de compartilhar.");
  } catch {
    await app.showAlert("Antes de compartilhar, reabra o PSD e use Fechar com privacidade no painel do PS Time Tracker.");
  }
}

function showPanel() {
  report("panel-show");
  try {
    ensurePanel();
    void require("./panel.js").showResizeGripper(photoshop.core, "diagnostics");
  } catch (error) { document.getElementById("error").textContent = error.message; }
}

uxp.entrypoints.setup({
  plugin: {
    create() {
      report("plugin-load");
      privacyReady = observePrivacyCloses(photoshop, (documentId) =>
        createWorkLogXmp({ photoshop, xmp: uxp.xmp, documentId, requireDocument: target }).privacyStatus(), warnAfterClose)
        .then((observer) => { privacyObserver = observer; })
        .catch(() => { console.warn("[PS Time Tracker] Native close privacy alerts are unavailable."); });
    },
    async destroy() {
      await privacyReady;
      cancelPrivacyChoice();
      try { await panel?.dispose(); }
      finally { await privacyObserver?.dispose(); }
    }
  },
  panels: { diagnostics: { show: showPanel } }
});

document.getElementById("probe").addEventListener("click", () => report("manual-probe"));
