const path = require("node:path");
const { randomUUID } = require("node:crypto");

async function observeFocus(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version || "")) throw new Error("Pass the connected Photoshop version.");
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
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    let sent = false;
    let completed = false;
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Focus observation timed out.")); }, 55000);
    socket.addEventListener("open", () => socket.send(JSON.stringify({ id: 1, method: "Runtime.enable" })));
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      const context = message.params?.context;
      if (!sent && message.method === "Runtime.executionContextCreated"
          && context?.name === "PS Time Tracker Dev" && context?.auxData?.isDefault) {
        sent = true;
        socket.send(JSON.stringify({ id: 2, method: "Runtime.evaluate", params: {
          contextId: context.id, expression: "(" + capture.toString() + ")(" + JSON.stringify(request) + "); true"
        } }));
      }
      if (message.method !== "Runtime.consoleAPICalled") return;
      for (const { value } of message.params.args) {
        if (typeof value !== "string" || !value.startsWith(prefix)) continue;
        const record = JSON.parse(value.slice(prefix.length));
        if (record.request !== request) continue;
        console.log(value);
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
}

// Executed by the Adobe debugger. Observe only UI state, with no document access.
async function capture(request) {
  const core = require("photoshop").core;
  const prefix = "[PS Time Tracker Focus] ";
  const started = Date.now();
  const cleanup = [];
  let count = 0;
  let failed = false;
  function emit(phase, details = {}) {
    console.log(prefix + JSON.stringify({ request, phase, ms: Date.now() - started, ...details }));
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
    emit("ready");
    await new Promise((resolve) => setTimeout(resolve, 45000));
  } catch {
    failed = true;
  } finally {
    const results = await Promise.allSettled(cleanup.map((remove) => remove()));
    emit(failed || results.some((result) => result.status === "rejected") ? "error" : "finished");
  }
}

observeFocus(process.argv[2]).catch((error) => { console.error(error.message); process.exitCode = 1; });
