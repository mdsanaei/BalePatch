// Pure logic for tasks made from messages: the record, the order of the list, the filters and the text copied out.
// Works in Node (tests) and in the page.
(function (root) {
  'use strict';
  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

  function makeTask(o, now) {
    const t = now || Date.now();
    return {
      id: t.toString(36) + Math.random().toString(36).slice(2, 6),
      key: o.key ? String(o.key) : '', chatName: String(o.chatName || ''),
      date: o.date != null && o.date !== '' ? Number(o.date) : null,
      sender: String(o.sender || ''), quote: String(o.quote || '').slice(0, 400),
      title: String(o.title || '').trim().slice(0, 300),
      due: o.due ? Number(o.due) : null, important: !!o.important,
      done: false, at: t, doneAt: null, remId: o.remId || null,
    };
  }

  // Open tasks: important first, then those with a due time (soonest first, overdue ones therefore on top), then the
  // rest, newest first. Done tasks: most recently done first.
  function sortTasks(list) {
    const open = list.filter((t) => !t.done).sort((a, b) => {
      if (a.important !== b.important) return a.important ? -1 : 1;
      if (!!a.due !== !!b.due) return a.due ? -1 : 1;
      if (a.due && b.due && a.due !== b.due) return a.due - b.due;
      return b.at - a.at;
    });
    const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    return { open, done };
  }

  function filterTasks(list, f) {
    const q = (f && f.q ? f.q : '').trim();
    return list.filter((t) => (!f || !f.key || t.key === f.key)
      && (!q || [t.title, t.quote, t.chatName, t.sender].some((s) => (s || '').includes(q))));
  }

  // The chats that have tasks, for the filter: [{ key, name, open }] by the number of open tasks.
  function chatsOf(list) {
    const m = new Map();
    for (const t of list) {
      if (!t.key) continue;
      const c = m.get(t.key) || { key: t.key, name: t.chatName, open: 0, all: 0 };
      c.all += 1;
      if (!t.done) c.open += 1;
      if (!c.name && t.chatName) c.name = t.chatName;
      m.set(t.key, c);
    }
    return Array.from(m.values()).sort((a, b) => b.open - a.open || b.all - a.all);
  }

  const isOverdue = (t, now) => !t.done && !!t.due && t.due < now;

  // Plain text for pasting anywhere (also into Bale): one block per task.
  function exportText(list, fmtTime) {
    const fmt = fmtTime || ((ms) => new Date(ms).toLocaleString());
    const { open, done } = sortTasks(list);
    const block = (t) => {
      const head = `${t.done ? '✅' : '◻️'} ${t.important ? '❗ ' : ''}${t.title || t.quote || 'کار'}`;
      const meta = [t.chatName, t.sender && t.sender !== t.chatName ? `از ${t.sender}` : '', t.due ? `مهلت: ${fmt(t.due)}` : ''].filter(Boolean).join(' · ');
      const quote = t.quote && t.quote !== t.title ? `«${t.quote.length > 200 ? t.quote.slice(0, 200) + '…' : t.quote}»` : '';
      return [head, meta, quote].filter(Boolean).join('\n');
    };
    const parts = [];
    if (open.length) parts.push(`کارهای باز (${fa(open.length)}):\n\n` + open.map(block).join('\n\n'));
    if (done.length) parts.push(`انجام‌شده (${fa(done.length)}):\n\n` + done.map(block).join('\n\n'));
    return parts.join('\n\n────────\n\n');
  }

  const api = { makeTask, sortTasks, filterTasks, chatsOf, isOverdue, exportText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.taskList = api; }
})(typeof self !== 'undefined' ? self : null);
