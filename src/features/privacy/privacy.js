// Feature: privacy mode (Alt+H, again to turn it off) — blurs names, pictures and messages so someone looking at the
// screen cannot read them; whatever the mouse is over shows clearly. A pill at the bottom says it is on.
// Stays on across reloads ('privacy.on' in chrome.storage.local); also switchable from the extension's popup.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.privacyReady) return;
  BP.privacyReady = true;

  const KEY = 'privacy.on';
  let on = false;
  let pill = null;

  function apply(next, announce) {
    on = !!next;
    document.documentElement.toggleAttribute('data-bp-private', on);
    if (on && !pill) {
      pill = BP.isolate(BP.el('button', { class: 'bp-private-pill bp-ui', type: 'button', dir: 'rtl', title: 'برای خاموش کردن بزنید (Alt+H)' }, [
        BP.el('span', { class: 'bp-private-dot' }), BP.el('span', { text: 'حالت محرمانه · Alt+H' }),
      ]));
      pill.addEventListener('click', () => set(false));
      document.body.append(pill);
    } else if (!on && pill) { pill.remove(); pill = null; }
    if (BP.markRail) BP.markRail();
    if (announce) BP.toast(on ? 'حالت محرمانه روشن شد؛ نشانگر را روی هر چیز ببرید تا دیده شود' : 'حالت محرمانه خاموش شد');
  }
  function set(next) { apply(next, true); BP.storage.set(KEY, on); }

  BP.storage.get(KEY, false).then((v) => apply(v, false));
  BP.storage.onChange(KEY, (v) => { if (!!v !== on) apply(v, false); });
  window.addEventListener('keydown', (e) => {
    if (BP.altKey(e, 'KeyH')) { e.preventDefault(); e.stopPropagation(); set(!on); }
  }, true);

  // A button at the rail's foot too (order 92, in the first group with «حالت کار» and «ناخوانده»), green while on.
  const RAIL_ICON = '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-linejoin="round"/>'
    + '<circle cx="12" cy="12" r="2.6" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/>'
    + '<path d="M4.5 19.5l15-15" stroke="var(--bi-color, currentColor)" stroke-width="1.7" stroke-linecap="round"/>';
  if (BP.railButton) BP.railButton({ id: 'privacy', order: 92, group: 'view', bottom: true, title: 'حالت محرمانه', label: 'محرمانه', icon: RAIL_ICON, keys: 'Alt+H', isOn: () => on,
    tip: () => (on ? 'روشن است: نام‌ها، عکس‌ها و پیام‌ها مات‌اند و هر چه نشانگر رویش برود دیده می‌شود. زدن دوباره خاموشش می‌کند.' : 'نام‌ها، عکس‌ها و پیام‌ها را مات می‌کند تا کسی که به صفحه نگاه می‌کند نتواند بخواند.'),
    onClick: () => set(!on) });

  BP.privacy = { set, isOn: () => on };
})();
