'use strict';
/* 真實中壢（核心）：讀取 OpenStreetMap 轉出的中壢區地圖（assets/map/zhongli.js），建立空間索引、碰撞、地面高度、路名、局部尋路與地圖。
   畫面上的區塊在 cityb.js 依玩家位置即時產生與卸載。座標：原點＝中壢火車站，x 往東、z 往南，單位公尺。 */
(function () {
const M = window.ZHONGLI_MAP;
const OLD = G.world;
const W = G.world = { ready: !!M, TILE: 256, CELL: 32, shops: [], rooms: [], busStops: [], parkCars: [], parkScooters: [], policePark: [], colliders: [], grid: new Map(), anchors: {}, FONT: OLD && OLD.FONT };
if (!M) { console.warn('找不到中壢地圖資料 assets/map/zhongli.js'); return; }
const CELL = W.CELL, TILE = W.TILE;
const key = (i, j) => (i + 2048) * 4096 + (j + 2048);
const push = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };
const hash = (i, s) => { let h = (i * 2654435761 + (s || 0) * 97) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
W.hash = hash;
const NAMES = M.names; W.name = i => (i >= 0 ? NAMES[i] : '');

/* ---------- 幾何工具 ---------- */
const G2 = W.geo = {
  pip(p, x, z) { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; },
  area(p) { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; },
  centroid(p) { let x = 0, z = 0; const n = p.length / 2; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / n, z / n]; },
  // 線段上離 (px,pz) 最近的點，回傳 [x, z, t, 距離平方]
  near(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const x = ax + dx * t, z = az + dz * t; return [x, z, t, (px - x) * (px - x) + (pz - z) * (pz - z)]; },
  // 兩線段交點參數（沒交就回傳 -1）：回傳 a 上的 t
  segX(ax, az, bx, bz, cx, cz, dx, dz) {
    const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx; if (Math.abs(den) < 1e-12) return -1;
    const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
    return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? t : -1;
  },
  // 用矩形裁切多邊形（Sutherland–Hodgman）
  clip(p, x0, z0, x1, z1) {
    let out = p;
    const edges = [[(x, z) => x >= x0, (ax, az, bx, bz) => { const t = (x0 - ax) / (bx - ax); return [x0, az + (bz - az) * t]; }], [(x, z) => x <= x1, (ax, az, bx, bz) => { const t = (x1 - ax) / (bx - ax); return [x1, az + (bz - az) * t]; }],
      [(x, z) => z >= z0, (ax, az, bx, bz) => { const t = (z0 - az) / (bz - az); return [ax + (bx - ax) * t, z0]; }], [(x, z) => z <= z1, (ax, az, bx, bz) => { const t = (z1 - az) / (bz - az); return [ax + (bx - ax) * t, z1]; }]];
    for (const [ins, cut] of edges) {
      const src = out, res = []; const n = src.length; if (!n) break;
      for (let i = 0; i < n; i += 2) { const j = (i + n - 2) % n, ax = src[j], az = src[j + 1], bx = src[i], bz = src[i + 1], ia = ins(ax, az), ib = ins(bx, bz);
        if (ib) { if (!ia) res.push(...cut(ax, az, bx, bz)); res.push(bx, bz); } else if (ia) res.push(...cut(ax, az, bx, bz)); }
      out = res;
    }
    return out;
  },
};
const { pip, near } = G2;

/* ---------- 道路 ---------- */
const R = M.roads, J = [];
for (let i = 0; i < M.junctions; i++) J.push({ x: 0, z: 0, ends: [], deg: 0, r: 0, sig: false, maxc: 99 });
const segGrid = new Map(), segTile = new Map(), vtxTile = new Map();
R.forEach((r, ri) => {
  // 只有國道、快速道路的高架橋畫成高架（不能開上去）；一般道路的橋（過溪、跨鐵路的陸橋）和短的地下道都當成平面道路，
  // 不然整個城市會被河和鐵路切成好幾塊，車子、導航都過不去
  if (r.c >= 3 && r.tu) { let L = 0; const p = r.p; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (L < 400) { r.tu = 0; r.under = 1; } }
  r.elev = r.c <= 2 && !!(r.b || (r.l || 0) >= 1);
  r.drive = r.c <= 9 ? !r.tu && !r.elev : false;
  const p = r.p, n = p.length / 2; r.len = [0];
  for (let i = 1; i < n; i++) r.len.push(r.len[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
  for (let i = 0; i < n - 1; i++) {
    const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], m = r.w / 2 + 3;
    const i0 = Math.floor((Math.min(ax, bx) - m) / CELL), i1 = Math.floor((Math.max(ax, bx) + m) / CELL), j0 = Math.floor((Math.min(az, bz) - m) / CELL), j1 = Math.floor((Math.max(az, bz) + m) / CELL);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) push(segGrid, key(a, b), ri * 4096 + i);
    push(segTile, key(Math.floor((ax + bx) / 2 / TILE), Math.floor((az + bz) / 2 / TILE)), ri * 4096 + i);
  }
  for (let i = 0; i < n; i++) push(vtxTile, key(Math.floor(p[2 * i] / TILE), Math.floor(p[2 * i + 1] / TILE)), ri * 4096 + i);
  const j = r.j;
  for (let k = 0; k < j.length; k += 2) { const vi = j[k], q = J[j[k + 1]]; q.x = p[2 * vi]; q.z = p[2 * vi + 1]; q.ends.push(ri, vi); q.deg += (vi === 0 || vi === n - 1) ? 1 : 2; if (!r.elev && !r.tu) { q.r = Math.max(q.r, r.w / 2); q.maxc = Math.min(q.maxc, r.c); } }
});
for (let i = 0; i < M.signals.length; i += 2) { // 紅綠燈：對到最近的路口
  const x = M.signals[i], z = M.signals[i + 1]; let best = null, bd = 64;
  const a = segGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  for (const v of a) { const r = R[v >> 12]; for (let k = 0; k < r.j.length; k += 2) { const q = J[r.j[k + 1]], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd && q.deg >= 3) { bd = d; best = q; } } }
  if (best) best.sig = true;
}
// 每個路口都裝紅綠燈：三條以上可以開車的路（巷子以上，不算停車場通道、車道出入口）交會的地方
let sigAll = 0;
for (const q of J) {
  let arms = 0;
  for (let k = 0; k < q.ends.length; k += 2) { const r = R[q.ends[k]], vi = q.ends[k + 1]; if (!r.drive || r.c > 8) continue; arms += (vi === 0 || vi === r.p.length / 2 - 1) ? 1 : 2; }
  q.arms = arms;
  if (arms >= 3 && !q.sig) { q.sig = true; sigAll++; }
}
W.sigAdded = sigAll;
W.roads = R; W.junctions = J; W.segGrid = segGrid; W.segTile = segTile; W.vtxTile = vtxTile; W.key = key;
/* 車道圖：路口與路口之間的一段路 */
const E = W.edges = [];
R.forEach((r, ri) => {
  if (!r.drive) return;
  const j = r.j;
  for (let k = 0; k + 2 < j.length; k += 2) {
    const i0 = j[k], i1 = j[k + 2], a = j[k + 1], b = j[k + 3]; if (i1 <= i0) continue;
    const e = { id: E.length, ri, i0, i1, a, b, len: r.len[i1] - r.len[i0], c: r.c, w: r.w, o: r.o };
    E.push(e); (J[a].e = J[a].e || []).push(e.id); (J[b].e = J[b].e || []).push(e.id);
  }
});
/* 沿著一段路取點：s 從 a 端算起的距離，side 是往右的偏移 */
W.edgePt = function (e, s, side) {
  const r = R[e.ri], p = r.p, L = r.len, target = L[e.i0] + Math.max(0, Math.min(e.len, s));
  let i = e.i0; while (i < e.i1 - 1 && L[i + 1] < target) i++;
  const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], sl = L[i + 1] - L[i] || 1, t = (target - L[i]) / sl;
  const dx = (bx - ax) / sl, dz = (bz - az) / sl;
  return { x: ax + (bx - ax) * t - dz * (side || 0), z: az + (bz - az) * t + dx * (side || 0), dx, dz };
};
/* 人行道：主要道路兩側，路口附近截斷 */
const swGrid = new Map(); const SW = 2.6;
R.forEach((r, ri) => {
  if (r.elev || r.tu || !(r.c >= 3 && r.c <= 5 || (r.c === 6 && r.w >= 8))) return;
  r.sw = true;
  const p = r.p, n = p.length / 2, cut = [];
  for (let k = 0; k < r.j.length; k += 2) { const q = J[r.j[k + 1]]; if (q.deg >= 3) cut.push(r.len[r.j[k]], q.r + 2); }
  r.swCut = cut;
  const sides = r.o === 1 ? [1] : r.o === -1 ? [-1] : [1, -1];
  r.swSides = sides;
  for (let i = 0; i < n - 1; i++) {
    const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], m = r.w / 2 + SW + 1;
    const i0 = Math.floor((Math.min(ax, bx) - m) / CELL), i1 = Math.floor((Math.max(ax, bx) + m) / CELL), j0 = Math.floor((Math.min(az, bz) - m) / CELL), j1 = Math.floor((Math.max(az, bz) + m) / CELL);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) push(swGrid, key(a, b), ri * 4096 + i);
  }
});
const inCut = (r, s) => { const c = r.swCut; for (let k = 0; k < c.length; k += 2) if (Math.abs(s - c[k]) < c[k + 1]) return true; return false; };
W.inCut = inCut; W.SW = SW;

