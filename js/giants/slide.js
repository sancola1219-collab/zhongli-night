'use strict';
/* 溜滑梯屍象（slide）：老公園的磨石子大象溜滑梯活過來，到扶手頂約 7.5 公尺高，長鼻子就是滑道。雕塑在 tools/undead/giants/slide.js。
   前半是動作（看模型的工具也會載入），後半是行為。
   招式：長鼻貼地橫掃、長鼻舉過頭再往下砸（前面一長條）、把人鏟進滑道裡捲起來舉高再甩出去、一隻前腳抬高踩下來、低頭慢慢加速撞過去（撞到房子自己暈）。
   弱點兩個：左邊畫的眼睛下面那隻真的眼睛、肚子底下裂開發紅光的肉。打在磨石子上只有碎石。
   鼻子：七節，每節記「往左幾弧度 az、往上幾弧度 el」，用彈簧追，越尾端越軟，所以甩起來會拖尾；最後再把碰到地的抬高。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.quad) return;
const { smooth, lerp, sat, clamp, frac } = BM.u, sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, hyp = Math.hypot, PI = Math.PI, atan2 = Math.atan2;
const WIND = 1.35, VMAX = 9.6, ACC = 4.2, LEN = 27, PIV = [0, 3.7, -2.05], NT = 7; // 衝之前準備幾秒、最快、每秒快多少、衝多遠；身體繞後腿的髖部轉；鼻子幾節
const pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u));
const GRAB = { dur: 5.0, a: 0.95, at: 1.3, lift: 2.0, thr: 3.95 }; // 捲人：開始往前鏟、鏟到、舉到頂、甩出去（秒）

/* 磨石子的小石粒（會重複的小圖，大約 1.4 公尺一格）：有稜有角的大石粒、中石粒、水泥的細砂。
   紅綠＝凹凸、藍＝比底色亮多少、透明那一格＝偏紅褐還是偏墨綠。只有寫了 meta.det 第五個值的怪物用得到 */
let STN = null; BM.detStone = function () {
  if (STN) return STN; const N = 256, a = new Uint8Array(N * N * 4), h = new Float32Array(N * N), B = new Float32Array(N * N).fill(0.5), H = new Float32Array(N * N).fill(0.5); let sd = 11; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const COL = [[0.98, 0.5], [0.98, 0.52], [0.86, 0.62], [0.14, 1], [0.05, 0.5], [0.16, 0.34], [0.52, 0.92], [0.2, 0.6]]; // 白、白、米、紅褐、黑、墨綠、土黃、灰褐
  const lay = (n, r0, k, up) => { const c = []; for (let i = 0; i < n * n; i++) { const t = rn() * PI, q = COL[floor(rn() * 7.99)]; c.push({ x: rn(), y: rn(), r: r0 * (0.62 + 0.6 * rn()), q, P: Array.from({ length: 6 }, (_, j) => { const w = t + j * PI / 3 + (rn() - 0.5) * 0.7; return [cos(w), sin(w), 0.72 + 0.4 * rn()]; }) }); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * n, v = y / N * n, X0 = floor(u), Y0 = floor(v); let bd = 9, bc = null; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = c[((Y0 + j + n) % n) * n + (X0 + i + n) % n], dx = X0 + i + 0.18 + o.x * 0.64 - u, dy = Y0 + j + 0.18 + o.y * 0.64 - v; let d = -9; for (const p of o.P) d = max(d, (dx * p[0] + dy * p[1]) / p[2]); d -= o.r; if (d < bd) { bd = d; bc = o; } } const w = smooth(0.7, -0.7, bd * N / n) * k, i = y * N + x; B[i] = lerp(B[i], bc.q[0], w); H[i] = lerp(H[i], bc.q[1], w); h[i] += w * up; } };
  lay(30, 0.27, 0.62, 0.25); lay(13, 0.34, 0.86, 0.5); { const g = new Float32Array(N * N); for (let i = 0; i < N * N; i++) g[i] = rn() - 0.5; for (let i = 0; i < N * N; i++) { const q = g[i] * 0.6 + g[(i + 1) % (N * N)] * 0.4; B[i] += q * 0.1; h[i] += q * 0.35; } } // 水泥的細砂
  let m = 0; for (const x of B) m += x / (N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (i, j) => h[((y + j + N) % N) * N + (x + i + N) % N], gx = (at(1, 0) - at(-1, 0)) * 0.8, gy = (at(0, 1) - at(0, -1)) * 0.8, l = hyp(gx, gy, 1), i = y * N + x; a[i * 4] = (-gx / l * 0.5 + 0.5) * 255; a[i * 4 + 1] = (-gy / l * 0.5 + 0.5) * 255; a[i * 4 + 2] = clamp(B[i] + 0.5 - m, 0, 1) * 255; a[i * 4 + 3] = clamp(H[i], 0, 1) * 255; }
  STN = new THREE.DataTexture(a, N, N, THREE.RGBAFormat); STN.wrapS = STN.wrapT = THREE.RepeatWrapping; STN.magFilter = THREE.LinearFilter; STN.minFilter = THREE.LinearMipmapLinearFilter; STN.generateMipmaps = true; STN.anisotropy = 4; STN.needsUpdate = true; return STN;
};

/* ================= 腳（做法同貨櫃犀） ================= */
const FI = { LH: 0, RH: 1, LF: 2, RF: 3 }, FN = ['LH', 'RH', 'LF', 'RF'];
const spot = (r, ft, ox, oz) => { const c = cos(r.yaw), s = sin(r.yaw), x = (ft.home[0] + ox) * r.s, z = (ft.home[1] + oz) * r.s; return [r.x + c * x + s * z, r.z - s * x + c * z]; };
/* 踩踏的腳要落在哪裡（身體座標）：照著瞄準的人，太近太遠、太裡面太外面就踩在腿伸得到的地方 */
const land = (r, A) => { const sd = A.side || 1, a = A.aim; let x = 1.2 * sd, z = 3.4; if (a) { const c = cos(r.yaw), s = sin(r.yaw), dx = (a.x - r.x) / r.s, dz = (a.z - r.z) / r.s; x = dx * c - dz * s; z = dx * s + dz * c; } return { x: sd * clamp(x * sd, 0.45, 2.1), z: clamp(z - 0.25, 2.5, 4.0) }; };
/* 跨一步：t0 秒開始、T 秒跨完，落在家的旁邊（ox, oz）。落地以後就釘在那裡 */
function step(r, A, n, t, t0, T, ox, oz, lift, shape) {
  if (t < t0) return; const ft = r.feet[FI[n]], K = A.fs || (A.fs = {}), k = n + t0, q = K[k] || (K[k] = { x: ft.x, y: ft.y, z: ft.z }); if (q.ok) return; const u = (t - t0) / T, w = spot(r, ft, ox, oz), g = r.gy(w[0], w[1]);
  if (u >= 1) { q.ok = 1; ft.x = w[0]; ft.z = w[1]; ft.y = g; ft.sw = false; ft.s = 0; r.landed.push(ft); return; }
  const e = smooth(0.03, 0.86, u); ft.x = lerp(q.x, w[0], e); ft.z = lerp(q.z, w[1], e); ft.y = lerp(q.y, g, e) + lift * r.s * (shape ? shape(u) : sin(PI * u)); ft.sw = true; ft.s = min(0.97, u);
}

/* ================= 鼻子的姿勢：每一節往上幾弧度（0＝平的、負的＝往下、大於 1.57＝往後捲） ================= */
const EL = {
  back: [-0.3, 0.5, 1.15, 1.65, 2.0, 2.2, 2.3], // 舉過頭、往後捲
  slam: [-0.75, -1.05, -1.15, -1.05, -0.8, -0.6, -0.5], // 砸下來（碰地的那幾節會自己貼平）
  low: [-1.0, -1.12, -1.05, -0.82, -0.42, -0.1, 0.02], // 貼著地掃
  cock: [-0.9, -0.85, -0.55, -0.2, 0.15, 0.45, 0.7], // 掃之前先收到旁邊、尾端翹起來
  tuck: [-1.15, -1.45, -1.7, -1.55, -0.9, -0.2, 0.1], // 往自己腳邊收
  curl: [-0.85, -0.75, -0.4, 0.2, 1.45, 2.75, 4.05], // 末端三節往內捲一圈，把人圈住
  high: [-0.35, 0.3, 0.75, 0.95, 2.15, 3.4, 4.7], // 圈著人舉高
  haul: [-0.3, 0.6, 1.3, 1.85, 3.0, 4.2, 5.45], // 圈著人往後拉（要丟之前）
  tuckin: [-1.25, -1.3, -0.75, 0.25, 1.4, 2.6, 3.8], // 往內捲緊、收在兩根象牙中間（踩人、撞人）
  toss: [-0.2, 0.3, 0.52, 0.48, 0.3, 0.12, -0.05], // 甩出去
  near: [-1.0, -1.3, -1.5, -1.4, -0.9, 0.05, 1.0], // 人就在面前：收回來、尾端翹著
  horn: [-0.35, 0.25, 0.85, 1.25, 1.25, 0.85, 0.35], // 抬成 S 形，吼
};
/* 把好幾個姿勢照比例混在一起：mixT(X, [['back', 0.4], …], az, 硬度) */
const mixT = (X, L, az, k) => { const T = X.tr; for (const [n, w] of L) if (w > 0) for (let i = 0; i < NT; i++) T.el[i] = lerp(T.el[i], EL[n][i], w); if (az !== undefined) for (let i = 0; i < NT; i++) T.az[i] += az * AZW[i]; if (k) T.k = k; };
const AZW = [0.1, 0.32, 0.56, 0.76, 0.92, 1.02, 1.1];

