// Pure logic for the "recently visited chats" feature: no DOM, no storage, so it can be tested in Node.
(function (root) {
  'use strict';

  const MAX_ITEMS = 50;
  const MAX_STACK = 100;

  // A chat is identified by Bale's `uid` query parameter (it already encodes the peer type) plus an optional thread.
  function keyOf(ref) {
    return ref.threadId ? `${ref.uid}#${ref.threadId}` : String(ref.uid);
  }

  function keyToRef(key) {
    const [uid, threadId] = String(key).split('#');
    return threadId ? { uid, threadId } : { uid };
  }

  // Bale opens a chat at /<route>?uid=<id>[&threadId=<id>]: /chat from the chat list, and the same chat page under the
  // other sections' routes (index bundle, route names `G`: chat, archive, flow «مجله», contacts, lightweight_chat, ai),
  // e.g. /archive?uid=… for a chat opened from the archive (owner, 2026-12-19: a channel there had no chat key, so «یادداشت
  // روی پیام» said no chat was open). The key is the uid alone, whatever the route.
  const CHAT_ROUTE = /^\/(chat|archive|flow|contacts|lightweight_chat|ai)\/?$/;
  function parseChatUrl(href) {
    let url;
    try { url = new URL(href); } catch (_) { return null; }
    if (!CHAT_ROUTE.test(url.pathname)) return null;
    const uid = url.searchParams.get('uid');
    if (!uid || !/^-?\d+$/.test(uid)) return null;
    const threadId = url.searchParams.get('threadId');
    return threadId ? { uid, threadId } : { uid };
  }

  function chatPath(ref) {
    const params = new URLSearchParams({ uid: ref.uid });
    if (ref.threadId) params.set('threadId', ref.threadId);
    return `/chat?${params.toString()}`;
  }

  // ---- The recent list: newest first, one row per chat, capped. ----

  function recordVisit(items, ref, info, now) {
    const key = keyOf(ref);
    const prev = items.find((i) => i.key === key);
    const entry = {
      key,
      uid: ref.uid,
      threadId: ref.threadId,
      name: (info && info.name) || (prev && prev.name) || '',
      avatar: (info && info.avatar) || (prev && prev.avatar) || null,
      lastVisit: now,
      visits: ((prev && prev.visits) || 0) + 1,
    };
    if (!entry.threadId) delete entry.threadId;
    return [entry, ...items.filter((i) => i.key !== key)].slice(0, MAX_ITEMS);
  }

  // Fills in a name or picture read later than the visit itself; returns the same array when nothing changed.
  function updateInfo(items, key, info) {
    const idx = items.findIndex((i) => i.key === key);
    if (idx < 0 || !info) return items;
    const cur = items[idx];
    const name = info.name || cur.name;
    const avatar = info.avatar || cur.avatar;
    if (name === cur.name && avatar === cur.avatar) return items;
    const next = items.slice();
    next[idx] = { ...cur, name, avatar };
    return next;
  }

  function removeItem(items, key) {
    return items.filter((i) => i.key !== key);
  }

  // ---- Back/forward, exactly like a browser tab's history. ----

  function emptyNav() {
    return { stack: [], pos: -1 };
  }

  // A new visit cuts off everything ahead of the current position.
  function navVisit(nav, key) {
    if (nav.stack[nav.pos] === key) return nav;
    const stack = nav.stack.slice(0, nav.pos + 1);
    stack.push(key);
    const over = Math.max(0, stack.length - MAX_STACK);
    return { stack: stack.slice(over), pos: stack.length - 1 - over };
  }

  // Returns the moved state, or null when there is nothing further in that direction.
  function navMove(nav, delta) {
    const pos = nav.pos + delta;
    if (pos < 0 || pos >= nav.stack.length) return null;
    return { stack: nav.stack, pos };
  }

  function isValidNav(nav) {
    return !!nav && Array.isArray(nav.stack) && Number.isInteger(nav.pos) && nav.pos >= -1 && nav.pos < nav.stack.length;
  }

  // ---- Filtering for the Ctrl+Q switcher. ----

  function normalize(text) {
    return String(text || '')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[‌‏‎]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function filterItems(items, query) {
    const q = normalize(query);
    if (!q) return items;
    return items.filter((i) => normalize(i.name).includes(q));
  }

  const api = {
    MAX_ITEMS, MAX_STACK,
    CHAT_ROUTE, keyOf, keyToRef, parseChatUrl, chatPath,
    recordVisit, updateInfo, removeItem,
    emptyNav, navVisit, navMove, isValidNav,
    normalize, filterItems,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BalePatch = root.BalePatch || {};
    root.BalePatch.recentChatsHistory = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
