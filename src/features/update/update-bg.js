// Background half of the update check. The page notice asks {type: 'patch-update'} and gets
// {show, current, latest, page}; it reports the user's choice with {type: 'patch-update-later'} or
// {type: 'patch-update-skip'}. GitHub is asked at most once a day, and only when a page of the site is open.
(function () {
  const U = self.PatchUpdate;
  const CFG = self.PatchUpdateConfig; // {repo, page}
  const current = chrome.runtime.getManifest().version;
  let running = null;

  async function getState() {
    const r = await chrome.storage.local.get(U.KEY);
    return r[U.KEY] || {};
  }
  async function setState(s) { await chrome.storage.local.set({ [U.KEY]: s }); }

  async function refresh() {
    const s = await getState();
    const now = Date.now();
    if (!U.due(s, now)) return s;
    if (!running) {
      running = (async () => {
        const latest = await U.fetchLatest(CFG.repo);
        const next = Object.assign({}, await getState(), { checkedAt: now });
        if (latest) next.latest = latest;
        await setState(next);
        return next;
      })().finally(() => { running = null; });
    }
    return running;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('patch-update')) return false;
    (async () => {
      if (msg.type === 'patch-update') {
        const s = await refresh();
        reply({ show: U.shouldShow(s, current, Date.now()), current, latest: s.latest || null, page: CFG.page });
      } else if (msg.type === 'patch-update-later') {
        const s = await getState();
        await setState(Object.assign(s, { snoozeUntil: Date.now() + 3 * U.DAY }));
        reply({ ok: true });
      } else if (msg.type === 'patch-update-skip') {
        const s = await getState();
        await setState(Object.assign(s, { skipped: s.latest || null }));
        reply({ ok: true });
      } else {
        reply(null);
      }
    })().catch(() => reply(null));
    return true;
  });
})();
