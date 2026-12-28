// Runs in the PAGE's own world (manifest "world": "MAIN"): files and photos in a chat can be dragged out of Bale to the
// desktop, a folder, another program or another web page.
//
// From Bale's public code (2026-11-28):
// - A message's file is `documentMessage` {fileId, accessHash, fileSize, name, mimeType, ext:{documentExPhoto |
//   documentExVideo | documentExGif | documentExVoice …}}: in the props of an album item (AlbumMedia.tsx:
//   `documentMessage`, `mediaId`), in the message's `messageContainer.message` / `message`, and in the media viewer's
//   `currentMedia.content`. A document is drawn as DefaultBubble > BaseBubble div > `a` (Document.Message.tsx); the
//   `data-testid="document-message"` it passes stops at BaseBubble, which puts only class, style and ref on the page.
// - Downloaded files live in a second redux store (FilesSlice, chunk 5334 module 7041), behind its own react-redux
//   context: `state.files` is a Map fileId → {file (a Blob once downloaded or read back from Bale's cache), url (a plain
//   address from `webSdk.core.filesModule.getFileUrl(fileLocation)`, which Bale's video player asks for), isLoading}.
//   `Files/Download` {fileLocation, type, fileName, mimeType, size, …} is what Bale's own download arrow dispatches.
// - Bale's chat area has a drop zone (MainRoutes, the upload hook) whose onDragStart calls `dataTransfer.clearData()`,
//   which is why nothing could be dragged out before: React would clear whatever a drag carried. Here the dragstart is
//   taken at the window in the capture phase, filled and stopped, so React's handler never sees it.
// - A protected chat (content protection) adds onDragStart/onCopy handlers that cancel the drag; those are respected.
//
// The drag carries only Chrome's `DownloadURL` ("mime:name:url"; on Windows Chrome offers the drop target a file
// (CF_HDROP) that it downloads from that address, a blob: of the file already here or Bale's own file address).
// When neither the file nor its address is known yet, the drag is cancelled and Bale's own download is started.
// Nothing is sent anywhere by this file except Bale's own two calls (the address and the download), on the owner's
// pointer. Counters go to the isolated world through 'balepatch:filedrag' → 'balepatch:filedrag-state' (no names).
(function () {
  'use strict';
  if (window.__balePatchFileDragMain) return;
  window.__balePatchFileDragMain = true;

  const st = {
    downs: 0, armed: 0, starts: 0, waits: 0, withBlob: 0, withUrl: 0, withFile: 0, none: 0, downloads: 0, prefetch: 0, prefetchFailed: 0,
    urlArrived: 0, protectedSkips: 0, noInfo: 0, ownDrops: 0, ends: 0, endsNone: 0, errors: 0, lastError: '', lastKind: '',
    filesStore: false, sdk: false, lastSrc: '', frameLoaded: false, copyAsks: 0, copyNoFile: 0, copyWaited: 0, copyDownloads: 0, copySent: 0, copySaved: 0, copySaveMs: -1, copied: 0, copyNoHost: 0, copyErrors: 0, lastCopyError: '', copyNoFrame: 0, downloadUrlDrags: 0, hovers: 0, armedHover: 0, armedPress: 0, downPrevented: 0, dragPrevented: 0, otherDrags: 0, miss: '',
  };
  const err = (e) => { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 80); };
  const note = (code) => document.dispatchEvent(new CustomEvent('balepatch:filedrag-note', { detail: code }));

  const reactKey = (n, pre) => Object.keys(n).find((k) => k.startsWith(pre));
  const fiberOf = (el) => {
    for (let n = el; n && n !== document; n = n.parentNode) {
      const k = reactKey(n, '__reactFiber$');
      if (k) return n[k];
    }
    return null;
  };
  const isStore = (s) => s && typeof s === 'object' && typeof s.dispatch === 'function' && typeof s.getState === 'function';
  const filesMap = (s) => { try { const f = s.getState().files; return f && typeof f.get === 'function' ? f : null; } catch (_) { return null; } };

  // ---- the files store and the client object ----
  let filesStore = null; let sdk = null;
  function scanUp(from) {
    for (let f = fiberOf(from), i = 0; f && i < 6000; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p || typeof p !== 'object') continue;
      const cands = [p.store, p.value && p.value.store];
      for (const s of cands) if (!filesStore && isStore(s) && filesMap(s)) filesStore = s;
      if (!sdk && p.value && p.value.webSdk && p.value.webSdk.core) sdk = p.value.webSdk;
      if (filesStore && sdk) break;
    }
  }
  function scanDown() {
    const roots = [document.getElementById('root'), ...document.body.children];
    for (const el of roots) {
      if (!el) continue;
      const key = reactKey(el, '__reactContainer$');
      if (!key) continue;
      const stack = [el[key]]; let n = 0;
      while (stack.length && n < 30000 && !(filesStore && sdk)) {
        const f = stack.pop(); n++;
        if (!f) continue;
        const p = f.memoizedProps;
        if (p && typeof p === 'object') {
          for (const s of [p.store, p.value && p.value.store]) if (!filesStore && isStore(s) && filesMap(s)) filesStore = s;
          if (!sdk && p.value && p.value.webSdk && p.value.webSdk.core) sdk = p.value.webSdk;
        }
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
    }
  }
  function ensure(from) {
    if (!filesStore || !sdk) scanUp(from);
    if (!filesStore || !sdk) scanDown();
    st.filesStore = !!filesStore; st.sdk = !!sdk;
  }
  const entry = (id) => { const m = filesStore && filesMap(filesStore); return (m && id != null && (m.get(id) || m.get(String(id)))) || null; };

  // ---- which file is under the pointer ----
  const isDoc = (d) => d && typeof d === 'object' && d.fileId != null && (d.fileSize != null || d.mimeType != null);
  function docIn(p) {
    if (isDoc(p.documentMessage)) return { doc: p.documentMessage, rid: p.mediaId ?? p.rid };
    const mc = p.messageContainer;
    if (mc && mc.message && isDoc(mc.message.documentMessage)) return { doc: mc.message.documentMessage, rid: mc.rid, peer: p.peer, date: mc.date };
    // A forwarded message: content in quotedMessage.quotedMessageContent (Bale's module 37574 `I4`).
    const fq = mc && mc.message && mc.message.emptyMessage && mc.quotedMessage && mc.quotedMessage.quotedMessageContent;
    if (fq && isDoc(fq.documentMessage)) return { doc: fq.documentMessage, rid: mc.rid, peer: p.peer, date: mc.date };
    if (p.message && isDoc(p.message.documentMessage)) return { doc: p.message.documentMessage, rid: p.rid, peer: p.peer, date: p.timestamp ?? p.date };
    const cm = p.currentMedia;
    if (cm && cm.content && isDoc(cm.content.documentMessage)) return { doc: cm.content.documentMessage, rid: cm.rid, peer: cm.peer, date: cm.date };
    return null;
  }
  function infoAt(el) {
    let peer = null; let found = null;
    for (let f = fiberOf(el), i = 0; f && i < 60; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p || typeof p !== 'object') continue;
      if (!found) found = docIn(p);
      if (found && !peer && p.peer && typeof p.peer === 'object' && p.peer.id != null) peer = p.peer;
      if (found && (found.peer || peer)) break;
    }
    if (found && !found.peer && peer) found.peer = peer;
    return found;
  }
  // Content protection (Bale's useContentProtection, chunk 5740): onDragStart + onCopy handlers with user-select:none.
  function isProtected(el, stop) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const k = reactKey(n, '__reactProps$');
      const p = k && n[k];
      if (p && typeof p.onDragStart === 'function' && typeof p.onCopy === 'function') return true;
    }
    return false;
  }
  const VIEWER = '#VideoContentWrapper, [data-sentry-source-file="MediaView.modal.tsx"], [data-sentry-component*="MediaView"]';
  const MEDIA = 'img, video, canvas';
  const big = (m) => { const r = m.getBoundingClientRect(); return r.width >= 56 && r.height >= 56; };
  // The part of a message that may start a drag. Found by what is under the pointer and by React's props, not by
  // test ids: Bale's BaseBubble does not pass `data-testid="document-message"` on to the page (0.4.37 looked for it
  // and found no document), and a photo may have a layer over it (time, progress, a gradient).
  // - a document: the row that holds its icon and name (DOC_ROW), in a message whose props carry the file;
  // - a photo / video / gif bigger than an avatar, the topmost under the pointer, even under another layer; the drag
  //   source is then the smallest element that holds both the pressed element and the picture.
  // A document's row: an `a` without href until December 2026; since the build of 2026-12-28 a div
  // [data-prevent-context-menu-mobile] > [circle or thumbnail, div.file_info > div.file_meta > [p name, p size]].
  const DOC_ROW = 'a:not([href]), div[data-prevent-context-menu-mobile]:has(> div:not([data-prevent-context-menu-mobile]) > div > p[dir="auto"]:first-child:not(:last-child))';
  function handleAt(target, x, y) {
    if (!(target instanceof Element)) { st.miss = 'no-element'; return null; }
    const box = target.closest('.message-item, ' + VIEWER);
    if (!box) { st.miss = 'outside'; return null; }
    let media = target.closest(MEDIA);
    if (!media && typeof x === 'number' && document.elementsFromPoint) {
      for (const el of document.elementsFromPoint(x, y)) {
        if (!box.contains(el)) break;
        if (el.matches(MEDIA)) { media = el; break; }
      }
    }
    if (media && big(media)) {
      const info = infoAt(media);
      if (!info) { st.miss = 'media-no-file'; return null; }
      let el = media.parentElement;
      while (el && el !== box && !el.contains(target)) el = el.parentElement;
      if (!el || el === box) el = media.parentElement;
      return { el, media, box, info };
    }
    const a = target.closest('a[href]') ? null : target.closest(DOC_ROW);
    if (a && box.contains(a)) {
      const info = infoAt(a);
      if (info) return { el: a, media: null, box, info };
      st.miss = 'link-no-file'; return null;
    }
    st.miss = media ? 'small' : 'no-file-here';
    return null;
  }
  const selecting = () => !!document.querySelector('[data-sentry-component="SelectedModeBarFC"]');

  function kindOf(doc) {
    const x = doc.ext || {};
    if (x.documentExPhoto) return 'PHOTO';
    if (x.documentExVideo) return 'VIDEO';
    if (x.documentExGif) return 'GIF';
    if (x.documentExVoice) return 'VOICE';
    if (x.documentExAudio || x.documentExMusic) return 'AUDIO';
    return 'DOCUMENT';
  }
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf' };
  function nameOf(info, blob) {
    const mime = (info.doc.mimeType || (blob && blob.type) || '').toLowerCase();
    let name = String(info.doc.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
    if (!name) {
      const d = new Date(Number(info.date) || Date.now());
      const p2 = (n) => String(n).padStart(2, '0');
      name = `bale-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    }
    if (!/\.[a-z0-9]{1,6}$/i.test(name)) { const e = EXT[mime] || (mime.split('/')[1] || '').replace(/[^a-z0-9]/g, '').slice(0, 5); if (e) name += '.' + e; }
    return { name, mime: mime || 'application/octet-stream' };
  }
  const fileLoc = (doc) => {
    const l = { fileId: doc.fileId, accessHash: doc.accessHash };
    if (doc.fileStorageVersion != null) l.fileStorageVersion = doc.fileStorageVersion;
    return l;
  };

  // Ask Bale for the file's address ahead of the drag (the drag's data must be set at once, when it starts).
  const asked = new Map(); // fileId → time asked
  function prefetch(info) {
    const id = info.doc.fileId; const e = entry(id);
    if (!sdk || (e && (e.file || e.url))) return;
    const t = asked.get(id);
    if (t && Date.now() - t < 120000) return;
    asked.set(id, Date.now());
    try {
      const fm = sdk.core.filesModule;
      if (!fm || typeof fm.getFileUrl !== 'function') { st.prefetchFailed += 1; return; }
      const r = fm.getFileUrl(fileLoc(info.doc));
      st.prefetch += 1;
      if (r && typeof r.catch === 'function') r.catch(() => { st.prefetchFailed += 1; });
      const t0 = Date.now();
      const check = () => { const x = entry(id); if (x && x.url) st.urlArrived += 1; else if (Date.now() - t0 < 4000) setTimeout(check, 250); };
      setTimeout(check, 250);
    } catch (e) { st.prefetchFailed += 1; err(e); }
  }

  let armed = null; // {el, media, prevDrag, prevUser, prevMediaDrag, prevMediaUser, info, at, how}
  let hoverTimer = 0; let hoverEl = null;
  const USER_DRAG = '-webkit-user-drag';
  function disarm() {
    if (!armed) return;
    const a = armed; armed = null;
    const put = (el, v) => { if (!el) return; if (v === null) el.removeAttribute('draggable'); else el.setAttribute('draggable', v); };
    const css = (el, v) => { if (!el) return; if (v) el.style.setProperty(USER_DRAG, v); else el.style.removeProperty(USER_DRAG); };
    try { put(a.el, a.prevDrag); css(a.el, a.prevUser); if (a.media) { put(a.media, a.prevMediaDrag); css(a.media, a.prevMediaUser); } } catch (_) { /* gone */ }
    a.el.removeAttribute('data-bp-fd');
  }
  // The source gets draggable=true and an inline `-webkit-user-drag: element` (Bale's stylesheet has
  // `img{-webkit-user-drag:none}` and sets `auto` on its photo, which outrank the attribute); the picture itself gets
  // `none`, so Chrome drags our element and not the image with its own data. Done on hover, so the element is ready
  // before the press: Chrome decides what a press may drag while it handles that press.
  function arm(h, how) {
    if (armed && armed.el === h.el) return true;
    disarm();
    if (isProtected(h.el, h.box)) { st.protectedSkips += 1; return false; }
    const el = h.el; const media = h.media;
    armed = { el, media, prevDrag: el.getAttribute('draggable'), prevUser: el.style.getPropertyValue(USER_DRAG), prevMediaDrag: media && media.getAttribute('draggable'), prevMediaUser: media ? media.style.getPropertyValue(USER_DRAG) : '', info: h.info, at: Date.now(), how };
    el.setAttribute('draggable', 'true');
    el.style.setProperty(USER_DRAG, 'element', 'important');
    if (media) { media.setAttribute('draggable', 'false'); media.style.setProperty(USER_DRAG, 'none', 'important'); }
    el.setAttribute('data-bp-fd', '');
    st.armed += 1; if (how === 'hover') st.armedHover += 1; else st.armedPress += 1;
    return true;
  }

  window.addEventListener('pointerover', (e) => {
    try {
      if (dragging || (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen')) return;
      if (armed && armed.el.contains(e.target)) return;
      if (selecting()) { if (armed) disarm(); return; }
      const h = handleAt(e.target, e.clientX, e.clientY);
      if (!h) { if (armed && !(e.buttons & 1)) disarm(); return; }
      st.hovers += 1;
      ensure(h.el);
      arm(h, 'hover');
      if (h.el === hoverEl) return;
      hoverEl = h.el;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        try { if (hoverEl === h.el && h.el.matches(':hover')) prefetch(h.info); } catch (x) { err(x); }
      }, 300);
    } catch (x) { err(x); }
  }, true);

  window.addEventListener('pointerdown', (e) => {
    try {
      if (e.button !== 0 || (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen')) return;
      if (selecting()) { disarm(); return; }
      const h = (armed && armed.el.contains(e.target)) ? { el: armed.el, media: armed.media, box: null, info: armed.info } : handleAt(e.target, e.clientX, e.clientY);
      if (!h) { disarm(); return; }
      st.downs += 1;
      if (!h.box) { armed.at = Date.now(); prefetch(armed.info); return; }
      ensure(h.el);
      if (arm(h, 'press')) prefetch(h.info);
    } catch (x) { err(x); }
  }, true);
  // Bale cancelling the press would stop any drag (Chrome starts none after a cancelled mousedown); counted for the snippet.
  window.addEventListener('mousedown', (e) => { if (armed && armed.el.contains(e.target)) setTimeout(() => { if (e.defaultPrevented) st.downPrevented += 1; }, 0); }, true);

  let dragging = null; // {blobUrl, at}

  // Bale's own download, for a file that is neither here nor has an address yet. Returns 'started' | 'loading' | 'no-store'.
  function startDownload(info, ent, name, mime) {
    if (!filesStore) return 'no-store';
    if (ent && ent.isLoading) return 'loading';
    filesStore.dispatch({ type: 'Files/Download', payload: { fileLocation: fileLoc(info.doc), type: kindOf(info.doc), fileName: info.doc.name || name, mimeType: info.doc.mimeType || mime, size: info.doc.fileSize || 0, rid: info.rid, sourcePeer: info.peer || undefined, origin: info.peer ? { peer: info.peer, date: info.date } : undefined, showToastOnError: true } });
    return 'started';
  }

  // ---- «رونوشت فایل» (0.4.41) ----
  // A page cannot give Telegram, the Claude app or most other programs a file while a drag is going on (Windows gets a
  // DownloadURL drag's file only once the drop has happened, and only Explorer waits for that), and Chrome 157 has no
  // chrome.downloads.drag. So the file goes on the Windows clipboard instead, as a file, for Ctrl+V anywhere: the
  // extension frame (drag-frame.js, drawn by file-drag.js) saves it once to Downloads\BalePatch and hands its path to
  // the copy helper (tools/copy-helper, a native messaging host the owner installs once), which sets CF_HDROP.
  let frameLoaded = false; let reqSeq = 0; const copies = new Map(); // req → {at}
  function frameWin() {
    const f = document.querySelector('iframe[data-bp-dragframe]');
    if (!f || !f.contentWindow || !frameLoaded) return null;
    try { return { win: f.contentWindow, origin: new URL(f.src).origin }; } catch (_) { return null; }
  }
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.bp !== 'fd-r') return;
    const f = document.querySelector('iframe[data-bp-dragframe]');
    if (!f || e.source !== f.contentWindow) return;
    if (m.stage === 'ready' || m.stage === 'pong') { frameLoaded = true; st.frameLoaded = true; return; }
    const c = copies.get(m.req);
    if (!c) return;
    if (m.stage === 'saved') { st.copySaved += 1; st.copySaveMs = Date.now() - c.at; return; }
    copies.delete(m.req);
    if (m.stage === 'copied') { st.copied += 1; note('copied'); return; }
    const code = String(m.err || '').slice(0, 80);
    if (code === 'no-host') { st.copyNoHost += 1; note('no-host'); return; }
    if (code === 'not-downloads-balepatch') { st.copyErrors += 1; st.lastCopyError = code; note('copy-folder'); return; }
    st.copyErrors += 1; st.lastCopyError = code; note('copy-error');
  });
  // The frame says 'ready' once it has loaded; this asks again in case that was before this script listened.
  const pingFrame = () => {
    const f = document.querySelector('iframe[data-bp-dragframe]');
    if (!f || !f.contentWindow) return;
    try { f.contentWindow.postMessage({ bp: 'fd', cmd: 'ping', req: '' }, new URL(f.src).origin); } catch (_) { /* not loaded */ }
  };
  setTimeout(pingFrame, 500); setTimeout(pingFrame, 2500); setInterval(() => { if (!frameLoaded) pingFrame(); }, 10000);

  // The file of a message (its picture or its document row), or of the media viewer.
  function fileOf(el) {
    if (!(el instanceof Element)) return null;
    const direct = el.matches(MEDIA) || el.closest(DOC_ROW) ? infoAt(el) : null;
    if (direct) return direct;
    const box = el.closest('.message-item, ' + VIEWER) || el;
    const cands = [...box.querySelectorAll(MEDIA)].filter(big).concat([...box.querySelectorAll(DOC_ROW)]);
    for (const c of cands) { const i = infoAt(c); if (i) return i; }
    let n = 0;
    for (const c of box.querySelectorAll('*')) { if (++n > 300) break; const i = infoAt(c); if (i) return i; }
    return null;
  }
  const hasFile = (el) => { try { return !!fileOf(el); } catch (_) { return false; } };
  // For other MAIN-world features (voice-text/): the files store, a message's file and the extension frame.
  window[Symbol.for('balepatch.files')] = { ensure, entry, infoAt, prefetch, startDownload, frameWin, isProtected, kindOf, store: () => filesStore };
  async function copyFile(el) {
    st.copyAsks += 1;
    const info = fileOf(el);
    if (!info) { st.copyNoFile += 1; note('copy-no-file'); return; }
    if (isProtected(el)) { st.protectedSkips += 1; note('copy-protected'); return; }
    ensure(el);
    const id = info.doc.fileId;
    let ent = entry(id);
    const ready = (x) => x && (x.file instanceof Blob || (typeof x.url === 'string' && x.url));
    if (!ready(ent)) {
      prefetch(info);
      st.copyWaited += 1;
      for (let t = 0; t < 30 && !ready(ent); t++) { await new Promise((r) => setTimeout(r, 200)); ent = entry(id); }
    }
    const blob = ent && ent.file instanceof Blob ? ent.file : null;
    const { name, mime } = nameOf(info, blob);
    if (!ready(ent)) {
      const how = startDownload(info, ent, name, mime);
      if (how === 'started') st.copyDownloads += 1;
      note(how === 'started' ? 'copy-downloading' : how === 'loading' ? 'copy-loading' : 'no-store');
      return;
    }
    const fw = frameWin();
    if (!fw) { st.copyNoFrame += 1; note('copy-no-frame'); return; }
    const req = 'c' + (++reqSeq) + '-' + Date.now();
    copies.set(req, { at: Date.now() });
    const msg = { bp: 'fd', cmd: 'copy', req, key: String(id), name, mime };
    if (blob) msg.blob = blob; else msg.url = ent.url;
    fw.win.postMessage(msg, fw.origin);
    st.copySent += 1;
    note('copy-working');
  }
  // From the isolated world (file-drag.js): dispatched on the message element or the viewer's picture, detail
  // 'has' (answered at once by 'balepatch:filecopy-state', "1" or "0") or 'copy'.
  document.addEventListener('balepatch:filecopy', (e) => {
    try {
      if (e.detail === 'has') document.dispatchEvent(new CustomEvent('balepatch:filecopy-state', { detail: hasFile(e.target) ? '1' : '0' }));
      else if (e.detail === 'copy') copyFile(e.target).catch(err);
    } catch (x) { err(x); }
  }, true);

  window.addEventListener('dragstart', (e) => {
    if (!armed) { if (e.target instanceof Element && e.target.closest('.message-item')) st.otherDrags += 1; return; }
    const a = armed;
    if (!(e.target instanceof Node) || !(a.el === e.target || a.el.contains(e.target))) { st.otherDrags += 1; return; }
    if (e.defaultPrevented) st.dragPrevented += 1;
    e.stopPropagation(); // Bale's drop zone clears the drag's data in its React onDragStart
    try {
      st.starts += 1;
      const id = a.info.doc.fileId;
      const ent = entry(id);
      const blob = ent && ent.file instanceof Blob ? ent.file : null;
      const { name, mime } = nameOf(a.info, blob);
      let url = '';
      let blobUrl = '';
      if (blob) { blobUrl = URL.createObjectURL(blob); url = blobUrl; st.withBlob += 1; st.lastSrc = 'blob'; } else if (ent && typeof ent.url === 'string' && ent.url) { url = ent.url; st.withUrl += 1; st.lastSrc = 'url'; }
      st.lastKind = kindOf(a.info.doc);
      if (!url) {
        e.preventDefault();
        st.none += 1; st.lastSrc = 'none';
        const askedAt = asked.get(id);
        if (askedAt && Date.now() - askedAt < 4000 && sdk) { st.waits += 1; note('wait'); disarm(); return; }
        const how = startDownload(a.info, ent, name, mime);
        if (how === 'started') st.downloads += 1;
        note(how === 'started' ? 'downloading' : how);
        disarm();
        return;
      }
      const dt = e.dataTransfer;
      dt.effectAllowed = 'copy';
      dt.setData('DownloadURL', `${mime}:${name}:${url}`);
      // No File in dt.items: Chrome cannot hand a File that is not on disk to another program, and sends its NAME as
      // text/plain instead (blink DataObject::ToWebDragData, "Fallback: only set the file name as text/plain"), which
      // programs that take text prefer over the file: on 0.4.37 a drop pasted the name everywhere (owner, 2026-11-28).
      // DownloadURL alone gives Windows a file (CF_HDROP) that Chrome downloads from the blob: or file address.
      st.downloadUrlDrags += 1;
      dragging = { blobUrl, at: Date.now() };
    } catch (x) { err(x); e.preventDefault(); disarm(); }
  }, true);

  // Our own drag over Bale's page must not reach Bale's drop zone, which would offer to send the file again.
  const ownDrag = (e) => {
    if (!dragging) return;
    e.stopPropagation();
    if (e.type === 'drop') { e.preventDefault(); st.ownDrops += 1; }
    if (e.type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
  };
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((t) => window.addEventListener(t, ownDrag, true));
  window.addEventListener('dragend', (e) => {
    if (!dragging) return;
    st.ends += 1;
    if (e.dataTransfer && e.dataTransfer.dropEffect === 'none') st.endsNone += 1;
    const d = dragging; dragging = null;
    // Chrome may still be reading the blob for a file dropped on the desktop; let it go after a while.
    if (d.blobUrl) setTimeout(() => URL.revokeObjectURL(d.blobUrl), 10 * 60 * 1000);
    disarm();
  }, true);

  document.addEventListener('balepatch:filedrag', () => {
    let now = {};
    try {
      const from = document.querySelector('.message-item') || document.querySelector('#root *');
      if (from) ensure(from);
      const m = filesStore && filesMap(filesStore);
      let blobs = 0; let urls = 0;
      if (m && typeof m.values === 'function') for (const v of m.values()) { if (v && v.file) blobs += 1; else if (v && v.url) urls += 1; }
      now = { docsNow: document.querySelectorAll('[data-sentry-component="DocumentMessageFC"], [data-testid="document-message"]').length, itemsNow: document.querySelectorAll('.message-item').length, armedNow: !!armed, filesNow: m ? m.size : -1, blobsNow: blobs, urlsNow: urls, getFileUrl: !!(sdk && sdk.core.filesModule && typeof sdk.core.filesModule.getFileUrl === 'function') };
    } catch (x) { err(x); }
    document.dispatchEvent(new CustomEvent('balepatch:filedrag-state', { detail: JSON.stringify({ ok: true, ...st, ...now }) }));
  });
})();
