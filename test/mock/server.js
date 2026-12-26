// Local stand-in for web.bale.ai, used only to test BalePatch without touching a real account.
// node test/mock/server.js  → http://localhost:5179/chat
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.PORT) || 5179;
const { spawn } = require('child_process');
// BP_MOCK_NATIVE=1: POST /mock/native/<host> runs that helper the way Chrome would (4-byte length + JSON on stdin).
const NATIVE = { 'balepatch.voice': path.join(ROOT, 'tools', 'voice-helper', 'balepatch-voice.cmd') };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ogg': 'audio/ogg' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // A file address as Bale's getFileUrl gives one (here: a few bytes for any id).
  if (url.pathname.startsWith('/mock/file/')) { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end('BalePatch mock file ' + url.pathname.slice(11) + '\n'); }
  // A video streamed slowly, as a file not yet in the browser comes in: a 60 s quiet WAV tone (8 kHz, 8 bit, ~480 KB)
  // sent at `kbps` KB/s (default 40, i.e. about 12 s for the whole file), no ranges.
  if (url.pathname === '/mock/slow-video') {
    const rate = 8000, n = rate * 60, buf = Buffer.alloc(44 + n);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate, 28); buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34); buf.write('data', 36); buf.writeUInt32LE(n, 40);
    for (let i = 0; i < n; i++) buf[44 + i] = 128 + Math.round(4 * Math.sin(i / 7));
    const slice = Math.max(1, Math.round((Number(url.searchParams.get('kbps')) || 40) * 1024 / 10));
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': buf.length, 'Accept-Ranges': 'none', 'Cache-Control': 'no-store' });
    let at = 0;
    const t = setInterval(() => { if (at >= buf.length) { clearInterval(t); res.end(); return; } res.write(buf.subarray(at, at + slice)); at += slice; }, 100);
    req.on('close', () => clearInterval(t));
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/mock/native/')) {
    const exe = process.env.BP_MOCK_NATIVE === '1' && NATIVE[decodeURIComponent(url.pathname.slice(13))];
    if (!exe) { res.writeHead(404); return res.end('no host'); }
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const body = Buffer.concat(parts); const head = Buffer.alloc(4); head.writeUInt32LE(body.length);
      const p = spawn('cmd.exe', ['/c', exe], { windowsHide: true });
      const out = [];
      p.stdout.on('data', (c) => out.push(c));
      p.on('close', () => { const b = Buffer.concat(out); const n = b.length >= 4 ? b.readUInt32LE(0) : 0; res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(n ? b.subarray(4, 4 + n) : '{"ok":false,"err":"host-empty"}'); });
      p.stdin.end(Buffer.concat([head, body]));
    });
    return;
  }
  let file;
  if (url.pathname.startsWith('/ext/')) file = path.join(ROOT, url.pathname.slice(5));
  else if (url.pathname.startsWith('/mock/')) file = path.join(__dirname, url.pathname.slice(6));
  else file = path.join(__dirname, 'index.html'); // single-page app: every other path is the app
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    // The extension's popup gets the same chrome.storage stand-in as the mock page (same origin, so it shares the data).
    if (file.endsWith(path.join('popup', 'popup.html'))) data = Buffer.from(String(data).replace('<script src="../', '<script src="/mock/chrome-shim.js"></script><script src="../'));
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`BalePatch mock on http://localhost:${PORT}/chat`));
