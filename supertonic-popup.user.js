// ==UserScript==
// @name         Supertonic Pronounce & Translate Popup
// @namespace    https://github.com/supertone-inc/supertonic
// @version      1.0.0
// @description  Select text on any page -> popup to hear it spoken by the Supertonic 3 on-device TTS model and to translate it (and hear the translation).
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      huggingface.co
// @connect      *.huggingface.co
// @connect      *.hf.co
// @connect      cdn.jsdelivr.net
// @connect      translate.googleapis.com
// @require      https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.js
// ==/UserScript==

(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Config
   * ------------------------------------------------------------------ */
  const HF_DEFAULT = 'https://huggingface.co/Supertone/supertonic-3/resolve/main';
  // Models come from files you picked with the "Local models" button (stored in this site's IndexedDB),
  // otherwise they are downloaded from Hugging Face.
  const HF = HF_DEFAULT;
  const VOICE_ORDER = ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5']; // order inside voice.bin
  const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist';
  const MODEL_FILES = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'];
  const CACHE_DB = 'supertonic-userscript-cache';

  // Languages the Supertonic 3 model can speak.
  const TTS_LANGS = ['en','ko','ja','ar','bg','cs','da','de','el','es','et','fi','fr','hi','hr','hu','id','it','lt','lv','nl','pl','pt','ro','ru','sk','sl','sv','tr','uk','vi'];

  const LANG_NAMES = {
    en:'English', ko:'Korean', ja:'Japanese', ar:'Arabic', bg:'Bulgarian', cs:'Czech', da:'Danish', de:'German',
    el:'Greek', es:'Spanish', et:'Estonian', fi:'Finnish', fr:'French', hi:'Hindi', hr:'Croatian', hu:'Hungarian',
    id:'Indonesian', it:'Italian', lt:'Lithuanian', lv:'Latvian', nl:'Dutch', pl:'Polish', pt:'Portuguese',
    ro:'Romanian', ru:'Russian', sk:'Slovak', sl:'Slovenian', sv:'Swedish', tr:'Turkish', uk:'Ukrainian', vi:'Vietnamese',
  };
  // Extra translation-only targets (not speakable by the model).
  const EXTRA_TARGETS = { 'zh-CN':'Chinese (Simplified)', 'zh-TW':'Chinese (Traditional)', he:'Hebrew', fa:'Persian', ur:'Urdu', bn:'Bengali', th:'Thai', ms:'Malay', sr:'Serbian' };

  const VOICES = ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5'];

  const settings = {
    target: GM_getValue('target', 'en'),
    voice: GM_getValue('voice', 'F1'),
    speed: GM_getValue('speed', 1.05),
    steps: GM_getValue('steps', 5),
    autoTranslate: GM_getValue('autoTranslate', true),
  };
  const save = (k, v) => { settings[k] = v; GM_setValue(k, v); };

  /* ------------------------------------------------------------------ *
   * GM_xmlhttpRequest helpers (bypass page CSP / CORS)
   * ------------------------------------------------------------------ */
  function gmFetch(url, responseType = 'arraybuffer', onProgress) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET', url, responseType,
        onprogress: onProgress ? (e) => onProgress(e.loaded, e.total) : undefined,
        onload: (r) => (r.status >= 200 && r.status < 300 ? resolve(r.response) : reject(new Error(`HTTP ${r.status} for ${url}`))),
        onerror: () => reject(new Error(`Network error for ${url}`)),
        ontimeout: () => reject(new Error(`Timeout for ${url}`)),
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * IndexedDB cache for big model files
   * ------------------------------------------------------------------ */
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(CACHE_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function cacheGet(key) {
    try {
      const db = await idb();
      return await new Promise((res) => {
        const q = db.transaction('files').objectStore('files').get(key);
        q.onsuccess = () => res(q.result || null);
        q.onerror = () => res(null);
      });
    } catch { return null; }
  }
  async function cachePut(key, val) {
    try {
      const db = await idb();
      await new Promise((res) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(val, key);
        tx.oncomplete = res; tx.onerror = res; tx.onabort = res;
      });
    } catch { /* cache is best-effort */ }
  }
  async function cacheClear() {
    try {
      const db = await idb();
      await new Promise((res) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').clear();
        tx.oncomplete = res; tx.onerror = res;
      });
    } catch {}
  }
  async function getFile(url, key, onProgress) {
    const hit = await cacheGet(key);
    if (hit) return hit;
    const buf = await gmFetch(url, 'arraybuffer', onProgress);
    await cachePut(key, buf);
    return buf;
  }

  /* ------------------------------------------------------------------ *
   * Supertonic engine (ported from supertone-inc/supertonic web/helper.js)
   * ------------------------------------------------------------------ */
  const ortLib = (typeof ort !== 'undefined' ? ort : (typeof unsafeWindow !== 'undefined' ? unsafeWindow.ort : null));

  let engine = null;          // { cfgs, indexer, sessions, sampleRate }
  let enginePromise = null;
  const styleCache = {};

  function emojiStrip(t) {
    return t.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu, '');
  }

  function preprocessText(text, lang) {
    text = text.normalize('NFKD');
    text = emojiStrip(text);
    const rep = { '–':'-','‑':'-','—':'-','_':' ','“':'"','”':'"','‘':"'",'’':"'",'´':"'",'`':"'",'[':' ',']':' ','|':' ','/':' ','#':' ','→':' ','←':' ' };
    for (const [k, v] of Object.entries(rep)) text = text.split(k).join(v);
    text = text.replace(/[♥☆♡©\\]/g, '');
    const expr = { '@':' at ', 'e.g.,':'for example, ', 'i.e.,':'that is, ' };
    for (const [k, v] of Object.entries(expr)) text = text.split(k).join(v);
    text = text.replace(/ ,/g, ',').replace(/ \./g, '.').replace(/ !/g, '!').replace(/ \?/g, '?').replace(/ ;/g, ';').replace(/ :/g, ':').replace(/ '/g, "'");
    while (text.includes('""')) text = text.replace('""', '"');
    while (text.includes("''")) text = text.replace("''", "'");
    while (text.includes('``')) text = text.replace('``', '`');
    text = text.replace(/\s+/g, ' ').trim();
    if (!/[.!?;:,'"')\]}…。」』】〉》›»]$/.test(text)) text += '.';
    return `<${lang}>${text}</${lang}>`;
  }

  function chunkText(text, maxLen) {
    const paragraphs = text.trim().split(/\n\s*\n+/).filter((p) => p.trim());
    const chunks = [];
    for (let p of paragraphs) {
      p = p.trim();
      if (!p) continue;
      const sentences = p.split(/(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?。！？])\s+/);
      let cur = '';
      for (const s of sentences) {
        if (cur.length + s.length + 1 <= maxLen) cur += (cur ? ' ' : '') + s;
        else { if (cur) chunks.push(cur.trim()); cur = s; }
      }
      if (cur) chunks.push(cur.trim());
    }
    // hard-split any chunk that is still too long
    const out = [];
    for (const c of chunks) {
      if (c.length <= maxLen) { out.push(c); continue; }
      for (let i = 0; i < c.length; i += maxLen) out.push(c.slice(i, i + maxLen));
    }
    return out;
  }

  function lengthToMask(lengths, maxLen) {
    return lengths.map((len) => {
      const row = new Float32Array(maxLen);
      for (let j = 0; j < Math.min(len, maxLen); j++) row[j] = 1;
      return row;
    });
  }

  function randn() {
    const u1 = Math.max(0.0001, Math.random());
    const u2 = Math.random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  async function inferChunk(text, lang, style, totalStep, speed) {
    const { cfgs, indexer, sessions, sampleRate } = engine;
    const [dp, textEnc, vecEst, vocoder] = sessions;

    // text -> ids
    const processed = preprocessText(text, lang);
    const ids = new BigInt64Array(processed.length);
    for (let j = 0; j < processed.length; j++) {
      const cp = processed.codePointAt(j);
      ids[j] = BigInt(cp < indexer.length ? indexer[cp] : -1);
    }
    const textIds = new ortLib.Tensor('int64', ids, [1, processed.length]);
    const maskArr = new Float32Array(processed.length).fill(1);
    const textMask = new ortLib.Tensor('float32', maskArr, [1, 1, processed.length]);

    const dpOut = await dp.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
    const duration = dpOut.duration.data[0] / speed;

    const teOut = await textEnc.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });
    const textEmb = teOut.text_emb;

    // noisy latent
    const chunkSize = cfgs.ae.base_chunk_size * cfgs.ttl.chunk_compress_factor;
    const latentDim = cfgs.ttl.latent_dim * cfgs.ttl.chunk_compress_factor;
    const wavLen = Math.floor(duration * sampleRate);
    const latentLen = Math.floor((wavLen + chunkSize - 1) / chunkSize);
    const validLen = latentLen;
    let xt = new Float32Array(latentDim * latentLen);
    for (let i = 0; i < xt.length; i++) xt[i] = randn();
    const latentMaskArr = lengthToMask([validLen], latentLen)[0];
    for (let d = 0; d < latentDim; d++) for (let t = 0; t < latentLen; t++) xt[d * latentLen + t] *= latentMaskArr[t];
    const latentMask = new ortLib.Tensor('float32', latentMaskArr, [1, 1, latentLen]);
    const totalStepT = new ortLib.Tensor('float32', new Float32Array([totalStep]), [1]);

    for (let step = 0; step < totalStep; step++) {
      const out = await vecEst.run({
        noisy_latent: new ortLib.Tensor('float32', xt, [1, latentDim, latentLen]),
        text_emb: textEmb,
        style_ttl: style.ttl,
        latent_mask: latentMask,
        text_mask: textMask,
        current_step: new ortLib.Tensor('float32', new Float32Array([step]), [1]),
        total_step: totalStepT,
      });
      xt = Float32Array.from(out.denoised_latent.data);
    }

    const voc = await vocoder.run({ latent: new ortLib.Tensor('float32', xt, [1, latentDim, latentLen]) });
    const wav = voc.wav_tts.data;
    return { wav: wav.slice(0, Math.min(wav.length, wavLen)), duration };
  }

  // Local files (picked by the user) are stored under keys "local:<role>".
  const LOCAL_ROLES = [
    ['duration_predictor', /^duration_predictor.*\.onnx$/i],
    ['text_encoder', /^text_encoder.*\.onnx$/i],
    ['vector_estimator', /^vector_estimator.*\.onnx$/i],
    ['vocoder', /^vocoder.*\.onnx$/i],
    ['tts.json', /^tts\.json$/i],
    ['unicode_indexer.bin', /^unicode_indexer\.bin$/i],
    ['unicode_indexer.json', /^unicode_indexer\.json$/i],
    ['voice.bin', /^voice\.bin$/i],
  ];

  async function importLocalFiles(fileList) {
    const found = [];
    for (const f of fileList) {
      const hit = LOCAL_ROLES.find(([, re]) => re.test(f.name));
      if (!hit) continue;
      await cachePut('local:' + hit[0], await f.arrayBuffer());
      found.push(hit[0]);
    }
    engine = null; enginePromise = null;
    for (const k of Object.keys(styleCache)) delete styleCache[k];
    return found;
  }

  async function loadStyle(name) {
    if (styleCache[name]) return styleCache[name];
    const bin = await cacheGet('local:voice.bin');
    if (bin) {
      const dv = new DataView(bin);
      const n = Number(dv.getBigInt64(0, true));
      const ttlDims = [Number(dv.getBigInt64(8, true)), Number(dv.getBigInt64(16, true))];
      const dpDims = [Number(dv.getBigInt64(32, true)), Number(dv.getBigInt64(40, true))];
      const all = new Float32Array(bin, 48);
      const ttlSize = ttlDims[0] * ttlDims[1], dpSize = dpDims[0] * dpDims[1];
      const i = Math.max(0, VOICE_ORDER.indexOf(name));
      if (i >= n) throw new Error('voice not found in voice.bin');
      return (styleCache[name] = {
        ttl: new ortLib.Tensor('float32', all.slice(i * ttlSize, (i + 1) * ttlSize), [1, ...ttlDims]),
        dp: new ortLib.Tensor('float32', all.slice(n * ttlSize + i * dpSize, n * ttlSize + (i + 1) * dpSize), [1, ...dpDims]),
      });
    }
    const json = JSON.parse(await gmFetch(`${HF}/voice_styles/${name}.json`, 'text'));
    const mk = (o) => new ortLib.Tensor('float32', Float32Array.from(o.data.flat(Infinity)), o.dims);
    return (styleCache[name] = { ttl: mk(json.style_ttl), dp: mk(json.style_dp) });
  }

  function initEngine(onStatus) {
    if (engine) return Promise.resolve(engine);
    if (enginePromise) return enginePromise;
    enginePromise = (async () => {
      if (!ortLib) throw new Error('onnxruntime-web failed to load');

      onStatus && onStatus('Loading runtime…');
      const [mjs, wasm] = await Promise.all([
        getFile(`${ORT_CDN}/ort-wasm-simd-threaded.mjs`, 'ort-mjs'),
        getFile(`${ORT_CDN}/ort-wasm-simd-threaded.wasm`, 'ort-wasm'),
      ]);
      ortLib.env.wasm.numThreads = 1;      // no cross-origin isolation on normal pages
      ortLib.env.wasm.proxy = false;
      ortLib.env.wasm.wasmPaths = {
        mjs: URL.createObjectURL(new Blob([mjs], { type: 'text/javascript' })),
        wasm: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })),
      };

      const dec = new TextDecoder();
      const localCfg = await cacheGet('local:tts.json');
      const cfgs = localCfg ? JSON.parse(dec.decode(localCfg)) : JSON.parse(await gmFetch(`${HF}/onnx/tts.json`, 'text'));
      let indexer;
      const localIdxBin = await cacheGet('local:unicode_indexer.bin');
      const localIdxJson = await cacheGet('local:unicode_indexer.json');
      if (localIdxBin) indexer = Array.from(new Int32Array(localIdxBin));
      else if (localIdxJson) indexer = JSON.parse(dec.decode(localIdxJson));
      else indexer = JSON.parse(await gmFetch(`${HF}/onnx/unicode_indexer.json`, 'text'));

      const sessions = [];
      for (let i = 0; i < MODEL_FILES.length; i++) {
        const name = MODEL_FILES[i];
        const localBuf = await cacheGet('local:' + name);
        const buf = localBuf || await getFile(`${HF}/onnx/${name}.onnx`, name, (l, t) => {
          onStatus && onStatus(`Downloading model ${i + 1}/4 (${name}) ${t ? Math.round((l / t) * 100) + '%' : (l / 1048576).toFixed(0) + ' MB'}`);
        });
        onStatus && onStatus(`Initializing ${name}…`);
        sessions.push(await ortLib.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }));
      }
      engine = { cfgs, indexer, sessions, sampleRate: cfgs.ae.sample_rate };
      return engine;
    })().catch((e) => { enginePromise = null; throw e; });
    return enginePromise;
  }

  async function synthesize(text, lang, onStatus) {
    await initEngine(onStatus);
    if (!TTS_LANGS.includes(lang)) lang = 'na';
    const style = await loadStyle(settings.voice);
    const chunks = chunkText(text, lang === 'ko' || lang === 'ja' ? 120 : 300);
    const parts = [];
    const silence = new Float32Array(Math.floor(0.3 * engine.sampleRate));
    for (let i = 0; i < chunks.length; i++) {
      onStatus && onStatus(`Synthesizing ${i + 1}/${chunks.length}…`);
      const { wav } = await inferChunk(chunks[i], lang, style, settings.steps, settings.speed);
      if (i) parts.push(silence);
      parts.push(wav);
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const all = new Float32Array(total);
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    return all;
  }

  function wavBlobUrl(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(buf);
    const w = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }

  /* ------------------------------------------------------------------ *
   * Translation (Google Translate public endpoint, no key)
   * ------------------------------------------------------------------ */
  async function translate(text, target) {
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&dt=bd&dj=1&tl=' + encodeURIComponent(target) + '&q=' + encodeURIComponent(text);
    const data = JSON.parse(await gmFetch(url, 'text'));
    const out = (data.sentences || []).map((s) => s.trans || '').join('');
    return { text: out, src: (data.src || 'auto').split('-')[0] === 'zh' ? data.src : (data.src || 'auto').split('-')[0] };
  }

  async function detectLang(text) {
    try { return (await translate(text.slice(0, 200), 'en')).src; } catch { return 'en'; }
  }

  /* ------------------------------------------------------------------ *
   * UI (Shadow DOM so page CSS can't interfere)
   * ------------------------------------------------------------------ */
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:absolute;top:0;left:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .fab{position:fixed;display:none;width:34px;height:34px;border-radius:50%;border:none;cursor:pointer;
      background:#4f46e5;color:#fff;font-size:17px;box-shadow:0 2px 10px rgba(0,0,0,.35);align-items:center;justify-content:center}
    .fab:hover{background:#4338ca}
    .panel{position:fixed;display:none;width:340px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;
      background:#fff;color:#1f2937;border:1px solid #d1d5db;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.3);font-size:14px}
    @media (prefers-color-scheme:dark){.panel{background:#1f2125;color:#e5e7eb;border-color:#3b3f46}
      .box{background:#2a2d33!important;border-color:#3b3f46!important} select,input[type=number]{background:#2a2d33!important;color:#e5e7eb!important;border-color:#3b3f46!important}
      .ib{background:#2a2d33!important;color:#e5e7eb!important;border-color:#3b3f46!important}}
    .hd{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #e5e7eb;cursor:move;user-select:none}
    @media (prefers-color-scheme:dark){.hd{border-color:#3b3f46}}
    .hd b{flex:1;font-size:13px}
    .ib{border:1px solid #d1d5db;background:#f3f4f6;border-radius:8px;padding:4px 8px;cursor:pointer;font-size:14px;line-height:1.2;color:#111}
    .ib:hover{filter:brightness(.95)}
    .ib:disabled{opacity:.5;cursor:default}
    .sec{padding:10px}
    .lbl{font-size:11px;text-transform:uppercase;letter-spacing:.04em;opacity:.65;margin-bottom:4px;display:flex;align-items:center;gap:6px}
    .lbl span.sp{flex:1}
    .box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:8px;max-height:130px;overflow:auto;white-space:pre-wrap;word-break:break-word;line-height:1.45;unicode-bidi:plaintext}
    .row{display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap}
    select,input[type=number]{border:1px solid #d1d5db;border-radius:6px;padding:3px 4px;font-size:12px;background:#fff;color:#111;max-width:150px}
    input[type=number]{width:58px}
    .status{padding:6px 10px;font-size:12px;opacity:.8;border-top:1px solid #e5e7eb;min-height:26px}
    .err{color:#dc2626;opacity:1}
    .set{display:none;padding:8px 10px;border-top:1px solid #e5e7eb}
    .set.on{display:block}
    audio{width:100%;height:30px;margin-top:6px}
  </style>
  <button class="fab" title="Pronounce / translate">🔊</button>
  <div class="panel">
    <div class="hd"><b>Supertonic</b>
      <button class="ib" id="local" title="Pick your local model folder (one time per site)">📁 Local models</button>
      <input type="file" id="localInput" webkitdirectory multiple style="display:none">
      <button class="ib" id="gear" title="Settings">⚙</button>
      <button class="ib" id="close" title="Close">✕</button></div>
    <div class="set" id="set">
      <div class="row" style="margin-top:0"><label>Voice <select id="voice"></select></label>
        <label>Speed <input type="number" id="speed" min="0.7" max="2" step="0.05"></label>
        <label>Steps <input type="number" id="steps" min="2" max="20" step="1"></label></div>
      <div class="row"><label><input type="checkbox" id="auto"> Auto-translate</label>
        <button class="ib" id="clear" title="Delete the cached ~400MB models for this site">Clear model cache</button></div>
    </div>
    <div class="sec">
      <div class="lbl">Original <span class="sp"></span><span id="srcLang"></span></div>
      <div class="box" id="orig"></div>
      <div class="row"><button class="ib" id="playO">🔊 Pronounce</button>
        <button class="ib" id="stop">⏹</button>
        <button class="ib" id="copyO">📋</button></div>
    </div>
    <div class="sec" style="padding-top:0">
      <div class="lbl">Translation <span class="sp"></span><select id="target"></select></div>
      <div class="box" id="trans">—</div>
      <div class="row"><button class="ib" id="doTr">🌐 Translate</button>
        <button class="ib" id="playT">🔊 Pronounce</button>
        <button class="ib" id="copyT">📋</button></div>
    </div>
    <audio id="aud" controls style="display:none;margin:0 10px 8px;width:calc(100% - 20px)"></audio>
    <div class="status" id="status"></div>
  </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const fab = root.querySelector('.fab');
  const panel = root.querySelector('.panel');
  const aud = $('aud');

  // populate selects
  $('voice').innerHTML = VOICES.map((v) => `<option>${v}</option>`).join('');
  const targetOpts = [...Object.entries(LANG_NAMES), ...Object.entries(EXTRA_TARGETS)]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([c, n]) => `<option value="${c}">${n}${TTS_LANGS.includes(c) ? '' : ' (text only)'}</option>`).join('');
  $('target').innerHTML = targetOpts;
  $('target').value = settings.target;
  $('voice').value = settings.voice;
  $('speed').value = settings.speed;
  $('steps').value = settings.steps;
  $('auto').checked = settings.autoTranslate;

  let current = { text: '', src: 'en', trans: '', transLang: 'en' };
  let selRect = null;
  let busy = false;

  function setStatus(msg, err) { const s = $('status'); s.textContent = msg || ''; s.className = 'status' + (err ? ' err' : ''); }
  function setBusy(b) { busy = b; ['playO', 'playT', 'doTr'].forEach((i) => ($(i).disabled = b)); }

  function placeNear(rect, el, w, h) {
    const pad = 8;
    let x = rect.left + rect.width / 2 - w / 2;
    let y = rect.bottom + 10;
    if (y + h > innerHeight - pad) y = Math.max(pad, rect.top - h - 10);
    x = Math.max(pad, Math.min(x, innerWidth - w - pad));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  function hideAll() { fab.style.display = 'none'; panel.style.display = 'none'; stopAudio(); }
  function stopAudio() { aud.pause(); aud.style.display = 'none'; }

  async function play(text, lang) {
    if (busy || !text) return;
    setBusy(true);
    try {
      const samples = await synthesize(text, lang, (m) => setStatus(m));
      const url = wavBlobUrl(samples, engine.sampleRate);
      if (aud.src && aud.src.startsWith('blob:')) URL.revokeObjectURL(aud.src);
      aud.src = url; aud.style.display = 'block';
      await aud.play().catch(() => {});
      setStatus(`Done. Voice ${settings.voice}${TTS_LANGS.includes(lang) ? '' : ' (language not officially supported — using generic tag)'}`);
    } catch (e) {
      console.error('[Supertonic]', e);
      setStatus('TTS error: ' + (e && e.message ? e.message : e), true);
    } finally { setBusy(false); }
  }

  async function doTranslate() {
    if (!current.text) return;
    setStatus('Translating…');
    $('doTr').disabled = true;
    try {
      const r = await translate(current.text, settings.target);
      current.trans = r.text; current.transLang = settings.target;
      if (r.src && r.src !== 'auto') { current.src = r.src; }
      $('trans').textContent = r.text || '—';
      $('srcLang').textContent = LANG_NAMES[current.src] || current.src;
      setStatus('');
    } catch (e) { setStatus('Translate error: ' + e.message, true); }
    finally { $('doTr').disabled = busy; }
  }

  function openPanel() {
    $('orig').textContent = current.text;
    $('trans').textContent = '—';
    $('srcLang').textContent = '';
    setStatus('');
    stopAudio();
    panel.style.display = 'block';
    const r = selRect || { left: innerWidth / 2, right: innerWidth / 2, top: 80, bottom: 80, width: 0 };
    placeNear(r, panel, 340, panel.offsetHeight || 320);
    fab.style.display = 'none';
    detectLang(current.text).then((l) => { current.src = l; $('srcLang').textContent = LANG_NAMES[l] || l; });
    if (settings.autoTranslate) doTranslate();
  }

  // events
  fab.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
  fab.addEventListener('click', (e) => { e.stopPropagation(); openPanel(); });
  $('close').onclick = hideAll;
  $('gear').onclick = () => $('set').classList.toggle('on');
  $('playO').onclick = () => play(current.text, current.src);
  $('playT').onclick = () => play(current.trans, current.transLang);
  $('doTr').onclick = doTranslate;
  $('stop').onclick = stopAudio;
  $('copyO').onclick = () => navigator.clipboard && navigator.clipboard.writeText(current.text);
  $('copyT').onclick = () => navigator.clipboard && navigator.clipboard.writeText(current.trans);
  $('target').onchange = (e) => { save('target', e.target.value); doTranslate(); };
  $('voice').onchange = (e) => save('voice', e.target.value);
  $('speed').onchange = (e) => save('speed', Math.max(0.7, Math.min(2, parseFloat(e.target.value) || 1.05)));
  $('steps').onchange = (e) => save('steps', Math.max(2, Math.min(20, parseInt(e.target.value) || 5)));
  $('auto').onchange = (e) => save('autoTranslate', e.target.checked);
  $('local').onclick = () => $('localInput').click();
  $('localInput').onchange = async (e) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    setStatus('Importing local models…');
    try {
      const found = await importLocalFiles(files);
      const need = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'].filter((r) => !found.includes(r));
      setStatus(need.length ? `Missing model files: ${need.join(', ')}` : `Imported ${found.length} files. Ready — click Pronounce.`, need.length > 0);
    } catch (err) { setStatus('Import error: ' + err.message, true); }
    e.target.value = '';
  };
  $('clear').onclick = async () => { await cacheClear(); setStatus('Model cache cleared for this site.'); };

  // drag panel by header
  (() => {
    const hd = root.querySelector('.hd'); let d = null;
    hd.addEventListener('mousedown', (e) => { if (e.target.closest('button')) return; d = { x: e.clientX - panel.offsetLeft, y: e.clientY - panel.offsetTop }; e.preventDefault(); });
    addEventListener('mousemove', (e) => { if (d) { panel.style.left = e.clientX - d.x + 'px'; panel.style.top = e.clientY - d.y + 'px'; } }, true);
    addEventListener('mouseup', () => { d = null; }, true);
  })();

  // selection detection
  function onSelectionEnd(e) {
    if (e && e.composedPath && e.composedPath().includes(host)) return;
    setTimeout(() => {
      const sel = getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (!text || text.length > 5000) { if (panel.style.display !== 'block') fab.style.display = 'none'; return; }
      if (panel.style.display === 'block') return; // keep current panel until closed
      const rect = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
      if (!rect || (!rect.width && !rect.height)) return;
      current = { text, src: 'en', trans: '', transLang: settings.target };
      selRect = rect;
      fab.style.display = 'flex';
      placeNear(rect, fab, 34, 34);
    }, 10);
  }
  document.addEventListener('mouseup', onSelectionEnd, true);
  document.addEventListener('keyup', (e) => { if (e.shiftKey || e.key.startsWith('Arrow')) onSelectionEnd(e); }, true);
  document.addEventListener('mousedown', (e) => {
    if (e.composedPath().includes(host)) return;
    fab.style.display = 'none';
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideAll(); }, true);

  // Alt+S: open panel for current selection (works even if the button was missed)
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 's') {
      const t = getSelection().toString().trim();
      if (!t) return;
      const rg = getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : null;
      current = { text: t, src: 'en', trans: '', transLang: settings.target };
      selRect = rg; panel.style.display = 'none'; openPanel();
    }
  }, true);

  GM_registerMenuCommand('Supertonic: clear model cache (this site)', cacheClear);
})();
