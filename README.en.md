# BalePatch

An unofficial, open-source Chrome extension (Manifest V3) that adds features to the web version of the Bale messenger, [web.bale.ai](https://web.bale.ai). The full user guide is in Persian in [README.md](README.md); this page is a summary.

> **Not affiliated with Bale.** BalePatch is an independent project, not made or endorsed by the company behind Bale. "Bale" is used only to say which site the extension works on. The extension hooks into the Bale page's own code, so any update of Bale may break parts of it until the extension is adjusted.

## Features

- **Navigation:** recent chats switcher (Alt+Q), back and forward between chats (Alt+←/→), the chat list, messages, menus, search results and the forward window from the keyboard, a command palette (Ctrl+K) and a shortcut list (?), jump to a chat's first message or to any date (Alt+G, Persian, Gregorian or Hijri calendar).
- **Chat list:** one rail button cycling four list views (all, work mode without muted chats, unread work chats, all unread; Alt+W and Alt+U), the archive and the stories moved from the top of the list to rail buttons, the folder tabs folded into a button at the end of the search box, an off-by-default setting that hides Bale's ads, favourites (Alt+1…9), a colour per chat, newest-first ordering among equally good search matches.
- **Messages:** stronger selection highlight, drag-select and Shift+click, copy with names and times (Alt+C), download the selected messages' files as one ordered ZIP with a list, merge selected voices into one audio file with a list of times, forward without the sender's name, private notes, tasks and reminders made from messages, "unread from here", full dates (Persian, Gregorian and Hijri) on Bale's date labels.
- **Writing:** saved snippets (`;`), Markdown and HTML converted to Bale's formatting, emoji panel from the keyboard (Alt+E), caption box fixes.
- **Safety nets:** a 10-second undo after forwarding, deleting, editing, blocking, removing a member, clearing history or leaving a chat (Bale's own toast gets an "undo" button).
- **Files and media:** drag a file out of a chat, copy a file to the Windows clipboard, better audio and video seek bars, download progress of a video that is still streaming.
- **Voice to text on your own computer:** a button on every voice message transcribes it locally with [tinyasr](https://github.com/dkaraush/tinyasr) (Persian and English, with punctuation) and shows the text where Bale shows its own server transcript. Nothing is sent anywhere. Needs the optional [voice helper](tools/voice-helper/README.md).
- **Privacy mode** (Alt+H) blurs names, avatars and messages; a **hidden preview** opens a chat without sending read receipts.

## Install

1. Clone or download this repository.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder that holds `manifest.json`.
3. Refresh the Bale tab (F5). Chrome 111 or newer is needed.

After pulling a new version, click the reload button of BalePatch in `chrome://extensions` and refresh the Bale tab.

Two optional Windows helpers, each installed once for the current user only (no administrator rights, no network):

- [tools/copy-helper](tools/copy-helper): puts a file from a chat on the Windows clipboard so Ctrl+V pastes the file itself in other programs. Run `tools\copy-helper\install.cmd`.
- [tools/voice-helper](tools/voice-helper/README.md): local voice-to-text. Build the runner with Rust and run `tools\voice-helper\install.cmd -TinyAsr <folder>`.

## Privacy

- Runs only on `web.bale.ai`. Its only network request is a once-a-day check on GitHub for a newer release, which carries no user data. It loads no remote code and sends no analytics.
- Everything it keeps (recent chats, snippets, favourites, notes, tasks, reminders, colours, finished voice transcripts) stays in this Chrome profile's extension storage and is removed with the extension or from its About window.
- Permissions: `storage`; `alarms` and `notifications` for reminders; `downloads` and `downloads.ui` to save a file for "copy file" into Downloads\BalePatch; `nativeMessaging` to talk to the two optional local helpers. Host permission is `https://web.bale.ai/*` only.
- Actions that change your Bale account (pin, mark as unread, undo a forward, and so on) happen only on your own click or key, through the same actions Bale's own menus dispatch.
- The scripts that run in the page's world read Bale's in-page state (chat list, unread counts, mute settings, the messages you select) to draw their views; they do not store or send it.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: `node test/mock/server.js` serves a fake Bale page with invented names at `http://localhost:5179/chat`, and `node --test test/<name>.test.js` runs the logic tests.

## Licence

MIT for the extension and the helper scripts, see [LICENSE](LICENSE). Third-party parts and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
