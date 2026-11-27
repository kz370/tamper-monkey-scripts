// Sayso in-page UI: selection toolbar, translation card, status toast.
(() => {
  if (window.__saysoLoaded) return;
  window.__saysoLoaded = true;
  const S = globalThis.Sayso;

  let settings = { ...S.DEFAULTS };
  const site = location.hostname;
  const enabledHere = () => !settings.disabledSites.includes(site);

  /* ------------------------------------------------------------------ *
   * DOM (Shadow DOM so page CSS can't interfere)
   * ------------------------------------------------------------------ */
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const I = {
    speaker: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'),
    slow: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>'),
    lang: svg('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
    down: svg('<path d="m6 9 6 6 6-6"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  };

  const hostEl = document.createElement('div');
  hostEl.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
  const root = hostEl.attachShadow({ mode: 'closed' });
  root.innerHTML = `
  <style>
    :host{all:initial}
    #ui{--bg:#fff;--bg2:#f4f5f7;--bg3:#e8eaee;--fg:#16181d;--mut:#6b7280;--bd:#e3e5e9;--ac:#0d9488;--ac2:#e3f6f3;--acfg:#fff;
      --tbg:#16181d;--tfg:#f4f5f7;--err:#dc2626;--sh:0 12px 40px rgba(15,18,30,.18),0 2px 6px rgba(15,18,30,.08);
      font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Arabic",Tahoma,sans-serif;color:var(--fg)}
    #ui.dark{--bg:#1c1d21;--bg2:#26282d;--bg3:#30333a;--fg:#e8e9ec;--mut:#9aa0aa;--bd:#34373e;--ac:#2dd4bf;--ac2:#10332f;--acfg:#04201c;
      --tbg:#e8e9ec;--tfg:#16181d;--err:#f87171;--sh:0 12px 40px rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.3)}
    *{box-sizing:border-box;margin:0;padding:0}
    button,select{font:inherit;color:inherit}
    button{background:none;border:0;cursor:pointer}
    button:disabled{opacity:.4;cursor:default}
    button:active:not(:disabled){transform:translateY(1px)}
    svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    .grow{flex:1}
    .spin{width:14px;height:14px;flex:none;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:sp .8s linear infinite}
    @keyframes sp{to{transform:rotate(360deg)}}
    @keyframes pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}

    .bar{position:fixed;display:none;align-items:center;gap:2px;padding:4px;background:var(--bg);border:1px solid var(--bd);
      border-radius:14px;box-shadow:var(--sh);user-select:none;z-index:3;animation:pop .12s ease-out}
    .bar.on{display:flex}
    .bar button{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;font-size:13px;font-weight:500;white-space:nowrap}
    .bar button:hover{background:var(--bg2)}
    .bar button.ic{padding:6px 7px;color:var(--mut)}
    .bar .sep{width:1px;height:18px;background:var(--bd);margin:0 2px}

    .iconbtn{width:28px;height:28px;display:grid;place-items:center;border-radius:7px;color:var(--mut)}
    .iconbtn:hover:not(:disabled){background:var(--bg2);color:var(--fg)}
    .btn{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:8px;background:var(--bg2);font-size:13px;font-weight:500}
    .btn:hover:not(:disabled){background:var(--bg3)}
    .btn.primary{background:var(--ac);color:var(--acfg)}
    .btn.primary:hover:not(:disabled){filter:brightness(1.08)}
    .active{background:var(--ac2)!important;color:var(--ac)!important}
    .btn.primary.active{background:var(--ac)!important;color:var(--acfg)!important;filter:saturate(.8)}

    .card{position:fixed;display:none;flex-direction:column;width:380px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);
      background:var(--bg);border:1px solid var(--bd);border-radius:18px;box-shadow:var(--sh);overflow:hidden;z-index:2;animation:pop .14s ease-out}
    .card.on{display:flex}
    .card-hd{display:flex;align-items:center;gap:4px;padding:8px 8px 4px 14px;cursor:move;user-select:none}
    .hdt{font-size:13px;font-weight:650;letter-spacing:-.01em}
    .card-bd{overflow:auto;padding:0 14px 14px}
    .orig{display:flex;align-items:flex-start;gap:6px}
    .otext{flex:1;font-size:13px;color:var(--mut);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;
      cursor:pointer;unicode-bidi:plaintext;word-break:break-word;padding-top:4px}
    .otext.full{display:block}
    .langbar{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:6px;margin-top:12px;user-select:none}
    .lb{display:flex;align-items:center;gap:8px;min-width:0;padding:9px 10px 9px 12px;border-radius:12px;background:var(--bg2);border:1px solid transparent;font-size:13px;font-weight:600}
    .lb:hover{background:var(--bg3)}
    .lb.open{border-color:var(--ac);background:var(--bg2)}
    .lb .flag{width:22px;height:15px}
    .lb .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start}
    .lb .tg{font-size:10px;font-weight:600;padding:1px 6px;border-radius:999px;background:var(--ac2);color:var(--ac);flex:none}
    .lb > svg:last-child{width:13px;height:13px;color:var(--mut);margin-inline-start:auto}
    .lb .pk-ic{width:18px;height:18px}
    .arrow{color:var(--mut);display:grid;place-items:center}
    .result{margin-top:10px;padding:12px 14px;background:var(--bg2);border-radius:10px;font-size:16px;line-height:1.5;min-height:48px;
      white-space:pre-wrap;word-break:break-word;unicode-bidi:plaintext;user-select:text}
    .result.err{color:var(--err);font-size:13px}
    .note{font-size:12px;color:var(--mut);margin-top:8px}
    .note:empty{display:none}
    .note a{color:var(--ac);cursor:pointer;text-decoration:underline}
    .dict{margin-top:10px;display:grid;gap:4px;font-size:13px}
    .dict:empty{display:none}
    .drow{display:flex;gap:8px}
    .pos{flex:none;min-width:62px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);padding-top:2px}
    .actions{display:flex;gap:6px;margin-top:12px}
    .sk{height:12px;border-radius:6px;margin:5px 0;background:linear-gradient(90deg,var(--bg3) 25%,var(--bd) 50%,var(--bg3) 75%);
      background-size:200% 100%;animation:sh 1.1s linear infinite}
    .sk.s{width:55%}
    @keyframes sh{to{background-position:-200% 0}}

    .toast{position:fixed;right:20px;bottom:20px;display:none;align-items:center;gap:10px;padding:8px 8px 8px 14px;max-width:min(440px,calc(100vw - 40px));
      background:var(--tbg);color:var(--tfg);border-radius:11px;box-shadow:var(--sh);font-size:13px;z-index:5;animation:pop .14s ease-out}
    .toast.on{display:flex}
    .toast.err{background:var(--err);color:#fff}
    .toast .msg{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .toast button{display:flex;align-items:center;gap:5px;padding:5px 9px;border-radius:7px;background:rgba(127,127,127,.22);font-size:12px;font-weight:500}
    .toast button:hover{background:rgba(127,127,127,.35)}
    .panel{position:fixed;top:14px;right:14px;width:380px;max-width:calc(100vw - 28px);height:480px;display:none;
      border:1px solid var(--bd);border-radius:24px;background:var(--bg);color-scheme:normal;z-index:6;overflow:hidden;
      box-shadow:0 24px 70px rgba(10,14,25,.38),0 4px 14px rgba(10,14,25,.18)}
    .panel.on{display:block;animation:pop .16s ease-out}
    ${S.PICKER_CSS}
  </style>
  <div id="ui">
    <div class="bar" id="bar">
      <button id="bSpeak" title="Pronounce">${I.speaker}<span>Pronounce</span></button>
      <button id="bTrans" title="Translate">${I.lang}<span>Translate</span></button>
      <span class="sep"></span>
      <button class="ic" id="bSet" title="Sayso settings">${I.gear}</button>
    </div>

    <div class="card" id="card" role="dialog" aria-label="Translation">
      <div class="card-hd" id="cHd">
        <span class="hdt">kz Sayso</span><span class="grow"></span>
        <button class="iconbtn" id="cSet" title="Settings">${I.gear}</button>
        <button class="iconbtn" id="cClose" title="Close (Esc)">${I.x}</button>
      </div>
      <div class="card-bd">
        <div class="orig"><div class="otext" id="cOrig" dir="auto" title="Click to expand"></div>
          <button class="iconbtn" id="cSpeakO" title="Pronounce original">${I.speaker}</button></div>
        <div class="langbar"><button class="lb" id="cFrom" title="Translate from"></button><span class="arrow">${I.arrow}</span><button class="lb" id="cTo" title="Translate into"></button></div>
        <div class="result" id="cRes" dir="auto"></div>
        <div class="note" id="cNote"></div>
        <div class="dict" id="cDict"></div>
        <div class="actions">
          <button class="btn primary" id="cSpeakT" title="Listen to the translation">${I.speaker}<span>Listen</span></button>
          <button class="btn" id="cSlow" title="Listen slowly">${I.slow}<span>Slow</span></button>
          <span class="grow"></span>
          <button class="btn" id="cCopy">${I.copy}<span>Copy</span></button>
        </div>
      </div>
    </div>

    <iframe class="panel" id="panel" title="kz Sayso"></iframe>

    <div class="toast" id="toast"><span class="spin" id="tSpin"></span><span class="msg" id="tMsg"></span>
      <button id="tStop">${I.stop}<span>Stop</span></button></div>
  </div>`;
  document.documentElement.appendChild(hostEl);

  const $ = (id) => root.getElementById(id);
  const ui = $('ui'), bar = $('bar'), cardEl = $('card'), toastEl = $('toast');

  /* ---------- theme ---------- */
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => ui.classList.toggle('dark', settings.theme === 'dark' || (settings.theme === 'auto' && mq.matches));
  mq.addEventListener('change', applyTheme);

  /* ---------- positioning ---------- */
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  function placeAt(el, rect, above) {
    const pad = 8, gap = 8, w = el.offsetWidth, h = el.offsetHeight;
    let y = above ? rect.top - h - gap : rect.bottom + gap;
    if (above && y < pad) y = rect.bottom + gap;
    if (!above && y + h > innerHeight - pad) y = rect.top - h - gap;
    el.style.top = clamp(y, pad, Math.max(pad, innerHeight - h - pad)) + 'px';
    el.style.left = clamp(rect.left + rect.width / 2 - w / 2, pad, Math.max(pad, innerWidth - w - pad)) + 'px';
  }
  const centerRect = () => ({ left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3, width: 0, height: 0 });

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(msg, { spin = false, stop = false, err = false, ms = 0 } = {}) {
    clearTimeout(toastTimer);
    $('tMsg').textContent = msg;
    $('tSpin').style.display = spin ? '' : 'none';
    $('tStop').style.display = stop ? '' : 'none';
    toastEl.classList.toggle('err', err);
    toastEl.classList.add('on');
    if (ms) toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() { clearTimeout(toastTimer); toastEl.classList.remove('on'); }

  /* ------------------------------------------------------------------ *
   * Speaking
   * ------------------------------------------------------------------ */
  const player = S.createPlayer();
  const audioCache = new Map();
  let speakSeq = 0, speaking = false, current = null, speakBtn = null;

  // The button that started speech shows the state: spinner while loading, stop while playing.
  const SPEAK_BTNS = { bSpeak: ['Pronounce', I.speaker], cSpeakT: ['Listen', I.speaker], cSlow: ['Slow', I.slow], cSpeakO: ['', I.speaker] };
  function paint(id, state) {
    const b = $(id), [label, icon] = SPEAK_BTNS[id];
    const ic = state === 'loading' ? '<span class="spin"></span>' : state === 'playing' ? I.stop : icon;
    const text = state === 'loading' ? 'Loading…' : state === 'playing' ? 'Stop' : label;
    b.innerHTML = ic + (label ? `<span>${text}</span>` : '');
    b.classList.toggle('active', state !== 'idle');
  }
  function setSpeaking(state, btnId) {
    speaking = state !== 'idle';
    if (btnId !== undefined && btnId !== speakBtn) { if (speakBtn) paint(speakBtn, 'idle'); speakBtn = btnId; }
    if (speakBtn) paint(speakBtn, state);
    if (state === 'idle') speakBtn = null;
  }
  function stopSpeaking() {
    speakSeq++;
    if (current) current.cancel();
    current = null;
    player.reset(); hideToast(); setSpeaking('idle');
  }
  const speakFrom = (btnId, text, lang, speed) => (speaking && speakBtn === btnId ? stopSpeaking() : speak(text, lang, btnId, speed));

  const detected = new Map();
  async function detectLang(text) {
    if (detected.has(text)) return detected.get(text);
    const r = await S.send({ type: 'translate', text: text.slice(0, 200), tl: settings.targets[0] });
    detected.set(text, r.src);
    return r.src;
  }

  function speak(text, lang, btnId = null, speedOverride) {
    if (!text) return;
    if (current) current.cancel();
    const id = ++speakSeq;
    player.unlock(); // inside the user gesture
    player.reset();
    setSpeaking('loading', btnId);
    toast('Preparing…', { spin: true, stop: true });
    const alive = () => id === speakSeq;
    (async () => {
      if (!lang) {
        toast('Detecting language…', { spin: true, stop: true });
        try { lang = await detectLang(text); } catch { lang = 'en'; }
        if (!alive()) return;
      }
      const opts = { voice: settings.voice, speed: speedOverride || settings.speed, steps: settings.steps, arabic: settings.arabicVoice };
      const arabicMms = S.baseLang(lang) === 'ar' && settings.arabicVoice !== 'supertonic'; // any dedicated Arabic voice
      if (S.baseLang(lang) === 'ar') lang = 'ar';
      const key = [opts.voice, opts.speed, opts.steps, opts.arabic, lang, text].join('|');
      const label = `Speaking ${S.langName(lang)}${S.canSpeak(lang) ? '' : ' (not officially supported)'} · ${arabicMms ? 'Arabic voice' : S.voiceName(opts.voice)}${speedOverride ? ' · slow' : ''}`;
      player.reset(() => { if (alive()) { hideToast(); setSpeaking('idle'); } });

      const hit = audioCache.get(key);
      if (hit) {
        hit.chunks.forEach((c) => player.push(c, hit.rate));
        setSpeaking('playing'); toast(label, { stop: true });
        return player.finish();
      }
      const chunks = []; let rate = 44100, started = false;
      current = S.speakStream({ text, lang, ...opts }, {
        onStatus: (m) => { if (alive() && !started) toast(m, { spin: true, stop: true }); },
        onChunk: (f, r) => {
          chunks.push(f); rate = r;
          if (!alive()) return;
          player.push(f, r); // play the first sentence while the rest is generated
          if (!started) { started = true; setSpeaking('playing'); toast(label, { stop: true }); }
        },
      });
      await current.promise;
      if (!alive()) return;
      current = null;
      audioCache.set(key, { chunks, rate });
      if (audioCache.size > 20) audioCache.delete(audioCache.keys().next().value);
      player.finish();
    })().catch((e) => {
      if (!alive() || e.message === 'cancelled') return;
      console.error('[Sayso]', e);
      current = null;
      setSpeaking('idle');
      toast(e.message || String(e), { err: true, ms: 7000 });
    });
  }

  /* ------------------------------------------------------------------ *
   * Selection + toolbar
   * ------------------------------------------------------------------ */
  function readSelection() {
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|url|email|)$/i.test(a.type)))) {
      try {
        const t = a.value.slice(a.selectionStart, a.selectionEnd).trim();
        if (t && t.length <= 5000) return { text: t, rect: a.getBoundingClientRect() };
      } catch {}
    }
    const s = getSelection();
    const text = s ? s.toString().trim() : '';
    if (!text || text.length > 5000 || !s.rangeCount) return null;
    const rect = s.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return null;
    return { text, rect };
  }

  let barSel = null;
  function showBar(sel) { barSel = sel; bar.classList.add('on'); placeAt(bar, sel.rect, true); }
  function hideBar() { bar.classList.remove('on'); }
  function maybeShowBar() {
    if (!enabledHere()) return;
    const s = readSelection();
    s ? showBar(s) : hideBar();
  }

  /* ------------------------------------------------------------------ *
   * Translation card
   * ------------------------------------------------------------------ */
  const cs = { text: '', src: null, sl: 'auto', lang: null, result: null, rect: null, moved: false };
  const fromHTML = () => {
    const chev = I.down;
    if (cs.sl !== 'auto') return `${S.flag(cs.sl)}<span class="nm">${S.esc(S.langName(cs.sl))}</span>${chev}`;
    return cs.src
      ? `${S.flag(cs.src)}<span class="nm">${S.esc(S.langName(cs.src))}</span><span class="tg">auto</span>${chev}`
      : `${S.AUTO_ITEM.icon}<span class="nm">Detecting…</span>${chev}`;
  };
  const paintDet = () => { $('cFrom').innerHTML = fromHTML(); };
  let trSeq = 0;

  function openCard(sel) {
    hideBar();
    cs.text = sel.text; cs.rect = sel.rect; cs.src = null; cs.result = null; cs.sl = settings.sourceLang;
    $('cOrig').textContent = sel.text;
    $('cOrig').classList.remove('full');
    paintDet();
    cardEl.classList.add('on');
    translateCard(settings.targets[0], true);
    if (!cs.moved) placeAt(cardEl, cs.rect, false);
  }
  function hideCard() { cardEl.classList.remove('on'); cs.moved = false; trSeq++; }
  const cardOpen = () => cardEl.classList.contains('on');
  function fitCard() {
    if (!cardOpen()) return;
    if (!cs.moved && cs.rect) return placeAt(cardEl, cs.rect, false);
    const r = cardEl.getBoundingClientRect();
    cardEl.style.top = clamp(r.top, 8, Math.max(8, innerHeight - r.height - 8)) + 'px';
  }

  function renderChips() {
    $('cTo').innerHTML = `${S.flag(cs.lang)}<span class="nm">${S.esc(S.langName(cs.lang))}</span>${I.down}`;
  }
  function renderLoading() {
    $('cRes').className = 'result';
    $('cRes').innerHTML = '<div class="sk"></div><div class="sk s"></div>';
    $('cNote').innerHTML = ''; $('cDict').innerHTML = '';
    ['cSpeakT', 'cSlow', 'cCopy'].forEach((i) => { $(i).disabled = true; });
  }
  function renderResult() {
    const r = cs.result;
    paintDet();
    $('cRes').className = 'result';
    $('cRes').textContent = r.text || '—';
    $('cNote').innerHTML = S.sameLang(cs.src, cs.lang)
      ? `Already in ${S.esc(S.langName(cs.lang))}. <a id="cAddLang">Add another language</a> to translate it.`
      : (S.canSpeak(cs.lang) ? '' : `${S.esc(S.langName(cs.lang))} can't be spoken by the voice model.`);
    const words = cs.text.split(/\s+/).length;
    $('cDict').innerHTML = settings.showDict && words <= 3 && r.dict.length
      ? r.dict.map((d) => `<div class="drow"><span class="pos">${S.esc(d.pos)}</span><span dir="auto">${d.terms.map(S.esc).join(', ')}</span></div>`).join('')
      : '';
    const speakable = !!r.text && S.canSpeak(cs.lang);
    $('cSpeakT').disabled = !speakable; $('cSlow').disabled = !speakable;
    $('cCopy').disabled = !r.text;
    fitCard();
  }

  async function translateCard(lang, auto) {
    const id = ++trSeq;
    cs.lang = lang; renderChips(); renderLoading();
    try {
      let r = await S.send({ type: 'translate', text: cs.text, tl: lang, sl: cs.sl });
      if (id !== trSeq) return;
      cs.src = r.src;
      detected.set(cs.text, r.src);
      if (auto && S.sameLang(r.src, lang)) {
        const alt = settings.targets.find((t) => !S.sameLang(t, r.src));
        if (alt) {
          cs.lang = lang = alt; renderChips();
          r = await S.send({ type: 'translate', text: cs.text, tl: alt, sl: cs.sl });
          if (id !== trSeq) return;
        }
      }
      cs.result = r; renderResult();
      if (auto && settings.autoSpeak && r.text && S.canSpeak(lang) && !S.sameLang(cs.src, lang)) speak(r.text, lang, 'cSpeakT');
    } catch (e) {
      if (id !== trSeq) return;
      $('cRes').className = 'result err';
      $('cRes').textContent = e.message || String(e);
      paintDet();
    }
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */
  const openSettings = () => { hideBar(); S.send({ type: 'openSettings' }).catch((e) => toast(e.message, { err: true, ms: 5000 })); };

  bar.addEventListener('mousedown', (e) => e.preventDefault()); // keep the page selection
  $('bSpeak').onclick = () => barSel && speakFrom('bSpeak', barSel.text);
  $('bTrans').onclick = () => barSel && openCard(barSel);
  $('bSet').onclick = openSettings;

  $('cClose').onclick = hideCard;
  $('cSet').onclick = openSettings;
  $('cOrig').onclick = () => { $('cOrig').classList.toggle('full'); fitCard(); };
  $('cSpeakO').onclick = () => speakFrom('cSpeakO', cs.text, cs.src);
  $('cSpeakT').onclick = () => cs.result && speakFrom('cSpeakT', cs.result.text, cs.lang);
  $('cSlow').onclick = () => cs.result && speakFrom('cSlow', cs.result.text, cs.lang, Math.max(0.7, settings.speed * 0.7));
  $('cCopy').onclick = async () => {
    if (!cs.result) return;
    let ok = false;
    try { await navigator.clipboard.writeText(cs.result.text); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = cs.result.text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
    }
    $('cCopy').innerHTML = ok ? `${I.check}<span>Copied</span>` : `${I.x}<span>Copy failed</span>`;
    setTimeout(() => { $('cCopy').innerHTML = `${I.copy}<span>Copy</span>`; }, 1400);
  };
  // Both language buttons open the same searchable list; your languages come first.
  function langMenu(btn, { items, selected, placeholder, onPick }) {
    btn.classList.add('open');
    S.openPicker({ anchor: btn, container: ui, items, selected, placeholder, onPick });
    const t = setInterval(() => { if (!root.querySelector('.pk')) { btn.classList.remove('open'); clearInterval(t); } }, 150);
  }
  $('cFrom').onclick = () => langMenu($('cFrom'), {
    items: S.langItems(settings.targets, { auto: true }), selected: cs.sl, placeholder: 'Translate from…',
    onPick: (c) => { cs.sl = c; cs.src = c === 'auto' ? null : c; paintDet(); translateCard(cs.lang || settings.targets[0], false); },
  });
  $('cTo').onclick = () => langMenu($('cTo'), {
    items: S.langItems(settings.targets), selected: cs.lang, placeholder: 'Translate into…',
    onPick: (c) => translateCard(c, false),
  });
  $('cNote').addEventListener('click', (e) => { if (e.target.id === 'cAddLang') openSettings(); });
  $('tStop').onclick = stopSpeaking;

  (() => { // drag the card by its header
    const hd = $('cHd'); let d = null;
    hd.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const r = cardEl.getBoundingClientRect();
      d = { x: e.clientX - r.left, y: e.clientY - r.top }; e.preventDefault();
    });
    addEventListener('mousemove', (e) => {
      if (!d) return;
      cs.moved = true;
      cardEl.style.left = clamp(e.clientX - d.x, 0, innerWidth - 40) + 'px';
      cardEl.style.top = clamp(e.clientY - d.y, 0, innerHeight - 40) + 'px';
    }, true);
    addEventListener('mouseup', () => { d = null; }, true);
  })();

  const inUI = (e) => e.composedPath().includes(hostEl);
  document.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || inUI(e)) return;
    const t = settings.trigger;
    if (t === 'select' || (t === 'alt' && e.altKey)) setTimeout(maybeShowBar, 10);
  }, true);
  document.addEventListener('dblclick', (e) => {
    if (inUI(e)) return;
    if (settings.trigger === 'dblclick' || (settings.trigger === 'alt' && e.altKey)) setTimeout(maybeShowBar, 10);
  }, true);
  document.addEventListener('keyup', (e) => {
    if (settings.trigger === 'select' && e.shiftKey && !inUI(e)) setTimeout(maybeShowBar, 10);
  }, true);
  document.addEventListener('mousedown', (e) => {
    if (inUI(e)) return;
    hideBar();
    if (panelOpen()) closePanel();
    if (settings.closeOnOutside) hideCard();
    else S.closePicker();
  }, true);
  addEventListener('scroll', hideBar, { capture: true, passive: true });
  addEventListener('resize', () => { hideBar(); fitCard(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (S.closePicker()) return;
    if (panelOpen()) closePanel();
    else if (cardOpen()) hideCard();
    else if (speaking) stopSpeaking();
    hideBar();
  }, true);

  // Context menu / keyboard shortcut (from the service worker). These work even where the toolbar is off.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'togglePanel') {
      panelOpen() ? closePanel() : openPanel();
      sendResponse({ ok: true });
      return false;
    }
    if (!msg || msg.type !== 'action') return false;
    const sel = readSelection();
    const text = msg.text || (sel && sel.text);
    if (!text) { toast('Select some text first.', { ms: 2500 }); sendResponse({ ok: false }); return false; }
    if (msg.action === 'speak') speak(text);
    else openCard({ text, rect: sel && sel.text === text ? sel.rect : centerRect() });
    sendResponse({ ok: true });
    return false;
  });

  /* ---------- floating panel (the toolbar icon) ---------- */
  const panelEl = $('panel');
  const panelOpen = () => panelEl.classList.contains('on');
  function closePanel() { panelEl.classList.remove('on'); panelEl.removeAttribute('src'); }
  function openPanel() {
    hideBar();
    panelEl.src = chrome.runtime.getURL('popup.html?panel=1');
    panelEl.classList.add('on');
  }
  addEventListener('message', (e) => {
    if (e.origin !== new URL(chrome.runtime.getURL('')).origin || !e.data) return;
    if (e.data.sayso === 'closePanel') closePanel();
    else if (e.data.sayso === 'panelHeight') panelEl.style.height = clamp(Math.ceil(e.data.h), 300, innerHeight - 28) + 'px';
  });

  /* ---------- settings ---------- */
  S.getSettings().then((s) => { settings = s; applyTheme(); });
  S.onSettings((s) => {
    settings = s; applyTheme();
    if (!enabledHere()) hideBar();
    if (cardOpen()) renderChips();
  });
})();
