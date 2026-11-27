// Helpers shared by the settings page and the toolbar popup.
(() => {
  const S = globalThis.Sayso;
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const I = {
    speaker: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'),
    slow: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>'),
    lang: svg('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
    play: svg('<path d="m7 4 13 8-13 8z"/>'),
    stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    swap: svg('<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    up: svg('<path d="m18 15-6-6-6 6"/>'),
    down: svg('<path d="m6 9 6 6 6-6"/>'),
    grip: svg('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
    copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    dl: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
    power: svg('<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'),
    cpu: svg('<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>'),
    keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  };
  const VOICE_COLORS = { F1:'#dc2626', F2:'#f97316', F3:'#eab308', F4:'#14b8a6', F5:'#8b5cf6', M1:'#3b82f6', M2:'#0ea5e9', M3:'#22c55e', M4:'#4f46e5', M5:'#64748b' };

  const pkStyle = document.createElement('style');
  pkStyle.textContent = S.PICKER_CSS + `
    .pkbtn{display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;border:1px solid var(--bd);border-radius:12px;background:var(--card);font-size:14px;text-align:start;cursor:pointer}
    .pkbtn:hover{background:var(--bg2)}
    .pkbtn:focus-visible,.pkbtn.open{border-color:var(--ac);box-shadow:0 0 0 3px var(--ac2)}
    .pkbtn .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .pkbtn .nm small{color:var(--mut);margin-inline-start:6px;font-size:12px}
    .pkbtn svg.chev{width:14px;height:14px;color:var(--mut)}`;
  document.head.appendChild(pkStyle);

  // A button that opens the picker. getItems() -> items, get() -> selected code, onPick(code).
  function pickerButton(btn, { getItems, get, onPick, placeholder, search = true }) {
    const paint = (code) => {
      const it = getItems().find((i) => i.code === code);
      btn.innerHTML = (it ? (it.icon || '') + `<span class="nm">${S.esc(it.name)}${it.native && it.native !== it.name ? `<small>${S.esc(it.native)}</small>` : ''}</span>` : '<span class="nm">Choose…</span>') + I.down;
      btn.querySelector('svg:last-child').classList.add('chev');
    };
    btn.classList.add('pkbtn');
    btn.type = 'button';
    btn.onclick = () => {
      btn.classList.add('open');
      S.openPicker({ anchor: btn, items: getItems(), selected: get(), placeholder, search, onPick: (c) => { onPick(c); paint(c); } });
      const t = setInterval(() => { if (!document.querySelector('.pk')) { btn.classList.remove('open'); clearInterval(t); } }, 150);
    };
    paint(get());
    return { repaint: () => paint(get()) };
  }

  function applyTheme(theme) {
    const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  }

  let noticeEl = null, noticeT = 0;
  function notice(msg, err) {
    if (!noticeEl) { noticeEl = document.createElement('div'); noticeEl.className = 'notice'; document.body.appendChild(noticeEl); }
    noticeEl.innerHTML = (err ? '' : I.check) + `<span>${S.esc(msg)}</span>`;
    noticeEl.classList.toggle('err', !!err);
    noticeEl.classList.add('on');
    clearTimeout(noticeT);
    noticeT = setTimeout(() => noticeEl.classList.remove('on'), err ? 5000 : 1600);
  }

  // One speech at a time per page. The button that started it shows loading/stop state; click again = stop.
  const player = S.createPlayer();
  let job = null, activeBtn = null, seq = 0;
  const btnState = new WeakMap();
  function paint(btn, state, statusEl, msg) {
    if (!btnState.has(btn)) btnState.set(btn, btn.innerHTML);
    btn.classList.toggle('active', state !== 'idle');
    if (state === 'idle') btn.innerHTML = btnState.get(btn);
    else {
      const hasLabel = /<span/.test(btnState.get(btn));
      btn.innerHTML = (state === 'loading' ? '<span class="spin"></span>' : I.stop) + (hasLabel ? `<span>${state === 'loading' ? 'Loading…' : 'Stop'}</span>` : '');
    }
    if (statusEl) statusEl.textContent = msg || '';
  }
  function stop() {
    seq++;
    if (job) job.cancel();
    job = null; player.reset();
    if (activeBtn) paint(activeBtn.btn, 'idle', activeBtn.statusEl);
    activeBtn = null;
  }
  async function speak(btn, text, lang, opts = {}, statusEl = null) {
    if (activeBtn && activeBtn.btn === btn) return stop();
    stop();
    if (!text) return;
    const id = ++seq, alive = () => id === seq;
    activeBtn = { btn, statusEl };
    player.unlock();
    paint(btn, 'loading', statusEl, 'Preparing…');
    try {
      const s = await S.getSettings();
      if (!lang) lang = (await S.send({ type: 'translate', text: text.slice(0, 200), tl: s.targets[0] })).src;
      if (!alive()) return;
      let started = false;
      player.reset(() => { if (alive()) { paint(btn, 'idle', statusEl); activeBtn = null; } });
      job = S.speakStream({ text, lang, voice: opts.voice || s.voice, speed: opts.speed || s.speed, steps: opts.steps || s.steps, arabic: s.arabicVoice }, {
        onStatus: (m) => { if (alive() && !started && statusEl) statusEl.textContent = m; },
        onChunk: (f, r) => {
          if (!alive()) return;
          player.push(f, r);
          if (!started) { started = true; paint(btn, 'playing', statusEl, ''); }
        },
      });
      await job.promise;
      if (alive()) { job = null; player.finish(); }
    } catch (e) {
      if (!alive() || e.message === 'cancelled') return;
      paint(btn, 'idle', statusEl); activeBtn = null;
      notice(e.message || String(e), true);
    }
  }

  globalThis.SaysoUI = { I, VOICE_COLORS, applyTheme, notice, speak, stop, pickerButton };
})();
