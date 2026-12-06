// BalePatch — the full date for Bale's date labels in a chat (pure, UMD): «پنج‌شنبه ۶ آبان ۱۴۰۵ (۱۲ روز پیش) - 13 September 2026 - ۶ جمادی‌الثانی ۱۴۴۸».
// Works in Node (tests, with ../../core/jalali.js) and in the page (BP.fullDate, after src/core/jalali.js).
// The lunar (Hijri) date comes from Chrome's Intl 'islamic-umalqura' calendar; Iran's official calendar can differ from it by a day, hence `hijriOffset` (days, from the setting 'ui.hijriOffset').
(function (root, factory) {
  const J = typeof module !== 'undefined' && module.exports ? require('../../core/jalali.js') : root.BalePatch.jalali;
  const api = factory(J);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BalePatch.fullDate = api;
})(typeof self !== 'undefined' ? self : this, function (J) {
  'use strict';
  const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'];
  const HIJRI_MONTHS = ['محرم', 'صفر', 'ربیع‌الاول', 'ربیع‌الثانی', 'جمادی‌الاول', 'جمادی‌الثانی', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذی‌القعده', 'ذی‌الحجه'];
  const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const toLatin = (s) => String(s).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  // Unicode isolates keep each part's own direction inside Bale's right-to-left label.
  const iso = (s, dir) => (dir === 'ltr' ? '⁦' : '⁧') + s + '⁩';

  function jalaliOf(ms) {
    const d = new Date(ms);
    return J.toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  // Whole calendar days from `ms` to `now`, in local time (positive = in the past).
  function dayDiff(ms, now) {
    const a = new Date(ms), b = new Date(now);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  // «امروز», «دیروز», «۱۲ روز پیش», «۲ ماه و ۵ روز پیش», «۱ سال و ۳ ماه پیش»; months and years counted on the Shamsi calendar.
  function relative(ms, now) {
    const days = dayDiff(ms, now);
    if (days === 0) return 'امروز';
    if (days === 1) return 'دیروز';
    if (days === -1) return 'فردا';
    const past = days > 0;
    const tail = past ? ' پیش' : ' بعد';
    const n = Math.abs(days);
    if (n < 30) return fa(n) + ' روز' + tail;
    let a = jalaliOf(past ? ms : now), b = jalaliOf(past ? now : ms);
    let y = b.jy - a.jy, m = b.jm - a.jm, d = b.jd - a.jd;
    if (d < 0) { m -= 1; const pm = b.jm === 1 ? 12 : b.jm - 1; d += J.jalaliMonthLength(b.jm === 1 ? b.jy - 1 : b.jy, pm); }
    if (m < 0) { y -= 1; m += 12; }
    if (y > 0) return fa(y) + ' سال' + (m ? ' و ' + fa(m) + ' ماه' : '') + tail;
    if (m > 0) return fa(m) + ' ماه' + (d ? ' و ' + fa(d) + ' روز' : '') + tail;
    return fa(n) + ' روز' + tail;
  }
  function hijri(ms, offset) {
    const t = new Date(ms + (Number(offset) || 0) * 864e5);
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(t);
      const get = (type) => Number(toLatin((parts.find((p) => p.type === type) || {}).value || 'NaN'));
      const d = get('day'), m = get('month'), y = get('year');
      if (!d || !m || !y) return null;
      return { d, m, y, text: fa(d) + ' ' + HIJRI_MONTHS[m - 1] + ' ' + fa(y) };
    } catch (_) { return null; }
  }
  function gregorian(ms) {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  }
  function shamsi(ms) {
    const j = jalaliOf(ms);
    return WEEKDAYS[new Date(ms).getDay()] + ' ' + fa(j.jd) + ' ' + J.JALALI_MONTHS[j.jm - 1] + ' ' + fa(j.jy);
  }
  // The whole label. Each part isolated so the Latin date keeps its order in a right-to-left line.
  function format(ms, now, opts) {
    const o = opts || {};
    const h = hijri(ms, o.hijriOffset);
    const parts = [iso(shamsi(ms) + ' (' + relative(ms, now) + ')', 'rtl'), iso(gregorian(ms), 'ltr')];
    if (h) parts.push(iso(h.text, 'rtl'));
    return parts.join(' - ');
  }
  // The first number in Bale's own label («۶ آبان», «۶ آبان ۱۴۰۴»), i.e. the Shamsi day; null for «امروز» and the like.
  function labelDay(text) {
    const m = toLatin(text || '').match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  // Is this text one of Bale's day labels («۶ آبان», «۶ آبان ۱۴۰۴», «امروز», «دیروز»)? Other notes drawn with the same
  // look (such as «پیام سنجاق‌شده‌ای نیست») are not.
  function isLabel(text) {
    return /^\s*(امروز|دیروز|[0-9۰-۹]{1,2}\s+[^\s0-9۰-۹]+(\s+[0-9۰-۹]{4})?)\s*$/.test(text || '');
  }
  // Does a message date fit Bale's label? (same Shamsi day number, when the label has one)
  function fits(ms, text) {
    const d = labelDay(text);
    return d === null || jalaliOf(ms).jd === d;
  }
  return { format, relative, hijri, gregorian, shamsi, labelDay, isLabel, fits, dayDiff, HIJRI_MONTHS, WEEKDAYS };
});
