# BalePatch voice helper

Optional, Windows only. It lets the extension turn a Bale voice message into text **on your own computer**: no server, no internet, nothing sent to Bale or anyone else. The text appears under the voice message, in the same place Bale shows its own (server-side) transcript.

How it works:

1. The extension takes the voice's audio, which the Bale page has already downloaded, and decodes it in the browser to 16 kHz mono samples.
2. It passes the samples to this helper, a [Chrome native messaging host](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) named `balepatch.voice` (`balepatch-voice.ps1`, started by Chrome through `balepatch-voice.cmd`).
3. The helper runs `tinyasr-runner`, a small CLI over [tinyasr](https://github.com/dkaraush/tinyasr), Telegram's open on-device speech recognition library. Its `en-fa` model (about 35 MB) reads Persian and English, writes punctuation and zero-width non-joiners, and transcribes a minute of speech in a second or two on an ordinary laptop CPU.
4. The helper answers with the text. Nothing is written to disk except the extension's own cache of finished texts (Chrome's extension storage, the last 500 messages).

## Install

You need [Rust](https://rustup.rs) (stable) to build the runner once.

```powershell
# 1. Build the runner (fetches tinyasr from GitHub, pinned to a tested commit)
cd tools\voice-helper\runner
cargo build --release

# 2. Get the model files (they live in the tinyasr repository, gzipped)
git clone https://github.com/dkaraush/tinyasr $env:USERPROFILE\tinyasr

# 3. Register the helper for your Chrome profile (no administrator rights needed);
#    it unpacks models\en-fa.tzf.gz and models\silero_vad.onnx.gz there if needed and uses the runner built in step 1
cd ..
.\install.cmd -TinyAsr $env:USERPROFILE\tinyasr
```

`install.ps1` finds the extension's id in Chrome's profile files (the unpacked extension loaded from this repository folder). If it cannot, copy the id from `chrome://extensions` and add `-ExtensionId <id>`. It writes `voice-config.json` (where the runner and the model files are) and `balepatch.voice.json` (the host manifest) beside itself, and one registry key under `HKCU\Software\Google\Chrome\NativeMessagingHosts`. Other options: `-Runner <exe> -Model <en-fa.tzf> -Vad <silero_vad.onnx>` to name each file, `-Threads <n>` to limit CPU threads, `-Uninstall` to remove everything it wrote.

Then refresh the Bale tab (F5). Every voice message gets a round green button beside Bale's own transcript button.

## Protocol

Messages are Chrome's native messaging frames (4-byte little-endian length, then UTF-8 JSON).

| Request | Answer |
| --- | --- |
| `{"cmd":"ping"}` | `{"ok":true,"v":1,"engine":"tinyasr","ready":true}` |
| `{"cmd":"stt","lang":"fa,en","pcm":"<base64 of float32 LE samples, 16 kHz mono>"}` | `{"ok":true,"text":"…","lang":"fa","seconds":12.0,"elapsed":0.4}` or `{"ok":false,"err":"no-engine"}` |

The extension sends voices longer than five minutes in five-minute pieces (a native message is capped at 64 MB) and refuses voices longer than an hour.

## Licences

The helper scripts are under the repository's licence. `runner/` links tinyasr and is therefore GPL-3.0-or-later, as is tinyasr with its models; see the [tinyasr repository](https://github.com/dkaraush/tinyasr) for the models' training data and Silero VAD (MIT).
