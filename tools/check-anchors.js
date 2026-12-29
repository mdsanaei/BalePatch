// BalePatch anchor check — paste into the DevTools console on web.bale.ai (F12 → Console), with a chat open.
// It shows only yes/no answers and counts: no names, no messages, no pictures, no chat ids. Bale's page silences
// console.table and console.log, so the answers appear in a panel on the page itself (top left; drag its title bar to
// move it, «کوچک کن» folds it to the title bar, «بستن ✕» removes it).
// For the message checks, put the chat in select mode first (right-click a message → «انتخاب»).
(() => {
  // ---- the on-page panel ----
  const old = document.getElementById('bp-check-panel');
  if (old) old.remove();
  const panel = document.createElement('div');
  panel.id = 'bp-check-panel';
  panel.dir = 'rtl';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2147483647;width:min(560px, calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;'
    + 'background:#fff;color:#111;border:2px solid #00b894;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);'
    + 'font:12px/1.5 Tahoma,sans-serif;padding:8px 10px;';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-weight:bold;margin-bottom:6px;cursor:move;user-select:none;position:sticky;top:-8px;background:#fff;padding:4px 0;z-index:1;';
  head.textContent = 'بررسی BalePatch';
  head.title = 'برای جابه‌جا کردن پنل، این نوار را بکشید';
  // Drag the panel by its title bar, so Bale stays usable underneath (owner, 2026-11-21: the panel covered the audio bar).
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = panel.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => {
      panel.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - dx)) + 'px';
      panel.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - dy)) + 'px';
    };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
  });
  const close = document.createElement('button');
  close.textContent = 'بستن ✕';
  close.style.cssText = 'font:12px Tahoma,sans-serif;cursor:pointer;';
  close.onclick = () => panel.remove();
  // «کپی متن پنل»: the panel's rows as plain text (only the yes/no answers and counts shown here), to paste into a chat
  // instead of sending a screenshot that might show the conversations behind the panel.
  const copy = document.createElement('button');
  copy.textContent = 'کپی متن پنل';
  copy.style.cssText = 'font:12px Tahoma,sans-serif;cursor:pointer;margin-inline-start:auto;margin-inline-end:6px;';
  copy.onclick = async () => {
    const lines = [];
    for (const n of panel.children) {
      if (n === head) continue;
      if (n.tagName === 'TABLE') for (const tr of n.rows) lines.push([...tr.cells].map((c) => c.textContent).join(': '));
      else lines.push((n.tagName === 'DIV' && n.style.fontWeight === 'bold' ? '\n' : '') + n.textContent);
    }
    const text = 'بررسی BalePatch\n' + lines.join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;'; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    copy.textContent = ok ? 'کپی شد ✓' : 'کپی نشد';
    setTimeout(() => { copy.textContent = 'کپی متن پنل'; }, 2000);
  };
  // «کوچک کن»: only the title bar stays, so the page under the panel can be used; pressed again it opens.
  const mini = document.createElement('button');
  mini.textContent = 'کوچک کن';
  mini.style.cssText = 'font:12px Tahoma,sans-serif;cursor:pointer;margin-inline-end:6px;';
  let small = false;
  mini.onclick = () => {
    small = !small;
    for (const n of panel.children) if (n !== head) n.style.display = small ? 'none' : '';
    panel.style.width = small ? 'auto' : 'min(560px, calc(100vw - 16px))';
    mini.textContent = small ? 'بزرگ کن' : 'کوچک کن';
  };
  head.append(copy, mini, close);
  panel.append(head);
  // Clicks inside the panel must not reach Bale.
  ['mousedown', 'pointerdown', 'click', 'contextmenu'].forEach((t) => panel.addEventListener(t, (e) => e.stopPropagation()));
  document.body.append(panel);
  const cell = (tag, text, css) => { const c = document.createElement(tag); c.textContent = String(text); c.style.cssText = 'border:1px solid #ccc;padding:2px 5px;vertical-align:top;' + (css || ''); return c; };
  const show = {
    note(text) {
      const d = document.createElement('div');
      d.textContent = text;
      d.style.cssText = 'margin:6px 0;padding:4px 6px;background:#e8fbf6;border-radius:6px;';
      panel.append(d);
      return d;
    },
    pairs(title, obj) {
      const h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:bold;margin:8px 0 3px;'; panel.append(h);
      const t = document.createElement('table'); t.style.cssText = 'border-collapse:collapse;width:100%;table-layout:fixed;';
      // The question gets most of the width and the answer wraps, so rows stay short (owner, 2026-11-21).
      const cg = document.createElement('colgroup');
      cg.innerHTML = '<col style="width:64%"><col style="width:36%">';
      t.append(cg);
      for (const [k, v] of Object.entries(obj)) {
        const tr = document.createElement('tr');
        tr.append(cell('td', k), cell('td', v, 'direction:ltr;text-align:center;overflow-wrap:anywhere;' + (v === false ? 'color:#c0392b;font-weight:bold;' : '')));
        t.append(tr);
      }
      panel.append(t);
    },
    rows(title, list) {
      const h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:bold;margin:8px 0 3px;'; panel.append(h);
      const t = document.createElement('table'); t.style.cssText = 'border-collapse:collapse;width:100%;font-size:11px;';
      const keys = list.length ? Object.keys(list[0]) : [];
      const hr = document.createElement('tr'); keys.forEach((k) => hr.append(cell('th', k))); t.append(hr);
      list.forEach((row) => { const tr = document.createElement('tr'); keys.forEach((k) => tr.append(cell('td', row[k], 'direction:ltr;text-align:center;'))); t.append(tr); });
      panel.append(t);
    },
  };

  const bar = document.querySelector('[aria-label="ChatAppBar"]');
  const rail = document.querySelector('[data-sentry-component="NavigationFC"]');
  const rows = Array.from(document.querySelectorAll('[aria-label="dialog-item"]'));
  const heights = rows.map((r) => Math.round(r.getBoundingClientRect().height)).filter((h) => h > 0).sort((a, b) => a - b);
  const msgs = document.querySelectorAll('.message-item');
  const box = document.getElementById('editable-message-text') || document.getElementById('main-message-input');
  let peek = null;
  const onState = (e) => { try { peek = JSON.parse(e.detail || '{}'); } catch (_) { peek = {}; } };
  document.addEventListener('balepatch:peek-state', onState);
  document.dispatchEvent(new CustomEvent('balepatch:peek', { detail: JSON.stringify({ cmd: 'status' }) }));
  document.removeEventListener('balepatch:peek-state', onState);
  let diag = null;
  const onDiag = (e) => { try { diag = JSON.parse(e.detail || '{}'); } catch (_) { diag = {}; } };
  document.addEventListener('balepatch:diag-result', onDiag);
  document.dispatchEvent(new CustomEvent('balepatch:diag'));
  document.removeEventListener('balepatch:diag-result', onDiag);
  let unread = null;
  const onUnread = (e) => { try { unread = JSON.parse(e.detail || '{}'); } catch (_) { unread = {}; } };
  document.addEventListener('balepatch:unread-state', onUnread);
  document.dispatchEvent(new CustomEvent('balepatch:unread', { detail: JSON.stringify({ cmd: 'status' }) }));
  document.removeEventListener('balepatch:unread-state', onUnread);
  let unreadStats = null;
  const onUnreadDiag = (e) => { try { unreadStats = JSON.parse(e.detail || '{}'); } catch (_) { unreadStats = {}; } };
  document.addEventListener('balepatch:unread-diag-result', onUnreadDiag);
  document.dispatchEvent(new CustomEvent('balepatch:unread-diag'));
  document.removeEventListener('balepatch:unread-diag-result', onUnreadDiag);
  let compose = null;
  const onCompose = (e) => { try { compose = JSON.parse(e.detail || '{}'); } catch (_) { compose = {}; } };
  document.addEventListener('balepatch:compose-diag-result', onCompose);
  document.dispatchEvent(new CustomEvent('balepatch:compose-diag'));
  document.removeEventListener('balepatch:compose-diag-result', onCompose);
  const url = new URL(location.href);
  // The address's shape only: each path part becomes «عدد» or «متن» (except the word chat), and of the query only the
  // parameter NAMES are shown, never their values.
  const pathShape = url.pathname.split('/').map((s) => (!s || s === 'chat' ? s : /^-?\d+$/.test(s) ? 'عدد' : 'متن')).join('/');
  const uid = url.searchParams.get('uid') || '';
  const report = {
    'آدرس گفت‌وگو شکل /chat?uid= دارد': url.pathname === '/chat' && /^-?\d+$/.test(uid),
    'شکل مسیر آدرس': pathShape,
    'نام پارامترهای آدرس (بدون مقدار)': Array.from(url.searchParams.keys()).join('، ') || '—',
    'uid فقط عدد است / تعداد رقم‌ها': `${/^-?\d+$/.test(uid)} / ${uid.replace(/\D/g, '').length}`,
    'سرِ گفت‌وگو پیدا شد': !!bar,
    'نام در سرِ گفت‌وگو هست': !!(bar && bar.querySelector('p') && bar.querySelector('p').textContent.trim()),
    'نوار کناری (NavigationFC) پیدا شد': !!rail,
    'دکمهٔ «اخیر» افزونه در نوار کناری هست': !!document.querySelector('[data-bp-rail="recent"]'),
    'هشت دکمهٔ پایین نوار (حالت کار / ناخوانده / محرمانه / فضای شخصی / کارها / برگزیده / اخیر / بله‌پچ) هست و به ترتیب است': (() => { const ys = ['work', 'unread', 'privacy', 'saved', 'tasks', 'favorites', 'recent', 'about'].map((id) => { const b = document.querySelector(`[data-bp-rail="${id}"]`); return b ? b.getBoundingClientRect().top : null; }); return ys.includes(null) ? `false (${ys.map((y) => y !== null).join(' / ')})` : `true / ${ys.every((y, i) => !i || ys[i - 1] < y)}`; })(),
    'دکمهٔ «؟» افزونه در نوار کناری هست / پایین نوار است': (() => { const b = document.querySelector('[data-bp-rail="about"]'); return b ? `true / ${b.style.position === 'fixed'}` : 'false'; })(),
    'تعداد ردیف‌های فهرست گفت‌وگو': rows.length,
    'ارتفاع میانهٔ ردیف‌ها (پیکسل)': heights.length ? heights[Math.floor(heights.length / 2)] : 0,
    'تعداد پیام‌های روی صفحه': msgs.length,
    'تعداد تیک‌های انتخاب (فقط در حالت انتخاب)': document.querySelectorAll('.message-item > [role="checkbox"]').length,
    'نوار حالت انتخاب پیدا شد': !!document.querySelector('[data-sentry-component="SelectedModeBarFC"]'),
    'جعبهٔ پیام پیدا شد': !!box,
    'جعبهٔ پیام قابل ویرایش است': !!(box && box.isContentEditable),
    'اسکریپت پیش‌نمایش پنهان پاسخ داد': !!peek,
    'پیش‌نمایش پنهان آماده است (messageRead وصل شد)': !!(peek && peek.patched && peek.patched.includes('messageRead')),
    'تعداد روش‌های وصل‌شده': peek && peek.patched ? peek.patched.length : 0,
    'پیام‌ها برچسب تاریخ (data-date) دارند': !!(msgs[0] && msgs[0].hasAttribute('data-date')),
    'اسکریپت «ناخوانده از اینجا» پاسخ داد': !!unread,
    'گفت‌وگوی پیام پیدا شد (peer)': !!(unread && unread.peer),
    'دسترسی به فرمان‌های خود بله پیدا شد (store)': !!(unread && unread.store),
    'مسیریاب خود بله پیدا شد (router)': (() => { for (const el of [document.querySelector('.message-item'), document.querySelector('[aria-label="dialog-item"]')]) { for (let n = el; n && n !== document; n = n.parentNode) { const k = Object.keys(n).find((x) => x.startsWith('__reactFiber$')); if (!k) continue; for (let f = n[k], i = 0; f && i < 500; f = f.return, i++) { const v = f.memoizedProps && f.memoizedProps.value; if (v && v.navigator && typeof v.navigator.push === 'function' && 'static' in v) return true; } break; } } return false; })(),
  };
  if (diag) Object.assign(report, {
    'تعداد سرِ گفت‌وگو / دیده‌شدنی': `${diag.headerCount} / ${diag.headerVisibleCount}`,
    'تعداد p در سرِ گفت‌وگو / غیرخالی': `${diag.pCountInHeader} / ${diag.nonEmptyPInHeader}`,
    'طول نامی که افزونه از سرِ گفت‌وگو می‌خواند': diag.headerNameLength,
    'این گفت‌وگو در فهرست اخیر ثبت شده': diag.currentRecorded,
    'نام این گفت‌وگو در فهرست ثبت شده': diag.currentNamed,
    'جای این گفت‌وگو در فهرست ذخیره‌شده (۱ = تازه‌ترین)': diag.currentIndex,
    'نام ثبت‌شده با نام یکی از ردیف‌های فهرست بله یکی است': diag.currentNameMatchesRow,
    'تعداد ردیف‌هایی که پنجرهٔ «اخیر» الان نشان می‌دهد': diag.switcherCount,
    'تعداد گفت‌وگوهای ثبت‌شده / بی‌نام': `${diag.recordedCount} / ${diag.namelessCount}`,
    'از بارگذاری صفحه: تغییر آدرس / آدرس گفت‌وگو / آدرس ناشناخته': `${diag.urlChanges} / ${diag.chatUrls} / ${diag.oddChatUrls}`,
    'از بارگذاری صفحه: بازدید ثبت‌شده / زیر یک ثانیه / در پیش‌نمایش': `${diag.recorded} / ${diag.leftEarly} / ${diag.skippedPeek}`,
    'خطای ذخیره در حافظهٔ افزونه': diag.saveErrors,
  });
  else report['افزونه به پرسش تشخیصی پاسخ داد'] = false;
  if (unreadStats) Object.assign(report, {
    'منوی پیام: بار باز شدن / گزینه افزوده شد': `${unreadStats.menusSeen} / ${unreadStats.injected}`,
    'منوی پیام: پیام راست‌کلیک‌شده پیدا نشد / الگوی گزینه پیدا نشد': `${unreadStats.noMessage} / ${unreadStats.noTemplate}`,
    'ناخوانده از اینجا: کلیک / فرمان‌های بله پیدا نشد': `${unreadStats.clicks} / ${unreadStats.prepareFailed}`,
    'ناخوانده از اینجا: بیرون رفت / بله نبست / راه (router یا popstate)': `${unreadStats.left} / ${unreadStats.leaveFailed} / ${unreadStats.leaveHow || '—'}`,
    'رفتن به پیام (یادآوری، کارها، یادداشت‌ها): بار / تلاش / باز شد / باز نشد': `${unreadStats.jumps || 0} / ${unreadStats.tries || 0} / ${unreadStats.opened || 0} / ${unreadStats.failed || 0}`,
    'ناخوانده از اینجا: خوانده‌نشده شد / نشد': `${unreadStats.committed} / ${unreadStats.commitFailed}`,
    'نشانهٔ خوانده‌نشده: فرستاده / در بله ماند / دوباره فرستاده / ماند نشد / گفت‌وگو پیدا نشد': unread && unread.marks ? `${unread.marks.sent} / ${unread.marks.confirmed} / ${unread.marks.retried} / ${unread.marks.gaveUp} / ${unread.marks.noDialog}` : '—',
    'ناخوانده از اینجا: آخرین خطا (کد)': unreadStats.lastFail || '—',
  });
  report['اسکریپت تبدیل مارک‌داون پاسخ داد'] = !!compose;
  if (compose) Object.assign(report, {
    'چسباندن: کل / در جعبهٔ پیام / نوع جعبه / خواندن حالت ویرایش': `${compose.pastes} / ${compose.inBox} / ${compose.boxKind} / ${compose.editRead}`,
    'چسباندن: متن ساده ** داشت / HTML هم داشت': `${compose.plainHasStars} / ${compose.hadHtml}`,
    'چسباندن: تبدیل شد / مارک‌داون شناخته نشد / خام (Ctrl+Shift+V) / تبدیل خاموش': `${compose.converted} / ${compose.notMarkdown} / ${compose.raw} / ${compose.off || 0}`,
    'چسباندن: از راه خود بله / از راه مرورگر / جعبه تغییری نکرد': `${compose.viaBale} / ${compose.viaInsertText} / ${compose.unchanged}`,
    'چسباندن: آخرین دلیل رد (کد)': compose.lastSkip,
  });
  // Version 0.4: Bale's own data as the extension reads it (counts only), and the new features' counters.
  let data = null;
  const onData = (e) => { try { data = JSON.parse(e.detail || '{}'); } catch (_) { data = {}; } };
  document.addEventListener('balepatch:data-result', onData);
  document.dispatchEvent(new CustomEvent('balepatch:data', { detail: JSON.stringify({ cmd: 'status' }) }));
  document.removeEventListener('balepatch:data-result', onData);
  report['اسکریپت دادهٔ بله (۰٫۴) پاسخ داد'] = !!data;
  if (data) Object.assign(report, {
    'داده: store پیدا شد / تنظیمات بی‌صدا هست': `${data.store} / ${data.settings}`,
    'داده: گفت‌وگوهای بارشده / کاربران / گروه‌ها': `${data.dialogs} / ${data.users} / ${data.groups}`,
    'داده: ناخوانده / ناخواندهٔ بی‌صدا / ناخواندهٔ نام‌دار': `${data.unread} / ${data.unreadMuted} / ${data.unreadNamed}`,
    'داده: سنجاق‌شده‌های «همه» / سنجاق‌شدهٔ ناخوانده / شکل داده': `${data.pinnedAll} / ${data.pinnedUnread} / ${data.pinnedRaw}`,
    'داده: uid آدرس همان شناسهٔ گفت‌وگوست': data.uidIsPeerId,
    'داده: نتیجهٔ فهرست ناخوانده (کد)': data.unreadReason,
    'داده: store از بالا / از ریشه پیدا شد': `${data.foundUp} / ${data.foundDown}`,
    'داده: کلیدهای state / dialogsStore / fullDialogs': `${data.stateKeys} / ${data.hasDialogsStore} / ${data.hasFullDialogs}`,
  });
  let feats = null;
  const onFeats = (e) => { try { feats = JSON.parse(e.detail || '{}'); } catch (_) { feats = {}; } };
  document.addEventListener('balepatch:features-diag-result', onFeats);
  document.dispatchEvent(new CustomEvent('balepatch:features-diag'));
  document.removeEventListener('balepatch:features-diag-result', onFeats);
  if (feats) Object.assign(report, {
    'قابلیت‌های ۰٫۴ آماده (از ۸)': feats.ready,
    'دکمه‌های بالای گفت‌وگو (سنجاق و ستاره): تعداد / جا / پهنا': `${feats.headerButtons} / ${feats.headerWhere} / ${feats.headerSize}`,
    'دکمهٔ «کپی با نام و زمان» در نوار انتخاب': feats.copyButton,
    'تعداد متن آماده / برگزیده / یادداشت': `${feats.snippets} / ${feats.favorites} / ${feats.notes}`,
    'کارها: همه / باز / نشان روی پیام‌های همین صفحه': `${feats.tasks} / ${feats.tasksOpen} / ${feats.taskMarks}`,
    'دکمه‌های بالا هنگام پخش صوت: نوار پخش هست / گروه‌های زیر ردیف نام که کنار گذاشته شد / دکمه‌های ما درون نوار پخش (باید نه باشد)': `${feats.headerAudioBar ? 'بله' : 'نه'} / ${feats.headerBelow} / ${feats.headerInAudio ? 'بله' : 'نه'}`,
    'دکمه‌های بالا: فاصلهٔ مرکز دکمه‌های بله / حاشیهٔ داده‌شده به دکمه‌های ما': `${feats.headerPitch} / ${feats.headerMargin}`,
    'نشانهٔ کار زیر پیام: کلیک روی پیام کاردار / کلیک روی خود نشانه': `${feats.taskMarkClicks} / ${feats.taskMarkHits}`,
    'تاریخ کامل: روشن / برچسب شناور / برچسب میان روزها / کامل‌شده الان': `${feats.fdOn} / ${feats.fdFloat} / ${feats.fdDiv} / ${feats.fdDrawn}`,
    'تاریخ کامل: روز نخواند / پیامی پیدا نشد / کلاس برچسب شناخته شد': `${feats.fdMismatch} / ${feats.fdNoDate} / ${feats.fdClass}`,
    'همهٔ گفت‌وگوها برای برگزیده: خوانده شد / تعداد / دلیل': `${feats.chatsOk} / ${feats.chatsN} / ${feats.chatsReason}`,
    'فقط ناخوانده‌ها: روشن / بار زدن / فهرست پیدا نشد / داده خوانده نشد': `${feats.ufOn} / ${feats.ufToggles} / ${feats.ufNoList} / ${feats.ufNoData}`,
    'فقط ناخوانده‌ها: آخرین دلیل (کد)': feats.ufReason,
    'فقط ناخوانده‌ها: تعداد زبانه‌های پوشه / زبانهٔ «خوانده‌نشده» بله هست / بار باز شدن آن': `${feats.ufTabs} / ${feats.ufTab10} / ${feats.ufBaleTab}`,
    'فقط ناخوانده‌ها، کلیک راست: بار / منوی بله باز شد / با پیمایش فهرست / ناموفق / آخرین دلیل / منو زیر فهرست بود / پنهان شد چون گفت‌وگو روی فهرست بود': `${feats.ufMenus} / ${feats.ufMenuOk} / ${feats.ufMenuScrolled} / ${feats.ufMenuFail} / ${feats.ufMenuReason} / ${feats.ufMenuLifted} / ${feats.ufHiddenCovered}`,
    'فقط ناخوانده‌ها، کلیک راست در بله: درخواست / فرستاده شد / ردیف پیدا نشد / دستگیرهٔ منو پیدا نشد': `${feats.rmAsks} / ${feats.rmOpened} / ${feats.rmNoRow} / ${feats.rmNoHandler}`,
    'راهنمای دکمه‌های نوار کناری: نشانگر رفت / نشان داده شد / خطا / آخرین خطا / درون صفحه / به صفحه چسبیده': `${feats.tipHovers} / ${feats.tipShown} / ${feats.tipErrors} / ${feats.tipError} / ${feats.tipInView} / ${feats.tipAttached}`,
    'راهنمای دکمه‌ها، بیشتر: لایهٔ رویی / پوشیده بود / راهنمای سادهٔ مرورگر گذاشته شد / پیمایشِ نادیده / بسته‌شده با پیمایش / ورود موس روی خود دکمه': `${feats.tipTopLayer} / ${feats.tipCovered} / ${feats.tipTitles} / ${feats.tipScrollKept} / ${feats.tipScrollHid} / ${feats.tipEnters}`,
    'فهرست با صفحه‌کلید: کلید / جابه‌جایی / شروع / پیمایش / ته فهرست / باز شد / با کلیک / با مسیر / Alt+L / Esc / فهرست پوشیده / بی‌ردیف / ردیف‌ها الان / با شناسه / روی فهرست افزونه': `${feats.lkKeys} / ${feats.lkMoves} / ${feats.lkStarts} / ${feats.lkScrolls} / ${feats.lkEnds} / ${feats.lkOpens} / ${feats.lkClick} / ${feats.lkNav} / ${feats.lkFocus} / ${feats.lkEsc} / ${feats.lkCovered} / ${feats.lkNoRows} / ${feats.lkRows} / ${feats.lkUids} / ${feats.lkOverlay}`,
    'حالت پیام‌ها (Alt+↑): شروع / جابه‌جایی / آوردن پیام قدیمی‌تر / منو / کار با حرف / تیک / پایان / بی‌پیام / تایپ و بازگشت': `${feats.mmStarts} / ${feats.mmMoves} / ${feats.mmLoads} / ${feats.mmMenus} / ${feats.mmActions} / ${feats.mmTicks} / ${feats.mmExits} / ${feats.mmNoMsgs} / ${feats.mmTyped}`,
    'منوهای بله با کلید: کلید / جابه‌جایی / اجرا / حرف / گزینه نبود / بستن / منو باز شد / منو باز نشد': `${feats.mkKeys} / ${feats.mkMoves} / ${feats.mkPicks} / ${feats.mkLetters} / ${feats.mkMissing} / ${feats.mkCloses} / ${feats.mkOpened} / ${feats.mkNoMenu}`,
    'پنجرهٔ فرمان و میان‌برها: باز شد / فرمان / گفت‌وگو / فهرست میان‌برها / فهرست گفت‌وگوها خوانده نشد': `${feats.kpOpens} / ${feats.kpRuns} / ${feats.kpChats} / ${feats.kpHelps} / ${feats.kpNoChats}`,
    'تقویم رفتن به تاریخ (Alt+G): باز شد / پرش / به همان روز رسید / روز بی‌پیام، بعدی آمد / نامعلوم / ناموفق / آخرین دلیل': `${feats.djOpens} / ${feats.djJumps} / ${feats.djLanded} / ${feats.djLater} / ${feats.djUnknown} / ${feats.djFailed} / ${feats.djReason}`,
    'تقویم، روزهای پیام‌دار: تقویم / گفت‌وگوهای ثبت‌شده / روزهای این گفت‌وگو / آغاز گفت‌وگو معلوم / آموخته از تاریخچهٔ بله / از صفحه / تاریخچهٔ بله (پیام/روز)': `${feats.djCal} / ${feats.djChats} / ${feats.djDays} / ${feats.djFirst && feats.djFirst !== '—'} / ${feats.djFromHistory} / ${feats.djFromPage} / ${feats.djHist}`,
    'تقویم، خواندن ماه از بله: خواندن / کامل / درخواست‌ها / خطا / ردشده / آخرین / ماه‌های خوانده‌شدهٔ این گفت‌وگو / روزهای آموخته از سرور': `${feats.djScans} / ${feats.djScanDone} / ${feats.djScanCalls} / ${feats.djScanErrors} / ${feats.djScanFailed} / ${feats.djLastScan} / ${feats.djMonthsRead} / ${feats.djFromServer}`,
    'اموجی با صفحه‌کلید (Alt+E): دکمهٔ اموجی بله / پنل / باز شد / پنل نیامد / emoji-mart نیامد / حرکت / درج / درج و ماندن / جستجو / بستن / تعویض زبانه / باز با / بسته با / آخرین دلیل': `${feats.ekButton} / ${feats.ekPanel} / ${feats.ekOpens} / ${feats.ekNoPanel} / ${feats.ekNoPicker} / ${feats.ekMoves} / ${feats.ekInserts} / ${feats.ekKeeps} / ${feats.ekSearches} / ${feats.ekCloses} / ${feats.ekTabSwitch} / ${feats.ekOpenBy} / ${feats.ekCloseBy} / ${feats.ekWhy}`,
    'اموجی، باز کردن: دست‌گیرهٔ دکمه (hover / click) / تلاش دوباره / زمان انتظار به میلی‌ثانیه': `${feats.ekBtnProps} / ${feats.ekRetries} / ${feats.ekWaitMs}`,
    'بازگردانی:  روشن / در انتظار / قلاب گرفت / تلاش / require / ماژول / نگه‌داشتهٔ بازارسال / حذف / بازگردانده / انجام‌شده / فوری / از راه SDK / بی‌نگه‌داشت / هنگام بستن صفحه / خطا / آخرین خطا': `${feats.udOn} / ${feats.udPending} / ${feats.udHooked} / ${feats.udTries} / ${feats.udReq} / ${feats.udModule} / ${feats.udHeldF} / ${feats.udHeldD} / ${feats.udUndone} / ${feats.udCommitted} / ${feats.udNow} / ${feats.udSdk} / ${feats.udPassed} / ${feats.udUnload} / ${feats.udErrors} / ${feats.udLastError}`,
    'بازگردانی، کارهای تازه: قلاب زود (ماژول / خروجی / سازنده / فراخوانی / خطا) / گرفته‌شده از پیش / نگه‌داشتهٔ ویرایش / خروج یا حذف گفت‌وگو / پاک کردن تاریخچه / مسدود کردن / بیرون کردن عضو / بی‌کلیک کاربر رد شد': `${feats.udModules} / ${feats.udExports} / ${feats.udCreators} / ${feats.udCalls} / ${feats.udHookErrors} / ${feats.udEarly} / ${feats.udHeldE} / ${feats.udHeldL} / ${feats.udHeldC} / ${feats.udHeldB} / ${feats.udHeldK} / ${feats.udNoUser}`,
    'بازگردانی پس از انجام: گرفتن ارسال‌ها / پیام‌های بازارسال‌شدهٔ ثبت‌شده / پس گرفته شد / پس گرفته نشد / آخرین پس‌گیری / ردیف پنهان‌شده / گفت‌وگوی بسته‌شده / زمان تمام شد': `${feats.udSendHook} / ${feats.udCaptured} / ${feats.udReversed} / ${feats.udRevFail} / ${feats.udLastRev} / ${feats.udRowsHidden} / ${feats.udClosed} / ${feats.udExpired}`,
    'نوار بازگردانی مثل تلگرام: پیام بازارسال بله دیده شد / کنار گذاشته شد / کار قبلی با کار تازه قطعی شد / قطعی با ترک گفت‌وگو / نگه‌داشته هنگام ترک / یادداشت سه‌ثانیه‌ای / نوار نشان داده شد / بسته با کلیک / بسته به‌زور سر صفر / جا: بالای جعبهٔ پیام / پای فهرست / پای پنجره': `${feats.udBaleToasts} / ${feats.udQuieted} / ${feats.udReplaced} / ${feats.udFlushed} / ${feats.udFlushKept} / ${feats.udNotes} / ${feats.udBars} / ${feats.udDismissed} / ${feats.udStuck} / ${feats.udAtChat} / ${feats.udAtList} / ${feats.udAtWindow}`,
    'رونوشت نام گفت‌وگو: رونوشت / از داده / از سربرگ / از فهرست / از ردیف / نامی پیدا نشد / از منوی ⋮ / از منوی ردیف / با کلید / از پنجرهٔ فرمان / ناموفق': `${feats.cnCopies} / ${feats.cnStore} / ${feats.cnHeader} / ${feats.cnList} / ${feats.cnRow} / ${feats.cnNone} / ${feats.cnMenu} / ${feats.cnRowMenu} / ${feats.cnKeys} / ${feats.cnPalette} / ${feats.cnFailed}`,
    'جای ثابت فهرست: روشن / فهرست زیر نظر / پرش / به پایین / به بالا / برگردانده شد / رها شد / مکث برای پیمایش افزونه / تنظیم جای فهرست / خطا / آخرین خطا': `${feats.lgOn} / ${feats.lgTracked} / ${feats.lgJumps} / ${feats.lgDown} / ${feats.lgUp} / ${feats.lgRestored} / ${feats.lgGaveUp} / ${feats.lgPaused} / ${feats.lgSets} / ${feats.lgErrors} / ${feats.lgLastError}`,
    'جای ثابت فهرست، سه پرش آخر (از→به (بلندی دید) نشانی، فاصله از تغییر نشانی، چه کسی، ✓ برگردانده، حالت)': `${feats.lgLast}`,
    'الصاق فایل: جعبه‌های فایل بله / با چندانتخابی / باز شد / انتخاب / تک‌فایل / چندفایل / بیشترین شمار / چندانتخابی افزوده شد / راهنما نشان داده شد': `${feats.atInputs} / ${feats.atMultiple} / ${feats.atDialogs} / ${feats.atPicks} / ${feats.atSingle} / ${feats.atMulti} / ${feats.atMax} / ${feats.atFixed} / ${feats.atTips}`,
    'کلیدهای Page Up/Down در جعبهٔ پیام: کلید / بی‌فهرست / برای خود جعبه / قاب برگردانده‌شده / آخرین جابه‌جایی قاب (px)': `${feats.pgKeys} / ${feats.pgNoList} / ${feats.pgNative} / ${feats.pgRestored} / ${feats.pgShift}`,
    'رفتن به اولین پیام: کلید / اولین / آخرین / رسید / نرسید در ۴ ثانیه / ناموفق / آخرین دلیل': `${feats.csKeys} / ${feats.csFirsts} / ${feats.csLasts} / ${feats.csMoved} / ${feats.csNotMoved} / ${feats.csFailed} / ${feats.csReason}`,
    'منوی ⋮ بالای گفت‌وگو (رنگ و یادداشت): دکمهٔ ⋮ هست / باز شد / منو شناخته شد / گزینهٔ افزوده / الگو پیدا نشد / بی‌گفت‌وگو / انتخاب / بسته شد / باز ماند / الان باز است': `${feats.chmMore} / ${feats.chmOpens} / ${feats.chmMenus} / ${feats.chmInjected} / ${feats.chmNoTemplate} / ${feats.chmNoKey} / ${feats.chmPicks} / ${feats.chmClosed} / ${feats.chmLeftOpen} / ${feats.chmNow}`,
    'پنجرهٔ بازارسال: باز شد / مکان‌نما در جستجو گذاشته شد / خودش داشت / به جستجوی تمام‌صفحه رفت / جعبهٔ جستجو پیدا نشد / الان باز است': `${feats.fwOpens} / ${feats.fwFocused} / ${feats.fwAlready} / ${feats.fwMoved} / ${feats.fwNoBox} / ${feats.fwOpen}`,
    'پنجرهٔ بازارسال با ↑/↓ و Enter: کلید / جابه‌جایی نشان / پیمایش برای ردیف بعدی / ته فهرست / انتخاب با Enter / از آن بی‌پیکان (اولین نتیجه) / ارسال بله نگه داشته شد / مکان‌نما به جستجو برگشت / ردیفی پیدا نشد / الان در جعبهٔ جستجو / ردیف‌های دیده‌شده الان': `${feats.fkKeys} / ${feats.fkMoves} / ${feats.fkScrolls} / ${feats.fkEnds} / ${feats.fkPicks} / ${feats.fkFirst} / ${feats.fkHeld} / ${feats.fkRefocused} / ${feats.fkNoRows} / ${feats.fkInBox} / ${feats.fkRows}`,
    'کلیدهای فهرست: منوی گفت‌وگو / ناخواندهٔ بعدی / ناخوانده‌ای نبود / داده نبود / پوشه / پوشه‌ای نبود / پوشه‌ها الان': `${feats.nkRowMenus} / ${feats.nkNext} / ${feats.nkNoUnread} / ${feats.nkNoData} / ${feats.nkTabs} / ${feats.nkNoTabs} / ${feats.nkTabsNow}`,
    'پنجره‌های بله‌پچ با کلید: جابه‌جایی / آماده شدن خودکار / بازگشت مکان‌نما / پنجره‌های دیده‌شده': `${feats.wkMoves} / ${feats.wkAuto} / ${feats.wkRestored} / ${feats.wkWindows}`,
    'نوار یادداشت: هست / پایین بردن زیرش (بار / موفق / ناموفق) / الان پایین رفته / چه چیزی / پنهان زیر نمایشگر عکس (بار / الان) / نوار پخش صوت / پیکسل پایین‌تر از سربرگ': `${feats.npStrip} / ${feats.npPushes} / ${feats.npOk} / ${feats.npFailed} / ${feats.npNow} / ${feats.npTarget} / ${feats.npCovered} / ${feats.npHidden} / ${feats.npAudio} / ${feats.npExtra}`,
    'پیش‌نمایش بلند آخرین پیام: نشستن موس روی ردیف / راهنمای بریدهٔ بله / بلند شد / بی‌گفت‌وگو / بی‌متن / نخواند (پیش‌نویس، در حال نوشتن، نتیجهٔ جستجو) — سقف': `${feats.pvHovers} / ${feats.pvTitles} / ${feats.pvLonger} / ${feats.pvNoDialog} / ${feats.pvNoText} / ${feats.pvNoMatch} — ${feats.pvMax}`,
    'رنگ گفت‌وگوها: رنگ‌های ذخیره / ردیف‌های فهرست بله / ردیف شناسه‌دار / ردیف رنگی الان': `${feats.ccSaved} / ${feats.ccRows} / ${feats.ccTagged} / ${feats.ccColored}`,
    'رنگ گفت‌وگوها: لایهٔ رنگ (پیش / پس / هیچ‌کدام آزاد نبود) / ردیف‌هایی که جایگیری نسبی گرفتند': `${feats.ccBefore} / ${feats.ccAfter} / ${feats.ccNone} / ${feats.ccRel}`,
    'رنگ گفت‌وگوها: رنگ‌های رسیده به بخش صفحه / از آن‌ها در گفت‌وگوهای بارشدهٔ بله / ردیف رنگی کشیده‌شده / ردیف رنگی کشیده‌نشده': `${feats.ccMap} / ${feats.ccKnown} / ${feats.ccDrawn} / ${feats.ccNotDrawn}`,
    'رنگ گفت‌وگوهای سنجاق‌شده: رنگ ذخیره / ردیفشان روی صفحه / شناسه و رنگ گرفته / رنگ کشیده‌شده — ردیف‌های بی‌شناسه روی صفحه': `${feats.ccPinSaved} / ${feats.ccPinRows} / ${feats.ccPinTagged} / ${feats.ccPinDrawn} — ${feats.ccUntagged}`,
    'رنگ در همه‌جا: ردیف‌های فهرست گفت‌وگوها / ردیف‌های جاهای دیگر (جستجو، اخیر، مخاطبان…) / ردیف رنگی در جاهای دیگر': `${feats.ccListRows} / ${feats.ccOtherRows} / ${feats.ccColoredOther}`,
    'رنگ از راست‌کلیک: راست‌کلیک روی ردیف / منوی ردیف دیده شد / «رنگ گفت‌وگو» افزوده شد / منو بی‌ردیف / الگو پیدا نشد / منو با کلیک بیرون بسته شد / منو باز ماند': `${feats.crOpens} / ${feats.crMenus} / ${feats.crInjected} / ${feats.crNoRow} / ${feats.crNoTemplate} / ${feats.crClosed} / ${feats.crLeftOpen}`,
    'جستجو با ↑/↓ و Enter: کلید در جعبهٔ جستجو / جهت / Enter / بی‌نتیجه / برجسته شد / برجسته نشد / راه دوم / آخرین رد / ردیف پررنگ‌شده / عنوان ردشده / نسخهٔ کهنهٔ React': `${feats.skKeys} / ${feats.skArrows} / ${feats.skEnters} / ${feats.skNoResults} / ${feats.skHigh} / ${feats.skNotHigh} / ${feats.skBody} / ${feats.skSkip} / ${feats.skMarks} / ${feats.skSkips} / ${feats.skStale}`,
    'جستجو با ↑/↓، شمارهٔ بله: خواندن شماره از بله (همین حالا) / کلید با شمارهٔ خوانده / کلید با حدس / صفر شدن با تایپ / ردیف هنوز کشیده‌نشده / شماره بیرون از فهرست / ردیف درونی به‌جای قاب بیرونی': `${feats.skHookNow} / ${feats.skHookKeys} / ${feats.skGuessKeys} / ${feats.skResets} / ${feats.skPending} / ${feats.skBeyond} / ${feats.skInner}`,
    'دکمهٔ «متن آماده» بالای جعبهٔ پیام': feats.snChip,
    'دکمهٔ «متن آماده»: وضع (shown کشیده / no-box جعبه پیدا نشد / covered زیر پنجره) / جعبه‌های پیام در صفحه / دیده‌شده': `${feats.snChipWhy} / ${feats.snBoxes} / ${feats.snBoxesShown}`,
    'دکمه‌های بالای جعبهٔ پیام کنار دکمهٔ «رفتن به پایین»: ستون دکمه‌های شناور بله پیدا شد / بار کنار رفتن': `${feats.snFabColumn} / ${feats.snFabAvoided}`,
    'جعبهٔ زیرنویس تصویر: پیدا شد / چینش پیش از اصلاح / جهت پیش از اصلاح / والد وسط‌چین / چینش پس از اصلاح': `${feats.cpFound} / ${feats.cpAlignBefore} / ${feats.cpDirBefore} / ${feats.cpCentered} / ${feats.cpAlignAfter}`,
    'جعبهٔ زیرنویس، کلید ارسال: تنظیم بله / فرستاده با کلید / خط تازه با Ctrl+Enter / Enter به بله سپرده شد / بی‌مشخصات / انبارهٔ بله': `${feats.cpSetting} / ${feats.cpSends} / ${feats.cpNewlines} / ${feats.cpEnter} / ${feats.cpNoProps} / ${feats.cpStore}`,
    'جعبهٔ زیرنویس، همین حالا: جعبهٔ متن پیدا / نشان‌خورده / چینش، جهت و bidi / جعبهٔ بی‌نشان: عمق صاحب زیرنویس / عمق onConfirm / جعبهٔ موبایلی / بی onConfirm / جعبهٔ بی کلید بله': `${feats.cpNowVisible} / ${feats.cpNowTagged} / ${feats.cpNowAlign} / ${feats.cpOtherOwner} / ${feats.cpOtherConfirm} / ${feats.cpOtherMobile} / ${feats.cpNoConfirm} / ${feats.cpOwnsKeys}`,
    'جعبهٔ زیرنویس، مکان‌نما: رفتن به جعبهٔ زیرنویس / بازگشت به جعبهٔ پیام / رها شده چون جای دیگری می‌نوشتید / جعبهٔ پیام پیدا نشد': `${feats.cpFocusIn} / ${feats.cpFocusOut} / ${feats.cpFocusKept} / ${feats.cpNoComposer}`,
    'سنجاق از داخل گفت‌وگو: کلیک / سنجاق / برداشتن / ناموفق / آخرین دلیل / نوع گفت‌وگو پیدا نشد / وضع گفت‌وگوی باز و شمار سنجاق‌ها': `${feats.cpinClicks} / ${feats.cpinPins} / ${feats.cpinUnpins} / ${feats.cpinFailed} / ${feats.cpinReason} / ${feats.cpinNoType} / ${feats.cpinState}`,
    'فضای شخصی: شناسهٔ خودتان خوانده شد / دلیل / باز شد / برگشت / ناموفق': `${feats.svId} / ${feats.svReason} / ${feats.svOpens} / ${feats.svBacks} / ${feats.svFailed}`,
    'دکمه‌های پایین نوار کناری: اندازه (s کوچک، xs فقط نماد) / در جریان فهرست / شمار سنجش': `${feats.rlSize} / ${feats.rlFlow} / ${feats.rlTries}`,
    'جداکننده‌های گروه دکمه‌ها: لازم / دیده می‌شوند (باید ۲ / ۲ باشد)': `${feats.rlSeps} / ${feats.rlSepsDrawn}`,
    'نوار کناری کوتاه: فشرده‌سازی دکمه‌های خود بله (۰ هیچ، ۱ کم، ۲ فقط نماد) / دکمه‌های افزونه بیرون از پنجره (باید ۰ باشد)': `${feats.rlTight} / ${feats.rlOut}`,
    'نمای فهرست (یک دکمه، چهار حالت): حالت کنونی / کلیک‌ها': `${feats.lvState} / ${feats.lvCycles}`,
    'بایگانی در نوار کناری: روشن / بله ردیف بایگانی دارد / گفت‌وگوهای بایگانی / ناخوانده در آن / دکمه کشیده شد / باز کردن / برگشت': `${feats.ltArchiveRail} / ${feats.ltArchiveRow} / ${feats.ltTotal} / ${feats.ltUnread} / ${feats.ltButton} / ${feats.ltOpens} / ${feats.ltBacks}`,
    'استوری‌ها در نوار کناری: روشن / ماژول استوری بله / بخش استوری در داده / ردیف باز است / دیده‌نشده هست / صاحبان استوری / ماژول لوگو / لوگو پیچیده شد / بار پنهان شد / ردیف بسته شد / توقف ایمنی / نگهبان وصل / نگاه با دکمه / نشانهٔ استوری همین حالا در صفحه': `${feats.tbHide} / ${feats.tbApi} / ${feats.tbState} / ${feats.tbRow} / ${feats.tbUnseen} / ${feats.tbOwners} / ${feats.tbLogoMods} / ${feats.tbLogoWrapped} / ${feats.tbLogoStripped} / ${feats.tbResets} / ${feats.tbTrips} / ${feats.tbGuard} / ${feats.tbPeeks} / ${feats.tbAvatars}`,
    'پوشه‌ها در یک دکمه: روشن / زبانه‌ها پنهان / دکمه کشیده شد / زبانه‌ها / جعبهٔ جستجو / قاب زبانه‌ها پیدا شد / باز کردن فهرست / انتخاب / جاگذاری / برگرداندن': `${feats.fmOn} / ${feats.fmFolded} / ${feats.fmButton} / ${feats.fmTabs} / ${feats.fmSearch} / ${feats.fmWrapper} / ${feats.fmOpens} / ${feats.fmPicks} / ${feats.fmPlaced} / ${feats.fmUnplaced}`,
    'پنهان کردن تبلیغ: روشن / ردیف تبلیغ برداشته از فهرست / سربرگ فهرست برداشته / تبلیغ کانال همین حالا در صفحه / تبلیغ فهرست همین حالا در صفحه': `${feats.ltHideAds} / ${feats.ltAdsHidden} / ${feats.ltHeaderDropped} / ${feats.ltSponsoredNow} / ${feats.ltAdsDrawn}`,
    'بازارسال بی‌نام: انتخاب از منو / بی گزینهٔ بازارسال / آماده شد / کلید بله روشن شد / بی‌نام شد در فرستادن / بله خودش بی‌نام فرستاد / خواننده خودش عوض کرد / فرستاده / پنجره بسته شد / منقضی / برچسب / لغو / خطا': `${feats.faPicks} / ${feats.faNoItem} / ${feats.faArms} / ${feats.faApplied} / ${feats.faPatched} / ${feats.faKept} / ${feats.faUserTook} / ${feats.faSent} / ${feats.faClosed} / ${feats.faExpired} / ${feats.faPills} / ${feats.faCancels} / ${feats.faErrors} ${feats.faLastError}`,
    'فیلتر روی فهرست خود بله: قلاب (runtime خوب است) / بسته‌ها / ماژول فهرست / جزء پیچیده / React / فهرست روی صفحه': `${feats.lfHooked} / ${feats.lfChunks} / ${feats.lfModules} / ${feats.lfExports} / ${feats.lfReact ? 'بله' : 'نه'} / ${feats.lfMain}`,
    'فیلتر روی فهرست خود بله: حالت / ماند / کنار رفت / بار رسم / بی‌داده / خطا / آخرین خطا': `${feats.lfMode} / ${feats.lfKept} / ${feats.lfDropped} / ${feats.lfRenders} / ${feats.lfNoData} / ${feats.lfErrors} / ${feats.lfLastError}`,
    'عدد ناخوانده در نتایج جستجو: ماژول ردیف بله / پیچیده شد / ردیف جستجو رسم شد / با عدد / عدد خاکستری (بی‌صدا) / نبود در گفت‌وگوهای بارشده': `${feats.scModules} / ${feats.scWrapped} / ${feats.scRows} / ${feats.scCounted} / ${feats.scMuted} / ${feats.scNoDialog}`,
    'حالت کار: روشن / فهرست روی صفحه (work، unread یا none) / بار زدن / پس از تازه کردن برگشت': `${feats.wmOn} / ${feats.wmView} / ${feats.wmToggles} / ${feats.wmRestored}`,
    'حالت کار: گفت‌وگوی دیده / بی‌صدای پنهان / شمارهٔ پوشه / بار آوردن گفت‌وگوهای قدیمی‌تر': `${feats.wmShown} / ${feats.wmMuted} / ${feats.wmFolder} / ${feats.wmLoadMore}`,
    'داده، حالت کار: پوشه / شمار پوشه‌ها / در این پوشه / دیده / بی‌صدا / بایگانی / بی‌نوع': `${data.workFolder} / ${data.workFolders} / ${data.workInView} / ${data.workShown} / ${data.workMuted} / ${data.workArchived} / ${data.workNoType}`,
    'ترتیب جستجو، تازه‌ترین اول: روشن / وصل به انباره / مقدار کنونی (ours، bale یا none) / گفت‌وگوها / جایگزینی / تازه‌سازی / بار کردن شمارش بله / ردیف‌های شمارش بله / بیشترین کلیک / ننشست / برگرداندن / ترمز (دفعه، ازکارافتاده، نگه‌داشته) / خطا': `${feats.soOn} / ${feats.soHooked} / ${feats.soNow} / ${feats.soChats} / ${feats.soReplaced} / ${feats.soRefreshed} / ${feats.soBaleLoads} / ${feats.soBaleEntries} / ${feats.soBaleMax} / ${feats.soNotApplied} / ${feats.soRestores} / ${feats.soTrips}، ${feats.soStopped}، ${feats.soHeld} / ${feats.soErrors} ${feats.soLastError}`,
    'کپی با نام و زمان: موفق / ناموفق / آخرین دلیل': `${feats.copies} / ${feats.copyFailed} / ${feats.copyReason}`,
  });
  else report['قابلیت‌های ۰٫۴ پاسخ دادند'] = false;
  // Version and the audio bar first (0.4.30): the owner saw no change on 0.4.29, and these say whether the new code ran.
  // The snippet runs in the page's own world, as audio-main.js does, so it can also look at Bale's audio bar itself.
  const audioDirect = (() => {
    const fk = (el) => { const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$')); return k ? el[k] : null; };
    let fiberBars = 0;
    for (const d of document.querySelectorAll('div')) {
      const f = fk(d);
      for (let r = f && f.return, i = 0; r && i < 6; r = r.return, i++) {
        if (r.memoizedProps && r.memoizedProps['data-sentry-element'] === 'NewAudioBar') { fiberBars += 1; break; }
        if (r.stateNode instanceof Element) break;
      }
    }
    const ltr = Array.from(document.querySelectorAll('div[dir="ltr"]')).filter((d) => d.children.length >= 3 && d.querySelector('svg')).length;
    return `${!!window.__balePatchAudioMain} / ${fiberBars} / ${ltr} / ${document.querySelectorAll('[data-bp-ab]').length}`;
  })();
  const fa = feats || {};
  show.pairs('نسخه، نوار پخش صدا، نوار زمان ویدئو و کشیدن فایل', {
    'نسخهٔ افزونه در این صفحه (اگر کهنه است، صفحه را با F5 تازه کنید)': feats ? (feats.version || '—') : 'بی‌پاسخ',
    'نوار پخش صدا، نگاه مستقیم: کد صدا بار شده / نوار از روی React / گروه سه‌دکمه‌ای / نوار نشانه‌خورده': audioDirect,
    'نوار پخش صدا، همین حالا (صدایی را پخش کنید): نوار پیدا / پخش‌کنندهٔ بله / خود صدا / زمان و مدت / دکمه‌های پرش / لایهٔ جابه‌جایی / دکمهٔ سرعت / خط سبز بله': `${fa.abBar} / ${fa.abCtx} / ${fa.abMedia} / ${fa.abTiming} / ${fa.abSkipsDrawn} / ${fa.abSeekDrawn} / ${fa.abSpeedTagged} / ${fa.abLine}`,
    'نوار پخش صدا، شمارنده‌ها: نوار دیده شد / فقط از روی شکل / بی پخش‌کننده / پرش / جابه‌جایی / کشیدن / بی زمان / جابه‌جایی ناموفق / خطا و آخرینش': `${fa.abBars} / ${fa.abShapeOnly} / ${fa.abNoCtx} / ${fa.abSkips} / ${fa.abSeeks} / ${fa.abDrags} / ${fa.abNoTiming} / ${fa.abSeekFailed} / ${fa.abErrors} ${fa.abLastError}`,
    'نوار پخش صدا، سرعت: اکنون / تنظیم / کلیک ۱× و قبلی / باز شدن پنل / چرخ موس / ناموفق / بازگردانده پس از بارگذاری': `${fa.abSpeed} / ${fa.abSpeedSets} / ${fa.abToggles} / ${fa.abOpens} / ${fa.abWheel} / ${fa.abSpeedFailed} / ${fa.abRestored}`,
    'نوار پخش صدا، جست‌وجو: پیدا شد از راه / دفعه‌ها / بی‌بخش / صدای باز در بله / گروه سه‌دکمه‌ای / از روی React / دکمه‌های گروه پخش': `${fa.abFoundBy} / ${fa.abScans} / ${fa.abFiberNoParts} / ${fa.abTrack} / ${fa.abLtr} / ${fa.abFiber} / ${fa.abKids}`,
    'کشیدن فایل، همین حالا (گفت‌وگویی با فایل باز باشد): انبار فایل‌های بله / کیت بله / گرفتن نشانی / ردیف فایل در صفحه / فایل‌های شناخته / دریافت‌شده / با نشانی': `${fa.fdStore} / ${fa.fdSdk} / ${fa.fdUrlFn} / ${fa.fdDocs} / ${fa.fdFiles} / ${fa.fdBlobs} / ${fa.fdUrls}`,
    'کشیدن فایل، شمارنده‌ها: فشار روی فایل / آماده شد / کشیدن شروع شد / با خود فایل / با نشانی / فایل هم برای صفحه‌ها / بی فایل و نشانی / «لحظه‌ای بعد» / دریافت شروع شد / نشانی خواسته / خواستن ناموفق / نشانی رسید / محافظت‌شده / پیام بی فایل / رهاشده روی خود بله / پایان / پایان بی رها کردن / خطا و آخرینش / آخرین نوع و راه': `${fa.fdDowns} / ${fa.fdArmed} / ${fa.fdStarts} / ${fa.fdBlob} / ${fa.fdUrl} / ${fa.fdFile} / ${fa.fdNone} / ${fa.fdWaits} / ${fa.fdDownloads} / ${fa.fdPrefetch} / ${fa.fdPrefetchFailed} / ${fa.fdUrlArrived} / ${fa.fdProtected} / ${fa.fdNoInfo} / ${fa.fdOwnDrops} / ${fa.fdEnds} / ${fa.fdEndsNone} / ${fa.fdErrors} ${fa.fdLastError} / ${fa.fdLastKind} ${fa.fdLastSrc}`,
    'کشیدن فایل، آماده‌سازی: پیام‌های رسم‌شده / گذر ماوس روی فایل / آماده با گذر / آماده با فشار / mousedown لغوشده / dragstart لغوشده / کشیدن از جای دیگر پیام / آخرین علت نیافتن (برای جزئیات: tools/check-drag.js)': `${fa.fdItems} / ${fa.fdHovers} / ${fa.fdArmedHover} / ${fa.fdArmedPress} / ${fa.fdDownPrevented} / ${fa.fdDragPrevented} / ${fa.fdOtherDrags} / ${fa.fdMiss}`,
    'دانلود یکجا و ادغام صوت: دکمه‌ها / زدن zip / زدن ادغام / انجام شد / نشد / لغو / آخرین خطا / فایل‌های نرسیدهٔ آخرین / فاصله (ثانیه) / بخش صفحه / قاب افزونه / رمزگذار صدا در مرورگر / رمزگذار به‌کاررفته / فایل گرفته‌شده / نرسیده / دریافت با بله / از نو / zip ساخته / ادغام / WAV / ذخیره با قاب / با پیوند / خطای بخش صفحه / زمان آخرین (میلی‌ثانیه) / حجم آخرین / ثانیهٔ آخرین ادغام': `${fa.bsButtons} / ${fa.bsZipClicks} / ${fa.bsMergeClicks} / ${fa.bsDone} / ${fa.bsFailed} / ${fa.bsCancelled} / ${fa.bsLastErr} / ${fa.bsLastMissing} / ${fa.bsGap} / ${fa.bsMain} / ${fa.bsFrame} / ${fa.bsEncoderApi} / ${fa.bsEncoder} / ${fa.bsFetched} / ${fa.bsFetchFailed} / ${fa.bsDownloads} / ${fa.bsRestarts} / ${fa.bsZips} / ${fa.bsMerges} / ${fa.bsWav} / ${fa.bsSaved} / ${fa.bsByLink} / ${fa.bsErrors} / ${fa.bsLastError} / ${fa.bsLastMs} / ${fa.bsLastBytes} / ${fa.bsLastSeconds}`,
    'متن صوتی روی همین رایانه: پیام صوتی دیده‌شده / دکمهٔ ما / دکمهٔ خود بله / بخش متن بله در دسترس / قاب افزونه / زدن‌ها / فرستاده به ابزار / متن آمد / از حافظه / بی‌گفتار / ابزار نصب نیست / مدل پیدا نشد / صدا در مرورگر نبود / خطا / آخرین خطا / زمان آخرین (میلی‌ثانیه) / ثانیهٔ صدا / متن‌های نگه‌داشته': `${fa.vtVoices} / ${fa.vtButtons} / ${fa.vtBale} / ${fa.vtSlice} / ${fa.vtFrame} / ${fa.vtClicks} / ${fa.vtSent} / ${fa.vtTexts} / ${fa.vtCached} / ${fa.vtEmpty} / ${fa.vtNoHost} / ${fa.vtNoEngine} / ${fa.vtNoBlob} / ${fa.vtErrors} / ${fa.vtLastError} / ${fa.vtLastMs} / ${fa.vtLastSeconds} / ${fa.vtSaved}`,
    'رونوشت فایل: قاب افزونه آماده / درخواست‌ها / فرستاده به قاب / ذخیره در Downloads\\BalePatch / زمان آخرین ذخیره (میلی‌ثانیه) / روی کلیپ‌بورد / ابزار رونوشت نصب نیست / خطا / آخرین خطا / پیام بی فایل / منتظر نشانی / دریافت بله آغاز شد / بی قاب (تب تازه نشده) / کشیدن‌ها': `${fa.fdFrame} / ${fa.fdCopyAsks} / ${fa.fdCopySent} / ${fa.fdCopySaved} / ${fa.fdCopySaveMs} / ${fa.fdCopied} / ${fa.fdCopyNoHost} / ${fa.fdCopyErrors} / ${fa.fdCopyLastError} / ${fa.fdCopyNoFile} / ${fa.fdCopyWaited} / ${fa.fdCopyDownloads} / ${fa.fdCopyNoFrame} / ${fa.fdUrlDrags}`,
    'نوار زمان ویدئو، همین حالا (ویدئویی را باز نگه دارید): کنترل‌ها / نوار زمان / خود ویدئو / نوع منبع / آمادگی ۰ تا ۴ / مدت به ثانیه / درصد جابه‌جاشدنی': `${fa.vsControls} / ${fa.vsTrack} / ${fa.vsVideo} / ${fa.vsSrc} / ${fa.vsReady} / ${fa.vsDuration} / ${fa.vsSeekPct}`,
    'نوار زمان ویدئو، شمارنده‌ها: کلیک / کشیدن / جابه‌جایی / رسید / نرسید / نرسید چون جابه‌جاشدنی نبود / بی ویدئو / بی مدت / خطا / آخرین نرسیدن / آخرین خطا': `${fa.vsPresses} / ${fa.vsDrags} / ${fa.vsSeeks} / ${fa.vsLanded} / ${fa.vsMissed} / ${fa.vsNotSeekable} / ${fa.vsNoVideo} / ${fa.vsNoDuration} / ${fa.vsErrors} / ${fa.vsLastMiss} / ${fa.vsLastError}`,
    'نوار زمان ویدئو، گرفتن کلیک: نوار دیده می‌شود / کلیک روی خود نوار / کلیک از روی مختصات / فشار درون کنترل‌ها / چیزی که روی نوار بود': `${fa.vsShown} / ${fa.vsByTarget} / ${fa.vsByPoint} / ${fa.vsDownsIn} / ${fa.vsOnTop}`,
    'پیام‌های ذخیره‌شده: روشن / به بله وصل شد / دیر وصل شد': `${fa.ccState}`,
    'پیام‌های ذخیره‌شده، باز کردن‌ها: همه / جواب زیر نیم ثانیه / منتظر ماند / نشان داده شد / شمار پیام': `${fa.ccOpens}`,
    'پیام‌های ذخیره‌شده، پایان: پیام‌های تازه رسید / گفت‌وگو ترک شد / بله خطا داد / آخرین انتظار (میلی‌ثانیه)': `${fa.ccEnds}`,
    'پیام‌های ذخیره‌شده، نشان داده نشد: چیزی ذخیره نبود / از قبل پیام داشت / انبار نبود / گفت‌وگو عوض شد / خطا / آخرین خطا': `${fa.ccWhy}`,
    'رفتارهای تلگرام، کلیدهای حالت انتخاب: همه / حذف / بازارسال / پاسخ / رونوشت / دکمه نبود': `${fa.tgSel}`,
    'رفتارهای تلگرام، دوبار کلیک: روی حباب / پاسخ داده شد / کنار حباب (واکنش خود بله) / ناموفق / کنار رفت برای انتخاب متن / روشن': `${fa.tgDbl}`,
    'رفتارهای تلگرام، نوشتن بی‌کلیک: همه / به جعبهٔ پیام / به جستجو / گفت‌وگوی بی‌جعبه / روشن': `${fa.tgType}`,
    'رفتارهای تلگرام، خواندن همه: کلیک راست / در منوی بله / منوی خودمان / انجام شد / گفت‌وگوها / چیزی نبود / خطا / آخرین خطا / دسترسی به داده': `${fa.tgRead}`,
    'رفتارهای تلگرام، کلیدهای ویدئو: همه / پرش / پخش و توقف / سرعت / سپرده به بله': `${fa.tgVid}`,
    'انتخاب با کشیدن (مثل تلگرام): فشار برای شروع / از کنار حباب / از فاصلهٔ میان پیام‌ها / روی خود حباب (رد شد) / کشیدن واقعی': `${fa.dsPresses} / ${fa.dsByRow} / ${fa.dsByGap} / ${fa.dsOnBubble} / ${fa.dsDrags}`,
    'نشانگر بارگیری ویدئو: ویدئوهای باز‌شده / حجم پیدا شد / حجم پیدا نشد / از پیش در مرورگر / نشانگر دیده شد / کامل شد / بیشترین درصد / نوع آخرین منبع / آخرین سرعت (ثانیهٔ ویدئو بر ثانیه) / خطا / آخرین خطا / همین حالا: ویدئو، نشانگر، حجم': `${fa.vlViewers} / ${fa.vlSized} / ${fa.vlNoSize} / ${fa.vlLocal} / ${fa.vlShown} / ${fa.vlCompleted} / ${fa.vlMaxPct} / ${fa.vlKind} / ${fa.vlRate} / ${fa.vlErrors} / ${fa.vlLastError} / ${fa.vlVideoNow}، ${fa.vlBadgeNow}، ${fa.vlSizeNow}`,
    'نام فایل‌ها، همین حالا: نام فایل در صفحه / هنوز کوتاه‌شده / هنوز سقف پهنای بله را دارند (باید ۰ باشد) / نگه داشتن موس / نام کامل در راهنما': `${fa.fnNames} / ${fa.fnCut} / ${fa.fnCapped} / ${fa.fnHovers} / ${fa.fnTitled}`,
  });
  show.pairs('بخش ۱: صفحه و افزونه', report);

  // Second part: waits for the next message menu (right-click a message within two minutes) and prints its layout:
  // sizes and overflow of the boxes around the extension's item, no text.
  if (window.__bpMenuDone) window.__bpMenuDone(); // a watcher left from an earlier run
  {
    let opened = false;
    const wait = show.note('حالا روی یک پیام در گفت‌وگو راست‌کلیک کنید (تا دو دقیقه)؛ بخش ۲ و ۳ همین‌جا اضافه می‌شود.');
    const done = () => { mo.disconnect(); clearTimeout(stopper); window.__bpMenuDone = null; };
    const inspect = (menu) => {
      const li = menu.querySelector('[data-bp-item]');
      // Bale's message menu items are divs with an svg and a bdi title (no sentry marker); older menus use li + p.
      const items = Array.from(menu.querySelectorAll('bdi, p')).filter((t) => !t.closest('[data-bp-item]') && t.textContent.trim());
      const r = li && li.getBoundingClientRect();
      const hit = r && r.height ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      let st = null;
      const onSt = (e) => { try { st = JSON.parse(e.detail || '{}'); } catch (_) { st = {}; } };
      document.addEventListener('balepatch:unread-diag-result', onSt);
      document.dispatchEvent(new CustomEvent('balepatch:unread-diag'));
      document.removeEventListener('balepatch:unread-diag-result', onSt);
      wait.textContent = 'منو باز شد. از کل این پنل عکس بگیرید (اگر بلند است، آن را پایین بکشید و دو عکس بگیرید).';
      show.pairs('بخش ۲: منوی پیام', {
        'گزینهٔ افزونه در منو هست': !!li,
        'تعداد عنوان‌های خود بله در منو': items.length,
        'گزینهٔ افزونه ارتفاع دارد (پیکسل)': r ? Math.round(r.height) : 0,
        'گزینهٔ افزونه درون پنجره است': !!(r && r.top >= 0 && r.bottom <= innerHeight),
        'روی گزینهٔ افزونه چیز دیگری نیست': !!(hit && li.contains(hit)),
        'منو برای همهٔ گزینه‌ها جا نداشت و پیمایش‌پذیر شد': (() => { const w = li && li.parentNode && li.parentNode.parentElement; return w ? getComputedStyle(w).overflowY === 'auto' : '—'; })(),
        'منو باز شد / گزینه افزوده شد': st ? `${st.menusSeen} / ${st.injected}` : '—',
        'پیام راست‌کلیک‌شده پیدا نشد / الگو پیدا نشد': st ? `${st.noMessage} / ${st.noTemplate}` : '—',
      });
      // From the item (or the first menu item) up to three levels above the menu.
      const start = li || items[0] || menu;
      const rows = [];
      let above = -1;
      for (let n = start; n && n !== document.body && above < 3; n = n.parentElement) {
        if (n === menu) above = 0; else if (above >= 0) above += 1;
        const cs = getComputedStyle(n);
        rows.push({
          'عنصر': n.tagName.toLowerCase() + (n === menu ? ' (منو)' : '') + (n === li ? ' (گزینهٔ افزونه)' : ''),
          'ارتفاع درون‌خطی': n.style.height || '—',
          'ارتفاع واقعی': n.clientHeight,
          'ارتفاع محتوا': n.scrollHeight,
          'overflow': cs.overflowY,
          'max-height': cs.maxHeight,
          'position': cs.position,
        });
      }
      show.rows('بخش ۳: چیدمان منو، از گزینه تا خود منو', rows);
    };
    const mo = new MutationObserver(() => {
      const menu = document.querySelector('[aria-label="message-menu"]');
      if (!menu) return;
      opened = true;
      done();
      setTimeout(() => inspect(menu), 800);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    window.__bpMenuDone = done;
    const stopper = setTimeout(() => { done(); if (!opened) wait.textContent = 'دو دقیقه گذشت و منویی باز نشد.'; }, 120000);
  }
  return report;
})();
