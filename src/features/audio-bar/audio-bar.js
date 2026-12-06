// Keeps the audio bar's speed (audio-main.js, MAIN world) in chrome.storage.local as `audio.prefs` = {speed, last}.
// Bale keeps its own speed too, but on load accepts only 0.5, 1, 1.5 or 2; a speed such as 1.25 is put back from here.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.audioBar) return;
  const KEY = 'audio.prefs';
  let prefs = { speed: 0, last: 0 };
  const send = () => document.dispatchEvent(new CustomEvent('balepatch:audio', { detail: JSON.stringify({ cmd: 'prefs', speed: prefs.speed, last: prefs.last }) }));
  BP.storage.get(KEY, null).then((v) => { if (v && typeof v === 'object') prefs = { speed: Number(v.speed) || 0, last: Number(v.last) || 0 }; send(); });
  document.addEventListener('balepatch:audio-ask', () => send());
  document.addEventListener('balepatch:audio-save', (e) => {
    let d = null;
    try { d = JSON.parse(e.detail || '{}'); } catch (_) { return; }
    if (!d || !(Number(d.speed) > 0)) return;
    prefs = { speed: Number(d.speed), last: Number(d.last) || prefs.last };
    BP.storage.set(KEY, prefs);
  });
  BP.audioBar = {
    stats() {
      let s = null;
      const on = (e) => { try { s = JSON.parse(e.detail || '{}'); } catch (_) { s = null; } };
      document.addEventListener('balepatch:audiobar-state', on);
      document.dispatchEvent(new CustomEvent('balepatch:audiobar'));
      document.removeEventListener('balepatch:audiobar-state', on);
      return s;
    },
  };
})();
