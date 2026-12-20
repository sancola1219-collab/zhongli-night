'use strict';
/* 房子室內（一）：做模型的小工具（圓角方塊、軟墊、車床曲面…）、程式畫的貼圖、室內自己的打光。
   室內的光自己算（每個房間一盞燈＋窗戶透進來的天光＋牆角變暗＋手電筒），不加 three.js 的燈——加燈會讓全部材質重編。 */
(function () {
const LT = G.loot = G.loot || {};
const rgb = Batch.rgb;

/* ---------- 模型工具：座標都是公尺，+Y 上；at() 把之後畫的東西放到某個位置、轉某個角度 ---------- */
const RB = (() => {
  const L = [], I = (x, y, z, ax) => ((x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0)) * 3 + ax, q = (a, b, c, d) => L.push(a, b, c, a, c, d), e = (A, B, C, D, f) => f ? q(A, B, C, D) : q(D, C, B, A);
  q(I(-1, -1, 1, 2), I(1, -1, 1, 2), I(1, 1, 1, 2), I(-1, 1, 1, 2)); q(I(1, -1, -1, 2), I(-1, -1, -1, 2), I(-1, 1, -1, 2), I(1, 1, -1, 2));
  q(I(1, -1, 1, 0), I(1, -1, -1, 0), I(1, 1, -1, 0), I(1, 1, 1, 0)); q(I(-1, -1, -1, 0), I(-1, -1, 1, 0), I(-1, 1, 1, 0), I(-1, 1, -1, 0));
  q(I(-1, 1, 1, 1), I(1, 1, 1, 1), I(1, 1, -1, 1), I(-1, 1, -1, 1)); q(I(-1, -1, -1, 1), I(1, -1, -1, 1), I(1, -1, 1, 1), I(-1, -1, 1, 1));
  for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
    e(I(-1, s1, s2, 1), I(-1, s1, s2, 2), I(1, s1, s2, 2), I(1, s1, s2, 1), s1 * s2 > 0);   // 沿 X 的邊
    e(I(s1, -1, s2, 2), I(s1, -1, s2, 0), I(s1, 1, s2, 0), I(s1, 1, s2, 2), s1 * s2 > 0);   // 沿 Y
    e(I(s1, s2, -1, 0), I(s1, s2, -1, 1), I(s1, s2, 1, 1), I(s1, s2, 1, 0), s1 * s2 < 0);   // 沿 Z
    for (const s3 of [-1, 1]) { const A = I(s1, s2, s3, 0), B = I(s1, s2, s3, 1), C = I(s1, s2, s3, 2); if (s1 * s2 * s3 > 0) L.push(A, B, C); else L.push(A, C, B); }
  }
  return L;
})();
/* 圓角軟墊的單位形狀（方圓程度 e、分幾段）：很多枕頭坐墊都一樣，算一次就好 */
const SF = {}, pwr = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
function softU(N, E) { const key = N + '_' + E; let q = SF[key]; if (q) return q; const M = Math.max(4, N >> 1); q = SF[key] = []; for (let j = 0; j <= M; j++) { const a = (j / M - 0.5) * Math.PI, ca = Math.cos(a), sa = Math.sin(a); for (let i = 0; i <= N; i++) { const t = i / N * TAU, ct = Math.cos(t), st = Math.sin(t); q.push(pwr(ca, E) * pwr(ct, E), pwr(sa, E), pwr(ca, E) * pwr(st, E), pwr(ca, 2 - E) * pwr(ct, 2 - E), pwr(sa, 2 - E), pwr(ca, 2 - E) * pwr(st, 2 - E)); } } return q; }
class MB {
  /* cx：好幾個貼圖的模型共用同一個變換和房間編號（家具一次用到木紋、布、貼紙） */
  constructor(cx) { this.cx = cx || { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], st: [], room: 0 }; this.nv = 0; this.a = new Float32Array(336); this.i = []; this.k = [1, 1, 1]; this.gl = 0.15; this.em = 0; this.ts = 1; this.gr = false; } // a：每個頂點 14 個數字（位置 3、法線 3、顏色 3、貼圖 2、房間、光澤、發光）
  /* 裝不下就換大一點的 */
  grow() { const b = new Float32Array(this.a.length * (this.a.length > 2e6 ? 1.5 : 4)); b.set(this.a); this.a = b; }
  get m() { return this.cx.m; }
  get size() { return this.i.length; }
  /* 目前的變換再疊一層：平移＋依序繞 Y、X、Z 轉 */
  push(x, y, z, ry, rx, rz) {
    this.cx.st.push(this.cx.m); const a = this.cx.m, cy = Math.cos(ry || 0), sy = Math.sin(ry || 0), cx = Math.cos(rx || 0), sx = Math.sin(rx || 0), cz = Math.cos(rz || 0), sz = Math.sin(rz || 0);
    const r = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx], m = new Array(12);
    for (let i = 0; i < 3; i++) { const o = i * 4; for (let j = 0; j < 3; j++) m[o + j] = a[o] * r[j] + a[o + 1] * r[3 + j] + a[o + 2] * r[6 + j]; m[o + 3] = a[o] * x + a[o + 1] * y + a[o + 2] * z + a[o + 3]; }
    this.cx.m = m; return this;
  }
  pop() { this.cx.m = this.cx.st.pop(); return this; }
  at(x, y, z, ry, fn, rx, rz) { this.push(x, y, z, ry, rx, rz); fn(this); this.pop(); return this; }
  /* 之後的顏色；g 光澤 0–1、e 自發光（正的：跟著房間的燈亮滅；負的：一直亮） */
  col(hex, g, e) { this.k = rgb(hex); this.gl = g === undefined ? 0.15 : g; this.em = e || 0; return this; }
  pt(x, y, z) { const m = this.m; return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]]; }
  v(x, y, z, a, b, c, u, w) {
    const m = this.cx.m, k = this.k, o = this.nv * 14; if (o + 14 > this.a.length) this.grow(); const t = this.a;
    t[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; t[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; t[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    t[o + 3] = m[0] * a + m[1] * b + m[2] * c; t[o + 4] = m[4] * a + m[5] * b + m[6] * c; t[o + 5] = m[8] * a + m[9] * b + m[10] * c;
    t[o + 6] = k[0]; t[o + 7] = k[1]; t[o + 8] = k[2]; t[o + 9] = u || 0; t[o + 10] = w || 0; t[o + 11] = this.cx.room; t[o + 12] = this.gl; t[o + 13] = this.em;
    return this.nv++;
  }
  /* 四邊形（逆時針朝外）；uv：[u0,v0,u1,v1] */
  quad(a, b, c, d, n, uv) { const t = uv || [0, 0, 1, 1], k = this.v(a[0], a[1], a[2], n[0], n[1], n[2], t[0], t[1]); this.v(b[0], b[1], b[2], n[0], n[1], n[2], t[2], t[1]); this.v(c[0], c[1], c[2], n[0], n[1], n[2], t[2], t[3]); this.v(d[0], d[1], d[2], n[0], n[1], n[2], t[0], t[3]); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this; }
  /* 面向 +Z 的一片（貼圖、海報、螢幕） */
  face(x, y, z, w, h, uv) { const a = w / 2, b = h / 2; return this.quad([x - a, y - b, z], [x + a, y - b, z], [x + a, y + b, z], [x - a, y + b, z], [0, 0, 1], uv); }
  /* 扁扁的布筒（褲管、袖子、衣身）：沿著 P 這條線鋪，w(t) 半寬、h(t) 厚度；邊緣圓圓地貼地，有不規則的摺痕，凹的地方比較暗 */
  flat2(P, w, h, sd, o) {
    o = o || {}; const NX = o.nx || 14, NT = o.nt || 24, b = this.nv, k0 = this.k, n = P.length - 1, Q = [], cr = (t, c) => { const f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), u = f - i, p = j => P[Math.min(n, Math.max(0, j))][c], a = p(i - 1), q = p(i), d = p(i + 1), e = p(i + 2); return 0.5 * (2 * q + (d - a) * u + (2 * a - 5 * q + 4 * d - e) * u * u + (3 * q - a - 3 * d + e) * u * u * u); }, rg = v => Math.pow(1 - Math.abs(Math.sin(v)), 2.2);
    for (let j = 0; j <= NT; j++) { const t = j / NT, x = cr(t, 0), z = cr(t, 1), dx = cr(Math.min(1, t + 0.01), 0) - cr(Math.max(0, t - 0.01), 0), dz = cr(Math.min(1, t + 0.01), 1) - cr(Math.max(0, t - 0.01), 1), l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l, e0 = o.open ? 1 : Math.sqrt(Math.min(1, t * 9 + 0.04)), e1 = Math.sqrt(Math.min(1, (1 - t) * (o.open2 ? 60 : 10) + (o.open2 ? 0.5 : 0.06))), W = w(t) * (0.82 + 0.18 * e0 * e1), H = h(t) * e0 * e1;
      for (let i = 0; i <= NX; i++) { const a = i / NX * Math.PI, c = Math.cos(a), s = Math.sin(a), f = 0.55 * rg(t * 5.2 + c * 1.1 + sd) + 0.4 * rg(t * 9.1 - c * 1.9 + sd * 1.7) + 0.35 * rg(c * 2.3 + t * 2.1 + sd * 2.3), ww = W * (1 + 0.05 * Math.sin(t * 17 + sd + (c > 0 ? 0 : 2)) + 0.03 * Math.sin(t * 31 + sd * 2)); Q.push([x + nx * c * ww, (o.y || 0) + 0.002 + H * Math.pow(s, 0.62) * (0.42 + 0.62 * f), z + nz * c * ww, f * s, a]); } }
    const at = (i, j) => Q[Math.min(NT, Math.max(0, j)) * (NX + 1) + Math.min(NX, Math.max(0, i))];
    for (let j = 0; j <= NT; j++) for (let i = 0; i <= NX; i++) { const A = at(i, j), l = at(i - 1, j), r = at(i + 1, j), u = at(i, j - 1), d = at(i, j + 1), ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], cx = d[0] - u[0], cy = d[1] - u[1], cz = d[2] - u[2]; let nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax; const q = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1), hem = o.hem && (j > NT - 3 || (o.hem > 1 && j < 3)) ? 0.8 : 1, v = (0.62 + 0.44 * Math.min(1, A[3])) * hem * (i === 0 || i === NX ? 0.72 : 1); this.k = [k0[0] * v, k0[1] * v, k0[2] * v]; this.v(A[0], A[1], A[2], nx * q, ny * q, nz * q, A[0] / this.ts, A[2] / this.ts); if (i < NX && j < NT) { const c = b + j * (NX + 1) + i; this.i.push(c, c + NX + 1, c + NX + 2, c, c + NX + 2, c + 1); } }
    this.k = k0; return this;
  }
  /* 丟在地上的衣服：k＝0 短袖、1 長褲。一條一條布筒拼起來：褲腰加兩條彎彎的褲管；衣身加兩隻袖子、領口 */
  garment(W, D, H, sd, k) {
    const s = Math.max(0.55, Math.min(1.05, (W + D) / 1.15)), S = v => Math.sin(sd * v + v), j = v => 0.06 * S(v) * s, k0 = this.k, dk = m => { this.k = [k0[0] * m, k0[1] * m, k0[2] * m]; };
    if (k) { const a = 0.16 + 0.14 * S(1.3), c = 0.2 + 0.16 * S(2.7), hp = [[-0.0, -0.4], [0.01, -0.3], [0.0, -0.2], [0, -0.1]].map(q => [q[0] * s, q[1] * s]);
      /* 一條褲管往下伸直、一條在膝蓋往外彎；兩條不要繞成一圈，不然中間會空一個洞，看不出是褲子 */ this.flat2([[0.08 * s, -0.24 * s], [0.1 * s, -0.08 * s], [(0.1 + a * 0.3) * s, 0.08 * s], [(0.09 + a * 0.5) * s + j(3), 0.23 * s], [(0.1 + a * 0.6) * s, 0.36 * s]], t => (0.098 - 0.026 * t) * s, () => H * 0.85, sd + 1, { open2: 1, hem: 1 }); this.flat2([[-0.08 * s, -0.24 * s], [-0.105 * s, -0.09 * s], [(-0.12 - c * 0.08) * s, 0.06 * s], [(-0.19 - c * 0.12) * s, 0.16 * s + j(5)], [(-0.3 - c * 0.04) * s, (0.2 - c * 0.3) * s + j(4)]], t => (0.098 - 0.026 * t) * s, () => H * 0.85, sd + 4, { open2: 1, hem: 1 });
      this.flat2(hp, t => (0.168 + 0.026 * t) * s, () => H, sd, { open: 1, nx: 20, nt: 12 }); dk(0.72); this.flat2([[-0.0, -0.425 * s], [0.005 * s, -0.385 * s]], () => 0.168 * s, () => H * 1.06, sd, { open: 1, open2: 1, nx: 20, nt: 3 }); dk(0.3); this.flat2([[0, -0.432 * s], [0, -0.42 * s]], () => 0.15 * s, () => H * 0.5, sd, { open: 1, open2: 1, nx: 12, nt: 2 }); }
    else { const b = 0.05 * S(1.9); for (const q of [-1, 1]) this.flat2([[q * 0.15 * s, -0.25 * s], [q * 0.24 * s, (-0.2 + b * q) * s], [q * 0.33 * s, (-0.1 + b * 2 * q) * s]], t => (0.092 - 0.012 * t) * s, () => H * 0.8, sd + q * 2, { open2: 1, hem: 1, nt: 14 }); this.flat2([[0, -0.33 * s], [0.0, -0.2 * s], [0.02 * s + b * s, 0], [0.04 * s + b * 1.6 * s, 0.2 * s], [b * 2 * s, 0.34 * s]], t => (0.13 + 0.1 * Math.min(1, t * 5) - 0.012 * t) * s, () => H, sd, { open2: 1, hem: 1, nx: 20 }); dk(0.6); const r = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * 2; r.push([Math.cos(a) * 0.068 * s, H * 0.62 + 0.003, (-0.305 + Math.sin(a) * 0.036) * s]); } this.pipe(r, 0.0075 * s, 6); dk(0.28); this.at(0, H * 0.62, -0.305 * s, 0, q => q.soft(0, -0.002, 0, 0.12 * s, 0.006, 0.06 * s, 1, 12)); }
    this.k = k0; return this;
  }
  /* 掛著的衣服、布袋：從上面一點垂下來，越往下摺痕越深；W 是半寬（0～1 → 公尺）的函式 */
  hung(H, W, D, sd, fold) {
    const NX = 24, NY = 20, b = this.nv, k0 = this.k, Q = []; fold = fold || 0.02;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const s = i / NX * 2 - 1, t = j / NY, w = W(t), q = Math.sqrt(Math.max(0, 1 - s * s * s * s)), f = 0.62 * Math.cos(s * 9 + sd + Math.sin(t * 2.6 + sd) * 0.8) + 0.38 * Math.cos(s * 19 + sd * 2.3 + t * 1.4), m = Math.min(1, t * 2.4) * fold; Q.push([s * w + Math.sin(t * 3 + sd) * 0.008, -t * H - s * s * 0.05 * Math.min(1, t * 5) + 0.008 * Math.sin(s * 8 + sd) * t, 0.006 + q * (D * (0.45 + 0.55 * t) + m * f), f]); }
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const at = (a, c) => Q[Math.min(NY, Math.max(0, c)) * (NX + 1) + Math.min(NX, Math.max(0, a))], A = at(i, j), l = at(i - 1, j), r = at(i + 1, j), u = at(i, j - 1), d = at(i, j + 1), ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], cx = u[0] - d[0], cy = u[1] - d[1], cz = u[2] - d[2], nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx, n = Math.hypot(nx, ny, nz) || 1, v = 0.82 + 0.2 * A[3] * Math.min(1, j / NY * 2.4); this.k = [k0[0] * v, k0[1] * v, k0[2] * v]; this.v(A[0], A[1], A[2], nx / n, ny / n, nz / n, A[0] / this.ts, A[1] / this.ts); if (i < NX && j < NY) { const o = b + j * (NX + 1) + i; this.i.push(o, o + NX + 1, o + NX + 2, o, o + NX + 2, o + 1); } }
    this.k = k0; return this;
  }
  /* 蓋在東西上面的布：中間高高低低（底下有椅背、箱子），四邊垂到地上，越往下摺痕越深 */
  drape(W, H, D, sd) {
    const N = 72, M = 15, b = this.nv, k0 = this.k, Q = [], sm = (a, c, t) => { const x = Math.min(1, Math.max(0, (t - a) / (c - a))); return x * x * (3 - 2 * x); }, RR = [0, 0.2, 0.42, 0.62, 0.8, 0.91, 0.975, 1, 1.01, 1.02, 1.035, 1.05, 1.07, 1.095, 1.13, 1.2], YY = [1, 1, 1, 1, 1, 0.985, 0.93, 0.84, 0.72, 0.59, 0.46, 0.33, 0.21, 0.1, 0.03, 0.008];
    const top = (x, z) => H * (0.6 + 0.28 * sm(0.02, -0.34, z) + 0.14 * sm(0.02, 0.2, x * Math.cos(sd)) * sm(0.25, -0.1, z) + 0.03 * Math.sin(x * 5 + sd) * Math.cos(z * 4 + sd) - 0.05 * Math.pow(1 - Math.abs(Math.sin(x * 3.1 + z * 2.2 + sd)), 4)), sg = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, r = RR[j], cx = sg(Math.cos(a), 0.42), cz = sg(Math.sin(a), 0.42), dn = sm(5, M, j), f = 0.6 * Math.cos(a * 11 + sd + Math.sin(a * 3 + sd) * 1.5) + 0.4 * Math.cos(a * 23 + sd * 2.1), k = r + f * 0.05 * dn, x = cx * k * W / 2, z = cz * k * D / 2; Q.push([x, Math.max(0.006, top(cx * Math.min(1, r) / 2, cz * Math.min(1, r) / 2) * YY[j]), z, f * dn]); }
    const at = (i, j) => Q[Math.min(M, Math.max(0, j)) * (N + 1) + ((i % N) + N) % N];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const A = at(i, j), l = at(i - 1, j), r = at(i + 1, j), u = at(i, j - 1), d = at(i, j + 1); let ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], cx = d[0] - u[0], cy = d[1] - u[1], cz = d[2] - u[2], nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax; if (!j || Math.hypot(nx, ny, nz) < 1e-9) { nx = 0; ny = -1; nz = 0; } const q = -1 / Math.hypot(nx, ny, nz), v = 0.84 + 0.18 * A[3]; this.k = [k0[0] * v, k0[1] * v, k0[2] * v]; this.v(A[0], A[1], A[2], nx * q, ny * q, nz * q, (A[0] + A[2] * 0.6) / this.ts, (A[1] + A[2] * 0.8) / this.ts); if (i < N && j < M) { const o = b + j * (N + 1) + i; this.i.push(o, o + 1, o + N + 2, o, o + N + 2, o + N + 1); } }
    this.k = k0; return this;
  }
  /* 一片葉子：從原點往 +Z 長出去，先往上再垂下來，中間有一條葉脈凹下去；L 長、W 寬、up 起始角度、dr 下垂多少 */
  leaf(L, W, up, dr, n) {
    n = n || 6; const b = this.nv, k0 = this.k; let y = 0, z = 0, a = up; for (let i = 0; i <= n; i++) { const t = i / n, w = W * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(0.999, 0.06 + t * 0.94)), 0.75) * (1 - t * 0.25), f = 0.22 * w, ny = Math.cos(a), nz = -Math.sin(a); for (let j = -1; j <= 1; j++) { const s = j ? 1 + 0.16 * t : 0.72; this.k = [k0[0] * s, k0[1] * s, k0[2] * (j ? 1 : 0.8)]; const l = Math.hypot(0.4, 1); this.v(j * w, y + (j ? f * ny : 0), z + (j ? f * nz : 0), -j * 0.4 / l, ny / l, nz / l, 0, 0); } if (i < n) { const o = b + i * 3; this.i.push(o, o + 1, o + 4, o, o + 4, o + 3, o + 1, o + 2, o + 5, o + 1, o + 5, o + 4); } a -= dr / n; y += Math.sin(a) * L / n; z += Math.cos(a) * L / n; } this.k = k0; return this;
  }
  flat(x, y, z, w, d, uv) { const a = w / 2, b = d / 2; return this.quad([x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b], [0, 1, 0], uv); }
  /* 方塊：(x,y,z) 是底面中心；r 圓角半徑（倒角＋平滑法線，邊緣會有一條亮邊）。貼圖照公尺數鋪 */
  box(x, y, z, w, h, d, r, o) {
    const X = w / 2, Y = h / 2, Z = d / 2, cy = y + Y, s = (o && o.ts) || this.ts, f = o && o.f; r = Math.min(r || 0, X * 0.98, Y * 0.98, Z * 0.98); if (r > 0.0015) return this.rbox(x, cy, z, X, Y, Z, r, s);
    const gr = this.gr, jo = gr ? Math.abs(x * 3.7 + cy * 5.3 + z * 2.9 + w * 1.7) % 1 : 0, V = (a, b, c, n0, n1, n2, u, v) => { if (gr) { u += jo * 2.3; v += jo * 1.9; if (n2 ? Y > X : n0 ? Y > Z : Z > X) { const t = u; u = v; v = t; } } return this.v(x + a, cy + b, z + c, n0, n1, n2, u / s, v / s); };
    const q = (a, b, c, d2) => this.i.push(a, b, c, a, c, d2);
    {
      if (!f || f.f !== 0) q(V(-X, -Y, Z, 0, 0, 1, -X, -Y), V(X, -Y, Z, 0, 0, 1, X, -Y), V(X, Y, Z, 0, 0, 1, X, Y), V(-X, Y, Z, 0, 0, 1, -X, Y));
      if (!f || f.b !== 0) q(V(X, -Y, -Z, 0, 0, -1, X, -Y), V(-X, -Y, -Z, 0, 0, -1, -X, -Y), V(-X, Y, -Z, 0, 0, -1, -X, Y), V(X, Y, -Z, 0, 0, -1, X, Y));
      if (!f || f.r !== 0) q(V(X, -Y, Z, 1, 0, 0, -Z, -Y), V(X, -Y, -Z, 1, 0, 0, Z, -Y), V(X, Y, -Z, 1, 0, 0, Z, Y), V(X, Y, Z, 1, 0, 0, -Z, Y));
      if (!f || f.l !== 0) q(V(-X, -Y, -Z, -1, 0, 0, -Z, -Y), V(-X, -Y, Z, -1, 0, 0, Z, -Y), V(-X, Y, Z, -1, 0, 0, Z, Y), V(-X, Y, -Z, -1, 0, 0, -Z, Y));
      if (!f || f.t !== 0) q(V(-X, Y, Z, 0, 1, 0, -X, -Z), V(X, Y, Z, 0, 1, 0, X, -Z), V(X, Y, -Z, 0, 1, 0, X, Z), V(-X, Y, -Z, 0, 1, 0, -X, Z));
      if (f && f.d) q(V(-X, -Y, -Z, 0, -1, 0, -X, -Z), V(X, -Y, -Z, 0, -1, 0, X, -Z), V(X, -Y, Z, 0, -1, 0, X, Z), V(-X, -Y, Z, 0, -1, 0, -X, Z));
      return this;
    }
  }
  /* 圓角方塊：每個角 3 個頂點（各屬一面），倒角的面共用頂點 → 法線平滑過渡。接法都一樣，RB 只算一次 */
  rbox(x, cy, z, X, Y, Z, r, s) {
    const a = X - r, b = Y - r, c = Z - r, k = this.nv, I = this.i;
    if (this.gr) { /* 木頭：紋路順著最長的方向，每塊從不同地方開始 */ const jo = Math.abs(x * 3.7 + cy * 5.3 + z * 2.9 + X * 3.4) % 1, ou = jo * 2.3, ov = jo * 1.9, V = (A, B, C, n0, n1, n2, u, v, f) => f ? this.v(A, B, C, n0, n1, n2, (v + ov) / s, (u + ou) / s) : this.v(A, B, C, n0, n1, n2, (u + ou) / s, (v + ov) / s); for (let j = 0; j < 8; j++) { const p = j & 4 ? 1 : -1, q = j & 2 ? 1 : -1, t = j & 1 ? 1 : -1; V(x + p * X, cy + q * b, z + t * c, p, 0, 0, -p * t * c, q * b, Y > Z); V(x + p * a, cy + q * Y, z + t * c, 0, q, 0, p * a, -t * c, Z > X); V(x + p * a, cy + q * b, z + t * Z, 0, 0, t, p * a, q * b, Y > X); } for (let j = 0; j < RB.length; j++) I.push(k + RB[j]); return this; }
    if (r >= 0.035) return this.rboxR(x, cy, z, a, b, c, r, s);
    for (let j = 0; j < 8; j++) { const p = j & 4 ? 1 : -1, q = j & 2 ? 1 : -1, t = j & 1 ? 1 : -1; this.v(x + p * X, cy + q * b, z + t * c, p, 0, 0, -p * t * c / s, q * b / s); this.v(x + p * a, cy + q * Y, z + t * c, 0, q, 0, p * a / s, -t * c / s); this.v(x + p * a, cy + q * b, z + t * Z, 0, 0, t, p * a / s, q * b / s); }
    for (let j = 0; j < RB.length; j++) I.push(k + RB[j]); return this;
  }
  /* 圓角很大的方塊（沙發、椅墊、螢幕外殼）：每個角真的是圓的，不是切一刀 */
  rboxR(x, y, z, a, b, c, r, s) {
    const n = r > 0.06 ? 5 : 3, HF = Math.PI / 2, C0 = [], k0 = this.nv, I = this.i; let u = 0; for (let q = 0; q < 4; q++) { const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1; for (let i = 0; i <= n; i++) { const t = (q + i / n) * HF; C0.push([Math.cos(t), Math.sin(t), sx * a, sz * c, u + r * HF * i / n]); } u += r * HF + 2 * (q & 1 ? c : a); } C0.push([1, 0, a, c, u]);
    const W = C0.length; for (let h = -1; h < 2; h += 2) for (let i = 0; i <= n; i++) { const la = (h < 0 ? i / n - 1 : i / n) * HF, cl = Math.cos(la), sl = Math.sin(la); for (const q of C0) this.v(x + q[2] + q[0] * cl * r, y + h * b + sl * r, z + q[3] + q[1] * cl * r, q[0] * cl, sl, q[1] * cl, -q[4] / s, (h * b + la * r) / s); }
    for (let j = 0; j < 2 * n + 1; j++) for (let i = 0; i < W - 1; i++) { const k = k0 + j * W + i; I.push(k, k + W, k + W + 1, k, k + W + 1, k + 1); }
    const Y = b + r; this.quad([x - a, y + Y, z + c], [x + a, y + Y, z + c], [x + a, y + Y, z - c], [x - a, y + Y, z - c], [0, 1, 0], [-a / s, -c / s, a / s, c / s]); return this.quad([x - a, y - Y, z - c], [x + a, y - Y, z - c], [x + a, y - Y, z + c], [x - a, y - Y, z + c], [0, -1, 0], [-a / s, -c / s, a / s, c / s]);
  }
  /* 圓柱／圓錐台：(x,y,z) 底面中心 */
  cyl(x, y, z, r0, r1, h, seg, o) {
    const s = Math.max(seg || 12, Math.max(r0, r1) > 0.14 ? 26 : Math.max(r0, r1) > 0.05 ? 18 : 0), c = o && o.cap !== undefined ? o.cap : 3, sl = (r0 - r1) / (h || 1), l = Math.hypot(1, sl), b = this.nv, ts = this.ts;
    for (let i = 0; i <= s; i++) { const t = i / s * TAU, cs = Math.cos(t), sn = Math.sin(t); this.v(x + cs * r0, y, z + sn * r0, cs / l, sl / l, sn / l, t * r0 / ts, 0); this.v(x + cs * r1, y + h, z + sn * r1, cs / l, sl / l, sn / l, t * r0 / ts, h / ts); }
    for (let i = 0; i < s; i++) { const k = b + i * 2; this.i.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    if (c & 1 && r1 > 0.001) { const m = this.v(x, y + h, z, 0, 1, 0, 0, 0); for (let i = 0; i <= s; i++) { const t = i / s * TAU; this.v(x + Math.cos(t) * r1, y + h, z + Math.sin(t) * r1, 0, 1, 0, Math.cos(t) * r1 / ts, Math.sin(t) * r1 / ts); if (i) this.i.push(m, m + i + 1, m + i); } }
    if (c & 2 && r0 > 0.001) { const m = this.v(x, y, z, 0, -1, 0, 0, 0); for (let i = 0; i <= s; i++) { const t = i / s * TAU; this.v(x + Math.cos(t) * r0, y, z + Math.sin(t) * r0, 0, -1, 0, 0, 0); if (i) this.i.push(m, m + i, m + i + 1); } }
    return this;
  }
  /* 車床曲面：輪廓 [[半徑,高],…] 由下往上（花瓶、碗、燈罩、馬桶） */
  lathe(x, y, z, pr, seg, sx, sz) {
    let mr = 0; for (const q of pr) mr = Math.max(mr, q[0]); const s = Math.max(seg || 14, mr > 0.14 ? 28 : mr > 0.05 ? 20 : mr > 0.024 ? 16 : 0), n = pr.length, b = this.nv; sx = sx || 1; sz = sz || 1;
    for (let j = 0; j < n; j++) { const a = pr[Math.max(0, j - 1)], c = pr[Math.min(n - 1, j + 1)]; let nr = c[1] - a[1], ny = -(c[0] - a[0]); const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; for (let i = 0; i <= s; i++) { const t = i / s * TAU, cs = Math.cos(t), sn = Math.sin(t); this.v(x + cs * pr[j][0] * sx, y + pr[j][1], z + sn * pr[j][0] * sz, cs * nr / sx, ny, sn * nr / sz, i / s, pr[j][1]); } }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < s; i++) { const k = b + j * (s + 1) + i, q = k + s + 1; this.i.push(k, q, q + 1, k, q + 1, k + 1); }
    return this;
  }
  /* 有摺子的車床曲面（收起來的雨傘、蓮花、花瓣、紙杯）：n 摺、amp 摺多深、tw 整根扭多少；凹的地方比較暗 */
  flute(x, y, z, pr, n, amp, tw, pw) {
    const s = n * 6, m = pr.length, b = this.nv, k0 = this.k, F = (j, i) => { j = Math.min(m - 1, Math.max(0, j)); const t = i / s * TAU, f = Math.pow(Math.abs(Math.cos(t * n / 2)), pw || 1), r = pr[j][0] * (1 - amp + amp * f), a = t + (tw || 0) * j / (m - 1); return [Math.cos(a) * r, pr[j][1], Math.sin(a) * r, f]; };
    for (let j = 0; j < m; j++) for (let i = 0; i <= s; i++) { const A = F(j, i), L = F(j, i - 1), Q = F(j, i + 1), U = F(j - 1, i), V = F(j + 1, i), ax = Q[0] - L[0], ay = Q[1] - L[1], az = Q[2] - L[2], cx = V[0] - U[0], cy = V[1] - U[1], cz = V[2] - U[2]; let nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) { nx = 0; ny = pr[Math.max(0, j - 1)][0] - pr[Math.min(m - 1, j + 1)][0]; nz = 0; } const q = 1 / (Math.hypot(nx, ny, nz) || 1), v = 0.55 + 0.45 * A[3]; this.k = [k0[0] * v, k0[1] * v, k0[2] * v]; this.v(x + A[0], y + A[1], z + A[2], nx * q, ny * q, nz * q, 0, 0); if (j < m - 1 && i < s) { const c = b + j * (s + 1) + i, d = c + s + 1; this.i.push(c, d, d + 1, c, d + 1, c + 1); } }
    this.k = k0; return this;
  }
  basin(x, z, rg, N) {
    N = N || 44; const b = this.nv, k0 = this.k, sq = (a, e) => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), e), Math.sign(s) * Math.pow(Math.abs(s), e)]; };
    rg.forEach((q, j) => { const P = rg[Math.max(0, j - 1)], Q = rg[Math.min(rg.length - 1, j + 1)], dr = (Q[0] - P[0] + Q[1] - P[1]) / 2, dy = Q[2] - P[2], l = Math.hypot(dr, dy) || 1, v = q[5] || 1; this.k = [k0[0] * v, k0[1] * v, k0[2] * v]; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, c = sq(a, q[3]), n = sq(a, q[3] < 0.5 ? 1.6 : 1), o = b + (j - 1) * (N + 1) + i; this.v(x + c[0] * q[0], q[2], z + (q[4] || 0) + c[1] * q[1], n[0] * dy / l, -dr / l, n[1] * dy / l); if (j && i < N) this.i.push(o, o + N + 1, o + N + 2, o, o + N + 2, o + 1); } });
    this.k = k0; return this;
  }
  /* 圓角的軟東西（枕頭、坐墊、棉被、球）：e 越小越方（1 是橢球） */
  /* 布：一整片有皺褶的布（窗簾、浴簾），上面收緊、下面散開 */
  cloth(x, y, z, w, h, folds, amp, ph) {
    const NX = folds * 8, NY = 5, b = this.nv, P0 = (i, j) => { const s = i / NX, t = j / NY, k = amp * (0.42 + 0.58 * t), q = s * folds * TAU + (ph || 0); return [x - w / 2 + s * w + Math.sin(q * 2 + 0.6) * k * 0.16, y + h * (1 - t) + (j === NY ? Math.cos(q) * 0.006 : 0), z + Math.sin(q) * k + Math.sin(q * 0.31 + t * 2.1 + (ph || 0)) * k * 0.4]; };
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const A = P0(i, j), L = P0(i - 0.5, j), Q = P0(i + 0.5, j), nx = -(Q[2] - L[2]), nz = Q[0] - L[0], l = Math.hypot(nx, nz) || 1; this.v(A[0], A[1], A[2], nx / l, 0, nz / l, i / NX * w * 1.6 / this.ts, j / NY * h / this.ts); }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = b + j * (NX + 1) + i, q = k + NX + 1; this.i.push(k, q, q + 1, k, q + 1, k + 1); }
    return this;
  }
  soft(x, y, z, w, h, d, e, sg) {
    const N = Math.max(sg || 10, Math.max(w, h, d) > 0.2 ? 14 : Math.max(w, h, d) > 0.045 ? 12 : 0), M = Math.max(4, N >> 1), b = this.nv, Q = softU(N, e === undefined ? 0.45 : e), ts = this.ts;
    for (let j = 0; j < Q.length; j += 6) { const ux = Q[j], uy = Q[j + 1], uz = Q[j + 2], nx = Q[j + 3] / w, ny = Q[j + 4] / h, nz = Q[j + 5] / d, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; this.v(x + ux * w / 2, y + h / 2 + uy * h / 2, z + uz * d / 2, nx / l, ny / l, nz / l, ux * w / 2 / ts, (uz * d / 2 + uy * h / 2) / ts); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = b + j * (N + 1) + i, q = k + N + 1; this.i.push(k, q, q + 1, k, q + 1, k + 1); }
    return this;
  }
  /* 圓管：一串點 */
  pipe(pts, r, seg) {
    const s = seg || 6, n = pts.length, b = this.nv; let ux = 0, uy = 0, uz = 0;
    for (let j = 0; j < n; j++) {
      const a = pts[Math.max(0, j - 1)], c = pts[Math.min(n - 1, j + 1)]; let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      if (!j) { if (Math.abs(dy) < 0.9) { ux = dz; uy = 0; uz = -dx; } else { ux = 1; uy = 0; uz = 0; } } { const k = ux * dx + uy * dy + uz * dz; ux -= dx * k; uy -= dy * k; uz -= dz * k; const q = Math.hypot(ux, uy, uz) || 1; ux /= q; uy /= q; uz /= q; }
      const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
      for (let i = 0; i <= s; i++) { const t = i / s * TAU, cs = Math.cos(t), sn = Math.sin(t), nx = ux * cs + vx * sn, ny = uy * cs + vy * sn, nz = uz * cs + vz * sn; this.v(pts[j][0] + nx * r, pts[j][1] + ny * r, pts[j][2] + nz * r, nx, ny, nz, 0, 0); }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < s; i++) { const k = b + j * (s + 1) + i, q = k + s + 1; this.i.push(k, k + 1, q + 1, k, q + 1, q); }
    return this;
  }
  /* 側面輪廓拉成立體（機台的鑄鐵機身、斜面外殼）：pts [[z, y], …] 繞一圈，沿 X 從 x0 拉到 x1 */
  ext(pts, x0, x1) {
    let ar = 0; const n = pts.length, ts = this.ts; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; } const s = ar > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; this.quad([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]], [0, -dz / l * s, dy / l * s], [x0 / ts, 0, x1 / ts, l / ts]); }
    const tr = THREE.ShapeUtils.triangulateShape(pts.map(q => new THREE.Vector2(q[0], q[1])), []); for (const [x, d] of [[x0, -1], [x1, 1]]) { const k = this.nv; for (const q of pts) this.v(x, q[1], q[0], x1 > x0 ? d : -d, 0, 0, q[0] / ts, q[1] / ts); for (const t of tr) this.i.push(k + t[0], k + t[1], k + t[2]); }
    return this;
  }
  /* 圓圈（手輪、線圈、吊環）：ax 是軸的方向 */
  ring(x, y, z, r, t, ax, n, sg) { const q = []; n = n || 18; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; q.push(ax === 'y' ? [x + c, y, z + s] : ax === 'x' ? [x, y + c, z + s] : [x + c, y + s, z]); } return this.pipe(q, t, sg || 6); }
  /* 一堆皺皺的布（丟在地上的衣服、沙堆）：wr 皺的程度、sd 亂數 */
  heap(x, y, z, w, h, d, wr, sd, N) {
    N = N || 12; const b = this.nv, ts = this.ts, M = Math.ceil(N * 0.6), K = N * 2, F = (a, c) => { const r = Math.hypot(a, c), e = Math.max(0, 1 - r * r), k = Math.atan2(c, a), q = 1 + (Math.sin(k * 3 + sd) * 0.14 + Math.sin(k * 5 + sd * 2.3) * 0.09) * Math.min(1, r * 1.6); return [a * w / 2 * q, Math.pow(e, wr > 0.6 ? 0.5 : 0.7) * h * (wr > 0.6 ? 0.62 + wr * 0.42 * (Math.abs(Math.sin(a * 3.1 + c * 1.3 + sd * 3 + Math.sin(c * 2.6 + sd))) + 0.5 * Math.abs(Math.sin(c * 4.2 - a * 1.7 + sd * 1.7)) - 0.6) : 1 + wr * (Math.sin(a * 7 + sd * 3) * Math.cos(c * 6 - sd) * 0.5 + Math.sin((a + c) * 11 + sd) * 0.28)), c * d / 2 * q]; };
    const G = new Float32Array((M + 1) * K * 6), at = (j, i) => (j * K + i % K) * 6; // 先算形狀，法線用隔壁的點算（不用每個點多算四次）
    for (let j = 0; j <= M; j++) { const r = Math.min(0.992, Math.pow(j / M, 0.85)); for (let i = 0; i < K; i++) { const t = i / K * TAU, A = F(Math.cos(t) * r, Math.sin(t) * r), o = at(j, i); G[o] = A[0]; G[o + 1] = j === M ? 0 : A[1]; G[o + 2] = A[2]; } }
    for (let j = 1; j <= M; j++) for (let i = 0; i < K; i++) { const L = at(j, i + K - 1), Q = at(j, i + 1), U = at(j - 1, i), V = at(Math.min(M, j + 1), i), ax = G[Q] - G[L], ay = G[Q + 1] - G[L + 1], az = G[Q + 2] - G[L + 2], bx = G[V] - G[U], by = G[V + 1] - G[U + 1], bz = G[V + 2] - G[U + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, o = at(j, i); G[o + 3] = nx / l; G[o + 4] = ny / l; G[o + 5] = nz / l; }
    { let x1 = 0, y1 = 0, z1 = 0; for (let i = 0; i < K; i++) { const o = at(1, i); x1 += G[o + 3]; y1 += G[o + 4]; z1 += G[o + 5]; } const l = Math.hypot(x1, y1, z1) || 1; for (let i = 0; i < K; i++) { const o = at(0, i); G[o + 3] = x1 / l; G[o + 4] = y1 / l; G[o + 5] = z1 / l; } }
    for (let j = 0; j <= M; j++) for (let i = 0; i <= K; i++) { const o = at(j, i); this.v(x + G[o], y + G[o + 1], z + G[o + 2], G[o + 3], G[o + 4], G[o + 5], G[o] / ts, G[o + 2] / ts); }
    for (let j = 0; j < M; j++) for (let i = 0; i < K; i++) { const k = b + j * (K + 1) + i, q = k + K + 1; if (j) this.i.push(k, k + 1, q + 1); this.i.push(k, q + 1, q); }
    return this;
  }
  geo(pbr) {
    const g = new THREE.BufferGeometry(), nv = this.nv, t = this.a, A = (nm, o, n, f) => { const q = new Float32Array(nv * n); if (f) f(q); else for (let i = 0, j = o, k = 0; i < nv; i++, j += 14) for (let c = 0; c < n; c++) q[k++] = t[j + c]; g.setAttribute(nm, new THREE.BufferAttribute(q, n)); };
    A('position', 0, 3); A('normal', 3, 3); A('color', 6, 3);
    if (pbr) A('pbr', 0, 3, q => { for (let i = 0; i < nv; i++) { const gl = t[14 * i + 12], e = t[14 * i + 13]; q[3 * i] = 1 - Math.min(0.95, gl); q[3 * i + 1] = gl > 0.69 ? 0.75 : 0; q[3 * i + 2] = Math.abs(e); } });
    else { A('uv', 9, 2); A('dat', 11, 3); }
    g.setIndex(nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    return g;
  }
}
LT.MB = MB;

/* ---------- 貼圖：程式畫的，第一次用到才畫，畫好就留著 ---------- */
const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const TX = LT.tex = {}, made = {};
const speck = (x, w, h, amp, mono) => { const id = x.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += mono ? n : n * 0.9; } x.putImageData(id, 0, 0); };
const R0 = Math.random, rr = (a, b) => a + R0() * (b - a);
/* 名稱: [邊長像素, 一張鋪幾公尺, 畫法] */
const PAINT = {
  flat: [64, 1, (x, n) => { x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); }],
  plaster: [256, 2, (x, n) => { x.fillStyle = '#f6f5f2'; x.fillRect(0, 0, n, n); for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(' + (R0() < 0.5 ? '190,180,160' : '255,255,255') + ',' + rr(0.02, 0.07) + ')'; x.beginPath(); x.ellipse(R0() * n, R0() * n, rr(10, 60), rr(8, 40), R0() * 3, 0, 7); x.fill(); } speck(x, n, n, 9, true); }],
  tile60: [512, 1.2, (x, n) => { // 60 公分拋光石英磚
    const h = n / 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const v = 238 + rr(-5, 5); x.fillStyle = 'rgb(' + v + ',' + (v - 3) + ',' + (v - 11) + ')'; x.fillRect(a * h, b * h, h, h); x.save(); x.beginPath(); x.rect(a * h, b * h, h, h); x.clip(); for (let i = 0; i < 26; i++) { x.strokeStyle = 'rgba(' + (R0() < 0.5 ? '205,192,168' : '255,255,252') + ',' + rr(0.12, 0.4) + ')'; x.lineWidth = rr(0.6, 5); x.beginPath(); let px = a * h + R0() * h, py = b * h + R0() * h; x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += rr(-60, 60); py += rr(-40, 40); x.lineTo(px, py); } x.stroke(); } x.restore(); }
    speck(x, n, n, 8, true); x.strokeStyle = 'rgba(150,140,122,.9)'; x.lineWidth = 3; for (let i = 0; i <= n; i += h) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, n); x.moveTo(0, i); x.lineTo(n, i); x.stroke(); } }],
  terrazzo: [LT.lite ? 512 : 1024, 1.5, (x, n) => { x.save(); x.scale(n / 1024, n / 1024); const nT = n; n = 1024; // 老房子的磨石子地
    x.fillStyle = '#c9c2b2'; x.fillRect(0, 0, n, n); const cs = ['#8f877a', '#e9e4d8', '#6f7a70', '#a35f4a', '#f4f1ea', '#55524c', '#b9a88a']; for (let i = 0; i < 11000; i++) { x.fillStyle = cs[Math.floor(R0() * cs.length)]; x.beginPath(); const px = R0() * n, py = R0() * n, s = rr(1, i % 9 ? 3.6 : 6.4); x.moveTo(px + s, py); for (let k = 1; k < 5; k++) x.lineTo(px + Math.cos(k * 1.26) * s * rr(0.6, 1.1), py + Math.sin(k * 1.26) * s * rr(0.6, 1.1)); x.fill(); } speck(x, n, n, 10, true);
    x.strokeStyle = '#b08d3c'; x.lineWidth = 5; x.strokeRect(0, 0, n, n); x.restore(); n = nT; }],
  wood: [512, 1.5, (x, n) => { // 木地板
    const rows = 8, h = n / rows; for (let r = 0; r < rows; r++) { let px = -rr(0, n * 0.4); while (px < n) { const w = rr(n * 0.35, n * 0.6), b = rr(-14, 14); x.fillStyle = 'rgb(' + (196 + b) + ',' + (150 + b) + ',' + (104 + b) + ')'; x.fillRect(px, r * h, w, h); x.save(); x.beginPath(); x.rect(px, r * h, w, h); x.clip(); for (let i = 0; i < 16; i++) { x.strokeStyle = 'rgba(112,72,40,' + rr(0.08, 0.28) + ')'; x.lineWidth = rr(0.5, 1.8); const y0 = r * h + R0() * h; x.beginPath(); x.moveTo(px, y0); x.bezierCurveTo(px + w * 0.3, y0 + rr(-7, 7), px + w * 0.6, y0 + rr(-7, 7), px + w, y0 + rr(-4, 4)); x.stroke(); } x.restore(); x.fillStyle = 'rgba(60,36,18,.55)'; x.fillRect(px, r * h, 1.6, h); px += w; } x.fillStyle = 'rgba(60,36,18,.55)'; x.fillRect(0, r * h, n, 1.6); } speck(x, n, n, 8, true); }],
  grain: [256, 0.8, (x, n) => { // 家具木紋（淡，顏色靠頂點色）
    x.fillStyle = '#f2ece2'; x.fillRect(0, 0, n, n); for (let i = 0; i < 70; i++) { x.strokeStyle = 'rgba(120,86,50,' + rr(0.05, 0.3) + ')'; x.lineWidth = rr(0.5, 2.4); const y0 = R0() * n; x.beginPath(); x.moveTo(0, y0); x.bezierCurveTo(n * 0.3, y0 + rr(-10, 10), n * 0.7, y0 + rr(-10, 10), n, y0); x.stroke(); } speck(x, n, n, 12, true); }],
  bath: [256, 0.8, (x, n) => { // 浴室、廚房的小白磚
    const k = 4, h = n / k; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) { const v = 240 + rr(-9, 7); x.fillStyle = 'rgb(' + (v - 4) + ',' + v + ',' + v + ')'; x.fillRect(a * h, b * h, h, h); const g = x.createLinearGradient(a * h, b * h, a * h + h, b * h + h); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(a * h, b * h, h, h); } x.strokeStyle = '#a9aba6'; x.lineWidth = 3; for (let i = 0; i <= n; i += h) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, n); x.moveTo(0, i); x.lineTo(n, i); x.stroke(); } speck(x, n, n, 6, true); }],
  mosaic: [256, 0.5, (x, n) => { // 浴室地板的馬賽克
    x.fillStyle = '#8f9a98'; x.fillRect(0, 0, n, n); const k = 8, h = n / k; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) { const c = [[196, 208, 206], [160, 182, 184], [214, 220, 214], [128, 152, 160]][Math.floor(R0() * 4)], v = rr(-8, 8); x.fillStyle = 'rgb(' + (c[0] + v) + ',' + (c[1] + v) + ',' + (c[2] + v) + ')'; x.fillRect(a * h + 1.5, b * h + 1.5, h - 3, h - 3); } speck(x, n, n, 8, true); }],
  concrete: [512, 3, (x, n) => { x.fillStyle = '#b4b1aa'; x.fillRect(0, 0, n, n); for (let i = 0; i < 90; i++) { x.fillStyle = 'rgba(' + (R0() < 0.5 ? '90,86,80' : '215,212,205') + ',' + rr(0.03, 0.1) + ')'; x.beginPath(); x.ellipse(R0() * n, R0() * n, rr(14, 90), rr(10, 60), R0() * 3, 0, 7); x.fill(); } for (let i = 0; i < 5; i++) { x.strokeStyle = 'rgba(60,56,50,.4)'; x.lineWidth = 1; x.beginPath(); let px = R0() * n, py = R0() * n; x.moveTo(px, py); for (let k = 0; k < 7; k++) { px += rr(-40, 40); py += rr(-40, 40); x.lineTo(px, py); } x.stroke(); } speck(x, n, n, 22, true); }],
  fabric: [128, 0.22, (x, n) => { x.fillStyle = '#e9e7e3'; x.fillRect(0, 0, n, n); for (let i = 0; i < n; i += 4) { x.fillStyle = 'rgba(70,66,60,' + rr(0.08, 0.2) + ')'; x.fillRect(i, 0, 1.6, n); x.fillStyle = 'rgba(255,255,255,' + rr(0.1, 0.3) + ')'; x.fillRect(0, i, n, 1.8); } speck(x, n, n, 22, true); }],
  paper: [512, 1.06, (x, n) => { // 壁紙：直條＋小花
    x.fillStyle = '#f3eddf'; x.fillRect(0, 0, n, n); for (let i = 0; i < n; i += 64) { x.fillStyle = 'rgba(206,188,150,.34)'; x.fillRect(i, 0, 26, n); x.fillStyle = 'rgba(180,156,110,.35)'; x.fillRect(i + 30, 0, 2, n); } for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { const px = a * 64 + 47, py = b * 64 + (a & 1 ? 32 : 0) + 16; x.fillStyle = 'rgba(168,140,90,.5)'; for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(px + Math.cos(k * 1.257) * 5, py + Math.sin(k * 1.257) * 5, 3.4, 2, k * 1.257, 0, 7); x.fill(); } } speck(x, n, n, 7, true); }],
  panel: [256, 0.6, (x, n) => { // 礦纖天花板（輕鋼架）
    x.fillStyle = '#f3f3f0'; x.fillRect(0, 0, n, n); for (let i = 0; i < 900; i++) { x.fillStyle = 'rgba(120,120,116,' + rr(0.2, 0.6) + ')'; x.fillRect(R0() * n, R0() * n, rr(0.8, 2.6), rr(0.8, 1.8)); } x.strokeStyle = '#d9dbdc'; x.lineWidth = 10; x.strokeRect(0, 0, n, n); x.strokeStyle = 'rgba(90,92,94,.5)'; x.lineWidth = 1.5; x.strokeRect(5, 5, n - 10, n - 10); }],
  corr: [128, 0.5, (x, n) => { const g = x.createLinearGradient(0, 0, n / 2, 0); g.addColorStop(0, '#d8dadb'); g.addColorStop(0.25, '#ffffff'); g.addColorStop(0.5, '#d8dadb'); g.addColorStop(0.75, '#a2a6aa'); g.addColorStop(1, '#d8dadb'); for (let i = 0; i < 2; i++) { x.save(); x.translate(i * n / 2, 0); x.fillStyle = g; x.fillRect(0, 0, n / 2, n); x.restore(); } speck(x, n, n, 8, true); }],
};
/* 其他檔加貼圖用：PAINT[名稱] = [邊長, 幾公尺, 畫法]；ATLAS[名稱] = 回傳整張貼紙畫布的函式 */
const ATLAS = LT.ATLAS = {}; const atlas = LT.atlas = (k, begin) => { ATLAS[k] = () => { const j = begin(); for (const f of j.L) f(); return j.c; }; ATLAS[k].job = begin; }; atlas('decal', () => decalAtlas()); LT.PAINT = PAINT; LT.cnv = cnv; LT.rr = rr; LT.speck = speck;
TX.scale = k => PAINT[k] ? PAINT[k][1] : 1;
/* 一張貼圖拆成很多小步（{ c 畫布, L 每一步 }），在街上每格只畫一點點；進屋時還沒畫完的才一次補完 */
let job = null; const STOP = {};
const GR0 = { addColorStop() {}, width: 10, data: new Uint8ClampedArray(4) }, DRY = typeof Proxy === 'undefined' ? null : new Proxy({}, { get: (o, k) => k in o ? o[k] : () => GR0, set: (o, k, v) => { o[k] = v; return true; } }); /* 空的畫筆：第一趟只是要問「一點一點算的那一層」怎麼算，不用真的畫（省一半時間） */
const begin = k => {
  if (ATLAS[k]) { const j = ATLAS[k].job ? ATLAS[k].job() : null; return j ? { k, c: j.c, L: j.L, i: 0 } : { k, c: ATLAS[k](), L: [], i: 0 }; }
  const q = PAINT[k], n = q[0], c = cnv(n, n), x = c.getContext('2d', { willReadFrequently: true }) /* 髒點要一點一點讀回來改：放在記憶體裡比較快 */, L = [], J = { k, c, L, i: 0, rep: true }, R = LT.pixRec = { cap: true };
  try { q[2](DRY || x, n); } catch (e) { if (e !== STOP) { LT.pixRec = null; throw e; } } LT.pixRec = null;
  if (R.fn) { const id = x.createImageData(n, n), st = 4; for (let y = 0; y < n; y += st) L.push(() => R.run(id, n, R.fn, y, Math.min(n, y + st))); L.push(() => { LT.pixRec = { id }; try { q[2](x, n); } finally { LT.pixRec = null; } }); } /* 一點一點算的那一層先分段算好，最後一步再把其他的畫上去 */ else if (DRY) L.push(() => q[2](x, n));
  return J;
}; LT.STOP = STOP;
const finish = J => { const t = new THREE.CanvasTexture(J.c); if (J.rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return (made[J.k] = t); };
TX.get = function (k) {
  if (made[k]) return made[k]; let J = job && job.k === k ? job : null; if (J) job = null; else J = begin(k); for (; J.i < J.L.length; J.i++) J.L[J.i](); return finish(J);
};
const ORDER = LT.ORDER = ['flat', 'plaster', 'grain', 'tile60', 'decal', 'wood', 'terrazzo', 'bath', 'mosaic', 'concrete', 'fabric', 'paper', 'panel', 'corr'];
/* 還沒進屋之前先偷偷畫好，每格最多花 ms 毫秒，走路不會卡、進門也不會頓；全部畫完回傳 false */
let upl = null; const tnow = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
TX.warm = (ms = 2.5) => {
  const t0 = tnow(); if (LT.noiseStep && LT.noiseStep()) return true;
  if (upl) { const t = upl; upl = null; if (G.renderer && G.renderer.initTexture && t.image.width <= 1024) G.renderer.initTexture(t); return true; } /* 最大張的送一次要快 0.1 秒：留到進門全黑的那一下再送 */ /* 送進顯示卡也單獨排一格 */
  if (!job) { const pw = LT.photos && LT.photos.wait, k = ORDER.find(q => !made[q] && !(pw && (q === 'decal2' || q === 'decal4'))); if (!k) return !!pw; /* 電視和照片裡的人像還在下載，那兩張晚一點畫 */ job = begin(k); return true; }
  while (job.i < job.L.length) { job.L[job.i++](); if (tnow() - t0 > ms) return true; } const J = job; job = null; upl = finish(J); return true;
};

/* ---------- 貼紙圖集：月曆、春聯、電視畫面、黑板、海報、書背、商品… ---------- */
const CELL = LT.cell = {}; const AT = 2048;
const F = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif', FK = '"DFKai-SB","BiauKai","KaiTi","STKaiti","Noto Serif TC",serif';
function decalAtlas() {
  const c = cnv(AT, AT), x = c.getContext('2d'); let cx = 4, cy = 4, rh = 0; x.textAlign = 'center'; x.textBaseline = 'middle'; const L = [];
  const put = (name, w, h, fn) => { if (cx + w + 4 > AT) { cx = 4; cy += rh + 6; rh = 0; } const X = cx, Y = cy; L.push(() => { x.save(); x.beginPath(); x.rect(X - 2, Y - 2, w + 4, h + 4); x.clip(); x.translate(X, Y); fn(x, w, h); x.restore(); }); CELL[name] = [X / AT, 1 - (Y + h) / AT, (X + w) / AT, 1 - Y / AT]; cx += w + 6; rh = Math.max(rh, h); };
  const bg = (col) => (x, w, h) => { x.fillStyle = col; x.fillRect(-2, -2, w + 4, h + 4); };
  const txt = (s, px, py, size, col, font, w) => { x.fillStyle = col; x.font = (w || 700) + ' ' + size + 'px ' + (font || F); x.fillText(s, px, py); };
  const vtx = (s, px, y0, size, col, gap) => { [...s].forEach((ch, i) => txt(ch, px, y0 + i * (gap || size * 1.12), size, col, FK, 700)); };
  // 電視畫面：新聞、八點檔、購物台、足球
  put('tv0', 320, 180, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#15306e'); g.addColorStop(1, '#2f6fc0'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#e9c9a8'; x.beginPath(); x.ellipse(96, 72, 22, 28, 0, 0, 7); x.fill(); x.fillStyle = '#1d1a1a'; x.beginPath(); x.ellipse(96, 54, 26, 18, 0, 3.1, 6.3); x.fill(); x.fillStyle = '#222b44'; x.beginPath(); x.moveTo(50, 150); x.quadraticCurveTo(96, 84, 142, 150); x.fill(); x.fillStyle = '#b8c8e8'; x.fillRect(180, 26, 120, 76); x.fillStyle = '#5f86b8'; x.fillRect(186, 60, 108, 36); x.fillStyle = '#c8202a'; x.fillRect(0, 124, w, 26); x.fillStyle = '#fff'; x.fillRect(0, 150, w, 30); txt('桃園整點新聞', 70, 138, 17, '#fff'); txt('中壢夜市人潮回流　停車位一位難求', 168, 165, 15, '#222'); txt('LIVE', 296, 14, 12, '#ff5a5a'); });
  put('tv1', 320, 180, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6a4426'); g.addColorStop(1, '#2a1a10'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (const [a, s] of [[110, 1], [214, -1]]) { x.fillStyle = '#e2b48c'; x.beginPath(); x.ellipse(a, 82, 30, 38, 0, 0, 7); x.fill(); x.fillStyle = '#17120f'; x.beginPath(); x.ellipse(a - 4 * s, 58, 36, 28, 0, 3, 6.5); x.fill(); x.fillStyle = s > 0 ? '#8e2a3a' : '#2a3a5e'; x.beginPath(); x.moveTo(a - 60, 180); x.quadraticCurveTo(a, 104, a + 60, 180); x.fill(); } txt('你給我說清楚！那塊地到底是誰的？', 160, 164, 16, '#fff'); });
  put('mon0', 200, 120, (x, w, h) => { x.fillStyle = '#2b4c7e'; x.fillRect(0, 0, w, h); x.fillStyle = '#f5f6f8'; x.fillRect(16, 12, 128, 84); x.fillStyle = '#4a7fd0'; x.fillRect(16, 12, 128, 10); x.fillStyle = '#b8bec8'; for (let i = 0; i < 8; i++) x.fillRect(24, 30 + i * 8, 60 + (i * 37) % 50, 3); x.fillStyle = '#1b2b44'; x.fillRect(0, 108, w, 12); });
  put('mon1', 200, 120, (x, w, h) => { x.fillStyle = '#f7f9f7'; x.fillRect(0, 0, w, h); x.fillStyle = '#217346'; x.fillRect(0, 0, w, 14); x.strokeStyle = '#cfd6d0'; for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(0, 22 + i * 9); x.lineTo(w, 22 + i * 9); x.stroke(); } for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(i * 26, 14); x.lineTo(i * 26, h); x.stroke(); } x.fillStyle = '#555'; for (let i = 0; i < 40; i++) x.fillRect(4 + (i % 8) * 26, 26 + Math.floor(i / 8) * 9, 8 + (i * 7) % 13, 3); });
  // 月曆（日曆紙）
  put('cal0', 120, 180, (x, w, h) => { bg('#fbfaf5')(x, w, h); x.fillStyle = '#b01c22'; x.fillRect(0, 0, w, 34); txt('桃山農會', 60, 18, 17, '#ffe9a8'); const D = G.life && G.life.date ? G.life.date() : new Date(), wd = D.getUTCDay(), cc = wd === 0 ? '#c01820' : wd === 6 ? '#1f7a3a' : '#1d2a44'; /* 日曆：照遊戲裡的日期 */ txt(D.getUTCDate(), 60, 88, 78, cc, 'Arial,' + F, 900); txt((D.getUTCMonth() + 1) + '月　星期' + '日一二三四五六'[wd], 60, 138, 15, '#333'); txt('宜 祭祀 開市', 60, 164, 12, '#2a6a3a'); });
  put('cal1', 150, 200, (x, w, h) => { bg('#fdfdfb')(x, w, h); { let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, G2 = (a, b, st) => { const g = x.createLinearGradient(0, a, 0, b); st.forEach((c, i) => g.addColorStop(i / (st.length - 1), c)); return g; }; x.save(); x.beginPath(); x.rect(0, 0, w, 92); x.clip(); x.fillStyle = G2(0, 60, ['#5f9fcf', '#a9cfe2', '#f0e2cc']); x.fillRect(0, 0, w, 92); for (let i = 0; i < 26; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.1 + r() * 0.16) + ')'; x.beginPath(); x.ellipse(20 + r() * 110, 10 + r() * 20, 6 + r() * 14, 2 + r() * 3, 0, 0, 7); x.fill(); } [['#8fb0c4', '#b4c8d0', 40, 15, 0.052], ['#527d84', '#7f9f9a', 50, 10, 0.085], ['#24503c', '#3f6f48', 60, 7, 0.16]].forEach((m, k) => { x.fillStyle = G2(26, 68, [m[0], m[1]]); x.beginPath(); x.moveTo(0, 68); for (let i = 0; i <= w; i += 2) x.lineTo(i, m[2] - Math.abs(Math.sin(i * m[4] + k * 2.1)) * m[3] - Math.sin(i * m[4] * 2.7 + k) * m[3] * 0.25 - r() * (k + 1) * 0.7); x.lineTo(w, 68); x.fill(); }); x.fillStyle = G2(64, 92, ['#4f7f86', '#8fbccb', '#3f7890']); x.fillRect(0, 64, w, 28); for (let i = 0; i < 46; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,255,255,' + r() * 0.3 + ')' : 'rgba(20,56,50,' + r() * 0.3 + ')'; x.fillRect(r() * w, 65 + r() * 26, 5 + r() * 22, 0.8); } x.strokeStyle = '#3a2620'; x.lineCap = 'round'; for (const q of [[150, 2, 112, 12, 78, 8, 2.4], [126, 9, 108, 22, 92, 26, 1.5], [104, 11, 92, 4, 84, 1, 1.2]]) { x.lineWidth = q[6]; x.beginPath(); x.moveTo(q[0], q[1]); x.quadraticCurveTo(q[2], q[3], q[4], q[5]); x.stroke(); } for (let i = 0; i < 90; i++) { const t = r(), a = r() < 0.6, bx = a ? 150 - t * 72 : 126 - t * 36, by = a ? 2 + Math.sin(t * 2.6) * 8 : 9 + t * 18; x.fillStyle = ['#f6cdd6', '#ee9fb4', '#fff0f2', '#e07f9c'][Math.floor(r() * 4)]; x.beginPath(); x.arc(bx + (r() - 0.5) * 9, by + (r() - 0.5) * 8, 1 + r() * 1.5, 0, 7); x.fill(); } x.restore(); } const D = G.life && G.life.date ? G.life.date() : new Date(), y = D.getUTCFullYear(), m = D.getUTCMonth(), s0 = new Date(Date.UTC(y, m, 1)).getUTCDay(), n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); txt(y + ' 年 ' + (m + 1) + ' 月', 75, 100, 11, '#2a4a7a'); for (let i = 0; i < n; i++) { const k = i + s0; txt(i + 1, 15 + (k % 7) * 20, 116 + Math.floor(k / 7) * 15, 10, k % 7 === 0 ? '#c01820' : k % 7 === 6 ? '#1f7a3a' : '#333', 'Arial'); } const q = D.getUTCDate() - 1 + s0; x.strokeStyle = '#d02a2a'; x.lineWidth = 1.6; x.beginPath(); x.arc(15 + (q % 7) * 20, 116 + Math.floor(q / 7) * 15, 8, 0, 7); x.stroke(); });
  // 春聯、福字、全家福、山水畫、獎狀
  put('spr0', 56, 300, (x, w, h) => { bg('#b5121b')(x, w, h); vtx('天增歲月人增壽', 28, 30, 36, '#171010', 40); }); put('spr1', 56, 300, (x, w, h) => { bg('#b5121b')(x, w, h); vtx('春滿乾坤福滿門', 28, 30, 36, '#171010', 40); });
  put('sprh', 220, 56, (x, w, h) => { bg('#b5121b')(x, w, h); txt('春 回 大 地', 110, 30, 38, '#171010', FK); });
  put('fu', 120, 120, (x, w, h) => { x.save(); x.fillStyle = '#b5121b'; x.fillRect(-2, -2, w + 4, h + 4); x.strokeStyle = '#e0b13a'; x.lineWidth = 4; x.strokeRect(8, 8, w - 16, h - 16); txt('福', 60, 64, 78, '#e8bd4a', FK); x.restore(); });
  const person = (x, px, py, s, cl, hair) => { x.fillStyle = cl; x.beginPath(); x.moveTo(px - 22 * s, py + 46 * s); x.quadraticCurveTo(px, py + 4 * s, px + 22 * s, py + 46 * s); x.fill(); x.fillStyle = '#e6bd98'; x.beginPath(); x.ellipse(px, py, 11 * s, 14 * s, 0, 0, 7); x.fill(); x.fillStyle = hair; x.beginPath(); x.ellipse(px, py - 6 * s, 12.5 * s, 10 * s, 0, 3.0, 6.4); x.fill(); };
  put('fam', 180, 130, (x, w, h) => { bg('#6f8ea0')(x, w, h); person(x, 50, 50, 1.2, '#2d3550', '#2a2624'); person(x, 92, 48, 1.15, '#a5463f', '#15110f'); person(x, 132, 54, 1.1, '#d8c9a0', '#b8b4ae'); person(x, 72, 84, 0.8, '#e0b13a', '#15110f'); person(x, 112, 86, 0.75, '#7fb3d8', '#15110f'); });
  put('wed', 110, 150, (x, w, h) => { bg('#cfd9d4')(x, w, h); person(x, 40, 60, 1.35, '#22242c', '#15110f'); person(x, 74, 64, 1.3, '#fbfaf8', '#2a1c14'); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(58, 84, 34, 66); });
  put('scr', 130, 260, (x, w, h) => { bg('#d8c9a2')(x, w, h); x.fillStyle = '#f2ead4'; x.fillRect(12, 22, w - 24, h - 44); x.globalAlpha = 0.55; x.fillStyle = '#4d5a50'; x.beginPath(); x.moveTo(12, 160); x.quadraticCurveTo(40, 60, 66, 120); x.quadraticCurveTo(90, 40, 118, 150); x.lineTo(118, 190); x.lineTo(12, 190); x.fill(); x.globalAlpha = 1; x.strokeStyle = '#33382f'; x.lineWidth = 2; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(26 + i * 5, 214); x.lineTo(30 + i * 9, 178 + (i * 13) % 20); x.stroke(); } x.fillStyle = '#b5121b'; x.fillRect(94, 206, 12, 12); });
  put('calli', 260, 90, (x, w, h) => { bg('#e9dfc4')(x, w, h); x.strokeStyle = '#6a4a2a'; x.lineWidth = 8; x.strokeRect(0, 0, w, h); txt('家 和 萬 事 興', 130, 48, 36, '#1a1512', FK); });
  put('award', 150, 110, (x, w, h) => { bg('#fbf3d8')(x, w, h); x.strokeStyle = '#d0a02a'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); txt('獎　狀', 75, 30, 20, '#b5121b', FK); x.fillStyle = '#777'; for (let i = 0; i < 4; i++) x.fillRect(26, 48 + i * 11, 98 - i * 12, 3); x.fillStyle = 'rgba(200,30,40,.6)'; x.fillRect(104, 78, 20, 20); });
  // 海報
  put('pos0', 140, 200, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#16213e'); g.addColorStop(1, '#d84a6a'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd9a0'; x.beginPath(); x.arc(70, 78, 34, 0, 7); x.fill(); x.fillStyle = '#0d1020'; x.beginPath(); x.moveTo(0, 150); x.lineTo(34, 104); x.lineTo(60, 140); x.lineTo(96, 92); x.lineTo(140, 150); x.lineTo(140, 200); x.lineTo(0, 200); x.fill(); txt('夜行車', 70, 172, 26, '#fff', FK); txt('NIGHT RIDER', 70, 190, 10, '#ffd0a0'); });
  put('pos1', 140, 200, (x, w, h) => { bg('#f7d94c')(x, w, h); x.fillStyle = '#e2572b'; x.beginPath(); x.arc(70, 92, 50, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '900 44px ' + F; x.fillText('搖滾', 70, 78); x.fillText('中壢', 70, 120); txt('2026 草地音樂節', 70, 174, 14, '#222'); });
  put('pos2', 140, 200, (x, w, h) => { bg('#2d6fb5')(x, w, h); x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(14, 14, 112, 172); x.beginPath(); x.moveTo(14, 100); x.lineTo(126, 100); x.stroke(); x.beginPath(); x.arc(70, 100, 22, 0, 7); x.stroke(); x.fillStyle = '#f0883a'; x.beginPath(); x.arc(96, 60, 13, 0, 7); x.fill(); txt('跳到最高點', 70, 154, 13, '#fff'); });
  // 黑板、白板、佈告、地圖
  put('blk', 640, 190, (x, w, h) => { bg('#2d5844')(x, w, h); x.globalAlpha = 0.1; x.fillStyle = '#fff'; for (let i = 0; i < 14; i++) { x.beginPath(); x.ellipse(R0() * w, R0() * h, rr(30, 90), rr(10, 30), 0.2, 0, 7); x.fill(); } x.globalAlpha = 0.92; txt('今日作業', 70, 30, 22, '#fbf8e8', FK, 400); txt('1. 數學習作 P.42～45', 120, 66, 19, '#f3f1e2', FK, 400); txt('2. 國語第八課生字', 110, 94, 19, '#f3f1e2', FK, 400); txt('3. 聯絡簿家長簽名', 110, 122, 19, '#ffd66a', FK, 400); txt('y = ax² + bx + c', 360, 52, 26, '#fff', 'Georgia,serif', 400); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(300, 160); x.lineTo(440, 160); x.moveTo(370, 80); x.lineTo(370, 174); x.stroke(); x.strokeStyle = '#ff9a8a'; x.beginPath(); for (let i = 0; i <= 40; i++) { const u = (i - 20) / 20; x.lineTo(370 + u * 58, 152 - u * u * 62); } x.stroke(); txt('值日生', 592, 30, 18, '#ffd66a', FK, 400); txt('12　27', 592, 58, 20, '#fff', FK, 400); txt('段考倒數 9 天', 560, 160, 19, '#ff9a8a', FK, 400); x.globalAlpha = 1; });
  put('wbd', 320, 180, (x, w, h) => { bg('#fafbfb')(x, w, h); txt('本週進度', 60, 24, 18, '#1a4fa0'); x.strokeStyle = '#c8202a'; x.lineWidth = 3; x.strokeRect(20, 46, 76, 34); x.strokeRect(130, 46, 76, 34); x.strokeRect(130, 112, 76, 34); x.beginPath(); x.moveTo(96, 63); x.lineTo(130, 63); x.moveTo(168, 80); x.lineTo(168, 112); x.stroke(); txt('報價', 58, 63, 16, '#222'); txt('簽約', 168, 63, 16, '#222'); txt('出貨', 168, 129, 16, '#222'); txt('客戶：楊梅廠', 262, 70, 14, '#1f7a3a'); txt('10/24 前！', 262, 96, 16, '#c8202a'); });
  put('memo', 240, 160, (x, w, h) => { bg('#b98d5c')(x, w, h); speckBox(x, w, h); const P = [[10, 10, 62, 80, '#fff'], [80, 14, 70, 48, '#ffe98a'], [160, 8, 70, 92, '#eef4fb'], [16, 98, 80, 52, '#d9f0d0'], [104, 72, 48, 78, '#fff'], [162, 108, 66, 44, '#ffd2c8']]; for (const p of P) { x.fillStyle = p[4]; x.fillRect(p[0], p[1], p[2], p[3]); x.fillStyle = 'rgba(40,40,40,.55)'; for (let i = 0; i < p[3] / 9 - 2; i++) x.fillRect(p[0] + 6, p[1] + 12 + i * 8, p[2] - 14 - (i * 17) % 20, 2.4); x.fillStyle = '#d02a2a'; x.beginPath(); x.arc(p[0] + p[2] / 2, p[1] + 4, 3, 0, 7); x.fill(); } });
  put('map', 260, 180, (x, w, h) => { bg('#a8cfe6')(x, w, h); x.fillStyle = '#8fb86a'; x.beginPath(); x.moveTo(150, 12); x.bezierCurveTo(200, 10, 196, 70, 176, 112); x.bezierCurveTo(168, 150, 150, 176, 140, 166); x.bezierCurveTo(112, 130, 104, 70, 150, 12); x.fill(); x.fillStyle = '#c99a5a'; x.beginPath(); x.ellipse(156, 86, 12, 46, 0.25, 0, 7); x.fill(); txt('臺灣地形圖', 56, 24, 17, '#1d3a50'); });
  put('eye', 110, 170, (x, w, h) => { bg('#fff')(x, w, h); const Es = ['上', '左', '下', '右']; [34, 26, 20, 15, 11, 8].forEach((s, r) => { for (let i = 0; i <= r && i < 5; i++) { x.save(); x.translate(55 + (i - Math.min(r, 4) / 2) * s * 1.25, 22 + r * 26); x.rotate((i * 3 + r * 2 + (i * r) % 3) % 4 * Math.PI / 2); txt('E', 0, 0, s, '#111', 'Arial', 900); x.restore(); } }); void Es; });
  put('anat', 110, 170, (x, w, h) => { bg('#f3efe4')(x, w, h); x.fillStyle = '#c9655a'; x.beginPath(); x.ellipse(55, 30, 13, 17, 0, 0, 7); x.fill(); x.fillRect(38, 48, 34, 54); x.fillRect(26, 50, 9, 50); x.fillRect(75, 50, 9, 50); x.fillRect(40, 102, 13, 56); x.fillRect(57, 102, 13, 56); x.strokeStyle = '#f4e3d8'; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(40, 54 + i * 7); x.quadraticCurveTo(55, 60 + i * 7, 70, 54 + i * 7); x.stroke(); } txt('人體肌肉圖', 55, 10, 10, '#333'); });
  // 書背（三排）、雜貨（三排）、飲料、藥品
  const books = (nm, dark) => put(nm, 300, 64, (x, w, h) => { bg(dark ? '#20170f' : '#3a2c1e')(x, w, h); let px = 2; const cs = ['#8e2a2a', '#23476e', '#2f6a4a', '#d8c9a0', '#5a3a6a', '#c98a2a', '#e8e6de', '#33363c', '#b5542a', '#4a7a8a']; while (px < w - 8) { const bw = rr(6, 17), bh = rr(44, 60); x.fillStyle = cs[Math.floor(R0() * cs.length)]; x.fillRect(px, h - bh, bw, bh); x.fillStyle = 'rgba(255,240,200,.65)'; x.fillRect(px + 1.5, h - bh + 8, bw - 3, 2); x.fillRect(px + bw / 2 - 1, h - bh + 14, 2, bh * 0.5); x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(px + bw - 1.4, h - bh, 1.4, bh); px += bw + 0.6; if (R0() < 0.08) px += rr(8, 22); } });
  void books; put('polsh', 370, 120, (x, w, h) => { bg('#142c66')(x, w, h); x.strokeStyle = '#f4f6f8'; x.lineWidth = 4; x.strokeRect(6, 6, w - 12, h - 12); txt('警 察', w / 2, 42, 50, '#f6f8fa'); txt('P O L I C E', w / 2, 91, 32, '#f6f8fa', 'Arial, sans-serif', 900); });
  /* 書背：二十種，每本顏色、書名、花邊都不同 */
  [['三國演義', '#8e2a2a', '#f0d890', 1], ['西遊記', '#23476e', '#f2ead0', 2], ['紅樓夢', '#6a1f3a', '#e8c87a', 1], ['水滸傳', '#3a3226', '#e8d8a8', 2], ['英漢大字典', '#1f3a2c', '#f4e6b0', 3], ['成語辭典', '#b8462a', '#fff4d8', 0], ['家常菜一百道', '#e8e2d2', '#a83a22', 0], ['會計學', '#2f5f8a', '#ffffff', 3], ['微積分', '#e6c23a', '#22303a', 0], ['中國醫藥', '#4a6a3a', '#f4f0dc', 1], ['臺灣地圖集', '#e4ebe6', '#1f5a6a', 3], ['世界通史', '#54341f', '#e6cf96', 1], ['養生之道', '#d8cba8', '#5a3018', 0], ['股票入門', '#f2f0ea', '#c0202a', 3], ['電機概論', '#33404a', '#9fd0e0', 3], ['唐詩三百首', '#7a6a4a', '#fbf4dc', 2], ['旅遊日語', '#f2b8c0', '#6a2038', 0], ['物理講義', '#2a6a72', '#f4f8f4', 0], ['武俠全集', '#16181c', '#d8b048', 2], ['民法總則', '#9a1f28', '#f4ecdc', 3]].forEach(([t, c, f, k], i) => put('sp' + i, 40, 236, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0); bg(c)(x, w, h); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(0.16, 'rgba(0,0,0,.05)'); g.addColorStop(0.4, 'rgba(255,255,255,.2)'); g.addColorStop(0.72, 'rgba(0,0,0,.04)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
    x.fillStyle = f; if (k === 1) { for (const y of [14, 19, 196, 201]) x.fillRect(4, y, w - 8, 2); x.globalAlpha = 0.9; x.beginPath(); x.arc(w / 2, 214, 6, 0, 7); x.fill(); x.globalAlpha = 1; } else if (k === 2) { for (const y of [10, 178]) { x.fillRect(5, y, w - 10, 1.6); x.fillRect(5, y + 46, w - 10, 1.6); } x.strokeStyle = f; x.lineWidth = 1.6; for (const y of [24, 194]) { x.beginPath(); x.moveTo(w / 2, y - 8); x.lineTo(w / 2 + 8, y + 9); x.lineTo(w / 2, y + 24); x.lineTo(w / 2 - 8, y + 9); x.closePath(); x.stroke(); } } else if (k === 3) { x.fillRect(0, 0, w, 20); x.fillRect(0, 208, w, 4); x.globalAlpha = 0.7; x.fillRect(10, 216, w - 20, 8); x.globalAlpha = 1; } else { x.fillRect(8, 200, w - 16, 2); x.fillRect(13, 206, w - 26, 12); }
    const s = Math.min(25, 138 / t.length), y0 = (k === 2 ? 117 : 104) - s * (t.length - 1) / 2; for (let j = 0; j < t.length; j++) txt(t[j], w / 2, y0 + j * s, s * 0.9, f, i % 3 ? undefined : FK); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,250,236,.32)'; for (let j = 0; j < 9; j++) { x.fillRect(R0() * w, 0, rr(2, 7), rr(0.6, 2.4)); x.fillRect(R0() * w, h - rr(0.6, 2.4), rr(2, 7), 3); } x.strokeStyle = 'rgba(255,250,236,.16)'; x.lineWidth = 0.7; for (let j = 0; j < 4; j++) { const q = rr(4, w - 4); x.beginPath(); x.moveTo(q, R0() * h); x.lineTo(q + rr(-1, 1), R0() * h); x.stroke(); } }));
  const goods = (nm, fn) => put(nm, 300, 70, (x, w, h) => { bg('#2a2c30')(x, w, h); fn(x, w, h); });
  goods('gd0', (x, w, h) => { for (let i = 0; i < 13; i++) { const px = 3 + i * 23, c = ['#d9382e', '#f2b632', '#2f7fc4', '#3da35a', '#f4f1e6', '#7d4fa0'][i % 6]; x.fillStyle = c; x.fillRect(px, 10, 21, 60); x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(px + 3, 22, 15, 13); x.fillStyle = '#222'; x.fillRect(px + 5, 26, 11, 2); x.fillRect(px + 5, 30, 8, 2); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px + 18, 10, 3, 60); } });
  goods('gd1', (x, w, h) => { for (let i = 0; i < 17; i++) { const px = 3 + i * 17.5, c = ['#1f8f4e', '#c8202a', '#e8e6de', '#e6892a', '#2a5fb0'][(i * 3) % 5]; const g = x.createLinearGradient(px, 0, px + 15, 0); g.addColorStop(0, '#444'); g.addColorStop(0.3, '#fff'); g.addColorStop(1, '#555'); x.fillStyle = c; x.fillRect(px, 24, 15, 46); x.globalAlpha = 0.35; x.fillStyle = g; x.fillRect(px, 24, 15, 46); x.globalAlpha = 1; x.fillStyle = '#d8dadc'; x.fillRect(px + 1, 21, 13, 4); } });
  goods('med', (x, w, h) => { bg('#e9eef0')(x, w, h); for (let i = 0; i < 20; i++) { const px = 3 + i * 14.8; if (i % 3 === 0) { x.fillStyle = '#8a4a1e'; x.fillRect(px, 30, 12, 40); x.fillStyle = '#f4f4f0'; x.fillRect(px + 1, 22, 10, 8); x.fillRect(px + 1, 42, 10, 16); } else { x.fillStyle = ['#fff', '#dff0fa', '#fde9e2'][i % 3]; x.fillRect(px, 20, 13, 50); x.fillStyle = ['#2a7fc0', '#3a9a5a', '#c84040'][i % 3]; x.fillRect(px, 28, 13, 9); } } });
  put('wine', 300, 110, (x, w, h) => { bg('#2a1a10')(x, w, h); for (let i = 0; i < 14; i++) { const px = 12 + i * 20.5, c = ['#1f3a22', '#5a1a18', '#b8802a', '#13140f'][i % 4]; x.fillStyle = c; x.fillRect(px - 7, 50, 14, 60); x.beginPath(); x.moveTo(px - 7, 52); x.quadraticCurveTo(px - 3, 42, px - 3, 34); x.lineTo(px - 3, 16); x.lineTo(px + 3, 16); x.lineTo(px + 3, 34); x.quadraticCurveTo(px + 3, 42, px + 7, 52); x.fill(); x.fillStyle = '#efe6cc'; x.fillRect(px - 6, 66, 12, 22); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px - 5, 52, 2, 56); } });
  // 地毯、棉被花、麻將桌、報紙、告示
  put('rug0', 300, 200, (x, w, h) => { bg('#7a1f24')(x, w, h); x.strokeStyle = '#d8b46a'; x.lineWidth = 6; x.strokeRect(12, 12, w - 24, h - 24); x.strokeStyle = '#1f2f4a'; x.lineWidth = 12; x.strokeRect(26, 26, w - 52, h - 52); for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) & 1 ? '#d8b46a' : '#2f5a5a'; x.beginPath(); const px = 54 + i * 32, py = 54 + j * 31; x.moveTo(px, py - 11); x.lineTo(px + 10, py); x.lineTo(px, py + 11); x.lineTo(px - 10, py); x.fill(); } speckBox(x, w, h); });
  put('rug1', 200, 200, (x, w, h) => { bg('#d9d3c6')(x, w, h); x.strokeStyle = '#8a9a9a'; x.lineWidth = 9; for (let i = -w; i < w; i += 34) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + w, h); x.stroke(); x.beginPath(); x.moveTo(i + w, 0); x.lineTo(i, h); x.stroke(); } x.strokeStyle = '#5f7274'; x.lineWidth = 16; x.strokeRect(8, 8, w - 16, h - 16); x.strokeStyle = '#e9e4d8'; x.lineWidth = 2.4; x.strokeRect(17, 17, w - 34, h - 34); x.strokeRect(4, 4, w - 8, h - 8); speckBox(x, w, h); });
  const quilt = (nm, a, b, d2) => put(nm, 220, 220, (x, w, h) => { bg(a)(x, w, h); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const px = 18 + i * 37 + (j & 1 ? 18 : 0), py = 18 + j * 37; x.fillStyle = b; for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(px + Math.cos(k * 1.257) * 8, py + Math.sin(k * 1.257) * 8, 6, 4, k * 1.257, 0, 7); x.fill(); } x.fillStyle = d2; x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); } speckBox(x, w, h); });
  quilt('qt0', '#c43a48', '#f3d9d0', '#e8b23a'); quilt('qt1', '#5f88a8', '#e8f0f4', '#f2d36a');
  put('qt2', 220, 220, (x, w, h) => { bg('#8f9a8a')(x, w, h); for (let i = 0; i < 11; i++) { x.fillStyle = i & 1 ? '#e3dccb' : '#5f6f66'; x.fillRect(i * 20, 0, 8, h); x.globalAlpha = 0.5; x.fillRect(0, i * 20, w, 8); x.globalAlpha = 1; } speckBox(x, w, h); });
  put('news', 170, 120, (x, w, h) => { bg('#e6e1d4')(x, w, h); txt('桃園日報', 44, 14, 16, '#111', FK); x.fillStyle = '#8a8578'; x.fillRect(8, 30, 60, 42); for (let i = 0; i < 13; i++) { x.fillStyle = 'rgba(40,38,34,.6)'; x.fillRect(76, 30 + i * 6.6, 84, 2.2); if (i > 6) x.fillRect(8, 30 + i * 6.6, 60, 2.2); } });
  put('exit', 160, 60, (x, w, h) => { bg('#0e9a4e')(x, w, h); txt('安全出口', 98, 31, 25, '#fff'); x.fillStyle = '#fff'; x.beginPath(); x.arc(27, 16, 6, 0, 7); x.fill(); x.lineWidth = 6; x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(27, 24); x.lineTo(24, 38); x.lineTo(34, 50); x.moveTo(24, 38); x.lineTo(12, 48); x.moveTo(16, 28); x.lineTo(38, 30); x.stroke(); });
  put('nosm', 100, 100, (x, w, h) => { bg('#fff')(x, w, h); x.fillStyle = '#444'; x.fillRect(22, 46, 48, 9); x.strokeStyle = '#d0202a'; x.lineWidth = 9; x.beginPath(); x.arc(50, 50, 36, 0, 7); x.moveTo(25, 25); x.lineTo(75, 75); x.stroke(); });
  put('safe1', 220, 70, (x, w, h) => { bg('#f4c20d')(x, w, h); x.fillStyle = '#111'; for (let i = -2; i < 14; i++) { x.beginPath(); x.moveTo(i * 20, 0); x.lineTo(i * 20 + 10, 0); x.lineTo(i * 20, 12); x.lineTo(i * 20 - 10, 12); x.fill(); } txt('安全第一', 110, 43, 34, '#111'); });
  put('num', 128, 64, (x, w, h) => { bg('#0c0f0c')(x, w, h); txt('0 3 7', 64, 34, 40, '#ff4a30', 'Arial', 900); });
  put('clk', 110, 110, (x, w, h) => { x.fillStyle = '#2a2420'; x.fillRect(-2, -2, w + 4, h + 4); x.fillStyle = '#faf8f2'; x.beginPath(); x.arc(55, 55, 48, 0, 7); x.fill(); x.strokeStyle = '#222'; for (let i = 0; i < 12; i++) { x.lineWidth = i % 3 ? 2 : 4; const a = i / 12 * 6.283; x.beginPath(); x.moveTo(55 + Math.cos(a) * 38, 55 + Math.sin(a) * 38); x.lineTo(55 + Math.cos(a) * 45, 55 + Math.sin(a) * 45); x.stroke(); } x.lineWidth = 4; x.beginPath(); x.moveTo(55, 55); x.lineTo(74, 42); x.stroke(); x.lineWidth = 3; x.beginPath(); x.moveTo(55, 55); x.lineTo(44, 20); x.stroke(); });
  put('mj', 160, 160, (x, w, h) => { bg('#1f6a4a')(x, w, h); x.strokeStyle = '#d8b46a'; x.lineWidth = 3; x.strokeRect(10, 10, 140, 140); for (let s = 0; s < 4; s++) { x.save(); x.translate(80, 80); x.rotate(s * Math.PI / 2); for (let i = 0; i < 12; i++) { x.fillStyle = '#f5f1e4'; x.fillRect(-52 + i * 8.7, 46, 7.6, 11); x.fillStyle = ['#c8202a', '#1f6a3a', '#23476e'][i % 3]; x.fillRect(-50 + i * 8.7, 49, 3.6, 4); } x.restore(); } for (let i = 0; i < 18; i++) { x.fillStyle = '#f5f1e4'; x.save(); x.translate(rr(50, 108), rr(50, 108)); x.rotate(R0() * 3); x.fillRect(-4, -5.5, 8, 11); x.restore(); } });
  put('god', 180, 230, (x, w, h) => { bg('#7a1410')(x, w, h); x.strokeStyle = '#e8b93a'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = '#e8b93a'; x.beginPath(); x.arc(90, 92, 48, 0, 7); x.fill(); person(x, 90, 88, 1.9, '#c8202a', '#1a1010'); x.fillStyle = '#e8b93a'; x.fillRect(66, 52, 48, 14); txt('金玉滿堂', 90, 208, 26, '#f3d27a', FK); });
  put('frig', 120, 160, (x, w, h) => { x.clearRect(0, 0, w, h); bg('#f1f2f2')(x, w, h); const P = [[12, 14, 34, 26, '#ffe98a'], [56, 10, 46, 34, '#fff'], [20, 56, 30, 40, '#bfe3f2'], [64, 58, 38, 26, '#ffd2c8']]; for (const p of P) { x.fillStyle = p[4]; x.fillRect(p[0], p[1], p[2], p[3]); x.fillStyle = 'rgba(40,40,40,.5)'; for (let i = 0; i < 3; i++) x.fillRect(p[0] + 4, p[1] + 9 + i * 6, p[2] - 10, 1.8); } for (const [a, b, q] of [[30, 12, '#d02a2a'], [78, 9, '#2a6fd0'], [34, 54, '#2fa05a'], [82, 56, '#e0a020']]) { x.fillStyle = q; x.beginPath(); x.arc(a, b, 4, 0, 7); x.fill(); } });
  put('box', 160, 110, (x, w, h) => { bg('#b98d5c')(x, w, h); x.fillStyle = 'rgba(90,60,30,.35)'; x.fillRect(0, 50, w, 9); txt('小心輕放', 112, 88, 19, '#5a2a14'); x.strokeStyle = '#5a2a14'; x.lineWidth = 3; x.strokeRect(12, 70, 26, 28); x.beginPath(); x.moveTo(25, 92); x.lineTo(25, 76); x.lineTo(19, 83); x.moveTo(25, 76); x.lineTo(31, 83); x.stroke(); });
  /* 紙箱上印的字有三種，才不會每個都一樣 */
  put('box1', 160, 110, (x, w, h) => { bg('#b98d5c')(x, w, h); x.fillStyle = 'rgba(90,60,30,.3)'; x.fillRect(0, 50, w, 9); txt('桃山洗衣精', 62, 22, 18, '#234a7a'); txt('2 公斤 × 6 瓶', 58, 42, 12, '#234a7a'); txt('請勿倒置', 116, 92, 14, '#234a7a'); x.strokeStyle = '#234a7a'; x.lineWidth = 2.6; for (const a of [18, 38]) { x.beginPath(); x.moveTo(a, 102); x.lineTo(a, 76); x.lineTo(a - 6, 84); x.moveTo(a, 76); x.lineTo(a + 6, 84); x.stroke(); } });
  put('box2', 160, 110, (x, w, h) => { bg('#b98d5c')(x, w, h); x.fillStyle = 'rgba(90,60,30,.3)'; x.fillRect(0, 50, w, 9); x.fillStyle = '#f2efe6'; x.fillRect(86, 62, 62, 42); x.fillStyle = '#333'; for (let i = 0; i < 22; i++) x.fillRect(90 + i * 2.5, 66, R0() < 0.5 ? 1.6 : 0.8, 16); for (let i = 0; i < 3; i++) x.fillRect(90, 87 + i * 5, 46 - i * 9, 2); txt('易碎', 42, 84, 26, '#b0241c'); x.strokeStyle = '#b0241c'; x.lineWidth = 2.4; x.strokeRect(12, 66, 60, 36); txt('家電用品', 46, 26, 17, '#5a2a14'); });
  put('cert', 130, 90, (x, w, h) => { bg('#f6f4ee')(x, w, h); txt('醫師證書', 65, 20, 15, '#1d3a6a', FK); x.fillStyle = '#999'; for (let i = 0; i < 5; i++) x.fillRect(18, 36 + i * 9, 92 - (i * 13) % 30, 2.6); x.strokeStyle = '#b89a4a'; x.lineWidth = 4; x.strokeRect(3, 3, w - 6, h - 6); });
  put('flush', 130, 90, (x, w, h) => { bg('#fbfaf5')(x, w, h); x.fillStyle = '#2f7a56'; x.fillRect(0, 0, w, 24); txt('貼心提醒', 65, 12, 14, '#fff'); txt('衛生紙請丟進馬桶', 65, 40, 13, '#2a3a34'); txt('用完記得沖水', 65, 59, 13, '#2a3a34'); txt('謝謝合作', 65, 77, 11, '#8a5a3a'); x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1; x.strokeRect(0.5, 0.5, w - 1, h - 1); });
  put('dark', 40, 40, bg('#0b0d10')); put('mir', 90, 120, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#b9cad2'); g.addColorStop(0.45, '#eef5f7'); g.addColorStop(0.55, '#d3e0e4'); g.addColorStop(1, '#93a8b0'); x.fillStyle = g; x.fillRect(-2, -2, w + 4, h + 4); });
  put('frost', 90, 120, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e8f0f2'); g.addColorStop(1, '#c4d2d4'); x.fillStyle = g; x.fillRect(-2, -2, w + 4, h + 4); x.strokeStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i < 120; i++) { x.beginPath(); x.arc(R0() * w, R0() * h, rr(1, 4), 0, 4); x.stroke(); } });
  return { c, L };
}
function speckBox(x, w, h) { for (let i = 0; i < w * h / 22; i++) { x.fillStyle = R0() < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.1)'; x.fillRect(R0() * w, R0() * h, 1.6, 1.6); } }

/* ---------- 室內的打光 ---------- */
const NR = LT.NR = 20;
const V4 = n => Array.from({ length: n }, () => new THREE.Vector4()), V3 = n => Array.from({ length: n }, () => new THREE.Vector3());
const UN = LT.un = { uL: { value: V4(NR) }, uLC: { value: V3(NR) }, uB0: { value: V3(NR) }, uB1: { value: V3(NR) }, uW: { value: V4(NR) }, uWN: { value: V3(NR) }, uDay: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.1, 0.1, 0.1) }, uTS: { value: null }, uTM: { value: new THREE.Matrix4() }, uTK: { value: 0 }, uF: { value: new THREE.Vector4() }, uFD: { value: new THREE.Vector3(0, 0, 1) }, uP: { value: new THREE.Vector4() } };
const VS = `
attribute vec3 dat; attribute vec3 color;
uniform vec4 uL[${NR}]; uniform vec3 uLC[${NR}]; uniform vec3 uB0[${NR}]; uniform vec3 uB1[${NR}]; uniform vec4 uW[${NR}]; uniform vec3 uWN[${NR}];
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vU; varying vec2 vD; varying vec4 vL; varying vec3 vLC; varying vec3 vB0; varying vec3 vB1; varying vec4 vW; varying vec3 vWN; varying vec4 vS; varying vec3 vSC;
uniform mat4 uInv; uniform vec4 uS[${NR}]; uniform vec3 uSC[${NR}];
void main() {
  int r = int(dat.x + 0.5); vec4 q = vec4(position, 1.0); vec3 n = normal;
  #ifdef PART
  q = uInv * modelMatrix * q; n = mat3(uInv) * mat3(modelMatrix) * n;
  #endif
  vP = q.xyz; vN = n; vC = color; vU = uv; vD = dat.yz;
  vL = uL[r]; vLC = uLC[r]; vB0 = uB0[r]; vB1 = uB1[r]; vW = uW[r]; vWN = uWN[r]; vS = uS[r]; vSC = uSC[r];
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FS = `
uniform sampler2D map; uniform vec3 uDay; uniform vec3 uAmb; uniform vec4 uF; uniform vec3 uFD; uniform vec4 uP; uniform vec3 uEye; uniform sampler2D uNz, uHA, uHB; uniform vec4 uHM; uniform vec4 uMt; uniform float uAge, uInd, uNr; uniform vec4 uCh[5];
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vU; varying vec2 vD; varying vec4 vL; varying vec3 vLC; varying vec3 vB0; varying vec3 vB1; varying vec4 vW; varying vec3 vWN; varying vec4 vS; varying vec3 vSC;
#ifdef TSH
uniform sampler2D uTS; uniform mat4 uTM; uniform float uTK;
float tsh(vec3 p) { // 手電筒照不照得到這裡：1 照得到、0 被東西擋住
  vec4 c = uTM * vec4(p, 1.0); if (uTK < 0.5 || c.w <= 0.2) return 1.0; vec2 q = c.xy / c.w * 0.5 + 0.5; if (min(q.x, q.y) < 0.002 || max(q.x, q.y) > 0.998) return 1.0;
  float z = c.w - 0.02 - 0.011 * c.w, s = 0.0, a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  for (int i = 0; i < 10; i++) { float g = a + float(i) * 2.4, r = sqrt((float(i) + 0.5) / 10.0) * (0.0011 + 0.0016 / c.w); float d = texture2D(uTS, q + vec2(cos(g), sin(g)) * r).x; s += step(z, 2.0 * 0.16 * 24.0 / (24.16 - (2.0 * d - 1.0) * 23.84)); }
  return s * 0.1;
}
#endif
float hs(vec4 t, float f) { return (f < 0.5 ? t.r : f < 1.5 ? t.g : f < 2.5 ? t.b : t.a) * 2.55; } // 這一層樓的家具有多高
vec3 bmp(vec3 N, float hx, float hy) { vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); vec3 g = sign(d) * (hx * r1 + hy * r2); return normalize(abs(d) * N - g + N * 1e-9); } // 照高低把法線歪一點
void main() {
  vec4 t = texture2D(map, vU);
  
  #ifdef GRAIN
  { float mx = max(vC.r, max(vC.g, vC.b)), sa = (mx - min(vC.r, min(vC.g, vC.b))) / (mx + 1e-4); t.rgb = mix(vec3(0.9), t.rgb, 0.22 + 0.78 * smoothstep(0.16, 0.42, sa) * step(vC.b, vC.g * 1.02) * step(vC.g, vC.r * 1.02)); } // 漆成灰的、白的、藍的、綠的：看不太到木紋
  #endif
  vec3 base = t.rgb * vC, N = normalize(vN), E = normalize(uEye - vP), G = N; if (dot(N, E) < 0.0 && !gl_FrontFacing) N = -N; G = N; vec3 aG = abs(G);
  float fl = floor((vP.y + 0.02) / 3.1), hy = vP.y - fl * 3.1;
  vec2 wq = aG.y > 0.6 ? vP.xz : aG.x > aG.z ? vP.zy : vP.xy; vec3 n1 = texture2D(uNz, wq * 0.11 + 0.13 * fl).rgb, n2 = texture2D(uNz, wq * 0.47 + 0.37).rgb;
  vec3 e0 = abs(vP - vB0), e1 = abs(vB1 - vP); float nr = aG.y > 0.6 ? min(e0.y, e1.y) : aG.x > aG.z ? min(e0.x, e1.x) : min(e0.z, e1.z), shl = smoothstep(0.03, 0.004, nr), wal = shl * step(aG.y, 0.6); // shl：牆、地板、天花板本身（不是家具）
  if (uNr > 0.5 && shl < 0.5) { float nd = length(uEye - vP); if (nd < 0.95 && smoothstep(0.5, 0.95, nd) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; } // 貼在鏡頭前面的架子、窗簾：變淡，不要擋住畫面
  if (vD.y < -5.0) base *= 0.24 + 0.76 * clamp(max(uDay.r, uDay.b) * 1.4, 0.0, 1.0); // 毛玻璃：晚上外面是黑的，不會白白亮亮
  #ifdef BUMP
  { vec2 ux = dFdx(vU), uy = dFdy(vU); float l0 = dot(t.rgb, vec3(0.333)), hx = (dot(texture2D(map, vU + ux).rgb, vec3(0.333)) - l0) * uMt.x, h2 = (dot(texture2D(map, vU + uy).rgb, vec3(0.333)) - l0) * uMt.x; float q = n2.g * 0.0035 * wal * uMt.z; N = bmp(N, hx + dFdx(q), h2 + dFdy(q)); }
  #endif
  // 髒污、深淺：大片的牆不會是一整塊同一個顏色
  base *= 1.0 + ((n1.r - 0.5) * 0.3 + (n2.g - 0.5) * 0.14) * uMt.y * (0.35 + 0.35 * uInd + (0.65 - 0.35 * uInd) * shl);
  if (uInd > 0.0 && shl < 0.5) { float s3 = texture2D(uNz, vec2(wq.x * 2.3, wq.y * 0.18) + 0.6).b; base *= mix(vec3(1.0), vec3(0.6, 0.53, 0.45), uMt.y * clamp(smoothstep(0.5, 0.85, n2.r) * 0.32 + smoothstep(0.35, 0.0, hy) * (0.2 + 0.5 * n2.g) + smoothstep(0.68, 0.95, s3) * 0.28, 0.0, 0.7)); } // 廠房、工地、倉庫裡的東西：油污、灰塵、刮痕
  float ag = 0.35 + 0.65 * uAge;
  if (wal > 0.0) {
    float lo = 1.0 - smoothstep(0.0, 0.16 + 0.55 * n2.r, hy), up = smoothstep(0.55, 0.0, e1.y), co = aG.x > aG.z ? min(e0.z, e1.z) : min(e0.x, e1.x), st = smoothstep(0.6, 0.92, texture2D(uNz, vec2(wq.x * 1.7, wq.y * 0.06 + 0.2)).g);
    base *= mix(vec3(1.0), vec3(0.74, 0.69, 0.61), wal * uMt.y * clamp(lo * (0.3 + 0.45 * ag) + up * n2.g * 0.34 * ag + smoothstep(0.35, 0.0, co) * n1.b * 0.35 * ag + st * 0.22 * ag + smoothstep(0.62, 0.85, n2.r) * smoothstep(0.5, 0.9, hy) * smoothstep(1.7, 1.2, hy) * 0.24 * ag, 0.0, 0.85));
  } else if (shl > 0.0) { float ed = min(min(e0.x, e1.x), min(e0.z, e1.z)); if (G.y > 0.0) base *= mix(vec3(1.0), vec3(0.66, 0.61, 0.54), uMt.y * clamp(smoothstep(0.5, 0.0, ed) * (0.18 + 0.4 * n2.g) + smoothstep(0.56, 0.8, n1.g) * 0.3, 0.0, 0.8) * ag); else base *= mix(vec3(1.0), vec3(0.88, 0.83, 0.72), uMt.y * (smoothstep(0.5, 0.82, n1.r) * 0.7 + smoothstep(0.4, 0.0, ed) * 0.4) * ag); }
  // 家具擋光：貼著地和牆的地方變暗、往燈的方向一路看有沒有東西擋住
  vec2 hp = (vP.xz + G.xz * 0.1 - uHM.xy) * uHM.z; float hb = hs(texture2D(uHB, hp), fl), ha = hs(texture2D(uHA, (vP.xz + G.xz * 0.12 - uHM.xy) * uHM.z), fl), ins = smoothstep(0.02, 0.14, ha - hy) * step(0.04, hy) * (1.0 - wal);
  float occ = smoothstep(0.0, 0.42, hb - hy) * (shl > 0.5 ? (aG.y > 0.6 ? 0.5 : 0.44) : 0.3 * (1.0 - ins)) * step(G.y * (1.0 - shl), 0.7);
  vec3 a = max(vP - vB0, 0.0), b = max(vB1 - vP, 0.0), w = 1.0 - abs(N);
  vec3 f = (1.0 - 0.34 * exp(-a * 4.5)) * (1.0 - 0.34 * exp(-b * 4.5));
  float ao = mix(1.0, f.x, w.x) * mix(1.0, f.y, w.y * 0.9) * mix(1.0, f.z, w.z) * (1.0 - occ);
  if (G.y > 0.7 && hy < 2.0) for (int i = 0; i < 5; i++) { vec4 c = uCh[i]; if (c.w > 0.0 && abs(c.y - vP.y) < 0.3) { vec2 o = vP.xz - c.xz, aw = c.xz - vL.xz; aw /= length(aw) + 0.6; vec2 o2 = o - aw * 0.28; ao *= (1.0 - 0.62 * c.w * exp(-dot(o, o) * 11.0)) * (1.0 - 0.3 * c.w * exp(-dot(o2, o2) * 5.0)); } } // 人腳下
  vec3 ld = vL.xyz - vP; float d2 = dot(ld, ld); vec3 l = ld / sqrt(d2 + 1e-4);
  float sh = 0.0; if (ld.y > 0.3 && hy < 2.4 && G.y > -0.5) { vec3 s0 = vec3(vP.x, hy, vP.z) + G * vec3(0.07, 0.0, 0.07); for (int i = 1; i <= STEPS; i++) { float k = float(i) / float(STEPS), tt = 0.03 + 0.72 * k * k; vec3 q = s0 + ld * tt; sh = max(sh, smoothstep(0.02, 0.3, hs(texture2D(uHA, (q.xz - uHM.xy) * uHM.z), fl) - q.y) * (1.0 - 0.45 * k)); } sh *= (1.0 - 0.85 * ins); }
  float nl = max(dot(N, l), 0.0), wl = 0.5 + 0.5 * dot(N, l), nk = 1.0 - clamp(max(uDay.r, uDay.b) * 1.3, 0.0, 1.0), at = 1.0 / (0.5 + (0.27 + 0.13 * nk) * d2);
  vec3 li = vLC * abs(vL.w) * (nl * at * 1.2 * (1.0 - 0.8 * sh) + wl * at * 0.17 * (1.0 - 0.4 * sh) * (0.5 + 0.5 * ao) + (0.105 - 0.04 * nk) * ao);
  { vec3 sd = vS.xyz - vP; float s2 = dot(sd, sd); vec3 sn = sd / sqrt(s2 + 1e-4); li += vSC * vS.w * (0.75 * max(dot(N, sn), 0.0) + 0.25 * (0.5 + 0.5 * dot(N, sn))) / (0.07 + 1.5 * s2) * smoothstep(9.0, 1.0, s2); } // 檯燈、電視、神明燈
  vec3 wd = vW.xyz - vP; float w2 = dot(wd, wd); vec3 wn = wd / sqrt(w2 + 1e-4);
  float fc = max(dot(-wn, vWN), 0.0) * 0.8 + 0.2, dn = max(dot(N, wn), 0.0);
  li += uDay * vW.w * (dn * fc * 2.6 / (0.9 + 0.35 * w2) + 0.16 * ao * (0.75 + 0.25 * N.y));
  li += uAmb * ao * (0.7 + 0.3 * N.y);
  float gz = vD.x * (shl > 0.5 ? 0.62 + 0.6 * n2.g : 1.0); vec3 H = normalize(l + E); float sp = pow(max(dot(N, H), 0.0), 8.0 + 150.0 * gz * gz) * gz * gz * 1.5 * at * nl * (1.0 - 0.85 * sh);
  vec3 sc = vLC * abs(vL.w) * sp; vec3 H2 = normalize(wn + E); sc += uDay * vW.w * pow(max(dot(N, H2), 0.0), 6.0 + 90.0 * vD.x) * vD.x * 0.7 / (0.9 + 0.2 * w2);
  if (uF.w > 0.0) { vec3 fd = vP - uF.xyz; float fl = length(fd); vec3 fn = fd / (fl + 1e-4); float cone = smoothstep(0.74, 0.985, dot(fn, uFD)); float k = uF.w * cone * (0.25 + 0.75 * max(dot(N, -fn), 0.0)) / (1.05 + 0.125 * fl * fl) * smoothstep(0.0, 1.7, fl);
  #ifdef TSH
  if (k > 0.003) k *= mix(0.07, 1.0, tsh(vP + G * 0.018));
  #endif
  li += vec3(1.0, 0.97, 0.9) * k * 1.5; sc += vec3(1.0) * k * vD.x * vD.x * 0.25; }
  if (uP.w > 0.0) { vec3 q = uP.xyz - vP; float q2 = dot(q, q); li += vec3(0.86, 0.95, 1.0) * uP.w * (0.3 + 0.7 * max(dot(N, q / sqrt(q2 + 1e-4)), 0.0)) / (0.25 + 2.2 * q2); } // 打開的冰箱照出來的光
  { float m = max(li.r, max(li.g, li.b)); if (m > 0.62) li *= (0.62 + (m - 0.62) / (1.0 + 1.25 * (m - 0.62))) / m; } // 燈下的牆不要白成一片，留得住紋路
  li *= mix(0.72 - 0.16 * nk, 1.0, ao);
  vec3 col = base * li + sc;
  if (vD.y > 0.0) col += base * vD.y * max(vL.w, 0.0); else if (vD.y < -5.0) col += base * (uDay * 0.95 + 0.012); else col += base * -vD.y;
  #ifdef STAIN
  gl_FragColor = vec4(col, t.a);
  #else
  gl_FragColor = vec4(col, 1.0);
  #endif
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;
const mats = {}; UN.uEye = { value: new THREE.Vector3() }; UN.uInv = { value: new THREE.Matrix4() }; UN.uAge = { value: 0 }; UN.uInd = { value: 0 }; UN.uNr = { value: 0 };
/* 每種貼圖一個材質，共用同一組燈光參數；part：會動的門、抽屜（自己有位置，要先算回屋子座標） */
LT.mat = function (k, part) {
  if (k === 'shadow' || k === 'glass') return mats[k] || (mats[k] = k === 'shadow' ? new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, vertexShader: 'attribute vec3 color; varying vec2 vU; varying float vK; void main() { vU = uv; vK = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vU; varying float vK; void main() { vec2 q = min(vU, 1.0 - vU); gl_FragColor = vec4(0.02, 0.015, 0.01, 0.42 * vK * smoothstep(0.0, 0.24, q.x) * smoothstep(0.0, 0.24, q.y)); }' }) : new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uDay: UN.uDay, uAmb: UN.uAmb }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uDay; uniform vec3 uAmb; varying vec2 vU; void main() { float s = smoothstep(0.05, 0.0, abs(vU.x - vU.y * 0.5 - 0.22)) + 0.6 * smoothstep(0.02, 0.0, abs(vU.x - vU.y * 0.5 - 0.32)); gl_FragColor = vec4(vec3(0.62, 0.72, 0.76) * (uDay * 0.6 + uAmb), 0.1 + s * 0.1); }' }));
  const id = k + (part ? '+' : ''), st = k === 'stain'; if (mats[id]) return mats[id]; // stain：有透明度的污漬
  const u = { map: { value: TX.get(k) } }; for (const q in UN) u[q] = UN[q];
  const dc = !!ATLAS[k], bp = (LT.BUMP || {})[k] || 0; u.uMt = { value: new THREE.Vector4(bp, dc ? 0.25 : k === 'brick' || k === 'form' ? 0.7 : 1, k === 'plaster' || k === 'flat' ? 1 : 0, 0) };
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true }, defines: Object.assign({ STEPS: LT.lite ? 4 : 8 }, LT.lite ? {} : { TSH: 1 }, part ? { PART: 1 } : {}, st ? { STAIN: 1 } : {}, k === 'grain' ? { GRAIN: 1 } : {}, !LT.lite && !dc && (bp || k === 'flat') ? { BUMP: 1 } : {}), side: THREE.DoubleSide }); if (st) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; } m.toneMapped = true; return (mats[id] = m);
};
})();
