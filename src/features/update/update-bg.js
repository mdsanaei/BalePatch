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

  // The version of the files now in the extension's folder. An unpacked extension's files are read from disk, so after
  // a new ZIP is unpacked over the folder this is the new version while the running one is still the old (assumed from
  // how Chrome serves unpacked extensions; checked only on the mock).
  async function diskVersion() {
    try {
      const r = await fetch(chrome.runtime.getURL('manifest.json') + '?t=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      return typeof j.version === 'string' ? j.version : null;
    } catch (_) { return null; }
  }
  function info(s, disk) {
    const latest = s.latest || null;
    return {
      current, latest, disk,
      newer: !!latest && U.compare(latest, current) > 0, // a newer release on GitHub
      staged: !!disk && U.compare(disk, current) > 0, // newer files already in the folder, not yet loaded
      page: CFG.page, zip: CFG.zip || null,
    };
  }
  // A small red mark on the toolbar icon while a newer release exists or newer files wait to be loaded (owner,
  // 2026-12-19: «در حد یک نقطه قرمز»). Bale's own page shows the same as a dot on the «بله‌پچ» rail button.
  async function badge() {
    try {
      const i = info(await getState(), await diskVersion());
      const on = i.newer || i.staged;
      await chrome.action.setBadgeText({ text: on ? ' ' : '' });
      if (on) await chrome.action.setBadgeBackgroundColor({ color: '#e53935' });
      await chrome.action.setTitle({ title: on ? 'بله‌پچ — نسخهٔ تازه آمده' : 'بله‌پچ' });
    } catch (_) { /* no action API in tests */ }
  }
  badge();
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[U.KEY]) badge(); });

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('patch-update')) return false;
    (async () => {
      if (msg.type === 'patch-update-info') {
        reply(info(await refresh(), await diskVersion()));
      } else if (msg.type === 'patch-update-apply') {
        // Load the files now in the folder. Refused when they are not newer, so a click before unpacking the ZIP does
        // not just restart the extension.
        const disk = await diskVersion();
        if (!disk || U.compare(disk, current) <= 0) { reply({ ok: false, reason: disk ? 'same' : 'unreadable', current, disk }); return; }
        reply({ ok: true, current, disk });
        setTimeout(() => chrome.runtime.reload(), 200);
      } else if (msg.type === 'patch-update') {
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
