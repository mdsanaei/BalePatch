// BalePatch core: shared helpers every feature uses. Runs first, on web.bale.ai only.
// Nothing here talks to the network; all data stays in chrome.storage.local of this browser.
(function () {
  'use strict';
  const BP = (window.BalePatch = window.BalePatch || {});
  if (BP.coreReady) return;
  BP.coreReady = true;

  BP.log = (...args) => console.debug('[BalePatch]', ...args);
  BP.safe = (fn) => (...args) => {
    try { return fn(...args); } catch (e) { console.error('[BalePatch]', e); return undefined; }
  };

  // ---- Storage (chrome.storage.local, private to this browser profile) ----
  // When the extension is reloaded or updated, the scripts already running in an open Bale tab lose chrome.storage
  // ("Extension context invalidated"): menus and chips still draw, but anything that saves throws. Say once that
  // the tab needs a refresh instead of failing silently (owner, 2026-11-16: the «میلادی» switch "did nothing").
  let staleTold = false;
  BP.contextLost = () => { try { return !(chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local); } catch (_) { return true; } };
  function tellStale() {
    if (staleTold) return;
    staleTold = true;
    try { BP.toast('بله‌پچ تازه شده و این صفحه هنوز نسخهٔ قبلی را دارد؛ برای ذخیره شدن تغییرها صفحهٔ بله را یک بار تازه کنید (F5).'); } catch (_) { /* no body yet */ }
  }
  // With the context lost, the promise never settles: no caller goes on as if it had read empty data or saved
  // (a «ذخیره شد» toast), and none is left with a rejection nobody catches, which Chrome lists under the extension's
  // «Errors» button as "Uncaught (in promise) Error: Extension context invalidated" (owner, 2026-11-19).
  function storageFailed(e) {
    if (BP.contextLost() || isStaleError(e)) { tellStale(); return new Promise(() => {}); }
    return Promise.reject(e);
  }
  const isStaleError = (e) => /Extension context invalidated/i.test(String((e && e.message) || e || ''));
  // Anything else in this old copy that still touches chrome.* after a reload (a listener, a message) throws the same
  // error; it is expected and harmless, so it is kept out of the console and the Errors list, and the tab is told once.
  window.addEventListener('error', (ev) => { if (isStaleError(ev.error || ev.message)) { ev.preventDefault(); tellStale(); } });
  window.addEventListener('unhandledrejection', (ev) => { if (isStaleError(ev.reason)) { ev.preventDefault(); tellStale(); } });
  BP.storage = {
    async get(key, fallback) {
      let r;
      try { r = await chrome.storage.local.get(key); } catch (e) { return storageFailed(e); }
      return r[key] === undefined ? fallback : r[key];
    },
    // Never throws synchronously, so a caller's next line (redrawing, closing a form) still runs.
    set(key, value) {
      try { return chrome.storage.local.set({ [key]: value }).catch(storageFailed); } catch (e) { return storageFailed(e); }
    },
    onChange(key, cb) {
      try {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'local' && changes[key]) cb(changes[key].newValue);
        });
      } catch (_) { /* context lost: nothing will change any more */ }
    },
  };

  // ---- URL changes inside the single-page app ----
  // A content script cannot see the page's own pushState calls, so poll cheaply and also react to popstate.
  const urlCallbacks = [];
  let lastUrl = location.href;
  BP.checkUrl = function () {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    urlCallbacks.forEach((cb) => BP.safe(cb)(lastUrl));
  };
  BP.onUrlChange = (cb) => urlCallbacks.push(cb);
  setInterval(BP.checkUrl, 250);
  window.addEventListener('popstate', () => setTimeout(BP.checkUrl, 0));
  // Chrome's Navigation API reports the page's own pushState at once, before the new page renders.
  if (window.navigation && window.navigation.addEventListener) {
    window.navigation.addEventListener('currententrychange', () => BP.checkUrl());
  }

  // Go to an address inside Bale without reloading: through Bale's own router (src/core/nav-main.js, in the page's
  // world), else by changing the history entry and firing popstate. With {replace:true} the current entry is
  // replaced instead of a new one added (how Bale closes a chat). Returns 'router' or 'popstate'.
  BP.navigate = function (url, opts) {
    const replace = !!(opts && opts.replace);
    let res = null;
    const on = (e) => { try { res = JSON.parse(e.detail || '{}'); } catch (_) { res = {}; } };
    document.addEventListener('balepatch:navigate-result', on);
    document.dispatchEvent(new CustomEvent('balepatch:navigate', { detail: JSON.stringify({ url, replace }) }));
    document.removeEventListener('balepatch:navigate-result', on);
    if (!(res && res.ok)) {
      const st = history.state;
      const idx = st && typeof st.idx === 'number' ? st.idx + (replace ? 0 : 1) : 0;
      history[replace ? 'replaceState' : 'pushState']({ usr: null, key: Math.random().toString(36).slice(2, 10), idx }, '', url);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }
    BP.checkUrl();
    return res && res.ok ? 'router' : 'popstate';
  };

  // ---- DOM changes, throttled: at once if quiet, otherwise at most every 80 ms ----
  // (Not requestAnimationFrame: it stops in background tabs, and the page must stay right there too.)
  const domCallbacks = [];
  const DOM_GAP_MS = 80;
  let lastRun = 0;
  let trailing = null;
  function runDom() {
    trailing = null;
    lastRun = Date.now();
    domCallbacks.forEach((cb) => BP.safe(cb)());
  }
  BP.onDomChange = (cb) => { domCallbacks.push(cb); BP.safe(cb)(); };

  // Whether something is drawn over `el` (Bale's full-screen photo viewer, a modal): three points along the middle
  // of its box are probed, and it counts as covered only when none of them reaches it or one of our own elements.
  // Our fixed widgets beside Bale's parts (notes strip, chips) hide while it is true. A point outside the window
  // (or a hidden tab, whose window is 0×0) is not probed; with nothing probed the answer is false.
  BP.covered = function (el, rect) {
    if (!el) return false;
    const r = rect || el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const y = r.top + r.height / 2;
    let probed = 0;
    for (const f of [0.2, 0.5, 0.8]) {
      const x = r.left + r.width * f;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (!top) continue;
      probed += 1;
      if (el.contains(top) || top.closest('.bp-ui')) return false;
    }
    return probed > 0;
  };
  // Where the chips above the message box («متن آماده», «قالب بله») go: one anchor and one side for both, so they never
  // move about (owner, 2026-11-29: they kept changing places). 0.4.45 and before took the side from the box's computed
  // direction, but Bale writes the box's inline `direction` from its text (ltr after a latin letter), so the chips jumped
  // from one end to the other while he typed; and the anchor was found by climbing while the parent stayed under 220px
  // high, so a growing box stopped the climb at another element. Now the side comes from Bale's chat footer
  // (`div#chat_footer`, FooterFC in Footer.tsx; index module 32899 `bv`), whose direction is the page's, and the anchor
  // is the widest element between the box and that footer no wider than the box + 260px (the input bar with its
  // buttons), kept per box until it leaves the page or the window's width changes. Without the footer: the old climb, the page's direction. `lo`/`hi` are the horizontal limits the chips keep within.
  const chipAnchors = new WeakMap();
  BP.chipSpot = function (box) {
    const footer = box.closest('#chat_footer');
    const kept = chipAnchors.get(box);
    let comp = kept && kept.iw === innerWidth && kept.comp.isConnected && kept.comp.contains(box) ? kept.comp : null;
    if (!comp) {
      comp = box;
      const w = box.getBoundingClientRect().width;
      for (let p = box.parentElement; p && p !== document.body && p !== footer; p = p.parentElement) {
        const r = p.getBoundingClientRect();
        if (r.width > w + 260 || (!footer && r.height > 220)) break;
        comp = p;
      }
      chipAnchors.set(box, { comp, iw: innerWidth });
    }
    const entry = chipAnchors.get(box);
    const rect = comp.getBoundingClientRect();
    // The chips float over the bottom of the message list, so they keep inside its content box: off its scrollbar
    // (owner's screenshot, 2026-11-29: «متن آماده» touched it). The list is the nearest scrolling element under a point
    // just above the anchor; kept like the anchor, looked for again while none was found.
    let sc = entry.scroller && entry.scroller.isConnected ? entry.scroller : null;
    if (!sc) {
      const x = rect.left + rect.width / 2, y = rect.top - 12;
      if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight) {
        for (const hit of document.elementsFromPoint(x, y)) {
          if (hit.closest('.bp-ui')) continue;
          for (let n = hit; n && n !== document.body; n = n.parentElement) {
            const oy = getComputedStyle(n).overflowY;
            if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 1) { sc = n; break; }
          }
          break;
        }
      }
      entry.scroller = sc;
    }
    let lo = rect.left, hi = rect.right;
    if (sc) {
      const sl = sc.getBoundingClientRect().left + sc.clientLeft;
      lo = Math.max(lo, sl);
      hi = Math.min(hi, sl + sc.clientWidth);
      if (hi - lo < 120) { lo = rect.left; hi = rect.right; } // a stray narrow scroller: ignore it
    }
    // Bale's floating buttons over the foot of the list (go to bottom, mentions, reactions, gift) stand in one column
    // at one side (owner's screenshot, 2026-12-01: «متن آماده» sat on the go-to-bottom button). The chips keep off that
    // column's whole width whether the buttons are shown or slid away, so they do not jump when one appears.
    let fabs = entry.fabs && entry.fabs.isConnected ? entry.fabs : null;
    if (!fabs && (!entry.fabsAt || Date.now() - entry.fabsAt > 2000)) { fabs = BP.fabColumn(); entry.fabs = fabs; entry.fabsAt = Date.now(); }
    let fabL = Infinity, fabR = -Infinity;
    if (fabs) {
      for (const c of fabs.children) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.width < 120) { fabL = Math.min(fabL, r.left); fabR = Math.max(fabR, r.right); }
      }
    }
    if (fabR > fabL) {
      const mid = (lo + hi) / 2;
      if ((fabL + fabR) / 2 > mid) hi = Math.min(hi, fabL - 6);
      else lo = Math.max(lo, fabR + 6);
      chipFab.avoided += 1;
    }
    const dirOf = footer || document.body || document.documentElement;
    return { comp, rect, lo, hi, rtl: getComputedStyle(dirOf).direction !== 'ltr', footer: !!footer, fab: fabR > fabL ? Math.round(fabR - fabL) : 0 };
  };
  // The column of floating buttons inside Bale's message list (MessagesList.tsx in the Chat chunk: `div.OptionContainer`,
  // no sentry marker; position absolute, flex column, pointer-events none, bottom 10px, direction rtl so its buttons sit
  // at the right). Found by that shape among the first three levels of MessagesListFC.
  const chipFab = { avoided: 0 };
  BP.fabColumn = function () {
    for (const list of document.querySelectorAll('[data-sentry-component="MessagesListFC"]')) {
      if (!list.getClientRects().length) continue;
      const walk = (n, d) => {
        for (const c of n.children) {
          if (c.matches('.bp-ui, .message-item')) continue;
          const cs = getComputedStyle(c);
          if (cs.position === 'absolute' && cs.flexDirection === 'column' && cs.pointerEvents === 'none' && c.children.length) return c;
          if (d < 3) { const f = walk(c, d + 1); if (f) return f; }
        }
        return null;
      };
      const f = walk(list, 1);
      if (f) return f;
    }
    return null;
  };
  BP.chipFabStats = () => ({ avoided: chipFab.avoided, column: !!BP.fabColumn() });
  new MutationObserver(() => {
    if (trailing) return;
    const wait = DOM_GAP_MS - (Date.now() - lastRun);
    if (wait <= 0) runDom();
    else trailing = setTimeout(runDom, wait);
  }).observe(document.documentElement, { childList: true, subtree: true });

  // ---- Small DOM builder ----
  BP.el = function (tag, props, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children || [])) if (c) node.append(c);
    return node;
  };

  // ---- Persian formatting ----
  BP.faDigits = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  BP.relTime = function (ts, now) {
    const sec = Math.max(0, Math.round(((now || Date.now()) - ts) / 1000));
    if (sec < 60) return 'همین الان';
    const min = Math.round(sec / 60);
    if (min < 60) return `${BP.faDigits(min)} دقیقه پیش`;
    const hr = Math.round(min / 60);
    if (hr < 24) return `${BP.faDigits(hr)} ساعت پیش`;
    const day = Math.round(hr / 24);
    if (day === 1) return 'دیروز';
    return `${BP.faDigits(day)} روز پیش`;
  };

  // ---- Toast ----
  let toastTimer;
  BP.toast = function (text, ms) {
    let node = document.getElementById('bp-toast');
    if (!node) {
      node = BP.el('div', { id: 'bp-toast', class: 'bp-toast', dir: 'rtl', role: 'status' });
      document.body.append(node);
    }
    node.textContent = text;
    node.classList.add('bp-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('bp-show'), ms || 1600);
  };
})();
