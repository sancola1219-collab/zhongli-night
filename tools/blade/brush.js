/* 產生器：日輪刀特效的筆觸貼圖（先算好，遊戲只要貼上去）。
   node tools/blade/brush.js   → assets/blades/stroke.png（512×256，一筆刷過去的刀光）、assets/blades/ink.png（256×256，四邊接得起來的雲霧和墨線）
   stroke：紅＝最亮的白芯、綠＝顏色的濃度（一根一根的筆毛，後面那一側刷破）、藍＝黑色的墨線。u 沿著刀光，v＝0 後面（碎的那側）→ 1 前面（銳利的那側）
   ink：紅＝散掉的順序（順著筆畫的長條紋，邊緣先散）、綠＝雲霧的深淺（三階）、藍＝雲霧裡的墨線 */
const path = require('path'), fs = require('fs'), L = require('../undead/lib'), OUT = path.join(__dirname, '../../assets/blades'); fs.mkdirSync(OUT, { recursive: true });
const { rng, smooth, sat, lerp } = L;
/* 可以接起來的雜訊（週期 px、py） */
function pnoise(seed) { const r = rng(seed), T = new Float32Array(4096); for (let i = 0; i < 4096; i++) T[i] = r(); return (x, y, px, py) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, m = (a, n) => ((a % n) + n) % n, h = (a, b) => T[(m(a, px) * 131 + m(b, py) * 977 + seed * 7) & 4095], u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v); }; }
const b8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));

