/* 產生器：殭屍貼圖。每個像素先換算成身上的位置（公尺），再依位置畫膚色、血管、腐爛、傷口、血跡、破洞、髒污；
   同時記下高低（法線用）和亮度（濕的、油亮的地方） */
const L = require('./lib.js'), { noise, fbm, ridge, worley, clamp, sat, lerp, smooth } = L, { W, H, RECT } = require('./mesh.js');
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const LUM = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11;
class Tex {
  constructor(w, h, rect) { w = w || W; h = h || H; this.W = w; this.H = h; this.R = rect || RECT; const n = w * h; this.c = new Float32Array(n * 3); this.a = new Float32Array(n).fill(1); this.h = new Float32Array(n); this.g = new Float32Array(n).fill(0.08); this.d = new Float32Array(n).fill(0.0015); this.on = new Uint8Array(n); this.o = { r: 0, g: 0, b: 0, a: 1, h: 0, gl: 0.08 }; }
  put(i, o, d) { this.c[i * 3] = o.r; this.c[i * 3 + 1] = o.g; this.c[i * 3 + 2] = o.b; this.a[i] = o.a; this.h[i] = o.h; this.g[i] = o.gl; this.d[i] = d; this.on[i] = 1; if (this.mx) { this.mx[i] = o.mx || 0; this.my[i] = o.my || 0; } }
  // 把三角形畫進貼圖；f(p, n, u, v, o, tri) 算一個像素
  tris(rect, X, list, f) {
    const r = this.R[rect], W = this.W, p = [0, 0, 0], n = [0, 0, 0];
    for (const t of list) { const A = X.verts[t[0]], B = X.verts[t[1]], C = X.verts[t[2]], ax = r[0] + A.uv[0] * r[2], ay = r[1] + (1 - A.uv[1]) * r[3], bx = r[0] + B.uv[0] * r[2], by = r[1] + (1 - B.uv[1]) * r[3], cx = r[0] + C.uv[0] * r[2], cy = r[1] + (1 - C.uv[1]) * r[3], den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
      const e1 = [0, 1, 2].map(k => B.p[k] - A.p[k]), e2 = [0, 1, 2].map(k => C.p[k] - A.p[k]), ar = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]), dn = clamp(Math.sqrt(ar / Math.abs(den)), 0.0003, 0.006);
      const x0 = Math.max(r[0], Math.floor(Math.min(ax, bx, cx)) - 1), x1 = Math.min(r[0] + r[2] - 1, Math.ceil(Math.max(ax, bx, cx)) + 1), y0 = Math.max(r[1], Math.floor(Math.min(ay, by, cy)) - 1), y1 = Math.min(r[1] + r[3] - 1, Math.ceil(Math.max(ay, by, cy)) + 1), eps = 0.04;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5, a = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, b = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, c = 1 - a - b; if (a < -eps || b < -eps || c < -eps) continue; const i = y * W + x, ins = a >= 0 && b >= 0 && c >= 0; if (this.on[i] === 2 && !ins) continue;
        for (let k = 0; k < 3; k++) { p[k] = A.p[k] * a + B.p[k] * b + C.p[k] * c; n[k] = A.n[k] * a + B.n[k] * b + C.n[k] * c; } const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l; const u = A.uv[0] * a + B.uv[0] * b + C.uv[0] * c, v = A.uv[1] * a + B.uv[1] * b + C.uv[1] * c; const o = this.o; o.a = 1; o.h = 0; o.gl = 0.08; o.mx = o.my = 0; f(p, n, u, v, o, t); this.put(i, o, dn); if (ins) this.on[i] = 2; } }
  }
  rect(k, dn, f) { const r = this.R[k], W = this.W; for (let y = 0; y < r[3]; y++) for (let x = 0; x < r[2]; x++) { const o = this.o; o.a = 1; o.h = 0; o.gl = 0.08; o.mx = o.my = 0; f((x + 0.5) / r[2], 1 - (y + 0.5) / r[3], o, x, y); this.put((r[1] + y) * W + r[0] + x, o, dn); this.on[(r[1] + y) * W + r[0] + x] = 2; } }
  finish() { // 空白處往外擴色、算法線
    const { c, on, a, h, g, d, W, H } = this, q = []; const st = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) st[i] = on[i] ? 1 : 0; let fr = []; for (let i = 0; i < W * H; i++) if (st[i]) fr.push(i);
    for (let it = 0; it < 10; it++) { const nx = []; for (const i of fr) { const x = i % W, y = (i - x) / W; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (st[j]) continue; st[j] = 1; for (let k = 0; k < 3; k++) c[j * 3 + k] = c[i * 3 + k]; h[j] = h[i]; g[j] = g[i]; d[j] = d[i]; a[j] = 1; nx.push(j); } } fr = nx; }
    const col = new Uint8ClampedArray(W * H * 4), W2 = W / 2, H2 = H / 2, nr = new Uint8ClampedArray(W2 * H2 * 4), NX = new Float32Array(W * H), NY = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { col[i * 4] = c[i * 3]; col[i * 4 + 1] = c[i * 3 + 1]; col[i * 4 + 2] = c[i * 3 + 2]; col[i * 4 + 3] = a[i] * 255; if (!st[i]) { col[i * 4] = 70; col[i * 4 + 1] = 62; col[i * 4 + 2] = 55; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!on[i]) continue; const xl = x > 0 && on[i - 1] ? i - 1 : i, xr = x < W - 1 && on[i + 1] ? i + 1 : i, yu = y > 0 && on[i - W] ? i - W : i, yd = y < H - 1 && on[i + W] ? i + W : i; NX[i] = clamp(-(h[xr] - h[xl]) / Math.max(1, xr - xl) / d[i], -1.6, 1.6) + (this.mx ? this.mx[i] : 0); NY[i] = clamp((h[yd] - h[yu]) / Math.max(1, (yd - yu) / W) / d[i], -1.6, 1.6) + (this.my ? this.my[i] : 0); }
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { let sx = 0, sy = 0, sg = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = (y * 2 + j) * W + x * 2 + i; sx += NX[q] / 4; sy += NY[q] / 4; sg += g[q] / 4; } const l = Math.hypot(sx, sy, 1), o = (y * W2 + x) * 4; nr[o] = (sx / l * 0.5 + 0.5) * 255; nr[o + 1] = (sy / l * 0.5 + 0.5) * 255; nr[o + 2] = sat(sg) * 255; nr[o + 3] = 255; }
    return { col, nrm: nr, W2, H2 };
  }
}
/* 雙線性取樣 512 遮罩、1024 原圖 */
const s1 = (A, n, u, v) => { const x = clamp(u * n - 0.5, 0, n - 1.001), y = clamp((1 - v) * n - 0.5, 0, n - 1.001), X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, i = Y * n + X; return (A[i] * (1 - a) + A[i + 1] * a) * (1 - b) + (A[i + n] * (1 - a) + A[i + n + 1] * a) * b; };
const s3 = (im, u, v, o) => { const n = im.w, x = clamp(u * n - 0.5, 0, n - 1.001), y = clamp((1 - v) * im.h - 0.5, 0, im.h - 1.001), X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, i = (Y * n + X) * 4, d = im.d, r = n * 4; for (let k = 0; k < 4; k++) o[k] = (d[i + k] * (1 - a) + d[i + 4 + k] * a) * (1 - b) + (d[i + r + k] * (1 - a) + d[i + r + 4 + k] * a) * b; return o; };
const WO = [0, 0, 0];
/* ---------- 各種材質 ---------- */
const mixc = (o, r, g, b, t) => { if (t <= 0) return; if (t > 1) t = 1; o.r += (r - o.r) * t; o.g += (g - o.g) * t; o.b += (b - o.b) * t; };
const mulc = (o, k) => { o.r *= k; o.g *= k; o.b *= k; };
const TONES = { ash: [151, 156, 132], blue: [139, 146, 150], yellow: [168, 162, 128], grey: [150, 141, 139], green: [134, 148, 116], pale: [176, 175, 158] };
/* 死人皮膚：det＝原圖的明暗比（毛孔、皺紋、五官陰影），ext＝指尖、腳趾發黑的程度 */
function deadSkin(o, p, det, S, ext, face) {
  const s = S.seed * 0.37, T = TONES[S.tone] || TONES.ash, x = p[0], y = p[1], z = p[2], n1 = fbm(x * 7 + s, y * 7, z * 7, 4), n2 = fbm(x * 19, y * 19 + s, z * 19, 4), n3 = noise(x * 260, y * 260, z * 260), n4 = fbm(x * 70, y * 70 + s, z * 70, 3), k = Math.pow(clamp(det, 0.15, 1.45), face ? 1.75 : 1.4) * (0.94 + n1 * 0.2 + n2 * 0.2 + n4 * 0.2 + n3 * 0.06);
  o.r = T[0]; o.g = T[1]; o.b = T[2]; mixc(o, 104, 84, 98, smooth(0.02, 0.42, n1 + (face ? -0.18 : 0)) * 0.62); mixc(o, 150, 138, 88, smooth(0.0, 0.4, n2) * 0.5); mixc(o, 92, 106, 88, smooth(0.0, 0.4, fbm(x * 9, y * 9, z * 9 + s + 4, 3)) * 0.6); mixc(o, 84, 66, 74, smooth(0.08, 0.4, -n2) * 0.6); // 屍斑、黃、青、紫
  mixc(o, 118, 72, 66, smooth(0.16, 0.42, n4) * 0.5); // 一點一點的紅疹、破皮
  mulc(o, k); o.h = (det - 1) * 0.0012 + n3 * 0.00018 + n4 * 0.0007 + n2 * 0.0006; o.gl = 0.17 + n2 * 0.16;
  { const cw = fbm(x * 30, y * 30, z * 30 + s, 2) * 0.8, cr = smooth(0.93, 0.995, ridge(x * 44 + cw, y * 44 + cw, z * 44)) * smooth(-0.1, 0.25, fbm(x * 8 + 9, y * 8, z * 8 + s, 2)); mixc(o, o.r * 0.45, o.g * 0.38, o.b * 0.36, cr * 0.34); o.h -= cr * 0.0005; } // 乾裂的皮
  // 血管：兩層細線，顏色發青發黑，有一點凸
  const wx = fbm(x * 9 + 3, y * 9, z * 9 + s, 2) * 0.35, vm = smooth(-0.12, 0.3, fbm(x * 5 + s, y * 5 + 2, z * 5, 2)); const v1 = smooth(0.9, 0.985, ridge(x * 15 + wx * 3, y * 9 + wx * 3, z * 15 + s)) * vm, v2 = smooth(0.9, 0.98, ridge(x * 34 + wx * 5, y * 25, z * 34 + wx * 4 + s)) * vm * 0.6; const ve = Math.max(v1, v2) * (S.veins === undefined ? 1 : S.veins); mixc(o, 56, 64, 78, ve * 0.5); o.h += ve * 0.0005;
  if (ext > 0) { mixc(o, 46, 38, 40, ext * 0.8); o.gl += ext * 0.15; }
  // 腐爛：邊緣發紅發紫、中間爛成黑褐色的坑
  const r0 = fbm(x * 11 + s * 2, y * 11, z * 11 + 7, 4) + (S.rot || 0) * 0.2 - 0.36, e = smooth(-0.07, 0.02, r0), m = smooth(0.0, 0.05, r0); if (e > 0) { mixc(o, 108, 52, 52, e * 0.7); if (m > 0) { worley(x * 120, y * 120, z * 120, WO); const pit = smooth(0.1, 0.5, WO[0]); mixc(o, 58 + 34 * pit, 34 + 14 * pit, 28 + 10 * pit, m * 0.92); o.h -= m * (0.0016 + (1 - pit) * 0.0012); o.gl = lerp(o.gl, 0.55, m); } else o.h += e * 0.0006; }
}
function rawFlesh(o, x, y, z, wet) { // 肌肉、脂肪、血塊
  const f = fbm(x * 30, y * 9, z * 30, 3), st = noise(x * 260 + f * 3, y * 40, z * 260), b = fbm(x * 55, y * 55, z * 55, 3); o.r = 112 + st * 34 + f * 40; o.g = 24 + st * 14 + f * 16; o.b = 20 + st * 10 + f * 12; mixc(o, 176, 138, 84, smooth(0.2, 0.42, b) * 0.6); mixc(o, 34, 6, 7, smooth(0.0, 0.45, -b) * 0.85); worley(x * 85, y * 85, z * 85, WO); o.h = st * 0.0007 + b * 0.0022 + WO[0] * 0.001; o.gl = 0.55 + (wet || 0.2) * 0.6 * smooth(-0.2, 0.4, b); }
