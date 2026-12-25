'use strict';
/* 鐵捲門屠夫 shutter：八公尺高的胖屠夫，肚子是一片真的會捲起來的鐵捲門。右手跟大剁刀長在一起，左手拖一條帶鉤的鐵鍊。
   前半是動作（離線看模型時也會載入），後半是招式、特效、聲音。
   招式：chop 剁刀直劈　sweep 剁刀橫掃　hook 甩鐵鍊鉤人拉過來（可以掙脫）　spit 肚子的鐵捲門捲開，吐出裹著黏膜的殭屍
   弱點：捲門打開時裡面發紅、會跳的肉；關著的時候打門只有火花 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.giant) return;
const { smooth, lerp, sat, clamp } = BM.u, sin = Math.sin, cos = Math.cos, PI = Math.PI, hyp = Math.hypot, min = Math.min, max = Math.max, abs = Math.abs, SP = BM.spr, L = BM.local;
const Q1 = {}, Q2 = {}, bump = (a, b, c, d, u) => smooth(a, b, u) * (1 - smooth(c, d, u));
/* 關鍵格：[進度, 怎麼過去, …數值]；怎麼過去：0 平順、1 越來越快（出手）、2 一開始快（甩開）、3 等速 */
const key = (u, K) => { let i = 0; while (i < K.length - 2 && u >= K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = sat((u - a[0]) / (b[0] - a[0])), m = b[1], e = m === 1 ? t * t * (0.35 + 0.65 * t) : m === 2 ? 1 - Math.pow(1 - t, 2.6) : m === 3 ? t : t * t * (3 - 2 * t), o = []; for (let k = 2; k < a.length; k++) o.push(lerp(a[k], b[k], e)); return o; };
const hand = (r, X, sd, v, pole) => { if (v[3] > 0.001) X['arm' + sd] = Object.assign(L(r, v[0], v[1], v[2]), { w: v[3], pole: pole || null }); };
const CHOP = 0.53, SWP = 0.57, HK = { go: 0.42, back: 0.62, end: 0.88 }, SPIT = [0.4, 0.5, 0.6], EDGE = [-2.82, 1.66, 2.85], TIPB = [-2.82, 1.8, 4.05], TT = 0.40, TB = -0.43, BYZ = [3.7, -1.0], BR = 2.98, TRAVEL = 0.9;

/* ---------- 每一招的關鍵格（手腕的位置：左, 上, 前，公尺；最後一個是比重） ---------- */
/* bar＝剁刀 [往左轉幾弧度, 往上抬幾弧度, 繞著刀身轉幾弧度（1.5＝刀口朝左）] */
const KF = {
  chop: { // 舉高 → 左腳往前跨一步、蹲低，手臂打直把刀劈進地裡
    R: [[0, 0, -2.8, 2.8, 0.5, 0], [0.09, 0, -3.3, 3.4, 0.7, 1], [0.2, 0, -3.5, 6.4, 1.5, 1], [0.33, 0, -2.2, 8.75, 0.3, 1], [0.47, 0, -1.95, 8.8, -0.25, 1], [0.495, 1, -1.8, 8.1, 3.4, 1], [0.53, 3, -1.45, 2.3, 5.2, 1], [0.66, 0, -1.45, 2.3, 5.2, 1], [0.7, 0, -1.6, 2.55, 4.8, 1], [0.77, 0, -2.4, 3.1, 3.8, 1], [0.88, 0, -3.1, 3.2, 1.6, 1], [1, 0, -2.8, 2.8, 0.5, 0]],
    L: [[0, 0, 2.7, 3.0, 0.4, 0], [0.12, 0, 3.4, 4.2, 1.6, 1], [0.33, 0, 2.7, 5.6, 2.9, 1], [0.47, 0, 2.8, 5.9, 2.9, 1], [0.53, 1, 4.0, 3.9, -0.6, 1], [0.68, 0, 3.9, 3.7, -0.3, 1], [0.78, 0, 3.4, 3.1, 0.8, 1], [1, 0, 2.7, 3.0, 0.4, 0]], // 左手往前伸對準，劈下去時往後甩
    bar: [[0, 0, -0.1, -0.46, 0], [0.09, 0, -0.35, -0.6, 0], [0.2, 0, -0.25, 0.9, 0], [0.33, 0, 0, 2.15, 0], [0.47, 0, 0, 2.5, 0], [0.495, 1, 0.02, 1.35, 0], [0.53, 3, 0.05, -0.42, 0], [0.66, 0, 0.05, -0.42, 0], [0.7, 0, 0.05, -0.2, 0.06], [0.77, 0, -0.1, 0.05, 0.1], [0.88, 0, -0.35, -0.25, 0], [1, 0, -0.1, -0.46, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.1, 0, 0.16, 0.36, 0.08, -0.2, 0.05], [0.33, 0, -0.14, 0.05, -0.16, -0.32, -0.25], [0.47, 0, -0.26, 0.1, -0.26, -0.36, -0.4], [0.495, 1, 0.02, 0.2, -0.05, 0, 0.35], [0.53, 3, 0.3, 0.5, 0.12, 0.34, 1.0], [0.575, 2, 0.33, 0.64, 0.14, 0.36, 1.05], [0.66, 0, 0.3, 0.58, 0.12, 0.32, 1.0], [0.705, 0, 0.32, 0.64, 0.14, 0.16, 0.92], [0.79, 0, 0.14, 0.36, 0, -0.08, 0.45], [0.89, 0, 0.03, 0.14, 0, 0, 0.05], [1, 0, 0, 0, 0, 0, 0]], // 前傾、蹲、挺胸、扭腰（往左）、往前
    S: [['L', 0.44, 0.527, 1.62, 1.5], ['L', 0.745, 0.86, 1.15, -0.08]] // 跨步：哪隻腳、進度從哪到哪、踩到身體的左邊幾公尺、前面幾公尺
  },
  sweep: { // 刀拉到身後 → 右腳往前踩，刀放平、手臂打直，從右邊一路掃到左前方 → 停一下 → 刀從前面收回來
    R: [[0, 0, -2.8, 2.8, 0.5, 0], [0.12, 0, -3.7, 3.2, 1.2, 1], [0.27, 0, -4.6, 3.7, 0.2, 1], [0.4, 0, -4.8, 3.9, -1.0, 1], [0.47, 0, -4.8, 3.85, -1.2, 1], [0.505, 1, -5.0, 3.3, 1.9, 1], [0.545, 3, -3.2, 2.75, 5.0, 1], [0.59, 3, -0.9, 2.75, 6.0, 1], [0.64, 3, 1.5, 3.0, 5.8, 1], [0.67, 2, 2.4, 3.1, 5.5, 1], [0.735, 0, 2.5, 3.15, 5.4, 1], [0.8, 0, -0.6, 3.5, 5.4, 1], [0.88, 0, -3.3, 3.3, 3.4, 1], [0.95, 0, -3.3, 3.0, 1.3, 1], [1, 0, -2.8, 2.8, 0.5, 0]],
    L: [[0, 0, 2.7, 3.0, 0.4, 0], [0.4, 0, 2.9, 4.4, 2.6, 1], [0.47, 0, 2.9, 4.4, 2.6, 1], [0.59, 0, 4.4, 4.5, -0.8, 1], [0.74, 0, 4.2, 4.3, -1.4, 1], [0.88, 0, 3.5, 3.5, 0, 1], [1, 0, 2.7, 3.0, 0.4, 0]],
    bar: [[0, 0, -0.1, -0.46, 0], [0.14, 0, -0.6, -0.3, 0.5], [0.27, 0, -1.6, -0.05, 1.2], [0.4, 0, -2.35, 0.08, 1.5], [0.47, 0, -2.45, 0.1, 1.5], [0.505, 1, -1.55, -0.12, 1.45], [0.545, 3, -0.4, -0.22, 1.35], [0.59, 3, 0.55, -0.2, 1.35], [0.64, 3, 1.25, -0.12, 1.4], [0.67, 2, 1.62, -0.06, 1.45], [0.735, 0, 1.66, -0.06, 1.45], [0.8, 0, 0.75, 0.0, 1.1], [0.88, 0, 0.0, -0.12, 0.5], [0.95, 0, -0.15, -0.35, 0.1], [1, 0, -0.1, -0.46, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.4, 0, 0.0, 0.3, -0.05, -0.75, -0.2], [0.47, 0, -0.03, 0.36, -0.08, -0.85, -0.25], [0.505, 1, 0.12, 0.42, 0.02, -0.4, 0.2], [0.545, 3, 0.22, 0.5, 0.06, 0.1, 0.5], [0.6, 3, 0.24, 0.5, 0.06, 0.6, 0.6], [0.67, 2, 0.2, 0.46, 0.04, 1.0, 0.55], [0.735, 0, 0.19, 0.44, 0.03, 1.02, 0.52], [0.82, 0, 0.1, 0.3, 0, 0.4, 0.25], [0.92, 0, 0.02, 0.1, 0, 0, 0.03], [1, 0, 0, 0, 0, 0, 0]],
    S: [['R', 0.465, 0.545, -1.45, 1.05], ['R', 0.76, 0.88, -1.15, -0.08]]
  },
  hook: { // 頭上轉圈 → 左腳往前踩、手臂往前打直甩出去 → 鉤到以後彎手肘、往後仰，一把一把往回拉
    L: [[0, 0, 2.7, 3.0, 0.4, 0], [0.07, 0, 3.7, 4.0, 1.0, 1], [0.15, 0, 3.2, 7.6, 0.9, 1], [0.21, 0, 2.5, 8.7, 0.2, 1], [0.34, 0, 2.5, 8.75, 0.1, 1], [0.385, 0, 2.9, 8.2, -1.1, 1], [0.415, 1, 3.0, 8.0, 3.2, 1], [0.44, 3, 2.9, 5.6, 7.2, 1], [0.56, 0, 2.8, 4.8, 7.4, 1], [0.6, 0, 2.8, 4.7, 5.2, 1], [0.645, 0, 2.8, 4.4, 1.7, 1], [0.69, 0, 2.6, 4.6, 2.5, 1], [0.76, 0, 3.4, 4.2, 0.2, 1], [0.86, 0, 3.7, 4.2, -0.6, 1], [1, 0, 2.7, 3.0, 0.4, 0]],
    R: [[0, 0, -2.8, 2.8, 0.5, 0], [0.12, 0, -3.5, 3.3, 0.8, 1], [0.38, 0, -3.5, 3.6, 1.4, 1], [0.46, 1, -4.0, 3.5, -0.9, 1], [0.57, 0, -3.8, 3.3, -0.4, 1], [0.7, 0, -3.3, 3.5, 1.9, 1], [0.86, 0, -3.3, 3.4, 1.5, 1], [1, 0, -2.8, 2.8, 0.5, 0]],
    bar: [[0, 0, -0.1, -0.46, 0], [0.12, 0, -0.5, -0.55, 0], [0.38, 0, -0.35, -0.6, 0], [0.46, 0, -1.1, -0.5, 0], [0.57, 0, -0.95, -0.5, 0], [0.72, 0, -0.35, -0.45, 0], [1, 0, -0.1, -0.46, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.09, 0, 0.1, 0.35, 0.05, 0.25, 0], [0.21, 0, -0.08, 0.05, -0.12, 0.1, -0.1], [0.34, 0, -0.1, 0.08, -0.14, 0.15, -0.15], [0.385, 0, -0.2, 0.16, -0.2, 0.55, -0.35], [0.415, 1, -0.02, 0.2, -0.04, 0.1, 0.2], [0.44, 3, 0.2, 0.32, 0.06, -0.34, 0.75], [0.56, 0, 0.2, 0.36, 0.05, -0.32, 0.75], [0.645, 0, -0.16, 0.5, -0.1, 0.25, 0.15], [0.69, 0, -0.06, 0.4, -0.04, 0.05, 0.2], [0.76, 0, -0.24, 0.46, -0.18, 0.55, -0.2], [0.87, 0, -0.18, 0.3, -0.14, 0.45, -0.2], [1, 0, 0, 0, 0, 0, 0]],
    S: [['L', 0.375, 0.435, 1.4, 1.3], ['L', 0.68, 0.8, 1.15, -0.08]]
  },
  spit: {
    L: [[0, 0, 2.7, 3.0, 0.4, 0], [0.13, 0, 2.6, 3.3, 1.9, 1], [0.27, 0, 4.0, 4.6, -0.3, 1], [0.78, 0, 4.1, 4.5, -0.5, 1], [0.85, 1, 2.9, 3.5, 1.7, 1], [1, 0, 2.7, 3.0, 0.4, 0]],
    R: [[0, 0, -2.8, 2.8, 0.5, 0], [0.13, 0, -3.0, 3.1, 1.5, 1], [0.27, 0, -4.0, 4.3, 0, 1], [0.78, 0, -4.05, 4.2, -0.2, 1], [0.85, 1, -3.2, 3.3, 1.4, 1], [1, 0, -2.8, 2.8, 0.5, 0]],
    bar: [[0, 0, -0.1, -0.46, 0], [0.13, 0, -0.3, -0.5, 0], [0.27, 0, -1.0, -0.62, 0], [0.78, 0, -1.05, -0.62, 0], [0.86, 0, -0.35, -0.5, 0], [1, 0, -0.1, -0.46, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.14, 0, 0.32, 0.5, 0.2, 0, -0.1], [0.28, 0, -0.22, 0.3, -0.26, 0, 0], [0.36, 0, -0.26, 0.36, -0.3, 0, -0.15], [0.66, 0, -0.18, 0.36, -0.22, 0, 0], [0.8, 0, -0.14, 0.26, -0.18, 0, 0], [0.85, 1, 0.26, 0.5, 0.18, 0, 0.1], [1, 0, 0, 0, 0, 0, 0]]
  }
};
const body = (X, v) => { X.lean += v[0]; X.crouch += v[1]; X.chest += v[2]; X.twist += v[3]; X.fwd += v[4]; };

/* ---------- 剁刀：跟右手長在一起，指著 st.baz（往左幾弧度）、st.bel（往上幾弧度），st.bro＝繞著刀身轉；不會插進地裡 ---------- */
const Mz = new Float64Array(9), BPT = [[0, -1.12, 3.7], [0, -1.24, 1.3], [0, 0.32, 3.75], [0.08, -0.36, 3.82], [0, 0.2, 0.7], [0, -0.7, -0.7]];
function frame(az, el, ro) { const a = sin(az), c = cos(az), e = cos(el), g = sin(el), dx = a * e, dy = g, dz = c * e, y0 = -a * g, y1 = e, y2 = -c * g, x0 = y1 * dz - y2 * dy, x1 = y2 * dx - y0 * dz, x2 = y0 * dy - y1 * dx, k = cos(ro), s = sin(ro); Mz[0] = x0 * k + y0 * s; Mz[3] = x1 * k + y1 * s; Mz[6] = x2 * k + y2 * s; Mz[1] = y0 * k - x0 * s; Mz[4] = y1 * k - x1 * s; Mz[7] = y2 * k - x2 * s; Mz[2] = dx; Mz[5] = dy; Mz[8] = dz; }
/* 前臂先轉一半，手腕才不會扭成一條 */
function untwist(r, fo, ha, dx, dy, dz) {
  const p = r.p, R = r.R, f = fo * 3, h = ha * 3, m = fo * 9; let ax = p[h] - p[f], ay = p[h + 1] - p[f + 1], az = p[h + 2] - p[f + 2], l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  const pr = (x, y, z) => { const q = x * ax + y * ay + z * az; return [x - q * ax, y - q * ay, z - q * az]; }, a = pr(R[m + 2], R[m + 5], R[m + 8]), b = pr(dx, dy, dz), la = hyp(...a), lb = hyp(...b); if (la < 0.1 || lb < 0.1) return;
  const cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0], th = Math.atan2(cx * ax + cy * ay + cz * az, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 0.6 * smooth(0.1, 0.45, lb), c = cos(th), s = sin(th), k = 1 - c;
  const T = [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s, ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s, az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k], O = R.slice(m, m + 9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[m + i * 3 + j] = T[i * 3] * O[j] + T[i * 3 + 1] * O[3 + j] + T[i * 3 + 2] * O[6 + j];
}
function holdBar(r, X, dt, b) {
  const st = r.st, p = r.p, R = r.R, s = r.s, ha = b.handR, fo = b.foreR, h = ha * 3, B = X.bar, K = X.barK || 45, D = 2 * Math.sqrt(K) * 0.85, n = max(1, Math.ceil(dt / 0.012)); for (let q = 0; q < n; q++) { SP(st, 'baz', B[0], K, D, dt / n); SP(st, 'bel', B[1], K, D, dt / n); SP(st, 'bro', B[2] || 0, K, D, dt / n); }
  let el = st.bel; const az = st.baz + r.yaw; st.cut = 0;
  for (let i = 0; i < 6; i++) { frame(az, el, st.bro); let w = 0, up = 0; for (const q of BPT) { const x = p[h] + (Mz[0] * q[0] + Mz[1] * q[1] + Mz[2] * q[2]) * s, y = p[h + 1] + (Mz[3] * q[0] + Mz[4] * q[1] + Mz[5] * q[2]) * s, z = p[h + 2] + (Mz[6] * q[0] + Mz[7] * q[1] + Mz[8] * q[2]) * s, e = (r.gy(x, z) + 0.03 * s - y) / s; if (e > w) { w = e; up = q[2] - q[1] * 0.3; } } if (w < 0.004) break; st.cut = 1; if (cos(el) < 0.05) break; el += min(0.3, w / max(1.2, up)); } // 刀尖最低只碰到地面
  frame(az, el, st.bro); untwist(r, fo, ha, Mz[2], Mz[5], Mz[8]); const M = Mz.slice(); BM.redo(r, fo); BM.redo(r, ha, () => { for (let q = 0; q < 9; q++) R[ha * 9 + q] = M[q]; });
}
/* ---------- 腳：踩定的那隻腳尖不動，跟不上身體時從腳跟先抬起來（不會被拖著滑）；招式裡的跨步 ---------- */
const FQ = new Float64Array(9);
function stepTo(r, sd, lx, lz, T) { const ft = r.feet[sd === 'L' ? 0 : 1], q = L(r, lx, 0, lz); ft.my = { t: 0, T, x0: ft.x, z0: ft.z, x1: q.x, z1: q.z, w0: ft.yw === undefined ? r.yaw : ft.yw, w1: r.yaw + (sd === 'L' ? 0.16 : -0.16) }; ft.hold = true; }
function ownSteps(r, dt) { // 自己跨的步：走到一半也算完；沒在出招時就還給走路的程式
  const A = r.act, D = A && KF[A.k] && KF[A.k].S; if (D && !r.st.dead) { A.stp = A.stp || 0; while (A.stp < D.length && A.u >= D[A.stp][1]) { const q = D[A.stp++]; stepTo(r, q[0], q[3], q[4], max(0.12, (q[2] - q[1]) * A.dur)); } if (A.u >= D[0][1]) for (const ft of r.feet) ft.hold = true; }
  r.feet.forEach((ft, i) => { const m = ft.my; if (!m) { if (!D && ft.hold) ft.hold = false; return; } m.t += dt; const u = min(1, m.t / m.T), e = smooth(0, 1, u); ft.x = lerp(m.x0, m.x1, e); ft.z = lerp(m.z0, m.z1, e); ft.yw = m.w0 + (m.w1 - m.w0) * e; ft.y = r.gy(ft.x, ft.z) + 0.42 * r.s * sin(PI * u); if (u >= 1) { ft.my = null; ft.sw = false; ft.s = 0; ft.armed = false; r.landed.push(ft); r.stepped = i + 1; } else { ft.sw = true; ft.s = u; ft.u = -50; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; ft.fw = ft.yw; } });
}
function legs(r, b, X) {
  const s = r.s, p = r.p, R = r.R, ang = a => Math.atan2(sin(a), cos(a));
  for (const ft of r.feet) {
    r.inheritRaw(ft.th); const I = ft.th * 3, yw = r.yaw + clamp(ang((ft.yw === undefined ? r.yaw : ft.yw) - r.yaw), -0.8, 0.8), sF = sin(yw), cF = cos(yw), to = ft.toeO, bx = ft.x + (cF * to[0] + sF * to[2]) * s, bz = ft.z + (cF * to[2] - sF * to[0]) * s, by = ft.y + (ft.ah + to[1]) * s, tl = hyp(to[1], to[2]) * s, a0 = Math.atan2(-to[1], to[2]), M = (r.def.dist(r.def.bones[ft.th], r.def.bones[ft.ca]) + r.def.dist(r.def.bones[ft.ca], r.def.bones[ft.ft])) * 0.985 * s;
    const at = h => { const c = cos(a0 + h) * tl, q = sin(a0 + h) * tl; Q2.x = bx - sF * c - cF * to[0] * s; Q2.y = by + q; Q2.z = bz - cF * c + sF * to[0] * s; return hyp(Q2.x - p[I], Q2.y - p[I + 1], Q2.z - p[I + 2]); };
    let h = 0; if (ft.sw) { const u = ft.s; h = (ft.h0 || 0) * (1 - smooth(0, 0.5, u)) + 0.3 * sin(PI * min(1, u * 1.7)) - 0.16 * bump(0.55, 0.82, 0.9, 1, u); } if (at(h) > M) { let lo = h, hi = h; while (hi < 1.05) { hi += 0.12; if (at(hi) <= M) break; lo = hi; } for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (at(m) > M) lo = m; else hi = m; } h = hi; at(h); } if (!ft.sw) ft.h0 = h;
    const ax = Q2.x, ay = Q2.y, az = Q2.z, kx = ft.sd * (X.knee === undefined ? 0.3 : X.knee), sK = sin((yw + r.yaw) / 2), cK = cos((yw + r.yaw) / 2); r.ik2(ft.th, ft.ca, ft.ft, ax, ay, az, sK + cK * kx, 0.1, cK - sK * kx);
    BM.m.eul(FQ, 0, yw, h, 0); for (let q = 0; q < 9; q++) R[ft.ft * 9 + q] = FQ[q]; BM.m.eul(FQ, 0, yw, ft.sw ? h * 0.35 : 0, 0); for (let q = 0; q < 9; q++) R[ft.to * 9 + q] = FQ[q]; r.fk(ft.to);
  }
}
/* 直接把手腕擺到世界上的一點 (tx ty tz)，手肘朝 (px py pz) */
function armTo(r, b, sd, tx, ty, tz, px, py, pz) { const ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd]; r.rot(ar, 0, 0, 0); r.fk(ar); r.ik2(ar, fo, ha, tx, ty, tz, px, py, pz); BM.redo(r, fo); }
/* 幾根骨頭繞著世界上一點轉（ax ay az 是軸） */
function swing(r, ids, px, py, pz, ax, ay, az, th) {
  const c = cos(th), s = sin(th), k = 1 - c, T = [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s, ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s, az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k], R = r.R, p = r.p;
  for (const i of ids) { const m = i * 9, q = i * 3, O = R.slice(m, m + 9), x = p[q] - px, y = p[q + 1] - py, z = p[q + 2] - pz; for (let a = 0; a < 3; a++) for (let e = 0; e < 3; e++) R[m + a * 3 + e] = T[a * 3] * O[e] + T[a * 3 + 1] * O[3 + e] + T[a * 3 + 2] * O[6 + e]; p[q] = px + T[0] * x + T[1] * y + T[2] * z; p[q + 1] = py + T[3] * x + T[4] * y + T[5] * z; p[q + 2] = pz + T[6] * x + T[7] * y + T[8] * z; }
}

