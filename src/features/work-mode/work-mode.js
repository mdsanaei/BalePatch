// Feature: work mode (owner, 2026-11-17: «حالتی که در آن گفت‌وگوهایی که mute شدند نمایش داده نمی‌شوند»). Alt+W or the
// rail button «نمای فهرست» (the first of the rail's foot group; four states since 0.5.1) turns it on and off. While it is on, Bale's chat list is
// covered by the same view as «ناخوانده» (unread-filter.js), listing every chat of the folder Bale shows except the
// muted ones, in Bale's order (pinned first), with the last message and the unread count. Bale itself has no such
// filter: its folders are fixed lists of chats and nothing in them or in its settings leaves muted chats out (index
// bundle, 2026-11-17). The choice lasts across reloads ('workMode.on' in chrome.storage.local, every Bale tab).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.workModeReady || !BP.listView) return;
  BP.workModeReady = true;

  const KEY = 'workMode.on';
  const stats = { toggles: 0, restored: 0, waited: 0 };
  let want = false;

  // Bale's list may not be drawn yet when the page loads with work mode on: wait for its rows (up to 30 s).
  const listShown = () => Array.from(document.querySelectorAll('[aria-label="dialog-item"]')).some((r) => r.getClientRects().length > 0);
  let waiter = null;
  function apply(next) {
    want = !!next;
    if (waiter) { clearInterval(waiter); waiter = null; }
    if (!want || listShown()) { BP.listView.setWork(want); return; }
    stats.waited += 1;
    const until = Date.now() + 30000;
    waiter = setInterval(() => {
      if (!listShown() && Date.now() < until) return;
      clearInterval(waiter); waiter = null;
      BP.listView.setWork(want);
    }, 400);
  }
  function set(next, quiet) {
    stats.toggles += 1;
    apply(next);
    BP.storage.set(KEY, want);
    if (!quiet) BP.toast(want ? 'حالت کار روشن شد: گفت‌وگوهای بی‌صدا پنهان‌اند (Alt+W برای خاموش کردن)' : 'حالت کار خاموش شد');
    if (BP.markRail) BP.markRail();
  }

  BP.storage.get(KEY, false).then((v) => { if (v) { stats.restored += 1; apply(true); } });
  BP.storage.onChange(KEY, (v) => { if (!!v !== want) apply(v); });
  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyW')) { e.preventDefault(); e.stopPropagation(); set(!want); }
  }, true);

  // Its rail button is, since 0.5.1, the four-state «نمای فهرست» button of unread-filter.js (owner, 2026-12-09).

  BP.workMode = { set, isOn: () => want, stats: () => { const v = BP.listView.stats(); return { ...stats, on: want, shown: v.workShown, muted: v.workMuted, folder: v.workFolder, loadMore: v.loadMore, view: BP.listView.shown() || 'none' }; } };
})();
