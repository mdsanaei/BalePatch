// Feature: the forward window is ready to type in (owner, 2026-11-19: «وقتی پیام‌هایی رو انتخاب می‌کنم و دکمه ارسال رو
// می‌زنم، به صفحه انتخاب مخاطب منتقل میشه، ولی باکس تایپ فعال نیست»). Bale's forward window (NewForward.modal.tsx in
// the ModalManager chunk) has a search box (DialogSearch, data-sentry-element "SearchBar") above its chat list, whose
// rows are ListItems with aria-label="forward-dialog-item" (ForwardDialogs.tsx > ScrollableDialogs). Bale focuses that
// box on opening only when the window is at least 768px wide (useBreakpoint() >= Medium); narrower, it does not. When
// those rows appear, this finds the window (the nearest ancestor that also holds a text box) and puts the caret in its
// first visible text box, unless the focus is already in a box there. In a narrow window Bale moves the search to a
// full-screen sheet with a second box once a letter is typed; when the focused box gets covered or hidden that way, the
// focus moves to the visible box holding the same text.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.forwardFocusReady) return;
  BP.forwardFocusReady = true;

  const ROW = '[aria-label="forward-dialog-item"], [data-sentry-component="ForwardDialogsFC"], [data-sentry-component="ForwardModalContactsFC"]';
  const TEXT = 'input:not([type]), input[type="text"], input[type="search"], textarea';
  const OUTSIDE = '[aria-label="dialog-item"], [aria-label="ChatAppBar"], [data-sidebar-search-bar], [data-testid="top-bar-search-bar"], #main-message-input, #editable-message-text';
  const stats = { opens: 0, focused: 0, noBox: 0, already: 0, moved: 0 };
  const visible = (n) => !!(n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden');
  const boxes = (root) => Array.from(root.querySelectorAll(TEXT)).filter((n) => !n.disabled && !n.readOnly && visible(n) && !n.closest('.bp-ui'));

  function windowOf(row) {
    for (let n = row.parentElement, i = 0; n && n !== document.body && i < 30; n = n.parentElement, i++) {
      // Climbing past the window into Bale's page would find the sidebar's search box or the message box: stop there.
      if (n.querySelector(OUTSIDE)) return null;
      if (boxes(n).length) return n;
    }
    return null;
  }
  function caretToEnd(box) {
    try {
      box.focus({ preventScroll: true });
      const len = (box.value || '').length;
      box.setSelectionRange(len, len);
    } catch (_) { /* gone */ }
  }

  const seen = new WeakSet();
  let current = null; // {win, box}
  function look() {
    const row = Array.from(document.querySelectorAll(ROW)).find((r) => visible(r) && !r.closest('.bp-ui'));
    const win = row ? windowOf(row) : null;
    if (!win) { if (current && !current.win.isConnected) current = null; if (row && !current && !seen.has(row)) { seen.add(row); stats.noBox += 1; } follow(); return; }
    if (seen.has(win)) { follow(); return; }
    seen.add(win);
    stats.opens += 1;
    const a = document.activeElement;
    if (a && win.contains(a) && a.matches(TEXT)) { stats.already += 1; current = { win, box: a }; return; }
    const box = boxes(win)[0];
    current = { win, box };
    caretToEnd(box);
    stats.focused += 1;
    // Bale's own effects may still move the focus while the window settles.
    [120, 400].forEach((ms) => setTimeout(() => {
      if (!box.isConnected || !visible(box)) return;
      const f = document.activeElement;
      if (f === box || (f && f !== document.body && f.matches && f.matches(TEXT))) return;
      caretToEnd(box);
    }, ms));
  }
  // The narrow window's full-screen search sheet: the typed text now lives in another box.
  function follow() {
    if (!current || !current.box) return;
    const a = document.activeElement;
    // Hiding a focused box drops the focus to the page's body.
    if (a !== current.box && a && a !== document.body) return;
    const gone = !current.box.isConnected || !visible(current.box) || (BP.covered && BP.covered(current.box));
    if (!gone) return;
    const text = current.box.value || '';
    if (!text) return;
    const other = boxes(document).find((n) => n !== current.box && (n.value || '') === text && !(BP.covered && BP.covered(n)));
    if (!other) return;
    current = { win: current.win, box: other };
    caretToEnd(other);
    stats.moved += 1;
  }

  BP.onDomChange(look);
  document.addEventListener('input', () => setTimeout(follow, 0), true);

  BP.forwardFocus = {
    stats: () => ({ ...stats, open: !!(current && current.win.isConnected) }),
    // The window found from its rows (forward-keys.js); it stays while search results replace the rows.
    window: () => (current && current.win.isConnected ? current.win : null),
  };
})();
