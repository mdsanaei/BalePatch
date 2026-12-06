// Feature (MAIN world): ↑/↓ and Enter move through Bale's sidebar search results while the caret stays in the search box.
//
// Bale already has this: the results list (SearchResult.tsx, MainRoutes chunk) uses a keyboard hook (module 81870)
// that listens for keydown on document in the capture phase, moves a highlighted index with ↑/↓ (scrolling its
// Virtuoso list to it) and opens the highlighted item on Enter. But the hook acts only when document.activeElement is
// <body> or inside the results' parent element, and while one types the focus is in the search box in the header, so
// the keys never reach it. Here, for one ↑/↓/Enter pressed in that box while results are shown, document.activeElement
// reads as the results element (or <body> if that turns out not to be enough) until the event has been handled.
// Nothing is clicked or changed by us; Bale's own hook does the moving and the opening.
//
// Two things handled here since 0.4.13, after the owner saw the highlight jump irregularly:
//  - Bale's index walks over every entry of the list, also section titles, dividers and the «messages» scope row
//    (types 0, 1, 6 in SearchResult's item renderer), which have nothing to highlight. When an arrow lands on such an
//    entry (its Virtuoso wrapper, [data-index], is drawn but holds no highlighted row), the same key is sent again.
//  - React keeps two copies of every component (fibers) and swaps them on each render; a DOM node's __reactFiber$ is
//    the copy it was created with, which is the stale one after every other render. The current copy is the one whose
//    memoizedProps is the node's __reactProps$ (React writes those whenever the node changes, and a row's class changes
//    with its highlight). 0.4.12 read the creation copy, so its mark showed every other row or none.
//
// Since 0.4.32 the index itself is read instead of guessed (owner, 2026-11-21: the first result sometimes got no mark,
// sometimes another one, though Enter opened it). Bale's hook keeps the index in SearchResult's own React state and
// never resets it when the text changes (it returns resetIndex, which SearchResult does not use; the in-chat search
// does). So after one had moved to entry 3 and typed another letter, the first arrow went to entry 4, and when the new
// results were fewer the index lay past their end and nothing was highlighted at all; 0.4.31 also removed its mark on
// typing while Bale kept the index. The index is now read from the hook's key handler, a useCallback whose deps are
// [hoveredIndex, items, onClickItem, isLoading] (items = the Virtuoso entries, {type, data}); the hook just before it
// is resetIndex (deps []), which is called when the text changes, so the first arrow after typing always lands on the
// first entry. The mark goes on the row at that index; entries with nothing to open (types 0 title, 1 divider,
// 6 message scope, 7 empty) are stepped over. When the hook cannot be found, the 0.4.13 guessing below still runs.
(function () {
  'use strict';
  if (window.__bpSearchKeys) return;
  window.__bpSearchKeys = true;

  const stats = { keys: 0, arrows: 0, enters: 0, noResults: 0, highlighted: 0, notHighlighted: 0, viaBody: 0, marks: 0, skips: 0, staleFibers: 0, lastSkip: '', hookKeys: 0, guessKeys: 0, resets: 0, pending: 0, beyond: 0, inner: 0 };
  let navActive = false; // an arrow was pressed since the text last changed, so Enter belongs to the list
  let useBody = false;   // the results element did not satisfy Bale's check; pretend <body> instead

  const isSearchBox = (el) => !!(el && el.matches && el.matches('input, textarea, [contenteditable="true"]') && el.closest('[data-sidebar-search-bar], [data-testid="top-bar-search-bar"]')) || !!(el && el.matches && el.matches('[data-testid="top-bar-search-bar"]'));
  const visible = (el) => !!(el && el.getClientRects().length);
  const results = () => Array.from(document.querySelectorAll('[data-sentry-component="SearchResult"]')).find(visible) || null;
  const keyOf = (el, prefix) => Object.keys(el).find((key) => key.startsWith(prefix));
  const fiberOf = (el) => { const k = keyOf(el, '__reactFiber$'); return k ? el[k] : null; };
  const propsOf = (el) => { const k = keyOf(el, '__reactProps$'); return k ? el[k] : null; };
  function currentFiber(el) {
    const f = fiberOf(el);
    const p = propsOf(el);
    if (f && p && f.memoizedProps !== p && f.alternate && f.alternate.memoizedProps === p) { stats.staleFibers += 1; return f.alternate; }
    return f;
  }
  // A row is highlighted when its ListItem component (one or two fibers above the row's div) has isFocused true
  // (PeerSearchResult and the others get it as isHovered).
  // ListItem's own div is preferred: one's own chats in the results (type 2, DialogShort.tsx) have an outer
  // div[data-sentry-component="DialogShortItemFC"] whose component already has isHovered, and ListItem's div inside it
  // turns opaque grey while focused, so a mark on the outer div was hidden (owner, 2026-11-21, on 0.4.32: the first
  // result, usually one of his own chats, showed no mark, the global results did).
  function highlightedIn(box) {
    let hovered = null;
    for (const el of box.querySelectorAll('div')) {
      let f = currentFiber(el);
      for (let i = 0; f && i < 3; f = f.return, i++) {
        const p = f.memoizedProps;
        if (!p) continue;
        if (p.isFocused === true) { if (hovered) stats.inner += 1; return el; }
        if (p.isHovered === true && !hovered) hovered = el;
      }
    }
    return hovered;
  }
  const indexOf = (el) => { const w = el && el.closest('[data-index]'); return w ? Number(w.getAttribute('data-index')) : null; };

  // Bale's hook state, read from the SearchResult component (the fiber above the results element): its key handler is
  // the useCallback whose deps are [hoveredIndex, items, onClickItem, isLoading], and resetIndex is the hook before it.
  // The current copy of the element's fiber is used, so these are the values of the last render.
  const isHookList = (h) => !!(h && typeof h === 'object' && 'next' in h && 'queue' in h && 'memoizedState' in h);
  function hookOf(list) {
    const host = currentFiber(list);
    for (let f = host && host.return, i = 0; f && i < 4; f = f.return, i++) {
      if (!isHookList(f.memoizedState)) continue;
      let prev = null;
      for (let h = f.memoizedState, k = 0; h && k < 300; prev = h, h = h.next, k++) {
        const m = h.memoizedState;
        if (!Array.isArray(m) || m.length !== 2 || typeof m[0] !== 'function' || !Array.isArray(m[1]) || m[1].length !== 4) continue;
        const [d, items, onClick] = m[1];
        if (!(d === undefined || Number.isInteger(d)) || !Array.isArray(items) || typeof onClick !== 'function') continue;
        if (items.length && !(items[0] && typeof items[0] === 'object' && 'type' in items[0])) continue;
        const pm = prev && prev.memoizedState;
        const reset = Array.isArray(pm) && pm.length === 2 && typeof pm[0] === 'function' && Array.isArray(pm[1]) && pm[1].length === 0 ? pm[0] : null;
        return { d, items, reset };
      }
    }
    return null;
  }
  const NONROW = new Set([0, 1, 6, 7]); // title, divider, message scope row, empty note: nothing to open there
  // The element to mark for entry d: the row Bale highlights in that entry's Virtuoso wrapper, else the wrapper's content
  // (the «show more» toggle and service items have no highlight of their own but do open with Enter).
  function rowAt(list, d) {
    const w = d == null ? null : list.querySelector(`[data-index="${d}"]`);
    return w ? highlightedIn(w) || w.firstElementChild : null;
  }

  // Bale's own highlight of the row is faint (and its class applies only in windows 768px wide or more), so the row
  // Bale highlights gets data-bp-kbd while one moves with the keys, drawn clearly by search-keys.css.
  let marked = null;
  function setMark(el) {
    if (el === marked) return;
    if (marked) marked.removeAttribute('data-bp-kbd');
    marked = el;
    if (el) { el.setAttribute('data-bp-kbd', ''); stats.marks += 1; }
  }
  const unmark = () => setMark(null);
  // Bale's list is virtualised: a row element can be reused for another result while scrolling, so the mark follows
  // the list's changes while it is on.
  const listObserver = new MutationObserver(() => {
    if (!navActive) return;
    const l = results();
    if (!l) return;
    const st = hookOf(l);
    if (st) { const it = st.items[st.d]; const el = it && !NONROW.has(it.type) ? rowAt(l, st.d) : null; if (el) setMark(el); return; }
    if (!marked) return;
    const el = highlightedIn(l);
    if (el) setMark(el);
  });
  let watchedList = null;
  function watchList(l) {
    if (l === watchedList) return;
    listObserver.disconnect();
    watchedList = l;
    if (l) listObserver.observe(l, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  // After an arrow: find the row Bale highlighted. If the entry the index moved to is drawn and holds no row, it is a
  // title or a divider, and the key is sent again (at most four times for one press). The decision waits for Bale's
  // render (React flushes a key's update in a microtask; Virtuoso may draw a scrolled-to row a little later).
  let lastIndex = null;  // the list index of the row last highlighted
  let chain = 0;         // keys sent again for one press
  let token = 0;
  let resending = false;
  function settle(key, box) {
    const my = ++token;
    const tries = [0, 16, 40, 90, 160, 280, 450];
    let n = 0;
    const step = () => {
      if (my !== token) return;
      const l = results();
      if (!l) { unmark(); return; }
      watchList(l);
      const el = highlightedIn(l);
      const expected = lastIndex == null ? 1 : key === 'ArrowDown' ? lastIndex + 1 : lastIndex - 1;
      if (el) {
        // The row found may still be the one from before the key, when Bale's render has not happened yet (this runs
        // first in a microtask). Accept it at once only where the index was expected to go; the same row again only
        // at the end (↑ on the first entry stays there), another one (↓ on the last wraps to the top) a little later.
        const idx = indexOf(el);
        const last = n === tries.length - 1;
        if (lastIndex == null || idx == null || idx === expected || last || (idx !== lastIndex && n >= 2)) {
          setMark(el); lastIndex = idx; chain = 0; stats.highlighted += 1; return;
        }
        n += 1; setTimeout(step, tries[n] - tries[n - 1]); return;
      }
      const wrap = n > 0 && l.querySelector(`[data-index="${expected}"]`);
      if (wrap && chain < 4) {
        chain += 1; stats.skips += 1;
        lastIndex = expected;
        unmark();
        // Bale's first arrow puts the index on its initial entry and ↑ never goes above it, so from there go down.
        const next = expected <= 1 && key === 'ArrowUp' ? 'ArrowDown' : key;
        resending = true;
        try { box.dispatchEvent(new KeyboardEvent('keydown', { key: next, code: next, bubbles: true, cancelable: true, composed: true })); } finally { resending = false; }
        return;
      }
      if (++n < tries.length) { setTimeout(step, tries[n] - tries[n - 1]); return; }
      unmark(); chain = 0; stats.notHighlighted += 1;
      if (!useBody && !stats.highlighted && stats.notHighlighted >= 2) { useBody = true; stats.lastSkip = 'switched-to-body'; }
    };
    Promise.resolve().then(step);
  }

  // After an arrow, with the hook found: wait for Bale's render (the index changes; it may also stay, for up on the first
  // entry or down on the last while more results load), step over entries with nothing to open, and mark the row at the
  // index once Virtuoso has drawn it (it scrolls smoothly to rows off screen; the list observer also marks it later).
  function settleHook(key, box, before) {
    const my = ++token;
    const tries = [0, 16, 40, 90, 160, 280, 450, 700, 1000];
    let n = 0;
    const later = () => { n += 1; setTimeout(step, tries[n] - tries[n - 1]); };
    const step = () => {
      if (my !== token) return;
      const l = results();
      if (!l) { unmark(); return; }
      watchList(l);
      const st = hookOf(l);
      if (!st) { if (n < tries.length - 1) later(); return; }
      if (st.d === before && n < 3) { later(); return; }
      const it = st.items[st.d];
      if (!it) { unmark(); chain = 0; stats.beyond += 1; return; }
      if (NONROW.has(it.type)) {
        unmark();
        if (chain >= 6) { chain = 0; return; } // nothing but titles and dividers (no results): stop sending keys
        chain += 1; stats.skips += 1;
        // Up never goes above the first entry (initialIndex), so from a title there go down.
        const next = key === 'ArrowUp' && st.d <= 1 ? 'ArrowDown' : key;
        resending = true;
        try { box.dispatchEvent(new KeyboardEvent('keydown', { key: next, code: next, bubbles: true, cancelable: true, composed: true })); } finally { resending = false; }
        return;
      }
      const el = rowAt(l, st.d);
      if (el) { setMark(el); chain = 0; stats.highlighted += 1; return; }
      if (n < tries.length - 1) { later(); return; }
      unmark(); chain = 0; stats.pending += 1;
    };
    Promise.resolve().then(step);
  }

  let restoreTimer = 0;
  const restore = () => { clearTimeout(restoreTimer); if (Object.prototype.hasOwnProperty.call(document, 'activeElement')) delete document.activeElement; };

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.defaultPrevented) return;
    restore(); // never read our own stand-in from a previous key
    const box = document.activeElement;
    if (!isSearchBox(box)) return;
    if (!resending) {
      stats.keys += 1;
      chain = 0;
      // Where the highlight is now (the previous key's render is done by now). Bale keeps its index while the text
      // changes (SearchResult does not reset it), so this is read even before the first arrow.
      const l0 = results();
      const el0 = l0 ? highlightedIn(l0) : null;
      if (el0) lastIndex = indexOf(el0);
    }
    if (e.key === 'Enter' && !navActive) { stats.lastSkip = 'enter-before-arrow'; return; }
    const list = results();
    if (!list) { stats.noResults += 1; stats.lastSkip = 'no-results'; return; }
    if (!resending) { if (e.key === 'Enter') stats.enters += 1; else stats.arrows += 1; }
    if (e.key !== 'Enter') navActive = true;
    const target = useBody ? document.body : list;
    if (useBody) stats.viaBody += 1;
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => target });
    // Bale's listener runs in this same dispatch (document, capture phase). A listener added to document now runs after
    // it in this dispatch (document's listeners are taken when the event reaches it, and Bale only calls
    // stopPropagation, which spares the other listeners on the same node), so the real getter is back at once; the
    // timer is only a fallback (timers are slowed in a hidden tab).
    document.addEventListener('keydown', restore, { capture: true, once: true });
    restoreTimer = setTimeout(restore, 0);
    if (e.key === 'Enter') { navActive = false; token += 1; unmark(); lastIndex = null; return; }
    const st0 = hookOf(list);
    if (st0) { stats.hookKeys += 1; settleHook(e.key, box, st0.d); }
    else { stats.guessKeys += 1; settle(e.key, box); }
  }, true);
  window.addEventListener('keydown', restore, false); // bubble phase, when nothing stopped the event
  const reset = () => { navActive = false; token += 1; lastIndex = null; chain = 0; unmark(); };
  // New text: Bale's index goes back to «none» too, so the next arrow starts at the first entry (Bale's in-chat search
  // does the same with this hook's resetIndex).
  document.addEventListener('input', (e) => {
    if (!isSearchBox(e.target)) return;
    reset();
    const l = results();
    const st = l && hookOf(l);
    if (st && st.reset && st.d !== undefined) { try { st.reset(); stats.resets += 1; } catch (err) { stats.lastSkip = 'reset-failed'; } }
  }, true);
  document.addEventListener('focusout', (e) => { if (isSearchBox(e.target)) reset(); }, true);

  document.addEventListener('balepatch:searchkeys', () => {
    document.dispatchEvent(new CustomEvent('balepatch:searchkeys-state', { detail: JSON.stringify({ ...stats, useBody, results: !!results(), hookNow: (() => { const l = results(); const st = l && hookOf(l); return st ? (st.reset ? 'reset' : 'index') : 'none'; })(), marked: !!(marked && marked.isConnected) }) }));
  });
})();
