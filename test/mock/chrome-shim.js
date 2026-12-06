// Minimal chrome.storage stand-in for the mock page (backed by localStorage).
(function () {
  const listeners = [];
  const PREFIX = 'mock-chrome-storage:';
  window.chrome = window.chrome || {};
  window.chrome.storage = {
    local: {
      async get(key) {
        const out = {};
        for (const k of [].concat(key)) {
          const raw = localStorage.getItem(PREFIX + k);
          if (raw !== null) out[k] = JSON.parse(raw);
        }
        return out;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) {
          const oldRaw = localStorage.getItem(PREFIX + k);
          localStorage.setItem(PREFIX + k, JSON.stringify(v));
          const change = { [k]: { oldValue: oldRaw === null ? undefined : JSON.parse(oldRaw), newValue: v } };
          setTimeout(() => listeners.forEach((l) => l(change, 'local')), 0);
        }
      },
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  };
  // runtime: messages the background worker would send land in __mockRuntime; tests call __mockRuntimeSend(msg).
  const rt = [];
  window.chrome.runtime = window.chrome.runtime || { onMessage: { addListener: (fn) => rt.push(fn) }, sendMessage: (msg, cb) => { (window.__mockRuntime = window.__mockRuntime || []).push(msg); if (cb) cb({ ok: true }); }, getManifest: () => ({ version: 'mock' }), lastError: null };
  // ?update=show|hide|null: what the background worker answers the new-version notice (src/features/update/update-notice.js).
  const updMode = new URLSearchParams(location.search).get('update');
  if (updMode) {
    window.__mockSent = []; window.__mockOpened = [];
    const info = { current: '0.5.0', latest: '0.5.1', page: 'https://mdsanaei.github.io/BalePatch/' };
    window.chrome.runtime.sendMessage = (msg, cb) => { __mockSent.push(msg.type); cb && cb(msg.type === 'patch-update' ? (updMode === 'show' ? Object.assign({ show: true }, info) : updMode === 'hide' ? Object.assign({ show: false }, info) : undefined) : { ok: true }); };
    window.open = (...a) => { __mockOpened.push(a); };
  }
  window.__mockRuntimeSend = (msg) => rt.forEach((fn) => fn(msg, {}, () => {}));
  // ?frame=1 (or inside a frame): the extension frame (file-drag/drag-frame.html) is served as /mock/frame.html, and
  // sendNativeMessage goes to the mock server, which runs the real helper only when started with BP_MOCK_NATIVE=1.
  if (window !== top || /[?&]frame=1/.test(location.search)) {
    window.chrome.runtime.getURL = (p) => (/drag-frame\.html$/.test(p) ? '/mock/frame.html' : '/ext/' + p);
    window.chrome.runtime.sendNativeMessage = (host, msg, cb) => {
      fetch('/mock/native/' + encodeURIComponent(host), { method: 'POST', body: JSON.stringify(msg) })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Specified native messaging host not found.'))))
        .then((v) => { window.chrome.runtime.lastError = null; cb(v); })
        .catch((e) => { window.chrome.runtime.lastError = { message: String(e.message || e) }; cb(undefined); window.chrome.runtime.lastError = null; });
    };
  }
})();
