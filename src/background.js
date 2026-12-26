// BalePatch background worker, for reminders and for the popup's «باز کردن». It sets a Chrome alarm for each reminder
// in chrome.storage.local ('reminders.items'), shows a notification when one is due, and on a click opens Bale's tab
// at that chat and message. Its only network call is the once-a-day check for a newer release on GitHub
// (features/update/update-bg.js), which carries no user data; nothing else leaves the browser.
self.PatchUpdateConfig = {
  repo: 'mdsanaei/BalePatch', page: 'https://mdsanaei.github.io/BalePatch/',
  zip: 'https://github.com/mdsanaei/BalePatch/releases/latest/download/BalePatch.zip', // opened by the user's click only
};
importScripts('features/recent-chats/history.js', 'features/reminders/when.js',
  'features/update/update-core.js', 'features/update/update-bg.js');

const KEY = 'reminders.items';
const JUMP = 'reminders.pendingJump';
const BALE = 'https://web.bale.ai';
const T = self.BalePatch.reminderTime;
const H = self.BalePatch.recentChatsHistory;

async function load() {
  const r = await chrome.storage.local.get(KEY);
  return Array.isArray(r[KEY]) ? r[KEY] : [];
}

// Make the alarms match the stored reminders; fire at once any that came due while Chrome was closed.
let syncing = Promise.resolve();
function sync() {
  syncing = syncing.then(async () => {
    const items = await load();
    const alarms = await chrome.alarms.getAll();
    const want = new Set();
    const now = Date.now();
    for (const r of items) {
      if (r.fired) continue;
      if (r.at <= now + 1000) { await fire(r.id); continue; }
      const name = 'rem:' + r.id;
      want.add(name);
      const a = alarms.find((x) => x.name === name);
      if (!a || Math.abs(a.scheduledTime - r.at) > 1000) await chrome.alarms.create(name, { when: r.at });
    }
    for (const a of alarms) if (a.name.startsWith('rem:') && !want.has(a.name)) await chrome.alarms.clear(a.name);
  }).catch((e) => console.error('[BalePatch] sync', e));
  return syncing;
}

async function fire(id) {
  const items = await load();
  const r = items.find((x) => x.id === id);
  if (!r || r.fired) return;
  r.fired = true;
  r.firedAt = Date.now();
  await chrome.storage.local.set({ [KEY]: items });
  const n = T.notificationText(r);
  chrome.notifications.create('rem:' + id, {
    type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title: n.title, message: n.message,
    priority: 2, requireInteraction: true, buttons: [{ title: 'باز کردن پیام' }],
  });
}

// Open Bale at a chat (and a message): in an open Bale tab if there is one, else in a new tab. The content script does
// the opening (BP.jumpToMessage waits for Bale to finish loading); a tab that is still loading, was asleep or was just
// opened has no content script yet, so 'bp-open' is repeated every second for up to a minute until a page answers.
async function deliver(tabId, key, date) {
  const id = String(Date.now()) + Math.random().toString(36).slice(2, 6);
  for (let i = 0; i < 60; i++) {
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: 'bp-open', key, date, id });
      if (r && r.ok) return true;
    } catch (_) { /* no content script there yet */ }
    await new Promise((res) => setTimeout(res, 1000));
    try { await chrome.tabs.get(tabId); } catch (_) { return false; } // the tab was closed
  }
  return false;
}
async function openChat(key, date) {
  const tabs = await chrome.tabs.query({ url: BALE + '/*' });
  const tab = tabs.find((t) => t.active) || tabs[0];
  const url = BALE + H.chatPath(H.keyToRef(key));
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    // A discarded tab reloads when activated; one whose content script is gone (the extension was reloaded) needs a reload.
    try { await chrome.tabs.sendMessage(tab.id, { type: 'bp-ping' }); } catch (_) { if (!tab.discarded && tab.status === 'complete') await chrome.tabs.reload(tab.id); }
    return deliver(tab.id, key, date);
  }
  const t = await chrome.tabs.create({ url });
  return deliver(t.id, key, date);
}

async function onNotification(nid) {
  if (!nid.startsWith('rem:')) return;
  chrome.notifications.clear(nid);
  const r = (await load()).find((x) => 'rem:' + x.id === nid);
  if (r) await openChat(r.key, r.date);
}

chrome.alarms.onAlarm.addListener((a) => { if (a.name.startsWith('rem:')) fire(a.name.slice(4)); });
chrome.notifications.onClicked.addListener(onNotification);
chrome.notifications.onButtonClicked.addListener(onNotification);
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[KEY]) sync(); });
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(sync);
// The popup asks the worker to open a chat (it has no Bale page of its own).
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'bp-open-chat' && msg.key) {
    openChat(String(msg.key), msg.date || null).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  return false;
});
sync();
