// BalePatch popup (the icon in Chrome's toolbar): manage ready-made texts, favourites, tasks, reminders and notes, see the
// shortcuts, and switch privacy mode. Reads and writes only chrome.storage.local; «باز کردن» asks the background worker
// to open the chat in Bale's tab.
(function () {
  'use strict';
  const H = window.BalePatch && window.BalePatch.recentChatsHistory;
  const store = chrome.storage.local;
  const $ = (sel) => document.querySelector(sel);
  const panel = $('#panel');
  let tab = 'snippets';
  try { tab = localStorage.getItem('bp-popup-tab') || 'snippets'; } catch (_) { /* ignore */ }

  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  function faDateTime(ts) {
    const d = new Date(ts);
    const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', weekday: 'long' }).format(d);
    const time = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return `${date}، ${time}`;
  }
  function el(tag, props, children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2).toLowerCase(), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children || [])) if (c) n.append(c);
    return n;
  }
  const get = async (key, fallback) => { const r = await store.get(key); return r[key] === undefined ? fallback : r[key]; };
  const set = (key, value) => store.set({ [key]: value });
  const btn = (text, onclick, cls) => el('button', { type: 'button', class: cls || 'link', text, onclick });
  const empty = (text) => el('div', { class: 'empty', text });
  function openChat(key, date) {
    chrome.runtime.sendMessage({ type: 'bp-open-chat', key, date: date || null }, () => { void chrome.runtime.lastError; window.close(); });
  }
  const chatLabel = (key) => (H ? `شناسه ${fa(H.keyToRef(key).uid)}` : key);

  // ---- ready-made texts ----
  async function snippets() {
    const items = await get('snippets.items', []);
    const save = (list) => set('snippets.items', list);
    const form = (it) => {
      const name = el('input', { class: 'input', type: 'text', placeholder: 'نام کوتاه (با ;نام صدا زده می‌شود)', value: it ? it.name : '' });
      const text = el('textarea', { class: 'input ta', placeholder: 'متن؛ مارک‌داون هم به قالب بله تبدیل می‌شود', dir: 'auto' });
      text.value = it ? it.text : '';
      const ok = btn('ذخیره', async () => {
        const n = name.value.trim().replace(/\s+/g, ' '), t = text.value.replace(/\s+$/, '');
        if (!n || !t.trim()) { (n ? text : name).focus(); return; }
        const list = await get('snippets.items', []);
        if (it) Object.assign(list.find((x) => x.id === it.id) || {}, { name: n, text: t });
        else list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: n, text: t });
        await save(list);
      }, 'primary');
      return el('div', { class: 'form' }, [name, text, el('div', { class: 'row-end' }, [btn('انصراف', render), ok])]);
    };
    const head = el('div', { class: 'bar' }, [el('span', { class: 'hint', text: 'در جعبهٔ پیام ; یا ؛ بزنید، یا Alt+S.' }), btn('+ متن تازه', () => { head.after(form(null)); }, 'primary small')]);
    const rows = items.map((it) => {
      const row = el('div', { class: 'item' }, [
        el('div', { class: 'grow' }, [el('div', { class: 'name', text: ';' + it.name, dir: 'auto' }), el('div', { class: 'sub clip', text: it.text, dir: 'auto' })]),
        btn('ویرایش', () => row.replaceWith(form(it))),
        btn('حذف', async () => { if (confirm(`متن «${it.name}» حذف شود؟`)) await save(items.filter((x) => x.id !== it.id)); }, 'link danger'),
      ]);
      return row;
    });
    return [head, ...(rows.length ? rows : [empty('هنوز متن آماده‌ای ندارید.')])];
  }

  // ---- favourites ----
  async function favorites() {
    // Nine slots; an empty one is null (slot n = index n - 1).
    const raw = await get('favorites.items', []);
    const items = Array.from({ length: 9 }, (_, i) => (Array.isArray(raw) && raw[i] && raw[i].key ? raw[i] : null));
    const save = (list) => { const a = list.slice(); while (a.length && !a[a.length - 1]) a.pop(); return set('favorites.items', a); };
    const move = (i, d) => { const list = items.slice(); const t = list[i]; list[i] = list[i + d]; list[i + d] = t; save(list); };
    const rows = items.map((it, i) => (it ? el('div', { class: 'item' }, [
      el('span', { class: 'num', text: fa(i + 1) }),
      el('div', { class: 'grow' }, [el('div', { class: 'name', text: it.name || chatLabel(it.key), dir: 'auto' }), el('div', { class: 'sub', text: `Alt+${fa(i + 1)}` })]),
      i > 0 ? btn('▲', () => move(i, -1), 'link icon') : el('span', { class: 'icon-gap' }),
      i < 8 ? btn('▼', () => move(i, 1), 'link icon') : el('span', { class: 'icon-gap' }),
      btn('باز کردن', () => openChat(it.key)),
      btn('برداشتن', () => { const list = items.slice(); list[i] = null; save(list); }, 'link danger'),
    ]) : el('div', { class: 'item past' }, [el('span', { class: 'num', text: fa(i + 1) }), el('div', { class: 'grow' }, [el('div', { class: 'sub', text: 'خالی' })])])));
    return [el('div', { class: 'bar' }, [el('span', { class: 'hint', text: 'در بله: دکمهٔ «برگزیده» پایین نوار کناری، یا ستارهٔ بالای گفت‌وگو (Alt+0) که می‌پرسد روی کدام شماره برود.' })]),
      ...(items.some(Boolean) ? rows : [empty('هنوز برگزیده‌ای ندارید.')])];
  }

  // ---- reminders ----
  async function reminders() {
    const items = await get('reminders.items', []);
    const save = (list) => set('reminders.items', list);
    const now = Date.now();
    const upcoming = items.filter((r) => !r.fired).sort((a, b) => a.at - b.at);
    const past = items.filter((r) => r.fired).sort((a, b) => (b.firedAt || b.at) - (a.firedAt || a.at));
    const row = (r) => el('div', { class: 'item' + (r.fired ? ' past' : '') }, [
      el('div', { class: 'grow' }, [
        el('div', { class: 'name', text: faDateTime(r.at) + (r.fired ? ' (گذشته)' : r.at - now < 3600e3 ? ' (به‌زودی)' : '') }),
        el('div', { class: 'sub', text: [r.chatName || chatLabel(r.key), r.note].filter(Boolean).join(' — '), dir: 'auto' }),
        r.text ? el('div', { class: 'sub clip quote', text: r.text, dir: 'auto' }) : null,
      ]),
      btn('باز کردن', () => openChat(r.key, r.date)),
      btn('حذف', () => save(items.filter((x) => x.id !== r.id)), 'link danger'),
    ]);
    const out = [el('div', { class: 'bar' }, [el('span', { class: 'hint', text: 'روی هر پیام در بله کلیک راست کنید ← «یادآوری».' }),
      past.length ? btn('پاک کردن گذشته‌ها', () => save(upcoming), 'link') : null])];
    out.push(...(upcoming.length ? upcoming.map(row) : [empty('یادآوری پیش رویی ندارید.')]));
    if (past.length) out.push(el('div', { class: 'section', text: 'گذشته' }), ...past.slice(0, 20).map(row));
    return out;
  }

  // ---- notes ----
  // notes.items = { [key]: { name, updatedAt, list: [{ id, text, at, date?, quote? }] } }; the 0.4.0 shape { text } is
  // read as one note.
  const noteList = (n) => (n && Array.isArray(n.list) ? n.list : n && n.text ? [{ id: 'n0', text: n.text, at: n.updatedAt || 0 }] : []);
  async function notes() {
    const all = await get('notes.items', {});
    const chats = Object.entries(all).map(([k, n]) => [k, n, noteList(n)]).filter((x) => x[2].length)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    const saveList = (key, list) => {
      const next = { ...all };
      if (list.length) next[key] = { name: all[key].name || '', updatedAt: Date.now(), list }; else delete next[key];
      return set('notes.items', next);
    };
    const out = [el('div', { class: 'bar' }, [el('span', { class: 'hint', text: '«یادداشت خصوصی» در منوی ⋮ گفت‌وگو یا Alt+N در بله؛ برای یادداشت روی یک پیام، روی آن کلیک راست کنید.' })])];
    if (!chats.length) return [...out, empty('هنوز یادداشتی ننوشته‌اید.')];
    for (const [key, n, list] of chats) {
      out.push(el('div', { class: 'section' }, [el('span', { text: n.name || chatLabel(key), dir: 'auto' }), btn('باز کردن', () => openChat(key))]));
      for (const x of list.slice().sort((a, b) => b.at - a.at)) {
        const row = el('div', { class: 'item' }, [
          el('div', { class: 'grow' }, [
            x.date ? el('div', { class: 'sub clip quote', text: x.quote ? `روی پیام: ${x.quote}` : 'روی یک پیام', dir: 'auto' }) : null,
            el('div', { class: 'sub clip2 note-text', text: x.text, dir: 'auto' }),
          ]),
          x.date ? btn('پیام', () => openChat(key, x.date)) : null,
          btn('ویرایش', () => {
            const ta = el('textarea', { class: 'input ta', dir: 'auto' });
            ta.value = x.text;
            row.replaceWith(el('div', { class: 'form' }, [ta, el('div', { class: 'row-end' }, [btn('انصراف', render), btn('ذخیره', () => {
              const t = ta.value.replace(/\s+$/, '');
              saveList(key, t.trim() ? list.map((y) => (y.id === x.id ? { ...y, text: t, edited: Date.now() } : y)) : list.filter((y) => y.id !== x.id));
            }, 'primary')])]));
            ta.focus();
          }),
          btn('حذف', () => { if (confirm('این یادداشت حذف شود؟')) saveList(key, list.filter((y) => y.id !== x.id)); }, 'link danger'),
        ]);
        out.push(row);
      }
    }
    return out;
  }

  // ---- tasks ----
  // tasks.items = [{ id, key, chatName, date, sender, quote, title, due, important, done, at, doneAt, remId }]; a task's
  // unfired reminder (reminders.items, id remId) goes away when the task is done or deleted.
  async function tasks() {
    const items = await get('tasks.items', []);
    const dropRem = async (remId) => {
      if (!remId) return;
      const rem = await get('reminders.items', []);
      if (rem.some((r) => r.id === remId && !r.fired)) await set('reminders.items', rem.filter((r) => r.id !== remId));
    };
    const save = (list) => set('tasks.items', list);
    const now = Date.now();
    const open = items.filter((t) => !t.done).sort((a, b) => (a.important !== b.important ? (a.important ? -1 : 1) : !!a.due !== !!b.due ? (a.due ? -1 : 1) : a.due && b.due && a.due !== b.due ? a.due - b.due : b.at - a.at));
    const done = items.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    const row = (t) => {
      const late = !t.done && t.due && t.due < now;
      const meta = [t.chatName || (t.key ? chatLabel(t.key) : ''), t.due && !t.done ? (late ? 'مهلت گذشت: ' : 'مهلت: ') + faDateTime(t.due) : ''].filter(Boolean).join(' — ');
      return el('div', { class: 'item' + (t.done ? ' past' : '') }, [
        el('input', { type: 'checkbox', class: 'tick', title: t.done ? 'برگرداندن به کارهای باز' : 'انجام شد', checked: t.done, onchange: async (e) => {
          const list = await get('tasks.items', []);
          const x = list.find((y) => y.id === t.id);
          if (!x) return;
          x.done = e.target.checked;
          x.doneAt = x.done ? Date.now() : null;
          if (x.done) { await dropRem(x.remId); x.remId = null; }
          await save(list);
        } }),
        el('div', { class: 'grow' }, [
          el('div', { class: 'name' + (t.done ? ' strike' : ''), text: (t.important ? '❗ ' : '') + (t.title || t.quote || 'کار'), dir: 'auto' }),
          meta ? el('div', { class: 'sub' + (late ? ' late' : ''), text: meta, dir: 'auto' }) : null,
          t.quote && t.quote !== t.title ? el('div', { class: 'sub clip quote', text: t.quote, dir: 'auto' }) : null,
        ]),
        t.key ? btn(t.date ? 'پیام' : 'باز کردن', () => openChat(t.key, t.date)) : null,
        btn('حذف', async () => { if (!confirm('این کار حذف شود؟')) return; await dropRem(t.remId); await save((await get('tasks.items', [])).filter((x) => x.id !== t.id)); }, 'link danger'),
      ]);
    };
    const out = [el('div', { class: 'bar' }, [el('span', { class: 'hint', text: 'روی پیام در بله کلیک راست کنید ← «افزودن به کارها»؛ فهرست کامل: Alt+T یا دکمهٔ «کارها».' }),
      done.length ? btn('پاک کردن انجام‌شده‌ها', async () => { if (confirm('کارهای انجام‌شده پاک شوند؟')) await save((await get('tasks.items', [])).filter((x) => !x.done)); }, 'link') : null])];
    out.push(...(open.length ? open.map(row) : [empty(items.length ? 'کار بازی نمانده است.' : 'هنوز کاری ندارید.')]));
    if (done.length) out.push(el('div', { class: 'section', text: 'انجام‌شده' }), ...done.slice(0, 30).map(row));
    return out;
  }

  // ---- settings and shortcuts ----
  async function keys() {
    const auto = (await get('compose.autoPaste', false)) === true;
    const cal = (await get('ui.calendar', 'jalali')) === 'gregorian' ? 'gregorian' : 'jalali';
    const autoBox = el('input', { type: 'checkbox' });
    autoBox.checked = auto;
    autoBox.addEventListener('change', () => set('compose.autoPaste', autoBox.checked));
    const calSel = el('select', {}, [el('option', { value: 'jalali', text: 'شمسی' }), el('option', { value: 'gregorian', text: 'میلادی' })]);
    calSel.value = cal;
    calSel.addEventListener('change', () => set('ui.calendar', calSel.value));
    const fdBox = el('input', { type: 'checkbox' });
    fdBox.checked = (await get('ui.fullDate', true)) !== false;
    fdBox.addEventListener('change', () => set('ui.fullDate', fdBox.checked));
    const soBox = el('input', { type: 'checkbox' });
    soBox.checked = (await get('search.recentFirst', true)) !== false;
    soBox.addEventListener('change', () => set('search.recentFirst', soBox.checked));
    const faN = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
    const offSel = el('select', {}, [-2, -1, 0, 1, 2].map((n) => el('option', { value: String(n), text: n === 0 ? 'بی‌تغییر' : (n > 0 ? faN(n) + ' روز جلوتر' : faN(-n) + ' روز عقب‌تر') })));
    offSel.value = String(Math.max(-2, Math.min(2, Math.round(Number(await get('ui.hijriOffset', 0)) || 0))));
    offSel.addEventListener('change', () => set('ui.hijriOffset', Number(offSel.value)));
    const ccBox = el('input', { type: 'checkbox' });
    ccBox.checked = (await get('chat.cached', true)) !== false;
    ccBox.addEventListener('change', () => set('chat.cached', ccBox.checked));
    const tgDbl = el('input', { type: 'checkbox' });
    tgDbl.checked = (await get('tg.dblclick', true)) !== false;
    tgDbl.addEventListener('change', () => set('tg.dblclick', tgDbl.checked));
    const tgType = el('input', { type: 'checkbox' });
    tgType.checked = (await get('tg.typeFocus', true)) !== false;
    tgType.addEventListener('change', () => set('tg.typeFocus', tgType.checked));
    const udBox = el('input', { type: 'checkbox' });
    udBox.checked = (await get('undo.on', true)) !== false;
    udBox.addEventListener('change', () => set('undo.on', udBox.checked));
    const GAPS = [0, 0.5, 1, 1.5, 2, 3, 5];
    const gapSel = el('select', {}, GAPS.map((n) => el('option', { value: String(n), text: n === 0 ? 'بی‌فاصله' : faN(n).replace('.', '٫') + ' ثانیه' })));
    { const g = Number(await get('batch.gap', 1)); gapSel.value = String(GAPS.includes(g) ? g : 1); }
    gapSel.addEventListener('change', () => set('batch.gap', Number(gapSel.value)));
    const lgBox = el('input', { type: 'checkbox' });
    lgBox.checked = (await get('ui.listGuard', true)) !== false;
    lgBox.addEventListener('change', () => set('ui.listGuard', lgBox.checked));
    const arBox = el('input', { type: 'checkbox' });
    arBox.checked = (await get('archive.rail', true)) !== false;
    arBox.addEventListener('change', () => set('archive.rail', arBox.checked));
    const adBox = el('input', { type: 'checkbox' });
    adBox.checked = !!(await get('ads.hide', false));
    adBox.addEventListener('change', () => set('ads.hide', adBox.checked));
    const stBox = el('input', { type: 'checkbox' });
    stBox.checked = (await get('stories.hide', true)) !== false;
    stBox.addEventListener('change', () => set('stories.hide', stBox.checked));
    const fmBox = el('input', { type: 'checkbox' });
    fmBox.checked = (await get('folders.menu', true)) !== false;
    fmBox.addEventListener('change', () => set('folders.menu', fmBox.checked));
    // Our items in Bale's message menu (menu.js): one row of icons or full rows, and which ones to show.
    const MENU_ITEMS = [['unread', 'ناخوانده از اینجا'], ['note', 'یادداشت روی پیام'], ['remind', 'یادآوری'], ['task', 'افزودن به کارها'], ['copy-file', 'رونوشت فایل'], ['forward-anon', 'بازارسال بی‌نام']];
    const layoutSel = el('select', {}, [el('option', { value: 'row', text: 'یک ردیف آیکون' }), el('option', { value: 'list', text: 'فهرست کامل با نام' })]);
    layoutSel.value = (await get('menu.layout', 'row')) === 'list' ? 'list' : 'row';
    layoutSel.addEventListener('change', () => set('menu.layout', layoutSel.value));
    const off0 = await get('menu.off', []);
    const menuBoxes = MENU_ITEMS.map(([id, title]) => {
      const box = el('input', { type: 'checkbox' });
      box.checked = !(Array.isArray(off0) && off0.includes(id));
      box.addEventListener('change', async () => {
        const off = new Set(await get('menu.off', []));
        if (box.checked) off.delete(id); else off.add(id);
        set('menu.off', [...off]);
      });
      return el('label', { class: 'switch set-row' }, [box, el('span', { text: 'در منو: ' + title })]);
    });
    const settings = el('div', { class: 'settings' }, [
      el('div', { class: 'set-title', text: 'تنظیمات' }),
      el('label', { class: 'set-row' }, [el('span', { text: 'ابزارهای بله‌پچ در منوی راست‌کلیک پیام:' }), layoutSel]),
      ...menuBoxes,
      el('label', { class: 'switch set-row' }, [autoBox, el('span', { text: 'تبدیل خودکار مارک‌داون هنگام چسباندن در جعبهٔ پیام تازه، نه هنگام ویرایش (خاموش هم باشد، دکمهٔ «قالب بله» و Alt+M متن جعبه را تبدیل می‌کنند)' })]),
      el('label', { class: 'set-row' }, [el('span', { text: 'تقویم انتخاب تاریخ در کارها و یادآوری‌ها:' }), calSel]),
      el('label', { class: 'switch set-row' }, [fdBox, el('span', { text: 'تاریخ کامل (شمسی، میلادی و قمری) روی برچسب‌های تاریخ گفت‌وگو' })]),
      el('label', { class: 'switch set-row' }, [soBox, el('span', { text: 'ترتیب نتایج جستجو: میان نتایج هم‌ردیف، گفت‌وگوی تازه‌تر بالاتر (به‌جای پرکلیک‌تر)' })]),
      el('label', { class: 'set-row' }, [el('span', { text: 'اصلاح تاریخ قمری:' }), offSel]),
      el('label', { class: 'switch set-row' }, [udBox, el('span', { text: '«بازگردانی» پس از بازارسال، حذف، ویرایش، خروج، پاک کردن، مسدود کردن و بیرون کردن' })]),
      el('label', { class: 'switch set-row' }, [ccBox, el('span', { text: 'نشان دادن پیام‌های ذخیره‌شده تا وقتی پیام‌های تازه برسند' })]),
      el('label', { class: 'switch set-row' }, [tgDbl, el('span', { text: 'دوبار کلیک روی حباب پیام برای پاسخ دادن به آن' })]),
      el('label', { class: 'switch set-row' }, [tgType, el('span', { text: 'نوشتن بی‌کلیک: وقتی هیچ جعبه‌ای فعال نیست، حروف به جعبهٔ پیام (یا جستجو) بروند' })]),
      el('label', { class: 'set-row' }, [el('span', { text: 'فاصلهٔ سکوت میان صوت‌ها در «ادغام صوت‌ها»:' }), gapSel]),
      el('label', { class: 'switch set-row' }, [lgBox, el('span', { text: 'برگرداندن فهرست گفت‌وگوها وقتی خودبه‌خود چند صفحه پایین می‌پرد' })]),
      el('label', { class: 'switch set-row' }, [arBox, el('span', { text: 'بایگانی به‌صورت دکمه‌ای در نوار کناری، به‌جای ردیفی بالای فهرست گفت‌وگوها' })]),
      el('label', { class: 'switch set-row' }, [stBox, el('span', { text: 'استوری‌ها به‌صورت دکمه‌ای در نوار کناری، به‌جای نشانه‌ها و ردیف استوری بالای فهرست' })]),
      el('label', { class: 'switch set-row' }, [fmBox, el('span', { text: 'پوشه‌ها در دکمه‌ای کنار جعبهٔ جستجو، به‌جای ردیف زبانه‌ها' })]),
      el('label', { class: 'switch set-row' }, [adBox, el('span', { text: 'پنهان کردن تبلیغ‌های بله در فهرست گفت‌وگوها و پایین کانال‌ها' })]),
    ]);
    const K = [
      ['↑ / ↓ و Enter', 'نشان کردن و باز کردن گفت‌وگو در فهرست (وقتی گفت‌وگویی باز نیست)'], ['Alt+L', 'بردن صفحه‌کلید به فهرست گفت‌وگوها از داخل گفت‌وگو (Esc برمی‌گرداند)'], ['Ctrl+K', 'پنجرهٔ فرمان: باز کردن هر گفت‌وگو یا اجرای هر کار با نوشتن نامش'], ['?', 'فهرست همهٔ میان‌برها (بیرون از جعبه‌های نوشتن)'],
      ['Alt+↑', 'حرکت میان پیام‌ها؛ سپس Enter منوی پیام و R F C E D P S L M T N Y U یک کار با یک حرف'], ['Alt+PageUp', 'اولین پیام گفت‌وگو (Alt+PageDown: آخرین پیام)'], ['Alt+G', 'تقویم: رفتن به یک تاریخ در گفت‌وگو'], ['Alt+E', 'پنل اموجی با صفحه‌کلید (جهت‌ها، Enter، حروف برای جستجو)'], ['Alt+Z', 'بازگردانی آخرین کار (بازارسال، حذف، ویرایش، خروج، …)'], ['Alt+Shift+C', 'رونوشت نام گفت‌وگوی باز'], ['Alt+J', 'گفت‌وگوی ناخواندهٔ بعدی'], ['Alt+] / Alt+[', 'پوشهٔ بعدی و قبلی فهرست'], ['کلید منو یا Shift+F10', 'منوی بله برای گفت‌وگوی قاب‌دار در فهرست'], ['Alt+Q', 'فهرست گفت‌وگوهای اخیر'], ['Alt+← / Alt+→', 'گفت‌وگوی قبلی و بعدی'],
      ['Delete / F / R / Ctrl+C', 'وقتی پیام‌هایی انتخاب شده: حذف، بازارسال (یا Ctrl+Enter)، پاسخ، رونوشت با نام و زمان'], ['J / K / L', 'در نمایشگر ویدئو: ۱۰ ثانیه عقب، پخش و توقف، ۱۰ ثانیه جلو (۰ تا ۹: پرش، Shift+. و Shift+,: سرعت)'],
      ['Alt+W', 'حالت کار: پنهان کردن گفت‌وگوهای بی‌صدا (و برگشت)'], ['Alt+U', 'نمایش ناخوانده‌ها (و برگشت)؛ با حالت کار: فقط ناخوانده‌های بی‌صدانشده'], ['Alt+1 … Alt+9', 'باز کردن برگزیدهٔ ۱ تا ۹'],
      ['Alt+0', 'برگزیده کردن گفت‌وگوی باز روی شمارهٔ دلخواه'], ['; یا ؛', 'متن آماده، در جعبهٔ پیام'],
      ['Alt+S', 'جستجوی متن‌های آماده'], ['Alt+N', 'یادداشت خصوصی گفت‌وگوی باز'], ['Alt+Shift+N', 'همهٔ یادداشت‌های همهٔ گفت‌وگوها'], ['Alt+K', 'رنگ گفت‌وگوی باز در فهرست'], ['↑ ↓ Enter', 'حرکت در نتایج جستجو و باز کردن نتیجهٔ برجسته'], ['↑ ↓ Enter', 'انتخاب گفت‌وگو در پنجرهٔ بازارسال'],
      ['Alt+C', 'کپی پیام‌های انتخاب‌شده با نام و زمان'], ['Alt+H', 'حالت محرمانه'], ['Alt+T', 'فهرست کارها'],
      ['Alt+P', '«فضای شخصی» (و برگشت به گفت‌وگوی پیشین)'], ['Ctrl+Enter', 'فرستادن زیرنویس تصویر، اگر در بله کلید ارسال همین باشد'],
      ['نگه داشتن کلیک روی گفت‌وگو', 'پیش‌نمایش پنهان (بی‌خبر کردن فرستنده)'], ['Ctrl+Shift+V', 'چسباندن بی‌تبدیل مارک‌داون'],
      ['Alt+M', 'تبدیل مارک‌داونِ متن جعبه (Ctrl+Shift+F هم کار می‌کند)'], ['Shift+کلیک / کشیدن', 'انتخاب چند پیام'],
      ['کلیک راست روی پیام', 'بازارسال بی‌نام، افزودن به کارها، یادآوری، یادداشت روی پیام، ناخوانده از اینجا'],
    ];
    return [settings, el('div', { class: 'set-title', text: 'میان‌برها' }), el('table', { class: 'keys' }, K.map(([k, v]) => el('tr', {}, [el('td', {}, [el('kbd', { text: k, dir: 'ltr' })]), el('td', { text: v })])))];
  }

  const TABS = { snippets, favorites, tasks, reminders, notes, keys };
  async function render() {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const nodes = await TABS[tab]();
    panel.replaceChildren(...nodes);
  }
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    try { localStorage.setItem('bp-popup-tab', tab); } catch (_) { /* ignore */ }
    render();
  }));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes['privacy.on']) $('#privacy').checked = !!changes['privacy.on'].newValue;
    if (changes['workMode.on']) $('#work').checked = !!changes['workMode.on'].newValue;
    const watched = { snippets: 'snippets.items', favorites: 'favorites.items', reminders: 'reminders.items', notes: 'notes.items', tasks: 'tasks.items' }[tab];
    if (watched && changes[watched]) render();
  });
  get('privacy.on', false).then((v) => { $('#privacy').checked = !!v; });
  $('#privacy').addEventListener('change', (e) => set('privacy.on', e.target.checked));
  get('workMode.on', false).then((v) => { $('#work').checked = !!v; });
  $('#work').addEventListener('change', (e) => set('workMode.on', e.target.checked));
  try { $('#ver').textContent = fa(chrome.runtime.getManifest().version); } catch (_) { /* mock */ }
  render();
})();

// New-version strip: asks the background worker (no network here) and shows one line when a newer release exists.
(function () {
  const box = document.getElementById('upstrip');
  if (!box) return;
  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace(/\./g, '٫');
  try {
    chrome.runtime.sendMessage({ type: 'patch-update' }, (r) => {
      void chrome.runtime.lastError;
      if (!r || r.show !== true || !r.latest || typeof r.page !== 'string' || !r.page.startsWith('https://mdsanaei.github.io/')) return;
      document.getElementById('upver').textContent = fa(String(r.latest).slice(0, 24));
      box.hidden = false;
      document.getElementById('upgo').addEventListener('click', () => { chrome.tabs.create({ url: r.page + '#update' }); window.close(); });
      document.getElementById('upx').addEventListener('click', () => { chrome.runtime.sendMessage({ type: 'patch-update-skip' }, () => void chrome.runtime.lastError); box.hidden = true; });
    });
  } catch (_) { /* no worker: show nothing */ }
})();
