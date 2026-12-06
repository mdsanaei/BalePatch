// Feature: room under the «بازگردانی» toast (owner, 2026-12-06: the toast «پیام ویرایش شد · بازگردانی» lay over the text
// of the message under it). Bale's ToastContainer (Root.tsx, react-toastify, position bottom-center, z-index 12) floats
// over the foot of the message list, and the list's scroller (MessagesList.tsx > Scroller.tsx
// `div[data-sentry-component="RefScroller"]`, a plain scrollTop scroller that Bale moves only on its own scrollTo /
// scrollToBottom and when the first item changes) knows nothing of it. While a toast holding «بازگردانی» (ours through
// Bale's helper, Bale's own chat-delete undo, or undo.js's fallback `.bp-undo`) overlaps the scroller, the scroller gets
// `data-bp-lift` and `--bp-lift` = its own bottom padding + the overlap + 8px (undo.css), and its scrollTop grows by the same
// amount, so what lay under the toast moves above it; when the toast goes, the padding goes and the scrollTop is put
// back unless the reader scrolled meanwhile (at the list's end the browser clamps it anyway).
// The toast's top comes from layout (container rect + offsetTop), not from its rect, which react-toastify's scale
// animation changes. BP.toastLift.stats() for the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.toastLift) return;

  const GAP = 8;
  const UNDO_RE = /بازگردانی|undo/i;
  const st = { lifts: 0, drops: 0, restored: 0, kept: 0, maxLift: 0, noScroller: 0, nowLift: 0 };
  let cur = null; // {el, px, setTop}
  let timer = null;

  function shown(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  // The message list's scroller: Bale's RefScroller inside MessagesListFC, else the scrolling ancestor of a message.
  function scroller() {
    for (const el of document.querySelectorAll('[data-sentry-component="MessagesListFC"] [data-sentry-component="RefScroller"], [data-sentry-component="RefScroller"]')) {
      if (shown(el)) return el;
    }
    const msgs = document.querySelectorAll('.message-item');
    for (let el = msgs[msgs.length - 1] && msgs[msgs.length - 1].parentElement; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    }
    return null;
  }

  // Layout boxes {top, left, right} of the undo toasts now drawn.
  function toastBoxes() {
    const out = [];
    for (const t of document.querySelectorAll('.Toastify__toast')) {
      if (!UNDO_RE.test(t.textContent || '')) continue;
      const parent = t.offsetParent;
      const r = t.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const top = parent ? parent.getBoundingClientRect().top + t.offsetTop + (parent.clientTop || 0) : r.top;
      out.push({ top, left: r.left, right: r.right });
    }
    for (const t of document.querySelectorAll('.bp-undo')) {
      if (t.classList.contains('bp-undo-out')) continue;
      const r = t.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push({ top: r.top, left: r.left, right: r.right });
    }
    return out;
  }

  function drop() {
    if (!cur) return;
    const { el, px, setTop } = cur;
    cur = null;
    st.nowLift = 0;
    st.drops++;
    if (!el.isConnected) return;
    // Read before the padding goes: at the list's end its removal already clamps scrollTop.
    const before = el.scrollTop;
    const moved = Math.abs(before - setTop) > 2;
    el.removeAttribute('data-bp-lift');
    el.style.removeProperty('--bp-lift');
    if (!moved) { el.scrollTop = Math.max(0, before - px); st.restored++; } else st.kept++;
  }

  function check() {
    const boxes = toastBoxes();
    if (!boxes.length) { drop(); return; }
    const sc = scroller();
    if (!sc) { st.noScroller++; drop(); return; }
    if (cur && cur.el !== sc) drop();
    // The overlap is measured against the scroller's box without our own padding (padding does not move its box).
    const r = sc.getBoundingClientRect();
    let need = 0;
    for (const b of boxes) {
      if (b.right <= r.left || b.left >= r.right) continue;
      if (b.top >= r.bottom) continue;
      need = Math.max(need, Math.ceil(r.bottom - b.top + GAP));
    }
    need = Math.min(need, Math.max(0, Math.round(r.height / 2)));
    if (need <= 0) { drop(); return; }
    const had = cur ? cur.px : 0;
    if (Math.abs(need - had) < 4) return;
    // Bale's own bottom padding is kept under ours.
    const base = cur ? cur.base : (parseFloat(getComputedStyle(sc).paddingBottom) || 0);
    sc.setAttribute('data-bp-lift', '');
    sc.style.setProperty('--bp-lift', (base + need) + 'px');
    sc.scrollTop += need - had;
    cur = { el: sc, px: need, base, setTop: sc.scrollTop };
    st.lifts++;
    st.nowLift = need;
    st.maxLift = Math.max(st.maxLift, need);
  }

  // Toasts come and go without our help; while one may be up, look every 250 ms (DOM changes start the look).
  function schedule() {
    check();
    if (timer) return;
    timer = setInterval(() => {
      check();
      if (!cur && !toastBoxes().length) { clearInterval(timer); timer = null; }
    }, 250);
  }
  BP.onDomChange(() => {
    if (cur || document.querySelector('.Toastify__toast, .bp-undo')) schedule();
  });

  BP.toastLift = { stats: () => ({ ...st }), check };
})();
