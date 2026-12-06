// node test/update.test.js — the version logic behind the "new version" notice.
const assert = require('assert');
const U = require('../src/features/update/update-core.js');

assert.deepStrictEqual(U.parse('v0.4.10'), [0, 4, 10]);
assert.deepStrictEqual(U.parse('0.3.0'), [0, 3, 0]);
assert.strictEqual(U.parse('v1.0-beta'), null);
assert.strictEqual(U.parse(''), null);

assert.strictEqual(U.compare('0.4.10', '0.4.9'), 1, 'numeric, not text, comparison');
assert.strictEqual(U.compare('v0.4.9', '0.4.10'), -1);
assert.strictEqual(U.compare('0.5', '0.5.0'), 0);
assert.strictEqual(U.compare('1.0.0', '0.99.99'), 1);
assert.strictEqual(U.compare('junk', '0.1.0'), 0, 'unreadable never counts as newer');

const now = 1_000_000_000_000;
assert.strictEqual(U.shouldShow({ latest: '0.3.1' }, '0.3.0', now), true);
assert.strictEqual(U.shouldShow({ latest: '0.3.0' }, '0.3.0', now), false, 'same version');
assert.strictEqual(U.shouldShow({ latest: '0.2.9' }, '0.3.0', now), false, 'older release');
assert.strictEqual(U.shouldShow({}, '0.3.0', now), false, 'never checked');
assert.strictEqual(U.shouldShow({ latest: '0.3.1', snoozeUntil: now + 1 }, '0.3.0', now), false, 'snoozed');
assert.strictEqual(U.shouldShow({ latest: '0.3.1', snoozeUntil: now - 1 }, '0.3.0', now), true, 'snooze over');
assert.strictEqual(U.shouldShow({ latest: '0.3.1', skipped: '0.3.1' }, '0.3.0', now), false, 'this version skipped');
assert.strictEqual(U.shouldShow({ latest: '0.3.2', skipped: '0.3.1' }, '0.3.0', now), true, 'a newer one than the skipped');

assert.strictEqual(U.due(undefined, now), true);
assert.strictEqual(U.due({ checkedAt: now - U.DAY + 1 }, now), false);
assert.strictEqual(U.due({ checkedAt: now - U.DAY }, now), true);
assert.strictEqual(U.due({ checkedAt: now + 60000 }, now), true, 'clock moved back');

(async () => {
  const ok = (body, status = 200) => async () => ({ ok: status === 200, status, json: async () => body });
  assert.strictEqual(await U.fetchLatest('a/b', ok({ tag_name: 'v0.3.1' })), '0.3.1');
  assert.strictEqual(await U.fetchLatest('a/b', ok({}, 404)), null);
  assert.strictEqual(await U.fetchLatest('a/b', ok({ tag_name: 'nightly' })), null);
  assert.strictEqual(await U.fetchLatest('a/b', async () => { throw new Error('offline'); }), null);
  let asked = null;
  await U.fetchLatest('mdsanaei/BalePatch', async (url, opt) => { asked = { url, opt }; return { ok: false }; });
  assert.strictEqual(asked.url, 'https://api.github.com/repos/mdsanaei/BalePatch/releases/latest');
  assert.strictEqual(asked.opt.credentials, 'omit');
  console.log('update.test.js: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
