// 把完整的地圖資料（osm2game.js → fillblocks.js 產生的 JSON）打包成遊戲用的「骨幹＋分區」
// 用法：node --max-old-space-size=3000 tools/packmap.js <完整地圖.js> [輸出資料夾，預設 assets/map]
//   骨幹 base.js：道路、鐵路、水、行政區邊界、地名、店家、公車站、紅綠燈、階梯和爬梯的位置、公共設施的位置（開場就載入）
//   分區 <區>.js：建築、補的房子、土地使用，切成 512 公尺一塊（js/region.js 靠近才拆開）
// 打包完會用 js/region.js 解開，逐筆和原始資料核對；再用真正的 js/city.js 算一次階梯、爬梯、公共設施放哪裡，存進骨幹，遊戲開場就不用算。
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = process.argv[2], out = (process.argv[3] && !process.argv[3].startsWith('--') && process.argv[3]) || path.join(__dirname, '..', 'assets', 'map'), CH = 512;
if (!src) { console.error('用法：node tools/packmap.js <完整地圖.js> [輸出資料夾]'); process.exit(1); }
const load = f => { const w = {}; vm.runInNewContext(fs.readFileSync(f, 'utf8'), { window: w }); return w.ZHONGLI_MAP; };
const M = load(src), CREDIT = '© OpenStreetMap contributors，依 ODbL 授權使用。由 tools/packmap.js 產生，不要手改。';

/* ---------- 寫壓縮資料：變長整數 → base64（和 js/region.js 的 Reader 相反） ---------- */
class Writer {
  constructor() { this.a = []; }
  u(v) { if (!(v >= 0) || v !== Math.floor(v)) throw new Error('不是非負整數：' + v); while (v > 127) { this.a.push((v % 128) | 128); v = Math.floor(v / 128); } this.a.push(v); return this; }
  z(v) { if (v !== Math.floor(v)) throw new Error('不是整數：' + v); return this.u(v < 0 ? -2 * v - 1 : 2 * v); }
  pts(p, ox, oz) { this.u(p.length / 2); for (let i = 0; i < p.length; i += 2) { const x = I(p[i], 10), z = I(p[i + 1], 10); this.z(x - ox).z(z - oz); ox = x; oz = z; } return this; }
  s() { return Buffer.from(this.a).toString('base64').replace(/=+$/, ''); }
}
const I = (v, m) => { const r = Math.round(v * m); if (Math.abs(r / m - v) > 1e-9) throw new Error('精度不夠：' + v + ' ×' + m); return r; };
const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
const rev = p => { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
const bbOf = p => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return [x0, z0, x1, z1]; };

/* ---------- 骨幹 ---------- */
const list = (a, fn) => { const w = new Writer(); w.u(a.length); a.forEach((o, i) => fn(w, o, i)); return w.s(); };
const cats = [...new Set(M.pois.map(q => q.c))], first = M.first || { roads: M.roads.length, pois: M.pois.length, buses: M.buses.length, bld: M.bld.length + (M.gr || []).reduce((s, g) => s + g.length - 10, 0) };
let jm = 0, px = 0, pz = 0; // 路口編號大多是照出現的順序，存「跟目前最大編號的差」幾乎都是 0
const roads = list(M.roads, (w, r) => {
  w.u((r.o === 1 ? 1 : r.o === -1 ? 2 : 0) | (r.b ? 4 : 0) | (r.k ? 8 : 0) | (r.tu ? 16 : 0) | (r.l ? 32 : 0) | (r.s ? 64 : 0)).u(r.c).u(I(r.w, 10)).u((r.n === undefined ? -1 : r.n) + 1);
  if (r.l) w.z(r.l); if (r.s) w.u(r.s);
  w.pts(r.p, px, pz); px = I(r.p[0], 10); pz = I(r.p[1], 10); w.u(r.j.length); let v = 0;
  for (let k = 0; k < r.j.length; k += 2) { w.u(r.j[k] - v); v = r.j[k]; let q = r.j[k + 1]; w.z(jm - q); jm = Math.max(jm, q + 1); }
});
const delta = (a, fn) => { let x = 0, z = 0; return list(a, (w, o) => { const X = I(o.x, 10), Z = I(o.z, 10); w.z(X - x).z(Z - z); x = X; z = Z; if (fn) fn(w, o); }); };
const LB = [].concat(M.land.filter(l => l.t === 15 || l.t === 3 || (l.t === 2 && /夜市/.test(M.names[l.n] || ''))), ...(M.more || []).map(S => S.land.filter(l => l.t === 15 || (l.t === 2 && /夜市/.test(M.names[l.n] || ''))))); // 開場就要用的土地：蓄水池、夜市、中壢的工業地
const sig = []; for (let i = 0; i < M.signals.length; i += 2) sig.push({ x: M.signals[i], z: M.signals[i + 1] });
for (const n of M.names) if (/[\n\r]/.test(n)) throw new Error('地名裡有換行');
const base = {
  origin: M.origin, bounds: M.bounds, credit: M.credit, first, names: M.names.join('\n'), cats, roads,
  districts: (M.districts || [{ id: 'zhongli', name: '中壢區', rings: M.boundary }]).map(o => ({ id: o.id, name: o.name, c: o.c, rings: list(o.rings, (w, p) => w.pts(p, 0, 0)) })),
  rails: list(M.rails, (w, r) => w.u(r.k).u(r.b).u(r.tu).u(r.n + 1).pts(r.p, 0, 0)),
  waterL: list(M.waterL, (w, r) => w.u(I(r.w, 10)).u(r.n + 1).pts(r.p, 0, 0)),
  waterP: list(M.waterP, (w, r) => w.u(r.n + 1).pts(r.p, 0, 0)),
  landB: list(LB, (w, r) => w.u(r.t).u(r.n + 1).pts(r.p, 0, 0)),
  pois: delta(M.pois, (w, q) => w.u(cats.indexOf(q.c)).u(q.n + 1).u(q.area || 0)),
  buses: delta(M.buses, (w, q) => w.u(q.n + 1)), signals: delta(sig),
};

