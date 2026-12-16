const path = require("node:path");
const { randomUUID } = require("node:crypto");

async function readLogs(version, runId, command) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
    throw new Error("Pass the exact Photoshop version listed by scripts/uxp.ps1 Apps.");
  }
  const root = path.join(__dirname, "..");
  if (runId && !/^run-[0-9a-f]{32}$/.test(runId)) throw new Error("Invalid host run ID.");
  const plugin = runId ? path.join(root, "sandbox", runId, "plugin") : path.join(root, "plugin");
  const prefix = runId ? "[PS Time Tracker Host] " : "[PS Time Tracker] ";
  process.chdir(plugin); // Adobe's client reads .uxprc from the current directory.
  const request = JSON.stringify(randomUUID());
  const commands = {
    "--start": 'document.getElementById("run").click(); true',
    "--watch": "globalThis.psttLifecycle.start(" + request + "); true",
    "--status": "globalThis.psttLifecycle.status(" + request + "); true",
    "--stop": "globalThis.psttLifecycle.stop(" + request + "); true",
    "--focus": "globalThis.psttLifecycle.probeFocus(" + request + "); true"
  };
  const audioOperations = ["show","native","web","preview-native","preview-web","unlock","stop","begin","tracker","pomodoro","toggle","restart","skip","settings","apply","preview-focus","preview-break","mute","finish","close"];
  for (const op of audioOperations) {
    commands["--audio-" + op] = "globalThis.psttAudio(" + JSON.stringify(op) + "," + request + "); true";
  }
  const timerOperations = {
    "--panel-cleanup": "panelCleanup",
    "--panel-layout": "panelLayout",
    "--panel-preview-budget": "panelPreviewBudget",
    "--panel-keep": "panelKeep",
    "--panel-copy": "panelCopy",
    "--panel-correct-time": "panelCorrectTime",
    "--panel-verify-corrections": "panelVerifyCorrections",
    "--panel-import": "panelImport",
    "--panel-erase": "panelErase",
    "--panel-verify-erase": "panelVerifyErase",
    "--panel-watch-privacy": "panelWatchPrivacy",
    "--panel-close-warning": "panelCloseWarning",
    "--panel-choose-reopen": "panelChooseReopen",
    "--panel-confirm-reopened": "panelConfirmReopened",
    "--panel-preview-delivery": "panelPreviewDelivery",
    "--panel-save-delivery": "panelSaveDelivery",
    "--panel-connect": "panelConnect",
    "--panel-first": "panelFirst",
    "--panel-next": "panelNext",
    "--panel-recover": "panelRecover",
    "--storage-write": "storageWrite",
    "--storage-recover": "storageRecover",
    "--storage-verify": "storageVerify",
    "--timer-focus-start": "focusStart",
    "--timer-focus-sample": "focusSample",
    "--timer-connect": "connect",
    "--timer-free": "exerciseFree",
    "--timer-switch": "exerciseSwitch",
    "--timer-reactivate": "exerciseReactivation",
    "--timer-finish": "finish"
  };
  if (Object.hasOwn(timerOperations, command)) {
    commands[command] = "globalThis.psttTimer(" + JSON.stringify(timerOperations[command])
      + "," + request + "); true";
  }
  if (command !== undefined && (!Object.hasOwn(commands, command) || !runId)) {
    throw new Error("Only a prepared synthetic run can be started.");
  }
  const { id, name } = require(path.join(plugin, "manifest.json"));
  if (runId && id !== "org.pstimetracker.hosttest") throw new Error("Unexpected host-test plugin.");
  const { UDTApplication, CoreHelpers } = require(path.join(
    root, ".local/uxp-cli-1.2.0/node_modules/@adobe/uxp-devtools-core"
  ));
  const session = CoreHelpers.PluginSession.createFromRcFile();
  if (session.pluginInfo.id !== id
      || !session.sessions.some(({ app }) => app.id === "PS" && app.version === version)) {
    throw new Error("Load the project plugin into this version of Photoshop first.");
  }

  UDTApplication.createInstance({});
  const targets = await UDTApplication.instance().client.executePluginCommand(
    "debugPlugin", session, { apps: ["PS@" + version] }
  );
  const debugUrl = targets[0]?.cdtDebugWsUrl?.replace(/^ws=/, "ws://");
  const endpoint = debugUrl && new URL(debugUrl);
  if (targets.length !== 1 || endpoint?.protocol !== "ws:"
      || !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
      || endpoint.username || endpoint.password || !endpoint.pathname.startsWith("/socket/cdt/")) {
    throw new Error("Adobe did not return a single local plugin debugger target.");
  }

  const markers = await new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    const markers = new Set();
    let started = false;
    let sent = false;
    let received = false;
    const longCommand = command?.startsWith("--audio-") || command === "--storage-write" || command?.startsWith("--panel-");
    const timeoutMs = ["--panel-save-delivery", "--panel-import"].includes(command) ? 120000 : longCommand ? 35000 : 2000;
    const timeout = setTimeout(() => {
      socket.close();
      if (command && !started && !received) reject(new Error("The plugin did not acknowledge the start command."));
      else if (!markers.size) reject(new Error("No project markers received from Photoshop."));
      else resolve([...markers]);
    }, timeoutMs);
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ id: 1, method: "Runtime.enable" }));
    });
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      const context = message.params?.context;
      if (command && !sent && message.method === "Runtime.executionContextCreated"
          && context?.name === name && context?.auxData?.isDefault === true) {
        sent = true;
        socket.send(JSON.stringify({
          id: 2,
          method: "Runtime.evaluate",
          params: {
            contextId: context.id,
            expression: commands[command],
            returnByValue: true
          }
        }));
      }
      if (message.id === 2) {
        started = message.result?.result?.value === true;
        if (received && started && longCommand) socket.close();
      }
      if (message.method !== "Runtime.consoleAPICalled") return;
      for (const { value } of message.params.args) {
        if (typeof value === "string" && value.startsWith(prefix) && !markers.has(value)) {
          markers.add(value);
          if (longCommand && JSON.parse(value.slice(prefix.length)).request === JSON.parse(request)) {
            received = true;
            socket.close();
          }
        }
      }
    });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Could not connect to the local plugin debugger."));
    });
    socket.addEventListener("close", () => {
      clearTimeout(timeout);
      if (markers.size && (!command || started || received)) resolve([...markers]);
      else reject(new Error("Plugin debugger closed before reporting any markers."));
    });
  });
  if (runId) {
    const requestId = JSON.parse(request);
    if (command && command !== "--start" && !markers.some((line) =>
      JSON.parse(line.slice(prefix.length)).request === requestId
    )) throw new Error("The Photoshop test did not report this command.");
    const currentOnly = command?.startsWith("--audio-") || command === "--status" || Object.hasOwn(timerOperations, command);
    for (const line of markers) {
      const event = JSON.parse(line.slice(prefix.length));
      if (event.runId === runId && (!currentOnly || event.request === requestId)) {
        console.log(line);
        if (currentOnly && event.result === "FAIL") process.exitCode = 1;
      }
    }
    return;
  }
  // UXP replays the old console buffer after reload. Keep this load and its panel markers.
  const start = markers.findLastIndex((line) => line.startsWith('[PS Time Tracker] {"stage":"plugin-load",'));
  if (start === -1) throw new Error("The debugger did not report a development plugin load.");
  for (const line of markers.slice(start)) console.log(line);
}

readLogs(process.argv[2], process.argv[3], process.argv[4]).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
