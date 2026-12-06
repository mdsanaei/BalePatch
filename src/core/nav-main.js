// Runs in the PAGE's own world (manifest "world": "MAIN"). Moves Bale to another address the way Bale's own links
// do: through react-router's navigator (push, or replace when asked) (BrowserRouter's history object, found in the NavigationContext value
// {basename, navigator, static} on any rendered element's React fiber chain). Pushing a history entry and firing
// popstate from outside does not always make Bale follow (2026-11-14: leaving a chat that way did not work on the
// real page). Nothing is read, stored or sent; it only calls navigator.push(url) or navigator.replace(url).
(function () {
  'use strict';
  if (window.__balePatchNavMain) return;
  window.__balePatchNavMain = true;

  const fiberOf = (el) => {
    for (let n = el; n && n !== document; n = n.parentNode) {
      const k = Object.keys(n).find((key) => key.startsWith('__reactFiber$'));
      if (k) return n[k];
    }
    return null;
  };
  function navigatorFrom(el) {
    for (let f = el && fiberOf(el), i = 0; f && i < 500; f = f.return, i++) {
      const v = f.memoizedProps && f.memoizedProps.value;
      if (v && v.navigator && typeof v.navigator.push === 'function' && 'static' in v) return v.navigator;
    }
    return null;
  }
  function findNavigator(from) {
    const starts = [from, document.querySelector('.message-item'), document.querySelector('[aria-label="ChatAppBar"]'),
      document.querySelector('[aria-label="dialog-item"]'), document.querySelector('[data-sentry-component="NavigationFC"]')];
    for (const el of starts) {
      const nav = el && el.nodeType === 1 && navigatorFrom(el);
      if (nav) return nav;
    }
    return null;
  }

  document.addEventListener('balepatch:navigate', (e) => {
    let msg = {};
    try { msg = JSON.parse(e.detail || '{}'); } catch (_) { /* ignore */ }
    let res = { ok: false, reason: 'no-navigator' };
    try {
      const nav = typeof msg.url === 'string' && msg.url.startsWith('/') ? findNavigator(e.target) : null;
      if (nav) { if (msg.replace && typeof nav.replace === 'function') nav.replace(msg.url); else nav.push(msg.url); res = { ok: true }; }
    } catch (_) { res = { ok: false, reason: 'error' }; }
    document.dispatchEvent(new CustomEvent('balepatch:navigate-result', { detail: JSON.stringify(res) }));
  });
})();