/* ---------- 分區：每一塊列出外框碰到它的所有土地、建築 ---------- */
// 建築的編號（b.i 決定樓高、外牆的亂數，不能變）：中壢真實建築 0…、中壢補的房子接在後面；之後加的區（M.more）再往後接
const chunks = new Map(), at = (i, j) => { const k = i + ',' + j; let c = chunks.get(k); if (!c) chunks.set(k, c = { i, j, land: [], bld: [], gr: [], file: null }); return c; };
const inCh = (bb, fn) => { for (let a = Math.floor(bb[0] / CH); a <= Math.floor(bb[2] / CH); a++) for (let b = Math.floor(bb[1] / CH); b <= Math.floor(bb[3] / CH); b++) fn(at(a, b)); };
const secs = [{ id: 'zhongli', land: M.land, bld: M.bld, gr: M.gr || [] }].concat(M.more || []);
let bi = 0, li = 0, nGen = 0; const same = { bld: [], land: [] };
for (const S of secs) {
  for (const l of S.land) { const id = li++, bb = bbOf(l.p); inCh(bb, c => { c.land.push([id, l]); c.file = c.file || S.id; }); same.land.push(l); }
  for (const b of S.bld) { const id = bi++, p = area(b.p) < 0 ? rev(b.p) : b.p, o = Object.assign({}, b, { p }); inCh(bbOf(p), c => { c.bld.push([id, o]); c.file = c.file || S.id; }); same.bld.push(o); }
  for (const g of S.gr) {
    const id = bi, hit = new Set(); let x = g[0], z = g[1];
    for (let k = 10; k < g.length; k++) {
      const w = g[k]; let p = [x, z, x + g[2] * w, z + g[3] * w, x + g[2] * w + g[4] * g[6], z + g[3] * w + g[5] * g[6], x + g[4] * g[6], z + g[5] * g[6]]; const bb = bbOf(p);
      inCh(bb, c => { if (!hit.has(c)) { hit.add(c); c.gr.push([id, g]); c.file = c.file || S.id; } });
      if (area(p) < 0) p = rev(p); same.bld.push({ p, t: g[9], a: Math.round(w * g[6]), h: g[7], g: 1, f: (g[8] + (k % 2 && g[9] === 2 && w < 6 && (g.length - 10) > 3 ? 1 : 0)) % 7 });
      x += g[2] * w; z += g[3] * w; bi++; nGen++;
    }
  }
}
const packChunk = c => {
  const w = new Writer(), ox = c.i * CH * 10, oz = c.j * CH * 10; let id = 0;
  w.u(c.land.length); for (const [i, l] of c.land) { w.u(i - id); id = i; w.u(l.t).u((l.n === undefined ? -1 : l.n) + 1).pts(l.p, ox, oz); }
  w.u(c.bld.length); id = 0;
  for (const [i, b] of c.bld) { w.u(i - id); id = i; w.u((b.t & 15) | (b.h ? 16 : 0) | (b.n !== undefined ? 32 : 0) | (b.m ? 64 : 0)).u(b.a); if (b.h) w.u(I(b.h, 10)); if (b.n !== undefined) w.u(b.n + 1); w.pts(b.p, ox, oz); }
  w.u(c.gr.length); id = 0;
  for (const [i, g] of c.gr) {
    w.u(i - id); id = i; w.z(I(g[0], 10) - ox).z(I(g[1], 10) - oz).z(I(g[2], 1000)).z(I(g[3], 1000));
    const nf = g[4] === -g[3] && g[5] === g[2] ? 0 : g[4] === g[3] && g[5] === -g[2] ? 1 : 2; w.u(nf); if (nf === 2) w.z(I(g[4], 1000)).z(I(g[5], 1000));
    w.u(I(g[6], 10)).u(I(g[7], 10)).u(g[8] * 16 + g[9]).u(g.length - 10); for (let k = 10; k < g.length; k++) w.u(I(g[k], 100));
  }
  return w.s();
};
const files = secs.map(S => ({ id: S.id, url: 'assets/map/' + S.id + '.js', chunks: [] })), body = {};
for (const c of [...chunks.values()].sort((a, b) => a.i - b.i || a.j - b.j)) { const f = files.find(q => q.id === c.file); f.chunks.push(c.i, c.j); (body[f.id] = body[f.id] || []).push('"' + c.i + ',' + c.j + '":"' + packChunk(c) + '"'); }
base.files = files; base.genCount = nGen; base.bldCount = bi;

