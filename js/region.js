'use strict';
/* 地圖分區引擎：
   ・骨幹（assets/map/base.js）：道路、鐵路、河、埤塘、行政區邊界、地名、店家、公車站。整張地圖都有，一開始就載入，導航和大地圖靠它。
   ・分區（assets/map/<區>.js）：建築、補的房子、土地使用，切成 512 公尺一塊。檔案在背景下載，內容先壓著不拆；
     玩家靠近（或有程式查到那裡）才拆開建索引，走遠了就丟掉，所以地圖再大，記憶體也差不多。
   查碰撞、查土地、查建築密度都會先呼叫 RG.need()：那一塊還沒拆開就當場拆，所以遠處的任務地點、計程車目的地算出來跟以前一樣。
   資料由 tools/packmap.js 產生。這個檔案要排在 assets/map/*.js 和 city.js 前面。 */
(function () {
const CH = 512, CELL = 32, TILE = 256;
const RG = window.MAPRG = { CH, map: null, files: [], gen: 0, stat: { on: 0, off: 0, sync: 0, syncMs: 0, stepMax: 0 } };
const key = RG.key = (i, j) => (i + 2048) * 4096 + (j + 2048);

/* ---------- 讀壓縮資料：base64 → 位元組 → 變長整數 ---------- */
const B64 = new Uint8Array(128); { const s = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (let i = 0; i < 64; i++) B64[s.charCodeAt(i)] = i; }
function Reader(s) { // s：base64 字串（沒有補等號）；直接解成位元組，不經過 atob（少一次大字串）
  const n = s.length, m = (n * 3) >> 2, a = new Uint8Array(m); let o = 0, i = 0;
  for (; i + 3 < n; i += 4) { const v = B64[s.charCodeAt(i)] << 18 | B64[s.charCodeAt(i + 1)] << 12 | B64[s.charCodeAt(i + 2)] << 6 | B64[s.charCodeAt(i + 3)]; a[o++] = v >> 16; a[o++] = v >> 8 & 255; a[o++] = v & 255; }
  if (n - i >= 2) { const v = B64[s.charCodeAt(i)] << 18 | B64[s.charCodeAt(i + 1)] << 12 | (n - i > 2 ? B64[s.charCodeAt(i + 2)] << 6 : 0); a[o++] = v >> 16; if (n - i > 2) a[o++] = v >> 8 & 255; }
  this.a = a; this.i = 0;
}
Reader.prototype.u = function () { const a = this.a; let v = 0, m = 1, b; do { b = a[this.i++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; }; // 不帶正負號
Reader.prototype.z = function () { const v = this.u(); return v % 2 ? -(v + 1) / 2 : v / 2; };                                                               // 帶正負號
Reader.prototype.pts = function (ox, oz) { // 一串點：第一點相對 (ox,oz)，後面都是跟前一點的差；單位 0.1 公尺
  const n = this.u(), p = new Array(2 * n); let x = ox, z = oz; for (let k = 0; k < n; k++) { x += this.z(); z += this.z(); p[2 * k] = x / 10; p[2 * k + 1] = z / 10; } return p;
};
RG.Reader = Reader;

/* ---------- 格子索引：道路、水域這種整張地圖都要、但每格只有幾個整數的資料 ----------
   排好序存在三個整數陣列裡（有東西的格子、每格從哪裡開始、值）；get(k) 問到那一格才變成一般陣列並記住，所以一直用的格子跟 Map 一樣快，沒去過的地方幾乎不占記憶體。
   obj：值是編號、拿出來要換成物件的話給一個函式。 */
function CellIndex(obj) { this.K = new Int32Array(4096); this.V = new Int32Array(4096); this.n = 0; this.c = new Map(); this.obj = obj || null; }
CellIndex.prototype.put = function (k, v) {
  if (this.n === this.K.length) { const K = new Int32Array(this.n * 2), V = new Int32Array(this.n * 2); K.set(this.K); V.set(this.V); this.K = K; this.V = V; }
  this.K[this.n] = k; this.V[this.n++] = v;
};
CellIndex.prototype.add = function (i, j, v) { this.put(key(i, j), v); };
CellIndex.prototype.done = function () { // 依格子排好（同一格照加入的順序）
  const K = this.K, V = this.V, n = this.n; let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9;
  for (let q = 0; q < n; q++) { const i = K[q] >> 12, j = K[q] & 4095; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  if (!n) { i0 = j0 = 0; i1 = j1 = -1; }
  const ni = i1 - i0 + 1, nj = j1 - j0 + 1, s = new Int32Array(ni * nj + 1), out = new Int32Array(n);
  for (let q = 0; q < n; q++) s[((K[q] >> 12) - i0) * nj + (K[q] & 4095) - j0 + 1]++;
  let cells = 0; for (let q = 0; q < ni * nj; q++) { if (s[q + 1]) cells++; s[q + 1] += s[q]; }
  const U = new Int32Array(cells), S = new Int32Array(cells + 1); for (let q = 0, c = 0; q < ni * nj; q++) if (s[q + 1] > s[q]) { U[c] = (i0 + Math.floor(q / nj)) * 4096 + j0 + q % nj; S[c++] = s[q]; } S[cells] = n;
  for (let q = 0; q < n; q++) out[s[((K[q] >> 12) - i0) * nj + (K[q] & 4095) - j0]++] = V[q];
  this.K = null; this.V = out; this.U = U; this.S = S; this.size = cells; return this;
};
CellIndex.prototype.at = function (k) { const U = this.U; let lo = 0, hi = U.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, v = U[m]; if (v === k) return m; if (v < k) lo = m + 1; else hi = m - 1; } return -1; };
CellIndex.prototype.get = function (k) {
  const a = this.c.get(k); if (a !== undefined) return a || undefined;
  if (this.c.size > 12000) this.c.clear();
  const q = this.at(k); if (q < 0) { this.c.set(k, null); return undefined; }
  const s = this.S[q], e = this.S[q + 1], f = this.obj, r = new Array(e - s); for (let t = s; t < e; t++) r[t - s] = f ? f(this.V[t]) : this.V[t];
  this.c.set(k, r); return r;
};
CellIndex.prototype.has = function (k) { return this.get(k) !== undefined; };
CellIndex.prototype.each = function (fn) { for (let q = 0; q < this.size; q++) for (let t = this.S[q]; t < this.S[q + 1]; t++) fn(this.U[q], this.V[t]); }; // 每一筆：fn(格子, 值)
/* 把建好的 Map<格子, 陣列> 換成 CellIndex（建的時候要邊加邊查，建完就不會變的表） */
CellIndex.pack = function (map, num, obj) { const x = new CellIndex(obj); map.forEach((a, k) => { for (const v of a) x.put(k, num ? num(v) : v); }); return x.done(); };
RG.CellIndex = CellIndex;

/* ---------- 骨幹 ---------- */
RG.base = function (d) {
  const r = new Reader(d.roads), names = d.names.split('\n'), roads = new Array(r.u()); let x = 0, z = 0, jm = 0;
  for (let i = 0; i < roads.length; i++) {
    const f = r.u(), c = r.u(), w = r.u() / 10, n = r.u() - 1, l = f & 32 ? r.z() : 0, s = f & 64 ? r.u() : 0, p = r.pts(x, z), nj = r.u(), j = new Array(nj); let v = 0;
    x = Math.round(p[0] * 10); z = Math.round(p[1] * 10);
    for (let k = 0; k < nj; k += 2) { v += r.u(); const q = jm - r.z(); j[k] = v; j[k + 1] = q; if (q >= jm) jm = q + 1; }
    roads[i] = { c, w, o: (f & 1) - (f >> 1 & 1), n, p, j, b: f >> 2 & 1, k: f >> 3 & 1, tu: f >> 4 & 1, l, s };
  }
  const lines = (s, fn) => { const q = new Reader(s), n = q.u(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = fn(q); return a; };
  const M = { v: 2, origin: d.origin, bounds: d.bounds, credit: d.credit, names, roads, junctions: jm,
    districts: d.districts.map(o => ({ id: o.id, name: o.name, c: o.c, rings: lines(o.rings, q => q.pts(0, 0)) })),
    rails: lines(d.rails, q => ({ k: q.u(), b: q.u(), tu: q.u(), n: q.u() - 1, p: q.pts(0, 0) })),
    waterL: lines(d.waterL, q => ({ w: q.u() / 10, n: q.u() - 1, p: q.pts(0, 0) })),
    waterP: lines(d.waterP, q => ({ n: q.u() - 1, p: q.pts(0, 0) })),
    landB: lines(d.landB, q => ({ t: q.u(), n: q.u() - 1, p: q.pts(0, 0) })),     // 開場就要用的土地：蓄水池和滯洪池（算水域）、夜市（車子不開進去）、中壢的工業地（找修車廠、倉庫、營區）
    pois: (() => { let a = 0, b = 0; return lines(d.pois, q => { a += q.z(); b += q.z(); const c = d.cats[q.u()], n = q.u() - 1, ar = q.u(), o = { x: a / 10, z: b / 10, c, n, area: ar || undefined }; return o; }); })(),
    buses: (() => { let a = 0, b = 0; return lines(d.buses, q => { a += q.z(); b += q.z(); return { x: a / 10, z: b / 10, n: q.u() - 1 }; }); })(),
    signals: (() => { let a = 0, b = 0; const o = []; lines(d.signals, q => { a += q.z(); b += q.z(); o.push(a / 10, b / 10); }); return o; })(),
    genCount: d.genCount, bldCount: d.bldCount, stairs: d.stairs || null, ladders: d.ladders || null, amen: d.amen || null, spots: d.spots || null, first: d.first };
  M.boundary = M.districts[0].rings; // 中壢區的邊界（以前只有這一區）
  Object.defineProperty(M, 'land', { get: () => RG.allLand() }); // 舊寫法 M.land：把目前下載好的土地使用全部拆一份出來（不會留著）。每格都要查的請用 W.landAt、W.landTile
  // 分區：每個檔案有哪些塊
  let i0 = 1e9, j0 = 1e9, i1 = -1e9, j1 = -1e9;
  RG.files = d.files.map(f => { const c = f.chunks; for (let k = 0; k < c.length; k += 2) { i0 = Math.min(i0, c[k]); i1 = Math.max(i1, c[k]); j0 = Math.min(j0, c[k + 1]); j1 = Math.max(j1, c[k + 1]); } return { id: f.id, url: f.url, chunks: c, st: 0 }; });
  RG.i0 = i0; RG.j0 = j0; RG.ni = i1 - i0 + 1; RG.nj = j1 - j0 + 1; const N = RG.ni * RG.nj;
  ST = new Uint8Array(N); SRC = new Array(N).fill(null); USE = new Float64Array(N); OBJ = new Array(N).fill(null);
  RG.files.forEach((f, fi) => { for (let k = 0; k < f.chunks.length; k += 2) { const q = (f.chunks[k] - i0) * RG.nj + f.chunks[k + 1] - j0; ST[q] = 3; OBJ[q] = fi; } });
  RG.map = window.ZHONGLI_MAP = M;
};
/* 每塊的狀態 ST：0 沒有東西、1 有壓縮資料、2 拆開了（可以查）、3 檔案還沒下載 */
let ST = null, SRC = null, USE = null, OBJ = null;
RG.state = (ci, cj) => { const i = ci - RG.i0, j = cj - RG.j0; return i < 0 || j < 0 || i >= RG.ni || j >= RG.nj ? 0 : ST[i * RG.nj + j]; };
RG.add = function (id, o) { // assets/map/<區>.js 呼叫
  const f = RG.files.find(q => q.id === id); if (!f || f.st === 2) return; f.st = 2;
  for (const k in o) { const [a, b] = k.split(',').map(Number), q = (a - RG.i0) * RG.nj + b - RG.j0; SRC[q] = o[k]; ST[q] = 1; OBJ[q] = null; }
  if (RG.onFile) RG.onFile(f);
};

/* ---------- 一塊的內容 ----------
   先是土地使用，再來是建築（真實的、補的一排一排的），都照原本的編號由小到大。
   跨到隔壁塊的建築、土地在兩邊都有一份，用編號認出是同一個，只會有一個物件。 */
const blds = new Map(), lands = new Map(); // 編號 → 目前拆開的建築、土地
const bGrid = RG.bGrid = new Map(), bTile = new Map(), lTile = new Map(), dens = new Map();
const push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
let initB = null, W = null;
const bbOf = p => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { const x = p[i], z = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } return [x0, z0, x1, z1]; };
function readLand(r, ox, oz, fn) { const n = r.u(); let id = 0; for (let k = 0; k < n; k++) { id += r.u(); const t = r.u(), nm = r.u() - 1, p = r.pts(ox, oz); fn(id, t, nm, p); } }
function* open(q) { // 拆開第 q 塊。寫成 generator：走路、開車時每格只做一點
  const ci = Math.floor(q / RG.nj) + RG.i0, cj = q % RG.nj + RG.j0, X0 = ci * CH, Z0 = cj * CH, X1 = X0 + CH, Z1 = Z0 + CH, r = new Reader(SRC[q]);
  const C = { q, ci, cj, k: ci + ',' + cj, x0: X0, z0: Z0, x1: X1, z1: Z1, blds: [], land: [] }; OPENING = C;
  const ci0 = X0 / CELL, ci1 = X1 / CELL - 1, cj0 = Z0 / CELL, cj1 = Z1 / CELL - 1, ti0 = X0 / TILE, ti1 = X1 / TILE - 1, tj0 = Z0 / TILE, tj1 = Z1 / TILE - 1;
  readLand(r, X0 * 10, Z0 * 10, (id, t, n, p) => {
    let l = lands.get(id); if (!l) lands.set(id, l = { t, p, n, bb: bbOf(p), id, rc: 0 }); l.rc++; C.land.push(l); const bb = l.bb;
    for (let a = Math.max(ti0, Math.floor(bb[0] / TILE)); a <= Math.min(ti1, Math.floor(bb[2] / TILE)); a++) for (let b = Math.max(tj0, Math.floor(bb[1] / TILE)); b <= Math.min(tj1, Math.floor(bb[3] / TILE)); b++) push(lTile, key(a, b), l);
  });
  yield;
  const reg = b => {
    if (b.off) return; b.rc++; /* off：壓到細緻地標的舊房子（kitdata.js） */ C.blds.push(b); const bb = b.bb;
    for (let a = Math.max(ci0, Math.floor(bb[0] / CELL)); a <= Math.min(ci1, Math.floor(bb[2] / CELL)); a++) for (let c = Math.max(cj0, Math.floor(bb[1] / CELL)); c <= Math.min(cj1, Math.floor(bb[3] / CELL)); c++) push(bGrid, key(a, c), b);
    const cx = Math.floor(b.cx / CELL), cz = Math.floor(b.cz / CELL); if (cx >= ci0 && cx <= ci1 && cz >= cj0 && cz <= cj1) { push(bTile, key(Math.floor(b.cx / TILE), Math.floor(b.cz / TILE)), b); const k = key(cx, cz); dens.set(k, (dens.get(k) || 0) + 1); }
  };
  const nw = (i, b) => { b.i = i; b.rc = 0; b.key = ''; b.st = 0; initB(b); blds.set(i, b); if (RG.drop && !b.kit && RG.drop(b)) { b.off = true; return b; } W.blds.push(b); return b; };
  let n = r.u(), id = 0, ct = 0;
  for (let k = 0; k < n; k++) { // 真實的建築
    id += r.u(); const f = r.u(), a = r.u(), h = f & 16 ? r.u() / 10 : 0, nm = f & 32 ? r.u() - 1 : undefined, p = r.pts(X0 * 10, Z0 * 10);
    reg(blds.get(id) || nw(id, { p, t: f & 15, a, h, n: nm, m: f & 64 ? 1 : 0, g: 0, f: undefined, bb: null, cx: 0, cz: 0, fac: 0, cp: null }));
    if (++ct % 24 === 0) yield;
  }
  n = r.u(); id = 0;
  for (let k = 0; k < n; k++) { // 補的房子：一排一筆（tools/fillblocks.js）；存整排的起點，一間一間算出來的位置才會跟以前完全一樣
    id += r.u(); let x = (X0 * 10 + r.z()) / 10, z = (Z0 * 10 + r.z()) / 10; const tx = r.z() / 1000, tz = r.z() / 1000, nf = r.u(); let nx, nz; if (nf === 2) { nx = r.z() / 1000; nz = r.z() / 1000; } else { nx = nf ? tz : -tz; nz = nf ? -tx : tx; if (nx === 0) nx = 0; if (nz === 0) nz = 0; }
    const d = r.u() / 10, h = r.u() / 10, ft = r.u(), f = ft >> 4, t = ft & 15, m = r.u(), cw = tx * nz - tz * nx < 0;
    for (let g = 10; g < m + 10; g++) {
      const w = r.u() / 100, bi = id + g - 10; let b = blds.get(bi);
      if (!b) {
        let p = [x, z, x + tx * w, z + tz * w, x + tx * w + nx * d, z + tz * w + nz * d, x + nx * d, z + nz * d]; const bb = bbOf(p); if (cw) p = [p[6], p[7], p[4], p[5], p[2], p[3], p[0], p[1]]; // 統一成逆時針
        if (bb[2] >= X0 && bb[0] < X1 && bb[3] >= Z0 && bb[1] < Z1) b = nw(bi, { p, t, a: Math.round(w * d), h, n: undefined, m: 0, g: 1, f: (f + (g % 2 && t === 2 && w < 6 && m > 3 ? 1 : 0)) % 7, bb, cx: 0, cz: 0, fac: 0, cp: null });
        if (++ct % 24 === 0) yield;
      }
      if (b && b.bb[2] >= X0 && b.bb[0] < X1 && b.bb[3] >= Z0 && b.bb[1] < Z1) reg(b);
      x += tx * w; z += tz * w;
    }
  }
  if (RG.extra) for (const h of RG.extra(C)) reg(blds.get(h.i) || nw(h.i, h.make())); // 細緻地標自己的房子
  OBJ[q] = C; ST[q] = 2; USE[q] = RG.t; OPENING = null; RG.stat.on++; RG.gen++;
  if (W.onRegion) for (const fn of W.onRegion) fn(C);
}
function close(q) { // 走遠了：把這一塊的索引拿掉，沒有別塊在用的建築、土地也丟掉
  const C = OBJ[q]; let dead = 0;
  for (const b of C.blds) if (--b.rc === 0) { blds.delete(b.i); b.gone = true; dead++; }
  for (const l of C.land) if (--l.rc === 0) lands.delete(l.id);
  for (let i = C.x0 / CELL; i < C.x1 / CELL; i++) for (let j = C.z0 / CELL; j < C.z1 / CELL; j++) { const k = key(i, j); bGrid.delete(k); dens.delete(k); }
  for (let i = C.x0 / TILE; i < C.x1 / TILE; i++) for (let j = C.z0 / TILE; j < C.z1 / TILE; j++) { const k = key(i, j); bTile.delete(k); lTile.delete(k); }
  if (dead) { const A = W.blds; let n = 0; for (let i = 0; i < A.length; i++) if (!A[i].gone) A[n++] = A[i]; A.length = n; }
  OBJ[q] = null; ST[q] = 1; RG.stat.off++; RG.gen++;
}
let OPENING = null, job = null, jobQ = -1;
function finish(q) { // 現在就要用：一次做完
  const t0 = performance.now(); let g;
  if (jobQ === q) { g = job; job = null; jobQ = -1; } else { g = open(q); }
  const keep = OPENING; OPENING = null; while (!g.next().done); OPENING = keep && keep.q !== q ? keep : null;
  RG.stat.sync++; RG.stat.syncMs += performance.now() - t0;
}
/* 這個範圍馬上要查：還沒拆開的塊現在拆。回傳 false＝有一塊的檔案還沒下載好（先當成空地） */
RG.t = 0; RG.miss = 0;
RG.need = function (x0, z0, x1, z1) {
  let i0 = Math.floor(x0 / CH) - RG.i0, i1 = Math.floor(x1 / CH) - RG.i0, j0 = Math.floor(z0 / CH) - RG.j0, j1 = Math.floor(z1 / CH) - RG.j0, ok = true;
  if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 >= RG.ni) i1 = RG.ni - 1; if (j1 >= RG.nj) j1 = RG.nj - 1;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const q = i * RG.nj + j, s = ST[q]; if (s === 2) USE[q] = RG.t; else if (s === 1) { finish(q); USE[q] = RG.t; } else if (s === 3) { ok = false; RG.miss++; RG.load(OBJ[q]); } }
  return ok;
};
/* 這個範圍可不可以直接查（不會觸發拆開） */
RG.has = function (x0, z0, x1, z1) { for (let i = Math.floor(x0 / CH); i <= Math.floor(x1 / CH); i++) for (let j = Math.floor(z0 / CH); j <= Math.floor(z1 / CH); j++) { const s = RG.state(i, j); if (s === 1 || s === 3) return false; } return true; };
/* 這個範圍的分區檔案都下載好了嗎（沒有就開始下載） */
RG.fileOk = function (x0, z0, x1, z1) { let ok = true; for (let i = Math.floor(x0 / CH); i <= Math.floor(x1 / CH); i++) for (let j = Math.floor(z0 / CH); j <= Math.floor(z1 / CH); j++) if (RG.state(i, j) === 3) { ok = false; RG.load(OBJ[(i - RG.i0) * RG.nj + j - RG.j0]); } return ok; };
/* 以區塊（TILE）或格子（CELL）查的表：自動先拆開那一塊 */
const tileMap = m => ({ get(k) { const i = (k >> 12) - 2048, j = (k & 4095) - 2048; RG.need(i * TILE, j * TILE, i * TILE, j * TILE); return m.get(k); } });

/* 玩家附近慢慢拆（每格最多 ms 毫秒），走遠的丟掉。R：要準備好的半徑 */
RG.step = function (px, pz, R, ms) {
  const t0 = performance.now(); let n = 0;
  for (;;) {
    if (!job) {
      let best = -1, bd = R; const i0 = Math.floor((px - R) / CH), i1 = Math.floor((px + R) / CH), j0 = Math.floor((pz - R) / CH), j1 = Math.floor((pz + R) / CH);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const s = RG.state(i, j); if (s !== 1 && s !== 3) continue; const dx = Math.max(i * CH - px, 0, px - i * CH - CH), dz = Math.max(j * CH - pz, 0, pz - j * CH - CH), d = Math.hypot(dx, dz); if (d >= bd) continue; const q = (i - RG.i0) * RG.nj + j - RG.j0; if (s === 3) { RG.load(OBJ[q]); continue; } bd = d; best = q; }
      if (best < 0) break; job = open(best); jobQ = best;
    }
    const a = performance.now(), d = job.next().done, b = performance.now(); if (b - a > RG.stat.stepMax) RG.stat.stepMax = b - a; n++;
    if (d) { job = null; jobQ = -1; } if (b - t0 > ms) break;
  }
  return n;
};
RG.busy = () => jobQ >= 0;
RG.trim = function (px, pz, R, age, max) { // 離玩家 R 公尺以上、而且 age 秒沒人查過的塊；max：這次最多收幾塊（每塊約 1 毫秒）
  let n = 0; for (let q = 0; q < ST.length; q++) { if (ST[q] !== 2) continue; const C = OBJ[q], dx = Math.max(C.x0 - px, 0, px - C.x1), dz = Math.max(C.z0 - pz, 0, pz - C.z1); if (Math.hypot(dx, dz) < R || RG.t - USE[q] < age) continue; close(q); if (++n === max) break; } return n;
};
RG.land = id => lands.get(id); // 編號 → 土地（那一塊拆開了才有）
/* 一塊一塊看過整張地圖（測試用）：原本沒拆開的看完就收回去 */
RG.scan = function (fn) { for (let q = 0; q < ST.length; q++) { if (ST[q] !== 1 && ST[q] !== 2) continue; const on = ST[q] === 2; if (!on) finish(q); fn(OBJ[q]); if (!on) close(q); } };
RG.open = () => { const a = []; for (let q = 0; q < ST.length; q++) if (ST[q] === 2) a.push(OBJ[q]); return a; }; // 目前拆開的塊
/* 下載好的土地使用全部拆一份（大地圖、開場找地點用）；o.file 只要某一區、o.t 只要某種 */
RG.allLand = function (o) {
  const seen = new Map();
  RG.files.forEach((f, fi) => { if (f.st !== 2 || (o && o.file && f.id !== o.file)) return; for (let k = 0; k < f.chunks.length; k += 2) { const q = (f.chunks[k] - RG.i0) * RG.nj + f.chunks[k + 1] - RG.j0; readLand(new Reader(SRC[q]), f.chunks[k] * CH * 10, f.chunks[k + 1] * CH * 10, (id, t, n, p) => { if ((o && o.t && t !== o.t) || seen.has(id)) return; seen.set(id, lands.get(id) || { t, p, n, id, bb: bbOf(p), rc: 0 }); }); } });
  return [...seen.values()].sort((a, b) => a.id - b.id);
};

/* ---------- 下載分區檔案：開場只有中壢，其他的在背景一個一個來 ---------- */
RG.load = function (fi) {
  const f = RG.files[fi]; if (!f || f.st) return; f.st = 1; if (typeof document === 'undefined' || !document.head) return;
  const s = document.createElement('script'); s.src = f.url; s.async = true;
  s.onerror = () => { f.st = 0; f.fail = (f.fail || 0) + 1; s.remove(); }; s.onload = () => s.remove(); document.head.appendChild(s);
};
RG.loadAll = function () { const i = RG.files.findIndex(f => !f.st && !(f.fail > 3)); if (i < 0 || RG.files.some(f => f.st === 1)) return i < 0; RG.load(i); return false; }; // 一次一個

/* city.js 一開始呼叫：init(b) 算每棟的高度、外牆等等 */
RG.attach = function (w, init) { W = w; initB = init; W.blds = []; W.bTile = tileMap(bTile); W.landTile = tileMap(lTile); W.density = (i, j) => { RG.need(i * CELL, j * CELL, i * CELL, j * CELL); return dens.get(key(i, j)) || 0; }; };
})();
