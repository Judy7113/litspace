// 只在本機測試用：模擬 Firebase（登入 + Firestore），並照 firestore.rules 檢查 teams 的權限。
// 開啟方式：localhost 上 localStorage.setItem('ls-mockfb', '1')；切換使用者：localStorage.setItem('ls-mockuid', 'u1')
const KEY = 'ls-mockdb';
const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
const save = db => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => localStorage.getItem('ls-mockuid') || 'u1';
const subs = new Set();
const DEL = { __del: 1 }, TS = { __ts: 1 };
class FieldPath { constructor(...k) { this.k = k; } }
class Bytes { constructor(a) { this.a = a; } static fromUint8Array(a) { return new Bytes(Array.from(a)); } toUint8Array() { return new Uint8Array(this.a); } }
const clone = o => JSON.parse(JSON.stringify(o));
function denied() { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return e; }
const setEq = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
// 照 firestore.rules 的 teams 規則
function allowTeam(op, before, after) {
  const u = uid();
  const isMember = before && before.memberIds.includes(u), isOwner = before && before.owner === u;
  if (op === 'read') return isMember;
  if (op === 'create') return after.owner === u && JSON.stringify(after.memberIds) === JSON.stringify([u]);
  if (op === 'delete') return isOwner;
  const A = new Set(after.memberIds), B = new Set(before.memberIds);
  const added = new Set([...A].filter(x => !B.has(x))), removed = new Set([...B].filter(x => !A.has(x)));
  if (isMember && after.owner === before.owner && (after.code === before.code || isOwner) && added.size === 0 && (isOwner || [...removed].every(x => x === u))) return true;
  const keys = new Set([...Object.keys(after), ...Object.keys(before)].filter(k => JSON.stringify(after[k]) !== JSON.stringify(before[k])));
  const mkeys = new Set([...Object.keys(after.members || {}), ...Object.keys(before.members || {})].filter(k => JSON.stringify((after.members || {})[k]) !== JSON.stringify((before.members || {})[k])));
  return after.joinCode === before.code && [...keys].every(k => ['memberIds', 'members', 'joinCode'].includes(k)) && setEq(added, new Set([u])) && removed.size === 0 && [...mkeys].every(k => k === u);
}
function allowSub(path) { const db = load(); const t = db['teams/' + path.split('/')[1]]; return !!t && t.memberIds.includes(uid()); }
function check(op, path, before, after) {
  const seg = path.split('/');
  if (seg[0] === 'users') { if (seg[1] !== uid()) throw denied(); return; }
  const adm = !!load()['admins/' + uid()];
  if (seg[0] === 'admins') { if (op !== 'read' || seg[1] !== uid()) throw denied(); return; }
  if (seg[0] === 'reports') { const own = (before || after || {}).uid === uid(); if (op === 'create' ? !own || after.status !== 'open' || after.text.length < 5 : op === 'update' ? !adm : !(adm || own)) throw denied(); return; }
  if (seg[0] === 'errors') { if (op !== 'create' && !adm) throw denied(); return; }
  if (seg[0] === 'teams' && seg.length === 2) { if (!allowTeam(op, before, after)) throw denied(); return; }
  if (seg[0] === 'teams') { if (!allowSub(path)) throw denied(); return; }
}
function resolve(v, old) {
  if (v && v.__ts) return Date.now();
  if (v && v.__au) return [...new Set([...(old || []), ...v.__au])];
  if (v && v.__ar) return (old || []).filter(x => !v.__ar.includes(x));
  if (v instanceof Bytes) return { __b: v.a };
  if (v && typeof v === 'object' && !Array.isArray(v)) { const o = {}; for (const k in v) o[k] = resolve(v[k]); return o; }
  return v;
}
const wrapData = d => { const o = clone(d); const walk = x => { for (const k in x) if (x[k] && x[k].__b) x[k] = new Bytes(x[k].__b); else if (k === 'created' || k === 'updated') { const n = x[k]; x[k] = { toMillis: () => n }; } }; walk(o); return o; };
function notify() { subs.forEach(f => f()); }
export const F = {
  getFirestore: () => ({}), FieldPath, Bytes,
  doc: (_db, ...p) => ({ path: p.join('/') }),
  collection: (_db, ...p) => ({ path: p.join('/') }),
  where: (f, op, v) => ({ f, op, v }),
  query: (c, ...ws) => ({ path: c.path, w: ws.find(x => x.f), max: (ws.find(x => x.max) || {}).max }),
  orderBy: () => ({}), limit: max => ({ max }),
  async getDocs(q) { const all = Object.entries(load()).filter(([p, d]) => p.startsWith(q.path + '/') && p.split('/').length === 2 && (!q.w || q.w.op !== '==' || d[q.w.f] === q.w.v)); all.forEach(([p, d]) => check('read', p, d, null)); if (!q.w && !load()['admins/' + uid()]) throw denied(); return { docs: all.sort((a, b) => (b[1].created || 0) - (a[1].created || 0)).slice(0, q.max || 999).map(([p, d]) => ({ id: p.split('/')[1], data: () => wrapData(d) })) }; },
  deleteField: () => DEL, serverTimestamp: () => TS,
  arrayUnion: (...x) => ({ __au: x }), arrayRemove: (...x) => ({ __ar: x }),
  async getDoc(ref) { const db = load(); const d = db[ref.path]; check('read', ref.path, d, null); return { exists: () => !!d, data: () => wrapData(d) }; },
  async setDoc(ref, data) { const db = load(); const before = db[ref.path]; const after = resolve(data); check(before ? 'update' : 'create', ref.path, before, after); db[ref.path] = after; save(db); notify(); },
  async updateDoc(ref, ...args) {
    const db = load(); const before = db[ref.path]; if (!before) { const e = new Error('No document to update'); e.code = 'not-found'; throw e; }
    const after = clone(before);
    for (let i = 0; i < args.length; i += 2) {
      const k = args[i].k; let o = after; for (let j = 0; j < k.length - 1; j++) o = (o[k[j]] ||= {});
      const last = k[k.length - 1]; const v = args[i + 1];
      if (v === DEL) delete o[last]; else o[last] = resolve(v, o[last]);
    }
    check('update', ref.path, before, after); db[ref.path] = after; save(db); notify();
  },
  async deleteDoc(ref) { const db = load(); check('delete', ref.path, db[ref.path], null); delete db[ref.path]; save(db); notify(); },
  onSnapshot(q, cb) {
    const run = () => { const db = load(); const docs = Object.entries(db).filter(([p, d]) => p.startsWith(q.path + '/') && p.split('/').length === 2 && (d[q.w.f] || []).includes(q.w.v)).map(([p, d]) => ({ id: p.split('/')[1], data: () => wrapData(d) })); cb({ docs }); };
    subs.add(run); setTimeout(run, 0); window.addEventListener('storage', run); return () => { subs.delete(run); window.removeEventListener('storage', run); };
  },
};
export const A = {
  getAuth: () => ({}), getRedirectResult: async () => null,
  onAuthStateChanged(_a, cb) { const u = uid(); setTimeout(() => cb(u === 'none' ? null : { uid: u, email: u + '@test.local', displayName: '測試' + u, providerData: [] }), 0); return () => {}; },
  signOut: async () => { localStorage.setItem('ls-mockuid', 'none'); location.reload(); },
};
export const app = { initializeApp: () => ({}) };
