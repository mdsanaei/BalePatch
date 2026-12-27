// Feature: Page Up / Page Down while the caret is in the message box scroll the chat, as in Telegram (reported
// 2026-12-26: the whole page jumped up, the message box ending near the top of the window over an empty background).
// Cause: in an editable box Chrome moves the caret by a page and then scrolls every ancestor to show it, those with
// overflow:hidden too. Bale's frame has hidden room below it (the closed emoji panel waits there under 992px), so the
// frame itself moved, and nothing in the page could move it back. Two parts:
// 1. the two keys, without modifiers, in the message box scroll the message list and are cancelled. A long draft that
//    can itself still scroll that way keeps them;
// 2. whatever else scrolls a hidden frame around the chat (Shift+Page, focus, scrollIntoView) is put back at once.
// Loaded after the other key features, so a key one of them took (defaultPrevented) is left alone.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.pageKeys) return;

  const BOX = '#editable-message-text, #main-message-input';
  const CHAT = '#chat_footer, .message-item';
  const stats = { keys: 0, noList: 0, native: 0, restored: 0, lastShift: 0 };
  const visible = (n) => n.getClientRects().length > 0;

  function list() {
    const m = Array.from(document.querySelectorAll('.message-item')).find((n) => visible(n) && !n.closest('.bp-ui'));
    for (let n = m && m.parentElement; n && n !== document.body; n = n.parentElement) {
      if (/^(auto|scroll)$/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const a = document.activeElement;
    const box = a && a.closest && a.closest(BOX);
    if (!box) return;
    const down = e.key === 'PageDown';
    const room = down ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop;
    if (room > 2 && /^(auto|scroll)$/.test(getComputedStyle(box).overflowY)) { stats.native += 1; return; }
    e.preventDefault();
    const sc = list();
    if (!sc) { stats.noList += 1; return; }
    stats.keys += 1;
    // A held key repeats faster than a smooth scroll ends, so it moves without the animation.
    sc.scrollBy({ top: (down ? 1 : -1) * Math.round(sc.clientHeight * 0.875), behavior: e.repeat ? 'auto' : 'smooth' });
  }, true);

  const hidden = (n) => /^(hidden|clip)$/.test(getComputedStyle(n).overflowY);
  document.addEventListener('scroll', (e) => {
    const root = document.scrollingElement;
    const n = e.target === document ? root : e.target;
    if (!n || n.nodeType !== 1 || !n.scrollTop) return;
    // The window scrolls by the html element's overflow, or the body's when html has none of its own.
    if (n === root ? !(hidden(root) || (document.body && hidden(document.body))) : !hidden(n)) return;
    if (n.closest('.bp-ui') || n.matches(BOX) || !n.querySelector(CHAT)) return;
    stats.restored += 1;
    stats.lastShift = Math.round(n.scrollTop);
    n.scrollTop = 0;
  }, true);

  BP.pageKeys = { stats: () => ({ ...stats }) };
})();
