// Feature: pin the open chat to the top of Bale's «all» list from inside it (owner, 2026-11-16: «الان فقط از صفحه
// فهرست میشه یک گفتگو رو پین کرد»). A button in the chat's header, filled while the chat is pinned; a click pins or
// unpins it the way Bale's own chat-row menu does (chat-main.js, MAIN world). Pins live on Bale's server, so the
// server's limit applies and Bale says so itself when it refuses.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.chatPinReady) return;
  BP.chatPinReady = true;

  BP.chatOps = function (cmd, extra) {
    let res = null;
    const on = (e) => { try { res = JSON.parse(e.detail || '{}'); } catch (_) { res = {}; } };
    document.addEventListener('balepatch:chatops-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:chatops', { detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:chatops-state', on);
    return res || { ok: false, reason: 'no-answer' };
  };

  const ICON = '<path d="M14.6 3.6l5.8 5.8-2.3.6-3.3 3.3.4 4.1-1.6 1.6-3.6-3.6-4.6 4.6-1-1 4.6-4.6-3.6-3.6 1.6-1.6 4.1.4 3.3-3.3z"/>';
  const stats = { clicks: 0, failed: 0, lastReason: '—' };

  function toggle() {
    stats.clicks++;
    const s = BP.chatOps('pinstate');
    if (!s.ok) { stats.failed++; stats.lastReason = s.reason; BP.toast('وضعیت سنجاق این گفت‌وگو خوانده نشد (' + s.reason + ')'); return; }
    const want = !s.pinned;
    const r = BP.chatOps('pin', { pin: want });
    if (!r.ok) { stats.failed++; stats.lastReason = r.reason; BP.toast((want ? 'سنجاق نشد' : 'از سنجاق برداشته نشد') + ' (' + r.reason + ')'); return; }
    // Bale's server answers in a moment; the header is redrawn from the store then. When the server refuses (the pin
    // limit), Bale shows its own message and nothing changes here.
    let told = false;
    [400, 1200, 3000].forEach((ms) => setTimeout(() => {
      if (told || BP.chatOps('pinstate').pinned !== want) return;
      told = true;
      if (drawn !== want) BP.refreshHeader();
      BP.toast(want ? 'به بالای فهرست سنجاق شد' : 'از سنجاق برداشته شد');
    }, ms));
  }

  let drawn = null; // the pinned state the header button was last drawn with
  BP.headerButton({
    id: 'pin', order: 0,
    build() {
      const s = BP.chatOps('pinstate');
      const on = !!(s.ok && s.pinned);
      drawn = on;
      return BP.iconButton(ICON, on ? 'سنجاق‌شده در بالای فهرست — برای برداشتن بزنید' : 'سنجاق کردن این گفت‌وگو به بالای فهرست', toggle, on ? 'bp-on' : '');
    },
  });
  // Pinned elsewhere (Bale's own menu, another device): redraw only when the state really changed.
  BP.onDataChange(() => { const s = BP.chatOps('pinstate'); if (s.ok && drawn !== null && !!s.pinned !== drawn) BP.refreshHeader(); });

  BP.chatPin = { toggle, stats: () => ({ ...stats, ...BP.chatOps('status') }) };
})();
