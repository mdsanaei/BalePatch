// Runs in the PAGE's own world (manifest "world": "MAIN"). While an opened chat waits for the network, show the messages
// Bale already keeps in this browser instead of an empty page with a spinner.
//
// Bale (builds of 2026-12-20): the History/OpenHistory epic calls core.messaging.openHistory(peer, thread, forceRemote,
// date). That reads Bale's own message store (messaging.histories, IndexedDB) only when the chat has no unread message
// and the date wanted lies in a stored range; otherwise it asks the server, and with no connection the chat stays empty.
//
// So openHistory is wrapped. When no answer came after WAIT ms, the newest stored range is read through Bale's own reader
// (getHistoryMetadata, getInRangeMessages: this browser only, no request, nothing is written) and put in Bale's list with
// its own History/ReplaceHistory. Two things keep that from harming Bale's history:
//  - loaded {start: true, end: true}: Bale does not try to load more around the stand-in messages. Otherwise a queued
//    "load newer" could later be merged with the real answer and leave a silent gap between the two.
//  - just before Bale's answer reaches its epic, the stand-in is removed (History/ResetPeerHistory, then SetLoading), and
//    the answer is passed on a moment later. Bale's reducer merges an opening answer into the messages already there, so
//    without this the old ones would sit right above much newer ones. Bale then opens the chat exactly as always.
// A stand-in is also removed when the chat is left before the answer.
// Events: 'balepatch:cachedchat' {cmd: set|status, on} → 'balepatch:cachedchat-state' (counts and booleans only);
// 'balepatch:cachedchat-view' {shown, uid, count} when the stand-in appears or goes (cached.js draws the small line).
(function () {
  'use strict';
  if (window.__balePatchCachedMain) return;
  window.__balePatchCachedMain = true;

  const WAIT = 500;
  const HANDOVER = 30;
  const BACKWARD = 2;
  const MAX_MESSAGES = 60;
  const stats = { on: true, wrapped: false, wraps: 0, late: 0, opens: 0, fast: 0, waited: 0, shown: 0, messages: 0, empty: 0, noStore: 0, already: 0, moved: 0, replaced: 0, failed: 0, left: 0, errors: 0, lastError: '', lastWaitMs: 0 };
  let view = null; // the stand-in on show: {uid, peer, messages}
  const live = new Map(); // address uid → its newest openHistory call still running
  const fail = (e) => { stats.errors++; stats.lastError = String((e && e.message) || e).slice(0, 80); };

  const store = () => { const d = window[Symbol.for('balepatch.data')]; try { return (d && d.store && d.store()) || null; } catch (_) { return null; } };
  const mapGet = (m, k) => (m && typeof m.get === 'function' ? m.get(k) ?? m.get(Number(k)) ?? m.get(String(k)) : undefined);
  const uidOf = (peer) => String(Number(peer.id) + (Number(peer.type) === 2 ? 4294967296 : 0));
  // High priority: applied at once by Bale's action scheduler (see search-order-main.js).
  const send = (st, type, payload) => st.dispatch({ type, payload, meta: { '@@priority': 2 } });
  const entryOf = (st, uid) => { const h = st.getState().histories; return h && mapGet(h.histories, uid); };
  const isOpen = (st, uid) => {
    const s = st.getState().dialogsStore;
    const cur = s && s.fullDialogs && s.fullDialogs.currentPeer;
    return !!cur && uidOf(cur) === uid;
  };
  function tell() {
    document.dispatchEvent(new CustomEvent('balepatch:cachedchat-view', { detail: JSON.stringify({ shown: !!view, uid: view ? view.uid : '', count: view ? view.messages.length : 0 }) }));
  }

  // An Observable → a promise of its last value, given up after `ms`.
  const settle = (o, ms) => new Promise((res, rej) => {
    let last, over = false;
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(timer); fn(v); };
    const timer = setTimeout(() => end(rej, new Error('timeout')), ms);
    if (o && typeof o.subscribe === 'function') o.subscribe({ next: (v) => { last = v; }, error: (e) => end(rej, e), complete: () => end(res, last) });
    else Promise.resolve(o).then((v) => end(res, v), (e) => end(rej, e));
  });

  // The newest messages of the newest stored range, oldest first. One range only: between two ranges messages are missing.
  async function stored(messaging, peer) {
    const h = messaging.histories;
    if (!h || typeof h.getHistoryMetadata !== 'function' || typeof h.getInRangeMessages !== 'function') { stats.noStore++; return []; }
    const meta = await settle(h.getHistoryMetadata(peer), 3000);
    const range = ((meta && meta.ranges) || []).reduce((a, r) => (!a || r.end > a.end ? r : a), null);
    if (!range) return [];
    const byKey = new Map();
    let date = range.end;
    while (byKey.size < MAX_MESSAGES) {
      const part = await settle(h.getInRangeMessages(peer, date, range, BACKWARD), 3000);
      const before = byKey.size;
      for (const m of Array.isArray(part) ? part : []) if (m && m.rid != null) byKey.set(`${m.rid}-${m.date}`, m);
      const oldest = Math.min(...[...byKey.values()].map((m) => Number(m.date)));
      if (byKey.size === before || !(oldest > range.start)) break;
      date = oldest;
    }
    // A copy: the redux store freezes what it is given, and Bale's client may still hold these objects.
    return structuredClone([...byKey.values()].sort((a, b) => Number(a.date) - Number(b.date)));
  }

  async function standIn(messaging, peer, uid, alive) {
    const st = store();
    if (!st) { stats.noStore++; return; }
    if (view && view.uid === uid) return; // a second call for the same chat: already there
    const has = () => { const e = entryOf(st, uid); return !!(e && e.messages && e.messages.length && e.canShowMessages !== false); };
    if (has()) { stats.already++; return; }
    const messages = await stored(messaging, peer);
    if (!alive()) return;
    if (!messages.length) { stats.empty++; return; }
    if (!isOpen(st, uid)) { stats.moved++; return; }
    if (has()) { stats.already++; return; }
    send(st, 'History/ReplaceHistory', { peer, messages, loaded: { start: true, end: true } });
    view = { uid, peer, messages };
    stats.shown++; stats.messages = messages.length;
    tell();
  }
  // Take the stand-in away and leave the chat as Bale has it while opening: empty and loading.
  function drop(loading) {
    const v = view;
    view = null;
    const st = store();
    if (st) {
      send(st, 'History/ResetPeerHistory', { peer: v.peer });
      if (loading) send(st, 'History/SetLoading', { value: true, peer: v.peer });
    }
    tell();
  }

  function wrapOpen(messaging) {
    const orig = messaging.openHistory;
    const wrapped = function (peer, thread) {
      const out = orig.apply(this, arguments);
      try {
        if (!stats.on || thread !== undefined || !peer || peer.id == null || !out || typeof out.subscribe !== 'function') return out;
        const uid = uidOf(peer);
        const onSubscribe = (sub) => {
          const call = {};
          live.set(uid, call);
          const t0 = Date.now();
          let waiting = true, over = false;
          const timers = [];
          stats.opens++;
          timers.push(setTimeout(() => {
            if (!waiting || over) return;
            stats.waited++;
            standIn(messaging, peer, uid, () => waiting && !over && live.get(uid) === call).catch(fail);
          }, WAIT));
          // Once the stand-in was removed, the rest of the answer follows after a drawn frame, in order.
          let handed = false;
          const pass = (fn) => { if (handed) timers.push(setTimeout(fn, HANDOVER)); else fn(); };
          const inner = out.subscribe({
            next: (v) => {
              if (waiting) { waiting = false; stats.lastWaitMs = Date.now() - t0; if (stats.lastWaitMs < WAIT) stats.fast++; }
              try { if (view && view.uid === uid) { drop(true); handed = true; stats.replaced++; } } catch (e) { fail(e); }
              pass(() => sub.next(v));
            },
            error: (e) => {
              waiting = false;
              // Bale gives up: keep the stored messages, but let Bale load around them again (it goes on from the last
              // stored one, so nothing is skipped).
              try {
                if (view && view.uid === uid) {
                  const v = view; view = null; stats.failed++;
                  const st = store();
                  if (st) send(st, 'History/ReplaceHistory', { peer: v.peer, messages: v.messages, loaded: { start: false, end: false } });
                  tell();
                }
              } catch (err) { fail(err); }
              pass(() => sub.error(e));
            },
            complete: () => { waiting = false; pass(() => { over = true; sub.complete(); }); },
          });
          return () => {
            const answered = !waiting;
            over = true;
            timers.forEach(clearTimeout);
            if (inner && inner.unsubscribe) inner.unsubscribe();
            // Left before the answer: not from inside Bale's own dispatch, and not when the same chat was opened again.
            if (live.get(uid) === call) live.delete(uid);
            if (!answered) setTimeout(() => { try { if (view && view.uid === uid && !live.has(uid)) { stats.left++; drop(false); } } catch (e) { fail(e); } }, 0);
          };
        };
        const obs = new out.constructor(onSubscribe);
        // Only a plain Observable keeps the function it was given.
        return Object.getOwnPropertyNames(obs).some((k) => obs[k] === onSubscribe) ? obs : out;
      } catch (e) { fail(e); return out; }
    };
    wrapped.__bpCached = true;
    messaging.openHistory = wrapped;
    stats.wraps++;
  }

  // Bale's client object: a React context value holding webSdk (as chat-main.js finds it).
  let sdk = null;
  function findSdk() {
    if (sdk) return sdk;
    const el = document.getElementById('root');
    const key = el && Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
    if (!key) return null;
    const stack = [el[key]];
    for (let n = 0; stack.length && n < 50000; n++) {
      const f = stack.pop();
      if (!f) continue;
      const v = f.memoizedProps && f.memoizedProps.value;
      if (v && typeof v === 'object' && v.webSdk && v.webSdk.core) return (sdk = v.webSdk);
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }
  // Quick at first, so that a chat opened with the page itself is caught too; then only a look now and then.
  const started = Date.now();
  function look() {
    try {
      const s = findSdk();
      const m = s && s.core && s.core.messaging;
      if (m && typeof m.openHistory === 'function' && !m.openHistory.__bpCached) {
        wrapOpen(m);
        const st = store();
        const cur = st && st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs && st.getState().dialogsStore.fullDialogs.currentPeer;
        const e = cur && entryOf(st, uidOf(cur));
        if (e && e.isLoading && !(e.messages && e.messages.length)) stats.late++;
      }
      stats.wrapped = !!(m && m.openHistory && m.openHistory.__bpCached);
    } catch (e) { fail(e); }
    setTimeout(look, stats.wrapped ? 5000 : Date.now() - started < 10000 ? 50 : 1000);
  }
  look();

  document.addEventListener('balepatch:cachedchat', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    if (msg.cmd === 'set') stats.on = msg.on !== false;
    document.dispatchEvent(new CustomEvent('balepatch:cachedchat-state', { detail: JSON.stringify({ ...stats, now: !!view }) }));
  });
})();
