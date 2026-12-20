'use strict';
/* 駕駛座的模型（第一人稱開車時看到的車內）：每種車照自己的車身尺寸長出儀表台、方向盤、車門、座椅、柱子、車頂、後視鏡……
   全部是連續的曲面（放樣、旋轉、圓角塊），不是方塊拼的。純計算、不碰遊戲狀態：
   tools/cockpit/bake.js 也用同一份來算角落的暗部（assets/cockpit/ao.bin），所以頂點的順序不可以隨機。
   座標＝車子自己的座標：z 往前、y 往上、x 正的是左邊（駕駛在左邊）。 */
(function (root) {
const PI = Math.PI, TAU = PI * 2, H2 = PI / 2, M4 = THREE.Matrix4, V3 = THREE.Vector3, EU = THREE.Euler, Q4 = THREE.Quaternion;
const cl = (v, a, b) => v < a ? a : v > b ? b : v, lp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lin = h => [16, 8, 0].map(s => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
/* 材質：0 有皮紋的塑膠、1 皮革、2 布、3 地毯、4 亮面黑塑膠、5 金屬、6 會發亮的字和燈 */
const PL = 0, LE = 1, FA = 2, CA = 3, GL = 4, ME = 5, EM = 6, NM = 7;
const T = (x, y, z, rx, ry, rz, s) => new M4().compose(new V3(x, y, z), new Q4().setFromEuler(new EU(rx || 0, ry || 0, rz || 0, 'YXZ')), new V3(s || 1, s || 1, s || 1));

class Bld {
  constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.g = []; for (let i = 0; i < NM; i++) this.g.push([]); this.M = null; this.nv = 0; }
  /* 一片格子：f(i, j, u, v) 回傳 [x, y, z]；同一片裡的法線是順的。o：k 材質（或函式）、c 顏色（或函式）、cu 左右接起來、see 正面要朝向的點、vol 封閉的形狀（自動朝外）、flip */
  grid(nu, nv, f, o) {
    const W = nu + 1, n = W * (nv + 1), P = new Float64Array(n * 3), N = new Float64Array(n * 3), v = new V3(), M = o.m || this.M, base = this.nv;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = f(i, j, i / nu, j / nv), k = (j * W + i) * 3; v.set(q[0], q[1], q[2]); if (M) v.applyMatrix4(M); P[k] = v.x; P[k + 1] = v.y; P[k + 2] = v.z; }
    const F = []; let vol = 0, cx = 0, cy = 0, cz = 0; for (let k = 0; k < n; k++) { cx += P[k * 3] / n; cy += P[k * 3 + 1] / n; cz += P[k * 3 + 2] / n; }
    const tri = (a, b, c, i, j) => {
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], e1 = P[b * 3] - ax, e2 = P[b * 3 + 1] - ay, e3 = P[b * 3 + 2] - az, g1 = P[c * 3] - ax, g2 = P[c * 3 + 1] - ay, g3 = P[c * 3 + 2] - az;
      const x = e2 * g3 - e3 * g2, y = e3 * g1 - e1 * g3, z = e1 * g2 - e2 * g1; if (x * x + y * y + z * z < 1e-16) return;
      for (const q of [a, b, c]) { N[q * 3] += x; N[q * 3 + 1] += y; N[q * 3 + 2] += z; }
      if (o.see) vol += (o.see[0] - ax) * x + (o.see[1] - ay) * y + (o.see[2] - az) * z; else vol += (ax - cx) * x + (ay - cy) * y + (az - cz) * z;
      F.push([a, b, c, i, j]);
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; tri(a, b, d, i, j); tri(a, d, c, i, j); }
    const fl = o.flip !== undefined ? o.flip : vol < 0, s = fl ? -1 : 1;
    if (o.cu) for (let j = 0; j <= nv; j++) { const a = j * W * 3, b = (j * W + nu) * 3; for (let k = 0; k < 3; k++) N[a + k] = N[b + k] = N[a + k] + N[b + k]; }
    if (o.pole) for (const j of [0, nv]) { let x = 0, y = 0, z = 0; for (let i = 0; i <= nu; i++) { const a = (j * W + i) * 3; x += N[a]; y += N[a + 1]; z += N[a + 2]; } for (let i = 0; i <= nu; i++) { const a = (j * W + i) * 3; N[a] = x; N[a + 1] = y; N[a + 2] = z; } }
    // 貼圖座標：沿著表面量的公尺數（皮紋、布紋大小才會一致）
    const U = new Float64Array(W), Vv = new Float64Array(nv + 1); const dd = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    for (let i = 1; i <= nu; i++) { let m = 0; for (let j = 0; j <= nv; j++) m = Math.max(m, dd(j * W + i, j * W + i - 1)); U[i] = U[i - 1] + m; }
    for (let j = 1; j <= nv; j++) { let m = 0; for (let i = 0; i <= nu; i++) m = Math.max(m, dd(j * W + i, j * W - W + i)); Vv[j] = Vv[j - 1] + m; }
    const cf = typeof o.c === 'function' ? o.c : null, c0 = cf ? null : lin(o.c === undefined ? 0x808080 : o.c), memo = {};
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const k = (j * W + i) * 3, l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; this.p.push(P[k], P[k + 1], P[k + 2]); this.n.push(N[k] / l * s, N[k + 1] / l * s, N[k + 2] / l * s);
      const c = cf ? (h => memo[h] || (memo[h] = lin(h)))(cf(i, j, P[k], P[k + 1], P[k + 2])) : c0; this.c.push(c[0], c[1], c[2]);
      if (o.uv) { const q = o.uv(i / nu, j / nv); this.t.push(q[0], q[1]); } else this.t.push(U[i], Vv[j]);
    }
    const kf = typeof o.k === 'function' ? o.k : null, k0 = o.k || 0;
    for (const q of F) { const a = this.g[kf ? kf(q[3], q[4]) : k0]; if (fl) a.push(base + q[0], base + q[2], base + q[1]); else a.push(base + q[0], base + q[1], base + q[2]); }
    this.nv += n; return this;
  }
  /* 圓角塊（每個邊都是圓的；def 可以再變形） */
  box(m, w, h, d, r, o) {
    const s = (o && o.s) || 3, a = []; r = Math.min(r, w / 2, h / 2, d / 2);
    for (let q = 0; q < 4; q++) for (let i = 0; i <= s; i++) a.push([q * H2 + i / s * H2, q]); a.push([TAU, 0]);
    const b = [[-H2, -1]]; for (const hs of [-1, 1]) for (let i = 0; i <= s; i++) b.push([hs < 0 ? -H2 + i / s * H2 : i / s * H2, hs]); b.push([H2, 1]);
    const sx = [1, -1, -1, 1], sz = [1, 1, -1, -1], nu = a.length - 1, nv = b.length - 1, def = o && o.def;
    const at = (i, j) => {
      const [t, q] = a[i], [e, hs] = b[j], pole = j === 0 || j === nv, ce = pole ? 0 : Math.cos(e), x = pole ? 0 : sx[q] * (w / 2 - r) + Math.cos(t) * ce * r, z = pole ? 0 : sz[q] * (d / 2 - r) + Math.sin(t) * ce * r, y = hs * (h / 2 - r) + Math.sin(e) * r;
      return def ? def(x, y, z) : [x, y, z];
    }, th = Math.min(w, h, d), flat = th < 0.03 && o && (o.k === FA || o.k === LE || (o.k === PL && w * h * d / th > 0.008)) && !o.uv ? { uv: (u, v) => { const q = at(Math.round(u * nu), Math.round(v * nv)); return th === h ? [q[0] + q[1], q[2] + q[1]] : th === d ? [q[0] + q[2], q[1] + q[2]] : [q[2] + q[0], q[1] + q[0]]; } } : null; // 薄的布面、皮面：從正面貼布紋，不會往中間拉長
    return this.grid(nu, nv, at, Object.assign({}, o, { m: this.mm(m), cu: true, pole: true }, flat));
  }
  mm(m) { return this.M ? (m ? this.M.clone().multiply(m) : this.M) : m; }
  /* 旋轉體：prof＝[[半徑, 高]…]，繞 y 軸 */
  lathe(m, prof, seg, o) { const n = prof.length - 1; return this.grid(seg, n, (i, j) => { const a = i / seg * TAU, q = prof[j]; return [Math.cos(a) * q[0], q[1], Math.sin(a) * q[0]]; }, Object.assign({ cu: true, pole: prof[0][0] < 1e-6 || prof[n][0] < 1e-6 }, o, { m: this.mm(m) })); }
  /* 沿著一條線掃出去：pts 經過的點、prof 斷面 [[a, b]…]（封閉）、sc(v) 粗細、up 參考方向 */
  sweep(pts, prof, o) {
    const C = new THREE.CatmullRomCurve3(pts.map(q => new V3(q[0], q[1], q[2])), !!o.loop, 'centripetal'), n = o.n || Math.max(8, pts.length * 5), m = prof.length, sc = o.sc || (() => 1), up = new V3(...(o.up || [0, 1, 0])), fr = []; C.arcLengthDivisions = Math.max(16, n);
    const cap = o.loop ? 0 : 2, rows = [];
    for (let j = 0; j <= n; j++) { const t = j / n, p = C.getPointAt(t), tg = C.getTangentAt(t), x = new V3().crossVectors(up, tg); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const y = new V3().crossVectors(tg, x).normalize(); fr.push([p, x, y, sc(t)]); }
    if (cap) rows.push([0, 0]); for (let j = 0; j <= n; j++) rows.push([j, 1]); if (cap) rows.push([n, 0]);
    return this.grid(m, rows.length - 1, (i, j) => { const [k, on] = rows[j], [p, x, y, s] = fr[k], q = prof[i % m], a = on * q[0] * s, b = on * q[1] * s; return [p.x + x.x * a + y.x * b, p.y + x.y * a + y.y * b, p.z + x.z * a + y.z * b]; }, Object.assign({ cu: true, pole: !o.loop }, o, { m: this.mm(o.m) }));
  }
  tube(pts, r, o) { const k = (o && o.seg) || 8, pr = []; for (let i = 0; i < k; i++) pr.push([Math.cos(i / k * TAU) * r, Math.sin(i / k * TAU) * r]); return this.sweep(pts, pr, o || {}); }
}
/* 圓角的薄板（遮陽板、標籤、小鏡子）：w 寬、d 深、h 厚、r 角的圓度；正面貼圖照公尺鋪 */
function slab(b, m, w, d, h, r, o) { const R = rrect(w, d, r, 6), n = R.length, L = [[0, -0.5, 0.96], [0.9, -0.5, 0.96], [0.985, -0.36, 1], [1, 0, 1], [0.985, 0.36, 1], [0.9, 0.5, 0.96], [0, 0.5, 0.96]]; const at = (i, j) => { const p = R[i % n], q = L[j], kx = q[0] === 0 ? 0 : (w / 2 - (1 - q[0]) * h * 2) / (w / 2), kz = q[0] === 0 ? 0 : (d / 2 - (1 - q[0]) * h * 2) / (d / 2); return [p[0] * kx, q[1] * h, p[1] * kz]; }; b.grid(n, 6, at, Object.assign({ cu: true, pole: true, uv: (u, v) => { const p = at(Math.round(u * n), Math.round(v * 6)); return [p[0] + p[1], p[2] + p[1]]; } }, o, { m: b.mm(m) })); }
const rrect = (w, h, r, s) => { s = s || 3; r = Math.min(r, w / 2, h / 2); const a = [], sx = [1, -1, -1, 1], sy = [1, 1, -1, -1]; for (let q = 0; q < 4; q++) for (let i = 0; i <= s; i++) { const t = (q + i / s) * H2; a.push([sx[q] * (w / 2 - r) + Math.cos(t) * r, sy[q] * (h / 2 - r) + Math.sin(t) * r]); } return a; };

/* ================= 每種車的尺寸 ================= */
/* 回傳：wb(z) 腰線半寬、yb(z) 腰線高、tl(z) 側窗上緣 [x, y]、ws 擋風玻璃下緣／上緣、win 側窗的前後範圍、roof 車頂內襯高、zR／zT 後面、fl 地板、eye 眼睛、wh 方向盤 */
const lineAt = (L, z) => { if (z <= L[0][0]) return L[0].slice(1); for (let i = 1; i < L.length; i++) if (z <= L[i][0]) { const t = (z - L[i - 1][0]) / (L[i][0] - L[i - 1][0]); return L[i].slice(1).map((v, k) => lp(L[i - 1][k + 1], v, t)); } return L[L.length - 1].slice(1); };
function specCar(type, K) {
  const C = K.CARS[type], cz = C.cz, n = cz.length, D = K.cabinDims(C), zF = cz[n - 1], zH = cz[n - 2], at = z => K.stAt(C.st, z), open = type === 'roadster';
  const wb = z => at(z).w - 0.045, yb = z => at(z).y1 + 0.002, top = k => C.yr - ((k === 1 || k === n - 2) ? 0.035 : 0) - 0.055, rows = []; for (let k = 1; k < n - 1; k++) rows.push([cz[k], wb(cz[k]) - C.wi + 0.004, top(k)]);
  const tl = z => lineAt(rows, z), win = []; let z1 = null; for (let k = n - 2; k >= 1; k--) { if (z1 === null) z1 = cz[k]; if (k === 1 || C.pil.includes(k - 1)) { win.push([cz[k], z1]); z1 = null; if (k > 1) k--; z1 = k >= 1 && C.pil.includes(k) ? cz[k] : z1; if (k === 1 && C.pil.includes(1)) break; } }
  // 上面的迴圈：由前往後，碰到柱子就切一個窗
  const zD = zF - (zF - zH > 0.55 ? 0.42 : 0.36), tall = D.hy - D.yb > 0.4, ey = Math.min(D.hy + 0.01, C.yr - 0.148) - (tall ? 0.07 : 0), crest = Math.max(yb(zD) + 0.03, ey - 0.36), R = C.two && !C.truck ? 0.176 : 0.183;
  return { type, C, two: !!C.two, open, sport: !!C.two && !C.truck, tall, wb, yb, tl, win, pil: C.pil.map(k => [cz[k], cz[k + 1]]).reverse(), zF, zH, zT: cz[1], zR: cz[0], roof: C.yr - 0.03, ws: { b: [wb(zF) - 0.015, yb(zF) + 0.004, zF - 0.01], t: [wb(zH) - C.wi, C.yr - 0.09, zH], arch: 0.06 },
    fl: at(zD).y0 + 0.06, zD, crest, sx: D.sx, wh: { x: D.sx, y: crest - 0.128, z: zD - 0.1, r: R, tube: 0.0165, tilt: 0.42 }, eye: [D.sx, ey, zD - 0.1 - 0.44] };
}
function specCab(type, zf, d, y1) { // 平頭大車（砂石車、油罐車、聯結車）
  const wbv = 1.135, W0 = 2.0, W1 = 2.72, zD = zf - 0.46, ey = 2.44, crest = 2.075;
  return { type, cab: true, two: true, tall: true, wb: () => wbv, yb: () => W0, tl: () => [wbv - 0.01, W1], win: [[zf - 1.1, zf - 0.19]], pil: [], zF: zf - 0.06, zH: zf - 0.24, zT: zf - d + 0.1, zR: zf - d + 0.06, roof: y1 - 0.07, ws: { b: [1.0, W0, zf - 0.06], t: [1.0, W1, zf - 0.14], arch: 0 }, rear: [0.3, W0, W1],
    fl: 1.2, zD, crest, sx: 0.58, wh: { x: 0.58, y: crest - 0.085, z: zD - 0.135, r: 0.222, tube: 0.0175, tilt: 0.78 }, eye: [0.58, ey, zD - 0.135 - 0.43] };
}
function specBus() {
  const zf = 5.6, wbv = 1.2, zD = zf - 0.44, ey = 1.91, crest = 1.5;
  return { type: 'bus', cab: true, bus: true, two: true, tall: true, wb: () => wbv, yb: () => 1.55, tl: () => [wbv - 0.01, 2.62], win: [[3.82, 5.41]], pil: [], zF: zf - 0.06, zH: zf - 0.24, zT: 3.7, zR: 3.7, roof: 3.02, ws: { b: [1.07, 1.02, zf - 0.05], t: [1.07, 2.62, zf - 0.11], arch: 0 },
    fl: 0.64, zD, crest, sx: 0.62, wh: { x: 0.62, y: crest - 0.085, z: zD - 0.155, r: 0.235, tube: 0.0175, tilt: 0.8 }, eye: [0.62, ey, zD - 0.155 - 0.43] };
}
const CABS = { dump: [4.16, 1.85, 3.0], tanker: null, semi: null };
function spec(type, K, BIG) {
  const key = type === 'taxi' || type === 'police' ? 'sedan' : type; let s;
  if (type === 'scooter') return specScoot(); if (type === 'bus') s = specBus(); else if (type === 'dump' || type === 'tanker' || type === 'semi') { const B = BIG[type], zf = B.seat[1] + 1.02; s = specCab(type, zf, type === 'dump' ? 1.85 : B.cabD || 1.85, 3.0); } else s = specCar(key, K);
  s.car = type; s.om = omSpec(key, s.C, K, s.zF + 0.06); return s;
}

