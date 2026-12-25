/* 哪些面在地上看得到：從每個走得到的位置（1 公尺一格、四種鏡頭高度）對每個三角形打射線。
   看得到的排前面，看不到的（屋後、屋頂背面、縫裡）排後面；鏡頭在街上時遊戲只畫前面那一段，飛起來才全畫。
   寧可多畫：擋光只算遠處也會畫的大塊、只算正面；打不到的三角形如果貼著看得到的（同一個方向）也算看得到。 */
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), os = require('os'), HT = [0.4, 1.6, 2.5, 3.5];
function blocked(S, ox, oy, oz, dx, dy, dz, max) { // 只有正面會擋（背面在遊戲裡不畫，看得穿）
  const B = S.B, A = S.A, T = S.T, K = S.K, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0; K[sp++] = 0;
  while (sp) {
    const n = K[--sp], b = n * 6; let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c); a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    if (t1 < 0 || t0 > t1 || t0 > max) continue; const k = A[n * 2 + 1], s = A[n * 2]; if (!k) { K[sp++] = s + 1; K[sp++] = s; continue; }
    for (let i = s; i < s + k; i++) { const q = i * 9, e1x = T[q + 3], e1y = T[q + 4], e1z = T[q + 5], e2x = T[q + 6], e2y = T[q + 7], e2z = T[q + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-14) continue; const v0 = 1 / det, tx = ox - T[q], ty = oy - T[q + 1], tz = oz - T[q + 2], u = (tx * px + ty * py + tz * pz) * v0; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * v0; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * v0; if (t > 1e-3 && t < max) return true; }
  } return false;
}
/* 從鏡頭往四面八方打：照到哪個三角形（正面）；遠處的大面從窄縫看得到的靠這個 */
function nearest(S, ox, oy, oz, dx, dy, dz) {
  const B = S.B, A = S.A, T = S.T, K = S.K, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = 260, hit = -1; K[sp++] = 0;
  while (sp) {
    const n = K[--sp], b = n * 6; let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c); a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    if (t1 < 0 || t0 > t1 || t0 > best) continue; const k = A[n * 2 + 1], s = A[n * 2]; if (!k) { const l = s * 6, r = l + 6, dl = (B[l] + B[l + 3]) * dx + (B[l + 1] + B[l + 4]) * dy + (B[l + 2] + B[l + 5]) * dz, dr = (B[r] + B[r + 3]) * dx + (B[r + 1] + B[r + 4]) * dy + (B[r + 2] + B[r + 5]) * dz; if (dl < dr) { K[sp++] = s + 1; K[sp++] = s; } else { K[sp++] = s; K[sp++] = s + 1; } continue; }
    for (let i = s; i < s + k; i++) { const q = i * 9, e1x = T[q + 3], e1y = T[q + 4], e1z = T[q + 5], e2x = T[q + 6], e2y = T[q + 7], e2z = T[q + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-14) continue; const v0 = 1 / det, tx = ox - T[q], ty = oy - T[q + 1], tz = oz - T[q + 2], u = (tx * px + ty * py + tz * pz) * v0; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * v0; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * v0; if (t > 1e-3 && t < best) { best = t; hit = i; } }
  } return hit;
}
if (!isMainThread && workerData && workerData.fwd) {
  const d = workerData.d, S = { B: d.B, A: d.A, T: d.T, K: new Int32Array(128) }, E = d.E, n = E.length / 3, N = d.N;
  parentPort.on('message', m => { const ctr = new Int32Array(m.ctr); for (;;) { const s = Atomics.add(ctr, 0, 16); if (s >= n) break; for (let e = s; e < Math.min(n, s + 16); e++) for (let i = 0; i < N; i++) { const y = 0.75 - 1.35 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963 + e * 1.7, h = nearest(S, E[e * 3], E[e * 3 + 1], E[e * 3 + 2], Math.cos(a) * r, y, Math.sin(a) * r); if (h >= 0) d.O[d.id[h]] = 1; } } parentPort.postMessage(1); });
}
if (!isMainThread && workerData && workerData.seen) {
  const d = workerData.d, S = { B: d.B, A: d.A, T: d.T, K: new Int32Array(128) }, E = d.E, nE = E.length / 3, C = d.C, NR = 4200, RAND = (() => { let a = 7; return () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; }; })();
  // 每個 8 公尺的格子先挑好要試的位置：近的全部、遠的抽一些，由近到遠交錯
  const cache = new Map(), views = (x, z) => { const k = Math.floor(x / 8) + ',' + Math.floor(z / 8); let L = cache.get(k); if (L) return L; const cx = (Math.floor(x / 8) + 0.5) * 8, cz = (Math.floor(z / 8) + 0.5) * 8, a = []; for (let i = 0; i < nE; i++) { const r = Math.hypot(E[i * 3] - cx, E[i * 3 + 2] - cz); if (r > 130) continue; const p = r < 17 ? 1 : Math.max(0.08, 17 * 17 / (r * r)); if (RAND() < p) a.push([RAND(), i]); } a.sort((p, q) => p[0] - q[0]); L = Int32Array.from(a.slice(0, NR).map(p => p[1])); cache.set(k, L); return L; };
  parentPort.on('message', m => { const ctr = new Int32Array(m.ctr), n = C.length / 9; for (;;) { const s = Atomics.add(ctr, 0, 256); if (s >= n) break;
    for (let i = s; i < Math.min(n, s + 256); i++) { const o = i * 9, two = d.F[i], ax = C[o], ay = C[o + 1], az = C[o + 2], ux = C[o + 3] - ax, uy = C[o + 4] - ay, uz = C[o + 5] - az, vx = C[o + 6] - ax, vy = C[o + 7] - ay, vz = C[o + 8] - az; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue; nx /= l; ny /= l; nz /= l;
      const L = views(ax + (ux + vx) / 3, az + (uz + vz) / 3), big = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) > 1.2; let hit = 0, h = i % 13;
      for (let j = 0; j < L.length && !hit; j++) { const e = L[j] * 3; let s1 = RAND(), t1 = RAND(); if (!big && (j & 3) === 0) s1 = t1 = 1 / 3; if (s1 + t1 > 1) { s1 = 1 - s1; t1 = 1 - t1; } const px = ax + ux * s1 + vx * t1, py = ay + uy * s1 + vy * t1, pz = az + uz * s1 + vz * t1, dx = E[e] - px, dy = E[e + 1] - py, dz = E[e + 2] - pz, f = dx * nx + dy * ny + dz * nz; if (f <= 0 && !two) continue; const r = Math.hypot(dx, dy, dz) || 1, sg = f > 0 ? 0.004 : -0.004;
        /* 從鏡頭往三角形打，正反面才會對 */ if (!blocked(S, E[e], E[e + 1], E[e + 2], (px + nx * sg - E[e]) / r, (py + ny * sg - E[e + 1]) / r, (pz + nz * sg - E[e + 2]) / r, r - 0.006)) hit = 1; }
      d.O[i] = hit; } } parentPort.postMessage(1); });
}
/* K 零件庫、FL 腳踩的高度圖、small 會在遠處消失的小零件；回傳 { tri: 每個三角形、inst: 每個小物件、zone: 適用的範圍 } */
async function seen(K, FL, small, log) {
  const t0 = Date.now(), { buildBVH } = require('./light'), nT = K.t.length / 3, P = K.p, TV = []; for (let i = 0; i < nT; i++) { if ((K.tc[i] !== 0 && K.tc[i] !== 8) || small[i] || K.matL[K.l[K.t[i * 3]]].atlas) continue; for (let v = 0; v < 3; v++) { const a = K.t[i * 3 + v] * 3; TV.push(P[a], P[a + 1], P[a + 2]); } }
  const bvh = buildBVH(Float32Array.from(TV)), sh = a => { const s = new a.constructor(new SharedArrayBuffer(a.byteLength)); s.set(a); return s; };
  // 站得到的格子（1 公尺一格）
  const w = Math.ceil(FL.w * FL.d), h = Math.ceil(FL.h * FL.d), st = Math.round(1 / FL.d), Y = new Float32Array(w * h).fill(-9), pip = (p, x, z) => { let c = false; for (let q = 0, k = p.length - 1; q < p.length; k = q++) if ((p[q][1] > z) !== (p[k][1] > z) && x < (p[k][0] - p[q][0]) * (z - p[q][1]) / (p[k][1] - p[q][1]) + p[q][0]) c = !c; return c; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let b = 0; b < st; b++) for (let a = 0; a < st; a++) { const X = i * st + a, Z = j * st + b; if (X < FL.w && Z < FL.h) { const v = FL.O[Z * FL.w + X]; if (v) Y[j * w + i] = Math.max(Y[j * w + i], (v - 1) / 100); } }
  /* 只算街上：從 K.street.from 開始往旁邊走，牆擋住就停，不超出 K.street.box（屋後的田、巷子底不算，鏡頭到那裡時全畫） */
  if (K.street) { const [a0, b0, a1, b1] = K.street.box, ok = new Uint8Array(w * h), q = K.street.from.map(p => Math.floor(p[1] - FL.z0) * w + Math.floor(p[0] - FL.x0)), bl = k => { const x = FL.x0 + k % w + 0.5, z = FL.z0 + Math.floor(k / w) + 0.5; return Y[k] < -5 || x < a0 || x > a1 || z < b0 || z > b1 || K.solids.some(s => s.h > 1.8 && (s.y0 || 0) < 1.5 && pip(s.p, x, z)); }; while (q.length) { const k = q.pop(); if (k < 0 || k >= w * h || ok[k] || bl(k)) continue; ok[k] = 1; q.push(k + 1, k - 1, k + w, k - w); } for (let k = 0; k < w * h; k++) if (!ok[k]) Y[k] = -9; if (process.env.SEEN_MAP) for (let j = 0; j < h; j++) { let s = ''; for (let i = 0; i < w; i += 1) s += ok[j * w + i] ? '#' : '.'; if (s.includes('#')) console.log(String(Math.round(FL.z0 + j)).padStart(4) + ' ' + s.slice(Math.max(0, Math.floor(a0 - FL.x0)), Math.ceil(a1 - FL.x0))); } }
  const E = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (Y[j * w + i] < -5) continue; const y = Y[j * w + i]; HT.forEach((q, k) => { const x = FL.x0 + i + 0.15 + 0.7 * ((i * 0.61803 + k * 0.37 + j * 0.271) % 1), z = FL.z0 + j + 0.15 + 0.7 * ((j * 0.7548 + k * 0.57 + i * 0.137) % 1); E.push(x, y + q, z); }); }
  // 要問的三角形：固定的模型，加上每個小物件挑 40 個面和外框
  const C = [], F = [], own = []; for (let i = 0; i < nT; i++) { if (K.tc[i] === 6) continue; for (let v = 0; v < 3; v++) { const a = K.t[i * 3 + v] * 3; C.push(P[a], P[a + 1], P[a + 2]); } F.push(K.tc[i] === 2 ? 1 : 0); own.push(i); }
  const n0 = own.length; K.inst.forEach((q, qi) => { const D = K.defs[q.k], n = D.t.length / 3, m = q.m, g = Math.max(1, n / 40); for (let u = 0; u < n; u += g) { const i = Math.floor(u); for (let v = 0; v < 3; v++) { const a = D.t[i * 3 + v] * 3, x = D.p[a], y = D.p[a + 1], z = D.p[a + 2]; C.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]); } F.push(1); own.push(qi); } });
  const O = new Uint8Array(new SharedArrayBuffer(F.length)), d = { B: sh(bvh.B), A: sh(bvh.A), T: sh(bvh.T), E: sh(Float32Array.from(E)), C: sh(Float32Array.from(C)), F: sh(Uint8Array.from(F)), O }, th = Math.max(2, Math.min(+process.env.KIT_TH || 8, os.cpus().length - 3)), ctr = new SharedArrayBuffer(4);
  await Promise.all(Array.from({ length: th }, () => new Promise((r, n) => { const k = new Worker(__filename, { workerData: { seen: 1, d } }); k.once('error', n); k.once('message', () => k.terminate().then(r)); k.postMessage({ ctr }); })));
  const tri = new Uint8Array(nT), inst = new Uint8Array(K.inst.length); for (let i = 0; i < F.length; i++) if (O[i]) { if (i < n0) tri[own[i]] = 1; else inst[own[i]] = 1; }
  for (const skip of [9, 8]) { // 細緻版、簡單版各打一輪
    const id = [], V = []; for (let i = 0; i < nT; i++) { const c = K.tc[i]; if (c === 6 || c === 2 || c === 7 || c === skip) continue; id.push(i); for (let v = 0; v < 3; v++) { const a = K.t[i * 3 + v] * 3; V.push(P[a], P[a + 1], P[a + 2]); } }
    const b2 = buildBVH(Float32Array.from(V)), O2 = new Uint8Array(new SharedArrayBuffer(id.length)), c2 = new SharedArrayBuffer(4), d2 = { B: sh(b2.B), A: sh(b2.A), T: sh(b2.T), id: sh(b2.id), E: d.E, O: O2, N: 5000 };
    await Promise.all(Array.from({ length: th }, () => new Promise((r, n) => { const k = new Worker(__filename, { workerData: { fwd: 1, d: d2 } }); k.once('error', n); k.once('message', () => k.terminate().then(r)); k.postMessage({ ctr: c2 }); }))); let m = 0; for (let i = 0; i < id.length; i++) if (O2[i] && !tri[id[i]]) { tri[id[i]] = 1; m++; } log('往外打又找到 ' + m + ' 個');
  }
  // 貼著看得到的、方向差不多的，也算看得到
  const N = new Float32Array(nT * 3), id = new Map(), key = a => Math.round(P[a * 3] * 200) + ',' + Math.round(P[a * 3 + 1] * 200) + ',' + Math.round(P[a * 3 + 2] * 200); for (let i = 0; i < nT; i++) { const [a, b, c] = [0, 1, 2].map(v => K.t[i * 3 + v] * 3), e = [0, 1, 2].map(k => P[b + k] - P[a + k]), f = [0, 1, 2].map(k => P[c + k] - P[a + k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] = n[k] / l; }
  for (const round of [1, 2]) { id.clear(); for (let i = 0; i < nT; i++) if (tri[i]) for (let v = 0; v < 3; v++) { const k = key(K.t[i * 3 + v]); let L = id.get(k); if (!L) id.set(k, L = []); if (L.length < 12) L.push(i); }
  const add = []; for (let i = 0; i < nT; i++) { if (tri[i] || K.tc[i] === 6) continue; for (let v = 0; v < 3; v++) { const L = id.get(key(K.t[i * 3 + v])); if (L && L.some(q => N[q * 3] * N[i * 3] + N[q * 3 + 1] * N[i * 3 + 1] + N[q * 3 + 2] * N[i * 3 + 2] > 0.3)) { add.push(i); break; } } } for (const i of add) tri[i] = 1; }
  // 適用範圍：站得到的格子（鏡頭剛好在裡面才用；再高就全畫）
  const Z = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (Y[i] > -5) Z[i] = 1 + Math.round(Y[i] * 100); let s = 0; for (const v of tri) s += v; log('在地上看得到的：三角形 ' + s + '／' + n0 + '、小物件 ' + inst.reduce((a, b) => a + b, 0) + '／' + inst.length + '；站的位置 ' + E.length / 3 + ' 個，' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒');
  return { tri, inst, zone: { x0: FL.x0, z0: FL.z0, w, h, top: HT[HT.length - 1] - 0.1, Z } };
}
module.exports = seen;
