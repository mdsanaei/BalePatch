// Shared by the background worker and the page notice: the once-a-day check for a newer release on GitHub.
// The only network request the extension makes is the GET in fetchLatest(); it carries no user data.
(function (root) {
  const DAY = 24 * 60 * 60 * 1000;
  const KEY = 'update.state';

  // "v0.4.10" or "0.4.10" -> [0, 4, 10]; anything else -> null.
  function parse(v) {
    const m = /^v?(\d+(?:\.\d+)*)$/.exec(String(v || '').trim());
    return m ? m[1].split('.').map(Number) : null;
  }

  // >0 when a is newer than b, <0 when older, 0 when equal or either is unreadable.
  function compare(a, b) {
    const x = parse(a), y = parse(b);
    if (!x || !y) return 0;
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  // Should the page show the notice now? state: {latest, snoozeUntil, skipped}
  function shouldShow(state, current, now) {
    if (!state || !state.latest) return false;
    if (compare(state.latest, current) <= 0) return false;
    if (state.skipped && compare(state.skipped, state.latest) === 0) return false;
    if (state.snoozeUntil && now < state.snoozeUntil) return false;
    return true;
  }

  function due(state, now) {
    return !state || !state.checkedAt || now - state.checkedAt >= DAY || now < state.checkedAt;
  }

  async function fetchLatest(repo, fetchImpl) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 10000) : null;
    try {
      const r = await (fetchImpl || fetch)('https://api.github.com/repos/' + repo + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        credentials: 'omit',
        cache: 'no-store',
        signal: ctl ? ctl.signal : undefined,
      });
      if (!r.ok) return null;
      const j = await r.json();
      return parse(j.tag_name) ? String(j.tag_name).replace(/^v/, '') : null;
    } catch (e) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  root.PatchUpdate = { KEY, DAY, parse, compare, shouldShow, due, fetchLatest };
  if (typeof module === 'object' && module.exports) module.exports = root.PatchUpdate;
})(typeof self !== 'undefined' ? self : globalThis);
