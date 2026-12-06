// Runs in the PAGE's own world (manifest "world": "MAIN"). The caption box of Bale's attachment window, which Bale also
// opens to edit the caption of a sent photo or video (Inputbar: a message without textMessage → openEditMessageModal()
// → openModal("Attachment"); ModalManager chunk, AttachmentModal.tsx). On a wide window the box is a TextField
// textarea (dep chunk 3759 module 45515: id and aria-label = the label text, dir from Bale's direction helper) under the
// MediaAttachment component, whose props carry {attachments, onConfirm, onKeyDown}; on a narrow one it is
// textarea#caption-mobile-input under the same props.
// Owner, 2026-11-16: in that box the text sits in the middle instead of following Bale's usual rule, and Ctrl+Enter (his
// «ارسال پیام با فشردن» setting) does not send. Bale's own key hook there (dep chunk 1327 module 93504, `W`) reads the
// same setting as the message box ('app.web.send_message_keys' in state.settings.settings: Enter | CtrlEnter |
// ShiftEnter), so why it fails on his page is not known from the code; this file therefore takes the key itself:
//  - the box gets data-bp-caption, and caption.css aligns each paragraph by its own first letter (unicode-bidi:
//    plaintext; text-align: start), the way the message box shows text;
//  - Ctrl+Enter / Shift+Enter, when it is the chosen send key, calls the window's own onConfirm (what its send button
//    does) and is kept from Bale's handler, so the caption is never sent twice; Ctrl+Enter when it is not the send key
//    inserts a new line, as in the message box. Plain Enter is left to Bale.
// Counters only ('balepatch:caption' → 'balepatch:caption-state'): never the caption's text.
(function () {
  'use strict';
  if (window.__balePatchCaptionMain) return;
  window.__balePatchCaptionMain = true;

  const fiberOf = (el) => {
    const k = Object.keys(el).find((key) => key.startsWith('__reactFiber$'));
    return k ? el[k] : null;
  };
  function climb(fiber, pick, max) {
    for (let f = fiber, i = 0; f && i < max; f = f.return, i++) {
      const v = f.memoizedProps && pick(f.memoizedProps);
      if (v) return v;
    }
    return null;
  }
  // 0.4.18: the owner still saw a centred caption that Ctrl+Enter did not send, while editing a photo's caption. Below
  // 768px of window width (Bale's breakpoints 576/768/992/1200/1400, module 31529; AttachmentModal renders the wide
  // BottomSheet only when the breakpoint is above Small or the attachment is not a photo/video) Bale shows a single
  // photo or video in PhoneMediaPreviewModal, whose PhoneMediaPreviewFooter draws its own caption textarea (class map
  // `Input`, CSS `text-align:center; height:22px`) with NO onKeyDown: so the text is centred and no send key works there
  // at all, plain Enter only adds a line. Its props hold {attachments, onConfirm, caption} and no onKeyDown, which the
  // 0.4.16 matcher required, so it was never tagged. The box is now recognised by any caption owner (attachments,
  // attachment, onChangeCaption/onCaptionChange; also #caption-mobile-input), up to 120 fibers up, and onConfirm is
  // looked for separately; when nothing between the box and its owner has an onKeyDown, this file also takes plain
  // Enter when Enter is the send key (`ownsKeys`).
  const DEPTH = 120;
  const isCaptionOwner = (p) => Array.isArray(p.attachments) || Array.isArray(p.initialAttachments) || (p.attachment && typeof p.attachment === 'object' && 'file' in p.attachment)
    || typeof p.onChangeCaption === 'function' || typeof p.onCaptionChange === 'function';
  function depthOf(f, pick) {
    for (let i = 0; f && i < DEPTH; f = f.return, i++) if (f.memoizedProps && pick(f.memoizedProps)) return i;
    return -1;
  }
  const captionProps = (el) => {
    if (!el || el.tagName !== 'TEXTAREA') return null;
    const f = fiberOf(el);
    if (!f) return null;
    const mobile = el.id === 'caption-mobile-input' || !!el.closest('#text-area-new-attachment-modal');
    if (!mobile && depthOf(f, isCaptionOwner) < 0) return null;
    const confirm = climb(f, (p) => (typeof p.onConfirm === 'function' ? p.onConfirm : null), DEPTH);
    const owner = depthOf(f, isCaptionOwner);
    const keysAt = depthOf(f, (p) => typeof p.onKeyDown === 'function');
    return { onConfirm: confirm, ownsKeys: keysAt < 0 || (owner >= 0 && keysAt > owner) };
  };
  const isStore = (s) => s && typeof s === 'object' && typeof s.dispatch === 'function' && typeof s.getState === 'function';
  let store = null;
  function sendKey(el) {
    if (!store) {
      const f = fiberOf(el);
      store = f && climb(f, (p) => (isStore(p.store) ? p.store : p.value && isStore(p.value.store) ? p.value.store : null), 5000);
    }
    const s = store && store.getState().settings;
    const v = s && s.settings && s.settings['app.web.send_message_keys'];
    return v === 'CtrlEnter' || v === 'ShiftEnter' ? v : 'Enter';
  }

  const stats = { focusIn: 0, focusOut: 0, focusKept: 0, noComposer: 0, noConfirm: 0, ownsKeys: 0, found: 0, tagged: 0, sends: 0, newlines: 0, enterLeft: 0, noProps: 0, setting: '—', alignBefore: '—', dirBefore: '—', centeredAncestor: false, alignAfter: '—' };
  function tag(el) {
    if (el.hasAttribute('data-bp-caption')) return;
    if (!captionProps(el)) return;
    const cs = getComputedStyle(el);
    stats.found++;
    stats.alignBefore = cs.textAlign;
    stats.dirBefore = (el.getAttribute('dir') || '—') + '/' + cs.direction;
    let c = false;
    for (let n = el.parentElement, i = 0; n && i < 12; n = n.parentElement, i++) if (getComputedStyle(n).textAlign === 'center') { c = true; break; }
    stats.centeredAncestor = c;
    el.setAttribute('data-bp-caption', '');
    try { if (captionProps(el).ownsKeys) { stats.ownsKeys++; el.setAttribute('data-bp-caption', 'own-keys'); } } catch (_) { /* ignore */ }
    stats.tagged++;
    stats.alignAfter = getComputedStyle(el).textAlign;
  }
  // Focus (owner, 2026-11-16: «وقتی حالت ویرایش فعال میشه، محل درج پیام فعال باشه … وقتی از این حالت خارج میشه، باکس
  // گفتگو برای درج پیام فعال باشه»). Bale opens the attachment window without focusing its caption box, and after the
  // window closes nothing has focus, so the message box needs a click. When a caption box appears while no box was
  // open, it is focused with the caret at the end of the caption, even when the message box had the caret (it usually
  // has: the window is opened from the chat), unless another caption box has it; when the last one is gone, the chat's
  // message box is focused, caret at the end, unless focus has already gone to some other field.
  let open = null; // the caption box currently shown
  const typing = (n) => !!n && n !== document.body && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.isContentEditable);
  function focusBox(el) {
    if (document.activeElement === el) return true;
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA' && a.hasAttribute('data-bp-caption')) { stats.focusKept++; return true; }
    try { el.focus({ preventScroll: true }); const n = el.value.length; el.setSelectionRange(n, n); } catch (_) { return false; }
    if (document.activeElement !== el) return false;
    stats.focusIn++;
    return true;
  }
  function focusComposer() {
    if (typing(document.activeElement)) { stats.focusKept++; return; }
    const box = Array.from(document.querySelectorAll('#editable-message-text, #main-message-input')).find((n) => n.isContentEditable && n.getClientRects().length);
    if (!box) { stats.noComposer++; return; }
    try {
      box.focus({ preventScroll: true });
      const sel = getSelection(); const r = document.createRange();
      r.selectNodeContents(box); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
      stats.focusOut++;
    } catch (_) { /* ignore */ }
  }
  function watchOpen() {
    const shown = Array.from(document.querySelectorAll('textarea[data-bp-caption]')).find((t) => t.getClientRects().length);
    if (shown && !open) {
      open = shown;
      // Bale's window may still be sliding in, and a click on the photo moves focus; try now and twice more.
      [0, 150, 450].forEach((ms) => setTimeout(() => { if (open === shown && shown.isConnected) focusBox(shown); }, ms));
    } else if (!shown && open) {
      open = null;
      setTimeout(() => { if (!open) focusComposer(); }, 80);
    } else if (shown) open = shown;
  }
  function scan() {
    for (const el of document.querySelectorAll('textarea:not([data-bp-caption])')) if (el.getClientRects().length) tag(el);
    watchOpen();
  }
  let pending = false;
  new MutationObserver(() => { if (pending) return; pending = true; setTimeout(() => { pending = false; try { scan(); } catch (_) { /* never break the page */ } }, 60); })
    .observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('focusin', (e) => { try { if (e.target && e.target.tagName === 'TEXTAREA') tag(e.target); } catch (_) { /* ignore */ } }, true);

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.altKey || e.metaKey) return;
    const el = e.target;
    if (!el || el.tagName !== 'TEXTAREA') return;
    let props = null;
    try { props = captionProps(el); } catch (_) { props = null; }
    if (!props) { if (el.hasAttribute('data-bp-caption')) stats.noProps++; return; }
    tag(el);
    const key = sendKey(el);
    stats.setting = key;
    const combo = e.ctrlKey && !e.shiftKey ? 'CtrlEnter' : e.shiftKey && !e.ctrlKey ? 'ShiftEnter' : !e.ctrlKey && !e.shiftKey ? 'Enter' : '';
    if (combo === 'Enter' && !(props.ownsKeys && key === 'Enter' && props.onConfirm)) { stats.enterLeft++; return; }
    if (combo && combo === key && props.onConfirm) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stats.sends++;
      try { if (props.onConfirm) props.onConfirm(); else stats.noConfirm++; } catch (_) { /* Bale's own handler */ }
      return;
    }
    if (combo === 'CtrlEnter') {
      // Not the send key: a new line, as Ctrl+Enter gives in Bale's message box (TextAreaInputFC).
      e.preventDefault();
      e.stopImmediatePropagation();
      stats.newlines++;
      document.execCommand('insertText', false, '\n');
    }
  }, true);

  // What is on the page right now (run the check snippet while the caption box is open): visible textareas, how many
  // are tagged, and for the first untagged one how far up its fiber chain a caption owner and an onConfirm were found.
  function probe() {
    const tas = Array.from(document.querySelectorAll('textarea')).filter((t) => t.getClientRects().length && getComputedStyle(t).visibility !== 'hidden');
    const tagged = tas.filter((t) => t.hasAttribute('data-bp-caption'));
    const other = tas.find((t) => !t.hasAttribute('data-bp-caption'));
    const f = other && fiberOf(other);
    const t0 = tagged[0];
    const cs = t0 && getComputedStyle(t0);
    return {
      nowVisible: tas.length, nowTagged: tagged.length,
      nowAlign: cs ? cs.textAlign + '/' + cs.direction + '/' + cs.unicodeBidi : '—',
      otherFiber: other ? !!f : null, otherOwnerDepth: f ? depthOf(f, isCaptionOwner) : null, otherConfirmDepth: f ? depthOf(f, (p) => typeof p.onConfirm === 'function') : null,
      otherMobile: other ? other.id === 'caption-mobile-input' : null,
    };
  }
  document.addEventListener('balepatch:caption', () => {
    let now = {};
    try { scan(); now = probe(); } catch (err) { now = { probeError: (err && err.name) || 'x' }; }
    document.dispatchEvent(new CustomEvent('balepatch:caption-state', { detail: JSON.stringify({ ok: true, ...stats, ...now, store: !!store }) }));
  });
})();
