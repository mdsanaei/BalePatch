// Feature: work mode (owner, 2026-11-17: «حالتی که در آن گفت‌وگوهایی که mute شدند نمایش داده نمی‌شوند»). Alt+W or the
// rail button «حالت کار» (the first of the rail's foot group) turns it on and off. While it is on, Bale's chat list is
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
  const ICON = '<rect x="3.5" y="7.5" width="17" height="11.5" rx="2" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/>'
    + '<path d="M9 7.5V6a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 6v1.5M3.5 12.5h17" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/>'
    + '<path d="M17.2 2.6l3.6 3.6" stroke="var(--color-primary-p-50, #00b894)" stroke-width="1.8" stroke-linecap="round"/>';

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
  function set(next) {
    stats.toggles += 1;
    apply(next);
    BP.storage.set(KEY, want);
    BP.toast(want ? 'حالت کار روشن شد: گفت‌وگوهای بی‌صدا پنهان‌اند (Alt+W برای خاموش کردن)' : 'حالت کار خاموش شد');
  }

  BP.storage.get(KEY, false).then((v) => { if (v) { stats.restored += 1; apply(true); } });
  BP.storage.onChange(KEY, (v) => { if (!!v !== want) apply(v); });
  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyW')) { e.preventDefault(); e.stopPropagation(); set(!want); }
  }, true);

  const tip = () => {
    if (!want) return 'گفت‌وگوهای بی‌صدا را از فهرست گفت‌وگوها پنهان می‌کند تا فقط آن‌هایی بمانند که باید دنبالشان کرد. تا خاموشش نکنید، حتی پس از بازکردن دوبارهٔ صفحه، روشن می‌ماند.';
    const s = BP.listView.stats();
    return `روشن است: ${BP.faDigits(s.workShown)} گفت‌وگو دیده می‌شود و ${BP.faDigits(s.workMuted)} گفت‌وگوی بی‌صدا پنهان است. زدن دوباره خاموشش می‌کند.`;
  };
  BP.railButton({ id: 'work', order: 90, group: 'view', bottom: true, title: 'حالت کار', label: 'حالت کار', icon: ICON, keys: 'Alt+W', isOn: () => want, tip, onClick: () => set(!want) });

  BP.workMode = { set, isOn: () => want, stats: () => { const v = BP.listView.stats(); return { ...stats, on: want, shown: v.workShown, muted: v.workMuted, folder: v.workFolder, loadMore: v.loadMore, view: BP.listView.shown() || 'none' }; } };
})();