/* ---------- 建築 ---------- */
// OpenStreetMap 沒畫到的地方，tools/fillblocks.js 沿路補上的房子：一排一筆 [x, z, tx, tz, nx, nz, 深度, 高度, 外牆, 類型, 寬1, 寬2, …]
if (M.gr && !M.grDone) {
  M.grDone = true;
  for (const g of M.gr) {
    let x = g[0], z = g[1]; const tx = g[2], tz = g[3], nx = g[4], nz = g[5], d = g[6], h = g[7], f = g[8], t = g[9];
    for (let k = 10; k < g.length; k++) {
      const w = g[k], p = [x, z, x + tx * w, z + tz * w, x + tx * w + nx * d, z + tz * w + nz * d, x + nx * d, z + nz * d];
      M.bld.push({ p, t, a: Math.round(w * d), h, g: 1, f: (f + (k % 2 && t === 2 && w < 6 && (g.length - 10) > 3 ? 1 : 0)) % 7 }); x += tx * w; z += tz * w;
    }
  }
}
W.genCount = M.gr ? M.bld.filter(b => b.g).length : 0;
const B = W.blds = M.bld, bGrid = new Map(), bTile = new Map();
const nearStation = (x, z) => Math.hypot(x, z);
B.forEach((b, bi) => {
  if (G2.area(b.p) < 0) { const p = b.p, q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); b.p = q; } // 統一成逆時針（外法線＝(dz,-dx)）
  const p = b.p; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  b.bb = [x0, z0, x1, z1]; const c = G2.centroid(p); b.cx = c[0]; b.cz = c[1]; b.i = bi;
  const h0 = hash(bi), d = nearStation(b.cx, b.cz), urb = d < 700 ? 1.45 : d < 1500 ? 1.2 : d < 3000 ? 1 : 0.85, a = b.a;
  if (!b.h) {
    const fl = n => Math.round(n) * 3.3 + 0.6;
    switch (b.t) {
      case 1: b.h = fl(2 + h0 * 2); break;
      case 3: b.h = fl(Math.max(6, (8 + h0 * 14) * (a > 600 ? 1.2 : 0.8))); break;
      case 4: b.h = fl((3 + h0 * 6) * urb); break;
      case 5: b.h = 6 + h0 * 6; break;
      case 6: b.h = 3.2; break;
      case 7: b.h = 8 + h0 * 3; break;
      case 8: b.h = fl(3 + h0 * 2); break;
      case 9: b.h = fl(6 + h0 * 8); break;
      case 10: b.h = 14; break;
      case 11: b.h = fl(3 + h0 * 3); break;
      case 13: b.h = 3.5; break;
      case 14: b.h = fl(2 + h0 * 4); break;
      default: b.h = a < 60 ? fl(1 + h0 * 2) : a < 220 ? fl((3 + h0 * 2.4) * Math.min(urb, 1.25)) : a < 900 ? fl((4 + h0 * 4) * urb) : a < 3500 ? fl((5 + h0 * 8) * urb) : fl(2 + h0 * 4);
    }
  }
  b.fac = b.t === 5 ? 7 : b.f !== undefined ? b.f : Math.floor(hash(bi, 3) * 7);
  b.cp = p;                                                                                 // 碰撞用的輪廓（騎樓、店面會在產生區塊時改掉）
  const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
  for (let a2 = i0; a2 <= i1; a2++) for (let b2 = j0; b2 <= j1; b2++) push(bGrid, key(a2, b2), b);
  push(bTile, key(Math.floor(b.cx / TILE), Math.floor(b.cz / TILE)), b);
});
W.bTile = bTile;
/* 每 32 公尺格子的建築密度（決定地面是水泥還是草地） */
const dens = new Map(); for (const b of B) { const k = key(Math.floor(b.cx / CELL), Math.floor(b.cz / CELL)); dens.set(k, (dens.get(k) || 0) + 1); }
W.density = (i, j) => dens.get(key(i, j)) || 0;

