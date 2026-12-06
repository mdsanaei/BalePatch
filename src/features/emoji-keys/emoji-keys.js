// Feature: Bale's emoji panel from the keyboard (owner, 2026-12-01: «موقع تایپ در باکس پیام، میخواهم بدون موس، باکس
// مربوط به اموجی رو باز کنم و باز با کیبرد بین اموجی‌ها حرکت و انتخاب کنم»).
// Alt+E opens the panel (emoji-main.js runs Bale's own opener) and starts emoji mode; the focus and caret stay in the
// message box all along. The emoji tab of Bale's panel is emoji-mart v5 (`em-emoji-picker`, an open shadow root) whose
// search box already moves a selection with the arrows and picks it with Enter (handleSearchKeyDown) and scrolls rows
// into being itself; so in emoji mode the real key is cancelled at the window and the same key is sent to that search
// box. Enter inserts at the caret (Bale's onSelectEmoji puts it at the selection when that is in the box) and closes;
// Shift+Enter inserts and keeps the panel; letters and Backspace type into the panel's search (by e.code, so a Persian
// layout still searches emoji-mart's English names); Esc clears the search, then closes; Alt+E again closes.
// Counters: BP.emojiKeys.stats() → features-diag ek*.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.emojiKeys) return;
  const st = { opens: 0, noPanel: 0, noPicker: 0, moves: 0, inserts: 0, keeps: 0, searches: 0, closes: 0, tabSwitch: 0, retries: 0, waitMs: 0, lastWhy: '' };
  let starting = false;
  let on = false;
  let hint = null;
  let query = '';
  let sending = false;

  function ask(cmd) {
    let out = null;
    const f = (e) => { try { out = JSON.parse(e.detail || '{}'); } catch (_) { out = null; } };
    document.addEventListener('balepatch:emoji-state', f);
    document.dispatchEvent(new CustomEvent('balepatch:emoji', { detail: JSON.stringify({ cmd }) }));
    document.removeEventListener('balepatch:emoji-state', f);
    return out;
  }
  const shown = (el) => !!el && !el.hidden && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0;
  const panel = () => { const p = document.querySelector('[data-testid="picker-panel"]'); return shown(p) ? p : null; };
  const picker = () => { const p = panel(); const e = p && p.querySelector('em-emoji-picker'); return e && e.shadowRoot ? e : null; };
  const search = () => { const e = picker(); return e && e.shadowRoot.querySelector('input[type="search"], input.search'); };
  const box = () => [...document.querySelectorAll('#editable-message-text, #main-message-input')].find((b) => b.getClientRects().length) || null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // A clearer mark than emoji-mart's faint hover tint, put inside its shadow root.
  function styleShadow(e) {
    if (!e || !e.shadowRoot || e.shadowRoot.querySelector('style[data-bp-ek]')) return;
    const s = document.createElement('style');
    s.setAttribute('data-bp-ek', '');
    s.textContent = 'button[aria-selected]{outline:2px solid #00b894 !important;outline-offset:-2px;border-radius:10px;background:rgba(0,184,148,.18) !important}';
    e.shadowRoot.append(s);
  }

  // Owner, 2026-12-01: «دکمه ALT+E کار نکرد» (cause on the real page unknown). The wait is now 9 s (Bale's emoji-mart
  // draws nothing until its emoji data is fetched), a toast says it is loading after a second, a panel that did not
  // appear is asked for again by the events React reads (open2) and then by a plain click, and the emoji tab is chosen
  // when another tab shows; every failure toast names its reason.
  async function start() {
    if (starting) return;
    const b = box();
    if (!b) { BP.toast('اول یک گفت‌وگو را باز کنید'); st.lastWhy = 'no-box'; return; }
    starting = true;
    const t0 = Date.now();
    try {
      if (!panel()) {
        const r = ask('open');
        if (!r || r.res !== 'ok') { BP.toast(`دکمهٔ اموجی بله پیدا نشد (${(r && r.res) || 'no-answer'})`); st.noPanel += 1; st.lastWhy = (r && r.res) || 'no-answer'; return; }
      }
      let told = false;
      for (let i = 0; i < 90 && !(picker() && search()); i++) {
        await wait(100);
        if (!panel() && (i === 9 || i === 20)) { ask(i === 9 ? 'open2' : 'click'); st.retries += 1; }
        if ((i === 6 || i === 25 || i === 50) && panel() && !picker()) {
          // Another tab (stickers, gif) is active: the emoji tab is the first title in the panel's foot.
          const t = panel().querySelector('[data-sentry-component="PickerTabTitle"]');
          if (t && !/Selected/i.test(t.className) && i === 6) { t.click(); st.tabSwitch += 1; }
          else if (t && i > 6) { t.click(); st.tabSwitch += 1; }
        }
        if (!told && i === 12) { told = true; BP.toast('پنل اموجی در حال آماده شدن…', 2500); }
      }
      st.waitMs = Date.now() - t0;
      if (!picker() || !search()) {
        const why = !panel() ? 'no-panel' : !picker() ? 'no-picker' : 'no-search';
        BP.toast(`پنل اموجی آماده نشد (${why})`, 3000); st.noPicker += 1; st.lastWhy = why; return;
      }
    } finally { starting = false; }
    styleShadow(picker());
    on = true;
    query = '';
    setQuery('');
    st.opens += 1;
    st.lastWhy = 'ok';
    const bx = box();
    if (bx && document.activeElement !== bx) bx.focus();
    // First mark on the first emoji, as emoji-mart's ArrowDown from an empty search does.
    if (!picker().shadowRoot.querySelector('button[aria-selected]')) send('ArrowDown');
    drawHint();
  }
  function stop(close) {
    if (!on) return;
    on = false;
    if (hint) { hint.remove(); hint = null; }
    if (close && panel()) { ask('close'); st.closes += 1; }
    refocus();
    // Closing pops a history entry; if the page redraws the box on that, the focus falls to <body>: give it back, caret at the end.
    setTimeout(refocus, 150);
    setTimeout(refocus, 450);
  }
  function refocus() {
    const b = box();
    if (!b || document.activeElement === b) return;
    const a = document.activeElement;
    if (a && a !== document.body && a.matches('input, textarea, [contenteditable="true"]')) return;
    b.focus();
    try { const r = document.createRange(); r.selectNodeContents(b); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch (_) { /* a textarea */ }
  }

  function send(key) {
    const s = search();
    if (!s) return false;
    const code = { ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', Enter: 'Enter', Escape: 'Escape' }[key] || '';
    // Not composed, and marked: the copy must stay inside emoji-mart's shadow root and never reach our own window
    // listener (it did once: each copy was caught and copied again, endlessly).
    sending = true;
    try { s.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, composed: false })); } finally { sending = false; }
    return true;
  }
  function setQuery(q) {
    const s = search();
    if (!s) return;
    s.value = q;
    s.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    drawHint();
  }

  function drawHint() {
    if (!on) return;
    const p = panel();
    if (!p) return;
    if (!hint || !hint.isConnected) {
      hint = BP.el('div', { class: 'bp-ui bp-ek-hint', dir: 'rtl', role: 'status' });
      document.body.append(hint);
    }
    hint.replaceChildren(
      BP.el('span', { class: 'bp-ek-q', text: query ? `جستجو: ${query}` : 'اموجی با صفحه‌کلید' }),
      BP.el('span', { text: '←↑→↓ حرکت · Enter درج · Shift+Enter درج و ماندن · حروف: جستجو · Esc بستن' }),
    );
    const r = p.getBoundingClientRect();
    const half = hint.offsetWidth / 2;
    hint.style.left = Math.round(Math.min(innerWidth - half - 6, Math.max(half + 6, r.left + r.width / 2))) + 'px';
    hint.style.top = Math.max(6, Math.round(r.top - 34)) + 'px';
  }

  // Latin letters by key position, so a Persian layout still searches emoji-mart's English names.
  function letterOf(e) {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
    if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
    if (e.code === 'Space') return ' ';
    if (e.code === 'Minus') return '-';
    return '';
  }

  window.addEventListener('keydown', (e) => {
    if (sending) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyE') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (on) stop(true);
      else start();
      return;
    }
    if (!on) return;
    if (!panel()) { stop(false); return; }
    const k = e.key;
    const kill = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.ctrlKey || e.metaKey || e.altKey) { if (k !== 'Control' && k !== 'Alt' && k !== 'Meta') stop(false); return; }
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') { kill(); send(k); st.moves += 1; return; }
    if (k === 'PageUp' || k === 'PageDown') { kill(); for (let i = 0; i < 4; i++) send(k === 'PageUp' ? 'ArrowUp' : 'ArrowDown'); st.moves += 1; return; }
    if (k === 'Enter') {
      kill();
      const sel = picker() && picker().shadowRoot.querySelector('button[aria-selected]');
      if (!sel) { send('ArrowDown'); return; }
      send('Enter');
      st.inserts += 1;
      if (e.shiftKey) { st.keeps += 1; return; }
      setTimeout(() => stop(true), 30);
      return;
    }
    if (k === 'Escape') {
      kill();
      if (query) { query = ''; setQuery(''); return; }
      stop(true);
      return;
    }
    if (k === 'Backspace') { kill(); if (query) { query = query.slice(0, -1); setQuery(query); st.searches += 1; } return; }
    if (k === 'Tab') { kill(); return; }
    const ch = letterOf(e);
    if (ch && !(ch === ' ' && !query)) { kill(); query += ch; setQuery(query); st.searches += 1; return; }
    if (k.length === 1) { kill(); }
  }, true);

  // The panel closed some other way (the mouse, sending): end the mode.
  setInterval(() => { if (on && !panel()) stop(false); else if (on) drawHint(); }, 400);
  BP.onUrlChange(() => stop(false));

  BP.emojiKeys = { start, stop: () => stop(true), isOn: () => on, stats: () => { const r = ask('status') || {}; return Object.assign({ on, panel: !!panel(), picker: !!picker(), main: r.st || null, btnProps: r.hover ? 'hover' : r.click ? 'click' : r.props ? 'other' : r.button ? 'no-props' : 'none' }, st); } };
})();
