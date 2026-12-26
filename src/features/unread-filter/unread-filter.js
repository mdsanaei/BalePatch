// Feature: show only unread chats that are not muted, in place of Bale's chat list (Alt+U, again to go back).
// Bale's own way is a «خوانده‌نشده» folder the user must add. Without it, the list is drawn by us over Bale's list,
// from Bale's own data (src/core/data-main.js: every chat loaded, its unread count, and its mute setting), and kept
// live as messages arrive. Bale's list is virtualised (react-virtuoso), so hiding its rows would leave gaps and jumps;
// covering it does not touch it at all. Only chats Bale has loaded can be shown (the newest ones and those scrolled to).
// Since 0.4.21 the same view also serves work mode (src/features/work-mode/): every chat of the folder Bale shows except
// the muted ones (data-main.js 'work'). Work mode is a lasting mode, the unread list a passing one: while both are on,
// the unread list is shown, and turning it off goes back to the work list. Bale's list rows are a fixed 74px
// (ScrollableDialogs.tsx: Virtuoso fixedItemHeight 74), so hiding its muted rows in place would leave gaps.
// Since 0.4.23 both modes filter Bale's own list when they can (list-filter-main.js wraps Bale's ScrollableDialogs at
// load and drops the hidden chats from its props, owner 2026-11-17); the view drawn here over the list is the fallback
// for when that hook is not in place (a Bale build it does not recognise, or the list not drawn through it).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.data || BP.unreadFilterReady) return;
  BP.unreadFilterReady = true;

  const SS_KEY = 'balepatch:unreadFilter:on'; // per tab, like Bale's own selected folder
  let on = false;      // the unread list (Alt+U)
  let workOn = false;  // work mode (set by work-mode.js)
  // Since 0.5.1 the two are one rail button with four states (owner, 2026-12-09: «یک دکمه کن که با کلیک کردن روش چند
  // حالت ترکیبی (4 حالت) حاصل بشه»): all chats; work (muted hidden); unread of work (unread and not muted, what the
  // unread view alone used to show); unread (every unread chat, muted ones too).
  const mode = () => (on && workOn ? 'unread' : on ? 'unread-all' : workOn ? 'work' : null);
  let box = null;
  let lastSig = '';
  // ---- Bale's own list, filtered in the page (list-filter-main.js) ----
  let native = false; // the current mode is applied to Bale's list, not drawn by us
  function listFilter(cmd, extra) {
    let out = null;
    const h = (e) => { try { out = JSON.parse(e.detail); } catch (_) { out = null; } };
    document.addEventListener('balepatch:listfilter-state', h);
    try { document.dispatchEvent(new CustomEvent('balepatch:listfilter', { detail: JSON.stringify({ cmd, ...(extra || {}) }) })); } finally { document.removeEventListener('balepatch:listfilter-state', h); }
    return out;
  }
  const nativeReady = () => { const r = listFilter('status'); return !!(r && r.ready); };
  const stats = { workShown: 0, workMuted: 0, workFolder: '—', loadMore: 0, toggles: 0, noList: 0, noData: 0, lastReason: '—', menus: 0, menuOk: 0, menuScrolled: 0, menuFail: 0, menuReason: '—', menuLifted: 0 };
  const RAIL_ICON = '<path d="M4.5 13.5h4l1.6 2.5h3.8l1.6-2.5h4" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M6.4 6.6A2 2 0 0 1 8.3 5h7.4a2 2 0 0 1 1.9 1.6l1.9 6.9V17a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-3.5z" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-linejoin="round"/><circle cx="18.5" cy="5.5" r="2.6" fill="var(--color-primary-p-50, #00b894)"/>';
  const PIN_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M14.6 3.6l5.8 5.8-2.3.6-3.3 3.3.4 4.1-1.6 1.6-3.6-3.6-4.6 4.6-1-1 4.6-4.6-3.6-3.6 1.6-1.6 4.1.4 3.3-3.3z" fill="currentColor"/></svg>';

  // Bale's chat list: the scroller around its rows (react-virtuoso marks it), else the nearest scrolling ancestor.
  function listArea() {
    const row = Array.from(document.querySelectorAll('[aria-label="dialog-item"]')).find((r) => r.getClientRects().length > 0);
    if (!row) return null;
    const v = row.closest('[data-virtuoso-scroller], [data-testid="virtuoso-scroller"]');
    if (v) return v;
    for (let n = row.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.clientHeight > 100) return n;
    }
    return row.parentElement;
  }

  // Is Bale's list really on screen, or is something of Bale's drawn over it? In a narrow window Bale shows the open
  // chat over the list instead of beside it, and the list's rows keep their boxes; the view laid over the list then
  // covered the chat (owner, 2026-11-16: «صفحهٔ ناخوانده‌ها همچنان روی صفحهٔ گفت‌وگو باز مانده»). Three points of the
  // list are probed under our view. A point that shows the list means the list is there; a point under a menu or a
  // menu's backdrop (an empty element covering most of the window) says nothing, so Bale's chat-row menu drawn over the
  // list does not hide the view; any other element of Bale's is the chat drawn over the list. 0.4.15 treated every
  // empty element as a backdrop and stopped at the first one, so a like in the open chat, which redraws the message
  // with empty elements under one of the points, brought the view back over the chat (owner, 2026-11-16).
  let lastCovered = false;
  function covered(area, r) {
    if (r.right <= 0 || r.left >= window.innerWidth || r.bottom <= 0 || r.top >= window.innerHeight) return (lastCovered = true);
    const x = Math.min(window.innerWidth - 2, Math.max(1, r.left + r.width / 2));
    const W = window.innerWidth, H = window.innerHeight;
    let list = 0, blockers = 0;
    for (const f of [0.2, 0.5, 0.8]) {
      const y = Math.min(H - 2, Math.max(1, r.top + r.height * f));
      const top = document.elementsFromPoint(x, y).find((n) => !n.closest('.bp-ui') && !(box && box.contains(n)));
      if (!top || area.contains(top) || top.contains(area)) { list += 1; continue; }
      if (top.closest(MENU_SEL)) continue;
      if (!top.children.length && !top.textContent.trim()) {
        const b = top.getBoundingClientRect();
        if (b.width >= W * 0.9 && b.height >= H * 0.9) continue; // a menu's backdrop
      }
      blockers += 1;
    }
    if (list) return (lastCovered = false);
    if (blockers) return (lastCovered = true);
    return lastCovered; // only menus over the list: keep what was decided before
  }

  function place() {
    if (!box) return;
    const area = listArea();
    if (!area) { box.style.display = 'none'; return; }
    const r = area.getBoundingClientRect();
    if (r.width < 50 || r.height < 50) { box.style.display = 'none'; return; }
    if (covered(area, r)) {
      if (box.style.display !== 'none') { box.style.display = 'none'; stats.hiddenCovered = (stats.hiddenCovered || 0) + 1; }
      return;
    }
    box.style.display = '';
    Object.assign(box.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' });
  }

  let ownOpenAt = 0; // when a row of this view opened a chat (the view stays for those)
  function open(key) {
    ownOpenAt = Date.now();
    if (BP.recentChats) BP.recentChats.openKey(key, 'explicit');
    else BP.navigate('/chat?uid=' + encodeURIComponent(key));
  }

  // Right-click on a row: Bale's own chat menu for that chat (pin, mute, mark as read, archive, …), opened on Bale's real
  // row under our view (data-main.js 'rowmenu'). Bale's list is virtualised, so a row out of view is scrolled into the
  // DOM first; Bale's list sits under our view, so its position is put back when the view is closed.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let restoreTop = null, busy = false;
  const MENU_SEL = '[role="menu"], [role="dialog"], [data-sentry-component*="Menu"]';
  const shownMenus = () => Array.from(document.querySelectorAll(MENU_SEL)).filter((n) => !n.closest('.bp-ui') && n.getClientRects().length > 0);
  async function rowMenu(uid, x, y) {
    if (busy) return;
    busy = true;
    stats.menus += 1;
    try {
      const before = new Set(shownMenus());
      const ask = () => BP.data('rowmenu', null, { uid, x, y });
      let res = ask();
      if (!res.ok && res.reason === 'no-row') {
        const sc = listArea();
        if (sc) {
          stats.menuScrolled += 1;
          if (restoreTop === null) restoreTop = sc.scrollTop;
          if (BP.listGuard) BP.listGuard.pause(15000);
          sc.scrollTop = 0;
          await sleep(120);
          for (let i = 0; i < 120; i++) {
            res = ask();
            if (res.ok || res.reason !== 'no-row') break;
            const top = sc.scrollTop;
            sc.scrollTop = top + Math.max(150, sc.clientHeight * 0.8);
            await sleep(90);
            if (sc.scrollTop === top) { res = ask(); break; }
          }
        }
      }
      if (!res.ok) {
        stats.menuFail += 1; stats.menuReason = res.reason || 'no-answer';
        BP.toast(`منوی بله برای این گفت‌وگو باز نشد (کد ${stats.menuReason})`);
        return;
      }
      stats.menuOk += 1;
      liftOver(before);
    } finally { busy = false; }
  }
  // Bale's menu may be drawn below our view (z-index 40); if so, the view steps down until the menu is gone.
  async function liftOver(before) {
    let menu = null;
    for (let i = 0; i < 12 && !menu; i++) { await sleep(50); menu = shownMenus().find((n) => !before.has(n)); }
    if (!menu || !box) return;
    const r = menu.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
    if (!hit || !hit.closest('.bp-uf')) return;
    stats.menuLifted += 1;
    box.classList.add('bp-uf-low');
    while (menu.isConnected && menu.getClientRects().length > 0) await sleep(250);
    if (box) box.classList.remove('bp-uf-low');
  }

  const FOLDER_NAMES = { 1: 'شخصی', 2: 'گروه‌ها', 3: 'کانال‌ها', 4: 'بازوها', 10: 'خوانده‌نشده', 11: 'بایگانی' };
  function render() {
    if (!box) return;
    const m = mode();
    const work = m === 'work';
    const withMuted = m === 'unread-all';
    const res = BP.data(work ? 'work' : 'unread');
    if (!res.ok) { stats.noData += 1; stats.lastReason = res.reason || 'no-answer'; }
    const here = BP.chatKey();
    const list = !res.ok ? [] : work ? res.list : res.list.filter((x) => (x.count || x.marked || x.uid === here) && (withMuted || !x.muted || x.uid === here));
    const shown = work ? list.filter((x) => !x.muted).length : list.filter((x) => x.count || x.marked).length;
    if (work && res.ok) { stats.workShown = shown; stats.workMuted = res.muted; stats.workFolder = res.folder; }
    const sig = JSON.stringify([m, res.ok, res.muted, res.folder, here, list.map((x) => [x.uid, x.count, x.marked, x.pin, x.name, x.last, work ? x.date : 0, BP.chatColors ? BP.chatColors.colorOf(x.uid) : null])]);
    if (sig === lastSig) { place(); return; }
    lastSig = sig;
    const folderName = work && res.ok && res.folder ? res.folderName || FOLDER_NAMES[res.folder] || 'پوشه' : '';
    const unreadName = withMuted ? 'همهٔ ناخوانده‌ها' : 'ناخوانده‌های کار';
    const title = work
      ? `حالت کار${folderName ? ' · ' + folderName : ''}${shown ? ': ' + BP.faDigits(shown) : ''}`
      : shown ? `${unreadName}: ${BP.faDigits(shown)}` : unreadName;
    box.classList.toggle('bp-uf-work', work);
    const head = BP.el('div', { class: 'bp-uf-head' }, [
      BP.el('div', { class: 'bp-uf-title', text: title }),
      BP.el('button', { class: 'bp-link', type: 'button', text: 'همهٔ گفت‌وگوها', onclick: () => setView(false, false) }),
    ]);
    const rows = list.map((x) => {
      const name = x.name || BP.chatName(x.uid) || 'گفت‌وگو';
      // Pinned chats keep Bale's own order at the top (data-main.js sorts them first) and carry its pin mark.
      let pin = null;
      if (x.pin >= 0) { pin = BP.el('span', { class: 'bp-uf-pin', title: 'سنجاق‌شده' }); pin.innerHTML = PIN_ICON; }
      const badge = x.count ? BP.el('span', { class: 'bp-uf-count', text: x.count > 999 ? '+۹۹۹' : BP.faDigits(x.count) }) : x.marked ? BP.el('span', { class: 'bp-uf-dot' }) : null;
      // The last message under the name (as in Bale's own list), its time beside the name.
      const sub = x.uid === here && !x.count ? 'همین‌جا هستید' + (x.muted ? ' (بی‌صدا)' : '') : x.last || (x.date ? BP.relTime(x.date) : '');
      const row = BP.el('div', { class: 'bp-row bp-uf-row' + (x.uid === here ? ' bp-current' : ''), role: 'button', tabindex: '0', title: name, 'data-bp-key': x.uid }, [
        BP.avatar(x.uid, name, BP.chatAvatar(x.uid)),
        BP.el('div', { class: 'bp-text' }, [
          BP.el('div', { class: 'bp-uf-line' }, [
            BP.el('div', { class: 'bp-name', text: name, dir: 'auto' }),
            x.last && x.date ? BP.el('span', { class: 'bp-uf-time', text: BP.relTime(x.date) }) : '',
          ]),
          BP.el('div', { class: 'bp-sub bp-uf-sub', text: sub, dir: 'auto' }),
        ]),
        pin,
        badge,
      ]);
      if (BP.chatColors) BP.chatColors.apply(row, x.uid);
      row.addEventListener('click', () => open(x.uid));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(x.uid); });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); rowMenu(x.uid, e.clientX, e.clientY); });
      return row;
    });
    let empty = null;
    if (!res.ok && work) empty = BP.el('div', { class: 'bp-uf-empty', text: `فهرست گفت‌وگوها از بله خوانده نشد (کد ${res.reason || 'no-answer'}). Alt+W حالت کار را می‌بندد.` });
    else if (!res.ok) empty = BP.el('div', { class: 'bp-uf-empty', text: `فهرست ناخوانده‌ها از بله خوانده نشد (کد ${res.reason || 'no-answer'}). اگر در بله پوشهٔ «خوانده‌نشده» را بسازید (دکمهٔ + کنار پوشه‌ها ← پوشه‌های پیشنهادی)، Alt+U همان را باز می‌کند.` });
    else if (!shown) empty = BP.el('div', { class: 'bp-uf-empty', text: work ? 'در این پوشه گفت‌وگوی با صدایی نیست' : 'پیام ناخوانده‌ای نیست' });
    let foot = null;
    if (res.ok && res.muted && !withMuted) {
      foot = BP.el('div', { class: 'bp-uf-foot', text: work
        ? `${BP.faDigits(res.muted)} گفت‌وگوی بی‌صدا پنهان است. پایین رفتن در این فهرست گفت‌وگوهای قدیمی‌تر را از بله می‌آورد.`
        : `${BP.faDigits(res.muted)} گفت‌وگوی بی‌صدا هم ناخوانده دارد که نشان داده نمی‌شود.` });
    }
    // Keep the reader's place: a new message redraws the list, which would otherwise start again from the top.
    const oldList = box.querySelector('.bp-uf-list');
    const keep = oldList && oldList.getAttribute('data-mode') === (work ? 'work' : 'unread') ? oldList.scrollTop : 0;
    const listEl = BP.el('div', { class: 'bp-uf-list', 'data-mode': work ? 'work' : 'unread' }, [...rows, empty]);
    listEl.addEventListener('scroll', () => BP.safe(nearEnd)(listEl), { passive: true });
    box.replaceChildren(head, listEl, foot || '');
    if (keep) listEl.scrollTop = keep;
    place();
  }

  // Near the end of our list: Bale loads older chats only when its own list reaches its end (Virtuoso endReached), and
  // our view covers that list, so its end is reached for it. Its position is put back when the view closes.
  let loadAt = 0;
  function nearEnd(listEl) {
    if (listEl.scrollTop + listEl.clientHeight < listEl.scrollHeight - 160) return;
    if (Date.now() - loadAt < 1200) return;
    const sc = listArea();
    if (!sc) return;
    loadAt = Date.now();
    if (restoreTop === null) restoreTop = sc.scrollTop;
    if (BP.listGuard) BP.listGuard.pause(2000);
    sc.scrollTop = sc.scrollHeight;
    stats.loadMore += 1;
  }

  // Bale's own «خوانده‌نشده» folder tab (reserved folder 10; DialogTabs in the MainRoutes chunk: data-testid="dialog-tab",
  // id = folder id). Used when Bale's data cannot be read; the active tab is the one whose class list differs.
  const tabs = () => Array.from(document.querySelectorAll('[data-testid="dialog-tab"]'));
  const tabById = (id) => tabs().find((t) => t.id === String(id));
  function activeTab() {
    const list = tabs();
    const count = new Map();
    list.forEach((t) => count.set(t.className, (count.get(t.className) || 0) + 1));
    const odd = list.filter((t) => count.get(t.className) === 1);
    return odd.length === 1 && list.length > 2 ? odd[0] : null;
  }
  let baleMode = null; // {prev: id} while Bale's own unread tab stands in for our list
  function toggleBale(next) {
    if (next) {
      const t = tabById(10);
      if (!t) return false;
      const a = activeTab();
      baleMode = { prev: a && a.id !== '10' ? a.id : '0' };
      t.click();
      on = true;
      stats.baleTab = (stats.baleTab || 0) + 1;
      return true;
    }
    const prev = tabById(baleMode ? baleMode.prev : '0') || tabById('0');
    baleMode = null;
    on = false;
    if (prev) prev.click();
    return true;
  }

  function toggle(want) {
    const next = typeof want === 'boolean' ? want : !on;
    stats.toggles += 1;
    if (!next && baleMode) { toggleBale(false); return; }
    if (next && !box && nativeReady()) { on = true; stats.nativeOn = (stats.nativeOn || 0) + 1; try { sessionStorage.setItem(SS_KEY, '1'); } catch (_) { /* private mode */ } sync(); return; }
    if (next && !box) {
      const res = BP.data('unread');
      if (!res.ok) { stats.noData += 1; stats.lastReason = res.reason || 'no-answer'; if (toggleBale(true)) return; }
    }
    if (next && !listArea()) { stats.noList += 1; BP.toast('فهرست گفت‌وگوها روی صفحه نیست'); return; }
    on = next;
    try { sessionStorage.setItem(SS_KEY, on ? '1' : ''); } catch (_) { /* private mode */ }
    sync();
  }
  // Draw, redraw or remove the view for the current mode.
  function sync() {
    const m = mode();
    // Bale's own list when the hook is ready; then no view of ours (one left from before is removed).
    native = !!m && nativeReady();
    const r = listFilter('mode', { mode: native ? m : null });
    stats.native = native; stats.nativeKept = r ? r.kept : -1; stats.nativeDropped = r ? r.dropped : -1;
    if (native) {
      if (box) { box.remove(); box = null; }
      if (BP.markRail) BP.markRail();
      return;
    }
    if (m && !box) {
      box = BP.isolate(BP.el('div', { class: 'bp-uf bp-ui', dir: 'rtl', role: 'region' }));
      document.body.append(box);
    } else if (!m && box) {
      box.remove();
      box = null;
      const sc = restoreTop !== null ? listArea() : null;
      if (sc) { if (BP.listGuard) BP.listGuard.pause(1500); sc.scrollTop = restoreTop; }
      restoreTop = null;
    }
    if (box) {
      box.setAttribute('aria-label', m === 'work' ? 'حالت کار: گفت‌وگوهای بی‌صدا پنهان' : 'فقط گفت‌وگوهای ناخوانده');
      lastSig = '';
      render();
    }
    if (BP.markRail) BP.markRail();
  }
  // Work mode on or off (work-mode.js keeps the choice across reloads).
  function setWork(next) {
    workOn = !!next;
    sync();
    document.dispatchEvent(new CustomEvent('balepatch:work-changed', { detail: workOn ? '1' : '' }));
  }

  // ---- one rail button for both (0.5.1) ----
  // Each click flips one of the two switches, so the four states come in this order: all → work → unread of work →
  // unread (muted too) → all. A right-click opens a short list of the four to pick one directly. Alt+W and Alt+U still
  // flip work mode and the unread view on their own.
  const C = 'var(--bi-color, currentColor)', G = 'var(--color-primary-p-50, #00b894)';
  const WORK_ICON = `<rect x="3.5" y="7.5" width="17" height="11.5" rx="2" stroke="${C}" stroke-width="1.6" fill="none"/><path d="M9 7.5V6a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 6v1.5M3.5 12.5h17" stroke="${C}" stroke-width="1.6" fill="none"/>`;
  const STATES = [
    { key: 'all', work: false, unread: false, label: 'همه', name: 'همهٔ گفت‌وگوها', text: 'فهرست همان فهرست خود بله است.',
      icon: `<path d="M9 6.5h11M9 12h11M9 17.5h11" stroke="${C}" stroke-width="1.6" stroke-linecap="round"/><circle cx="5" cy="6.5" r="1.2" fill="${C}"/><circle cx="5" cy="12" r="1.2" fill="${C}"/><circle cx="5" cy="17.5" r="1.2" fill="${C}"/>` },
    { key: 'work', work: true, unread: false, label: 'حالت کار', name: 'حالت کار', text: 'گفت‌وگوهای بی‌صدا پنهان‌اند.',
      icon: WORK_ICON + `<path d="M17.2 2.6l3.6 3.6" stroke="${G}" stroke-width="1.8" stroke-linecap="round"/>` },
    { key: 'work-unread', work: true, unread: true, label: 'ناخواندهٔ کار', name: 'ناخوانده‌های کار', text: 'فقط ناخوانده‌هایی که بی‌صدا نیستند.',
      icon: WORK_ICON + `<circle cx="18.8" cy="5" r="2.7" fill="${G}"/>` },
    { key: 'unread', work: false, unread: true, label: 'ناخوانده', name: 'همهٔ ناخوانده‌ها', text: 'همهٔ گفت‌وگوهای ناخوانده، بی‌صداها هم.', icon: RAIL_ICON },
  ];
  const stateNow = () => STATES.find((s) => s.work === workOn && s.unread === on) || STATES[0];
  function setView(work, unread, quiet) {
    const changedWork = !!work !== workOn, changedUnread = !!unread !== on;
    if (!changedWork && !changedUnread) return;
    if (changedWork) { if (BP.workMode) BP.workMode.set(!!work, true); else setWork(!!work); }
    if (changedUnread) toggle(!!unread);
    if (!quiet) { const s = stateNow(); BP.toast(`فهرست: ${s.name}. ${s.text}`); }
    if (BP.markRail) BP.markRail();
  }
  function cycle(back) {
    const i = STATES.indexOf(stateNow());
    const s = STATES[(i + (back ? STATES.length - 1 : 1)) % STATES.length];
    stats.cycles = (stats.cycles || 0) + 1;
    setView(s.work, s.unread);
  }
  // Right-click: the four states in a short list beside the button.
  let pick = null;
  function closePick() { if (pick) { pick.remove(); pick = null; } }
  function openPick(e) {
    closePick();
    const btn = BP.railElement('view');
    const cur = stateNow();
    pick = BP.isolate(BP.el('div', { class: 'bp-lv-pick bp-ui', dir: 'rtl', role: 'menu' }, STATES.map((s) => {
      const ic = BP.el('span', { class: 'bp-lv-ic' });
      ic.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none">${s.icon}</svg>`;
      return BP.el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(s === cur), class: 'bp-lv-row' + (s === cur ? ' bp-on' : ''), onclick: () => { closePick(); setView(s.work, s.unread); } }, [
        ic, BP.el('span', { class: 'bp-lv-text' }, [BP.el('b', { text: s.name }), BP.el('small', { text: s.text })]),
      ]);
    })));
    document.body.append(pick);
    const r = (btn || e.target).getBoundingClientRect(), pr = pick.getBoundingClientRect();
    const onRight = r.left > window.innerWidth / 2;
    const at = btn && btn.closest('[data-bp-bar]') && BP.railSpot(btn, pr.width, pr.height); // the rail along the foot
    Object.assign(pick.style, at ? { left: at.left + 'px', top: at.top + 'px' } : {
      left: Math.max(8, onRight ? r.left - pr.width - 8 : r.right + 8) + 'px',
      top: Math.max(8, Math.min(window.innerHeight - pr.height - 8, r.top + r.height / 2 - pr.height / 2)) + 'px',
    });
    const first = pick.querySelector('.bp-on') || pick.querySelector('button');
    if (first) first.focus();
    setTimeout(() => {
      const away = (ev) => { if (pick && !pick.contains(ev.target)) { closePick(); window.removeEventListener('pointerdown', away, true); } };
      window.addEventListener('pointerdown', away, true);
    }, 0);
  }
  window.addEventListener('keydown', (e) => { if (pick && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePick(); } }, true);
  BP.railButton({ id: 'view', order: 90, group: 'view', bottom: true, title: 'نمای فهرست گفت‌وگوها', label: 'همه', icon: STATES[0].icon, keys: ['Alt+W حالت کار', 'Alt+U ناخوانده'],
    look: () => { const s = stateNow(); return { label: s.label, icon: s.icon }; },
    tip: () => {
      const cur = stateNow();
      return STATES.map((s) => (s === cur ? '● ' : '○ ') + s.name).join('\n') + '\nکلیک: حالت بعدی · کلیک راست: انتخاب';
    },
    isOn: () => on || workOn, onClick: (e) => cycle(e && e.shiftKey), onContext: openPick });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyU') {
      e.preventDefault();
      e.stopPropagation();
      setView(workOn, !on);
    }
  }, true);
  BP.onDataChange(render);
  document.addEventListener('balepatch:colors-changed', () => BP.safe(render)());
  // A chat opened from anywhere else (the tasks panel, favourites, Alt+Q, a reminder…) closes the view: the owner saw
  // it stay on screen after «رفتن به پیام» in the tasks panel. Opening a chat from the view's own rows keeps it.
  let lastKey = BP.chatKey();
  BP.onUrlChange(() => {
    const key = BP.chatKey();
    const changed = key && key !== lastKey;
    lastKey = key;
    if (changed && on && box && Date.now() - ownOpenAt > 3000) { stats.closedByNav = (stats.closedByNav || 0) + 1; toggle(false); return; }
    if (box) render();
    // Bale may slide the chat in over the list (narrow window); look again once that has settled.
    if (box) [120, 450, 1000].forEach((ms) => setTimeout(() => BP.safe(place)(), ms));
  });
  BP.onDomChange(() => { if (box) place(); });
  window.addEventListener('resize', place);
  setInterval(() => { if (box) { lastSig = ''; render(); } }, 60 * 1000); // keep «… دقیقه پیش» fresh
  try {
    if (sessionStorage.getItem(SS_KEY)) {
      const t = setInterval(() => { if (listArea()) { clearInterval(t); toggle(true); } }, 500);
      setTimeout(() => clearInterval(t), 20000);
    }
  } catch (_) { /* private mode */ }

  // With Bale's own list filtered, the shown and hidden counts come from the page script.
  const allStats = () => {
    if (!native) return { ...stats, on, workOn };
    const r = listFilter('status') || {};
    return { ...stats, on, workOn, native, workShown: r.kept || 0, workMuted: r.muted || 0, nativeKept: r.kept, nativeDropped: r.dropped, nativeRenders: r.renders, nativeErrors: r.errors };
  };
  const nativeStats = () => listFilter('status');
  BP.unreadFilter = { toggle, isOn: () => on, stats: allStats };
  BP.listView = { setWork, setView, cycle, state: () => stateNow().key, workOn: () => workOn, shown: () => (mode() ? mode() + (native ? '-bale' : '-overlay') : null), native: () => native, nativeStats, stats: allStats };
})();