/* ================= 出招的姿勢 ================= */
function act(r, A, X) {
  const u = A.u, t = A.t, sd = A.side || 1; const tk = r.st.tk, nr = tk ? sat(tk.nr || 0) : 0; /* 人站很近時鼻子本來就收著，出招從那個樣子開始 */ X.tr = { el: tk ? tk.E0.map((e, i) => lerp(e, EL.near[i], nr)) : EL.low.slice(), az: [0, 0, 0, 0, 0, 0, 0], k: 1, d: 0.62 };
  if (A.k === 'die') return fall(r, A, X, t); X.pit += r.st.tfix || 0;
  if (MAN[A.k] && (A.k !== 'charge' || t < WIND)) { if (!A.on) { A.on = 1; A.air = FN.filter((n, i) => r.feet[i].y - r.gy(r.feet[i].x, r.feet[i].z) > 0.03); } for (const n of A.air) step(r, A, n, t, 0, 0.3, 0, 0, 0.2, u => sin(PI * Math.pow(u, 0.8))); } // 出招那一刻還在半空中的腳先放下來
  if (A.k === 'charge') { // 往後坐、低頭、耳朵張開、一隻前腳在地上重重跺兩下 → 慢慢加速
    const w = pulse(t, 0, 0.45, WIND - 0.12, WIND + 0.35), run = smooth(WIND - 0.15, WIND + 0.5, t), stp = A.run === undefined ? 0 : pulse(t, A.run, A.run + 0.25, A.run + 0.7, A.run + 1.25), go = run * (A.run === undefined ? 1 : 1 - smooth(A.run + 0.1, A.run + 0.8, t)), g = go * smooth(2, 7, X.v), c = X.cyc, bp = A.bump === undefined ? 0 : pulse(t, A.bump, A.bump + 0.05, A.bump + 0.12, A.bump + 0.6); /* 撞到東西那一下的頓挫 */
    X.crouch += 0.34 * w + 0.5 * go * smooth(0.5, 4, X.v) + 0.3 * stp + 0.12 * bp; X.fwd += -0.6 * w + 0.35 * pulse(t, WIND - 0.06, WIND + 0.2, WIND + 0.5, WIND + 1.0) - 0.35 * stp - 0.5 * bp; X.pit += 0.09 * w + 0.1 * g - 0.1 * stp + 0.06 * bp; X.lift += g * 0.08 * cos(c * 2) * r.s; X.rol += g * 0.05 * sin(c);
    if (t < WIND) for (const [t0, T] of [[0.2, 0.42], [0.72, 0.42]]) step(r, A, sd > 0 ? 'LF' : 'RF', t, t0, T, 0, 0, 0.75, q => smooth(0, 0.55, q) * (1 - smooth(0.8, 1, q))); { const k = max(0, sin((t - 0.2) / 0.52 * PI)) * (t < WIND ? w : 0); X.rol -= sd * 0.05 * k; }
    X.headP = [[sin(t * 5.5) * 0.09 * w * (1 - run), 0.52 * max(w, go) - 0.35 * stp + 0.05 * g * sin(c * 2 + 0.8) - 0.4 * bp, max(w, max(go, stp))]]; X.jaw = [0.45 * go + 0.3 * w + 0.5 * stp]; X.ear = 0.85 * max(w, go); mixT(X, [['tuckin', max(w * 0.95, go)]], 0, 1.4); X.tr.bend = 1.3; X.inhale = w;
  } else if (A.k === 'crash') { // 撞上去：頭被頂回來、鼻子往前甩出去拍在牆上，前腳軟掉跪著晃，最後甩甩頭
    const k = pulse(t, 0.3, 0.85, 2.3, 2.95), hit = pulse(t, 0, 0.07, 0.18, 0.55), sh = pulse(t, 2.35, 2.5, 2.9, 3.15); X.fwd += -0.45 * hit - 0.55 * pulse(t, 0.1, 0.5, 2.3, 3.0); X.pit += 0.11 * hit + 0.12 * k - 0.05 * pulse(t, 0.3, 0.45, 0.5, 0.8); X.lift += 0.2 * hit * r.s; X.crouch += 0.72 * k + 0.15 * hit; X.rol += sin(t * 2.1) * 0.07 * k; X.spineYaw += sin(t * 2.1 + 0.8) * 0.06 * k;
    X.headP = [[sin(t * 1.9) * 0.28 * k + sin((t - 2.35) * 17) * 0.28 * sh, -0.5 * hit + (0.2 + 0.06 * sin(t * 3.1)) * k - 0.12 * sh, 1 - smooth(2.95, 3.2, t)]]; X.jaw = [0.8 * hit + 0.4 * k]; X.ear = -0.3 * k + 0.6 * hit; mixT(X, [['toss', 0.8 * hit]], sin(t * 1.9 - 0.6) * 0.5 * k, hit > 0.2 ? 2.2 : 0.7);
  } else if (A.k === 'sweep') { // 重心和鼻子先甩到反方向、停一下 → 整個身體轉過來，鼻子貼著地從一邊掃到另一邊 → 甩過頭，再慢慢拖回來
    const w = pulse(u, 0.01, 0.26, 0.4, 0.45), go = smooth(0.4, 0.5, u), out = 1 - smooth(0.66, 0.95, u), az = sd * (1.45 * smooth(0.01, 0.27, u) - 3.1 * smooth(0.405, 0.555, u)) * out, lo = pulse(u, 0.36, 0.43, 0.6, 0.85); X.rol += sd * (0.1 * w - 0.13 * pulse(u, 0.42, 0.5, 0.58, 0.85)); X.spineYaw += sd * (0.2 * w - 0.24 * pulse(u, 0.42, 0.52, 0.62, 0.92)); X.crouch += 0.22 * w + 0.4 * pulse(u, 0.4, 0.48, 0.6, 0.9); X.fwd += -0.35 * w + 0.3 * pulse(u, 0.4, 0.5, 0.6, 0.9); X.pit += 0.03 * lo;
    X.headP = [[sd * (0.5 * w - 0.55 * pulse(u, 0.41, 0.52, 0.62, 0.92)), 0.06 * w + 0.16 * lo, 1 - smooth(0.9, 1, u)]]; X.jaw = [0.25 * w + 0.6 * pulse(u, 0.4, 0.47, 0.6, 0.75)]; X.ear = 0.4 * w + 0.3 * go * out;
    mixT(X, [['cock', w], ['low', lo]], az, u > 0.4 && u < 0.62 ? 5 : u < 0.4 ? 1.7 : 0.9); step(r, A, sd > 0 ? 'RF' : 'LF', t, A.dur * 0.1, A.dur * 0.16, -sd * 0.3, 0.12, 0.42); step(r, A, sd > 0 ? 'RF' : 'LF', t, A.dur * 0.76, A.dur * 0.16, 0, 0, 0.36);
  } else if (A.k === 'slam') { // 前半身抬起來、鼻子舉過頭往後捲、停一下 → 整條往前砸平 → 彈一下，趴在地上喘 → 拖回來
    const up = smooth(0.02, 0.34, u) * (1 - smooth(0.43, 0.485, u)), dn = smooth(0.435, 0.49, u) * (1 - smooth(0.74, 0.94, u)), jolt = pulse(u, 0.485, 0.5, 0.51, 0.58); X.rear += 0.31 * up; X.crouch += 0.2 * pulse(u, 0, 0.08, 0.1, 0.24) + 0.12 * up + 0.55 * dn; X.fwd += -0.45 * up + 0.35 * dn; X.pit += 0.075 * dn + 0.02 * jolt; X.lift += 0.09 * jolt * r.s;
    X.headP = [[0, -0.42 * up + 0.42 * dn - 0.1 * jolt, 1 - smooth(0.92, 1, u)]]; X.jaw = [0.7 * up + 0.3 * dn]; X.ear = 0.7 * up - 0.35 * dn; X.inhale = up;
    mixT(X, [['back', up], ['slam', dn]], sd * 0.12 * sin(u * 6) * up, u > 0.43 && u < 0.56 ? 6 : u < 0.43 ? 1.5 : 0.9); step(r, A, 'LF', t, A.dur * 0.1, A.dur * 0.39, 0.1, 0.34, 1.5, q => smooth(0, 0.5, q) * (1 - smooth(0.86, 1, q))); step(r, A, 'RF', t, A.dur * 0.075, A.dur * 0.425, -0.1, 0.24, 1.15, q => smooth(0.05, 0.55, q) * (1 - smooth(0.87, 1, q))); step(r, A, 'LF', t, A.dur * 0.76, A.dur * 0.1, 0, 0, 0.34); step(r, A, 'RF', t, A.dur * 0.88, A.dur * 0.1, 0, 0, 0.34);
  } else if (A.k === 'grab') { // 鼻子先收到自己腳邊、出口貼地 → 往前鏟到人腳下 → 捲起來把人夾在滑道裡 → 舉高晃一晃 → 往後拉、甩出去
    const Q2 = GRAB, got = A.got !== undefined || r.st.demoGrab, w = pulse(t, 0, 0.6, Q2.a, Q2.a + 0.16), sc = pulse(t, Q2.a, Q2.at - 0.05, Q2.at + 0.1, Q2.at + (got ? 0.4 : 0.9)), cu = got ? pulse(t, Q2.at, Q2.at + 0.32, Q2.lift - 0.35, Q2.lift) : 0, hi = got ? pulse(t, Q2.lift - 0.4, Q2.lift + 0.1, 3.2, 3.5) : 0, bk = got ? pulse(t, 3.05, 3.58, 3.7, 3.84) : 0, th = got ? pulse(t, 3.72, 3.92, 4.15, 4.8) : 0;
    X.crouch += 0.3 * w + 0.5 * sc + 0.3 * cu + 0.24 * hi + 0.36 * bk + 0.25 * th; X.fwd += -0.45 * w + 0.5 * sc - 0.3 * bk + 0.35 * th; X.pit += 0.02 * w + 0.075 * sc + 0.04 * th; X.rear += 0.06 * hi + 0.09 * bk; X.rol += sin(t * 4.2) * 0.035 * hi;
    X.headP = [[sin(t * 4.2) * 0.12 * hi, 0.2 * w + 0.34 * sc + 0.1 * cu - 0.3 * hi - 0.42 * bk + 0.15 * th, 1 - smooth(4.7, 5, t)]]; X.jaw = [0.2 * w + 0.5 * sc + 0.7 * hi + 0.6 * th]; X.ear = 0.5 * w + 0.8 * hi + 0.4 * th;
    X.tr.bend = 1.36; mixT(X, [['tuck', w], ['low', sc], ['curl', cu], ['high', hi], ['haul', bk], ['toss', th]], sin(t * 4.2 - 0.5) * 0.16 * hi, th > 0.02 && t < 4.2 ? 6 : sc > 0.3 ? 4 : cu > 0.02 && t < Q2.at + 0.4 ? 3.2 : got ? 2 : 1.4);
    step(r, A, sd > 0 ? 'LF' : 'RF', t, Q2.a, 0.34, 0, 0.42, 0.42); step(r, A, sd > 0 ? 'LF' : 'RF', t, 4.4, 0.42, 0, 0, 0.36);
  } else if (A.k === 'stomp') { // 前半身整個抬起來，一隻前腳舉到胸口高（另一隻也離地縮著）、鼻子往內捲緊收到旁邊，停一下 → 整隻往前壓，照著那個人踩下去 → 沉下去停一下
    const D = A.dur, w = smooth(0.02, 0.29, u) * (1 - smooth(0.44, 0.515, u)), dr = smooth(0.43, 0.52, u) * (1 - smooth(0.68, 0.92, u)), hit = smooth(0.505, 0.53, u) * (1 - smooth(0.66, 0.95, u)), jo = pulse(u, 0.515, 0.53, 0.535, 0.6), n = sd > 0 ? 'LF' : 'RF', o = sd > 0 ? 'RF' : 'LF', q9 = land(r, A);
    X.rol += sd * (0.12 * w - 0.1 * hit); X.rear += 0.36 * w; X.crouch += 0.2 * pulse(u, 0, 0.07, 0.09, 0.2) + 0.2 * w + 0.52 * dr; X.fwd += -0.35 * w + 0.7 * dr; X.pit += 0.05 * dr + 0.03 * jo; X.lift += 0.08 * jo * r.s; X.spineYaw += sd * (0.1 * w - 0.07 * dr);
    step(r, A, o, t, D * 0.08, D * 0.41, 0, 0.3, 1.25, q => smooth(0.05, 0.5, q) * (1 - smooth(0.84, 1, q))); step(r, A, n, t, D * 0.06, D * 0.46, q9.x - sd * r.feet[FI[n]].home[0] * sd, q9.z - r.feet[FI[n]].home[1], 2.9, q => smooth(0, 0.5, q) * (1 - smooth(0.86, 1, q)) + 0.025 * sin(t * 24) * pulse(q, 0.5, 0.58, 0.78, 0.86)); step(r, A, n, t, D * 0.74, D * 0.13, 0, 0, 0.4); step(r, A, o, t, D * 0.88, D * 0.11, 0, 0, 0.3);
    { const f = r.feet[FI[n]]; if (f.sw && u < 0.54) f.s = 0.5 * smooth(0.05, 0.9, f.y - r.gy(f.x, f.z)); } X.headP = [[-sd * 0.2 * w + sd * 0.12 * dr, 0.2 * w + 0.36 * dr - 0.12 * jo, 1 - smooth(0.9, 1, u)]]; X.jaw = [0.6 * w + 0.25 * hit]; X.ear = 0.9 * w - 0.3 * hit; X.tr.bend = 1.3; mixT(X, [['tuckin', max(w, dr)]], -sd * 0.5 * max(w, dr * 0.8), 1.8);
  } else if (A.k === 'bellow') { // 鼻子抬成 S 形、耳朵張開大吼
    const k = pulse(u, 0, 0.26, 0.76, 1), op = pulse(u, 0.2, 0.32, 0.72, 0.92); X.rear += 0.06 * k; X.crouch += 0.12 * pulse(u, 0, 0.1, 0.12, 0.3) + 0.24 * k; X.headP = [[sin(t * 4.4) * 0.09 * op, 0.18 * pulse(u, 0, 0.09, 0.12, 0.24) - 0.4 * k, max(k, 0.01)]]; X.jaw = [op]; X.inhale = k; X.ear = k + 0.15 * sin(t * 9) * op; mixT(X, [['horn', k]], sin(t * 4.4 - 0.6) * 0.3 * op, 1.6);
  } else if (A.k === 'stagger') { const k = sin(PI * sat(u)); X.fwd -= k * 0.4 * (A.back || 1); X.rol -= sd * 0.085 * k; X.crouch += 0.2 * k; X.headP = [[sd * 0.32 * k, -0.3 * k, k]]; X.jaw = [0.7 * k]; X.ear = 0.5 * k; mixT(X, [['horn', 0.45 * k]], -sd * 0.9 * k, 1.2); }
}
/* 站著出的招：四隻腳踩定，自己寫什麼時候跨 */
const MAN = { charge: 1, crash: 1, sweep: 1, slam: 1, grab: 1, stomp: 1, bellow: 1, stagger: 1, die: 1 }, STAND = { f: () => 0.4, duty: 1, off: { LH: 0, RH: 0, LF: 0, RF: 0 }, lift: 0, bob: 0 };

