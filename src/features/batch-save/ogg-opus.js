// Pure Ogg Opus muxer for «ادغام صوت‌ها» (batch-save/): the page's WebCodecs AudioEncoder gives raw Opus packets, and
// this wraps them in an .ogg file any player opens (RFC 7845: an OpusHead page, OpusTags pages, then audio pages).
//
// const w = OggOpus.writer({channels, preSkip, inputRate, tags: [['TITLE','…'], ['CHAPTER001','00:00:00.000'], …]});
// w.add(packet /* Uint8Array */, samples /* at 48 kHz */); …; const blob = w.finish(realSamples);
// realSamples (the samples actually wanted, without the encoder's padding at the end) sets the last page's granule,
// which tells players to drop the rest. Chapters use the Vorbis-comment convention (CHAPTERnnn / CHAPTERnnnNAME).
// Works in Node (tests) and in the page (BalePatch.oggOpus).
(function (root) {
  'use strict';

  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = i << 24;
      for (let k = 0; k < 8; k++) r = r & 0x80000000 ? ((r << 1) ^ 0x04c11db7) : r << 1;
      t[i] = r >>> 0;
    }
    return t;
  })();
  function oggCrc(bytes) {
    let c = 0;
    for (let i = 0; i < bytes.length; i++) c = ((c << 8) ^ TABLE[((c >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
    return c >>> 0;
  }

  const enc = (s) => new TextEncoder().encode(s);

  function head(channels, preSkip, inputRate) {
    const b = new Uint8Array(19);
    b.set(enc('OpusHead'), 0);
    const v = new DataView(b.buffer);
    b[8] = 1;
    b[9] = channels;
    v.setUint16(10, preSkip, true);
    v.setUint32(12, inputRate >>> 0, true);
    v.setInt16(16, 0, true);
    b[18] = 0; // mapping family 0: mono or stereo
    return b;
  }
  function tagsPacket(vendor, tags) {
    const items = tags.map(([k, val]) => enc(`${k}=${val}`));
    const vend = enc(vendor);
    let len = 8 + 4 + vend.length + 4;
    for (const it of items) len += 4 + it.length;
    const b = new Uint8Array(len);
    const v = new DataView(b.buffer);
    b.set(enc('OpusTags'), 0);
    let o = 8;
    v.setUint32(o, vend.length, true); o += 4; b.set(vend, o); o += vend.length;
    v.setUint32(o, items.length, true); o += 4;
    for (const it of items) { v.setUint32(o, it.length, true); o += 4; b.set(it, o); o += it.length; }
    return b;
  }

  function writer(opts) {
    const o = opts || {};
    const channels = o.channels === 2 ? 2 : 1;
    const preSkip = Number.isFinite(o.preSkip) ? o.preSkip : 312;
    const serial = Number.isFinite(o.serial) ? o.serial >>> 0 : (Math.random() * 0xffffffff) >>> 0;
    const pages = [];
    let seq = 0;

    // One page from a list of whole packets (segments ≤ 255). `cont` marks a page that continues a packet.
    function page(segs, data, granule, flags) {
      const n = segs.length;
      const b = new Uint8Array(27 + n + data.length);
      const v = new DataView(b.buffer);
      b.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
      b[4] = 0;
      b[5] = flags;
      const g = BigInt(Math.max(-1, granule));
      v.setBigInt64(6, g, true);
      v.setUint32(14, serial, true);
      v.setUint32(18, seq++, true);
      b[26] = n;
      b.set(segs, 27);
      b.set(data, 27 + n);
      v.setUint32(22, oggCrc(b), true);
      pages.push(b);
    }
    // Packets waiting for the current audio page.
    let segs = []; let chunks = []; let bytes = 0; let granule = 0; let pageSamples = 0;
    function lacing(len) { const out = []; let n = len; while (n >= 255) { out.push(255); n -= 255; } out.push(n); return out; }
    function flush(flags, gran) {
      if (!segs.length && !(flags & 4)) return;
      const data = new Uint8Array(bytes);
      let off = 0; for (const c of chunks) { data.set(c, off); off += c.length; }
      page(segs, data, gran, flags);
      segs = []; chunks = []; bytes = 0; pageSamples = 0;
    }
    // A header packet on its own page(s), split at 255 segments when long.
    function headerPacket(p, flags) {
      const lace = lacing(p.length);
      let off = 0; let first = true;
      while (lace.length) {
        const take = lace.splice(0, 255);
        const len = take.reduce((s, x) => s + x, 0);
        page(take, p.subarray(off, off + len), 0, (first ? flags : 1) | (lace.length ? 0 : 0));
        off += len; first = false;
      }
    }
    headerPacket(head(channels, preSkip, o.inputRate || 48000), 2);
    headerPacket(tagsPacket(o.vendor || 'BalePatch', o.tags || []), 0);

    return {
      add(packet, samples) {
        const lace = lacing(packet.length);
        if (segs.length + lace.length > 255) flush(0, preSkip + granule);
        segs.push(...lace); chunks.push(packet); bytes += packet.length;
        granule += samples; pageSamples += samples;
        if (pageSamples >= 48000 || segs.length > 240) flush(0, preSkip + granule);
      },
      finish(realSamples) {
        const end = preSkip + (Number.isFinite(realSamples) ? Math.min(realSamples, granule) : granule);
        if (segs.length) flush(4, end);
        else if (pages.length > 2) {
          // the last audio page was already written: make it the end page (EOS flag, trimmed granule, new CRC)
          const last = pages[pages.length - 1];
          const v = new DataView(last.buffer, last.byteOffset, last.byteLength);
          last[5] |= 4;
          v.setBigInt64(6, BigInt(end), true);
          v.setUint32(22, 0, true);
          v.setUint32(22, oggCrc(last), true);
        }
        return new Blob(pages, { type: 'audio/ogg' });
      },
      samples: () => granule,
    };
  }

  // OpusHead in a WebCodecs decoderConfig.description (when Chrome gives one) holds the encoder's real pre-skip.
  function preSkipOf(desc) {
    try {
      if (!desc) return null;
      const b = desc instanceof Uint8Array ? desc : new Uint8Array(desc.buffer ? desc.buffer : desc, desc.byteOffset || 0, desc.byteLength);
      if (b.length >= 19 && String.fromCharCode(...b.subarray(0, 8)) === 'OpusHead') return b[10] | (b[11] << 8);
    } catch (_) { /* not OpusHead */ }
    return null;
  }

  const api = { writer, oggCrc, preSkipOf, head, tagsPacket };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.oggOpus = api; }
})(typeof window !== 'undefined' ? window : null);
