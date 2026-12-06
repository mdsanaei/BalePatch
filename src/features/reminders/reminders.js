// Feature: a reminder on a message. «یادآوری» in the menu Bale opens on a message (right-click or ⋯) offers ready-made
// times (۲۰ دقیقه، ۱ ساعت، ۳ ساعت، امشب، فردا صبح) or any date and time, with an optional note. At that time Chrome
// shows a notification, even when Bale's tab is closed (while Chrome is running); clicking it opens the chat at that
// message. The timing and the notification are done by the extension's background worker (src/background.js).
// Saved in chrome.storage.local under 'reminders.items' = [{ id, key, chatName, date, text, note, at, fired }].
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.messageMenu || !BP.reminderTime || BP.remindersReady) return;
  BP.remindersReady = true;

  const KEY = 'reminders.items';
  const JUMP = 'reminders.pendingJump';
  const T = BP.reminderTime;
  const BELL = '<path stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path stroke="currentColor" stroke-width="1.6" d="M10 20.5a2 2 0 0 0 4 0"/>';
  let picker = null;

  async function add(r) {
    const items = await BP.storage.get(KEY, []);
    const list = Array.isArray(items) ? items : [];
    list.push(r);
    await BP.storage.set(KEY, list);
  }

  function openPicker(msgEl) {
    BP.closeMenu();
    const key = BP.chatKey();
    if (!key) { BP.toast('یادآوری فقط روی پیامِ یک گفت‌وگوی باز گذاشته می‌شود'); return; }
    const info = BP.data('message', msgEl);
    const date = info.ok && info.date ? info.date : Number(msgEl && msgEl.getAttribute('data-date')) || null;
    const text = info.ok ? [info.kind ? `[${info.kind}]` : '', info.text || ''].filter(Boolean).join(' ').trim() : '';
    const chatName = BP.chatName(key) || (info.ok && info.chat) || '';
    closePicker();

    const note = BP.el('input', { class: 'bp-sn-input', type: 'text', dir: 'auto', placeholder: 'یادداشت (اختیاری): چه کاری باید بکنم؟', maxlength: '300' });
    const now = Date.now();
    const presetBtns = T.presets(now).map((p) => BP.el('button', { class: 'bp-rem-preset', type: 'button', onclick: () => done(p.at, p.label) }, [
      BP.el('span', { class: 'bp-rem-plabel', text: p.label }),
      BP.el('span', { class: 'bp-rem-ptime', text: BP.faDateTime(p.at) }),
    ]));
    // Shamsi by default, with a switch to Gregorian (BP.datePicker, src/core/datepicker.js).
    const pick = BP.datePicker({ value: now + 60 * 60 * 1000 });
    const custom = pick.el;
    const setCustom = BP.el('button', { class: 'bp-btn', type: 'button', text: 'تنظیم', onclick: () => {
      const at = pick.value();
      if (!Number.isFinite(at) || at <= Date.now()) { BP.toast('یک زمان در آینده انتخاب کنید'); return; }
      done(at, BP.faDateTime(at));
    } });
    const card = BP.el('div', { class: 'bp-note-card bp-rem-card' }, [
      BP.el('div', { class: 'bp-note-head' }, [BP.el('span', { class: 'bp-note-title', text: 'یادآوری این پیام' }), BP.el('span', { class: 'bp-note-when', text: chatName, dir: 'auto' })]),
      text ? BP.el('div', { class: 'bp-rem-quote', text: text.length > 160 ? text.slice(0, 160) + '…' : text, dir: 'auto' }) : '',
      note,
      BP.el('div', { class: 'bp-rem-presets' }, presetBtns),
      BP.el('div', { class: 'bp-rem-row' }, [BP.el('span', { class: 'bp-note-hint bp-rem-or', text: 'یا زمان دلخواه:' }), custom, setCustom]),
      BP.el('div', { class: 'bp-rem-foot' }, [BP.el('span', { class: 'bp-note-hint', text: 'اعلان را Chrome نشان می‌دهد، حتی اگر زبانهٔ بله بسته باشد. فهرست یادآوری‌ها در پنجرهٔ افزونه است.' })]),
    ]);
    const el = BP.isolate(BP.el('div', { class: 'bp-note-backdrop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'یادآوری' }, [card]));
    el.addEventListener('mousedown', (e) => { if (e.target === el) closePicker(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closePicker(); } });
    document.body.append(el);
    picker = el;
    setTimeout(() => note.focus(), 0);

    async function done(at, label) {
      const r = T.makeReminder({ key, chatName, date, text, note: note.value.trim(), at });
      closePicker();
      try { await add(r); BP.toast(`یادآوری تنظیم شد: ${label}`); } catch (_) { BP.toast('یادآوری ذخیره نشد'); }
    }
  }
  function closePicker() { if (picker) { picker.remove(); picker = null; } }

  BP.messageMenu.add({ id: 'remind', title: 'یادآوری', icon: BELL, onPick: openPicker });

  // ---- opening a chat (and a message) when asked by the background worker ----
  // BP.jumpToMessage waits for Bale to finish loading, so a tab the worker has just opened is handled the same way.
  // The worker repeats 'bp-open' until a page answers; `id` lets a repeat that arrives while a jump runs be ignored.
  let lastJump = null;
  function go(key, date, id) {
    if (id && lastJump === id) return null;
    lastJump = id || null;
    if (BP.jumpToMessage) return BP.jumpToMessage(key, date || null);
    if (BP.recentChats) BP.recentChats.openKey(key, 'explicit');
    else BP.navigate(BP.recentChatsHistory.chatPath(BP.recentChatsHistory.keyToRef(key)));
    return null;
  }
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg && msg.type === 'bp-ping') { reply({ ok: true }); return; }
      if (msg && msg.type === 'bp-open' && msg.key) { BP.safe(go)(String(msg.key), msg.date || null, msg.id || null); reply({ ok: true }); }
    });
  }
  // Left by an older worker (0.4.7 and before): a jump for a page that was still loading.
  BP.storage.get(JUMP, null).then(async (j) => {
    if (!j || !j.key) return;
    await BP.storage.set(JUMP, null);
    if (Date.now() - (j.setAt || 0) > 2 * 60 * 1000) return;
    go(String(j.key), j.date || null);
  });

  BP.reminders = { openPicker, go };
})();
