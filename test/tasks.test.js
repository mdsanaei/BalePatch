const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/features/tasks/list.js');

const T = (o) => ({ id: o.id, key: o.key || '1', chatName: o.chatName || 'علی', sender: '', quote: o.quote || '', title: o.title || o.id, due: o.due || null, important: !!o.important, done: !!o.done, at: o.at || 0, doneAt: o.doneAt || null });

test('makeTask keeps the message link and trims the title', () => {
  const t = L.makeTask({ key: 1001, chatName: 'علی', date: '1700', title: '  جواب بدهم  ', quote: 'سلام' }, 5);
  assert.strictEqual(t.key, '1001');
  assert.strictEqual(t.date, 1700);
  assert.strictEqual(t.title, 'جواب بدهم');
  assert.strictEqual(t.done, false);
  assert.strictEqual(t.at, 5);
  assert.strictEqual(L.makeTask({ title: 'بی‌پیام' }).date, null);
});

test('open tasks: important, then by due (overdue first), then newest; done by time done', () => {
  const list = [
    T({ id: 'a', at: 1 }), T({ id: 'b', at: 9 }), T({ id: 'c', due: 500, at: 2 }), T({ id: 'd', due: 100, at: 3 }),
    T({ id: 'e', important: true, at: 0 }), T({ id: 'f', done: true, doneAt: 10 }), T({ id: 'g', done: true, doneAt: 20 }),
  ];
  const { open, done } = L.sortTasks(list);
  assert.deepStrictEqual(open.map((t) => t.id), ['e', 'd', 'c', 'b', 'a']);
  assert.deepStrictEqual(done.map((t) => t.id), ['g', 'f']);
});

test('filter by chat and by words in title, quote, chat or sender', () => {
  const list = [T({ id: 'a', key: '1', title: 'فاکتور' }), T({ id: 'b', key: '2', quote: 'فاکتور دوم' }), T({ id: 'c', key: '2', title: 'جلسه' })];
  assert.deepStrictEqual(L.filterTasks(list, { key: '2' }).map((t) => t.id), ['b', 'c']);
  assert.deepStrictEqual(L.filterTasks(list, { q: 'فاکتور' }).map((t) => t.id), ['a', 'b']);
  assert.deepStrictEqual(L.filterTasks(list, { key: '2', q: 'فاکتور' }).map((t) => t.id), ['b']);
});

test('chatsOf counts open tasks per chat', () => {
  const list = [T({ id: 'a', key: '1' }), T({ id: 'b', key: '2' }), T({ id: 'c', key: '2' }), T({ id: 'd', key: '1', done: true })];
  assert.deepStrictEqual(L.chatsOf(list).map((c) => [c.key, c.open, c.all]), [['2', 2, 2], ['1', 1, 2]]);
});

test('exportText lists open then done, with Persian counts', () => {
  const s = L.exportText([T({ id: 'a', title: 'خرید', due: 1 }), T({ id: 'b', title: 'تمام', done: true, doneAt: 1 })], () => 'فردا');
  assert.match(s, /^کارهای باز \(۱\):/);
  assert.match(s, /◻️ خرید\nعلی · مهلت: فردا/);
  assert.match(s, /انجام‌شده \(۱\):\n\n✅ تمام/);
  assert.strictEqual(L.isOverdue({ done: false, due: 5 }, 10), true);
  assert.strictEqual(L.isOverdue({ done: true, due: 5 }, 10), false);
});
