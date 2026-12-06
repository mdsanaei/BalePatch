// Feature: a background colour per chat wherever Bale draws the chat as a row (the chat list, search results, recent
// searches, contacts…; since 0.4.14). The palette button in the chat header (or Alt+K), or «رنگ گفت‌وگو» in the menu
// Bale opens on a right-click on a row, opens a
// picker of nine colours and «بی‌رنگ» (clicks only, no number keys: the owner asked for none); the choice is kept in chrome.storage.local ('colors.items' = {uid: {c, name}})
// and handed to data-main.js (MAIN world), which marks Bale's rows (data-bp-uid, data-bp-color) as they are drawn;
// chat-colors.css draws the tint. A thread («uid#thread») takes its chat's colour. The extension's own lists (the unread
// view, the recent-chats switcher) use the same colour through BP.chatColors.apply(row, key).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.headerButton || BP.chatColorsReady) return;
  BP.chatColorsReady = true;

  const KEY = 'colors.items';
  const COLORS = [
    ['red', 'قرمز'], ['orange', 'نارنجی'], ['yellow', 'زرد'], ['green', 'سبز'], ['teal', 'فیروزه‌ای'],
    ['blue', 'آبی'], ['purple', 'بنفش'], ['pink', 'صورتی'], ['gray', 'خاکستری'],
  ];
  const NAMES = new Map(COLORS);
  const ICON = '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.4-.9-2.4 0-.9.7-1.6 1.6-1.6h1.9a4 4 0 0 0 4-4C20.4 6.6 16.6 3.5 12 3.5z"/><circle cx="7.6" cy="11.3" r="1.1"/><circle cx="10.2" cy="7.5" r="1.1"/><circle cx="14.6" cy="7.6" r="1.1"/>';
  let items = {};
  const uidOf = (key) => (key ? String(key).split('#')[0] : null);
  const norm = (v) => {
    const out = {};
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (x && NAMES.has(x.c)) out[k] = { c: x.c, name: x.name || '' };
    return out;
  };
  function send() {
    const map = {};
    for (const [k, x] of Object.entries(items)) map[k] = x.c;
    document.dispatchEvent(new CustomEvent('balepatch:colors', { detail: JSON.stringify({ map }) }));
  }
  const loaded = (v) => { items = norm(v); send(); BP.refreshHeader(); document.dispatchEvent(new CustomEvent('balepatch:colors-changed')); };
  BP.storage.get(KEY, {}).then(loaded);
  BP.storage.onChange(KEY, loaded);
  // data-main.js may start after us (both run at document_idle): it asks on start, and we send again once the page has settled.
  document.addEventListener('balepatch:colors-ask', send);
  setTimeout(send, 1500);

  const colorOf = (key) => { const x = items[uidOf(key)]; return x ? x.c : null; };
  function setColor(key, c, name) {
    const uid = uidOf(key);
    if (!uid) return Promise.resolve();
    const next = { ...items };
    if (c && NAMES.has(c)) next[uid] = { c, name: name || (String(key) === String(BP.chatKey()) && BP.chatName(key)) || (items[uid] && items[uid].name) || '' };
    else delete next[uid];
    items = next;
    send();
    BP.refreshHeader();
    return BP.storage.set(KEY, next);
  }

  // ---- the picker ----
  let pop = null;
  function close() {
    if (!pop) return;
    pop.remove();
    pop = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('mousedown', onDown, true);
  }
  function onKey(e) {
    if (!pop) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
  }
  function onDown(e) { if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('[data-bp-hdr="color"]'))) close(); }
  // A chat's name for a chat that may not be the open one (picked from a row's menu): Bale's loaded chats, else what was saved.
  function nameOf(key) {
    const uid = uidOf(key);
    if (String(key) === String(BP.chatKey())) { const n = BP.chatName(key); if (n) return n; }
    try { const r = BP.data('chats'); const it = r && r.ok && r.list.find((x) => String(x.uid) === uid); if (it && it.name) return it.name; } catch (_) { /* ignore */ }
    return (items[uid] && items[uid].name) || '';
  }
  // opts.at = {x, y}: open there (a right-click on a row) instead of under the header button.
  function pick(key, opts) {
    opts = opts || {};
    key = key || BP.chatKey();
    if (!key) { BP.toast('اول یک گفت‌وگو را باز کنید'); return; }
    if (pop) { close(); if (!opts.at) return; }
    const realName = nameOf(key);
    const name = realName || 'این گفت‌وگو';
    const now = colorOf(key);
    const choose = (c) => {
      close();
      setColor(key, c, realName);
      BP.toast(c ? `«${name}» در فهرست ${NAMES.get(c)} شد` : `رنگ «${name}» برداشته شد`);
    };
    const sw = COLORS.map(([c, label]) => BP.el('button', { type: 'button', class: 'bp-cc-sw', 'data-bp-color': c, 'aria-pressed': String(now === c), title: label, text: label, onclick: () => choose(c) }));
    sw.push(BP.el('button', { type: 'button', class: 'bp-cc-sw bp-cc-none', 'aria-pressed': String(!now), title: 'بی‌رنگ', text: 'بی‌رنگ', onclick: () => choose(null) }));
    pop = BP.isolate(BP.el('div', { class: 'bp-cc-pop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'رنگ گفت‌وگو در فهرست' }, [
      BP.el('div', { class: 'bp-cc-title', text: `رنگ «${name}» در فهرست گفت‌وگوها` }),
      BP.el('div', { class: 'bp-cc-grid' }, sw),
      BP.el('div', { class: 'bp-cc-foot', text: 'رنگ فقط در همین مرورگر دیده می‌شود.' }),
    ]));
    document.body.append(pop);
    const anchor = opts.at ? null : document.querySelector('[data-bp-hdr="color"]');
    const w = pop.offsetWidth, h = pop.offsetHeight;
    if (opts.at) {
      const x = Number(opts.at.x) || 0, y = Number(opts.at.y) || 0;
      Object.assign(pop.style, { top: Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px', left: Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px' });
    } else if (anchor && anchor.getBoundingClientRect().width) {
      const r = anchor.getBoundingClientRect();
      Object.assign(pop.style, { top: Math.min(innerHeight - h - 8, r.bottom + 6) + 'px', left: Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px' });
    } else Object.assign(pop.style, { top: '12vh', left: Math.max(8, innerWidth / 2 - w / 2) + 'px' });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    const focus = pop.querySelector('[aria-pressed="true"]');
    if (focus) focus.focus();
  }

  // «رنگ گفت‌وگو» in the chat header's ⋮ menu (until 0.4.30 a header button; the owner had it moved there, 2026-11-21).
  // The picker opens where the item was.
  const MENU_ICON = ICON.replace('<path ', '<path stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="none" ').replace(/<circle /g, '<circle fill="currentColor" ');
  if (BP.chatMenu) BP.chatMenu.add({
    id: 'color-chat', icon: MENU_ICON,
    title: (key) => { const c = colorOf(key); return c ? `رنگ گفت‌وگو: ${NAMES.get(c)}` : 'رنگ گفت‌وگو'; },
    onPick(t) {
      BP.chatMenu.close();
      setTimeout(() => pick(t && t.key, t && t.x ? { at: { x: t.x, y: t.y } } : null), 0);
    },
  });

  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyK')) { e.preventDefault(); e.stopPropagation(); pick(); }
  }, true);

  // «رنگ گفت‌وگو» in the menu Bale opens on a chat row (menu.js BP.rowMenu). Bale's menu is closed first (one Escape
  // while it is drawn), then the picker opens where the row was right-clicked.
  let rowPicks = 0, rowNoUid = 0;
  if (BP.rowMenu) BP.rowMenu.add({
    id: 'color-row', title: 'رنگ گفت‌وگو', icon: MENU_ICON,
    onPick(t) {
      BP.rowMenu.close();
      if (!t || !t.uid) { rowNoUid += 1; BP.toast('شناسهٔ این گفت‌وگو پیدا نشد'); return; }
      rowPicks += 1;
      setTimeout(() => pick(t.uid, { at: { x: t.x, y: t.y } }), 0);
    },
  });

  BP.chatColors = {
    colors: COLORS,
    colorOf,
    set: setColor,
    pick,
    count: () => Object.keys(items).length,
    all: () => ({ ...items }),
    // Colour one of the extension's own rows (the unread view, the recent-chats switcher) like Bale's row.
    apply(row, key) { const c = colorOf(key); if (c) row.setAttribute('data-bp-color', c); else row.removeAttribute('data-bp-color'); return row; },
    stats() {
      let r = null;
      try { r = BP.data('colorstats'); } catch (_) { r = null; }
      return { saved: Object.keys(items).length, rowPicks, rowNoUid, ...(r && r.ok ? r : { rows: -1 }) };
    },
  };
})();
