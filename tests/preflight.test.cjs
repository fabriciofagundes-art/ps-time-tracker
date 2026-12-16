const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const plugin = path.join(__dirname, "../plugin");
const manifest = JSON.parse(fs.readFileSync(path.join(plugin, "manifest.json"), "utf8"));
const source = fs.readFileSync(path.join(plugin, "index.js"), "utf8");

test("the development panel requests file selection without full filesystem or network permissions", () => {
  assert.equal(manifest.manifestVersion, 5);
  assert.equal(manifest.host.app, "PS");
  assert.deepEqual(manifest.requiredPermissions, { localFileSystem: "request",
    webview: {allow:"yes", domains:[], allowLocalRendering:"yes", enableMessageBridge:"localOnly"} });
  const html = fs.readFileSync(path.join(plugin, manifest.main), "utf8");
  assert.match(html, /src="index\.js"/);
  const controls = html.slice(0, html.indexOf("<dialog"));
  assert.deepEqual([...controls.matchAll(/<div\b(?=[^>]*\brole="(?:button|tab)")(?=[^>]*\bid="([^"]+)")[^>]*>/g)]
    .map(([, id]) => id), [
    "tab-tracker", "tab-history", "tab-budget", "tab-pomodoro",
    "start", "import-record", "apply-correction", "cancel-correction",
    "clock-previous", "clock-next", "pause", "resume", "stop",
    "continue-stage", "new-stage", "adjust-time", "erase-record",
    "pomodoro-toggle", "pomodoro-skip", "pomodoro-restart", "pomodoro-reset", "pomodoro-settings",
    "pomodoro-preview-focus", "pomodoro-preview-break", "pomodoro-apply", "pomodoro-cancel"
  ]);
  assert.doesNotMatch(controls, /<sp-button|id="apply-billing"|id="remember"/);
  assert.match(html, /id="history-records" role="table"/);
  assert.match(html, /id="pomodoro-sound-host"/);
});

test("the probe reports the host and count without reading document identities", () => {
  let entrypoints;
  const log = [];
  const documents = new Proxy({ length: 0 }, {
    get(target, property) {
      assert.equal(property, "length");
      return target.length;
    }
  });

  vm.runInNewContext(source, {
    require(name) {
      if (name === "uxp") {
        return {
          host: { version: "27.11.2" },
          versions: { uxp: "uxp-9.4.1-0" },
          xmp: { XMPMeta: function XMPMeta() {} },
          entrypoints: { setup: (entries) => { entrypoints = entries; } }
        };
      }
      if (name === "./panel.js") return { mountPanel: () => ({}), showResizeGripper: () => {} };
      if (name === "./host/close-privacy.js") return { observePrivacyCloses: async () => ({}) };
      if (["./storage/work-log-xmp.js", "./storage/import-psd.js", "./privacy-dialog.js"].includes(name)) return {};
      assert.equal(name, "photoshop");
      return { app: { documents } };
    },
    console: { log: (line) => log.push(line) },
    window: { localStorage: {} },
    document: {}
  }, { filename: "plugin/index.js" });

  entrypoints.plugin.create();
  entrypoints.panels[manifest.entrypoints[0].id].show();
  const prefix = "[PS Time Tracker] ";
  const evidence = log.map((line) => {
    assert.ok(line.startsWith(prefix));
    return JSON.parse(line.slice(prefix.length));
  });
  assert.deepEqual(evidence.map((item) => item.stage), ["plugin-load", "panel-show"]);
  for (const { stage, instance, ...details } of evidence) {
    assert.ok(instance);
    assert.equal(instance, evidence[0].instance);
    assert.deepEqual(details, {
      photoshop: "27.11.2", uxp: "9.4.1", openDocuments: 0, xmpAvailable: true
    });
  }
});
