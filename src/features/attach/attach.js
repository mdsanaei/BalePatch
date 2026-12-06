// Feature: several files from «+ → فایل» (owner, 2026-12-01: «اگر دکمه + و بعد گزینه «فایل» را بزنم، در پنجره‌ای که باز
// میشه فقط 1 فایل رو می‌تونم انتخاب کنم»).
// Bale already allows it (build of 2026-12-01, chunk 1618 Attachment.tsx): the composer's «+» menu has ONE hidden
// `input type=file multiple` (id from useId, re-created after each pick); «رسانه» sets its accept to "image/*, video/*"
// and «فایل» to "" and both click it; onChange opens the Attachment window with the whole FileList, which takes many
// files. In Windows' open window a plain click picks one file; several need Ctrl+click, Shift+click or Ctrl+A. So this
// only (1) puts `multiple` back on that input should a build ever drop it, and (2) after a pick of one file through it,
// the first three times, says in a toast how to pick several. Counters for the check snippet: BP.attach.stats().
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.attach) return;
  const st = { dialogs: 0, picks: 0, single: 0, multi: 0, maxFiles: 0, fixed: 0, tips: 0 };
  // Bale's attach input: a hidden file input in the chat footer (or anywhere with Bale's two accept values), not ours.
  const isAttach = (el) => el instanceof HTMLInputElement && el.type === 'file' && !el.closest('.bp-ui') && (el.accept === '' || el.accept.replace(/\s/g, '') === 'image/*,video/*') && el.hidden;
  function fix(el) {
    if (isAttach(el) && !el.multiple) { el.multiple = true; st.fixed += 1; }
  }
  // Bale clicks the input from its menu item: the click passes here first.
  window.addEventListener('click', (e) => { if (isAttach(e.target)) { st.dialogs += 1; fix(e.target); } }, true);
  window.addEventListener('change', async (e) => {
    const el = e.target;
    if (!isAttach(el) || !el.files) return;
    const n = el.files.length;
    if (!n) return;
    st.picks += 1;
    st.maxFiles = Math.max(st.maxFiles, n);
    if (n > 1) { st.multi += 1; return; }
    st.single += 1;
    const shown = Number(await BP.storage.get('attach.tips', 0)) || 0;
    if (shown >= 3) return;
    BP.storage.set('attach.tips', shown + 1);
    st.tips += 1;
    setTimeout(() => BP.toast('برای فرستادن چند فایل با هم: در پنجرهٔ انتخاب فایل، Ctrl را نگه دارید و روی هر فایل کلیک کنید (یا Ctrl+A برای همه)', 7000), 600);
  }, true);
  BP.attach = {
    stats: () => {
      const inputs = [...document.querySelectorAll('input[type="file"]')].filter(isAttach);
      return Object.assign({ inputs: inputs.length, multiple: inputs.filter((i) => i.multiple).length }, st);
    },
  };
})();
