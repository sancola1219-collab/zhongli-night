/* 殭屍與怪物素材產生器的共用工具（只在電腦上用 node 跑，遊戲不會載入這個檔案）：
   載入 three／FBXLoader／Rocketbox 人物、讀寫 PNG、雜訊、光線求交（算環境遮蔽）、寫出 .bin 與 .webp。
   壓成 webp 需要 sharp：先 npm i sharp，或用環境變數 SHARP 指到別的資料夾裡已經裝好的 sharp。 */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), vm = require('vm');
const ROOT = path.resolve(__dirname, '../..').replace(/\\/g, '/');
if (!global.THREE) {
  global.window = global; global.self = global;
  global.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {}, set src(v) {}, get src() { return ''; } }), createElement: () => ({ getContext: () => null, style: {} }) };
  global.THREE = require(path.join(ROOT, 'lib/three.min.js')); global.fflate = require(path.join(ROOT, 'lib/fflate.min.js'));
  for (const f of ['lib/NURBSUtils.js', 'lib/NURBSCurve.js', 'lib/FBXLoader.js', 'lib/SkeletonUtils.js']) vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
}
/* ---------- PNG ---------- */
function readPNG(f) {
  const b = fs.readFileSync(f); let p = 8, w, h, bd, ct, il; const idat = []; let plte, trns;
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; } else if (t === 'IDAT') idat.push(d); else if (t === 'PLTE') plte = d; else if (t === 'tRNS') trns = d; p += 12 + n; }
  if (bd !== 8 || il) throw new Error('不支援的 PNG：' + f);
  const r = zlib.inflateSync(Buffer.concat(idat)), ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], st = w * ch, o = new Uint8Array(h * st);
  for (let y = 0, q = 0; y < h; y++) { const ft = r[q++]; for (let x = 0; x < st; x++, q++) { const a = x >= ch ? o[y * st + x - ch] : 0, up = y ? o[(y - 1) * st + x] : 0, c = x >= ch && y ? o[(y - 1) * st + x - ch] : 0; let v = r[q]; if (ft === 1) v += a; else if (ft === 2) v += up; else if (ft === 3) v += (a + up) >> 1; else if (ft === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; } o[y * st + x] = v; } }
  const D = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { if (ct === 3) { const k = o[i]; D[i * 4] = plte[k * 3]; D[i * 4 + 1] = plte[k * 3 + 1]; D[i * 4 + 2] = plte[k * 3 + 2]; D[i * 4 + 3] = trns && k < trns.length ? trns[k] : 255; } else { const s = i * ch; D[i * 4] = o[s]; D[i * 4 + 1] = ch >= 3 ? o[s + 1] : o[s]; D[i * 4 + 2] = ch >= 3 ? o[s + 2] : o[s]; D[i * 4 + 3] = ch === 4 ? o[s + 3] : ch === 2 ? o[s + 1] : 255; } }
  return { w, h, d: D };
}
const CT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = CT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function writePNG(f, w, h, d, alpha) {
  const ch = alpha ? 4 : 3, raw = Buffer.alloc(h * (w * ch + 1)); for (let y = 0; y < h; y++) { const q = y * (w * ch + 1); raw[q] = 0; for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) raw[q + 1 + x * ch + c] = d[(y * w + x) * 4 + c]; }
  const chunk = (t, dd) => { const o = Buffer.alloc(12 + dd.length); o.writeUInt32BE(dd.length, 0); o.write(t, 4, 'ascii'); dd.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + dd.length)), 8 + dd.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = alpha ? 6 : 2; fs.writeFileSync(f, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]));
}
/* ---------- Rocketbox 人物 ---------- */
function loadFBX(name) {
  const b = fs.readFileSync(path.join(ROOT, 'assets/people', name + '.fbx')), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), w = console.warn; console.warn = () => {};
  const g = new THREE.FBXLoader().parse(ab, ''); console.warn = w; let mesh = null; g.traverse(o => { if (o.isSkinnedMesh) mesh = o; }); for (const c of g.children.slice()) if (c.isLight || c.isCamera) g.remove(c); return { name, fbx: g, mesh };
}
/* 借用 js/looks.js 的皮膚／衣服／頭髮遮罩（用小小的假 canvas 讓它在 node 裡跑） */
let LKP = null;
function looksParts() {
  if (LKP) return LKP;
  const cv = () => { const c = { width: 1, height: 1, d: null }; c.getContext = () => ({ clearRect() {}, drawImage(im, x, y, w, h) { const o = new Uint8ClampedArray(w * h * 4), sx = im.w / w, sy = im.h / h, nx = Math.max(1, Math.round(sx)), ny = Math.max(1, Math.round(sy)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = 0; k < 4; k++) { let s = 0; for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) s += im.d[(Math.floor(j * sy + b) * im.w + Math.floor(i * sx + a)) * 4 + k]; o[(j * w + i) * 4 + k] = s / nx / ny; } c.d = o; }, getImageData: (x, y, w, h) => ({ data: c.d, width: w, height: h }), putImageData() {} }); return c; };
  const old = document.createElement; document.createElement = t => t === 'canvas' ? cv() : old(t);
  global.G = { people: { avs: {}, clips: {}, pool: {} }, models: {}, t: 0, scene: null, tests: [], onTick: [], saveExt: {}, mapMarks: [], interacts: [] }; global.location = { protocol: 'http:' }; global.TAU = Math.PI * 2;
  global.U = { clamp: (v, a, b) => v < a ? a : v > b ? b : v, lerp: (a, b, t) => a + (b - a) * t, rand: (a, b) => a === undefined ? Math.random() : b === undefined ? Math.random() * a : a + Math.random() * (b - a), randi: (a, b) => Math.floor(a + Math.random() * (b - a + 1)), pick: a => a[Math.floor(Math.random() * a.length)] };
  const st = global.setTimeout; global.setTimeout = () => 0;
  let s = fs.readFileSync(path.join(ROOT, 'js/looks.js'), 'utf8'); const at = s.indexOf('LK.reshade = () =>'); if (at < 0) throw new Error('looks.js 找不到插入點');
  s = s.slice(0, at) + 'LK.parts = { info, bodyStats, headStats };\n' + s.slice(at); vm.runInThisContext(s, { filename: 'js/looks.js' }); global.setTimeout = st; return (LKP = G.looks.parts);
}
function donor(name) {
  const LK = looksParts(), a = loadFBX(name), im = {};
  for (const k of ['head', 'body', 'opacity']) { const f = path.join(ROOT, 'assets/people', name + '_' + k + '.png'); if (fs.existsSync(f)) im[k] = Object.assign(readPNG(f), { complete: true, naturalWidth: 1024, naturalHeight: 1024, src: 'assets/people/' + name + '_' + k + '.png' }); }
  a.mesh.material = [].concat(a.mesh.material).map(m => ({ name: m.name, map: { image: im[/opacity/i.test(m.name) ? 'opacity' : /head/i.test(m.name) ? 'head' : 'body'] } }));
  G.people.avs[name] = { name, fbx: a.fbx, female: /Female/.test(name), mesh: a.mesh }; a.fbx.updateMatrixWorld(true);
  const I = LK.info(name); return { name, fbx: a.fbx, mesh: a.mesh, im, I, B: LK.bodyStats(I), H: LK.headStats(I), female: /Female/.test(name) };
}
/* ---------- 亂數與雜訊 ---------- */
function rng(seed) { let a = seed >>> 0; const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.p = l => l[Math.floor(f() * l.length)]; return f; }
const PERM = new Uint8Array(1024), GR = new Float32Array(256 * 3); { const r = rng(90210), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 1024; i++) PERM[i] = p[i & 255]; for (let i = 0; i < 256; i++) { let x, y, z, l; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; l = Math.hypot(x, y, z); } while (l > 1 || l < 0.1); GR[i * 3] = x / l; GR[i * 3 + 1] = y / l; GR[i * 3 + 2] = z / l; } }
function noise(x, y, z) { // 梯度雜訊，大約 −1～1
  const X0 = Math.floor(x), Y0 = Math.floor(y), Z0 = Math.floor(z), fx = x - X0, fy = y - Y0, fz = z - Z0, X = X0 & 255, Y = Y0 & 255, Z = Z0 & 255, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = PERM[X] + Y, b = PERM[X + 1] + Y, aa = PERM[a] + Z, ab = PERM[a + 1] + Z, ba = PERM[b] + Z, bb = PERM[b + 1] + Z;
  const g = (h, dx, dy, dz) => { h = PERM[h] * 3; return GR[h] * dx + GR[h + 1] * dy + GR[h + 2] * dz; };
  const x1 = g(aa, fx, fy, fz), x2 = g(ba, fx - 1, fy, fz), x3 = g(ab, fx, fy - 1, fz), x4 = g(bb, fx - 1, fy - 1, fz), x5 = g(aa + 1, fx, fy, fz - 1), x6 = g(ba + 1, fx - 1, fy, fz - 1), x7 = g(ab + 1, fx, fy - 1, fz - 1), x8 = g(bb + 1, fx - 1, fy - 1, fz - 1);
  const l1 = x1 + (x2 - x1) * u, l2 = x3 + (x4 - x3) * u, l3 = x5 + (x6 - x5) * u, l4 = x7 + (x8 - x7) * u, m1 = l1 + (l2 - l1) * v, m2 = l3 + (l4 - l3) * v; return (m1 + (m2 - m1) * w) * 1.6;
}
function fbm(x, y, z, o) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += noise(x, y, z) * a; n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; z = z * 2.03 + 9.2; } return s / n; }
const ridge = (x, y, z) => 1 - Math.abs(noise(x, y, z)) * 1.6; // 細線（血管、裂縫）
function worley(x, y, z, o) { // 最近、第二近的距離
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9, id = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const h = PERM[PERM[PERM[(X + i) & 255] + ((Y + j) & 255)] + ((Z + k) & 255)] * 3, dx = X + i + 0.5 + GR[h] * 0.45 - x, dy = Y + j + 0.5 + GR[h + 1] * 0.45 - y, dz = Z + k + 0.5 + GR[h + 2] * 0.45 - z, d = dx * dx + dy * dy + dz * dz; if (d < a) { b = a; a = d; id = h / 3; } else if (d < b) b = d; }
  o[0] = Math.sqrt(a); o[1] = Math.sqrt(b); o[2] = id / 255; return o;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sat = v => v < 0 ? 0 : v > 1 ? 1 : v, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/* ---------- 光線求交（環境遮蔽、把東西貼到表面） ---------- */
