// BalePatch — open and close Bale's emoji panel for emoji-keys.js (MAIN world, since React's props live here).
// Bale (build of 2026-12-01, Chat chunk): the composer's emoji button is EmojiIcon.tsx `EmojiFC`, an IconButton
// `[aria-label="emoji-icon"]` whose props are `{onClick}` below the Large breakpoint and `{onMouseEnter}` from it up (the
// panel opens on hover). Either one, after 200 ms, pushes a dummy history entry `{isDummy:true, what:"EMOJI_PANEL"}` and
// dispatches input/changeKeyboard("Emoji"); the panel is Picker.tsx `div[data-testid="picker-panel"]` (hidden + inert
// when closed). Closing is popping that entry (MainRoutes' popstate handler: case "EMOJI_PANEL" → closeEmojiPanel), or
// the panel's own onMouseLeave (300 ms later). Esc is not Bale's: handleEscShortcut has no emoji branch.
// Bale's emoji-mart wrapper (chunk 970 module 38402) draws nothing until `/emoji/emoji-data.json` has been fetched, so
// the first open of a page can take a few seconds.
// 'balepatch:emoji' {cmd: 'open'|'open2'|'click'|'close'|'status'} → 'balepatch:emoji-state' (JSON).
(function () {
  'use strict';
  const KEY = Symbol.for('balepatch.emojiMain');
  if (window[KEY]) return;
  const st = { opens: 0, openBy: '', closes: 0, closeBy: '', noButton: 0, errors: 0, lastError: '' };
  window[KEY] = { st };
  const propsOf = (el) => {
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactProps$'));
    return k ? el[k] : null;
  };
  const fake = (el) => ({ currentTarget: el, target: el, preventDefault() {}, stopPropagation() {}, nativeEvent: {} });
  function button() {
    const all = [...document.querySelectorAll('[aria-label="emoji-icon"]')];
    return all.find((b) => b.getClientRects().length && !b.closest('[role="dialog"]')) || all[0] || null;
  }
  // A second way in, used when the first left no panel after a while: the events React builds onMouseEnter and onClick
  // from (mouseover with a relatedTarget outside the button, then a click), dispatched on the button itself.
  function openByEvents() {
    const b = button();
    if (!b) { st.noButton += 1; return 'no-button'; }
    const r = b.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window };
    b.dispatchEvent(new MouseEvent('mouseout', Object.assign({}, at, { relatedTarget: b })));
    b.dispatchEvent(new MouseEvent('mouseover', Object.assign({}, at, { relatedTarget: document.body })));
    st.opens += 1; st.openBy = 'events';
    return 'ok';
  }
  function open() {
    const b = button();
    if (!b) { st.noButton += 1; return 'no-button'; }
    // The handlers may sit on the button or on an element just inside or around it.
    const cands = [b, ...b.querySelectorAll('*'), b.parentElement].filter(Boolean);
    for (const el of cands) {
      const p = propsOf(el);
      if (!p) continue;
      if (typeof p.onMouseEnter === 'function') { p.onMouseEnter(fake(el)); st.opens += 1; st.openBy = 'mouseenter'; return 'ok'; }
      if (typeof p.onClick === 'function') { p.onClick(fake(el)); st.opens += 1; st.openBy = 'click'; return 'ok'; }
    }
    b.click();
    st.opens += 1; st.openBy = 'dom-click';
    return 'ok';
  }
  function close() {
    if (history.state && history.state.what === 'EMOJI_PANEL') { history.back(); st.closes += 1; st.closeBy = 'back'; return 'ok'; }
    const panel = document.querySelector('[data-testid="picker-panel"]');
    const p = propsOf(panel);
    if (p && typeof p.onMouseLeave === 'function') { p.onMouseLeave(fake(panel)); st.closes += 1; st.closeBy = 'mouseleave'; return 'ok'; }
    st.closeBy = 'none';
    return 'none';
  }
  document.addEventListener('balepatch:emoji', (ev) => {
    let d = ev.detail || {};
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = {}; } }
    let res = '';
    try {
      if (d.cmd === 'open') res = open();
      else if (d.cmd === 'open2') res = openByEvents();
      else if (d.cmd === 'click') { const b = button(); if (b) { b.click(); st.opens += 1; st.openBy = 'dom-click'; res = 'ok'; } else res = 'no-button'; }
      else if (d.cmd === 'close') res = close();
    } catch (e) { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 100); res = 'error'; }
    const b = button();
    const bp = propsOf(b);
    document.dispatchEvent(new CustomEvent('balepatch:emoji-state', { detail: JSON.stringify({ res, st, dummy: !!(history.state && history.state.what === 'EMOJI_PANEL'), button: !!b, hover: !!(bp && bp.onMouseEnter), click: !!(bp && bp.onClick), props: !!bp }) }));
  });
})();
