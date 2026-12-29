// Shared helpers: items added to the menu Bale opens on a message, asking the page-world data script, small UI bits.
// Message menu (from Bale's public code, MessageMenu.tsx, and the owner's real-page panel, 2026-11-14):
// div[aria-label="message-menu"] > reactions bar, then div[role=menu] > div[role=menu] (MenuWrapper) > div (MainItems) >
// items: div.MenuItem_<hash> > [svg icon, div.MenuContent > bdi title (+ bdi description)], with no sentry marker.
// An older Menu.tsx renders li[data-sentry-component=MenuItem] > [icon div, p title]. A useEffect fixes MenuWrapper's
// inline height right after render with the overflow hidden, so an added item must grow it (fitMenu).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.menuReady) return;
  BP.menuReady = true;

  const MSG = '.message-item';
  const MENU = '[aria-label="message-menu"]';
  const TITLE = 'bdi, p';
  const items = []; // { id, title, icon, hidden?(msgEl), onPick(msgEl) }
  let lastMsg = null; // { el, at } — the message the menu was opened on
  const stats = { menusSeen: 0, injected: 0, noMessage: 0, noTemplate: 0 };

  const remember = (e) => {
    const m = e.target && e.target.closest && e.target.closest(MSG);
    if (m) lastMsg = { el: m, at: Date.now() };
  };
  window.addEventListener('contextmenu', remember, true);
  window.addEventListener('pointerdown', remember, true); // Bale's ⋯ button on a message opens the same menu
  const fresh = () => lastMsg && lastMsg.el.isConnected && Date.now() - lastMsg.at < 15000;

  function templateIn(menu) {
    const marked = menu.querySelector('li[data-sentry-component="MenuItem"]:not([data-bp-item])');
    if (marked) return marked;
    for (const t of menu.querySelectorAll(TITLE)) {
      if (t.closest('[data-bp-item]')) continue;
      for (let el = t; el && el.parentElement && el.parentElement !== menu; el = el.parentElement) {
        const others = Array.from(el.parentElement.children).filter((c) => c !== el && !c.hasAttribute('data-bp-item') && c.querySelector(TITLE) && c.querySelector('svg, img'));
        if (others.length && el.querySelector('svg, img')) return el;
      }
    }
    return null;
  }

  function build(src, item, msgEl) {
    const li = src.cloneNode(true);
    li.setAttribute('data-bp-item', item.id);
    li.removeAttribute('id');
    li.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    const old = li.querySelector('svg, img');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    if (old && old.nodeName.toLowerCase() === 'svg') for (const at of ['class', 'style']) if (old.getAttribute(at)) svg.setAttribute(at, old.getAttribute(at));
    svg.setAttribute('width', (old && old.getAttribute('width')) || '24');
    svg.setAttribute('height', (old && old.getAttribute('height')) || '24');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.innerHTML = item.icon;
    if (old) old.replaceWith(svg);
    else li.prepend(svg);
    const titles = li.querySelectorAll(TITLE);
    titles.forEach((t, i) => { if (i) t.remove(); });
    (titles[0] || li).textContent = item.title;
    li.__bpTarget = msgEl;
    return li;
  }

  // Layout of our items (owner, 2026-12-19: five full rows pushed Bale's menu out of the window and hid the reactions):
  // 'row' (default) puts them as icon buttons in ONE row under Bale's items, 'list' keeps the old full rows.
  // `menu.off` lists item ids not to show at all. Both are set in the about window and the popup.
  const menuCfg = { layout: 'row', off: [] };
  Promise.all([BP.storage.get('menu.layout', 'row'), BP.storage.get('menu.off', [])]).then(([l, o]) => {
    menuCfg.layout = l === 'list' ? 'list' : 'row';
    menuCfg.off = Array.isArray(o) ? o : [];
  }, () => {});
  if (BP.storage.onChange) {
    BP.storage.onChange('menu.layout', (v) => { menuCfg.layout = v === 'list' ? 'list' : 'row'; });
    BP.storage.onChange('menu.off', (v) => { menuCfg.off = Array.isArray(v) ? v : []; });
  }

  function buildButton(item, msgEl) {
    const b = document.createElement('div');
    b.setAttribute('data-bp-item', item.id);
    b.setAttribute('role', 'menuitem');
    b.setAttribute('title', item.title);
    b.setAttribute('aria-label', item.title);
    b.className = 'bp-mrow-btn';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.innerHTML = item.icon;
    const t = document.createElement('bdi'); // read by menu-keys.js (letters) and screen readers; not shown
    t.className = 'bp-mrow-t';
    t.textContent = item.title;
    b.append(svg, t);
    b.__bpTarget = msgEl;
    return b;
  }

  function inject() {
    const menu = document.querySelector(MENU);
    if (!menu || !fresh()) return;
    const todo = items.filter((it) => !menuCfg.off.includes(it.id) && !menu.querySelector(`[data-bp-item="${it.id}"]`) && !(it.hidden && it.hidden(lastMsg.el)));
    if (!todo.length) return;
    const src = templateIn(menu);
    if (!src) return;
    let li;
    if (menuCfg.layout === 'row') {
      let row = menu.querySelector('[data-bp-row]');
      if (!row) {
        row = document.createElement('div');
        row.className = 'bp-mrow';
        row.setAttribute('data-bp-row', '');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', 'بله‌پچ');
        src.parentNode.append(row);
      }
      for (const it of todo) { row.append(buildButton(it, lastMsg.el)); stats.injected += 1; }
      stats.rowMenus = (stats.rowMenus || 0) + 1;
      li = row;
    } else {
      for (const it of todo) {
        li = build(src, it, lastMsg.el);
        src.parentNode.append(li);
        stats.injected += 1;
      }
    }
    lastLi = li;
    fitMenu(menu, li);
    watchMenu(menu);
    setTimeout(() => fitMenu(menu, li), 300); // safety net; the observer below normally does it at once
  }
  // Bale's useEffect writes MenuWrapper's inline height after the menu is drawn; refit the moment it does, instead of on
  // timers (the owner saw our items arrive visibly late, 0.4.4). fitMenu writes only changed values, so this settles.
  let lastLi = null, watched = null;
  function watchMenu(menu) {
    if (watched === menu) return;
    watched = menu;
    new MutationObserver(() => { if (lastLi && lastLi.isConnected) fitMenu(menu, lastLi); })
      .observe(menu, { attributes: true, attributeFilter: ['style'], subtree: true });
  }
  const setStyle = (n, k, v) => { if (n.style[k] !== v) n.style[k] = v; };
  function fitMenu(menu, li) {
    if (!li.isConnected) return;
    const list = li.parentNode;
    for (let n = list.parentElement; n && n !== menu.parentElement; n = n.parentElement) {
      const h = n.style.height;
      if (!h || !/px$/.test(h)) continue;
      const need = n === list.parentElement ? list.offsetHeight + 8 : n.scrollHeight;
      if (parseFloat(h) < need) setStyle(n, 'height', need + 'px');
      if (!n.__bpCapped && n.style.maxHeight && /px$/.test(n.style.maxHeight) && parseFloat(n.style.maxHeight) < need) setStyle(n, 'maxHeight', need + 'px');
    }
    const box = menu.getBoundingClientRect();
    const over = box.bottom - (window.innerHeight - 8);
    if (over > 0) {
      const pos = getComputedStyle(menu).position === 'static' ? menu.parentElement : menu;
      const top = parseFloat(getComputedStyle(pos).top);
      if (pos && Number.isFinite(top)) setStyle(pos, 'top', Math.max(8, top - over) + 'px');
    }
    // Still shorter than its items (a max-height from Bale's own CSS, or a window too short for ten items): let the
    // wrapper scroll instead of hiding the last items. The owner's panel showed it 488px inline but 325px drawn.
    const wrap = list.parentElement;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    const room = window.innerHeight - 8 - r.top;
    if (r.bottom > window.innerHeight - 8 && room > 120) { wrap.__bpCapped = true; setStyle(wrap, 'maxHeight', Math.floor(room) + 'px'); }
    if (wrap.style.overflowY !== 'auto' && (wrap.clientHeight + 2 < wrap.scrollHeight || r.bottom > window.innerHeight - 8)) {
      wrap.style.overflowY = 'auto';
      stats.menuScroll = (stats.menuScroll || 0) + 1;
    }
  }

  // The message menu is watched by its own observer, not BP.onDomChange (throttled to spare background tabs): a
  // MutationObserver callback runs before the browser paints, so our items appear with Bale's, not a beat later.
  let seenMenu = null;
  function onMenu() {
    const menu = document.querySelector(MENU);
    if (!menu) return;
    if (menu !== seenMenu) {
      seenMenu = menu;
      stats.menusSeen += 1;
      if (!fresh()) stats.noMessage += 1;
      else if (!templateIn(menu)) stats.noTemplate += 1;
    }
    inject();
  }
  new MutationObserver(BP.safe(onMenu)).observe(document.documentElement, { childList: true, subtree: true });
  BP.onDomChange(onMenu);

  // The click is taken at the window, in the capture phase, before anything of Bale's can see or stop it.
  const own = (e) => e.target && e.target.closest && e.target.closest('[data-bp-item]');
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => window.addEventListener(t, (e) => { if (own(e)) e.stopPropagation(); }, true));
  window.addEventListener('click', (e) => {
    const li = own(e);
    if (!li) return;
    e.stopPropagation();
    e.preventDefault();
    if (li.__bpDone) return;
    li.__bpDone = true;
    const id = li.getAttribute('data-bp-item');
    const chat = chatItems.find((x) => x.id === id);
    if (chat) {
      const r = li.getBoundingClientRect();
      chatStats.picks += 1;
      BP.safe(chat.onPick)({ ...li.__bpTarget, x: Math.round(r.left + r.width / 2), y: Math.round(r.top) });
      return;
    }
    const it = items.find((x) => x.id === id) || rowItems.find((x) => x.id === id);
    if (it) BP.safe(it.onPick)(li.__bpTarget);
  }, true);

  // ---- items in Bale's chat-row menu (right-click on a chat in the chat list, the search results and so on) ----
  // DialogMenu.new.tsx (chunk 3254) renders ContextMenuFC: a ul (MenuWrapper, data-sentry-component="ContextMenuFC",
  // data-sentry-source-file="DialogMenu.new.tsx") of li[data-sentry-component="MenuItem"] > div.MenuIconWrapper (svg) +
  // p.Title, the same shape as Menu.tsx. It is drawn by NewContextMenuManager (NewContextMenu.tsx, chunk 3254), not by
  // the ContextMenuProvider that Bale's Esc handler checks, so an Escape does not close it: Bale's Esc goes on to its
  // other duties and opens the search page (0.4.14 sent one; the owner saw the list jump to the search page). The
  // manager draws an empty backdrop over the whole window beside the menu (its class is hashed, no sentry marker) whose
  // React onClick closes the menu, so a click dispatched on that backdrop closes it the way a click outside it would.
  // The row the menu belongs to is the one last right-clicked; its chat id is data-bp-uid, written by data-main.js.
  const ROWMENU = 'ul[data-sentry-component="ContextMenuFC"], [data-sentry-source-file="DialogMenu.new.tsx"][data-sentry-component="ContextMenuFC"]';
  const ROW = '[data-sentry-element="DialogList"], [aria-label="dialog-item"]';
  const rowItems = []; // { id, title, icon, onPick({row, uid, x, y}) }
  let lastRow = null;  // { row, x, y, at }
  const rowStats = { opens: 0, rowMenus: 0, injected: 0, noRow: 0, noTemplate: 0, closed: 0, leftOpen: 0 };
  window.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (!t || !t.closest || t.closest('.bp-ui')) return;
    const row = t.closest(ROW) || (t.querySelector && t.querySelector(ROW));
    if (!row) return;
    rowStats.opens += 1;
    lastRow = { row, x: e.clientX, y: e.clientY, at: Date.now() };
  }, true);
  const rowFresh = () => lastRow && Date.now() - lastRow.at < 15000;
  let seenRowMenu = null;
  function onRowMenu() {
    if (!rowItems.length) return;
    const menu = document.querySelector(ROWMENU);
    if (!menu) return;
    const first = menu !== seenRowMenu;
    if (first) { seenRowMenu = menu; rowStats.rowMenus += 1; }
    if (!rowFresh()) { if (first) rowStats.noRow += 1; return; }
    const todo = rowItems.filter((it) => !menu.querySelector(`[data-bp-item="${it.id}"]`));
    if (!todo.length) return;
    const src = menu.querySelector('li[data-sentry-component="MenuItem"]:not([data-bp-item])') || templateIn(menu);
    if (!src) { if (first) rowStats.noTemplate += 1; return; }
    const target = { ...lastRow, uid: lastRow.row.getAttribute('data-bp-uid') || '' };
    if (!target.uid) { const r = BP.data('rowuid', lastRow.row); if (r && r.ok) target.uid = r.uid; }
    let li = null;
    for (const it of todo) {
      li = build(src, it, target);
      src.parentNode.append(li);
      rowStats.injected += 1;
    }
    keepInWindow(menu); // Bale placed it for its own items
  }
  new MutationObserver(BP.safe(onRowMenu)).observe(document.documentElement, { childList: true, subtree: true });
  BP.rowMenu = {
    add: (item) => { rowItems.push(item); },
    // Close Bale's chat-row menu by a click on its backdrop (see above): an empty element beside one of the menu's
    // ancestors that covers nearly the whole window. Never an Escape. If no backdrop is found the menu is left open;
    // our own window opens above it and Bale closes it at the next click outside.
    close() {
      const menu = document.querySelector(ROWMENU);
      if (!menu) return 'gone';
      for (let n = menu; n && n.parentElement && n !== document.body; n = n.parentElement) {
        for (const s of n.parentElement.children) {
          if (s === n || s.children.length || s.textContent.trim() || s.closest('.bp-ui')) continue;
          const r = s.getBoundingClientRect();
          if (r.width < window.innerWidth * 0.9 || r.height < window.innerHeight * 0.9) continue;
          const x = Math.round(r.left + 4), y = Math.round(r.top + 4);
          s.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y }));
          rowStats.closed += 1;
          return 'backdrop';
        }
      }
      rowStats.leftOpen += 1;
      return 'left-open';
    },
    stats: () => ({ ...rowStats }),
  };

  // ---- items in the chat header's ⋮ menu (0.4.31; owner, 2026-11-21: move the colour and notes buttons there) ----
  // MoreMenu.tsx (Chat chunk): div[data-sentry-component="MoreMenuFC"] > IconButton (⋮). Its click opens MenuManager
  // (MenuManager.tsx, index module 13855): a portal holding a fixed div (z-index 15, placed at the click) > ul (Menu.tsx
  // MenuWrapper, data-testid="menu-wrapper") > li[data-sentry-component="MenuItem"] > div.MenuIconWrapper (svg) + p.Title
  // (video call, «رفتن به اولین پیام», clear history, block, report, delete, leave). MenuManager closes it on a click,
  // mousedown or touchstart anywhere outside that fixed div (document listeners, capture phase); an Escape does not.
  // Other menus draw the same ul (data-testid="menu-wrapper" appears in several chunks), so a new one counts as the ⋮
  // menu only when it appears within 1.5 s of a click on MoreMenuFC. Clicks on our items are taken at the window (above),
  // so Bale's outside-click listener never sees them; BP.chatMenu.close() dispatches a mousedown on body, which is outside.
  const MORE = '[data-sentry-component="MoreMenuFC"]';
  const CHATMENU = 'ul[data-testid="menu-wrapper"]';
  const chatItems = []; // { id, title (string or fn(key)), icon, hidden?(key), onPick({key, x, y}) }
  let moreAt = 0;
  const chatStats = { opens: 0, menus: 0, injected: 0, noTemplate: 0, noKey: 0, picks: 0, closed: 0, leftOpen: 0 };
  ['pointerdown', 'click'].forEach((t) => window.addEventListener(t, (e) => {
    const m = e.target && e.target.closest && e.target.closest(MORE);
    if (!m || e.target.closest('.bp-ui')) return;
    moreAt = Date.now();
    if (t === 'click') chatStats.opens += 1;
  }, true));
  function keepInWindow(menu) {
    const over = menu.getBoundingClientRect().bottom - (window.innerHeight - 8);
    if (over <= 0) return;
    for (let n = menu; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position !== 'static') { const top = parseFloat(cs.top); if (Number.isFinite(top) && cs.top !== 'auto') setStyle(n, 'top', Math.max(8, top - over) + 'px'); break; }
    }
  }
  function onChatMenu() {
    if (!chatItems.length) return;
    let ul = document.querySelector('ul[data-bp-chatmenu]');
    if (!ul && Date.now() - moreAt < 1500) {
      ul = Array.from(document.querySelectorAll(CHATMENU)).find((u) => !u.closest(MORE) && !u.closest('[aria-label="message-menu"]') && !u.closest('.bp-ui') && u.getClientRects().length) || null;
      if (ul) { ul.setAttribute('data-bp-chatmenu', ''); chatStats.menus += 1; }
    }
    if (!ul) return;
    const key = BP.chatKey();
    if (!key) { if (!ul.__bpNoKey) { ul.__bpNoKey = true; chatStats.noKey += 1; } return; }
    const todo = chatItems.filter((it) => !ul.querySelector(`[data-bp-item="${it.id}"]`) && !(it.hidden && it.hidden(key)));
    if (!todo.length) return;
    const src = ul.querySelector('li[data-sentry-component="MenuItem"]:not([data-bp-item])') || templateIn(ul);
    if (!src) { if (!ul.__bpNoTpl) { ul.__bpNoTpl = true; chatStats.noTemplate += 1; } return; }
    for (const it of todo) {
      const li = build(src, { ...it, title: typeof it.title === 'function' ? it.title(key) : it.title }, { key });
      li.querySelectorAll('[style]').forEach((n) => n.style.removeProperty('color')); // Bale colours «block» red
      li.classList.forEach((c) => { if (/selected|disabled/i.test(c)) li.classList.remove(c); });
      src.parentNode.append(li);
      chatStats.injected += 1;
    }
    keepInWindow(ul);
  }
  new MutationObserver(BP.safe(onChatMenu)).observe(document.documentElement, { childList: true, subtree: true });
  BP.chatMenu = {
    add: (item) => { chatItems.push(item); },
    close() {
      const ul = document.querySelector('ul[data-bp-chatmenu]');
      if (!ul) return 'gone';
      const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, composed: true, view: window, clientX: 1, clientY: 1 });
      ev.bpSynthetic = true;
      document.body.dispatchEvent(ev);
      chatStats.closed += 1;
      setTimeout(() => { if (ul.isConnected) chatStats.leftOpen += 1; }, 400);
      return 'mousedown';
    },
    stats: () => ({ ...chatStats, now: !!document.querySelector('ul[data-bp-chatmenu]'), more: !!document.querySelector(MORE) }),
  };

  // One Escape, and only while the menu is still drawn, dispatched on body as a real key would be (never on window).
  // Since the build of 2026-12 MessageMenu.tsx is drawn by NewContextMenuManager (NewContextMenu.tsx, chunk 9065),
  // which closes on a window keydown listener in the CAPTURE phase and calls stopPropagation, so a real Esc never
  // reaches MainRoutes' window bubble listener (handleEscShortcut: modal, ContextMenuProvider menu, select mode, else
  // close the chat). An event dispatched on window itself is at its target there, where stopPropagation does not stop
  // the other window listeners: the menu closed and the chat closed with it (owner, 2026-12-19: «یادداشت روی پیام»
  // left the chat; tasks, reminders and the rest did too). From body the older ContextMenuProvider menu still closes,
  // through handleEscShortcut's bubble listener. Until 0.4.5 two were sent, which left the chat as well.
  BP.closeMenu = function () {
    if (!document.querySelector(MENU)) return;
    // Marked, so our own Esc handlers (message mode, the list) leave it to Bale.
    const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true, composed: true });
    ev.bpSynthetic = true;
    (document.body || document.documentElement).dispatchEvent(ev);
  };
  BP.messageMenu = {
    add: (item) => { items.push(item); },
    stats: () => ({ ...stats, layout: menuCfg.layout, off: menuCfg.off.length }),
    list: () => items.map(({ id, title }) => ({ id, title })), // for the settings (about window)
  };

  // ---- the page-world data script (src/core/data-main.js), answered synchronously ----
  BP.data = function (cmd, target, extra) {
    let res = null;
    const on = (e) => { try { res = JSON.parse(e.detail || '{}'); } catch (_) { res = {}; } };
    document.addEventListener('balepatch:data-result', on);
    (target || document).dispatchEvent(new CustomEvent('balepatch:data', { bubbles: true, detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:data-result', on);
    return res || { ok: false, reason: 'no-answer' };
  };
  BP.onDataChange = (cb) => document.addEventListener('balepatch:data-changed', () => BP.safe(cb)());

  // ---- small shared bits ----
  // Keep Bale's own React handlers (on ancestor elements, or at the root) from seeing events on our nodes.
  BP.isolate = function (node) {
    ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'keypress', 'input', 'paste', 'touchstart', 'touchend', 'wheel']
      .forEach((t) => node.addEventListener(t, (e) => e.stopPropagation()));
    return node;
  };
  BP.copyText = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* no focus or no permission */ }
    const ta = BP.el('textarea', { style: 'position:fixed;top:-1000px;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
    ta.remove();
    return ok;
  };
  const PALETTE = ['#e17076', '#7bc862', '#65aadd', '#a695e7', '#ee7aae', '#6ec9cb', '#faa774', '#5e9cec'];
  BP.avatar = function (key, name, src) {
    if (src) return BP.el('img', { class: 'bp-avatar', src, alt: '' });
    let h = 0;
    for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const words = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    return BP.el('div', { class: 'bp-avatar bp-avatar-initials', style: `background:${PALETTE[h % PALETTE.length]}`, text: words.length ? words[0][0].toUpperCase() : '؟' });
  };
  // Persian date and time, e.g. «۲۴ آبان، ۱۰:۳۰» (the year only when it is not this year).
  BP.faDateTime = function (ts, withYear) {
    const d = new Date(ts);
    const sameYear = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(d) === new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(new Date());
    const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', ...(withYear || !sameYear ? { year: 'numeric' } : {}) }).format(d);
    const time = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return `${date}، ${time}`;
  };
  // The open chat's key (uid[#threadId]) or null.
  BP.chatKey = function () {
    const H = BP.recentChatsHistory;
    const ref = H && H.parseChatUrl(location.href);
    return ref ? H.keyOf(ref) : null;
  };
  // The open chat's name: from what recent-chats stored, else the header.
  BP.chatName = function (key) {
    const st = BP.recentChats && BP.recentChats.state();
    const it = st && st.items.find((i) => i.key === (key || BP.chatKey()));
    if (it && it.name) return it.name;
    const h = BP.recentChats && BP.recentChats.readHeader && BP.recentChats.readHeader();
    return (h && h.name) || '';
  };
  BP.chatAvatar = function (key) {
    const st = BP.recentChats && BP.recentChats.state();
    const it = st && st.items.find((i) => i.key === key);
    return (it && it.avatar) || null;
  };
  // ---- small buttons beside the open chat's title in Bale's header ----
  // They go at the start of the title <p> (so a long, cut-off name never hides them); they hold only svg icons with no
  // text, so the name read from that <p> (recent-chats' titleOf) is unchanged. Each slot: { id, order, build(key) }.
  const headerSlots = [];
  const visibleBar = () => Array.from(document.querySelectorAll('[aria-label="ChatAppBar"]')).reverse().find((b) => b.getBoundingClientRect().height > 0) || null;
  BP.headerBar = visibleBar;
  // Bale's header (AppBar in the Chat chunk): ChatAppBar > AppbarBase > [back IconButton, avatar, PeerInfo (title p),
  // div.ButtonsWrapper > IconButtons with a 24px svg (call, search, ⋮)]. Our buttons go at the start of ButtonsWrapper,
  // each a shallow clone of one of Bale's IconButtons (so it gets Bale's size, hover and spacing) holding our own svg.
  // Found by shape, not by the hashed class: the last element in the bar, outside the title, whose children are all small
  // elements holding an svg and no img.
  // While a voice message or music plays, Bale draws its audio bar (AudioBar.new.tsx: AudioBarContainer >
  // ProgressBarWrapper > ButtonsWrapper [close, speed], AudioText, Transport [⏮ ▶ ⏭], no sentry marker) inside the
  // ChatAppBar, under the title row, and its button groups have the same shape; 0.4.21 and before took the last match,
  // the wrapper of its ⏭ button (owner, 2026-11-17). So only groups that share the title's row count: the match whose
  // nearest common ancestor with the title is deepest (the title row, not the whole bar), and none lying wholly below
  // the title row; among those, as before, the last in document order.
  function actionsOf(bar, title) {
    const depth = (n) => { let k = 0; for (; n && n !== bar; n = n.parentElement) k += 1; return k; };
    const shared = (d) => { let a = d; while (a && a !== bar && !a.contains(title)) a = a.parentElement; return depth(a); };
    const row = title.closest('[aria-label="ChatAppBar"] > * > *') || title;
    const rowBottom = row.getBoundingClientRect().bottom;
    let best = null, bestDepth = -1;
    hdrStats.audioBar = !!audioBarIn(bar);
    hdrStats.below = 0;
    for (const d of bar.querySelectorAll('div')) {
      if (d.contains(title) || d.closest('.bp-hdr') || d.querySelector('img')) continue;
      const kids = Array.from(d.children).filter((c) => !c.classList.contains('bp-hdr'));
      if (!kids.length || !kids.every((c) => c.querySelector('svg') && c.getBoundingClientRect().width <= 64)) continue;
      const r = d.getBoundingClientRect();
      if (r.height > 0 && rowBottom > 0 && r.top >= rowBottom) { hdrStats.below += 1; continue; }
      const k = shared(d);
      if (k >= bestDepth) { best = d; bestDepth = k; } // document order: the last of the deepest is the buttons group
    }
    return best;
  }
  // Bale's audio bar inside the header, found by shape: a direct-ish block of the bar that holds a `dir="ltr"` group of
  // buttons and text, and does not hold the title.
  function audioBarIn(bar) {
    return Array.from(bar.querySelectorAll('div[dir="ltr"]')).find((d) => d.querySelector('svg') && !d.closest('.bp-hdr')) || null;
  }
  const hdrStats = { below: 0, audioBar: false };
  function nativeButton(node, template) {
    const b = template.cloneNode(false);
    ['data-testid', 'id', 'aria-describedby', 'aria-expanded', 'data-state'].forEach((a) => b.removeAttribute(a));
    b.classList.add('bp-hnative');
    node.classList.forEach((c) => { if (c !== 'bp-hbtn') b.classList.add(c); });
    b.setAttribute('title', node.getAttribute('title') || '');
    b.setAttribute('aria-label', node.getAttribute('aria-label') || '');
    if (b.tagName !== 'BUTTON') { b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); }
    const svg = node.querySelector('svg');
    if (svg) { svg.setAttribute('width', '24'); svg.setAttribute('height', '24'); b.append(svg); }
    const ts = template.querySelector('svg');
    const tint = ts && (getComputedStyle(ts).getPropertyValue('--bi-color').trim() || ts.getAttribute('color'));
    if (tint) b.style.color = tint;
    if (node.dataset.bpHdr) b.dataset.bpHdr = node.dataset.bpHdr;
    const fire = (e) => { e.preventDefault(); e.stopPropagation(); node.click(); };
    b.addEventListener('click', fire);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fire(e); });
    return b;
  }
  function placeHeader() {
    const bar = visibleBar();
    const key = BP.chatKey();
    if (!bar || !key) return;
    const title = Array.from(bar.querySelectorAll('p')).find((p) => !p.closest('.bp-hdr') && (p.textContent.trim() || p.querySelector('img[alt]')));
    if (!title) return;
    const actions = actionsOf(bar, title);
    const host = actions || title;
    let g = bar.querySelector('.bp-hdr');
    if (g && g.parentElement === host && host.firstElementChild === g && g.dataset.key === key && g.dataset.ver === String(headerVer)) { if (actions && !g.dataset.spaced) spaceLikeBale(actions, g); return; }
    if (g) g.remove();
    g = BP.isolate(BP.el('span', { class: 'bp-hdr bp-ui' + (actions ? ' bp-hdr-native' : ''), 'data-key': key, 'data-ver': String(headerVer) }));
    const template = actions && Array.from(actions.children).find((c) => !c.classList.contains('bp-hdr') && c.querySelector('svg'));
    for (const s of headerSlots) {
      const n = BP.safe(s.build)(key);
      if (n && s.id) n.dataset.bpHdr = s.id;
      if (n) g.append(template ? nativeButton(n, template) : n);
    }
    host.prepend(g);
    headerWhere = actions ? 'native' : 'title';
    if (actions) spaceLikeBale(actions, g);
  }
  // Bale's header buttons are spaced by something our shallow clones do not carry (the owner saw ours about 44px apart,
  // centre to centre, against about 63px for Bale's), so measure Bale's pitch and give each of ours the margin that makes
  // its pitch the same: pitch = width + 2 × margin + the container's gap.
  function spaceLikeBale(actions, g) {
    const bale = Array.from(actions.children).filter((c) => c !== g && c.getBoundingClientRect().width > 0);
    const ours = Array.from(g.children);
    if (bale.length < 2 || !ours.length) return;
    const mid = (r) => (r.left + r.right) / 2;
    const r0 = bale[0].getBoundingClientRect(), r1 = bale[1].getBoundingClientRect();
    const pitch = Math.abs(mid(r1) - mid(r0));
    const gap = parseFloat(getComputedStyle(actions).columnGap) || 0;
    const w = ours[0].getBoundingClientRect().width;
    if (!pitch || !w || pitch > 120) return;
    const m = Math.max(0, Math.round(((pitch - gap - w) / 2) * 10) / 10);
    ours.forEach((b) => { b.style.marginInline = m + 'px'; });
    g.dataset.spaced = '1';
    headerPitch = { bale: Math.round(pitch), margin: m };
  }
  let headerPitch = null;
  let headerWhere = 'none';
  BP.headerWhere = () => headerWhere;
  let headerVer = 0;
  BP.headerButton = (slot) => { headerSlots.push(slot); headerSlots.sort((a, b) => (a.order || 0) - (b.order || 0)); BP.refreshHeader(); };
  BP.refreshHeader = () => { headerVer += 1; BP.safe(placeHeader)(); };
  BP.onDomChange(placeHeader);
  BP.onUrlChange(() => BP.refreshHeader());
  // A small round icon button for the header (svg path markup, 24×24 viewBox).
  BP.iconButton = function (icon, label, onclick, extraClass) {
    const b = BP.el('button', { type: 'button', class: 'bp-hbtn' + (extraClass ? ' ' + extraClass : ''), title: label, 'aria-label': label, onclick: (e) => { e.preventDefault(); onclick(e); } });
    b.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
    return b;
  };
  // A key pressed with Alt only (no Ctrl, Shift or Meta), by its physical key so it works in the Persian layout too.
  // Which drawn line under a message bubble a click at clientY landed on: 'task', 'note' or null. Both are one ::after
  // box at the foot of .message-block's content (tasks.css / notes.css; with both, the task line is first), so its
  // place is computed from that box's height and the host's bottom padding and border.
  BP.markerHit = function (host, y) {
    const cs = getComputedStyle(host, '::after');
    if (!cs.content || cs.content === 'none' || cs.content === 'normal') return null;
    const hasTask = host.hasAttribute('data-bp-task'), hasNote = host.hasAttribute('data-bp-note');
    if (!hasTask && !hasNote) return null;
    const lines = hasTask && hasNote ? 2 : 1;
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    let h = parseFloat(cs.height);
    if (!Number.isFinite(h) || h <= 0) h = lines * (parseFloat(cs.lineHeight) || 20);
    const box = cs.boxSizing === 'border-box' ? h : h + pad;
    const hs = getComputedStyle(host);
    const bottom = host.getBoundingClientRect().bottom - (parseFloat(hs.paddingBottom) || 0) - (parseFloat(hs.borderBottomWidth) || 0);
    const top = bottom - box;
    if (y < top - 3 || y > bottom + 3) return null;
    if (lines === 2) return y < top + box / 2 ? 'task' : 'note';
    return hasTask ? 'task' : 'note';
  };
  BP.altKey = (e, code) => e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === code;

  // ---- buttons in Bale's left navigation rail ----
  // The rail is div[data-sentry-component="NavigationFC"]; each item is a div with style="order:N" (dialogs 1 … contacts
  // 5). An ordinary (non-active) item is cloned so the button gets Bale's own look; then its icon and title are swapped.
  // Spec: { id, order, title (tooltip), label, icon (svg markup, 24×24), onClick, bottom?, group? }. With bottom:true the
  // button sits at the foot of the rail: fixed to the rail's bottom edge when that works, else pushed down with
  // margin-top:auto. Buttons of the foot group that are next to each other but have a different `group` are parted by
  // a thin line (owner, 2026-11-17: related buttons together, a simple separator between the groups).
  const RAIL = '[data-sentry-component="NavigationFC"]';
  const railSpecs = [];
  function railItems(rail) {
    return Array.from(rail.querySelectorAll('div[style*="order"]'))
      .filter((d) => !d.hasAttribute('data-bp-rail') && !d.closest('[data-bp-rail]') && d.querySelector('svg'));
  }
  function plainItem(list) {
    // The active item carries an extra class, so take one whose class list is the most common.
    const count = new Map();
    list.forEach((d) => count.set(d.className, (count.get(d.className) || 0) + 1));
    let best = list[list.length - 1], n = 0;
    for (const d of list) { const c = count.get(d.className); if (c > n) { n = c; best = d; } }
    return best;
  }
  function buildRail(spec, src) {
    const btn = src.cloneNode(true);
    btn.setAttribute('data-bp-rail', spec.id);
    btn.removeAttribute('id');
    btn.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    btn.style.order = String(Math.round(spec.order * 10)); // CSS takes whole numbers only (92.5 was dropped)
    btn.removeAttribute('title'); // our own tooltip (railTip) replaces the browser's
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-label', spec.title);
    const old = btn.querySelector('svg');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const at of ['class', 'style', 'width', 'height']) if (old.getAttribute(at)) svg.setAttribute(at, old.getAttribute(at));
    if (!svg.getAttribute('width')) { svg.setAttribute('width', '24'); svg.setAttribute('height', '24'); }
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.innerHTML = spec.icon;
    old.replaceWith(svg);
    if (svg.parentElement && svg.parentElement !== btn) svg.parentElement.setAttribute('data-bp-rail-icon', '');
    // Drop any badge (unread count) the source item carried, then set the title.
    const leaves = () => Array.from(btn.querySelectorAll('*')).filter((n) => !n.closest('svg') && !n.children.length && n.textContent.trim());
    leaves().forEach((n) => { if (/^[\d۰-۹+]+$/.test(n.textContent.trim())) n.remove(); });
    const title = leaves().pop();
    if (title) { title.textContent = spec.label; title.setAttribute('data-bp-rail-label', ''); }
    btn.setAttribute('data-bp-size', footSize || 's');
    BP.isolate(btn);
    btn.addEventListener('click', (e) => { e.preventDefault(); BP.safe(spec.onClick)(e); hideTip(); setTimeout(markRail, 0); });
    if (spec.onContext) btn.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); hideTip(); BP.safe(spec.onContext)(e); });
    btn.addEventListener('mouseenter', () => onEnter(spec, btn));
    btn.addEventListener('mouseleave', () => { if (tipFor === btn) hideTip(); });
    if (spec.isOn && spec.isOn()) btn.setAttribute('data-bp-on', '');
    applyLook(spec, btn);
    return btn;
  }
  // spec.look() → {label, icon}: a button whose name and icon follow a state (the four-state list view, 0.5.1).
  function applyLook(spec, btn) {
    if (!spec.look) return;
    const lk = BP.safe(spec.look)();
    if (!lk) return;
    const sig = (lk.label || '') + '|' + (lk.icon || '');
    if (btn.__bpLook === sig) return;
    btn.__bpLook = sig;
    const lab = btn.querySelector('[data-bp-rail-label]');
    if (lab && lk.label && lab.textContent !== lk.label) lab.textContent = lk.label;
    const svg = btn.querySelector('svg');
    if (svg && lk.icon) svg.innerHTML = lk.icon;
  }
  // A button whose spec has `hidden()` returning true is not drawn (archive-rail.js: only when the account has an archive).
  const specShown = (spec) => !spec.hidden || !BP.safe(spec.hidden)();
  // The buttons with bottom:true form a group at the rail's foot, stacked upward from the highest order (the last one
  // sits lowest). position:fixed is tried first (it does not depend on how tall Bale's item list is); if fixed lands
  // elsewhere (an ancestor's transform) or the group would cover Bale's own items in a short window, the group stays in
  // the list after Bale's items instead, the first of it pushed down with margin-top:auto.
  // Our buttons are drawn more compactly than Bale's (owner, 2026-11-16: the rail was running out of room, and most
  // screens are shorter than his): size "s" (a smaller icon and label, little padding) first; when the group still
  // does not fit under Bale's items, size "xs" (icon only; the name stays in the tooltip); only then the flow fallback.
  // The chosen size is kept while the window's height, the foot of Bale's own items and the number of our buttons stay
  // the same (footKey), so the attribute does not flip on every DOM change; when one of them changes (the page was
  // still being drawn at the first try, a resize), the largest size is tried again.
  let footFlow = false, footSize = null, footKey = '';
  const railStats = { size: '—', flow: false, tries: 0 };
  function setSize(group, s) { for (const b of group) if (b.getAttribute('data-bp-size') !== s) b.setAttribute('data-bp-size', s); }
  // Separators: a div[data-bp-rail-sep] right before the first button (from the top) of every group but the first, in
  // the same parent and with the same CSS order, so the flow fallback keeps it in place; laid out by placeFoot.
  const SEP_GAP = 9; // the extra room a separator takes between two groups
  function separators(rail, specs, group) {
    const want = new Map();
    for (let i = 0; i + 1 < group.length; i++) {
      const lower = specs[i], upper = specs[i + 1]; // group runs from the lowest button up
      if ((lower.group || '') !== (upper.group || '')) want.set(lower.id, group[i]);
    }
    for (const sep of rail.querySelectorAll('[data-bp-rail-sep]')) {
      const b = want.get(sep.getAttribute('data-bp-rail-sep'));
      if (!b || sep.nextElementSibling !== b) sep.remove();
    }
    const out = new Map();
    for (const [id, b] of want) {
      let sep = b.previousElementSibling;
      if (!sep || sep.getAttribute('data-bp-rail-sep') !== id) {
        sep = document.createElement('div');
        sep.setAttribute('data-bp-rail-sep', id);
        sep.setAttribute('aria-hidden', 'true');
        b.before(sep);
      }
      if (sep.style.order !== b.style.order) sep.style.order = b.style.order;
      out.set(b, sep);
    }
    return out;
  }
  // 0.5.1 (owner, 2026-12-09: on short screens our buttons at the foot fell out of the window; «اگر فضا کم بود،
  // دکمه‌های بالایی را فشرده کنی تا همه جا بشوند»): Bale's own items above are compacted too, by a level on the rail
  // (data-bp-tight, drawn by core.css): 1 = less padding, a smaller name; 2 = icon only, the name in a title. The
  // layouts are tried from the roomiest: ours "s" with Bale's as drawn, then Bale's at 1 and at 2, then ours "xs" too;
  // only when none fits, the flow fallback.
  const COMBOS = [['s', 0], ['s', 1], ['s', 2], ['xs', 2]];
  let footTight = 0;
  function setTight(rail, n) {
    const want = n ? String(n) : null;
    if (rail.getAttribute('data-bp-tight') !== want) { if (want) rail.setAttribute('data-bp-tight', want); else rail.removeAttribute('data-bp-tight'); }
    railStats.tight = n;
    // Icon only: Bale's name becomes the item's title, so it still shows on hover.
    for (const d of railItems(rail)) {
      const name = d.getAttribute('data-bp-name') || ((d.lastElementChild || d).textContent || '').trim();
      if (!d.hasAttribute('data-bp-name') && name) d.setAttribute('data-bp-name', name);
      if (n >= 2) { if (!d.title && name) { d.title = name; d.setAttribute('data-bp-title', ''); } } else if (d.hasAttribute('data-bp-title')) { d.removeAttribute('title'); d.removeAttribute('data-bp-title'); }
    }
  }
  // Below 576px Bale turns the rail into a bar along the window's foot (Navigation.tsx: NavWrapper, a row-reversed
  // ItemsWrapper). Our buttons then make a compact row of their own on top of Bale's, inside the same bar, so the bar
  // grows by that row and Bale's page above it shrinks by as much (0.6.0.13; before, the bar was under the 100px limit
  // in placeFoot, which returned and left the buttons fixed at the window's side). Positions are percentages, so a
  // resize needs no new layout; names are shown when the longest fits its cell, else icons only.
  // Told by Bale's own items standing side by side, not by the bar's box, which our buttons can stretch.
  function isBar(rail) {
    const its = railItems(rail).map((d) => d.getBoundingClientRect()).filter((g) => g.width > 0);
    return its.length > 1 && Math.abs(its[0].left - its[1].left) > its[0].width / 2;
  }
  function clearPlace(group, seps) {
    group.forEach((b) => Object.assign(b.style, { position: '', top: '', left: '', width: '', boxSizing: '', zIndex: '', marginTop: '' }));
    for (const sep of seps.values()) Object.assign(sep.style, { position: '', top: '', left: '', zIndex: '', margin: '' });
  }
  function placeBar(rail, group, seps, width) {
    const n = group.length; // group runs from the last button (left end) to the first (right end)
    const key = 'bar|' + Math.round(width) + '|' + group.map((b) => b.getAttribute('data-bp-rail') + ':' + b.textContent).join();
    if (key !== footKey) {
      footKey = key; footFlow = false; footSize = null; footTight = 0;
      setTight(rail, 0);
      clearPlace(group, seps);
      rail.setAttribute('data-bp-bar', 's');
      setSize(group, 's');
      const widest = group.reduce((m, b) => { const l = b.querySelector('[data-bp-rail-label]'); if (!l) return m; const t = document.createRange(); t.selectNodeContents(l); return Math.max(m, t.getBoundingClientRect().width); }, 0);
      if (widest + 4 > width / n) { rail.setAttribute('data-bp-bar', 'xs'); setSize(group, 'xs'); }
      railStats.tries += 1;
    }
    group.forEach((b, i) => {
      b.style.left = (i * 100 / n) + '%';
      b.style.width = (100 / n) + '%';
      const sep = seps.get(b); // the line between this button and the one before it in order, i.e. on its right
      if (sep) sep.style.left = ((i + 1) * 100 / n) + '%';
    });
    railStats.size = 'bar-' + rail.getAttribute('data-bp-bar'); railStats.flow = false; railStats.separators = seps.size;
  }
  function placeFoot(rail) {
    const specs = railSpecs.filter((sp) => sp.bottom && rail.querySelector(`[data-bp-rail="${sp.id}"]`)).sort((a, b) => b.order - a.order);
    const group = specs.map((sp) => rail.querySelector(`[data-bp-rail="${sp.id}"]`));
    if (!group.length) { setTight(rail, 0); return; }
    const seps = separators(rail, specs, group); // button → the separator above it
    const flow = () => {
      footFlow = true;
      footSize = 'xs';
      setSize(group, 'xs');
      setTight(rail, 2);
      clearPlace(group, seps);
      group[group.length - 1].style.marginTop = 'auto';
      railStats.size = 'xs'; railStats.flow = true;
    };
    const r = rail.getBoundingClientRect();
    if (isBar(rail)) { placeBar(rail, group, seps, r.width); return; }
    if (r.height < 100) return;
    if (rail.hasAttribute('data-bp-bar')) { rail.removeAttribute('data-bp-bar'); clearPlace(group, seps); footKey = ''; }
    railStats.separators = seps.size;
    const others = Array.from(rail.querySelectorAll('div[style*="order"]')).filter((d) => !d.closest('[data-bp-rail]') && !d.hasAttribute('data-bp-rail-sep') && !group.some((b) => d.contains(b)));
    const lowestNow = () => others.reduce((m, d) => Math.max(m, d.getBoundingClientRect().bottom), 0);
    // The key leaves out where Bale's items end, since compacting them moves it.
    const key = window.innerHeight + '|' + Math.round(r.height) + '|' + group.length + '|' + others.length;
    if (key !== footKey) { footKey = key; footFlow = false; footSize = null; }
    if (footFlow) { flow(); return; }
    const fits = (s, tight) => {
      railStats.tries += 1;
      setTight(rail, tight);
      const lowest = lowestNow();
      setSize(group, s);
      let y = r.bottom - 10;
      const want = [], lines = [];
      for (let i = 0; i < group.length; i++) {
        const b = group[i];
        // A new group starts above this button: leave room and draw the line in the middle of the gap.
        if (i > 0 && seps.has(group[i - 1])) { y -= SEP_GAP; lines.push([seps.get(group[i - 1]), Math.round(y + (SEP_GAP + 1) / 2)]); }
        // The rail's width, set on the button too: an item whose CSS says width:100% (Bale's NavItem, the mock's)
        // was as wide as the window once fixed, an invisible band over the chat that took its clicks (2026-12-19).
        const w = Math.round(r.width);
        b.style.width = w + 'px';
        b.style.boxSizing = 'border-box';
        const h = b.offsetHeight || 60;
        y -= h;
        want.push([b, Math.round(y), Math.round(r.left)]);
        y -= 2;
      }
      for (const [b, top, left] of want) Object.assign(b.style, { position: 'fixed', top: top + 'px', left: left + 'px', zIndex: '5', marginTop: '' });
      for (const [sep, top] of lines) {
        const w = sep.offsetWidth || 26;
        Object.assign(sep.style, { position: 'fixed', top: top + 'px', left: Math.round(r.left + (r.width - w) / 2) + 'px', zIndex: '5', margin: '0' });
      }
      const off = want.some(([b, top, left]) => { const g = b.getBoundingClientRect(); return Math.abs(g.top - top) > 3 || Math.abs(g.left - left) > 3; });
      if (off) return null;
      return want[want.length - 1][1] >= lowest + 6;
    };
    if (footSize) {
      const ok = fits(footSize, footTight);
      if (ok) return;
      if (ok === null) { flow(); return; }
    }
    for (const [s, tight] of COMBOS) {
      const ok = fits(s, tight);
      if (ok === null) { flow(); return; }
      if (ok) { footSize = s; footTight = tight; railStats.size = s; railStats.flow = false; return; }
    }
    flow();
  }
  BP.railStats = () => ({ ...railStats });
  // Where a panel of size w×h opened from a rail button goes: beside the rail, its foot level with the button's; above
  // the bar when the rail lies along the window's foot. null when there is no rail (nor button) to stand by.
  BP.railSpot = (btn, w, h) => {
    const rail = document.querySelector(RAIL);
    const drawn = (n) => (n && n.getClientRects().length ? n.getBoundingClientRect() : null);
    const r = drawn(rail) || drawn(btn);
    if (!r) return null;
    const b = drawn(btn) || r;
    const inX = (x) => Math.max(8, Math.min(window.innerWidth - w - 8, x)), inY = (y) => Math.max(8, Math.min(window.innerHeight - h - 8, y));
    if (rail && isBar(rail)) return { left: inX(b.left + b.width / 2 - w / 2), top: Math.max(8, r.top - h - 8) };
    return { left: inX(r.left + r.width / 2 > window.innerWidth / 2 ? r.left - w - 8 : r.right + 8), top: inY(b.bottom - h) };
  };
  // Tooltip beside a rail button: its name, one line on what it does, and its shortcut (spec.tip may be a function, so
  // a count can be shown). Drawn by us rather than the title attribute, which shows late and only as plain text.
  // The hover is watched at the window (capture), not on each button: Bale may redraw the rail, and a page handler that
  // stops mouse events on the way down cannot hide it. The tip is re-attached when something removed it from the page.
  // 0.4.25 (owner, 2026-11-19: still no tooltip on the real page, while it shows on the mock): any scroll anywhere in the
  // page used to hide the tip at once, and a live Bale page scrolls something all the time (lists settling, images
  // loading), so the tip may have been hidden in the same instant it was drawn; now a scroll hides it only when the
  // button itself moved. The tip is also put in the browser's top layer (Popover API), above anything the page can
  // draw whatever its z-index, and after it is drawn its centre is probed: when something else is there (covered), the
  // button gets the browser's own title tooltip as a fallback. Each button also listens for mouseenter/mouseleave, in
  // case the window listeners never hear the hover.
  let tip = null, tipFor = null, tipRect = null;
  const tipStats = { hovers: 0, shown: 0, errors: 0, lastError: '—', inView: null, attached: null, topLayer: null, covered: 0, titles: 0, scrollKept: 0, scrollHid: 0, enters: 0 };
  function tipText(spec) {
    const text = typeof spec.tip === 'function' ? spec.tip() : spec.tip || spec.title;
    return [spec.label, text, spec.keys ? [].concat(spec.keys).join('  ') : ''].filter(Boolean).join('\n');
  }
  function showTip(spec, btn) {
    tipStats.hovers += 1;
    try {
      const text = typeof spec.tip === 'function' ? spec.tip() : spec.tip || spec.title;
      if (!tip) {
        tip = BP.el('div', { class: 'bp-rail-tip bp-ui', dir: 'rtl' });
        if (typeof tip.showPopover === 'function') tip.setAttribute('popover', 'manual');
      }
      if (!tip.isConnected) (document.body || document.documentElement).append(tip);
      tip.replaceChildren(
        BP.el('div', { class: 'bp-rail-tip-name', text: spec.label }),
        text ? BP.el('div', { class: 'bp-rail-tip-text', text }) : '',
        spec.keys ? BP.el('div', { class: 'bp-rail-tip-keys' }, [].concat(spec.keys).map((k) => BP.el('kbd', { text: k, dir: 'ltr' }))) : '',
      );
      tip.style.setProperty('display', 'block', 'important');
      if (tip.hasAttribute('popover')) {
        try { if (!tip.matches(':popover-open')) tip.showPopover(); tipStats.topLayer = tip.matches(':popover-open'); } catch (_) { tipStats.topLayer = false; }
      }
      const r = btn.getBoundingClientRect(), t = tip.getBoundingClientRect();
      const onRight = r.left > window.innerWidth / 2; // Bale's rail is on the right in RTL
      const bar = !!btn.closest('[data-bp-bar]'); // the rail along the window's foot: the tip goes above the button
      const left = bar ? Math.min(window.innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2) : onRight ? r.left - t.width - 10 : r.right + 10;
      const top = bar ? Math.max(8, r.top - t.height - 8) : Math.min(window.innerHeight - t.height - 8, Math.max(8, r.top + r.height / 2 - t.height / 2));
      Object.assign(tip.style, { left: Math.max(8, left) + 'px', top: top + 'px' });
      tip.setAttribute('data-side', bar ? 'top' : onRight ? 'left' : 'right');
      tipRect = { top: Math.round(r.top), left: Math.round(r.left) };
      const g = tip.getBoundingClientRect(), cs = getComputedStyle(tip);
      tipStats.shown += 1;
      tipStats.attached = tip.isConnected;
      tipStats.inView = g.width > 20 && g.height > 10 && g.left >= 0 && g.right <= window.innerWidth + 1 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.1;
      // Is the tip really what is drawn at its centre? (pointer-events is turned on for the probe only.)
      tip.style.pointerEvents = 'auto';
      const hit = document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2);
      tip.style.pointerEvents = '';
      const seen = !!(hit && (hit === tip || tip.contains(hit)));
      if (!seen || !tipStats.inView) {
        tipStats.covered += 1;
        if (!btn.title) { btn.title = tipText(spec); tipStats.titles += 1; }
      }
    } catch (err) {
      tipStats.errors += 1;
      tipStats.lastError = (err && err.name) || 'x';
      try { if (!btn.title) { btn.title = tipText(spec); tipStats.titles += 1; } } catch (_) { /* ignore */ }
    }
  }
  function hideTip() {
    tipFor = null;
    if (!tip) return;
    try { if (tip.hasAttribute('popover') && tip.matches(':popover-open')) tip.hidePopover(); } catch (_) { /* ignore */ }
    tip.style.setProperty('display', 'none', 'important');
  }
  const railOf = (n) => (n && n.nodeType === 1 && n.closest ? n.closest('[data-bp-rail]') : null);
  function onOver(e) {
    const b = railOf(e.target);
    if (!b) { if (tipFor && !railOf(e.relatedTarget)) hideTip(); return; }
    if (b === tipFor) return;
    const spec = railSpecs.find((sp) => sp.id === b.getAttribute('data-bp-rail'));
    if (!spec) return;
    tipFor = b;
    showTip(spec, b);
  }
  function onOut(e) {
    if (!tipFor) return;
    const to = e.relatedTarget;
    if (!to || !tipFor.contains(to)) hideTip();
  }
  for (const t of ['pointerover', 'mouseover']) window.addEventListener(t, onOver, true);
  for (const t of ['pointerout', 'mouseout']) window.addEventListener(t, onOut, true);
  window.addEventListener('blur', hideTip);
  // A scroll hides the tip only when it moved the button the tip belongs to.
  window.addEventListener('scroll', () => {
    if (!tipFor) return;
    const r = tipFor.isConnected ? tipFor.getBoundingClientRect() : null;
    if (r && tipRect && Math.abs(r.top - tipRect.top) < 2 && Math.abs(r.left - tipRect.left) < 2) { tipStats.scrollKept += 1; return; }
    tipStats.scrollHid += 1;
    hideTip();
  }, true);
  // The same, heard on the button itself (added in buildRail).
  function onEnter(spec, btn) {
    tipStats.enters += 1;
    if (tipFor === btn) return;
    tipFor = btn;
    showTip(spec, btn);
  }
  // A rail button whose window or view is open (spec.isOn) carries data-bp-on; core.css draws it in Bale's green but in
  // a shape of our own, so it is not mistaken for one of Bale's items.
  function markRail() {
    for (const spec of railSpecs) {
      const b = BP.railElement(spec.id);
      if (!b) continue;
      applyLook(spec, b);
      if (spec.badge) { const on = !!BP.safe(spec.badge)(); if (on !== b.hasAttribute('data-bp-dot')) { if (on) b.setAttribute('data-bp-dot', ''); else b.removeAttribute('data-bp-dot'); } }
      if (!spec.isOn) continue;
      const want = !!BP.safe(spec.isOn)();
      if (want !== b.hasAttribute('data-bp-on')) { if (want) b.setAttribute('data-bp-on', ''); else b.removeAttribute('data-bp-on'); }
    }
  }
  BP.markRail = markRail;
  // Bale hides the rail inside a chat in a narrow window and shows it again (React Activity), and turns it from a column
  // into a bar and back; its size tells of all of these at once.
  let railSeen = null, railObs = null;
  function watchRail(rail) {
    if (rail === railSeen || typeof ResizeObserver !== 'function') return;
    railSeen = rail;
    if (railObs) railObs.disconnect();
    railObs = new ResizeObserver(() => { if (rail.isConnected) BP.safe(placeFoot)(rail); });
    railObs.observe(rail);
  }
  function renderRail() {
    const rail = document.querySelector(RAIL);
    if (!rail) return;
    let list = null;
    for (const spec of railSpecs) {
      const have = rail.querySelector(`[data-bp-rail="${spec.id}"]`);
      if (!specShown(spec)) {
        if (have) { const sep = have.previousElementSibling; if (sep && sep.hasAttribute('data-bp-rail-sep')) sep.remove(); have.remove(); footKey = ''; }
        continue;
      }
      if (have) continue;
      footKey = '';
      list = list || railItems(rail);
      if (!list.length) return;
      const src = plainItem(list);
      src.parentNode.append(buildRail(spec, src));
    }
    watchRail(rail);
    placeFoot(rail);
    markRail();
  }
  BP.railButton = (spec) => { railSpecs.push(spec); BP.safe(renderRail)(); };
  BP.railElement = (id) => document.querySelector(`[data-bp-rail="${id}"]`);
  BP.railRender = () => BP.safe(renderRail)(); // after a spec's hidden() changed
  BP.onDomChange(renderRail);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      footFlow = false;
      footSize = null;
      BP.safe(renderRail)();
    }, 150);
  });

  // ---- counts for the check snippet (tools/check-anchors.js): booleans and numbers only ----
  document.addEventListener('balepatch:features-diag', () => {
    const f = (k) => !!BP[k];
    const uf = BP.unreadFilter ? BP.unreadFilter.stats() : null;
    const ct = BP.copyTextFeature ? BP.copyTextFeature.stats() : null;
    const out = {
      version: (() => { try { return chrome.runtime.getManifest().version; } catch (_) { return 'context-lost'; } })(),
      ready: ['unreadFilterReady', 'snippetsReady', 'favoritesReady', 'notesReady', 'copyTextReady', 'privacyReady', 'remindersReady', 'tasksReady'].filter(f).length,
      headerButtons: document.querySelectorAll('[data-bp-hdr]').length,
      headerWhere: BP.headerWhere ? BP.headerWhere() : '—',
      headerAudioBar: hdrStats.audioBar, headerBelow: hdrStats.below,
      headerInAudio: (() => { const g = document.querySelector('.bp-hdr'); return !!(g && g.closest('[dir="ltr"]')); })(),
      headerSize: (() => { const b = document.querySelector('[data-bp-hdr]'); return b ? Math.round(b.getBoundingClientRect().width) : 0; })(),
      copyButton: !!document.querySelector('.bp-copy-btn'),
      snippets: BP.snippets ? BP.snippets.items().length : -1,
      favorites: BP.favorites ? (BP.favorites.count ? BP.favorites.count() : BP.favorites.items().length) : -1,
      notes: BP.notes ? (BP.notes.count ? BP.notes.count() : Object.keys(BP.notes.all()).length) : -1,
      ufBaleTab: uf ? uf.baleTab || 0 : 0, ufTabs: document.querySelectorAll('[data-testid="dialog-tab"]').length, ufTab10: !!document.querySelector('[data-testid="dialog-tab"][id="10"]'),
      snChip: !!document.querySelector('.bp-sn-chip'),
      ...(() => { const c = BP.snippets && BP.snippets.chipState ? BP.snippets.chipState() : null; return c ? { snChipWhy: c.why, snBoxes: c.boxes, snBoxesShown: c.boxesShown, snFabColumn: BP.chipFabStats ? BP.chipFabStats().column : '—', snFabAvoided: BP.chipFabStats ? BP.chipFabStats().avoided : '—' } : { snChipWhy: '—', snBoxes: -1, snBoxesShown: -1 }; })(),
      tasks: BP.tasks ? BP.tasks.count() : -1, tasksOpen: BP.tasks ? BP.tasks.openCount() : -1,
      taskMarks: document.querySelectorAll('[data-bp-task]').length,
      headerPitch: headerPitch ? headerPitch.bale : 0, headerMargin: headerPitch ? headerPitch.margin : -1,
      ...(() => { const s = BP.tasks && BP.tasks.stats ? BP.tasks.stats() : null; return { taskMarkClicks: s ? s.markerClicks : -1, taskMarkHits: s ? s.markerHits : -1 }; })(),
      ...(() => { try { const c = BP.data('chats'); return { chatsOk: !!(c && c.ok), chatsN: c && c.ok ? c.list.length : 0, chatsReason: c && !c.ok ? c.reason || '?' : '—' }; } catch (_) { return { chatsOk: false, chatsN: 0, chatsReason: 'throw' }; } })(),
      tipHovers: tipStats.hovers, tipShown: tipStats.shown, tipErrors: tipStats.errors, tipError: tipStats.lastError, tipInView: tipStats.inView, tipAttached: tipStats.attached,
      tipTopLayer: tipStats.topLayer, tipCovered: tipStats.covered, tipTitles: tipStats.titles, tipScrollKept: tipStats.scrollKept, tipScrollHid: tipStats.scrollHid, tipEnters: tipStats.enters,
      ...(() => { const s = BP.listKeys ? BP.listKeys.stats() : null; return s ? { lkKeys: s.keys, lkMoves: s.moves, lkStarts: s.starts, lkScrolls: s.scrolls, lkEnds: s.ends, lkOpens: s.opens, lkClick: s.byClick, lkNav: s.byNav, lkFocus: s.focusList, lkEsc: s.escapes, lkCovered: s.covered, lkNoRows: s.noRows, lkRows: s.rows, lkUids: s.uids, lkOverlay: s.overlay } : { lkKeys: -1 }; })(),
      ...(() => { const m = BP.menuKeys ? BP.menuKeys.stats() : null; return m ? { mkKeys: m.keys, mkMoves: m.moves, mkPicks: m.picks, mkLetters: m.letters, mkMissing: m.missing, mkCloses: m.closes, mkOpened: m.opened, mkNoMenu: m.noMenu } : { mkKeys: -1 }; })(),
      ...(() => { const m = BP.msgKeys ? BP.msgKeys.stats() : null; return m ? { mmStarts: m.starts, mmMoves: m.moves, mmLoads: m.loads, mmMenus: m.menus, mmActions: m.actions, mmTicks: m.ticks, mmExits: m.exits, mmNoMsgs: m.noMsgs, mmTyped: m.typed } : { mmStarts: -1 }; })(),
      ...(() => { const m = BP.palette ? BP.palette.stats() : null; return m ? { kpOpens: m.opens, kpRuns: m.runs, kpChats: m.chats, kpHelps: m.helps, kpNoChats: m.noChats } : { kpOpens: -1 }; })(),
      ...(() => { const m = BP.navKeys ? BP.navKeys.stats() : null; return m ? { nkRowMenus: m.rowMenus, nkNext: m.nextUnread, nkNoUnread: m.noUnread, nkNoData: m.noData, nkTabs: m.tabs, nkNoTabs: m.noTabs, nkTabsNow: m.tabsNow } : { nkRowMenus: -1 }; })(),
      ...(() => { const m = BP.pageKeys ? BP.pageKeys.stats() : null; return m ? { pgKeys: m.keys, pgNoList: m.noList, pgNative: m.native, pgRestored: m.restored, pgShift: m.lastShift } : { pgKeys: -1 }; })(),
      ...(() => { const m = BP.chatStart ? BP.chatStart.stats() : null; return m ? { csClicks: m.clicks, csKeys: m.keys, csFirsts: m.firsts, csLasts: m.lasts, csMoved: m.moved, csNotMoved: m.notMoved, csFailed: m.failed, csReason: m.lastReason } : { csClicks: -1 }; })(),
      ...(() => { const m = BP.dateJump ? BP.dateJump.stats() : null; return m ? { djOpens: m.opens, djJumps: m.jumps, djLanded: m.landed, djLater: m.later, djUnknown: m.unknown, djFailed: m.failed, djReason: m.lastReason || '—', djCal: m.cal, djChats: m.chats, djDays: m.days, djFirst: m.first || '—', djLearned: m.learned, djFromHistory: m.fromHistory, djFromPage: m.fromPage, djFromServer: m.fromServer, djScans: m.scans, djScanDone: m.scanDone, djScanCalls: m.scanCalls, djScanErrors: m.scanErrors, djScanFailed: m.scanFailed, djLastScan: m.lastScan || '—', djMonthsRead: m.monthsRead, djHist: (() => { const r = BP.chatOps ? BP.chatOps('days') : null; return r ? (r.ok ? (r.found ? r.count + '/' + (r.days || []).length + (r.start ? '/start' : '') : 'no-history') : r.reason) : '—'; })() } : { djOpens: -1 }; })(),
      ...(() => { const a = BP.attach ? BP.attach.stats() : null; return a ? { atInputs: a.inputs, atMultiple: a.multiple, atDialogs: a.dialogs, atPicks: a.picks, atSingle: a.single, atMulti: a.multi, atMax: a.maxFiles, atFixed: a.fixed, atTips: a.tips } : { atInputs: -1 }; })(),
      ...(() => { const m = BP.emojiKeys ? BP.emojiKeys.stats() : null; return m ? { ekOpens: m.opens, ekNoPanel: m.noPanel, ekNoPicker: m.noPicker, ekMoves: m.moves, ekInserts: m.inserts, ekKeeps: m.keeps, ekSearches: m.searches, ekCloses: m.closes, ekTabSwitch: m.tabSwitch, ekRetries: m.retries, ekWaitMs: m.waitMs, ekBtnProps: m.btnProps, ekWhy: m.lastWhy || '—', ekOpenBy: (m.main && m.main.openBy) || '—', ekCloseBy: (m.main && m.main.closeBy) || '—', ekButton: !!document.querySelector('[aria-label="emoji-icon"]'), ekPanel: !!document.querySelector('[data-testid="picker-panel"]') } : { ekOpens: -1 }; })(),
      ...(() => { const m = BP.undo ? BP.undo.stats() : null; return m && !m.missing ? { udOn: m.on, udPending: m.pending, udHooked: m.hooked, udTries: m.tries, udReq: m.req, udModule: m.module, udHeldF: m.heldForward, udHeldD: m.heldDelete, udHeldE: m.heldEdit, udHeldL: m.heldLeave, udHeldC: m.heldClear, udHeldB: m.heldBlock, udHeldK: m.heldKick, udEarly: m.early, udNoUser: m.noUserPassed, udUndone: m.undone, udCommitted: m.committed, udNow: m.commitNow, udSdk: m.viaSdk, udPassed: m.passed, udRetry: m.retryPassed, udUnload: m.unloadCommits, udErrors: m.errors, udLastError: m.lastError || '—', udSendHook: m.sendHook, udCaptured: m.captured, udReversed: m.reversed, udRevFail: m.reverseFailed, udLastRev: m.lastReverse || '—', udRowsHidden: m.rowsHidden, udClosed: m.chatsClosed, udExpired: m.expired, udBaleToasts: m.baleToasts, udQuieted: m.quieted, udReplaced: m.replaced, udFlushed: m.flushed, udFlushKept: m.flushKept, udNotes: m.notes, udBars: m.bar && m.bar.bars, udDismissed: m.bar && m.bar.dismissed, udStuck: m.bar && m.bar.stuck, udAtChat: m.bar && m.bar.placedChat, udAtList: m.bar && m.bar.placedList, udAtWindow: m.bar && m.bar.placedWindow } : { udOn: -1 }; })(),
      ...(() => { const t = BP.topBar ? BP.topBar.stats() : null; return t ? { tbHide: t.hideStories, tbPeek: t.peek, tbPeeks: t.peeks, tbApi: t.storyApi, tbState: t.storyState, tbRow: t.rowVisible, tbUnseen: t.unseen, tbOwners: t.owners, tbLogoMods: t.logoModules, tbLogoWrapped: t.logoWrapped, tbLogoStripped: t.logoStripped, tbResets: t.storyResets, tbTrips: t.storyTrips, tbGuard: t.storyGuard, tbAvatars: document.querySelectorAll('[data-sentry-component="AppBarFC"] [data-sentry-component*="Stor"], [data-sentry-component="NewStoriesAvatar"]').length, fmOn: t.folderMenu, fmFolded: t.folded, fmButton: t.button, fmTabs: t.tabsNow, fmSearch: t.searchBar, fmWrapper: t.wrapper, fmOpens: t.menuOpens, fmPicks: t.picks, fmPlaced: t.placed, fmUnplaced: t.unplaced } : { tbHide: null }; })(),
      ...(() => { const t = BP.listTidy ? BP.listTidy.stats() : null; return t ? { ltHideAds: t.hideAds, ltArchiveRail: t.archiveRail, ltHasArchive: t.hasArchive, ltArchiveRow: t.archiveRow, ltTotal: t.total, ltUnread: t.unread, ltButton: t.button, ltOpens: t.opens, ltBacks: t.backs, ltAdsHidden: t.adsHidden, ltHeaderDropped: t.headerDropped, ltSponsoredNow: t.sponsoredNow, ltAdsDrawn: document.querySelectorAll('[data-sentry-component="DialogAd"], [data-sentry-component="BannerAd"]').length } : { ltHideAds: null }; })(),
      ...(() => { const f = BP.forwardAnon ? BP.forwardAnon.stats() : null; return f ? { faPicks: f.picks, faNoItem: f.noItem, faArms: f.arms, faApplied: f.applied, faPatched: f.patched, faKept: f.kept, faUserTook: f.userTook, faSent: f.sent, faClosed: f.closed, faExpired: f.expired, faPills: f.pills, faCancels: f.cancels, faErrors: f.errors, faLastError: f.lastError || '—' } : { faPicks: -1 }; })(),
      ...(() => { const v = BP.listView ? BP.listView.stats() : null; return v ? { lvState: BP.listView.state ? BP.listView.state() : '—', lvCycles: v.cycles || 0 } : { lvState: '—' }; })(),
      ...(() => { const m = BP.copyName ? BP.copyName.stats() : null; return m ? { cnCopies: m.copies, cnStore: m.fromStore, cnHeader: m.fromHeader, cnList: m.fromList, cnRow: m.fromRow, cnNone: m.none, cnMenu: m.menu, cnRowMenu: m.row, cnKeys: m.keys, cnPalette: m.palette, cnFailed: m.failed } : { cnCopies: -1 }; })(),
      ...(() => { const m = BP.listGuard ? BP.listGuard.stats() : null; if (!m || m.missing) return { lgOn: 'no-answer' }; const j = (m.jumpsList || []).slice(-3).reverse().map((x) => `${x.from}→${x.to} (${x.view}) ${x.url} ${x.sinceUrl}ms by ${x.by}${x.restored ? ' ✓' : ''} ${x.mode}`).join(' ‖ '); return { lgOn: m.on, lgTracked: m.tracked, lgScrollers: m.scrollers, lgJumps: m.jumps, lgDown: m.down, lgUp: m.up, lgRestored: m.restored, lgGaveUp: m.gaveUp, lgPaused: m.paused, lgSets: m.sets, lgErrors: m.errors, lgLastError: m.lastError || '—', lgLast: j || '—' }; })(),
      ...(() => { const m = BP.chatMenu ? BP.chatMenu.stats() : null; return m ? { chmOpens: m.opens, chmMenus: m.menus, chmInjected: m.injected, chmNoTemplate: m.noTemplate, chmNoKey: m.noKey, chmPicks: m.picks, chmClosed: m.closed, chmLeftOpen: m.leftOpen, chmNow: m.now, chmMore: m.more } : { chmOpens: -1 }; })(),
      ...(() => { const m = BP.forwardFocus ? BP.forwardFocus.stats() : null; return m ? { fwOpens: m.opens, fwFocused: m.focused, fwAlready: m.already, fwMoved: m.moved, fwNoBox: m.noBox, fwOpen: m.open } : { fwOpens: -1 }; })(),
      ...(() => { const m = BP.forwardKeys ? BP.forwardKeys.stats() : null; return m ? { fkKeys: m.keys, fkMoves: m.moves, fkScrolls: m.scrolls, fkEnds: m.ends, fkPicks: m.picks, fkFirst: m.firstPicks, fkHeld: m.sendsHeld, fkRefocused: m.refocused, fkNoRows: m.noRows, fkInBox: m.inBox, fkRows: m.rowsNow } : { fkKeys: -1 }; })(),
      ...(() => { const m = BP.winKeys ? BP.winKeys.stats() : null; return m ? { wkMoves: m.moves, wkAuto: m.autoFocus, wkRestored: m.restored, wkWindows: m.windows } : { wkMoves: -1 }; })(),
      ...(() => { try { const r = BP.data('rowstats'); return r && r.ok ? { rmAsks: r.asks, rmOpened: r.opened, rmNoRow: r.noRow, rmNoHandler: r.noHandler } : { rmAsks: -1 }; } catch (_) { return { rmAsks: -1 }; } })(),
      ...(() => { const s = uf || {}; return { ufMenus: s.menus || 0, ufMenuOk: s.menuOk || 0, ufMenuScrolled: s.menuScrolled || 0, ufMenuFail: s.menuFail || 0, ufMenuReason: s.menuReason || '—', ufMenuLifted: s.menuLifted || 0, ufHiddenCovered: s.hiddenCovered || 0 }; })(),
      ...(() => { const n = BP.notes && BP.notes.pushStats ? BP.notes.pushStats() : null; return n ? { npPushes: n.pushes, npOk: n.ok, npFailed: n.failed, npTarget: n.target, npNow: n.now, npCovered: n.covered, npHidden: n.hidden, npAudio: n.audio, npExtra: n.extra, npStrip: !!document.querySelector('.bp-note-strip') } : { npPushes: -1 }; })(),
      ...(() => { let r = null; try { r = BP.data('previewstats'); } catch (_) { r = null; } return r && r.ok ? { pvHovers: r.hovers, pvTitles: r.titles, pvLonger: r.longer, pvNoDialog: r.noDialog, pvNoText: r.noText, pvNoMatch: r.noMatch, pvMax: r.max } : { pvHovers: -1 }; })(),
      ...(() => { const c = BP.chatColors ? BP.chatColors.stats() : null; return c ? { ccSaved: c.saved, ccRows: c.rows, ccTagged: c.tagged, ccColored: c.colored, ccBefore: c.pseudoBefore, ccAfter: c.pseudoAfter, ccNone: c.pseudoNone, ccRel: c.staticMade, ccMap: c.mapSize, ccKnown: c.known, ccDrawn: c.drawn, ccNotDrawn: c.notDrawn, ccPinSaved: c.pinSaved, ccPinRows: c.pinRows, ccPinTagged: c.pinTagged, ccPinDrawn: c.pinDrawn, ccUntagged: c.untagged, ccListRows: c.listRows, ccOtherRows: c.otherRows, ccColoredOther: c.coloredOther } : { ccSaved: -1 }; })(),
      ...(() => { const r = BP.rowMenu ? BP.rowMenu.stats() : null; return r ? { crOpens: r.opens, crMenus: r.rowMenus, crInjected: r.injected, crNoRow: r.noRow, crNoTemplate: r.noTemplate, crClosed: r.closed, crLeftOpen: r.leftOpen } : { crOpens: -1 }; })(),
      ...(() => {
        let s = null;
        const on = (e) => { try { s = JSON.parse(e.detail || '{}'); } catch (_) { s = null; } };
        document.addEventListener('balepatch:searchkeys-state', on);
        document.dispatchEvent(new CustomEvent('balepatch:searchkeys'));
        document.removeEventListener('balepatch:searchkeys-state', on);
        return s ? { skKeys: s.keys, skArrows: s.arrows, skEnters: s.enters, skNoResults: s.noResults, skHigh: s.highlighted, skNotHigh: s.notHighlighted, skBody: s.useBody, skSkip: s.lastSkip || '—', skMarks: s.marks, skSkips: s.skips, skStale: s.staleFibers, skHookKeys: s.hookKeys, skGuessKeys: s.guessKeys, skResets: s.resets, skPending: s.pending, skBeyond: s.beyond, skHookNow: s.hookNow, skInner: s.inner } : { skKeys: -1 };
      })(),
      privacy: !!(BP.privacy && BP.privacy.isOn()),
      ...(() => { const f = BP.fullDateFeature ? BP.fullDateFeature.stats() : null; return f ? { fdOn: f.on, fdFloat: f.floating, fdDiv: f.dividers, fdDrawn: document.querySelectorAll('p[data-bp-full]').length, fdMismatch: f.mismatch, fdNoDate: f.noDate, fdClass: f.labelClass } : { fdOn: null }; })(),
      ufOn: uf ? uf.on : null, ufToggles: uf ? uf.toggles : 0, ufNoList: uf ? uf.noList : 0, ufNoData: uf ? uf.noData : 0, ufReason: uf ? uf.lastReason : '—',
      copies: ct ? ct.copies : 0, copyFailed: ct ? ct.failed : 0, copyReason: ct ? ct.lastReason : '—',
      ...(() => {
        let s = null;
        const on = (e) => { try { s = JSON.parse(e.detail || '{}'); } catch (_) { s = null; } };
        document.addEventListener('balepatch:caption-state', on);
        document.dispatchEvent(new CustomEvent('balepatch:caption'));
        document.removeEventListener('balepatch:caption-state', on);
        return s ? { cpFound: s.found, cpAlignBefore: s.alignBefore, cpDirBefore: s.dirBefore, cpCentered: s.centeredAncestor, cpAlignAfter: s.alignAfter, cpSetting: s.setting, cpSends: s.sends, cpNewlines: s.newlines, cpEnter: s.enterLeft, cpNoProps: s.noProps, cpStore: s.store, cpNoConfirm: s.noConfirm, cpOwnsKeys: s.ownsKeys, cpFocusIn: s.focusIn, cpFocusOut: s.focusOut, cpFocusKept: s.focusKept, cpNoComposer: s.noComposer, cpNowVisible: s.nowVisible, cpNowTagged: s.nowTagged, cpNowAlign: s.nowAlign, cpOtherOwner: s.otherOwnerDepth, cpOtherConfirm: s.otherConfirmDepth, cpOtherMobile: s.otherMobile } : { cpFound: -1 };
      })(),
      ...(() => { const a = BP.audioBar ? BP.audioBar.stats() : null; return a ? { abBar: a.barNow, abCtx: a.ctxNow, abMedia: a.mediaNow, abTiming: a.timingNow, abSkipsDrawn: a.skipsDrawn, abSeekDrawn: a.seekDrawn, abSpeedTagged: a.speedTagged, abLine: a.lineFound, abBars: a.bars, abShapeOnly: a.shapeOnly, abNoCtx: a.noCtx, abSkips: a.skips, abSeeks: a.seeks, abDrags: a.drags, abNoTiming: a.noTiming, abSeekFailed: a.seekFailed, abSpeed: a.speedNow, abSpeedSets: a.speedSets, abToggles: a.speedToggles, abOpens: a.speedOpens, abWheel: a.speedWheel, abSpeedFailed: a.speedFailed, abRestored: a.restored, abErrors: a.errors, abLastError: a.lastError || '—', abFoundBy: a.foundBy || '—', abScans: a.scans, abFiberNoParts: a.fiberNoParts, abTrack: a.trackNow, abLtr: a.ltrNow, abFiber: a.fiberNow, abKids: a.transportKids } : { abBar: 'no-answer' }; })(),
      ...(() => { const d = BP.voiceText ? BP.voiceText.stats() : null; return d ? { vtVoices: d.voices, vtButtons: d.ourButtons, vtBale: d.baleButtons, vtNextToBale: d.nextToBale, vtSlice: d.slice, vtFiles: d.files, vtFrame: d.frame, vtClicks: d.clicks, vtSent: d.sent, vtTexts: d.texts, vtCached: d.cached, vtEmpty: d.empty, vtNoHost: d.noHost, vtNoEngine: d.noEngine, vtNoBlob: d.noBlob, vtDownloads: d.downloads, vtOwnBox: d.ownBox, vtErrors: d.errors, vtLastError: d.lastError || '—', vtLastMs: d.lastMs, vtLastSeconds: d.lastSeconds, vtSaved: d.saved } : { vtVoices: 'no-answer' }; })(),
      ...(() => { const b = BP.batchSave ? BP.batchSave.stats() : null; const m = (b && b.main) || {}; return b ? { bsButtons: b.buttons, bsZipClicks: b.zipClicks, bsMergeClicks: b.mergeClicks, bsDone: b.done, bsFailed: b.failed, bsCancelled: b.cancelled, bsLastErr: b.lastErr, bsLastMissing: b.lastFailed, bsGap: b.gap, bsMain: !!b.main, bsFrame: m.frame, bsEncoderApi: m.encoderApi, bsEncoder: m.encoder || '—', bsFetched: m.fetched, bsFetchFailed: m.fetchFailed, bsDownloads: m.downloads, bsRestarts: m.restarts, bsZips: m.zips, bsMerges: m.merges, bsWav: m.wav, bsSaved: m.saved, bsByLink: m.savedByLink, bsErrors: m.errors, bsLastError: m.lastError || '—', bsLastMs: m.lastMs, bsLastBytes: m.lastBytes, bsLastSeconds: m.lastSeconds } : { bsButtons: 'no-answer' }; })(),
      ...(() => { const d = BP.fileDrag ? BP.fileDrag.stats() : null; return d ? { fdStore: d.filesStore, fdSdk: d.sdk, fdUrlFn: d.getFileUrl, fdDocs: d.docsNow, fdFiles: d.filesNow, fdBlobs: d.blobsNow, fdUrls: d.urlsNow, fdDowns: d.downs, fdArmed: d.armed, fdStarts: d.starts, fdBlob: d.withBlob, fdUrl: d.withUrl, fdFile: d.withFile, fdNone: d.none, fdWaits: d.waits, fdDownloads: d.downloads, fdPrefetch: d.prefetch, fdPrefetchFailed: d.prefetchFailed, fdUrlArrived: d.urlArrived, fdProtected: d.protectedSkips, fdNoInfo: d.noInfo, fdOwnDrops: d.ownDrops, fdEnds: d.ends, fdEndsNone: d.endsNone, fdErrors: d.errors, fdLastError: d.lastError || '—', fdLastKind: d.lastKind || '—', fdLastSrc: d.lastSrc || '—', fdHovers: d.hovers, fdArmedHover: d.armedHover, fdArmedPress: d.armedPress, fdDownPrevented: d.downPrevented, fdDragPrevented: d.dragPrevented, fdOtherDrags: d.otherDrags, fdMiss: d.miss || '—', fdItems: d.itemsNow, fdFrame: d.frameLoaded, fdCopyAsks: d.copyAsks, fdCopySent: d.copySent, fdCopySaved: d.copySaved, fdCopySaveMs: d.copySaveMs, fdCopied: d.copied, fdCopyNoHost: d.copyNoHost, fdCopyErrors: d.copyErrors, fdCopyLastError: d.lastCopyError || '—', fdCopyNoFile: d.copyNoFile, fdCopyWaited: d.copyWaited, fdCopyDownloads: d.copyDownloads, fdCopyNoFrame: d.copyNoFrame, fdUrlDrags: d.downloadUrlDrags } : { fdStore: 'no-answer' }; })(),
      ...(() => { const v = BP.videoSeek ? BP.videoSeek.stats() : null; return v ? { vsControls: v.controlsNow, vsTrack: v.trackNow, vsVideo: v.videoNow, vsSrc: v.src, vsReady: v.readyState, vsDuration: v.duration, vsSeekPct: v.seekPct, vsPresses: v.presses, vsDrags: v.drags, vsSeeks: v.seeks, vsLanded: v.landed, vsMissed: v.missed, vsNotSeekable: v.notSeekable, vsNoVideo: v.noVideo, vsNoDuration: v.noDuration, vsHovers: v.hovers, vsErrors: v.errors, vsLastMiss: v.lastMiss || '—', vsLastError: v.lastError || '—', vsByTarget: v.byTarget, vsByPoint: v.byPoint, vsOnTop: v.lastOnTop || '—', vsDownsIn: v.downsInControls, vsShown: v.trackShown } : { vsControls: 'no-answer' }; })(),
      ...(() => { const c = BP.cachedChat ? BP.cachedChat.stats() : null; return c ? { ccState: `${c.on}/${c.wrapped}/${c.late}`, ccOpens: `${c.opens}/${c.fast}/${c.waited}/${c.shown}/${c.messages}`, ccEnds: `${c.replaced}/${c.left}/${c.failed}/${c.lastWaitMs}`, ccWhy: `${c.empty}/${c.already}/${c.noStore}/${c.moved}/${c.errors}/${c.lastError || '-'}` } : {}; })(),
      ...(() => { const t = BP.telegram ? BP.telegram.stats() : null; return t ? { tgSel: `${t.selKeys}/${t.selDelete}/${t.selForward}/${t.selReply}/${t.selCopy}/${t.selMissing}`, tgDbl: `${t.dblclicks}/${t.dblReplies}/${t.dblSkipped}/${t.dblFailed}/${t.dblSelect}/${t.dblclick}`, tgType: `${t.typed}/${t.typedChat}/${t.typedSearch}/${t.typedNoBox}/${t.typeFocus}`, tgRead: `${t.raOpens}/${t.raInjected}/${t.raOwnMenus}/${t.raReads}/${t.raChats}/${t.raEmpty}/${t.raErrors}/${t.raLastReason || '—'}/${t.main && t.main.ok ? (t.main.store ? 'store' : 'no-store') : 'no-main'}`, tgVid: `${t.vkKeys}/${t.vkSeeks}/${t.vkToggles}/${t.vkRates}/${t.vkHanded}` } : { tgSel: 'no-answer' }; })(),
      ...(() => { const m = BP.messages && BP.messages.stats ? BP.messages.stats() : null; return m ? { dsPresses: m.presses, dsByRow: m.byRow, dsByGap: m.byGap, dsOnBubble: m.onBubble, dsDrags: m.drags } : { dsPresses: 'no-answer' }; })(),
      ...(() => { const v = BP.videoLoad ? BP.videoLoad.stats() : null; return v ? { vlViewers: v.viewers, vlSized: v.sized, vlNoSize: v.noSize, vlLocal: v.local, vlShown: v.shown, vlCompleted: v.completed, vlMaxPct: v.maxPct, vlKind: v.lastKind || '—', vlRate: v.lastRate, vlErrors: v.errors, vlLastError: v.lastError || '—', vlVideoNow: v.videoNow, vlBadgeNow: v.badgeNow, vlSizeNow: v.sizeNow } : { vlViewers: 'no-answer' }; })(),
      ...(() => { const v = BP.fileName ? BP.fileName.stats() : null; return v ? { fnNames: v.names, fnCut: v.cut, fnCapped: v.capped, fnHovers: v.hovers, fnTitled: v.titled } : { fnNames: 'no-answer' }; })(),
      ...(() => { const p = BP.chatPin ? BP.chatPin.stats() : null; const st = BP.chatOps ? BP.chatOps('pinstate') : null; return p ? { cpinClicks: p.clicks, cpinPins: p.pins, cpinUnpins: p.unpins, cpinFailed: p.failed, cpinReason: p.lastReason, cpinNoType: p.noType, cpinState: st && st.ok ? (st.pinned ? 'سنجاق‌شده' : 'سنجاق‌نشده') + ' / ' + st.count : (st ? st.reason : '—') } : { cpinClicks: -1 }; })(),
      ...(() => { const s = BP.saved ? BP.saved.stats() : null; const me = BP.chatOps ? BP.chatOps('me') : null; return s ? { svId: !!(me && me.ok), svReason: me && !me.ok ? me.reason : '—', svOpens: s.opens, svBacks: s.backs, svFailed: s.failed } : { svOpens: -1 }; })(),
      ...(() => { const r = BP.railStats ? BP.railStats() : null; return r ? { rlSize: r.size, rlFlow: r.flow, rlTries: r.tries, rlTight: r.tight || 0, rlOut: (() => { const b = Array.from(document.querySelectorAll('[data-bp-rail]')).filter((n) => n.getClientRects().length); return b.filter((n) => { const g = n.getBoundingClientRect(); return g.bottom > window.innerHeight + 1 || g.top < 0; }).length; })(), rlSeps: r.separators || 0, rlSepsDrawn: Array.from(document.querySelectorAll('[data-bp-rail-sep]')).filter((n) => n.getClientRects().length).length } : { rlSize: '—' }; })(),
      ...(() => { const r = BP.listView && BP.listView.nativeStats ? BP.listView.nativeStats() : null; return r ? { lfHooked: r.hooked, udModules: r.undoModules, udExports: r.undoExports, udCreators: r.undoCreators, udCalls: r.undoCalls, udHookErrors: r.undoErrors, lfChunks: r.chunks, lfModules: r.wrappedModules, lfExports: r.wrappedExports, lfReact: r.react, lfMain: r.mainMounted, lfMode: r.mode || 'none', lfKept: r.kept, lfDropped: r.dropped, lfRenders: r.renders, lfNoData: r.noData, lfErrors: r.errors, lfLastError: r.lastError || '—', tsModules: r.toastModules, tsFns: r.toastFns, tsCalls: r.toastCalls, tsChanged: r.toastChanged, tsSkipped: r.toastSkipped, scModules: r.searchCountModules, scWrapped: r.searchCountWrapped, scRows: r.searchRows, scCounted: r.searchCounted, scMuted: r.searchMuted, scNoDialog: r.searchNoDialog } : { lfHooked: 'no-answer' }; })(),
      ...(() => { const w = BP.workMode ? BP.workMode.stats() : null; return w ? { wmOn: w.on, wmView: w.view, wmShown: w.shown, wmMuted: w.muted, wmFolder: w.folder, wmLoadMore: w.loadMore, wmToggles: w.toggles, wmRestored: w.restored } : { wmOn: null }; })(),
      ...(() => { const o = BP.searchOrder ? BP.searchOrder.stats() : null; return o && !o.missing ? { soOn: o.on, soHooked: o.hooked, soNow: o.now, soChats: o.chats, soReplaced: o.replaced, soRefreshed: o.refreshed, soBaleLoads: o.baleLoads, soBaleEntries: o.baleEntries, soBaleMax: o.baleMax, soNotApplied: o.notApplied, soRestores: o.restores, soErrors: o.errors, soLastError: o.lastError || '—', soTrips: o.trips, soStopped: o.stopped, soHeld: o.held } : { soOn: null, soHooked: false }; })(),
    };
    document.dispatchEvent(new CustomEvent('balepatch:features-diag-result', { detail: JSON.stringify(out) }));
  });

  // Typing into a text field (ours or Bale's): shortcuts that are plain keys must leave it alone.
  BP.typing = (el) => !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
})();
