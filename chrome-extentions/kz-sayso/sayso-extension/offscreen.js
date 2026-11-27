// Offscreen document: hosts the voice engine once for the whole browser.
// Pages talk to it through runtime ports ("tts"); the service worker controls its lifetime.
(() => {
  const S = globalThis.Sayso;
  const Engine = globalThis.SaysoEngine;

  const multiThread = new URLSearchParams(location.search).get('mt') === '1' && self.crossOriginIsolated;
  ort.env.wasm.wasmPaths = chrome.runtime.getURL('vendor/');
  ort.env.wasm.proxy = false;
  ort.env.wasm.numThreads = multiThread ? Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;

  let lastUse = Date.now(), busy = 0, queue = Promise.resolve();

  // progress for the side panel (throttled; it is broadcast to every extension page)
  let lastBroadcast = 0;
  const broadcast = (msg, force) => {
    const n = Date.now();
    if (!force && n - lastBroadcast < 250) return;
    lastBroadcast = n;
    chrome.runtime.sendMessage({ target: 'ui', type: 'engineProgress', msg }).catch(() => {});
  };

  const status = () => ({
    running: true, loaded: Engine.isLoaded(), loading: Engine.isLoading(), busy: busy > 0, lastUse,
    threads: ort.env.wasm.numThreads, isolated: self.crossOriginIsolated,
  });

  // A failure while starting multi-threaded WASM: ask the service worker to restart us single-threaded.
  function initFailed(e) {
    const network = /HTTP \d|fetch|network/i.test((e && e.message) || '');
    if (ort.env.wasm.numThreads > 1 && !Engine.isLoaded() && !network) {
      chrome.runtime.sendMessage({ target: 'bg', type: 'threadsFailed' }).catch(() => {});
      return true;
    }
    return false;
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'tts') return;
    let gone = false;
    port.onDisconnect.addListener(() => { gone = true; });
    const post = (m) => { if (!gone) { try { port.postMessage(m); } catch { gone = true; } } };

    port.onMessage.addListener((req) => {
      if (req.type !== 'speak') return;
      post({ type: 'status', msg: busy ? 'Waiting for the previous sentence…' : 'Preparing…' });
      busy++;
      queue = queue.then(async () => {
        lastUse = Date.now();
        try {
          if (gone) return;
          let lastSt = 0;
          await Engine.synthesize(req.text, req.lang, req,
            (msg) => { const n = Date.now(); if (n - lastSt > 200) { lastSt = n; post({ type: 'status', msg }); } broadcast(msg); },
            (f, rate) => post({ type: 'chunk', pcm: S.encodePCM(f), rate }),
            () => gone);
          post({ type: 'done' });
          broadcast('ready', true);
        } catch (e) {
          console.error('[Sayso engine]', e);
          const retry = initFailed(e);
          post({ type: 'error', error: e && e.message ? e.message : String(e), retry });
        } finally { busy--; lastUse = Date.now(); }
      });
    });
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.target !== 'offscreen') return false;
    (async () => {
      switch (msg.type) {
        case 'ping': return { ok: true };
        case 'status': return status();
        case 'load':
          lastUse = Date.now();
          try { await Engine.init((m) => broadcast(m)); } catch (e) { initFailed(e); throw e; }
          broadcast('ready', true);
          return status();
        case 'reset': Engine.reset(); return status();
        default: throw new Error('Unknown engine request: ' + msg.type);
      }
    })().then(sendResponse, (e) => sendResponse({ error: e.message || String(e) }));
    return true;
  });
})();
