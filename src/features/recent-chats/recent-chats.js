// Feature: recently visited chats.
//  - Ctrl+Q quick switcher, also opened by the «اخیر» button added to Bale's left navigation rail
//  - Alt+← / Alt+→ to go back and forward between chats, like a browser
// Anchors found in Bale's public code (no login): the chat header carries aria-label="ChatAppBar",
// the rail carries data-sentry-component="NavigationFC", and a chat lives at /chat?uid=…
(function () {
  'use strict';
  const BP = window.BalePatch;
  const H = BP && BP.recentChatsHistory;
  if (!BP || !H || BP.recentChatsReady) return;
  BP.recentChatsReady = true;

  const STORE_KEY = 'recentChats.items';
  const NAV_KEY = 'balepatch:recentChats:nav'; // sessionStorage: per tab, like a browser tab's history
  const DWELL_MS = 1000; // a chat passed through faster than this is not recorded
  const SEL = {
    header: '[aria-label="ChatAppBar"]',
    rail: '[data-sentry-component="NavigationFC"]',
  };

  let items = [];
  let nav = loadNav();
  let currentKey = null;
  let dwellTimer = null;
  let pending = null; // { key, mode: 'nav' | 'explicit' } set just before we change the URL ourselves
  let captureTimers = [];
  let sw = null; // switcher state while open

  // ---------- persistence ----------
  function loadNav() {
    try {
      const v = JSON.parse(sessionStorage.getItem(NAV_KEY));
      return H.isValidNav(v) ? v : H.emptyNav();
    } catch (_) { return H.emptyNav(); }
  }
  function saveNav() {
    try { sessionStorage.setItem(NAV_KEY, JSON.stringify(nav)); } catch (_) { /* private mode */ }
  }
  // Counts only, for the check snippet (tools/check-anchors.js): where a visit got lost, if it did.
  const stats = { urlChanges: 0, chatUrls: 0, oddChatUrls: 0, recorded: 0, leftEarly: 0, skippedPeek: 0, saveErrors: 0, lastSaveFailed: false };
  function saveItems() {
    const snapshot = items;
    Promise.resolve().then(() => BP.storage.set(STORE_KEY, snapshot)).then(
      () => { stats.lastSaveFailed = false; },
      () => { stats.saveErrors += 1; stats.lastSaveFailed = true; }
    );
    renderAll();
  }

  // ---------- reading the open chat's name and picture ----------
  function textWithEmoji(node) {
    let s = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) s += n.nodeValue;
      else if (n.nodeName === 'IMG') s += n.getAttribute('alt') || '';
      else if (n.nodeType === Node.ELEMENT_NODE) s += textWithEmoji(n);
    });
    return s;
  }
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // The header that is actually on screen (a hidden or leftover copy may also carry the label).
  function headerBar() {
    const bars = Array.from(document.querySelectorAll(SEL.header));
    return bars.reverse().find((b) => b.getBoundingClientRect().height > 0) || bars[0] || null;
  }
  // In Bale's header the avatar comes first, then a «Name» block whose <p> is the title, then a caption <p>
  // (status, member count). A picture-less avatar may show a letter or two, so a tiny, square, short first <p>
  // is passed over when a longer one follows.
  function titleOf(bar) {
    const ps = Array.from(bar.querySelectorAll('p'))
      .map((p) => ({ p, text: clean(textWithEmoji(p)), r: p.getBoundingClientRect() }))
      .filter((x) => x.text);
    if (!ps.length) return '';
    const looksLikeInitials = (x) => x.text.length <= 2 && x.r.width <= 64 && x.r.height <= 64;
    const pick = ps.find((x, i) => !(looksLikeInitials(x) && i < ps.length - 1)) || ps[0];
    return pick.text;
  }
  function readHeader() {
    const bar = headerBar();
    if (!bar) return null;
    const img = Array.from(bar.querySelectorAll('img')).find(
      (i) => !i.closest('p') && i.complete && i.naturalWidth >= 24 && i.naturalHeight >= 24
    );
    return { name: titleOf(bar), img: img || null };
  }

  // Second source for the name: the chat-list row that was just clicked. Its first line of text is the name.
  let lastRow = null; // { name, at }
  function rowName(row) {
    // Each element's own text (its text nodes and emoji images, not its child elements'), in page order, so a name
    // written next to a badge in the same element is found too.
    const own = (n) => Array.from(n.childNodes).map((c) => (c.nodeType === 3 ? c.nodeValue : c.nodeName === 'IMG' ? c.getAttribute('alt') || '' : '')).join('');
    for (const n of [row, ...row.querySelectorAll('*')]) {
      if (n.closest('svg') || n.nodeName === 'IMG') continue;
      const t = clean(own(n));
      if (t && !/^[\d۰-۹٠-٩:+.,/\s]+$/.test(t)) return t; // skip times and unread counts
    }
    return '';
  }
  window.addEventListener('click', (e) => {
    const row = e.target && e.target.closest && e.target.closest('[aria-label="dialog-item"]');
    if (row) lastRow = { name: rowName(row), at: Date.now() };
  }, true);
  function imgToDataUrl(img) {
    try {
      const size = 96;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h);
      c.getContext('2d').drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size);
      return c.toDataURL('image/jpeg', 0.82);
    } catch (_) {
      return null; // cross-origin picture: fall back to initials
    }
  }

  // The header may still show the chat being left for a moment, so a read is accepted only once it differs
  // from what was showing when the URL changed (or after enough time that it must be the new chat).
  function scheduleCapture(key, leftName) {
    captureTimers.forEach(clearTimeout);
    const started = Date.now();
    // The row clicked to open this chat, if it was clicked shortly before the address changed.
    const row = lastRow && lastRow.name && started - lastRow.at < 4000 + DWELL_MS ? lastRow.name : '';
    captureTimers = [0, 400, 1200, 2500, 5000, 10000, 20000].map((ms) => setTimeout(() => {
      if (currentKey !== key) return;
      const h = readHeader();
      let name = h && h.name;
      if (name && leftName && name === leftName && name !== row && Date.now() - started < 2400) return;
      if (!name && row && ms >= 2500) name = row; // the header gave nothing: fall back to the clicked row
      if (!name) return;
      const info = { name, avatar: h && h.img ? imgToDataUrl(h.img) : null };
      const next = H.updateInfo(items, key, info);
      if (next !== items) { items = next; saveItems(); }
    }, ms));
  }

  function nameOf(key) {
    const it = key && items.find((i) => i.key === key);
    return it ? it.name : '';
  }
  function record(key, leftName) {
    stats.recorded += 1;
    items = H.recordVisit(items, H.keyToRef(key), null, Date.now());
    saveItems();
    scheduleCapture(key, leftName);
  }
  function commitNav(key) {
    nav = H.navVisit(nav, key);
    saveNav();
  }

  // ---------- following the URL ----------
  function onUrl(href) {
    // The name of the chat being left: what we already know about it, else what the header shows right now.
    const leavingHeader = readHeader();
    const leftName = nameOf(currentKey) || (leavingHeader ? leavingHeader.name : '');
    if (dwellTimer && currentKey) stats.leftEarly += 1;
    clearTimeout(dwellTimer);
    dwellTimer = null;
    stats.urlChanges += 1;
    const ref = H.parseChatUrl(href);
    currentKey = ref ? H.keyOf(ref) : null;
    if (ref) stats.chatUrls += 1;
    else if (/[?&]uid=/.test(href)) stats.oddChatUrls += 1; // a chat address of a shape this code does not know
    const p = pending && pending.key === currentKey ? pending : null;
    pending = null;
    renderAll();
    if (!currentKey) return;
    const key = currentKey;
    // A hidden preview is not a visit. Asked when the visit is counted, not now: when a preview is left for another
    // chat, the preview's own URL handler (which runs after this one) has not ended it yet.
    const previewing = () => !!(BP.isPeeking && BP.isPeeking());
    if (p && p.mode === 'explicit') { commitNav(key); record(key, leftName); return; }
    dwellTimer = setTimeout(() => {
      dwellTimer = null;
      if (currentKey !== key) return;
      if (previewing()) { stats.skippedPeek += 1; return; }
      if (!p) commitNav(key); // a back/forward move already set the position
      record(key, leftName);
    }, DWELL_MS);
  }

  // ---------- opening a chat ----------
  function currentPath() { return location.pathname + location.search; }

  function openKey(key, mode) {
    const url = H.chatPath(H.keyToRef(key));
    if (currentPath() === url) return;
    if (mode === 'explicit' && currentKey && nav.stack[nav.pos] !== currentKey) {
      // Leaving a chat before its dwell time ended, by choice: keep it in the history anyway.
      clearTimeout(dwellTimer);
      dwellTimer = null;
      commitNav(currentKey);
      record(currentKey);
    }
    const before = readHeader();
    const beforeName = before ? before.name : null;
    pending = { key, mode };
    // Through Bale's own router when it can be found, else a history entry plus popstate.
    const how = BP.navigate(url);
    // Fallback: if Bale did not react at all, load the address normally.
    const target = items.find((i) => i.key === key);
    if (how === 'popstate') setTimeout(() => {
      if (currentPath() !== url) return;
      const now = readHeader();
      const nowName = now ? now.name : null;
      if (target && target.name && nowName !== target.name && nowName === beforeName) location.reload();
    }, 2500);
  }

  function go(delta) {
    let base = nav;
    if (currentKey && base.stack[base.pos] !== currentKey) {
      // Still inside the dwell time of this chat: count it now, since the user is moving on from it.
      clearTimeout(dwellTimer);
      dwellTimer = null;
      base = H.navVisit(base, currentKey);
      nav = base;
      record(currentKey);
    }
    let target;
    if (!currentKey && delta < 0 && base.pos >= 0) target = base; // from a non-chat page, back means the last chat
    else target = H.navMove(base, delta);
    if (!target) {
      saveNav();
      BP.toast(delta < 0 ? 'گفت‌وگوی قبلی‌ای در تاریخچه نیست' : 'گفت‌وگوی بعدی‌ای در تاریخچه نیست');
      return;
    }
    nav = target;
    saveNav();
    openKey(nav.stack[nav.pos], 'nav');
  }

  // ---------- shared row rendering ----------
  const PALETTE = ['#e17076', '#7bc862', '#65aadd', '#a695e7', '#ee7aae', '#6ec9cb', '#faa774', '#5e9cec'];
  function colorFor(key) {
    let h = 0;
    for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }
  function initials(name) {
    const words = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '؟';
    return words[0][0].toUpperCase();
  }
  function avatarNode(item) {
    if (item.avatar) return BP.el('img', { class: 'bp-avatar', src: item.avatar, alt: '' });
    return BP.el('div', { class: 'bp-avatar bp-avatar-initials', style: `background:${colorFor(item.key)}`, text: initials(item.name) });
  }
  function rowBody(item) {
    return [
      avatarNode(item),
      BP.el('div', { class: 'bp-text' }, [
        BP.el('div', { class: 'bp-name', text: item.name || 'گفت‌وگوی بی‌نام', dir: 'auto' }),
        BP.el('div', { class: 'bp-sub', text: item.isCurrent ? 'همین‌جا هستید' : BP.relTime(item.lastVisit) }),
      ]),
    ];
  }
  // The open chat comes first, marked, even before its visit is recorded; the rest follow newest first.
  function visibleItems() {
    const rest = items.filter((i) => i.key !== currentKey);
    if (!currentKey || (BP.isPeeking && BP.isPeeking())) return rest;
    const known = items.find((i) => i.key === currentKey);
    const h = known && known.name ? null : readHeader();
    const cur = { ...(known || { key: currentKey, avatar: null, lastVisit: Date.now() }), isCurrent: true };
    if (!cur.name && h && h.name) cur.name = h.name;
    return [cur, ...rest];
  }
  // Keep Bale's own React handlers (which sit on ancestor elements) from seeing clicks on our nodes.
  function isolate(node) {
    ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'touchstart', 'touchend']
      .forEach((t) => node.addEventListener(t, (e) => e.stopPropagation()));
    return node;
  }

  // ---------- button in Bale's left navigation rail ----------
  // The rail is div[data-sentry-component="NavigationFC"]; each item is a div with style="order:N" (dialogs 1 … contacts 5).
  // The cloning is shared (BP.railButton in src/core/menu.js).
  const RAIL_ICON = '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round" fill="none"/>'
    + '<path d="M3.2 4.2v4.3h4.3" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    + '<path d="M12 7.6V12l3 1.9" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  BP.railButton({
    id: 'recent', order: 96, group: 'chats', bottom: true, title: 'گفت‌وگوهای اخیر', label: 'اخیر', icon: RAIL_ICON, keys: ['Alt+Q', 'Alt+←', 'Alt+→'], isOn: () => !!sw,
    tip: 'گفت‌وگوهایی که اخیراً باز کرده‌اید. با Alt و پیکان‌ها میان آن‌ها عقب و جلو می‌روید.',
    onClick: () => {
      if (sw) { closeSwitcher(); return; }
      openSwitcher();
      sw.mode = 'sticky';
    },
  });

  // ---------- Alt+Q switcher (Ctrl+Q, the old key, still works) ----------
  function openSwitcher() {
    const backdrop = isolate(BP.el('div', { id: 'bp-sw-backdrop', class: 'bp-sw-backdrop' }));
    const input = BP.el('input', { class: 'bp-sw-input', type: 'text', placeholder: 'نام گفت‌وگو را بنویسید…', dir: 'rtl', autocomplete: 'off', spellcheck: 'false' });
    const list = BP.el('div', { class: 'bp-sw-list', role: 'listbox' });
    const hint = BP.el('div', { class: 'bp-sw-hint', text: 'بعدی: Alt+Q · جابه‌جایی: ↑ ↓ · باز کردن: Enter · بستن: Esc' });
    const clearBtn = BP.el('button', { class: 'bp-link', type: 'button', text: 'حذف همه' });
    let armed = false, armTimer;
    clearBtn.addEventListener('mousedown', (e) => e.preventDefault());
    clearBtn.addEventListener('click', () => {
      if (!armed) {
        armed = true;
        clearBtn.textContent = 'مطمئنید؟ دوباره بزنید';
        armTimer = setTimeout(() => { armed = false; clearBtn.textContent = 'حذف همه'; }, 3000);
        return;
      }
      clearTimeout(armTimer);
      armed = false;
      clearBtn.textContent = 'حذف همه';
      items = items.filter((i) => i.key === currentKey);
      saveItems();
    });
    const foot = BP.el('div', { class: 'bp-sw-foot' }, [hint, clearBtn]);
    const box = BP.el('div', { class: 'bp-sw bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'جابه‌جایی سریع میان گفت‌وگوها' }, [input, list, foot]);
    backdrop.append(box);
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeSwitcher(); });
    input.addEventListener('input', () => { sw.query = input.value; sw.index = firstOther(); renderSwitcher(); });
    document.body.append(backdrop);
    sw = { backdrop, input, list, query: '', index: 0, presses: 1, mode: 'hold', prevFocus: document.activeElement };
    sw.index = firstOther();
    renderSwitcher();
    input.focus();
  }

  // Where the selection starts: the first chat that is not the open one, so one Alt+Q goes back.
  function firstOther() {
    const list = switcherList();
    const i = list.findIndex((x) => !x.isCurrent);
    return i < 0 ? 0 : i;
  }
  function switcherList() {
    return sw ? H.filterItems(visibleItems(), sw.query) : [];
  }

  function renderSwitcher() {
    if (!sw) return;
    const list = switcherList();
    if (sw.index >= list.length) sw.index = Math.max(0, list.length - 1);
    if (!list.length) {
      sw.list.dataset.sig = '';
      sw.list.replaceChildren(BP.el('div', { class: 'bp-sw-empty', text: items.length || currentKey ? 'نتیجه‌ای پیدا نشد' : 'هنوز گفت‌وگویی ثبت نشده است' }));
      return;
    }
    // Rebuild only when something visible changed, so a click on a row's ✕ is not lost to a rebuild.
    const sig = JSON.stringify([sw.index, list.map((i) => [i.key, i.name, !!i.avatar, !!i.isCurrent, BP.relTime(i.lastVisit)])]);
    if (sw.list.dataset.sig === sig) return;
    sw.list.dataset.sig = sig;
    sw.list.replaceChildren(...list.map((item, i) => {
      const del = BP.el('button', { class: 'bp-del', type: 'button', title: 'حذف از فهرست', 'aria-label': 'حذف از فهرست', text: '✕' });
      del.addEventListener('mousedown', (e) => e.preventDefault());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        items = H.removeItem(items, item.key);
        saveItems();
      });
      const row = BP.el('div', { class: 'bp-row' + (i === sw.index ? ' bp-active' : '') + (item.isCurrent ? ' bp-current' : ''), role: 'option', 'aria-selected': i === sw.index ? 'true' : 'false' }, item.isCurrent ? rowBody(item) : [...rowBody(item), del]);
      if (BP.chatColors) BP.chatColors.apply(row, item.key);
      row.addEventListener('mousedown', (e) => e.preventDefault()); // keep the typing focus in the box
      row.addEventListener('mousemove', () => { if (sw.index !== i) { sw.index = i; renderSwitcher(); } });
      row.addEventListener('click', () => { sw.index = i; chooseSwitcher(); });
      return row;
    }));
    const active = sw.list.querySelector('.bp-active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function moveSwitcher(delta) {
    const n = switcherList().length;
    if (!n) return;
    sw.index = (sw.index + delta + n) % n;
    renderSwitcher();
  }

  function chooseSwitcher() {
    const item = switcherList()[sw.index];
    if (!item || item.isCurrent) { closeSwitcher(); return; }
    closeSwitcher(true);
    openKey(item.key, 'explicit');
  }

  function closeSwitcher(navigating) {
    if (!sw) return;
    const prev = sw.prevFocus;
    sw.backdrop.remove();
    sw = null;
    if (!navigating && prev && prev.isConnected && prev.focus) prev.focus();
  }

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    // Alt+Q (the owner wants Alt for our keys); Ctrl+Q, the key of 0.4.6 and before, is kept for old habits.
    const altQ = e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyQ';
    const ctrlQ = e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'KeyQ';
    if (altQ || ctrlQ) {
      e.preventDefault();
      e.stopPropagation();
      if (!sw) { openSwitcher(); sw.mod = altQ ? 'Alt' : 'Control'; }
      else { sw.presses += 1; moveSwitcher(e.shiftKey ? -1 : 1); }
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      e.stopPropagation();
      if (sw) closeSwitcher();
      go(e.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (!sw) return;
    e.stopPropagation(); // while the switcher is open, Bale should not react to typing
    if (e.key === 'Escape') { e.preventDefault(); closeSwitcher(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); moveSwitcher(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSwitcher(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); chooseSwitcher(); }
  }, true);

  window.addEventListener('keyup', (e) => {
    if (!sw || e.key !== (sw.mod || 'Control')) return;
    // Releasing Alt must not move the focus to Chrome's menu.
    if (e.key === 'Alt') e.preventDefault();
    // Held Alt (or Ctrl) and pressed Q more than once: releasing it opens the choice, like Alt+Tab.
    if (sw.mode === 'hold' && sw.presses > 1) chooseSwitcher();
    else sw.mode = 'sticky';
  }, true);

  // ---------- wiring ----------
  function renderAll() {
    renderSwitcher();
  }

  BP.storage.get(STORE_KEY, []).then((v) => {
    items = Array.isArray(v) ? v : [];
    BP.storage.onChange(STORE_KEY, (nv) => { items = Array.isArray(nv) ? nv : []; renderAll(); });
    BP.onUrlChange(onUrl);
    onUrl(location.href);
    setInterval(renderSwitcher, 60 * 1000); // keep «… دقیقه پیش» fresh
  });

  // For tools/check-anchors.js: yes/no answers and counts only, never a name or id.
  document.addEventListener('balepatch:diag', () => {
    const bars = document.querySelectorAll(SEL.header);
    const bar = headerBar();
    const cur = items.find((i) => i.key === currentKey);
    const h = readHeader();
    document.dispatchEvent(new CustomEvent('balepatch:diag-result', { detail: JSON.stringify({
      onChatPage: !!currentKey,
      headerCount: bars.length,
      headerVisibleCount: Array.from(bars).filter((b) => b.getBoundingClientRect().height > 0).length,
      pCountInHeader: bar ? bar.querySelectorAll('p').length : 0,
      nonEmptyPInHeader: bar ? Array.from(bar.querySelectorAll('p')).filter((p) => clean(textWithEmoji(p))).length : 0,
      headerNameLength: h && h.name ? h.name.length : 0,
      currentRecorded: !!cur,
      currentNamed: !!(cur && cur.name),
      recordedCount: items.length,
      namelessCount: items.filter((i) => !i.name).length,
      chatRowsClickedNameFound: !!(lastRow && lastRow.name),
      // Where this chat stands in the stored list (1 = newest), and whether the name stored for it is also the name
      // of some row in Bale's chat list (false would mean it was stored under another text, e.g. a caption).
      currentIndex: items.findIndex((i) => i.key === currentKey) + 1,
      currentNameMatchesRow: !!(cur && cur.name && Array.from(document.querySelectorAll('[aria-label="dialog-item"]')).some((r) => rowName(r) === cur.name)),
      switcherCount: visibleItems().length,
      ...stats,
    }) }));
  });

  // Shared with other features (the hidden preview opens chats too) and with the mock-page tests.
  BP.recentChats = { go, openKey, readHeader, state: () => ({ items, nav, currentKey }) };
})();