/* ---------- 鐵鍊：平常照重量拖在地上；甩鉤子時由這裡帶（頭上轉圈 → 飛出去 → 拉回來） ---------- */
const CN = 13, SPAN = 9.5;
function chain13(r, T, dt, X) {
  const st = r.st, A = r.act, p = r.p, s = r.s, h = st.hk || (st.hk = { s: 0, x: 0, y: 0, z: 0, a: 2.4 }), k0 = T.ids[0] * 3, u = A && A.k === 'hook' && !st.dead ? A.u : -1, P = T.P, tl = CN * 3; r.inherit(T.ids[0]);
  const rx = p[k0], ry = p[k0 + 1], rz = p[k0 + 2], got = A && A.got, live = u >= 0.05 && T.init && (u < HK.go || h.s === 1 || (!h.s && !A.thr && u < HK.back) || (got && u < HK.end) || (h.s === 2 && u < HK.back && !(A && A.miss && u > HK.go + 0.16)));
  if (!live) { if (u < 0 || u > HK.back) h.s = 0; BM.rope(r, T, dt); if (!A && !st.dead && dt > 0) { /* 走路拖著：鐵鍊很重，後面一大半貼著地，不會整條被扯到半空 */ const e = min(1, dt * 16), hh = ry - r.gy(rx, rz); let hit = 0; for (let i = 3; i <= CN; i++) { const q = i * 3, g = r.gy(P[q], P[q + 2]) + 0.1 * s, cap = g + max(0, hh) * Math.pow(max(0, 1 - i / (CN * 0.62)), 1.6); if (P[q + 1] > cap) { const d = min((P[q + 1] - cap) * e, 5 * dt * s); P[q + 1] -= d; T.O[q + 1] -= d; hit = 1; } } if (hit) { const th = T.h; BM.rope(r, T, 0); T.h = th; } } h.x = P[tl]; h.y = P[tl + 1]; h.z = P[tl + 2]; return; }
  const pv = P.slice(), S = [], cy = cos(r.yaw), sy = sin(r.yaw), swp = i => { const f = i / CN, rad = 4.9 * Math.pow(f, 0.85) * s, a = h.a - 1.7 * f; return [rx + sin(a) * rad, ry + (-0.15 * f * f + 0.55 * f * sin(a - r.yaw + 0.6)) * s, rz + cos(a) * rad]; };
  if (u < HK.go) { // 頭上轉圈，越轉越快
    const e = smooth(0.06, 0.2, u); h.a += dt * lerp(2.5, 11.5, smooth(0.08, 0.34, u)); h.s = 0; const k = min(1, dt * lerp(3, 60, e)); P[0] = rx; P[1] = ry; P[2] = rz; for (let i = 1; i <= CN; i++) { const w = swp(i), q = i * 3; for (let j = 0; j < 3; j++) P[q + j] += (w[j] - P[q + j]) * k; P[q + 1] = max(P[q + 1], r.gy(P[q], P[q + 2]) + 0.1 * s); }
    h.x = P[tl]; h.y = P[tl + 1]; h.z = P[tl + 2]; h.hx = h.x; h.hy = h.y; h.hz = h.z; A.t0 = 0; h.fl = 0;
  } else {
    if (!h.s) { h.s = 1; A.thr = 1; h.fl = 0; h.hx = h.x; h.hy = h.y; h.hz = h.z; const t = A.aim || r.aimT || { x: r.x + sy * 10 * s, z: r.z + cy * 10 * s }; let dx = t.x - rx, dz = t.z - rz, d = hyp(dx, dz) || 1, m = min(d + 0.5, 12.6 * s); h.tx = rx + dx / d * m; h.tz = rz + dz / d * m; h.ty = r.gy(h.tx, h.tz) + 0.75; h.T = clamp(m / 27, 0.24, 0.5); h.zz = 0; h.fa = h.a; }
    if (h.s === 1) { h.fl += dt; const e = min(1, h.fl / h.T); h.x = lerp(h.hx, h.tx, e); h.z = lerp(h.hz, h.tz, e); h.y = lerp(h.hy, h.ty, e * (0.45 + 0.55 * e)) + sin(PI * e) * 0.7 * s; if (e >= 1) h.s = 2; }
    else if (got) { const e = smooth(HK.back, HK.end - 0.02, u), g = L(r, 1.15, 0, 4.0); if (!h.pl) h.pl = { x: h.x, z: h.z }; const ez = e * e * (3 - 2 * e) * 0.5 + e * 0.5; h.x = lerp(h.pl.x, g.x, ez); h.z = lerp(h.pl.z, g.z, ez); h.y = r.gy(h.x, h.z) + (1.12 + 0.25 * sin(PI * e)) * s; }
    if (h.s === 1 || !got) h.pl = null;
    const w = h.s === 1 ? smooth(0, 0.7, h.fl / h.T) : 1, D = hyp(h.x - rx, h.y - ry, h.z - rz), sag = got && h.pl ? clamp((SPAN * s - D) * 0.4, 0, 3.2 * s) : (h.s === 1 ? -0.5 * (1 - w) : 0.25) * s, wv = (h.s === 1 ? 0.55 * (1 - h.fl / h.T) : 0.12 * Math.exp(-4 * max(0, (u - HK.go) * A.dur - h.T))) * s, a0 = h.a; P[0] = rx; P[1] = ry; P[2] = rz;
    for (let i = 1; i <= CN; i++) { const f = i / CN, q = i * 3, c = 4 * f * (1 - f), W = Math.sin(f * 9 - h.fl * 26) * wv * c, x = lerp(rx, h.x, f) + cy * W, y = lerp(ry, h.y, f) - sag * c, z = lerp(rz, h.z, f) - sy * W, v = w < 1 ? swp(i) : null; P[q] = v ? lerp(v[0], x, w) : x; P[q + 1] = v ? lerp(v[1], y, w) : y; P[q + 2] = v ? lerp(v[2], z, w) : z; P[q + 1] = max(P[q + 1], r.gy(P[q], P[q + 2]) + 0.09 * s); } P[tl] = h.x; P[tl + 1] = h.y; P[tl + 2] = h.z; void a0; void S;
  }
  const O = T.O; BM.rope(r, T, 0); for (let q = 3; q <= tl + 2; q++) O[q] = P[q] - clamp(P[q] - pv[q], -0.5, 0.5) * 0.6; O[0] = P[0]; O[1] = P[1]; O[2] = P[2]; T.h = max(dt, 1e-3); void X;
}

