// Feature: ↑/↓ and Enter in the forward window's search box (owner, 2026-11-28: «در صفحهٔ جستجو با بالا و پایین بین
// نتایج حرکت می‌کنم… مشابه این صفحه در حالت بازارسال هست… با این حال دکمه‌های بالا و پایین فعال نمی‌شن»).
//
// Unlike the sidebar search (whose own keyboard hook search-keys-main.js unlocks), Bale's forward window has no keys
// of its own. NewForward.modal.tsx (ModalManager chunk) holds ForwardSearch (chunk 1291 module 32859): a SearchBar and,
// once something is typed, a Virtuoso of DialogShort rows (div[data-sentry-component="DialogShortItemFC"] > Dialog >
// ListItem, whose div carries data-sentry-element="DialogList") whose click selects the chat, clears the text and leaves
// search mode; with nothing typed, the folder tabs (SwipeableViews, every folder drawn side by side) list the chats as
// rows with aria-label="forward-dialog-item" and a checkbox, a click toggling the chat. ForwardModalFooter (module
// 23868) listens for keydown on document and forwards to the chats chosen so far when the key is Bale's send key
// (Enter, Ctrl+Enter or Shift+Enter, the setting app.web.send_message_keys), wherever the focus is, even while the
// search results are shown; and when the chosen list changes it focuses its caption box.
//
// Here, while the caret is in a one-line text box of that window (or of its full-screen search sheet below 768px):
// ↑/↓ put a mark (data-bp-kbd="fw", drawn by search-keys.css) on the row above or below among the rows shown (search
// results, else the open folder's chats), scrolling the list to it and, past the last drawn row, a row further so
// Virtuoso draws the next; PageUp/PageDown move five rows. Enter clicks the marked row, or the first result when text
// was typed and nothing is marked, and is then taken away from Bale's footer so it does not also send. After such a
// pick the caret goes back to the search box (Bale would put it in the caption), so the next name can be typed at once;
// Bale's send key still sends from there. Typing removes the mark. Nothing else of Bale's is changed.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.forwardKeysReady) return;
  BP.forwardKeysReady = true;

  const ROW = '[data-sentry-element="DialogList"], [aria-label="forward-dialog-item"]';
  const OUTSIDE = '[aria-label="dialog-item"], [aria-label="ChatAppBar"], [data-sidebar-search-bar], [data-testid="top-bar-search-bar"], #main-message-input, #editable-message-text';
  const ONE_LINE = 'input:not([type]), input[type="text"], input[type="search"]';
  const stats = { keys: 0, moves: 0, picks: 0, firstPicks: 0, scrolls: 0, ends: 0, noRows: 0, refocused: 0, sendsHeld: 0 };
  const visible = (n) => !!(n && n.isConnected && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden');

  // The forward window is open: forward-focus.js found it from its rows and keeps it while search results replace them.
  function forwardWindow() {
    const f = BP.forwardFocus && BP.forwardFocus.window ? BP.forwardFocus.window() : null;
    if (f && f.isConnected) return f;
    const row = Array.from(document.querySelectorAll('[aria-label="forward-dialog-item"], [data-sentry-component="ForwardDialogsFC"]')).find(visible);
    return row || null;
  }
  function isForwardBox(el) {
    if (!el || !el.matches || !el.matches(ONE_LINE) || el.disabled || el.readOnly) return false;
    if (el.closest('.bp-ui') || el.closest(OUTSIDE)) return false;
    return !!forwardWindow();
  }

  // The rows the box belongs to: climbing from the box, the first ancestor that holds rows shown on screen, stopping
  // before Bale's own page. A row counts when it is drawn and its middle lies across the ancestor's box (the folders'
  // other tabs lie to the side). Nested candidates (DialogShortItemFC around its ListItem) keep the innermost.
  function rowsFor(box) {
    for (let n = box.parentElement, i = 0; n && n !== document.body && i < 25; n = n.parentElement, i++) {
      if (n.querySelector(OUTSIDE)) return null;
      const r = n.getBoundingClientRect();
      const found = Array.from(n.querySelectorAll(ROW)).filter((el) => {
        if (!visible(el) || el.closest('.bp-ui') || el.querySelector(ROW)) return false;
        const b = el.getBoundingClientRect();
        const mid = (b.left + b.right) / 2;
        return b.width > 0 && b.height > 0 && mid >= r.left && mid <= r.right;
      });
      if (found.length) return found.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    }
    return null;
  }
  function scrollerOf(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  function intoView(el) {
    const sc = scrollerOf(el);
    if (!sc) return;
    const s = sc.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (b.top < s.top) sc.scrollTop -= s.top - b.top;
    else if (b.bottom > s.bottom) sc.scrollTop += b.bottom - s.bottom;
  }
  const inView = (el) => { const sc = scrollerOf(el); if (!sc) return true; const s = sc.getBoundingClientRect(); const b = el.getBoundingClientRect(); return b.top >= s.top - 1 && b.bottom <= s.bottom + 1; };
  const keyOf = (el) => el.getAttribute('data-bp-uid') || (el.textContent || '').trim().slice(0, 80);

  let marked = null;
  let markKey = '';
  function setMark(el) {
    if (marked && marked !== el) marked.removeAttribute('data-bp-kbd');
    marked = el;
    markKey = el ? keyOf(el) : '';
    if (el) el.setAttribute('data-bp-kbd', 'fw');
  }
  const unmark = () => setMark(null);
  // Virtuoso may draw the marked chat in a new element after a scroll: find it again by its id or text.
  function currentIndex(rows) {
    if (marked && marked.isConnected) { const i = rows.indexOf(marked); if (i >= 0) return i; }
    if (!markKey) return -1;
    const i = rows.findIndex((r) => keyOf(r) === markKey);
    if (i >= 0) setMark(rows[i]);
    return i;
  }

  // Keys pressed while the list is still being scrolled for an earlier one wait their turn (a held ↓ used to start
  // several scrolls at once, which carried the list past the marked row).
  let busy = false;
  let queued = 0;
  function done(box) {
    busy = false;
    if (!queued) return;
    const q = queued;
    queued = 0;
    move(box, Math.sign(q), Math.abs(q));
  }
  function move(box, dir, count) {
    if (busy) { queued += dir * count; return true; }
    const rows = rowsFor(box);
    if (!rows) { stats.noRows += 1; return false; }
    let i = currentIndex(rows);
    if (i < 0) {
      // No mark yet: start on the first row in view.
      const first = rows.find(inView) || rows[0];
      setMark(first); intoView(first); stats.moves += 1; return true;
    }
    let left = count;
    let target = i;
    while (left > 0 && target + dir >= 0 && target + dir < rows.length) { target += dir; left -= 1; }
    if (target !== i) { setMark(rows[target]); intoView(rows[target]); stats.moves += 1; }
    if (left > 0) { busy = true; more(box, dir, left, 0); }
    return true;
  }
  // Past the last (or first) drawn row: scroll the list one row further so Virtuoso draws the next, then look again
  // (≤6 tries).
  function more(box, dir, left, tries) {
    const sc = marked && marked.isConnected && scrollerOf(marked);
    if (!sc || tries >= 6) { stats.ends += 1; done(box); return; }
    const before = sc.scrollTop;
    sc.scrollTop += dir * (marked.getBoundingClientRect().height || 60);
    stats.scrolls += 1;
    if (sc.scrollTop === before) { stats.ends += 1; done(box); return; }
    setTimeout(() => {
      const rows = rowsFor(box);
      if (!rows) { done(box); return; }
      const i = currentIndex(rows);
      const room = i < 0 ? 0 : dir > 0 ? rows.length - 1 - i : i;
      if (room > 0) {
        const n = Math.min(left, room);
        setMark(rows[i + dir * n]); intoView(rows[i + dir * n]); stats.moves += 1;
        if (left - n > 0) more(box, dir, left - n, 0);
        else done(box);
        return;
      }
      more(box, dir, left, tries + 1);
    }, 60);
  }

  // A click as a person would make it: on what lies at the row's middle (the name), so it bubbles through whatever part
  // of the row has Bale's handler; the row itself when something else lies there.
  function clickRow(row) {
    intoView(row);
    const b = row.getBoundingClientRect();
    const at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    (at && row.contains(at) ? at : row).click();
  }
  // Bale's footer puts the caret in its caption once the chosen list changes; give it back to the search box.
  function refocus(box) {
    [30, 120, 300].forEach((ms) => setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body && a.id !== 'forward-caption-input') return;
      let target = box.isConnected && visible(box) && !(BP.covered && BP.covered(box)) ? box : null;
      if (!target) {
        const win = BP.forwardFocus && BP.forwardFocus.window ? BP.forwardFocus.window() : null;
        target = win ? Array.from(win.querySelectorAll(ONE_LINE)).find((n) => visible(n) && !(BP.covered && BP.covered(n))) : null;
      }
      if (!target || target === a) return;
      try { target.focus({ preventScroll: true }); const len = (target.value || '').length; target.setSelectionRange(len, len); stats.refocused += 1; } catch (_) { /* gone */ }
    }, ms));
  }

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const k = e.key;
    if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'PageDown' && k !== 'PageUp' && k !== 'Enter' && k !== 'Escape') return;
    const box = document.activeElement;
    if (!box || !box.matches || !box.matches(ONE_LINE)) return;
    if (!isForwardBox(box)) return;
    if (k === 'Escape') { unmark(); return; } // Bale's own Esc still closes the search or the window
    stats.keys += 1;
    if (k === 'Enter') {
      let row = marked && marked.isConnected && visible(marked) ? marked : null;
      if (!row && (box.value || '').trim()) {
        const rows = rowsFor(box);
        row = rows ? rows.find(inView) || rows[0] : null;
        if (row) stats.firstPicks += 1;
      }
      if (!row) return; // nothing to pick: Bale's footer may send, as without the extension
      e.preventDefault();
      e.stopImmediatePropagation();
      stats.sendsHeld += 1;
      stats.picks += 1;
      const searching = !!(box.value || '').trim();
      clickRow(row);
      if (searching) unmark(); // Bale clears the text and the results go
      refocus(box);
      return;
    }
    const dir = k === 'ArrowDown' || k === 'PageDown' ? 1 : -1;
    const count = k === 'PageDown' || k === 'PageUp' ? 5 : 1;
    if (move(box, dir, count)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  document.addEventListener('input', (e) => { if (marked && e.target && e.target.matches && e.target.matches(ONE_LINE)) unmark(); }, true);
  // The window closed: drop the mark. A marked row Virtuoso took off the page is found again by its key (currentIndex).
  BP.onDomChange(() => {
    if (!marked && !markKey) return;
    if (!forwardWindow()) { if (marked && marked.isConnected) marked.removeAttribute('data-bp-kbd'); marked = null; markKey = ''; queued = 0; return; }
    if (marked && !marked.isConnected) marked = null;
  });

  BP.forwardKeys = {
    stats: () => {
      const a = document.activeElement;
      const rows = a && isForwardBox(a) ? rowsFor(a) : null;
      return { ...stats, inBox: !!(a && isForwardBox(a)), rowsNow: rows ? rows.length : 0, marked: !!(marked && marked.isConnected) };
    },
  };
})();
