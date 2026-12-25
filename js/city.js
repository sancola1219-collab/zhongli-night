'use strict';
/* 真實中壢（核心）：讀取 OpenStreetMap 轉出的地圖骨幹（assets/map/base.js），建立空間索引、碰撞、地面高度、路名、局部尋路與地圖。
   建築、土地使用是分區的（assets/map/<區>.js）：js/region.js 靠近才拆開，這裡查碰撞、查土地時會自動把那一塊準備好。
   畫面上的區塊在 cityb.js 依玩家位置即時產生與卸載。座標：原點＝中壢火車站，x 往東、z 往南，單位公尺。 */
(function () {
const M = window.ZHONGLI_MAP, RG = window.MAPRG;
const OLD = G.world;
const W = G.world = { ready: !!M, TILE: 256, CELL: 32, shops: [], rooms: [], busStops: [], parkCars: [], parkScooters: [], policePark: [], colliders: [], grid: new Map(), anchors: {}, FONT: OLD && OLD.FONT };
if (!M) { console.warn('找不到地圖資料 assets/map/base.js'); return; }
const CELL = W.CELL, TILE = W.TILE;
const key = (i, j) => (i + 2048) * 4096 + (j + 2048);
const push = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };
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
const segGrid = new RG.CellIndex(), segTile = new RG.CellIndex(), vtxTile = new RG.CellIndex(); // 整張地圖的路段索引：平常壓在整數陣列裡，問到哪一格才展開
/* ---------- 國道網路（國道、快速道路、交流道）：整個是一層高架，可以開上去 ----------
   主線離地 7 m；國道互相跨越的地方，上面那條比下面高 6.4 m（內壢交流道有三層）；匝道接平面道路的路口是 0 m，
   往外最多 7.5% 的坡度爬上去。跨過平面道路、鐵路、河的地方至少 6.2 m（步道、小溝 4 m）。
   長的線段先加密成 20 m 以內一點，橋面高度才能順著坡度變化。每個頂點的高度放在 r.h。 */
const HW = W.hw = { BASE: 7, CLR: 6.4, GC: 6.2, SL: 0.045, SU: 0.075, conflicts: 0 };
{
  const mw = []; R.forEach((r, ri) => { if (r.c <= 2) { r.elev = 1; r.tu = 0; mw.push(ri); } });
  for (const ri of mw) { // 加密
    const r = R[ri], p = r.p, n = p.length / 2, np = [p[0], p[1]], map = [0];
    for (let i = 1; i < n; i++) { const ax = p[2 * i - 2], az = p[2 * i - 1], bx = p[2 * i], bz = p[2 * i + 1], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 20)); for (let s = 1; s <= k; s++) np.push(ax + (bx - ax) * s / k, az + (bz - az) * s / k); map.push(np.length / 2 - 1); }
    r.p = np; for (let k = 0; k < r.j.length; k += 2) r.j[k] = map[r.j[k]];
  }
  // 節點：每個頂點一個；路口共用的頂點是同一個節點
  const gndJ = new Set(); R.forEach(r => { if (r.c > 2 && r.c <= 9) for (let k = 1; k < r.j.length; k += 2) gndJ.add(r.j[k]); });
  const NX = [], NZ = [], ADJ = [], LB = [], UB = [], jNode = new Map();
  const mk = (x, z) => { NX.push(x); NZ.push(z); ADJ.push([]); LB.push(-1e9); UB.push(1e9); return NX.length - 1; };
  for (const ri of mw) {
    const r = R[ri], p = r.p, n = p.length / 2, jv = new Map(); for (let k = 0; k < r.j.length; k += 2) jv.set(r.j[k], r.j[k + 1]);
    r.hn = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const jq = jv.get(i); let id = jq === undefined ? undefined : jNode.get(jq);
      if (id === undefined) { id = mk(p[2 * i], p[2 * i + 1]); if (jq !== undefined) { jNode.set(jq, id); if (gndJ.has(jq)) UB[id] = 0; } }
      r.hn[i] = id; if (!r.k) LB[id] = Math.max(LB[id], HW.BASE);
      if (i) { const a = r.hn[i - 1], L = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); ADJ[a].push(id, L); ADJ[id].push(a, L); }
    }
  }
  const N = NX.length;
  const spread = (V, sl, up) => { // 從固定點往外傳：up=true 是下限（往外每公尺降 sl），false 是上限（往外每公尺升 sl）
    const hp = []; const pushH = (v, i) => { hp.push([v, i]); let c = hp.length - 1; while (c > 0) { const q = (c - 1) >> 1; if (up ? hp[q][0] >= hp[c][0] : hp[q][0] <= hp[c][0]) break; [hp[q], hp[c]] = [hp[c], hp[q]]; c = q; } };
    const popH = () => { const top = hp[0], last = hp.pop(); if (hp.length) { hp[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, rr = l + 1; let m = c; if (l < hp.length && (up ? hp[l][0] > hp[m][0] : hp[l][0] < hp[m][0])) m = l; if (rr < hp.length && (up ? hp[rr][0] > hp[m][0] : hp[rr][0] < hp[m][0])) m = rr; if (m === c) break; [hp[m], hp[c]] = [hp[c], hp[m]]; c = m; } } return top; };
    for (let i = 0; i < N; i++) if (up ? V[i] > -1e8 : V[i] < 1e8) pushH(V[i], i);
    while (hp.length) { const [v, i] = popH(); if (v !== V[i]) continue; const A = ADJ[i]; for (let k = 0; k < A.length; k += 2) { const o = A[k], c = up ? v - sl * A[k + 1] : v + sl * A[k + 1]; if (up ? c > V[o] + 1e-6 : c < V[o] - 1e-6) { V[o] = c; pushH(c, o); } } }
  };
  // 交叉：國道和國道、平面道路、鐵路、河（不共用節點的真正交叉）
  const XC = 64, xg = new Map(); for (const ri of mw) { const p = R[ri].p; for (let i = 0; i + 3 < p.length; i += 2) { const i0 = Math.floor(Math.min(p[i], p[i + 2]) / XC), i1 = Math.floor(Math.max(p[i], p[i + 2]) / XC), j0 = Math.floor(Math.min(p[i + 1], p[i + 3]) / XC), j1 = Math.floor(Math.max(p[i + 1], p[i + 3]) / XC); for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) push(xg, key(a, b), ri * 4096 + i / 2); } }
  const cross = (q, cb) => { // q 這條線和國道的交叉（大部分的路離國道很遠：先用格子快速跳過）
    for (let k = 0; k + 3 < q.length; k += 2) {
      const a0 = Math.floor(Math.min(q[k], q[k + 2]) / XC), a1 = Math.floor(Math.max(q[k], q[k + 2]) / XC), b0 = Math.floor(Math.min(q[k + 1], q[k + 3]) / XC), b1 = Math.floor(Math.max(q[k + 1], q[k + 3]) / XC);
      let seen = null;
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const L = xg.get(key(a, b)); if (!L) continue; if (a1 > a0 || b1 > b0) seen = seen || new Set();
        for (const v of L) { if (seen) { if (seen.has(v)) continue; seen.add(v); } const r = R[v >> 12], i = v & 4095, p = r.p; const t = G2.segX(p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3], q[k], q[k + 1], q[k + 2], q[k + 3]); if (t < 0) continue;
          const x = p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, z = p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t; let sh = false; for (let m = 0; m < q.length && !sh; m += 2) if (Math.abs(q[m] - x) < 1 && Math.abs(q[m + 1] - z) < 1) sh = true; if (!sh) cb(v >> 12, i, t); } }
    }
  };
  const XS = []; // [上面那條 ri, i, t, 下面那條 ri（-1 是地面）, i, t, 至少高多少]
  const score = r => (r.l || 0) + (r.b ? 0.5 : 0) + (r.k ? 0 : 0.1);
  R.forEach((o, oi) => {
    if (o.c <= 2) { const q = o.p; for (let k = 0; k + 3 < q.length; k += 2) cross([q[k], q[k + 1], q[k + 2], q[k + 3]], (ri, i, t) => { if (ri <= oi) return; const r = R[ri], s = G2.segX(q[k], q[k + 1], q[k + 2], q[k + 3], r.p[2 * i], r.p[2 * i + 1], r.p[2 * i + 2], r.p[2 * i + 3]); if (s < 0) return; if (score(r) > score(o)) XS.push(ri, i, t, oi, k / 2, s, HW.CLR); else XS.push(oi, k / 2, s, ri, i, t, HW.CLR); }); }
    else if (!o.tu || (() => { let L = 0; for (let i = 2; i < o.p.length; i += 2) L += Math.hypot(o.p[i] - o.p[i - 2], o.p[i + 1] - o.p[i - 1]); return L < 400; })()) cross(o.p, (ri, i, t) => XS.push(ri, i, t, -1, 0, 0, o.c <= 9 ? HW.GC : 4));
  });
  for (const rl of M.rails || []) if (!rl.tu) cross(rl.p, (ri, i, t) => XS.push(ri, i, t, -1, 0, 0, HW.GC));
  for (const w of M.waterL || []) cross(w.p, (ri, i, t) => XS.push(ri, i, t, -1, 1, 0, w.w >= 6 ? HW.GC : 4)); /* 第 5 格記 1：底下是水 */
  for (let k = 0; k < XS.length; k += 7) if (XS[k + 3] < 0) { const r = R[XS[k]], i = XS[k + 1]; for (const id of [r.hn[i], r.hn[i + 1]]) LB[id] = Math.max(LB[id], XS[k + 6]); }
  const H = new Float64Array(N), hAt = (ri, i, t) => { const r = R[ri]; return H[r.hn[i]] + (H[r.hn[i + 1]] - H[r.hn[i]]) * t; };
  spread(UB, HW.SU, false);
  for (let it = 0; it < 5; it++) {
    spread(LB, HW.SL, true);
    for (let i = 0; i < N; i++) H[i] = Math.max(0, Math.min(LB[i], UB[i]));
    let more = false;
    for (let k = 0; k < XS.length; k += 7) { if (XS[k + 3] < 0) continue; const need = hAt(XS[k + 3], XS[k + 4], XS[k + 5]) + XS[k + 6], r = R[XS[k]], i = XS[k + 1]; if (hAt(XS[k], i, XS[k + 2]) < need - 0.05) for (const id of [r.hn[i], r.hn[i + 1]]) if (LB[id] < need) { LB[id] = need; more = true; } }
    if (!more) break;
  }
  for (let pass = 0; pass < 4; pass++) { const H2 = Float64Array.from(H); for (let i = 0; i < N; i++) { if (UB[i] === 0) continue; const A = ADJ[i]; if (A.length < 2) continue; let s = 0, c = 0; for (let k = 0; k < A.length; k += 2) { s += H2[A[k]]; c++; } H[i] = Math.max((H2[i] + s / c) / 2, Math.min(LB[i], UB[i])); } } // 坡度轉折的凹處修圓一點（只往上修，跨越處的高度不會變低）
  HW.lowWater = 0; for (let k = 0; k < XS.length; k += 7) { const lo = XS[k + 3] < 0 ? 0 : hAt(XS[k + 3], XS[k + 4], XS[k + 5]); if (hAt(XS[k], XS[k + 1], XS[k + 2]) < lo + XS[k + 6] - 0.6) { if (XS[k + 3] < 0 && XS[k + 4] === 1) HW.lowWater++; else HW.conflicts++; } } /* 匝道太短、爬不到要的高度就跨過溪：只是一座比較低的橋（底下沒有路也沒有鐵軌），不算衝突，另外記在 lowWater（平鎮三交流道 2 段） */ // 坡度不夠爬到要的高度（匝道太短）
  for (const ri of mw) { const r = R[ri]; r.h = new Float32Array(r.hn.length); for (let i = 0; i < r.h.length; i++) r.h[i] = H[r.hn[i]] < 0.12 ? 0 : H[r.hn[i]]; r.hMax = Math.max(...r.h); }
  HW.mw = mw; HW.xs = XS.length / 7;
  // 互相接在一起的國道（同一個路口）：在橋面上可以從一條開到另一條
  const byJ = new Map(); for (const ri of mw) { const r = R[ri]; for (let k = 1; k < r.j.length; k += 2) push(byJ, r.j[k], ri); }
  for (const ri of mw) { const r = R[ri]; r.hwN = new Set(); for (let k = 1; k < r.j.length; k += 2) for (const o of byJ.get(r.j[k])) if (o !== ri) r.hwN.add(o); }
}
R.forEach((r, ri) => {
  // 一般道路的橋（過溪、跨鐵路的陸橋）和短的地下道都當成平面道路，不然整個城市會被河和鐵路切成好幾塊，車子、導航都過不去。
  // 國道網路（r.elev）是上面那一段算好高度的高架層
  if (r.c >= 3 && r.tu) { let L = 0; const p = r.p; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (L < 400) { r.tu = 0; r.under = 1; } }
  r.elev = r.c <= 2 ? 1 : 0;
  r.drive = r.c <= 9 && !r.tu;
  const p = r.p, n = p.length / 2; r.len = new Array(n); r.len[0] = 0;
  for (let i = 1; i < n; i++) r.len[i] = (r.len[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
  for (let i = 0; i < n - 1; i++) {
    const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], m = r.w / 2 + 3;
    const i0 = Math.floor((Math.min(ax, bx) - m) / CELL), i1 = Math.floor((Math.max(ax, bx) + m) / CELL), j0 = Math.floor((Math.min(az, bz) - m) / CELL), j1 = Math.floor((Math.max(az, bz) + m) / CELL);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) segGrid.add(a, b, ri * 4096 + i);
    segTile.add(Math.floor((ax + bx) / 2 / TILE), Math.floor((az + bz) / 2 / TILE), ri * 4096 + i);
  }
  for (let i = 0; i < n; i++) vtxTile.add(Math.floor(p[2 * i] / TILE), Math.floor(p[2 * i + 1] / TILE), ri * 4096 + i);
  const j = r.j;
  for (let k = 0; k < j.length; k += 2) { const vi = j[k], q = J[j[k + 1]]; q.x = p[2 * vi]; q.z = p[2 * vi + 1]; q.ends.push(ri, vi); q.deg += (vi === 0 || vi === n - 1) ? 1 : 2; if (!r.elev && !r.tu) { q.r = Math.max(q.r, r.w / 2); q.maxc = Math.min(q.maxc, r.c); q.gnd = 1; } }
});
segGrid.done(); segTile.done(); vtxTile.done();
for (let i = 0; i < M.signals.length; i += 2) { // 紅綠燈：對到最近的路口
  const x = M.signals[i], z = M.signals[i + 1]; let best = null, bd = 64;
  const a = segGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  for (const v of a) { const r = R[v >> 12]; for (let k = 0; k < r.j.length; k += 2) { const q = J[r.j[k + 1]], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd && q.deg >= 3 && q.gnd) { bd = d; best = q; } } }
  if (best) best.sig = true;
}
// 每個路口都裝紅綠燈：三條以上可以開車的路（巷子以上，不算停車場通道、車道出入口）交會的地方
let sigAll = 0;
for (const q of J) {
  let arms = 0;
  for (let k = 0; k < q.ends.length; k += 2) { const r = R[q.ends[k]], vi = q.ends[k + 1]; if (!r.drive || r.c > 8) continue; arms += (vi === 0 || vi === r.p.length / 2 - 1) ? 1 : 2; }
  q.arms = arms; q.ends = q.ends.slice(); // 陣列收到剛好的大小
  if (arms >= 3 && !q.sig && q.gnd) { q.sig = true; sigAll++; } /* 國道上的分流、匯流點（沒有平面道路）不裝紅綠燈 */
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
    const e = { id: E.length, ri, i0, i1, a, b, len: r.len[i1] - r.len[i0], c: r.c, w: r.w, o: r.o, mw: r.c <= 2 ? (r.k ? 2 : 1) : 0 }; /* mw：1 國道主線、2 交流道匝道 */
    E.push(e); (J[a].e = J[a].e || []).push(e.id); (J[b].e = J[b].e || []).push(e.id);
  }
});
for (const q of J) if (q.e) q.e = q.e.slice();
/* 沿著一段路取點：s 從 a 端算起的距離，side 是往右的偏移 */
W.edgePt = function (e, s, side) {
  const r = R[e.ri], p = r.p, L = r.len, target = L[e.i0] + Math.max(0, Math.min(e.len, s));
  let i = e.i0; if (e.i1 - e.i0 > 12) { let lo = e.i0, hi = e.i1 - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m] < target) lo = m; else hi = m - 1; } i = lo; } else while (i < e.i1 - 1 && L[i + 1] < target) i++; /* 國道的路段很長：用二分搜尋 */
  const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], sl = L[i + 1] - L[i] || 1, t = (target - L[i]) / sl;
  const dx = (bx - ax) / sl, dz = (bz - az) / sl;
  return { x: ax + (bx - ax) * t - dz * (side || 0), z: az + (bz - az) * t + dx * (side || 0), dx, dz };
};
/* 國道路段上某一點的橋面高度（一般道路是 0）：s 從路段 a 端算起 */
W.roadH = function (ri, s) { const r = R[ri], h = r.h; if (!h) return 0; const L = r.len; if (s <= 0) return h[0]; if (s >= L[L.length - 1]) return h[h.length - 1]; let lo = 0, hi = L.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m] <= s) lo = m; else hi = m - 1; } return h[lo] + (h[lo + 1] - h[lo]) * (s - L[lo]) / ((L[lo + 1] - L[lo]) || 1); };
W.edgeY = function (e, s) { return e.mw ? W.roadH(e.ri, R[e.ri].len[e.i0] + Math.max(0, Math.min(e.len, s))) : 0; };
/* 夜市：攤子擺滿整條街，是行人徒步區。路段有三成以上在夜市範圍裡就標 market，一般車流、警車不開進去 */
{
  const NM = M.landB.filter(l => l.t === 2 && /夜市/.test(NAMES[l.n] || '')).map(l => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < l.p.length; i += 2) { x0 = Math.min(x0, l.p[i]); x1 = Math.max(x1, l.p[i]); z0 = Math.min(z0, l.p[i + 1]); z1 = Math.max(z1, l.p[i + 1]); } return { p: l.p, bb: [x0, z0, x1, z1] }; });
  const inM = (x, z) => NM.some(l => x >= l.bb[0] && x <= l.bb[2] && z >= l.bb[1] && z <= l.bb[3] && pip(l.p, x, z)), KP = window.KITP; W.kitAt = KP && KP.list.length ? KP.at : () => false;
  W.inMarket = (x, z) => inM(x, z) || W.kitAt(x, z); // 細緻地標（三坑老街…）裡也不停車、不長東西
  if (KP) for (const e of E) if (R[e.ri].c >= 8) { const a = J[e.a], b = J[e.b]; if (!KP.list.some(k => Math.max(a.x, b.x) >= k.bb[0] - 60 && Math.min(a.x, b.x) <= k.bb[2] + 60 && Math.max(a.z, b.z) >= k.bb[1] - 60 && Math.min(a.z, b.z) <= k.bb[3] + 60)) continue; const k = Math.max(2, Math.ceil(e.len / 3)); let n = 0; for (let s = 0; s < k; s++) { const q = W.edgePt(e, (s + 0.5) / k * e.len, 0); if (W.kitAt(q.x, q.z)) n++; } if (n / k > 0.3) e.market = true; } // 老街是走路的地方，車子不開進去
  if (NM.length) for (const e of E) {
    const a = J[e.a], b = J[e.b]; if (!NM.some(l => Math.max(a.x, b.x) >= l.bb[0] - 50 && Math.min(a.x, b.x) <= l.bb[2] + 50 && Math.max(a.z, b.z) >= l.bb[1] - 50 && Math.min(a.z, b.z) <= l.bb[3] + 50)) continue;
    const k = Math.max(2, Math.ceil(e.len / 3)); let n = 0;
    for (let s = 0; s < k; s++) { const q = W.edgePt(e, (s + 0.5) / k * e.len, 0); if (inM(q.x, q.z)) n++; }
    if (n / k > 0.3) e.market = true;
  }
}
/* 人行道：主要道路兩側，路口附近截斷 */
const swGrid = new RG.CellIndex(); const SW = 2.6;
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
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) swGrid.add(a, b, ri * 4096 + i);
  }
});
swGrid.done();
const inCut = (r, s) => { const c = r.swCut; for (let k = 0; k < c.length; k += 2) if (Math.abs(s - c[k]) < c[k + 1]) return true; return false; };
W.inCut = inCut; W.SW = SW;

