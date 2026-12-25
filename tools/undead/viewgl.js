'use strict';
/* 怪物檢視工具的畫圖部分（view.js 用；自己寫程式要畫怪物也可以直接 require）。
   只用處理器畫，不開瀏覽器、不用顯示卡。材質照抄 js/beastmdl.js、js/undeadmdl.js 的公式，燈光照抄 js/render.js，
   所以這裡看到的顏色、亮度、法線方向跟遊戲裡一樣（「三角形正反面做反了，整塊會變暗」這種錯，也會照樣出現）。
   - readBin(檔)：讀 .bin → { head, n, pos 公尺, nor, uv, col, si, sw, tri, prop }
   - loadTex(檔, 是不是顏色)：讀 webp，做好縮小的各級；檔案不存在回傳 null
   - actor(網格, 貼圖 {col, nrm, em, det}, 外觀)：一隻要畫的東西；skin(actor, 骨頭矩陣) 變形
   - light(幾點)：遊戲裡那個時刻的太陽、天光、補光、曝光
   - fit(點, yaw, pitch, 視角, 寬, 高)：剛好把東西裝進畫面的鏡頭
   - draw(場景, 鏡頭, 寬, 高, 每點取幾×幾)：回傳 RGB
   座標：公尺，y 朝上，怪物面向 +z，+x 是牠的左邊。 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const hyp = Math.hypot, norm = v => { const l = hyp(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ---------- 讀寫圖檔（sharp）：先找環境變數 SHARP，再找這台電腦裝過的地方 ---------- */
let SH = null;
function sharp() {
  if (SH) return SH; const ad = process.env.APPDATA || '', tries = [process.env.SHARP, 'sharp', path.join(ad, 'npm/node_modules/clawdbot/node_modules/sharp'), path.join(ad, 'npm/node_modules/sharp')].filter(Boolean);
  for (const t of tries) { try { SH = require(t); break; } catch (e) { /* 換下一個地方找 */ } } if (!SH) throw new Error('找不到讀寫圖檔的 sharp，請先設環境變數 SHARP'); SH.concurrency(2); SH.cache(false); return SH;
}

/* ---------- 網格檔 ---------- */
const TY = { i16: Int16Array, i8: Int8Array, u16: Uint16Array, u8: Uint8Array, u32: Uint32Array, f32: Float32Array };
function readBin(file) {
  const b = fs.readFileSync(file), hn = b.readUInt32LE(0), head = JSON.parse(b.toString('utf8', 4, 4 + hn)), off = b.byteOffset + 4 + hn, A = {};
  for (const k in head.arr) { const [t, o, l] = head.arr[k], C = TY[t] || global[t]; A[k] = new C(b.buffer.slice(off + o, off + o + l * C.BYTES_PER_ELEMENT)); }
  if (head.rep) require('./rep.js').expand(head, A);
  const n = A.pos.length / 4, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), lo = head.lo, hi = head.hi;
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = (A.pos[i * 4 + k] + 32767) / 65534 * (hi[k] - lo[k]) + lo[k]; nor[i * 3 + k] = Math.max(-1, A.nor[i * 4 + k] / 127); } uv[i * 2] = A.uv[i * 2] / 65535; uv[i * 2 + 1] = A.uv[i * 2 + 1] / 65535; }
  const body = head.legs + head.core, st = head.stump || 0; return { file, head, id: head.id, n, pos, nor, uv, col: A.col, si: A.si, sw: A.sw, tri: Uint32Array.from(A.idx.subarray(0, body)), stump: st / 3, prop: head.prop ? Uint32Array.from(A.idx.subarray(body + st, body + st + head.prop)) : null, bytes: b.length, buf: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
}

