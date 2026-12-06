// BalePatch — work mode and the unread view applied to Bale's own chat list (MAIN world, document_start).
// Owner, 2026-11-17: «امکانش نیست که خود صفحه همه با فیلترهای این حالت‌ها اعمال بشه؟» instead of a list of ours laid over
// Bale's. Bale's chat list is ScrollableDialogs.tsx (MainRoutes chunk, module 5978 in the build read on 2026-11-17): the
// module's single export `z` is react-redux connect(...)(memo(props => Virtuoso data = props.dialogs)), where `dialogs`
// is an array of `{peer, …}` (plus ad items and skeleton numbers) and the chat list passes aria-label "dialog-item".
// Rspack loads that chunk through `self.rspackChunkweb.push`; this script runs before any of Bale's scripts, owns that
// array's `push` and wraps the factory of whichever module's source names "ScrollableDialogs.tsx" (by text, since module
// ids change between builds). The wrapped factory gets a `require` whose `d` (export definition) hands out, in place of
// the exported component, a component of ours that passes every prop through unchanged except `dialogs`, filtered while
// a mode is on. Everything else stays Bale's: rows, order, pins, folders, menus, scrolling and loading older chats (its
// Virtuoso endReached), which now fires when the shorter list's end shows. Any error leaves Bale's props untouched.
// The same hook also wraps, for undo-main.js, the creators of the actions that get a timed undo (see «undo» below).
// Isolated world: 'balepatch:listfilter' {cmd: 'mode', mode: 'work'|'unread'|null} or {cmd: 'status'} on document,
// answered synchronously by 'balepatch:listfilter-state' (JSON). Store reads go through data-main.js
// (window[Symbol.for('balepatch.data')]), which is there by the time a mode is turned on.
(function () {
  'use strict';
  const KEY = Symbol.for('balepatch.listFilter');
  if (window[KEY]) return;
  const GLOBAL = 'rspackChunkweb';
  const MARK = 'ScrollableDialogs.tsx';
  const st = {
    hooked: 'none', chunks: 0, scanned: 0, wrappedModules: 0, wrappedExports: 0, react: false,
    undoModules: 0, undoExports: 0, undoCreators: 0, undoCalls: 0, undoErrors: 0,
    toastModules: 0, toastFns: 0, toastCalls: 0, toastChanged: 0, toastSkipped: 0,
    renders: 0, mounted: 0, mainMounted: 0, filtered: 0, kept: 0, dropped: 0, muted: 0, noData: 0, errors: 0, lastError: '', mode: null,
  };
  let mode = null;
  let version = 0;
  const subs = new Set();
  const bump = () => { version += 1; for (const f of subs) { try { f(version); } catch (_) { /* unmounted */ } } };
  window[Symbol.for('balepatch.listBump')] = bump;
  window[Symbol.for('balepatch.listMode')] = () => mode;
  const fail = (e) => { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 80); };
  window[KEY] = { st };

  // ---- the rspack hook ----
  const done = new WeakSet();
  function patchChunk(data) {
    try {
      if (!Array.isArray(data) || done.has(data) || !data[1] || typeof data[1] !== 'object') return;
      done.add(data);
      st.chunks += 1;
      const mods = data[1];
      for (const id of Object.keys(mods)) {
        const f = mods[id];
        if (typeof f !== 'function' || f.__bpWrapped) continue;
        st.scanned += 1;
        let src = '';
        try { src = Function.prototype.toString.call(f); } catch (_) { continue; }
        let g = f;
        if (src.indexOf(MARK) >= 0) { g = wrapFactory(g); st.wrappedModules += 1; }
        if (UNDO_TYPES.some((t) => src.indexOf('"' + t + '"') >= 0)) { g = wrapUndoFactory(g); st.undoModules += 1; }
        if (isToastSrc(src)) { g = wrapToastFactory(g); st.toastModules += 1; window[Symbol.for('balepatch.toastWrapped')] = true; }
        if (g !== f) mods[id] = g;
      }
    } catch (e) { fail(e); }
  }
  function install() {
    let arr = self[GLOBAL];
    if (arr && Object.prototype.hasOwnProperty.call(arr, 'push')) {
      // Bale's runtime ran first (should not happen at document_start): wrap its push; chunks already in are missed.
      const orig = arr.push;
      arr.push = function (data) { patchChunk(data); return orig.apply(this, arguments); };
      st.hooked = 'late';
      return;
    }
    if (!Array.isArray(arr)) arr = self[GLOBAL] = [];
    arr.forEach(patchChunk);
    // Before the runtime: a plain push that looks at each chunk. The runtime then reads it (as its parent push) and
    // assigns its own installer, which the setter wraps so every later chunk is looked at before it is installed.
    let cur = function () { for (const d of arguments) patchChunk(d); return Array.prototype.push.apply(this, arguments); };
    Object.defineProperty(arr, 'push', {
      configurable: true,
      enumerable: false,
      get() { return cur; },
      set(fn) {
        st.hooked = 'runtime';
        cur = function (data) { patchChunk(data); return fn.apply(this, arguments); };
      },
    });
    st.hooked = 'waiting';
  }

  // ---- the module ----
  let React = null;
  const noteModule = (m) => {
    if (!React && m && typeof m === 'object' && typeof m.createElement === 'function' && typeof m.useState === 'function' && typeof m.useEffect === 'function') { React = m; st.react = true; }
  };
  function wrapFactory(f) {
    const w = function (module, exports, req) {
      let r2 = req;
      try {
        const defineWrapped = function (exp, defs) {
          const keys = Object.keys(defs || {});
          const d2 = {};
          for (const k of keys) {
            const g = defs[k];
            d2[k] = () => wrapExport(g(), keys.length);
          }
          return req.d.apply(req, [exp, d2].concat([].slice.call(arguments, 2)));
        };
        r2 = new Proxy(req, {
          apply(t, self_, args) { const m = Reflect.apply(t, self_, args); try { noteModule(m); } catch (_) { /* odd export */ } return m; },
          get(t, k) { return k === 'd' ? defineWrapped : Reflect.get(t, k); },
        });
      } catch (e) { fail(e); r2 = req; }
      return f.call(this, module, exports, r2);
    };
    w.__bpWrapped = true;
    w.__bpSrc = f.__bpSrc || f;
    return w;
  }
  // ---- undo (features/undo/undo-main.js) ----
  // Bale's action creators for the actions that get a timed undo. Most are exported by getters (`s.d(a,{uF:()=>k})`:
  // not configurable, so they cannot be replaced once the module has run), some as properties of a plain object exported
  // as a value (`s.d(a,{…},{on:p})`). The module's factory gets a require whose `d` hands out, for a creator whose
  // `.type` is one of these, a creator of ours that makes the same action and gives it to undo-main.js
  // (window[Symbol.for('balepatch.hold')]), which returns either that action or a placeholder while it holds it.
  const UNDO_TYPES = ['Messages/ForwardMessage', 'Messages/DeleteMessage', 'Messages/EditMessage', 'Dialogs/Delete', 'Dialogs/Clear', 'Users/Block', 'Groups/KickUserAction'];
  const undoMade = new WeakMap();
  const undoSeen = new WeakSet();
  const isUndoCreator = (v) => typeof v === 'function' && !v.__bpUndo && typeof v.type === 'string' && UNDO_TYPES.indexOf(v.type) >= 0;
  function undoCreator(orig) {
    let w = undoMade.get(orig);
    if (w) return w;
    w = function () {
      const a = orig.apply(this, arguments);
      try {
        const H = window[Symbol.for('balepatch.hold')];
        st.undoCalls += 1;
        return typeof H === 'function' ? H(a) : a;
      } catch (e) { st.undoErrors += 1; fail(e); return a; }
    };
    for (const k of ['type', 'match', 'toString']) { try { if (k in orig) w[k] = orig[k]; } catch (_) { /* read-only */ } }
    w.__bpUndo = true;
    w.__bpOrig = orig;
    undoMade.set(orig, w);
    st.undoCreators += 1;
    return w;
  }
  function undoWrap(v) {
    try {
      if (isUndoCreator(v)) return undoCreator(v);
      if (v && typeof v === 'object' && !v.$$typeof && !Array.isArray(v) && !undoSeen.has(v)) {
        undoSeen.add(v);
        for (const k of Object.keys(v)) {
          let x;
          try { x = v[k]; } catch (_) { continue; }
          if (!isUndoCreator(x)) continue;
          try { v[k] = undoCreator(x); st.undoExports += 1; } catch (_) { /* frozen */ }
        }
      }
    } catch (e) { st.undoErrors += 1; fail(e); }
    return v;
  }
  function wrapUndoFactory(f) {
    const w = function (module, exports, req) {
      let r2 = req;
      try {
        const defineWrapped = function (exp, defs, vals) {
          const d2 = {};
          for (const k of Object.keys(defs || {})) { const g = defs[k]; d2[k] = () => undoWrap(g()); }
          if (!vals || typeof vals !== 'object') return req.d.apply(req, [exp, d2].concat([].slice.call(arguments, 2)));
          const v2 = {};
          for (const k of Object.keys(vals)) v2[k] = undoWrap(vals[k]);
          return req.d.apply(req, [exp, d2, v2].concat([].slice.call(arguments, 3)));
        };
        r2 = new Proxy(req, { get(t, k) { return k === 'd' ? defineWrapped : Reflect.get(t, k); } });
      } catch (e) { fail(e); r2 = req; }
      return f.call(this, module, exports, r2);
    };
    w.__bpWrapped = true;
    w.__bpSrc = f.__bpSrc || f;
    return w;
  }

  // Bale's toast helper (chunk 5334 module 66699 in the build of 2026-12-03: `P(text, {icon, autoCloseTimer,
  // showTimerProgress, clickableText, clickableIcon, onClick, pauseOnHover})`, react-toastify's info with Bale's
  // SnackBar). Its function exports are handed out wrapped: before each call undo-main.js
  // (window[Symbol.for('balepatch.toastHook')]) may change the arguments (the forward epic's «… بازارسال شد.» gets the
  // countdown and «بازگردانی», owner 2026-12-03: two messages were shown for one forward) or skip the call ({skip}).
  const isToastSrc = (src) => src.length < 4000 && src.indexOf('showTimerProgress') >= 0 && src.indexOf('autoCloseTimer') >= 0 && src.indexOf('clickableText') >= 0 && src.indexOf('.info(') >= 0;
  const toastMade = new WeakMap();
  function toastFn(orig) {
    if (typeof orig !== 'function' || orig.__bpToast) return orig;
    let w = toastMade.get(orig);
    if (w) return w;
    w = function () {
      let r = null;
      st.toastCalls += 1;
      try { const H = window[Symbol.for('balepatch.toastHook')]; if (typeof H === 'function') r = H(arguments[0], arguments[1]); } catch (e) { fail(e); }
      if (r && r.skip) { st.toastSkipped += 1; return r.value; }
      if (r && r.args) st.toastChanged += 1;
      const out = orig.apply(this, r && r.args ? r.args : arguments);
      if (r && typeof r.after === 'function') { try { r.after(out); } catch (e) { fail(e); } }
      return out;
    };
    w.__bpToast = true;
    toastMade.set(orig, w);
    st.toastFns += 1;
    return w;
  }
  function wrapToastFactory(f) {
    const w = function (module, exports, req) {
      let r2 = req;
      try {
        const defineWrapped = function (exp, defs, vals) {
          const d2 = {};
          for (const k of Object.keys(defs || {})) { const g = defs[k]; d2[k] = () => toastFn(g()); }
          if (!vals || typeof vals !== 'object') return req.d.apply(req, [exp, d2].concat([].slice.call(arguments, 2)));
          const v2 = {};
          for (const k of Object.keys(vals)) v2[k] = toastFn(vals[k]);
          return req.d.apply(req, [exp, d2, v2].concat([].slice.call(arguments, 3)));
        };
        r2 = new Proxy(req, { get(t, k) { return k === 'd' ? defineWrapped : Reflect.get(t, k); } });
      } catch (e) { fail(e); r2 = req; }
      return f.call(this, module, exports, r2);
    };
    w.__bpWrapped = true;
    w.__bpSrc = f.__bpSrc || f;
    return w;
  }

  const wrappers = new WeakMap();
  // Only a React component object (memo/connect: has $$typeof), or a function when it is the module's only export.
  function wrapExport(v, count) {
    try {
      const isObj = v && typeof v === 'object' && v.$$typeof;
      if (!isObj && !(typeof v === 'function' && count === 1)) return v;
      if (!React) return v;
      let w = wrappers.get(v);
      if (!w) { w = makeWrapper(v); wrappers.set(v, w); st.wrappedExports += 1; }
      return w;
    } catch (e) { fail(e); return v; }
  }
  function makeWrapper(Orig) {
    const R = React;
    function BalePatchDialogs(props) {
      st.renders += 1;
      const main = !!props && props['aria-label'] === 'dialog-item';
      const [, setV] = R.useState(0);
      R.useEffect(() => {
        st.mounted += 1;
        if (main) st.mainMounted += 1;
        const f = (v) => setV(v);
        subs.add(f);
        return () => { subs.delete(f); st.mounted -= 1; if (main) st.mainMounted -= 1; };
      }, [main]);
      let p = props;
      if (main && (mode || hiddenPeers().size) && props && Array.isArray(props.dialogs)) {
        try {
          const list = filter(props.dialogs);
          if (list) p = Object.assign({}, props, { dialogs: list });
        } catch (e) { fail(e); p = props; }
      }
      return R.createElement(Orig, p);
    }
    BalePatchDialogs.displayName = 'BalePatchDialogs';
    return BalePatchDialogs;
  }

  // ---- the filter ----
  // Chats undo-main.js is about to leave or delete (0.4.50): gone from the list at once, while Bale's own action waits
  // for its undo time. A Set of "type:id"; undo-main.js calls the bump below when it changes.
  const HIDDEN = Symbol.for('balepatch.hiddenPeers');
  const hiddenPeers = () => (window[HIDDEN] instanceof Set ? window[HIDDEN] : (window[HIDDEN] = new Set()));
  function filter(dialogs) {
    const D = window[Symbol.for('balepatch.data')];
    const store = D && D.store();
    if (!store) { st.noData += 1; return null; }
    const state = store.getState();
    const fd = state.dialogsStore && state.dialogsStore.fullDialogs;
    if (!fd) { st.noData += 1; return null; }
    const cur = fd.currentPeer;
    const isCur = (p) => !!cur && p && cur.id === p.id && cur.type === p.type;
    let kept = 0, dropped = 0, mutedN = 0;
    const hide = hiddenPeers();
    const out = dialogs.filter((it) => {
      const p = it && typeof it === 'object' ? it.peer : null;
      if (!p) return !mode || mode === 'work' || typeof it === 'number'; // skeletons stay; Bale's ads not in the unread view
      if (hide.size && hide.has(Number(p.type) + ':' + p.id)) { dropped += 1; return false; }
      if (!mode) { kept += 1; return true; }
      if (isCur(p)) { kept += 1; return true; }
      const muted = D.mutedOf(state, p);
      if (muted) mutedN += 1;
      let ok;
      if (mode === 'work') ok = !muted;
      else {
        const d = D.dialogOf(state, p) || it;
        ok = !muted && ((d.unreadCount || 0) > 0 || !!d.markedAsUnread);
      }
      if (ok) kept += 1; else dropped += 1;
      return ok;
    });
    st.filtered += 1; st.kept = kept; st.dropped = dropped; st.muted = mutedN;
    return out;
  }

  // ---- the isolated world ----
  const answer = () => document.dispatchEvent(new CustomEvent('balepatch:listfilter-state', { detail: JSON.stringify({ ...st, mode, ready: st.mainMounted > 0 }) }));
  document.addEventListener('balepatch:listfilter', (e) => {
    let d = e.detail;
    try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { d = null; }
    if (d && d.cmd === 'mode') {
      const m = d.mode === 'work' || d.mode === 'unread' ? d.mode : null;
      if (m !== mode) { mode = m; st.mode = m; st.kept = 0; st.dropped = 0; st.muted = 0; bump(); }
    }
    answer();
  });
  // Unread counts, mute settings and the open chat live in the store; data-main.js says when they change.
  document.addEventListener('balepatch:data-changed', () => { if (mode) bump(); });

  try { install(); } catch (e) { fail(e); }
})();
