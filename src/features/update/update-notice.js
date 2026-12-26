// Page notice for a new release. It asks the background worker (never the network) {type: 'patch-update'} once per page
// view, a few seconds after load, and again when the tab becomes visible after 6+ hours. The reply is
// {show, current, latest, page}; «دریافت» opens page + '#update' in a new tab, «بعداً» sends 'patch-update-later' (hidden
// for 3 days), ✕ sends 'patch-update-skip' (this version never again). The toast is our own DOM, follows the host
// page's light or dark background, never takes focus, and keeps keyboard and mouse events away from the host's handlers.
(function () {
  'use strict';
  if (window !== window.top) return;
  const BP = (window.BalePatch = window.BalePatch || {});
  if (BP.updateNoticeReady) return;
  BP.updateNoticeReady = true;
  const NAME = 'بله‌پچ';
  const P = 'bp-update';
  const ASK_DELAY = 5000;
  const RE_ASK = 6 * 3600 * 1000;
  const PAGE_PREFIX = 'https://mdsanaei.github.io/';
  const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#00b894"/><text x="32" y="42.5" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="29" fill="#fff">BP</text></svg>';
  const X_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  let node = null;
  let dismissed = false;
  let lastAsk = 0;
  let started = false;

  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace(/\./g, '٫');

  function send(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; if (cb) cb(r); });
    } catch (_) { if (cb) cb(null); }
  }

  // Light or dark by the page's own background under the toast's corner (then body, html, then the system scheme).
  function parseRgb(s) {
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?/.exec(s || '');
    if (!m) return null;
    let a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (m[4] && m[4].endsWith('%')) a /= 100;
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  function hostIsDark() {
    const tryEl = (el) => {
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (node && node.contains(n)) continue;
        const c = parseRgb(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0.5) return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 128;
      }
      return null;
    };
    try {
      const x = Math.max(0, window.innerWidth - 40), y = Math.max(0, window.innerHeight - 30);
      for (const el of document.elementsFromPoint(x, y)) {
        if (node && node.contains(el)) continue;
        const r = tryEl(el);
        if (r !== null) return r;
        break;
      }
      for (const el of [document.body, document.documentElement]) { const r = el && tryEl(el); if (r !== null) return r; }
    } catch (_) { /* fall through */ }
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme() { if (node) node.classList.toggle(P + '-dark', hostIsDark()); }

  function hide() { if (node) { node.remove(); node = null; } }

  function openPage(page) {
    if (typeof page === 'string' && page.startsWith(PAGE_PREFIX)) {
      try { window.open(page + '#update', '_blank', 'noopener'); } catch (_) { /* popup blocked */ }
    }
  }

  function btn(cls, text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = P + '-' + cls;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function show(r) {
    if (node) return;
    if (BP.updateDot) return; // BalePatch's about.js shows a red dot and the steps instead (owner, 2026-12-19)
    const el = document.createElement('div');
    el.className = P + '-upd';
    el.setAttribute('role', 'status');
    el.setAttribute('dir', 'rtl');
    el.setAttribute('lang', 'fa');
    const mk = document.createElement('div');
    mk.className = P + '-mk';
    mk.innerHTML = MARK;
    const body = document.createElement('div');
    body.className = P + '-tb';
    const t1 = document.createElement('div');
    t1.className = P + '-t1';
    t1.textContent = 'نسخهٔ تازهٔ ' + NAME + ' آمده (' + fa(r.latest) + ')';
    const t2 = document.createElement('div');
    t2.className = P + '-t2';
    t2.textContent = 'نسخهٔ شما ' + fa(r.current) + ' است.';
    const acts = document.createElement('div');
    acts.className = P + '-ta';
    acts.append(
      btn('go', 'دریافت', () => { dismissed = true; openPage(r.page); hide(); }),
      btn('later', 'بعداً', () => { dismissed = true; send({ type: 'patch-update-later' }); hide(); })
    );
    body.append(t1, t2, acts);
    const x = document.createElement('button');
    x.type = 'button';
    x.className = P + '-x';
    x.title = 'این نسخه را نشان نده';
    x.setAttribute('aria-label', 'این نسخه را نشان نده');
    x.innerHTML = X_ICON;
    x.addEventListener('click', () => { dismissed = true; send({ type: 'patch-update-skip' }); hide(); });
    el.append(mk, body, x);
    // Keep the host page's key and mouse handlers out of this box, and never move focus onto it by clicking.
    for (const t of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      el.addEventListener(t, (e) => e.stopPropagation());
    }
    el.addEventListener('mousedown', (e) => e.preventDefault());
    node = el;
    document.documentElement.appendChild(el);
    applyTheme();
  }

  function ask() {
    lastAsk = Date.now();
    send({ type: 'patch-update' }, (r) => {
      if (dismissed || node || !r || r.show !== true || !r.latest || !r.current) return;
      show({ current: String(r.current).slice(0, 24), latest: String(r.latest).slice(0, 24), page: r.page });
    });
  }

  function start() {
    if (started) return;
    started = true;
    setTimeout(() => {
      ask();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && !dismissed && !node && Date.now() - lastAsk >= RE_ASK) ask();
      });
    }, ASK_DELAY);
    // Follow the host's theme while the toast is up.
    let t = null;
    const later = () => { if (node && !t) t = setTimeout(() => { t = null; applyTheme(); }, 400); };
    new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode', 'data-color-scheme'] });
    if (document.body) new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', later); } catch (_) { /* old engine */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
