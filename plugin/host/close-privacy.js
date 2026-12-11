// Close notifications are delivered after Photoshop removes the document.
async function observePrivacyCloses({ app, action }, readPrivacy, notify) {
  const events = ["open", "make", "select", "close"];
  const seen = new Map();
  const warned = new Set();
  let stopped = false;
  let scheduled;
  let notifying = false;

  function scheduleNotice() {
    if (stopped || scheduled !== undefined || notifying || warned.size === 0) return;
    scheduled = setTimeout(async () => {
      scheduled = undefined;
      notifying = true;
      warned.clear();
      try { await notify(); }
      catch { /* The host can refuse a dialog while quitting. */ }
      finally { notifying = false; scheduleNotice(); }
    }, 200);
  }

  function refresh() {
    if (stopped) return;
    const ids = new Set(Array.from(app.documents, (doc) => doc.id));
    for (const [id, record] of seen) {
      if (ids.has(id)) continue;
      if (record.present && !record.acknowledged) warned.add(id);
      seen.delete(id);
    }
    scheduleNotice();
    for (const id of ids) {
      if (seen.has(id)) continue;
      const record = { present: false, acknowledged: false };
      seen.set(id, record);
      Promise.resolve().then(() => readPrivacy(id)).then(({ present }) => {
        if (seen.get(id) === record) record.present ||= present;
      }).catch(() => {
        if (seen.get(id) === record && !record.present) seen.delete(id);
      });
    }
  }

  await action.addNotificationListener(events, refresh);
  refresh();
  return {
    mark(id) {
      const record = seen.get(id) ?? { acknowledged: false };
      record.present = true;
      seen.set(id, record);
    },
    cleared(id) {
      // Replace the record so a pending read cannot restore an obsolete flag.
      seen.set(id, { present: false, acknowledged: false });
    },
    async closeWithDisclosure(id, close) {
      const record = seen.get(id);
      if (record) record.acknowledged = true;
      try { await close(); }
      finally {
        refresh();
        if (seen.get(id) === record && record) record.acknowledged = false;
      }
    },
    async dispose() {
      stopped = true;
      clearTimeout(scheduled);
      await action.removeNotificationListener(events, refresh);
    }
  };
}

module.exports = { observePrivacyCloses };
