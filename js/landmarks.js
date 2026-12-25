'use strict';
/* 地標造型：讓後來加的地區有認得出來的東西（都是看名字、看路網算位置，不寫死座標）
   1. 火車站站房：名字是「火車站、臨時站」的公共建築，換成玻璃帷幕、雨庇、大站名（cityb.js 蓋房子時呼叫 station）
   2. 名牌石：公園、大草坪、埤塘、學校入口旁立一塊刻名字的大石頭，底下有花
   3. 龍潭大池：光雕吊橋（橋塔、主纜、吊索，晚上會亮）、滿月橋（大圓環）
   4. 三坑老街：街口的木牌樓、橫跨街道的紅燈籠
   形狀是照一般印象做的簡化版，不是照實際尺寸量的。 */
(function () {
const W = G.world; if (!W || !W.ready) return;
const LM = W.landmarks = {}, TILE = W.TILE, R = W.roads, TAU = Math.PI * 2;
const inTile = (c, x, z) => x >= c.X0 && x < c.X1 && z >= c.Z0 && z < c.Z1;

/* ---------- 1. 站房 ---------- */
const STA = /(火車站|臨時站)$/;
LM.isStation = b => b.n >= 0 && b.t === 10 && STA.test(W.name(b.n));
LM.stationName = b => W.name(b.n).replace(/(火車站|臨時站)$/, '') + '車站';
LM.station = function (b, c) {
  const p = b.p, n = p.length / 2, top = b.h, nm = LM.stationName(b), E = [];
  for (let k = 0; k < n; k++) { const j = (k + 1) % n, f = c.frame(p[2 * k], p[2 * k + 1], p[2 * j], p[2 * j + 1]); E.push({ k, f, L: f.L }); }
  const main = E.slice().sort((a, b2) => b2.L - a.L)[0], gl = 3.6;
  for (const e of E) {
    const f = e.f, L = e.L, A = f.P(L, 0), B = f.P(0, 0), q = (y0, y1, col) => c.wallQ(c.vc, A[0], A[1], B[0], B[1], y0, y1, 0, col, 0, 4, 4);
    const H = k => W.hash(b.i * 5 + e.k * 131 + k, 17), wy = top + 0.7, seg = (u0, u1, y0, y1, col) => { const a = f.P(u1, 0), d = f.P(u0, 0); c.wallQ(c.vc, a[0], a[1], d[0], d[1], y0, y1, 0, col, 0, 4, 4); };
    q(0, 0.5, 0x6d7176); q(gl, gl + 0.55, 0x1f7a74); // 石基座、色帶
    { const n2 = Math.max(1, Math.round(L / 3.2)), ub = gl + 0.55, hi = wy - 1.35, win = hi - ub > 1.9; // 壁板：一片一片深淺不同，下緣有水痕；上面一排高窗
      for (let i = 0; i < n2; i++) { const u0 = i * L / n2, u1 = u0 + L / n2, t = [0xe4e7e6, 0xdcdfdd, 0xe9ebe9, 0xd6dad9][Math.floor(H(i) * 4)], sh = G.models.shade; seg(u0, u1, ub, ub + 0.35, sh(t, 0.8)); seg(u0, u1, ub + 0.35, ub + 1.1, sh(t, 0.92)); if (win) { seg(u0, u1, ub + 1.1, hi, t); seg(u0, u1, hi, hi + 0.75, 0x35485a); seg(u0, u1, hi + 0.75, wy, sh(t, 0.9)); } else seg(u0, u1, ub + 1.1, wy, t); } }
    { const n2 = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i < n2; i++) { const u0 = i * L / n2, u1 = u0 + L / n2, v = H(i + 40); seg(u0, u1, 0.5, 1.15, 0x50677a); seg(u0, u1, 1.15, 2.7, v < 0.3 ? 0x2f495e : v < 0.6 ? 0x3a566b : 0x263c4f); seg(u0, u1, 2.7, 3.1, 0x46606f); seg(u0, u1, 3.1, gl, 0x8fa3a6); } } // 玻璃帷幕：下面霧面、中間看進去深淺不一、上面看得到天花板
    const bx = (u, y, w, h, d, col, o) => { const m = f.P(u, o === undefined ? d / 2 : o); c.det.box(m[0], y, m[1], w, h, d, { color: col, ry: f.ry }); };
    const nb = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= nb; i++) bx(i * L / nb, (0.5 + gl) / 2, 0.1, gl - 0.5, 0.1, 0xc9ced2); // 玻璃直框
    bx(L / 2, 2.55, L, 0.07, 0.08, 0xc9ced2);
    const np = Math.floor(L / 3.2); for (let i = 1; i < np; i++) bx(i * L / np, (gl + 0.55 + top + 0.7) / 2, 0.03, top + 0.1 - gl, 0.02, 0xbfc4c6); // 壁板接縫
    bx(L / 2, top + 0.74, L, 0.12, 0.3, 0x8d9498);
    if (wy - 1.35 - gl - 0.55 > 1.9) { bx(L / 2, wy - 1.36, L, 0.07, 0.07, 0x8d9498); bx(L / 2, wy - 0.6, L, 0.07, 0.07, 0x8d9498); const m = Math.floor(L / 1.6); for (let i = 1; i < m; i++) bx(i * L / m, wy - 0.98, 0.05, 0.72, 0.06, 0xaab2b6); } // 高窗的框
    for (let i = 0; i < Math.floor(L / 5); i++) { const u = 1 + H(i + 70) * (L - 2), h = 0.5 + H(i + 90) * 1.3; bx(u, top + 0.6 - h / 2, 0.07 + H(i + 95) * 0.16, h, 0.012, 0xc3c8c6); } // 屋簷往下流的水痕
    for (const u of [0.28, L - 0.28]) { const m = f.P(u, 0.12); c.vc.cyl(m[0], (top + 0.7) / 2, m[1], 0.07, 0.07, top + 0.7, 8, { color: 0x9aa1a4, caps: false }); for (const y of [1.2, 3.2, top - 0.4]) c.det.cyl(m[0], y, m[1], 0.095, 0.095, 0.08, 8, { color: 0x7c8488 }); } // 落水管
    const face = e.L >= 10 && Math.abs(f.nx * main.f.nx + f.nz * main.f.nz) > 0.9 && e.L >= main.L * 0.55; if (!face) continue;
    const sw = Math.min(13, L * 0.5), sh = Math.min(1.7, sw / 5), sy = Math.min(top + 0.1, gl + 0.9 + sh / 2), sp = f.P(L / 2, 0.26), bk = f.P(L / 2, 0.12);
    c.vc.box(bk[0], sy, bk[1], sw + 0.3, sh + 0.3, 0.24, { color: 0x1c3a3a, ry: f.ry }); c.sign(nm, sp[0], sy, sp[1], f.nx, f.nz, sw, sh, 'road');
    const ck = f.P(L / 2 + sw / 2 + 1.5, 0.12); if (L / 2 + sw / 2 + 2.6 < L) { // 大時鐘
      const ring = (r, o, col) => { const m = f.P(L / 2 + sw / 2 + 1.5, o); for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU, P = a => [m[0] + f.tx * Math.cos(a) * r, sy + Math.sin(a) * r, m[1] + f.tz * Math.cos(a) * r]; const N = [f.nx, 0, f.nz], mm = [m[0], sy, m[1]]; c.det.tri(mm, P(a0), P(a1), N, N, N, Batch.rgb(col)); c.det.tri(mm, P(a1), P(a0), N, N, N, Batch.rgb(col)); } };
      ring(0.85, 0.1, 0x2a3034); ring(0.74, 0.13, 0xf6f6f2); for (const [a, r, w] of [[2.1, 0.42, 0.08], [0.9, 0.6, 0.06]]) c.det.tube([ck[0] + f.nx * 0.05, sy, ck[1] + f.nz * 0.05], [ck[0] + f.nx * 0.05 + f.tx * Math.cos(a) * r, sy + Math.sin(a) * r, ck[1] + f.nz * 0.05 + f.tz * Math.cos(a) * r], w / 2, w / 2, 4, { color: 0x1a1a1a, round: false });
    }
    // 大門：中間三組玻璃門，上面突出來的雨庇和柱子
    const dw = Math.min(9, L * 0.4); for (let i = -1; i <= 1; i++) { bx(L / 2 + i * dw / 3, 1.45, dw / 3 - 0.25, 2.5, 0.06, 0x8fb8cc, 0.05); bx(L / 2 + i * dw / 3, 1.45, 0.06, 2.5, 0.1, 0xdfe3e6); }
    const free = o => { for (let u = L / 2 - dw / 2; u <= L / 2 + dw / 2; u += 1.5) { const m = f.P(u, o); if (W.onRoad(m[0], m[1]) || W.hitsSolid(m[0], m[1], 0.3)) return false; } return true; };
    let D = 0; for (let o = 1; o <= 3.2; o += 0.4) { if (!free(o)) break; D = o; } if (D < 1) continue;
    const cp = f.P(L / 2, D / 2); c.vc.box(cp[0], gl + 0.1, cp[1], dw + 2, 0.28, D, { color: 0xdfe3e4, ry: f.ry, bottom: true }); const ls = f.P(L / 2, D - 0.02); c.det.box(ls[0], gl + 0.1, ls[1], dw + 2.02, 0.16, 0.08, { color: 0x1f7a74, ry: f.ry });
    for (const s of [-1, 1]) if (D > 1.8) { const m = f.P(L / 2 + s * (dw / 2 + 0.5), D - 0.35); c.vc.cyl(m[0], gl / 2, m[1], 0.14, 0.14, gl, 10, { color: 0xb9bfc3 }); c.thin(m[0], m[1], 0.16, gl); }
    const li = f.P(L / 2, D / 2); c.GLOWB(li[0], gl - 0.06, li[1], dw, 0.05, 0.25, 0xfff2d8, f.ry); c.POOL(li[0], li[1], 4.5, 0.17, 0xffe9c0);
  }
  c.polyFlat(c.vc, p, top + 0.02, 0, 0x9aa0a2, 4);
};

