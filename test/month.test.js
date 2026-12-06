const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/features/date-jump/month.js');

test('jalali month: Azar 1405 has 30 days and starts on its 1st', () => {
  const g = M.month('jalali', new Date(2026, 11, 1, 12).getTime(), 0);
  assert.strictEqual(g.y, 1405); assert.strictEqual(g.m, 9); assert.strictEqual(g.title, 'آذر');
  assert.strictEqual(g.days.length, 30); assert.strictEqual(g.days[0].d, 1);
  assert.strictEqual(g.days[0].key, '2026-11-22');
  assert.strictEqual(g.pad, 1); // 1 Azar 1405 = Sunday 22 Nov 2026
});
test('every calendar walks 40 months both ways without gaps', () => {
  for (const cal of M.CALS) {
    let s = M.monthStart(cal, Date.now(), 0);
    let prevLast = null;
    for (let i = 0; i < 40; i++) {
      const g = M.month(cal, s, 0);
      assert.ok(g.days.length >= 28 && g.days.length <= 31, cal + ' len ' + g.days.length);
      g.days.forEach((d, j) => assert.strictEqual(d.d, j + 1));
      if (prevLast) assert.strictEqual(M.addDays(prevLast, 1), g.days[0].ms, cal + ' contiguous');
      prevLast = g.days[g.days.length - 1].ms;
      s = M.shift(cal, s, 1, 0);
    }
    const back = M.shift(cal, M.shift(cal, Date.now(), 25, 0), -25, 0);
    assert.strictEqual(back, M.monthStart(cal, Date.now(), 0), cal + ' back');
  }
});
test('weekCol: Saturday is 0', () => {
  assert.strictEqual(M.weekCol(new Date(2026, 10, 28, 12).getTime()), 0); // Sat 28 Nov 2026
  assert.strictEqual(M.weekCol(new Date(2026, 10, 27, 12).getTime()), 6); // Fri
});
test('dayKey round trip', () => {
  const t = new Date(2025, 0, 5, 12).getTime();
  assert.strictEqual(M.keyToMs(M.dayKey(t)), t);
});
