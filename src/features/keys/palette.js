// Feature: the command window (Ctrl+K) and the shortcut list (?) (owner, 2026-11-19, the mouse-free path).
//  - Ctrl+K opens a box: type part of a chat's name or of a command; ↑/↓ choose, Enter runs, Esc closes. With nothing
//    typed it shows the recent chats, then every command. Chats come from Bale's store (BP.data('chats')) and the
//    recent list; commands are the table below, the same table the shortcut list draws, so the two never disagree.
//    A command with a key is run by sending that key (the code that answers the key is the one already tested), so
//    the window adds no second way of doing anything.
//  - ? (Shift+/, «؟» on a Persian layout) outside a text box shows every key of the extension and Bale's own, grouped.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.paletteReady) return;
  BP.paletteReady = true;

  const stats = { opens: 0, runs: 0, chats: 0, helps: 0, noChats: 0 };
  const visible = (n) => !!(n && n.getClientRects().length > 0);
  const editable = (n) => !!(n && n.nodeType === 1 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
  const chatOpen = () => !!(BP.chatKey && BP.chatKey());
  const has = (name) => !!BP[name];

  // Send one of our keys, the way the keyboard would (all our key listeners sit on the window).
  function fire(code, opts) {
    const o = opts || {};
    const key = o.key || (code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code);
    const target = document.activeElement && document.activeElement !== document.documentElement ? document.activeElement : document.body;
    target.dispatchEvent(new KeyboardEvent('keydown', { key, code, altKey: !!o.alt, ctrlKey: !!o.ctrl, shiftKey: !!o.shift, bubbles: true, cancelable: true, composed: true }));
    if (o.alt) setTimeout(() => target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft', bubbles: true, cancelable: true, composed: true })), 30);
  }
  const alt = (code, key) => () => fire(code, { alt: true, key });
  function composer() {
    for (const sel of ['#editable-message-text', '#main-message-input']) { const b = document.querySelector(sel); if (b && visible(b)) return b; }
    return null;
  }
  const inComposer = (fn) => () => { const b = composer(); if (b) b.focus(); fn(); };

  // [group, title, keys[], run, when] — run null: a key that only works in a place (the list, a menu), shown in the
  // shortcut list only.
  const G_CHATS = 'گفت‌وگوها', G_CHAT = 'گفت‌وگوی باز', G_VIEW = 'نمای فهرست', G_BP = 'بله‌پچ';
  const COMMANDS = [
    [G_CHATS, 'گفت‌وگوهای اخیر', ['Alt+Q'], alt('KeyQ')],
    [G_CHATS, 'گفت‌وگوی قبلی در تاریخچه', ['Alt+←'], () => fire('ArrowLeft', { alt: true, key: 'ArrowLeft' })],
    [G_CHATS, 'گفت‌وگوی بعدی در تاریخچه', ['Alt+→'], () => fire('ArrowRight', { alt: true, key: 'ArrowRight' })],
    [G_CHATS, 'گفت‌وگوی ناخواندهٔ بعدی', ['Alt+J'], () => BP.navKeys && BP.navKeys.nextUnread()],
    [G_CHATS, 'رفتن به فهرست گفت‌وگوها', ['Alt+L'], alt('KeyL')],
    [G_CHATS, 'پوشهٔ بعدی', ['Alt+]'], () => BP.navKeys && BP.navKeys.stepTab(1)],
    [G_CHATS, 'پوشهٔ قبلی', ['Alt+['], () => BP.navKeys && BP.navKeys.stepTab(-1)],
    [G_CHATS, 'فضای شخصی', ['Alt+P'], () => BP.saved && BP.saved.go(), () => has('saved')],
    [G_CHATS, 'برگزیده‌ها', ['Alt+1 … Alt+9'], () => BP.favorites && BP.favorites.openPanel(), () => has('favorites')],
    [G_CHATS, 'جستجوی گفت‌وگوها (بله)', ['Ctrl+Shift+F'], () => fire('KeyF', { ctrl: true, shift: true, key: 'F' })],
    [G_CHAT, 'حرکت میان پیام‌ها', ['Alt+↑'], () => BP.msgKeys && BP.msgKeys.start(), chatOpen],
    [G_CHAT, 'رفتن به اولین پیام گفت‌وگو', ['Alt+PageUp'], () => BP.chatStart && BP.chatStart.first(), () => chatOpen() && has('chatStart')],
    [G_CHAT, 'رفتن به آخرین پیام گفت‌وگو', ['Alt+PageDown'], () => BP.chatStart && BP.chatStart.last(), () => chatOpen() && has('chatStart')],
    [G_CHAT, 'رفتن به تاریخ (تقویم)', ['Alt+G'], () => BP.dateJump && BP.dateJump.open(), () => chatOpen() && has('dateJump')],
    [G_CHAT, 'اموجی با صفحه‌کلید', ['Alt+E'], () => BP.emojiKeys && BP.emojiKeys.start(), () => chatOpen() && has('emojiKeys')],
    [G_CHAT, 'بازگردانی آخرین کار (بازارسال، حذف، ویرایش، …)', ['Alt+Z'], () => BP.undo && BP.undo.undoLast && BP.undo.undoLast(), () => has('undo') && BP.undo.pending().length > 0],
    [G_CHAT, 'جستجو در همین گفت‌وگو (بله)', ['Ctrl+F'], () => fire('KeyF', { ctrl: true, key: 'f' }), chatOpen],
    [G_CHAT, 'یادداشت‌های این گفت‌وگو', ['Alt+N'], alt('KeyN'), chatOpen],
    [G_CHATS, 'همهٔ یادداشت‌ها (همهٔ گفت‌وگوها)', ['Alt+Shift+N'], () => BP.notes && BP.notes.openAll(), () => has('notes')],
    [G_CHAT, 'رنگ این گفت‌وگو', ['Alt+K'], alt('KeyK'), chatOpen],
    [G_CHAT, 'افزودن به برگزیده‌ها', ['Alt+0'], alt('Digit0', '0'), chatOpen],
    [G_CHAT, 'سنجاق کردن یا برداشتن سنجاق', [], () => BP.chatPin && BP.chatPin.toggle(), () => chatOpen() && has('chatPin')],
    [G_CHAT, 'متن‌های آماده', ['Alt+S', '؛ در جعبهٔ پیام'], () => BP.snippets && BP.snippets.openList(), chatOpen],
    [G_CHAT, 'قالب بله (تبدیل Markdown)', ['Alt+M'], inComposer(alt('KeyM')), chatOpen],
    [G_CHAT, 'رونوشت پیام‌های انتخاب‌شده با نام و زمان', ['Alt+C'], alt('KeyC'), chatOpen],
    [G_CHAT, 'رونوشت نام گفت‌وگو', ['Alt+Shift+C'], () => BP.copyName && BP.copyName.run(), () => chatOpen() && has('copyName')],
    [G_VIEW, 'حالت کار (بدون گفت‌وگوهای بی‌صدا)', ['Alt+W'], alt('KeyW')],
    [G_VIEW, 'نمایش ناخوانده‌ها (با حالت کار: فقط بی‌صدانشده‌ها)', ['Alt+U'], alt('KeyU')],
    [G_VIEW, 'نمای فهرست: حالت بعدی (همه، کار، ناخواندهٔ کار، ناخوانده)', [], () => BP.listView && BP.listView.cycle()],
    [G_VIEW, 'استوری‌ها: باز یا بسته کردن ردیف استوری بله', [], () => BP.topBar && BP.topBar.peek(!BP.topBar.stats().peek)],
    [G_VIEW, 'حالت محرمانه', ['Alt+H'], alt('KeyH')],
    [G_BP, 'کارها', ['Alt+T'], alt('KeyT')],
    [G_BP, 'دربارهٔ بله‌پچ و تنظیمات', [], () => BP.about && BP.about.open(), () => has('about')],
    [G_BP, 'فهرست همهٔ میان‌برها', ['?'], () => openHelp()],
    [G_BP, 'پنجرهٔ فرمان', ['Ctrl+K'], null],
  ];
  // Keys that work only in a place: shown in the shortcut list.
  const actionKeys = () => (BP.menuKeys ? BP.menuKeys.ACTIONS.map((a) => [a.name, [a.key]]) : []);
  const PLACES = () => [
    ['فهرست گفت‌وگوها (بدون گفت‌وگوی باز، یا پس از Alt+L)', [
      ['نشان گذاشتن روی گفت‌وگوی بالا و پایین', ['↑', '↓']],
      ['اول و آخر فهرست، یک صفحه بالا و پایین', ['Home', 'End', 'PageUp', 'PageDown']],
      ['باز کردن گفت‌وگوی نشان‌دار', ['Enter']],
      ['منوی بله برای گفت‌وگوی نشان‌دار', ['کلید منو', 'Shift+F10']],
      ['برداشتن نشان، یا بازگشت به جعبهٔ پیام', ['Esc']],
    ]],
    ['جعبهٔ پیام', [
      ['یک صفحه بالا و پایین در پیام‌های گفت‌وگو', ['PageUp', 'PageDown']],
    ]],
    ['حالت پیام‌ها (پس از Alt+↑)', [
      ['پیام بالا و پایین', ['↑', '↓']],
      ['اولین و آخرین پیام روی صفحه', ['Home', 'End']],
      ['اولین پیام خود گفت‌وگو (Home دوباره) و آخرین پیام آن', ['Ctrl+Home', 'Ctrl+End']],
      ['منوی بله برای پیام نشان‌دار', ['Enter', 'Space', 'کلید منو']],
      ['در حالت انتخاب بله: تیک زدن پیام', ['Space']],
      ['بازگشت به جعبهٔ پیام', ['Esc']],
    ]],
    ['کار با یک کلید روی پیام نشان‌دار (یا وقتی منوی پیام باز است)', actionKeys()],
    ['منوهای بله (پیام و گفت‌وگو)', [
      ['گزینهٔ بالا و پایین', ['↑', '↓', 'Tab']],
      ['اجرای گزینهٔ نشان‌دار', ['Enter', 'Space']],
      ['بستن منو', ['Esc']],
    ]],
    ['پنجره‌های بله‌پچ (کارها، برگزیده‌ها، یادداشت‌ها، …)', [
      ['دکمه یا ردیف بالا، پایین، راست و چپ', ['↑', '↓', '←', '→']],
      ['اجرای دکمهٔ نشان‌دار', ['Enter', 'Space']],
      ['بستن پنجره', ['Esc']],
    ]],
    ['کلیدهای خود بله', [
      ['بستن گفت‌وگو یا منو', ['Esc']],
      ['ویرایش آخرین پیام خودتان (جعبهٔ پیام خالی)', ['↑']],
      ['انتخاب پیام برای پاسخ', ['Ctrl+↑', 'Ctrl+↓']],
      ['جستجو در گفت‌وگو و جستجوی گفت‌وگوها', ['Ctrl+F', 'Ctrl+Shift+F']],
      ['حرکت در نتایج جستجوی بله (با بله‌پچ)', ['↑', '↓', 'Enter']],
      ['انتخاب گفت‌وگو در پنجرهٔ بازارسال (با بله‌پچ)', ['↑', '↓', 'Enter']],
    ]],
  ];

  // ---------- the command window ----------
  let win = null; // {back, box, input, list, rows, index, prev}
  const norm = (s) => String(s || '').toLowerCase().replace(/[‌‏‎]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
  const kbdList = (keys) => BP.el('span', { class: 'bp-kp-keys' }, keys.map((k) => BP.el('kbd', { text: k })));

  function chatItems() {
    const out = [], seen = new Set();
    const push = (key, name, recent) => {
      key = String(key);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ kind: 'chat', key, name: name || 'گفت‌وگوی بی‌نام', recent });
    };
    let recent = [];
    try { recent = BP.recentChats ? BP.recentChats.state().items || [] : []; } catch (_) { recent = []; }
    let all = [];
    try { const r = BP.data('chats'); if (r && r.ok) all = r.list; else stats.noChats += 1; } catch (_) { stats.noChats += 1; }
    const nameOf = new Map(all.map((x) => [String(x.uid), x.name]));
    for (const r of recent) if (r && r.key) push(r.key, r.name || nameOf.get(String(r.key)), true);
    for (const x of all) push(x.uid, x.name, false);
    return out;
  }
  function commandItems() {
    return COMMANDS.filter((c) => c[3] && (!c[4] || c[4]())).map((c) => ({ kind: 'cmd', group: c[0], name: c[1], keys: c[2], run: c[3] }));
  }
  function results(q) {
    const cmds = commandItems();
    const chats = chatItems();
    if (!q) return [{ head: 'گفت‌وگوهای اخیر' }, ...chats.filter((c) => c.recent).slice(0, 6), { head: 'فرمان‌ها' }, ...cmds];
    const n = norm(q);
    const hit = (s) => norm(s).includes(n);
    const c1 = cmds.filter((c) => hit(c.name) || hit(c.group) || c.keys.some((k) => norm(k) === n));
    const c2 = chats.filter((c) => hit(c.name)).slice(0, 30);
    const out = [];
    if (c2.length) out.push({ head: 'گفت‌وگوها' }, ...c2);
    if (c1.length) out.push({ head: 'فرمان‌ها' }, ...c1);
    return out;
  }
  function draw() {
    const items = results(win.input.value.trim());
    win.rows = items.filter((x) => !x.head);
    if (win.index >= win.rows.length) win.index = Math.max(0, win.rows.length - 1);
    const nodes = [];
    let i = 0;
    for (const it of items) {
      if (it.head) { nodes.push(BP.el('div', { class: 'bp-kp-head', text: it.head })); continue; }
      const idx = i++;
      const ico = BP.el('span', { class: 'bp-kp-ico' }, it.kind === 'chat' ? BP.avatar(it.key, it.name) : BP.el('span', { text: '⌘' }));
      const row = BP.el('div', { class: 'bp-kp-row', 'data-i': String(idx), role: 'option',
        onmousemove: () => { if (win.index !== idx) { win.index = idx; paint(); } },
        onclick: () => { win.index = idx; run(); } }, [
        ico,
        BP.el('span', { class: 'bp-kp-title', text: it.name }, it.kind === 'cmd' ? null : null),
        it.kind === 'cmd' && it.keys.length ? kbdList(it.keys) : it.kind === 'chat' && it.recent ? BP.el('span', { class: 'bp-kp-sub', text: 'اخیر' }) : null,
      ]);
      nodes.push(row);
    }
    win.list.replaceChildren(...(nodes.length ? nodes : [BP.el('div', { class: 'bp-kp-empty', text: 'چیزی پیدا نشد' })]));
    paint();
  }
  function paint() {
    for (const r of win.list.querySelectorAll('.bp-kp-row')) {
      const on = Number(r.getAttribute('data-i')) === win.index;
      if (on) { r.setAttribute('data-on', ''); r.scrollIntoView({ block: 'nearest' }); } else r.removeAttribute('data-on');
    }
  }
  function close(restore) {
    if (!win) return;
    const prev = win.prev;
    win.back.remove();
    win.box.remove();
    win = null;
    if (restore && prev && prev.isConnected && prev.focus) try { prev.focus({ preventScroll: true }); } catch (_) { /* gone */ }
  }
  function run() {
    const it = win && win.rows[win.index];
    if (!it) return;
    close(true);
    if (it.kind === 'chat') {
      stats.chats += 1;
      if (BP.recentChats) BP.recentChats.openKey(it.key, 'explicit');
      else BP.navigate('/chat?uid=' + encodeURIComponent(it.key));
      return;
    }
    stats.runs += 1;
    setTimeout(() => BP.safe(it.run)(), 0);
  }
  function openPalette() {
    if (win) { close(true); return; }
    closeHelp();
    stats.opens += 1;
    const prev = document.activeElement;
    const input = BP.el('input', { class: 'bp-kp-input', type: 'text', placeholder: 'نام گفت‌وگو یا فرمان…', spellcheck: 'false', autocomplete: 'off' });
    const list = BP.el('div', { class: 'bp-kp-list', role: 'listbox' });
    const foot = BP.el('div', { class: 'bp-kp-foot' }, [
      BP.el('span', { text: '↑ ↓ انتخاب' }), BP.el('span', { text: 'Enter اجرا' }), BP.el('span', { text: 'Esc بستن' }), BP.el('span', { text: '? همهٔ میان‌برها (بیرون از جعبه‌ها)' }),
    ]);
    const box = BP.el('div', { class: 'bp-ui bp-kp', role: 'dialog', 'aria-label': 'پنجرهٔ فرمان بله‌پچ' }, [input, list, foot]);
    const back = BP.el('div', { class: 'bp-ui bp-kp-back', onclick: () => close(true) });
    BP.isolate(box);
    document.body.append(back, box);
    win = { back, box, input, list, rows: [], index: 0, prev };
    input.addEventListener('input', () => { win.index = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = win.rows.length;
        if (n) win.index = (win.index + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        paint();
      } else if (e.key === 'Enter') { e.preventDefault(); run(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault();
        win.index = Math.max(0, Math.min(win.rows.length - 1, win.index + (e.key === 'PageDown' ? 8 : -8)));
        paint();
      }
    });
    draw();
    input.focus();
  }

  // ---------- the shortcut list ----------
  let help = null;
  function closeHelp() {
    if (!help) return;
    const prev = help.prev;
    help.back.remove();
    help.box.remove();
    help = null;
    if (prev && prev.isConnected && prev.focus) try { prev.focus({ preventScroll: true }); } catch (_) { /* gone */ }
  }
  function openHelp() {
    if (help) { closeHelp(); return; }
    close(false);
    stats.helps += 1;
    const groups = new Map();
    for (const c of COMMANDS) {
      if (!c[2].length) continue;
      if (!groups.has(c[0])) groups.set(c[0], []);
      groups.get(c[0]).push([c[1], c[2]]);
    }
    const section = (title, rows) => BP.el('div', { class: 'bp-kh-group' }, [
      BP.el('h3', { text: title }),
      ...rows.map(([name, keys]) => BP.el('div', { class: 'bp-kh-row' }, [BP.el('span', { text: name }), kbdList(keys)])),
    ]);
    const x = BP.el('button', { class: 'bp-kh-x', type: 'button', title: 'بستن (Esc)', 'aria-label': 'بستن', text: '×', onclick: closeHelp });
    const box = BP.el('div', { class: 'bp-ui bp-kh', role: 'dialog', 'aria-label': 'میان‌برهای بله‌پچ', tabindex: '-1' }, [
      BP.el('div', { class: 'bp-kh-top' }, [BP.el('h2', { text: 'میان‌برهای صفحه‌کلید' }), x]),
      BP.el('p', { class: 'bp-kh-note', text: 'کلیدها با جای حرف روی صفحه‌کلید کار می‌کنند، پس با صفحه‌کلید فارسی هم همین‌ها هستند. Ctrl+K پنجرهٔ فرمان را باز می‌کند: نام گفت‌وگو یا فرمان را بنویسید و Enter بزنید.' }),
      BP.el('div', { class: 'bp-kh-cols' }, [
        ...Array.from(groups, ([g, rows]) => section(g, rows)),
        ...PLACES().map(([g, rows]) => section(g, rows)),
      ]),
    ]);
    const back = BP.el('div', { class: 'bp-ui bp-kp-back', onclick: closeHelp });
    BP.isolate(box);
    document.body.append(back, box);
    help = { back, box, prev: document.activeElement };
    box.focus({ preventScroll: true });
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    if (help && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeHelp(); return; }
    if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.code === 'KeyK') {
      e.preventDefault();
      e.stopPropagation();
      openPalette();
      return;
    }
    const q = (e.key === '?' || e.key === '؟' || (e.shiftKey && e.code === 'Slash')) && !e.ctrlKey && !e.altKey && !e.metaKey;
    if (!q) return;
    const a = document.activeElement;
    if (editable(a) || (a && a.closest && a.closest('.bp-ui') && !(help && help.box.contains(a)))) return;
    e.preventDefault();
    e.stopPropagation();
    openHelp();
  }, true);

  BP.palette = { open: openPalette, close: () => close(true), help: openHelp, closeHelp, isOpen: () => !!win, helpOpen: () => !!help, COMMANDS, stats: () => ({ ...stats }) };
})();
