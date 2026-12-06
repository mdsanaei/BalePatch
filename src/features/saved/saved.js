// Feature: «فضای شخصی» (Bale's saved messages, the chat with oneself) one click or one key away (owner, 2026-11-16).
// A button in the rail's foot group and Alt+P; pressed again while that chat is open, it goes back to the chat before.
// The owner's id comes from Bale's store through chat-main.js (MAIN world); nothing is stored.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.savedReady) return;
  BP.savedReady = true;

  const ICON = '<path d="M7 3.8h10a1.2 1.2 0 0 1 1.2 1.2v15.2l-6.2-4-6.2 4V5A1.2 1.2 0 0 1 7 3.8z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>';
  const stats = { opens: 0, backs: 0, failed: 0, lastReason: '—' };
  let before = null; // the chat that was open when «فضای شخصی» was opened

  const curKey = () => (/^\/chat/.test(location.pathname) ? new URLSearchParams(location.search).get('uid') : null);
  function myUid() {
    const r = BP.chatOps ? BP.chatOps('me') : { ok: false, reason: 'no-module' };
    if (!r.ok) { stats.failed++; stats.lastReason = r.reason; BP.toast('شناسهٔ «فضای شخصی» پیدا نشد (' + r.reason + ')'); return null; }
    return r.uid;
  }
  function openKey(key) {
    if (BP.recentChats) BP.recentChats.openKey(key, 'explicit');
    else BP.navigate('/chat?uid=' + encodeURIComponent(key));
  }
  function go() {
    const me = myUid();
    if (!me) return;
    const cur = curKey();
    if (cur === me) {
      if (before && before !== me) { stats.backs++; openKey(before); before = null; }
      else BP.toast('«فضای شخصی» باز است');
      return;
    }
    before = cur;
    stats.opens++;
    openKey(me);
  }
  const isOpen = () => { const r = BP.chatOps ? BP.chatOps('me') : null; return !!(r && r.ok && r.uid === curKey()); };

  if (BP.railButton) BP.railButton({ id: 'saved', order: 93, group: 'chats', bottom: true, title: 'فضای شخصی', label: 'فضای شخصی', icon: ICON, keys: 'Alt+P', isOn: isOpen,
    tip: () => (isOpen() ? 'باز است. زدن دوباره به گفت‌وگوی پیشین برمی‌گردد.' : 'گفت‌وگوی شما با خودتان در بله را باز می‌کند.'),
    onClick: go });
  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyP')) { e.preventDefault(); e.stopPropagation(); go(); }
  }, true);
  BP.onUrlChange(() => { if (BP.markRail) setTimeout(BP.markRail, 50); });

  BP.saved = { go, stats: () => ({ ...stats }) };
})();
