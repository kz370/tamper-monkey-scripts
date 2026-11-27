// Supertonic 3 TTS engine (ported from supertone-inc/supertonic web/helper.js).
// Runs only inside the offscreen document. Model files are cached in the extension's IndexedDB,
// so they are downloaded once for every website.
(() => {
  const S = globalThis.Sayso;
  const HF = 'https://huggingface.co/Supertone/supertonic-3/resolve/main';
  const VOICE_ORDER = ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5']; // order inside voice.bin

  const E = { engine: null, promise: null, styles: {} };

  async function fetchBuf(url, onProgress, type = 'arraybuffer') {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    if (type === 'text') return r.text();
    const total = +r.headers.get('content-length') || 0;
    if (!onProgress || !r.body) return r.arrayBuffer();
    const reader = r.body.getReader();
    const parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      onProgress(got, total);
    }
    const out = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }

  async function cached(key, url, onProgress) {
    const hit = await S.db.get(key);
    if (hit) return hit;
    const buf = await fetchBuf(url, onProgress);
    await S.db.put(key, buf);
    return buf;
  }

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
    const out = [];
    for (const c of chunks) {
      if (c.length <= maxLen) { out.push(c); continue; }
      for (let i = 0; i < c.length; i += maxLen) out.push(c.slice(i, i + maxLen));
    }
    return out;
  }

  function randn() {
    const u1 = Math.max(0.0001, Math.random());
    const u2 = Math.random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  async function inferChunk(text, lang, style, totalStep, speed) {
    const { cfgs, indexer, sessions, sampleRate } = E.engine;
    const [dp, textEnc, vecEst, vocoder] = sessions;

    const processed = preprocessText(text, lang);
    const ids = new BigInt64Array(processed.length);
    for (let j = 0; j < processed.length; j++) {
      const cp = processed.codePointAt(j);
      ids[j] = BigInt(cp < indexer.length ? indexer[cp] : -1);
    }
    const textIds = new ort.Tensor('int64', ids, [1, processed.length]);
    const textMask = new ort.Tensor('float32', new Float32Array(processed.length).fill(1), [1, 1, processed.length]);

    const dpOut = await dp.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
    const duration = dpOut.duration.data[0] / speed;
    const teOut = await textEnc.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });
    const textEmb = teOut.text_emb;

    const chunkSize = cfgs.ae.base_chunk_size * cfgs.ttl.chunk_compress_factor;
    const latentDim = cfgs.ttl.latent_dim * cfgs.ttl.chunk_compress_factor;
    const wavLen = Math.floor(duration * sampleRate);
    const latentLen = Math.floor((wavLen + chunkSize - 1) / chunkSize);
    let xt = new Float32Array(latentDim * latentLen);
    for (let i = 0; i < xt.length; i++) xt[i] = randn();
    const latentMask = new ort.Tensor('float32', new Float32Array(latentLen).fill(1), [1, 1, latentLen]);
    const totalStepT = new ort.Tensor('float32', new Float32Array([totalStep]), [1]);

    for (let step = 0; step < totalStep; step++) {
      const out = await vecEst.run({
        noisy_latent: new ort.Tensor('float32', xt, [1, latentDim, latentLen]),
        text_emb: textEmb,
        style_ttl: style.ttl,
        latent_mask: latentMask,
        text_mask: textMask,
        current_step: new ort.Tensor('float32', new Float32Array([step]), [1]),
        total_step: totalStepT,
      });
      xt = Float32Array.from(out.denoised_latent.data);
    }
    const voc = await vocoder.run({ latent: new ort.Tensor('float32', xt, [1, latentDim, latentLen]) });
    const wav = voc.wav_tts.data;
    return wav.slice(0, Math.min(wav.length, wavLen));
  }

  async function loadStyle(name) {
    if (E.styles[name]) return E.styles[name];
    const bin = await S.db.get('local:voice.bin');
    if (bin) {
      const dv = new DataView(bin);
      const n = Number(dv.getBigInt64(0, true));
      const ttlDims = [Number(dv.getBigInt64(8, true)), Number(dv.getBigInt64(16, true))];
      const dpDims = [Number(dv.getBigInt64(32, true)), Number(dv.getBigInt64(40, true))];
      const all = new Float32Array(bin, 48);
      const ttlSize = ttlDims[0] * ttlDims[1], dpSize = dpDims[0] * dpDims[1];
      const i = Math.max(0, VOICE_ORDER.indexOf(name));
      if (i >= n) throw new Error('Voice not found in voice.bin');
      return (E.styles[name] = {
        ttl: new ort.Tensor('float32', all.slice(i * ttlSize, (i + 1) * ttlSize), [1, ...ttlDims]),
        dp: new ort.Tensor('float32', all.slice(n * ttlSize + i * dpSize, n * ttlSize + (i + 1) * dpSize), [1, ...dpDims]),
      });
    }
    const raw = await cached('style:' + name, `${HF}/voice_styles/${name}.json`);
    const json = JSON.parse(new TextDecoder().decode(raw));
    const mk = (o) => new ort.Tensor('float32', Float32Array.from(o.data.flat(Infinity)), o.dims);
    return (E.styles[name] = { ttl: mk(json.style_ttl), dp: mk(json.style_dp) });
  }

  function init(onStatus) {
    if (E.engine) return Promise.resolve(E.engine);
    if (E.promise) return E.promise;
    E.promise = (async () => {
      const dec = new TextDecoder();
      const json = async (localKey, key, url) => {
        const local = await S.db.get(localKey);
        return JSON.parse(dec.decode(local || await cached(key, url)));
      };
      onStatus && onStatus('Loading voice model…');
      const cfgs = await json('local:tts.json', 'tts.json', `${HF}/onnx/tts.json`);
      const idxBin = await S.db.get('local:unicode_indexer.bin');
      const indexer = idxBin ? Array.from(new Int32Array(idxBin))
        : await json('local:unicode_indexer.json', 'unicode_indexer.json', `${HF}/onnx/unicode_indexer.json`);

      const sessions = [];
      for (let i = 0; i < S.MODEL_FILES.length; i++) {
        const name = S.MODEL_FILES[i];
        const buf = (await S.db.get('local:' + name)) || await cached(name, `${HF}/onnx/${name}.onnx`, (l, t) => {
          onStatus && onStatus(`Downloading voice model ${i + 1}/4 — ${t ? Math.round((l / t) * 100) + '%' : (l / 1048576).toFixed(0) + ' MB'}`);
        });
        onStatus && onStatus(`Preparing voice model ${i + 1}/4…`);
        sessions.push(await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }));
      }
      E.engine = { cfgs, indexer, sessions, sampleRate: cfgs.ae.sample_rate };
      return E.engine;
    })().catch((e) => { E.promise = null; throw e; });
    return E.promise;
  }

  /* ------------------------------------------------------------------ *
   * Arabic voice: Meta MMS-TTS (VITS) with a plain-letter vocabulary, so text needs no تشكيل.
   * ------------------------------------------------------------------ */
  const MMS_URL = 'https://huggingface.co/Xenova/mms-tts-ara/resolve/main/onnx/model.onnx';
  const MMS_VOCAB = { ' ':25,'_':37,'ء':26,'آ':27,'أ':20,'ؤ':35,'إ':4,'ئ':38,'ا':0,'ب':28,'ة':7,'ت':12,'ث':19,'ج':13,'ح':23,'خ':11,'د':16,'ذ':6,'ر':9,'ز':34,'س':8,'ش':32,'ص':18,'ض':22,'ط':10,'ظ':14,'ع':3,'غ':5,'ف':36,'ق':33,'ك':2,'ل':31,'م':30,'ن':1,'ه':24,'و':29,'ى':21,'ي':15,'–':17 };
  const MMS_RATE = 16000;
  let mms = null, mmsPromise = null;

  function initArabic(onStatus) {
    if (mms) return Promise.resolve(mms);
    if (mmsPromise) return mmsPromise;
    mmsPromise = (async () => {
      onStatus && onStatus('Loading Arabic voice…');
      const buf = (await S.db.get('local:mms-ara')) || await cached('mms-ara.onnx', MMS_URL, (l, t) => {
        onStatus && onStatus(`Downloading Arabic voice — ${t ? Math.round((l / t) * 100) + '%' : (l / 1048576).toFixed(0) + ' MB'}`);
      });
      onStatus && onStatus('Preparing Arabic voice…');
      mms = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return mms;
    })().catch((e) => { mmsPromise = null; throw e; });
    return mmsPromise;
  }

  // Numbers become Arabic words (the model's alphabet has no digits).
  const ONES = ['صفر','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة','أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر'];
  const TENS = ['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
  const HUNDREDS = ['','مائة','مائتان','ثلاثمائة','أربعمائة','خمسمائة','ستمائة','سبعمائة','ثمانمائة','تسعمائة'];
  function below1000(n) {
    const parts = [], h = Math.floor(n / 100), r = n % 100;
    if (h) parts.push(HUNDREDS[h]);
    if (r) parts.push(r < 20 ? ONES[r] : (r % 10 ? ONES[r % 10] + ' و' : '') + TENS[Math.floor(r / 10)]);
    return parts.join(' و');
  }
  function groupWord(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return ONES[n] + ' ' + few;
    return below1000(n) + ' ' + many;
  }
  function numberWords(n) {
    if (n === 0) return ONES[0];
    if (n >= 1e12) return String(n).split('').map((d) => ONES[+d]).join(' ');
    const parts = [];
    const bil = Math.floor(n / 1e9), mil = Math.floor((n % 1e9) / 1e6), th = Math.floor((n % 1e6) / 1000), rest = n % 1000;
    if (bil) parts.push(groupWord(bil, 'مليار', 'ملياران', 'مليارات', 'مليار'));
    if (mil) parts.push(groupWord(mil, 'مليون', 'مليونان', 'ملايين', 'مليون'));
    if (th) parts.push(groupWord(th, 'ألف', 'ألفان', 'آلاف', 'ألف'));
    if (rest) parts.push(below1000(rest));
    return parts.join(' و');
  }
  function arabicNormalize(text) {
    text = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6F0));
    text = text.replace(/(\d+)[.,٫](\d+)/g, (m, a, b) => `${numberWords(+a)} فاصلة ${numberWords(+b)}`);
    text = text.replace(/\d+/g, (m) => ' ' + numberWords(+m) + ' ');
    text = text.replace(/ک/g, 'ك').replace(/[یېێ]/g, 'ي').replace(/[ہھۀە]/g, 'ه').replace(/ٱ/g, 'ا').replace(/ـ/g, '');
    return text.toLowerCase();
  }
  function arabicChunks(text, maxLen = 160) {
    const sentences = text.replace(/\r/g, '').split(/(?<=[.!?؟۔…:؛;])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
    const out = []; let cur = '';
    const push = (s) => { if (s) out.push(s); };
    for (const s of sentences) {
      if (s.length > maxLen) { // very long sentence: split at spaces
        push(cur); cur = '';
        let part = '';
        for (const w of s.split(/\s+/)) { if ((part + ' ' + w).length > maxLen) { push(part); part = w; } else part = part ? part + ' ' + w : w; }
        push(part); continue;
      }
      if ((cur + ' ' + s).length <= maxLen) cur = cur ? cur + ' ' + s : s; else { push(cur); cur = s; }
    }
    push(cur);
    return out;
  }
  function arabicIds(chunk) {
    const letters = [...arabicNormalize(chunk)].filter((c) => c in MMS_VOCAB).join('').replace(/ +/g, ' ').trim(); // diacritics fall out here
    const ids = [];
    for (const c of letters) ids.push(0, MMS_VOCAB[c]);
    ids.push(0);
    return ids.length > 1 ? ids : null;
  }

  async function synthesizeArabic(text, opts, onStatus, onChunk, cancelled) {
    const session = await initArabic(onStatus);
    const chunks = arabicChunks(text);
    const gap = Math.floor(0.28 * MMS_RATE);
    // Speed is applied by resampling, so faster/slower also shifts the pitch a little.
    const rate = Math.round(MMS_RATE * Math.max(0.7, Math.min(1.6, (opts.speed || 1.05) / 1.05)));
    let first = true;
    for (let i = 0; i < chunks.length; i++) {
      if (cancelled()) return;
      const ids = arabicIds(chunks[i]);
      if (!ids) continue;
      onStatus && onStatus(chunks.length > 1 ? `Generating speech ${i + 1}/${chunks.length}…` : 'Generating speech…');
      const t = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
      const m = new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length]);
      const res = await session.run({ input_ids: t, attention_mask: m });
      let out = Float32Array.from(res.waveform.data);
      if (!first) { const g = new Float32Array(gap + out.length); g.set(out, gap); out = g; }
      first = false;
      if (cancelled()) return;
      onChunk(out, rate);
    }
  }

  // Streams audio: onChunk(samples, rate) fires per sentence group so playback starts early.
  async function synthesize(text, lang, opts, onStatus, onChunk, cancelled) {
    if (lang === 'ar' && opts.arabic !== 'supertonic') return synthesizeArabic(text, opts, onStatus, onChunk, cancelled);
    await init(onStatus);
    if (!S.TTS_LANGS.includes(lang)) lang = 'na';
    const style = await loadStyle(opts.voice);
    const chunks = chunkText(text, lang === 'ko' || lang === 'ja' ? 120 : 300);
    const gap = Math.floor(0.3 * E.engine.sampleRate);
    for (let i = 0; i < chunks.length; i++) {
      if (cancelled()) return;
      onStatus && onStatus(chunks.length > 1 ? `Generating speech ${i + 1}/${chunks.length}…` : 'Generating speech…');
      const wav = await inferChunk(chunks[i], lang, style, opts.steps, opts.speed);
      let out = wav;
      if (i) { out = new Float32Array(gap + wav.length); out.set(wav, gap); }
      if (cancelled()) return;
      onChunk(out, E.engine.sampleRate);
    }
  }

  function reset() { E.engine = null; E.promise = null; E.styles = {}; mms = null; mmsPromise = null; }

  globalThis.SaysoEngine = { init, initArabic, synthesize, reset, isLoaded: () => !!E.engine, isLoading: () => !!E.promise && !E.engine };
})();