/* ---------- 建築 ---------- */
// 分區載入（js/region.js）：W.blds 只有附近拆開的那幾塊；OSM 沒畫到的地方由 tools/fillblocks.js 沿路補房子（b.g）
W.genCount = M.genCount; W.firstMore = M.first.bld; // 編號從這裡開始是後來加的區的房子
/* 離市中心多遠（樓高用）：中壢的建築看中壢車站；後來加的區看各區自己的市中心（M.districts[i].c = [x, z, 密度]，密度小的地方樓比較矮） */
const CEN = M.districts.filter(d => d.c).map(d => d.c), cityDist = b => { if (b.i < M.first.bld || !CEN.length) return Math.hypot(b.cx, b.cz); let m = 1e9; for (const c of CEN) m = Math.min(m, Math.hypot(b.cx - c[0], b.cz - c[1]) / c[2]); return m; };
W.onRegion = []; // 地圖分區拆開之後呼叫 fn(區)：{ k 編號, x0, z0, x1, z1 範圍, blds 建築, land 土地 }，可以查那裡的房子了
RG.attach(W, b => { // 每一棟剛拆開時：算外框、中心、高度、外牆（b.p 已經是逆時針，外法線＝(dz,-dx)；b.i 是固定的編號）
  const p = b.p, bi = b.i; if (!b.bb) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { const x = p[i], z = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } b.bb = [x0, z0, x1, z1]; }
  const c = G2.centroid(p); b.cx = c[0]; b.cz = c[1];
  const h0 = hash(bi), d = cityDist(b), urb = d < 700 ? 1.45 : d < 1500 ? 1.2 : d < 3000 ? 1 : 0.85, a = b.a;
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
      case 10: b.h = b.n >= 0 && /(火車站|臨時站)$/.test(NAMES[b.n] || '') ? 8 : 14; break;
      case 11: b.h = fl(3 + h0 * 3); break;
      case 13: b.h = 3.5; break;
      case 14: b.h = fl(2 + h0 * 4); break;
      default: b.h = a < 60 ? fl(1 + h0 * 2) : a < 220 ? fl((3 + h0 * 2.4) * Math.min(urb, 1.25)) : a < 900 ? fl((4 + h0 * 4) * urb) : a < 3500 ? fl((5 + h0 * 8) * urb) : fl(2 + h0 * 4);
    }
  }
  b.fac = b.t === 5 ? 7 : b.f !== undefined ? b.f : Math.floor(hash(bi, 3) * 7);
  b.cp = p;                                                                                 // 碰撞用的輪廓（騎樓、店面會在產生區塊時改掉）
});
const bGrid = RG.bGrid;
/* (x,z) 附近 r 公尺的建築（外框碰到就算），照編號排：遠的地方會先把那一區拆開 */
W.nearBld = function (x, z, r) { // 這一點離最近的房子不到 r 公尺（只看建築，不看路燈、圍牆這些後來蓋的東西）
  RG.need(x - r, z - r, x + r, z + r); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const b of bGrid.get(key(i, j)) || []) { if (b.bb[2] < x - r || b.bb[0] > x + r || b.bb[3] < z - r || b.bb[1] > z + r) continue; const p = b.p; if (pip(p, x, z)) return true; for (let k = 0, n = p.length; k < n; k += 2) { const c = (k + 2) % n; if (near(x, z, p[k], p[k + 1], p[c], p[c + 1])[3] < r * r) return true; } }
  return false;
};
W.bldsNear = function (x, z, r) { RG.need(x - r, z - r, x + r, z + r); return W.blds.filter(b => b.bb[2] > x - r && b.bb[0] < x + r && b.bb[3] > z - r && b.bb[1] < z + r).sort((a, b) => a.i - b.i); };
/* 房子的固定編號：用位置算，不用陣列順序（b.i 會隨地圖資料變動），存檔、室內的亂數種子都用這個 */
W.bldKey = b => b.key || (b.key = Math.round(b.cx * 2) + '_' + Math.round(b.cz * 2) + '_' + Math.round(b.a || 0));
/* 每 32 公尺格子的建築密度 W.density(i, j)（決定地面是水泥還是草地）、W.bTile、W.landTile 都在 js/region.js */

/* ---------- 土地使用、水、鐵路、店家 ---------- */
const landTile = W.landTile, waterTile = new Map(), railTile = new Map(), poiGrid = new Map(), poiTile = new Map();
const bboxTiles = (p, pad, fn) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } for (let a = Math.floor((x0 - pad) / TILE); a <= Math.floor((x1 + pad) / TILE); a++) for (let b = Math.floor((z0 - pad) / TILE); b <= Math.floor((z1 + pad) / TILE); b++) fn(key(a, b)); return [x0, z0, x1, z1]; };
M.waterP.forEach(w => { w.poly = true; w.bb = bboxTiles(w.p, 0, k => push(waterTile, k, w)); });
M.waterL.forEach(w => { w.bb = bboxTiles(w.p, w.w, k => push(waterTile, k, w)); });
M.rails.forEach(r => { r.bb = bboxTiles(r.p, 4, k => push(railTile, k, r)); });
/* 後來加的幾區：真實連鎖品牌換成原創店名（brands.js；打包地圖時沒有載入，用原名）。中壢原本的店照舊 */
const BR = window.BRANDS, B0 = M.first || { pois: 1e9, buses: 1e9, bld: 1e9 }; if (BR) BR.count(M.pois.slice(B0.pois).map(q => [NAMES[q.n] || '', q.c]));
W.bname = b => b.n < 0 ? '' : BR && W.newArea(b) ? BR.sub(NAMES[b.n]) : NAMES[b.n]; // 大樓的名字
W.newArea = b => b.i >= B0.bld || (W.placeAt(b.cx, b.cz) || {}).id === 'neili'; // 這一棟在新加的幾區裡（內壢的舊資料也算）
M.pois.forEach((q, i) => { q.name = NAMES[q.n] || ''; if (BR && i >= B0.pois) { q.more = true; const n0 = q.name; q.name = BR.shop(n0, q.c); q.br = q.name !== n0; } push(poiGrid, key(Math.floor(q.x / CELL), Math.floor(q.z / CELL)), q); push(poiTile, key(Math.floor(q.x / TILE), Math.floor(q.z / TILE)), q); });
W.waterTile = waterTile; W.railTile = railTile; W.poiTile = poiTile; W.poiGrid = poiGrid; W.pois = M.pois;
W.busStops = M.buses.map((b, i) => ({ x: b.x, z: b.z, name: (BR && i >= B0.buses ? BR.sub(NAMES[b.n]) : NAMES[b.n]) || '公車站' }));
W.bounds = M.bounds; W.boundary = M.boundary; W.credit = M.credit;
/* 這一點在哪一區（行政區邊界）；都不在就回傳 null */
const DIST = W.districts = M.districts; DIST.forEach(d => { d.bb = d.rings.map(p => bboxTiles(p, 0, () => {})); });
const DE = new Set(), DC = new Map(), DZ = 128; // 區界經過的格子（128 公尺）要仔細算；其他格子整格都在同一區，算一次記起來
for (const d of DIST) for (const p of d.rings) for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, n = Math.ceil(Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) / 20) || 1; for (let s = 0; s <= n; s++) { const a = Math.floor((p[i] + (p[j] - p[i]) * s / n) / DZ), b = Math.floor((p[i + 1] + (p[j + 1] - p[i + 1]) * s / n) / DZ); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) DE.add(key(a + u, b + v)); } }
W.districtAt = function (x, z) { const k = key(Math.floor(x / DZ), Math.floor(z / DZ)); if (DE.has(k)) return distAt(x, z); let d = DC.get(k); if (d === undefined) DC.set(k, d = distAt(x, z)); return d; };
const distAt = function (x, z) { for (const d of DIST) for (let k = 0; k < d.rings.length; k++) { const bb = d.bb[k]; if (x >= bb[0] && x <= bb[2] && z >= bb[1] && z <= bb[3] && pip(d.rings[k], x, z)) return d; } return null; };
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
  stamp++; RG.need(x0, z0, x1, z1);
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
      if (c.h < 0.05) continue; // 橋下的橋墩：只擋游泳的人（swim.js 自己查），橋面上的人車不受影響
      const nx = p.x < c.x0 ? c.x0 : p.x > c.x1 ? c.x1 : p.x, nz = p.z < c.z0 ? c.z0 : p.z > c.z1 ? c.z1 : p.z, dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; hit = { x: dx / d, z: dz / d }; }
      else { const l = p.x - c.x0, rt = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rt, t, b); if (m === l) { p.x = c.x0 - r; hit = { x: -1, z: 0 }; } else if (m === rt) { p.x = c.x1 + r; hit = { x: 1, z: 0 }; } else if (m === t) { p.z = c.z0 - r; hit = { x: 0, z: -1 }; } else { p.z = c.z1 + r; hit = { x: 0, z: 1 }; } }
    }
  }
  eachPoly(p.x - r, p.z - r, p.x + r, p.z + r, (poly) => { const h = pushOut(p, r, poly); if (h) hit = h; });
  { const wh = waterPush(p, r); if (wh) hit = wh; } // 河、圳、埤塘：擋在岸邊（橋上可以過）
  const bb = M.bounds, m = 40;
  if (p.x < bb[0] - m) { p.x = bb[0] - m; hit = { x: 1, z: 0 }; } else if (p.x > bb[2] + m) { p.x = bb[2] + m; hit = { x: -1, z: 0 }; }
  if (p.z < bb[1] - m) { p.z = bb[1] - m; hit = { x: 0, z: 1 }; } else if (p.z > bb[3] + m) { p.z = bb[3] + m; hit = { x: 0, z: -1 }; }
  return hit;
};
W.blocked = function (x, z, r) { const q = { x, z }; W.collide(q, r); return Math.abs(q.x - x) > 1e-4 || Math.abs(q.z - z) > 1e-4; };
/* 半徑 r 的圓碰到的障礙物最高多高（圍牆、欄杆、攤子、花台…；建築、水回傳很高）：翻牆用 */
W.obstacleH = function (x, z, r, noThin) { // noThin：不算細的（路燈、電線桿、樹、站牌）——爬高牆時只算實心的牆
  let top = 0;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) { if (noThin && c.thin) continue; const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) ** 2 + (z - nz) ** 2 < r * r && c.h > top) top = c.h; }
  }
  eachPoly(x - r, z - r, x + r, z + r, (poly, h) => { let hit = pip(poly, x, z); if (!hit) for (let i = 0, n = poly.length, j = n - 2; i < n && !hit; j = i, i += 2) if (near(x, z, poly[j], poly[j + 1], poly[i], poly[i + 1])[3] < r * r) hit = true; if (hit) top = Math.max(top, h || 10); });
  if (W.waterBlock(x, z, r)) top = Math.max(top, 99);
  return top;
};
W.hitsSolid = function (x, z, r) {
  if (W.waterBlock(x, z, r)) return true; // 水裡（橋上不算）
  let hit = false;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
    const a = W.grid.get(key(i, j)); if (!a) continue;
    for (const c of a) { if (c.thin || c.h < 0.05) continue; const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) ** 2 + (z - nz) ** 2 < r * r) return true; }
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
/* ---------- 國道橋面（分層）：站在哪一層、護欄、引道側邊 ----------
   橋面不放進一般的碰撞格子：橋下的路、建築、行人照常；在橋面上的人和車只跟護欄碰撞（W.hwMove），高度用 W.groundY(x, z, y)。 */