/* ---------- 土地使用、水、鐵路、店家 ---------- */
const landTile = new Map(), waterTile = new Map(), railTile = new Map(), poiGrid = new Map(), poiTile = new Map();
const bboxTiles = (p, pad, fn) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } for (let a = Math.floor((x0 - pad) / TILE); a <= Math.floor((x1 + pad) / TILE); a++) for (let b = Math.floor((z0 - pad) / TILE); b <= Math.floor((z1 + pad) / TILE); b++) fn(key(a, b)); return [x0, z0, x1, z1]; };
M.land.forEach(l => { l.bb = bboxTiles(l.p, 0, k => push(landTile, k, l)); });
M.waterP.forEach(w => { w.poly = true; w.bb = bboxTiles(w.p, 0, k => push(waterTile, k, w)); });
M.waterL.forEach(w => { w.bb = bboxTiles(w.p, w.w, k => push(waterTile, k, w)); });
M.rails.forEach(r => { r.bb = bboxTiles(r.p, 4, k => push(railTile, k, r)); });
M.pois.forEach(q => { q.name = NAMES[q.n] || ''; push(poiGrid, key(Math.floor(q.x / CELL), Math.floor(q.z / CELL)), q); push(poiTile, key(Math.floor(q.x / TILE), Math.floor(q.z / TILE)), q); });
W.landTile = landTile; W.waterTile = waterTile; W.railTile = railTile; W.poiTile = poiTile; W.poiGrid = poiGrid; W.pois = M.pois;
W.busStops = M.buses.map(b => ({ x: b.x, z: b.z, name: NAMES[b.n] || '公車站' }));
W.bounds = M.bounds; W.boundary = M.boundary; W.credit = M.credit;
W.landAt = function (x, z) { const a = landTile.get(key(Math.floor(x / TILE), Math.floor(z / TILE))) || []; let best = null; for (const l of a) { const bb = l.bb; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue; if (pip(l.p, x, z) && (!best || (bb[2] - bb[0]) * (bb[3] - bb[1]) < (best.bb[2] - best.bb[0]) * (best.bb[3] - best.bb[1]))) best = l; } return best; };

