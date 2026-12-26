// node --test test/batch-save.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zip = require('../src/features/batch-save/zip.js');
const ogg = require('../src/features/batch-save/ogg-opus.js');
const N = require('../src/features/batch-save/names.js');
const J = require('../src/core/jalali.js');

test('crc32 matches the known value', () => {
  assert.strictEqual(zip.crc32(new TextEncoder().encode('123456789'), 0), 0xcbf43926);
});

test('zip: a readable archive with UTF-8 names, local times and unique names', async () => {
  const big = new Uint8Array(5 * 1024 * 1024 + 7).map((_, i) => i % 251);
  const date = new Date(2026, 11, 19, 14, 32, 10).getTime();
  const blob = await zip.build([
    { name: '001 - 1405-09-28 14-32 - علی - صوت.ogg', data: new Blob([big]), date },
    { name: 'فهرست.txt', data: '\ufeffسلام', date },
    { name: 'فهرست.txt', data: 'دوم', date },
    { name: '../bad:name?.txt', data: new Uint8Array([1, 2, 3]), date },
  ]);
  const buf = Buffer.from(await blob.arrayBuffer());
  const file = path.join(os.tmpdir(), 'bp-zip-test.zip');
  fs.writeFileSync(file, buf);
  // Read it back with a minimal central-directory parser.
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let off = buf.readUInt32LE(end + 16);
  const names = [];
  for (let i = 0; i < count; i++) {
    assert.strictEqual(buf.readUInt32LE(off), 0x02014b50);
    const flags = buf.readUInt16LE(off + 8);
    assert.ok(flags & 0x800);
    const crc = buf.readUInt32LE(off + 16); const size = buf.readUInt32LE(off + 20);
    const nl = buf.readUInt16LE(off + 28); const lo = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nl).toString('utf8');
    names.push(name);
    const lnl = buf.readUInt16LE(lo + 26);
    const data = buf.slice(lo + 30 + lnl, lo + 30 + lnl + size);
    assert.strictEqual(zip.crc32(data, 0), crc, name);
    if (i === 0) {
      assert.strictEqual(size, big.length);
      const t = buf.readUInt16LE(off + 12); const d = buf.readUInt16LE(off + 14);
      assert.deepStrictEqual([d >> 9, (d >> 5) & 15, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2], [46, 12, 19, 14, 32, 10]);
    }
    off += 46 + nl;
  }
  assert.deepStrictEqual(names, ['001 - 1405-09-28 14-32 - علی - صوت.ogg', 'فهرست.txt', 'فهرست (2).txt', 'bad_name_.txt']);
});

test('ogg: pages carry valid CRCs, BOS/EOS and the final granule', async () => {
  const w = ogg.writer({ channels: 1, preSkip: 312, serial: 7, tags: [['TITLE', 'آزمون'], ['CHAPTER001', '00:00:00.000']] });
  for (let i = 0; i < 300; i++) w.add(new Uint8Array(80 + (i % 300)).fill(i & 255), 960);
  const blob = w.finish(300 * 960 - 500);
  const b = Buffer.from(await blob.arrayBuffer());
  let off = 0; const pages = [];
  while (off < b.length) {
    assert.strictEqual(b.toString('latin1', off, off + 4), 'OggS');
    const n = b[off + 26];
    let len = 0; for (let i = 0; i < n; i++) len += b[off + 27 + i];
    const page = Buffer.from(b.slice(off, off + 27 + n + len));
    const crc = page.readUInt32LE(22); page.writeUInt32LE(0, 22);
    assert.strictEqual(ogg.oggCrc(page), crc);
    pages.push({ flags: b[off + 5], granule: Number(b.readBigInt64LE(off + 6)), seq: b.readUInt32LE(off + 18), data: b.slice(off + 27 + n, off + 27 + n + len) });
    off += 27 + n + len;
  }
  assert.strictEqual(pages[0].flags, 2);
  assert.strictEqual(pages[0].data.toString('latin1', 0, 8), 'OpusHead');
  assert.strictEqual(pages[0].data.readUInt16LE(10), 312);
  assert.strictEqual(pages[1].data.toString('latin1', 0, 8), 'OpusTags');
  assert.ok(pages[1].data.toString('utf8').includes('TITLE=آزمون'));
  const last = pages[pages.length - 1];
  assert.strictEqual(last.flags & 4, 4);
  assert.strictEqual(last.granule, 312 + 300 * 960 - 500);
  pages.forEach((p, i) => assert.strictEqual(p.seq, i));
  for (let i = 3; i < pages.length; i++) assert.ok(pages[i].granule >= pages[i - 1].granule);
  // An OpusHead description gives the encoder's pre-skip.
  assert.strictEqual(ogg.preSkipOf(ogg.head(1, 356, 48000)), 356);
  assert.strictEqual(ogg.preSkipOf(new Uint8Array(4)), null);
});

const T0 = new Date(2026, 11, 19, 14, 32).getTime();
const msgs = [
  { rid: '3', date: T0 + 120000, out: true, sender: '', text: '', kind: 'صوت', file: { name: '', mime: 'audio/ogg', size: 20480, kind: 'voice', duration: 83 } },
  { rid: '1', date: T0, out: false, sender: 'علی', text: 'این را گوش کن', kind: '', file: null },
  { rid: '2', date: T0 + 60000, out: false, sender: 'علی', text: 'گزارش هفته', kind: 'فایل', file: { name: 'گزارش:نهایی.pdf', mime: 'application/pdf', size: 3 * 1024 * 1024, kind: 'document', duration: 0 } },
  { rid: '4', date: T0 + 180000, out: false, sender: 'علی', text: '', kind: 'صوت', file: { name: '', mime: 'audio/ogg', size: 1000, kind: 'voice', duration: 7 } },
];

test('names: order, numbers, dates and the list', () => {
  const p = N.plan(msgs, { chat: 'علی رضایی', toJalali: J.toJalali, failed: new Set(['4']), now: T0 });
  assert.deepStrictEqual(p.files.map((f) => f.path), [
    '001 - 1405-09-28 14-33 - علی - گزارش نهایی.pdf',
    '002 - 1405-09-28 14-34 - من - صوت.ogg',
  ]);
  assert.ok(p.index.includes('این را گوش کن'));
  assert.ok(p.index.includes('003. '));
  assert.ok(p.index.includes('دریافت نشد'));
  assert.ok(p.index.includes('۱:۲۳'));
  assert.ok(p.m3u.startsWith('#EXTM3U'));
  assert.ok(p.m3u.includes('#EXTINF:83,من — '));
  assert.strictEqual(p.zipName, 'علی رضایی - 1405-09-28 - 3 فایل.zip');
});

test('names: merge plan and times', () => {
  const mp = N.mergePlan(msgs, { chat: 'علی', toJalali: J.toJalali });
  assert.deepStrictEqual(mp.items.map((x) => x.rid), ['3', '4']);
  assert.strictEqual(mp.stereo, false);
  assert.strictEqual(mp.name, 'علی - 1405-09-28 - ادغام 2 صوت.ogg');
  const t = N.timesText('علی — ۲ صوت', 1, [{ label: 'من — x', start: 0, dur: 83 }, { label: 'علی — y', start: 84, dur: 3725 }]);
  assert.ok(t.includes('۱. 00:00:00 — من — x (۱:۲۳)'));
  assert.ok(t.includes('۲. 00:01:24 — علی — y (۱:۰۲:۰۵)'));
});
