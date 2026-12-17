'use strict';
/* 快艇的模型（原創造型，沒有真實廠牌）：深 V 船殼是一片一片斷面拉出來的連續曲面，加上擋風玻璃、儀表台、方向盤、桶椅、欄杆、雙船尾馬達、
   船頭遙控雙管機槍、船尾兩組雙聯導彈架、航行燈。
   座標：+z 船頭、+x 左舷、y＝0 是水線。最高點離水面約 1.3 公尺，河面到橋底是 1.45 公尺，過得了橋。
   Q＝1 電腦版、0 手機版（分段少、小零件省略）。只負責形狀，開船、水花、武器在 boat.js。 */
(function () {
const MD = G.models; if (!MD) return;
const BM = G.boatMdl = {};
const rgb = Batch.rgb, PI = Math.PI, TAU = PI * 2, lerp = (a, b, t) => a + (b - a) * t, cl = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const KP = { paint: [0.3, 0.2, 0], gloss: [0.14, 0.3, 0], gel: [0.24, 0.05, 0], matte: [0.62, 0.12, 0], gun: [0.44, 0.72, 0], chrome: [0.12, 0.95, 0], alu: [0.4, 0.8, 0], rubber: [0.94, 0, 0], leather: [0.62, 0, 0], cloth: [0.9, 0, 0], skid: [0.96, 0, 0], wood: [0.66, 0, 0], plastic: [0.5, 0, 0], lamp: [0.3, 0, 2.6], dim: [0.3, 0, 0.7], lens: [0.05, 0.9, 0] };
const pb = (b, k) => { const t = KP[k]; b.pbr(t[0], t[1], t[2]); return b; };
BM.KP = KP; BM.pb = pb;
/* 船身配色：上半、下半（水線以上）、飾條、坐墊、坐墊滾邊、甲板 */
const SCH = BM.schemes = [
  { top: 0x12293d, low: 0xe9ecec, acc: 0xff6a1f, pad: 0xe6dfd1, pad2: 0x1b2f42, deck: 0xdfe1de, name: '深藍' },
  { top: 0x8d1b1d, low: 0xf0eeea, acc: 0xf2c230, pad: 0xe9e2d6, pad2: 0x5c1517, deck: 0xe2e0da, name: '酒紅' },
  { top: 0x2c3a36, low: 0x9aa39c, acc: 0xd9b21c, pad: 0x3a3f3b, pad2: 0x1c201e, deck: 0x7d8680, name: '軍綠灰' },
  { top: 0x0f5c63, low: 0xf1f3f0, acc: 0xf4f4f0, pad: 0xdfe6e4, pad2: 0x0f3f45, deck: 0xe0e4e2, name: '湖水綠' },
];
const GUN = 0x3a3f43, GUN2 = 0x2a2e31, STEEL = 0x8c9297, CHR = 0xd6dade;

/* ================= 工具 ================= */
/* 曲面：自動判斷正反面（inn＝物體裡面的一個點，法線要背對它） */
function sf(b, rows, o, inn) {
  const i = (rows.length - 1) >> 1, j = (rows[0].length - 1) >> 1, a = rows[i][j], u = rows[i + 1][j], v = rows[i][j + 1], A = [u[0] - a[0], u[1] - a[1], u[2] - a[2]], B = [v[0] - a[0], v[1] - a[1], v[2] - a[2]];
  const n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], d = n[0] * (a[0] - inn[0]) + n[1] * (a[1] - inn[1]) + n[2] * (a[2] - inn[2]);
  b.surf(rows, Object.assign({}, o, { flip: d < 0 })); return b;
}
const pow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
/* 圓角方塊（超橢球）：e 越小越方 */
function rb(b, cx, cy, cz, hx, hy, hz, e, col, w, h, fn) {
  w = w || 20; h = h || 12; const rows = []; e = e || 0.35;
  for (let i = 0; i <= h; i++) { const t = -PI / 2 + PI * i / h, ct = pow(Math.cos(t), e), st = pow(Math.sin(t), e), r = []; for (let j = 0; j <= w; j++) { const p = TAU * j / w; let q = [cx + hx * ct * pow(Math.cos(p), e), cy + hy * st, cz + hz * ct * pow(Math.sin(p), e)]; if (fn) q = fn(q); r.push(q); } rows.push(r); }
  sf(b, rows, { color: col, wrap: true }, [cx, cy, cz]); return b;
}
/* 圓管沿著曲線（一整條連續的曲面，轉彎處不會有接縫） */
function pipe(b, pts, r, col, seg, close) {
  const n = pts.length, rows = [], S = seg || 8; let up = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const a = pts[close ? (i + n - 1) % n : Math.max(0, i - 1)], c = pts[close ? (i + 1) % n : Math.min(n - 1, i + 1)]; let d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let l = Math.hypot(...d) || 1; d = d.map(v => v / l);
    let k = up[0] * d[0] + up[1] * d[1] + up[2] * d[2]; let u = [up[0] - d[0] * k, up[1] - d[1] * k, up[2] - d[2] * k]; l = Math.hypot(...u); if (l < 0.02) { u = Math.abs(d[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1]; k = u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; u = [u[0] - d[0] * k, u[1] - d[1] * k, u[2] - d[2] * k]; l = Math.hypot(...u); } u = u.map(v => v / l); up = u;
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], R = typeof r === 'function' ? r(i / (n - 1)) : r, row = [];
    for (let j = 0; j <= S; j++) { const t = TAU * j / S, c0 = Math.cos(t), s0 = Math.sin(t); row.push([0, 1, 2].map(m => pts[i][m] + (u[m] * c0 + w[m] * s0) * R)); } rows.push(row);
  }
  if (close) rows.push(rows[0]);
  const m = rows.length >> 1, c = pts[Math.min(n - 1, (rows.length - 1) >> 1)];
  sf(b, rows, { color: col, wrap: true }, c);
  if (!close) { const R0 = typeof r === 'function' ? r(0) : r, R1 = typeof r === 'function' ? r(1) : r; b.ell(...pts[0], R0, R0, R0, { color: col, w: S, h: 5 }); b.ell(...pts[n - 1], R1, R1, R1, { color: col, w: S, h: 5 }); }
  return b;
}
/* 扁的翼面（馬達腳、螺旋槳、尾鰭） */
function foil(b, a, q, c0, c1, t0, t1, cd, td, col, n) {
  const rows = [], NN = n || 1, K = 12, c = [0, 0, 0];
  for (let i = 0; i <= NN; i++) { const u = i / NN, ch = lerp(c0, c1, u), th = lerp(t0, t1, u), r = []; for (let j = 0; j <= K; j++) { const g = j / K * TAU, x = Math.cos(g) * ch / 2, y = Math.sin(g) * th / 2 * (0.75 + 0.25 * Math.cos(g)); r.push([0, 1, 2].map(m => lerp(a[m], q[m], u) + cd[m] * x + td[m] * y)); } rows.push(r); }
  const im = (rows.length - 1) >> 1, um = im / NN; for (let m = 0; m < 3; m++) c[m] = lerp(a[m], q[m], um); sf(b, rows, { color: col, wrap: true }, c);
  const dir = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], cp = (r, nn) => { const l = Math.hypot(...nn); nn = nn.map(v => v / l); const m = [0, 1, 2].map(k => r.slice(0, K).reduce((s, p) => s + p[k], 0) / K); for (let j = 0; j < K; j++) b.fan3(m, r[j], r[j + 1], nn, rgb(col)); }; cp(rows[NN], dir); cp(rows[0], dir.map(v => -v));
}
/* 車削：pr=[[沿軸距離, 半徑]…]，ax 'z'｜'y'；in＝true 是看裡面那一面 */
function lathe(b, ax, o, pr, col, seg, inside) {
  const S = seg || 20, rows = pr.map(q => { const r = []; for (let j = 0; j <= S; j++) { const t = TAU * j / S, c = Math.cos(t) * q[1], s = Math.sin(t) * q[1]; r.push(ax === 'z' ? [o[0] + c, o[1] + s, o[2] + q[0]] : [o[0] + c, o[1] + q[0], o[2] + s]); } return r; });
  // 沿輪廓由後往前走：外表面的法線在輪廓行進方向的外側（ax 'z'：di × dj 往內，所以要翻；'y' 相反）
  b.surf(rows, { color: col, wrap: true, flip: (ax === 'z') !== !!inside }); return b;
}
Object.assign(BM, { sf, rb, pipe, foil, lathe });

