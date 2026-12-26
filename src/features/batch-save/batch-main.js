// Runs in the PAGE's own world (manifest "world": "MAIN"): the file work of «دانلود یکجا (zip)» and «ادغام صوت‌ها»
// (batch.js, the isolated half, draws the buttons and names the files).
//
// - The selected messages come from Bale's selection bar: SelectedModeBarFC's props `selectedMessages` [{rid, date,
//   senderUid, isOut, message}], the message's file being `message.documentMessage` {fileId, accessHash, fileSize, name,
//   mimeType, ext}. They are read when a job starts, so leaving select mode afterwards does not matter.
// - Each file is taken from Bale's files store (file-drag-main.js, `Symbol.for('balepatch.files')`): a Blob when Bale
//   already has it, else Bale's own `Files/Download` is dispatched (what its download arrow does; it fills the store and
//   saves nothing to disk: saving is Bale's separate `saveToDisk`) and the Blob is awaited. Three at a time.
//   The extension sends nothing anywhere itself.
// - ZIP: zip.js (stored, UTF-8 names). Merge: every voice decoded by the browser (OfflineAudioContext at 48 kHz), one
//   second (setting `batch.gap`) of silence between them, encoded with WebCodecs' AudioEncoder (Opus, 32 kb/s mono, or
//   96 kb/s stereo when music is among them) and wrapped by ogg-opus.js with chapters; a list of times beside it.
//   Without an Opus encoder: a 16-bit WAV.
// - Saving: the extension frame (file-drag's drag-frame.js, cmd 'save') with chrome.downloads, else a link.
//
// Events (JSON strings in `detail`): 'balepatch:batch' {cmd: fetch|zip|merge|cancel|status, req, …} →
// 'balepatch:batch-state' {req, stage: progress|fetched|saving|done|error|status, …}.
(function () {
  'use strict';
  if (window.__balePatchBatchMain) return;
  window.__balePatchBatchMain = true;
  const BPm = window.BalePatch || {};
  const F = () => window[Symbol.for('balepatch.files')];
  const BAR = '[data-sentry-component="SelectedModeBarFC"]';
  const RATE = 48000;
  const st = { jobs: 0, fetched: 0, fetchFailed: 0, downloads: 0, restarts: 0, zips: 0, merges: 0, wav: 0, saved: 0, savedByLink: 0, cancelled: 0, errors: 0, lastError: '', lastMs: -1, lastBytes: 0, lastSeconds: 0, encoder: '', lastSelected: 0, lastEntries: 0, lastAlbumItems: 0, lastFromStore: false };
  const out = (req, stage, extra) => document.dispatchEvent(new CustomEvent('balepatch:batch-state', { detail: JSON.stringify({ req, stage, ...(extra || {}) }) }));
  const fail = (x) => { st.errors += 1; st.lastError = String((x && x.message) || x).slice(0, 80); return st.lastError; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const reactKey = (n, pre) => Object.keys(n).find((k) => k.startsWith(pre));
  const fiberOf = (el) => { for (let n = el; n && n !== document; n = n.parentNode) { const k = reactKey(n, '__reactFiber$'); if (k) return n[k]; } return null; };
  function docOf(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const d = msg.documentMessage;
    if (d && d.fileId != null) return d;
    for (const k of ['purchaseMessage', 'templateMessage']) { const inner = msg[k] && (msg[k].msg || msg[k].generalMessage); const x = inner && docOf(inner); if (x) return x; }
    return null;
  }
  function selection() {
    const bar = [...document.querySelectorAll(BAR)].find((b) => b.getClientRects().length) || document.querySelector(BAR);
    if (!bar) return null;
    // Bale's store first (data-main.js selectedList): the bar's own fiber may be the copy of the render before, one
    // tick behind (0.6.0.8: four photos ticked, three saved).
    const D = window[Symbol.for('balepatch.data')];
    let peer = null; let msgs = null;
    for (let f = fiberOf(bar), i = 0; f && i < 60; f = f.return, i++) {
      const p = f.memoizedProps;
      if (p && Array.isArray(p.selectedMessages)) { msgs = p.selectedMessages; peer = p.currentPeer || null; break; }
    }
    const fresh = D && D.selectedList ? D.selectedList(bar) : null;
    if (fresh) msgs = fresh;
    st.lastFromStore = !!fresh;
    return msgs ? { bar, msgs, peer } : null;
  }
  // A protected chat (Bale's content protection: onDragStart + onCopy on the message) is not saved, as Bale wants.
  function protectedChat() {
    const F0 = F();
    const it = document.querySelector('.message-item');
    return !!(F0 && it && F0.isProtected(it.querySelector('*') || it));
  }

  const jobs = new Map(); // req → {cancel, blobs: Map<rid, Blob>, items: Map<rid, {doc, rid, date, peer}>}
  let running = null;

  async function blobFor(job, it) {
    const F0 = F();
    const id = it.doc.fileId;
    let ent = F0.entry(id);
    if (ent && ent.file instanceof Blob) return ent.file;
    const info = { doc: it.doc, rid: it.rid, peer: it.peer, date: it.date };
    const start = () => { const how = F0.startDownload(info, F0.entry(id), it.doc.name || 'file', it.doc.mimeType || ''); if (how === 'no-store') throw new Error('no-store'); if (how === 'started') st.downloads += 1; };
    start();
    const t0 = Date.now();
    const cap = 120000 + ((Number(it.doc.fileSize) || 0) / 30000) * 1000; // at least ~30 KB/s
    let idleSince = Date.now(); let restarted = false;
    for (;;) {
      if (job.cancel) throw new Error('cancel');
      await sleep(250);
      ent = F0.entry(id);
      if (ent && ent.file instanceof Blob) return ent.file;
      if (ent && ent.isLoading) idleSince = Date.now();
      else if (Date.now() - idleSince > 8000) {
        if (restarted) throw new Error('no-file');
        restarted = true; st.restarts += 1; idleSince = Date.now(); start();
      }
      if (Date.now() - t0 > cap) throw new Error('timeout');
    }
  }

  async function fetchAll(req, m) {
    const sel = selection();
    if (!sel) { out(req, 'error', { err: 'no-selection' }); return; }
    if (protectedChat()) { out(req, 'error', { err: 'protected' }); return; }
    const F0 = F();
    if (!F0) { out(req, 'error', { err: 'no-files-api' }); return; }
    F0.ensure(sel.bar);
    if (!F0.store()) { out(req, 'error', { err: 'no-store' }); return; }
    const want = new Set((m.rids || []).map(String));
    const items = new Map();
    // The same entries as data-main.js `selected` (albums opened into their files, forwards read from the quoted
    // content), so the rids batch.js asks for are found here.
    const D = window[Symbol.for('balepatch.data')];
    const entries = D && D.expandSelection ? D.expandSelection(sel.msgs) : sel.msgs.map((mc) => {
      const q = mc && mc.quotedMessage && mc.quotedMessage.quotedMessageContent;
      return { mc, rid: mc && mc.rid != null ? String(mc.rid) : '', date: Number(mc && mc.date) || 0, doc: mc && ((mc.message && mc.message.emptyMessage && q && docOf(q)) || docOf(mc.message)) };
    });
    for (const e of entries) {
      const doc = e.doc || (e.content && docOf(e.content));
      if (e.rid && doc && want.has(e.rid)) items.set(e.rid, { rid: e.rid, doc, date: e.date, peer: e.mc.peer || sel.peer });
    }
    st.lastSelected = sel.msgs.length; st.lastEntries = entries.length; st.lastAlbumItems = entries.filter((e) => e.fromAlbum).length;
    const job = { cancel: false, blobs: new Map(), items, at: Date.now() };
    jobs.set(req, job); running = req; st.jobs += 1;
    const queue = [...items.values()];
    const total = queue.length; let done = 0; const failed = [];
    let bytes = 0;
    out(req, 'progress', { phase: 'fetch', done, total });
    const worker = async () => {
      while (queue.length && !job.cancel) {
        const it = queue.shift();
        try { const b = await blobFor(job, it); job.blobs.set(it.rid, b); bytes += b.size; st.fetched += 1; } catch (x) {
          if (job.cancel) return;
          failed.push({ rid: it.rid, why: String((x && x.message) || x).slice(0, 30) }); st.fetchFailed += 1;
        }
        done += 1;
        out(req, 'progress', { phase: 'fetch', done, total, bytes });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (job.cancel) { st.cancelled += 1; finish(req); out(req, 'error', { err: 'cancel' }); return; }
    for (const rid of want) if (!items.has(rid)) failed.push({ rid, why: 'no-doc' });
    out(req, 'fetched', { ok: [...job.blobs.keys()], failed, bytes });
  }
  function finish(req) { jobs.delete(req); if (running === req) running = null; }

  // ---- saving ----
  let seq = 0; const saves = new Map();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.bp !== 'fd-r' || !saves.has(d.req)) return;
    const f = document.querySelector('iframe[data-bp-dragframe]');
    if (!f || e.source !== f.contentWindow) return;
    const s = saves.get(d.req); saves.delete(d.req);
    if (d.stage === 'saved-file') s.res(d.path || ''); else s.rej(new Error(String(d.err || 'save-failed')));
  });
  function save(blob, name) {
    const fw = F() && F().frameWin();
    if (fw) {
      return new Promise((res, rej) => {
        const req = 'bs' + (++seq) + '-' + Date.now();
        saves.set(req, { res, rej });
        fw.win.postMessage({ bp: 'fd', cmd: 'save', req, blob, name }, fw.origin);
      }).then((p) => { st.saved += 1; return p; });
    }
    // No frame (a tab not refreshed since the extension was reloaded): a link. A second one in a row may make Chrome ask.
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    st.savedByLink += 1;
    return Promise.resolve('');
  }

  async function zip(req, m) {
    const job = jobs.get(req);
    if (!job) { out(req, 'error', { err: 'no-job' }); return; }
    try {
      const entries = [];
      for (const e of m.entries || []) { const b = job.blobs.get(String(e.rid)); if (b) entries.push({ name: e.path, data: b, date: e.date }); }
      for (const t of m.texts || []) entries.push({ name: t.path, data: '\ufeff' + t.text, date: Date.now() });
      out(req, 'progress', { phase: 'zip', done: 0, total: entries.length });
      const blob = await BPm.zip.build(entries, (i, n) => out(req, 'progress', { phase: 'zip', done: i, total: n }));
      if (job.cancel) throw new Error('cancel');
      out(req, 'saving', { bytes: blob.size });
      const path = await save(blob, m.name);
      st.zips += 1; st.lastBytes = blob.size; st.lastMs = Date.now() - job.at;
      out(req, 'done', { kind: 'zip', bytes: blob.size, files: entries.length - (m.texts || []).length, path, link: !path });
    } catch (x) { if (String(x && x.message) === 'cancel') { st.cancelled += 1; out(req, 'error', { err: 'cancel' }); } else out(req, 'error', { err: fail(x) }); } finally { finish(req); }
  }

  // ---- merging ----
  async function decode(blob, ch) {
    const ctx = new OfflineAudioContext({ numberOfChannels: ch, length: 1, sampleRate: RATE });
    const ab = await ctx.decodeAudioData(await blob.arrayBuffer());
    const n = ab.length; const src = ab.numberOfChannels;
    const planes = [];
    if (ch === 1) {
      if (src === 1) planes.push(ab.getChannelData(0));
      else { const o = new Float32Array(n); for (let c = 0; c < src; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) o[i] += d[i] / src; } planes.push(o); }
    } else {
      planes.push(ab.getChannelData(0));
      planes.push(src > 1 ? ab.getChannelData(1) : ab.getChannelData(0));
    }
    return planes;
  }

  async function opusConfig(ch) {
    if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
    const base = { codec: 'opus', sampleRate: RATE, numberOfChannels: ch, bitrate: ch === 1 ? 32000 : 96000 };
    for (const cfg of [{ ...base, opus: { format: 'ogg', frameDuration: 20000 } }, { ...base, opus: { frameDuration: 20000 } }, base]) {
      try { const r = await AudioEncoder.isConfigSupported(cfg); if (r && r.supported) return cfg; } catch (_) { /* try the next */ }
    }
    return null;
  }

  // An Opus sink: feed(planes) and silence(frames) push audio in order, end(realFrames, tags) → Blob.
  function opusSink(ch, cfg) {
    const packets = []; let preSkip = null; let encErr = null;
    const enc = new AudioEncoder({
      output(chunk, meta) {
        const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
        const n = chunk.duration ? Math.round((chunk.duration * RATE) / 1e6) : 960;
        packets.push({ b, n });
        if (preSkip == null && meta && meta.decoderConfig && meta.decoderConfig.description) preSkip = BPm.oggOpus.preSkipOf(meta.decoderConfig.description);
      },
      error(e) { encErr = e; },
    });
    enc.configure(cfg);
    let frames = 0;
    const STEP = RATE / 2;
    async function push(planes, n) {
      for (let off = 0; off < n; off += STEP) {
        if (encErr) throw encErr;
        const k = Math.min(STEP, n - off);
        const data = new Float32Array(k * ch);
        for (let c = 0; c < ch; c++) { if (planes) data.set(planes[c].subarray(off, off + k), c * k); }
        const ad = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: k, numberOfChannels: ch, timestamp: Math.round((frames * 1e6) / RATE), data });
        enc.encode(ad); ad.close(); frames += k;
        while (enc.encodeQueueSize > 6) await sleep(1);
      }
    }
    return {
      feed: (planes) => push(planes, planes[0].length),
      silence: (n) => push(null, n),
      frames: () => frames,
      async end(tags) {
        await enc.flush(); enc.close();
        if (encErr) throw encErr;
        const w = BPm.oggOpus.writer({ channels: ch, preSkip: preSkip == null ? 312 : preSkip, inputRate: RATE, tags, vendor: 'BalePatch (WebCodecs Opus)' });
        for (const p of packets) w.add(p.b, p.n);
        return w.finish(frames);
      },
    };
  }
  // Without WebCodecs Opus: 16-bit PCM WAV.
  function wavSink(ch) {
    const chunks = []; let frames = 0;
    const push = (planes, n) => {
      const b = new Int16Array(n * ch);
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = planes ? Math.max(-1, Math.min(1, planes[c][i])) : 0; b[i * ch + c] = v < 0 ? v * 0x8000 : v * 0x7fff; }
      chunks.push(b); frames += n;
      return Promise.resolve();
    };
    return {
      feed: (planes) => push(planes, planes[0].length),
      silence: (n) => push(null, n),
      frames: () => frames,
      async end() {
        const bytes = frames * ch * 2;
        const h = new DataView(new ArrayBuffer(44));
        const s = (o, t) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, t.charCodeAt(i)); };
        s(0, 'RIFF'); h.setUint32(4, 36 + bytes, true); s(8, 'WAVE'); s(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true);
        h.setUint16(22, ch, true); h.setUint32(24, RATE, true); h.setUint32(28, RATE * ch * 2, true); h.setUint16(32, ch * 2, true); h.setUint16(34, 16, true);
        s(36, 'data'); h.setUint32(40, bytes, true);
        return new Blob([h.buffer, ...chunks], { type: 'audio/wav' });
      },
    };
  }

  // The list of times beside a merged file. A copy of names.js `timesText` (tested there): names.js cannot be loaded in
  // this world too, since Chrome injects a file named in two content_scripts entries only once, in the first entry
  // (0.6.0.3 listed it in both and the merge failed on the real page with "reading 'timesText'"; the mock, one world
  // for all, did not show it). Keep the two in step.
  const p2 = (n) => String(n).padStart(2, '0');
  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫');
  const hms = (sec) => { const s = Math.max(0, Math.floor(sec)); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`; };
  const dur = (sec) => { const s = Math.max(0, Math.round(Number(sec) || 0)); const h = Math.floor(s / 3600); const mi = Math.floor((s % 3600) / 60); const r = s % 60; return fa(h ? `${h}:${p2(mi)}:${p2(r)}` : `${mi}:${p2(r)}`); };
  function timesText(title, gap, rows) {
    const o = [title, `فاصلهٔ میان صوت‌ها: ${fa(gap)} ثانیه`, ''];
    rows.forEach((r, i) => o.push(`${fa(i + 1)}. ${hms(r.start)} — ${r.label} (${dur(r.dur)})`));
    return o.join('\r\n') + '\r\n';
  }

  async function merge(req, m) {
    const job = jobs.get(req);
    if (!job) { out(req, 'error', { err: 'no-job' }); return; }
    try {
      const items = (m.items || []).filter((x) => job.blobs.has(String(x.rid)));
      if (!items.length) throw new Error('no-audio');
      const ch = m.stereo ? 2 : 1;
      const gap = Math.max(0, Math.min(10, Number(m.gap) || 0));
      const cfg = await opusConfig(ch);
      st.encoder = cfg ? (cfg.opus && cfg.opus.format === 'ogg' ? 'opus-ogg' : 'opus') : 'wav';
      const sink = cfg ? opusSink(ch, cfg) : wavSink(ch);
      if (!cfg) st.wav += 1;
      const rows = []; const skipped = [];
      for (let i = 0; i < items.length; i++) {
        if (job.cancel) throw new Error('cancel');
        out(req, 'progress', { phase: 'merge', done: i, total: items.length });
        let planes;
        try { planes = await decode(job.blobs.get(String(items[i].rid)), ch); } catch (_) { skipped.push(items[i].label); continue; }
        if (rows.length && gap) await sink.silence(Math.round(gap * RATE));
        rows.push({ label: items[i].label, start: sink.frames() / RATE, dur: planes[0].length / RATE });
        await sink.feed(planes);
      }
      if (!rows.length) throw new Error('decode-failed');
      out(req, 'progress', { phase: 'merge', done: items.length, total: items.length });
      const t3 = (sec) => { const ms = Math.round(sec * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; };
      const tags = [['TITLE', m.title || 'BalePatch'], ['ENCODER', 'BalePatch']];
      rows.forEach((r, i) => { const k = String(i + 1).padStart(3, '0'); tags.push([`CHAPTER${k}`, t3(r.start)], [`CHAPTER${k}NAME`, r.label]); });
      const blob = await sink.end(tags);
      const name = cfg ? m.name : String(m.name || 'merged.ogg').replace(/\.ogg$/i, '.wav');
      let times = timesText(m.title || '', gap, rows);
      if (skipped.length) times += '\r\nاین صوت‌ها خوانده نشدند و در فایل نیستند:\r\n' + skipped.map((s) => '- ' + s).join('\r\n') + '\r\n';
      out(req, 'saving', { bytes: blob.size });
      const path = await save(blob, name);
      await save(new Blob(['\ufeff' + times], { type: 'text/plain;charset=utf-8' }), m.timesName || 'times.txt');
      st.merges += 1; st.lastBytes = blob.size; st.lastMs = Date.now() - job.at; st.lastSeconds = Math.round(sink.frames() / RATE);
      out(req, 'done', { kind: 'merge', bytes: blob.size, voices: rows.length, skipped: skipped.length, seconds: sink.frames() / RATE, wav: !cfg, path, link: !path });
    } catch (x) { if (String(x && x.message) === 'cancel') { st.cancelled += 1; out(req, 'error', { err: 'cancel' }); } else out(req, 'error', { err: fail(x) }); } finally { finish(req); }
  }

  document.addEventListener('balepatch:batch', (e) => {
    let m = null;
    try { m = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    const req = String(m.req || '');
    try {
      if (m.cmd === 'status') { out(req, 'status', { ...st, running: !!running, files: !!F(), frame: !!(F() && F().frameWin()), encoderApi: typeof AudioEncoder === 'function', zipLib: !!BPm.zip, oggLib: !!BPm.oggOpus, namesInMain: !!BPm.batchNames, selection: !!selection() }); return; }
      if (m.cmd === 'cancel') { const j = jobs.get(req) || (running && jobs.get(running)); if (j) j.cancel = true; return; }
      if (m.cmd === 'fetch') { if (running) { out(req, 'error', { err: 'busy' }); return; } fetchAll(req, m).catch((x) => { finish(req); out(req, 'error', { err: fail(x) }); }); return; }
      if (m.cmd === 'zip') { zip(req, m); return; }
      if (m.cmd === 'merge') { merge(req, m); return; }
      if (m.cmd === 'drop') finish(req);
    } catch (x) { out(req, 'error', { err: fail(x) }); }
  });
})();