/* ---------- 貼圖：各級縮小圖（顏色在線性空間平均，亮度才不會跑掉） ---------- */
const S2L = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const L2S = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) { const c = i / 4096; L2S[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
function mips(data, W, H, srgb) {
  const L = [{ w: W, h: H, d: data }]; let a = L[0];
  while (Math.min(a.w, a.h) > 4) {
    const w = a.w >> 1, h = a.h >> 1, d = new Uint8Array(w * h * 4), s = a.d, W4 = a.w * 4;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * 2 * W4, o = y * w * 4; x < w; x++, i += 8, o += 4) { const j = i + W4; if (srgb) { d[o] = L2S[(S2L[s[i]] + S2L[s[i + 4]] + S2L[s[j]] + S2L[s[j + 4]]) * 1024 + 0.5 | 0]; d[o + 1] = L2S[(S2L[s[i + 1]] + S2L[s[i + 5]] + S2L[s[j + 1]] + S2L[s[j + 5]]) * 1024 + 0.5 | 0]; d[o + 2] = L2S[(S2L[s[i + 2]] + S2L[s[i + 6]] + S2L[s[j + 2]] + S2L[s[j + 6]]) * 1024 + 0.5 | 0]; } else { d[o] = (s[i] + s[i + 4] + s[j] + s[j + 4] + 2) >> 2; d[o + 1] = (s[i + 1] + s[i + 5] + s[j + 1] + s[j + 5] + 2) >> 2; d[o + 2] = (s[i + 2] + s[i + 6] + s[j + 2] + s[j + 6] + 2) >> 2; } d[o + 3] = (s[i + 3] + s[i + 7] + s[j + 3] + s[j + 7] + 2) >> 2; }
    L.push(a = { w, h, d });
  }
  return { w: W, h: H, L };
}
async function loadTex(file, srgb) {
  if (!fs.existsSync(file)) return null; const { data, info } = await sharp()(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), T = mips(data, info.width, info.height, srgb); T.file = file; T.bytes = fs.statSync(file).size;
  if (srgb) { const g = 64, tw = info.width / g, th = info.height / g, m = T.minA = new Uint8Array(g * g).fill(255); T.g = g; for (let y = 0; y < info.height; y++) { const r = (y / th | 0) * g; for (let x = 0, i = y * info.width * 4 + 3; x < info.width; x++, i += 4) { const v = data[i]; if (v < 255) { const c = r + (x / tw | 0); if (v < m[c]) m[c] = v; } } } } // 每一小塊最透明的地方：決定哪些三角形要逐點檢查透明
  return T;
}

/* ---------- 一隻要畫的東西 ---------- */
function actor(mesh, tex, look, tri) {
  tri = tri || mesh.tri; const nt = tri.length / 3, a = { m: mesh, tri, nt, tex, P: new Float32Array(mesh.pos), N: new Float32Array(mesh.nor), SX: new Float32Array(mesh.n), SY: new Float32Array(mesh.n), IZ: new Float32Array(mesh.n), op: new Uint8Array(nt).fill(1), S: new Float32Array(nt * 20), stamp: new Uint32Array(nt), st: 0, base: 0, look: Object.assign({ skin: [1, 1, 1], cloth: null, emit: [1, 1, 1], glow: [0, 0, 0], fillK: 1, spec: 0x6a6660, det: null }, look || {}) };
  const c = tex.col; if (c) { const g = c.g, uv = mesh.uv; for (let t = 0; t < nt; t++) { let u0 = 1, u1 = 0, v0 = 1, v1 = 0; for (let k = 0; k < 3; k++) { const i = tri[t * 3 + k] * 2, u = uv[i], v = 1 - uv[i + 1]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; } const x1 = Math.min(g - 1, u1 * g | 0), y1 = Math.min(g - 1, v1 * g | 0); let m = 255; for (let y = Math.min(g - 1, v0 * g | 0); y <= y1 && m > 107; y++) for (let x = Math.min(g - 1, u0 * g | 0); x <= x1; x++) if (c.minA[y * g + x] < m) m = c.minA[y * g + x]; if (m <= 107) a.op[t] = 0; } }
  return a;
}
/* 照骨頭的矩陣（4×4、欄優先，跟 Rig.skin 給的一樣）把網格變形 */
function skin(a, M, noN) {
  const m = a.m, pos = m.pos, nor = m.nor, si = m.si, sw = m.sw, P = a.P, N = a.N;
  for (let i = 0, n = m.n; i < n; i++) {
    const p = i * 3, q = i * 4, x = pos[p], y = pos[p + 1], z = pos[p + 2], u = nor[p], v = nor[p + 1], w = nor[p + 2]; let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0;
    for (let k = 0; k < 4; k++) { const g = sw[q + k] / 255; if (g === 0) continue; const o = si[q + k] * 16, a0 = M[o], a1 = M[o + 1], a2 = M[o + 2], b0 = M[o + 4], b1 = M[o + 5], b2 = M[o + 6], c0 = M[o + 8], c1 = M[o + 9], c2 = M[o + 10]; X += g * (a0 * x + b0 * y + c0 * z + M[o + 12]); Y += g * (a1 * x + b1 * y + c1 * z + M[o + 13]); Z += g * (a2 * x + b2 * y + c2 * z + M[o + 14]); if (!noN) { U += g * (a0 * u + b0 * v + c0 * w); V += g * (a1 * u + b1 * v + c1 * w); W += g * (a2 * u + b2 * v + c2 * w); } }
    P[p] = X; P[p + 1] = Y; P[p + 2] = Z; if (!noN) { const l = 1 / (Math.sqrt(U * U + V * V + W * W) || 1); N[p] = U * l; N[p + 1] = V * l; N[p + 2] = W * l; }
  }
  return a;
}

/* ---------- 燈光（js/render.js）：h＝幾點；晚上多一盞跟著玩家的暖光（路燈） ---------- */
function light(h) {
  const sa = (h - 6) / 12 * Math.PI, el = Math.sin(sa), day = clamp(el * 2.5 + 0.25, 0, 1), hex = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255], mix = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
  const zen = mix(hex(0x03050c), hex(0x2f74cc), day), hor = mix(hex(0x1a2138), hex(0xb4d6f0), day), hi = 0.3 + day * 0.58, si = Math.max(0.16, day * 1.9), sc = mix(hex(0x93a9ff), [1, 1, 1], day);
  return { day, sun: norm([Math.cos(sa) * 90, Math.max(0.25, Math.abs(el)) * 150, 70]), sunC: sc.map(x => x * si), sky: mix(zen, [1, 1, 1], 0.55).map(x => x * hi), gnd: mix(hex(0x4a4640), hor, 0.25).map(x => x * hi), fill: [0.2, 0.23, 0.27].map(x => x * (0.3 + 0.7 * (1 - day))), lift: 1 - 0.22 * (1 - day), exp: lerp(1.18, 1, day), lamp: day < 0.5 ? { c: hex(0xffd9a0).map(x => x * 1.5), far: 34, p: [0, 5, 8] } : null, bgT: day > 0.5 ? [0.36, 0.42, 0.48] : [0.012, 0.016, 0.03], bgB: day > 0.5 ? [0.62, 0.67, 0.71] : [0.035, 0.045, 0.075] };
}
/* 把水平方向的燈一起轉（鏡頭繞著怪物轉時，光也跟著轉，每個角度都照得到） */
const turnLight = (L, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw), r = v => [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]]; return Object.assign({}, L, { sun: r(L.sun), lamp: L.lamp && Object.assign({}, L.lamp, { p: r(L.lamp.p) }) }); };

/* ---------- 鏡頭：yaw 0＝在正前方看牠的臉、90＝看牠的左邊、180＝背後；pitch 正的＝從上往下看 ---------- */
function camera(eye, yaw, pit, fov) { const cp = Math.cos(pit), f = [-Math.sin(yaw) * cp, -Math.sin(pit), -Math.cos(yaw) * cp], r = [Math.cos(yaw), 0, -Math.sin(yaw)], u = cross(r, f); return { eye, f, r, u, fov, yaw, pit }; }
/* 剛好裝下所有的點（pts：xyz 一組；step 每隔幾點取一點） */
function fit(pts, yaw, pit, fov, W, H, margin, step) {
  const c = camera([0, 0, 0], yaw, pit, fov), t = Math.tan(fov / 2), k = 1 - (margin === undefined ? 0.06 : margin) * 2, ax = t * W / H * k, ay = t * k, { r, u, f } = c; let R = -1e9, L = -1e9, U = -1e9, D = -1e9, zn = 1e9;
  for (let i = 0, st = (step || 1) * 3; i + 2 < pts.length; i += st) { const a = pts[i], b = pts[i + 1], d = pts[i + 2], x = a * r[0] + b * r[1] + d * r[2], y = a * u[0] + b * u[1] + d * u[2], z = a * f[0] + b * f[1] + d * f[2]; if (z < zn) zn = z; if (x - ax * z > R) R = x - ax * z; if (-x - ax * z > L) L = -x - ax * z; if (y - ay * z > U) U = y - ay * z; if (-y - ay * z > D) D = -y - ay * z; }
  const cz = Math.min(-(R + L) / (2 * ax), -(U + D) / (2 * ay), zn - 0.3), cx = (R - L) / 2, cy = (U - D) / 2; c.eye = [0, 1, 2].map(i => r[i] * cx + u[i] * cy + f[i] * cz); if (c.eye[1] < 0.35) c.eye[1] = 0.35; return c; // 鏡頭不可以鑽到地底下
}

