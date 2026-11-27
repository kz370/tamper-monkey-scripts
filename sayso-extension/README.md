# Sayso — Pronounce & Translate

Select or double-click any text on a web page, then choose **Pronounce** to hear it spoken by an on-device voice (Supertonic 3), or **Translate** to see it in your own languages.

## Install (unpacked)

1. Make sure the `vendor/` folder contains the ONNX Runtime Web files (see below).
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and pick this `sayso-extension` folder.
4. A welcome page opens. Pick your language and a voice, and you're done.

## Using it

- **On any page:** select text or double-click a word, then press **Pronounce** or **Translate** in the small bar that appears.
- **Translation card:** switch languages with one click, hear the translation (**Listen** / **Slow**), copy it, see dictionary meanings for single words. It stays open until you close it (✕ or Esc).
- **Right-click** selected text → *Pronounce* / *Translate*.
- **Shortcuts:** Alt+P (pronounce) and Alt+S (translate). Change them at `chrome://extensions/shortcuts`.
- **Toolbar icon:** type or paste text, change the main language or voice, or switch Sayso off for the current site.
- **Settings page:** languages (drag to reorder), voices with previews, speed and quality, when the buttons appear, sites where Sayso is off, and voice model management.

## How it works

| Part | File | Role |
| --- | --- | --- |
| Page UI | `content.js` | Selection bar, translation card, status toast (Shadow DOM) |
| Service worker | `background.js` | Translation requests, starts/stops the engine, context menu, shortcuts |
| Voice engine | `offscreen.html`, `offscreen.js`, `engine.js` | Runs the TTS model once for the whole browser in a hidden offscreen document |
| Settings / popup | `settings.*`, `popup.*`, `ui.*` | Full settings page and the toolbar popup |
| Shared | `shared.js` | Settings, language lists, audio player, model cache (IndexedDB) |

- The model (~400 MB) is downloaded from Hugging Face **once** and stored inside the extension, shared by every website.
- It is unloaded from memory after the idle time you choose (default 15 minutes) and reloads from disk in a few seconds.
- With "Use several CPU cores" on, the engine uses up to 4 threads.
- Speech streams: the first sentence plays while the rest is still being generated.

## vendor/ files

The engine needs ONNX Runtime Web 1.22.0. Chrome extensions can't load code from a CDN, so these files must sit in `vendor/`:

- `ort.wasm.min.js`
- `ort-wasm-simd-threaded.mjs`
- `ort-wasm-simd-threaded.wasm`

From `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`, or run `npm pack onnxruntime-web@1.22.0` and copy them out of `package/dist/`.
