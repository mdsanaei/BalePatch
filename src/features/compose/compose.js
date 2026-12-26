// Feature: Markdown / HTML → Bale format, right in the compose box.
//  - The «قالب بله» button above the box (for the message box and for Bale's edit box), Alt+M or Ctrl+Shift+F convert
//    what is in the box now (or only the selected part): **bold** → *bold*, headings → bold lines, tables → one block
//    per row, lists → ◽ … Since 0.4.15 this is the main way (owner, 2026-11-16: converting by itself is not right; a
//    button leaves the choice to the writer and covers every way the text got into the box, pasted, typed or edited).
//  - Converting on paste is off by default ('compose.autoPaste', a switch in the popup and the about window; the older
//    'compose.autoConvert', on by default, is no longer read). When on, it applies to the message box only, never
//    while a message is being edited, and Ctrl+Shift+V still pastes raw.
// On a desktop browser Bale's one message box is #editable-message-text (index module 32899 `GP`, the HTML input), and
// editing a message loads it into that same box; #main-message-input (`QB`) is the PlainText box Bale uses only where
// it takes the browser for a phone. Editing is read from Bale's "input" slice (`editMessage`) through data-main.js.
// 0.4.44 and before took #editable-message-text for an edit box, so paste conversion never ran there. Any
// contenteditable is taken for the button and Alt+M. Text goes in through Bale's own paste handling when it takes it,
// otherwise through the browser's insertText, so Bale's editor and Ctrl+Z both keep working.
(function () {
  'use strict';
  const BP = window.BalePatch;
  const M = BP && BP.mdToBale;
  if (!BP || !M || BP.composeReady) return;
  BP.composeReady = true;

  const INPUT = '#main-message-input';
  let rawNext = false; // Ctrl+Shift+V was pressed: the next paste stays raw
  const AUTO = 'compose.autoPaste';
  let auto = false;
  BP.storage.get(AUTO, false).then((v) => { auto = v === true; });
  BP.storage.onChange(AUTO, (v) => { auto = v === true; });
  BP.compose = { autoConvert: () => auto, setAutoConvert: (v) => { auto = !!v; return BP.storage.set(AUTO, !!v); } };
  let ourPaste = false;

  // Bale's own paste handler takes any editable box (the message box, the edit box, a caption), so do we.
  const boxOf = (node) => {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const box = el && el.closest ? el.closest(INPUT + ', [contenteditable="true"]') : null;
    return box && !box.closest('.bp-ui') ? box : null;
  };
  // Counts only, for the check snippet (tools/check-anchors.js): never any text.
  const stats = { pastes: 0, inBox: 0, raw: 0, off: 0, editSkip: 0, editRead: '—', buttons: 0, converted: 0, notMarkdown: 0, plainHasStars: 0, hadHtml: 0, viaBale: 0, viaInsertText: 0, unchanged: 0, boxKind: '—', lastSkip: '—' };
  const isField = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');

  function fromClipboard(dt) {
    const plain = dt.getData('text/plain') || '';
    if (plain && M.looksLikeMarkdown(plain)) return M.convert(plain);
    const html = dt.getData('text/html');
    if (html) {
      const doc = new DOMParser().parseFromString(html, 'text/html'); // inert: nothing runs or loads
      if (M.htmlHasFormatting(doc.body)) return M.convert(M.htmlToMarkdown(doc.body));
    }
    return null;
  }

  function insert(box, text) {
    box.focus();
    const before = box.textContent;
    // First offer it to Bale's own paste handler, as plain text.
    let handled = false;
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      ourPaste = true;
      box.dispatchEvent(ev);
      handled = ev.defaultPrevented;
    } catch (_) { /* old browser */ } finally { ourPaste = false; }
    if (!handled) document.execCommand('insertText', false, text);
    stats[handled ? 'viaBale' : 'viaInsertText']++;
    if (box.textContent === before) stats.unchanged++;
  }

  // Shared with ready-made texts (snippets.js): put text into a Bale box the way a paste would.
  BP.composeInsert = insert;
  BP.composeBox = (node) => boxOf(node);

  function report(text) {
    const long = M.u16(text) > M.LIMIT ? ` — بلندتر از ${BP.faDigits(M.LIMIT)} نویسه است و باید در چند پیام فرستاده شود` : '';
    BP.toast('به قالب بله تبدیل شد' + long);
  }

  document.addEventListener('paste', (e) => {
    if (ourPaste) return;
    stats.pastes++;
    const box = boxOf(e.target);
    if (!box || !e.clipboardData) { stats.lastSkip = box ? 'no-clipboard' : 'not-a-box'; return; }
    stats.inBox++;
    stats.boxKind = box.id === 'main-message-input' || box.id === 'editable-message-text' ? 'main' : 'other';
    if (stats.boxKind === 'main') {
      let ed = null;
      try { ed = BP.data('editing', box); } catch (_) { ed = null; }
      stats.editRead = ed && ed.ok ? 'ok' : ed ? ed.reason || '?' : 'throw';
      if (ed && ed.ok && ed.editing) stats.boxKind = 'edit';
    }
    if (rawNext) { rawNext = false; stats.raw++; stats.lastSkip = 'raw'; return; }
    if (!auto) { stats.off++; stats.lastSkip = 'off'; return; }
    if (stats.boxKind !== 'main') { stats.editSkip++; stats.lastSkip = 'not-main-box'; return; }
    const plain = e.clipboardData.getData('text/plain') || '';
    if (/\*\*/.test(plain)) stats.plainHasStars++;
    if (e.clipboardData.getData('text/html')) stats.hadHtml++;
    const text = fromClipboard(e.clipboardData);
    if (text === null) { stats.notMarkdown++; stats.lastSkip = 'not-markdown'; return; }
    stats.converted++;
    e.preventDefault();
    e.stopImmediatePropagation();
    insert(box, text);
    report(text);
  }, true);

  document.addEventListener('balepatch:compose-diag', () => {
    document.dispatchEvent(new CustomEvent('balepatch:compose-diag-result', { detail: JSON.stringify(stats) }));
  });

  window.addEventListener('keydown', (e) => {
    const ctrlShift = e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey;
    if (ctrlShift && e.code === 'KeyV') { rawNext = true; setTimeout(() => { rawNext = false; }, 1000); return; }
    // Alt+M (the owner wants Alt for our keys; Alt+F is Chrome's menu), or Ctrl+Shift+F as before.
    if (!(BP.altKey(e, 'KeyM') || (ctrlShift && e.code === 'KeyF'))) return;
    const box = boxOf(document.activeElement) || shownBox();
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    convertBox(box);
  }, true);

  // Convert what is in the box (or only the part selected in it) and put it back the way a paste would, so Ctrl+Z
  // brings the original back.
  function convertBox(box) {
    box.focus();
    let source;
    if (isField(box)) {
      if (box.selectionStart === box.selectionEnd) box.select();
      source = box.value.slice(box.selectionStart, box.selectionEnd);
    } else {
      const sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed || !box.contains(sel.anchorNode)) {
        const r = document.createRange();
        r.selectNodeContents(box);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      source = sel.toString();
    }
    if (!source.trim()) { BP.toast('جعبهٔ پیام خالی است'); return; }
    const text = M.convert(source);
    if (text === source.trim()) { BP.toast('چیزی برای تبدیل نبود'); return; }
    insert(box, text);
    report(text);
  }

  // ---- the «قالب بله» button, above the box being written in ----
  // The message box (#editable-message-text on a desktop browser, #main-message-input where Bale uses its PlainText
  // box), the focused one first. The button floats above the composer's outer edge like «متن آماده»
  // (snippets.js), beside it when that one is drawn over the same composer.
  const BOXES = ['#editable-message-text', INPUT];
  const shown = (el) => !!(el && el.getClientRects().length);
  function shownBox() {
    const a = boxOf(document.activeElement);
    if (a && shown(a) && BOXES.some((s) => a.matches(s))) return a;
    for (const s of BOXES) { const el = document.querySelector(s); if (shown(el)) return el; }
    return null;
  }
  const ICON = '<path d="M7 5h6.5a3.5 3.5 0 0 1 0 7H7zM7 12h7.5a3.5 3.5 0 0 1 0 7H7z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>';
  let chip = null, chipBox = null;
  function placeChip() {
    const box = shownBox();
    if (!box) { if (chip) chip.style.display = 'none'; chipBox = null; return; }
    chipBox = box;
    // Nothing to convert in an empty box, so the button is not drawn (owner, 2026-11-16).
    if (!(box.innerText || box.textContent || '').trim()) { if (chip) chip.style.display = 'none'; return; }
    if (!chip) {
      chip = BP.isolate(BP.el('button', { class: 'bp-sn-chip bp-cv-chip bp-ui', type: 'button', title: 'تبدیل متن جعبه (یا بخش انتخاب‌شدهٔ آن) به قالب بله: پررنگ، کج، پیوند، فهرست و جدول (Alt+M). با Ctrl+Z برمی‌گردد.', 'aria-label': 'تبدیل به قالب بله' }));
      chip.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none">${ICON}</svg><span>قالب بله</span>`;
      chip.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret and the selection in the box
      chip.addEventListener('click', () => {
        const b = chipBox && chipBox.isConnected ? chipBox : shownBox();
        if (!b) return;
        stats.buttons++;
        BP.safe(convertBox)(b);
      });
      document.body.append(chip);
    }
    // Same anchor and side as «متن آماده» (BP.chipSpot): never the box's own direction, which Bale flips with the text.
    const { comp, rect: r, lo, hi, rtl } = BP.chipSpot(box);
    if (BP.covered(comp, r)) { chip.style.display = 'none'; return; } // under a photo viewer or a modal
    if ([...document.querySelectorAll('[data-sentry-component="SelectedModeBarFC"]')].some((x) => x.getClientRects().length > 0)) { chip.style.display = 'none'; return; } // select mode
    chip.style.display = '';
    const cw = chip.offsetWidth || 90, ch = chip.offsetHeight || 26;
    // On the same row as «متن آماده» and right after it (counted by its width); in its place when that one is not
    // drawn. snippets.js places both in one pass (placeChips), so both read the composer at the same moment.
    const sn = document.querySelector('.bp-sn-chip:not(.bp-cv-chip)');
    const snOn = !!(sn && sn.style.display !== 'none' && sn.isConnected);
    const top = snOn && sn.style.top ? parseInt(sn.style.top, 10) : Math.round(r.top - ch - 8);
    const snw = snOn ? (sn.offsetWidth || 96) + 6 : 0;
    const left = rtl ? lo + 10 + snw : hi - cw - 10 - snw;
    const L = Math.round(left) + 'px', T = top + 'px';
    if (chip.style.left !== L) chip.style.left = L;
    if (chip.style.top !== T) chip.style.top = T;
  }
  // Every trigger places both chips together (snippets.js), or ours alone when snippets.js is not loaded.
  const placeAll = () => (BP.snippets && BP.snippets.placeChips ? BP.snippets.placeChips() : placeChip());
  BP.onDomChange(placeAll);
  window.addEventListener('resize', placeAll);
  document.addEventListener('focusin', () => setTimeout(placeAll, 0), true);
  document.addEventListener('input', (e) => { if (boxOf(e.target)) setTimeout(placeAll, 0); }, true);
  BP.onUrlChange(() => setTimeout(placeAll, 300));
  BP.compose.convertBox = convertBox;
  BP.compose.placeChip = placeChip; // snippets.js calls it after placing «متن آماده», so ours lands beside it
})();
