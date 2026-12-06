// BalePatch video time-bar check — paste into the DevTools console on web.bale.ai (F12 → Console) while a video is
// open in Bale's media viewer. It shows only yes/no answers, counts, element kinds (tag and Bale's component name) and
// times in seconds: no names, no messages, no pictures, no addresses. Bale's page silences console.log, so the answers
// appear in a panel on the page (top left; drag its title bar to move it, «کپی متن پنل» copies it as text).
// After it is pasted: move the mouse over the video so its controls show, then click once on the time bar. The panel
// records that one click, then moves the video to its middle by itself to see whether the video can seek at all.
(() => {
  const old = document.getElementById('bp-video-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'bp-video-panel';
  panel.dir = 'rtl';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647;width:min(520px, calc(100vw - 16px));max-height:calc(100vh - 140px);overflow:auto;'
    + 'background:#fff;color:#111;border:2px solid #00b894;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);font:12px/1.5 Tahoma,sans-serif;padding:8px 10px;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:6px;font-weight:bold;margin-bottom:6px;cursor:move;user-select:none;';
  const ttl = document.createElement('span'); ttl.textContent = 'بررسی نوار زمان ویدئو'; ttl.style.marginInlineEnd = 'auto';
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = panel.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => { panel.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - dx)) + 'px'; panel.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - dy)) + 'px'; };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
    head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
  });
  const btn = (text) => { const b = document.createElement('button'); b.textContent = text; b.style.cssText = 'font:12px Tahoma,sans-serif;cursor:pointer;'; return b; };
  const copy = btn('کپی متن پنل');
  const close = btn('بستن ✕');
  head.append(ttl, copy, close);
  panel.append(head);
  ['mousedown', 'pointerdown', 'click', 'contextmenu'].forEach((t) => panel.addEventListener(t, (e) => e.stopPropagation()));
  document.body.append(panel);
  const cell = (tag, text, css) => { const c = document.createElement(tag); c.textContent = String(text); c.style.cssText = 'border:1px solid #ccc;padding:2px 5px;vertical-align:top;' + (css || ''); return c; };
  const note = (text) => { const d = document.createElement('div'); d.textContent = text; d.style.cssText = 'margin:6px 0;padding:4px 6px;background:#e8fbf6;border-radius:6px;'; panel.append(d); return d; };
  const pairs = (title, obj) => {
    const h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:bold;margin:8px 0 3px;'; panel.append(h);
    const t = document.createElement('table'); t.style.cssText = 'border-collapse:collapse;width:100%;table-layout:fixed;';
    const cg = document.createElement('colgroup'); cg.innerHTML = '<col style="width:62%"><col style="width:38%">'; t.append(cg);
    for (const [k, v] of Object.entries(obj)) {
      const tr = document.createElement('tr');
      tr.append(cell('td', k), cell('td', v, 'direction:ltr;text-align:center;overflow-wrap:anywhere;' + (v === false ? 'color:#c0392b;font-weight:bold;' : '')));
      t.append(tr);
    }
    panel.append(t);
  };
  copy.onclick = async () => {
    const lines = [];
    for (const n of panel.children) {
      if (n === head) continue;
      if (n.tagName === 'TABLE') for (const tr of n.rows) lines.push([...tr.cells].map((c) => c.textContent).join(': '));
      else lines.push((n.style.fontWeight === 'bold' ? '\n' : '') + n.textContent);
    }
    const text = 'بررسی نوار زمان ویدئو\n' + lines.join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;'; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    copy.textContent = ok ? 'کپی شد ✓' : 'کپی نشد';
    setTimeout(() => { copy.textContent = 'کپی متن پنل'; }, 2000);
  };

  // ---- what is on the page ----
  const CONTROLS = '[data-sentry-component="VideoControlFC"]';
  const kind = (el) => {
    if (!el || el.nodeType !== 1) return 'none';
    if (panel.contains(el)) return 'this-panel';
    const s = el.closest('[data-sentry-component]');
    return (el.tagName.toLowerCase() + (s ? '<' + s.getAttribute('data-sentry-component') : '')).slice(0, 60);
  };
  const controlsAll = [...document.querySelectorAll(CONTROLS)];
  const controls = controlsAll.find((c) => c.getClientRects().length) || controlsAll[0] || null;
  const sliders = controls ? controls.querySelectorAll('[role="slider"]') : [];
  const thumb = sliders.length ? sliders[sliders.length - 1] : null;
  const track = thumb && thumb.parentElement !== controls ? thumb.parentElement : null;
  const video = document.querySelector('#VideoContentWrapper video')
    || [...document.querySelectorAll('video')].find((v) => v.getClientRects().length) || null;
  const propsOf = (el) => { const k = el && Object.keys(el).find((x) => x.startsWith('__reactProps$')); return k ? el[k] : null; };
  const tp = propsOf(track);
  const shown = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none' || Number(cs.opacity) < 0.1) return false;
    }
    return !!el && el.getClientRects().length > 0;
  };
  const srcKind = (v) => {
    const u = v ? (v.currentSrc || (v.querySelector('source') || {}).src || '') : '';
    if (!v) return 'no-video';
    return !u ? 'empty' : u.startsWith('blob:') ? 'blob' : u.includes('/__video-stream') ? 'sw-stream' : u.startsWith('data:') ? 'data' : /^https?:/.test(u) ? 'http' : 'other';
  };
  const ranges = (r, dur) => {
    try {
      if (!r || !r.length) return '0';
      const out = [];
      for (let i = 0; i < r.length && i < 4; i++) out.push(`${Math.round(r.start(i))}-${Math.round(r.end(i))}`);
      return `${r.length}: ${out.join(', ')}${dur > 0 ? ` (${Math.round((r.end(r.length - 1) - r.start(0)) / dur * 100)}%)` : ''}`;
    } catch (_) { return 'error'; }
  };
  const dur = video && Number.isFinite(video.duration) ? video.duration : -1;
  let feats = {};
  const onFeats = (e) => { try { feats = JSON.parse(e.detail || '{}'); } catch (_) { feats = {}; } };
  document.addEventListener('balepatch:features-diag-result', onFeats);
  document.dispatchEvent(new CustomEvent('balepatch:features-diag'));
  document.removeEventListener('balepatch:features-diag-result', onFeats);

  const r = track ? track.getBoundingClientRect() : null;
  const probes = [];
  if (r) for (const f of [0.25, 0.5, 0.75]) {
    const x = r.left + r.width * f, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    probes.push(track.contains(top) ? 'track' : kind(top));
  }
  pairs('۱. افزونه و پیدا شدن نوار', {
    'نسخهٔ بله‌پچ در این برگه (اگر خالی است، برگه پس از به‌روزرسانی افزونه تازه نشده)': feats.version || 'no-answer',
    'بخش نوار زمان ویدئو در افزونه جواب داد': feats.vsControls !== undefined && feats.vsControls !== 'no-answer',
    'کنترل‌های ویدئوی نمایشگر (VideoControlFC): تعداد / دیده می‌شود': `${controlsAll.length} / ${controls ? shown(controls) : false}`,
    'لغزنده‌ها در کنترل‌ها / نوار زمان پیدا شد': `${sliders.length} / ${!!track}`,
    'اندازهٔ نوار (پهنا × بلندی، پیکسل)': r ? `${Math.round(r.width)} × ${Math.round(r.height)}` : '—',
    'نوار رویداد mousedown خود بله را دارد (react-range)': tp ? typeof tp.onMouseDown === 'function' : 'no-props',
    'چه چیزی روی نوار است در ۲۵٪ / ۵۰٪ / ۷۵٪ (track یعنی خود نوار)': probes.length ? probes.join(' / ') : '—',
    'پخش‌کنندهٔ کوچک شناور (MiniPlayer) باز است': !!document.querySelector('[aria-label="Playback progress"]'),
    'تعداد ویدئوهای صفحه / ویدئوی نمایشگر پیدا شد': `${document.querySelectorAll('video').length} / ${!!document.querySelector('#VideoContentWrapper video')}`,
  });
  pairs('۲. خود ویدئو', {
    'نوع منبع (blob یعنی کامل بارگیری‌شده، sw-stream یعنی تکه‌تکه از سرویس‌ورکر)': srcKind(video),
    'سرویس‌ورکر صفحه فعال است': !!(navigator.serviceWorker && navigator.serviceWorker.controller),
    'آمادگی ۰ تا ۴ / وضعیت شبکه ۰ تا ۳ / کد خطا': video ? `${video.readyState} / ${video.networkState} / ${video.error ? video.error.code : 0}` : '—',
    'مدت (ثانیه) / زمان فعلی / در حال پخش': video ? `${Math.round(dur)} / ${Math.round(video.currentTime)} / ${!video.paused}` : '—',
    'بازه‌های جابه‌جاشدنی (seekable)': video ? ranges(video.seekable, dur) : '—',
    'بازه‌های بارگیری‌شده (buffered)': video ? ranges(video.buffered, dur) : '—',
    'شمارنده‌های افزونه: کلیک / رسید / نرسید / آخرین نرسیدن': `${feats.vsPresses} / ${feats.vsLanded} / ${feats.vsMissed} / ${feats.vsLastMiss}`,
    'شمارنده‌های افزونه: روی خود نوار / از روی مختصات / چیزی که روی نوار بود': `${feats.vsByTarget} / ${feats.vsByPoint} / ${feats.vsOnTop}`,
  });

  // ---- one click on the bar, then a seek by code ----
  const wait = note('حالا موس را روی ویدئو ببرید تا کنترل‌ها پیدا شوند و یک بار روی نوار زمان کلیک کنید (تا ۶۰ ثانیه).');
  const ev = { pdTarget: '—', pdInTrack: false, pdNear: false, pdPrevented: '—', mdWindow: 0, mdDocument: 0, mdTrack: 0, clicks: 0, before: -1 };
  const vEvents = { seeking: 0, seeked: 0, waiting: 0, error: 0, emptied: 0, loadstart: 0, timeupdate: 0 };
  const vOn = {};
  if (video) for (const t of Object.keys(vEvents)) { vOn[t] = () => { vEvents[t] += 1; }; video.addEventListener(t, vOn[t]); }
  const near = (x, y) => {
    const q = track && track.getBoundingClientRect();
    return !!q && x >= q.left && x <= q.right && y >= q.top - 10 && y <= q.bottom + 10;
  };
  let armed = true; let pressAt = 0; let x0 = 0;
  // The extension moves the video in its own window-capture listener, which runs before this one, so the time before
  // the press is the one sampled last.
  let lastT = video ? video.currentTime : -1;
  const sampler = setInterval(() => { if (armed && video) lastT = video.currentTime; }, 100);
  const onPd = (e) => {
    if (!armed || panel.contains(e.target) || !near(e.clientX, e.clientY)) return;
    armed = false; pressAt = Date.now(); x0 = e.clientX;
    ev.pdTarget = kind(e.target); ev.pdInTrack = !!track && track.contains(e.target); ev.pdNear = true;
    ev.pdPrevented = e.defaultPrevented; ev.before = lastT;
    for (const k of Object.keys(vEvents)) vEvents[k] = 0;
    setTimeout(report, 1800);
  };
  const recent = () => pressAt && Date.now() - pressAt < 1500;
  const onMdW = () => { if (recent()) ev.mdWindow += 1; };
  const onMdD = () => { if (recent()) ev.mdDocument += 1; };
  const onMdT = () => { if (recent()) ev.mdTrack += 1; };
  const onClick = () => { if (recent()) ev.clicks += 1; };
  window.addEventListener('pointerdown', onPd, true);
  window.addEventListener('mousedown', onMdW, true);
  document.addEventListener('mousedown', onMdD, false);
  if (track) track.addEventListener('mousedown', onMdT, false);
  window.addEventListener('click', onClick, true);
  const stop = () => {
    clearInterval(sampler);
    window.removeEventListener('pointerdown', onPd, true);
    window.removeEventListener('mousedown', onMdW, true);
    document.removeEventListener('mousedown', onMdD, false);
    if (track) track.removeEventListener('mousedown', onMdT, false);
    window.removeEventListener('click', onClick, true);
  };
  const timer = setTimeout(() => { if (armed) { armed = false; stop(); wait.textContent = 'در ۶۰ ثانیه کلیکی روی نوار زمان دیده نشد؛ فقط آزمون جابه‌جایی با کد انجام می‌شود.'; codeSeek(); } }, 60000);
  close.onclick = () => { clearTimeout(timer); stop(); if (video) for (const t of Object.keys(vOn)) video.removeEventListener(t, vOn[t]); panel.remove(); };

  function report() {
    stop(); clearTimeout(timer);
    const q = track && track.getBoundingClientRect();
    const want = q && q.width > 0 && dur > 0 ? Math.round(Math.min(1, Math.max(0, (x0 - q.left) / q.width)) * dur) : -1;
    const now = video ? video.currentTime : -1;
    wait.textContent = 'کلیک ثبت شد.';
    pairs('۳. همان یک کلیک', {
      'عنصر زیر موس هنگام فشار': ev.pdTarget,
      'این عنصر درون نوار زمان بود': ev.pdInTrack,
      'افزونه فشار را گرفت (pointerdown لغو شد)': ev.pdPrevented,
      'mousedown رسید: پنجره / سند / خود نوار (وقتی افزونه گرفته باشد، ۰ درست است)': `${ev.mdWindow} / ${ev.mdDocument} / ${ev.mdTrack}`,
      'click رسید': ev.clicks,
      'زمان پیش از کلیک / جای کلیک / ۱٫۸ ثانیه بعد (ثانیه)': `${Math.round(ev.before)} / ${want} / ${Math.round(now)}`,
      'جابه‌جا شد (نزدیک جای کلیک)': want >= 0 && now >= want - 2 && now <= want + 4,
      'رویدادهای ویدئو: seeking / seeked / waiting / error / emptied / loadstart': `${vEvents.seeking} / ${vEvents.seeked} / ${vEvents.waiting} / ${vEvents.error} / ${vEvents.emptied} / ${vEvents.loadstart}`,
    });
    codeSeek();
  }

  // Moves the video to its middle through currentTime, as Bale's own slider does, to tell a press that never arrives
  // from a video that cannot seek.
  function codeSeek() {
    if (!video || !(dur > 0)) { note('آزمون جابه‌جایی با کد انجام نشد: ویدئو یا مدت آن پیدا نشد.'); return; }
    for (const k of Object.keys(vEvents)) vEvents[k] = 0;
    const before = video.currentTime;
    const target = Math.round(dur / 2);
    let threw = '';
    try { video.currentTime = target; } catch (e) { threw = String(e && e.name || e).slice(0, 40); }
    const right = video.currentTime;
    const n = note('ویدئو با کد به وسط برده شد؛ ۳ ثانیه صبر کنید…');
    setTimeout(() => {
      n.remove();
      pairs('۴. جابه‌جایی با کد (ویدئو به وسط برده شد)', {
        'پیش از آن / هدف / بلافاصله پس از آن / ۳ ثانیه بعد (ثانیه)': `${Math.round(before)} / ${target} / ${Math.round(right)} / ${Math.round(video.currentTime)}`,
        'به هدف رسید': video.currentTime >= target - 2 && video.currentTime <= target + 6,
        'خطا هنگام نوشتن currentTime': threw || 'none',
        'رویدادهای ویدئو: seeking / seeked / waiting / error / emptied / loadstart': `${vEvents.seeking} / ${vEvents.seeked} / ${vEvents.waiting} / ${vEvents.error} / ${vEvents.emptied} / ${vEvents.loadstart}`,
        'بازه‌های جابه‌جاشدنی اکنون': ranges(video.seekable, dur),
        'آمادگی ۰ تا ۴ / کد خطا اکنون': `${video.readyState} / ${video.error ? video.error.code : 0}`,
      });
      for (const t of Object.keys(vOn)) video.removeEventListener(t, vOn[t]);
      note('تمام شد. دکمهٔ «کپی متن پنل» را بزنید و متن را بفرستید.');
    }, 3000);
  }
  return 'BalePatch video check: panel shown (top left).';
})();
