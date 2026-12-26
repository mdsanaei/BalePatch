// Feature: «ناخوانده از اینجا» (unread from here), added to the menu Bale opens on a message (right-click).
// Bale's server keeps a read position per chat and has no call for moving it back to an earlier message; what it
// does have is "mark this chat as unread" (Bale's own «پیام خوانده‌نشده» in the chat-list menu). So choosing the item:
//   1. remembers, in this browser only, the date of the chosen message for this chat;
//   2. leaves the chat through Bale's own router, the way its Esc does, then marks the chat as unread the way
//      Bale's chat-list menu does;
//   3. the next time the chat is opened, jumps to that message and draws a «از اینجا خوانده نشده» line above it,
//      then forgets the bookmark (a hidden preview jumps too but keeps it).
// From Bale's public code: the message menu (see src/core/menu.js); each message is a
// div.message-item with a data-date attribute. Bale closes a chat by replacing /chat?uid=… with /chat.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.messageMenu || BP.unreadHereReady) return;
  BP.unreadHereReady = true;

  const MSG = '.message-item';
  const STORE_KEY = 'unreadHere.marks'; // { [chatKey]: { date, savedAt, peer: {type, id} | null, pendingUnread } }
  const MAX_MARKS = 100;
  const H = BP.recentChatsHistory;

  let marks = {};
  let lastState = {};

  BP.storage.get(STORE_KEY, {}).then((v) => { marks = v && typeof v === 'object' ? v : {}; });
  BP.storage.onChange(STORE_KEY, (v) => { marks = v && typeof v === 'object' ? v : {}; });
  const saveMarks = () => BP.storage.set(STORE_KEY, marks);

  document.addEventListener('balepatch:unread-state', (e) => {
    try { lastState = JSON.parse(e.detail || '{}'); } catch (_) { lastState = {}; }
  });
  // Answered synchronously by unread-main.js; dispatched on `target` so that side can find the message's props.
  function ask(target, detail) {
    lastState = {};
    target.dispatchEvent(new CustomEvent('balepatch:unread', { bubbles: true, detail: JSON.stringify(detail) }));
    return lastState;
  }

  function chatKey() {
    const ref = H && H.parseChatUrl(location.href);
    return ref ? H.keyOf(ref) : null;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v || Date.now() > end) return v;
      await sleep(150);
    }
  }
  // Only a message that is actually drawn counts (a placeholder with no size cannot be scrolled to).
  const findByDate = (date) => Array.from(document.querySelectorAll(`${MSG}[data-date="${CSS.escape(String(date))}"]`)).find((m) => m.getClientRects().length > 0) || null;

  // ---------- the menu item (shared menu helper in src/core/menu.js) ----------
  const ICON = '<path d="M20 12.5V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h8.5" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round" fill="none"/>'
    + '<path d="M4.5 7.5 12 13l3.2-2.3" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    + '<circle cx="19" cy="6" r="2.6" fill="var(--color-primary-p-50, #00b894)"/>';
  BP.messageMenu.add({ id: 'unread', title: 'ناخوانده از اینجا', icon: ICON, hidden: () => !!(BP.isPeeking && BP.isPeeking()), onPick: (el) => markFrom(el) });
  const stats = { clicks: 0, prepareFailed: 0, left: 0, leaveFailed: 0, leaveHow: '', committed: 0, commitFailed: 0, lastFail: '' };
  const closeMenu = () => BP.closeMenu();

  // Only what is actually on screen counts: Bale may keep a closed chat's elements around, hidden.
  const chatDrawn = () => Array.from(document.querySelectorAll('[aria-label="ChatAppBar"], .message-item')).some((n) => n.getClientRects().length > 0);

  // Leave the chat the way Bale's own Esc does: replace the address with the same path minus the chat
  // (`/chat?uid=…` → `/chat`; MainRoutes handleEscShortcut: navigate(`/${routeName}`, {replace: true})), through
  // Bale's router. 0.3.4 pushed '/' instead: Bale did not close the chat and its back and Esc stopped working.
  function leaveChat() {
    const how = BP.navigate(location.pathname || '/chat', { replace: true });
    stats.leaveHow = how;
    const started = Date.now();
    const check = () => {
      if (!chatKey() && !chatDrawn()) { stats.left += 1; commitPending(); return; }
      if (Date.now() - started < 2500) { setTimeout(check, 150); return; }
      stats.leaveFailed += 1;
      stats.lastFail = 'leave:' + how;
      BP.toast('بله گفت‌وگو را نبست؛ جای پیام نشانه گذاشته شد و با بستن گفت‌وگو خوانده‌نشده می‌شود');
    };
    setTimeout(check, 300);
  }

  function markFrom(msgEl) {
    stats.clicks += 1;
    const key = chatKey();
    const date = msgEl && msgEl.getAttribute('data-date');
    if (!key || !date) { stats.lastFail = !key ? 'no-chat-key' : 'no-date'; closeMenu(); BP.toast('جای این پیام پیدا نشد'); return; }
    const st = ask(msgEl, { cmd: 'prepare' });
    if (!st.ok) { stats.prepareFailed += 1; stats.lastFail = 'prepare:' + (st.reason || 'no-answer'); }
    marks[key] = { date, savedAt: Date.now(), peer: st.ok ? st.peer : null, pendingUnread: !!st.ok };
    const keys = Object.keys(marks).sort((a, b) => marks[b].savedAt - marks[a].savedAt);
    keys.slice(MAX_MARKS).forEach((k) => delete marks[k]);
    saveMarks();
    closeMenu();
    if (!st.ok) BP.toast('جای پیام نشانه گذاشته شد، ولی خوانده‌نشده کردن گفت‌وگو در این نسخهٔ بله ممکن نشد');
    leaveChat();
  }

  // Mark as unread every bookmarked chat still waiting for it, once that chat is no longer open (an open chat would
  // clear the mark straight away).
  function commitPending() {
    const here = chatKey();
    let changed = false;
    for (const [key, m] of Object.entries(marks)) {
      if (!m || !m.pendingUnread || key === here) continue;
      m.pendingUnread = false;
      changed = true;
      const done = ask(document, { cmd: 'commit', peer: m.peer });
      if (done.ok) stats.committed += 1;
      else { stats.commitFailed += 1; stats.lastFail = 'commit:' + (done.reason || 'no-answer'); }
      BP.toast(done.ok
        ? 'گفت‌وگو خوانده‌نشده شد؛ دفعهٔ بعد از همان پیام ادامه می‌دهید'
        : 'جای پیام نشانه گذاشته شد، ولی خوانده‌نشده کردن گفت‌وگو ممکن نشد');
    }
    if (changed) saveMarks();
  }

  // ---------- coming back to a bookmarked chat ----------
  // Find the message with this date in the open chat `key`, asking Bale to load that part of the history if needed,
  // and scroll it to the middle. Resolves to the element, or null if it did not show (or the chat changed).
  let resuming = null;
  // Centre a message in its own scrolling list only. scrollIntoView would also scroll every ancestor, including Bale's
  // overflow:hidden app frame, which then stays shifted up and leaves an empty band under the composer.
  function scrollerOf(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  function centre(el) {
    const sc = scrollerOf(el);
    if (!sc) return;
    const r = el.getBoundingClientRect(), b = sc.getBoundingClientRect();
    sc.scrollTop += (r.top + r.height / 2) - (b.top + b.height / 2);
  }
  async function showDate(key, date) {
    const token = {};
    resuming = token;
    const live = () => resuming === token && chatKey() === key;
    if (!(await waitFor(() => document.querySelector(MSG), 8000)) || !live()) return null;
    await sleep(1200); // let Bale finish its own first scroll
    if (!live()) return null;
    let el = findByDate(date);
    if (!el) {
      // The message itself, looked up by Bale's client and shown with History/GotoMessage (chat-main.js 'goto' with
      // exact); GoToDate alone may load another part of the history (see there). Old way when chat-main is missing.
      const how = await gotoExact(date);
      jumpStats['how_' + how] = (jumpStats['how_' + how] || 0) + 1;
      jumpStats.lastHow = how;
      if (how === 'old') { const any = document.querySelector(MSG); if (any) ask(any, { cmd: 'goto', date }); }
      el = await waitFor(() => findByDate(date), 12000);
      if (!live()) return null;
    }
    if (!el) return null;
    centre(el);
    setTimeout(() => { // Bale may still move the list once more while it loads
      if (!live() || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) centre(el);
    }, 900);
    return el;
  }
  // 'message' (found and asked for), 'date' (Bale's date jump instead), 'old' (no chat-main: the old way), or a reason.
  function gotoExact(date) {
    if (!BP.chatOps) return Promise.resolve('old');
    return new Promise((resolve) => {
      const req = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      let timer = 0;
      const finish = (how) => { document.removeEventListener('balepatch:chatops-goto', on); clearTimeout(timer); resolve(how); };
      const on = (e) => {
        let d; try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
        if (d.req === req) finish(d.ok ? d.how : 'fail-' + (d.reason || '?'));
      };
      document.addEventListener('balepatch:chatops-goto', on);
      const r = BP.chatOps('goto', { date, exact: true, req });
      if (!r.ok) { finish(r.reason === 'no-answer' ? 'old' : 'fail-' + r.reason); return; }
      timer = setTimeout(() => finish('timeout'), 10000);
    });
  }
  async function resume(key) {
    const mark = marks[key];
    if (!mark) return;
    const el = await showDate(key, mark.date);
    if (chatKey() !== key) return;
    const peeking = BP.isPeeking && BP.isPeeking();
    if (!el) {
      BP.toast('پیامی که نشانه گذاشته بودید پیدا نشد');
      if (!peeking) { delete marks[key]; saveMarks(); }
      return;
    }
    el.setAttribute('data-bp-unread-from', '');
    if (!peeking) { delete marks[key]; saveMarks(); }
  }
  // Open a chat (if it is not open) and show one message in it, briefly highlighted. Used by reminders.
  // Robust for a page that has only just loaded (a notification clicked while Bale was closed or asleep): waits for Bale
  // to draw its chat list, then opens the chat and checks that it is really drawn, up to three tries. When the address
  // already names the chat but Bale shows the list (it ignored the address while starting), it goes to /chat and back.
  const jumpStats = { jumps: 0, tries: 0, opened: 0, failed: 0, lastHow: '—' };
  const chatShown = () => !!Array.from(document.querySelectorAll('[aria-label="ChatAppBar"]')).find((n) => n.getClientRects().length > 0);
  BP.jumpToMessage = async function (key, date) {
    jumpStats.jumps += 1;
    await waitFor(() => document.querySelector('[aria-label="dialog-item"], [aria-label="ChatAppBar"]'), 60000);
    const url = H.chatPath(H.keyToRef(key));
    for (let i = 0; i < 3 && !(chatKey() === key && chatShown()); i++) {
      jumpStats.tries += 1;
      if (chatKey() === key) { BP.navigate('/chat', { replace: true }); await sleep(400); }
      if (BP.recentChats && i === 0) BP.recentChats.openKey(key, 'explicit');
      else BP.navigate(url);
      await waitFor(() => chatKey() === key && chatShown(), 4000);
    }
    if (!(chatKey() === key && chatShown())) { jumpStats.failed += 1; BP.toast('بله آن گفت‌وگو را باز نکرد؛ از فهرست بازش کنید'); return false; }
    jumpStats.opened += 1;
    if (!date) return true;
    const el = await showDate(key, date);
    if (!el) { if (chatKey() === key) BP.toast('آن پیام در این گفت‌وگو پیدا نشد'); return false; }
    el.setAttribute('data-bp-flash', '');
    setTimeout(() => el.removeAttribute('data-bp-flash'), 2600);
    return true;
  };
  BP.onUrlChange(() => {
    resuming = null;
    const k = chatKey();
    if (k && marks[k] && !marks[k].pendingUnread) resume(k);
    // A mark still waiting (Bale did not close the chat at once): apply it as soon as that chat is left.
    if (Object.entries(marks).some(([key, m]) => m && m.pendingUnread && key !== k)) setTimeout(() => { if (!chatDrawn() || chatKey() !== null) commitPending(); }, 600);
  });
  BP.storage.get(STORE_KEY, {}).then(async () => {
    const k = chatKey();
    if (k && marks[k]) resume(k);
    // A mark left waiting by an earlier page (closed before the chat was): apply it once the chat list is drawn.
    if (Object.values(marks).some((m) => m && m.pendingUnread)) {
      await waitFor(() => document.querySelector('[aria-label="dialog-item"]'), 15000);
      await sleep(800);
      commitPending();
    }
  });

  BP.unreadHere = { marks: () => marks, markFrom, stats: () => ({ ...BP.messageMenu.stats(), ...stats, ...jumpStats, marks: Object.keys(marks).length }) };
  // For tools/check-anchors.js (which runs in the page, not here): counts only.
  document.addEventListener('balepatch:unread-diag', () => {
    document.dispatchEvent(new CustomEvent('balepatch:unread-diag-result', { detail: JSON.stringify(BP.unreadHere.stats()) }));
  });
})();
