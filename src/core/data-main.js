// Runs in the PAGE's own world (manifest "world": "MAIN"). Reads, never writes, Bale's redux store and React props,
// and hands the isolated content scripts only what a feature needs. Nothing leaves the browser. The only things it
// writes are data-bp-* attributes on Bale's chat-list rows (chat colours, below) and, on hover, a longer `title` on
// a row's last-message line (longer previews, below).
// From Bale's public code (2026-11-15):
//   state.dialogsStore.fullDialogs.dialogs  Map<peerId, {peer:{type,id}, unreadCount, date, …}> — every chat loaded
//   state.users.users                       Map<uid, {name, localName, …}>
//   state.groups.groups                     Map<id, {title, …}> (channels are groups too)
//   state.settings.settings                 {'category.all.notification.chat.PRIVATE_<id>.enabled': …} — a chat is
//                                           muted when its key is false; GROUP_ for groups and channels
//   SelectedModeBarFC props                 {selectedMessages: [{date, rid, isOut, senderUid, message}], myId}
//   message-item's component props          {messageContainer: {date, isOut, senderUid, message}}
// Talks through synchronous DOM events: 'balepatch:data' {cmd} → 'balepatch:data-result', and fires
// 'balepatch:data-changed' (at most twice a second) when the chat list's data changes.
(function () {
  'use strict';
  if (window.__balePatchDataMain) return;
  window.__balePatchDataMain = true;

  const PRIVATE = 1;
  const GROUP = 2;
  // The chat id Bale puts in the address (index bundle module 34646, `LP`): a group or channel is its peer id + 2^32,
  // a person or bot its peer id. Every key this extension keeps comes from the address, so rows and store entries are
  // named the same way (0.4.11 and before used the bare peer id here, so groups and channels never matched).
  const urlUid = (peer) => String(Number(peer.id) + (Number(peer.type) === GROUP ? 4294967296 : 0));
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
  // A DOM node's `__reactFiber$` is the copy it was created with; React swaps the two copies on every render, so its
  // `.return` chain may carry the props of the render before (0.6.0.8: the 4th ticked photo was missing from the ZIP,
  // the bar's props read one tick behind). The current copy is the one whose chain ends at the root's `current`.
  function currentFiber(f) {
    if (!f || !f.alternate) return f;
    let r = f;
    for (let i = 0; r.return && i < 5000; i++) r = r.return;
    return r.tag === 3 && r.stateNode && r.stateNode.current === r ? f : f.alternate;
  }
  // Bale's select slice (name "select": {selectedMessages: Map<`${rid}-${date}-${senderUid}`, container>, singleMode,
  // type, fromPeer, destPeer}); the selection bar draws exactly its values, so it is read here first.
  function selectSlice(state) {
    if (!state || typeof state !== 'object') return null;
    const ok = (s) => s && typeof s === 'object' && s.selectedMessages instanceof Map && 'singleMode' in s;
    if (ok(state.select)) return state.select;
    for (const k of Object.keys(state)) if (ok(state[k])) return state[k];
    return null;
  }
  let selRead = { store: 0, fiber: 0 };
  function selectedList(from) {
    const st = findStore(from);
    const sl = st && selectSlice(st.getState());
    if (sl && sl.selectedMessages.size) { selRead.store += 1; return [...sl.selectedMessages.values()]; }
    const bar = from || document.querySelector('[data-sentry-component="SelectedModeBarFC"]');
    const f = bar && fiberOf(bar);
    const p = f && climb(currentFiber(f), (q) => (Array.isArray(q.selectedMessages) ? q : null), 60);
    if (p) { selRead.fiber += 1; return p.selectedMessages; }
    return null;
  }
  const isStore = (s) => s && typeof s === 'object' && typeof s.dispatch === 'function' && typeof s.getState === 'function';
  const storeIn = (p) => (p && typeof p === 'object' ? (isStore(p.store) ? p.store : p.value && isStore(p.value.store) ? p.value.store : null) : null);
  let store = null;
  let lookups = { up: 0, down: 0 };
  // Bale renders <Provider store> at the very top of the tree (index bundle: createRoot(#root).render(Provider{store})),
  // so walking down from the root container finds it in a few steps; climbing from an element is tried first.
  function fromRoot() {
    const roots = [document.getElementById('root'), ...document.body.children];
    for (const el of roots) {
      if (!el) continue;
      const key = Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
      if (!key) continue;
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
    }
    return null;
  }
  function findStore(from) {
    if (store) return store;
    const starts = [from, document.querySelector('[aria-label="dialog-item"]'), document.querySelector('.message-item'), document.querySelector('#root > *'), document.querySelector('#root *')];
    for (const el of starts) {
      const f = el && el.nodeType === 1 && fiberOf(el);
      const st = f && climb(f, storeIn, 5000);
      if (st) { lookups.up += 1; store = st; watch(st); return st; }
    }
    const st = fromRoot();
    if (st) { lookups.down += 1; store = st; watch(st); return st; }
    return null;
  }

  // ---- reading ----
  const mapGet = (m, k) => (m && typeof m.get === 'function' ? m.get(k) ?? m.get(Number(k)) ?? m.get(String(k)) : m ? m[k] : undefined);
  const mapValues = (m) => (m && typeof m.values === 'function' ? Array.from(m.values()) : m && typeof m === 'object' ? Object.values(m) : []);
  function nameOf(state, peer) {
    if (!peer) return '';
    if (peer.type === PRIVATE) {
      const u = mapGet(state.users && state.users.users, peer.id);
      return (u && (u.localName || u.name || u.nick)) || '';
    }
    const g = mapGet(state.groups && state.groups.groups, peer.id);
    return (g && (g.title || g.name)) || '';
  }
  // A chat's name from its address uid (a group or channel is its peer id + 2^32): people from state.users (the name
  // saved in contacts first, as Bale shows it), groups and channels from state.groups; also the public id (nick).
  function nameByUid(uid) {
    const n = Number(uid);
    if (!n) return { ok: false, reason: 'no-uid' };
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState();
    const group = n >= 4294967296;
    const id = group ? n - 4294967296 : n;
    if (group) {
      const g = mapGet(state.groups && state.groups.groups, id);
      return g ? { ok: true, name: g.title || g.name || '', nick: g.nick || '', kind: 'group' } : { ok: false, reason: 'not-loaded' };
    }
    const u = mapGet(state.users && state.users.users, id);
    return u ? { ok: true, name: u.localName || u.name || u.nick || '', nick: u.nick || '', kind: 'user' } : { ok: false, reason: 'not-loaded' };
  }
  function mutedOf(state, peer) {
    const s = state.settings && state.settings.settings;
    if (!s || !peer) return false;
    const key = `category.all.notification.chat.${peer.type === PRIVATE ? 'PRIVATE_' : 'GROUP_'}${peer.id}.enabled`;
    const v = typeof s.get === 'function' ? s.get(key) : s[key];
    return v === false || v === 'false';
  }
  function hiddenSet(state) {
    const h = state.dialogsStore && state.dialogsStore.fullDialogs && state.dialogsStore.fullDialogs.hiddenDialogs;
    return h && typeof h.has === 'function' ? h : null;
  }
  // Bale's own text of a message (its module 94958-style helper): text, a caption, or the inner message of a wrapper.
  function textOf(msg) {
    if (!msg || typeof msg !== 'object') return '';
    if (msg.textMessage) return msg.textMessage.text || '';
    if (msg.documentMessage) return (msg.documentMessage.caption && msg.documentMessage.caption.text) || '';
    for (const k of ['purchaseMessage', 'templateMessage']) {
      const inner = msg[k] && (msg[k].msg || msg[k].generalMessage);
      if (inner) return textOf(inner);
    }
    return '';
  }
  const KIND = { documentMessage: 'پیوست', albumMessage: 'آلبوم', stickerMessage: 'استیکر', voiceMessage: 'پیام صوتی', contactMessage: 'مخاطب', locationMessage: 'مکان', pollMessage: 'نظرسنجی', giftPacketMessage: 'هدیه' };
  function kindOf(msg) {
    if (!msg || typeof msg !== 'object') return '';
    if (msg.documentMessage) {
      const d = msg.documentMessage, ext = d.ext || {};
      if (ext.photo || /^image\//.test(d.mimeType || '')) return 'عکس';
      if (ext.video || /^video\//.test(d.mimeType || '')) return 'ویدیو';
      if (ext.voice || /^audio\//.test(d.mimeType || '')) return 'صوت';
      return 'فایل';
    }
    const k = Object.keys(msg).find((x) => KIND[x] && msg[x]);
    return k ? KIND[k] : '';
  }
  // A message's content as Bale reads it (module 37574 `I4`): a forwarded message has `message.emptyMessage` and its
  // content in `quotedMessage.quotedMessageContent`. Reading only `message` missed every forwarded file (owner,
  // 2026-12-20: four photos selected, one of them forwarded, the ZIP had three).
  function contentOf(mc) {
    if (!mc) return null;
    const q = mc.quotedMessage && mc.quotedMessage.quotedMessageContent;
    return mc.message && mc.message.emptyMessage && q ? q : mc.message;
  }
  // The selection with every album opened into its files, for batch-save/ (owner, 2026-12-20: four photos sent in a
  // row, one ZIP of three). Bale's selection holds an album through `SL` (chunk 1587 module 61632 `D`): each media of
  // `albumMessage.mediaList` ({randomId, media, date}) becomes the history message with that rid, else a copy of the
  // album message with `message: {documentMessage: media}`; when the album message's own rid is one of its media's
  // randomId, that entry is the album message itself, which has no documentMessage. Opened here: every media of an
  // album message (also `albumMessage.items` [{messageId:{rid,date}, documentMessage}]) is an entry of its own; an
  // entry already there by rid (or, for an album's media, by fileId) is not repeated.
  // → [{mc, rid, date, content, doc|null, fromAlbum}]
  const docIn = (c) => (c && c.documentMessage && c.documentMessage.fileId != null ? c.documentMessage : null);
  function expandSelection(list) {
    const out = []; const rids = new Set(); const files = new Set();
    const push = (e) => {
      if (rids.has(e.rid)) return;
      if (e.doc && e.fromAlbum && files.has(String(e.doc.fileId))) return;
      rids.add(e.rid); if (e.doc) files.add(String(e.doc.fileId)); out.push(e);
    };
    const plain = []; const albums = [];
    for (const mc of list || []) {
      if (!mc) continue;
      const c = contentOf(mc);
      const al = c && c.albumMessage;
      const media = al ? (Array.isArray(al.mediaList) && al.mediaList.length ? al.mediaList.map((m) => ({ rid: m.randomId, date: m.date, doc: m.media || m.documentMessage })) : Array.isArray(al.items) ? al.items.map((m) => ({ rid: m.messageId && m.messageId.rid, date: m.messageId && m.messageId.date, doc: m.documentMessage })) : []) : [];
      const withDoc = media.filter((m) => m.doc && m.doc.fileId != null);
      if (withDoc.length) albums.push({ mc, media: withDoc });
      else plain.push({ mc, rid: mc.rid != null ? String(mc.rid) : '', date: Number(mc.date) || 0, content: c, doc: docIn(c), fromAlbum: false });
    }
    // Plain entries first, so a media already selected as its own message keeps that message (sender, caption).
    for (const e of plain) if (e.doc) push(e);
    for (const { mc, media } of albums) {
      media.forEach((m, i) => push({ mc, rid: m.rid != null ? String(m.rid) : `${mc.rid}-${i}`, date: Number(m.date != null ? m.date : (Number(mc.date) || 0) + i) || 0, content: { documentMessage: m.doc }, doc: m.doc, fromAlbum: true }));
    }
    for (const e of plain) if (!e.doc) { if (!e.rid || !rids.has(e.rid)) { if (e.rid) rids.add(e.rid); out.push(e); } }
    return out;
  }
  function describe(state, mc, myId, peer) {
    const c = contentOf(mc);
    const text = textOf(c) || textOf(mc.message);
    const kind = kindOf(c);
    let sender;
    if (mc.isOut || (myId != null && mc.senderUid === myId)) sender = '';
    else if (mc.senderUid && mc.senderUid !== (peer && peer.id)) sender = nameOf(state, { type: PRIVATE, id: mc.senderUid });
    else sender = nameOf(state, peer);
    return { date: Number(mc.date), rid: mc.rid != null ? String(mc.rid) : '', out: !!(mc.isOut || (myId != null && mc.senderUid === myId)), sender, text, kind, file: fileInfo(c) };
  }
  // A message's file for batch-save/ (name, type, size, Bale's kind, duration in seconds), or null.
  function fileInfo(msg) {
    const d = msg && msg.documentMessage;
    if (!d || d.fileId == null) return null;
    const x = d.ext || {};
    const kind = x.documentExVoice ? 'voice' : x.documentExPhoto ? 'photo' : x.documentExVideo ? 'video' : x.documentExGif ? 'gif' : (x.documentExAudio || x.documentExMusic || /^audio\//.test(d.mimeType || '')) ? 'audio' : 'document';
    const ex = x.documentExVoice || x.documentExVideo || x.documentExAudio || x.documentExMusic || x.documentExGif || {};
    return { name: String(d.name || ''), mime: String(d.mimeType || ''), size: Number(d.fileSize) || 0, kind, duration: Number(ex.duration) || 0, w: Number(ex.width || (x.documentExPhoto && x.documentExPhoto.width)) || 0, h: Number(ex.height || (x.documentExPhoto && x.documentExPhoto.height)) || 0 };
  }

  // Pinned chats of the «all» list, in the order Bale shows them: fullDialogs.pinnedDialogs is Map<folderId,
  // Set<peerId>> filled in the server's order (reducers pinnedDialogs / ReplacePinned); the «all» folder is id 0
  // (currentCategory defaults to {type:'folder', id: EXPEERTYPE_UNKNOWN = 0}). Returns Map<uid string, position>.
  function pinOrder(fd) {
    const pd = fd && fd.pinnedDialogs;
    const get = (id) => (pd ? (typeof pd.get === 'function' ? pd.get(id) : pd[id]) : null);
    const set = get(0) || get('0');
    const m = new Map();
    if (set && typeof set[Symbol.iterator] === 'function') Array.from(set).forEach((id, i) => m.set(String(id), i));
    return m;
  }
  // Bale's order for the «all» list: pinned chats first in their own order, then the rest by last activity.
  const baleOrder = (a, b) => (a.pin >= 0 || b.pin >= 0 ? (a.pin < 0 ? 1 : b.pin < 0 ? -1 : a.pin - b.pin) : b.date - a.date);

  function unreadList() {
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState();
    const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
    if (!fd || !fd.dialogs) return { ok: false, reason: 'no-dialogs' };
    const hidden = hiddenSet(state);
    const all = mapValues(fd.dialogs).filter((d) => d && d.peer && d.peer.id != null);
    const cur = fd.currentPeer;
    const pins = pinOrder(fd);
    const list = [];
    let muted = 0;
    for (const d of all) {
      const count = Number(d.unreadCount) || 0;
      const marked = !!(d.markedAsUnread || d.isMarkedAsUnread);
      const isCur = !!(cur && cur.id != null && urlUid(cur) === urlUid(d.peer));
      if (!count && !marked && !isCur) continue;
      if (hidden && (hidden.has(d.peer.id) || hidden.has(String(d.peer.id)) || hidden.has(`${d.peer.type}_${d.peer.id}`))) continue;
      const m = mutedOf(state, d.peer);
      if (m && (count || marked)) muted++;
      const uid = urlUid(d.peer);
      const raw = String(d.peer.id);
      list.push({ uid, type: d.peer.type, count, marked, muted: m, current: isCur, date: Number(d.date) || 0, pin: pins.has(raw) ? pins.get(raw) : -1, name: nameOf(state, d.peer), last: previewOf(d) });
    }
    list.sort(baleOrder);
    return { ok: true, loaded: all.length, muted, pinned: pins.size, list };
  }

  // A one-line preview of a dialog's last message for our own rows: its text or caption, else the kind of message.
  function previewOf(d) {
    const m = d && d.message;
    const t = textOf(m).replace(/\s+/g, ' ').trim();
    const cps = Array.from(t);
    if (cps.length) return cps.length > 90 ? cps.slice(0, 90).join('') + '…' : t;
    return kindOf(m);
  }

  // ---- work mode: every chat of the folder Bale shows, except the muted ones ----
  // Bale has no such filter (2026-11-17): a folder is a fixed list of peers ({id, name, peers, unreadPeers, isReserved},
  // index bundle), the reserved ones are by type (1 private, 2 group, 3 channel, 4 bot = exInfo.exPeerType), 10 unread
  // and 11 archive, and nothing in a folder or in the settings leaves muted chats out. Its list (MainRoutes chunk,
  // selector `et`) shows for folder 0 every dialog, for 1–4 those whose exInfo.exPeerType equals the folder id, for any
  // other folder those in folder.peers, and leaves archived chats (folder 11's peers) out of every reserved folder
  // (id < 100). The same rules are applied here, then the muted chats are left out. Folders live in
  // state.folders.folders (an array); the folder shown is fullDialogs.currentCategory {type:'folder', id}.
  // Folder peers are {type, id} with Bale's peer types (1 private, 2 group); exPeer types 3 and 5 are groups too.
  const folderUid = (p) => String(Number(p.id) + ([2, 3, 5].includes(Number(p.type)) ? 4294967296 : 0));
  function workList() {
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState();
    const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
    if (!fd || !fd.dialogs) return { ok: false, reason: 'no-dialogs' };
    const cat = fd.currentCategory;
    const folderId = cat && cat.type === 'folder' && cat.id != null ? Number(cat.id) : 0;
    const folders = state.folders && Array.isArray(state.folders.folders) ? state.folders.folders : [];
    const folder = folders.find((f) => f && Number(f.id) === folderId);
    const peersOf = (f) => new Set(f && Array.isArray(f.peers) ? f.peers.filter((p) => p && p.id != null).map(folderUid) : []);
    const archived = peersOf(folders.find((f) => f && Number(f.id) === 11));
    const inFolder = folderId === 0 || [1, 2, 3, 4, 10].includes(folderId) ? null : peersOf(folder);
    const hidden = hiddenSet(state);
    const cur = fd.currentPeer;
    const pinsGet = (id) => { const pd = fd.pinnedDialogs; const s = pd ? (typeof pd.get === 'function' ? pd.get(id) : pd[id]) : null; return s && typeof s[Symbol.iterator] === 'function' ? Array.from(s).map(String) : []; };
    const pinList = pinsGet(folderId);
    const pins = new Map(pinList.map((id, i) => [id, i]));
    const list = [];
    let muted = 0, inView = 0, noType = 0;
    for (const d of mapValues(fd.dialogs)) {
      if (!d || !d.peer || d.peer.id == null || Number(d.date) < 0) continue;
      if (hidden && (hidden.has(d.peer.id) || hidden.has(String(d.peer.id)) || hidden.has(`${d.peer.type}_${d.peer.id}`))) continue;
      const uid = urlUid(d.peer);
      const count = Number(d.unreadCount) || 0;
      const marked = !!(d.markedAsUnread || d.isMarkedAsUnread);
      if (folderId < 100 && folderId !== 11 && archived.has(uid)) continue;
      if ([1, 2, 3, 4].includes(folderId)) {
        const t = d.exInfo && d.exInfo.exPeerType;
        if (t == null) noType += 1;
        if (Number(t) !== folderId) continue;
      } else if (folderId === 10) {
        if (!count && !marked) continue;
      } else if (inFolder && !inFolder.has(uid)) continue;
      inView += 1;
      const isCur = !!(cur && cur.id != null && urlUid(cur) === uid);
      const m = mutedOf(state, d.peer);
      if (m) { muted += 1; if (!isCur) continue; }
      const raw = String(d.peer.id);
      list.push({ uid, type: d.peer.type, count, marked, muted: m, current: isCur, date: Number(d.date) || 0, pin: pins.has(raw) ? pins.get(raw) : -1, name: nameOf(state, d.peer), last: previewOf(d) });
    }
    list.sort(baleOrder);
    return { ok: true, folder: folderId, folderName: folder && folder.name ? String(folder.name) : '', folders: folders.length, archived: archived.size, loaded: mapValues(fd.dialogs).length, inView, muted, noType, list };
  }

  // The archive (folder 11) for the rail button of archive-rail.js (0.5.1): how many chats it holds and how many of
  // them have unread messages and are not muted (Bale's archive row shows those names in bold).
  function archiveInfo() {
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState();
    const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
    const folders = state.folders && Array.isArray(state.folders.folders) ? state.folders.folders : [];
    const f = folders.find((x) => x && Number(x.id) === 11);
    const peers = f && Array.isArray(f.peers) ? f.peers.filter((p) => p && p.id != null) : [];
    let unread = 0;
    if (fd && fd.dialogs) {
      const want = new Set(peers.map(folderUid));
      for (const d of mapValues(fd.dialogs)) {
        if (!d || !d.peer || !want.has(urlUid(d.peer))) continue;
        if (((Number(d.unreadCount) || 0) > 0 || d.markedAsUnread) && !mutedOf(state, d.peer)) unread += 1;
      }
    }
    return { ok: true, total: peers.length, unread };
  }

  // Every chat Bale has loaded into its chat list (not only unread), newest first; used to choose favourites.
  function chatList() {
    const st = findStore();
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState();
    const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
    if (!fd || !fd.dialogs) return { ok: false, reason: 'no-dialogs' };
    const hidden = hiddenSet(state);
    const list = mapValues(fd.dialogs)
      .filter((d) => d && d.peer && d.peer.id != null)
      .filter((d) => !(hidden && (hidden.has(d.peer.id) || hidden.has(String(d.peer.id)) || hidden.has(`${d.peer.type}_${d.peer.id}`))))
      .map((d) => ({ uid: urlUid(d.peer), type: d.peer.type, date: Number(d.date) || 0, name: nameOf(state, d.peer) }));
    list.sort((a, b) => b.date - a.date);
    return { ok: true, list };
  }

  function selected() {
    const bar = document.querySelector('[data-sentry-component="SelectedModeBarFC"]');
    const f = bar && fiberOf(bar);
    const props = f && climb(currentFiber(f), (p) => (Array.isArray(p.selectedMessages) ? p : null), 60);
    if (!props) return { ok: false, reason: bar ? 'no-props' : 'no-bar' };
    const st = findStore(bar);
    const state = st ? st.getState() : {};
    const peer = props.currentPeer || (state.dialogsStore && state.dialogsStore.fullDialogs && state.dialogsStore.fullDialogs.currentPeer) || null;
    const list = selectedList(bar) || props.selectedMessages;
    const msgs = list.map((mc) => describe(state, mc, props.myId, peer)).sort((a, b) => a.date - b.date);
    // For batch-save/: albums opened into their files (expandSelection); `messages` stays one row per selected message.
    const ex = expandSelection(list);
    const expanded = ex.map((e) => (e.fromAlbum ? describe(state, { ...e.mc, rid: e.rid, date: e.date, message: e.content, quotedMessage: undefined }, props.myId, peer) : describe(state, e.mc, props.myId, peer))).sort((a, b) => a.date - b.date);
    return { ok: true, chat: nameOf(state, peer), messages: msgs, expanded, albums: ex.filter((e) => e.fromAlbum).length };
  }

  function message(target) {
    const f = target && fiberOf(target);
    const mc = f && climb(f, (p) => (p.messageContainer && p.messageContainer.date != null ? p.messageContainer : null), 60);
    if (!mc) return { ok: false, reason: f ? 'no-props' : 'no-fiber' };
    const st = findStore(target);
    const state = st ? st.getState() : {};
    const peer = state.dialogsStore && state.dialogsStore.fullDialogs && state.dialogsStore.fullDialogs.currentPeer;
    return { ok: true, chat: nameOf(state, peer), ...describe(state, mc, null, peer) };
  }

  // Is a message being edited in the composer? On a desktop browser Bale has ONE message box, #editable-message-text
  // (index module 32899 `GP`; `QB` #main-message-input is the PlainText box used only where bowser says mobile), and
  // editing loads the message into that same box. The state is the "input" slice (chunk 2736: {text, inputType,
  // replyMessage, editMessage, keyboardType, …}); Chat's composer reads `messageForEdit` = `editMessage` from it.
  function editing(target) {
    const st = findStore(target);
    if (!st) return { ok: false, reason: 'no-store' };
    const state = st.getState() || {};
    const isInput = (o) => o && typeof o === 'object' && 'editMessage' in o && 'inputType' in o;
    let slice = isInput(state.input) ? state.input : null;
    if (!slice) for (const k of Object.keys(state)) { if (isInput(state[k])) { slice = state[k]; break; } }
    if (!slice) return { ok: false, reason: 'no-input-slice' };
    return { ok: true, editing: !!slice.editMessage, inputType: String(slice.inputType || '') };
  }

  function status() {
    const st = findStore();
    const state = st ? st.getState() : null;
    const fd = state && state.dialogsStore && state.dialogsStore.fullDialogs;
    const u = unreadList();
    const cur = fd && fd.currentPeer;
    const uid = new URLSearchParams(location.search).get('uid');
    return {
      ok: true, store: !!st, dialogs: fd && fd.dialogs ? mapValues(fd.dialogs).length : -1,
      users: state && state.users && state.users.users ? mapValues(state.users.users).length : -1,
      groups: state && state.groups && state.groups.groups ? mapValues(state.groups.groups).length : -1,
      settings: !!(state && state.settings && state.settings.settings),
      unread: u.ok ? u.list.filter((x) => x.count || x.marked).length : -1, unreadMuted: u.ok ? u.muted : -1,
      unreadNamed: u.ok ? u.list.filter((x) => x.name).length : -1,
      pinnedAll: u.ok ? u.pinned : -1, pinnedUnread: u.ok ? u.list.filter((x) => x.pin >= 0 && (x.count || x.marked) && !x.muted).length : -1,
      pinnedRaw: fd && fd.pinnedDialogs ? (typeof fd.pinnedDialogs.get === 'function' ? 'map' : typeof fd.pinnedDialogs) : 'none',
      uidIsPeerId: uid && cur ? urlUid(cur) === uid : null,
      unreadReason: u.ok ? 'ok' : u.reason, foundUp: lookups.up, foundDown: lookups.down,
      ...(() => { const w = workList(); return w.ok ? { workFolder: w.folder, workFolders: w.folders, workInView: w.inView, workShown: w.list.length, workMuted: w.muted, workArchived: w.archived, workNoType: w.noType } : { workFolder: w.reason }; })(),
      stateKeys: state ? Object.keys(state).length : -1, hasDialogsStore: !!(state && state.dialogsStore), hasFullDialogs: !!fd,
    };
  }

  // ---- change notices: one when the chat-list data or the mute settings change ----
  let watched = false;
  function watch(st) {
    if (watched || typeof st.subscribe !== 'function') return;
    watched = true;
    let lastDialogs = null, lastSettings = null, lastCat = null, lastFolders = null, lastCur = null, timer = null;
    st.subscribe(() => {
      const s = st.getState();
      const fd = s.dialogsStore && s.dialogsStore.fullDialogs;
      const d = fd && fd.dialogs;
      const set = s.settings && s.settings.settings;
      // The folder shown and the folders' contents too: work mode follows Bale's folder tabs.
      const cat = fd && fd.currentCategory;
      const fol = s.folders && s.folders.folders;
      // The open chat too: list-filter-main.js keeps it in a filtered list.
      const cp = fd && fd.currentPeer;
      if (d === lastDialogs && set === lastSettings && cat === lastCat && fol === lastFolders && cp === lastCur) return;
      lastDialogs = d; lastSettings = set; lastCat = cat; lastFolders = fol; lastCur = cp;
      if (timer) return;
      timer = setTimeout(() => { timer = null; document.dispatchEvent(new CustomEvent('balepatch:data-changed')); }, 500);
    });
  }

  // ---- Bale's own chat-row menu for a row of our unread view ----
  // Bale's chat list (ScrollableDialogs.tsx > DialogItemWrapper.tsx, MainRoutes chunk) draws each row from a component
  // whose props carry the chat's {peer}; the row's element (aria-label="dialog-item") or one near it has a React
  // onContextMenu handler that opens Bale's menu at the event's clientX/clientY. React reads its handlers from the DOM
  // element's __reactProps$… at the root listener, so a contextmenu event dispatched on that element opens the same menu.
  // The list is virtualised: a row out of view is not in the DOM ('no-row'); the caller scrolls the list and asks again.
  const propsOf = (el) => { const k = Object.keys(el).find((key) => key.startsWith('__reactProps$')); return k ? el[k] : null; };
  function rowUid(row) {
    return climb(fiberOf(row), (p) => {
      const peer = p.peer || (p.minDialog && p.minDialog.peer) || (p.dialog && p.dialog.peer);
      return peer && peer.id != null ? urlUid(peer) : null;
    }, 14);
  }
  const rowStats = { asks: 0, opened: 0, noRow: 0, noHandler: 0 };
  function rowMenu(msg) {
    rowStats.asks += 1;
    const uid = String(msg.uid);
    const rows = Array.from(document.querySelectorAll('[aria-label="dialog-item"]')).filter((r) => r.getClientRects().length && !r.closest('.bp-ui'));
    const row = rows.find((r) => rowUid(r) === uid);
    if (!row) { rowStats.noRow += 1; return { ok: false, reason: 'no-row', rows: rows.length }; }
    const near = [row, ...row.querySelectorAll('*')];
    for (let n = row.parentElement, i = 0; n && i < 3 && n.querySelectorAll('[aria-label="dialog-item"]').length === 1; n = n.parentElement, i++) near.push(n);
    const el = near.find((n) => { const p = propsOf(n); return p && typeof p.onContextMenu === 'function'; });
    if (!el) { rowStats.noHandler += 1; return { ok: false, reason: 'no-handler' }; }
    const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 2, buttons: 2 }));
    rowStats.opened += 1;
    return { ok: true };
  }

  // ---- chat colours: Bale's chat-list rows get data-bp-uid (their chat id) and, for a chat given a colour,
  // data-bp-color="<name>" and data-bp-pseudo="before|after" (the pseudo-element Bale does not use, on which
  // chat-colors.css draws the tint). Only attributes are written; the colours come from chat-colors.js
  // ('balepatch:colors' {map: {uid: name}}). An unthrottled observer runs before paint, so a row scrolled into view is
  // never drawn uncoloured first.
  //
  // Since 0.4.14 every place Bale draws a chat as a row is coloured, not only the chat list (owner, 2026-11-16: «همه جا،
  // فهرست جستجو / جستجوهای اخیر و هر جای دیگه»). All of them render Dialog.tsx's ListItem, a div that carries
  // data-sentry-element="DialogList" (search results, recent searches, contacts, the forward list…); only the chat list
  // also gives it aria-label="dialog-item". The innermost of those elements is taken as the row, so a wrapper and the
  // row inside it are never both tinted.
  const ROW_SEL = '[data-sentry-element="DialogList"], [aria-label="dialog-item"]';
  function chatRows() {
    const out = [];
    for (const el of document.querySelectorAll(ROW_SEL)) {
      if (el.closest('.bp-ui') || el.querySelector(ROW_SEL)) continue;
      out.push(el);
    }
    return out;
  }
  const curUid = () => { try { return new URLSearchParams(location.search).get('uid') || ''; } catch (_) { return ''; } };
  let colorMap = {};
  const colorStats = { rows: 0, listRows: 0, otherRows: 0, tagged: 0, colored: 0, coloredOther: 0, pseudoBefore: 0, pseudoAfter: 0, pseudoNone: 0, staticMade: 0 };
  function pseudoFor(row) {
    const free = (w) => { const c = getComputedStyle(row, w).content; return !c || c === 'none' || c === 'normal'; };
    if (free('::before')) return 'before';
    if (free('::after')) return 'after';
    return '';
  }
  function tagRows() {
    const rows = chatRows();
    const cur = curUid();
    let colored = 0, coloredOther = 0, listRows = 0;
    for (const row of rows) {
      const inList = row.getAttribute('aria-label') === 'dialog-item';
      if (inList) listRows += 1;
      const uid = rowUid(row);
      if (!uid) { if (row.hasAttribute('data-bp-uid')) row.removeAttribute('data-bp-uid'); continue; }
      if (row.getAttribute('data-bp-uid') !== uid) row.setAttribute('data-bp-uid', uid);
      const c = colorMap[uid];
      if (!c) {
        if (row.hasAttribute('data-bp-color')) { row.removeAttribute('data-bp-color'); row.removeAttribute('data-bp-pseudo'); }
        if (row.hasAttribute('data-bp-cur')) row.removeAttribute('data-bp-cur');
        continue;
      }
      colored += 1;
      if (!inList) coloredOther += 1;
      if (row.getAttribute('data-bp-color') !== c) row.setAttribute('data-bp-color', c);
      // The open chat, drawn a little stronger so a coloured row still shows it is the one open.
      const isCur = inList && uid === cur;
      if (isCur !== row.hasAttribute('data-bp-cur')) { if (isCur) row.setAttribute('data-bp-cur', ''); else row.removeAttribute('data-bp-cur'); }
      if (!row.hasAttribute('data-bp-pseudo')) {
        const ps = pseudoFor(row);
        row.setAttribute('data-bp-pseudo', ps || 'none');
        if (ps === 'before') colorStats.pseudoBefore += 1; else if (ps === 'after') colorStats.pseudoAfter += 1; else colorStats.pseudoNone += 1;
        if (getComputedStyle(row).position === 'static') { row.setAttribute('data-bp-rel', ''); colorStats.staticMade += 1; }
      }
    }
    colorStats.rows = rows.length;
    colorStats.listRows = listRows;
    colorStats.otherRows = rows.length - listRows;
    colorStats.colored = colored;
    colorStats.coloredOther = coloredOther;
    colorStats.tagged = document.querySelectorAll('[data-bp-uid]').length;
  }
  // For the check snippet: is the tint really drawn on the coloured rows (our CSS present and winning), and do the
  // saved chat ids exist among the chats Bale has loaded (a mismatch means the key from the address is not the row's id)?
  function colorCheck() {
    let drawn = 0, notDrawn = 0;
    for (const row of chatRows()) {
      if (!row.hasAttribute('data-bp-color') || !row.getClientRects().length) continue;
      const ps = row.getAttribute('data-bp-pseudo');
      const cs = ps === 'before' || ps === 'after' ? getComputedStyle(row, '::' + ps) : getComputedStyle(row);
      const on = ps === 'before' || ps === 'after' ? cs.content !== 'none' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' : cs.backgroundImage !== 'none';
      if (on) drawn += 1; else notDrawn += 1;
    }
    let known = -1;
    // Pinned chats (owner, 2026-11-16: «رنگ‌ها را در رابطه با پین‌شده‌ها نشان نمی‌دهد»): saved colours of pinned chats,
    // how many of their rows are on screen, tagged with the right id, and really tinted.
    const pin = { saved: 0, rows: 0, tagged: 0, drawn: 0, untagged: 0 };
    try {
      const st = findStore();
      const fd = st && st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs;
      const d = fd && fd.dialogs;
      if (d && typeof d.forEach === 'function') {
        const ids = new Set();
        d.forEach((v) => { if (v && v.peer && v.peer.id != null) ids.add(urlUid(v.peer)); });
        known = Object.keys(colorMap).filter((k) => ids.has(k)).length;
      }
      const rawPins = pinOrder(fd);
      const pins = new Set();
      if (d && typeof d.forEach === 'function') d.forEach((v) => { if (v && v.peer && rawPins.has(String(v.peer.id))) pins.add(urlUid(v.peer)); });
      const visible = Array.from(document.querySelectorAll('[aria-label="dialog-item"]')).filter((r) => r.getClientRects().length && !r.closest('.bp-ui'));
      for (const uid of Object.keys(colorMap)) {
        if (!pins.has(uid)) continue;
        pin.saved += 1;
        const row = visible.find((r) => rowUid(r) === uid);
        if (!row) continue;
        pin.rows += 1;
        if (row.getAttribute('data-bp-uid') === uid && row.getAttribute('data-bp-color')) pin.tagged += 1;
        const ps = row.getAttribute('data-bp-pseudo');
        const cs = ps === 'before' || ps === 'after' ? getComputedStyle(row, '::' + ps) : null;
        if (cs && cs.content !== 'none' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') pin.drawn += 1;
      }
      pin.untagged = visible.filter((r) => !r.hasAttribute('data-bp-uid')).length;
    } catch (_) { known = -2; }
    return { mapSize: Object.keys(colorMap).length, known, pinSaved: pin.saved, pinRows: pin.rows, pinTagged: pin.tagged, pinDrawn: pin.drawn, untagged: pin.untagged, drawn, notDrawn };
  }
  let tagging = false;
  const runTag = () => {
    if (tagging) return;
    tagging = true;
    try { tagRows(); } catch (_) { /* never break the page */ } finally { rowObserver.takeRecords(); tagging = false; }
  };
  const rowObserver = new MutationObserver(runTag);
  // characterData too: when Bale's virtual list reuses a row element for another chat only its texts may change.
  rowObserver.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  // A slow safety net for any change the observer does not see (an avatar or a prop swapped in place).
  setInterval(() => { if (Object.keys(colorMap).length) runTag(); }, 1500);
  document.addEventListener('balepatch:colors', (e) => {
    try { colorMap = JSON.parse(e.detail || '{}').map || {}; } catch (_) { colorMap = {}; }
    runTag();
  });
  // If chat-colors.js (isolated world) started first, its first message went unheard: ask for the colours again.
  document.dispatchEvent(new CustomEvent('balepatch:colors-ask'));

  // ---- longer previews: the tooltip of a chat row's last-message line (owner, 2026-11-16: four times as much) ----
  // DialogItem (Dialog.tsx, chunk 3254) cuts the row's secondaryText to 100 characters plus "..." in a useMemo and
  // BottomBlock.tsx hands that string to the row's text line as its `title`, so the browser's tooltip shows at most
  // 100 characters. secondaryText itself is the whole text (index bundle formatter `_h`: a text message's text, or an
  // icon, a space and the caption), and the dialog in the store keeps the last message. When the pointer enters a row,
  // every `title` in it that is Bale's cut preview is replaced by the same text up to PREVIEW_MAX characters. Only when
  // the cut text is found again in the message (so a draft, "typing…" or a search hit is left alone). React writes the
  // attribute again only when its prop changes, and the next hover fixes that.
  const PREVIEW_MAX = 400;
  const previewStats = { hovers: 0, titles: 0, longer: 0, noDialog: 0, noText: 0, noMatch: 0, short: 0 };
  function dialogFor(row) {
    const p = climb(fiberOf(row), (pp) => (pp.dialog && pp.dialog.message ? { dialog: pp.dialog } : pp.peer || (pp.minDialog && pp.minDialog.peer) ? { peer: pp.peer || pp.minDialog.peer } : null), 14);
    if (!p) return null;
    if (p.dialog) return p.dialog;
    const st = findStore(row);
    const d = st && st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs && st.getState().dialogsStore.fullDialogs.dialogs;
    const v = mapGet(d, p.peer.id);
    return v && v.peer && Number(v.peer.type) === Number(p.peer.type) ? v : null;
  }
  // The cut preview → the longer one, or '' when it cannot be matched to the message.
  function longerPreview(cut, full) {
    const head = cut.slice(0, -3);
    if (!full || !head) return '';
    let out = '';
    if (full.startsWith(head)) out = full;
    else {
      // A caption comes after an icon and a space: find where the message's own text starts in the cut preview.
      const probe = full.slice(0, Math.min(12, full.length));
      const at = head.indexOf(probe);
      if (at > 0 && at <= 8 && full.startsWith(head.slice(at))) out = head.slice(0, at) + full;
    }
    if (!out) return '';
    const cps = Array.from(out); // never split an emoji or a surrogate pair
    return cps.length > PREVIEW_MAX ? cps.slice(0, PREVIEW_MAX).join('') + '...' : out;
  }
  function lengthenPreview(row) {
    const cuts = Array.from(row.querySelectorAll('[title]')).filter((n) => { const t = n.getAttribute('title'); return t.length >= 100 && t.endsWith('...') && n.getAttribute('data-bp-long') !== t; });
    if (!cuts.length) return;
    previewStats.titles += cuts.length;
    const dialog = dialogFor(row);
    if (!dialog) { previewStats.noDialog += 1; return; }
    const full = textOf(dialog.message);
    if (!full) { previewStats.noText += 1; return; }
    for (const n of cuts) {
      const cut = n.getAttribute('title');
      const long = longerPreview(cut, full);
      if (!long) { previewStats.noMatch += 1; continue; }
      if (long.length <= cut.length) { previewStats.short += 1; continue; }
      n.setAttribute('title', long);
      n.setAttribute('data-bp-long', long);
      previewStats.longer += 1;
    }
  }
  const onPreviewHover = (e) => {
    const t = e.target;
    const row = t && t.closest ? t.closest(ROW_SEL) : null;
    if (!row || row.closest('.bp-ui')) return;
    previewStats.hovers += 1;
    try { lengthenPreview(row); } catch (_) { /* never break the page */ }
  };
  window.addEventListener('pointerover', onPreviewHover, true);
  window.addEventListener('mouseover', onPreviewHover, true);

  const answer = (detail) => document.dispatchEvent(new CustomEvent('balepatch:data-result', { detail: JSON.stringify(detail) }));
  document.addEventListener('balepatch:data', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    try {
      if (msg.cmd === 'unread') answer(unreadList());
      else if (msg.cmd === 'work') answer(workList());
      else if (msg.cmd === 'archive') answer(archiveInfo());
      else if (msg.cmd === 'folder') { const st = findStore(); const fd = st && st.getState().dialogsStore && st.getState().dialogsStore.fullDialogs; const c = fd && fd.currentCategory; answer(c ? { ok: true, type: c.type, id: c.id } : { ok: false, reason: st ? 'no-category' : 'no-store' }); }
      else if (msg.cmd === 'chats') answer(chatList());
      else if (msg.cmd === 'name') answer(nameByUid(msg.uid));
      else if (msg.cmd === 'selected') answer(selected());
      else if (msg.cmd === 'message') answer(message(e.target));
      else if (msg.cmd === 'editing') answer(editing(e.target));
      else if (msg.cmd === 'status') answer(status());
      else if (msg.cmd === 'rowmenu') answer(rowMenu(msg));
      else if (msg.cmd === 'rowuid') { const r = e.target && e.target.closest ? (e.target.closest(ROW_SEL) || e.target) : null; const uid = r ? rowUid(r) : null; answer(uid ? { ok: true, uid } : { ok: false, reason: 'no-peer' }); }
      else if (msg.cmd === 'rowstats') answer({ ok: true, ...rowStats });
      else if (msg.cmd === 'previewstats') answer({ ok: true, max: PREVIEW_MAX, ...previewStats });
      else if (msg.cmd === 'colorstats') answer({ ok: true, ...colorStats, ...colorCheck() });
      else answer({ ok: false, reason: 'unknown-cmd' });
    } catch (err) {
      answer({ ok: false, reason: 'error-' + ((err && err.name) || 'x') });
    }
  });
  // ---- shared with list-filter-main.js (also MAIN world): the store and Bale's own mute rule ----
  window[Symbol.for('balepatch.data')] = {
    store: () => findStore(),
    mutedOf,
    nameOf,
    expandSelection,
    selectedList,
    selectedRead: () => ({ ...selRead }),
    dialogOf: (state, peer) => { const fd = state.dialogsStore && state.dialogsStore.fullDialogs; return fd ? mapGet(fd.dialogs, peer.id) : null; },
  };
})();