class BVH {
  constructor(P, I) { // P 頂點、I 索引
    this.P = P; this.I = I; const n = I.length / 3, C = new Float32Array(n * 3); for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) C[t * 3 + k] = (P[I[t * 3] * 3 + k] + P[I[t * 3 + 1] * 3 + k] + P[I[t * 3 + 2] * 3 + k]) / 3;
    this.T = Uint32Array.from({ length: n }, (_, i) => i); this.N = []; this.C = C; this.build(0, n);
  }
  build(a, b) {
    const { P, I, T, C } = this, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const q = P[I[T[i] * 3 + v] * 3 + k]; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q; }
    const id = this.N.length; this.N.push(null); if (b - a <= 4) { this.N[id] = [lo, hi, a, b, -1, -1]; return id; }
    const d = [0, 1, 2].map(k => hi[k] - lo[k]), ax = d[0] > d[1] && d[0] > d[2] ? 0 : d[1] > d[2] ? 1 : 2, S = Array.from(T.subarray(a, b)).sort((x, y) => C[x * 3 + ax] - C[y * 3 + ax]); for (let i = a; i < b; i++) T[i] = S[i - a]; const m = (a + b) >> 1, l = this.build(a, m), r = this.build(m, b); this.N[id] = [lo, hi, a, b, l, r]; return id;
  }
  ray(ox, oy, oz, dx, dy, dz, max, any) { // 回傳 { t, tri, u, v, back }
    const { P, I, T, N } = this, ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, st = [0]; let best = max, hit = null;
    while (st.length) {
      const n = N[st.pop()], lo = n[0], hi = n[1], a1 = (lo[0] - ox) * ix, a2 = (hi[0] - ox) * ix, b1 = (lo[1] - oy) * iy, b2 = (hi[1] - oy) * iy, c1 = (lo[2] - oz) * iz, c2 = (hi[2] - oz) * iz, t0 = Math.max(Math.min(a1, a2), Math.min(b1, b2), Math.min(c1, c2), 0), t1 = Math.min(Math.max(a1, a2), Math.max(b1, b2), Math.max(c1, c2), best); if (t0 > t1) continue;
      if (n[4] >= 0) { st.push(n[4], n[5]); continue; }
      for (let i = n[2]; i < n[3]; i++) { const t = T[i], A = I[t * 3] * 3, B = I[t * 3 + 1] * 3, D = I[t * 3 + 2] * 3, e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[D] - P[A], e2y = P[D + 1] - P[A + 1], e2z = P[D + 2] - P[A + 2], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue; const q = 1 / det, tx = ox - P[A], ty = oy - P[A + 1], tz = oz - P[A + 2], u = (tx * px + ty * py + tz * pz) * q; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * q; if (v < 0 || u + v > 1) continue; const d = (e2x * qx + e2y * qy + e2z * qz) * q; if (d > 1e-5 && d < best) { best = d; hit = { t: d, tri: t, u, v, back: det < 0 }; if (any) return hit; } }
    }
    return hit;
  }
}
/* 每個頂點的環境遮蔽（0 全黑～1 全亮） */
function vertexAO(P, N, bvh, rays, max, seed) { const n = P.length / 3, o = new Float32Array(n), r = rng(seed || 7), D = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, f = i * 2.39996, s = Math.sqrt(1 - u * u); D.push([Math.cos(f) * s, Math.sin(f) * s, u]); }
  for (let i = 0; i < n; i++) { const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], a = Math.abs(nx) > 0.8 ? [0, 1, 0] : [1, 0, 0]; let tx = a[1] * nz - a[2] * ny, ty = a[2] * nx - a[0] * nz, tz = a[0] * ny - a[1] * nx; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx; let s = 0, w = 0;
    for (const d of D) { const c = 0.25 + d[2], x = tx * d[0] + bx * d[1] + nx * d[2], y = ty * d[0] + by * d[1] + ny * d[2], z = tz * d[0] + bz * d[1] + nz * d[2], h = bvh.ray(P[i * 3] + nx * 0.004, P[i * 3 + 1] + ny * 0.004, P[i * 3 + 2] + nz * 0.004, x, y, z, max); w += c; s += h ? c * Math.pow(h.t / max, 0.7) : c; } o[i] = s / w; } return o; }
