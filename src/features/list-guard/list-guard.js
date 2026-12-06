// Feature: keep Bale's chat list in place (list-guard-main.js does the work in the page world; see there). This side
// hands over the setting 'ui.listGuard' (default on), lets our own scrolls of Bale's list pause the guard
// (BP.listGuard.pause(ms), used by list-keys.js and unread-filter.js), and gives its counters and the last jumps to the
// check snippet (BP.listGuard.stats()).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.listGuard) return;
  function ask(cmd, extra) {
    let out = null;
    const on = (e) => { try { out = JSON.parse(e.detail || '{}'); } catch (_) { out = null; } };
    document.addEventListener('balepatch:listguard-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:listguard', { detail: JSON.stringify({ cmd, ...(extra || {}) }) }));
    document.removeEventListener('balepatch:listguard-state', on);
    return out;
  }
  async function load() {
    const v = await BP.storage.get('ui.listGuard', true);
    ask('set', { on: v !== false });
  }
  load();
  setTimeout(load, 1500);
  try { chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch['ui.listGuard']) load(); }); } catch (_) { /* context lost */ }
  BP.listGuard = {
    pause: (ms) => { ask('pause', { ms: ms || 1500 }); },
    set: (v) => BP.storage.set('ui.listGuard', !!v),
    stats: () => ask('status') || { missing: true },
  };
})();
