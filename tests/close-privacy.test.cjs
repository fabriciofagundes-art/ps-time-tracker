const { test } = require("node:test");
const assert = require("node:assert/strict");
const { observePrivacyCloses } = require("../plugin/host/close-privacy.js");

async function fixture(t, read = async (id) => ({ present: id !== 3 })) {
  const app = { documents: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  let refresh;
  const action = {
    async addNotificationListener(events, listener) { refresh = listener; },
    async removeNotificationListener(events, listener) {
      assert.equal(refresh, listener);
      refresh = undefined;
    }
  };
  const notices = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const watcher = await observePrivacyCloses({ app, action }, read, () => { notices.push("notice"); });
  t.after(() => watcher.dispose());
  await new Promise((resolve) => setImmediate(resolve));
  return {
    watcher, notices,
    close(id) {
      app.documents = app.documents.filter((doc) => doc.id !== id);
      refresh();
    },
    notify() { t.mock.timers.tick(200); }
  };
}

test("native closures are coalesced and exclude clean documents", async (t) => {
  const f = await fixture(t);
  f.close(3);
  f.notify();
  assert.deepEqual(f.notices, []);
  f.close(1);
  f.close(2);
  f.notify();
  assert.deepEqual(f.notices, ["notice"]);
});

test("closing after explicit privacy disclosure is silent and cancellation restores monitoring", async (t) => {
  const f = await fixture(t);
  await f.watcher.closeWithDisclosure(1, async () => f.close(1));
  f.notify();
  assert.deepEqual(f.notices, []);
  await f.watcher.closeWithDisclosure(2, async () => {});
  f.close(2);
  f.notify();
  assert.deepEqual(f.notices, ["notice"]);
});

test("a pending scan cannot resurrect a cleared privacy flag", async (t) => {
  let finish;
  const read = (id) => id === 1 ? new Promise((resolve) => { finish = resolve; }) : { present: false };
  const f = await fixture(t, read);
  f.watcher.cleared(1);
  finish({ present: true });
  await new Promise((resolve) => setImmediate(resolve));
  f.close(1);
  f.notify();
  assert.deepEqual(f.notices, []);
});
