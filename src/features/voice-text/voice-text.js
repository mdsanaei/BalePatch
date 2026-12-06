// The isolated half of «متن روی همین رایانه» (voice-main.js does the work in the page's world): the toasts, the texts
// already made (chrome.storage `voiceText.items`, {id: {t, at}}, newest last, at most MAX), answered synchronously to
// the page half, and BP.voiceText.stats() for the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.voiceText) return;
  const KEY = 'voiceText.items';
  const MAX = 500;
  let items = {};
  BP.storage.get(KEY).then((v) => { if (v && typeof v === 'object') items = { ...v, ...items }; }).catch(() => {});

  document.addEventListener('balepatch:voicetext-get', (e) => {
    const it = items[String(e.detail)];
    document.dispatchEvent(new CustomEvent('balepatch:voicetext-cache', { detail: it && it.t ? it.t : '' }));
  });
  document.addEventListener('balepatch:voicetext-save', (e) => {
    try {
      const { id, text } = JSON.parse(e.detail);
      if (!id || !text) return;
      delete items[id];
      items[id] = { t: String(text).slice(0, 20000), at: Date.now() };
      const ks = Object.keys(items);
      for (let i = 0; i < ks.length - MAX; i++) delete items[ks[i]];
      BP.storage.set(KEY, items).catch(() => {});
    } catch (_) { /* bad detail */ }
  });

  const INSTALL = 'برای «متن روی همین رایانه»، ابزار کوچک صوت بله‌پچ باید یک بار نصب شود: در پوشهٔ افزونه، tools\\voice-helper\\install.cmd را اجرا کنید (راهنما: tools\\voice-helper\\README.md) و بعد دوباره دکمه را بزنید.';
  const TEXT = {
    'no-host': INSTALL,
    'no-engine': 'ابزار صوت بله‌پچ نصب است ولی مدل tinyasr را پیدا نمی‌کند؛ install.cmd را با نشانی پوشهٔ tinyasr دوباره اجرا کنید.',
    'no-frame': 'این تب بله با نسخهٔ قبلی افزونه باز شده است؛ صفحه را با F5 تازه کنید.',
    'no-blob': 'صدای این پیام هنوز در مرورگر نیست؛ یک بار آن را پخش کنید و دوباره دکمه را بزنید.',
    empty: 'در این پیام صوتی گفتاری شنیده نشد.',
    'too-long': 'این پیام صوتی بیش از یک ساعت است؛ برای آن از ابزار جداگانهٔ پیاده‌سازی استفاده کنید.',
  };
  document.addEventListener('balepatch:voicetext-note', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail); } catch (_) { return; }
    if (d.code === 'progress') { BP.toast(`در حال تبدیل به متن… بخش ${BP.faDigits(d.part)} از ${BP.faDigits(d.parts)}`, 2500); return; }
    if (d.code === 'error') { BP.toast('تبدیل به متن نشد (' + (d.err || 'خطا') + ').'); return; }
    const t = TEXT[d.code];
    if (t) BP.toast(t, d.code === 'no-host' ? 9000 : undefined);
  });

  BP.voiceText = {
    stats() {
      let out = null;
      const on = (e) => { try { out = JSON.parse(e.detail); } catch (_) { /* ignore */ } };
      document.addEventListener('balepatch:voicetext-state', on);
      document.dispatchEvent(new CustomEvent('balepatch:voicetext', { detail: 'status' }));
      document.removeEventListener('balepatch:voicetext-state', on);
      if (out) out.saved = Object.keys(items).length;
      return out;
    },
  };
})();
