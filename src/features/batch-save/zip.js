// Pure ZIP writer for «دانلود یکجا (zip)» (batch-save/). Files are stored without compression (method 0): the files of a
// chat (voices, photos, videos, PDFs) are already compressed, so deflate would cost time for almost nothing, and storing
// needs no library. Names are UTF-8 with the language-encoding flag (bit 11), which Windows Explorer (10+), 7-Zip and
// macOS read as Persian. Each entry's time is the message's local time (DOS format, 2-second steps, 1980–2107).
// No ZIP64: the whole archive must stay under 4 GiB and 65535 entries (checked, throws 'too-big' / 'too-many').
//
// build(entries) → Blob. entries: [{name, data: Blob | Uint8Array | string, date?: ms}]. The Blobs are not read into
// memory as a whole: their CRC is computed in slices, and the result is a Blob made of headers and the original Blobs.
// Works in Node 18+ (tests; Blob is global) and in the page (BalePatch.zip).
(function (root) {
  'use strict';

  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  // crc32 over several byte arrays: start with crc = 0, feed each part, the result is the CRC.
  function crc32(bytes, crc) {
    let c = (crc ^ 0xffffffff) >>> 0;
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  const enc = (s) => new TextEncoder().encode(s);
  const SLICE = 4 * 1024 * 1024;
  async function crcOf(data) {
    if (data instanceof Uint8Array) return crc32(data, 0);
    let crc = 0;
    for (let off = 0; off < data.size; off += SLICE) {
      const part = new Uint8Array(await data.slice(off, Math.min(data.size, off + SLICE)).arrayBuffer());
      crc = crc32(part, crc);
    }
    return crc;
  }

  function dosTime(ms) {
    const d = new Date(Number.isFinite(ms) ? ms : Date.now());
    let y = d.getFullYear();
    if (y < 1980) return { time: 0, date: (1 << 5) | 1 };
    if (y > 2107) y = 2107;
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
      date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
  }

  // A name inside the archive: no drive, no leading slash, no "..", no characters Windows refuses.
  function cleanPath(name) {
    const parts = String(name || '').replace(/\\/g, '/').split('/')
      .map((p) => p.replace(/[:*?"<>|\u0000-\u001f]+/g, '_').replace(/[. ]+$/g, '').trim())
      .filter((p) => p && p !== '.' && p !== '..');
    return parts.join('/') || 'file';
  }

  // Two entries with the same name get « (2)», « (3)» before the extension.
  function uniqueNames(names) {
    const seen = new Set();
    return names.map((n) => {
      let out = n; let k = 2;
      while (seen.has(out.toLowerCase())) {
        const m = /^(.*?)(\.[^./]{1,8})?$/.exec(n);
        out = `${m[1]} (${k++})${m[2] || ''}`;
      }
      seen.add(out.toLowerCase());
      return out;
    });
  }

  async function build(entries, onProgress) {
    if (entries.length > 65535) throw new Error('too-many');
    const names = uniqueNames(entries.map((e) => cleanPath(e.name)));
    const parts = []; const central = [];
    let offset = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      let data = e.data;
      if (typeof data === 'string') data = enc(data);
      const size = data instanceof Uint8Array ? data.length : data.size;
      const crc = await crcOf(data);
      const nameBytes = enc(names[i]);
      const { time, date } = dosTime(e.date);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 10, true); // version needed 1.0
      local.setUint16(6, 0x0800, true); // UTF-8 names
      local.setUint16(8, 0, true); // stored
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, size, true);
      local.setUint32(22, size, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);
      parts.push(local.buffer, nameBytes, data);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 0x0314, true); // made by: Unix, 2.0 (so the external attributes below are read)
      cen.setUint16(6, 10, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, time, true);
      cen.setUint16(14, date, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, size, true);
      cen.setUint32(24, size, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint32(38, (0o100644 << 16) >>> 0, true); // a plain file, rw-r--r--
      cen.setUint32(42, offset, true);
      central.push(cen.buffer, nameBytes);
      offset += 30 + nameBytes.length + size;
      if (offset > 0xfffffff0) throw new Error('too-big');
      if (onProgress) onProgress(i + 1, entries.length);
    }
    let cenSize = 0;
    for (const c of central) cenSize += c.byteLength;
    if (offset + cenSize > 0xfffffff0) throw new Error('too-big');
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, cenSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  const api = { build, crc32, cleanPath, uniqueNames, dosTime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.zip = api; }
})(typeof window !== 'undefined' ? window : null);
