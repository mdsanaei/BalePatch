// Feature: our own windows from the keyboard (owner, 2026-11-19, the mouse-free path). In any window of the extension
// (tasks, favourites, the favourite-number chooser, notes, a reminder, a task form, the colour picker, about) the
// arrows move the focus from button to button by position (↑/↓ to the nearest one above or below, ←/→ beside it),
// Home/End go to the first and last, and Enter or Space press the focused button as the browser does anyway. Each
// window already closes on Esc. A window opened from the keyboard gets the focus at once (its first button, unless it
// put the focus somewhere itself), and when it closes the focus goes back where it was (the message box, usually).
// Windows with keys of their own are left alone: the Alt+Q switcher, the snippet list, the command window, the
// shortcut list. Focus is drawn by keys.css (.bp-ui :focus-visible).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.winKeysReady) return;
  BP.winKeysReady = true;

  const WIN = '.bp-ui[role="dialog"]';
  const OWN_KEYS = '.bp-sw, .bp-sn, .bp-kp, .bp-kh, .bp-dj';
  const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
  const stats = { moves: 0, autoFocus: 0, restored: 0, windows: 0 };
  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const editable = (n) => !!(n && n.nodeType === 1 && (n.isContentEditable || /^(TEXTAREA|SELECT)$/.test(n.tagName) || (n.tagName === 'INPUT' && !/^(button|checkbox|radio|submit|reset|range|color)$/i.test(n.type))));

  function windows() {
    return Array.from(document.querySelectorAll(WIN)).filter((w) => visible(w) && !w.matches(OWN_KEYS) && !w.closest(OWN_KEYS) && !w.querySelector(OWN_KEYS));
  }
  // The window the keys act on: the one holding the focus, else the topmost (the last drawn) when the focus is on no box.
  function activeWin() {
    const a = document.activeElement;
    const ws = windows();
    if (a && a.closest) {
      const own = a.closest(WIN);
      if (own) return ws.includes(own) ? own : null;
      if (a.closest('.bp-ui')) return null;
    }
    return ws.length ? ws[ws.length - 1] : null;
  }
  function items(w) {
    return Array.from(w.querySelectorAll(FOCUSABLE)).filter((n) => !n.disabled && visible(n) && getComputedStyle(n).visibility !== 'hidden' && !n.closest('[hidden]'));
  }
  const centre = (n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  // The nearest control in a direction: along the direction first, sideways counting double (so ↓ keeps to a column).
  function nearest(list, from, dir) {
    const a = centre(from);
    let best = null, bestScore = Infinity;
    for (const n of list) {
      if (n === from) continue;
      const b = centre(n);
      const dx = b.x - a.x, dy = b.y - a.y;
      let along, side;
      if (dir === 'down') { if (b.r.top < a.r.bottom - 4 && dy <= 4) continue; along = dy; side = Math.abs(dx); }
      else if (dir === 'up') { if (b.r.bottom > a.r.top + 4 && dy >= -4) continue; along = -dy; side = Math.abs(dx); }
      else if (dir === 'right') { if (dx <= 4) continue; along = dx; side = Math.abs(dy) * 2; }
      else { if (dx >= -4) continue; along = -dx; side = Math.abs(dy) * 2; }
      const score = along + side * 2;
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best;
  }
  function focus(n) {
    try { n.focus({ preventScroll: true }); } catch (_) { return; }
    if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    stats.moves += 1;
  }

  const DIRS = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' };
  window.addEventListener('keydown', (e) => {
    lastKeyAt = Date.now();
    if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const dir = DIRS[e.key];
    if (!dir && e.key !== 'Home' && e.key !== 'End') return;
    const w = activeWin();
    if (!w) return;
    const a = document.activeElement;
    const inside = a && w.contains(a);
    // A box outside our window (the message box) keeps its keys; a box inside it keeps its arrows except ↑/↓ in a
    // one-line field, which leave it.
    if (!inside && editable(a)) return;
    if (inside && editable(a)) {
      // A one-line field gives up ↑/↓; a closed list (the date picker's day, month, year) keeps ↑/↓ to change its
      // value and gives up ←/→; a text area keeps everything.
      const ok = a.tagName === 'INPUT' ? dir === 'up' || dir === 'down' : a.tagName === 'SELECT' ? dir === 'left' || dir === 'right' : false;
      if (!ok) return;
    }
    const list = items(w);
    if (!list.length) return;
    let next;
    if (e.key === 'Home') next = list[0];
    else if (e.key === 'End') next = list[list.length - 1];
    else if (!inside || !list.includes(a)) next = dir === 'up' || dir === 'left' ? list[list.length - 1] : list[0];
    else next = nearest(list, a, dir);
    e.preventDefault();
    e.stopPropagation();
    if (next) focus(next);
  }, true);

  // A window opened from the keyboard gets the focus; when it goes, the focus goes back.
  let lastKeyAt = 0;
  const seen = new WeakSet();
  const opened = []; // [{w, prev}]
  BP.onDomChange(() => {
    for (const w of windows()) {
      if (seen.has(w)) continue;
      seen.add(w);
      stats.windows += 1;
      const prev = document.activeElement;
      const byKey = Date.now() - lastKeyAt < 600;
      opened.push({ w, prev });
      if (!byKey) continue;
      setTimeout(() => {
        if (!w.isConnected || w.contains(document.activeElement)) return;
        const list = items(w);
        if (!list.length) return;
        // A text box first, if the window has one near its top (a search box, a title); else the first button.
        const box = list.find((n) => editable(n));
        const first = list.find((n) => !/^[×✕✖]$/.test((n.textContent || '').trim())) || list[0]; // not the close button
        try { (box && list.indexOf(box) < 3 ? box : first).focus({ preventScroll: true }); stats.autoFocus += 1; } catch (_) { /* gone */ }
      }, 60);
    }
    for (let i = opened.length - 1; i >= 0; i--) {
      const o = opened[i];
      if (o.w.isConnected && visible(o.w)) continue;
      opened.splice(i, 1);
      const a = document.activeElement;
      if ((!a || a === document.body || !a.isConnected) && o.prev && o.prev.isConnected && o.prev !== document.body && !o.prev.closest(WIN)) {
        try { o.prev.focus({ preventScroll: true }); stats.restored += 1; } catch (_) { /* gone */ }
      }
    }
  });

  BP.winKeys = { stats: () => ({ ...stats, open: windows().length }) };
})();
