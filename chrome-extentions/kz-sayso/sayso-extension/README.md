# kz Sayso — Pronounce & Translate

> Made by **KZ** ([@kz370](https://github.com/kz370))

Select or double-click any text on a web page. Press **Pronounce** to hear it read aloud, or **Translate** to see it in your own language. The voice runs on your computer for most languages, and the settings are a normal page, not a cramped popup.

## Install (from source)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (the one that contains `manifest.json`).
3. A welcome page opens. Pick your language and a voice, and you're ready.

After updating the files, click the reload icon on the extension's card, then refresh any open pages.

## Using it

- **On any page:** select text or double-click a word. A small bar appears with **Pronounce**, **Translate** and a settings button.
- **Translation card:**
  - A **From → To** bar with flags. From defaults to **Auto-detect**.
  - Click either language to open a searchable list (your languages come first).
  - **Listen**, **Slow** (for learning pronunciation) and **Copy** buttons, plus dictionary meanings for single words.
  - It stays open until you close it (✕ or Esc). You can drag it by its header.
- **Right-click** selected text → *Pronounce* or *Translate*.
- **Toolbar icon:** opens a floating panel. Type or paste text, pick languages and voice, or switch kz Sayso off for the current site. On pages where extensions can't run (like `chrome://` pages) it opens Chrome's own popup instead.
- **Shortcuts:** `Alt+P` pronounce, `Alt+S` translate. Change them at `chrome://extensions/shortcuts`.

## Settings

Open them from the gear icon, or the extension's *Options*. Everything saves the moment you change it.

| Section | What you can do |
| --- | --- |
| Languages | Choose the language to translate from (Auto-detect by default) and your languages to translate into. Drag to reorder. If the text is already in your first language, the next one is used. |
| Voice | Pick one of 10 voices with a preview, set speed and quality, and test any text. |
| Arabic | Choose the Arabic voice (see below). |
| On web pages | When the buttons appear (any selection, double-click, Alt held, or never), auto-speak translations, dictionary meanings, close behaviour, theme, and sites where kz Sayso is off. |
| Shortcuts | See your current keys and open Chrome's shortcut page. |
| Voice model | See status and disk use, load or free the model, import files from your computer, set the idle unload time, and delete the download. |

## Voices

- **Most languages (30):** Supertonic 3 by Supertone, running on your device. The model is about 400 MB, downloaded once from Hugging Face, and shared by every website. It unloads from memory after the idle time you choose (default 15 minutes).
- **Arabic:** reads plain Arabic, so no تشكيل is needed. Choose one of:
  - **Google (online), the default:** needs internet and uses Google's voice service.
  - **On-device:** Meta's MMS-TTS Arabic model (about 114 MB, one voice). It works offline but sounds more robotic.
  - **Supertonic:** weakest for Arabic.
- Translation-only languages (for example Chinese or Hebrew) show a "text only" tag, because the voice can't speak them.

## Privacy

- Selected text is sent to **Google Translate** to translate it.
- For Arabic with the Google voice, the text is also sent to Google to be spoken.
- For every other language, and for the on-device Arabic option, speech is generated on your computer and the text goes nowhere.
- Settings are stored with Chrome's own sync storage. Nothing goes to any server of mine.

## How it's built

| Part | Files | Role |
| --- | --- | --- |
| Page UI | `content.js` | Selection bar, translation card, floating panel, status toast (Shadow DOM) |
| Service worker | `background.js` | Translation, Google voice requests, engine start/stop, context menu, shortcuts |
| Voice engine | `offscreen.html`, `offscreen.js`, `engine.js` | Runs the voice models once for the whole browser, in a hidden page |
| Settings and panel | `settings.*`, `popup.*`, `ui.*` | Settings page and the toolbar panel |
| Shared | `shared.js`, `flags.js`, `picker.js` | Settings, language lists, audio player, flags, the searchable list |

`vendor/` holds ONNX Runtime Web 1.22.0 (`ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm`). Chrome extensions can't load code from a CDN, so these must stay in that folder. They come from `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/`.

## Troubleshooting

- **Nothing happens on a page that was open before an update:** refresh the page.
- **The panel or buttons don't appear on a site:** check that it isn't in the "turned off" list in Settings → On web pages. A few sites with strict security rules can block the floating panel.
- **No sound the first time:** the voice model has to download first (about 400 MB). Watch the progress in Settings → Voice model.
- **Arabic voice errors:** switch the Arabic voice in Settings → Voice.
- **Errors in the console:** open `chrome://extensions`, then use *service worker* or *offscreen.html* on the extension's card.

## Credits

- Voice: [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) by Supertone.
- Arabic on-device voice: [MMS-TTS](https://huggingface.co/facebook/mms-tts-ara) by Meta (check its license before any commercial use).
- Translation and the online Arabic voice: Google Translate.
- Runtime: [ONNX Runtime Web](https://onnxruntime.ai/).
