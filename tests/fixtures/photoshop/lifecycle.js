const { action, app } = require("photoshop");
const { samePath } = require("./safety.js");

const observedEvents = ["open", "close", "select"];
const fixtureLabels = ["a", "b"];

function makeLifecycleProbe(config, emit) {
  const recorded = [];
  const known = new Map();
  let watching = false;

  function labelFor(doc) {
    if (!doc) return null;
    const label = fixtureLabels.find((key) => doc.name === config.runId + "-" + key + ".psd");
    if (!label || doc.cloudDocument) return null;
    const expected = config.fixtures + "\\" + config.runId + "-" + label + ".psd";
    return samePath(doc.path, expected) ? label : null;
  }

  function snapshot() {
    const docs = Array.from(app.documents).map((doc) => {
      const label = labelFor(doc);
      return { id: doc.id, label, saved: label !== null && doc.saved };
    });
    const safe = docs.every(({ label }) => label !== null);
    const active = safe && docs.length ? docs.find(({ id }) => id === app.activeDocument?.id)?.label : null;
    return { safe, active: active ?? null, docs: safe ? docs : [] };
  }

  function descriptorId(descriptor) {
    const ref = Array.isArray(descriptor?._target) ? descriptor._target.find((obj) => obj._ref === "document") : null;
    const value = ref?._id ?? descriptor?.documentID ?? descriptor?.documentId ?? descriptor?.ID;
    return Array.isArray(value) && value.length === 1 ? value[0] : value;
  }

  function record(event, descriptor) {
    const current = snapshot();
    if (!current.safe || recorded.length >= 60) return;
    for (const { id, label } of current.docs) known.set(id, label);
    const id = descriptorId(descriptor);
    const record = {
      event,
      fixture: known.get(id) ?? null,
      active: current.active,
      open: current.docs.map(({ label }) => label)
    };
    recorded.push(record);
    emit({ phase: "notification", ...record });
  }

  async function start(request) {
    if (watching) throw new Error("The fixture observer is already active.");
    if (app.documents.length !== 0) {
      emit({ phase: "watching", request, safe: false, count: app.documents.length, open: [] });
      return;
    }
    recorded.length = 0;
    known.clear();
    await action.addNotificationListener(observedEvents, record);
    watching = true;
    emit({ phase: "watching", request, safe: true, open: [] });
  }

  function status(request) {
    const state = snapshot();
    if (state.safe && watching) {
      for (const { id, label } of state.docs) {
        known.set(id, label);
      }
    }
    emit({ phase: "status", request, watching, safe: state.safe, active: state.active,
      open: state.docs.map(({ label }) => label), count: app.documents.length,
      saved: state.docs.every(({ saved }) => saved) });
  }

  async function stop(request) {
    if (!watching) throw new Error("The fixture observer is not active.");
    await action.removeNotificationListener(observedEvents, record);
    watching = false;
    function observed(event, fixture) {
      return recorded.some((item) => item.event === event && item.fixture === fixture);
    }
    const open = fixtureLabels.every((label) => observed("open", label));
    const select = recorded.some((item) => item.event === "select" && item.fixture === "a"
      && item.active === "a" && item.open.length === 2);
    const close = fixtureLabels.every((label) => observed("close", label));
    const empty = app.documents.length === 0;
    emit({ phase: "external-lifecycle", request, result: open && select && close && empty ? "PASS" : "FAIL",
      open, select, close, empty, notifications: recorded.length });
  }

  return { start, status, stop, fixtureSnapshot: snapshot };
}

module.exports = { makeLifecycleProbe };
