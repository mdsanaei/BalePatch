// Feature: a roomier chat list (0.5.1, owner 2026-12-09).
// 1. «بایگانی» in the rail: for an account with archived chats, Bale draws an archive row at the top of the chat list
//    (DialogsHeader.tsx, the Virtuoso header of the list), a whole row of the list. With `archive.rail` on (default) that
//    row is left out (list-filter-main.js turns its `shouldShowArchiveDialog` off) and a rail button opens Bale's own
//    archive page (/archive, the address Bale's row goes to), pressed again it goes back to the chat list. A green dot on
//    it says an archived chat that is not muted has unread messages (data-main.js 'archive').
// 2. Bale's ads hidden, with `ads.hide` (default off, no button: owner's wish): the ad rows of the chat list (DialogAd
//    items in ScrollableDialogs' data, and DialogHeaderAd under the archive row) are left out by list-filter-main.js;
//    the sponsored message at the foot of a channel (MessagesList.utils.tsx createSponsoredMessageItem, an InView
//    wrapper whose props reach the DOM, around SponsoredMessageFC) and Bale's banner ads are hidden by list-tidy.css
//    while html carries data-bp-noads. A hidden ad is never in view, so Bale counts no view of it.
(function () {
  'use strict';
  const BP = window.BalePatch;
  if (!BP || BP.listTidyReady) return;
  BP.listTidyReady = true;

  const opts = { hideAds: false, archiveRail: true };
  const stats = { sent: 0, opens: 0, backs: 0 };
  function listFilter(cmd, extra) {
    let out = null;
    const h = (e) => { try { out = JSON.parse(e.detail); } catch (_) { out = null; } };
    document.addEventListener('balepatch:listfilter-state', h);
    try { document.dispatchEvent(new CustomEvent('balepatch:listfilter', { detail: JSON.stringify({ cmd, ...(extra || {}) }) })); } finally { document.removeEventListener('balepatch:listfilter-state', h); }
    return out;
  }
  function send() {
    stats.sent += 1;
    listFilter('opts', { hideAds: opts.hideAds, archiveRail: opts.archiveRail });
    if (opts.hideAds) document.documentElement.setAttribute('data-bp-noads', '');
    else document.documentElement.removeAttribute('data-bp-noads');
    refresh();
  }

  // ---- the archive button ----
  // Shown when the setting is on and the account has an archive: Bale's own header said so (list-filter's archiveRow,
  // which also counts hidden stories, kept on Bale's archive page), else folder 11 holds chats.
  let info = { total: 0, unread: 0 };
  let hasArchive = false;
  function refresh() {
    const r = BP.data('archive');
    if (r && r.ok) info = r;
    const lf = listFilter('status');
    hasArchive = !!(lf && lf.archiveRow) || info.total > 0 || isOpen();
    if (!!BP.railElement('archive') !== (opts.archiveRail && hasArchive)) BP.railRender();
    if (BP.markRail) BP.markRail();
  }
  const isOpen = () => /^\/archive(\/|$)/.test(location.pathname);
  function go() {
    if (isOpen()) { stats.backs += 1; BP.navigate('/chat' + location.search); }
    else { stats.opens += 1; BP.navigate('/archive' + location.search); }
    setTimeout(() => { if (BP.markRail) BP.markRail(); }, 80);
  }
  const ICON = '<path d="M4 7.2h16v11.3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-linejoin="round"/>'
    + '<rect x="2.8" y="3.4" width="18.4" height="3.8" rx="1.2" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none"/>'
    + '<path d="M12 10.3v6.2M9.4 14l2.6 2.6 2.6-2.6" stroke="var(--bi-color, currentColor)" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  if (BP.railButton) BP.railButton({ id: 'archive', order: 92.5, group: 'chats', bottom: true, title: 'بایگانی', label: 'بایگانی', icon: ICON,
    hidden: () => !opts.archiveRail || !hasArchive, isOn: isOpen, badge: () => info.unread > 0 && !isOpen(),
    tip: () => (isOpen() ? 'بایگانی باز است. زدن دوباره به فهرست گفت‌وگوها برمی‌گردد.'
      : `گفت‌وگوهای بایگانی‌شده را باز می‌کند${info.total ? ` (${BP.faDigits(info.total)} گفت‌وگو${info.unread ? '، ' + BP.faDigits(info.unread) + ' با پیام ناخوانده' : ''})` : ''}. ردیف بایگانی بالای فهرست به این دکمه آمده است.`),
    onClick: go });

  Promise.all([BP.storage.get('ads.hide', false), BP.storage.get('archive.rail', true)]).then(([ads, rail]) => {
    opts.hideAds = !!ads;
    opts.archiveRail = rail !== false;
    send();
  });
  BP.storage.onChange('ads.hide', (v) => { opts.hideAds = !!v; send(); });
  BP.storage.onChange('archive.rail', (v) => { opts.archiveRail = v !== false; send(); });
  BP.onDataChange(() => BP.safe(refresh)());
  BP.onUrlChange(() => { setTimeout(() => BP.safe(refresh)(), 60); });
  // The list mounts after this script on a fresh load; look again a few times while it is being drawn.
  [800, 2500, 6000].forEach((ms) => setTimeout(() => BP.safe(refresh)(), ms));

  BP.listTidy = {
    stats: () => {
      const lf = listFilter('status') || {};
      return { ...stats, hideAds: opts.hideAds, archiveRail: opts.archiveRail, hasArchive, total: info.total, unread: info.unread, archiveRow: lf.archiveRow, adsHidden: lf.adsHidden || 0, headerDropped: lf.headerDropped || 0, sponsoredNow: document.querySelectorAll('[data-sentry-component="createSponsoredMessageItem"], [data-sentry-component="SponsoredMessageFC"], [data-sentry-component="SponsoredMessageWithImageFC"]').length, button: !!BP.railElement('archive') };
    },
  };
})();
