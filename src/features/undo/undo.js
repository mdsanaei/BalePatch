// Feature: «بازگردانی» — undo-main.js (MAIN world) does the work; this side draws the bar and keeps the switch.
// Since 2026-12-09 the bar copies Telegram's UndoView (Android, UndoView.java; owner, 2026-12-09: «با همه تنظیمات تلگرام
// موافقم، حتی در شکل و شباهت (البته به فارسی)»): one bar at a time, centred over the chat and as wide as its text
// (280–440px; the chat's full width was dropped on 2026-12-17, owner: «مناسب نیست»), sitting
// just above the message box and sliding up from behind it (180 ms, decelerating; down again in 250 ms), 48px high,
// corners of 10px, #272f38 at 92%, white 15px text, a 18px countdown ring (2px, the time left shrinking, the seconds
// inside, 12px bold) on every bar that can be taken back (since 2026-12-21; before, only delete, clear and leave had it
// and the others an icon), an icon only on plain notes, and «بازگردانی» bold 14px in #85caff with the undo arrow at the end. Plain notes (after an undo, or a failure) are
// Telegram's 3 s info bar. Without an open chat the bar sits at the foot of the chat list. Kept ours on purpose (the
// owner's exceptions): which actions have an undo (undo-main.js), a click on the bar's body closes the bar while the
// time still runs (Alt+Z still takes it back), and Alt+Z. When the address leaves a chat, everything waiting is made
// final (undo-main.js flush). Setting 'undo.on' (default on); the time is fixed at 5 s ('undo.seconds' is no longer read).
// BP.undo for the about window, the popup, the command window and the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.undo) return;

  const fa = BP.faDigits;
  const clock = () => performance.now(); // the clock of the items' `at` too: Bale changes Date in the page's world (undo-main.js)
  const NOTE_MS = 3000; // Telegram's info bars: timeLeft = 3000
  let items = [];
  const dismissed = new Set(); // ids whose bar was closed by a click on its body
  let note = null; // {text, kind, until}
  const st = { bars: 0, notes: 0, dismissed: 0, flushes: 0, placedChat: 0, placedList: 0, placedWindow: 0, stuck: 0 };

  function ask(cmd, extra) {
    let out = null;
    const on = (e) => { try { out = JSON.parse(e.detail || '{}'); } catch (_) { out = null; } };
    document.addEventListener('balepatch:undo-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:undo', { detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:undo-state', on);
    return out;
  }
  document.addEventListener('balepatch:undo-state', (e) => {
    let d = null;
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (!d) return;
    items = Array.isArray(d.items) ? d.items : [];
    for (const id of [...dismissed]) if (!items.some((i) => i.id === id)) dismissed.delete(id);
    if (items.length) note = null; // a new action replaces a note, as Telegram's next showWithAction
    render();
  });
  document.addEventListener('balepatch:undo-note', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (!d.text) return;
    note = { text: d.text, kind: d.kind || 'note', until: clock() + NOTE_MS, seq: clock() };
    st.notes += 1;
    render();
  });
  // A chat being left or deleted is closed at once, like Bale's Esc (navigate to the same path without the chat).
  document.addEventListener('balepatch:undo-close', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    const key = BP.chatKey && BP.chatKey();
    if (!key || String(key).split('#')[0] !== String(d.uid)) return;
    BP.navigate(location.pathname, { replace: true });
  });
  // Leaving a chat makes what waits final, as Telegram does when its chat screen goes away.
  let lastChat = BP.chatKey ? BP.chatKey() : null;
  BP.onUrlChange(() => {
    const now = BP.chatKey ? BP.chatKey() : null;
    if (now === lastChat) { place(); return; }
    lastChat = now;
    if (items.length) { st.flushes += 1; ask('flush', { keepLeave: !now }); }
    setTimeout(place, 150);
  });

  // ---- settings ----
  let on = true;
  async function load() {
    on = (await BP.storage.get('undo.on', true)) !== false;
    ask('set', { on });
  }
  load();
  setTimeout(() => ask('set', { on }), 1500);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch['undo.on']) load(); }); } catch (_) { /* context lost */ }

  // ---- the bar ----
  const svg = (d, cls) => `<svg class="${cls || ''}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const ICONS = {
    forward: 'M14 5l7 7-7 7M21 12H10a7 7 0 0 0-7 7',
    edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
    block: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6l12.8 12.8',
    kick: 'M15 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM16 11h6',
    undone: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    failed: 'M12 9v4.5M12 17v.01M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    note: 'M5 12.5l4.5 4.5L19 7.5',
  };
  // Every bar with «بازگردانی» has the countdown ring (owner, 2026-12-21: one look for all; Telegram draws it only for
  // what waits for the time, but here the time to take an action back is what matters, done at once or not). Notes
  // without the button keep their icon.
  const C = 2 * Math.PI * 8;
  let slot = null, bar = null, lead = null, text = null, btn = null;
  let shown = null; // {key, kind, at, ms}
  let hideTimer = 0;

  function build() {
    if (slot && slot.isConnected) return;
    slot = BP.el('div', { class: 'bp-ui bp-tg-slot', dir: 'rtl' });
    lead = BP.el('span', { class: 'bp-tg-lead' });
    text = BP.el('span', { class: 'bp-tg-text' });
    btn = BP.el('button', { class: 'bp-tg-undo', type: 'button', title: 'Alt+Z' });
    btn.innerHTML = svg(ICONS.undone, 'bp-tg-undo-ic') + '<span>بازگردانی</span>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (shown && shown.id) ask('undo', { id: shown.id });
    });
    bar = BP.el('div', { class: 'bp-tg-bar', role: 'status', 'aria-live': 'polite' }, [lead, text, btn]);
    // Ours, kept on purpose: a click on the body closes the bar; the time to take it back still runs (Alt+Z).
    bar.addEventListener('click', () => {
      if (!shown) return;
      if (shown.id) { dismissed.add(shown.id); st.dismissed += 1; } else note = null;
      render();
    });
    for (const t of ['mousedown', 'pointerdown']) bar.addEventListener(t, (e) => e.stopPropagation());
    slot.append(bar);
    document.body.append(slot);
  }

  function want() {
    const now = clock();
    const live = items.filter((i) => !dismissed.has(i.id));
    const i = live[live.length - 1];
    if (i) return { key: 'i:' + i.id, id: i.id, kind: i.kind, title: i.title || '', at: i.at, ms: i.ms, ring: true, undo: true };
    if (note && note.until > now) return { key: 'n:' + note.seq, kind: note.kind, title: note.text, at: note.until - NOTE_MS, ms: NOTE_MS, ring: false, undo: false };
    return null;
  }

  function fill(w) {
    text.textContent = w.title;
    btn.hidden = !w.undo;
    bar.classList.toggle('bp-tg-info', !w.undo);
    if (w.ring) {
      const left = Math.max(0, w.at + w.ms - clock());
      lead.innerHTML = '<svg class="bp-tg-ring" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><b class="bp-tg-num"></b>';
      const c = lead.querySelector('circle');
      c.style.strokeDasharray = String(C);
      c.style.animationDuration = w.ms + 'ms';
      c.style.animationDelay = -(w.ms - left) + 'ms';
      lead.className = 'bp-tg-lead bp-tg-countdown';
    } else {
      lead.innerHTML = svg(ICONS[w.kind] || ICONS.note);
      lead.className = 'bp-tg-lead bp-tg-icon';
    }
    tick();
  }

  function render() {
    const w = want();
    if (!w) { hide(); return; }
    build();
    clearTimeout(hideTimer);
    const fresh = !shown || !slot.classList.contains('bp-tg-on');
    if (!shown || shown.key !== w.key) {
      shown = w;
      st.bars += 1;
      fill(w); // Telegram swaps the content of a bar already up without animating it
    }
    place();
    if (fresh) {
      slot.classList.remove('bp-tg-on', 'bp-tg-gone');
      void bar.offsetHeight; // start from below
      slot.classList.add('bp-tg-on');
    }
    startTick();
  }
  function hide() {
    stopTick();
    if (!slot || !shown) { shown = null; return; }
    shown = null;
    slot.classList.remove('bp-tg-on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!shown && slot) slot.classList.add('bp-tg-gone'); }, 260);
    slot.classList.remove('bp-tg-gone');
  }

  let timer = null;
  function startTick() { if (!timer) timer = setInterval(tick, 100); }
  function stopTick() { clearInterval(timer); timer = null; }
  function tick() {
    if (!shown) return;
    const now = clock();
    const left = shown.at + shown.ms - now;
    const num = lead && lead.querySelector('.bp-tg-num');
    if (num) {
      const t = fa(Math.max(1, Math.ceil(left / 1000)));
      if (num.textContent !== t) num.textContent = t;
    }
    // The bar always closes at zero, whatever the page is doing (the stall the owner saw on 2026-12-08).
    if (left <= -400) {
      if (shown.id) { st.stuck += 1; items = items.filter((i) => i.id !== shown.id); }
      else note = null;
      render();
    } else if (!shown.id && left <= 0) { note = null; render(); }
  }

  // Telegram: the chat's width less 8px each side, its foot just above the message box (the box hides it as it
  // slides). Without an open chat: the foot of the chat list's column; else the foot of the window.
  const shownRect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 80 && r.height > 0 && r.bottom > 0 && r.top < innerHeight ? r : null; };
  function listColumn() {
    const row = [...document.querySelectorAll('[aria-label="dialog-item"]')].find((x) => shownRect(x));
    for (let el = row && row.parentElement; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.clientHeight > 150) return el;
    }
    return null;
  }
  function place() {
    if (!slot || !slot.isConnected || !shown) return;
    const foot = shownRect(document.getElementById('chat_footer'));
    let left, width, bottom;
    if (foot) {
      const list = shownRect(document.querySelector('[data-sentry-component="MessagesListFC"]'));
      const span = list && list.width >= foot.width - 2 ? list : foot;
      left = span.left + 8; width = span.width - 16; bottom = innerHeight - foot.top;
      st.placedChat += 1;
    } else {
      const col = shownRect(listColumn());
      if (col) { left = col.left + 8; width = col.width - 16; bottom = Math.max(0, innerHeight - col.bottom); st.placedList += 1; }
      else { width = Math.min(460, innerWidth - 16); left = (innerWidth - width) / 2; bottom = 0; st.placedWindow += 1; }
    }
    slot.style.left = Math.round(left) + 'px';
    slot.style.width = Math.round(width) + 'px';
    slot.style.bottom = Math.round(bottom) + 'px';
  }
  BP.onDomChange(() => { if (shown) place(); });
  window.addEventListener('resize', () => { if (shown) place(); });

  // Alt+Z: take back the newest (also one whose bar was closed by a click).
  function undoLast() {
    if (!items.length) return false;
    ask('undo', { id: items[items.length - 1].id });
    return true;
  }
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyZ' || !items.length) return;
    e.preventDefault();
    e.stopPropagation();
    undoLast();
  }, true);

  BP.undo = {
    isOn: () => on,
    set: (v) => BP.storage.set('undo.on', !!v),
    pending: () => items.slice(),
    undoLast,
    bar: () => ({ shown: shown ? { kind: shown.kind, ring: shown.ring, undo: shown.undo } : null, ...st }),
    stats: () => { const o = ask('status'); return o ? Object.assign({ on: o.cfg && o.cfg.on, pending: (o.items || []).length, bar: { ...st } }, o.st) : { missing: true }; },
  };
})();
