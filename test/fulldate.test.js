// node --test test/fulldate.test.js
const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/features/full-date/fulldate.js');

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const strip = (s) => s.replace(/[⁦-⁩]/g, '');

test('shamsi date with weekday', () => {
  assert.strictEqual(F.shamsi(at(2026, 11, 16)), 'دوشنبه ۲۵ آبان ۱۴۰۵');
  assert.strictEqual(F.shamsi(at(2027, 3, 20)), 'شنبه ۲۹ اسفند ۱۴۰۵');
});

test('relative days, months and years', () => {
  const now = at(2026, 11, 16, 9);
  assert.strictEqual(F.relative(at(2026, 11, 16, 1), now), 'امروز');
  assert.strictEqual(F.relative(at(2026, 11, 15, 23), now), 'دیروز');
  assert.strictEqual(F.relative(at(2026, 11, 4), now), '۱۲ روز پیش');
  assert.strictEqual(F.relative(at(2026, 11, 17), now), 'فردا');
  assert.strictEqual(F.relative(at(2026, 11, 20), now), '۴ روز بعد');
  // 20 Shahrivar 1405 → 25 Aban 1405: 2 months 5 days
  assert.strictEqual(F.relative(at(2026, 9, 11), now), '۲ ماه و ۵ روز پیش');
  // 25 Aban 1404 → 25 Aban 1405: exactly a year
  assert.strictEqual(F.relative(at(2025, 11, 16), now), '۱ سال پیش');
  assert.strictEqual(F.relative(at(2025, 9, 11), now), '۱ سال و ۲ ماه پیش');
});

test('gregorian and hijri parts', () => {
  assert.strictEqual(F.gregorian(at(2026, 9, 13)), '13 September 2026');
  const h = F.hijri(at(2026, 11, 16));
  assert.ok(h && h.y === 1448 && h.m === 6, JSON.stringify(h));
  const h1 = F.hijri(at(2026, 11, 16), 1);
  assert.strictEqual((h1.d - h.d + 30) % 30, 1);
});

test('the whole label', () => {
  const s = strip(F.format(at(2026, 11, 4), at(2026, 11, 16)));
  assert.match(s, /^چهارشنبه ۱۳ آبان ۱۴۰۵ \(۱۲ روز پیش\) - 4 November 2026 - .+ ۱۴۴۸$/);
});

test('label day matching', () => {
  assert.strictEqual(F.labelDay('۶ آبان'), 6);
  assert.strictEqual(F.labelDay('۱۲ مهر ۱۴۰۴'), 12);
  assert.strictEqual(F.labelDay('امروز'), null);
  assert.ok(F.isLabel('۶ آبان') && F.isLabel('۱۲ مهر ۱۴۰۴') && F.isLabel('امروز'));
  assert.ok(!F.isLabel('پیام سنجاق‌شده‌ای نیست') && !F.isLabel('۳ پیام'.repeat(2)));
  assert.ok(F.fits(at(2026, 10, 28), '۶ آبان'));
  assert.ok(!F.fits(at(2026, 10, 29), '۶ آبان'));
});
