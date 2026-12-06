// Pure month grids for the date calendar (date-jump.js), in three calendars: 'jalali' (BP.jalali), 'gregorian' and
// 'hijri' (Chrome's Intl 'islamic-umalqura', shifted by `hijriOffset` days as the full date label is, through
// BP.fullDate.hijri). Every day is a local-noon timestamp (no DST edge can move it to another day); a month is found by
// walking days and reading the calendar's own month number, so the three calendars share one code path. Weeks start
// on Saturday (as Iranian calendars do) in all three. Testable in Node: test/month.test.js.
(function (root, factory) {
  const node = typeof module !== 'undefined' && module.exports;
  const J = node ? require('../../core/jalali.js') : root.BalePatch.jalali;
  const F = node ? require('../full-date/fulldate.js') : root.BalePatch.fullDate;
  const api = factory(J, F);
  if (node) module.exports = api;
  else root.BalePatch.monthGrid = api;
})(typeof self !== 'undefined' ? self : this, function (J, F) {
  const CALS = ['jalali', 'gregorian', 'hijri'];
  const noon = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime(); };
  const addDays = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() + n); return noon(d.getTime()); };
  const pad = (n) => String(n).padStart(2, '0');
  // The same key chat-main.js sends: the local Gregorian day.
  const dayKey = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const keyToMs = (k) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(k || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12).getTime() : 0; };

  function parts(cal, ms, off) {
    const d = new Date(ms);
    if (cal === 'gregorian') return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
    if (cal === 'hijri') { const h = F && F.hijri(ms, off); return h ? { y: h.y, m: h.m, d: h.d } : null; }
    const j = J.toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return { y: j.jy, m: j.jm, d: j.jd };
  }
  const hijriWorks = () => !!(F && F.hijri(Date.now(), 0));
  // Gregorian months in English (owner, 2026-12-03: «تاریخ میلادی هم همه چیز به لاتین باشه»), full and short.
  const GREGORIAN_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const GREGORIAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function monthName(cal, m, short) {
    if (cal === 'gregorian') return (short ? GREGORIAN_SHORT : GREGORIAN_EN)[m - 1];
    if (cal === 'hijri') return F.HIJRI_MONTHS[m - 1];
    return J.JALALI_MONTHS[m - 1];
  }
  function monthStart(cal, ms, off) {
    const t = noon(ms);
    const p = parts(cal, t, off);
    return p ? addDays(t, -(p.d - 1)) : t;
  }
  // start + 32 days always lands in the next month (months are 28–31 days long).
  function shift(cal, start, n, off) {
    let s = monthStart(cal, start, off);
    for (let i = 0; i < Math.abs(n); i++) s = n > 0 ? monthStart(cal, addDays(s, 32), off) : monthStart(cal, addDays(s, -1), off);
    return s;
  }
  // Saturday = 0 … Friday = 6.
  const weekCol = (ms) => (new Date(ms).getDay() + 1) % 7;
  // The month holding `ms`: {cal, y, m, title, start, pad (empty cells before day 1), days: [{ms, key, d, other}]}.
  // `other` is the day number in a second calendar, shown small (Shamsi → Gregorian, the others → Shamsi).
  function month(cal, ms, off) {
    const start = monthStart(cal, ms, off);
    const p0 = parts(cal, start, off);
    const second = cal === 'jalali' ? 'gregorian' : 'jalali';
    const days = [];
    for (let i = 0; i < 31; i++) {
      const t = addDays(start, i);
      const p = parts(cal, t, off);
      if (!p || p.m !== p0.m) break;
      const o = parts(second, t, off);
      days.push({ ms: t, key: dayKey(t), d: p.d, other: o.d, otherFirst: o.d === 1 });
    }
    return { cal, y: p0.y, m: p0.m, title: monthName(cal, p0.m), start, pad: weekCol(start), days };
  }
  return { CALS, GREGORIAN_EN, GREGORIAN_SHORT, noon, addDays, dayKey, keyToMs, parts, month, shift, monthStart, monthName, weekCol, hijriWorks };
});