/* ================= 倒下 =================
   前膝先跪地（小腿和腳掌往後折在旁邊）→ 肩膀著地、後腿軟掉、往一邊倒 → 側面整個貼地，下面的扶手壓彎 → 再沉一下，耳朵蓋下來、上面那兩隻腳慢慢垂下來，鼻子最後才癱平。
   身體離地多高用模型真正的點算（做法同貨櫃犀）。 */
const FT = new Float64Array(9), T0 = 1.05, T1 = 2.7, KN = 0.75; // KN：跪下時腳掌往後折多遠
function hull(d) {
  if (d.slHull) return d.slHull; const A = d.A, b = d.bi, O = []; if (!A || !A.pos || !A.si) return d.slHull = [[1.7, 4.4, 0], [-1.7, 4.4, 0], [1, 7.2, 1], [-1, 7.2, 1], [0, 2.9, 0], [1.6, 4.5, -2.2], [-1.6, 4.5, -2.2]];
  const ok = new Set(['pelvis', 'spine', 'spine1', 'spine2', 'clavL', 'clavR'].map(n => b[n])), V = [], P = A.pos; for (let i = 0; i < P.length / 4; i++) { let k = 0; for (let j = 1; j < 4; j++) if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; if (ok.has(A.si[i * 4 + k])) V.push([P[i * 4] / 32767 * d.half + d.c[0], P[i * 4 + 1] / 32767 * d.half + d.c[1], P[i * 4 + 2] / 32767 * d.half + d.c[2]]); }
  const S = new Set(); for (let pit = -0.15; pit < 0.45; pit += 0.1) for (let a = -2; a <= 2.001; a += 0.1) { BM.m.eul(FT, 0, 0, pit, a); let m = 1e9, bi = 0; for (let i = 0; i < V.length; i++) { const v = V[i], y = FT[3] * v[0] + FT[4] * v[1] + FT[5] * v[2]; if (y < m) { m = y; bi = i; } } S.add(bi); } for (const i of S) O.push(V[i]); return d.slHull = O;
}
function lowest(H, pit, rol) { BM.m.eul(FT, 0, 0, pit, rol); let m = 1e9, k = 0; for (const v of H) { const y = PIV[1] + FT[3] * (v[0] - PIV[0]) + FT[4] * (v[1] - PIV[1]) + FT[5] * (v[2] - PIV[2]); if (y < m) { m = y; k = v[1] > 6.2 ? 1 : 0; } } return [-m, k]; }
const rest = () => 1.86; // 翻到背上的平台邊也快碰到地（扶手會壓彎）
const rollAt = (D, t) => { const k = sat((t - T0) / (T1 - T0)); return D.A * Math.pow(k, 1.6) * (1.35 - 0.35 * k); };
function bodyPt(r, X, x, y, z) { const s = r.s, c = cos(r.yaw), q = sin(r.yaw), a = x - PIV[0], b = y - PIV[1], e = z - PIV[2]; BM.m.eul(FT, 0, 0, X.pit, X.rol); const lx = (FT[0] * a + FT[1] * b + FT[2] * e + PIV[0]) * s, ly = (FT[3] * a + FT[4] * b + FT[5] * e + PIV[1]) * s, lz = (FT[6] * a + FT[7] * b + FT[8] * e + PIV[2] + X.fwd) * s; return { x: r.x + c * lx + q * lz, y: r.gy(r.x, r.z) + X.lift + ly, z: r.z - q * lx + c * lz }; }
function fall(r, A, X, t) {
  const st = r.st, D = st.fall, side = D.side, s = r.s, H = hull(r.def), kf = smooth(0.1, 0.8, t), kr = smooth(1.3, 2.05, t), sk = st.sink = 0.07 * smooth(T1 - 0.05, T1 + 0.06, t) + 0.07 * smooth(T1 + 0.5, T1 + 0.66, t), /* 落地後再沉一下 */ ro = rollAt(D, t), bo = t > T1 ? exp(-(t - T1) * 4.5) * abs(sin((t - T1) * 8)) * 0.07 : 0, rol = -side * (ro - bo), pit = 0.33 * kf * (1 + 0.12 * pulse(t, 0.72, 0.84, 0.86, 1.1)) * (1 - 0.95 * smooth(1.3, 2.2, t)) - 0.05 * smooth(1.4, T1, t);
  const L = max(lowest(H, pit, rol)[0], -(0.12 * kf + 3.6 * kr)) - sk; X.pit = pit; X.rol = rol; X.rear = 0; X.crouch = 0; X.fwd = 0.4 * kf; X.lift = L * s; X.spineYaw = side * 0.06 * smooth(T1, T1 + 0.5, t); X.flex = 0;
  const dl = max(0, ro - D.ro) * (PIV[1] + L) * 0.8 * s; D.ro = ro; D.x += cos(r.yaw) * side * dl; D.z -= sin(r.yaw) * side * dl; r.x = D.x; r.z = D.z; // 翻的時候整隻往那一邊滾過去
  const dr = smooth(T1 - 0.25, T1 + 1.0, t) + (t > T1 + 0.9 ? exp(-(t - T1 - 0.9) * 5) * sin((t - T1 - 0.9) * 10) * -0.05 : 0), up = side > 0 ? 'R' : 'L', dn = side > 0 ? 'L' : 'R'; Q.wristBend = 1.95; Q.hockBend = 1.3;
  for (const ft of r.feet) { ft.sw = true; ft.s = 0.5 * (ft.L.hind ? kr : smooth(0.08, 0.7, t)); }
  const wU = smooth(0.4, 1.0, ro), wD = smooth(0.55, 1.35, ro), lay = (n, x, y, z, w, k) => { const ft = r.feet[FI[n]], bk = ft.L.hind ? -0.5 * kr : KN * smooth(0.2, 0.78, t), q0 = D.ft[FI[n]], q = [q0[0] - sin(r.yaw) * bk * s, q0[1] - cos(r.yaw) * bk * s, q0[2]], hp = 0.4 * s * (ft.L.hind ? sin(PI * ft.s) * 0.4 : 0.55 * pulse(t, 0.1, 0.42, 0.45, 0.8) + 0.95 * smooth(0.45, 0.78, t)), o = bodyPt(r, X, x, y, z), g = r.gy(o.x, o.z); ft.x = lerp(q[0], o.x, w); ft.z = lerp(q[1], o.z, w); ft.y = max(r.gy(ft.x, ft.z) + hp, lerp(q[2] + hp, n[0] === dn ? g + 0.34 * s : max(g + 0.08, o.y - ft.h0 * s), w)); ft.s = lerp(ft.s, k, w); };
  lay(dn + 'F', side * 1.35, 0.8, 1.9, wD, 0.3); lay(dn + 'H', side * 1.35, 0.75, -1.5, wD, 0.3); lay(up + 'F', side * lerp(-0.9, 1.25, dr * dr), lerp(1.3, 0.7, dr), lerp(2.7, 3.1, dr), wU, lerp(0.34, 0.22, dr)); lay(up + 'H', side * lerp(-0.8, 1.2, dr * dr), lerp(1.2, 0.75, dr), lerp(-1.6, -3.2, dr), wU, lerp(0.34, 0.22, dr));
  X.jaw = [0.9 * pulse(t, 0, 0.2, 0.8, 1.5) + 0.4 * smooth(1.6, 2.8, t)]; X.headP = [[0, -0.32 * pulse(t, 0, 0.18, 0.3, 0.7) + 0.3 * smooth(0.5, 1.1, t) * (1 - smooth(1.4, 2.4, t)), 1]]; X.dead = t; X.ear = 0.5 * pulse(t, 0, 0.15, 0.4, 1.0);
  { const w = pulse(t, 0, 0.22, 0.4, 0.8), T = X.tr; mixT(X, [['horn', w], ['slam', smooth(0.5, 1.0, t)]], side * (-0.5 * w + 0.3 * smooth(1.3, 2.6, t) + 0.45 * smooth(T1 + 0.4, T1 + 1.7, t)), t < 1.1 ? 1.6 : 0.7); T.d = 0.75; const up9 = pulse(t, T1 - 0.7, T1 - 0.1, T1 + 0.35, T1 + 1.2); for (let i = 0; i < NT; i++) T.el[i] = lerp(T.el[i], i < 3 ? -1.2 : -0.9, smooth(0.9, 1.6, t) * (i < 3 ? 1 : 0.7)) + up9 * [0, 0.2, 0.55, 0.95, 1.2, 1.35, 1.5][i]; } /* 身體落地時鼻子被甩起來，最後才癱下去 */
  if (t > 0.75 && !D.h1) { D.h1 = 1; r.stepped = 1; r.landed.push(r.feet[2], r.feet[3]); } if (t > T1 && !D.h2) { D.h2 = 1; if (r.rag) r.rag.hit = 4; }
}
/* 頭的哪些點不可以穿到地底下：[骨頭, x, y, z, 半徑] */
const HPT = [['jaw', 0, 3.9, 4.35, 0.3], ['jaw', 0, 3.95, 3.7, 0.5], ['head', 0, 5.6, 3.3, 1.15], ['head', 1.0, 5.0, 3.72, 0.5], ['head', -1.0, 5.0, 3.72, 0.5], ['neck1', 0, 5.3, 2.6, 1.15], ['head', 1.46, 3.92, 5.5, 0.22], ['head', -1.42, 3.88, 5.1, 0.22], ['head', 0.86, 6.7, 3.0, 0.2], ['head', -0.86, 6.7, 3.0, 0.2]], HO = {};
const clear = r => { let m = 9; for (const q of HPT) { const o = r.at(q[0], [q[1], q[2], q[3]], HO); m = min(m, o.y - q[4] * r.s - r.gy(o.x, o.z)); } return m; };

