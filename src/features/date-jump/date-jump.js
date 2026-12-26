// Feature: a calendar that jumps the open chat to a date (owner, 2026-12-01: «یک ابزاری می‌خواهم که تقویم رو باز کنه (در
// سه تنظیم شمسی، میلادی و قمری) و بعد هر تاریخی رو انتخاب کردم، به همون تاریخ در پیام‌ها بپره. ضمنا روی تقویم هم
// روزهایی که پیام هست با رنگ متفاوتی باشه»).
// Opened by Alt+G, «رفتن به تاریخ…» in the chat header's ⋮ menu and the command window. The month grid comes from
// month.js in the calendar chosen here ('dateJump.cal': jalali | gregorian | hijri; Hijri from Intl with the same
// 'ui.hijriOffset' as the full date label). A picked day dispatches Bale's own History/GoToDate with that day's local
// midnight (chat-main.js 'goto'; the same action Bale sends when its floating date label is clicked), which loads the
// history around it from Bale's server and shows the first message at or after that moment.
// Days with messages: Bale has no call that lists them, so the calendar marks the days it knows — every day in the
// history Bale has loaded for this chat (chat-main.js 'days') and every day whose messages have been drawn on this page
// since (data-date of .message-item), kept per chat in chrome.storage.local 'dateJump.days' ({uid: {at, days[]}}, ≤150
// chats). When Bale's loaded history reaches the chat's first message, days before it are known to be empty.
// 0.4.49 (owner, 2026-12-01: «فقط برای ۲ ماه پیام رو نشون میداد»): the month on show is also read from Bale's server
// through Bale's own client (chat-main.js 'monthdays': messaging.loadHistory forward from the grid's first day, ≤40
// calls) once the calendar rests on it for 250 ms; a month read in full is kept in the chat's entry as
// scanned[from] = {to, at} and not read again (the current month again after two minutes); a failed read waits a minute.
// Counters: BP.dateJump.stats() → features-diag dj*.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.dateJump || !BP.monthGrid) return;
  const M = BP.monthGrid;
  const KEY = 'dateJump.days';
  const MAX_CHATS = 150;
  const st = { opens: 0, jumps: 0, landed: 0, later: 0, unknown: 0, failed: 0, lastReason: '', learned: 0, saves: 0, fromHistory: 0, fromPage: 0, fromServer: 0, calSwitch: 0, scans: 0, scanDone: 0, scanCalls: 0, scanErrors: 0, scanFailed: 0, lastScan: '' };
  const fa = (n) => (BP.faDigits ? BP.faDigits(String(n)) : String(n));
  const LABELS = { jalali: 'شمسی', gregorian: 'میلادی', hijri: 'قمری' };
  const WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  const WEEK_EN = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];
  // Gregorian dates are written in Latin letters and digits wherever they appear (owner, 2026-12-03), Shamsi and Hijri
  // ones in Persian digits.
  const num = (c, n) => (c === 'gregorian' ? String(n) : fa(n));
  const iso = (t) => '⁨' + t + '⁩';

  let cal = 'jalali';
  let offset = 0;
  let store = {};          // uid → {at, days: [...]}
  let loaded = false;
  let saveTimer = 0;
  let win = null;
  let view = 0;            // start of the shown month (local noon)
  let focusMs = 0;         // the day with the keyboard focus
  let firstKnown = '';     // first day of the chat, when Bale's history reaches it
  let prevFocus = null;

  const uidOf = (key) => String(key || '').split('#')[0];
  const curUid = () => uidOf(BP.chatKey && BP.chatKey());

  async function load() {
    if (loaded) return;
    try {
      const [s, c, o, ui] = await Promise.all([BP.storage.get(KEY, {}), BP.storage.get('dateJump.cal', ''), BP.storage.get('ui.hijriOffset', 0), BP.storage.get('ui.calendar', 'jalali')]);
      store = s && typeof s === 'object' ? s : {};
      cal = M.CALS.includes(c) ? c : (ui === 'gregorian' ? 'gregorian' : 'jalali');
      offset = Math.max(-2, Math.min(2, Math.round(Number(o) || 0)));
      if (cal === 'hijri' && !M.hijriWorks()) cal = 'jalali';
    } catch (_) { /* the defaults */ }
    loaded = true;
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const ids = Object.keys(store);
      if (ids.length > MAX_CHATS) ids.sort((a, b) => (store[a].at || 0) - (store[b].at || 0)).slice(0, ids.length - MAX_CHATS).forEach((k) => delete store[k]);
      BP.storage.set(KEY, store).then(() => { st.saves += 1; }, () => {});
    }, 1500);
  }
  function learn(uid, keys, source) {
    if (!uid || !keys || !keys.length || !loaded) return 0;
    const e = store[uid] || (store[uid] = { at: 0, days: [] });
    const set = new Set(e.days);
    let n = 0;
    for (const k of keys) if (k && !set.has(k)) { set.add(k); n++; }
    if (!n) return 0;
    e.days = [...set].sort();
    e.at = Date.now();
    st.learned += n;
    if (source === 'history') st.fromHistory += n; else if (source === 'server') st.fromServer += n; else st.fromPage += n;
    save();
    if (win) draw();
    return n;
  }
  // Days drawn on the page right now.
  function pageDays() {
    const set = new Set();
    document.querySelectorAll('.message-item[data-date]').forEach((m) => {
      if (m.closest('.bp-ui') || !m.getClientRects().length) return;
      const t = Number(m.getAttribute('data-date'));
      if (t > 1e11) set.add(M.dayKey(t));
    });
    return [...set];
  }
  function fromHistory() {
    const r = BP.chatOps ? BP.chatOps('days') : null;
    if (!r || !r.ok) return null;
    if (r.start && r.first) firstKnown = r.first;
    learn(r.uid, r.days, 'history');
    return r;
  }
  const known = () => new Set(((store[curUid()] || {}).days) || []);

  // ---------- reading the month on show from Bale's server ----------
  const midnight = (ms) => new Date(new Date(ms).setHours(0, 0, 0, 0)).getTime();
  let scanning = null;     // {uid, from, req}
  let reqSeq = 0;
  let scanTimer = 0;
  const failedAt = new Map(); // uid|from → time of a read that did not finish
  function spanOf(g) {
    if (!g || !g.days.length) return null;
    return { from: midnight(g.days[0].ms), to: midnight(M.addDays(g.days[g.days.length - 1].ms, 1)) };
  }
  function scanned(uid, from, to) {
    const s = store[uid] && store[uid].scanned && store[uid].scanned[from];
    if (!s || s.to !== to) return false;
    return s.to <= s.at || Date.now() - s.at < 120000;
  }
  function scheduleScan(g) {
    clearTimeout(scanTimer);
    const uid = curUid();
    const sp = spanOf(g);
    if (!uid || !sp || sp.from > Date.now() || !loaded) return;
    if (scanned(uid, sp.from, sp.to)) return;
    if (scanning && scanning.uid === uid && scanning.from === sp.from) return;
    if (firstKnown && sp.to <= M.keyToMs(firstKnown)) return;
    const f = failedAt.get(uid + '|' + sp.from);
    if (f && Date.now() - f < 60000) return;
    scanTimer = setTimeout(() => {
      if (!win || curUid() !== uid) return;
      const req = 'm' + (++reqSeq);
      const r = BP.chatOps ? BP.chatOps('monthdays', { from: sp.from, to: sp.to, req }) : { ok: false, reason: 'no-chatops' };
      if (!r.ok) { st.scanFailed += 1; st.lastScan = r.reason; failedAt.set(uid + '|' + sp.from, Date.now()); return; }
      scanning = { uid, from: sp.from, req };
      st.scans += 1;
      draw();
    }, 250);
  }
  document.addEventListener('balepatch:chatops-days', (e) => {
    let d;
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (scanning && scanning.req === d.req) scanning = null;
    if (d.stale || !loaded) return;
    const uid = String(d.uid);
    st.scanCalls += d.calls || 0;
    if (d.error) { st.scanErrors += 1; st.lastScan = d.error; }
    const ent = store[uid] || (store[uid] = { at: 0, days: [] });
    if (d.complete) {
      const sc = ent.scanned || (ent.scanned = {});
      sc[d.from] = { to: d.to, at: Date.now() };
      const keys = Object.keys(sc);
      if (keys.length > 60) keys.sort((a, b) => sc[a].at - sc[b].at).slice(0, keys.length - 60).forEach((k) => delete sc[k]);
      st.scanDone += 1;
      st.lastScan = 'ok';
    } else failedAt.set(uid + '|' + d.from, Date.now());
    if (!learn(uid, d.days, 'server')) { ent.at = Date.now(); save(); if (win) draw(); }
  });

  // ---------- the window ----------
  const svg = (d, size) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 18); s.setAttribute('height', size || 18);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p);
    return s;
  };
  const ICON = 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 12h2M14 12h2M8 16h2M14 16h2';
  const today = () => M.noon(Date.now());

  function place() {
    if (!win) return;
    const bar = document.querySelector('[aria-label="ChatAppBar"]');
    const r = bar && bar.getBoundingClientRect();
    const w = win.offsetWidth || 360;
    const cx = r && r.width ? r.left + r.width / 2 : innerWidth / 2;
    win.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, cx - w / 2))) + 'px';
    win.style.top = Math.round(r && r.height ? Math.min(r.bottom + 8, innerHeight - win.offsetHeight - 8) : 80) + 'px';
  }

  function dayLabel(ms) {
    const p = M.parts(cal, ms, offset);
    const g = new Date(ms);
    if (cal === 'gregorian') return iso(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][g.getDay()] + ' ' + p.d + ' ' + M.monthName(cal, p.m) + ' ' + p.y);
    const wd = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'][g.getDay()];
    return wd + ' ' + fa(p.d) + ' ' + M.monthName(cal, p.m) + ' ' + fa(p.y);
  }

  function draw() {
    if (!win) return;
    const g = M.month(cal, view, offset);
    const set = known();
    const t = today();
    const firstMs = firstKnown ? M.keyToMs(firstKnown) : 0;
    const title = win.querySelector('.bp-dj-title');
    title.textContent = g.title + ' ' + num(cal, g.y);
    title.setAttribute('dir', cal === 'gregorian' ? 'ltr' : 'rtl');
    win.querySelectorAll('.bp-dj-week span').forEach((s, i) => { s.textContent = (cal === 'gregorian' ? WEEK_EN : WEEK)[i]; });
    win.querySelectorAll('.bp-dj-seg button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.cal === cal)); });
    const grid = win.querySelector('.bp-dj-grid');
    grid.replaceChildren();
    for (let i = 0; i < g.pad; i++) grid.append(BP.el('span', { class: 'bp-dj-pad', 'aria-hidden': 'true' }));
    let has = 0;
    const second = cal === 'jalali' ? 'gregorian' : 'jalali';
    for (const d of g.days) {
      const on = set.has(d.key);
      if (on) has++;
      const future = d.ms > t;
      const before = firstMs && d.ms < firstMs;
      const o = d.otherFirst
        ? (second === 'gregorian' ? d.other + ' ' + M.monthName(second, M.parts(second, d.ms, offset).m, true) : fa(d.other) + ' ' + M.monthName(second, M.parts(second, d.ms, offset).m))
        : num(second, d.other);
      const b = BP.el('button', {
        type: 'button', class: 'bp-dj-day' + (on ? ' bp-has' : '') + (d.ms === t ? ' bp-today' : '') + (before ? ' bp-before' : '') + (d.otherFirst ? ' bp-ofirst' : ''),
        'data-ms': String(d.ms), tabindex: d.ms === focusMs ? '0' : '-1', disabled: future || undefined,
        'aria-label': dayLabel(d.ms) + (on ? '، پیام دارد' : ''), title: dayLabel(d.ms) + (on ? ' · پیام دارد' : before ? ' · پیش از آغاز گفت‌وگو' : ''),
      }, [BP.el('span', { class: 'bp-dj-n', text: num(cal, d.d) }), BP.el('span', { class: 'bp-dj-o', text: o })]);
      b.addEventListener('click', () => go(d.ms));
      grid.append(b);
    }
    const info = win.querySelector('.bp-dj-info');
    const total = set.size;
    const sp = spanOf(g);
    const uid = curUid();
    const busy = !!(scanning && sp && scanning.uid === uid && scanning.from === sp.from);
    const read = !!(sp && scanned(uid, sp.from, sp.to));
    win.classList.toggle('bp-dj-busy', busy);
    info.textContent = busy
      ? (has ? fa(has) + ' روز با پیام تا اینجا · ' : '') + 'در حال خواندن روزهای این ماه از بله…'
      : total
        ? (has ? fa(has) + ' روز با پیام در این ماه' : read ? 'در این ماه پیامی نیست' : 'در این ماه روز پیام‌داری دیده نشده') + ' · ' + fa(total) + ' روز در کل'
        : 'هنوز روزی از این گفت‌وگو شناخته نشده';
    scheduleScan(g);
    const f = grid.querySelector(`[data-ms="${focusMs}"]`);
    if (f && win.contains(document.activeElement) && document.activeElement !== f && document.activeElement.classList.contains('bp-dj-day')) f.focus();
    place();
  }

  function setView(ms, focus) {
    view = M.monthStart(cal, ms, offset);
    focusMs = Math.min(M.noon(focus || ms), today());
    draw();
    const f = win && win.querySelector(`[data-ms="${focusMs}"]`);
    if (f && !f.disabled) f.focus();
  }
  // Same day number in another month (clamped to that month's length), for PageUp/PageDown.
  function moveMonths(n) {
    const g0 = M.month(cal, focusMs, offset);
    const idx = g0.days.findIndex((d) => d.ms === focusMs);
    const g = M.month(cal, M.shift(cal, focusMs, n, offset), offset);
    const d = g.days[Math.min(Math.max(0, idx), g.days.length - 1)];
    setView(d.ms, d.ms);
  }
  function moveDays(n) {
    const t = M.addDays(focusMs, n);
    if (t > today()) return;
    if (M.monthStart(cal, t, offset) !== view) setView(t, t);
    else { focusMs = t; draw(); const f = win.querySelector(`[data-ms="${t}"]`); if (f) f.focus(); }
  }

  async function open() {
    if (!curUid()) { BP.toast('اول یک گفت‌وگو را باز کنید'); return; }
    await load();
    if (win) { close(); return; }
    firstKnown = '';
    learn(curUid(), pageDays(), 'page');
    fromHistory();
    st.opens += 1;
    prevFocus = document.activeElement;
    const seg = BP.el('div', { class: 'bp-dj-seg', role: 'group', 'aria-label': 'تقویم' }, M.CALS.map((c) => BP.el('button', {
      type: 'button', 'data-cal': c, text: LABELS[c], disabled: c === 'hijri' && !M.hijriWorks() ? true : undefined,
      onclick: () => { if (cal === c) return; cal = c; st.calSwitch += 1; BP.storage.set('dateJump.cal', c).catch(() => {}); setView(focusMs, focusMs); },
    })));
    win = BP.el('div', { class: 'bp-ui bp-dj', role: 'dialog', 'aria-label': 'رفتن به تاریخ', dir: 'rtl' }, [
      BP.el('div', { class: 'bp-dj-head' }, [
        BP.el('span', { class: 'bp-dj-icon' }, svg(ICON, 18)),
        BP.el('b', { text: 'رفتن به تاریخ' }),
        seg,
        BP.el('button', { type: 'button', class: 'bp-dj-x', 'aria-label': 'بستن', text: '×', onclick: () => close() }),
      ]),
      BP.el('div', { class: 'bp-dj-nav' }, [
        BP.el('button', { type: 'button', class: 'bp-dj-arrow', title: 'سال قبل (Shift+PageUp)', 'aria-label': 'سال قبل', onclick: () => moveMonths(-12) }, svg('M6 6l6 6-6 6M12 6l6 6-6 6', 16)),
        BP.el('button', { type: 'button', class: 'bp-dj-month', title: 'PageUp', text: 'ماه قبل', onclick: () => moveMonths(-1) }),
        BP.el('span', { class: 'bp-dj-title', 'aria-live': 'polite' }),
        BP.el('button', { type: 'button', class: 'bp-dj-month', title: 'PageDown', text: 'ماه بعد', onclick: () => moveMonths(1) }),
        BP.el('button', { type: 'button', class: 'bp-dj-arrow', title: 'سال بعد (Shift+PageDown)', 'aria-label': 'سال بعد', onclick: () => moveMonths(12) }, svg('M18 6l-6 6 6 6M12 6l-6 6 6 6', 16)),
      ]),
      BP.el('div', { class: 'bp-dj-week', 'aria-hidden': 'true' }, WEEK.map((w) => BP.el('span', { text: w }))),
      BP.el('div', { class: 'bp-dj-grid', role: 'grid' }),
      BP.el('div', { class: 'bp-dj-foot' }, [
        BP.el('span', { class: 'bp-dj-legend' }, [BP.el('i', { class: 'bp-dj-dot' }), BP.el('span', { class: 'bp-dj-info' })]),
        BP.el('button', { type: 'button', class: 'bp-dj-today', text: 'امروز', title: 'T', onclick: () => setView(Date.now(), Date.now()) }),
      ]),
      BP.el('div', { class: 'bp-dj-keys', text: '←↑→↓ روز · PageUp/PageDown ماه · Enter رفتن · Esc بستن' }),
    ]);
    BP.isolate && BP.isolate(win);
    document.body.append(win);
    // Start on the oldest day drawn on the page (where the reader is), else today.
    const drawn = pageDays().sort();
    const startMs = drawn.length ? M.keyToMs(drawn[0]) : Date.now();
    setView(startMs, startMs);
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
  function outside(e) { if (win && !win.contains(e.target)) close(); }
  function close(keepFocus) {
    if (!win) return;
    win.remove();
    win = null;
    document.removeEventListener('pointerdown', outside, true);
    if (!keepFocus && prevFocus && prevFocus.isConnected && prevFocus.focus) prevFocus.focus();
  }

  function go(ms) {
    const day = M.noon(ms);
    const midnight = new Date(new Date(day).setHours(0, 0, 0, 0)).getTime();
    const r = BP.chatOps ? BP.chatOps('goto', { date: midnight }) : { ok: false, reason: 'no-chatops' };
    if (!r.ok) {
      st.failed += 1; st.lastReason = r.reason;
      BP.toast(r.reason === 'no-chat' || r.reason === 'not-current' ? 'گفت‌وگویی باز نیست' : 'بله این دستور را نپذیرفت (' + r.reason + ')');
      return;
    }
    st.jumps += 1;
    const uid = r.uid;
    const want = M.dayKey(day);
    const label = dayLabel(day);
    close(true);
    BP.toast('رفتن به ' + label);
    // Once Bale has drawn the place: learn its days, and say so when the day itself had no message.
    const t0 = Date.now();
    const check = () => {
      if (curUid() !== uid) return;
      const days = pageDays();
      fromHistory();
      learn(uid, days, 'page');
      if (days.includes(want)) { st.landed += 1; return; }
      if (Date.now() - t0 < 6000) { setTimeout(check, 400); return; } // the message is looked up first (chat-main.js goto)
      if (days.some((k) => k > want)) { st.later += 1; BP.toast('در ' + label + ' پیامی نبود؛ نخستین پیام پس از آن نشان داده شد'); } else st.unknown += 1;
    };
    setTimeout(check, 600);
  }

  // Keys inside the window. Right-to-left: ← is the next day, → the previous one.
  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyG')) {
      e.preventDefault(); e.stopPropagation();
      if (win) close(); else open();
      return;
    }
    if (!win || !win.contains(document.activeElement) && document.activeElement !== document.body) {
      if (win && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      return;
    }
    const k = e.key;
    const kill = () => { e.preventDefault(); e.stopPropagation(); };
    const onDay = document.activeElement && document.activeElement.classList.contains('bp-dj-day');
    if (k === 'Escape') { kill(); close(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'ArrowLeft') { kill(); moveDays(1); return; }
    if (k === 'ArrowRight') { kill(); moveDays(-1); return; }
    if (k === 'ArrowDown') { kill(); moveDays(7); return; }
    if (k === 'ArrowUp') { kill(); moveDays(-7); return; }
    if (k === 'PageUp') { kill(); moveMonths(e.shiftKey ? -12 : -1); return; }
    if (k === 'PageDown') { kill(); moveMonths(e.shiftKey ? 12 : 1); return; }
    if (k === 'Home') { kill(); const g = M.month(cal, focusMs, offset); setView(g.days[0].ms, g.days[0].ms); return; }
    if (k === 'End') { kill(); const g = M.month(cal, focusMs, offset); const l = g.days[g.days.length - 1].ms; setView(l, l); return; }
    if (e.code === 'KeyT') { kill(); setView(Date.now(), Date.now()); return; }
    if ((k === 'Enter' || k === ' ') && (onDay || document.activeElement === document.body)) { kill(); go(focusMs); }
  }, true);

  // Learn the days drawn while a chat is open, and those of Bale's loaded history when the chat changes.
  let lastUid = '';
  BP.onDomChange(() => {
    const uid = curUid();
    if (!uid || !loaded) return;
    if (uid !== lastUid) { lastUid = uid; fromHistory(); }
    learn(uid, pageDays(), 'page');
  });
  BP.onUrlChange(() => { if (win) close(true); });
  addEventListener('resize', () => place());
  load();

  if (BP.chatMenu) BP.chatMenu.add({
    id: 'date-jump', icon: '<path stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" d="' + ICON + '"/>', title: 'رفتن به تاریخ… (Alt+G)',
    onPick() { BP.chatMenu.close(); setTimeout(open, 0); },
  });

  BP.dateJump = {
    open, close: () => close(), isOpen: () => !!win, go,
    knownDays: () => [...known()],
    stats: () => Object.assign({ open: !!win, cal, chats: Object.keys(store).length, days: known().size, first: firstKnown, scanning: !!scanning, monthsRead: Object.keys((store[curUid()] || {}).scanned || {}).length }, st),
  };
})();
