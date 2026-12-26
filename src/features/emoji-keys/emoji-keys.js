// Feature: Bale's emoji panel from the keyboard (owner, 2026-12-01: «موقع تایپ در باکس پیام، میخواهم بدون موس، باکس
// مربوط به اموجی رو باز کنم و باز با کیبرد بین اموجی‌ها حرکت و انتخاب کنم»).
// Alt+E opens the panel (emoji-main.js runs Bale's own opener) and starts emoji mode; the focus and caret stay in the
// message box all along. The emoji tab of Bale's panel is emoji-mart v5 (`em-emoji-picker`, an open shadow root, Preact)
// whose search box already moves a selection with the arrows and picks it with Enter (handleSearchKeyDown → navigate)
// and scrolls rows into being itself; so in emoji mode the real key is cancelled at the window and the same key is sent
// to that search box. Enter inserts at the caret (Bale's onSelectEmoji puts it at the selection when that is in the box)
// and keeps the panel open (owner, 2026-12-09: «باید بمونه تا خودم ببندم»); Shift+Enter inserts and closes; Esc clears
// the search, then closes; Alt+E again closes.
// Search (owner, 2026-12-09: a Persian layout typed «okni», Ctrl+Backspace did nothing, the box did not look focused,
// and after a click into it ↑/↓ did nothing): Bale's emoji data has Persian keywords (1587 of 1846 emoji), so the search
// zone puts the real focus in emoji-mart's search box and leaves typing, Ctrl+Backspace and the caret to it; a letter
// or Backspace in another zone moves the focus there before the key lands, and a click into the box enters the zone.
// Only ↑ (tabs), ↓ (results), Enter and Esc are taken there. The message box's selection is kept (selectionchange) and
// put back before an emoji is inserted, so it still lands at the caret.
// Zones (owner, 2026-12-09): ↑ on the first row of emoji goes to the search box, ↑ there to the category tabs (←/→ move
// between them and scroll to that category, Enter or ↓↓ goes into it), ↑ there to the message box (typing works as
// usual; ↓ comes back to the tabs while the panel is open). ←/→ follow the screen: emoji-mart moves by index, and in
// Bale's right-to-left panel the next index lies to the left, so they are swapped when the row runs right to left.
// emoji-mart's navigate() reads this.state.pos, which Preact updates only at its next render, so keys sent one after
// another wait a task between them (run/tick).
// Counters: BP.emojiKeys.stats() → features-diag ek*.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.emojiKeys) return;
  const st = { opens: 0, noPanel: 0, noPicker: 0, moves: 0, inserts: 0, keeps: 0, searches: 0, closes: 0, tabSwitch: 0, retries: 0, waitMs: 0, lastWhy: '' };
  let starting = false;
  let on = false;
  let hint = null;
  let sending = false;
  let savedRange = null;
  let zone = 'grid'; // grid | search | tabs | box
  let tabIdx = 0;
  let lastCat = -1;
  let chain = Promise.resolve();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const run = (fn) => { chain = chain.then(fn).catch(() => {}); return chain; };

  function ask(cmd) {
    let out = null;
    const f = (e) => { try { out = JSON.parse(e.detail || '{}'); } catch (_) { out = null; } };
    document.addEventListener('balepatch:emoji-state', f);
    document.dispatchEvent(new CustomEvent('balepatch:emoji', { detail: JSON.stringify({ cmd }) }));
    document.removeEventListener('balepatch:emoji-state', f);
    return out;
  }
  // Below 992px Bale never sets hidden/inert on the closed panel: Picker.tsx keeps it in the page and its CSS hides it
  // with `visibility:hidden; z-index:-1; transform:translateY(100%)` until the class `active` makes it visible (owner,
  // 2026-12-09, window 753px: the closed panel was taken for an open one, so Alt+E never pressed Bale's button).
  const shown = (el) => !!el && !el.hidden && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const panel = () => { const p = document.querySelector('[data-testid="picker-panel"]'); return shown(p) ? p : null; };
  const picker = () => { const p = panel(); const e = p && p.querySelector('em-emoji-picker'); return e && e.shadowRoot ? e : null; };
  const search = () => { const e = picker(); return e && e.shadowRoot.querySelector('input[type="search"], input.search'); };
  const box = () => [...document.querySelectorAll('#editable-message-text, #main-message-input')].find((b) => b.getClientRects().length) || null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shadow = () => { const e = picker(); return e ? e.shadowRoot : null; };
  const q = () => { const s = search(); return s ? s.value : ''; };
  const searchFocused = () => { const r = shadow(); const s = search(); return !!s && !!r && r.activeElement === s; };
  // The message box's caret, kept while the focus visits the emoji search box.
  function saveBox() {
    const b = box();
    const sel = getSelection();
    if (b && sel.rangeCount && b.contains(sel.getRangeAt(0).startContainer)) savedRange = sel.getRangeAt(0).cloneRange();
  }
  function restoreBox() {
    const b = box();
    if (!b || document.activeElement === b) return;
    b.focus();
    try {
      const sel = getSelection();
      let r = savedRange && b.contains(savedRange.startContainer) ? savedRange : null;
      if (!r) { r = document.createRange(); r.selectNodeContents(b); r.collapse(false); }
      sel.removeAllRanges(); sel.addRange(r);
    } catch (_) { /* a textarea */ }
  }
  // emoji-mart marks both the current category tab (nav#nav) and the keyboard's emoji with aria-selected.
  const inNav = (b) => !!b.closest('nav');
  const selEmoji = () => { const r = shadow(); return r ? [...r.querySelectorAll('button[aria-selected]')].find((b) => !inNav(b)) || null : null; };
  const emojiButtons = () => { const r = shadow(); return r ? [...r.querySelectorAll('.category button')] : []; };
  const tabs = () => { const r = shadow(); return r ? [...r.querySelectorAll('nav button')].filter((b) => b.getClientRects().length) : []; };
  // True when the row runs right to left on screen (Bale's panel is rtl, so emoji-mart's "next" is to the left).
  function rtlRow() {
    const s = selEmoji() || emojiButtons()[0];
    const row = s && s.parentElement;
    const b = row ? [...row.children].filter((x) => x.tagName === 'BUTTON') : [];
    if (b.length >= 2) return b[1].getBoundingClientRect().left < b[0].getBoundingClientRect().left;
    const r = shadow();
    const d = r && r.querySelector('[dir]');
    return d ? d.getAttribute('dir') === 'rtl' : getComputedStyle(picker() || document.body).direction === 'rtl';
  }
  // No drawn emoji lies above the selected one: it is on the first row (of the grid or of the search results).
  function onFirstRow(s) {
    const top = s.getBoundingClientRect().top;
    return !emojiButtons().some((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.top < top - 4; });
  }

  // Clearer marks than emoji-mart's faint hover tint, put inside its shadow root: the emoji (only while the emoji zone is
  // active), the search box and the category tab of their zones. Zone and tab are attributes we set (setZone).
  function styleShadow(e) {
    if (!e || !e.shadowRoot || e.shadowRoot.querySelector('style[data-bp-ek]')) return;
    const s = document.createElement('style');
    s.setAttribute('data-bp-ek', '');
    s.textContent = ':host([data-bp-ek-zone="grid"]) .category button[aria-selected]{outline:2px solid #00b894 !important;outline-offset:-2px;border-radius:10px;background:rgba(0,184,148,.18) !important}'
      + 'nav button[data-bp-ek-tab]{outline:2px solid #00b894 !important;outline-offset:-2px;border-radius:10px;background:rgba(0,184,148,.18) !important}';
    e.shadowRoot.append(s);
  }
  function marks() {
    const e = picker();
    if (!e) return;
    styleShadow(e);
    if (on) e.setAttribute('data-bp-ek-zone', zone); else e.removeAttribute('data-bp-ek-zone');
    const t = tabs();
    t.forEach((b, i) => b.toggleAttribute('data-bp-ek-tab', on && zone === 'tabs' && i === tabIdx));
  }
  function setZone(z) {
    zone = z;
    if (z === 'tabs') { const t = tabs(); const cur = t.findIndex((b) => b.hasAttribute('aria-selected')); if (tabIdx < 0 || tabIdx >= t.length || cur >= 0) tabIdx = Math.max(0, cur); }
    if (z === 'search') {
      const s = search();
      if (s && !searchFocused()) {
        // Owner, 2026-12-09: after ←/→ on the tabs, ↓ to the search box showed the first category again (cause on the
        // real page unknown, presumably the list scrolled back to the top). Focus without scrolling, put the list's
        // scroll back, and if the chosen tab is still not the current one, choose it again.
        const sc = shadow() && shadow().querySelector('.scroll');
        const top = sc ? sc.scrollTop : 0;
        const keep = lastCat;
        saveBox();
        s.focus({ preventScroll: true });
        try { s.setSelectionRange(s.value.length, s.value.length); } catch (_) { /* not a text input */ }
        const fix = () => {
          if (zone !== 'search' || q()) return;
          if (sc && sc.isConnected && Math.abs(sc.scrollTop - top) > 1) { sc.scrollTop = top; st.scrollKept = (st.scrollKept || 0) + 1; }
          const t = tabs();
          if (keep >= 0 && t[keep] && !t[keep].hasAttribute('aria-selected')) { t[keep].click(); st.tabKept = (st.tabKept || 0) + 1; }
        };
        fix();
        requestAnimationFrame(fix);
        setTimeout(fix, 150);
      }
    } else restoreBox();
    marks();
    drawHint();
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
    pinSearch();
    on = true;
    zone = 'grid';
    lastCat = -1;
    setQuery('');
    st.opens += 1;
    st.lastWhy = 'ok';
    const bx = box();
    if (bx && document.activeElement !== bx) bx.focus();
    saveBox();
    // First mark on the first emoji, as emoji-mart's ArrowDown from an empty search does.
    if (!selEmoji()) send('ArrowDown');
    marks();
    drawHint();
  }
  function stop(close) {
    if (!on) return;
    if (searchFocused()) restoreBox();
    on = false;
    marks();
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
    try { s.setSelectionRange(s.value.length, s.value.length); } catch (_) { /* not a text input */ }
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
    const HELP = {
      grid: '←↑→↓ حرکت · Enter درج · Shift+Enter درج و بستن · حروف: جستجو · Esc بستن',
      search: 'جستجو (فارسی یا انگلیسی) · ↓ نتیجه‌ها · Enter درج اولی · ↑ دسته‌ها · Esc پاک کردن، بستن',
      tabs: '←→ دسته · Enter یا ↓ رفتن به آن · ↑ باکس پیام · Esc بستن',
      box: 'باکس پیام · ↓ برگشت به دسته‌ها · Esc بستن پنل',
    };
    hint.replaceChildren(
      BP.el('span', { class: 'bp-ek-q', text: q() ? `جستجو: ${q()}` : zone === 'box' ? 'باکس پیام' : 'اموجی با صفحه‌کلید' }),
      BP.el('span', { text: HELP[zone] || HELP.grid }),
    );
    // Above both the panel and the message box (owner, 2026-12-09: below 992px the panel sits under the message box,
    // so a pill above the panel lay on the box). From 992px up the panel floats above the box, so it is the higher one.
    const r = p.getBoundingClientRect();
    const f = document.getElementById('chat_footer');
    const fr = f && f.getClientRects().length ? f.getBoundingClientRect() : null;
    const top = Math.min(r.top, fr && fr.bottom > r.top - 40 ? fr.top : r.top);
    const half = hint.offsetWidth / 2;
    hint.style.left = Math.round(Math.min(innerWidth - half - 6, Math.max(half + 6, r.left + r.width / 2))) + 'px';
    hint.style.top = Math.max(6, Math.round(top - hint.offsetHeight - 8)) + 'px';
  }

  // Into the emoji grid: at the first emoji of the category last chosen on the tabs, else where the mark already is,
  // else at the first emoji. Rows carry their grid index in data-index (emoji-mart renderCategories); categories are in
  // the same order as the tabs.
  async function gridAt(i) {
    // Owner, 2026-12-09: after choosing a tab, ↓ from the search box landed in «اموجی‌های اخیر». Stepping there with
    // ↓ from row 0 breaks off: emoji-mart draws a row's emoji only after its IntersectionObserver has seen the row near
    // the view (visibleRows, asynchronous), so a freshly reached row has no buttons yet and the selection reads as
    // none. Instead the category's tab is chosen (it scrolls there), its first row is awaited and its first emoji gets
    // a mouseenter: emoji-mart's handleEmojiOver sets `pos` to that emoji (ignored for 100 ms after a key, hence the
    // wait), and the arrows go on from there. Categories are `.category[data-id]` in the tabs' order (search results
    // have no data-id).
    const catNow = () => { const r = shadow(); return r && [...r.querySelectorAll('.category[data-id]')][i]; };
    if (!catNow()) return;
    const firstRow = () => {
      const cat = catNow(); // found again each time: a redraw may replace it
      const rows = cat ? [...cat.querySelectorAll('[data-index]')] : [];
      if (!rows.length) return null;
      const min = Math.min(...rows.map((x) => parseInt(x.getAttribute('data-index'), 10)));
      return rows.find((x) => parseInt(x.getAttribute('data-index'), 10) === min) || null;
    };
    const firstBtn = () => { const rw = firstRow(); return rw && rw.querySelector('button'); };
    const t0 = tabs()[i];
    if (t0) t0.click();
    let b = null;
    for (let g = 0; g < 30 && !(b = firstBtn()); g++) await wait(30);
    if (b) {
      await wait(130);
      b = firstBtn();
      if (b) {
        b.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, cancelable: false, view: window }));
        b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: false, view: window }));
        for (let g = 0; g < 10; g++) { await tick(); if (selEmoji() === firstBtn()) { st.hoverPick = (st.hoverPick || 0) + 1; return; } }
      }
    }
    // Fallback: step there with the keys, waiting for each reached row to be drawn.
    st.stepPick = (st.stepPick || 0) + 1;
    const rw = firstRow();
    const t = rw ? parseInt(rw.getAttribute('data-index'), 10) : NaN;
    if (Number.isNaN(t)) return;
    const curRow = () => { const p = e1Pos(); return p; };
    if (!selEmoji()) { send('ArrowDown'); await tick(); }
    for (let g = 0; g < 600; g++) {
      let c = curRow();
      for (let w = 0; w < 10 && Number.isNaN(c); w++) { await wait(30); c = curRow(); }
      if (Number.isNaN(c) || c === t) break;
      send(c < t ? 'ArrowDown' : 'ArrowUp'); await tick();
    }
    for (let g = 0; g < 20; g++) { const sb = selEmoji(); if (!sb || sb === sb.parentElement.querySelector('button')) break; send('ArrowLeft'); await tick(); }
  }
  // The selected emoji's row index, NaN while none is drawn.
  function e1Pos() { const sb = selEmoji(); const rw = sb && sb.closest('[data-index]'); return rw ? parseInt(rw.getAttribute('data-index'), 10) : NaN; }
  function enterGrid() {
    const cat = lastCat;
    lastCat = -1;
    setZone('grid');
    run(async () => {
      if (cat >= 0 && !q()) await gridAt(cat);
      else if (!selEmoji()) { send('ArrowDown'); await tick(); }
      marks();
    });
  }
  function insert(close) {
    run(async () => {
      if (!selEmoji()) { send('ArrowDown'); await tick(); if (zone !== 'grid') setZone('grid'); return; }
      // Bale's onSelectEmoji inserts at the selection when it lies in the message box, else at its end.
      restoreBox();
      send('Enter');
      st.inserts += 1;
      if (!close) { st.keeps += 1; if (zone !== 'grid') setZone('grid'); return; }
      await wait(30);
      stop(true);
    });
  }
  function moveTab(dir) {
    const t = tabs();
    if (!t.length) return;
    // dir −1 = to the left on screen, +1 = to the right.
    const order = t.map((b, i) => [i, b.getBoundingClientRect().left]).sort((x, y) => x[1] - y[1]).map((x) => x[0]);
    const at = Math.max(0, order.indexOf(tabIdx));
    const next = order[Math.min(order.length - 1, Math.max(0, at + dir))];
    if (next === tabIdx && order.indexOf(tabIdx) !== -1) { marks(); return; }
    tabIdx = next;
    if (q()) setQuery('');
    t[tabIdx].click();
    lastCat = tabIdx;
    st.tabMoves = (st.tabMoves || 0) + 1;
    marks();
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
    const mods = e.ctrlKey || e.metaKey || e.altKey;
    // The message box: everything is the box's (typing, caret, Enter sends), except ↓ back to the tabs and Esc.
    if (zone === 'box') {
      if (k === 'ArrowDown' && !mods && !e.shiftKey) { kill(); setZone('tabs'); return; }
      if (k === 'Escape' && !mods) { kill(); stop(true); }
      return;
    }
    // The search box has the real focus: typing in any layout, Ctrl+Backspace, the caret and paste are its own.
    if (zone === 'search') {
      if (!mods && !e.shiftKey && k === 'ArrowUp') { kill(); setZone('tabs'); return; }
      if (!mods && !e.shiftKey && k === 'ArrowDown') { kill(); enterGrid(); return; }
      if (!mods && k === 'Enter') { kill(); if (q().trim()) insert(e.shiftKey); else enterGrid(); return; }
      if (!mods && k === 'Escape') { kill(); if (q()) setQuery(''); else stop(true); return; }
      if (k === 'Tab' || k === 'PageUp' || k === 'PageDown') { kill(); return; }
      const s = search();
      if (s && !searchFocused()) s.focus();
      if (k.length === 1 || k === 'Backspace' || k === 'Delete') st.searches += 1;
      return;
    }
    if (mods) { if (k !== 'Control' && k !== 'Alt' && k !== 'Meta') stop(false); return; }
    if (k === 'Escape') {
      kill();
      if (q()) { setQuery(''); return; }
      stop(true);
      return;
    }
    if (zone === 'tabs') {
      if (k === 'ArrowLeft' || k === 'ArrowRight') { kill(); moveTab(k === 'ArrowLeft' ? -1 : 1); return; }
      if (k === 'ArrowUp') { kill(); setZone('box'); return; }
      if (k === 'ArrowDown') { kill(); setZone('search'); return; }
      if (k === 'Enter') { kill(); lastCat = tabIdx; enterGrid(); return; }
    } else {
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        kill();
        const flip = rtlRow();
        const logical = (k === 'ArrowLeft') !== flip ? 'ArrowLeft' : 'ArrowRight';
        run(async () => { send(logical); await tick(); });
        st.moves += 1;
        return;
      }
      if (k === 'ArrowUp') {
        kill();
        run(async () => {
          const s = selEmoji();
          if (!s || onFirstRow(s)) { setZone('search'); return; }
          send('ArrowUp'); await tick();
        });
        st.moves += 1;
        return;
      }
      if (k === 'ArrowDown') { kill(); run(async () => { send('ArrowDown'); await tick(); }); st.moves += 1; return; }
      if (k === 'PageUp' || k === 'PageDown') {
        kill();
        run(async () => { for (let i = 0; i < 4; i++) { send(k === 'PageUp' ? 'ArrowUp' : 'ArrowDown'); await tick(); } });
        st.moves += 1;
        return;
      }
      if (k === 'Enter') { kill(); insert(e.shiftKey); return; }
    }
    if (k === 'Tab' || (k === ' ' && !q())) { kill(); return; }
    // A letter (any layout) or Backspace: the focus moves to the search box now, and the key lands there.
    if (k.length === 1 || k === 'Backspace') { setZone('search'); st.searches += 1; return; }
  }, true);

  // A click into the search box enters its zone; a click into the message box while searching goes to the box zone.
  document.addEventListener('focusin', (e) => {
    if (!on) return;
    const t = e.composedPath()[0];
    const s = search();
    if (s && t === s) { if (zone !== 'search') { zone = 'search'; marks(); drawHint(); } return; }
    const b = box();
    if (zone === 'search' && b && (t === b || b.contains(t))) { zone = 'box'; marks(); drawHint(); }
  }, true);
  document.addEventListener('selectionchange', () => { if (on) saveBox(); });
  document.addEventListener('input', (e) => { if (on && e.composedPath()[0] === search()) drawHint(); }, true);

  // The search box stays in view whatever the category (owner, 2026-12-09: «جعبه جستجو همیشه نمایش داده بشه»). Bale
  // gives emoji-mart searchPosition "static", which draws the search box as the first child of the scrolling list
  // (`.scroll > div > div` holding `.spacer` and `.flex > .search > input`), so any category but the first scrolls it
  // away. It is taken out of the scroll by position:absolute: emoji-mart's #root is position:relative and `.scroll` is
  // not positioned, so the box neither scrolls nor is clipped; the list gets a top margin as tall as the box, so
  // emoji-mart's own scrolling and its IntersectionObserver for the current tab (root = .scroll) are unchanged.
  // Applied to the panel whenever it is shown, opened by the mouse too.
  function pinSearch() {
    const e = picker();
    const r = e && e.shadowRoot;
    const s = r && search();
    if (!s) return;
    const sc = r.querySelector('.scroll');
    const wrap = s.closest('.flex') && s.closest('.flex').parentElement;
    if (!sc || !wrap || wrap.parentElement !== sc.firstElementChild) return; // not the "static" layout
    if (!r.querySelector('style[data-bp-ek-pin]')) {
      const st2 = document.createElement('style');
      st2.setAttribute('data-bp-ek-pin', '');
      st2.textContent = '[data-bp-ek-pin]{position:absolute !important;left:0;right:0;top:var(--bp-ek-top,0px);z-index:2;padding:0 var(--padding,12px) 6px;background-color:rgb(var(--em-rgb-background,255,255,255))}'
        + '.scroll[data-bp-ek-room]{margin-top:var(--bp-ek-h,0px) !important}';
      r.append(st2);
    }
    if (!wrap.hasAttribute('data-bp-ek-pin')) wrap.setAttribute('data-bp-ek-pin', '');
    if (!sc.hasAttribute('data-bp-ek-room')) sc.setAttribute('data-bp-ek-room', '');
    const root = sc.offsetParent || e;
    const mt = parseFloat(getComputedStyle(sc).marginTop) || 0;
    const top = Math.round(sc.getBoundingClientRect().top - root.getBoundingClientRect().top - mt);
    const h = Math.round(wrap.offsetHeight);
    if (e.style.getPropertyValue('--bp-ek-top') !== top + 'px') e.style.setProperty('--bp-ek-top', top + 'px');
    if (e.style.getPropertyValue('--bp-ek-h') !== h + 'px') e.style.setProperty('--bp-ek-h', h + 'px');
    st.pinned = (st.pinned || 0) + (wrap.dataset.bpEkSeen ? 0 : 1);
    wrap.dataset.bpEkSeen = '1';
  }
  setInterval(() => { if (panel()) pinSearch(); }, 300);
  BP.onDomChange(() => { if (panel()) pinSearch(); });

  // The panel closed some other way (the mouse, sending): end the mode.
  setInterval(() => { if (on && !panel()) stop(false); else if (on) { marks(); drawHint(); } }, 400);
  BP.onUrlChange(() => stop(false));

  BP.emojiKeys = { start, stop: () => stop(true), isOn: () => on, stats: () => { const r = ask('status') || {}; return Object.assign({ on, zone, panel: !!panel(), picker: !!picker(), main: r.st || null, btnProps: r.hover ? 'hover' : r.click ? 'click' : r.props ? 'other' : r.button ? 'no-props' : 'none' }, st); } };
})();