/* ================= 鼻子 ================= */
const KT = [105, 88, 72, 58, 47, 38, 31], TE = new Float64Array(9);
function trunk(r, X, dt, b) {
  const st = r.st, J = r.def.J, s = r.s, K = st.tk || (st.tk = mkTrunk(r.def)), T = X.tr, h = b.head * 9, R0 = r.R, dead = X.dead, hy = atan2(R0[h + 2], R0[h + 8]), hp = -Math.asin(clamp(R0[h + 5], -1, 1)), dy = ((hy - r.yaw + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI, hr = atan2(R0[h + 3], R0[h + 4]); // 頭現在朝哪裡、歪多少（歪：頭頂倒向哪邊）
  if (!T && !dead) { const L = r.look, d = L ? hyp(L.x - r.x, L.z - r.z) / s : 99; K.nr = BM.spr(K, 'nr', 1 - smooth(7.4, 10.2, d), 14, 7, dt); }
  const wk = smooth(0.2, 1.6, X.v), ph = st.ph * 2 * PI; let px, py, pz, lift = 0;
  for (let i = 0; i < NT; i++) {
    const id = b['trunk' + i], w = 1 - i / (NT - 1), sway = (1 - w) * (0.13 * sin(st.breath * 0.9 - i * 0.55) * (1 - wk) + 0.5 * wk * sin(ph - i * 0.55 + 0.2)) * (dead ? 0 : 1), kk = KT[i] * (T ? T.k : 1), dd = 2 * Math.sqrt(kk) * (T ? T.d : 0.7);
    const gaz = (T ? T.az[i] : 0) + dy * (0.25 + 0.75 * w * w) * (T && T.k > 3 ? 0.8 : 1) + sway + (dead ? 0 : -clamp(st.yr * 0.18, -0.35, 0.35) * (1 - w)), gel = (T ? T.el[i] : lerp(K.E0[i], EL.near[i], sat(K.nr || 0))) - hp * w * w * (T && T.k > 1 ? 0.35 : 0.8) + (dead ? 0 : 0.05 * (1 - w) * sin(st.breath * 1.3 - i * 0.5) + 0.13 * wk * (0.3 + 0.7 * (1 - w)) * sin(2 * ph - i * 0.7));
    let az = BM.spr(K, 'a' + i, gaz, kk, dd, dt), el = BM.spr(K, 'e' + i, gel, kk, dd, dt); if (dead && i < 3) { const a9 = [R0[h + 1] * sin(K.E0[i]) + R0[h + 2] * cos(K.E0[i]), R0[h + 4] * sin(K.E0[i]) + R0[h + 5] * cos(K.E0[i]), R0[h + 7] * sin(K.E0[i]) + R0[h + 8] * cos(K.E0[i])], q = abs(sin(hr)) * [0.88, 0.6, 0.3][i], z9 = atan2(a9[0], a9[2]) - r.yaw; az += atan2(sin(z9 - az), cos(z9 - az)) * q; el = lerp(el, Math.asin(clamp(a9[1], -1, 1)), q); K.az = i ? K.az : az; K.el = i ? K.el : el; } /* 頭側躺：根部順著頭的方向長出去 */ else if (i < 2) az = clamp(az - dy, -[0.16, 0.45][i], [0.16, 0.45][i]) + dy; /* 根部兩邊有象牙，不能彎太多 */
    if (i) { az = clamp(az, K.az - 0.62, K.az + 0.62); const mb = T && T.bend && i > 2 ? T.bend : 1.0; el = clamp(el, K.el - mb, K.el + mb); } // 一節最多彎這麼多，滑道板才不會互相穿過去
    const rl = dead ? hr * Math.pow(w, 1.4) : hr * w; r.rot(id, 0, 0, 0); r.fk(id); if (!i) { px = r.p[id * 3]; py = r.p[id * 3 + 1]; pz = r.p[id * 3 + 2]; }
    const L = K.L[i] * s, yw = r.yaw + az, hb = (0.42 + 0.24 * sat(abs(el - K.el) * 1.5) + 0.5 * abs(sin(rl)) + (i === NT - 1 ? 0.03 : 0) - (dead ? (st.uL || 0) + 0.11 * smooth(1.6, 2.6, dead) * sat((i - 1) / 2) - 0.05 * (1 - smooth(1.2, 1.6, dead)) : 0)) * s, ex = px + sin(yw) * cos(el) * L, ez = pz + cos(yw) * cos(el) * L, gy = r.gy(ex, ez) + hb * max(0.7, cos(el)); // 碰到地就抬高、貼著地
    if (py + sin(el) * L < gy && cos(el) > -0.2) { let q = Math.asin(clamp((gy - py) / L, -1, 1)); q = Math.asin(clamp((r.gy(ex, ez) + hb * max(0.7, cos(max(q, -0.6))) - py) / L, -1, 1)); if (q > el) { if (i > 2) lift = max(lift, -(K['e' + i + 'V'] || 0)); el = min(q, el + 1.6); K['e' + i] = lerp(K['e' + i], el, 0.5); if (K['e' + i + 'V'] < 0) K['e' + i + 'V'] *= -0.12; } }
    K.az = az; K.el = el; if (!dead) BM.m.eul(R0, id * 9, yw, -(el - K.E0[i]), rl); else { const m = id * 9, c = cos(K.E0[i]), q = sin(K.E0[i]); BM.m.eul(R0, m, yw, -el, rl); for (let j = 0; j < 9; j += 3) { const u = R0[m + j + 1], w9 = R0[m + j + 2]; R0[m + j + 1] = c * u + q * w9; R0[m + j + 2] = c * w9 - q * u; } } /* 死了：頭整個側躺，每一節繞著自己的軸歪 */ r.done[id] = 1; const nx = i < NT - 1 ? b['trunk' + (i + 1)] : -1; if (nx >= 0) { r.fk(nx); px = r.p[nx * 3]; py = r.p[nx * 3 + 1]; pz = r.p[nx * 3 + 2]; }
  }
  K.slap = lift; // 砸到地的力道（給聲音和灰塵用）
}
function mkTrunk(d) { const K = { E0: [], L: [], az: 0, el: 0 }, J = d.J, b = d.bi; for (let i = 0; i < NT; i++) { const a = b['trunk' + i] * 3, t = d.meta.tip['trunk' + i], c = i < NT - 1 ? b['trunk' + (i + 1)] * 3 : -1, dy = (c >= 0 ? J[c + 1] : t[1]) - J[a + 1], dz = (c >= 0 ? J[c + 2] : t[2]) - J[a + 2]; K.E0.push(atan2(dy, dz)); K.L.push(hyp(dy, dz)); K['a' + i] = 0; K['e' + i] = K.E0[i]; } return K; }

/* 每一格：走路時一步一沉、重心左右移；頭、耳朵、眼睛、肚子、鼻子 */
function extra(r, X, dt, chain, b) {
  const st = r.st, v = X.v, s = r.s, H = st.heads[0], dead = st.dead, wk = smooth(0.15, 1, v), fast = smooth(3, 7, v), T = r.look, A = r.act; if (!st.tk) st.tk = mkTrunk(r.def);
  if (!dead) {
    let fy = 0, hy = 0; for (const f of r.feet) { const g = f.sw ? r.gy(f.x, f.z) : f.y; if (f.L.hind) hy += g / 2; else fy += g / 2; } const sl = atan2(fy - hy, st.span * s);
    st.shV = (st.shV || 0) + 40 * ((0.17 * wk * (1 - fast) + 0.1 * fast + 2.0 * sin(sl)) / 0.05) * dt; st.rolV = (st.rolV || 0) + cos(2 * PI * (st.ph - 0.835)) * 2.3 * wk * (1 - smooth(2.6, 4.5, v)) * dt; if (!A) { H.pV = (H.pV || 0) + cos(4 * PI * st.ph + 0.6) * 7.5 * wk * dt; H.yV = (H.yV || 0) + cos(2 * PI * st.ph + 1.2) * 3.4 * wk * dt; st.pitV = (st.pitV || 0) + cos(4 * PI * st.ph - 0.6) * 1.3 * wk * dt; } X.spineYaw += sin(2 * PI * st.ph + 0.5) * 0.06 * wk * (1 - fast);
    if (T) { const L = st.lk || (st.lk = { x: T.x, y: T.y, z: T.z }), k = 1 - exp(-dt * 2.2), n0 = b.neck0 * 3, y0 = r.p[n0 + 1], d = hyp(T.x - r.p[n0], T.z - r.p[n0 + 2]), ty = max(T.y, y0 - 0.42 * d); L.x += (T.x - L.x) * k; L.y += (ty - L.y) * k; L.z += (T.z - L.z) * k; if (!X.headT) X.headT = [L]; } else { st.lk = null; if (!X.headP) { st.iy = (st.iy || 0) + ((H.dy || 0) * 0.7 - (st.iy || 0)) * (1 - exp(-dt * 1.0)); X.headP = [[st.iy, 0.04 + sin(st.breath * 0.7) * 0.05, 1]]; } }
    for (const f of r.landed) { const k = 0.5 + min(1.2, v * 0.12); st.eV = (st.eV || 0) + 1.6 * k; st.byV = (st.byV || 0) - 1.1 * k; }
  }
  /* 頭：死掉或低頭的招式，不可以插進地裡 */
  const n0 = b.neck0, ids = [b.neck0, b.neck1, b.head], W = Q.neckW, base = chain[n0]; chain[n0] = () => { base(); if (!dead && !(A && MAN[A.k])) return; const pose = (yaw, pit, tw) => { for (let k = 0; k < 3; k++) { r.rot(ids[k], yaw * W[k], pit * W[k], -yaw * W[k] * 0.25 + tw * 0.33); r.fk(ids[k]); } r.rot(b.jaw, 0, max(-0.05, H.j) * Q.jawMax, 0); r.fk(b.jaw); };
    if (!dead) { if (clear(r) > 0.03) return; let a = -1.0, c = 0; for (let i = 0; i < 6; i++) { const m = (a + c) / 2; pose(H.y, H.p + m, 0); if (clear(r) < 0.03) c = m; else a = m; } pose(H.y, H.p + a, 0); return; }
    const D = st.fall, t = X.dead, sd = D.side, lie = smooth(0.7, 1.5, D.ro), py = sd * (0.12 * lie + 0.55 * smooth(T1 - 0.25, T1 + 0.3, t)), sy = -sd * 0.55 * lie, go = k => pose(H.y * (1 - lie) + lerp(sy, py, k), lerp(H.p, 0.14, lie) - (1 - k) * 0.8 * (1 - lie), -sd * 0.3 * smooth(T1 - 0.2, T1 + 0.3, t) * k); const cl = 0.01 - (st.sink || 0); go(1); if (clear(r) < cl) { let a = 0, c = 1; for (let i = 0; i < 7; i++) { const m = (a + c) / 2; go(m); if (clear(r) < cl) c = m; else a = m; } go(a); } };
  chain[b.trunk0] = () => trunk(r, X, dt, b);
  /* 跪下時腳掌跟著小腿往後翻（腳趾朝下、腳底朝後），之後就軟軟地掛著 */
  if (dead) for (const n of ['L', 'R']) { const i = chain[b['clav' + n]] ? b['clav' + n] : b['arm' + n], g = b['grip' + n], bs = chain[i], f = r.feet[FI[n + 'F']]; if (bs && f) chain[i] = () => { bs(); const k = 0.6 * smooth(0.25, 0.72, X.dead) + 0.3 * smooth(1.6, 2.4, X.dead); r.rot(g, 0, -(1 - k) * Q.wristBend * sin(PI * (f.s || 0)), 0); r.fk(g); r.done[g] = 1; }; }
  /* 倒下時壓在底下的扶手往上折彎，上面的震歪一點 */
  if (dead) for (const [n, sg] of [['L', 1], ['R', -1]]) for (let k = 0; k < 3; k++) { const i = b['rail' + k + n]; if (i === undefined) continue; const w = st.fall.side === sg ? smooth(1.2, 1.7, st.fall.ro) * [0.95, 0.75, 1.1][k] : 0.12 * smooth(T1, T1 + 0.12, X.dead) * (k - 0.6); chain[i] = () => { r.rot(i, w * 0.25 * (k - 1), 0, sg * w); r.fk(i); r.done[i] = 1; }; }
  /* 耳朵：根部的筋拉著，平常慢慢搧；外面那片慢半拍 */
  st.fl = (st.fl || 0) + dt * (A ? 1.6 : 0.75 + 0.25 * v); const fw = Math.pow(max(0, sin(st.fl * 1.7)), 3) * (dead ? 0 : 0.42) + (dead ? 0 : 0.2 * wk * (1 - fast) * (A ? 0 : 1) * sin(4 * PI * st.ph - 1.4)), eg = dead ? -0.25 * smooth(0.5, 2, X.dead || 0) : (X.ear || 0) * 0.62 + fw - 0.1 * fast * (X.ear ? 0 : 1);
  for (const [n, sg] of [['L', 1], ['R', -1]]) { const i = b['ear' + n], j = b['ear1' + n], side = dead ? st.fall.side : 0, dn = side === sg; chain[i] = () => { const e0 = st['er' + n] || 0, e = clamp(BM.spr(st, 'er' + n, eg * (n === 'R' ? 0.86 : 1) + (dn ? -1.3 * smooth(0.5, 1.3, st.fall.ro) : 0) + (st.eV || 0) * 0.02 * (n === 'R' ? -1 : 1), 55, 6.5, dt), dn ? -1.5 : -0.35, 1.0), ev = (e - e0) / max(dt, 1e-3), l = clamp(BM.spr(st, 'eq' + n, -ev * 0.09, 70, 5, dt), -0.4, 0.4); r.rot(i, -sg * e, 0, sg * 0.05 * sin(st.fl * 1.7 + sg)); r.fk(i); r.done[i] = 1; r.rot(j, -sg * (l + (dn ? -0.3 * smooth(0.5, 1.3, st.fall.ro) : 0)), 0, sg * l * 0.2); r.fk(j); r.done[j] = 1; }; } st.eV = (st.eV || 0) * exp(-dt * 7);
  /* 真的眼睛：會轉、會一下一下跳著看 */
  if (b.eye !== undefined) chain[b.eye] = () => { if ((st.sT = (st.sT || 0) - dt) <= 0) { st.sT = 0.35 + Math.random() * 1.3; st.sy = (Math.random() - 0.5) * 0.4; st.sp = (Math.random() - 0.5) * 0.24; } const k = 1 - exp(-dt * 26); let gy2 = -0.12 + (st.sy || 0), gp = st.sp || 0; if (T && !dead) { const o = b.eye * 3, dx = T.x - r.p[o], dz = T.z - r.p[o + 2], a = atan2(dx, dz) - r.yaw - H.y, c = ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; gy2 = clamp(c - 0.96, -0.5, 0.4) + (st.sy || 0) * 0.25; gp = 0.18 + (st.sp || 0) * 0.3; } if (dead) { gy2 = 0.1; gp = -0.34; } st.ey = lerp(st.ey || 0, gy2, k); st.ep = lerp(st.ep || 0, gp, k); r.rot(b.eye, st.ey, st.ep, 0); r.fk(b.eye); r.done[b.eye] = 1; };
  /* 肚子裡的內臟：一上一下晃、慢慢鼓起來；死了就不跳、光暗掉 */
  const by = clamp(BM.spr(st, 'by', 0, 60, 4, dt), -0.12, 0.12), rate = dead ? 0.9 * (1 - smooth(0.6, 3.4, st.deadT)) : A && (A.k === 'crash' || A.k === 'charge') ? 1.5 : 0.8; st.hb = (st.hb || 0) + dt * rate; const p = frac(st.hb), g = (a, w) => exp(-(((p - a) / w) ** 2)); st.beat = (g(0.14, 0.1) + 0.55 * g(0.42, 0.12)) * (dead ? 1 - smooth(2.4, 3.8, st.deadT) : 1); st.live = dead ? 1 - 0.95 * smooth(1.2, 4.0, st.deadT) : 1; st.emK = st.live * (0.75 + 0.42 * st.beat); if (r.emU) r.emU.value = st.emK;
  chain[b.belly] = () => { r.rot(b.belly, 0, by, -(st.rol || 0) * 1.2); r.fk(b.belly); r.p[b.belly * 3 + 1] += (dead ? 0 : by) * s; r.done[b.belly] = 1; }; r.sc[b.belly] = 1 + 0.045 * st.beat;
}

const leg = (n, hind) => { const s = n[0]; return hind ? { n, hind: 1, ch: ['thigh' + s, 'calf' + s, 'foot' + s, 'toe' + s] } : { n, clav: 'clav' + s, ch: ['arm' + s, 'fore' + s, 'hand' + s, 'grip' + s] }; };
const Q = {
  root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: PIV, legs: [leg('LH', 1), leg('RH', 1), leg('LF'), leg('RF')], necks: [['neck0', 'neck1', 'head', 'jaw']], neckW: [0.36, 0.34, 0.3],
  jawMax: 0.36, runPit: 0.02, leanK: 0.6, neckK: 40, neckD: 10, reactK: 0.3, breath: 1.3, act, extra
}, GAIT = { gait: [2.6, 5], hockBend: 0.72, wristBend: 1.0, settle: 0.35, maxStride: 3.2,
  walk: { f: v => 0.3 + 0.13 * v + 0.12 * max(0, v - 1.4), duty: 0.7, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.5, bob: 0.1 }, trot: { f: v => 0.42 + 0.2 * v, duty: 0.5, off: { LH: 0, LF: 0.22, RH: 0.5, RF: 0.72 }, lift: 0.6, bob: 0.07 }, gallop: { f: v => 0.62 + 0.13 * v, duty: 0.37, off: { LH: 0, LF: 0.2, RH: 0.5, RF: 0.7 }, lift: 0.75, bob: 0.1 } };
Object.assign(Q, GAIT);
const ctl = BM.quad(Q), pose0 = ctl.pose;
ctl.die = function (r, v) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), vx = v && v.vx || 0, vz = v && v.vz || 0, side = vx * c - vz * s >= 0 ? 1 : -1; st.dead = true; st.deadT = 0; st.fall = { side, x: r.x, z: r.z, ro: 0, ft: r.feet.map(f => [f.x, f.z, f.y]), A: rest(r.def, side) }; r.look = null; r.landed.length = 0; };
ctl.pose = function (r, dt, v) {
  const st = r.st; Object.assign(Q, GAIT); const tw = min(1.2, abs(st.yr || 0)); if (tw > 0.05) Q.walk = Object.assign({}, GAIT.walk, { f: v => GAIT.walk.f(v) + 0.9 * tw }); // 轉身時多踏幾步
  if (st.dead) { for (const T of st.ropes) { T.stiff = 0; if (T.nm === 'tail') T.r = 0.26; } /* 死了就整條垂到地上 */ st.deadT += dt; r.landed.length = 0; if (st.deadT > T1 + 6) r.frozen = true; r.act = { k: 'die', t: st.deadT, u: 0, dur: 9, on: 1, air: [] }; }
  const A = r.act, man = A && MAN[A.k] && (A.k !== 'charge' || A.t < WIND);
  { let a = 0, h = 0, a2 = 0, h2 = 0; if (man) for (const f of r.feet) { const g = r.gy(f.x, f.z); if (f.L.hind) { h += f.y / 2; h2 += g / 2; } else { a += f.y / 2; a2 += g / 2; } } st.tfix = atan2(a - h, st.span * r.s) - atan2(a2 - h2, st.span * r.s); } // 抬起來的腳不算地形，不然腳一抬整個身體就跟著往後仰
  if (man) { Q.walk = Q.trot = Q.gallop = STAND; Q.settle = Q.maxStride = 99; for (const f of r.feet) f.sw = false; } // 踩定：步法停下來，腳由 act 自己擺
  else if (A && A.k === 'charge' && !A.go) { A.go = 1; st.ph = 0.1; for (const f of r.feet) { f.armed = true; f.sw = false; } }
  pose0.call(this, r, dt, v); if (man) for (const f of r.feet) f.armed = false; if (st.dead) { r.act = null; under(r); } else plant(r); return true;
};
/* 踩著的腳掌維持落地時的方向，身體轉身時腳尖不會在地上掃；抬起來才慢慢轉到新的方向 */
function plant(r) {
  const st = r.st, b = r.def.bi, ang = a => atan2(sin(a), cos(a));
  for (const f of r.feet) {
    const up = f.sw || f.y - r.gy(f.x, f.z) > 0.03; if (f.yw === undefined || abs(ang(r.yaw - f.yw)) > 1.2) f.yw = r.yaw;
    if (up) { const goal = r.yaw + clamp(st.yr * 0.5, -0.4, 0.4), k = f.sw ? f.s || 0 : 0.12; if (!f.up) f.y0 = f.yw; f.yw = f.sw ? f.y0 + ang(goal - f.y0) * smooth(0, 0.92, k) : f.yw + ang(r.yaw - f.yw) * k; }
    f.up = up; const d = clamp(ang(f.yw - r.yaw), -0.6, 0.6); f.yw = r.yaw + d; if (abs(d) < 1e-4) continue;
    const c = cos(d), s = sin(d), a = b[f.L.ch[2]], e = b[f.L.ch[3]], R = r.R, X0 = r.p[e * 3], Z0 = r.p[e * 3 + 2];
    for (const i of [a, e]) { const m = i * 9; for (let q = 0; q < 3; q++) { const x = R[m + q], z = R[m + 6 + q]; R[m + q] = c * x + s * z; R[m + 6 + q] = -s * x + c * z; } }
    { const x = r.p[a * 3] - X0, z = r.p[a * 3 + 2] - Z0; r.p[a * 3] = X0 + c * x + s * z; r.p[a * 3 + 2] = Z0 - s * x + c * z; }
  }
}
/* 倒下時腿被壓在身體底下：整隻跟著墊高，不會插進地裡（只看腿和腳最外面的點） */
const LP = {};
function under(r) {
  const d = r.def, A = d.A; if (!A || !A.pos || !A.si) return; let L = d.slLeg;
  if (!L) { // 每一根骨頭挑最外面的四十個點，用真正的權重算位置
    L = d.slLeg = []; const ok = new Set(), B = {}, half = d.half; d.bones.forEach((n, i) => { if (/^(clav|arm|fore|hand|grip|thigh|calf|foot|toe|pelvis|spine)/.test(n)) ok.add(i); });
    for (let i = 0; i < A.pos.length / 4; i++) { let k = 0, ws = 0; for (let j = 0; j < 4; j++) { ws += A.sw[i * 4 + j]; if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; } const j = A.si[i * 4 + k]; if (!ok.has(j)) continue; const p = [0, 1, 2].map(q => A.pos[i * 4 + q] / 32767 * half + d.c[q]), w = []; for (let q = 0; q < 4; q++) if (A.sw[i * 4 + q] > ws * 0.02) w.push([A.si[i * 4 + q], A.sw[i * 4 + q] / ws]); (B[j] || (B[j] = [])).push([p, w]); }
    for (const j in B) { const S = new Set(); for (let a = 0; a < 40; a++) { const y = 1 - (a + 0.5) / 20, h = Math.sqrt(max(0, 1 - y * y)), x = cos(a * 2.4) * h, z = sin(a * 2.4) * h; let m = -1e9, b = 0; B[j].forEach(([v], i) => { const e = v[0] * x + v[1] * y + v[2] * z; if (e > m) { m = e; b = i; } }); S.add(b); } for (const i of S) L.push(B[j][i]); }
  }
  let m = 0; for (const [p, w] of L) { let x = 0, y = 0, z = 0; for (const [b, k] of w) { const o = r.at(b, p, LP); x += o.x * k; y += o.y * k; z += o.z * k; } y -= r.gy(x, z) - 0.01; if (y < m) m = y; } m = min(0, m + (r.st.sink || 0) * r.s); r.st.uL = -m / r.s; if (m < 0) for (let i = 0; i < r.nb; i++) r.p[i * 3 + 1] -= m;
}
/* 看模型的工具用：照遊戲裡的速度演 */
const knock = (at, vx, vz, vy) => (r, S) => { const q = S.person; if (!q) return; const h = typeof at === 'number' ? S.t >= at : at(r, S, q); if (h && !q.f0) q.f0 = { x: q.x, z: q.z, t: S.t, y: q.yaw }; if (!q.f0) return; const e = S.t - q.f0.t, T = 2 * vy / 9.8, k = min(e, T) + 0.35 * (1 - exp(-max(0, e - T) * 4)); q.x = q.f0.x + vx * k; q.z = q.f0.z + vz * k; q.y = max(0, vy * e - 4.9 * e * e); q.tilt = min(1.5, e * 3.4); };
const hitC = knock((r, S, q) => S.z + 5.0 > q.z, 5, 6, 5.5), demo = {
  charge: { dur: 6.4, v: 0, person: true, step(r, S) { const A = r.act; if (!A || A.k !== 'charge') { S.v = 0; return; } S.v = A.t < WIND ? 0 : A.t < WIND + 2.6 ? min(VMAX, 0.8 + (A.t - WIND) * ACC) : max(0, VMAX - (A.t - WIND - 2.6) * 9); if (A.t >= WIND + 2.6 && A.run === undefined) A.run = A.t; hitC(r, S); if (S.person && S.person.f0 && A.bump === undefined) A.bump = A.t; if (A.bump !== undefined && A.run === undefined) S.v *= 1 - 0.28 * pulse(A.t, A.bump, A.bump + 0.05, A.bump + 0.15, A.bump + 0.7); } },
  crash: { dur: 3.3, v: 0 }, bellow: { dur: 2.9, v: 0 }, stagger: { dur: 1.4, v: 0 }, sweep: { dur: 2.7, v: 0, person: true, step: knock(1.32, -8, 3.4, 4.6) }, slam: { dur: 3.3, v: 0, person: true, step: knock(1.62, 4.5, 2, 5) }, stomp: { dur: 2.9, v: 0, person: true, step: knock(1.51, 2.4, 5.5, 4.4) },
  grab: { dur: GRAB.dur, v: 0, person: true, setup(r, S) { r.st.demoGrab = 1; }, step(r, S) { const t = r.act ? r.act.t : 0, q = S.person; if (!q) return; const T9 = GRAB.at - 0.1; if (t > T9 && t < GRAB.thr) { const o = hold(r), f = feetOf(o), k = smooth(0, 0.34, t - T9), a = q.p0 || (q.p0 = { x: q.x, y: q.y || 0, z: q.z, yaw: q.yaw }); let dy = atan2(-o.a[0], -o.a[2]) - a.yaw; dy = atan2(sin(dy), cos(dy)); q.x = lerp(a.x, f.x, k); q.y = lerp(a.y, f.y, k) + 0.35 * sin(PI * k); q.z = lerp(a.z, f.z, k); q.yaw = a.yaw + dy * k; q.tilt = PI / 2 * k + 0.14 * sin(t * 13) * k; q.l0 = { x: q.x, y: q.y, z: q.z, tl: q.tilt }; } else if (t >= GRAB.thr && q.l0) { const e = t - GRAB.thr, vy = 0.5, g = 15, y0 = q.l0.y, te = (vy + Math.sqrt(vy * vy + 2 * g * max(0.1, y0 - 0.15))) / g, k = min(e, te); q.z = q.l0.z + 6 * k + (e > te ? 1.1 * (1 - exp(-(e - te) * 4)) : 0); q.y = e < te ? max(0.12, y0 + vy * e - g / 2 * e * e) : 0.12; q.tilt = q.l0.tl + (Math.round((PI * 2.5 - q.l0.tl) / (2 * PI)) * 2 * PI + PI / 2 - q.l0.tl) * k / te; } } }
};
/* 被捲住的人：橫躺在鼻子末端捲起來的那一圈中間（頭朝牠的左邊）。給身體正中間 c、頭的方向 a、肚子朝的方向 n */
const SEAT = {}, HB5 = {}, hold = r => { const d = r.def, i = d.bi.trunk5 * 9, w = d.slSeat || (d.slSeat = (() => { const a = d.j('trunk5'), c = d.j('trunk6'), sx = 0.62, l = hyp(c[1] - a[1], c[2] - a[2]), t = [(c[1] - a[1]) / l, (c[2] - a[2]) / l]; return [[sx, a[1] + t[0] * l * 0.42 + t[1] * 0.7, a[2] + t[1] * l * 0.42 - t[0] * 0.7], [0, t[1], -t[0]]]; })()), o = r.at('trunk5', w[0], SEAT), R = r.R, v = w[1]; return { x: o.x, y: o.y, z: o.z, a: [R[i], R[i + 3], R[i + 6]], n: [R[i + 1] * v[1] + R[i + 2] * v[2], R[i + 4] * v[1] + R[i + 5] * v[2], R[i + 7] * v[1] + R[i + 8] * v[2]] }; }, feetOf = o => ({ x: o.x - o.a[0] * 0.88, y: o.y - o.a[1] * 0.88, z: o.z - o.a[2] * 0.88 }); void HB5;
/* 肚子的紅光、真眼睛的一點黃光（遊戲和看模型的工具共用） */
const HO2 = {}, HO3 = {};
function halos(r, L) { const st = r.st, b = r.def.bi, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), be = st.beat || 0, k = st.live === undefined ? 1 : st.live; if (k < 0.1 || b.belly === undefined) return L; const h = r.def.meta.hole, o = r.at('belly', [h[0], h[1] - 0.05, h[2]], HO2), e = r.at('head', r.def.meta.weak, HO3); L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 1.5 * r.s, c: 0xff3a1c, o: k * (0.12 + 0.26 * nt) * (0.7 + 0.45 * be) }, { k: 0, x: o.x, y: o.y - 0.5 * r.s, z: o.z, s: 2.9 * r.s, c: 0xff2a14, o: k * (0.03 + 0.17 * nt) * (0.7 + 0.4 * be) }, { k: 0, x: e.x, y: e.y, z: e.z, s: 0.62 * r.s, c: 0xffa040, o: k * (0.06 + 0.3 * nt) }); return L; }
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.7); return [a, a, a]; };
const EMIT = [1.5, 1.16, 0.92], GLOW = [1.5, 0.5, 0.18];
BM.reg('slide', { ctl, demo, halos, haloTex, light: [['belly', 0xff3a1c, 4.4, 0.55], ['head', 0xffa040, 1.8, 0.2, [1.5, 5.1, 4.2]]] });

