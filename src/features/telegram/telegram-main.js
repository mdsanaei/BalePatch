// BalePatch — Telegram-like behaviours, the part that must run in the page (MAIN world): «خواندن همه» for a folder.
// Bale already marks several chats read at once: its chat-list select bar (DialogsSelectBar.tsx, MainRoutes) dispatches
// `Dialogs/MarkedDialogAsRead {peers}` and an epic calls `core.dialogs.markDialogsAsRead(peers)`; each peer is
// `{type: exPeerType, id, accessHash: "0"}` with the exPeerType of module 45387 `_b` (chunk 1587): a group peer is a
// channel (3) when `state.groups.groups.get(id).groupType` is GROUPTYPE_CHANNEL, else a group (2); a private peer is a
// bot (4) when the user `isBot`, else private (1). Which chats a folder holds follows Bale's own list (MainRoutes
// selector, copied in data-main.js workList): folder 0 every chat, 1–4 by exPeerType, 10 unread, others their `peers`,
// archived chats (folder 11) outside every folder below 100. Counts come from both fullDialogs.dialogs and
// shortDialogs.dialogsShort (every chat of the account, even those not loaded into the list).
// Asked through `balepatch:tg` {cmd: 'unread'|'readall'|'status', folder?} → `balepatch:tg-state` (JSON), synchronously.
(function () {
  'use strict';
  if (window.__balePatchTgMain) return;
  window.__balePatchTgMain = true;

  const GROUP_OFFSET = 4294967296;
  const stats = { asks: 0, reads: 0, peersSent: 0, noStore: 0, errors: 0, lastError: '' };
  const store = () => { const d = window[Symbol.for('balepatch.data')]; try { return d && d.store ? d.store() : null; } catch (_) { return null; } };
  const vals = (m) => (!m ? [] : typeof m.values === 'function' ? Array.from(m.values()) : Object.values(m));
  const get = (m, k) => (!m ? undefined : typeof m.get === 'function' ? (m.get(k) ?? m.get(String(k)) ?? m.get(Number(k))) : (m[k]));
  const urlUid = (p) => String(Number(p.id) + (Number(p.type) === 2 ? GROUP_OFFSET : 0));
  const folderUid = (p) => String(Number(p.id) + ([2, 3, 5].includes(Number(p.type)) ? GROUP_OFFSET : 0));

  function exTypeOf(state, peer, dialog) {
    const known = dialog && dialog.exInfo && dialog.exInfo.exPeerType;
    if (known != null && Number(known) > 0) return Number(known);
    if (Number(peer.type) === 2) {
      const g = get(state.groups && state.groups.groups, peer.id);
      const t = g && g.groupType;
      return t === 1 || t === 'GROUPTYPE_CHANNEL' ? 3 : 2;
    }
    const u = get(state.users && state.users.users, peer.id);
    return u && u.isBot ? 4 : 1;
  }
  function mutedOf(state, peer) {
    const d = window[Symbol.for('balepatch.data')];
    try { return !!(d && d.mutedOf && d.mutedOf(state, peer)); } catch (_) { return false; }
  }

  function unread(folderArg) {
    const st = store();
    if (!st) { stats.noStore += 1; return { ok: false, reason: 'no-store' }; }
    const state = st.getState();
    const ds = state.dialogsStore || {};
    const fd = ds.fullDialogs || {};
    const cat = fd.currentCategory;
    const folderId = folderArg != null && folderArg !== '' && Number.isFinite(Number(folderArg)) ? Number(folderArg) : (cat && cat.type === 'folder' && cat.id != null ? Number(cat.id) : 0);
    const folders = state.folders && Array.isArray(state.folders.folders) ? state.folders.folders : [];
    const folder = folders.find((f) => f && Number(f.id) === folderId);
    const peersOf = (f) => new Set(f && Array.isArray(f.peers) ? f.peers.filter((p) => p && p.id != null).map(folderUid) : []);
    const archived = peersOf(folders.find((f) => f && Number(f.id) === 11));
    const inFolder = folderId === 0 || [1, 2, 3, 4, 10].includes(folderId) ? null : peersOf(folder);
    const hidden = fd.hiddenDialogs && typeof fd.hiddenDialogs.has === 'function' ? fd.hiddenDialogs : null;
    // Merge both maps by the address uid; a loaded dialog wins for its fields.
    const all = new Map();
    for (const s of vals(ds.shortDialogs && ds.shortDialogs.dialogsShort)) {
      if (!s || !s.peer || s.peer.id == null) continue;
      all.set(urlUid(s.peer), { peer: s.peer, count: Number(s.counter ?? s.unreadCount) || 0, marked: !!s.markedAsUnread, dialog: null, short: s });
    }
    for (const d of vals(fd.dialogs)) {
      if (!d || !d.peer || d.peer.id == null) continue;
      const k = urlUid(d.peer);
      const prev = all.get(k);
      all.set(k, { peer: d.peer, count: Math.max(Number(d.unreadCount) || 0, prev ? prev.count : 0), marked: !!(d.markedAsUnread || d.isMarkedAsUnread || (prev && prev.marked)), dialog: d, short: prev && prev.short });
    }
    const list = [];
    let muted = 0;
    for (const [uid, x] of all) {
      if (!x.count && !x.marked) continue;
      if (hidden && (hidden.has(x.peer.id) || hidden.has(String(x.peer.id)) || hidden.has(`${x.peer.type}_${x.peer.id}`))) continue;
      if (folderId < 100 && folderId !== 11 && archived.has(uid)) continue;
      const ex = exTypeOf(state, x.peer, x.dialog || x.short);
      if ([1, 2, 3, 4].includes(folderId) && ex !== folderId) continue;
      if (inFolder && !inFolder.has(uid)) continue;
      const m = mutedOf(state, x.peer);
      if (m) muted += 1;
      list.push({ uid, id: x.peer.id, ex, count: x.count, marked: x.marked, muted: m });
    }
    return { ok: true, folder: folderId, name: folder && folder.name ? String(folder.name) : '', chats: list.length, messages: list.reduce((a, b) => a + b.count, 0), muted, list };
  }

  function readAll(folderArg) {
    const res = unread(folderArg);
    if (!res.ok) return res;
    if (!res.list.length) return { ...res, sent: 0 };
    const st = store();
    const peers = res.list.map((x) => ({ type: x.ex, id: x.id, accessHash: '0' }));
    // High priority: Bale's ActionsPriority scheduler (module 45416) would otherwise queue it for an idle moment.
    st.dispatch({ type: 'Dialogs/MarkedDialogAsRead', payload: { peers }, meta: { '@@priority': 2 } });
    stats.reads += 1;
    stats.peersSent += peers.length;
    return { ...res, sent: peers.length };
  }

  document.addEventListener('balepatch:tg', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    let out;
    stats.asks += 1;
    try {
      if (msg.cmd === 'unread') { const r = unread(msg.folder); out = r.ok ? { ...r, list: undefined } : r; }
      else if (msg.cmd === 'readall') { const r = readAll(msg.folder); out = r.ok ? { ...r, list: undefined } : r; }
      else if (msg.cmd === 'status') out = { ok: true, ...stats, store: !!store() };
      else out = { ok: false, reason: 'unknown-cmd' };
    } catch (err) {
      stats.errors += 1; stats.lastError = String((err && err.message) || err).slice(0, 80);
      out = { ok: false, reason: 'error', error: stats.lastError };
    }
    document.dispatchEvent(new CustomEvent('balepatch:tg-state', { detail: JSON.stringify(out) }));
  });
})();
