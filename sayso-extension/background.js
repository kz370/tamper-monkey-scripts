// Sayso service worker: translation, engine lifecycle (offscreen document), context menu, shortcuts.
importScripts('shared.js');
const S = globalThis.Sayso;

/* ------------------------------------------------------------------ *
 * Offscreen engine lifecycle
 * ------------------------------------------------------------------ */
let creating = null;

async function hasOffscreen() {
  const c = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return c.length > 0;
}

const toOffscreen = (msg) => chrome.runtime.sendMessage({ target: 'offscreen', ...msg });

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creating) {
    creating = (async () => {
      const s = await S.getSettings();
      const { threadsFailed } = await chrome.storage.local.get('threadsFailed');
      const mt = s.threads && !threadsFailed ? 1 : 0;
      await chrome.offscreen.createDocument({
        url: `offscreen.html?mt=${mt}`,
        reasons: ['WORKERS'],
        justification: 'Runs the on-device text-to-speech model.',
      });
      // wait until its message listener is up
      for (let i = 0; i < 50; i++) {
        try { if ((await toOffscreen({ type: 'ping' }))?.ok) return; } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('The voice engine did not start.');
    })().finally(() => { creating = null; });
  }
  return creating;
}

async function closeOffscreen() {
  if (await hasOffscreen()) await chrome.offscreen.closeDocument();
}

/* ------------------------------------------------------------------ *
 * Translation (Google Translate public endpoint, no key)
 * ------------------------------------------------------------------ */
const trCache = new Map();
async function translate(text, tl, sl = 'auto') {
  const key = sl + '>' + tl + '|' + text;
  if (trCache.has(key)) return trCache.get(key);
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + encodeURIComponent(sl || 'auto') + '&dt=t&dt=bd&dj=1&tl=' +
    encodeURIComponent(tl) + '&q=' + encodeURIComponent(text);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  let data;
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`Translation service answered HTTP ${r.status}`);
    data = await r.json();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Translation timed out. Check your connection.' : e.message);
  } finally { clearTimeout(timer); }
  const raw = data.src || 'auto';
  const res = {
    text: (data.sentences || []).map((s) => s.trans || '').join(''),
    src: raw.toLowerCase().startsWith('zh') ? raw : raw.split('-')[0],
    dict: (data.dict || []).map((d) => ({ pos: d.pos || '', terms: (d.terms || []).slice(0, 8) })).filter((d) => d.terms.length),
  };
  trCache.set(key, res);
  if (trCache.size > 300) trCache.delete(trCache.keys().next().value);
  return res;
}

/* ------------------------------------------------------------------ *
 * Google online voice (same Google Translate service used for translation). One request = up to ~180 characters.
 * ------------------------------------------------------------------ */
async function gtts(text, tl) {
  const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + encodeURIComponent(tl) +
    '&total=1&idx=0&textlen=' + text.length + '&q=' + encodeURIComponent(text);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status === 429 ? 'Google is limiting voice requests right now. Try again in a minute, or change the Arabic voice in Settings.' : `Google voice answered HTTP ${r.status}. Change the Arabic voice in Settings.`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { b64: btoa(s) };
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Google voice timed out. Check your connection.' : e.message);
  } finally { clearTimeout(timer); }
}

/* ------------------------------------------------------------------ *
 * Messages from content scripts / side panel
 * ------------------------------------------------------------------ */
async function handle(msg) {
  switch (msg.type) {
    case 'translate': return translate(msg.text, msg.tl, msg.sl);
    case 'gtts': return gtts(msg.text, msg.tl);
    case 'ensureEngine': await ensureOffscreen(); return { ok: true };
    case 'engineStatus':
      if (!(await hasOffscreen())) return { running: false };
      try { return await toOffscreen({ type: 'status' }); } catch { return { running: false }; }
    case 'engineLoad': await ensureOffscreen(); return toOffscreen({ type: 'load' });
    case 'engineUnload': await closeOffscreen(); return { ok: true };
    case 'engineReset':
      if (await hasOffscreen()) await toOffscreen({ type: 'reset' });
      return { ok: true };
    case 'threadsFailed':
      await chrome.storage.local.set({ threadsFailed: true });
      await closeOffscreen();
      return { ok: true };
    case 'resetThreads':
      await chrome.storage.local.remove('threadsFailed');
      await closeOffscreen();
      return { ok: true };
    default: throw new Error('Unknown request: ' + msg.type);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'bg') return false;
  if (msg.type === 'openSettings') {
    chrome.runtime.openOptionsPage().finally(() => sendResponse({ ok: true }));
    return true;
  }
  handle(msg).then(sendResponse, (e) => sendResponse({ error: e.message || String(e) }));
  return true;
});

/* ------------------------------------------------------------------ *
 * Free memory: close the engine after the idle time chosen in settings
 * ------------------------------------------------------------------ */
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== 'idle' || !(await hasOffscreen())) return;
  const s = await S.getSettings();
  if (!s.unloadMinutes) return;
  try {
    const st = await toOffscreen({ type: 'status' });
    if (!st.busy && Date.now() - st.lastUse > s.unloadMinutes * 60000) await closeOffscreen();
  } catch {}
});

/* ------------------------------------------------------------------ *
 * Context menu, shortcuts, toolbar icon
 * ------------------------------------------------------------------ */
function setup() {
  chrome.alarms.create('idle', { periodInMinutes: 1 });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'speak', title: 'Pronounce “%s”', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'translate', title: 'Translate “%s”', contexts: ['selection'] });
  });
}
chrome.runtime.onInstalled.addListener((d) => {
  setup();
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('settings.html#welcome') });
});
chrome.runtime.onStartup.addListener(setup);

// Tabs opened before the extension was installed/updated have no content script yet: inject it.
async function sendToTab(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); }
  catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['shared.js', 'flags.js', 'picker.js', 'content.js'] });
      return await chrome.tabs.sendMessage(tabId, msg);
    } catch { /* restricted page such as chrome:// or the Web Store */ }
  }
}

// Toolbar icon: open the floating panel on the page. On pages that can't run scripts
// (chrome://, the Web Store…) fall back to Chrome's own popup window for that tab.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  const r = await sendToTab(tab.id, { type: 'togglePanel' });
  if (r && r.ok) return;
  await chrome.action.setPopup({ tabId: tab.id, popup: 'popup.html' });
  try { await chrome.action.openPopup(); } catch { /* older Chrome: the next click opens it */ }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;
  sendToTab(tab.id, { type: 'action', action: info.menuItemId, text: info.selectionText });
});

chrome.commands.onCommand.addListener((cmd, tab) => {
  if (!tab || !tab.id) return;
  sendToTab(tab.id, { type: 'action', action: cmd === 'pronounce-selection' ? 'speak' : 'translate' });
});