/* ---------- 輸出 ---------- */
function sharp() { for (const p of [process.env.SHARP, 'sharp'].filter(Boolean)) { try { return require(p); } catch (e) {} } throw new Error('找不到 sharp（壓 webp 用）：npm i sharp，或設環境變數 SHARP'); }
async function webp(f, w, h, rgba, o) { o = o || {}; if (o.solid) { /* 透明的地方也留著底色（毛片邊緣才不會有彩色雜點和黑邊）：顏色和透明分開縮，透明度最低留 40 */ const W2 = o.w || w, H2 = o.h || h, B = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), pick = (n, k0) => { const Q = Buffer.alloc(w * h * n); for (let i = 0; i < w * h; i++) for (let k = 0; k < n; k++) Q[i * n + k] = B[i * 4 + k0 + k]; return sharp()(Q, { raw: { width: w, height: h, channels: n } }); } /* 要自己拆開：sharp 的 removeAlpha 是最後才做，縮的時候顏色已經乘過透明度 */, rz = q => o.w ? q.resize(W2, H2, { kernel: 'lanczos3' }) : q, C3 = await rz(pick(3, 0)).raw().toBuffer(), A1 = await rz(pick(1, 3)).raw().toBuffer(), out = Buffer.alloc(W2 * H2 * 4), st = A1.length / (W2 * H2); for (let i = 0; i < W2 * H2; i++) { out[i * 4] = C3[i * 3]; out[i * 4 + 1] = C3[i * 3 + 1]; out[i * 4 + 2] = C3[i * 3 + 2]; out[i * 4 + 3] = Math.max(40, A1[i * st]); } await sharp()(out, { raw: { width: W2, height: H2, channels: 4 } }).webp({ quality: o.q || 88, alphaQuality: 90, smartSubsample: true, effort: 6 }).toFile(f); return fs.statSync(f).size; } const s = sharp()(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), { raw: { width: w, height: h, channels: 4 } }); let q = s; if (o.w) q = q.resize(o.w, o.h, { kernel: 'lanczos3' }); if (!o.alpha) q = q.removeAlpha(); await q.webp({ quality: o.q || 88, alphaQuality: 90, smartSubsample: true, effort: 6 }).toFile(f); return fs.statSync(f).size; }
/* .bin：4 位元組標頭長度＋JSON＋各個陣列（對齊 4） */
function writeBin(f, head, arrays) { const list = []; let off = 0; head.arr = {}; for (const k in arrays) { const a = arrays[k], b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; head.arr[k] = [a.constructor.name, off, a.length]; list.push(b, Buffer.alloc(pad)); off += b.length + pad; } let j = Buffer.from(JSON.stringify(head), 'utf8'); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const n = Buffer.alloc(4); n.writeUInt32LE(j.length); fs.writeFileSync(f, Buffer.concat([n, j, ...list])); return fs.statSync(f).size; }
module.exports = { ROOT, fs, path, readPNG, writePNG, loadFBX, donor, rng, noise, fbm, ridge, worley, clamp, sat, lerp, smooth, BVH, vertexAO, webp, writeBin };
