// BalePatch file-drag check — paste into the DevTools console on web.bale.ai (F12 → Console) with a chat open that has
// a file or a photo in view. It shows only yes/no answers, counts and element kinds (tag and Bale's component name):
// no names, no messages, no pictures, no addresses. Bale's page silences console.log, so the answers appear in a panel
// on the page (top left; drag its title bar to move it, «کپی متن پنل» copies it as text).
// After it is pasted: drag one file or photo of the chat a little way and let it go on the same page. The panel records
// that one press and drag.
(() => {
  const old = document.getElementById('bp-drag-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'bp-drag-panel';
  panel.dir = 'rtl';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647;width:min(520px, calc(100vw - 16px));max-height:calc(100vh - 140px);overflow:auto;'
    + 'background:#fff;color:#111;border:2px solid #00b894;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);font:12px/1.5 Tahoma,sans-serif;padding:8px 10px;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:6px;font-weight:bold;margin-bottom:6px;cursor:move;user-select:none;';
  const ttl = document.createElement('span'); ttl.textContent = 'بررسی کشیدن فایل'; ttl.style.marginInlineEnd = 'auto';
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
  ['mousedown', 'pointerdown', 'click', 'contextmenu', 'dragstart'].forEach((t) => panel.addEventListener(t, (e) => e.stopPropagation()));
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
    const text = 'بررسی کشیدن فایل\n' + lines.join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;'; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    copy.textContent = ok ? 'کپی شد ✓' : 'کپی نشد';
    setTimeout(() => { copy.textContent = 'کپی متن پنل'; }, 2000);
  };

  const kind = (el) => {
    if (!el || el.nodeType !== 1) return 'none';
    if (panel.contains(el)) return 'this-panel';
    const s = el.closest('[data-sentry-component]');
    return (el.tagName.toLowerCase() + (s ? '<' + s.getAttribute('data-sentry-component') : '')).slice(0, 60);
  };
  const ask = (name) => {
    let s = null;
    const on = (e) => { try { s = JSON.parse(e.detail || '{}'); } catch (_) { s = null; } };
    document.addEventListener(name + '-state', on);
    document.dispatchEvent(new CustomEvent(name));
    document.removeEventListener(name + '-state', on);
    return s;
  };
  let feats = {};
  const onFeats = (e) => { try { feats = JSON.parse(e.detail || '{}'); } catch (_) { feats = {}; } };
  document.addEventListener('balepatch:features-diag-result', onFeats);
  document.dispatchEvent(new CustomEvent('balepatch:features-diag'));
  document.removeEventListener('balepatch:features-diag-result', onFeats);
  const before = ask('balepatch:filedrag') || {};
  const items = document.querySelectorAll('.message-item');
  const pics = [...document.querySelectorAll('.message-item img, .message-item video, .message-item canvas')].filter((m) => { const r = m.getBoundingClientRect(); return r.width >= 56 && r.height >= 56; });
  pairs('۱. آمادگی', {
    'نسخهٔ بله‌پچ در این برگه (اگر خالی است، برگه پس از به‌روزرسانی افزونه تازه نشده)': feats.version || 'no-answer',
    'بخش کشیدن فایل در صفحه بار شده': !!window.__balePatchFileDragMain,
    'پاسخ شمارنده‌های کشیدن فایل رسید': !!before.ok,
    'پیام‌های رسم‌شده در صفحه': items.length,
    'عکس/ویدئوی بزرگ‌تر از ۵۶ پیکسل در پیام‌ها': pics.length,
    'ردیف سند با data-testid (انتظار: ۰)': document.querySelectorAll('[data-testid="document-message"]').length,
    'انبار فایل‌های بله پیدا شد': before.filesStore === true,
    'دسترسی به نشانی فایل (getFileUrl)': before.getFileUrl === true,
    'فایل‌های این برگه در انبار / با محتوا / با نشانی': `${before.filesNow ?? '?'} / ${before.blobsNow ?? '?'} / ${before.urlsNow ?? '?'}`,
  });
  const wait = note('حالا یک فایل یا عکس همین گفت‌وگو را کمی بکشید و روی همین صفحه رها کنید.');

  // ---- one press and drag ----
  const rec = { down: null, mdPrevented: null, moved: 0, drag: null, dragPrevented: null, types: '', effect: '', end: null };
  let done = false;
  const inArmed = (t) => { const a = t && t.closest && t.closest('[data-bp-fd]'); return a || null; };
  const onDown = (e) => {
    if (done || rec.down || panel.contains(e.target) || e.button !== 0) return;
    const box = e.target.closest && e.target.closest('.message-item');
    let pic = null;
    try { for (const el of document.elementsFromPoint(e.clientX, e.clientY)) { if (box && !box.contains(el)) break; if (el.matches('img, video, canvas')) { pic = el; break; } } } catch (_) { /* old browser */ }
    const src = inArmed(e.target);
    const ud = (el) => (el ? getComputedStyle(el).getPropertyValue('-webkit-user-drag') || '?' : '-');
    rec.down = {
      'آنچه زیر ماوس بود': kind(e.target),
      'درون یک پیام (.message-item)': !!box,
      'عکس/ویدئو زیر همین نقطه (حتی زیر لایه)': pic ? kind(pic) : 'none',
      'بله‌پچ این نقطه را آمادهٔ کشیدن کرده بود': !!src,
      'عنصر آماده': src ? kind(src) : '-',
      'draggable عنصر آماده': src ? src.getAttribute('draggable') : '-',
      'user-drag عنصر آماده / عکس': `${ud(src)} / ${ud(pic)}`,
      'نوع اشاره‌گر': e.pointerType || '?',
    };
    setTimeout(() => { if (!rec.drag) finish(); }, 4000);
  };
  const onMd = (e) => { if (rec.down && rec.mdPrevented === null) setTimeout(() => { rec.mdPrevented = e.defaultPrevented; }, 0); };
  const onMove = (e) => { if (rec.down && !rec.drag && (e.buttons & 1)) rec.moved += 1; };
  const onDrag = (e) => {
    if (done || panel.contains(e.target)) return;
    rec.drag = { target: kind(e.target), fromArmed: !!inArmed(e.target) };
    setTimeout(() => {
      rec.dragPrevented = e.defaultPrevented;
      try { rec.types = [...e.dataTransfer.types].join(', ') || 'none'; rec.effect = e.dataTransfer.effectAllowed; } catch (_) { rec.types = 'unreadable'; }
    }, 0);
    if (!rec.down) rec.down = { 'آنچه زیر ماوس بود': 'pointerdown not seen' };
    // A drag dropped where nothing takes it may end late; the panel is filled after 8 s in any case.
    setTimeout(() => { if (!rec.end) finish(); }, 8000);
  };
  // The types are read again in dragover: in dragstart's own task they are already set by then.
  const onOver = (e) => { if (rec.drag && !rec.types2) { try { rec.types2 = [...e.dataTransfer.types].join(', ') || 'none'; } catch (_) { rec.types2 = 'unreadable'; } } };
  const onEnd = (e) => { if (rec.drag && !rec.end) { rec.end = { dropEffect: e.dataTransfer ? e.dataTransfer.dropEffect : '?' }; setTimeout(finish, 50); } };
  const opts = true;
  window.addEventListener('pointerdown', onDown, opts);
  document.addEventListener('mousedown', onMd, false);
  window.addEventListener('pointermove', onMove, opts);
  window.addEventListener('dragstart', onDrag, opts);
  document.addEventListener('dragover', onOver, true);
  window.addEventListener('dragend', onEnd, opts);
  const off = () => {
    window.removeEventListener('pointerdown', onDown, opts); document.removeEventListener('mousedown', onMd, false);
    window.removeEventListener('pointermove', onMove, opts); window.removeEventListener('dragstart', onDrag, opts);
    document.removeEventListener('dragover', onOver, true); window.removeEventListener('dragend', onEnd, opts);
  };
  function finish() {
    if (done) return;
    done = true; off();
    wait.textContent = rec.drag ? 'یک کشیدن ثبت شد.' : 'در ۴ ثانیه پس از فشار ماوس هیچ کشیدنی شروع نشد.';
    pairs('۲. فشار ماوس', { ...(rec.down || {}), 'mousedown به‌دست بله لغو شد': rec.mdPrevented === null ? '?' : rec.mdPrevented, 'حرکت با دکمهٔ نگه‌داشته (تعداد)': rec.moved });
    pairs('۳. کشیدن', {
      'کشیدن شروع شد (dragstart)': !!rec.drag,
      'از عنصر آمادهٔ بله‌پچ': rec.drag ? rec.drag.fromArmed : '-',
      'آغازگر کشیدن': rec.drag ? rec.drag.target : '-',
      'کشیدن لغو شد': rec.dragPrevented === null ? '-' : rec.dragPrevented,
      'نوع داده‌های همراه': rec.types || '-',
      'نوع داده‌ها هنگام عبور': rec.types2 || '-',
      'effectAllowed': rec.effect || '-',
      'پایان کشیدن (dropEffect)': rec.end ? rec.end.dropEffect : '-',
    });
    const a = ask('balepatch:filedrag') || {};
    const d = (k) => (typeof a[k] === 'number' && typeof before[k] === 'number' ? a[k] - before[k] : '?');
    pairs('۴. شمارنده‌های بله‌پچ در همین آزمون', {
      'فشارها روی فایل': d('downs'),
      'آماده‌شدن با گذر ماوس / با فشار': `${d('armedHover')} / ${d('armedPress')}`,
      'کشیدن‌های آغازشده': d('starts'),
      'با محتوای فایل / با نشانی / بی‌هر دو': `${d('withBlob')} / ${d('withUrl')} / ${d('none')}`,
      'منتظر نشانی ماند / دریافت بله آغاز شد': `${d('waits')} / ${d('downloads')}`,
      'درخواست نشانی / رسیدن نشانی': `${d('prefetch')} / ${d('urlArrived')}`,
      'آخرین علت پیدا نکردن فایل': a.miss || '-',
      'گفت‌وگوی محافظت‌شده': d('protectedSkips'),
      'mousedown لغوشده / dragstart لغوشده': `${d('downPrevented')} / ${d('dragPrevented')}`,
      'کشیدن از جای دیگر پیام': d('otherDrags'),
      'رهاکردن روی خود بله (جلوگیری‌شده)': d('ownDrops'),
      'خطاها': d('errors'),
      'آخرین خطا': a.lastError || '-',
      'قاب افزونه (برای «رونوشت فایل») آماده است': a.frameLoaded === true,
    });
  }
  close.onclick = () => { off(); panel.remove(); };
})();
