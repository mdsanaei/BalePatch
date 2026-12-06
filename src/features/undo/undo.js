// Feature: «بازگردانی» — undo-main.js (MAIN world) does the work and shows Bale's own toast («… حذف شد · بازگردانی» with
// Bale's countdown ring). This side keeps the settings ('undo.on', default on; 'undo.seconds', default 10) and hands
// them over, takes back the newest action on Alt+Z, closes the open chat when it is being left or deleted (as Bale's
// Esc does), shows undo-main's plain notes with BP.toast when Bale's toast helper is missing, and in that case also
// draws a one-line fallback: text, a small countdown and «بازگردانی» (owner, 2026-12-03: «باید خیلی مینیمالیستی باشه»).
// BP.undo for the about window, the popup, the command window and the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.undo) return;

  const fa = BP.faDigits;
  let items = [];
  let stack = null;
  const rows = new Map(); // id → {node, num, info}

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
    draw();
  });
  document.addEventListener('balepatch:undo-note', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (d.text) BP.toast(d.text);
  });
  // A chat being left or deleted is closed at once, like Bale's Esc (navigate to the same path without the chat).
  document.addEventListener('balepatch:undo-close', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    const key = BP.chatKey && BP.chatKey();
    if (!key || String(key).split('#')[0] !== String(d.uid)) return;
    BP.navigate(location.pathname, { replace: true });
  });

  // ---- settings ----
  let on = true;
  const DEFAULT_SECONDS = 10;
  let seconds = DEFAULT_SECONDS;
  async function load() {
    if (!(await BP.storage.get('undo.to10', false))) {
      if (Number(await BP.storage.get('undo.seconds', DEFAULT_SECONDS)) === 15) await BP.storage.set('undo.seconds', DEFAULT_SECONDS);
      await BP.storage.set('undo.to10', true);
    }
    on = (await BP.storage.get('undo.on', true)) !== false;
    const s = Number(await BP.storage.get('undo.seconds', DEFAULT_SECONDS));
    seconds = s >= 3 && s <= 60 ? s : DEFAULT_SECONDS;
    ask('set', { on, seconds });
  }
  load();
  setTimeout(() => ask('set', { on, seconds }), 1500);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch['undo.on'] || ch['undo.seconds'])) load(); }); } catch (_) { /* context lost */ }

  // ---- the fallback line (only for items Bale's toast could not show) ----
  function ensureStack() {
    if (stack && stack.isConnected) return stack;
    stack = BP.el('div', { class: 'bp-ui bp-undo-stack', dir: 'rtl', role: 'region', 'aria-label': 'بازگردانی' });
    document.body.append(stack);
    return stack;
  }
  function makeRow(i) {
    const num = BP.el('span', { class: 'bp-undo-num' });
    const btn = BP.el('button', { class: 'bp-undo-btn', type: 'button', title: 'Alt+Z', text: 'بازگردانی', onClick: (e) => { e.stopPropagation(); ask('undo', { id: i.id }); } });
    const node = BP.el('div', { class: 'bp-undo', role: 'status', 'aria-live': 'polite', 'data-bp-undo': i.id }, [
      num, BP.el('span', { class: 'bp-undo-text', text: i.title || '' }), btn,
    ]);
    return { node, num, info: i };
  }
  function draw() {
    const own = items.filter((i) => i.toast === 'own');
    const ids = new Set(own.map((i) => i.id));
    for (const [id, r] of rows) {
      if (ids.has(id)) continue;
      rows.delete(id);
      r.node.classList.add('bp-undo-out');
      setTimeout(() => r.node.remove(), 180);
    }
    if (!own.length) { stopTick(); return; }
    const s = ensureStack();
    for (const i of own) {
      if (rows.has(i.id)) continue;
      const r = makeRow(i);
      rows.set(i.id, r);
      s.append(r.node);
    }
    place();
    tick();
    startTick();
  }
  let timer = null;
  function startTick() { if (!timer) timer = setInterval(tick, 250); }
  function stopTick() { clearInterval(timer); timer = null; }
  function tick() {
    const now = Date.now();
    for (const r of rows.values()) {
      const t = fa(Math.max(0, Math.ceil((r.info.at + r.info.ms - now) / 1000)));
      if (r.num.textContent !== t) r.num.textContent = t;
    }
  }
  // Centred over the chat column, just above the message box; without an open chat, at the foot of the window.
  function place() {
    if (!stack || !stack.isConnected || !rows.size) return;
    const foot = document.getElementById('chat_footer');
    const r = foot && foot.getBoundingClientRect();
    if (r && r.width > 120 && r.height > 0 && r.top < innerHeight) {
      stack.style.left = Math.round(r.left + r.width / 2) + 'px';
      stack.style.bottom = Math.max(12, Math.round(innerHeight - r.top + 10)) + 'px';
    } else {
      stack.style.left = '50%';
      stack.style.bottom = '20px';
    }
  }
  BP.onDomChange(place);
  window.addEventListener('resize', place);

  // Alt+Z: take back the newest.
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
    seconds: () => seconds,
    setSeconds: (s) => BP.storage.set('undo.seconds', Math.max(3, Math.min(60, Math.round(Number(s) || DEFAULT_SECONDS)))),
    pending: () => items.slice(),
    undoLast,
    stats: () => { const o = ask('status'); return o ? Object.assign({ on: o.cfg && o.cfg.on, pending: (o.items || []).length }, o.st) : { missing: true }; },
  };
})();
