// BalePatch «دانلود یکجا» check — paste into the DevTools console on web.bale.ai (F12 → Console) while messages are
// selected (ticked) in a chat. It shows only field names, types, yes/no answers and counts of Bale's own selection:
// no names, no texts, no file names, no addresses. Bale's page silences console.log, so the answers appear in a panel
// on the page (top left; drag its title bar, «کپی متن پنل» copies it).
(() => {
  const old = document.getElementById('bp-batch-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'bp-batch-panel';
  panel.dir = 'rtl';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647;width:min(520px, calc(100vw - 16px));max-height:calc(100vh - 140px);overflow:auto;'
    + 'background:#fff;color:#111;border:2px solid #00b894;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);font:12px/1.5 Tahoma,sans-serif;padding:8px 10px;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:6px;font-weight:bold;margin-bottom:6px;cursor:move;user-select:none;';
  const ttl = document.createElement('span'); ttl.textContent = 'بررسی دانلود یکجا'; ttl.style.marginInlineEnd = 'auto';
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
    const text = 'بررسی دانلود یکجا\n' + lines.join('\n');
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
  const f0 = askEvent('balepatch:features-diag') || {};
  const sel = askEvent('balepatch:data', JSON.stringify({ cmd: 'selected' })) || {};
  const bs = askEvent('balepatch:batch', JSON.stringify({ cmd: 'status', req: 'chk' })) || {};

  // ---- Bale's own selection, read from the selection bar's props: only field names, types and counts ----
  const reactKey = (n, pre) => Object.keys(n).find((k) => k.startsWith(pre));
  const fiberOf = (el) => { for (let n = el; n && n !== document; n = n.parentNode) { const k = reactKey(n, '__reactFiber$'); if (k) return n[k]; } return null; };
  const bar = [...document.querySelectorAll('[data-sentry-component="SelectedModeBarFC"]')].find((b) => b.getClientRects().length) || document.querySelector('[data-sentry-component="SelectedModeBarFC"]');
  let msgs = null;
  for (let f = bar && fiberOf(bar), i = 0; f && i < 60; f = f.return, i++) { const p = f.memoizedProps; if (p && Array.isArray(p.selectedMessages)) { msgs = p.selectedMessages; break; } }
  // The same count three ways: the bar's fiber as found, its other copy, and Bale's store (select slice).
  let altCount = '—'; let storeCount = '—';
  for (let f = bar && fiberOf(bar), i = 0; f && i < 60; f = f.return, i++) { const p = f.memoizedProps; if (p && Array.isArray(p.selectedMessages)) { const a = f.alternate && f.alternate.memoizedProps; altCount = a && Array.isArray(a.selectedMessages) ? a.selectedMessages.length : 'ندارد'; break; } }
  try {
    const D = window[Symbol.for('balepatch.data')]; const S = D && D.store && D.store(); const state = S && S.getState();
    const sl = state && (state.select && state.select.selectedMessages instanceof Map ? state.select : Object.values(state).find((v) => v && typeof v === 'object' && v.selectedMessages instanceof Map));
    storeCount = sl ? sl.selectedMessages.size : 'پیدا نشد';
  } catch (x) { storeCount = 'خطا'; }
  const keysOf = (o) => (o && typeof o === 'object' ? Object.keys(o).filter((k) => o[k] != null && o[k] !== false).join(',') : String(typeof o));
  const docOf = (c) => (c && c.documentMessage) || null;
  pairs('۱. کلی', {
    'نسخهٔ افزونه': f0.version || 'پاسخ نداد',
    'نوار انتخاب بله پیدا شد': !!bar,
    'شمار پیام‌های انتخاب‌شده (از خود بله)': msgs ? msgs.length : 'خوانده نشد',
    'همان شمار: نسخهٔ دیگر React / انبار بله': `${altCount} / ${storeCount}`,
    'آخرین دانلود یکجا از انبار بله خواند': bs.lastFromStore != null ? bs.lastFromStore : '—',
    'شمار در نوار بالای انتخاب': (bar && (bar.textContent.match(/[\d۰-۹]+/) || [''])[0]) || '—',
    'بله‌پچ: پیام‌ها / با فایل': sel.ok ? `${(sel.messages || []).length} / ${(sel.messages || []).filter((m) => m.file).length}` : `خطا ${sel.reason || ''}`,
    'بله‌پچ: باز شده / با فایل': sel.ok && sel.expanded ? `${sel.expanded.length} / ${sel.expanded.filter((m) => m.file).length}` : 'ندارد (نسخهٔ پیش از ۰٫۶٫۰٫۸؟)',
    'آخرین دانلود یکجا: انتخاب / ردیف / از آلبوم': bs.lastSelected != null ? `${bs.lastSelected} / ${bs.lastEntries} / ${bs.lastAlbumItems}` : '—',
    'آخرین دانلود یکجا: گرفته شد / نشد': bs.fetched != null ? `${bs.fetched} / ${bs.fetchFailed}` : '—',
  });
  if (!msgs) { note('اول چند پیام را انتخاب کنید (تیک بزنید) و بعد همین قطعه را دوباره بچسبانید.'); return; }
  const first = Number(msgs[0] && msgs[0].date) || 0;
  const rids = new Set(); const dates = new Set();
  msgs.forEach((mc, i) => {
    const m = (mc && mc.message) || {};
    const q = mc && mc.quotedMessage && mc.quotedMessage.quotedMessageContent;
    const d = docOf(m) || docOf(q);
    const al = (m.albumMessage || (q && q.albumMessage)) || null;
    const list = al ? (al.mediaList || al.items || []) : [];
    rids.add(String(mc && mc.rid)); dates.add(String(mc && mc.date));
    pairs(`پیام ${i + 1}`, {
      'فیلدهای پیام': keysOf(mc),
      'فیلدهای محتوا (message)': keysOf(m),
      'فیلدهای محتوای نقل‌شده': q ? keysOf(q) : '—',
      'فایل دارد / جای آن': d ? (docOf(m) ? 'message' : 'نقل‌شده') : false,
      'نوع شناسهٔ فایل': d ? typeof d.fileId : '—',
      'نوع فایل (بخش اول)': d ? String(d.mimeType || '').split('/')[0] || '—' : '—',
      'فیلدهای ext': d ? keysOf(d.ext) : '—',
      'آلبوم: شمار / فیلدهای یک عضو': al ? `${list.length} / ${keysOf(list[0])}` : '—',
      'نوع rid / فاصلهٔ زمانی با اولی (ms)': `${typeof (mc && mc.rid)} / ${(Number(mc && mc.date) || 0) - first}`,
      'groupedId دارد': !!(mc && mc.groupedId && mc.groupedId.value),
    });
  });
  pairs('۳. تکرار', { 'rid تکراری': rids.size < msgs.length, 'زمان تکراری': dates.size < msgs.length });
  note('متن پنل را با «کپی متن پنل» بردارید و بفرستید. هیچ نام، متن یا نشانی‌ای در آن نیست.');
})();