const hwCell = new Set(); segGrid.each((k, v) => { if (R[v >> 12].h) hwCell.add(k); });
W.hwCell = hwCell;
/* (x,z) 腳下的國道橋面：腳的高度 y 往上 0.75 m 以內最高的那一層（y 沒給就是任何一層）；pad：比路寬多算的邊 */
W.hwAt = function (x, z, y, pad) {
  const k = key(Math.floor(x / CELL), Math.floor(z / CELL)); if (!hwCell.has(k)) return null;
  let best = null;
  for (const v of segGrid.get(k)) {
    const ri = v >> 12, r = R[ri]; if (!r.h) continue; const i = v & 4095, p = r.p;
    const q = near(x, z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), hw = r.w / 2 + (pad || 0); if (q[3] > hw * hw) continue;
    const h = r.h[i] + (r.h[i + 1] - r.h[i]) * q[2]; if (y !== undefined && h > y + 0.75) continue;
    if (!best || h > best.h + 0.05 || (h > best.h - 0.05 && q[3] < best.d * best.d)) best = { h, ri, i, t: q[2], d: Math.sqrt(q[3]), cx: q[0], cz: q[1] }; /* 同一層取最近的那段 */
  }
  return best;
};
/* 人、車移動之後：o 有 y（腳的高度）和 hwRi（站在哪一條國道上，-1 是地面）；q 是要推的圓心（車子前後兩個圓），rad 半徑。
   在橋面上：只能留在這條和接在一起的國道上，走到邊邊被護欄擋回來（引道快到地面的地方沒有護欄）。
   在地面：撞到還不夠高、底下鑽不過去的引道側邊（實心的擋土牆）會被推開；從引道口走上去就算到了橋面上。回傳碰撞的法線 */
W.hwMove = function (q, rad, o) {
  const k = key(Math.floor(q.x / CELL), Math.floor(q.z / CELL)), y = o.y || 0, a = hwCell.has(k) ? segGrid.get(k) : null;
  if (o.hwRi >= 0 && y > 0.6) {
    if (!a) { o.hwRi = -1; return null; }
    const r0 = R[o.hwRi]; let inR = -1, inRat = 9, nb = null, nbEx = 1e9;
    for (const v of a) {
      const ri = v >> 12, r = R[ri]; if (!r.h || (ri !== o.hwRi && !r0.hwN.has(ri))) continue;
      const i = v & 4095, p = r.p, qq = near(q.x, q.z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), h = r.h[i] + (r.h[i + 1] - r.h[i]) * qq[2]; if (Math.abs(h - y) > 1.5) continue;
      const d = Math.sqrt(qq[3]), lim = Math.max(0.2, r.w / 2 - 0.32 - rad);
      if (d <= lim) { if (d / lim < inRat) { inRat = d / lim; inR = ri; } } else if (d - lim < nbEx) { nbEx = d - lim; nb = { d, lim, cx: qq[0], cz: qq[1], h, sx: p[2 * i + 2] - p[2 * i], sz: p[2 * i + 3] - p[2 * i + 1] }; }
    }
    if (inR >= 0) { o.hwRi = inR; return null; }
    if (!nb) { o.hwRi = -1; return null; }
    if (nb.h < 0.6) { if (nb.d > nb.lim + rad + 0.4) o.hwRi = -1; return null; }
    let dx = q.x - nb.cx, dz = q.z - nb.cz, d = nb.d; if (d < 1e-6) { const l = Math.hypot(nb.sx, nb.sz) || 1; dx = -nb.sz / l; dz = nb.sx / l; d = 1; }
    q.x = nb.cx + dx / d * nb.lim; q.z = nb.cz + dz / d * nb.lim; return { x: -dx / d, z: -dz / d };
  }
  o.hwRi = -1; if (!a) return null;
  let hit = null, own = 1e9; // own：車子腳下那條匝道的中線多遠（兩條匝道並排、路面重疊時，不要被比較高的那條推開）
  for (const v of a) { const r = R[v >> 12]; if (!r.h || !r.k || r.c > 2) continue; const i = v & 4095, p = r.p, qq = near(q.x, q.z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), h = r.h[i] + (r.h[i + 1] - r.h[i]) * qq[2]; if (Math.abs(h - y) <= 0.75 && qq[3] < r.w * r.w / 4) own = Math.min(own, Math.sqrt(qq[3])); }
  for (const v of a) {
    const ri = v >> 12, r = R[ri]; if (!r.h) continue;
    const i = v & 4095, p = r.p, qq = near(q.x, q.z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), h = r.h[i] + (r.h[i + 1] - r.h[i]) * qq[2], dh = h - y, hw = r.w / 2, d = Math.sqrt(qq[3]);
    if (dh > 0.7 && dh < 4.6 && d < hw + rad && !(r.k && r.c <= 2 && d > own)) {
      let nx = q.x - qq[0], nz = q.z - qq[1]; if (d < 1e-6) { const l = Math.hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]) || 1; nx = -(p[2 * i + 3] - p[2 * i + 1]) / l; nz = (p[2 * i + 2] - p[2 * i]) / l; } else { nx /= d; nz /= d; }
      q.x = qq[0] + nx * (hw + rad + 0.02); q.z = qq[1] + nz * (hw + rad + 0.02); hit = { x: nx, z: nz };
    } else if (Math.abs(dh) <= 0.75 && d < hw - 0.3 && h > 0.05) o.hwRi = ri;
  }
  return hit;
};
/* 走路的玩家：在橋面上就不跟地面的東西碰撞（回傳 true）。從國道橋面掉下去（翻過護欄）落地會受傷：高 4 m 以上才算；別的地方往下跳（跳河、跳下屋頂）不算在這裡 */
W.hwFoot = function (p, rad) {
  const on = p.hwRi >= 0 && p.y > 0.6; W.hwMove(p, rad, p);
  const t = G.t || 0, fresh = p.hwT === undefined || t - p.hwT > 3 || Math.hypot(p.x - p.hwX, p.z - p.hwZ) > 4; // 傳送、上下車：重新算
  if (fresh || p.swim) p.hwTop = undefined;
  else if (p.hwRi >= 0 && p.y > 0.6) p.hwTop = p.y; /* 站在橋面上：記下從多高開始掉 */
  else if (p.hwTop !== undefined && p.vy > -0.5 && p.jumpT === undefined && !p.vault && (p.onVeh || p.roof || p.y - W.groundY(p.x, p.z, p.y) < 0.3)) { const fall = p.hwTop - p.y; if (fall > 4 && G.hurtPlayer) { G.hurtPlayer((fall - 3) * 9, null); G.shake = Math.max(G.shake || 0, 0.7); } p.hwTop = undefined; } /* 從橋面掉下來落地 */
  p.hwT = t; p.hwX = p.x; p.hwZ = p.z;
  return on && p.hwRi >= 0;
};
/* 站在橋面上面向護欄按跳：翻過去。外面是另一條同高的國道就落在那裡，不然就掉下去 */
W.hwVault = function (p, gy) {
  if (!(p.hwRi >= 0 && p.y > 0.6)) return null;
  const here = W.hwAt(p.x, p.z, p.y); if (!here || here.h < 0.6) return null;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let dE = -1;
  for (let d = 0.3; d <= 1.15; d += 0.1) { const a = W.hwAt(p.x + fx * d, p.z + fz * d, p.y, -0.35); if (!a || Math.abs(a.h - gy) > 1.2) { dE = d; break; } }
  if (dE < 0) return null;
  const ex = p.x + fx * (dE + 1.0), ez = p.z + fz * (dE + 1.0), land = W.hwAt(ex, ez, p.y + 0.3, -0.4), on = !!land && Math.abs(land.h - gy) < 1.2;
  p.hwRi = on ? land.ri : -1;
  return { sx: p.x, sz: p.z, ex, ez, wx: p.x + fx * dE, wz: p.z + fz * dE, y0: p.y, top: gy + 1.05, y1: on ? land.h : gy, t: 0, dur: 0.6, h: 1.05, kind: 1, hw: true };
};
W.groundY = function (x, z, y) {
  const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
  if (y !== undefined && hwCell.has(k)) { const d = W.hwAt(x, z, y, 0.2); if (d && d.h > 0.05) return d.h; } // 國道橋面（給了腳的高度才查）
  if (sGrid.has(k)) { const sa = W.stairAt(x, z); if (sa) return sa.y; } // 親水階梯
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
  for (const v of a) { const r = R[v >> 12]; if (!r.drive) continue; const i = v & 4095, p = r.p, q = near(x, z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]); if (q[3] < (r.w / 2) ** 2 && !(r.h && r.h[i] + (r.h[i + 1] - r.h[i]) * q[2] > 1)) return true; } // 高架的國道底下不算車道
  return false;
};
/* 半徑 r 的東西碰到車道：往最近的路邊推出去（回傳新位置）；沒碰到車道回傳 null。路燈、電線桿、號誌桿、樹不能立在馬路中間 */
W.roadPush = function (x, z, r) {
  const a = segGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return null;
  let best = null, bd = 0;
  for (const v of a) {
    const rd = R[v >> 12]; if (!rd.drive) continue;
    const i = v & 4095, p = rd.p, q = near(x, z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), lim = rd.w / 2 + r;
    if (q[3] >= lim * lim || (rd.h && rd.h[i] + (rd.h[i + 1] - rd.h[i]) * q[2] > 1)) continue; // 高架國道底下可以立東西
    const d = Math.sqrt(q[3]), deficit = lim - d; if (deficit <= bd) continue; bd = deficit;
    let nx, nz; if (d > 1e-4) { nx = (x - q[0]) / d; nz = (z - q[1]) / d; } else { const sx = p[2 * i + 2] - p[2 * i], sz = p[2 * i + 3] - p[2 * i + 1], L = Math.hypot(sx, sz) || 1; nx = -sz / L; nz = sx / L; }
    best = [q[0] + nx * (lim + 0.05), q[1] + nz * (lim + 0.05)];
  }
  return best;
};
/* 推到路邊、不能進建築：推不出去（例如路口正中間）就回傳 null，那根桿子就不立 */
W.offRoad = function (x, z, r) {
  const x0 = x, z0 = z;
  for (let k = 0; k < 6; k++) { const q = W.roadPush(x, z, r); if (!q) return (x === x0 && z === z0) || !W.hitsSolid(x, z, r) ? [x, z] : null; x = q[0]; z = q[1]; } // 原本就不在車道上：照舊；推過的不能推進建築
  return null;
};
/* 最近的一段車道（給車流、行人用） */
W.nearestEdge = function (x, z, maxD, filter, lv) { // lv：沒給＝地面的路（離地 1 m 以上的國道不算）、數字＝那個高度的路、'any'＝全部
  let best = null, bd = (maxD || 60) ** 2;
  const rr = Math.ceil((maxD || 60) / CELL);
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  for (let i = ci - rr; i <= ci + rr; i++) for (let j = cj - rr; j <= cj + rr; j++) {
    const a = segGrid.get(key(i, j)); if (!a) continue;
    for (const v of a) { const ri = v >> 12, r = R[ri]; if (!r.drive) continue; const si = v & 4095, p = r.p; const q = near(x, z, p[2 * si], p[2 * si + 1], p[2 * si + 2], p[2 * si + 3]); if (q[3] >= bd) continue;
      if (!r.h && typeof lv === 'number' && lv > 1.5) continue; /* 站在高架上：底下的平面道路不算 */
      if (r.h && lv !== 'any') { const h = r.h[si] + (r.h[si + 1] - r.h[si]) * q[2]; if (lv === undefined ? h > 1 : Math.abs(h - lv) > 2.5) continue; }
      const s = r.len[si] + q[2] * (r.len[si + 1] - r.len[si]); const e = W.edgeAt(ri, s); if (!e || (filter && !filter(e))) continue; bd = q[3]; best = { e, s: s - r.len[e.i0], x: q[0], z: q[1], d: Math.sqrt(q[3]) }; }
  }
  return best;
};
for (const e of E) { const r = R[e.ri]; if (r.e0 === undefined) r.e0 = e.id; r.e1 = e.id; } // 同一條路的路段編號是連續的
W.edgeAt = function (ri, s) { const r = R[ri]; if (r.e0 === undefined) return null; for (let k = r.e0; k <= r.e1; k++) { const e = E[k]; if (s >= r.len[e.i0] - 1e-6 && s <= r.len[e.i1] + 1e-6) return e; } return null; };
/* 國道的綠色指示牌：出口預告（門架）、出口（分流的地方）、匝道口的方向牌、主線的路線確認牌。{ ri, s 沿路距離, kind, t1, t2 } */
{
  const DEST = { '中壢交流道': ['中壢　Zhongli', '中壢'], '中豐交流道': ['中壢　平鎮', '平鎮'], '內壢交流道': ['內壢　Neili', '內壢'] };
  const north = (ri, i) => { const p = R[ri].p, k = Math.min(i, p.length / 2 - 2); return (p[2 * k + 2] - p[2 * k]) - (p[2 * k + 3] - p[2 * k + 1]) > 0; }; // 往東北（台北）是北上
  const route = r => /五股楊梅/.test(NAMES[r.n] || '') ? '國道1號　五楊高架' : '國道1號　中山高';
  const SG = HW.signs = [];
  const byJ = new Map(); for (const ri of HW.mw) { const r = R[ri]; for (let k = 0; k < r.j.length; k += 2) push(byJ, r.j[k + 1], [ri, r.j[k]]); }
  for (const ri of HW.mw) {
    const L = R[ri]; if (!L.k) continue; const nm = NAMES[L.n] || '', d = DEST[nm];
    const j0 = L.j[0] === 0 ? L.j[1] : -1, j1 = L.j[L.j.length - 2] === L.p.length / 2 - 1 ? L.j[L.j.length - 1] : -1;
    // 出口：匝道從主線分出去（主線從這個路口經過或在這裡接下一段）
    if (d && j0 >= 0) for (const [mi, vi] of byJ.get(j0) || []) {
      const M = R[mi]; if (M.k || vi === 0) continue; const sAt = M.len[vi];
      SG.push({ ri: mi, s: Math.max(20, sAt - 6), kind: 'gore', t1: '出口　EXIT', t2: d[1] });
      for (const back of [1000, 400]) { let ci = mi, cs = sAt - back; for (let hop = 0; hop < 6 && cs < 0; hop++) { const C = R[ci], js = C.j[0] === 0 ? C.j[1] : -1; let pv = null; for (const [o, ov] of byJ.get(js) || []) if (o !== ci && !R[o].k && ov === R[o].p.length / 2 - 1) pv = o; if (pv === null) break; ci = pv; cs += R[pv].len[R[pv].len.length - 1]; } /* 往上游找前一段主線 */
        if (cs >= 0) SG.push({ ri: ci, s: Math.max(8, Math.min(cs, R[ci].len[R[ci].len.length - 1] - 8)), kind: 'gantry', t1: d[0], t2: '出口　' + (back >= 1000 ? '1 公里' : back + ' 公尺') }); }
    }
    // 入口：匝道從平面道路開上去
    if (j0 >= 0 && J[j0].gnd) { let n2 = ri, up = null; for (let hop = 0; hop < 4 && !up; hop++) { const R2 = R[n2], je = R2.j[R2.j.length - 1]; let nx = -1; for (const [mi, vi] of byJ.get(je) || []) { if (mi === n2) continue; if (!R[mi].k) { up = [mi, vi]; break; } if (vi === 0) nx = mi; } if (nx < 0) break; n2 = nx; }
      if (up) { const nb = north(up[0], up[1]); SG.push({ ri, s: Math.min(10, L.len[L.len.length - 1] * 0.3), kind: 'post', t1: '國道1號　' + (nb ? '北上' : '南下'), t2: nb ? '桃園　台北' : '楊梅　新竹' }); } }
  }
  for (const ri of HW.mw) { const M = R[ri]; if (M.k) continue; const Lt = M.len[M.len.length - 1]; for (let s = 700; s < Lt - 100; s += 1500) { const i = M.len.findIndex(v => v > s) - 1; SG.push({ ri, s, kind: 'post', t1: route(M), t2: north(ri, Math.max(0, i)) ? '北上　台北' : '南下　新竹' }); } }
}