/* ---------- 肚子的鐵捲門：四段繞著同一個圓心往上轉，進了箱子就捲到軸上（縮起來） ---------- */
function door(r, b) {
  const st = r.st, a = st.door * TRAVEL, p = r.p, R = r.R, s = r.s, c0 = r.at('spine1', [0, 5.12, 1.55], Q1), rat = (st.rat || 0) * sin(st.t * 61);
  for (let k = 0; k < 4; k++) { const i = b['sh' + k], th = TT - (k + 0.5) / 4 * (TT - TB) + a, sc = 1 - smooth(TT + 0.07, TT + 0.34, th); r.rot(i, 0, -a - rat * 0.006 * (k + 1), 0); r.fk(i); r.sc[i] = max(0.001, sc * (1 + 0.0)); if (sc < 0.999) { const m = i * 9, ly = BR * sin(th - a), lz = BR * cos(th - a), wx = R[m + 1] * ly + R[m + 2] * lz, wy = R[m + 4] * ly + R[m + 5] * lz, wz = R[m + 7] * ly + R[m + 8] * lz, q = i * 3, cx = lerp(c0.x, p[q] + wx * s, sc), cy = lerp(c0.y, p[q + 1] + wy * s, sc), cz = lerp(c0.z, p[q + 2] + wz * s, sc); p[q] = cx - wx * s * sc; p[q + 1] = cy - wy * s * sc; p[q + 2] = cz - wz * s * sc; } }
}

/* ---------- 圍裙：下襬碰到地就往前折，不會插進地裡 ---------- */
const HEM = { L: [0.6, 0.86, 1.46], R: [-0.6, 0.86, 1.46], L2: [1.23, 0.92, 0.95], R2: [-1.23, 0.92, 0.95] };
function hem(r, b) {
  const st = r.st; for (const sd of ['L', 'R']) { const i0 = b['apr' + sd + '0'], i1 = b['apr' + sd + '1'], a0 = r.loc[i0 * 3 + 1], a1 = r.loc[i1 * 3 + 1], set = a => { r.rot(i0, 0, a0 - a, 0); r.fk(i0); r.rot(i1, 0, a1 + a * 0.25, 0); r.fk(i1); const q = r.at('apr' + sd + '1', HEM[sd], Q1), h1 = q.y - r.gy(q.x, q.z), q2 = r.at('apr' + sd + '1', HEM[sd + '2'], Q1); return min(h1, q2.y - r.gy(q2.x, q2.z), r.p[i1 * 3 + 1] - r.gy(r.p[i1 * 3], r.p[i1 * 3 + 2])) - 0.07 * r.s; };
    if (set(0) >= 0) continue; let lo = 0, hi = 0; while (hi < 2.2) { hi += 0.3; if (set(hi) >= 0) break; lo = hi; } for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (set(m) >= 0) hi = m; else lo = m; } set(hi); }
  void st;
}

