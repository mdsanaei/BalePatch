// Feature (MAIN world): in Bale's sidebar search, among chats that match the text equally well, the chat with the most
// recent message comes first (owner, 2026-11-29: a person he had just talked to was at the foot of the results).
//
// How Bale orders «گفت‌وگوها و مخاطبین» (build of 2026-11-29): chunk 5334 module 86374 `$g` keeps the dialogs and
// contacts whose title or nick matches and sorts them by `date`, newest first; then SearchResult.tsx (MainRoutes) sorts
// them again by a match rank (0: the title is the text or a word of it starts with it, 1: the title contains it, 2: the
// rest) and, on equal rank, by `dialogClick` descending. `dialogClick` is a lifetime count of clicks on that chat's row,
// kept only in this browser (IndexedDB `dialog_click`, +1 per `Dialogs/ClickedDialog`, never decaying), and read into
// `state.dialogsStore.fullDialogs.dialogClicks` = [{id, value}] by the `Dialogs/GetDialogClicks` epic each time the
// results mount (reducer `DialogsSlice/setDialogClicks`). The channels and bots tabs sort by the same values, then by
// members. So a chat opened often long ago stays above one talked to a minute ago.
//
// Here, while the setting is on, those values in the page's store are replaced by each chat's last-message date
// (`dialogsStore.shortDialogs.dialogsShort`, the list `$g` filters, and `fullDialogs.dialogs`, whichever is newer).
// Bale's sort then reads: match rank, then newest chat. Nothing is written to IndexedDB or sent anywhere; Bale's own
// counts keep growing in its database, and turning the setting off asks Bale to read them back (`GetDialogClicks`).
// Each id is given both as a number and as a string, since Bale matches them with === / Map keys.
//
// Safety (0.4.43; the owner reported that 0.4.42 froze Bale): with Bale's "ActionsPriority" flag, its store middleware
// hands every action of normal priority to a scheduler (index module 45416) that applies it later from an idle
// callback. 0.4.42 took its own not-yet-applied list for Bale's and sent a new one on every store change, which grew
// without bound (1.48 million actions in 9 s on the mock's ?prio=1). Now the action carries meta '@@priority' 2 (High,
// applied at once); a list counts as ours by reference, by a brand or by its values (dates, > 1e11; click counts never
// are); Bale's list is replaced once per new array and never from inside the store's notification (a microtask); dates
// are refreshed only while the results are shown, at most every 2 s; and more than 12 replacements in 10 s stop the
// feature for a minute (the third time, for the rest of the page's life).
// Talks through 'balepatch:searchorder' {cmd: set|status, on} → 'balepatch:searchorder-state' (JSON).
(function () {
  'use strict';
  if (window.__bpSearchOrder) return;
  window.__bpSearchOrder = true;

  const SET = 'DialogsSlice/setDialogClicks';
  const GET = 'Dialogs/GetDialogClicks';
  const HIGH = { '@@priority': 2 };
  const BRAND = Symbol.for('balepatch.searchorder');
  const GROUP = 2;
  const LIMIT = 12, WINDOW = 10000, PAUSE = 60000, MAX_TRIPS = 3;
  const urlUid = (peer) => Number(peer.id) + (Number(peer.type) === GROUP ? 4294967296 : 0);
  const stats = { on: true, hooked: false, storeTries: 0, replaced: 0, refreshed: 0, baleLoads: 0, notApplied: 0, restores: 0, errors: 0, lastError: '', chats: 0, baleEntries: 0, baleMax: 0, applied: false, trips: 0, stopped: false, held: 0 };
  let on = true;
  let store = null;
  let ours = null;       // the array we last put in the store
  let oursSig = '';
  let lastBale = null;   // Bale's last array we answered
  let lastShort = null, lastFull = null;
  let queued = false, inApply = false;
  let refreshTimer = null;
  let replacedOnce = false;
  let sent = [];
  let pausedUntil = 0;

  const values = (m) => (m && typeof m.values === 'function' ? Array.from(m.values()) : m && typeof m === 'object' ? Object.values(m) : []);
  const num = (v) => { const n = Number(v && typeof v === 'object' && 'value' in v ? v.value : v); return Number.isFinite(n) ? n : 0; };
  const showing = () => !!document.querySelector('[data-sentry-component="SearchResult"]');

  function isOurs(a) {
    if (!a) return false;
    if (a === ours) return true;
    if (!Array.isArray(a)) return false;
    try { if (a[BRAND]) return true; } catch (_) { /* ignore */ }
    for (let i = 0; i < a.length && i < 50; i++) if (num(a[i] && a[i].value) > 1e11) return true;
    return false;
  }

  function build(state) {
    const ds = state.dialogsStore || {};
    const latest = new Map();
    const add = (d) => {
      if (!d || !d.peer || d.peer.id == null) return;
      const id = urlUid(d.peer);
      const t = num(d.date);
      if (!latest.has(id) || latest.get(id) < t) latest.set(id, t);
    };
    values(ds.shortDialogs && ds.shortDialogs.dialogsShort).forEach(add);
    values(ds.fullDialogs && ds.fullDialogs.dialogs).forEach(add);
    const list = [];
    let sig = '';
    for (const [id, t] of latest) {
      list.push({ id, value: t }, { id: String(id), value: t });
      sig += id + ':' + t + ',';
    }
    try { Object.defineProperty(list, BRAND, { value: true }); } catch (_) { /* ignore */ }
    return { list, sig, chats: latest.size };
  }

  // False when the rate limit holds the dispatch back.
  function allowed() {
    const now = Date.now();
    if (stats.stopped || now < pausedUntil) { stats.held += 1; return false; }
    sent = sent.filter((t) => now - t < WINDOW);
    if (sent.length >= LIMIT) {
      stats.trips += 1;
      sent = [];
      if (stats.trips >= MAX_TRIPS) stats.stopped = true;
      else pausedUntil = now + PAUSE;
      stats.held += 1;
      return false;
    }
    sent.push(now);
    return true;
  }

  function apply() {
    if (!store || !on || inApply) return;
    inApply = true;
    try {
      const state = store.getState();
      const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
      if (!fd) return;
      const cur = fd.dialogClicks;
      const { list, sig, chats } = build(state);
      if (!chats) return;
      if (isOurs(cur) && sig === oursSig) return;
      if (!allowed()) return;
      const wasOurs = isOurs(cur);
      if (!wasOurs) lastBale = cur;
      ours = list; oursSig = sig; stats.chats = chats;
      store.dispatch({ type: SET, payload: list, meta: HIGH });
      replacedOnce = true;
      const after = store.getState().dialogsStore.fullDialogs.dialogClicks;
      stats.applied = after === list;
      if (!stats.applied) stats.notApplied += 1;
      else if (wasOurs) stats.refreshed += 1;
      else stats.replaced += 1;
      replacedOnce = replacedOnce || stats.applied;
    } catch (err) {
      stats.errors += 1; stats.lastError = (err && err.name) || 'x';
    } finally {
      inApply = false;
    }
  }

  // Never dispatch from inside the store's notification: once, in a microtask (still before the next paint).
  function later() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; apply(); });
  }

  function onChange() {
    if (!on || !store || inApply || stats.stopped) return;
    let state;
    try { state = store.getState(); } catch (_) { return; }
    const ds = state.dialogsStore;
    const fd = ds && ds.fullDialogs;
    if (!fd) return;
    const cur = fd.dialogClicks;
    if (Array.isArray(cur) && !isOurs(cur) && cur !== lastBale) {
      // Bale's epic has just read its own counts (the results mounted): replace them, once for this array.
      lastBale = cur;
      stats.baleLoads += 1;
      stats.baleEntries = cur.length;
      stats.baleMax = cur.reduce((m, e) => Math.max(m, num(e && e.value)), 0);
      later();
      return;
    }
    // A new message moved a chat's date: refresh while the results are shown, at most every 2 s.
    const sh = ds.shortDialogs && ds.shortDialogs.dialogsShort;
    if (sh === lastShort && fd.dialogs === lastFull) return;
    lastShort = sh; lastFull = fd.dialogs;
    if (refreshTimer || !isOurs(cur)) return;
    refreshTimer = setTimeout(() => { refreshTimer = null; if (showing()) apply(); }, 2000);
  }

  function hook() {
    if (store) return true;
    const shared = window[Symbol.for('balepatch.data')];
    stats.storeTries += 1;
    const st = shared && typeof shared.store === 'function' ? shared.store() : null;
    if (!st || typeof st.subscribe !== 'function') return false;
    store = st;
    stats.hooked = true;
    st.subscribe(onChange);
    later();
    return true;
  }

  function setOn(v) {
    v = v !== false;
    if (v === on) return;
    on = v; stats.on = v;
    if (on) { lastBale = null; later(); return; }
    ours = null; oursSig = '';
    if (store && replacedOnce && !stats.stopped) {
      try { store.dispatch({ type: GET }); stats.restores += 1; } catch (err) { stats.errors += 1; stats.lastError = (err && err.name) || 'x'; }
    }
  }

  let tries = 0;
  const retry = setInterval(() => { if (hook() || ++tries > 120) clearInterval(retry); }, 1000);
  document.addEventListener('balepatch:data-changed', () => { if (!store) hook(); });

  document.addEventListener('balepatch:searchorder', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    if (msg.cmd === 'set') setOn(msg.on);
    if (!store) hook();
    let now = null;
    try { const fd = store && store.getState().dialogsStore.fullDialogs; now = fd ? (isOurs(fd.dialogClicks) ? 'ours' : Array.isArray(fd.dialogClicks) ? 'bale' : 'none') : 'no-state'; } catch (_) { now = 'error'; }
    document.dispatchEvent(new CustomEvent('balepatch:searchorder-state', { detail: JSON.stringify({ ...stats, now }) }));
  });
})();