/* ---------- 碰撞 ---------- */
// 小物件（路燈、樹、電線桿…）仍用軸對齊方塊；建築與店面隔間用多邊形
W.addCollider = function (x0, z0, x1, z1, h, thin, owner) {
  const c = { x0, z0, x1, z1, h: h === undefined ? 10 : h, thin: !!thin, owner };
  W.colliders.push(c);
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) push(W.grid, key(i, j), c);
  return c;
};
W.removeColliders = function (owner) {
  const keep = []; for (const c of W.colliders) if (c.owner !== owner) keep.push(c); W.colliders = keep;
  W.grid.forEach((a, k) => { const b = a.filter(c => c.owner !== owner); if (b.length) W.grid.set(k, b); else W.grid.delete(k); });
};
const xGrid = new Map(); // 額外的多邊形碰撞（店面隔間、關著的店）
const polyOwner = new Map(); // 主人 → 它登記的多邊形（卸載時只清自己的格子，不用掃整張表）
W.addPoly = function (p, h, owner) {
  const o = { p, h, owner, st: 0, keys: [] }; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  o.bb = [x0, z0, x1, z1];
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = key(i, j); push(xGrid, k, o); o.keys.push(k); }
  let a = polyOwner.get(owner); if (!a) polyOwner.set(owner, a = []); a.push(o);
  return o;
};
W.removePolys = function (owner) {
  const a = polyOwner.get(owner); if (!a) return; polyOwner.delete(owner);
  for (const o of a) for (const k of o.keys) { const arr = xGrid.get(k); if (!arr) continue; const i = arr.indexOf(o); if (i >= 0) arr.splice(i, 1); if (!arr.length) xGrid.delete(k); }
};
let stamp = 1;
function eachPoly(x0, z0, x1, z1, fn) {
  stamp++;
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
    const k = key(i, j), a = bGrid.get(k);
    if (a) for (const b of a) { if (b.st === stamp) continue; b.st = stamp; const bb = b.bb; if (bb[2] < x0 || bb[0] > x1 || bb[3] < z0 || bb[1] > z1) continue; if (b.t === 6 || b.m) continue; if (fn(b.cp, b.h, b) === false) return; }
    const c = xGrid.get(k);
    if (c) for (const o of c) { if (o.st === stamp || o.raised !== undefined) continue; o.st = stamp; const bb = o.bb; if (bb[2] < x0 || bb[0] > x1 || bb[3] < z0 || bb[1] > z1) continue; if (fn(o.p, o.h, o) === false) return; }
  }
}
W.eachPoly = eachPoly;
function pushOut(p, r, poly) {
  let best = 1e18, bx = 0, bz = 0;
  for (let i = 0, n = poly.length, j = n - 2; i < n; j = i, i += 2) { const q = near(p.x, p.z, poly[j], poly[j + 1], poly[i], poly[i + 1]); if (q[3] < best) { best = q[3]; bx = q[0]; bz = q[1]; } }
  const inside = pip(poly, p.x, p.z);
  if (!inside && best >= r * r) return null;
  const d = Math.sqrt(best) || 1e-6;
  let nx = (p.x - bx) / d, nz = (p.z - bz) / d; if (inside) { nx = -nx; nz = -nz; }
  p.x = bx + nx * r; p.z = bz + nz * r; return { x: nx, z: nz };
}
W.collide = function (p, r) {
  let hit = null;
  const i0 = Math.floor((p.x - r) / CELL), i1 = Math.floor((p.x + r) / CELL), j0 = Math.floor((p.z - r) / CELL), j1 = Math.floor((p.z + r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) {
      const nx = p.x < c.x0 ? c.x0 : p.x > c.x1 ? c.x1 : p.x, nz = p.z < c.z0 ? c.z0 : p.z > c.z1 ? c.z1 : p.z, dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; hit = { x: dx / d, z: dz / d }; }
      else { const l = p.x - c.x0, rt = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rt, t, b); if (m === l) { p.x = c.x0 - r; hit = { x: -1, z: 0 }; } else if (m === rt) { p.x = c.x1 + r; hit = { x: 1, z: 0 }; } else if (m === t) { p.z = c.z0 - r; hit = { x: 0, z: -1 }; } else { p.z = c.z1 + r; hit = { x: 0, z: 1 }; } }
    }
  }
  eachPoly(p.x - r, p.z - r, p.x + r, p.z + r, (poly) => { const h = pushOut(p, r, poly); if (h) hit = h; });
  const bb = M.bounds, m = 40;
  if (p.x < bb[0] - m) { p.x = bb[0] - m; hit = { x: 1, z: 0 }; } else if (p.x > bb[2] + m) { p.x = bb[2] + m; hit = { x: -1, z: 0 }; }
  if (p.z < bb[1] - m) { p.z = bb[1] - m; hit = { x: 0, z: 1 }; } else if (p.z > bb[3] + m) { p.z = bb[3] + m; hit = { x: 0, z: -1 }; }
  return hit;
};
W.blocked = function (x, z, r) { const q = { x, z }; W.collide(q, r); return Math.abs(q.x - x) > 1e-4 || Math.abs(q.z - z) > 1e-4; };
W.hitsSolid = function (x, z, r) {
  let hit = false;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) { if (c.thin) continue; const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true; }
  }
  eachPoly(x - r, z - r, x + r, z + r, poly => { if (pip(poly, x, z)) { hit = true; return false; } for (let i = 0, n = poly.length, j = n - 2; i < n; j = i, i += 2) if (near(x, z, poly[j], poly[j + 1], poly[i], poly[i + 1])[3] < r * r) { hit = true; return false; } });
  return hit;
};
/* 2D 視線：兩點之間有沒有被建築擋住 */
W.segHit = function (ax, az, bx, bz, low) {
  let hit = false;
  eachPoly(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (poly, h) => {
    if (!low && h < 2) return;
    for (let i = 0, n = poly.length, j = n - 2; i < n; j = i, i += 2) if (G2.segX(ax, az, bx, bz, poly[j], poly[j + 1], poly[i], poly[i + 1]) >= 0) { hit = true; return false; }
    if (pip(poly, ax, az) || pip(poly, bx, bz)) { hit = true; return false; }
  });
  if (hit) return true;
  const dx = bx - ax, dz = bz - az;
  for (let i = Math.floor(Math.min(ax, bx) / CELL); i <= Math.floor(Math.max(ax, bx) / CELL); i++) for (let j = Math.floor(Math.min(az, bz) / CELL); j <= Math.floor(Math.max(az, bz) / CELL); j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) {
      if ((!low && c.h < 2) || c.thin) continue;
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) < 1e-9) { if (ax < c.x0 || ax > c.x1) continue; } else { let p = (c.x0 - ax) / dx, q = (c.x1 - ax) / dx; if (p > q) { const t = p; p = q; q = t; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (az < c.z0 || az > c.z1) continue; } else { let p = (c.z0 - az) / dz, q = (c.z1 - az) / dz; if (p > q) { const t = p; p = q; q = t; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) continue; }
      return true;
    }
  }
  return false;
};
/* 3D 射線（子彈、鏡頭）：回傳最近的命中距離 */
W.rayHit = function (ox, oy, oz, dx, dy, dz, maxT, skipThin) {
  let best = maxT;
  if (dy < -1e-6) { const t = -oy / dy; if (t > 0 && t < best) best = t; }
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  eachPoly(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), (poly, h) => {
    if (skipThin && h < 1.5) return;
    for (let i = 0, n = poly.length, j = n - 2; i < n; j = i, i += 2) {
      const t = G2.segX(ox, oz, ex, ez, poly[j], poly[j + 1], poly[i], poly[i + 1]); if (t < 0) continue;
      const tt = t * maxT, y = oy + dy * tt; if (tt > 1e-3 && tt < best && y >= 0 && y <= h) best = tt;
    }
    if (oy > h && dy < -1e-6) { const tt = (h - oy) / dy; if (tt > 0 && tt < best && pip(poly, ox + dx * tt, oz + dz * tt)) best = tt; }
  });
  for (let i = Math.floor(Math.min(ox, ex) / CELL); i <= Math.floor(Math.max(ox, ex) / CELL); i++) for (let j = Math.floor(Math.min(oz, ez) / CELL); j <= Math.floor(Math.max(oz, ez) / CELL); j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) {
      if (skipThin && (c.thin || c.h < 1.5)) continue;
      let t0 = -1e9, t1 = 1e9, p, q, t;
      if (Math.abs(dx) < 1e-9) { if (ox < c.x0 || ox > c.x1) continue; } else { p = (c.x0 - ox) / dx; q = (c.x1 - ox) / dx; if (p > q) { t = p; p = q; q = t; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) continue; }
      if (Math.abs(dy) < 1e-9) { if (oy < 0 || oy > c.h) continue; } else { p = -oy / dy; q = (c.h - oy) / dy; if (p > q) { t = p; p = q; q = t; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (oz < c.z0 || oz > c.z1) continue; } else { p = (c.z0 - oz) / dz; q = (c.z1 - oz) / dz; if (p > q) { t = p; p = q; q = t; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) continue; }
      if (t0 > 0 && t0 < best) best = t0;
    }
  }
  return best;
};