/* ================= 船殼的線型 ================= */
const ZA = -3.1, ZF = 3.78, LZ = ZF - ZA, zOf = t => ZA + LZ * t, tOf = z => (z - ZA) / LZ;
const beam = t => { const a = lerp(1.03, 1.15, sm(0, 0.48, t)); if (t <= 0.46) return a; const k = (t - 0.46) / 0.54; return Math.max(0, a * Math.pow(1 - Math.pow(k, 2.35), 0.72)); };
const sheer = t => 0.46 + 0.05 * t + 0.3 * Math.pow(t, 2.3);
const keel = t => t < 0.5 ? -0.46 + 0.02 * t : -0.45 + 1.06 * Math.pow((t - 0.5) / 0.5, 2.35);
const chX = t => beam(t) * lerp(0.9, 0.5, sm(0.4, 1.0, t)) * (1 - 0.1 * sm(0.8, 1, t));
const chY = t => { const y = -0.11 + 0.07 * t + 0.6 * Math.pow(Math.max(0, (t - 0.42) / 0.58), 1.9); return Math.min(y, sheer(t) - 0.12); };
/* 船底（龍骨→折角）：s 0…1 */
const botP = (t, s, sd) => { const X = chX(t), y0 = keel(t), y1 = Math.max(chY(t), y0 + 0.02); return [sd * X * s, lerp(y0, y1, s) - 0.03 * Math.sin(s * PI) * (1 - sm(0.5, 0.95, t)), zOf(t)]; };
/* 船側（折角→舷緣）：船頭往外張（凹面），船尾微微內收；off＝往外浮多少（貼花用） */
function topP(t, s, sd, off) {
  const X0 = chX(t) + 0.035 * (1 - sm(0.9, 1, t)), B = beam(t), y0 = Math.max(chY(t), keel(t) + 0.02), y1 = sheer(t), fl = 1 + 1.15 * sm(0.45, 0.9, t), bul = 0.022 * Math.sin(s * PI) * (1 - sm(0.2, 0.6, t));
  const x = X0 + (B - X0) * Math.pow(s, fl) + bul; const p = [sd * x, lerp(y0, y1, s), zOf(t)];
  if (off) { const e = 1e-3, a = topP(Math.min(1, t + e), s, sd), c = topP(Math.max(0, t - e), s, sd), d = topP(t, Math.min(1, s + e), sd), f = topP(t, Math.max(0, s - e), sd), u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [d[0] - f[0], d[1] - f[1], d[2] - f[2]]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, g = n[0] * sd < 0 ? -1 : 1; return [p[0] + n[0] / l * g * off, p[1] + n[1] / l * g * off, p[2] + n[2] / l * g * off]; }
  return p;
}
const stations = Q => { const o = [], n = Q ? 54 : 26; for (let i = 0; i <= n; i++) { const u = i / n; o.push(u < 0.5 ? u * 1.06 : 0.53 + 0.4699 * (1 - Math.pow(1 - (u - 0.5) * 2, 1.45))); } return o; };
const deckY = (t, x) => { const B = Math.max(0.05, beam(t) - 0.08); return sheer(t) + 0.045 + 0.075 * (1 - Math.min(1, (x / B) * (x / B))) * sm(0.45, 0.62, t); };
Object.assign(BM, { beam, sheer, keel, topP, zOf, tOf, ZA, ZF, deckY });

/* 駕駛艙開口：圓角長方形 */
const CK = { z0: -1.58, z1: 0.98, w: 0.82, r: 0.3, sole: -0.17, in: 0.21 }; BM.CK = CK;
const ckW = z => { const d = Math.min(z - CK.z0, CK.z1 - z); return d >= CK.r ? CK.w : CK.w - CK.r + Math.sqrt(Math.max(0, CK.r * CK.r - (CK.r - d) * (CK.r - d))); };
const ckZ = n => { const o = [], a = [0, 0.02, 0.06, 0.12, 0.2, 0.3]; for (const d of a) o.push(CK.z0 + d); const z0 = CK.z0 + 0.3, z1 = CK.z1 - 0.3; for (let i = 1; i < n; i++) o.push(lerp(z0, z1, i / n)); for (const d of a.slice().reverse()) o.push(CK.z1 - d); return o; };
function ckLoop(n, k) { const o = [], A = CK.r, W0 = CK.w - A, zm0 = CK.z0 + A, zm1 = CK.z1 - A, c = (cx, cz, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + PI / 2 * i / n; o.push([cx + Math.cos(a) * (A + k), cz + Math.sin(a) * (A + k)]); } }; c(W0, zm1, 0); c(-W0, zm1, PI / 2); c(-W0, zm0, PI); c(W0, zm0, PI * 1.5); return o; }