/* ---------- 一筆刀光 ---------- */
{
  const W = 512, H = 256, R = new Float32Array(W * H), B = new Float32Array(W * H), K = new Float32Array(W * H), r = rng(20261220), n = pnoise(5), n2 = pnoise(9);
  /* 筆毛：每一根自己的位置、粗細、墨量；越後面（v 小）越早斷、斷得越碎 */
  const put = (A, v0, sg, x0, x1, amp, f, wob, mode) => { const ph = r() * 900, fr = 2 + r() * 5; for (let x = Math.max(0, Math.floor(x0 * W)); x < Math.min(W, x1 * W); x++) { const u = x / W, e = smooth(x0, x0 + 0.05 + 0.08 * r.k, u) * (1 - smooth(x1 - 0.16, x1, u)), c = v0 + (n(u * 3 + ph, v0 * 9, 4096, 4096) - 0.5) * wob, load = f(u, ph, fr) * e * amp; if (load <= 0.003) continue; const y0 = Math.floor((c - sg * 3) * H), y1 = Math.ceil((c + sg * 3) * H);
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) { const d = ((y + 0.5) / H - c) / sg, k = Math.exp(-d * d) * load, q = y * W + x; A[q] = mode === 'max' ? Math.max(A[q], k) : A[q] + k * (1 - Math.min(1, A[q])); } } };
  r.k = 0.5;
  for (let i = 0; i < 230; i++) { const t = r(), v = 0.97 - Math.pow(t, 1.15) * 0.93, back = 1 - v; r.k = r(); const x0 = r() * (0.05 + 0.42 * back * back) - 0.02, x1 = 1.02 - r() * (0.06 + 0.8 * Math.pow(back, 1.5)), gap = 0.12 + 0.86 * Math.pow(back, 1.35);
    put(B, v, 0.0035 + r() * 0.011 * (0.6 + back), x0, x1, 0.62 + 0.5 * r(), (u, ph, fr) => smooth(gap - 0.22, gap + 0.16, n(u * fr * 2.2 + ph, i * 0.71, 4096, 4096) * 0.62 + n2(u * fr * 11 + ph, i * 1.3, 4096, 4096) * 0.38 + 0.12), 0.02 + 0.03 * back); }
  /* 白芯：靠前緣一條粗的，加幾根往後拉的亮毛 */
  for (let i = 0; i < 52; i++) { const a = i < 24, v = a ? 0.885 + (r() - 0.5) * 0.085 : 0.36 + r() * 0.45; r.k = r(); put(R, v, a ? 0.007 + r() * 0.011 : 0.0025 + r() * 0.0065, r() * 0.1, 1 - r() * (a ? 0.1 : 0.55), a ? 0.5 + r() * 0.4 : 0.4 + r() * 0.5, (u, ph, fr) => a ? 0.35 + 0.65 * smooth(0.25, 0.6, n(u * 5 + ph, i, 4096, 4096)) : smooth(0.4, 0.75, n(u * fr * 1.6 + ph, i, 4096, 4096)), 0.02); }
  /* 墨線：中間粗兩頭細、稍微彎 */
  for (let i = 0; i < 26; i++) { const v = 0.06 + r() * 0.7, l = 0.14 + r() * 0.42, x0 = r() * (1 - l); r.k = r(); const sg = 0.0035 + r() * 0.0075; put(K, v, sg, x0, x0 + l, 1.1, u => Math.pow(Math.sin(Math.PI * sat((u - x0) / l)), 0.6) * (0.75 + 0.25 * n(u * 40, i, 4096, 4096)), 0.05, 'max'); }
  const o = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x, p = ((H - 1 - y) * W + x) * 4, v = (y + 0.5) / H, edge = 1 - smooth(0.955, 0.985, v + (n(x / W * 60, 3, 4096, 4096) - 0.5) * 0.03), lo = smooth(0.0, 0.05, v); const b = sat(B[q]) * edge * lo, c = sat(R[q]) * edge;
    o[p] = b8(c); o[p + 1] = b8(Math.max(b, c * 0.95)); o[p + 2] = b8(sat(K[q]) * edge * lo); o[p + 3] = 255; }
  L.writePNG(path.join(OUT, 'stroke.png'), W, H, o); console.log('stroke', fs.statSync(path.join(OUT, 'stroke.png')).size);
}
/* ---------- 雲霧、墨線、散掉的順序（四邊接得起來） ---------- */
{
  const N = 256, n = pnoise(3), m = pnoise(14), o = new Uint8ClampedArray(N * N * 4), F = new Float32Array(N * N);
  const fb = (x, y, p) => n(x, y, p, p) * 0.55 + n(x * 2 + 7, y * 2, p * 2, p * 2) * 0.28 + n(x * 4, y * 4 + 3, p * 4, p * 4) * 0.17;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * 4, v = y / N * 4, wx = (m(u, v, 4, 4) - 0.5) * 2.6, wy = (m(u + 9, v + 5, 4, 4) - 0.5) * 2.6; F[y * N + x] = fb(u + wx, v + wy, 4); } // 先扭再取＝一捲一捲的
  const at = (x, y) => F[((y % N + N) % N) * N + (x % N + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const f = at(x, y), gx = (at(x + 1, y) - at(x - 1, y)) / 2, gy = (at(x, y + 1) - at(x, y - 1)) / 2, g = Math.hypot(gx, gy) + 1e-5; let ln = 0; for (const c of [0.34, 0.43, 0.52, 0.61]) { const d = Math.abs(f - c) / g, th = 0.35 + 2.1 * m(x / N * 10, y / N * 10 + c * 31, 10, 10) * (0.4 + m(x / N * 3 + c * 9, y / N * 3, 3, 3)); ln = Math.max(ln, 1 - smooth(th * 0.6, th + 0.7, d)); }
    ln *= smooth(0.3, 0.5, m(x / N * 5 + 3, y / N * 5, 5, 5)); const tone = f < 0.4 ? lerp(0.12, 0.35, smooth(0.385, 0.4, f)) : f < 0.54 ? lerp(0.42, 0.68, smooth(0.525, 0.54, f)) : lerp(0.74, 1, smooth(0.6, 0.62, f));
    const dis = n(x / N * 5, y / N * 34, 5, 34) * 0.5 + n(x / N * 13, y / N * 64, 13, 64) * 0.28 + n(x / N * 3, y / N * 4, 3, 4) * 0.22, p = (y * N + x) * 4; o[p] = b8(sat((dis - 0.18) / 0.64)); o[p + 1] = b8(tone); o[p + 2] = b8(ln); o[p + 3] = 255; }
  L.writePNG(path.join(OUT, 'ink.png'), N, N, o); console.log('ink', fs.statSync(path.join(OUT, 'ink.png')).size);
}
