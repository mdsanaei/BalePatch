// Feature: go to the start of a chat in one step (owner, 2026-11-19: «مرتب باید بالا بریم و بعد بخش بالاتر مطالب لود
// میشه … نمیشه این رو اتوماتیک کرد که با یک دکمه به بالای گفتگو بریم؟»). Bale can already do it: its chat-header menu
// (⋮) has «رفتن به اولین پیام», which loads the chat's first messages from the server in one request and shows the first
// one. This puts that same action on Alt+PageUp (the header button of 0.4.28–0.4.30 is gone: the owner pointed out that
// Bale's ⋮ menu already has it) (Alt+PageDown goes back to the newest message,
// as Bale's own arrow button does), for private chats, groups, channels and bots alike. The action is dispatched in the
// MAIN world by chat-main.js ('first' / 'last'). In message mode (msg-keys.js) Home on the first drawn message, or
// Ctrl+Home, does the same and then marks the first message.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.chatStartReady) return;
  BP.chatStartReady = true;

  const stats = { clicks: 0, keys: 0, firsts: 0, lasts: 0, failed: 0, moved: 0, notMoved: 0, lastReason: '—' };
  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const msgs = () => Array.from(document.querySelectorAll('.message-item')).filter((m) => visible(m) && !m.closest('.bp-ui'));
  const firstDate = () => { const l = msgs(); return l.length ? Number(l[0].getAttribute('data-date')) || 0 : 0; };
  function scroller() {
    const m = msgs()[0];
    for (let n = m && m.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }

  // Resolves once the list shows an older first message or sits at its top (or after 4 s), so message mode can mark it.
  function go(first) {
    const ops = BP.chatOps;
    const r = ops ? ops(first ? 'first' : 'last') : { ok: false, reason: 'no-chatops' };
    if (!r.ok) {
      stats.failed += 1;
      stats.lastReason = r.reason;
      BP.toast(r.reason === 'no-chat' || r.reason === 'not-current' ? 'گفت‌وگویی باز نیست' : 'بله این دستور را نپذیرفت (' + r.reason + ')');
      return Promise.resolve(false);
    }
    if (!first) { stats.lasts += 1; return Promise.resolve(true); }
    stats.firsts += 1;
    const before = firstDate();
    const t0 = Date.now();
    return new Promise((resolve) => {
      const check = () => {
        const sc = scroller();
        const d = firstDate();
        if ((d && before && d < before) || (sc && sc.scrollTop < 40 && Date.now() - t0 > 300)) { stats.moved += 1; resolve(true); return; }
        if (Date.now() - t0 > 4000) { stats.notMoved += 1; resolve(false); return; }
        setTimeout(check, 150);
      };
      setTimeout(check, 150);
    });
  }

  // No header button since 0.4.31: Bale's own ⋮ menu has «رفتن به اولین پیام» (owner, 2026-11-21).

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    const up = BP.altKey(e, 'PageUp');
    if (!up && !BP.altKey(e, 'PageDown')) return;
    if (!BP.chatKey || !BP.chatKey()) return;
    const a = document.activeElement;
    if (a && a.closest && a.closest('.bp-ui[role="dialog"]')) return;
    e.preventDefault();
    e.stopPropagation();
    stats.keys += 1;
    go(up);
  }, true);

  BP.chatStart = { first: () => go(true), last: () => go(false), stats: () => ({ ...stats }) };
})();
