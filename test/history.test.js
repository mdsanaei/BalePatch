// Run with: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/features/recent-chats/history.js');

test('parseChatUrl reads uid and threadId on Bale\'s chat routes', () => {
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai/chat?uid=123'), { uid: '123' });
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai/chat?uid=-55&threadId=9'), { uid: '-55', threadId: '9' });
  assert.equal(H.parseChatUrl('https://web.bale.ai/chat'), null);
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai/archive?uid=4294968299'), { uid: '4294968299' });
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai/flow?uid=7'), { uid: '7' });
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai/contacts?uid=1'), { uid: '1' });
  assert.equal(H.parseChatUrl('https://web.bale.ai/archive'), null);
  assert.equal(H.parseChatUrl('https://web.bale.ai/profile?uid=1'), null);
  assert.equal(H.parseChatUrl('https://web.bale.ai/chat?uid=abc'), null);
  assert.equal(H.parseChatUrl('not a url'), null);
});

test('chatPath and keys round-trip', () => {
  const ref = { uid: '42', threadId: '7' };
  assert.equal(H.chatPath(ref), '/chat?uid=42&threadId=7');
  assert.deepEqual(H.parseChatUrl('https://web.bale.ai' + H.chatPath(ref)), ref);
  assert.deepEqual(H.keyToRef(H.keyOf(ref)), ref);
  assert.deepEqual(H.keyToRef(H.keyOf({ uid: '5' })), { uid: '5' });
});

test('recordVisit moves a revisited chat to the top without duplicating it', () => {
  let items = [];
  items = H.recordVisit(items, { uid: '1' }, { name: 'A' }, 100);
  items = H.recordVisit(items, { uid: '2' }, { name: 'B' }, 200);
  items = H.recordVisit(items, { uid: '1' }, null, 300);
  assert.deepEqual(items.map((i) => i.key), ['1', '2']);
  assert.equal(items[0].name, 'A', 'keeps the earlier name when none is read');
  assert.equal(items[0].visits, 2);
  assert.equal(items[0].lastVisit, 300);
});

test('recordVisit caps the list', () => {
  let items = [];
  for (let i = 0; i < H.MAX_ITEMS + 10; i++) items = H.recordVisit(items, { uid: String(i) }, null, i);
  assert.equal(items.length, H.MAX_ITEMS);
  assert.equal(items[0].key, String(H.MAX_ITEMS + 9));
});

test('updateInfo returns the same array when nothing changes', () => {
  const items = H.recordVisit([], { uid: '1' }, { name: 'A' }, 1);
  assert.equal(H.updateInfo(items, '1', { name: 'A' }), items);
  assert.equal(H.updateInfo(items, 'missing', { name: 'Z' }), items);
  const next = H.updateInfo(items, '1', { name: 'B', avatar: 'data:x' });
  assert.notEqual(next, items);
  assert.equal(next[0].name, 'B');
  assert.equal(next[0].avatar, 'data:x');
  assert.equal(items[0].name, 'A', 'does not mutate');
});

test('removeItem drops one chat', () => {
  let items = H.recordVisit([], { uid: '1' }, null, 1);
  items = H.recordVisit(items, { uid: '2' }, null, 2);
  assert.deepEqual(H.removeItem(items, '1').map((i) => i.key), ['2']);
});

test('back/forward behaves like a browser', () => {
  let nav = H.emptyNav();
  for (const k of ['a', 'b', 'c']) nav = H.navVisit(nav, k);
  assert.deepEqual(nav, { stack: ['a', 'b', 'c'], pos: 2 });
  assert.equal(H.navMove(nav, 1), null, 'nothing ahead');
  nav = H.navMove(nav, -1);
  assert.equal(nav.stack[nav.pos], 'b');
  nav = H.navMove(nav, -1);
  assert.equal(nav.stack[nav.pos], 'a');
  assert.equal(H.navMove(nav, -1), null, 'nothing behind');
  nav = H.navMove(nav, 1);
  assert.equal(nav.stack[nav.pos], 'b');
  nav = H.navVisit(nav, 'd');
  assert.deepEqual(nav, { stack: ['a', 'b', 'd'], pos: 2 }, 'a new visit cuts the forward branch');
  assert.equal(H.navVisit(nav, 'd'), nav, 'revisiting the current chat changes nothing');
});

test('nav stack is capped and stays valid', () => {
  let nav = H.emptyNav();
  for (let i = 0; i < H.MAX_STACK + 5; i++) nav = H.navVisit(nav, String(i));
  assert.equal(nav.stack.length, H.MAX_STACK);
  assert.equal(nav.pos, H.MAX_STACK - 1);
  assert.ok(H.isValidNav(nav));
  assert.ok(!H.isValidNav({ stack: [], pos: 3 }));
  assert.ok(!H.isValidNav(null));
});

test('filterItems matches Persian names regardless of Arabic ye/kaf and ZWNJ', () => {
  const items = [{ key: '1', name: 'علی کریمی' }, { key: '2', name: 'گروه خانوادگی' }, { key: '3', name: 'Team Alpha' }];
  assert.deepEqual(H.filterItems(items, 'علي').map((i) => i.key), ['1']);
  assert.deepEqual(H.filterItems(items, 'كريمی').map((i) => i.key), ['1']);
  assert.deepEqual(H.filterItems(items, 'خانوادگی').map((i) => i.key), ['2']);
  assert.deepEqual(H.filterItems(items, 'alpha').map((i) => i.key), ['3']);
  assert.equal(H.filterItems(items, '  ').length, 3);
});
