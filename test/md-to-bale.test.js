const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/features/compose/md-to-bale.js');

test('bold, italic, links and code become Bale markup', () => {
  assert.strictEqual(M.convert('این **مهم** است و *کج* و [سایت](https://a.ir) و `کد`'), 'این *مهم* است و _کج_ و [سایت](https://a.ir) و `کد`');
});

test('a marker glued to punctuation takes the punctuation inside', () => {
  assert.strictEqual(M.convert('**قانون**، سپس'), '*قانون،* سپس');
});

test('headings become bold lines, ## gets a diamond and a separator between sections', () => {
  const out = M.convert('# عنوان\n\nمتن\n\n## بخش اول\n\nالف\n\n## بخش دوم\n\nب');
  assert.strictEqual(out, '*عنوان*\n\nمتن\n\n─────────────\n\n🔹 *بخش اول*\n\nالف\n\n─────────────\n\n🔹 *بخش دوم*\n\nب');
});

test('lists: bullets, Persian ordinals, nesting and Bale checklists', () => {
  const out = M.convert('- یک\n  - زیر\n1. اول\n2. دوم\n- [ ] کار\n- [x] انجام‌شده');
  assert.strictEqual(out, '◽ یک\n    • زیر\n۱) اول\n۲) دوم\n- [ ] کار\n☑️ انجام‌شده');
});

test('English text keeps Latin digits in ordered lists', () => {
  assert.strictEqual(M.convert('1. one\n2. two'), '1) one\n2) two');
});

test('a table becomes one labelled block per row', () => {
  const out = M.convert('| # | نام | قیمت |\n| --- | --- | --- |\n| 1 | الف | ۱۰ |\n| 2 | ب | — |');
  assert.strictEqual(out, '◽ *۱) الف*\nقیمت: ۱۰\n\n◽ *۲) ب*');
});

test('stray asterisks cannot open a bold, code blocks pass through', () => {
  assert.strictEqual(M.convert('۲ * ۳ = ۶'), '۲ ∗ ۳ = ۶');
  assert.strictEqual(M.convert('```\na **b**\n```'), '```\na **b**\n```');
});

test('rules, quotes and hard-wrapped paragraphs', () => {
  assert.strictEqual(M.convert('سطر یک\nسطر دو\n\n---\n\n> نقل'), 'سطر یک سطر دو\n\n─────────────\n\nنقل');
});

test('looksLikeMarkdown: documents yes, ordinary messages no', () => {
  assert.ok(M.looksLikeMarkdown('## عنوان\n\n- یک\n- دو'));
  assert.ok(M.looksLikeMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |'));
  assert.ok(!M.looksLikeMarkdown('سلام، فردا ساعت ۵ می‌بینمت'));
  assert.ok(!M.looksLikeMarkdown('- فقط یک خط با خط تیره'));
});
