// Feature: «فضای شخصی» (Bale's saved messages, the chat with oneself) one click or one key away (owner, 2026-11-16).
// A button in the rail's foot group and Alt+P; pressed again while that chat is open, it goes back to the chat before.
// The owner's id comes from Bale's store through chat-main.js (MAIN world); nothing is stored.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.savedReady) return;
  BP.savedReady = true;

  // Bale's own icon for «فضای شخصی» (bi-Bookmark, the one its message menu shows for «forward to saved messages»;
  // module 20304 in the build of 2026-12-09), so ours matches (owner, 2026-12-09).
  const ICON = '<path fill="var(--bi-color, currentColor)" fill-rule="evenodd" clip-rule="evenodd" d="M6.029 4.265c-.588.45-.982 1.172-.982 2.357v14.39c.001.04.01.08.028.117a.239.239 0 0 0 .308.088l5.926-3.246a1.491 1.491 0 0 1 1.418 0l.002.001 5.957 3.244a.33.33 0 0 0 .134.033.23.23 0 0 0 .224-.23V6.44c0-1.107-.397-1.782-.994-2.21-.638-.458-1.603-.702-2.833-.702H8.874c-1.267 0-2.222.26-2.845.738M4.416 21.487l-.664.348c-.13-.248-.2-.523-.205-.803V6.622c0-1.561.544-2.762 1.57-3.548.99-.758 2.323-1.047 3.757-1.047h6.343c1.388 0 2.711.269 3.707.983 1.037.743 1.62 1.899 1.62 3.429v14.58a1.73 1.73 0 0 1-1.73 1.73h-.012a1.829 1.829 0 0 1-.806-.201l-.016-.009-5.962-3.246-5.924 3.245-.014.008a1.738 1.738 0 0 1-2.318-.692z"/>'
    + '<path fill="var(--bi-color, currentColor)" fill-rule="evenodd" clip-rule="evenodd" d="M7.621 9.32a.75.75 0 0 1 .75-.75h7.295a.75.75 0 0 1 0 1.5H8.371a.75.75 0 0 1-.75-.75"/>';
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
