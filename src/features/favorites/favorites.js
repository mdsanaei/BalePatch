// Feature: favourite chats on Alt+1 … Alt+9.
//  - Nine numbered slots; slot n opens with Alt+n from anywhere in Bale. Any slot can be filled, in any order.
//  - The star among the header's buttons (or Alt+0) asks which number to put the open chat on (or takes it off).
//  - «برگزیده» at the foot of the nav rail shows the nine slots: fill any of them from all of Bale's chats, move, swap,
//    take off, open.
// Saved in chrome.storage.local under 'favorites.items' = an array of up to nine entries, { key, name, avatar } or null
// for an empty slot (index = slot - 1). Older versions stored a packed list, which reads the same.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.headerButton || BP.favoritesReady) return;
  BP.favoritesReady = true;

  const KEY = 'favorites.items';
  const MAX = 9;
  const STAR = '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>';
  const fa = BP.faDigits;
  let items = [];
  const norm = (v) => {
    const a = (Array.isArray(v) ? v : []).slice(0, MAX).map((x) => (x && x.key ? x : null));
    while (a.length && !a[a.length - 1]) a.pop();
    return a;
  };
  // 0.4.11 and before, a group or channel chosen from the list of all chats was saved under its bare peer id, which
  // Bale's address reads as a person (the address uses id + 2^32 for groups). Such an entry is moved to the address id
  // once Bale's chat list is loaded, only when that chat has the same name.
  let repaired = false;
  function repairGroupKeys() {
    if (repaired || !BP.data) return;
    const res = BP.data('chats');
    if (!res || !res.ok) return;
    repaired = true;
    const byUid = new Map(res.list.map((x) => [x.uid, x.name]));
    let changed = false;
    items = items.map((it) => {
      if (!it || !/^\d+$/.test(it.key) || byUid.has(it.key)) return it;
      const enc = String(Number(it.key) + 4294967296);
      if (byUid.has(enc) && (!it.name || byUid.get(enc) === it.name)) { changed = true; return { ...it, key: enc }; }
      return it;
    });
    if (changed) save();
  }
  document.addEventListener('balepatch:data-changed', repairGroupKeys);
  BP.storage.get(KEY, []).then((v) => { items = norm(v); BP.refreshHeader(); repairGroupKeys(); setTimeout(repairGroupKeys, 4000); });
  BP.storage.onChange(KEY, (v) => { items = norm(v); BP.refreshHeader(); });
  const save = () => { items = norm(items); return BP.storage.set(KEY, items); };
  const indexOf = (key) => items.findIndex((it) => it && it.key === key);
  const count = () => items.filter(Boolean).length;
  const firstFree = () => { for (let i = 0; i < MAX; i++) if (!items[i]) return i; return -1; };
  const entryFor = (chat) => ({ key: chat.key, name: chat.name || BP.chatName(chat.key) || 'گفت‌وگو', avatar: chat.avatar || BP.chatAvatar(chat.key) || null });

  // Put a chat on slot i. If the chat already sits on another slot, the two slots trade places; whatever was on slot i
  // otherwise leaves the favourites.
  function setSlot(i, chat) {
    const j = indexOf(chat.key);
    if (j === i) return null;
    const old = items[i] || null;
    while (items.length < MAX) items.push(null);
    items[i] = j >= 0 ? items[j] : entryFor(chat);
    if (j >= 0) items[j] = old;
    save();
    return { replaced: j >= 0 ? null : old, swapped: j >= 0 && old ? old : null };
  }
  function move(i, d) {
    const k = i + d;
    if (k < 0 || k >= MAX) return;
    while (items.length < MAX) items.push(null);
    const t = items[i]; items[i] = items[k]; items[k] = t;
    save();
  }
  function remove(i) { if (items[i]) { items[i] = null; save(); } }
  function openKey(key) {
    closePanel();
    if (BP.chatKey() === key) return;
    if (BP.recentChats) BP.recentChats.openKey(key, 'explicit');
    else BP.navigate(BP.recentChatsHistory.chatPath(BP.recentChatsHistory.keyToRef(key)));
  }

  function openNumber(n) {
    const it = items[n - 1];
    if (!it) { BP.toast(count() ? `برگزیدهٔ شمارهٔ ${fa(n)} خالی است` : 'هنوز برگزیده‌ای ندارید؛ دکمهٔ «برگزیده» پایین نوار کناری یا ستارهٔ بالای گفت‌وگو را بزنید'); return; }
    if (BP.chatKey() === it.key) return;
    openKey(it.key);
  }

  // Keep the stored name and picture fresh when a favourite chat is open (names change, pictures load late).
  BP.onUrlChange(() => setTimeout(refreshInfo, 1500));
  function refreshInfo() {
    const key = BP.chatKey();
    const i = indexOf(key);
    if (i < 0) return;
    const name = BP.chatName(key), avatar = BP.chatAvatar(key);
    if ((name && name !== items[i].name) || (avatar && avatar !== items[i].avatar)) {
      items[i] = { ...items[i], name: name || items[i].name, avatar: avatar || items[i].avatar };
      save();
    }
  }

  // ---- the star's question: which number? ----
  let ask = null;
  function closeAsk() {
    if (!ask) return;
    ask.remove();
    ask = null;
    window.removeEventListener('keydown', onAskKey, true);
    window.removeEventListener('mousedown', onAskDown, true);
  }
  function onAskKey(e) {
    if (!ask) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAsk(); return; }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); const b = ask.querySelector(`[data-slot="${m[1]}"]`); if (b) b.click(); }
  }
  function onAskDown(e) { if (ask && !ask.contains(e.target) && !(e.target.closest && e.target.closest('[data-bp-hdr="favorite"]'))) closeAsk(); }
  function askSlot(key) {
    key = key || BP.chatKey();
    if (!key) { BP.toast('اول یک گفت‌وگو را باز کنید'); return; }
    if (ask) { closeAsk(); return; }
    const name = BP.chatName(key) || 'این گفت‌وگو';
    const at = indexOf(key);
    const rows = [];
    for (let i = 0; i < MAX; i++) {
      const it = items[i];
      const mine = i === at;
      const sub = mine ? 'همین گفت‌وگو' : it ? (at >= 0 ? `جایش با «${it.name}» عوض می‌شود` : `جای «${it.name}» را می‌گیرد`) : 'خالی';
      const b = BP.el('button', { type: 'button', class: 'bp-fav-slot' + (mine ? ' bp-fav-slot-mine' : '') + (it && !mine ? ' bp-fav-slot-full' : ''), 'data-slot': String(i + 1), title: sub }, [
        BP.el('span', { class: 'bp-fav-num' + (it ? '' : ' bp-fav-num-empty'), text: fa(i + 1) }),
        BP.el('span', { class: 'bp-fav-slot-name', text: it ? it.name : 'خالی', dir: 'auto' }),
      ]);
      b.addEventListener('click', () => {
        closeAsk();
        if (mine) return;
        const r = setSlot(i, { key, name });
        BP.toast(`«${name}» برگزیدهٔ شمارهٔ ${fa(i + 1)} شد (Alt+${fa(i + 1)})` + (r && r.replaced ? `؛ «${r.replaced.name}» از برگزیده‌ها برداشته شد` : r && r.swapped ? `؛ «${r.swapped.name}» به شمارهٔ ${fa(at + 1)} رفت` : ''));
        BP.refreshHeader();
      });
      rows.push(b);
    }
    const foot = at >= 0
      ? BP.el('button', { type: 'button', class: 'bp-link bp-fav-off', text: 'برداشتن از برگزیده‌ها', onclick: () => { closeAsk(); remove(at); BP.toast(`«${name}» از برگزیده‌ها برداشته شد`); BP.refreshHeader(); } })
      : null;
    ask = BP.isolate(BP.el('div', { class: 'bp-fav-pop bp-fav-ask bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'شمارهٔ برگزیده' }, [
      BP.el('div', { class: 'bp-fav-head' }, [BP.el('div', { class: 'bp-fav-title', text: at >= 0 ? `«${name}» برگزیدهٔ ${fa(at + 1)} است؛ شمارهٔ تازه؟` : `«${name}» روی کدام شماره باشد؟` })]),
      BP.el('div', { class: 'bp-fav-grid' }, rows),
      BP.el('div', { class: 'bp-fav-foot' }, [BP.el('span', { text: 'شماره را بزنید یا روی صفحه‌کلید ۱ تا ۹ را فشار دهید. ' }), foot]),
    ]));
    document.body.append(ask);
    const anchor = document.querySelector('[data-bp-hdr="favorite"]');
    const w = ask.offsetWidth, h = ask.offsetHeight;
    if (anchor && anchor.getBoundingClientRect().width) {
      const r = anchor.getBoundingClientRect();
      Object.assign(ask.style, { top: Math.min(innerHeight - h - 8, r.bottom + 6) + 'px', left: Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px' });
    } else Object.assign(ask.style, { top: '12vh', left: Math.max(8, innerWidth / 2 - w / 2) + 'px' });
    window.addEventListener('keydown', onAskKey, true);
    window.addEventListener('mousedown', onAskDown, true);
    const focus = ask.querySelector('.bp-fav-slot-mine') || ask.querySelector(`[data-slot="${firstFree() + 1}"]`) || ask.querySelector('.bp-fav-slot');
    if (focus) focus.focus();
  }

  BP.headerButton({
    id: 'favorite', order: 1,
    build(key) {
      const i = indexOf(key);
      const label = i >= 0 ? `برگزیدهٔ شمارهٔ ${fa(i + 1)} (Alt+${fa(i + 1)}) — برای تغییر شماره یا برداشتن بزنید` : 'افزودن به برگزیده‌ها (Alt+0)';
      return BP.iconButton(STAR, label, () => askSlot(key), i >= 0 ? 'bp-on' : '');
    },
  });

  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const m = /^Digit([0-9])$/.exec(e.code);
    if (!m) return;
    e.preventDefault();
    e.stopPropagation();
    const n = Number(m[1]);
    if (n === 0) askSlot();
    else openNumber(n);
  }, true);

  // ---- the panel opened from the rail ----
  let pop = null;
  const ICONS = {
    up: '<path d="M6 14l6-6 6 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    down: '<path d="M6 10l6 6 6-6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    swap: '<path d="M5 8h12l-3-3M19 16H7l3 3" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    del: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  };
  const small = (icon, label, fn) => BP.iconButton(icon, label, (e) => { e.stopPropagation(); fn(); }, 'bp-keep-stroke bp-fav-act');
  const gap = () => BP.el('span', { class: 'bp-fav-gap' });

  function slots() {
    const rows = [];
    const here = BP.chatKey();
    for (let i = 0; i < MAX; i++) {
      const it = items[i];
      const num = BP.el('span', { class: 'bp-fav-num' + (it ? '' : ' bp-fav-num-empty'), text: fa(i + 1) });
      if (it) {
        const row = BP.el('div', { class: 'bp-row bp-fav-row', role: 'button', tabindex: '0', title: `باز کردن (Alt+${fa(i + 1)})` }, [
          num, BP.avatar(it.key, it.name, it.avatar),
          BP.el('div', { class: 'bp-text' }, [
            BP.el('div', { class: 'bp-name', text: it.name || 'گفت‌وگوی بی‌نام', dir: 'auto' }),
            BP.el('div', { class: 'bp-sub', text: `Alt+${fa(i + 1)}` + (it.key === here ? ' · همین‌جا هستید' : '') }),
          ]),
          BP.el('div', { class: 'bp-fav-acts' }, [
            i > 0 ? small(ICONS.up, 'یک شماره بالاتر', () => move(i, -1)) : gap(),
            i < MAX - 1 ? small(ICONS.down, 'یک شماره پایین‌تر', () => move(i, 1)) : gap(),
            small(ICONS.swap, 'گذاشتن گفت‌وگوی دیگری روی این شماره', () => chooser(i)),
            small(ICONS.del, 'برداشتن از برگزیده‌ها', () => remove(i)),
          ]),
        ]);
        row.addEventListener('click', () => openKey(it.key));
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter') openKey(it.key); });
        rows.push(row);
      } else {
        const row = BP.el('div', { class: 'bp-row bp-fav-row bp-fav-add', role: 'button', tabindex: '0', title: `گذاشتن یک گفت‌وگو روی Alt+${fa(i + 1)}` }, [
          num,
          BP.el('div', { class: 'bp-text' }, [BP.el('div', { class: 'bp-name', text: '+ افزودن گفت‌وگو' })]),
        ]);
        row.addEventListener('click', () => chooser(i));
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter') chooser(i); });
        rows.push(row);
      }
    }
    return rows;
  }

  // All chats Bale has loaded (from its store), with the open chat and the recent ones first. If Bale's data cannot be
  // read, only the open chat and the recent ones are offered.
  function candidates() {
    const out = [];
    const seen = new Set();
    const push = (c) => { if (c && c.key && !seen.has(c.key)) { seen.add(c.key); out.push(c); } };
    const here = BP.chatKey();
    if (here) push({ key: here, name: BP.chatName(here) || 'گفت‌وگوی باز', avatar: BP.chatAvatar(here), current: true });
    const recent = BP.recentChats ? BP.recentChats.state().items || [] : [];
    const res = BP.data('chats');
    const all = res.ok ? res.list : [];
    const nameOf = new Map(all.map((x) => [x.uid, x.name]));
    for (const r of recent.slice(0, 8)) if (r && r.key) push({ key: r.key, name: r.name || nameOf.get(r.key), avatar: r.avatar, recent: true });
    for (const x of all) push({ key: x.uid, name: x.name, avatar: BP.chatAvatar(x.uid) });
    for (const r of recent.slice(8)) if (r && r.key) push({ key: r.key, name: r.name, avatar: r.avatar, recent: true });
    return { list: out, full: res.ok, reason: res.ok ? '' : res.reason || 'no-answer' };
  }

  function chooser(i) {
    if (!pop) return;
    const list = BP.el('div', { class: 'bp-fav-list' });
    const found = candidates();
    const input = BP.el('input', { class: 'bp-fav-search', type: 'text', placeholder: found.full ? `جستجو در همهٔ گفت‌وگوها (${fa(found.list.length)})` : 'جستجو در گفت‌وگوهای اخیر', dir: 'auto' });
    const SHOW = 80;
    const draw = () => {
      const q = input.value.trim();
      const all = found.list.filter((c) => !q || (c.name || '').includes(q));
      const rows = all.slice(0, SHOW).map((c) => {
        const at = indexOf(c.key);
        const note = [c.current ? 'گفت‌وگوی باز' : c.recent ? 'اخیر' : '', at >= 0 ? `اکنون برگزیدهٔ ${fa(at + 1)}` + (at !== i ? '؛ جایشان عوض می‌شود' : '') : ''].filter(Boolean).join(' · ');
        const row = BP.el('div', { class: 'bp-row bp-fav-row' + (at === i ? ' bp-fav-taken' : ''), role: 'button', tabindex: '0' }, [
          BP.avatar(c.key, c.name, c.avatar),
          BP.el('div', { class: 'bp-text' }, [BP.el('div', { class: 'bp-name', text: c.name || 'گفت‌وگوی بی‌نام', dir: 'auto' }), BP.el('div', { class: 'bp-sub', text: note })]),
        ]);
        const pick = () => { if (at === i) return; setSlot(i, c); drawPanel(); };
        row.addEventListener('click', pick);
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
        return row;
      });
      if (all.length > SHOW) rows.push(BP.el('div', { class: 'bp-fav-none', text: `${fa(all.length - SHOW)} گفت‌وگوی دیگر هم هست؛ چند حرف از نام را بنویسید.` }));
      list.replaceChildren(...(rows.length ? rows : [BP.el('div', { class: 'bp-fav-none', text: 'گفت‌وگویی با این نام پیدا نشد. اگر گفت‌وگو قدیمی است، آن را یک بار در بله باز کنید و ستارهٔ بالای صفحه را بزنید.' })]));
    };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const first = list.querySelector('.bp-fav-row:not(.bp-fav-taken)'); if (first) first.click(); } });
    const head = BP.el('div', { class: 'bp-fav-head' }, [
      BP.el('div', { class: 'bp-fav-title', text: items[i] ? `جایگزین برگزیدهٔ ${fa(i + 1)}` : `برگزیدهٔ ${fa(i + 1)} (Alt+${fa(i + 1)})` }),
      BP.el('button', { type: 'button', class: 'bp-link', text: 'بازگشت', onclick: drawPanel }),
    ]);
    const warn = found.full ? null : BP.el('div', { class: 'bp-fav-warn', text: `فهرست همهٔ گفت‌وگوها از بله خوانده نشد (کد ${found.reason})؛ فقط گفت‌وگوی باز و گفت‌وگوهای اخیر آمده‌اند.` });
    pop.replaceChildren(head, BP.el('div', { class: 'bp-fav-pad' }, [input]), warn || '', list);
    draw();
    place();
    input.focus();
  }

  function drawPanel() {
    if (!pop) return;
    const head = BP.el('div', { class: 'bp-fav-head' }, [
      BP.el('div', { class: 'bp-fav-title', text: 'برگزیده‌ها' }),
      BP.el('span', { class: 'bp-fav-keys', text: 'Alt+1 … Alt+9', dir: 'ltr' }),
      BP.el('button', { type: 'button', class: 'bp-fav-x', text: '×', title: 'بستن (Esc)', 'aria-label': 'بستن', onclick: closePanel }),
    ]);
    const foot = BP.el('div', { class: 'bp-fav-foot', text: 'روی هر شماره بزنید تا گفت‌وگویش باز شود، یا روی «+ افزودن» تا گفت‌وگویی رویش بگذارید. ستارهٔ بالای گفت‌وگو (Alt+0) هم می‌پرسد گفت‌وگوی باز روی کدام شماره برود.' });
    pop.replaceChildren(head, BP.el('div', { class: 'bp-fav-list' }, slots()), foot);
    place();
  }

  // Beside the rail, on the side facing the page, its foot level with the button's foot.
  function place() {
    if (!pop) return;
    const btn = BP.railElement('favorites');
    const rail = document.querySelector('[data-sentry-component="NavigationFC"]');
    const anchor = rail || btn;
    if (!anchor) { Object.assign(pop.style, { left: '50%', top: '10vh', transform: 'translateX(-50%)' }); return; }
    const r = anchor.getBoundingClientRect();
    const b = btn ? btn.getBoundingClientRect() : r;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = r.left + r.width / 2 > innerWidth / 2 ? r.left - w - 8 : r.right + 8;
    const top = Math.max(8, Math.min(innerHeight - h - 8, b.bottom - h));
    Object.assign(pop.style, { left: Math.max(8, Math.min(innerWidth - w - 8, left)) + 'px', top: top + 'px', transform: '' });
  }
  function onKey(e) { if (e.key === 'Escape' && pop) { e.preventDefault(); e.stopPropagation(); closePanel(); } }
  function onDown(e) {
    const btn = BP.railElement('favorites');
    if (pop && !pop.contains(e.target) && !(btn && btn.contains(e.target))) closePanel();
  }
  function openPanel() {
    if (pop) { closePanel(); return; }
    closeAsk();
    if (BP.tasks) BP.tasks.closePanel();
    pop = BP.isolate(BP.el('div', { class: 'bp-fav-pop bp-ui', dir: 'rtl', role: 'dialog', 'aria-label': 'برگزیده‌ها' }));
    document.body.append(pop);
    drawPanel();
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
  }
  function closePanel() {
    if (!pop) return;
    pop.remove();
    pop = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('mousedown', onDown, true);
  }
  // Redraw the slots after any change (here, from the star, or from the popup) unless the chooser is open.
  BP.storage.onChange(KEY, () => { if (pop && pop.querySelector('.bp-fav-foot')) setTimeout(drawPanel, 0); });
  window.addEventListener('resize', place);

  const RAIL_STAR = '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" stroke="var(--bi-color, currentColor)" stroke-width="1.6" stroke-linejoin="round" fill="none"/>';
  BP.railButton({ id: 'favorites', order: 95, group: 'chats', bottom: true, title: 'برگزیده‌ها', label: 'برگزیده', icon: RAIL_STAR, keys: 'Alt+1 … Alt+9', isOn: () => !!pop,
    tip: 'نُه گفت‌وگوی برگزیده و کلید هر کدام؛ از همین‌جا می‌چینید، جابه‌جا می‌کنید یا برمی‌دارید.', onClick: openPanel });

  BP.favorites = { items: () => items.slice(), count, askSlot, setSlot, openNumber, openPanel, closePanel };
})();
