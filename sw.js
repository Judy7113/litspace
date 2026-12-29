// LitSpace 離線快取：網站本體先用快取、背景更新；外部服務（翻譯、OpenAlex、出版社）不快取
const VER = 'litsearch-v94';
const NOTICE = '1.1';   // 想通知使用者時，才和 app.js 的 RELEASES 一起換版號
const SHELL = ['./', 'index.html', 'styles.css', 'meeting.css', 'meeting.js', 'vendor/peerjs.min.js', 'app.js', 'weekly.js', 'vault-m.json', 'firebase-config.js',
  'artwork/litspace-mark.png', 'artwork/litspace-word.png', 'artwork/litspace-hero.webp', 'artwork/topic-agent.svg', 'artwork/topic-genai.svg', 'artwork/topic-theory.svg', 'artwork/topic-decision.svg', 'artwork/topic-ethics.svg', 'artwork/topic-token.svg',
  ...Array.from({ length: 16 }, (_, i) => 'artwork/av/r' + i + '.webp'), ...Array.from({ length: 8 }, (_, i) => 'artwork/av/a' + i + '.webp'),
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png',
  'vendor/pdf.min.js', 'vendor/pdf.worker.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 舊版的文獻清單只留在這台裝置，讓以前收藏過的人能把自己那幾篇帶走（app.js 的 loadLegacy）
  const u = new URL('data.js', self.registration.scope).href;
  const keep = async () => { for (const k of await caches.keys()) { if (!k.startsWith('litsearch-v')) continue; const r = await (await caches.open(k)).match(u); if (r) { await (await caches.open('ls-legacy')).put(u, r); return; } } };
  e.waitUntil(keep().catch(() => {}).then(() => caches.keys()).then(ks => Promise.all(ks.filter(k => k.startsWith('litsearch-v') && k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin && !url.pathname.startsWith('/api/');
  const fbSdk = url.host === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (!same && !fbSdk) return;
  const key = same ? url.origin + url.pathname : req.url;   // 忽略 ?v= 版本號
  e.respondWith(caches.open(VER).then(async c => {
    const hit = await c.match(key);
    const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
    if (hit && req.mode !== 'navigate' && (!url.searchParams.has('v') || VER.endsWith('v'+url.searchParams.get('v')))) { e.waitUntil(net); return hit; }
    const r = await net;
    if (r) return r;
    if (hit) return hit;
    if (req.mode === 'navigate') return (await c.match(new URL('index.html', self.registration.scope).href)) || (await c.match(self.registration.scope)) || Response.error();
    return Response.error();
  }));
});
