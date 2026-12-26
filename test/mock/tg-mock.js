// Mock additions for src/features/telegram/ (loaded after the mock page's own script). Stands in for:
//  - Bale's select bar buttons (SelectedModeBar.tsx: IconButtons with aria-label «حذف», «پاسخ», «رونوشت», «بازارسال»);
//    clicks land in window.__mockTgBar.
//  - The folder-tab menu (DialogTabMenu.tsx, drawn by NewContextMenu: #context-menu-content > menu > items of module 662,
//    svg + bdi title; any click inside closes it). «همه» (id 0) has none, as in Bale. Clicks in __mockTabMenuClicks.
//  - Bale's video wrapper keys (VideoPlayer.tsx onKeyDown: Space, m/M/م, f/F, ↑/↓ while the wrapper has the focus);
//    handled keys in __mockVideoKeys.
//  - «پاسخ» picked in the message menu: __mockReplies. Dialogs/MarkedDialogAsRead payloads: __mockReadAll.
(function () {
  'use strict';
  window.__mockTgBar = [];
  window.__mockTabMenuClicks = [];
  window.__mockVideoKeys = [];
  window.__mockReplies = 0;
  window.__mockReadAll = [];

  const store = window.__mockStore;
  if (store) {
    const d = store.dispatch.bind(store);
    store.dispatch = (a) => { if (a && a.type === 'Dialogs/MarkedDialogAsRead') window.__mockReadAll.push(a.payload); return d(a); };
  }

  function addBarButtons() {
    const bar = document.querySelector('[data-sentry-component="SelectedModeBarFC"]');
    if (!bar || bar.querySelector('.MockTgBtn')) return;
    const count = () => document.querySelectorAll('.message-item > [role="checkbox"] > *').length;
    [['حذف', 'delete'], ['پاسخ', 'reply'], ['رونوشت', 'copy'], ['بازارسال', 'forward']].forEach(([label, kind]) => {
      if (kind === 'reply' && count() !== 1) return;
      const b = document.createElement('button');
      b.className = 'MockTgBtn'; b.setAttribute('aria-label', label); b.textContent = '·';
      b.onclick = () => { window.__mockTgBar.push(kind); if (kind === 'forward') { const f = bar.querySelector('.MockFwBtn'); if (f) f.click(); } };
      bar.append(b);
    });
  }
  new MutationObserver(() => {
    addBarButtons();
    const bar = document.querySelector('[data-sentry-component="SelectedModeBarFC"]');
    const reply = bar && bar.querySelector('.MockTgBtn[aria-label="پاسخ"]');
    const one = document.querySelectorAll('.message-item > [role="checkbox"] > *').length === 1;
    if (bar && !!reply !== one) { bar.querySelectorAll('.MockTgBtn').forEach((n) => n.remove()); addBarButtons(); }
  }).observe(document.body, { childList: true, subtree: true });

  // Folder-tab menu.
  let tabMenu = null;
  const closeTabMenu = () => { if (tabMenu) { tabMenu.remove(); tabMenu = null; } };
  document.addEventListener('contextmenu', (e) => {
    const tab = e.target.closest && e.target.closest('[data-testid="dialog-tab"]');
    if (!tab || tab.id === '0') return;
    e.preventDefault();
    closeTabMenu();
    tabMenu = document.createElement('div');
    tabMenu.setAttribute('data-sentry-component', 'NewContextMenuManager');
    tabMenu.innerHTML = '<div class="Backdrop_k1" style="position:fixed;inset:0;z-index:14"></div>' +
      '<div id="context-menu-content" style="position:fixed;z-index:15;background:#fff;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.2);padding:6px;min-width:180px">' +
      '<div role="menu" data-sentry-component="DialogTabMenuFC"></div></div>';
    const content = tabMenu.querySelector('#context-menu-content');
    content.style.left = Math.max(4, e.clientX - 180) + 'px'; content.style.top = e.clientY + 'px';
    const list = content.querySelector('[role="menu"]');
    (tab.id === '100' ? ['ویرایش پوشه', 'حذف پوشه'] : ['غیرفعال کردن پوشه']).forEach((t) => {
      const it = document.createElement('div'); it.className = 'MenuItem_x7Kq2'; it.setAttribute('data-menu-item', '');
      it.style.cssText = 'display:flex;gap:10px;align-items:center;padding:8px 10px;cursor:pointer;color:#5e6c84';
      it.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><div class="MenuContent"><bdi></bdi></div>';
      it.querySelector('bdi').textContent = t;
      it.onclick = () => window.__mockTabMenuClicks.push(t);
      list.append(it);
    });
    content.addEventListener('click', (ev) => { if (ev.target.closest('[data-bp-tg-item]')) window.__mockTabMenuClicks.push('bp:readall'); setTimeout(closeTabMenu, 0); });
    tabMenu.querySelector('.Backdrop_k1').addEventListener('click', closeTabMenu);
    document.body.append(tabMenu);
  });

  // «پاسخ» in the message menu.
  document.addEventListener('click', (e) => {
    const it = e.target.closest && e.target.closest('[aria-label="message-menu"] .MenuItem_x7Kq2');
    if (it && it.textContent.trim() === 'پاسخ') window.__mockReplies += 1;
  }, true);

  // The video wrapper's own keys, as Bale's React onKeyDown (only events that reach the wrapper).
  document.addEventListener('keydown', (e) => {
    const w = e.target && e.target.closest && e.target.closest('[data-testid="video-wrapper"]');
    if (!w) return;
    const v = w.querySelector('video');
    if (e.key === ' ') { window.__mockVideoKeys.push('space'); if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } }
    else if (['m', 'M', 'م'].includes(e.key)) { window.__mockVideoKeys.push('mute'); if (v) v.muted = !v.muted; }
    else if (['f', 'F'].includes(e.key)) window.__mockVideoKeys.push('fullscreen');
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') window.__mockVideoKeys.push(e.key);
  });
})();