function boneCol(o, x, y, z) { const f = fbm(x * 40, y * 40, z * 40, 3), c = smooth(0.93, 0.99, ridge(x * 60, y * 22, z * 60)); o.r = 196 + f * 34; o.g = 178 + f * 34; o.b = 136 + f * 34; mixc(o, 66, 34, 22, c * 0.7); mixc(o, 112, 34, 24, smooth(0.05, 0.4, fbm(x * 25 + 4, y * 25, z * 25, 3)) * 0.75); o.h = f * 0.0006 - c * 0.0006; o.gl = 0.42; }
/* 血：t＝濃度 0～1；薄的地方透出底色、邊緣乾掉的一圈比較深 */
function blood(o, t, cloth) { if (t <= 0.02) return; const a = sat(t), e = smooth(0.05, 0.25, a) * (1 - smooth(0.3, 0.55, a)), r = lerp(82, 33, smooth(0.15, 0.95, a)), g = lerp(27, 8, a), b = lerp(19, 7, a); mixc(o, r * (1 - e * 0.35), g, b, smooth(0.04, 0.5, a) * (cloth ? 0.9 : 0.88)); o.gl = lerp(o.gl, cloth ? 0.2 : 0.5, smooth(0.45, 0.95, a)); o.h += smooth(0.4, 0.9, a) * 0.0003; }
/* 噴濺的血點 */
function splat(p, f, s, den) { worley(p[0] * f + s, p[1] * f * 0.8, p[2] * f, WO); if (WO[2] > den) return 0; const r = 0.1 + 0.34 * Math.pow(WO[2] / den, 2.2); return smooth(r, r * 0.72, WO[0] + noise(p[0] * f * 4, p[1] * f * 4, p[2] * f * 4) * 0.07); }
/* 傷口、破洞的距離：橢圓＋毛邊；回傳 <1 在裡面 */
function rho(t, p, n, plain) { const d = [p[0] - t.c[0], p[1] - t.c[1], p[2] - t.c[2]], dn = dot(d, t.n); if (Math.abs(dn) > (t.deep || Math.max(0.035, Math.min(t.l, t.w) * 1.1)) || (n && dot(n, t.n) < -0.05)) return 9; const u = dot(d, t.a) / t.l, v = dot(d, t.b) / t.w, r = Math.sqrt(u * u + v * v); if (r > 3.2) return 9; if (plain) return r; return r + (fbm(p[0] * 38 + t.s, p[1] * 38, p[2] * 38, 3) * 0.42 + noise(p[0] * 130, p[1] * 130 + t.s, p[2] * 130) * 0.1) * (t.rag === undefined ? 1 : t.rag); }
module.exports = { Tex, s1, s3, LUM, mixc, mulc, deadSkin, rawFlesh, boneCol, blood, splat, rho, WO, TONES };
