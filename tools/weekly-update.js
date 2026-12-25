// 每週推薦：從 OpenAlex 找最近 60 天新發表、與本站主題相關的論文，寫成 weekly.js
// 用法：node tools/weekly-update.js            （GitHub Actions 每週一自動執行）
// 需要 Node 18 以上（內建 fetch）。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const TOPICS = [
  ['other', 'ESG sustainability disclosure'],
  ['other', 'supply chain digital transformation'],
  ['genai', 'generative AI knowledge work productivity'],
  ['theory', 'generative AI information systems research'],
  ['agent', 'agentic AI autonomous agents organizations'],
  ['decision', 'algorithm aversion AI decision making'],
  ['token', 'tokenization NFT blockchain business'],
  ['ethics', 'responsible AI governance'],
];
const PER_TOPIC = 3, TOTAL = 20, DAYS = 60;

const norm = d => String(d || '').toLowerCase().replace(/^https?:\/\/doi\.org\//, '').trim();
const abbrJ = j => ((j || '').match(/\b[A-Z]/g) || ['N', 'E', 'W']).join('').slice(0, 4) || 'NEW';
const invAbs = inv => { if (!inv) return null; const w = []; for (const k in inv) inv[k].forEach(i => { w[i] = k; }); return w.join(' '); };
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function existingDois() {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'vault-m.json'), 'utf8'));   // 只有代碼，沒有書目
  const id = d => require('crypto').createHash('sha256').update('id|' + d).digest('hex').slice(0, 24);
  return { has: d => Object.hasOwn(m, id(d)) };
}

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'LitSearch-weekly/1.0' } }); if (r.ok) return r.json(); } catch {}
    await sleep(1500 * (i + 1));
  }
  return null;
}

async function translate(text) {
  try {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-TW&dt=t&q=' + encodeURIComponent(text));
    if (!r.ok) return null;
    const d = await r.json(); return (d[0] || []).map(x => x[0]).join('') || null;
  } catch { return null; }
}

(async () => {
  const have = existingDois();
  const since = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
  const seen = new Set(); const picked = [];
  for (const [cat, q] of TOPICS) {
    const url = 'https://api.openalex.org/works?' + new URLSearchParams({
      search: q, 'per-page': '15', sort: 'relevance_score:desc',
      filter: `from_publication_date:${since},type:article,has_abstract:true,primary_location.source.type:journal`,
    });
    const d = await getJson(url);
    if (!d) { console.error('查詢失敗：', q); continue; }
    let n = 0;
    for (const w of d.results) {
      const doi = norm(w.doi); const key = doi || w.id;
      if (n >= PER_TOPIC || seen.has(key) || (doi && have.has(doi))) continue;
      const src = (w.primary_location && w.primary_location.source) || {};
      if (!src.display_name) continue;
      seen.add(key); n++;
      const b = w.biblio || {};
      const locs = [w.best_oa_location, ...(w.locations || [])].filter(Boolean);
      picked.push({
        id: 'w' + hash(key), t: (w.display_name || '').replace(/<[^>]+>/g, ''), tz: null,
        au: (w.authorships || []).map(x => x.author && x.author.display_name).filter(Boolean).slice(0, 12).join(', '),
        y: w.publication_year, doi: doi || null, j: src.display_name, ja: abbrJ(src.display_name),
        v: b.volume ? b.volume + (b.issue ? `(${b.issue})` : '') : null, p: b.first_page ? b.first_page + (b.last_page ? '–' + b.last_page : '') : null,
        en: invAbs(w.abstract_inverted_index), zh: null, oa: !!(w.open_access && w.open_access.is_oa),
        pdf: (locs.find(l => l.is_oa && l.pdf_url) || {}).pdf_url || null, oaUrl: (w.open_access && w.open_access.oa_url) || null,
        cite: w.cited_by_count || 0, cat, topic: '每週推薦：' + q, url: (w.primary_location && w.primary_location.landing_page_url) || w.doi,
        m: null, ver: true, rel: w.relevance_score || 0, pub: w.publication_date,
      });
    }
    await sleep(300);
  }
  // 排序：相關度為主，引用與免費全文加分；同分類不要擠在一起
  picked.forEach(a => { a.score = Math.log1p(a.rel) * 10 + Math.log1p(a.cite) * 4 + (a.pdf ? 3 : 0); });
  picked.sort((x, y) => y.score - x.score);
  const out = []; const perCat = {};
  for (const a of picked) { if ((perCat[a.cat] || 0) >= 3) continue; perCat[a.cat] = (perCat[a.cat] || 0) + 1; out.push(a); if (out.length >= TOTAL) break; }
  for (const a of out) { a.tz = await translate(a.t); if (!a.tz) { await sleep(2000); a.tz = await translate(a.t); } delete a.rel; await sleep(400); }
  const updated = new Date().toISOString().slice(0, 10);
  const body = { updated, since, items: out.map(a => ({ ...a, score: Math.round(a.score * 10) / 10, added: updated })) };
  fs.writeFileSync(path.join(ROOT, 'weekly.js'), '// 由 tools/weekly-update.js 自動產生，請勿手動修改\nwindow.LS_WEEKLY=' + JSON.stringify(body) + ';\n');
  console.log(`每週推薦已更新：${out.length} 篇（${since} 以後發表）`);
})();
