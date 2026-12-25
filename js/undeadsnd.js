'use strict';
/* 殭屍、大型怪物的聲音（undeadsnd.js）：全部用程式算出波形，不用任何音檔。
   喉嚨的聲音＝聲帶脈衝（會抖、會沙啞）＋氣音，再經過幾個共鳴（嘴型）；骨頭聲是一串短促的喀喀聲；拖腳是沙沙的摩擦聲。
   晚上第一次需要時一種一種慢慢算（一格算一種，不會卡住），算好就留著；播放時依距離變小聲、變悶，依方向分左右聲道。 */
(function () {
const US = G.undeadSnd = { buf: {}, live: 0, max: 6, played: {}, ready: false }, SR = 22050, PI = Math.PI;
const at = (c, t) => { if (typeof c === 'number') return c; let i = 1; while (i < c.length - 1 && t > c[i][0]) i++; const a = c[i - 1], b = c[i], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1))); return a[1] + (b[1] - a[1]) * u; };
/* 喉音：f 音高曲線、F 共鳴 [頻率曲線, 寬度, 大小]、n 氣音、r 沙啞、rf 沙啞的速度、j 抖、e 音量曲線、d 破音、low 低八度的另一條聲帶 */
function vox(dur, o) {
  const N = dur * SR | 0, out = new Float32Array(N), K = o.F.length, y1 = new Float64Array(K), y2 = new Float64Array(K), c = new Float64Array(K), q = new Float64Array(K), g = new Float64Array(K); let ph = 0, p2 = 0, jit = 0, lg = 0, f = 0, env = 0, am = 0, rph = 0, mx = 1e-6, brown = 0;
  for (let i = 0; i < N; i++) {
    if (!(i & 63)) { const t = i / N; jit += (Math.random() - 0.5) * (o.j || 0.05) - jit * 0.12; f = at(o.f, t) * (1 + jit); env = at(o.e, t); am = at(o.r || 0, t); for (let k = 0; k < K; k++) { const r = Math.exp(-PI * o.F[k][1] / SR); c[k] = 2 * r * Math.cos(2 * PI * at(o.F[k][0], t) * (1 + jit * 0.4) / SR); q[k] = r * r; g[k] = o.F[k][2] * (1 - r); } }
    ph += f / SR; if (ph >= 1) ph -= 1; p2 += f * 0.5 / SR; if (p2 >= 1) p2 -= 1; rph += (o.rf || 27) * (1 + jit * 3) / SR;
    const s1 = ph < 0.6 ? Math.sin(PI * ph / 0.6) : 0, s2 = p2 < 0.45 ? Math.sin(PI * p2 / 0.45) : 0, gl = s1 * s1 + (o.low || 0) * s2 * s2, w = Math.random() * 2 - 1; brown += (w - brown) * 0.3;
    let s = (gl - lg * 0.82) * (1 - am * (0.5 + 0.5 * Math.sin(2 * PI * rph))) + brown * (o.n || 0) * (0.35 + 0.65 * s1); lg = gl; let v = 0;
    for (let k = 0; k < K; k++) { const y = s * g[k] + c[k] * y1[k] - q[k] * y2[k]; y2[k] = y1[k]; y1[k] = y; v += y; }
    v = v * env; out[i] = v; if (v > mx) mx = v; else if (-v > mx) mx = -v;
  }
  const d = o.d || 1; for (let i = 0; i < N; i++) out[i] = Math.tanh(out[i] / mx * d) / Math.tanh(d) * 0.9; return out;
}
/* 噪音：濾過的雜訊，bp 頻率曲線、w 寬度、e 音量曲線 */
function hiss(dur, o) { const N = dur * SR | 0, out = new Float32Array(N); let y1 = 0, y2 = 0, c = 0, q = 0, e = 0, mx = 1e-6; for (let i = 0; i < N; i++) { if (!(i & 31)) { const t = i / N, r = Math.exp(-PI * at(o.w, t) / SR); c = 2 * r * Math.cos(2 * PI * at(o.bp, t) / SR); q = r * r; e = at(o.e, t) * (o.grain ? 0.35 + 0.65 * Math.pow(Math.random(), o.grain) : 1); } const y = (Math.random() * 2 - 1) + c * y1 - q * y2; y2 = y1; y1 = y; out[i] = y * e; mx = Math.max(mx, Math.abs(out[i])); } for (let i = 0; i < N; i++) out[i] *= 0.9 / mx; return out; }
/* 一串喀喀聲（骨頭、咬碎、爆裂） */
function clicks(dur, n, o) { const N = dur * SR | 0, out = new Float32Array(N); for (let k = 0; k < n; k++) { const t0 = (o.at ? o.at(k / n) : Math.random()) * 0.86 * N | 0, f = o.lo + Math.random() * (o.hi - o.lo), a = (0.35 + Math.random() * 0.65), D = (o.len || 0.012) * (0.6 + Math.random()) * SR; for (let i = 0; i < D * 5 && t0 + i < N; i++) { const e = Math.exp(-i / D); out[t0 + i] += a * e * (Math.sin(2 * PI * f * i / SR) * 0.6 + (Math.random() * 2 - 1) * 0.7 * Math.exp(-i / (D * 0.35))); } } return norm(out); }
const norm = a => { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= 0.9 / m; return a; };
const mix = (...L) => { const N = Math.max(...L.map(l => l[0].length + ((l[2] || 0) * SR | 0))), o = new Float32Array(N); for (const [b, g, d] of L) { const s = (d || 0) * SR | 0; for (let i = 0; i < b.length; i++) o[i + s] += b[i] * g; } return norm(o); };
const AH = [[[[0, 520], [0.5, 640], [1, 480]], 90, 1], [[[0, 980], [0.5, 1150], [1, 900]], 110, 0.7], [2350, 190, 0.25]], OO = [[[[0, 360], [0.6, 450], [1, 340]], 80, 1], [[[0, 760], [0.6, 860], [1, 700]], 100, 0.6], [2200, 200, 0.12]], EH = [[[[0, 480], [0.4, 720], [1, 560]], 100, 1], [[[0, 1500], [0.4, 1750], [1, 1500]], 140, 0.6], [2700, 220, 0.35]];
const MAKE = {
  groan1: () => vox(2.1, { f: [[0, 92], [0.3, 78], [0.7, 88], [1, 64]], F: AH, n: 0.5, r: 0.55, rf: 24, j: 0.06, e: [[0, 0], [0.15, 0.8], [0.6, 1], [1, 0]], d: 1.6, low: 0.5 }),
  groan2: () => vox(1.7, { f: [[0, 120], [0.4, 108], [1, 84]], F: OO, n: 0.35, r: 0.35, rf: 19, j: 0.07, e: [[0, 0], [0.2, 1], [0.7, 0.7], [1, 0]], d: 1.4, low: 0.3 }),
  groan3: () => vox(2.6, { f: [[0, 70], [0.5, 96], [1, 60]], F: AH, n: 0.9, r: 0.75, rf: 31, j: 0.05, e: [[0, 0], [0.3, 0.7], [0.5, 1], [0.8, 0.5], [1, 0]], d: 1.9, low: 0.7 }),
  groanf: () => vox(1.9, { f: [[0, 178], [0.35, 208], [1, 142]], F: EH, n: 0.7, r: 0.6, rf: 28, j: 0.08, e: [[0, 0], [0.2, 0.9], [0.65, 0.8], [1, 0]], d: 1.7, low: 0.6 }),
  alert1: () => vox(1.3, { f: [[0, 95], [0.35, 178], [0.6, 160], [1, 105]], F: AH, n: 0.6, r: 0.6, rf: 34, j: 0.07, e: [[0, 0], [0.12, 1], [0.7, 0.9], [1, 0]], d: 2.6, low: 0.5 }),
  alertf: () => vox(1.35, { f: [[0, 190], [0.3, 372], [0.65, 330], [1, 210]], F: EH, n: 0.8, r: 0.55, rf: 41, j: 0.08, e: [[0, 0], [0.15, 1], [0.7, 0.8], [1, 0]], d: 2.4, low: 0.6 }),
  breath: () => mix([hiss(1.9, { bp: [[0, 700], [0.45, 1200], [0.55, 600], [1, 420]], w: 500, e: [[0, 0], [0.25, 0.6], [0.45, 0.1], [0.65, 1], [1, 0]], grain: 0.5 }), 1], [vox(1.1, { f: 58, F: OO, n: 0.9, r: 0.9, rf: 13, j: 0.1, e: [[0, 0], [0.4, 1], [1, 0]] }), 0.45, 0.7]),
  hurt1: () => vox(0.5, { f: [[0, 170], [0.3, 140], [1, 80]], F: AH, n: 0.7, r: 0.5, rf: 38, j: 0.08, e: [[0, 0.2], [0.08, 1], [0.5, 0.6], [1, 0]], d: 2.6, low: 0.4 }),
  hurtf: () => vox(0.5, { f: [[0, 320], [0.3, 270], [1, 170]], F: EH, n: 0.7, r: 0.5, rf: 38, j: 0.08, e: [[0, 0.2], [0.08, 1], [0.5, 0.6], [1, 0]], d: 2.4, low: 0.4 }),
  die: () => mix([vox(1.5, { f: [[0, 118], [0.3, 82], [1, 44]], F: OO, n: 1, r: [[0, 0.4], [1, 1]], rf: 15, j: 0.09, e: [[0, 0.3], [0.1, 1], [0.6, 0.55], [1, 0]], d: 1.8, low: 0.8 }), 1], [clicks(1.3, 16, { lo: 180, hi: 520, len: 0.016, at: t => 0.15 + t * 0.85 }), 0.35]),
  bite: () => mix([hiss(0.42, { bp: [[0, 900], [0.4, 380], [1, 260]], w: 420, e: [[0, 0], [0.1, 1], [0.35, 0.35], [0.5, 0.8], [1, 0]], grain: 1.2 }), 1], [clicks(0.34, 9, { lo: 500, hi: 1900, len: 0.006 }), 0.75], [vox(0.4, { f: 92, F: OO, n: 0.8, r: 0.8, rf: 30, e: [[0, 0], [0.2, 1], [1, 0]] }), 0.4]),
  chew: () => mix([hiss(0.8, { bp: [[0, 420], [0.5, 800], [1, 340]], w: 360, e: [[0, 0], [0.12, 0.9], [0.3, 0.1], [0.5, 1], [0.7, 0.1], [0.85, 0.5], [1, 0]], grain: 1.6 }), 1], [clicks(0.8, 7, { lo: 300, hi: 1100, len: 0.008 }), 0.4]),
  bone: () => clicks(0.55, 13, { lo: 700, hi: 2600, len: 0.0045, at: t => t * t }),
  snap: () => mix([clicks(0.2, 5, { lo: 500, hi: 1500, len: 0.01, at: t => t * 0.4 }), 1], [hiss(0.25, { bp: 350, w: 300, e: [[0, 1], [1, 0]] }), 0.6]),
  drag: () => hiss(0.55, { bp: [[0, 1500], [0.6, 2300], [1, 1700]], w: 1500, e: [[0, 0], [0.2, 0.7], [0.6, 1], [1, 0]], grain: 2 }),
  scuff: () => hiss(0.16, { bp: [[0, 1100], [1, 500]], w: 700, e: [[0, 0.4], [0.15, 1], [1, 0]] }),
  flop: () => mix([hiss(0.35, { bp: 130, w: 110, e: [[0, 1], [0.3, 0.5], [1, 0]] }), 1], [hiss(0.2, { bp: 700, w: 600, e: [[0, 1], [1, 0]] }), 0.35]),
  // 大型怪物
  broar: () => mix([vox(2.9, { f: [[0, 52], [0.2, 92], [0.55, 80], [1, 38]], F: [[[[0, 260], [0.25, 560], [0.7, 480], [1, 240]], 110, 1], [[[0, 700], [0.3, 980], [1, 640]], 160, 0.7], [1900, 300, 0.3]], n: 1.1, r: 0.75, rf: 33, j: 0.06, e: [[0, 0], [0.1, 0.8], [0.3, 1], [0.7, 0.9], [1, 0]], d: 4.5, low: 1 }), 1], [vox(2.7, { f: [[0, 130], [0.25, 236], [0.6, 190], [1, 92]], F: AH, n: 0.9, r: 0.7, rf: 47, j: 0.1, e: [[0, 0], [0.2, 1], [0.7, 0.6], [1, 0]], d: 3 }), 0.42, 0.05]),
  bgrunt: () => vox(0.95, { f: [[0, 74], [0.3, 60], [1, 40]], F: [[330, 90, 1], [760, 130, 0.6], [1700, 260, 0.2]], n: 0.9, r: 0.8, rf: 21, j: 0.06, e: [[0, 0], [0.12, 1], [0.6, 0.6], [1, 0]], d: 3, low: 1 }),
  bbreath: () => mix([hiss(2.2, { bp: [[0, 260], [0.4, 480], [0.55, 240], [1, 180]], w: 240, e: [[0, 0], [0.25, 0.7], [0.45, 0.1], [0.65, 1], [1, 0]], grain: 0.4 }), 1], [vox(1.2, { f: 42, F: [[240, 80, 1], [620, 120, 0.5]], n: 0.8, r: 0.9, rf: 11, j: 0.08, e: [[0, 0], [0.4, 1], [1, 0]], low: 1 }), 0.7, 0.9]),
  shriek: () => mix([vox(1.9, { f: [[0, 260], [0.18, 610], [0.5, 520], [0.8, 680], [1, 240]], F: [[[[0, 700], [0.3, 1250], [1, 800]], 170, 1], [[[0, 1900], [0.3, 2500], [1, 1800]], 240, 0.8], [3600, 400, 0.5]], n: 0.9, r: 0.8, rf: 39, j: 0.12, e: [[0, 0], [0.1, 0.9], [0.4, 1], [0.8, 0.8], [1, 0]], d: 2.6, low: 0.9 }), 1], [vox(1.8, { f: [[0, 70], [0.3, 120], [1, 60]], F: OO, n: 1, r: 0.9, rf: 23, e: [[0, 0], [0.2, 1], [1, 0]], d: 2, low: 1 }), 0.5]),
  rattle: () => mix([clicks(1.5, 34, { lo: 350, hi: 900, len: 0.007, at: t => 0.05 + t * 0.9 }), 1], [vox(1.5, { f: 49, F: OO, n: 0.8, r: 1, rf: 17, e: [[0, 0], [0.3, 1], [1, 0]], low: 1 }), 0.6]),
  spit: () => mix([hiss(0.7, { bp: [[0, 320], [0.35, 1500], [1, 600]], w: 700, e: [[0, 0], [0.25, 1], [0.5, 0.5], [1, 0]], grain: 0.8 }), 1], [clicks(0.6, 10, { lo: 160, hi: 420, len: 0.02 }), 0.6]),
  sizzle: () => mix([hiss(1.6, { bp: [[0, 900], [0.1, 2600], [1, 3800]], w: 1600, e: [[0, 1], [0.08, 0.5], [1, 0]], grain: 1.1 }), 1], [clicks(1.4, 20, { lo: 200, hi: 700, len: 0.014, at: t => t * t }), 0.5]),
  burst: () => mix([hiss(0.9, { bp: [[0, 240], [0.3, 700], [1, 300]], w: 500, e: [[0, 1], [0.2, 0.7], [1, 0]], grain: 0.7 }), 1], [clicks(0.8, 22, { lo: 140, hi: 520, len: 0.018 }), 0.7]),
  /* 第二批怪物（beasts.js）：三頭犬三重的低吼、嚎叫、咬；噴火；戰馬尖嘶、馬蹄；巨怪的吼聲、觸手的黏滑聲；樓梯怪的水泥碎裂聲、尖叫 */
  hgrowl: () => mix([vox(1.5, { f: [[0, 66], [0.4, 74], [1, 58]], F: [[300, 90, 1], [720, 140, 0.6], [1600, 240, 0.25]], n: 1, r: 0.92, rf: 19, j: 0.07, e: [[0, 0], [0.15, 1], [0.7, 0.8], [1, 0]], d: 3.5, low: 1 }), 1], [vox(1.4, { f: [[0, 82], [0.5, 90], [1, 70]], F: [[360, 100, 1], [820, 150, 0.5]], n: 1, r: 0.9, rf: 23, j: 0.08, e: [[0, 0], [0.2, 1], [1, 0]], d: 3, low: 0.8 }), 0.7, 0.12], [vox(1.3, { f: [[0, 58], [1, 52]], F: [[260, 80, 1], [640, 120, 0.5]], n: 1.1, r: 0.95, rf: 15, e: [[0, 0], [0.25, 1], [1, 0]], d: 3.5, low: 1 }), 0.6, 0.22]),
  hhowl: () => mix([vox(2.6, { f: [[0, 170], [0.25, 390], [0.6, 360], [1, 210]], F: OO, n: 0.5, r: 0.35, rf: 31, j: 0.05, e: [[0, 0], [0.15, 0.9], [0.7, 1], [1, 0]], d: 2.2, low: 0.4 }), 1], [vox(2.4, { f: [[0, 150], [0.3, 340], [0.65, 310], [1, 180]], F: OO, n: 0.6, r: 0.4, rf: 27, e: [[0, 0], [0.2, 1], [1, 0]], d: 2.4, low: 0.5 }), 0.75, 0.18], [vox(2.2, { f: [[0, 120], [0.3, 280], [1, 150]], F: AH, n: 0.8, r: 0.6, rf: 22, e: [[0, 0], [0.25, 1], [1, 0]], d: 2.8, low: 0.8 }), 0.55, 0.32]),
  hbite: () => mix([vox(0.42, { f: [[0, 150], [0.3, 110], [1, 70]], F: AH, n: 1, r: 0.8, rf: 25, e: [[0, 0], [0.1, 1], [1, 0]], d: 4, low: 1 }), 1], [clicks(0.3, 4, { lo: 600, hi: 1600, len: 0.012, at: t => 0.3 + t * 0.4 }), 0.9], [vox(0.4, { f: [[0, 130], [1, 80]], F: AH, n: 1, r: 0.8, e: [[0, 0], [0.1, 1], [1, 0]], d: 4, low: 1 }), 0.7, 0.09]),
  fire: () => mix([hiss(1.7, { bp: [[0, 500], [0.15, 1100], [1, 700]], w: 1600, e: [[0, 0], [0.12, 1], [0.8, 0.8], [1, 0]], grain: 1.2 }), 1], [hiss(1.7, { bp: 140, w: 160, e: [[0, 0], [0.15, 1], [0.85, 0.9], [1, 0]] }), 0.9], [clicks(1.5, 24, { lo: 300, hi: 1200, len: 0.01 }), 0.35]),
  neigh: () => mix([vox(1.8, { f: [[0, 420], [0.12, 980], [0.35, 760], [0.6, 880], [0.85, 520], [1, 300]], F: [[[[0, 800], [0.3, 1400], [1, 900]], 180, 1], [[[0, 2100], [0.3, 2700], [1, 1900]], 260, 0.7], [3800, 400, 0.4]], n: 0.8, r: 0.95, rf: 13, j: 0.1, e: [[0, 0], [0.08, 1], [0.6, 0.8], [1, 0]], d: 3, low: 0.5 }), 1], [vox(1.7, { f: [[0, 110], [0.3, 190], [1, 90]], F: OO, n: 1.1, r: 0.9, rf: 17, e: [[0, 0], [0.15, 1], [1, 0]], d: 2.5, low: 1 }), 0.55, 0.06]),
  hoof: () => mix([clicks(0.12, 2, { lo: 700, hi: 1400, len: 0.008, at: t => t * 0.1 }), 1], [hiss(0.2, { bp: 120, w: 90, e: [[0, 1], [0.2, 0.6], [1, 0]] }), 1.1]),
  troar: () => mix([vox(3.8, { f: [[0, 34], [0.2, 58], [0.55, 50], [1, 28]], F: [[[[0, 200], [0.3, 420], [0.7, 360], [1, 180]], 100, 1], [[[0, 520], [0.3, 760], [1, 480]], 150, 0.7], [1300, 260, 0.3]], n: 1.3, r: 0.85, rf: 24, j: 0.06, e: [[0, 0], [0.12, 0.8], [0.35, 1], [0.75, 0.9], [1, 0]], d: 5, low: 1 }), 1], [vox(3.4, { f: [[0, 88], [0.3, 140], [1, 70]], F: OO, n: 1.2, r: 0.97, rf: 11, e: [[0, 0], [0.25, 1], [0.8, 0.7], [1, 0]], d: 3.5, low: 1 }), 0.6, 0.2], [hiss(3.4, { bp: 90, w: 80, e: [[0, 0], [0.3, 1], [1, 0]] }), 0.6, 0.1]),
  slurp: () => mix([hiss(0.7, { bp: [[0, 380], [0.4, 1300], [1, 600]], w: 500, e: [[0, 0], [0.2, 1], [0.6, 0.6], [1, 0]], grain: 1.3 }), 1], [clicks(0.6, 14, { lo: 150, hi: 600, len: 0.025 }), 0.8]),
  crack: () => mix([clicks(1.1, 34, { lo: 900, hi: 4200, len: 0.005, at: t => t * t * 0.9 }), 1], [hiss(1.1, { bp: 260, w: 260, e: [[0, 0], [0.3, 0.8], [0.8, 1], [1, 0]] }), 0.8], [clicks(1, 10, { lo: 140, hi: 400, len: 0.03 }), 0.6]),
  sshriek: () => mix([vox(1.6, { f: [[0, 190], [0.15, 560], [0.5, 470], [0.8, 620], [1, 200]], F: [[[[0, 600], [0.3, 1100], [1, 700]], 160, 1], [[[0, 1600], [0.3, 2300], [1, 1500]], 220, 0.8], [3300, 380, 0.5]], n: 1, r: 0.85, rf: 41, j: 0.12, e: [[0, 0], [0.1, 1], [0.7, 0.8], [1, 0]], d: 3, low: 0.7 }), 1], [clicks(1.5, 18, { lo: 300, hi: 2000, len: 0.008 }), 0.6]),
};
US.gen = { vox, hiss, clicks, mix, norm }; US.add = (k, fn) => { MAKE[k] = fn; }; /* 新怪物自己的聲音（名字是「種類_什麼聲音」）：那一種快出現了才算 */
US.want = id => { for (const k in MAKE) if (k.indexOf(id + '_') === 0 && !US.names.includes(k)) { US.names.push(k); US.ready = false; US.slow = true; } };
US.drop = id => { US.names = US.names.filter(k => { if (k.indexOf(id + '_')) return true; delete US.buf[k]; return false; }); };
US.make = k => { const a = MAKE[k] && MAKE[k](); if (!a) return null; if (!Sfx.ctx) return a; const b = Sfx.ctx.createBuffer(1, a.length, SR); b.copyToChannel(a, 0); return US.buf[k] = b; };
US.names = Object.keys(MAKE);
/* 每次呼叫算一種；全部算好回傳 true */
US.warm = function () { if (!Sfx.ctx) return false; if (US.slow) { const t = performance.now(); if (t < (US.nx || 0)) return false; US.nx = t + 250; } /* 玩到一半才加的：每四分之一秒算一種，不會卡一下 */ for (const k of US.names) if (!US.buf[k]) { US.make(k); return false; } return US.ready = true; };
/* 播放：k 哪一種、x z 位置、o {v 音量、r 快慢（音高）、far 聽得到多遠} */
US.play = function (k, x, z, o) {
  o = o || {}; US.played[k] = (US.played[k] || 0) + 1; if (!Sfx.ctx || (US.live >= US.max && !o.must)) return null;
  const c = G.camera, p = c ? c.position : G.player, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), far = o.far || 34; if (d > far * 1.6) return null;
  const b = US.buf[k] || US.make(k), n = d / far, g = (o.v === undefined ? 0.5 : o.v) / (1 + 9 * n * n) * Math.max(0, 1 - Math.max(0, n - 1) / 0.6); if (g < 0.01) return null;
  const A = Sfx.ctx, s = A.createBufferSource(), v = A.createGain(), lp = A.createBiquadFilter(); s.buffer = b; s.playbackRate.value = (o.r || 1) * (0.94 + Math.random() * 0.12); v.gain.value = g; lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 9000 / (1 + d / 9) + (o.must ? 600 : 0)); s.connect(lp); lp.connect(v);
  if (A.createStereoPanner && c) { const e = c.matrixWorld.elements, pn = A.createStereoPanner(), side = d > 0.3 ? (dx * e[0] + dz * e[2]) / d : 0; pn.pan.value = Math.max(-0.85, Math.min(0.85, side * Math.min(1, d / 3))); v.connect(pn); pn.connect(Sfx.out); US.lastPan = pn.pan.value; } else v.connect(Sfx.out);
  US.live++; s.onended = () => { US.live--; try { v.disconnect(); } catch (e) { /* 已經斷開 */ } }; s.start(); US.lastGain = g; return s;
};
if (typeof module !== 'undefined') module.exports = { MAKE, SR };
})();
