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
    searchCountModules: 0, searchCountWrapped: 0, searchRows: 0, searchCounted: 0, searchMuted: 0, searchNoDialog: 0,
    storyModules: 0, storyApi: false, logoModules: 0, logoWrapped: 0, logoRenders: 0, logoStripped: 0, storyResets: 0, storyPeeks: 0, storyTrips: 0, storyHeld: 0, storyGuard: false,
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
        if (isStoryApiSrc(src)) { g = wrapTapFactory(g); st.storyModules += 1; }
        if (isLogoSrc(src)) { g = wrapFactory(g, wrapLogoExport); st.logoModules += 1; }
        if (isDialogItemSrc(src)) { g = wrapFactory(g, wrapDialogItemExport); st.searchCountModules += 1; }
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
  function wrapFactory(f, wrapFn) {
    const wrapOne = wrapFn || wrapExport;
    const w = function (module, exports, req) {
      let r2 = req;
      try {
        const defineWrapped = function (exp, defs) {
          const keys = Object.keys(defs || {});
          const d2 = {};
          for (const k of keys) {
            const g = defs[k];
            d2[k] = () => wrapOne(g(), keys.length);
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
      let a = orig.apply(this, arguments);
      // A feature may change the action first (forward-anon-main.js: hideSender on a forward, 0.5.1).
      try { const T = window[Symbol.for('balepatch.actionTweak')]; if (typeof T === 'function') a = T(a) || a; } catch (e) { fail(e); }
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
      if (main && (mode || hiddenPeers().size || opts.hideAds) && props && Array.isArray(props.dialogs)) {
        try {
          const list = filter(props.dialogs);
          if (list) p = Object.assign({}, props, { dialogs: list });
        } catch (e) { fail(e); p = props; }
      }
      if (main && props) {
        try { p = header(p); } catch (e) { fail(e); }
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
    let kept = 0, dropped = 0, mutedN = 0, ads = 0;
    const hide = hiddenPeers();
    const out = dialogs.filter((it) => {
      const p = it && typeof it === 'object' ? it.peer : null;
      if (!p) {
        if (typeof it === 'number') return true; // skeletons stay
        // Bale's ad rows (ScrollableDialogs.tsx: `{ad, placement}` items drawn as DialogAd), gone with «hide ads» (0.5.1).
        if (opts.hideAds && it && typeof it === 'object' && it.ad) { ads += 1; return false; }
        return !mode || mode === 'work'; // Bale's ads not in the unread views
      }
      if (hide.size && hide.has(Number(p.type) + ':' + p.id)) { dropped += 1; return false; }
      if (!mode) { kept += 1; return true; }
      if (isCur(p)) { kept += 1; return true; }
      const muted = D.mutedOf(state, p);
      if (muted) mutedN += 1;
      let ok;
      if (mode === 'work') ok = !muted;
      else {
        // 'unread' = unread and not muted (work mode with the unread view, as before 0.5.1); 'unread-all' = every
        // unread chat, muted ones too (the unread view alone, since 0.5.1).
        const d = D.dialogOf(state, p) || it;
        ok = (mode === 'unread-all' || !muted) && ((d.unreadCount || 0) > 0 || !!d.markedAsUnread);
      }
      if (ok) kept += 1; else dropped += 1;
      return ok;
    });
    st.filtered += 1; st.kept = kept; st.dropped = dropped; st.muted = mutedN; st.adsHidden = ads;
    return out;
  }

  // ---- the list's header: the archive row and Bale's header ad (0.5.1, owner 2026-12-09) ----
  // SidebarDialogsFC (Dialogs.tsx, MainRoutes) gives the list `headerComponent` (DialogsHeader.tsx: the archive row,
  // then, when an ad has loaded, DialogHeaderAd under it; with no archive row, the growth banner or DialogHeaderAd
  // alone) and `headerContext` {shouldShowArchiveDialog, isArchiveDialogVisible, isDialogsLoaded, hasAdLoaded,
  // archiveDialogRef, folderId}; ListComponent shifts the list by the archive row's height only while
  // context.header.shouldShowArchiveDialog. With «archive in the rail» on, shouldShowArchiveDialog is false here (the
  // rail button of archive-rail.js opens /archive instead); with «hide ads» on, hasAdLoaded is false, and when no archive
  // row is left the header is dropped altogether (it would hold only an ad or a promotional banner).
  const opts = { hideAds: false, archiveRail: false, hideStories: false, storyPeek: false };
  function header(p) {
    const ctx = p.headerContext;
    if (!ctx || typeof ctx !== 'object') return p;
    st.archiveRow = !!ctx.shouldShowArchiveDialog; // Bale's own answer: this account has an archive row to show
    if (!opts.hideAds && !opts.archiveRail) return p;
    const show = !!ctx.shouldShowArchiveDialog && !opts.archiveRail;
    if (!show && opts.hideAds) { st.headerDropped = (st.headerDropped || 0) + 1; return Object.assign({}, p, { headerComponent: undefined, headerContext: undefined }); }
    const c2 = Object.assign({}, ctx, { shouldShowArchiveDialog: show });
    if (opts.hideAds) c2.hasAdLoaded = false;
    return Object.assign({}, p, { headerContext: c2 });
  }

  // ---- stories at the top of the chat list (0.5.1, owner 2026-12-09: «ب استوری»: hidden, a rail button instead) ----
  // Bale (build of 2026-12-09): AppBar.tsx (MainRoutes) draws, in the chat list's title bar, AppBarLogo.tsx's export `a`
  // (chunk 4861 module 71488) with {collapsed, setCollapsed, withStories, storyRowRef}: the logo and, while
  // `withStories`, the story module's StoryAnimatedRow (small avatars when collapsed, the 96px row of stories when not).
  // Whether the row is open is the story slice's `isStoryRowVisible` (state.story, injected when the lazy "story"
  // module loads; reducer StorySlice/setStoryRowVisible, High priority); the sidebar's scroll hook (MainRoutes `np`)
  // opens it when the list is pulled down at its top, and SidebarDialogs slides the whole list down by 96px
  // (#perf-loaf-sidebar's translateY) while it is open. With `hideStories` on, the logo gets `withStories:false` (no
  // avatars, no row) and an open row is closed again at once (the slide is cancelled by top-bar.css); while
  // `storyPeek` is on (the rail button «استوری‌ها») Bale's own row is opened and left alone.
  // ---- unread counts on search rows (owner, 2026-12-09: the chat list shows a chat's unread count, the same chat in
  // the search results does not) ----
  // Every chat row is Dialog.tsx's DialogItem (chunk 9065 module 32912 in the build of 2026-12-09, a sole function
  // export `g`); its BottomBlock draws the counter from `unreadCount` (and greys it when `isNotificationEnabled` is
  // false). The chat list's DialogItemWrapper passes both; DialogShort.tsx (chunk 3042, the search results' own chats
  // and ShortDialogSearchResult, also the forward window's search) passes `searchResult: true` and `markedAsUnread`
  // but neither of them. So for a row
  // with `searchResult` and no `unreadCount`, the count and the mute come from the chat's dialog in the store, and Bale
  // draws its own counter exactly as in the list. A chat that is not among the loaded dialogs (a public channel found
  // globally) is left as it is. DialogShort is connected to that dialog, so it renders again when the count changes.
  const isDialogItemSrc = (src) => src.indexOf('"data-sentry-source-file":"Dialog.tsx"') >= 0 && src.indexOf('searchResult') >= 0 && src.indexOf('unreadCount') >= 0;
  const itemWrappers = new WeakMap();
  function searchProps(props) {
    // A message hit (SearchResult's type 4, MessagesSearch) is drawn by the same component with `queryForHighlighting`
    // and its chat's peer: no counter there, the row stands for one message.
    if (!props || !props.searchResult || props.unreadCount != null || props.queryForHighlighting || !props.peer || props.peer.id == null) return props;
    st.searchRows += 1;
    const D = window[Symbol.for('balepatch.data')];
    const store = D && D.store ? D.store() : null;
    if (!store) return props;
    const state = store.getState();
    const d = D.dialogOf(state, props.peer);
    if (!d || !d.peer || Number(d.peer.type) !== Number(props.peer.type)) { st.searchNoDialog += 1; return props; }
    const extra = { unreadCount: d.unreadCount || 0 };
    if (props.isNotificationEnabled == null) {
      const muted = D.mutedOf(state, props.peer);
      extra.isNotificationEnabled = !muted;
      if (muted && extra.unreadCount) st.searchMuted += 1;
    }
    if (extra.unreadCount) st.searchCounted += 1;
    return Object.assign({}, props, extra);
  }
  function wrapDialogItemExport(v, count) {
    try {
      if (typeof v !== 'function' || count !== 1 || !React) return v;
      let w = itemWrappers.get(v);
      if (!w) {
        const R = React, Orig = v;
        w = function BalePatchDialogItem(props) {
          let p = props;
          try { p = searchProps(props); } catch (e) { fail(e); p = props; }
          return R.createElement(Orig, p);
        };
        itemWrappers.set(v, w);
        st.searchCountWrapped += 1;
      }
      return w;
    } catch (e) { fail(e); return v; }
  }

  const STORY_API = Symbol.for('balepatch.storyApi');
  const isStoryApiSrc = (src) => /StoryAnimatedRow\s*:\s*\(\)\s*=>/.test(src) && /selectIsStoryRowVisible\s*:\s*\(\)\s*=>/.test(src) && src.indexOf('StoryActions') >= 0;
  const isLogoSrc = (src) => src.indexOf('AppBarLogo.tsx') >= 0 && src.indexOf('StoryAnimatedRow') >= 0 && src.length < 60000;
  // The story module's exports: StoryActions and its selectors.
  function wrapTapFactory(f) {
    const w = function (module, exports, req) {
      const r = f.call(this, module, exports, req);
      try { window[STORY_API] = (module && module.exports) || exports; st.storyApi = true; } catch (e) { fail(e); }
      return r;
    };
    w.__bpWrapped = true;
    w.__bpSrc = f.__bpSrc || f;
    return w;
  }
  const storiesOff = () => opts.hideStories && !opts.storyPeek;
  const logoWrappers = new WeakMap();
  function wrapLogoExport(v) {
    try {
      if (typeof v !== 'function' || !React) return v;
      let w = logoWrappers.get(v);
      if (!w) {
        const R = React, Orig = v;
        w = function BalePatchAppBarLogo(props) {
          st.logoRenders += 1;
          const [, setV] = R.useState(0);
          R.useEffect(() => { const f = (n) => setV(n); subs.add(f); storyGuard(); return () => { subs.delete(f); }; }, []);
          let p = props;
          if (storiesOff() && props && props.withStories) { p = Object.assign({}, props, { withStories: false, collapsed: true }); st.logoStripped += 1; }
          return R.createElement(Orig, p);
        };
        logoWrappers.set(v, w);
        st.logoWrapped += 1;
      }
      return w;
    } catch (e) { fail(e); return v; }
  }
  function storeNow() { const D = window[Symbol.for('balepatch.data')]; try { return D && D.store ? D.store() : null; } catch (_) { return null; } }
  function rowAction(v) {
    const api = window[STORY_API];
    try { if (api && api.StoryActions && typeof api.StoryActions.setStoryRowVisible === 'function') return api.StoryActions.setStoryRowVisible(v); } catch (e) { fail(e); }
    return { type: 'StorySlice/setStoryRowVisible', payload: v, meta: { '@@priority': 2 } };
  }
  let guardStore = null, guardPending = false, resetTimes = [], heldUntil = 0;
  function storyGuard() {
    const store = storeNow();
    if (!store || guardStore === store) return !!store;
    guardStore = store;
    st.storyGuard = true;
    store.subscribe(() => {
      if (!storiesOff() || guardPending) return;
      const s = store.getState().story;
      if (!s || !s.isStoryRowVisible) return;
      guardPending = true;
      // Never inside the store's own notification; a limiter in case something keeps opening it.
      Promise.resolve().then(() => {
        guardPending = false;
        try {
          if (!storiesOff()) return;
          const now = Date.now();
          if (now < heldUntil) { st.storyHeld += 1; return; }
          resetTimes = resetTimes.filter((t) => now - t < 10000);
          if (resetTimes.length >= 15) { heldUntil = now + 30000; st.storyTrips += 1; return; }
          const s2 = store.getState().story;
          if (s2 && s2.isStoryRowVisible) { resetTimes.push(now); st.storyResets += 1; store.dispatch(rowAction(false)); }
        } catch (e) { fail(e); }
      });
    });
    return true;
  }
  function setRow(v) { const store = storeNow(); if (!store) return; storyGuard(); const s = store.getState().story; if (s && !!s.isStoryRowVisible !== v) store.dispatch(rowAction(v)); }
  function storyInfo() {
    const out = { storyApi: !!window[STORY_API], storyState: false, rowVisible: null, unseen: null, owners: null };
    try {
      const store = storeNow();
      const state = store && store.getState();
      const s = state && state.story;
      if (!s) return out;
      out.storyState = true;
      out.rowVisible = !!s.isStoryRowVisible;
      const api = window[STORY_API];
      if (api) {
        try { if (typeof api.selectHasUnseenVisibleStories === 'function') out.unseen = !!api.selectHasUnseenVisibleStories(state); } catch (_) { /* selector changed */ }
        try { if (typeof api.selectVisibleStoryOwnerIds === 'function') { const ids = api.selectVisibleStoryOwnerIds(state); out.owners = Array.isArray(ids) ? ids.length : null; } } catch (_) { /* selector changed */ }
      }
    } catch (e) { fail(e); }
    return out;
  }
  // The store may come after this script: look until it is there.
  { let tries = 0; const t = setInterval(() => { tries += 1; if (storyGuard() || tries > 120) clearInterval(t); }, 1000); }

  // ---- the isolated world ----
  const answer = () => document.dispatchEvent(new CustomEvent('balepatch:listfilter-state', { detail: JSON.stringify({ ...st, mode, ready: st.mainMounted > 0, hideStories: opts.hideStories, storyPeek: opts.storyPeek, ...storyInfo() }) }));
  document.addEventListener('balepatch:listfilter', (e) => {
    let d = e.detail;
    try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { d = null; }
    if (d && d.cmd === 'mode') {
      const m = ['work', 'unread', 'unread-all'].includes(d.mode) ? d.mode : null;
      if (m !== mode) { mode = m; st.mode = m; st.kept = 0; st.dropped = 0; st.muted = 0; bump(); }
    } else if (d && d.cmd === 'opts') {
      let changed = false;
      const peekWas = opts.storyPeek, offWas = storiesOff();
      for (const k of Object.keys(opts)) if (k in d && !!d[k] !== opts[k]) { opts[k] = !!d[k]; changed = true; }
      st.hideAds = opts.hideAds; st.archiveRail = opts.archiveRail;
      if (changed) bump();
      // The rail button: open Bale's own row while peeking, close it when the peek ends.
      try {
        if (opts.storyPeek && !peekWas) { st.storyPeeks += 1; setRow(true); }
        else if (storiesOff() && !offWas) setRow(false);
      } catch (e) { fail(e); }
    }
    answer();
  });
  // Unread counts, mute settings and the open chat live in the store; data-main.js says when they change.
  document.addEventListener('balepatch:data-changed', () => { if (mode) bump(); });

  try { install(); } catch (e) { fail(e); }
})();