/* ---------- 寫檔 ---------- */
fs.mkdirSync(out, { recursive: true });
const write = () => { // 分區檔只用英文字母：瀏覽器用一個位元組存一個字，記憶體省一半
  fs.writeFileSync(path.join(out, 'base.js'), '/* 地圖骨幹（道路、鐵路、水、邊界、地名、店家）：' + CREDIT + ' */\nMAPRG.base(' + JSON.stringify(base).replace(/,"(roads|names|pois|files|waterP|landB|amen|stairs)":/g, ',\n"$1":') + ');\n');
  for (const f of files) fs.writeFileSync(path.join(out, f.id + '.js'), '/* Map cells "' + f.id + '" (buildings, infill lots, land use; 512 m cells). Map data (c) OpenStreetMap contributors, ODbL. Generated by tools/packmap.js, do not edit. */\nMAPRG.add("' + f.id + '",{\n' + body[f.id].join(',\n') + '});\n');
};
write();

/* ---------- 解開來核對 ---------- */
const JS = path.join(__dirname, '..', 'js');
/* --keep <以前打包好的地圖資料夾>：那張地圖（只有中壢）的親水階梯、爬梯位置照搬，只在新的區找新的 */
const keepDir = process.argv.includes('--keep') ? process.argv[process.argv.indexOf('--keep') + 1] : null;
function boot(withCity, dir, keep) { // 在 node 裡跑真正的遊戲程式（地圖那幾個檔）
  const win = {}, ctx = vm.createContext(Object.assign(win, { console, performance, Math, window: win, G: { t: 0, tests: [], onTick: [], mapMarks: [], interacts: [] } })); win.window = win;
  const run = f => vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  run(path.join(JS, 'region.js')); run(path.join(dir || out, 'base.js')); for (const f of files) { const p = path.join(dir || out, f.id + '.js'); if (!dir || fs.existsSync(p)) run(p); } if (keep) win.MAPRG.map.keepW = keep;
  if (withCity) { run(path.join(JS, 'city.js')); run(path.join(JS, 'amenity.js')); run(path.join(JS, 'places.js')); }
  return win;
}
const fail = []; const eq = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { if (fail.length < 12) fail.push(n + '：' + JSON.stringify(a).slice(0, 140) + ' ≠ ' + JSON.stringify(b).slice(0, 140)); else fail.length++; } };
{
  const w = boot(false), D = w.MAPRG.map, rd = r => [r.c, r.w, r.o, r.n, r.p, r.j, r.b ? 1 : 0, r.k ? 1 : 0, r.tu ? 1 : 0, r.l || 0, r.s || 0];
  eq('數量', [D.roads.length, D.junctions, D.names.length, D.pois.length, D.buses.length, D.signals.length], [M.roads.length, M.junctions, M.names.length, M.pois.length, M.buses.length, M.signals.length]);
  D.roads.forEach((r, i) => eq('道路 ' + i, rd(r), rd(M.roads[i]))); eq('地名', D.names, M.names); eq('紅綠燈', D.signals, M.signals); eq('邊界', D.boundary, (M.districts || [{ rings: M.boundary }])[0].rings);
  D.rails.forEach((r, i) => { const q = M.rails[i]; eq('鐵路 ' + i, [r.k, r.b, r.tu, r.n, r.p], [q.k, q.b, q.tu, q.n, q.p]); });
  for (const k of ['waterL', 'waterP']) D[k].forEach((r, i) => { const q = M[k][i]; eq(k + i, [r.w || 0, r.n, r.p], [q.w || 0, q.n, q.p]); });
  D.pois.forEach((r, i) => { const q = M.pois[i]; eq('店家 ' + i, [r.x, r.z, r.c, r.n, r.area || 0], [q.x, q.z, q.c, q.n, q.area || 0]); }); D.buses.forEach((r, i) => { const q = M.buses[i]; eq('站牌 ' + i, [r.x, r.z, r.n], [q.x, q.z, q.n]); });
  const L = D.land; eq('土地數量', L.length, same.land.length); L.forEach((l, i) => { const q = same.land[i]; eq('土地 ' + i, [l.id, l.t, l.n, l.p], [i, q.t, q.n, q.p]); });
  const W = { onRegion: [] }; w.MAPRG.attach(W, b => { if (!b.bb) b.bb = bbOf(b.p); b.cx = b.cy = 0; }); const bb = M.bounds; w.MAPRG.need(-5e4, -5e4, 5e4, 5e4);
  const B = W.blds.slice().sort((a, b) => a.i - b.i); eq('建築數量', B.length, same.bld.length);
  B.forEach((b, i) => { const q = same.bld[i]; eq('建築 ' + i, [b.i, b.t, b.a, b.h || 0, b.n === undefined ? null : b.n, b.m ? 1 : 0, b.g ? 1 : 0, b.f === undefined ? null : b.f, b.p], [i, q.t, q.a, q.h || 0, q.n === undefined ? null : q.n, q.m ? 1 : 0, q.g ? 1 : 0, q.f === undefined ? null : q.f, q.p]); });
}
if (fail.length) { console.error('核對失敗：\n' + fail.join('\n')); process.exit(2); }

