// Feature: «بازارسال بی‌نام», a forward that does not carry the sender's name (0.5.1, owner 2026-12-09: «امکان فوروارد
// کردن پیام بدون اینکه علامت فوروارد بیفته. طراحی مینیمال»). One item in Bale's message menu: it opens Bale's own
// forward window with Bale's own «hide sender name» switch already on (forward-anon-main.js does that in the page), and
// a small pill at the window's top says so; its × turns the switch off again. Everything else is Bale's: choosing the
// chats, the caption, sending. Bale keeps the same switch, for any forward, in the small button before the chosen
// chats in its forward window.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.forwardAnonReady || !BP.messageMenu) return;
  BP.forwardAnonReady = true;

  const stats = { picks: 0, noItem: 0, pills: 0, cancels: 0 };
  function ask(cmd) {
    let out = null;
    const h = (e) => { try { out = JSON.parse(e.detail); } catch (_) { out = null; } };
    document.addEventListener('balepatch:fwanon-state', h);
    try { document.dispatchEvent(new CustomEvent('balepatch:fwanon', { detail: JSON.stringify({ cmd }) })); } finally { document.removeEventListener('balepatch:fwanon-state', h); }
    return out;
  }

  // Bale's «بازارسال» item in the open message menu (MessageMenu.tsx: an item holding an svg and a bdi title).
  function forwardItem() {
    const menu = document.querySelector('[aria-label="message-menu"]');
    if (!menu) return null;
    for (const t of menu.querySelectorAll('bdi, p')) {
      if (t.closest('[data-bp-item]')) continue;
      const s = t.textContent.replace(/\s+/g, ' ').trim();
      if (s === 'بازارسال' || s === 'هدایت' || s === 'Forward') return t;
    }
    return null;
  }

  const ICON = '<path d="M13.5 5.5 20 11.5l-6.5 6v-3.6c-4.6 0-7.6 1.4-9.5 4.6.6-4.9 3.2-8.6 9.5-9.4z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="none"/>'
    + '<circle cx="6.2" cy="6.2" r="3.2" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M4 8.4 8.4 4" stroke="currentColor" stroke-width="1.4"/>';
  BP.messageMenu.add({
    id: 'forward-anon', title: 'بازارسال بی‌نام', icon: ICON,
    // Only where Bale offers «بازارسال» itself (its items are drawn before ours).
    hidden: () => !forwardItem(),
    onPick: () => {
      stats.picks += 1;
      const t = forwardItem();
      if (!t) { stats.noItem += 1; BP.closeMenu(); BP.toast('این پیام بازارسال‌شدنی نیست'); return; }
      ask('arm');
      t.click(); // Bale's own item: opens its forward window
      watch();
    },
  });

  // The pill on Bale's forward window while the arm lasts.
  let pill = null, timer = 0;
  function dropPill() { if (pill) { pill.remove(); pill = null; } }
  function watch() {
    clearInterval(timer);
    const until = Date.now() + 125000;
    timer = setInterval(() => {
      const s = ask('status');
      const win = BP.forwardFocus && BP.forwardFocus.window ? BP.forwardFocus.window() : null;
      if (!s || !s.armed || Date.now() > until) { dropPill(); clearInterval(timer); return; }
      if (!win) { dropPill(); return; }
      if (!pill) {
        stats.pills += 1;
        pill = BP.isolate(BP.el('div', { class: 'bp-fa-pill bp-ui', dir: 'rtl', role: 'status' }, [
          BP.el('span', { class: 'bp-fa-dot' }),
          BP.el('span', { text: 'بی‌نام فرستنده' }),
          BP.el('button', { type: 'button', class: 'bp-fa-x', title: 'با نام فرستنده بفرست', 'aria-label': 'با نام فرستنده بفرست', text: '×', onclick: () => { stats.cancels += 1; ask('disarm'); dropPill(); clearInterval(timer); BP.toast('بازارسال با نام فرستنده'); } }),
        ]));
        document.body.append(pill);
      }
      const r = win.getBoundingClientRect(), pr = pill.getBoundingClientRect();
      Object.assign(pill.style, { left: Math.round(r.left + r.width / 2 - pr.width / 2) + 'px', top: Math.max(4, Math.round(r.top - pr.height - 6)) + 'px' });
    }, 150);
  }

  BP.forwardAnon = { stats: () => ({ ...stats, ...(ask('status') || {}) }) };
})();
