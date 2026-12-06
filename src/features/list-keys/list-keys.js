// Feature: the chat list from the keyboard (owner, 2026-11-19: «با زدن دکمه‌های بالا و پایین گفت‌وگوها انتخاب بشن و با
// enter وارد اون گفت‌وگو بشم», the first step towards using Bale without the mouse).
// ↑/↓ mark a chat in the list, Enter opens it; Home/End and PageUp/PageDown move further; Esc takes the mark away.
// Without a chat open this works whenever no text box has the focus. With a chat open the arrows belong to the message
// box (and to the message list once clicked), so Alt+L first moves the keyboard to the list; Esc then goes back to the
// message box, and Enter opens the marked chat. Bale's own keys are only Esc, Ctrl+F (search in the chat) and
// Ctrl+Shift+F (search the list), and its search results already answer ↑/↓/Enter (search-keys/), so nothing clashes.
// The list is react-virtuoso: only the rows near the view exist. The mark follows the chat id (data-bp-uid, set on
// every row by data-main.js), not the element, and a row not drawn yet is reached by scrolling Bale's list a row's
// height and looking again. The mark is drawn by search-keys.css ([data-bp-kbd], here with the value "list"), so a
// coloured chat shows it the same way. When the unread view or work mode is drawn by us over the list (the fallback of
// unread-filter.js), its rows are used instead.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.listKeysReady) return;
  BP.listKeysReady = true;

  const stats = { keys: 0, moves: 0, starts: 0, scrolls: 0, ends: 0, opens: 0, byClick: 0, byNav: 0, focusList: 0, escapes: 0, covered: 0, noRows: 0, rows: 0, uids: 0, overlay: 0 };
  const ROW = '[aria-label="dialog-item"]';
  let selUid = null;    // the marked chat
  let selEl = null;     // the marked row, when it has no id
  let shown = false;    // the mark is drawn (set by a key, taken away by Esc, a click, or a chat opened)
  let listMode = false; // Alt+L: the arrows act on the list although a chat is open
  let lastChat = BP.chatKey ? BP.chatKey() : null; // the chat open now, or the one closed last (where ↓ starts)

  const editable = (n) => !!(n && n.nodeType === 1 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const keyOf = (r) => r.getAttribute('data-bp-uid') || r.getAttribute('data-bp-key') || null;
  const bare = (k) => (k ? String(k).split('#')[0] : null);

  // Our view over the list (unread or work mode drawn by unread-filter.js), when it is the one on screen.
  function overlay() {
    const b = document.querySelector('.bp-uf');
    return b && b.style.display !== 'none' && visible(b) ? b : null;
  }
  function rows() {
    const o = overlay();
    if (o) return Array.from(o.querySelectorAll('.bp-uf-row'));
    return Array.from(document.querySelectorAll(ROW)).filter((r) => !r.closest('.bp-ui') && visible(r));
  }
  function scroller(row) {
    const o = row.closest('.bp-uf-list');
    if (o) return o;
    const v = row.closest('[data-virtuoso-scroller], [data-testid="virtuoso-scroller"]');
    if (v) return v;
    for (let n = row.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  const inView = (sc, r) => {
    if (!sc) return true;
    const a = sc.getBoundingClientRect(), b = r.getBoundingClientRect();
    return b.bottom > a.top + 4 && b.top < a.bottom - 4;
  };
  function current(list) {
    if (selUid) { const r = list.find((x) => keyOf(x) === selUid); if (r) return r; }
    if (selEl && selEl.isConnected && list.includes(selEl)) return selEl;
    return null;
  }

  function mark() {
    const want = shown ? current(rows()) : null;
    for (const n of document.querySelectorAll('[data-bp-kbd="list"]')) if (n !== want) n.removeAttribute('data-bp-kbd');
    if (want && !want.hasAttribute('data-bp-kbd')) want.setAttribute('data-bp-kbd', 'list');
  }
  function unmark() { shown = false; mark(); }

  // Bring a row fully into its list's view, by the list's own scrollTop (scrollIntoView would also move Bale's frame).
  function reveal(row) {
    const sc = scroller(row);
    if (!sc) return;
    if (BP.listGuard) BP.listGuard.pause(1500);
    const a = sc.getBoundingClientRect(), b = row.getBoundingClientRect(), pad = 6;
    if (b.top < a.top + pad) sc.scrollTop -= a.top + pad - b.top;
    else if (b.bottom > a.bottom - pad) sc.scrollTop += b.bottom - (a.bottom - pad);
  }
  function select(row) {
    selEl = row;
    selUid = keyOf(row);
    shown = true;
    mark();
    reveal(row);
  }

  // Where the first key starts: the open chat (or the one closed last) when its row is in view, else the first row in
  // view (↓) or the last one (↑).
  function anchor(list, dir) {
    const sc = scroller(list[0]);
    const k = bare(BP.chatKey ? BP.chatKey() : null) || bare(lastChat);
    const here = k && list.find((r) => bare(keyOf(r)) === k);
    if (here && inView(sc, here)) return here;
    const seen = list.filter((r) => inView(sc, r));
    return (dir > 0 ? seen[0] : seen[seen.length - 1]) || list[0];
  }

  const frame = () => new Promise((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 80); });

  // One step up or down. The next row may not be drawn yet (virtual list): scroll a row's height and look again.
  async function step(dir) {
    let list = rows();
    if (!list.length) { stats.noRows += 1; return false; }
    let cur = current(list);
    if (!cur || !shown) { select(anchor(list, dir)); stats.starts += 1; return true; }
    let next = list[list.indexOf(cur) + dir];
    if (!next) {
      const sc = scroller(cur);
      if (!sc) { stats.ends += 1; return false; }
      if (BP.listGuard) BP.listGuard.pause(4000);
      for (let k = 0; k < 6 && !next; k++) {
        const before = sc.scrollTop;
        sc.scrollTop = before + dir * Math.max(40, cur.offsetHeight || 74);
        stats.scrolls += 1;
        await frame();
        list = rows();
        cur = current(list) || cur;
        const i = list.indexOf(cur);
        next = i >= 0 ? list[i + dir] : null;
        if (!next && sc.scrollTop === before) break; // the end of the list
      }
      if (!next) { stats.ends += 1; if (cur.isConnected) reveal(cur); return false; }
    }
    select(next);
    stats.moves += 1;
    return true;
  }
  // Keys arrive faster than a scroll settles: run them one after another, and drop any beyond a few waiting.
  let chain = Promise.resolve(), waiting = 0;
  function queue(fn) {
    if (waiting > 4) return;
    waiting += 1;
    chain = chain.then(() => BP.safe(fn)()).catch(() => {}).then(() => { waiting -= 1; });
  }
  async function steps(dir, n) { for (let i = 0; i < n; i++) if (!(await step(dir))) break; }
  async function edge(dir) {
    const list = rows();
    if (!list.length) return;
    const sc = scroller(list[0]);
    if (sc) { if (BP.listGuard) BP.listGuard.pause(2000); sc.scrollTop = dir < 0 ? 0 : sc.scrollHeight; await frame(); await frame(); }
    const now = rows();
    if (now.length) { select(dir < 0 ? now[0] : now[now.length - 1]); stats.moves += 1; }
  }
  const pageSize = () => {
    const list = rows();
    if (!list.length) return 5;
    const sc = scroller(list[0]);
    const h = list[0].offsetHeight || 74;
    return Math.max(1, Math.floor((sc ? sc.clientHeight : 500) / h) - 1);
  };

  function openMarked() {
    const list = rows();
    const cur = current(list);
    if (!cur) return false;
    const key = keyOf(cur);
    stats.opens += 1;
    const before = location.href;
    listMode = false;
    unmark();
    cur.click(); // React handles a dispatched click like a real one; our view's rows open the chat themselves
    // If Bale did not react (the click handler sits elsewhere in the row), go there through its router.
    if (key) setTimeout(() => {
      if (location.href !== before || bare(BP.chatKey ? BP.chatKey() : null) === bare(key)) { stats.byClick += 1; return; }
      stats.byNav += 1;
      if (BP.recentChats && BP.recentChats.openKey) BP.recentChats.openKey(key, 'explicit');
      else BP.navigate('/chat?uid=' + encodeURIComponent(bare(key)));
    }, 450);
    // Ready to type in the chat that opened (also when it was the chat already open).
    setTimeout(() => { if (!editable(document.activeElement)) focusComposer(); }, 700);
    return true;
  }

  function composer() {
    return Array.from(document.querySelectorAll('#editable-message-text, #main-message-input')).find((n) => n.isContentEditable && visible(n)) || null;
  }
  function focusComposer() {
    const box = composer();
    if (!box) return false;
    try {
      box.focus({ preventScroll: true });
      const r = document.createRange();
      r.selectNodeContents(box);
      r.collapse(false);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (_) { /* ignore */ }
    return true;
  }

  // Is something of Bale's open on top (a window, a menu, select mode, the search results), or the list not on screen?
  const MENUS = '[role="dialog"], [role="menu"], [aria-label="message-menu"], [data-sentry-component="ContextMenuFC"], [data-sentry-component="SelectedModeBarFC"], [data-sentry-component="SearchResult"]';
  function blocked() {
    if (Array.from(document.querySelectorAll(MENUS)).some((n) => !n.closest('.bp-ui') && visible(n))) return true;
    // One of our windows (tasks, favourites, …; not the unread/work view) is open: the arrows are its (win-keys.js).
    return Array.from(document.querySelectorAll('.bp-ui[role="dialog"]')).some((n) => !n.closest('.bp-uf') && visible(n));
  }
  function listOnScreen(list) {
    const o = overlay();
    if (o) return true;
    const sc = scroller(list[0]) || list[0];
    if (BP.covered && BP.covered(sc)) { stats.covered += 1; return false; }
    return true;
  }
  // Our own windows (the switcher, the tasks panel, a form…) keep their keys.
  const inOurs = (n) => !!(n && n.nodeType === 1 && n.closest('.bp-ui') && !n.closest('.bp-uf'));

  const NAV = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'Home', 'End', 'PageDown', 'PageUp', 'Escape']);
  window.addEventListener('keydown', (e) => {
    // A key already taken by one of our windows that listens at the window too (the Alt+Q switcher) is not ours.
    if (e.isComposing || e.defaultPrevented) return;
    if (e.bpSynthetic) return; // BP.closeMenu's Esc is for Bale
    // Alt+L: to the list, with a chat open too.
    if (BP.altKey(e, 'KeyL')) {
      e.preventDefault();
      e.stopPropagation();
      const list = rows();
      if (!list.length || !listOnScreen(list)) { BP.toast('فهرست گفت‌وگوها روی صفحه نیست'); return; }
      stats.focusList += 1;
      if (editable(document.activeElement)) document.activeElement.blur();
      listMode = true;
      select(anchor(list, 1));
      return;
    }
    if (!NAV.has(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
      // Typing a letter while the list has the keyboard in a chat: give the keyboard back to the message box, which
      // then receives the letter (the focus moves before the key's text is inserted).
      if (listMode && shown && e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && !editable(document.activeElement)) {
        listMode = false;
        unmark();
        focusComposer();
      }
      return;
    }
    const a = document.activeElement;
    if (editable(a) || inOurs(a)) return;
    if (e.key === 'Escape') {
      if (!shown && !listMode) return; // Bale's own Esc
      if (blocked()) return; // a menu or one of our windows is open: the Esc is for it
      e.preventDefault();
      e.stopPropagation();
      stats.escapes += 1;
      const back = listMode;
      listMode = false;
      unmark();
      if (back) focusComposer();
      return;
    }
    // With a chat open the arrows are the chat's, unless Alt+L gave them to the list.
    if (BP.chatKey && BP.chatKey() && !listMode) return;
    if (blocked()) return;
    const list = rows();
    if (!list.length) return;
    if (!listOnScreen(list)) return;
    if (e.key === 'Enter') {
      if (!shown || !current(list)) return;
      e.preventDefault();
      e.stopPropagation();
      stats.keys += 1;
      openMarked();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    stats.keys += 1;
    if (e.key === 'ArrowDown') queue(() => step(1));
    else if (e.key === 'ArrowUp') queue(() => step(-1));
    else if (e.key === 'PageDown') queue(() => steps(1, pageSize()));
    else if (e.key === 'PageUp') queue(() => steps(-1, pageSize()));
    else if (e.key === 'Home') queue(() => edge(-1));
    else if (e.key === 'End') queue(() => edge(1));
  }, true);

  // The mouse takes over: the mark goes (a click on a row opens that chat anyway).
  window.addEventListener('pointerdown', (e) => {
    if (!shown && !listMode) return;
    if (e.target && e.target.closest && e.target.closest('[data-bp-kbd="list"]')) return;
    listMode = false;
    unmark();
  }, true);
  // A box getting the focus (the message box, the search box) ends list mode.
  document.addEventListener('focusin', (e) => { if (listMode && editable(e.target)) { listMode = false; unmark(); } }, true);
  BP.onUrlChange(() => {
    const k = BP.chatKey ? BP.chatKey() : null;
    if (k) lastChat = k;
    if (shown && k && bare(k) !== bare(selUid)) { listMode = false; unmark(); }
  });
  // Virtuoso reuses and redraws rows: keep the mark on the chat, not on the element.
  BP.onDomChange(() => { if (shown || document.querySelector('[data-bp-kbd="list"]')) mark(); });

  BP.listKeys = {
    marked: () => (shown ? current(rows()) : null),
    stats: () => {
      const list = rows();
      return { ...stats, rows: list.length, uids: list.filter(keyOf).length, overlay: !!overlay(), shown, listMode };
    },
  };
})();
