// Click and drag on the time bar of Bale's video player (the media viewer) move the playback position.
//
// Bale (chunk 2, VideoPlayer.tsx and VideoControl.tsx) draws the controls through a portal into
// `#MEDIA_VIEW_FOOTER_VIDEO_CONTROL_PORTAL` in MediaViewFooter: `[data-sentry-component="VideoControlFC"]`
// (direction:ltr) > [ControlWrapper (time, speed, volume with its own small slider, full screen),
// VideoSliderWrapper > [PlayPauseButton, RangeSlider]]. RangeSlider is react-range's Range (VideoPlayer.shared.tsx,
// chunk 4452): the track is the div that holds the `[role="slider"]` thumb, its mousedown/touchstart move the thumb
// and call onChange, which sets `video.currentTime`. The video itself is `#VideoContentWrapper video`
// (`data-testid="customized-controler-video"`). Why a click did not move the video on the owner's page is not known
// from the public code (2026-11-26): react-range listens to mousedown, which never comes when something cancels the
// pointerdown or stops the mousedown before React's listener; or the stream may refuse to seek. So here a mouse
// press on that track is taken at the window in the capture phase (preventDefault, so Chrome sends no mousedown and
// react-range does not move a second time), and the position under the pointer is written to `video.currentTime`
// directly, on press and while dragging; Bale's own thumb follows on the next timeupdate. A time tip and a mark show
// where the pointer is. Counters (`BP.videoSeek.stats()`) say whether the seek landed and, if not, why.
// 0.4.35 (0.4.34 did not work for the owner, cause unknown): a press is also taken when it lands on the shown bar's
// box while another element lies over it, and the click that follows is kept from that element.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.videoSeek) return;

  const CONTROLS = '[data-sentry-component="VideoControlFC"]';
  const st = {
    presses: 0, drags: 0, seeks: 0, landed: 0, missed: 0, notSeekable: 0, noVideo: 0, noDuration: 0,
    hovers: 0, errors: 0, lastMiss: '', lastError: '', byTarget: 0, byPoint: 0, lastOnTop: '', downsInControls: 0,
  };
  let drag = null; // {track, video, dur, moved, raf, x}
  let tip = null; let mark = null; let hoverTrack = null;

  function videoOf() {
    const inViewer = document.querySelector('#VideoContentWrapper video');
    if (inViewer) return inViewer;
    const all = Array.from(document.querySelectorAll('video[data-testid="customized-controler-video"]'));
    return all.find((v) => v.getClientRects().length) || all[0] || null;
  }

  // The time slider is the last `[role="slider"]` of the controls (the volume slider sits earlier, in ControlWrapper).
  function trackOf(controls) {
    const sliders = controls ? controls.querySelectorAll('[role="slider"]') : [];
    const thumb = sliders.length ? sliders[sliders.length - 1] : null;
    return thumb && thumb.parentElement && thumb.parentElement !== controls ? thumb.parentElement : null;
  }

  function trackAt(target) {
    const controls = target && target.closest && target.closest(CONTROLS);
    if (!controls) return null;
    const track = trackOf(controls);
    return track && track.contains(target) ? track : null;
  }

  // Hidden controls: MediaViewFooter fades out with opacity 0 and pointer-events none, so a press there is not meant
  // for the bar.
  function shown(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none' || Number(cs.opacity) < 0.1) return false;
    }
    return el.getClientRects().length > 0;
  }

  // 0.4.35: the press is also taken by position, when the point lies on the drawn bar (±PAD px above and below, the
  // thumb and the thin line being hard to hit) but the element under the pointer is something else laid over it.
  const PAD = 8;
  function trackByPoint(x, y) {
    const controls = document.querySelectorAll(CONTROLS);
    for (const c of controls) {
      const track = trackOf(c);
      if (!track) continue;
      const r = track.getBoundingClientRect();
      if (r.width < 20 || x < r.left || x > r.right || y < r.top - PAD || y > r.bottom + PAD) continue;
      if (shown(track)) return track;
    }
    return null;
  }

  function kindOf(el) {
    if (!el || el.nodeType !== 1) return 'none';
    const s = el.closest('[data-sentry-component]');
    const name = s ? s.getAttribute('data-sentry-component') : '';
    return `${el.tagName.toLowerCase()}${name ? '<' + name : ''}`.slice(0, 60);
  }

  function durationOf(video, track) {
    if (video && Number.isFinite(video.duration) && video.duration > 0) return video.duration;
    const thumb = track && track.querySelector('[role="slider"]');
    const max = thumb ? Number(thumb.getAttribute('aria-valuemax')) : 0;
    return max > 0 ? max : 0;
  }

  // The controls are laid out left to right whatever the page's direction (VideoControl.tsx: direction:ltr).
  function fracAt(track, x) {
    const r = track.getBoundingClientRect();
    return r.width > 0 ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : 0;
  }

  const fmt = (s) => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
    const two = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
  };

  function inRanges(ranges, t) {
    try {
      for (let i = 0; i < ranges.length; i++) if (t >= ranges.start(i) - 0.5 && t <= ranges.end(i) + 0.5) return true;
    } catch (_) { /* a detached element */ }
    return false;
  }

  function showAt(track, x, dur) {
    if (!tip || !tip.isConnected || tip.parentElement !== track) {
      if (tip) tip.remove();
      if (mark) mark.remove();
      tip = BP.el('div', { class: 'bp-vs-tip', 'aria-hidden': 'true' });
      mark = BP.el('div', { class: 'bp-vs-mark', 'aria-hidden': 'true' });
      track.append(mark, tip);
      track.setAttribute('data-bp-vs', '');
    }
    const f = fracAt(track, x);
    const px = `${(f * 100).toFixed(2)}%`;
    tip.style.left = px; mark.style.left = px;
    tip.textContent = dur > 0 ? fmt(f * dur) : '—';
  }

  function hideTip() {
    if (tip) tip.remove();
    if (mark) mark.remove();
    tip = null; mark = null;
    document.querySelectorAll('[data-bp-vs]').forEach((t) => t.removeAttribute('data-bp-vs'));
  }

  function seek(video, dur, frac, final) {
    const target = Math.min(Math.max(0, frac * dur), Math.max(0, dur - 0.05));
    st.seeks += 1;
    const seekable = inRanges(video.seekable, target);
    try { video.currentTime = target; } catch (e) { st.errors += 1; st.lastError = String(e && e.message || e).slice(0, 80); return; }
    if (!final) return;
    // A seek is said to land when the video is near the target 1.5 s later (it may have played on since).
    setTimeout(() => {
      const now = video.currentTime;
      if (now >= target - 1 && now <= target + 3) { st.landed += 1; return; }
      st.missed += 1;
      if (!seekable) st.notSeekable += 1;
      st.lastMiss = `${seekable ? 'reverted' : 'not-seekable'}:${Math.round(target)}→${Math.round(now)}`;
    }, 1500);
  }

  window.addEventListener('pointerdown', BP.safe((e) => {
    if (e.button !== 0 || (e.pointerType !== 'mouse' && e.pointerType !== 'pen')) return;
    if (e.target && e.target.closest && e.target.closest(CONTROLS)) st.downsInControls += 1;
    let track = trackAt(e.target);
    if (track) st.byTarget += 1;
    else {
      track = trackByPoint(e.clientX, e.clientY);
      if (!track) return;
      st.byPoint += 1;
      st.lastOnTop = kindOf(e.target);
    }
    st.presses += 1;
    const video = videoOf();
    if (!video) { st.noVideo += 1; return; } // leave the press to Bale
    const dur = durationOf(video, track);
    if (!(dur > 0)) { st.noDuration += 1; return; }
    e.preventDefault(); // no mousedown follows, so react-range does not seek a second time
    e.stopPropagation();
    drag = { track, video, dur, moved: false, raf: 0, x: e.clientX };
    // When the press was taken by position, whatever lies over the bar must not get the click that follows (the
    // viewer's backdrop closes it on a click).
    if (!track.contains(e.target)) swallowClickUntil = Date.now() + 1500;
    track.classList.add('bp-vs-drag');
    showAt(track, e.clientX, dur);
    seek(video, dur, fracAt(track, e.clientX), false);
  }), true);

  window.addEventListener('pointermove', BP.safe((e) => {
    if (drag) {
      if (!(e.buttons & 1)) { endDrag(e.clientX); return; }
      e.preventDefault();
      if (Math.abs(e.clientX - drag.x) > 2) drag.moved = true;
      drag.x = e.clientX;
      showAt(drag.track, e.clientX, drag.dur);
      if (!drag.raf) {
        drag.raf = requestAnimationFrame(() => {
          if (!drag) return;
          drag.raf = 0;
          seek(drag.video, drag.dur, fracAt(drag.track, drag.x), false);
        });
      }
      return;
    }
    if (e.pointerType !== 'mouse') return;
    const track = trackAt(e.target) || (document.querySelector(CONTROLS) ? trackByPoint(e.clientX, e.clientY) : null);
    if (track) {
      if (hoverTrack !== track) { st.hovers += 1; hoverTrack = track; }
      showAt(track, e.clientX, durationOf(videoOf(), track));
    } else if (hoverTrack) { hoverTrack = null; hideTip(); }
  }), true);

  function endDrag(x) {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.raf) cancelAnimationFrame(d.raf);
    d.track.classList.remove('bp-vs-drag');
    if (d.moved) st.drags += 1;
    seek(d.video, d.dur, fracAt(d.track, x), true);
    if (!hoverTrack || !d.track.matches(':hover')) { hoverTrack = null; hideTip(); }
  }

  window.addEventListener('pointerup', BP.safe((e) => {
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();
    endDrag(e.clientX);
  }), true);
  let swallowClickUntil = 0;
  window.addEventListener('click', (e) => {
    if (Date.now() > swallowClickUntil) return;
    swallowClickUntil = 0;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  window.addEventListener('pointercancel', () => { if (drag) endDrag(drag.x); }, true);
  window.addEventListener('blur', () => { if (drag) endDrag(drag.x); });

  BP.videoSeek = {
    stats() {
      const controls = document.querySelector(CONTROLS);
      const track = trackOf(controls);
      const video = videoOf();
      let src = 'none';
      if (video) {
        const u = video.currentSrc || (video.querySelector('source') || {}).src || '';
        src = !u ? 'empty' : u.startsWith('blob:') ? 'blob' : u.includes('/__video-stream') ? 'sw-stream' : u.startsWith('data:') ? 'data' : /^https?:/.test(u) ? 'http' : 'other';
      }
      let seekPct = -1;
      if (video && Number.isFinite(video.duration) && video.duration > 0) {
        try { const s = video.seekable; seekPct = s.length ? Math.round((s.end(s.length - 1) - s.start(0)) / video.duration * 100) : 0; } catch (_) { seekPct = -2; }
      }
      return {
        ...st,
        trackShown: track ? shown(track) : false,
        controlsNow: !!controls, trackNow: !!track, videoNow: !!video, src,
        readyState: video ? video.readyState : -1, seekPct,
        duration: video && Number.isFinite(video.duration) ? Math.round(video.duration) : -1,
      };
    },
  };
})();
