const test = require('node:test');
const assert = require('node:assert');
const { formatMessages } = require('../src/features/copy-text/format.js');

const fmt = (ts) => `t${ts / 60000}`;
const M = 60000;

test('groups a run from one sender and starts a block when the sender changes', () => {
  const out = formatMessages([
    { date: 1 * M, out: false, sender: 'علی', text: 'سلام' },
    { date: 2 * M, out: false, sender: 'علی', text: 'خوبی؟' },
    { date: 3 * M, out: true, sender: '', text: 'ممنون' },
  ], { fmt });
  assert.strictEqual(out, 'علی — t1\nسلام\nخوبی؟\n\nمن — t3\nممنون');
});

test('a gap of more than ten minutes starts a new block for the same sender', () => {
  const out = formatMessages([
    { date: 1 * M, out: true, text: 'a' },
    { date: 12 * M, out: true, text: 'b' },
  ], { fmt });
  assert.strictEqual(out, 'من — t1\na\n\nمن — t12\nb');
});

test('media shows its kind, with the caption if any, and an empty message is marked', () => {
  const out = formatMessages([
    { date: 1 * M, out: false, sender: 'سارا', text: '', kind: 'عکس' },
    { date: 2 * M, out: false, sender: 'سارا', text: 'قرارداد', kind: 'فایل' },
    { date: 3 * M, out: false, sender: 'سارا', text: '' },
  ], { fmt });
  assert.strictEqual(out, 'سارا — t1\n[عکس]\n[فایل] قرارداد\n[پیام بدون متن]');
});

test('the chat name stands in for a missing sender name, and heads the text only when asked', () => {
  assert.strictEqual(formatMessages([{ date: M, out: false, sender: '', text: 'x' }], { fmt, chat: 'کانال خبر' }), 'کانال خبر — t1\nx');
  assert.ok(formatMessages([{ date: M, out: true, text: 'x' }], { fmt, chat: 'کانال خبر', heading: true }).startsWith('گفت‌وگو با کانال خبر\n\n'));
});
