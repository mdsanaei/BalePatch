// Feature: private notes for each chat and on single messages, seen only in this browser (never sent, never shown to
// the other side).
//  - The note icon beside the chat's title (or Alt+N) opens the chat's notes: every note, newest first, each with its
//    time, «ویرایش» and «حذف», and a box at the bottom for a new one. A chat may have any number of notes.
//  - «یادداشت روی پیام» in Bale's message menu (right-click on a message) adds a note tied to that message. The message
//    then shows the note under its text, in yellow; clicking it opens the notes, and in the notes «رفتن به پیام» goes
//    back to the message.
//  - A chat with notes shows the newest one in a thin strip under the header; a click on the strip opens them.
// Saved in chrome.storage.local under 'notes.items' = { [chatKey]: { name, updatedAt, list: [{ id, text, at, date?,
// quote? }] } }; `date` is the message's data-date for a note on a message. The 0.4.0 shape { text, name, updatedAt }
// is read as a list of one note.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.headerButton || BP.notesReady) return;
  BP.notesReady = true;

  const KEY = 'notes.items';
  const MENU_ICON = '<path stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="none" d="M5 4h10l4 4v12H5z"/><path stroke="currentColor" stroke-width="1.6" fill="none" d="M15 4v4h4M8.5 12.5h7M8.5 16h5"/>';
  const fa = BP.faDigits;
  let notes = {};
  let strip = null;
  let win = null; // { key, el, list, ta, newFor }

  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function normalize(v) {
    if (!v || typeof v !== 'object') return null;
    if (Array.isArray(v.list)) return v.list.length ? v : null;
    if (typeof v.text === 'string' && v.text.trim()) return { name: v.name || '', updatedAt: v.updatedAt || 0, list: [{ id: 'n' + (v.updatedAt || 0).toString(36), text: v.text, at: v.updatedAt || 0 }] };
    return null;
  }
  function load(v) {
    const out = {};
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { const n = normalize(x); if (n) out[k] = n; }
    return out;
  }
  const listOf = (key) => (key && notes[key] ? notes[key].list : []);
  BP.storage.get(KEY, {}).then((v) => { notes = load(v); refreshAll(); });
  BP.storage.onChange(KEY, (v) => { notes = load(v); refreshAll(); if (win) drawList(); });

  function store(key, list) {
    const next = { ...notes };
    if (list.length) next[key] = { name: BP.chatName(key) || (notes[key] && notes[key].name) || '', updatedAt: Date.now(), list };
    else delete next[key];
    notes = next;
    BP.storage.set(KEY, next);
    refreshAll();
  }
  function addNote(key, text, msg) {
    const t = String(text || '').replace(/\s+$/, '');
    if (!t.trim()) return false;
    const n = { id: newId(), text: t, at: Date.now() };
    if (msg && msg.date) { n.date = msg.date; if (msg.quote) n.quote = msg.quote; }
    store(key, [...listOf(key), n]);
    return true;
  }
  function editNote(key, id, text) {
    const t = String(text || '').replace(/\s+$/, '');
    if (!t.trim()) { removeNote(key, id); return; }
    store(key, listOf(key).map((n) => (n.id === id ? { ...n, text: t, edited: Date.now() } : n)));
  }
  function removeNote(key, id) { store(key, listOf(key).filter((n) => n.id !== id)); }

  function refreshAll() { BP.refreshHeader(); drawStrip(); markMessages(); }

  // ---- the strip under the header ----
  function drawStrip() {
    const key = BP.chatKey();
    const list = listOf(key);
    const bar = BP.headerBar();
    if (!list.length || !bar || win) { if (strip) { strip.remove(); strip = null; } unpush(); return; }
    const latest = list.slice().sort((a, b) => b.at - a.at)[0];
    const first = latest.text.split('\n').find((l) => l.trim()) || '';
    if (!strip) {
      strip = BP.isolate(BP.el('div', { class: 'bp-note-strip bp-ui', dir: 'rtl', role: 'button', tabindex: '0', title: 'یادداشت‌های خصوصی شما (فقط در همین مرورگر) — برای دیدن همه و افزودن بزنید' }));
      strip.addEventListener('click', () => openNotes());
      strip.addEventListener('keydown', (e) => { if (e.key === 'Enter') openNotes(); });
      document.body.append(strip);
    }
    // Redraw only when the text changes: this runs on every DOM change, and replacing the strip's children between
    // mousedown and mouseup swallowed clicks on its text (only clicks on the bare strip got through).
    const tag = list.length > 1 ? `یادداشت‌ها (${fa(list.length)})` : 'یادداشت';
    const line = (latest.date ? 'روی پیام: ' : '') + first;
    const more = list.length > 1 || latest.text.trim().includes('\n');
    const sig = JSON.stringify([tag, line, more]);
    if (strip.dataset.sig !== sig) {
      strip.dataset.sig = sig;
      strip.replaceChildren(
        BP.el('span', { class: 'bp-note-tag', text: tag }),
        BP.el('span', { class: 'bp-note-line', text: line, dir: 'auto' }),
        more ? BP.el('span', { class: 'bp-note-more', text: '…' }) : '',
      );
    }
    placeStrip();
  }
  function placeStrip() {
    if (!strip) return;
    const bar = BP.headerBar();
    if (!bar) { strip.style.display = 'none'; unpush(); return; }
    const r = bar.getBoundingClientRect();
    // Hidden while something is drawn over the header (Bale's full-screen photo viewer, a modal): the strip is fixed
    // on body at z-index 30, so it stayed on top of the viewer (owner, 2026-11-18). The push underneath is kept, so
    // the chat does not shift when the viewer closes.
    const covered = BP.covered(bar, r);
    if (covered) pushStats.covered += 1;
    strip.style.display = covered ? 'none' : '';
    pushStats.hidden = covered;
    Object.assign(strip.style, { top: r.bottom + 'px', left: r.left + 'px', width: r.width + 'px' });
    push(bar);
  }
  // The strip is laid over the page, so what Bale draws right under its header (the pinned-message bar, else the
  // message list) is moved down by the strip's height: the first visible element after the header, at the header's level
  // or a few levels up, gets data-bp-note-push (CSS: margin-top), which moves it whether it is in the flow or absolutely
  // placed. Re-applied on every DOM change, since React may redraw it.
  const pushStats = { pushes: 0, ok: 0, failed: 0, target: '—', covered: 0, hidden: false };
  let pushed = null;
  function belowOf(bar) {
    const top = bar.getBoundingClientRect().top;
    for (let n = bar, i = 0; n && n !== document.body && i < 4; n = n.parentElement, i++) {
      for (let s = n.nextElementSibling; s; s = s.nextElementSibling) {
        if (s.closest('.bp-ui')) continue;
        const g = s.getBoundingClientRect();
        if (g.height > 0 && g.width > 0 && g.top >= top) return s;
      }
    }
    return null;
  }
  function push(bar) {
    const el = pushed && pushed.isConnected && pushed.hasAttribute('data-bp-note-push') ? pushed : belowOf(bar);
    if (!el) { pushStats.target = 'none'; return; }
    if (el !== pushed) { unpush(); pushed = el; }
    if (el.hasAttribute('data-bp-note-push')) return;
    el.setAttribute('data-bp-note-push', '');
    pushStats.pushes += 1;
    pushStats.target = el.getAttribute('data-sentry-component') || el.tagName.toLowerCase();
    const okNow = el.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom + 26;
    if (okNow) pushStats.ok += 1; else pushStats.failed += 1;
  }
  function unpush() {
    if (pushed) pushed.removeAttribute('data-bp-note-push');
    pushed = null;
  }

  // ---- notes shown on their messages ----
  // Only an attribute is set (on the bubble, .message-block, else on the message row); CSS draws the note from it with
  // ::after, so nothing is added inside the elements React manages.
  function markMessages() {
    const key = BP.chatKey();
    const byDate = new Map();
    for (const n of listOf(key)) if (n.date) byDate.set(String(n.date), (byDate.get(String(n.date)) || []).concat(n));
    const old = document.querySelectorAll('[data-bp-note]');
    if (!byDate.size && !old.length) return;
    old.forEach((n) => {
      const it = n.closest('.message-item[data-date]');
      if (!it || !byDate.has(it.getAttribute('data-date'))) n.removeAttribute('data-bp-note');
    });
    const items = byDate.size ? document.querySelectorAll('.message-item[data-date]') : [];
    items.forEach((it) => {
      const list = byDate.get(it.getAttribute('data-date'));
      if (!list) return;
      const host = it.querySelector('.message-block') || it;
      const first = (s) => (s.split('\n').find((l) => l.trim()) || '').slice(0, 140);
      const text = list.length > 1 ? `یادداشت‌ها (${fa(list.length)}): ${first(list[list.length - 1].text)}` : `یادداشت: ${first(list[0].text)}`;
      if (host.getAttribute('data-bp-note') !== text) host.setAttribute('data-bp-note', text);
    });
  }
  // A click on the drawn note (the bottom strip of a marked bubble; BP.markerHit in menu.js finds it) opens the notes at that message.
  window.addEventListener('click', (e) => {
    const host = e.target && e.target.closest && e.target.closest('[data-bp-note]');
    if (!host) return;
    if (BP.markerHit(host, e.clientY) !== 'note') return;
    const it = host.closest('.message-item[data-date]');
    e.preventDefault();
    e.stopPropagation();
    openNotes(null, { focusDate: it ? Number(it.getAttribute('data-date')) : null });
  }, true);

  // ---- the notes window ----
  function noteCard(key, n) {
    const when = BP.el('span', { class: 'bp-note-when', text: BP.relTime(n.at) + (n.edited ? ' · ویرایش‌شده' : '') });
    const body = BP.el('div', { class: 'bp-note-text', text: n.text, dir: 'auto' });
    const edit = BP.el('button', { class: 'bp-link', type: 'button', text: 'ویرایش' });
    const del = BP.el('button', { class: 'bp-link bp-note-del', type: 'button', text: 'حذف' });
    const go = n.date ? BP.el('button', { class: 'bp-link bp-note-go', type: 'button', text: 'رفتن به پیام' }) : null;
    const card = BP.el('div', { class: 'bp-note-item' + (n.date ? ' bp-note-onmsg' : ''), 'data-id': n.id, 'data-date': n.date ? String(n.date) : null }, [
      n.date ? BP.el('div', { class: 'bp-note-quote', text: n.quote ? `روی پیام: ${n.quote}` : 'روی یک پیام', dir: 'auto' }) : '',
      body,
      BP.el('div', { class: 'bp-note-meta' }, [when, BP.el('span', { class: 'bp-note-sp' }), go, edit, del]),
    ]);
    if (go) go.addEventListener('click', () => { closeNotes(); if (BP.jumpToMessage) BP.jumpToMessage(key, n.date); });
    del.addEventListener('click', () => {
      if (!del.classList.contains('bp-note-sure')) { del.classList.add('bp-note-sure'); del.textContent = 'حذف شود؟'; return; }
      removeNote(key, n.id);
      BP.toast('یادداشت حذف شد');
    });
    edit.addEventListener('click', () => {
      const ta = BP.el('textarea', { class: 'bp-note-ta bp-note-ta-small', dir: 'auto' });
      ta.value = n.text;
      const ok = BP.el('button', { class: 'bp-btn', type: 'button', text: 'ذخیره' });
      const cancel = BP.el('button', { class: 'bp-btn bp-btn-ghost', type: 'button', text: 'انصراف' });
      const done = () => { editNote(key, n.id, ta.value); };
      ok.addEventListener('click', done);
      cancel.addEventListener('click', drawList);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); drawList(); }
      });
      card.replaceChildren(n.date ? card.firstChild : '', ta, BP.el('div', { class: 'bp-note-meta' }, [BP.el('span', { class: 'bp-note-hint', text: 'Ctrl+Enter: ذخیره' }), cancel, ok]));
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    });
    return card;
  }

  function drawList() {
    if (!win) return;
    const list = listOf(win.key).slice().sort((a, b) => b.at - a.at);
    win.count.textContent = list.length ? `${fa(list.length)} یادداشت` : '';
    win.list.replaceChildren(...(list.length ? list.map((n) => noteCard(win.key, n)) : [BP.el('div', { class: 'bp-note-none', text: 'هنوز یادداشتی برای این گفت‌وگو ننوشته‌اید.' })]));
    if (win.focusDate) {
      const hit = win.list.querySelector(`[data-date="${win.focusDate}"]`);
      if (hit) { hit.classList.add('bp-note-focus'); hit.scrollIntoView({ block: 'nearest' }); }
      win.focusDate = null;
    }
  }

  function openNotes(key, opts) {
    key = key || BP.chatKey();
    opts = opts || {};
    if (!key) { BP.toast('اول یک گفت‌وگو را باز کنید'); return; }
    closeNotes();
    const name = BP.chatName(key) || (notes[key] && notes[key].name) || 'این گفت‌وگو';
    const count = BP.el('span', { class: 'bp-note-when' });
    const list = BP.el('div', { class: 'bp-note-list' });
    const ta = BP.el('textarea', { class: 'bp-note-ta', dir: 'auto', placeholder: opts.newFor ? 'یادداشت شما دربارهٔ این پیام… (فقط خودتان می‌بینید)' : 'یادداشت تازه دربارهٔ این گفت‌وگو… (فقط خودتان می‌بینید)' });
    const addBtn = BP.el('button', { class: 'bp-btn', type: 'button', text: 'افزودن یادداشت' });
    const closeBtn = BP.el('button', { class: 'bp-btn bp-btn-ghost', type: 'button', text: 'بستن' });
    const forMsg = opts.newFor ? BP.el('div', { class: 'bp-note-quote bp-note-quote-new' }, [
      BP.el('span', { text: opts.newFor.quote ? `یادداشت روی پیام: ${opts.newFor.quote}` : 'یادداشت روی پیامی که انتخاب کردید', dir: 'auto' }),
    ]) : '';
    const card = BP.el('div', { class: 'bp-note-card bp-notes-card' }, [
      BP.el('div', { class: 'bp-note-head' }, [BP.el('span', { class: 'bp-note-title', text: `یادداشت‌های خصوصی — ${name}`, dir: 'auto' }), count]),
      list,
      BP.el('div', { class: 'bp-note-new' }, [forMsg, ta,
        BP.el('div', { class: 'bp-note-foot' }, [BP.el('span', { class: 'bp-note-hint', text: 'Ctrl+Enter: افزودن · Esc: بستن · فقط در همین مرورگر می‌ماند' }), closeBtn, addBtn])]),
    ]);
    const el = BP.isolate(BP.el('div', { class: 'bp-note-backdrop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'یادداشت‌های خصوصی' }, [card]));
    const add = () => {
      if (!addNote(key, ta.value, win && win.newFor)) { ta.focus(); return; }
      const wasMsg = !!(win && win.newFor);
      ta.value = '';
      if (win) { win.newFor = null; if (forMsg) forMsg.remove(); ta.placeholder = 'یادداشت تازه دربارهٔ این گفت‌وگو… (فقط خودتان می‌بینید)'; }
      BP.toast(wasMsg ? 'یادداشت روی پیام ذخیره شد' : 'یادداشت ذخیره شد');
      drawList();
    };
    addBtn.addEventListener('click', add);
    closeBtn.addEventListener('click', closeNotes);
    el.addEventListener('mousedown', (e) => { if (e.target === el) closeNotes(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeNotes(); } });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } });
    document.body.append(el);
    win = { key, el, list, ta, count, newFor: opts.newFor || null, focusDate: opts.focusDate || null };
    drawList();
    drawStrip();
    setTimeout(() => ta.focus(), 0);
  }
  function closeNotes() {
    if (!win) return;
    win.el.remove();
    win = null;
    drawStrip();
  }

  // «یادداشت روی پیام» in Bale's message menu.
  if (BP.messageMenu) {
    BP.messageMenu.add({
      id: 'note', title: 'یادداشت روی پیام', icon: MENU_ICON,
      onPick(msgEl) {
        BP.closeMenu();
        const key = BP.chatKey();
        if (!key) { BP.toast('یادداشت فقط روی پیامِ یک گفت‌وگوی باز گذاشته می‌شود'); return; }
        const info = BP.data('message', msgEl);
        const date = info.ok && info.date ? info.date : Number(msgEl && msgEl.getAttribute('data-date')) || null;
        if (!date) { BP.toast('این پیام شناخته نشد'); return; }
        const raw = info.ok ? [info.kind ? `[${info.kind}]` : '', info.text || ''].filter(Boolean).join(' ').trim() : '';
        const quote = raw.length > 120 ? raw.slice(0, 120) + '…' : raw;
        openNotes(key, { newFor: { date, quote } });
      },
    });
  }

  // «یادداشت‌ها» in the chat header's ⋮ menu (until 0.4.30 a header button; the owner had it moved there, 2026-11-21).
  if (BP.chatMenu) BP.chatMenu.add({
    id: 'note-chat', icon: MENU_ICON,
    title: (key) => { const n = listOf(key).length; return n ? `یادداشت‌های خصوصی (${fa(n)})` : 'یادداشت خصوصی'; },
    onPick(t) { BP.chatMenu.close(); setTimeout(() => openNotes(t && t.key), 0); },
  });

  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyN')) { e.preventDefault(); e.stopPropagation(); if (win) closeNotes(); else openNotes(); }
  }, true);
  BP.onUrlChange(() => { closeNotes(); drawStrip(); markMessages(); });
  BP.onDomChange(() => { if (strip || (listOf(BP.chatKey()).length && !win)) drawStrip(); markMessages(); });
  window.addEventListener('resize', placeStrip);

  BP.notes = { pushStats: () => ({ ...pushStats, now: !!document.querySelector('[data-bp-note-push]') }), open: openNotes, all: () => ({ ...notes }), count: () => Object.values(notes).reduce((s, x) => s + x.list.length, 0) };
})();
