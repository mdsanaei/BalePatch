// Runs in the PAGE's own world (manifest "world": "MAIN"). Bale's audio bar (owner, 2026-11-21): skip buttons, a bar
// that can be grabbed to move through the voice, and a speed control like Telegram's.
//
// What Bale's public code says (MainRoutes chunk, 2026-11-21):
//  - The bar is AudioBar.new.tsx: the memo component rendered with props {"data-sentry-element": "NewAudioBar"} draws
//    div.AudioBarContainer (onClick = go to the voice's message) > [div.ProgressBarWrapper > [div.ButtonsWrapper >
//    [IconWrapper (close svg), IconWrapper (speed svg, onClick cycles 0.5 → 1 → 1.5 → 2)], div.ButtonsWrapper.Main >
//    [AudioText (time), Name, div.Transport dir=ltr > [⏮ IconButton, IconWrapper (play/pause), ⏭ IconButton]]],
//    LinearProgress (a 3px Trail whose Path is scaled from the left, value = currentTime / duration)]. No sentry
//    marker on the DOM, so the Transport (div[dir=ltr] with three svg children) is found by shape and checked by its
//    fiber chain reaching the NewAudioBar props.
//  - AudioPlayerContext.tsx (PlayerProvider) plays through ONE `new Audio()` kept in a ref, never put in the page. Its
//    context value is {isPlaying, isOpen, isLoading, addEventListener, removeEventListener, play, pause, next,
//    previous, changePlaybackSpeed, seek, close}: seek(seconds) sets the element's currentTime, changePlaybackSpeed(v)
//    dispatches audioPlayer setPlayBackSpeed(v), and an effect then sets playbackRate = v (also on every new track).
//    addEventListener adds a listener to that element, so the first media event hands us the element itself.
//  - state.audioPlayer = {currentId, audioInfos: {[id]: {audio: {currentTime (ms), duration (ms), …}}}, playBackSpeed,
//    …}. The speed is saved by Bale in localStorage (audioPlaybackPreferences) and on load accepted only when it is
//    one of 0.5, 1, 1.5, 2; any other value comes back as 1, so ours is kept in chrome.storage.local by audio-bar.js
//    (isolated world) and put back the first time the bar is drawn.
//
// What it adds:
//  - three buttons in the Transport: −10 s, −3 s before ⏮ and +10 s after ⏭ (data-bp-ab-skip).
//  - a layer over Bale's thin line (.bp-ab-seek): on hover the line grows, a round handle shows where it is, and a
//    click or a drag moves the voice there (seek on release; the time under the pointer is shown above it).
//  - speed, Telegram's way: a click on Bale's speed button toggles 1× and the last other speed; hovering it opens a
//    panel with a slider (0.25×–3×, steps of 0.05) and preset chips; the mouse wheel over either changes it by 0.05.
//    Bale's icon is hidden and the exact value is written in its place.
// Every click of ours stops there, so Bale's container never takes it as «go to the message».
// Talks through synchronous DOM events: 'balepatch:audiobar' → 'balepatch:audiobar-state' (counters, no names);
// 'balepatch:audio-save' {speed, last} to audio-bar.js, which answers 'balepatch:audio' {cmd: 'prefs', speed, last};
// 'balepatch:audio-ask' asks for that answer.
(function () {
  'use strict';
  if (window.__balePatchAudioMain) return;
  window.__balePatchAudioMain = true;

  const MIN = 0.25, MAX = 3, STEP = 0.05;
  const PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
  const BALE_SPEEDS = [0.5, 1, 1.5, 2];
  const SKIPS = [[-10, 'ده ثانیه به عقب'], [-3, 'سه ثانیه به عقب'], [10, 'ده ثانیه به جلو']];
  const MEDIA_EVENTS = ['timeupdate', 'play', 'pause', 'seeked', 'ratechange', 'durationchange', 'loadedmetadata'];
  const stats = {
    bars: 0, foundBy: '', scans: 0, fiberNoParts: 0, shapeOnly: 0, noCtx: 0, media: false, skips: 0, seeks: 0, drags: 0, noTiming: 0, seekFailed: 0,
    speedSets: 0, speedToggles: 0, speedOpens: 0, speedFailed: 0, speedWheel: 0, restored: 0, prefs: false, errors: 0, lastError: '',
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round = (v) => Math.round(v * 100) / 100;
  const fmtSpeed = (v) => String(round(v)).replace(/^0\./, '0.') + '×';
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const fail = (err) => { stats.errors += 1; stats.lastError = String((err && (err.message || err.name)) || err).slice(0, 80); };

  // ---- React fibers, the player's context, the store ----
  const fiberOf = (el) => { const k = el && Object.keys(el).find((key) => key.startsWith('__reactFiber$')); return k ? el[k] : null; };
  function climb(fiber, pick, max) {
    for (let f = fiber, i = 0; f && i < max; f = f.return, i++) {
      const v = f.memoizedProps && pick(f.memoizedProps, f);
      if (v) return v;
    }
    return null;
  }
  const isBar = (p, f) => (p['data-sentry-element'] === 'NewAudioBar' ? f : null);
  const isCtx = (p) => (p.value && typeof p.value === 'object' && typeof p.value.seek === 'function' && typeof p.value.changePlaybackSpeed === 'function' ? p.value : null);
  function hostOf(f) {
    for (let c = f && f.child; c; c = c.sibling) {
      if (c.stateNode instanceof Element) return c.stateNode;
      const h = hostOf(c);
      if (h) return h;
    }
    return null;
  }
  const isStore = (s) => s && typeof s.getState === 'function' && typeof s.dispatch === 'function';
  let storeCache = null;
  function store() {
    if (storeCache) return storeCache;
    const shared = window[Symbol.for('balepatch.data')];
    try { const s = shared && shared.store(); if (isStore(s)) return (storeCache = s); } catch (_) { /* not ready */ }
    const f = bar && fiberOf(bar.transport);
    const s = f && climb(f, (p) => (isStore(p.store) ? p.store : null), 3000);
    return s ? (storeCache = s) : null;
  }
  function audioState() {
    const s = store();
    try { return (s && s.getState().audioPlayer) || null; } catch (_) { return null; }
  }
  function ctx() {
    const f = bar && fiberOf(bar.transport);
    return f ? climb(f, isCtx, 400) : null;
  }

  // ---- the audio element, taken from the first event Bale's player passes on ----
  let media = null;
  const hooked = new WeakSet();
  function hookMedia(c) {
    if (!c || typeof c.addEventListener !== 'function' || hooked.has(c.addEventListener)) return;
    hooked.add(c.addEventListener);
    try { MEDIA_EVENTS.forEach((t) => c.addEventListener(t, onMedia)); } catch (err) { fail(err); }
  }
  function onMedia(e) {
    if (e && e.target instanceof HTMLMediaElement) { media = e.target; stats.media = true; }
    if (e && e.type === 'ratechange') drawSpeed();
  }
  // {cur, dur} in seconds: the element when it has the track, else Bale's store (milliseconds there).
  function timing() {
    if (media && media.src && Number.isFinite(media.duration) && media.duration > 0) return { cur: media.currentTime, dur: media.duration };
    const ap = audioState();
    const info = ap && ap.currentId != null && ap.audioInfos ? ap.audioInfos[ap.currentId] : null;
    const a = info && info.audio;
    if (a && a.duration > 0) return { cur: (a.currentTime || 0) / 1000, dur: a.duration / 1000 };
    return null;
  }
  function seekTo(sec) {
    const c = ctx();
    try {
      if (c) c.seek(sec);
      else if (media) media.currentTime = sec;
      else { stats.seekFailed += 1; return false; }
    } catch (err) { fail(err); stats.seekFailed += 1; return false; }
    stats.seeks += 1;
    return true;
  }
  function skip(s) {
    const t = timing();
    if (!t) { stats.noTiming += 1; return; }
    stats.skips += 1;
    seekTo(clamp(t.cur + s, 0, t.dur));
  }

  // ---- finding the bar ----
  // First by React: the memo component Bale renders with {"data-sentry-element": "NewAudioBar"} has the container as
  // its first DOM node, so any div whose fiber reaches that component before reaching another DOM node is the
  // container. Its parts are then taken by position (ProgressBarWrapper first, the line after it; inside, the
  // close/speed group first and the main group with the Transport last). The shape search of 0.4.29 is kept second.
  let bar = null;
  const rejected = new WeakSet();
  let lastScan = 0;
  const isBarFiber = (f) => !!(f && f.memoizedProps && f.memoizedProps['data-sentry-element'] === 'NewAudioBar');
  function barFiberAbove(el) {
    const f = fiberOf(el);
    for (let r = f && f.return, i = 0; r && i < 6; r = r.return, i++) {
      if (isBarFiber(r)) return r;
      if (r.stateNode instanceof Element) return null; // another DOM node first: el is not the bar's first node
    }
    return null;
  }
  // The Transport inside the main group: a div[dir=ltr] with at least two children, else the main group's last child.
  function transportIn(pw) {
    const ltr = Array.from(pw.querySelectorAll('div[dir="ltr"]')).filter((d) => d.children.length >= 2 && d.querySelector('svg'));
    if (ltr.length) return ltr[ltr.length - 1];
    const main = pw.lastElementChild;
    const last = main && main.lastElementChild;
    return last && last.querySelector('svg') ? last : null;
  }
  function partsOf(container, t, by) {
    const pw = t ? Array.from(container.children).find((c) => c.contains(t)) : container.firstElementChild;
    if (!pw) return null;
    t = t || transportIn(pw);
    if (!t) return null;
    const line = Array.from(container.children).find((c) => c !== pw && !c.classList.contains('bp-ab-seek')) || null;
    const group = pw.firstElementChild && !pw.firstElementChild.contains(t) ? pw.firstElementChild : null;
    const speed = group && group.children.length >= 2 ? group.children[1] : null;
    stats.bars += 1;
    stats.foundBy = by;
    return { container, transport: t, pw, line, speed: speed && speed.querySelector('svg, .bp-ab-rate') ? speed : null, skips: null, seek: null };
  }
  function byFiber() {
    const ap = audioState();
    if (ap && ap.currentId == null) return null; // no voice is open: nothing to find
    const roots = Array.from(document.querySelectorAll('[aria-label="ChatAppBar"]'));
    const now = Date.now();
    // The whole page only now and then (a voice opened from elsewhere, or a header Bale renamed).
    if (now - lastScan > 1500) { lastScan = now; roots.push(document.body); }
    stats.scans += 1;
    for (const root of roots) {
      for (const d of root.querySelectorAll('div')) {
        if (d.closest('.bp-ui')) continue;
        if (!barFiberAbove(d)) continue;
        const b = partsOf(d, null, 'fiber');
        if (b) return b;
        stats.fiberNoParts += 1;
      }
    }
    return null;
  }
  function byShape() {
    for (const t of document.querySelectorAll('div[dir="ltr"]')) {
      if (rejected.has(t) || t.closest('.bp-ui')) continue;
      const kids = Array.from(t.children).filter((c) => !c.hasAttribute('data-bp-ab-skip'));
      if (kids.length !== 3 || !kids.every((c) => c.querySelector('svg'))) continue;
      const bf = climb(fiberOf(t), (p, f) => (isBarFiber(f) ? f : null), 25);
      let container = bf ? hostOf(bf) : null;
      if (!container || !container.contains(t)) {
        const c = t.parentElement && t.parentElement.parentElement && t.parentElement.parentElement.parentElement;
        const ok = c && c.children.length >= 2 && !c.matches('[aria-label="ChatAppBar"]') && c.closest('[aria-label="ChatAppBar"]');
        if (!ok) { rejected.add(t); continue; }
        container = c;
        stats.shapeOnly += 1;
      }
      const b = partsOf(container, t, bf ? 'shape+fiber' : 'shape');
      if (b) return b;
      rejected.add(t);
    }
    return null;
  }
  function findBar() {
    if (bar && bar.container.isConnected && bar.transport.isConnected && bar.container.contains(bar.transport)) return bar;
    bar = null;
    try { bar = byFiber(); } catch (err) { fail(err); }
    if (!bar) { try { bar = byShape(); } catch (err) { fail(err); } }
    return bar;
  }

  // ---- skip buttons ----
  const ARROW = 'M12 5V2L7 6.5 12 11V8a5.5 5.5 0 11-5.5 5.5H4.5A7.5 7.5 0 1012 5z';
  function skipButton(s, title) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bp-ab-skip';
    b.setAttribute('data-bp-ab-skip', String(s));
    b.title = title;
    b.setAttribute('aria-label', title);
    const flip = s > 0 ? ' transform="translate(24 0) scale(-1 1)"' : '';
    b.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW}" fill="currentColor"${flip}/>`
      + `<text x="12" y="16.2" text-anchor="middle" font-size="${Math.abs(s) >= 10 ? 6.6 : 7.4}" font-weight="700" fill="currentColor" font-family="Tahoma, Arial, sans-serif">${Math.abs(s)}</text></svg>`;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); skip(s); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  }
  function ensureSkips(b) {
    if (!b.skips) b.skips = SKIPS.map(([s, title]) => skipButton(s, title));
    const t = b.transport;
    const [m10, m3, p10] = b.skips;
    const own = Array.from(t.children).filter((c) => !c.hasAttribute('data-bp-ab-skip'));
    if (t.firstElementChild === m10 && m10.nextElementSibling === m3 && t.lastElementChild === p10) return;
    if (!own.length) return;
    t.insertBefore(m10, own[0]);
    t.insertBefore(m3, own[0]);
    t.append(p10);
  }

  // ---- the seek layer ----
  let hot = false, dragging = false, dragPos = 0, hoverPos = null, held = null, raf = 0;
  function ensureSeek(b) {
    b.container.setAttribute('data-bp-ab', '');
    if (b.line) b.line.setAttribute('data-bp-ab-line', '');
    if (b.seek && b.seek.parentElement === b.container) return;
    const layer = document.createElement('div');
    layer.className = 'bp-ab-seek';
    layer.innerHTML = '<div class="bp-ab-track"><div class="bp-ab-fill"></div></div><div class="bp-ab-thumb"></div><div class="bp-ab-tip"></div>';
    const frac = (e) => { const r = layer.getBoundingClientRect(); return r.width ? clamp((e.clientX - r.left) / r.width, 0, 1) : 0; };
    layer.addEventListener('pointerenter', (e) => { setHot(true); hoverPos = frac(e); });
    layer.addEventListener('pointerleave', () => { hoverPos = null; if (!dragging) setHot(false); });
    layer.addEventListener('pointermove', (e) => { hoverPos = frac(e); if (dragging) dragPos = hoverPos; });
    layer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      dragging = true; dragPos = frac(e); hoverPos = dragPos; setHot(true);
      layer.classList.add('bp-drag');
      try { layer.setPointerCapture(e.pointerId); } catch (_) { /* old pointer */ }
    });
    const end = (e, commit) => {
      if (!dragging) return;
      dragging = false;
      layer.classList.remove('bp-drag');
      const t = timing();
      if (commit && t) {
        const pos = e && e.clientX != null ? frac(e) : dragPos;
        stats.drags += 1;
        if (seekTo(pos * t.dur)) held = { pos, until: performance.now() + 700 };
      } else if (commit) stats.noTiming += 1;
      const r = layer.getBoundingClientRect();
      if (!e || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) { hoverPos = null; setHot(false); }
    };
    layer.addEventListener('pointerup', (e) => { e.stopPropagation(); end(e, true); });
    layer.addEventListener('pointercancel', () => end(null, false));
    layer.addEventListener('lostpointercapture', () => end(null, false));
    layer.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    layer.addEventListener('mousedown', (e) => e.stopPropagation());
    b.container.append(layer);
    b.seek = layer;
  }
  function setHot(on) {
    if (hot === on) return;
    hot = on;
    if (bar) { if (on) bar.container.setAttribute('data-bp-ab-hot', ''); else bar.container.removeAttribute('data-bp-ab-hot'); }
    if (on && !raf) raf = requestAnimationFrame(draw);
    if (on) draw();
  }
  function draw() {
    raf = 0;
    if (!bar || !bar.seek) return;
    const layer = bar.seek;
    const t = timing();
    let pos = dragging ? dragPos : t ? clamp(t.cur / t.dur, 0, 1) : 0;
    if (!dragging && held) { if (performance.now() < held.until && t && Math.abs(t.cur / t.dur - held.pos) > 0.01) pos = held.pos; else held = null; }
    const pct = (pos * 100).toFixed(3) + '%';
    layer.querySelector('.bp-ab-fill').style.width = pct;
    layer.querySelector('.bp-ab-thumb').style.left = pct;
    const tip = layer.querySelector('.bp-ab-tip');
    const at = dragging ? dragPos : hoverPos;
    if (t && at != null) {
      tip.textContent = fmtTime(at * t.dur) + ' / ' + fmtTime(t.dur);
      tip.style.left = (at * 100).toFixed(3) + '%';
      tip.style.display = 'block';
    } else tip.style.display = 'none';
    if (hot || dragging) raf = requestAnimationFrame(draw);
  }

  // ---- speed ----
  let lastSpeed = 1.5, saved = null, restored = false, pop = null, openTimer = 0, closeTimer = 0;
  function curSpeed() {
    const ap = audioState();
    const v = ap && Number(ap.playBackSpeed);
    if (v > 0) return v;
    return media ? media.playbackRate : 1;
  }
  function setSpeed(v, opts) {
    v = round(clamp(v, MIN, MAX));
    const c = ctx();
    let ok = false;
    try { if (c) { c.changePlaybackSpeed(v); ok = true; } } catch (err) { fail(err); }
    try { if (media) { media.playbackRate = v; ok = true; } } catch (err) { fail(err); }
    if (!ok) { stats.speedFailed += 1; return false; }
    stats.speedSets += 1;
    if (Math.abs(v - 1) > 1e-3) lastSpeed = v;
    if (!opts || opts.save !== false) document.dispatchEvent(new CustomEvent('balepatch:audio-save', { detail: JSON.stringify({ speed: v, last: lastSpeed }) }));
    drawSpeed(v);
    return true;
  }
  function drawSpeed(v) {
    if (v == null) v = curSpeed();
    const sp = bar && bar.speed;
    if (sp) {
      let label = sp.querySelector(':scope > .bp-ab-rate');
      if (!label) { label = document.createElement('span'); label.className = 'bp-ab-rate'; sp.append(label); }
      const txt = fmtSpeed(v);
      if (label.textContent !== txt) label.textContent = txt;
      if (Math.abs(v - 1) > 1e-3) label.setAttribute('data-bp-on', ''); else label.removeAttribute('data-bp-on');
    }
    if (pop) {
      pop.querySelector('.bp-ab-sp-val').textContent = fmtSpeed(v);
      const range = pop.querySelector('input');
      if (document.activeElement !== range) range.value = String(v);
      pop.querySelectorAll('[data-v]').forEach((c) => c.toggleAttribute('data-bp-on', Math.abs(Number(c.dataset.v) - v) < 1e-3));
    }
  }
  function ensureSpeed(b) {
    const sp = b.speed;
    if (!sp) return;
    if (!sp.hasAttribute('data-bp-ab-speed')) {
      sp.setAttribute('data-bp-ab-speed', '');
      sp.title = 'سرعت پخش: کلیک میان ۱× و سرعت قبلی جابه‌جا می‌کند؛ موس را نگه دارید تا همهٔ سرعت‌ها باز شود';
      sp.addEventListener('wheel', onWheel, { passive: false });
    }
    drawSpeed();
  }
  function onWheel(e) {
    e.preventDefault(); e.stopPropagation();
    stats.speedWheel += 1;
    setSpeed(curSpeed() + (e.deltaY < 0 ? STEP : -STEP));
  }
  function toggleSpeed() {
    stats.speedToggles += 1;
    const v = curSpeed();
    setSpeed(Math.abs(v - 1) > 1e-3 ? 1 : lastSpeed || 1.5);
  }
  function openPop() {
    if (pop || !bar || !bar.speed) return;
    stats.speedOpens += 1;
    pop = document.createElement('div');
    pop.className = 'bp-ui bp-ab-speedpop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'سرعت پخش');
    pop.innerHTML = '<div class="bp-ab-sp-head"><span>سرعت پخش</span><b class="bp-ab-sp-val" dir="ltr"></b></div>'
      + `<input class="bp-ab-sp-range" type="range" dir="ltr" min="${MIN}" max="${MAX}" step="${STEP}" aria-label="سرعت پخش">`
      + `<div class="bp-ab-sp-scale" dir="ltr"><span>${fmtSpeed(MIN)}</span><span>${fmtSpeed(MAX)}</span></div>`
      + '<div class="bp-ab-sp-chips" dir="ltr">' + PRESETS.map((v) => `<button type="button" data-v="${v}">${fmtSpeed(v)}</button>`).join('') + '</div>';
    const range = pop.querySelector('input');
    let t = 0;
    range.addEventListener('input', () => {
      const v = Number(range.value);
      pop.querySelector('.bp-ab-sp-val').textContent = fmtSpeed(v);
      clearTimeout(t);
      t = setTimeout(() => setSpeed(v), 60);
    });
    pop.querySelectorAll('[data-v]').forEach((c) => c.addEventListener('click', (e) => { e.stopPropagation(); setSpeed(Number(c.dataset.v)); }));
    pop.addEventListener('wheel', onWheel, { passive: false });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); } }, true);
    document.body.append(pop);
    placePop();
    drawSpeed();
  }
  function placePop() {
    if (!pop || !bar || !bar.speed) return;
    const r = bar.speed.getBoundingClientRect();
    const w = pop.offsetWidth || 236;
    pop.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    pop.style.top = (r.bottom + 8) + 'px';
  }
  function closePop() {
    clearTimeout(openTimer); clearTimeout(closeTimer);
    if (pop) { pop.remove(); pop = null; }
  }
  const inSpeed = (n) => !!(n && n.closest && (n.closest('[data-bp-ab-speed]') || n.closest('.bp-ab-speedpop')));
  window.addEventListener('pointerover', (e) => {
    if (!inSpeed(e.target)) return;
    clearTimeout(closeTimer);
    if (!pop && e.target.closest('[data-bp-ab-speed]')) { clearTimeout(openTimer); openTimer = setTimeout(openPop, 220); }
  }, true);
  window.addEventListener('pointerout', (e) => {
    if (!inSpeed(e.target) || inSpeed(e.relatedTarget)) return;
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function later() {
      if (!pop) return;
      // Still over the panel or the button, or dragging the slider with the pointer outside: look again later.
      if (pressInPop || pop.matches(':hover') || (bar && bar.speed && bar.speed.matches(':hover'))) { closeTimer = setTimeout(later, 350); return; }
      closePop();
    }, 350);
  }, true);
  let pressInPop = false;
  window.addEventListener('pointerdown', (e) => { pressInPop = !!(pop && pop.contains(e.target)); }, true);
  window.addEventListener('pointerup', () => { pressInPop = false; }, true);
  // Bale's speed icon has its own onClick (React, at the root): taken here first, at the window in the capture phase.
  window.addEventListener('click', (e) => {
    const sp = e.target && e.target.closest && e.target.closest('[data-bp-ab-speed]');
    if (!sp) return;
    e.preventDefault(); e.stopImmediatePropagation();
    toggleSpeed();
  }, true);
  window.addEventListener('pointerdown', (e) => { if (pop && !inSpeed(e.target)) closePop(); }, true);

  function maybeRestore() {
    if (restored || !stats.prefs || !bar) return;
    if (!ctx() && !media) return;
    restored = true;
    if (saved && !BALE_SPEEDS.includes(saved) && Math.abs(curSpeed() - 1) < 1e-3 && setSpeed(saved, { save: false })) stats.restored += 1;
  }
  document.addEventListener('balepatch:audio', (e) => {
    let d = null;
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (!d || d.cmd !== 'prefs') return;
    stats.prefs = true;
    saved = Number(d.speed) > 0 ? round(clamp(Number(d.speed), MIN, MAX)) : null;
    if (Number(d.last) > 0) lastSpeed = round(clamp(Number(d.last), MIN, MAX));
    maybeRestore();
  });

  // ---- keeping it in place ----
  let pending = 0;
  function sync() {
    pending = 0;
    try {
      const b = findBar();
      if (!b) { closePop(); if (hot) { hot = false; } return; }
      const c = ctx();
      if (c) hookMedia(c); else if (!b.noCtxCounted) { b.noCtxCounted = true; stats.noCtx += 1; }
      ensureSkips(b);
      ensureSeek(b);
      ensureSpeed(b);
      maybeRestore();
      if (pop) placePop();
    } catch (err) { fail(err); }
  }
  const schedule = () => { if (!pending) pending = setTimeout(sync, 120); };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', () => { if (pop) placePop(); });
  schedule();
  document.dispatchEvent(new CustomEvent('balepatch:audio-ask'));

  document.addEventListener('balepatch:audiobar', () => {
    let now = {};
    try {
      const b = findBar();
      now = {
        barNow: !!b, ctxNow: !!(b && ctx()), mediaNow: !!media, timingNow: !!timing(), speedNow: round(curSpeed()),
        skipsDrawn: document.querySelectorAll('[data-bp-ab-skip]').length, seekDrawn: !!(b && b.seek && b.seek.isConnected),
        speedTagged: !!(b && b.speed), lineFound: !!(b && b.line), saved: saved || 0, last: lastSpeed,
        trackNow: (() => { const ap = audioState(); return ap ? ap.currentId != null : 'no-store'; })(),
        ltrNow: Array.from(document.querySelectorAll('div[dir="ltr"]')).filter((d) => d.children.length >= 3 && d.querySelector('svg')).length,
        fiberNow: Array.from(document.querySelectorAll('div')).filter((d) => barFiberAbove(d)).length,
        transportKids: b ? b.transport.children.length : -1,
      };
    } catch (err) { now = { probeError: (err && err.name) || 'x' }; }
    document.dispatchEvent(new CustomEvent('balepatch:audiobar-state', { detail: JSON.stringify({ ok: true, ...stats, ...now }) }));
  });
})();