/* ================= 行為 ================= */
const BS = G.beasts; if (!BS || !BS.add) return; const { X, P, R, fwd, say, snd, tip1, VF, low, area, hitPlayer, dust, go } = BS.api, W = G.world, E = G.ent, FX = G.fx;
/* 聲音：隔著水泥的象吼、石頭磨石頭、整條滑道砸在地上 */
const SG = () => G.undeadSnd.gen, S0 = {
  trump: () => { const { vox, hiss, mix } = SG(); return mix([vox(2.2, { f: [[0, 150], [0.1, 330], [0.3, 410], [0.62, 360], [0.85, 240], [1, 120]], F: [[[[0, 520], [0.25, 980], [0.7, 820], [1, 460]], 130, 1], [[[0, 1100], [0.3, 1750], [1, 1000]], 220, 0.55], [2900, 420, 0.22]], n: 0.75, r: 0.6, rf: 31, j: 0.05, e: [[0, 0], [0.07, 0.75], [0.3, 1], [0.7, 0.8], [1, 0]], d: 3.4 }), 0.8], [vox(2.3, { f: [[0, 40], [0.2, 62], [0.6, 55], [1, 30]], F: [[210, 90, 1], [470, 130, 0.5]], n: 1, r: 0.85, rf: 22, e: [[0, 0], [0.12, 0.9], [0.7, 0.8], [1, 0]], d: 3.6, low: 1 }), 0.75], [hiss(2.2, { bp: [[0, 900], [0.3, 1700], [1, 700]], w: 800, e: [[0, 0], [0.1, 0.5], [0.7, 0.35], [1, 0]] }), 0.16]); },
  groan: () => { const { vox, hiss, mix } = SG(); return mix([vox(1.6, { f: [[0, 48], [0.3, 58], [0.7, 44], [1, 32]], F: [[230, 80, 1], [520, 120, 0.5]], n: 1.1, r: 0.9, rf: 19, e: [[0, 0], [0.15, 0.9], [0.6, 0.7], [1, 0]], d: 3.4, low: 1 }), 1], [hiss(1.6, { bp: [[0, 520], [0.4, 260], [1, 180]], w: 240, e: [[0, 0], [0.1, 0.5], [0.5, 0.3], [1, 0]] }), 0.35]); },
  hurt: () => { const { vox } = SG(); return vox(0.8, { f: [[0, 180], [0.15, 300], [0.5, 210], [1, 90]], F: [[640, 130, 1], [1350, 210, 0.55], [2600, 380, 0.2]], n: 0.9, r: 0.75, rf: 27, e: [[0, 0], [0.05, 1], [0.4, 0.7], [1, 0]], d: 3.2 }); },
  scrape: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(1.0, { bp: [[0, 380], [0.5, 760], [1, 300]], w: 420, e: [[0, 0], [0.12, 0.8], [0.55, 1], [1, 0]] }), 0.9], [clicks(1.0, 46, { lo: 300, hi: 2400, len: 0.02, at: t => t }), 0.7]); },
  slap: () => { const { vox, hiss, clicks, mix } = SG(); return mix([hiss(1.7, { bp: [[0, 420], [0.08, 170], [1, 70]], w: 260, e: [[0, 1], [0.1, 0.75], [0.35, 0.28], [1, 0]] }), 1.1], [vox(1.1, { f: [[0, 62], [1, 38]], F: [[96, 26, 1], [188, 34, 0.6]], n: 1.8, r: 0.3, rf: 9, e: [[0, 1], [0.12, 0.6], [0.5, 0.2], [1, 0]], d: 2.4, low: 1 }), 0.9], [clicks(1.6, 40, { lo: 220, hi: 2200, len: 0.03, at: t => 0.03 + t * t * 0.9 }), 0.65]); }
};
const O3 = {}, loc = (n, x, z) => { const F = fwd(n); return { x: n.x + F.z * x + F.x * z, z: n.z - F.x * x + F.z * z }; };
/* 有重量的碎石 */
function bits(x, y, z, vx, vz, N, c0, c1, up) { const V = VF(); if (!V || !V.puff) return; for (let i = 0; i < (low() ? N * 0.45 : N); i++) V.puff('dust', { x: x + R(-0.3, 0.3), y: y + R(-0.2, 0.2), z: z + R(-0.3, 0.3), vx: vx * R(0.4, 1.2) + R(-1.2, 1.2), vy: R(0.6, 1.6) * (up || 2), vz: vz * R(0.4, 1.2) + R(-1.2, 1.2), life: R(0.7, 1.5), s0: R(0.05, 0.14), s1: R(0.05, 0.14), a0: 1, a1: 0.9, c0, c1, grav: 14, drag: 0.3, ground: true }); }
/* 前面一長條（從 z0 到 z1、左右各 hw）裡的人和車 */
function lane(n, z0, z1, hw, fn, fp, fv) { const c = loc(n, 0, (z0 + z1) / 2), F = fwd(n), ok = o => { const dx = o.x - n.x, dz = o.z - n.z, a = dx * F.x + dz * F.z, b = dx * F.z - dz * F.x; return a > z0 && a < z1 && abs(b) < hw ? b || 0.01 : 0; }, rad = hyp((z1 - z0) / 2, hw), p = P(); area(n, c.x, c.z, rad, o => { const b = ok(o); if (b) fn(o, b); }, () => { const b = ok(p.veh || p); if (b) fp(b); }, v => { if (v.driver === 'player') return; const dx = v.x - n.x, dz = v.z - n.z, a = dx * F.x + dz * F.z, b = dx * F.z - dz * F.x; if (a > z0 - 1.5 && a < z1 + 1.5 && abs(b) < hw + 1.1) fv(v, b || 0.01); }); }

