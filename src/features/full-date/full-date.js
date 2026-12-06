// Feature: the full date on Bale's date labels in a chat. Bale writes «۶ آبان» both on the floating label at the top of
// the message list (FloatingDate in DateDivider.tsx, shown while scrolling) and on the day dividers between messages.
// This shows instead «پنج‌شنبه ۶ آبان ۱۴۰۵ (۱۲ روز پیش) - 13 September 2026 - ۲۵ رجب ۱۴۴۸».
// Nothing is inserted into Bale's DOM: the label's <p> gets data-bp-full and CSS draws it with ::after, hiding Bale's text.
// The date is taken from the messages themselves (data-date, ms): for a divider, the first message after it; for the
// floating label, the oldest visible message, as Bale does (updateFloatingDate in MessagesList.new.tsx). A date whose
// Shamsi day does not match the number in Bale's label is not used, so a wrong guess leaves Bale's own text.
// Settings: 'ui.fullDate' (on by default) and 'ui.hijriOffset' (days added to the lunar date, −2…+2).
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || !BP.fullDate || BP.fullDateReady) return;
  BP.fullDateReady = true;
  const F = BP.fullDate;
  const MSG = '.message-item[data-date]';
  const FLOAT = '[data-sentry-component="FloatingDate"] > p';
  let on = true, offset = 0, labelClass = null;
  const stats = { floating: 0, dividers: 0, drawn: 0, mismatch: 0, noDate: 0 };

  const todayKey = () => { const d = new Date(); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); };
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  function scrollerOf(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return n;
    }
    return null;
  }
  const dateOf = (m) => Number(m.getAttribute('data-date')) || null;

  // The day dividers: <p> with the floating label's own class (learned from it), else a lone <p> in the message list
  // whose text looks like Bale's day label.
  function dividers(msgs) {
    if (labelClass) return [...document.querySelectorAll('p.' + CSS.escape(labelClass))].filter((p) => !p.closest('[data-sentry-component="FloatingDate"]'));
    const first = msgs[0];
    const list = first && first.parentElement ? first.parentElement.closest('div') : null;
    if (!list) return [];
    return [...list.querySelectorAll('div > p')].filter((p) => p.parentElement.children.length === 1 && !p.closest('.message-item')
      && F.isLabel(p.textContent));
  }
  // First message after a divider, in document order.
  function dateAfter(p, msgs) {
    const host = p.parentElement;
    for (const m of msgs) if (host.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING) return dateOf(m);
    return null;
  }
  // Oldest visible message whose day fits the label (Bale shows the oldest visible one's day).
  function dateFloating(p, msgs) {
    const first = msgs[0];
    const sc = first ? scrollerOf(first) : null;
    if (!sc) return null;
    const b = sc.getBoundingClientRect();
    const seen = msgs.filter((m) => { const r = m.getBoundingClientRect(); return r.height > 0 && r.bottom > b.top && r.top < b.bottom; }).map(dateOf).filter(Boolean).sort((x, y) => x - y);
    return seen.find((d) => F.fits(d, p.textContent)) || null;
  }

  function clear(p) {
    if (!p.hasAttribute('data-bp-full')) return;
    p.removeAttribute('data-bp-full'); p.removeAttribute('data-bp-src'); p.style.removeProperty('--bp-fs');
  }
  function draw(p, date) {
    const src = p.textContent || '';
    if (!F.isLabel(src)) { clear(p); return; }
    if (!date || !F.fits(date, src)) { if (date) stats.mismatch += 1; else stats.noDate += 1; clear(p); return; }
    if (!p.style.getPropertyValue('--bp-fs')) p.style.setProperty('--bp-fs', getComputedStyle(p).fontSize);
    const label = F.format(date, Date.now(), { hijriOffset: offset });
    if (p.getAttribute('data-bp-full') !== label) p.setAttribute('data-bp-full', label);
    p.setAttribute('data-bp-src', src + '|' + todayKey());
    stats.drawn += 1;
  }
  const fresh = (p) => p.getAttribute('data-bp-src') === (p.textContent || '') + '|' + todayKey();

  function refresh() {
    const floats = [...document.querySelectorAll(FLOAT)];
    if (!on) { document.querySelectorAll('p[data-bp-full]').forEach(clear); return; }
    const msgs = [...document.querySelectorAll(MSG)];
    if (!labelClass && floats[0] && floats[0].classList.length) labelClass = floats[0].classList[0];
    if (!msgs.length) return;
    stats.floating = floats.length;
    for (const p of floats) if (!fresh(p)) draw(p, dateFloating(p, msgs));
    const divs = dividers(msgs);
    stats.dividers = divs.length;
    for (const p of divs) if (!fresh(p) && visible(p.parentElement)) draw(p, dateAfter(p, msgs));
    watchFloating(floats);
  }

  // The floating label's text changes while scrolling: redraw at once, not on the throttled DOM watcher.
  const watched = new WeakSet();
  const floatObs = new MutationObserver((recs) => {
    if (!on) return;
    const ps = new Set(recs.map((r) => (r.target.nodeType === 1 ? r.target : r.target.parentElement)).map((n) => n && n.closest('[data-sentry-component="FloatingDate"]')).filter(Boolean).map((w) => w.querySelector('p')).filter(Boolean));
    if (!ps.size) return;
    const msgs = [...document.querySelectorAll(MSG)];
    for (const p of ps) if (!fresh(p)) draw(p, dateFloating(p, msgs));
  });
  function watchFloating(floats) {
    for (const p of floats) {
      const w = p.parentElement;
      if (watched.has(w)) continue;
      watched.add(w);
      floatObs.observe(w, { childList: true, characterData: true, subtree: true });
    }
  }

  async function load() {
    on = (await BP.storage.get('ui.fullDate', true)) !== false;
    const o = Number(await BP.storage.get('ui.hijriOffset', 0));
    offset = Number.isFinite(o) ? Math.max(-2, Math.min(2, Math.round(o))) : 0;
    document.querySelectorAll('p[data-bp-full]').forEach((p) => p.removeAttribute('data-bp-src'));
    refresh();
  }
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch['ui.fullDate'] || ch['ui.hijriOffset'])) load(); });
  }
  load().then(() => BP.onDomChange(refresh));

  BP.fullDateFeature = {
    stats: () => ({ ...stats, on, offset, labelClass: !!labelClass }),
    isOn: () => on,
    set: (v) => BP.storage.set('ui.fullDate', !!v),
    offset: () => offset,
    setOffset: (n) => BP.storage.set('ui.hijriOffset', Math.max(-2, Math.min(2, Math.round(Number(n) || 0)))),
  };
})();
