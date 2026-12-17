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
  constructor(cx) { this.cx = cx || { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], st: [], room: 0 }; this.nv = 0; this.a = new Float32Array(336); this.i = []; this.k = [1, 1, 1]; this.gl = 0.15; this.em = 0; this.ts = 1; } // a：每個頂點 14 個數字（位置 3、法線 3、顏色 3、貼圖 2、房間、光澤、發光）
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
  flat(x, y, z, w, d, uv) { const a = w / 2, b = d / 2; return this.quad([x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b], [0, 1, 0], uv); }
  /* 方塊：(x,y,z) 是底面中心；r 圓角半徑（倒角＋平滑法線，邊緣會有一條亮邊）。貼圖照公尺數鋪 */
  box(x, y, z, w, h, d, r, o) {
    const X = w / 2, Y = h / 2, Z = d / 2, cy = y + Y, s = (o && o.ts) || this.ts, f = o && o.f; r = Math.min(r || 0, X * 0.98, Y * 0.98, Z * 0.98); if (r > 0.0015) return this.rbox(x, cy, z, X, Y, Z, r, s);
    const V = (a, b, c, n0, n1, n2, u, v) => this.v(x + a, cy + b, z + c, n0, n1, n2, u / s, v / s);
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
    for (let j = 0; j < 8; j++) { const p = j & 4 ? 1 : -1, q = j & 2 ? 1 : -1, t = j & 1 ? 1 : -1; this.v(x + p * X, cy + q * b, z + t * c, p, 0, 0, -p * t * c / s, q * b / s); this.v(x + p * a, cy + q * Y, z + t * c, 0, q, 0, p * a / s, -t * c / s); this.v(x + p * a, cy + q * b, z + t * Z, 0, 0, t, p * a / s, q * b / s); }
    for (let j = 0; j < RB.length; j++) I.push(k + RB[j]); return this;
  }
  /* 圓柱／圓錐台：(x,y,z) 底面中心 */
  cyl(x, y, z, r0, r1, h, seg, o) {
    const s = seg || 12, c = o && o.cap !== undefined ? o.cap : 3, sl = (r0 - r1) / (h || 1), l = Math.hypot(1, sl), b = this.nv, ts = this.ts;
    for (let i = 0; i <= s; i++) { const t = i / s * TAU, cs = Math.cos(t), sn = Math.sin(t); this.v(x + cs * r0, y, z + sn * r0, cs / l, sl / l, sn / l, t * r0 / ts, 0); this.v(x + cs * r1, y + h, z + sn * r1, cs / l, sl / l, sn / l, t * r0 / ts, h / ts); }
    for (let i = 0; i < s; i++) { const k = b + i * 2; this.i.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    if (c & 1 && r1 > 0.001) { const m = this.v(x, y + h, z, 0, 1, 0, 0, 0); for (let i = 0; i <= s; i++) { const t = i / s * TAU; this.v(x + Math.cos(t) * r1, y + h, z + Math.sin(t) * r1, 0, 1, 0, Math.cos(t) * r1 / ts, Math.sin(t) * r1 / ts); if (i) this.i.push(m, m + i + 1, m + i); } }
    if (c & 2 && r0 > 0.001) { const m = this.v(x, y, z, 0, -1, 0, 0, 0); for (let i = 0; i <= s; i++) { const t = i / s * TAU; this.v(x + Math.cos(t) * r0, y, z + Math.sin(t) * r0, 0, -1, 0, 0, 0); if (i) this.i.push(m, m + i, m + i + 1); } }
    return this;
  }
  /* 車床曲面：輪廓 [[半徑,高],…] 由下往上（花瓶、碗、燈罩、馬桶） */
  lathe(x, y, z, pr, seg, sx, sz) {
    const s = seg || 14, n = pr.length, b = this.nv; sx = sx || 1; sz = sz || 1;
    for (let j = 0; j < n; j++) { const a = pr[Math.max(0, j - 1)], c = pr[Math.min(n - 1, j + 1)]; let nr = c[1] - a[1], ny = -(c[0] - a[0]); const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; for (let i = 0; i <= s; i++) { const t = i / s * TAU, cs = Math.cos(t), sn = Math.sin(t); this.v(x + cs * pr[j][0] * sx, y + pr[j][1], z + sn * pr[j][0] * sz, cs * nr / sx, ny, sn * nr / sz, i / s, pr[j][1]); } }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < s; i++) { const k = b + j * (s + 1) + i, q = k + s + 1; this.i.push(k, q, q + 1, k, q + 1, k + 1); }
    return this;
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
    const N = sg || 10, M = Math.max(4, N >> 1), b = this.nv, Q = softU(N, e === undefined ? 0.45 : e), ts = this.ts;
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
  terrazzo: [512, 1.6, (x, n) => { // 老房子的磨石子地
    x.fillStyle = '#c9c2b2'; x.fillRect(0, 0, n, n); const cs = ['#8f877a', '#e9e4d8', '#6f7a70', '#a35f4a', '#f4f1ea', '#55524c', '#b9a88a']; for (let i = 0; i < 5200; i++) { x.fillStyle = cs[Math.floor(R0() * cs.length)]; x.beginPath(); const px = R0() * n, py = R0() * n, s = rr(1, 4.5); x.moveTo(px + s, py); for (let k = 1; k < 5; k++) x.lineTo(px + Math.cos(k * 1.26) * s * rr(0.6, 1.1), py + Math.sin(k * 1.26) * s * rr(0.6, 1.1)); x.fill(); } speck(x, n, n, 10, true);
    x.strokeStyle = '#b08d3c'; x.lineWidth = 3.5; x.strokeRect(0, 0, n, n); }],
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
const ATLAS = LT.ATLAS = { decal: () => decalAtlas() }; LT.PAINT = PAINT; LT.cnv = cnv; LT.rr = rr; LT.speck = speck;
TX.scale = k => PAINT[k] ? PAINT[k][1] : 1;
TX.get = function (k) {
  if (made[k]) return made[k]; let t;
  if (ATLAS[k]) t = new THREE.CanvasTexture(ATLAS[k]()); else { const q = PAINT[k], c = cnv(q[0], q[0]); q[2](c.getContext('2d'), q[0]); t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return (made[k] = t);
};
const ORDER = LT.ORDER = ['flat', 'plaster', 'grain', 'tile60', 'decal', 'wood', 'terrazzo', 'bath', 'mosaic', 'concrete', 'fabric', 'paper', 'panel', 'corr'];
/* 還沒進屋之前先偷偷畫好，一次一張，進門時才不會頓一下；畫完回傳 false */
TX.warm = () => { for (const k of ORDER) if (!made[k]) { TX.get(k); return true; } return false; };

/* ---------- 貼紙圖集：月曆、春聯、電視畫面、黑板、海報、書背、商品… ---------- */
const CELL = LT.cell = {}; const AT = 2048;
const F = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif', FK = '"DFKai-SB","BiauKai","KaiTi","STKaiti","Noto Serif TC",serif';
function decalAtlas() {
  const c = cnv(AT, AT), x = c.getContext('2d'); let cx = 4, cy = 4, rh = 0; x.textAlign = 'center'; x.textBaseline = 'middle';
  const put = (name, w, h, fn) => { if (cx + w + 4 > AT) { cx = 4; cy += rh + 6; rh = 0; } const X = cx, Y = cy; x.save(); x.beginPath(); x.rect(X - 2, Y - 2, w + 4, h + 4); x.clip(); x.translate(X, Y); fn(x, w, h); x.restore(); CELL[name] = [X / AT, 1 - (Y + h) / AT, (X + w) / AT, 1 - Y / AT]; cx += w + 6; rh = Math.max(rh, h); };
  const bg = (col) => (x, w, h) => { x.fillStyle = col; x.fillRect(-2, -2, w + 4, h + 4); };
  const txt = (s, px, py, size, col, font, w) => { x.fillStyle = col; x.font = (w || 700) + ' ' + size + 'px ' + (font || F); x.fillText(s, px, py); };
  const vtx = (s, px, y0, size, col, gap) => { [...s].forEach((ch, i) => txt(ch, px, y0 + i * (gap || size * 1.12), size, col, FK, 700)); };
  // 電視畫面：新聞、八點檔、購物台、足球
  put('tv0', 320, 180, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#15306e'); g.addColorStop(1, '#2f6fc0'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#e9c9a8'; x.beginPath(); x.ellipse(96, 72, 22, 28, 0, 0, 7); x.fill(); x.fillStyle = '#1d1a1a'; x.beginPath(); x.ellipse(96, 54, 26, 18, 0, 3.1, 6.3); x.fill(); x.fillStyle = '#222b44'; x.beginPath(); x.moveTo(50, 150); x.quadraticCurveTo(96, 84, 142, 150); x.fill(); x.fillStyle = '#b8c8e8'; x.fillRect(180, 26, 120, 76); x.fillStyle = '#5f86b8'; x.fillRect(186, 60, 108, 36); x.fillStyle = '#c8202a'; x.fillRect(0, 124, w, 26); x.fillStyle = '#fff'; x.fillRect(0, 150, w, 30); txt('桃園晚間新聞', 70, 138, 17, '#fff'); txt('中壢夜市人潮回流　停車位一位難求', 168, 165, 15, '#222'); txt('LIVE', 296, 14, 12, '#ff5a5a'); });
  put('tv1', 320, 180, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6a4426'); g.addColorStop(1, '#2a1a10'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (const [a, s] of [[110, 1], [214, -1]]) { x.fillStyle = '#e2b48c'; x.beginPath(); x.ellipse(a, 82, 30, 38, 0, 0, 7); x.fill(); x.fillStyle = '#17120f'; x.beginPath(); x.ellipse(a - 4 * s, 58, 36, 28, 0, 3, 6.5); x.fill(); x.fillStyle = s > 0 ? '#8e2a3a' : '#2a3a5e'; x.beginPath(); x.moveTo(a - 60, 180); x.quadraticCurveTo(a, 104, a + 60, 180); x.fill(); } txt('你給我說清楚！那塊地到底是誰的？', 160, 164, 16, '#fff'); });
  put('mon0', 200, 120, (x, w, h) => { x.fillStyle = '#2b4c7e'; x.fillRect(0, 0, w, h); x.fillStyle = '#f5f6f8'; x.fillRect(16, 12, 128, 84); x.fillStyle = '#4a7fd0'; x.fillRect(16, 12, 128, 10); x.fillStyle = '#b8bec8'; for (let i = 0; i < 8; i++) x.fillRect(24, 30 + i * 8, 60 + (i * 37) % 50, 3); x.fillStyle = '#1b2b44'; x.fillRect(0, 108, w, 12); });
  put('mon1', 200, 120, (x, w, h) => { x.fillStyle = '#f7f9f7'; x.fillRect(0, 0, w, h); x.fillStyle = '#217346'; x.fillRect(0, 0, w, 14); x.strokeStyle = '#cfd6d0'; for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(0, 22 + i * 9); x.lineTo(w, 22 + i * 9); x.stroke(); } for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(i * 26, 14); x.lineTo(i * 26, h); x.stroke(); } x.fillStyle = '#555'; for (let i = 0; i < 40; i++) x.fillRect(4 + (i % 8) * 26, 26 + Math.floor(i / 8) * 9, 8 + (i * 7) % 13, 3); });
  // 月曆（日曆紙）
  put('cal0', 120, 180, (x, w, h) => { bg('#fbfaf5')(x, w, h); x.fillStyle = '#b01c22'; x.fillRect(0, 0, w, 34); txt('中壢農會', 60, 18, 17, '#ffe9a8'); txt('18', 60, 92, 78, '#c01820', 'Arial,' + F, 900); txt('星期五', 60, 140, 17, '#333'); txt('宜 祭祀 開市', 60, 164, 12, '#2a6a3a'); });
  put('cal1', 150, 200, (x, w, h) => { bg('#fdfdfb')(x, w, h); const g = x.createLinearGradient(0, 0, w, 90); g.addColorStop(0, '#8fc4e8'); g.addColorStop(1, '#4f8f5a'); x.fillStyle = g; x.fillRect(0, 0, w, 92); x.fillStyle = '#3d6f45'; x.beginPath(); x.moveTo(0, 92); x.lineTo(40, 44); x.lineTo(84, 92); x.lineTo(118, 52); x.lineTo(150, 92); x.fill(); for (let i = 0; i < 31; i++) txt(i + 1, 15 + (i % 7) * 20, 112 + Math.floor(i / 7) * 18, 10, i % 7 === 0 ? '#c01820' : '#333', 'Arial'); });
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
  put('pos2', 140, 200, (x, w, h) => { bg('#2d6fb5')(x, w, h); x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(14, 14, 112, 172); x.beginPath(); x.moveTo(14, 100); x.lineTo(126, 100); x.stroke(); x.beginPath(); x.arc(70, 100, 22, 0, 7); x.stroke(); x.fillStyle = '#f0883a'; x.beginPath(); x.arc(96, 60, 13, 0, 7); x.fill(); txt('灌籃高手就是你', 70, 154, 13, '#fff'); });
  // 黑板、白板、佈告、地圖
  put('blk', 640, 190, (x, w, h) => { bg('#2d5844')(x, w, h); x.globalAlpha = 0.1; x.fillStyle = '#fff'; for (let i = 0; i < 14; i++) { x.beginPath(); x.ellipse(R0() * w, R0() * h, rr(30, 90), rr(10, 30), 0.2, 0, 7); x.fill(); } x.globalAlpha = 0.92; txt('今日作業', 70, 30, 22, '#fbf8e8', FK, 400); txt('1. 數學習作 P.42～45', 120, 66, 19, '#f3f1e2', FK, 400); txt('2. 國語第八課生字', 110, 94, 19, '#f3f1e2', FK, 400); txt('3. 聯絡簿家長簽名', 110, 122, 19, '#ffd66a', FK, 400); txt('y = ax² + bx + c', 360, 52, 26, '#fff', 'Georgia,serif', 400); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(300, 160); x.lineTo(440, 160); x.moveTo(370, 80); x.lineTo(370, 174); x.stroke(); x.strokeStyle = '#ff9a8a'; x.beginPath(); for (let i = 0; i <= 40; i++) { const u = (i - 20) / 20; x.lineTo(370 + u * 58, 152 - u * u * 62); } x.stroke(); txt('值日生', 592, 30, 18, '#ffd66a', FK, 400); txt('12　27', 592, 58, 20, '#fff', FK, 400); txt('段考倒數 9 天', 560, 160, 19, '#ff9a8a', FK, 400); x.globalAlpha = 1; });
  put('wbd', 320, 180, (x, w, h) => { bg('#fafbfb')(x, w, h); txt('本週進度', 60, 24, 18, '#1a4fa0'); x.strokeStyle = '#c8202a'; x.lineWidth = 3; x.strokeRect(20, 46, 76, 34); x.strokeRect(130, 46, 76, 34); x.strokeRect(130, 112, 76, 34); x.beginPath(); x.moveTo(96, 63); x.lineTo(130, 63); x.moveTo(168, 80); x.lineTo(168, 112); x.stroke(); txt('報價', 58, 63, 16, '#222'); txt('簽約', 168, 63, 16, '#222'); txt('出貨', 168, 129, 16, '#222'); txt('客戶：楊梅廠', 262, 70, 14, '#1f7a3a'); txt('10/24 前！', 262, 96, 16, '#c8202a'); });
  put('memo', 240, 160, (x, w, h) => { bg('#b98d5c')(x, w, h); speckBox(x, w, h); const P = [[10, 10, 62, 80, '#fff'], [80, 14, 70, 48, '#ffe98a'], [160, 8, 70, 92, '#eef4fb'], [16, 98, 80, 52, '#d9f0d0'], [104, 72, 48, 78, '#fff'], [162, 108, 66, 44, '#ffd2c8']]; for (const p of P) { x.fillStyle = p[4]; x.fillRect(p[0], p[1], p[2], p[3]); x.fillStyle = 'rgba(40,40,40,.55)'; for (let i = 0; i < p[3] / 9 - 2; i++) x.fillRect(p[0] + 6, p[1] + 12 + i * 8, p[2] - 14 - (i * 17) % 20, 2.4); x.fillStyle = '#d02a2a'; x.beginPath(); x.arc(p[0] + p[2] / 2, p[1] + 4, 3, 0, 7); x.fill(); } });
  put('map', 260, 180, (x, w, h) => { bg('#a8cfe6')(x, w, h); x.fillStyle = '#8fb86a'; x.beginPath(); x.moveTo(150, 12); x.bezierCurveTo(200, 10, 196, 70, 176, 112); x.bezierCurveTo(168, 150, 150, 176, 140, 166); x.bezierCurveTo(112, 130, 104, 70, 150, 12); x.fill(); x.fillStyle = '#c99a5a'; x.beginPath(); x.ellipse(156, 86, 12, 46, 0.25, 0, 7); x.fill(); txt('臺灣地形圖', 56, 24, 17, '#1d3a50'); });
  put('eye', 110, 170, (x, w, h) => { bg('#fff')(x, w, h); const Es = ['上', '左', '下', '右']; [34, 26, 20, 15, 11, 8].forEach((s, r) => { for (let i = 0; i <= r && i < 5; i++) txt('E', 55 + (i - Math.min(r, 4) / 2) * s * 1.25, 22 + r * 26, s, '#111', 'Arial', 900); }); void Es; });
  put('anat', 110, 170, (x, w, h) => { bg('#f3efe4')(x, w, h); x.fillStyle = '#c9655a'; x.beginPath(); x.ellipse(55, 30, 13, 17, 0, 0, 7); x.fill(); x.fillRect(38, 48, 34, 54); x.fillRect(26, 50, 9, 50); x.fillRect(75, 50, 9, 50); x.fillRect(40, 102, 13, 56); x.fillRect(57, 102, 13, 56); x.strokeStyle = '#f4e3d8'; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(40, 54 + i * 7); x.quadraticCurveTo(55, 60 + i * 7, 70, 54 + i * 7); x.stroke(); } txt('人體肌肉圖', 55, 10, 10, '#333'); });
  // 書背（三排）、雜貨（三排）、飲料、藥品
  const books = (nm, dark) => put(nm, 300, 64, (x, w, h) => { bg(dark ? '#20170f' : '#3a2c1e')(x, w, h); let px = 2; const cs = ['#8e2a2a', '#23476e', '#2f6a4a', '#d8c9a0', '#5a3a6a', '#c98a2a', '#e8e6de', '#33363c', '#b5542a', '#4a7a8a']; while (px < w - 8) { const bw = rr(6, 17), bh = rr(44, 60); x.fillStyle = cs[Math.floor(R0() * cs.length)]; x.fillRect(px, h - bh, bw, bh); x.fillStyle = 'rgba(255,240,200,.65)'; x.fillRect(px + 1.5, h - bh + 8, bw - 3, 2); x.fillRect(px + bw / 2 - 1, h - bh + 14, 2, bh * 0.5); x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(px + bw - 1.4, h - bh, 1.4, bh); px += bw + 0.6; if (R0() < 0.08) px += rr(8, 22); } });
  books('bk0'); books('bk1'); books('bk2', true);
  const goods = (nm, fn) => put(nm, 300, 70, (x, w, h) => { bg('#2a2c30')(x, w, h); fn(x, w, h); });
  goods('gd0', (x, w, h) => { for (let i = 0; i < 13; i++) { const px = 3 + i * 23, c = ['#d9382e', '#f2b632', '#2f7fc4', '#3da35a', '#f4f1e6', '#7d4fa0'][i % 6]; x.fillStyle = c; x.fillRect(px, 10, 21, 60); x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(px + 3, 22, 15, 13); x.fillStyle = '#222'; x.fillRect(px + 5, 26, 11, 2); x.fillRect(px + 5, 30, 8, 2); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px + 18, 10, 3, 60); } });
  goods('gd1', (x, w, h) => { for (let i = 0; i < 17; i++) { const px = 3 + i * 17.5, c = ['#1f8f4e', '#c8202a', '#e8e6de', '#e6892a', '#2a5fb0'][(i * 3) % 5]; const g = x.createLinearGradient(px, 0, px + 15, 0); g.addColorStop(0, '#444'); g.addColorStop(0.3, '#fff'); g.addColorStop(1, '#555'); x.fillStyle = c; x.fillRect(px, 24, 15, 46); x.globalAlpha = 0.35; x.fillStyle = g; x.fillRect(px, 24, 15, 46); x.globalAlpha = 1; x.fillStyle = '#d8dadc'; x.fillRect(px + 1, 21, 13, 4); } });
  goods('med', (x, w, h) => { bg('#e9eef0')(x, w, h); for (let i = 0; i < 20; i++) { const px = 3 + i * 14.8; if (i % 3 === 0) { x.fillStyle = '#8a4a1e'; x.fillRect(px, 30, 12, 40); x.fillStyle = '#f4f4f0'; x.fillRect(px + 1, 22, 10, 8); x.fillRect(px + 1, 42, 10, 16); } else { x.fillStyle = ['#fff', '#dff0fa', '#fde9e2'][i % 3]; x.fillRect(px, 20, 13, 50); x.fillStyle = ['#2a7fc0', '#3a9a5a', '#c84040'][i % 3]; x.fillRect(px, 28, 13, 9); } } });
  put('wine', 300, 110, (x, w, h) => { bg('#2a1a10')(x, w, h); for (let i = 0; i < 14; i++) { const px = 12 + i * 20.5, c = ['#1f3a22', '#5a1a18', '#b8802a', '#13140f'][i % 4]; x.fillStyle = c; x.fillRect(px - 7, 50, 14, 60); x.beginPath(); x.moveTo(px - 7, 52); x.quadraticCurveTo(px - 3, 42, px - 3, 34); x.lineTo(px - 3, 16); x.lineTo(px + 3, 16); x.lineTo(px + 3, 34); x.quadraticCurveTo(px + 3, 42, px + 7, 52); x.fill(); x.fillStyle = '#efe6cc'; x.fillRect(px - 6, 66, 12, 22); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px - 5, 52, 2, 56); } });
  // 地毯、棉被花、麻將桌、報紙、告示
  put('rug0', 300, 200, (x, w, h) => { bg('#7a1f24')(x, w, h); x.strokeStyle = '#d8b46a'; x.lineWidth = 6; x.strokeRect(12, 12, w - 24, h - 24); x.strokeStyle = '#1f2f4a'; x.lineWidth = 12; x.strokeRect(26, 26, w - 52, h - 52); for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) & 1 ? '#d8b46a' : '#2f5a5a'; x.beginPath(); const px = 54 + i * 32, py = 54 + j * 31; x.moveTo(px, py - 11); x.lineTo(px + 10, py); x.lineTo(px, py + 11); x.lineTo(px - 10, py); x.fill(); } speckBox(x, w, h); });
  put('rug1', 200, 200, (x, w, h) => { bg('#d9d3c6')(x, w, h); x.strokeStyle = '#8a9a9a'; x.lineWidth = 9; for (let i = -w; i < w; i += 34) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + w, h); x.stroke(); x.beginPath(); x.moveTo(i + w, 0); x.lineTo(i, h); x.stroke(); } speckBox(x, w, h); });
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
  put('cert', 130, 90, (x, w, h) => { bg('#f6f4ee')(x, w, h); txt('醫師證書', 65, 20, 15, '#1d3a6a', FK); x.fillStyle = '#999'; for (let i = 0; i < 5; i++) x.fillRect(18, 36 + i * 9, 92 - (i * 13) % 30, 2.6); x.strokeStyle = '#b89a4a'; x.lineWidth = 4; x.strokeRect(3, 3, w - 6, h - 6); });
  put('dark', 40, 40, bg('#0b0d10')); put('mir', 90, 120, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#b9cad2'); g.addColorStop(0.45, '#eef5f7'); g.addColorStop(0.55, '#d3e0e4'); g.addColorStop(1, '#93a8b0'); x.fillStyle = g; x.fillRect(-2, -2, w + 4, h + 4); });
  put('frost', 90, 120, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e8f0f2'); g.addColorStop(1, '#c4d2d4'); x.fillStyle = g; x.fillRect(-2, -2, w + 4, h + 4); x.strokeStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i < 120; i++) { x.beginPath(); x.arc(R0() * w, R0() * h, rr(1, 4), 0, 4); x.stroke(); } });
  return c;
}
function speckBox(x, w, h) { for (let i = 0; i < w * h / 22; i++) { x.fillStyle = R0() < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.1)'; x.fillRect(R0() * w, R0() * h, 1.6, 1.6); } }

/* ---------- 室內的打光 ---------- */
const NR = LT.NR = 20;
const V4 = n => Array.from({ length: n }, () => new THREE.Vector4()), V3 = n => Array.from({ length: n }, () => new THREE.Vector3());
const UN = LT.un = { uL: { value: V4(NR) }, uLC: { value: V3(NR) }, uB0: { value: V3(NR) }, uB1: { value: V3(NR) }, uW: { value: V4(NR) }, uWN: { value: V3(NR) }, uDay: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.1, 0.1, 0.1) }, uF: { value: new THREE.Vector4() }, uFD: { value: new THREE.Vector3(0, 0, 1) }, uP: { value: new THREE.Vector4() } };
const VS = `
attribute vec3 dat; attribute vec3 color;
uniform vec4 uL[${NR}]; uniform vec3 uLC[${NR}]; uniform vec3 uB0[${NR}]; uniform vec3 uB1[${NR}]; uniform vec4 uW[${NR}]; uniform vec3 uWN[${NR}];
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vU; varying vec2 vD; varying vec4 vL; varying vec3 vLC; varying vec3 vB0; varying vec3 vB1; varying vec4 vW; varying vec3 vWN; varying vec3 vE;
uniform vec3 uEye; uniform mat4 uInv;
void main() {
  int r = int(dat.x + 0.5); vec4 q = vec4(position, 1.0); vec3 n = normal;
  #ifdef PART
  q = uInv * modelMatrix * q; n = mat3(uInv) * mat3(modelMatrix) * n;
  #endif
  vP = q.xyz; vN = n; vC = color; vU = uv; vD = dat.yz;
  vL = uL[r]; vLC = uLC[r]; vB0 = uB0[r]; vB1 = uB1[r]; vW = uW[r]; vWN = uWN[r]; vE = uEye - q.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FS = `