/* ---------- 路面與人行道 ---------- */
const raised = new Map(); // 騎樓、店裡的地板（由區塊產生時登記）
W.addRaised = function (p, y, owner) { const o = W.addPoly(p, 0, owner); o.raised = y; o.p2 = p; return o; };
W.groundY = function (x, z) {
  const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
  const a = swGrid.get(k);
  if (a) for (const v of a) {
    const r = R[v >> 12], i = v & 4095, p = r.p, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
    const t = ((x - ax) * dx + (z - az) * dz) / L2; if (t < 0 || t > 1) continue;
    const L = Math.sqrt(L2), side = ((x - ax) * -dz + (z - az) * dx) / L, d = Math.abs(side), hw = r.w / 2;
    if (d < hw || d > hw + SW) continue;
    if (r.swSides.length === 1 && Math.sign(side) !== r.swSides[0]) continue;
    if (inCut(r, r.len[i] + t * L)) continue;
    return 0.12;
  }
  const c = xGrid.get(k);
  if (c) for (const o of c) if (o.raised !== undefined && pip(o.p, x, z)) return o.raised;
  return 0;
};
W.onRoad = function (x, z) {
  const a = segGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return false;
  for (const v of a) { const r = R[v >> 12]; if (!r.drive) continue; const i = v & 4095, p = r.p; if (near(x, z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3])[3] < (r.w / 2) ** 2) return true; }
  return false;
};
/* 最近的一段車道（給車流、行人用） */
W.nearestEdge = function (x, z, maxD, filter) {
  let best = null, bd = (maxD || 60) ** 2;
  const rr = Math.ceil((maxD || 60) / CELL);
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  for (let i = ci - rr; i <= ci + rr; i++) for (let j = cj - rr; j <= cj + rr; j++) {
    const a = segGrid.get(key(i, j)); if (!a) continue;
    for (const v of a) { const ri = v >> 12, r = R[ri]; if (!r.drive) continue; const si = v & 4095, p = r.p; const q = near(x, z, p[2 * si], p[2 * si + 1], p[2 * si + 2], p[2 * si + 3]); if (q[3] >= bd) continue;
      const s = r.len[si] + q[2] * (r.len[si + 1] - r.len[si]); const e = W.edgeAt(ri, s); if (!e || (filter && !filter(e))) continue; bd = q[3]; best = { e, s: s - r.len[e.i0], x: q[0], z: q[1], d: Math.sqrt(q[3]) }; }
  }
  return best;
};
const edgeByRoad = new Map(); for (const e of E) push(edgeByRoad, e.ri, e);
W.edgeAt = function (ri, s) { const a = edgeByRoad.get(ri); if (!a) return null; const r = R[ri]; for (const e of a) if (s >= r.len[e.i0] - 1e-6 && s <= r.len[e.i1] + 1e-6) return e; return null; };

