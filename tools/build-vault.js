// 把私人文獻庫加密成網站可以公開放的檔案。
// 用法：node tools/build-vault.js <私人資料夾>   （資料夾裡要有 data.js、references.js、cats.json；第一次會產生 解鎖碼.txt）
// vault.json   整份清單，只有解鎖碼打得開
// vault-m.json 逐篇補充資料，每篇用自己的 DOI（沒有 DOI 用篇名）當鑰匙，列不出清單
const fs = require('fs'), path = require('path'), C = require('crypto');
const dir = path.resolve(process.argv[2]), root = path.join(__dirname, '..');
global.window = {};
eval(fs.readFileSync(path.join(dir, 'data.js'), 'utf8')); eval(fs.readFileSync(path.join(dir, 'references.js'), 'utf8'));
const cats = JSON.parse(fs.readFileSync(path.join(dir, 'cats.json'), 'utf8'));
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const cut = src.slice(src.indexOf('function doiOf('), src.indexOf('function distinctWorks('));
const { cleanRecord, doiKey, textKey } = new Function('window', 'abbrJ', cut + ';return {cleanRecord,doiKey,textKey};')(window, () => '');
const sha = s => C.createHash('sha256').update(s).digest();
const seal = (key, obj) => { const iv = C.randomBytes(12), c = C.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); };
const kf = path.join(dir, '解鎖碼.txt');
if (!fs.existsSync(kf)) fs.writeFileSync(kf, C.randomBytes(32).toString('base64url'));
const key = Buffer.from(fs.readFileSync(kf, 'utf8').trim(), 'base64url');
fs.writeFileSync(path.join(root, 'vault.json'), JSON.stringify({ d: seal(key, { data: window.LS_DATA, refs: window.LS_REFERENCES, cats }) }));
const m = {};
for (const a of window.LS_DATA.map(x => cleanRecord(x, true))) {
  if (a.review) continue;
  const o = {}; for (const k of ['tz', 'zh', 'pdf', 'oaUrl', 'lic']) if (a[k]) o[k] = a[k];
  if (!Object.keys(o).length) continue;
  const k = doiKey(a) || 't:' + textKey(a.t);
  m[sha('id|' + k).toString('hex').slice(0, 24)] = seal(sha('key|' + k), o);
}
fs.writeFileSync(path.join(root, 'vault-m.json'), JSON.stringify(Object.fromEntries(Object.entries(m).sort())));
console.log('整份', window.LS_DATA.length, '篇；可比對', Object.keys(m).length, '篇');
