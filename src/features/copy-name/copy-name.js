// Feature: «رونوشت نام گفت‌وگو» (owner, 2026-12-03: «خیلی وقت‌ها می‌خواهم اسم گفتگویی که درش هستم (مخاطب، گروه، کانال، ...)
// رو کپی کنم. ولی هیچ راهی وجود نداره»). Bale draws the chat's name in the header as text that cannot be selected, and
// none of its menus copies it. Here: an item in the chat header's ⋮ menu, an item in the menu Bale opens on a right-click
// on a chat row, Alt+Shift+C (the open chat, or the chat marked in the list by the arrow keys when none is open) and a
// command in the Ctrl+K window. The name comes from Bale's store (data-main.js 'name': the name saved in contacts for a
// person, as Bale shows it, the title for a group or channel), else from the header or the chat list; emoji drawn as
// pictures in the header are kept as their characters. BP.copyName for the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.copyName) return;
  const st = { copies: 0, fromStore: 0, fromHeader: 0, fromList: 0, fromRow: 0, none: 0, menu: 0, row: 0, keys: 0, palette: 0, failed: 0 };
  const uidOf = (key) => String(key || '').split('#')[0];

  // The header's title p, with Bale's emoji pictures read back as their characters (img[alt]).
  function headerName() {
    const bars = Array.from(document.querySelectorAll('[aria-label="ChatAppBar"]')).filter((b) => b.getClientRects().length);
    const bar = bars[bars.length - 1];
    if (!bar) return '';
    for (const p of bar.querySelectorAll('p')) {
      if (p.closest('.bp-hdr')) continue;
      let t = '';
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 3) t += c.nodeValue;
          else if (c.nodeType === 1 && c.tagName === 'IMG') t += c.getAttribute('alt') || '';
          else if (c.nodeType === 1 && !c.classList.contains('bp-hdr')) walk(c);
        }
      };
      walk(p);
      t = t.replace(/\s+/g, ' ').trim();
      if (t) return t;
    }
    return '';
  }
  function nameOf(key, row) {
    const uid = uidOf(key);
    if (uid) {
      try {
        const r = BP.data('name', null, { uid });
        if (r && r.ok && r.name) { st.fromStore += 1; return r.name; }
      } catch (_) { /* fall through */ }
      if (uid === uidOf(BP.chatKey && BP.chatKey())) { const h = headerName(); if (h) { st.fromHeader += 1; return h; } }
      try {
        const r = BP.data('chats');
        const it = r && r.ok && r.list.find((x) => String(x.uid) === uid);
        if (it && it.name) { st.fromList += 1; return it.name; }
      } catch (_) { /* fall through */ }
    }
    if (row) {
      const p = row.querySelector('p, bdi, span');
      const t = p && p.textContent.replace(/\s+/g, ' ').trim();
      if (t) { st.fromRow += 1; return t; }
    }
    return '';
  }
  async function copy(key, row) {
    const name = nameOf(key, row);
    if (!name) { st.none += 1; BP.toast('نام این گفت‌وگو پیدا نشد'); return false; }
    let ok = false;
    try { ok = (await BP.copyText(name)) !== false; } catch (_) { ok = false; }
    if (!ok) { st.failed += 1; BP.toast('رونوشت نشد؛ مرورگر اجازهٔ نوشتن در حافظه را نداد'); return false; }
    st.copies += 1;
    BP.toast('نام رونوشت شد: ' + (name.length > 40 ? name.slice(0, 40) + '…' : name));
    return true;
  }

  const ICON = '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1M11 13h6M11 17h4"/>';
  if (BP.chatMenu) BP.chatMenu.add({
    id: 'copy-name', icon: ICON, title: 'رونوشت نام گفت‌وگو',
    onPick(t) { st.menu += 1; BP.chatMenu.close(); copy((t && t.key) || BP.chatKey()); },
  });
  if (BP.rowMenu) BP.rowMenu.add({
    id: 'copy-name-row', icon: ICON, title: 'رونوشت نام',
    onPick(t) { st.row += 1; BP.rowMenu.close(); copy(t && t.uid, t && t.row); },
  });

  function run() {
    const key = BP.chatKey && BP.chatKey();
    if (key) return copy(key);
    const row = BP.listKeys && BP.listKeys.marked && BP.listKeys.marked();
    if (row) return copy(row.getAttribute('data-bp-uid') || row.getAttribute('data-bp-key'), row);
    BP.toast('اول یک گفت‌وگو را باز کنید');
    return false;
  }
  window.addEventListener('keydown', (e) => {
    if (!(e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') || e.repeat) return;
    e.preventDefault();
    e.stopPropagation();
    st.keys += 1;
    run();
  }, true);

  BP.copyName = { run: () => { st.palette += 1; return run(); }, nameOf: (key) => nameOf(key), stats: () => Object.assign({}, st) };
})();