/* ---------- 地名 ---------- */
const nameCache = new Map();
W.areaName = function (x, z) {
  for (const k in W.anchors) { const a = W.anchors[k]; if (a.label && Math.hypot(x - a.x, z - a.z) < (a.r || 60)) return a.label; }
  const ck = key(Math.floor(x / 12), Math.floor(z / 12)); const c = nameCache.get(ck); if (c !== undefined) return c;
  let best = '', bd = 30 * 30;
  for (let i = Math.floor((x - 30) / CELL); i <= Math.floor((x + 30) / CELL); i++) for (let j = Math.floor((z - 30) / CELL); j <= Math.floor((z + 30) / CELL); j++) {
    const a = segGrid.get(key(i, j)); if (!a) continue;
    for (const v of a) { const r = R[v >> 12]; if (r.n < 0 || r.c > 9) continue; const si = v & 4095, p = r.p, q = near(x, z, p[2 * si], p[2 * si + 1], p[2 * si + 2], p[2 * si + 3]); const d = q[3] + r.c * 8; if (d < bd) { bd = d; best = NAMES[r.n]; } }
  }
  if (!best) { const l = W.landAt(x, z); best = l && l.n >= 0 ? NAMES[l.n] : '中壢區'; }
  if (nameCache.size > 4000) nameCache.clear(); nameCache.set(ck, best);
  return best;
};
/* 站在哪一間店／房間裡（房間是騎樓後面的四邊形） */
W.roomAt = function (x, z) {
  for (const r of W.rooms) {
    if (!r.bb) { const p = r.poly; r.bb = [Math.min(p[0], p[2], p[4], p[6]), Math.min(p[1], p[3], p[5], p[7]), Math.max(p[0], p[2], p[4], p[6]), Math.max(p[1], p[3], p[5], p[7])]; }
    const b = r.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
    if (pip(r.poly, x, z)) return r;
  }
  return null;
};
/* 找地點：依名字或類別找最近的店家地標 */
W.findPoi = function (test, x, z) { let best = null, bd = 1e18; for (const q of M.pois) { if (!test(q)) continue; const d = (q.x - (x || 0)) ** 2 + (q.z - (z || 0)) ** 2; if (d < bd) { bd = d; best = q; } } return best; };
/* 某點旁邊最近的路邊（車子可以停、人可以站的位置） */
W.curbNear = function (x, z, maxD, inset) {
  const n = W.nearestEdge(x, z, maxD || 80); if (!n) return { x, z, yaw: 0 };
  const c = W.edgePt(n.e, n.s, 0), side = ((x - c.x) * -c.dz + (z - c.z) * c.dx) >= 0 ? 1 : -1;
  const q = W.edgePt(n.e, n.s, side * (R[n.e.ri].w / 2 - (inset === undefined ? -1 : inset)));
  return { x: q.x, z: q.z, yaw: Math.atan2(q.dx, q.dz), side, road: n, dx: q.dx, dz: q.dz };
};

