const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/features/reminders/when.js');

const at = (h, m) => new Date(2026, 10, 15, h, m, 0, 0).getTime();
const ids = (now) => R.presets(now).map((p) => p.id);

test('in the afternoon: minutes, hours, tonight and tomorrow morning', () => {
  assert.deepStrictEqual(ids(at(14, 0)), ['m20', 'h1', 'h3', 'tonight', 'tomorrow']);
  const p = R.presets(at(14, 0));
  assert.strictEqual(p.find((x) => x.id === 'tonight').at, at(21, 0));
  assert.strictEqual(p.find((x) => x.id === 'tomorrow').at, new Date(2026, 10, 16, 9, 0).getTime());
  assert.strictEqual(p[0].at, at(14, 20));
});

test('late evening drops «tonight»; early morning offers this morning too', () => {
  assert.deepStrictEqual(ids(at(20, 40)), ['m20', 'h1', 'h3', 'tomorrow']);
  assert.deepStrictEqual(ids(at(6, 0)), ['m20', 'h1', 'h3', 'tonight', 'morning', 'tomorrow']);
  assert.ok(!ids(at(8, 45)).includes('morning'));
});

test('datetime-local values round-trip in local time', () => {
  const ms = new Date(2026, 0, 2, 3, 4).getTime();
  assert.strictEqual(R.toLocal(ms), '2026-01-02T03:04');
  assert.strictEqual(R.parseLocal('2026-01-02T03:04'), ms);
  assert.ok(Number.isNaN(R.parseLocal('')));
});

test('a reminder keeps the chat and message, and its notification shows the note and the text', () => {
  const r = R.makeReminder({ key: '42', chatName: 'علی', date: 1700, text: 'جلسه ساعت ۵', note: 'جواب بدهم', at: 99 }, 1);
  assert.strictEqual(r.key, '42');
  assert.strictEqual(r.fired, false);
  assert.deepStrictEqual(R.notificationText(r), { title: 'یادآوری بله — علی', message: 'جواب بدهم\n«جلسه ساعت ۵»' });
  assert.strictEqual(R.notificationText({ ...r, note: '' }).message, 'جلسه ساعت ۵');
});
