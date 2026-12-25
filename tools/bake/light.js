/* 先算好的光（離線）：每個角落看得到多少天空（含反彈一次）、晚上的燈照到多少（有影子、含反彈一次）、雨水和泥土的髒污。
   大面寫進光照貼圖（R 天光、G 夜燈、B 髒污），小東西寫在頂點。用好幾個執行緒一起算。 */
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), os = require('os');
const N = require('./num'), { clamp, sat, smooth, noise, fbm, norm, cross } = N;
/* ---------- 加速結構 ---------- */
function buildBVH(TV) { // TV：每個三角形 9 個數字（世界座標）
  const n = TV.length / 9, C = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), id = new Int32Array(n);
  for (let t = 0; t < n; t++) { id[t] = t; for (let k = 0; k < 3; k++) { const a = TV[t * 9 + k], b = TV[t * 9 + 3 + k], c = TV[t * 9 + 6 + k]; lo[t * 3 + k] = Math.min(a, b, c); hi[t * 3 + k] = Math.max(a, b, c); C[t * 3 + k] = (lo[t * 3 + k] + hi[t * 3 + k]) / 2; } }
  const maxN = Math.max(2, n * 2), B = new Float32Array(maxN * 6), A = new Int32Array(maxN * 2); let nn = 1; const st = [[0, 0, n]], K = 16;
  while (st.length) {
    const [ni, s, e] = st.pop(), b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = s; i < e; i++) { const t = id[i] * 3; for (let k = 0; k < 3; k++) { if (lo[t + k] < b[k]) b[k] = lo[t + k]; if (hi[t + k] > b[3 + k]) b[3 + k] = hi[t + k]; if (C[t + k] < cb[k]) cb[k] = C[t + k]; if (C[t + k] > cb[3 + k]) cb[3 + k] = C[t + k]; } }
    B.set(b, ni * 6); const cnt = e - s; let best = 1e30, bax = -1, bs = 0;
    if (cnt > 3) for (let ax = 0; ax < 3; ax++) { const w = cb[3 + ax] - cb[ax]; if (w < 1e-7) continue; const cn = new Int32Array(K), bb = []; for (let i = 0; i < K; i++) bb.push([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); const sc = K * 0.99999 / w;
      for (let i = s; i < e; i++) { const t = id[i] * 3, q = Math.floor((C[t + ax] - cb[ax]) * sc), z = bb[q]; cn[q]++; for (let k = 0; k < 3; k++) { if (lo[t + k] < z[k]) z[k] = lo[t + k]; if (hi[t + k] > z[3 + k]) z[3 + k] = hi[t + k]; } }
      const ar = z => { const x = z[3] - z[0], y = z[4] - z[1], w2 = z[5] - z[2]; return x < 0 ? 0 : x * y + y * w2 + w2 * x; }, L = []; let a = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = 0; for (let i = 0; i < K - 1; i++) { for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], bb[i][k]); a[3 + k] = Math.max(a[3 + k], bb[i][3 + k]); } c += cn[i]; L.push(ar(a) * c); }
      a = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; c = 0; for (let i = K - 1; i > 0; i--) { for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], bb[i][k]); a[3 + k] = Math.max(a[3 + k], bb[i][3 + k]); } c += cn[i]; const v = L[i - 1] + ar(a) * c; if (v < best) { best = v; bax = ax; bs = cb[ax] + i / sc; } } }
    const pa = (() => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x * y + y * z + z * x; })();
    if (cnt <= 3 || bax < 0 || (best >= pa * cnt && cnt <= 8)) { A[ni * 2] = s; A[ni * 2 + 1] = cnt; continue; }
    let i = s, j = e - 1; while (i <= j) { if (C[id[i] * 3 + bax] < bs) i++; else { const t = id[i]; id[i] = id[j]; id[j] = t; j--; } } if (i === s || i === e) i = (s + e) >> 1;
    const l = nn; nn += 2; A[ni * 2] = l; A[ni * 2 + 1] = 0; st.push([l, s, i], [l + 1, i, e]);
  }
  const T = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const t = id[i] * 9; for (let k = 0; k < 3; k++) { T[i * 9 + k] = TV[t + k]; T[i * 9 + 3 + k] = TV[t + 3 + k] - TV[t + k]; T[i * 9 + 6 + k] = TV[t + 6 + k] - TV[t + k]; } }
  return { B: B.slice(0, nn * 6), A: A.slice(0, nn * 2), T, id };
}
const STK = new Int32Array(96); let hT = 0, hU = 0, hV = 0;
function trace(S, ox, oy, oz, dx, dy, dz, max, any) { // 回傳三角形編號（排過序的）或 -1；hT 距離、hU hV 位置
  const B = S.B, A = S.A, T = S.T, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = max, hit = -1; STK[sp++] = 0;
  while (sp) {
    const n = STK[--sp], b = n * 6; let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0, t1; if (a < c) { t0 = a; t1 = c; } else { t0 = c; t1 = a; }
    a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; if (a < c) { if (a > t0) t0 = a; if (c < t1) t1 = c; } else { if (c > t0) t0 = c; if (a < t1) t1 = a; }
    a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; if (a < c) { if (a > t0) t0 = a; if (c < t1) t1 = c; } else { if (c > t0) t0 = c; if (a < t1) t1 = a; }
    if (t1 < 0 || t0 > t1 || t0 > best) continue; const k = A[n * 2 + 1], s = A[n * 2];
    if (!k) { const l = s * 6, r = l + 6, dl = (B[l] + B[l + 3]) * dx + (B[l + 1] + B[l + 4]) * dy + (B[l + 2] + B[l + 5]) * dz, dr = (B[r] + B[r + 3]) * dx + (B[r + 1] + B[r + 4]) * dy + (B[r + 2] + B[r + 5]) * dz; if (dl < dr) { STK[sp++] = s + 1; STK[sp++] = s; } else { STK[sp++] = s; STK[sp++] = s + 1; } continue; }
    for (let i = s; i < s + k; i++) { const q = i * 9, e1x = T[q + 3], e1y = T[q + 4], e1z = T[q + 5], e2x = T[q + 6], e2y = T[q + 7], e2z = T[q + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-14 && det > -1e-14) continue; const inv = 1 / det, tx = ox - T[q], ty = oy - T[q + 1], tz = oz - T[q + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-4 && t < best) { best = t; hit = i; hU = u; hV = v; if (any) { hT = t; return i; } } }
  }
  hT = best; return hit;
}
/* ---------- 每一點怎麼算 ---------- */
const GA = 2.399963229728653;
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
function mkDirs(n) { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, r = Math.sqrt(u), a = i * GA; o[i * 3] = Math.cos(a) * r; o[i * 3 + 1] = Math.sin(a) * r; o[i * 3 + 2] = Math.sqrt(1 - u); } return o; }
class Shader {
  constructor(d) { Object.assign(this, d); this.dA = mkDirs(d.r1); this.dB = mkDirs(d.r2); this.out = [0, 0, 0]; this.buildLampGrid(); }
  buildLampGrid() { const G = this.lg = new Map(), c = this.lc = 6; this.lamps.forEach((l, i) => { for (let a = Math.floor((l.p[0] - l.r) / c); a <= Math.floor((l.p[0] + l.r) / c); a++) for (let b = Math.floor((l.p[2] - l.r) / c); b <= Math.floor((l.p[2] + l.r) / c); b++) { const k = a + ',' + b; if (!G.has(k)) G.set(k, []); G.get(k).push(i); } }); }
  sun(px, py, pz, nx, ny, nz) { let s = 0; for (const d of this.suns) { const c = nx * d[0] + ny * d[1] + nz * d[2]; if (c <= 0.02) continue; if (trace(this, px, py, pz, d[0], d[1], d[2], 80, true) < 0) s += c; } return s / this.suns.length; }
  hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
  direct(px, py, pz, nx, ny, nz, ns) { // 夜燈直接照到的
    let s = 0; const L = this.lg.get(Math.floor(px / this.lc) + ',' + Math.floor(pz / this.lc)); if (!L) return 0;
    for (const i of L) { const l = this.lamps[i]; let dx = l.p[0] - px, dy = l.p[1] - py, dz = l.p[2] - pz, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.r * l.r) continue; const d = Math.sqrt(d2), c0 = (dx * nx + dy * ny + dz * nz) / d; if (c0 <= -0.1) continue; let cone = 1; if (l.d) { cone = smooth(l.cone || 0.2, (l.cone || 0.2) + 0.35, -(dx * l.d[0] + dy * l.d[1] + dz * l.d[2]) / d); if (cone <= 0) continue; }
      let vis = 0; const rad = l.rad || 0.08; for (let k = 0; k < ns; k++) { const h1 = this.hash(px + k, py, pz + i), h2 = this.hash(pz, px + i, py + k * 3.1), z = h1 * 2 - 1, a = h2 * 6.2832, r = Math.sqrt(1 - z * z), qx = dx + Math.cos(a) * r * rad, qy = dy + z * rad, qz = dz + Math.sin(a) * r * rad, ql = Math.hypot(qx, qy, qz); const c = (qx * nx + qy * ny + qz * nz) / ql; if (c <= 0) continue; if (trace(this, px, py, pz, qx / ql, qy / ql, qz / ql, ql - (l.skip || 0.05), true) < 0) vis += c; }
      const f = 1 - Math.pow(d / l.r, 4); s += l.I * cone * vis / ns / (d2 + 0.12) * f * f; }
    return s;
  }
  lookup(t) { // 打到的地方有多亮（第一輪的結果）
    const o = this.id[t], a = this.TI[o * 3]; let sk, lm; if (a < 0) { sk = 1.1; lm = 0; return [sk, lm, 0.35]; } const SB = this.sb; const b = this.TI[o * 3 + 1], c = this.TI[o * 3 + 2], w = 1 - hU - hV, ch = this.CH[a];
    if (ch >= 0) { const q = this.charts[ch], s = this.ST[a * 2] * w + this.ST[b * 2] * hU + this.ST[c * 2] * hV, r = this.ST[a * 2 + 1] * w + this.ST[b * 2 + 1] * hU + this.ST[c * 2 + 1] * hV, x = clamp(Math.floor(s * q.d), 0, q.pw - 1) + q.x + q.pad, y = clamp(Math.floor(r * q.d), 0, q.ph - 1) + q.y + q.pad, i = y * this.W + x; sk = this.L1[i * 3] + SB * this.L1[i * 3 + 2]; lm = this.L1[i * 3 + 1]; }
    else { const V = this.V1; sk = (V[a * 3] + SB * V[a * 3 + 2]) * w + (V[b * 3] + SB * V[b * 3 + 2]) * hU + (V[c * 3] + SB * V[c * 3 + 2]) * hV; lm = V[a * 3 + 1] * w + V[b * 3 + 1] * hU + V[c * 3 + 1] * hV; }
    return [sk, lm, this.AL[o]];
  }
  gather(px, py, pz, nx, ny, nz, pass) { // out：[天光（對空曠的比例）, 夜燈]
    const D = pass === 1 ? this.dA : this.dB, n = D.length / 3, tl = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let tx = tl[1] * nz - tl[2] * ny, ty = tl[2] * nx - tl[0] * nz, tz = tl[0] * ny - tl[1] * nx; const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, rot = this.hash(px * 3.7, py * 5.1, pz * 4.3) * 6.2832, cr = Math.cos(rot), sr = Math.sin(rot), G = 0.75;
    let sky = 0, bs = 0, bl = 0, hit = 0, sa = 0, go = 0; for (let i = 0; i < n; i++) { const a0 = D[i * 3], b0 = D[i * 3 + 1], c = D[i * 3 + 2], a = a0 * cr - b0 * sr, b = a0 * sr + b0 * cr, dx = tx * a + bx * b + nx * c, dy = ty * a + by * b + ny * c, dz = tz * a + bz * b + nz * c, h = trace(this, px, py, pz, dx, dy, dz, 60, false);
      if (h < 0) { if (dy > 0) sky += 1; else go += G; } else if (pass === 1) bs += 0.2 * Math.min(1, hT * 0.5); else { const q = this.lookup(h); bs += q[0] * q[2]; bl += q[1] * q[2]; hit++; sa += q[2]; } }
    if (hit) { const k = 1 / (1 - Math.min(0.62, sa / n * hit / n)); bs *= k; bl *= k; } bs += go;
    const w = ny * 0.5 + 0.5, ref = w + (1 - w) * G; this.out[0] = (sky + bs) / n / ref; this.out[1] = bl / n; return this.out;
  }
  /* 髒污：牆腳濺的泥、雨水從頂端流下來的黑痕、角落積的灰、地上的水漬 */
  grime(px, py, pz, nx, ny, nz, ao, k) {
    if (k <= 0) return 0; const g = this.gy === undefined ? 0 : this.gy, n1 = fbm(px * 0.9, py * 0.9, pz * 0.9, 4), n2 = fbm(px * 4.1 + 7, py * 4.1, pz * 4.1, 3); let d = 0; const corner = sat(1 - ao); d += corner * corner * 0.45;
    if (ny < 0.5 && ny > -0.5) { const h = Math.max(0, py - g); d += Math.exp(-h / 0.16) * (0.5 + 0.4 * n2) + Math.exp(-h / 0.55) * sat(0.25 + 0.5 * n1);
      const open = trace(this, px + nx * 0.06, py + 0.02, pz + nz * 0.06, nx * 0.02, 1, nz * 0.02, 9, true) < 0; const u = px * nz - pz * nx + (px * nx + pz * nz) * 0.37; // 沿著牆的方向
      if (open) { const st = fbm(u * 2.6, py * 0.22, 3.3 + nx, 4), st2 = fbm(u * 9.0, py * 0.35, 9.1 + nz, 3); d += sat(st * 0.9 + st2 * 0.45 + 0.06) * 0.62 + sat(n1 * 0.5) * 0.25; } else { const st = fbm(u * 7.0, py * 0.5, 5.5, 3); d += sat(st - 0.25) * 0.3 + sat(n1 - 0.1) * 0.16; } }
    else if (ny >= 0.5) { d += sat(n1 * 0.75 + n2 * 0.25 - 0.02) * 0.5 + sat(corner * 1.6 - 0.3) * 0.35; } else d += sat(n1 * 0.6 + 0.05) * 0.4;
    return sat(d * k);
  }
}
/* ---------- 執行緒 ---------- */
if (!isMainThread && workerData && workerData.bake) {
  const S = new Shader(workerData.d); const { W, charts, L1, V1, LO, VO, P, NR, Q, CH, DT } = S, nV = CH.length, dirt = S.DO, vdirt = S.VD;
  parentPort.on('message', m => { const job = new Int32Array(m.ctr);
    for (;;) { const j = Atomics.add(job, 0, 1); if (j >= m.jobs) break;
      if (j < charts.length) { const c = charts[j], pad = c.pad, inset = 0.012; for (let y = -pad; y < c.ph + pad; y++) for (let x = -pad; x < c.pw + pad; x++) {
        let s = clamp((x + 0.5) / c.d, Math.min(inset, c.w / 2), Math.max(c.w - inset, c.w / 2)), t = clamp((y + 0.5) / c.d, Math.min(inset, c.h / 2), Math.max(c.h - inset, c.h / 2)); if (c.poly) { const q = inside(c.poly, s, t); s = q[0]; t = q[1]; }
        const px = c.o[0] + c.u[0] * s + c.v[0] * t + c.n[0] * 0.008, py = c.o[1] + c.u[1] * s + c.v[1] * t + c.n[1] * 0.008, pz = c.o[2] + c.u[2] * s + c.v[2] * t + c.n[2] * 0.008, i = (y + c.y + pad) * W + x + c.x + pad; const o = S.gather(px, py, pz, c.n[0], c.n[1], c.n[2], m.pass), sky = o[0], b = o[1];
        if (m.pass === 1) { L1[i * 3] = sky; L1[i * 3 + 1] = S.direct(px, py, pz, c.n[0], c.n[1], c.n[2], 2); L1[i * 3 + 2] = S.sun(px, py, pz, c.n[0], c.n[1], c.n[2]); } else { LO[i * 2] = sky; LO[i * 2 + 1] = b + S.direct(px, py, pz, c.n[0], c.n[1], c.n[2], 6); dirt[i] = S.grime(px, py, pz, c.n[0], c.n[1], c.n[2], sky, c.dirt); } } }
      else { const a = (j - charts.length) * 256, e = Math.min(nV, a + 256); for (let i = a; i < e; i++) { if (CH[i] >= 0 || CH[i] === -2) continue; const nx = NR[i * 3], ny = NR[i * 3 + 1], nz = NR[i * 3 + 2], px = P[i * 3] + (Q[i * 3] - P[i * 3]) * 0.12 + nx * 0.012, py = P[i * 3 + 1] + (Q[i * 3 + 1] - P[i * 3 + 1]) * 0.12 + ny * 0.012, pz = P[i * 3 + 2] + (Q[i * 3 + 2] - P[i * 3 + 2]) * 0.12 + nz * 0.012, o = S.gather(px, py, pz, nx, ny, nz, m.pass), sky = o[0], b = o[1]; if (m.pass === 1) { V1[i * 3] = sky; V1[i * 3 + 1] = S.direct(px, py, pz, nx, ny, nz, 1); V1[i * 3 + 2] = S.sun(px, py, pz, nx, ny, nz); } else { VO[i * 2] = sky; VO[i * 2 + 1] = b + S.direct(px, py, pz, nx, ny, nz, 3); vdirt[i] = S.grime(px, py, pz, nx, ny, nz, sky, DT[i]); } } }
    }
    parentPort.postMessage('ok');
  });
}
function inside(poly, s, t) { // 點在多邊形外面就移到最近的邊上（往裡一點點）
  let c = false; const n = poly.length; for (let i = 0, j = n - 1; i < n; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > t) !== (b[1] > t) && s < (b[0] - a[0]) * (t - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } if (c) return [s, t];
  let bd = 1e18, r = [s, t], cx = 0, cy = 0; for (const p of poly) { cx += p[0] / n; cy += p[1] / n; } for (let i = 0, j = n - 1; i < n; j = i++) { const a = poly[j], b = poly[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, k = clamp(((s - a[0]) * dx + (t - a[1]) * dy) / l2, 0, 1), x = a[0] + dx * k, y = a[1] + dy * k, d = (x - s) ** 2 + (y - t) ** 2; if (d < bd) { bd = d; r = [x, y]; } } const l = Math.hypot(cx - r[0], cy - r[1]) || 1; return [r[0] + (cx - r[0]) / l * 0.012, r[1] + (cy - r[1]) / l * 0.012];
}
/* ---------- 排進一張光照貼圖 ---------- */
function pack(charts, W, H, k) { // 由高到低一排一排放；放不下就回傳 false
  const pad = 2; for (const c of charts) { c.d = c.d0 * k; c.pw = Math.max(1, Math.ceil(c.w * c.d)); c.ph = Math.max(1, Math.ceil(c.h * c.d)); c.pad = pad; if (c.pw + 2 * pad > W) { c.d *= (W - 2 * pad - 1) / c.pw; c.pw = Math.ceil(c.w * c.d); c.ph = Math.max(1, Math.ceil(c.h * c.d)); } }
  const L = charts.slice().sort((a, b) => b.ph - a.ph || b.pw - a.pw), sky = [[0, 0, W]]; // 天際線：[x, y, 寬]
  for (const c of L) { const w = c.pw + 2 * pad, h = c.ph + 2 * pad; let best = null; for (let i = 0; i < sky.length; i++) { const x = sky[i][0]; if (x + w > W) break; let y = 0, r = w, j = i, waste = 0; while (r > 0) { y = Math.max(y, sky[j][1]); r -= sky[j][2]; j++; if (j >= sky.length && r > 0) { y = 1e9; break; } } if (y + h > H) continue; if (!best || y < best[1]) best = [x, y, i]; } if (!best) return false;
    c.x = best[0]; c.y = best[1]; const nx = best[0] + w; const out = []; for (const s of sky) { const a = s[0], b = s[0] + s[2]; if (b <= best[0] || a >= nx) { out.push(s); continue; } if (a < best[0]) out.push([a, s[1], best[0] - a]); if (b > nx) out.push([nx, s[1], b - nx]); } out.push([best[0], best[1] + h, w]); out.sort((p, q) => p[0] - q[0]); sky.length = 0; for (const s of out) { const l = sky[sky.length - 1]; if (l && l[1] === s[1] && Math.abs(l[0] + l[2] - s[0]) < 0.5) l[2] += s[2]; else sky.push(s); } }
  return Math.max(...sky.map(s => s[1]));
}
/* K：畫好的零件庫；o：{ W, H 光照貼圖大小, r1, r2 射線數, th 執行緒, gy 地面高度 }。回傳 { W, H, sky, lamp, dirt（貼圖）, V:{ sky, lamp, dirt }（頂點）, scale } */
async function bake(K, o) {
  const log = o.log || console.log, t0 = Date.now(), W = o.W || 2048, H = o.H || 2048, th = o.th || Math.max(2, Math.min(+process.env.KIT_TH || 8, os.cpus().length - 3)); for (const c of K.charts) c.d0 = c.d0 || c.d;
  let k = o.k || 1, used = pack(K.charts, W, H - 8, k); while (!used) { k *= 0.95; used = pack(K.charts, W, H - 8, k); if (k < 0.1) throw new Error('光照貼圖放不下'); }
  // 擋光的三角形：主場景＋展開的小物件
  const nT = K.t.length / 3; let nI = 0; for (const q of K.inst) if (q.occ) nI += K.defs[q.k].to.reduce((a, b) => a + b, 0); let nO = 0; for (let i = 0; i < nT; i++) if (K.to[i]) nO++;
  const TV = new Float32Array((nO + nI) * 9), TI = new Int32Array((nO + nI) * 3), AL = new Float32Array(nO + nI); let j = 0; const lum = (c, i) => c[i * 3] < 0 ? 0.3 : c[i * 3] * 0.3 + c[i * 3 + 1] * 0.59 + c[i * 3 + 2] * 0.11;
  for (let i = 0; i < nT; i++) { if (!K.to[i]) continue; for (let v = 0; v < 3; v++) { const a = K.t[i * 3 + v]; TI[j * 3 + v] = a; for (let q = 0; q < 3; q++) TV[j * 9 + v * 3 + q] = K.p[a * 3 + q]; } AL[j] = clamp(lum(K.c, K.t[i * 3]), 0.05, 0.75); j++; }
  for (const q of K.inst) { if (!q.occ) continue; const D = K.defs[q.k], m = q.m; for (let i = 0; i < D.t.length / 3; i++) { if (!D.to[i]) continue; for (let v = 0; v < 3; v++) { const a = D.t[i * 3 + v] * 3, x = D.p[a], y = D.p[a + 1], z = D.p[a + 2]; TV[j * 9 + v * 3] = m[0] * x + m[1] * y + m[2] * z + m[3]; TV[j * 9 + v * 3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; TV[j * 9 + v * 3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; TI[j * 3 + v] = -1; } AL[j] = 0.35; j++; } }
  const bvh = buildBVH(TV), sh = a => { const s = new a.constructor(new SharedArrayBuffer(a.byteLength)); s.set(a); return s; }, nV = K.l.length, f32 = n => new Float32Array(new SharedArrayBuffer(n * 4)); log('光照貼圖 ' + W + '×' + H + '，用到 ' + used + ' 列、' + K.charts.length + ' 塊、縮放 ' + k.toFixed(2) + '；擋光的三角形 ' + (nO + nI) + '、頂點 ' + nV + '、燈 ' + K.lamps.length);
  const chL = K.charts.map(c => ({ o: c.o, u: c.u, v: c.v, n: c.n, w: c.w, h: c.h, d: c.d, x: c.x, y: c.y, pw: c.pw, ph: c.ph, pad: c.pad, dirt: c.dirt, poly: isRect(c) ? null : c.poly }));
  const d = { B: sh(bvh.B), A: sh(bvh.A), T: sh(bvh.T), id: sh(bvh.id), TI: sh(TI), AL: sh(AL), W, charts: chL, lamps: K.lamps, L1: f32(W * H * 3), V1: f32(nV * 3), suns: sunDirs(o.ry || 0), sb: o.sb === undefined ? 4.6 : o.sb, LO: f32(W * H * 2), VO: f32(nV * 2), DO: f32(W * H), VD: f32(nV), P: sh(Float32Array.from(K.p)), NR: sh(Float32Array.from(K.n)), Q: sh(Float32Array.from(K.q)), CH: sh(Int32Array.from(K.ch)), ST: sh(Float32Array.from(K.st)), DT: sh(Float32Array.from(K.dt)), r1: o.r1 || 24, r2: o.r2 || 80, gy: o.gy || 0 };
  const ws = Array.from({ length: th }, () => new Worker(__filename, { workerData: { bake: 1, d } })), jobs = K.charts.length + Math.ceil(nV / 256);
  for (const pass of [1, 2]) { const ctr = new SharedArrayBuffer(4); await Promise.all(ws.map(w => new Promise((r, n) => { w.once('message', r); w.once('error', n); w.postMessage({ pass, ctr, jobs }); }))); log('第 ' + pass + ' 輪 ' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒'); }
  // 小物件：每一個放好的位置量天光和夜燈（往外圍取幾點）
  const S = new Shader(d), IV = K.inst.map(q => { const D = K.defs[q.k], bb = D.bb || (D.bb = bboxOf(D)), m = q.m, X = (x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]], c = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2], pts = [[c[0], bb[4] + 0.05, c[2], 0, 1, 0], [bb[3] + 0.05, c[1], c[2], 1, 0, 0], [bb[0] - 0.05, c[1], c[2], -1, 0, 0], [c[0], c[1], bb[5] + 0.05, 0, 0, 1], [c[0], c[1], bb[2] - 0.05, 0, 0, -1]]; let s = 0, l = 0, w = 0; const ax = [], O = X(0, 0, 0); for (const p of pts) { const a = X(p[0], p[1], p[2]), e = X(p[3], p[4], p[5]), nn = norm([e[0] - O[0], e[1] - O[1], e[2] - O[2]]), r = S.gather(a[0], a[1], a[2], nn[0], nn[1], nn[2], 2), sk = r[0], lm = r[1] + S.direct(a[0], a[1], a[2], nn[0], nn[1], nn[2], 2), k2 = p[4] ? 2 : 1; s += sk * k2; l += lm * k2; w += k2; } return [s / w, l / w]; });
  await Promise.all(ws.map(w => w.terminate())); blur(d.LO, W, H, chL); log('光算好了，' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒');
  return { W, H, L: d.LO, dirt: d.DO, V: d.VO, vd: d.VD, inst: IV, k, bvh: { B: d.B, A: d.A, T: d.T } };
}
/* 一天裡太陽的三個方向（早上、中午、下午），和 render.js 一樣；ry 是這個地標在遊戲裡轉了多少 */
function sunDirs(ry) { return [8.5, 12, 15.5].map(h => { const a = (h - 6) / 12 * Math.PI, x = Math.cos(a) * 90, y = Math.sin(a) * 150, z = 70, c = Math.cos(ry), s = Math.sin(ry); return norm([x * c - z * s, y, x * s + z * c]); }); }
const isRect = c => c.poly.length === 4 && Math.abs(Math.abs(c.poly.reduce((s, a, i) => { const b = c.poly[(i + 1) % 4]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2) - c.w * c.h) < 1e-4 * Math.max(1, c.w * c.h);
function bboxOf(D) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < D.p.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], D.p[i + k]); b[3 + k] = Math.max(b[3 + k], D.p[i + k]); } return b; }
function blur(L, W, H, charts) { // 每一塊自己抹平一點點雜點（差太多的不混，影子邊還在）
  for (const c of charts) { const w = c.pw + 2 * c.pad, h = c.ph + 2 * c.pad, t = new Float32Array(w * h * 2); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + c.y) * W + x + c.x) * 2, a0 = L[i], b0 = L[i + 1]; let a = 0, wa = 0, b = 0, wb = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = ((Y + c.y) * W + X + c.x) * 2, g = (u ? 1 : 2) * (v ? 1 : 2), ka = g / (1 + Math.abs(L[j] - a0) * 9), kb = g / (1 + Math.abs(L[j + 1] - b0) * 5 / (0.05 + b0)); a += L[j] * ka; wa += ka; b += L[j + 1] * kb; wb += kb; } t[(y * w + x) * 2] = a / wa; t[(y * w + x) * 2 + 1] = b / wb; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + c.y) * W + x + c.x) * 2; L[i] = t[(y * w + x) * 2]; L[i + 1] = t[(y * w + x) * 2 + 1]; } } }
