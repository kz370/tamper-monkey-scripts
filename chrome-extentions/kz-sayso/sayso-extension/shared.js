// Shared helpers for every part of Sayso: content script, side panel, offscreen engine and service worker.
(() => {
  if (globalThis.Sayso) return;
  const S = {};

  // Languages the Supertonic 3 voice model can speak.
  S.TTS_LANGS = ['en','ko','ja','ar','bg','cs','da','de','el','es','et','fi','fr','hi','hr','hu','id','it','lt','lv','nl','pl','pt','ro','ru','sk','sl','sv','tr','uk','vi'];
  S.LANG_NAMES = {
    en:'English', ko:'Korean', ja:'Japanese', ar:'Arabic', bg:'Bulgarian', cs:'Czech', da:'Danish', de:'German',
    el:'Greek', es:'Spanish', et:'Estonian', fi:'Finnish', fr:'French', hi:'Hindi', hr:'Croatian', hu:'Hungarian',
    id:'Indonesian', it:'Italian', lt:'Lithuanian', lv:'Latvian', nl:'Dutch', pl:'Polish', pt:'Portuguese',
    ro:'Romanian', ru:'Russian', sk:'Slovak', sl:'Slovenian', sv:'Swedish', tr:'Turkish', uk:'Ukrainian', vi:'Vietnamese',
  };
  // Translation-only languages (the voice model can't speak them).
  S.EXTRA_LANGS = { 'zh-CN':'Chinese (Simplified)', 'zh-TW':'Chinese (Traditional)', he:'Hebrew', fa:'Persian', ur:'Urdu', bn:'Bengali', th:'Thai', ms:'Malay', sr:'Serbian' };
  S.ALL_LANGS = { ...S.LANG_NAMES, ...S.EXTRA_LANGS };
  S.VOICES = ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5'];
  S.MODEL_FILES = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'];

  S.DEFAULTS = {
    targets: ['en'],       // preferred translation languages, in priority order
    arabicVoice: 'google', // 'google' (online) | 'mms' (on-device) | 'supertonic'
    arabicChosen: false,   // true once the user picked an Arabic voice themselves
    sourceLang: 'auto',    // language to translate from ('auto' = detect it)
    voice: 'F1',
    speed: 1.05,
    steps: 5,
    trigger: 'select',     // 'select' | 'dblclick' | 'alt' | 'off'
    autoSpeak: false,
    showDict: true,
    closeOnOutside: false,
    theme: 'auto',         // 'auto' | 'light' | 'dark'
    unloadMinutes: 15,     // free the model from memory after this much idle time (0 = never)
    threads: true,         // use several CPU cores when possible
    disabledSites: [],     // hostnames where the selection toolbar stays hidden
    onboarded: false,
  };

  /* ---------- settings (chrome.storage.sync) ---------- */
  S.normalize = (s) => {
    const o = { ...S.DEFAULTS, ...(s || {}) };
    if (!Array.isArray(o.targets) || !o.targets.length) o.targets = ['en'];
    if (!Array.isArray(o.disabledSites)) o.disabledSites = [];
    if (o.arabicVoice === 'mms' && !o.arabicChosen) o.arabicVoice = 'google'; // earlier default
    return o;
  };
  S.getSettings = async () => S.normalize((await chrome.storage.sync.get('settings')).settings);
  S.saveSettings = async (patch) => {
    const next = { ...(await S.getSettings()), ...patch };
    await chrome.storage.sync.set({ settings: next });
    return next;
  };
  S.onSettings = (cb) => chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'sync' && c.settings) cb(S.normalize(c.settings.newValue));
  });

  /* ---------- small helpers ---------- */
  S.baseLang = (x) => { x = (x || '').toLowerCase(); return x.startsWith('zh') ? x : x.split('-')[0]; };
  S.sameLang = (a, b) => S.baseLang(a) === S.baseLang(b);
  S.canSpeak = (l) => S.TTS_LANGS.includes(S.baseLang(l));
  S.langName = (c) => S.ALL_LANGS[c] || S.ALL_LANGS[S.baseLang(c)] || (c || '').toUpperCase();
  // Friendly names for the model's voice styles.
  S.VOICE_NAMES = { F1:'Lina', F2:'Maya', F3:'Nora', F4:'Sara', F5:'Zoe', M1:'Adam', M2:'Leo', M3:'Omar', M4:'Sam', M5:'Theo' };
  S.voiceName = (v) => S.VOICE_NAMES[v] || v;
  S.voiceKind = (v) => (v[0] === 'F' ? 'Female' : 'Male');
  S.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

  // Message the service worker. Throws on {error}.
  S.send = async (msg) => {
    let r;
    try { r = await chrome.runtime.sendMessage({ target: 'bg', ...msg }); }
    catch (e) {
      if (/context invalidated/i.test(e.message)) throw new Error('Sayso was updated. Reload this page to keep using it.');
      throw e;
    }
    if (r && r.error) throw new Error(r.error);
    return r;
  };

  /* ---------- PCM transport (runtime messaging is JSON, so audio travels as base64 int16) ---------- */
  S.encodePCM = (f32) => {
    const i16 = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) i16[i] = Math.max(-1, Math.min(1, f32[i])) * 32767;
    const u8 = new Uint8Array(i16.buffer);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  S.decodePCM = (b64) => {
    const s = atob(b64);
    const u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    const i16 = new Int16Array(u8.buffer);
    const f = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
    return f;
  };

  /* ---------- gapless audio player (Web Audio) ---------- */
  S.createPlayer = () => {
    let ctx = null, nodes = [], nextT = 0, finished = false, onDone = null;
    const unlock = () => {
      if (!ctx) ctx = new AudioContext();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    };
    return {
      unlock,
      reset(cb) {
        for (const n of nodes) { n.onended = null; try { n.stop(); } catch {} }
        nodes = []; nextT = 0; finished = false; onDone = cb || null;
      },
      push(samples, rate) {
        const c = unlock();
        const buf = c.createBuffer(1, samples.length, rate);
        buf.copyToChannel(samples, 0);
        const s = c.createBufferSource();
        s.buffer = buf; s.connect(c.destination);
        const t = Math.max(c.currentTime + 0.03, nextT);
        s.start(t); nextT = t + buf.duration;
        nodes.push(s);
        s.onended = () => { nodes = nodes.filter((x) => x !== s); if (!nodes.length && finished && onDone) onDone(); };
      },
      finish() { finished = true; if (!nodes.length && onDone) onDone(); },
    };
  };

  /* ---------- speech client: streams audio chunks from the offscreen engine ---------- */
  // Google online voice for Arabic: no model, plain Arabic in, audio out. Chunks are fetched one ahead so playback stays gapless.
  let decodeCtx = null;
  const splitForGoogle = (text, maxLen = 170) => {
    const parts = text.replace(/\r/g, '').split(/(?<=[.!?\u061F\u06D4\u2026:\u061B;,\u060C])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
    const out = []; let cur = '';
    const push = (s) => { if (s) out.push(s); };
    for (const s of parts) {
      if (s.length > maxLen) {
        push(cur); cur = '';
        let part = '';
        for (const w of s.split(/\s+/)) { if ((part + ' ' + w).length > maxLen) { push(part); part = w; } else part = part ? part + ' ' + w : w; }
        push(part); continue;
      }
      if ((cur + ' ' + s).length <= maxLen) cur = cur ? cur + ' ' + s : s; else { push(cur); cur = s; }
    }
    push(cur);
    return out;
  };
  async function googleSpeak(req, onStatus, onChunk, isCancelled) {
    const chunks = splitForGoogle(req.text);
    if (!chunks.length) return;
    if (!decodeCtx) decodeCtx = new AudioContext();
    const mul = Math.max(0.7, Math.min(1.6, (req.speed || 1.05) / 1.05)); // speed by resampling (pitch shifts a little)
    const fetchOne = (t) => { const p = S.send({ type: 'gtts', text: t, tl: 'ar' }); p.catch(() => {}); return p; };
    let next = fetchOne(chunks[0]);
    onStatus && onStatus('Getting the Arabic voice…');
    for (let i = 0; i < chunks.length; i++) {
      const r = await next;
      if (isCancelled()) return;
      if (i + 1 < chunks.length) next = fetchOne(chunks[i + 1]);
      const bin = atob(r.b64), bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      const buf = await decodeCtx.decodeAudioData(bytes.buffer);
      if (isCancelled()) return;
      let out = Float32Array.from(buf.getChannelData(0));
      if (i) { const g = new Float32Array(Math.floor(0.2 * buf.sampleRate) + out.length); g.set(out, g.length - out.length); out = g; }
      onChunk && onChunk(out, Math.round(buf.sampleRate * mul));
    }
  }

  S.speakStream = (req, { onStatus, onChunk } = {}) => {
    let port = null, cancelled = false, rejectNow = null;
    const promise = (async () => {
      if (req.lang === 'ar' && req.arabic === 'google') { await googleSpeak(req, onStatus, onChunk, () => cancelled); return; }
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 600));
        await S.send({ type: 'ensureEngine' });
        if (cancelled) throw new Error('cancelled');
        const r = await new Promise((resolve, reject) => {
          rejectNow = reject;
          let finished = false;
          port = chrome.runtime.connect({ name: 'tts' });
          port.onMessage.addListener((m) => {
            if (m.type === 'status') onStatus && onStatus(m.msg);
            else if (m.type === 'chunk') onChunk && onChunk(S.decodePCM(m.pcm), m.rate);
            else if (m.type === 'done' || m.type === 'error') {
              finished = true;
              resolve(m);
              try { port.disconnect(); } catch {}
            }
          });
          port.onDisconnect.addListener(() => {
            if (!finished) reject(new Error(cancelled ? 'cancelled' : 'The voice engine stopped unexpectedly. Try again.'));
          });
          port.postMessage({ type: 'speak', ...req });
        });
        if (r.type === 'done') return;
        if (!r.retry || attempt) throw new Error(r.error);
        onStatus && onStatus('Restarting the voice engine…');
      }
    })();
    return {
      promise,
      cancel() {
        cancelled = true;
        if (port) { try { port.disconnect(); } catch {} }
        if (rejectNow) rejectNow(new Error('cancelled'));
      },
    };
  };

  /* ---------- IndexedDB model cache (extension origin: shared by the engine and the side panel) ---------- */
  const DB_NAME = 'sayso-models';
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('files', mode);
      const q = fn(t.objectStore('files'));
      t.oncomplete = () => res(q && q.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  };
  S.db = {
    get: (k) => tx('readonly', (s) => s.get(k)).then((v) => v ?? null),
    put: (k, v) => tx('readwrite', (s) => s.put(v, k)),
    clear: () => tx('readwrite', (s) => s.clear()),
    keys: () => tx('readonly', (s) => s.getAllKeys()).then((v) => v || []),
  };

  globalThis.Sayso = S;
})();
