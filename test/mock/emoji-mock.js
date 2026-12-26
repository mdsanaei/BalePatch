// The mock's emoji panel, shaped like Bale's (build of 2026-12-01). EmojiIcon.tsx: `[aria-label="emoji-icon"]` whose
// React props hold onMouseEnter (Large screens: the panel opens on hover), which after 200 ms pushes the dummy history
// entry {isDummy:true, what:"EMOJI_PANEL"} and opens Picker.tsx `div[data-testid="picker-panel"]` (hidden + inert when
// closed from 992px up; below that onClick and visibility:hidden, see apply()); a popstate on that entry closes it (MainRoutes). The emoji tab is emoji-mart v5: `<em-emoji-picker>` with an
// open shadow root holding nav, `input[type=search].search` and `.scroll > .category > .row > button[aria-label]`; its
// search box handles ←↑→↓ (moving `pos`, marking `aria-selected`) and Enter (onEmojiSelect) only while it gets the keys.
// onEmojiSelect (Picker.tsx `ex`): insert at the selection when it is inside #editable-message-text, else at its end.
// Counters: __mockEmojiOpens, __mockEmojiInserted (list), __mockEmojiCloses.
(function () {
  const DATA = [
    // Bale's first category is the recent emoji («اموجی‌های اخیر», emoji-mart's frequent); three rows here, so the later
    // categories start out of view.
    ['frequent', [...'🙂🙃😉😊😇🥰😘😗😙😚😋😛😜🤪😝🤑🤗🤭🤫🤐🤨😐😑😶'].map((em) => [em, 'recent'])],
    ['people', [['😀', 'grinning'], ['😂', 'joy خنده'], ['😍', 'heart eyes قلب چشم'], ['😎', 'sunglasses'], ['🤔', 'thinking'], ['😢', 'cry'], ['😡', 'rage'], ['👍', 'thumbs up'], ['👎', 'thumbs down'], ['🙏', 'pray'], ['👏', 'clap'], ['💪', 'muscle']]],
    ['nature', [['🌹', 'rose'], ['🌳', 'tree'], ['🐱', 'cat'], ['🐶', 'dog'], ['☀️', 'sun'], ['🌙', 'moon'], ['⭐', 'star'], ['🔥', 'fire'], ['🌈', 'rainbow']]],
    ['symbols', [['❤️', 'red heart قلب قرمز'], ['💔', 'broken heart قلب شکسته'], ['✅', 'check mark'], ['❌', 'cross mark'], ['⚠️', 'warning'], ['💯', 'hundred'], ['🎉', 'party'], ['🎁', 'gift'], ['📌', 'pin'], ['📎', 'paperclip'], ['✏️', 'pencil']]],
  ];
  // Names carry Persian words too, as Bale's emoji-data.json keywords do (1587 of 1846 emoji, 2026-12-09).
  const PER = 8;
  window.__mockEmojiOpens = 0; window.__mockEmojiInserted = []; window.__mockEmojiCloses = 0;

  // Like emoji-mart v5 in Bale: right to left (Bale's PickerWrapper is direction:rtl and emoji-mart gets dir rtl), tabs
  // in nav#nav marking the current category with aria-selected, rows `.flex.row[data-index]` inside `.category[data-id]`,
  // navigate() ported from emoji-mart (moves by index, so ArrowRight goes to the next emoji, which is on the left; ↑ on
  // row 0 goes to its first emoji, then to none), and like Preact a new position takes effect only at the next render
  // (a microtask), so two keys sent in one go both read the old position.
  class Picker extends HTMLElement {
    constructor() {
      super();
      const r = this.attachShadow({ mode: 'open' });
      // Bale's layout (searchPosition "static"): section#root (position:relative, a flex column) > nav#nav, then
      // .scroll (not positioned, overflow-y:auto) > div > [div > (.spacer, .flex > .search > input), categories], so the
      // search box scrolls away with the list.
      r.innerHTML = '<style>:host{display:block;width:360px;height:300px;font-family:sans-serif;direction:rtl;--em-rgb-background:255,255,255;--padding:12px}#root{position:relative;display:flex;flex-direction:column;height:100%;background:#fff}.scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 12px}.spacer{height:10px}.row{display:flex}button{width:44px;height:44px;font-size:26px;border:0;background:none;border-radius:8px}button[aria-selected]{background:rgba(0,0,0,.06)}.sticky{font-size:12px;color:#888;padding:4px;position:sticky;top:-1px;background:rgba(255,255,255,.9);z-index:1}nav{display:flex;gap:4px}nav button{font-size:13px;width:auto;padding:0 8px}input{width:100%;box-sizing:border-box;height:32px}input:focus{outline:none;box-shadow:inset 0 0 0 1px #00b894}</style>'
        + '<section id="root"><nav id="nav" dir="rtl"></nav><div class="scroll flex-grow padding-lr"><div style="width:100%;height:100%"><div><div class="spacer"></div><div class="flex flex-middle"><div class="search relative flex-grow"><input type="search" placeholder="Search"></div></div></div><div class="cats"></div></div></div></section>';
      this.pos = [-1, -1];
      this.cat = DATA[0][0];
      this.search = r.querySelector('input');
      this.scroll = r.querySelector('.scroll');
      this.cats = r.querySelector('.cats');
      this.nav = r.querySelector('nav');
      this.search.addEventListener('input', () => { this.pos = [-1, -1]; this.draw(); });
      this.search.addEventListener('keydown', (e) => this.keys(e));
      // Like emoji-mart, a row's emoji are drawn only once an observer has seen the row near the view (visibleRows,
      // updated asynchronously), and a hover sets the position unless a key moved it in the last 100 ms.
      this.vis = { 0: true, 1: true, 2: true, 3: true, 4: true };
      this.scroll.addEventListener('scroll', () => this.observe());
      this.draw();
    }
    list() {
      const q = this.search.value.trim().toLowerCase();
      return DATA.map(([c, items]) => [c, q ? items.filter(([, n]) => n.includes(q)) : items]).filter(([, i]) => i.length);
    }
    observe() {
      clearTimeout(this.obsT);
      this.obsT = setTimeout(() => {
        const sr = this.scroll.getBoundingClientRect();
        const vis = {};
        this.cats.querySelectorAll('[data-index]').forEach((rw) => { const r = rw.getBoundingClientRect(); if (r.bottom > sr.top - 50 && r.top < sr.bottom + 50) vis[rw.dataset.index] = true; });
        if (JSON.stringify(vis) !== JSON.stringify(this.vis)) { this.vis = vis; this.draw(true); }
      }, 40);
    }
    rows() { const out = []; this.list().forEach(([, items]) => { for (let i = 0; i < items.length; i += PER) out.push(items.slice(i, i + PER)); }); return out; }
    draw(noScroll) {
      const q = this.search.value.trim();
      this.nav.innerHTML = '';
      DATA.forEach(([c]) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.setAttribute('aria-label', c);
        if (!q && c === this.cat) b.setAttribute('aria-selected', 'true');
        b.onmousedown = (e) => e.preventDefault();
        b.onclick = () => { this.cat = c; window.__mockEmojiTabClicks = (window.__mockEmojiTabClicks || 0) + 1; this.draw(); const el = this.shadowRoot.querySelector(`.category[data-id="${c}"]`); if (el) this.scroll.scrollTop += el.getBoundingClientRect().top - this.scroll.getBoundingClientRect().top; };
        this.nav.append(b);
      });
      this.cats.innerHTML = '';
      let ri = 0;
      this.list().forEach(([c, items]) => {
        const cat = document.createElement('div'); cat.className = 'category'; cat.dataset.id = c;
        cat.innerHTML = `<div class="sticky">${c}</div>`;
        for (let i = 0; i < items.length; i += PER) {
          const row = document.createElement('div'); row.className = 'flex row'; row.dataset.index = ri; row.style.minHeight = '44px';
          const rIdx = ri;
          if (this.vis[ri]) items.slice(i, i + PER).forEach(([em, name], ci) => {
            const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', em); b.title = name;
            if (this.pos[0] === ri && this.pos[1] === ci) b.setAttribute('aria-selected', 'true');
            b.onclick = () => this.select(em);
            b.addEventListener('mouseenter', () => { if (this.ignoreMouse) return; window.__mockEmojiHovers = (window.__mockEmojiHovers || 0) + 1; this.pos = [rIdx, ci]; this.draw(true); });
            row.append(b);
          });
          cat.append(row); ri++;
        }
        this.cats.append(cat);
      });
      const sel = !noScroll && this.pos[0] >= 0 && this.cats.querySelector(`[data-index="${this.pos[0]}"]`);
      if (sel) { const r = sel.getBoundingClientRect(), s = this.scroll.getBoundingClientRect(); if (r.top < s.top || r.bottom > s.bottom) this.scroll.scrollTop += r.top - s.top - 40; }
      this.observe();
    }
    // emoji-mart's navigate(), position applied at the next render.
    navigate({ e, input, left, right, up, down }) {
      const grid = this.rows();
      if (!grid.length) return;
      let [p1, p2] = this.pos;
      const pos = (() => {
        if (p1 === 0 && p2 === 0 && !e.repeat && (left || up)) return null;
        if (p1 === -1) { if (!e.repeat && (right || down) && input.selectionStart === input.value.length) return [0, 0]; return null; }
        if (left || right) {
          let row = grid[p1]; const inc = left ? -1 : 1;
          p2 += inc;
          if (!row[p2]) { p1 += inc; row = grid[p1]; if (!row) { p1 = left ? 0 : grid.length - 1; p2 = left ? 0 : grid[p1].length - 1; return [p1, p2]; } p2 = left ? row.length - 1 : 0; }
          return [p1, p2];
        }
        if (up || down) {
          p1 += up ? -1 : 1;
          const row = grid[p1];
          if (!row) { p1 = up ? 0 : grid.length - 1; p2 = up ? 0 : grid[p1].length - 1; return [p1, p2]; }
          if (!row[p2]) p2 = row.length - 1;
          return [p1, p2];
        }
        return null;
      })();
      const next = pos || (this.pos[0] > -1 ? [-1, -1] : null);
      if (pos) e.preventDefault();
      this.ignoreMouse = true; clearTimeout(this.ignT); this.ignT = setTimeout(() => { this.ignoreMouse = false; }, 100);
      if (next) queueMicrotask(() => { this.pos = next; this.draw(); });
    }
    keys(e) {
      const input = e.currentTarget;
      switch (e.key) {
        case 'ArrowLeft': this.navigate({ e, input, left: true }); break;
        case 'ArrowRight': this.navigate({ e, input, right: true }); break;
        case 'ArrowUp': this.navigate({ e, input, up: true }); break;
        case 'ArrowDown': this.navigate({ e, input, down: true }); break;
        case 'Enter': { e.preventDefault(); const rows = this.rows(); const [r, c] = this.pos; if (r >= 0 && rows[r] && rows[r][c]) this.select(rows[r][c][0]); break; }
        default:
      }
    }
    select(em) {
      const box = document.querySelector('#editable-message-text, #main-message-input');
      if (!box) return;
      const s = getSelection();
      if (!s.rangeCount || !box.contains(s.getRangeAt(0).startContainer)) { const rg = document.createRange(); rg.selectNodeContents(box); rg.collapse(false); s.removeAllRanges(); s.addRange(rg); }
      document.execCommand('insertText', false, em);
      window.__mockEmojiInserted.push(em);
    }
  }
  customElements.define('em-emoji-picker', Picker);

  let panel = null;
  function ensurePanel(footer) {
    if (panel && panel.isConnected) return panel;
    panel = document.createElement('div');
    panel.setAttribute('data-testid', 'picker-panel'); panel.setAttribute('aria-label', 'picker-panel');
    panel.style.cssText = 'direction:rtl;position:absolute;bottom:64px;left:12px;background:#fff;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.2);padding:8px;z-index:20';
    panel.hidden = true; panel.inert = true;
    panel.innerHTML = '<div class="Body"></div><div class="Foot" style="display:flex;gap:8px;padding-top:6px"><div data-sentry-component="PickerTabTitle">اموجی</div><div data-sentry-component="PickerTabTitle">استیکر</div><div data-sentry-component="PickerTabTitle">گیف</div></div>';
    panel.querySelector('.Body').append(document.createElement('em-emoji-picker'));
    panel.__reactProps$mock = { onMouseLeave: () => setTimeout(() => { if (history.state && history.state.what === 'EMOJI_PANEL') history.back(); else close(); }, 300) };
    footer.style.position = 'relative';
    footer.append(panel);
    return panel;
  }
  // Below 992px (Bale's Large breakpoint) Picker.tsx never sets hidden/inert: the closed panel stays in the page and
  // its CSS hides it (visibility:hidden, z-index:-1, translateY(100%)) until the class `active` shows it; the emoji
  // button's props are then {onClick} (toggle, no 200 ms delay) instead of {onMouseEnter}.
  const narrow = () => innerWidth < 992;
  let isOpen = false;
  function apply() {
    if (!panel) return;
    if (narrow()) {
      panel.hidden = false; panel.inert = false;
      panel.classList.toggle('active', isOpen);
      panel.style.visibility = isOpen ? 'visible' : 'hidden';
      panel.style.transform = isOpen ? 'none' : 'translateY(100%)';
      panel.style.zIndex = isOpen ? '20' : '-1';
    } else {
      panel.hidden = !isOpen; panel.inert = !isOpen;
      panel.classList.toggle('active', isOpen);
      panel.style.visibility = ''; panel.style.transform = ''; panel.style.zIndex = '20';
    }
  }
  function open() { if (!panel || isOpen) return; history.pushState({ isDummy: true, what: 'EMOJI_PANEL' }, '', location.href); isOpen = true; apply(); window.__mockEmojiOpens += 1; }
  function close() { if (!panel || !isOpen) return; isOpen = false; apply(); window.__mockEmojiCloses += 1; }
  function toggle() { if (!isOpen) open(); else if (history.state && history.state.what === 'EMOJI_PANEL') history.back(); else close(); }
  window.addEventListener('popstate', () => { if (!(history.state && history.state.what === 'EMOJI_PANEL')) close(); });
  window.addEventListener('resize', apply);

  new MutationObserver(() => {
    const footer = document.getElementById('chat_footer');
    if (!footer || footer.querySelector('[aria-label="emoji-icon"]')) return;
    const b = document.createElement('button');
    b.setAttribute('aria-label', 'emoji-icon'); b.setAttribute('data-sentry-component', 'EmojiFC'); b.textContent = '☺';
    b.style.cssText = 'position:absolute;left:14px;bottom:12px;border:0;background:none;font-size:20px;cursor:pointer';
    const hover = { onMouseEnter: () => setTimeout(open, 200), onMouseDown: (e) => e.preventDefault() };
    const click = { onClick: toggle, onMouseDown: (e) => e.preventDefault() };
    Object.defineProperty(b, '__reactProps$mock', { configurable: true, enumerable: true, get: () => (narrow() ? click : hover) });
    b.addEventListener('mouseenter', () => { if (!narrow()) hover.onMouseEnter(); });
    b.addEventListener('click', () => { if (narrow()) toggle(); });
    ensurePanel(footer);
    apply();
    footer.append(b);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.__mockEmojiPanel = () => panel;
})();
