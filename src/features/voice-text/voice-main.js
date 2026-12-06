// «متن روی همین رایانه»: a button on every voice message that turns it into text on this computer, with no server,
// and shows the text where Bale shows its own server transcript. Runs in the page's world (MAIN).
//
// What Bale's public code shows (Chat chunk, build of 2026-12-03): the voice bubble NewVoiceMessage.tsx draws
// `div.wrapper[data-prevent-context-menu-mobile]` > [SpeechTranscriptFC (SpeechTranscript.tsx, a div with that sentry
// marker, only while the "SpeechTranscript" feature flag is on), the progress bar, …]. Bale's button asks the server
// (bale.turing.v1.AI/GetTranscript) through the action `SpeechTranscript/TranscriptSpeech`; the answer lands in the
// redux slice `speechTranscript.transcripts`, a Map keyed `${peer.id}_${rid}` (MainRoutes module 47576 `eu`) holding
// {text, loading, isTranscriptMode, error}. While `isTranscriptMode` is true the bubble shows `text` in place of the
// caption, and Bale's own button then only toggles it. Reducers: `setTranscriptText {id, text}` (creates the entry),
// `setIsTranscriptMode {id, isTranscriptMode}` (only on an existing entry).
//
// So this button: takes the voice's Blob from Bale's files store (FilesSlice; voices are downloaded automatically, and
// when not yet, Bale's own `Files/Download` is asked), posts it to the extension frame (file-drag/drag-frame.js), which
// decodes it with the browser's decoder and hands 16 kHz samples to the voice helper (tools/voice-helper, a native
// messaging host running tinyasr on this computer), and puts the text into that slice with the two reducers above.
// Nothing is sent to Bale's server or anywhere else; the text is kept in chrome.storage (voice-text.js) for next time.
// When the slice is missing, the text is drawn in a box of ours under the bubble instead.
(function () {
  'use strict';
  if (window.__balePatchVoiceMain) return;
  window.__balePatchVoiceMain = true;

  const st = { scans: 0, voices: 0, buttons: 0, nextToBale: 0, clicks: 0, cached: 0, sent: 0, texts: 0, empty: 0, errors: 0, lastError: '', noHost: 0, noEngine: 0, noBlob: 0, downloads: 0, ownBox: 0, toggles: 0, lastMs: -1, lastSeconds: 0, lastElapsed: 0 };
  const note = (code, extra) => document.dispatchEvent(new CustomEvent('balepatch:voicetext-note', { detail: JSON.stringify({ code, ...(extra || {}) }) }));
  const F = () => window[Symbol.for('balepatch.files')];
  const D = () => window[Symbol.for('balepatch.data')];
  const store = () => { try { const d = D(); return d && d.store ? d.store() : null; } catch (_) { return null; } };
  const slice = (s) => { try { const t = s.getState().speechTranscript; return t && t.transcripts && typeof t.transcripts.get === 'function' ? t.transcripts : null; } catch (_) { return null; } };

  const WRAP = '[data-prevent-context-menu-mobile]';
  const BALE_BTN = '[data-sentry-component="SpeechTranscriptFC"]';
  const isVoice = (info) => !!(info && info.doc && info.doc.ext && info.doc.ext.documentExVoice);
  const idOf = (info) => (info && info.peer && info.peer.id != null && info.rid != null ? `${info.peer.id}_${info.rid}` : '');

  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 20h8M12 16v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M7 8.5h6M7 11.5h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const SPIN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" class="bp-vt-spin"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="36 60" stroke-linecap="round"/></svg>';
  const TITLE = 'متن روی همین رایانه (بی‌اینترنت، با tinyasr)';

  // The voice bubble's wrapper inside a message: the first [data-prevent-context-menu-mobile] whose fiber carries a voice.
  function voiceIn(item) {
    const F0 = F(); if (!F0) return null;
    for (const w of item.querySelectorAll(WRAP)) {
      if (w.closest('[data-bp-vt-own]')) continue;
      const info = F0.infoAt(w);
      if (isVoice(info)) return { wrap: w, info };
      if (info) return null; // a file, but not a voice
    }
    return null;
  }

  function makeButton(id) {
    const b = document.createElement('div');
    b.className = 'bp-vt-btn';
    b.setAttribute('data-bp-vt-btn', id);
    b.setAttribute('role', 'button');
    b.setAttribute('tabindex', '-1');
    b.setAttribute('title', TITLE);
    b.setAttribute('aria-label', TITLE);
    b.innerHTML = ICON;
    return b;
  }

  function scan() {
    st.scans += 1;
    if (!F()) return;
    let voices = 0;
    for (const item of document.querySelectorAll('.message-item')) {
      const v = voiceIn(item);
      if (!v) continue;
      voices += 1;
      const id = idOf(v.info);
      if (!id) continue;
      const old = v.wrap.querySelector(':scope > [data-bp-vt-btn]');
      if (old && old.getAttribute('data-bp-vt-btn') === id) { paint(old, id); continue; }
      if (old) old.remove();
      const b = makeButton(id);
      const bale = v.wrap.querySelector(':scope > ' + BALE_BTN);
      if (bale) { bale.after(b); st.nextToBale += 1; } else v.wrap.prepend(b);
      if (v.info.peer) b.__bpInfo = v.info;
      st.buttons += 1;
      paint(b, id);
    }
    st.voices = voices;
  }

  const busy = new Map(); // id → {req, at}
  function paint(b, id) {
    const s = store(); const m = s && slice(s); const e = m && m.get(id);
    const own = document.querySelector(`[data-bp-vt-own="${CSS.escape(id)}"]`);
    const state = busy.has(id) ? 'busy' : ((ours.has(id) && e && e.isTranscriptMode && e.text) || (own && !own.hidden)) ? 'on' : 'idle';
    if (b.getAttribute('data-bp-vt') === state) return;
    b.setAttribute('data-bp-vt', state);
    b.innerHTML = state === 'busy' ? SPIN : ICON;
  }

  // ---- showing the text ----
  function show(id, text, info) {
    const s = store(); const m = s && slice(s);
    if (s && m) {
      s.dispatch({ type: 'SpeechTranscript/setTranscriptText', payload: { id, text } });
      s.dispatch({ type: 'SpeechTranscript/setIsTranscriptMode', payload: { id, isTranscriptMode: true } });
      ours.add(id);
      return true;
    }
    // No slice: a box of ours under the bubble.
    const b = document.querySelector(`[data-bp-vt-btn="${CSS.escape(id)}"]`);
    const wrap = b && b.parentElement;
    if (!wrap) return false;
    let box = wrap.parentElement.querySelector(':scope > [data-bp-vt-own]');
    if (!box) { box = document.createElement('div'); box.setAttribute('data-bp-vt-own', id); box.className = 'bp-vt-own'; box.dir = 'auto'; wrap.after(box); }
    box.textContent = text;
    box.hidden = false;
    st.ownBox += 1;
    return true;
  }
  const ours = new Set(); // ids whose text in Bale's slice came from here
  function isShown(id) {
    const s = store(); const m = s && slice(s); const e = m && m.get(id);
    if (e) return !!e.isTranscriptMode && !!e.text;
    const box = document.querySelector(`[data-bp-vt-own="${CSS.escape(id)}"]`);
    return !!(box && !box.hidden);
  }
  function hide(id) {
    const s = store(); const m = s && slice(s);
    if (s && m && m.get(id)) { s.dispatch({ type: 'SpeechTranscript/setIsTranscriptMode', payload: { id, isTranscriptMode: false } }); return; }
    const box = document.querySelector(`[data-bp-vt-own="${CSS.escape(id)}"]`);
    if (box) box.hidden = true;
  }

  // ---- the cache (kept by voice-text.js in chrome.storage; asked synchronously) ----
  function cached(id) {
    let out = null;
    const on = (e) => { out = e.detail; };
    document.addEventListener('balepatch:voicetext-cache', on);
    document.dispatchEvent(new CustomEvent('balepatch:voicetext-get', { detail: id }));
    document.removeEventListener('balepatch:voicetext-cache', on);
    return typeof out === 'string' && out ? out : null;
  }

  // ---- asking the frame ----
  let seq = 0;
  const reqs = new Map(); // req → {id, info, at}
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.bp !== 'fd-r' || typeof m.req !== 'string' || !reqs.has(m.req)) return;
    const f = document.querySelector('iframe[data-bp-dragframe]');
    if (!f || e.source !== f.contentWindow) return;
    const r = reqs.get(m.req);
    if (m.stage === 'progress') { if (m.parts > 1) note('progress', { part: m.part, parts: m.parts }); return; }
    reqs.delete(m.req); busy.delete(r.id);
    st.lastMs = Date.now() - r.at;
    if (m.stage === 'text') {
      const text = String(m.text || '').trim();
      st.lastSeconds = Number(m.seconds) || 0; st.lastElapsed = Number(m.elapsed) || 0;
      if (!text) { st.empty += 1; note('empty'); }
      else { st.texts += 1; show(r.id, text, r.info); document.dispatchEvent(new CustomEvent('balepatch:voicetext-save', { detail: JSON.stringify({ id: r.id, text }) })); }
    } else {
      const err = String(m.err || '');
      if (err === 'no-host') { st.noHost += 1; note('no-host'); }
      else if (err === 'no-engine') { st.noEngine += 1; note('no-engine'); }
      else if (err === 'too-long') note('too-long');
      else { st.errors += 1; st.lastError = err.slice(0, 80); note('error', { err: err.slice(0, 80) }); }
    }
    scan();
  });

  async function transcribe(id, info) {
    const F0 = F();
    if (!F0) { note('error', { err: 'no-files-api' }); return; }
    const fw = F0.frameWin();
    if (!fw) { note('no-frame'); return; }
    F0.ensure(document.querySelector(`[data-bp-vt-btn="${CSS.escape(id)}"]`) || document.body);
    const fileId = info.doc.fileId;
    let ent = F0.entry(fileId);
    const ready = (x) => x && x.file instanceof Blob;
    busy.set(id, { at: Date.now() }); scan();
    if (!ready(ent)) {
      const how = F0.startDownload(info, ent, 'voice.ogg', info.doc.mimeType || 'audio/ogg');
      if (how === 'started') st.downloads += 1;
      for (let t = 0; t < 100 && !ready(ent); t++) { await new Promise((r) => setTimeout(r, 200)); ent = F0.entry(fileId); }
    }
    if (!ready(ent)) { busy.delete(id); scan(); st.noBlob += 1; note('no-blob'); return; }
    const req = 'v' + (++seq) + '-' + Date.now();
    reqs.set(req, { id, info, at: Date.now() });
    busy.set(id, { req, at: Date.now() });
    fw.win.postMessage({ bp: 'fd', cmd: 'voice', req, blob: ent.file, lang: 'fa,en' }, fw.origin);
    st.sent += 1;
    scan();
  }

  // A click on our button (window capture, so the bubble's own click, which plays the voice, does not run).
  function onPress(e) {
    const b = e.target instanceof Element && e.target.closest('[data-bp-vt-btn]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    st.clicks += 1;
    const id = b.getAttribute('data-bp-vt-btn');
    if (busy.has(id)) return;
    const info = (F() && F().infoAt(b.parentElement)) || b.__bpInfo;
    if (!isVoice(info)) { note('error', { err: 'not-voice' }); return; }
    if (ours.has(id) || document.querySelector(`[data-bp-vt-own="${CSS.escape(id)}"]`)) {
      st.toggles += 1;
      if (isShown(id)) hide(id); else { const t = cached(id); if (t) show(id, t, info); else { const s = store(); if (s) s.dispatch({ type: 'SpeechTranscript/setIsTranscriptMode', payload: { id, isTranscriptMode: true } }); } }
      scan(); return;
    }
    const t = cached(id);
    if (t) { st.cached += 1; show(id, t, info); scan(); return; }
    transcribe(id, info).catch((x) => { busy.delete(id); st.errors += 1; st.lastError = String((x && x.message) || x).slice(0, 80); note('error', { err: st.lastError }); scan(); });
  }
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click']) window.addEventListener(t, onPress, true);

  // Rescans: Bale draws and redraws messages as the list scrolls.
  let timer = 0;
  const later = () => { if (!timer) timer = setTimeout(() => { timer = 0; try { scan(); } catch (x) { st.errors += 1; st.lastError = String((x && x.message) || x).slice(0, 80); } }, 150); };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(later, 2000);
  later();

  document.addEventListener('balepatch:voicetext', (e) => {
    if (e.detail === 'status') document.dispatchEvent(new CustomEvent('balepatch:voicetext-state', { detail: JSON.stringify({ ...st, slice: !!(store() && slice(store())), files: !!F(), frame: !!(F() && F().frameWin()), baleButtons: document.querySelectorAll(BALE_BTN).length, ourButtons: document.querySelectorAll('[data-bp-vt-btn]').length }) }));
  });
})();
