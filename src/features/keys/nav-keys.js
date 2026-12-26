// Feature: three keys of the mouse-free path (owner, 2026-11-19).
//  - The context-menu key (or Shift+F10) on a chat marked with ↑/↓ in the list (list-keys.js) opens Bale's own chat
//    menu for it, as a right-click would; menu-keys.js then moves through it.
//  - Alt+J opens the next chat with unread messages (unread or marked, not muted), in Bale's list order, after the open
//    one; again and again it walks through them all.
//  - Alt+] / Alt+[ choose the next / previous folder tab of Bale's chat list (DialogTabs, [data-testid="dialog-tab"]).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.navKeysReady) return;
  BP.navKeysReady = true;

  const stats = { rowMenus: 0, nextUnread: 0, noUnread: 0, noData: 0, tabs: 0, noTabs: 0 };
  const visible = (n) => !!(n && n.getClientRects().length > 0);

  function nextUnread() {
    let res;
    try { res = BP.data('unread'); } catch (_) { res = null; }
    if (!res || !res.ok) { stats.noData += 1; BP.toast('فهرست ناخوانده‌ها از بله خوانده نشد'); return; }
    const cur = BP.chatKey ? String(BP.chatKey() || '').split('#')[0] : '';
    const list = res.list.filter((x) => !x.muted && (x.count > 0 || x.marked));
    const others = list.filter((x) => String(x.uid) !== cur);
    if (!others.length) { stats.noUnread += 1; BP.toast('گفت‌وگوی ناخواندهٔ دیگری نیست'); return; }
    const i = res.list.findIndex((x) => String(x.uid) === cur);
    let pick = others[0];
    if (i >= 0) {
      const after = res.list.slice(i + 1).find((x) => others.includes(x));
      if (after) pick = after;
    }
    stats.nextUnread += 1;
    if (BP.recentChats) BP.recentChats.openKey(String(pick.uid), 'explicit');
    else BP.navigate('/chat?uid=' + encodeURIComponent(pick.uid));
  }

  // Folder tabs: the active one is the only tab whose class list differs from the others' (as unread-filter.js).
  function tabs() {
    // Tabs folded into «پوشه‌ها» (top-bar.js) are hidden but still Bale's, and still clickable.
    return Array.from(document.querySelectorAll('[data-testid="dialog-tab"]')).filter((t) => (visible(t) || t.closest('[data-bp-fold-hidden]')) && !t.closest('.bp-ui'));
  }
  function activeTab(list) {
    const count = new Map();
    list.forEach((t) => count.set(t.className, (count.get(t.className) || 0) + 1));
    const odd = list.filter((t) => count.get(t.className) === 1 || t.getAttribute('aria-selected') === 'true');
    return odd.length === 1 ? odd[0] : null;
  }
  function stepTab(dir) {
    const list = tabs();
    if (list.length < 2) { stats.noTabs += 1; BP.toast('پوشه‌ای در فهرست گفت‌وگوها نیست'); return; }
    const a = activeTab(list);
    const i = a ? list.indexOf(a) : -1;
    const t = list[(i + dir + list.length) % list.length];
    stats.tabs += 1;
    t.click();
    if (t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const name = (t.textContent || '').replace(/\s+/g, ' ').trim();
    if (name) BP.toast(`پوشهٔ «${name}»`);
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if ((plain && !e.shiftKey && e.key === 'ContextMenu') || (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key === 'F10')) {
      const row = BP.listKeys && BP.listKeys.marked ? BP.listKeys.marked() : null;
      if (!row || !BP.menuKeys) return;
      e.preventDefault();
      e.stopPropagation();
      stats.rowMenus += 1;
      if (BP.swallowNativeMenu) BP.swallowNativeMenu();
      BP.menuKeys.open(row, 'row');
      return;
    }
    let fn = null;
    if (BP.altKey(e, 'KeyJ')) fn = nextUnread;
    else if (BP.altKey(e, 'BracketRight')) fn = () => stepTab(1);
    else if (BP.altKey(e, 'BracketLeft')) fn = () => stepTab(-1);
    if (!fn) return;
    e.preventDefault();
    e.stopPropagation();
    fn();
  }, true);

  BP.navKeys = { nextUnread, stepTab, stats: () => ({ ...stats, tabsNow: tabs().length }) };
})();
