// Feature: Bale's menus from the keyboard (owner, 2026-11-19, the mouse-free path). While Bale's message menu or its
// chat-row menu is open, ↑/↓ (and Home/End) move a mark over its items, Enter or Space picks the marked one, and Esc
// closes the menu. In the message menu a letter picks an item directly (R reply, F forward, C copy, …, see ACTIONS),
// the same letters message mode uses (msg-keys.js). The mark is data-bp-kbd="menu", drawn by search-keys.css.
// Bale's message menu (MessageMenu.tsx) is closed by Bale's own Esc handler; its chat-row menu (DialogMenu.new.tsx) is
// not (an Esc there opens Bale's search page), so it is closed by a click on its backdrop (BP.rowMenu.close()).
// Item titles are Bale's Persian labels (index bundle, messageMenu: reply «پاسخ», forward «بازارسال», copy «رونوشت»,
// edit «ویرایش», delete «حذف», pin «سنجاق کردن» / unPin «برداشتن سنجاق», select «انتخاب», like «پسند» / unlike
// «حذف پسند», forwardToMe «فضای شخصی»), matched from the start of an item's first title.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.menuKeysReady) return;
  BP.menuKeysReady = true;

  const MSG_MENU = '[aria-label="message-menu"]';
  const ROW_MENU = 'ul[data-sentry-component="ContextMenuFC"], [data-sentry-source-file="DialogMenu.new.tsx"][data-sentry-component="ContextMenuFC"]';
  const TITLE = 'bdi, p';
  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const stats = { keys: 0, moves: 0, picks: 0, letters: 0, missing: 0, closes: 0, opened: 0, noMenu: 0, reopened: 0 };

  // Letters for message actions (by key position, so they work on a Persian layout too). `labels` are matched against
  // the start of an item's title; `exact` labels must match whole (so «حذف» does not take «حذف پسند»).
  const ACTIONS = [
    { code: 'KeyR', key: 'R', name: 'پاسخ', exact: ['پاسخ'] },
    { code: 'KeyF', key: 'F', name: 'بازارسال', labels: ['بازارسال', 'هدایت'] },
    { code: 'KeyC', key: 'C', name: 'رونوشت', labels: ['رونوشت متن', 'رونوشت', 'کپی'], exact: ['رونوشت', 'کپی'] },
    { code: 'KeyE', key: 'E', name: 'ویرایش', labels: ['ویرایش'] },
    { code: 'KeyD', key: 'D', name: 'حذف', exact: ['حذف'] },
    { code: 'KeyP', key: 'P', name: 'سنجاق کردن یا برداشتن سنجاق', labels: ['سنجاق کردن', 'برداشتن سنجاق'] },
    // Bale draws «انتخاب» only in Safari or for an album's item; in message mode S clicks the message's tick instead.
    { code: 'KeyS', key: 'S', name: 'انتخاب', exact: ['انتخاب'] },
    { code: 'KeyL', key: 'L', name: 'پسند یا حذف پسند', exact: ['پسند', 'حذف پسند'] },
    { code: 'KeyM', key: 'M', name: 'فرستادن به فضای شخصی', exact: ['فضای شخصی'] },
    { code: 'KeyT', key: 'T', name: 'افزودن به کارها', bp: 'task', labels: ['افزودن به کارها'] },
    { code: 'KeyN', key: 'N', name: 'یادداشت روی پیام', bp: 'note', labels: ['یادداشت روی پیام'] },
    { code: 'KeyY', key: 'Y', name: 'یادآوری', bp: 'reminder', labels: ['یادآوری'] },
    { code: 'KeyU', key: 'U', name: 'ناخوانده از اینجا', bp: 'unread-here', labels: ['ناخوانده از اینجا'] },
  ];

  function openMenu() {
    for (const sel of [MSG_MENU, ROW_MENU]) {
      const m = Array.from(document.querySelectorAll(sel)).find(visible);
      if (m) return { el: m, kind: sel === MSG_MENU ? 'message' : 'row' };
    }
    return null;
  }
  // The menu's items: Menu.tsx's li[MenuItem], else the siblings that hold a title and an icon (MessageMenu.tsx).
  // Our icon row (menu.js, layout 'row') stands among Bale's items as one element; its buttons are the items.
  const openRow = (list) => list.flatMap((x) => (x.hasAttribute && x.hasAttribute('data-bp-row') ? Array.from(x.querySelectorAll('[data-bp-item]')).filter(visible) : [x]));
  function itemsOf(menu) {
    const lis = Array.from(menu.querySelectorAll('li[data-sentry-component="MenuItem"]')).filter(visible);
    if (lis.length) return lis.concat(Array.from(menu.querySelectorAll('[data-bp-row] [data-bp-item]')).filter(visible));
    for (const t of menu.querySelectorAll(TITLE)) {
      if (t.closest('[data-bp-row]')) continue;
      for (let el = t; el && el.parentElement && el !== menu; el = el.parentElement) {
        const sib = Array.from(el.parentElement.children).filter((c) => c.querySelector(TITLE) && c.querySelector('svg, img'));
        if (sib.length >= 2 && sib.includes(el)) return openRow(sib.filter(visible));
      }
    }
    return [];
  }
  const titleOf = (it) => { const t = it.querySelector(TITLE); return (t ? t.textContent : it.textContent).replace(/\s+/g, ' ').trim(); };
  function findAction(items, act) {
    for (const it of items) {
      const t = titleOf(it);
      if (act.bp && it.getAttribute('data-bp-item') && (act.labels || []).some((l) => t.startsWith(l))) return it;
    }
    for (const it of items) {
      const t = titleOf(it);
      if ((act.exact || []).includes(t)) return it;
    }
    for (const it of items) {
      const t = titleOf(it);
      if ((act.labels || []).some((l) => t.startsWith(l))) return it;
    }
    return null;
  }

  let marked = null;
  function mark(it) {
    for (const n of document.querySelectorAll('[data-bp-kbd="menu"]')) if (n !== it) n.removeAttribute('data-bp-kbd');
    marked = it;
    if (it) { it.setAttribute('data-bp-kbd', 'menu'); if (it.scrollIntoView) it.scrollIntoView({ block: 'nearest' }); }
  }
  function close(m) {
    stats.closes += 1;
    mark(null);
    if (m.kind === 'row') { if (BP.rowMenu) BP.rowMenu.close(); }
    else if (BP.closeMenu) BP.closeMenu();
  }
  function pick(it) {
    stats.picks += 1;
    mark(null);
    it.click();
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    const m = openMenu();
    if (!m) { if (marked) mark(null); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const items = itemsOf(m.el);
    if (!items.length) return;
    const k = e.key;
    let used = true;
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End' || (k === 'Tab' && !e.shiftKey) || (k === 'Tab' && e.shiftKey)) {
      const i = items.indexOf(marked);
      const down = k === 'ArrowDown' || (k === 'Tab' && !e.shiftKey);
      let j;
      if (k === 'Home') j = 0;
      else if (k === 'End') j = items.length - 1;
      else if (i < 0) j = down ? 0 : items.length - 1;
      else j = (i + (down ? 1 : -1) + items.length) % items.length;
      mark(items[j]);
      stats.moves += 1;
    } else if (k === 'Enter' || k === ' ') {
      if (marked && items.includes(marked)) pick(marked);
      else used = false;
    } else if (k === 'Escape') {
      // Bale's own Esc closes its message menu (and BP.closeMenu would send an Esc through this very listener); the
      // chat-row menu must not see Esc at all (Bale would open its search page), so it is closed by its backdrop.
      if (m.kind === 'message') { mark(null); stats.closes += 1; return; }
      close(m);
    } else if (m.kind === 'message' && !e.shiftKey && k && k.length === 1) {
      const act = ACTIONS.find((a) => a.code === e.code);
      if (!act) return;
      const it = findAction(items, act);
      stats.letters += 1;
      if (it) pick(it);
      else { stats.missing += 1; BP.toast(`این پیام گزینهٔ «${act.name}» ندارد`); }
    } else used = false;
    if (!used) return;
    stats.keys += 1;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }, true);

  // Open Bale's menu for an element the way a right-click would: a contextmenu event at the element's middle, sent to
  // what is drawn there (React's root listener handles dispatched events like real ones). Resolves with the menu.
  function waitMenu(kind, ms) {
    const sel = kind === 'row' ? ROW_MENU : MSG_MENU;
    return new Promise((res) => {
      const t0 = Date.now();
      const look = () => {
        const m = Array.from(document.querySelectorAll(sel)).find(visible);
        if (m || Date.now() - t0 > ms) { res(m || null); return; }
        setTimeout(look, 30);
      };
      look();
    });
  }
  async function openFor(el, kind) {
    const r = el.getBoundingClientRect();
    const x = Math.round(Math.min(window.innerWidth - 4, Math.max(4, r.left + r.width / 2)));
    const y = Math.round(Math.min(window.innerHeight - 4, Math.max(4, r.top + Math.min(r.height / 2, 24))));
    let target = document.elementFromPoint(x, y);
    if (!target || !el.contains(target)) target = el;
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, view: window, button: 2, buttons: 2, clientX: x, clientY: y }));
    const m = await waitMenu(kind, 800);
    if (m) stats.opened += 1; else stats.noMenu += 1;
    return m;
  }
  // Open the menu and pick one action in it (msg-keys.js). Returns 'picked', 'missing' or 'no-menu'.
  async function act(el, code) {
    const action = ACTIONS.find((a) => a.code === code);
    if (!action) return 'none';
    const menu = await openFor(el, 'message');
    if (!menu) { BP.toast('منوی بله برای این پیام باز نشد'); return 'no-menu'; }
    // Our own items are added a moment after Bale draws the menu.
    let it = null;
    for (let i = 0; i < 10 && !it; i++) { it = findAction(itemsOf(menu), action); if (!it) await new Promise((r) => setTimeout(r, 40)); }
    if (!it) {
      stats.missing += 1;
      // The menu is closed with Bale's Esc (BP.closeMenu). If Bale no longer counted the menu as open, that Esc closes
      // the chat instead (MainRoutes handleEscShortcut: modal, context menu, select mode, then navigate to /chat), as
      // happened with S in Chrome (owner, 2026-11-28); then the chat is opened again at the same address.
      const url = location.pathname + location.search;
      const hadChat = !!(BP.chatKey && BP.chatKey());
      if (visible(menu)) close({ el: menu, kind: 'message' }); else mark(null);
      if (hadChat) setTimeout(() => { if (!(BP.chatKey && BP.chatKey())) { stats.reopened += 1; BP.navigate(url); } }, 250);
      BP.toast(`این پیام گزینهٔ «${action.name}» ندارد`);
      return 'missing';
    }
    pick(it);
    return 'picked';
  }
  async function openMarked(el, kind) {
    const m = await openFor(el, kind);
    if (!m) { BP.toast(kind === 'row' ? 'منوی بله برای این گفت‌وگو باز نشد' : 'منوی بله برای این پیام باز نشد'); return false; }
    const items = itemsOf(m);
    if (items.length) mark(items[0]);
    return true;
  }

  BP.menuKeys = { ACTIONS, act, open: openMarked, isOpen: () => !!openMenu(), stats: () => ({ ...stats }) };
})();