/* ---------- 三角形 → 每一點看到哪一塊（zb 存 1/距離，越大越近） ---------- */
function raster(a, SX, SY, IZ, W, H, zb, ib, base) {
  const T = a.tri, uv = a.m.uv, op = a.op, tx = a.tex.col, tl = tx && tx.L[Math.min(1, tx.L.length - 1)];
  for (let t = 0, n = a.nt; t < n; t++) {
    const ia = T[t * 3], ib2 = T[t * 3 + 1], ic = T[t * 3 + 2], za = IZ[ia], zv = IZ[ib2], zc = IZ[ic]; if (!(za > 0 && zv > 0 && zc > 0)) continue;
    const ax = SX[ia], ay = SY[ia], bx = SX[ib2], by = SY[ib2], cx = SX[ic], cy = SY[ic]; let x0 = Math.ceil(Math.min(ax, bx, cx) - 0.5), x1 = Math.floor(Math.max(ax, bx, cx) - 0.5), y0 = Math.ceil(Math.min(ay, by, cy) - 0.5), y1 = Math.floor(Math.max(ay, by, cy) - 0.5);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= W) x1 = W - 1; if (y1 >= H) y1 = H - 1; if (x0 > x1 || y0 > y1) continue; const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (ar === 0) continue;
    const inv = 1 / ar, A0 = (by - cy) * inv, B0 = (cx - bx) * inv, C0 = (bx * cy - by * cx) * inv, A1 = (cy - ay) * inv, B1 = (ax - cx) * inv, C1 = (cx * ay - cy * ax) * inv, zac = za - zc, zbc = zv - zc, solid = op[t];
    for (let y = y0; y <= y1; y++) {
      let w0 = A0 * (x0 + 0.5) + B0 * (y + 0.5) + C0, w1 = A1 * (x0 + 0.5) + B1 * (y + 0.5) + C1, i = y * W + x0;
      for (let x = x0; x <= x1; x++, i++, w0 += A0, w1 += A1) {
        if (w0 < 0 || w1 < 0 || w0 + w1 > 1) continue; const iz = zc + w0 * zac + w1 * zbc; if (iz <= zb[i]) continue;
        if (!solid) { const l0 = w0 * za / iz, l1 = w1 * zv / iz, l2 = 1 - l0 - l1, u = (l0 * uv[ia * 2] + l1 * uv[ib2 * 2] + l2 * uv[ic * 2]) * tl.w - 0.5, v = (1 - l0 * uv[ia * 2 + 1] - l1 * uv[ib2 * 2 + 1] - l2 * uv[ic * 2 + 1]) * tl.h - 0.5, uf = Math.floor(u), vf = Math.floor(v), fu = u - uf, fv = v - vf, xa = uf < 0 ? 0 : uf >= tl.w ? tl.w - 1 : uf, xb = uf + 1 >= tl.w ? tl.w - 1 : uf + 1, ya = (vf < 0 ? 0 : vf >= tl.h ? tl.h - 1 : vf) * tl.w, yb = (vf + 1 >= tl.h ? tl.h - 1 : vf + 1) * tl.w, d = tl.d; if ((d[(ya + xa) * 4 + 3] * (1 - fu) + d[(ya + xb) * 4 + 3] * fu) * (1 - fv) + (d[(yb + xa) * 4 + 3] * (1 - fu) + d[(yb + xb) * 4 + 3] * fu) * fv < 107) continue; }
        zb[i] = iz; ib[i] = base + t;
      }
    }
  }
}

/* ---------- 地上的影子：沿著陽光把網格壓到地面上，記下哪裡被擋住 ---------- */
let MZ = null, MI = null;
function shadow(actors, sun, size) {
  const kx = sun[0] / sun[1], kz = sun[2] / sun[1]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const a of actors) { const P = a.P; for (let i = 0; i < P.length; i += 3) { const y = Math.max(0, P[i + 1]), x = P[i] - y * kx, z = P[i + 2] - y * kz; a.SX[i / 3] = x; a.SY[i / 3] = z; a.IZ[i / 3] = 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } }
  const k = (size - 12) / Math.max(x1 - x0, z1 - z0, 0.5), n = size * size; if (!MZ || MZ.length !== n) { MZ = new Float32Array(n); MI = new Int32Array(n); } MZ.fill(0); MI.fill(-1); for (const a of actors) { for (let i = 0; i < a.m.n; i++) { a.SX[i] = (a.SX[i] - x0) * k + 6; a.SY[i] = (a.SY[i] - z0) * k + 6; } raster(a, a.SX, a.SY, a.IZ, size, size, MZ, MI, 0); }
  let c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = MI[i] >= 0 ? 1 : 0; const r = Math.max(1, Math.min(4, Math.round(k * 0.035)));
  for (const [s, m] of [[1, size], [size, 1], [1, size], [size, 1]]) { const d = new Float32Array(n); for (let q = 0; q < size; q++) { let sum = 0; const o = q * m; for (let j = -r; j < size; j++) { if (j + r < size) sum += c[o + (j + r) * s]; if (j - r - 1 >= 0) sum -= c[o + (j - r - 1) * s]; if (j >= 0) d[o + j * s] = sum / (2 * r + 1); } } c = d; } // 邊緣柔一點
  return { c, k, x0: x0 - 6 / k, z0: z0 - 6 / k, size };
}

/* ---------- 畫一張 ----------
   scene：{ actors, L 燈光, ground 是否畫地面, grid 格線, blobs 腳下暗影 [{x,z,w,l,yaw,o,box}], glows 照在地上的光 [{x,z,s 直徑,c,o}], marks 地上的圈 [{x,z,r,c,o}], cx,cz 中心, fog 離中心多遠淡掉, shadow } */
