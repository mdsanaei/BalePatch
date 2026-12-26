// File names that chrome.downloads accepts. Chrome refuses the whole download ("Invalid filename") for some characters
// that Windows itself allows in a name; tried in Chrome 158 (2026-12-22): every invisible formatting character (Unicode
// Cf: the half-space U+200C of «زمان‌ها», the joiner inside emoji such as a family, direction marks, the soft hyphen),
// «~», control characters and noncharacters, a dot or space at the start, device names (CON) and «.lnk».
// Pure: Node (test/safe-name.test.js) and the extension frame (BalePatch.safeName).
(function (root) {
  'use strict';

  function safeName(name, max, fallback) {
    const limit = max || 180;
    let s = String(name || '')
      .replace(/\u200c/g, ' ') // the half-space parts two letters, so a space reads best in its place
      .replace(/~/g, '-')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
      .replace(/[\p{Cc}\p{Cf}\p{Noncharacter_Code_Point}]+/gu, '')
      .replace(/ {2,}/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '');
    if (/^(con|prn|aux|nul|com\d|lpt\d|clock\$|desktop\.ini|thumbs\.db)(\.|$)/i.test(s)) s = '_' + s;
    if (/\.(lnk|local|scf|url)$/i.test(s)) s += '_';
    if (s.length > limit) { // shortened in the middle, so the extension stays
      const ext = (/\.[^.\s]{1,10}$/.exec(s) || [''])[0];
      s = s.slice(0, limit - ext.length).replace(/[\ud800-\udbff]$/, '').replace(/[.\s]+$/, '') + ext;
    }
    return s || fallback || 'BalePatch';
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { safeName };
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.safeName = safeName; }
})(typeof window !== 'undefined' ? window : null);
