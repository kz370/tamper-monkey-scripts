// Small hand-drawn SVG flags (simplified) + native language names.
// Drawn inline so they render on every OS (Windows has no flag emoji) and inside Shadow DOM.
(() => {
  const S = globalThis.Sayso;
  if (S.flag) return;
  const W = '#fff';
  const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const h = (...cs) => cs.map((c, i) => r(0, (i * 20) / cs.length, 30, 20 / cs.length + 0.05, c)).join('');
  const v = (...cs) => cs.map((c, i) => r((i * 30) / cs.length, 0, 30 / cs.length + 0.05, 20, c)).join('');
  const circ = (cx, cy, rad, c) => `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${c}"/>`;
  const star = (cx, cy, R, c) => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? R * 0.382 : R, a = ((-90 + i * 36) * Math.PI) / 180;
      pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
    }
    return `<polygon points="${pts.join(' ')}" fill="${c}"/>`;
  };
  const nordic = (bg, cross) => r(0, 0, 30, 20, bg) + r(8, 0, 4, 20, cross) + r(0, 8, 30, 4, cross);
  const stripes = (n, a, b) => Array.from({ length: n }, (_, i) => r(0, (i * 20) / n, 30, 20 / n + 0.05, i % 2 ? b : a)).join('');
  const shield = (x, fill) => `<path d="M${x} 5h5.5v5.5c0 2.6-2.75 4-2.75 4S${x} 13.1 ${x} 10.5z" fill="${fill}" stroke="#fff" stroke-width=".6"/>`;

  const F = {
    GB: r(0, 0, 30, 20, '#012169') + '<path d="M0 0 30 20M30 0 0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 30 20M30 0 0 20" stroke="#C8102E" stroke-width="1.4"/>' +
      r(12, 0, 6, 20, W) + r(0, 7, 30, 6, W) + r(13, 0, 4, 20, '#C8102E') + r(0, 8, 30, 4, '#C8102E'),
    KR: r(0, 0, 30, 20, W) + '<path d="M10 10a5 5 0 0 1 10 0z" fill="#CD2E3A"/><path d="M10 10a5 5 0 0 0 10 0z" fill="#0047A0"/>' +
      '<path d="M4 4.5l3 -2M5 6l3 -2M22 2.5l3 2M21 4l3 2M4 15.5l3 2M5 14l3 2M22 17.5l3 -2M21 16l3 -2" stroke="#000" stroke-width=".9"/>',
    JP: r(0, 0, 30, 20, W) + circ(15, 10, 6, '#BC002D'),
    SA: r(0, 0, 30, 20, '#006C35') + r(7, 6.5, 16, 2.2, W) + r(8, 12, 14, 1.2, W),
    BG: h(W, '#00966E', '#D62612'),
    CZ: h(W, '#D7141A') + '<path d="M0 0 15 10 0 20z" fill="#11457E"/>',
    DK: nordic('#C8102E', W),
    DE: h('#000', '#DD0000', '#FFCE00'),
    GR: stripes(9, '#0D5EAF', W) + r(0, 0, 11.1, 11.1, '#0D5EAF') + r(4.45, 0, 2.2, 11.1, W) + r(0, 4.45, 11.1, 2.2, W),
    ES: r(0, 0, 30, 20, '#AA151B') + r(0, 5, 30, 10, '#F1BF00'),
    EE: h('#0072CE', '#000', W),
    FI: nordic(W, '#002F6C'),
    FR: v('#002654', W, '#CE1126'),
    IN: h('#FF9933', W, '#138808') + '<circle cx="15" cy="10" r="2.5" fill="none" stroke="#000080" stroke-width=".8"/>',
    HR: h('#FF0000', W, '#171796') + r(12.5, 5, 5, 6.5, W) + r(12.5, 5, 1.67, 1.63, '#FF0000') + r(15.83, 5, 1.67, 1.63, '#FF0000') +
      r(14.17, 6.63, 1.67, 1.63, '#FF0000') + r(12.5, 8.26, 1.67, 1.63, '#FF0000') + r(15.83, 8.26, 1.67, 1.63, '#FF0000') + r(14.17, 9.89, 1.67, 1.63, '#FF0000'),
    HU: h('#CD2A3E', W, '#436F4D'),
    ID: h('#CE1126', W),
    IT: v('#009246', W, '#CE2B37'),
    LT: h('#FDB913', '#006A44', '#C1272D'),
    LV: r(0, 0, 30, 20, '#9E3039') + r(0, 8, 30, 4, W),
    NL: h('#AE1C28', W, '#21468B'),
    PL: h(W, '#DC143C'),
    PT: r(0, 0, 12, 20, '#046A38') + r(12, 0, 18, 20, '#DA291C') + circ(12, 10, 4, '#FFE900') + r(10.2, 7.7, 3.6, 4.6, '#DA291C') + r(10.9, 8.4, 2.2, 3, W),
    RO: v('#002B7F', '#FCD116', '#CE1126'),
    RU: h(W, '#0039A6', '#D52B1E'),
    SK: h(W, '#0B4EA2', '#EE1C25') + shield(7, '#EE1C25') + r(9.35, 6.3, 0.8, 6.5, W) + r(8, 8.2, 3.5, 0.8, W),
    SI: h(W, '#005DA4', '#ED1C24') + shield(6, '#005DA4'),
    SE: nordic('#006AA7', '#FECC02'),
    TR: r(0, 0, 30, 20, '#E30A17') + circ(11, 10, 5, W) + circ(12.3, 10, 4, '#E30A17') + star(18.2, 10, 2.6, W),
    UA: h('#0057B7', '#FFD700'),
    VN: r(0, 0, 30, 20, '#DA251D') + star(15, 10.5, 6, '#FFFF00'),
    CN: r(0, 0, 30, 20, '#EE1C25') + star(6, 6, 3.5, '#FFFF00') + star(11, 2.5, 1.1, '#FFFF00') + star(13, 5, 1.1, '#FFFF00') +
      star(13, 8.5, 1.1, '#FFFF00') + star(11, 11, 1.1, '#FFFF00'),
    TW: r(0, 0, 30, 20, '#FE0000') + r(0, 0, 15, 10, '#000095') + star(7.5, 5, 3.8, W) + circ(7.5, 5, 1.9, '#000095') + circ(7.5, 5, 1.5, W),
    IL: r(0, 0, 30, 20, W) + r(0, 2, 30, 2.5, '#0038B8') + r(0, 15.5, 30, 2.5, '#0038B8') +
      '<path d="M15 6.2 18.3 12H11.7zM15 13.8 11.7 8h6.6z" fill="none" stroke="#0038B8" stroke-width=".9"/>',
    IR: h('#239F40', W, '#DA0000') + circ(15, 10, 1.7, '#DA0000'),
    PK: r(0, 0, 30, 20, '#01411C') + r(0, 0, 7.5, 20, W) + circ(19, 10, 5, W) + circ(20.3, 8.8, 4.3, '#01411C') + star(21.6, 7.4, 1.8, W),
    BD: r(0, 0, 30, 20, '#006A4E') + circ(13.5, 10, 6, '#F42A41'),
    TH: r(0, 0, 30, 20, '#A51931') + r(0, 3.33, 30, 13.34, '#F4F5F8') + r(0, 6.67, 30, 6.66, '#2D2A4A'),
    MY: stripes(14, '#CC0001', W) + r(0, 0, 15, 11.4, '#010066') + circ(6, 5.7, 3.6, '#FFCC00') + circ(7.2, 5.7, 3, '#010066') + star(11, 5.7, 2.4, '#FFCC00'),
    RS: h('#C6363C', '#0C4076', W) + shield(7, '#C6363C') + r(9.35, 6.5, 0.8, 5.5, W),
  };
  const COUNTRY = {
    en:'GB', ko:'KR', ja:'JP', ar:'SA', bg:'BG', cs:'CZ', da:'DK', de:'DE', el:'GR', es:'ES', et:'EE', fi:'FI', fr:'FR', hi:'IN', hr:'HR',
    hu:'HU', id:'ID', it:'IT', lt:'LT', lv:'LV', nl:'NL', pl:'PL', pt:'PT', ro:'RO', ru:'RU', sk:'SK', sl:'SI', sv:'SE', tr:'TR', uk:'UA',
    vi:'VN', 'zh-CN':'CN', 'zh-TW':'TW', zh:'CN', he:'IL', iw:'IL', fa:'IR', ur:'PK', bn:'BD', th:'TH', ms:'MY', sr:'RS',
  };
  S.NATIVE = {
    en:'English', ko:'한국어', ja:'日本語', ar:'العربية', bg:'Български', cs:'Čeština', da:'Dansk', de:'Deutsch', el:'Ελληνικά', es:'Español',
    et:'Eesti', fi:'Suomi', fr:'Français', hi:'हिन्दी', hr:'Hrvatski', hu:'Magyar', id:'Bahasa Indonesia', it:'Italiano', lt:'Lietuvių',
    lv:'Latviešu', nl:'Nederlands', pl:'Polski', pt:'Português', ro:'Română', ru:'Русский', sk:'Slovenčina', sl:'Slovenščina', sv:'Svenska',
    tr:'Türkçe', uk:'Українська', vi:'Tiếng Việt', 'zh-CN':'简体中文', 'zh-TW':'繁體中文', he:'עברית', fa:'فارسی', ur:'اردو', bn:'বাংলা',
    th:'ไทย', ms:'Bahasa Melayu', sr:'Српски',
  };
  S.flag = (code) => {
    const body = F[COUNTRY[code] || COUNTRY[S.baseLang(code)]];
    return body
      ? `<svg class="flag" viewBox="0 0 30 20" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`
      : `<span class="flag flag-x">${S.esc((code || '?').slice(0, 2).toUpperCase())}</span>`;
  };
})();
