// Pure logic for «دانلود یکجا (zip)» and «ادغام صوت‌ها» (batch-save/): file names that keep the messages' order, the
// list («فهرست») that goes in the ZIP, a playlist for its audio, and the labels of merged voices. Works in Node (tests)
// and in the page (BalePatch.batchNames).
//
// plan(messages, opts) → {files: [{rid, path, date, kind, label, duration}], index, m3u, zipName}
//   messages: Bale's selection, oldest first: {rid, date, out, sender, text, kind, file: {name, mime, size, kind,
//   duration} | null} (data-main.js 'selected');
//   opts: {chat, toJalali(gy, gm, gd) → {jy, jm, jd}, me, failed: Set<rid> (files that could not be had), now}.
// A file is named «001 - 1405-09-28 14-32 - علی - گزارش.pdf»: a running number padded with zeros so any program sorts
// it right, then the message's Shamsi date and time, the sender and the file's own name (or its kind).
(function (root) {
  'use strict';

  const KIND = { voice: 'صوت', audio: 'موسیقی', photo: 'عکس', video: 'ویدئو', gif: 'گیف', document: 'فایل' };
  const EXT = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
    'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'weba',
    'application/pdf': 'pdf', 'application/zip': 'zip', 'text/plain': 'txt',
  };
  const DEFAULT_EXT = { voice: 'ogg', photo: 'jpg', video: 'mp4', gif: 'mp4' };

  const p2 = (n) => String(n).padStart(2, '0');
  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  // Characters Windows refuses in a name, control characters, and Unicode direction marks (they make names look odd).
  const clean = (s, max) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, max || 60).trim();

  function parts(ms, toJalali) {
    const d = new Date(ms);
    const y = d.getFullYear(); const m = d.getMonth() + 1; const day = d.getDate();
    const j = toJalali ? toJalali(y, m, day) : { jy: y, jm: m, jd: day };
    return { date: `${j.jy}-${p2(j.jm)}-${p2(j.jd)}`, time: `${p2(d.getHours())}-${p2(d.getMinutes())}`, clock: `${p2(d.getHours())}:${p2(d.getMinutes())}`, slash: `${j.jy}/${p2(j.jm)}/${p2(j.jd)}` };
  }
  // 83 → «۱:۲۳», 3725 → «۱:۰۲:۰۵»
  function dur(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
    return fa(h ? `${h}:${p2(m)}:${p2(r)}` : `${m}:${p2(r)}`);
  }
  function size(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024 * 1024) return fa((b / 1024 / 1024 / 1024).toFixed(2)) + ' گیگابایت';
    if (b >= 1024 * 1024) return fa((b / 1024 / 1024).toFixed(1)) + ' مگابایت';
    if (b >= 1024) return fa(Math.round(b / 1024)) + ' کیلوبایت';
    return fa(b) + ' بایت';
  }
  function extOf(file) {
    const m = /\.([a-z0-9]{1,6})$/i.exec(file.name || '');
    if (m) return m[1].toLowerCase();
    const mime = String(file.mime || '').toLowerCase().split(';')[0];
    return EXT[mime] || DEFAULT_EXT[file.kind] || (mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  }
  const baseOf = (file) => clean(String(file.name || '').replace(/\.[a-z0-9]{1,6}$/i, ''), 60) || KIND[file.kind] || 'فایل';
  const whoOf = (m, o) => (m.out ? (o.me || 'من') : (m.sender || o.chat || 'ناشناس'));
  const isAudio = (f) => !!f && (f.kind === 'voice' || f.kind === 'audio');

  function plan(messages, opts) {
    const o = opts || {};
    const failed = o.failed || new Set();
    const list = (messages || []).filter(Boolean).slice().sort((a, b) => a.date - b.date);
    const withFile = list.filter((m) => m.file);
    const width = Math.max(3, String(withFile.length).length);
    const files = [];
    const lines = [];
    const now = parts(o.now || Date.now(), o.toJalali);
    lines.push(`گفت‌وگو: ${o.chat || '—'}`);
    lines.push(`ساخته‌شده با بله‌پچ در ${fa(now.slash)}، ساعت ${fa(now.clock)}`);
    lines.push(`${fa(list.length)} پیام، ${fa(withFile.length)} فایل` + (failed.size ? `؛ ${fa(failed.size)} فایل دریافت نشد` : ''));
    lines.push('شمارهٔ هر ردیف همان شمارهٔ اول نام فایل است. تاریخ‌ها شمسی‌اند.');
    lines.push('');
    let n = 0;
    for (const m of list) {
      const p = parts(m.date, o.toJalali);
      const who = whoOf(m, o);
      const text = String(m.text || '').trim();
      if (!m.file) {
        lines.push(`•    ${fa(p.slash)} ${fa(p.clock)} — ${who} — ${m.kind || 'پیام متنی'}`);
        if (text) for (const t of text.split('\n')) lines.push(`      ${t}`);
        lines.push('');
        continue;
      }
      n += 1;
      const num = String(n).padStart(width, '0');
      const f = m.file;
      const path = `${num} - ${p.date} ${p.time} - ${clean(who, 40) || 'ناشناس'} - ${baseOf(f)}.${extOf(f)}`;
      const bits = [KIND[f.kind] || 'فایل'];
      if (f.duration) bits.push(dur(f.duration));
      if (f.size) bits.push(size(f.size));
      lines.push(`${num}. ${fa(p.slash)} ${fa(p.clock)} — ${who} — ${bits.join('، ')}`);
      if (failed.has(m.rid)) lines.push('      دریافت نشد؛ این فایل در ZIP نیست.');
      else lines.push(`      ${path}`);
      if (text) for (const t of text.split('\n')) lines.push(`      ${t}`);
      lines.push('');
      if (!failed.has(m.rid)) files.push({ rid: m.rid, path, date: m.date, kind: f.kind, label: `${who} — ${fa(p.slash)} ${fa(p.clock)}`, duration: f.duration || 0 });
    }
    const audio = files.filter((x) => x.kind === 'voice' || x.kind === 'audio');
    const m3u = audio.length ? ['#EXTM3U', ...audio.flatMap((x) => [`#EXTINF:${Math.round(x.duration) || -1},${x.label}`, x.path])].join('\r\n') + '\r\n' : '';
    const first = list.length ? parts(list[0].date, o.toJalali).date : now.date;
    const zipName = `${clean(o.chat, 50) || 'بله'} - ${first} - ${withFile.length} فایل.zip`;
    return { files, index: lines.join('\r\n'), m3u, zipName };
  }

  // The voices to merge, oldest first, each with a label for the list of times and the file's chapters.
  function mergePlan(messages, opts) {
    const o = opts || {};
    const list = (messages || []).filter((m) => m && isAudio(m.file)).slice().sort((a, b) => a.date - b.date);
    const items = list.map((m) => { const p = parts(m.date, o.toJalali); return { rid: m.rid, kind: m.file.kind, label: `${whoOf(m, o)} — ${fa(p.slash)} ${fa(p.clock)}` }; });
    const first = list.length ? parts(list[0].date, o.toJalali).date : parts(o.now || Date.now(), o.toJalali).date;
    const base = `${clean(o.chat, 50) || 'بله'} - ${first} - ادغام ${list.length} صوت`;
    const title = `${o.chat || 'بله'} — ${fa(list.length)} صوت`;
    return { items, stereo: list.some((m) => m.file.kind === 'audio'), name: base + '.ogg', timesName: base + ' - فهرست زمان‌ها.txt', title };
  }

  // Seconds → «00:03:12» (Latin digits: players and editors read them).
  const hms = (sec) => { const s = Math.max(0, Math.floor(sec)); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`; };
  // [{label, start, dur}] (seconds) → the list of times, one line per voice.
  function timesText(title, gap, rows) {
    const out = [title, `فاصلهٔ میان صوت‌ها: ${fa(gap)} ثانیه`, ''];
    rows.forEach((r, i) => out.push(`${fa(i + 1)}. ${hms(r.start)} — ${r.label} (${dur(r.dur)})`));
    return out.join('\r\n') + '\r\n';
  }

  const api = { plan, mergePlan, timesText, hms, dur, size, clean, extOf, isAudio, KIND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.batchNames = api; }
})(typeof window !== 'undefined' ? window : null);
