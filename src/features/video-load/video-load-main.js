// Runs in the PAGE's own world (manifest "world": "MAIN"). Tells video-load.js the size of the video Bale's media viewer
// is playing, which only React's props hold.
//
// Bale (chunk 2, VideoPlayer.tsx, build of 2026-12-19): VideoPlayerFC gets `media` = {rid, date, content:
// {documentMessage: {fileId, fileSize, mimeType, ext: {documentExVideo: {duration (s), w, h}}}}} and draws
// `video[data-testid="customized-controler-video"]` (VideoPlayer.shared.tsx) a few fibers below. The video element
// knows nothing of the file's size: its source is the file's address or, with the NewVideoPlayerChunkCache flag and a
// service worker, `/__video-stream?fileId&accessHash`, served in 206 ranges.
//
// video-load.js dispatches 'balepatch:videoload' on the video element; this listener writes, synchronously, on that
// element `data-bp-vl-size` (bytes) and `data-bp-vl-dur` (seconds, Bale's own value), or `data-bp-vl-size="0"` when no
// file was found in the props.
(function () {
  'use strict';
  if (window.__balePatchVideoLoadMain) return;
  window.__balePatchVideoLoadMain = true;

  const keyOf = (el, prefix) => { for (const k in el) if (k.startsWith(prefix)) return k; return null; };
  const isDoc = (d) => d && typeof d === 'object' && (d.fileSize != null || d.fileId != null);

  function docIn(p) {
    if (p.media && p.media.content && isDoc(p.media.content.documentMessage)) return p.media.content.documentMessage;
    if (p.currentMedia && p.currentMedia.content && isDoc(p.currentMedia.content.documentMessage)) return p.currentMedia.content.documentMessage;
    if (isDoc(p.documentMessage)) return p.documentMessage;
    return null;
  }

  function docOf(el) {
    const k = keyOf(el, '__reactFiber$');
    for (let f = k && el[k], i = 0; f && i < 40; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p || typeof p !== 'object') continue;
      const d = docIn(p);
      if (d) return d;
    }
    return null;
  }

  document.addEventListener('balepatch:videoload', (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement)) return;
    let size = 0; let dur = 0;
    try {
      const d = docOf(v);
      if (d) {
        size = Number(d.fileSize) || 0;
        const x = d.ext && d.ext.documentExVideo;
        dur = x ? Number(x.duration) || 0 : 0;
      }
    } catch (_) { /* leave 0: the percentage still works from the seconds */ }
    v.setAttribute('data-bp-vl-size', String(size));
    v.setAttribute('data-bp-vl-dur', String(dur));
  }, true);
})();
