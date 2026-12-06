# Third-party notices

BalePatch's own code is under the MIT licence ([LICENSE](LICENSE)). These parts come from others or carry their own licence.

| Path | What | Licence |
| --- | --- | --- |
| `test/mock/vendor/react-chunk.js` | React 19.2.7 (react, react-dom), bundled for the test page only by `test/mock/build-react.js`; never loaded by the extension. The original licence headers are kept in the file. | MIT, © Meta Platforms, Inc. and affiliates |
| `test/mock/fixtures/voice-fa.ogg` | Twelve seconds of a Persian clip from Google's FLEURS dataset, re-encoded to Opus, used by the test page's voice message. | CC BY 4.0, [google/fleurs](https://huggingface.co/datasets/google/fleurs) |
| `tools/voice-helper/runner/` | A small CLI over [tinyasr](https://github.com/dkaraush/tinyasr), which it links; built by the user, not shipped as a binary. | GPL-3.0-or-later (as tinyasr) |
| tinyasr and its models (fetched by the user, not in this repository) | Telegram's on-device speech recognition library and its `en-fa` model, with Silero VAD. | GPL-3.0-or-later; Silero VAD MIT |

`test/mock/rspack-runtime.js` is a minimal chunk loader written in the shape of the webpack/rspack runtime so the test page can load modules the way a bundled web app does; it contains no third-party application code.

"Bale" is the name of a messenger owned by its own company. BalePatch is not affiliated with it; the name is used only to describe compatibility.
