// Themed, searchable dropdown used by the page card, the settings page and the popup.
// Replaces native <select>, whose open list ignores the dark theme.
(() => {
  const S = globalThis.Sayso;
  if (S.openPicker) return;

  S.PICKER_CSS = `
    .flag{display:inline-block;width:20px;height:14px;border-radius:3px;flex:none;box-shadow:0 0 0 1px rgba(127,127,127,.35);vertical-align:middle}
    .flag-x{display:inline-grid;place-items:center;font:700 8px/1 system-ui,sans-serif;background:#8b8f98;color:#fff;box-shadow:none}
    .pk{position:fixed;z-index:2147483647;width:290px;max-width:calc(100vw - 16px);display:flex;flex-direction:column;
      background:var(--card,var(--bg,#fff));color:var(--fg,#16181d);border:1px solid var(--bd,#e3e5e9);border-radius:16px;
      box-shadow:0 16px 48px rgba(15,18,30,.28),0 2px 8px rgba(15,18,30,.12);overflow:hidden;
      font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Arabic",sans-serif}
    .pk *{box-sizing:border-box;margin:0;padding:0}
    .pk-s[hidden]{display:none}
    .pk-s{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--bd,#e3e5e9);color:var(--mut,#6b7280)}
    .pk-s svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;flex:none}
    .pk-s input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--fg,#16181d);font:inherit;font-size:14px}
    .pk-s input::placeholder{color:var(--mut,#6b7280)}
    .pk-l{overflow:auto;max-height:272px;padding:4px}
    .pk-g{padding:8px 10px 4px;font-size:11px;font-weight:650;text-transform:uppercase;letter-spacing:.06em;color:var(--mut,#6b7280)}
    .pk-i{display:flex;align-items:center;gap:10px;width:100%;padding:7px 10px;border:0;border-radius:10px;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
    .pk-i.hi{background:var(--bg2,#f1f2f5)}
    .pk-i.sel{color:var(--ac,#0d9488);font-weight:600}
    .pk-n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .pk-n small{color:var(--mut,#6b7280);font-size:12px;font-weight:400;margin-inline-start:6px}
    .pk-t{font-size:10px;padding:1px 6px;border-radius:999px;background:var(--bg3,#e6e8ec);color:var(--mut,#6b7280);font-weight:500;flex:none}
    .pk-ck{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;flex:none}
    .pk-e{padding:16px;text-align:center;color:var(--mut,#6b7280);font-size:13px}
    .pk-ic{width:20px;height:20px;flex:none;fill:none;stroke:var(--ac,#0d9488);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .pk-av{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;font-size:11px;flex:none}
  `;
  const SEARCH = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const CHECK = '<svg class="pk-ck" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
  let closeCurrent = null, currentAnchor = null;

  // Returns true if a picker was open (so Esc can close it before closing the card).
  S.closePicker = () => { if (!closeCurrent) return false; closeCurrent(); return true; };

  // items: [{code, name, native?, icon?, tag?, group?}]. Returns a close function.
  S.openPicker = ({ anchor, container, items, selected, placeholder = 'Search…', onPick, above = false, search = true, below = S.pickerForceBelow }) => {
    // Clicking the button of the list that is already open closes it (a toggle), instead of reopening it.
    if (closeCurrent && currentAnchor === anchor) { S.closePicker(); return () => {}; }
    S.closePicker();
    const el = document.createElement('div');
    el.className = 'pk';
    el.innerHTML = `<div class="pk-s"${search ? '' : ' hidden'}>${SEARCH}<input placeholder="${S.esc(placeholder)}" autocomplete="off" spellcheck="false"></div><div class="pk-l"></div>`;
    if (!search) { el.tabIndex = -1; el.style.outline = 'none'; }
    (container || document.body).appendChild(el);
    const input = el.querySelector('input'), list = el.querySelector('.pk-l');
    let shown = [], hi = 0;

    const render = () => {
      const q = input.value.trim().toLowerCase();
      shown = items.filter((i) => !q || i.name.toLowerCase().includes(q) || (i.native || '').toLowerCase().includes(q) || String(i.code).toLowerCase().startsWith(q));
      if (hi >= shown.length) hi = Math.max(0, shown.length - 1);
      let html = '', grp = null;
      shown.forEach((i, n) => {
        if (i.group && i.group !== grp && !q) { grp = i.group; html += `<div class="pk-g">${S.esc(i.group)}</div>`; }
        const sel = i.code === selected;
        html += `<button class="pk-i${n === hi ? ' hi' : ''}${sel ? ' sel' : ''}" data-n="${n}">${i.icon || ''}<span class="pk-n">${S.esc(i.name)}${i.native && i.native !== i.name ? `<small>${S.esc(i.native)}</small>` : ''}</span>${i.tag ? `<span class="pk-t">${S.esc(i.tag)}</span>` : ''}${sel ? CHECK : ''}</button>`;
      });
      list.innerHTML = html || '<div class="pk-e">No matching language</div>';
    };
    const scrollHi = () => { const b = list.querySelector('.hi'); if (b) b.scrollIntoView({ block: 'nearest' }); };
    const pick = (n) => { const it = shown[n]; if (!it) return; close(); onPick(it.code, it); };

    // position next to the anchor; flip/clamp so it never leaves the screen
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth;
    const chrome_ = search ? 50 : 8; // search bar + borders
    // The toolbar popup reports a taller window than it shows, so trust the page's own height there.
    const limit = S.pickerLimit ? S.pickerLimit() : innerHeight;
    const roomBelow = limit - r.bottom - 12, roomAbove = r.top - 12;
    const wantH = Math.min(272, items.length * 36 + 40) + chrome_;
    // open below only if the whole list fits there; otherwise use whichever side has more room
    const openAbove = !below && (above || (roomBelow < wantH && roomAbove > roomBelow));
    const room = openAbove ? roomAbove : roomBelow;
    list.style.maxHeight = Math.max(110, Math.min(272, room - chrome_)) + 'px';
    render(); // fill the list first, or the height below is measured as an empty box
    const h = el.offsetHeight;
    let y = openAbove ? r.top - h - 6 : r.bottom + 6;
    y = Math.max(8, Math.min(y, limit - h - 8));
    el.style.top = y + 'px';
    el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';

    input.oninput = () => { hi = 0; render(); };
    // keep page shortcuts (YouTube, Gmail…) from reacting while typing in the search box
    ['keydown', 'keyup', 'keypress'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(shown.length - 1, hi + 1); render(); scrollHi(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(0, hi - 1); render(); scrollHi(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(hi); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    list.addEventListener('mousemove', (e) => {
      const b = e.target.closest('.pk-i');
      if (!b || +b.dataset.n === hi) return;
      const old = list.querySelector('.hi'); if (old) old.classList.remove('hi');
      hi = +b.dataset.n; b.classList.add('hi');
    });
    list.addEventListener('click', (e) => { const b = e.target.closest('.pk-i'); if (b) pick(+b.dataset.n); });
    el.addEventListener('mousedown', (e) => { if (e.target !== input) e.preventDefault(); }); // keep focus in the search box

    const away = (e) => { const p = e.composedPath(); if (!p.includes(el) && !p.includes(anchor)) close(); };
    const onScroll = (e) => { if (!e.composedPath().includes(el)) close(); };
    const onResize = () => close();
    document.addEventListener('mousedown', away, true);
    addEventListener('scroll', onScroll, true);
    if (!S.pickerKeepOnResize) addEventListener('resize', onResize); // the toolbar popup resizes itself while open
    function close() {
      if (closeCurrent !== close) return;
      closeCurrent = null; currentAnchor = null;
      document.removeEventListener('mousedown', away, true);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('resize', onResize);
      el.remove();
    }
    closeCurrent = close; currentAnchor = anchor;
    const selIdx = items.findIndex((i) => i.code === selected);
    if (selIdx >= 0) hi = Math.max(0, items.indexOf(items[selIdx]));
    render(); scrollHi(); (search ? input : el).focus();
    return close;
  };

  // Language items: your languages first (grouped), then all the rest alphabetically.
  S.AUTO_ITEM = { code: 'auto', name: 'Auto-detect', native: '', group: '',
    icon: '<svg class="pk-ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>' };
  S.langItems = (mine = [], { exclude = [], auto = false } = {}) => {
    const mk = (c, group) => ({ code: c, name: S.ALL_LANGS[c], native: S.NATIVE[c], icon: S.flag(c), group, tag: S.canSpeak(c) ? '' : 'text only' });
    if (auto) return [S.AUTO_ITEM, ...S.langItems(mine, { exclude }).map((i) => ({ ...i, group: i.group || 'All languages' }))];
    const mineList = mine.filter((c) => S.ALL_LANGS[c] && !exclude.includes(c));
    const rest = Object.keys(S.ALL_LANGS).filter((c) => !mineList.includes(c) && !exclude.includes(c)).sort((a, b) => S.ALL_LANGS[a].localeCompare(S.ALL_LANGS[b]));
    return [...mineList.map((c) => mk(c, 'Your languages')), ...rest.map((c) => mk(c, mineList.length ? 'All languages' : ''))];
  };
})();
