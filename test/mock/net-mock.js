// ?net=<ms>|off : chats open like Bale's when the server must be asked (cached-chat/). The chat is empty with a spinner;
// core.messaging.openHistory(peer) answers after <ms> (or when __mockNet.answer() / .fail() is called, with `off`) with
// messages 41–60. Bale's own store (messaging.histories: getHistoryMetadata, getInRangeMessages) holds messages 21–45,
// or 21–32 with &gap=1 (a gap to the answer), and nothing for chat 1001. The reducer part copies Bale's rule that an
// opening answer is MERGED into messages already there. __mockNet.log lists what was drawn: [spinner, first, last, count].
(() => {
  const q = new URLSearchParams(location.search);
  const net = q.get('net');
  if (!net) return;
  const gap = q.get('gap') === '1';
  const entries = new Map();
  const uidOf = (p) => String(Number(p.id) + (Number(p.type) === 2 ? 4294967296 : 0));
  let box = null, boxUid = '', spin = null, sub = null, pending = null, dispatchTo = null;
  const log = [];
  class Observable {
    constructor(fn) { this._subscribe = fn; }
    pipe() { return this; }
    subscribe(o) {
      let done = false;
      const s = { next: (v) => !done && o.next && o.next(v), error: (e) => { if (!done) { done = true; if (o.error) o.error(e); } }, complete: () => { if (!done) { done = true; if (o.complete) o.complete(); } } };
      const t = this._subscribe(s);
      return { unsubscribe() { done = true; if (typeof t === 'function') t(); } };
    }
  }
  const of = (v) => new Observable((s) => { s.next(v); s.complete(); });
  const items = () => [...box.querySelectorAll('.message-item[data-date]')];
  const mcs = (a, b) => items().filter((m) => m.dataset.n >= a && m.dataset.n <= b).map((m) => m.__mc);
  const storedNow = () => (boxUid === '1001' ? [] : mcs(21, gap ? 32 : 45));
  function paint() {
    const e = entries.get(boxUid);
    const have = new Set(((e && e.messages) || []).map((m) => m.date));
    items().forEach((m) => { m.hidden = !have.has(Number(m.dataset.date)); });
    box.querySelectorAll('[data-mock-divider]').forEach((d) => { d.hidden = !have.size; });
    spin.hidden = !(e && e.isLoading && !have.size);
    const n = items().filter((m) => !m.hidden).map((m) => Number(m.dataset.n));
    log.push([!spin.hidden, n[0] || 0, n[n.length - 1] || 0, n.length]);
    box.scrollTop = box.scrollHeight;
  }
  window.__mockNet = {
    log,
    entry: (uid) => entries.get(String(uid)),
    answer: () => pending && pending.ok(),
    fail: () => pending && pending.no(),
    action(a) {
      const p = a.payload || {};
      if (!/^History\/(ReplaceHistory|SetLoading|ResetPeerHistory)$/.test(a.type)) return;
      const uid = uidOf(p.peer);
      const e = entries.get(uid);
      if (a.type === 'History/ResetPeerHistory') entries.delete(uid);
      else if (a.type === 'History/SetLoading') entries.set(uid, { messages: [], loaded: {}, ...e, isLoading: p.value });
      else {
        const old = p.replaceType === 'Open' && e ? e.messages : [];
        const all = new Map(old.concat(p.messages).map((m) => [m.date, m]));
        entries.set(uid, { messages: [...all.values()].sort((x, y) => x.date - y.date), loaded: p.loaded || { start: false, end: true }, isLoading: false, canShowMessages: true });
      }
      if (uid === boxUid) queueMicrotask(paint);
    },
    opened(sdk, store, peer, uid, msgs) {
      if (sub) sub.unsubscribe(); // Bale's epic: takeUntil the chat changes
      if (boxUid && boxUid !== uid) entries.delete(boxUid);
      box = msgs; boxUid = uid; dispatchTo = store;
      spin = document.createElement('div');
      spin.className = 'MockSpin';
      spin.textContent = '◌';
      spin.style.cssText = 'position:absolute;top:80px;left:50%;padding:12px 18px;border-radius:12px;background:#fff;box-shadow:0 1px 4px #0003';
      spin.hidden = true;
      msgs.parentElement.append(spin);
      const m = sdk.core.messaging;
      m.histories = {
        getHistoryMetadata() { const l = storedNow(); return of(l.length ? { ranges: [{ start: l[0].date, end: l[l.length - 1].date }], loaded: { start: false, end: false } } : undefined); },
        getInRangeMessages(_p, date, r) { return of(storedNow().filter((x) => x.date <= date && x.date >= r.start).slice(-20)); },
      };
      if (!m.openHistory) m.openHistory = () => new Observable((s) => {
        const timer = net === 'off' ? 0 : setTimeout(() => pending.ok(), Number(net));
        pending = { ok: () => { s.next({ messages: mcs(41, 60) }); s.complete(); }, no: () => s.error(new Error('mock-net')) };
        return () => clearTimeout(timer);
      });
      dispatchTo.dispatch({ type: 'History/SetLoading', payload: { peer, value: true } });
      // The extension wraps openHistory within 50 ms of finding the client.
      setTimeout(() => {
        if (boxUid !== uid) return;
        sub = m.openHistory(peer, undefined, false, undefined).pipe().subscribe({
          next: (v) => dispatchTo.dispatch({ type: 'History/ReplaceHistory', payload: { peer, messages: v.messages, replaceType: 'Open' } }),
          error: () => { window.__mockNet.errored = (window.__mockNet.errored || 0) + 1; },
        });
      }, 1200);
    },
  };
})();
