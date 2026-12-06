// The isolated half of file-drag (file-drag-main.js does the work in the page's world): the toasts the page half asks
// for, the extension frame used by «رونوشت فایل», that item in Bale's message menu, Ctrl+C in the media viewer, and
// BP.fileDrag.stats() for the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.fileDrag) return;
  const INSTALL = 'برای رونوشت فایل، ابزار کوچک بله‌پچ باید یک بار نصب شود: در پوشهٔ افزونه، فایل tools\\copy-helper\\install.cmd را با دوبار کلیک اجرا کنید و بعد دوباره «رونوشت فایل» را بزنید.';
  const TEXT = {
    wait: 'نشانی این فایل همین حالا از بله خواسته شد؛ یک لحظه بعد دوباره بکشید.',
    downloading: 'این فایل هنوز در مرورگر نیست؛ دریافتش شروع شد. وقتی دریافت تمام شد، دوباره آن را بکشید.',
    loading: 'این فایل در حال دریافت است؛ وقتی تمام شد، دوباره آن را بکشید.',
    'no-store': 'بله‌پچ فایل این پیام را پیدا نکرد؛ یک بار روی پیکان دریافت آن بزنید و پس از دریافت دوباره امتحان کنید.',
    'copy-working': 'در حال رونوشت فایل…',
    copied: 'فایل رونوشت شد؛ در تلگرام، Claude، ورد یا یک پوشه Ctrl+V بزنید.',
    'no-host': INSTALL,
    'copy-error': 'رونوشت فایل نشد؛ اگر کروم برای این نوع فایل هشدار داده، آن را در فهرست دریافت‌ها نگه دارید و دوباره امتحان کنید.',
    'copy-folder': 'کروم فایل‌ها را جایی جز پوشهٔ Downloads ویندوز ذخیره می‌کند و ابزار رونوشت فقط فایل‌های پوشهٔ Downloads\\BalePatch را می‌پذیرد؛ در تنظیمات کروم، بخش «دریافت‌ها»، پوشهٔ Downloads را برگزینید.',
    'copy-no-file': 'در این پیام فایلی برای رونوشت پیدا نشد.',
    'copy-protected': 'فرستندهٔ این گفت‌وگو ذخیره و کپی را بسته است.',
    'copy-downloading': 'این فایل هنوز در مرورگر نیست؛ دریافتش شروع شد. وقتی تمام شد، دوباره «رونوشت فایل» را بزنید.',
    'copy-loading': 'این فایل در حال دریافت است؛ وقتی تمام شد، دوباره «رونوشت فایل» را بزنید.',
    'copy-no-frame': 'این تب بله با نسخهٔ قبلی افزونه باز شده است؛ صفحه را با F5 تازه کنید.',
  };
  document.addEventListener('balepatch:filedrag-note', (e) => { const t = TEXT[e.detail]; if (t) BP.toast(t); });

  // The extension frame that saves a file and hands it to the copy helper (drag-frame.js says why). It is tiny,
  // transparent, out of the way and takes no pointer; file-drag-main.js finds it by `data-bp-dragframe`.
  function frame() {
    if (document.querySelector('iframe[data-bp-dragframe]')) return;
    let src = '';
    try { src = chrome.runtime.getURL('src/features/file-drag/drag-frame.html'); } catch (_) { return; }
    const f = document.createElement('iframe');
    f.setAttribute('data-bp-dragframe', '');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.src = src;
    f.style.cssText = 'position:fixed;left:-4px;top:-4px;width:2px;height:2px;border:0;opacity:0;pointer-events:none;z-index:-1;';
    (document.body || document.documentElement).append(f);
  }
  if (document.body) frame(); else document.addEventListener('DOMContentLoaded', frame, { once: true });
  // React may redraw body's children; put the frame back if it went.
  setInterval(frame, 5000);

  const has = (el) => {
    let v = '0';
    const on = (e) => { v = e.detail; };
    document.addEventListener('balepatch:filecopy-state', on);
    el.dispatchEvent(new CustomEvent('balepatch:filecopy', { detail: 'has', bubbles: true, composed: true }));
    document.removeEventListener('balepatch:filecopy-state', on);
    return v === '1';
  };
  const copy = (el) => el.dispatchEvent(new CustomEvent('balepatch:filecopy', { detail: 'copy', bubbles: true, composed: true }));

  // «رونوشت فایل» in Bale's message menu, only on messages that carry a file.
  const ICON = '<rect x="8" y="8" width="11" height="13" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-8A1.5 1.5 0 0 0 5 5.5V16a1.5 1.5 0 0 0 1.5 1.5H8" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M11 13h5M11 16h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
  if (BP.messageMenu) {
    BP.messageMenu.add({
      id: 'copy-file', title: 'رونوشت فایل', icon: ICON,
      hidden: (msgEl) => !(msgEl && has(msgEl)),
      onPick(msgEl) { if (BP.closeMenu) BP.closeMenu(); if (msgEl) copy(msgEl); },
    });
  }

  // Ctrl+C in Bale's photo / video viewer copies the shown file (when no text is selected and no box has focus).
  const VIEWER = '#VideoContentWrapper, [data-sentry-source-file="MediaView.modal.tsx"], [data-sentry-component*="MediaView"]';
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== 'KeyC' || e.repeat) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    const sel = window.getSelection && String(window.getSelection() || '');
    if (sel) return;
    const v = [...document.querySelectorAll(VIEWER)].find((n) => n.getClientRects().length);
    if (!v) return;
    const media = [...v.querySelectorAll('video, img, canvas')].filter((m) => { const r = m.getBoundingClientRect(); return r.width >= 56 && r.height >= 56; }).sort((x, y) => { const rx = x.getBoundingClientRect(); const ry = y.getBoundingClientRect(); return ry.width * ry.height - rx.width * rx.height; })[0];
    const target = media || v;
    if (!has(target)) return;
    e.preventDefault();
    copy(target);
  }, true);

  BP.fileDrag = {
    stats() {
      let s = null;
      const on = (e) => { try { s = JSON.parse(e.detail || '{}'); } catch (_) { s = null; } };
      document.addEventListener('balepatch:filedrag-state', on);
      document.dispatchEvent(new CustomEvent('balepatch:filedrag'));
      document.removeEventListener('balepatch:filedrag-state', on);
      return s;
    },
  };
})();
