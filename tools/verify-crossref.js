// 用 Crossref／doi.org 核對 data.js 每一篇的 DOI、題名、作者、期刊、年份、卷期頁碼
// 用法：node tools/verify-crossref.js [快取資料夾]
//  - 對得上的：書目改成出版社登錄的正式資料，標「書目已比對」(ver)
//  - DOI 錯但題名查得到的：換成正確 DOI
//  - DOI 不存在、題名也查不到的：拿掉 DOI，標「書目待確認」(chk) 並寫原因，不刪除
//  - 同一個 DOI 重複的：只留一筆，其他編號寫進 LS_ALIAS（舊連結和書庫會自動轉過去）
//  結果寫回 data.js，並輸出 tools/verify-report.md
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const CACHE = process.argv[2] || path.join(__dirname, '.xref-cache');
fs.mkdirSync(CACHE, { recursive: true });
const src = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8');
const head = src.split('\n')[0];
const m = src.match(/window\.LS_DATA=(\[.*?\]);\nwindow\.LS_SEED_NOTES=(.*?);\n/s);
const DATA = JSON.parse(m[1]), NOTES = JSON.parse(m[2]);
const oldAlias = (src.match(/window\.LS_ALIAS=(\{.*?\});/s) || [, '{}'])[1];
const ALIAS = JSON.parse(oldAlias);
const UA = { 'User-Agent': 'LitSearch-verify/1.0' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const JNAME = { 'MIS Quarterly': 'MISQ', 'Information Systems Research': 'ISR', 'Decision Support Systems': 'DSS', 'Information & Management': 'I&M', 'Information Systems Journal': 'ISJ', 'Journal of Management Information Systems': 'JMIS', 'Journal of the Association for Information Systems': 'JAIS', 'Journal of Strategic Information Systems': 'JSIS', 'The Journal of Strategic Information Systems': 'JSIS', 'European Journal of Information Systems': 'EJIS', 'Journal of Information Technology': 'JIT' };
const TOP = new Set(Object.values(JNAME));
const abbr = name => { const w = name.replace(/[^A-Za-z\s&]/g, ' ').split(/\s+/).filter(x => x && !/^(of|the|and|in|for|on)$/i.test(x)); return w.length ? w.map(x => x[0].toUpperCase()).join('').slice(0, 4) : name.slice(0, 2); };
const nd = d => (d || '').toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim();
const isDoi = d => /^10\.\d{4,9}\/\S+$/.test(d);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const strip = s => (s || '').replace(/<[^>]+>/g, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim();
const PRE = { '10.2139': 'SSRN', '10.31219': 'OSF Preprints', '10.31234': 'PsyArXiv', '10.48550': 'arXiv', '10.21203': 'Research Square' };
const norm = s => strip(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => norm(s).split(' ').filter(w => w.length > 2);
const sim = (a, b) => { const x = new Set(words(a)), y = new Set(words(b)); if (!x.size || !y.size) return 0; let i = 0; x.forEach(w => y.has(w) && i++); return 2 * i / (x.size + y.size); };
const sameStart = (a, b) => { const x = words(a), y = words(b); return x.length >= 2 && y.length >= 2 && x[0] === y[0] && x[1] === y[1]; };

async function getJson(url, file) {
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let t = 0; t < 4; t++) {
    try { const r = await fetch(url, { headers: UA }); if (r.status === 404) { const v = { notfound: true }; if (file) fs.writeFileSync(file, JSON.stringify(v)); return v; }
      if (!r.ok) throw new Error(r.status); const v = await r.json(); if (file) fs.writeFileSync(file, JSON.stringify(v.message || v)); await sleep(120); return v.message || v; } catch (e) { await sleep(1500 * (t + 1)); }
  }
  return null;
}
const work = d => getJson('https://api.crossref.org/works/' + encodeURIComponent(d), path.join(CACHE, encodeURIComponent(d) + '.json'));
const search = (id, t) => getJson('https://api.crossref.org/works?rows=3&select=DOI,title,type,container-title&query.bibliographic=' + encodeURIComponent(t), path.join(CACHE, 'q-' + encodeURIComponent(String(id)) + '.json'));

function apply(a, w) {
  const pre = PRE[w.DOI.toLowerCase().split('/')[0]];
  const j = (w.type === 'posted-content' ? (pre || strip((w.institution || [{}])[0].name) || 'Preprint') : strip((w['container-title'] || [])[0])) || a.j;
  const au = (w.author || []).map(x => strip([x.given, x.family].filter(Boolean).join(' ') || x.name)).filter(Boolean);
  const dp = ((w['published-print'] || w['published-online'] || w.issued || {})['date-parts'] || [[]])[0];
  const before = { t: a.t, au: a.au, y: a.y, j: a.j, doi: a.doi };
  a.t = strip((w.title || [])[0]) + ((w.subtitle || [])[0] && !norm(w.title[0]).includes(norm(w.subtitle[0])) ? ': ' + strip(w.subtitle[0]) : '') || a.t;
  if (sim(before.t, a.t) < 0.8) a.tz = null;   // 題名換了，舊的中文標題就不準，改由網站重新翻譯
  if (au.length) a.au = au.join(', ');
  if (dp[0]) a.y = dp[0];
  if (j && j !== a.j) { a.j = j; a.ja = JNAME[j] || abbr(j); a.top = TOP.has(a.ja); }
  a.v = w.volume ? w.volume + (w.issue ? `(${w.issue})` : '') : null;
  a.p = w.page ? w.page.replace(/-/g, '–') : (/^[A-Za-z]?\d{1,7}$/.test(w['article-number'] || '') ? w['article-number'] : null);
  a.doi = w.DOI.toLowerCase(); a.url = 'https://doi.org/' + a.doi;
  const abs = strip((w.abstract || '').replace(/<jats:title>.*?<\/jats:title>/g, ''));
  if (abs.length > 120 && sim(abs, a.en) < 0.5) { a.en = abs; a.zh = null; }
  a.ver = true; delete a.chk; delete a.chkWhy;
  return before;
}

(async () => {
  const log = { fixed: [], redoi: [], flagged: [], web: [], merged: [] };
  for (const a of DATA) {
    const d0 = nd(a.doi);
    if (a.doi && !isDoi(d0)) { if (!a.url || /doi\.org\/https?:/.test(a.url)) a.url = a.doi; a.doi = null; }
    let w = isDoi(nd(a.doi)) ? await work(nd(a.doi)) : null; if (w && w.notfound) w = null;
    const t0 = a.t;
    if (w && (sim(a.t, (w.title || [''])[0]) >= 0.8 || sameStart(a.t, (w.title || [''])[0]))) {
      const b = apply(a, w); if (b.t !== a.t || b.au !== a.au || b.y !== a.y || b.j !== a.j) log.fixed.push({ id: a.id, before: b, after: { t: a.t, au: a.au, y: a.y, j: a.j } }); continue;
    }
    // DOI 不存在或指到別篇：用題名找
    const q = await search(a.id, a.t); const items = (q && q.items) || [];
    const best = items.map(x => ({ x, s: sim(a.t, (x.title || [''])[0]) })).sort((p, r) => r.s - p.s)[0];
    if (best && best.s >= 0.9) {
      const w2 = await work(best.x.DOI.toLowerCase());
      if (w2 && !w2.notfound) { const b = apply(a, w2); log.redoi.push({ id: a.id, oldDoi: d0 || null, before: b, after: { t: a.t, au: a.au, y: a.y, j: a.j, doi: a.doi } }); continue; }
    }
    a.ver = false;
    if (!a.doi && !d0) { log.web.push({ id: a.id, t: a.t, j: a.j }); continue; }
    if (!isDoi(d0)) { log.web.push({ id: a.id, t: a.t, j: a.j, url: a.url }); continue; }
    const why = w ? `這個 DOI 在出版社登錄的是另一篇（${strip((w.title || [''])[0]).slice(0, 60)}），題名也查不到對應的論文，可能不存在或書目有誤` : '這個 DOI 在 doi.org 查不到，題名也查不到對應的論文，可能不存在或書目有誤';
    log.flagged.push({ id: a.id, t: t0, j: a.j, y: a.y, doi: d0, why });
    a.badDoi = d0; a.doi = null; a.url = null; a.chk = true; a.chkWhy = why;
  }
  // 同一 DOI 只留一筆
  const by = new Map(); const keep = [];
  for (const a of DATA) {
    const d = a.doi && nd(a.doi);
    if (d && by.has(d)) { const k = by.get(d); ALIAS[a.id] = k.id; if (NOTES[a.id] && !NOTES[k.id]) NOTES[k.id] = NOTES[a.id]; log.merged.push({ id: a.id, into: k.id, t: k.t }); continue; }
    if (d) by.set(d, a); keep.push(a);
  }
  for (const k in ALIAS) { let v = ALIAS[k]; while (ALIAS[v] != null && ALIAS[v] !== v) v = ALIAS[v]; ALIAS[k] = v; }
  fs.writeFileSync(path.join(ROOT, 'data.js'), head + '\n' + 'window.LS_DATA=' + JSON.stringify(keep) + ';\nwindow.LS_SEED_NOTES=' + JSON.stringify(NOTES) + ';\nwindow.LS_ALIAS=' + JSON.stringify(ALIAS) + ';\n');

  const L = [`# 書目核對報告（Crossref／doi.org，${new Date().toISOString().slice(0, 10)}）`, '',
    `共 ${DATA.length} 筆 → 保留 ${keep.length} 筆。修正書目 ${log.fixed.length} 筆、換成正確 DOI ${log.redoi.length} 筆、合併重複 ${log.merged.length} 筆、網頁或非期刊來源 ${log.web.length} 筆、需要人工確認 ${log.flagged.length} 筆。`, '',
    '## 需要人工確認（DOI 不存在或指到別篇，題名也查不到）', '', '| 編號 | 年 | 期刊 | 題名 | 原 DOI |', '|---|---|---|---|---|',
    ...log.flagged.map(x => `| ${x.id} | ${x.y || ''} | ${x.j || ''} | ${x.t} | ${x.doi} |`), '',
    '## 換成正確 DOI', '', '| 編號 | 原 DOI | 正確 DOI | 正式題名 | 期刊 |', '|---|---|---|---|---|',
    ...log.redoi.map(x => `| ${x.id} | ${x.oldDoi || '（網址）'} | ${x.after.doi} | ${x.after.t} | ${x.after.j} |`), '',
    '## 合併的重複文獻', '', '| 舊編號 | 併入 | 題名 |', '|---|---|---|', ...log.merged.map(x => `| ${x.id} | ${x.into} | ${x.t} |`), '',
    '## 修正書目（題名、作者、年份或期刊有改）', '', '| 編號 | 原本 | 出版社登錄 |', '|---|---|---|',
    ...log.fixed.map(x => `| ${x.id} | ${[x.before.t !== x.after.t ? x.before.t : '', x.before.au !== x.after.au ? 'Authors: ' + (x.before.au || '').slice(0, 60) : '', x.before.y !== x.after.y ? x.before.y : '', x.before.j !== x.after.j ? x.before.j : ''].filter(Boolean).join('<br>')} | ${[x.before.t !== x.after.t ? x.after.t : '', x.before.au !== x.after.au ? 'Authors: ' + (x.after.au || '').slice(0, 60) : '', x.before.y !== x.after.y ? x.after.y : '', x.before.j !== x.after.j ? x.after.j : ''].filter(Boolean).join('<br>')} |`), '',
    '## 網頁、專利或非期刊來源（沒有 DOI，不標「書目已比對」）', '', ...log.web.map(x => `- ${x.id}｜${x.j || ''}｜${x.t}`), ''];
  fs.writeFileSync(path.join(__dirname, 'verify-report.md'), L.join('\n'));
  console.log({ total: DATA.length, keep: keep.length, fixed: log.fixed.length, redoi: log.redoi.length, merged: log.merged.length, web: log.web.length, flagged: log.flagged.length });
})();