/* ---------- 倒下：膝蓋一軟、兩腳往前滑、一屁股坐到地上（肚子彈一下）→ 上半身晃一下、頭垂下去 → 往後倒，背上的捲門先著地 → 手攤開、頭歪到一邊 ---------- */
const FT = 2.7, SIT = 1.0, UNDER = [[1.64, 0.05], [1.66, -1.29], [1.7, -0.6], [1.78, 0.65], [1.9, -0.85], [1.86, -0.3], [1.95, 0.35], [2.5, -1.35], [3.3, -1.62], [4.2, -1.66], [5.2, -1.62], [6.56, -1.79], [7.0, -1.6], [7.3, 0.4]], BK = -1.75;
function fallen(r, b) {
  const st = r.st, p = r.p, s = r.s, sy = sin(r.yaw), cy = cos(r.yaw), dT = st.deadT, th = Math.pow(sat(dT / FT), 2.2) * 1.5, tq = max(0, dT - FT), ts = max(0, dT - SIT); let H = 1e9; for (const q of UNDER) H = min(H, q[0] * cos(th) + (q[1] - BK) * sin(th));
  const sk = Math.pow(sat((dT - 0.12) / (SIT - 0.12)), 1.8), hop = (ts > 0 && ts < 0.5 ? 0.13 * abs(sin(ts * 9)) * Math.exp(-5 * ts) : 0) + (tq > 0 ? 0.16 * Math.exp(-4.5 * tq) * abs(sin(8.5 * tq)) : 0), dn = (max(0, H - 0.02) * sk - hop) * s, go = (-0.55 * smooth(0.1, 0.9, dT) + 0.5 * smooth(0.5, 1.4, th)) * s;
  for (let i = 0; i < r.nb; i++) { p[i * 3] += sy * go; p[i * 3 + 1] -= dn; p[i * 3 + 2] += cy * go; }
  { const k = smooth(0.8, 1.5, th), q = b.spine * 3; swing(r, [b.pelvis], p[q], p[q + 1], p[q + 2], cy, 0, -sy, 0.42 * k); }
  for (const ft of r.feet) {
    r.inheritRaw(ft.th); const I = ft.th * 3, ax = p[I], ay = p[I + 1], az = p[I + 2], sl = smooth(0.2, SIT + 0.05, dT), nm = ft.sd, g = r.gy(ft.x, ft.z); let lx = (ft.x - ax) * cy - (ft.z - az) * sy, lz = (ft.x - ax) * sy + (ft.z - az) * cy; const lt = smooth(FT + (nm > 0 ? 0.55 : 0.95), FT + (nm > 0 ? 1.25 : 1.9), dT); /* 躺下以後兩隻腳才軟軟地往外倒 */ lx = lerp(lx, nm * (0.55 + 0.28 * smooth(0.5, 1.4, th) + (nm > 0 ? 0.42 : 0.24) * lt) * s, sl); lz = lerp(lz, (1.62 + 0.12 * (nm > 0 ? 1 : 0)) * s, sl); const h = max(0.05, ay - g - ft.ah * s), M = 2.0 * s, R0 = Math.sqrt(max(0.04, M * M - h * h)), d = hyp(lx, lz) || 1e-3; if (d > R0) { lx *= R0 / d; lz *= R0 / d; }
    const fx = ax + lx * cy + lz * sy, fz = az - lx * sy + lz * cy, out = (0.25 + 0.75 * sl + (nm > 0 ? 0.45 : 0.3) * lt) * nm, up = 0.95 * smooth(0.55, 1.05, dT / SIT) - 0.12 * smooth(0, 0.6, tq) - 0.3 * lt, fy = r.gy(fx, fz) + (ft.ah + 0.17 * sl) * s, ox = sy * cos(out) + cy * sin(out), oz = cy * cos(out) - sy * sin(out);
    r.ik2(ft.th, ft.ca, ft.ft, fx, fy, fz, sy * 0.45 + cy * nm * 0.5, 0.75, cy * 0.45 - sy * nm * 0.5); const a = hyp(ft.toeO[1], ft.toeO[2]) * s, e = Math.atan2(ft.toeO[1], ft.toeO[2]) + up, ex = fx + ox * cos(e) * a, ey = fy + sin(e) * a, ez = fz + oz * cos(e) * a; r.aimAt(ft.ft, ft.to, ex, ey, ez); r.inheritRaw(ft.to); r.aim(ft.to, ex + ox * cos(up) * s, ey + sin(up) * s, ez + oz * cos(up) * s);
  }
  /* 手：先往兩邊撐一下；倒下後手肘、前臂整條攤平，左手鬆開。剁刀慢半拍才砸到地上，彈兩下躺平 */
  const pre = bump(0.35, 0.95, 1.5, 2.1, dT), w = smooth(0.5, 1.35, th), tb = max(0, dT - FT - 0.16), bR = tb > 0 ? 0.42 * Math.exp(-4.2 * tb) * abs(sin(7.5 * tb)) : 0, bL = tq > 0.05 ? 0.2 * Math.exp(-5 * (tq - 0.05)) * abs(sin(9 * (tq - 0.05))) : 0; st.slapR = bR;
  for (const [sd, k, o1, f1, o2, f2, hh] of [['L', 1, 0.93, 0.36, 0.8, 0.6, 0.64], ['R', -1, 0.95, 0.3, 0.72, 0.7, 0.58]]) {
    const S = b['arm' + sd] * 3, I = b['hand' + sd] * 3, R1 = sd === 'R', x1 = p[S] + (cy * k * 1.15 - sy * 0.9) * s, z1 = p[S + 2] + (-cy * 0.9 - sy * k * 1.15) * s, y1 = max(r.gy(x1, z1) + 0.5 * s, p[S + 1] - 2.9 * s), up = R1 ? 1.5 * bump(FT - 0.75, FT - 0.25, FT - 0.18, FT + 0.16, dT) + bR : bL + (tq > 0 ? 0.4 * hop : 0);
    const eg = r.gy(p[S] + cy * k * 1.3 * s, p[S + 2] - sy * k * 1.3 * s) + 0.6 * s, l1 = 1.755 * s, hz = Math.sqrt(max(0.09, l1 * l1 - (p[S + 1] - eg) * (p[S + 1] - eg))), ex = p[S] + (cy * k * o1 + sy * f1) * hz, ez = p[S + 2] + (cy * f1 - sy * k * o1) * hz, x = ex + (cy * k * o2 + sy * f2) * 1.5 * s, z = ez + (cy * f2 - sy * k * o2) * 1.5 * s, y = r.gy(x, z) + (hh + up) * s;
    const a = pre * (1 - w), t = [lerp(lerp(p[I], x1, a), x, w), lerp(lerp(p[I + 1], y1, a), y, w), lerp(lerp(p[I + 2], z1, a), z, w)], qx = ex - (p[S] + x) / 2, qy = eg + up * 0.45 * s - (p[S + 1] + y) / 2, qz = ez - (p[S + 2] + z) / 2, ql = hyp(qx, qy, qz) || 1;
    armTo(r, b, sd, t[0], t[1], t[2], lerp(cy * k * 0.5 - sy * 0.45, qx / ql, w), lerp(0.7, qy / ql, w), lerp(-sy * k * 0.5 - cy * 0.45, qz / ql, w));
    if (sd === 'L') { const hx = p[I] + (cy * 0.8 + sy * 0.6) * s, hz2 = p[I + 2] + (cy * 0.6 - sy * 0.8) * s; BM.redo(r, b.handL, i => r.aim(i, hx, r.gy(hx, hz2) + 0.6 * s, hz2, w)); const op = smooth(FT - 0.3, FT + 0.75, dT); BM.redo(r, b.gripL, i => { const tw = bump(FT + 1.0, FT + 1.2, FT + 1.3, FT + 1.9, dT); r.rot(i, 0, 0, 0.75 * op - 0.2 * tw); r.fk(i); }); if (b.fgr !== undefined) BM.redo(r, b.fgr, i => { r.rot(i, 0, 0, 1.15 * op - 0.5 * bump(FT + 1.0, FT + 1.2, FT + 1.3, FT + 1.9, dT)); r.fk(i); }); } } /* 手指最後抽一下 */
}

/* 肚子發光的地方：開門時一大團紅光，關著時從縫裡漏一點 */
const LGT = [['spine1', 0xff1c0c, 5.2, 0.8, [0, 2.6, 3.0]]], HO = {}, GLW = [2.6, 0.42, 0.2];
function halos(r, H) { const st = r.st, i = r.def.bi.spine1 * 9, F = [r.R[i + 2], r.R[i + 5], r.R[i + 8]], nt = 1 - (G.dayF === undefined ? 1 : G.dayF), e = st.emK === undefined ? 1 : st.emK, op = sat(st.door || 0), b = 1 + 0.2 * sin(st.bt || 0), o = r.at('spine1', [0, 3.55, 1.75], HO); if (!r.inst) LGT[0][3] = 0.8 * (0.17 + 1.1 * op) * e; /* 看模型的工具：地上的紅光跟著門開大小（遊戲裡是 inst.glowK） */ H.push({ k: 0, x: o.x, y: o.y, z: o.z, s: (0.7 + 0.5 * op) * r.s, c: 0xd83418, o: min(0.6, (0.015 + 0.03 * nt + (0.1 + 0.26 * nt) * op) * e * b), f: F }, { k: 0, x: o.x, y: o.y, z: o.z, s: (1.3 + 1.3 * op) * r.s, c: 0x9c1e0e, o: min(0.45, (0.01 + 0.03 * nt + (0.05 + 0.17 * nt) * op) * e * b), f: F }); return H; }
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.8); return [a, a, a]; };

/* 肉包落地：壓扁彈一下 → 破掉，剩一層攤在地上的皮。回傳 [寬幾倍, 高幾倍] */
function squash(g) { if (!g) return [1, 1]; const a = Math.exp(-7 * g) * cos(17 * g), h = 0.68 - 0.42 * a, b = smooth(0.5, 0.95, g); return [lerp(1.2 + 0.2 * a, 1.6, b), lerp(h, 0.2, b)]; }
/* 看模型的工具用：把招式的東西（吐出來的肉包、被拉的人）擺出來 */
const SACS = [[0, 0], [-0.55, 6.5], [0.6, 7.5]], SHP = [[1, 1, 1], [0.8, 0.92, 1.26], [1.2, 1.04, 0.78]], TNT = [[1, 1, 1], [0.82, 0.94, 0.78], [1.18, 0.86, 0.92]], demo = {
  chop: { dur: 2.9, v: 0, person: true }, sweep: { dur: 2.9, v: 0 }, stagger: { dur: 1.6, v: 0 },
  hook: { dur: 3.9, v: 0, person: true, setup(r, S) { S.tgt.z = S.z + 10; S.tgt.x = S.x; }, step(r, S) { const A = r.act; if (!A || A.k !== 'hook') return; A.aim = { x: S.tgt.x, z: S.tgt.z }; const h = r.st.hk; if (h && h.s === 2 && A.u < HK.back) A.got = 1; if (S.person && A.got && A.u < HK.end) { S.person.x = h.x; S.person.z = h.z; } } },
  spit: { dur: 5.2, v: 0, person: true, setup(r, S) { S.props = []; S.sc = []; S.tgt.z = max(S.tgt.z, 11); }, step(r, S, dt) { const A = r.act; if (!A) return; SPIT.forEach((q, i) => { if (A.u > q && !S['s' + i]) { S['s' + i] = 1; const m = r.at('spine1', [0, 3.35, 2.1], Q2), a = SACS[i], tx = i ? S.x + sin(a[0]) * a[1] : S.tgt.x, tz = i ? S.z + cos(a[0]) * a[1] : S.tgt.z - 2.2, T = 0.85; S.sc.push({ x: m.x, y: m.y, z: m.z, vx: (tx - m.x) / T, vz: (tz - m.z) / T, vy: (0.4 - m.y) / T + 4.9 * T, a: i, i }); } }); S.shades = []; S.men = []; S.props = S.sc.map((q, i) => { const H = SHP[q.i], y0 = 0.36 * H[1]; if (!q.g && (q.y > y0 || q.vy > 0)) { q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y = max(y0, q.y + q.vy * dt); q.z += q.vz * dt; q.a += 3 * dt; } else { q.g = (q.g || 0) + dt; const t = Math.round(q.a / PI) * PI; q.a += (t - q.a) * min(1, dt * 9); } const g = q.g || 0, sq = squash(g), c = cos(q.a), n = sin(q.a), w = sq[0], h = sq[1]; if (g) { q.y = 0.46 * H[1] * h; S.shades.push({ x: q.x, z: q.z, w: 2.6 * smooth(0, 1.2, g) * H[0] + 0.6, l: 3.0 * smooth(0, 1.4, g) * H[2] + 0.6, yaw: q.i, o: 0.72 }); if (g > 0.5) { const u = smooth(0.5, 1.9, g); S.men.push({ x: q.x + 0.5 * sin(q.i * 2) * u, y: -0.1 * (1 - u), z: q.z + 0.35 + 0.3 * u, yaw: [0.2, 0.9, -0.7][q.i], tilt: -1.42 * (1 - smooth(0.25, 1, u)) }); } } void i; return [H[0] * w, 0, 0, 0, 0, H[1] * c * h, H[1] * n * w, 0, 0, -H[2] * n * h, H[2] * c * w, 0, q.x, q.y, q.z, 1]; }); } }
};

