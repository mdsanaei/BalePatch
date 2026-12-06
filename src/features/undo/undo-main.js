// BalePatch — «بازگردانی» (MAIN world): 10 s (by default) to take back forwarding, deleting and editing messages, leaving
// or deleting a chat, clearing a chat's history, blocking someone and removing a member from a group.
// Owner, 2026-12-01: forward and delete first, then the other five, 10 s and an ×. Owner, 2026-12-03: «این مناسب نیست
// که کار انجام نشه و من باید 10 ثانیه صبر کنم تا کار انجام بشه. ایده این بود که کار انجام بشه ولی 10 ثانیه فرصت برای
// بازگشت باشه» and «باید خیلی مینیمالیستی باشه. چه بسا می‌تونی از خود پیامی که بله میده … استفاده کنی». So since 0.4.50:
// - Done at once and reversed on «بازگردانی» (what can be reversed after the fact):
//   forward → the copies it sent are deleted for everyone (webSdk.core.messaging.deleteMessages(peer, rids, dates,
//   false)); the rids come from Bale's own send calls, caught here (messaging.forwardMessages(peer, exPeer, msgs, …),
//   sendDocumentMessage(peer, mc, …) and sendMultiMediaMessage(exPeer, msgs, peer, groupedId), MainRoutes forward epic
//   `hc`), and each copy's date (the server's) from the history once its state is Sent (2; Pending 0, Error 1):
//   state.histories, else messaging.getHistoryMessage(peer, rid).
//   edit → the message as it was before (the payload's messageContainer) is put back: Bale's own "Messages/EditMessage"
//   with the old text while that chat is open, else messaging.updateMessage(peer, oldContainer).
//   block → Bale's own "Users/Unblock" (payload = the peer; its epic toasts «… از مسدودی خارج شد»).
//   kick → Bale's own "Groups/AddMembers" {groupId, uids:[userId], groupType} (the member is added back; when the
//   person's privacy refuses it, Bale shows its invite sheet).
// - Not reversible on the server (a deleted message, a cleared history, a deleted chat cannot be brought back, and a
//   left private group cannot be rejoined), so these look done at once and are sent when the time is up:
//   delete → the messages are hidden at once (a style rule on their data-date); clear → the chat's messages are hidden
//   while it is open (html[data-bp-undo-clear]); leave/delete chat → the chat leaves the list at once
//   (list-filter-main.js's hidden peers) and, when it is the open chat, the chat is closed as Bale's Esc does.
// The notice is Bale's own toast: the helper Bale uses for its timed chat delete and archive (chunk 5334 module 66699
// `P(text, {autoCloseTimer, showTimerProgress, clickableText, onClick, pauseOnHover})`, react-toastify `oR.info`, the
// countdown ring is Bale's SnackBar), found by its source; «بازگردانی» is its clickable text. Without it, undo.js draws a
// one-line fallback.
// How Bale's actions are made (build of 2026-12-01): RTK creators wrapped at document_start
// by list-filter-main.js, which call window[Symbol.for('balepatch.hold')] here. Forwards are always taken, a delete of
// messages only while Bale's delete window is drawn (a failed message's retry deletes its copy without it), the other
// five only while the owner is acting (a trusted click or key now or in the last 1.2 s).
// Isolated world: 'balepatch:undo' {cmd:'undo'|'commit'|'status'|'set', id?, on?, seconds?} on document; state goes out
// as 'balepatch:undo-state' (JSON: {items:[{id,kind,mode,count,to,chat,…,at,ms,toast}], st, cfg}); 'balepatch:undo-note'
// {text} asks undo.js for a plain toast when Bale's is missing, 'balepatch:undo-close' asks it to close the open chat.
(function () {
  'use strict';
  const KEY = Symbol.for('balepatch.undo');
  if (window[KEY]) return;
  const st = {
    hooked: false, early: 0, tries: 0, req: false, module: '', held: 0, heldForward: 0, heldDelete: 0, heldEdit: 0,
    heldLeave: 0, heldClear: 0, heldBlock: 0, heldKick: 0, undone: 0, committed: 0, commitNow: 0, viaSdk: 0, passed: 0,
    retryPassed: 0, noUserPassed: 0, unloadCommits: 0, errors: 0, lastError: '',
    toastFound: false, toastShown: 0, toastFallback: 0, sendHook: false, captured: 0, reversed: 0, reverseFailed: 0,
    lastReverse: '', rowsHidden: 0, chatsClosed: 0, expired: 0,
    baleToasts: 0, merged: 0, mergedLate: 0, quieted: 0, ownAfterWait: 0,
  };
  window[KEY] = { st };
  const fail = (e) => { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 100); };
  const cfg = { on: true, ms: 10000 };
  const items = new Map(); // id → {id, kind, mode ('after'|'held'), action, peer, info, timer, toastId, sent}
  let seq = 0;
  const AFTER = new Set(['forward', 'edit', 'block', 'kick']); // done now, reversed on undo

  const D = () => window[Symbol.for('balepatch.data')];
  const store = () => { try { return D() && D().store(); } catch (_) { return null; } };
  const curPeer = () => {
    const s = store();
    const fd = s && s.getState().dialogsStore && s.getState().dialogsStore.fullDialogs;
    return fd && fd.currentPeer ? { id: fd.currentPeer.id, type: fd.currentPeer.type } : null;
  };
  const samePeer = (a, b) => !!a && !!b && String(a.id) === String(b.id) && Number(a.type) === Number(b.type);
  const peerKey = (p) => Number(p.type) + ':' + p.id;
  const urlUid = (p) => String(Number(p.id) + (Number(p.type) === 2 ? 4294967296 : 0));
  const nameOf = (peer) => { try { const s = store(); return (s && D().nameOf && D().nameOf(s.getState(), peer)) || ''; } catch (_) { return ''; } };
  const mapGet = (m, k) => (m && typeof m.get === 'function' ? m.get(k) ?? m.get(Number(k)) ?? m.get(String(k)) : m ? m[k] : undefined);

  // ---- rspack's require, Bale's action creators (idle fallback) and Bale's toast ----
  let req = null;
  function getReq() {
    if (req) return req;
    try {
      const arr = self.rspackChunkweb;
      if (!arr || typeof arr.push !== 'function') return null;
      arr.push([['balepatch-undo-' + Date.now()], {}, (r) => { req = r; }]);
    } catch (e) { fail(e); }
    st.req = !!req;
    return req;
  }
  const srcOf = (r, id) => { try { return Function.prototype.toString.call(r.m[id].__bpSrc || r.m[id]); } catch (_) { return ''; } };
  function findActions() {
    const r = getReq();
    if (!r || !r.m) return null;
    for (const id of Object.keys(r.m)) {
      const src = srcOf(r, id);
      if (src.indexOf('"Messages/ForwardMessage"') < 0 || src.indexOf('forwardMessages') < 0) continue;
      let ex;
      try { ex = r(id); } catch (_) { continue; }
      if (!ex) continue;
      for (const k of Object.keys(ex)) {
        let v;
        try { v = ex[k]; } catch (_) { continue; }
        if (v && typeof v === 'object' && typeof v.forwardMessages === 'function' && typeof v.deleteMessages === 'function') { st.module = String(id); return v; }
      }
    }
    return null;
  }
  function wrapCreator(obj, name) {
    const orig = obj[name];
    if (!orig || orig.__bpUndo) { if (orig && orig.__bpUndo) st.early += 1; return; }
    const w = function () {
      const a = orig.apply(this, arguments);
      try { return hold(a); } catch (e) { fail(e); return a; }
    };
    for (const k of ['type', 'match', 'toString']) { try { if (k in orig) w[k] = orig[k]; } catch (_) { /* read-only */ } }
    w.__bpUndo = true;
    w.__bpOrig = orig;
    obj[name] = w;
  }
  function hook() {
    if (st.hooked) return true;
    st.tries += 1;
    const on = findActions();
    if (!on) return false;
    for (const n of ['forwardMessages', 'deleteMessages', 'editMessage']) wrapCreator(on, n);
    st.hooked = true;
    return true;
  }
  (function retry(n) { if (hook() || n > 240) return; setTimeout(() => retry(n + 1), n < 20 ? 500 : 2000); })(0);

  // Bale's toast helper: a short module that calls react-toastify's info with Bale's SnackBar and knows
  // showTimerProgress; the toastify object (for dismiss) is the module it calls `.info` on.
  let toastApi = null;
  let toastTried = 0;
  function findToast() {
    if (toastApi) return toastApi;
    if (toastTried > 30) return null;
    const r = getReq();
    if (!r || !r.m) return null;
    toastTried += 1;
    for (const id of Object.keys(r.m)) {
      const src = srcOf(r, id);
      if (src.length > 4000 || src.indexOf('showTimerProgress') < 0 || src.indexOf('autoCloseTimer') < 0 || src.indexOf('clickableText') < 0) continue;
      const m = /([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\.info\(/.exec(src);
      if (!m) continue;
      const dep = new RegExp('[,{\\s]' + m[1].replace(/\$/g, '\\$') + '=[A-Za-z_$][\\w$]*\\(([^)]+)\\)').exec(src);
      let ex, lib;
      try { ex = r(id); lib = dep ? r(dep[1].replace(/^["']|["']$/g, '')) : null; } catch (_) { continue; }
      const show = ex && Object.values(ex).find((v) => typeof v === 'function');
      const tlib = lib && lib[m[2]];
      if (!show) continue;
      toastApi = { show, dismiss: (tid) => { try { if (tlib && typeof tlib.dismiss === 'function') tlib.dismiss(tid); } catch (e) { fail(e); } } };
      st.toastFound = true;
      return toastApi;
    }
    return null;
  }
  // A Bale toast; returns its id, or null when Bale's helper is missing.
  let selfToast = false;
  function baleToast(text, opts) {
    const api = findToast();
    if (!api) return null;
    selfToast = true;
    try { const id = api.show(text, opts || { autoCloseTimer: 2500 }); return id == null ? null : id; } catch (e) { fail(e); return null; } finally { selfToast = false; }
  }
  // Bale's own toasts (list-filter-main.js wraps the helper at document_start; 'balepatch.toastWrapped' says it did).
  // Of the actions undo covers only a forward makes Bale toast («پیام به … بازارسال شد.», MainRoutes forwardMessageEpic,
  // once every send is done: `P(text, {icon})`); delete, edit, block, kick, clear and leave show nothing. That toast gets
  // the countdown and «بازگردانی» and ours is not shown (owner, 2026-12-03: two messages for one forward). A forward
  // already taken back keeps Bale's toast away; one whose time is nearly up gets Bale's toast as it is.
  const FORWARD_TEXT = /بازارسال|forward/i;
  const recentlyUndone = []; // {at} of forwards taken back before Bale's toast came
  function onBaleToast(text, opts) {
    if (selfToast) return null;
    st.baleToasts += 1;
    const t = typeof text === 'string' ? text : '';
    if (!FORWARD_TEXT.test(t)) return null;
    const now = Date.now();
    const h = [...items.values()].reverse().find((x) => x.kind === 'forward' && !x.merged && now - x.info.at < 60000);
    if (!h) {
      const i = recentlyUndone.findIndex((x) => now - x.at < 60000);
      if (i >= 0) { recentlyUndone.splice(i, 1); st.quieted += 1; return { skip: true, value: null }; }
      return null;
    }
    const left = h.info.at + h.info.ms - now;
    if (left < 1500) return null;
    h.merged = true;
    if (h.toastId != null) { dropToast(h); st.mergedLate += 1; }
    st.merged += 1;
    h.info.toast = 'bale';
    return {
      args: [text, Object.assign({}, opts || {}, { autoCloseTimer: left, showTimerProgress: true, pauseOnHover: false, clickableText: 'بازگردانی', onClick: () => { undo(h.id); } })],
      after: (tid) => { if (tid != null) h.toastId = tid; send(); },
    };
  }
  window[Symbol.for('balepatch.toastHook')] = (t, o) => { try { return onBaleToast(t, o); } catch (e) { fail(e); return null; } };
  const BALE_WAIT = 4000; // how long a forward waits for Bale's toast before showing ours
  function note(text) {
    if (baleToast(text, { autoCloseTimer: 2500 }) != null) return;
    document.dispatchEvent(new CustomEvent('balepatch:undo-note', { detail: JSON.stringify({ text }) }));
  }

  // ---- Bale's client (webSdk) and its send calls ----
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
        if (v && typeof v === 'object' && v.webSdk && v.webSdk.core) { sdk = v.webSdk; return sdk; }
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
    }
    return null;
  }
  // The copies a forward sends: Bale's forward epic calls these on webSdk.core.messaging (read at call time).
  function hookSends() {
    const s = findSdk();
    const m = s && s.core && s.core.messaging;
    if (!m) return false;
    if (m.__bpUndoSends) return true;
    const wrap = (name, pick) => {
      const o = m[name];
      if (typeof o !== 'function' || o.__bpUndo) return;
      const w = function () {
        try { const r = pick(arguments); if (r && r.peer) noteSent(r.peer, r.rids); } catch (e) { fail(e); }
        return o.apply(this, arguments);
      };
      w.__bpUndo = true;
      m[name] = w;
    };
    wrap('forwardMessages', (a) => ({ peer: a[0], rids: Array.from(a[2] || [], (x) => x && x.rid) }));
    wrap('sendDocumentMessage', (a) => ({ peer: a[0], rids: [a[1] && a[1].rid] }));
    wrap('sendMultiMediaMessage', (a) => ({ peer: a[2], rids: Array.from(a[1] || [], (x) => x && x.rid) }));
    m.__bpUndoSends = true;
    st.sendHook = true;
    return true;
  }
  function noteSent(peer, rids) {
    const k = peerKey(peer);
    const now = Date.now();
    for (const h of items.values()) {
      if (h.kind !== 'forward' || now - h.info.at > 15000) continue;
      const g = h.sent.get(k);
      if (!g || g.rids.length >= h.info.count) continue;
      for (const r of rids) if (r != null && g.rids.length < h.info.count) { g.rids.push(r); st.captured += 1; }
    }
  }

  // ---- taking an action ----
  const KINDS = {
    'Messages/ForwardMessage': 'forward', 'Messages/DeleteMessage': 'delete', 'Messages/EditMessage': 'edit',
    'Dialogs/Delete': 'leave', 'Dialogs/Clear': 'clear', 'Users/Block': 'block', 'Groups/KickUserAction': 'kick',
  };
  const deleteWindowOpen = () => !!document.querySelector('[data-sentry-component="DeleteMessageModalFC"]');
  const USER = new Set(['click', 'pointerup', 'mouseup', 'keydown', 'keyup', 'touchend', 'submit']);
  let lastUser = 0;
  for (const t of ['pointerup', 'click', 'keydown']) window.addEventListener(t, (e) => { if (e.isTrusted) lastUser = Date.now(); }, true);
  function userActing() {
    const e = window.event;
    if (e && e.isTrusted && USER.has(e.type)) return true;
    return Date.now() - lastUser < 1200;
  }
  const PRIVATE = 1;
  const peerOf = (p) => (p && p.id != null ? { id: p.id, type: Number(p.type) || PRIVATE } : null);
  const short = (t) => { t = String(t || '').trim(); return t.length > 26 ? t.slice(0, 26) + '…' : t; };
  const q = (t) => (t ? '«' + short(t) + '»' : '');
  const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  function textOf(mc) {
    const m = (mc && mc.message) || {};
    if (m.textMessage) return String(m.textMessage.text || '');
    if (m.documentMessage) return String((m.documentMessage.caption && m.documentMessage.caption.text) || '');
    return null;
  }

  function hold(action) {
    const kind = action && KINDS[action.type];
    if (!kind || !cfg.on || !action.payload) { st.passed += 1; return action; }
    if (kind === 'delete' && !deleteWindowOpen()) { st.retryPassed += 1; return action; }
    if (kind !== 'forward' && kind !== 'delete' && !userActing()) { st.noUserPassed += 1; return action; }
    const p = action.payload;
    const id = 'u' + Date.now().toString(36) + (++seq);
    const peer = curPeer();
    const mode = AFTER.has(kind) ? 'after' : 'held';
    const info = { id, kind, mode, at: Date.now(), ms: cfg.ms, count: 1 };
    const h = { id, kind, mode, action, peer, info, timer: 0, toastId: null, sent: null };
    if (kind === 'forward') {
      const dest = Array.isArray(p.destPeer) ? p.destPeer : [];
      const msgs = Array.isArray(p.messages) ? p.messages : [];
      info.count = msgs.length || 1;
      info.to = dest.slice(0, 3).map((d) => nameOf(d) || '').filter(Boolean);
      info.toCount = dest.length;
      h.sent = new Map(dest.filter((d) => d && d.id != null).map((d) => [peerKey(d), { peer: { id: d.id, type: Number(d.type) || PRIVATE }, rids: [] }]));
      if (!hookSends()) info.noSdk = true;
      st.heldForward += 1;
    } else if (kind === 'delete') {
      const ids = Array.isArray(p.ids) ? p.ids : [];
      info.count = ids.length;
      info.justMine = !!p.justMine;
      info.chat = nameOf(peer);
      info.dates = ids.map((x) => String(x && x.date != null ? (typeof x.date === 'object' && x.date.toString ? x.date.toString() : x.date) : '')).filter(Boolean);
      st.heldDelete += 1;
    } else if (kind === 'edit') {
      info.chat = nameOf(peer);
      h.oldText = textOf(p.messageContainer);
      st.heldEdit += 1;
    } else if (kind === 'leave') {
      const t = peerOf(p);
      info.chat = nameOf(t);
      info.group = !!t && t.type !== PRIVATE;
      info.peer = t;
      st.heldLeave += 1;
    } else if (kind === 'clear') {
      const t = peerOf(p);
      info.chat = nameOf(t);
      info.peer = t;
      st.heldClear += 1;
    } else if (kind === 'block') {
      const u = p.peer && p.peer.id != null ? p.peer.id : p.id;
      info.chat = nameOf({ id: u, type: PRIVATE });
      st.heldBlock += 1;
    } else if (kind === 'kick') {
      info.chat = nameOf({ id: p.userId, type: PRIVATE });
      info.group = nameOf({ id: p.groupId, type: 2 });
      st.heldKick += 1;
    }
    items.set(id, h);
    st.held += 1;
    h.timer = setTimeout(() => (mode === 'after' ? expire(id) : commit(id)), cfg.ms);
    if (kind === 'leave') leaveNow(h);
    hideRule();
    // Bale's toast after the click that made the action has finished (it is drawn by React). A forward waits for
    // Bale's own toast first (onBaleToast), when the helper is wrapped.
    if (kind === 'forward' && window[Symbol.for('balepatch.toastWrapped')]) setTimeout(() => { if (!h.merged && items.has(id)) { st.ownAfterWait += 1; showToast(h); } }, BALE_WAIT);
    else setTimeout(() => showToast(h), 0);
    send();
    return mode === 'after' ? action : { type: 'BalePatch/Held', payload: { id, kind } };
  }
  window[Symbol.for('balepatch.hold')] = (a) => { try { return hold(a); } catch (e) { fail(e); return a; } };

  function titleOf(i) {
    if (i.kind === 'forward') {
      const names = i.to || [];
      const what = i.count > 1 ? fa(i.count) + ' پیام ' : '';
      const to = names[0] ? q(names[0]) + (i.toCount > 1 ? ' و ' + fa(i.toCount - 1) + ' گفت‌وگوی دیگر' : '') : (i.toCount > 1 ? fa(i.toCount) + ' گفت‌وگو' : 'گفت‌وگوی انتخاب‌شده');
      return what + 'به ' + to + ' بازارسال شد';
    }
    if (i.kind === 'delete') return (i.count > 1 ? fa(i.count) + ' پیام' : 'پیام') + ' حذف شد';
    if (i.kind === 'edit') return 'پیام ویرایش شد';
    if (i.kind === 'leave') return i.group ? 'از ' + (q(i.chat) || 'گروه') + ' خارج شدید' : 'گفت‌وگو با ' + (q(i.chat) || 'این مخاطب') + ' حذف شد';
    if (i.kind === 'clear') return 'تاریخچهٔ ' + (q(i.chat) || 'گفت‌وگو') + ' پاک شد';
    if (i.kind === 'block') return (q(i.chat) || 'کاربر') + ' مسدود شد';
    if (i.kind === 'kick') return (q(i.chat) || 'عضو') + ' از ' + (q(i.group) || 'گروه') + ' بیرون شد';
    return 'انجام شد';
  }
  function showToast(h) {
    if (!items.has(h.id) || h.merged) return;
    const left = Math.max(1000, h.info.at + h.info.ms - Date.now());
    const tid = baleToast(titleOf(h.info), {
      autoCloseTimer: left, showTimerProgress: true, pauseOnHover: false,
      clickableText: 'بازگردانی', clickableIconColor: 'color_primary_p_50',
      onClick: () => { undo(h.id); },
    });
    if (tid != null) { h.toastId = tid; h.info.toast = 'bale'; st.toastShown += 1; } else { h.info.toast = 'own'; st.toastFallback += 1; }
    send();
  }
  function dropToast(h) { if (h.toastId != null && toastApi) toastApi.dismiss(h.toastId); h.toastId = null; }

  // ---- the end of the time ----
  function expire(id) {
    const h = items.get(id);
    if (!h) return;
    items.delete(id);
    clearTimeout(h.timer);
    st.expired += 1;
    send();
  }
  // The edit epic's new message, for an edit put back after its chat was left: the text (or a caption) replaced.
  function edited(mc, text) {
    const m = mc.message || {};
    if (m.textMessage) return Object.assign({}, mc, { message: { textMessage: Object.assign({}, m.textMessage, { text }) } });
    if (m.documentMessage) return Object.assign({}, mc, { message: { documentMessage: Object.assign({}, m.documentMessage, { caption: Object.assign({}, m.documentMessage.caption || {}, { text }) }) } });
    return null;
  }
  const subscribe = (o) => {
    if (o && typeof o.subscribe === 'function') o.subscribe({ error: (e) => fail(e) });
    else if (o && typeof o.then === 'function') o.catch(fail);
  };
  function commit(id, why) {
    const h = items.get(id);
    if (!h) return;
    items.delete(id);
    clearTimeout(h.timer);
    if (why) dropToast(h);
    if (h.mode === 'after') { send(); return; }
    try {
      const s = store();
      if (!s) throw new Error('no-store');
      if (h.kind === 'delete' && h.peer && !samePeer(h.peer, curPeer())) {
        // Bale's epic deletes in the open chat; the owner moved on, so ask the SDK with the chat it was made in.
        const k = findSdk();
        const ids = h.action.payload.ids || [];
        if (!k) throw new Error('no-sdk');
        subscribe(k.core.messaging.deleteMessages(h.peer, ids.map((x) => x.rid), ids.map((x) => x.date), h.action.payload.justMine));
        st.viaSdk += 1;
      } else {
        s.dispatch(h.action);
      }
      st.committed += 1;
      if (why === 'now') st.commitNow += 1;
      if (why === 'unload') st.unloadCommits += 1;
    } catch (e) { fail(e); }
    unhide(h);
    hideRule();
    send();
  }

  // ---- «بازگردانی» ----
  function undo(id) {
    const list = [...items.keys()];
    const key = id || list[list.length - 1];
    const h = items.get(key);
    if (!h) return false;
    items.delete(key);
    clearTimeout(h.timer);
    dropToast(h);
    st.undone += 1;
    if (h.kind === 'forward' && !h.merged) { recentlyUndone.push({ at: Date.now() }); if (recentlyUndone.length > 5) recentlyUndone.shift(); }
    if (h.mode === 'held') {
      unhide(h);
      hideRule();
      note({ delete: 'حذف لغو شد', clear: 'پاک کردن تاریخچه لغو شد', leave: h.info.group ? 'خروج لغو شد' : 'حذف گفت‌وگو لغو شد' }[h.kind] || 'لغو شد');
    } else {
      reverse(h).then((r) => {
        st.lastReverse = h.kind + ':' + r;
        if (r === 'ok') st.reversed += 1; else st.reverseFailed += 1;
        const ok = { forward: 'بازارسال پس گرفته شد', edit: 'متن قبلی پیام برگشت', kick: 'عضو دوباره به گروه افزوده می‌شود' };
        if (r === 'ok') { if (ok[h.kind]) note(ok[h.kind]); } // Bale's unblock epic says so itself
        else note({ forward: 'پس گرفتن بازارسال نشد', edit: 'برگرداندن ویرایش نشد', block: 'رفع مسدودی نشد', kick: 'افزودن دوبارهٔ عضو نشد' }[h.kind] + ' (' + r + ')');
        send();
      }, (e) => { fail(e); st.reverseFailed += 1; send(); });
    }
    send();
    return true;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function firstOf(obs, ms) {
    return new Promise((res) => {
      let done = false;
      const end = (v) => { if (!done) { done = true; res(v); } };
      try {
        if (obs && typeof obs.subscribe === 'function') obs.subscribe({ next: end, error: () => end(null), complete: () => end(null) });
        else if (obs && typeof obs.then === 'function') obs.then(end, () => end(null));
        else end(obs || null);
      } catch (_) { end(null); }
      setTimeout(() => end(null), ms);
    });
  }
  // A sent copy's date as the server gave it: from the history in Bale's store, else from Bale's local database.
  async function sentDate(peer, rid) {
    const s = store();
    const hs = s && s.getState().histories;
    const hist = hs && mapGet(hs.histories, urlUid(peer));
    const list = hist && Array.isArray(hist.messages) ? hist.messages : [];
    const inStore = list.find((m) => m && String(m.rid) === String(rid));
    if (inStore && (inStore.state == null || inStore.state >= 2)) return inStore.date;
    const k = findSdk();
    const m = k && k.core && k.core.messaging;
    const get = m && (typeof m.getHistoryMessage === 'function' ? m.getHistoryMessage.bind(m) : m.histories && typeof m.histories.getHistoryMessage === 'function' ? m.histories.getHistoryMessage.bind(m.histories) : null);
    if (get) {
      const v = await firstOf(get(peer, rid), 1500);
      if (v && v.date != null && (v.state == null || v.state >= 2)) return v.date;
    }
    return null;
  }
  async function reverse(h) {
    const s = store();
    const p = h.action.payload;
    if (h.kind === 'block') {
      if (!s) return 'no-store';
      s.dispatch({ type: 'Users/Unblock', payload: p.peer });
      return 'ok';
    }
    if (h.kind === 'kick') {
      if (!s) return 'no-store';
      const g = mapGet(s.getState().groups && s.getState().groups.groups, p.groupId);
      s.dispatch({ type: 'Groups/AddMembers', payload: { groupId: p.groupId, uids: [p.userId], groupType: g && g.groupType } });
      return 'ok';
    }
    if (h.kind === 'edit') {
      if (h.oldText == null) return 'type';
      const mc = p.messageContainer;
      if (h.peer && samePeer(h.peer, curPeer()) && s) {
        s.dispatch({ type: 'Messages/EditMessage', payload: Object.assign({}, p, { text: h.oldText }) });
        return 'ok';
      }
      const k = findSdk();
      const back = edited(mc || {}, h.oldText);
      if (!k || !back || !h.peer) return k ? 'type' : 'no-sdk';
      subscribe(k.core.messaging.updateMessage(h.peer, back));
      st.viaSdk += 1;
      return 'ok';
    }
    if (h.kind === 'forward') {
      const k = findSdk();
      if (!k) return 'no-sdk';
      // The copies may still be on their way: wait for Bale's send calls and for the server's answer.
      const t0 = Date.now();
      let groups = [...h.sent.values()];
      while (Date.now() - t0 < 4000 && !groups.some((g) => g.rids.length)) { await sleep(200); groups = [...h.sent.values()]; }
      if (!groups.some((g) => g.rids.length)) return 'not-seen';
      let removed = 0, missing = 0;
      for (const g of groups) {
        if (!g.rids.length) continue;
        const rids = [], dates = [];
        for (const rid of g.rids) {
          let d = null;
          for (let i = 0; i < 16 && d == null; i++) { d = await sentDate(g.peer, rid); if (d == null) await sleep(500); }
          if (d == null) { missing += 1; continue; }
          rids.push(rid); dates.push(d);
        }
        if (!rids.length) continue;
        subscribe(k.core.messaging.deleteMessages(g.peer, rids, dates, false));
        st.viaSdk += 1;
        removed += rids.length;
      }
      return removed && !missing ? 'ok' : removed ? 'partial' : 'no-date';
    }
    return 'kind';
  }

  // ---- what looks done while it waits ----
  const HIDDEN = Symbol.for('balepatch.hiddenPeers');
  const hiddenPeers = () => (window[HIDDEN] instanceof Set ? window[HIDDEN] : (window[HIDDEN] = new Set()));
  const listBump = () => { try { const b = window[Symbol.for('balepatch.listBump')]; if (b) b(); } catch (e) { fail(e); } };
  function leaveNow(h) {
    const t = h.info.peer;
    if (!t) return;
    hiddenPeers().add(peerKey(t));
    st.rowsHidden += 1;
    listBump();
    if (samePeer(t, curPeer())) {
      st.chatsClosed += 1;
      document.dispatchEvent(new CustomEvent('balepatch:undo-close', { detail: JSON.stringify({ uid: urlUid(t) }) }));
    }
  }
  function unhide(h) {
    if (h.kind !== 'leave' || !h.info.peer) return;
    const k = peerKey(h.info.peer);
    if ([...items.values()].some((o) => o.kind === 'leave' && o.info.peer && peerKey(o.info.peer) === k)) return;
    hiddenPeers().delete(k);
    listBump();
  }
  // Messages waiting to be deleted are hidden by their data-date; a history being cleared while its chat is open
  // (html[data-bp-undo-clear], undo.css); a chat being left or deleted, by its row's data-bp-uid until list-filter's
  // hook takes it off Bale's list (and where that hook is not running).
  function hideRule() {
    let node = document.getElementById('bp-undo-hide');
    const sels = [];
    let clearing = false;
    const cur = curPeer();
    for (const h of items.values()) {
      if (h.kind === 'delete') for (const d of h.info.dates || []) sels.push(`.message-item[data-date="${CSS.escape(d)}"]`);
      if (h.kind === 'clear' && samePeer(h.info.peer, cur)) clearing = true;
      if (h.kind === 'leave' && h.info.peer) sels.push(`[aria-label="dialog-item"][data-bp-uid="${urlUid(h.info.peer)}"]`);
    }
    if (clearing) document.documentElement.setAttribute('data-bp-undo-clear', '');
    else document.documentElement.removeAttribute('data-bp-undo-clear');
    if (!sels.length) { if (node) node.textContent = ''; return; }
    if (!node) { node = document.createElement('style'); node.id = 'bp-undo-hide'; (document.head || document.documentElement).append(node); }
    node.textContent = `${sels.join(',\n')} { display: none !important; }`;
  }
  document.addEventListener('balepatch:data-changed', () => { if (items.size) hideRule(); });

  function stateJson() {
    const list = [...items.values()].map((h) => {
      const i = Object.assign({}, h.info, { title: titleOf(h.info) });
      delete i.dates;
      delete i.peer;
      return i;
    });
    return JSON.stringify({ items: list, st, cfg });
  }
  function send() { try { document.dispatchEvent(new CustomEvent('balepatch:undo-state', { detail: stateJson() })); } catch (e) { fail(e); } }

  document.addEventListener('balepatch:undo', (ev) => {
    let d = (ev && ev.detail) || {};
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { d = {}; } }
    try {
      if (d.cmd === 'undo') undo(d.id);
      else if (d.cmd === 'commit') { if (d.id) commit(d.id, 'now'); else for (const k of [...items.keys()]) commit(k, 'now'); }
      else if (d.cmd === 'set') {
        if (typeof d.on === 'boolean') cfg.on = d.on;
        if (Number(d.seconds) >= 3 && Number(d.seconds) <= 60) cfg.ms = Number(d.seconds) * 1000;
        if (!cfg.on) for (const k of [...items.keys()]) commit(k, 'now');
        send();
      } else if (d.cmd === 'status') { hook(); findToast(); send(); }
    } catch (e) { fail(e); send(); }
  });
  // Bale's toast helper may load later than this script: look for it once the page has settled.
  setTimeout(findToast, 4000);

  // Leaving with something waiting: ask first, and if the owner leaves anyway, send it (what he did, not undone).
  const waiting = () => [...items.values()].some((h) => h.mode === 'held');
  window.addEventListener('beforeunload', (e) => { if (waiting()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { for (const h of [...items.values()]) if (h.mode === 'held') commit(h.id, 'unload'); });
})();
