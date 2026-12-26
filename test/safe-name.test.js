// node --test test/safe-name.test.js
const test = require('node:test');
const assert = require('node:assert');
const { safeName } = require('../src/features/file-drag/safe-name.js');
const N = require('../src/features/batch-save/names.js');

const REFUSED = /[\\/:*?"<>|~\p{Cc}\p{Cf}\p{Noncharacter_Code_Point}]/u; // what Chrome answers "Invalid filename" to

test('the names of a merge are ones Chrome accepts', () => {
  const mp = N.mergePlan([1, 2, 3, 4, 5].map((i) => ({ rid: String(i), date: i * 1000, sender: 'علی', file: { kind: 'voice', name: '' } })), { chat: 'بچه‌ها ~ 👨‍👩‍👧' });
  for (const n of [mp.name, mp.timesName]) assert.ok(!REFUSED.test(safeName(n)), n);
  assert.ok(safeName(mp.timesName).endsWith(' - فهرست زمان ها.txt'));
});

test('ordinary names are kept, awkward ones mended', () => {
  assert.strictEqual(safeName('علی - 1405-09-28 - ادغام 5 صوت.ogg'), 'علی - 1405-09-28 - ادغام 5 صوت.ogg');
  assert.strictEqual(safeName('a/b:c?.txt'), 'a_b_c_.txt');
  assert.strictEqual(safeName(' ..x.txt '), 'x.txt');
  assert.strictEqual(safeName('CON.txt'), '_CON.txt');
  assert.strictEqual(safeName('\u200c\u200f', 0, 'bale-file'), 'bale-file');
  const long = safeName('ا'.repeat(300) + '.pdf', 120);
  assert.strictEqual(long.length, 120);
  assert.ok(long.endsWith('.pdf'));
});
