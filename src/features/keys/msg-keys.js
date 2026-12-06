// Feature: message mode (owner, 2026-11-19, the mouse-free path). In an open chat Alt+↑ marks the lowest message in
// view and gives the arrows to the messages: ↑/↓ move the mark (scrolling the list, and loading older messages when the
// top is reached), Home/End go to the first/last drawn message (Home again, or Ctrl+Home, to the chat's very first
// message, Ctrl+End to the newest), Enter, Space or the context-menu key open Bale's menu
// for it (then menu-keys.js takes the keys), and a letter does one thing at once through that menu: R reply, F forward,
// C copy, E edit, D delete, P pin, S select, L like, M to personal space, T task, N note, Y reminder, U unread from
// here (BP.menuKeys.ACTIONS). In Bale's select mode Space or Enter ticks the marked message instead. Esc, a click, a
// chat change or the message box getting the focus ends the mode; any other typed character goes to the message box.
// The mark is data-bp-kbd="msg" on the message-item, drawn by keys.css. It follows the message's data-date, since
// Bale redraws message elements.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.msgKeysReady) return;
  BP.msgKeysReady = true;

  const MSG = '.message-item';
  const stats = { starts: 0, moves: 0, loads: 0, menus: 0, actions: 0, ticks: 0, exits: 0, noMsgs: 0, typed: 0, firsts: 0, selects: 0, noTick: 0 };
  let on = false;
  let selDate = null;
  let selEl = null;

  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const editable = (n) => !!(n && n.nodeType === 1 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
  const dateOf = (m) => m.getAttribute('data-date');
  const msgs = () => Array.from(document.querySelectorAll(MSG)).filter((m) => visible(m) && !m.closest('.bp-ui'));
  const bubble = (m) => m.querySelector('.message-block') || m;
  const inSelect = () => !!document.querySelector('[data-sentry-component="SelectedModeBarFC"], [data-sentry-component="SelectedModeBar"]');

  function current(list) {
    if (selDate) { const m = list.find((x) => dateOf(x) === selDate); if (m) return m; }
    if (selEl && selEl.isConnected && list.includes(selEl)) return selEl;
    return null;
  }
  function mark() {
    const want = on ? current(msgs()) : null;
    for (const n of document.querySelectorAll('[data-bp-kbd="msg"]')) if (n !== want) n.removeAttribute('data-bp-kbd');
    if (want && want.getAttribute('data-bp-kbd') !== 'msg') want.setAttribute('data-bp-kbd', 'msg');
  }
  function select(m) { selDate = dateOf(m); selEl = m; mark(); }

  function scroller(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  // Bring a message into view by its list's own scrollTop (scrollIntoView also moves Bale's frame; see 0.4.4).
  function reveal(m) {
    const sc = scroller(m);
    if (!sc) return;
    const a = sc.getBoundingClientRect(), b = m.getBoundingClientRect(), pad = 12;
    if (b.height > a.height - 2 * pad) { sc.scrollTop += b.top - (a.top + pad); return; }
    if (b.top < a.top + pad) sc.scrollTop -= a.top + pad - b.top;
    else if (b.bottom > a.bottom - pad) sc.scrollTop += b.bottom - (a.bottom - pad);
  }
  function lowestInView(list) {
    const sc = scroller(list[list.length - 1]);
    const a = sc ? sc.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i].getBoundingClientRect();
      if (b.top < a.bottom - 8 && b.bottom > a.top + 8) return list[i];
    }
    return list[list.length - 1];
  }
  function composer() {
    for (const sel of ['#editable-message-text', '#main-message-input']) {
      const b = document.querySelector(sel);
      if (b && visible(b)) return b;
    }
    return null;
  }
  function focusComposer() {
    const box = composer();
    if (!box) return;
    try {
      box.focus({ preventScroll: true });
      const r = document.createRange();
      r.selectNodeContents(box);
      r.collapse(false);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch (_) { /* the box is gone */ }
  }

  function start() {
    if (!BP.chatKey || !BP.chatKey()) return false;
    const list = msgs();
    if (!list.length) { stats.noMsgs += 1; BP.toast('پیامی روی صفحه نیست'); return false; }
    stats.starts += 1;
    on = true;
    if (editable(document.activeElement)) document.activeElement.blur();
    const m = current(list) || lowestInView(list);
    select(m);
    reveal(m);
    return true;
  }
  function stop(toComposer) {
    if (!on) return;
    on = false;
    stats.exits += 1;
    mark();
    if (toComposer) focusComposer();
  }

  function step(dir, tries) {
    const list = msgs();
    if (!list.length) return;
    let cur = current(list);
    if (!cur) { cur = lowestInView(list); select(cur); reveal(cur); return; }
    const next = list[list.indexOf(cur) + dir];
    if (next) { select(next); reveal(next); stats.moves += 1; return; }
    // Nothing drawn beyond the mark: scroll the list on, so Bale loads older messages (or draws the newer ones), and
    // look again.
    const sc = scroller(cur);
    if (!sc || (tries || 0) >= 6) return;
    const before = sc.scrollTop;
    sc.scrollTop += dir < 0 ? -400 : 400;
    if (sc.scrollTop === before && dir > 0) return; // at the newest message
    stats.loads += 1;
    setTimeout(() => step(dir, (tries || 0) + 1), 200);
  }
  // Home on the first drawn message (or Ctrl+Home) goes to the chat's very first message through Bale's own action
  // (chat-start.js) and marks it; Ctrl+End goes to the newest.
  function edge(dir, whole) {
    const list = msgs();
    if (!list.length) return;
    const cur = current(list);
    if (BP.chatStart && dir < 0 && (whole || cur === list[0])) {
      stats.firsts += 1;
      BP.chatStart.first().then(() => { if (!on) return; const l = msgs(); if (l.length) { select(l[0]); reveal(l[0]); } });
      return;
    }
    if (BP.chatStart && dir > 0 && whole) {
      BP.chatStart.last().then(() => setTimeout(() => { if (!on) return; const l = msgs(); if (l.length) { select(l[l.length - 1]); reveal(l[l.length - 1]); } }, 300));
      return;
    }
    const m = dir < 0 ? list[0] : list[list.length - 1];
    select(m);
    reveal(m);
    if (dir > 0) { const sc = scroller(m); if (sc) sc.scrollTop = sc.scrollHeight; }
  }

  function blockedByWindow() {
    const a = document.activeElement;
    if (a && a.closest && a.closest('.bp-ui')) return true;
    return !!Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).find((d) => visible(d) && !d.closest('.bp-ui'));
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    if (e.bpSynthetic) return; // BP.closeMenu's Esc is for Bale
    // Bale's menu is open: its keys are menu-keys.js's.
    if (BP.menuKeys && BP.menuKeys.isOpen()) return;
    const altUp = BP.altKey(e, 'ArrowUp');
    if (!on) {
      if (!altUp) return;
      if (blockedByWindow() || !BP.chatKey || !BP.chatKey()) return;
      // Bale's composer edits the last message on ↑; with Alt it must not.
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      start();
      return;
    }
    if (editable(document.activeElement) || blockedByWindow()) { stop(false); return; }
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const k = e.key;
    let used = true;
    if (altUp || BP.altKey(e, 'ArrowDown') || (plain && !e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown'))) {
      step(k === 'ArrowUp' ? -1 : 1);
    } else if (plain && (k === 'PageUp' || k === 'PageDown')) {
      for (let i = 0; i < 5; i++) step(k === 'PageUp' ? -1 : 1);
    } else if ((plain || (e.ctrlKey && !e.altKey && !e.metaKey)) && !e.shiftKey && (k === 'Home' || k === 'End')) {
      edge(k === 'Home' ? -1 : 1, e.ctrlKey);
    } else if (plain && k === 'Escape') {
      stop(true);
    } else if ((plain && (k === 'Enter' || k === ' ' || k === 'ContextMenu')) || (e.shiftKey && k === 'F10')) {
      const m = current(msgs());
      if (!m) { used = false; }
      else if (inSelect() && k !== 'ContextMenu' && k !== 'F10') {
        const t = m.querySelector(':scope > [role="checkbox"]');
        if (t) { t.click(); stats.ticks += 1; } else used = false;
      } else {
        stats.menus += 1;
        if (k === 'ContextMenu' || k === 'F10') swallowNativeMenu();
        BP.menuKeys.open(bubble(m), 'message');
      }
    } else if (plain && !e.shiftKey && e.code === 'KeyS') {
      // S: select. Bale's message menu has «انتخاب» only in Safari (and for an album's item): MessageMenu.tsx shows it
      // when `isSafari() || albumItem`, and in Chrome a missing item made act() close the menu with an Escape that left
      // the chat (owner, 2026-11-28). The item only calls the message's onCheckboxClicked, i.e. what a click on its
      // round tick does (it turns select mode on, then toggles), so S clicks that tick directly; in select mode S, like
      // Space, toggles the marked message.
      const m = current(msgs());
      if (!m) used = false;
      else {
        const t = m.querySelector(':scope > [role="checkbox"]');
        if (t) { t.click(); stats.ticks += 1; stats.selects += 1; }
        else { stats.actions += 1; stats.noTick += 1; BP.menuKeys.act(bubble(m), e.code); }
      }
    } else if (plain && !e.shiftKey && BP.menuKeys && BP.menuKeys.ACTIONS.some((a) => a.code === e.code)) {
      const m = current(msgs());
      if (!m) used = false;
      else { stats.actions += 1; BP.menuKeys.act(bubble(m), e.code); }
    } else if (plain && k && k.length === 1) {
      // Any other character: back to the message box, which receives it (the focus moves before the text is inserted).
      stats.typed += 1;
      stop(true);
      return;
    } else used = false;
    if (!used) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }, true);

  // The context-menu key also makes Chrome send a real contextmenu event to the focused element (the page's body),
  // which would draw the browser's own menu over Bale's.
  function swallowNativeMenu() {
    const until = Date.now() + 700;
    const h = (ev) => {
      if (Date.now() > until) { window.removeEventListener('contextmenu', h, true); return; }
      if (!ev.isTrusted) return;
      ev.preventDefault();
      ev.stopPropagation();
      window.removeEventListener('contextmenu', h, true);
    };
    window.addEventListener('contextmenu', h, true);
  }
  BP.swallowNativeMenu = swallowNativeMenu;

  window.addEventListener('pointerdown', (e) => {
    if (!on) return;
    if (e.target && e.target.closest && (e.target.closest('[aria-label="message-menu"]') || e.target.closest('.bp-ui'))) return;
    stop(false);
  }, true);
  document.addEventListener('focusin', (e) => { if (on && editable(e.target)) stop(false); }, true);
  BP.onUrlChange(() => stop(false));
  BP.onDomChange(() => { if (on || document.querySelector('[data-bp-kbd="msg"]')) mark(); });

  BP.msgKeys = { start, stop: () => stop(true), isOn: () => on, stats: () => ({ ...stats, on, marked: !!document.querySelector('[data-bp-kbd="msg"]') }) };
})();