/* ================= 配色（照車種；同一種車的 v 不同顏色不同） ================= */
const SCH = {
  dark: { dash: 0x2a2b2e, low: 0x3b3d42, ins: 0x565960, seat: 0x54575d, bol: 0x2b2c30, st: 0x9a9da4, acc: 0x8c9096, liner: 0x9a988f, car: 0x1c1c1e },
  beige: { dash: 0x2a2826, low: 0x8f8472, ins: 0x9a8f7c, seat: 0xa1957f, bol: 0x8d816c, st: 0xc9bea8, acc: 0x6b5238, liner: 0xb6ae9d, car: 0x5a5347 },
  grey: { dash: 0x2d2f33, low: 0x5c5f64, ins: 0x6a6d72, seat: 0x6f7278, bol: 0x54575c, st: 0x9a9da3, acc: 0x9b9ea3, liner: 0xa9a8a2, car: 0x35363a },
  red: { dash: 0x1b1b1d, low: 0x18181a, ins: 0x6d1218, seat: 0x7a141b, bol: 0x17171a, st: 0xc8323a, acc: 0x2c2d31, liner: 0x3c3d42, car: 0x141416 },
  blue: { dash: 0x1b1c20, low: 0x191a1e, ins: 0x1d2c4c, seat: 0x22345a, bol: 0x17181c, st: 0x4f7fd0, acc: 0x5a6068, liner: 0x3b3e45, car: 0x141417 },
  tan: { dash: 0x231d19, low: 0x7a4e2c, ins: 0x8a5a34, seat: 0x8f5d36, bol: 0x7d4f2c, st: 0xd9b98c, acc: 0x4a2f1c, liner: 0x4b4139, car: 0x2b211b },
  work: { dash: 0x35373b, low: 0x44464b, ins: 0x4e5157, seat: 0x3c4a5c, bol: 0x2b2d32, st: 0x7a828c, acc: 0x6d7076, liner: 0x8f8d86, car: 0x2a2b2e },
};
const SPORTC = ['red', 'dark', 'blue', 'tan'];
function scheme(type, seed) { const p = type === 'taxi' ? ['grey'] : type === 'police' ? ['dark'] : /^(dump|tanker|semi|bus|truck)$/.test(type) ? ['work'] : type === 'roadster' ? ['tan', 'red'] : /^(super|gt|muscle|tuner|ev|sports)$/.test(type) ? SPORTC : ['dark', 'grey', 'beige', 'dark']; return p[(seed || 0) % p.length]; }

/* ================= 零件 ================= */
/* 冷氣出風口：圓角框、往裡面凹的格柵、上下撥片、中間的小撥桿 */
function vent(b, m, w, h) {
  const R = rrect(w, h, h * 0.3, 4), n = R.length, at = (s, d, i) => { const q = R[i % n]; return [q[0] * s, q[1] * s, d]; }, sk = [[1.07, 0], [1.085, -0.005], [1.05, -0.0095], [1.0, -0.008], [0.975, 0.001], [0.965, 0.03], [0.6, 0.034], [0.0, 0.034]];
  const mm = b.mm(m); b.grid(n, 3, (i, j) => at(sk[j][0], sk[j][1], i), { m: mm, cu: true, k: ME, c: 0x8c8f95, flip: true }); b.grid(n, 4, (i, j) => at(sk[j + 3][0], sk[j + 3][1], i), { m: mm, cu: true, k: PL, c: 0x0c0c0d, flip: true });
  const ns = Math.max(3, Math.round(h / 0.0125)); for (let k = 0; k < ns; k++) b.box(m.clone().multiply(T(0, (k + 0.5) / ns * h * 0.9 - h * 0.45, 0.006, 0.45)), w * 0.94, 0.0028, 0.014, 0.0013, { k: PL, c: 0x17181a, s: 1 });
  for (let k = -1; k <= 1; k++) b.box(m.clone().multiply(T(k * w * 0.27, 0, 0.016)), 0.0018, h * 0.9, 0.012, 0.0008, { k: PL, c: 0x111214, s: 1 });
  b.box(m.clone().multiply(T(0, 0, -0.003)), 0.011, h * 0.34, 0.012, 0.0035, { k: PL, c: 0x2a2b2e, s: 2 }); b.box(m.clone().multiply(T(0, 0, -0.0092)), 0.006, h * 0.2, 0.0016, 0.0007, { k: ME, c: 0xb9bcc2, s: 1 });
}
/* 旋鈕：滾花的邊、亮面、一條白線 */
function knob(b, m, r, d, o) {
  const n = 36; b.grid(n, 6, (i, j) => { const a = i / n * TAU, q = [[r * 1.16, 0.001], [r * 1.14, -0.002], [r, -0.003], [r, -d * 0.82], [r * 0.93, -d], [r * 0.5, -d * 1.02], [0, -d * 1.02]][j], k = j >= 2 && j <= 3 && i % 2 ? 0.955 : 1; return [Math.cos(a) * q[0] * k, Math.sin(a) * q[0] * k, q[1]]; }, { m: b.mm(m), cu: true, k: (i, j) => j < 1 ? ME : j > 3 ? GL : PL, c: (i, j) => j < 2 ? 0xaeb1b7 : j > 3 ? 0x2a2c30 : 0x3a3c41, flip: true });
  b.box(m.clone().multiply(T(0, r * 0.62, -d * 1.04)), r * 0.12, r * 0.42, 0.0012, 0.0005, { k: EM, c: (o && o.c) || 0xf2f2f2, s: 1 });
}
const key = (b, m, w, h, o) => { b.box(m, w, h, 0.009, 0.0022, { k: (o && o.k) || GL, c: (o && o.c) || 0x1d1e21, s: 2 }); if (o && o.i) b.box(m.clone().multiply(T(0, 0, -0.0046)), w * 0.36, h * 0.16, 0.0008, 0.0003, { k: EM, c: o.i, s: 1 }); };
/* 座椅：椅背、椅墊是有側翼、腰靠的曲面；中間布、兩側皮，縫線是真的一條細繩邊；頭枕有兩支鋼管 */
function seat(b, m, S, o) {
  const W = o.w || 0.5, H = o.h || 0.6, L = o.l || 0.5, sp = o.sport ? 1.5 : 1, nu = 34, se = (a, n) => [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 2 / n), Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 2 / n)];
  /* 直的格線剛好踩在縫線的溝上（0.57 那一條），橫的格線剛好踩在每一道車縫上：縫線不會一段一段沉進布裡，布面也不會出現波浪狀的影子 */
  const cols = n => { const U = [1, 0.985, 0.94, 0.85, 0.72, 0.61, 0.57, 0.53, 0.2].map(u => Math.acos(Math.pow(u, n / 2))), A = U.concat(U.slice().reverse().map(a => PI - a)); for (let i = 1; i <= 17; i++) A.push(PI + i * PI / 17); return A; }, PG = 0.085, pleat = y => { const d = Math.abs((y + PG / 2) % PG - PG / 2); return y < PG / 2 ? 0 : Math.exp(-d * d / 3.2e-5); };
  const rows = D => { const v = [0, 0.012, 0.03, 0.06]; for (let y = PG * (o.plain ? 0.5 : 1); y < D * 0.9 - 0.012; y += PG) { if (y < D * 0.06 + 0.012) continue; if (!o.plain) v.push((y - 0.0075) / D); v.push(y / D); if (!o.plain) v.push((y + 0.0075) / D, (y + PG / 2) / D); } while (v[v.length - 1] > 0.885) v.pop(); v.push(0.9, 0.935, 0.965, 0.985, 0.996, 1); return v; }, groove = u => Math.exp(-Math.pow((Math.abs(u) - 0.57) / 0.018, 2));
  const ks = o.k2 || FA, B0 = m.clone().multiply(T(0, 0.075, -L * 0.5 + 0.02, -(o.lean || 0.24)));
  const back = (a, v) => { // v 0 底～1 頂
    const e = v < 0.06 ? Math.sqrt(1 - Math.pow(1 - v / 0.06, 2)) : v > 0.9 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.9) / 0.1, 2))) : 1, w = W / 2 * (0.93 + 0.07 * sm(0, 0.25, v) - (o.wide ? 0.03 : 0.2) * sm(0.62, 1, v)) * (0.55 + 0.45 * e), [cx, cz] = se(a, 3.4), x = cx * w, u = cx;
    let z = cz * (0.062 - 0.02 * v) * e; if (cz > 0) { z += (0.04 * sp * sm(0.55, 0.92, Math.abs(u)) * (1 - sm(0.97, 1.02, Math.abs(u)) * 0.5) * (1 - 0.7 * sm(0.6, 1, v)) + 0.02 * Math.exp(-Math.pow((v - 0.28) / 0.2, 2)) * (1 - u * u)) * e; z -= 0.0045 * groove(u) * e; if (!o.plain && Math.abs(u) < 0.55) z -= 0.0035 * pleat(v * H) * e; }
    return [x, v * H, z];
  };
  const vs = rows(H), vl = rows(L), ab = cols(3.4), ac = cols(3.2), inn = i => i >= 6 && i <= 10 ? ks : LE, tint = i => i >= 7 && i <= 10 ? S.seat : S.bol;
  b.grid(nu, vs.length - 1, (i, j) => back(ab[i], vs[j]), { m: b.mm(B0), cu: true, pole: true, k: inn, c: tint });
  // 椅墊：前緣往下捲，兩側翼
  const C0 = m.clone().multiply(T(0, 0, 0)), cush = (a, v) => { const e = v < 0.05 ? Math.sqrt(1 - Math.pow(1 - v / 0.05, 2)) : v > 0.9 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.9) / 0.1, 2))) : 1, w = W / 2 * (0.95 + 0.05 * sm(0, 0.3, v)) * (0.6 + 0.4 * e), [cx, cy] = se(a, 3.2), u = cx; let y = cy * 0.07 * e; if (cy > 0) { y += (0.034 * sp * sm(0.58, 0.93, Math.abs(u)) - 0.012 * (1 - u * u) * sm(0, 0.2, v)) * e; y -= 0.0045 * groove(u) * e; if (!o.plain && Math.abs(u) < 0.55) y -= 0.0035 * pleat(v * L) * e; } y -= 0.03 * sm(0.75, 1, v); return [cx * w, y, (v - 0.5) * L + 0.02]; };
  b.grid(nu, vl.length - 1, (i, j) => cush(ac[i], vl[j]), { m: b.mm(C0), cu: true, pole: true, k: inn, c: tint });
  for (const s of [-1, 1]) { // 縫線繩邊
    const e = s > 0 ? 6 : 11, pt = (f, a, M, up) => v => { const q = f(a, v); if (up) q[1] += 0.0012; else q[2] += 0.0012; const w = new V3(...q).applyMatrix4(M); return [w.x, w.y, w.z]; }, on = v => v >= 0.03 && v <= 0.97, L1 = vs.filter(on).map(pt(back, ab[e], B0)), L2 = vl.filter(on).map(pt(cush, ac[e], C0, true)); // 縫線的點就是布面那一條溝的點，一路貼在布面上
    b.tube(L1, 0.0022, { k: LE, c: S.st, seg: 5, n: L1.length * 2 }); b.tube(L2, 0.0022, { k: LE, c: S.st, seg: 5, n: L2.length * 2 });
  }
  if (o.wide) b.box(m.clone().multiply(T(0, 0.035, -L * 0.5 + 0.05)), W * 0.95, 0.11, 0.13, 0.03, { k: LE, c: S.bol, s: 3 }); // 後座：椅墊和椅背中間補滿，不會看到地板
  // 頭枕
  if (o.hr !== false) for (const hx of o.hr || [0]) { const hm = B0.clone().multiply(T(hx, H + 0.085, -0.004)); b.box(hm, 0.24, 0.155, 0.085, 0.04, { k: LE, c: S.bol, s: 5, def: (x, y, z) => [x * (1 - 0.16 * sm(0, 0.08, y)), y, z + (z > 0 ? -0.9 * x * x + 0.008 : 0)] }); for (const s of [-1, 1]) b.tube([[hx + s * 0.055, H - 0.04, -0.004], [hx + s * 0.055, H + 0.03, -0.004]].map(q => { const v = new V3(...q).applyMatrix4(B0); return [v.x, v.y, v.z]; }), 0.0062, { k: ME, c: 0xc4c7cc, seg: 10, n: 2 }); }
  if (o.base !== false) { b.box(m.clone().multiply(T(0, -0.1, 0.0)), W * 0.86, 0.09, L * 0.86, 0.02, { k: PL, c: 0x17181a, s: 2 }); for (const s of [-1, 1]) b.box(m.clone().multiply(T(s * W * 0.34, -0.16, 0.0)), 0.035, 0.03, L * 1.02, 0.008, { k: ME, c: 0x5a5d62, s: 2 }); b.box(m.clone().multiply(T(W * 0.5 + 0.005, -0.075, -0.04)), 0.02, 0.07, 0.3, 0.009, { k: PL, c: 0x1d1e20, s: 3 }); b.box(m.clone().multiply(T(W * 0.5 + 0.018, -0.07, 0.02)), 0.012, 0.018, 0.11, 0.005, { k: PL, c: 0x2a2b2e, s: 2 }); } // 滑軌、側邊飾蓋、調整把手
}