BM.reg('shutter', {
  ctl: BM.giant({
    hip: 2.45, f: v => 0.21 + 0.15 * v, duty: 0.62, lift: 0.4, sway: 0.56, bob: 0.16, lean: 0.06, leanV: 1.3, hunch: 0.05, vmax: 5, fallT: FT, fallSide: -1, back: BK, front: 1.9, kneeOut: 0.3, breath: 0.9, headK: 14, headD: 6, neckP: [-0.5, 0.5], neckY: 0.8, reactK: 0.6, settle: 0.22,
    arm: { yaw: 0.05, pit: 0.16, out: 0.12, el: -0.22, swing: 0.13, hand: 0.05, grip: 0.1, sh: 0.05 }, armR: { pit: 0.08, out: 0.2, el: -0.4, swing: 0.36, grip: 0 },
    init(r) { for (const T of r.st.ropes || []) if (T.nm === 'chn') T.g = 1.8; Object.assign(r.st, { baz: -0.1, bel: -0.46, bro: 0, door: 0.03, ap: [0, 0], jy: 0, bt: 0 }); },
    idle(r, X, dt) {
      const st = r.st, w = smooth(0.1, 0.8, X.v), t = st.t, ph = st.ph * 2 * PI, q = (st.ph * 2) % 1; X.gripR = 0;
      /* 走路：很重、左右搖；腳踩下去往下沉再頂起來，肩膀跟腳反方向轉，剁刀慢半拍晃 */
      X.crouch += (0.12 + 0.1 * min(X.v, 2.4) + 0.14 * bump(0, 0.16, 0.2, 0.6, q)) * w; X.rol += -0.1 * sin(ph - 0.35) * w; X.twist += 0.36 * cos(ph) * w; X.knee = 0.3 + 0.12 * w; X.lean += 0.05 * bump(0, 0.2, 0.25, 0.7, q) * w; X.chest += 0.05 * sin(2 * ph - 0.9) * w; X.jaw += 0.14 * bump(0, 0.1, 0.12, 0.5, q) * w;
      X.bar = [-0.14 - 0.3 * sin(ph - 1.0) * w, lerp(-0.5, -0.3, w) + (0.1 * sin(2 * ph - 1.4) + 0.2 * cos(ph - 0.7)) * w, 0.2 * sin(ph - 0.6) * w]; X.barK = lerp(45, 24, w); X.side += 0.2 * sin(t * 0.42) * (1 - w); X.rol += -0.02 * sin(t * 0.42) * (1 - w); X.chest += 0.035 * sin(t * 0.9); X.twist += 0.05 * sin(t * 0.31) * (1 - w);
      X.door = 0.025 + 0.03 * max(0, sin(t * 0.9)); X.rat = 0.25 * max(0, sin(t * 0.9 - 0.6)) + 0.6 * bump(0, 0.05, 0.08, 0.3, q) * w; X.jaw += 0.07 * max(0, sin(t * 0.9));
    },
    act(r, A, X) {
      const u = A.u, t = A.t, K = KF[A.k]; if (A.k === 'stagger') { /* 踉蹌：先被頂得往後仰，再往前栽、膝蓋一沉撐住，肚皮和鐵門跟著震 */ const k = bump(0, 0.18, 0.38, 0.7, u), f = bump(0.42, 0.66, 0.74, 1, u), sd = A.side || 1; X.lean += (-0.26 * k + 0.2 * f) * (A.back || 1); X.chest += -0.16 * k + 0.1 * f; X.rol += sd * (0.13 * k - 0.05 * f); X.twist += sd * 0.22 * k; X.side -= sd * 0.25 * k; X.fwd += -0.4 * k + 0.12 * f; X.crouch += 0.22 * k + 0.45 * f; X.jaw = max(X.jaw, 0.8 * k); X.headP = [-sd * 0.3 * k, -0.45 * k + 0.35 * f, max(k, f)]; X.bar = [-0.7 * k - 0.12, -0.46 + 0.35 * k, 0]; X.barK = 60; X.door = 0.05 + 0.22 * k; X.rat = 1.5 * k + f; hand(r, X, 'L', [3.7, 5.3 - 1.9 * f, 0.9 + 0.5 * f, max(k, f * 0.8)], [0.8, -0.6, -0.2]); hand(r, X, 'R', [-3.8, 4.4 - 0.9 * f, 0.7 + 0.6 * f, max(k, f * 0.8)], [-0.8, -0.6, -0.2]); return; }
      if (!K) return; body(X, key(u, K.B)); X.knee = 0.3 + 0.55 * bump(0.44, 0.53, 0.72, 0.88, u); hand(r, X, 'L', key(u, K.L), [0.9, -0.4, -0.2]); hand(r, X, 'R', key(u, K.R), A.k === 'sweep' ? [-0.7, -0.7, -0.3] : [-0.9, -0.35, -0.2]); X.bar = key(u, K.bar); X.barK = lerp(90, 900, smooth(0.05, 0.2, u)); X.door = 0.03;
      if (A.k === 'chop') { const h = bump(0.3, 0.4, 0.46, 0.49, u); X.rol += sin(t * 31) * 0.008 * h; X.jaw = max(X.jaw, 0.85 * bump(0.42, 0.5, 0.6, 0.75, u)); X.headP = [0, 0.05, 0.6 * bump(0.25, 0.4, 0.6, 0.72, u)]; X.rat = 1.6 * bump(CHOP, CHOP + 0.01, CHOP + 0.03, 0.62, u); if (u > 0.655 && u < 0.71) { X.rol += sin(t * 26) * 0.02; X.twist += sin(t * 19) * 0.03; } } // 刀卡在地裡，扭兩下才拔起來
      else if (A.k === 'sweep') { X.jaw = max(X.jaw, 0.75 * bump(0.44, 0.52, 0.64, 0.8, u)); X.side += key(u, [[0, 0, 0], [0.44, 0, -0.4], [0.64, 0, 0.35], [1, 0, 0]])[0]; X.rat = 0.8 * bump(0.5, 0.56, 0.62, 0.75, u); }
      else if (A.k === 'hook') { const w = bump(0.12, 0.2, 0.34, 0.4, u), a = r.st.hk ? r.st.hk.a - r.yaw : 0; if (X.armL) { X.armL.x += cos(r.yaw) * sin(a) * 0.28 * w + sin(r.yaw) * cos(a) * 0.28 * w; X.armL.z += (cos(r.yaw) * cos(a) - sin(r.yaw) * sin(a)) * 0.28 * w; } X.side += 0.12 * sin(a) * w; X.fwd += 0.1 * cos(a) * w; X.rol -= 0.03 * sin(a) * w; X.gripL = 0.35; const pl = bump(0.62, 0.7, 0.82, 0.9, u) * (A.got ? 1 : 0.5); X.crouch += 0.2 * pl; X.lean -= 0.08 * pl; if (A.got) X.twist += sin(t * 11) * 0.03 * pl; X.jaw = max(X.jaw, 0.8 * bump(0.38, 0.46, 0.55, 0.65, u)); }
      else if (A.k === 'spit') {
        const op = lerp(smooth(0.13, 0.385, u), clamp((u - 0.15) / 0.215, 0, 1), 0.5) * (1 - smooth(0.795, 0.835, u)), sh = bump(0.02, 0.12, 0.2, 0.32, u); X.door = 0.03 + 0.97 * (op - 0.045 * sin(clamp((u - 0.15) / 0.22, 0, 1) * PI * 6) * bump(0.15, 0.19, 0.33, 0.37, u)); X.rat = 2.2 * bump(0.1, 0.16, 0.33, 0.38, u) + 2.5 * bump(0.8, 0.83, 0.85, 0.93, u) + 0.4 * sh; X.barD = 1; X.rol += sin(t * 34) * 0.012 * sh; X.headP = [0.1 * sin(t * 3) * op, lerp(0.35, -0.4, smooth(0.14, 0.3, u)), 0.8 * max(sh, op)]; X.jaw = max(X.jaw, 0.9 * op);
        for (const q of SPIT) { const g = bump(q - 0.05, q - 0.02, q - 0.015, q, u), o = bump(q - 0.012, q + 0.012, q + 0.02, q + 0.085, u); X.lean += -0.1 * g + 0.34 * o; X.chest += -0.1 * g + 0.26 * o; X.crouch += 0.1 * g + 0.3 * o; X.fwd += -0.15 * g + 0.3 * o; X.pump = (X.pump || 0) + 0.22 * g - 0.12 * o; } // 每吐一個，整個人縮一下再往前一頂
      }
    },
    extra(r, X, dt, chain, b) {
      const st = r.st, n = max(1, Math.ceil(dt / 0.012)), dt1 = dt / n; for (let i = 0; i < n; i++) { SP(st, 'door', X.door || 0, 420, 32, dt1); if (st.door < 0) { st.door = 0; st.doorV = -(st.doorV || 0) * 0.3; } if (st.door > 1.02) { st.door = 1.02; st.doorV = 0; } } st.rat = X.rat || 0; r.loc[b.drum * 3 + 1] = -st.door * 7.5;
      /* 裡面的肉一跳一跳 */ const live = st.dead ? 1 - smooth(1.5, 4.5, st.deadT) : 1; st.bt += dt * (4.2 + 3 * sat(st.door)) * live; const bt = Math.pow(max(0, sin(st.bt)), 3) * live; r.sc[b.core] = (1 + 0.09 * bt + (X.pump || 0)) * (1 + 0.1 * sat(st.door)); r.sc[b.coreB] = 1 + 0.12 * Math.pow(max(0, sin(st.bt - 0.7)), 3) * live + 0.5 * (X.pump || 0);
      /* 肥肉：身體往下沉、停住時慢半拍晃 */ { const y = r.p[b.spine1 * 3 + 1] - r.y, v = st.py === undefined ? 0 : (y - st.py) / max(dt, 1e-3); st.py = y; const kick = clamp((v - (st.pv || 0)), -3, 3); st.pv = v; st.jyV = (st.jyV || 0) - kick * 1.5 - (r.stepK || 0) * 1.7; r.stepK = 0; for (let i = 0; i < n; i++) SP(st, 'jy', 0, 70, st.dead ? 3 : 3.6, dt1); const j = clamp(st.jy, -0.6, 0.6);
        /* 左右晃：肚子比骨盆慢半拍 */ const cy = cos(r.yaw), sy = sin(r.yaw), lx = (r.p[b.pelvis * 3] - r.x) * cy - (r.p[b.pelvis * 3 + 2] - r.z) * sy, vx = st.plx === undefined ? 0 : clamp((lx - st.plx) / max(dt, 1e-3), -4, 4); st.plx = lx; const kx = clamp(vx - (st.pvx || 0), -2, 2); st.pvx = vx; st.jxV = (st.jxV || 0) - kx * 1.3; for (let i = 0; i < n; i++) SP(st, 'jx', 0, 52, 3.4, dt1); const jx = clamp(st.jx, -0.5, 0.5), sp = b.spine1 * 3, s2 = b.spine2 * 3, k1 = st.dead ? 0.12 : 0.2;
        r.loc[sp + 1] = -k1 * j; r.loc[s2 + 1] = k1 * 0.85 * j; r.loc[sp + 2] = -k1 * 1.1 * jx; r.loc[s2 + 2] = k1 * 0.95 * jx; r.loc[sp] = 0.1 * jx; r.loc[s2] = -0.08 * jx;
        r.loc[b.flabL * 3 + 2] = -0.42 * j - 0.3 * jx; r.loc[b.flabR * 3 + 2] = 0.42 * j - 0.3 * jx; r.loc[b.boobL * 3 + 1] = -0.5 * j; r.loc[b.boobR * 3 + 1] = -0.5 * j; r.loc[b.boobL * 3 + 2] = r.loc[b.boobR * 3 + 2] = -0.3 * jx; r.sc[b.flabL] = 1 + 0.05 * j - 0.05 * jx; r.sc[b.flabR] = 1 + 0.05 * j + 0.05 * jx; }
      /* 圍裙：膝蓋頂到哪裡就被推到哪裡，放下來時慢慢垂回去 */ if (!r.first) ['L', 'R'].forEach((sd, i) => { const k = b['calf' + sd] * 3, h = b.pelvis * 3, f = b.pelvis * 9, dx = r.p[k] - r.p[h], dy = r.p[k + 1] - r.p[h + 1], dz = r.p[k + 2] - r.p[h + 2], R = r.R, ly = (R[f + 1] * dx + R[f + 4] * dy + R[f + 7] * dz) / r.s, lz = (R[f + 2] * dx + R[f + 5] * dy + R[f + 8] * dz) / r.s, want = clamp(Math.atan2(lz + 0.62 - 1.36, max(0.35, -0.2 - ly)), 0, 1.5), a = st.ap[i], ly2 = st.dead ? smooth(0.7, 1.4, Math.pow(sat(st.deadT / FT), 2.2) * 1.5) : 0, w2 = lerp(want, -0.28, ly2); st.ly2 = ly2; st.ap[i] = w2 > a ? lerp(a, w2, min(1, dt * 22)) : lerp(a, w2, min(1, dt * 5)); r.loc[b['apr' + sd + '0'] * 3 + 1] = -st.ap[i] - 0.03 * sin(st.t * 1.4 + i); r.loc[b['apr' + sd + '1'] * 3 + 1] = (st.dead && st.ly2 > 0 ? lerp(st.ap[i] * 0.45, 0.5, st.ly2) : st.ap[i] * 0.45) + 0.05 * sin(st.t * 1.4 + i - 0.8); });
      for (const T of st.ropes) chain[T.ids[0]] = () => { for (const i of T.ids) r.done[i] = 1; };
    },
    late(r, X, dt, b) {
      const st = r.st; if (!st.dead) { const sw0 = r.feet.map(f => f.sw0); ownSteps(r, dt); r.feet.forEach((f, i) => { if (sw0[i] && !f.sw) r.stepK = 1; f.sw0 = f.sw; }); legs(r, b, X); } st.glK = 0.02 + 0.98 * smooth(0.1, 0.9, st.door || 0) * (st.dead ? 1 - smooth(1, 5, st.deadT) : 1) * (0.85 + 0.15 * sin(st.bt || 0)); if (st.emK === undefined) st.emK = 1; { const m = r.mat && r.mat.userData.u; if (m) m.uGlow.value.set(GLW[0] * st.glK, GLW[1] * st.glK, GLW[2] * st.glK); } if (st.dead) { fallen(r, b); const e = smooth(0.5, 1.4, Math.pow(sat(st.deadT / FT), 2.2) * 1.5); X.bar = [lerp(-0.45, -1.0, e), lerp(-0.6, -0.115, e) + 0.55 * bump(FT - 0.75, FT - 0.25, FT - 0.18, FT + 0.14, st.deadT) + 0.5 * (st.slapR || 0), 1.52 * e]; X.barK = st.deadT > FT - 0.8 ? 600 : 60; } else if (!X.bar) X.bar = [-0.1, -0.46, 0]; holdBar(r, X, dt, b); for (let i = 0; i < 4; i++) { const k = b['sh' + i]; r.inherit(k); } door(r, b); hem(r, b);
      for (const T of st.ropes) if (T.nm === 'chn') chain13(r, T, dt, X); else BM.rope(r, T, dt);
    },
    dead(r, X, e, t) { X.door = 0.04 + 0.1 * smooth(SIT - 0.05, SIT + 0.2, t) + 0.42 * smooth(1.5, 2.6, t) + 0.16 * smooth(FT, FT + 0.25, t); /* 只往上滑，不會再關回來 */ X.rat = 1.6 * Math.exp(-3 * abs(t - SIT)) + 2.2 * Math.exp(-3 * abs(t - FT)); X.jaw = 0.55 * smooth(0, 0.6, t) - 0.2 * smooth(3.2, 5.2, t); X.headP = [r.st.fallS * (0.2 * smooth(0.6, 1.6, t) + 0.55 * smooth(2.6, 4.2, t)), 0.45 * bump(0.6, 1.2, 1.5, 2.2, t) - 0.3 * smooth(2.1, 2.7, t) + 0.12 * bump(FT, FT + 0.12, FT + 0.2, FT + 0.6, t)]; r.st.emK = lerp(1.15, 0.05, smooth(1, 5.2, t)); const m = r.mat && r.mat.userData.u; if (m) m.uEmK.value = r.st.emK; if (r.inst) r.inst.glowK = 0.5 * (1 - smooth(1.5, 5.5, t)); }
  }),
  sh: [['footL', 0.95, 0.75], ['footR', 0.95, 0.75], ['pelvis', 2.5, 0.42, [0, 0, 0.1]]], light: LGT, halos, haloTex, demo
});
BM.shutter = { HK, EDGE, SACS };