/* 站前廣場：站房比較長的兩面，從牆往外鋪石板到馬路、鐵軌或別的房子為止（最多 34 公尺）。廣場裡不立圍牆、不堆空地的東西、不種行道樹（scenery.js、cityb.js 會問 LM.plaza） */
const PZ = {}, PID = ['tyStation', 'nlStation'];
function plazas(id) {
  const a = W.anchors[id]; if (!a) return []; if (PZ[id]) return PZ[id];
  const b = W.bldsNear(a.x, a.z, 130).find(q => LM.isStation(q)); if (!b) return []; // 那一區的檔案還沒下載好
  const p = b.p, n = p.length / 2, E = [], RL = window.ZHONGLI_MAP.rails || [], out = [];
  const rail = (x, z) => RL.some(r => { const q = r.p; for (let i = 0; i + 3 < q.length; i += 2) if (Math.min(q[i], q[i + 2]) < x + 4 && Math.max(q[i], q[i + 2]) > x - 4 && Math.min(q[i + 1], q[i + 3]) < z + 4 && Math.max(q[i + 1], q[i + 3]) > z - 4 && W.geo.near(x, z, q[i], q[i + 1], q[i + 2], q[i + 3])[3] < 16) return true; return false; });
  for (let k = 0; k < n; k++) { const j = (k + 1) % n, ax = p[2 * k], az = p[2 * k + 1], dx = p[2 * j] - ax, dz = p[2 * j + 1] - az, L = Math.hypot(dx, dz) || 1; let nx = dz / L, nz = -dx / L; if (W.geo.pip(p, ax + dx / 2 + nx * 0.4, az + dz / 2 + nz * 0.4)) { nx = -nx; nz = -nz; } E.push({ ax, az, tx: dx / L, tz: dz / L, nx, nz, L }); }
  const main = E.slice().sort((u, v) => v.L - u.L)[0];
  for (const e of E) { if (e.L < main.L * 0.55 || Math.abs(e.nx * main.nx + e.nz * main.nz) < 0.9) continue; let D = 0;
    for (let o = 1; o <= 34; o++) { let ok = true; for (let u = 1; u < e.L && ok; u += 3) { const x = e.ax + e.tx * u + e.nx * o, z = e.az + e.tz * u + e.nz * o; if (W.onRoad(x, z) || rail(x, z) || W.nearBld(x, z, 0.2) && o > 1) ok = false; } if (!ok) break; D = o; }
    if (D >= 6) out.push(Object.assign(e, { D })); }
  return PZ[id] = out;
}
LM.plazas = plazas;
const inPlaza = (e, x, z, m) => { const u = (x - e.ax) * e.tx + (z - e.az) * e.tz, o = (x - e.ax) * e.nx + (z - e.az) * e.nz; return u > -2 - m && u < e.L + 2 + m && o > -1 && o < e.D + m; };
LM.plaza = (x, z, m) => { for (const id of PID) { const a = W.anchors[id]; if (!a || (a.x - x) ** 2 + (a.z - z) ** 2 > 22500) continue; for (const e of plazas(id)) if (inPlaza(e, x, z, m || 0)) return true; } return false; };
function plazaDeco(c, e, nm) {
  const P = (u, o) => [e.ax + e.tx * u + e.nx * o, e.az + e.tz * u + e.nz * o], ry = Math.atan2(e.nx, e.nz), U = [P(-2, 0.1), P(e.L + 2, 0.1), P(e.L + 2, e.D), P(-2, e.D)], flip = W.geo.area([U[0][0], U[0][1], U[1][0], U[1][1], U[2][0], U[2][1]]) < 0, Q = flip ? U : U.slice().reverse();
  c.quadFlat(c.base, [].concat(...Q), 0.038, c.S.stone, 0xe4e0d8, 4); // 灰色石板（跟人行道的紅磚分得出來）
  for (const u of [e.L / 2 - 4.5, e.L / 2 + 4.5]) { const a = P(u - 0.2, 0.2), b = P(u + 0.2, 0.2), d = P(u + 0.2, e.D - 0.2), f = P(u - 0.2, e.D - 0.2), q = [a, b, d, f]; c.quadFlat(c.base, [].concat(...(flip ? q : q.slice().reverse())), 0.042, c.S.concrete, 0xf2c230, 2); } // 通到門口的黃色導盲磚
  const ok = (x, z, r) => !W.onRoad(x, z) && !W.hitsSolid(x, z, r), G1 = [0x3f7d35, 0x4a8a3c, 0x55963f];
  for (let u = 3; u <= e.L - 3; u += 8) { if (Math.abs(u - e.L / 2) < 7) continue; const m = P(u, e.D - 1.6); if (!ok(m[0], m[1], 1.3)) continue; // 靠外側一排花台
    if (W.busStops.some(s => Math.hypot(s.x - m[0], s.z - m[1]) < 5.2)) continue; // 公車亭的位置讓開
    c.vc.box(m[0], 0.26, m[1], 3, 0.52, 1.1, { color: 0xb9b3a6, ry }); c.vc.box(m[0], 0.55, m[1], 3.16, 0.08, 1.26, { color: 0xd6d1c6, ry }); for (let k = -1; k <= 1; k++) { const g = P(u + k * 0.95, e.D - 1.6); c.vc.ell(g[0], 0.82, g[1], 0.55, 0.38, 0.46, { color: G1[(k + 4) % 3], color2: G.models.shade(G1[(k + 4) % 3], 0.9), w: 10, h: 6 }); for (let j = 0; j < 9; j++) { const a = j * 2.4 + u + k, t = 0.35 + (j % 3) * 0.28, s = Math.sin(t) * 1.02, h = P(u + k * 0.95 + Math.cos(a) * s * 0.55, e.D - 1.6 + Math.sin(a) * s * 0.46); c.det.ell(h[0], 0.82 + Math.cos(t) * 0.39, h[1], 0.06, 0.045, 0.06, { color: [0xe84a7a, 0xf4d03f, 0xffffff][(j + k + 3) % 3], w: 5, h: 2 }); } } // 小花開在樹叢表面
    const a = P(u - 1.5, e.D - 2.2), b = P(u + 1.5, e.D - 2.2), d = P(u + 1.5, e.D - 1), f = P(u - 1.5, e.D - 1); W.addPoly([...a, ...b, ...d, ...f], 0.9, c.T); }
  if (e.D > 9) for (const s of [-1, 1]) { const u = e.L / 2 + s * Math.min(12, e.L / 2 - 3), o = e.D * 0.5, m = P(u, o); if (ok(m[0], m[1], 1.1)) { // 長椅
      c.vc.box(m[0], 0.44, m[1], 2.2, 0.08, 0.5, { color: 0xa8734a, ry }); const bk = P(u, o - 0.26); c.vc.box(bk[0], 0.74, bk[1], 2.2, 0.36, 0.06, { color: 0xa8734a, ry }); for (const k of [-0.9, 0.9]) { const g = P(u + k, o); c.det.box(g[0], 0.21, g[1], 0.08, 0.42, 0.46, { color: 0x3a3f44, ry }); } const a = P(u - 1.1, o - 0.3), b = P(u + 1.1, o - 0.3), d = P(u + 1.1, o + 0.25), f = P(u - 1.1, o + 0.25); W.addPoly([...a, ...b, ...d, ...f], 0.5, c.T); }
    const l = P(u + s * 3, o); if (ok(l[0], l[1], 0.3)) { c.vc.cyl(l[0], 2.3, l[1], 0.07, 0.09, 4.6, 8, { color: 0x3a4046 }); c.vc.cyl(l[0], 4.75, l[1], 0.32, 0.2, 0.14, 10, { color: 0x3a4046 }); c.GLOWB(l[0], 4.62, l[1], 0.34, 0.1, 0.34, 0xfff0cc); c.POOL(l[0], l[1], 6, 0.05, 0xffe6b8); c.thin(l[0], l[1], 0.12, 4.6); } }
  // 站前的生活感：飲料機、垃圾桶、站區導覽牌、兩端的樹、牆邊停的機車
  const bx = (u, o, y, w, h, d, col) => { const m = P(u, o); c.vc.box(m[0], y, m[1], w, h, d, { color: col, ry }); }, db = (u, o, y, w, h, d, col) => { const m = P(u, o); c.det.box(m[0], y, m[1], w, h, d, { color: col, ry }); };
  const block = (u, o, w, d, h) => W.addPoly([...P(u - w / 2, o - d / 2), ...P(u + w / 2, o - d / 2), ...P(u + w / 2, o + d / 2), ...P(u - w / 2, o + d / 2)], h, c.T);
  if (e.L > 20) {
    const v0 = e.L / 2 + Math.min(9, e.L * 0.4) / 2 + 2.6; for (let k = 0; k < 2; k++) { const u = v0 + k * 1.12, m = P(u, 0.55); if (u > e.L - 1.2 || !ok(m[0], m[1], 0.1) && W.onRoad(m[0], m[1])) continue; const body = [0x2b6fb3, 0xd8dde0][k]; // 飲料機
      bx(u, 0.55, 0.96, 1.02, 1.84, 0.74, body); db(u - 0.1, 0.93, 1.3, 0.72, 0.98, 0.02, 0xeef4f6); for (let r = 0; r < 3; r++) for (let q = 0; q < 6; q++) db(u - 0.38 + q * 0.112, 0.955, 1.02 + r * 0.31, 0.066, 0.2, 0.05, [0xd64541, 0x2e9e5b, 0xf0b429, 0x3a6fc4, 0xf3f1ea, 0x8a4fa8][(q * 5 + r * 3 + k) % 6]); db(u + 0.39, 0.93, 1.3, 0.14, 0.5, 0.03, 0x23282c); db(u, 0.93, 0.42, 0.74, 0.2, 0.03, 0x16191c); block(u, 0.55, 1.02, 0.74, 1.9); const g = P(u - 0.1, 0.97); c.GLOWB(g[0], 1.83, g[1], 0.74, 0.05, 0.04, 0xf4fbff, ry); }
    for (let k = 0; k < 2; k++) { const u = e.L / 2 - Math.min(9, e.L * 0.4) / 2 - 1.8 - k * 0.62, m = P(u, 0.5); if (u < 0.6) continue; c.vc.cyl(m[0], 0.46, m[1], 0.22, 0.25, 0.84, 10, { color: [0x3f7d4a, 0x5c6369][k] }); c.vc.cyl(m[0], 0.9, m[1], 0.27, 0.2, 0.07, 10, { color: 0x2c3135 }); c.thin(m[0], m[1], 0.22, 0.95); } // 回收桶、垃圾桶
    { const u = Math.max(3, e.L / 2 - 8.5), o = Math.min(e.D * 0.42, 5), m = P(u, o); if (ok(m[0], m[1], 1)) { for (const s of [-0.8, 0.8]) bx(u + s, o, 1.05, 0.08, 2.1, 0.08, 0x4a5157); bx(u, o, 1.42, 1.6, 1.16, 0.07, 0xeef0ea); for (const s of [1, -1]) { db(u, o + s * 0.045, 1.3, 1.4, 0.72, 0.01, 0xcfe0c4); for (const [a, y, w, h, col] of [[0, 1.33, 1.36, 0.05, 0xffffff], [-0.3, 1.3, 0.05, 0.7, 0xffffff], [0.35, 1.3, 0.05, 0.7, 0xffffff], [0, 1.14, 1.36, 0.035, 0xe28a2b], [-0.5, 1.5, 0.2, 0.14, 0xb9c6d2], [0.1, 1.48, 0.26, 0.16, 0xd8c9b0], [0.08, 1.23, 0.1, 0.1, 0xd64541]]) db(u + a, o + s * 0.053, y, w, h, 0.012, col); const g = P(u, o + s * 0.06); c.sign('站區導覽', g[0], 1.83, g[1], e.nx * s, e.nz * s, 1.36, 0.26, 'road'); } block(u, o, 1.7, 0.16, 2.1); } }
    for (const u of [0.4, e.L - 0.4]) { const o = e.D * 0.62, m = P(u, o); if (!ok(m[0], m[1], 1.2) || W.busStops.some(s => Math.hypot(s.x - m[0], s.z - m[1]) < 5)) continue; c.vc.cyl(m[0], 0.24, m[1], 0.95, 0.95, 0.46, 14, { color: 0xbdb7aa }); c.vc.cyl(m[0], 0.49, m[1], 1.02, 1.02, 0.07, 14, { color: 0xd6d1c6 }); c.det.cyl(m[0], 0.535, m[1], 0.84, 0.84, 0.02, 12, { color: 0x4a3626 }); ownTree = true; c.tree(m[0], m[1], 0.72); ownTree = false; c.thin(m[0], m[1], 0.8, 0.6); } // 圓花台裡的樹
    for (let q = 0; q < 6; q++) { const m = P(1 + q * 0.95, 1.5); if (1 + q * 0.95 > e.L / 2 - 8 || !ok(m[0], m[1], 0.3)) break; c.T.parkScooters.push({ x: m[0], z: m[1], yaw: Math.atan2(e.nx, e.nz) }); }
  }
  { const m = P(e.L / 2 + Math.min(8, e.L / 2 - 2), e.D - 1.2); if (ok(m[0], m[1], 0.3) && !W.busStops.some(s => Math.hypot(s.x - m[0], s.z - m[1]) < 3.4)) { c.vc.cyl(m[0], 1.4, m[1], 0.05, 0.05, 2.8, 6, { color: 0x8a8f96 }); c.vc.box(m[0], 2.45, m[1], 1.7, 0.52, 0.08, { color: 0xf2b90f, ry }); for (const s of [-1, 1]) c.sign('計程車招呼站', m[0] + e.nx * 0.05 * s, 2.45, m[1] + e.nz * 0.05 * s, e.nx * s, e.nz * s, 1.6, 0.42, 'road'); c.thin(m[0], m[1], 0.1, 2.8); } }
}

