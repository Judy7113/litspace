/* LitSpace — 研究文獻探索
 * 單頁應用：資料來自 data.js；書庫存在 localStorage；PDF 與翻譯快取存在 IndexedDB。
 * 外部探索、PDF 下載與翻譯需要網路。 */
(() => {
'use strict';

/* ================= 介面語言：依翻譯表把畫面上的中文即時換掉 ================= */
const LANGS = [['zh', '繁體中文', 'zh-TW'], ['en', 'English', 'en'], ['fr', 'Français', 'fr'], ['ja', '日本語', 'ja'], ['ko', '한국어', 'ko'], ['my', 'မြန်မာ', 'my'], ['th', 'ไทย', 'th'], ['vi', 'Tiếng Việt', 'vi'], ['id', 'Bahasa Indonesia', 'id'], ['ms', 'Bahasa Melayu', 'ms']];
const LANG = (() => { const l = localStorage.getItem('ls-lang'); return LANGS.some(x => x[0] === l) ? l : 'zh'; })();
const LOC = LANGS.find(x => x[0] === LANG)[2];
const SPACED = !['zh', 'ja', 'th', 'my'].includes(LANG);
const I18N = { dict: null, max: 0, obs: null, done: new WeakMap(), outs: new Set() };
const RUN_RE = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef\u2026\u30fb\u2014\u2192\u2190\u00b7]+/g;
const HAS_CJK = /[\u3400-\u9fff]/;
function i18nRun(run) {
  const D = I18N.dict; const core = run.trim(); if (!HAS_CJK.test(core)) return run;
  if (D[core] != null) return D[core];
  let out = '', i = 0, hit = 0, cjk = 0;
  while (i < core.length) {
    let done = false;
    for (let L = Math.min(I18N.max, core.length - i); L >= 2; L--) { const k = core.substr(i, L); if (D[k] != null) { out += (SPACED && out && /[\w)”]$/.test(out) ? ' ' : '') + D[k]; hit += [...k].filter(c => HAS_CJK.test(c)).length; i += L; done = true; break; } }
    if (!done) { const c = core[i]; if (HAS_CJK.test(c)) cjk++; out += c; i++; }
  }
  return hit && hit >= cjk ? out : run;   // 翻不到一半以上多半是使用者自己打的字，保留原文
}
function i18nText(s) {
  if (!s || !I18N.dict || !HAS_CJK.test(s) || I18N.outs.has(s)) return s;
  let out = s.replace(RUN_RE, (m, off) => {
    let t = i18nRun(m); if (t === m || !SPACED) return t;
    const prev = s[off - 1], next = s[off + m.length];
    if (prev && /[\w)%]/.test(prev) && /^[\w(“"']/.test(t)) t = ' ' + t;
    if (next && /[\w(]/.test(next) && /[\w)”"'.,:]$/.test(t)) t = t + ' ';
    return t;
  });
  out = out.replace(/ {2,}/g, ' '); if (out !== s) I18N.outs.add(out); return out;
}
const I18N_SKIP = 'script,style,textarea,[contenteditable],[data-noi18n],.prose,.note,code.pj-in';
function i18nNode(root) {
  if (!I18N.dict || !root) return;
  const tx = n => { if (I18N.done.get(n) === n.nodeValue) return; const v = i18nText(n.nodeValue); I18N.done.set(n, v); if (v !== n.nodeValue) n.nodeValue = v; };
  if (root.nodeType === 3) { if (!root.parentElement || !root.parentElement.closest(I18N_SKIP)) tx(root); return; }
  if (root.nodeType !== 1 || root.closest(I18N_SKIP)) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => n.nodeType === 1 ? (n.matches(I18N_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT });
  const list = []; let n; while ((n = tw.nextNode())) list.push(n);
  list.forEach(tx);
  [root, ...root.querySelectorAll('[placeholder],[title],[aria-label]')].forEach(el => { if (el.closest && el.closest('[data-noi18n]')) return; ['placeholder', 'title', 'aria-label'].forEach(a => { const v = el.getAttribute && el.getAttribute(a); if (v && HAS_CJK.test(v)) el.setAttribute(a, i18nText(v)); }); });
}
async function i18nInit() {
  document.documentElement.lang = LOC;
  if (LANG === 'zh') return;
  try {
    const r = await fetch(`i18n/${LANG}.json?v=${(document.querySelector('script[src^="app.js"]') || {}).src?.split('v=')[1] || ''}`); I18N.dict = await r.json();
    I18N.max = Math.min(40, Math.max(...Object.keys(I18N.dict).map(k => k.length)));
    i18nNode(document.body); { const t = i18nText(document.title); if (t !== document.title) document.title = t; }
    I18N.obs = new MutationObserver(ms => ms.forEach(m => { if (m.type === 'characterData') i18nNode(m.target); else m.addedNodes.forEach(i18nNode); if (m.type === 'attributes') i18nNode(m.target); }));
    I18N.obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    new MutationObserver(() => { const t = i18nText(document.title); if (t !== document.title) document.title = t; }).observe(document.querySelector('title'), { childList: true });
  } catch (e) { console.warn('i18n', e); }
  document.documentElement.classList.remove('i18n-wait');
}
// 論文翻譯要翻成哪一種語言：預設跟介面語言一樣；英文介面預設翻成繁體中文
const TR_TO = () => { const t = localStorage.getItem('ls-trto'); return LANGS.some(x => x[2] === t) ? t : (LANG === 'en' ? 'zh-TW' : LOC); };

/* ================= 圖示 ================= */
const P = {
  video: '<rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h13v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H19v-5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  insight: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  note: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  quote: '<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>',
  share: '<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v8h14v-8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  compare: '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
  read: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z"/><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
  translate: '<path d="M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
  pdf: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  zoomin: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6M11 8v6"/>',
  zoomout: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
  lightbulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.7 1 2.5h6c0-.8.2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-2 0-.6-.3-1-.6-1.4-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  wand: '<path d="m4 20 11-11M14 4v3M12.5 5.5h3M19 9v3M17.5 10.5h3"/><path d="m13 8 3 3"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6"/>',
  scale: '<path d="M12 3v18M5 21h14M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z"/>',
  coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 15v2c0 1.7 2.7 3 6 3s6-1.3 6-3v-5c0-1.7-2.7-3-6-3"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4L3 9.5M3 4v5.5h5.5M4 13a8 8 0 0 0 14.5 4l2.5-2.5M21 20v-5.5h-5.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
};
const icon = (n, cls = '') => `<span class="i ${cls}"><svg viewBox="0 0 24 24">${P[n] || P.more}</svg></span>`;
const starSvg = f => `<svg viewBox="0 0 24 24" fill="${f ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="${P.star.match(/d="([^"]+)"/)[1]}"/></svg>`;

/* ================= 分類（低飽和單一色調） ================= */
const CATS = {
  genai:      { name: '生成式 AI 應用',   tone: '#2f78c4', icon: 'wand',      desc: '知識工作、平台、圖像生成與企業導入' },
  agent:      { name: 'AI Agent',         tone: '#2a8c6e', icon: 'bot',       desc: 'Agentic AI、AI 代理與量化研究' },
  decision:   { name: 'AI 決策',          tone: '#c08a1e', icon: 'scale',     desc: '演算法厭惡、AI 輔助決策與決策效果' },
  ethics:     { name: 'AI 倫理與治理',    tone: '#278592', icon: 'shield',    desc: '負責任 AI、倫理與治理' },
  theory:     { name: '生成式 AI 理論',   tone: '#4b5fae', icon: 'layers',    desc: '理論框架、研究方法論與綜述' },
  token:      { name: 'Token 經濟與 NFT', tone: '#b35680', icon: 'coins',     desc: 'Token 商業、NFT 與自主金融' },
  other:      { name: '其他主題',         tone: '#6f7480', icon: 'more',      desc: 'AI 採用、對話式 AI 與其他' },
};
const JCOL = { ISR: '#1f4f86', MISQ: '#8e2c2c', JMIS: '#1d5c4c', JAIS: '#4b3f7a', ISJ: '#22596b', EJIS: '#7a5b22', JSIS: '#33456e', JIT: '#6e3550', DSS: '#2c4a5a', 'I&M': '#8a4b26' };
const JPAL = ['#1e5797', '#386349', '#a03d28', '#604898', '#11696e', '#883553', '#36569a', '#8d5729', '#154f72'];
const STATUS = { want: { name: '想讀', icon: 'bookmark' }, reading: { name: '閱讀中', icon: 'clock' }, done: { name: '已讀', icon: 'check' } };

/* ================= 頭像：16 個角色＋底色＋配件 =================
 * 存成一個整數，書庫、共用專案、會議都沿用同一個欄位：
 * 0–15 是角色（舊帳號的 0–12 直接對應同一個角色），1000 以上是「角色＋底色＋配件」的組合。 */
const AVATARS = ['小機器人', '星際助理', '貓頭鷹博士', '橘貓', '研究熊', '靈狐', '白兔', '綠色小星人', '企鵝', '音樂機器人', '熊貓', '雲朵精靈', '小老虎', '雪豹', '小藍鯨', '水豚'];
const AV_BG = [['紫藤', '#e3dcff'], ['晴空', '#d6e8ff'], ['薄荷', '#cdf3ea'], ['奶油黃', '#ffefb0'], ['櫻花', '#ffdde6'], ['霧灰', '#e6eaf1'], ['白瓷', '#ffffff']];
const AV_SKY = [1, 0, 3, 3, 5, 4, 4, 2, 1, 2, 2, 4, 3, 0, 1, 2];
// 每個角色的 [寬, 高, 眼睛高度比例, 眼鏡寬度比例]；配件的高寬比
const AV_BOX = [[173, 163, .656, .295], [175, 150, .647, .326], [175, 140, .586, .36], [166, 151, .57, .367], [173, 155, .632, .376], [183, 167, .605, .344], [158, 174, .684, .38], [172, 165, .624, .366], [166, 151, .636, .373], [185, 142, .613, .308], [174, 139, .597, .345], [186, 148, .649, .317], [172, 155, .561, .366], [180, 145, .566, .361], [183, 156, .66, .372], [178, 161, .559, .382]];
const AV_PARTS = [['學士帽', 'top', .784], ['貝雷帽', 'top', .679], ['皇冠', 'top', .73], ['圓框眼鏡', 'spec', .503], ['太陽眼鏡', 'spec', .414], ['星星髮夾', 'pin', .742], ['藍領結', 'tie', .613], ['小雛菊', 'pin', 1.069]];
const AV_NONE = { top: -1, spec: -1, pin: -1, tie: -1 };
const avSrc = k => 'artwork/av/' + k + '.webp';
function avDec(n) {
  n = Math.floor(+n) || 0;
  if (n < 1000 || n >= 9064) { const role = ((n % 16) + 16) % 16; return { role, color: AV_SKY[role], ...AV_NONE }; }
  n -= 1000; const take = m => { const v = n % m; n = Math.floor(n / m); return v; };
  return { role: take(16), color: take(7), top: take(4) - 1, spec: [-1, 3, 4][take(3)], pin: [-1, 5, 7][take(3)], tie: take(2) ? 6 : -1 };
}
function avEnc(o) {
  if (o.color === AV_SKY[o.role] && o.top < 0 && o.spec < 0 && o.pin < 0 && o.tie < 0) return o.role;
  return 1000 + o.role + 16 * (o.color + 7 * (o.top + 1 + 4 * ([-1, 3, 4].indexOf(o.spec) + 3 * ([-1, 5, 7].indexOf(o.pin) + 3 * (o.tie < 0 ? 0 : 1)))));
}
function avArt(o) {
  const put = (k, x, y, w, ratio, deg = 0) => { const h = w * ratio; return `<image href="${avSrc(k)}" x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"${deg ? ` transform="rotate(${deg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"` : ''}/>`; };
  const part = (i, x, y, w, deg) => put('a' + i, x, y, w, AV_PARTS[i][2], deg);
  const [bw, bh, eye, spec] = AV_BOX[o.role]; const cap = o.top >= 0, tie = o.tie >= 0;
  const sc = Math.min(387 / bw, (cap ? 332 : 386) / bh, (cap && tie ? 344 : 380) / bw), w = bw * sc, h = bh * sc;
  const upper = 250 - h / 2 + (cap ? 34 : 2) - (tie ? 18 : 0);
  let s = `<rect width="500" height="500" fill="${AV_BG[o.color][1]}"/>` + put('r' + o.role, 250, upper + h / 2, w, bh / bw);
  if (cap) s += part(o.top, o.top === 1 ? 237 : 250, Math.max([117, 99, 83][o.top], upper + [7, 10, 0][o.top] + ([0, 6, 7, 14, 15].includes(o.role) ? h * .12 : 0)), [258, 256, 178][o.top], o.top === 1 ? -5.2 : 1.4);
  if (o.spec >= 0) s += part(o.spec, 250, upper + h * eye, Math.min(359, w * spec * (o.spec === 3 ? 1.99 : 2.09)) * (o.role === 2 || o.role === 4 ? 1.1 : 1));
  if (o.pin >= 0) s += part(o.pin, 250 + w * (o.top === 0 ? -.32 : .32), upper + h * (cap ? .235 : .175), o.pin === 7 ? 91 : 112, o.top === 0 ? -12 : 12);
  if (tie) s += part(6, 250, Math.min(432, upper + h - 2), 136, 2.3);
  return s;
}
function avatar(n, size = 36, label) {
  return `<span class="av" style="width:${size}px;height:${size}px" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><svg viewBox="0 0 500 500">${avArt(typeof n === 'object' && n ? n : avDec(n))}</svg></span>`;
}
/* 編輯頭像：先預覽，按「套用」才存 */
function avSheet() {
  ui.av = avDec(me().avatar);
  openSheet('<h3>編輯頭像</h3><p class="lead">選一個角色，再搭配底色和配件。專案成員和會議裡也會看到。</p><div id="avEd" class="av-ed"></div>');
  avDraw();
}
function avDraw(focus) {
  const o = ui.av, box = $('#avEd'); if (!box) return;
  const top = box.closest('.sheet').scrollTop;
  const cell = (k, v, on, name, pic) => `<button type="button" class="${on ? 'on' : ''}" data-action="av-set" data-k2="${k}" data-v="${v}" aria-pressed="${on}">${pic}<small>${name}</small></button>`;
  box.innerHTML = `<div class="av-now">${avatar(o, 132, AVATARS[o.role])}
      <div class="av-side"><b>${AVATARS[o.role]}</b><div class="av-bg" role="group" aria-label="底色">${AV_BG.map(([n, c], i) => `<button type="button" class="${o.color === i ? 'on' : ''}" style="background:${c}" data-action="av-set" data-k2="color" data-v="${i}" aria-pressed="${o.color === i}" aria-label="${n}" title="${n}"></button>`).join('')}</div>
      <button type="button" class="btn soft" data-action="av-rand">${icon('wand')}隨機搭配</button></div></div>
    <h4>角色</h4><div class="av-grid">${AVATARS.map((n, i) => cell('role', i, o.role === i, n, avatar(i, 56))).join('')}</div>
    <h4>配件<small>再按一次就取下</small></h4><div class="av-grid parts">${AV_PARTS.map(([n, slot], i) => cell('part', i, o[slot] === i, n, `<img src="${avSrc('a' + i)}" alt="">`)).join('')}</div>
    <div class="sheet-actions av-act"><button type="button" class="btn plain" data-action="av-clear" ${o.top + o.spec + o.pin + o.tie === -4 ? 'disabled' : ''}>卸下全部配件</button><button type="button" class="btn soft" data-action="close-sheet">取消</button><button type="button" class="btn" data-action="av-save">套用</button></div>`;
  hydrateIcons(); box.closest('.sheet').scrollTop = top;
  if (focus) { const el = box.querySelector(focus); el && el.focus({ preventScroll: true }); }
}

/* ================= 狀態 ================= */
const GUEST = 'litsearch-v2', PDFKEY = 'litsearch-pdfs';
let KEY = GUEST;
let S;
/* 重複文獻合併後，舊編號自動轉到保留的那一筆 */
const ALIAS = {"85":7,"96":17,"99":4,"104":1,"420010":4};
const canonId = id => ALIAS[id] != null ? String(ALIAS[id]) : String(id);
function migrateIds(st) {
  if (!st || !Object.keys(ALIAS).length) return;
  const moveKeys = o => { if (!o) return; for (const k of Object.keys(o)) { const n = canonId(k); if (n === k) continue; if (o[n] == null) o[n] = o[k]; else if (typeof o[n] === 'object' && typeof o[k] === 'object') o[n] = { ...o[k], ...o[n] }; delete o[k]; } };
  moveKeys(st.lib);
  if (st.pdfs) for (const k of Object.keys(st.pdfs)) { const n = canonId(k); if (n === k) continue; if (!st.pdfs[n]) { st.pdfs[n] = st.pdfs[k]; DB.tx('pdf', 'readonly', x => x.get(k)).then(v => v && DB.tx('pdf', 'readwrite', x => x.put(v, n))).catch(() => {}); } delete st.pdfs[k]; }
  const arr = a => a && [...new Set(a.map(canonId))];
  if (st.compare) st.compare = arr(st.compare); if (st.history) st.history = arr(st.history);
  (st.proj || []).forEach(p => moveKeys(p.items));
  for (const k in st.tbl || {}) { moveKeys(st.tbl[k].cells); moveKeys(st.tbl[k].off); }
}
function loadState(key = GUEST) {
  KEY = key;
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  if (!S || typeof S !== 'object') {
    S = { lib: {}, custom: [], history: [], theme: null };
  }
  S.lib ||= {}; S.custom ||= []; S.proj ||= []; S.pref ||= { cats: [], kw: [], done: false }; S.rdp ||= { theme: 'white', font: 'serif', size: 16, lh: 1.8 }; S.history ||= []; S.compare ||= []; S.tr ||= 'google';
  S.profile ||= { name: '', avatar: 0 };
  // PDF 檔存在這台電腦，不隨帳號同步
  try { S.pdfs = JSON.parse(localStorage.getItem(PDFKEY)) || S.pdfs || {}; } catch { S.pdfs = S.pdfs || {}; }
  migrateIds(S);
  saveState(true);
}
var TEAMS = []; // 小組共用專案
const allProj = () => S.proj.concat(TEAMS || []);
function saveState(noPush) {
  teamFlush();
  const { pdfs, ...rest } = S;
  try { localStorage.setItem(KEY, JSON.stringify(rest)); localStorage.setItem(PDFKEY, JSON.stringify(pdfs || {})); } catch { toast('瀏覽器無法儲存資料'); }
  if (!noPush) schedulePush();
}

// Keep the source and personal records intact. Normalize copies at the library boundary.
function doiOf(value) {
  const raw = String(value || '').trim().replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)+/i, '');
  return /^10\.\d{4,9}\/\S+$/i.test(raw) ? raw : '';
}
const doiKey = a => doiOf(a.doi).toLowerCase();
const textKey = s => String(s || '').normalize('NFKD').toLowerCase().replace(/artificial intelligence/g,'ai').replace(/&/g,'and').replace(/[^\p{Letter}\p{Number}]/gu,'');
const journalKey = s => textKey(String(s || '').replace(/^the\s+/i, ''));
const workKey = a => doiKey(a) || 'id:' + a.id;
function cleanRecord(source, builtin = false) {
  const a = { ...source };
  const raw = String(a.doi || '').trim();
  a.doi = doiOf(raw) || doiOf(a.url) || null;
  const url = String(a.url || '').trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/)+(?=https?:\/\/)/i, '');
  a.url = /^https?:\/\//i.test(url) ? url : a.doi ? 'https://doi.org/' + a.doi : /^https?:\/\//i.test(raw) ? raw : null;
  const ref = (window.LS_REFERENCES || {})[doiKey(a)];
  const problems = [];
  if (ref) {
    const [title, author, journal, year] = ref;
    if (textKey(a.t) !== textKey(title) && !textKey(a.t).startsWith(textKey(title))) problems.push('題名');   // 只差副標題不算錯
    if (author && !textKey(a.au).includes(textKey(author))) problems.push('作者');
    if (year && a.y && Math.abs(a.y - year) > 1) problems.push('年份');
    if (journal && journalKey(a.j) !== journalKey(journal)) {
      if (builtin && !problems.length && author && !/其他期刊|預印本/.test(a.j)) {
        a.j = journal; a.ja = abbrJ(journal); a.top = false;
      } else if (!/其他期刊|預印本/.test(a.j)) problems.push('期刊');
    }
  }
  a.review = problems.join('、') || (a.chkWhy ? '查無此論文' : a.chk ? '匯入資料' : '');
  a.matched = !!ref && !a.review;
  if (a.review && builtin) Object.assign(a, { pdf: null, oaUrl: null, oa: false, cite: 0, score: 0, top: false });
  return a;
}
function distinctWorks(list) {
  const found = new Map();
  for (const a of list) {
    const k = workKey(a), old = found.get(k);
    if (!old || (old.review && !a.review)) found.set(k, a);
  }
  return [...found.values()];
}
function recordBadge(a) {
  if (a.review) return '<span class="badge warn" title="請先核對來源">書目待確認</span>';
  if (a.matched) return '<span class="badge ok" title="英文題名與書目來源相符，引用前請確認完整作者與卷期">題名相符</span>';
  return '';
}
function recordNotice(a) {
  const ref = (window.LS_REFERENCES || {})[doiKey(a)];
  if (!a.review && !ref) return '';
  if (!a.review) return '<p class="source-link">英文題名已比對 · <a href="https://doi.org/' + esc(a.doi) + '" target="_blank" rel="noopener noreferrer">查看出版來源 ↗</a></p>';
  return `<aside class="source-warning"><b>書目待確認 · ${esc(a.review)}</b>
    ${ref ? `<p>DOI 登錄的書目與站內資料有差異。請先核對，再決定要引用哪一篇。</p><strong lang="en">${esc(ref[0])}</strong>
    <p>${esc([ref[1], ref[2], ref[3]].filter(Boolean).join(' · '))}</p><a target="_blank" rel="noopener noreferrer" href="https://doi.org/${esc(a.doi)}">核對 DOI 原始資料 ↗</a>` : a.chkWhy ? `<p>${esc(a.chkWhy)}。引用前請先到期刊官網核對${a.badDoi ? `（原本的 DOI：${esc(a.badDoi)}）` : ''}。</p>` : '請先檢查匯入的題名和作者。'}
    <p>正式書目匯出預設略過這筆。收藏與筆記都會保留。</p></aside>`;
}
function citationBatch(list, fmt) {
  const works = distinctWorks(list);
  const clean = works.filter(a => !a.review);
  if (works.length === clean.length) return works;
  ui.pendingExport = { clean, works, fmt, key: KEY };
  openSheet(`<h3>匯出前核對</h3><p class="lead">共 ${works.length} 篇，有 ${works.length-clean.length} 篇待確認。建議先略過有疑問的書目。</p>
    <div class="opt-list">${works.filter(a => a.review).map(a => `<a class="opt" data-review-link href="#/article/${esc(a.id)}"><div><b>${esc(mainTitle(a))}</b><small>待確認 · ${esc(a.review)}</small></div></a>`).join('')}</div>
    <div class="sheet-actions"><button class="btn plain" data-action="export-choice" data-v="works">仍包含待確認項目</button>${clean.length ? `<button class="btn" data-action="export-choice" data-v="clean">略過並${fmt==='copy'?'複製':'匯出'} ${clean.length} 篇</button>` : '<button class="btn" data-action="close-sheet">返回核對</button>'}</div>`);
  return null;
}
function bibtexBatch(list) {
  const used = new Set();
  return list.map(a => cite(a, 'bibtex').replace(/^@article\{([^,]+),/, (_, stem) => {
    let key = stem, n = 1;
    while (used.has(key)) key = stem + '-' + (++n);
    used.add(key);
    return '@article{' + key + ',';
  })).join('\n\n');
}

/* 私人文獻庫：清單加密放在 vault.json，只有帳號裡存了解鎖碼的人會載入；其他人的網站沒有這份清單，直接從搜尋開始。
   別人自己搜到同一篇時，用該篇 DOI 解開 vault-m.json 的補充資料（中文標題、中文摘要、免費 PDF 連結）。 */
let BASE = [], VAULT = '', LEGACY = new Map(), MATCH = null;
const isOpen = () => BASE.length > 0;
const OWN_PAGES = ['charts', 'categories', 'category', 'insights'];   // 這幾頁看的是私人文獻庫
const home = () => isOpen() || localStorage.getItem('ls-home') === 'today' ? '#/today' : '#/search';
const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function unseal(keyBytes, t) {
  const b = unb64(t), k = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12))));
}
const sha256 = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const SITE_V = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1] || '0';
const siteFile = f => fetch(f + '?v=' + SITE_V).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); });
function setCats(extra) {
  for (const k in CATS) if (CATS[k].re) delete CATS[k];
  const other = CATS.other; delete CATS.other; Object.assign(CATS, extra || {}, { other });
}
// 開啟或關上私人文獻庫；回傳是否開著
async function setVault(key) {
  key = key || '';
  if (key && key === VAULT) return isOpen();
  if (!key) { BASE = []; VAULT = ''; window.LS_REFERENCES = null; setCats(); return false; }
  try {
    const v = await unseal(unb64(key), (await siteFile('vault.json')).d);
    window.LS_REFERENCES = v.refs; setCats(v.cats);
    BASE = v.data.map(a => cleanRecord(a, true)); if (LANG !== 'zh') BASE.forEach(a => { a.tz = a.zh = null; });
    VAULT = key; return true;
  } catch (e) { console.warn('vault', e); return false; }
}
// 改版前收藏過站內文獻的人：從瀏覽器留著的舊檔把「自己收藏或用過的那幾篇」複製到自己的書庫
async function loadLegacy() {
  try {
    if (!window.caches) return;
    const url = new URL('data.js', location.href.split('#')[0]).href;
    for (const n of await caches.keys()) {
      const r = await (await caches.open(n)).match(url, { ignoreSearch: true }); if (!r) continue;
      const m = (await r.text()).match(/window\.LS_DATA=(\[.*?\]);\n/s); if (!m) continue;
      JSON.parse(m[1]).forEach(a => LEGACY.set(String(a.id), a)); return;
    }
  } catch (e) { console.warn('legacy', e); }
}
function adoptLegacy() {
  if (!LEGACY.size || isOpen()) return;
  const used = new Set(Object.keys(S.lib).concat(S.compare || []));
  (S.proj || []).forEach(p => Object.keys(p.items || {}).forEach(id => used.add(id)));
  const has = new Set(S.custom.map(a => String(a.id))); let n = 0;
  used.forEach(id => { id = String(id); if (LEGACY.has(id) && !has.has(id)) { S.custom.push({ ...LEGACY.get(id), kept: true }); n++; } });
  if (n) saveState();
}
async function enrich(list) {
  if (isOpen() || LANG !== 'zh') return;
  try {
    MATCH ||= await siteFile('vault-m.json');
    await Promise.all(list.map(async a => {
      for (const k of [doiKey(a), 't:' + textKey(a.t)]) {
        if (!k) continue;
        const id = [...(await sha256('id|' + k)).slice(0, 12)].map(x => x.toString(16).padStart(2, '0')).join('');
        if (!Object.hasOwn(MATCH, id)) continue;
        const x = await unseal(await sha256('key|' + k), MATCH[id]);
        for (const f in x) if (!a[f]) a[f] = x[f];
        return;
      }
    }));
  } catch (e) { console.warn('match', e); }
}
// 解鎖連結 #/unlock/<解鎖碼>：先從網址拿掉，登入後存進自己的帳號
function catchUnlock() {
  const m = location.hash.match(/^#\/unlock\/([\w-]{43})$/); if (!m) return false;
  sessionStorage.setItem('ls-unlock', m[1]); history.replaceState(null, '', location.pathname + '#/'); return true;
}
async function tryUnlock() {
  const key = sessionStorage.getItem('ls-unlock'); if (!key || (AUTH.enabled && !AUTH.ready)) return;
  if (AUTH.enabled && !AUTH.user) { authSheet('login'); toast('請先登入你的帳號'); return; }
  sessionStorage.removeItem('ls-unlock');
  if (!await setVault(key)) return toast('解鎖連結無效');
  S.vk = key; saveState(); localStorage.setItem('ls-home', 'today'); rebuildIndex(); go('#/today'); toast('已開啟你的文獻庫');
}
const WK = window.LS_WEEKLY || { items: [] };
if (LANG !== 'zh') (WK.items || []).forEach(a => { a.tz = a.zh = null; });
const WEEKLY = (WK.items || []).map((a, i) => ({ ...cleanRecord(a), tz: LANG==='zh' ? a.tz || null : null, weekly: true, wr: i + 1, isNew: true, top: false, score: a.score || 0, added: a.added || WK.updated }));
let ALL = [], BYID = new Map(), VEC = null;
function rebuildIndex() {
  adoptLegacy();
  const inBase = new Set(BASE.map(a => String(a.id)));
  const kept = new Set(S.custom.map(a => String(a.id)));
  const source = BASE.concat(isOpen() ? WEEKLY.filter(w => !kept.has(String(w.id))) : [], S.custom.filter(a => !(a.kept && inBase.has(String(a.id)))).map(a=>cleanRecord(a)));
  BYID = new Map(source.map(a => [String(a.id), a]));
  ALL = distinctWorks(source); VEC = null;
  for (const k in ALIAS) if (!BYID.has(k) && BYID.has(String(ALIAS[k]))) BYID.set(k, BYID.get(String(ALIAS[k])));
}
// 每週推薦的文獻下週會換掉，收藏時先複製一份到自己的資料
function keepWeekly(id) {
  const a = BYID.get(String(id));
  if (a && a.weekly && !S.custom.some(c => String(c.id) === String(id))) { S.custom.push({ ...a, kept: true }); saveState(); rebuildIndex(); }
}
const entry = id => S.lib[id] || null;
const isSaved = id => !!(S.lib[id] && S.lib[id].saved);
const hasPdf = id => !!S.pdfs[id] || (TEAMS || []).some(t => t.files && t.files[id]);
function touch(id) { S.lib[id] ||= { saved: false, status: null, rating: 0, note: '', tags: [] }; S.lib[id].updated = Date.now(); return S.lib[id]; }

/* ================= 工具 ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let toastTimer;
function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
function rng(seed) { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hashStr(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length.toString(36); }
function copyText(text, msg = '已複製') {
  const done = () => toast(msg);
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done)); else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch { toast('無法複製，請手動選取'); } ta.remove();
}
function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast('已下載 ' + name);
}
const download = (name, text, mime = 'text/plain') => downloadBlob(name, new Blob([text], { type: mime + ';charset=utf-8' }));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => { const x = new Date(String(d).replace(' ', 'T')); return isNaN(x) ? '—' : `${x.getFullYear()}/${x.getMonth() + 1}/${x.getDate()}`; };
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const shortAu = au => { const p = String(au || '').split(/\s*,\s*/).filter(Boolean); if (!p.length) return ''; return p.length > 3 && !/^[A-Z]\.?$/.test(p[1]) ? p.slice(0, 3).join(', ') + ' 等' : au; };
const mainTitle = a => a.tz || a.t;

/* ================= IndexedDB（PDF、翻譯快取） ================= */
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('litsearch', 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('pdf')) d.createObjectStore('pdf'); if (!d.objectStoreNames.contains('tr')) d.createObjectStore('tr'); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(store, mode, fn) {
    const d = await this.open();
    return new Promise((res, rej) => { const t = d.transaction(store, mode); const req = fn(t.objectStore(store)); t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); });
  },
  get(s, k) { return this.tx(s, 'readonly', st => st.get(k)); },
  put(s, k, v) { return this.tx(s, 'readwrite', st => st.put(v, k)); },
  del(s, k) { return this.tx(s, 'readwrite', st => st.delete(k)); },
};

/* ================= 視覺元件 ================= */
function jColor(a) {
  if (JCOL[a.ja]) return JCOL[a.ja];
  const r = rng(a.j || a.ja); return JPAL[Math.floor(r() * JPAL.length)];
}
function waves(seed, color = '#fff', n = 14, op = 0.35) {
  const r = rng(seed); const amp = 6 + r() * 10, f = 1.2 + r() * 1.6, ph = r() * 6;
  let p = '';
  for (let i = 0; i < n; i++) {
    const y0 = 20 + i * (80 / n); let d = `M0 ${y0.toFixed(1)}`;
    for (let x = 0; x <= 100; x += 10) { const y = y0 + Math.sin((x / 100) * Math.PI * f + ph + i * 0.18) * amp * (1 - i / (n * 1.4)); d += ` L${x} ${y.toFixed(1)}`; }
    p += `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${(op * (0.45 + i / n * 0.55)).toFixed(2)}" stroke-width=".7" vector-effect="non-scaling-stroke"/>`;
  }
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${p}</svg>`;
}
function cover(a, size = 'md', link = true) {
  const ab = (a.ja || '?').slice(0, 5);
  const tag = link ? 'a' : 'span';
  return `<${tag} translate="no" class="cover notranslate ${size}" style="--jc:${jColor(a)}" ${link ? `href="#/article/${esc(a.id)}" tabindex="-1" aria-hidden="true"` : ''}><span class="cv-ab ${ab.length >= 5 ? 'l5' : ab.length === 4 ? 'l4' : ''}">${esc(ab)}</span><span class="cv-nm"><span class="jn" translate="no">${esc(a.j)}</span></span>${waves(a.ja + a.y)}${a.y ? `<span class="cv-yr">${a.y}</span>` : ''}</${tag}>`;
}
function getBtn(a, extra = '') {
  const on = isSaved(a.id);
  return `<button class="get ${on ? 'on' : ''} ${extra}" data-action="save" data-id="${esc(a.id)}" data-k="get-${esc(a.id)}${extra}" aria-pressed="${on}" aria-label="${on ? '從書庫移除' : '加入書庫'}：${esc(a.t)}">${on ? icon('check') + '已收藏' : '收藏'}</button>`;
}
function refreshGet(id) {
  const a = BYID.get(String(id)); if (!a) return;
  document.querySelectorAll(`.get[data-id="${CSS.escape(String(id))}"]`).forEach(b => {
    const on = isSaved(id); b.classList.toggle('on', on); b.innerHTML = on ? icon('check') + '已收藏' : '收藏';
    b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', `${on ? '從書庫移除' : '加入書庫'}：${a.t}`);
  });
}
function staticStars(n) { let s = `<span class="stars static" aria-label="評分 ${n} 顆星">`; for (let i = 1; i <= 5; i++) s += `<span class="${i <= n ? 'on' : ''}">${starSvg(i <= n)}</span>`; return s + '</span>'; }
function hl(text, terms) {
  let s = esc(text);
  (terms || []).filter(Boolean).forEach(t => { const re = new RegExp('(' + esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'); s = s.replace(re, '<mark>$1</mark>'); });
  return s;
}
const inCmp = id => S.compare.includes(String(id));

/* 主要列表項（截圖樣式） */
function item(a, opt = {}) {
  const e = entry(a.id) || {};
  const T = opt.terms;
  const title = a.tz ? (T ? hl(a.tz, T) : esc(a.tz)) : (T ? hl(a.t, T) : esc(a.t));
  const acts = [];
  if (a.weekly) acts.push('<span class="badge warm">本週新論文</span>');
  if (a.review || a.matched) acts.push(recordBadge(a));
  else if (a.chk) acts.push('<span class="badge warn" title="從 PDF 檔名或內容猜的書目，請人工確認">書目待確認</span>');
  if (hasPdf(a.id)) acts.push('<span class="badge acc">PDF 已存</span>');
  else if (a.pdf) acts.push('<span class="badge">免費 PDF</span>');
  if (e.status) acts.push(`<span class="badge acc">${STATUS[e.status].name}</span>`);
  if (a.m) acts.push(`<span class="txt">${esc(methodGroup(a.m))}</span>`);
  else if (opt.showCat !== false) acts.push(`<span class="txt">${esc((CATS[a.cat] || CATS.other).name)}</span>`);
  acts.push(`<button class="act ${inCmp(a.id) ? 'on' : ''}" data-action="compare" data-id="${esc(a.id)}" data-k="cmp-${esc(a.id)}">${icon('compare')}${inCmp(a.id) ? '已加入比較' : '加入比較'}</button>`);
  acts.push(`<button class="act" data-action="note" data-id="${esc(a.id)}">${icon('note')}筆記${e.note ? '・有內容' : ''}</button>`);
  if (e.rating) acts.push(staticStars(e.rating));
  if (opt.dismiss) acts.push(`<button class="act" data-action="hide-rec" data-id="${esc(a.id)}">${icon('x')}不感興趣</button>`);
  acts.push(getBtn(a, 'm'));
  return `<div class="item">${opt.rank ? `<span class="rank">${opt.rank}</span>` : ''}${cover(a, 'md')}
    <div class="item-main"><a class="item-title" href="#/article/${esc(a.id)}" data-k="it-${esc(a.id)}">${title}</a>
      ${a.tz ? `<div class="item-en" lang="en">${T ? hl(a.t, T) : esc(a.t)}</div>` : ''}
      <div class="item-meta"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'}${a.au ? ' · ' + esc(shortAu(a.au)) : ''}</div>
      ${opt.reason ? `<div class="item-why">${icon('lightbulb')}<span>${esc(opt.reason)}</span></div>` : ''}
      <div class="item-acts">${acts.join('')}</div></div>
    <div class="item-side">${getBtn(a)}${hasPdf(a.id) ? `<a class="read-btn" href="#/read/${esc(a.id)}">${icon('read')}閱讀</a>` : ''}</div></div>`;
}
/* 精簡列 */
function row(a, opt = {}) {
  return `<div class="row">${opt.rank ? `<span class="rank">${opt.rank}</span>` : ''}${cover(a, 'sm')}
    <div class="row-main" data-go="#/article/${esc(a.id)}"><div class="row-title"><a href="#/article/${esc(a.id)}">${esc(mainTitle(a))}</a></div>
    <div class="row-sub"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'}</div></div>${getBtn(a)}</div>`;
}
function secHead(title, sub, link, linkText = '查看全部') {
  return `<div class="sec-head"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${link ? `<a class="see-all" href="${link}">${linkText}</a>` : ''}</div>`;
}

/* ================= 排序與搜尋 ================= */
const byScore = (a, b) => (b.score - a.score) || ((b.y || 0) - (a.y || 0));
const byNewest = (a, b) => ((b.y || 0) - (a.y || 0)) || String(b.added).localeCompare(String(a.added));
const byAdded = (a, b) => String(b.added).localeCompare(String(a.added));
function search(q, list = ALL) {
  const terms = (doiOf(q) || q).toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return { terms, res: list.slice() };
  const res = [];
  for (const a of list) {
    const f = [[a.t, 6], [a.tz, 5], [a.au, 3], [a.j + ' ' + a.ja, 2], [a.topic + ' ' + (CATS[a.cat] || CATS.other).name, 3], [a.m, 1], [a.zh, 1], [a.en, 1], [a.doi, 2], [String(a.y || ''), 1]];
    let score = 0, ok = true;
    for (const t of terms) { let s = 0; for (const [text, w] of f) if (text && String(text).toLowerCase().includes(t)) s += w; if (!s) { ok = false; break; } score += s; }
    if (ok) { a._s = score + a.score / 200; res.push(a); }
  }
  res.sort((x, y) => y._s - x._s);
  return { terms, res };
}
const STOP = new Set('the and for with that this from are was were has have been into its their our can how what which using use used based study paper research article results show find findings among between more than also not but through via such these those they them over under about may while when where who whose why will would could should within across toward towards both each other new two one ai'.split(' '));
function tokens(a) {
  const out = [];
  (`${a.t} ${a.en || ''} ${a.topic || ''}`.toLowerCase().match(/[a-z][a-z-]{2,}/g) || []).forEach(w => { if (!STOP.has(w)) out.push(w.replace(/(ies|es|s)$/, '')); });
  `${a.tz || ''}${a.zh || ''}${a.topic || ''}`.replace(/[^一-鿿]/g, ' ').split(/\s+/).forEach(seg => { for (let i = 0; i < seg.length - 1; i++) out.push(seg.slice(i, i + 2)); });
  out.push('cat:' + a.cat, 'cat:' + a.cat);
  return out;
}
function buildVec() {
  const df = new Map(), tfs = [];
  for (const a of ALL) { const tf = new Map(); tokens(a).forEach(t => tf.set(t, (tf.get(t) || 0) + 1)); tfs.push([a, tf]); tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)); }
  const N = ALL.length; VEC = new Map();
  for (const [a, tf] of tfs) {
    const v = new Map(); let norm = 0;
    tf.forEach((c, t) => { const w = (1 + Math.log(c)) * Math.log(1 + N / df.get(t)); v.set(t, w); norm += w * w; });
    norm = Math.sqrt(norm) || 1; v.forEach((w, t) => v.set(t, w / norm)); VEC.set(String(a.id), v);
  }
}
function similar(a, n = 6) {
  if (!VEC) buildVec();
  const va = VEC.get(String(a.id)); if (!va) return [];
  const out = [];
  for (const b of ALL) { if (b.id === a.id) continue; const vb = VEC.get(String(b.id)); let s = 0; va.forEach((w, t) => { const x = vb.get(t); if (x) s += w * x; }); out.push([s, b]); }
  return out.sort((x, y) => y[0] - x[0]).slice(0, n).map(x => x[1]);
}
function methodGroup(m) {
  if (/實驗|experiment/i.test(m)) return '實驗研究';
  if (/問卷|survey|SEM|PLS/i.test(m)) return '問卷調查';
  if (/設計科學/.test(m)) return '設計科學';
  if (/回顧|綜述|review/i.test(m)) return '文獻回顧';
  if (/質性|案例|內容分析/.test(m)) return '質性研究';
  if (/混合|mixed/i.test(m)) return '混合方法';
  if (/概念|理論/.test(m)) return '理論與概念研究';
  if (/量化|regression|panel|面板|差異/i.test(m)) return '量化研究';
  if (/knowledge graph|LLM|Large Language|deep|深度|Generative/i.test(m)) return '知識圖譜／AI 技術';
  if (/TRL/i.test(m)) return 'TRL 評估';
  return '其他方法';
}

/* ================= 引用格式 ================= */
function parseAuthors(au) {
  if (!au) return [];
  const parts = au.replace(/\s+et al\.?/i, '').trim().split(/\s*(?:;|,|\band\b|&)\s*/).map(x => x.trim()).filter(Boolean);
  const isInit = x => /^([A-Z]\.?[\s-]?)+$/.test(x.replace(/\s/g, '')) && x.replace(/[\s.-]/g, '').length <= 4;
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    if (i + 1 < parts.length && !isInit(parts[i]) && isInit(parts[i + 1])) { out.push({ last: parts[i], init: parts[i + 1].replace(/\s/g, '').replace(/([A-Z])(?!\.)/g, '$1.').replace(/\.\./g, '.') }); i++; }
    else if (/[一-鿿]/.test(parts[i])) out.push({ last: parts[i], init: '', cjk: true });
    else { const w = parts[i].split(/\s+/); const last = w.pop(); out.push({ last, init: w.map(x => x[0].toUpperCase() + '.').join(' '), first: w.join(' ') }); }
  }
  return out.filter(x => !/^(authors|unknown)$/i.test(x.last));
}
function volIssue(a) { const m = String(a.v || '').match(/^(\d+)\s*\((\d+)\)/); return m ? { vol: m[1], iss: m[2] } : { vol: a.v || '', iss: '' }; }
function apaParts(a) {
  const au = parseAuthors(a.au); const { vol, iss } = volIssue(a);
  const names = au.map(x => x.cjk ? x.last : `${x.last}${x.init ? ', ' + x.init : ''}`);
  const n = names.length <= 1 ? (names[0] || '') : names.length <= 20 ? names.slice(0, -1).join(', ') + ', & ' + names[names.length - 1] : names.slice(0, 19).join(', ') + ', … ' + names[names.length - 1];
  return { au, n, y: a.y || 'n.d.', t: String(a.t || '').replace(/\.\s*$/, ''), j: a.j && a.j !== '未知來源' ? a.j : '', vol, iss, pages: (a.p || '').replace(/[–—-]/g, '–'), doi: a.doi ? `https://doi.org/${a.doi}` : (a.url || '') };
}
// Word 用：期刊名與卷號要斜體
function apaHtml(a) {
  const p = apaParts(a);
  const src = p.j ? ` <i>${esc(p.j)}</i>${p.vol ? `, <i>${esc(p.vol)}</i>` : ''}${p.iss ? `(${esc(p.iss)})` : ''}${p.pages ? `, ${esc(p.pages)}` : ''}.` : '';
  return p.n ? `${esc(p.n)} (${esc(p.y)}). ${esc(p.t)}.${src}${p.doi ? ' ' + esc(p.doi) : ''}` : `${esc(p.t)}. (${esc(p.y)}).${src}${p.doi ? ' ' + esc(p.doi) : ''}`;
}
const apaSort = list => list.slice().sort((x, y) => cite(x, 'apa').localeCompare(cite(y, 'apa'), 'en', { sensitivity: 'base' }));
function cite(a, fmt, opt = {}) {
  const au = parseAuthors(a.au); const { vol, iss } = volIssue(a);
  const isDoi = /^10\.\d{4,9}\/\S+$/.test(a.doi || '');   // DOI 欄位放了網址的，就當網址用，不再前面加 doi.org
  const doi = isDoi ? `https://doi.org/${a.doi}` : (a.url || (/^https?:/.test(a.doi || '') ? a.doi : '')); const pages = (a.p || '').replace(/[–—]/g, '–');
  if (fmt === 'apa') {
    const p = apaParts(a);
    const src = p.j ? ` ${p.j}${p.vol ? `, ${p.vol}` : ''}${p.iss ? `(${p.iss})` : ''}${p.pages ? `, ${p.pages}` : ''}.` : '';
    return (p.n ? `${p.n} (${p.y}). ${p.t}.${src}` : `${p.t}. (${p.y}).${src}`) + (p.doi ? ' ' + p.doi : '');
  }
  if (fmt === 'apa-in') {
    const L = au.map(x => x.last); const y = a.y || 'n.d.';
    const n = !L.length ? `"${String(a.t || '').split(/\s+/).slice(0, 4).join(' ')}"` : L.length === 1 ? L[0] : L.length === 2 ? `${L[0]} & ${L[1]}` : `${L[0]} et al.`;
    return `(${n}, ${y})`;
  }
  if (fmt === 'mla') {
    let n = '';
    if (au.length) { const f = au[0]; n = f.cjk ? f.last : `${f.last}, ${f.first || f.init}`; if (au.length === 2) n += `, and ${au[1].first || au[1].init} ${au[1].last}`; else if (au.length > 2) n += ', et al'; n += '. '; }
    return `${n}“${a.t}.” ${a.j}${vol ? `, vol. ${vol}` : ''}${iss ? `, no. ${iss}` : ''}, ${a.y || 'n.d.'}${pages ? `, pp. ${pages}` : ''}${a.doi ? `, ${doi}` : ''}.`;
  }
  if (fmt === 'chicago') {
    const names = au.map((x, i) => x.cjk ? x.last : i === 0 ? `${x.last}, ${x.first || x.init}` : `${x.first || x.init} ${x.last}`);
    const n = names.length <= 1 ? (names[0] || '') : names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
    return `${n}. ${a.y || 'n.d.'}. “${a.t}.” ${a.j}${vol ? ` ${vol}` : ''}${iss ? ` (${iss})` : ''}${pages ? `: ${pages}` : ''}. ${doi}`.trim();
  }
  if (fmt === 'bibtex') {
    const key = opt.key || bibKey(a);
    const f = [['title', `{${a.t}}`], ['author', au.map(x => x.cjk ? x.last : `${x.last}, ${x.first || x.init}`).join(' and ')], ['journal', a.j], ['year', a.y], ['volume', vol], ['number', iss], ['pages', pages.replace('–', '--')], ['doi', isDoi ? a.doi : ''], ['url', a.url]].filter(x => x[1]);
    return `@article{${key},\n${f.map(([k, v]) => `  ${k.padEnd(7)} = {${v}}`).join(',\n')}\n}`;
  }
  if (fmt === 'ris') {
    const L = ['TY  - JOUR', `TI  - ${a.t}`]; au.forEach(x => L.push(`AU  - ${x.cjk ? x.last : `${x.last}, ${x.first || x.init}`}`));
    if (a.j) L.push(`JO  - ${a.j}`); if (a.y) L.push(`PY  - ${a.y}`); if (vol) L.push(`VL  - ${vol}`); if (iss) L.push(`IS  - ${iss}`);
    if (pages) { const [sp, ep] = pages.split('–'); L.push(`SP  - ${sp}`); if (ep) L.push(`EP  - ${ep}`); }
    if (a.doi) L.push(`DO  - ${a.doi}`); if (a.url) L.push(`UR  - ${a.url}`); if (a.en) L.push(`AB  - ${a.en}`); L.push('ER  - ');
    return L.join('\n');
  }
  return a.t;
}
function bibKey(a) {
  const au = parseAuthors(a.au); const last = ((au[0] && au[0].last) || 'anon').normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase() || 'anon';
  const w = (a.t || '').normalize('NFD').match(/[A-Za-z]{4,}/g) || ['x']; const stop = /^(with|from|that|this|into|their|what|when|how|does|toward|towards)$/i;
  return last + (a.y || '') + (w.find(x => !stop.test(x)) || w[0]).toLowerCase();
}
function exportList(list, fmt, checked=false) {
  if (!checked && !['csv','md'].includes(fmt)) {
    list=citationBatch(list,fmt); if (!list) return;
  }
  if (!list.length) return toast('沒有可匯出的文獻');
  const stamp = today();
  if (fmt === 'bibtex') download(`litspace-${stamp}.bib`, bibtexBatch(list), 'application/x-bibtex');
  else if (fmt === 'ris') download(`litspace-${stamp}.ris`, list.map(a => cite(a, 'ris')).join('\n\n'), 'application/x-research-info-systems');
  else if (fmt === 'apa') download(`litspace-${stamp}-APA.txt`, apaSort(list).map(a => cite(a, 'apa')).join('\n\n'));
  else if (fmt === 'word') download(`litspace-${stamp}-APA.doc`, wordDoc(list), 'application/msword');
  else if (fmt === 'csv') {
    const cols = ['標題', '中文標題', '作者', '年份', '期刊', '卷期', '頁碼', 'DOI', '分類', '原始主題', '研究方法', '免費全文', 'PDF 連結', '閱讀狀態', '評分', '標籤', '筆記', 'PDF 重點', '連結', '書目核對'];
    const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = list.map(a => { const e = entry(a.id) || {}; return [a.t, a.tz, a.au, a.y, a.j, a.v, a.p, a.doi, (CATS[a.cat] || CATS.other).name, a.topic, a.m, a.oa ? '是' : '否', a.pdf, e.status ? STATUS[e.status].name : '', e.rating || '', (e.tags || []).join('、'), e.note || '', (e.hl || []).map(h => `(p.${h.p}) ${h.text}${h.note ? `［備註：${h.note}］` : ''}`).join(' / '), a.url, a.review ? '待確認 '+a.review : a.matched ? '題名相符' : '尚未核對'].map(q).join(','); });
    download(`litspace-${stamp}.csv`, '﻿' + cols.map(q).join(',') + '\n' + rows.join('\n'), 'text/csv');
  } else if (fmt === 'md') {
    const md = [`# 我的文獻筆記（${stamp}）`, ''];
    list.forEach(a => {
      const e = entry(a.id) || {};
      md.push(`## ${a.t}`, ''); if (a.tz) md.push(`*${a.tz}*`, '');
      md.push(`- ${a.au || '作者未知'}（${a.y || 'n.d.'}）· *${a.j}*`); if (a.doi) md.push(`- DOI：${a.doi}`);
      if (e.status) md.push(`- 狀態：${STATUS[e.status].name}${e.rating ? ' · ' + '★'.repeat(e.rating) : ''}`);
      if (e.tags && e.tags.length) md.push(`- 標籤：${e.tags.join('、')}`);
      md.push('', e.note ? e.note : '_（尚無筆記）_', '');
      if (e.hl && e.hl.length) { md.push('### PDF 重點', ''); e.hl.forEach(h => { md.push(`- （第 ${h.p} 頁）${h.text}`); if (h.zh) md.push(`  - 譯：${h.zh}`); if (h.note) md.push(`  - 備註：${h.note}`); }); md.push(''); }
      md.push(`> APA：${cite(a, 'apa')}`, '');
    });
    download(`litspace-notes-${stamp}.md`, md.join('\n'), 'text/markdown');
  }
}
function keyPoints(text) {
  if (!text) return [];
  const sents = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/).filter(s => s.length > 30);
  const rules = [
    ['研究目的', /\b(we (examine|investigate|explore|study|ask|address|aim)|this (study|paper|research|article|note)|aims? to|purpose|research question)/i],
    ['研究方法', /\b(survey|experiment|interview|dataset|data from|sample|participants|regression|case study|design science|we (conduct|collect|use|employ|develop|propose|build|analy[sz]e)|using|panel|field)/i],
    ['主要發現', /\b(we find|find that|found|results?|show|reveal|indicate|suggest|demonstrate|evidence)/i],
    ['貢獻與意涵', /\b(contribut|implication|practitioner|managers|theor|insight|future research|guidance)/i],
  ];
  const used = new Set(), out = [];
  for (const [label, re] of rules) { const hit = sents.find(s => !used.has(s) && re.test(s)); if (hit) { used.add(hit); out.push([label, hit]); } }
  return out;
}

/* ================= 翻譯 ================= */
const trMem = new Map();
let builtin = null;
async function getBuiltin() {
  if (builtin) return builtin;
  if (typeof Translator === 'undefined') throw new Error('這個瀏覽器沒有內建翻譯（需要 Chrome 138 以上）');
  const av = await Promise.race([Translator.availability({ sourceLanguage: 'en', targetLanguage: TR_TO() === 'zh-TW' ? 'zh-Hant' : TR_TO() }), sleep(4000).then(() => 'timeout')]);
  if (av === 'unavailable' || av === 'timeout') throw new Error('內建翻譯目前無法使用');
  builtin = await Translator.create({ sourceLanguage: 'en', targetLanguage: TR_TO() === 'zh-TW' ? 'zh-Hant' : TR_TO() });
  return builtin;
}
function chunks(text, max = 1800) {
  if (text.length <= max) return [text];
  const out = []; let cur = '';
  for (const s of text.split(/(?<=[.!?;])\s+/)) { if ((cur + ' ' + s).length > max && cur) { out.push(cur); cur = s; } else cur = cur ? cur + ' ' + s : s; }
  if (cur) out.push(cur);
  return out.flatMap(c => c.length > max ? c.match(new RegExp(`.{1,${max}}`, 'g')) : [c]);
}
// Google 免費翻譯太頻繁會被暫時擋掉，這時改用 MyMemory 備用
async function memoryTr(text, pair) {
  const out = [];
  for (const c of chunks(text, 450)) {
    const r = await fetch('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: c, langpair: pair }));
    const d = await r.json(); if (!r.ok || d.responseStatus != 200) throw new Error('備用翻譯服務暫時無法使用');
    out.push(d.responseData.translatedText);
  }
  return out.join(' ');
}
async function googleTr(text) {
  const parts = [];
  for (const c of chunks(text)) {
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${TR_TO()}&dt=t&q=` + encodeURIComponent(c));
      if (!r.ok) throw new Error('Google 翻譯回應 ' + r.status);
      const d = await r.json(); parts.push((d[0] || []).map(x => x[0]).join(''));
    } catch (e) { parts.push(await memoryTr(c, 'en|' + TR_TO())); }
  }
  return parts.join('');
}
const JNAMES = ['MIS Quarterly', 'Information Systems Research', 'Journal of Management Information Systems', 'Journal of the Association for Information Systems', 'Information Systems Journal', 'European Journal of Information Systems', 'Journal of Strategic Information Systems', 'Journal of Information Technology', 'Decision Support Systems', 'Information & Management', 'Management Science', 'Organization Science', 'Strategic Management Journal', 'Academy of Management Journal', 'Academy of Management Review', 'Journal of Marketing', 'Journal of Business Research', 'Computers in Human Behavior', 'International Journal of Information Management', 'Technological Forecasting and Social Change', 'Information Systems Frontiers', 'Business & Information Systems Engineering', 'Electronic Commerce Research and Applications', 'Expert Systems with Applications', 'Journal of Cleaner Production', 'Business Strategy and the Environment', 'Harvard Business Review', 'Scientific Reports'];
let JN_RE = null, JN_N = 0;
function journalRe() {
  if (JN_RE && JN_N === ALL.length) return JN_RE;
  const names = new Set();
  ALL.forEach(a => [a.j].forEach(j => { if (j && /^[A-Za-z][A-Za-z0-9 &:,.'’()-]{5,}$/.test(j)) names.add(j.trim()); }));
  JNAMES.forEach(j => names.add(j));
  Object.values(window.LS_REFERENCES || {}).forEach(r => r && r[2] && /^[A-Za-z]/.test(r[2]) && names.add(String(r[2]).trim()));
  const list = [...names].filter(n => n.split(/\s+/).length >= 2).sort((x, y) => y.length - x.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  JN_N = ALL.length; JN_RE = list.length ? new RegExp('\\b(?:The\\s+)?(?:' + list.join('|') + ')\\b', 'gi') : null;
  return JN_RE;
}
// 期刊名稱維持英文原名：先把期刊名挑出來，只翻其他文字，再放回去
async function translate(text) {
  const re = text && journalRe();
  if (re) { re.lastIndex = 0; const parts = []; let last = 0, m;
    while ((m = re.exec(text))) { if (m.index > last) parts.push({ s: text.slice(last, m.index) }); parts.push({ s: m[0], keep: true }); last = re.lastIndex; }
    if (parts.length) { if (last < text.length) parts.push({ s: text.slice(last) });
      return (await Promise.all(parts.map(p => p.keep || !/[A-Za-z]{2}/.test(p.s) ? p.s : trCore(p.s).then(t => (/^\s/.test(p.s) ? ' ' : '') + t + (/\s$/.test(p.s) ? ' ' : ''))))).join('').replace(/\s{2,}/g, ' ').trim(); }
  }
  return trCore(text);
}
async function trCore(text) {
  text = String(text || '').trim(); if (!text) return '';
  const k = S.tr + ':' + (TR_TO() === 'zh-TW' ? '' : TR_TO() + ':') + hashStr(text);
  if (trMem.has(k)) return trMem.get(k);
  try { const c = await DB.get('tr', k); if (c) { trMem.set(k, c); return c; } } catch {}
  let out;
  if (S.tr === 'builtin') out = await (await getBuiltin()).translate(text);
  else out = await googleTr(text);
  trMem.set(k, out); DB.put('tr', k, out).catch(() => {});
  return out;
}

/* ================= PDF 存取 ================= */
let proxyOk = null;
async function checkProxy() {
  if (proxyOk !== null) return proxyOk;
  if (!/^https?:$/.test(location.protocol) || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return (proxyOk = false);
  try { const r = await fetch('/api/ping', { cache: 'no-store' }); proxyOk = r.ok && (await r.text()) === 'ok'; } catch { proxyOk = false; }
  return proxyOk;
}
async function isPdfBlob(blob) { const head = new Uint8Array(await blob.slice(0, 1024).arrayBuffer()); return new TextDecoder('latin1').decode(head).includes('%PDF'); }
async function tryFetchPdf(url, ms = 25000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) return null; const b = await r.blob(); return (await isPdfBlob(b)) ? b : null; }
  catch { return null; } finally { clearTimeout(t); }
}
async function storePdf(id, blob, name) {
  await DB.put('pdf', String(id), blob);
  S.pdfs[id] = { name: name || 'paper.pdf', size: blob.size, added: Date.now() };
  if (mySchool() && needSub(BYID.get(String(id)))) S.pdfs[id].own = true;   // 從學校資料庫下載的付費論文：不自動分享給組員
  const e = touch(id); e.saved = true; if (!e.status) e.status = 'want';
  saveState();
}
const pdfName = a => `${(parseAuthors(a.au)[0] || {}).last || 'paper'}_${a.y || ''}_${(a.t.match(/[A-Za-z]{3,}/g) || ['paper']).slice(0, 4).join('_')}.pdf`.replace(/[^\w.\-]/g, '');
async function savePdf(id, btn) {
  const a = BYID.get(String(id)); if (!a || !a.pdf) return;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner inline"></span> 下載中…'; }
  let blob = await tryFetchPdf(a.pdf);
  if (!blob && await checkProxy()) blob = await tryFetchPdf('/api/pdf?url=' + encodeURIComponent(a.pdf), 60000);
  if (blob) { await storePdf(id, blob, pdfName(a)); toast('PDF 已存到書庫'); go('#/read/' + id); return; }
  if (btn) { btn.disabled = false; btn.innerHTML = icon('download') + '存到書庫並閱讀'; }
  window.open(a.pdf, '_blank', 'noopener');
  openSheet(`<h3>出版社不讓網頁直接存檔</h3><p class="lead">已在新分頁開啟 PDF。請在那個分頁按下載，存好後拖曳到下面，或點一下選擇檔案，就能在書庫閱讀與翻譯。</p>
    <label class="drop" data-drop="${esc(id)}">${icon('upload')}<br>把 PDF 拖到這裡，或點此選擇檔案<input type="file" accept="application/pdf,.pdf" data-input="pdf-file" data-id="${esc(id)}" hidden></label>
    ${proxyOk ? '' : '<p class="notice mt">' + icon('info') + '<span>想要一鍵存檔：在資料夾執行 <b>python tools/serve.py</b> 再用 http://localhost:8766 開啟，大多數免費 PDF 就能自動下載（部分出版社仍需手動）。</span></p>'}`);
}
async function importPdf(id, file) {
  if (!file) return;
  if (!(await isPdfBlob(file))) return toast('這不是 PDF 檔');
  await storePdf(id, file, file.name);
  closeSheet(); toast('PDF 已匯入書庫'); go('#/read/' + id);
}

/* ================= 帳號（Firebase：Google／Email 登入、雲端書庫） ================= */
const FB_VER = '10.12.2';
const AUTH = { enabled: !!(window.LS_FIREBASE && window.LS_FIREBASE.apiKey), ready: false, user: null, profile: null, fb: null, sync: '', pending: null, err: '' };
const AUTH_ERR = {
  'auth/invalid-email': 'Email 格式不正確', 'auth/user-not-found': 'Email 或密碼不正確', 'auth/wrong-password': 'Email 或密碼不正確',
  'auth/invalid-credential': 'Email 或密碼不正確', 'auth/invalid-login-credentials': 'Email 或密碼不正確',
  'auth/email-already-in-use': '這個 Email 已經註冊過了，請直接登入', 'auth/weak-password': '密碼至少要 6 個字元',
  'auth/popup-closed-by-user': '已取消登入', 'auth/cancelled-popup-request': '已取消登入', 'auth/popup-blocked': '瀏覽器擋住了登入視窗。請允許這個網站開啟彈出視窗，再按一次。',
  'auth/unauthorized-domain': '這個網址還沒加入 Firebase 的授權網域（見 README）', 'auth/operation-not-allowed': 'Firebase 還沒啟用這種登入方式（見 README）',
  'auth/network-request-failed': '網路連線失敗', 'auth/too-many-requests': '嘗試太多次，請稍後再試', 'auth/requires-recent-login': '為了安全，請先登出再登入一次，然後再刪除帳號',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'firebase-config.js 的 apiKey 不正確', 'auth/configuration-not-found': 'Firebase 還沒啟用登入功能（見 README）',
  'permission-denied': '雲端資料庫拒絕存取，請確認已貼上 firestore.rules',
};
const authMsg = e => AUTH_ERR[e && e.code] || (e && e.message) || '發生錯誤';
const me = () => AUTH.user ? { name: (AUTH.profile && AUTH.profile.name) || AUTH.user.displayName || (AUTH.user.email || '').split('@')[0] || '使用者', avatar: AUTH.profile ? AUTH.profile.avatar : 0, email: AUTH.user.email, guest: false }
  : { name: S.profile.name || '訪客', avatar: S.profile.avatar || 0, guest: true };
/* 訪客統計（Google Analytics）：只記錄看了哪一類頁面，不送 Email、筆記或邀請連結；可在隱私權設定關閉 */
const STATS = { an: null, mod: null };
const noTrack = () => navigator.doNotTrack === '1';
const ckChoice = () => localStorage.getItem('ls-ck') || (localStorage.getItem('ls-noga') === '1' ? 'min' : 'all');   // all＝開啟匿名統計，min＝已在設定關閉
const statsOff = () => ckChoice() !== 'all' || noTrack();
function setCk(v) {
  localStorage.setItem('ls-ck', v); localStorage.removeItem('ls-noga');
  const id = window.LS_FIREBASE && window.LS_FIREBASE.measurementId;
  if (id) window['ga-disable-' + id] = statsOff();
  if (statsOff()) document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => /^_ga/.test(n)).forEach(n => ['', location.hostname, '.' + location.hostname].forEach(d => { document.cookie = n + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : ''); }));
  else if (!STATS.an && STATS.boot) STATS.boot();
}
async function initStats(fa, base) {
  if (!window.LS_FIREBASE.measurementId || statsOff()) return;
  try {
    STATS.mod = await import(base + 'firebase-analytics.js');
    if (!(await STATS.mod.isSupported())) return;
    STATS.an = STATS.mod.getAnalytics(fa);
    STATS.mod.setUserProperties(STATS.an, { ui_lang: LANG });   // 進站那一次由 Analytics 自動記錄，之後換頁才自己記
  } catch (e) { console.warn('stats', e); }
}
function statsPage() {
  if (!STATS.an || statsOff()) return;
  const r = parseHash().parts[0] || 'today';   // 只送頁面種類，例如 /article，不送文獻編號或邀請碼
  try { STATS.mod.logEvent(STATS.an, 'page_view', { page_title: r, page_location: location.origin + location.pathname + r, page_path: '/' + r }); } catch {}
}
/* Google 登入：整頁前往 Google，選好帳號再回到本站（不開新視窗，安裝版 App 也能用）。
   state 與 nonce 只存在這個瀏覽器，用來確認回來的登入是自己剛剛發起的 */
const GOOGLE_CLIENT = '39621785704-cafgaal1usepc2jhh60ulndeoif9rduo.apps.googleusercontent.com';
const GKEY = 'ls-glogin';
const rnd = () => [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
function googleGo() {
  const p = { state: rnd(), nonce: rnd(), back: location.hash, t: Date.now() };
  localStorage.setItem(GKEY, JSON.stringify(p));
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: GOOGLE_CLIENT, redirect_uri: location.origin + location.pathname, response_type: 'id_token', scope: 'openid email profile', prompt: 'select_account', state: p.state, nonce: p.nonce }));
}
let gBack = null;
function catchGoogle() {
  if (!/^#(.*&)?(id_token|error)=/.test(location.hash) || !/[#&]state=/.test(location.hash)) return;
  const h = new URLSearchParams(location.hash.slice(1)); let p = null; try { p = JSON.parse(localStorage.getItem(GKEY)); } catch {}
  localStorage.removeItem(GKEY);
  history.replaceState(null, '', location.pathname + ((p && /^#\//.test(p.back) && p.back) || '#/'));   // 立刻把登入憑證從網址拿掉
  if (!p || h.get('state') !== p.state || Date.now() - p.t > 6e5) { gBack = { err: '登入沒有完成，請再按一次。' }; return; }
  if (h.get('error')) { gBack = { err: h.get('error') === 'access_denied' ? '已取消登入' : '登入沒有完成，請再按一次。' }; return; }
  try {
    const b = JSON.parse(atob(h.get('id_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (b.nonce !== p.nonce || b.aud !== GOOGLE_CLIENT) throw new Error('nonce');
    gBack = { token: h.get('id_token') };
  } catch { gBack = { err: '登入沒有完成，請再按一次。' }; }
}
async function finishGoogle() {
  const g = gBack; gBack = null; if (!g) return;
  if (g.err) return toast(g.err);
  const { A, auth } = AUTH.fb;
  try { await A.signInWithCredential(auth, A.GoogleAuthProvider.credential(g.token)); toast('歡迎，' + me().name); }
  catch (e) { console.error(e.code || e.message); toast(e.code === 'auth/network-request-failed' ? authMsg(e) : '登入沒有完成，請再按一次。'); }
}
async function initAuth() {
  if (!AUTH.enabled) { AUTH.ready = true; return; }
  try {
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
    const mock = location.hostname === 'localhost' && localStorage.getItem('ls-mockfb') ? await import('./tools/mockfb.js') : null; // 只有本機測試用
    const [app, A, F] = mock ? [mock.app, mock.A, mock.F] : await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
    const fa = app.initializeApp(window.LS_FIREBASE);
    if (!mock) { STATS.boot = () => initStats(fa, base); STATS.boot(); }
    AUTH.fb = { auth: A.getAuth(fa), db: F.getFirestore(fa), A, F };
    A.getRedirectResult(AUTH.fb.auth).catch(e => toast(authMsg(e)));
    finishGoogle();
    A.onAuthStateChanged(AUTH.fb.auth, async u => {
      AUTH.user = u; AUTH.ready = true;
      if (u) { try { await pullCloud(); } catch (e) { console.error(e); toast('雲端同步失敗：' + authMsg(e)); } teamAfterLogin(); }
      else { AUTH.profile = null; loadState(GUEST); teamListen(); }
      RP.uid = null; RP.mine = null; ADM.reports = ADM.errors = null; checkAdmin();
      await setVault(S.vk); if (isOpen()) localStorage.setItem('ls-home', 'today'); else localStorage.removeItem('ls-home');
      rebuildIndex(); applyTheme(); render(); tryUnlock();
    });
  } catch (e) { console.error(e); AUTH.enabled = false; AUTH.ready = true; AUTH.err = '無法載入登入元件（' + e.message + '）'; render(); }
}
function mergeState(dst, src) {
  if (!src) return;
  for (const id in src.lib || {}) { const a = src.lib[id], b = dst.lib[id]; if (!b || (a.updated || 0) > (b.updated || 0)) dst.lib[id] = a; }
  (src.custom || []).forEach(c => { if (c && c.id && !dst.custom.some(x => x.id === c.id)) dst.custom.push(c); });
  dst.history = [...new Set((dst.history || []).concat(src.history || []))].slice(0, 8);
  if (!dst.compare.length && src.compare) dst.compare = src.compare.slice(0, 4);
  if (!dst.theme && src.theme) dst.theme = src.theme;
  if (src.vk) dst.vk = src.vk;
  dst.hide = { ...(src.hide || {}), ...(dst.hide || {}) };
  if (src.pref && (!dst.pref || !(dst.pref.cats.length || dst.pref.kw.length) || (src.pref.updated || 0) > (dst.pref.updated || 0))) dst.pref = src.pref;
  if (src.rdp && (!dst.rdp || (src.rdp.updated || 0) > (dst.rdp.updated || 0))) dst.rdp = src.rdp;
  dst.proj ||= [];
  if (src.tbl) { dst.tbl ||= {}; for (const k in src.tbl) if (!dst.tbl[k] || (src.tbl[k].updated || 0) > (dst.tbl[k].updated || 0)) dst.tbl[k] = src.tbl[k]; }
  (src.proj || []).forEach(p => { const i = dst.proj.findIndex(x => x.id === p.id); if (i < 0) dst.proj.push(p); else if ((p.updated || 0) > (dst.proj[i].updated || 0)) dst.proj[i] = p; });
  migrateIds(dst);
}
async function pullCloud() {
  const { F, db } = AUTH.fb; const u = AUTH.user;
  const guest = KEY === GUEST ? JSON.parse(JSON.stringify(S)) : null;
  loadState('litsearch-u-' + u.uid);
  AUTH.profile = S.acct || null;
  const snap = await F.getDoc(F.doc(db, 'users', u.uid));
  if (snap.exists()) {
    const d = snap.data(); AUTH.profile = d.profile || null;
    try { mergeState(S, JSON.parse(d.data || '{}')); } catch {}
  } else {
    // 第一次登入：把這台電腦上的訪客書庫帶進帳號
    const p = AUTH.pending || {};
    AUTH.profile = { name: p.name || u.displayName || (u.email || '').split('@')[0], avatar: p.avatar != null ? p.avatar : (guest && guest.profile && guest.profile.avatar) || parseInt(hashStr(u.uid), 36) % AVATARS.length };
    if (guest) mergeState(S, guest);
  }
  AUTH.pending = null; S.acct = AUTH.profile; applyRdp();
  saveState(true); await pushNow();
}
let pushTimer;
function schedulePush() { if (!AUTH.user || !AUTH.fb) return; clearTimeout(pushTimer); setSync('同步中…'); pushTimer = setTimeout(pushNow, 1500); }
async function pushNow() {
  if (!AUTH.user || !AUTH.fb) return;
  const { F, db } = AUTH.fb;
  const data = JSON.stringify({ lib: S.lib, custom: S.custom, history: S.history, compare: S.compare, theme: S.theme, hide: S.hide || {}, proj: S.proj || [], pref: S.pref, rdp: S.rdp, sharePdf: S.sharePdf, tr: S.tr, tbl: S.tbl || {}, vk: S.vk });
  try { await F.setDoc(F.doc(db, 'users', AUTH.user.uid), { profile: AUTH.profile, data, updated: F.serverTimestamp() }); setSync('已同步 ' + new Date().toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })); }
  catch (e) { console.error(e); setSync('同步失敗：' + authMsg(e)); }
}
function rememberProfile() { if (AUTH.user) { S.acct = AUTH.profile; saveState(true); } }
function setSync(t) { AUTH.sync = t; const el = $('#syncState'); if (el) el.textContent = t; }
async function doAuth(fn, btn) {
  const err = $('#authErr'); if (err) err.textContent = '';
  if (btn) btn.disabled = true;
  try { await fn(); closeSheet(); toast('歡迎，' + me().name); }
  catch (e) { console.error(e); if (err) err.textContent = authMsg(e); else toast(authMsg(e)); }
  finally { if (btn) btn.disabled = false; }
}
// 先載入登入元件，按下按鈕才能立刻開視窗（等太久會被瀏覽器當成廣告擋掉）。用到 Firebase 內部方法，失敗就照原本流程
function warmLogin() {
  try { const au = AUTH.fb.auth, r = au._popupRedirectResolver; if (r && r._initialize) Promise.all([r._initialize(au), r._originValidation(au)]).catch(() => {}); } catch {}
}
let gTry = 0, gBlocked = 0;
async function googleLogin(btn) {
  if (location.origin + location.pathname === PUBLIC_URL) { if (btn) { btn.disabled = true; setTimeout(() => { btn.disabled = false; }, 6000); } const w = $('#authWait'); if (w) w.textContent = '正在前往登入畫面…'; return googleGo(); }
  // 其他網址（例如本機測試）沿用彈出視窗
  const { A, auth } = AUTH.fb; const pv = new A.GoogleAuthProvider(); pv.setCustomParameters({ prompt: 'select_account' });
  const n = ++gTry; const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  set('#authErr', ''); set('#authWait', '請在新開的視窗完成登入。沒看到的話，請看看視窗是不是在後面，或再按一次。');
  if (btn) { btn.disabled = true; setTimeout(() => { btn.disabled = false; }, 2500); }
  try { await A.signInWithPopup(auth, pv); gBlocked = 0; closeSheet(); toast('歡迎，' + me().name); }
  catch (e) {
    if (n !== gTry) return;   // 使用者又按了一次，前一次的取消不用顯示
    console.error(e); set('#authWait', ''); if (btn) btn.disabled = false;
    if (e.code === 'auth/popup-blocked' && ++gBlocked > 1) {   // 安裝版 App 裡整頁跳轉會卡住，改用文字說明
      if (matchMedia('(display-mode: standalone)').matches) return set('#authErr', '登入視窗還是打不開。請改用下面的電子郵件登入，或先在瀏覽器開啟這個網站登入，再重新開啟這個程式。');
      return A.signInWithRedirect(auth, pv).catch(x => set('#authErr', authMsg(x)));
    }
    if ($('#authErr')) set('#authErr', authMsg(e)); else toast(authMsg(e));
  }
}
function authSheet(mode = 'login') {
  if (!AUTH.enabled) { go('#/account'); return; }
  if (location.origin + location.pathname !== PUBLIC_URL) warmLogin(); ui.authMode = mode; ui.pickAv = ui.pickAv ?? S.profile.avatar ?? 0;
  const reg = mode === 'register';
  openSheet(`<h3>${reg ? '建立帳號' : '登入 LitSpace'}</h3><p class="lead">登入後，收藏、筆記與閱讀進度會存在雲端，換電腦也看得到。</p>
    <button class="btn google" data-action="google">${'<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2-1.9 3.2-4.7 3.2-8.2z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z"/></svg>'}使用 Google 帳號${reg ? '註冊' : '登入'}</button>
    <p class="small muted" id="authWait" role="status" style="text-align:center;margin:8px 0 0"></p>
    <div class="or"><span>或使用 Email</span></div>
    <form class="form-grid" data-form="${mode}">
      ${reg ? `<label>名稱<input class="field" name="name" required maxlength="40" autocomplete="nickname" placeholder="想被怎麼稱呼"></label>
      <div><div class="small muted" style="margin-bottom:6px">選一個頭像</div><div class="av-pick">${AVATARS.map((x, i) => `<button type="button" class="${ui.pickAv === i ? 'on' : ''}" data-action="pick-av-reg" data-v="${i}" aria-label="${x}" title="${x}">${avatar(i, 40)}</button>`).join('')}</div></div>` : ''}
      <label>Email<input class="field" name="email" type="email" required autocomplete="email"></label>
      <label>密碼<input class="field" name="password" type="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="${reg ? '至少 6 個字元' : ''}"></label>
      <p class="auth-err" id="authErr" role="alert"></p>
      <button class="btn" type="submit" style="height:40px;justify-content:center">${reg ? '建立帳號' : '登入'}</button>
    </form>
    <p class="small muted" style="text-align:center;margin:14px 0 0">${reg ? '已經有帳號？<button class="link" data-action="auth-mode" data-v="login">登入</button>' : '還沒有帳號？<button class="link" data-action="auth-mode" data-v="register">建立帳號</button>・<button class="link" data-action="reset-pw">忘記密碼</button>'}</p>`);
}

/* ================= 為你推薦 ================= */
// 依收藏、評分、筆記、閱讀狀態加權，組成「興趣向量」，找最相近、還沒收藏的文獻
function seedWeight(e) {
  if (!e || !e.saved) return 0;
  let w = 1;
  if (e.rating >= 4) w += 1.5; else if (e.rating === 3) w += .5; else if (e.rating && e.rating <= 2) w -= .6;
  if (e.note) w += .6;
  if (e.status === 'done' || e.status === 'reading') w += .3;
  if (e.tags && e.tags.length) w += .2;
  const days = (Date.now() - (e.updated || 0)) / 864e5; w *= days < 14 ? 1.2 : days > 120 ? .7 : 1;
  return Math.max(w, .1);
}
function forYou(n = 20) {
  if (!VEC) buildVec();
  const hide = S.hide || {};
  const seeds = Object.entries(S.lib).map(([id, e]) => [id, seedWeight(e)]).filter(([id, w]) => w > 0 && VEC.get(id));
  const kwT = interestToks(); const hasI = !!(prefOf().cats.length || kwT.length);
  if (!seeds.length && !hasI) return { seeds: 0, list: [], topics: [], hasI };
  const prof = new Map();
  seeds.forEach(([id, w]) => VEC.get(id).forEach((x, t) => prof.set(t, (prof.get(t) || 0) + x * w)));
  let nm = 0; prof.forEach(x => nm += x * x); nm = Math.sqrt(nm) || 1;
  const cos = (va, vb) => { let s = 0; const [a, b] = va.size < vb.size ? [va, vb] : [vb, va]; a.forEach((w, t) => { const x = b.get(t); if (x) s += w * x; }); return s; };
  const tkey = a => String(a.t || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '').slice(0, 60);
  const savedT = new Set(seeds.map(([id]) => tkey(BYID.get(id) || {})));
  const dkey = a => String(a.doi || '').toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim();
  const savedD = new Set(seeds.map(([id]) => dkey(BYID.get(id) || {})).filter(Boolean));
  const cand = [];
  for (const a of ALL) {
    if(a.review) continue;
    const id = String(a.id); if (S.lib[id] && S.lib[id].saved) continue; if (hide[id] || savedT.has(tkey(a)) || (dkey(a) && savedD.has(dkey(a)))) continue;
    const v = VEC.get(id); if (!v) continue;
    let s = 0; v.forEach((w, t) => { const x = prof.get(t); if (x) s += w * x; }); s /= nm;
    const [is, why] = hasI ? interestScore(a, kwT) : [0, ''];
    const total = s + is + (a.weekly ? .03 : 0) + (a.pdf ? .015 : 0) + Math.min(a.score || 0, 100) / 4000;
    cand.push([total, a, is > s ? why : '']);
  }
  cand.sort((x, y) => y[0] - x[0]);
  // 避免推薦清單太像：和已選的太接近就往後排
  const out = [];
  for (const [sc, a, why] of cand) {
    if (out.length >= n) break;
    const v = VEC.get(String(a.id));
    if (out.some(o => cos(v, VEC.get(String(o.a.id))) > .55)) continue;
    let best = null, bs = 0;
    seeds.forEach(([id]) => { const c = cos(v, VEC.get(id)); if (c > bs) { bs = c; best = id; } });
    out.push({ a, score: sc, because: !why && best ? BYID.get(best) : null, why });
  }
  const tw = {};
  seeds.forEach(([id, w]) => { const a = BYID.get(id); if (a && a.topic && !/^(OpenAlex|DOI 匯入|手動新增|自行加入|每週推薦|其他)/.test(a.topic)) tw[a.topic] = (tw[a.topic] || 0) + w; });
  const topics = Object.entries(tw).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  return { seeds: seeds.length, list: out, topics, hasI };
}
const reasonOf = r => r.why ? `符合你的興趣：${r.why}` : r.because ? `因為你收藏了《${mainTitle(r.because).slice(0, 26)}${mainTitle(r.because).length > 26 ? '…' : ''}》` : '';

/* ================= 路由 ================= */
const NAV = [
  { h: '#/library', n: '我的書庫', i: 'book', g: 'mine' },
  { h: '#/projects', n: '我的專案', i: 'folder', g: 'mine' },
  { h: '#/meet', n: '會議', i: 'video', g: 'mine' },
  { h: '#/today', n: '今日', i: 'today' },
  { h: '#/foryou', n: '為你推薦', i: 'star' },
  { h: '#/search', n: '搜尋文獻', i: 'search' },
  { h: '#/categories', n: '分類', i: 'grid' },
  { h: '#/explore', n: '新增文獻', i: 'plus' },
  { h: '#/insights', n: '研究洞察', i: 'insight' },
  { h: '#/charts', n: '排行榜', i: 'chart', g: 'today' },   // 不放在選單，從「今日」頁進去
];
const navs = () => isOpen() ? NAV : NAV.filter(n => !OWN_PAGES.includes(n.h.slice(2)));
const tabs = () => isOpen() ? ['#/today', '#/search', '#/categories', '#/projects', '#/library'] : ['#/search', '#/today', '#/meet', '#/projects', '#/library'];
const DEF_F = () => ({ top: false, matched: false, review: false, cat: 'all', year: 'all', j: 'all', oa: false, pdf: false, unread: false, zh: false, sort: 'rel' });
const ui = { chart: 'hot', chartCat: 'all', cite: 'apa', libFilter: 'all', libTag: null, libSort: 'updated', ext: 'openalex', q: '', f: DEF_F(), limit: 30, catSort: 'hot', absTr: {} };
const scrollPos = {};
let current = '';
function parseHash() { const h = /^#?\/?$/.test(location.hash) ? home() : location.hash; const [path, qs] = h.slice(1).split('?'); return { h, parts: path.split('/').filter(Boolean), qs: new URLSearchParams(qs || '') }; }
function go(h) { if (location.hash === h) render(); else location.hash = h; }

function render() {
  { const p = parseHash().parts; if ((p[0] === 'article' || p[0] === 'read') && p[1] && ALIAS[p[1]] != null) { location.replace('#/' + p[0] + '/' + canonId(p[1])); return; } }
  const { h, parts, qs } = parseHash();
  const r = !isOpen() && OWN_PAGES.includes(parts[0]) ? 'search' : parts[0] || 'today';
  if (r === 'read') { openReader(decodeURIComponent(parts[1] || '')); return; }
  if (!$('#reader').hidden) closeReaderUi();
  if (current) scrollPos[current] = window.scrollY;
  const changed = current !== h; current = h; if (changed && r === 'foryou') ui.recNew = true;
  document.body.classList.toggle('is-discover', r === 'today');
  const ae = document.activeElement; const fk = ae && ae.dataset ? ae.dataset.k : null;
  const sel = ae && 'selectionStart' in ae ? [ae.selectionStart, ae.selectionEnd] : null;
  let title = '', html = '', back = false;
  try {
    if (r === 'today') [title, html] = pageToday();
    else if (r === 'charts') { if (qs.get('tab') && changed) ui.chart = qs.get('tab'); [title, html] = pageCharts(); }
    else if (r === 'categories') [title, html] = pageCategories();
    else if (r === 'category') { [title, html] = pageCategory(parts[1]); back = true; }
    else if (r === 'search') { if (changed && qs.get('w')) { ui.scope = 'world'; ext.au = ''; ui.q = ext.q = qs.get('w').slice(0, 200); ext.results = null; setTimeout(runOpenAlex, 0); } if (changed && (qs.has('pdf')||qs.has('top')||qs.has('new')||qs.has('review'))) { ui.f = DEF_F(); ui.scope='site'; ui.f.pdf=qs.has('pdf'); ui.f.top=qs.has('top'); ui.f.review=qs.has('review'); if(qs.has('new'))ui.f.sort='new'; ui.q = ''; ui.delta=false; } [title, html] = pageSearch(); }
    else if (r === 'library') [title, html] = pageLibrary();
    else if (r === 'meet') [title, html] = window.LitMeet?.meetingPage(parts[1]) || ['會議','<p>會議元件尚未載入，請重新整理網頁。</p>'];
    else if (r === 'projects') [title, html] = pageProjects();
    else if (r === 'project') { const pid = decodeURIComponent(parts[1] || ''); [title, html] = parts[2] === 'table' || parts[2] === 'matrix' ? pageTable(pid) : pageProject(pid); back = true; }
    else if (r === 'explore') [title, html] = pageExplore();
    else if (r === 'insights') [title, html] = pageInsights();
    else if (r === 'compare') { [title, html] = pageCompare(); back = true; }
    else if (r === 'account') [title, html] = pageAccount();
    else if (r === 'help') [title, html] = pageHelp();
    else if (r === 'version') [title, html] = pageVersion();
    else if (r === 'report') [title, html] = pageReport();
    else if (r === 'admin') [title, html] = pageAdmin();
    else if (r === 'join') [title, html] = pageJoin(decodeURIComponent(parts[1] || ''), decodeURIComponent(parts[2] || ''));
    else if (r === 'foryou') [title, html] = pageForYou();
    else if (r === 'article') { const aid = decodeURIComponent(parts[1] || ''); [title, html] = pageArticle(aid); back = true; }
    else [title, html] = ['找不到頁面', `<div class="empty">${icon('info')}<h4>找不到這個頁面</h4><p><a href="#/today">回到今日</a></p></div>`];
  } catch (err) { console.error(err); title = '發生錯誤'; html = `<div class="empty">${icon('info')}<h4>頁面載入失敗</h4><p>${esc(err.message)}</p></div>`; }
  view.innerHTML = html;
  if (changed) { view.style.animation = 'none'; void view.offsetHeight; view.style.animation = ''; }
  $('#topTitle').textContent = title; document.title = /^#?\/?$/.test(location.hash) && LANG === 'zh' && !isApp() ? 'LitSpace｜找論文，依研究方向推薦文獻' : `${title} · LitSpace`;
  $('#backBtn').hidden = !back; $('#topbar').classList.toggle('force', back);
  hydrateIcons(); renderNav(); renderCmpBar();
  if (changed) window.scrollTo(0, scrollPos[h] || 0);
  if (fk) { const el = document.querySelector(`[data-k="${CSS.escape(fk)}"]`); if (el) { el.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in el) try { el.setSelectionRange(sel[0], sel[1]); } catch {} } }
  if (ui.focusNote && r === 'article') { ui.focusNote = false; const n = $('#noteSec'); if (n) { n.scrollIntoView({ block: 'center' }); $('textarea.note').focus({ preventScroll: true }); } }
}
function renderNav() {
  let r0 = parseHash().parts[0] || 'today'; if (!isOpen() && OWN_PAGES.includes(r0)) r0 = 'search';
  const active = r0 === 'charts' ? '#/today' : r0 === 'category' ? '#/categories' : r0 === 'project' ? '#/projects' : r0 === 'article' ? null : '#/' + r0;
  const counts = {}; ALL.forEach(a => counts[a.cat] = (counts[a.cat] || 0) + 1);
  const libN = Object.values(S.lib).filter(e => e.saved).length;
  const { h } = parseHash();
  const navA = n => `<a class="nav-item ${active === n.h ? 'on' : ''}" href="${n.h}">${icon(n.i)}<span>${n.n}</span>${n.h === '#/library' && libN ? `<span class="cnt">${libN}</span>` : n.h === '#/projects' && allProj().length ? `<span class="cnt">${allProj().length}</span>` : ''}</a>`;
  let s = '<div class="nav-group mine"><div class="sec first">閱讀與整理</div>' + NAV.filter(n => n.g === 'mine').map(navA).join('') + '</div><div class="sec">探索文獻</div>' + navs().filter(n => !n.g).map(navA).join('');
  $('#sideNav').innerHTML = s;
  const m = me(); const ac = $('#acctChip');
  if (ac) { ac.innerHTML = `${avatar(m.avatar, 26)}<span class="ac-name"><b>${esc(m.guest && !S.profile.name ? '訪客' : m.name)}</b><small> · ${m.guest ? '未登入' : '已同步'}</small></span><svg class="ac-chev" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg>`; ac.classList.toggle('on', r0 === 'account'); ac.setAttribute('aria-expanded', !!$('.menu-pop')); }
  $('#tabbar').innerHTML = tabs().map(t => { const n = NAV.find(x => x.h === t); return `<a class="tab ${active === t ? 'on' : ''}" href="${t}">${icon(n.i)}<span>${({ '我的專案': '專案', '我的書庫': '書庫', '搜尋文獻': '搜尋' })[n.n] || n.n}</span></a>`; }).join('');
}
function renderCmpBar() {
  const b = $('#cmpBar'); const ids = S.compare.filter(id => BYID.get(id));
  if (!ids.length || parseHash().parts[0] === 'compare') { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = `<span class="covers">${ids.map(id => cover(BYID.get(id), 'xs', false)).join('')}</span><span>已選 ${ids.length} 篇</span><button class="btn plain" data-action="cmp-clear">清除</button><a class="btn" href="#/compare">比較</a>`;
}
function hydrateIcons() { document.querySelectorAll('.i[data-i]').forEach(el => { el.innerHTML = `<svg viewBox="0 0 24 24">${P[el.dataset.i]}</svg>`; el.removeAttribute('data-i'); }); }

/* ================= 今日 ================= */
/* 專題卡的抽象線條圖：像期刊封面，不用卡通插圖 */
function spotArt(kind) {
  const W = 520, H = 300; let g = '';
  if (kind === 'creative') {
    // 兩組同心圓交疊
    for (let i = 0; i < 9; i++) { const r = 30 + i * 17; g += `<circle cx="300" cy="150" r="${r}" opacity="${(0.55 - i * 0.05).toFixed(2)}"/><circle cx="395" cy="150" r="${r}" opacity="${(0.55 - i * 0.05).toFixed(2)}"/>`; }
    g += '<path d="M347.5 60 L347.5 240" stroke-dasharray="2 6" opacity=".6"/><circle cx="347.5" cy="150" r="4" fill="currentColor" stroke="none"/>';
  } else {
    // 節點網絡與網格
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let x = 180; x <= W; x += 34) g += `<path d="M${x} 0V${H}" opacity=".12"/>`;
    for (let y = 14; y <= H; y += 34) g += `<path d="M180 ${y}H${W}" opacity=".12"/>`;
    const P = Array.from({ length: 16 }, () => [220 + rnd() * 280, 30 + rnd() * 240]);
    P.forEach((p, i) => P.slice(i + 1).forEach(q => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 105) g += `<path d="M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}" opacity="${(0.75 - d / 160).toFixed(2)}"/>`; }));
    P.forEach((p, i) => g += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i % 5 === 0 ? 5 : 2.6}" fill="${i % 5 === 0 ? 'currentColor' : 'none'}" opacity="${i % 5 === 0 ? 1 : .8}"/>`);
  }
  return `<svg class="spot-art" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1">${g}</svg>`;
}
function agoText(t) {
  if (!t) return ''; const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return '剛剛'; if (m < 60) return m + ' 分鐘前'; const h = Math.round(m / 60); if (h < 24) return h + ' 小時前';
  const dd = Math.round(h / 24); return dd < 30 ? dd + ' 天前' : new Date(t).toLocaleDateString(LOC);
}
function heroCard(d, book, project) {
  const h = d.getHours(); const hi = h < 5 ? '晚安' : h < 11 ? '早安' : h < 18 ? '午安' : '晚安';
  const m = me(); const nm = m.guest && !S.profile.name ? '' : m.name;
  let cont;
  if (book) {
    const e = entry(book.id); const pg = +e.readPage || 0, tot = +e.readTotal || 0;
    const pct = Math.round(100 * (e.prog || (pg && tot ? pg / tot : 0)));
    const where = pg ? '上次讀到第 ' + pg + (tot ? ' / ' + tot : '') + ' 頁' : '還沒開始讀';
    cont = `<a class="hero-cont" href="#/${hasPdf(book.id) ? 'read' : 'article'}/${esc(book.id)}">
      <span class="hc-ic">${icon('read')}</span>
      <span class="hc-t"><small>繼續閱讀 · ${where}${pct ? ' · 已讀 ' + pct + '%' : ''}${e.lastRead ? ' · ' + agoText(e.lastRead) : ''}</small>
        <b data-noi18n>${esc(mainTitle(book))}</b>
        <em><span class="jn" translate="no">${esc(book.ja || book.j || '')}</span>${book.y ? ' · ' + esc(book.y) : ''}${hasPdf(book.id) ? ' · PDF' : ''}</em>
        ${pct ? `<span class="hc-bar"><i style="width:${pct}%"></i></span>` : ''}</span>
      <span class="hc-go">${icon('arrow')}</span></a>`;
  } else cont = `<a class="hero-btn" href="#/library">${icon('book')}<span>開始閱讀</span></a>`;
  const proj = project ? `<a class="hero-proj" href="#/project/${esc(project.id)}">${icon('folder')}<span>最近的專案：<b>${esc(project.name)}</b></span></a>` : '';
  return `<section class="hero"><div class="hero-in"><h2>${hi}${nm ? '，' + esc(nm) : ''}</h2>${cont}${proj}</div><img class="hero-art" src="artwork/litspace-hero.webp" alt="" aria-hidden="true"></section>`;
}
// 精選專題的兩張卡：選過興趣 → 用他的興趣；沒選但有收藏 → 用收藏最多的分類；都沒有 → ESG 與生成式 AI。
// 不要寫死成網站主人自己的研究題目。興趣多於兩項時每天輪替。
const CAT_Q = { genai: 'generative AI', agent: 'agentic AI', theory: 'generative AI theory', decision: 'AI decision making', ethics: 'responsible AI ethics', token: 'digital finance token' };
function featuredTopics() {
  const n = {}; ALL.forEach(a => n[a.cat] = (n[a.cat] || 0) + 1);
  const cat = k => !isOpen() ? CATS[k] && CAT_Q[k] ? web(CATS[k].name, CAT_Q[k]) : null : CATS[k] && k !== 'other' && n[k] ? { id: k, tag: `精選專題 · ${n[k]} 篇`, h: CATS[k].name, p: CATS[k].desc, url: '#/category/' + k } : null;
  const web = (zh, en, p = '看學術資料庫的相關論文') => ({ id: zh, tag: '精選專題', h: zh, p, url: '#/search?w=' + encodeURIComponent(en || zh) });
  const p = prefOf();
  let mine = p.cats.map(cat).concat(p.kw.map(x => web(x.zh, x.en))).filter(Boolean);
  if (!mine.length) {
    const c = {}; Object.entries(S.lib).forEach(([id, e]) => { const a = e.saved && BYID.get(id); if (a) c[a.cat] = (c[a.cat] || 0) + 1; });
    mine = Object.entries(c).sort((x, y) => y[1] - x[1]).map(x => cat(x[0])).filter(Boolean).slice(0, 2);
  }
  if (mine.length > 2) { const d = Math.floor(Date.now() / 864e5) % mine.length; mine = mine.slice(d).concat(mine.slice(0, d)); }
  for (const x of [web('永續 ESG', 'ESG sustainability', '企業永續、資訊揭露與治理'), cat('genai'), cat('agent')]) if (x && !mine.some(y => y.id === x.id)) mine.push(x);
  return mine.slice(0, 2);
}
function pageToday() {
  const d = new Date();
  const date = d.toLocaleDateString(LOC, { month: 'long', day: 'numeric', weekday: 'long' });
  const topic = (x, art) => `<a href="${esc(x.url)}" class="spot ${art}">
      ${spotArt(art)}
      <div><span>${x.tag}</span><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div><strong>探索專題 ${icon('arrow')}</strong>
    </a>`;
  const reading = Object.entries(S.lib).filter(([id,e]) => e.saved && e.status === 'reading' && BYID.has(id))
    .sort((a,b) => (b[1].lastRead || b[1].updated) - (a[1].lastRead || a[1].updated)).map(([id]) => BYID.get(id));
  const project = allProj().slice().sort((a,b) => b.updated-a.updated)[0];
  const currentBook = reading[0];
  const resume = currentBook && `<a href="#/${hasPdf(currentBook.id)?'read':'article'}/${esc(currentBook.id)}">${icon('read')}<span><small>繼續閱讀${entry(currentBook.id).readPage ? ' · 第 '+Number(entry(currentBook.id).readPage)+' 頁' : ''}</small><b>${esc(mainTitle(currentBook))}</b></span>${icon('arrow')}</a>`;
  const recent = project && `<a href="#/project/${esc(project.id)}">${icon('folder')}<span><small>最近的專案</small><b>${esc(project.name)}</b></span>${icon('arrow')}</a>`;
  const fy = forYou(12);
  const picks = ALL.filter(a => !a.review);
  const assigned = new Set(reading.slice(0,1).map(workKey));
  function take(list, n) {
    return list.filter(a => !a.review && !assigned.has(workKey(a))).slice(0,n).map(a => { assigned.add(workKey(a)); return a; });
  }
  const recommend = take(fy.list.map(x=>x.a), 4);
  const weekly = take(weeklyForMe().map(x=>x.a), 6);
  const hits = take(picks.filter(a => a.top).sort(byScore), 6);
  const free = take(picks.filter(a=>a.pdf).sort(byScore), 6);
  const latest = take(picks.slice().sort(byAdded), 4);
  const ranked = picks.slice().sort(byScore).slice(0, 4);   // 排行榜照實際名次，不排除別區出現過的
  const group = (heading, url, articles, hint='') => !isOpen() || !articles.length ? '' :
    `<section class="discover-block"><div class="discover-title"><h3>${heading}</h3>${hint ? `<small>${esc(hint)}</small>` : ''}<a href="${url}">查看全部 ${icon('arrow')}</a></div>
     <div class="discover-list">${articles.map(a=>`<article class="discover-paper">${cover(a,'sm')}<div>
       <a href="#/article/${esc(a.id)}" title="${esc(a.t)}" data-noi18n>${esc(mainTitle(a))}</a>
       <small><span class="jn" translate="no">${esc(a.ja || a.j)}</span> · ${esc(a.y || '—')} · ${esc((CATS[a.cat]||CATS.other).name)}</small>
       </div>${getBtn(a)}</article>`).join('')}</div></section>`;
  return ['今日探索',`<div class="discover">
    <div class="discover-head"><div><div class="eyebrow" data-noi18n>${esc(date)}</div><h2>今日探索</h2></div>
    <form data-form="quick-find" role="search">${icon('search')}<input type="search" placeholder="搜尋文獻、作者或 DOI" name="query" aria-label="搜尋文獻、作者或 DOI" maxlength="500" required><button type="submit" aria-label="搜尋">${icon('arrow')}</button></form>
    <button class="meet-home" data-meet="open" aria-label="開會議">${icon('video')}<span>開會議</span></button>
    <a class="avatar" href="#/account" aria-label="我的帳號">${avatar(me().avatar,39)}</a></div>
    ${heroCard(d, currentBook, project)}
    ${group('為你推薦','#/foryou',recommend)}
    ${watchStrip()}
    <div class="spot-pair">${featuredTopics().map((x, i) => topic(x, i ? 'patent' : 'creative')).join('')}</div>
    <section class="topic-rail"><div class="discover-title"><h3>熱門主題</h3>${isOpen() ? `<a href="#/categories">所有分類 ${icon('arrow')}</a>` : ''}</div>
    <div class="topic-links">${[['agent','AI Agent'],['genai','生成式 AI'],['theory','AI 理論'],['decision','AI 決策'],['ethics','AI 倫理'],['token','數位金融']].map(([k,title],i)=>`<a href="${isOpen() ? '#/category/' + k : '#/search?w=' + encodeURIComponent(CAT_Q[k])}"><img class="tp-img" src="artwork/topic-${k}.svg" alt="" width="48" height="48"><span>${title}</span></a>`).join('')}</div></section>
    ${group('排行榜','#/charts',ranked,'目前最熱門')}
    ${group('本週新文獻','#/charts?tab=week',weekly,WK.updated?'更新於 '+WK.updated:'')}
    ${!fy.hasI ? `<div class="tune-row">${icon('star')}<span>想看更貼近你研究的文獻？</span><button class="btn soft" data-action="int-open">選擇研究興趣</button></div>`:''}
    ${group('IS 期刊精選','#/search?top=1',hits)}
    ${group('免費全文','#/search?pdf=1',free)}
    ${group('最新收錄','#/search?new=1',latest)}
    ${isOpen() ? `<a class="btn plain" href="#/insights">${icon('insight')}研究洞察</a>` : ''}
    <a class="btn plain" href="#/explore">${icon('plus')}新增文獻</a></div>`];
}

// Saved searches are scoped to this account and device. The baseline changes only on acknowledgement.
function watchKey(q, f) { return JSON.stringify([q.trim().toLowerCase(), ...Object.keys(DEF_F()).map(k => f[k])]); }
function watches() { return S.watches ||= []; }
function matchingWatch() { return watches().find(w => watchKey(w.q, w.f) === watchKey(ui.q, ui.f)); }
function watchStrip() {
  if (!isOpen() || !watches().length) return '';
  return `<div class="watch-strip"><b>${icon('bookmark')}追蹤搜尋</b><div>${watches().map((w,i) => {
    const n = filtered(w.q,w.f).res.filter(a => !w.seen.includes(workKey(a))).length;
    return `<button class="pill" data-action="watch-open" data-v="${i}"><span data-noi18n>${esc(w.name)}</span>${n?`<strong>+${n}</strong>`:''}</button>`;
  }).join('')}</div><button class="btn plain" data-action="watch-manage">管理</button></div>`;
}
function watchControls() {
  const w = matchingWatch();
  const count = w ? filtered().res.filter(a => !w.seen.includes(workKey(a))).length : 0;
  return `<div class="watch-actions">${w ? `<span>追蹤中 · 新增 ${count} 篇</span>${count?`<button class="btn plain" data-action="watch-new">${ui.delta?'看全部結果':'只看新增'}</button><button class="btn plain" data-action="watch-ack">標記已查看</button>`:''}<button class="btn plain" data-action="watch-manage">管理</button>` : '<button class="btn soft" data-action="watch-save">'+icon('bookmark')+'儲存搜尋</button>'}</div>`;
}
function manageWatches() {
  openSheet(`<h3>追蹤搜尋</h3><p class="lead">在這台裝置記住搜尋與篩選條件。收錄新文獻後會顯示新增篇數，按「標記已查看」重設計數。</p><div class="opt-list">${watches().map((w,i)=>`<div class="opt"><button style="min-width:0;flex:1;text-align:left;overflow-wrap:anywhere" data-action="watch-open" data-v="${i}"><b data-noi18n>${esc(w.name)}</b><small>${esc(w.q || '篩選條件')} · ${filtered(w.q,w.f).res.length} 篇</small></button><button class="btn plain" data-action="watch-remove" data-v="${i}">取消追蹤</button></div>`).join('')||'<p>還沒有追蹤的搜尋</p>'}</div><div class="sheet-actions"><button class="btn" data-action="close-sheet">完成</button></div>`);
}
function runSiteSearch(q, f = DEF_F()) {
  if (!isOpen()) {   // 沒有站內清單：直接查學術資料庫；貼 DOI 就直接辨識
    q = q.trim(); if (!q) return go('#/search'); pushHistory(q);
    if (extractId(q)) { ui.ext = 'doi'; ext.doi = q; go('#/explore'); runDoi(); return; }
    ui.scope = 'world'; ext.au = ''; ui.q = ext.q = q; ext.results = null; setTimeout(runOpenAlex, 0); go('#/search'); window.scrollTo(0, 0); return;
  }
  ui.q = q.trim(); ui.scope='site'; ui.f={...DEF_F(),...f}; ui.limit=30; ui.delta=false;
  pushHistory(ui.q); scrollPos['#/search']=0; go('#/search'); window.scrollTo(0,0);
}

/* ================= 排行榜 ================= */
function pageCharts() {
  let list = ALL.slice();
  if (ui.chartCat !== 'all') list = list.filter(a => a.cat === ui.chartCat);
  if (ui.chart === 'hot') list.sort(byScore);
  else if (ui.chart === 'new') list.sort(byNewest);
  else if (ui.chart === 'oa') list = list.filter(a => a.pdf).sort(byScore);
  else if (ui.chart === 'top') list = list.filter(a => a.top).sort(byScore);
  else if (ui.chart === 'week') list = list.filter(a => a.weekly).sort((x, y) => (x.wr || 99) - (y.wr || 99));
  const seg = [['hot', '熱門'], ...(WEEKLY.length ? [['week', '每週推薦']] : []), ['new', '最新'], ['top', '頂尖期刊'], ['oa', '免費全文']];
  let h = `<div class="page-head"><div><div class="eyebrow">排行榜</div><h2>熱門文獻</h2></div></div>
  <div class="hstack" style="margin-bottom:6px"><div class="seg" role="tablist">${seg.map(([k, n]) => `<button role="tab" aria-selected="${ui.chart === k}" class="${ui.chart === k ? 'on' : ''}" data-action="chart" data-v="${k}" data-k="chart-${k}">${n}</button>`).join('')}</div>
  <span class="spacer"></span><label class="pill"><select data-input="chartCat" data-k="chartCat" aria-label="分類"><option value="all">全部分類</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${ui.chartCat === k ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label></div>
  <div class="list">${list.slice(0, ui.limit).map((a, i) => item(a, { rank: i + 1 })).join('') || '<div class="empty"><h4>沒有符合的文獻</h4></div>'}</div>
  ${list.length > ui.limit ? `<div class="load-more"><button class="btn soft" data-action="more" data-k="more">顯示更多（共 ${list.length} 篇）</button></div>` : ''}`;
  return ['排行榜', h];
}

/* ================= 分類 ================= */
function pageCategories() {
  const counts = {}; ALL.forEach(a => counts[a.cat] = (counts[a.cat] || 0) + 1);
  let h = `<div class="page-head"><div><div class="eyebrow">瀏覽</div><h2>分類</h2></div></div>
  <div class="cats">${Object.entries(CATS).filter(([k]) => counts[k]).map(([k, c]) => `<a class="cat tone-bg" href="#/category/${k}" style="--tone:${c.tone}"><span class="ci tone-fg">${icon(c.icon)}</span><span><b>${c.name}</b><small>${counts[k]} 篇 · ${c.desc}</small></span></a>`).join('')}</div>`;
  const methods = {}; ALL.forEach(a => { if (a.m) { const k = methodGroup(a.m); methods[k] = (methods[k] || 0) + 1; } });
  h += `<section class="section">${secHead('研究方法', '')}<div class="suggest">${Object.entries(methods).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<button class="pill" data-action="search-term" data-v="${esc(m.replace(/研究$/, ''))}">${esc(m)} <span class="muted">${n}</span></button>`).join('')}</div></section>`;
  const js = {}; ALL.forEach(a => { js[a.j] ||= 0; js[a.j]++; });
  h += `<section class="section">${secHead('期刊', '')}<div class="suggest">${Object.entries(js).sort((a, b) => b[1] - a[1]).slice(0, 24).map(([j, n]) => `<button class="pill" data-action="filter-journal" data-v="${esc(j)}">${esc(j)} <span class="muted">${n}</span></button>`).join('')}</div></section>`;
  return ['分類', h];
}
function pageCategory(k) {
  const c = CATS[k]; if (!c) return ['分類', '<div class="empty"><h4>找不到分類</h4></div>'];
  let list = ALL.filter(a => a.cat === k);
  const topics = {}; list.forEach(a => topics[a.topic] = (topics[a.topic] || 0) + 1);
  const tsel = ui.catTopicFor === k ? ui.catTopic : null;
  if (tsel) list = list.filter(a => a.topic === tsel);
  list.sort(ui.catSort === 'new' ? byNewest : byScore);
  let h = `<div class="story wide tone-bg" style="--tone:${c.tone};min-height:200px;margin-bottom:26px"><div class="art">${waves('cat' + k, c.tone, 18, .3)}</div>
    <div><div class="kicker tone-fg">${list.length} 篇文獻</div><h4>${c.name}</h4><p class="desc">${c.desc}</p></div></div>
  <div class="hstack"><div class="seg">${[['hot', '熱門'], ['new', '最新']].map(([v, n]) => `<button class="${ui.catSort === v ? 'on' : ''}" data-action="catSort" data-v="${v}" data-k="cs-${v}">${n}</button>`).join('')}</div>
    <span class="spacer"></span><button class="btn plain" data-action="export-cat" data-v="${k}">${icon('download')}匯出 BibTeX</button></div>`;
  if (Object.keys(topics).length > 1) h += `<div class="filters"><button class="pill ${!tsel ? 'on' : ''}" data-action="catTopic" data-v="" data-for="${k}">全部</button>${Object.entries(topics).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<button class="pill ${tsel === t ? 'on' : ''}" data-action="catTopic" data-v="${esc(t)}" data-for="${k}">${esc(t)} <span class="muted">${n}</span></button>`).join('')}</div>`;
  h += `<div class="list mt">${list.map(a => item(a, { showCat: false })).join('')}</div>`;
  return [c.name, h];
}

/* ================= 搜尋 ================= */
function hasFilterOn() { const f = ui.f; return f.cat !== 'all' || f.year !== 'all' || f.j !== 'all' || f.oa || f.pdf || f.zh || f.unread || f.top || f.matched || f.review || f.sort !== 'rel'; }
function filtered(q=ui.q, f=ui.f) {
  let { terms, res } = search(q);
  res = res.filter(a => (!f.top || a.top) && (!f.matched || a.matched) && (!f.review || a.review) && (f.cat === 'all' || a.cat === f.cat) && (f.year === 'all' || (f.year === 'old' ? (a.y || 0) <= 2023 : String(a.y) === f.year)) && (f.j === 'all' || a.j === f.j) && (!f.oa || a.oa) && (!f.pdf || a.pdf || hasPdf(a.id)) && (!f.zh || a.zh) && (!f.unread || !(entry(a.id) && entry(a.id).status === 'done')));
  if (f.sort === 'new') res.sort(byNewest); else if (f.sort === 'hot' || !terms.length) res.sort(byScore);
  return { terms, res };
}
function filteredVisible() {
  const result = filtered(), w = ui.delta && matchingWatch();
  if(w) result.res=result.res.filter(a=>!w.seen.includes(workKey(a)));
  return result;
}
function resultsHtml() {
  const { terms, res } = filteredVisible();
  if (!res.length) return `${watchControls()}<div class="empty">${icon('search')}<h4>找不到符合的文獻</h4><p>試試較短的關鍵字或清除篩選。</p>${ui.q ? `<p class="mt"><button class="btn" data-action="scope" data-v="world">${icon('globe')}到學術資料庫找「${esc(ui.q)}」</button></p>` : ''}</div>`;
  return `<div class="watch-bar">${watchControls()}<div class="hstack"><p class="result-info">共 ${res.length} 篇${terms.length ? `，符合「${esc(ui.q)}」` : ''}</p><span class="spacer"></span><button class="btn plain" data-action="matrix-results">${icon('grid')}建立整理表</button><button class="btn plain" data-action="export-results">${icon('download')}匯出結果</button></div></div>
    <div class="list">${res.slice(0, ui.limit).map(a => item(a, { terms })).join('')}</div>
    ${res.length > ui.limit ? `<div class="load-more"><button class="btn soft" data-action="more" data-k="more">顯示更多（還有 ${res.length - ui.limit} 篇）</button></div>` : ''}
    ${ui.q ? `<div class="world-hint">${icon('globe')}<div><b>沒有你要的？</b><small>上面只有網站收錄的 ${ALL.length} 篇。到學術資料庫（OpenAlex，收錄超過兩億篇論文）找「${esc(ui.q)}」，找到可以一鍵加入書庫。</small></div><button class="btn" data-action="scope" data-v="world">搜尋學術資料庫</button></div>` : ''}`;
}
function pageSearch() {
  const f = ui.f;
  const years = [...new Set(ALL.map(a => a.y).filter(y => y >= 2024))].sort((a, b) => b - a);
  const jc = {}; ALL.forEach(a => jc[a.j] = (jc[a.j] || 0) + 1); const js = Object.keys(jc).sort((a, b) => jc[b] - jc[a]);
  const sugg = ['Generative AI', 'ChatGPT', 'LLM', 'Agent', 'decision', 'Trust', 'adoption', 'platform', 'governance', 'NFT'];
  const tg = (v, n) => `<button class="pill ${f[v] ? 'on' : ''}" data-action="toggle-f" data-v="${v}" data-k="f-${v}" aria-pressed="${f[v]}">${n}</button>`;
  const scope = !isOpen() ? '' : `<div class="seg scope-seg"><button class="${ui.scope !== 'world' ? 'on' : ''}" data-action="scope" data-v="site">${icon('book')}本站收錄 ${ALL.length} 篇</button><button class="${ui.scope === 'world' ? 'on' : ''}" data-action="scope" data-v="world">${icon('globe')}學術資料庫</button></div>`;
  if (ui.scope === 'world' || !isOpen()) {
    return ['搜尋文獻', `<div class="page-head"><div><div class="eyebrow">OpenAlex・超過兩億篇論文</div><h2>搜尋文獻</h2></div></div>${scope}
    <form class="search-bar" data-form="world">${icon('globe')}<input id="q" type="search" data-input="q" data-k="q" value="${esc(ui.q)}" placeholder="輸入關鍵字、完整標題、作者或 DOI" autocomplete="off" enterkeyhint="search"><button class="btn" type="submit">搜尋</button></form>
    ${(() => { const nOn = [ext.au, ext.to || (ext.from || 'all') !== yrDef(), ext.jid, ext.method, ext.type, ext.cite, ext.oa].filter(Boolean).length; return `<div class="xf">
      <div class="xf-head"><b>${icon('filter')}篩選條件</b>${nOn ? `<span class="xf-n">${nOn}</span><button class="xf-clear" data-action="ext-reset">清除</button>` : ''}
        <label class="xf-sort">排序<select data-input="ext.sort" data-k="extsort"><option value="relevance" ${ext.sort === 'relevance' ? 'selected' : ''}>相關度</option><option value="cited" ${ext.sort === 'cited' ? 'selected' : ''}>引用次數</option><option value="new" ${ext.sort === 'new' ? 'selected' : ''}>最新</option></select></label></div>
      <div class="xf-grid">
        <div class="xf-f"><span>出版年份</span><div class="xf-in xf-yr ${ext.to || (ext.from || 'all') !== yrDef() ? 'on' : ''}"><input type="number" min="1900" max="2100" placeholder="最早" data-input="ext.from" data-k="extfrom" value="${esc(ext.from === 'all' ? '' : ext.from)}"><i>至</i><input type="number" min="1900" max="2100" placeholder="最新" data-input="ext.to" data-k="extto" value="${esc(ext.to)}"></div></div>
        <label class="xf-f"><span>作者</span><input class="xf-in ${ext.au ? 'on' : ''}" data-input="ext.au" data-k="extau" value="${esc(ext.au)}" placeholder="例如 Shelby Hunt" autocomplete="off" enterkeyhint="search"></label>
        <div class="xf-f"><span>期刊</span>${ext.jid ? `<div class="xf-in on xf-jn"><b title="${esc(ext.jname)}">${esc(ext.jname)}</b><button data-action="ext-jclear" aria-label="取消限定期刊">${icon('x')}</button></div>` : `<button class="xf-in xf-btn" data-action="ext-journal">不限<em>選擇</em></button>`}</div>
        <div class="xf-f"><span>研究方法</span><select class="xf-in ${ext.method ? 'on' : ''}" data-input="ext.method" data-k="extmethod"><option value="">不限</option>${Object.entries(EXT_METHODS).map(([k, [n]]) => `<option value="${k}" ${ext.method === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="xf-f"><span>文獻類型</span><select class="xf-in ${ext.type ? 'on' : ''}" data-input="ext.type" data-k="exttype"><option value="">不限</option>${Object.entries(EXT_TYPES).map(([k, [n]]) => `<option value="${k}" ${ext.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="xf-f"><span>被引用次數</span><select class="xf-in ${ext.cite ? 'on' : ''}" data-input="ext.cite" data-k="extcite"><option value="">不限</option>${[10, 50, 100, 500].map(n => `<option value="${n}" ${String(ext.cite) === String(n) ? 'selected' : ''}>至少 ${n} 次</option>`).join('')}</select></div>
        <div class="xf-f"><span>全文</span><button class="xf-in xf-tg ${ext.oa ? 'on' : ''}" data-action="ext-oa" role="switch" aria-checked="${ext.oa}"><i></i>只看免費全文</button></div>
      </div>
      <p class="xf-note">開始年份會記住你的設定，留空就是不限年份。</p>
      ${ext.method ? `<p class="xf-note">研究方法是用標題與摘要裡的關鍵字判斷（${esc(EXT_METHODS[ext.method][1].split('|').join('、'))}），可能有漏找或誤判。</p>` : ''}
    </div>`; })()}
    <div id="extResults">${extResultsHtml()}</div><p class="notice mt">${icon('info')}<span>會把關鍵字送到 OpenAlex 查詢；輸入中文時會先用 Google 翻譯（忙碌時改用 MyMemory）翻成英文，翻譯結果請人工確認。按「收藏」會加入你的書庫。</span></p>`];
  }
  let h = `<div class="page-head"><div><div class="eyebrow">${ALL.length} 篇文獻</div><h2>搜尋文獻</h2></div></div>${scope}
  <div class="search-bar">${icon('search')}<input id="q" type="search" data-input="q" data-k="q" value="${esc(ui.q)}" placeholder="標題、作者、期刊、DOI、主題…" autocomplete="off" enterkeyhint="search"><button class="clear" id="clearQ" data-action="clear-q" aria-label="清除" ${ui.q ? '' : 'hidden'}>${icon('x')}</button></div>
  <div class="filters">
    <label class="pill ${f.cat !== 'all' ? 'on' : ''}"><select data-input="f.cat" data-k="fcat" aria-label="分類"><option value="all">所有分類</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${f.cat === k ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label>
    <label class="pill ${f.year !== 'all' ? 'on' : ''}"><select data-input="f.year" data-k="fyear" aria-label="年份"><option value="all">所有年份</option>${years.map(y => `<option value="${y}" ${f.year === String(y) ? 'selected' : ''}>${y}</option>`).join('')}<option value="old" ${f.year === 'old' ? 'selected' : ''}>2023 以前</option></select></label>
    <label class="pill ${f.j !== 'all' ? 'on' : ''}"><select data-input="f.j" data-k="fj" aria-label="期刊" style="max-width:180px;text-overflow:ellipsis"><option value="all">所有期刊</option>${js.map(j => `<option value="${esc(j)}" ${f.j === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
    ${tg('pdf', '免費 PDF')}${tg('zh', '有中文摘要')}${tg('unread', '未讀')}${tg('top','十大 IS 期刊')}${tg('matched','題名相符')}${tg('review','待確認')}
    <span class="spacer"></span>
    <label class="pill">排序：<select data-input="f.sort" data-k="fsort"><option value="rel" ${f.sort === 'rel' ? 'selected' : ''}>相關度</option><option value="hot" ${f.sort === 'hot' ? 'selected' : ''}>熱門</option><option value="new" ${f.sort === 'new' ? 'selected' : ''}>最新</option></select></label>
    ${hasFilterOn() ? '<button class="btn plain" data-action="reset-f">清除篩選</button>' : ''}
  </div>
  ${watchStrip()}<div id="searchHome" ${ui.q || hasFilterOn() ? 'hidden' : ''}>`;
  if (S.history.length) h += `<section class="section">${secHead('最近搜尋', '')}<div class="suggest">${S.history.map(t => `<button class="pill" data-action="search-term" data-v="${esc(t)}">${icon('clock')}${esc(t)}</button>`).join('')}<button class="btn plain" data-action="clear-history">清除</button></div></section>`;
  h += `<section class="section">${secHead('熱門關鍵字', '')}<div class="suggest">${sugg.map(t => [t, search(t).res.length]).filter(x => x[1]).map(([t, n]) => `<button class="pill" data-action="search-term" data-v="${esc(t)}">${esc(t)} <span class="muted">${n}</span></button>`).join('')}</div></section>
    <section class="section">${secHead('全部文獻', '依熱門程度排序')}</section></div><div id="results">${resultsHtml()}</div>`;
  return ['搜尋文獻', h];
}
function updateSearch() {
  const home = $('#searchHome'), res = $('#results'); if (!res) return;
  if (home) home.hidden = !!(ui.q || hasFilterOn());
  const c = $('#clearQ'); if (c) c.hidden = !ui.q;
  res.innerHTML = resultsHtml(); hydrateIcons();
}
function pushHistory(q) { q = q.trim(); if (!q) return; S.history = [q].concat(S.history.filter(x => x !== q)).slice(0, 8); saveState(); }

/* ================= 學校圖書館 =================
   只負責「帶到學校圖書館自己的網站」：登入在學校的頁面完成，這裡不會經手帳號密碼，也不會自動下載。
   要加其他學校，在 SCHOOLS 補一筆：full＝用篇名查全文（查詢不用登入，點結果的篇名才登入），journal＝查期刊有沒有訂（不用登入，沒有可省略）。
   copy：該校要先登入才能搜尋，網址帶不進篇名，所以按下時先把篇名複製好。
   下面的網址都取自各校圖書館官網（2026-12 確認）；多數學校用同一套 Primo，用 primo() 產生。 */
const mailOf = d => new RegExp('@(.+\\.)?' + d.replace(/\./g, '\\.') + '$', 'i');
const primo = (name, short, k, inst, help, scope = 'MyInst_and_CI', mail = k + '.edu.tw') => {
  const base = `https://${k}.primo.exlibrisgroup.com/discovery/`, vid = `vid=886${inst}:886${inst}&lang=zh-tw`;
  return { name, short, host: k + '.primo.exlibrisgroup.com', mail: mailOf(mail), help,
    full: t => `${base}search?${vid}&tab=Everything&search_scope=${scope}&query=any,contains,${encodeURIComponent(t)}` };
};
const SCHOOLS = {
  ntub: { name: '國立臺北商業大學', short: '北商大', host: 'eresources.ntub.edu.tw', mail: /@(.+\.)?ntub\.edu\.tw$/i, help: 'https://library.ntub.edu.tw/wSite/ct?xItem=2890&ctNode=798&mp=1',
    // 走圖書館自己的「整合查詢」。不要用 /searchRedirectEDS：北商大沒有設定 EBSCO 學校代碼，登入後會出錯。
    // ScienceDirect 在整合查詢裡只回傳「無題名」，所以 Elsevier（DOI 10.1016）直接從圖書館的登入入口轉到 ScienceDirect。
    full: (t, doi) => /^10\.1016\//.test(doi || '')
      ? 'https://eresources.ntub.edu.tw/sendURLApiV3?hyintid=81005&linktype=1&url=' + encodeURIComponent('https://www.sciencedirect.com/search?qs=' + encodeURIComponent(t))
      : 'https://eresources.ntub.edu.tw/searchResult?centralized=N&decentralized=Y&mode=simple&searchField=TI'
        + (/[\u4e00-\u9fff]/.test(t) ? ['17184', '20015', '40048'] : ['10121L101', '84998', '80961', '80644']).map(d => '&db=' + d).join('') + '&searchInput=' + encodeURIComponent(t),
    journal: j => 'https://eresources.ntub.edu.tw/resourceList?mode=simple&pageType=search&resourceType=journal&searchBlockType=resource&searchInput=' + encodeURIComponent(j) },
  ntu: primo('國立臺灣大學', '臺大', 'ntu', 'NTU_INST', 'https://www.lib.ntu.edu.tw/network'),
  ntut: { name: '國立臺北科技大學', short: '北科大', host: 'search.lib.ntut.edu.tw', mail: mailOf('ntut.edu.tw'), help: 'https://lib.ntut.edu.tw/', copy: true,
    full: () => 'https://search.lib.ntut.edu.tw/ntut/jumper/index.jsp' },
  ntust: { name: '國立臺灣科技大學', short: '臺科大', host: 'EBSCO（臺科大圖書館）', mail: mailOf('ntust.edu.tw'), help: 'https://library.ntust.edu.tw/p/412-1049-178.php?Lang=zh-tw',
    full: t => 'https://search.ebscohost.com/login.aspx?direct=true&authtype=ip,guest&custid=s3143671&groupid=main&profile=eds&bquery=' + encodeURIComponent(t) },
  ntpu: { name: '國立臺北大學', short: '北大', host: 'ntpu.summon.serialssolutions.com', mail: mailOf('ntpu.edu.tw'), help: 'https://library.ntpu.edu.tw/',
    full: t => 'https://ntpu.summon.serialssolutions.com/#!/search?ho=t&l=zh-TW&q=' + encodeURIComponent(t) },
  nccu: primo('國立政治大學', '政大', 'nccu', 'NCCU_INST', 'https://www.lib.nccu.edu.tw/'),
  nthu: primo('國立清華大學', '清大', 'nthu', 'UST_NTHU', 'https://www.lib.nthu.edu.tw/', 'MyInst_and_CI_NoResearch'),
  nycu: primo('國立陽明交通大學', '陽明交大', 'nycu', 'UST_NYCU', 'https://www.lib.nycu.edu.tw/'),
  ntnu: { name: '國立臺灣師範大學', short: '臺師大', host: 'EBSCO（臺師大圖書館）', mail: mailOf('ntnu.edu.tw'), help: 'https://www.lib.ntnu.edu.tw/service/database_03.jsp',
    full: t => 'https://research.ebsco.com/c/bnhxo7/search/results?acr_values=guest&q=' + encodeURIComponent(t) },
  ncu: primo('國立中央大學', '中央', 'ncu', 'UST_NCU', 'https://lib.ncu.edu.tw/service/libvpn.php'),
  ccu: primo('國立中正大學', '中正', 'ccu', 'CCU_INST', 'https://lib.ccu.edu.tw/p/426-1011-195.php?Lang=zh-tw'),
  nchu: primo('國立中興大學', '中興', 'nchu', 'NCHU_INST', 'https://www.lib.nchu.edu.tw/'),
  nsysu: primo('國立中山大學', '中山', 'nsysu', 'NSYSU_INST', 'https://lis.nsysu.edu.tw/p/404-1001-313656.php?Lang=zh-tw'),
  ncku: primo('國立成功大學', '成大', 'ncku', 'NCKU_INST', 'https://www.lib.ncku.edu.tw/'),
  cgu: { name: '長庚大學', short: '長庚', host: 'primon.lib.cgu.edu.tw', mail: mailOf('cgu.edu.tw'), help: 'https://www.cgu.edu.tw/library/Contents?nodeId=12573',
    full: t => 'https://primon.lib.cgu.edu.tw/primo-explore/search?vid=CGU_N&lang=zh_TW&query=any,contains,' + encodeURIComponent(t) }
};
const copyTitle = t => navigator.clipboard?.writeText(t).then(() => toast('已複製篇名，登入圖書館後貼上搜尋'), () => toast('請手動複製篇名，登入圖書館後貼上搜尋'));
// 沒選過時，用學校信箱登入的人自動帶入；選「不使用」會存成空字串
const mySchool = () => { const k = prefOf().school; return SCHOOLS[k !== undefined ? k : Object.keys(SCHOOLS).find(x => SCHOOLS[x].mail.test(me().email || ''))] || null; };
const needSub = a => !!(a && a.doi && !a.pdf && !a.oa && !a.oaUrl);
// 還沒選學校時也叫同一個名字：按下去先選學校，選好就直接開這一篇
const libBtn = (a, cls) => { const sc = mySchool(); if (cls !== 'act') cls = 'btn ' + cls; return sc ? `<a class="${cls}" href="${esc(sc.full(a.t, a.doi))}" target="_blank" rel="noopener noreferrer"${sc.copy ? ` data-copy-title="${esc(a.t)}"` : ''}>${icon('book')}用學校圖書館開啟</a>` : `<button class="${cls}" data-action="school-open" data-t="${esc(a.t)}" data-doi="${esc(a.doi || '')}">${icon('book')}用學校圖書館開啟</button>`; };
function schoolSheet(title, doi) {
  ui.schoolFor = title ? [title, doi] : null; const cur = mySchool();
  openSheet(`<h3>學校圖書館</h3><p class="lead">${title ? '先選你的學校，選好會直接到學校圖書館查這一篇。' : '選好學校後，文獻頁的「用學校圖書館開啟」會帶你到學校圖書館查全文。'}</p>
    <div class="opt-list">${Object.entries(SCHOOLS).map(([k, x]) => `<button class="opt" data-action="school-set" data-v="${k}" aria-pressed="${cur === x}">${icon('book')}<div style="flex:1"><b>${x.name}</b><small>${x.short}</small></div>${cur === x ? icon('check') : ''}</button>`).join('')}
    <button class="opt" data-action="school-set" data-v="" aria-pressed="${!cur}">${icon('x')}<div style="flex:1"><b>不選擇</b><small>之後按按鈕時再選</small></div>${!cur ? icon('check') : ''}</button></div>
    <p class="notice mt">${icon('lock')}<span>帳號密碼請只在學校圖書館的網站輸入。LitSpace 不會要求、也不會保存你的學校帳密。</span></p>`);
}

/* ================= 文獻頁 ================= */
function pdfSection(a) {
  const meta = S.pdfs[a.id];
  const drop = `<label class="drop" data-drop="${esc(a.id)}">${icon('upload')} ${meta ? '換一個 PDF 檔' : a.pdf ? '已經自己下載了？把 PDF 拖到這裡或點此匯入' : '從學校圖書館下載後，把 PDF 拖到這裡或點此匯入'}<input type="file" accept="application/pdf,.pdf" data-input="pdf-file" data-id="${esc(a.id)}" hidden></label>`;
  let card;
  if (meta) card = `<div class="pdf-card"><span class="doc">PDF</span><div class="txt"><b>已存在書庫</b><span>${esc(meta.name)} · ${fmtSize(meta.size)}</span></div>
    <div class="acts"><a class="btn dark" href="#/read/${esc(a.id)}">${icon('read')}閱讀與翻譯</a><button class="btn soft" data-action="pdf-download" data-id="${esc(a.id)}">${icon('download')}下載</button><button class="btn danger" data-action="pdf-remove" data-id="${esc(a.id)}">移除</button></div></div>`;
  else if (hasPdf(a.id)) { const t = TEAMS.find(x => x.files[a.id]); const f = t.files[a.id]; card = `<div class="pdf-card"><span class="doc">PDF</span><div class="txt"><b>共用專案「${esc(t.name)}」分享的 PDF</b><span>${esc(f.name)} · ${fmtSize(f.size)} · ${esc(f.by || '')} 分享</span></div>
    <div class="acts"><a class="btn dark" href="#/read/${esc(a.id)}">${icon('read')}閱讀與翻譯</a></div></div>`; }
  else if (a.pdf) card = `<div class="pdf-card"><span class="doc">PDF</span><div class="txt"><b>免費全文 PDF</b><span>來源：${esc(new URL(a.pdf).host.replace(/^www\./, ''))}${a.lic ? ' · 授權 ' + esc(a.lic.toUpperCase()) : ''}</span></div>
    <div class="acts"><button class="btn dark" data-action="pdf-save" data-id="${esc(a.id)}">${icon('download')}存到書庫並閱讀</button><a class="btn soft" href="${esc(a.pdf)}" target="_blank" rel="noopener noreferrer">${icon('external')}開啟 PDF</a></div></div>`;
  else if (a.oaUrl) card = `<div class="pdf-card"><span class="doc">WEB</span><div class="txt"><b>免費全文（網頁版）</b><span>沒有直接的 PDF 檔，可到全文頁閱讀或下載</span></div><div class="acts"><a class="btn soft" href="${esc(a.oaUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')}前往全文頁</a></div></div>`;
  else if (a.review) card = '<p class="muted">書目尚待確認，請先核對原始來源再匯入 PDF。</p>';
  else {
    const sc = mySchool(); const link = (u, cls, ic, t) => `<a class="btn ${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${icon(ic)}${t}</a>`;
    card = `<div class="pdf-card"><span class="doc">${icon('lock')}</span><div class="txt"><b>需要訂閱</b><span>${sc ? (sc.copy ? `按下會先複製篇名，登入${sc.short}圖書館後貼上搜尋，下載 PDF 再回來匯入` : `在${sc.short}圖書館的結果點這篇論文，登入後下載 PDF，再回來匯入`) : '可透過學校圖書館的資料庫取得全文'}</span></div><div class="acts">${libBtn(a, 'dark')}${sc && sc.journal && a.j && a.j !== '未知來源' ? link(sc.journal(a.j), 'soft', 'search', '查學校有沒有訂') : ''}${a.url ? link(a.url, 'soft', 'external', '出版社頁面') : ''}</div></div>${sc ? `<p class="small muted lib-note">帳號密碼只在學校的登入頁輸入，LitSpace 不會經手。${sc.journal ? '查不到時可先看學校有沒有訂這本期刊。' : '查不到時，通常是學校沒有訂這一篇。'}<a href="${esc(sc.help)}" target="_blank" rel="noopener noreferrer">登入說明</a></p>` : ''}`;
  }
  return `<section class="section" id="pdfSec">${secHead('全文', '')}${card}${drop}</section>`;
}
function pageArticle(id) {
  const a = BYID.get(id);
  if (!a) return ['找不到文獻', `<div class="empty">${icon('info')}<h4>找不到這篇文獻</h4><p>它可能已被刪除。<a href="#/search">回到搜尋</a></p></div>`];
  const c = CATS[a.cat] || CATS.other;
  const e = entry(a.id) || { status: null, rating: 0, note: '', tags: [] };
  if (ui.absFor !== a.id) { ui.abs = a.zh ? 'zh' : 'en'; ui.absFor = a.id; ui.absOpen = false; }
  const absText = ui.abs === 'zh' ? a.zh : a.en;
  const kp = keyPoints(a.en); const sim = similar(a, 6);
  const fmts = [['apa', 'APA 7'], ['mla', 'MLA'], ['chicago', 'Chicago'], ['bibtex', 'BibTeX'], ['ris', 'RIS']];
  const auN = parseAuthors(a.au).length; const trd = ui.absTr[a.id];
  let h = `<div class="app-hero">${cover(a, 'lg', false)}
    <div class="app-hero-main"><h2>${esc(mainTitle(a))}</h2>${a.tz ? `<p class="zh" lang="en">${esc(a.t)}</p>` : ''}
      <p class="by">${esc(a.au || '作者未知')}</p>
      <div class="item-acts" style="margin-top:10px">${recordBadge(a)}${a.top ? '<span class="badge">十大 IS 期刊</span>' : ''}${e.status ? `<span class="badge acc">${STATUS[e.status].name}</span>` : ''}</div>
      <div class="hero-actions">${getBtn(a)}
        ${hasPdf(a.id) ? `<a class="btn dark" href="#/read/${esc(a.id)}">${icon('read')}閱讀</a>` : a.pdf ? `<button class="btn soft" data-action="pdf-save" data-id="${esc(a.id)}">${icon('download')}免費 PDF</button>` : ''}
        ${hasPdf(a.id) ? '' : libBtn(a, a.pdf || a.oaUrl ? 'soft' : 'dark')}
        <button class="btn soft" data-action="compare" data-id="${esc(a.id)}">${icon('compare')}${inCmp(a.id) ? '已加入比較' : '加入比較'}</button>
        <button class="btn soft" data-action="open-cite">${icon('quote')}引用</button>
        <button class="btn soft" data-action="pj-pick" data-id="${esc(a.id)}">${icon('folder')}${projOf(a.id).length ? `專案（${projOf(a.id).length}）` : '加入專案'}</button>
        <button class="btn plain" data-action="share" data-id="${esc(a.id)}">${icon('share')}分享</button>
        ${a.custom ? `<button class="btn plain" data-action="edit-meta" data-id="${esc(a.id)}">${icon('edit')}編輯書目</button>` : ''}
        ${a.custom ? `<button class="btn danger" data-action="delete-custom" data-id="${esc(a.id)}">${icon('trash')}刪除</button>` : ''}
      </div></div></div>
  ${recordNotice(a)}<div class="stats">
    <div class="stat"><small>期刊</small><b><span class="jn" translate="no">${esc(a.ja)}</span></b><span title="${esc(a.j)}"><span class="jn" translate="no">${esc(a.j)}</span></span></div>
    <div class="stat"><small>年份</small><b>${a.y || '—'}</b><span>${esc(a.v || '')}</span></div>
    <div class="stat"><small>分類</small><b style="--tone:${c.tone}" class="tone-fg">${icon(c.icon)}</b><span>${esc(c.name)}</span></div>
    <div class="stat"><small>熱度</small><b>${a.score ? a.score.toFixed(1) : '—'}</b><span>${a.cite ? a.cite + ' 次引用' : '熱度分數'}</span></div>
    <div class="stat"><small>作者</small><b>${auN || '—'}</b><span>位</span></div>
    <div class="stat"><small>全文</small><b>${icon(a.oa ? 'unlock' : 'lock')}</b><span>${a.pdf ? '免費 PDF' : a.oa ? '免費網頁' : a.review ? '待確認' : '需訂閱'}</span></div>
  </div>`;
  h += `<section class="section"><div class="sec-head"><div><h3>摘要</h3></div>${a.zh && a.en ? `<div class="seg">${[['zh', '中文'], ['en', 'English']].map(([k, n]) => `<button class="${ui.abs === k ? 'on' : ''}" data-action="abs" data-v="${k}" data-k="abs-${k}">${n}</button>`).join('')}</div>` : ''}</div>
    ${absText ? `<div class="prose ${ui.absOpen || absText.length < 320 ? '' : 'clamp'}" ${ui.abs === 'en' ? 'lang="en"' : ''}>${esc(absText)}</div>${!ui.absOpen && absText.length >= 320 ? '<button class="more" data-action="abs-more">更多</button>' : ''}` : '<p class="muted">這篇文獻尚無摘要。</p>'}
    ${ui.abs === 'en' && a.en ? (trd ? `<div class="tr-box"><small>機器翻譯（${S.tr === 'builtin' ? '瀏覽器內建' : 'Google'}），請對照原文</small>${esc(trd)}</div>` : `<button class="btn plain mt" data-action="tr-abs" data-id="${esc(a.id)}" style="padding:0">${icon('translate')}翻譯成中文</button>`) : ''}
    ${ui.abs === 'zh' && a.zh && !a.custom ? '<p class="notice mt">中文摘要由原系統以 AI 整理，引用前請對照原文。</p>' : ''}</section>`;
  h += pdfSection(a);
  if (kp.length) h += `<section class="section">${secHead('重點速讀', '從英文摘要依句型自動擷取（規則式，非 AI 生成），請人工確認')}<dl class="info">${kp.map(([l, s]) => `<div><dt>${l}</dt><dd lang="en">${esc(s)}</dd></div>`).join('')}</dl></section>`;
  h += `<section class="section" id="noteSec">${secHead('我的閱讀', '自動儲存在這台電腦的瀏覽器')}
    <div class="hstack"><div class="status-seg" role="group" aria-label="閱讀狀態">${Object.entries(STATUS).map(([k, s]) => `<button class="${e.status === k ? 'on' : ''}" data-action="status" data-v="${k}" data-id="${esc(a.id)}" data-k="st-${k}" aria-pressed="${e.status === k}">${icon(s.icon)}${s.name}</button>`).join('')}</div>
      <span class="spacer"></span><div class="stars" role="group" aria-label="評分">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= (e.rating || 0) ? 'on' : ''}" data-action="rate" data-v="${n}" data-id="${esc(a.id)}" data-k="rate-${n}" aria-label="${n} 顆星">${starSvg(n <= (e.rating || 0))}</button>`).join('')}</div></div>
    ${hlsOf(a.id).length ? `<div class="hl-list"><div class="hstack"><b>PDF 重點（${hlsOf(a.id).length}）</b><span class="spacer"></span>${hasPdf(a.id) ? `<a class="btn plain" href="#/read/${esc(a.id)}">${icon('read')}回到閱讀器</a>` : ''}<button class="btn plain" data-action="hl-to-note" data-id="${esc(a.id)}">${icon('note')}加進筆記文字</button></div>${hlsOf(a.id).map(h => `<div class="hl-row"><span class="hl-dot hl-${h.color}"></span><div><small>第 ${h.p} 頁${h.color === 'u' ? '・底線' : ''}</small><p lang="en">${esc(h.text)}</p>${h.zh ? `<p class="zh">${esc(h.zh)}</p>` : ''}${h.note ? `<p class="hl-memo">✎ ${esc(h.note)}</p>` : ''}</div><button class="act" data-action="hl-del" data-id="${esc(a.id)}" data-v="${h.k}">刪除</button></div>`).join('')}</div>` : ''}
    <textarea class="note mt" data-input="note" data-id="${esc(a.id)}" data-k="note" placeholder="寫下研究問題、方法、可引用的句子，或這篇對你論文的用處…">${esc(e.note || '')}</textarea>
    <div class="tags-edit">${(e.tags || []).map(t => `<span class="tag">#${esc(t)}<button data-action="untag" data-id="${esc(a.id)}" data-v="${esc(t)}" aria-label="移除標籤 ${esc(t)}">×</button></span>`).join('')}<input class="tag-input" data-input="tag" data-id="${esc(a.id)}" data-k="tag" placeholder="+ 標籤，按 Enter"></div>
    <p class="small muted" id="saveHint" style="margin:8px 0 0">${e.updated ? '上次更新：' + new Date(e.updated).toLocaleString(LOC) : '尚未建立筆記'}</p></section>`;
  h += `<section class="section">${secHead('引用格式', '作者姓名由原始資料自動解析，投稿前請核對')}
    ${a.review ? recordNotice(a) : ''}<div class="cite-box"><div class="cite-tools"><div class="seg">${fmts.map(([k, n]) => `<button class="${ui.cite === k ? 'on' : ''}" data-action="cite" data-v="${k}" data-k="cite-${k}">${n}</button>`).join('')}</div>
    <button class="btn plain" data-action="copy-cite">${icon('copy')}複製</button></div><pre id="citeText">${esc(cite(a, ui.cite))}</pre></div></section>`;
  h += `<section class="section">${secHead('資訊', '')}<dl class="info">
    <div><dt>完整期刊名稱</dt><dd><span class="jn" translate="no">${esc(a.j)}</span></dd></div>
    <div><dt>卷期／頁碼</dt><dd>${esc(a.v || '—')}${a.p ? ' · ' + esc(a.p) : ''}</dd></div>
    <div><dt>DOI</dt><dd>${a.doi ? `<a href="https://doi.org/${esc(a.doi)}" target="_blank" rel="noopener noreferrer">${esc(a.doi)}</a>` : '—'}</dd></div>
    <div><dt>研究方法</dt><dd>${esc(a.m || '未標註')}</dd></div>
    <div><dt>原始主題標籤</dt><dd>${esc(a.topic || '—')}</dd></div>
    <div><dt>收錄日期</dt><dd>${fmtDate(a.added)}</dd></div></dl></section>`;
  if (sim.length) h += `<section class="section">${secHead('相關文獻', '依標題、摘要與主題的文字相似度推薦')}<div class="rows two">${sim.map(x => row(x)).join('')}</div></section>`;
  return [mainTitle(a), h];
}

/* ================= 比較 ================= */
function pageCompare() {
  const list = distinctWorks(S.compare.map(id => BYID.get(id)).filter(Boolean));
  if (!list.length) return ['比較', `<div class="page-head"><div><div class="eyebrow">並排比較</div><h2>比較文獻</h2></div></div><div class="empty">${icon('compare')}<h4>還沒有選文獻</h4><p>在任何文獻旁按「加入比較」，最多 4 篇，就能並排看年份、方法、發現。</p></div>`];
  const cols = `grid-template-columns: 110px repeat(${list.length}, minmax(200px, 1fr))`;
  const rowH = (lab, fn) => `<div class="cell lab">${lab}</div>` + list.map(a => `<div class="cell">${fn(a)}</div>`).join('');
  const kp = list.map(a => Object.fromEntries(keyPoints(a.en)));
  let g = `<div class="cell lab"></div>` + list.map(a => `<div class="cell head">${cover(a, 'sm')}<a href="#/article/${esc(a.id)}">${esc(mainTitle(a))}</a><button class="btn plain" style="padding:0" data-action="compare" data-id="${esc(a.id)}">移除</button></div>`).join('');
  g += rowH('書目核對',a=>recordBadge(a)||'尚未核對');
  g += rowH('期刊', a => esc(a.j)) + rowH('年份', a => a.y || '—') + rowH('作者', a => esc(shortAu(a.au) || '—')) + rowH('分類', a => esc((CATS[a.cat] || CATS.other).name)) + rowH('研究方法', a => esc(a.m || '未標註'));
  g += rowH('全文', a => hasPdf(a.id) ? `<a href="#/read/${esc(a.id)}">已存，閱讀</a>` : a.pdf ? '免費 PDF' : a.oa ? '免費網頁' : a.review ? '待確認' : '需訂閱');
  g += rowH('摘要', a => `<span class="muted">${esc((a.zh || a.en || '—').slice(0, 260))}${(a.zh || a.en || '').length > 260 ? '…' : ''}</span>`);
  const nPdf = list.filter(a => hasPdf(a.id)).length; const done = list.some(a => FULL[a.id]);
  if (done) {
    const cell = (a, k) => { const r = FULL[a.id]; if (!hasPdf(a.id)) return '<span class="muted small">沒有 PDF，見上方摘要擷取</span>'; if (!r) return '<span class="muted small">尚未讀取</span>'; if (r.err) return `<span class="muted small">讀取失敗：${esc(r.err)}</span>`; const v = r[k] || []; if (!v.length) return '<span class="muted small">全文中沒找到明確的句子</span>'; return (ui.fullZh && r.zh && r.zh[k] ? `<div class="cmp-zh">${esc(r.zh[k])}</div>` : '') + v.map(x => `<p class="cmp-s" lang="en">${esc(x)}</p>`).join(''); };
    g += `<div class="cell lab cmp-sec">PDF 全文</div>` + list.map(a => `<div class="cell cmp-sec">${FULL[a.id] && !FULL[a.id].err ? `${FULL[a.id].pages} 頁・參考文獻約 ${FULL[a.id].refs} 筆` : ''}</div>`).join('');
    g += rowH('關鍵字', a => FULL[a.id] && FULL[a.id].kw ? esc(FULL[a.id].kw) : '<span class="muted">—</span>');
    [['aim', '研究目的'], ['method', '研究方法'], ['sample', '樣本與資料'], ['result', '主要發現'], ['limit', '研究限制'], ['future', '未來研究']].forEach(([k, n]) => { g += `<div class="cell lab">${n}<br><span style="font-weight:400">（全文擷取）</span></div>` + list.map(a => `<div class="cell">${cell(a, k)}</div>`).join(''); });
  }
  g += `<div class="cell lab cmp-sec">摘要擷取</div>` + list.map(() => '<div class="cell cmp-sec"></div>').join('');
  ['研究目的', '研究方法', '主要發現'].forEach(k => { g += `<div class="cell lab">${k}<br><span style="font-weight:400">（摘要擷取）</span></div>` + kp.map(o => `<div class="cell" lang="en"><span class="muted">${esc(o[k] || '摘要未擷取到，請查原文')}</span></div>`).join(''); });
  const fullBar = `<div class="cmp-full">${icon('read')}<div style="flex:1"><b>用 PDF 全文比較</b><small>${nPdf ? `有 ${nPdf} 篇存了 PDF。會讀完整篇論文，依章節抓出研究目的、方法、樣本、發現、限制和未來研究，比只看摘要更完整。全部在你的瀏覽器裡完成，不會上傳。` : '比較清單裡的文獻都還沒有 PDF。先到文獻頁「存到書庫」或「匯入 PDF」，就能用全文比較。'}</small></div>
    ${nPdf ? (ui.fullBusy ? '<span class="spinner inline"></span> 讀取中…' : `<button class="btn" data-action="cmp-full">${done ? '重新讀取' : '開始讀取全文'}</button>${done ? (ui.fullTrBusy ? ' <span class="spinner inline"></span>' : ` <button class="btn soft" data-action="cmp-full-zh">${icon('translate')}${ui.fullZh ? '已翻成中文' : '翻成中文'}</button>`) : ''}`) : ''}</div>`;
  return ['比較', `<div class="page-head"><div><div class="eyebrow">並排比較</div><h2>比較 ${list.length} 篇文獻</h2></div><div class="hstack"><button class="btn soft" data-action="matrix-compare">建立專案整理表</button><button class="btn soft" data-action="cmp-export">${icon('download')}匯出 CSV</button><button class="btn plain" data-action="cmp-clear">全部清除</button></div></div>
    ${fullBar}<div class="cmp-wrap"><div class="cmp" style="${cols}">${g}</div></div><p class="notice mt">${icon('info')}「全文擷取」與「摘要擷取」都是依章節標題與句型規則抓出的原文句子，不是 AI 生成，可能漏抓或抓錯；中文為機器翻譯。寫進論文前請回原文人工確認。</p>`];
}

/* ================= 比較：讀 PDF 全文抓重點（規則式） ================= */
const FULL = {}; // id → 分析結果
const SEC_RE = /^(?:[IVX]+\.|\d+(?:\.\d+)*\.?)?\s*(abstract|keywords?|introduction|background|literature review|theoretical (?:background|framework)|related work|hypothes[ie]s(?: development)?|research (?:design|method(?:ology)?|model)|methods?|methodology|materials and methods|data(?: and methods?| collection)?|empirical (?:analysis|results)|analysis|results?(?: and discussion)?|findings|discussion|implications|conclusions?(?: and (?:future|implications).*)?|limitations?(?: and future research)?|future research|references|bibliography)\b[\s:.]*$/i;
const SEC_KEY = h => /abstract/i.test(h) ? 'abs' : /keyword/i.test(h) ? 'kw' : /introduction|background|literature|theoretical|related|hypothes/i.test(h) ? 'intro' : /method|design|materials|data|model/i.test(h) && !/result/i.test(h) ? 'method' : /result|finding|empirical|analysis/i.test(h) ? 'result' : /discussion|implication/i.test(h) ? 'disc' : /limitation|future/i.test(h) ? 'limit' : /conclusion/i.test(h) ? 'concl' : /reference|bibliography/i.test(h) ? 'ref' : 'other';
const sents = t => String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z(])/).map(s => s.trim()).filter(s => s.length > 40 && s.length < 600 && /[a-z]/.test(s));
function pickS(list, cues, n = 2, avoid) {
  const sc = list.map((s, i) => { let v = 0; cues.forEach(([re, w]) => { if (re.test(s)) v += w; }); if (avoid && avoid.test(s)) v -= 3; return [v - i * 0.002, s]; }).filter(x => x[0] > 0.5).sort((a, b) => b[0] - a[0]);
  return sc.slice(0, n).map(x => x[1].length > 380 ? x[1].slice(0, 377) + '…' : x[1]);
}
const CUES = {
  aim: [[/\b(this (study|paper|research|article)|we) (aim|investigat|examin|explor|propos|address|develop|seek)/i, 3], [/\b(purpose|objective|aim|goal) of (this|the present) (study|paper|research)/i, 3], [/research questions?/i, 2], [/\bto (examine|investigate|explore|understand|identify)\b/i, 1]],
  method: [[/\b(survey|questionnaire|interview|experiment|case stud|regression|structural equation|SEM|PLS|partial least|panel data|content analysis|text mining|topic model|machine learning|deep learning|neural|BERT|LLM|simulation|meta-analysis|systematic review|grounded theory|fsQCA|difference-in-differences|bibliometric|knowledge graph)/i, 2], [/\b(we (use|employ|adopt|collect|conduct|apply|build|train)|data (were|was) collected|was conducted)\b/i, 2], [/\b(method|approach|framework|model) (is|was)\b/i, 1]],
  sample: [[/\b[Nn]\s?=\s?[\d,]+/, 3], [/\b[\d,]{2,}\s+(participants|respondents|firms|companies|patents|users|students|employees|consumers|samples|observations|articles|papers|documents|tweets|reviews|cases|hospitals|banks)\b/i, 3], [/\b(sample|dataset|data set|corpus)\b/i, 1], [/\b(from|between) (19|20)\d\d (to|and) (19|20)\d\d\b/i, 1]],
  result: [[/\b(results?|findings?) (show|indicate|reveal|suggest|demonstrate|confirm)/i, 3], [/\bwe (find|found|show|observe)\b/i, 3], [/\b(significant(ly)?|positive(ly)?|negative(ly)?) (effect|impact|influence|relationship|associated)/i, 2], [/\boutperform|improv(es|ed) .* by \d/i, 2], [/\bsupported\b/i, 1]],
  limit: [[/\blimitations?\b/i, 3], [/\b(limited to|is limited|caution|generaliz)/i, 2]],
  future: [[/\bfuture (research|studies|work|study)\b/i, 3], [/\bfurther (research|studies|investigation)\b/i, 2]],
};
async function pdfBlobOf(id) { let b = await DB.get('pdf', String(id)); if (!b && (TEAMS || []).some(t => t.files[id])) b = await teamFetchPdf(String(id)); return b; }
async function analyzeFull(id) {
  const key = 'full2:' + id;
  try { const c = await DB.get('tr', key); if (c) return (FULL[id] = c); } catch {}
  const blob = await pdfBlobOf(id); if (!blob) throw new Error('找不到 PDF');
  const lib = await ensurePdfJs(); const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const pages = await extractParas(pdf); const nPages = pdf.numPages; pdf.destroy();
  const sec = { all: [] }; let cur = 'front'; let kw = '';
  pages.flat().forEach(p => {
    const t = p.trim(); const h = t.length < 90 && t.match(SEC_RE);
    if (h) { cur = SEC_KEY(h[1]); return; }
    const k = t.match(/^key\s?words?\s*[:：—-]\s*(.+)/i); if (k && !kw) { kw = k[1].slice(0, 200); return; }
    if (cur === 'kw' && !kw) { kw = t.slice(0, 200); cur = 'front'; return; }
    (sec[cur] ||= []).push(t); if (cur !== 'ref') sec.all.push(t);
  });
  const S_ = k => sents((sec[k] || []).join(' '));
  const body = sents(sec.all.join(' '));
  const refs = (sec.ref || []).filter(x => /\(?(19|20)\d\d[a-z]?\)?/.test(x)).length;
  const r = {
    pages: nPages, refs, kw, found: Object.keys(sec).filter(k => !['all', 'front', 'other'].includes(k)),
    aim: pickS(S_('abs').concat(S_('intro'), S_('front')), CUES.aim) ,
    method: pickS(S_('method').length ? S_('method') : body, CUES.method),
    sample: pickS(S_('method').concat(S_('result'), S_('abs')), CUES.sample, 2),
    result: pickS(S_('result').concat(S_('concl'), S_('disc'), S_('abs')), CUES.result),
    limit: pickS(S_('limit').concat(S_('concl'), S_('disc')), CUES.limit, 2, /\bthis (study|paper) (aims|proposes)/i),
    future: pickS(S_('limit').concat(S_('concl'), S_('disc')), CUES.future, 2),
  };
  if (!r.aim.length) r.aim = pickS(body.slice(0, 60), CUES.aim);
  FULL[id] = r; DB.put('tr', key, r).catch(() => {});
  return r;
}
async function runFullCompare() {
  const ids = S.compare.filter(id => hasPdf(id)); if (!ids.length) return toast('比較清單裡還沒有存 PDF 的文獻');
  ui.fullBusy = true; render();
  for (const id of ids) { try { await analyzeFull(id); } catch (e) { FULL[id] = { err: e.message }; } }
  ui.fullBusy = false; ui.full = true; render(); toast(`已讀完 ${ids.length} 篇 PDF 全文`);
}
async function trFullCompare() {
  ui.fullTrBusy = true; render();
  const jobs = [];
  S.compare.forEach(id => { const r = FULL[id]; if (!r || r.err) return; r.zh ||= {}; ['aim', 'method', 'sample', 'result', 'limit', 'future'].forEach(k => { if (r[k] && r[k].length && !r.zh[k]) jobs.push(translate(r[k].join(' ')).then(z => { r.zh[k] = z; }).catch(() => {})); }); });
  await Promise.all(jobs); S.compare.forEach(id => FULL[id] && !FULL[id].err && DB.put('tr', 'full2:' + id, FULL[id]).catch(() => {}));
  ui.fullTrBusy = false; ui.fullZh = true; render();
}

/* ================= 書庫 ================= */
function pageLibrary() {
  const ents = Object.entries(S.lib).filter(([id, e]) => e.saved && BYID.get(id));
  const cnt = { all: ents.length, want: 0, reading: 0, done: 0, notes: 0, pdf: 0 };
  ents.forEach(([id, e]) => { if (e.status) cnt[e.status]++; if (e.note) cnt.notes++; if (hasPdf(id)) cnt.pdf++; });
  const tags = {}; ents.forEach(([, e]) => (e.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
  let list = ents.filter(([id, e]) => ui.libFilter === 'all' || (ui.libFilter === 'notes' ? e.note : ui.libFilter === 'pdf' ? hasPdf(id) : e.status === ui.libFilter)).filter(([, e]) => !ui.libTag || (e.tags || []).includes(ui.libTag));
  list.sort((x, y) => ui.libSort === 'rating' ? (y[1].rating || 0) - (x[1].rating || 0) : ui.libSort === 'year' ? (BYID.get(y[0]).y || 0) - (BYID.get(x[0]).y || 0) : (y[1].updated || 0) - (x[1].updated || 0));
  const arts = list.map(([id]) => BYID.get(id));
  const pct = cnt.all ? Math.round(cnt.done / cnt.all * 100) : 0;
  const stat = (k, n, label, ic) => `<button class="lib-stat ${ui.libFilter === k ? 'on' : ''}" data-action="libFilter" data-v="${k}" data-k="lf-${k}" aria-pressed="${ui.libFilter === k}"><b>${n}</b><small>${icon(ic)}${label}</small></button>`;
  const fname = { all: '全部收藏', notes: '有筆記', pdf: '可閱讀的 PDF', ...Object.fromEntries(Object.entries(STATUS).map(([k, s]) => [k, s.name])) };
  let h = `<div class="page-head"><div><div class="eyebrow">個人</div><h2>我的書庫</h2></div>
    <div class="hstack"><button class="btn" data-action="import-pdf">${icon('upload')}匯入 PDF</button><a class="btn soft" href="#/projects">${icon('folder')}專案</a><button class="btn soft" data-action="open-export">${icon('download')}匯出</button><button class="btn soft" data-action="open-backup">備份／還原</button></div></div>
  <div class="filters lib-filt">${[['all',cnt.all,'全部'],['pdf',cnt.pdf,'PDF 可閱讀'],['want',cnt.want,'想讀'],['reading',cnt.reading,'閱讀中'],['done',cnt.done,'已讀']].map(([k,n,l]) => `<button class="pill ${ui.libFilter === k ? 'on' : ''}" data-action="libFilter" data-v="${k}" data-k="lf-${k}" aria-pressed="${ui.libFilter === k}">${l} ${n}</button>`).join('')}</div>`;
  if (Object.keys(tags).length) h += `<div class="filters"><span class="small muted">標籤</span><button class="pill ${!ui.libTag ? 'on' : ''}" data-action="libTag" data-v="">全部</button>${Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<button class="pill ${ui.libTag === t ? 'on' : ''}" data-action="libTag" data-v="${esc(t)}">#${esc(t)} <span class="muted">${n}</span></button>`).join('')}</div>`;
  h += `<section class="section"><div class="sec-head"><div><h3>${fname[ui.libFilter]}</h3><p>${arts.length} 篇</p></div>
    <label class="pill">排序：<select data-input="libSort" data-k="libSort"><option value="updated" ${ui.libSort === 'updated' ? 'selected' : ''}>最近更新</option><option value="rating" ${ui.libSort === 'rating' ? 'selected' : ''}>評分</option><option value="year" ${ui.libSort === 'year' ? 'selected' : ''}>年份</option></select></label></div>
    ${arts.length ? `<div class="list">${arts.map(a => item(a)).join('')}</div>` : `<div class="empty">${icon(ui.libFilter === 'pdf' ? 'read' : 'book')}<h4>${ui.libFilter === 'pdf' ? '還沒有存 PDF' : cnt.all ? '這個篩選沒有文獻' : '書庫還是空的'}</h4><p>${ui.libFilter === 'pdf' ? '到有「免費 PDF」標記的文獻按「存到書庫並閱讀」，或把自己下載的 PDF 匯入。' : '在任何文獻旁按「收藏」就會加入書庫。'}</p><p class="mt"><a class="btn" href="${ui.libFilter === 'pdf' ? '#/search?pdf=1' : '#/charts'}">${ui.libFilter === 'pdf' ? '看免費全文' : '去逛排行榜'}</a></p></div>`}</section>`;
  const mine = S.custom.filter(a => a.custom);
  if (mine.length) h += `<section class="section">${secHead('自行加入的文獻', `共 ${mine.length} 篇`)}<div class="list">${mine.map(a => item(a)).join('')}</div></section>`;
  h += `<p class="notice mt">${icon('info')}<span>書庫、筆記與 PDF 只存在這個瀏覽器。換電腦或清除瀏覽資料前，請先「備份」（PDF 需另外下載保存）。</span></p>`;
  return ['我的書庫', h];
}

/* ================= 外部探索 ================= */
// 開始年份記住使用者上次的設定；沒設定過是 2020，'all' 是不限
const yrDef = () => { const y = localStorage.getItem('ls-year'); return y === 'all' || /^\d{4}$/.test(y || '') ? y : '2020'; };
const ext = { q: '', au: '', auHint: '', results: null, loading: false, err: '', sort: 'relevance', from: yrDef(), to: '', jn: '', jid: '', jname: '', method: '', type: '', cite: '', oa: false, doi: '', preview: null };
// 學術資料庫的進階條件
const EXT_METHODS = { survey: ['問卷調查', 'survey|questionnaire'], qual: ['質性研究（訪談等）', 'qualitative|interview|interviews|ethnography|grounded theory'], exp: ['實驗研究', 'experiment|experiments|experimental|randomized'], case: ['個案研究', 'case study|case studies'], review: ['文獻回顧／統合分析', 'systematic review|literature review|meta-analysis'], quant: ['次級資料／計量分析', 'panel data|regression|econometric|archival data'], design: ['設計科學', 'design science'], mixed: ['混合方法', 'mixed method|mixed-method|mixed methods'], ml: ['機器學習／文字探勘', 'machine learning|deep learning|text mining|topic model'] };
const EXT_TYPES = { journal: ['期刊論文', 'type:article,primary_location.source.type:journal'], conf: ['研討會論文', 'primary_location.source.type:conference'], review: ['回顧型文章', 'type:review'], chapter: ['書籍章節', 'type:book-chapter'], thesis: ['學位論文', 'type:dissertation'], preprint: ['預印本', 'type:preprint'] };
function extFilters(noSearch) {
  const f = []; const y0 = parseInt(ext.from, 10), y1 = parseInt(ext.to, 10);
  if (y0 && y1) f.push(`publication_year:${Math.min(y0, y1)}-${Math.max(y0, y1)}`); else if (y0) f.push(`publication_year:>${y0 - 1}`); else if (y1) f.push(`publication_year:<${y1 + 1}`);
  if (ext.jid) f.push('primary_location.source.id:' + ext.jid);
  if (!noSearch && ext.au) f.push(...auParts(ext.au).map(p => 'raw_author_name.search:' + (/[一-鿿]/.test(p.q) ? `"${p.q}"` : p.q)), 'authors_count:<50');
  if (!noSearch && ext.method && EXT_METHODS[ext.method]) f.push('title_and_abstract.search:' + EXT_METHODS[ext.method][1]);
  if (ext.type && EXT_TYPES[ext.type]) f.push(EXT_TYPES[ext.type][1]);
  if (+ext.cite) f.push('cited_by_count:>' + (+ext.cite - 1));
  if (ext.oa) f.push('is_oa:true');
  return f.join(',');
}
/* 作者：接受「Shelby Hunt」「Hunt, S. D.」「Morgan & Hunt」；比對時每位都要在同一個作者名字裡符合 */
const auWords = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function auParts(text) {
  return String(text || '').split(/\s*(?:[&＆;；、|]|\band\b)\s*/i).map(s => {
    const w = auWords(s), cjk = /[一-鿿]/.test(s), full = cjk ? [w.join('')] : w.filter(x => x.length > 1), ini = cjk ? [] : w.filter(x => x.length === 1);
    return { full, ini, q: full.join(' ') };
  }).filter(p => p.q).slice(0, 4);
}
const auHit = (name, p) => { const w = auWords(name); if (/[一-鿿]/.test(p.q)) return w.join('').includes(p.q); return p.full.every(x => w.includes(x)) && p.ini.every(i => w.some(x => x[0] === i && !p.full.includes(x))); };
const auNames = a => String(a.au || '').split(/\s*,\s*/).filter(Boolean);
const auOk = a => auParts(ext.au).every(p => auNames(a).some(n => auHit(n, p)));
/* 完整標題或 DOI：直接找出那一篇，不受年份等篩選影響（OpenAlex 的自動完成與單篇查詢不計額度） */
async function extExact(raw, en) {
  const get = async u => { const r = await fetch('https://api.openalex.org/' + u, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  const ref = /\(\d{4}[a-z]?\)\.?\s+([^.?!]{12,}[?!]?)/.exec(raw); const t = (ref ? ref[1] : raw).trim(), key = textKey(t);
  if (/[一-鿿]/.test(t) ? key.length < 7 : t.split(/\s+/).length < 3 || key.length < 14) return null;
  const list = ((await get('autocomplete/works?q=' + encodeURIComponent(t))).results || []).map(x => ({ x, k: textKey(x.display_name) }));
  // 完全相同優先；沒打副標題時，接受開頭相同而且夠長的標題
  const hit = list.find(o => o.k === key) || (t.length >= 24 && list.find(o => o.x.display_name.toLowerCase().startsWith(t.toLowerCase()) && /^\s*[:：?？–—-]/.test(o.x.display_name.slice(t.length))));
  if (!hit || (!ref && t.split(/\s+/).length < 5 && !/[一-鿿]/.test(t) && (hit.x.cited_by_count || 0) < 300)) return null;   // 短標題多半是在找主題，冷門的同名論文不要排第一
  return { ...fromOpenAlex(await get('works/' + hit.x.id.split('/').pop())), exact: true };
}
async function extAuthorHint(q) {
  const w = auWords(q), cjk = /^[一-鿿]{2,4}$/.test(q); if (!cjk && (w.length < 2 || w.length > 4 || /\d/.test(q) || q.length > 40)) return '';
  const p = auParts(q); if (p.length !== 1) return '';
  const r = await fetch('https://api.openalex.org/autocomplete/authors?q=' + encodeURIComponent(q), { signal: AbortSignal.timeout(8000) }); if (!r.ok) return '';
  const long = s => auWords(s).filter(x => x.length > 1).sort().join(' '), me = long(q);
  const m = ((await r.json()).results || []).find(x => x.works_count >= 5 && (cjk ? auWords(x.display_name).join('') === q : long(x.display_name) === me));
  return m ? m.display_name : '';
}
async function extFindJournal(name) {
  const r = await fetch('https://api.openalex.org/sources?' + new URLSearchParams({ search: name, 'per-page': '6', select: 'id,display_name,works_count,type' }));
  let d; if (r.ok) d = await r.json(); else {
    const o = await fetch('https://api.openalex.org/autocomplete/sources?' + new URLSearchParams({ q: name })); if (!o.ok) throw new Error('OpenAlex 回應 ' + o.status);
    d = { results: ((await o.json()).results || []).filter(x => x.id && x.display_name).slice(0, 6) };
  }
  return (d.results || []).map(x => ({ id: x.id.split('/').pop(), name: x.display_name, n: x.works_count, type: x.type }));
}
function extJournalSheet() {
  const own = [...new Set((isOpen() ? ALL.map(a => a.j) : JNAMES).filter(j => j && j !== '未知來源'))].sort();
  openSheet(`<h3>限定期刊</h3><p class="lead">輸入期刊名稱（英文）搜尋，或從下面挑一個。</p>
  <form class="hstack" data-form="ext-jn"><input class="field" name="jn" value="${esc(ext.jn)}" placeholder="例如 MIS Quarterly、Research Policy" style="flex:1" autocomplete="off"><button class="btn" type="submit">${icon('search')}找期刊</button></form>
  <div id="jnRes" class="mt"></div>
  <h4 class="mt">${isOpen() ? '網站收錄的期刊' : '期刊'}</h4><div class="suggest">${own.map(j => `<button class="pill" data-action="ext-jpick" data-v="${esc(j)}">${esc(j)}</button>`).join('')}</div>`);
}
async function extJournalSearch(name, auto) {
  const box = $('#jnRes'); if (box) box.innerHTML = '<div class="spinner"></div>';
  try { const list = await extFindJournal(name);
    if (auto && list[0]) { ext.jid = list[0].id; ext.jname = list[0].name; ext.jn = name; closeSheet(); render(); if (ext.q || ext.au) runOpenAlex(); return; }
    if ($('#jnRes')) { $('#jnRes').innerHTML = list.length ? `<div class="opt-list">${list.map(x => `<button class="opt" data-action="ext-jset" data-v="${esc(x.id)}" data-k2="${esc(x.name)}">${icon('book')}<div><b>${esc(x.name)}</b><small>${x.type === 'conference' ? '研討會' : x.type === 'journal' ? '期刊' : esc(x.type || '')}・${(x.n || 0).toLocaleString()} 篇</small></div></button>`).join('')}</div>` : '<p class="muted">找不到這個期刊，換個寫法試試（用英文全名）。</p>'; hydrateIcons(); }
  } catch (e) { if ($('#jnRes')) $('#jnRes').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
function batchSheet() {
  openSheet(`<h3>批次匯入 DOI</h3><p class="lead">每行貼一個 DOI，或從 RIS、BibTeX 讀取 DOI。只查詢識別碼，不會上傳整份檔案。每批最多 30 個，沒有 DOI 的記錄請手動新增。</p>
    <form data-form="batch" class="form"><input type="file" accept=".ris,.bib,.txt" data-input="batch-file" aria-label="選擇書目檔案">
    <textarea class="note mt" aria-label="DOI 清單" name="ids" required placeholder="10.1287/isre.2024.0937"></textarea>
    <div class="sheet-actions"><button type="submit" class="btn">檢查清單</button></div></form>
    <div id="batch-result" aria-live="polite"></div>`);
}
function batchIds(raw) {
  return [...new Set((raw.match(/10\.\d{4,9}\/[^\s"'{}<>,]+/gi)||[]).map(s=>s.replace(/[.;]+$/,'').toLowerCase()))];
}
async function checkBatch(raw) {
  const ids = batchIds(raw), out = $('#batch-result');
  if (!ids.length || ids.length>30) {out.textContent=ids.length ? '請分批處理，每批最多 30 個 DOI。':'沒有找到 DOI，請檢查格式。'; return;}
  const job = ui.batch = {key:KEY, records:[]};
  const rows = job.records;
  for (const doi of ids) {
    if (!out.isConnected || job!==ui.batch || KEY!==job.key || $('#sheetWrap').hidden) return;
    out.textContent = '正在核對 '+(rows.length+1)+' / '+ids.length;
    let a=ALL.find(x=>doiKey(x)===doi);
    if (!a) {
      try {
        const r = await fetch('https://api.crossref.org/works/'+encodeURIComponent(doi),{signal:AbortSignal.timeout(8500)});
        if (!r.ok) throw new Error('unavailable');
        const m = (await r.json()).message;
        if (doiOf(m.DOI).toLowerCase()===doi && m.title?.[0]) {
          a = makeCustom({t:m.title[0].replace(/<[^>]*>/g,''),doi:m.DOI,j:m['container-title']?.[0],y:m.issued?.['date-parts']?.[0]?.[0],
            au:(m.author||[]).map(x=>[x.given,x.family].filter(Boolean).join(' ')||x.name).join(', '),v:m.volume?m.volume+(m.issue?'('+m.issue+')':''):null,p:m.page,topic:'Crossref'});
        }
      }catch{}
    }
    rows.push({doi,a});
  }
  if(job!==ui.batch || KEY!==job.key || !out.isConnected) return;
  const ready=rows.filter(r=>r.a && !r.a.review && !isSaved(r.a.id));
  out.innerHTML=`<p>辨識到 ${rows.length} 個不同 DOI，可收藏 ${ready.length} 篇。</p>
    <div class="opt-list">${rows.map(({a,doi},i)=>`<label class="opt">${a && !isSaved(a.id) && !a.review?`<input type="checkbox" checked value="${i}">`:''}
      <div><b>${esc(a?mainTitle(a):doi)}</b><small>${a?a.review?'書目待確認，未加入':isSaved(a.id)?'已在書庫':BYID.has(String(a.id))?'站內收錄':'新增 · Crossref':'無法查詢，請確認識別碼或稍後重試'}</small></div></label>`).join('')}</div>
    ${ready.length?'<div class="sheet-actions"><button class="btn" data-action="batch-add">收藏勾選項目</button></div>':''}`;
}
function addBatch() {
  if (!ui.batch || ui.batch.key!==KEY) return;
  const selected=[...document.querySelectorAll('#batch-result input:checked')];
  if (!selected.length) return toast('請勾選要收藏的文獻');
  let n=0;
  for (const el of selected) {
    const {a,doi}=ui.batch.records[+el.value];
    const work=ALL.find(x=>doiKey(x)===doi) || a;
    if (!work || work.review || isSaved(work.id)) continue;
    if (work.weekly && !S.custom.some(c=>String(c.id)===String(work.id))) S.custom.push({...work,kept:true});
    else if (!BYID.has(String(work.id))) S.custom.push(work);
    const e=touch(work.id); e.saved=true; e.status ||= 'want'; n++;
  }
  ui.batch=null; saveState(); rebuildIndex(); closeSheet(); ui.libFilter='all'; ui.libTag=null; go('#/library'); toast('已收藏 '+n+' 篇');
}

function pageExplore() {
  if (ui.ext === 'openalex') ui.ext = 'doi';
  const seg = [['doi', 'DOI／連結匯入'], ['manual', '手動新增']];
  let h = `<div class="page-head"><div><div class="eyebrow">把書庫沒有的文獻加進來</div><h2>新增文獻</h2></div><div class="hstack"><button class="btn" data-action="batch-open">${icon('layers')}批次匯入 DOI</button><button class="btn soft" data-action="import-pdf">${icon('upload')}匯入 PDF</button></div></div>
  <p class="lead-sm">已經知道是哪一篇：貼 DOI 或連結自動補齊書目，或手動輸入。想用關鍵字找論文，請到<a href="#/search" data-action="scope" data-v="world">搜尋文獻 → 學術資料庫</a>。</p>
  <div class="seg ext-tabs">${seg.map(([k, n]) => `<button class="${ui.ext === k ? 'on' : ''}" data-action="ext" data-v="${k}" data-k="ext-${k}">${n}</button>`).join('')}</div>`;
  if (ui.ext === 'openalex') {
    h += `<form class="search-bar" data-form="oa">${icon('globe')}<input data-input="ext.q" data-k="extq" value="${esc(ext.q)}" placeholder="輸入中文或英文關鍵字，按 Enter 搜尋" enterkeyhint="search"><button class="btn" type="submit">搜尋</button></form>
    <div class="filters"><label class="pill">年份：<select data-input="ext.from" data-k="extfrom">${['2024', '2022', '2020', '2015', 'all'].map(y => `<option value="${y}" ${ext.from === y ? 'selected' : ''}>${y === 'all' ? '不限' : y + ' 以後'}</option>`).join('')}</select></label>
    <label class="pill">排序：<select data-input="ext.sort" data-k="extsort"><option value="relevance" ${ext.sort === 'relevance' ? 'selected' : ''}>相關度</option><option value="cited" ${ext.sort === 'cited' ? 'selected' : ''}>引用次數</option><option value="new" ${ext.sort === 'new' ? 'selected' : ''}>最新</option></select></label></div><div id="extResults">${extResultsHtml()}</div>`;
  } else if (ui.ext === 'doi') {
    h += `<form class="search-bar" data-form="doi">${icon('link')}<input data-input="ext.doi" data-k="extdoi" value="${esc(ext.doi)}" placeholder="貼上 DOI、doi.org 連結、出版社網址或 arXiv 連結"><button class="btn" type="submit">辨識</button></form>
    <p class="small muted">例如：10.25300/MISQ/2024/18512、https://arxiv.org/abs/2302.00560</p><div id="extResults">${doiHtml()}</div>`;
  } else {
    h += `<form class="card form-grid" data-form="manual">
      <label>標題（必填）<input class="field" name="t" required></label><label>中文標題<input class="field" name="tz"></label>
      <label>作者（以逗號分隔）<input class="field" name="au" placeholder="Jane Doe, John Smith"></label>
      <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr"><label>年份<input class="field" name="y" type="number" min="1900" max="2100"></label><label>卷(期)<input class="field" name="v" placeholder="48(4)"></label><label>頁碼<input class="field" name="p"></label></div>
      <label>期刊<input class="field" name="j"></label>
      <div class="form-grid" style="grid-template-columns:1fr 1fr"><label>DOI<input class="field" name="doi"></label><label>連結<input class="field" name="url" type="url"></label></div>
      <label>分類<select class="field" name="cat">${Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.name}</option>`).join('')}</select></label>
      <label>摘要<textarea class="note" name="abs"></textarea></label>
      <div class="sheet-actions"><button class="btn" type="submit">${icon('plus')}加入書庫</button></div></form>`;
  }
  h += `<p class="notice mt">${icon('info')}<span>會把你輸入的關鍵字或 DOI 送到 OpenAlex／CrossRef 查詢；輸入中文時，會先送到 Google 翻譯（忙碌時改用 MyMemory）翻成英文。加入的文獻存在本機書庫。</span></p>`;
  return ['新增文獻', h];
}
function doiHtml() { return ext.loading ? '<div class="spinner"></div>' : ext.err ? `<div class="empty">${icon('info')}<h4>無法辨識</h4><p>${esc(ext.err)}</p></div>` : ext.preview ? previewHtml(ext.preview) : ''; }
function extResultsHtml0() {
  if (ext.loading) return '<div class="spinner"></div>';
  if (ext.err) return `<div class="empty">${icon('info')}<h4>搜尋失敗</h4><p>${esc(ext.err)}</p></div>`;
  if (!ext.results) return `<div class="empty">${icon('globe')}<h4>搜尋學術資料庫</h4><p>輸入中文或英文關鍵字後按搜尋，結果可一鍵加入書庫。</p><div class="suggest" style="justify-content:center">${['ESG disclosure', 'generative AI adoption', 'AI agent', 'supply chain resilience', 'fintech'].map(t => `<button class="pill" data-action="ext-term" data-v="${t}">${t}</button>`).join('')}</div></div>`;
  if (!ext.results.length) return '<div class="empty"><h4>沒有結果</h4><p>換個關鍵字試試。</p></div>';
  return `${ext.alt || ext.au || !ext.st ? '' : `<p class="result-info">OpenAlex 找到 ${(ext.total || ext.results.length).toLocaleString()} 篇${ext.st && ext.st.bi ? '' : `，顯示前 ${ext.results.length} 篇`}</p>`}<div class="list">${ext.results.map((a, i) => extItem(a, i)).join('')}</div>${extPager()}`;
}
function findExisting(a) {
  const d = doiKey(a), title=textKey(a.t);
  return (d && ALL.find(x => doiKey(x) === d)) || ALL.find(x => title && textKey(x.t) === title && !(d && doiKey(x)));
}
// 作者很多時只列前三位；找特定作者時補上那一位
function extAu(a) { const s = shortAu(a.au); if (!ext.au || s === a.au) return s; const add = auParts(ext.au).map(p => auNames(a).find(n => auHit(n, p))).filter(n => n && !s.includes(n)); return add.length ? s + '（' + add.join('、') + '）' : s; }
function extItem(a, i) {
  const ex = findExisting(a);
  return `<div class="item">${cover(a, 'md', false)}<div class="item-main"><span class="item-title">${esc(a.t)}</span>
    ${a.tz ? `<div class="item-en" data-noi18n>${esc(a.tz)}</div>` : ''}<div class="item-meta"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'} · ${esc(extAu(a))}</div>
    ${a.zh ? `<details class="zh-abs"><summary>中文摘要</summary><p data-noi18n>${esc(a.zh)}</p></details>` : ''}<div class="item-acts">${a.exact ? `<span class="badge ok">${a.exact === 'doi' ? 'DOI 相符' : '標題相符'}</span>` : '<span class="badge ok">OpenAlex</span>'}${a.pdf ? '<span class="badge">免費 PDF</span>' : a.oa ? '<span class="badge">免費全文</span>' : ''}${a.cite ? `<span class="txt">${a.cite.toLocaleString()} 次引用</span>` : ''}${a.doi ? `<a class="act" href="https://doi.org/${esc(a.doi)}" target="_blank" rel="noopener noreferrer">${icon('external')}DOI</a>` : ''}${libBtn(a, 'act')}</div></div>
    <div class="item-side" style="display:flex">${ex ? `<a class="get on" href="#/article/${esc(ex.id)}">開啟</a>` : `<button class="get" data-action="ext-add" data-v="${i}">收藏</button>`}</div></div>`;
}
function previewHtml(a) {
  const ex = findExisting(a);
  return `<div class="card mt"><div class="app-hero" style="padding:0">${cover(a, 'md', false)}<div class="app-hero-main"><h2 style="font-size:19px">${esc(a.t)}</h2><p class="by">${esc(a.au || '作者未知')}</p><p class="small muted" style="margin:4px 0 0"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'}${a.v ? ' · ' + esc(a.v) : ''}${a.doi ? ' · DOI ' + esc(a.doi) : ''}</p></div></div>
    ${a.en ? `<p class="prose clamp mt" lang="en">${esc(a.en)}</p>` : '<p class="muted small mt">來源沒有提供摘要。</p>'}
    <div class="sheet-actions">${ex ? `<a class="btn" href="#/article/${esc(ex.id)}">已在資料庫，開啟</a>` : `<button class="btn" data-action="preview-add">${icon('plus')}加入書庫</button>`}${libBtn(a, 'soft')}</div></div>`;
}
function guessCat(t) {
  const s = t.toLowerCase();
  for (const k in CATS) if (CATS[k].re && new RegExp(CATS[k].re).test(s)) return k;
  if (/token|nft|blockchain|crypto/.test(s)) return 'token';
  if (/agent/.test(s)) return 'agent';
  if (/decision|algorithm aversion|advice/.test(s)) return 'decision';
  if (/ethic|governance|responsible|fairness/.test(s)) return 'ethics';
  if (/generative|llm|chatgpt|gpt|large language/.test(s)) return 'genai';
  return 'other';
}
function abbrJ(j) { return ((j || '').match(/\b[A-Z]/g) || ['N', 'E', 'W']).join('').slice(0, 4) || 'NEW'; }
function makeCustom(o) {
  const id = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  if (o.doi && !/^10\.\d{4,9}\//.test(o.doi)) { if (!o.url && /^https?:/.test(o.doi)) o.url = o.doi; o.doi = null; }
  return { id, t: o.t, tz: o.tz || null, au: o.au || '', y: o.y ? Number(o.y) : null, v: o.v || null, p: o.p || null, doi: o.doi || null, url: o.url || (o.doi ? 'https://doi.org/' + o.doi : null), topic: o.topic || '自行加入', cat: o.cat || guessCat(o.t + ' ' + (o.en || '')), zh: o.zh || null, en: o.en || null, oa: !!o.oa, pdf: o.pdf || null, oaUrl: o.oaUrl || null, j: o.j || '未知來源', ja: o.ja || abbrJ(o.j), top: false, m: null, isNew: true, ver: !!o.ver, cite: o.cite || 0, score: 0, added: new Date().toISOString().replace('T', ' ').slice(0, 19), custom: true };
}
function addCustom(o) {
  const ex = findExisting(o); if (ex) { toast('資料庫裡已經有這篇'); go('#/article/' + ex.id); return null; }
  const a = makeCustom(o); S.custom.unshift(a); const e = touch(a.id); e.saved = true; e.status = 'want';
  saveState(); rebuildIndex(); toast('已加入書庫'); return a;
}
const invAbs = inv => { if (!inv) return null; const w = []; for (const k in inv) inv[k].forEach(i => w[i] = k); return w.join(' '); };
function fromOpenAlex(w) {
  const src = (w.primary_location && w.primary_location.source) || {}; const b = w.biblio || {};
  const locs = [w.best_oa_location, ...(w.locations || [])].filter(Boolean);
  const j = src.display_name || (w.type === 'preprint' ? 'Preprint' : '未知來源');
  return { t: (w.display_name || w.title || '(無標題)').replace(/<[^>]+>/g, ''), au: (w.authorships || []).map(x => x.author && x.author.display_name).filter(Boolean).join(', '),
    y: w.publication_year, doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : null, j, ja: abbrJ(j),
    v: b.volume ? b.volume + (b.issue ? `(${b.issue})` : '') : null, p: b.first_page ? b.first_page + (b.last_page ? '–' + b.last_page : '') : null,
    oa: !!(w.open_access && w.open_access.is_oa), pdf: (locs.find(l => l.is_oa && l.pdf_url) || {}).pdf_url || null, oaUrl: (w.open_access && w.open_access.oa_url) || null,
    cite: w.cited_by_count || 0, en: invAbs(w.abstract_inverted_index), url: (w.primary_location && w.primary_location.landing_page_url) || w.doi, cat: 'other', topic: 'OpenAlex', ver: true };
}
function fromCrossRef(m) {
  const dp = (m.issued && m.issued['date-parts'] && m.issued['date-parts'][0]) || [];
  return { t: (m.title && m.title[0]) || '(無標題)', au: (m.author || []).map(x => [x.given, x.family].filter(Boolean).join(' ') || x.name).join(', '), y: dp[0], doi: m.DOI, j: (m['container-title'] && m['container-title'][0]) || m.publisher || '未知來源', v: m.volume ? m.volume + (m.issue ? `(${m.issue})` : '') : null, p: m.page ? m.page.replace('-', '–') : null, en: m.abstract ? m.abstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/^\s*Abstract\s*/i, '').trim() : null, url: m.URL, cite: m['is-referenced-by-count'] || 0, topic: 'DOI 匯入', ver: true };
}
/* OpenAlex 太忙（例如 503）時的備援：先用 CrossRef 找論文，再用 DOI 向 OpenAlex 補摘要、免費全文並套用篩選 */
const CR_TYPES = { journal: 'journal-article', conf: 'proceedings-article', review: 'journal-article', chapter: 'book-chapter', thesis: 'dissertation', preprint: 'posted-content' };
async function crossSearch(q, { cr = [], oa = '', strict = false, journal = '', author = '', rows = 40, offset = 0, info = {} } = {}) {
  const p = new URLSearchParams({ rows: String(rows), select: 'DOI,title,author,issued,container-title,publisher,volume,issue,page,abstract,is-referenced-by-count,URL' });
  if (q) p.set('query.bibliographic', q); if (author) p.set('query.author', author);
  if (offset) p.set('offset', String(offset)); if (cr.length) p.set('filter', cr.join(',')); if (journal) p.set('query.container-title', journal);
  const get = () => fetch('https://api.crossref.org/works?' + p, { signal: AbortSignal.timeout(25000) });
  let r = await get(); if (r.status === 429 || r.status >= 500) { await new Promise(f => setTimeout(f, 1500)); r = await get(); }
  if (!r.ok) throw new Error('CrossRef ' + r.status);
  const raw = (await r.json()).message.items || []; info.end = raw.length < rows;
  const ms = raw.filter(m => m.DOI && m.title && m.title[0]);
  const ds = ms.map(m => m.DOI.toLowerCase()).filter(d => !/[,|\s]/.test(d)); if (!ds.length) return [];
  try {
    const o = await fetch('https://api.openalex.org/works?' + new URLSearchParams({ filter: 'doi:' + ds.join('|') + (oa ? ',' + oa : ''), 'per-page': '100' }), { signal: AbortSignal.timeout(15000) });
    if (!o.ok) throw new Error('OpenAlex ' + o.status);
    const by = {}; ((await o.json()).results || []).map(fromOpenAlex).forEach(a => { if (a.doi) by[a.doi.toLowerCase()] = a; });
    return ds.map(d => by[d]).filter(Boolean);
  } catch (e) { if (strict) throw e; return ms.map(m => ({ ...fromCrossRef(m), cite: m['is-referenced-by-count'] || 0 })); }
}
async function extCrossSearch(q, offset, info) {
  const y0 = parseInt(ext.from, 10), y1 = parseInt(ext.to, 10), lo = y0 && y1 ? Math.min(y0, y1) : y0, hi = y0 && y1 ? Math.max(y0, y1) : y1;
  const cr = []; if (lo) cr.push('from-pub-date:' + lo); if (hi) cr.push('until-pub-date:' + hi); if (CR_TYPES[ext.type]) cr.push('type:' + CR_TYPES[ext.type]);
  const rows = ext.jid || ext.oa || +ext.cite || ext.method || ext.type === 'review' || ext.au || ext.sort !== 'relevance' ? 100 : 40; info.next = offset + rows;
  let list = await crossSearch(q, { offset, info, rows, cr, oa: extFilters(true), journal: ext.jid ? ext.jname : '', author: auParts(ext.au).map(p => p.q).join(' '), strict: !!(ext.jid || ext.oa || +ext.cite || ext.type === 'review') });
  if (ext.method && EXT_METHODS[ext.method]) { const re = new RegExp('\\b(' + EXT_METHODS[ext.method][1] + ')', 'i'); list = list.filter(a => re.test(a.t + ' ' + (a.en || ''))); }
  if (ext.au) list = list.filter(auOk);
  if (ext.sort === 'cited' || !q) list.sort((a, b) => (b.cite || 0) - (a.cite || 0)); if (ext.sort === 'new') list.sort((a, b) => (b.y || 0) - (a.y || 0));
  return list;
}
async function runOpenAlex() {
  let q = ext.q.trim(); if (!q && !ext.au) { ext.run = (ext.run || 0) + 1; ext.loading = false; ext.results = null; ext.err = ''; updateExt(); return; }
  const sig = JSON.stringify([q, ext.au, ext.from, ext.to, ext.jid, ext.method, ext.type, ext.cite, ext.oa, ext.sort]); if (ext.loading && ext.sig === sig) return; ext.sig = sig;
  const run = ext.run = (ext.run || 0) + 1, raw = q;
  ext.loading = true; ext.err = ''; ext.qEn = null; ext.alt = false; ext.auHint = ''; updateExt();
  ext.trFail = false;
  if (extractId(q)) { // 貼 DOI：直接找那一篇
    let a = null; try { const id = extractId(q); a = await lookupDoi(id.doi || id); } catch {}
    if (run !== ext.run) return;
    if (a && a.t) { a.exact = 'doi'; a.cat = guessCat(a.t + ' ' + (a.en || '')); ext.st = null; ext.results = [a]; ext.total = 1; ext.loading = false; updateExt(); return; }
  }
  const hint = ext.au ? null : extAuthorHint(raw).catch(() => '');
  if (/[一-鿿]/.test(q)) { try { const en = await trToEn(q); if (en && !/[一-鿿]/.test(en)) { ext.qZh = q; ext.qEn = en; q = en; } else ext.trFail = true; } catch { ext.trFail = true; } }
  if (run !== ext.run) return;
  const st = { q, page: 0, off: 0, pool: [], seen: new Set(), batches: [], bi: 0, end: false, total: 0, alt: false };
  const [r, ex, who] = await Promise.all([extNextBatch(st), raw ? extExact(raw).catch(() => null) : null, hint]); if (run !== ext.run) return;
  if (ex && (!ext.au || auOk(ex))) { ex.cat = guessCat(ex.t + ' ' + (ex.en || '')); const k = textKey(ex.t); r.list = [ex, ...(r.list || []).filter(a => textKey(a.t) !== k)]; r.err = ''; st.seen.add('t:' + ex.t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')); await enrich([ex]); if (run !== ext.run) return; }
  if (r.list) { st.batches = [r.list]; ext.st = st; ext.results = r.list; ext.total = st.total; ext.alt = st.alt; } ext.err = r.err; ext.auHint = who || '';
  ext.loading = false; updateExt();
}
/* 取下一批 25 篇：跳過這次搜尋已經顯示過的論文（同 DOI 或同標題） */
async function extNextBatch(st) {
  let list = [], err = '';
  const isNew = a => { const ks = [a.doi && 'd:' + a.doi.toLowerCase(), 't:' + a.t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')].filter(k => k && k !== 't:'); if (ks.some(k => st.seen.has(k))) return false; ks.forEach(k => st.seen.add(k)); return true; };
  if (st.pool.length) list = st.pool.splice(0, 25);
  else for (let t = 0; t < 3 && !list.length && !st.end; t++) {
    try {
      const n = ext.au ? 50 : 25, params = new URLSearchParams({ 'per-page': String(n), page: String(st.page + 1) }); if (st.q) params.set('search', st.q);
      const flt = extFilters(); if (flt) params.set('filter', flt);
      if (ext.sort === 'cited' || (!st.q && ext.sort !== 'new')) params.set('sort', 'cited_by_count:desc'); if (ext.sort === 'new') params.set('sort', 'publication_date:desc');
      const r = await fetch('https://api.openalex.org/works?' + params); if (!r.ok) throw new Error('OpenAlex 回應 ' + r.status);
      const d = await r.json(); st.page++; st.alt = false; st.total = (d.meta && d.meta.count) || 0; st.end = st.page * n >= Math.min(st.total, 10000);
      list = d.results.map(fromOpenAlex).filter(a => !ext.au || auOk(a)).filter(isNew); if (list.length > 25) st.pool = list.splice(25);
    } catch (e) {
      console.warn('openalex', e.message);
      try { const info = {}; const all = (await extCrossSearch(st.q, st.off, info)).filter(isNew); st.off = info.next; st.end = info.end || st.off > 9000; st.alt = true; list = all.slice(0, 25); st.pool = all.slice(25); }
      catch (e2) { console.warn('crossref', e2.message); err = navigator.onLine === false ? '目前沒有網路連線，請連上網路後再試。' : '論文資料庫目前太忙，暫時無法搜尋。請過幾分鐘再試一次。'; break; }
    }
  }
  if (err) return { list: null, err };
  list.forEach(a => { a.cat = guessCat(a.t + ' ' + (a.en || '')); }); await enrich(list);
  return { list, err: '' };
}
function extShowBatch(n) {
  const st = ext.st; st.bi = n; ext.results = st.batches[n]; updateExt();
  const el = $('#extResults'); if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - 80) });
}
async function extMore() {
  const st = ext.st; if (!st || ext.more) return;
  if (st.batches[st.bi + 1]) return extShowBatch(st.bi + 1);
  const run = ext.run; ext.more = true; updateExt();
  const r = await extNextBatch(st); ext.more = false;
  if (run !== ext.run) return updateExt();
  if (r.err) { updateExt(); return toast(r.err); }
  if (!r.list.length) { st.end = true; st.pool = []; updateExt(); return toast('沒有更多結果了'); }
  st.batches.push(r.list); ext.alt = st.alt; ext.total = st.total; extShowBatch(st.batches.length - 1);
}
function extPager() {
  const st = ext.st; if (!st || !st.batches.length) return '';
  const next = st.batches[st.bi + 1] || st.pool.length || !st.end;
  return `<div class="ext-pager">${st.bi ? `<button class="btn soft" data-action="ext-prev" ${ext.more ? 'disabled' : ''}>${icon('back')}上一批</button>` : ''}${next ? `<button class="btn" data-action="ext-more" ${ext.more ? 'disabled' : ''}>${icon('refresh')}${ext.more ? '正在找其他論文…' : '換一批'}</button>` : '<span class="muted">沒有更多結果了</span>'}</div><p class="small muted ext-pg-note">換一批會顯示還沒出現過的論文。</p>`;
}
function extractId(s) {
  s = s.trim();
  const ax = s.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i) || s.match(/^(?:arxiv:)?(\d{4}\.\d{4,5})(v\d+)?$/i);
  if (ax) return { doi: '10.48550/arXiv.' + ax[1] };
  let u = s; try { u = decodeURIComponent(s); } catch {}
  const d = u.match(/10\.\d{4,9}\/[^\s?#"<>]+/);
  return d ? { doi: d[0].replace(/[.,;)\]]+$/, '').replace(/\/(full|abstract|pdf|epdf)$/i, '') } : null;
}
async function runDoi() {
  const id = extractId(ext.doi);
  if (!id) { ext.err = '找不到 DOI 或 arXiv 編號。請貼上包含「10.xxxx/…」的連結。'; ext.preview = null; updateExt(); return; }
  ext.loading = true; ext.err = ''; ext.preview = null; updateExt();
  try {
    const a = await lookupDoi(id.doi);
    if (!a) throw new Error('OpenAlex 與 CrossRef 都查不到這個 DOI');
    ext.preview = a;
  } catch (e) { ext.err = e.message + '。請確認 DOI 正確，以及網路連線。'; }
  ext.loading = false; updateExt();
}
async function lookupDoi(doi) {
  {
    let a = null; const id = { doi };
    const r0 = await fetch('https://api.openalex.org/works/doi:' + encodeURIComponent(id.doi));
    if (r0.ok) { a = fromOpenAlex(await r0.json()); a.topic = 'DOI 匯入'; }
    if (!a || !a.en) {
      const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(id.doi));
      if (r.ok) {
        const m = (await r.json()).message;
        const cr = fromCrossRef(m);
        a = a ? { ...cr, ...a, en: a.en || cr.en } : cr;
      }
    }
    if (!a) return null;
    a.cat = guessCat(a.t + ' ' + (a.en || '')); a.ja = abbrJ(a.j); await enrich([a]); return a;
  }
}
// 找特定作者時通常不限年份，所以第一次填作者會取消預設的開始年份
function setExtAu(v) { v = v.trim().slice(0, 80); if (v && !ext.au && ext.from === yrDef() && !ext.to) ext.from = 'all'; ext.au = v; render(); runOpenAlex(); }
function updateExt() { const el = $('#extResults'); if (!el) return; el.innerHTML = parseHash().parts[0] === 'explore' && ui.ext === 'doi' ? doiHtml() : extResultsHtml(); hydrateIcons(); }

/* ================= 研究洞察 ================= */
function pageInsights() {
  const yr = {}; ALL.forEach(a => a.y && (yr[a.y] = (yr[a.y] || 0) + 1));
  const years = Object.keys(yr).map(Number).sort();
  const old = years.filter(y => y < 2020).reduce((s, y) => s + yr[y], 0);
  const colsData = (old ? [['2019 前', old]] : []).concat(years.filter(y => y >= 2020).map(y => [String(y), yr[y]]));
  const maxY = Math.max(...colsData.map(x => x[1]));
  const cats = {}; ALL.forEach(a => cats[a.cat] = (cats[a.cat] || 0) + 1);
  const js = {}; ALL.forEach(a => js[a.j] = (js[a.j] || 0) + 1);
  const au = {}; ALL.forEach(a => parseAuthors(a.au).forEach(x => { const k = x.cjk ? x.last : `${x.first || x.init} ${x.last}`.trim(); if (k.length > 2 && !/^(multiple authors|unknown|various|anonymous|others?)$/i.test(k)) au[k] = (au[k] || 0) + 1; }));
  const ms = {}; ALL.forEach(a => { const k = a.m ? methodGroup(a.m) : '未標註'; ms[k] = (ms[k] || 0) + 1; });
  const bars = (obj, n, action, tone) => {
    const ent = Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n); const mx = ent.length ? ent[0][1] : 1;
    return `<div class="bars">${ent.map(([k, v]) => { const lbl = action === 'cat' ? CATS[k].name : k; const st = tone ? `background:${CATS[k].tone}` : ''; return `<button class="bar" data-action="ins-${action}" data-v="${esc(k)}" title="${esc(lbl)}"><span class="lbl">${esc(lbl)}</span><span class="trk"><span style="width:${(v / mx * 100).toFixed(1)}%;${st}"></span></span><span class="n">${v}</span></button>`; }).join('')}</div>`;
  };
  const nowY = new Date().getFullYear();
  const recent = ALL.filter(a => a.y >= nowY-2 && a.y <= nowY).length;
  const lib = Object.entries(S.lib).filter(([, e]) => e.saved);
  let h = `<div class="page-head"><div><div class="eyebrow">資料總覽</div><h2>研究洞察</h2></div><a class="btn soft" href="#/search?review=1">書目待確認 · ${ALL.filter(a=>a.review).length}</a></div>
  <div class="lib-stats" style="grid-template-columns:repeat(4,1fr)">
    <div class="lib-stat"><b>${ALL.length}</b><small>文獻總數</small></div>
    <div class="lib-stat"><b>${Math.round(recent / ALL.length * 100)}%</b><small>${nowY-2}–${nowY} 年發表</small></div>
    <div class="lib-stat"><b>${ALL.filter(a => a.top).length}</b><small>十大 IS 期刊</small></div>
    <div class="lib-stat"><b>${ALL.filter(a => a.pdf).length}</b><small>免費 PDF</small></div></div>
  <div class="charts mt">
    <div class="card chart"><h4>發表年份</h4><p class="sub">近三年占 ${Math.round(recent / ALL.length * 100)}%</p><div class="cols">${colsData.map(([k, v]) => `<button class="col ${v === maxY ? 'hi' : ''}" data-action="ins-year" data-v="${k}" title="${k}：${v} 篇"><em>${v}</em><span class="b" style="height:${(v / maxY * 100).toFixed(1)}%"></span><small>${k}</small></button>`).join('')}</div></div>
    <div class="card chart"><h4>主題分類</h4><p class="sub">點選可查看文獻</p>${bars(cats, 9, 'cat', true)}</div>
    <div class="card chart"><h4>期刊 Top 10</h4><p class="sub">共 ${Object.keys(js).length} 個來源</p>${bars(js, 10, 'journal')}</div>
    <div class="card chart"><h4>作者 Top 10</h4><p class="sub">依資料庫內出現篇數</p>${bars(au, 10, 'author')}</div>
    <div class="card chart"><h4>研究方法</h4><p class="sub">${ALL.filter(a => a.m).length} 篇有標註方法</p>${bars(ms, 10, 'method')}</div>
    <div class="card chart"><h4>我的閱讀</h4><p class="sub">書庫 ${lib.length} 篇</p>${bars({ '想讀': lib.filter(([, e]) => e.status === 'want').length, '閱讀中': lib.filter(([, e]) => e.status === 'reading').length, '已讀': lib.filter(([, e]) => e.status === 'done').length, '有筆記': lib.filter(([, e]) => e.note).length, 'PDF 可閱讀': lib.filter(([id]) => hasPdf(id)).length }, 5, 'lib')}</div>
  </div>`;
  return ['研究洞察', h];
}

/* ================= 為你推薦頁 ================= */
function pageForYou() {
  const fy = forYou(24); const nHide = Object.keys(S.hide || {}).length;
  let h = `<div class="page-head"><div><div class="eyebrow">個人化</div><h2>為你推薦</h2></div>${nHide ? `<button class="btn plain" data-action="unhide-all">復原 ${nHide} 篇不感興趣</button>` : ''}</div>`;
  if (!fy.seeds && (isOpen() ? !fy.hasI : !prefOf().kw.length)) return ['為你推薦', h + `<div class="empty">${icon('star')}<h4>先選研究興趣，或收藏幾篇文獻</h4><p>推薦會依你的研究興趣，以及收藏、評分、寫筆記的文獻來挑選。</p><p class="mt"><button class="btn" data-action="int-open">選擇研究興趣</button> ${isOpen() ? '<a class="btn soft" href="#/charts">去逛排行榜</a>' : '<a class="btn soft" href="#/search">搜尋文獻</a>'}</p></div>`];
  const pf = prefOf(); const ints = pf.cats.map(k => (CATS[k] || CATS.other).name).concat(pf.kw.map(k => k.zh));
  h += `<div class="fy-head"><div class="hstack"><div style="flex:1"><b>推薦依據</b><p>${ints.length ? `研究興趣 ${ints.length} 項` : '尚未設定研究興趣'}${fy.seeds ? `・書庫裡的 ${fy.seeds} 篇文獻（評分高、有筆記、最近看過的影響較大）` : ''}</p></div><button class="btn soft" data-action="int-open">${icon('edit')}調整興趣</button></div>${ints.length ? `<div class="fy-row"><small>你的研究興趣</small><div class="suggest">${ints.map(t => `<span class="fy-int">${esc(t)}</span>`).join('')}</div></div>` : ''}${(() => { const seen = new Set(ints.map(t => t.trim().toLowerCase())); const tp = fy.topics.filter(t => t && t !== 'PDF 匯入' && !/^[a-z0-9]+(-[a-z0-9]+)+$/i.test(t) && !seen.has(t.trim().toLowerCase()) && (seen.add(t.trim().toLowerCase()), true)); return tp.length ? `<div class="fy-row"><small>書庫裡常見的主題</small><div class="suggest">${tp.map(t => `<span class="fy-tag">#${esc(t)}</span>`).join('')}</div></div>` : ''; })()}</div>`;
  h += `<div id="recs">${recsHtml()}</div>`; setTimeout(() => { Promise.all(Object.keys(REC).map(loadRec)); ui.recNew = false; }, 0);
  if (isOpen()) h += `<section class="section">${secHead('網站裡的推薦', '')}` + (fy.list.length ? `<div class="list">${fy.list.map(x => item(x.a, { reason: reasonOf(x), dismiss: true })).join('')}</div>` : '<div class="empty"><h4>已經沒有新的推薦了</h4><p>你把相關的都收藏了！</p></div>') + '</section>';
  h += `<p class="notice mt">${icon('info')}<span>線上推薦會用你的興趣關鍵字（英文）和收藏論文的編號查詢學術資料庫，結果存在這台裝置。推薦只供參考，不代表論文品質。資料來源：OpenAlex</span></p>`;
  return ['為你推薦', h];
}

/* ================= 安裝成 App ================= */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateInstallUi(); });
window.addEventListener('appinstalled', () => { installEvt = null; updateInstallUi(); toast('已安裝到主畫面'); });
function updateInstallUi() { const b = $('#installBtn'); if (b) b.hidden = !installEvt || isStandalone(); if (parseHash().parts[0] === 'account') render(); }
function installSection() {
  let body;
  if (isStandalone()) body = `<p class="notice">${icon('check')}<span>你正在用 App 模式開啟。沒有網路時，書庫、筆記和已存的 PDF 一樣能看。</span></p>`;
  else if (installEvt) body = `<div class="install-card"><img src="icons/icon-192.png" alt=""><div><b>LitSpace</b><p>加到桌面或手機主畫面，全螢幕開啟；沒有網路也能看已存的書庫與 PDF。</p></div><button class="btn" data-action="install">安裝</button></div>`;
  else if (isIOS()) body = `<div class="install-card"><img src="icons/icon-192.png" alt=""><div><b>加入 iPhone／iPad 主畫面</b><p>用 Safari 開啟這個網站 → 點下方「分享」按鈕 → 選「加入主畫面」。</p></div></div>`;
  else body = `<div class="install-card"><img src="icons/icon-192.png" alt=""><div><b>加入主畫面</b><p>Android 用 Chrome：右上角選單 →「加到主畫面」或「安裝應用程式」。電腦用 Chrome／Edge：網址列右邊的安裝圖示。${location.protocol === 'file:' ? '<br>（直接雙擊 index.html 開啟時無法安裝，請用網址開啟。）' : ''}</p></div></div>`;
  return `<section class="section">${secHead('安裝成 App', '')}${body}</section>`;
}

/* ================= 帳號頁 ================= */
function pageAccount() {
  const m = me();
  let h = `<div class="page-head"><div><div class="eyebrow">${m.guest ? '訪客模式' : '個人帳號'}</div><h2>設定</h2></div></div>
  <div class="acct-card">${avatar(m.avatar, 88, m.name)}
    <div class="acct-main"><h3>${esc(m.name)}</h3>
      <p>${m.guest ? '尚未登入：書庫只存在這台電腦的瀏覽器' : esc(m.email || '')}</p>
      ${m.guest ? '' : `<p class="small"><span class="dot-ok"></span><span id="syncState">${esc(AUTH.sync || '雲端書庫已連線')}</span></p>`}</div>
    <div class="acct-acts">${m.guest ? (AUTH.enabled ? `<button class="btn" data-action="login-open">登入</button><button class="btn soft" data-action="register-open">建立帳號</button>` : '') : '<button class="btn soft" data-action="logout">登出</button>'}</div></div>`;
  if (!AUTH.enabled) h += `<p class="notice mt">${icon('info')}<span>${AUTH.err ? esc(AUTH.err) + '。' : ''}登入功能尚未開啟。網站管理者在 <b>firebase-config.js</b> 填入 Firebase 設定後，就能用 Google 或 Email 註冊登入（步驟見 README）。現在可以先在下方設定名稱和頭像。</span></p>`;
  h += `<section class="section">${secHead('個人資料', m.guest ? '存在這台電腦' : '會同步到你的帳號')}
    <form class="hstack" data-form="profile" style="max-width:520px"><input class="field" name="name" maxlength="40" value="${esc(m.guest ? S.profile.name : m.name)}" placeholder="你的名稱" style="flex:1" data-k="pname"><button class="btn" type="submit">儲存名稱</button></form>
    <div class="av-row">${avatar(m.avatar, 64)}<div><b>頭像</b><small>16 個角色，可以換底色、戴帽子和眼鏡</small></div><button class="btn soft" data-action="av-edit" data-k="av-edit">${icon('edit')}編輯頭像</button></div></section>`;
  h += `<section class="section">${secHead('研究興趣', '影響「為你推薦」與每天找的新論文')}<div class="int-box">${interestHtml()}</div></section>`;
  h += `<section class="section">${secHead('偏好設定', '')}<div class="opt-list">
    <button class="opt" data-action="theme">${icon('moon')}<div style="flex:1"><b>深色模式</b><small>目前：${document.documentElement.classList.contains('dark') ? '深色' : '淺色'}</small></div></button>
    <button class="opt" data-action="menu-lang">${icon('translate')}<div style="flex:1"><b>語言與翻譯</b><small>介面繁體中文・翻譯引擎：${S.tr === 'builtin' ? '瀏覽器內建' : 'Google'}</small></div></button>
    <button class="opt" data-action="school-open">${icon('book')}<div style="flex:1"><b>學校圖書館</b><small>${mySchool() ? mySchool().name : '尚未選擇'}</small></div></button>
    <button class="opt" data-action="open-backup">${icon('download')}<div style="flex:1"><b>備份與還原</b><small>下載或匯入備份檔</small></div></button></div></section>`;
  h += `<section class="section" id="privacy">${secHead('隱私權與授權', '')}<div class="lg-box">${legalHtml()}</div></section>`;
  h += installSection();
  if (!m.guest) h += `<section class="section">${secHead('帳號管理', '')}
    <div class="opt-list">${AUTH.user.providerData.some(p => p.providerId === 'password') ? `<button class="opt" data-action="reset-pw-me">${icon('lock')}<div><b>重設密碼</b><small>寄一封重設密碼的信到 ${esc(m.email)}</small></div></button>` : ''}
    <button class="opt" data-action="delete-account">${icon('trash')}<div><b style="color:var(--danger)">刪除帳號</b><small>刪除帳號與雲端書庫，無法復原</small></div></button></div></section>`;
  return ['設定', h];
}

/* ================= 專案（像 Zotero 的資料夾：一篇文獻可放進多個專案） ================= */
const projById = pid => S.proj.find(p => p.id === pid) || (TEAMS || []).find(p => p.id === pid);
const projOf = aid => allProj().filter(p => p.items[aid] !== undefined);
function projCreate(name, desc) {
  const p = { id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36), name, desc: desc || '', folders: [], items: {}, created: Date.now(), updated: Date.now() };
  S.proj.unshift(p); saveState(); toast('已建立專案'); return p;
}
function projAdd(pid, aid, fid) {
  const p = projById(pid); if (!p) return;
  p.items[aid] = fid && fid !== '_none' && p.folders.some(f => f.id === fid) ? fid : (p.items[aid] || '');
  p.updated = Date.now(); const e = touch(aid); e.saved = true; if (!e.status) e.status = 'want';
  saveState();
}
// 目前看的資料夾裡的文獻（匯出、引用都以這個範圍為準）
function projList(pid, all) {
  const p = projById(pid); if (!p) return [];
  return Object.entries(p.items).filter(([, f]) => all || !ui.pjFolder || (ui.pjFolder === '_none' ? !f : f === ui.pjFolder)).map(([id]) => BYID.get(id)).filter(Boolean);
}
function pageProjects() {
  let h = `<div class="page-head"><div><div class="eyebrow">整理</div><h2>專案</h2></div><div class="hstack"><button class="btn" data-meet="open">${icon('video')}會議</button><button class="btn" data-action="pj-new">${icon('plus')}新增專案</button></div></div>
  <p class="muted" style="margin:-6px 0 18px">把為同一篇論文、報告或計畫找的參考文獻放在一起，用資料夾分類，一鍵輸出 APA 參考文獻。</p>
  <form class="pj-join" data-form="pj-join">${icon('user')}<div class="pj-join-t"><b>加入組員的專案</b><small>把組員傳給你的邀請連結貼上來，就能直接加入${AUTH.user ? '' : '（需要先登入）'}</small></div><input class="field" name="link" placeholder="貼上邀請連結，例如 https://litspace.app/#/join/…" autocomplete="off"><button class="btn" type="submit">加入</button></form>`;
  if (!allProj().length) return ['專案', h + `<div class="empty">${icon('folder')}<h4>還沒有專案</h4><p>例如建立「碩士論文第二章」「ESG 期末報告」，再把書庫裡的文獻或電腦裡的 PDF 放進去。</p><p class="mt"><button class="btn" data-action="pj-new">${icon('plus')}建立第一個專案</button></p></div>`];
  h += `<div class="pj-grid">${allProj().sort((a, b) => b.updated - a.updated).map(p => {
    const arts = projList(p.id, true); const nPdf = arts.filter(a => hasPdf(a.id)).length;
    return `<a class="pj-card" href="#/project/${esc(p.id)}"><div class="pj-covers">${arts.slice(0, 3).map(a => cover(a, 'sm', false)).join('') || `<span class="pj-ph">${icon('folder')}</span>`}</div>
      <b>${esc(p.name)}${isTeam(p) ? ` <span class="badge team">${icon('user')}共用・${p.memberIds.length} 人</span>` : ''}</b>${p.desc ? `<small class="pj-desc">${esc(p.desc)}</small>` : ''}
      <small>${arts.length} 篇・${p.folders.length} 個資料夾・${nPdf} 份 PDF</small><small class="muted">更新於 ${new Date(p.updated).toLocaleDateString(LOC)}</small></a>`;
  }).join('')}</div>`;
  return ['專案', h];
}
function pageProject(pid) {
  const p = projById(pid);
  if (!p) return ['找不到專案', `<div class="empty">${icon('folder')}<h4>找不到這個專案</h4><p><a href="#/projects">回到專案</a></p></div>`];
  if (ui.pjFor !== pid) { ui.pjFor = pid; ui.pjFolder = ''; }
  if (ui.pjFolder && ui.pjFolder !== '_none' && !p.folders.some(f => f.id === ui.pjFolder)) ui.pjFolder = '';
  const all = projList(pid, true); const cnt = fid => Object.values(p.items).filter(f => fid === '_none' ? !f : f === fid).length;
  const arts = apaSort(projList(pid));
  const fname = !ui.pjFolder ? '全部文獻' : ui.pjFolder === '_none' ? '未分類' : p.folders.find(f => f.id === ui.pjFolder).name;
  const pidE = esc(pid);
  let h = `<div class="page-head"><div><div class="eyebrow">專案</div><h2>${esc(p.name)}</h2>${p.desc ? `<p class="muted" style="margin:4px 0 0">${esc(p.desc)}</p>` : ''}</div>
    <div class="hstack"><button class="btn" data-action="pj-add-open" data-v="${pidE}">${icon('plus')}從書庫加入</button><button class="btn soft" data-action="import-pdf" data-v="${pidE}">${icon('upload')}匯入 PDF</button>
    <button class="btn soft" data-action="team-share" data-v="${pidE}">${icon('user')}${isTeam(p) ? `共用・${p.memberIds.length} 人` : '和組員共用'}</button>
    <button class="btn plain" data-action="pj-rename" data-v="${pidE}">${icon('edit')}重新命名</button>${isTeam(p) && AUTH.user && p.owner !== AUTH.user.uid ? `<button class="btn danger" data-action="pj-del" data-v="${pidE}">${icon('logout')}退出</button>` : `<button class="btn danger" data-action="pj-del" data-v="${pidE}">${icon('trash')}刪除</button>`}</div></div>
  ${isTeam(p) ? `<div class="team-strip">${p.memberIds.map(u => p.members[u]).filter(Boolean).map(m => avatar(m.avatar || 0, 26, m.name)).join('')}<span>小組共用專案・文獻、資料夾、引用的句子和 PDF 所有成員都看得到</span></div>` : ''}
  ${window.LitMeet?.projectButtons(pid) || ''}
  <div class="filters pj-folders"><button class="pill ${!ui.pjFolder ? 'on' : ''}" data-action="pj-folder" data-v="">全部 <span class="muted">${all.length}</span></button>
    ${p.folders.map(f => `<button class="pill ${ui.pjFolder === f.id ? 'on' : ''}" data-action="pj-folder" data-v="${esc(f.id)}">${icon('folder')}${esc(f.name)} <span class="muted">${cnt(f.id)}</span></button>`).join('')}
    ${p.folders.length ? `<button class="pill ${ui.pjFolder === '_none' ? 'on' : ''}" data-action="pj-folder" data-v="_none">未分類 <span class="muted">${cnt('_none')}</span></button>` : ''}
    <button class="pill dashed" data-action="pj-folder-new" data-v="${pidE}">${icon('plus')}新資料夾</button>
    ${ui.pjFolder && ui.pjFolder !== '_none' ? `<span class="spacer"></span><button class="btn plain" data-action="pj-folder-rename" data-v="${pidE}">重新命名資料夾</button><button class="btn plain" style="color:var(--danger)" data-action="pj-folder-del" data-v="${pidE}">刪除資料夾</button>` : ''}</div>`;
  h += `<div class="tool-cards"><div class="tool-label">寫作工具</div><button class="btn soft" data-action="brief" data-v="${pidE}">${icon('note')}會議整理稿</button><a class="tool-card" href="#/project/${pidE}/table">${icon('grid')}<div><b>文獻整理表</b><small>欄位自己訂（理論、變數、方法…），把重點和引用句子整理成一張表，可下載 Excel</small></div><span class="chev">›</span></a></div>`;
  if (!all.length) return [p.name, h + `<div class="empty">${icon('folder')}<h4>專案還是空的</h4><p>按「從書庫加入」挑已收藏的文獻，或「匯入 PDF」把電腦裡下載好的論文直接放進來。</p></div>`];
  const sel = (aid, cur) => `<select class="pj-sel" data-input="pj-move" data-pid="${pidE}" data-id="${esc(aid)}" aria-label="移到資料夾"><option value="">未分類</option>${p.folders.map(f => `<option value="${esc(f.id)}" ${cur === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>`;
  h += `<section class="section"><div class="sec-head"><div><h3>${esc(fname)}</h3><p>${arts.length} 篇・依 APA 作者字母排序</p></div></div>
    ${arts.length ? `<div class="list">${arts.map(a => `<div class="pj-item">${item(a)}<div class="pj-bar">${icon('folder')}<span>資料夾</span>${sel(a.id, p.items[a.id])}<span class="spacer"></span><code class="pj-in">${esc(cite(a, 'apa-in'))}</code><button class="act" data-action="pj-remove" data-v="${pidE}" data-id="${esc(a.id)}">${icon('x')}移出專案</button></div></div>`).join('')}</div>`
      : `<div class="empty"><h4>這個資料夾沒有文獻</h4><p>在文獻下方的「資料夾」選單把文獻移進來。</p></div>`}</section>`;
  h += quotesHtml(p);
  if (arts.length) h += `<section class="section"><div class="sec-head"><div><h3>參考文獻（APA 第 7 版）</h3><p>${esc(fname)}・${arts.length} 筆・作者姓名由原始資料自動解析，投稿前請人工確認</p></div></div>
    <div class="hstack" style="margin-bottom:12px"><button class="btn" data-action="pj-copy-apa" data-v="${pidE}">${icon('copy')}複製（貼到 Word 保留斜體）</button>
      <button class="btn soft" data-action="pj-export" data-fmt="word" data-v="${pidE}">${icon('download')}下載 Word</button>
      <button class="btn soft" data-action="pj-export" data-fmt="ris" data-v="${pidE}">RIS（Zotero／EndNote）</button>
      <button class="btn soft" data-action="pj-export" data-fmt="bibtex" data-v="${pidE}">BibTeX</button>
      <button class="btn plain" data-action="pj-copy-in" data-v="${pidE}">${icon('quote')}複製文中引用</button></div>
    <div class="ref-list">${arts.map(a => `<p>${a.review?recordBadge(a):''}${apaHtml(a)}</p>`).join('')}</div></section>`;
  return [p.name, h];
}
function projNewSheet(aid, pid) {
  const p = pid && projById(pid);
  openSheet(`<h3>${p ? '重新命名專案' : '新增專案'}</h3><p class="lead">${p ? '' : '例如「碩士論文第二章」「2027 E化競賽」。'}</p>
  <form class="vstack" data-form="proj" ${p ? `data-pid="${esc(pid)}"` : ''} ${aid ? `data-aid="${esc(aid)}"` : ''}>
    <input class="field" name="name" maxlength="60" placeholder="專案名稱" value="${p ? esc(p.name) : ''}" required>
    <input class="field" name="desc" maxlength="120" placeholder="說明（選填）" value="${p ? esc(p.desc || '') : ''}">
    <div class="sheet-actions"><button class="btn soft" type="button" data-action="close-sheet">取消</button><button class="btn" type="submit">${p ? '儲存' : '建立'}</button></div></form>`);
  setTimeout(() => { const i = $('#sheet input[name=name]'); i && i.focus(); }, 40);
}
function projPickSheet(aid) {
  const a = BYID.get(aid); if (!a) return;
  openSheet(`<h3>加入專案</h3><p class="lead">${esc(mainTitle(a))}</p>
  ${allProj().length ? `<div class="opt-list">${allProj().map(p => { const on = p.items[aid] !== undefined; return `<button class="opt" data-action="pj-toggle" data-v="${esc(p.id)}" data-id="${esc(aid)}" aria-pressed="${on}">${icon(on ? 'check' : 'folder')}<div><b>${esc(p.name)}</b><small>${on ? '已在這個專案（再按一次移出）' : Object.keys(p.items).length + ' 篇'}</small></div></button>`; }).join('')}</div>` : '<p class="muted">還沒有專案，先建立一個。</p>'}
  <form class="hstack mt" data-form="proj" data-aid="${esc(aid)}"><input class="field" name="name" maxlength="60" placeholder="新專案名稱" style="flex:1"><button class="btn soft" type="submit">${icon('plus')}建立並加入</button></form>`);
}
function projAddList(pid) {
  const p = projById(pid); if (!p) return '';
  const q = (ui.pjQ || '').trim().toLowerCase();
  const saved = Object.entries(S.lib).filter(([id, e]) => e.saved && BYID.get(id)).map(([id]) => BYID.get(id))
    .filter(a => !q || [a.t, a.tz, a.au, a.j, a.y].join(' ').toLowerCase().includes(q));
  if (!saved.length) return `<p class="muted">${q ? '書庫裡找不到符合的文獻。' : '書庫還是空的。先在任何文獻按「收藏」，或用「匯入 PDF」。'}</p>`;
  return saved.slice(0, 60).map(a => `<div class="row">${cover(a, 'sm', false)}<div class="row-main"><div class="row-title">${esc(mainTitle(a))}</div><div class="row-sub"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'}</div></div>
    ${p.items[a.id] !== undefined ? '<span class="badge ok">已加入</span>' : `<button class="btn soft" data-action="pj-add" data-v="${esc(pid)}" data-id="${esc(a.id)}">加入</button>`}</div>`).join('');
}
function projAddSheet(pid) {
  const p = projById(pid); ui.pjQ = '';
  const fo = ui.pjFolder && ui.pjFolder !== '_none' ? p.folders.find(f => f.id === ui.pjFolder) : null;
  openSheet(`<h3>從書庫加入</h3><p class="lead">加入「${esc(p.name)}」${fo ? `的資料夾「${esc(fo.name)}」` : ''}</p>
  <input class="field" data-input="pj-q" data-pid="${esc(pid)}" placeholder="搜尋書庫：標題、作者、期刊" autocomplete="off">
  <div class="rows mt" id="pjAddList">${projAddList(pid)}</div>`);
}
function folderSheet(pid, fid) {
  const f = fid && projById(pid).folders.find(x => x.id === fid);
  openSheet(`<h3>${f ? '重新命名資料夾' : '新資料夾'}</h3><p class="lead">例如「文獻探討」「研究方法」「待讀」。</p>
  <form class="hstack" data-form="folder" data-pid="${esc(pid)}" ${f ? `data-fid="${esc(fid)}"` : ''}><input class="field" name="name" maxlength="40" value="${f ? esc(f.name) : ''}" placeholder="資料夾名稱" style="flex:1" required><button class="btn" type="submit">${f ? '儲存' : '建立'}</button></form>`);
  setTimeout(() => { const i = $('#sheet input[name=name]'); i && i.focus(); }, 40);
}
function wordDoc(list) {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>References</title>
<style>body{font-family:"Times New Roman",serif;font-size:12pt}h1{font-size:12pt;font-weight:bold;text-align:center;margin:0 0 12pt}p{margin:0 0 0 .5in;text-indent:-.5in;line-height:200%}</style></head>
<body><h1>References</h1>${apaSort(list).map(a => `<p>${apaHtml(a)}</p>`).join('\n')}</body></html>`;
}
async function copyRefs(list, checked=false) {
  if(!checked) { list=citationBatch(list,'copy'); if(!list) return; }
  if (!list.length) return toast('沒有文獻');
  const sorted = apaSort(list);
  const html = sorted.map(a => `<p style="margin:0 0 0 .5in;text-indent:-.5in;font-family:'Times New Roman';font-size:12pt;line-height:2">${apaHtml(a)}</p>`).join('');
  const text = sorted.map(a => cite(a, 'apa')).join('\n\n');
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); toast(`已複製 ${sorted.length} 筆參考文獻`); }
  catch { copyText(text, `已複製 ${sorted.length} 筆（純文字）`); }
}

/* ================= 小組共用專案（Firestore teams/{id}，只有成員能讀寫） ================= */
const BASE_IDS = new Set(BASE.map(a => String(a.id)));
const isTeam = p => !!(p && p.shared);
let teamUnsub = null, teamTimer = null; const teamUp = new Set();
const fpath = (...k) => new AUTH.fb.F.FieldPath(...k);
const clean = o => JSON.parse(JSON.stringify(o));
function artMeta(a) {
  const k = ['t', 'tz', 'au', 'y', 'doi', 'j', 'ja', 'v', 'p', 'oa', 'pdf', 'oaUrl', 'url', 'cat', 'topic', 'en', 'zh', 'cite', 'chk'];
  return clean(Object.fromEntries(k.filter(x => a[x] != null).map(x => [x, x === 'en' ? String(a.en).slice(0, 3000) : a[x]])));
}
function teamState(p) {
  return clean({ name: p.name, desc: p.desc || '', folders: Object.fromEntries(p.folders.map((f, i) => [f.id, { name: f.name, t: f.t || i }])), items: p.items,
    quotes: Object.fromEntries((p.quotes || []).map(q => [q.k, { aid: q.aid, text: q.text, zh: q.zh || null, p: q.p || 0, t: q.t, by: q.by || '' }])) });
}
function teamFromDoc(id, d) {
  const p = { id, shared: true, rings:d.rings||{}, name: d.name || '未命名', desc: d.desc || '', owner: d.owner, code: d.code, members: d.members || {}, memberIds: d.memberIds || [],
    folders: Object.entries(d.folders || {}).map(([fid, f]) => ({ id: fid, name: f.name, t: f.t || 0 })).sort((a, b) => a.t - b.t),
    items: { ...(d.items || {}) }, quotes: Object.entries(d.quotes || {}).map(([k, q]) => ({ ...q, k })).sort((a, b) => a.t - b.t),
    arts: d.arts || {}, files: d.files || {}, created: d.created && d.created.toMillis ? d.created.toMillis() : Date.now(), updated: d.updated && d.updated.toMillis ? d.updated.toMillis() : Date.now() };
  p._r = teamState(p); return p;
}
function teamListen() {
  if (teamUnsub) { teamUnsub(); teamUnsub = null; }
  TEAMS = []; window.LitMeet?.incoming([],null);
  if (!AUTH.user || !AUTH.fb) return;
  const { F, db } = AUTH.fb;
  teamUnsub = F.onSnapshot(F.query(F.collection(db, 'teams'), F.where('memberIds', 'array-contains', AUTH.user.uid)), snap => {
    if (teamTimer) { clearTimeout(teamTimer); teamFlushNow(); } // 先送出還沒同步的修改
    TEAMS = snap.docs.map(d => teamFromDoc(d.id, d.data()));
    window.LitMeet?.incoming(TEAMS,AUTH.user?.uid);
    let added = false;
    TEAMS.forEach(p => Object.entries(p.arts).forEach(([aid, a]) => { if (!BYID.get(aid)) { S.custom.push({ ...a, id: aid, team: true }); added = true; } }));
    if (added) { saveState(true); rebuildIndex(); }
    TEAMS.forEach(teamUploadMissing);
    const r = parseHash().parts[0]; if (['projects', 'project'].includes(r) && $('#sheetWrap').hidden) render();
    else if ($('#sheet .team-sheet')) teamSheet($('#sheet .team-sheet').dataset.pid);
  }, e => { console.error(e); toast('共用專案讀取失敗：' + authMsg(e), 4000); });
}
function teamFlush() { if (!TEAMS || !TEAMS.length) return; clearTimeout(teamTimer); teamTimer = setTimeout(teamFlushNow, 300); }
async function teamFlushNow() {
  teamTimer = null;
  if (!AUTH.fb || !AUTH.user) return; const { F, db } = AUTH.fb;
  for (const p of TEAMS) {
    const cur = teamState(p), old = p._r; const args = [];
    if (cur.name !== old.name) args.push(fpath('name'), cur.name);
    if (cur.desc !== old.desc) args.push(fpath('desc'), cur.desc);
    for (const sec of ['folders', 'items', 'quotes']) {
      const a = cur[sec] || {}, b = old[sec] || {};
      for (const k in a) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) args.push(fpath(sec, k), a[k]);
      for (const k in b) if (!(k in a)) args.push(fpath(sec, k), F.deleteField());
    }
    for (const aid in cur.items) if (!(aid in (old.items || {}))) { const a = BYID.get(aid); if (a && !BASE_IDS.has(aid) && !p.arts[aid]) { const m = artMeta(a); p.arts[aid] = m; args.push(fpath('arts', aid), m); } }
    p._r = cur; teamUploadMissing(p);
    if (!args.length) continue;
    args.push(fpath('updated'), F.serverTimestamp());
    try { await F.updateDoc(F.doc(db, 'teams', p.id), ...args); } catch (e) { console.error(e); toast('共用專案同步失敗：' + authMsg(e), 4000); }
  }
}
// 專案裡有、自己電腦有、但還沒分享的 PDF → 上傳
function teamUploadMissing(p) { if (S.sharePdf === false) return; Object.keys(p.items).forEach(aid => { if (S.pdfs[aid] && !S.pdfs[aid].own && !p.files[aid]) teamUploadPdf(p, aid); }); }
async function teamUploadPdf(p, aid) {
  const key = p.id + '/' + aid; if (teamUp.has(key)) return; teamUp.add(key);
  try {
    const { F, db } = AUTH.fb; const blob = await DB.get('pdf', aid); if (!blob) return;
    if (blob.size > 15 * 1024 * 1024) { toast('有一份 PDF 超過 15 MB，沒有分享，請組員自行匯入', 4000); return; }
    const buf = new Uint8Array(await blob.arrayBuffer()); const CH = 700 * 1024; const n = Math.ceil(buf.length / CH);
    for (let i = 0; i < n; i++) await F.setDoc(F.doc(db, 'teams', p.id, 'files', aid, 'parts', String(i)), { d: F.Bytes.fromUint8Array(buf.slice(i * CH, (i + 1) * CH)) });
    await F.updateDoc(F.doc(db, 'teams', p.id), fpath('files', aid), { name: (S.pdfs[aid] && S.pdfs[aid].name) || 'paper.pdf', size: blob.size, n, by: me().name, t: Date.now() }, fpath('updated'), F.serverTimestamp());
    toast(`PDF 已分享給「${p.name}」的組員`);
  } catch (e) { console.error(e); teamUp.delete(key); toast('PDF 分享失敗：' + authMsg(e), 4000); }
}
async function teamFetchPdf(aid) {
  const p = (TEAMS || []).find(t => t.files[aid]); if (!p || !AUTH.fb) return null;
  const { F, db } = AUTH.fb; const f = p.files[aid]; const parts = [];
  for (let i = 0; i < f.n; i++) { const s = await F.getDoc(F.doc(db, 'teams', p.id, 'files', aid, 'parts', String(i))); if (!s.exists()) return null; parts.push(s.data().d.toUint8Array()); }
  const blob = new Blob(parts, { type: 'application/pdf' }); await storePdf(aid, blob, f.name); return blob;
}
const randCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
// 分享出去的連結一律用正式網址；在本機預覽（localhost）裡複製也一樣，才不會傳出別人打不開的連結
const PUBLIC_URL = 'https://litspace.app/';
const siteUrl = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:' ? PUBLIC_URL : location.origin + location.pathname;
const inviteUrl = p => `${siteUrl()}#/join/${p.id}/${p.code}`;
async function teamCreateFrom(pid) {
  const p = projById(pid); if (!p || isTeam(p)) return;
  if (!AUTH.user) return authSheet('login');
  const { F, db } = AUTH.fb; const uid = AUTH.user.uid; const m = me();
  const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); const st = teamState(p);
  const arts = {}; Object.keys(st.items).forEach(aid => { const a = BYID.get(aid); if (a && !BASE_IDS.has(aid)) arts[aid] = artMeta(a); });
  try {
    await F.setDoc(F.doc(db, 'teams', id), { ...st, owner: uid, code: randCode(), memberIds: [uid], members: { [uid]: { name: m.name, avatar: m.avatar, t: Date.now() } }, arts, files: {}, created: F.serverTimestamp(), updated: F.serverTimestamp() });
    S.proj = S.proj.filter(x => x.id !== pid); if (S.lastPj === pid) S.lastPj = id; saveState();
    toast('已轉成小組共用專案'); go('#/project/' + id); setTimeout(() => teamSheet(id), 600);
  } catch (e) { console.error(e); toast('建立失敗：' + authMsg(e), 5000); }
}
function teamSheet(pid) {
  const p = projById(pid); if (!p) return;
  if (!isTeam(p)) {
    openSheet(`<div class="team-sheet" data-pid="${esc(pid)}"><h3>和組員共用這個專案</h3><p class="lead">轉成「小組共用專案」後，用邀請連結把組員加進來。只有收到連結、並且登入的人才能看到和修改。</p>
    <ul class="team-pts"><li>專案裡的文獻、資料夾、引用的句子，所有成員看到的都一樣，有人修改會即時更新</li><li>你電腦裡的 PDF 會上傳到共用空間（每份最多 15 MB），組員打開時自動下載。<b>從學校資料庫下載的付費論文通常不能分享</b>，可在「設定 → 隱私權與授權」關閉自動分享</li><li>個人的筆記、螢光筆重點仍然只有自己看得到</li></ul>
    ${AUTH.user ? `<div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" data-action="team-create" data-v="${esc(pid)}">${icon('user')}轉成共用專案</button></div>`
      : `<p class="notice">${icon('info')}<span>共用專案需要登入帳號，才能確認是誰在看、誰在改。</span></p><div class="sheet-actions"><button class="btn" data-action="login-open">登入／註冊</button></div>`}</div>`);
    return;
  }
  const own = AUTH.user && p.owner === AUTH.user.uid;
  const mem = Object.entries(p.members).filter(([uid]) => p.memberIds.includes(uid)).sort((a, b) => (a[0] === p.owner ? -1 : 0) - (b[0] === p.owner ? -1 : 0) || a[1].t - b[1].t);
  openSheet(`<div class="team-sheet" data-pid="${esc(pid)}"><h3>共用：${esc(p.name)}</h3><p class="lead">把邀請連結傳給組員，對方登入後就會加入。連結請只傳給要邀請的人。</p>
  <div class="hstack"><input class="field" readonly value="${esc(inviteUrl(p))}" style="flex:1" onclick="this.select()"><button class="btn" data-action="team-copy" data-v="${esc(pid)}">${icon('copy')}複製連結</button></div>
  ${own ? `<p class="small muted mt">連結外流了？<button class="btn plain" data-action="team-recode" data-v="${esc(pid)}" style="padding:0">重設邀請連結</button>（舊連結會失效，已加入的成員不受影響）</p>` : ''}
  <h4 class="mt">成員（${mem.length} 人）</h4><div class="rows">${mem.map(([uid, m]) => `<div class="row">${avatar(m.avatar || 0, 34)}<div class="row-main"><div class="row-title">${esc(m.name || '成員')}${AUTH.user && uid === AUTH.user.uid ? '（你）' : ''}</div><div class="row-sub">${uid === p.owner ? '建立者' : '成員'}・${new Date(m.t || Date.now()).toLocaleDateString(LOC)} 加入</div></div>${own && uid !== p.owner ? `<button class="act" data-action="team-kick" data-v="${esc(pid)}" data-id="${esc(uid)}">移除</button>` : ''}</div>`).join('')}</div>
  <p class="notice mt">${icon('info')}<span>共享：文獻、資料夾、引用的句子、PDF（${Object.keys(p.files).length} 份已分享）。不共享：個人筆記與螢光筆重點。</span></p>
  <div class="lg-pref mt"><div><b>自動分享我的 PDF</b><small>請只分享開放取用或你有權分享的檔案；學校資料庫的付費論文請組員各自下載。<button class="btn plain" data-action="legal" data-v="copy" style="padding:0">著作權注意事項</button></small></div>${sw(S.sharePdf !== false, 'pv-share', '自動分享我的 PDF')}</div></div>`);
}
async function teamUpdate(pid, ...args) { const { F, db } = AUTH.fb; await F.updateDoc(F.doc(db, 'teams', pid), ...args, fpath('updated'), F.serverTimestamp()); }
async function teamJoin(pid, code) {
  if (ui.joining === pid) return;
  if (!AUTH.user) { sessionStorage.setItem('ls-join', JSON.stringify([pid, code])); return; }
  ui.joining = pid; sessionStorage.removeItem('ls-join');
  if ((TEAMS || []).some(t => t.id === pid)) { ui.joining = null; go('#/project/' + pid); return; }
  const { F } = AUTH.fb; const uid = AUTH.user.uid; const m = me();
  try {
    await F.updateDoc(F.doc(AUTH.fb.db, 'teams', pid), fpath('memberIds'), F.arrayUnion(uid), fpath('members', uid), { name: m.name, avatar: m.avatar, t: Date.now() }, fpath('joinCode'), code);
    toast('已加入共用專案'); ui.joining = null; location.replace('#/project/' + pid);
  } catch (e) { console.error(e); ui.joining = 'fail'; ui.joinErr = e.code === 'permission-denied' || e.code === 'not-found' ? '邀請連結無效或已經被重設，請向建立者要新的連結。' : authMsg(e); render(); }
}
function pageJoin(pid, code) {
  const head = `<div class="page-head"><div><div class="eyebrow">小組共用專案</div><h2>加入共用專案</h2></div></div>`;
  if (!AUTH.enabled) return ['加入共用專案', head + '<div class="empty"><h4>登入功能尚未開啟</h4></div>'];
  if (!AUTH.ready) return ['加入共用專案', head + '<div class="spinner"></div>'];
  if (!AUTH.user) { sessionStorage.setItem('ls-join', JSON.stringify([pid, code])); return ['加入共用專案', head + `<div class="empty">${icon('user')}<h4>你收到一個共用專案的邀請</h4><p>先登入或建立帳號，登入後就會自動加入。</p><p class="mt"><button class="btn" data-action="login-open">登入</button> <button class="btn soft" data-action="register-open">建立帳號</button></p></div>`]; }
  if (ui.joining === 'fail') { const err = ui.joinErr; ui.joining = null; return ['加入共用專案', head + `<div class="empty">${icon('info')}<h4>無法加入</h4><p>${esc(err)}</p><p class="mt"><a class="btn soft" href="#/projects">回到專案</a></p></div>`]; }
  setTimeout(() => teamJoin(pid, code), 0);
  return ['加入共用專案', head + '<div class="spinner"></div><p class="muted" style="text-align:center">正在加入…</p>'];
}
function teamAfterLogin() {
  teamListen();
  const j = sessionStorage.getItem('ls-join'); if (j) { try { const [pid, code] = JSON.parse(j); location.hash = `#/join/${pid}/${code}`; } catch {} }
}

/* ================= 引用句子（框選 → APA 引用 → 存進專案） ================= */
// 作者部分：Vaswani et al. / Chen & Lin / 單一作者
function inAuthor(a) {
  const L = parseAuthors(a.au).map(x => x.last);
  return !L.length ? `"${String(a.t || '').split(/\s+/).slice(0, 4).join(' ')}"` : L.length === 1 ? L[0] : L.length === 2 ? `${L[0]} & ${L[1]}` : `${L[0]} et al.`;
}
// PDF 第幾頁 → 期刊頁碼（有起始頁就推算）
function quotePage(a, pdfP) {
  const st = parseInt(String(a.p || '').split(/[–—-]/)[0], 10);
  if (!pdfP) return { pg: '', est: false };
  return st > 0 ? { pg: String(st + pdfP - 1), est: true } : { pg: String(pdfP), est: false };
}
function quoteForms(a, q) {
  const y = a.y || 'n.d.', au = inAuthor(a), { pg } = quotePage(a, q.p);
  const pp = pg ? `, p. ${pg}` : '';
  const txt = String(q.text).replace(/^["“”]+|["“”]+$/g, '').trim();
  const long = txt.split(/\s+/).length >= 40;
  const forms = [
    long ? ['直接引用（40 字以上，獨立成段、不加引號）', `${txt} (${au}, ${y}${pp})`] : ['直接引用（照搬原句）', `“${txt}” (${au}, ${y}${pp})`],
    ['直接引用（敘述）', `${au} (${y}) stated that “${txt}”${pg ? ` (p. ${pg})` : ''}.`],
  ];
  if (q.zh) forms.push(['中文改寫（意譯）', `${au}（${y}）指出，${q.zh.replace(/[。．.]\s*$/, '')}。`], ['中文改寫（括號）', `${q.zh.replace(/[。．.]\s*$/, '')}（${au}, ${y}）。`]);
  return forms;
}
const qPj = () => (S.lastPj && projById(S.lastPj)) ? S.lastPj : (allProj()[0] && allProj()[0].id) || '';
function quoteSheet(q) {
  const a = BYID.get(q.aid); if (!a) return;
  ui.quote = q;
  if (!q.zh && !q.trying) { q.trying = true; translate(q.text).then(z => { q.zh = z; if (ui.quote === q && !$('#sheetWrap').hidden && $('#sheet .qt-list')) quoteSheet(q); }).catch(() => {}); }
  const forms = quoteForms(a, q); const { pg, est } = quotePage(a, q.p); const cur = qPj();
  openSheet(`<h3>引用這句話</h3><p class="lead">選一種格式按「複製」，直接貼到你的文章裡。</p>
  <div class="opt-list qt-list">${forms.map(([n, s], i) => `<button class="opt" data-action="qt-copy" data-v="${i}" style="align-items:flex-start">${icon('copy')}<div style="min-width:0"><b>${n}</b><small class="qt-text">${esc(s)}</small></div></button>`).join('')}</div>
  <p class="small muted mt">${pg ? (est ? `頁碼 p. ${pg} 是用期刊起始頁 + PDF 第 ${q.p} 頁推算的，` : `頁碼 p. ${pg} 是 PDF 的第 ${q.p} 頁，若期刊頁碼不同，`) + '請人工確認。' : ''}${q.zh ? '中文是機器翻譯，正式寫作請自己改寫。' : ''}APA 規定直接引用要附頁碼，意譯可以不附。</p>
  <div class="qt-ref"><small>參考文獻列表會出現</small><p>${apaHtml(a)}</p></div>
  <div class="qt-save"><b>同時存進專案</b><small>這篇會自動加進專案的參考文獻，句子也會收在專案的「引用的句子」</small>
    ${allProj().length ? `<div class="hstack mt"><select class="field" id="qtPj" style="flex:1">${allProj().map(p => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}${isTeam(p) ? '（共用）' : ''}</option>`).join('')}</select><button class="btn" data-action="qt-save">${icon('folder')}存進專案</button></div>` : ''}
    <form class="hstack mt" data-form="qt-proj"><input class="field" name="name" maxlength="60" placeholder="${allProj().length ? '或建立新專案' : '新專案名稱，例如：碩士論文第二章'}" style="flex:1"><button class="btn ${S.proj.length ? 'soft' : ''}" type="submit">${icon('plus')}建立並存入</button></form></div>`);
}
function quoteSave(pid) {
  const q = ui.quote; const p = projById(pid); if (!q || !p) return;
  projAdd(pid, q.aid); p.quotes ||= [];
  if (!p.quotes.some(x => x.aid === q.aid && x.text === q.text)) p.quotes.push({ k: Date.now().toString(36), aid: q.aid, text: q.text, zh: q.zh || null, p: q.p, t: Date.now(), by: me().name });
  p.updated = Date.now(); S.lastPj = pid; saveState(); closeSheet();
  toast(`已存進「${p.name}」，參考文獻也加好了`);
}
function quotesHtml(p) {
  const qs = (p.quotes || []).filter(x => BYID.get(x.aid)); if (!qs.length) return '';
  const pidE = esc(p.id);
  return `<section class="section"><div class="sec-head"><div><h3>引用的句子</h3><p>${qs.length} 句・在閱讀器框選句子按「引用」就會收進來</p></div></div>
  <div class="qt-items">${qs.map(x => { const a = BYID.get(x.aid); const f = quoteForms(a, x)[0][1]; return `<div class="qt-item"><p lang="en">${esc(f)}</p>${x.zh ? `<p class="zh">${esc(x.zh)}</p>` : ''}<div class="item-acts"><span class="txt">${esc(mainTitle(a).slice(0, 40))}${mainTitle(a).length > 40 ? '…' : ''}${isTeam(p) && x.by ? `・${esc(x.by)} 引用` : ''}</span><span class="spacer"></span><button class="act" data-action="qt-reopen" data-v="${pidE}" data-k2="${esc(x.k)}">${icon('quote')}其他格式</button><a class="act" href="#/read/${esc(x.aid)}">${icon('read')}回原文</a><button class="act" data-action="qt-del" data-v="${pidE}" data-k2="${esc(x.k)}">${icon('x')}刪除</button></div></div>`; }).join('')}</div></section>`;
}

/* ================= 專案的文獻整理表（欄位自己訂） ================= */
const zhAuthor = a => { const L = parseAuthors(a.au).map(x => x.last); const sp = x => /[A-Za-z]$/.test(x) ? x + ' ' : x; return !L.length ? `“${String(a.t || '').split(/\s+/).slice(0, 4).join(' ')}”` : L.length === 1 ? L[0] : L.length === 2 ? `${sp(L[0])}與 ${L[1]}` : `${sp(L[0])}等人`; };
// Build an editable project table without overwriting an existing project or its cells.
function matrixSheet(list) {
  const items = distinctWorks(list);
  if (!items.length) return toast('請先選擇文獻');
  ui.newMatrix = {key: KEY, ids: items.map(a => String(a.id))};
  openSheet(`<h3>建立專案整理表</h3><p class="lead">將 ${items.length} 篇文獻收藏到新的個人專案。可先用摘要原句填入前三欄，再逐項核對。</p>
    <form class="form" data-form="new-matrix">
      <label>專案名稱<input class="field" name="title" required maxlength="64" value="${esc((ui.q || '文獻比較').slice(0,42))} · ${today()}"></label>
      <label>研究問題<input class="field" name="question" maxlength="250" placeholder="例如，哪些研究直接測量人的創作努力？"></label>
      <label class="mx-check"><input type="checkbox" name="prefill" checked>用規則擷取摘要原句，略過有書目疑問的資料</label>
      <div class="sheet-actions"><button type="button" class="btn plain" data-action="close-sheet">取消</button><button type="submit" class="btn">建立整理表</button></div>
    </form>`);
}
function saveMatrix(fd) {
  const group = ui.newMatrix;
  if (!group || group.key !== KEY || !fd.title.trim()) return toast('請確認專案名稱與目前帳號');
  const list = group.ids.map(id=>BYID.get(id)).filter(Boolean);
  if (!list.length) return toast('找不到文獻');
  const p = projCreate(fd.title.trim(),fd.question.trim()), table = tblOf(p.id);
  ['理論基礎','研究階段','自變數與操弄','中介與調節','依變數與量表','對假設的影響','待討論問題'].forEach((n,i)=>table.cols.push({k:'r'+i,n}));
  for (const a of list) {
    const id = String(a.id);
    if (a.weekly && !S.custom.some(c=>String(c.id)===id)) S.custom.push({...a,kept:true});
    p.items[id]=''; const e=touch(id); e.saved=true; e.status ||= 'want';
    if (!fd.prefill || a.review) continue;
    const points=Object.fromEntries(keyPoints(a.en));
    const cells=table.cells[id]={};
    for (const c of table.cols.slice(0,3)) if (points[c.n]) cells[c.k]='〔摘要原句・待核對〕'+points[c.n];
    if (a.m && !cells.c2) cells.c2='〔書目標註〕'+a.m;
  }
  ui.newMatrix=null; rebuildIndex(); tbTouch(table); closeSheet(); go('#/project/'+p.id+'/table');
}
function meetingSheet(pid, days='7') {
  const p=projById(pid); if (!p) return;
  const table=tblOf(pid);
  const records=tbRows(pid);
  const cutoff=days==='all'?0:Date.now()-Number(days)*86400000;
  const relevant=records.filter(a=>Math.max(entry(a.id)?.updated||0, table.changed?.[a.id]||0, p.created||0)>=cutoff);
  const out=['# '+p.name+' · 研究討論', today()+' ｜ '+(days==='all'?'全部文獻':'近 '+days+' 天有變動')+' ｜ '+relevant.length+' 篇'];
  if(p.desc)out.push('', '研究問題',p.desc);
  const issues=[];
  for(const a of relevant){
    const e=entry(a.id)||{};
    out.push('','## '+mainTitle(a), [a.au,a.y,a.j].filter(Boolean).join(' · '));
    if (a.review) out.push('⚠ 書目待確認（'+a.review+'）');
    if (e.note) out.push('我的筆記｜'+e.note);
    for(const c of table.cols){
      const val=tbCell(table,a.id,c.k).trim(); if(!val)continue;
      if (c.k==='r6') issues.push(val+'（'+zhAuthor(a)+'）');
      else out.push(c.n+'｜'+val);
    }
    for (const h of (e.hl||[]).slice(-2)) out.push('PDF 第 '+h.p+' 頁｜'+h.text);
    out.push('站內文獻｜'+siteUrl()+'#/article/'+encodeURIComponent(a.id));
    if (a.doi) out.push('核對來源｜https://doi.org/'+a.doi);
  }
  if (issues.length) out.push('', '## 待討論問題', ...issues.map(x=>'• '+x));
  openSheet(`<h3>會議整理稿</h3><p class="lead">取自專案整理表勾選的文獻、你的筆記與最近兩則畫線。可編輯後下載，這裡的修改不會回寫書庫。</p>
    <div class="seg">${[['7','近 7 天'],['30','近 30 天'],['all','全部文獻']].map(([n,title])=>`<button class="${days===n?'on':''}" data-action="brief" data-v="${esc(pid)}" data-days="${n}">${title}</button>`).join('')}</div>
    <textarea class="note mt draft" id="brief-text" aria-label="討論稿">${esc(out.join('\n'))}</textarea>
    <div class="sheet-actions"><button class="btn plain" data-action="close-sheet">關閉</button><button class="btn soft" data-action="brief-copy">複製</button><button class="btn" data-action="brief-file">下載 Markdown</button></div>`);
}

const TB_DEF = () => ({ cols: [{ k: 'c1', n: '研究目的' }, { k: 'c2', n: '研究方法' }, { k: 'c3', n: '主要發現' }], cells: {}, off: {}, updated: Date.now() });
function tblOf(pid) { S.tbl ||= {}; if (!S.tbl[pid] || !S.tbl[pid].cols) S.tbl[pid] = TB_DEF(); const tb = S.tbl[pid]; return tb; }
const tbTouch = tb => { tb.updated = Date.now(); saveState(); tbStat(Object.keys(S.tbl).find(p => S.tbl[p] === tb)); };
const TBV = Object.assign({ view: innerWidth < 735 ? 'card' : 'table', sort: 'apa', w: 'm' }, (() => { try { return JSON.parse(localStorage.getItem('ls-tbv')) || {}; } catch { return {}; } })());
const tbvSet = (k, v) => { TBV[k] = v; localStorage.setItem('ls-tbv', JSON.stringify(TBV)); };
// 原句和頁碼用不同底色標出來；只換外觀，文字本身不變
const tbCellHtml = v => esc(v).replace(/“[^”]+”/g, m => `<span class="tb-q">${m}</span>`).replace(/[（(]p\. ?\d+[)）]/g, m => `<span class="tb-p">${m}</span>`);
function tbStat(pid) {
  const el = $('#tbStat'); if (!el || el.dataset.v !== pid) return; const tb = S.tbl[pid], rows = tbRows(pid), total = rows.length * tb.cols.length, n = rows.reduce((m, a) => m + tb.cols.filter(c => tbCell(tb, a.id, c.k)).length, 0);
  el.innerHTML = `<span class="tb-ring" style="--p:${total ? n / total * 100 : 0}"></span><span><b>${n} / ${total}</b> <small>格已填</small></span>`;
  rows.forEach(a => { const x = document.querySelector(`[data-tbp="${CSS.escape(a.id)}"]`); if (x) { const f = tb.cols.filter(c => tbCell(tb, a.id, c.k)).length; x.classList.toggle('full', f === tb.cols.length); x.style.setProperty('--p', f / tb.cols.length * 100); x.title = f + ' / ' + tb.cols.length; } });
}
function tbFilter() { const q = (ui.tbQ2 || '').trim().toLowerCase(); let n = 0; document.querySelectorAll('[data-tbr]').forEach(r => { const hit = !q || r.innerText.toLowerCase().includes(q); r.hidden = !hit; if (hit) n++; }); const e = $('#tbNone'); if (e) e.hidden = n > 0; }
document.addEventListener('input', e => { if (e.target.id === 'tbQ2') { ui.tbQ2 = e.target.value; tbFilter(); } });
document.addEventListener('paste', e => { const c = e.target.closest && e.target.closest('[data-tb]'); if (!c) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
const tbRows = pid => { const tb = tblOf(pid); return apaSort(projList(pid, true)).filter(a => !tb.off[a.id]); };
const tbCell = (tb, aid, k) => ((tb.cells[aid] || {})[k]) || '';
function tbAppend(pid, aid, k, text) { const tb = tblOf(pid); (tb.changed ||= {})[aid]=Date.now(); const c = (tb.cells[aid] ||= {}); c[k] = c[k] ? c[k].replace(/\s+$/, '') + '\n' + text : text; tbTouch(tb); }
function pageTable(pid) {
  const p = projById(pid); if (!p) return pageProject(pid);
  const tb = tblOf(pid); const all = apaSort(projList(pid, true)); const rows = all.filter(a => !tb.off[a.id]); const pidE = esc(pid);
  if (TBV.sort === 'new') rows.sort((a, b) => (b.y || 0) - (a.y || 0)); else if (TBV.sort === 'todo') { const f = a => tb.cols.filter(c => tbCell(tb, a.id, c.k)).length; rows.sort((a, b) => f(a) - f(b)); }
  tb.cols.forEach(c => { if (c.h == null) { const used = tb.cols.map(x => x.h); c.h = [0, 1, 2, 3, 4, 5].find(n => !used.includes(n)) ?? tb.cols.indexOf(c) % 6; } });
  let h = `<div class="page-head"><div><div class="eyebrow"><a href="#/project/${pidE}">${esc(p.name)}</a>・寫作工具</div><h2>文獻整理表</h2></div>
    <div class="hstack"><button class="btn soft" data-action="tb-export" data-v="${pidE}">${icon('download')}匯出</button><button class="btn" data-action="tb-addcol" data-v="${pidE}">${icon('plus')}新增欄位</button></div></div>
    ${window.LitMeet?.projectButtons(pid) || ''}`;
  if (!all.length) return [p.name, h + `<div class="empty">${icon('folder')}<h4>專案還沒有文獻</h4><p><a href="#/project/${pidE}">回專案加入文獻</a></p></div>`];
  h += `<details class="pick" ${ui.pickOpen ? 'open' : ''}><summary>${icon('check')}<b>表格裡的文獻</b><span class="muted">${rows.length} / ${all.length} 篇</span><span class="spacer"></span><span class="pick-edit">修改</span></summary>
    <div class="pick-bar"><button class="btn plain" data-action="tb-pick" data-v="${pidE}" data-k2="all">全選</button><button class="btn plain" data-action="tb-pick" data-v="${pidE}" data-k2="none">全部取消</button>
      ${p.folders.map(f => `<button class="pill" data-action="tb-pick" data-v="${pidE}" data-k2="f" data-id="${esc(f.id)}">${icon('folder')}只留「${esc(f.name)}」</button>`).join('')}</div>
    <div class="pick-list">${all.map(a => `<label class="pick-row"><input type="checkbox" data-input="tb-pick" data-v="${pidE}" data-id="${esc(a.id)}" ${tb.off[a.id] ? '' : 'checked'}><span><b>${esc(zhAuthor(a))}（${esc(a.y || 'n.d.')}）</b>${esc(mainTitle(a))}</span></label>`).join('')}</div></details>`;
  if (!rows.length) return [p.name, h + '<div class="empty"><h4>表格裡沒有文獻</h4><p>在上方勾選要放進表格的文獻。</p></div>'];
  if (!tb.cols.length) return [p.name, h + `<div class="empty">${icon('grid')}<h4>還沒有欄位</h4><p>按「新增欄位」，例如「研究問題」「理論基礎」「研究方法」。</p></div>`];
  const seg = (k, L, name) => `<div class="seg" role="group" aria-label="${name}">${L.map(([v, n]) => `<button class="${TBV[k] === v ? 'on' : ''}" aria-pressed="${TBV[k] === v}" data-action="tb-view" data-k2="${k}" data-v="${v}" data-k="tbv-${k}${v}">${n}</button>`).join('')}</div>`;
  h += `<div class="tb-bar"><div id="tbStat" data-v="${pidE}"></div><label class="tb-find">${icon('search')}<input id="tbQ2" type="search" data-k="tbQ2" value="${esc(ui.tbQ2 || '')}" placeholder="在表格裡找" aria-label="在表格裡找"></label><span class="spacer"></span>
    <select class="field tb-sort" data-input="tb-sort" aria-label="排序">${[['apa', '依作者排序'], ['new', '年份新到舊'], ['todo', '沒填完的在前']].map(([v, n]) => `<option value="${v}" ${TBV.sort === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
    ${TBV.view === 'table' ? seg('w', [['s', '窄'], ['m', '中'], ['l', '寬']], '欄位寬度') : ''}${seg('view', [['table', '表格'], ['card', '卡片']], '顯示方式')}</div>`;
  const cell = (a, c) => `<div class="tb-cell"><div class="mx-c" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(c.n)}" data-tb="${pidE}" data-id="${esc(a.id)}" data-k2="${esc(c.k)}">${tbCellHtml(tbCell(tb, a.id, c.k))}</div><button class="tb-fill" data-action="tb-fill" data-v="${pidE}" data-id="${esc(a.id)}" data-k2="${esc(c.k)}" aria-label="從重點或引用句子挑選" title="從重點或引用句子挑選">${icon('quote')}</button></div>`;
  const who = a => `${a.review ? recordBadge(a) : ''}<div class="tb-who"><span class="tb-ring sm" data-tbp="${esc(a.id)}"></span><b>${esc(zhAuthor(a))}（${esc(a.y || 'n.d.')}）</b></div><a class="tb-title" href="#/article/${esc(a.id)}">${esc(mainTitle(a))}</a><small class="tb-j"><span class="jn" translate="no">${esc(a.j)}</span></small>${hasPdf(a.id) ? `<a class="act" href="#/read/${esc(a.id)}">${icon('read')}閱讀</a>` : ''}`;
  const colBtn = c => `<button class="tb-colbtn" data-action="tb-col" data-v="${pidE}" data-k2="${esc(c.k)}" title="改名、移動或刪除"><i class="tb-h${c.h}"></i><b class="tb-cn"${/^(研究目的|研究方法|主要發現|研究限制)$/.test(c.n) ? "" : " data-noi18n"}>${esc(c.n)}</b><span>⋯</span></button>`;
  h += TBV.view === 'card'
    ? `<div class="tb-cards">${rows.map(a => `<article class="tb-card" data-tbr><header>${who(a)}</header>${tb.cols.map(c => `<section>${colBtn(c)}${cell(a, c)}</section>`).join('')}</article>`).join('')}</div>`
    : `<div class="mx-wrap tb-wrap"><table class="mx tb-t w-${TBV.w}"><thead><tr><th class="mx-who">文獻</th>${tb.cols.map(c => `<th class="tb-th tb-b${c.h}">${colBtn(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(a => `<tr data-tbr><td class="mx-who">${who(a)}</td>${tb.cols.map(c => `<td>${cell(a, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  h += `<p class="muted" id="tbNone" hidden>表格裡找不到這個字。</p>
  <p class="notice mt">${icon('info')}<span>點格子就能打字。按格子右上角的引號，可以放進這篇畫過的重點和引用句子。整理表存在你的帳號${isTeam(p) ? '（共用專案的整理表目前只有自己看得到，組員各有一份）' : ''}，會跟著登入同步。</span></p>`;
  setTimeout(() => { tbStat(pid); if (ui.tbQ2) tbFilter(); }, 0);
  return [p.name, h];
}
function tbExportSheet(pid) {
  const o = (act, ic, n, d) => `<button class="opt" data-action="${act}" data-v="${esc(pid)}">${icon(ic)}<div><b>${n}</b><small style="display:block">${d}</small></div></button>`;
  openSheet(`<h3>匯出整理表</h3><p class="lead">目前表格裡的文獻都會放進去。</p><div class="opt-list">${o('tb-copy', 'copy', '複製表格', '可以直接貼到文書軟體，會保留格線')}${o('tb-xls', 'download', '下載 Excel', '存成檔案，方便繼續整理')}${o('brief', 'note', '會議整理稿', '挑一段時間的筆記，整理成開會要用的文字')}</div>`);
}
function tbColSheet(pid, k) {
  const tb = tblOf(pid); const i = tb.cols.findIndex(c => c.k === k); const c = tb.cols[i];
  openSheet(`<h3>${c ? '欄位設定' : '新增欄位'}</h3><p class="lead">${c ? '' : '例如：研究問題、理論基礎、自變數、依變數、研究場域、我的評論。'}</p>
  <form class="vstack" data-form="tb-col" data-v="${esc(pid)}" ${c ? `data-k2="${esc(k)}"` : ''}><input class="field" name="name" maxlength="30" placeholder="欄位名稱" value="${c ? esc(c.n) : ''}" required>
    <div class="sheet-actions">${c ? `<button class="btn plain" type="button" data-action="tb-colmv" data-v="${esc(pid)}" data-k2="${esc(k)}" data-id="-1" ${i === 0 ? 'disabled' : ''}>← 左移</button><button class="btn plain" type="button" data-action="tb-colmv" data-v="${esc(pid)}" data-k2="${esc(k)}" data-id="1" ${i === tb.cols.length - 1 ? 'disabled' : ''}>右移 →</button><button class="btn danger" type="button" data-action="tb-coldel" data-v="${esc(pid)}" data-k2="${esc(k)}">${icon('trash')}刪除欄位</button>` : ''}<span class="spacer"></span><button class="btn" type="submit">${c ? '儲存' : '新增'}</button></div></form>`);
  setTimeout(() => { const el = $('#sheet input[name=name]'); el && el.focus(); }, 40);
}
function tbSources(aid) {
  const out = [];
  hlsOf(aid).forEach(x => out.push({ text: x.text, zh: x.zh, p: x.p, kind: '重點' + (x.note ? `・備註：${x.note}` : '') }));
  allProj().forEach(p => (p.quotes || []).filter(q => q.aid === aid).forEach(q => { if (!out.some(o => o.text === q.text)) out.push({ text: q.text, zh: q.zh, p: q.p, kind: '引用句子' }); }));
  const n = (entry(aid) || {}).note; if (n) out.push({ text: n, kind: '我的筆記', mine: true });
  return out;
}
function tbFillSheet(pid, aid, k) {
  const a = BYID.get(aid); const tb = tblOf(pid); const col = tb.cols.find(c => c.k === k); const src = tbSources(aid); ui.tbFill = { pid, aid, k, src };
  openSheet(`<h3>放進「${esc(col ? col.n : '')}」</h3><p class="lead">${esc(zhAuthor(a))}（${esc(a.y || 'n.d.')}）・從這篇畫過的重點、引用句子和筆記挑選</p>
  ${src.length ? `<div class="opt-list">${src.map((s, i) => `<div class="opt tb-src"><div style="min-width:0;flex:1"><small class="muted">${esc(s.kind)}${s.p ? `・第 ${s.p} 頁` : ''}</small><p ${s.mine ? '' : 'lang="en"'}>${esc(s.text)}</p>${s.zh ? `<p class="zh">${esc(s.zh)}</p>` : ''}</div><div class="vstack"><button class="btn soft" data-action="tb-put" data-v="${i}" data-k2="en">${s.mine ? '放進去' : '放原句'}</button>${s.zh ? `<button class="btn plain" data-action="tb-put" data-v="${i}" data-k2="zh">放中文</button>` : ''}</div></div>`).join('')}</div>`
    : `<div class="empty"><h4>這篇還沒有重點或引用句子</h4><p>${hasPdf(aid) ? `<a href="#/read/${esc(aid)}">打開閱讀器</a>，框選句子後按「整理表」就能放進來。` : '可以直接在格子裡打字。'}</p></div>`}
  <p class="small muted mt">放原句會自動加上頁碼（PDF 頁數，期刊頁碼可能不同，請人工確認）。</p>`);
}
const tbText = (s, lang) => lang === 'zh' ? `${s.zh}${s.p ? `（p. ${s.p}）` : ''}` : s.mine ? s.text : `“${s.text}”${s.p ? ` (p. ${s.p})` : ''}`;
function tbReaderSheet(q) {
  ui.tbQ = q; const a = BYID.get(q.aid);
  const ps = allProj().slice().sort((x, y) => (y.items[q.aid] !== undefined) - (x.items[q.aid] !== undefined));
  const cur = ui.tbPj && projById(ui.tbPj) ? ui.tbPj : (ps[0] && ps[0].id);
  if (!q.zh && !q.trying) { q.trying = true; translate(q.text).then(z => { q.zh = z; if (ui.tbQ === q && !$('#sheetWrap').hidden && $('#sheet [data-form="tb-reader"]')) tbReaderSheet(q); }).catch(() => {}); }
  if (!ps.length) return openSheet(`<h3>放進整理表</h3><p class="lead">還沒有專案。整理表是放在專案裡的，先建立一個專案。</p><form class="hstack" data-form="tb-newpj"><input class="field" name="name" maxlength="60" placeholder="新專案名稱" style="flex:1"><button class="btn" type="submit">${icon('plus')}建立</button></form>`);
  const tb = tblOf(cur);
  openSheet(`<h3>放進整理表</h3><p class="lead" lang="en">“${esc(q.text.length > 220 ? q.text.slice(0, 217) + '…' : q.text)}”</p>
  <form class="vstack" data-form="tb-reader">
    <label class="small muted">專案</label><select class="field" name="pj" data-input="tb-pj">${ps.map(p => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}${p.items[q.aid] === undefined ? '（會把這篇加進專案）' : ''}</option>`).join('')}</select>
    <label class="small muted">欄位</label><select class="field" name="col">${tb.cols.map(c => `<option value="${esc(c.k)}">${esc(c.n)}</option>`).join('')}<option value="__new">＋ 新增欄位…</option></select>
    <input class="field" name="newcol" maxlength="30" placeholder="新欄位名稱（選「新增欄位」時填）">
    <div class="seg" style="align-self:flex-start"><label><input type="radio" name="lang" value="en" checked> 放原句</label><label><input type="radio" name="lang" value="zh" ${q.zh ? '' : 'disabled'}> 放中文${q.zh ? '' : '（翻譯中）'}</label></div>
    <div class="sheet-actions"><button class="btn soft" type="button" data-action="close-sheet">取消</button><button class="btn" type="submit">${icon('grid')}放進去</button></div></form>`);
}
function tbExportRows(pid) { const tb = tblOf(pid); return tbRows(pid).map(a => [`${zhAuthor(a)}（${a.y || 'n.d.'}）`, mainTitle(a)].concat(tb.cols.map(c => tbCell(tb, a.id, c.k)))); }
function tbTable(pid, forXls) {
  const tb = tblOf(pid); const head = ['文獻', '標題'].concat(tb.cols.map(c => c.n));
  const td = v => `<td style="border:1px solid #000;padding:4px;vertical-align:top;font-size:10pt${forXls ? ';mso-number-format:\'\\@\'' : ''}">${esc(v).replace(/\n/g, '<br>')}</td>`;
  return `<table style="border-collapse:collapse;font-family:'Times New Roman','標楷體';"><tr>${head.map(x => `<th style="border:1px solid #000;padding:4px;font-size:10pt">${esc(x)}</th>`).join('')}</tr>${tbExportRows(pid).map(r => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;
}
document.addEventListener('focusout', ev => {
  const c = ev.target.closest && ev.target.closest('[data-tb]'); if (!c) return;
  const tb = tblOf(c.dataset.tb); const v = c.innerText.replace(/\n{3,}/g, '\n\n').trim(); const cell = (tb.cells[c.dataset.id] ||= {});
  if ((cell[c.dataset.k2] || '') === v) return; if (v) cell[c.dataset.k2] = v; else delete cell[c.dataset.k2]; (tb.changed ||= {})[c.dataset.id]=Date.now(); tbTouch(tb); c.innerHTML = tbCellHtml(v);
});

/* ================= 匯入電腦裡的 PDF ================= */
function importSheet(pid) {
  const p = pid && projById(pid);
  openSheet(`<h3>匯入 PDF</h3><p class="lead">把已經下載好的論文放進${p ? `專案「${esc(p.name)}」和` : ''}書庫。可以一次選很多個。</p>
  <label class="drop big" data-drop="__new" ${p ? `data-pid="${esc(pid)}"` : ''}>${icon('upload')}<br><b>把 PDF 拖到這裡，或點此選擇檔案</b><br><small>會自動找出 DOI，向 OpenAlex／CrossRef 查標題、作者、期刊、年份</small>
    <input type="file" accept="application/pdf,.pdf" multiple data-input="pdf-new" ${p ? `data-pid="${esc(pid)}"` : ''} hidden></label>
  <p class="notice mt">${icon('info')}<span>找不到 DOI 的檔案，會先用 PDF 內的標題或檔名建立，並標示「書目待確認」，請到文獻頁按「編輯書目」核對。PDF 只存在這台電腦的瀏覽器，不會上傳。</span></p>`);
}
async function pdfMeta(file) {
  const lib = await ensurePdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let info = {}; try { info = (await pdf.getMetadata()).info || {}; } catch {}
  let text = '';
  for (let i = 1; i <= Math.min(2, pdf.numPages); i++) { const tc = await (await pdf.getPage(i)).getTextContent(); text += tc.items.map(x => x.str).join(' ') + '\n'; }
  pdf.destroy();
  const blob = [info.Subject, info.Keywords, text].filter(Boolean).join(' ');
  const d = blob.match(/\b10\.\d{4,9}\/[^\s"<>,;]+/); const ax = blob.match(/arXiv:\s?(\d{4}\.\d{4,5})/i);
  return { doi: d ? d[0].replace(/[.)\]]+$/, '') : ax ? '10.48550/arXiv.' + ax[1] : null, title: String(info.Title || '').trim(), author: String(info.Author || '').trim() };
}
const fileTitle = n => n.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
async function importNewPdfs(files, pid) {
  files = [...(files || [])]; if (!files.length) return;
  closeSheet(); let ok = 0, chk = 0, bad = 0, last = null;
  for (let i = 0; i < files.length; i++) {
    const f = files[i]; toast(`匯入中 ${i + 1}／${files.length}：${f.name}`, 120000);
    try {
      if (!(await isPdfBlob(f))) { bad++; continue; }
      let m = {}; try { m = await pdfMeta(f); } catch (e) { console.warn(e); }
      let o = null; if (m.doi) try { o = await lookupDoi(m.doi); } catch {}
      if (!o) {
        const goodT = m.title.length > 10 && !/^(untitled|microsoft word|document|paper|doi|\d)/i.test(m.title);
        o = { t: goodT ? m.title : fileTitle(f.name), au: m.author, doi: m.doi, needCheck: true }; chk++;
      }
      o.topic = 'PDF 匯入';
      let a = findExisting(o);
      if (!a) { a = makeCustom(o); a.chk = !!o.needCheck; S.custom.unshift(a); rebuildIndex(); }
      await storePdf(a.id, f, f.name);
      if (pid) projAdd(pid, a.id, ui.pjFor === pid ? ui.pjFolder : '');
      ok++; last = a;
    } catch (e) { console.error(e); bad++; }
  }
  saveState(); rebuildIndex();
  toast(`已匯入 ${ok} 篇${chk ? `（${chk} 篇書目待確認）` : ''}${bad ? `，${bad} 個檔案不是 PDF 或讀取失敗` : ''}`, 4500);
  if (ok === 1 && !pid) go('#/article/' + last.id); else render();
}

/* ================= 編輯自行加入的書目 ================= */
function metaSheet(id) {
  const a = S.custom.find(x => x.id === id); if (!a) return;
  const fld = (n, label, v, ph = '', type = 'text') => `<label class="fl"><span>${label}</span><input class="field" name="${n}" type="${type}" value="${esc(v ?? '')}" placeholder="${ph}"></label>`;
  openSheet(`<h3>編輯書目</h3><p class="lead">APA 引用會用這裡的資料。有 DOI 的話，按「用 DOI 補齊」最準。</p>
  <form class="form-grid" data-form="meta" data-id="${esc(id)}">
    <div class="hstack" style="grid-column:1/-1">${fld('doi', 'DOI', a.doi, '10.xxxx/xxxxx')}<button class="btn soft" type="button" data-action="meta-doi" data-id="${esc(id)}" style="align-self:flex-end">用 DOI 補齊</button></div>
    <div style="grid-column:1/-1">${fld('t', '英文標題', a.t)}</div>
    <div style="grid-column:1/-1">${fld('tz', '中文標題（選填）', a.tz)}</div>
    <div style="grid-column:1/-1">${fld('au', '作者（用逗號分隔，例如 Smith, J., Lee, K.）', a.au, 'Jane Smith, Kevin Lee')}</div>
    ${fld('y', '年份', a.y, '2025', 'number')}${fld('j', '期刊／來源', a.j === '未知來源' ? '' : a.j)}
    ${fld('v', '卷（期）', a.v, '12(3)')}${fld('p', '頁碼', a.p, '101–120')}
    <div class="sheet-actions" style="grid-column:1/-1"><button class="btn soft" type="button" data-action="close-sheet">取消</button><button class="btn" type="submit">儲存</button></div></form>`);
}
async function metaFromDoi(id, btn) {
  const inp = $('#sheet input[name=doi]'); const doi = (inp.value || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
  if (!/^10\.\d{4,9}\//.test(doi)) return toast('請輸入正確的 DOI（10.xxxx/…）');
  btn.disabled = true; btn.innerHTML = '<span class="spinner inline"></span> 查詢中…';
  try {
    const o = await lookupDoi(doi); if (!o) throw new Error('查不到這個 DOI');
    const a = S.custom.find(x => x.id === id);
    Object.assign(a, { t: o.t, au: o.au, y: o.y || null, j: o.j, ja: o.ja, v: o.v || null, p: o.p || null, doi: o.doi || doi, url: o.url || a.url, en: a.en || o.en || null, oa: a.oa || o.oa, cite: o.cite || 0, ver: true, chk: false, cat: a.cat === 'other' ? o.cat : a.cat });
    saveState(); rebuildIndex(); closeSheet(); render(); toast('已用 DOI 補齊書目');
  } catch (e) { btn.disabled = false; btn.textContent = '用 DOI 補齊'; toast(e.message + '，請確認網路與 DOI'); }
}

/* ================= 帳號選單 ================= */
function closeMenu() { const m = $('.menu-pop'); if (m) m.remove(); const c = $('#acctChip'); if (c) c.setAttribute('aria-expanded', 'false'); }
function acctMenu(anchor) {
  closeMenu();
  const m = me(); const r = anchor.getBoundingClientRect();
  const row = (act, ic, label, v = '', extra = '') => `<button role="menuitem" data-action="${act}" ${v ? `data-v="${v}"` : ''}>${icon(ic)}<span>${label}</span>${extra}</button>`;
  const el = document.createElement('div'); el.className = 'menu-pop'; el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="mp-mail">${m.guest ? '訪客模式・資料存在這台電腦' : esc(m.email || m.name)}</div>
    ${row('menu-go', 'gear', '設定', '#/account', '<kbd>Ctrl ,</kbd>')}
    ${row('rd-look', 'read', '閱讀外觀')}
    ${row('menu-lang', 'globe', '語言')}
    ${row('menu-help', 'help', '說明', '', '<span class="mp-chev">›</span>')}
    ${row('menu-go', 'refresh', '版本更新', '#/version', UPD.next && UPD.tell ? '<span class="mp-dot" aria-label="有新版本"></span>' : '')}
    ${row('menu-go', 'chat', '回報問題', '#/report')}
    ${AUTH.admin ? row('menu-go', 'chart', '管理後台', '#/admin') : ''}
    ${isStandalone() ? '' : `<hr>${row('menu-install', 'download', '取得 App（安裝到桌面或手機）')}`}
    <hr>${m.guest ? row('menu-login', 'user', AUTH.enabled ? '登入／註冊' : '登入（尚未開啟）') : row('menu-logout', 'logout', '登出')}`;
  document.body.appendChild(el);
  const w = 272; el.style.width = w + 'px';
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  if (r.top > innerHeight / 2) el.style.bottom = (innerHeight - r.top + 8) + 'px'; else el.style.top = (r.bottom + 8) + 'px';
  anchor.setAttribute('aria-expanded', 'true');
  hydrateIcons(); const f = el.querySelector('button'); f && f.focus();
}
function langSheet() {
  openSheet(`<h3>語言與翻譯</h3><p class="lead">選擇網站介面的語言。中文以外的語言是機器翻譯，可能有不通順的地方。</p>
  <div class="opt-list lang-list" data-noi18n>${LANGS.map(([k, n, loc]) => `<button class="opt" data-action="set-lang" data-v="${k}" aria-pressed="${LANG === k}">${icon(LANG === k ? 'check' : 'globe')}<div><b>${n}</b></div></button>`).join('')}</div>
  <h4 class="mt">論文翻譯成</h4><p class="small muted">閱讀器、摘要和劃重點時，英文要翻成哪一種語言。</p>
  <select class="field" data-input="tr-to" data-noi18n>${LANGS.map(([k, n, loc]) => `<option value="${loc}" ${TR_TO() === loc ? 'selected' : ''}>${n}</option>`).join('')}</select>
  <label class="opt mt">${icon('translate')}<div style="flex:1"><b>翻譯引擎</b><small>Google 較準，但文字會送到 Google；瀏覽器內建不外傳，但不是每個瀏覽器都有</small></div>
    <select class="field" style="width:auto" data-input="tr-engine"><option value="google" ${S.tr !== 'builtin' ? 'selected' : ''}>Google 翻譯</option><option value="builtin" ${S.tr === 'builtin' ? 'selected' : ''}>瀏覽器內建</option></select></label>`);
}
document.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key === ',') { ev.preventDefault(); closeMenu(); go('#/account'); } });
window.addEventListener('resize', closeMenu);

/* ================= 研究興趣（影響為你推薦） ================= */
// [名稱, 找新論文的關鍵字, 找經典論文的標題條件]
const INTERESTS = [['人工智慧', 'artificial intelligence', '"artificial intelligence"'], ['生成式 AI', 'generative AI large language model', '"generative AI" OR "generative artificial intelligence" OR "large language models"'], ['機器學習', 'machine learning', '"machine learning"'], ['財務金融', 'finance financial', '"corporate finance" OR "asset pricing" OR "financial markets" OR "stock returns"'], ['金融科技', 'fintech', 'fintech OR "financial technology"'], ['行銷', 'marketing consumer', '"consumer behavior" OR "relationship marketing" OR "marketing strategy" OR "brand equity"'], ['電子商務', 'e-commerce online platform', '"e-commerce" OR "electronic commerce" OR "online shopping"'], ['供應鏈', 'supply chain', '"supply chain"'], ['醫療健康', 'healthcare health', '"health care" OR healthcare OR "digital health"'], ['教育學習', 'student learning higher education teaching', '"higher education" OR "online learning" OR "student learning" OR "blended learning"'], ['永續 ESG', 'sustainability ESG', 'ESG OR "corporate sustainability" OR "corporate social responsibility"'], ['資訊安全', 'cybersecurity privacy', 'cybersecurity OR "information security" OR "information privacy"'], ['區塊鏈', 'blockchain', 'blockchain'], ['創新管理', 'innovation management', '"innovation management" OR "open innovation" OR "absorptive capacity"'], ['人機互動', 'human-computer interaction', '"human-computer interaction" OR "human-AI interaction" OR "technology acceptance"'], ['組織管理', 'organization management', '"organizational learning" OR "organizational change" OR "organizational culture"'], ['決策科學', 'decision making', '"decision making" OR "decision support"'], ['創業', 'entrepreneurship startup', 'entrepreneurship OR entrepreneurial']];
const prefOf = () => (S.pref ||= { cats: [], kw: [], done: false });
function interestHtml() {
  const p = prefOf(); const has = k => p.kw.some(x => x.zh === k);
  const custom = p.kw.filter(x => !INTERESTS.some(i => i[0] === x.zh));
  return !isOpen() ? intRest() : `<div class="int-group"><small>網站現有分類</small><div class="suggest">${Object.entries(CATS).map(([k, c]) => `<button class="pill ${p.cats.includes(k) ? 'on' : ''}" data-action="int-cat" data-v="${k}" aria-pressed="${p.cats.includes(k)}"><span class="nav-dot" style="--tone:${c.tone}"></span>${esc(c.name)}</button>`).join('')}</div></div>` + intRest();
  function intRest() { return `<div class="int-group"><small>研究方向</small><div class="suggest">${INTERESTS.map(([zh]) => `<button class="pill ${has(zh) ? 'on' : ''}" data-action="int-kw" data-v="${esc(zh)}" aria-pressed="${has(zh)}">${esc(zh)}</button>`).join('')}</div></div>
  <div class="int-group"><small>自己的關鍵字（中英文都可以，中文會自動翻成英文去找論文）</small>
    ${custom.length ? `<div class="suggest">${custom.map(x => `<span class="pill on">${esc(x.zh)}${x.en && x.en !== x.zh ? ` <span class="muted-on">${esc(x.en)}</span>` : ''}<button data-action="int-del" data-v="${esc(x.zh)}" aria-label="移除 ${esc(x.zh)}">×</button></span>`).join('')}</div>` : ''}
    <form class="hstack mt" data-form="int-add"><input class="field" name="kw" maxlength="40" placeholder="例如：ESG 揭露、供應鏈韌性、robo-advisor" style="flex:1"><button class="btn soft" type="submit">${icon('plus')}加入</button></form></div>`; }
}
function refreshInterest() { document.querySelectorAll('.int-box').forEach(b => { b.innerHTML = interestHtml(); }); hydrateIcons(); ui.rec = null; }
function interestSheet() {
  openSheet(`<h3>你的研究興趣</h3><p class="lead">選幾個方向，「為你推薦」會優先挑相關的論文，並每天上網找這些方向的新論文。之後可在「我的帳號」修改。</p>
  <div class="int-box">${interestHtml()}</div><div class="sheet-actions"><button class="btn" data-action="int-done">完成</button></div>`);
}
async function trToEn(text) {
  try {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=' + encodeURIComponent(text));
    if (!r.ok) throw new Error('翻譯服務回應 ' + r.status);
    const d = await r.json(); return (d[0] || []).map(x => x[0]).join('').trim();
  } catch { return (await memoryTr(text, 'zh-TW|en')).trim(); }
}
async function addInterestKw(raw) {
  const zh = raw.trim().slice(0, 40); if (!zh) return; const p = prefOf();
  if (p.kw.some(x => x.zh === zh)) return toast('已經加過了');
  let en = zh;
  if (/[一-鿿]/.test(zh)) { try { en = await trToEn(zh); } catch { en = ''; } }
  p.kw.push({ zh, en }); p.done = true; p.updated = Date.now(); saveState(); refreshInterest();
  if (!en) toast('翻譯失敗，這個關鍵字只會比對中文', 3500);
}
// 每個興趣關鍵字拆成比對用的詞
function interestToks() {
  const p = prefOf();
  return p.kw.map(k => {
    const toks = new Set();
    (String(k.en || '').toLowerCase().match(/[a-z][a-z-]{2,}/g) || []).forEach(w => { if (!STOP.has(w)) toks.add(w.replace(/(ies|es|s)$/, '')); });
    String(k.zh || '').replace(/[^一-鿿]/g, ' ').split(/\s+/).forEach(seg => { for (let i = 0; i < seg.length - 1; i++) toks.add(seg.slice(i, i + 2)); });
    return { zh: k.zh, toks: [...toks] };
  }).filter(x => x.toks.length);
}
function interestScore(a, kwT) {
  const p = prefOf(); const v = VEC && VEC.get(String(a.id)); let s = 0, why = '';
  if (p.cats.includes(a.cat)) { s += .1; why = (CATS[a.cat] || CATS.other).name; }
  if (v) kwT.forEach(k => { let m = 0; k.toks.forEach(t => { const x = v.get(t); if (x) m += x; }); m /= Math.sqrt(k.toks.length); if (m > .02) { s += m * .9; if (!why || m > .08) why = k.zh; } });
  return [s, why];
}
/* ---------- 線上推薦：依收藏、最近新論文、經典論文 ----------
 * 查詢結果存在這台裝置（IndexedDB），同一天重開不會再用掉 OpenAlex 的額度。 */
const REC = {
  saved: { n: '依你收藏的文獻推薦', sub: '從你收藏、評分和寫筆記的文獻，找出主題相近或共同引用的論文' },
  live: { n: '最近的新論文', sub: '依你的研究方向，每天更新' },
  classic: { n: '經典論文', sub: '標題符合你的研究方向，被引用次數最多的論文' },
};
const REC_SKIP = /^(dissertation|conference-abstract|paratext|erratum|retraction|dataset|peer-review|grant|supplementary-materials|letter|other)$/;
const recKey = a => doiKey(a) ? 'd:' + doiKey(a) : 't:' + textKey(a.t);
async function oaWorks(params) {
  const r = await fetch('https://api.openalex.org/works?' + new URLSearchParams(params), { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(String(r.status));
  return ((await r.json()).results || []).filter(w => (w.display_name || w.title) && !w.is_retracted && !REC_SKIP.test(w.type));
}
async function recCache(key, days, make) {
  const k = 'rec1|' + key; let c = null; try { c = await DB.get('tr', k); } catch {}
  if (c && Date.now() - c.at < days * 864e5) return c.list;
  try { const list = await make(); DB.put('tr', k, { at: Date.now(), list }).catch(() => {}); return list; }
  catch (e) { if (c) return c.list; throw e; }   // 查不到時先用上次的結果
}
const recKws = () => prefOf().kw.filter(k => k.en).slice(0, 5).map(k => ({ zh: k.zh, en: (INTERESTS.find(i => i[0] === k.zh) || [])[1] || k.en }));
function recSeeds() {
  return Object.entries(S.lib).map(([id, e]) => ({ a: BYID.get(id), w: seedWeight(e), u: (e && e.updated) || 0 }))
    .filter(x => x.w > 0 && x.a && /^10\.\d/.test(doiKey(x.a))).sort((x, y) => y.w - x.w || y.u - x.u).slice(0, 6);
}
// 依收藏：每篇的「相關論文」，加上被兩篇以上收藏共同引用的文獻
async function recSaved(seeds) {
  const res = await Promise.allSettled(seeds.map(async s => {
    const r = await fetch('https://api.openalex.org/works/doi:' + encodeURI(doiKey(s.a)) + '?select=id,related_works,referenced_works', { signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return null; if (!r.ok) throw new Error(String(r.status));
    return { ...s, d: await r.json() };
  }));
  const got = res.filter(x => x.status === 'fulfilled' && x.value).map(x => x.value);
  if (!got.length) { const bad = res.find(x => x.status === 'rejected'); if (bad) throw bad.reason; return []; }
  const own = new Set(got.map(s => s.d.id)), M = new Map(), refs = new Map(); let rel = 0;
  const at = id => M.get(id) || M.set(id, { s: 0, t: '', n: 0, ref: false }).get(id);
  const put = (id, w, s, ref) => { const m = at(id); m.s += w; if (!m.t) { m.t = mainTitle(s.a); m.ref = ref; } };
  got.forEach(s => {
    (s.d.related_works || []).forEach(id => { if (!own.has(id)) { rel++; put(id, s.w, s, false); } });
    new Set(s.d.referenced_works || []).forEach(id => { if (!own.has(id)) refs.set(id, (refs.get(id) || []).concat(s)); });
  });
  refs.forEach((ss, id) => { if (ss.length > 1) { const m = at(id); m.n = ss.length; m.s += ss.reduce((x, s) => x + s.w, 0) * .8; } });
  if (rel < 6) got.forEach(s => (s.d.referenced_works || []).slice(0, 30).forEach(id => { if (!own.has(id) && !M.has(id)) put(id, .2, s, true); }));
  const ids = [...M].sort((x, y) => y[1].s - x[1].s).slice(0, 80).map(x => x[0]); if (!ids.length) return [];
  const ws = await oaWorks({ filter: 'openalex:' + ids.map(x => x.split('/').pop()).join('|'), 'per-page': '100' });
  const all = ws.filter(w => M.has(w.id)).map(w => { const m = M.get(w.id); return { sc: m.s + Math.log10((w.cited_by_count || 0) + 1) * .3, a: { ...fromOpenAlex(w), why: m.n ? { n: m.n } : { t: m.t, ref: m.ref } } }; })
    .sort((x, y) => y.sc - x.sc).map(x => x.a);
  const near = all.filter(x => !x.why.n), both = all.filter(x => x.why.n), out = [];   // 主題相近與共同引用輪流排
  for (let i = 0; i < 15; i++) out.push(...[near[i], both[i]].filter(Boolean));
  return out;
}
async function recLive(k) {
  const since = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const flt = `from_publication_date:${since},type:article,has_abstract:true,primary_location.source.type:journal`;
  try { return (await oaWorks({ search: k.en, filter: flt, 'per-page': '12' })).map(fromOpenAlex); }
  catch (e) { // CrossRef 一次只接受一個查詢，所以排隊補查
    const run = () => crossSearch(k.en, { cr: ['from-pub-date:' + since, 'type:journal-article'], oa: flt, strict: true, rows: 30 });
    return (recLive.q = (recLive.q || Promise.resolve()).then(run, run)).then(l => l.slice(0, 12));
  }
}
async function recClassic(k) {
  const words = String(k.en).replace(/[^\p{L}\p{N}\s-]+/gu, ' ').trim().split(/\s+/).filter(Boolean); if (!words.length) return [];
  const preset = (INTERESTS.find(i => i[0] === k.zh) || [])[2];
  const ask = f => oaWorks({ filter: f + ',type:article|review,is_retracted:false', sort: 'cited_by_count:desc', 'per-page': '12' });
  let ws = await ask('title.search:' + (preset || `"${words.join(' ')}"`));
  if (!preset && ws.length < 5 && words.length > 1) { const more = await ask('title_and_abstract.search:' + words.join(' ')); ws = ws.concat(more.filter(w => !ws.some(x => x.id === w.id))); }
  return ws.map(fromOpenAlex);
}
const recReady = kind => kind === 'saved' ? recSeeds().length : recKws().length;
async function loadRec(kind) {
  if (prefOf().live === false || !recReady(kind)) return;
  const R = ui.rec ||= {}, seeds = kind === 'saved' ? recSeeds() : null, kws = recKws();
  const key = seeds ? seeds.map(s => doiKey(s.a)).join('|') : kws.map(k => k.en).join('|');
  if (R[kind] && (R[kind].key === key || (seeds && !ui.recNew))) return;   // 正在瀏覽時收藏，清單先不要跳動
  const L = R[kind] = { key, loading: true, items: [], err: '' };
  let lists = [];
  if (seeds) { try { lists = [await recCache('s|' + key, 1, () => recSaved(seeds))]; } catch (e) { L.err = e.message; } }
  else {
    const res = await Promise.allSettled(kws.map(k => recCache(kind + '|' + (kind === 'classic' ? k.zh + '|' : '') + k.en, kind === 'live' ? 1 : 14, () => (kind === 'live' ? recLive : recClassic)(k)).then(l => l.map(a => ({ ...a, why: { kw: k.zh } })))));
    lists = res.map(x => x.status === 'fulfilled' ? x.value : []); const bad = res.find(x => x.status === 'rejected'); if (bad) L.err = bad.reason.message || 'x';
  }
  const seen = new Set(), items = [];
  for (let i = 0; i < 30; i++) lists.forEach(l => {
    const a = l[i]; if (!a) return; const k = recKey(a), t = textKey(a.t); if (seen.has(k) || seen.has(t)) return; seen.add(k); seen.add(t);
    const ex = findExisting(a); if (ex && (entry(ex.id) || {}).saved) return;
    items.push({ ...a, cat: guessCat(a.t + ' ' + (a.en || '')), topic: 'OpenAlex' });
  });
  L.items = items; await enrich(items.slice(0, 24)); L.loading = false;
  updateRecs(); recTitles();
}
/* 每區目前顯示的論文：略過「不感興趣」和前面區塊已經出現的 */
function recShown() {
  const seen = new Set(), out = {};
  for (const kind in REC) {
    const L = (ui.rec || {})[kind]; out[kind] = { list: [], more: false }; if (!L) continue;
    const ok = L.items.map((a, i) => ({ a, i })).filter(x => { const k = recKey(x.a); return !(S.hide || {})[k] && !seen.has(k); });
    out[kind] = { list: ok.slice(0, L.more ? 15 : 5), more: !L.more && ok.length > 5 }; out[kind].list.forEach(x => seen.add(recKey(x.a)));
  }
  return out;
}
async function recTitles() {
  if (S.tr === 'builtin' || LANG === 'en') return;
  const todo = Object.values(recShown()).flatMap(x => x.list.map(y => y.a)).filter(a => !a.tz && !a.trying); if (!todo.length) return;
  await Promise.all(todo.map(a => { a.trying = true; return translate(a.t).then(z => { if (z && z !== a.t) a.tz = z; }).catch(() => {}); }));
  updateRecs();
}
const recWhy = w => w.kw ? `符合你的興趣：<b>${esc(w.kw)}</b>` : w.n ? `被你收藏的文獻共同引用：${w.n} 篇` : `${w.ref ? '收藏的文獻引用了它：' : '與收藏的文獻相關：'}<b data-noi18n>${esc(w.t)}</b>`;
function recsHtml() {
  if (prefOf().live === false) return `<p class="notice mt">${icon('info')}<span>你已關閉線上推薦，可以到設定重新開啟。</span></p>`;
  const shown = recShown();
  return Object.keys(REC).map(kind => {
    const L = (ui.rec || {})[kind], x = shown[kind]; let body;
    if (!recReady(kind) && !(L && L.items.length)) body = kind === 'saved' ? '<p class="muted">搜尋並收藏幾篇論文，這裡就會推薦相關文獻。</p>' : kind === 'live' ? '<p class="muted">選好研究興趣，這裡就會推薦新論文和經典論文。</p>' : '';
    else if (!L || L.loading) body = '<div class="spinner"></div>';
    else if (!x.list.length) body = `<p class="muted">${L.err === '429' ? '今天的查詢額度已用完，請明天再看。' : L.err ? '暫時連不上論文資料庫，請稍後再試。' : '目前沒有找到合適的論文，試試調整研究興趣。'}</p>`;
    else body = `<div class="list">${x.list.map(({ a, i }) => recItem(kind, a, i)).join('')}</div>${x.more ? `<button class="btn soft mt" data-action="rec-more" data-v="${kind}">顯示更多</button>` : ''}`;
    return body && `<section class="section">${secHead(REC[kind].n, REC[kind].sub)}${body}</section>`;
  }).join('');
}
function recItem(kind, a, i) {
  const ex = findExisting(a);
  return `<div class="item">${cover(a, 'md', false)}<div class="item-main"><span class="item-title" data-noi18n>${esc(a.tz || a.t)}</span>${a.tz ? `<div class="item-en" lang="en">${esc(a.t)}</div>` : ''}
    <div class="item-meta"><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || '—'}${a.au ? ' · ' + esc(shortAu(a.au)) : ''}</div>
    <div class="item-why">${icon('lightbulb')}<span>${recWhy(a.why)}</span></div>
    <div class="item-acts">${kind === 'live' ? '<span class="badge warm">最新</span>' : ''}${a.pdf ? '<span class="badge">免費 PDF</span>' : ''}${a.cite ? `<span class="txt">${a.cite.toLocaleString()} 次引用</span>` : ''}${a.tz ? '<span class="txt">中文標題為機器翻譯</span>' : ''}${a.doi ? `<a class="act" href="https://doi.org/${esc(a.doi)}" target="_blank" rel="noopener noreferrer">${icon('external')}DOI</a>` : ''}${libBtn(a, 'act')}<button class="act" data-action="rec-hide" data-v="${kind}|${i}">${icon('x')}不感興趣</button></div></div>
    <div class="item-side" style="display:flex">${ex ? `<a class="get on" href="#/article/${esc(ex.id)}">開啟</a>` : `<button class="get" data-action="rec-add" data-v="${kind}|${i}">收藏</button>`}</div></div>`;
}
const recAt = v => { const [k, i] = String(v).split('|'); return (((ui.rec || {})[k] || {}).items || [])[+i]; };
function updateRecs() { const el = $('#recs'); if (!el) return; el.innerHTML = recsHtml(); hydrateIcons(); }

/* ================= 閱讀外觀 ================= */
const RDTHEMES = { white: { n: '白色', bg: '#ffffff', fg: '#1d1d1f', page: '#f2f2f5' }, paper: { n: '米白紙張', bg: '#fbf7ee', fg: '#2b2620', page: '#ece6d8' }, sepia: { n: '復古', bg: '#f3e9d2', fg: '#5b4636', page: '#e3d5b8' }, green: { n: '護眼', bg: '#e4eedc', fg: '#22311d', page: '#d0dfc6' }, blue: { n: '淡藍', bg: '#eaf1fa', fg: '#1c2a3b', page: '#d7e3f2' }, dark: { n: '夜間', bg: '#1f1f22', fg: '#e3e3e6', page: '#0e0e10' } };
const RDFONTS = { serif: { n: '明體', en: 'Charter, Georgia, "Times New Roman", serif', zh: '"Noto Serif TC", "PMingLiU", "MingLiU", "Songti TC", serif' }, sans: { n: '黑體', en: 'system-ui, -apple-system, "Segoe UI", sans-serif', zh: '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif' }, kai: { n: '楷體', en: 'Georgia, "Times New Roman", serif', zh: '"BiauKai", "DFKai-SB", "Kaiti TC", "KaiTi", serif' } };
const rdpOf = () => (S.rdp ||= { theme: 'white', font: 'serif', size: 16, lh: 1.8 });
function applyRdp() {
  const p = rdpOf(); const t = RDTHEMES[p.theme] || RDTHEMES.white; const f = RDFONTS[p.font] || RDFONTS.serif; const r = document.documentElement.style;
  r.setProperty('--rd-bg', t.bg); r.setProperty('--rd-fg', t.fg); r.setProperty('--rd-page', t.page);
  r.setProperty('--rd-en', f.en); r.setProperty('--rd-zh', f.zh); r.setProperty('--rd-fs', p.size + 'px'); r.setProperty('--rd-lh', p.lh);
  document.documentElement.dataset.rdt = p.theme;
}
function rdpHtml() {
  const p = rdpOf();
  return `<div class="rdp-row"><small>主題顏色</small><div class="rdp-themes">${Object.entries(RDTHEMES).map(([k, t]) => `<button class="${p.theme === k ? 'on' : ''}" data-action="rdp" data-f="theme" data-v="${k}" aria-pressed="${p.theme === k}" style="background:${t.bg};color:${t.fg}"><b>Aa</b><small>${t.n}</small></button>`).join('')}</div></div>
  <div class="rdp-row"><small>字體</small><div class="seg">${Object.entries(RDFONTS).map(([k, f]) => `<button class="${p.font === k ? 'on' : ''}" data-action="rdp" data-f="font" data-v="${k}" style="font-family:${f.zh.replace(/"/g, "'")}">${f.n}</button>`).join('')}</div></div>
  <div class="rdp-row"><small>字的大小</small><div class="hstack"><button class="icon-btn rdp-step" data-action="rdp" data-f="size" data-v="-1" aria-label="字變小">A−</button><b class="rdp-size">${p.size}</b><button class="icon-btn rdp-step" data-action="rdp" data-f="size" data-v="1" aria-label="字變大">A+</button></div></div>
  <div class="rdp-row"><small>行距</small><div class="seg">${[[1.6, '緊湊'], [1.8, '標準'], [2.1, '寬鬆']].map(([v, n]) => `<button class="${p.lh === v ? 'on' : ''}" data-action="rdp" data-f="lh" data-v="${v}">${n}</button>`).join('')}</div></div>
  <div class="rdp-preview"><div class="para"><div class="en" lang="en">Generative AI <mark class="hl hl-y">reshapes how researchers search</mark>, read and organize the literature.</div><div class="zh">生成式 AI 正在改變研究者<mark class="hl hl-g">搜尋、閱讀與整理文獻</mark>的方式。</div></div></div>`;
}
function rdLookSheet() { openSheet(`<h3>閱讀外觀</h3><p class="lead">套用在「中英對照」與「只看中文」。「護眼」用柔和綠底並降低原文頁面亮度；「夜間」會把原文頁面反白。</p><div class="rdp-box">${rdpHtml()}</div>`); }

/* ================= 使用說明 ================= */
function guideData() {
  const G = [
    ['開始使用', [
      ['登入與帳號', '左下角按頭像 →「登入／註冊」，可用 Google 或 Email。登入後收藏、筆記、重點、專案和偏好會同步到帳號，換電腦也看得到。不登入也能用，資料只存在這台電腦。'],
      ['個人資料與頭像', '「設定 → 個人資料」可以改名稱；按「編輯頭像」選角色、底色和配件，按「套用」才會存起來。'],
      ['研究興趣', '在首頁按「選擇研究興趣」，或在「設定 → 研究興趣」選網站分類、研究方向，或自己輸入關鍵字（中文會自動翻成英文）。會影響「為你推薦」與每天找的新論文。'],
    ]],
    ['找文獻', [
      ['今日', '可直接搜尋，繼續閱讀或回到專案。下方可瀏覽精選專題與熱門主題。'],
      ['為你推薦', '分成三區：依你收藏的文獻推薦、最近的新論文、經典論文，每篇都會寫推薦原因。按「不感興趣」可移除。'],
      ['排行榜', '從「今日」頁的「排行榜 → 查看全部」進入。熱門、高引用、最新與每週一自動更新的本週推薦，可依分類篩選。'],
      ['分類', '依研究主題瀏覽，也可以依研究方法、期刊找。'],
      ['搜尋', '搜尋網站內的文獻，可依分類、年份、期刊、免費全文、有 PDF、未讀篩選與排序。快捷鍵 <kbd>/</kbd> 開搜尋頁，<kbd>Ctrl K</kbd> 在任何頁面快速搜尋與跳頁。'],
      ['搜尋學術資料庫', '連到 OpenAlex（收錄超過兩億篇論文），可以直接輸入中文，系統先翻成英文再查（機器翻譯，請人工確認），按 Enter 搜尋。可以設定年份、期刊、研究方法、文獻類型、被引用次數，或只看免費全文。'],
      ['搜尋文獻：本站收錄／學術資料庫', '「搜尋文獻」上方可切換：「本站收錄」只找網站收錄的文獻，打字就即時篩選；「學術資料庫」連到 OpenAlex（收錄超過兩億篇論文），<b>可以直接輸入中文</b>，系統先翻成英文再查（機器翻譯，請人工確認），按 Enter 搜尋。可以設定年份範圍（例如 2020–2027）、限定期刊、研究方法（問卷、質性、實驗、個案、文獻回顧等，依標題與摘要關鍵字判斷）、文獻類型（期刊、研討會、回顧、學位論文等）、最少引用次數與只看免費全文。看到喜歡的按「收藏」收進書庫。在本站找不到時，結果下方也有「搜尋學術資料庫」按鈕。'],
      ['追蹤搜尋', '在站內搜尋按「儲存搜尋」。這台裝置的首頁會顯示新增篇數，打開後可以只看新增，再按「標記已查看」。'],
      ['整理表與會議稿', '從搜尋結果或比較頁建立新的個人專案，可選擇是否擷取摘要原句。打開專案裡的「會議整理稿」可複製或下載所選日期範圍的筆記。'],
      ['批次匯入', '「新增文獻」可一次貼入 30 個 DOI，或從 RIS、BibTeX 文件讀取 DOI。缺少 DOI 的文獻請另行新增。'],
      ['新增文獻', '已經知道是哪一篇：貼 DOI、出版社或 arXiv 連結自動補齊書目，或手動輸入；也可以匯入電腦裡的 PDF。'],
      ['研究洞察', '用圖表看資料庫的年份趨勢、主題分布與研究方法。'],
    ]],
    ['文獻頁', [
      ['基本資訊', '「題名相符」表示英文題名與已收錄的來源書目相符。完整作者、卷期、頁碼及摘要仍須核對。未標示的文獻尚無比對結果。「書目待確認」會在正式匯出前另行提示。'],
      ['重點速讀與摘要翻譯', '從英文摘要依句型擷取研究目的、方法、發現（規則式，非 AI 生成，請人工確認），摘要可一鍵翻成中文。'],
      ['我的閱讀', '設定閱讀狀態（想讀／閱讀中／已讀）、評 1–5 顆星、加標籤、寫筆記，都會自動儲存。'],
      ['全文 PDF', '有免費全文可直接下載存到書庫，或拖入自己的 PDF。'],
      ['引用格式', 'APA 7、APA 文中引用、MLA、Chicago、BibTeX、RIS 一鍵複製。作者姓名是自動解析的，投稿前請人工確認。'],
      ['加入比較、加入專案', '「加入比較」最多 4 篇並排看年份、方法與發現；存了 PDF 的文獻可按「用 PDF 全文比較」，讀完整篇論文抓出研究目的、方法、樣本、發現、限制與未來研究，也能一鍵翻成中文（規則式擷取，請人工確認）；「加入專案」放進專案資料夾。'],
      ['相關文獻', '依文字相似度列出相近的文獻。'],
    ]],
    ['我的書庫與專案', [
      ['我的書庫', '依狀態（想讀、閱讀中、已讀）、有筆記、有 PDF 與標籤篩選，可依更新時間、評分、年份排序。'],
      ['匯入電腦裡的 PDF', '書庫或專案頁按「匯入 PDF」，可一次拖很多檔案。有 DOI／arXiv 會自動補齊書目，沒有的標「書目待確認」。'],
      ['專案', '像 Zotero：建立專案、分資料夾（如文獻探討、研究方法），同一篇可放進多個專案，可在專案內移動資料夾。'],
      ['小組共用專案', '專案頁按「和組員共用」→ 轉成共用專案 → 複製邀請連結傳給組員。組員點連結、或在「我的專案」頁上方的「加入組員的專案」貼上連結，登入後就會加入。所有成員共享文獻、資料夾、引用的句子和 PDF（每份最多 15 MB），有人修改會即時更新；個人筆記與螢光筆重點不共享。只有拿到連結並登入的人才能看和改，建立者可以移除成員或重設連結。'],
      ['文獻整理表（寫作工具）', '專案頁「寫作工具」→「文獻整理表」。欄位名稱自己訂（例如研究問題、理論基礎、自變數、研究場域），按欄位名稱可改名、左右移動或刪除；可勾選哪些文獻要放進表格。格子直接打字，或按格子右上角的引號，從這篇的重點、引用句子、筆記挑一句放進來；在閱讀器框選句子按「整理表」也能直接放進指定欄位（會附頁碼）。按「匯出」可以複製到 Word 或下載 Excel。'],
      ['APA 參考文獻', '專案頁最下方複製 APA 第 7 版參考文獻（貼到 Word 保留斜體與首行凸排），或下載 Word、RIS（Zotero／EndNote）、BibTeX。'],
      ['匯出與備份', '「匯出」把書目、筆記、重點存成 Markdown、CSV、BibTeX、RIS；「備份與還原」下載整個書庫的備份檔，沒登入時請定期備份。'],
    ]],
    ['閱讀器', [
      ['三種看法', '「原文頁面」看 PDF 原樣（可放大縮小）、「中英對照」英文下面接中文、「只看中文」。點段落就翻譯，或開「自動翻譯」。'],
      ['閱讀進度', '閱讀器上方有細進度條，右下角顯示這篇讀到百分之幾。'],
      ['文字模式也看得到圖表', '「中英對照」「只看中文」遇到 Figure／Table 時，會在原本位置放上從原文頁面截下來的圖或表，按「看整頁原文」可跳回該頁。截圖是依圖說位置自動判斷，少數排版可能截不完整，請以原文頁面為準。'],
      ['螢光筆與底線', '選取英文句子，可用黃、綠、粉紅螢光筆或紅色底線標記，會同時翻譯；點已標記的文字可移除或複製。'],
      ['引用句子（照搬原句）', '在任何看法（原文頁面、中英對照、只看中文）框選想引用的句子 → 按「引用」，會直接給你 APA 格式，例如 “原句” (Vaswani et al., 2017, p. 5998)，按「複製」貼到文章就好；也有敘述式和中文改寫（意譯）。按「存進專案」，這篇會自動加進專案的參考文獻列表，句子收在專案的「引用的句子」。頁碼是推算的，中文是機器翻譯，請人工確認。'],
      ['備註與筆記', '標記後按「加備註」在右邊寫筆記，有備註的重點會出現 ✎。右側「筆記與重點」上方可寫整篇的筆記，自動儲存，匯出時會一起帶出。'],
      ['閱讀外觀與護眼', '「Aa」調整主題顏色（白、米白、復古、護眼、淡藍、夜間）、字體（明體、黑體、楷體）、字的大小與行距；「護眼」一鍵切換柔和綠底並調暗原文頁面。'],
      ['翻譯引擎', '「設定 → 語言」可選 Google 翻譯（較準，文字會送到 Google，忙碌時自動改用 MyMemory）或瀏覽器內建翻譯（不外傳）。中文為機器翻譯，請人工確認。'],
    ]],
    ['開會', [
      ['開會議與分享螢幕', '在「會議」頁、首頁或專案頁按「開會議」，會直接進入通話畫面。剛進去時麥克風和鏡頭都是關的，需要時再按下方按鈕開啟。分享螢幕請用電腦：按「分享螢幕」，選分頁或視窗，再確認。不開鏡頭也可以分享。'],
      ['邀請組員加入會議', '開會後按右下「會議資訊」複製連結，傳給組員。對方按「加入」後，畫面會先問你要不要讓他進來。'],
      ['開會時看文獻', '按會議右上「縮小」，就能回到書庫打開 PDF。按「展開」回到完整的會議畫面。'],
      ['會議聊天紀錄', '聊天、貼圖和表情只在這次會議中顯示，離開後不會保留。重要的決定請先複製到專案或筆記。'],
    ]],
    ['遇到問題', [
      ['按不了分享螢幕', '手機和部分瀏覽器不支援。請改用電腦版的 Chrome 或 Edge，並確認電腦有允許瀏覽器錄製螢幕。'],
      ['換電腦後 PDF 不見了', 'PDF 只存在匯入時的那台裝置，不會跟著帳號同步。換電腦後，書庫、筆記和進度都在，PDF 要重新匯入。'],
      ['看到的還是舊畫面', '到左下角選單的「版本更新」，按「檢查更新」。安裝在桌面的 App 也是這樣更新，不用重新安裝。'],
      ['搜尋結果不準', '用中文搜尋時會先翻成英文，專有名詞可能翻錯。可以直接改成英文關鍵字，再用年份、期刊或研究方法縮小範圍。'],
      ['找不到全文', '到文獻頁按「用學校圖書館開啟」，第一次要先選學校，再到學校的網站登入。能不能看到全文，要看學校有沒有訂閱。'],
      ['回報問題', '左下角選單「回報問題」，寫下剛才按了什麼、結果發生什麼。登入後可以直接送出，也看得到處理狀態。'],
    ]],
    ['其他', [
      ['深色模式', '「設定 → 偏好設定」切換淺色／深色。'],
      ['裝成 App', '左下角選單「取得 App」安裝到桌面或手機主畫面，離線也能看已存的書庫。'],
      ['資料存在哪裡', '收藏、筆記、重點、專案、偏好：登入後同步到帳號；<b>PDF 檔只存在這台電腦的瀏覽器</b>，換電腦要重新匯入。'],
      ['快捷鍵', '<kbd>Ctrl K</kbd> 快速搜尋・<kbd>/</kbd> 搜尋頁・<kbd>Ctrl ,</kbd> 設定・<kbd>Esc</kbd> 關閉視窗'],
      ['隱私權與授權', '「設定 → 隱私權與授權」說明資料存在哪裡、哪些內容會送到外部服務、著作權與分享 PDF 的注意事項，也可以關閉 Google 翻譯、依興趣上網找論文、自動分享 PDF。'],
      ['版本更新', '左下角選單「版本更新」可以看新功能和檢查更新。有新版時會在畫面下方提醒，開會時不會打擾你。'],
    ]],
  ];
  const ownHelp = ['排行榜', '分類', '搜尋', '搜尋文獻：本站收錄／學術資料庫', '追蹤搜尋', '研究洞察'];
  G.forEach(g => { g[1] = g[1].filter(([t]) => isOpen() ? t !== '搜尋學術資料庫' : !ownHelp.includes(t)); });
  return G;
}
const HELP_HOT = ['開會議與分享螢幕', '匯入電腦裡的 PDF', '文獻整理表（寫作工具）', '引用句子（照搬原句）', '小組共用專案', '換電腦後 PDF 不見了', '找不到全文', '看到的還是舊畫面'];
const HELP_ALIAS = { '開會議與分享螢幕': '共享屏幕 分享屏幕 投影 視訊 视频 会议 meeting share screen', '按不了分享螢幕': '分享屏幕 黑屏 不能分享 share screen', '匯入電腦裡的 PDF': '上傳 上传 导入 拖曳 upload import', '換電腦後 PDF 不見了': '換裝置 不見 同步 sync', '看到的還是舊畫面': '更新 升級 升级 重新整理 update refresh', '個人資料與頭像': '大頭貼 头像 配件 帽子 眼鏡 avatar', '登入與帳號': '註冊 注册 登录 login', '找不到全文': '下載 下载 訂閱 付費 圖書館 library', '引用句子（照搬原句）': 'APA 頁碼 cite', '裝成 App': '安裝 安装 桌面 手機 install', '回報問題': '錯誤 故障 bug 意見 反馈', '小組共用專案': '組員 分享 邀請 小组 team', '文獻整理表（寫作工具）': '自變數 依變數 量表 理論 表格 Excel' };
const HELP_GO = { '個人資料與頭像': ['#/account', '打開設定'], '研究興趣': ['#/account', '打開設定'], '匯入電腦裡的 PDF': ['#/library', '打開書庫'], '小組共用專案': ['#/projects', '打開專案'], '文獻整理表（寫作工具）': ['#/projects', '打開專案'], '專案': ['#/projects', '打開專案'], '開會議與分享螢幕': ['#/meet', '打開會議'], '邀請組員加入會議': ['#/meet', '打開會議'], '看到的還是舊畫面': ['#/version', '打開版本更新'], '版本更新': ['#/version', '打開版本更新'], '回報問題': ['#/report', '回報問題'], '新增文獻': ['#/explore', '打開新增文獻'], '批次匯入': ['#/explore', '打開新增文獻'], '搜尋學術資料庫': ['#/search', '打開搜尋'], '搜尋結果不準': ['#/search', '打開搜尋'], '為你推薦': ['#/foryou', '打開為你推薦'] };
const TUTOR = [
  { i: 'search', n: '找第一篇文獻', go: ['#/search', '去搜尋'], s: [['輸入研究主題', '打開「搜尋文獻」，輸入主題後按 Enter。中文和英文都可以，中文會先翻成英文再查。'], ['縮小範圍', '用年份、期刊或研究方法篩選。想直接閱讀，就勾選免費全文。'], ['收進書庫', '看到喜歡的按「收藏」，之後在「我的書庫」就找得到。']] },
  { i: 'grid', n: '做文獻整理表', go: ['#/projects', '去我的專案'], s: [['建立專案', '在「我的專案」新增一個專案，再把收藏的文獻加進去。'], ['打開整理表', '專案頁「寫作工具」裡有「文獻整理表」，欄位名稱可以自己訂，例如理論基礎、自變數。'], ['放進原句', '在閱讀器框選句子，按「整理表」就能放進指定的格子，並附上頁碼。頁碼請對照原文確認。']] },
  { i: 'video', n: '開會並分享螢幕', go: ['#/meet', '去開會'], s: [['開始會議', '在「會議」頁按「開新會議」。剛進去時麥克風和鏡頭都是關的。'], ['邀請組員', '按「會議資訊」複製連結傳給組員，對方申請加入時，核對名稱再允許。'], ['分享螢幕', '用電腦按「分享螢幕」，選擇分頁或視窗。講完再按一次就停止分享。']] },
];
const helpNorm = x => String(x).toLowerCase().normalize('NFKC').replace(/<[^>]+>/g, '').replace(/怎麼|怎么|如何|怎樣|請問|可以|能不能|為什麼|[?？嗎吗，。、的了\s]/g, '');
function helpList() {
  const G = guideData(), q = helpNorm(ui.helpQ || ''), all = G.flatMap(([sec, items]) => items.map(([t, b]) => ({ sec, t, b })));
  let list, head;
  if (q) {
    list = all.map(x => { const t = helpNorm(x.t + i18nText(x.t)); return [x, t.includes(q) ? 3 : helpNorm(HELP_ALIAS[x.t] || '').includes(q) ? 2 : helpNorm(x.b + (LANG === 'zh' ? '' : i18nText(x.b))).includes(q) ? 1 : 0]; }).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]); head = '搜尋結果';
  } else if (!ui.helpSec) { list = HELP_HOT.map(t => all.find(x => x.t === t)).filter(Boolean); head = '常見問題'; }
  else { list = all.filter(x => x.sec === ui.helpSec); head = ui.helpSec; }
  return `<div class="hp-head"><h3>${head}</h3><small>${list.length} 項</small></div>` + (list.map((x, i) => { const g = HELP_GO[x.t]; return `<details class="guide" ${q && !i ? 'open' : ''}><summary>${x.t}</summary><div class="g-body"><p>${x.b}</p>${g ? `<a class="btn soft" href="${g[0]}">${g[1]}</a>` : ''}</div></details>`; }).join('')
    || `<div class="empty">${icon('search')}<h4>沒有找到相符的說明</h4><p>換個說法試試，例如「PDF」「開會」「頭像」。</p></div>`);
}
function pageHelp() {
  const secs = guideData().map(g => g[0]); if (ui.helpSec && !secs.includes(ui.helpSec)) ui.helpSec = '';
  return ['說明', `<div class="page-head"><div><div class="eyebrow">使用說明</div><h2>你想完成什麼？</h2></div></div>
    <label class="hp-search">${icon('search')}<input type="search" id="helpQ" data-k="helpQ" value="${esc(ui.helpQ || '')}" placeholder="搜尋問題，例如「怎麼分享螢幕」" aria-label="搜尋使用說明" autocomplete="off"></label>
    <div class="hp-tut">${TUTOR.map((x, i) => `<button data-action="tutor" data-v="${i}"><span class="hp-ic">${icon(x.i)}</span><span><b>${x.n}</b><small>${x.s.length} 個步驟</small></span></button>`).join('')}</div>
    <div class="hp-secs" id="helpSecs" ${ui.helpQ ? 'hidden' : ''}>${[['', '常見問題'], ...secs.map(x => [x, x])].map(([v, n]) => `<button class="pill ${(ui.helpSec || '') === v ? 'on' : ''}" data-action="help-sec" data-v="${v}" data-k="hs-${v}">${n}</button>`).join('')}</div>
    <div id="helpList" aria-live="polite">${helpList()}</div>
    <div class="hp-foot"><span>找不到答案？</span><a class="btn soft" href="#/report">${icon('chat')}回報問題</a></div>`];
}
function tutorSheet(i, n = 0) {
  const x = TUTOR[i], last = n === x.s.length - 1; if (!x) return;
  openSheet(`<h3>${x.n}</h3><p class="lead">步驟 ${n + 1} / ${x.s.length}</p><div class="hp-bar"><span style="width:${(n + 1) / x.s.length * 100}%"></span></div>
    <div class="hp-step"><b>${x.s[n][0]}</b><p>${x.s[n][1]}</p></div>
    <div class="sheet-actions">${n ? `<button class="btn soft" data-action="tutor" data-v="${i}" data-id="${n - 1}">上一步</button>` : ''}${last ? `<a class="btn" href="${x.go[0]}" data-action="close-sheet-go">${x.go[1]}</a>` : `<button class="btn" data-action="tutor" data-v="${i}" data-id="${n + 1}">下一步</button>`}</div>`);
}
document.addEventListener('input', e => { if (e.target.id !== 'helpQ') return; ui.helpQ = e.target.value; $('#helpList').innerHTML = helpList(); $('#helpSecs').hidden = !!ui.helpQ.trim(); hydrateIcons(); });

/* ================= 版本更新 ================= */
const BUILD = +((document.querySelector('script[src*="app.js"]') || {}).src || '').split('v=')[1] || 0;
const RELEASES = [
  { v: '1.1', d: '2026-12-27', n: '個人化與使用說明', x: ['16 個立體頭像，可以搭配底色、帽子、眼鏡和小配件', '文獻整理表換新外觀，可以切換卡片、搜尋和排序', '使用說明可以搜尋，並加入分步教學', '新增版本更新頁，有新版時會提醒', '可以直接在網站裡回報問題，並查看處理狀態'] },
  { v: '1.0', d: '2026-12-26', n: 'LitSpace 首發版', x: ['搜尋學術資料庫，收藏並整理自己的書庫', '閱讀 PDF、中英對照翻譯、畫重點和引用', '建立專案、文獻整理表，和組員共用', '視訊會議與螢幕分享'] },
];
const APP_VER = RELEASES[0].v;
// 小更新不打擾使用者：只有 sw.js 的 NOTICE 跟著 RELEASES 換新版號時才跳提醒卡
const UPD = { next: 0, tell: false, later: false, busy: false, fresh: false };
const autoUpd = () => localStorage.getItem('ls-autoupd') !== '0';
const inCall = () => { const c = $('#lsCall'); return !!c && !c.hidden; };
async function checkUpdate(manual) {
  if (UPD.busy) return; if (!navigator.onLine) { if (manual) toast('目前離線，連上網路後再檢查'); return; }
  UPD.busy = true;
  try {
    const r = await fetch('sw.js?v=check', { cache: 'no-store' }); const src = await r.text(); const m = /litsearch-v(\d+)/.exec(src); const nv = /NOTICE = '([\d.]+)'/.exec(src); if (!r.ok || !m) throw new Error('HTTP ' + r.status);
    localStorage.setItem('ls-updt', Date.now()); UPD.next = BUILD && +m[1] > BUILD ? +m[1] : 0; UPD.tell = !!nv && nv[1] !== APP_VER; if (manual) UPD.later = false;
    if (manual) toast(UPD.next ? '有新版本可以更新' : '已經是最新版');
  } catch (e) { if (manual) toast('檢查失敗，請稍後再試'); }
  UPD.busy = false; noticeCard(); if (parseHash().parts[0] === 'version') render();
}
function autoCheck() { if (autoUpd() && document.visibilityState === 'visible' && Date.now() - (+localStorage.getItem('ls-updt') || 0) > 18e5) checkUpdate(); }
async function applyUpdate() {
  if (inCall()) return toast('正在開會，會議結束後再更新');
  toast('更新中…', 8000);
  if (AUTH.user) { clearTimeout(pushTimer); saveState(true); await Promise.race([pushNow(), new Promise(r => setTimeout(r, 4000))]); }
  try { const g = await navigator.serviceWorker.getRegistration(); if (g) await Promise.race([g.update(), new Promise(r => setTimeout(r, 4000))]); } catch {}
  location.reload();
}
function pageVersion() {
  const last = +localStorage.getItem('ls-updt');
  return ['版本更新', `<div class="page-head"><div><div class="eyebrow">LitSpace</div><h2>版本更新</h2></div><button class="btn soft" data-action="upd-check" data-k="upd-check">檢查更新</button></div>
    <div class="acct-card vr-now"><img src="icons/icon-192.png" alt="" width="64" height="64"><div class="acct-main"><h3>LitSpace ${APP_VER}</h3><p>${UPD.next ? '有新版本可以更新。你的書庫和筆記都會保留。' : last ? '已經是最新版' : '目前使用的版本'}</p>${last ? `<p class="small">上次檢查：${new Date(last).toLocaleString(LOC, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>` : ''}</div>${UPD.next ? '<div class="acct-acts"><button class="btn" data-action="upd-now">立即更新</button></div>' : ''}</div>
    <div class="lg-pref vr-pref"><div><b>自動檢查更新</b><small>開啟網站或回到視窗時檢查，有新版才提醒。開會時不會打擾你。</small></div>${sw(autoUpd(), 'upd-auto', '自動檢查更新')}</div>
    <section class="section">${secHead('版本紀錄', '')}${RELEASES.map((r, i) => `<article class="vr-item"><div class="vr-v"><b>${r.v}</b><small>${r.d.replace(/-/g, '/')}</small></div><div><h4>${r.n}${i ? '' : '<span class="tag">目前版本</span>'}</h4><ul>${r.x.map(t => `<li>${t}</li>`).join('')}</ul></div></article>`).join('')}</section>
    <p class="notice mt">${icon('info')}<span>裝在桌面或手機的 App 也會跟著更新，不用重新安裝。</span></p>`];
}
/* 畫面下方的提醒卡：有新版本 → 剛更新完 */
/* ================= 從舊網址搬書庫 =================
   瀏覽器的資料跟著網址走，新網址讀不到。按下按鈕後開啟舊網址的搬家頁，由它把資料直接傳回這個視窗，不經過伺服器 */
const OLD_ORIGIN = 'https://judy7113.github.io', OLD_MOVE = OLD_ORIGIN + '/litsearch/move.html';
const MOVE = { on: location.origin + '/' === PUBLIC_URL && Date.now() < Date.UTC(2027, 5, 30), direct: !document.referrer, win: null, n: 0, bad: 0 };
const moveAsk = () => MOVE.on && MOVE.direct && !localStorage.getItem('ls-moved') && !AUTH.user && !Object.keys(S.lib).length && !S.custom.length;
function moveStart() {
  MOVE.n = MOVE.bad = 0; MOVE.win = window.open(OLD_MOVE, 'lsmove', 'width=480,height=420');
  if (!MOVE.win) toast('瀏覽器擋住了視窗，請允許後再按一次');
}
window.addEventListener('message', async ev => {
  if (ev.origin !== OLD_ORIGIN || !MOVE.win || ev.source !== MOVE.win || !ev.data || ev.data.app !== 'ls-move') return;
  const d = ev.data; let ok = true;
  try {
    if (d.k === 'state') {
      for (const k in d.ls || {}) if (/^(litsearch-u-|ls-(lang|year|tbv|trto|noga)$)/.test(k) && localStorage.getItem(k) == null) localStorage.setItem(k, String(d.ls[k]));
      const st = d.guest ? JSON.parse(d.guest) : null; if (st && typeof st === 'object') { mergeState(S, st); for (const w of Array.isArray(st.watches) ? st.watches : []) if (w && w.f && typeof w.q === 'string' && !watches().some(x => watchKey(x.q, x.f) === watchKey(w.q, w.f))) watches().push(w); if (st.profile && !S.profile.name) S.profile = { ...S.profile, ...st.profile }; }
      saveState(); rebuildIndex(); render();
    } else if (d.k === 'pdf' && d.blob instanceof Blob) {
      const id = String(d.id); if (!await DB.get('pdf', id)) await DB.put('pdf', id, d.blob);
      if (d.meta && !S.pdfs[id]) S.pdfs[id] = d.meta; saveState(true); MOVE.n++;
    } else if (d.k === 'legacy') { await (await caches.open('ls-legacy')).put(new URL('data.js', PUBLIC_URL).href, new Response(String(d.text))); await loadLegacy(); adoptLegacy(); }
    else if (d.k === 'done') { MOVE.win = null; if (!MOVE.bad) localStorage.setItem('ls-moved', '1'); rebuildIndex(); render(); noticeCard(); toast(MOVE.bad ? '有些檔案沒有搬成功，請再試一次' : '舊書庫已經搬過來了'); }
  } catch (e) { console.warn('move', e); ok = false; MOVE.bad++; }
  if (ev.source) ev.source.postMessage({ app: 'ls-move', ack: d.i, ok }, OLD_ORIGIN);
});
function noticeCard() {
  let el = $('#noticeCard'); const busy = inCall() || !$('#reader').hidden;
  const html = busy ? '' : UPD.next && UPD.tell && !UPD.later ? '<b>LitSpace 有新版本</b><p>更新只要幾秒，書庫和筆記都會保留。</p><div class="hstack"><button class="btn" data-action="upd-now">立即更新</button><button class="btn soft" data-action="upd-later">稍後</button></div>'
    : UPD.fresh ? `<b>已更新到 LitSpace ${APP_VER}</b><p>${RELEASES[0].n}</p><div class="hstack"><button class="btn" data-action="upd-seen" data-v="go">看新功能</button><button class="btn soft" data-action="upd-seen">知道了</button></div>`
    : moveAsk() ? '<b>網站換新網址了</b><p>有帳號的話，重新登入就能看到書庫。沒有登入過，可以把這個瀏覽器裡的舊書庫搬過來。</p><div class="hstack"><button class="btn" data-action="move-old">搬過來</button><button class="btn soft" data-action="move-no">不用了</button></div>' : '';
  if (!html) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('aside'); el.id = 'noticeCard'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', '提醒'); document.body.appendChild(el); }
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
}

/* ================= 回報問題 ================= */
const RP_AREA = ['文獻搜尋', 'PDF 閱讀與匯入', '書庫與同步', '專案與整理表', '會議與螢幕分享', '登入與帳號', '頭像與設定', '其他'];
const RP_IMPACT = ['無法繼續使用', '部分功能異常', '畫面顯示問題', '功能建議'];
const isApp = () => matchMedia('(display-mode: standalone)').matches;
const diagText = () => { const u = navigator.userAgent, b = (u.match(/(Edg|OPR|Firefox|Chrome|Version)\/(\d+)/) || []); return ['LitSpace ' + APP_VER + ' (' + BUILD + ')', isApp() ? 'App' : 'Web', ({ Edg: 'Edge', OPR: 'Opera', Version: 'Safari' }[b[1]] || b[1] || '?') + ' ' + (b[2] || ''), /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'macOS' : 'Linux', innerWidth + '×' + innerHeight, LANG].join(' · '); };
const cloudId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const tsMs = x => x && x.toMillis ? x.toMillis() : 0;
const whenText = n => n ? new Date(n).toLocaleString(LOC, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const RP = { mine: null, uid: null, at: 0 };
async function loadMine() {
  if (!AUTH.user) return; const uid = AUTH.user.uid; RP.uid = uid; RP.at = Date.now();
  try { const { F, db } = AUTH.fb; const q = await F.getDocs(F.query(F.collection(db, 'reports'), F.where('uid', '==', uid))); RP.mine = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => tsMs(b.created) - tsMs(a.created)); }
  catch (e) { console.warn('reports', e); RP.mine = []; }
  if (parseHash().parts[0] === 'report') { const el = $('#rpMine'); if (el) el.innerHTML = mineHtml(); }
}
const mineHtml = () => !RP.mine || !RP.mine.length ? '' : `<section class="section">${secHead('我的回報', '')}<div class="rp-list">${RP.mine.map(r => `<div class="rp-item"><div><b>${esc(r.area)}</b><small>${esc(r.impact)}・${whenText(tsMs(r.created))}</small><p data-noi18n>${esc(r.text)}</p></div><span class="tag ${r.status === 'done' ? 'ok' : ''}">${r.status === 'done' ? '已處理' : '處理中'}</span></div>`).join('')}</div></section>`;
function pageReport() {
  const d = ui.rp ||= { area: '', impact: RP_IMPACT[1], text: '', diag: true, mail: false }; const u = AUTH.user;
  if (u && RP.uid !== u.uid) RP.mine = null;
  if (u && (RP.uid !== u.uid || Date.now() - RP.at > 3000)) loadMine();
  return ['回報問題', `<div class="page-head"><div><div class="eyebrow">幫助我們改進</div><h2>回報問題</h2></div></div>
    <p class="lead-sm">寫下剛才按了什麼、結果發生什麼，我們比較容易找到原因。請不要填密碼、會議連結或還沒發表的研究內容。</p>
    <form class="rp-form" data-form="report">
      <div class="rp-two"><label>哪個功能<select class="field" name="area" required><option value="" ${d.area ? '' : 'selected'} disabled>請選擇</option>${RP_AREA.map(x => `<option value="${x}" ${d.area === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>影響程度<select class="field" name="impact">${RP_IMPACT.map(x => `<option value="${x}" ${d.impact === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <label>發生什麼事<textarea class="note" name="text" rows="6" required minlength="5" maxlength="1000" placeholder="例如：按「分享螢幕」並選好視窗後，組員還是看不到畫面。" data-k="rp-text">${esc(d.text)}</textarea></label>
      <label class="mx-check"><input type="checkbox" name="diag" ${d.diag ? 'checked' : ''}><span>附上診斷資訊<small data-noi18n>${esc(diagText())}</small></span></label>
      ${u && u.email ? `<label class="mx-check"><input type="checkbox" name="mail" ${d.mail ? 'checked' : ''}><span>可以用電子郵件回覆我<small data-noi18n>${esc(u.email)}</small></span></label>` : ''}
      ${u ? '<div><button class="btn" type="submit">送出回報</button></div>'
      : `<p class="notice">${icon('info')}<span>登入後可以直接送出，也看得到處理狀態。不登入的話，可以複製內容，或到 GitHub 公開回報。</span></p><div class="hstack">${AUTH.enabled ? '<button class="btn" type="button" data-action="login-open">登入</button>' : ''}<button class="btn soft" type="button" data-action="rp-copy">複製內容</button><a class="btn plain" href="https://github.com/Judy7113/litspace/issues/new" target="_blank" rel="noopener">GitHub 公開回報</a></div>`}
    </form><div id="rpMine">${u ? mineHtml() : ''}</div>`];
}
const rpRead = f => { const d = ui.rp; ['area', 'impact', 'text'].forEach(k => { if (f[k]) d[k] = f[k].value; }); d.diag = !!(f.diag && f.diag.checked); d.mail = !!(f.mail && f.mail.checked); };
document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('form[data-form=report]'); if (f) rpRead(f); });
async function sendReport(btn) {
  const d = ui.rp, u = AUTH.user, text = d.text.trim(); if (!u) return; if (!d.area || text.length < 5) return toast('請選擇功能，並寫下發生什麼事');
  btn.disabled = true;
  try {
    const { F, db } = AUTH.fb;
    await F.setDoc(F.doc(db, 'reports', cloudId()), { uid: u.uid, area: d.area, impact: d.impact, text, diag: d.diag ? diagText().slice(0, 200) : '', mail: d.mail ? u.email || '' : '', status: 'open', created: F.serverTimestamp() });
    ui.rp = null; toast('已送出，謝謝你的回報'); await loadMine(); render();
  } catch (e) { console.warn(e); btn.disabled = false; toast(e.code === 'permission-denied' ? '回報功能尚未開放，請先複製內容，或改用 GitHub 公開回報' : authMsg(e), 4000); }
}
/* 程式錯誤：同意統計並登入時才記錄，去掉引號裡的內容、網址和長數字，同一個錯誤每次開啟只送一次 */
const ERRS = new Set();
function logError(msg, at) {
  if (statsOff() || !AUTH.user || !AUTH.fb || !navigator.onLine || ERRS.size >= 5) return;
  const clean = String(msg || '').replace(/https?:\/\/\S+/g, '[url]').replace(/(["'“「`])[^"'”」`]*(["'”」`])/g, '$1…$2').replace(/\S+@\S+/g, '[mail]').replace(/\d{5,}/g, '#').slice(0, 160).trim(); if (!clean) return;
  const place = String(at || '').replace(/^.*\/([\w.-]+)(?:\?[^:]*)?(:\d+)?.*$/, '$1$2').slice(0, 60);
  const key = clean + place; if (ERRS.has(key)) return; ERRS.add(key);
  const { F, db } = AUTH.fb;
  F.setDoc(F.doc(db, 'errors', cloudId()), { msg: clean, at: place, page: (parseHash().parts[0] || 'today').slice(0, 20), ver: APP_VER, app: isApp(), created: F.serverTimestamp() }).catch(() => {});
}
window.addEventListener('error', e => { if (e.message) logError(e.message, (e.filename || '') + ':' + (e.lineno || 0)); });
window.addEventListener('unhandledrejection', e => { const r = e.reason; if (r && !/abort|network|fetch/i.test(r.name + r.message)) logError(r.code || r.message || r, ''); });

/* ================= 管理後台：只有 admins 名單上的帳號看得到，權限由 firestore.rules 把關 ================= */
const ADM = { reports: null, errors: null, err: '', days: 7, st: 'open', busy: false };
async function checkAdmin() {
  AUTH.admin = false; const u = AUTH.user; if (!u) return;
  try { const { F, db } = AUTH.fb; const d = await F.getDoc(F.doc(db, 'admins', u.uid)); if (AUTH.user === u) AUTH.admin = d.exists(); } catch {}
  if (AUTH.admin && parseHash().parts[0] === 'admin') render();
}
async function loadAdmin() {
  if (ADM.busy || !AUTH.admin) return; ADM.busy = true; ADM.err = '';
  try {
    const { F, db } = AUTH.fb; const get = async (n, max) => (await F.getDocs(F.query(F.collection(db, n), F.orderBy('created', 'desc'), F.limit(max)))).docs.map(d => ({ id: d.id, ...d.data() }));
    [ADM.reports, ADM.errors] = await Promise.all([get('reports', 200), get('errors', 500)]);
  } catch (e) { console.warn(e); ADM.err = authMsg(e); ADM.reports ||= []; ADM.errors ||= []; }
  ADM.busy = false; if (parseHash().parts[0] === 'admin') render();
}
function pageAdmin() {
  if (!AUTH.admin) return ['找不到頁面', `<div class="empty">${icon('lock')}<h4>只有管理者可以看這一頁</h4><p><a href="#/today">回到今日</a></p></div>`];
  if (!ADM.reports) { loadAdmin(); return ['管理後台', '<div class="spinner"></div>']; }
  const day = n => { const d = new Date(n); return d.getMonth() + 1 + '/' + d.getDate(); }, from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - ADM.days + 1);
  const errs = ADM.errors.filter(e => tsMs(e.created) >= +from), open = ADM.reports.filter(r => r.status !== 'done');
  const days = Array.from({ length: ADM.days }, (_, i) => { const d = new Date(from); d.setDate(d.getDate() + i); const k = day(d); return [k, errs.filter(e => day(tsMs(e.created)) === k).length]; }), max = Math.max(1, ...days.map(d => d[1]));
  const vers = Object.entries(errs.reduce((o, e) => { o[e.ver] = (o[e.ver] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const groups = Object.values(errs.reduce((o, e) => { const k = e.msg + '|' + e.at; (o[k] ||= { ...e, ids: [], n: 0, last: 0 }).n++; o[k].ids.push(e.id); o[k].last = Math.max(o[k].last, tsMs(e.created)); return o; }, {})).sort((a, b) => b.n - a.n);
  ADM.groups = groups; const list = ADM.st === 'all' ? ADM.reports : ADM.reports.filter(r => (r.status === 'done') === (ADM.st === 'done'));
  const stat = (n, t) => `<div><b>${n}</b><small>${t}</small></div>`;
  return ['管理後台', `<div class="page-head"><div><div class="eyebrow">只有你看得到</div><h2>管理後台</h2></div><button class="btn soft" data-action="adm-load" data-k="adm-load">重新整理</button></div>
    ${ADM.err ? `<p class="notice">${icon('info')}<span>${esc(ADM.err)}</span></p>` : ''}
    <div class="ad-stats">${stat(open.length, '待處理的回報')}${stat(ADM.reports.filter(r => tsMs(r.created) >= +from).length, ADM.days === 7 ? '近七天的回報' : '近三十天的回報')}${stat(errs.length, ADM.days === 7 ? '近七天的程式錯誤' : '近三十天的程式錯誤')}</div>
    <section class="section">${secHead('使用者回報', '')}<div class="seg">${[['open', '待處理'], ['done', '已處理'], ['all', '全部']].map(([k, n]) => `<button class="${ADM.st === k ? 'on' : ''}" data-action="adm-st" data-v="${k}" data-k="ad-${k}">${n}</button>`).join('')}</div>
      <div class="rp-list">${list.map(r => `<div class="rp-item"><div><b>${esc(r.area)}</b><small>${esc(r.impact)}・${whenText(tsMs(r.created))}</small><p data-noi18n>${esc(r.text)}</p>${r.diag ? `<small data-noi18n>${esc(r.diag)}</small>` : ''}${r.mail ? `<a data-noi18n href="mailto:${esc(encodeURIComponent(r.mail).replace('%40', '@'))}?subject=${encodeURIComponent('LitSpace 回報')}">${esc(r.mail)}</a>` : ''}</div><button class="btn soft" data-action="adm-done" data-v="${esc(r.id)}">${r.status === 'done' ? '改回待處理' : '標記已處理'}</button></div>`).join('') || '<p class="muted">沒有符合的回報。</p>'}</div></section>
    <section class="section">${secHead('程式錯誤', '只包含登入且沒有關閉匿名統計的使用者')}<div class="seg">${[7, 30].map(n => `<button class="${ADM.days === n ? 'on' : ''}" data-action="adm-days" data-v="${n}" data-k="ad-d${n}">${n === 7 ? '近七天' : '近三十天'}</button>`).join('')}</div>
      <div class="ad-bars" role="img" aria-label="${days.map(d => d[0] + '：' + d[1]).join('，')}">${days.map(([k, n], i) => `<div title="${k}：${n}"><em>${n || ''}</em><span style="height:${n / max * 100}%"></span><small>${ADM.days === 7 || i % 5 === 0 ? k : ''}</small></div>`).join('')}</div>
      ${vers.length ? `<p class="small muted">各版本錯誤：${vers.map(([v, n]) => `${esc(v)} (${n})`).join('、')}</p>` : ''}
      <div class="rp-list">${groups.map((g, i) => `<div class="rp-item"><div><b data-noi18n>${esc(g.msg)}</b><small data-noi18n>${esc([g.at, '/' + g.page, 'v' + g.ver].filter(Boolean).join(' · '))}</small><small>${g.n} 次・最近 ${whenText(g.last)}</small></div><button class="btn plain" data-action="adm-clear" data-v="${i}">清除紀錄</button></div>`).join('') || '<p class="muted">這段時間沒有錯誤。</p>'}</div></section>
    <section class="section">${secHead('使用人數', '')}<p class="lead-sm">人數、常看的頁面和裝置類型在 Google Analytics，不計算已關閉統計的使用者。</p><a class="btn soft" href="https://analytics.google.com/" target="_blank" rel="noopener">${icon('external')}打開 Google Analytics</a></section>`];
}

/* ================= 隱私權與授權 ================= */
const sw = (on, action, label) => `<button class="sw-tg ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-action="${action}"><span></span></button>`;
function legalHtml() {
  const row = (k, t) => `<button class="lg-row" data-action="legal" data-v="${k}">${t}<span class="mp-chev">›</span></button>`;
  const pref = (t, sub, on, action) => `<div class="lg-pref"><div><b>${t}</b><small>${sub}</small></div>${sw(on, action, t)}</div>`;
  return `<p class="lg-intro">LitSpace 把你的資料留在自己手上，只在需要時才連到外部服務。下面說明資料存在哪裡、會送到哪裡，以及使用文獻時要注意的著作權。</p>
  <div class="lg-rows">${row('data', '我們如何保存你的資料')}${row('ext', '哪些內容會送到外部服務')}${row('copy', '著作權與分享 PDF 的注意事項')}${row('lic', '資料來源與開放原始碼授權')}${row('note', '使用注意事項（機器翻譯與自動整理）')}<a class="lg-row" href="privacy.html" target="_blank" rel="noopener">完整隱私權政策<span class="mp-chev">›</span></a></div>
  <h4 class="lg-h">偏好設定</h4>
  ${pref('使用 Google 翻譯', '比較準，但要翻譯的文字會送到 Google（忙碌時改用 MyMemory）。關閉後改用瀏覽器內建翻譯，文字不外傳，但不是每個瀏覽器都有。', S.tr !== 'builtin', 'pv-tr')}
  ${pref('匿名訪客統計', '用 Google Analytics 統計有多少人來、看了哪幾類頁面。登入時也會送出程式錯誤的代碼，方便修正。不會送出你的 Email、筆記或文獻內容。這個設定只影響這台電腦。', !statsOff(), 'pv-ga')}
  ${pref('線上推薦文獻', '「為你推薦」會用你的興趣關鍵字（英文）和收藏論文的編號查詢學術資料庫。', prefOf().live !== false, 'pv-live')}
  ${pref('自動分享 PDF 給組員', '在小組共用專案裡，自動上傳你電腦裡的 PDF 給成員。請只分享開放取用或你有權分享的檔案。', S.sharePdf !== false, 'pv-share')}`;
}
const LEGAL = {
  data: ['我們如何保存你的資料', `<dl class="info help-dl">
    <div><dt>沒登入時</dt><dd>收藏、筆記、重點、專案和設定都只存在這台電腦的瀏覽器（localStorage、IndexedDB），清除瀏覽器資料就會不見，請記得用「備份與還原」下載備份。</dd></div>
    <div><dt>登入後</dt><dd>上面這些資料會同步到你的帳號（Google Firebase，資料中心在台灣 asia-east1），只有你自己讀得到，換電腦登入也看得到。</dd></div>
    <div><dt>PDF 檔</dt><dd>只存在這台電腦的瀏覽器，不會同步到帳號。只有在「小組共用專案」並開啟「自動分享 PDF 給組員」時，才會上傳到該專案的共用空間，只有成員能下載。</dd></div>
    <div><dt>小組共用專案</dt><dd>專案內的文獻、資料夾、引用的句子和分享的 PDF 存在共用空間，只有拿到邀請連結並登入的成員能讀寫。個人筆記與螢光筆重點不共享。建立者刪除專案時，共用的 PDF 會一起刪除。</dd></div>
    <div><dt>刪除帳號</dt><dd>在「設定 → 帳號管理 → 刪除帳號」可刪除帳號與雲端資料，無法復原。</dd></div></dl>`],
  ext: ['哪些內容會送到外部服務', `<dl class="info help-dl">
    <div><dt>OpenAlex</dt><dd>外部探索的搜尋關鍵字、線上推薦用的興趣關鍵字和收藏論文編號、匯入 PDF 時找到的 DOI，用來查詢論文書目。</dd></div>
    <div><dt>學校圖書館</dt><dd>按「用學校圖書館開啟」或「查學校有沒有訂」時，會把論文篇名或期刊名帶到你選的學校圖書館網站。帳號密碼只在圖書館的網站輸入，LitSpace 不會經手。</dd></div>
    <div><dt>CrossRef</dt><dd>用 DOI 查詢書目時送出的 DOI；論文資料庫太忙時，也會送出搜尋關鍵字。</dd></div>
    <div><dt>Google Analytics</dt><dd>匿名訪客統計：看了哪一類頁面（例如「今日」「閱讀器」）、介面語言、大概地區與裝置類型。不送 Email、筆記、文獻內容或邀請連結。可在「隱私權與授權 → 匿名訪客統計」關閉；瀏覽器開啟「不要追蹤」時不會啟用。</dd></div>
    <div><dt>回報問題與錯誤紀錄</dt><dd>「回報問題」只送出你填的內容，以及你勾選的診斷資訊或 Email。登入且沒有關閉匿名統計時，程式出錯會記錄錯誤代碼、頁面種類和版本，不含你的身分、筆記或文獻內容。</dd></div>
    <div><dt>Google 翻譯／MyMemory</dt><dd>要翻譯的英文段落、摘要、標題，以及外部搜尋時輸入的中文關鍵字。可在下方關閉，改用瀏覽器內建翻譯。</dd></div>
    <div><dt>Google Firebase</dt><dd>登入資訊（Email、名稱）與同步的書庫資料。</dd></div>
    <div><dt>不會送出</dt><dd>你的筆記、螢光筆重點、PDF 內容（除了上面說的翻譯段落和共用專案）都不會送到其他地方。網站沒有廣告與追蹤程式。</dd></div></dl>`],
  copy: ['著作權與分享 PDF 的注意事項', `<p class="notice">${icon('info')}<span>以下是一般性說明，不是法律意見。有疑問請洽學校圖書館或智財單位。</span></p>
    <dl class="info help-dl">
    <div><dt>書目資料</dt><dd>標題、作者、期刊、年份、DOI 屬於事實資訊，可以自由使用與引用。</dd></div>
    <div><dt>論文摘要</dt><dd>摘要的著作權屬於作者或出版社，網站顯示摘要只供你判斷是否閱讀，請不要整段複製當成自己的文字。</dd></div>
    <div><dt>免費全文 PDF</dt><dd>來自開放取用（Open Access）來源，多為 CC-BY 等允許散布的授權，使用時請保留作者與出處。</dd></div>
    <div><dt>從學校資料庫下載的 PDF</dt><dd>授權通常只限本校個人研究使用。<b>不要分享到小組共用專案</b>，請組員各自從圖書館下載；或關閉「自動分享 PDF 給組員」，只共享書目與引用。選好學校後才匯入的付費論文 PDF，系統不會自動分享。</dd></div>
    <div><dt>翻譯與引用</dt><dd>機器翻譯的全文只供自己閱讀，不要公開散布。寫作時引用原文要加引號並附出處與頁碼（網站的「引用」功能會自動產生 APA 格式），改寫也要註明出處。</dd></div></dl>`],
  lic: ['資料來源與開放原始碼授權', `<dl class="info help-dl">
    <div><dt>OpenAlex</dt><dd>論文書目資料，CC0 公眾領域授權（openalex.org）。</dd></div>
    <div><dt>CrossRef</dt><dd>DOI 書目資料（crossref.org），依其公開 API 使用規範。</dd></div>
    <div><dt>PDF.js</dt><dd>Mozilla 的 PDF 閱讀元件，Apache License 2.0，授權全文見網站 vendor/pdfjs-LICENSE.txt。</dd></div>
    <div><dt>Firebase</dt><dd>Google 提供的登入與雲端資料庫服務，依 Google 服務條款使用。</dd></div>
    <div><dt>翻譯服務</dt><dd>Google 翻譯、MyMemory（translated.net）、瀏覽器內建翻譯。免費翻譯介面僅供個人與學術用途。</dd></div>
    <div><dt>頭像與圖示</dt><dd>網站自己的圖案；期刊封面是依期刊名稱自動產生的色塊，不是出版社的封面圖。</dd></div>
    <div><dt>本網站</dt><dd>LitSpace 原始碼放在 GitHub（github.com/Judy7113/litspace）。</dd></div></dl>`],
  note: ['使用注意事項', `<dl class="info help-dl">
    <div><dt>機器翻譯</dt><dd>中文翻譯、外部搜尋的中文轉英文關鍵字都是機器翻譯，可能有錯（例如專有名詞），寫作前請人工確認。</dd></div>
    <div><dt>重點速讀</dt><dd>從英文摘要依句型自動擷取，規則式、不是 AI 生成，可能漏掉或誤判，請以原文為準。</dd></div>
    <div><dt>APA 格式與頁碼</dt><dd>作者姓名由原始資料自動解析；引用的頁碼依期刊起始頁推算。投稿或繳交前請人工核對。</dd></div>
    <div><dt>匯入 PDF 的書目</dt><dd>找不到 DOI 的檔案會標「書目待確認」，請到文獻頁按「編輯書目」修正。</dd></div>
    <div><dt>推薦</dt><dd>推薦依文字相似度與你的興趣計算，只是參考，不代表論文品質。</dd></div></dl>`],
};
function legalSheet(k) { const x = LEGAL[k]; if (x) openSheet(`<h3>${x[0]}</h3>${x[1]}`); }

/* ================= 外部探索：中文關鍵字 ================= */
function extResultsHtml() {
  const note = ext.trFail ? `<p class="tr-note">${icon('info')}<span>翻譯服務暫時無法使用，先用中文直接搜尋（多半是中文論文）。想找英文論文，請改輸入英文關鍵字，或稍後再試。</span></p>` : ext.qEn ? `<p class="tr-note">${icon('translate')}<span>已把「${esc(ext.qZh)}」翻成英文搜尋：<b lang="en">${esc(ext.qEn)}</b>（機器翻譯，結果不對可以直接改成英文關鍵字）</span></p>` : '';
  const alt = ext.alt && !ext.loading && !ext.err ? `<p class="tr-note">${icon('info')}<span>論文資料庫目前太忙，已自動改用備用資料庫搜尋，結果和排序可能與平常不同。</span></p>` : '';
  const who = ext.auHint && !ext.loading ? `<p class="tr-note">${icon('user')}<span>你是在找這位作者嗎？<button class="link" data-action="ext-au" data-v="${esc(ext.auHint)}"><b data-noi18n>${esc(ext.auHint)}</b>：只看這位作者的論文</button></span></p>` : '';
  const same = ext.au && !ext.loading && ext.results && ext.results.length ? `<p class="tr-note">${icon('info')}<span>同名作者的論文可能混在一起，請核對期刊和研究領域。</span></p>` : '';
  return who + note + alt + same + extResultsHtml0();
}

function weeklyForMe() {
  const kwT = interestToks(); const hasI = prefOf().cats.length || kwT.length;
  if (!VEC) buildVec();
  return ALL.filter(a => a.weekly).map(a => { const [sc, why] = hasI ? interestScore(a, kwT) : [0, '']; return { a, sc, why }; }).sort((x, y) => (y.sc - x.sc) || (x.a.wr - y.a.wr));
}
function openHlNote(k) {
  const p = $('#rdHlp'); if (!p) return; p.hidden = false; renderHlPanel();
  const t = p.querySelector(`textarea[data-v="${k}"]`); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); }
}
/* ================= 閱讀器 ================= */
const RD = { id: null, pdf: null, mode: 'page', zoom: 1, n: 0, paras: null, io: null, tio: null, auto: false, cur: 1, token: 0 };
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('無法載入 ' + src)); document.head.appendChild(s); }); }
async function ensurePdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;
  await loadScript('vendor/pdf.worker.min.js'); await loadScript('vendor/pdf.min.js');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  return window.pdfjsLib;
}
function closeReaderUi() { const r = $('#reader'); r.hidden = true; r.innerHTML = ''; document.body.style.overflow = ''; if (RD.io) RD.io.disconnect(); if (RD.tio) RD.tio.disconnect(); if (RD.pdf) RD.pdf.destroy(); RD.pdf = null; RD.paras = null; RD.id = null; hideSelPop(); }
async function openReader(id) {
  const a = BYID.get(id); const r = $('#reader');
  if (!a || !hasPdf(id)) { toast('這篇還沒有存 PDF'); go('#/article/' + id); return; }
  if (RD.id === id && !r.hidden) return;
  if (!view.innerHTML) { current = '#/article/' + id; const [, html] = pageArticle(id); view.innerHTML = html; hydrateIcons(); renderNav(); }
  const token = ++RD.token;
  Object.assign(RD, { id, mode: RD.mode || 'page', paras: null, figCache: {}, cur: (entry(id) || {}).readPage || 1 });
  r.hidden = false; document.body.style.overflow = 'hidden';
  r.innerHTML = `<div class="rd-bar"><button class="icon-btn" data-action="rd-close" aria-label="關閉閱讀器">${icon('back')}</button>
    <div class="rd-title">${esc(mainTitle(a))}<small><span class="jn" translate="no">${esc(a.j)}</span> · ${a.y || ''}</small></div>
    <div class="rd-tools"><div class="seg" id="rdMode">${[['page', '原文頁面'], ['bi', '中英對照'], ['zh', '只看中文']].map(([k, n]) => `<button class="${RD.mode === k ? 'on' : ''}" data-action="rd-mode" data-v="${k}">${n}</button>`).join('')}</div>
    <span class="rd-zoom" ${RD.mode === 'page' ? '' : 'hidden'}><button class="icon-btn" data-action="rd-zoom" data-v="-1" aria-label="縮小">${icon('zoomout')}</button><button class="icon-btn" data-action="rd-zoom" data-v="1" aria-label="放大">${icon('zoomin')}</button></span>
    <span class="rd-pg" id="rdPg">載入中…</span>
    <button class="btn soft" data-action="rd-auto" id="rdAuto" ${RD.mode === 'page' ? 'hidden' : ''}>${icon('translate')}${RD.auto ? '自動翻譯：開' : '自動翻譯'}</button>
    <label class="pill" title="翻譯引擎"><select data-input="tr-engine" aria-label="翻譯引擎"><option value="google" ${S.tr === 'google' ? 'selected' : ''}>Google 翻譯</option><option value="builtin" ${S.tr === 'builtin' ? 'selected' : ''}>瀏覽器內建（不外傳）</option></select></label>
    <button class="btn soft rd-eye" data-action="rd-eye" aria-pressed="${rdpOf().theme === 'green'}" title="護眼模式：柔和綠底、降低亮度">${icon('lightbulb')}護眼</button>
    <button class="btn soft rd-aa" data-action="rd-look" aria-label="閱讀外觀：主題顏色、字體、字的大小">Aa</button>
    <button class="btn soft" data-action="rd-hl" id="rdHlBtn">${icon('note')}筆記與重點 <b id="rdHlN">${hlsOf(id).length}</b></button>
    <button class="icon-btn" data-action="pdf-download" data-id="${esc(id)}" aria-label="下載 PDF">${icon('download')}</button></div></div>
    <div class="rd-prog" aria-hidden="true"><i id="rdProgBar"></i></div>
    <div class="rd-wrap"><div class="rd-eta" id="rdEta" hidden><span class="ring"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15"/><circle class="v" id="rdRing" cx="18" cy="18" r="15"/></svg></span><span id="rdEtaT"></span></div><div class="rd-body" id="rdBody"><div class="spinner"></div></div><aside class="rd-hlp" id="rdHlp" hidden></aside></div>`;
  try {
    const lib = await ensurePdfJs();
    let blob = await DB.get('pdf', String(id));
    if (!blob && (TEAMS || []).some(t => t.files[id])) { $('#rdBody').innerHTML = '<div class="spinner"></div><p class="muted small" style="text-align:center">正在從共用專案下載 PDF…</p>'; blob = await teamFetchPdf(String(id)); }
    if (!blob) throw new Error('找不到存檔，請重新匯入 PDF');
    const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    if (token !== RD.token) { pdf.destroy(); return; }
    RD.pdf = pdf; RD.n = pdf.numPages; RD.words = 0;
    $('#rdBody').addEventListener('scroll', rdProg, { passive: true });
    await rdRender();
  } catch (e) { $('#rdBody').innerHTML = `<div class="empty">${icon('info')}<h4>無法開啟 PDF</h4><p>${esc(e.message)}</p></div>`; hydrateIcons(); }
}
// 閱讀進度：捲到哪裡、大約還要多久
async function countWords(pdf, token) {
  let n = 0; for (let p = 1; p <= pdf.numPages; p++) { if (token !== RD.token) return; const tc = await (await pdf.getPage(p)).getTextContent(); tc.items.forEach(it => { if (it.str) n += (it.str.match(/[A-Za-z0-9]+/g) || []).length + (it.str.match(/[\u4e00-\u9fff]/g) || []).length / 2; }); }
  if (token === RD.token) { RD.words = Math.round(n); rdProg(); }
}
function rdProg() {
  const b = $('#rdBody'); if (!b) return; const max = b.scrollHeight - b.clientHeight; const pct = max > 0 ? Math.min(1, Math.max(0, b.scrollTop / max)) : 0;
  const bar = $('#rdProgBar'); if (bar) bar.style.width = (pct * 100).toFixed(1) + '%';
  const ring = $('#rdRing'); if (ring) ring.style.strokeDashoffset = (94.25 * (1 - pct)).toFixed(1);
  const eta = $('#rdEta'), t = $('#rdEtaT'); if (!eta) return; eta.hidden = false;
  t.innerHTML = pct > 0.98 ? '<b>已讀完</b>' : `<b>${Math.round(pct * 100)}%</b>`;
  const e = S.lib[RD.id]; if (e && pct > (e.prog || 0) + 0.02) { e.prog = +pct.toFixed(2); clearTimeout(RD.pt); RD.pt = setTimeout(saveState, 1500); }
}
function rdSetPage(p) {
  RD.cur = p; const el = $('#rdPg'); if (el) el.textContent = `${p} / ${RD.n} 頁`;
  const e = S.lib[RD.id]; if (e && RD.n) e.readTotal = RD.n; if (e && e.readPage !== p) { e.readPage = p; e.lastRead=Date.now(); if (e.status === 'want' || !e.status) e.status = 'reading'; clearTimeout(RD.st); RD.st = setTimeout(saveState, 800); }
}
// 原文頁面上疊一層透明文字，才能框選、引用、翻譯
async function textLayer(page, vp, el) {
  const tc = await page.getTextContent(); if (!el.isConnected) return;
  const tl = document.createElement('div'); tl.className = 'tl'; el.appendChild(tl);
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const spans = [];
  tc.items.forEach(it => {
    if (!it.str || !it.str.trim()) { if (it.hasEOL && spans.length) spans[spans.length - 1].sp.textContent += ' '; return; }
    const tx = mul(vp.transform, it.transform); const fh = Math.hypot(tx[2], tx[3]); if (fh < 2) return;
    const sp = document.createElement('span'); sp.textContent = it.str + (it.hasEOL ? ' ' : '');
    sp.style.cssText = `left:${tx[4]}px;top:${tx[5] - fh}px;font-size:${fh}px`;
    tl.appendChild(sp); spans.push({ sp, w: it.width * vp.scale });
  });
  spans.forEach(({ sp, w }) => { const ow = sp.getBoundingClientRect().width; if (ow > 0 && w > 0) sp.style.transform = `scaleX(${w / ow})`; });
}
async function rdRender() {
  const body = $('#rdBody'); if (!body || !RD.pdf) return; setTimeout(rdProg, 400);
  if (RD.io) RD.io.disconnect(); if (RD.tio) RD.tio.disconnect();
  document.querySelectorAll('#rdMode button').forEach(b => b.classList.toggle('on', b.dataset.v === RD.mode));
  $('#reader .rd-zoom').hidden = RD.mode !== 'page'; $('#rdAuto').hidden = RD.mode === 'page';
  const startPage = RD.cur || 1;
  if (RD.mode === 'page') {
    const p1 = await RD.pdf.getPage(1); const vp1 = p1.getViewport({ scale: 1 });
    const width = Math.min(body.clientWidth - 32, 920) * RD.zoom; const scale = width / vp1.width;
    body.innerHTML = `<div class="rd-pages">${Array.from({ length: RD.n }, (_, i) => `<div class="rd-page" data-p="${i + 1}" style="width:${width}px;height:${vp1.height * scale}px"><span class="pno">${i + 1}</span></div>`).join('')}</div>`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    RD.io = new IntersectionObserver(ents => ents.forEach(async en => {
      const el = en.target; const p = +el.dataset.p;
      if (en.isIntersecting && en.intersectionRatio > 0.3) rdSetPage(p);
      if (!en.isIntersecting || el.dataset.done) return; el.dataset.done = '1';
      const page = await RD.pdf.getPage(p); const vp = page.getViewport({ scale });
      el.style.height = vp.height + 'px';
      const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
      el.prepend(cv);
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
      textLayer(page, vp, el).catch(() => {});
    }), { root: body, rootMargin: '600px 0px', threshold: [0, 0.3] });
    body.querySelectorAll('.rd-page').forEach(el => RD.io.observe(el));
    const target = body.querySelector(`.rd-page[data-p="${startPage}"]`); if (target) body.scrollTop = startPage > 1 ? target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 16 : 0;
    rdSetPage(startPage);
  } else {
    if (!RD.paras) { body.innerHTML = '<div class="spinner"></div><p class="muted small" style="text-align:center">正在擷取文字…</p>'; RD.paras = await extractParas(RD.pdf); }
    let k = 0;
    RD.figCache ||= {}; RD.capSeen = new Set();
    const html = RD.paras.map((ps, i) => `<div class="ph" data-p="${i + 1}">第 ${i + 1} 頁</div>` + ps.map(t => (CAP_RE.test(t) && !(RD.capSeen ||= new Set()).has(i + ':' + t.match(CAP_RE)[2]) && RD.capSeen.add(i + ':' + t.match(CAP_RE)[2]) ? `<div class="rd-fig" data-p="${i + 1}" data-cap="${esc(t.match(CAP_RE)[0].replace(/[:.：]\s*$/, '').trim())}"><div class="rd-fig-cap muted">載入圖表中…</div></div>` : '') + `<div class="para" data-k="${k++}" data-p="${i + 1}"><div class="en" lang="en">${markPara(t, i + 1, RD.id)}</div><div class="zh" hidden></div></div>`).join('')).join('');
    body.innerHTML = `<div class="rd-text ${RD.mode === 'zh' ? 'zh-only' : ''}">${html || '<div class="empty"><h4>這份 PDF 沒有可擷取的文字</h4><p>可能是掃描檔。請用「原文頁面」閱讀。</p></div>'}</div><p class="notice" style="max-width:760px;margin:12px auto 0">${icon('info')}<span>文字由 PDF 自動擷取，段落與表格可能斷行不準；翻譯為機器翻譯，引用前請對照原文。點任一段即可翻譯，或選取文字看翻譯。</span></p>`;
    RD.tio = new IntersectionObserver(ents => ents.forEach(en => {
      if (!en.isIntersecting) return; const el = en.target;
      if (el.classList.contains('ph')) { rdSetPage(+el.dataset.p); return; }
      if (el.classList.contains('rd-fig')) { drawFigs(el); return; }
      if (RD.auto || RD.mode === 'zh') trPara(el);
    }), { root: body, rootMargin: '300px 0px' });
    body.querySelectorAll('.para, .ph, .rd-fig').forEach(el => RD.tio.observe(el));
    const target = body.querySelector(`.ph[data-p="${startPage}"]`); if (target) body.scrollTop = startPage > 1 ? target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 16 : 0;
  }
  hydrateIcons();
}
/* ================= 文字模式也顯示圖表：依圖說找出圖形範圍並截圖 ================= */
const CAP_RE = /^\s*(figure|fig\.|table|圖|表)\s*(\d+[A-Za-z]?)\s*([:.：|]|$)/i;
const mulM = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function boxOf(m, x0, y0, x1, y1) { const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]); const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
// 回傳 PDF 座標（左下原點）的圖形方塊與圖說
async function pageFigures(page) {
  const lib = window.pdfjsLib; const O = lib.OPS; const view = page.view; const W = view[2] - view[0], H = view[3] - view[1];
  const ol = await page.getOperatorList(); const boxes = []; const stack = []; let m = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === O.save) stack.push(m.slice());
    else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === O.transform) m = mulM(m, a);
    else if (fn === O.paintFormXObjectBegin) { stack.push(m.slice()); if (a && a[0]) m = mulM(m, a[0]); }
    else if (fn === O.paintFormXObjectEnd) m = stack.pop() || m;
    else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject || fn === O.paintImageXObjectRepeat) boxes.push(boxOf(m, 0, 0, 1, 1));
    else if (fn === O.constructPath && a && a[2] && ol.fnArray[i + 1] !== O.clip && ol.fnArray[i + 1] !== O.eoClip && isFinite(a[2][0])) { const b = boxOf(m, a[2][0], a[2][1], a[2][2], a[2][3]); const w = b[2] - b[0], h = b[3] - b[1]; if (w * h > 4 || w > 30 || h > 30) boxes.push(b); }
  }
  const g = boxes.map(b => [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(W, b[2]), Math.min(H, b[3])]).filter(b => b[2] > b[0] && b[3] > b[1] && (b[2] - b[0]) * (b[3] - b[1]) < W * H * 0.45);
  // 依上下距離合併成一塊塊圖形
  g.sort((p, q) => q[3] - p[3]); const cl = [];
  g.forEach(b => { const c = cl.find(c => b[3] >= c[1] - 14 && b[1] <= c[3] + 14 && b[2] >= c[0] - 20 && b[0] <= c[2] + 20); if (c) { c[0] = Math.min(c[0], b[0]); c[1] = Math.min(c[1], b[1]); c[2] = Math.max(c[2], b[2]); c[3] = Math.max(c[3], b[3]); } else cl.push(b.slice()); });
  for (let k = 0; k < 3; k++) for (let i = 0; i < cl.length; i++) for (let j = cl.length - 1; j > i; j--) { const c = cl[i], d = cl[j]; if (d[3] >= c[1] - 14 && d[1] <= c[3] + 14 && d[2] >= c[0] - 20 && d[0] <= c[2] + 20) { c[0] = Math.min(c[0], d[0]); c[1] = Math.min(c[1], d[1]); c[2] = Math.max(c[2], d[2]); c[3] = Math.max(c[3], d[3]); cl.splice(j, 1); } }
  const big = cl.filter(c => (c[2] - c[0]) > 60 && (c[3] - c[1]) > 25);
  const tc = await page.getTextContent(); const caps = [];
  // 同一行的文字合起來再找「Figure 1:」這種圖說
  const rows = []; tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = it.transform[5], h = Math.abs(it.transform[3]) || 8; let r = rows.find(r => Math.abs(r.y - y) < h * 0.4 && it.transform[4] >= r.x1 - 2 && it.transform[4] - r.x1 < h * 3); if (!r) { r = { y, h, x0: it.transform[4], x1: it.transform[4], t: '' }; rows.push(r); } r.t += (r.t && !/\s$/.test(r.t) && !/^\s/.test(it.str) && it.transform[4] - r.x1 > h * 0.15 ? ' ' : '') + it.str; r.x1 = it.transform[4] + (it.width || 0); });
  rows.forEach(r => { const m = r.t.match(CAP_RE); if (m) caps.push({ label: m[0].replace(/[:.：|]\s*$/, '').trim(), x0: r.x0, x1: r.x1, y0: r.y - 2, y1: r.y + r.h, table: /^(table|表)/i.test(r.t.trim()) }); });
  const wd = rows.map(r => r.x1 - r.x0).sort((a, b) => a - b); const med = wd[Math.floor(wd.length * 0.7)] || 200;
  const body = rows.filter(r => r.x1 - r.x0 > med * 0.8 && r.t.length > 45 && !CAP_RE.test(r.t));
  const used = new Set(); const out = [];
  caps.forEach(cp => {
    if (cp.table) { // 表格：從標題往下，直到碰到正文段落或頁尾
      const col = r => r.x1 > cp.x0 - 30 && r.x0 < cp.x1 + 320;
      const below = body.filter(r => r.y + r.h < cp.y0 - 4 && col(r) && Math.abs(r.x0 - cp.x0) < 25 && !/\b(ARTICLE IN PRESS|ACCEPTED MANUSCRIPT)\b/.test(r.t)); const lim = below.length ? Math.max(...below.map(r => r.y + r.h)) + 2 : 30;
      const inb = rows.filter(r => r.y > lim && r.y < cp.y0 && col(r)); const gb = g.filter(b => b[1] >= lim - 2 && b[3] <= cp.y1 + 2);
      if (!inb.length && !gb.length) return;
      const xs0 = inb.map(r => r.x0).concat(gb.map(b => b[0]), [cp.x0]), xs1 = inb.map(r => r.x1).concat(gb.map(b => b[2]), [cp.x1]);
      out.push({ label: cp.label, table: true, box: [Math.max(0, Math.min(...xs0) - 6), Math.max(0, lim), Math.min(W, Math.max(...xs1) + 6), Math.min(H, cp.y1 + 6)] }); return;
    }
    let best = null, bd = 1e9;
    big.forEach((c, i) => { if (used.has(i)) return; if (c[2] < cp.x0 - 40 || c[0] > cp.x1 + 300) return; const above = c[1] - cp.y1, below = cp.y0 - c[3]; const d = Math.min(Math.abs(above), Math.abs(below)); const dist = (above >= -6 || below >= -6) ? Math.max(0, Math.min(above >= -6 ? above : 1e9, below >= -6 ? below : 1e9)) : d; if (dist < 90 && dist < bd) { bd = dist; best = i; } });
    if (best == null) return; used.add(best); const c = big[best].slice();
    // 圖形在圖說上方：往上碰到正文就停；在下方（多半是表格）：往下碰到正文就停
    const ov = r => r.x1 > c[0] && r.x0 < c[2];
    if (c[1] >= cp.y0 - 6) { const lim = body.filter(r => r.y > cp.y1 && ov(r)).map(r => r.y).sort((a, b) => a - b)[0]; if (lim != null && lim < c[3]) c[3] = lim - 3; c[1] = Math.max(c[1], cp.y0 - 2); c[1] = Math.min(c[1], cp.y0); }
    else { const lim = body.filter(r => r.y + r.h < cp.y0 && ov(r)).map(r => r.y + r.h).sort((a, b) => b - a)[0]; if (lim != null && lim > c[1]) c[1] = lim + 3; c[3] = Math.max(c[3], cp.y1); }
    if (c[3] - c[1] < 20) return;
    out.push({ label: cp.label, table: cp.table, box: [Math.max(0, Math.min(c[0], cp.x0) - 6), Math.max(0, Math.min(c[1], cp.y0) - 6), Math.min(W, Math.max(c[2], cp.x1) + 6), Math.min(H, Math.max(c[3], cp.y1) + 6)] });
  });
  return { figs: out, W, H };
}
async function drawFigs(el) {
  if (el.dataset.done) return; el.dataset.done = '1';
  const p = +el.dataset.p; const pdf = RD.pdf; if (!pdf) return;
  try {
    const page = await pdf.getPage(p); const { figs } = await (RD.figCache[p] ||= pageFigures(page));
    const want = el.dataset.cap; const nz = t => t.replace(/[\s.]+/g, '').toLowerCase(); const f = figs.find(x => nz(x.label) === nz(want)) || null;
    if (!f) { el.remove(); return; }
    const scale = 2.2; const vp = page.getViewport({ scale });
    const [x0, y0, x1, y1] = f.box; const [vx0, vy0] = vp.convertToViewportPoint(x0, y1), [vx1, vy1] = vp.convertToViewportPoint(x1, y0);
    const cw = Math.max(1, Math.round(vx1 - vx0)), ch = Math.max(1, Math.round(vy1 - vy0));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: [1, 0, 0, 1, -vx0, -vy0] }).promise;
    el.innerHTML = `<div class="rd-fig-cap">${icon(f.table ? 'grid' : 'chart')}${esc(f.label)}・原文截圖</div>`; el.appendChild(cv);
    cv.style.maxWidth = Math.min(cw / scale * 1.25, 9999) + 'px';
    const b = document.createElement('button'); b.className = 'btn plain rd-fig-go'; b.dataset.action = 'rd-fig-page'; b.dataset.v = p; b.textContent = '看整頁原文 ›'; el.appendChild(b); hydrateIcons();
  } catch (e) { console.warn(e); el.remove(); }
}

async function extractParas(pdf) {
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p); const tc = await page.getTextContent();
    const lines = [];
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10; const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - y) < h * 0.5) { const sp = last.text && !/[\s-]$/.test(last.text) && it.str && !/^\s/.test(it.str) && (it.transform[4] - last.xEnd) > h * 0.15 ? ' ' : ''; last.text += sp + it.str; last.xEnd = it.transform[4] + (it.width || 0); }
      else if (it.str.trim()) lines.push({ y, h, text: it.str, xEnd: it.transform[4] + (it.width || 0) });
    }
    const paras = []; let cur = null;
    for (const ln of lines) {
      const t = ln.text.replace(/\s+/g, ' ').trim(); if (!t) continue;
      let brk = !cur;
      if (cur) { const gap = cur.lastY - ln.y; brk = gap < -2 || gap > cur.h * 1.85 || Math.abs(ln.h - cur.h) > cur.h * 0.3; }
      if (brk) { cur = { text: t, lastY: ln.y, h: ln.h }; paras.push(cur); }
      else { cur.text = /[A-Za-z]-$/.test(cur.text) ? cur.text.slice(0, -1) + t : cur.text + ' ' + t; cur.lastY = ln.y; }
    }
    pages.push(paras.map(x => x.text).filter(t => t.length > 2 && !/^\d{1,4}$/.test(t)));
  }
  return pages;
}
let trActive = 0; const trQueue = [];
function trPara(el) {
  if (el.dataset.tr) return; el.dataset.tr = 'q';
  const zh = el.querySelector('.zh'); zh.hidden = false; zh.classList.add('loading'); zh.textContent = '翻譯中…';
  trQueue.push(el); pumpTr();
}
async function pumpTr() {
  while (trActive < 3 && trQueue.length) {
    const el = trQueue.shift(); trActive++;
    const zh = el.querySelector('.zh');
    translate(el.querySelector('.en').textContent).then(t => { zh.textContent = t; zh.classList.remove('loading'); el.dataset.tr = 'ok'; })
      .catch(err => { zh.textContent = '翻譯失敗：' + err.message + '（點一下重試）'; el.dataset.tr = ''; if (S.tr === 'builtin') toast('內建翻譯無法使用，可改用 Google 翻譯'); })
      .finally(() => { trActive--; pumpTr(); });
  }
}
/* ---------- 劃重點 ---------- */
const HLC = { y: '黃色', g: '綠色', p: '粉紅', u: '紅色底線' };
const hlsOf = id => (S.lib[id] && S.lib[id].hl) || [];
const normT = t => String(t || '').replace(/\s+/g, ' ').trim();
function markPara(text, page, id) {
  const ranges = [];
  hlsOf(id).filter(h => h.p === page).forEach(h => { const i = text.indexOf(h.text); if (i >= 0 && !ranges.some(x => i < x[1] && i + h.text.length > x[0])) ranges.push([i, i + h.text.length, h]); });
  ranges.sort((a, b) => a[0] - b[0]);
  let out = '', pos = 0;
  ranges.forEach(([a, b, h]) => { out += esc(text.slice(pos, a)) + `<mark class="hl hl-${h.color}${h.note ? ' has-note' : ''}" data-hl="${h.k}"${h.note ? ` title="備註：${esc(h.note)}"` : ''}>${esc(text.slice(a, b))}</mark>`; pos = b; });
  return out + esc(text.slice(pos));
}
function refreshMarks(page) {
  document.querySelectorAll(`#rdBody .para${page ? `[data-p="${page}"]` : ''}`).forEach(p => { const en = p.querySelector('.en'); en.innerHTML = markPara(en.textContent, +p.dataset.p, RD.id); });
  const n = $('#rdHlN'); if (n) n.textContent = hlsOf(RD.id).length;
  if ($('#rdHlp') && !$('#rdHlp').hidden) renderHlPanel();
}
function addHighlight(text, p, color, zh) {
  const e = touch(RD.id); e.saved = true; e.hl ||= [];
  const h = { k: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text, p, color, zh: zh || null, t: Date.now() };
  e.hl.push(h); e.hl.sort((a, b) => a.p - b.p || a.t - b.t);
  saveState(); refreshMarks(p); toast('已劃重點，會收進這篇的筆記');
  return h;
}
function delHighlight(id, k) {
  const e = S.lib[id]; if (!e || !e.hl) return;
  e.hl = e.hl.filter(h => h.k !== k); e.updated = Date.now(); saveState();
  if (RD.id === id && !$('#reader').hidden) refreshMarks(); else render();
}
function renderHlPanel() {
  const el = $('#rdHlp'); const hs = hlsOf(RD.id);
  const e0 = entry(RD.id) || {};
  el.innerHTML = `<div class="hlp-note"><b>這篇的筆記</b><textarea class="note" data-input="rd-note" data-id="${esc(RD.id)}" placeholder="讀到一半的想法、研究問題、可引用的句子…">${esc(e0.note || '')}</textarea><small class="muted" id="rdNoteHint">自動儲存</small></div><div class="hlp-head"><b>我的重點</b><span class="muted small">${hs.length} 則</span><span class="spacer"></span><button class="icon-btn" data-action="rd-hl" aria-label="關閉">${icon('x')}</button></div>` +
    (hs.length ? hs.map(h => `<div class="hlp-item"><button class="hlp-go" data-action="hl-go" data-v="${h.k}"><span class="hl-dot hl-${h.color}"></span><small>第 ${h.p} 頁</small><span class="hlp-t" lang="en">${esc(h.text)}</span>${h.zh ? `<span class="hlp-zh">${esc(h.zh)}</span>` : ''}</button><button class="act" data-action="hl-del" data-id="${esc(RD.id)}" data-v="${h.k}">刪除</button><textarea class="hlp-memo" data-input="hl-note" data-v="${h.k}" rows="2" placeholder="在旁邊寫備註…">${esc(h.note || '')}</textarea></div>`).join('')
      : `<p class="muted small" style="padding:4px 2px">${RD.mode === 'page' ? '切換到「中英對照」或「只看中文」，選取英文句子就能劃重點。' : '選取任一段英文文字，在跳出的小視窗選顏色就能劃重點。'}</p>`);
  hydrateIcons();
}
async function hlGo(k) {
  const h = hlsOf(RD.id).find(x => x.k === k); if (!h) return;
  if (RD.mode === 'page') { RD.mode = 'bi'; RD.cur = h.p; await rdRender(); }
  const m = document.querySelector(`mark[data-hl="${k}"]`) || document.querySelector(`#rdBody .ph[data-p="${h.p}"]`);
  if (m) { m.scrollIntoView({ block: 'center', behavior: 'smooth' }); m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 1400); }
}
let selTimer, POP = null;
function hideSelPop() { const p = $('.sel-pop'); if (p) p.remove(); POP = null; }
function showPop(rect, html) {
  const old = $('.sel-pop'); if (old) old.remove(); const pop = document.createElement('div'); pop.className = 'sel-pop'; pop.innerHTML = html;
  pop.style.left = Math.max(12, Math.min(rect.left, innerWidth - 440)) + 'px';
  pop.style.top = (rect.bottom + 150 > innerHeight ? Math.max(12, rect.top - 150) : rect.bottom + 8) + 'px';
  document.body.appendChild(pop); hydrateIcons(); return pop;
}
async function popTranslate(pop, text, ctx) {
  const box = pop.querySelector('.sp-tr'); if (!box) return;
  try { const t = await translate(text); if (!pop.isConnected) return; box.textContent = t; ctx.zh = t; if (ctx.hk) { const h = hlsOf(RD.id).find(x => x.k === ctx.hk); if (h && !h.zh) { h.zh = t; saveState(); } } }
  catch (e) { if (pop.isConnected) box.textContent = '翻譯失敗：' + e.message; }
}
function onSelection() {
  if ($('#reader').hidden) return;
  const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return;
  const text = normT(sel.toString()); if (text.length < 3 || text.length > 2000) return;
  const a = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
  const f = sel.focusNode && (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentElement);
  const onPage = a && a.closest('.rd-page .tl');
  if (!a || !(a.closest('.rd-text') || onPage)) return;
  const pa = a.closest('.para'), pf = f && f.closest('.para');
  const inEn = pa && pa === pf && a.closest('.en') && f.closest('.en') && pa.querySelector('.en').textContent.includes(text);
  POP = { text, p: onPage ? +a.closest('.rd-page').dataset.p : pa ? +pa.dataset.p : 0, canHl: !!inEn, zh: null };
  const ctx = POP;
  const pop = showPop(sel.getRangeAt(0).getBoundingClientRect(), `<div class="sp-acts">${inEn ? `<span>劃重點</span>${Object.entries(HLC).map(([c, n]) => `<button class="sw hl-${c}" data-hlc="${c}" aria-label="${n}螢光筆"></button>`).join('')}<span class="sep"></span>` : pa && pa !== pf ? '<span>請在同一段內選取才能劃重點</span><span class="sep"></span>' : ''}<button data-sp="quote">${icon('quote')}引用</button><button data-sp="tbl">${icon('grid')}整理表</button><button data-sp="copy">複製</button></div><div class="sp-tr">翻譯中…</div>`);
  popTranslate(pop, text, ctx);
}
document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(onSelection, 450); });
document.addEventListener('pointerdown', ev => { if (ev.target.closest('.sel-pop')) ev.preventDefault(); else if (!ev.target.closest('mark.hl')) hideSelPop(); });

/* ================= Sheets ================= */
let lastFocus = null;
function openSheet(html) {
  lastFocus = document.activeElement;
  $('#sheet').innerHTML = `<button class="close" data-action="close-sheet" aria-label="關閉">${icon('x')}</button>` + html;
  $('#sheetWrap').hidden = false; hydrateIcons();
  setTimeout(() => { const f = $('#sheet').querySelector('button:not(.close), input:not([type=file]), a'); f && f.focus(); }, 30);
}
function closeSheet() { if ($('#sheetWrap').hidden) return; $('#sheetWrap').hidden = true; lastFocus && lastFocus.focus && lastFocus.focus(); }
function exportSheet() {
  const n = Object.values(S.lib).filter(e => e.saved).length; ui.expScope = 'lib';
  openSheet(`<h3>匯出書目</h3><p class="lead">選擇範圍與格式，檔案會直接下載。</p>
  <div class="seg" style="margin-bottom:14px"><button class="on" data-action="exp-scope" data-v="lib">我的書庫（${n}）</button>${isOpen() ? `<button data-action="exp-scope" data-v="all">全部文獻（${ALL.length}）</button>` : ''}</div>
  <div class="opt-list">
    <button class="opt" data-action="export" data-v="bibtex">${icon('quote')}<div><b>BibTeX (.bib)</b><small>LaTeX、Overleaf、JabRef</small></div></button>
    <button class="opt" data-action="export" data-v="ris">${icon('download')}<div><b>RIS (.ris)</b><small>EndNote、Zotero、Mendeley</small></div></button>
    <button class="opt" data-action="export" data-v="apa">${icon('note')}<div><b>APA 7 參考文獻 (.txt)</b><small>依字母排序，可直接貼進 Word</small></div></button>
    <button class="opt" data-action="export" data-v="csv">${icon('grid')}<div><b>Excel 表格 (.csv)</b><small>含閱讀狀態、評分、標籤與筆記</small></div></button>
    <button class="opt" data-action="export" data-v="md">${icon('book')}<div><b>Markdown 筆記 (.md)</b><small>每篇一節，附 APA 引用</small></div></button>
  </div>`);
}
function backupSheet() {
  openSheet(`<h3>備份與還原</h3><p class="lead">備份檔包含收藏、閱讀狀態、評分、標籤、筆記、專案、自行加入的文獻與搜尋紀錄。PDF 檔案不含在內。</p>
  <div class="opt-list">
    <button class="opt" data-action="backup">${icon('download')}<div><b>下載備份檔</b><small>litspace-backup-${today()}.json</small></div></button>
    <label class="opt" style="cursor:pointer">${icon('upload')}<div><b>從備份檔還原</b><small>會與目前資料合併，相同文獻以備份檔為準</small></div><input type="file" accept="application/json,.json" data-input="restore" hidden></label>
    ${MOVE.on ? `<button class="opt" data-action="move-old">${icon('book')}<div><b>從舊網址搬過來</b><small>搬收藏、筆記、專案和存在這個瀏覽器的檔案</small></div></button>` : ''}
  </div>`);
}
function citeSheet(a) {
  openSheet(`<h3>引用這篇文獻</h3>${a.review ? recordNotice(a) : ''}<p class="lead">${esc(a.t)}</p><div class="opt-list">${[['apa', 'APA 7'], ['apa-in', 'APA 文中引用'], ['mla', 'MLA 9'], ['chicago', 'Chicago'], ['bibtex', 'BibTeX'], ['ris', 'RIS']].map(([k, n]) => `<button class="opt" data-action="copy-fmt" data-v="${k}" data-id="${esc(a.id)}" style="align-items:flex-start">${icon('copy')}<div style="min-width:0"><b>${n}</b><small style="display:block;white-space:pre-wrap;word-break:break-word;font-family:${k === 'bibtex' || k === 'ris' ? 'ui-monospace,Consolas,monospace' : 'inherit'}">${esc(cite(a, k).slice(0, 240))}${cite(a, k).length > 240 ? '…' : ''}</small></div></button>`).join('')}</div>`);
}

/* ================= 快速搜尋 ================= */
let palSel = 0, palItems = [];
function openPalette() { lastFocus = document.activeElement; $('#paletteWrap').hidden = false; const i = $('#paletteInput'); i.value = ''; palSel = 0; renderPalette(); i.focus(); }
function closePalette() { $('#paletteWrap').hidden = true; }
function renderPalette() {
  const q = $('#paletteInput').value.trim();
  const cmds = navs().map(n => ({ t: n.n, s: '頁面', ic: n.i, run: () => go(n.h) }))
    .concat(!isOpen() ? [] : Object.entries(CATS).map(([k, c]) => ({ t: c.name, s: '分類', ic: c.icon, run: () => go('#/category/' + k) })))
    .concat([{ t: '匯出書目', s: '動作', ic: 'download', run: exportSheet }, { t: '切換深色／淺色', s: '動作', ic: 'moon', run: toggleTheme }, { t: '備份與還原', s: '動作', ic: 'upload', run: backupSheet }, { t: '比較文獻', s: '頁面', ic: 'compare', run: () => go('#/compare') }, { t: '我的帳號', s: '頁面', ic: 'book', run: () => go('#/account') }]);
  const cm = q ? cmds.filter(c => c.t.toLowerCase().includes(q.toLowerCase())) : cmds.slice(0, 7);
  const arts = q ? search(q).res.slice(0, 8) : ALL.slice().sort(byScore).slice(0, 5);
  palItems = cm.map(c => ({ ...c, kind: 'cmd' })).concat(arts.map(a => ({ kind: 'art', a, run: () => go('#/article/' + a.id) })));
  if (q) palItems.push({ kind: 'cmd', t: `搜尋「${q}」全部結果`, s: '搜尋', ic: 'search', run: () => { runSiteSearch(q); } });
  palSel = Math.max(0, Math.min(palSel, palItems.length - 1));
  let h = '', last = '';
  palItems.forEach((it, i) => {
    const g = it.kind === 'art' ? (q ? '文獻' : '熱門文獻') : '指令';
    if (g !== last) { h += `<div class="pal-group">${g}</div>`; last = g; }
    h += it.kind === 'art'
      ? `<button class="pal-item ${i === palSel ? 'sel' : ''}" data-pal="${i}">${cover(it.a, 'xs', false)}<div><div class="t">${esc(mainTitle(it.a))}</div><div class="s">${esc(it.a.j)} · ${it.a.y || '—'}</div></div></button>`
      : `<button class="pal-item ${i === palSel ? 'sel' : ''}" data-pal="${i}"><span class="pal-ic">${icon(it.ic)}</span><div><div class="t">${esc(it.t)}</div><div class="s">${it.s}</div></div></button>`;
  });
  $('#paletteList').innerHTML = h || '<div class="empty small">沒有結果</div>';
  const sel = $('#paletteList .sel'); sel && sel.scrollIntoView({ block: 'nearest' });
}

/* ================= 主題 ================= */
function applyTheme() {
  const dark = S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', dark);
  document.querySelectorAll('[data-action="theme"]').forEach(b => { const i = b.querySelector('.i'); if (i) i.innerHTML = `<svg viewBox="0 0 24 24">${P[dark ? 'sun' : 'moon']}</svg>`; const s = b.querySelector('span:not(.i)'); if (s) s.textContent = dark ? '淺色模式' : '深色模式'; });
  document.querySelector('meta[name=theme-color]').content = dark ? '#000000' : '#ffffff';
}
function toggleTheme() { S.theme = document.documentElement.classList.contains('dark') ? 'light' : 'dark'; saveState(); applyTheme(); }

/* ================= 事件 ================= */
function setLib(id, fn, msg) {
  const e = touch(id); fn(e); saveState();
  const r = parseHash().parts[0];
  if (r === 'library' || r === 'article') render(); else { refreshGet(id); renderNav(); }
  if (msg) toast(msg);
}
function toggleCompare(id) {
  id = String(id);
  if (!inCmp(id) && BYID.has(id) && S.compare.some(i=>BYID.has(i) && workKey(BYID.get(i)) === workKey(BYID.get(id)))) return toast('清單中已有相同 DOI 的文獻');
  if (inCmp(id)) S.compare = S.compare.filter(x => x !== id);
  else { if (S.compare.length >= 4) return toast('最多比較 4 篇，請先移除一篇'); S.compare.push(id); toast('已加入比較'); }
  saveState();
  const r = parseHash().parts[0];
  if (r === 'compare' || r === 'article') render();
  else {
    document.querySelectorAll(`.act[data-action="compare"][data-id="${CSS.escape(id)}"]`).forEach(b => { const on = inCmp(id); b.classList.toggle('on', on); b.innerHTML = icon('compare') + (on ? '已加入比較' : '加入比較'); });
    renderCmpBar();
  }
}
document.addEventListener('click', ev => {
  const ct = ev.target.closest('[data-copy-title]'); if (ct) copyTitle(ct.dataset.copyTitle);
  if ($('.menu-pop') && !ev.target.closest('.menu-pop') && !ev.target.closest('[data-action="acct-menu"]')) closeMenu();
  const pal = ev.target.closest('[data-pal]');
  if (pal) { const it = palItems[+pal.dataset.pal]; closePalette(); it && it.run(); return; }
  const sw = ev.target.closest('.sel-pop [data-hlc]');
  if (sw && POP && POP.canHl) { const h = addHighlight(POP.text, POP.p, sw.dataset.hlc, POP.zh); POP.hk = h.k; POP.canHl = false; getSelection().removeAllRanges(); const acts = $('.sel-pop .sp-acts'); if (acts) acts.innerHTML = '<span>✓ 已劃重點</span><span class="sep"></span><button data-sp="note">加備註</button><button data-sp="quote">引用</button><button data-sp="tbl">整理表</button><button data-sp="copy">複製</button>'; return; }
  const spb = ev.target.closest('.sel-pop [data-sp]');
  if (spb && POP) { if (spb.dataset.sp === 'copy') { copyText(POP.text); hideSelPop(); } else if (spb.dataset.sp === 'del') { delHighlight(RD.id, POP.hk); hideSelPop(); toast('已移除重點'); } else if (spb.dataset.sp === 'note') { const k = POP.hk; hideSelPop(); openHlNote(k); } else if (spb.dataset.sp === 'quote') { const q = { aid: RD.id, text: POP.text, zh: POP.zh, p: POP.p }; hideSelPop(); getSelection().removeAllRanges(); quoteSheet(q); } else if (spb.dataset.sp === 'tbl') { const q = { aid: RD.id, text: POP.text, zh: POP.zh, p: POP.p }; hideSelPop(); getSelection().removeAllRanges(); tbReaderSheet(q); } return; }
  const mk = ev.target.closest('#rdBody mark.hl');
  if (mk && getSelection().isCollapsed) { const h = hlsOf(RD.id).find(x => x.k === mk.dataset.hl); if (h) { POP = { text: h.text, hk: h.k, zh: h.zh, p: h.p }; const ctx = POP; const pop = showPop(mk.getBoundingClientRect(), `<div class="sp-acts"><span>重點・第 ${h.p} 頁</span><span class="sep"></span><button data-sp="note">${h.note ? '改備註' : '備註'}</button><button data-sp="quote">引用</button><button data-sp="tbl">整理表</button><button data-sp="del">移除重點</button><button data-sp="copy">複製</button></div>${h.note ? `<div class="sp-memo">✎ ${esc(h.note)}</div>` : ''}<div class="sp-tr">${h.zh ? esc(h.zh) : '翻譯中…'}</div>`); if (!h.zh) popTranslate(pop, h.text, ctx); } return; }
  const para = ev.target.closest('.para');
  if (para && !getSelection().toString()) { if (para.dataset.tr !== 'ok' && para.dataset.tr !== 'q') trPara(para); else if (RD.mode === 'bi') { const z = para.querySelector('.zh'); z.hidden = !z.hidden; } return; }
  if (ev.target.closest('[data-review-link]')) closeSheet();
  const t = ev.target.closest('[data-action]');
  if (!t) { const g = ev.target.closest('[data-go]'); if (g && !ev.target.closest('a')) go(g.dataset.go); return; }
  const act = t.dataset.action, v = t.dataset.v, id = t.dataset.id;
  if (t.tagName === 'A' && act !== 'save') return;
  switch (act) {
    case 'batch-open': batchSheet(); break;
    case 'batch-add': addBatch(); break;
    case 'export-choice': {
      const job=ui.pendingExport; if (!job || job.key !== KEY) break;
      closeSheet(); ui.pendingExport=null;
      if (job.fmt==='copy') copyRefs(job[v],true); else exportList(job[v],job.fmt,true);
      break;
    }
    case 'matrix-compare': matrixSheet(S.compare.map(x=>BYID.get(x)).filter(Boolean)); break;
    case 'matrix-results': matrixSheet(filteredVisible().res); break;
    case 'brief': meetingSheet(v,t.dataset.days || '7'); break;
    case 'brief-copy': copyText($('#brief-text').value); break;
    case 'brief-file': download('LitSpace-Meeting-'+today()+'.md',$('#brief-text').value,'text/markdown'); break;
    case 'watch-save': {
      openSheet(`<h3>儲存搜尋</h3><p class="lead">儲存目前的站內搜尋與條件。首頁會顯示新增篇數，資料保存在這台裝置。</p>
        <form class="form" data-form="watch"><label>追蹤名稱<input name="title" class="field" required maxlength="60" value="${esc((ui.q.trim() || CATS[ui.f.cat]?.name || (ui.f.j!=='all'?ui.f.j:'文獻追蹤')).slice(0,60))}"></label>
        <div class="sheet-actions"><button type="button" class="btn plain" data-action="close-sheet">取消</button><button type="submit" class="btn">儲存</button></div></form>`);break;
    }
    case 'watch-open': { const w=watches()[+v]; if (w) { closeSheet(); runSiteSearch(w.q,w.f); } break; }
    case 'watch-manage': manageWatches(); break;
    case 'watch-remove': watches().splice(+v,1); ui.delta=false; saveState(true); render(); manageWatches(); break;
    case 'watch-new': ui.delta=!ui.delta; ui.limit=30; updateSearch(); break;
    case 'watch-ack': {
      const w=matchingWatch(); if(w){ w.seen=filtered().res.map(workKey); ui.delta=false; saveState(true); render(); toast('已更新查看紀錄'); } break;
    }
    case 'save': { ev.preventDefault(); ev.stopPropagation(); const was = isSaved(id); setLib(id, e => { e.saved = !was; if (!was && !e.status) e.status = 'want'; }, was ? '已從書庫移除（筆記仍保留）' : '已加入書庫'); if (!was) keepWeekly(id); break; }
    case 'status': setLib(id, e => { e.status = e.status === v ? null : v; e.saved = true; }); break;
    case 'rate': setLib(id, e => { e.rating = e.rating === +v ? 0 : +v; e.saved = true; }); break;
    case 'untag': setLib(id, e => { e.tags = (e.tags || []).filter(x => x !== v); }); break;
    case 'compare': toggleCompare(id); break;
    case 'install': if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; updateInstallUi(); }); } break;
    case 'rd-hl': { const p = $('#rdHlp'); p.hidden = !p.hidden; if (!p.hidden) renderHlPanel(); break; }
    case 'hl-go': hlGo(v); break;
    case 'hl-del': delHighlight(id, v); break;
    case 'hl-to-note': { const a = BYID.get(id); const e = touch(id); const block = hlsOf(id).map(h => `・（第 ${h.p} 頁）${h.text}${h.zh ? `\n  譯：${h.zh}` : ''}${h.note ? `\n  備註：${h.note}` : ''}`).join('\n'); e.note = (e.note ? e.note.trimEnd() + '\n\n' : '') + '【PDF 重點】\n' + block; e.saved = true; saveState(); render(); toast('已加進筆記'); break; }
    case 'hide-rec': S.hide ||= {}; S.hide[id] = 1; saveState(); render(); toast('已移出推薦'); break;
    case 'unhide-all': S.hide = {}; saveState(); render(); break;
    case 'login-open': authSheet('login'); break;
    case 'register-open': authSheet('register'); break;
    case 'auth-mode': authSheet(v); break;
    case 'google': googleLogin(t); break;
    case 'pick-av-reg': ui.pickAv = +v; t.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); break;
    case 'av-edit': avSheet(); break;
    case 'av-set': { const k = t.dataset.k2, i = +v; if (k === 'part') { const slot = AV_PARTS[i][1]; ui.av[slot] = ui.av[slot] === i ? -1 : i; } else { if (k === 'role' && ui.av.color === AV_SKY[ui.av.role]) ui.av.color = AV_SKY[i]; ui.av[k] = i; } avDraw(`[data-k2="${k}"][data-v="${i}"]`); break; }
    case 'av-clear': Object.assign(ui.av, AV_NONE); avDraw('[data-action="av-save"]'); break;
    case 'av-rand': { const r = n => Math.floor(Math.random() * n); ui.av = { role: (ui.av.role + 1 + r(15)) % 16, color: r(7), top: r(4) - 1, spec: [-1, -1, 3, 4][r(4)], pin: [-1, -1, 5, 7][r(4)], tie: r(3) ? -1 : 6 }; avDraw('[data-action="av-rand"]'); break; }
    case 'av-save': { const n = avEnc(ui.av); if (AUTH.user) { AUTH.profile = { ...(AUTH.profile || {}), avatar: n }; rememberProfile(); pushNow(); } else { S.profile.avatar = n; saveState(); } closeSheet(); render(); toast('已更換頭像'); break; }
    case 'logout': AUTH.fb.A.signOut(AUTH.fb.auth).then(() => { toast('已登出'); go('#/'); }); break;
    case 'reset-pw': { const em = ($('#sheet input[name=email]') || {}).value; if (!em) { $('#authErr').textContent = '請先在上面輸入 Email'; break; } AUTH.fb.A.sendPasswordResetEmail(AUTH.fb.auth, em).then(() => { $('#authErr').textContent = ''; toast('已寄出重設密碼信，請查看信箱'); }, e => { $('#authErr').textContent = authMsg(e); }); break; }
    case 'reset-pw-me': AUTH.fb.A.sendPasswordResetEmail(AUTH.fb.auth, AUTH.user.email).then(() => toast('已寄出重設密碼信'), e => toast(authMsg(e))); break;
    case 'delete-account': openSheet(`<h3>刪除帳號？</h3><p class="lead">會刪除這個帳號，以及雲端上的收藏、筆記與閱讀紀錄，無法復原。這台電腦裡的 PDF 不受影響。</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" style="background:var(--danger)" data-action="delete-account-ok">刪除帳號</button></div>`); break;
    case 'delete-account-ok': (async () => { const { A, F, auth, db } = AUTH.fb; const u = AUTH.user; try { try { const mine = await F.getDocs(F.query(F.collection(db, 'reports'), F.where('uid', '==', u.uid))); await Promise.all(mine.docs.map(d => F.deleteDoc(F.doc(db, 'reports', d.id)))); } catch (e) { if (e.code !== 'permission-denied') throw e; } await F.deleteDoc(F.doc(db, 'users', u.uid)); await A.deleteUser(u); localStorage.removeItem('litsearch-u-' + u.uid); closeSheet(); toast('帳號已刪除'); go('#/today'); } catch (e) { closeSheet(); toast(authMsg(e), 4000); if (e.code === 'auth/requires-recent-login') pushNow(); } })(); break;
    case 'acct-menu': $('.menu-pop') ? closeMenu() : acctMenu(t); break;
    case 'menu-go': closeMenu(); go(v); break;
    case 'menu-lang': closeMenu(); langSheet(); break;
    case 'set-lang': if (v !== LANG) { localStorage.setItem('ls-lang', v); location.reload(); } else closeSheet(); break;
    case 'tutor': tutorSheet(+v, +(t.dataset.id || 0)); break;
    case 'close-sheet-go': closeSheet(); go(t.getAttribute('href')); break;
    case 'help-sec': ui.helpSec = v; render(); break;
    case 'upd-check': checkUpdate(true); break;
    case 'upd-now': applyUpdate(); break;
    case 'upd-later': UPD.later = true; noticeCard(); break;
    case 'upd-seen': UPD.fresh = false; noticeCard(); if (v === 'go') go('#/version'); break;
    case 'upd-auto': localStorage.setItem('ls-autoupd', autoUpd() ? '0' : '1'); render(); break;
    case 'rp-copy': { const d = ui.rp; if (!d.text.trim()) { toast('請先寫下發生什麼事'); break; } copyText([d.area, d.impact, d.text.trim(), d.diag ? diagText() : ''].filter(Boolean).join('\n')); break; }
    case 'adm-load': ADM.reports = null; render(); break;
    case 'adm-st': ADM.st = v; render(); break;
    case 'adm-days': ADM.days = +v; render(); break;
    case 'adm-done': (async () => { const r = ADM.reports.find(x => x.id === v); if (!r) return; const st = r.status === 'done' ? 'open' : 'done'; try { const { F, db } = AUTH.fb; await F.updateDoc(F.doc(db, 'reports', v), fpath('status'), st); r.status = st; render(); toast(st === 'done' ? '已標記處理完成' : '已改回待處理'); } catch (e) { toast(authMsg(e)); } })(); break;
    case 'adm-clear': (async () => { const g = ADM.groups[+v]; if (!g || !confirm(LANG === 'zh' ? '清除這個錯誤的紀錄？清除後無法復原。' : i18nText('清除這個錯誤的紀錄？清除後無法復原。'))) return; try { const { F, db } = AUTH.fb; await Promise.all(g.ids.map(id => F.deleteDoc(F.doc(db, 'errors', id)))); ADM.errors = ADM.errors.filter(e => !g.ids.includes(e.id)); render(); toast('已清除'); } catch (e) { toast(authMsg(e)); } })(); break;
    case 'menu-help': closeMenu(); go('#/help'); break;
    case 'menu-login': closeMenu(); if (AUTH.enabled) authSheet('login'); else go('#/account'); break;
    case 'menu-logout': closeMenu(); AUTH.fb.A.signOut(AUTH.fb.auth).then(() => { toast('已登出'); go('#/'); }); break;
    case 'menu-install': closeMenu(); if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; updateInstallUi(); }); } else go('#/account'); break;
    case 'int-open': interestSheet(); break;
    case 'int-done': prefOf().done = true; S.pref.updated = Date.now(); saveState(); closeSheet(); ui.rec = null; render(); break;
    case 'int-cat': { const p = prefOf(); p.cats = p.cats.includes(v) ? p.cats.filter(x => x !== v) : p.cats.concat(v); p.done = true; p.updated = Date.now(); saveState(); refreshInterest(); break; }
    case 'int-kw': { const p = prefOf(); if (p.kw.some(x => x.zh === v)) p.kw = p.kw.filter(x => x.zh !== v); else p.kw.push({ zh: v, en: (INTERESTS.find(i => i[0] === v) || [])[1] || v }); p.done = true; p.updated = Date.now(); saveState(); refreshInterest(); break; }
    case 'int-del': { const p = prefOf(); p.kw = p.kw.filter(x => x.zh !== v); p.updated = Date.now(); saveState(); refreshInterest(); break; }
    case 'rec-add': { const a = recAt(v); if (a && addCustom(a)) { renderNav(); updateRecs(); } break; }
    case 'rec-hide': { const a = recAt(v); if (a) { (S.hide ||= {})[recKey(a)] = 1; saveState(); updateRecs(); recTitles(); toast('已移出推薦'); } break; }
    case 'rec-more': { const L = (ui.rec || {})[v]; if (L) { L.more = true; updateRecs(); recTitles(); } break; }
    case 'rd-look': closeMenu(); rdLookSheet(); break;
    case 'rd-fig-page': RD.mode = 'page'; RD.cur = +v; rdRender(); break;
    case 'legal': legalSheet(v); break;
    case 'school-open': schoolSheet(t.dataset.t, t.dataset.doi); break;
    case 'school-set': { const p = prefOf(); p.school = v || ''; p.updated = Date.now(); saveState(); const want = ui.schoolFor; ui.schoolFor = null; if (v && want && SCHOOLS[v].copy) copyTitle(want[0]); if (v && want) window.open(SCHOOLS[v].full(...want), '_blank', 'noopener'); closeSheet(); render(); toast(v ? '已選擇' + SCHOOLS[v].name : '已取消選擇學校'); break; }
    case 'pv-ga': setCk(ckChoice() === 'all' ? 'min' : 'all'); toast(ckChoice() !== 'all' ? '已關閉匿名訪客統計' : noTrack() ? '瀏覽器開了「不要追蹤」，統計仍不會啟用' : '已開啟匿名訪客統計'); render(); noticeCard(); break;
    case 'pv-tr': S.tr = S.tr === 'builtin' ? 'google' : 'builtin'; builtin = null; saveState(); render(); toast(S.tr === 'google' ? '改用 Google 翻譯' : '改用瀏覽器內建翻譯（不外傳）'); break;
    case 'pv-live': { const p = prefOf(); p.live = p.live === false; p.updated = Date.now(); saveState(); ui.rec = null; render(); toast(p.live ? '已開啟線上推薦' : '已關閉線上推薦'); break; }
    case 'pv-share': S.sharePdf = S.sharePdf === false; saveState(); render(); { const ts = $('#sheet .team-sheet'); if (ts && !$('#sheetWrap').hidden) teamSheet(ts.dataset.pid); } toast(S.sharePdf ? '已開啟自動分享 PDF 給組員' : '已關閉：PDF 只留在自己電腦'); break;
    case 'rd-eye': { const p = rdpOf(); if (p.theme === 'green') p.theme = p.prev && p.prev !== 'green' ? p.prev : 'white'; else { p.prev = p.theme; p.theme = 'green'; } p.updated = Date.now(); saveState(); applyRdp(); t.setAttribute('aria-pressed', p.theme === 'green'); toast(p.theme === 'green' ? '已開啟護眼模式' : '已關閉護眼模式'); break; }
    case 'rdp': { const p = rdpOf(); const f = t.dataset.f; if (f === 'size') p.size = Math.max(12, Math.min(26, p.size + (+v))); else if (f === 'lh') p.lh = +v; else p[f] = v; p.updated = Date.now(); saveState(); applyRdp(); document.querySelectorAll('.rdp-box').forEach(b => { b.innerHTML = rdpHtml(); }); break; }
    case 'import-pdf': importSheet(v || ''); break;
    case 'pj-new': projNewSheet(id); break;
    case 'pj-pick': projPickSheet(id); break;
    case 'pj-toggle': { const p = projById(v); if (!p) break; if (p.items[id] !== undefined) { delete p.items[id]; p.updated = Date.now(); saveState(); } else projAdd(v, id); projPickSheet(id); if (parseHash().parts[0] === 'article') render(); break; }
    case 'pj-add-open': projAddSheet(v); break;
    case 'pj-add': projAdd(v, id, ui.pjFolder || ''); t.outerHTML = '<span class="badge ok">已加入</span>'; render(); break;
    case 'qt-copy': { const a = ui.quote && BYID.get(ui.quote.aid); if (a) copyText(quoteForms(a, ui.quote)[+v][1], '引用已複製，直接貼上即可'); break; }
    case 'qt-save': { const sel = $('#qtPj'); if (sel) quoteSave(sel.value); break; }
    case 'qt-reopen': { const p = projById(v); const x = p && (p.quotes || []).find(q => q.k === t.dataset.k2); if (x) quoteSheet({ ...x }); break; }
    case 'qt-del': { const p = projById(v); if (p) { p.quotes = (p.quotes || []).filter(q => q.k !== t.dataset.k2); p.updated = Date.now(); saveState(); render(); toast('已刪除這句引用'); } break; }
    case 'pj-remove': { const p = projById(v); if (p) { delete p.items[id]; p.updated = Date.now(); saveState(); render(); toast('已移出專案（書庫裡仍保留）'); } break; }
    case 'pj-folder': ui.pjFolder = v; render(); break;
    case 'pj-folder-new': folderSheet(v); break;
    case 'pj-folder-rename': folderSheet(v, ui.pjFolder); break;
    case 'pj-folder-del': { const p = projById(v); const f = p && p.folders.find(x => x.id === ui.pjFolder); if (!f) break; openSheet(`<h3>刪除資料夾「${esc(f.name)}」？</h3><p class="lead">裡面的文獻不會刪除，會移到「未分類」。</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" style="background:var(--danger)" data-action="pj-folder-del-ok" data-v="${esc(v)}">刪除資料夾</button></div>`); break; }
    case 'pj-folder-del-ok': { const p = projById(v); const fid = ui.pjFolder; p.folders = p.folders.filter(x => x.id !== fid); for (const k in p.items) if (p.items[k] === fid) p.items[k] = ''; p.updated = Date.now(); ui.pjFolder = ''; saveState(); closeSheet(); render(); break; }
    case 'pj-rename': projNewSheet(null, v); break;
    case 'pj-del': { const p = projById(v); if (isTeam(p)) { const own = p.owner === AUTH.user.uid; openSheet(`<h3>${own ? '刪除' : '退出'}共用專案「${esc(p.name)}」？</h3><p class="lead">${own ? '所有成員都會看不到這個專案，分享的 PDF 也會刪除，無法復原。各人書庫裡的文獻仍保留。' : '退出後就看不到這個專案，要再加入需要新的邀請連結。'}</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn danger" data-action="pj-del-ok" data-v="${esc(v)}">${own ? '刪除' : '退出'}</button></div>`); break; } openSheet(`<h3>刪除專案「${esc(p.name)}」？</h3><p class="lead">只刪除專案和資料夾分類；文獻、筆記與 PDF 仍留在書庫。</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" style="background:var(--danger)" data-action="pj-del-ok" data-v="${esc(v)}">刪除專案</button></div>`); break; }
    case 'pj-del-ok': { const p = projById(v); if (isTeam(p)) { const own = p.owner === AUTH.user.uid; (async () => { try { const { F, db } = AUTH.fb; if (own) { for (const [aid, f] of Object.entries(p.files)) for (let i = 0; i < f.n; i++) await F.deleteDoc(F.doc(db, 'teams', p.id, 'files', aid, 'parts', String(i))).catch(() => {}); await F.deleteDoc(F.doc(db, 'teams', p.id)); } else await teamUpdate(p.id, fpath('memberIds'), F.arrayRemove(AUTH.user.uid), fpath('members', AUTH.user.uid), F.deleteField()); closeSheet(); toast(own ? '已刪除共用專案' : '已退出共用專案'); go('#/projects'); } catch (e) { toast('失敗：' + authMsg(e), 4000); } })(); break; } S.proj = S.proj.filter(p => p.id !== v); saveState(); closeSheet(); toast('已刪除專案'); go('#/projects'); break; }
    case 'team-share': teamSheet(v); break;
    case 'team-create': teamCreateFrom(v); break;
    case 'team-copy': { const p = projById(v); if (p) copyText(inviteUrl(p), '邀請連結已複製，傳給組員就好'); break; }
    case 'team-recode': { const p = projById(v); if (p) teamUpdate(v, fpath('code'), randCode()).then(() => toast('已重設，舊連結失效'), e => toast(authMsg(e))); break; }
    case 'team-kick': { const p = projById(v); if (p) { const { F } = AUTH.fb; teamUpdate(v, fpath('memberIds'), F.arrayRemove(id), fpath('members', id), F.deleteField()).then(() => toast('已移除成員'), e => toast(authMsg(e))); } break; }
    case 'pj-copy-apa': copyRefs(projList(v)); break;
    case 'pj-export': exportList(projList(v), t.dataset.fmt); break;
    case 'pj-copy-in': copyText(apaSort(projList(v)).map(a => cite(a, 'apa-in')).join('；'), '文中引用已複製'); break;
    case 'edit-meta': metaSheet(id); break;
    case 'meta-doi': metaFromDoi(id, t); break;
    case 'cmp-clear': S.compare = []; saveState(); if (parseHash().parts[0] === 'compare') render(); else { renderCmpBar(); document.querySelectorAll('.act[data-action="compare"].on').forEach(b => { b.classList.remove('on'); b.innerHTML = icon('compare') + '加入比較'; }); } break;
    case 'cmp-full': if (S.compare.some(i => FULL[i])) S.compare.forEach(i => { delete FULL[i]; DB.del('tr', 'full2:' + i).catch(() => {}); }); ui.fullZh = false; runFullCompare(); break;
    case 'cmp-full-zh': if (!ui.fullZh) trFullCompare(); break;
    case 'tb-addcol': tbColSheet(v); break;
    case 'tb-col': tbColSheet(v, t.dataset.k2); break;
    case 'tb-colmv': { const tb = tblOf(v); const i = tb.cols.findIndex(c => c.k === t.dataset.k2); const j = i + +id; if (i < 0 || j < 0 || j >= tb.cols.length) break; [tb.cols[i], tb.cols[j]] = [tb.cols[j], tb.cols[i]]; tbTouch(tb); closeSheet(); render(); break; }
    case 'tb-coldel': { const tb = tblOf(v); const c = tb.cols.find(c => c.k === t.dataset.k2); if (!c) break; const n = Object.values(tb.cells).filter(x => x[c.k]).length; if (n && !confirm(`「${c.n}」欄有 ${n} 格內容，確定刪除？`)) break; tb.cols = tb.cols.filter(x => x !== c); Object.values(tb.cells).forEach(x => delete x[c.k]); tbTouch(tb); closeSheet(); render(); break; }
    case 'tb-pick': { const tb = tblOf(v); const p = projById(v); tb.off = {}; Object.entries(p.items).forEach(([aid, f]) => { if (t.dataset.k2 === 'none' || (t.dataset.k2 === 'f' && f !== id)) tb.off[aid] = true; }); ui.pickOpen = true; tbTouch(tb); render(); break; }
    case 'tb-view': tbvSet(t.dataset.k2, v); render(); break;
    case 'tb-export': tbExportSheet(v); break;
    case 'tb-fill': tbFillSheet(v, id, t.dataset.k2); break;
    case 'tb-put': { const f = ui.tbFill; if (!f) break; const s = f.src[+v]; tbAppend(f.pid, f.aid, f.k, tbText(s, t.dataset.k2)); closeSheet(); render(); toast('已放進表格'); break; }
    case 'tb-copy': { const html = tbTable(v); const txt = tbExportRows(v).map(r => r.map(x => String(x).replace(/\s+/g, ' ')).join('\t')).join('\n'); navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]).then(() => toast('已複製表格，可貼到 Word 或 Excel'), () => copyText(txt)); break; }
    case 'tb-xls': download(`${projById(v).name}-文獻整理表.xls`, `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>${tbTable(v, true)}</body></html>`, 'application/vnd.ms-excel'); break;
    case 'cmp-export': exportList(distinctWorks(S.compare.map(i => BYID.get(i)).filter(Boolean)), 'csv'); break;
    case 'note': ui.focusNote = true; go('#/article/' + id); break;
    case 'palette': openPalette(); break;
    case 'close-palette': closePalette(); break;
    case 'close-sheet': closeSheet(); break;
    case 'theme': toggleTheme(); break;
    case 'chart': ui.chart = v; ui.limit = 30; render(); break;
    case 'more': ui.limit += 30; if (parseHash().parts[0] === 'search') updateSearch(); else render(); break;
    case 'catSort': ui.catSort = v; render(); break;
    case 'catTopic': ui.catTopic = v || null; ui.catTopicFor = t.dataset.for; render(); break;
    case 'export-cat': exportList(ALL.filter(a => a.cat === v).sort(byScore), 'bibtex'); break;
    case 'search-term': runSiteSearch(v); break;
    case 'filter-journal': if (!isOpen()) { runSiteSearch(v); break; } ui.q = ''; ui.f = { ...DEF_F(), j: v }; go('#/search'); break;
    case 'toggle-f': ui.delta=false; ui.f[v] = !ui.f[v]; ui.limit = 30; render(); break;
    case 'reset-f': ui.delta=false; ui.f = DEF_F(); render(); break;
    case 'clear-q': ui.delta=false; ui.q = ''; $('#q').value = ''; updateSearch(); $('#q').focus(); break;
    case 'clear-history': S.history = []; saveState(); render(); break;
    case 'export-results': exportList(filteredVisible().res, 'bibtex'); break;
    case 'abs': ui.abs = v; render(); break;
    case 'abs-more': ui.absOpen = true; render(); break;
    case 'tr-abs': { const a = BYID.get(id); t.innerHTML = '<span class="spinner inline"></span> 翻譯中…'; translate(a.en).then(x => { ui.absTr[id] = x; render(); }).catch(e => { toast('翻譯失敗：' + e.message); t.innerHTML = icon('translate') + '翻譯成中文'; }); break; }
    case 'cite': { ui.cite = v; const a = BYID.get(parseHash().parts[1]); $('#citeText').textContent = cite(a, v); t.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); break; }
    case 'copy-cite': copyText($('#citeText').textContent, '引用已複製'); break;
    case 'copy-fmt': copyText(cite(BYID.get(id), v), '引用已複製'); closeSheet(); break;
    case 'open-cite': citeSheet(BYID.get(parseHash().parts[1])); break;
    case 'share': { const url = siteUrl() + '#/article/' + id; copyText(url, '連結已複製'); break; }
    case 'delete-custom': openSheet(`<h3>刪除這篇自行加入的文獻？</h3><p class="lead">${esc(BYID.get(id).t)}</p><p class="small muted">筆記、評分與 PDF 也會一起刪除，無法復原。</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" style="background:var(--danger)" data-action="confirm-delete" data-id="${esc(id)}">刪除</button></div>`); break;
    case 'confirm-delete': S.custom = S.custom.filter(a => a.id !== id); delete S.lib[id]; delete S.pdfs[id]; S.compare = S.compare.filter(x => x !== id); DB.del('pdf', id).catch(() => {}); saveState(); rebuildIndex(); closeSheet(); toast('已刪除'); go('#/library'); break;
    case 'pdf-save': savePdf(id, t); break;
    case 'pdf-download': DB.get('pdf', String(id)).then(b => b ? downloadBlob(S.pdfs[id].name || 'paper.pdf', b) : toast('找不到存檔')); break;
    case 'pdf-remove': openSheet(`<h3>從書庫移除這份 PDF？</h3><p class="lead">只會刪除存在瀏覽器裡的 PDF 檔，收藏與筆記會保留。</p><div class="sheet-actions"><button class="btn soft" data-action="close-sheet">取消</button><button class="btn" style="background:var(--danger)" data-action="pdf-remove-ok" data-id="${esc(id)}">移除 PDF</button></div>`); break;
    case 'pdf-remove-ok': DB.del('pdf', String(id)).catch(() => {}); delete S.pdfs[id]; saveState(); closeSheet(); toast('已移除 PDF'); render(); break;
    case 'rd-close': if (history.length > 1 && current) history.back(); else go('#/article/' + RD.id); break;
    case 'rd-mode': RD.mode = v; rdRender(); break;
    case 'rd-zoom': RD.zoom = Math.max(0.6, Math.min(2.2, RD.zoom + (+v) * 0.2)); rdRender(); break;
    case 'rd-auto': RD.auto = !RD.auto; t.innerHTML = icon('translate') + (RD.auto ? '自動翻譯：開' : '自動翻譯'); if (RD.auto) document.querySelectorAll('#rdBody .para').forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight + 300 && r.bottom > -300) trPara(el); }); break;
    case 'libFilter': ui.libFilter = v; render(); break;
    case 'libTag': ui.libTag = v || null; render(); break;
    case 'open-export': exportSheet(); break;
    case 'open-backup': backupSheet(); break;
    case 'move-old': moveStart(); break;
    case 'move-no': localStorage.setItem('ls-moved', '1'); noticeCard(); break;
    case 'exp-scope': ui.expScope = v; t.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); break;
    case 'export': closeSheet(); exportList(ui.expScope === 'all' ? ALL.slice().sort(byScore) : Object.entries(S.lib).filter(([i, e]) => e.saved && BYID.get(i)).map(([i]) => BYID.get(i)), v); break;
    case 'backup': download(`litspace-backup-${today()}.json`, JSON.stringify({ app: 'LitSpace', exportedAt: new Date().toISOString(), lib: S.lib, custom: S.custom, history: S.history, proj: S.proj, tbl: S.tbl || {}, watches: watches() }, null, 2), 'application/json'); closeSheet(); break;
    case 'ext': ui.ext = v; ext.err = ''; render(); break;
    case 'ext-journal': extJournalSheet(); break;
    case 'ext-jpick': extJournalSearch(v, true); break;
    case 'ext-jset': ext.jid = v; ext.jname = t.dataset.k2; closeSheet(); render(); if (ext.q || ext.au) runOpenAlex(); break;
    case 'ext-jclear': ext.jid = ''; ext.jname = ''; render(); if (ext.q || ext.au) runOpenAlex(); break;
    case 'ext-oa': ext.oa = !ext.oa; render(); if (ext.q || ext.au) runOpenAlex(); break;
    case 'ext-reset': Object.assign(ext, { au: '', from: yrDef(), to: '', jid: '', jname: '', jn: '', method: '', type: '', cite: '', oa: false }); render(); if (ext.q || ext.au) runOpenAlex(); break;
    case 'ext-au': ui.q = ext.q = ''; ext.results = null; setExtAu(v); break;
    case 'ext-term': ext.q = v; ui.q = v; render(); runOpenAlex(); break;
    case 'scope': ev.preventDefault(); ui.scope = v; if (v === 'world' && ui.q.trim() && ext.q !== ui.q.trim()) { ext.q = ui.q.trim(); ext.results = null; setTimeout(runOpenAlex, 0); } if (location.hash.split('?')[0] !== '#/search') go('#/search'); else render(); break;
    case 'ext-more': extMore(); break;
    case 'ext-prev': if (ext.st && ext.st.bi) extShowBatch(ext.st.bi - 1); break;
    case 'ext-add': { const n = addCustom(ext.results[+v]); if (n) { updateExt(); renderNav(); } break; }
    case 'preview-add': { const n = addCustom(ext.preview); if (n) go('#/article/' + n.id); break; }
    case 'ins-cat': go('#/category/' + v); break;
    case 'ins-journal': ui.q = ''; ui.f = { ...DEF_F(), j: v }; go('#/search'); break;
    case 'ins-author': case 'ins-method': ui.q = act === 'ins-method' && v === '未標註' ? '' : (act === 'ins-method' ? v.replace(/研究$/, '') : v.split(' ').pop()); ui.f = DEF_F(); go('#/search'); break;
    case 'ins-year': ui.q = ''; ui.f = { ...DEF_F(), year: v === '2019 前' || +v < 2024 ? 'old' : v, sort: 'new' }; go('#/search'); break;
    case 'ins-lib': ui.libFilter = { '想讀': 'want', '閱讀中': 'reading', '已讀': 'done', '有筆記': 'notes', 'PDF 可閱讀': 'pdf' }[v]; go('#/library'); break;
  }
});
let noteTimer, qTimer;
document.addEventListener('input', ev => {
  if(ev.target.matches('textarea[name=ids]')) {ui.batch=null; $('#batch-result').textContent='';}
  const t = ev.target, k = t.dataset.input; if (!k) return;
  if (k === 'q') { ui.delta=false; ui.q = t.value; ui.limit = 30; if (ev.isComposing) return; clearTimeout(qTimer); qTimer = setTimeout(updateSearch, 120); }
  else if (k === 'note') {
    clearTimeout(noteTimer); const id = t.dataset.id; $('#saveHint').textContent = '儲存中…';
    noteTimer = setTimeout(() => { const e = touch(id); e.note = t.value; if (t.value) e.saved = true; saveState(); $('#saveHint').textContent = '已自動儲存 ' + new Date().toLocaleTimeString(LOC); refreshGet(id); }, 400);
  } else if (k === 'hl-note') {
    clearTimeout(noteTimer); const hk = t.dataset.v;
    noteTimer = setTimeout(() => { const e = S.lib[RD.id]; const h = e && (e.hl || []).find(x => x.k === hk); if (!h) return; h.note = t.value.trim(); e.updated = Date.now(); saveState(); const m = document.querySelector(`mark[data-hl="${hk}"]`); if (m) { m.classList.toggle('has-note', !!h.note); m.title = h.note ? '備註：' + h.note : ''; } }, 400);
  } else if (k === 'rd-note') {
    clearTimeout(noteTimer); const id = t.dataset.id; const hint = $('#rdNoteHint'); if (hint) hint.textContent = '儲存中…';
    noteTimer = setTimeout(() => { const e = touch(id); e.note = t.value; e.saved = true; saveState(); if (hint) hint.textContent = '已自動儲存 ' + new Date().toLocaleTimeString(LOC); }, 400);
  } else if (k === 'pj-q') { ui.pjQ = t.value; const el = $('#pjAddList'); if (el) { el.innerHTML = projAddList(t.dataset.pid); hydrateIcons(); } }
  else if (k.startsWith('ext.')) ext[k.slice(4)] = t.value;
});
document.addEventListener('compositionend', ev => { if (ev.target.dataset && ev.target.dataset.input === 'q') { ui.q = ev.target.value; clearTimeout(qTimer); qTimer = setTimeout(updateSearch, 60); } });
document.addEventListener('change', ev => {
  const t = ev.target, k = t.dataset.input; if (!k) return;
  if (k === 'tr-to') { localStorage.setItem('ls-trto', t.value); builtin = null; trMem.clear(); document.querySelectorAll('.para').forEach(p => { if (p.dataset.tr === 'ok') { p.dataset.tr = ''; const z = p.querySelector('.zh'); if (z) { z.hidden = true; z.textContent = ''; } } }); toast('之後的翻譯會用新的語言'); return; }
  if (k === 'chartCat') { ui.chartCat = t.value; ui.limit = 30; render(); }
  else if (k === 'tb-sort') { tbvSet('sort', t.value); render(); }
  else if (k === 'tb-pick') { const tb = tblOf(t.dataset.v); if (t.checked) delete tb.off[t.dataset.id]; else tb.off[t.dataset.id] = true; ui.pickOpen = true; tbTouch(tb); render(); }
  else if (k === 'tb-pj') { ui.tbPj = t.value; tbReaderSheet(ui.tbQ); }
  else if (k.startsWith('f.')) { ui.delta=false; ui.f[k.slice(2)] = t.value; ui.limit = 30; render(); }
  else if (k === 'libSort') { ui.libSort = t.value; render(); }
  else if (k === 'ext.au') setExtAu(t.value);
  else if (['ext.from', 'ext.to', 'ext.sort', 'ext.method', 'ext.type', 'ext.cite'].includes(k)) { ext[k.slice(4)] = t.value; if (k === 'ext.from') { ext.from = /^\d{4}$/.test(t.value) ? t.value : 'all'; localStorage.setItem('ls-year', ext.from); } if (parseHash().parts[0] === 'search') render(); if (ext.q || ext.au) runOpenAlex(); }
  else if (k === 'tr-engine') { S.tr = t.value; saveState(); builtin = null; document.querySelectorAll('.para').forEach(el => { if (el.dataset.tr !== 'q') { el.dataset.tr = ''; const z = el.querySelector('.zh'); z.hidden = true; z.textContent = ''; } }); toast(S.tr === 'google' ? '改用 Google 翻譯（文字會送到 Google）' : '改用瀏覽器內建翻譯（不外傳）'); }
  else if (k === 'pdf-file') importPdf(t.dataset.id, t.files[0]);
  else if (k === 'pdf-new') importNewPdfs(t.files, t.dataset.pid || '');
  else if (k === 'pj-move') { const p = projById(t.dataset.pid); if (p) { p.items[t.dataset.id] = t.value; p.updated = Date.now(); saveState(); render(); toast('已移動'); } }
  else if (k === 'batch-file') {
    const file = t.files[0]; if(!file)return;
    if(file.size>5000000)return toast('請選擇小於 5 MB 的檔案');
    file.text().then(raw=>{
      if (!t.isConnected) return;
      const ids = batchIds(raw);
      t.form.elements.ids.value = ids.join('\n');
      $('#batch-result').textContent = '讀取到 '+ids.length+' 個不同 DOI。請先檢查清單。';
      ui.batch=null;
    }).catch(()=>toast('無法讀取檔案'));
  }
  else if (k === 'restore') {
    const file = t.files[0]; if (!file) return;
    file.text().then(txt => {
      const d = JSON.parse(txt); if (!d || typeof d.lib !== 'object') throw new Error('格式不符');
      Object.assign(S.lib, d.lib);
      (d.custom || []).forEach(c => { if (c && c.id && c.t && !S.custom.some(x => x.id === c.id)) S.custom.push(c); });
      if (Array.isArray(d.history)) S.history = [...new Set(d.history.concat(S.history))].slice(0, 8);
      mergeState(S, { proj: d.proj || [], tbl: d.tbl || {} });
      if(Array.isArray(d.watches)) for(const w of d.watches) {
        if(!w || typeof w.q!=='string'||!w.f||!Array.isArray(w.seen)||typeof w.name!=='string')continue;
        if(!watches().some(old=>watchKey(old.q,old.f)===watchKey(w.q,w.f)))watches().push(w);
      }
      saveState(); rebuildIndex(); closeSheet(); toast('已還原備份'); render();
    }).catch(e => toast('還原失敗：' + e.message));
  }
});
['dragover', 'dragleave', 'drop'].forEach(type => document.addEventListener(type, ev => {
  const d = ev.target.closest && ev.target.closest('[data-drop]'); if (!d) { if (type !== 'dragleave') ev.preventDefault(); return; }
  ev.preventDefault();
  d.classList.toggle('over', type === 'dragover');
  if (type === 'drop') { if (d.dataset.drop === '__new') importNewPdfs(ev.dataTransfer.files, d.dataset.pid || ''); else importPdf(d.dataset.drop, ev.dataTransfer.files[0]); }
}));
document.addEventListener('keydown', ev => {
  const t = ev.target;
  if (t.dataset && t.dataset.input === 'tag' && ev.key === 'Enter') { ev.preventDefault(); const v = t.value.trim().replace(/^#/, ''); if (!v) return; const e = touch(t.dataset.id); e.tags = [...new Set((e.tags || []).concat(v))]; e.saved = true; saveState(); render(); return; }
  if (t.id === 'q' && ev.key === 'Enter') { pushHistory(t.value); t.blur(); return; }
  if (!$('#paletteWrap').hidden) {
    if (ev.key === 'Escape') { closePalette(); lastFocus && lastFocus.focus && lastFocus.focus(); return; }
    if (ev.key === 'ArrowDown') { ev.preventDefault(); palSel = Math.min(palSel + 1, palItems.length - 1); renderPalette(); }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); palSel = Math.max(palSel - 1, 0); renderPalette(); }
    if (ev.key === 'Enter') { ev.preventDefault(); const it = palItems[palSel]; closePalette(); it && it.run(); }
    return;
  }
  if ($('.menu-pop') && ev.key === 'Escape') { closeMenu(); $('#acctChip').focus(); return; }
  if (!$('#sheetWrap').hidden && ev.key === 'Escape') { closeSheet(); return; }
  if (!$('#reader').hidden && ev.key === 'Escape') { $('[data-action="rd-close"]').click(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette(); return; }
  if (!/INPUT|TEXTAREA|SELECT/.test(t.tagName) && ev.key === '/' && $('#reader').hidden) { ev.preventDefault(); go('#/search'); setTimeout(() => $('#q') && $('#q').focus(), 30); }
});
$('#paletteInput').addEventListener('input', () => { palSel = 0; renderPalette(); });
document.addEventListener('submit', ev => {
  const f = ev.target.dataset.form; if (!f) return; ev.preventDefault();
  const fd = Object.fromEntries(new FormData(ev.target)); const sb = ev.target.querySelector('[type=submit]');
  if (f === 'batch') { checkBatch(fd.ids); return; }
  if (f === 'quick-find') { if(fd.query.trim())runSiteSearch(fd.query); return; }
  if (f === 'new-matrix') { saveMatrix(fd); return; }
  if (f === 'watch') {
    if (!fd.title.trim()) return toast('請輸入追蹤名稱');
    if (!matchingWatch()) watches().unshift({name:fd.title.trim(), q:ui.q, f:{...ui.f}, seen:filtered().res.map(workKey)});
    saveState(true); closeSheet(); render(); toast('已儲存搜尋'); return;
  }
  if (f === 'report') { rpRead(ev.target); sendReport(sb); return; }
  if (f === 'login') return doAuth(() => AUTH.fb.A.signInWithEmailAndPassword(AUTH.fb.auth, fd.email.trim(), fd.password), sb);
  if (f === 'register') { AUTH.pending = { name: fd.name.trim(), avatar: ui.pickAv || 0 }; return doAuth(async () => { const c = await AUTH.fb.A.createUserWithEmailAndPassword(AUTH.fb.auth, fd.email.trim(), fd.password); await AUTH.fb.A.updateProfile(c.user, { displayName: fd.name.trim() }); AUTH.fb.A.sendEmailVerification(c.user).catch(() => {}); }, sb); }
  if (f === 'profile') { const n = (fd.name || '').trim().slice(0, 40); if (AUTH.user) { AUTH.profile = { ...(AUTH.profile || {}), name: n || me().name }; rememberProfile(); pushNow(); } else { S.profile.name = n; saveState(); } render(); toast('已儲存'); return; }
  if (f === 'int-add') { const inp = ev.target.kw; const v = inp.value; inp.value = ''; addInterestKw(v); return; }
  if (f === 'pj-join') { const m = String(fd.link || '').trim().match(/(?:#\/)?join\/([^/\s?#]+)\/([^/\s?#]+)/); if (!m) return toast('看起來不是邀請連結，請確認是組員按「複製邀請連結」給你的那一串', 4000); go(`#/join/${m[1]}/${m[2]}`); return; }
  if (f === 'tb-col') { const pid = ev.target.dataset.v, k = ev.target.dataset.k2, tb = tblOf(pid); const n = fd.name.trim(); if (!n) return; if (k) tb.cols.find(c => c.k === k).n = n; else tb.cols.push({ k: 'c' + Date.now().toString(36), n }); tbTouch(tb); closeSheet(); render(); return; }
  if (f === 'tb-newpj') { const name = fd.name.trim(); if (!name) return; const p = projCreate(name, ''); ui.tbPj = p.id; tbReaderSheet(ui.tbQ); return; }
  if (f === 'tb-reader') { const q = ui.tbQ; const pid = fd.pj; const tb = tblOf(pid); let k = fd.col; if (k === '__new') { const n = (fd.newcol || '').trim(); if (!n) return toast('請填新欄位名稱'); k = 'c' + Date.now().toString(36); tb.cols.push({ k, n }); }
    const p = projById(pid); if (p.items[q.aid] === undefined) projAdd(pid, q.aid); delete tb.off[q.aid];
    tbAppend(pid, q.aid, k, tbText({ text: q.text, zh: q.zh, p: q.p }, fd.lang === 'zh' && q.zh ? 'zh' : 'en')); ui.tbPj = pid; closeSheet(); toast(`已放進「${p.name}」整理表的「${tb.cols.find(c => c.k === k).n}」`); return; }
  if (f === 'qt-proj') { const name = ev.target.name.value.trim(); if (!name) return; const p = projCreate(name, ''); quoteSave(p.id); return; }
  if (f === 'proj') { const n = (fd.name || '').trim().slice(0, 60); if (!n) return toast('請輸入專案名稱'); if (ev.target.dataset.pid) { const p = projById(ev.target.dataset.pid); p.name = n; p.desc = (fd.desc || '').trim(); p.updated = Date.now(); saveState(); closeSheet(); render(); return; } const p = projCreate(n, (fd.desc || '').trim()); if (ev.target.dataset.aid) { projAdd(p.id, ev.target.dataset.aid); projPickSheet(ev.target.dataset.aid); render(); } else { closeSheet(); go('#/project/' + p.id); } return; }
  if (f === 'folder') { const p = projById(ev.target.dataset.pid); const n = (fd.name || '').trim().slice(0, 40); if (!p || !n) return; if (ev.target.dataset.fid) p.folders.find(x => x.id === ev.target.dataset.fid).name = n; else { const fo = { id: 'f' + Date.now().toString(36), name: n }; p.folders.push(fo); ui.pjFolder = fo.id; } p.updated = Date.now(); saveState(); closeSheet(); render(); return; }
  if (f === 'meta') { const a = S.custom.find(x => x.id === ev.target.dataset.id); if (!a) return; const doi = (fd.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim(); Object.assign(a, { t: fd.t.trim() || a.t, tz: fd.tz.trim() || null, au: fd.au.trim(), y: fd.y ? Number(fd.y) : null, j: fd.j.trim() || '未知來源', ja: abbrJ(fd.j.trim()), v: fd.v.trim() || null, p: fd.p.trim() || null, doi: doi || null, url: a.url || (doi ? 'https://doi.org/' + doi : null), chk: false }); saveState(); rebuildIndex(); closeSheet(); render(); toast('書目已更新'); return; }
  if (f === 'oa') runOpenAlex();
  if (f === 'ext-jn') { ext.jn = (fd.jn || '').trim(); if (ext.jn) extJournalSearch(ext.jn); return; }
  if (f === 'world') { ext.q = ui.q.trim(); if (!ext.q && !ext.au) return; if (ext.q) pushHistory(ext.q); runOpenAlex(); return; }
  else if (f === 'doi') runDoi();
  else if (f === 'manual') {
    const d = Object.fromEntries(new FormData(ev.target)); if (!d.t.trim()) return toast('請輸入標題');
    const zh = /[一-鿿]/.test(d.abs);
    const a = addCustom({ t: d.t.trim(), tz: d.tz, au: d.au, y: d.y, v: d.v, p: d.p, j: d.j, doi: (d.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim() || null, url: d.url, cat: d.cat, zh: zh ? d.abs : null, en: zh ? null : d.abs || null, topic: '手動新增' });
    if (a) go('#/article/' + a.id);
  }
});
$('#backBtn').addEventListener('click', () => { if (history.length > 1) history.back(); else go('#/today'); });
window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', window.scrollY > 30), { passive: true });
window.addEventListener('hashchange', () => { if (catchUnlock()) tryUnlock(); render(); });
window.addEventListener('hashchange', statsPage);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => !S.theme && applyTheme());

/* ================= 啟動 ================= */
window.LitMeet?.init({
  siteUrl,name:()=>me().name,avatar:()=>+me().avatar||0,avatarHtml:(n,s)=>avatar(n,s),esc,toast,render,copyText,loadScript,
  team:id=>isTeam(projById(id)),
  async ring(id,token) {
    const uid=AUTH.user?.uid;
    if(!uid || !isTeam(projById(id)))throw new Error('請登入共用專案');
    const {F,db}=AUTH.fb;
    await F.updateDoc(F.doc(db,'teams',id),fpath('rings',uid),{token,time:Date.now()});
  },
  async cancel(id,token) {
    const uid=AUTH.user?.uid;
    if(!uid || projById(id)?.rings?.[uid]?.token!==token)return;
    const {F,db}=AUTH.fb;
    try{await F.updateDoc(F.doc(db,'teams',id),fpath('rings',uid),F.deleteField());}catch{}
  }
});
(async () => {
  const seen = localStorage.getItem('ls-ver'); UPD.fresh = seen !== APP_VER && !!(seen || localStorage.getItem(GUEST)); localStorage.setItem('ls-ver', APP_VER);
  catchGoogle(); catchUnlock(); loadState(); applyTheme(); applyRdp();
  await Promise.all([loadLegacy(), setVault(S.vk)]);
  rebuildIndex(); initAuth();
  // 上次有開文獻庫的裝置：等登入狀態確認後再畫，避免先閃一下搜尋頁
  if (localStorage.getItem('ls-home') === 'today' && AUTH.enabled && !AUTH.ready) { view.innerHTML = '<div class="spinner"></div>'; renderNav(); setTimeout(() => { if (!AUTH.ready) render(); }, 4000); }
  else render();
  checkProxy(); i18nInit(); tryUnlock();
  noticeCard(); setTimeout(autoCheck, 5000); setInterval(() => { noticeCard(); autoCheck(); }, 60000);
  document.addEventListener('visibilitychange', autoCheck); window.addEventListener('hashchange', noticeCard);
})();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(e => console.warn('離線功能未啟用', e));
window.addEventListener('offline', () => toast('目前離線：書庫、筆記與已存的 PDF 仍可使用'));
})();