/* ================= 後半：招式、特效、聲音 ================= */
const BS = G.beasts; if (!BS || !BS.add || !BS.api) return;
const { X, P, R, fwd, snd, VF, low, phone, hurtNpc, hitPlayer, tip1, say } = BS.api, E = G.ent, FX = G.fx, UD = G.undead, UM = G.undeadMdl, M1 = {}, M2 = {}, M3 = {};
const isOpen = u => (u.rig.st.door || 0) > 0.4, r3 = o => ({ x: o.x, y: o.y, z: o.z });
function sparks(p, k, soft) { const V = VF(); if (!V || !V.puff) return; k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); if (low()) k = Math.ceil(k * 0.5); for (let i = 0; i < k; i++) { const b = R(0, 6.28), v = soft ? R(0.4, 2) : R(2, 9); V.puff('ember', { x: p.x, y: p.y, z: p.z, vx: cos(b) * v, vy: soft ? R(0, 1.6) : R(1.5, 7), vz: sin(b) * v, life: R(0.3, 0.8), s0: 0.06, s1: 0.02, a0: 1, a1: 0, c0: 0xffe0a0, c1: 0xff6a1a, grav: 9, ground: true }); } }
/* 黏液、血水：從 p 往 (dx dz) 噴 */
function goo(p, dx, dz, k, v0) { const V = VF(); if (!V || !V.puff) return; for (let i = 0; i < (low() ? k * 0.45 : k); i++) { const v = R(0.3, 1) * (v0 || 6); V.puff('blood', { x: p.x + R(-0.4, 0.4), y: p.y + R(-0.4, 0.4), z: p.z + R(-0.4, 0.4), vx: dx * v + R(-1.5, 1.5), vy: R(-0.5, 2.5), vz: dz * v + R(-1.5, 1.5), life: R(0.7, 1.3), s0: R(0.06, 0.16), s1: 0.06, a0: 0.95, a1: 0.8, c0: 0x4a120e, grav: 9.8, ground: true }); } for (let i = 0; i < (low() ? 2 : 5); i++) V.puff('mist', { x: p.x, y: p.y, z: p.z, vx: dx * 2 + R(-1, 1), vy: R(-0.2, 0.8), vz: dz * 2 + R(-1, 1), life: R(0.6, 1), s0: 0.4, s1: 1.5, a0: 0.35, a1: 0, c0: 0x5a1a14, c1: 0x280a08 }); }

/* 鉤子飛的時候：碰到人就鉤住，整個人被拉過來；狂點可以掙脫 */
function hookTick(n, u, a, A, dt) {
  const h = u.rig.st.hk; if (!h) return; if (A.u > 0.12 && A.u < HK.go) { a.wT = (a.wT || 0) - dt; if (a.wT <= 0) { a.wT = lerp(0.62, 0.34, smooth(0.12, 0.36, A.u)); snd('shutter_whirl', n, { v: 0.8, r: lerp(0.8, 1.25, smooth(0.12, 0.38, A.u)), far: 60 }); } }
  if (h.s === 2 && !A.got && !A.miss) { A.miss = 1; const g = { x: h.x, y: X.surf(h.x, h.z) + 0.12, z: h.z }; sparks(g, 12); snd('shutter_chain', { x: g.x, y: g.y, z: g.z, und: u }, { v: 0.9, r: 1.2, far: 60 }); const V = VF(); if (V && V.decal) V.decal('scorch', g.x, 0, g.z, { size: 0.5, life: 40, alpha: 0.7 }); return; }
  if (h.s !== 1 || A.got || A.miss) { if (h.s !== 1) a.h0 = null; return; }
  const o1 = r3(h), o0 = a.h0 || o1, p = P(); a.h0 = o1; const near = (x, y, z) => { const dx = o1.x - o0.x, dy = o1.y - o0.y, dz = o1.z - o0.z, l = dx * dx + dy * dy + dz * dz || 1e-6, q = sat(((x - o0.x) * dx + (y - o0.y) * dy + (z - o0.z) * dz) / l); return hyp(x - o0.x - dx * q, y - o0.y - dy * q, z - o0.z - dz * q); };
  let who = null; if (BS.canGrab(n, 'player') && near(p.x, (p.y || 0) + 1.0, p.z) < 0.95) who = 'player'; else X.near(o1.x, o1.z, 1.7, m => { if (!who && !m.und && BS.canGrab(n, m) && near(m.x, (m.y || 0) + 1.0, m.z) < 0.95) who = m; }); if (!who) return;
  const w = who === 'player' ? p : who, end = () => { A.got = 0; A.miss = 1; }; A.got = 1; h.s = 2; h.x = w.x; h.z = w.z; h.pl = null; snd('shutter_chain', n, { v: 1, r: 0.95, must: true, far: 60 }); X.bleed(n, w.x, (w.y || 0) + 1.1, w.z, 0, 0, 14, true); if (who === 'player') { G.hurtPlayer(7, n); say('被鉤住了！快掙脫！', 1.8); }
  const g = BS.grab(n, who, { dur: max(0.3, (HK.end - 0.01 - A.u) * A.dur), sq: 3, at() { const k = u.rig.st.hk; return { x: k.x, y: k.y - 1.1, z: k.z }; }, escape: end, lost: end,
    done(g2) { const F = fwd(n); end(); if (g2.isP) { hitPlayer(n, 8, F.x, F.z, 0, '被拖到屠夫腳邊了，快跑！'); BS.letGo(g2, 0); } else { hurtNpc(n, g2.who, 60, F.x, F.z); BS.letGo(g2, 1.5, F.x, F.z); } u.cd = min(u.cd, 0.5); } }); a.g = g; if (!g) end();
}

