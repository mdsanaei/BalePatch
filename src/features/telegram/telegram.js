// Feature: behaviours borrowed from Telegram (owner, 2026-12-20).
//  1. Select mode keys. Bale's select bar (SelectedModeBar.tsx, Chat chunk: SelectedModeBarFC > IconButtons with
//     aria-label = messageMenu.delete «حذف», messageMenu.reply «پاسخ» (only with one message, not in a channel),
//     messageMenu.copy «رونوشت», messageMenu.forward «بازارسال») has no keys of its own. Delete clicks «حذف» (Bale's
//     DeleteMessage window, so undo/ still applies), F or Ctrl+Enter «بازارسال», R «پاسخ», and Ctrl+C with no text
//     selected copies the messages with names and times (copy-text.js, as Alt+C; Telegram Desktop copies that way).
//  2. Double-click on a message's bubble replies to it (BP.menuKeys.act R, with Bale's menu drawn invisibly).
//     Bale's own double-click (MessageInteractionsLayer.tsx) reacts with the quick reaction, but only when the target
//     is the .message-block row itself, i.e. the empty side of the row; that stays Bale's. Setting `tg.dblclick`.
//     The reply waits DBL_WAIT ms: a further press (a triple-click, which selects the paragraph) or a Ctrl shortcut
//     (copying the word just selected) calls it off and the browser's text selection is left alone.
//  3. Typing with no text box focused: the key goes to the message box of the open chat, else to the sidebar search
//     box (Telegram Desktop). The box is focused during keydown without preventDefault, so Chrome delivers the
//     character to it. Setting `tg.typeFocus`.
//  4. «خواندن همه» on a folder: added to Bale's folder-tab menu (DialogTabMenu.tsx: «ویرایش پوشه», «حذف پوشه» or
//     «غیرفعال کردن پوشه», drawn by NewContextMenu with module 662 items; a click inside #context-menu-content closes
//     it), and a small menu of ours where Bale has none (the «همه» tab, our folder menu's rows); also a palette
//     command for the folder shown. telegram-main.js dispatches Bale's own Dialogs/MarkedDialogAsRead.
//  5. Keys in Bale's media viewer. Its VideoPlayer.tsx (chunk 2) answers Space, M, F, ↑/↓ only while its wrapper
//     div[data-testid="video-wrapper"] has the focus (React onKeyDown), and MediaView's document listener moves
//     between media with ←/→. Here: J/L −10/+10 s, K or Space play/pause, 0–9 jump to 0–90%, Shift+, / Shift+.
//     speed −/+0.25; M, F, ↑/↓ are handed to Bale's wrapper when it does not have the focus.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.telegramReady) return;
  BP.telegramReady = true;

  const stats = {
    selKeys: 0, selDelete: 0, selForward: 0, selReply: 0, selCopy: 0, selMissing: 0,
    dblclicks: 0, dblReplies: 0, dblSkipped: 0, dblFailed: 0, dblSelect: 0,
    typed: 0, typedChat: 0, typedSearch: 0, typedNoBox: 0,
    raOpens: 0, raInjected: 0, raOwnMenus: 0, raReads: 0, raChats: 0, raEmpty: 0, raErrors: 0, raLastReason: '',
    vkKeys: 0, vkSeeks: 0, vkToggles: 0, vkRates: 0, vkHanded: 0,
    smOpens: 0, smPicks: 0, smEmpty: 0,
  };
  const opts = { dblclick: true, typeFocus: true };
  BP.storage.get('tg.dblclick', true).then((v) => { opts.dblclick = v !== false; });
  BP.storage.get('tg.typeFocus', true).then((v) => { opts.typeFocus = v !== false; });
  BP.storage.onChange('tg.dblclick', (v) => { opts.dblclick = v !== false; });
  BP.storage.onChange('tg.typeFocus', (v) => { opts.typeFocus = v !== false; });

  const visible = (n) => !!(n && n.isConnected && n.getClientRects().length > 0);
  const editable = (n) => !!(n && n.nodeType === 1 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
  const plain = (e) => !e.ctrlKey && !e.altKey && !e.metaKey;
  // By key position (a Persian layout gives «ز» for KeyC); an event without a code falls back to the Latin letter.
  const isCode = (e, code) => e.code === code || (!e.code && /^Key[A-Z]$/.test(code) && String(e.key).toUpperCase() === code.slice(3));
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const SEL_BAR = '[data-sentry-component="SelectedModeBarFC"], [data-sentry-component="SelectedModeBar"]';
  // One of our windows (not the unread/work view) or a menu or window of Bale is open: keys are theirs.
  const BLOCKERS = '[role="dialog"], [role="menu"], [aria-label="message-menu"], #context-menu-content, [data-sentry-component="ContextMenuFC"], ul[data-testid="menu-wrapper"]';
  const blocked = () => Array.from(document.querySelectorAll(BLOCKERS)).some((n) => !n.closest('.bp-uf') && visible(n));
  const selectBar = () => Array.from(document.querySelectorAll(SEL_BAR)).find(visible) || null;

  // ---------------------------------------------------------------- 1. select mode keys
  const BAR_LABELS = {
    delete: ['حذف', 'Delete'],
    reply: ['پاسخ', 'Reply'],
    forward: ['بازارسال', 'Forward'],
  };
  function barButton(bar, kind) {
    const want = BAR_LABELS[kind];
    for (const b of bar.querySelectorAll('[aria-label]')) {
      if (b.closest('.bp-ui')) continue;
      if (want.includes(norm(b.getAttribute('aria-label')))) return b;
    }
    // A build without the aria-label: the visible label (shown at ≥ Large) of the button.
    for (const s of bar.querySelectorAll('span, p')) {
      if (s.closest('.bp-ui') || !want.includes(norm(s.textContent))) continue;
      return s.closest('button, [role="button"]') || s.parentElement;
    }
    return null;
  }
  function selectKey(e) {
    const bar = selectBar();
    if (!bar) return false;
    let kind = null;
    if (e.key === 'Delete' && plain(e) && !e.shiftKey) kind = 'delete';
    else if (isCode(e, 'KeyF') && plain(e) && !e.shiftKey) kind = 'forward';
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) kind = 'forward';
    else if (isCode(e, 'KeyR') && plain(e) && !e.shiftKey) kind = 'reply';
    else if (isCode(e, 'KeyC') && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const sel = window.getSelection && String(window.getSelection() || '');
      if (sel.trim()) return false; // copying selected text is the browser's
      kind = 'copy';
    }
    if (!kind) return false;
    if (editable(document.activeElement) && !document.activeElement.closest(SEL_BAR)) return false;
    if (blocked()) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    stats.selKeys += 1;
    if (kind === 'copy') {
      stats.selCopy += 1;
      if (BP.copyTextFeature) BP.copyTextFeature.copySelected();
      else { const b = barButton(bar, 'copy'); if (b) b.click(); }
      return true;
    }
    const btn = barButton(bar, kind);
    if (!btn) {
      stats.selMissing += 1;
      BP.toast(kind === 'reply' ? 'پاسخ فقط به یک پیام (و نه در کانال) ممکن است' : kind === 'delete' ? 'این پیام‌ها را نمی‌شود حذف کرد' : 'این پیام‌ها را نمی‌شود بازارسال کرد');
      return true;
    }
    if (kind === 'delete') stats.selDelete += 1; else if (kind === 'forward') stats.selForward += 1; else stats.selReply += 1;
    btn.click();
    return true;
  }

  // ---------------------------------------------------------------- 2. double-click to reply
  const NOT_ON = 'a, button, input, textarea, select, video, audio, img, canvas, svg, [role="button"], [role="checkbox"], [contenteditable="true"], .bp-ui, [data-bp-vt-btn]';
  const DBL_WAIT = 400; // about Windows' double-click time, less the second click itself
  let dblTimer = 0;
  function cancelReply() {
    if (!dblTimer) return;
    clearTimeout(dblTimer);
    dblTimer = 0;
    stats.dblSelect += 1;
  }
  window.addEventListener('pointerdown', cancelReply, true);
  window.addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey) cancelReply(); }, true);
  window.addEventListener('dblclick', (e) => {
    if (e.detail > 2) return;
    if (!opts.dblclick || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target;
    const item = t && t.closest && t.closest('.message-item');
    if (!item || item.closest('.bp-ui')) return;
    if (selectBar() || t.closest(NOT_ON)) return;
    const bubble = BP.messages && BP.messages.bubbleOf ? BP.messages.bubbleOf(item) : item.querySelector('.message-block');
    // Outside the bubble, or on the .message-block row itself (its empty side): Bale's own quick reaction.
    if (!bubble || !bubble.contains(t) || (t.classList && t.classList.contains('message-block'))) { stats.dblSkipped += 1; return; }
    if (!BP.menuKeys || !BP.menuKeys.act) { stats.dblFailed += 1; return; }
    stats.dblclicks += 1;
    clearTimeout(dblTimer);
    dblTimer = setTimeout(() => { dblTimer = 0; replyTo(item); }, DBL_WAIT);
  }, true);
  function replyTo(item) {
    if (!opts.dblclick || !visible(item) || selectBar() || blocked()) { stats.dblSkipped += 1; return; }
    const sel = window.getSelection && window.getSelection();
    if (sel) sel.removeAllRanges(); // Bale opens no menu while text is selected
    const root = document.documentElement;
    root.setAttribute('data-bp-tg-quiet', '');
    const done = () => setTimeout(() => root.removeAttribute('data-bp-tg-quiet'), 120);
    BP.menuKeys.act(item, 'KeyR').then((r) => {
      done();
      if (r === 'picked') { stats.dblReplies += 1; setTimeout(focusComposer, 60); } else stats.dblFailed += 1;
    }, () => { done(); stats.dblFailed += 1; });
  }

  // ---------------------------------------------------------------- 3. typing with no box focused
  function composer() {
    const boxes = Array.from(document.querySelectorAll('#editable-message-text, #main-message-input')).filter(visible);
    return boxes.find((b) => !(BP.covered && BP.covered(b))) || null;
  }
  function caretToEnd(box) {
    try {
      if (box.isContentEditable) {
        const r = document.createRange();
        r.selectNodeContents(box);
        r.collapse(false);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
      } else if (typeof box.setSelectionRange === 'function') {
        const n = box.value.length;
        box.setSelectionRange(n, n);
      }
    } catch (_) { /* not every input takes a range */ }
  }
  function focusComposer() {
    const box = composer();
    if (!box || document.activeElement === box) return !!box;
    box.focus({ preventScroll: true });
    caretToEnd(box);
    return true;
  }
  const searchBox = () => Array.from(document.querySelectorAll('[data-sidebar-search-bar] input, [data-testid="top-bar-search-bar"] input')).find(visible) || null;
  const viewerOpen = () => !!(viewerVideo() || document.querySelector('#MEDIA_VIEW_FOOTER_VIDEO_CONTROL_PORTAL, [data-sentry-component="MediaViewFC"], [data-sentry-component="MediaView"]'));
  function typeKey(e) {
    if (!opts.typeFocus || e.defaultPrevented || e.isComposing || !plain(e)) return;
    if (!e.key || e.key.length !== 1 || e.key === ' ') return;
    if (e.repeat) return;
    const a = document.activeElement;
    if (editable(a) || (a && a.closest && a.closest('.bp-ui'))) return;
    if (blocked() || selectBar() || viewerOpen()) return;
    if (BP.msgKeys && BP.msgKeys.isOn && BP.msgKeys.isOn()) return;
    if (document.querySelector('em-emoji-picker') && document.querySelector('[data-bp-ek-zone]')) return;
    if (BP.chatKey && BP.chatKey()) {
      const box = composer();
      if (box) { box.focus({ preventScroll: true }); caretToEnd(box); stats.typed += 1; stats.typedChat += 1; return; }
      stats.typedNoBox += 1; // a channel without the right to post: nothing to type into
      return;
    }
    const s = searchBox();
    if (s) { s.focus({ preventScroll: true }); stats.typed += 1; stats.typedSearch += 1; }
  }

  // ---------------------------------------------------------------- 4. «خواندن همه» on a folder
  function ask(cmd, extra) {
    let res = null;
    const on = (ev) => { try { res = JSON.parse(ev.detail || '{}'); } catch (_) { res = {}; } };
    document.addEventListener('balepatch:tg-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:tg', { detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:tg-state', on);
    return res || { ok: false, reason: 'no-answer' };
  }
  const fa = (n) => BP.faDigits(n);
  const READ_ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12.5l4.5 4.5L13 10.5"/><path d="M10.5 16.5l1 1L22 7"/><path d="M8.5 11.5L13 7"/></svg>';
  function readLabel(info) {
    if (!info || !info.ok) return 'خواندن همه';
    if (!info.chats) return 'خواندن همه (چیزی خوانده‌نشده نیست)';
    return `خواندن همه (${fa(info.chats)} گفت‌وگو)`;
  }
  function readAll(folder) {
    const res = ask('readall', { folder });
    if (!res.ok) { stats.raErrors += 1; stats.raLastReason = res.reason || 'x'; BP.toast(`خواندن همه انجام نشد (${res.reason || 'نامعلوم'})`); return; }
    if (!res.sent) { stats.raEmpty += 1; BP.toast(res.name ? `در «${res.name}» پیام خوانده‌نشده‌ای نیست` : 'پیام خوانده‌نشده‌ای نیست'); return; }
    stats.raReads += 1; stats.raChats += res.sent;
    BP.toast(`${fa(res.sent)} گفت‌وگو${res.name ? ` در «${res.name}»` : ''} خوانده شد`);
  }
  const tabs = () => Array.from(document.querySelectorAll('[data-testid="dialog-tab"]')).filter((t) => !t.closest('.bp-ui'));
  const tabId = (t) => (t && t.id !== '' && Number.isFinite(Number(t.id)) ? Number(t.id) : null);

  let ownPop = null;
  function closeOwn() { if (ownPop) { ownPop.remove(); ownPop = null; } }
  // `beside`: an element to sit next to rather than over (our folder menu, when one of its rows was right-clicked).
  function openOwn(folder, x, y, beside) {
    closeOwn();
    const info = ask('unread', { folder });
    const btn = BP.el('button', { type: 'button', role: 'menuitem', class: 'bp-tg-item', disabled: !(info.ok && info.chats) ? '' : null,
      onclick: () => { closeOwn(); readAll(folder); } });
    btn.innerHTML = READ_ICON;
    btn.append(BP.el('span', { text: readLabel(info) }));
    ownPop = BP.isolate(BP.el('div', { class: 'bp-tg-pop bp-ui', role: 'menu', dir: 'rtl' }, [btn]));
    document.body.append(ownPop);
    const r = ownPop.getBoundingClientRect();
    const br = beside && beside.getBoundingClientRect();
    if (br && br.left - r.width - 4 >= 6) x = br.left - 4;
    else if (br) x = Math.min(br.right + 4 + r.width, innerWidth - 6);
    ownPop.style.left = Math.round(Math.min(Math.max(6, x - r.width), innerWidth - r.width - 6)) + 'px';
    ownPop.style.top = Math.round(Math.min(y + 2, innerHeight - r.height - 6)) + 'px';
    stats.raOwnMenus += 1;
    btn.focus();
  }
  window.addEventListener('pointerdown', (e) => { if (ownPop && !ownPop.contains(e.target)) closeOwn(); }, true);
  window.addEventListener('keydown', (e) => { if (ownPop && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeOwn(); } }, true);
  window.addEventListener('blur', closeOwn);

  // Bale's folder-tab menu: found by its own titles, then our item is a copy of one of its items.
  const TAB_MENU_TITLES = ['ویرایش پوشه', 'حذف پوشه', 'غیرفعال کردن پوشه', 'Edit Folder', 'Delete Folder', 'Disable Folder'];
  function baleTabMenu() {
    for (const root of document.querySelectorAll('#context-menu-content, ul[data-testid="menu-wrapper"], [role="menu"]')) {
      if (root.closest('.bp-ui') || !visible(root)) continue;
      const hit = Array.from(root.querySelectorAll('bdi, p, span, div')).find((n) => !n.children.length && TAB_MENU_TITLES.includes(norm(n.textContent)));
      if (hit) return { root, hit };
    }
    return null;
  }
  function itemOf(hit, root) {
    let n = hit;
    while (n.parentElement && n.parentElement !== root) {
      const p = n.parentElement;
      const sibs = Array.from(p.children).filter((c) => c !== n && norm(c.textContent));
      if (sibs.length && n.querySelector('svg, img')) return n;
      n = p;
    }
    return n;
  }
  function inject(menu, folder) {
    if (menu.root.querySelector('[data-bp-tg-item="readall"]')) return true;
    const src = itemOf(menu.hit, menu.root);
    if (!src || !src.parentElement) return false;
    const info = ask('unread', { folder });
    const li = src.cloneNode(true);
    li.setAttribute('data-bp-tg-item', 'readall');
    li.removeAttribute('id');
    const title = Array.from(li.querySelectorAll('bdi, p, span, div')).find((n) => !n.children.length && TAB_MENU_TITLES.includes(norm(n.textContent)));
    if (title) title.textContent = readLabel(info);
    li.querySelectorAll('[style]').forEach((x) => x.style.removeProperty('color'));
    const svg = li.querySelector('svg');
    if (svg) { const t = document.createElement('template'); t.innerHTML = READ_ICON; svg.replaceWith(t.content.firstChild); }
    if (!(info.ok && info.chats)) li.setAttribute('data-bp-disabled', '');
    li.__bpFolder = folder;
    src.parentElement.insertBefore(li, src.parentElement.firstElementChild);
    stats.raInjected += 1;
    return true;
  }
  // A click on our copied item: done here, then left to bubble so Bale's menu (onClick on #context-menu-content)
  // closes as after any of its items.
  window.addEventListener('click', (e) => {
    const it = e.target && e.target.closest && e.target.closest('[data-bp-tg-item="readall"]');
    if (!it) return;
    if (it.hasAttribute('data-bp-disabled')) return; // nothing to read: Bale's menu just closes
    readAll(it.__bpFolder);
  }, true);

  window.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    // A row of our folder menu (top-bar.js): its folder is the hidden tab with the same name.
    const row = t.closest('.bp-fm-row');
    if (row) {
      const name = norm((row.querySelector('.bp-fm-rname') || row).textContent);
      const tab = tabs().find((x) => norm(x.textContent).startsWith(name));
      e.preventDefault();
      e.stopPropagation();
      stats.raOpens += 1;
      openOwn(tab ? tabId(tab) : null, e.clientX, e.clientY, row.closest('.bp-fm-pop'));
      return;
    }
    const tab = t.closest('[data-testid="dialog-tab"]');
    if (!tab || tab.closest('.bp-ui')) return;
    const folder = tabId(tab);
    stats.raOpens += 1;
    const x = e.clientX, y = e.clientY, t0 = Date.now();
    // Bale draws its own menu for every folder but «همه»; ours is added to it, else our small menu is shown.
    const look = () => {
      const m = baleTabMenu();
      if (m && inject(m, folder)) return;
      if (Date.now() - t0 < 350) { setTimeout(look, 25); return; }
      openOwn(folder, x, y);
    };
    // Without Bale's menu the browser's own would open: keep it away for «همه» (Bale sets no handler there).
    if (folder === 0) e.preventDefault();
    setTimeout(look, 0);
  }, true);

  // ---------------------------------------------------------------- 6. right-click in select mode
  // Bale's MessageInteractionsLayer.tsx (Chat chunk) opens no menu at all while select mode is on: its onContextMenu
  // is `if (N.getSelectMode()) { preventDefault(); stopPropagation(); return }` (owner, 2026-12-20: «راست کلیک کار
  // نمی‌کنه»). Telegram Desktop shows the selection's actions there, so a right-click on a message (or the list
  // around it) opens ours: the buttons of Bale's select bar (clicked, so Bale's own windows and undo/ still apply),
  // our copy with names, the ZIP and voice merge of batch-save/, adding or removing the message right-clicked, and
  // clearing the selection (the bar's first button, unlabelled, whose onClick is clearSelectedMessages).
  const SVG = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SEL_ICONS = {
    tick: SVG('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9.5"/>'),
    untick: SVG('<circle cx="12" cy="12" r="9"/><path d="M8.5 12h7"/>'),
    reply: SVG('<path d="M10 7L5 12l5 5"/><path d="M5 12h9a5 5 0 015 5v1"/>'),
    forward: SVG('<path d="M14 7l5 5-5 5"/><path d="M19 12h-9a5 5 0 00-5 5v1"/>'),
    copy: SVG('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),
    named: SVG('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/><path d="M11 12h6M11 15.5h4"/>'),
    zip: SVG('<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>'),
    merge: SVG('<path d="M4 9v6M8 6v12M12 9v6"/><path d="M15 12h6M18 9l3 3-3 3"/>'),
    del: SVG('<path d="M5 7h14"/><path d="M10 7V5h4v2"/><path d="M7 7l1 12h8l1-12"/>'),
    clear: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
  };
  // The bar's clear button: the first button that is not one of the labelled actions.
  function barClear(bar) {
    const labelled = new Set(Object.values(BAR_LABELS).flat().concat(['رونوشت', 'Copy']));
    return Array.from(bar.querySelectorAll('button, [role="button"]'))
      .find((b) => !b.closest('.bp-ui') && !labelled.has(norm(b.getAttribute('aria-label')))) || null;
  }
  function barCopy(bar) {
    return Array.from(bar.querySelectorAll('[aria-label]')).find((b) => !b.closest('.bp-ui') && ['رونوشت', 'Copy'].includes(norm(b.getAttribute('aria-label')))) || null;
  }
  const shownBtn = (bar, sel) => { const b = bar.querySelector(sel); return b && !b.hidden && visible(b) ? b : null; };

  function selItems(bar, item, text) {
    const out = [];
    const add = (icon, label, keys, run, danger) => out.push({ icon, label, keys, run, danger });
    if (text) add('copy', 'رونوشت متن انتخاب‌شده', 'Ctrl+C', () => BP.copyText(text).then((ok) => BP.toast(ok ? 'متن رونوشت شد' : 'رونوشت نشد')));
    if (item && tick(item)) {
      const on = isTicked(item);
      add(on ? 'untick' : 'tick', on ? 'برداشتن همین پیام از انتخاب' : 'افزودن همین پیام به انتخاب', '', () => tick(item).click());
    }
    const reply = barButton(bar, 'reply');
    if (reply) add('reply', 'پاسخ', 'R', () => reply.click());
    const fwd = barButton(bar, 'forward');
    if (fwd) add('forward', 'بازارسال', 'F', () => fwd.click());
    const copy = barCopy(bar);
    if (copy) add('copy', 'رونوشت', '', () => copy.click());
    if (BP.copyTextFeature) add('named', 'رونوشت با نام و زمان', text ? '' : 'Ctrl+C', () => BP.copyTextFeature.copySelected());
    const zip = shownBtn(bar, '.bp-bs-zip');
    if (zip && BP.batchSave) add('zip', 'دانلود یکجا (zip)', '', () => BP.batchSave.zipSelected());
    const merge = shownBtn(bar, '.bp-bs-merge');
    if (merge && BP.batchSave) add('merge', 'ادغام صوت‌ها', '', () => BP.batchSave.mergeSelected());
    const del = barButton(bar, 'delete');
    if (del) add('del', 'حذف', 'Delete', () => del.click(), true);
    const clear = barClear(bar);
    if (clear) add('clear', 'لغو انتخاب', '', () => clear.click());
    return out;
  }
  const tick = (item) => item && item.querySelector(':scope > [role="checkbox"]');
  const isTicked = (item) => { const t = tick(item); return !!(t && t.childElementCount); };

  function placePop(pop, x, y) {
    const r = pop.getBoundingClientRect();
    // As Bale's menus in rtl: the menu's start (right) edge at the pointer, flipped when it would leave the window.
    let left = x - r.width;
    if (left < 6) left = Math.min(x, innerWidth - r.width - 6);
    let top = y + 2;
    if (top + r.height > innerHeight - 6) top = Math.max(6, y - r.height - 2);
    pop.style.left = Math.round(Math.max(6, left)) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }
  function openSelMenu(bar, item, x, y, text) {
    closeOwn();
    const items = selItems(bar, item, text);
    if (!items.length) return false;
    const btns = items.map((it) => {
      const b = BP.el('button', { type: 'button', role: 'menuitem', class: 'bp-tg-item' + (it.danger ? ' bp-tg-danger' : ''),
        onclick: () => { closeOwn(); stats.smPicks += 1; BP.safe(it.run)(); } });
      b.innerHTML = SEL_ICONS[it.icon];
      b.append(BP.el('span', { class: 'bp-tg-label', text: it.label }));
      if (it.keys) b.append(BP.el('kbd', { class: 'bp-tg-keys', dir: 'ltr', text: it.keys }));
      return b;
    });
    const n = bar ? (document.querySelectorAll('.message-item > [role="checkbox"] > *').length) : 0;
    const head = BP.el('div', { class: 'bp-tg-head', text: n ? `${fa(n)} پیام انتخاب‌شده` : 'پیام‌های انتخاب‌شده' });
    ownPop = BP.isolate(BP.el('div', { class: 'bp-tg-pop bp-tg-selmenu bp-ui', role: 'menu', dir: 'rtl' }, [head, ...btns]));
    ownPop.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const j = e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1
          : (i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length);
        btns[j].focus();
        return;
      }
      // The keys shown beside an item pick it here too (R, F, Delete; Persian layouts by key position).
      const k = e.key === 'Delete' ? 'Delete' : isCode(e, 'KeyR') && plain(e) ? 'R' : isCode(e, 'KeyF') && plain(e) ? 'F' : null;
      const at = k ? items.findIndex((it) => it.keys === k) : -1;
      if (at >= 0) { e.preventDefault(); e.stopPropagation(); btns[at].click(); }
    });
    document.body.append(ownPop);
    placePop(ownPop, x, y);
    stats.smOpens += 1;
    btns[0].focus({ preventScroll: true });
    return true;
  }
  const LIST_AREA = '[data-sentry-component="RefScroller"], [data-sentry-component="MessagesListFC"]';
  window.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (!t || !t.closest || t.closest('.bp-ui') || editable(t)) return;
    const bar = selectBar();
    if (!bar) return;
    const item = t.closest('.message-item');
    if (!item && !t.closest(LIST_AREA)) return;
    const sel = window.getSelection && window.getSelection();
    const text = sel && !sel.isCollapsed && item && item.contains(sel.anchorNode) ? String(sel).trim() : '';
    // Bale cancels the event too; ours must, or the browser's own menu would open over ours.
    e.preventDefault();
    if (!openSelMenu(bar, item, e.clientX, e.clientY, text)) stats.smEmpty += 1;
  }, true);

  // ---------------------------------------------------------------- 5. keys in the media viewer
  function viewerVideo() {
    // The player's frame must be on screen (the <video> itself may be drawn as a placeholder until it plays).
    return Array.from(document.querySelectorAll('#VideoContentWrapper video, video[data-testid="customized-controler-video"]'))
      .find((v) => visible(v) || visible(v.closest('[data-testid="video-wrapper"], #VideoContentWrapper'))) || null;
  }
  let tipEl = null, tipTimer = 0;
  function tip(text, video) {
    const host = video.closest('[data-testid="video-wrapper"]') || video.parentElement;
    if (!tipEl) tipEl = BP.el('div', { class: 'bp-tg-vtip bp-ui', dir: 'rtl' });
    tipEl.textContent = text;
    const r = host.getBoundingClientRect();
    document.body.append(tipEl);
    Object.assign(tipEl.style, { left: Math.round(r.left + r.width / 2) + 'px', top: Math.round(r.top + r.height / 2) + 'px' });
    tipEl.classList.remove('bp-out');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => tipEl && tipEl.classList.add('bp-out'), 650);
  }
  const fmtSec = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${fa(m)}:${fa(String(s % 60).padStart(2, '0'))}`; };
  function seekTo(v, t) {
    const d = Number.isFinite(v.duration) ? v.duration : Infinity;
    v.currentTime = Math.max(0, Math.min(d - 0.05, t));
    stats.vkSeeks += 1;
  }
  function toggle(v) {
    stats.vkToggles += 1;
    if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); tip('▶', v); } else { v.pause(); tip('❚❚', v); }
  }
  const HAND = { KeyM: 'm', KeyF: 'f', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' };
  function viewerKey(e) {
    const v = viewerVideo();
    if (!v || e.isComposing || !plain(e)) return false;
    const a = document.activeElement;
    if (editable(a) || (a && a.closest && a.closest('.bp-ui'))) return false;
    const wrapper = v.closest('[data-testid="video-wrapper"]');
    const inWrapper = !!(wrapper && a && wrapper.contains(a));
    let did = true;
    if (isCode(e, 'KeyJ') && !e.shiftKey) { seekTo(v, v.currentTime - 10); tip(`−۱۰ ثانیه · ${fmtSec(v.currentTime)}`, v); }
    else if (isCode(e, 'KeyL') && !e.shiftKey) { seekTo(v, v.currentTime + 10); tip(`+۱۰ ثانیه · ${fmtSec(v.currentTime)}`, v); }
    else if (isCode(e, 'KeyK') && !e.shiftKey) toggle(v);
    else if (e.key === ' ' && !e.shiftKey) { if (inWrapper) return false; toggle(v); }
    else if (/^Digit[0-9]$/.test(e.code) && !e.shiftKey && Number.isFinite(v.duration)) { const n = Number(e.code.slice(5)); seekTo(v, v.duration * n / 10); tip(`${fa(n * 10)}٪ · ${fmtSec(v.currentTime)}`, v); }
    else if ((e.shiftKey && (e.code === 'Comma' || e.code === 'Period')) || e.key === '<' || e.key === '>') {
      const up = e.code === 'Period' || e.key === '>';
      const r = Math.round((v.playbackRate + (up ? 0.25 : -0.25)) * 100) / 100;
      v.playbackRate = Math.max(0.25, Math.min(3, r));
      stats.vkRates += 1;
      tip(`سرعت ${fa(String(v.playbackRate).replace('.', '٫'))}×`, v);
    } else if (HAND[e.code || ({ m: 'KeyM', f: 'KeyF' })[String(e.key).toLowerCase()]] && !e.shiftKey && wrapper && !inWrapper) {
      // Bale's own keys work only while its wrapper has the focus: hand this one to it, then give it the focus.
      const key = HAND[e.code || ({ m: 'KeyM', f: 'KeyF' })[String(e.key).toLowerCase()]];
      e.preventDefault();
      e.stopImmediatePropagation();
      wrapper.focus({ preventScroll: true });
      const ev = new KeyboardEvent('keydown', { key, code: e.code, bubbles: true, cancelable: true });
      ev.bpSynthetic = true; // our own window listener lets it pass
      wrapper.dispatchEvent(ev);
      stats.vkHanded += 1;
      stats.vkKeys += 1;
      return true;
    } else did = false;
    if (!did) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    stats.vkKeys += 1;
    return true;
  }

  // ---------------------------------------------------------------- key dispatch
  // Window capture. Loaded before keys/ in the manifest, so select-mode letters are ours before msg-keys.js sees them.
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.bpSynthetic) return;
    if (viewerOpen() && viewerKey(e)) return;
    selectKey(e);
  }, true);
  // Typing goes last: registered once every content script has run, so every other window listener sees the key first.
  setTimeout(() => window.addEventListener('keydown', (e) => BP.safe(typeKey)(e), true), 400);

  // Palette command for the folder shown.
  function addCommand(tries) {
    const p = BP.palette;
    if (!p || !Array.isArray(p.COMMANDS)) { if (tries < 20) setTimeout(() => addCommand(tries + 1), 500); return; }
    if (p.COMMANDS.some((c) => c[1] === 'خواندن همهٔ پوشهٔ کنونی')) return;
    const near = p.COMMANDS.find((c) => c[1] === 'پوشهٔ بعدی');
    p.COMMANDS.push([near ? near[0] : 'گفت‌وگوها', 'خواندن همهٔ پوشهٔ کنونی', [], () => readAll(null)]);
  }
  addCommand(0);

  BP.telegram = { readAll, focusComposer, stats: () => ({ ...stats, ...opts, main: ask('status') }) };
})();
