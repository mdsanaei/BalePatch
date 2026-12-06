// A minimal chunk loader written in the shape of the webpack/rspack runtime that bundled web apps such as Bale end with:
// a global array `self.rspackChunkweb` whose push installs a chunk's module factories, runs its entry, then calls the
// array's own push. Chunks pushed before this script (vendor/react-chunk.js) and after it (list-chunk.js) both go
// through it, so the extension's chunk hooks can be tested the way they meet a real bundle.
(function () {
  const modules = {};
  const cache = {};
  function req(id) {
    if (cache[id]) return cache[id].exports;
    const m = (cache[id] = { exports: {} });
    modules[id].call(m.exports, m, m.exports, req);
    return m.exports;
  }
  req.m = modules;
  req.c = cache;
  req.o = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // As Bale's runtime: getters, and (third argument) plain values defined as non-writable properties.
  req.d = (e, def, val) => {
    const u = (o, kind) => { if (o) for (const k in o) if (req.o(o, k) && !req.o(e, k)) Object.defineProperty(e, k, { enumerable: true, [kind]: o[k] }); };
    u(def, 'get');
    u(val, 'value');
  };
  req.r = (e) => { Object.defineProperty(e, '__esModule', { value: true }); };
  req.n = (m) => { const g = m && m.__esModule ? () => m.default : () => m; req.d(g, { a: g }); return g; };
  const l = (parentPush, data) => {
    const more = data[1], run = data[2];
    for (const k in more) if (req.o(more, k)) modules[k] = more[k];
    if (run) run(req);
    if (parentPush) parentPush(data);
  };
  const d = (self.rspackChunkweb = self.rspackChunkweb || []);
  d.forEach(l.bind(null, 0));
  d.push = l.bind(null, d.push.bind(d));
  window.__mockRequire = req;
})();
