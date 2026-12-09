const path = require("node:path");

async function readLogs(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
    throw new Error("Pass the exact Photoshop version listed by scripts/uxp.ps1 Apps.");
  }
  const root = path.join(__dirname, "..");
  const plugin = path.join(root, "plugin");
  process.chdir(plugin); // Adobe's client reads .uxprc from the current directory.
  const { id } = require(path.join(plugin, "manifest.json"));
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
    const timeout = setTimeout(() => {
      socket.close();
      if (!markers.size) reject(new Error("No project markers received from Photoshop."));
      else resolve([...markers]);
    }, 2000);
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ id: 1, method: "Runtime.enable" }));
    });
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      if (message.method !== "Runtime.consoleAPICalled") return;
      for (const { value } of message.params.args) {
        if (typeof value === "string" && value.startsWith("[PS Time Tracker] ") && !markers.has(value)) {
          markers.add(value);
        }
      }
    });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Could not connect to the local plugin debugger."));
    });
    socket.addEventListener("close", () => {
      clearTimeout(timeout);
      if (markers.size) resolve([...markers]);
      else reject(new Error("Plugin debugger closed before reporting any markers."));
    });
  });
  // UXP replays the old console buffer after reload. Keep this load and its panel markers.
  const start = markers.findLastIndex((line) => line.startsWith('[PS Time Tracker] {"stage":"plugin-load",'));
  if (start === -1) throw new Error("The debugger did not report a development plugin load.");
  for (const line of markers.slice(start)) console.log(line);
}

readLogs(process.argv[2]).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