/* 站房正門前面不種行道樹（會擋住站名） */
let ownTree = false; /* 廣場自己種的樹 */
LM.noTree = (x, z) => !ownTree && (['tyStation', 'nlStation'].some(id => { const a = W.anchors[id]; return a && (a.x - x) ** 2 + (a.z - z) ** 2 < 42 * 42; }) || LM.plaza(x, z, 1));

/* ---------- 2. 名牌石 ---------- */
const STONES = { ltPond: '龍潭大池', ltDam: '石門大草坪', bdPond: '八德埤塘公園', tyTiger: '虎頭山公園', nlPark: '自強公園', nlCulture: '內壢文化公園', pzPark: '新勢公園', pzYunnan: '雲南文化公園', tyArt: '藝文特區', tyGov: '桃園市政府', ltHakka: '客家文化館', nlYzu: '元智大學', nlHigh: '內壢高中', bdArmy: '國防大學', bdOffice: '八德區公所', ltOffice: '龍潭區公所', pzOffice: '平鎮區公所' }, NICE = { 5: 1, 6: 1, 11: 1, 12: 1, 10: 1, 17: 1 };
LM.stones = {};
function stoneSpot(a) { // 路邊附近、不擋路、不貼著房子、不被公車亭擋住；公園的草地優先
  const stops = W.busStops.filter(b => Math.hypot(b.x - a.cx, b.z - a.cz) < 60);
  for (const nice of [true, false]) for (let r = 4; r < (nice ? 34 : 18); r += 1.5) for (let k = 0; k < 24; k++) {
    const t = k / 24 * TAU, x = a.cx + Math.cos(t) * r, z = a.cz + Math.sin(t) * r, l = W.landAt(x, z); if (nice && !(l && NICE[l.t])) continue;
    let ok = !stops.some(b => Math.hypot(b.x - x, b.z - z) < 8); for (let q = 0; q < 8 && ok; q++) { const u = x + Math.cos(q * TAU / 8) * 2.3, v = z + Math.sin(q * TAU / 8) * 2.3; if (W.roadPush(u, v, 0.4) || W.hitsSolid(u, v, 0.4) || (W.waterBlock && W.waterBlock(u, v, 1))) ok = false; }
    if (ok) return { x, z, yaw: Math.atan2(a.cx - x, a.cz - z) };
  }
  return null;
}
function stone(c, id) {
  const a = W.anchors[id], q = stoneSpot(a); LM.stones[id] = q; if (!q) return;
  const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), tx = fz, tz = -fx, ry = q.yaw, P = (u, o) => [q.x + tx * u + fx * o, q.z + tz * u + fz * o], H = k => W.hash(Math.round(q.x * 3) + k, Math.round(q.z) + k * 7);
  c.vc.box(q.x, 0.16, q.z, 4.1, 0.32, 1.5, { color: 0x9b968c, ry });
  { const O = [[-1.75, 0.3], [-1.92, 0.75], [-1.78, 1.35], [-1.5, 1.8], [-1.02, 1.98], [-0.45, 2.3], [0.2, 2.42], [0.72, 2.2], [1.12, 2.06], [1.6, 1.72], [1.86, 1.15], [1.94, 0.7], [1.78, 0.3]].map(([x, y], i) => [x + (H(i + 50) - 0.5) * 0.14, y + (i && i < 12 ? (H(i + 70) - 0.5) * 0.16 : 0)]), N = O.length, C = [0x8d8a83, 0x85827b, 0x95928a, 0x7d7a73], T3 = (A, B2, D2, col) => { let nx = (B2[1] - A[1]) * (D2[2] - A[2]) - (B2[2] - A[2]) * (D2[1] - A[1]), ny = (B2[2] - A[2]) * (D2[0] - A[0]) - (B2[0] - A[0]) * (D2[2] - A[2]), nz = (B2[0] - A[0]) * (D2[1] - A[1]) - (B2[1] - A[1]) * (D2[0] - A[0]); const l = Math.hypot(nx, ny, nz) || 1, n = [nx / l, ny / l, nz / l]; c.vc.tri(A, B2, D2, n, n, n, Batch.rgb(col)); };
    const V = (x, y, o) => { const m = P(x, o); return [m[0], y, m[1]]; }, inn = ([x, y]) => [x * 0.86, 0.3 + (y - 0.3) * 0.87]; // 一整塊不規則的石頭：前後兩面平的好刻字，邊緣一圈斜切面
    for (const s of [1, -1]) { const F = (a, b, d, col) => s > 0 ? T3(a, b, d, col) : T3(a, d, b, col), z0 = s * 0.2, z1 = s * 0.31, mid = V(0, 1.15, z1); for (let i = 0; i < N - 1; i++) { const a = O[i], b = O[i + 1], ia = inn(a), ib = inn(b), A = V(a[0], a[1], z0), B2 = V(b[0], b[1], z0), IA = V(ia[0], ia[1], z1), IB = V(ib[0], ib[1], z1); F(mid, IB, IA, 0x8f8c85); F(IA, IB, B2, C[i % 4]); F(IA, B2, A, C[(i + 1) % 4]); } { const a = inn(O[0]), b = inn(O[N - 1]); F(mid, V(a[0], a[1], z1), V(b[0], b[1], z1), 0x8f8c85); } }
    for (let i = 0; i < N - 1; i++) { const a = O[i], b = O[i + 1], A = V(a[0], a[1], 0.2), B2 = V(b[0], b[1], 0.2), A2 = V(a[0], a[1], -0.2), D2 = V(b[0], b[1], -0.2); T3(A, B2, D2, C[(i + 2) % 4]); T3(A, D2, A2, C[(i + 2) % 4]); }
    for (const [u, o, r, k] of [[-1.35, 0.5, 0.26, 0], [1.5, 0.46, 0.22, 2], [1.2, -0.5, 0.24, 1]]) { const m = P(u, o); c.vc.ell(m[0], 0.36, m[1], r * 1.3, r, r, { color: C[k], color2: C[k + 1], w: 6, h: 4 }); } } // 腳邊幾顆小石頭
  for (const s of [1, -1]) { const m = P(0, s * 0.33); c.sign(STONES[id], m[0], 1.15, m[1], fx * s, fz * s, 2.5, 0.625, 'plaque'); }
  const col = [0xe84a7a, 0xf4d03f, 0xffffff, 0xe67e22, 0xc070d0]; for (let k = 0; k < 22; k++) { const u = -1.9 + k * 0.18, m = P(u, (k % 2 ? 0.95 : -0.95) + (H(k) - 0.5) * 0.2); c.det.ell(m[0], 0.16, m[1], 0.2, 0.22, 0.2, { color: k % 3 ? 0x4a8a3c : 0x3f7a34, w: 6, h: 4 }); for (let j = 0; j < 3; j++) { const a = H(k * 3 + j) * TAU; c.det.ell(m[0] + Math.cos(a) * 0.09, 0.35 + j * 0.02, m[1] + Math.sin(a) * 0.09, 0.055, 0.04, 0.055, { color: col[k % 5], w: 5, h: 3 }); } } // 花貼在葉子上，不會浮在空中
  W.addPoly([...P(-1.95, -0.5), ...P(1.95, -0.5), ...P(1.95, 0.5), ...P(-1.95, 0.5)], 2.0, c.T);
}

