// Feature: copy the selected messages as text, with who wrote each one and when.
// Bale's own «کپی» on a selection gives only the texts, one after another. Here a button in Bale's selection bar
// (and Alt+C while messages are selected) copies them as:
//   نام فرستنده — ۲۴ آبان، ۱۰:۳۰
//   متن پیام
// with «من» for your own messages and [عکس]، [فایل]… for media. The data comes from Bale's own selection
// (src/core/data-main.js, 'selected'), so messages scrolled out of view are included too.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.data || !BP.copyFormat || BP.copyTextReady) return;
  BP.copyTextReady = true;

  const BAR = '[data-sentry-component="SelectedModeBarFC"]';
  const ICON = '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/><path d="M11 12h6M11 15.5h4"/>';
  const stats = { copies: 0, failed: 0, lastReason: '—' };

  async function copySelected() {
    const res = BP.data('selected');
    if (!res.ok || !res.messages || !res.messages.length) {
      stats.failed += 1; stats.lastReason = res.reason || 'empty';
      BP.toast(res.reason === 'no-bar' ? 'اول چند پیام را انتخاب کنید' : 'پیام‌های انتخاب‌شده خوانده نشد');
      return;
    }
    const text = BP.copyFormat.formatMessages(res.messages, { fmt: (ts) => BP.faDateTime(ts), chat: res.chat });
    const ok = await BP.copyText(text);
    if (ok) { stats.copies += 1; BP.toast(`${BP.faDigits(res.messages.length)} پیام به‌صورت متن کپی شد`); }
    else { stats.failed += 1; stats.lastReason = 'clipboard'; BP.toast('کپی نشد؛ یک بار روی صفحه کلیک کنید و دوباره بزنید'); }
  }

  // The button inside Bale's selection bar.
  function inject() {
    const bar = Array.from(document.querySelectorAll(BAR)).find((b) => b.getClientRects().length > 0);
    if (!bar || bar.querySelector('.bp-copy-btn')) return;
    const btn = BP.iconButton(ICON, 'کپی به‌صورت متن، با نام و زمان (Alt+C)', copySelected, 'bp-copy-btn');
    btn.append(BP.el('span', { class: 'bp-copy-label', text: 'کپی با نام و زمان' }));
    const wrap = BP.isolate(BP.el('span', { class: 'bp-ui bp-copy-wrap' }, [btn]));
    bar.append(wrap);
  }
  BP.onDomChange(inject);

  window.addEventListener('keydown', (e) => {
    if (!BP.altKey(e, 'KeyC')) return;
    if (!Array.from(document.querySelectorAll(BAR)).some((b) => b.getClientRects().length > 0)) return;
    e.preventDefault();
    e.stopPropagation();
    copySelected();
  }, true);

  BP.copyTextFeature = { copySelected, stats: () => ({ ...stats }) };
})();
