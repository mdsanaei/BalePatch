# Contributing to BalePatch

Thanks for helping. A few rules keep the extension safe for the people who use it.

## Ground rules

- **No network, no remote code, no analytics.** The extension must not make network requests or load code from anywhere. The single exception is the once-a-day GET of `api.github.com/repos/mdsanaei/BalePatch/releases/latest` in `src/features/update/`, which sends no user data; do not add another. The optional helpers in `tools/` talk only to the extension, over Chrome native messaging.
- **Never act on a user's Bale account by itself.** Anything that changes the account (pin, mark as unread, delete, forward, …) runs only on the user's own click or key, and through the same redux actions Bale's own menus dispatch.
- **Learn Bale's page from its public code only.** Bale's web bundle (`https://web.bale.ai/` and its `/static/js/*.js` chunks) is readable without signing in. Element annotations such as `data-sentry-component`, `data-sentry-source-file`, `aria-label` and `data-testid` survive Bale's builds, unlike its hashed CSS class names, so prefer them. Do not copy Bale's code into this repository; describe what it does and write your own.
- **Test against the mock, not a real account.** `test/mock/` is a fake Bale page with invented names.

## Layout

| Path | What |
| --- | --- |
| `manifest.json` | The extension. Content scripts in the isolated world first, then those that must run in the page's own world (`"world": "MAIN"`), then `list-filter-main.js` at `document_start`. |
| `src/core/` | Shared helpers on `window.BalePatch` (`core.js`: storage, URL and DOM change hooks, toasts; `menu.js`: items in Bale's menus, rail and header buttons, the diagnostics counters), the Jalali calendar, the date picker, and the page-world readers (`data-main.js`, `nav-main.js`). |
| `src/features/<name>/` | One folder per feature: a pure-logic file testable in Node where there is logic, the content script, its CSS, and a `*-main.js` when the feature has to reach into the page's React or redux state. Page-world and isolated scripts talk through synchronous `CustomEvent`s on `document`. |
| `src/background.js` | The service worker for reminders (alarms and notifications). |
| `src/popup/` | The toolbar popup. |
| `tools/check-anchors.js` | A console snippet a user can paste on the real page: it shows only booleans and counts (never names, messages or ids), to find what changed when Bale updates. |
| `tools/copy-helper/`, `tools/voice-helper/` | Optional Windows native messaging hosts (PowerShell), installed per user. |
| `test/*.test.js` | Node tests of the pure-logic files: `node --test test/<name>.test.js`. |
| `test/mock/` | The fake Bale page: `node test/mock/server.js`, then `http://localhost:5179/chat` (`?demo=switcher`, `?demo=select`, `&theme=dark`, and more flags documented at the top of each part of `index.html`). The popup is at `/ext/src/popup/popup.html`. With `BP_MOCK_NATIVE=1` and `?frame=1`, the extension frame and the native helpers run for real (used to test the voice helper end to end). |

## Adding a feature

1. Create `src/features/<name>/` with its script (and CSS, and a `*-main.js` if it needs the page's world).
2. Register the files in `manifest.json` (after `core.js` and `menu.js`) and in `test/mock/index.html`.
3. Give the mock what the feature needs from Bale's page, shaped as in Bale's code, and try it there.
4. Add counters to the diagnostics (`balepatch:features-diag` in `src/core/menu.js`) and a row to `tools/check-anchors.js`, so a problem on the real page can be found without anyone sharing their chats.
5. Describe the feature in the About window (`src/features/about/about.js`) and in `README.md`.

## Versions and releases

The `version` in `manifest.json` is the only version number. Raise the middle number (0.6.0 → 0.7.0) for new features or changed behaviour, the last (0.6.0 → 0.6.1) for fixes and small additions. Builds handed out for testing between releases carry a fourth number (0.6.0.1, 0.6.0.2, …), raised with each build, so every report names exactly what ran. The coming release's section in `CHANGELOG.md` is headed `## <x.y.z> — هنوز منتشر نشده` until it is published. To publish: set the three-part version, put the date in that heading, commit and push to `main`. The workflow in `.github/workflows/release.yml` then runs the tests and `python tools/release.py --auto`, which creates the release; a four-part version or an unreleased heading is never published (`--build` alone builds the ZIP of a test version too). The download page reads the newest release by itself.

The maintainer's computers stay in step through `tools/sync.py` (`python tools/sync.py install`, once on each).

## Style

Plain JavaScript, no build step, no dependencies. Two-space indentation. Text shown to users is Persian; code, comments and anything printed to a terminal are English.