/* ---------- 3. 龍潭大池的橋 ---------- */
const bridges = []; R.forEach(r => { if (!r.b || r.c < 10 || r.n < 0 || r.kit) return; const nm = W.name(r.n), L = r.len[r.len.length - 1]; if (/吊橋/.test(nm) && L > 60) bridges.push({ r, L, k: 'sus' }); else if (/滿月橋/.test(nm)) bridges.push({ r, L, k: 'moon' }); });
const at = (r, s) => { const p = r.p; let i = 0; while (i < r.len.length - 2 && r.len[i + 1] < s) i++; const l = r.len[i + 1] - r.len[i] || 1, t = (s - r.len[i]) / l, dx = (p[2 * i + 2] - p[2 * i]) / l, dz = (p[2 * i + 3] - p[2 * i + 1]) / l; return { x: p[2 * i] + dx * l * t, z: p[2 * i + 1] + dz * l * t, dx, dz }; };
for (const b of bridges) { b.bb = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < b.r.p.length; i += 2) { b.bb[0] = Math.min(b.bb[0], b.r.p[i]); b.bb[1] = Math.min(b.bb[1], b.r.p[i + 1]); b.bb[2] = Math.max(b.bb[2], b.r.p[i]); b.bb[3] = Math.max(b.bb[3], b.r.p[i + 1]); } }
LM.bridges = bridges;
const LED = [0xff5a5a, 0xffb03a, 0xfff06a, 0x6aff8a, 0x5ac8ff, 0xb07aff];
function suspension(c, b) {
  const { r, L } = b, hw = r.w / 2 + 0.55, s0 = L * 0.12, s1 = L * 0.88, Ht = 15, low = 2.2, gy = q => Math.max(0, W.groundY(q.x, q.z));
  for (const s of [s0, s1]) { const q = at(r, s); if (!inTile(c, q.x, q.z)) continue; const y0 = gy(q), ry = Math.atan2(q.dx, q.dz); // 橋塔：兩根柱子、三道橫梁
    for (const e of [-1, 1]) { const x = q.x - q.dz * e * hw, z = q.z + q.dx * e * hw; c.vc.box(x, y0 + Ht / 2 - 1, z, 0.55, Ht + 2, 0.7, { color: 0xc23b2a, ry }); c.vc.box(x, y0 + 0.2, z, 1.0, 1.6, 1.2, { color: 0xb8b4aa, ry }); c.vc.ell(x, y0 + Ht + 0.15, z, 0.4, 0.35, 0.4, { color: 0xe8c45a, w: 8, h: 6 }); W.addCollider(x - 0.4, z - 0.4, x + 0.4, z + 0.4, Ht, false, c.T); }
    for (const [y, h] of [[4.2, 0.5], [9.2, 0.45], [Ht - 0.6, 0.6]]) c.vc.box(q.x, y0 + y, q.z, hw * 2, h, 0.5, { color: 0xc23b2a, ry });
    for (const e of [-1, 1]) c.sign('光雕吊橋', q.x + q.dx * e * 0.27, y0 + 4.2, q.z + q.dz * e * 0.27, q.dx * e, q.dz * e, hw * 1.5, 0.42, 'plaque');
  }
  const N = Math.round(L / 3.2), cy = s => { if (s < s0) return 0.9 + (Ht - 0.9) * Math.pow(s / s0, 1.15); if (s > s1) return 0.9 + (Ht - 0.9) * Math.pow((L - s) / (L - s1), 1.15); const t = (s - s0) / (s1 - s0); return low + (Ht - low) * Math.pow(2 * t - 1, 2); };
  for (let i = 0; i < N; i++) { const a = at(r, i * L / N), d = at(r, (i + 1) * L / N), ya = gy(a) + cy(i * L / N), yb = gy(d) + cy((i + 1) * L / N), mx = (a.x + d.x) / 2, mz = (a.z + d.z) / 2; if (!inTile(c, mx, mz)) continue;
    for (const e of [-1, 1]) { const A = [a.x - a.dz * e * hw, ya, a.z + a.dx * e * hw], B = [d.x - d.dz * e * hw, yb, d.z + d.dx * e * hw]; c.vc.tube(A, B, 0.085, 0.085, 5, { color: 0xd8d4c8, round: false }); // 主纜
      if (ya - gy(a) > 1.2) c.det.tube([A[0], gy(a) + 0.1, A[2]], A, 0.022, 0.022, 3, { color: 0xb8b8b4, round: false }); // 吊索
      c.GLOWB(A[0], ya + 0.14, A[2], 0.16, 0.16, 0.16, LED[(i + (e > 0 ? 3 : 0)) % LED.length]); }
    if (i % 3 === 0) c.POOL(mx, mz, 2.6, gy(a) + 0.1, LED[(i / 3 | 0) % LED.length]);
  }
}
function moon(c, b) {
  const q = at(b.r, b.L / 2); if (!inTile(c, q.x, q.z)) return; const y = Math.max(0, W.groundY(q.x, q.z)), rx = -q.dz, rz = q.dx, Rr = 4.4, cy = y + 2.6;
  for (const o of [-0.35, 0.35]) for (let i = 0; i < 36; i++) { const P = a => [q.x + rx * Math.cos(a) * Rr + q.dx * o, cy + Math.sin(a) * Rr, q.z + rz * Math.cos(a) * Rr + q.dz * o]; c.vc.tube(P(i / 36 * TAU), P((i + 1) / 36 * TAU), 0.2, 0.2, 6, { color: 0xf2efe6 }); }
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, x = q.x + rx * Math.cos(a) * (Rr - 0.24), z = q.z + rz * Math.cos(a) * (Rr - 0.24); if (cy + Math.sin(a) * Rr > y + 0.2) c.GLOWB(x, cy + Math.sin(a) * (Rr - 0.24), z, 0.2, 0.2, 0.2, 0xfff0c0); }
  c.POOL(q.x, q.z, 5, y + 0.1, 0xfff0c0);
}