/* ================= 船殼＋甲板＋駕駛艙 ================= */
const HX = -0.42; BM.HX = HX; // 駕駛座在右舷
const WH = BM.WH = { x: HX, y: 0.52, z: 0.4, r: 0.172, tilt: 0.62 }; // 方向盤：中心、半徑、往上仰
function hull(b, o) {
  const Q = o.Q, sch = SCH[o.s || 0], C = o.wreck ? (c => { const r = rgb(c), l = 0.3 * r[0] + 0.5 * r[1] + 0.2 * r[2]; return l > 0.3 ? 0x3b3834 : l > 0.08 ? 0x262422 : 0x171615; }) : (c => c), T = stations(Q), sg = n => Q ? n : Math.max(5, Math.round(n * 0.6)), IN = [0, 0.1, 0.4];
  const mk = (f, n) => T.map(t => { const r = []; for (let j = 0; j <= n; j++) r.push(f(t, j / n)); return r; });
  for (const s of [1, -1]) {
    pb(b, 'matte'); sf(b, mk((t, u) => botP(t, u, s), sg(8)), { color: C(0x23282c) }, IN);                     // 船底：防污漆
    pb(b, 'gel'); sf(b, T.map(t => [botP(t, 1, s), topP(t, 0, s)]), { color: C(0xcfd3d2) }, [0, 2, 0]);           // 折角的小平面
    const n = sg(14); pb(b, 'gel'); sf(b, mk((t, u) => topP(t, u, s), n), { color: (i, j) => C((j + 0.5) / n < 0.36 ? sch.low : sch.top), pbrFn: (i, j) => (o.wreck ? KP.cloth : (j + 0.5) / n < 0.36 ? KP.gel : KP.gloss) }, IN);
    // 飾條：沿著船側往船頭掃上去的兩道
    const strip = (t0, t1, f0, f1, col, k) => { const rows = []; const N = Q ? 40 : 18; for (let i = 0; i <= N; i++) { const t = lerp(t0, t1, i / N), a = f0(t), c = f1(t); rows.push([0, 0.5, 1].map(q => topP(t, lerp(a, c, q), s, 0.004))); } pb(b, k || 'gloss'); sf(b, rows, { color: C(col) }, IN); };
    strip(0.0, 0.965, () => 0.335, () => 0.385, sch.acc);
    strip(0.02, 0.9, t => 0.43 + 0.16 * Math.pow(t, 1.6), t => 0.455 + 0.24 * Math.pow(t, 1.5) * (1 - 0.55 * t), sch.low);
    if (Q) strip(0.0, 0.955, () => 0.0, () => 0.06, 0x2a2f33, 'plastic');                                          // 水線帶
    // 導流條（船底兩道，截面是三角形）
    if (Q) for (const u of [0.4, 0.72]) { const rows = T.filter(t => t < 0.86).map(t => { const p = botP(t, u, s), q = botP(t, Math.min(1, u + 0.055), s); return [p, [q[0], p[1] - 0.005, q[2]], q]; }); pb(b, 'matte'); sf(b, rows, { color: C(0x30363a) }, [0, 1, 0]); }
    // 護舷橡膠條＋不鏽鋼飾條
    pb(b, 'rubber'); sf(b, T.map(t => { const B = beam(t), y = sheer(t), r = []; for (let j = 0; j <= 5; j++) { const a = -PI / 2 + PI * j / 5; r.push([s * (B + Math.cos(a) * 0.028), y - 0.028 + Math.sin(a) * 0.03, zOf(t) + Math.cos(a) * 0.028 * sm(0.9, 1, t)]); } return r; }), { color: 0x141617 }, IN);
    if (Q) { pb(b, 'chrome'); sf(b, T.map(t => { const B = beam(t) + 0.028, y = sheer(t) - 0.028, r = []; for (let j = 0; j <= 4; j++) { const a = -PI / 2 + PI * j / 4; r.push([s * (B + Math.cos(a) * 0.007), y + Math.sin(a) * 0.009, zOf(t) + 0.03 * sm(0.9, 1, t)]); } return r; }), { color: C(CHR) }, IN); }
    // 舷緣：圓弧收到甲板
    pb(b, 'gel'); sf(b, T.map(t => { const B = beam(t), y = sheer(t), w = Math.min(0.08, B * 0.9), r = []; for (let j = 0; j <= 5; j++) { const a = PI / 2 * j / 5; r.push([s * Math.max(0, B - w * (1 - Math.cos(a))), y + 0.045 * Math.sin(a), zOf(t)]); } return r; }), { color: C(sch.deck) }, [0, -3, 0]);
  }
  // 船尾板（微微外凸的弧面）
  { const rows = [], N = 14, X = beam(0); for (let j = 0; j <= N; j++) { const u = j / N * 2 - 1, s = u < 0 ? -1 : 1, a = Math.abs(u), r = []; for (let i = 0; i <= 8; i++) { const v = i / 8, yb = lerp(-0.46, -0.11, Math.min(1, a / 0.9)), yt = sheer(0) + 0.045, y = lerp(yb, yt, v); r.push([s * a * X * lerp(0.93, 1, v), y, ZA - 0.03 * (1 - a * a)]); } rows.push(r); } pb(b, 'gel'); sf(b, rows, { color: (i, j) => C(j >= 4 ? sch.top : j < 2 ? 0x23282c : sch.low) }, IN); }
  // 前甲板（微微拱起）、止滑墊
  { const z0 = CK.z1, TT = [], N = Q ? 26 : 13; for (let i = 0; i <= N; i++) TT.push(lerp(tOf(z0), 0.997, 1 - Math.pow(1 - i / N, 1.35))); const M = sg(16); const rows = TT.map(t => { const B = Math.max(0.004, beam(t) - 0.08), r = []; for (let j = 0; j <= M; j++) { const x = lerp(-B, B, j / M); r.push([x, deckY(t, x), zOf(t)]); } return r; }); pb(b, 'gel'); sf(b, rows, { color: C(sch.deck) }, [0, -3, 0]);
    const pad = (t0, t1, k0, k1, s) => { const rr = []; for (let i = 0; i <= 12; i++) { const t = lerp(t0, t1, i / 12), B = beam(t) - 0.08, e = 0.05 * Math.pow(Math.abs(i / 6 - 1), 6), r = []; for (let j = 0; j <= 5; j++) { const x = s * B * lerp(k0 + e, k1 - e, j / 5); r.push([x, deckY(t, x) + 0.004, zOf(t)]); } rr.push(r); } pb(b, 'skid'); sf(b, rr, { color: C(0x5f676b) }, [0, -3, 0]); };
    for (const s of [1, -1]) { pad(0.765, 0.9, 0.12, 0.86, s); pad(0.655, 0.745, 0.42, 0.9, s); } }
  // 側甲板（舷緣到駕駛艙）
  for (const s of [1, -1]) { const rows = ckZ(Q ? 14 : 6).map(z => { const t = tOf(z), B = beam(t) - 0.08, w = ckW(z), r = []; for (let j = 0; j <= 3; j++) { const x = s * lerp(w, B, j / 3); r.push([x, deckY(t, x), z]); } return r; }); pb(b, 'gel'); sf(b, rows, { color: C(sch.deck) }, [0, -3, 0]); }
  // 後甲板
  { const rows = []; for (let i = 0; i <= 6; i++) { const z = lerp(ZA, CK.z0, i / 6), t = tOf(z), B = beam(t) - 0.08, r = []; for (let j = 0; j <= 10; j++) { const x = lerp(-B, B, j / 10); r.push([x, deckY(t, x), z]); } rows.push(r); } pb(b, 'gel'); sf(b, rows, { color: C(sch.deck) }, [0, -3, 0]); }
  // 駕駛艙內壁、艙口軟墊圈、地板（柚木條）
  { const n = sg(8), L = ckLoop(n, 0), rows = [[0, 0], [0.12, 0.01], [0.5, 0.045], [0.78, 0.09], [0.93, 0.15], [1, CK.in]].map(q => { const LB = ckLoop(n, -q[1]); return L.map((p, i) => [LB[i][0], lerp(deckY(tOf(p[1]), p[0]) + 0.002, CK.sole, q[0]), LB[i][1]]); }); rows.forEach(r => r.push(r[0]));
    pb(b, 'leather'); { const a = rows[1][3], c = rows[2][3], d = rows[1][4], nx = (c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1]); b.surf(rows, { color: i => C(i < 2 ? sch.pad : sch.pad2), wrap: true, flip: nx * a[0] > 0 }); }
    pipe(b, ckLoop(n, 0.012).filter((p, i, A) => { const q = A[(i + A.length - 1) % A.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004; }).map(p => [p[0], deckY(tOf(p[1]), p[0]) + 0.014, p[1]]), 0.03, C(sch.pad2), sg(10), true);
    const W0 = CK.w - CK.in, np = Q ? 13 : 9, pw = W0 * 2 / np, R1 = CK.r - CK.in, zc = x => { const d = Math.max(0, Math.abs(x) - (CK.w - CK.r)); return R1 - Math.sqrt(Math.max(0, R1 * R1 - d * d)); };
    for (let i = 0; i < np; i++) { const x0 = -W0 + i * pw, x1 = x0 + pw - (Q ? 0.008 : 0), e0 = Math.max(zc(x0), zc(x1)) + CK.in; pb(b, 'wood'); b.quad([x0, CK.sole, CK.z1 - e0], [x1, CK.sole, CK.z1 - e0], [x1, CK.sole, CK.z0 + e0], [x0, CK.sole, CK.z0 + e0], [0, 1, 0], undefined, rgb(C([0xa9784a, 0xb5834f, 0x9e6f43, 0xae7d4d][(i * 7) % 4]))); }
    pb(b, 'rubber'); b.plane(-W0, CK.z0 + CK.in, W0, CK.z1 - CK.in, CK.sole - 0.004, 0x151515); }
  dash(b, o, C, sch); for (const x of [-0.42, 0.42]) seat(b, x, -0.03, C, sch, Q); bench(b, C, sch, Q); aft(b, o, C, sch); rails(b, o, C); lights(b, o, C);
}
/* 儀表台：一整片往駕駛座彎下來的曲面，駕駛前面鼓起一塊儀表罩 */
const PROF = [[1.0, 0.62], [0.95, 0.66], [0.86, 0.685], [0.79, 0.672], [0.755, 0.64], [0.735, 0.59], [0.74, 0.5], [0.765, 0.42], [0.8, 0.33], [0.83, 0.2], [0.85, 0.0], [0.86, -0.2]];
function dash(b, o, C, sch) {
  const Q = o.Q, N = Q ? 34 : 14, hump = x => Math.exp(-Math.pow(Math.abs(x - HX) / 0.25, 4)), rows = [];
  for (let i = 0; i <= N; i++) { const x = lerp(-CK.w + 0.01, CK.w - 0.01, i / N), h = hump(x), k = 1 - Math.pow(Math.abs(x) / CK.w, 8) * 0.3, rx = Math.max(0, Math.abs(x) - (CK.w - CK.r)), zm = CK.z1 - CK.r + Math.sqrt(Math.max(0, CK.r * CK.r - rx * rx)) - 0.012; /* 艙口是圓角：外側的邊角收進圓弧裡 */ const row = PROF.map((p, j) => { const up = j < 2 ? 0 : j < 7 ? 1 : 0.4; return [x, p[1] + h * 0.062 * up * k, p[0] - h * 0.05 * up - 0.06 * (1 - Math.pow(x / CK.w, 2)) * (j > 1 ? 0.4 : 0)]; }), z0 = Math.min(...row.map(p => p[2])), z1 = Math.max(...row.map(p => p[2])); if (z1 > zm) { const a = Math.min(z0, zm - 0.1), q = (zm - a) / (z1 - z0); for (const p of row) p[2] = a + (p[2] - z0) * q; } rows.push(row); }
  pb(b, 'leather'); sf(b, rows, { color: (i, j) => C(j < 3 ? sch.pad2 : j < 6 ? 0x1a1d20 : j < 8 ? sch.pad2 : sch.pad), pbrFn: (i, j) => j >= 3 && j < 6 ? KP.plastic : KP.leather }, [0, 0.2, 1.6]);
  // 副駕駛前面：置物箱蓋、不鏽鋼扶手
  pb(b, 'plastic'); rb(b, 0.42, 0.44, 0.745, 0.2, 0.075, 0.018, 0.25, C(0x23272a), 16, 8); pb(b, 'chrome'); pipe(b, [[0.2, 0.585, 0.735], [0.22, 0.6, 0.69], [0.3, 0.605, 0.675], [0.54, 0.605, 0.675], [0.62, 0.6, 0.69], [0.64, 0.585, 0.735]], 0.011, C(CHR), 8);
  if (Q) { // 開關、音響小螢幕
    pb(b, 'chrome'); b.ell(0.42, 0.4, 0.725, 0.012, 0.012, 0.012, { color: C(CHR), w: 8, h: 6 }); pb(b, 'plastic'); rb(b, 0.0, 0.57, 0.705, 0.09, 0.05, 0.014, 0.25, 0x0e1012, 14, 8); if (!o.wreck) { pb(b, 'dim'); b.box(0, 0.575, 0.69, 0.13, 0.05, 0.004, { color: 0x1b6fa8 }); }
    for (let i = 0; i < 5; i++) { pb(b, 'plastic'); rb(b, HX - 0.14 + i * 0.07, 0.455, 0.69, 0.02, 0.014, 0.012, 0.3, 0x30353a, 10, 6); if (!o.wreck) { pb(b, 'lamp'); b.ell(HX - 0.14 + i * 0.07, 0.475, 0.684, 0.004, 0.004, 0.004, { color: [0x40ff70, 0x40ff70, 0xffb030, 0x40ff70, 0xff4030][i], w: 6, h: 4 }); } } }
  // 方向盤柱
  pb(b, 'plastic'); b.tube([HX, 0.47, 0.74], [HX, WH.y - 0.02, WH.z + 0.035], 0.034, 0.028, 12, { color: 0x1a1c1e });
  // 油門座（右舷側壁）：兩支拉桿在 boat.js 會動
  pb(b, 'plastic'); rb(b, -0.735, 0.43, 0.36, 0.045, 0.06, 0.1, 0.4, C(0x1d2022), 14, 8); pb(b, 'chrome'); b.tube([-0.74, 0.47, 0.36], [-0.7, 0.47, 0.36], 0.03, 0.03, 12, { color: C(CHR) });
  // 滅火器（左舷內壁）
  if (Q) { pb(b, 'gloss'); b.tube([0.72, 0.06, 0.32], [0.72, 0.28, 0.32], 0.045, 0.045, 14, { color: C(0xc0241c) }); pb(b, 'plastic'); b.tube([0.72, 0.32, 0.32], [0.72, 0.35, 0.32], 0.018, 0.018, 8, { color: 0x1a1a1a }); b.tube([0.72, 0.35, 0.32], [0.7, 0.36, 0.27], 0.01, 0.01, 6, { color: 0x1a1a1a }); pb(b, 'alu'); b.tube([0.72, 0.17, 0.32], [0.72, 0.19, 0.32], 0.048, 0.048, 14, { color: C(STEEL), round: false }); }
}
/* 桶椅：坐墊、兩側護墊、椅背、頭枕、縫線滾邊、底座 */
function seat(b, x, z, C, sch, Q) {
  const w = Q ? 22 : 12, h = Q ? 12 : 7, P = C(sch.pad), D = C(sch.pad2), y = CK.sole;
  pb(b, 'alu'); lathe(b, 'y', [x, y, z], [[0, 0.17], [0.012, 0.17], [0.02, 0.16], [0.03, 0.055], [0.22, 0.05], [0.24, 0.1]], C(STEEL), Q ? 20 : 10);
  pb(b, 'leather'); rb(b, x, y + 0.29, z + 0.02, 0.235, 0.065, 0.25, 0.42, P, w, h, q => [q[0], q[1] - 0.02 * Math.cos((q[0] - x) / 0.235 * 1.5) + (q[2] - z > 0.12 ? 0.018 : 0), q[2]]);
  for (const s of [1, -1]) rb(b, x + s * 0.215, y + 0.335, z, 0.045, 0.055, 0.23, 0.7, D, w >> 1, h);
  b.setM(Batch.M(x, y + 0.34, z - 0.24, -0.2, 0, 0)); // 椅背往後躺一點
  rb(b, 0, 0.27, 0, 0.22, 0.29, 0.06, 0.45, P, w, h + 2, q => [q[0], q[1], q[2] + 0.35 * q[0] * q[0]]); for (const s of [1, -1]) rb(b, s * 0.205, 0.24, 0.035, 0.042, 0.25, 0.06, 0.75, D, w >> 1, h); rb(b, 0, 0.5, 0.02, 0.15, 0.07, 0.055, 0.5, D, w >> 1, h);
  pb(b, 'plastic'); rb(b, 0, 0.26, -0.045, 0.235, 0.3, 0.045, 0.5, C(0x22262a), w, h, q => [q[0], q[1], q[2] + 0.35 * q[0] * q[0]]);
  if (Q) { pb(b, 'cloth'); for (const t of [0.1, 0.2, 0.3, 0.4]) b.tube([-0.15, t, 0.066], [0.15, t, 0.066], 0.004, 0.004, 5, { color: C(0xb9ac95) }); pb(b, 'leather'); pipe(b, [[-0.2, 0.0, 0.04], [-0.218, 0.2, 0.03], [-0.2, 0.46, 0.03], [-0.13, 0.555, 0.02], [0.13, 0.555, 0.02], [0.2, 0.46, 0.03], [0.218, 0.2, 0.03], [0.2, 0.0, 0.04]], 0.007, C(sch.acc), 6); }
  b.setM(null);
  if (Q) { pb(b, 'cloth'); for (const k of [-0.12, -0.02, 0.08, 0.18]) b.tube([x - 0.15, y + 0.336, z + k], [x + 0.15, y + 0.336, z + k], 0.004, 0.004, 5, { color: C(0xb9ac95) }); }
}
function bench(b, C, sch, Q) { // 後面的長椅
  const w = Q ? 26 : 14, h = Q ? 10 : 7, y = CK.sole; pb(b, 'gel'); rb(b, 0, y + 0.12, -1.28, 0.7, 0.13, 0.2, 0.2, C(sch.deck), w, h); pb(b, 'leather');
  for (const x of [-0.46, 0, 0.46]) { rb(b, x, y + 0.29, -1.26, 0.225, 0.055, 0.225, 0.38, C(sch.pad), w, h); b.setM(Batch.M(x, y + 0.5, -1.475, -0.16, 0, 0)); rb(b, 0, 0, 0, 0.225, 0.16, 0.055, 0.42, C(sch.pad), w, h); rb(b, 0, 0.135, 0.008, 0.225, 0.035, 0.06, 0.5, C(sch.pad2), w, h); b.setM(null); }
}
/* 後甲板：引擎蓋（通風百葉）、繫纜樁、船尾踏板、登船梯、纜繩圈 */
function aft(b, o, C, sch) {
  const Q = o.Q, Y = z => sheer(tOf(z)) + 0.045;
  pb(b, 'gel'); rb(b, 0, Y(-2.3) + 0.025, -2.3, 0.3, 0.05, 0.56, 0.28, C(sch.deck), Q ? 26 : 14, 8); pb(b, 'skid'); rb(b, 0, Y(-2.3) + 0.055, -2.42, 0.24, 0.026, 0.34, 0.25, C(0x5f676b), Q ? 22 : 12, 6);
  pb(b, 'plastic'); for (let i = 0; i < (Q ? 6 : 3); i++) rb(b, 0, Y(-2.3) + 0.075, -1.83 - i * 0.032, 0.17, 0.007, 0.011, 0.5, 0x15181a, 12, 6);
  for (const s of [1, -1]) { // 船尾踏板
    const z = ZA - 0.2; pb(b, 'gel'); rb(b, s * 0.79, 0.08, z, 0.2, 0.035, 0.24, 0.3, C(sch.low), Q ? 22 : 12, 8); pb(b, 'skid'); rb(b, s * 0.79, 0.108, z, 0.165, 0.014, 0.2, 0.25, C(0x5f676b), Q ? 20 : 10, 6);
    pb(b, 'chrome'); if (Q) pipe(b, [[s * 0.9, 0.5, ZA + 0.12], [s * 0.9, 0.6, ZA + 0.08], [s * 0.9, 0.6, ZA - 0.05], [s * 0.88, 0.34, ZA - 0.1], [s * 0.86, 0.12, ZA - 0.16]], 0.013, C(CHR), 8);
    for (const z1 of [-2.86, -1.72, 2.35]) { const x = beam(tOf(z1)) - 0.13; cleat(b, s * x, deckY(tOf(z1), x), z1, C, Q); }
  }
  // 左舷的登船梯（收起來的樣子）
  if (Q) { pb(b, 'chrome'); for (const d of [-0.1, 0.1]) pipe(b, [[0.79 + d, 0.13, ZA - 0.36], [0.79 + d, 0.17, ZA - 0.43], [0.79 + d, 0.05, ZA - 0.47], [0.79 + d, -0.3, ZA - 0.47]], 0.012, C(CHR), 8); pb(b, 'plastic'); for (const y of [0.02, -0.12, -0.26]) rb(b, 0.79, y, ZA - 0.47, 0.11, 0.013, 0.03, 0.5, 0x2a2e31, 12, 6); }
  // 馬達支架
  pb(b, 'alu'); for (const s of [1, -1]) { rb(b, s * 0.36, 0.26, ZA - 0.09, 0.12, 0.2, 0.07, 0.3, C(0x5c6367), 16, 8); rb(b, s * 0.36, 0.42, ZA - 0.16, 0.07, 0.05, 0.1, 0.4, C(GUN), 12, 8); } rb(b, 0, 0.3, ZA - 0.05, 0.5, 0.06, 0.05, 0.3, C(0x6b7276), 18, 8);
  if (Q) { pb(b, 'cloth'); for (let k = 0; k < 3; k++) { const r = 0.085 + k * 0.028, pts = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; pts.push([Math.cos(a) * r, Y(-2.95) + 0.014 + (k === 1 ? 0.012 : 0), -2.97 + Math.sin(a) * r * 0.8]); } pipe(b, pts, 0.012, C(k % 2 ? 0xe9e4d6 : 0xd9c9a0), 6, true); } } // 纜繩圈
}
function cleat(b, x, y, z, C, Q) { pb(b, 'chrome'); b.ell(x, y + 0.004, z, 0.028, 0.012, 0.06, { color: C(CHR), w: 10, h: 6 }); for (const d of [-0.028, 0.028]) b.tube([x, y, z + d], [x, y + 0.035, z + d], 0.009, 0.008, 6, { color: C(CHR), round: false }); pipe(b, [[x, y + 0.03, z - 0.095], [x, y + 0.04, z - 0.04], [x, y + 0.04, z + 0.04], [x, y + 0.03, z + 0.095]], 0.0095, C(CHR), Q ? 8 : 6); }
BM.cleat = cleat;
/* 船頭欄杆、船錨、探照燈、後面的扶手 */
function rails(b, o, C) {
  const Q = o.Q, S = Q ? 8 : 6; pb(b, 'chrome');
  for (const s of [1, -1]) {
    const pts = [], T0 = 0.665, T1 = 0.955, N = Q ? 20 : 10, rp = (t, h) => { const B = Math.max(0.03, beam(t) - 0.075); return [s * (B - 0.02 * h / 0.25), sheer(t) + 0.045 + h, zOf(t)]; };
    for (let i = 0; i <= N; i++) { const u = i / N, t = lerp(T0, T1, u); pts.push(rp(t, 0.235 * sm(0, 0.12, u) * (1 - 0.12 * u))); } const e = pts[pts.length - 1]; pts.push([s * 0.1, e[1] + 0.002, e[2] + 0.12], [s * 0.03, e[1] + 0.002, e[2] + 0.145]); pipe(b, pts, 0.0125, C(CHR), S);
    const mid = []; for (let i = 0; i <= N; i++) { const t = lerp(T0 + 0.045, T1, i / N); mid.push(rp(t, 0.115)); } if (Q) pipe(b, mid, 0.007, C(CHR), 6);
    for (const u of [0.16, 0.36, 0.56, 0.76, 0.96]) { const t = lerp(T0, T1, u), q = rp(t, 0); b.tube(q, rp(t, 0.232 * (1 - 0.12 * u)), 0.011, 0.0105, S, { color: C(CHR), round: false }); b.cyl(q[0], q[1] + 0.005, q[2], 0.024, 0.02, 0.012, 10, { color: C(CHR) }); }
    // 艙邊扶手
    pipe(b, [[s * 0.95, 0.52, -0.95], [s * 0.95, 0.6, -0.92], [s * 0.95, 0.615, -0.84], [s * 0.96, 0.615, -0.42], [s * 0.96, 0.6, -0.34], [s * 0.96, 0.52, -0.31]], 0.0115, C(CHR), S);
  }
  // 船錨和滾輪
  const y = deckY(0.97, 0); pb(b, 'chrome'); rb(b, 0, y + 0.02, zOf(0.985), 0.045, 0.02, 0.16, 0.3, C(CHR), 14, 6); if (Q) { pb(b, 'alu'); b.tube([0, y + 0.045, zOf(0.93)], [0, y + 0.03, zOf(1.01)], 0.014, 0.014, 8, { color: C(0xa7adb0) }); for (const s of [1, -1]) foil(b, [0, y + 0.02, zOf(1.0)], [s * 0.1, y - 0.06, zOf(0.985)], 0.1, 0.03, 0.02, 0.01, [0, 0.3, 0.95], [0.3 * s, 0.9, 0], C(0xa7adb0), 2); }
  // 探照燈（前甲板左側）
  const dy = deckY(tOf(1.49), 0.36); pb(b, 'chrome'); lathe(b, 'z', [0.36, dy + 0.12, 1.5], [[-0.08, 0.0], [-0.075, 0.03], [-0.04, 0.052], [0.02, 0.062], [0.045, 0.064], [0.048, 0.056]], C(CHR), Q ? 18 : 10); b.tube([0.36, dy, 1.49], [0.36, dy + 0.07, 1.49], 0.014, 0.014, 8, { color: C(CHR) }); pb(b, o.wreck ? 'lens' : 'dim'); b.disc(0.36, dy + 0.12, 1.546, 0.056, Q ? 18 : 10, { color: o.wreck ? 0x222222 : 0xf4f6ee, axis: 'z', sign: 1 });
}
/* 航行燈：左紅右綠、船尾白 */
BM.LIGHT = { port: [beam(0.9) - 0.02, sheer(0.9) + 0.1, zOf(0.9)], star: [-beam(0.9) + 0.02, sheer(0.9) + 0.1, zOf(0.9)], stern: [0.92, 1.18, -2.72] };
function lights(b, o, C) {
  const Q = o.Q; for (const s of [1, -1]) { const L = BM.LIGHT[s > 0 ? 'port' : 'star']; pb(b, 'chrome'); rb(b, L[0] - s * 0.018, L[1] - 0.022, L[2] - 0.01, 0.03, 0.034, 0.062, 0.55, C(CHR), Q ? 16 : 10, 8); pb(b, o.wreck ? 'lens' : 'lamp'); rb(b, L[0] + s * 0.004, L[1] - 0.014, L[2] + 0.012, 0.022, 0.022, 0.045, 0.7, o.wreck ? 0x222222 : s > 0 ? 0xff1a14 : 0x10ff48, Q ? 14 : 8, 8); }
  const S = BM.LIGHT.stern; pb(b, 'chrome'); b.tube([S[0], 0.5, S[2]], [S[0], S[1] - 0.06, S[2]], 0.012, 0.01, 8, { color: C(CHR) }); pb(b, 'plastic'); b.cyl(S[0], S[1] - 0.045, S[2], 0.026, 0.026, 0.03, 12, { color: 0x1c1f21 }); pb(b, o.wreck ? 'lens' : 'lamp'); b.ell(S[0], S[1] - 0.008, S[2], 0.024, 0.03, 0.024, { color: o.wreck ? 0x222222 : 0xffffff, w: 12, h: 8 }); pb(b, 'plastic'); b.cyl(S[0], S[1] + 0.024, S[2], 0.027, 0.02, 0.012, 12, { color: 0x1c1f21 });
}