uniform sampler2D map; uniform vec3 uDay; uniform vec3 uAmb; uniform vec4 uF; uniform vec3 uFD; uniform vec4 uP;
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vU; varying vec2 vD; varying vec4 vL; varying vec3 vLC; varying vec3 vB0; varying vec3 vB1; varying vec4 vW; varying vec3 vWN; varying vec3 vE;
void main() {
  vec4 t = texture2D(map, vU);
  vec3 base = t.rgb * vC, N = normalize(vN), E = normalize(vE); if (dot(N, E) < 0.0 && !gl_FrontFacing) N = -N;
  vec3 a = max(vP - vB0, 0.0), b = max(vB1 - vP, 0.0), w = 1.0 - abs(N);
  vec3 f = (1.0 - 0.34 * exp(-a * 4.5)) * (1.0 - 0.34 * exp(-b * 4.5));
  float ao = mix(1.0, f.x, w.x) * mix(1.0, f.y, w.y * 0.9) * mix(1.0, f.z, w.z);
  vec3 ld = vL.xyz - vP; float d2 = dot(ld, ld); vec3 l = ld / sqrt(d2 + 1e-4);
  float nl = max(dot(N, l), 0.0), wl = 0.5 + 0.5 * dot(N, l), at = 1.0 / (0.55 + 0.22 * d2);
  vec3 li = vLC * abs(vL.w) * (nl * at * 1.05 + wl * at * 0.22 + 0.17 * ao);
  vec3 wd = vW.xyz - vP; float w2 = dot(wd, wd); vec3 wn = wd / sqrt(w2 + 1e-4);
  float fc = max(dot(-wn, vWN), 0.0) * 0.8 + 0.2, dn = max(dot(N, wn), 0.0);
  li += uDay * vW.w * (dn * fc * 2.6 / (0.9 + 0.35 * w2) + 0.16 * ao * (0.75 + 0.25 * N.y));
  li += uAmb * ao * (0.7 + 0.3 * N.y);
  vec3 H = normalize(l + E); float sp = pow(max(dot(N, H), 0.0), 8.0 + 150.0 * vD.x * vD.x) * vD.x * vD.x * 1.5 * at * nl;
  vec3 sc = vLC * abs(vL.w) * sp; vec3 H2 = normalize(wn + E); sc += uDay * vW.w * pow(max(dot(N, H2), 0.0), 6.0 + 90.0 * vD.x) * vD.x * 0.7 / (0.9 + 0.2 * w2);
  if (uF.w > 0.0) { vec3 fd = vP - uF.xyz; float fl = length(fd); vec3 fn = fd / (fl + 1e-4); float cone = smoothstep(0.74, 0.985, dot(fn, uFD)); float k = uF.w * cone * (0.25 + 0.75 * max(dot(N, -fn), 0.0)) / (0.5 + 0.16 * fl * fl) * smoothstep(0.0, 1.7, fl); li += vec3(1.0, 0.97, 0.9) * k * 1.5; sc += vec3(1.0) * k * vD.x * vD.x * 0.25; }
  if (uP.w > 0.0) { vec3 q = uP.xyz - vP; float q2 = dot(q, q); li += vec3(0.86, 0.95, 1.0) * uP.w * (0.3 + 0.7 * max(dot(N, q / sqrt(q2 + 1e-4)), 0.0)) / (0.25 + 2.2 * q2); } // 打開的冰箱照出來的光
  { float m = max(li.r, max(li.g, li.b)); if (m > 0.62) li *= (0.62 + (m - 0.62) / (1.0 + 1.25 * (m - 0.62))) / m; } // 燈下的牆不要白成一片，留得住紋路
  li *= mix(0.72, 1.0, ao);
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
const mats = {}; UN.uEye = { value: new THREE.Vector3() }; UN.uInv = { value: new THREE.Matrix4() };
/* 每種貼圖一個材質，共用同一組燈光參數；part：會動的門、抽屜（自己有位置，要先算回屋子座標） */
LT.mat = function (k, part) {
  if (k === 'shadow' || k === 'glass') return mats[k] || (mats[k] = k === 'shadow' ? new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, vertexShader: 'attribute vec3 color; varying vec2 vU; varying float vK; void main() { vU = uv; vK = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vU; varying float vK; void main() { vec2 q = min(vU, 1.0 - vU); gl_FragColor = vec4(0.02, 0.015, 0.01, 0.5 * vK * smoothstep(0.0, 0.24, q.x) * smoothstep(0.0, 0.24, q.y)); }' }) : new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uDay: UN.uDay, uAmb: UN.uAmb }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uDay; uniform vec3 uAmb; varying vec2 vU; void main() { float s = smoothstep(0.05, 0.0, abs(vU.x - vU.y * 0.5 - 0.22)) + 0.6 * smoothstep(0.02, 0.0, abs(vU.x - vU.y * 0.5 - 0.32)); gl_FragColor = vec4(vec3(0.62, 0.72, 0.76) * (uDay * 0.6 + uAmb), 0.1 + s * 0.1); }' }));
  const id = k + (part ? '+' : ''), st = k === 'stain'; if (mats[id]) return mats[id]; // stain：有透明度的污漬
  const u = { map: { value: TX.get(k) } }; for (const q in UN) u[q] = UN[q];
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, defines: Object.assign(part ? { PART: 1 } : {}, st ? { STAIN: 1 } : {}), side: THREE.DoubleSide }); if (st) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; } m.toneMapped = true; return (mats[id] = m);
};
})();
