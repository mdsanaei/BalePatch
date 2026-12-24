// Feature: a shorter top for the chat list (0.5.1, owner 2026-12-09: three rows above the list — the title bar, the
// stories and the folder tabs — take much room; he chose «ب استوری، الف پوشه»).
// 1. Stories (`stories.hide`, default on): Bale's story avatars in the title bar and the row of stories that opens when
//    the list is pulled down at its top are not drawn (list-filter-main.js gives AppBarLogo `withStories:false` and
//    closes the row again at once; top-bar.css cancels the list's 96px slide). A rail button «استوری‌ها» opens Bale's
//    own row for a look and closes it again; a green dot on it says there are stories not yet seen.
// 2. Folders (`folders.menu`, default on): Bale's row of folder tabs (DialogTabs.tsx, `DialogTabsFC` >
//    [aria-label="dialog-tab-list"] > [data-testid="dialog-tab"]) is hidden and a small button at the end of the search
//    box (TopBarFC, [data-sidebar-search-bar]) names the folder shown, with its unread count; a click lists the folders
//    and their counts, and a pick clicks Bale's own (hidden) tab, so Bale does the switching. Done only when both the
//    tabs and the search box are found; otherwise Bale's row stays. Alt+] / Alt+[ (nav-keys.js) still step through them.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.topBarReady) return;
  BP.topBarReady = true;

  const opts = { hideStories: true, folderMenu: true, peek: false };
  const stats = { peeks: 0, menuOpens: 0, picks: 0, placed: 0, unplaced: 0 };
  function listFilter(cmd, extra) {
    let out = null;
    const h = (e) => { try { out = JSON.parse(e.detail); } catch (_) { out = null; } };
    document.addEventListener('balepatch:listfilter-state', h);
    try { document.dispatchEvent(new CustomEvent('balepatch:listfilter', { detail: JSON.stringify({ cmd, ...(extra || {}) }) })); } finally { document.removeEventListener('balepatch:listfilter-state', h); }
    return out;
  }

  // ---- stories ----
  let info = {};
  function sendStories() {
    info = listFilter('opts', { hideStories: opts.hideStories, storyPeek: opts.hideStories && opts.peek }) || {};
    if (opts.hideStories && !opts.peek) document.documentElement.setAttribute('data-bp-nostories', '');
    else document.documentElement.removeAttribute('data-bp-nostories');
    refreshStories();
  }
  // The button is shown once Bale's story module has loaded (its slice exists) and the setting is on.
  const storiesShown = () => opts.hideStories && !!info.storyState;
  function refreshStories() {
    const lf = listFilter('status');
    if (lf) info = lf;
    if (!!BP.railElement('stories') !== storiesShown()) BP.railRender();
    if (BP.markRail) BP.markRail();
  }
  function peek(on) {
    opts.peek = on;
    if (on) { stats.peeks += 1; if (!/^\/chat\/?$|^\/archive\/?$/.test(location.pathname) && !new URLSearchParams(location.search).get('uid')) BP.navigate('/chat'); }
    sendStories();
  }
  const SICON = '<circle cx="12" cy="12" r="8.6" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-dasharray="11.5 2.6" stroke-linecap="round"/>'
    + '<circle cx="12" cy="12" r="4.4" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/>';
  if (BP.railButton) BP.railButton({ id: 'stories', order: 92.7, group: 'chats', bottom: true, title: 'استوری‌ها', label: 'استوری‌ها', icon: SICON,
    hidden: () => !storiesShown(), isOn: () => opts.peek, badge: () => !opts.peek && info.unseen === true,
    tip: () => (opts.peek ? 'ردیف استوری‌های بله باز است. زدن دوباره آن را می‌بندد.'
      : 'ردیف استوری‌های بله را بالای فهرست باز می‌کند' + (info.unseen ? '؛ استوری دیده‌نشده هست' : '') + '. بله‌پچ استوری‌ها را از بالای فهرست برداشته تا فهرست جای بیشتری داشته باشد.'),
    onClick: () => peek(!opts.peek) });

  // ---- folders ----
  const tabsList = () => document.querySelector('[aria-label="dialog-tab-list"]');
  const searchBar = () => {
    for (const el of document.querySelectorAll('[data-sidebar-search-bar]')) if (el.getClientRects().length && !el.closest('.bp-ui')) return el;
    return null;
  };
  const tabsOf = (list) => Array.from(list.querySelectorAll('[data-testid="dialog-tab"]'));
  const digits = (s) => String(s || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  // A tab holds its name and, when it has unread chats, a counter («12», «+99»).
  function readTab(t) {
    let count = '';
    for (const el of t.querySelectorAll('*')) {
      if (el.children.length) continue;
      const x = (el.textContent || '').trim();
      if (x && /^\+?[0-9۰-۹٠-٩٬,]+\+?$/.test(x)) { count = x; break; }
    }
    let name = (t.textContent || '').replace(/\s+/g, ' ').trim();
    if (count && name.endsWith(count)) name = name.slice(0, -count.length).trim();
    else if (count && name.startsWith(count)) name = name.slice(count.length).trim();
    const n = parseInt(digits(count).replace(/[^0-9]/g, ''), 10);
    return { el: t, id: t.id, name: name || 'پوشه', count: n > 0 ? (count.startsWith('+') || count.endsWith('+') ? '+' + BP.faDigits(99) : BP.faDigits(n)) : '' };
  }
  function activeId(tabs) {
    const r = BP.data('folder');
    if (r && r.ok && r.type === 'folder' && tabs.some((t) => t.id === String(r.id))) return String(r.id);
    const count = new Map();
    tabs.forEach((t) => count.set(t.className, (count.get(t.className) || 0) + 1));
    const odd = tabs.filter((t) => count.get(t.className) === 1 || t.getAttribute('aria-selected') === 'true');
    return odd.length === 1 ? odd[0].id : (tabs[0] ? tabs[0].id : null);
  }
  const FICON = '<path d="M3.5 7.2a1.7 1.7 0 0 1 1.7-1.7h4l1.8 2h7.8a1.7 1.7 0 0 1 1.7 1.7v7.6a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/>';
  let btn = null, hiddenEl = null, pop = null, sig = '';
  const icon = () => { const sp = BP.el('span', { class: 'bp-fm-ic' }); sp.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">' + FICON + '</svg>'; return sp; };
  function unfold() {
    if (hiddenEl) { hiddenEl.removeAttribute('data-bp-fold-hidden'); hiddenEl = null; }
    if (btn) { const host = btn.parentElement; btn.remove(); btn = null; if (host) host.removeAttribute('data-bp-fm-host'); }
    sig = '';
    closePop();
  }
  function place() {
    if (!opts.folderMenu) { unfold(); return; }
    const list = tabsList();
    const bar = searchBar();
    const tabs = list ? tabsOf(list) : [];
    if (!list || !bar || tabs.length < 2) {
      // Nothing to fold (one folder, search results shown, or Bale drew the row elsewhere): leave Bale's tabs alone.
      if (btn || hiddenEl) { stats.unplaced += 1; unfold(); }
      return;
    }
    const wrap = list.closest('[data-sentry-component="DialogTabsFC"]') || list;
    if (hiddenEl !== wrap) { if (hiddenEl) hiddenEl.removeAttribute('data-bp-fold-hidden'); hiddenEl = wrap; wrap.setAttribute('data-bp-fold-hidden', ''); }
    if (!btn || btn.parentElement !== bar) {
      if (btn) btn.remove();
      btn = BP.isolate(BP.el('button', { type: 'button', class: 'bp-fm-btn bp-ui', 'data-bp-fm': '', 'aria-haspopup': 'menu', onclick: (e) => { e.preventDefault(); e.stopPropagation(); togglePop(); } }));
      btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the search box's focus as it was
      bar.setAttribute('data-bp-fm-host', '');
      bar.append(btn);
      stats.placed += 1;
      sig = '';
    }
    const all = tabs.map(readTab);
    const act = activeId(tabs);
    const cur = all.find((t) => t.id === act) || all[0];
    const s = cur.id + '|' + cur.name + '|' + cur.count + '|' + all.map((t) => t.count).join(',');
    if (s !== sig) {
      sig = s;
      btn.replaceChildren(
        icon(),
        BP.el('span', { class: 'bp-fm-name', text: cur.name }),
        cur.count ? BP.el('span', { class: 'bp-fm-count', text: cur.count }) : '',
        BP.el('span', { class: 'bp-fm-caret', text: '▾' }),
      );
      const others = all.filter((t) => t !== cur && t.count).length;
      btn.title = `پوشهٔ «${cur.name}»؛ برای دیدن پوشه‌های دیگر بزنید${others ? ` (${BP.faDigits(others)} پوشهٔ دیگر پیام خوانده‌نشده دارد)` : ''}. Alt+] و Alt+[ پوشهٔ بعدی و قبلی.`;
      if (others) btn.setAttribute('data-bp-dot', ''); else btn.removeAttribute('data-bp-dot');
      if (pop) drawPop();
    }
  }
  function closePop() { if (pop) { pop.remove(); pop = null; if (btn) btn.setAttribute('aria-expanded', 'false'); } }
  function togglePop() { if (pop) closePop(); else { stats.menuOpens += 1; drawPop(); } }
  function drawPop() {
    const list = tabsList();
    if (!list || !btn) { closePop(); return; }
    const tabs = tabsOf(list);
    const act = activeId(tabs);
    const rows = tabs.map(readTab).map((t) => BP.el('button', { type: 'button', role: 'menuitemradio', class: 'bp-fm-row' + (t.id === act ? ' bp-on' : ''), 'aria-checked': String(t.id === act),
      onclick: () => { stats.picks += 1; closePop(); t.el.click(); setTimeout(() => BP.safe(place)(), 60); } }, [
      BP.el('span', { class: 'bp-fm-check', text: t.id === act ? '✓' : '' }),
      BP.el('span', { class: 'bp-fm-rname', text: t.name }),
      t.count ? BP.el('span', { class: 'bp-fm-count', text: t.count }) : '',
    ]));
    const fresh = !pop;
    if (fresh) {
      pop = BP.isolate(BP.el('div', { class: 'bp-fm-pop bp-ui', role: 'menu', dir: 'rtl' }));
      document.body.append(pop);
    }
    pop.replaceChildren(...rows);
    const r = btn.getBoundingClientRect();
    const w = Math.max(190, Math.round(r.width));
    const left = Math.min(Math.max(6, r.right - w), innerWidth - w - 6);
    Object.assign(pop.style, { top: Math.round(r.bottom + 4) + 'px', left: Math.round(left) + 'px', minWidth: w + 'px', maxHeight: Math.max(160, innerHeight - r.bottom - 16) + 'px' });
    btn.setAttribute('aria-expanded', 'true');
    if (fresh) { const on = pop.querySelector('.bp-on') || pop.querySelector('button'); if (on) on.focus(); }
  }
  window.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !(btn && btn.contains(e.target))) closePop(); }, true);
  window.addEventListener('keydown', (e) => {
    if (!pop) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const rows = Array.from(pop.querySelectorAll('.bp-fm-row'));
      const i = rows.indexOf(document.activeElement);
      const n = rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length];
      if (n) { e.preventDefault(); e.stopPropagation(); n.focus(); }
    }
  }, true);

  Promise.all([BP.storage.get('stories.hide', true), BP.storage.get('folders.menu', true)]).then(([st, fm]) => {
    opts.hideStories = st !== false;
    opts.folderMenu = fm !== false;
    sendStories();
    BP.safe(place)();
  });
  BP.storage.onChange('stories.hide', (v) => { opts.hideStories = v !== false; if (!opts.hideStories) opts.peek = false; sendStories(); });
  BP.storage.onChange('folders.menu', (v) => { opts.folderMenu = v !== false; BP.safe(place)(); });
  BP.onDomChange(() => BP.safe(place)());
  BP.onDataChange(() => { BP.safe(place)(); BP.safe(refreshStories)(); });
  BP.onUrlChange(() => setTimeout(() => BP.safe(place)(), 60));
  // Bale loads its story module a little after the page; look a few times, then every 20 s for the unseen dot.
  [1500, 4000, 9000].forEach((ms) => setTimeout(() => BP.safe(refreshStories)(), ms));
  setInterval(() => { if (!document.hidden) BP.safe(refreshStories)(); }, 20000);

  BP.topBar = {
    peek,
    stats: () => {
      const lf = listFilter('status') || {};
      return { ...stats, hideStories: opts.hideStories, folderMenu: opts.folderMenu, peek: opts.peek, storyApi: !!lf.storyApi, storyState: !!lf.storyState, rowVisible: lf.rowVisible, unseen: lf.unseen, owners: lf.owners,
        logoModules: lf.logoModules || 0, logoWrapped: lf.logoWrapped || 0, logoStripped: lf.logoStripped || 0, storyResets: lf.storyResets || 0, storyTrips: lf.storyTrips || 0, storyGuard: !!lf.storyGuard,
        folded: !!hiddenEl, button: !!btn, tabsNow: tabsList() ? tabsOf(tabsList()).length : 0, searchBar: !!searchBar(), wrapper: !!(hiddenEl && hiddenEl.matches('[data-sentry-component="DialogTabsFC"]')) };
    },
  };
})();
