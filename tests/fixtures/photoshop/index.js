const { action, app, core } = require("photoshop");
const { entrypoints, host, storage, versions, xmp } = require("uxp");
const { createXmpAdapter } = require("./xmp.js");
const { assertEmpty, createDocumentGuard, samePath } = require("./safety.js");
const config = require("./config.js");
const { makeLifecycleProbe } = require("./lifecycle.js");

const events = ["open", "close", "select", "make"];
const prefix = "[PS Time Tracker Host] ";
let running = false;

function emit(data) {
  console.log(prefix + JSON.stringify({ runId: config.runId, ...data }));
}

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function eventDocumentId(descriptor) {
  const id = descriptor?.documentID;
  if (Number.isSafeInteger(id)) return id;
  if (Array.isArray(id) && id.length === 1 && Number.isSafeInteger(id[0])) return id[0];
  const reference = descriptor?._target?.find?.((item) => item._ref === "document");
  return Number.isSafeInteger(reference?._id) ? reference._id : undefined;
}

async function exercise(folder, evidence) {
  const guard = createDocumentGuard(app);
  const adapter = createXmpAdapter(action, xmp);
  const openIds = new Set();
  const fixtureIds = new Map();
  const notifications = [];

  for (const label of ["a", "b"]) {
    const title = config.runId + "-" + label;
    const file = await folder.createFile(title + ".psd", { overwrite: false });
    const path = config.fixtures + "\\" + title + ".psd";
    requireCheck(file.isFile && samePath(file.nativePath, path), "The fixture entry is outside the approved folder.");
    evidence.fixtures.push({ label, title, file, path });
  }

  function capture(event, descriptor) {
    if (notifications.length >= 80) return;
    notifications.push({ event, id: eventDocumentId(descriptor) });
  }

  await action.addNotificationListener(events, capture);
  try {
    await core.executeAsModal(async (context) => {
      assertEmpty(app);

      function check(id) {
        if (context.isCancelled) throw new Error("The Photoshop test was cancelled.");
        return guard.requireOwned(id);
      }

      async function track(doc, fixture, onDisk) {
        guard.track(doc, fixture, onDisk);
        openIds.add(doc.id);
        fixtureIds.set(doc.id, fixture.label);
        return doc.id;
      }

      async function create(fixture) {
        guard.assertSession();
        if (context.isCancelled) throw new Error("The Photoshop test was cancelled.");
        const doc = await app.createDocument({
          name: fixture.title, width: 32, height: 32, resolution: 72, fill: "white"
        });
        const id = await track(doc, fixture, false);
        await check(id).saveAs.psd(fixture.file);
        guard.markSaved(id);
        return id;
      }

      async function reopen(fixture) {
        guard.assertSession();
        if (context.isCancelled) throw new Error("The Photoshop test was cancelled.");
        const entry = await folder.getEntry(fixture.file.name);
        requireCheck(entry.isFile && samePath(entry.nativePath, fixture.path), "The saved fixture entry changed identity.");
        guard.assertSession();
        const doc = await app.open(entry);
        return track(doc, fixture, true);
      }

      function close(id) {
        check(id).closeWithoutSaving();
        openIds.delete(id);
        guard.forget(id);
      }

      async function read(id) {
        check(id);
        return adapter.read(id);
      }

      async function write(id, meta) {
        check(id);
        return adapter.write(id, meta);
      }

      async function verify(id, probe, unrelated) {
        const values = adapter.values(await read(id));
        requireCheck(values.probe === probe, "The XMP probe value differs from the expected value.");
        requireCheck(values.unrelated === unrelated, "The unrelated synthetic XMP label changed.");
      }

      const [a, b] = evidence.fixtures;
      const sentinel = "Synthetic label for PS Time Tracker";
      const probe = "synthetic-session-v1";

      try {
        evidence.phase = "make-and-save-a";
        let aId = await create(a);

        evidence.phase = "write-and-read";
        let meta = await read(aId);
        requireCheck(adapter.values(meta).probe === undefined, "The fresh PSD already contains a probe.");
        adapter.seedUnrelated(meta, sentinel);
        await write(aId, meta);
        await verify(aId, undefined, sentinel);
        await check(aId).save();
        meta = await read(aId);
        adapter.setProbe(meta, probe);
        const docBefore = check(aId);
        const historyBefore = docBefore.historyStates.length;
        const savedBefore = docBefore.saved;
        await write(aId, meta);
        const docAfter = check(aId);
        evidence.writeEffect = {
          savedBefore, savedAfter: docAfter.saved,
          historyDelta: docAfter.historyStates.length - historyBefore
        };
        await verify(aId, probe, sentinel);
        evidence.passed.push("write-and-read");

        evidence.phase = "save-and-reopen";
        await check(aId).save();
        close(aId);
        aId = await reopen(a);
        await verify(aId, probe, sentinel);
        evidence.passed.push("save-and-reopen");

        evidence.phase = "discard";
        meta = await read(aId);
        adapter.setProbe(meta, "discard-this-probe");
        await write(aId, meta);
        await verify(aId, "discard-this-probe", sentinel);
        close(aId);
        aId = await reopen(a);
        await verify(aId, probe, sentinel);
        evidence.passed.push("discard");

        evidence.phase = "clean-save-and-reopen";
        meta = await read(aId);
        adapter.removeProbe(meta);
        await write(aId, meta);
        await verify(aId, undefined, sentinel);
        await check(aId).save();
        close(aId);
        aId = await reopen(a);
        await verify(aId, undefined, sentinel);
        evidence.passed.push("clean-save-and-reopen");

        evidence.phase = "activate-and-close";
        const bId = await create(b);
        requireCheck(app.activeDocument?.id === bId, "Photoshop did not activate fixture B on creation.");
        check(aId);
        const [selection] = await action.batchPlay([{
          _obj: "select", _target: [{ _ref: "document", _id: aId }]
        }], {});
        requireCheck(selection?._obj !== "error" && app.activeDocument?.id === aId,
          "Photoshop did not activate the explicitly selected fixture.");
        close(bId);
        close(aId);
        evidence.passed.push("activate-and-close");
      } finally {
        // Every close uses a validated document ID, including after a partial run.
        for (const id of [...openIds]) close(id);
      }
      assertEmpty(app);
    }, { commandName: "PS Time Tracker synthetic PSD test", interactive: true });
  } finally {
    // Notifications may be delivered just after the last host operation.
    await new Promise((resolve) => setTimeout(resolve, 250));
    await action.removeNotificationListener(events, capture);
    evidence.events = notifications
      .filter(({ id }) => fixtureIds.has(id))
      .map(({ event, id }) => ({ event, fixture: fixtureIds.get(id) }));
    evidence.eventsWithoutFixture = notifications.filter(({ id }) => id === undefined).map(({ event }) => event);
  }
}