/* ================= 車內外殼＋全部固定的東西 ================= */
function shell(s, S) {
  const b = new Bld(), E = s.eye, see = [0, s.crest + 0.12, E[2]], { wb, yb, tl, zF, zH, zD, crest, ws, sx } = s, zRe = s.cab ? s.zR : s.two ? s.zT : s.zR;
  const hood = x => s.bus ? sm(0.44, 0.3, Math.abs(x - sx)) : sm(0.25, 0.15, Math.abs(x - sx)), stk = x => sm(0.19, 0.12, Math.abs(x)), hh = s.sport ? 0.034 : 0.042, xd = wb(zD) - 0.055;
  /* ---- 儀表台：一整片，從擋風玻璃底下捲到膝蓋前面 ---- */
  const wsY = x => ws.b[1] + 0.004, wsZ = x => zF - 0.012 - (s.cab ? 0.03 : 0.05) * Math.pow(Math.abs(x) / Math.max(0.5, ws.b[0]), 3), fl = s.fl, drop = crest - fl;
  const face = x => { const h = hood(x), k = stk(x), yc = crest + h * hh, y0 = crest, w = wsY(x), zz = wsZ(x), bl = s.sport ? 0.02 : 0; const up = t => lp(w - 0.006, yc, sm(0, 1, t) * 0.75 + t * 0.25) + Math.sin(t * PI) * 0.006;
    const ct = 0.052 * k;
    return [[zz + 0.02, w - 0.03], [zz, w - 0.006], [lp(zz, zD + 0.05, 0.2), up(0.2)], [lp(zz, zD + 0.05, 0.4), up(0.4)], [lp(zz, zD + 0.05, 0.6), up(0.6)], [lp(zz, zD + 0.05, 0.8), up(0.8)], [zD + 0.05, yc], [zD + 0.02 - h * 0.012, yc - 0.0015], [zD + 0.004 - h * 0.018, yc - 0.008], [zD - 0.002 - h * 0.02, yc - 0.019], [zD + 0.002 - h * 0.014, yc - 0.028], [zD + 0.012 + h * 0.012, yc - 0.034],
      [zD + 0.016 + h * 0.03, lp(y0 - 0.046, yc - 0.05, h)], [zD + 0.017 + h * 0.05, lp(y0 - 0.062, yc - 0.09, h)], [zD + 0.016 + h * 0.047, lp(y0 - 0.085, yc - 0.148, h)], [zD + 0.012 + h * 0.018, lp(y0 - 0.1, yc - 0.168, h)], [zD + 0.003 - ct * 0.4, y0 - 0.122 - h * 0.01], [zD - 0.002 - ct, y0 - 0.14], [zD - 0.002 - ct, y0 - 0.17], [zD + 0.0 - ct, y0 - 0.21], [zD + 0.006 - ct, y0 - 0.255], [zD + 0.022 - ct, y0 - 0.295], [zD + 0.055 - ct * 1.1, y0 - 0.33], [zD + 0.1 - ct, y0 - 0.35], [zD + 0.15, Math.max(fl + 0.1, y0 - 0.37)], [zD + 0.24, Math.max(fl + 0.07, y0 - 0.4)], [zD + 0.3, fl + 0.04]]; };
  const xs = []; { const add = (a, c, n) => { for (let i = 0; i < n; i++) xs.push(lp(a, c, i / n)); }; const kh = s.bus ? [0.46, 0.28] : [0.255, 0.145], pts = [-xd, -0.2, -0.11, 0.11, Math.min(0.19, sx - kh[0]), sx - kh[0], sx - kh[1], sx + kh[1], Math.min(xd - 0.03, sx + kh[0]), xd].sort((p, q) => p - q), cnt = [10, 6, 5, 4, 5, 8, 8, 8, 5]; for (let i = 0; i < pts.length - 1; i++) if (pts[i + 1] - pts[i] > 0.004) add(pts[i], pts[i + 1], cnt[i]); xs.push(xd); }
  const FP = xs.map(face), nP = FP[0].length - 1; // 兩端往後收一點，跟車門接起來
  b.grid(xs.length - 1, nP, (i, j) => { const q = FP[i][j], e = Math.max(0, (Math.abs(xs[i]) - xd + 0.05) / 0.05); return [xs[i], q[1] - e * e * 0.004, q[0] + e * e * 0.012]; }, { see, k: (i, j) => j >= 12 && j <= 14 && hood((xs[i] + xs[i + 1]) / 2) > 0.5 ? GL : j < 11 ? LE : j >= 16 && j < 20 ? PL : PL, c: (i, j) => j < 11 ? S.dash : j < 16 ? (hood(xs[i]) > 0.5 ? 0x0f0f11 : S.dash) : j < 19 ? S.low : j < 23 ? S.low : 0x141416 });
  // 縫線、飾條（金屬／木紋色的一條）、安全氣囊蓋的縫、手套箱
  for (const o of [-0.004, 0.004]) b.tube(xs.filter((x, i) => i % 2 === 0).map(x => { const q = face(x); return [x, lp(q[7][1], q[6][1], 0.5) + 0.0012, q[6][0] + 0.004 + o]; }), 0.0011, { k: LE, c: S.st, seg: 4, n: 90 });
  const strip = (x0, x1, dz) => { const L = []; for (let k = 0; k <= 12; k++) { const x = lp(x0, x1, k / 12), q = face(x); L.push([x, crest - 0.122, q[16][0] - 0.002 + (dz || 0)]); } b.sweep(L, rrect(0.0075, 0.02, 0.0035, 2), { k: ME, c: S.acc, n: 24, up: [0, 1, 0] }); };
  strip(-xd + 0.02, -0.205); if (sx + 0.27 < xd - 0.03) strip(sx + 0.262, xd - 0.015);
  if (!s.bus) { const gx0 = -xd + 0.07, gx1 = -0.24, gy = crest - 0.222, gz = zD - 0.004, L = rrect(gx1 - gx0, 0.135, 0.02, 4).map(q => [(gx0 + gx1) / 2 + q[0], gy + q[1], gz + Math.max(0, -q[1] - 0.03) * 0.2]); b.tube(L, 0.0021, { loop: true, k: PL, c: 0x0a0a0b, seg: 5, n: 70 }); b.box(T((gx0 + gx1) / 2, gy + 0.045, gz - 0.005), 0.085, 0.02, 0.014, 0.005, { k: GL, c: 0x1a1b1d, s: 3 }); b.box(T((gx0 + gx1) / 2, gy + 0.045, gz - 0.013), 0.06, 0.006, 0.003, 0.001, { k: ME, c: 0x9a9da3, s: 1 }); // 手套箱蓋、把手
    const ax = (gx0 + gx1) / 2; b.tube(rrect(0.3, 0.1, 0.02, 4).map(q => { const z = zD + 0.16 + q[1], t = cl((z - zD - 0.05) / (zF - zD - 0.06), 0, 1); return [ax + q[0], lp(crest, wsY(ax) - 0.006, sm(0, 1, t) * 0.75 + t * 0.25) + Math.sin((1 - t) * PI) * 0.006 + 0.0006, z]; }), 0.0012, { loop: true, k: PL, c: 0x0c0c0d, seg: 4, n: 60 }); }
  // 除霧出風口（擋風玻璃底下一長條）
  for (const q of s.cab ? [-0.62, -0.05, 0.55] : [-0.36, 0.34]) { const z = zF - 0.075, t = cl((z - zD - 0.05) / (zF - zD - 0.06), 0, 1), y = lp(crest + hh * Math.max(hood(q - 0.1), hood(q), hood(q + 0.1)), wsY(q) - 0.006, sm(0, 1, t) * 0.75 + t * 0.25) + 0.005; b.box(T(q, y, z, 0.1), 0.3, 0.004, 0.026, 0.0018, { k: PL, c: 0x111113, s: 2 }); for (let k = 0; k < 11; k++) b.box(T(q - 0.135 + k * 0.027, y + 0.002, z, 0.1), 0.0028, 0.004, 0.022, 0.001, { k: PL, c: 0x2b2c2f, s: 1 }); }
  /* ---- 儀表（錶框；錶面、指針由 cockpit.js 另外放） ---- */
  const cw = s.bus ? 0.15 : s.cab ? 0.098 : 0.083, gz = zD + 0.05, gy = crest + hh - 0.112, gm = T(sx, gy, gz, 0.22), gr = s.cab ? 0.052 : 0.045, gl = [];
  for (const q of s.bus ? [-0.15, 0.15] : [-cw, cw]) { b.lathe(gm.clone().multiply(T(q, 0, 0, -H2)), [[gr + 0.0075, 0.004], [gr + 0.0065, 0.012], [gr + 0.003, 0.0145], [gr, 0.012], [gr - 0.0005, 0.003]], 44, { k: ME, c: 0xaeb2b8, flip: true }); gl.push([q, 0, gr]); }
  s.gauge = { m: gm, d: gl, w: s.bus ? 0.17 : cw * 2 - gr * 2 - 0.022, h: gr * 1.9 };
  /* ---- 出風口、中控螢幕、按鈕、旋鈕 ---- */
  const vy = crest - 0.062, vz = x => face(x)[13][0] - 0.0115;
  if (!s.bus) { vent(b, T(-xd + 0.075, vy, vz(-xd + 0.09), 0, -0.06), 0.088, 0.046); if (sx + 0.3 < xd) vent(b, T(Math.min(xd - 0.055, sx + 0.315), vy, vz(xd - 0.03) , 0, 0.06), Math.min(0.088, (xd - sx - 0.262) * 1.5), 0.046); }
  const cz0 = zD - 0.054, ry = -0.0; // 中控台正面
  for (const q of [-0.049, 0.049]) vent(b, T(q, crest - 0.158, cz0 - 0.0085), 0.078, 0.036);
  const sh = s.sport ? 0.1 : 0.118, sw = s.cab ? 0.19 : 0.212, sy = crest + 0.012, sm0 = T(0, sy, zD - 0.026, 0.13, 0.12); b.box(sm0, sw, sh, 0.014, 0.0065, { k: GL, c: 0x0d0d0f, s: 4 }); b.box(sm0.clone().multiply(T(0, -sh * 0.16, 0.026)), sw * 0.86, sh * 0.62, 0.042, 0.014, { k: PL, c: 0x1c1d20, s: 4 }); b.tube(rrect(sw - 0.003, sh - 0.003, 0.0085, 4).map(p => { const v = new V3(p[0], p[1], -0.0062).applyMatrix4(sm0); return [v.x, v.y, v.z]; }), 0.0013, { loop: true, k: ME, c: 0x777b82, seg: 6, n: 80 }); for (const q of [-1, 1]) b.box(sm0.clone().multiply(T(q * sw * 0.24, -sh * 0.62, 0.03, 0.2)), 0.034, 0.05, 0.02, 0.007, { k: PL, c: 0x17181a, s: 3 }); s.screen = { m: sm0.clone().multiply(T(0, 0.002, -0.00725)), w: sw - 0.014, h: sh - 0.018 };
  const by = crest - 0.2; b.box(T(0, by, cz0 - 0.001), 0.2, 0.03, 0.006, 0.0028, { k: GL, c: 0x101012, s: 2 }); for (let k = 0; k < 7; k++) key(b, T((k - 3) * 0.0275, by, cz0 - 0.0045), 0.0245, 0.021, { c: k === 3 ? 0x9d1c1c : 0x1b1c1f, i: k === 3 ? 0xffd0c8 : 0xe9edf2 });
  for (let k = -1; k <= 1; k++) knob(b, T(k * 0.066, crest - 0.252, cz0 - 0.002, 0.2), k ? 0.019 : 0.0165, 0.018, { c: k < 0 ? 0x7fb7ff : k > 0 ? 0xff7a66 : 0xf4f4f4 });
  if (!s.cab) { b.lathe(T(sx - 0.235, crest - 0.185, zD - 0.004, -H2), [[0.0165, 0.001], [0.0165, 0.005], [0.0145, 0.0068], [0.0125, 0.006], [0.0118, 0.0048], [0, 0.0048]], 28, { k: (i, j) => j < 3 ? ME : GL, c: (i, j) => j < 3 ? 0xb5b8be : 0x191a1c, flip: true }); b.box(T(sx - 0.235, crest - 0.185, zD - 0.0092), 0.0016, 0.007, 0.0008, 0.0003, { k: EM, c: 0xff8a4a, s: 1 }); } // 啟動鈕
  for (let k = 0; k < 3; k++) key(b, T(Math.min(xd - 0.05, sx + 0.2 + k * 0.028), crest - 0.2, zD - 0.0035), 0.023, 0.02, { c: 0x1b1c1f, i: k ? 0xe9edf2 : 0xffb04a });
  /* ---- 方向盤柱、撥桿 ---- */
  const wc = s.wh, wt = wc.tilt, n0 = [0, Math.sin(wt), -Math.cos(wt)], along = (d, x, y) => [wc.x + (x || 0), wc.y - n0[1] * d + (y || 0) * Math.cos(wt), wc.z - n0[2] * d + (y || 0) * Math.sin(wt)];
  b.sweep([along(0.028), along(0.07), along(0.13), along(0.2)], rrect(0.1, 0.082, 0.03, 5), { k: PL, c: 0x1c1d1f, n: 10, up: [0, 1, 0], sc: t => 0.86 + 0.24 * sm(0, 0.5, t) });
  for (const q of [1, -1]) { const p = [along(0.062, q * 0.05), along(0.06, q * 0.085, 0.004), along(0.052, q * 0.125, 0.012), along(0.046, q * 0.158, 0.02)]; b.sweep(p, rrect(0.017, 0.012, 0.005, 3), { k: PL, c: 0x202124, n: 14, up: [0, 0, 1], sc: t => t < 0.12 ? 1.25 : 0.8 + 0.35 * sm(0.55, 0.75, t) }); const tip = along(0.0455, q * 0.152, 0.019); b.box(T(tip[0], tip[1], tip[2], wt * -1, 0, q * 0.16), 0.02, 0.0165, 0.0125, 0.005, { k: PL, c: 0x141517, s: 3 }); b.box(T(tip[0] - q * 0.022, tip[1] - 0.004, tip[2] - 0.0035, -wt, 0, q * 0.16), 0.012, 0.0026, 0.0012, 0.0005, { k: EM, c: 0xdfe4ea, s: 1 }); }
  /* ---- 中央鞍座：排檔、手煞車、杯架、扶手 ---- */
  const cwd = s.cab ? 0.2 : 0.102, zc0 = zD + 0.12, zc1 = E[2] - (s.cab ? 0.05 : 0.36), yt = z => { const t = cl((zc0 - z) / (zc0 - zc1), 0, 1), seatY = E[1] - 0.72; return lp(crest - 0.315, Math.min(crest - 0.33, seatY + (s.cab ? 0.0 : 0.11)), sm(0, 0.42, t)); };
  if (!s.bus) {
    const CP = [[-1, -9], [-1.02, 0.6], [-1, 0.14], [-0.97, 0.05], [-0.9, 0.012], [-0.8, 0], [-0.4, -0.003], [0, -0.004], [0.4, -0.003], [0.8, 0], [0.9, 0.012], [0.97, 0.05], [1, 0.14], [1.02, 0.6], [1, -9]], zs = []; for (let k = 0; k <= 16; k++) zs.push(lp(zc0, zc1, k / 16)); zs.push(zc1 - 0.012, zc1 - 0.018);
    b.grid(CP.length - 1, zs.length - 1, (i, j) => { const q = CP[i], z = zs[j], y = yt(z), e = j === zs.length - 1 ? 0.06 : j === zs.length - 2 ? 0.012 : 0, yy = q[1] === -9 ? fl : y - q[1] * Math.min(0.2, y - fl) - e; return [q[0] * cwd, yy, z]; }, { see: [0, crest + 0.3, E[2] + 0.1], k: PL, /* 不用亮面：太陽一照整片變白 */ c: i => i > 4 && i < 10 ? 0x161618 : S.low });
    b.grid(1, 6, (i, j, u, v) => [lp(-cwd, cwd, u), lp(yt(zc1) - 0.06, fl, v), zc1 - 0.018], { see: [0, crest, zc1 - 1], k: PL, c: S.low });
    for (const q of [-1, 1]) b.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(t => { const z = lp(zD - 0.02, zc1 + 0.03, t); return [q * cwd * 0.84, yt(z) + 0.0015, z]; }), 0.0024, { k: ME, c: S.acc, seg: 6, n: 26 });
    const gz1 = s.wh.z - (s.cab ? 0.04 : 0.15), gy1 = yt(gz1), gx = s.cab ? 0.06 : 0.012, st = s.cab ? 0.27 : s.sport ? 0.1 : 0.115; // 排檔桿
    b.box(T(gx, gy1 + 0.002, gz1), 0.092, 0.008, 0.12, 0.0035, { k: ME, c: 0x9da0a6, s: 3 }); b.box(T(gx, gy1 + 0.005, gz1), 0.082, 0.008, 0.11, 0.0035, { k: GL, c: 0x111113, s: 3 });
    b.grid(28, 9, (i, j, u, v) => { const a = u * TAU, r = lp(0.036, 0.0085, Math.pow(v, 0.75)) * (1 + 0.1 * Math.cos(a * 4) * (1 - v)) + 0.0028 * Math.sin(v * 19) * (1 - v * 0.6); return [gx + Math.cos(a) * r * 1.0, gy1 + 0.008 + v * st * 0.55, gz1 + Math.sin(a) * r * 1.22 - v * 0.008]; }, { cu: true, k: LE, c: 0x1b1b1d }); // 皮套
    b.tube([[gx, gy1 + st * 0.5, gz1 - 0.008], [gx, gy1 + st * 0.8, gz1 - 0.012], [gx, gy1 + st, gz1 - 0.014]], 0.0058, { k: ME, c: 0xc2c5ca, seg: 10, n: 6 }); s.knob = [gx, gy1 + st + 0.026, gz1 - 0.016]; b.lathe(T(gx, gy1 + st - 0.012, gz1 - 0.014, -0.06), [[0, 0], [0.011, 0.001], [0.0145, 0.008], [0.0195, 0.022], [0.0235, 0.038], [0.0225, 0.05], [0.0165, 0.0585], [0.008, 0.0615], [0, 0.062]], 26, { k: (i, j) => j < 2 ? ME : j > 5 ? GL : LE, c: (i, j) => j < 2 ? 0xb9bcc2 : 0x18181a });
    if (!s.cab) {
      const hz = zc0 - 0.36 * 1, cupz = s.wh.z - 0.29; for (const q of [-0.043, 0.043]) b.lathe(T(q, yt(cupz) + 0.0015, cupz), [[0.0405, 0], [0.0395, 0.0035], [0.0365, 0.004], [0.0345, 0.001], [0.034, -0.045], [0.031, -0.052], [0, -0.053]], 30, { k: (i, j) => j < 2 ? ME : PL, c: (i, j) => j < 3 ? 0x8f9298 : 0x0b0b0c, flip: true });
      const pz = cupz - 0.2; b.sweep([[0.055, yt(pz) + 0.004, pz - 0.09], [0.055, yt(pz) + 0.022, pz - 0.02], [0.055, yt(pz) + 0.045, pz + 0.08], [0.055, yt(pz) + 0.051, pz + 0.105]], rrect(0.028, 0.024, 0.011, 4), { k: LE, c: 0x1d1d1f, n: 16, sc: t => 0.8 + 0.2 * sm(0.2, 0.5, t) }); b.lathe(T(0.055, yt(pz) + 0.0535, pz + 0.111, 1.35), [[0.0075, 0], [0.0075, 0.008], [0.006, 0.0105], [0, 0.011]], 16, { k: ME, c: 0xb9bcc2 }); // 手煞車
      if (zc1 < pz - 0.05) b.box(T(-0.02, yt(zc1 + 0.1) + 0.035, zc1 + 0.1), 0.135, 0.062, 0.24, 0.022, { k: LE, c: S.bol, s: 4 });
    } else { b.box(T(-0.12, yt(gz1) + 0.03, gz1 - 0.05), 0.1, 0.06, 0.16, 0.012, { k: PL, c: 0x232427, s: 3 }); for (let k = 0; k < 4; k++) key(b, T(-0.12, yt(gz1) + 0.063, gz1 - 0.1 + k * 0.034, H2), 0.07, 0.024, { c: k ? 0x1b1c1f : 0xc0a11a, i: 0xe9edf2 }); }
  } else { // 公車：投幣箱／刷卡機、開門開關盒
    b.box(T(-0.02, 0.98, zD - 0.12), 0.26, 0.72, 0.28, 0.03, { k: PL, c: 0x3c3f45, s: 4 }); b.box(T(-0.02, 1.36, zD - 0.13, 0.35), 0.24, 0.09, 0.22, 0.02, { k: PL, c: 0x2a2c31, s: 3 }); b.box(T(-0.02, 1.412, zD - 0.16, 0.35), 0.12, 0.006, 0.07, 0.002, { k: EM, c: 0x3fd67a, s: 1 }); b.box(T(-0.02, 1.404, zD - 0.065, 0.35), 0.1, 0.012, 0.016, 0.004, { k: ME, c: 0xb9bcc2, s: 2 });
    for (let k = 0; k < 10; k++) key(b, T(sx - 0.34 + (k % 5) * 0.034, crest - 0.06 - Math.floor(k / 5) * 0.034, face(sx - 0.3)[13][0] - 0.003), 0.028, 0.026, { c: k === 0 ? 0xb01c1c : k === 1 ? 0x1c7a35 : 0x1b1c1f, i: 0xe9edf2 });
  }
  /* ---- 車門（腰線以下）：上緣捲進來、布飾板、扶手、把手、開關、喇叭、置物槽 ---- */
  const zB = s.win[0][0], arm0 = zB + 0.05, arm1 = zD - 0.1, aY = z => yb(z) - (s.tall ? 0.2 : 0.235), doorP = (z, side) => { const x = wb(z), y = yb(z), a = side ? 0 : sm(arm0 - 0.02, arm0 + 0.09, z) * (1 - sm(arm1 - 0.1, arm1 + 0.02, z)) * 0.062, A = aY(z), f = fl + 0.015; return [[0, y + 0.004], [0.018, y + 0.011], [0.036, y + 0.0105], [0.05, y + 0.002], [0.057, y - 0.016], [0.056, y - 0.045], [0.047, y - 0.07], [0.044, y - 0.085], [0.042, lp(y, A, 0.6)], [0.044, A + 0.03], [0.046 + a * 0.25, A + 0.012], [0.048 + a * 0.75, A + 0.003], [0.05 + a, A - 0.006], [0.052 + a, A - 0.022], [0.05 + a * 0.85, A - 0.04], [0.046 + a * 0.3, A - 0.055], [0.044, A - 0.075], [0.046, lp(A - 0.075, f, 0.35)], [0.05, f + 0.17], [0.06 + a * 0.25, f + 0.15], [0.062 + a * 0.25, f + 0.13], [0.058, f + 0.06], [0.05, f]].map(q => [Math.max(0.02, x - q[0]), Math.max(f, q[1])]); };
  const zEnd = s.bus ? 3.75 : zRe, sides = s.bus ? [1] : [1, -1];
  for (const q of sides) {
    const zs = []; for (let k = 0; k <= 26; k++) zs.push(lp(zF - 0.03, zB, k / 26)); if (!s.two || s.cab) for (let k = 1; k <= 18; k++) zs.push(lp(zB, zEnd, k / 18)); else for (let k = 1; k <= 8; k++) zs.push(lp(zB, zEnd, k / 8));
    const R = zs.map(z => doorP(z, z < zB)); b.grid(22, zs.length - 1, (i, j) => [q * R[j][i][0], R[j][i][1], zs[j]], { see: [0, crest, E[2]], k: (i, j) => i < 5 ? LE : i < 9 ? FA : i < 15 ? LE : PL, c: (i, j) => i < 6 ? S.dash : i < 10 ? S.ins : i < 16 ? (i < 14 ? S.bol : S.low) : S.low });
    const A = aY(arm1 - 0.2), ax = wb(arm1 - 0.2), hz = arm1 - 0.06;
    b.tube([[q * (ax - 0.05), A + 0.07, hz], [q * (ax - 0.066), A + 0.072, hz - 0.015], [q * (ax - 0.068), A + 0.076, hz - 0.06], [q * (ax - 0.05), A + 0.078, hz - 0.085]], 0.0065, { k: ME, c: 0xc2c5ca, seg: 10, n: 16 }); b.box(T(q * (ax - 0.043), A + 0.073, hz - 0.042), 0.008, 0.034, 0.12, 0.0035, { k: GL, c: 0x131315, s: 3 }); // 內門把
    for (let k = 0; k < (q > 0 ? 4 : 1); k++) b.box(T(q * (ax - 0.088), A + 0.0085, arm1 - 0.13 - k * 0.026 + (k > 1 ? -0.008 : 0), 0.18), 0.02, 0.009, 0.02, 0.0035, { k: GL, c: 0x17181a, s: 3 }); // 電動窗開關
    b.grid(40, 12, (i, j, u, v) => { const r = v * 0.066, a = u * TAU; return [q * (wb(zD - 0.12) - 0.047 - (j % 2 ? 0.0028 : 0) - 0.003), fl + 0.27 + Math.sin(a) * r, zD - 0.14 + Math.cos(a) * r]; }, { cu: true, see: [0, crest, E[2]], k: PL, c: (i, j) => j < 2 ? 0x55585e : (i + j) % 2 ? 0x484b51 : 0x08080a }); b.tube(rrect(0.14, 0.14, 0.07, 8).map(p => [q * (wb(zD - 0.12) - 0.051), fl + 0.27 + p[0], zD - 0.14 + p[1]]), 0.0042, { loop: true, k: ME, c: 0x7d8187, seg: 8, n: 72 }); // 喇叭：一格一格的網子、外圈
    if (!s.bus) { const pz = (zB + arm1) / 2 + 0.02, px = wb(pz) - 0.066, py = fl + 0.15, pl = Math.max(0.3, (arm1 - zB) * 0.62); b.box(T(q * px, py, pz, 0, 0, q * 0.1), 0.05, 0.13, pl, 0.02, { k: PL, c: S.low, s: 4, def: (x, y, z) => [x * (1 - 0.25 * sm(0.02, -0.06, y)), y + 0.018 * sm(0, pl / 2, z), z] }); b.box(T(q * (px + 0.004), py + 0.0665, pz, 0.12, 0, q * 0.1), 0.03, 0.006, pl * 0.88, 0.0028, { k: PL, c: 0x08080a, s: 2 }); b.tube([[q * (px - 0.02), py + 0.063, pz - pl * 0.47], [q * (px - 0.024), py + 0.066, pz], [q * (px - 0.02), py + 0.08, pz + pl * 0.47]], 0.0028, { k: ME, c: S.acc, seg: 6, n: 20 }); b.lathe(T(q * (px + 0.002), py + 0.04, pz - pl * 0.26), [[0, 0.135], [0.0125, 0.135], [0.0125, 0.118], [0.0145, 0.112], [0.03, 0.085], [0.031, 0.03], [0.029, -0.02], [0, -0.02]], 20, { k: (i, j) => j < 3 ? PL : GL, c: (i, j) => j < 3 ? 0x2f6fb8 : j < 5 ? 0x9fb6c2 : 0x7f97a4 }); } // 車門置物槽，插一瓶水
    b.lathe(T(q * (wb(zB + 0.09) - 0.03), yb(zB + 0.09) + 0.011, zB + 0.09), [[0.0055, 0], [0.0055, 0.012], [0.0042, 0.0155], [0, 0.016]], 12, { k: GL, c: 0x1b1c1e });
    if (s.bus) continue;
    for (const z of [zB + 0.015]) { const R2 = doorP(z, true); b.tube(R2.map(p => [q * (p[0] - 0.0012), p[1] + 0.0004, z]), 0.0026, { k: PL, c: 0x060607, seg: 6, n: 46 }); }
  }
  /* ---- 柱子：從玻璃邊到側窗邊的弧面飾板 ---- */
  const pillar = (a0, a1, c0, c1, th, o) => { const PR = [[0, 0], [0.0, 0.55], [0.1, 0.86], [0.28, 1], [0.5, 1.04], [0.72, 1], [0.9, 0.86], [1, 0.55], [1, 0]]; b.grid(PR.length - 1, 10, (i, j, u, v) => { v = v * 1.06 - 0.025; const A = [0, 1, 2].map(k => lp(a0[k], a1[k], v)), B = [0, 1, 2].map(k => lp(c0[k], c1[k], v)), m = [(A[0] + B[0]) / 2, 0, (A[2] + B[2]) / 2], nx = -m[0], nz = (o.cz !== undefined ? o.cz : E[2]) - m[2], l = Math.hypot(nx, nz), q = PR[i]; const tk = th * (1 - 0.92 * sm(0.86, 1, v) - 1.3 * sm(0.99, 1.035, v)); /* 頂端收到內襯後面，不會刺出一個小尖角 */ return [lp(A[0], B[0], q[0]) + nx / l * q[1] * tk, lp(A[1], B[1], q[0]), lp(A[2], B[2], q[0]) + nz / l * q[1] * tk]; }, { see: [0, crest + 0.2, o.cz !== undefined ? o.cz : E[2]], k: o.k === undefined ? FA : o.k, c: o.c || S.liner }); };
  const w0 = s.win[0], tF = s.cab ? tl(w0[1]) : [ws.t[0], ws.t[1]], liner = S.liner;
  const round = (pts, at, r) => { const out = []; pts.forEach((p, i) => { if (!at.includes(i)) { out.push(p); return; } const a = new V3(...pts[i - 1]), b0 = new V3(...p), c = new V3(...pts[i + 1]), A = a.sub(b0), C = c.sub(b0), la = Math.min(r, A.length() * 0.4), lc = Math.min(r, C.length() * 0.4); A.normalize(); C.normalize(); const p0 = b0.clone().addScaledVector(A, la), p2 = b0.clone().addScaledVector(C, lc); for (let k = 0; k <= 5; k++) { const t = k / 5, v = p0.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(b0, 2 * t * (1 - t)).addScaledVector(p2, t * t); out.push([v.x, v.y, v.z]); } }); return out; }; // 把轉角磨圓
  const rb = (pts, r, o) => b.tube(pts, r || 0.0065, Object.assign({ k: PL, c: 0x0b0b0c, seg: 6, n: 18 }, o)); // 玻璃邊的橡膠條
  for (const q of [1, -1]) {
    const fb = s.cab ? [q * wb(0), yb(0), w0[1]] : s.open ? [q * (wb(zF - 0.05) - 0.004), yb(zF - 0.05), zF - 0.05] : [q * (wb(zF - 0.075) - 0.0), yb(zF - 0.075), zF - 0.075], ft = s.cab ? [q * tF[0], tF[1], w0[1]] : s.open ? [q * (ws.t[0] - 0.006), ws.t[1] - 0.004, zH - 0.016] : [q * (ws.t[0] + 0.012), ws.t[1] + 0.002, zH - 0.05], wsb = [q * (ws.b[0] - (s.cab ? 0 : 0.018)), ws.b[1], ws.b[2]], wst = [q * (ws.t[0] - (s.cab ? 0 : 0.03)), ws.t[1] + (s.cab ? 0 : 0.018), ws.t[2] + 0.012], fb0 = s.bus ? [q * 1.2, 1.02, 5.41] : fb;
    pillar(wsb, s.open ? [wst[0], ws.t[1] - 0.004, ws.t[2] + 0.005] : wst, fb0, ft, s.cab ? 0.05 : s.open ? 0.016 : 0.026, { c: s.open ? 0x3b3d42 : liner, k: s.open ? LE : FA, cz: E[2] + 0.2 }); if (q > 0) rb(round([wsb, wst, [ws.t[0] * 0.6, ws.t[1] + ws.arch * 0.66 + 0.006, ws.t[2] + 0.012], [0, ws.t[1] + ws.arch + 0.006, ws.t[2] + 0.012], [-ws.t[0] * 0.6, ws.t[1] + ws.arch * 0.66 + 0.006, ws.t[2] + 0.012], [-wst[0], wst[1], wst[2]], [-wsb[0], wsb[1], wsb[2]]], [1, 5], 0.05), s.open ? 0.0135 : 0.0072, s.open ? { n: 130, seg: 12, k: LE, c: 0x1b1c1f } : { n: 110, seg: 8 });
    const side = s.win.map(w => [w[1], w[0]]).reduce((a, w) => a.concat(w), []).map(z => { const zz = Math.min(z, s.cab ? z : zH - 0.06), t = tl(zz); return [q * t[0], t[1], zz]; }).filter((p, i, a) => !i || Math.hypot(p[2] - a[i - 1][2]) > 0.02); if (!(s.bus && q < 0)) rb(s.open ? [fb, [(fb[0] + ft[0]) / 2, (fb[1] + ft[1]) / 2, (fb[2] + ft[2]) / 2], ft] : round([fb, side[0]].concat(side.slice(1)), [1], 0.06), 0.0072, { n: 70, seg: 8 });
    if (s.open) continue;
    if (s.bus && q < 0) continue;
    // B 柱、C 柱
    const P = z => [q * wb(z), yb(z) + 0.002, z], Q = z => { const t = tl(z); return [q * t[0], t[1], z]; };
    if (s.cab) { const zr = s.bus ? 3.72 : s.zR; pillar(P(w0[0]), Q(w0[0]), [q * (wb(0) - 0.0), yb(0) + 0.002, zr], [q * tl(0)[0], tl(0)[1], zr], 0.03, { c: S.low, k: PL }); rb([P(w0[0]), Q(w0[0])]); }
    for (const [za, zb] of s.pil) { pillar(P(zb), Q(zb), P(za), Q(za), 0.03, { k: FA }); rb([P(zb), Q(zb)]); rb([P(za), Q(za)]); }
    if (!s.cab) { // 車尾側板：側窗後緣到後擋玻璃
      const zt = s.zT, rG = [q * (wb(zt) - s.C.wi - 0.05), s.C.yr - 0.085, zt], rB = [q * (wb(s.zR) - 0.07), yb(s.zR) + 0.01, s.zR + 0.02]; pillar(P(zt), Q(zt), rB, rG, 0.02, { k: FA, cz: zt + 0.6 }); rb([P(zt), Q(zt)]); rb([rB, rG]);
    }
    // 安全帶：從 B 柱上的扣環拉下來
    const bz = s.pil.length ? (s.pil[0][0] + s.pil[0][1]) / 2 : w0[0] - 0.05, top = tl(bz), bx = q * (top[0] - 0.035), byT = lp(yb(bz), top[1], 0.72); b.box(T(bx, byT, bz, 0, 0, q * -0.25), 0.012, 0.06, 0.05, 0.006, { k: PL, c: 0x1a1b1d, s: 3 }); b.tube(rrect(0.05, 0.026, 0.009, 4).map(p => [bx - q * 0.012, byT + p[1], bz + p[0]]), 0.0035, { loop: true, k: ME, c: 0xb9bcc2, seg: 7, n: 36 });
    const lo = [q * (wb(bz) - 0.065), fl + 0.12, bz - 0.01], mid = [q * (wb(bz) - 0.072), lp(byT, fl, 0.5), bz]; b.grid(2, 14, (i, j, u, v) => { const x = v < 0.5 ? lp(bx - q * 0.014, mid[0], v * 2) : lp(mid[0], lo[0], v * 2 - 1), y = lp(byT - 0.004, lo[1], v); return [x - q * Math.sin(v * PI) * 0.01, y, bz + (u - 0.5) * 0.046 - Math.sin(v * PI) * 0.006]; }, { see: [0, crest, E[2]], k: FA, c: 0x2c2d31 });
  }
  /* ---- 車頂內襯、遮陽板、後視鏡、室內燈、拉把 ---- */
  const rY = s.roof;
  if (!s.open) {
    const zf0 = ws.t[2] + 0.004, zr0 = s.bus ? 3.6 : s.cab ? s.zR : s.zT, SE = a => Math.pow(Math.max(0, 1 - Math.pow(a, 5)), 0.2), us = [], vs = []; for (let i = 0; i <= 22; i++) { const u = i / 11 - 1; us.push(Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.7))); } for (let i = 0; i <= 20; i++) { const u = i / 10 - 1; vs.push(Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.7))); }
    b.grid(22, 20, (i, j) => { const u = us[i], v = vs[j], z = lp(zf0, zr0, (v + 1) / 2), t = s.cab ? tl(z) : z > zH - 0.06 ? [lp(ws.t[0] + 0.012, ws.t[0] - 0.04, sm(zH - 0.06, zf0, z)), ws.t[1]] : tl(z), ar = v < 0 ? ws.t[1] + ws.arch * (1 - u * u) : (s.cab ? t[1] : s.C.yr - 0.09 + 0.06 * (1 - u * u)), ye = lp(t[1], ar, Math.pow(Math.abs(v), 4)); return [u * t[0], ye + (rY - ye) * SE(Math.abs(u)) * SE(Math.abs(v) * (s.bus && v > 0 ? 0 : 1)), z]; }, { see: [0, crest, E[2]], k: FA, c: liner, uv: (u, v) => [us[Math.round(u * 22)] * 0.62, lp(zf0, zr0, (vs[Math.round(v * 20)] + 1) / 2)] });
    const vz1 = zf0 - 0.1, vy1 = Math.min(rY - 0.008, ws.t[1] + ws.arch + (s.cab ? 0.1 : 0.002)), vw = s.cab ? 0.5 : Math.min(0.36, ws.t[0] - 0.14); // 遮陽板
    for (const q of [1, -1]) { const x = q * (s.cab ? 0.55 : 0.1 + vw / 2 + 0.02); const vm = T(x, vy1 - (s.cab ? 0.012 : 0.006), vz1, s.cab ? 0.5 : -0.05, 0, q * -0.05), vd = s.cab ? 0.135 : 0.118; slab(b, vm, vw, vd, 0.0125, 0.026, { k: FA, c: liner }); slab(b, vm.clone().multiply(T(-q * vw * 0.06, -0.0072, 0.002)), 0.125, 0.062, 0.004, 0.009, { k: PL, c: s.sport || s.open ? 0x2c2d31 : 0x8f8b80 }); b.box(vm.clone().multiply(T(-q * vw * 0.06, -0.0098, 0.026)), 0.03, 0.002, 0.004, 0.0009, { k: PL, c: 0x3c3d40, s: 2 }); slab(b, vm.clone().multiply(T(q * vw * 0.33, -0.0067, 0.004)), 0.062, 0.05, 0.0012, 0.003, { k: PL, c: s.sport || s.open ? 0x8b887f : 0xd9d6c8 }); (s.tags || (s.tags = [])).push({ m: vm.clone().multiply(T(q * vw * 0.33, -0.0082, 0.004, -H2)), w: 0.058, h: 0.046 }); b.tube([[x + q * vw * 0.5, vy1 - 0.004, vz1 + vd * 0.5 + 0.004], [x + q * (vw * 0.5 + 0.026), vy1 - 0.001, vz1 + vd * 0.5 + 0.006], [x + q * (vw * 0.5 + 0.036), vy1 + 0.02, vz1 + vd * 0.5 + 0.006]], 0.0048, { k: PL, c: 0x3a3b3f, seg: 8, n: 12 }); b.tube([[x - vw * 0.46, vy1 - 0.008, vz1 + (s.cab ? 0.074 : 0.066)], [x + vw * 0.46, vy1 - 0.008 - q * 0.0, vz1 + (s.cab ? 0.074 : 0.066)]], 0.004, { k: PL, c: 0x3a3b3f, seg: 8, n: 2 }); b.tube(rrect(vw - 0.014, (s.cab ? 0.135 : 0.118) - 0.014, 0.021, 5).map(p => { const v = new V3(p[0], -0.0064, p[1]).applyEuler(new EU(s.cab ? 0.5 : -0.05, 0, q * -0.05, 'YXZ')); return [x + v.x, vy1 - (s.cab ? 0.012 : 0.006) + v.y, vz1 + v.z]; }), 0.0011, { loop: true, k: FA, c: s.sport || s.open ? 0x34353a : 0x77746b, seg: 4, n: 60 }); }
    const lz = zf0 - 0.2; b.box(T(0, rY - 0.012, lz), 0.15, 0.022, 0.11, 0.009, { k: PL, c: s.sport ? 0x232427 : 0xa3a198, s: 4 }); b.box(T(0, rY - 0.0235, lz - 0.008), 0.09, 0.004, 0.05, 0.0018, { k: PL, c: 0xe6e4da, s: 2 }); for (const q of [-1, 1]) key(b, T(q * 0.035, rY - 0.0235, lz + 0.036, H2), 0.026, 0.014, { c: 0x2a2b2e, i: 0xe9edf2 }); // 室內燈
    for (const q of [1, -1]) for (const z of s.two ? [lp(w0[0], w0[1], 0.42)] : [lp(w0[0], w0[1], 0.35), lp(s.win[1][0], s.win[1][1], 0.5)]) { if (q > 0 && z === lp(w0[0], w0[1], 0.35) && !s.cab) continue; if (s.bus && q < 0) continue; const t = tl(z), x = q * (t[0] - 0.035), y = t[1] + (s.cab ? 0.05 : 0.012); b.tube([[x + q * 0.012, y + 0.018, z - 0.085], [x - q * 0.006, y, z - 0.07], [x - q * 0.012, y - 0.008, z], [x - q * 0.006, y, z + 0.07], [x + q * 0.012, y + 0.018, z + 0.085]], 0.0085, { k: PL, c: s.sport ? 0x2a2b2e : 0xa3a198, seg: 9, n: 20 }); } // 拉把
  }
  /* 車內後視鏡＋行車記錄器（鏡頭朝前）＋ eTag */
  const gsl = y => { const t = (y - ws.b[1]) / (ws.t[1] - ws.b[1]); return lp(ws.b[2], ws.t[2], t); }, my = s.cab ? ws.t[1] + 0.02 : ws.t[1] + ws.arch - (s.sport || s.open ? 0.04 : 0.05), mz = s.cab ? ws.t[2] - 0.12 : gsl(my) - 0.085, mw = s.cab ? 0.28 : 0.225;
  if (!s.cab) { const mm = T(0, my, mz, 0.1, -0.2); b.tube(rrect(mw - 0.0115, 0.0505, 0.0138, 6).map(p => { const v = new V3(p[0], p[1], -0.0146).applyMatrix4(mm); return [v.x, v.y, v.z]; }), 0.0026, { loop: true, k: GL, c: 0x0c0c0d, seg: 7, n: 84 }); b.box(mm, mw, 0.062, 0.03, 0.0145, { k: PL, c: 0x131315, s: 5 }); b.tube([[0, my + 0.006, mz + 0.014], [0, my + 0.016, mz + 0.05], [0, my + 0.03, gsl(my + 0.03) - 0.006]], 0.0075, { k: PL, c: 0x1a1b1d, seg: 10, n: 10 }); b.lathe(T(0, my + 0.03, gsl(my + 0.03) - 0.004, H2 - 0.5), [[0, 0], [0.019, 0], [0.02, -0.004], [0.013, -0.011], [0, -0.012]], 20, { k: PL, c: 0x1a1b1d }); s.mirror = { m: mm.clone().multiply(T(0, 0, -0.0156)), w: mw - 0.0145, h: 0.0475, r: 0.0124 }; } else if (!s.bus) b.sweep([[0, ws.t[1] + 0.016, ws.t[2] - 0.004], [0, ws.t[1] + 0.012, ws.t[2] - 0.022], [0, ws.t[1] + 0.002, ws.t[2] - 0.03], [0, ws.t[1] + 0.006, ws.t[2] - 0.038]], rrect(0.012, 0.006, 0.0024, 3), { k: PL, c: 0x2b2d31, n: 14 });
  { const dx = s.cab ? 0.3 : -0.09, dy = s.cab ? ws.t[1] - 0.04 : my + 0.004, dz = gsl(dy) - 0.04; b.box(T(dx, dy, dz), 0.078, 0.036, 0.03, 0.009, { k: PL, c: 0x161719, s: 4 }); b.lathe(T(dx, dy, dz + 0.015, H2), [[0.0135, 0], [0.0135, 0.007], [0.011, 0.0085], [0.0095, 0.004], [0, 0.0045]], 22, { k: (i, j) => j < 2 ? PL : GL, c: 0x101112 }); b.box(T(dx, dy, dz - 0.0153), 0.044, 0.024, 0.0012, 0.0005, { k: EM, c: 0x24425e, s: 1 }); b.box(T(dx + 0.03, dy + 0.009, dz - 0.0156), 0.003, 0.003, 0.0012, 0.0005, { k: EM, c: 0xff3a2a, s: 1 }); b.tube([[dx - 0.02, dy + 0.016, dz], [dx - 0.04, dy + 0.03, gsl(dy + 0.03) - 0.008], [dx - (s.cab ? 0.1 : 0.16), ws.t[1] + ws.arch * 0.8, ws.t[2] + 0.004]], 0.0018, { k: PL, c: 0x0c0c0d, seg: 5, n: 14 }); } // 行車記錄器和它的電線
  { const ty = lp(ws.b[1], ws.t[1], 0.86), tx = (s.cab ? 0.78 : ws.t[0] * 0.62) * -1; b.box(T(tx, ty, gsl(ty) - 0.004, -Math.atan2(ws.b[2] - ws.t[2], ws.t[1] - ws.b[1])), 0.085, 0.022, 0.0012, 0.0005, { k: PL, c: 0xd8dde2, s: 1 }); b.box(T(tx, ty, gsl(ty) - 0.0048, -Math.atan2(ws.b[2] - ws.t[2], ws.t[1] - ws.b[1])), 0.05, 0.007, 0.0008, 0.0003, { k: PL, c: 0x2f7f4f, s: 1 }); } // 國道 eTag 貼紙
  s.hang = s.bus ? null : s.cab ? [0, ws.t[1] + 0.004, ws.t[2] - 0.03] : [0, my - 0.028, mz - 0.004];
  /* ---- 地板、腳踏墊、踏板 ---- */
  const zfl1 = s.two ? (s.cab ? s.zR : s.zT) : s.zR + 0.1, fy = s.fy = z => fl + 0.17 * Math.pow(sm(zD - 0.04, zD + 0.34, z), 1.3), drop1 = E[1] - 0.67 - fl - 0.14, zA = Math.min(zD + 0.12, E[2] - 0.06 + Math.sqrt(Math.max(0.2, 0.585 - drop1 * drop1))); s.ped = { z: zA, x: [sx + 0.155, sx - 0.085] }; b.grid(14, 30, (i, j, u, v) => { const z = v < 0.4 ? lp(zD + 0.34, zD - 0.06, v / 0.4) : lp(zD - 0.06, zfl1, (v - 0.4) / 0.6), x = lp(-1, 1, u) * (wb(z) - 0.026); return [x, fy(z) + 0.004 * Math.sin(x * 21) * Math.sin(z * 17), z]; }, { see: [0, crest, E[2]], k: CA, c: S.car });
  for (const q of [sx, -sx]) { const zm = s.wh.z - 0.06; b.box(T(q, fl + 0.016, zm - 0.02), 0.4, 0.012, 0.46, 0.005, { k: PL, c: 0x161617, s: 2, def: (x, y, z) => [x * (1 - 0.12 * sm(0, 0.23, z)), y + 0.1 * Math.pow(Math.max(0, z - 0.06) / 0.17, 1.6) * 0.4 + 0.004 * Math.cos(x * 180) * (Math.abs(z) < 0.2 ? 1 : 0), z] }); }
  { const pz = zA + 0.135, py = fy(pz) + 0.085; for (const [dx, w, h, c] of s.cab || s.sport ? [[-0.11, 0.05, 0.12, 0], [0.01, 0.07, 0.06, 1], [0.12, 0.065, 0.06, 1]] : [[-0.1, 0.05, 0.14, 0], [0.04, 0.12, 0.06, 1]]) { b.box(T(sx + dx, py, pz, 0.7), w, h, 0.014, 0.006, { k: PL, c: 0x0e0e0f, s: 3 }); for (let k = 0; k < 3; k++) b.box(T(sx + dx, py - h * 0.28 + k * h * 0.28, pz - 0.009 + (k - 1) * h * 0.18, 0.7), w * 0.8, h * 0.1, 0.004, 0.0015, { k: ME, c: 0x9a9da3, s: 1 }); b.tube([[sx + dx, py + 0.01, pz + 0.012], [sx + dx, py + 0.08, pz + 0.06], [sx + dx, py + 0.18, pz + 0.09]], 0.007, { k: ME, c: 0x4a4c50, seg: 8, n: 8 }); } }
  /* ---- 座椅 ---- */
  const shy = E[1] - 0.755, sD = E[2] + 0.1, lean = s.sport ? 0.42 : s.cab ? 0.12 : 0.28, sH = s.sport || s.open ? 0.5 : Math.min(0.62, 0.62), base = Math.max(fl + 0.1, shy);
  for (const q of s.bus ? [sx] : [sx, -sx]) seat(b, T(q, base, sD), S, { w: s.cab ? 0.5 : 0.5, h: sH, l: 0.5, lean, sport: s.sport, k2: s.sport || s.open || S.seat === SCH.beige.seat ? LE : FA });
  for (const q of s.bus ? [sx] : [sx, -sx]) { const x = q + (q > 0 ? -1 : 1) * 0.262; b.tube([[x, base - 0.06, sD - 0.18], [x, base + 0.02, sD - 0.165]], 0.006, { k: PL, c: 0x18191b, seg: 8, n: 4 }); b.box(T(x, base + 0.045, sD - 0.155, 0.2), 0.024, 0.062, 0.018, 0.0055, { k: PL, c: 0x1c1d1f, s: 3 }); b.box(T(x, base + 0.077, sD - 0.149, 0.2), 0.018, 0.006, 0.012, 0.002, { k: PL, c: 0xc8221c, s: 2 }); } // 安全帶扣
  if (!s.two && !s.cab) for (const wz of s.win.slice(1)) { const z = wz[0] + 0.16, w = (wb(z) - 0.1) * 2; seat(b, T(0, base - 0.02, Math.max(z, s.zT + 0.14)), S, { w, h: 0.56, l: 0.46, lean: 0.3, wide: true, hr: [-w * 0.3, w * 0.3], k2: S.seat === SCH.beige.seat ? LE : FA, base: false }); }
  if (s.two && !s.bus) { const z = s.cab ? s.zR + 0.02 : s.zT + 0.02, yT = s.cab ? 2.0 : yb(z) + 0.01; b.grid(16, 14, (i, j, u, v) => { const x = lp(-1, 1, u) * (wb(z) - 0.02), y = lp(yT, fl, v); return [x, y, z + 0.03 * Math.sin(v * PI) + (Math.abs(x) < 0.5 && v > 0.15 && v < 0.75 ? 0.012 : 0)]; }, { see: [0, crest, E[2]], k: FA, c: S.low }); if (s.cab) { const R = s.rear; b.grid(16, 6, (i, j, u, v) => { const x = lp(-1, 1, u) * (wb(z) - 0.02); return [x, lp(R[2], rY - 0.04, v), z + 0.01]; }, { see: [0, crest, E[2]], k: FA, c: liner }); for (const q of [-1, 1]) b.grid(6, 6, (i, j, u, v) => [q * lp(R[0], wb(z) - 0.0, u), lp(R[1], R[2], v), z + 0.01], { see: [0, crest, E[2]], k: FA, c: liner }); rb(rrect(R[0] * 2, R[2] - R[1], 0.05, 4).map(p => [p[0], (R[1] + R[2]) / 2 + p[1], z + 0.014]), 0.009, { loop: true, n: 60 }); } else if (!s.open) b.grid(14, 6, (i, j, u, v) => { const zz = lp(s.zT + 0.03, s.zR, v), x = lp(-1, 1, u) * (wb(zz) - 0.05); return [x, yb(zz) + 0.012, zz]; }, { see: [0, s.C.yr, s.zT + 0.3], k: FA, c: S.low }); }
  if (!s.two) { // 後座後面：置物板、第三煞車燈、喇叭
    const zs0 = Math.max(s.win[s.win.length - 1][0] + 0.16, s.zT + 0.14), yS = yb(zs0 - 0.35), z0 = Math.max(s.zR + 0.06, zs0 - 0.21 - Math.tan(0.3) * Math.max(0, yS - base - 0.055) - 0.045), w = z => wb(z) - 0.04; /* 從椅背後面開始，不會從椅背穿出來 */ b.grid(16, 8, (i, j, u, v) => { const z = lp(z0, s.zR + 0.015, v), x = lp(-1, 1, u) * w(z); return [x, yb(z) + 0.006, z]; }, { see: [0, s.C.yr, z0 + 0.3], k: CA, c: S.low }); b.box(T(0, yb(s.zR + 0.12) + 0.022, s.zR + 0.12), 0.22, 0.022, 0.05, 0.008, { k: PL, c: 0x1b1c1e, s: 3 });
  }
  /* ---- 職業車的東西 ---- */
  if (s.om) for (const q of [1, -1]) sideMirror(b, s, q, false);
  if (s.car === 'taxi') { const tm = T(-0.165, crest + 0.03, zD + 0.03, 0.1, -0.18); b.box(tm, 0.13, 0.058, 0.05, 0.007, { k: PL, c: 0x17181a, s: 3 }); b.box(tm.clone().multiply(T(0.0, 0.006, -0.0253)), 0.11, 0.026, 0.001, 0.0004, { k: EM, c: 0x3a0606, s: 1 }); for (let k = 0; k < 5; k++) key(b, tm.clone().multiply(T(-0.044 + k * 0.022, -0.019, -0.026)), 0.016, 0.009, { c: 0x3a3c40, i: 0xe9edf2 }); s.meter = { m: tm.clone().multiply(T(0.0, 0.006, -0.0262)), w: 0.106, h: 0.024 }; b.box(T(-0.42, crest + 0.045, zD + 0.1, -0.25, -0.2), 0.15, 0.1, 0.004, 0.0018, { k: PL, c: 0xe8e6dc, s: 1 }); b.box(T(-0.46, crest + 0.045, zD + 0.0975, -0.25, -0.2), 0.045, 0.062, 0.002, 0.0008, { k: PL, c: 0x5d7f9c, s: 1 }); for (let k = 0; k < 4; k++) b.box(T(-0.395, crest + 0.07 - k * 0.018, zD + 0.1 + k * 0.004, -0.25, -0.2), 0.06, 0.004, 0.004, 0.001, { k: PL, c: 0x55585e, s: 1 }); } // 計程車：跳表、執業登記證
  if (s.car === 'police') { const pm = T(0, crest - 0.315, zD - 0.075, 0.5); b.box(pm, 0.19, 0.055, 0.04, 0.006, { k: PL, c: 0x141517, s: 3 }); for (let k = 0; k < 8; k++) key(b, pm.clone().multiply(T(-0.066 + (k % 4) * 0.026, k < 4 ? 0.011 : -0.011, -0.021)), 0.021, 0.016, { c: k < 2 ? 0x9d1c1c : k < 4 ? 0x1f3f9d : 0x232427, i: 0xf4f4f4 }); const hx = 0.07; b.box(pm.clone().multiply(T(hx, 0.004, -0.032)), 0.042, 0.06, 0.026, 0.01, { k: PL, c: 0x1a1b1d, s: 4 }); const co = []; for (let k = 0; k <= 60; k++) { const t = k / 60, a = t * TAU * 11; co.push([lp(hx, 0.03, t) + Math.cos(a) * 0.006, crest - 0.345 - Math.sin(t * PI) * 0.09 + Math.sin(a) * 0.006, zD - 0.1 + t * 0.03]); } b.tube(co, 0.0019, { k: PL, c: 0x0d0d0e, seg: 5, n: 200 }); } // 警車：警示燈開關、無線電手麥和捲線
  return b;
}

