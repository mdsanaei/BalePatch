// BalePatch — the full name of a file whose name is still cut (file-name.css lifts Bale's fixed cap;
// a name longer than the bubble's own max-width is still cut). Bale gives the name no title, so a
// hover sets one while the text overflows.
(() => {
  const BP = window.BalePatch;
  if (!BP || BP.fileName) return;
  const SEL = '.message-item a[data-prevent-context-menu-mobile] > div:not([data-prevent-context-menu-mobile]) > p[dir="auto"]:first-child';
  const st = { hovers: 0, titled: 0 };
  const onOver = (e) => {
    const t = e.target;
    const p = t && t.closest ? t.closest(SEL) : null;
    if (!p) return;
    st.hovers += 1;
    const cut = p.scrollWidth > p.clientWidth + 1;
    const name = (p.textContent || '').trim();
    if (cut && name) {
      if (p.title !== name) { p.title = name; st.titled += 1; }
      p.dataset.bpFnTitle = '1';
    } else if (p.dataset.bpFnTitle) {
      p.removeAttribute('title');
      delete p.dataset.bpFnTitle;
    }
  };
  window.addEventListener('pointerover', onOver, true);
  const stats = () => {
    const names = document.querySelectorAll(SEL);
    let cut = 0;
    let capped = 0;
    names.forEach((p) => {
      if (p.scrollWidth > p.clientWidth + 1) cut += 1;
      const mw = getComputedStyle(p).maxWidth;
      if (mw && mw !== 'none') capped += 1;
    });
    return { names: names.length, cut, capped, hovers: st.hovers, titled: st.titled };
  };
  BP.fileName = { stats };
})();
