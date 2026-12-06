// Runs in the PAGE's own world (manifest "world": "MAIN"), because only there can it reach Bale's client object.
// Job: while a hidden preview is on, Bale's "I have read this" requests are answered locally and never sent.
// Nothing is read, stored or sent by this file; it only holds back a few of Bale's own calls for a while, and keeps
// this browser's unread counter for the previewed chat as it was.
//
// From Bale's public code: the read receipt goes out through dialogs.readMessages → api.messageRead(peer, date),
// mentions through api.readMention(peer, id) and reactions through api.messageReactionsRead(peer, id). The client
// object (webSdk) sits in a React context value { webSdk }, reachable from the #root container's fiber tree.
// The isolated content script talks to this file through two DOM events carrying only on/off and counts.
(function () {
  'use strict';
  if (window.__balePatchPeekMain) return;
  window.__balePatchPeekMain = true;

  const METHODS = ['messageRead', 'readMention', 'messageReactionsRead'];
  const GRACE_MS = 4000; // after closing, the previewed chat may still send a read while it unmounts

  let on = false;
  let graceUntil = 0;
  const peers = new Set(); // ids of chats whose reads were swallowed in this preview
  let patchedCount = 0;
  const patchedNames = new Set();
  let blocked = 0;

  const peerId = (p) => (p && typeof p === 'object' ? String(p.id ?? (p.peer && p.peer.id) ?? '') : '');

  function findSdk() {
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
        if (v && typeof v === 'object' && v.webSdk && v.webSdk.core) return v.webSdk;
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
    }
    return null;
  }

  // An rxjs stream that ends at once, built from the Observable class behind one of Bale's own streams (callers of
  // markDialogsAsRead call .pipe on the result, so a promise would not do).
  let emptyCtor;
  function emptyStream(sdk) {
    if (emptyCtor === undefined) {
      emptyCtor = null;
      try {
        let p = Object.getPrototypeOf(sdk.core.presence.isAppVisible);
        while (p && Object.getPrototypeOf(p) && Object.getPrototypeOf(p) !== Object.prototype) p = Object.getPrototypeOf(p);
        if (p && typeof p.pipe === 'function' && typeof p.constructor === 'function') emptyCtor = p.constructor;
      } catch (_) { /* not found: leave markDialogsAsRead alone */ }
    }
    return emptyCtor ? new emptyCtor((sub) => { sub.complete(); }) : null;
  }

  // The low-level API wrappers are the objects that have one of METHODS but not the higher-level readMessages /
  // readMentions (those belong to the dialogs module, whose return values other code depends on).
  function patch(sdk) {
    const seen = new Set();
    const queue = [[sdk, 0]];
    let count = 0;
    while (queue.length && seen.size < 20000) {
      const [o, depth] = queue.shift();
      if (!o || typeof o !== 'object' || seen.has(o) || o instanceof Node || Array.isArray(o)) continue;
      seen.add(o);
      const lowLevel = typeof o.readMessages !== 'function' && typeof o.readMentions !== 'function';
      for (const m of METHODS) {
        const fn = o[m];
        if (lowLevel && typeof fn === 'function' && !fn.__bpPeek) {
          const wrapped = function (peer) {
            const id = peerId(peer);
            if (on || (Date.now() < graceUntil && peers.has(id))) {
              if (on && id) peers.add(id);
              blocked++;
              report();
              return Promise.resolve(undefined); // Bale wraps these in defer/forkJoin, which accept a promise
            }
            return fn.apply(this, arguments);
          };
          wrapped.__bpPeek = true;
          o[m] = wrapped;
          patchedNames.add(m);
          count++;
        }
      }
      // The unread counter in this browser is lowered by dialogs.readMessagesLocal(peer, date, count), separately from
      // the receipt. Called with count 0 it changes nothing and returns Bale's own empty stream, so that is what a
      // preview gets.
      const local = o.readMessagesLocal;
      if (typeof local === 'function' && !local.__bpPeek) {
        const wrappedLocal = function (peer, date) {
          const id = peerId(peer);
          if (on || (Date.now() < graceUntil && peers.has(id))) {
            if (on && id) peers.add(id);
            return local.call(this, peer, date, 0);
          }
          return local.apply(this, arguments);
        };
        wrappedLocal.__bpPeek = true;
        o.readMessagesLocal = wrappedLocal;
        patchedNames.add('readMessagesLocal');
        count++;
      }
      // Opening a chat that was marked as unread clears the mark (api.markDialogsAsRead); keep the mark while peeking.
      const mark = o.markDialogsAsRead;
      if (lowLevel && typeof mark === 'function' && !mark.__bpPeek && emptyStream(sdk)) {
        const wrappedMark = function () {
          if (on || Date.now() < graceUntil) { blocked++; report(); return emptyStream(sdk); }
          return mark.apply(this, arguments);
        };
        wrappedMark.__bpPeek = true;
        o.markDialogsAsRead = wrappedMark;
        patchedNames.add('markDialogsAsRead');
        count++;
      }
      if (depth >= 4) continue;
      for (const k of Object.keys(o)) {
        let v;
        try { v = o[k]; } catch (_) { continue; }
        if (v && typeof v === 'object') queue.push([v, depth + 1]);
      }
    }
    return count;
  }

  function report(extra) {
    document.dispatchEvent(new CustomEvent('balepatch:peek-state', {
      detail: JSON.stringify({ on, patched: Array.from(patchedNames), blocked, ...(extra || {}) }),
    }));
  }

  document.addEventListener('balepatch:peek', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    if (msg.cmd === 'on') {
      if (!patchedCount) {
        const sdk = findSdk();
        patchedCount = sdk ? patch(sdk) : 0;
      }
      // Only report ready when the read-receipt call itself is covered; otherwise the preview must not open.
      on = patchedNames.has("messageRead");
      if (on) peers.clear();
      report({ ready: on });
    } else if (msg.cmd === 'off') {
      if (on) graceUntil = Date.now() + GRACE_MS;
      on = false;
      report();
    } else if (msg.cmd === 'status') {
      // Wrapping is harmless while off (calls pass straight through), so a status check also tries it.
      if (!patchedCount) { const sdk = findSdk(); patchedCount = sdk ? patch(sdk) : 0; }
      report();
    }
  });
})();