/* ================= 車外後照鏡：烤漆外殼（顏色照自己的車，另外一塊）、黑色鏡框、底座 ================= */
function omSpec(type, C, K, zf) { // 位置跟外面的車身模型一樣（models.js、sportscars.js、trucks.js）
  if (type === 'bus') return { x: 1.47, y: 1.95, z: zf - 0.21, w: 0.2, h: 0.4, r: 0.05, d: 0.1, th: [0.2, -0.5], big: true, bx: 0.09, cut: (x, y, z) => Math.abs(x) > 1.1 && y > 2 && y < 3.05 && z > zf - 0.4 && (Math.abs(x) > 1.262 || z > zf + 0.06) };
  if (!C) return { x: 1.435, y: 2.32, z: zf - 0.2, w: 0.2, h: 0.4, r: 0.05, d: 0.1, th: [0.2, -0.5], big: true, cut: (x, y, z) => Math.abs(x) > 1.185 && y > 1.8 && y < 2.82 && z > zf - 0.75 };
  const last = C.cz[C.cz.length - 1], sp = !!C.two && !C.truck, az = last - (sp && type !== 'sports' ? 0.12 : 0.08), a = K.stAt(C.st, az); /* 電動車外面是小攝影機，坐在裡面看不出是什麼，駕駛座裡改用一般的後照鏡 */
  if (type === 'roadster') return { x: 0.965, y: 0.8, z: 0.45, w: 0.15, h: 0.098, r: 0.045, d: 0.085, th: [0.36, -0.42], foot: [0.82, 0.72, 0.5], cut: (x, y, z) => Math.abs(x) > 0.86 && y > 0.735 && Math.abs(z - 0.45) < 0.16 };
  const big = sp && type !== 'sports'; return { x: a.w + (big ? 0.15 : 0.115), y: a.y1 + (big ? 0.1 : 0.076), z: az - (big ? 0.075 : 0.03), w: 0.186, h: 0.112, r: 0.04, d: 0.088, th: [0.36, -0.42], foot: [a.w - 0.035, a.y1 + 0.012, az + 0.012], cut: (x, y, z) => Math.abs(x) > a.w - 0.03 && y > a.y1 + 0.012 && y < a.y1 + 0.2 && Math.abs(z - az) < 0.2 };
}
function sideMirror(b, s, q, paint) {
  const o = s.om, m = T(q * o.x, o.y, o.z, o.big ? 0.02 : 0.05, q > 0 ? o.th[0] : o.th[1]), R = rrect(o.w, o.h, o.r, 12), n = R.length, sh = (x, y) => [x * (1 - 0.1 * sm(0, -o.h / 2, y)) + (o.big ? 0 : q * 0.012 * sm(0, o.h / 2, y)), y];
  if (paint) { const E = [[1.0, 0.004], [1.012, 0.012], [1.012, 0.03 * o.d / 0.088], [0.985, 0.05 * o.d / 0.088], [0.91, 0.068 * o.d / 0.088], [0.76, 0.082 * o.d / 0.088], [0.52, 0.0915 * o.d / 0.088], [0.25, 0.0955 * o.d / 0.088], [0, 0.0965 * o.d / 0.088]]; b.grid(n, 8, (i, j) => { const p = sh(...R[i % n]), e = E[j]; return [p[0] * e[0], p[1] * e[0], e[1]]; }, { m: b.mm(m), cu: true, pole: false, k: PL, c: 0xffffff }); return; }
  const g = s.sideM || (s.sideM = []); g.push({ m: m.clone().multiply(T(0, 0, 0.0035)), w: o.w - 0.014, h: o.h - 0.014, r: o.r - 0.006, q });
  const E = [[0.925, 0.0075], [0.935, 0.001], [0.955, -0.0025], [0.985, -0.003], [1.004, 0.0005], [1.006, 0.0065]]; b.grid(n, 5, (i, j) => { const p = sh(...R[i % n]), e = E[j]; return [p[0] * e[0], p[1] * (1 - (1 - e[0]) * o.w / o.h), e[1]]; }, { m: b.mm(m), cu: true, k: PL, c: 0x111214 });
  if (o.big) { // 大車：上下兩支彎管、下面一顆廣角圓鏡
    for (const y of [0.17, -0.17]) { const bx = o.bx || 0; b.tube([[q * (1.15 + bx), o.y + y * 1.42, o.z + 0.17], [q * (1.25 + bx), o.y + y * 1.42, o.z + 0.14], [q * (o.x - 0.05), o.y + y * 1.36, o.z + 0.08], [q * (o.x - 0.004), o.y + y * 1.12, o.z + 0.056], [q * o.x, o.y + y * 0.96, o.z + 0.055]], 0.0125, { k: PL, c: 0x1a1b1e, seg: 12, n: 28 }); b.box(T(q * (1.166 + bx), o.y + y * 1.42, o.z + 0.165), 0.016, 0.07, 0.05, 0.006, { k: PL, c: 0x141517, s: 2 }); } // 從門柱伸出來的支架、固定座
   
    const c = T(q * o.x, o.y - 0.3, o.z + 0.01, 0.12, q > 0 ? o.th[0] : o.th[1]); b.lathe(c.clone().multiply(T(0, 0, 0, -H2)), [[0.068, 0.002], [0.076, 0.004], [0.08, -0.006], [0.078, -0.03], [0.055, -0.05], [0, -0.056]], 34, { k: PL, c: 0x131416, flip: true }); g.push({ m: c.clone().multiply(T(0, 0, -0.0035)), w: 0.136, h: 0.136, r: 0.0675, q, wide: true }); b.tube([[q * o.x, o.y - 0.17, o.z + 0.052], [q * o.x, o.y - 0.28, o.z + 0.05]], 0.011, { k: PL, c: 0x1a1b1e, seg: 10, n: 4 }); return; }
  const F = o.foot, e = new V3(-q * o.w * 0.32, -o.h * 0.4, 0.035).applyMatrix4(m); b.sweep([[q * (F[0] - 0.012), F[1] - 0.004, F[2]], [q * (F[0] + 0.02), F[1] + 0.014, F[2] - 0.002], [lp(q * F[0], e.x, 0.62), lp(F[1], e.y, 0.5) + 0.008, lp(F[2], e.z, 0.6)], [e.x, e.y + 0.012, e.z]], rrect(0.052, 0.024, 0.01, 4), { k: PL, c: 0x141517, n: 22, up: [0, 1, 0], sc: t => 1.15 - 0.35 * t }); b.box(T(q * (F[0] - 0.006), F[1], F[2], 0, 0, q * -0.5), 0.03, 0.012, 0.12, 0.005, { k: PL, c: 0x101113, s: 3 }); // 支架和三角底座
}
function sideShells(s) { const b = new Bld(); if (s.om && !s.om.big) for (const q of [1, -1]) sideMirror(b, s, q, true); else if (s.om) for (const q of [1, -1]) sideMirror(b, s, q, true); return b; }

