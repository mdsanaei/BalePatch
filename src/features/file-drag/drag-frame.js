// An extension frame inside Bale's tab (drawn by file-drag.js, listed in web_accessible_resources) for «رونوشت فایل»: it
// saves a message's file to Downloads\BalePatch with chrome.downloads (once per file; a saved copy that still exists is
// reused) and asks the copy helper (tools/copy-helper, native messaging host `balepatch.copy`, installed once by the
// owner) to put that file on the Windows clipboard, so Ctrl+V pastes the file itself in Telegram, the Claude app, Word
// or Explorer.
//
// Why not a drag: Windows gets a page's DownloadURL drag's file only once the drop has happened
// (ui/base/dragdrop/os_exchange_data_provider_win.cc: "Fail all GetData() attempts for DownloadURL data if the drag and
// drop operation is still in progress"), and only Explorer waits for that; and chrome.downloads.drag, which dragged a
// saved download, does not exist in Chrome 157 (checked 2026-11-28: missing from chrome.downloads in an extension page).
//
// Messages come only from the page this frame is drawn in (event.source === parent, origin = the frame's ancestor):
// {bp:'fd', cmd:'ping'} → 'pong'; {bp:'fd', cmd:'copy', req, key, name, mime, blob?|url?} → 'saved', then 'copied' or
// 'error' with err 'no-host' (the helper is not installed) or a short code. Nothing leaves the computer: the file is a
// blob of bytes already in the page or Bale's own file address, and the helper only touches the clipboard.
// The frame also serves voice-text/ (below): {bp:'fd', cmd:'voice', req, blob, lang} → 'progress' {part, parts},
// then 'text' {text, lang, seconds, elapsed} or 'error' {err}; {cmd:'voice-ping'} → 'voice-pong' {ok, ready, err}.
(() => {
  'use strict';
  const HOST = 'balepatch.copy';
  const parentOrigin = (location.ancestorOrigins && location.ancestorOrigins[0]) || '';
  const KEY = 'fileDrag.saved'; // {fileKey: downloadId}, newest last
  const MAX = 300;
  const reply = (req, stage, err) => { try { parent.postMessage({ bp: 'fd-r', req, stage, err: err || '' }, parentOrigin); } catch (_) { /* gone */ } };
  const lastErr = () => (chrome.runtime.lastError && chrome.runtime.lastError.message) || '';

  const getSaved = () => new Promise((res) => chrome.storage.local.get([KEY], (o) => res((o && o[KEY]) || {})));
  const putSaved = async (key, id) => {
    const m = await getSaved();
    delete m[key]; m[key] = id;
    const ks = Object.keys(m); for (let i = 0; i < ks.length - MAX; i++) delete m[ks[i]];
    await new Promise((res) => chrome.storage.local.set({ [KEY]: m }, res));
  };
  const search = (id) => new Promise((res) => chrome.downloads.search({ id }, (l) => res((l && l[0]) || null)));

  // Wait for the download to finish (or fail, or stall on a danger warning).
  const finished = (id, ms) => new Promise((res) => {
    let done = false;
    const end = (v) => { if (done) return; done = true; chrome.downloads.onChanged.removeListener(on); clearTimeout(t); res(v); };
    const on = (d) => {
      if (d.id !== id) return;
      if (d.state && d.state.current === 'complete') end('complete');
      else if (d.state && d.state.current === 'interrupted') end('interrupted:' + ((d.error && d.error.current) || ''));
      else if (d.danger && d.danger.current && d.danger.current !== 'safe' && d.danger.current !== 'accepted') end('dangerous');
    };
    const t = setTimeout(() => end('timeout'), ms);
    chrome.downloads.onChanged.addListener(on);
    search(id).then((it) => { if (it && it.state === 'complete') end('complete'); else if (it && it.state === 'interrupted') end('interrupted:' + (it.error || '')); });
  });

  // Chrome's download bubble would open for each save; it is turned off for the moment of the save only.
  const quiet = (on) => { try { if (chrome.downloads.setUiOptions) chrome.downloads.setUiOptions({ enabled: !on }, () => void lastErr()); } catch (_) { /* no downloads.ui */ } };

  // Returns the saved file's full path.
  async function save(m) {
    const saved = await getSaved();
    const old = saved[m.key];
    if (old != null) {
      const it = await search(old);
      if (it && it.state === 'complete' && it.exists !== false && it.filename) return it.filename;
    }
    let url = m.url; let own = '';
    if (m.blob instanceof Blob) { own = URL.createObjectURL(m.blob); url = own; }
    if (!url) throw new Error('no-source');
    quiet(true);
    try {
      const id = await new Promise((res, rej) => chrome.downloads.download({ url, filename: 'BalePatch/' + m.name, conflictAction: 'uniquify', saveAs: false }, (i) => { const e = lastErr(); if (e || i == null) rej(new Error(e || 'no-id')); else res(i); }));
      const how = await finished(id, 120000);
      if (how !== 'complete') throw new Error(how);
      await putSaved(m.key, id);
      const it = await search(id);
      if (!it || !it.filename) throw new Error('no-path');
      return it.filename;
    } finally {
      quiet(false);
      if (own) setTimeout(() => URL.revokeObjectURL(own), 60000);
    }
  }

  const askHost = (msg) => new Promise((res) => {
    try {
      chrome.runtime.sendNativeMessage(HOST, msg, (r) => {
        const e = lastErr();
        if (e) res({ ok: false, err: /not found|forbidden|not exist/i.test(e) ? 'no-host' : 'host:' + e.slice(0, 50) });
        else res(r && typeof r === 'object' ? r : { ok: false, err: 'host-empty' });
      });
    } catch (x) { res({ ok: false, err: 'no-native:' + String((x && x.message) || x).slice(0, 40) }); }
  });

  // ---- «متن روی همین رایانه» (voice-text/): the voice is decoded here, resampled to 16 kHz mono float32 by the
  // browser's own decoder, and sent to the voice helper (tools/voice-helper, native messaging host `balepatch.voice`),
  // which runs tinyasr on this computer. Long voices go in pieces of PIECE seconds (a native message is capped at 64 MB).
  const VOICE_HOST = 'balepatch.voice';
  const RATE = 16000;
  const PIECE = 300;
  const MAX_SECONDS = 3600;
  async function decode(blob) {
    const buf = await blob.arrayBuffer();
    const ctx = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate: RATE });
    const ab = await ctx.decodeAudioData(buf); // resampled to the context's rate
    const n = ab.length; const ch = ab.numberOfChannels;
    if (ch === 1) return ab.getChannelData(0);
    const out = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
    return out;
  }
  const b64 = (f32) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.onerror = () => rej(r.error || new Error('read'));
    r.readAsDataURL(new Blob([f32.buffer.slice(f32.byteOffset, f32.byteOffset + f32.byteLength)]));
  });
  const askVoice = (msg) => new Promise((res) => {
    try {
      chrome.runtime.sendNativeMessage(VOICE_HOST, msg, (r) => {
        const e = lastErr();
        if (e) res({ ok: false, err: /not found|forbidden|not exist/i.test(e) ? 'no-host' : 'host:' + e.slice(0, 50) });
        else res(r && typeof r === 'object' ? r : { ok: false, err: 'host-empty' });
      });
    } catch (x) { res({ ok: false, err: 'no-native:' + String((x && x.message) || x).slice(0, 40) }); }
  });
  const voiceReply = (req, stage, extra) => { try { parent.postMessage({ bp: 'fd-r', req, stage, ...extra }, parentOrigin); } catch (_) { /* gone */ } };
  async function voiceText(m) {
    if (!(m.blob instanceof Blob)) { voiceReply(m.req, 'error', { err: 'no-audio' }); return; }
    let pcm;
    try { pcm = await decode(m.blob); } catch (x) { voiceReply(m.req, 'error', { err: 'decode: ' + String((x && x.message) || x).slice(0, 60) }); return; }
    const seconds = pcm.length / RATE;
    if (seconds > MAX_SECONDS) { voiceReply(m.req, 'error', { err: 'too-long' }); return; }
    const parts = Math.max(1, Math.ceil(seconds / PIECE));
    const texts = []; let lang = ''; let elapsed = 0;
    for (let k = 0; k < parts; k++) {
      voiceReply(m.req, 'progress', { part: k + 1, parts, seconds });
      const piece = pcm.subarray(k * PIECE * RATE, Math.min(pcm.length, (k + 1) * PIECE * RATE));
      const r = await askVoice({ cmd: 'stt', lang: typeof m.lang === 'string' ? m.lang : 'fa,en', pcm: await b64(piece) });
      if (!r.ok) { voiceReply(m.req, 'error', { err: String(r.err || 'host-failed').slice(0, 120) }); return; }
      if (r.text) texts.push(String(r.text));
      if (r.lang && !lang) lang = String(r.lang);
      elapsed += Number(r.elapsed) || 0;
    }
    voiceReply(m.req, 'text', { text: texts.join('\n'), lang, seconds, elapsed });
  }

  // ---- batch-save/: {bp:'fd', cmd:'save', req, blob, name} → 'saved-file' {path} or 'error'. A file the extension made
  // (a ZIP of a chat's files, merged voices, their lists) goes to the Downloads folder, shown in Chrome's download
  // bubble as usual. Through chrome.downloads, not a link in the page, so several files in a row ask no permission.
  async function saveFile(m) {
    if (!(m.blob instanceof Blob)) { reply(m.req, 'error', 'no-blob'); return; }
    const name = BalePatch.safeName(m.name, 180); // Chrome refuses half-spaces and the like in a name
    const url = URL.createObjectURL(m.blob);
    try {
      const id = await new Promise((res, rej) => chrome.downloads.download({ url, filename: name, conflictAction: 'uniquify', saveAs: false }, (i) => { const er = lastErr(); if (er || i == null) rej(new Error(er || 'no-id')); else res(i); }));
      const how = await finished(id, 10 * 60 * 1000);
      if (how !== 'complete') throw new Error(how);
      const it = await search(id);
      try { parent.postMessage({ bp: 'fd-r', req: m.req, stage: 'saved-file', path: (it && it.filename) || '' }, parentOrigin); } catch (_) { /* gone */ }
    } catch (x) {
      reply(m.req, 'error', String((x && x.message) || x).slice(0, 80));
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  window.addEventListener('message', async (e) => {
    const m = e.data;
    if (e.source !== parent || e.origin !== parentOrigin || !m || m.bp !== 'fd') return;
    if (m.cmd === 'ping') { reply(m.req, 'pong'); return; }
    if (m.cmd === 'save') { saveFile(m); return; }
    if (m.cmd === 'voice-ping') { askVoice({ cmd: 'ping' }).then((r) => voiceReply(m.req, 'voice-pong', { ok: !!r.ok, ready: !!r.ready, err: r.err || '' })); return; }
    if (m.cmd === 'voice') { voiceText(m).catch((x) => voiceReply(m.req, 'error', { err: String((x && x.message) || x).slice(0, 80) })); return; }
    if (m.cmd !== 'copy' || typeof m.key !== 'string' || typeof m.name !== 'string') return;
    const name = BalePatch.safeName(m.name, 120, 'bale-file');
    try {
      const path = await save({ ...m, name });
      reply(m.req, 'saved');
      const r = await askHost({ cmd: 'copy', path });
      if (r.ok) reply(m.req, 'copied'); else reply(m.req, 'error', String(r.err || 'host-failed').slice(0, 80));
    } catch (x) {
      reply(m.req, 'error', String((x && x.message) || x).slice(0, 80));
    }
  });
  reply('', 'ready');
})();
