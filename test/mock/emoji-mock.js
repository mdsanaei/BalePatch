// The mock's emoji panel, shaped like Bale's (build of 2026-12-01). EmojiIcon.tsx: `[aria-label="emoji-icon"]` whose
// React props hold onMouseEnter (Large screens: the panel opens on hover), which after 200 ms pushes the dummy history
// entry {isDummy:true, what:"EMOJI_PANEL"} and opens Picker.tsx `div[data-testid="picker-panel"]` (hidden + inert when
// closed); a popstate on that entry closes it (MainRoutes). The emoji tab is emoji-mart v5: `<em-emoji-picker>` with an
// open shadow root holding nav, `input[type=search].search` and `.scroll > .category > .row > button[aria-label]`; its
// search box handles ←↑→↓ (moving `pos`, marking `aria-selected`) and Enter (onEmojiSelect) only while it gets the keys.
// onEmojiSelect (Picker.tsx `ex`): insert at the selection when it is inside #editable-message-text, else at its end.
// Counters: __mockEmojiOpens, __mockEmojiInserted (list), __mockEmojiCloses.
(function () {
  const DATA = [
    ['people', [['😀', 'grinning'], ['😂', 'joy'], ['😍', 'heart eyes'], ['😎', 'sunglasses'], ['🤔', 'thinking'], ['😢', 'cry'], ['😡', 'rage'], ['👍', 'thumbs up'], ['👎', 'thumbs down'], ['🙏', 'pray'], ['👏', 'clap'], ['💪', 'muscle']]],
    ['nature', [['🌹', 'rose'], ['🌳', 'tree'], ['🐱', 'cat'], ['🐶', 'dog'], ['☀️', 'sun'], ['🌙', 'moon'], ['⭐', 'star'], ['🔥', 'fire'], ['🌈', 'rainbow']]],
    ['symbols', [['❤️', 'red heart'], ['💔', 'broken heart'], ['✅', 'check mark'], ['❌', 'cross mark'], ['⚠️', 'warning'], ['💯', 'hundred'], ['🎉', 'party'], ['🎁', 'gift'], ['📌', 'pin'], ['📎', 'paperclip'], ['✏️', 'pencil']]],
  ];
  const PER = 8;
  window.__mockEmojiOpens = 0; window.__mockEmojiInserted = []; window.__mockEmojiCloses = 0;

  class Picker extends HTMLElement {
    constructor() {
      super();
      const r = this.attachShadow({ mode: 'open' });
      r.innerHTML = '<style>:host{display:block;width:360px;height:300px;font-family:sans-serif}.scroll{height:230px;overflow:auto}.row{display:flex}button{width:44px;height:44px;font-size:26px;border:0;background:none;border-radius:8px}button[aria-selected]{background:rgba(0,0,0,.06)}.sticky{font-size:12px;color:#888;padding:4px}nav{display:flex;gap:4px}nav button{font-size:14px;width:auto}</style>'
        + '<nav></nav><input type="search" class="search" placeholder="Search"><div class="scroll"></div>';
      this.pos = [-1, -1];
      this.search = r.querySelector('input');
      this.scroll = r.querySelector('.scroll');
      DATA.forEach(([c]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.onclick = () => { const el = r.querySelector(`.category[data-id="${c}"]`); if (el) this.scroll.scrollTop = el.offsetTop; }; r.querySelector('nav').append(b); });
      this.search.addEventListener('input', () => { this.pos = [-1, -1]; this.draw(); });
      this.search.addEventListener('keydown', (e) => this.keys(e));
      this.draw();
    }
    list() {
      const q = this.search.value.trim().toLowerCase();
      return DATA.map(([c, items]) => [c, q ? items.filter(([, n]) => n.includes(q)) : items]).filter(([, i]) => i.length);
    }
    rows() { const out = []; this.list().forEach(([, items]) => { for (let i = 0; i < items.length; i += PER) out.push(items.slice(i, i + PER)); }); return out; }
    draw() {
      this.scroll.innerHTML = '';
      let ri = 0;
      this.list().forEach(([c, items]) => {
        const cat = document.createElement('div'); cat.className = 'category'; cat.dataset.id = c;
        cat.innerHTML = `<div class="sticky">${c}</div>`;
        for (let i = 0; i < items.length; i += PER) {
          const row = document.createElement('div'); row.className = 'row'; row.dataset.index = ri;
          items.slice(i, i + PER).forEach(([em, name], ci) => {
            const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', em); b.title = name;
            if (this.pos[0] === ri && this.pos[1] === ci) b.setAttribute('aria-selected', 'true');
            b.onclick = () => this.select(em);
            row.append(b);
          });
          cat.append(row); ri++;
        }
        this.scroll.append(cat);
      });
      const sel = this.scroll.querySelector('[aria-selected]');
      if (sel) { const r = sel.getBoundingClientRect(), s = this.scroll.getBoundingClientRect(); if (r.top < s.top || r.bottom > s.bottom) this.scroll.scrollTop += r.top - s.top - 40; }
    }
    keys(e) {
      const rows = this.rows();
      let [r, c] = this.pos;
      const move = (nr, nc) => { this.pos = [nr, nc]; this.draw(); e.preventDefault(); };
      switch (e.key) {
        case 'ArrowRight': if (r < 0) return move(0, 0); if (c + 1 < rows[r].length) return move(r, c + 1); if (r + 1 < rows.length) return move(r + 1, 0); return;
        case 'ArrowLeft': if (r < 0) return; if (c > 0) return move(r, c - 1); if (r > 0) return move(r - 1, rows[r - 1].length - 1); return move(-1, -1);
        case 'ArrowDown': if (r < 0) return move(0, 0); if (r + 1 < rows.length) return move(r + 1, Math.min(c, rows[r + 1].length - 1)); return;
        case 'ArrowUp': if (r <= 0) return move(-1, -1); return move(r - 1, Math.min(c, rows[r - 1].length - 1));
        case 'Enter': e.preventDefault(); if (r >= 0) this.select(rows[r][c][0]); return;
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
    panel.style.cssText = 'position:absolute;bottom:64px;left:12px;background:#fff;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.2);padding:8px;z-index:20';
    panel.hidden = true; panel.inert = true;
    panel.innerHTML = '<div class="Body"></div><div class="Foot" style="display:flex;gap:8px;padding-top:6px"><div data-sentry-component="PickerTabTitle">اموجی</div><div data-sentry-component="PickerTabTitle">استیکر</div><div data-sentry-component="PickerTabTitle">گیف</div></div>';
    panel.querySelector('.Body').append(document.createElement('em-emoji-picker'));
    panel.__reactProps$mock = { onMouseLeave: () => setTimeout(() => { if (history.state && history.state.what === 'EMOJI_PANEL') history.back(); else close(); }, 300) };
    footer.style.position = 'relative';
    footer.append(panel);
    return panel;
  }
  function open() { if (!panel) return; if (!panel.hidden) return; history.pushState({ isDummy: true, what: 'EMOJI_PANEL' }, '', location.href); panel.hidden = false; panel.inert = false; window.__mockEmojiOpens += 1; }
  function close() { if (!panel || panel.hidden) return; panel.hidden = true; panel.inert = true; window.__mockEmojiCloses += 1; }
  window.addEventListener('popstate', () => { if (!(history.state && history.state.what === 'EMOJI_PANEL')) close(); });

  new MutationObserver(() => {
    const footer = document.getElementById('chat_footer');
    if (!footer || footer.querySelector('[aria-label="emoji-icon"]')) return;
    const b = document.createElement('button');
    b.setAttribute('aria-label', 'emoji-icon'); b.setAttribute('data-sentry-component', 'EmojiFC'); b.textContent = '☺';
    b.style.cssText = 'position:absolute;left:14px;bottom:12px;border:0;background:none;font-size:20px;cursor:pointer';
    b.__reactProps$mock = { onMouseEnter: () => setTimeout(open, 200), onMouseDown: (e) => e.preventDefault() };
    b.addEventListener('mouseenter', () => b.__reactProps$mock.onMouseEnter());
    ensurePanel(footer);
    footer.append(b);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.__mockEmojiPanel = () => panel;
})();