/* ================= 方向盤（自己的座標：圓在 xy 平面，-z 朝駕駛） ================= */
function wheel(s, S) {
  const b = new Bld(), w = s.wh, R = w.r, r = w.tube, big = s.cab, flat = s.sport ? 0.1 : 0, n = 72, m = 16, col = S.seat === SCH.red.seat ? 0x7a141b : S.low === SCH.beige.low ? 0x6f6250 : 0x1d1d1f;
  const rim = a => { const s0 = Math.sin(a); return R * (1 - flat * Math.exp(-Math.pow((a - 1.5 * PI) / 0.5, 2)) * Math.abs(s0)); };
  const grip = a => 1 + 0.12 * (Math.exp(-Math.pow((a - 0.35) / 0.16, 2)) + Math.exp(-Math.pow((a - PI + 0.35) / 0.16, 2)));
  b.grid(m, n, (i, j) => { const a = j / n * TAU, t = i / m * TAU, q = rim(a), k = r * (big ? 1 : grip(a)), e = Math.cos(t) * k, z = Math.sin(t) * k * 0.95; return [Math.cos(a) * (q + e), Math.sin(a) * (q + e), z]; }, { cu: true, k: (i, j) => LE, c: (i, j) => { const a = j / n * TAU; return s.sport && Math.abs(a - H2) < 0.06 ? S.st : (!big && (Math.abs(a - 0.35) < 0.5 || Math.abs(a - PI + 0.35) < 0.5)) ? 0x161617 : col; }, flip: true });
  for (let k = 0; k < 4; k++) { const a = [0.87, PI - 0.87, -0.25, PI + 0.25][k], L = []; for (let i = 0; i <= 10; i++) { const t = i / 10 * TAU, q = rim(a); L.push([Math.cos(a) * (q + Math.cos(t) * r * 1.03), Math.sin(a) * (q + Math.cos(t) * r * 1.03), Math.sin(t) * r]); } b.tube(L.slice(0, 10), 0.0012, { loop: true, k: PL, c: 0x0a0a0b, seg: 4, n: 24 }); } // 皮革接縫
  const st = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * TAU; st.push([Math.cos(a) * (rim(a) - r * 0.97), Math.sin(a) * (rim(a) - r * 0.97), 0.001 + ((i & 1) ? 0.0022 : -0.0022)]); } if (!big) b.tube(st.slice(0, 60), 0.0008, { loop: true, k: LE, c: S.st, seg: 3, n: 120 }); // 內側的縫線
  // 中間的喇叭蓋（安全氣囊）
  const hr = big ? 0.066 : 0.07, dep = 0.028; b.grid(44, 12, (i, j, u, v) => { const a = u * TAU, t = v * H2, e = 2 / 2.8, cx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), e), cy = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), e), k = Math.pow(Math.cos(t), 0.62), y = cy * k * hr * 0.82; return [cx * k * hr * 1.12 * (1 - 0.16 * sm(0, 1, -cy)), y - 0.004, 0.012 - Math.pow(Math.sin(t), 0.8) * dep]; }, { cu: true, pole: true, k: LE, c: 0x1a1a1c, flip: true });
  b.tube(rrect(0.118, 0.088, 0.034, 6).map(q => [q[0] * (1 - 0.1 * sm(0, 0.04, -q[1])), q[1] - 0.004, -0.0065]), 0.001, { loop: true, k: PL, c: 0x070708, seg: 4, n: 60 });
  b.lathe(T(0, -0.002, -0.0158, -H2), [[0.0155, 0], [0.0155, 0.0018], [0.0142, 0.0026], [0.0128, 0.0018], [0.0122, 0.0005], [0, 0.0005]], 30, { k: (i, j) => ME, c: (i, j) => j < 3 ? 0xd5d8dd : 0x2a2c30, flip: true }); b.box(T(0, -0.002, -0.0172, 0, 0, 0.7), 0.0185, 0.0032, 0.0014, 0.0006, { k: ME, c: 0xd5d8dd, s: 1 }); b.box(T(0, -0.002, -0.0173, 0, 0, -0.7), 0.0185, 0.0032, 0.0014, 0.0006, { k: ME, c: 0xd5d8dd, s: 1 }); // 原創的圓徽
  b.sweep([[0, 0, 0.006], [0, 0, 0.03], [0, 0, 0.05]], rrect(0.1, 0.085, 0.035, 5), { k: PL, c: 0x161618, n: 6 });
  // 三支輪輻：左右兩支有按鍵，下面一支是金屬飾條
  for (const a of big ? [0.12, PI - 0.12, -0.75, PI + 0.75] : [0.1, PI - 0.1]) { const ca = Math.cos(a), sa = Math.sin(a), q = rim((a + TAU) % TAU) - r * 0.6, P = t => [ca * lp(0.05, q, t), sa * lp(0.05, q, t), lp(-0.002, 0.0015, t) - Math.sin(t * PI) * 0.004]; b.sweep([P(0), P(0.35), P(0.7), P(1)], rrect(0.014, big ? 0.03 : 0.05, 0.006, 3), { k: big ? ME : PL, c: big ? 0x3a3c40 : 0x1a1a1c, n: 14, up: [-sa, ca, 0], sc: t => 1 - 0.3 * sm(0.1, 0.55, t) + 0.15 * sm(0.75, 1, t) });
    if (!big) { b.sweep([P(0.08), P(0.4), P(0.7), P(0.97)].map(p => [p[0] + sa * 0.022 * Math.sign(ca), p[1] - Math.abs(ca) * 0.021, p[2] - 0.006]), rrect(0.004, 0.0052, 0.0018, 2), { k: ME, c: 0xb9bcc2, n: 12, up: [-sa, ca, 0] }); const c0 = P(0.32); b.box(T(c0[0], c0[1] + 0.002, c0[2] - 0.0085, 0, 0, Math.sign(ca) * 0.1), 0.044, 0.03, 0.007, 0.0034, { k: GL, c: 0x111113, s: 3 }); for (let k = 0; k < 4; k++) b.box(T(c0[0] + (k % 2 ? 0.0105 : -0.0105), c0[1] + 0.002 + (k < 2 ? 0.0075 : -0.0075), c0[2] - 0.0124), 0.0072, 0.0028, 0.0009, 0.0004, { k: EM, c: 0xd8dde4, s: 1 }); } }
  if (!big) { const q = rim(1.5 * PI) - r * 0.6; for (const k of [-1, 1]) b.sweep([[k * 0.02, -0.045, 0], [k * 0.021, -0.08, -0.002], [k * 0.026, -q * 0.8, 0], [k * 0.034, -q, 0.001]], rrect(0.011, 0.015, 0.0045, 3), { k: ME, c: s.sport ? 0x3a3c41 : 0xa7aab0, n: 12, up: [1, 0, 0] }); }
  return b;
}
/* 掛在後視鏡下面的平安符：紅布袋、金線、流蘇（會跟著車子晃） */
function charm() {
  const b = new Bld(); b.tube([[0, 0, 0], [0.001, -0.02, 0], [0, -0.04, 0]], 0.0011, { k: FA, c: 0xd8b24a, seg: 5, n: 6 }); b.box(T(0, -0.068, 0), 0.036, 0.05, 0.0075, 0.0036, { k: FA, c: 0xa81420, s: 3, def: (x, y, z) => [x * (1 - 0.3 * sm(0.008, 0.025, y)), y, z * (1 + 0.4 * (1 - Math.pow(x / 0.018, 2)))] });
  for (const z of [-1, 1]) { b.tube(rrect(0.027, 0.038, 0.006, 3).map(q => [q[0] * (1 - 0.24 * sm(0.004, 0.02, q[1])), q[1] - 0.07, z * 0.0048]), 0.0007, { loop: true, k: ME, c: 0xe2bd58, seg: 4, n: 36 }); for (let k = 0; k < 3; k++) b.box(T(0, -0.06 - k * 0.0095, z * 0.0054), 0.01, 0.0018, 0.0008, 0.0003, { k: ME, c: 0xe2bd58, s: 1 }); b.box(T(0, -0.0695, z * 0.0054), 0.0017, 0.026, 0.0008, 0.0003, { k: ME, c: 0xe2bd58, s: 1 }); }
  b.lathe(T(0, -0.1, 0), [[0, 0.004], [0.004, 0.002], [0.0046, -0.002], [0.003, -0.005], [0, -0.0055]], 12, { k: FA, c: 0xe2bd58 }); for (let k = 0; k < 9; k++) { const a = k * 2.4, r = k ? 0.0032 : 0; b.tube([[Math.cos(a) * r * 0.5, -0.103, Math.sin(a) * r * 0.5], [Math.cos(a) * r, -0.12, Math.sin(a) * r], [Math.cos(a) * r * 1.5, -0.142, Math.sin(a) * r * 1.5]], 0.0012, { k: FA, c: k % 2 ? 0xa81420 : 0xc22a30, seg: 4, n: 5 }); }
  return b;
}
/* ================= 機車：把手總成（跟著把手轉）、前面的內板（不動） ================= */
/* 把手總成的座標：原點在轉向軸的頂端，y 沿著轉向軸往上，z 往前，x 正的是左手 */
function specScoot() {
  const hw = 0.034, G0 = [0.2, 0.07, -0.032], G1 = [0.342, 0.068, -0.064]; // 握把內側、外側
  return { type: 'scooter', car: 'scooter', scoot: true, open: true, two: true, sx: 0, crest: 1.1, zD: 0.4, eye: [0, 1.52, -0.02], fl: 0.36, C: { yr: 1.6 }, wh: { x: 0, y: 1.0, z: 0.405, r: 0.18, tube: 0.0172, tilt: -0.291 }, grip: [G0, G1], hw,
    gauge: { m: T(0, 0.1235, -0.0345, 0.86), d: [[0.0375, 0.001, 0.0385]], l: [-0.0455, 0.004], w: 0.058, h: 0.058 }, screen: { m: T(0, 0.2005, 0.0425, 0.62), w: 0.137, h: 0.0665 },
    mirrors: [1, -1].map(q => ({ m: T(q * 0.262, 0.298, 0.012, 0.1, q * 0.2, q * -0.06).multiply(T(0, 0, -0.0105)), w: 0.112, h: 0.068 })) };
}
function scootBar(s, S) {
  const b = new Bld(), pa = S.paint === undefined ? 0xb8202a : S.paint, dk = 0x1b1c1f, md = 0x2b2d31, al = 0xa9adb3, V = (q, t) => [q * lp(s.grip[0][0], s.grip[1][0], t), lp(s.grip[0][1], s.grip[1][1], t), lp(s.grip[0][2], s.grip[1][2], t)];
  const pc = (a, e) => Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), e), ps = (a, e) => Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), e);
  // 前蓋（烤漆）和後蓋（霧面黑）：兩片殼，中間留一條縫
  const shellP = (front) => b.grid(26, 22, (i, j, u, v) => { const t = lp(-1, 1, v), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3.2)), 0.42), a = front ? lp(-H2, H2, u) : lp(H2, 3 * H2, u), wy = lp(0.026, 0.046, Math.pow(1 - Math.abs(t), 0.6)) * (0.25 + 0.75 * e), wz = (front ? lp(0.03, 0.085, Math.pow(1 - t * t, 0.8)) : lp(0.024, 0.052, 1 - t * t)) * (0.25 + 0.75 * e); return [t * 0.2, 0.066 + ps(a, 0.8) * wy + 0.012 * (1 - t * t), -0.006 + pc(a, 0.8) * wz - 0.03 * t * t]; }, { k: front ? GL : PL, c: front ? pa : dk, see: front ? [0, 0.07, 5] : [0, 0.4, -1], flip: undefined });
  shellP(true); shellP(false); b.tube(Array.from({ length: 25 }, (_, i) => { const t = lp(-0.97, 0.97, i / 24), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3.2)), 0.42), wy = lp(0.026, 0.046, Math.pow(1 - Math.abs(t), 0.6)) * (0.25 + 0.75 * e); return [t * 0.2, 0.066 + wy + 0.0122 * (1 - t * t), -0.006 - 0.03 * t * t]; }), 0.0016, { k: PL, c: 0x08080a, seg: 5, n: 50 });
  for (const q of [-1, 1]) for (const x of [0.115, 0.172]) b.lathe(T(q * x, 0.088 - (x > 0.15 ? 0.008 : 0), -0.041 - (x > 0.15 ? -0.004 : 0), -0.95), [[0.0048, -0.002], [0.0048, 0.0012], [0.0034, 0.0022], [0.0024, 0.0008], [0, 0.0008]], 14, { k: ME, c: 0x6c7076, flip: true }); // 螺絲
  // 儀表座：圓角的罩子、遮光的帽簷、透明錶面的框
  const G = s.gauge, gm = G.m, bx = (x, y, z, w, h, d, r, o) => b.box(gm.clone().multiply(T(x, y, z)), w, h, d, r, o); bx(0, 0, 0.0155, 0.19, 0.103, 0.036, 0.015, { k: PL, c: 0x141518, s: 6 });
  b.sweep(rrect(0.172, 0.088, 0.02, 7).map(q => { const v = new V3(q[0], q[1], -0.004).applyMatrix4(gm); return [v.x, v.y, v.z]; }), rrect(0.009, 0.007, 0.003, 3), { loop: true, k: GL, c: 0x0d0e10, n: 110 });
  b.grid(26, 5, (i, j, u, v) => { const x = lp(-0.088, 0.088, u), e = Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.09, 6))), p = new V3(x, 0.046 * (0.82 + 0.18 * e) + 0.004 * v, -0.004 - v * 0.02 * e).applyMatrix4(gm); return [p.x, p.y, p.z]; }, { k: PL, c: 0x101114, see: [0, 0.6, -0.5] }); b.grid(26, 5, (i, j, u, v) => { const x = lp(-0.088, 0.088, u), e = Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.09, 6))), p = new V3(x, 0.0485 * (0.82 + 0.18 * e) + 0.004 * v, -0.004 - v * 0.02 * e).applyMatrix4(gm); return [p.x, p.y, p.z]; }, { k: PL, c: 0x101114, see: [0, 1, 2] });
  for (const d of G.d) b.lathe(gm.clone().multiply(T(d[0], d[1], 0, -H2)), [[d[2] + 0.0045, 0], [d[2] + 0.004, 0.0032], [d[2] + 0.0015, 0.0042], [d[2] - 0.0006, 0.0026], [d[2] - 0.001, 0.0004]], 48, { k: ME, c: 0xb4b8be, flip: true });
  b.tube(rrect(G.w + 0.004, G.h + 0.004, 0.007, 4).map(q => { const v = new V3(G.l[0] + q[0], G.l[1] + q[1], -0.0034).applyMatrix4(gm); return [v.x, v.y, v.z]; }), 0.0017, { loop: true, k: GL, c: 0x2c2f34, seg: 6, n: 60 });
  for (let k = 0; k < 5; k++) b.box(gm.clone().multiply(T(-0.064 + k * 0.0095, -0.0345, -0.0034)), 0.0046, 0.0032, 0.0012, 0.0005, { k: EM, c: [0x1d4d2a, 0x173a63, 0x5b3a10, 0x53140f, 0x1d4d2a][k], s: 1 }); // 警示燈（平常不亮）
  for (const q of [1, -1]) {
    const L = q > 0, a = Math.atan2(s.grip[1][2] - s.grip[0][2], s.grip[1][0] - s.grip[0][0]), gl = Math.hypot(s.grip[1][0] - s.grip[0][0], s.grip[1][2] - s.grip[0][2]), gmx = T(...V(q, 0), 0, 0, 0).multiply(new M4().makeBasis(...(() => { const y = new V3(q * Math.cos(a), -0.01, Math.sin(a)).normalize(), z = new V3(0, 0, 1).addScaledVector(y, -y.z).normalize(), x = new V3().crossVectors(y, z); return [x, y, z]; })()));
    // 握把：橡膠、一圈一圈的止滑紋、內外擋邊、尾端的平衡塊
    const pr = []; pr.push([0.0135, -0.03], [0.0135, -0.002], [0.0235, -0.001], [0.0245, 0.0015], [0.0235, 0.004], [0.0168, 0.0052]); const nr = 17; for (let k = 0; k < nr; k++) { const y0 = 0.009 + k * (gl - 0.03) / nr, p = (gl - 0.03) / nr, big = k % 6 === 5 ? -0.0011 : 0; pr.push([0.0159, y0], [0.0173 + big, y0 + p * 0.22], [0.0173 + big, y0 + p * 0.7], [0.0159, y0 + p * 0.92]); } pr.push([0.0168, gl - 0.016], [0.0205, gl - 0.013], [0.021, gl - 0.0105], [0.0198, gl - 0.0085], [0.0155, gl - 0.008]); b.lathe(gmx, pr, 28, { k: LE, c: 0x141416 });
    b.lathe(gmx, [[0.0118, gl - 0.009], [0.0152, gl - 0.007], [0.0158, gl + 0.004], [0.0148, gl + 0.0165], [0.011, gl + 0.019], [0.0062, gl + 0.0192], [0.0052, gl + 0.016], [0, gl + 0.016]], 26, { k: ME, c: L ? 0x3b3e44 : 0x3b3e44 });
    // 開關座：左手遠近燈、方向燈、喇叭；右手啟動、熄火
    const hm = T(q * 0.178, 0.0705, -0.028, 0.16, q * 0.2); b.box(hm, 0.047, 0.05, 0.053, 0.015, { k: PL, c: md, s: 5 }); b.box(hm.clone().multiply(T(0, 0, 0.0005)), 0.0482, 0.0512, 0.0012, 0.0005, { k: PL, c: 0x0a0a0c, s: 2, def: (x, y, z) => [x * 0.999, y * 0.999, z] });
    const fm = hm.clone().multiply(T(0, 0, 0, 0.5)); const K = (x, y, w, h, c, i) => { const m = fm.clone().multiply(T(x, y, -0.0272)); b.box(m, w, h, 0.008, 0.0026, { k: PL, c, s: 3 }); if (i) b.box(m.clone().multiply(T(0, 0, -0.0042)), w * 0.42, h * 0.16, 0.0006, 0.0002, { k: EM, c: i, s: 1 }); };
    if (L) { K(0.0, 0.0125, 0.022, 0.01, 0x24262a, 0x6fa8ff); K(0.0, -0.0015, 0.026, 0.0105, 0x3a3d43, 0xe9edf2); K(0.002, -0.0155, 0.016, 0.011, 0xc99a1a); } else { K(0.0, 0.0115, 0.021, 0.0115, 0xb3261e, 0xf4f4f4); K(0.0, -0.0085, 0.018, 0.0125, 0x2a2c31, 0xf2c94c); }
    // 煞車拉桿：扁的、前面往內彎、尾端一顆圓球；右邊有油杯
    const lv = [[q * 0.168, 0.067, 0.008], [q * 0.196, 0.065, 0.03], [q * 0.24, 0.061, 0.031], [q * 0.295, 0.057, 0.0135], [q * 0.336, 0.0555, -0.004], [q * 0.352, 0.056, -0.0045]]; b.sweep(lv, rrect(0.0125, 0.0062, 0.0027, 4), { k: ME, c: al, n: 44, sc: t => t < 0.12 ? 1.25 : 1 - 0.22 * sm(0.3, 0.95, t) }); b.lathe(T(q * 0.354, 0.056, -0.0045), [[0, 0.0066], [0.0045, 0.0048], [0.0066, 0], [0.0045, -0.0048], [0, -0.0066]], 16, { k: ME, c: al }); b.lathe(T(q * 0.18, 0.0745, 0.016), [[0, 0.0065], [0.0052, 0.0062], [0.006, 0.0045], [0.006, -0.014], [0, -0.0145]], 16, { k: ME, c: 0x55595f });
    if (!L) { const om = T(q * 0.2, 0.094, 0.03, -0.12, 0.1); b.box(om, 0.05, 0.026, 0.034, 0.008, { k: PL, c: 0x121315, s: 4 }); b.box(om.clone().multiply(T(0, 0.0135, 0)), 0.0515, 0.006, 0.0355, 0.0028, { k: PL, c: 0x1c1d20, s: 3 }); for (const k of [-1, 1]) b.lathe(om.clone().multiply(T(k * 0.019, 0.0166, 0)), [[0, 0.0012], [0.0026, 0.0012], [0.003, 0.0002], [0.003, -0.002]], 12, { k: ME, c: 0xb5b9bf }); b.lathe(om.clone().multiply(T(0, 0.0005, -0.0172, -H2)), [[0.0065, 0], [0.0062, 0.0016], [0.0048, 0.0016], [0.0046, 0.0006], [0, 0.0006]], 18, { k: (i, j) => j < 3 ? ME : GL, c: (i, j) => j < 3 ? 0x9aa0a6 : 0x5a4a1e, flip: true }); }
    // 油管、煞車線：從拉桿彎進前蓋
    b.tube([[q * 0.172, 0.064, 0.02], [q * 0.155, 0.058, 0.07], [q * 0.11, 0.035, 0.098], [q * 0.06, -0.01, 0.07]], 0.0034, { k: PL, c: 0x0b0b0d, seg: 8, n: 26 }); b.tube([[q * 0.168, 0.052, 0.014], [q * 0.145, 0.04, 0.055], [q * 0.095, 0.015, 0.078], [q * 0.05, -0.03, 0.06]], 0.0026, { k: PL, c: 0x101012, seg: 7, n: 24 });
    // 後照鏡：桿子底座、彎桿、圓角殼
    const M = s.mirrors[L ? 0 : 1]; b.lathe(T(q * 0.196, 0.092, -0.008), [[0.0095, -0.012], [0.0095, 0.004], [0.007, 0.0065], [0.0058, 0.014], [0, 0.0142]], 6, { k: ME, c: 0x2e3136 }); b.tube([[q * 0.196, 0.098, -0.008], [q * 0.2, 0.15, -0.002], [q * 0.226, 0.222, 0.014], [q * 0.25, 0.262, 0.022], [q * 0.258, 0.285, 0.024]], 0.0048, { k: PL, c: 0x17181b, seg: 12, n: 34 });
    const mm = M.m, mh = (x, y) => { const k = 1 - 0.12 * sm(0, -0.034, y); return [x * k, y]; }; b.grid(56, 9, (i, j, u, v) => { const R = rrect(M.w + 0.011, M.h + 0.011, 0.027, 13), p = R[i % 56] , e = [[0.945, -0.0006], [0.955, -0.0026], [0.985, -0.0034], [1, -0.0012], [1, 0.0035], [0.965, 0.0125], [0.82, 0.021], [0.52, 0.0265], [0.2, 0.0285], [0, 0.0288]][j], r = mh(p[0], p[1]); return [r[0] * e[0], r[1] * e[0], e[1]]; }, { m: mm, cu: true, k: PL, c: 0x16171a, flip: true });
  }
  // 手機架：四隻爪子、底座、手機（螢幕是導航）
  const pm = s.screen.m; b.box(pm.clone().multiply(T(0, 0, 0.0052)), 0.152, 0.0752, 0.0092, 0.0042, { k: GL, c: 0x0c0d0f, s: 5 }); for (const x of [-1, 1]) for (const y of [-1, 1]) { b.box(pm.clone().multiply(T(x * 0.071, y * 0.0395, 0.003, 0, 0, x * y * -0.75)), 0.017, 0.0085, 0.017, 0.0035, { k: PL, c: 0x26282c, s: 3 }); b.tube([[x * 0.069, y * 0.037, 0.0125], [x * 0.035, y * 0.019, 0.0155], [0, 0, 0.0165]].map(p => { const v = new V3(...p).applyMatrix4(pm); return [v.x, v.y, v.z]; }), 0.0046, { k: PL, c: 0x1c1d20, seg: 8, n: 8 }); }
  b.lathe(pm.clone().multiply(T(0, 0, 0.03, H2)), [[0, -0.016], [0.015, -0.0155], [0.0165, -0.006], [0.012, 0.0], [0.0105, 0.012], [0, 0.0122]], 22, { k: PL, c: 0x17181b }); b.tube([[0, 0.178, 0.062], [0, 0.145, 0.052], [0, 0.112, 0.03]], 0.0095, { k: ME, c: 0x2b2e33, seg: 12, n: 10 });
  b.tube([[0.076, 0.197, 0.045], [0.1, 0.18, 0.04], [0.105, 0.14, 0.03], [0.085, 0.11, 0.015]], 0.0019, { k: PL, c: 0xd9dadc, seg: 6, n: 20 }); // 充電線
  return b;
}
function scootBody(s, S) {
  const b = new Bld(), dk = 0x26282c, pa = S.paint === undefined ? 0xb8202a : S.paint;
  // 前內板：貼著前擋板內側的一片，上寬下窄，中間凹進去的置物槽
  const zo = (x, y) => { const e = 1 - Math.pow(x / 0.2, 2) - Math.pow((y - 0.68) / 0.36, 2); return 0.44 - 0.085 * Math.sqrt(Math.max(0.02, e)) - 0.012; }, pocket = (x, y) => sm(0.112, 0.102, Math.abs(x)) * sm(0.612, 0.622, y) * sm(0.748, 0.738, y);
  b.grid(44, 46, (i, j, u, v) => { const y = lp(0.46, 0.955, v), w = 0.2 * Math.sqrt(Math.max(0.01, 1 - Math.pow((y - 0.68) / 0.36, 2))) * 0.94, x = lp(-w, w, u); return [x, y, zo(x, y) + pocket(x, y) * 0.05 - 0.01 * Math.exp(-Math.pow((Math.abs(x) - w * 0.9) / (w * 0.06), 2))]; }, { k: (i, j) => PL, c: (i, j, x, y) => pocket(x, y) > 0.5 ? 0x121315 : dk, see: [0, 1.4, -0.5] });
  b.tube(rrect(0.222, 0.132, 0.02, 5).map(q => [q[0], 0.68 + q[1], zo(q[0], 0.68 + q[1]) - 0.0035]), 0.0038, { loop: true, k: PL, c: 0x34363b, seg: 8, n: 80 });
  // 鑰匙孔（右上）和插著的鑰匙、吊牌；中間的掛鉤；USB 蓋；貼紙
  const ky = 0.862, kx = -0.078, kz = zo(kx, ky); b.lathe(T(kx, ky, kz + 0.004, -H2 + 0.25), [[0.021, -0.006], [0.021, 0.006], [0.0185, 0.0085], [0.013, 0.0085], [0.0122, 0.006], [0, 0.006]], 30, { k: (i, j) => j < 3 ? PL : ME, c: (i, j) => j < 3 ? 0x141517 : 0x8d9197, flip: true }); const km = T(kx, ky - 0.003, kz - 0.018, 0.25); b.box(km, 0.0024, 0.0085, 0.022, 0.0009, { k: ME, c: 0xb9bdc3, s: 1 }); b.box(km.clone().multiply(T(0, 0, -0.023)), 0.0065, 0.023, 0.026, 0.003, { k: PL, c: 0x111214, s: 3 }); b.tube(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU; return [kx, ky - 0.018 + Math.cos(a) * 0.0105, kz - 0.048 + Math.sin(a) * 0.0105]; }).slice(0, 12), 0.0009, { loop: true, k: ME, c: 0xc4c8ce, seg: 5, n: 30 }); b.box(T(kx, ky - 0.047, kz - 0.05, 0.1, 0.4), 0.02, 0.036, 0.003, 0.0014, { k: LE, c: 0x8a1f24, s: 3 });
  const hz = zo(0, 0.79); b.sweep([[0, 0.805, hz + 0.004], [0, 0.803, hz - 0.012], [0, 0.788, hz - 0.026], [0, 0.772, hz - 0.024], [0, 0.768, hz - 0.034], [0, 0.778, hz - 0.044]], rrect(0.018, 0.0085, 0.0035, 4), { k: PL, c: 0x3b3e43, n: 30, sc: t => 1 - 0.3 * t }); b.box(T(0, 0.8, hz + 0.0005), 0.034, 0.036, 0.008, 0.0035, { k: PL, c: 0x303236, s: 3 });
  // 掛鉤上的手搖飲：杯子、封膜、吸管、提繩
  const cz = hz - 0.053, cy = 0.572, y1 = cy + 0.104; b.lathe(T(0, cy, cz, 0.05), [[0, 0.0005], [0.0285, 0], [0.0312, 0.003], [0.0335, 0.024], [0.034, 0.028], [0.0385, 0.07], [0.0428, 0.116], [0.0452, 0.1195], [0.0456, 0.123], [0.0446, 0.1262], [0.042, 0.127], [0.03, 0.1266], [0, 0.1262]], 40, { k: GL, c: (i, j) => j < 3 ? ((i * 5 + j * 3) % 4 ? 0x2b1a12 : 0x4a3022) : j < 6 ? 0xb98d60 : j < 10 ? 0xe9e6dc : (i >> 2) % 5 === 0 ? 0x2f8f6a : 0xf1ede2 });
  b.grid(24, 3, (i, j, u, v) => { const t = u * TAU, yy = lp(0.05, 0.088, v), r = lp(0.0366, 0.0403, v) + 0.0004; return [Math.cos(t) * r, cy + yy, cz + Math.sin(t) * r]; }, { cu: true, k: PL, see: [0, cy + 0.07, -3], c: (i, j) => j === 1 && i % 3 ? 0xf4f1e6 : 0x2f8f6a }); b.tube([[0.01, cy + 0.05, cz], [0.014, cy + 0.128, cz - 0.004], [0.022, cy + 0.2, cz - 0.012]], 0.0052, { k: GL, c: 0xd9573f, seg: 10, n: 8 });
  b.tube(Array.from({ length: 24 }, (_, i) => [Math.cos(i / 24 * TAU) * 0.0432, y1, cz + Math.sin(i / 24 * TAU) * 0.0432]), 0.0021, { loop: true, k: PL, c: 0xe6e2d6, seg: 6, n: 48 }); for (const q of [-1, 1]) b.tube([[q * 0.0435, y1, cz], [q * 0.041, y1 + 0.03, cz + 0.002], [q * 0.016, y1 + 0.085, hz - 0.04], [q * 0.004, 0.772, hz - 0.034], [0, 0.7745, hz - 0.034]], 0.0021, { k: PL, c: 0xe6e2d6, seg: 6, n: 22 });
  b.grid(34, 108, (i, j, u, v) => { const x = lp(-0.186, 0.186, u), z = lp(-0.172, 0.392, v), ax = Math.abs(x), e = Math.min(z + 0.172, 0.392 - z), rib = ax < 0.142 && e > 0.03 ? 0.0034 * Math.max(0, Math.cos(z * TAU / 0.0285)) : 0, lip = 0.006 * Math.exp(-Math.pow((ax - 0.1525) / 0.005, 2)), dn = 0.052 * Math.pow(sm(0.158, 0.186, ax), 1.8) + 0.03 * Math.pow(sm(0.02, 0, e), 2); return [x, 0.3815 + rib + lip - dn, z]; }, { cu: true, see: [0, 2, 0.1], k: (i, j, x) => { const a = Math.abs(i + 0.5 - 17) / 17 * 0.186; return a > 0.157 ? GL : PL; }, c: i => { const a = Math.abs(i + 0.5 - 17) / 17 * 0.186; return a > 0.157 ? pa : a > 0.147 ? 0x3a3c41 : 0x1d1e21; } });
  b.grid(24, 16, (i, j, u, v) => { const y = lp(0.378, 0.6, v), w = lp(0.15, 0.118, Math.pow(v, 0.8)), x = lp(-w, w, u); return [x, y, lp(0.386, 0.408, v) - 0.016 * Math.pow(Math.abs(x) / w, 3) - 0.012 * sm(0.18, 0, v)]; }, { k: PL, c: 0x1f2024, see: [0, 1.2, -0.5] });
  b.box(T(0.09, 0.872, zo(0.09, 0.872) - 0.001, 0.2, 0.2), 0.03, 0.02, 0.005, 0.0022, { k: PL, c: 0x1a1b1e, s: 3 }); b.box(T(0.0, 0.905, zo(0, 0.905) - 0.0006, 0.35), 0.05, 0.02, 0.0012, 0.0005, { k: PL, c: 0xe3dfd2, s: 1 }); for (let k = 0; k < 3; k++) b.box(T(0.0, 0.9105 - k * 0.0052, zo(0, 0.905) - 0.0016 + (1 - k) * -0.0012, 0.35), 0.038 - k * 0.006, 0.0013, 0.0008, 0.0003, { k: PL, c: 0x3a3c40, s: 1 });
  for (const q of [-1, 1]) for (const y of [0.53, 0.9]) { const w = 0.2 * Math.sqrt(Math.max(0.01, 1 - Math.pow((y - 0.68) / 0.36, 2))) * 0.78; b.lathe(T(q * w, y, zo(q * w, y) + 0.0005, -H2), [[0.0058, -0.003], [0.0058, 0.001], [0.0042, 0.0022], [0.0028, 0.0008], [0, 0.0008]], 14, { k: ME, c: 0x7b7f85, flip: true }); }
  return b;
}
const TYPES = ['sedan', 'taxi', 'police', 'hatch', 'suv', 'van', 'sports', 'truck', 'super', 'gt', 'roadster', 'muscle', 'tuner', 'ev', 'bus', 'dump', 'tanker', 'semi', 'scooter'];
root.CockpitGeo = { Bld, spec, sideShells, rrect, shell: (s, S) => s.scoot ? scootBody(s, S) : shell(s, S), wheel: (s, S) => s.scoot ? scootBar(s, S) : wheel(s, S), charm, scheme, SCH, TYPES, T, NM, MATS: { PL, LE, FA, CA, GL, ME, EM } };
})(typeof window !== 'undefined' ? window : globalThis);
