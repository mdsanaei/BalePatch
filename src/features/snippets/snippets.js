// Feature: ready-made texts (snippets) for the message box.
//  - Typing ; (or the Persian ؛) at the start of a word opens a list of saved texts filtered by what follows;
//    ↑ ↓ choose, Enter or Tab puts the text in place of ;name, Esc closes.
//  - Alt+S opens the same list with its own search box, wherever the cursor is in the message box.
//  - «ذخیرهٔ متن جعبه» at the bottom of the list saves what is in the box (or the selected part) under a name.
//  - The full list (add, edit, delete) is also in the extension's popup (the BalePatch icon in Chrome's toolbar).
// Saved in chrome.storage.local under 'snippets.items' = [{ id, name, text }]. A text written in Markdown is converted
// to Bale's format when inserted, as a paste would be.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.composeInsert || BP.snippetsReady) return;
  BP.snippetsReady = true;

  const KEY = 'snippets.items';
  const M = BP.mdToBale;
  let items = [];
  let pk = null; // picker state: { box, mode: 'inline'|'search', query, index, range, el, list, input }
  BP.storage.get(KEY, []).then((v) => { items = Array.isArray(v) ? v : []; });
  BP.storage.onChange(KEY, (v) => { items = Array.isArray(v) ? v : []; if (pk) render(); });
  const save = () => BP.storage.set(KEY, items);

  const norm = (s) => String(s || '').toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/‌/g, ' ').trim();
  function matches(q) {
    const n = norm(q);
    if (!n) return items.slice();
    const starts = items.filter((it) => norm(it.name).startsWith(n));
    const inName = items.filter((it) => !starts.includes(it) && norm(it.name).includes(n));
    const inText = items.filter((it) => !starts.includes(it) && !inName.includes(it) && norm(it.text).includes(n));
    return [...starts, ...inName, ...inText];
  }

  // The text between the start of the box and the caret, and the ;query right before the caret (if any).
  function trigger(box) {
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed || !box.contains(sel.anchorNode)) return null;
    const node = sel.anchorNode, off = sel.anchorOffset;
    if (node.nodeType !== 3) return null;
    const before = node.nodeValue.slice(0, off);
    const m = /(?:^|[\s‌(«"])([;؛])([^\s;؛]{0,30})$/.exec(before);
    if (!m) return null;
    // A ; that is not at the start of the text node may still be at the start of a word in the box.
    const start = off - m[2].length - 1;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, off);
    return { query: m[2], range };
  }

  // Put a saved text into the box: in place of the ;name being typed, or at the cursor.
  function insertSnippet(it) {
    if (!pk || !it) return;
    const { box, range, mode } = pk;
    close();
    box.focus();
    const sel = window.getSelection();
    if (range) { sel.removeAllRanges(); sel.addRange(range); }
    if (mode === 'inline' && range && !range.collapsed) document.execCommand('delete');
    let text = it.text;
    if (M && M.looksLikeMarkdown(text)) text = M.convert(text);
    BP.composeInsert(box, text);
  }

  function place() {
    if (!pk) return;
    const r = pk.box.getBoundingClientRect();
    const el = pk.el;
    el.style.left = Math.max(8, r.left) + 'px';
    el.style.width = Math.min(Math.max(r.width, 300), 520) + 'px';
    el.style.bottom = (window.innerHeight - r.top + 8) + 'px';
  }

  function render() {
    if (!pk) return;
    const list = matches(pk.query);
    if (pk.index >= list.length) pk.index = Math.max(0, list.length - 1);
    const rows = list.map((it, i) => {
      const first = String(it.text).split('\n').find((l) => l.trim()) || '';
      // Every row, in the ; list as in the full one (Alt+S or the «متن آماده» button), can be edited or deleted: the
      // owner asked for visible buttons, not only the full list's.
      const acts = BP.el('div', { class: 'bp-sn-acts' }, [
        actButton('ویرایش', () => editForm(it)),
        actButton('حذف', (b) => {
          if (!b.classList.contains('bp-sn-sure')) { b.classList.add('bp-sn-sure'); b.textContent = 'حذف شود؟'; return; }
          items = items.filter((x) => x.id !== it.id);
          save();
          BP.toast(`متن «${it.name}» حذف شد`);
          render();
        }, 'bp-sn-del'),
      ]);
      const row = BP.el('div', { class: 'bp-sn-row' + (i === pk.index ? ' bp-active' : ''), role: 'option' }, [
        BP.el('div', { class: 'bp-sn-main' }, [
          BP.el('div', { class: 'bp-sn-name', text: it.name, dir: 'auto' }),
          BP.el('div', { class: 'bp-sn-text', text: first, dir: 'auto' }),
        ]),
        acts,
      ]);
      row.addEventListener('mousedown', (e) => e.preventDefault());
      row.addEventListener('mousemove', () => { if (pk.index !== i) { pk.index = i; render(); } });
      row.addEventListener('click', () => insertSnippet(it));
      return row;
    });
    const empty = !items.length
      ? BP.el('div', { class: 'bp-sn-empty', text: 'هنوز متن آماده‌ای ندارید. «+ متن تازه» را بزنید، یا متنی در جعبهٔ پیام بنویسید و «ذخیرهٔ متن جعبه» را بزنید.' })
      : !list.length ? BP.el('div', { class: 'bp-sn-empty', text: 'متنی با این نام نیست' }) : null;
    pk.list.replaceChildren(...rows, empty || '');
    const active = pk.list.querySelector('.bp-active');
    if (active) active.scrollIntoView({ block: 'nearest' });
    place();
  }

  function boxText(box) {
    const sel = window.getSelection();
    if (sel.rangeCount && !sel.isCollapsed && box.contains(sel.anchorNode)) return sel.toString();
    let t = box.innerText || '';
    if (pk && pk.mode === 'inline' && pk.range) t = t.replace(/[;؛][^\s;؛]*$/, ''); // not the ;name being typed
    return t.trim();
  }
  function saveForm() {
    const text = boxText(pk.box);
    if (!text) { BP.toast('جعبهٔ پیام خالی است؛ اول متن را بنویسید'); return; }
    const input = BP.el('input', { class: 'bp-sn-input', type: 'text', placeholder: 'یک نام کوتاه برای این متن (مثلاً امضا)', dir: 'rtl' });
    const ok = BP.el('button', { class: 'bp-sn-btn', type: 'button', text: 'ذخیره' });
    const form = BP.el('div', { class: 'bp-sn-form' }, [input, ok]);
    const done = () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) { input.focus(); return; }
      const old = items.find((it) => norm(it.name) === norm(name));
      if (old) old.text = text;
      else items.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, text });
      save();
      close();
      BP.toast(old ? `متن «${name}» به‌روز شد` : `متن «${name}» ذخیره شد؛ با ;${name} به کارش ببرید`);
    };
    ok.addEventListener('click', done);
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(); } if (e.key === 'Escape') close(); });
    pk.foot.replaceWith(form);
    pk.foot = form;
    pk.saving = true;
    input.focus();
  }

  function actButton(text, fn, cls) {
    const b = BP.el('button', { class: 'bp-link bp-sn-act' + (cls ? ' ' + cls : ''), type: 'button', text });
    b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
    return b;
  }

  // Add a new text or edit one: a name and the text, in place of the list.
  function editForm(it) {
    if (!pk) return;
    const name = BP.el('input', { class: 'bp-sn-input', type: 'text', placeholder: 'نام کوتاه (با ;نام صدا زده می‌شود)', dir: 'rtl', value: it ? it.name : '' });
    const text = BP.el('textarea', { class: 'bp-sn-input bp-sn-ta', placeholder: 'متن؛ اگر با مارک‌داون بنویسید، هنگام درج به قالب بله تبدیل می‌شود', dir: 'auto' });
    text.value = it ? it.text : '';
    const ok = BP.el('button', { class: 'bp-sn-btn', type: 'button', text: 'ذخیره' });
    const cancel = BP.el('button', { class: 'bp-link', type: 'button', text: 'انصراف' });
    const done = () => {
      const n = name.value.trim().replace(/\s+/g, ' '), t = text.value.replace(/\s+$/, '');
      if (!n) { name.focus(); return; }
      if (!t.trim()) { text.focus(); return; }
      const same = items.find((x) => norm(x.name) === norm(n) && (!it || x.id !== it.id));
      if (same) { BP.toast(`نام «${n}» پیش‌تر برای متن دیگری گرفته شده است`); name.focus(); return; }
      if (it) Object.assign(items.find((x) => x.id === it.id) || {}, { name: n, text: t });
      else items.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, text: t });
      save();
      BP.toast(it ? `متن «${n}» به‌روز شد` : `متن «${n}» ذخیره شد؛ با ;${n} به کارش ببرید`);
      back();
    };
    const back = () => {
      if (!pk) return;
      pk.saving = false;
      pk.list.style.display = '';
      if (pk.input) pk.input.style.display = '';
      form.replaceWith(pk.foot);
      render();
      if (pk.input) pk.input.focus();
    };
    ok.addEventListener('click', done);
    cancel.addEventListener('click', back);
    [name, text].forEach((f) => f.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); back(); }
      if (e.key === 'Enter' && (f === name || e.ctrlKey)) { e.preventDefault(); done(); }
    }));
    const form = BP.el('div', { class: 'bp-sn-edit' }, [
      BP.el('div', { class: 'bp-sn-edit-title', text: it ? `ویرایش «${it.name}»` : 'متن آمادهٔ تازه' }),
      name, text,
      BP.el('div', { class: 'bp-sn-edit-foot' }, [BP.el('span', { class: 'bp-sn-hint', text: 'Ctrl+Enter: ذخیره · Esc: بازگشت' }), cancel, ok]),
    ]);
    pk.saving = true;
    pk.list.style.display = 'none';
    if (pk.input) pk.input.style.display = 'none';
    pk.foot.replaceWith(form);
    place();
    name.focus();
  }

  function open(box, mode, trig) {
    close();
    const list = BP.el('div', { class: 'bp-sn-list', role: 'listbox' });
    const input = mode === 'search' ? BP.el('input', { class: 'bp-sn-input', type: 'text', placeholder: 'جستجوی متن آماده…', dir: 'rtl', autocomplete: 'off' }) : null;
    const saveBtn = BP.el('button', { class: 'bp-link', type: 'button', text: 'ذخیرهٔ متن جعبه' });
    const newBtn = BP.el('button', { class: 'bp-link bp-sn-new', type: 'button', text: '+ متن تازه' });
    const foot = BP.el('div', { class: 'bp-sn-foot' }, [BP.el('span', { class: 'bp-sn-hint', text: 'Enter یا Tab: درج · Esc: بستن' }), newBtn, saveBtn]);
    const el = BP.isolate(BP.el('div', { class: 'bp-sn bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'متن‌های آماده' }, [input, list, foot]));
    saveBtn.addEventListener('mousedown', (e) => e.preventDefault());
    saveBtn.addEventListener('click', () => saveForm());
    newBtn.addEventListener('mousedown', (e) => e.preventDefault());
    newBtn.addEventListener('click', () => editForm(null));
    document.body.append(el);
    const sel = window.getSelection();
    const caret = sel.rangeCount && box.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    pk = { box, mode, query: trig ? trig.query : '', index: 0, range: trig ? trig.range : caret, el, list, input, foot };
    if (input) {
      input.addEventListener('input', () => { pk.query = input.value; pk.index = 0; render(); });
      input.addEventListener('keydown', (e) => { if (handleKey(e)) e.preventDefault(); e.stopPropagation(); });
      setTimeout(() => input.focus(), 0);
    }
    render();
  }
  function close() {
    if (!pk) return;
    const p = pk;
    pk = null;
    p.el.remove();
    if (p.mode === 'search' && p.box.isConnected) p.box.focus();
  }
  // Returns true when the key was used by the list.
  function handleKey(e) {
    if (!pk || pk.saving) return false;
    const n = matches(pk.query).length;
    if (e.key === 'Escape') { close(); return true; }
    if (e.key === 'ArrowDown' && n) { pk.index = (pk.index + 1) % n; render(); return true; }
    if (e.key === 'ArrowUp' && n) { pk.index = (pk.index - 1 + n) % n; render(); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && n) { insertSnippet(matches(pk.query)[pk.index]); return true; }
    return false;
  }

  // Keys typed in the message box while the inline list is open (taken before Bale, which would send on Enter).
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyS') {
      const box = BP.composeBox(document.activeElement) || (pk && pk.box) || mainBox();
      if (!box) return;
      e.preventDefault();
      e.stopPropagation();
      if (pk) { close(); return; }
      box.focus();
      open(box, 'search', null);
      return;
    }
    if (!pk || pk.mode !== 'inline' || !BP.composeBox(e.target)) return;
    if (handleKey(e)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // Follow typing in the box: open, filter or close the inline list.
  document.addEventListener('input', (e) => {
    const box = BP.composeBox(e.target);
    if (!box) return;
    const t = trigger(box);
    if (!t) { if (pk && pk.mode === 'inline') close(); return; }
    if (pk && pk.mode === 'inline' && pk.box === box) { pk.query = t.query; pk.range = t.range; pk.index = 0; render(); return; }
    open(box, 'inline', t);
  }, true);
  document.addEventListener('mousedown', (e) => { if (pk && !pk.el.contains(e.target) && !(chip && chip.contains(e.target))) close(); }, true);
  window.addEventListener('resize', place);
  BP.onUrlChange(close);

  // ---- the «متن آماده» button, just above the message box's corner nearest the send button ----
  // Bale's composer markup has no stable marker beyond the box itself (#editable-message-text), so the button is not put
  // inside it: it floats above the composer's outer edge, found by climbing from the box while the parent stays short.
  const CHIP_ICON = '<path d="M6 4h9l3 3v13H6z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M9 10h6M9 13.5h6M9 17h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>';
  let chip = null, chipWhy = 'none';
  // The message box the button belongs to. On a desktop browser Bale's only message box is #editable-message-text
  // (index module 32899: `GP` for the HTML input; `QB` #main-message-input is the PlainText box, used only on mobile);
  // 0.4.43 looked for #main-message-input alone, so on the real page the button was never drawn (owner, 2026-11-29).
  const BOX_SEL = '#editable-message-text, #main-message-input';
  function mainBox() {
    const a = document.activeElement;
    const shown = [...document.querySelectorAll(BOX_SEL)].filter((el) => el.getClientRects().length > 0);
    return shown.find((el) => el === a || el.contains(a)) || shown[0] || null;
  }
  // Both chips are placed in one pass, «متن آماده» first and «قالب بله» (compose.js) right after from the same anchor
  // read at the same moment: placed apart (compose.js on input, this one on DOM changes) they read the composer at
  // different times and sat on different rows (owner's screenshot, 2026-11-29: «قالب بله» 13px higher). A
  // ResizeObserver on the anchor and the footer re-places them when the composer grows or shrinks with no DOM change.
  let watched = null;
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => BP.safe(placeChips)()) : null;
  function watch(els) {
    if (!ro) return;
    const key = els.filter(Boolean);
    if (watched && watched.length === key.length && watched.every((e, i) => e === key[i])) return;
    ro.disconnect();
    key.forEach((e) => ro.observe(e));
    watched = key;
  }
  const selecting = () => [...document.querySelectorAll('[data-sentry-component="SelectedModeBarFC"]')].some((b) => b.getClientRects().length > 0);
  function placeChips() {
    try { placeChip(); } finally { if (BP.compose && BP.compose.placeChip) BP.compose.placeChip(); }
  }
  function placeChip() {
    const box = mainBox();
    if (!box) { chipWhy = 'no-box'; if (chip) chip.style.display = 'none'; return; }
    if (!chip) {
      chip = BP.isolate(BP.el('button', { class: 'bp-sn-chip bp-ui', type: 'button', title: 'متن‌های آماده: درج، افزودن، ویرایش و حذف (Alt+S)', 'aria-label': 'متن‌های آماده' }));
      chip.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none">${CHIP_ICON}</svg><span>متن آماده</span>`;
      chip.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret in the box
      chip.addEventListener('click', () => {
        if (pk) { close(); return; }
        const b = mainBox();
        if (!b) return;
        if (!b.contains(document.activeElement) && document.activeElement !== b) b.focus();
        open(b, 'search', null);
      });
      document.body.append(chip);
    }
    const { comp, rect: r, lo, hi, rtl } = BP.chipSpot(box);
    watch([comp, box.closest('#chat_footer')]);
    // Not over Bale's full-screen photo viewer or a modal laid over the composer (owner, 2026-11-18).
    if (BP.covered(comp, r)) { chipWhy = 'covered'; chip.style.display = 'none'; return; }
    // In select mode nothing is typed, and the chip would lie over the selection bar's buttons (batch-save/).
    if (selecting()) { chipWhy = 'select-mode'; chip.style.display = 'none'; return; }
    chipWhy = 'shown';
    chip.style.display = '';
    const cw = chip.offsetWidth || 96;
    // At the end the page's direction puts last (BP.chipSpot), never the box's, which Bale flips with the text; inside
    // the message list's content box, 10px from its edge.
    const L = Math.round(rtl ? lo + 10 : hi - cw - 10) + 'px', T = Math.round(r.top - (chip.offsetHeight || 26) - 8) + 'px';
    if (chip.style.left !== L) chip.style.left = L;
    if (chip.style.top !== T) chip.style.top = T;
  }
  BP.onDomChange(placeChips);
  window.addEventListener('resize', placeChips);
  BP.onUrlChange(() => setTimeout(placeChips, 300));

  BP.snippets = { items: () => items.slice(), insertSnippet, placeChips, openList: () => { const b = mainBox(); if (b) { b.focus(); open(b, 'search', null); } },
    chipState: () => ({ why: chipWhy, boxes: document.querySelectorAll(BOX_SEL).length, boxesShown: [...document.querySelectorAll(BOX_SEL)].filter((el) => el.getClientRects().length > 0).length }) };
})();
