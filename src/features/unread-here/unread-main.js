// Runs in the PAGE's own world (manifest "world": "MAIN"): the half of «ناخوانده از اینجا» that needs Bale's own
// objects. It only ever asks Bale to do two things Bale's own menus already do:
//   - mark a chat as unread — the «پیام خوانده‌نشده» item of Bale's chat-list menu dispatches the same action,
//     {type: 'Dialogs/MarkedDialogAsUnRead', payload: {peers: [{type: exPeerType, id, accessHash: ''}]}};
//   - jump to a date in the open chat — Bale's "go to first unread" button dispatches 'History/GoToDate'.
// Nothing is read out of the page, stored or sent by this file. The isolated content script talks to it through
// DOM events dispatched on the message element (so this side can find that message's React props).
(function () {
  'use strict';
  if (window.__balePatchUnreadMain) return;
  window.__balePatchUnreadMain = true;

  const fiberOf = (el) => {
    for (let n = el; n && n !== document; n = n.parentNode) {
      const k = Object.keys(n).find((key) => key.startsWith('__reactFiber$'));
      if (k) return n[k];
    }
    return null;
  };
  function climb(fiber, pick) {
    for (let f = fiber, i = 0; f && i < 400; f = f.return, i++) {
      const v = f.memoizedProps && pick(f.memoizedProps);
      if (v) return v;
    }
    return null;
  }
  // The message list and its rows receive { peer, exPeerType } as props.
  const chatOf = (fiber) => climb(fiber, (p) => (p.peer && p.peer.id != null && p.exPeerType !== undefined ? { peer: p.peer, exPeerType: p.exPeerType } : null));
  // react-redux's <Provider store>.
  const storeOf = (fiber) => climb(fiber, (p) => (p.store && typeof p.store.dispatch === 'function' && typeof p.store.getState === 'function' ? p.store : null));

  // The store is the same for the whole page, so after leaving the chat any element drawn by React leads to it.
  let knownStore = null; // remembered from the last 'prepare', when the chat was still open
  function anyStore(from) {
    const starts = [from, document.querySelector('[aria-label="dialog-item"]'), document.querySelector('#root > *'), document.querySelector('#root *')];
    for (const el of starts) {
      const f = el && el.nodeType === 1 && fiberOf(el);
      const st = f && storeOf(f);
      if (st) return st;
    }
    return knownStore;
  }

  // Marking unread, then checking that it stuck. The owner's report on 0.4.6: the chat came back without Bale's unread
  // mark. Likely cause (not seen on the real page): leaving a chat makes Bale send its pending read receipt, which can
  // reach the server after our mark and clear it. So the mark is sent 1.5 s after leaving, and the dialog in Bale's
  // store is checked 3 s later (markedAsUnread, a field of Bale's dialog); if it is not set, it is sent again, twice
  // at most. Counts only, for the check snippet.
  const marks = { sent: 0, confirmed: 0, retried: 0, gaveUp: 0, noDialog: 0 };
  function dialogOf(store, id) {
    const fd = store.getState().dialogsStore;
    const map = fd && fd.fullDialogs && fd.fullDialogs.dialogs;
    if (!map) return null;
    return typeof map.get === 'function' ? map.get(id) || map.get(String(id)) || map.get(Number(id)) : map[id];
  }
  function markUnread(store, peer, round) {
    store.dispatch({ type: 'Dialogs/MarkedDialogAsUnRead', payload: { peers: [{ type: peer.type, id: peer.id, accessHash: '' }] } });
    marks.sent += 1;
    setTimeout(() => {
      try {
        const d = dialogOf(store, peer.id);
        if (!d) { marks.noDialog += 1; return; }
        if (d.markedAsUnread || d.unreadCount > 0) { marks.confirmed += 1; return; }
        if (round >= 2) { marks.gaveUp += 1; return; }
        marks.retried += 1;
        markUnread(store, peer, round + 1);
      } catch (_) { /* store shape changed: leave it */ }
    }, 3000);
  }

  const answer = (detail) => document.dispatchEvent(new CustomEvent('balepatch:unread-state', { detail: JSON.stringify(detail) }));

  document.addEventListener('balepatch:unread', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    try {
      if (msg.cmd === 'prepare' || msg.cmd === 'goto') {
        const fiber = fiberOf(e.target);
        const chat = fiber && chatOf(fiber);
        const store = fiber && storeOf(fiber);
        if (!chat || !store) { answer({ cmd: msg.cmd, ok: false, reason: !fiber ? 'no-fiber' : !chat ? 'no-peer' : 'no-store' }); return; }
        if (msg.cmd === 'prepare') {
          knownStore = store;
          // Only the chat's type and number go back, so that 'commit' can still work after the chat is closed.
          answer({ cmd: 'prepare', ok: true, peer: { type: chat.exPeerType, id: chat.peer.id } });
        } else {
          const date = Number(msg.date);
          if (!Number.isFinite(date)) { answer({ cmd: 'goto', ok: false, reason: 'bad-date' }); return; }
          store.dispatch({ type: 'History/GoToDate', payload: { peer: chat.peer, date, highlight: true } });
          answer({ cmd: 'goto', ok: true });
        }
      } else if (msg.cmd === 'commit') {
        const peer = msg.peer;
        if (!peer || peer.id == null || peer.type === undefined) { answer({ cmd: 'commit', ok: false, reason: 'no-peer' }); return; }
        const store = anyStore(e.target);
        if (!store) { answer({ cmd: 'commit', ok: false, reason: 'no-store' }); return; }
        setTimeout(() => { try { markUnread(store, peer, 0); } catch (_) { /* ignore */ } }, 1500);
        answer({ cmd: 'commit', ok: true });
      } else if (msg.cmd === 'status') {
        const any = document.querySelector('.message-item');
        const fiber = any && fiberOf(any);
        answer({ cmd: 'status', ok: true, messageFound: !!any, fiber: !!fiber, peer: !!(fiber && chatOf(fiber)), store: !!(fiber && storeOf(fiber)), marks });
      }
    } catch (err) {
      answer({ cmd: msg.cmd, ok: false, reason: 'error' });
    }
  });
})();