/* 吐出來的肉包：黏膜裹著一個人，落地破掉，裡面的殭屍爬起來 */
const kids = n => { let c = 0; for (const m of UD.list) if (!m.removed && m.hp > 0 && m.und.shBy === n) c++; return c; };
function hatch(n, u, x, z) {
  const g = X.surf(x, z), F = { x: x - n.x, z: z - n.z }, l = hyp(F.x, F.z) || 1, q = { x, y: g + 0.45, z }; goo(q, F.x / l, F.z / l, 26, 5); goo(q, -F.x / l, -F.z / l, 12, 3); snd('shutter_burst', { x, y: g, z, und: u }, { v: 0.9, r: R(0.9, 1.15), must: true, far: 60 }); const V = VF(); if (V && V.decal) V.decal('pool', x, 0, z, { size: R(1.2, 1.6), life: 40, alpha: 0.85 });
  if (n.removed || n.hp <= 0 || kids(n) >= 4 || UD.count() >= UD.max() || UD.nearReal(x, z, X.SAFE.walk) || G.world.hitsSolid(x, z, 0.4)) return; const K = (UM.KINDS || []).filter(k => UM.ready(k)); if (!K.length) return; const p = P(), m = UD.make(K[Math.random() * K.length | 0], x, z, Math.atan2(p.x - x, p.z - z), { lie: R(0.35, 0.9) }); if (!m) return; m.und.shBy = n; m.und.seen = { x: p.x, z: p.z, t: G.t }; u.born = (u.born || 0) + 1;
}
const HUSK = [];
function husk(u, o0, i, x, z) { // 破掉的肉膜攤在地上，過一陣子慢慢爛掉
  const o = BM.prop(u.inst.def, { emK: 0.5, skin: TNT[i] }); if (!o) return; if (HUSK.length >= (low() || phone() ? 2 : 5)) dropHusk(0); o.rotation.set(Math.round(o0.rotation.x / PI) * PI, o0.rotation.y, 0); const box = new THREE.Group(); box.add(o); o.scale.set(...SHP[i]); box.userData.free = o.userData.free; box.position.set(x, X.surf(x, z), z); G.scene.add(box); HUSK.push({ o: box, t0: G.t, y: X.surf(x, z), h: 0.46 * SHP[i][1], u: o.children[0].material.userData.u });
}
function dropHusk(i) { const h = HUSK[i]; G.scene.remove(h.o); if (h.o.userData.free) h.o.userData.free(); HUSK.splice(i, 1); }
function huskTick() { for (let i = HUSK.length - 1; i >= 0; i--) { const h = HUSK[i], t = G.t - h.t0; if (t > 16 || t < -1) { dropHusk(i); continue; } const q = squash(max(0.001, t)); h.o.scale.set(q[0], q[1], q[0]); h.o.position.y = h.y + h.h * q[1]; if (h.u && h.u.uGone) h.u.uGone.value = sat((t - 13.5) / 2.5); } }
function spitOne(n, u, a, i) {
  const m = r3(u.rig.at('spine1', [0, 3.35, 2.1], M1)), F = fwd(n); goo(m, F.x, F.z, 34, 11); snd('shutter_spit', n, { v: 1, r: R(0.9, 1.1), must: true, far: 70 }); G.shake = max(G.shake, 0.22 * sat(1 - u.dP / 24)); if (i === 2 && (low() || phone())) return; const H = SHP[i] || SHP[0], obj = BM.prop(u.inst.def, { emK: 1, skin: TNT[i] }); if (!obj) return;
  let to = a.aim ? { x: a.aim.x, z: a.aim.z } : { x: n.x + F.x * 9, z: n.z + F.z * 9 }; if (i) { const q = SACS[i], y = n.yaw + q[0] * R(0.8, 1.2), d = q[1] * R(0.85, 1.15); to = { x: n.x + sin(y) * d, z: n.z + cos(y) * d }; } const D = hyp(to.x - m.x, to.z - m.z);
  BS.toss(n, { obj, x: m.x, y: m.y, z: m.z, to, T: clamp(0.55 + D / 26, 0.7, 1.3), g: 9.8, spin: [R(2, 4), R(-1, 1), R(-1, 1)], r: 0.62, rad: 1.3, dmg: 14, pw: 0, rest: 0.36, stay: 0, msg: '被肉包砸到了！', trail(s, dt) { const V = VF(), k = 1 + 0.12 * sin(s.t * 17); obj.scale.set(H[0] / k, H[1] * k, H[2]); if (V && V.puff && Math.random() < 30 * dt * (low() ? 0.4 : 1)) V.puff('blood', { x: s.x, y: s.y, z: s.z, vx: s.vx * 0.4 + R(-0.6, 0.6), vy: s.vy * 0.4, vz: s.vz * 0.4 + R(-0.6, 0.6), life: 1, s0: R(0.05, 0.12), s1: 0.05, a0: 0.9, a1: 0.7, c0: 0x54160f, grav: 9.8, ground: true }); },
    hit(s, k, x, y, z, who) { const l = hyp(s.vx, s.vz) || 1, ux = s.vx / l, uz = s.vz / l; if (k === 'player') hitPlayer(n, 14, ux, uz, 3, '被肉包砸到了！'); else if (k === 'npc') X.fling(who, ux, uz, 5, 3, 40, n); else if (k === 'car') { E.damageVeh(who, 40, false); } husk(u, obj, i, x, z); hatch(n, u, x, z); return true; } });
}

