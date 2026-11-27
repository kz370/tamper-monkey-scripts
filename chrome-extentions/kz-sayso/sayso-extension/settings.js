// Sayso settings page. Every change saves immediately.
(async () => {
  const S = globalThis.Sayso, UI = globalThis.SaysoUI, I = UI.I;
  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-i]').forEach((el) => { el.outerHTML = I[el.dataset.i] || ''; });

  let settings = await S.getSettings();
  UI.applyTheme(settings.theme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => UI.applyTheme(settings.theme));

  async function save(patch, quiet) {
    settings = await S.saveSettings(patch);
    if (!quiet) UI.notice('Saved');
  }

  /* ------------------------------------------------------------------ *
   * Languages
   * ------------------------------------------------------------------ */
  function renderLangs() {
    const t = settings.targets;
    $('langList').innerHTML = t.map((c, i) => `
      <li draggable="true" data-i="${i}">
        <span class="grip" title="Drag to reorder">${I.grip}</span>
        <span class="n">${i + 1}</span>
        ${S.flag(c)}
        <span class="nm">${S.esc(S.langName(c))}${S.NATIVE[c] && S.NATIVE[c] !== S.langName(c) ? ` <small class="mut">${S.esc(S.NATIVE[c])}</small>` : ''}${i === 0 ? ' <span class="tag">main</span>' : ''}</span>
        ${S.canSpeak(c) ? '' : '<span class="tag" title="Translation works, but the voice can\'t speak it">text only</span>'}
        <button class="iconbtn" data-a="up" title="Move up" ${i === 0 ? 'disabled' : ''}>${I.up}</button>
        <button class="iconbtn" data-a="down" title="Move down" ${i === t.length - 1 ? 'disabled' : ''}>${I.down}</button>
        <button class="iconbtn" data-a="rm" title="Remove" ${t.length === 1 ? 'disabled' : ''}>${I.x}</button>
      </li>`).join('');
  }
  const moveLang = (from, to) => {
    const t = [...settings.targets];
    if (to < 0 || to >= t.length || from === to) return;
    const [x] = t.splice(from, 1); t.splice(to, 0, x);
    save({ targets: t }).then(() => { renderLangs(); renderWelcome(); });
  };
  $('langList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const i = +b.closest('li').dataset.i;
    if (b.dataset.a === 'up') moveLang(i, i - 1);
    else if (b.dataset.a === 'down') moveLang(i, i + 1);
    else if (b.dataset.a === 'rm' && settings.targets.length > 1) {
      save({ targets: settings.targets.filter((_, j) => j !== i) }).then(() => { renderLangs(); renderPicker(); renderWelcome(); });
    }
  });
  // drag & drop reorder
  let dragFrom = -1;
  $('langList').addEventListener('dragstart', (e) => { const li = e.target.closest('li'); dragFrom = +li.dataset.i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
  $('langList').addEventListener('dragend', () => { dragFrom = -1; document.querySelectorAll('.langs li').forEach((l) => l.classList.remove('drag', 'over')); });
  $('langList').addEventListener('dragover', (e) => {
    const li = e.target.closest('li'); if (!li || dragFrom < 0) return;
    e.preventDefault();
    document.querySelectorAll('.langs li').forEach((l) => l.classList.toggle('over', l === li));
  });
  $('langList').addEventListener('drop', (e) => { const li = e.target.closest('li'); if (li && dragFrom >= 0) { e.preventDefault(); moveLang(dragFrom, +li.dataset.i); } });

  // "Add a language" opens the themed, searchable list (flags, native names). Languages you already use are hidden.
  $('addLangBtn').onclick = () => {
    S.openPicker({
      anchor: $('addLangBtn'), items: S.langItems([], { exclude: settings.targets }), placeholder: 'Search languages…',
      onPick: (c) => save({ targets: [...settings.targets, c] }).then(() => { renderLangs(); renderWelcome(); }),
    });
  };

  /* ------------------------------------------------------------------ *
   * Voice
   * ------------------------------------------------------------------ */
  const PREVIEW = 'Hello! This is how I sound.';
  function voiceCards(el) {
    el.innerHTML = S.VOICES.map((v) => `
      <div class="vc${v === settings.voice ? ' on' : ''}" data-v="${v}" role="button" tabindex="0" title="Use ${S.voiceName(v)}">
        <button class="play" data-play="${v}" title="Hear ${S.voiceName(v)}">${I.play}</button>
        <span class="av" style="background:${UI.VOICE_COLORS[v]}">${S.voiceName(v)[0]}</span>
        <b>${S.voiceName(v)}</b><small>${S.voiceKind(v)}</small>
      </div>`).join('');
  }
  function bindVoices(el, statusEl) {
    el.addEventListener('click', (e) => {
      const play = e.target.closest('[data-play]');
      if (play) { e.stopPropagation(); UI.speak(play, PREVIEW, 'en', { voice: play.dataset.play }, statusEl); return; }
      const card = e.target.closest('.vc'); if (!card) return;
      save({ voice: card.dataset.v }).then(renderVoices);
    });
    el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('vc')) { e.preventDefault(); e.target.click(); } });
  }
  function renderVoices() {
    // update selection in place so a playing preview button keeps its state
    document.querySelectorAll('.vc').forEach((c) => c.classList.toggle('on', c.dataset.v === settings.voice));
  }
  voiceCards($('voices')); voiceCards($('wlVoices'));
  bindVoices($('voices'), $('testStatus')); bindVoices($('wlVoices'), $('tryStatus'));

  const qualityWord = (n) => (n <= 3 ? 'Fast' : n <= 8 ? 'Balanced' : n <= 14 ? 'High' : 'Best');
  function renderRanges() {
    $('speed').value = settings.speed; $('speedV').textContent = Number(settings.speed).toFixed(2) + '×';
    $('steps').value = settings.steps; $('stepsV').textContent = `${qualityWord(settings.steps)} (${settings.steps})`;
  }
  $('speed').oninput = (e) => { settings.speed = parseFloat(e.target.value); renderRanges(); };
  $('speed').onchange = (e) => save({ speed: parseFloat(e.target.value) });
  $('steps').oninput = (e) => { settings.steps = parseInt(e.target.value, 10); renderRanges(); };
  $('steps').onchange = (e) => save({ steps: parseInt(e.target.value, 10) });
  $('testSpeak').onclick = () => UI.speak($('testSpeak'), $('testText').value.trim(), null, {}, $('testStatus'));
  $('testText').onkeydown = (e) => { if (e.key === 'Enter') $('testSpeak').click(); };

  // Arabic gets its own voice: it reads plain text (no تشكيل needed) and is much clearer than Supertonic for Arabic.
  async function renderArabic() {
    $('arSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.arabicVoice));
    const keys = await S.db.keys().catch(() => []);
    const have = keys.includes('mms-ara.onnx') || keys.includes('local:mms-ara');
    $('arNote').textContent = settings.arabicVoice === 'google'
      ? 'Reads Arabic exactly as written, no تشكيل needed. Needs internet. The text goes to Google, the same service that translates it.'
      : settings.arabicVoice === 'mms'
        ? `Runs on your computer, but sounds more robotic. ${have ? 'Downloaded.' : 'Downloads once (about 114 MB) the first time you hear Arabic.'}`
        : 'Uses the voice picked above, which is weaker for Arabic.';
  }
  $('arSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) save({ arabicVoice: b.dataset.v, arabicChosen: true }).then(renderArabic); };

  /* ------------------------------------------------------------------ *
   * On web pages
   * ------------------------------------------------------------------ */
  const TRIGGERS = [
    ['select', 'I select any text', 'Buttons appear after every selection.'],
    ['dblclick', 'I double-click a word', 'Dragging to select stays quiet.'],
    ['alt', 'I hold Alt while selecting', 'Alt + select, or Alt + double-click.'],
    ['off', 'Never', 'Use right-click or shortcuts instead.'],
  ];
  function renderTriggers() {
    $('trig').innerHTML = TRIGGERS.map(([v, t, d]) => `
      <label class="opt${settings.trigger === v ? ' on' : ''}"><input type="radio" name="trig" value="${v}" ${settings.trigger === v ? 'checked' : ''}>
        <span><b>${t}</b><small>${d}</small></span></label>`).join('');
  }
  $('trig').onchange = (e) => save({ trigger: e.target.value }).then(renderTriggers);
  const toggles = { autoSpeak: 'autoSpeak', showDict: 'showDict', closeOut: 'closeOnOutside', threads: 'threads' };
  for (const [id, key] of Object.entries(toggles)) {
    $(id).onchange = async (e) => {
      await save({ [key]: e.target.checked });
      if (key === 'threads') { await S.send({ type: 'resetThreads' }).catch(() => {}); refreshModel(); }
    };
  }
  function renderTheme() { $('theme').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.theme)); }
  $('theme').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    save({ theme: b.dataset.v }).then(() => { renderTheme(); UI.applyTheme(settings.theme); });
  };

  function renderSites() {
    $('sites').innerHTML = settings.disabledSites.length
      ? settings.disabledSites.map((h) => `<span class="chip">${S.esc(h)}<button class="iconbtn" data-h="${S.esc(h)}" title="Turn back on">${I.x}</button></span>`).join('')
      : '<span class="mut small">None — Sayso is on everywhere.</span>';
  }
  $('sites').onclick = (e) => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    save({ disabledSites: settings.disabledSites.filter((h) => h !== b.dataset.h) }).then(renderSites);
  };
  $('siteForm').onsubmit = (e) => {
    e.preventDefault();
    let h = $('siteInput').value.trim().toLowerCase();
    try { if (h.includes('/')) h = new URL(h.includes('://') ? h : 'https://' + h).hostname; } catch {}
    if (!h || settings.disabledSites.includes(h)) return;
    $('siteInput').value = '';
    save({ disabledSites: [...settings.disabledSites, h] }).then(renderSites);
  };

  /* ------------------------------------------------------------------ *
   * Shortcuts
   * ------------------------------------------------------------------ */
  async function renderKeys() {
    const cmds = await chrome.commands.getAll();
    $('keys').innerHTML = cmds.filter((c) => c.description).map((c) =>
      `<div><span>${S.esc(c.description)}</span>${c.shortcut ? `<kbd>${S.esc(c.shortcut)}</kbd>` : '<span class="mut small">Not set</span>'}</div>`).join('');
  }
  $('editKeys').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  addEventListener('focus', renderKeys);

  /* ------------------------------------------------------------------ *
   * Voice model
   * ------------------------------------------------------------------ */
  const LOCAL_ROLES = [
    ['duration_predictor', /^duration_predictor.*\.onnx$/i], ['text_encoder', /^text_encoder.*\.onnx$/i],
    ['vector_estimator', /^vector_estimator.*\.onnx$/i], ['vocoder', /^vocoder.*\.onnx$/i],
    ['tts.json', /^tts\.json$/i], ['unicode_indexer.bin', /^unicode_indexer\.bin$/i],
    ['unicode_indexer.json', /^unicode_indexer\.json$/i], ['voice.bin', /^voice\.bin$/i],
  ];
  const mb = (b) => (b / 1048576 >= 1000 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB');
  function setModel(kind, state, detail, pill) {
    $('mDot').className = 'dot ' + kind; $('mState').textContent = state; $('mDetail').textContent = detail || '';
    $('pillDot').className = 'dot ' + kind; $('pillText').textContent = pill || state;
  }
  let loading = false;
  async function refreshModel() {
    if (loading) return;
    const [st, keys, est] = await Promise.all([
      S.send({ type: 'engineStatus' }).catch(() => ({ running: false })),
      S.db.keys().catch(() => []),
      navigator.storage.estimate().catch(() => ({ usage: 0 })),
    ]);
    const local = S.MODEL_FILES.every((k) => keys.includes('local:' + k));
    const cached = local || S.MODEL_FILES.every((k) => keys.includes(k));
    $('mDisk').textContent = est.usage > 1048576 ? `${mb(est.usage)} on disk` : '';
    $('mDelete').disabled = !keys.length;
    $('mUnload').disabled = !st.running;
    $('mLoad').disabled = !!st.loaded;
    $('mLoad').lastElementChild.textContent = cached ? 'Load now' : 'Download & load';
    $('mFill').parentElement.classList.remove('on');
    const cores = st.threads > 1 ? `Using ${st.threads} CPU cores.` : 'Using 1 CPU core.';
    if (st.loaded) setModel('ok', 'Ready', `Loaded in memory. ${cores}`, 'Voice ready');
    else if (st.loading) setModel('busy', 'Loading…', '', 'Loading voice…');
    else if (cached) setModel('ok', local ? 'Using files from your computer' : 'Downloaded', 'Loads automatically the moment you press Pronounce.', 'Voice downloaded');
    else setModel('', 'Not downloaded yet', 'Downloads automatically (~400 MB, once) the first time you press Pronounce — or download it now.', 'Voice not downloaded');
  }
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.target !== 'ui' || msg.type !== 'engineProgress') return false;
    if (msg.msg === 'ready') { loading = false; refreshModel(); return false; }
    const pct = /(\d+)%/.exec(msg.msg);
    setModel('busy', /Download/.test(msg.msg) ? 'Downloading…' : 'Loading…', msg.msg, pct ? `Downloading ${pct[1]}%` : 'Loading voice…');
    $('mFill').parentElement.classList.toggle('on', !!pct);
    if (pct) $('mFill').style.width = pct[1] + '%';
    return false;
  });
  $('pill').onclick = () => $('model').scrollIntoView({ behavior: 'smooth' });
  $('mLoad').onclick = async () => {
    loading = true; $('mLoad').disabled = true;
    setModel('busy', 'Starting…', '', 'Loading voice…');
    try { await S.send({ type: 'engineLoad' }); UI.notice('Voice model ready'); }
    catch (e) { UI.notice(e.message, true); }
    loading = false; refreshModel();
  };
  $('mUnload').onclick = async () => { await S.send({ type: 'engineUnload' }); UI.notice('Memory freed'); refreshModel(); };
  $('mImport').onclick = () => $('mFiles').click();
  $('mFiles').onchange = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setModel('busy', 'Importing…', 'Copying model files into the extension…');
    try {
      const found = [];
      for (const f of files) {
        // the Arabic voice lives in a folder named mms-tts-ara (file: model.onnx)
        if (/mms-tts-ara/i.test(f.webkitRelativePath || '') && /^model\.onnx$/i.test(f.name)) {
          await S.db.put('local:mms-ara', await f.arrayBuffer()); found.push('mms-ara'); continue;
        }
        const hit = LOCAL_ROLES.find(([, re]) => re.test(f.name));
        if (hit) { await S.db.put('local:' + hit[0], await f.arrayBuffer()); found.push(hit[0]); }
      }
      const missing = S.MODEL_FILES.filter((r) => !found.includes(r));
      const onlyArabic = found.includes('mms-ara') && !S.MODEL_FILES.some((r) => found.includes(r));
      if (onlyArabic) { await S.send({ type: 'engineReset' }); UI.notice('Arabic voice imported'); renderArabic(); }
      else if (!found.length) UI.notice('No voice model files found in that folder', true);
      else if (missing.length) UI.notice('That folder is missing: ' + missing.join(', '), true);
      else { await S.send({ type: 'engineReset' }); UI.notice('Model files imported'); }
    } catch (err) { UI.notice('Import failed: ' + err.message, true); }
    refreshModel();
  };
  let delArmed = 0;
  $('mDelete').onclick = async () => {
    const label = $('mDelete').lastElementChild;
    if (Date.now() - delArmed > 3000) { delArmed = Date.now(); label.textContent = 'Click again to delete'; setTimeout(() => { label.textContent = 'Delete download'; }, 3000); return; }
    delArmed = 0; label.textContent = 'Delete download';
    await S.send({ type: 'engineUnload' }).catch(() => {});
    await S.db.clear();
    UI.notice('Downloaded model deleted');
    refreshModel();
  };
  $('idle').onchange = (e) => save({ unloadMinutes: +e.target.value });

  /* ------------------------------------------------------------------ *
   * Welcome (first run)
   * ------------------------------------------------------------------ */
  const src = UI.pickerButton($('srcBtn'), {
    getItems: () => S.langItems(settings.targets, { auto: true }), get: () => settings.sourceLang, placeholder: 'Search languages…',
    onPick: (c) => save({ sourceLang: c }),
  });
  const wl = UI.pickerButton($('wlLang'), {
    getItems: () => S.langItems([]), get: () => settings.targets[0], placeholder: 'Search languages…',
    onPick: (c) => save({ targets: [c, ...settings.targets.filter((t) => t !== c)] }).then(renderLangs),
  });
  const renderWelcome = () => { wl.repaint(); src.repaint(); };
  $('trySpeak').onclick = () => UI.speak($('trySpeak'), $('tryText').value.trim(), null, {}, $('tryStatus'));
  $('tryTrans').onclick = async () => {
    const out = $('tryOut'); out.hidden = false; out.className = 'result'; out.innerHTML = '<div class="sk"></div><div class="sk s"></div>';
    try {
      const text = $('tryText').value.trim();
      let r = await S.send({ type: 'translate', text, tl: settings.targets[0] });
      if (S.sameLang(r.src, settings.targets[0]) && settings.targets[1]) r = await S.send({ type: 'translate', text, tl: settings.targets[1] });
      out.textContent = r.text;
    } catch (e) { out.className = 'result err'; out.textContent = e.message; }
  };
  const closeWelcome = () => { $('welcome').hidden = true; if (location.hash === '#welcome') history.replaceState(null, '', location.pathname); save({ onboarded: true }, true); };
  $('wlDone').onclick = () => { closeWelcome(); UI.notice("You're all set — double-click a word on any page"); };
  $('wlClose').onclick = closeWelcome;

  /* ------------------------------------------------------------------ *
   * Render + nav
   * ------------------------------------------------------------------ */
  function renderAll() {
    renderArabic(); renderLangs(); renderVoices(); renderRanges(); renderTriggers(); renderTheme(); renderSites(); renderWelcome();
    $('autoSpeak').checked = settings.autoSpeak; $('showDict').checked = settings.showDict;
    $('closeOut').checked = settings.closeOnOutside; $('threads').checked = settings.threads;
    $('idle').value = String(settings.unloadMinutes);
  }
  renderAll(); renderKeys(); refreshModel();
  if (!settings.onboarded || location.hash === '#welcome') $('welcome').hidden = false;
  setInterval(refreshModel, 5000);

  // changes made elsewhere (popup, another settings tab)
  S.onSettings((s) => { settings = s; renderAll(); UI.applyTheme(s.theme); });

  // highlight the section in view
  const links = [...document.querySelectorAll('.nav a')];
  const spy = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.dataset.s === en.target.id));
  }, { rootMargin: '-40% 0px -55% 0px' });
  links.forEach((a) => spy.observe($(a.dataset.s)));
})();