/* ---------- 河川、圳溝、埤塘（水面在地面以下）與橋 ---------- */
// 線狀水道（河、溪、圳、排水溝）每一段是一個四邊形，兩岸用斜接接起來；埤塘和 OSM 畫成面的河道是多邊形。
// cityb.js 會把水上的地面挖掉（模板緩衝），畫河岸牆、河床、水面、護欄；道路、鐵路和水重疊的地方是「橋」（可以走、可以開車）。
// 其他地方的水會把人和車擋在岸邊（岸邊有護欄、矮牆或圍籬），不會走進河裡。
const WLV = { river: [-2.3, -4.1], canal: [-1.45, -3.0], drain: [-0.8, -1.0], pond: [-0.6, -2.5] }; // 水面、河床的高度（河、圳、埤塘深到要游泳；排水溝淺，走在溝底）
const WRANK = { river: 3, canal: 2, drain: 1, pond: 0 };
const lineKind = w => w >= 15 ? 'river' : w >= 5 ? 'canal' : 'drain';
let wGrid = new Map(), weGrid = new Map(), clGrid = new Map(), cGrid = new Map(); // 建的時候是 Map，建完換成省記憶體的 CellIndex
const wU = W.wUnits = [], wCor = W.wCorr = [];
const wTileL = W.wTileL = new Map(), wTileP = W.wTileP = new Map(), wTileC = W.wTileC = new Map();
const sGrid = new Map(), wTileS = W.wTileS = new Map(); // 親水階梯的格子索引、各區塊的階梯
const lGrid = new Map(), wTileD = W.wTileD = new Map(); // 鋼筋爬梯
const bbOf = p => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return [x0, z0, x1, z1]; };
const cellsOf = (x0, z0, x1, z1, fn) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) fn(key(i, j)); };
const revP = p => { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
const nd2 = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 1e-12 ? ((px - ax) * dx + (pz - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const x = ax + dx * t - px, z = az + dz * t - pz; return x * x + z * z; }; // 點到線段距離平方（不產生陣列）
const segDist2 = (ax, az, bx, bz, cx, cz, dx, dz) => G2.segX(ax, az, bx, bz, cx, cz, dx, dz) >= 0 ? 0 : Math.min(nd2(cx, cz, ax, az, bx, bz), nd2(dx, dz, ax, az, bx, bz), nd2(ax, az, cx, cz, dx, dz), nd2(bx, bz, cx, cz, dx, dz));
const polyLen = p => { let L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return L; };
M.rails.forEach(rl => { rl.L = polyLen(rl.p); });
{
  const t0 = performance.now();
  /* 1. 面狀水域：去掉重複（OSM 的同一個埤塘在兩次下載裡各出現一次），統一成逆時針（外法線＝(dz,-dx)） */
  const polys = [], seen = new Set();
  const addP = (src, n) => {
    let p = src.slice(); if (p.length >= 8 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p.length -= 2;
    if (p.length < 6) return; const k = p.slice(0, 4).join(',') + ':' + p.length; if (seen.has(k)) return; seen.add(k);
    const a = G2.area(p); if (Math.abs(a) < 12) return; if (a < 0) p = revP(p);
    polys.push({ p, n, bb: bbOf(p), area: Math.abs(a) });
  };
  M.waterP.forEach(w => addP(w.p, w.n)); M.landB.forEach(l => { if (l.t === 15) addP(l.p, l.n); });
  /* 2. 線狀水道：同寬、首尾相接的接成一條（OSM 常把一條圳切成好幾段） */
  const lines = [], ek = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);
  for (const w of M.waterL) { const p = []; for (let i = 0; i < w.p.length; i += 2) if (!p.length || Math.hypot(w.p[i] - p[p.length - 2], w.p[i + 1] - p[p.length - 1]) > 0.05) p.push(w.p[i], w.p[i + 1]); if (p.length >= 4 && polyLen(p) > 2) lines.push({ p, w: w.w, n: w.n }); }
  {
    const ends = new Map(), addE = (k, i) => { let a = ends.get(k); if (!a) ends.set(k, a = []); a.push(i); }, dead = new Set();
    lines.forEach((l, i) => { addE(ek(l.p[0], l.p[1]), i); addE(ek(l.p[l.p.length - 2], l.p[l.p.length - 1]), i); });
    const grow = (i) => {
      const l = lines[i];
      for (let g = 0; g < 80; g++) {
        const k = ek(l.p[l.p.length - 2], l.p[l.p.length - 1]), at = (ends.get(k) || []).filter(j => !dead.has(j));
        if (at.length !== 2) return; // 三條以上在同一點是匯流處，不接
        const j = at[0] === i ? at[1] : at[0]; if (j === i || lines[j].w !== l.w) return;
        let q = lines[j].p; if (ek(q[0], q[1]) !== k) q = revP(q); if (ek(q[0], q[1]) !== k) return;
        l.p = l.p.concat(q.slice(2)); if (l.n < 0) l.n = lines[j].n; dead.add(j);
        const fa = ends.get(ek(q[q.length - 2], q[q.length - 1])); if (fa) { const x = fa.indexOf(j); if (x >= 0) fa[x] = i; }
        const ka = ends.get(k); if (ka) ends.set(k, ka.filter(x => x !== i && x !== j));
      }
    };
    for (let i = 0; i < lines.length; i++) { if (dead.has(i)) continue; grow(i); const l = lines[i]; l.p = revP(l.p); grow(i); }
    for (let i = lines.length - 1; i >= 0; i--) if (dead.has(i)) lines.splice(i, 1);
  }
  const F = W.wLines = lines; F.forEach((f, i) => { f.id = i; f.hw = f.w / 2; f.kind = lineKind(f.w); f.bb = bbOf(f.p); f.len = polyLen(f.p); });
  // 水道中心線的格子索引（找支流匯入、找「步道有沒有跨過水」用）
  for (const f of F) for (let i = 0; i + 3 < f.p.length; i += 2) { const p = f.p, m = f.hw; cellsOf(Math.min(p[i], p[i + 2]) - m, Math.min(p[i + 1], p[i + 3]) - m, Math.max(p[i], p[i + 2]) + m, Math.max(p[i + 1], p[i + 3]) + m, k => push(clGrid, k, f.id * 65536 + i / 2)); }
  /* 3. 面狀水域是埤塘還是河道：裡面有一段水道流過就算那條水道的一部分，名字有「埤、陂、池」的是埤塘 */
  for (const P of polys) {
    const nm = W.name(P.n); let best = null; P.lines = [];
    if (!/埤|陂|池|潭|湖/.test(nm)) for (const f of F) {
      const bb = f.bb; if (bb[2] < P.bb[0] || bb[0] > P.bb[2] || bb[3] < P.bb[1] || bb[1] > P.bb[3]) continue;
      let L = 0; for (let i = 0; i + 3 < f.p.length; i += 2) { const mx = (f.p[i] + f.p[i + 2]) / 2, mz = (f.p[i + 1] + f.p[i + 3]) / 2; if (mx > P.bb[0] && mx < P.bb[2] && mz > P.bb[1] && mz < P.bb[3] && pip(P.p, mx, mz)) L += Math.hypot(f.p[i + 2] - f.p[i], f.p[i + 3] - f.p[i + 1]); }
      if (L >= 25) { P.lines.push(f); if (!best || WRANK[f.kind] > WRANK[best]) best = f.kind; } // 流過這片水面的水道（水面沿著它流）
    }
    P.kind = best || (/埤|陂|池|潭|湖/.test(nm) ? 'pond' : /溪|川|河/.test(nm) ? 'river' : /圳|渠/.test(nm) ? 'canal' : 'pond');
  }
  const pGrid = new Map(); for (const P of polys) for (let i = Math.floor(P.bb[0] / TILE); i <= Math.floor(P.bb[2] / TILE); i++) for (let j = Math.floor(P.bb[1] / TILE); j <= Math.floor(P.bb[3] / TILE); j++) push(pGrid, key(i, j), P);
  const polyAt = (x, z, test) => { for (const P of pGrid.get(key(Math.floor(x / TILE), Math.floor(z / TILE))) || []) { const bb = P.bb; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue; if ((!test || test(P)) && pip(P.p, x, z)) return P; } return null; };
  /* 4. 水道的頭尾：接到別的水道（不同寬）→ 直接相通；流進不同深度的河、埤塘 → 在岸邊截斷、做出水口；什麼都沒接 → 涵洞口的擋土牆 */
  const endKey = new Map(); for (const f of F) { for (const k of [ek(f.p[0], f.p[1]), ek(f.p[f.p.length - 2], f.p[f.p.length - 1])]) endKey.set(k, (endKey.get(k) || 0) + 1); }
  const otherAt = (f, x, z, pad) => { // 這一點在別的水體裡：回傳那個水體的種類
    const P = polyAt(x, z); if (P) return P.kind;
    const a = clGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []; let k = null;
    for (const v of a) { const g = F[v >>> 16]; if (g === f) continue; const i = (v & 65535) * 2; if (nd2(x, z, g.p[i], g.p[i + 1], g.p[i + 2], g.p[i + 3]) < (g.hw + pad) ** 2) { if (!k || WRANK[g.kind] > WRANK[k]) k = g.kind; } }
    return k;
  };
  for (const f of F) {
    f.endT = ['w', 'w']; f.outlet = [null, null];
    for (const e of [0, 1]) {
      let p = f.p; if (e === 1) p = revP(p);
      if (endKey.get(ek(p[0], p[1])) > 1) { f.endT[e] = 'o'; continue; }
      const k = otherAt(f, p[0], p[1], 0);
      if (!k) continue;
      if (k === f.kind) { f.endT[e] = 'o'; continue; }
      // 往回走到離開那個水體的地方（多留 0.4 公尺），從那裡截斷
      let cut = -1; const L = polyLen(p);
      for (let s = 0.5, i = 0, acc = 0; s < L - 1; s += 0.5) {
        while (i + 3 < p.length && acc + Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) < s) { acc += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); i += 2; }
        if (i + 3 >= p.length) break; const sl = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1, t = (s - acc) / sl, x = p[i] + (p[i + 2] - p[i]) * t, z = p[i + 1] + (p[i + 3] - p[i + 1]) * t;
        if (!otherAt(f, x, z, 0.4)) { cut = s; break; }
      }
      if (cut < 0) { f.drop = true; break; }
      // 從起點截掉 cut 公尺
      const q = []; let acc = 0, done = false;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const sl = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
        if (!done && acc + sl > cut) { const t = (cut - acc) / sl; q.push(p[i] + (p[i + 2] - p[i]) * t, p[i + 1] + (p[i + 3] - p[i + 1]) * t); done = true; }
        if (done) q.push(p[i + 2], p[i + 3]); acc += sl;
      }
      if (q.length < 4) { f.drop = true; break; }
      f.outlet[e] = { x: p[0], z: p[1], kind: k }; f.p = e === 1 ? revP(q) : q;
    }
    f.lv = WLV[f.kind];
  }
  /* 5. 兩岸的斜接點，切成四邊形 */
  const addU = u => { u.id = wU.length; wU.push(u); if (u.t === 1) cellsOf(u.bb[0], u.bb[1], u.bb[2], u.bb[3], k => push(wGrid, k, u)); };
  for (const f of F) {
    if (f.drop) continue; const p = f.p, n = p.length / 2, hw = f.hw, lp = new Float64Array(2 * n), ln = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let ax = p[2 * i] - p[2 * i0], az = p[2 * i + 1] - p[2 * i0 + 1], bx = p[2 * i1] - p[2 * i], bz = p[2 * i1 + 1] - p[2 * i + 1];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); if (la > 1e-6) { ax /= la; az /= la; } else { ax = bx / (lb || 1); az = bz / (lb || 1); } if (lb > 1e-6) { bx /= lb; bz /= lb; } else { bx = ax; bz = az; }
      let mx = -az - bz, mz = ax + bx; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; // 兩段的左法線平均
      const k = hw / Math.max(0.45, mx * -bz + mz * bx);
      lp[2 * i] = p[2 * i] + mx * k; lp[2 * i + 1] = p[2 * i + 1] + mz * k; ln[2 * i] = p[2 * i] - mx * k; ln[2 * i + 1] = p[2 * i + 1] - mz * k;
    }
    f.lp = lp; f.ln = ln; f.units = [];
    const cs = f.cs = new Float64Array(n); for (let i = 1; i < n; i++) cs[i] = cs[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); // 沿著水流方向的距離（OSM 水道的方向就是往下游）
    // 中點在同種類（或更深）的面狀河道裡的那幾段不用做（OSM 同一條河同時有中心線和河道範圍）
    const cov = []; for (let i = 0; i < n - 1; i++) { const mx = (p[2 * i] + p[2 * i + 2]) / 2, mz = (p[2 * i + 1] + p[2 * i + 3]) / 2; cov.push(!!polyAt(mx, mz, P => WRANK[P.kind] >= WRANK[f.kind] && P.kind !== 'pond')); }
    for (let i = 0; i < n - 1; i++) {
      if (cov[i]) continue;
      let q = [lp[2 * i], lp[2 * i + 1], lp[2 * i + 2], lp[2 * i + 3], ln[2 * i + 2], ln[2 * i + 3], ln[2 * i], ln[2 * i + 1]];
      let uv = [cs[i], hw, cs[i + 1], hw, cs[i + 1], -hw, cs[i], -hw]; // 四個角的水流座標：(往下游的距離, 離中心線的距離)
      const eA = i === 0 ? f.endT[0] : cov[i - 1] ? 'o' : 'j', eB = i === n - 2 ? f.endT[1] : cov[i + 1] ? 'o' : 'j';
      const e = ['b', eB, 'b', eA]; // 邊 0：左岸 i→i+1，邊 1：i+1 端，邊 2：右岸，邊 3：i 端
      if (G2.area(q) < 0) { q = revP(q); uv = revP(uv); } // 反過來排之後，邊 1 仍然是 i+1 端、邊 3 是 i 端
      const u = { t: 1, f, i, p: q, uv, bb: bbOf(q), kind: f.kind, wy: f.lv[0], by: f.lv[1], e, ax: p[2 * i], az: p[2 * i + 1], bx: p[2 * i + 2], bz: p[2 * i + 3], n: f.n };
      addU(u); f.units.push(u);
      push(wTileL, key(Math.floor((u.ax + u.bx) / 2 / TILE), Math.floor((u.az + u.bz) / 2 / TILE)), u);
    }
  }
  /* 有島的水面（tools/osm2game.js 的 withIslands）：接到島上的縫來回各走一次，不是岸。回傳 Map(第幾條邊 → 反方向的那一條)，沒有縫就是 null */
  const seamOf = p => {
    const at = new Map(), m = p.length / 2; let dup = false; for (let k = 0; k < m; k++) { const id = Math.round(p[2 * k] * 100) * 1e7 + Math.round(p[2 * k + 1] * 100), a = at.get(id); if (a) { a.push(k); dup = true; } else at.set(id, [k]); } if (!dup) return null;
    const s = new Map(), V = [...at.values()].filter(a => a.length > 1); for (const A of V) for (const k of A) { const n = (k + 1) % m; for (const B of V) if (B !== A && B.includes(n)) for (const j of B) if (A.includes((j + 1) % m)) { s.set(k, j); s.set(j, k); } }
    return s.size ? s : null;
  };
  const rimOf = (s, k, dir, m) => { for (let g = 0; s && s.has(k) && g < 64; g++) k = (s.get(k) + dir + m) % m; return k; }; // 碰到縫就跳到縫的另一邊，找真正的下一段岸
  for (const P of polys) {
    const u = { t: 2, f: P, p: P.p, bb: P.bb, kind: P.kind, wy: WLV[P.kind][0], by: WLV[P.kind][1], n: P.n, area: P.area }; addU(u); P.u = u;
    const p = u.p, m = p.length / 2, eC = new Set(), sm = u.seam = seamOf(p); u.inC = new Set();
    for (let k = 0; k < m; k++) { const a = 2 * k, b = (2 * k + 2) % p.length, rim = !sm || !sm.has(k); cellsOf(Math.min(p[a], p[b]), Math.min(p[a + 1], p[b + 1]), Math.max(p[a], p[b]), Math.max(p[a + 1], p[b + 1]), c => { if (rim) push(weGrid, c, u.id * 65536 + k); eC.add(c); }); }
    // 只登記真的有水的格子（岸邊經過的格子＋整格都在水裡的格子），不用整個外框：大埤塘的外框裡大多是陸地
    for (const c of eC) push(wGrid, c, u); u.cells = [...eC];
    const j0 = Math.floor(P.bb[1] / CELL), rowX = [];
    for (let k = 0; k < m; k++) { // 掃描線：每條岸邊和哪幾列格子中心的水平線相交
      const a = 2 * k, b = (a + 2) % p.length, za = p[a + 1], zb = p[b + 1];
      for (let j = Math.ceil(Math.min(za, zb) / CELL - 0.5); (j + 0.5) * CELL < Math.max(za, zb); j++) { const zc = (j + 0.5) * CELL; if ((za > zc) !== (zb > zc)) (rowX[j - j0] || (rowX[j - j0] = [])).push(p[a] + (p[b] - p[a]) * (zc - za) / (zb - za)); }
    }
    for (let j = j0; j <= Math.floor(P.bb[3] / CELL); j++) {
      const xs = rowX[j - j0]; if (!xs) continue;
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.ceil(xs[q] / CELL - 0.5); (i + 0.5) * CELL <= xs[q + 1]; i++) { const c = key(i, j); if (!eC.has(c)) { push(wGrid, c, u); u.inC.add(c); u.cells.push(c); } }
    }
    if (u.kind === 'pond') { // 埤塘的岸是斜坡：每個頂點往內最多 2.6 公尺（斜接）
      const inr = new Float64Array(p.length);
      for (let k = 0; k < m; k++) {
        const e0 = rimOf(sm, (k - 1 + m) % m, -1, m) * 2, b = k * 2, e1 = rimOf(sm, k, 1, m) * 2, d0 = (e0 + 2) % p.length, d1 = (e1 + 2) % p.length;
        let ax = p[d0] - p[e0], az = p[d0 + 1] - p[e0 + 1], bx = p[d1] - p[e1], bz = p[d1 + 1] - p[e1 + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb;
        let nx = -az - bz, nz = ax + bx; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; const d = Math.min(2.6, 0.45 * Math.min(la, lb) + 0.6) / Math.max(0.5, nx * -bz + nz * bx);
        inr[b] = p[b] + nx * d; inr[b + 1] = p[b + 1] + nz * d;
      }
      u.inr = inr;
    }
    for (let i = Math.floor(P.bb[0] / TILE); i <= Math.floor(P.bb[2] / TILE); i++) for (let j = Math.floor(P.bb[1] / TILE); j <= Math.floor(P.bb[3] / TILE); j++) push(wTileP, key(i, j), u);
  }
  /* 6. 同深度的水重疊（河道範圍接中心線、同深度的支流）：重疊的那一小段只畫一次水面，不然半透明的水會疊出深色的一塊 */
  for (const u of wU) {
    if (u.t !== 1) continue; const bb = u.bb, oth = [];
    cellsOf(bb[0], bb[1], bb[2], bb[3], k => { for (const v of wGrid.get(k) || []) { if (v === u || v.f === u.f || v.kind !== u.kind || oth.includes(v)) continue; const b2 = v.bb; if (b2[2] < bb[0] || b2[0] > bb[2] || b2[3] < bb[1] || b2[1] > bb[3]) continue; if (v.t === 2 || v.f.w > u.f.w || (v.f.w === u.f.w && v.f.id < u.f.id)) oth.push(v); } });
    if (!oth.length) continue;
    const q = u.p, L = Math.hypot(u.bx - u.ax, u.bz - u.az), n = Math.max(1, Math.ceil(L / 2)), pcs = [], puv = [];
    // 四邊形的兩條岸邊：q[0..1]→q[2..3] 和 q[6..7]→q[4..5] 方向一致
    const piece = (a, t0, t1) => { const l = (x, y, t) => x + (y - x) * t; return [l(a[0], a[2], t0), l(a[1], a[3], t0), l(a[0], a[2], t1), l(a[1], a[3], t1), l(a[6], a[4], t1), l(a[7], a[5], t1), l(a[6], a[4], t0), l(a[7], a[5], t0)]; };
    for (let s = 0; s < n; s++) {
      const t0 = s / n, t1 = (s + 1) / n, c = piece(q, t0, t1);
      const cx = (c[0] + c[2] + c[4] + c[6]) / 4, cz = (c[1] + c[3] + c[5] + c[7]) / 4;
      if (!oth.some(v => pip(v.p, cx, cz))) { pcs.push(c); puv.push(piece(u.uv, t0, t1)); }
    }
    u.pcs = pcs; u.puv = puv;
  }
  /* 7. 橋面通道：道路、鐵路和水重疊的地方。車道（巷子以上）只要壓到水就算；步道、田間小路要真的跨過水（或 OSM 標成橋）才算 */
  const touchSeg = (u, ax, az, bx, bz, hc) => {
    const bb = u.bb; if (Math.max(ax, bx) < bb[0] - hc || Math.min(ax, bx) > bb[2] + hc || Math.max(az, bz) < bb[1] - hc || Math.min(az, bz) > bb[3] + hc) return false;
    if (u.t === 1) { const q = u.p; if (pip(q, ax, az) || pip(q, bx, bz)) return true; for (let k = 0; k < 4; k++) if (segDist2(ax, az, bx, bz, q[2 * k], q[2 * k + 1], q[(2 * k + 2) % 8], q[(2 * k + 3) % 8]) < hc * hc) return true; return false; }
    let hit = false; const p = u.p;
    cellsOf(Math.min(ax, bx) - hc, Math.min(az, bz) - hc, Math.max(ax, bx) + hc, Math.max(az, bz) + hc, c => { if (hit) return; for (const v of weGrid.get(c) || []) { if ((v >>> 16) !== u.id) continue; const k = v & 65535, a = 2 * k, b = (a + 2) % p.length; if (segDist2(ax, az, bx, bz, p[a], p[a + 1], p[b], p[b + 1]) < hc * hc) { hit = true; return; } } });
    if (hit) return true; const mx = (ax + bx) / 2, mz = (az + bz) / 2, mc = key(Math.floor(mx / CELL), Math.floor(mz / CELL));
    return u.inC.has(mc) || (wGrid.get(mc) || []).includes(u) && pip(p, mx, mz);
  };
  const crossCL = (ax, az, bx, bz) => { let hit = false; cellsOf(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), c => { if (hit) return; for (const v of clGrid.get(c) || []) { const f = F[v >>> 16], i = (v & 65535) * 2; if (G2.segX(ax, az, bx, bz, f.p[i], f.p[i + 1], f.p[i + 2], f.p[i + 3]) >= 0) { hit = true; return; } } }); return hit; };
  /* 線段 (x0,z0)→(x1,z1) 落在水域單元裡的參數區間 [t0,t1,…] */
  const lineIn = (u, x0, z0, x1, z1) => {
    const q = u.p, ts = [], ex = (ax, az, bx, bz) => { const t = G2.segX(x0, z0, x1, z1, ax, az, bx, bz); if (t >= 0) ts.push(t); };
    if (u.t === 1) for (let k = 0; k < 4; k++) ex(q[2 * k], q[2 * k + 1], q[(2 * k + 2) % 8], q[(2 * k + 3) % 8]);
    else { const seen = new Set(); cellsOf(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), c => { for (const v of weGrid.get(c) || []) { if ((v >>> 16) !== u.id || seen.has(v)) continue; seen.add(v); const k = v & 65535, a = 2 * k, b = (a + 2) % q.length; ex(q[a], q[a + 1], q[b], q[b + 1]); } }); }
    ts.sort((a, b) => a - b); const out = []; let ins = pip(q, x0, z0), last = 0;
    for (const t of ts) { if (ins) out.push(last, t); ins = !ins; last = t; }
    if (ins) out.push(last, 1);
    return out;
  };
  const wetPure = (x, z) => { const a = wGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (a) for (const u of a) { const bb = u.bb; if (x >= bb[0] && x <= bb[2] && z >= bb[1] && z <= bb[3] && pip(u.p, x, z)) return u; } return null; };
  const addC = (ax, az, bx, bz, hc, kind, o, us) => {
    let dx = bx - ax, dz = bz - az; const L0 = Math.hypot(dx, dz); if (L0 < 0.05) return; dx /= L0; dz /= L0;
    const e0 = o.ext0 ? Math.min(hc, 3) : 0, e1 = o.ext1 ? Math.min(hc, 3) : 0, sx = ax - dx * e0, sz = az - dz * e0, L = L0 + e0 + e1;
    let s0 = 1e9, s1 = -1e9, wn = -1;
    // 路面中線和兩側（共五條線）各自和水域相交的範圍（算交點，不用逐點取樣）
    for (const u of us) for (let k = -2; k <= 2; k++) {
      const oo = hc * k / 2, x0 = sx - dz * oo, z0 = sz + dx * oo, x1 = x0 + dx * L, z1 = z0 + dz * L, iv = lineIn(u, x0, z0, x1, z1);
      for (let m = 0; m < iv.length; m += 2) { s0 = Math.min(s0, iv[m] * L); s1 = Math.max(s1, iv[m + 1] * L); if (wn < 0 && u.n >= 0) wn = u.n; }
    }
    if (s1 < s0) return;
    if (kind === 'foot') { // 橋旁邊另外畫的人行道（OSM 的 footway=sidewalk）已經在車道橋的範圍裡：不另外做一座橋
      let inn = 0, all = 0;
      for (let s = s0; s <= s1 + 1e-6; s += 1) { all++; const x = sx + dx * s, z = sz + dz * s; if ((cGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []).some(c => { if (c.k === 'foot') return false; const ex = x - c.ax, ez = z - c.az, t = ex * c.dx + ez * c.dz; return t >= -0.5 && t <= c.L + 0.5 && Math.abs(-ex * c.dz + ez * c.dx) <= c.hc + 0.6; })) inn++; }
      if (inn >= all * 0.6) return;
    }
    const c = Object.assign({ id: wCor.length, ax: sx, az: sz, dx, dz, L, hc, k: kind, s0, s1, wn }, o);
    c.mx = sx + dx * (s0 + s1) / 2; c.mz = sz + dz * (s0 + s1) / 2;
    wCor.push(c); push(wTileC, key(Math.floor(c.mx / TILE), Math.floor(c.mz / TILE)), c);
    const ex = sx + dx * L, ez = sz + dz * L; cellsOf(Math.min(sx, ex) - hc, Math.min(sz, ez) - hc, Math.max(sx, ex) + hc, Math.max(sz, ez) + hc, k => push(cGrid, k, c));
  };
  const nearWater = (ax, az, bx, bz, hc) => { const us = []; cellsOf(Math.min(ax, bx) - hc, Math.min(az, bz) - hc, Math.max(ax, bx) + hc, Math.max(az, bz) + hc, k => { for (const u of wGrid.get(k) || []) if (!us.includes(u) && touchSeg(u, ax, az, bx, bz, hc)) us.push(u); }); return us; };
  { // 只看水域格子裡的路段（segGrid 每段路都外擴了 路寬/2＋3 公尺登記）
    const segU = new Map(), hcOf = r => r.w / 2 + (r.sw ? SW : r.c >= 10 ? 0.3 : 0.5);
    for (const u of wU) { // 每個水域單元只看它所在格子裡的路段，每段路只測一次
      const tested = new Set(), see = c => { for (const v of segGrid.get(c) || []) {
        if (tested.has(v)) continue; tested.add(v); const r = R[v >> 12], i = v & 4095, p = r.p; if (r.tu || r.c > 12 || (r.elev && !(r.h && Math.max(r.h[i], r.h[i + 1]) < 0.6))) continue; /* 高架道路只算貼著地面的那一段（匝道口跨過小溪也要有橋面，不然車子會被水擋住） */
        if (touchSeg(u, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3], hcOf(r))) { let a = segU.get(v); if (!a) segU.set(v, a = []); a.push(u); }
      } };
      if (u.t === 1) cellsOf(u.bb[0], u.bb[1], u.bb[2], u.bb[3], see); else for (const c of u.cells) see(c);
    }
    const N1 = M.first.roads, segK = [...segU.keys()].sort((a, b) => !!R[a >> 12].elev - !!R[b >> 12].elev || ((a >> 12) >= N1) - ((b >> 12) >= N1) || (R[a >> 12].c >= 10) - (R[b >> 12].c >= 10) || a - b); // 車道先做，人行道後做（才知道有沒有被車道橋涵蓋）；中壢的排前面，橋的編號（欄杆樣式的亂數）才不會因為加了別的區而變
    for (const v of segK) {
      const ri = v >> 12, i = v & 4095, r = R[ri], p = r.p, n = p.length / 2, foot = r.c >= 10, hc = hcOf(r), us = segU.get(v);
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      if (foot && !r.b && !crossCL(ax, az, bx, bz)) continue;
      addC(ax, az, bx, bz, hc, foot ? 'foot' : 'road', { r, ri, si: i, w: r.w, sw: !!r.sw, ext0: i > 0 || J[r.j[1]].deg > 1, ext1: i < n - 2 || J[r.j[r.j.length - 1]].deg > 1 }, us);
    }
  }
  M.rails.forEach(rl => {
    if (rl.tu || (rl.b && rl.L > 150)) return; const p = rl.p, n = p.length / 2;
    for (let i = 0; i < n - 1; i++) { const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3]; const us = nearWater(ax, az, bx, bz, 2.6); if (us.length) addC(ax, az, bx, bz, 2.6, 'rail', { rl, w: 4.4, ext0: i > 0, ext1: i < n - 2 }, us); }
  });
  /* 8. 親水階梯：河、圳的岸邊，在橋旁和每隔一段距離，沿著護岸一階一階往下到水邊（從水裡可以走上岸） */
  const ST = W.wStairs = [], LT = 1.6, WD = 1.5, TR = 0.3;
  const corrNear = (x, z, pad) => (cGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []).some(c => { const ex = x - c.ax, ez = z - c.az, t = ex * c.dx + ez * c.dz; return t >= -pad && t <= c.L + pad && Math.abs(-ex * c.dz + ez * c.dx) <= c.hc + pad; });
  const inBld = (x, z, r) => { let hit = false; eachPoly(x - r, z - r, x + r, z + r, poly => { if (pip(poly, x, z)) { hit = true; return false; } }); return hit; };
  const tryStair = (u, e, a0, bk) => { // e：岸邊 [ax, az, bx, bz, 第幾條]；bk：位置是事先算好的（tools/packmap.js），不用再檢查
    const ax = e[0], az = e[1], bx = e[2], bz = e[3];
    const Le = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / Le, tz = (bz - az) / Le, nx = -tz, nz = tx; // 沿著岸邊、往水裡
    if (!bk && keepIn(ax + tx * a0, az + tz * a0)) return null;
    const y0 = 0.02, yb = u.wy - 0.85, n = Math.ceil((y0 - yb) / 0.175), rise = (y0 - yb) / n, L = LT + n * TR;
    if (!bk && (a0 < 0.6 || a0 + L > Le - 0.6)) return null;
    const at = (a, o) => [ax + tx * a + nx * o, az + tz * a + nz * o];
    if (!bk) for (const [a, o] of [[a0 - 0.3, 0.05], [a0 + L + 0.3, 0.05], [a0 - 0.3, WD + 0.4], [a0 + L + 0.3, WD + 0.4], [a0 + L / 2, WD / 2]]) { const q = at(a, o); if (!pip(u.p, q[0], q[1]) || corrNear(q[0], q[1], 2)) return null; }
    const land = at(a0 + LT / 2, -1.1), bank = at(a0 + LT / 2, -0.3);
    if (!bk && (wetPure(land[0], land[1]) || wetPure(bank[0], bank[1]) || corrNear(land[0], land[1], 0.5) || inBld(land[0], land[1], 0.7))) return null;
    const c = at(a0 + L / 2, WD / 2); if (!bk) for (const o of ST) if (Math.hypot(o.cx - c[0], o.cz - c[1]) < 30) return null;
    const st = { id: ST.length, u, x0: ax + tx * a0, z0: az + tz * a0, tx, tz, nx, nz, LT, WD, TR, n, rise, y0, yb, L, wy: u.wy, by: u.by, cx: c[0], cz: c[1], kind: u.kind, ek: e[4], a0 };
    ST.push(st);
    const xs = [], zs = []; for (const [a, o] of [[0, -1.4], [L, -1.4], [0, WD], [L, WD]]) { const q = at(a0 + a, o); xs.push(q[0]); zs.push(q[1]); }
    cellsOf(Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1, k => push(sGrid, k, st));
    push(wTileS, key(Math.floor(st.cx / TILE), Math.floor(st.cz / TILE)), st);
    return st;
  };
  const fitEdge = (u, e, pref) => { // 沿著一條岸邊找放得下的位置（從 pref 往兩邊找）
    const Le = Math.hypot(e[2] - e[0], e[3] - e[1]); if (Le < 8) return null; const mid = pref === undefined ? Le / 2 - 3 : pref;
    for (let d = 0; d < Le; d += 2) for (const a0 of d ? [mid - d, mid + d] : [mid]) { const st = tryStair(u, e, a0); if (st) return st; }
    return null;
  };
  const banks = u => { const q = u.p, out = []; if (u.t === 1) { for (const k of [0, 2]) out.push([q[2 * k], q[2 * k + 1], q[(2 * k + 2) % 8], q[(2 * k + 3) % 8], k / 2]); } else for (let k = 0; k < q.length; k += 2) out.push([q[k], q[k + 1], q[(k + 2) % q.length], q[(k + 3) % q.length], k / 2]); return out; };
  const deep = u => u.kind === 'river' || u.kind === 'canal';
  const baked = (A, fn) => { let lu = null, es = null; for (let k = 0; k < A.length; k += 3) { const u = wU[A[k]]; if (u !== lu) { lu = u; es = banks(u); } fn(u, es[A[k + 1]], A[k + 2], true); } }; // 事先算好的位置：[水域單元, 第幾條岸邊, 離起點幾公尺, …]
  /* 打包新的行政區時（tools/packmap.js --keep）：原本那一區的階梯、爬梯照舊的位置放，只在別區找新的 */
  const KW = M.keepW, keepIn = (x, z) => !!KW && KW.rings.some(r => pip(r, x, z));
  const putKept = (L, fn) => { for (const [x, z, tx, tz] of L) { let b = null, bd = 0.2; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const u of wGrid.get(key(Math.floor(x / CELL) + i, Math.floor(z / CELL) + j)) || []) for (const e of banks(u)) { const Le = Math.hypot(e[2] - e[0], e[3] - e[1]); if (Le < 0.1) continue; const ux = (e[2] - e[0]) / Le, uz = (e[3] - e[1]) / Le, a0 = (x - e[0]) * ux + (z - e[1]) * uz, d = Math.abs((x - e[0]) * uz - (z - e[1]) * ux); if (ux * tx + uz * tz < 0.9999 || a0 < -0.05 || a0 > Le + 0.05 || d >= bd) continue; bd = d; b = [u, e, a0]; } if (b) fn(b[0], b[1], b[2], true); else KW.miss.push([Math.round(x), Math.round(z)]); } };
  if (KW) putKept(KW.stairs, tryStair);
  if (M.stairs) baked(M.stairs, tryStair);
  else { // 沒有事先算好（tools/packmap.js 打包的時候）：一座一座找
  for (const c of wCor) { // 橋旁邊：離橋 4 公尺以外、離橋最近的岸邊
    if (c.k === 'rail' || c.s1 - c.s0 < 8 || (c.r && c.r.c > 7 && c.k !== 'foot')) continue; let made = null; const near2 = []; // 真的跨過河的橋（不是接到橋的路段）
    cellsOf(c.mx - 30, c.mz - 30, c.mx + 30, c.mz + 30, k => { for (const u of wGrid.get(k) || []) if (deep(u) && !near2.includes(u)) near2.push(u); });
    for (const u of near2) { for (const e of banks(u)) { const Le = Math.hypot(e[2] - e[0], e[3] - e[1]); if (Le < 8) continue; const tx = (e[2] - e[0]) / Le, tz = (e[3] - e[1]) / Le, ac = (c.mx - e[0]) * tx + (c.mz - e[1]) * tz; if (ac < -30 || ac > Le + 30 || Math.abs(-(c.mx - e[0]) * tz + (c.mz - e[1]) * tx) > 40) continue; made = fitEdge(u, e, ac + c.hc + 4) || fitEdge(u, e, ac - c.hc - 12); if (made) break; } if (made) break; }
  }
  const parkBy = (u, e) => { const Le = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1, nx = (e[3] - e[1]) / Le, nz = -(e[2] - e[0]) / Le, l = W.landAt((e[0] + e[2]) / 2 + nx * 12, (e[1] + e[3]) / 2 + nz * 12); return !!l && (l.t === 11 || l.t === 5 || l.t === 12); }; // 岸上是公園、草地、運動場
  for (const f of F) { // 每條河、圳：大約每 300 公尺一座（兩岸輪流），公園旁邊每 90 公尺
    if (f.drop || !deep(f.units[0] || {})) continue; let last = -1e9, sd = 0;
    for (const u of f.units) { const s0 = f.cs[u.i], es = banks(u); for (let t = 0; t < 2; t++) { const e = es[(sd + t) % 2], pk = parkBy(u, e); if (s0 - last < (pk ? 90 : 300)) continue; if (fitEdge(u, e)) { last = s0; sd = 1 - sd; break; } } }
  }
  for (const P of polys) { // OSM 畫成面的河道：沿著岸邊大約每 300 公尺（公園旁 90 公尺）
    const u = P.u; if (!u || !deep(u)) continue; let acc = 1e9;
    for (const e of banks(u)) { acc += Math.hypot(e[2] - e[0], e[3] - e[1]); if (acc >= (parkBy(u, e) ? 90 : 300) && fitEdge(u, e)) acc = 0; }
  }
  }
  /* 9. 鋼筋爬梯：河、圳的護岸上，離階梯、橋遠一點的地方大約每 140 公尺一座（兩岸輪流），從水裡可以爬上岸，岸上欄杆留一個開口 */
  const LD = W.wLadders = [];
  const tryLadder = (u, e, a, bk) => {
    const ax = e[0], az = e[1], bx = e[2], bz = e[3];
    const Le = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / Le, tz = (bz - az) / Le, nx = -tz, nz = tx; if (!bk && (a < 1.2 || a > Le - 1.2 || keepIn(ax + tx * a, az + tz * a))) return null;
    const at = (aa, o) => [ax + tx * aa + nx * o, az + tz * aa + nz * o], x0 = ax + tx * a, z0 = az + tz * a;
    if (!bk) { for (const [aa, o] of [[a - 0.7, 0.5], [a + 0.7, 0.5], [a, 1.3]]) { const q = at(aa, o); if (!pip(u.p, q[0], q[1]) || corrNear(q[0], q[1], 5)) return null; }
    const land = at(a, -1.2), bank = at(a, -0.3);
    if (wetPure(land[0], land[1]) || wetPure(bank[0], bank[1]) || corrNear(land[0], land[1], 1) || inBld(land[0], land[1], 0.7)) return null;
    for (const s of ST) if (Math.hypot(s.cx - x0, s.cz - z0) < 45) return null;
    for (const l of LD) if (Math.hypot(l.x0 - x0, l.z0 - z0) < 60) return null; }
    const L = { id: LD.length, u, x0, z0, nx, nz, tx, tz, wy: u.wy, by: u.by, kind: u.kind, ek: e[4], a0: a };
    LD.push(L); cellsOf(x0 - 2.5, z0 - 2.5, x0 + 2.5, z0 + 2.5, k => push(lGrid, k, L)); push(wTileD, key(Math.floor(x0 / TILE), Math.floor(z0 / TILE)), L);
    return L;
  };
  const fitLadder = (u, e) => { const Le = Math.hypot(e[2] - e[0], e[3] - e[1]); if (Le < 4) return null; for (let d = 0; d < Le / 2; d += 1.5) for (const a of d ? [Le / 2 - d, Le / 2 + d] : [Le / 2]) { const L = tryLadder(u, e, a); if (L) return L; } return null; };
  if (KW) putKept(KW.ladders, tryLadder);
  if (M.ladders) baked(M.ladders, tryLadder);
  else {
  for (const f of F) {
    if (f.drop || !deep(f.units[0] || {})) continue; let last = -1e9, sd = 1;
    for (const u of f.units) { const s0 = f.cs[u.i], es = banks(u); if (s0 - last < 140) continue; for (let t = 0; t < 2; t++) if (fitLadder(u, es[(sd + t) % 2])) { last = s0; sd = 1 - sd; break; } }
  }
  for (const P of polys) { const u = P.u; if (!u || !deep(u)) continue; let acc = 70; for (const e of banks(u)) { acc += Math.hypot(e[2] - e[0], e[3] - e[1]); if (acc >= 140 && fitLadder(u, e)) acc = 0; } }
  }
  W.wStats = { lines: F.length, units: wU.length, polys: polys.length, corridors: wCor.length, stairs: ST.length, ladders: LD.length, ms: Math.round(performance.now() - t0) };
  M.stairs = M.ladders = null; segGrid.c.clear(); for (const u of wU) if (u.t === 2) u.inC = u.cells = null; // 只有建的時候用
  { const I = RG.CellIndex.pack; wGrid = I(wGrid, u => u.id, i => wU[i]); weGrid = I(weGrid); clGrid = I(clGrid); cGrid = I(cGrid, c => c.id, i => wCor[i]); }
}
/* ---- 查詢：這一點有沒有水、在不在橋上 ---- */
let wst = 1;
function unitsIn(x0, z0, x1, z1, fn) {
  wst++;
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
    const a = wGrid.get(key(i, j)); if (!a) continue;
    for (const u of a) { if (u.st === wst) continue; u.st = wst; const bb = u.bb; if (bb[2] < x0 || bb[0] > x1 || bb[3] < z0 || bb[1] > z1) continue; if (fn(u) === false) return; }
  }
}
function polyEdges(u, x0, z0, x1, z1, fn) { // 多邊形在這個範圍附近的邊（邊的索引 k）
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
    const a = weGrid.get(key(i, j)); if (!a) continue;
    for (const v of a) if ((v >>> 16) === u.id && fn(v & 65535) === false) return;
  }
}
/* 圓（x,z,半徑 r）有沒有碰到這個水域：在裡面，或離真正的岸邊（不是兩段之間的接縫）不到 r */
function touchU(u, x, z, r) {
  const bb = u.bb; if (x < bb[0] - r || x > bb[2] + r || z < bb[1] - r || z > bb[3] + r) return false;
  const p = u.p;
  if (u.t === 1) { if (pip(p, x, z)) return true; if (r <= 0) return false; for (let k = 0; k < 4; k++) { const e = u.e[k]; if (e !== 'b' && e !== 'w') continue; if (nd2(x, z, p[2 * k], p[2 * k + 1], p[(2 * k + 2) % 8], p[(2 * k + 3) % 8]) < r * r) return true; } return false; }
  let t = false;
  if (r > 0) polyEdges(u, x - r, z - r, x + r, z + r, k => { const a = 2 * k, b = (a + 2) % p.length; if (nd2(x, z, p[a], p[a + 1], p[b], p[b + 1]) < r * r) { t = true; return false; } });
  return t || pip(p, x, z);
}
function wetTouch(x, z, r, skip) { let t = false; unitsIn(x - r, z - r, x + r, z + r, u => { if (u !== skip && touchU(u, x, z, r)) { t = true; return false; } }); return t; }
/* 在橋面通道上（往內縮 r，車身、人不會超出護欄） */
function onDeck(x, z, r) {
  const a = cGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return false;
  for (const c of a) { const ex = x - c.ax, ez = z - c.az, s = ex * c.dx + ez * c.dz; if (s < 0 || s > c.L) continue; if (Math.abs(-ex * c.dz + ez * c.dx) <= Math.max(0.15, c.hc - r)) return true; }
  return false;
}
/* 親水階梯：本地座標 a（沿岸邊往下的距離）、o（往水裡的距離）；每一階的高度 */
const stairLoc = (s, x, z) => { const ex = x - s.x0, ez = z - s.z0; return [ex * s.tx + ez * s.tz, ex * s.nx + ez * s.nz]; };
const stairY = (s, a) => a < s.LT ? s.y0 : s.y0 - Math.min(s.n, Math.floor((a - s.LT) / s.TR) + 1) * s.rise;
W.stairY = stairY;
W.stairAt = function (x, z) { const A = sGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!A) return null; for (const s of A) { const l = stairLoc(s, x, z); if (l[0] >= 0 && l[0] <= s.L && l[1] >= 0 && l[1] <= s.WD) return { s, a: l[0], o: l[1], y: stairY(s, l[0]) }; } return null; };
/* 站得上去的範圍（往內縮 r）：上面的平台（連到岸上）和一階一階的樓梯；車子太寬，進不去 */
function onStair(x, z, r) {
  const A = sGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!A) return false;
  for (const s of A) { const l = stairLoc(s, x, z), a = l[0], o = l[1]; if ((a >= r && a <= s.LT - r && o >= -1.4 && o <= s.WD - r) || (a >= 0.4 + r && a <= s.L - r && o >= 0.05 + r && o <= s.WD - r)) return true; }
  return false;
}
W.onStair = onStair;
W.stairGap = (x, z) => { const A = sGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!A) return false; for (const s of A) { const l = stairLoc(s, x, z); if (l[0] >= -0.15 && l[0] <= s.LT + 0.15 && l[1] >= -1.0 && l[1] <= 0.6) return true; } return false; }; // 護欄在階梯口要留開口
/* 水流座標（往下游的距離, 離中心線的距離）：OSM 畫成面的河道，用流過它的水道中心線來算；找不到就是靜水 */
W.flowUV = function (u, x, z) {
  const ls = u.f && u.f.lines; if (!ls || !ls.length) return null; let best = null, bd = 60 * 60;
  for (const R0 of [20, 60]) { // 先找近的（大多數岸邊離中心線不到 20 公尺），找不到再找遠一點
  for (let i = Math.floor((x - R0) / CELL); i <= Math.floor((x + R0) / CELL); i++) for (let j = Math.floor((z - R0) / CELL); j <= Math.floor((z + R0) / CELL); j++) for (const v of clGrid.get(key(i, j)) || []) {
    const f = W.wLines[v >>> 16]; if (!ls.includes(f) || !f.cs) continue; const k = v & 65535, p = f.p; if (2 * k + 3 >= p.length) continue;
    const ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * k + 2], bz = p[2 * k + 3], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t - x, qz = az + dz * t - z, d = qx * qx + qz * qz; if (d < bd) { bd = d; const L = Math.sqrt(L2); best = [f.cs[k] + t * L, ((x - ax) * -dz + (z - az) * dx) / L]; }
  }
  if (best && bd < R0 * R0) break; }
  return best;
};
/* 爬梯：附近最近的一座（離岸邊那一點的距離）；岸上欄杆在爬梯口留開口 */
W.ladderNear = function (x, z, R) { let best = null, bd = R * R; for (const L of lGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) { const d = (x - L.x0) ** 2 + (z - L.z0) ** 2; if (d < bd) { bd = d; best = L; } } return best; };
W.ladderGap = (x, z) => { for (const L of lGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) { const ex = x - L.x0, ez = z - L.z0, a = ex * L.tx + ez * L.tz, o = ex * L.nx + ez * L.nz; if (Math.abs(a) <= 0.5 && o >= -1.0 && o <= 0.6) return true; } return false; };
/* 離 (x,z) 最近的真正岸邊（外面是陸地）：岸邊上的點、往岸上的法線、水域單元；R 公尺內找不到回傳 null */
W.bankNear = function (x, z, R) {
  let best = null, bd = R * R;
  const edge = (u, ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) return; const q = near(x, z, ax, az, bx, bz); if (q[3] >= bd) return; const nx = (bz - az) / L, nz = -(bx - ax) / L; if (wetTouch(q[0] + nx * 0.3, q[1] + nz * 0.3, 0)) return; bd = q[3]; best = { x: q[0], z: q[1], nx, nz, u, d: Math.sqrt(q[3]) }; };
  unitsIn(x - R, z - R, x + R, z + R, u => { const q = u.p; if (u.t === 1) { for (let k = 0; k < 4; k++) if (u.e[k] === 'b' || u.e[k] === 'w') edge(u, q[2 * k], q[2 * k + 1], q[(2 * k + 2) % 8], q[(2 * k + 3) % 8]); } else polyEdges(u, x - R, z - R, x + R, z + R, k => { const a = 2 * k, b = (a + 2) % q.length; edge(u, q[a], q[a + 1], q[b], q[b + 1]); }); });
  return best;
};
W.wetAt = (x, z) => wetTouch(x, z, 0);                                   // 這一點是水（不管有沒有橋）
W.wetOther = (x, z, skip) => wetTouch(x, z, 0, skip);
W.waterBlock = (x, z, r) => wetTouch(x, z, r) && !onDeck(x, z, r) && !onStair(x, z, r); // 人、車站在這裡會碰到水（橋上、親水階梯上不算）
W.onDeck = onDeck;
W.inCorr = function (x, z, pad, skip) { // 在某個橋面通道裡（外擴 pad，可以排除某一條）
  const a = cGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return null;
  for (const c of a) { if (c === skip) continue; const ex = x - c.ax, ez = z - c.az, s = ex * c.dx + ez * c.dz; if (s < -pad || s > c.L + pad) continue; if (Math.abs(-ex * c.dz + ez * c.dx) <= c.hc + pad) return c; }
  return null;
};
W.waterUnitAt = (x, z) => { let f = null; unitsIn(x, z, x, z, u => { if (touchU(u, x, z, 0)) { f = u; return false; } }); return f; };
/* 碰到水：推回最近的岸上，或推回橋面（看哪個比較近） */
function waterPush(p, r) {
  let hit = null;
  for (let it = 0; it < 3; it++) {
    const x = p.x, z = p.z;
    if (!wetTouch(x, z, r) || onDeck(x, z, r) || onStair(x, z, r)) break;
    let bd = 1e18, bx = 0, bz = 0, fd = 1e18, fx = 0, fz = 0;
    const cand = (tx, tz) => { const d = (tx - x) ** 2 + (tz - z) ** 2; if (d < fd) { fd = d; fx = tx; fz = tz; } if (d < bd && (onDeck(tx, tz, r) || onStair(tx, tz, r * 0.97) || !wetTouch(tx, tz, r * 0.97))) { bd = d; bx = tx; bz = tz; } };
    for (const R0 of [r + 4, 40, 400]) {
      unitsIn(x - R0, z - R0, x + R0, z + R0, u => {
        const q = u.p, ins = pip(q, x, z);
        const edge = (ax, az, ex, ez) => { const L = Math.hypot(ex - ax, ez - az); if (L < 1e-6) return; const n2 = near(x, z, ax, az, ex, ez); let nx = (ez - az) / L, nz = -(ex - ax) / L; if (!ins && n2[3] > 1e-8) { const d = Math.sqrt(n2[3]); nx = (x - n2[0]) / d; nz = (z - n2[1]) / d; } cand(n2[0] + nx * r * 1.03, n2[1] + nz * r * 1.03); };
        if (u.t === 1) { for (let k = 0; k < 4; k++) if (u.e[k] === 'b' || u.e[k] === 'w') edge(q[2 * k], q[2 * k + 1], q[(2 * k + 2) % 8], q[(2 * k + 3) % 8]); }
        else polyEdges(u, x - R0, z - R0, x + R0, z + R0, k => { const a = 2 * k, b = (a + 2) % q.length; edge(q[a], q[a + 1], q[b], q[b + 1]); });
      });
      if (bd < 1e18) break;
    }
    const a = cGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
    for (const c of a) { const ex = x - c.ax, ez = z - c.az, h = Math.max(0.15, c.hc - r) * 0.97; const s = Math.max(0.05, Math.min(c.L - 0.05, ex * c.dx + ez * c.dz)), o = Math.max(-h, Math.min(h, -ex * c.dz + ez * c.dx)); cand(c.ax + c.dx * s - c.dz * o, c.az + c.dz * s + c.dx * o); }
    for (const st of sGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) { // 推回階梯上
      const l = stairLoc(st, x, z), cl = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)), rr = r * 1.03;
      for (const [a, o] of [[cl(l[0], rr, st.LT - rr), cl(l[1], -1.3, st.WD - rr)], [cl(l[0], 0.4 + rr, st.L - rr), cl(l[1], 0.05 + rr, st.WD - rr)]]) cand(st.x0 + st.tx * a + st.nx * o, st.z0 + st.tz * a + st.nz * o);
    }
    if (fd >= 1e18) break;
    const tx = bd < 1e18 ? bx : fx, tz = bd < 1e18 ? bz : fz, dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1e-6;
    p.x = tx; p.z = tz; hit = { x: dx / d, z: dz / d };
  }
  return hit;
}
W.waterPush = waterPush;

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
  if (!best) { const l = W.landAt(x, z); if (l && l.n >= 0) best = BR && ((W.districtAt(x, z) || DIST[0]) !== DIST[0] || /乖乖/.test(NAMES[l.n])) ? BR.sub(NAMES[l.n]) : NAMES[l.n]; else { const d = W.districtAt(x, z); best = d ? d.name : DIST[0].name; } }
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
/* 找地點：依名字或類別找最近的店家地標（n：只找前 n 筆；中壢的店家排在最前面，M.first.pois 筆） */
W.findPoi = function (test, x, z, n) { let best = null, bd = 1e18; for (let i = 0, m = n || M.pois.length; i < m; i++) { const q = M.pois[i]; if (!test(q)) continue; const d = (q.x - (x || 0)) ** 2 + (q.z - (z || 0)) ** 2; if (d < bd) { bd = d; best = q; } } return best; };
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
const LC = { 1: '#3a3f46', 2: '#4a4640', 3: '#41444a', 4: '#3e5a32', 5: '#3d6a35', 6: '#2f5a2a', 7: '#4a4a3e', 8: '#5a5240', 9: '#5a3a35', 10: '#4a5040', 11: '#3f6b3a', 12: '#4b7041', 13: '#4a4a52', 14: '#4a5560', 15: '#56887a', 16: '#5a5650', 17: '#46603a' }; // 15：蓄水池、滯洪池（和水同色）
const WM = W.WATER_MAP = '#56887a', WBANK = '#8e928c'; // 地圖上的水色：照遊戲裡白天看到的溪水、埤塘顏色；河岸水泥
const RCOL = c => c <= 2 ? '#ff8a1f' : c <= 4 ? '#d8d8d8' : c <= 7 ? '#a9adb3' : '#8a8f96';
const mapTiles = new Map();
function drawMapTile(i, j) {
  const c = document.createElement('canvas'); c.width = c.height = TILE; const x = c.getContext('2d'), X0 = i * TILE, Z0 = j * TILE; c.part = !RG.need(X0 - TILE, Z0 - TILE, X0 + 2 * TILE - 1, Z0 + 2 * TILE - 1); // part：那一區的檔案還沒下載完，先畫路，之後重畫
  x.fillStyle = '#2b2f35'; x.fillRect(0, 0, TILE, TILE);
  const poly = (p, fill) => { x.beginPath(); x.moveTo(p[0] - X0, p[1] - Z0); for (let k = 2; k < p.length; k += 2) x.lineTo(p[k] - X0, p[k + 1] - Z0); x.closePath(); x.fillStyle = fill; x.fill(); };
  for (const l of landTile.get(key(i, j)) || []) poly(l.p, LC[l.t] || '#33363b');
  x.lineCap = 'round'; x.lineJoin = 'round';
  const wl = (w, col, wd) => { x.strokeStyle = col; x.lineWidth = wd; x.beginPath(); x.moveTo(w.p[0] - X0, w.p[1] - Z0); for (let k = 2; k < w.p.length; k += 2) x.lineTo(w.p[k] - X0, w.p[k + 1] - Z0); x.stroke(); };
  for (const w of waterTile.get(key(i, j)) || []) if (!w.poly && w.w >= 5) wl(w, WBANK, w.w + 1.6); // 河岸的水泥護岸
  for (const w of waterTile.get(key(i, j)) || []) { if (w.poly) poly(w.p, WM); else wl(w, WM, Math.max(1.5, w.w)); }
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const bd of W.bTile.get(key(a, b)) || []) { const bb = bd.bb; if (bb[2] < X0 || bb[0] > X0 + TILE || bb[3] < Z0 || bb[1] > Z0 + TILE) continue; poly(bd.p, '#555b64'); }
  x.lineCap = 'round'; x.lineJoin = 'round';
  const seen = new Set();
  for (const pass of [0, 1]) for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const v of segTile.get(key(a, b)) || []) {
    const r = R[v >> 12]; if (r.tu || (pass === 0) !== (r.c >= 6)) continue; const si = v & 4095, p = r.p;
    x.strokeStyle = RCOL(r.c); x.lineWidth = Math.max(1.2, r.w * (r.c >= 10 ? 0.6 : 1));
    x.beginPath(); x.moveTo(p[2 * si] - X0, p[2 * si + 1] - Z0); x.lineTo(p[2 * si + 2] - X0, p[2 * si + 3] - Z0); x.stroke();
  }
  for (const rl of railTile.get(key(i, j)) || []) { if (rl.tu) continue; x.strokeStyle = '#8a7f6a'; x.lineWidth = 3; x.setLineDash([6, 4]); x.beginPath(); x.moveTo(rl.p[0] - X0, rl.p[1] - Z0); for (let k = 2; k < rl.p.length; k += 2) x.lineTo(rl.p[k] - X0, rl.p[k + 1] - Z0); x.stroke(); x.setLineDash([]); }
  return c;
}
RG.onFile = () => { W._big = W._bigS = null; for (const m of [mapTiles, midTiles]) m.forEach((c, k) => { if (c.part) m.delete(k); }); };
W.mapTile = function (i, j) { const k = key(i, j); let c = mapTiles.get(k); if (!c) { if (mapTiles.size > 140) mapTiles.delete(mapTiles.keys().next().value); c = drawMapTile(i, j); mapTiles.set(k, c); } return c; };
/* 小地圖：以 (cx,cz) 為中心、半徑 R 公尺，畫到 ctx 的 S×S 像素 */
W.drawMini = function (ctx, cx, cz, Rm, S) {
  const sc = S / (Rm * 2); ctx.save(); ctx.scale(sc, sc); ctx.translate(Rm - cx, Rm - cz);
  for (let i = Math.floor((cx - Rm) / TILE); i <= Math.floor((cx + Rm) / TILE); i++) for (let j = Math.floor((cz - Rm) / TILE); j <= Math.floor((cz + Rm) / TILE); j++) ctx.drawImage(W.mapTile(i, j), i * TILE, j * TILE);
  ctx.restore();
};
/* 大地圖：整張地圖畫一次 */
W.BIG = 1600;
W.bigMap = function (small) { /* small：看整個五區用的小張，大馬路畫粗一點、巷子畫淡一點，縮小才看得出路網 */
  const K = small ? '_bigS' : '_big'; if (W[K]) return W[K];
  const bb = M.bounds, S = small ? 760 : W.BIG, sc = S / Math.max(bb[2] - bb[0], bb[3] - bb[1]), c = document.createElement('canvas'); c.width = Math.ceil((bb[2] - bb[0]) * sc); c.height = Math.ceil((bb[3] - bb[1]) * sc); const x = c.getContext('2d');
  const T = (px, pz) => [(px - bb[0]) * sc, (pz - bb[1]) * sc]; if (!small) { W.bigT = T; W.bigS = sc; }
  x.fillStyle = '#1d2024'; x.fillRect(0, 0, c.width, c.height);
  const path = p => { x.beginPath(); let q = T(p[0], p[1]); x.moveTo(q[0], q[1]); for (let k = 2; k < p.length; k += 2) { q = T(p[k], p[k + 1]); x.lineTo(q[0], q[1]); } };
  const RINGS = [].concat(...M.districts.map(d => d.rings)); x.fillStyle = '#2b2f35'; for (const b of RINGS) { path(b); x.fill(); }
  for (const l of M.land) { path(l.p); x.closePath(); x.fillStyle = LC[l.t] || '#33363b'; x.fill(); }
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const w of M.waterP) { path(w.p); x.closePath(); x.fillStyle = WM; x.fill(); }
  x.strokeStyle = WM; for (const w of M.waterL) { x.lineWidth = Math.max(0.8, w.w * sc); path(w.p); x.stroke(); }
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const pass of [11, 9, 7, 5, 3, 1]) for (const r of R) { if (r.tu || r.c > pass || r.c <= pass - 2) continue; x.strokeStyle = RCOL(r.c); x.lineWidth = small ? (r.c <= 4 ? 2.2 : r.c === 5 ? 1.7 : r.c <= 7 ? 0.8 : 0.35) : Math.max(r.c <= 5 ? 1.4 : 0.6, r.w * sc); path(r.p); x.stroke(); }
  x.strokeStyle = '#a08f6a'; x.lineWidth = small ? 1.6 : 2; for (const rl of M.rails) { if (rl.tu) continue; path(rl.p); x.stroke(); }
  x.strokeStyle = 'rgba(255,225,77,.55)'; x.lineWidth = 2; x.setLineDash([8, 6]); for (const b of RINGS) { path(b); x.stroke(); } x.setLineDash([]);
  W[K] = c; return c;
};
/* 中圖：2048 公尺一塊、每點 4 公尺。整張縮圖涵蓋五個區，放大一點就糊了，所以看到哪裡就補畫哪裡 */
const MID = 2048, MPX = 4, midTiles = new Map();
function drawMid(i, j) {
  const X0 = i * MID, Z0 = j * MID, c = document.createElement('canvas'); c.width = c.height = MID / MPX; const x = c.getContext('2d'); c.part = !RG.need(X0, Z0, X0 + MID - 1, Z0 + MID - 1);
  x.fillStyle = '#1d2024'; x.fillRect(0, 0, c.width, c.height); x.scale(1 / MPX, 1 / MPX); x.translate(-X0, -Z0); x.lineCap = 'round'; x.lineJoin = 'round';
  const path = p => { x.beginPath(); x.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) x.lineTo(p[k], p[k + 1]); };
  x.fillStyle = '#2b2f35'; for (const d of M.districts) for (const b of d.rings) { path(b); x.fill(); }
  const L = new Set(), WT = new Set(), RL = new Set(), seg = [], n = MID / TILE, i0 = X0 / TILE, j0 = Z0 / TILE;
  for (let a = i0 - 1; a <= i0 + n; a++) for (let b = j0 - 1; b <= j0 + n; b++) {
    const k = key(a, b); for (const v of segTile.get(k) || []) seg.push(v);
    if (a < i0 || b < j0 || a === i0 + n || b === j0 + n) continue;
    for (const l of landTile.get(k) || []) L.add(l); for (const w of waterTile.get(k) || []) WT.add(w); for (const r of railTile.get(k) || []) if (!r.tu) RL.add(r);
  }
  for (const l of [...L].sort((a, b) => a.id - b.id)) { path(l.p); x.closePath(); x.fillStyle = LC[l.t] || '#33363b'; x.fill(); }
  for (const w of WT) { path(w.p); if (w.poly) { x.closePath(); x.fillStyle = WM; x.fill(); } else { x.strokeStyle = WM; x.lineWidth = Math.max(MPX * 0.8, w.w); x.stroke(); } }
  for (const pass of [11, 9, 7, 5, 3, 1]) for (const v of seg) { const r = R[v >> 12]; if (r.tu || r.c > pass || r.c <= pass - 2) continue; const s = 2 * (v & 4095), p = r.p; x.strokeStyle = RCOL(r.c); x.lineWidth = Math.max(MPX * (r.c <= 5 ? 1.6 : 0.6), r.w * (r.c >= 10 ? 0.6 : 1)); x.beginPath(); x.moveTo(p[s], p[s + 1]); x.lineTo(p[s + 2], p[s + 3]); x.stroke(); }
  x.strokeStyle = '#a08f6a'; x.lineWidth = MPX * 1.4; for (const r of RL) { path(r.p); x.stroke(); }
  x.strokeStyle = 'rgba(255,225,77,.55)'; x.lineWidth = MPX * 1.6; x.setLineDash([32, 24]); for (const d of M.districts) for (const b of d.rings) { path(b); x.stroke(); } x.setLineDash([]);
  return c;
}
/* 大地圖遠看（畫面中心 cx,cz、每公尺 s 個像素、畫布 S×S）：整張縮圖打底；放大到縮圖會糊的程度就疊上中圖，每格最多補畫 8 毫秒 */
W.drawFar = function (ctx, cx, cz, s, S) {
  const big = W.bigMap(), bb = M.bounds, ks = W.bigS, r = S / 2 / s, im = s < ks * 0.72 ? W.bigMap(true) : big; ctx.imageSmoothingEnabled = true;
  ctx.drawImage(im, 0, 0, im.width, im.height, S / 2 + (bb[0] - cx) * s, S / 2 + (bb[1] - cz) * s, big.width / ks * s, big.height / ks * s);
  if (s < ks * 1.15) return; const t0 = performance.now();
  for (let i = Math.floor(Math.max(bb[0], cx - r) / MID); i <= Math.floor(Math.min(bb[2], cx + r) / MID); i++) for (let j = Math.floor(Math.max(bb[1], cz - r) / MID); j <= Math.floor(Math.min(bb[3], cz + r) / MID); j++) {
    const k = key(i, j); let c = midTiles.get(k); if (!c) { if (performance.now() - t0 > 8) continue; if (midTiles.size >= 60) midTiles.delete(midTiles.keys().next().value); midTiles.set(k, c = drawMid(i, j)); } else if (midTiles.size > 50) { midTiles.delete(k); midTiles.set(k, c); }
    ctx.drawImage(c, S / 2 + (i * MID - cx) * s, S / 2 + (j * MID - cz) * s, MID * s + 0.6, MID * s + 0.6);
  }
};
W.dropMapCache = () => midTiles.clear(); // 關掉大地圖就把中圖丟掉，手機省記憶體
W.lightState.groups = true;
})();
