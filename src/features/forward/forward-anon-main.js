// BalePatch — forward without the sender's name, page side (MAIN world; 0.5.1, owner 2026-12-09: «امکان فوروارد کردن
// پیام بدون اینکه علامت فوروارد بیفته. طراحی مینیمال»).
// Bale already has this, a little hidden: in its forward window (NewForward.modal.tsx, ModalManager chunk), once a chat
// is chosen, ForwardOptionsMenu.tsx (chunk 8891) draws a small button before the chosen chats (aria-label
// "forward-options-menu") whose menu offers «پنهان کردن نام فرستنده»; the window keeps `hideSender` in its own state
// and passes it to `forwardMessages({…, hideSender})` (action Messages/ForwardMessage; the epic forwards with it).
// forward-anon.js adds «بازارسال بی‌نام» to Bale's message menu: it arms this script and clicks Bale's own «بازارسال».
// While armed, as soon as ForwardOptionsMenu is drawn its props' onChangehideSender(true) is called, so Bale's own
// switch is on and shows so in its menu. If the forward is sent without that menu having been drawn (Bale draws it only
// in the chips row) or without the switch on, the action itself gets hideSender:true (list-filter-main.js passes
// Messages/ForwardMessage through window[Symbol.for('balepatch.actionTweak')]), unless the reader opened Bale's menu
// after we set it, in which case Bale's choice stands. The arm ends when the forward is sent, when the window closes,
// or after two minutes.
// Isolated world: 'balepatch:fwanon' {cmd: arm|disarm|status} → 'balepatch:fwanon-state' (JSON).
(function () {
  'use strict';
  const KEY = Symbol.for('balepatch.fwAnon');
  if (window[KEY]) return;
  window[KEY] = true;
  const st = { arms: 0, applied: 0, patched: 0, kept: 0, userTook: 0, closed: 0, expired: 0, sent: 0, errors: 0, lastError: '' };
  let armedAt = 0, applied = false, userTook = false, seenWindow = false, goneAt = 0;
  const armed = () => armedAt > 0;
  const fail = (e) => { st.errors += 1; st.lastError = String((e && e.message) || e).slice(0, 80); };

  const fiberOf = (el) => { const k = el && Object.keys(el).find((x) => x.startsWith('__reactFiber$')); return k ? el[k] : null; };
  const OPTS = '[data-sentry-component="ForwardOptionsMenu"]';
  function optionsProps() {
    const el = document.querySelector(OPTS);
    for (let f = fiberOf(el), i = 0; f && i < 6; f = f.return, i++) {
      const p = f.memoizedProps;
      if (p && typeof p.onChangehideSender === 'function') return p;
    }
    return null;
  }
  const windowOpen = () => !!document.querySelector('[aria-label="forward-dialog-item"], ' + OPTS + ', #forward-caption-input');

  function disarm(why) {
    if (!armed()) return;
    armedAt = 0; applied = false; userTook = false; seenWindow = false; goneAt = 0;
    if (why && st[why] !== undefined) st[why] += 1;
    clearInterval(timer); timer = 0;
    tell();
  }
  let timer = 0;
  function tick() {
    try {
      if (!armed()) return;
      if (Date.now() - armedAt > 120000) { disarm('expired'); return; }
      if (windowOpen()) { seenWindow = true; goneAt = 0; }
      else if (seenWindow) { if (!goneAt) goneAt = Date.now(); else if (Date.now() - goneAt > 800) { disarm('closed'); return; } }
      if (!applied && !userTook) {
        const p = optionsProps();
        if (p) { applied = true; st.applied += 1; p.onChangehideSender(true); tell(); } // a plain useState setter in Bale's window
      }
    } catch (e) { fail(e); }
  }
  function arm() {
    armedAt = Date.now(); applied = false; userTook = false; seenWindow = false; goneAt = 0;
    st.arms += 1;
    clearInterval(timer);
    timer = setInterval(tick, 120);
    tick();
  }
  // The reader opening Bale's own options menu after we set it: their choice stands.
  window.addEventListener('pointerdown', (e) => {
    if (armed() && applied && e.isTrusted && e.target && e.target.closest && e.target.closest('[aria-label="forward-options-menu"]')) { userTook = true; st.userTook += 1; }
  }, true);

  window[Symbol.for('balepatch.actionTweak')] = (a) => {
    if (!armed() || !a || a.type !== 'Messages/ForwardMessage' || !a.payload || typeof a.payload !== 'object') return a;
    st.sent += 1;
    let out = a;
    if (a.payload.hideSender) st.kept += 1;
    else if (!userTook) { out = Object.assign({}, a, { payload: Object.assign({}, a.payload, { hideSender: true }) }); st.patched += 1; }
    setTimeout(() => disarm(null), 0);
    return out;
  };

  function tell() {
    document.dispatchEvent(new CustomEvent('balepatch:fwanon-state', { detail: JSON.stringify({ ...st, armed: armed(), applied, userTook, windowOpen: windowOpen(), options: !!document.querySelector(OPTS), hideSender: (() => { const p = optionsProps(); return p ? !!p.hideSender : null; })() }) }));
  }
  document.addEventListener('balepatch:fwanon', (e) => {
    let d = e.detail;
    try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { d = null; }
    try {
      if (d && d.cmd === 'arm') arm();
      else if (d && d.cmd === 'disarm') {
        const wasApplied = applied;
        disarm(null);
        if (wasApplied) { const p = optionsProps(); if (p) p.onChangehideSender(false); }
      }
    } catch (err) { fail(err); }
    tell();
  });
})();