/* ================= 會動的零件 ================= */
/* 方向盤：本地座標盤面在 xy 平面，-z 朝駕駛 */
function wheel(b, Q) {
  const n = Q ? 34 : 18, rows = []; pb(b, 'leather');
  for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = []; for (let j = 0; j <= 8; j++) { const t = j / 8 * TAU, R = 0.0155 + (j > 3 && j < 7 ? 0.002 * (Math.cos(a * 18) > 0 ? 1 : 0) : 0); r.push([Math.cos(a) * (WH.r + Math.cos(t) * R), Math.sin(a) * (WH.r + Math.cos(t) * R), Math.sin(t) * R]); } rows.push(r); }
  const a0 = ((rows.length - 1) >> 1) / n * TAU; sf(b, rows, { color: 0x17191b, wrap: true }, [Math.cos(a0) * WH.r, Math.sin(a0) * WH.r, 0]);
  pb(b, 'alu'); for (const a of [PI * 1.5, 0.28, PI - 0.28]) { const c = Math.cos(a), s = Math.sin(a); foil(b, [c * 0.035, s * 0.035, 0.012], [c * (WH.r - 0.006), s * (WH.r - 0.006), 0], 0.05, 0.026, 0.009, 0.008, [-s, c, 0], [0, 0, 1], 0xc2c7ca, 3); }
  pb(b, 'plastic'); lathe(b, 'z', [0, 0, 0], [[-0.018, 0.0], [-0.017, 0.028], [-0.006, 0.044], [0.02, 0.046], [0.04, 0.03]], 0x1c1f22, Q ? 20 : 12); pb(b, 'gloss'); b.ell(0, 0, -0.016, 0.02, 0.02, 0.006, { color: 0xff6a1f, w: 12, h: 6 });
}
function lever(b) { pb(b, 'chrome'); b.tube([0, 0, 0], [0, 0.11, 0], 0.008, 0.007, 8, { color: CHR }); pb(b, 'plastic'); rb(b, 0.0, 0.125, 0, 0.014, 0.02, 0.024, 0.6, 0x1a1c1e, 12, 8); }
/* 船尾馬達：引擎罩是一圈一圈斷面拉出來的流線外殼；本地原點在轉向軸上（支架頂） */
const CW = [[0.02, 0.10, 0.1, 0.16], [0.05, 0.15, 0.15, 0.25], [0.1, 0.175, 0.185, 0.31], [0.2, 0.185, 0.2, 0.345], [0.34, 0.182, 0.2, 0.35], [0.46, 0.17, 0.19, 0.335], [0.55, 0.148, 0.165, 0.3], [0.61, 0.112, 0.125, 0.23], [0.64, 0.06, 0.07, 0.13], [0.648, 0.004, 0.005, 0.01]];
function motor(b, Q, s) {
  const sch = SCH[s || 0], W = Q ? 28 : 14, tip = (y, z) => y - 0.16 * Math.max(0, -z) * sm(0.4, 0.64, y); // 罩子後緣往下斜
  const cw = y => { let q = 0; while (q < CW.length - 2 && CW[q + 1][0] < y) q++; const f = cl((y - CW[q][0]) / (CW[q + 1][0] - CW[q][0]), 0, 1); return [1, 2, 3].map(k => lerp(CW[q][k], CW[q + 1][k], f)); };
  const pt = (y, a, e, g, sh) => { const k = sh || cw(y), c = pow(Math.cos(a), e), n = pow(Math.sin(a), e), z = n > 0 ? n * (k[1] + g) : n * (k[2] + g); return [c * (k[0] + g), sh ? y : tip(y, z), z]; };
  const ring = (y, sh, e) => { const r = []; for (let j = 0; j <= W; j++) r.push(pt(y, j / W * TAU, e || 0.75, 0, sh)); return r; };
  pb(b, 'gloss'); sf(b, CW.map(c => ring(c[0], null)), { color: i => i < 1 ? 0x2c3134 : 0x111315, wrap: true }, [0, 0.3, -0.05]);
  const band = (y0, y1, k0, k1, col) => { for (const s2 of [1, -1]) { const R = []; for (let i = 0; i <= 20; i++) { const a = lerp(k0, k1, i / 20), row = []; for (const v of [0, 0.5, 1]) { const p = pt(lerp(y0, y1, v) + 0.05 * (i / 20), a, 0.75, 0.0028); row.push([s2 * p[0], p[1], p[2]]); } R.push(row); } sf(b, R, { color: col }, [0, 0.3, -0.05]); } }; // 飾條
  band(0.26, 0.3, 1.2, -1.25, sch.acc); band(0.315, 0.325, 1.1, -1.2, 0xd9dddd); if (Q) { pb(b, 'plastic'); for (let i = 0; i < 4; i++) for (const s2 of [1, -1]) rb(b, s2 * 0.168, 0.13 + i * 0.022, -0.16, 0.012, 0.006, 0.05, 0.5, 0x05060a, 10, 5); }
  // 中段、防空蝕板、齒輪箱、舵鰭
  pb(b, 'matte'); sf(b, [[0.06, 0.1, 0.1, 0.15], [-0.06, 0.075, 0.085, 0.14], [-0.3, 0.05, 0.08, 0.14], [-0.52, 0.036, 0.085, 0.15], [-0.62, 0.032, 0.09, 0.16]].map(c => ring(c[0], [c[1], c[2], c[3]], 0.9)), { color: 0x24282b, wrap: true }, [0, -0.3, -0.03]);
  rb(b, 0, -0.5, -0.08, 0.11, 0.009, 0.21, 0.5, 0x2b3033, 20, 6); pb(b, 'gun'); lathe(b, 'z', [0, -0.69, 0], [[-0.2, 0.046], [-0.18, 0.05], [-0.06, 0.056], [0.08, 0.052], [0.15, 0.028], [0.17, 0.0]], 0x2a2e31, Q ? 20 : 12); foil(b, [0, -0.6, -0.02], [0, -0.69, -0.02], 0.22, 0.24, 0.05, 0.05, [0, 0, 1], [1, 0, 0], 0x24282b, 2); foil(b, [0, -0.73, -0.03], [0, -0.92, -0.1], 0.2, 0.1, 0.022, 0.012, [0, 0, 1], [1, 0, 0], 0x24282b, 2);
  pb(b, 'alu'); b.tube([-0.07, 0.0, 0.1], [0.07, 0.0, 0.1], 0.03, 0.03, 12, { color: 0x5c6367 }); if (Q) { pb(b, 'rubber'); pipe(b, [[0.05, 0.06, 0.12], [0.06, 0.12, 0.2], [0.05, 0.1, 0.28], [0.03, 0.02, 0.33]], 0.014, 0x111213, 8); pipe(b, [[-0.05, 0.06, 0.12], [-0.07, 0.1, 0.2], [-0.05, 0.07, 0.28], [-0.03, 0.02, 0.33]], 0.01, 0xb8261c, 8); }
}
function prop(b, Q) { pb(b, 'chrome'); lathe(b, 'z', [0, 0, 0], [[-0.125, 0.0], [-0.1, 0.034], [-0.05, 0.044], [0.02, 0.046]], 0x9aa0a4, Q ? 16 : 10); for (let i = 0; i < 3; i++) { b.setM(Batch.M(0, 0, -0.03, 0, 0, i * TAU / 3)); const R = []; for (let k = 0; k <= 5; k++) { const u = k / 5, r = lerp(0.035, 0.175, u), w = 0.075 * Math.sin(PI * lerp(0.28, 0.93, u)) + 0.008, tw = lerp(0.95, 0.42, u), row = []; for (let j = 0; j <= 4; j++) { const v = j / 4 * 2 - 1; row.push([v * w * Math.cos(tw) + 0.02 * u, r, v * w * Math.sin(tw)]); } R.push(row); } b.surf(R, { color: 0xa8aeb2 }); b.surf(R, { color: 0x8e9498, flip: true }); } b.setM(null); }
BM.MOT = [[0.36, 0.44, ZA - 0.2], [-0.36, 0.44, ZA - 0.2]]; BM.PROP = [0, -0.69, -0.2];
/* 船頭機槍：底座（固定）、轉盤（左右）、槍身（上下）。本地座標 +z 往前；py 槍耳高度、mz 槍口、dx 兩管的左右 */
const TUR = BM.TUR = { x: 0, y: deckY(tOf(1.78), 0) - 0.004, z: 1.78, py: 0.215, pz: 0.02, mz: 1.02, dx: 0.085 };
function tBase(b, Q) { pb(b, 'gun'); lathe(b, 'y', [0, 0, 0], [[-0.02, 0.235], [0.018, 0.23], [0.03, 0.215], [0.034, 0.15]], GUN2, Q ? 30 : 16); pb(b, 'chrome'); if (Q) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; b.ell(Math.cos(a) * 0.205, 0.032, Math.sin(a) * 0.205, 0.011, 0.008, 0.011, { color: 0x9aa0a4, w: 6, h: 4 }); } }
function tYaw(b, Q) { // 轉盤＋兩片耳軸＋彈箱＋感測器
  const w = Q ? 22 : 12; pb(b, 'gun'); lathe(b, 'y', [0, 0, 0], [[0.03, 0.185], [0.06, 0.18], [0.085, 0.15], [0.09, 0.0]], GUN, Q ? 26 : 14);
  for (const s of [1, -1]) { pb(b, 'gun'); foil(b, [s * 0.155, 0.06, 0.0], [s * 0.15, 0.25, 0.02], 0.2, 0.11, 0.034, 0.028, [0, 0, 1], [1, 0, 0], GUN, 3); pb(b, 'alu'); b.tube([s * 0.135, TUR.py, TUR.pz], [s * 0.185, TUR.py, TUR.pz], 0.03, 0.026, 12, { color: 0x7b8286 }); pb(b, 'matte'); rb(b, s * 0.255, 0.165, -0.05, 0.062, 0.085, 0.125, 0.28, 0x3c443c, w, 8); if (Q) { pb(b, 'alu'); b.box(s * 0.255, 0.254, -0.05, 0.1, 0.008, 0.02, { color: 0x888e90 }); rb(b, s * 0.318, 0.17, -0.05, 0.005, 0.02, 0.03, 0.5, 0x9aa0a4, 8, 5); } }
  // 感測器：後面的小圓球，前面有鏡片
  pb(b, 'matte'); rb(b, 0.0, 0.135, -0.15, 0.09, 0.06, 0.06, 0.4, GUN2, w, 8); b.tube([0, 0.17, -0.15], [0, 0.31, -0.15], 0.018, 0.016, 8, { color: GUN2 }); rb(b, 0, 0.345, -0.14, 0.062, 0.042, 0.055, 0.6, GUN, w, 8); pb(b, 'lens'); b.ell(0.024, 0.347, -0.087, 0.02, 0.02, 0.012, { color: 0x1c3a55, w: 12, h: 8 }); b.ell(-0.026, 0.345, -0.087, 0.013, 0.013, 0.01, { color: 0x552020, w: 10, h: 6 });
}
function tGun(b, Q) { // 雙管：機匣、散熱套管（有孔）、槍管、制退器、供彈帶
  for (const s of [1, -1]) { const x = s * TUR.dx; pb(b, 'gun'); rb(b, x, 0, 0.0, 0.034, 0.045, 0.2, 0.22, GUN2, Q ? 18 : 10, 8); pb(b, 'matte'); rb(b, x, 0.05, -0.02, 0.026, 0.012, 0.12, 0.3, 0x1c1f21, 12, 6);
    pb(b, 'gun'); lathe(b, 'z', [x, 0, 0], [[0.18, 0.033], [0.2, 0.031], [0.52, 0.029], [0.54, 0.024], [0.545, 0.017], [0.9, 0.0145], [0.905, 0.022], [0.915, 0.0245], [1.0, 0.0245], [1.01, 0.021], [1.012, 0.012]], 0x2d3134, Q ? 16 : 9); pb(b, 'rubber'); b.disc(x, 0, 1.0125, 0.0125, 10, { color: 0x050505, axis: 'z', sign: 1 });
    if (Q) { for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + (i % 2 ? 0.5 : 0); b.ell(x + Math.cos(a) * 0.0295, Math.sin(a) * 0.0295, 0.235 + i * 0.05, 0.007, 0.007, 0.013, { color: 0x060708, w: 6, h: 4 }); } for (const z of [0.94, 0.975]) for (const a of [0, PI]) b.ell(x + Math.cos(a) * 0.023, 0, z, 0.006, 0.009, 0.009, { color: 0x060708, w: 6, h: 4 });
      for (let i = 0; i < 7; i++) { const u = i / 6, px = x + s * (0.03 + 0.11 * u), py = -0.01 + 0.035 * Math.sin(u * PI) - 0.02 * u; pb(b, 'chrome'); b.tube([px, py, -0.045], [px, py, 0.012], 0.0085, 0.0085, 6, { color: 0xc79a3a }); b.tube([px, py, 0.012], [px, py, 0.035], 0.0062, 0.003, 6, { color: 0xb06a34 }); } } }
  pb(b, 'gun'); b.box(0, -0.005, -0.06, TUR.dx * 2, 0.05, 0.1, { color: GUN, bottom: true }); b.tube([-0.15, 0, 0], [0.15, 0, 0], 0.024, 0.024, 12, { color: 0x596065 });
}
/* 導彈架：左右各一組雙聯裝發射管（左右並排），微微往上仰；y 是管子中心 */
const LN = BM.LAUNCH = { x: 0.64, y: 0.83, z: -2.2, el: 0.14, L: 1.36, r: 0.098, gap: 0.112 };
LN.tube = i => [(i < 2 ? 1 : -1) * LN.x + (i % 2 ? 1 : -1) * LN.gap, LN.y, LN.z];
function launcher(b, Q) {
  const n = Q ? 22 : 12, H = LN.L / 2, R = LN.r;
  for (const s of [1, -1]) {
    b.setM(Batch.M(s * LN.x, LN.y, LN.z, -LN.el, 0, 0));
    for (const d of [-LN.gap, LN.gap]) {
      pb(b, 'matte'); lathe(b, 'z', [d, 0, 0], [[-H, R - 0.012], [-H - 0.001, R + 0.008], [-H + 0.05, R + 0.008], [-H + 0.055, R], [H - 0.07, R], [H - 0.065, R + 0.009], [H, R + 0.009], [H + 0.001, R - 0.012]], 0x4a5348, n);
      lathe(b, 'z', [d, 0, 0], [[-H, R - 0.012], [H, R - 0.012]], 0x151816, n, true);
      if (Q) for (const z of [-0.3, 0.12]) lathe(b, 'z', [d, 0, z], [[-0.018, R], [-0.016, R + 0.008], [0.016, R + 0.008], [0.018, R]], 0x2d332c, n);
      pb(b, 'gloss'); lathe(b, 'z', [d, 0, 0.42], [[-0.016, R + 0.001], [0.016, R + 0.001]], 0xd9b21c, n);
    }
    pb(b, 'gun'); for (const z of [-0.42, 0.3]) rb(b, 0, 0, z, 0.225, 0.032, 0.04, 0.35, GUN, Q ? 18 : 10, 8); rb(b, 0, -0.12, -0.06, 0.1, 0.035, 0.42, 0.3, GUN2, 16, 8); b.setM(null);
    const yd = deckY(tOf(LN.z), 0.64); pb(b, 'gun'); lathe(b, 'y', [s * LN.x, yd, LN.z - 0.05], [[0, 0.16], [0.02, 0.155], [0.035, 0.09], [0.2, 0.075]], GUN, n); foil(b, [s * LN.x, yd + 0.02, LN.z + 0.3], [s * LN.x, LN.y - 0.08, LN.z + 0.16], 0.09, 0.07, 0.05, 0.04, [0, 0, 1], [1, 0, 0], GUN2, 1);
    if (Q) { pb(b, 'rubber'); pipe(b, [[s * (LN.x - 0.13), yd + 0.02, LN.z - 0.3], [s * (LN.x - 0.14), yd + 0.1, LN.z - 0.32], [s * (LN.x - 0.1), LN.y - 0.09, LN.z - 0.28]], 0.013, 0x101112, 8); }
  }
}
function missile(b, Q) { // 導彈（-z 是前面，跟 arms.js 的彈體一樣）：導引頭玻璃、橘色環、兩組彈翼
  const n = Q ? 18 : 10; pb(b, 'paint'); lathe(b, 'z', [0, 0, 0], [[-0.56, 0.054], [-0.5, 0.068], [-0.44, 0.072], [0.56, 0.072], [0.6, 0.07], [0.62, 0.052]], 0xd4d7d2, n); pb(b, 'lens'); b.ell(0, 0, -0.56, 0.054, 0.054, 0.075, { color: 0x203a58, w: n, h: 10 });
  pb(b, 'gloss'); for (const [z, c, l] of [[-0.36, 0xff6a1f, 0.035], [0.05, 0x24303a, 0.02], [0.3, 0x24303a, 0.012]]) lathe(b, 'z', [0, 0, z], [[-l, 0.0732], [l, 0.0732]], c, n); pb(b, 'rubber'); b.disc(0, 0, 0.612, 0.05, n, { color: 0x0a0a0a, axis: 'z', sign: 1 });
  pb(b, 'paint'); for (let i = 0; i < 4; i++) { b.setM(Batch.M(0, 0, 0, 0, 0, i * PI / 2 + PI / 4)); foil(b, [0.06, 0, 0.48], [0.088, 0, 0.5], 0.2, 0.15, 0.01, 0.007, [0, 0, 1], [0, 1, 0], 0x596068, 1); foil(b, [0.06, 0, -0.2], [0.086, 0, -0.18], 0.13, 0.09, 0.009, 0.006, [0, 0, 1], [0, 1, 0], 0x596068, 1); } b.setM(null);
}
/* 飛出去以後彈翼張開的導彈 */
function missileFly(b, Q) { missile(b, Q); pb(b, 'paint'); for (let i = 0; i < 4; i++) { b.setM(Batch.M(0, 0, 0, 0, 0, i * PI / 2 + PI / 4)); foil(b, [0.07, 0, 0.48], [0.2, 0, 0.55], 0.2, 0.1, 0.01, 0.007, [0, 0, 1], [0, 1, 0], 0x596068, 1); foil(b, [0.07, 0, -0.2], [0.15, 0, -0.15], 0.13, 0.06, 0.009, 0.006, [0, 0, 1], [0, 1, 0], 0x596068, 1); } b.setM(null); }
/* 擋風玻璃：沿著前緣的弧線、往後仰；玻璃兩面都看得到，外框是不鏽鋼 */
const WS = (u, v) => { const a = u * PI / 2 * 0.94, x = Math.sin(a) * 0.9, z = 1.32 - 0.86 * (1 - Math.cos(a)), h = 0.44 * (1 - 0.3 * Math.pow(Math.abs(u), 4)), y0 = deckY(tOf(z), x) + 0.012; return [x * (1 - 0.07 * v), y0 + h * v, z - 0.36 * v * (1 - 0.25 * Math.abs(u))]; };
BM.WS = WS;
function glass(b, Q) { const n = Q ? 30 : 16, rows = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, r = []; for (let j = 0; j <= 6; j++) { const p = WS(u, j / 6), k = 0.02 * Math.sin(j / 6 * PI); r.push([p[0] * (1 + k), p[1], p[2] + k]); } rows.push(r); } pb(b, 'lens'); sf(b, rows, { color: 0xffffff }, [0, 0.6, -0.5]); sf(b, rows.map(r => r.map(p => [p[0] * 0.993, p[1], p[2] - 0.006])), { color: 0xffffff }, [0, 0.9, 9]); }
function wsFrame(b, Q, C) { const n = Q ? 28 : 14, top = [], bot = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; top.push(WS(u, 1)); bot.push(WS(u, 0)); } pb(b, 'chrome'); pipe(b, top, 0.0135, C(CHR), Q ? 8 : 6); pb(b, 'rubber'); pipe(b, bot, 0.016, 0x131516, Q ? 8 : 6); pb(b, 'chrome'); for (const u of [-1, -0.36, 0.36, 1]) { const l = []; for (let j = 0; j <= 5; j++) l.push(WS(u, j / 5)); pipe(b, l, Math.abs(u) === 1 ? 0.0125 : 0.0085, C(CHR), 6); } }