/* ---------- 4. 三坑老街 ---------- */
const OLD = []; R.forEach((r, i) => { if (r.n >= 0 && /^三坑老街$/.test(W.name(r.n)) && r.c <= 10) OLD.push({ r, i }); });
LM.oldTown = (x, z) => OLD.some(({ r }) => { const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) if (W.geo.near(x, z, p[i], p[i + 1], p[i + 2], p[i + 3])[3] < 400) return true; return false; });
LM.old = OLD.length; const oldTiles = new Set(); for (const o of OLD) for (let s = 0; s <= o.r.len[o.r.len.length - 1]; s += 8) { const q = at(o.r, s); oldTiles.add(W.key(Math.floor(q.x / TILE), Math.floor(q.z / TILE))); }
function oldStreet(c) {
  for (const { r } of OLD) { const L = r.len[r.len.length - 1], hw = r.w / 2;
    for (let s = 6; s < L - 3; s += 11) { const q = at(r, s); if (!inTile(c, q.x, q.z)) continue; const P = o => [q.x - q.dz * o, q.z + q.dx * o], wall = sd => { for (let o = hw; o < hw + 4.5; o += 0.5) { const m = P(o * sd); if (W.hitsSolid(m[0], m[1], 0.2)) return o; } return 0; }, a = wall(-1), d = wall(1); if (!a || !d) continue; // 兩邊都有房子才拉得起來
      const A = P(-a), B = P(d), n = 7; let pv = null; for (let k = 0; k <= n; k++) { const t = k / n, x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, y = 4.1 - Math.sin(t * Math.PI) * 0.45; if (pv) c.det.tube(pv, [x, y, z], 0.014, 0.014, 3, { color: 0x1a1a1a, round: false }); pv = [x, y, z]; if (k > 0 && k < n) { c.glow.pbr(0, 0, 0); c.glow.ell(x, y - 0.3, z, 0.2, 0.22, 0.2, { color: 0xff4a2a, w: 8, h: 6 }); c.det.cyl(x, y - 0.06, z, 0.09, 0.09, 0.05, 6, { color: 0xd4af37 }); c.det.cyl(x, y - 0.54, z, 0.09, 0.06, 0.06, 6, { color: 0xd4af37 }); } }
      c.POOL(q.x, q.z, 3.6, 0.14, 0xff9a6a); } }
  const a = W.anchors.ltOld; if (!a) return; let best = null, bd = 400; for (const { r } of OLD) for (let s = 1; s < r.len[r.len.length - 1]; s += 2) { const q = at(r, s), d = (q.x - a.cx) ** 2 + (q.z - a.cz) ** 2; if (d < bd) { bd = d; best = { q, hw: r.w / 2 }; } } if (!best || !inTile(c, best.q.x, best.q.z)) return;
  const q = best.q, o = best.hw + 0.55, ry = Math.atan2(q.dx, q.dz); LM.gate = { x: q.x, z: q.z, dx: q.dx, dz: q.dz }; // 木牌樓：跨在街上，車子過得去
  for (const s of [-1, 1]) { const x = q.x - q.dz * o * s, z = q.z + q.dx * o * s; if (W.hitsSolid(x, z, 0.2)) continue; c.vc.box(x, 2.5, z, 0.34, 5, 0.34, { color: 0x5a3622, ry }); c.vc.box(x, 0.25, z, 0.6, 0.5, 0.6, { color: 0x8d8a83, ry }); c.thin(x, z, 0.2, 5); }
  c.vc.box(q.x, 4.75, q.z, o * 2 + 1.2, 0.3, 0.3, { color: 0x5a3622, ry }); c.vc.box(q.x, 5.75, q.z, o * 2 + 0.5, 0.22, 0.26, { color: 0x5a3622, ry }); c.vc.box(q.x, 5.25, q.z, o * 1.5, 0.82, 0.14, { color: 0x3a2416, ry });
  for (const s of [-1, 1]) { c.vc.box(q.x + q.dx * 0.32 * s, 6.05, q.z + q.dz * 0.32 * s, o * 2 + 2, 0.1, 0.85, { color: 0x4a4e52, ry }); c.sign('三坑老街', q.x + q.dx * 0.09 * s, 5.25, q.z + q.dz * 0.09 * s, q.dx * s, q.dz * s, o * 1.4, 0.7, 'plaque'); }
}

/* 每一塊街景蓋到最後呼叫一次 */
LM.deco = function* (c) {
  for (const id of PID) { const a = W.anchors[id]; if (!a || (a.x - c.X0 - TILE / 2) ** 2 + (a.z - c.Z0 - TILE / 2) ** 2 > 130000) continue; for (const e of plazas(id)) { const x = e.ax + e.tx * e.L / 2 + e.nx * e.D / 2, z = e.az + e.tz * e.L / 2 + e.nz * e.D / 2; if (inTile(c, x, z)) { plazaDeco(c, e); yield 'mark'; } } }
  for (const id in STONES) { const a = W.anchors[id]; if (a && inTile(c, a.cx, a.cz)) { stone(c, id); yield 'mark'; } }
  for (const b of bridges) if (b.bb[2] > c.X0 - 20 && b.bb[0] < c.X1 + 20 && b.bb[3] > c.Z0 - 20 && b.bb[1] < c.Z1 + 20) { (b.k === 'sus' ? suspension : moon)(c, b); yield 'mark'; }
  if (oldTiles.has(c.K) && !(window.KITP && KITP.list.some(k => k.name === 'oldstreet'))) { oldStreet(c); yield 'mark'; }
};
})();
