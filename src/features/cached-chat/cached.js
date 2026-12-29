// BalePatch — the stored messages of a chat while the network is awaited (cached-main.js, page world, puts them in
// Bale's own list). Here: the setting `chat.cached` (default on) and the small line with a spinner under the messages.
(() => {
  const BP = window.BalePatch;
  if (!BP || BP.cachedChat) return;
  const { el } = BP;
  let shown = false;
  let bar = null;
  let timer = 0;
  let lifted = null;

  const ask = (msg) => {
    let out = null;
    const on = (e) => { try { out = JSON.parse(e.detail); } catch (_) { /* ignore */ } };
    document.addEventListener('balepatch:cachedchat-state', on);
    document.dispatchEvent(new CustomEvent('balepatch:cachedchat', { detail: JSON.stringify(msg) }));
    document.removeEventListener('balepatch:cachedchat-state', on);
    return out;
  };
  const setOn = (v) => ask({ cmd: 'set', on: v !== false });
  BP.storage.get('chat.cached', true).then(setOn);
  BP.storage.onChange('chat.cached', setOn);

  // Room under the last message, so the line does not lie on it; the list stays at its end when it was there.
  function lift(list) {
    if (lifted === list) return;
    unlift();
    if (!list) return;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    list.setAttribute('data-bp-cached', '');
    if (atEnd) list.scrollTop = list.scrollHeight;
    lifted = list;
  }
  function unlift() {
    if (lifted) lifted.removeAttribute('data-bp-cached');
    lifted = null;
  }
  function place() {
    const footer = document.getElementById('chat_footer');
    const main = document.querySelector('[data-sentry-component="MessagesListFC"]') || footer;
    if (!shown || !footer || !footer.getClientRects().length) { if (bar) bar.style.display = 'none'; return; }
    if (!bar) {
      bar = el('div', { class: 'bp-ui bp-cached', role: 'status' }, [el('i'), el('span')]);
      document.body.append(bar);
    }
    const text = navigator.onLine === false ? 'اینترنت وصل نیست؛ پیام‌های ذخیره‌شده' : 'در حال گرفتن پیام‌های تازه…';
    if (bar.lastChild.textContent !== text) bar.lastChild.textContent = text;
    bar.style.display = '';
    lift(document.querySelector('[data-sentry-component="RefScroller"]') || document.getElementById('msgs'));
    const f = footer.getBoundingClientRect();
    const m = main.getBoundingClientRect();
    const w = bar.offsetWidth;
    const h = bar.offsetHeight;
    const left = Math.round(m.left + (m.width - w) / 2);
    let top = Math.round(f.top - h - 8);
    // In a narrow window our chips above the message box reach the middle: sit above them.
    for (const c of document.querySelectorAll('.bp-sn-chip')) {
      const r = c.getBoundingClientRect();
      if (r.width && r.left < left + w + 6 && r.right > left - 6 && r.top < top + h && r.bottom > top) top = Math.round(r.top - h - 6);
    }
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
    bar.style.visibility = BP.covered(footer) ? 'hidden' : '';
  }
  document.addEventListener('balepatch:cachedchat-view', (e) => {
    let d = {};
    try { d = JSON.parse(e.detail); } catch (_) { /* ignore */ }
    shown = !!d.shown;
    clearInterval(timer);
    if (shown) {
      timer = setInterval(place, 250);
      place();
    } else {
      unlift();
      if (bar) bar.remove();
      bar = null;
    }
  });
  BP.cachedChat = { stats: () => ask({ cmd: 'status' }) };
})();