/* 小物件自己的暗部（單獨放在地上算一次） */
async function bakeDefs(K, o) { for (const k in K.defs) { const D = K.defs[k]; if (D.V) continue; const n = D.t.length / 3, TV = [], g = D.ground ? 6 : 0; for (let i = 0; i < n; i++) { if (!D.to[i]) continue; for (let v = 0; v < 3; v++) { const a = D.t[i * 3 + v] * 3; TV.push(D.p[a], D.p[a + 1], D.p[a + 2]); } } if (g) TV.push(-g, -0.002, -g, -g, -0.002, g, g, -0.002, g, -g, -0.002, -g, g, -0.002, g, g, -0.002, -g); const b = buildBVH(Float32Array.from(TV)), S = new Shader(Object.assign(b, { TI: new Int32Array(TV.length / 3).fill(-1), AL: new Float32Array(TV.length / 9).fill(0.35), CH: [], charts: [], lamps: D.lamps.map(l => Object.assign({}, l)), suns: [], sb: 0, r1: 8, r2: 48, W: 1 })), nV = D.l.length; D.V = new Float32Array(nV * 2); D.vd = new Float32Array(nV); const seen = new Map(); S.lookup = () => [0.75, 0, 0.35];
    for (let i = 0; i < nV; i++) { const nx = D.n[i * 3], ny = D.n[i * 3 + 1], nz = D.n[i * 3 + 2], px = D.p[i * 3] + (D.q[i * 3] - D.p[i * 3]) * 0.12 + nx * 0.006, py = D.p[i * 3 + 1] + (D.q[i * 3 + 1] - D.p[i * 3 + 1]) * 0.12 + ny * 0.006, pz = D.p[i * 3 + 2] + (D.q[i * 3 + 2] - D.p[i * 3 + 2]) * 0.12 + nz * 0.006, key = [px, py, pz].map(v => Math.round(v * 500)).join() + [nx, ny, nz].map(v => Math.round(v * 8)).join(); let r = seen.get(key); if (!r) { const q = S.gather(px, py, pz, nx, ny, nz, 2); r = [q[0], S.grime(px, py, pz, nx, ny, nz, q[0], D.dt[i])]; seen.set(key, r); } D.V[i * 2] = r[0]; D.V[i * 2 + 1] = 0; D.vd[i] = r[1]; } } }
module.exports = { bake, bakeDefs, buildBVH, trace, pack };
