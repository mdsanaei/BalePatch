// Pure logic for reminders: the ready-made times offered in the picker, and a reminder's record.
// Works in Node (tests), in the page and in the background service worker (importScripts).
(function (root) {
  'use strict';
  const MIN = 60 * 1000;

  // Ready-made times from `now` (ms). «امشب ۲۱:۰۰» only while there is at least half an hour to go.
  function presets(now) {
    const d = new Date(now);
    const at = (h, m, dayOffset) => { const x = new Date(d); x.setDate(x.getDate() + (dayOffset || 0)); x.setHours(h, m, 0, 0); return x.getTime(); };
    const list = [
      { id: 'm20', label: '۲۰ دقیقهٔ دیگر', at: now + 20 * MIN },
      { id: 'h1', label: '۱ ساعت دیگر', at: now + 60 * MIN },
      { id: 'h3', label: '۳ ساعت دیگر', at: now + 180 * MIN },
    ];
    const tonight = at(21, 0, 0);
    if (tonight - now >= 30 * MIN) list.push({ id: 'tonight', label: 'امشب ساعت ۲۱', at: tonight });
    list.push({ id: 'tomorrow', label: 'فردا ساعت ۹ صبح', at: at(9, 0, 1) });
    // Before 9 in the morning «فردا ۹» is more than a day away; offer this morning too.
    const morning = at(9, 0, 0);
    if (morning - now >= 30 * MIN) list.splice(list.length - 1, 0, { id: 'morning', label: 'امروز ساعت ۹ صبح', at: morning });
    return list;
  }

  // The value of an <input type="datetime-local"> (local time) → ms, or NaN.
  function parseLocal(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ''));
    if (!m) return NaN;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0).getTime();
  }
  // ms → the value for an <input type="datetime-local">.
  function toLocal(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function makeReminder(o, now) {
    return {
      id: (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 6),
      key: String(o.key), chatName: o.chatName || '', date: o.date != null ? Number(o.date) : null,
      text: String(o.text || '').slice(0, 300), note: String(o.note || '').slice(0, 300), at: Number(o.at), fired: false,
    };
  }
  // The text of the notification.
  function notificationText(r) {
    const body = r.note || r.text || 'پیامی که برای یادآوری علامت زدید';
    return { title: `یادآوری بله${r.chatName ? ' — ' + r.chatName : ''}`, message: r.note && r.text ? `${r.note}\n«${r.text}»` : body };
  }

  const api = { presets, parseLocal, toLocal, makeReminder, notificationText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) { root.BalePatch = root.BalePatch || {}; root.BalePatch.reminderTime = api; }
})(typeof self !== 'undefined' ? self : null);