const gen = G.undeadSnd && G.undeadSnd.gen, OO = [[300, 90, 1], [690, 130, 0.75], [1900, 260, 0.22]], IRON = [[430, 22, 1], [1130, 34, 0.8], [2350, 60, 0.55], [3900, 120, 0.3]];
BS.add({
  id: 'shutter', name: '鐵捲門屠夫', glow: GLW, cls: 'giant', hp: 6400, rad: 1.75, run: 2.5, walk: 1.3, turn: 0.7, scare: 60, drop: [2600, 5200], hold: 4.6, fall: [7.2, 1.9], stag: 400, stagCd: 9,
  warn: ['鐵捲門屠夫！', '等牠肚子的鐵捲門捲開，打裡面發紅的肉'],
  s: { hurt: ['shutter_hurt', 1, 0.8], die: ['shutter_die', 1, 1], warn: ['shutter_roar', 1, 0.5], groan: [['shutter_breath', 1], ['shutter_breath', 0.85], ['shutter_rattle', 0.9, 0.5]] },
  snd: gen && {
    roar: () => gen.mix([gen.vox(2.8, { f: [[0, 62], [0.2, 118], [0.6, 96], [1, 44]], F: OO, n: 1, r: 0.8, rf: 24, j: 0.07, e: [[0, 0], [0.1, 0.95], [0.45, 1], [0.8, 0.75], [1, 0]], d: 4.5, low: 1 }), 1], [gen.vox(1.6, { f: [[0, 150], [0.3, 260], [1, 120]], F: [[620, 120, 1], [1500, 200, 0.5]], n: 0.7, r: 0.7, rf: 39, j: 0.1, e: [[0, 0], [0.2, 0.8], [1, 0]], d: 3 }), 0.35, 0.3], [gen.clicks(1.2, 14, { lo: 700, hi: 2400, len: 0.05, at: k => k * 0.06 }), 0.3, 1.4]),
    hurt: () => gen.mix([gen.vox(0.85, { f: [[0, 92], [0.22, 146], [1, 66]], F: OO, n: 0.8, r: 0.6, rf: 30, j: 0.08, e: [[0, 0], [0.07, 1], [0.5, 0.7], [1, 0]], d: 3, low: 0.9 }), 1], [gen.clicks(0.6, 6, { lo: 600, hi: 1900, len: 0.06, at: k => k * 0.055 }), 0.35]),
    die: () => gen.mix([gen.vox(4, { f: [[0, 110], [0.12, 150], [0.5, 74], [1, 32]], F: OO, n: 1, r: 0.72, rf: 20, j: 0.07, e: [[0, 0], [0.05, 1], [0.5, 0.75], [1, 0]], d: 4, low: 1 }), 1], [gen.clicks(2.4, 22, { lo: 300, hi: 1700, len: 0.09 }), 0.45, 1.6], [gen.hiss(2, { bp: [[0, 700], [1, 220]], w: 420, e: [[0, 0], [0.3, 1], [1, 0]], grain: 0.6 }), 0.5, 2]),
    breath: () => gen.mix([gen.hiss(2.4, { bp: [[0, 300], [0.35, 760], [0.5, 260], [1, 190]], w: 300, e: [[0, 0], [0.25, 0.7], [0.42, 0.1], [0.62, 1], [1, 0]], grain: 0.6 }), 1], [gen.vox(1.1, { f: 52, F: OO, n: 0.8, r: 0.9, rf: 12, j: 0.1, e: [[0, 0], [0.4, 1], [1, 0]], low: 1 }), 0.6, 1.1]),
    rattle: () => gen.mix([gen.clicks(0.9, 16, { lo: 900, hi: 3200, len: 0.035 }), 0.7], [gen.hiss(0.9, { bp: [[0, 1700], [1, 1100]], w: 900, e: [[0, 0], [0.1, 1], [1, 0]], grain: 0.9 }), 0.35]), // 鐵片抖
    open: () => gen.mix([gen.clicks(1.05, 30, { lo: 520, hi: 2300, len: 0.05, at: k => k * 0.028 + 0.02 * sin(k * 1.7) }), 1], [gen.vox(1.0, { f: [[0, 58], [0.6, 92], [1, 104]], F: IRON, n: 0.4, r: 0.8, rf: 34, j: 0.04, e: [[0, 0], [0.1, 0.8], [0.85, 1], [1, 0]], d: 3 }), 0.55], [gen.hiss(1.0, { bp: [[0, 900], [1, 2100]], w: 1200, e: [[0, 0], [0.2, 1], [0.9, 0.8], [1, 0]], grain: 0.8 }), 0.4]), // 嘩啦啦捲上去
    slam: () => gen.mix([gen.clicks(0.32, 14, { lo: 700, hi: 2600, len: 0.04, at: k => k * 0.019 }), 0.7], [gen.clicks(0.9, 5, { lo: 120, hi: 640, len: 0.26, at: k => 0.27 + k * 0.045 }), 1.1], [gen.vox(1.0, { f: [[0, 96], [1, 62]], F: IRON, n: 0.2, r: 0.4, rf: 19, j: 0.02, e: [[0, 0], [0.03, 1], [0.3, 0.4], [1, 0]] }), 0.5, 0.27]), // 刷一聲砸下來
    clang: () => gen.mix([gen.clicks(0.5, 4, { lo: 180, hi: 1500, len: 0.2, at: k => k * 0.02 }), 1], [gen.vox(1.5, { f: [[0, 132], [1, 118]], F: IRON, n: 0.12, r: 0.25, rf: 11, j: 0.01, e: [[0, 0], [0.01, 1], [0.25, 0.4], [1, 0]] }), 0.7]), // 大鐵板砸地
    chain: () => gen.clicks(0.8, 18, { lo: 1100, hi: 3600, len: 0.045 }),
    whirl: () => gen.mix([gen.hiss(0.55, { bp: [[0, 300], [0.5, 900], [1, 320]], w: 420, e: [[0, 0], [0.5, 1], [1, 0]] }), 1], [gen.clicks(0.45, 6, { lo: 1300, hi: 3000, len: 0.03 }), 0.3]),
    spit: () => gen.mix([gen.vox(0.7, { f: [[0, 60], [0.3, 104], [1, 48]], F: OO, n: 1.2, r: 0.9, rf: 26, j: 0.12, e: [[0, 0], [0.12, 1], [0.5, 0.7], [1, 0]], d: 5, low: 1 }), 1], [gen.hiss(0.55, { bp: [[0, 500], [0.2, 1500], [1, 300]], w: 700, e: [[0, 0], [0.1, 1], [1, 0]], grain: 0.9 }), 0.8]),
    burst: () => gen.mix([gen.hiss(0.6, { bp: [[0, 1400], [0.15, 700], [1, 240]], w: 700, e: [[0, 0], [0.02, 1], [0.4, 0.5], [1, 0]], grain: 0.95 }), 1], [gen.clicks(0.5, 7, { lo: 120, hi: 500, len: 0.07 }), 0.5])
  },
  pm: { weak: 2.5, iron: 1, head: 1.35, torso: 0.75 },
  /* 捲門打開時打進去才是弱點；鐵皮幾乎打不動 */
  onHit(n, u, part) { if (part === 'weak') { if (isOpen(u)) { u.vHit = G.t; return 1; } tip1('shshut', '鐵捲門關著，打不進去。等牠自己捲開！', 3); return 0.09; } if (part === 'iron') return 0.22; return 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (part === 'iron' || (part === 'weak' && !isOpen(u))) { if (!(u.rtT > G.t)) { u.rtT = G.t + 0.5; snd('shutter_rattle', n, { v: 0.35, r: R(0.9, 1.2), far: 40 }); } return BS.hitMetal(n, x, y, z, dx, dz); } BS.gush(n, x, y, z, dx, dz, part === 'weak' ? dmg * 1.4 : dmg); },
  noHole: part => part === 'iron' || part === 'weak',
  attacks: [
    { k: 'chop', dur: 2.9, min: 2.6, max: 8.6, face: 0.45, cd: [1.6, 3], own: [3, 6], first: [0, 2], w: 1.3, lock: 0.33, turn: [0.33, 1.6], start(n) { snd('bgrunt', n, { v: 0.9, r: 0.72, far: 60 }); }, hits: [[0.44, n => snd('shutter_hurt', n, { v: 0.9, r: 0.8, far: 60 })], [CHOP, (n, u, a) => { const q = r3(u.rig.at('blade', EDGE, M1)); BS.smash(n, q.x, q.z, 2.5, 1.45, '被剁刀劈到了！', { snd: ['shutter_clang', 0.8, 1] }); sparks(r3(u.rig.at('blade', TIPB, M2)), 18); sparks({ x: q.x, y: q.y + 0.1, z: q.z }, 14); const V = VF(), F = fwd(n); if (V && V.decal) for (let i = -1; i < 2; i++) V.decal('scorch', q.x + F.x * i * 1.1, 0, q.z + F.z * i * 1.1, { size: 0.55, life: 60, alpha: 0.7 }); snd('shutter_rattle', n, { v: 0.6, far: 50 }); void a; }], [0.7, (n, u) => { const q = r3(u.rig.at('blade', TIPB, M1)); BS.api.dust(q.x, q.z, 6, 2); snd('shutter_clang', n, { v: 0.35, r: 1.5, far: 40 }); }]], tip: '牠舉起剁刀要劈下來了，往旁邊跑！' },
    { k: 'sweep', dur: 2.9, min: 0, max: 6.9, face: 0.9, cd: [1.6, 3], own: [4, 7], first: [0, 2], lock: 0.2, turn: [0.22, 1.1], start(n) { snd('bgrunt', n, { v: 0.8, r: 0.8, far: 50 }); }, hits: [[SWP, n => { BS.sweep(n, 6.8, -1, 22, 11, '被剁刀掃到了！', 1.3, 3.4); snd('shutter_whirl', n, { v: 1, r: 0.6, must: true, far: 60 }); }]], tip: '牠把剁刀拉到後面，要橫掃了，快往後退！' },
    { k: 'hook', dur: 3.9, min: 7, max: 14, face: 0.5, cd: [1.4, 2.6], own: [7, 11], first: [1, 4], w: 1.5, lock: 0.36, turn: [0.38, 1.2], los: true, veh: false, start(n) { snd('shutter_chain', n, { v: 1, r: 0.85, far: 60 }); }, hits: [[HK.go, n => { snd('shutter_whirl', n, { v: 1, r: 1.5, must: true, far: 70 }); snd('shutter_hurt', n, { v: 0.7, r: 0.9, far: 50 }); }]], tick(n, u, a, A, dt) { hookTick(n, u, a, A, dt); if (A.got && A.u > HK.back && !a.pl) { a.pl = 1; snd('shutter_chain', n, { v: 0.9, r: 0.8, far: 60 }); } return 0; }, end(n, u, a) { const g = a.g && BS.holding(n); if (g) BS.letGo(g, 1); }, tip: '牠在甩鐵鍊！看準丟出來的方向，往旁邊閃' },
    { k: 'spit', dur: 5.2, min: 3.5, max: 18, face: 0.7, cd: [1.8, 3], own: [12, 18], first: [3, 7], w: 1.7, lock: 0.37, turn: [0.36, 0.9], los: true, when: n => kids(n) < 3, start(n) { snd('shutter_breath', n, { v: 1, r: 1.1, far: 60 }); }, hits: [[0.17, n => snd('shutter_open', n, { v: 1, must: true, far: 80 })], [SPIT[0], (n, u, a) => spitOne(n, u, a, 0)], [SPIT[1], (n, u, a) => spitOne(n, u, a, 1)], [SPIT[2], (n, u, a) => spitOne(n, u, a, 2)], [0.79, n => { snd('shutter_slam', n, { v: 1, must: true, far: 80 }); }], [0.835, (n, u) => { G.shake = max(G.shake, 0.25 * sat(1 - u.dP / 22)); sparks(r3(u.rig.at('spine1', [0, 2.5, 1.75], M1)), 10, 1); }]], tip: '肚子的鐵捲門打開了！打裡面發紅的肉' }
  ],
  /* 交件照多拍幾張（只有拍照工具會看） */
  shots: { '6近看_弱點': ['--view', '斜前,前', '--r', '1.5'], more: [['6近看_弱點_門打開', ['sheet', '--act', 'spit', '--t', 2, '--zoom', '0,3.4,2.4', '--r', 1.5, '--view', '20,5;50,5', '--size', '860x700']], ['2晚上_門打開', ['sheet', '--act', 'spit', '--t', 2, '--night', '--view', '20,5;50,5', '--size', '860x700']], ['招式4_spit_門捲到一半', ['strip', '--act', 'spit', '--from', 0.9, '--to', 1.9, '--n', 6, '--view', '20,6']], ['招式2_sweep_從上面看', ['strip', '--act', 'sweep', '--from', 1.3, '--to', 2.3, '--n', 6, '--view', '0,50']], ['招式3_hook_側面', ['strip', '--act', 'hook', '--from', 1.4, '--to', 3, '--n', 6, '--view', '90,8']], ['招式1_chop_晚上', ['strip', '--act', 'chop', '--from', 0.5, '--to', 2, '--n', 6, '--night']], ['9倒下_左後', ['strip', '--act', 'die', '--from', 1.8, '--to', 4.8, '--n', 6, '--view', '120,14', '--person', '6,4']]] },
  onMake(n, u) { u.rig.mat = u.inst.mat; u.rig.inst = u.inst; },
  onDie(n, u) { let a = 0, b = 0, t = 0; BS.hazard({ x: n.x, z: n.z, r: 0.01, life: 7, dps: 0, car: 0, fx(h, dt, q, V) { if (n.removed) { h.t = h.life; return; } t = u.rig.st.deadT || 0; if (!a && t > SIT) { a = 1; const o = r3(u.rig.pt('pelvis', M1)); snd('crack', n, { v: 0.9, r: 0.6, must: true, far: 70 }); snd('shutter_rattle', n, { v: 1, r: 0.8, far: 60 }); BS.api.dust(o.x, o.z, 14, 4); G.shake = max(G.shake, 0.4 * sat(1 - u.dP / 28)); } if (!b && t > FT) { b = 1; const o = r3(u.rig.pt('spine2', M1)); snd('shutter_clang', n, { v: 1, r: 0.62, must: true, far: 90 }); snd('shutter_slam', n, { v: 0.9, r: 0.85, far: 80 }); BS.api.dust(o.x, o.z, 22, 6); sparks({ x: o.x, y: X.surf(o.x, o.z) + 0.2, z: o.z }, 16); G.shake = max(G.shake, 0.6 * sat(1 - u.dP / 32)); }
      if (t > FT && Math.random() < dt * 7 * q * (1 - h.t / h.life)) { const p = u.rig.at('spine1', [R(-0.5, 0.5), 3.2, 1.7], M3); V.puff('mist', { x: p.x, y: p.y, z: p.z, vx: R(-0.3, 0.3), vy: R(0.4, 1), vz: R(-0.3, 0.3), life: 1.4, s0: 0.3, s1: 1.2, a0: 0.25, a1: 0, c0: 0x5a2018, c1: 0x2a100c }); } } }); },
  fx(n, u, dt, q, V) {
    const r = u.rig, st = r.st; if (st.dead) return; const U0 = u.inst.mat.userData.u, op = sat(st.door || 0), bt = 0.5 + 0.5 * sin(st.bt || 0); U0.uEmK.value = 0.85 + 0.2 * bt + 0.55 * op; u.inst.glowK = 0.14 + 0.06 * bt + 1.1 * op; if (!V || !V.puff || u.dP > 60) return; const go = k => Math.random() < dt * k * q;
    if (st.cut && (st.v > 0.4 || (r.act && r.act.k !== 'chop')) && go(26)) { const p = r.at('blade', TIPB, M1); sparks({ x: p.x, y: X.surf(p.x, p.z) + 0.08, z: p.z }, 1.4, 1); if (!(u.scT2 > G.t)) { u.scT2 = G.t + 1.1; snd('shutter_chain', n, { v: 0.25, r: 0.6, far: 30 }); } } // 刀尖刮過柏油
    if (op > 0.3 && go(22 * op)) { const p = r.at('spine1', [R(-0.7, 0.7), 2.7, 1.8], M1), F = fwd(n); V.puff('blood', { x: p.x, y: p.y, z: p.z, vx: F.x * R(0.2, 1.4), vy: R(-0.5, 0.4), vz: F.z * R(0.2, 1.4), life: 1.2, s0: R(0.05, 0.12), s1: 0.05, a0: 0.9, a1: 0.7, c0: 0x54160f, grav: 9.8, ground: true }); } // 門縫往下滴
    if (go(0.8 + 5 * op)) { const p = r.at('spine1', [R(-0.8, 0.8), 2.5 + 1.6 * op * Math.random(), 1.9], M1); V.puff('mist', { x: p.x, y: p.y, z: p.z, vx: R(-0.3, 0.3), vy: R(0.1, 0.6), vz: R(-0.3, 0.3), life: 1.3, s0: 0.3, s1: 1.1, a0: 0.2, a1: 0, c0: 0x6a2a20, c1: 0x30140e }); }
    if (st.v > 0.5 && !(u.chT > G.t)) { u.chT = G.t + R(1.2, 2.2); snd('shutter_chain', n, { v: 0.3, r: R(0.7, 0.9), far: 35 }); }
  },
  test(n, u, k) { if (k === 'spit') u.own = Object.assign(u.own || {}, { spit: 0 }); }
});
/* 肚子的紅光（疊加的貼片，大小、位置照前半的 halos） */
let HM = null; const HL = [], glowMat = () => { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(); return T && T.round && THREE.Sprite ? (HM = HM || new THREE.SpriteMaterial({ map: T.round, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })) : null; };
if (G.onTick) G.onTick.push(() => {
  if (HUSK.length) huskTick(); const C = G.camera; for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'shutter' || n.removed || !u.inst || !u.inst.grp || !u.inst.grp.add) continue;
    if (!u.shGlow) { const m = glowMat(); if (!m) return; u.shGlow = [0, 1].map(() => { const q = new THREE.Sprite(m.clone()); q.renderOrder = 4; u.inst.grp.add(q); return q; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const q of u.shGlow) q.material.dispose(); }; }
    const on = u.dP < 130 && u.vis !== false; HL.length = 0; if (on) halos(u.rig, HL); const e = C && C.matrixWorld.elements, g = u.inst.grp.position; u.shGlow.forEach((q, i) => { const h = HL[i], fc = h && e ? smooth(-0.1, 0.45, e[8] * h.f[0] + e[9] * h.f[1] + e[10] * h.f[2]) : 1; q.visible = !!(on && h && h.o * fc > 0.01); if (!q.visible) return; const k = e ? 0.55 : 0; q.position.set(h.x - g.x + (e ? e[8] * k : 0), h.y - g.y + (e ? e[9] * k : 0), h.z - g.z + (e ? e[10] * k : 0)); q.scale.set(h.s * 2, h.s * 2, 1); q.material.color.setHex(h.c); q.material.opacity = h.o * fc; }); }
});
})();
