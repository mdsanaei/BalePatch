// How much of a video has come in while it plays in Bale's media viewer (owner, 2026-12-19: a video not yet
// downloaded shows its size and, once its download arrow is pressed, a progress ring in the chat; pressing play instead
// opens the viewer, which streams it and says nothing of how much has arrived or how long to wait).
//
// Bale (Chat chunk 7192, VideoMessage.tsx): a click on the bubble opens MediaView with the video; the download ring is
// drawn only for Bale's own «download into the app» (Files/Download). The viewer (chunk 2, VideoPlayer.tsx) plays
// `video[data-testid="customized-controler-video"]` in `#VideoContentWrapper` from the file's address or
// `/__video-stream` (service worker, 206 ranges) and shows a spinner while waiting. Its time bar (VideoPlayer.shared.tsx
// RangeSlider) does draw a «buffered» part, up to `buffered.end(last range)`, but in `dark[300]` at 70% over a track of
// `fixed.light[50]` at 70%, i.e. darker than the part not yet loaded, which reads as nothing.
//
// What this adds:
//  - a badge at the video's top corner, in the look of Bale's own size badge: percentage, MB arrived of the file's size
//    (size from React's props through video-load-main.js; without it, the percentage alone), download speed and the time
//    left at that speed; a thin bar under it. It shows 0.5 s after the viewer opens if the video is not all in yet
//    (a video already in the browser, a blob: address, never shows it), says «بارگیری کامل شد» for 1.5 s at the end.
//    The amount is the sum of `video.buffered` ranges as a share of the duration, times the file's size: an estimate
//    that assumes an even bitrate.
//  - Bale's buffered part of the time bar in a clear tint (video-load.css sets `--video-control-buffered` and
//    `--video-control-track`, the variables Bale's RangeSlider already reads).
// Counters: `BP.videoLoad.stats()` → features-diag `vl*`.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.videoLoad) return;

  const VIDEO = 'video[data-testid="customized-controler-video"]';
  const SHOW_AFTER = 500; const DONE_FOR = 1500; const WINDOW = 5000; const TICK = 400;
  const st = { viewers: 0, sized: 0, noSize: 0, local: 0, shown: 0, completed: 0, maxPct: 0, lastKind: '', lastRate: 0, errors: 0, lastError: '' };
  let cur = null; // {video, src, size, dur, samples, seen, pill, doneAt}
  let timer = 0;

  function viewerVideo() {
    const v = document.querySelector('#VideoContentWrapper ' + VIDEO) || document.querySelector('[data-sentry-component="VideoPlayerFC"] ' + VIDEO);
    return v && v.isConnected ? v : null;
  }
  const srcOf = (v) => v.currentSrc || (v.querySelector('source') || {}).src || v.src || '';
  const kindOf = (u) => !u ? 'empty' : u.startsWith('blob:') ? 'blob' : u.startsWith('data:') ? 'data' : u.includes('/__video-stream') ? 'sw-stream' : /^https?:/.test(u) ? 'http' : 'other';

  function askSize(v) {
    v.removeAttribute('data-bp-vl-size');
    try { v.dispatchEvent(new CustomEvent('balepatch:videoload', { bubbles: true })); } catch (_) { /* MAIN script missing */ }
    const size = Number(v.getAttribute('data-bp-vl-size')) || 0;
    const dur = Number(v.getAttribute('data-bp-vl-dur')) || 0;
    if (size > 0) st.sized += 1; else st.noSize += 1;
    return { size, dur };
  }

  function bufferedOf(v, dur) {
    let sum = 0; let ahead = 0; let covered = true; let last = 0;
    try {
      const b = v.buffered; const t = v.currentTime;
      for (let i = 0; i < b.length; i++) {
        const s = Math.max(0, b.start(i)); const e = Math.min(dur || Infinity, b.end(i));
        if (e > s) sum += e - s;
        if (s > last + 0.5) covered = false;
        last = Math.max(last, e);
        if (t >= s - 0.25 && t <= e + 0.25) ahead = e - t;
      }
      if (!b.length) covered = false;
    } catch (_) { covered = false; }
    if (dur && last < dur - 0.5) covered = false;
    return { sum, ahead, covered };
  }

  const fa = (s) => BP.faDigits(s);
  const MB = 1024 * 1024;
  function sizeText(bytes) {
    if (bytes >= MB) return { n: (bytes / MB).toFixed(2), u: 'MB' };
    return { n: (bytes / 1024).toFixed(bytes >= 10240 ? 0 : 1), u: 'KB' };
  }
  function leftText(sec) {
    sec = Math.ceil(sec);
    if (sec < 60) return `${fa(Math.max(1, sec))} ثانیه مانده`;
    if (sec < 3600) return `${fa(Math.ceil(sec / 60))} دقیقه مانده`;
    return `${fa((sec / 3600).toFixed(1))} ساعت مانده`;
  }

  function hostOf(v) {
    const host = v.closest('#VideoContentWrapper, [data-testid="video-wrapper"]') || v.parentElement;
    if (host && getComputedStyle(host).position === 'static') host.setAttribute('data-bp-vl-host', '');
    return host;
  }

  function pillFor(c) {
    if (c.pill && c.pill.isConnected) return c.pill;
    const host = hostOf(c.video);
    if (!host) return null;
    c.pill = BP.el('div', { class: 'bp-vl', dir: 'rtl', 'aria-live': 'off' }, [
      BP.el('div', { class: 'bp-vl-l1' }), BP.el('div', { class: 'bp-vl-l2' }),
      BP.el('div', { class: 'bp-vl-bar' }, BP.el('i')),
    ]);
    host.append(c.pill);
    st.shown += 1;
    return c.pill;
  }

  function drop() {
    if (cur && cur.pill) cur.pill.remove();
    cur = null;
  }

  function draw(c, now) {
    const v = c.video;
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : c.dur;
    const buf = bufferedOf(v, dur);
    const frac = dur > 0 ? Math.min(1, buf.sum / dur) : 0;
    const complete = c.local || (dur > 0 && (buf.covered || frac >= 0.995));
    const pct = Math.floor(frac * 100);
    st.maxPct = Math.max(st.maxPct, pct);

    if (complete) {
      if (!c.pill) return; // never shown: nothing to say
      if (!c.doneAt) { c.doneAt = now; st.completed += 1; }
      if (now - c.doneAt > DONE_FOR) { c.pill.remove(); c.pill = null; return; }
      const p = pillFor(c);
      p.classList.add('bp-vl-done');
      p.children[0].textContent = '✓ بارگیری کامل شد';
      p.children[1].textContent = '';
      p.children[2].firstChild.style.width = '100%';
      return;
    }
    c.doneAt = 0;
    // The first data arrives as a jump (what came before metadata), which is not a speed.
    if (c.samples.length && c.samples[c.samples.length - 1].s === 0 && buf.sum > 0) c.samples.length = 0;
    c.samples.push({ t: now, s: buf.sum });
    while (c.samples.length > 2 && now - c.samples[0].t > WINDOW) c.samples.shift();
    if (now - c.seen < SHOW_AFTER) return;

    const p = pillFor(c);
    if (!p) return;
    p.classList.remove('bp-vl-done');
    const first = c.samples[0]; const last = c.samples[c.samples.length - 1];
    const dt = (last.t - first.t) / 1000;
    const rate = dt >= 1.5 ? Math.max(0, (last.s - first.s) / dt) : -1; // media seconds per second
    const bps = c.size > 0 && dur > 0 ? c.size / dur : 0;

    let l1 = `${fa(pct)}٪`;
    if (c.size > 0) {
      const got = sizeText(frac * c.size); const all = sizeText(c.size);
      const unit = got.u === all.u ? '' : ' ' + got.u;
      l1 += ` · \u2066${fa(got.n)}${unit} / ${fa(all.n)} ${all.u}\u2069`;
    } else if (!(dur > 0)) l1 = 'در حال بارگیری';
    let l2;
    // Before the first frame's data (HAVE_NOTHING) the browser reports nothing of what it has received: an MP4 whose
    // index sits at its end is read from there first.
    if (v.readyState < 1 && buf.sum === 0) { l1 = c.size > 0 ? `\u2066${fa(sizeText(c.size).n)} ${sizeText(c.size).u}\u2069` : 'در حال بارگیری'; l2 = 'در حال آماده شدن برای پخش…'; }
    else if (rate < 0) l2 = 'در حال سنجش سرعت…';
    else if (rate < 0.02) l2 = buf.ahead >= 15 ? 'بقیه همراه پخش گرفته می‌شود' : 'منتظر شبکه…';
    else {
      const left = leftText((dur - buf.sum) / rate);
      l2 = bps ? `\u2066${fa((rate * bps / MB).toFixed(rate * bps >= 10 * MB ? 0 : 1))} MB/s\u2069 · ${left}` : left;
      st.lastRate = Math.round(rate * 100) / 100;
    }
    p.children[0].textContent = l1;
    p.children[1].textContent = l2;
    p.children[2].firstChild.style.width = `${(frac * 100).toFixed(1)}%`;
  }

  function tick() {
    try {
      const v = viewerVideo();
      if (!v) { drop(); clearInterval(timer); timer = 0; return; }
      const src = srcOf(v);
      if (!cur || cur.video !== v || cur.src !== src) {
        if (cur && cur.pill) cur.pill.remove();
        const kind = kindOf(src);
        const local = kind === 'blob' || kind === 'data';
        if (local) st.local += 1;
        st.viewers += 1; st.lastKind = kind;
        cur = { video: v, src, ...askSize(v), samples: [], seen: Date.now(), pill: null, doneAt: 0, local };
      }
      draw(cur, Date.now());
    } catch (e) {
      st.errors += 1; st.lastError = String(e && e.message || e).slice(0, 80);
    }
  }

  BP.onDomChange(() => {
    if (timer || !viewerVideo()) return;
    timer = setInterval(tick, TICK);
    tick();
  });

  BP.videoLoad = {
    stats() {
      const v = viewerVideo();
      return {
        ...st, videoNow: !!v, badgeNow: !!(cur && cur.pill && cur.pill.isConnected),
        sizeNow: cur ? cur.size > 0 : false, kindNow: v ? kindOf(srcOf(v)) : 'none',
      };
    },
  };
})();
