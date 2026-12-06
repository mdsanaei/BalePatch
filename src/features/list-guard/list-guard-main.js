// BalePatch — keeps Bale's chat list where the owner left it (MAIN world).
// Owner, 2026-12-03: «خیلی وقت‌ها در صفحه فهرست، فهرست بی هیچ دلیلی به چند صفحه اسکرول به پایین میشه و من باید خودم حرکت
// کنم و به بالای صفحه بیام. مثلا وقتی از یک گفتگو به فهرست بر می‌گردم این اتفاق میفته … خیلی متعدد».
// What Bale's code shows (build of 2026-12-03): the list is react-virtuoso (ScrollableDialogs.tsx, MainRoutes module 93000)
// in a custom Scroller (VirtuosoScroller.tsx) whose element is also the sidebar's scrollContainerRef; one Virtuoso per
// folder inside React's <Activity mode="visible|hidden"> (`sidebar-dialog-folder-<id>`), so a folder's list is hidden
// with display:none and shown again rather than drawn anew; Bale itself scrolls it only to the top (scrollTo({top:0,
// smooth}) when the folder or the «گفت‌وگوها» button changes) and, in the story/archive hook (wheel and touch only),
// by the rest of a wheel step after the story row's transition. Nothing in Bale's code scrolls the list down on its own,
// so the cause on the real page is unknown: react-virtuoso putting back a stale position or correcting for rows it
// measured, the browser's scroll anchoring, or one of this extension's own scrolls.
// So this file (1) remembers the list's position whenever the owner scrolls it or it rests, and when the list jumps
// down by more than 1.5 views (≥ 500px) with no wheel, touch, key or press of his in the last 0.8 s, puts it back
// (at most three times in 3 s, then it lets go), and (2) records every such jump with what moved it: the page-world
// calls that set its scrollTop / scrollTo / scrollBy / scrollIntoView in the 400 ms before (their script files, e.g.
// "MainRoutes" or "lib-react"; this extension's isolated scripts cannot be seen here, so a jump with no call listed is
// the browser's own or ours), the time since the address last changed and whether a chat was just closed or opened.
// Setting 'ui.listGuard' (default on; list-guard.js hands it over). Our own scrolls of Bale's list (list-keys,
// unread-filter) pause the guard first ('balepatch:listguard' {cmd:'pause', ms}).
// Isolated world: 'balepatch:listguard' {cmd:'status'|'set'|'pause', on?, ms?} → 'balepatch:listguard-state' (JSON).
(function () {
  'use strict';
  if (window.__balePatchListGuard) return;
  window.__balePatchListGuard = true;

  const st = { scrollers: 0, jumps: 0, down: 0, up: 0, restored: 0, gaveUp: 0, paused: 0, sets: 0, errors: 0, lastError: '', on: true };
  const jumps = []; // the last 10: {at, from, to, view, sinceUrl, url, by, restored, mode}
  const fail = (e) => { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 80); };
  let on = true;
  let pauseUntil = 0;

  // ---- what the owner does ----
  let lastUser = 0;
  let pressing = false;
  const user = () => { lastUser = Date.now(); };
  for (const t of ['wheel', 'touchstart', 'touchmove', 'keydown', 'contextmenu']) window.addEventListener(t, (e) => { if (e.isTrusted) user(); }, { capture: true, passive: true });
  window.addEventListener('pointerdown', (e) => { if (e.isTrusted) { user(); pressing = true; } }, true);
  window.addEventListener('pointerup', () => { pressing = false; user(); }, true);
  window.addEventListener('pointercancel', () => { pressing = false; }, true);
  const userActive = () => pressing || Date.now() - lastUser < 800;

  // ---- where the address went ----
  let lastHref = location.href;
  let urlAt = 0;
  let urlKind = 'none';
  const hasChat = (h) => { try { return new URL(h).searchParams.has('uid'); } catch (_) { return false; } };
  function checkUrl() {
    if (location.href === lastHref) return;
    const was = hasChat(lastHref), now = hasChat(location.href);
    urlKind = was && !now ? 'left-chat' : !was && now ? 'opened-chat' : was && now ? 'other-chat' : 'other';
    lastHref = location.href;
    urlAt = Date.now();
  }
  try { if (window.navigation) navigation.addEventListener('navigatesuccess', checkUrl); } catch (_) { /* old Chrome */ }
  window.addEventListener('popstate', checkUrl);
  setInterval(checkUrl, 400);

  // ---- who sets the position (page world only) ----
  const recentSets = []; // {t, by}
  function caller() {
    const s = String(new Error().stack || '').split('\n').slice(3, 12);
    const out = [];
    for (const line of s) {
      let m = /\/static\/js\/(?:async\/)?([A-Za-z0-9_-]+)/.exec(line);
      let name = m ? m[1] : null;
      if (!name && /chrome-extension:\/\//.test(line)) { m = /\/([A-Za-z0-9_-]+)\.js/.exec(line); name = m ? 'ext:' + m[1] : 'ext'; }
      if (name && out[out.length - 1] !== name) out.push(name);
      if (out.length >= 3) break;
    }
    return out.join('>') || '?';
  }
  function noteSet(el) {
    if (!tracked.has(el)) return;
    st.sets += 1;
    recentSets.push({ t: Date.now(), by: caller() });
    if (recentSets.length > 20) recentSets.shift();
  }
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  const setTop = (el, v) => { try { desc.set.call(el, v); } catch (e) { fail(e); } };
  const getTop = (el) => desc.get.call(el);
  try {
    const sIV = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      try { for (const el of tracked) if (el !== this && el.contains(this)) { noteSet(el); break; } } catch (_) { /* never break the page */ }
      return sIV.apply(this, arguments);
    };
  } catch (e) { fail(e); }

  // ---- the list's scrollers ----
  const tracked = new Set();
  const info = new WeakMap(); // el → {good, restoredAt[]}
  function instrument(el) {
    if (tracked.has(el)) return;
    tracked.add(el);
    st.scrollers += 1;
    try {
      Object.defineProperty(el, 'scrollTop', { configurable: true, get() { return getTop(this); }, set(v) { noteSet(this); desc.set.call(this, v); } });
      for (const name of ['scrollTo', 'scrollBy', 'scroll']) {
        const orig = el[name];
        if (typeof orig === 'function') el[name] = function () { noteSet(el); return orig.apply(this, arguments); };
      }
    } catch (e) { fail(e); }
    info.set(el, { good: getTop(el), restoredAt: [] });
    el.addEventListener('scroll', () => onScroll(el), { passive: true });
  }
  function onScroll(el) {
    const s = info.get(el);
    if (!s || !el.isConnected || !el.getClientRects().length) return;
    checkUrl();
    const top = getTop(el);
    const view = el.clientHeight || 500;
    const delta = top - s.good;
    const limit = Math.max(500, view * 1.5);
    if (Math.abs(delta) <= limit || userActive() || Date.now() < pauseUntil) {
      if (Date.now() < pauseUntil) st.paused += 1;
      s.good = top;
      return;
    }
    const now = Date.now();
    const by = [...new Set(recentSets.filter((x) => now - x.t < 400).map((x) => x.by))].slice(0, 3).join(' | ') || 'none';
    const j = { at: now, from: Math.round(s.good), to: Math.round(top), view: Math.round(view), sinceUrl: urlAt ? now - urlAt : -1, url: urlKind, by, restored: false, mode: listMode() };
    st.jumps += 1;
    if (delta > 0) st.down += 1; else st.up += 1;
    s.restoredAt = s.restoredAt.filter((t) => now - t < 3000);
    if (on && delta > 0 && s.restoredAt.length < 3) {
      s.restoredAt.push(now);
      j.restored = true;
      st.restored += 1;
      setTop(el, s.good);
    } else {
      if (on && delta > 0) st.gaveUp += 1;
      s.good = top;
    }
    jumps.push(j);
    if (jumps.length > 10) jumps.shift();
  }
  function listMode() {
    try { const r = window[Symbol.for('balepatch.listMode')]; return typeof r === 'function' ? r() || 'none' : 'none'; } catch (_) { return '?'; }
  }
  // The scroller of the chat list on show: the VirtuosoScroller (or any scrolling ancestor) holding its rows.
  function scan() {
    try {
      const rows = document.querySelectorAll('[aria-label="dialog-item"]');
      for (let i = 0; i < rows.length; i += 6) {
        const r = rows[i];
        let sc = r.closest('[data-sentry-component="VirtuosoScroller"], [data-sentry-component="ScrollerContextWrapper"], [data-virtuoso-scroller]');
        if (!sc) for (let n = r.parentElement; n && n !== document.body; n = n.parentElement) { const oy = getComputedStyle(n).overflowY; if (oy === 'auto' || oy === 'scroll') { sc = n; break; } }
        if (sc) instrument(sc);
      }
      for (const el of tracked) if (!el.isConnected) tracked.delete(el);
    } catch (e) { fail(e); }
  }
  setInterval(scan, 1500);
  setTimeout(scan, 300);

  const answer = () => document.dispatchEvent(new CustomEvent('balepatch:listguard-state', { detail: JSON.stringify({ ...st, on, tracked: tracked.size, jumpsList: jumps }) }));
  document.addEventListener('balepatch:listguard', (e) => {
    let d = e.detail;
    try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { d = {}; }
    d = d || {};
    if (d.cmd === 'set' && typeof d.on === 'boolean') { on = d.on; st.on = on; }
    if (d.cmd === 'pause') pauseUntil = Math.max(pauseUntil, Date.now() + Math.min(15000, Number(d.ms) || 1500));
    if (d.cmd === 'status') scan();
    answer();
  });
})();
