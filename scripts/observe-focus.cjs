const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");

async function observeFocus(version, seconds = 45, includeTaskbar = false) {
  if (!/^\d+\.\d+\.\d+$/.test(version || "")) throw new Error("Pass the connected Photoshop version.");
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) throw new Error("Choose a duration of 5 to 300 seconds.");
  const root = path.join(__dirname, "..");
  process.chdir(path.join(root, "plugin"));
  const { UDTApplication, CoreHelpers } = require(path.join(root,
    ".local/uxp-cli-1.2.0/node_modules/@adobe/uxp-devtools-core"));
  const session = CoreHelpers.PluginSession.createFromRcFile();
  if (session?.pluginInfo?.id !== "org.pstimetracker.development"
      || !session.sessions.some(({ app }) => app.id === "PS" && app.version === version)) {
    throw new Error("Load the development panel in this Photoshop version first.");
  }
  UDTApplication.createInstance({});
  const targets = await UDTApplication.instance().client.executePluginCommand("debugPlugin", session, { apps: ["PS@" + version] });
  const endpoint = new URL(targets[0]?.cdtDebugWsUrl?.replace(/^ws=/, "ws://"));
  if (targets.length !== 1 || endpoint.protocol !== "ws:"
      || !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
      || endpoint.username || endpoint.password || !endpoint.pathname.startsWith("/socket/cdt/")) {
    throw new Error("Expected one local Adobe debugger.");
  }
  const request = randomUUID();
  const prefix = "[PS Time Tracker Focus] ";
  let windowProbe;
  let probeResult;
  try {
    await new Promise((resolve, reject) => {
      const socket = new WebSocket(endpoint);
      let sent = false;
      let completed = false;
      const timeout = setTimeout(() => { socket.close(); reject(new Error("Focus observation timed out.")); }, seconds * 1000 + 15000);
      socket.addEventListener("open", () => socket.send(JSON.stringify({ id: 1, method: "Runtime.enable" })));
      socket.addEventListener("message", ({ data }) => {
        const message = JSON.parse(data);
        const context = message.params?.context;
        if (!sent && message.method === "Runtime.executionContextCreated"
            && context?.name === "PS Time Tracker Dev" && context?.auxData?.isDefault) {
          sent = true;
          socket.send(JSON.stringify({ id: 2, method: "Runtime.evaluate", params: {
            contextId: context.id, expression: "(" + capture.toString() + ")(" + JSON.stringify(request) + "," + seconds + "); true"
          } }));
        }
        if (message.method !== "Runtime.consoleAPICalled") return;
        for (const { value } of message.params.args) {
          if (typeof value !== "string" || !value.startsWith(prefix)) continue;
          const record = JSON.parse(value.slice(prefix.length));
          if (record.request !== request) continue;
          console.log(value);
          if (record.phase === "ready" && includeTaskbar && !windowProbe) {
            windowProbe = spawn("pwsh.exe", ["-NoProfile", "-NonInteractive", "-File",
              path.join(__dirname, "observe-taskbar.ps1"), "-Seconds", String(seconds)],
            { windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
            probeResult = new Promise((done) => {
              windowProbe.once("error", () => done(false));
              windowProbe.once("exit", (code) => done(code === 0));
            });
          }
          if (record.phase === "finished" || record.phase === "error") {
            completed = true;
            clearTimeout(timeout);
            socket.close();
            if (record.phase === "error") reject(new Error("Focus observer failed or cleanup was incomplete."));
            else resolve();
          }
        }
      });
      socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Local debugger connection failed.")); });
      socket.addEventListener("close", () => {
        clearTimeout(timeout);
        if (!completed) reject(new Error("Debugger disconnected before observer cleanup was confirmed."));
      });
    });
    if (includeTaskbar && !(await probeResult)) throw new Error("Windows frame observation failed.");
  } finally {
    if (windowProbe && windowProbe.exitCode === null) windowProbe.kill();
  }
}

// Executed by the Adobe debugger. Observe only UI state, with no document access.
async function capture(request, seconds) {
  const core = require("photoshop").core;
  const prefix = "[PS Time Tracker Focus] ";
  const started = Date.now();
  const cleanup = [];
  let count = 0;
  let failed = false;
  function emit(phase, details = {}) {
    const at = Date.now();
    console.log(prefix + JSON.stringify({ request, phase, at, ms: at - started, ...details }));
  }
  function record(group, event, descriptor) {
    if (count++ >= 100) return;
    const flags = {};
    for (const key of Object.keys(descriptor || {})) {
      if (typeof descriptor[key] === "boolean") flags[key] = descriptor[key];
    }
    emit("event", { group, event, flags });
  }
  try {
    for (const [group, events] of [
      ["OS", ["activationChanged"]],
      ["UI", ["activationChanged", "minimizeAppWindow", "userIdle", "panelVisibilityChanged"]]
    ]) {
      const listener = (event, descriptor) => record(group, event, descriptor);
      await core.addNotificationListener(group, events, listener);
      cleanup.push(() => core.removeNotificationListener(group, events, listener));
    }
    for (const [target, event] of [[window, "focus"], [window, "blur"], [document, "visibilitychange"]]) {
      const listener = () => record("panel", event);
      target.addEventListener(event, listener);
      cleanup.push(() => target.removeEventListener(event, listener));
    }
    // A delayed callback can make a delivered focus change look later than the Windows transition.
    // Use this only as a test observation. A busy Photoshop operation can also delay callbacks.
    let previous = Date.now();
    const heartbeat = setInterval(() => {
      const at = Date.now();
      if (at - previous > 1000) emit("callback-gap", { gapMs: at - previous });
      previous = at;
    }, 250);
    cleanup.push(() => clearInterval(heartbeat));
    emit("ready");
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  } catch {
    failed = true;
  } finally {
    const results = await Promise.allSettled(cleanup.map((remove) => remove()));
    emit(failed || results.some((result) => result.status === "rejected") ? "error" : "finished");
  }
}

observeFocus(process.argv[2], process.argv[3] === undefined ? 45 : Number(process.argv[3]), process.argv[4] === "--taskbar")
  .catch((error) => { console.error(error.message); process.exitCode = 1; });
