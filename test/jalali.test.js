// node --test test/jalali.test.js
const test = require('node:test');
const assert = require('node:assert');
const J = require('../src/core/jalali.js');

test('known dates', () => {
  assert.deepStrictEqual(J.toJalali(2026, 11, 16), { jy: 1405, jm: 8, jd: 25 });
  assert.deepStrictEqual(J.toJalali(2025, 3, 21), { jy: 1404, jm: 1, jd: 1 });
  assert.deepStrictEqual(J.toGregorian(1403, 12, 30), { gy: 2025, gm: 3, gd: 20 });
  assert.strictEqual(J.isLeapJalali(1403), true);
  assert.strictEqual(J.isLeapJalali(1404), false);
  assert.strictEqual(J.jalaliMonthLength(1404, 12), 29);
  assert.strictEqual(J.jalaliMonthLength(1405, 7), 30);
  assert.strictEqual(J.gregorianMonthLength(2028, 2), 29);
});

test('agrees with Intl persian calendar for 20 years, both ways', () => {
  const fmt = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const start = Date.UTC(2015, 0, 1);
  for (let i = 0; i < 365 * 20; i += 1) {
    const d = new Date(start + i * 864e5);
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    const want = { jy: parseInt(p.year, 10), jm: +p.month, jd: +p.day };
    const got = J.toJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    assert.deepStrictEqual(got, want, d.toISOString());
    assert.deepStrictEqual(J.toGregorian(got.jy, got.jm, got.jd), { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() });
  }
});
