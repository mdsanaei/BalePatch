// The mock's chat list as Bale draws it (2026-11-17): a chunk pushed through self.rspackChunkweb whose module, like
// Bale's ScrollableDialogs.tsx (MainRoutes), exports one memo component `z` taking {dialogs: [{peer}], folderId,
// "aria-label"}, and an entry module standing in for SidebarDialogsFC that renders it with aria-label "dialog-item".
// The rows themselves are drawn by the mock's own builder (window.__mockDrawRows) from the dialogs the component got,
// so whatever list-filter-main.js removes from `dialogs` is missing from the page. ?react=0 leaves the list to the
// mock's plain renderer (no React, so the extension falls back to its own view); so does ?virt=1.
(self.rspackChunkweb = self.rspackChunkweb || []).push([['mock-main'], {
  'mock-dialogs': function (e, t, a) {
    a.r(t);
    a.d(t, { z: () => H });
    const r = a('react/jsx-runtime'), n = a('react');
    const H = n.memo(function ScrollableDialogsFC(props) {
      const ref = n.useRef(null);
      n.useLayoutEffect(() => { window.__mockListRenders = (window.__mockListRenders || 0) + 1; window.__mockDrawRows(ref.current, props.dialogs); });
      // Like Virtuoso's Header: Bale passes headerComponent (DialogsHeader) and reads context.header in it.
      const Header = props.headerComponent;
      return r.jsxs('div', { className: 'MockDialogsWrap', children: [
        Header ? r.jsx(Header, { context: { header: props.headerContext } }, 'h') : null,
        r.jsx('div', { ref, className: 'MockScrollableDialogs', 'data-sentry-component': 'ScrollableDialogsFC', 'data-sentry-source-file': 'ScrollableDialogs.tsx' }, 'l'),
      ] });
    });
    // DialogsHeader.tsx (MainRoutes `rj`, build of 2026-12-09): with an archive row to show, the row and, when an ad has
    // loaded, DialogHeaderAd under it; without one, DialogHeaderAd alone (or Bale's growth banner).
    const ad = () => r.jsx('div', { className: 'item MockHeaderAd', 'data-sentry-component': 'DialogAd', children: 'تبلیغ بالای فهرست (نمونه)' }, 'ad');
    function DialogsHeaderFC(p) {
      const h = (p.context && p.context.header) || {};
      if (!h.shouldShowArchiveDialog) return ad();
      const go = () => { history.pushState({ usr: null, key: 'arch', idx: (history.state && history.state.idx || 0) + 1 }, '', '/archive' + location.search); window.dispatchEvent(new PopStateEvent('popstate')); };
      return r.jsxs('div', { 'data-sentry-component': 'DialogsHeaderFC', children: [
        r.jsx('div', { className: 'item MockArchiveRow', 'data-sentry-element': 'ArchiveDialog', onClick: go, children: 'بایگانی' }, 'a'),
        h.hasAdLoaded ? ad() : null,
      ] });
    }
    window.__mockDialogsHeader = DialogsHeaderFC;
  },
  // Bale's message action creators (chunk 3689 module 71563): RTK creators (with .type and .match) in one plain object
  // exported as the value `on` (`s.d(a,{…},{on:p})`), read at call time by every caller. list-filter-main.js wraps them
  // where the module defines its exports; undo-main.js's idle fallback finds the module by "Messages/ForwardMessage".
  'mock-msg-actions': function (e, t, a) {
    a.r(t);
    const VP = (type, prep) => { const f = (...x) => Object.assign({ type }, prep ? prep(...x) : { payload: x[0] }); f.type = type; f.match = (v) => !!v && v.type === type; f.toString = () => type; return f; };
    const p = {
      forwardMessages: VP("Messages/ForwardMessage", (payload) => ({ payload, meta: { '@@priority': 2 } })),
      deleteMessages: VP("Messages/DeleteMessage", (ids, justMine = true) => ({ payload: { ids, justMine }, meta: {} })),
      editMessage: VP("Messages/EditMessage", (messageContainer, text) => ({ payload: { messageContainer, text } })),
    };
    a.d(t, {}, { on: p });
    window.__mockVP = VP;
  },
  // The dialogs slice (chunk 3689): "Dialogs/Delete" and "Dialogs/Clear" exported through getters (`uF`, `AA`), as Bale
  // does; the users' and groups' action objects (chunks 9874, 5334) as values, holding "Users/Block" and
  // "Groups/KickUserAction".
  'mock-dialog-actions': function (e, t, a) {
    a.r(t);
    a('mock-msg-actions');
    const VP = window.__mockVP;
    const k = VP("Dialogs/Delete"), I = VP("Dialogs/Clear");
    const M = { blockUser: VP("Users/Block", (peer, onSuccessCallback) => ({ payload: { peer, onSuccessCallback } })) };
    const g8 = { kickUser: VP("Groups/KickUserAction") };
    a.d(t, { uF: () => k, AA: () => I }, { M, g8 });
  },
  // Bale's toasts (2026-12-03): react-toastify's `oR` (chunk 5334 module 91639; info(content, {autoClose}) returns an id,
  // dismiss(id)), Bale's SnackBar (module 76158 `W`: a countdown ring when `duration`, the message, a clickable text) and
  // the helper every caller uses (module 66699 `P(text, {autoCloseTimer, showTimerProgress, icon, clickableIcon,
  // clickableText, onClick, pauseOnHover})`, same signature). Toasts are drawn bottom-centre over the message list (.Toastify__toast)
  // and close on a click, like react-toastify's closeOnClick; __mockToasts lists every text shown.
  'mock-toastify': function (e, t, a) {
    a.r(t);
    const client = a('react-dom/client');
    let seq = 0;
    const live = new Map();
    function box() {
      // Like Root.tsx's ToastContainer (position bottom-center, z-index 12): centred near the window's foot, over the
      // foot of the message list.
      let c = document.querySelector('.Toastify__toast-container');
      if (!c) { c = document.createElement('div'); c.className = 'Toastify__toast-container Toastify__toast-container--bottom-center'; c.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:90px;z-index:12;display:flex;flex-direction:column;gap:8px;direction:rtl'; document.body.append(c); }
      return c;
    }
    const oR = {
      info(content, opts) {
        const id = ++seq;
        const el = document.createElement('div');
        el.className = 'Toastify__toast';
        el.style.cssText = 'background:#3b4350;color:#fff;border-radius:8px;padding:8px 12px;min-width:260px;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,.2)';
        if (typeof content === 'string') el.textContent = content;
        else { const root = client.createRoot(el); root.render(content); el.__root = root; }
        el.addEventListener('click', () => oR.dismiss(id));
        box().append(el);
        window.__mockToasts = (window.__mockToasts || []).concat([typeof content === 'string' ? content : (content.props && content.props.message) || '?']);
        const ms = opts && typeof opts.autoClose === 'number' ? opts.autoClose : 3000;
        live.set(id, { el, timer: setTimeout(() => oR.dismiss(id), ms) });
        return id;
      },
      dismiss(id) { const x = live.get(id); if (!x) return; live.delete(id); clearTimeout(x.timer); setTimeout(() => { if (x.el.__root) x.el.__root.unmount(); x.el.remove(); }, 0); },
    };
    a.d(t, {}, { oR });
  },
  'mock-snackbar': function (e, t, a) {
    a.r(t);
    const r = a('react/jsx-runtime'), n = a('react');
    function Ring(p) {
      const [left, setLeft] = n.useState(p.duration);
      n.useEffect(() => { const i = setInterval(() => setLeft((v) => v - 100), 100); return () => clearInterval(i); }, []);
      return r.jsx('span', { className: 'MockRing', style: { display: 'inline-grid', placeItems: 'center', width: 20, height: 20, borderRadius: '50%', border: '2px solid #fff', fontSize: 11 }, children: String(Math.max(0, Math.ceil(left / 1000))) });
    }
    const W = (p) => r.jsxs('div', { className: 'SnackWrapper', style: { display: 'flex', alignItems: 'center', gap: 10, direction: 'rtl' }, children: [
      p.duration ? r.jsx(Ring, { duration: p.duration }) : null,
      r.jsx('p', { className: 'SnackText', style: { margin: 0, flex: 1 }, children: p.message }),
      p.clickableText ? r.jsx('p', { className: 'SnackClickable', style: { margin: 0, color: '#00b894', cursor: 'pointer' }, onClick: p.onClick, children: p.clickableText }) : null,
    ] });
    a.d(t, {}, { W });
  },
  'mock-toast': function (e, t, a) {
    var r=a('react/jsx-runtime'),i=a('mock-snackbar'),n=a('mock-toastify');
    a.d(t, {}, { P: (e, t) => { let a = "number" == typeof (null == t ? void 0 : t.autoCloseTimer) ? t.autoCloseTimer : 2e3; return (null == t ? void 0 : t.icon) || (null == t ? void 0 : t.showTimerProgress) || (null == t ? void 0 : t.clickableIcon) ? n.oR.info((0, r.jsx)(i.W, { message: e, icon: null == t ? void 0 : t.icon, duration: t.showTimerProgress ? a : void 0, clickableIcon: null == t ? void 0 : t.clickableIcon, clickableIconColor: null == t ? void 0 : t.clickableIconColor, clickableText: null == t ? void 0 : t.clickableText, onClick: t.onClick }), { autoClose: t.autoCloseTimer, pauseOnHover: null == t ? void 0 : t.pauseOnHover, containerId: null == t ? void 0 : t.containerId }) : n.oR.info(e, { autoClose: null == t ? void 0 : t.autoCloseTimer, containerId: null == t ? void 0 : t.containerId }) } });
  },
  // Bale's story module (lazy "story", chunk story module 73941, build of 2026-12-09): StoryActions, the selectors and
  // StoryAnimatedRow (small avatars when collapsed, the row of stories when open). Loading it injects state.story.
  'mock-story': function (e, t, a) {
    a.r(t);
    const r = a('react/jsx-runtime');
    const SA = { setStoryRowVisible: (v) => ({ type: 'StorySlice/setStoryRowVisible', payload: v, meta: { '@@priority': 2 } }) };
    const sel = (s) => s.story.isStoryRowVisible, unseen = (s) => !!s.story.unseen, owners = (s) => s.story.owners;
    function Row(p) {
      if (p.collapsed) return r.jsx('span', { className: 'MockStoryAvatars', 'data-sentry-component': 'NewStoriesAvatar', onClick: () => p.setCollapsed(false), children: [r.jsx('i', {}, 1), r.jsx('i', {}, 2), r.jsx('i', {}, 3)] });
      return r.jsx('div', { className: 'MockStoryRow', 'data-sentry-component': 'StoryAnimatedRow', onClick: () => p.setCollapsed(true), children: [1, 2, 3, 4, 5].map((k) => r.jsx('i', {}, k)) });
    }
    a.d(t, { StoryActions: () => SA, StoryAnimatedRow: () => Row, selectIsStoryRowVisible: () => sel, selectHasUnseenVisibleStories: () => unseen, selectVisibleStoryOwnerIds: () => owners });
    window.__mockStoryLoaded = true;
    if (window.__mockStateChanged) window.__mockStateChanged();
  },
  // AppBarLogo.tsx (chunk 4861 module 71488): the logo and, while withStories, the story module's StoryAnimatedRow.
  'mock-applogo': function (e, t, a) {
    a.r(t);
    const r = a('react/jsx-runtime'), S = a('mock-story');
    const R = (p) => r.jsxs('div', { 'data-sentry-component': 'AppBarAnimatedLogo', 'data-sentry-source-file': 'AppBarLogo.tsx', children: [
      r.jsx('span', { className: 'MockLogo', children: 'بله' }, 'l'),
      p.withStories ? r.jsx(S.StoryAnimatedRow, { collapsed: p.collapsed, setCollapsed: p.setCollapsed, ref: p.storyRowRef }, 's') : null,
    ] });
    a.d(t, { a: () => R });
  },
  // ListItem (index bundle module 78620) and a memoised avatar, shared by the search rows below.
  'mock-listitem': function (e, t, a) {
    a.r(t);
    a.d(t, { L: () => ListItem });
    const r = a('react/jsx-runtime'), n = a('react');
    const Avatar = n.memo(function AvatarFC(p) {
      return r.jsx('div', { className: 'MockAvatar', style: { width: 18, height: 18, borderRadius: '50%', background: '#9ad', display: 'inline-block', verticalAlign: 'middle', marginInlineEnd: 6 }, children: r.jsx('span', { 'data-uid': p.uid }) });
    });
    function ListItem(p) {
      return r.jsx('div', { className: 'item' + (p.isFocused ? ' focused' : ''), style: { position: 'relative', backgroundColor: p.isFocused ? 'var(--color-neutrals-n-20, #e8e8e8)' : 'transparent' }, 'data-sentry-element': p.chat ? 'DialogList' : undefined, onClick: p.onClick, onContextMenu: p.onContextMenu, children: [r.jsx(Avatar, { uid: p.uid }, 'a'), r.jsx('span', { children: p.text }, 't'), p.end || null] });
    }
  },
  // Dialog.tsx's DialogItem (chunk 9065 module 32912, sole export g): BottomBlock draws the counter from unreadCount
  // (0 when markedAsUnread), grey when isNotificationEnabled is false.
  'mock-dialog-item': function (e, t, a) {
    a.r(t);
    a.d(t, { g: () => DialogItem });
    const r = a('react/jsx-runtime'), L = a('mock-listitem').L;
    function DialogItem(p) {
      window.__mockDialogItemRenders = (window.__mockDialogItemRenders || 0) + 1;
      const count = p.markedAsUnread ? 0 : p.unreadCount || 0;
      const end = count > 0 ? r.jsx('span', { className: 'count' + (p.isNotificationEnabled === false ? ' muted' : ''), 'data-mock-count': String(count), children: String(count) }, 'c') : null;
      return r.jsx(L, { isFocused: p.isHovered, uid: p.uid, chat: p.chat, text: p.text, onClick: p.onClick, onContextMenu: p.onContextMenu, end, searchResult: p.searchResult, "data-sentry-component":"DialogItemFC","data-sentry-source-file":"Dialog.tsx" });
    }
  },
  'mock-app': function (e, t, a) {
    a.r(t);
    const q = new URLSearchParams(location.search);
    if (q.get('react') === '0' || q.get('virt')) return; // ?virt=1 keeps the mock's own virtual list
    const r = a('react/jsx-runtime'), dom = a('react-dom'), client = a('react-dom/client'), list = a('mock-dialogs');
    const host = document.createElement('div');
    host.id = 'mock-react-list';
    const root = client.createRoot(host);
    function SidebarDialogsFC(p) {
      return r.jsx(list.z, { dialogs: p.dialogs, folderId: p.folderId, activeFolderId: p.folderId, headerComponent: window.__mockDialogsHeader, headerContext: p.header, 'aria-label': 'dialog-item', 'data-sentry-element': 'ScrollableDialogs', 'data-sentry-source-file': 'Dialogs.tsx' });
    }
    window.__mockReact = { host, render(dialogs, folderId, header) { dom.flushSync(() => root.render(r.jsx(SidebarDialogsFC, { dialogs, folderId, header }))); } };
    // Bale's SearchResult.tsx drawn by real React: a Virtuoso-like list of [data-index] entries (titles, a divider and
    // rows), with Bale's three kinds of row (2026-11-21): one's own chats (type 2) are DialogShortItemFC, an outer
    // div[data-sentry-component="DialogShortItemFC"] around Dialog (isHovered) > ListItem (isFocused) > div; global
    // results (type 3) are PeerSearchResult (isHovered) > ListItem > div; messages (type 4) are Dialog > ListItem > div.
    // ListItem's div is transparent and turns opaque grey (Bale's n-20) while focused, so a mark put on the outer div of
    // a type 2 row is hidden under it, which 0.4.32 did. A memoised avatar sits in each row.
    const n = a('react');
    const sHost = document.createElement('div');
    sHost.id = 'mock-react-search';
    const sRoot = client.createRoot(sHost);
    const ListItem = a('mock-listitem').L, dialogItem = a('mock-dialog-item');
    const label = (x) => (x.kind === 'chat' ? 'گفت‌وگو: ' : x.kind === 'global' ? 'سراسری: ' : 'پیام در ') + x.c.name;
    // Bale's DialogShort (type 2) and message hits (type 4) both draw Dialog.tsx's DialogItem; DialogShort gives it
    // searchResult and markedAsUnread but no unreadCount, a message hit queryForHighlighting.
    const peerOf = (uid) => { const v = Number(uid); return v >= 4294967296 ? { type: 2, id: v - 4294967296 } : { type: 1, id: v }; };
    const DialogFC = n.memo(function DialogFC(p) {
      const msg = p.x.kind === 'msg';
      return r.jsx(dialogItem.g, { searchResult: true, peer: peerOf(p.x.c.uid), queryForHighlighting: msg ? 'q' : undefined, isHovered: p.isHovered, uid: p.x.c.uid, chat: !msg, text: label(p.x), onClick: p.onOpen, onContextMenu: p.onMenu });
    });
    const DialogShortItem = n.memo(function DialogShortItemFC(p) {
      return r.jsx('div', { 'data-sentry-component': 'DialogShortItemFC', 'data-sentry-source-file': 'DialogShort.tsx', children: r.jsx(DialogFC, p) });
    });
    const PeerSearchResult = n.memo(function PeerSearchResultFC(p) {
      return r.jsx(ListItem, { isFocused: p.isHovered, uid: p.x.c.uid, chat: true, text: label(p.x), onClick: p.onOpen, onContextMenu: p.onMenu });
    });
    const ROWS = { 2: DialogShortItem, 3: PeerSearchResult, 4: DialogFC };
    // A reimplementation of how Bale's keyboard hook behaves (MainRoutes module 81870, build of 2026-11-21), same hooks in the same order: the
    // index lives in React state, Enter calls onClickItem, the listener is document keydown (capture) re-added on each
    // change, and nothing resets the index when the items change (SearchResult does not use resetIndex).
    function useListKeys({ items: t, onClickItem: a, initialIndex: init, parentRef: i, isLoading: o }) {
      const [s, l] = n.useState(void 0), [d, c] = n.useState(void 0);
      const u = n.useRef(void 0), pr = n.useRef(null), m = n.useRef(null), g = n.useRef(null), h = n.useRef(init ?? 0).current, f = n.useRef(null);
      const v = n.useCallback(() => { l(void 0); c(void 0); }, []);
      const y = n.useCallback((e) => {
        const S = t.length;
        if (!S || S <= 0) return;
        const U = i.current, G = document.activeElement;
        if (G !== document.body && !(U && U.contains(G))) return;
        let used = false;
        const stop = () => { e.preventDefault(); e.stopPropagation(); };
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && d === void 0) { c(h); used = true; }
        else if (e.key === 'ArrowDown') {
          const st = (pr.current && pr.current.id) === 'divider' ? 2 : 1;
          if (d === S - 1 && (o || f.current)) return void stop();
          if (d === t.length - 2) { clearTimeout(f.current); f.current = setTimeout(() => { f.current = null; }, 1e3); }
          c((x) => (x === S - 1 ? h : x + st)); used = true;
        } else if (e.key === 'ArrowUp') {
          const st = (m.current && m.current.id) === 'divider' ? 2 : 1;
          c((x) => (x === h ? h : x - st)); used = true;
        } else if (e.key === 'Enter') { const it = t[d]; if (it) { a(it, d); l(d); } used = true; }
        if (used) { stop(); window.__mockSearchKeys = (window.__mockSearchKeys || 0) + 1; }
      }, [d, t, a, o]);
      n.useEffect(() => (document.addEventListener('keydown', y, true), () => { document.removeEventListener('keydown', y, true); }), [y]);
      return { hoveredIndex: d, nextItemRef: pr, rangeListVisibleRef: u, scrollRef: g, prevItemRef: m, resetIndex: v, selectedIndex: s, setSelectedIndex: l };
    }
    const onClickItem = (it) => { if (it.onOpen) it.onOpen(); };
    function SearchResultFC(p) {
      const { hoveredIndex } = useListKeys({ items: p.items, initialIndex: 1, onClickItem, parentRef: p.parentRef, isLoading: false });
      return r.jsx('div', { 'data-sentry-component': 'SearchResult', children: p.items.map((x, i) => r.jsx('div', { 'data-index': String(i), children:
        x.kind === 'title' ? r.jsx('div', { className: 'item', style: { fontWeight: 700 }, children: x.text })
        : x.kind === 'divider' ? r.jsx('div', { className: 'item', style: { height: 1, background: 'var(--color-neutrals-n-30,#ddd)', margin: '4px 0', padding: 0 } })
        : r.jsx(ROWS[x.type] || PeerSearchResult, { x, isHovered: hoveredIndex === i, onOpen: x.onOpen, onMenu: x.onMenu }) }, x.key)) });
    }
    const parentRef = { current: null };
    window.__mockReactSearch = {
      host: sHost,
      render(items, panelEl) { parentRef.current = panelEl; dom.flushSync(() => sRoot.render(r.jsx(SearchResultFC, { items, parentRef }))); },
      clear() { dom.flushSync(() => sRoot.render(null)); }, // the search page closed: SearchResult unmounts, its index with it
    };
    if (window.__mockRenderPanel) window.__mockRenderPanel();
    // AppBar.tsx's "dialogs" title: eK.a (AppBarLogo) with the story row's state from the store; the sidebar's scroll
    // hook opens the row when the list is pulled down at its top (__mockStoryPull stands for that).
    const logo = a('mock-applogo'), story = a('mock-story');
    const aHost = document.getElementById('appbar');
    if (aHost) {
      const aRoot = client.createRoot(aHost);
      const store = window.__mockStore;
      const draw = () => {
        const v = !!(store.getState().story && store.getState().story.isStoryRowVisible);
        dom.flushSync(() => aRoot.render(r.jsx(logo.a, { collapsed: !v, setCollapsed: (c) => store.dispatch(story.StoryActions.setStoryRowVisible(!c)), withStories: true, storyRowRef: { current: null } })));
      };
      store.subscribe(() => setTimeout(draw, 0));
      draw();
      window.__mockStoryPull = () => store.dispatch(story.StoryActions.setStoryRowVisible(true));
    }
  },
}, (req) => { req('mock-app'); }]);
