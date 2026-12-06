// Pure logic for «کپی به‌صورت متن»: turns the selected messages into plain text with who wrote each and when.
// A new heading line is written only when the sender changes or more than ten minutes pass, so a run of messages
// from one person reads as one block. Works in Node (tests) and in the page.
(function (root) {
  'use strict';
  const GAP_MS = 10 * 60 * 1000;

  // messages: [{ date, out, sender, text, kind }] (oldest first); fmt(ts) → date-time text; chat: the chat's name (stands
  // in for a missing sender name, and heads the text when heading is true).
  function formatMessages(messages, opts) {
    const o = opts || {};
    const fmt = o.fmt || ((ts) => new Date(ts).toISOString());
    const me = o.me || 'من';
    const lines = [];
    if (o.chat && o.heading) lines.push(`گفت‌وگو با ${o.chat}`, '');
    let prev = null;
    for (const m of messages) {
      const who = m.out ? me : m.sender || o.chat || 'ناشناس';
      const body = [m.kind ? `[${m.kind}]` : '', String(m.text || '').trim()].filter(Boolean).join(' ') || '[پیام بدون متن]';
      if (!prev || prev.who !== who || m.date - prev.date > GAP_MS) {
        if (prev) lines.push('');
        lines.push(`${who} — ${fmt(m.date)}`);
      }
      lines.push(body);
      prev = { who, date: m.date };
    }
    return lines.join('\n');
  }

  const api = { formatMessages };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.copyFormat = api; }
})(typeof window !== 'undefined' ? window : null);
