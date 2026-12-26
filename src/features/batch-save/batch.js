// Feature: «دانلود یکجا (zip)» and «ادغام صوت‌ها» in Bale's selection bar (owner, 2026-12-19: people send many voices
// and downloading them one by one is a chore).
// - «دانلود یکجا (zip)»: every file of the selected messages in one ZIP, named «001 - 1405-09-28 14-32 - علی - گزارش.pdf»
//   so the order is kept anywhere, with «فهرست.txt» (every selected message in order: date, sender, kind, duration,
//   size, caption, text messages too, and the files that could not be had) and, when there is audio, a playlist
//   «فهرست پخش.m3u8» that plays them in order. Each file's time inside the ZIP is its message's time.
// - «ادغام صوت‌ها» (shown when two or more voices or audio files are selected): one .ogg file with the voices in order,
//   `batch.gap` seconds of silence between them (default 1, set in the about window and the popup), chapters inside the
//   file, and «… - فهرست زمان‌ها.txt» beside it with when each voice starts.
// Names and lists are made here (names.js); the files are fetched, packed and saved by batch-main.js in the page's world.
// Both go to Chrome's Downloads folder. Bale caps a selection at 50 messages.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.data || !BP.batchNames || BP.batchSave) return;

  const BAR = '[data-sentry-component="SelectedModeBarFC"]';
  const N = BP.batchNames;
  const ZIP_ICON = '<path d="M12 4v10"/><path d="M8 10l4 4 4-4"/><path d="M5 17v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2"/>';
  const MERGE_ICON = '<path d="M4 7h4M4 12h4M4 17h4"/><path d="M8 7c4 0 4 5 8 5M8 17c4 0 4-5 8-5"/><path d="M16 12h4"/><path d="M18 10l2 2-2 2"/>';
  const stats = { zipClicks: 0, mergeClicks: 0, done: 0, failed: 0, cancelled: 0, lastErr: '—', lastFailed: 0, buttons: 0 };
  const toJalali = BP.jalali ? BP.jalali.toJalali : null;

  let gap = 1;
  BP.storage.get('batch.gap', 1).then((v) => { gap = clampGap(v); });
  try { chrome.storage.onChanged.addListener((ch) => { if (ch['batch.gap']) gap = clampGap(ch['batch.gap'].newValue); }); } catch (_) { /* context lost */ }
  function clampGap(v) { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : 1; }

  // ---- talking to batch-main.js ----
  const handlers = new Map(); // req → fn(state)
  document.addEventListener('balepatch:batch-state', (e) => {
    let s = null; try { s = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    const h = handlers.get(s.req);
    if (h) h(s);
  });
  const send = (o) => document.dispatchEvent(new CustomEvent('balepatch:batch', { detail: JSON.stringify(o) }));
  let seq = 0;
  let busy = null; // {req, kind}

  // ---- progress panel ----
  let panel = null;
  function showPanel(text, frac) {
    if (!panel) {
      const bar = BP.el('div', { class: 'bp-bs-bar' }, [BP.el('div', { class: 'bp-bs-fill' })]);
      const stop = BP.el('button', { type: 'button', class: 'bp-bs-stop', text: 'لغو', onclick: () => { if (busy) send({ cmd: 'cancel', req: busy.req }); } });
      panel = BP.isolate(BP.el('div', { class: 'bp-ui bp-bs-panel', role: 'status', dir: 'rtl' }, [BP.el('div', { class: 'bp-bs-text' }), bar, stop]));
      document.body.append(panel);
    }
    // Centred over the chat, just under its header (the selection bar is at the foot).
    const head = [...document.querySelectorAll('[aria-label="ChatAppBar"]')].find((h) => h.getClientRects().length);
    const hr = head && head.getBoundingClientRect();
    panel.style.left = hr && hr.width > 200 ? Math.round(hr.left + hr.width / 2) + 'px' : '';
    panel.style.top = hr && hr.bottom > 0 ? Math.round(hr.bottom + 10) + 'px' : '';
    panel.querySelector('.bp-bs-text').textContent = text;
    const fill = panel.querySelector('.bp-bs-fill');
    fill.style.width = frac == null ? '100%' : Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
    fill.classList.toggle('bp-bs-indef', frac == null);
  }
  function hidePanel() { if (panel) { panel.remove(); panel = null; } }

  const ERR = {
    'no-selection': 'اول پیام‌ها را انتخاب کنید.',
    protected: 'فرستندهٔ این گفت‌وگو ذخیره و رونوشت را بسته است.',
    'no-files-api': 'بخش فایل‌های بله‌پچ آماده نیست؛ صفحه را با F5 تازه کنید.',
    'no-store': 'بله‌پچ فایل‌های بله را پیدا نکرد.',
    busy: 'کار قبلی هنوز تمام نشده است.',
    'no-audio': 'هیچ‌کدام از صوت‌ها دریافت نشد.',
    'decode-failed': 'مرورگر هیچ‌کدام از صوت‌ها را نتوانست بخواند.',
  };
  const errText = (code) => ERR[code] || (/too-big/.test(code) ? 'حجم فایل‌ها بیشتر از ۴ گیگابایت است؛ پیام‌های کمتری انتخاب کنید.' : `کار انجام نشد (${code}).`);

  function selection() {
    const res = BP.data('selected');
    if (!res.ok || !res.messages || !res.messages.length) return null;
    // Albums opened into their files (data-main.js expandSelection): an album held as one message gave one file less.
    if (Array.isArray(res.expanded) && res.expanded.length) res.messages = res.expanded;
    return res;
  }

  // fetch → then pack(okSet, failedSet) sends 'zip' or 'merge' with the same req.
  function start(kind, rids, label, pack) {
    if (busy) { BP.toast(ERR.busy); return; }
    const req = 'b' + (++seq) + '-' + Date.now();
    busy = { req, kind };
    showPanel(`${label}: آماده‌سازی…`, 0);
    handlers.set(req, (s) => {
      if (s.stage === 'progress') {
        if (s.phase === 'fetch') showPanel(`${label}: گرفتن فایل‌ها ${BP.faDigits(s.done)} از ${BP.faDigits(s.total)}`, s.total ? s.done / s.total : 0);
        else if (s.phase === 'zip') showPanel(`${label}: ساختن ZIP…`, s.total ? s.done / s.total : null);
        else if (s.phase === 'merge') showPanel(`${label}: ادغام ${BP.faDigits(Math.min(s.done + 1, s.total))} از ${BP.faDigits(s.total)}`, s.total ? s.done / s.total : 0);
      } else if (s.stage === 'fetched') {
        const ok = new Set(s.ok || []); const failed = new Set((s.failed || []).map((f) => f.rid));
        stats.lastFailed = failed.size;
        if (!ok.size) { end(req); stats.failed += 1; stats.lastErr = 'none-fetched'; send({ cmd: 'drop', req }); BP.toast('هیچ فایلی دریافت نشد؛ اتصال را بررسی کنید و دوباره امتحان کنید.', 4000); return; }
        try { pack(req, ok, failed); } catch (x) { end(req); send({ cmd: 'drop', req }); stats.failed += 1; stats.lastErr = String(x.message || x).slice(0, 60); BP.toast(errText(stats.lastErr)); }
      } else if (s.stage === 'saving') {
        showPanel(`${label}: ذخیره در پوشهٔ دریافت‌ها…`, null);
      } else if (s.stage === 'done') {
        end(req); stats.done += 1;
        const miss = stats.lastFailed ? ` ${BP.faDigits(stats.lastFailed)} فایل دریافت نشد (در فهرست آمده است).` : '';
        if (s.kind === 'zip') BP.toast(`فایل ZIP با ${BP.faDigits(s.files)} فایل (${N.size(s.bytes)}) در پوشهٔ دریافت‌ها ذخیره شد.${miss}`, 5000);
        else BP.toast(`${BP.faDigits(s.voices)} صوت در یک فایل (مدت ${N.dur(s.seconds)}) ادغام شد و همراه فهرست زمان‌ها در پوشهٔ دریافت‌ها ذخیره شد.${s.wav ? ' (مرورگر رمزگذار Opus نداشت؛ فایل WAV است.)' : ''}${miss}`, 6000);
      } else if (s.stage === 'error') {
        end(req);
        if (s.err === 'cancel') { stats.cancelled += 1; BP.toast('لغو شد.'); return; }
        stats.failed += 1; stats.lastErr = String(s.err || '').slice(0, 60);
        BP.toast(errText(stats.lastErr), 4500);
      }
    });
    send({ cmd: 'fetch', req, rids });
  }
  function end(req) { handlers.delete(req); if (busy && busy.req === req) busy = null; hidePanel(); }

  function chatName(res) { return res.chat || (BP.chatName ? BP.chatName() : '') || ''; }

  function zipSelected() {
    stats.zipClicks += 1;
    const res = selection();
    if (!res) { BP.toast(ERR['no-selection']); return; }
    const withFile = res.messages.filter((m) => m.file && m.rid);
    if (!withFile.length) { BP.toast('در پیام‌های انتخاب‌شده فایلی نیست.'); return; }
    const chat = chatName(res);
    start('zip', withFile.map((m) => m.rid), 'دانلود یکجا', (req, ok, failed) => {
      const p = N.plan(res.messages, { chat, toJalali, failed });
      const texts = [{ path: 'فهرست.txt', text: p.index }];
      if (p.m3u) texts.push({ path: 'فهرست پخش.m3u8', text: p.m3u });
      send({ cmd: 'zip', req, entries: p.files.filter((f) => ok.has(f.rid)).map((f) => ({ rid: f.rid, path: f.path, date: f.date })), texts, name: p.zipName });
    });
  }

  function mergeSelected() {
    stats.mergeClicks += 1;
    const res = selection();
    if (!res) { BP.toast(ERR['no-selection']); return; }
    const chat = chatName(res);
    const mp = N.mergePlan(res.messages, { chat, toJalali });
    if (mp.items.length < 2) { BP.toast('برای ادغام دست‌کم دو صوت انتخاب کنید.'); return; }
    start('merge', mp.items.map((x) => x.rid), 'ادغام صوت‌ها', (req, ok) => {
      send({ cmd: 'merge', req, items: mp.items.filter((x) => ok.has(x.rid)), stereo: mp.stereo, gap, name: mp.name, timesName: mp.timesName, title: mp.title });
    });
  }

  // ---- the buttons in Bale's selection bar ----
  function inject() {
    const bar = Array.from(document.querySelectorAll(BAR)).find((b) => b.getClientRects().length > 0);
    if (!bar) return;
    let wrap = bar.querySelector('.bp-bs-wrap');
    if (!wrap) {
      const zipBtn = BP.iconButton(ZIP_ICON, 'همهٔ فایل‌های پیام‌های انتخاب‌شده در یک فایل ZIP، به ترتیب و با فهرست', zipSelected, 'bp-bs-btn bp-bs-zip');
      zipBtn.append(BP.el('span', { class: 'bp-bs-label', text: 'دانلود یکجا (zip)' }));
      const mergeBtn = BP.iconButton(MERGE_ICON, 'صوت‌های انتخاب‌شده در یک فایل، به ترتیب، با فهرست زمان‌ها', mergeSelected, 'bp-bs-btn bp-bs-merge');
      mergeBtn.append(BP.el('span', { class: 'bp-bs-label', text: 'ادغام صوت‌ها' }));
      wrap = BP.isolate(BP.el('span', { class: 'bp-ui bp-bs-wrap' }, [zipBtn, mergeBtn]));
      const copy = bar.querySelector('.bp-copy-wrap');
      if (copy) copy.after(wrap); else bar.append(wrap);
      stats.buttons += 1;
    }
    const res = selection();
    const msgs = (res && res.messages) || [];
    const files = msgs.filter((m) => m.file).length;
    const audio = msgs.filter((m) => N.isAudio(m.file)).length;
    const zipBtn = wrap.querySelector('.bp-bs-zip');
    const mergeBtn = wrap.querySelector('.bp-bs-merge');
    zipBtn.hidden = files === 0;
    mergeBtn.hidden = audio < 2;
    zipBtn.title = files ? `${BP.faDigits(files)} فایل در یک ZIP، به ترتیب و با فهرست` : '';
    mergeBtn.title = audio >= 2 ? `${BP.faDigits(audio)} صوت در یک فایل، با ${BP.faDigits(gap)} ثانیه فاصله و فهرست زمان‌ها` : '';
  }
  BP.onDomChange(inject);

  BP.batchSave = {
    zipSelected, mergeSelected,
    stats() {
      let s = null;
      const req = 'st' + Date.now();
      handlers.set(req, (x) => { s = x; });
      send({ cmd: 'status', req });
      handlers.delete(req);
      return { ...stats, gap, busy: !!busy, main: s };
    },
  };
})();
