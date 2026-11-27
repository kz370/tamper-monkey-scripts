// Toolbar popup: From/To languages, quick pronounce/translate box, per-site on/off.
(async () => {
  const S = globalThis.Sayso, UI = globalThis.SaysoUI, I = UI.I;
  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-i]').forEach((el) => { el.outerHTML = I[el.dataset.i] || ''; });

  const inPanel = window.parent !== window;           // floating panel on a page (not Chrome's own popup window)
  if (inPanel) document.documentElement.classList.add('panel');
  const closeSelf = () => (inPanel ? parent.postMessage({ sayso: 'closePanel' }, '*') : window.close());
  // Chrome's popup is only as tall as its content, which would clip a dropdown. So the popup grows while a
  // dropdown is open and shrinks back afterwards, instead of keeping empty space under the Voice button.
  S.pickerKeepOnResize = true;
  S.pickerForceBelow = true;        // dropdowns always open downward, under their button
  const POPUP_OPEN_H = 490;         // room for a full list below the From/To buttons
  S.pickerLimit = () => {
    document.body.style.minHeight = POPUP_OPEN_H + 'px';
    void document.body.offsetHeight;
    return POPUP_OPEN_H;
  };
  new MutationObserver(() => { if (!document.querySelector('.pk')) document.body.style.minHeight = ''; }).observe(document.body, { childList: true });
  if (inPanel) { // let the page size the panel to its content so there is no empty space
    const report = () => parent.postMessage({ sayso: 'panelHeight', h: document.documentElement.scrollHeight }, '*');
    new ResizeObserver(report).observe(document.body); report();
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.pk')) closeSelf(); });
  }
  let settings = await S.getSettings();
  UI.applyTheme(settings.theme);

  /* ---------- this site on/off ---------- */
  let host = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const u = new URL(tab.url);
    if (/^https?:$/.test(u.protocol)) host = u.hostname;
  } catch {}
  if (host) {
    $('siteName').textContent = host.replace(/^www\./, '');
    $('siteOn').checked = !settings.disabledSites.includes(host);
    $('siteOn').onchange = async (e) => {
      const list = settings.disabledSites.filter((h) => h !== host);
      if (!e.target.checked) list.push(host);
      settings = await S.saveSettings({ disabledSites: list });
      $('status').textContent = e.target.checked ? `On for ${host}` : `Off for ${host} — right-click still works`;
    };
  } else $('siteRow').hidden = true;

  /* ---------- quick selects ---------- */
  const retranslate = () => { if ($('text').value.trim() && !$('out').hidden) translate(); };
  const fromBtn = UI.pickerButton($('from'), {
    getItems: () => S.langItems([], { auto: true }), get: () => settings.sourceLang, placeholder: 'Search languages…',
    onPick: async (v) => { settings = await S.saveSettings({ sourceLang: v }); syncSwap(); retranslate(); },
  });
  const toBtn = UI.pickerButton($('lang'), {
    getItems: () => S.langItems(settings.targets), get: () => settings.targets[0], placeholder: 'Search languages…',
    onPick: async (v) => {
      settings = await S.saveSettings({ targets: [v, ...settings.targets.filter((t) => t !== v)] });
      retranslate();
    },
  });
  // Swap needs a real source language (auto-detect has nothing to swap to).
  const syncSwap = () => {
    $('swap').disabled = settings.sourceLang === 'auto';
    $('swap').title = settings.sourceLang === 'auto' ? 'Pick a source language to swap' : 'Swap languages';
  };
  $('swap').onclick = async () => {
    const from = settings.sourceLang, to = settings.targets[0];
    settings = await S.saveSettings({ sourceLang: to, targets: [from, ...settings.targets.filter((t) => t !== from)] });
    fromBtn.repaint(); toBtn.repaint(); syncSwap(); retranslate();
  };
  syncSwap();

  /* ---------- pronounce / translate box ---------- */
  const text = () => $('text').value.trim();
  let last = null;
  async function translate() {
    const t = text(); if (!t) return $('text').focus();
    $('out').hidden = false;
    $('outText').className = 'result';
    $('outText').innerHTML = '<div class="sk"></div><div class="sk s"></div>';
    $('outLang').textContent = '';
    try {
      let tl = settings.targets[0];
      const sl = settings.sourceLang;
      let r = await S.send({ type: 'translate', text: t, tl, sl });
      if (S.sameLang(r.src, tl)) {
        const alt = settings.targets.find((x) => !S.sameLang(x, r.src));
        if (alt) { tl = alt; r = await S.send({ type: 'translate', text: t, tl, sl }); }
      }
      last = { text: r.text, lang: tl };
      $('outText').textContent = r.text;
      $('outLang').textContent = `${S.langName(r.src)} → ${S.langName(tl)}`;
      $('outSpeak').disabled = !S.canSpeak(tl);
    } catch (e) { $('outText').className = 'result err'; $('outText').textContent = e.message; }
  }
  $('trans').onclick = translate;
  $('speak').onclick = () => (text() ? UI.speak($('speak'), text(), settings.sourceLang === 'auto' ? null : settings.sourceLang, {}, $('status')) : $('text').focus());
  $('text').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); translate(); } };
  $('outSpeak').onclick = () => last && UI.speak($('outSpeak'), last.text, last.lang, {}, $('status'));
  $('outCopy').onclick = async () => {
    if (!last) return;
    await navigator.clipboard.writeText(last.text).catch(() => {});
    $('outCopy').innerHTML = I.check; setTimeout(() => { $('outCopy').innerHTML = I.copy; }, 1200);
  };
  $('settings').onclick = () => { chrome.runtime.openOptionsPage(); closeSelf(); };

  // Prefill with whatever is selected on the page (if the page allows scripts).
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => String(getSelection() || '').trim().slice(0, 5000) });
    if (res && res.result) $('text').value = res.result;
  } catch {}
  $('text').focus();

  /* ---------- model status ---------- */
  async function refresh() {
    const [st, keys] = await Promise.all([S.send({ type: 'engineStatus' }).catch(() => ({})), S.db.keys().catch(() => [])]);
    const cached = S.MODEL_FILES.every((k) => keys.includes(k) || keys.includes('local:' + k));
    $('mDot').className = 'dot ' + (st.loaded ? 'ok' : st.loading ? 'busy' : cached ? 'ok' : '');
    $('mText').textContent = st.loaded ? 'Voice ready' : st.loading ? 'Loading voice…' : cached ? 'Voice downloaded' : 'Voice downloads on first use';
  }
  chrome.runtime.onMessage.addListener((m) => {
    if (m && m.target === 'ui' && m.type === 'engineProgress') {
      if (m.msg === 'ready') refresh();
      else { $('mDot').className = 'dot busy'; $('mText').textContent = m.msg; }
    }
    return false;
  });
  refresh();
})();