/* ================= 對外 ================= */
const cache = {}, cg = BM.cg = (k, f) => cache[k] || (cache[k] = (() => { const b = new Batch(); f(b); return b.geo(); })());
BM.hullGeo = (s, Q, wreck) => cg('hull' + s + Q + (wreck ? 'W' : ''), b => { hull(b, { s, Q, wreck }); wsFrame(b, Q, wreck ? () => 0x2a2826 : c => c); b.setM(Batch.M(TUR.x, TUR.y, TUR.z)); tBase(b, Q); b.setM(null); launcher(b, Q); });
BM.glassGeo = Q => cg('glass' + Q, b => glass(b, Q));
BM.wheelGeo = Q => cg('wheel' + Q, b => wheel(b, Q));
BM.leverGeo = () => cg('lever', lever);
BM.motorGeo = (Q, s) => cg('motor' + Q + (s || 0), b => motor(b, Q, s));
BM.propGeo = Q => cg('prop' + Q, b => prop(b, Q));
BM.yawGeo = Q => cg('tyaw' + Q, b => tYaw(b, Q));
BM.gunGeo = Q => cg('tgun' + Q, b => tGun(b, Q));
BM.missileGeo = Q => cg('missile' + Q, b => missile(b, Q));
BM.missileFlyGeo = Q => cg('missileF' + Q, b => missileFly(b, Q));
/* 水面遮罩：蓋住駕駛艙開口的一片（只寫深度），水面才不會畫進船艙裡 */
BM.maskGeo = () => cg('mask', b => { const L = ckLoop(8, -0.01); for (let i = 0; i < L.length; i++) { const a = L[i], c = L[(i + 1) % L.length]; b.fan3([0, 0.3, -0.3], [a[0], 0.3, a[1]], [c[0], 0.3, c[1]], [0, 1, 0], rgb(0xffffff)); } });
/* 船身上的字：一片貼著船側曲面的網格（t0…t1、s0…s1），UV 從左到右 */
BM.decalGeo = (sd, t0, t1, s0, s1) => cg('decal' + [sd, t0, t1, s0, s1].join('_'), b => { const n = 16, rows = []; for (let i = 0; i <= n; i++) { const t = sd > 0 ? lerp(t1, t0, i / n) : lerp(t0, t1, i / n), r = []; for (let j = 0; j <= 3; j++) r.push(topP(t, lerp(s0, s1, j / 3), sd, 0.007)); rows.push(r); } pb(b, 'gloss'); sf(b, rows, { color: 0xffffff, uv: (i, j) => [i / n, j / 3] }, [0, 0.1, 0.4]); });
})();
