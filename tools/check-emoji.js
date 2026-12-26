// BalePatch Alt+E (emoji panel) check — paste into the DevTools console on web.bale.ai (F12 → Console) with a chat open.
// It shows only yes/no answers, counts and key codes: no names, no messages, no addresses. Bale's page silences
// console.log, so the answers appear in a panel on the page (top left; drag its title bar, «کپی متن پنل» copies it).
// After it is pasted: click in the message box and press Alt+E once within 15 seconds. The panel then says whether the
// key reached the page, whether the extension took it, and whether Bale's panel appeared; finally it opens Bale's
// panel once itself, through the extension's opener, to see whether that way works on this page.
(() => {
  const old = document.getElementById('bp-emoji-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'bp-emoji-panel';
  panel.dir = 'rtl';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647;width:min(520px, calc(100vw - 16px));max-height:calc(100vh - 140px);overflow:auto;'
    + 'background:#fff;color:#111;border:2px solid #00b894;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);font:12px/1.5 Tahoma,sans-serif;padding:8px 10px;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:6px;font-weight:bold;margin-bottom:6px;cursor:move;user-select:none;';
  const ttl = document.createElement('span'); ttl.textContent = 'بررسی Alt+E (پنل اموجی)'; ttl.style.marginInlineEnd = 'auto';
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = panel.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => { panel.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - dx)) + 'px'; panel.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - dy)) + 'px'; };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
    head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
  });
  const btn = (text) => { const b = document.createElement('button'); b.textContent = text; b.style.cssText = 'font:12px Tahoma,sans-serif;cursor:pointer;'; return b; };
  const copy = btn('کپی متن پنل');
  const close = btn('بستن ✕');
  head.append(ttl, copy, close);
  panel.append(head);
  ['mousedown', 'pointerdown', 'click', 'contextmenu'].forEach((t) => panel.addEventListener(t, (e) => e.stopPropagation()));
  document.body.append(panel);
  const cell = (tag, text, css) => { const c = document.createElement(tag); c.textContent = String(text); c.style.cssText = 'border:1px solid #ccc;padding:2px 5px;vertical-align:top;' + (css || ''); return c; };
  const note = (text) => { const d = document.createElement('div'); d.textContent = text; d.style.cssText = 'margin:6px 0;padding:4px 6px;background:#e8fbf6;border-radius:6px;'; panel.append(d); return d; };
  const pairs = (title, obj) => {
    const h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:bold;margin:8px 0 3px;'; panel.append(h);
    const t = document.createElement('table'); t.style.cssText = 'border-collapse:collapse;width:100%;table-layout:fixed;';
    const cg = document.createElement('colgroup'); cg.innerHTML = '<col style="width:62%"><col style="width:38%">'; t.append(cg);
    for (const [k, v] of Object.entries(obj)) {
      const tr = document.createElement('tr');
      tr.append(cell('td', k), cell('td', v, 'direction:ltr;text-align:center;overflow-wrap:anywhere;' + (v === false ? 'color:#c0392b;font-weight:bold;' : '')));
      t.append(tr);
    }
    panel.append(t);
  };
  copy.onclick = async () => {
    const lines = [];
    for (const n of panel.children) {
      if (n === head) continue;
      if (n.tagName === 'TABLE') for (const tr of n.rows) lines.push([...tr.cells].map((c) => c.textContent).join(': '));
      else lines.push((n.style.fontWeight === 'bold' ? '\n' : '') + n.textContent);
    }
    const text = 'بررسی Alt+E\n' + lines.join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;'; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    copy.textContent = ok ? 'کپی شد ✓' : 'کپی نشد';
    setTimeout(() => { copy.textContent = 'کپی متن پنل'; }, 2000);
  };

  // ---- the extension's own answers (DOM events reach its scripts in every world) ----
  const askEvent = (name, detail) => {
    let out = null;
    const f = (e) => { try { out = JSON.parse(e.detail || 'null'); } catch (_) { out = 'bad'; } };
    document.addEventListener(name + '-result', f);
    document.addEventListener(name + '-state', f);
    document.dispatchEvent(new CustomEvent(name, detail === undefined ? undefined : { detail }));
    document.removeEventListener(name + '-result', f);
    document.removeEventListener(name + '-state', f);
    return out;
  };
  const feats = () => askEvent('balepatch:features-diag') || {};
  const emoji = (cmd) => askEvent('balepatch:emoji', JSON.stringify({ cmd }));
  // Below 992px Bale's closed panel has no hidden attribute; its CSS sets visibility:hidden instead.
  const shown = (el) => !!el && !el.hidden && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const pickerPanel = () => document.querySelector('[data-testid="picker-panel"]');
  const panelShown = () => shown(pickerPanel());
  const box = [...document.querySelectorAll('#editable-message-text, #main-message-input')].find((b) => b.getClientRects().length) || null;
  const button = document.querySelector('[aria-label="emoji-icon"]');
  const f0 = feats();
  const e0 = emoji('status');
  pairs('۱. پیش از زدن کلید', {
    'نسخهٔ افزونه': f0.version || 'پاسخ نداد',
    'بخش اصلی افزونه پاسخ داد': !!f0.version || Object.keys(f0).length > 0,
    'بخش اموجی افزونه (Alt+E) بار شده': f0.ekOpens !== undefined && f0.ekOpens !== -1,
    'بخش اموجیِ دنیای صفحه پاسخ داد': !!e0,
    'باکس پیام دیده می‌شود': !!box,
    'دکمهٔ اموجی بله پیدا شد': !!button,
    'دست‌گیرهٔ دکمه (hover / click)': e0 ? (e0.hover ? 'hover' : e0.click ? 'click' : e0.props ? 'other' : 'no-props') : '—',
    'پنل اموجی همین حالا باز است': panelShown(),
    'پهنای پنجره': innerWidth,
  });

  // ---- one Alt+E, recorded ----
  // The extension takes Alt+E at the window in the capture phase and stops it there, so a keydown seen here means it did
  // NOT take it; its keyup is never stopped, so a keyup seen here means the key did reach the page.
  const rec = { down: 0, downCode: '', downMods: '', up: 0, upCode: '', altDowns: 0, panelOpened: false, panelClosed: false, history: false, focusInBox: false };
  const mods = (e) => [e.altKey && 'Alt', e.ctrlKey && 'Ctrl', e.shiftKey && 'Shift', e.metaKey && 'Meta', e.getModifierState && e.getModifierState('AltGraph') && 'AltGr'].filter(Boolean).join('+') || '—';
  const onDown = (e) => {
    if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') { rec.altDowns += 1; return; }
    if (e.code === 'KeyE') { rec.down += 1; rec.downCode = `${e.code} / ${e.key}`; rec.downMods = mods(e); rec.focusInBox = !!box && document.activeElement === box; }
  };
  const onUp = (e) => { if (e.code === 'KeyE') { rec.up += 1; rec.upCode = `${e.code} / ${e.key} / ${mods(e)}`; if (!rec.down) rec.focusInBox = !!box && document.activeElement === box; } };
  window.addEventListener('keydown', onDown, true);
  window.addEventListener('keyup', onUp, true);
  const wasShown = panelShown();
  const tick = setInterval(() => {
    const s = panelShown();
    if (s && !wasShown) rec.panelOpened = true;
    if (rec.panelOpened && !s) rec.panelClosed = true;
    if (history.state && history.state.what === 'EMOJI_PANEL') rec.history = true;
  }, 50);
  const wait = note('حالا در باکس پیام کلیک کنید و یک بار Alt+E بزنید (۱۵ ثانیه فرصت). اگر پنل باز شد، با Esc ببندید.');
  let left = 15;
  const count = setInterval(() => { left -= 1; wait.textContent = `حالا در باکس پیام کلیک کنید و یک بار Alt+E بزنید (${left} ثانیه مانده).`; }, 1000);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(count);
    window.removeEventListener('keydown', onDown, true);
    window.removeEventListener('keyup', onUp, true);
    setTimeout(() => {
      clearInterval(tick);
      wait.remove();
      const f1 = feats();
      const d = (k) => (typeof f1[k] === 'number' && typeof f0[k] === 'number' ? f1[k] - f0[k] : '—');
      pairs('۲. وقتی Alt+E زدید', {
        'کلید E به صفحه رسید (keyup دیده شد)': rec.up > 0,
        'کلیدی که رسید (code / key / کلیدهای کمکی)': rec.upCode || '—',
        'Alt جدا دیده شد (بار)': rec.altDowns,
        'keydown کلید E از افزونه رد شد (یعنی افزونه آن را نگرفت)': rec.down > 0,
        'کلیدهای کمکی در keydown': rec.downMods || '—',
        'مکان‌نما در باکس پیام بود': rec.focusInBox,
        'افزونه شروع به باز کردن کرد (شمارش)': d('ekOpens'),
        'پنل نیامد / emoji-mart نیامد (شمارش)': `${d('ekNoPanel')} / ${d('ekNoPicker')}`,
        'آخرین دلیل افزونه': f1.ekWhy || '—',
        'باز با': f1.ekOpenBy || '—',
        'پنل بله باز شد': rec.panelOpened,
        'پنل بله دوباره بسته شد': rec.panelClosed,
        'ورودی تاریخچهٔ EMOJI_PANEL ساخته شد': rec.history,
      });
      selfOpen();
    }, 2500);
  };
  setTimeout(finish, 15000);
  window.addEventListener('keyup', function once(e) { if (e.code === 'KeyE' && e.altKey) { window.removeEventListener('keyup', once, true); finish(); } }, true);

  // ---- the extension's opener, once, without a key ----
  function selfOpen() {
    if (panelShown()) { note('پنل اموجی هنوز باز است؛ آزمون بازکردن خودکار انجام نشد. آن را ببندید و قطعه‌کد را دوباره بچسبانید اگر لازم شد.'); return; }
    const r = emoji('open');
    const t0 = Date.now();
    let opened = 0, picker = false, search = false, hist = false;
    const iv = setInterval(() => {
      const p = pickerPanel();
      if (shown(p) && !opened) opened = Date.now() - t0;
      const em = p && p.querySelector('em-emoji-picker');
      if (em && em.shadowRoot) { picker = true; if (em.shadowRoot.querySelector('input[type="search"], input.search')) search = true; }
      if (history.state && history.state.what === 'EMOJI_PANEL') hist = true;
    }, 50);
    setTimeout(() => {
      clearInterval(iv);
      const stillOpen = panelShown();
      pairs('۳. بازکردن پنل به دست خود قطعه‌کد (بدون کلید)', {
        'پاسخ بازکننده': r ? r.res : 'پاسخ نداد',
        'راه بازکردن': r && r.st ? r.st.openBy : '—',
        'پنل بله باز شد': !!opened,
        'پس از چند میلی‌ثانیه': opened || '—',
        'emoji-mart درون پنل آمد': picker,
        'جعبهٔ جستجوی emoji-mart هست': search,
        'ورودی تاریخچهٔ EMOJI_PANEL ساخته شد': hist,
        'پس از ۴ ثانیه هنوز باز است': stillOpen,
      });
      if (stillOpen) emoji('close');
      note('پایان. لطفاً «کپی متن پنل» را بزنید و متن را بفرستید.');
    }, 4000);
  }
  close.onclick = () => { finished = true; clearInterval(count); clearInterval(tick); window.removeEventListener('keydown', onDown, true); window.removeEventListener('keyup', onUp, true); panel.remove(); };
})();