/* 光暈：肚子的紅光、真眼睛的黃光（清單在前半的 halos） */
const HB = [];
function glow(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; u.sglow = [0, 1, 2].map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff3a1c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); return m; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const m of u.sglow || []) { g.remove(m); m.material.dispose(); } u.sglow = null; }; }
G.onTick.push(() => { for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'slide' || !u.sglow) continue; const on = u.see !== false && u.dP < 110; HB.length = 0; if (on) halos(u.rig, HB); const o = u.inst.grp.position; u.sglow.forEach((m, i) => { const h = HB[i]; m.visible = !!h; if (!h) return; m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); m.material.color.set(h.c); m.material.opacity = min(0.85, h.o); }); } });

/* 被捲住的人橫躺在鼻子圈裡、一直扭；放開的那一格把角度還回去 */
const HM4 = new THREE.Matrix4(), HQ = new THREE.Quaternion(), HE = new THREE.Euler(), HV = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], LAY = [];
G.onTick.push(() => {
  for (let i = LAY.length - 1; i >= 0; i--) { const q = LAY[i]; if (BS.grabs.includes(q)) continue; LAY.splice(i, 1); const o = q.isP ? P() : q.who; if (o && o.h && o.h.g) o.h.g.rotation.set(0, o.yaw || 0, 0); }
  for (const q of BS.grabs) { const n = q.n, u = n && n.und; if (!u || u.id !== 'slide' || !u.rig) continue; const o = q.isP ? P() : q.who, g = o && o.h && o.h.g; if (!g || !g.quaternion) continue; if (!LAY.includes(q)) LAY.push(q); const s = hold(u.rig), k = smooth(0.02, 0.3, q.t); HV[1].set(...s.a); HV[2].set(...s.n); HV[0].crossVectors(HV[1], HV[2]).normalize(); HV[2].crossVectors(HV[0], HV[1]).normalize(); HM4.makeBasis(HV[0], HV[1], HV[2]); HQ.setFromRotationMatrix(HM4); g.quaternion.slerp(HQ, k); HE.set(0.16 * sin(G.t * 11), 0.3 * sin(G.t * 7.3), 0.1 * sin(G.t * 9.1)); HQ.setFromEuler(HE); g.quaternion.multiply(HQ); }
});

