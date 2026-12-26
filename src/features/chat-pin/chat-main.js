// Runs in the PAGE's own world (manifest "world": "MAIN"). Two things for the open chat, both done the way Bale's own
// UI does them, and only when the owner clicks or presses the key:
//  - pin / unpin it in the «all» list: Bale's chat-row menu (DialogMenu.new.tsx, chunk 3254, handlePin) dispatches
//    {type: 'Settings/ServerPinDialog', payload: {exPeer: {type: exPeerType, id, accessHash: '0'}, pin, folderId}}
//    (index bundle: createAction "Settings/ServerPinDialog" = settings.toggleServerPinDialog), with folderId 0 for the
//    «all» list; an epic in MainRoutes then calls core.dialogs.pinDialogs / unPinDialogs and Bale shows its own toast
//    when the server refuses (the pin limit). The pinned set is fullDialogs.pinnedDialogs.get(0), bare peer ids.
//  - the owner's own id, for «فضای شخصی» (Bale's saved messages, the chat with oneself): state.auth.auth.myId (index
//    bundle module 85094, `s => s.auth.auth.myId`).
//  - go to the chat's first message (owner, 2026-11-19): Bale's chat-header menu (⋮, chunk Chat, item «رفتن به اولین
//    پیام», key "first-message") dispatches History/GotoFirstMessage with no payload; an epic in MainRoutes takes the
//    open peer from the store, and when the history's start is already loaded sets the target to its first message,
//    else asks the server for the first messages (core.messaging.getFirstMessages), replaces the history with them
//    (loaded.start) and targets the first one. GotoLastMessage, Bale's own «last message» button, is the way back.
//  - the days of a month that have messages, for the date calendar (owner, 2026-12-01: Alt+G coloured only the two
//    months Bale had loaded): 'monthdays' {from, to, req} reads the chat's history for that span through Bale's own
//    client, webSdk.core.messaging.loadHistory(peer, date, LISTLOADMODE_FORWARD=1, limit) (module builder: api
//    LoadHistory, then handleLoadMessagesResponse, which prepares the messages and writes nothing to Bale's history or
//    store; the same call Bale's GoToDate epic makes, BACKWARD). One call returns up to `limit` messages from `date`
//    on; the next starts at the midnight after the last day seen, so a month costs at most one call per active day
//    (≤40). Only the days (local 'YYYY-MM-DD') leave this world, answered later by 'balepatch:chatops-days'.
// Talks through synchronous DOM events: 'balepatch:chatops' {cmd: pinstate|pin|me|first|last|days|goto|monthdays|status}
// → 'balepatch:chatops-state'.
// Answers carry ids and booleans only, never a name or a message.
(function () {
  'use strict';
  if (window.__balePatchChatMain) return;
  window.__balePatchChatMain = true;

  const GROUP = 2;
  const fiberOf = (el) => {
    for (let n = el; n && n !== document; n = n.parentNode) {
      const k = Object.keys(n).find((key) => key.startsWith('__reactFiber$'));
      if (k) return n[k];
    }
    return null;
  };
  function climb(fiber, pick, max) {
    for (let f = fiber, i = 0; f && i < (max || 400); f = f.return, i++) {
      const v = f.memoizedProps && pick(f.memoizedProps);
      if (v) return v;
    }
    return null;
  }
  const isStore = (s) => s && typeof s === 'object' && typeof s.dispatch === 'function' && typeof s.getState === 'function';
  const storeIn = (p) => (p && typeof p === 'object' ? (isStore(p.store) ? p.store : p.value && isStore(p.value.store) ? p.value.store : null) : null);
  let store = null;
  function fromRoot() {
    const el = document.getElementById('root');
    const key = el && Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
    if (!key) return null;
    const stack = [el[key]];
    let n = 0;
    while (stack.length && n < 20000) {
      const f = stack.pop();
      n++;
      if (!f) continue;
      const st = storeIn(f.memoizedProps);
      if (st) return st;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }
  function findStore() {
    if (store) return store;
    for (const el of [document.querySelector('.message-item'), document.querySelector('[aria-label="ChatAppBar"]'), document.querySelector('[aria-label="dialog-item"]')]) {
      const f = el && fiberOf(el);
      const st = f && climb(f, storeIn, 5000);
      if (st) return (store = st);
    }
    return (store = fromRoot());
  }
  const mapGet = (m, k) => (m && typeof m.get === 'function' ? m.get(k) ?? m.get(Number(k)) ?? m.get(String(k)) : m ? m[k] : undefined);

  // The open chat as Bale's address names it: /chat?uid=<n>, a group or channel being its peer id + 2^32.
  function addressPeer() {
    if (!/^\/(chat|archive|flow|contacts|lightweight_chat|ai)\/?$/.test(location.pathname)) return null; // the routes of history.js CHAT_ROUTE
    const raw = new URLSearchParams(location.search).get('uid');
    if (!raw || !/^\d+$/.test(raw)) return null;
    const uid = Number(raw);
    return uid >= 4294967296 ? { type: GROUP, id: uid - 4294967296, uid: raw } : { type: 1, id: uid, uid: raw };
  }
  // exPeerType (PRIVATE 1, GROUP 2, CHANNEL 3, BOT 4, …) comes with the message list's props ({peer, exPeerType}).
  function exPeerTypeOf(peer) {
    const starts = [document.querySelector('.message-item'), document.querySelector('[aria-label="message-item"]'), document.querySelector('[aria-label="ChatAppBar"]')];
    for (const el of starts) {
      const f = el && fiberOf(el);
      const t = f && climb(f, (p) => (p.peer && Number(p.peer.id) === peer.id && p.exPeerType != null ? p.exPeerType : null), 200);
      if (t != null) return Number(t);
    }
    return null;
  }
  const stats = { asks: 0, pins: 0, unpins: 0, noPeer: 0, noType: 0, noStore: 0, saved: 0, firsts: 0, lasts: 0, dayReads: 0, dateJumps: 0, byMessage: 0, byDate: 0, lookupMiss: 0, lookupErrors: 0, lastLookup: '', monthScans: 0, monthCalls: 0, monthDone: 0, monthErrors: 0, monthNoSdk: 0, lastMonthError: '' };
  function pinnedSet(state) {
    const pd = state.dialogsStore && state.dialogsStore.fullDialogs && state.dialogsStore.fullDialogs.pinnedDialogs;
    const set = pd ? (typeof pd.get === 'function' ? pd.get(0) || pd.get('0') : pd[0]) : null;
    return set && typeof set.has === 'function' ? set : null;
  }
  function pinState() {
    const peer = addressPeer();
    if (!peer) return { ok: false, reason: 'no-chat' };
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const set = pinnedSet(st.getState());
    return { ok: true, uid: peer.uid, pinned: !!(set && (set.has(peer.id) || set.has(String(peer.id)))), count: set ? set.size : 0 };
  }
  function pin(want) {
    const peer = addressPeer();
    if (!peer) { stats.noPeer++; return { ok: false, reason: 'no-chat' }; }
    const st = findStore();
    if (!st) { stats.noStore++; return { ok: false, reason: 'no-store' }; }
    const t = exPeerTypeOf(peer);
    if (t == null) { stats.noType++; return { ok: false, reason: 'no-type' }; }
    st.dispatch({ type: 'Settings/ServerPinDialog', payload: { exPeer: { type: t, id: peer.id, accessHash: '0' }, pin: !!want, folderId: 0 } });
    if (want) stats.pins++; else stats.unpins++;
    return { ok: true, uid: peer.uid, pin: !!want };
  }
  function me() {
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const a = st.getState().auth;
    const id = a && a.auth && a.auth.myId;
    if (id == null) return { ok: false, reason: 'no-id' };
    stats.saved++;
    return { ok: true, uid: String(id) };
  }

  // Bale's own History/GotoFirstMessage (or GotoLastMessage) for the open chat, as its header menu sends them.
  function goEdge(first) {
    const peer = addressPeer();
    if (!peer) { stats.noPeer++; return { ok: false, reason: 'no-chat' }; }
    const st = findStore();
    if (!st) { stats.noStore++; return { ok: false, reason: 'no-store' }; }
    const cur = st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs && st.getState().dialogsStore.fullDialogs.currentPeer;
    if (!cur || Number(cur.id) !== peer.id) return { ok: false, reason: 'not-current' };
    st.dispatch({ type: first ? 'History/GotoFirstMessage' : 'History/GotoLastMessage', payload: undefined });
    if (first) stats.firsts++; else stats.lasts++;
    return { ok: true, uid: peer.uid };
  }

  // For the date calendar (date-jump.js, 0.4.48). The loaded history of the open chat is
  // state.histories.histories.get(LP(peer)) (MainRoutes reducer; LP = the address uid) with `messages` in ascending
  // order, each `date` in ms, and `loaded: {start, end}`. Only the days (local 'YYYY-MM-DD') leave this world.
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  function days() {
    const peer = addressPeer();
    if (!peer) return { ok: false, reason: 'no-chat' };
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const hs = st.getState().histories;
    const h = hs && mapGet(hs.histories, peer.uid);
    const list = h && Array.isArray(h.messages) ? h.messages : [];
    const set = new Set();
    let first = 0;
    for (const m of list) {
      const t = Number(m && m.date);
      if (!t) continue;
      if (!first || t < first) first = t;
      set.add(dayKey(t));
    }
    stats.dayReads++;
    return { ok: true, uid: peer.uid, found: !!h, count: list.length, start: !!(h && h.loaded && h.loaded.start), first: first ? dayKey(first) : '', days: [...set] };
  }
  // Bale's own History/GoToDate, as MessagesList's handleGoToSelectedDate sends it (a click on the floating date label):
  // {peer, date} with date the local midnight of the day. The epic loads the history around it from the server
  // (loadHistory BACKWARD 40) and shows the first message at or after that moment.
  // Show a message, or the first message of a day, in the open chat. History/GoToDate alone is not exact: Bale's epic
  // (MainRoutes) calls loadHistory(peer, date, BACKWARD) and goes to the FIRST message of that answer (or its
  // nextMessageId), i.e. the oldest of the batch before the date, so the message wanted may be far from the place Bale
  // loads and is never drawn (owner, 2026-12-19: «رفتن به پیام» on an older note said the message was not found, and
  // found it after he had scrolled up to it himself). So the message is looked up first through Bale's own client,
  // loadHistory(peer, date − 1, FORWARD, 10) (no store write; the call the calendar uses), and History/GotoMessage is
  // dispatched with its rid, date and senderUid, as a click on a reply quote or a search hit does (Bale loads the history
  // around it and highlights it). exact: a message at exactly `date` (a note's or a task's message); otherwise the first
  // at or after it (a calendar day). Without the client, or when nothing is found, GoToDate as before. The answer comes
  // at once; the outcome as balepatch:chatops-goto {req, ok, how: message|date, reason}.
  function gotoDate(date, exact, req) {
    const peer = addressPeer();
    if (!peer) { stats.noPeer++; return { ok: false, reason: 'no-chat' }; }
    const st = findStore();
    if (!st) { stats.noStore++; return { ok: false, reason: 'no-store' }; }
    const cur = st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs && st.getState().dialogsStore.fullDialogs.currentPeer;
    if (!cur || Number(cur.id) !== peer.id) return { ok: false, reason: 'not-current' };
    const t = Number(date);
    if (!t) return { ok: false, reason: 'no-date' };
    const tell = (d) => document.dispatchEvent(new CustomEvent('balepatch:chatops-goto', { detail: JSON.stringify({ req, uid: peer.uid, ...d }) }));
    const byDate = (why) => {
      st.dispatch({ type: 'History/GoToDate', payload: { peer: cur, date: t, highlight: true } });
      stats.dateJumps++; stats.byDate++; stats.lastLookup = why;
      tell({ ok: true, how: 'date', reason: why });
    };
    const s = findSdk();
    const msg = s && s.core && s.core.messaging;
    if (!msg || typeof msg.loadHistory !== 'function') { byDate('no-sdk'); return { ok: true, uid: peer.uid, req }; }
    (async () => {
      let list;
      try { list = await settle(msg.loadHistory(cur, t - 1, FORWARD, 10), 8000); } catch (e) { stats.lookupErrors++; byDate('lookup-' + String((e && e.message) || e).slice(0, 40)); return; }
      const all = (Array.isArray(list) ? list : []).filter((m) => m && Number(m.date) >= t).sort((a, b) => Number(a.date) - Number(b.date));
      const m = exact ? all.find((x) => Number(x.date) === t) : all[0];
      if (!m || m.rid == null) { stats.lookupMiss++; byDate(all.length ? 'no-exact' : 'none-after'); return; }
      if (addressPeer() === null || addressPeer().uid !== peer.uid) { tell({ ok: false, reason: 'chat-changed' }); return; }
      st.dispatch({ type: 'History/GotoMessage', payload: { peer: cur, date: m.date, rid: m.rid, senderUid: m.senderUid, highlight: true }, meta: { '@@priority': 2 } });
      stats.dateJumps++; stats.byMessage++; stats.lastLookup = 'message';
      tell({ ok: true, how: 'message', date: Number(m.date) });
    })();
    return { ok: true, uid: peer.uid, req };
  }

  // Bale's client object: a React context value holding webSdk (as peek-main.js and undo-main.js find it).
  let sdk = null;
  function findSdk() {
    if (sdk) return sdk;
    const roots = [document.getElementById('root'), ...document.body.children];
    for (const el of roots) {
      if (!el) continue;
      const key = Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
      if (!key) continue;
      const stack = [el[key]];
      let n = 0;
      while (stack.length && n < 50000) {
        const f = stack.pop();
        n++;
        if (!f) continue;
        const v = f.memoizedProps && f.memoizedProps.value;
        if (v && typeof v === 'object' && v.webSdk && v.webSdk.core) return (sdk = v.webSdk);
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
    }
    return null;
  }
  // An Observable (or a promise) → a promise of its last value, given up after `ms`.
  const settle = (o, ms) => new Promise((res, rej) => {
    let last, sub = null, over = false;
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(timer); fn(v); };
    const timer = setTimeout(() => { try { if (sub && sub.unsubscribe) sub.unsubscribe(); } catch (_) { /* gone */ } end(rej, new Error('timeout')); }, ms);
    if (o && typeof o.subscribe === 'function') sub = o.subscribe({ next: (v) => { last = v; }, error: (e) => end(rej, e), complete: () => end(res, last) });
    else if (o && typeof o.then === 'function') o.then((v) => end(res, v), (e) => end(rej, e));
    else end(res, o);
  });
  const nextMidnight = (ms) => { const d = new Date(ms); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const FORWARD = 1;
  const MONTH_LIMIT = 100;
  const MAX_CALLS = 40;
  let monthJob = 0;
  function monthDays(from, to, req) {
    const peer = addressPeer();
    if (!peer) { stats.noPeer++; return { ok: false, reason: 'no-chat' }; }
    const st = findStore();
    if (!st) { stats.noStore++; return { ok: false, reason: 'no-store' }; }
    const cur = st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs && st.getState().dialogsStore.fullDialogs.currentPeer;
    if (!cur || Number(cur.id) !== peer.id) return { ok: false, reason: 'not-current' };
    const s = findSdk();
    const msg = s && s.core && s.core.messaging;
    if (!msg || typeof msg.loadHistory !== 'function') { stats.monthNoSdk++; return { ok: false, reason: 'no-sdk' }; }
    from = Number(from); to = Math.min(Number(to), Date.now() + 60000);
    if (!(from > 0) || !(to > from)) return { ok: false, reason: 'no-range' };
    const job = ++monthJob;
    stats.monthScans++;
    (async () => {
      const set = new Set();
      let t = from, calls = 0, err = '', complete = false;
      while (job === monthJob) {
        if (calls >= MAX_CALLS) { err = 'too-many-calls'; break; }
        calls++;
        let list;
        try { list = await settle(msg.loadHistory(cur, t, FORWARD, MONTH_LIMIT), 12000); } catch (e) { err = String((e && e.message) || e).slice(0, 80) || 'error'; break; }
        if (!Array.isArray(list) || !list.length) { complete = true; break; }
        let maxT = 0;
        for (const m of list) {
          const d = Number(m && m.date);
          if (!d) continue;
          if (d >= from && d < to) set.add(dayKey(d));
          if (d > maxT) maxT = d;
        }
        if (!maxT || maxT >= to) { complete = true; break; }
        const next = nextMidnight(maxT);
        if (next <= t) { err = 'no-progress'; break; }
        t = next;
        if (t >= to) { complete = true; break; }
      }
      stats.monthCalls += calls;
      if (complete) stats.monthDone++;
      if (err) { stats.monthErrors++; stats.lastMonthError = err; }
      document.dispatchEvent(new CustomEvent('balepatch:chatops-days', { detail: JSON.stringify({ req, uid: peer.uid, from, to, days: [...set], complete: complete && job === monthJob, stale: job !== monthJob, calls, error: err }) }));
    })();
    return { ok: true, uid: peer.uid, req };
  }

  const answer = (detail) => document.dispatchEvent(new CustomEvent('balepatch:chatops-state', { detail: JSON.stringify(detail) }));
  document.addEventListener('balepatch:chatops', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    try {
      stats.asks++;
      if (msg.cmd === 'pinstate') answer(pinState());
      else if (msg.cmd === 'pin') answer(pin(msg.pin));
      else if (msg.cmd === 'me') answer(me());
      else if (msg.cmd === 'first' || msg.cmd === 'last') answer(goEdge(msg.cmd === 'first'));
      else if (msg.cmd === 'days') answer(days());
      else if (msg.cmd === 'goto') answer(gotoDate(msg.date, !!msg.exact, msg.req));
      else if (msg.cmd === 'monthdays') answer(monthDays(msg.from, msg.to, msg.req));
      else if (msg.cmd === 'status') answer({ ok: true, ...stats, store: !!findStore() });
      else answer({ ok: false, reason: 'unknown-cmd' });
    } catch (err) {
      answer({ ok: false, reason: 'error-' + ((err && err.name) || 'x') });
    }
  });
})();