/* ---------- 局部尋路（2 公尺格子，只在需要時建出起點與終點附近的一塊） ---------- */
let navCache = null;
W.findPath = function (ax, az, bx, bz, limit) {
  const S = 2, pad = 30;
  let x0 = Math.min(ax, bx) - pad, x1 = Math.max(ax, bx) + pad, z0 = Math.min(az, bz) - pad, z1 = Math.max(az, bz) + pad;
  if (x1 - x0 > 260 || z1 - z0 > 260) return null;
  x0 = Math.floor(x0 / 16) * 16; z0 = Math.floor(z0 / 16) * 16; x1 = Math.ceil(x1 / 16) * 16; z1 = Math.ceil(z1 / 16) * 16;
  const nx = Math.round((x1 - x0) / S), nz = Math.round((z1 - z0) / S), k = x0 + ',' + z0 + ',' + nx + ',' + nz;
  if (!navCache || navCache.k !== k || G.t - navCache.t > 4) {
    const g = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = W.hitsSolid(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S, 0.7) ? 1 : 0;
    navCache = { k, t: G.t, g, nx, nz, x0, z0 };
  }
  const { g, nx: NX, nz: NZ } = navCache, ci = (x) => Math.max(0, Math.min(NX - 1, Math.floor((x - x0) / S))), cj = z => Math.max(0, Math.min(NZ - 1, Math.floor((z - z0) / S)));
  const freeNear = (i, j) => { if (!g[j * NX + i]) return j * NX + i; for (let r = 1; r < 6; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < NX && jj < NZ && !g[jj * NX + ii]) return jj * NX + ii; } return -1; };
  const s = freeNear(ci(ax), cj(az)), t = freeNear(ci(bx), cj(bz)); if (s < 0 || t < 0) return null;
  const N2 = NX * NZ, gs = new Float32Array(N2).fill(1e9), fr = new Int32Array(N2).fill(-1), done = new Uint8Array(N2), heap = [];
  const ti = t % NX, tj = (t - ti) / NX, H = q => { const i = q % NX, dx = Math.abs(i - ti), dz = Math.abs((q - i) / NX - tj); return dx + dz - 0.586 * Math.min(dx, dz); };
  const hpush = (q, f) => { heap.push([f, q]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const hpop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r2 = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r2 < heap.length && heap[r2][0] < heap[m][0]) m = r2; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  gs[s] = 0; hpush(s, H(s)); let it = 0;
  while (heap.length && it++ < (limit || 6000)) {
    const q = hpop()[1]; if (done[q]) continue; done[q] = 1; if (q === t) break;
    const i = q % NX, j = (q - i) / NX;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue; const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
      const nq = jj * NX + ii; if (g[nq] || done[nq]) continue; if (a && b && (g[j * NX + ii] || g[jj * NX + i])) continue;
      const c = gs[q] + (a && b ? 1.414 : 1); if (c < gs[nq]) { gs[nq] = c; fr[nq] = q; hpush(nq, c + H(nq)); }
    }
  }
  if (fr[t] < 0 && s !== t) return null;
  const path = []; let q = t; while (q >= 0) { const i = q % NX; path.push([x0 + (i + 0.5) * S, z0 + ((q - i) / NX + 0.5) * S]); q = fr[q]; }
  return path.reverse();
};

/* ---------- 紅綠燈：全市同步，A 組（主要道路方向）和 B 組輪流 ---------- */
W.lightState = function (grp) { const t = (G.t % 46) / 46; const A = t < 0.43 ? 'g' : t < 0.5 ? 'y' : 'r', Bs = t < 0.5 ? 'r' : t < 0.93 ? 'g' : 'y'; return grp === 'B' ? Bs : A; };
/* 某條路在某路口屬於哪一組燈：跟路口最大條的路同方向的是 A 組 */
W.lightGroup = function (q, dx, dz) {
  if (!q.axis) { let best = 99, ax = 1, az = 0; for (let k = 0; k < q.ends.length; k += 2) { const r = R[q.ends[k]], vi = q.ends[k + 1], p = r.p, n = p.length / 2; const vj = vi < n - 1 ? vi + 1 : vi - 1; const c = r.c + (r.elev ? 50 : 0); if (c < best) { best = c; ax = p[2 * vj] - p[2 * vi]; az = p[2 * vj + 1] - p[2 * vi + 1]; } } const l = Math.hypot(ax, az) || 1; q.axis = [ax / l, az / l]; }
  return Math.abs(dx * q.axis[0] + dz * q.axis[1]) > 0.7071 ? 'A' : 'B';
};