/* 鼻子掃過去的時候：斷掉的鋼筋刮著地，冒灰和火星 */
function drag(n, u, a, dt, k) { if (u.dP > 60 || (a.dT = (a.dT || 0) - dt) > 0) return; a.dT = 0.04; const V = VF(); for (const [b, z] of [['trunk6', 0.8], ['trunk5', 0.4]]) { const j = u.rig.def.j(b), t = u.rig.def.meta.tip.trunk6, o = u.rig.at(b, b === 'trunk6' ? [R(-0.6, 0.6), lerp(j[1], t[1], z), lerp(j[2], t[2], z)] : j, O3); const gy = X.surf(o.x, o.z); if (o.y - gy > 1.1) continue; if (V && V.puff) for (let i = 0; i < (low() ? 1 : 2); i++) V.puff('dust', { x: o.x + R(-0.4, 0.4), y: gy + 0.2, z: o.z + R(-0.4, 0.4), vx: R(-1, 1), vy: R(0.4, 1.4) * k, vz: R(-1, 1), life: R(0.7, 1.3), s0: 0.35, s1: 1.6, a0: 0.45, a1: 0, c0: 0xa8a294, c1: 0x7a746a, drag: 2 }); if (Math.random() < 0.6 * k) FX.part(o.x, gy + 0.1, o.z, 'spark', low() ? 2 : 4, 5); } }

/* 長鼻砸下來 */
function slamHit(n, u) {
  const F = fwd(n), V = VF(), c = loc(n, 0, 7.4), k = sat(1 - u.dP / 40); snd('slide_slap', n, { v: 1, must: true, far: 120 }); Sfx.boom(Sfx.vol(c.x, c.z) * 0.85); G.shake = max(G.shake, 1.0 * k); X.NOI(c.x, c.z, 45); u.carT = G.t + 1;
  for (const z of [5.4, 6.8, 8.2, 9.5]) for (const s of [-1, 1]) { const q = loc(n, s * 0.9, z); dust(q.x, q.z, 7, 5, 0x9a948a); const vx = F.z * s * 3.4, vz = -F.x * s * 3.4; bits(q.x, X.surf(q.x, q.z) + 0.2, q.z, vx, vz, 6, 0xb0a996, 0x7c7568, 3); if (V && V.decal && s > 0) { const m = loc(n, 0, z); V.decal('scorch', m.x, 0, m.z, { size: 1.5, life: 40, alpha: 0.5 }); if (z === 5.4 || z === 8.2) V.decal('ring', m.x, 0, m.z, { size: 0.5, grow: 3.6, ringT: 0.4, alpha: 0.45 }); } }
  lane(n, 3.6, 10.4, 2.0, (o, b) => { const s = Math.sign(b); X.fling(o, F.z * s * 0.9 + F.x * 0.3, -F.x * s * 0.9 + F.z * 0.3, R(5, 8), R(5, 8), R(90, 140), n); if (o.hp <= 0) BS.stats.kills++; }, b => { const s = Math.sign(b); hitPlayer(n, 38, F.z * s * 0.9 + F.x * 0.4, -F.x * s * 0.9 + F.z * 0.4, 8, '被整條滑道砸中了！'); }, (v, b) => { const s = Math.sign(b); X.shoveCar(v, F.z * s, -F.x * s, v.spec.big ? 2 : 5, 260); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', low() ? 8 : 18, 7); });
}
/* 捲人：鏟到誰就捲起來、舉高、甩出去 */
function grabTick(n, u, a, A, dt) {
  const r = u.rig, t = A.t; if (t > 0.5 && !a.s1) { a.s1 = 1; snd('slide_groan', n, { v: 0.9, r: 1.1, must: true, far: 60 }); } if (t > GRAB.a && t < GRAB.at + 0.1) { if (!a.s2) { a.s2 = 1; Sfx.swing(); snd('slide_scrape', n, { v: 0.9, r: 1.2, must: true, far: 70 }); } drag(n, u, a, dt, 1); }
  if (A.got === undefined && !a.miss && t >= GRAB.at) {
    const F = fwd(n), L = [], on = o => { const dx = o.x - n.x, dz = o.z - n.z, z = dx * F.x + dz * F.z, x = dx * F.z - dz * F.x; return z > 5.0 && z < 9.8 && abs(x) < 1.35; }, p = P(), c = loc(n, 0, 7.4); if (BS.canGrab(n, 'player') && on(p) && p.y - n.y < 1.6) L.push('player'); else X.near(c.x, c.z, 3, o => { if (!o.und && on(o) && BS.canGrab(n, o)) L.push(o); });
    for (const who of L) { const g = BS.grab(n, who, { dur: GRAB.thr - GRAB.at, sq: 3.5, at: () => feetOf(hold(r)), done: g => { const F = fwd(n), s = -(A.side || 1) * 0.3, dx = F.x + F.z * s, dz = F.z - F.x * s, l = hyp(dx, dz); Sfx.swing(); if (g.isP) { G.hurtPlayer(5, n); BS.letGo(g, 10.5, dx, dz); say('被牠用滑道甩出去了！', 1.8); } else { BS.letGo(g, 12, dx, dz); X.fling(g.who, dx / l, dz / l, 12, 5, 95, n); if (g.who.hp <= 0) BS.stats.kills++; } }, escape: () => { A.free = 1; } }); if (g) { A.got = t; snd('slide_trump', n, { v: 0.9, r: 1.15, must: true, far: 90 }); break; } }
    if (A.got === undefined) { a.miss = 1; u.cd = max(u.cd, 1.4); }
  }
  if (a.miss && t > 2.7) r.act = null; return 0;
}
/* 衝撞：低頭、跺腳 → 越跑越快（前一秒會偏一點點）→ 撞到房子自己暈；沒撞到就煞車 */
function charge(n, u, a, A, dt) {
  const r = u.rig, F = fwd(n); if (A.t < WIND) { if (!a.sn) { a.sn = 1; snd('slide_groan', n, { v: 1, r: 1.05, must: true, far: 80 }); } return 0; }
  if (!a.go) { a.go = { x: n.x, z: n.z }; a.v = 0.8; a.hit = []; BS.stats.charge = (BS.stats.charge || 0) + 1; snd('slide_trump', n, { v: 1, must: true, far: 110 }); X.NOI(n.x, n.z, 55); }
  a.v = A.run === undefined ? min(VMAX, a.v + dt * ACC) : max(0, a.v - dt * 9); const mv = a.v * dt, stop = () => { if (A.run === undefined) A.run = A.t; };
  { const t = u.tgt, o = t && X.canHurt(t) ? X.tpos(t) : null; if (o && A.run === undefined && A.t < WIND + 1.0) { const d = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)); n.yaw += clamp(d, -0.1 * dt, 0.1 * dt); } }
  const h = { x: n.x + F.x * (5.0 + mv), z: n.z + F.z * (5.0 + mv) }, hx = h.x, hz = h.z; W.collide(h, 1.0); const bx = h.x - hx, bz = h.z - hz, back = bx * F.x + bz * F.z, lat = bx * F.z - bz * F.x;
  if (back < -max(0.05, abs(lat) * 0.5) && W.obstacleH(hx, hz, 1.1, true) > 1.5) { if (a.v > 5) return crash(n, u, A, hx, hz); a.v = 0; stop(); } else if (lat) { const k = clamp(lat, -3 * dt, 3 * dt); n.x += F.z * k; n.z -= F.x * k; }
  const ox = n.x, oz = n.z; if (X.blockedAt(n, u, n.x + F.x * (5.6 + mv), n.z + F.z * (5.6 + mv)) || X.blockedAt(n, u, n.x + F.x * mv, n.z + F.z * mv)) { a.v = 0; stop(); } else { n.x += F.x * mv; n.z += F.z * mv; W.collide(n, u.rad); if (a.v > 5 && (n.x - ox) * F.x + (n.z - oz) * F.z < mv * 0.3) return crash(n, u, A, n.x + F.x * 2, n.z + F.z * 2); }
  if (a.v > 2.5) ram(n, u, a, F);
  if (hyp(n.x - a.go.x, n.z - a.go.z) > LEN || A.t > WIND + 4.2) stop(); if (A.run !== undefined && A.t > A.run + 1.35) r.act = null;
  if (A.run !== undefined && a.v > 1.5 && (a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.06; for (const f of r.feet) if (!f.sw) dust(f.x, f.z, 2, 2); }
  return a.v;
}
function ram(n, u, a, F) {
  const h0 = a.hit.length; ramHit(n, u, a, F); const A = u.rig.act; if (a.hit.length > h0 && A && (A.bump === undefined || A.t > A.bump + 0.7)) { A.bump = A.t; a.v *= 0.72; } // 撞到人、車：頓一下
}
function ramHit(n, u, a, F) {
  const sx = F.z, sz = -F.x, sideOf = o => (o.x - n.x) * sx + (o.z - n.z) * sz > 0 ? 1 : -1, p = P(), q = sat(a.v / VMAX);
  for (const [d, r] of [[5.4, 2.0], [2.2, 2.4]]) area(n, n.x + F.x * d, n.z + F.z * d, r, o => { if (a.hit.includes(o)) return; a.hit.push(o); const s = sideOf(o); X.fling(o, F.x * 0.75 + sx * s * 0.65, F.z * 0.75 + sz * s * 0.65, 5 + 6 * q, 4 + 3 * q, R(80, 120), n); if (o.hp <= 0) BS.stats.kills++; }, () => { if (a.hit.includes('player')) return; a.hit.push('player'); const s = sideOf(p.veh || p); hitPlayer(n, 26 + 13 * q, F.x * 0.65 + sx * s * 0.75, F.z * 0.65 + sz * s * 0.75, 6 + 5 * q, '被溜滑梯屍象撞飛了！'); if (p.veh) u.carT = G.t + 1; }, v => {
    if (a.hit.includes(v) || v.driver === 'player') return; a.hit.push(v); const s = sideOf(v); u.carT = G.t + 1; if (v.spec.turret) { a.v *= 0.4; X.shoveCar(v, F.x, F.z, 4, 200); snd('slide_slap', n, { v: 0.8, must: true, far: 90 }); return; }
    X.shoveCar(v, F.x * 0.7 + sx * s * 0.72, F.z * 0.7 + sz * s * 0.72, (v.spec.big ? 7 : 12) * (0.4 + 0.6 * q), 190); a.v *= v.spec.big ? 0.6 : 0.9; Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - F.x, 1.2, v.z - F.z, 'spark', low() ? 8 : 18, 8); G.shake = max(G.shake, 0.6 * sat(1 - u.dP / 30)); });
}
function crash(n, u, A, hx, hz) {
  const F = fwd(n), gy = X.surf(n.x, n.z), k = sat(1 - u.dP / 48); u.atk = null; u.rig.play('crash', 3.3, { side: A.side }); u.stunT = 3.25; u.daze = G.t + 3.25; u.cd = max(u.cd, 3.8); BS.stats.wall = (BS.stats.wall || 0) + 1;
  snd('slide_slap', n, { v: 1, r: 0.9, must: true, far: 120 }); snd('slide_hurt', n, { v: 0.9, r: 0.8, must: true, far: 80 }); Sfx.boom(Sfx.vol(hx, hz) * 0.7); G.shake = max(G.shake, 0.95 * k); X.NOI(hx, hz, 45); dust(hx, hz, 26, 6, 0x9a948a); bits(hx - F.x, gy + 3, hz - F.z, -F.x * 4, -F.z * 4, 30, 0xb0a996, 0x7c7568, 2.6); bits(hx - F.x, gy + 4, hz - F.z, -F.x * 3, -F.z * 3, 10, 0x8a5548, 0x5e3a30, 1.6);
  if (u.dP < 60) tip1('slidedaze', '牠撞暈了！打左邊那隻真的眼睛，或是鑽到肚子底下打發紅光的裂口！'); return 0;
}

