// Feature: turn messages from any chat into tasks, and manage them in one list.
//  - «افزودن به کارها» in Bale's message menu (right-click or ⋯ on a message) opens a small form: a title (taken from the
//    message), an optional due time (which also sets a Chrome reminder) and «مهم».
//  - «کارها» at the foot of the nav rail (or Alt+T) opens the list: open and done tasks, a filter by chat and by words,
//    tick to finish, «رفتن به پیام», edit, delete, «کپی فهرست», and «+ کار تازه» for a task with no message.
//  - A message that has a task shows it on top of its bubble (an attribute drawn by CSS, nothing inserted into Bale).
// Saved in chrome.storage.local under 'tasks.items' = [{ id, key, chatName, date, sender, quote, title, due, important,
// done, at, doneAt, remId }]; a due time adds an entry to 'reminders.items' with task: id (see reminders.js).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.messageMenu || !BP.taskList || BP.tasksReady) return;
  BP.tasksReady = true;

  const KEY = 'tasks.items';
  const REM = 'reminders.items';
  const L = BP.taskList;
  const T = BP.reminderTime;
  const fa = BP.faDigits;
  const ICON = '<rect x="4" y="4" width="16" height="16" rx="4" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M8.5 12.2l2.4 2.4 4.6-5" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  const RAIL_ICON = '<rect x="4" y="4" width="16" height="16" rx="4" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/><path d="M8.5 12.2l2.4 2.4 4.6-5" stroke="var(--bi-color, currentColor)" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  const STAR_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const stats = { markerClicks: 0, markerHits: 0 };
  let items = [];
  BP.storage.get(KEY, []).then((v) => { items = Array.isArray(v) ? v : []; refresh(); });
  BP.storage.onChange(KEY, (v) => { items = Array.isArray(v) ? v : []; refresh(); });
  const save = () => BP.storage.set(KEY, items);
  const byId = (id) => items.find((t) => t.id === id);
  const openCount = () => items.filter((t) => !t.done).length;

  // ---- the reminder that goes with a due time ----
  async function dropReminder(remId) {
    if (!remId) return;
    const list = await BP.storage.get(REM, []);
    if (Array.isArray(list) && list.some((r) => r.id === remId && !r.fired)) await BP.storage.set(REM, list.filter((r) => r.id !== remId));
  }
  async function addReminder(t) {
    if (!t.due || !T || t.due <= Date.now()) return null;
    const r = { ...T.makeReminder({ key: t.key, chatName: t.chatName, date: t.date, text: t.quote, note: 'کار: ' + (t.title || t.quote), at: t.due }), task: t.id };
    const list = await BP.storage.get(REM, []);
    await BP.storage.set(REM, (Array.isArray(list) ? list : []).concat(r));
    return r.id;
  }

  // ---- the form (new task from a message, new task without one, or editing) ----
  let form = null;
  function closeForm() { if (form) { form.remove(); form = null; } }
  function openForm(opts) {
    BP.closeMenu();
    closeForm();
    const edit = opts.task || null;
    const base = edit || opts.from || {};
    const title = BP.el('input', { class: 'bp-sn-input bp-task-title', type: 'text', dir: 'auto', maxlength: '300', placeholder: 'چه کاری باید انجام شود؟', value: base.title || '' });
    let due = edit ? edit.due : null;
    let important = !!(edit && edit.important);
    const now = Date.now();
    const dueLabel = BP.el('span', { class: 'bp-task-duelabel' });
    const showDue = () => { dueLabel.textContent = due ? `مهلت: ${BP.faDateTime(due)}` : 'بدون مهلت'; chips.forEach((c) => c.classList.toggle('bp-on', c.dataset.at === String(due || ''))); };
    const chip = (label, at) => BP.el('button', { type: 'button', class: 'bp-task-chip', 'data-at': String(at || ''), text: label, onclick: () => { due = at || null; showDue(); } });
    const chips = [chip('بدون مهلت', null), ...(T ? T.presets(now).map((p) => chip(p.label, p.at)) : [])];
    // Shamsi by default, with a switch to Gregorian (BP.datePicker, src/core/datepicker.js); a change sets the due time.
    const custom = BP.datePicker({ value: due || now + 24 * 3600e3, onChange: (at) => { due = at; showDue(); } }).el;
    const imp = BP.el('label', { class: 'bp-task-imp' }, [BP.el('input', { type: 'checkbox' }), BP.el('span', { text: '★ مهم (ستاره‌دار، بالای فهرست می‌آید)' })]);
    imp.firstChild.checked = important;
    imp.firstChild.addEventListener('change', (e) => { important = e.target.checked; });
    const quote = base.quote ? BP.el('div', { class: 'bp-note-quote bp-note-quote-new', text: (base.sender ? base.sender + ': ' : '') + base.quote, dir: 'auto' }) : null;
    const ok = BP.el('button', { type: 'button', class: 'bp-btn', text: edit ? 'ذخیره' : 'افزودن به کارها', onclick: done });
    const cancel = BP.el('button', { type: 'button', class: 'bp-btn bp-btn-ghost', text: 'انصراف', onclick: closeForm });
    const card = BP.el('div', { class: 'bp-note-card bp-task-card' }, [
      BP.el('div', { class: 'bp-note-head' }, [BP.el('span', { class: 'bp-note-title', text: edit ? 'ویرایش کار' : opts.from && opts.from.date ? 'افزودن این پیام به کارها' : 'کار تازه' }), BP.el('span', { class: 'bp-note-when', text: base.chatName || '', dir: 'auto' })]),
      quote, title,
      BP.el('div', { class: 'bp-task-row' }, [dueLabel]),
      BP.el('div', { class: 'bp-task-chips' }, chips),
      BP.el('div', { class: 'bp-rem-row' }, [BP.el('span', { class: 'bp-note-hint bp-rem-or', text: 'یا زمان دلخواه:' }), custom]),
      imp,
      BP.el('div', { class: 'bp-note-foot' }, [BP.el('span', { class: 'bp-note-hint', text: 'مهلت، سر وقت یک یادآوری Chrome هم می‌دهد. Ctrl+Enter ذخیره می‌کند.' }), cancel, ok]),
    ]);
    const el = BP.isolate(BP.el('div', { class: 'bp-note-backdrop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'کار' }, [card]));
    el.addEventListener('mousedown', (e) => { if (e.target === el) closeForm(); });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); closeForm(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.target === title)) { e.preventDefault(); done(); }
    });
    document.body.append(el);
    form = el;
    showDue();
    setTimeout(() => { title.focus(); title.select(); }, 0);

    async function done() {
      const text = title.value.trim() || base.quote || '';
      if (!text) { title.focus(); return; }
      if (due && due <= Date.now() && (!edit || due !== edit.due)) { BP.toast('مهلت باید در آینده باشد'); return; }
      closeForm();
      if (edit) {
        const t = byId(edit.id);
        if (!t) return;
        const dueChanged = t.due !== due;
        Object.assign(t, { title: text, important, due });
        if (dueChanged) { await dropReminder(t.remId); t.remId = await addReminder(t); }
        await save();
        BP.toast('کار به‌روز شد');
      } else {
        const old = taskOf(base.key, base.date);
        if (old) { BP.toast('این پیام پیش‌تر به کارها افزوده شده است'); openPanel({ focus: old.id }); return; }
        const t = L.makeTask({ ...base, title: text, due, important });
        t.remId = await addReminder(t);
        items.push(t);
        await save();
        BP.toast(`به کارها افزوده شد${due ? '؛ سر وقت یادآوری می‌آید' : ''} (Alt+T فهرست کارها)`);
      }
    }
  }

  function fromMessage(msgEl) {
    const key = BP.chatKey();
    const info = BP.data('message', msgEl);
    const date = info.ok && info.date ? info.date : Number(msgEl && msgEl.getAttribute('data-date')) || null;
    const quote = info.ok ? [info.kind ? `[${info.kind}]` : '', info.text || ''].filter(Boolean).join(' ').trim()
      : ((msgEl && msgEl.querySelector('.message-block')) || msgEl || {}).textContent || '';
    const first = (quote.split('\n').find((l) => l.trim()) || '').trim();
    return {
      key, date, quote: quote.trim().slice(0, 400), chatName: BP.chatName(key) || (info.ok && info.chat) || '',
      sender: info.ok ? (info.out ? 'من' : info.sender || '') : '',
      title: first.length > 90 ? first.slice(0, 90) + '…' : first,
    };
  }
  // One task per message: picking the item again on a message that already has a task opens that task instead.
  const taskOf = (key, date) => (key && date ? items.find((t) => t.key === key && t.date === Number(date)) : null);
  BP.messageMenu.add({ id: 'task', title: 'افزودن به کارها', icon: ICON, onPick: (msgEl) => {
    const from = fromMessage(msgEl);
    const old = taskOf(from.key, from.date);
    if (old) {
      BP.closeMenu();
      BP.toast(old.done ? 'این پیام پیش‌تر در کارها بوده و انجام شده است' : 'این پیام پیش‌تر به کارها افزوده شده است');
      openPanel({ focus: old.id });
      return;
    }
    openForm({ from });
  } });

  // ---- actions on a task ----
  async function setDone(id, d) {
    const t = byId(id);
    if (!t) return;
    t.done = d;
    t.doneAt = d ? Date.now() : null;
    if (d) { await dropReminder(t.remId); t.remId = null; }
    else if (t.due && t.due > Date.now() && !t.remId) t.remId = await addReminder(t);
    await save();
  }
  async function setImportant(id, v) {
    const t = byId(id);
    if (!t) return;
    t.important = v;
    await save();
  }
  async function removeTask(id) {
    const t = byId(id);
    if (!t) return;
    await dropReminder(t.remId);
    items = items.filter((x) => x.id !== id);
    await save();
  }
  function goTo(t) {
    closePanel();
    if (!t.key) return;
    if (t.date && BP.jumpToMessage) BP.jumpToMessage(t.key, t.date);
    else if (BP.recentChats) BP.recentChats.openKey(t.key, 'explicit');
  }

  // ---- the panel ----
  let pop = null;
  const view = { tab: 'open', key: '', q: '', focus: null };
  function row(t, now) {
    const sure = { on: false };
    const tick = BP.el('button', { type: 'button', class: 'bp-task-tick' + (t.done ? ' bp-on' : ''), title: t.done ? 'برگرداندن به کارهای باز' : 'انجام شد', 'aria-label': t.done ? 'انجام نشده' : 'انجام شد', onclick: (e) => { e.stopPropagation(); setDone(t.id, !t.done); } });
    tick.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const overdue = L.isOverdue(t, now);
    const meta = [
      t.chatName || (t.key ? 'گفت‌وگو' : 'بدون گفت‌وگو'),
      t.sender && t.sender !== t.chatName ? `از ${t.sender}` : '',
      t.done && t.doneAt ? `انجام شد ${BP.relTime(t.doneAt)}` : t.due ? (overdue ? `مهلت گذشت: ${BP.faDateTime(t.due)}` : `مهلت: ${BP.faDateTime(t.due)}`) : '',
    ].filter(Boolean).join(' · ');
    const del = BP.el('button', { type: 'button', class: 'bp-link bp-task-act', text: 'حذف' });
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!sure.on) { sure.on = true; del.textContent = 'حذف شود؟'; del.classList.add('bp-note-sure'); setTimeout(() => { if (del.isConnected) { sure.on = false; del.textContent = 'حذف'; del.classList.remove('bp-note-sure'); } }, 3000); return; }
      removeTask(t.id);
    });
    // The star marks an important task; it is on every row and a click turns it on or off.
    const star = BP.el('button', { type: 'button', class: 'bp-task-star' + (t.important ? ' bp-on' : ''), title: t.important ? 'مهم است؛ کلیک: برداشتن ستاره' : 'مهم کردن', 'aria-label': t.important ? 'برداشتن ستاره' : 'مهم کردن', 'aria-pressed': t.important ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); setImportant(t.id, !t.important); } });
    star.innerHTML = STAR_SVG;
    const el = BP.el('div', { class: 'bp-task' + (t.done ? ' bp-task-done' : '') + (overdue ? ' bp-task-late' : '') + (t.id === view.focus ? ' bp-note-focus' : '') + (t.key ? ' bp-task-link' : ''), 'data-id': t.id, title: t.key ? (t.date ? 'کلیک: رفتن به پیام' : 'کلیک: باز کردن گفت‌وگو') : '' }, [
      tick,
      BP.el('div', { class: 'bp-task-body' }, [
        BP.el('div', { class: 'bp-task-name', dir: 'auto' }, [BP.el('span', { text: t.title || t.quote || 'کار' })]),
        BP.el('div', { class: 'bp-task-meta', text: meta, dir: 'auto' }),
        t.quote && t.quote !== t.title ? BP.el('div', { class: 'bp-task-quote', text: t.quote, dir: 'auto' }) : null,
        BP.el('div', { class: 'bp-task-acts' }, [
          t.key ? BP.el('button', { type: 'button', class: 'bp-link bp-task-act bp-note-go', text: t.date ? 'رفتن به پیام' : 'باز کردن گفت‌وگو', onclick: (e) => { e.stopPropagation(); goTo(t); } }) : null,
          BP.el('button', { type: 'button', class: 'bp-link bp-task-act', text: 'ویرایش', onclick: (e) => { e.stopPropagation(); closePanel(); openForm({ task: t }); } }),
          del,
        ]),
      ]),
      star,
    ]);
    // A click anywhere on the task (not on its buttons, links or fields) goes to its message.
    if (t.key) el.addEventListener('click', (e) => { if (e.target.closest('button, a, input, select, textarea')) return; goTo(t); });
    return el;
  }
  function drawPanel() {
    if (!pop) return;
    const now = Date.now();
    const scoped = L.filterTasks(items, { key: view.key, q: view.q });
    const { open, done } = L.sortTasks(scoped);
    const shown = view.tab === 'open' ? open : done;
    const tabBtn = (id, label) => BP.el('button', { type: 'button', class: 'bp-task-tab' + (view.tab === id ? ' bp-on' : ''), text: label, onclick: () => { view.tab = id; drawPanel(); } });
    const chats = L.chatsOf(items);
    const sel = BP.el('select', { class: 'bp-task-select', title: 'فقط کارهای یک گفت‌وگو' }, [
      BP.el('option', { value: '', text: 'همهٔ گفت‌وگوها' }),
      ...chats.map((c) => BP.el('option', { value: c.key, text: `${c.name || 'گفت‌وگو'} (${fa(c.open)})` })),
    ]);
    sel.value = view.key;
    sel.addEventListener('change', () => { view.key = sel.value; drawPanel(); });
    const search = BP.el('input', { class: 'bp-fav-search bp-task-search', type: 'text', dir: 'auto', placeholder: 'جستجو در کارها', value: view.q });
    search.addEventListener('input', () => { view.q = search.value; const pos = search.selectionStart; drawPanel(); const s = pop && pop.querySelector('.bp-task-search'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } });
    const head = BP.el('div', { class: 'bp-fav-head' }, [
      BP.el('div', { class: 'bp-fav-title', text: 'کارها' }),
      BP.el('span', { class: 'bp-fav-keys', text: 'Alt+T', dir: 'ltr' }),
      BP.el('button', { type: 'button', class: 'bp-fav-x', text: '×', title: 'بستن (Esc)', 'aria-label': 'بستن', onclick: closePanel }),
    ]);
    const bar = BP.el('div', { class: 'bp-task-bar' }, [tabBtn('open', `باز (${fa(open.length)})`), tabBtn('done', `انجام‌شده (${fa(done.length)})`), BP.el('span', { class: 'bp-note-sp' }), chats.length > 1 ? sel : null]);
    const none = items.length
      ? (view.tab === 'open' ? 'کار بازی نمانده است.' : 'هنوز کاری انجام نشده است.')
      : 'هنوز کاری ندارید. روی یک پیام کلیک راست کنید و «افزودن به کارها» را بزنید، یا پایین همین پنجره «+ کار تازه» را بزنید.';
    const list = BP.el('div', { class: 'bp-fav-list bp-task-list' }, shown.length ? shown.map((t) => row(t, now)) : [BP.el('div', { class: 'bp-note-none', text: none })]);
    const foot = BP.el('div', { class: 'bp-task-foot' }, [
      BP.el('button', { type: 'button', class: 'bp-link', text: '+ کار تازه', onclick: () => { const key = BP.chatKey(); closePanel(); openForm({ from: { key, chatName: key ? BP.chatName(key) : '' } }); } }),
      BP.el('span', { class: 'bp-note-sp' }),
      items.length ? BP.el('button', { type: 'button', class: 'bp-link', text: 'کپی فهرست', title: 'کارهای همین نما به شکل متن کپی می‌شوند', onclick: async () => { const ok = await BP.copyText(L.exportText(scoped, (ms) => BP.faDateTime(ms))); BP.toast(ok === false ? 'کپی نشد' : 'فهرست کارها کپی شد'); } }) : null,
      view.tab === 'done' && done.length ? BP.el('button', { type: 'button', class: 'bp-link bp-note-del', text: 'پاک کردن انجام‌شده‌ها', onclick: async () => { if (!confirm(`${fa(done.length)} کار انجام‌شده پاک شود؟`)) return; const ids = new Set(done.map((t) => t.id)); items = items.filter((t) => !ids.has(t.id)); await save(); } }) : null,
    ]);
    pop.replaceChildren(head, bar, items.length > 4 ? BP.el('div', { class: 'bp-fav-pad' }, [search]) : '', list, foot);
    place();
    if (view.focus) { const f = pop.querySelector('.bp-note-focus'); if (f) f.scrollIntoView({ block: 'nearest' }); }
  }
  function place() {
    if (!pop) return;
    const btn = BP.railElement('tasks');
    const rail = document.querySelector('[data-sentry-component="NavigationFC"]');
    const anchor = rail || btn;
    if (!anchor) { Object.assign(pop.style, { left: '50%', top: '8vh', transform: 'translateX(-50%)' }); return; }
    const r = anchor.getBoundingClientRect();
    const b = btn ? btn.getBoundingClientRect() : r;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = r.left + r.width / 2 > innerWidth / 2 ? r.left - w - 8 : r.right + 8;
    const top = Math.max(8, Math.min(innerHeight - h - 8, b.bottom - h));
    Object.assign(pop.style, { left: Math.max(8, Math.min(innerWidth - w - 8, left)) + 'px', top: top + 'px', transform: '' });
  }
  function onKey(e) { if (e.key === 'Escape' && pop) { e.preventDefault(); e.stopPropagation(); closePanel(); } }
  function onDown(e) {
    const btn = BP.railElement('tasks');
    if (pop && !pop.contains(e.target) && !(btn && btn.contains(e.target))) closePanel();
  }
  function openPanel(opts) {
    if (pop && !(opts && opts.focus)) { closePanel(); return; }
    if (BP.favorites) BP.favorites.closePanel();
    view.focus = (opts && opts.focus) || null;
    if (view.focus) { const t = byId(view.focus); if (t) view.tab = t.done ? 'done' : 'open'; }
    if (!pop) {
      pop = BP.isolate(BP.el('div', { class: 'bp-fav-pop bp-task-pop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'کارها' }));
      document.body.append(pop);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('mousedown', onDown, true);
    }
    drawPanel();
  }
  function closePanel() {
    if (!pop) return;
    pop.remove();
    pop = null;
    view.focus = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('mousedown', onDown, true);
  }
  window.addEventListener('resize', place);

  // ---- tasks shown on their messages ----
  function markMessages() {
    const key = BP.chatKey();
    const byDate = new Map();
    for (const t of items) if (t.key === key && t.date) byDate.set(String(t.date), (byDate.get(String(t.date)) || []).concat(t));
    const old = document.querySelectorAll('[data-bp-task]');
    if (!byDate.size && !old.length) return;
    old.forEach((n) => {
      const it = n.closest('.message-item[data-date]');
      if (!it || !byDate.has(it.getAttribute('data-date'))) { n.removeAttribute('data-bp-task'); n.removeAttribute('data-bp-task-done'); }
    });
    if (!byDate.size) return;
    document.querySelectorAll('.message-item[data-date]').forEach((it) => {
      const list = byDate.get(it.getAttribute('data-date'));
      if (!list) return;
      const host = it.querySelector('.message-block') || it;
      const openOnes = list.filter((t) => !t.done);
      const t = openOnes[0] || list[0];
      const text = (openOnes.length ? 'کار: ' : 'انجام شد: ') + (t.title || t.quote || '').split('\n')[0].slice(0, 120) + (list.length > 1 ? ` (+${fa(list.length - 1)})` : '');
      if (host.getAttribute('data-bp-task') !== text) host.setAttribute('data-bp-task', text);
      const d = openOnes.length ? null : '1';
      if (host.getAttribute('data-bp-task-done') !== d) { if (d) host.setAttribute('data-bp-task-done', d); else host.removeAttribute('data-bp-task-done'); }
    });
  }
  // A click on the drawn task line (under the bubble's text; BP.markerHit in menu.js finds it) opens the list at that task.
  window.addEventListener('click', (e) => {
    const host = e.target && e.target.closest && e.target.closest('[data-bp-task]');
    if (!host) return;
    stats.markerClicks += 1;
    if (BP.markerHit(host, e.clientY) !== 'task') return;
    stats.markerHits += 1;
    const it = host.closest('.message-item[data-date]');
    const date = it && it.getAttribute('data-date');
    const t = items.find((x) => x.key === BP.chatKey() && String(x.date) === date && !x.done) || items.find((x) => x.key === BP.chatKey() && String(x.date) === date);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    openPanel({ focus: t.id });
  }, true);

  function refresh() {
    markMessages();
    // Redraw unless the person is typing in the panel (search box): a focused button, e.g. the tick just clicked, must
    // not stop the redraw, or the task looks unchanged (owner's report on 0.4.4: the tick «did not close» the task).
    const a = document.activeElement;
    if (pop && !(a && pop.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) drawPanel();
  }
  BP.onDomChange(markMessages);
  BP.onUrlChange(() => setTimeout(markMessages, 300));

  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyT')) { e.preventDefault(); e.stopPropagation(); openPanel(); }
  }, true);

  BP.railButton({ id: 'tasks', order: 94, group: 'chats', bottom: true, title: 'کارها', label: 'کارها', icon: RAIL_ICON, keys: 'Alt+T', isOn: () => !!pop,
    tip: () => `فهرست کارهایی که از پیام‌ها ساخته‌اید${openCount() ? `، ${fa(openCount())} کار باز` : ''}. کار تازه: کلیک راست روی پیام ← «افزودن به کارها».`,
    onClick: () => openPanel() });

  BP.tasks = { items: () => items.slice(), count: () => items.length, openCount, openPanel, closePanel, openForm, stats: () => ({ ...stats }) };
})();