/* ---------- 用真正的 city.js、amenity.js 算階梯、爬梯、公共設施，存進骨幹 ---------- */
if (!process.argv.includes('--nobake')) {
  let keep = null; if (keepDir) { const K = boot(true, keepDir).G.world, v = q => [q.x0, q.z0, q.tx, q.tz]; keep = { rings: K.districts[0].rings, stairs: K.wStairs.map(v), ladders: K.wLadders.map(v), miss: [] }; }
  const t0 = Date.now(), w = boot(true, null, keep), W = w.G.world, r3 = v => Math.round(v * 1000) / 1000;
  base.stairs = [].concat(...W.wStairs.map(s => [s.u.id, s.ek, r3(s.a0)])); base.ladders = [].concat(...W.wLadders.map(s => [s.u.id, s.ek, r3(s.a0)]));
  if (w.G.amen.bake) base.amen = w.G.amen.bake();
  if (W.findSpots && M.districts && M.districts.length > 1) { base.spots = W.findSpots(); console.log('新行政區的地標 ' + base.spots.length + ' 個' + (W.spotsMiss.length ? '，找不到：' + W.spotsMiss.join('、') : '')); }
  if (keep) console.log('照舊的階梯 ' + keep.stairs.length + '、爬梯 ' + keep.ladders.length + '，對不上的 ' + keep.miss.length + ' ' + JSON.stringify(keep.miss.slice(0, 12)));
  write(); console.log('階梯 ' + W.wStairs.length + '、爬梯 ' + W.wLadders.length + '、公共設施 ' + JSON.stringify(w.G.amen.stats || {}) + '，' + (Date.now() - t0) + ' ms');
}
const kb = f => Math.round(fs.statSync(path.join(out, f)).size / 1024), gz = f => Math.round(require('zlib').gzipSync(fs.readFileSync(path.join(out, f))).length / 1024);
for (const f of ['base.js'].concat(files.map(q => q.id + '.js'))) console.log(f + '　' + kb(f) + ' KB（壓縮傳輸 ' + gz(f) + ' KB）');
console.log('塊數 ' + chunks.size + '，建築 ' + bi + '（補的 ' + nGen + '），核對全部一樣');