let ZB = null, IB = null, CB = null;
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function draw(scene, cam, W0, H0, ss) {
  ss = ss || 2; const W = W0 * ss, H = H0 * ss, N = W * H; if (!ZB || ZB.length < N) { ZB = new Float32Array(N); IB = new Int32Array(N); CB = new Uint8Array(N * 3); } const zb = ZB.subarray(0, N), ib = IB.subarray(0, N), out = CB; zb.fill(0); ib.fill(-1);
  const F = H / 2 / Math.tan(cam.fov / 2), L = scene.L; if (scene.ground !== false && !scene.shadow && L.day > 0.1 && scene.actors.length) scene.shadow = shadow(scene.actors, L.sun, 1024); let base = 0;
  for (const a of scene.actors) { project(a, cam, W, H, F); a.base = base; a.st++; raster(a, a.SX, a.SY, a.IZ, W, H, zb, ib, base); base += a.nt; }
  for (const g of scene.glows || []) g.d = tone(g.c, L.exp / 0.6);
  for (let y = 0; y < H; y++) band(scene, cam, W, H, ss, y, ib, out); // 一次畫一列：寫成一個大迴圈的話，V8 每畫完一列就會退回慢速模式
  if (scene.halos && scene.halos.length) halos(scene, cam, W, H, F, zb, out, L.exp / 0.6);
  if (ss === 1) return Buffer.from(out.subarray(0, N * 3)); const img = Buffer.allocUnsafe(W0 * H0 * 3); for (let y = 0; y < H0; y++) down(out, img, W0, y, ss); return img;
}
/* 光暈、火舌：疊加的貼片，被身體擋住的地方看不到。scene.halos＝js/giants/<種類>.js 的 halos(r) 給的清單，scene.haloTex(k, u, v) → [紅, 綠, 藍]；沒有就不畫 */
function halos(scene, cam, W, H, F, zb, out, EX) {
  const [ex, ey, ez] = cam.eye, [fx, fy, fz] = cam.f, [rx, ry, rz] = cam.r, [ux, uy, uz] = cam.u, P = (x, y, z) => { x -= ex; y -= ey; z -= ez; const Z = x * fx + y * fy + z * fz; return [W / 2 + (x * rx + y * ry + z * rz) / Z * F, H / 2 - (x * ux + y * uy + z * uz) / Z * F, Z]; }, TM = scene.haloTex.n || 48 /* haloTex.n（可不寫）：光暈圖幾格寬，寫 160 以上近看才不會一格一格 */, TX = [0, 1].map(k => { const M = TM, a = new Float32Array(M * M * 3); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const q = scene.haloTex(k, (i + 0.5) / M, (j + 0.5) / M); for (let c = 0; c < 3; c++) a[(j * M + i) * 3 + c] = q[c]; } return a; });
  for (const h of scene.halos) {
    /* 可不寫：h.a [紅, 綠, 藍] 0～255＝蓋上去的顏色（灰塵、粉末，不是發光）；h.p 往鏡頭靠多少（預設 0.42 公尺） */
    let hf = 1; if (h.f) { const x = ex - h.x, y = ey - h.y, z = ez - h.z; hf = smooth(0.1, 0.8, (x * h.f[0] + y * h.f[1] + z * h.f[2]) / (Math.hypot(x, y, z) || 1)); } /* h.f（可不寫）：光朝哪個方向，從旁邊和後面看會淡掉 */
    const o = h.p === undefined ? h.k ? 0 : 0.42 : h.p, c = P(h.x - fx * o, h.y - fy * o, h.z - fz * o); if (c[2] < 0.1) continue; const d = tone([(h.c >> 16 & 255) / 255, (h.c >> 8 & 255) / 255, (h.c & 255) / 255], EX), w = h.s * F / c[2], t = h.k ? P(h.x + h.ux - fx * o, h.y + h.uy - fy * o, h.z + h.uz - fz * o) : [c[0], c[1] - w, c[2]], b = h.k ? c : [c[0], c[1] + w, c[2]], ax = t[0] - b[0], ay = t[1] - b[1], L2 = ax * ax + ay * ay || 1, l = Math.sqrt(L2), T = TX[h.k ? 1 : 0], x0 = Math.max(0, Math.min(t[0], b[0]) - w | 0), x1 = Math.min(W - 1, Math.max(t[0], b[0]) + w | 0), y0 = Math.max(0, Math.min(t[1], b[1]) - w | 0), y1 = Math.min(H - 1, Math.max(t[1], b[1]) + w | 0);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5 - b[0], py = y + 0.5 - b[1], v = (px * ax + py * ay) / L2, u = (px * -ay + py * ax) / l / w * 0.5 + 0.5; if (v <= 0 || v >= 1 || u <= 0 || u >= 1) continue; const i = y * W + x; if (hf <= 0) continue; if (zb[i] > 1 / (c[2] + (t[2] - c[2]) * v)) continue; const q = ((v * TM | 0) * TM + (u * TM | 0)) * 3, j = i * 3; if (h.a) { const w1 = Math.min(1, T[q] * h.o * hf); for (let k = 0; k < 3; k++) out[j + k] += (h.a[k] - out[j + k]) * w1; continue; } for (let k = 0; k < 3; k++) out[j + k] = Math.min(255, out[j + k] + d[k] * T[q + k] * h.o * hf); }
  }
}
/* 一個顏色經過電影色調之後在螢幕上是多少（0～255） */
function tone(c, EX) { const R = c[0] * EX, G = c[1] * EX, B = c[2] * EX, f = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081), a = f(0.59719 * R + 0.35458 * G + 0.04823 * B), b = f(0.076 * R + 0.90834 * G + 0.01566 * B), d = f(0.0284 * R + 0.13383 * G + 0.83777 * B); return [1.60475 * a - 0.53108 * b - 0.07367 * d, -0.10208 * a + 1.10813 * b - 0.00605 * d, -0.00327 * a - 0.07276 * b + 1.07602 * d].map(z => L2S[clamp(z, 0, 1) * 4096 | 0]); }
function project(a, cam, W, H, F) { const P = a.P, SX = a.SX, SY = a.SY, IZ = a.IZ, n = a.m.n, [ex, ey, ez] = cam.eye, [fx, fy, fz] = cam.f, [rx, ry, rz] = cam.r, [ux, uy, uz] = cam.u; for (let i = 0, j = 0; j < n; i += 3, j++) { const x = P[i] - ex, y = P[i + 1] - ey, z = P[i + 2] - ez, Z = x * fx + y * fy + z * fz, q = Z > 0.05 ? 1 / Z : 0; IZ[j] = q; SX[j] = W / 2 + (x * rx + y * ry + z * rz) * q * F; SY[j] = H / 2 - (x * ux + y * uy + z * uz) * q * F; } }
function down(out, img, W0, y, ss) { const W = W0 * ss, n2 = ss * ss, hf = n2 >> 1; for (let x = 0; x < W0; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < ss; j++) for (let q = 0, o = ((y * ss + j) * W + x * ss) * 3; q < ss; q++, o += 3) { r += out[o]; g += out[o + 1]; b += out[o + 2]; } const o = (y * W0 + x) * 3; img[o] = (r + hf) / n2 | 0; img[o + 1] = (g + hf) / n2 | 0; img[o + 2] = (b + hf) / n2 | 0; } }
/* 第 y 列的每一個點：算顏色 */
function band(scene, cam, W, H, ss, y, ib, out) {
  const F = H / 2 / Math.tan(cam.fov / 2), [ex, ey, ez] = cam.eye, [fx, fy, fz] = cam.f, [rx, ry, rz] = cam.r, [ux, uy, uz] = cam.u, L = scene.L;
  const [sx, sy, sz] = L.sun, [sr, sg, sb] = L.sunC, [kr, kg, kb] = L.sky, [gr, gg, gb] = L.gnd, [f0, f1, f2] = L.fill, lamp = L.lamp, pt = scene.pt /* 動作裡的 st.pt（可不寫）：一瞬間的強光 { x, y, z, c [紅, 綠, 藍], far } */, [lx, ly, lz] = lamp ? lamp.p : [0, 0, 0], [l0r, l0g, l0b] = lamp ? lamp.c : [0, 0, 0], EX = L.exp / 0.6, EQ = 623 * ss / F; // EQ：換算成遊戲裡（720p、視角 60 度）看起來一樣大時的距離
  const G = scene.ground !== false, sh = scene.shadow, blobs = scene.blobs || [], glows = scene.glows || [], marks = scene.marks || [], fog = scene.fog || 60, gc = scene.groundC || [0.058, 0.058, 0.062], grid = scene.grid !== false, pix = 1 / F;
  let a = null, S = null, uv = null, NN = null, PP = null, T = null, col = null, cT = null, nT = null, eT = null, dT = null, d0 = 0, d1 = 0, d2 = 0, k0 = 1, k1 = 1, k2 = 1, c0 = 1, c1 = 1, c2 = 1, cloth = false, q0 = 0, q1 = 0, q2 = 0, g0 = 0, g1 = 0, g2 = 0, FK = 1, NK = 1.15, lift = 1, p0 = 0, p1 = 0, p2 = 0, lo = 0, hi = -1;
  for (let x = 0, i = y * W; x < W; x++, i++) {
    const id = ib[i], vx = (x + 0.5 - W / 2) * pix, vy = (H / 2 - y - 0.5) * pix, dx = fx + rx * vx + ux * vy, dy = fy + ry * vx + uy * vy, dz = fz + rz * vx + uz * vy; let R = 0, Gg = 0, B = 0, dk = 1, aR = 0, aG = 0, aB = 0; // dk 腳底暗影、a* 地上的光：跟遊戲一樣，最後才疊到畫面顏色上
    if (id >= 0) {
      if (id < lo || id >= hi) { for (const o of scene.actors) if (id >= o.base && id < o.base + o.nt) { a = o; break; } lo = a.base; hi = a.base + a.nt; S = a.S; uv = a.m.uv; NN = a.N; PP = a.P; T = a.tri; col = a.m.col; cT = a.tex.col; nT = a.tex.nrm; eT = a.tex.em; const K = a.look; dT = K.det && a.tex.det; if (dT) [d0, d1, d2] = K.det; [k0, k1, k2] = K.skin; cloth = !!K.cloth; [c0, c1, c2] = K.cloth || K.skin; [q0, q1, q2] = K.emit; [g0, g1, g2] = K.glow; FK = K.fillK; NK = 1.15 * (K.nk || 1); lift = FK > 0.5 ? L.lift : 1; p0 = (K.spec >> 16 & 255) / 255; p1 = (K.spec >> 8 & 255) / 255; p2 = (K.spec & 255) / 255; }
      const t = id - lo, s = t * 20, ia = T[t * 3], ic = T[t * 3 + 1], ie = T[t * 3 + 2];
      if (a.stamp[t] !== a.st) { // 這塊三角形第一次用到：先算好內插用的係數、貼圖方向、用哪一級貼圖
        a.stamp[t] = a.st; const SX = a.SX, SY = a.SY, ax = SX[ia], ay = SY[ia], bx = SX[ic], by = SY[ic], cx = SX[ie], cy = SY[ie], ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), inv = 1 / ar; S[s] = (by - cy) * inv; S[s + 1] = (cx - bx) * inv; S[s + 2] = (bx * cy - by * cx) * inv; S[s + 3] = (cy - ay) * inv; S[s + 4] = (ax - cx) * inv; S[s + 5] = (cx * ay - cy * ax) * inv;
        const A = ia * 3, Bq = ic * 3, C = ie * 3, e1x = PP[Bq] - PP[A], e1y = PP[Bq + 1] - PP[A + 1], e1z = PP[Bq + 2] - PP[A + 2], e2x = PP[C] - PP[A], e2y = PP[C + 1] - PP[A + 1], e2z = PP[C + 2] - PP[A + 2], u1 = uv[ic * 2] - uv[ia * 2], v1 = uv[ic * 2 + 1] - uv[ia * 2 + 1], u2 = uv[ie * 2] - uv[ia * 2], v2 = uv[ie * 2 + 1] - uv[ia * 2 + 1];
        S[s + 6] = e2x * u1 - e1x * u2; S[s + 7] = e2y * u1 - e1y * u2; S[s + 8] = e2z * u1 - e1z * u2; S[s + 9] = e2x * v1 - e1x * v2; S[s + 10] = e2y * v1 - e1y * v2; S[s + 11] = e2z * v1 - e1z * v2; S[s + 12] = ar < 0 ? 1 : -1; // 螢幕 y 朝下：面積是負的＝正面
        const ta = Math.abs(u1 * v2 - u2 * v1) / Math.max(1e-6, Math.abs(ar)), lv = (X, k) => X ? clamp(Math.round(0.5 * Math.log2(Math.max(1e-9, ta * k * X.w * X.h)) - 0.15), 0, X.L.length - 1) : 0; S[s + 13] = lv(cT, 1); S[s + 14] = lv(nT, 1); S[s + 15] = lv(eT, 1); S[s + 16] = lv(dT, d0 * d0);
      }
      const px = x + 0.5, py = y + 0.5, w0 = S[s] * px + S[s + 1] * py + S[s + 2], w1 = S[s + 3] * px + S[s + 4] * py + S[s + 5], IZ = a.IZ; let l0 = w0 * IZ[ia], l1 = w1 * IZ[ic], l2 = (1 - w0 - w1) * IZ[ie]; const Z = 1 / (l0 + l1 + l2); l0 *= Z; l1 *= Z; l2 *= Z;
      const u = l0 * uv[ia * 2] + l1 * uv[ic * 2] + l2 * uv[ie * 2], v0 = l0 * uv[ia * 2 + 1] + l1 * uv[ic * 2 + 1] + l2 * uv[ie * 2 + 1], v = 1 - v0;
      // 顏色貼圖
      let tr = 0.6, tg = 0.6, tb = 0.6; if (cT) { const m = cT.L[S[s + 13] | 0], d = m.d, U = u * m.w - 0.5, V = v * m.h - 0.5; let xa = Math.floor(U) | 0, ya = Math.floor(V) | 0; const fu = U - xa, fv = V - ya; let xb = xa + 1, yb = ya + 1; if (xa < 0) xa = 0; if (ya < 0) ya = 0; if (xb >= m.w) { xb = m.w - 1; if (xa > xb) xa = xb; } if (yb >= m.h) { yb = m.h - 1; if (ya > yb) ya = yb; } const i0 = (ya * m.w + xa) * 4, i1 = (ya * m.w + xb) * 4, i2 = (yb * m.w + xa) * 4, i3 = (yb * m.w + xb) * 4, h0 = (1 - fu) * (1 - fv), h1 = fu * (1 - fv), h2 = (1 - fu) * fv, h3 = fu * fv; tr = S2L[d[i0]] * h0 + S2L[d[i1]] * h1 + S2L[d[i2]] * h2 + S2L[d[i3]] * h3; tg = S2L[d[i0 + 1]] * h0 + S2L[d[i1 + 1]] * h1 + S2L[d[i2 + 1]] * h2 + S2L[d[i3 + 1]] * h3; tb = S2L[d[i0 + 2]] * h0 + S2L[d[i1 + 2]] * h1 + S2L[d[i2 + 2]] * h2 + S2L[d[i3 + 2]] * h3; }
      // 頂點顏色（暗部、染色；第四個值是發光多少）
      const ca = ia * 4, cb = ic * 4, cc = ie * 4, va = (l0 * col[ca + 3] + l1 * col[cb + 3] + l2 * col[cc + 3]) / 255, cl = cloth && u > 0.5; let dr = tr * (l0 * col[ca] + l1 * col[cb] + l2 * col[cc]) / 255 * (cl ? c0 : k0), dg = tg * (l0 * col[ca + 1] + l1 * col[cb + 1] + l2 * col[cc + 1]) / 255 * (cl ? c1 : k1), db = tb * (l0 * col[ca + 2] + l1 * col[cb + 2] + l2 * col[cc + 2]) / 255 * (cl ? c2 : k2);
      // 近看的細紋（meta.det）：重複的小圖，離遠了淡掉
      let ex2 = 0, ey2 = 0; if (dT && !(a.look.det[3] > v0)) { const sto = a.look.det[4]; let dn = 1 - (sto ? smooth(18, 60, Z * EQ) : smooth(8, 26, Z * EQ)); if (sto && nT) { const m = nT.L[S[s + 14] | 0], d = m.d, U = u * m.w - 0.5, V = v * m.h - 0.5, xa = clamp(Math.floor(U), 0, m.w - 2) | 0, ya = clamp(Math.floor(V), 0, m.h - 2) | 0, fu = clamp(U - xa, 0, 1), fv = clamp(V - ya, 0, 1), i0 = (ya * m.w + xa) * 4 + 2, i2 = i0 + m.w * 4; dn *= 1 - smooth(0.2, 0.31, ((d[i0] * (1 - fu) + d[i0 + 4] * fu) * (1 - fv) + (d[i2] * (1 - fu) + d[i2 + 4] * fu) * fv) / 255); } /* 磨石子：亮的地方不加石粒 */ if (dn > 0.01) { const m = dT.L[S[s + 16] | 0], d = m.d, w = m.w; let U = u * d0, V = v0 * d0; U = (U - Math.floor(U)) * w - 0.5; V = (V - Math.floor(V)) * w - 0.5; const uf = Math.floor(U) | 0, vf = Math.floor(V) | 0, fu = U - uf, fv = V - vf, xa = (uf + w) % w, xb = (uf + 1) % w, ya = (vf + w) % w * w, yb = (vf + 1) % w * w, i0 = (ya + xa) * 4, i1 = (ya + xb) * 4, i2 = (yb + xa) * 4, i3 = (yb + xb) * 4, h0 = (1 - fu) * (1 - fv), h1 = fu * (1 - fv), h2 = (1 - fu) * fv, h3 = fu * fv, k = 1 + ((d[i0 + 2] * h0 + d[i1 + 2] * h1 + d[i2 + 2] * h2 + d[i3 + 2] * h3) / 255 - 0.5) * 2 * d2 * dn; dr *= k; dg *= k; db *= k; if (sto) { const q = ((d[i0 + 3] * h0 + d[i1 + 3] * h1 + d[i2 + 3] * h2 + d[i3 + 3] * h3) / 255 - 0.5) * dn / k; dr *= 1 + 0.5 * q; dg *= 1 - 0.04 * q; db *= 1 - 0.46 * q; } ex2 = ((d[i0] * h0 + d[i1] * h1 + d[i2] * h2 + d[i3] * h3) / 127.5 - 1) * d1 * dn; ey2 = ((d[i0 + 1] * h0 + d[i1 + 1] * h1 + d[i2 + 1] * h2 + d[i3 + 1] * h3) / 127.5 - 1) * d1 * dn; } }
      if (lift < 1) { const m = Math.min(2.4, Math.pow(Math.max(0.002, dr * 0.2126 + dg * 0.7152 + db * 0.0722), lift - 1)); dr *= m; dg *= m; db *= m; }
      // 法線貼圖（跟 three 的 perturbNormal2Arb 一樣）
      let nx = l0 * NN[ia * 3] + l1 * NN[ic * 3] + l2 * NN[ie * 3], ny = l0 * NN[ia * 3 + 1] + l1 * NN[ic * 3 + 1] + l2 * NN[ie * 3 + 1], nz = l0 * NN[ia * 3 + 2] + l1 * NN[ic * 3 + 2] + l2 * NN[ie * 3 + 2], nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), gl = 0.3; nx *= nl; ny *= nl; nz *= nl;
      if (nT) {
        const m = nT.L[S[s + 14] | 0], d = m.d, U = u * m.w - 0.5, V = v * m.h - 0.5; let xa = Math.floor(U) | 0, ya = Math.floor(V) | 0; const fu = U - xa, fv = V - ya; let xb = xa + 1, yb = ya + 1; if (xa < 0) xa = 0; if (ya < 0) ya = 0; if (xb >= m.w) { xb = m.w - 1; if (xa > xb) xa = xb; } if (yb >= m.h) { yb = m.h - 1; if (ya > yb) ya = yb; } const i0 = (ya * m.w + xa) * 4, i1 = (ya * m.w + xb) * 4, i2 = (yb * m.w + xa) * 4, i3 = (yb * m.w + xb) * 4, h0 = (1 - fu) * (1 - fv), h1 = fu * (1 - fv), h2 = (1 - fu) * fv, h3 = fu * fv;
        const mx = ((d[i0] * h0 + d[i1] * h1 + d[i2] * h2 + d[i3] * h3) / 127.5 - 1) * NK + ex2, my = ((d[i0 + 1] * h0 + d[i1 + 1] * h1 + d[i2 + 1] * h2 + d[i3 + 1] * h3) / 127.5 - 1) * NK + ey2, mz = Math.sqrt(Math.max(0.04, 1 - mx * mx - my * my)); gl = (d[i0 + 2] * h0 + d[i1 + 2] * h1 + d[i2 + 2] * h2 + d[i3 + 2] * h3) / 255;
        const ax = S[s + 6], ay = S[s + 7], az = S[s + 8], bx = S[s + 9], by = S[s + 10], bz = S[s + 11], tx = ay * nz - az * ny, ty = az * nx - ax * nz, tz = ax * ny - ay * nx, ox = by * nz - bz * ny, oy = bz * nx - bx * nz, oz = bx * ny - by * nx, dt = Math.max(tx * tx + ty * ty + tz * tz, ox * ox + oy * oy + oz * oz), sc = dt > 0 ? 1 / Math.sqrt(dt) : 0, mxs = mx * sc, mys = my * sc; const n0 = tx * mxs + ox * mys + nx * mz, n1 = ty * mxs + oy * mys + ny * mz, n2 = tz * mxs + oz * mys + nz * mz; nl = 1 / (Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1); nx = n0 * nl; ny = n1 * nl; nz = n2 * nl;
      }
      if (S[s + 12] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const il = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz), Vx = -dx * il, Vy = -dy * il, Vz = -dz * il, hk = ny * 0.5 + 0.5; let ir = gr + (kr - gr) * hk, ig = gg + (kg - gg) * hk, ibb = gb + (kb - gb) * hk, spr = 0, spg = 0, spb = 0; const ss2 = gl * gl * 1.5, shn = 9 + 61 * gl;
      let NL = nx * sx + ny * sy + nz * sz; if (NL > 0) { ir += sr * NL; ig += sg * NL; ibb += sb * NL; if (ss2 > 0.01) { const hx = sx + Vx, hy = sy + Vy, hz = sz + Vz, hl = 1 / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1), NH = (nx * hx + ny * hy + nz * hz) * hl, VH = (Vx * hx + Vy * hy + Vz * hz) * hl; if (NH > 0.5) { const fr = Math.pow(2, (-5.55473 * VH - 6.98316) * VH), D = NL * 0.25 * (shn * 0.5 + 1) * Math.pow(NH, shn) * ss2; spr += sr * D * (p0 * (1 - fr) + fr); spg += sg * D * (p1 * (1 - fr) + fr); spb += sb * D * (p2 * (1 - fr) + fr); } } }
      if (lamp) { const qx = lx - ex - dx * Z, qy = ly - ey - dy * Z, qz = lz - ez - dz * Z, qd = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1, at = Math.max(0, 1 - qd / lamp.far), Lx = qx / qd, Ly = qy / qd, Lz = qz / qd; NL = nx * Lx + ny * Ly + nz * Lz; if (NL > 0 && at > 0) { const k = NL * at * at; ir += l0r * k; ig += l0g * k; ibb += l0b * k; if (ss2 > 0.01) { const hx = Lx + Vx, hy = Ly + Vy, hz = Lz + Vz, hl = 1 / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1), NH = (nx * hx + ny * hy + nz * hz) * hl, VH = (Vx * hx + Vy * hy + Vz * hz) * hl; if (NH > 0.5) { const fr = Math.pow(2, (-5.55473 * VH - 6.98316) * VH), D = k * 0.25 * (shn * 0.5 + 1) * Math.pow(NH, shn) * ss2; spr += l0r * D * (p0 * (1 - fr) + fr); spg += l0g * D * (p1 * (1 - fr) + fr); spb += l0b * D * (p2 * (1 - fr) + fr); } } } }
      if (pt) { const qx = pt.x - ex - dx * Z, qy = pt.y - ey - dy * Z, qz = pt.z - ez - dz * Z, qd = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1, at = Math.max(0, 1 - qd / pt.far), k = Math.max(0, (nx * qx + ny * qy + nz * qz) / qd) * at * at; ir += pt.c[0] * k; ig += pt.c[1] * k; ibb += pt.c[2] * k; }
      R = dr * ir + spr + dr * g0 * va; Gg = dg * ig + spg + dg * g1 * va; B = db * ibb + spb + db * g2 * va;
      if (eT) { const m = eT.L[S[s + 15] | 0], d = m.d, U = u * m.w - 0.5, V = v * m.h - 0.5; let xa = Math.floor(U) | 0, ya = Math.floor(V) | 0; const fu = U - xa, fv = V - ya; let xb = xa + 1, yb = ya + 1; if (xa < 0) xa = 0; if (ya < 0) ya = 0; if (xb >= m.w) { xb = m.w - 1; if (xa > xb) xa = xb; } if (yb >= m.h) { yb = m.h - 1; if (ya > yb) ya = yb; } const e = ((d[(ya * m.w + xa) * 4] * (1 - fu) + d[(ya * m.w + xb) * 4] * fu) * (1 - fv) + (d[(yb * m.w + xa) * 4] * (1 - fu) + d[(yb * m.w + xb) * 4] * fu) * fv) / 255, e2 = e * e; if (e2 > 1e-4) { R += tr * q0 * e2; Gg += tg * q1 * e2; B += tb * q2 * e2; } }
      { let nv = nx * Vx + ny * Vy + nz * Vz; if (nv < 0) nv = -nv; const rim = 1 - nv, n2 = nv * nv, n4 = n2 * n2, fk = FK * (0.25 + 0.75 * n2 + 0.6 * rim * rim), gk = FK * gl * gl * 0.22 * n4 * n4 * n4; R += dr * f0 * fk + 0.5 * f0 * gk; Gg += dg * f1 * fk + 0.6 * f1 * gk; B += db * f2 * fk + 0.75 * f2 * gk; }
    } else {
      const vt = clamp(vy * 0.9 + 0.5, 0, 1), b0 = lerp(L.bgB[0], L.bgT[0], vt), b1 = lerp(L.bgB[1], L.bgT[1], vt), b2 = lerp(L.bgB[2], L.bgT[2], vt); let k = 0;
      if (G && dy < -1e-4) {
        const t = -ey / dy, gx = ex + dx * t, gz = ez + dz * t, dcx = gx - (scene.cx || 0), dcz = gz - (scene.cz || 0), dist = Math.sqrt(dcx * dcx + dcz * dcz); k = Math.exp(-(dist / fog) * (dist / fog)); if (k > 0.01) {
          const fw = t * pix / Math.max(0.12, -dy); let al = 0.86 + 0.2 * hash(Math.floor(gx * 4), Math.floor(gz * 4)) + (fw < 0.06 ? 0.22 * (hash(Math.floor(gx * 28), Math.floor(gz * 28)) - 0.5) : 0); // 柏油：大塊深淺＋小顆粒
          if (grid) { const w1 = 0.012, a1 = Math.abs(gx - Math.round(gx)), a2 = Math.abs(gz - Math.round(gz)), e1 = Math.min(1, w1 * 2 / fw) * Math.max(1 - smooth(w1, w1 + fw, a1), 1 - smooth(w1, w1 + fw, a2)); al += e1 * 0.75; const g5 = Math.abs(gx - Math.round(gx / 5) * 5), h5 = Math.abs(gz - Math.round(gz / 5) * 5), w5 = 0.03; al += Math.min(1, w5 * 2 / fw) * Math.max(1 - smooth(w5, w5 + fw, g5), 1 - smooth(w5, w5 + fw, h5)) * 0.9; }
          let s0 = 1; if (sh) { const u = (gx - sh.x0) * sh.k - 0.5, v = (gz - sh.z0) * sh.k - 0.5, iu = Math.floor(u) | 0, iv = Math.floor(v) | 0; if (iu >= 0 && iv >= 0 && iu < sh.size - 1 && iv < sh.size - 1) { const c = sh.c, o = iv * sh.size + iu, fu = u - iu, fv = v - iv; s0 = 1 - ((c[o] * (1 - fu) + c[o + 1] * fu) * (1 - fv) + (c[o + sh.size] * (1 - fu) + c[o + sh.size + 1] * fu) * fv); } }
          for (const b of blobs) { const qx = gx - b.x, qz = gz - b.z, far = b.w + b.l; if (qx > far || qx < -far || qz > far || qz < -far) continue; const c = Math.cos(b.yaw || 0), sn = Math.sin(b.yaw || 0), X = (qx * c - qz * sn) / b.w * 2, Y = (qx * sn + qz * c) / b.l * 2; if (b.box) { const m = Math.max(Math.abs(X), Math.abs(Y)); if (m < 0.91) dk *= 1 - k * b.o * 0.81 * smooth(0, 1, clamp((0.91 - m) / 0.55, 0, 1)); } else { const m = Math.sqrt(X * X + Y * Y); if (m < 1) dk *= 1 - k * b.o * (m < 0.4 ? 1 - m * 0.75 : m < 0.75 ? 0.7 - (m - 0.4) * 1.371 : 0.88 * (1 - m)); } }
          let ar = kr + sr * sy * s0, ag = kg + sg * sy * s0, ab = kb + sb * sy * s0; if (lamp) { const qx = lx - gx, qy = ly, qz = lz - gz, qd = Math.sqrt(qx * qx + qy * qy + qz * qz), at = Math.max(0, 1 - qd / lamp.far), kk = qy / qd * at * at; ar += l0r * kk; ag += l0g * kk; ab += l0b * kk; } if (pt) { const qx = pt.x - gx, qz = pt.z - gz, qd = Math.sqrt(qx * qx + pt.y * pt.y + qz * qz), at = Math.max(0, 1 - qd / pt.far), kk = pt.y / qd * at * at; ar += pt.c[0] * kk; ag += pt.c[1] * kk; ab += pt.c[2] * kk; }
          R = gc[0] * al * ar; Gg = gc[1] * al * ag; B = gc[2] * al * ab; for (const g of glows) { const qx = gx - g.x, qz = gz - g.z, m = Math.sqrt(qx * qx + qz * qz) / g.s * 2; if (m < 1) { const o = g.o * (m < 0.4 ? 1 - m * 0.75 : m < 0.75 ? 0.7 - (m - 0.4) * 1.371 : 0.88 * (1 - m)); aR += g.d[0] * o * k; aG += g.d[1] * o * k; aB += g.d[2] * o * k; } }
          for (const m of marks) { const qx = gx - m.x, qz = gz - m.z, far = m.r * 1.2 + fw * 2; if (qx > far || qx < -far || qz > far || qz < -far) continue; const d = Math.abs(Math.sqrt(qx * qx + qz * qz) - m.r), e = (1 - smooth(m.r * 0.08, m.r * 0.08 + fw, d)) * (m.o === undefined ? 1 : m.o); if (e > 0) { R = lerp(R, m.c[0], e); Gg = lerp(Gg, m.c[1], e); B = lerp(B, m.c[2], e); } }
        }
      }
      R = R * k + b0 * (1 - k); Gg = Gg * k + b1 * (1 - k); B = B * k + b2 * (1 - k);
      if (k < 0.02) { const o = i * 3; out[o] = L2S[Math.min(1, R) * 4096 | 0]; out[o + 1] = L2S[Math.min(1, Gg) * 4096 | 0]; out[o + 2] = L2S[Math.min(1, B) * 4096 | 0]; continue; }
    }
    // 電影色調（ACES，跟遊戲一樣）→ 螢幕顏色
    R *= EX; Gg *= EX; B *= EX; let r1 = 0.59719 * R + 0.35458 * Gg + 0.04823 * B, r2 = 0.076 * R + 0.90834 * Gg + 0.01566 * B, r3 = 0.0284 * R + 0.13383 * Gg + 0.83777 * B; r1 = (r1 * (r1 + 0.0245786) - 0.000090537) / (r1 * (0.983729 * r1 + 0.432951) + 0.238081); r2 = (r2 * (r2 + 0.0245786) - 0.000090537) / (r2 * (0.983729 * r2 + 0.432951) + 0.238081); r3 = (r3 * (r3 + 0.0245786) - 0.000090537) / (r3 * (0.983729 * r3 + 0.432951) + 0.238081);
    const o = i * 3, z0 = 1.60475 * r1 - 0.53108 * r2 - 0.07367 * r3, z1 = -0.10208 * r1 + 1.10813 * r2 - 0.00605 * r3, z2 = -0.00327 * r1 - 0.07276 * r2 + 1.07602 * r3; out[o] = L2S[z0 <= 0 ? 0 : z0 >= 1 ? 4096 : z0 * 4096 | 0]; out[o + 1] = L2S[z1 <= 0 ? 0 : z1 >= 1 ? 4096 : z1 * 4096 | 0]; out[o + 2] = L2S[z2 <= 0 ? 0 : z2 >= 1 ? 4096 : z2 * 4096 | 0]; if (dk < 1 || aR + aG + aB > 0) { out[o] = Math.min(255, out[o] * dk + aR); out[o + 1] = Math.min(255, out[o + 1] * dk + aG); out[o + 2] = Math.min(255, out[o + 2] * dk + aB); }
  }
}

