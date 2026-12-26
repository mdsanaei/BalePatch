// Feature: fast selection of many messages (the stronger highlight itself is pure CSS, in messages.css).
//  - Press on a message and drag up or down: every message the pointer passes gets the same state the first one
//    gets (all selected, or all unselected). Near the top or bottom edge the list scrolls. In select mode this
//    starts anywhere on a message; outside it, as in Telegram, anywhere but on the bubble itself (the empty side of
//    the row, the avatar, the gap between two messages; on the bubble, dragging still selects text to copy or drags
//    a file out), and the drag turns select mode on.
//  - Shift+click on a message selects the whole range from the last selected one. Bale already does this when
//    Shift+clicking the round tick; this makes it work on the message itself too.
// What Bale's public code shows: a message is div.message-item with a direct child div[role="checkbox"] (filled
// with an icon only when selected); clicking the tick toggles it and passes shiftKey on to Bale, which then
// selects a range ("Select/SelectRangeMessage"). Select mode shows data-sentry-component="SelectedModeBarFC".
// Bale allows at most 50 selected messages and says so itself.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.messagesReady) return;
  BP.messagesReady = true;

  const MSG = '.message-item';
  const MAX = 50;
  const DRAG_START_PX = 6;
  const EDGE_PX = 56;

  const tick = (item) => item && item.querySelector(':scope > [role="checkbox"]');
  const isChecked = (item) => { const t = tick(item); return !!(t && t.childElementCount); };
  const inSelectMode = () => !!document.querySelector('[data-sentry-component="SelectedModeBarFC"], [data-sentry-component="SelectedModeBar"]');
  function selectedCount() {
    // Bale's count element may not be on screen (in its code it belongs to the forward dialog), so also count the
    // filled ticks that are rendered and take the larger.
    const ticked = document.querySelectorAll(MSG + ' > [role="checkbox"] > *').length;
    const n = document.querySelector('[data-sentry-component="SelectedMessageCount"]');
    const digits = n && n.textContent.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+/);
    return Math.max(ticked, digits ? Number(digits[0]) : 0);
  }
  function scrollerOf(node) {
    for (let n = node && node.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 4) return n;
    }
    return null;
  }

  // The bubble of a message row. In Bale .message-block is the whole row (Chat chunk: a flex of the avatar
  // div[data-message-avatar], the bubble, MessageSideOptions, the hover actions), so before 0.6.0.2 a drag outside
  // select mode could start only on the tick (owner, 2026-12-19). When the row is clearly wider than its children,
  // the bubble is its largest child other than the avatar (as notes.js partsOf); otherwise the block itself.
  function bubbleOf(item) {
    const block = item.querySelector('.message-block');
    if (!block) return null;
    const br = block.getBoundingClientRect();
    let best = null, area = 0, l = Infinity, r = -Infinity;
    for (const c of block.children) {
      if (c.closest('.bp-ui')) continue;
      const g = c.getBoundingClientRect();
      if (g.width <= 0 || g.height <= 0) continue;
      l = Math.min(l, g.left); r = Math.max(r, g.right);
      if (!c.hasAttribute('data-message-avatar') && g.width * g.height > area) { area = g.width * g.height; best = c; }
    }
    return !best || br.width - (r - l) <= 40 ? block : best;
  }
  // A press on a gap of the message list (no message under it): the message at that height, if one is within 14px.
  function itemNear(target, y) {
    if (!target.querySelector || target.closest('.bp-ui') || !target.querySelector(MSG)) return null;
    let best = null, dist = 15;
    target.querySelectorAll(MSG).forEach((m) => {
      const r = m.getBoundingClientRect();
      if (!r.height) return;
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < dist) { dist = d; best = m; }
    });
    return best;
  }
  const stats = { presses: 0, byRow: 0, byGap: 0, onBubble: 0, drags: 0 };

  let drag = null; // { origin, target, startX, startY, x, y, active, done:Set, last, scroller, timer, capped }

  function setState(item) {
    if (!drag || !item || drag.done.has(item)) return;
    if (item !== drag.origin && !drag.wasSelecting && !inSelectMode()) return; // not yet: try again on the next move
    drag.done.add(item);
    if (isChecked(item) === drag.target) return;
    if (drag.target && !drag.capped) {
      const n = selectedCount();
      if (n >= MAX) {
        drag.capped = true;
        BP.toast(`بله بیشتر از ${BP.faDigits(MAX)} پیام را با هم انتخاب نمی‌کند`);
        return;
      }
    }
    if (drag.capped && drag.target) return;
    const t = tick(item);
    if (t) t.click();
  }

  // Everything between the last message handled and the one under the pointer, so a fast drag skips nothing.
  function paintTo(item) {
    if (!item) return;
    const all = Array.from(document.querySelectorAll(MSG));
    const a = all.indexOf(drag.last || drag.origin), b = all.indexOf(item);
    if (a < 0 || b < 0) { setState(item); drag.last = item; return; }
    const [from, to] = a <= b ? [a, b] : [b, a];
    for (let i = from; i <= to; i++) setState(all[i]);
    drag.last = item;
  }

  function itemAtPointer() {
    const el = document.elementFromPoint(drag.x, drag.y);
    const hit = el && el.closest ? el.closest(MSG) : null;
    if (hit || !drag.scroller) return hit;
    // Pointer on a gap or past the list's edge (dragging to make it scroll): take the nearest visible message.
    const box = drag.scroller.getBoundingClientRect();
    let best = null, dist = Infinity;
    drag.scroller.querySelectorAll(MSG).forEach((m) => {
      const r = m.getBoundingClientRect();
      if (r.bottom < box.top || r.top > box.bottom || !r.height) return;
      const d = drag.y < r.top ? r.top - drag.y : drag.y > r.bottom ? drag.y - r.bottom : 0;
      if (d < dist) { dist = d; best = m; }
    });
    return best;
  }

  // Runs on every pointer move and every 30 ms while a drag is on, so the range follows the pointer even when the
  // last move came before Bale had turned select mode on (its click is asynchronous: before 0.6.0.6 a quick drag
  // from unselected messages ticked only the origin, because nothing repainted the range afterwards).
  function follow() {
    if (!drag || !drag.active) return;
    if (!drag.wasSelecting && !inSelectMode()) return; // wait for Bale; the interval calls this again
    if (drag.scroller) {
      const r = drag.scroller.getBoundingClientRect();
      let dy = 0;
      if (drag.y < r.top + EDGE_PX) dy = -Math.ceil((r.top + EDGE_PX - drag.y) / 4);
      else if (drag.y > r.bottom - EDGE_PX) dy = Math.ceil((drag.y - (r.bottom - EDGE_PX)) / 4);
      if (dy) drag.scroller.scrollTop += dy;
    }
    paintTo(itemAtPointer());
  }

  function endDrag() {
    if (!drag) return;
    clearInterval(drag.timer);
    document.documentElement.classList.remove('bp-dragselect');
    const wasActive = drag.active;
    drag = null;
    if (wasActive) {
      // The click that follows mouseup must not toggle the message under the pointer once more.
      const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400);
    }
  }

  // Pointer events, not mouse events: when a page cancels pointerdown, Chrome stops sending the mouse events.
  // In select mode a drag may start anywhere on a message. Outside it, a drag that starts anywhere but on the
  // bubble (where dragging selects text to copy) turns select mode on, the way a click on Bale's tick does.
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.target.closest) return;
    let item = e.target.closest(MSG), gap = false;
    if (!item && !e.shiftKey) { item = itemNear(e.target, e.clientY); gap = !!item; }
    if (!item || !tick(item)) return;
    const selecting = inSelectMode();
    if (selecting && e.shiftKey) { e.preventDefault(); return; } // no text selection on Shift+click; the click handler does the range
    if (e.shiftKey) return;
    if (e.target.closest('a, button, input, textarea, video, audio, [contenteditable="true"]')) return;
    if (!selecting && !gap) {
      const bubble = bubbleOf(item);
      if (bubble && bubble.contains(e.target)) { stats.onBubble++; return; }
    }
    stats.presses++; if (gap) stats.byGap++; else if (!selecting) stats.byRow++;
    drag = {
      origin: item, target: !isChecked(item), startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      active: false, done: new Set(), last: null, scroller: null, timer: null, capped: false, wasSelecting: selecting,
    };
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerType !== 'mouse') return;
    if (!(e.buttons & 1)) { endDrag(); return; }
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.active) {
      if (Math.abs(e.clientY - drag.startY) < DRAG_START_PX && Math.abs(e.clientX - drag.startX) < DRAG_START_PX) return;
      drag.active = true;
      stats.drags++;
      document.documentElement.classList.add('bp-dragselect');
      const sel = window.getSelection && window.getSelection();
      if (sel) sel.removeAllRanges();
      drag.scroller = scrollerOf(drag.origin);
      drag.timer = setInterval(follow, 30);
      setState(drag.origin); // its own click will be swallowed, so set it here (this also turns select mode on)
      drag.last = drag.origin;
    }
    follow();
  }, true);

  const stopNative = (e) => { if (drag) e.preventDefault(); }; // no native drag-and-drop or text selection mid-drag
  window.addEventListener('dragstart', stopNative, true);
  window.addEventListener('selectstart', (e) => { if (drag && drag.active) e.preventDefault(); }, true);
  window.addEventListener('pointerup', () => endDrag(), true);
  window.addEventListener('pointercancel', () => endDrag(), true);
  window.addEventListener('blur', () => endDrag());

  // Shift+click on the message body → the same as Shift+click on its tick, which Bale turns into a range.
  window.addEventListener('click', (e) => {
    if (!e.shiftKey || e.button !== 0) return;
    const item = e.target.closest && e.target.closest(MSG);
    const t = tick(item);
    if (!item || !t || t.contains(e.target) || !inSelectMode()) return;
    e.stopPropagation();
    e.preventDefault();
    t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true, view: window }));
  }, true);

  BP.messages = { isChecked, inSelectMode, bubbleOf, stats: () => Object.assign({}, stats) };
})();
