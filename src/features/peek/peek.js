// Feature: hidden preview. Press and hold a chat in Bale's chat list for half a second: the chat opens in Bale's own
// view, scrollable, while its "seen" receipts are held back, and a bar on top says so. Esc or «بستن» goes back to
// where you were. The read-receipt blocking itself lives in peek-main.js (page world); this file is the gesture,
// the bar and the way back. If blocking cannot be confirmed, the chat is NOT opened.
// From Bale's public code: each chat-list row is rendered with aria-label="dialog-item".
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.peekReady) return;
  BP.peekReady = true;

  const ITEM = '[aria-label="dialog-item"]';
  const HOLD_MS = 450;
  const MOVE_PX = 8;

  let hold = null; // { item, x, y, timer }
  let peek = null; // { returnUrl, peekUrl, bar }
  let lastState = {};

  BP.isPeeking = () => !!peek;

  document.addEventListener('balepatch:peek-state', (e) => {
    try { lastState = JSON.parse(e.detail || '{}'); } catch (_) { lastState = {}; }
    if (peek && peek.counter) peek.counter.textContent = lastState.blocked ? `${BP.faDigits(lastState.blocked)} اعلام «دیده‌شده» نگه داشته شد` : '';
  });
  const send = (cmd) => document.dispatchEvent(new CustomEvent('balepatch:peek', { detail: JSON.stringify({ cmd }) }));

  function rowOf(target) {
    const row = target && target.closest ? target.closest(ITEM) : null;
    if (!row) return null;
    const h = row.getBoundingClientRect().height;
    return h > 0 && h < 160 ? row : null; // the label could also sit on the whole list; only a single row counts
  }

  function cancelHold() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  }

  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.pointerType === 'touch') return;
    const row = rowOf(e.target);
    if (!row) return;
    cancelHold();
    hold = { item: row, x: e.clientX, y: e.clientY, timer: setTimeout(() => start(row), HOLD_MS) };
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (hold && (Math.abs(e.clientX - hold.x) > MOVE_PX || Math.abs(e.clientY - hold.y) > MOVE_PX)) cancelHold();
  }, true);
  ['pointerup', 'pointercancel', 'wheel', 'blur'].forEach((t) => window.addEventListener(t, cancelHold, true));

  function swallowNextClick(row) {
    const swallow = (e) => {
      if (row.contains(e.target)) { e.stopPropagation(); e.preventDefault(); }
      window.removeEventListener('click', swallow, true);
    };
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true), 3000);
  }

  function start(row) {
    hold = null;
    if (peek) stop(false);
    lastState = {};
    send('on'); // answered synchronously by peek-main.js
    if (!lastState.ready) {
      swallowNextClick(row); // releasing the button must not open the chat the normal way either
      BP.toast('پیش‌نمایش پنهان در این نسخهٔ بله ممکن نشد، پس گفت‌وگو باز نشد');
      return;
    }
    const returnUrl = location.href;
    peek = { returnUrl, peekUrl: null, bar: null, counter: null };
    showBar();
    row.click(); // Bale opens the chat as usual, while its read receipts are held back
    swallowNextClick(row); // the click that ends this press must not open the chat a second time
    setTimeout(() => { if (peek) peek.peekUrl = location.href; }, 400);
  }

  function showBar() {
    const counter = BP.el('span', { class: 'bp-peek-count' });
    const close = BP.el('button', { class: 'bp-peek-close', type: 'button', text: 'بستن (Esc)' });
    close.addEventListener('click', (e) => { e.stopPropagation(); stop(true); });
    const bar = BP.el('div', { id: 'bp-peek-bar', class: 'bp-peek-bar bp-ui', dir: 'rtl', role: 'status' }, [
      BP.el('span', { class: 'bp-peek-eye', text: '👁' }),
      BP.el('div', { class: 'bp-peek-text' }, [
        BP.el('strong', { text: 'پیش‌نمایش پنهان' }),
        BP.el('span', { text: 'پیام‌ها برای فرستنده «دیده‌شده» نمی‌شوند. چیزی نفرستید و واکنش نگذارید.' }),
        counter,
      ]),
      close,
    ]);
    ['mousedown', 'pointerdown', 'click', 'keydown'].forEach((t) => bar.addEventListener(t, (e) => e.stopPropagation()));
    document.body.append(bar);
    peek.bar = bar;
    peek.counter = counter;
    document.documentElement.classList.add('bp-peeking');
  }

  // goBack: return to where the preview started.
  function stop(goBack) {
    if (!peek) return;
    const p = peek;
    peek = null;
    if (p.bar) p.bar.remove();
    document.documentElement.classList.remove('bp-peeking');
    if (goBack && location.href !== p.returnUrl) {
      const here = location.href;
      history.back(); // Bale added one history entry when it opened the chat
      setTimeout(() => {
        if (location.href === here && here !== p.returnUrl) { // back did nothing: change the address ourselves
          const st = history.state;
          history.pushState({ usr: null, key: Math.random().toString(36).slice(2, 10), idx: st && typeof st.idx === 'number' ? st.idx + 1 : 0 }, '', p.returnUrl);
          window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
        }
        send('off');
      }, 350);
    } else {
      send('off');
    }
  }

  // Leaving the previewed chat by any other route (another chat, Alt+←, the switcher) ends the preview there.
  BP.onUrlChange((href) => {
    if (peek && peek.peekUrl && href !== peek.peekUrl) stop(false);
  });

  window.addEventListener('keydown', (e) => {
    if (peek && e.key === 'Escape') {
      // Let an open Bale menu or the switcher take Escape first.
      if (document.getElementById('bp-sw-backdrop')) return;
      e.preventDefault();
      e.stopPropagation();
      stop(true);
    }
  }, true);

  // Sending something from a preview would tell the other side you are there, so warn once when the box is focused.
  document.addEventListener('focusin', (e) => {
    if (peek && !peek.warned && e.target && e.target.closest && e.target.closest('#editable-message-text, #main-message-input')) {
      peek.warned = true;
      BP.toast('در پیش‌نمایش پنهان هستید؛ فرستادن پیام نشان می‌دهد گفت‌وگو را دیده‌اید');
    }
  }, true);
})();
