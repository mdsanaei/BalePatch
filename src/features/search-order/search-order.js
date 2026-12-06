// Feature: newest chat first among equally good search matches. The work is done in search-order-main.js (MAIN world);
// this side keeps the setting 'search.recentFirst' (on by default) and hands it over, and exposes BP.searchOrder for
// the about window, the popup's settings and the check snippet.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.searchOrder) return;

  function ask(cmd, extra) {
    let out = null;
    const on = (e) => { try { out = JSON.parse(e.detail || '{}'); } catch (_) { out = null; } };
    document.addEventListener('balepatch:searchorder-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:searchorder', { detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:searchorder-state', on);
    return out;
  }
  let on = true;
  async function load() {
    on = (await BP.storage.get('search.recentFirst', true)) !== false;
    ask('set', { on });
  }
  load();
  // The MAIN-world script may start after this one; tell it again a little later.
  setTimeout(() => ask('set', { on }), 1500);
  try {
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch['search.recentFirst']) load(); });
  } catch (_) { /* context lost */ }

  BP.searchOrder = {
    isOn: () => on,
    set: (v) => BP.storage.set('search.recentFirst', !!v),
    stats: () => ask('status') || { hooked: false, missing: true },
  };
})();