/* ---------- 好幾格拼成一張、加上字、存檔 ---------- */
class Board {
  constructor(cols, rows, w, h, top) { this.cols = cols; this.w = w; this.h = h; this.top = top || 0; this.W = cols * w + (cols - 1) * 4; this.H = this.top + rows * h + (rows - 1) * 4; this.buf = Buffer.alloc(this.W * this.H * 3, 24); this.t = []; }
  at(i) { return [(i % this.cols) * (this.w + 4), this.top + (i / this.cols | 0) * (this.h + 4)]; }
  put(i, img) { const { w, h } = this, [x0, y0] = this.at(i); for (let y = 0; y < h; y++) img.copy(this.buf, ((y0 + y) * this.W + x0) * 3, y * w * 3, (y + 1) * w * 3); }
  text(x, y, s, size, o) { this.t.push([x, y, String(s), size || 18, o || {}]); }
  label(i, s, sub) { const [x, y] = this.at(i); this.text(x + 10, y + 26, s, 20, { b: 1 }); if (sub) (Array.isArray(sub) ? sub : [sub]).forEach((q, k, A) => this.text(x + 10, y + this.h - 12 - (A.length - 1 - k) * 19, q, 14)); }
  async save(file, q) {
    const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${this.W}" height="${this.H}">` + this.t.map(([x, y, s, z, o]) => `<text x="${x}" y="${y}" font-family="Microsoft JhengHei, Noto Sans TC, sans-serif" font-size="${z}" font-weight="${o.b ? 700 : 400}" fill="${o.c || '#fff'}" stroke="#000" stroke-width="${z / 6}" stroke-linejoin="round" paint-order="stroke">${esc(s)}</text>`).join('') + '</svg>';
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); let p = sharp()(this.buf, { raw: { width: this.W, height: this.H, channels: 3 } }); if (this.t.length) p = p.composite([{ input: Buffer.from(svg), left: 0, top: 0 }]); const e = path.extname(file).toLowerCase(); p = e === '.png' ? p.png() : e === '.webp' ? p.webp({ quality: q || 88 }) : p.jpeg({ quality: q || 88, chromaSubsampling: '4:4:4' }); await p.toFile(file); return fs.statSync(file).size;
  }
}
module.exports = { ROOT, sharp, readBin, loadTex, mips, actor, skin, light, turnLight, camera, fit, shadow, draw, Board, clamp, lerp, smooth, norm, cross, dot, TY };