/* ---------- 地圖（小地圖用 256 公尺一塊的快取，大地圖整區畫一次） ---------- */
const LC = { 1: '#3a3f46', 2: '#4a4640', 3: '#41444a', 4: '#3e5a32', 5: '#3d6a35', 6: '#2f5a2a', 7: '#4a4a3e', 8: '#5a5240', 9: '#5a3a35', 10: '#4a5040', 11: '#3f6b3a', 12: '#4b7041', 13: '#4a4a52', 14: '#4a5560', 16: '#5a5650' };
const RCOL = c => c <= 2 ? '#e8c35a' : c <= 4 ? '#d8d8d8' : c <= 7 ? '#a9adb3' : '#8a8f96';
const mapTiles = new Map();
function drawMapTile(i, j) {
  const c = document.createElement('canvas'); c.width = c.height = TILE; const x = c.getContext('2d'), X0 = i * TILE, Z0 = j * TILE;
  x.fillStyle = '#2b2f35'; x.fillRect(0, 0, TILE, TILE);
  const poly = (p, fill) => { x.beginPath(); x.moveTo(p[0] - X0, p[1] - Z0); for (let k = 2; k < p.length; k += 2) x.lineTo(p[k] - X0, p[k + 1] - Z0); x.closePath(); x.fillStyle = fill; x.fill(); };
  for (const l of landTile.get(key(i, j)) || []) poly(l.p, LC[l.t] || '#33363b');
  for (const w of waterTile.get(key(i, j)) || []) { if (w.poly) poly(w.p, '#2f6f9f'); else { x.strokeStyle = '#2f6f9f'; x.lineWidth = Math.max(1.5, w.w); x.beginPath(); x.moveTo(w.p[0] - X0, w.p[1] - Z0); for (let k = 2; k < w.p.length; k += 2) x.lineTo(w.p[k] - X0, w.p[k + 1] - Z0); x.stroke(); } }
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const bd of bTile.get(key(a, b)) || []) { const bb = bd.bb; if (bb[2] < X0 || bb[0] > X0 + TILE || bb[3] < Z0 || bb[1] > Z0 + TILE) continue; poly(bd.p, '#555b64'); }
  x.lineCap = 'round'; x.lineJoin = 'round';
  const seen = new Set();
  for (const pass of [0, 1]) for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const v of segTile.get(key(a, b)) || []) {
    const r = R[v >> 12]; if (r.tu || (pass === 0) !== (r.c >= 6)) continue; const si = v & 4095, p = r.p;
    x.strokeStyle = r.elev ? '#6b6150' : RCOL(r.c); x.lineWidth = Math.max(1.2, r.w * (r.c >= 10 ? 0.6 : 1));
    x.beginPath(); x.moveTo(p[2 * si] - X0, p[2 * si + 1] - Z0); x.lineTo(p[2 * si + 2] - X0, p[2 * si + 3] - Z0); x.stroke();
  }
  for (const rl of railTile.get(key(i, j)) || []) { if (rl.tu) continue; x.strokeStyle = '#8a7f6a'; x.lineWidth = 3; x.setLineDash([6, 4]); x.beginPath(); x.moveTo(rl.p[0] - X0, rl.p[1] - Z0); for (let k = 2; k < rl.p.length; k += 2) x.lineTo(rl.p[k] - X0, rl.p[k + 1] - Z0); x.stroke(); x.setLineDash([]); }
  return c;
}
W.mapTile = function (i, j) { const k = key(i, j); let c = mapTiles.get(k); if (!c) { if (mapTiles.size > 140) mapTiles.delete(mapTiles.keys().next().value); c = drawMapTile(i, j); mapTiles.set(k, c); } return c; };
/* 小地圖：以 (cx,cz) 為中心、半徑 R 公尺，畫到 ctx 的 S×S 像素 */
W.drawMini = function (ctx, cx, cz, Rm, S) {
  const sc = S / (Rm * 2); ctx.save(); ctx.scale(sc, sc); ctx.translate(Rm - cx, Rm - cz);
  for (let i = Math.floor((cx - Rm) / TILE); i <= Math.floor((cx + Rm) / TILE); i++) for (let j = Math.floor((cz - Rm) / TILE); j <= Math.floor((cz + Rm) / TILE); j++) ctx.drawImage(W.mapTile(i, j), i * TILE, j * TILE);
  ctx.restore();
};
/* 大地圖：整個中壢區 */
W.BIG = 1600;
W.bigMap = function () {
  if (W._big) return W._big;
  const bb = M.bounds, S = W.BIG, sc = S / Math.max(bb[2] - bb[0], bb[3] - bb[1]), c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  const T = (px, pz) => [(px - bb[0]) * sc, (pz - bb[1]) * sc]; W.bigT = T; W.bigS = sc;
  x.fillStyle = '#1d2024'; x.fillRect(0, 0, S, S);
  const path = p => { x.beginPath(); let q = T(p[0], p[1]); x.moveTo(q[0], q[1]); for (let k = 2; k < p.length; k += 2) { q = T(p[k], p[k + 1]); x.lineTo(q[0], q[1]); } };
  x.fillStyle = '#2b2f35'; for (const b of M.boundary) { path(b); x.fill(); }
  for (const l of M.land) { path(l.p); x.closePath(); x.fillStyle = LC[l.t] || '#33363b'; x.fill(); }
  for (const w of M.waterP) { path(w.p); x.closePath(); x.fillStyle = '#2f6f9f'; x.fill(); }
  x.strokeStyle = '#2f6f9f'; for (const w of M.waterL) { x.lineWidth = Math.max(0.8, w.w * sc); path(w.p); x.stroke(); }
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const pass of [11, 9, 7, 5, 3, 1]) for (const r of R) { if (r.tu || r.c > pass || r.c <= pass - 2) continue; x.strokeStyle = r.elev ? '#6b6150' : RCOL(r.c); x.lineWidth = Math.max(r.c <= 5 ? 1.4 : 0.6, r.w * sc); path(r.p); x.stroke(); }
  x.strokeStyle = '#a08f6a'; x.lineWidth = 2; for (const rl of M.rails) { if (rl.tu) continue; path(rl.p); x.stroke(); }
  x.strokeStyle = 'rgba(255,225,77,.55)'; x.lineWidth = 2; x.setLineDash([8, 6]); for (const b of M.boundary) { path(b); x.stroke(); } x.setLineDash([]);
  W._big = c; return c;
};
W.lightState.groups = true;
})();
