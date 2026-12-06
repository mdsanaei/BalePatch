// BP.datePicker: a date-and-time picker in the Persian (Shamsi) calendar, with a switch to the Gregorian one.
// Replaces <input type="datetime-local">, which shows only the Gregorian calendar. The calendar chosen is remembered
// in chrome.storage.local under 'ui.calendar' ('jalali', the default, or 'gregorian') and used by every picker.
//   const p = BP.datePicker({ value: ms, onChange: (ms) => … });  p.el is the element, p.value() the time in ms.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.jalali || BP.datePicker) return;
  const J = BP.jalali;
  const KEY = 'ui.calendar';
  let calendar = 'jalali';
  BP.storage.get(KEY, 'jalali').then((v) => { calendar = v === 'gregorian' ? 'gregorian' : 'jalali'; }, () => {});
  BP.storage.onChange(KEY, (v) => { calendar = v === 'gregorian' ? 'gregorian' : 'jalali'; });

  const fa = BP.faDigits;
  const p2 = (n) => String(n).padStart(2, '0');
  // A local time (ms) → {y, m, d} in the given calendar, and back.
  function parts(ms, cal) {
    const t = new Date(ms);
    const g = { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
    if (cal === 'gregorian') return g;
    const j = J.toJalali(g.y, g.m, g.d);
    return { y: j.jy, m: j.jm, d: j.jd };
  }
  function toMs(y, m, d, hh, mm, cal) {
    let g = { gy: y, gm: m, gd: d };
    if (cal !== 'gregorian') g = J.toGregorian(y, m, d);
    return new Date(g.gy, g.gm - 1, g.gd, hh, mm, 0, 0).getTime();
  }
  const monthLength = (y, m, cal) => (cal === 'gregorian' ? J.gregorianMonthLength(y, m) : J.jalaliMonthLength(y, m));

  BP.datePicker = function (opts) {
    let value = Number.isFinite(opts && opts.value) ? opts.value : Date.now() + 3600e3;
    let cal = calendar;
    const daySel = BP.el('select', { class: 'bp-dp-sel bp-dp-day', 'aria-label': 'روز' });
    const monSel = BP.el('select', { class: 'bp-dp-sel bp-dp-mon', 'aria-label': 'ماه' });
    const yearSel = BP.el('select', { class: 'bp-dp-sel bp-dp-year', 'aria-label': 'سال' });
    const time = BP.el('input', { class: 'bp-dp-time', type: 'time', dir: 'ltr', 'aria-label': 'ساعت' });
    const calBtn = (id, label) => BP.el('button', { type: 'button', class: 'bp-dp-cal', 'data-cal': id, text: label, onclick: () => setCal(id, true) });
    const switcher = BP.el('span', { class: 'bp-dp-switch', role: 'group', 'aria-label': 'تقویم' }, [calBtn('jalali', 'شمسی'), calBtn('gregorian', 'میلادی')]);
    const el = BP.el('div', { class: 'bp-dp', dir: 'rtl' }, [daySel, monSel, yearSel, time, switcher]);

    function fill() {
      const pt = parts(value, cal);
      const nowY = parts(Date.now(), cal).y;
      const names = cal === 'gregorian' ? J.GREGORIAN_MONTHS : J.JALALI_MONTHS;
      const years = [];
      for (let y = Math.min(nowY, pt.y); y <= Math.max(nowY + 3, pt.y); y += 1) years.push(y);
      yearSel.replaceChildren(...years.map((y) => BP.el('option', { value: String(y), text: fa(y) })));
      monSel.replaceChildren(...names.map((n, i) => BP.el('option', { value: String(i + 1), text: n })));
      const len = monthLength(pt.y, pt.m, cal);
      daySel.replaceChildren(...Array.from({ length: len }, (_, i) => BP.el('option', { value: String(i + 1), text: fa(i + 1) })));
      yearSel.value = String(pt.y);
      monSel.value = String(pt.m);
      daySel.value = String(pt.d);
      const t = new Date(value);
      time.value = `${p2(t.getHours())}:${p2(t.getMinutes())}`;
      switcher.querySelectorAll('.bp-dp-cal').forEach((b) => b.classList.toggle('bp-on', b.dataset.cal === cal));
    }
    function read() {
      const y = +yearSel.value, m = +monSel.value;
      const d = Math.min(+daySel.value, monthLength(y, m, cal));
      const [hh, mm] = (time.value || '09:00').split(':').map(Number);
      value = toMs(y, m, d, hh || 0, mm || 0, cal);
      fill();
      if (opts && opts.onChange) opts.onChange(value);
    }
    // Redraw first: the switch must work even when saving the choice fails (an extension reloaded under an open tab).
    function setCal(id, remember) {
      cal = id;
      fill();
      if (remember) { calendar = id; BP.storage.set(KEY, id).catch(() => {}); }
    }
    [daySel, monSel, yearSel, time].forEach((n) => n.addEventListener('change', read));
    fill();
    // The stored choice may arrive after the first draw (storage is asynchronous).
    BP.storage.get(KEY, 'jalali').then((v) => { const c = v === 'gregorian' ? 'gregorian' : 'jalali'; if (c !== cal) setCal(c, false); }, () => {});
    return { el, value: () => value, set: (ms) => { value = ms; fill(); } };
  };
  BP.datePicker.parts = parts;
  BP.datePicker.toMs = toMs;
})();
