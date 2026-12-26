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
    const audio = audioUnder(bar, r);
    const bottom = headBottom(bar, r, audio);
    pushStats.audio = audio ? (bar.contains(audio) ? 'inside' : 'outside') : 'none';
    pushStats.extra = Math.round(bottom - r.bottom);
    Object.assign(strip.style, { top: bottom + 'px', left: r.left + 'px', width: r.width + 'px' });
    push(audio && !bar.contains(audio) ? audio : bar, bottom);
    watchSize(bar, audio);
  }
  // Bale's audio bar (tagged data-bp-ab by audio-main.js) comes under the title row while a voice plays, and the strip
  // lay on it (owner, 2026-12-22): the header's own box may not grow with it (it overflows the box, or is drawn after the
  // header). So the strip goes under the lowest of the header, the audio bar and any wide row reaching out of the header.
  function audioUnder(bar, r) {
    return Array.from(document.querySelectorAll('[data-bp-ab]')).find((a) => {
      const g = a.getBoundingClientRect();
      if (g.width <= 0 || g.height <= 0) return false;
      return bar.contains(a) || (g.top >= r.top && g.top <= r.bottom + STRIP_H + 8 && g.left < r.right && g.right > r.left);
    }) || null;
  }
  function headBottom(bar, r, audio) {
    let bottom = r.bottom;
    for (const c of bar.querySelectorAll(':scope > *, :scope > * > *, :scope > * > * > *')) {
      if (c.closest('.bp-ui')) continue;
      const g = c.getBoundingClientRect();
      if (g.width >= r.width * 0.8 && g.height > 0 && g.height <= 120 && g.top >= r.top && g.top <= r.bottom + 2) bottom = Math.max(bottom, g.bottom);
    }
    if (audio) bottom = Math.max(bottom, audio.getBoundingClientRect().bottom);
    return bottom;
  }
  // The header or the audio bar may change size with no DOM change (an opening animation).
  let sizeWatch = null, watched = [];
  function watchSize(...els) {
    const now = els.filter(Boolean);
    if (typeof ResizeObserver !== 'function' || (now.length === watched.length && now.every((n, i) => n === watched[i]))) return;
    if (!sizeWatch) sizeWatch = new ResizeObserver(() => BP.safe(placeStrip)());
    sizeWatch.disconnect();
    watched = now;
    now.forEach((n) => sizeWatch.observe(n));
  }
  // The strip is laid over the page, so what Bale draws right under its header (the pinned-message bar, else the
  // message list) is moved down by the strip's height: the first visible element after the header, at the header's level
  // or a few levels up, gets data-bp-note-push (CSS: margin-top), which moves it whether it is in the flow or absolutely
  // placed. Re-applied on every DOM change, since React may redraw it.
  const pushStats = { pushes: 0, ok: 0, failed: 0, target: '—', covered: 0, hidden: false, audio: 'none', extra: 0 };
  const STRIP_H = 30;
  let pushed = null, pushedFor = null;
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
  // `after`: the header, or the audio bar when Bale draws it outside the header; `bottom`: where the strip starts.
  function push(after, bottom) {
    if (after !== pushedFor) { unpush(); pushedFor = after; }
    const el = pushed && pushed.isConnected && pushed.hasAttribute('data-bp-note-push') ? pushed : belowOf(after);
    if (!el) { pushStats.target = 'none'; return; }
    if (el !== pushed) { unpush(); pushed = el; pushedFor = after; }
    if (el.hasAttribute('data-bp-note-push')) return;
    el.setAttribute('data-bp-note-push', '');
    pushStats.pushes += 1;
    pushStats.target = el.getAttribute('data-sentry-component') || el.tagName.toLowerCase();
    const okNow = el.getBoundingClientRect().top >= bottom + STRIP_H - 4;
    if (okNow) pushStats.ok += 1; else pushStats.failed += 1;
  }
  function unpush() {
    if (pushed) pushed.removeAttribute('data-bp-note-push');
    pushed = pushedFor = null;
  }

  // ---- notes shown on their messages ----
  // Each message with notes is marked data-bp-noted (on its bubble, .message-block, else the row). Where the empty
  // part of the row beside the bubble is wide enough, the note is a card of ours laid beside the bubble (owner,
  // 2026-12-19: «در کنارش به نحو خوبی نمایش بده»): a fixed layer over the message list's scroller, clipped to it, the
  // cards placed from the bubbles' rects on scroll, resize and DOM change, so nothing is added inside Bale's elements.
  // A card shows three lines of the newest note; a longer note or several notes fold, and a click opens them in the
  // card (its own scroll past 320px). Where there is no room (a narrow window, a wide bubble) the note is drawn under
  // the text inside the bubble by CSS from data-bp-note (::after), as before.
  const SIDE_MIN = 170, SIDE_KEEP = 140, CARD_MAX = 300, GAP = 10, LINE = 20;
  const sideStats = { layouts: 0, covered: 0, cardHidden: 0, expands: 0, opens: 0, wheel: 0, lastRoom: 0 };
  let byDate = new Map();
  let layer = null, layerFor = null;
  const cards = new Map(); // date -> card element
  const expanded = new Set();
  const reserve = new WeakMap(); // host -> {left, right}: room kept for Bale's parts beside the bubble
  const firstLine = (s) => (s.split('\n').find((l) => l.trim()) || '').slice(0, 140);

  function markMessages() {
    const key = BP.chatKey();
    byDate = new Map();
    for (const n of listOf(key)) if (n.date) byDate.set(String(n.date), (byDate.get(String(n.date)) || []).concat(n));
    const old = document.querySelectorAll('[data-bp-noted], [data-bp-note]');
    if (!byDate.size && !old.length && !cards.size) return;
    old.forEach((n) => {
      const it = n.closest('.message-item[data-date]');
      if (!it || !byDate.has(it.getAttribute('data-date'))) { n.removeAttribute('data-bp-noted'); n.removeAttribute('data-bp-note'); n.removeAttribute('data-bp-note-side'); }
    });
    const items = byDate.size ? document.querySelectorAll('.message-item[data-date]') : [];
    items.forEach((it) => {
      const d = it.getAttribute('data-date');
      if (!byDate.has(d)) return;
      const host = bubbleOf(it);
      // the bubble may change (Bale redraws the row): move the mark
      it.querySelectorAll('[data-bp-noted]').forEach((n) => { if (n !== host) { n.removeAttribute('data-bp-noted'); n.removeAttribute('data-bp-note'); n.removeAttribute('data-bp-note-side'); } });
      if (host.getAttribute('data-bp-noted') !== d) host.setAttribute('data-bp-noted', d);
      if (!host.hasAttribute('data-bp-note-side')) setInline(host, byDate.get(d));
    });
    schedule();
  }
  // The bubble of a message. In Bale .message-block is the whole row, a flex of [div[data-message-avatar] (incoming, in
  // groups and channels), the bubble (BaseBubble: a div with a hashed class), MessageSideOptions beside a channel post,
  // the hover actions] (Chat chunk, the message item; owner's screenshot, 2026-12-19: a note measured against the row
  // was drawn across it as a wide band). When the row is clearly wider than what it holds, the bubble is its largest
  // child other than the avatar; otherwise (the mock's plain rows, an unknown shape) .message-block itself.
  function partsOf(it) {
    const block = it.querySelector('.message-block') || it;
    const br = block.getBoundingClientRect();
    let best = null, area = 0, l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    const kids = [];
    for (const c of block.children) {
      if (c.closest('.bp-ui')) continue;
      const g = c.getBoundingClientRect();
      if (g.width <= 0 || g.height <= 0) continue;
      kids.push([c, g]);
      l = Math.min(l, g.left); r = Math.max(r, g.right); t = Math.min(t, g.top); b = Math.max(b, g.bottom);
      if (!c.hasAttribute('data-message-avatar') && g.width * g.height > area) { area = g.width * g.height; best = c; }
    }
    if (!best || br.width - (r - l) <= 40) return { block, bubble: block, used: br, kids: [] };
    return { block, bubble: best, used: { left: l, right: r, top: t, bottom: b }, kids };
  }
  const bubbleOf = (it) => partsOf(it).bubble;
  function setInline(host, list) {
    const text = list.length > 1 ? `یادداشت‌ها (${fa(list.length)}): ${firstLine(list[list.length - 1].text)}` : `یادداشت: ${firstLine(list[0].text)}`;
    host.removeAttribute('data-bp-note-side');
    if (host.getAttribute('data-bp-note') !== text) host.setAttribute('data-bp-note', text);
  }

  // Next frame, or after 150 ms when no frame comes (a background tab draws none).
  let frame = 0, timer = 0;
  function run() { cancelAnimationFrame(frame); clearTimeout(timer); frame = timer = 0; BP.safe(layout)(); }
  function schedule() { if (!frame) { frame = requestAnimationFrame(run); timer = setTimeout(run, 150); } }
  function scrollerOf(it) {
    const ref = it.closest('[data-sentry-component="RefScroller"]');
    if (ref) return ref;
    for (let n = it.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if (oy === 'auto' || oy === 'scroll') return n;
    }
    return it.parentElement;
  }
  function ensureLayer(sc) {
    if (!layer) {
      layer = BP.el('div', { class: 'bp-note-layer bp-ui', dir: 'rtl' });
      document.body.append(layer);
    }
    layerFor = sc;
    const r = sc.getBoundingClientRect();
    const inner = { left: r.left + sc.clientLeft, top: r.top + sc.clientTop, width: sc.clientWidth || r.width, height: sc.clientHeight || r.height };
    Object.assign(layer.style, { left: inner.left + 'px', top: inner.top + 'px', width: inner.width + 'px', height: inner.height + 'px', display: '' });
    return inner;
  }
  function dropCard(d) { const c = cards.get(d); if (c) c.remove(); cards.delete(d); }

  function layout() {
    const hosts = Array.from(document.querySelectorAll('[data-bp-noted]')).filter((h) => byDate.has(h.getAttribute('data-bp-noted')));
    const seen = new Set();
    if (!hosts.length || win) {
      for (const d of [...cards.keys()]) dropCard(d);
      if (layer) layer.style.display = 'none';
      return;
    }
    const sc = scrollerOf(hosts[0]);
    const box = ensureLayer(sc);
    // Under Bale's photo viewer or a modal the layer is hidden and every message keeps its mode (no reflow).
    if (BP.covered(sc)) { layer.style.visibility = 'hidden'; sideStats.covered += 1; return; }
    layer.style.visibility = '';
    sideStats.layouts += 1;
    const placed = { left: -1e9, right: -1e9 }; // the lowest card bottom on each side, so cards do not overlap
    hosts.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    // what the cards must not cover: the bubbles of the drawn messages and the day labels, by top
    const obstacles = [];
    for (const m of sc.querySelectorAll('.message-item, [data-bp-full]')) {
      const g = m.getBoundingClientRect();
      if (g.height <= 0 || g.bottom < box.top - 50 || g.top > box.top + box.height + 50) continue;
      // a message takes the columns of its avatar, bubble and side buttons, not its whole row
      const r = m.matches('.message-item') ? partsOf(m).used : g;
      obstacles.push({ it: m.closest('.message-item'), r });
    }
    obstacles.sort((p, q) => p.r.top - q.r.top);
    for (const host of hosts) {
      const d = host.getAttribute('data-bp-noted');
      const list = byDate.get(d);
      const it = host.closest('.message-item') || host;
      const b = host.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) { dropCard(d); continue; } // not drawn (hidden, not yet loaded)
      // Bale's other parts beside the bubble on each side (side buttons of a channel post, hover actions): the card
      // goes past them. The widest seen is kept, so the card does not move when the hover actions appear.
      const p = partsOf(it);
      const keep = reserve.get(host) || { left: 0, right: 0 };
      for (const [c, g] of p.kids) {
        if (c === host || c.hasAttribute('data-message-avatar')) continue;
        if (g.right <= b.left + 1) keep.left = Math.max(keep.left, b.left - g.left);
        else if (g.left >= b.right - 1) keep.right = Math.max(keep.right, g.right - b.right);
      }
      reserve.set(host, keep);
      // the free space on each side of the bubble, inside the scroller, past a select-mode tick if one is shown there
      let leftEdge = box.left + 8, rightEdge = box.left + box.width - 8;
      const tick = it.querySelector(':scope > [role="checkbox"]');
      const tr = tick && tick.getBoundingClientRect();
      if (tr && tr.width > 0) { if (tr.right <= b.left) leftEdge = Math.max(leftEdge, tr.right + 6); else if (tr.left >= b.right) rightEdge = Math.min(rightEdge, tr.left - 6); }
      const roomL = b.left - GAP - keep.left - leftEdge, roomR = rightEdge - (b.right + GAP + keep.right);
      const side = roomL >= roomR ? 'left' : 'right';
      const room = Math.max(roomL, roomR);
      const wasSide = host.hasAttribute('data-bp-note-side');
      sideStats.lastRoom = Math.round(room);
      const useSide = box.width >= 260 && room >= (wasSide ? SIDE_KEEP : SIDE_MIN);
      if (!useSide) {
        if (wasSide || !host.hasAttribute('data-bp-note')) setInline(host, list);
        dropCard(d);
        continue;
      }
      if (!wasSide) { host.removeAttribute('data-bp-note'); host.setAttribute('data-bp-note-side', ''); }
      const off = b.bottom < box.top - 400 || b.top > box.top + box.height + 400;
      if (off) { dropCard(d); continue; }
      seen.add(d);
      const w = Math.floor(Math.min(CARD_MAX, room));
      const xR = b.right + GAP + keep.right, xL = b.left - GAP - keep.left; // the card's start on each side
      // The empty side of a bubble is where the other side's bubbles are drawn (incoming and outgoing messages face
      // each other), so the card takes only the height that is free there: from the card above (or the host's top)
      // down to the next bubble, date label or card that reaches into its columns. Three lines of the note when that
      // fits, fewer when not, one line (compact) at the least, which the host's own row always has room for.
      const y = Math.max(b.top, placed[side] + 6);
      let bottom = box.top + box.height - 4;
      for (const o of obstacles) {
        if (o.r.top < b.top + 2 || o.it === it) continue;
        if (side === 'left' ? o.r.right < xL - w || o.r.left > xL : o.r.right < xR || o.r.left > xR + w) continue;
        bottom = Math.min(bottom, o.r.top - 6);
        break; // obstacles are sorted by top
      }
      const open = expanded.has(d);
      const fit = Math.floor((bottom - y - 34) / LINE);
      const lines = open ? 0 : Math.max(0, Math.min(3, fit));
      const card = cardFor(d, list, w, lines, open);
      card.setAttribute('data-side', side);
      // as wide as its text, up to w (a one-word note is a small tag), against the bubble's side
      const cw = card.offsetWidth || w;
      card.style.left = ((side === 'left' ? xL - cw : xR) - box.left) + 'px';
      // the one-line strip sits level with the bubble's first line
      const cy = lines === 0 && !open && y === b.top ? y + Math.max(0, (Math.min(b.height, 44) - 26) / 2) : y;
      card.style.top = (cy - box.top) + 'px';
      card.style.maxHeight = open ? Math.max(140, Math.min(360, box.top + box.height - y - 8)) + 'px' : '';
      placed[side] = open ? cy + 24 : cy + card.offsetHeight;
      card.style.visibility = coveredAt(card, sc, box) ? 'hidden' : '';
    }
    for (const d of [...cards.keys()]) if (!seen.has(d)) dropCard(d);
  }
  // A menu, window or popup of Bale's drawn over the card's place: the card hides (it lies above Bale's page).
  function coveredAt(card, sc, box) {
    const r = card.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + 13;
    if (y < box.top || y > box.top + box.height || y >= innerHeight) return false; // clipped by the layer anyway
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.closest('.bp-ui')) continue;
      const hit = !sc.contains(el) && !el.contains(sc);
      if (hit) sideStats.cardHidden += 1;
      return hit;
    }
    return false;
  }

  // lines: 1–3 lines of the newest note under a head; 0 = compact (one line, no head). open: every note, in full.
  function cardFor(d, list, w, lines, open) {
    let card = cards.get(d);
    const sorted = list.slice().sort((a, b) => b.at - a.at);
    const sig = JSON.stringify([open, w, lines, sorted.map((n) => [n.id, n.text, n.at, n.edited || 0])]);
    if (card && card.dataset.sig === sig) return card;
    if (!card) {
      card = BP.isolate(BP.el('div', { class: 'bp-note-side', role: 'note', 'data-date': d }));
      card.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        const act = btn ? btn.getAttribute('data-act') : 'toggle';
        if (act === 'open') { sideStats.opens += 1; openNotes(null, { focusDate: Number(d) }); return; }
        if (act === 'toggle' && expanded.has(d) && !btn) return; // clicks inside an open card (selecting text) keep it open
        if (expanded.has(d)) expanded.delete(d); else { expanded.clear(); expanded.add(d); sideStats.expands += 1; }
        schedule();
      });
      // The card lies on body, so a wheel over it would not scroll the chat: pass it on unless the open card itself
      // can still scroll that way.
      card.addEventListener('wheel', (e) => {
        const canOwn = card.scrollHeight > card.clientHeight + 1 && (e.deltaY < 0 ? card.scrollTop > 0 : card.scrollTop + card.clientHeight < card.scrollHeight - 1);
        if (canOwn || !layerFor) return;
        e.preventDefault();
        layerFor.scrollTop += e.deltaY;
        sideStats.wheel += 1;
      }, { passive: false });
      layer.append(card);
      cards.set(d, card);
    }
    card.dataset.sig = sig;
    card.style.maxWidth = w + 'px';
    card.style.width = open ? w + 'px' : '';
    const compact = !open && lines === 0;
    card.classList.toggle('bp-note-open', open);
    card.classList.toggle('bp-note-compact', compact);
    const count = list.length > 1 ? ` (${fa(list.length)})` : '';
    const more = (text) => BP.el('button', { class: 'bp-note-side-fold', type: 'button', 'data-act': 'toggle', text });
    const edit = BP.el('button', { class: 'bp-note-side-btn', type: 'button', 'data-act': 'open', title: 'ویرایش، حذف یا افزودن یادداشت روی همین پیام', text: '\u270E' });
    if (compact) {
      card.title = sorted[0].text + (list.length > 1 ? `\n\n(+${fa(list.length - 1)} یادداشت دیگر — بزنید)` : '');
      card.replaceChildren(
        BP.el('span', { class: 'bp-note-side-icon', text: '\u270E' + count }),
        BP.el('span', { class: 'bp-note-side-line', dir: 'auto', text: firstLine(sorted[0].text) }),
      );
      return card;
    }
    card.removeAttribute('title');
    const head = BP.el('div', { class: 'bp-note-side-head' }, [
      BP.el('span', { class: 'bp-note-side-icon', text: '\u270E' }),
      BP.el('span', { class: 'bp-note-side-tag', text: (list.length > 1 ? 'یادداشت‌ها' : 'یادداشت') + count }),
      BP.el('span', { class: 'bp-note-side-when', text: BP.relTime(sorted[0].edited || sorted[0].at) }),
    ]);
    // Several notes on one message: each its own entry, newest first, as many as the lines allow (one line each, the
    // spare lines to the newest); the rest are counted («+n») and shown by «همه» (owner, 2026-12-19: with two notes he
    // saw only one).
    const fit = open ? sorted.length : Math.min(sorted.length, lines);
    const shown = sorted.slice(0, fit);
    const per = shown.map((_, i) => (i === 0 ? lines - (fit - 1) : 1));
    const body = shown.map((n, i) => BP.el('div', { class: 'bp-note-side-text' + (i ? ' bp-note-side-more' : '') + (sorted.length > 1 ? ' bp-note-side-multi' : ''), dir: 'auto', text: n.text, style: open ? '' : `-webkit-line-clamp:${per[i]}` }));
    const rest = sorted.length - fit;
    if (rest > 0) body.push(BP.el('div', { class: 'bp-note-side-rest', text: `+${fa(rest)} یادداشت دیگر` }));
    card.replaceChildren(head, ...body);
    // «ادامه»/«همه» only when something is hidden: a longer note, or more notes
    const long = open || rest > 0 || body.some((b) => b.classList.contains('bp-note-side-text') && b.scrollHeight > b.clientHeight + 2);
    if (long) head.append(more(open ? 'بستن' : rest > 0 ? 'همه' : 'ادامه'));
    head.append(edit);
    return card;
  }
  // An open card closes on Esc or on a click anywhere else.
  window.addEventListener('pointerdown', (e) => {
    if (!expanded.size || (e.target.closest && e.target.closest('.bp-note-side'))) return;
    expanded.clear(); schedule();
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !expanded.size || e.bpSynthetic) return;
    e.preventDefault(); e.stopPropagation(); expanded.clear(); schedule();
  }, true);
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  // A click on the note drawn inside the bubble (the bottom strip of a marked bubble; BP.markerHit in menu.js finds it) opens the notes at that message.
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
  // allView: the card is one row of «همهٔ گفت‌وگوها», so «رفتن به پیام» is there for every note (a note on the chat
  // opens the chat) and a click on a long text unfolds it.
  function noteCard(key, n, allView) {
    const when = BP.el('span', { class: 'bp-note-when', text: BP.relTime(n.at) + (n.edited ? ' · ویرایش‌شده' : '') });
    const body = BP.el('div', { class: 'bp-note-text' + (allView ? ' bp-note-clamp' : ''), text: n.text, dir: 'auto' });
    const edit = BP.el('button', { class: 'bp-link', type: 'button', text: 'ویرایش' });
    const del = BP.el('button', { class: 'bp-link bp-note-del', type: 'button', text: 'حذف' });
    const go = n.date || allView ? BP.el('button', { class: 'bp-link bp-note-go', type: 'button', text: n.date ? 'رفتن به پیام' : 'باز کردن گفت‌وگو' }) : null;
    const card = BP.el('div', { class: 'bp-note-item' + (n.date ? ' bp-note-onmsg' : ''), 'data-id': n.id, 'data-date': n.date ? String(n.date) : null }, [
      n.date ? BP.el('div', { class: 'bp-note-quote', text: n.quote ? `روی پیام: ${n.quote}` : 'روی یک پیام', dir: 'auto' }) : '',
      body,
      BP.el('div', { class: 'bp-note-meta' }, [when, BP.el('span', { class: 'bp-note-sp' }), go, edit, del]),
    ]);
    if (allView) body.addEventListener('click', () => body.classList.toggle('bp-note-clamp'));
    if (go) go.addEventListener('click', () => {
      closeNotes();
      allStats.goes += 1;
      if (BP.jumpToMessage) BP.jumpToMessage(key, n.date || null);
    });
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

  // ---- «همهٔ گفت‌وگوها»: every note of every chat, grouped by chat, newest chat first, with a search box (owner,
  // 2026-12-19: a list of all notes inside Bale's page; until then only the toolbar popup had one) ----
  const allStats = { opens: 0, goes: 0, searches: 0 };
  const norm = (t) => String(t || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200f\u200e]/g, '').toLowerCase();
  // The name kept with the notes, else the recent list's, else Bale's chat list (BP.chatName alone would fall back to
  // the open chat's header for any key).
  let chatNames = null;
  function nameOf(key) {
    if (notes[key] && notes[key].name) return notes[key].name;
    const st = BP.recentChats && BP.recentChats.state();
    const it = st && st.items.find((i) => i.key === key);
    if (it && it.name) return it.name;
    if (key === BP.chatKey()) { const n = BP.chatName(key); if (n) return n; }
    if (!chatNames) {
      chatNames = new Map();
      const r = BP.data('chats');
      if (r && r.ok) r.list.forEach((c) => chatNames.set(String(c.uid), c.name));
    }
    return chatNames.get(String(key).split('#')[0]) || 'گفت‌وگوی بی‌نام';
  }
  function drawAll() {
    chatNames = null;
    const q = norm(win.search.value).trim();
    const words = q ? q.split(/\s+/) : [];
    const hit = (key, n) => !words.length || words.every((w) => norm(nameOf(key) + ' ' + n.text + ' ' + (n.quote || '')).includes(w));
    const groups = Object.keys(notes)
      .map((key) => ({ key, list: listOf(key).filter((n) => hit(key, n)).sort((a, b) => b.at - a.at) }))
      .filter((g) => g.list.length)
      .sort((a, b) => b.list[0].at - a.list[0].at);
    const total = Object.values(notes).reduce((s, x) => s + x.list.length, 0);
    const shown = groups.reduce((s, g) => s + g.list.length, 0);
    win.count.textContent = total ? (q ? `${fa(shown)} از ${fa(total)} یادداشت` : `${fa(total)} یادداشت در ${fa(groups.length)} گفت‌وگو`) : '';
    if (!groups.length) {
      win.list.replaceChildren(BP.el('div', { class: 'bp-note-none', text: total ? 'یادداشتی با این نوشته پیدا نشد.' : 'هنوز یادداشتی ننوشته‌اید. برای یادداشت روی پیام، روی آن کلیک راست کنید.' }));
      return;
    }
    const here = BP.chatKey();
    const out = [];
    for (const g of groups) {
      const open = BP.el('button', { class: 'bp-link', type: 'button', text: g.key === here ? 'همین گفت‌وگو' : 'باز کردن' });
      open.addEventListener('click', () => { if (g.key === here) { setView('chat'); return; } closeNotes(); if (BP.jumpToMessage) BP.jumpToMessage(g.key, null); });
      out.push(BP.el('div', { class: 'bp-note-group' + (g.key === here ? ' bp-note-group-here' : '') }, [
        BP.el('span', { class: 'bp-note-gname', text: nameOf(g.key), dir: 'auto' }),
        BP.el('span', { class: 'bp-note-when', text: fa(g.list.length) }),
        BP.el('span', { class: 'bp-note-sp' }),
        open,
      ]));
      for (const n of g.list) out.push(noteCard(g.key, n, true));
    }
    win.list.replaceChildren(...out);
  }

  function drawList() {
    if (!win) return;
    win.tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === win.view)));
    win.newBox.style.display = win.view === 'chat' ? '' : 'none';
    win.searchRow.style.display = win.view === 'all' ? '' : 'none';
    if (win.view === 'all') { drawAll(); return; }
    const list = listOf(win.key).slice().sort((a, b) => b.at - a.at);
    win.count.textContent = list.length ? `${fa(list.length)} یادداشت` : '';
    win.list.replaceChildren(...(list.length ? list.map((n) => noteCard(win.key, n)) : [BP.el('div', { class: 'bp-note-none', text: 'هنوز یادداشتی برای این گفت‌وگو ننوشته‌اید.' })]));
    if (win.focusDate) {
      const hit = win.list.querySelector(`[data-date="${win.focusDate}"]`);
      if (hit) { hit.classList.add('bp-note-focus'); hit.scrollIntoView({ block: 'nearest' }); }
      win.focusDate = null;
    }
  }
  function setView(v) {
    if (!win || (v === 'chat' && !win.key)) return;
    win.view = v;
    if (v === 'all') allStats.opens += 1;
    drawList();
    setTimeout(() => (v === 'all' ? win && win.search.focus() : win && win.ta.focus()), 0);
  }

  // opts: { newFor, focusDate, view: 'chat' | 'all' }. With no chat open only «همهٔ گفت‌وگوها» is offered.
  function openNotes(key, opts) {
    key = key || BP.chatKey();
    opts = opts || {};
    const view = !key ? 'all' : opts.view || 'chat';
    // Opened from a message's card or its note line: a note written now belongs to that message too (before, it was
    // saved as a note on the chat and never appeared beside the message: owner, 2026-12-19). The × on the banner
    // makes it a note on the chat instead.
    if (!opts.newFor && opts.focusDate && key) {
      const on = listOf(key).find((n) => Number(n.date) === Number(opts.focusDate));
      opts = { ...opts, newFor: { date: Number(opts.focusDate), quote: on && on.quote ? on.quote : '' } };
    }
    closeNotes();
    const name = key ? BP.chatName(key) || (notes[key] && notes[key].name) || 'این گفت‌وگو' : '';
    const count = BP.el('span', { class: 'bp-note-when' });
    const list = BP.el('div', { class: 'bp-note-list' });
    const ta = BP.el('textarea', { class: 'bp-note-ta', dir: 'auto', placeholder: opts.newFor ? 'یادداشت شما دربارهٔ این پیام… (فقط خودتان می‌بینید)' : 'یادداشت تازه دربارهٔ این گفت‌وگو… (فقط خودتان می‌بینید)' });
    const addBtn = BP.el('button', { class: 'bp-btn', type: 'button', text: 'افزودن یادداشت' });
    const closeBtn = BP.el('button', { class: 'bp-btn bp-btn-ghost', type: 'button', text: 'بستن' });
    const toChat = BP.el('button', { class: 'bp-note-quote-x', type: 'button', title: 'این یادداشت برای کل گفت‌وگو باشد، نه این پیام', text: '×' });
    const forMsg = opts.newFor ? BP.el('div', { class: 'bp-note-quote bp-note-quote-new' }, [
      BP.el('span', { text: opts.newFor.quote ? `یادداشت روی پیام: ${opts.newFor.quote}` : 'یادداشت روی پیامی که انتخاب کردید', dir: 'auto' }),
      toChat,
    ]) : '';
    toChat.addEventListener('click', () => {
      if (!win) return;
      win.newFor = null;
      if (forMsg) forMsg.remove();
      ta.placeholder = 'یادداشت تازه دربارهٔ این گفت‌وگو… (فقط خودتان می‌بینید)';
      ta.focus();
    });
    const tab = (v, text) => BP.el('button', { class: 'bp-note-tab', type: 'button', role: 'tab', 'data-view': v, text });
    const tabs = key ? [tab('chat', name), tab('all', 'همهٔ گفت‌وگوها')] : [tab('all', 'همهٔ یادداشت‌ها')];
    tabs.forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
    const search = BP.el('input', { class: 'bp-note-search', type: 'search', dir: 'auto', placeholder: 'جستجو در یادداشت‌ها و نام گفت‌وگوها…' });
    search.addEventListener('input', () => { allStats.searches += 1; if (win) drawAll(); });
    const searchRow = BP.el('div', { class: 'bp-note-searchrow' }, [search]);
    const newBox = BP.el('div', { class: 'bp-note-new' }, [forMsg, ta,
      BP.el('div', { class: 'bp-note-foot' }, [BP.el('span', { class: 'bp-note-hint', text: 'Ctrl+Enter: افزودن · Esc: بستن · فقط در همین مرورگر می‌ماند' }), closeBtn, addBtn])]);
    const card = BP.el('div', { class: 'bp-note-card bp-notes-card' }, [
      BP.el('div', { class: 'bp-note-head' }, [BP.el('span', { class: 'bp-note-title', text: 'یادداشت‌های خصوصی' }), count]),
      BP.el('div', { class: 'bp-note-tabs', role: 'tablist' }, tabs),
      searchRow,
      list,
      newBox,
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
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); if (win && win.view === 'all' && search.value && document.activeElement === search) { search.value = ''; drawAll(); } else closeNotes(); }
    });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } });
    document.body.append(el);
    win = { key, el, list, ta, count, tabs, search, searchRow, newBox, view, newFor: opts.newFor || null, focusDate: opts.focusDate || null };
    if (view === 'all') allStats.opens += 1;
    drawList();
    drawStrip();
    schedule();
    setTimeout(() => (view === 'all' ? search.focus() : ta.focus()), 0);
  }
  function closeNotes() {
    if (!win) return;
    win.el.remove();
    win = null;
    drawStrip();
    schedule();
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
    else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN') { // every chat's notes
      e.preventDefault(); e.stopPropagation();
      if (win && win.view === 'all') closeNotes(); else if (win) setView('all'); else openNotes(null, { view: 'all' });
    }
  }, true);
  BP.onUrlChange(() => { closeNotes(); drawStrip(); markMessages(); });
  BP.onDomChange(() => { if (strip || (listOf(BP.chatKey()).length && !win)) drawStrip(); markMessages(); });
  window.addEventListener('resize', placeStrip);

  BP.notes = { pushStats: () => ({ ...pushStats, now: !!document.querySelector('[data-bp-note-push]') }), sideStats: () => ({ ...sideStats, cardsNow: cards.size, inlineNow: document.querySelectorAll('[data-bp-note]').length }), open: openNotes, openAll: () => openNotes(null, { view: 'all' }), allStats: () => ({ ...allStats }), all: () => ({ ...notes }), count: () => Object.values(notes).reduce((s, x) => s + x.list.length, 0) };
})();