async function runFixtureTest() {
  if (running) return;
  running = true;
  const evidence = { phase: "check-session", passed: [], fixtures: [], events: [], photoshop: host.version, uxp: versions.uxp };
  const output = document.getElementById("status");
  if (output) output.textContent = "Running synthetic PSD checks.";
  try {
    assertEmpty(app);
    evidence.phase = "choose-fixtures";
    const folder = await storage.localFileSystem.getFolder();
    requireCheck(folder?.isFolder && samePath(folder.nativePath, config.fixtures), "Select the exact fixtures folder prepared for this run.");
    requireCheck((await folder.getEntries()).length === 0, "The fixture folder must be empty.");
    assertEmpty(app);
    await exercise(folder, evidence);
    evidence.phase = "xmp-round-trip";
    const eventNames = new Set(evidence.events.map(({ event }) => event));
    evidence.modalNotifications = ["open", "close", "select"].every((event) => eventNames.has(event));
    evidence.result = "PASS";
  } catch (error) {
    evidence.result = "FAIL";
    evidence.reason = String(error.message ?? error).replace(/[A-Z]:[\\/][^\r\n]+/gi, "[local path]").slice(0, 180);
  } finally {
    delete evidence.fixtures;
    evidence.openDocumentsAfterRun = app.documents.length;
    emit(evidence);
    if (output) output.textContent = evidence.result + " · " + evidence.phase;
    running = false;
  }
}

const lifecycle = makeLifecycleProbe(config, emit);
async function probeFocus(request) {
  assertEmpty(app);
  const activation = [];
  const observed = ["activationChanged"];
  const capture = (event, descriptor) => {
    if (activation.length < 12) {
      activation.push({
        event,
        flags: Object.fromEntries(Object.entries(descriptor ?? {}).filter(([, value]) => typeof value === "boolean"))
      });
    }
  };
  const idleTime = await core.getUserIdleTime();
  await core.addNotificationListener("OS", observed, capture);
  emit({ phase: "focus-listener-ready", request,
    idleTime: typeof idleTime === "number" ? idleTime : null });
  try {
    await new Promise((resolve) => setTimeout(resolve, 15000));
  } finally {
    await core.removeNotificationListener("OS", observed, capture);
  }
  emit({ phase: "focus-observation", activation, openDocuments: app.documents.length });
}

globalThis.psttLifecycle = { ...lifecycle, probeFocus };
if (config.timer) {
  const { makeTimerObservation } = require("./timer-observation.js");
  globalThis.psttTimer = makeTimerObservation(emit, lifecycle);
}

entrypoints.setup({
  plugin: { create: () => emit({ phase: "loaded", openDocuments: app.documents.length }) },
  commands: { runFixtureTest }
});
document.getElementById("run").addEventListener("click", runFixtureTest);