let stone = true;
BS.add({
  id: 'slide', name: '溜滑梯屍象', cls: 'giant', hp: 7600, rad: 1.75, run: 2.7, walk: 1.3, turn: 0.42, scare: 60, drop: [3000, 5800], dropR: 5.5, hold: 7.0, rd: 115, stag: 520, stagCd: 8, stagD: 1.4, fall: [4.4, 4.2], poolT: 2.6, body: [[2.4, 1.5], [-2.4, 1.5], [4.3, 1.05]],
  warn: ['老公園的溜滑梯站起來了', '全身都是磨石子，打不痛。打左邊畫的眼睛下面那隻真的眼睛，或鑽到肚子底下打發紅光的裂口'], emit: EMIT, glow: GLOW, onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; glow(u); },
  s: { hurt: ['slide_hurt', 0.9, 0.8], die: ['slide_trump', 0.72, 1], warn: ['slide_trump', 0.95, 0.5], groan: [['slide_groan', 0.9], ['slide_groan', 1.05], ['slide_scrape', 0.7]] }, snd: S0, step: BS.thump(1.25, { snd: ['slide_scrape', 0.55, 0.12], f: 170 }),
  pm: { head: 0.85, torso: 0.7, weak: 2.6, tent: 0.6, armL: 0.55, armR: 0.55, legL: 0.55, legR: 0.55 }, noStag: (n, u) => u.stunT > 0 || !!BS.holding(n),
  onHit(n, u, part) { stone = part !== 'weak'; return u.daze > G.t ? (part === 'weak' ? 1.5 : 1.25) : 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (stone) BS.hitStone(n, x, y, z, dx, dz, 1); else BS.gush(n, x, y, z, dx, dz, min(90, dmg * 1.4)); }, noHole: () => stone,
  attacks: [
    { k: 'sweep', dur: 2.7, min: 4.6, max: 9.2, face: 0.8, cd: [3.5, 4.8], own: [6, 9], w: 2.4, lock: 0.16, turn: [0.18, 1.1], tip: '牠把長鼻甩到旁邊，要貼著地掃過來——往後退開，或衝到牠腳邊！', shot: ['35,18', '0,7'], start: n => snd('slide_groan', n, { v: 0.9, must: true, far: 60 }),
      tick(n, u, a, A, dt) { if (A.u > 0.4 && A.u < 0.58) { if (!a.s) { a.s = 1; Sfx.swing(); snd('slide_scrape', n, { v: 1, must: true, far: 80 }); } drag(n, u, a, dt, 1.2); } return 0; },
      hits: [[0.49, (n, u, a, A) => { const F = fwd(n), sd = A.side || 1, lx = -F.z * sd, lz = F.x * sd, hx = lx * 0.95 + F.x * 0.45, hz = lz * 0.95 + F.z * 0.45, l = hyp(hx, hz), p = P(), cone = { x: F.x, z: F.z, k: cos(0.98), h: 1.9 }, inn = o => hyp(o.x - n.x, o.z - n.z) < 4.1; u.carT = G.t + 1; G.shake = max(G.shake, 0.4 * sat(1 - u.dP / 22)); area(n, n.x, n.z, 9.5, o => { if (inn(o)) return; X.fling(o, hx / l, hz / l, R(8, 11), R(4, 7), R(70, 110), n); if (o.hp <= 0) BS.stats.kills++; }, () => { if (!inn(p.veh || p)) hitPlayer(n, 30, hx / l, hz / l, 9, '被長鼻滑道掃飛了！'); }, v => { if (inn(v)) return; X.shoveCar(v, hx / l, hz / l, v.spec.big ? 4 : 9, 180); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', low() ? 6 : 14, 6); }, cone); }]] },
    { k: 'slam', dur: 3.3, min: 5.2, max: 10, face: 0.5, cd: [4.0, 5.4], own: [8, 11], w: 2, lock: 0.38, turn: [0.36, 1.1], tip: '長鼻舉過頭了，要直直砸下來——往旁邊閃！', shot: ['60,8', '0,8.6'], start: n => snd('slide_trump', n, { v: 0.8, r: 0.85, must: true, far: 80 }), tick(n, u, a, A) { if (A.u > 0.44 && !a.s) { a.s = 1; Sfx.swing(); } if (A.u > 0.24 && !a.sh && a.aim) { a.sh = 1; for (const z of [5.6, 7.4, 9.2]) BS.shade(0, 0, 1.7, 3.3 * 0.25, { a: 0.4, at: () => loc(n, 0, z) }); } return 0; }, hits: [[0.49, slamHit]] },
    { k: 'grab', dur: GRAB.dur, min: 5.8, max: 9, face: 0.5, cd: [5.8, 7], own: [12, 16], first: [2, 5], w: 2, veh: false, lock: 0.15, turn: [0.17, 1.3], tip: '滑道出口貼著地往你腳下鏟過來了——往旁邊閃！被捲住就一直按攻擊掙脫', shot: ['65,10', '0,7.4'], tick: grabTick, hits: [[0.26, () => 0]], end(n) { const g = BS.holding(n); if (g) BS.letGo(g, 4); } },
    { k: 'stomp', dur: 2.9, min: 0, max: 5.4, face: 2.8, cd: [3.6, 4.8], own: [5, 8], w: 2, lock: 0.2, turn: [0.2, 0.9], tip: '牠抬起一隻前腳要踩了——快跑開！', shot: ['50,7', '1.3,3.7'], start: (n, u, a, A) => { const F = fwd(n), t = u.tgt && X.tpos(u.tgt); if (A && t) A.side = (t.x - n.x) * F.z - (t.z - n.z) * F.x >= 0 ? 1 : -1; snd('slide_groan', n, { v: 1, r: 0.85, must: true, far: 60 }); }, hits: [[0.52, (n, u, a, A) => { const q = land(u.rig, A), o = loc(n, q.x, q.z); BS.smash(n, o.x, o.z, 3.4, 1.7, '被牠踩地的震波震飛了！', { snd: ['slide_slap', 1.15, 0.9] }); bits(o.x, X.surf(o.x, o.z) + 0.2, o.z, 0, 0, 10, 0xb0a996, 0x7c7568, 3); }]] },
    { k: 'charge', dur: 7.4, min: 9.5, max: 30, face: 0.5, cd: [6, 7.5], own: [12, 17], first: [1, 4], w: 3, los: true, turn: [0.11, 1.2], lock: 0.11, tick: charge, tip: '牠低下頭要撞過來了，會越跑越快——往旁邊閃，讓牠去撞牆！', shot: ['50,10', '0,12'] }
  ],
  each(n, u, dt) { // 看到人先吼一聲，之後隔很久才再吼
    if (u.yell === undefined) u.yell = G.t + R(0.4, 1.5); const t = u.tgt; if (u.only || !t || u.atk || u.stunT > 0 || u.yell > G.t || !X.canHurt(t)) return; const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (d < 11 || d > 55) return; u.yell = G.t + R(26, 45); go(n, u, 'bellow', 2.9); snd('slide_trump', n, { v: 1, must: true, far: 120 }); X.NOI(n.x, n.z, 60);
  },
  fx(n, u, dt, q, V) { // 縫裡掉灰、肚子滴血、撞暈時頭上掉碎石
    if (u.dP < 40 && Math.random() < dt * 2.4 * q) { const o = u.rig.at('belly', [R(-0.5, 0.5), 2.75, R(-1.2, 0.6)], O3); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.3, vz: 0, life: 1, s0: 0.05, s1: 0.06, a0: 0.9, a1: 0.7, c0: 0x5a120c, c1: 0x2c0807, grav: 9, ground: true, unlit: true }); }
    const mv = u.rig.st.v > 0.4 || u.atk; if (mv && u.dP < 45 && Math.random() < dt * 5 * q) { const k = Math.random() < 0.5 ? 'foreL' : Math.random() < 0.5 ? 'calfR' : 'trunk' + (1 + floor(R(0, 5))), o = u.rig.at(k, u.rig.def.j(k), O3); V.puff('dust', { x: o.x + R(-0.4, 0.4), y: o.y, z: o.z + R(-0.4, 0.4), vx: R(-0.3, 0.3), vy: -0.4, vz: R(-0.3, 0.3), life: R(0.6, 1.1), s0: 0.06, s1: 0.4, a0: 0.4, a1: 0, c0: 0xb0aa9c, c1: 0x7c776e, drag: 1, grav: 2 }); }
    if (u.daze > G.t && Math.random() < dt * 9 * q) { const o = u.rig.at('head', [R(-0.8, 0.8), 6.6, R(2.8, 4)], O3); V.puff('dust', { x: o.x, y: o.y, z: o.z, vx: R(-0.4, 0.4), vy: R(-0.6, 0.2), vz: R(-0.4, 0.4), life: R(0.6, 1.1), s0: 0.08, s1: 0.4, a0: 0.45, a1: 0, c0: 0xa8a298, c1: 0x7c776e, drag: 1, grav: 2 }); }
  },
  shots: { '4近看_頭': ['--zoom', '0.8,5.0,3.9', '--r', '2.1', '--view', '40,6;95,2'], '5近看_身體': ['--zoom', '0.5,5.0,-1.2', '--r', '2.5', '--view', '65,14;150,24'], '6近看_弱點': ['--zoom', '1.5,5.1,3.98', '--r', '1.5', '--view', '70,0'], more: [['6近看_弱點肚子', ['sheet', '--zoom', '0,3.1,-0.3', '--r', '1.7', '--view', '60,-14;125,-8', '--size', '760x640']]] }
});
})();
