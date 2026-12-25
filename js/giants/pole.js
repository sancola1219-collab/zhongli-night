'use strict';
/* 電桿巨人（pole）的動作和行為。身體在 tools/undead/giants/pole.js。
   - 右手一直握著電線桿：平常當拐杖拄著走（跟左腳一起往前點），打人時整支拿起來揮、砸。桿子的位置決定右手，不是右手決定桿子。
   - 招式：sweep 橫掃、slam 兩手舉高直直砸下、plug 把垂下來的電纜插進地面、stomp 踩踏。
   - 背上的變壓器有自己的血，打爆了會踉蹌、燈慢慢暗掉、不能再放電。
   座標：身體的左、上、前。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.giant) return;
const { smooth, lerp, sat, clamp, angd } = BM.u, { mul, axang } = BM.m;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, atan2 = Math.atan2, sqrt = Math.sqrt;
const PG = 5, PL = 8.8, PX = -2, PZ = 1.05; // 握的地方離斷口多遠、桿子多長、站好時桿子在哪

/* 一串關鍵姿勢 → 平滑的曲線（不會衝過頭）。K＝[[進度, 值…], …] */
function curve(K) {
  const n = K.length, m = K[0].length - 1, T = K.map(() => new Float64Array(m));
  for (let c = 1; c <= m; c++) for (let i = 1; i < n - 1; i++) { const h0 = K[i][0] - K[i - 1][0], h1 = K[i + 1][0] - K[i][0], a = (K[i][c] - K[i - 1][c]) / h0, b = (K[i + 1][c] - K[i][c]) / h1; T[i][c - 1] = a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); }
  return (u, o) => { let i = 0; while (i < n - 2 && u > K[i + 1][0]) i++; const A = K[i], B = K[i + 1], h = B[0] - A[0], t = sat((u - A[0]) / h), t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = 3 * t2 - 2 * t3, d = t3 - t2; for (let q = 1; q <= m; q++) o[q - 1] = a * A[q] + b * h * T[i][q - 1] + c * B[q] + d * h * T[i + 1][q - 1]; return o; };
}

/* ================= 每一招桿子在哪裡 ================= */
/* 進度，握點（左、上、前），斷口那一頭朝哪邊（左、上、前），手往燈那頭滑多少，手肘朝哪邊。第 0 格是出招那一刻的姿勢（自動補上） */
const PT = {
  sweep: [
    [0.10, -2.7, 6.2, 1.0, -0.12, -0.98, 0.05, 0.5, -0.8, -0.1, -0.5],
    [0.24, -3.9, 6.9, -0.2, -0.6, -0.55, -0.5, 1.5, -0.6, 0.3, -0.5],
    [0.40, -4.1, 6.5, -1.5, -0.66, -0.26, -0.7, 1.9, -0.5, 0.4, -0.6],
    [0.46, -4.2, 6.3, -1.6, -0.7, -0.26, -0.67, 1.9, -0.5, 0.4, -0.6],
    [0.505, -4.4, 5.2, 0.9, -0.88, -0.42, 0.2, 1.9, -0.7, 0.4, -0.4],
    [0.545, -2.6, 4.4, 3.7, -0.34, -0.46, 0.82, 1.9, -0.9, 0.5, -0.1],
    [0.585, 0.2, 4.3, 4.5, 0.42, -0.46, 0.78, 1.9, -0.8, 0.6, 0.1],
    [0.635, 2.3, 4.7, 3.9, 0.86, -0.38, 0.36, 1.9, -0.6, 0.6, 0.4],
    [0.70, 2.9, 5.3, 3.4, 0.95, -0.2, 0.12, 1.9, -0.5, 0.6, 0.5],
    [0.77, 2.6, 5.5, 3.4, 0.9, -0.24, 0.16, 1.9, -0.5, 0.5, 0.5],
    [0.82, 0.6, 5.7, 4.3, 0.52, -0.66, 0.5, 1.7, -0.7, 0.4, 0.2], [0.87, -2.1, 6.5, 4.0, 0.1, -0.94, 0.32, 1.7, -0.8, 0.1, 0.0], [0.94, -2.6, 6.2, 2.3, -0.03, -0.99, 0.1, 0.9, -0.8, 0, -0.4],
    [1.0, -2.05, 5.3, 1.1, 0.0, -1, 0.0, 0.0, -0.75, -0.1, -0.65]],
  slam: [
    [0.09, -2.5, 6.4, 1.1, -0.08, -0.99, -0.1, 0.5, -0.8, -0.1, -0.5],
    [0.20, -3.0, 9.2, 0.7, -0.55, -0.42, -0.7, 1.4, -0.9, 0.0, 0.1],
    [0.31, -1.9, 12.2, 0.4, -0.35, 0.42, -0.84, 1.9, -0.9, 0.0, 0.4],
    [0.41, -0.8, 13.3, 0.0, -0.04, 0.55, -0.84, 1.9, -0.9, 0.0, 0.4],
    [0.46, -0.7, 13.4, -0.2, 0.0, 0.48, -0.88, 1.9, -0.9, 0.0, 0.4],
    [0.505, -0.8, 12.9, 3.5, 0.0, 0.99, 0.1, 1.9, -0.9, 0.0, 0.3],
    [0.54, -0.5, 7.6, 5.6, 0.0, 0.62, 0.78, 1.9, -0.9, 0.1, 0.0],
    [0.57, -0.5, 2.4, 5.4, 0.0, -0.22, 0.97, 1.9, -0.9, 0.2, -0.2],
    [0.60, -0.5, 2.7, 5.3, 0.0, -0.2, 0.98, 1.9, -0.9, 0.2, -0.2],
    [0.64, -0.5, 2.3, 5.2, 0.0, -0.24, 0.97, 1.9, -0.9, 0.2, -0.2],
    [0.75, -0.5, 2.3, 5.1, 0.0, -0.24, 0.97, 1.9, -0.9, 0.2, -0.2],
    [0.81, -1.8, 4.0, 4.7, -0.04, -0.58, 0.8, 1.9, -0.9, 0.1, -0.2], [0.87, -3.3, 6.5, 3.9, 0.02, -0.95, 0.3, 1.8, -0.9, 0.0, -0.3], [0.94, -2.8, 6.2, 2.4, -0.05, -0.99, 0.1, 0.9, -0.85, 0.0, -0.4],
    [1.0, -2.05, 5.3, 1.1, 0.0, -1, 0.0, 0.0, -0.75, -0.1, -0.65]]
};
/* 進度，前傾、蹲、扭腰（正的往左）、往左移、往前移、挺胸（負的往後仰）、往右歪、骨盆扭 */
const BT = {
  sweep: curve([[0, 0, 0, 0, 0, 0, 0, 0, 0], [0.2, 0.02, 0.35, -0.5, -0.15, -0.1, 0, 0.03, -0.15], [0.4, 0.06, 0.95, -1.0, -0.42, -0.3, -0.04, 0.07, -0.42], [0.46, 0.07, 1.05, -1.06, -0.45, -0.32, -0.04, 0.07, -0.45], [0.545, 0.36, 1.25, 0.15, 0.05, 0.5, 0.1, 0.0, 0.12], [0.63, 0.34, 1.0, 0.95, 0.4, 0.6, 0.05, -0.06, 0.4], [0.75, 0.24, 0.8, 0.92, 0.35, 0.5, 0.0, -0.05, 0.36], [0.89, 0.1, 0.4, 0.3, 0.1, 0.2, 0, 0, 0.1], [1, 0, 0, 0, 0, 0, 0, 0, 0]]),
  slam: curve([[0, 0, 0, 0, 0, 0, 0, 0, 0], [0.2, -0.02, 0.35, -0.22, -0.1, -0.1, -0.05, 0.02, -0.1], [0.4, -0.12, 0.0, -0.1, 0, -0.35, -0.22, 0, -0.05], [0.46, -0.15, 0.05, -0.1, 0, -0.42, -0.27, 0, -0.05], [0.52, 0.2, 0.7, 0.0, 0, 0.6, 0.1, 0, 0], [0.57, 0.66, 1.95, 0.05, 0, 1.3, 0.24, 0, 0.05], [0.61, 0.62, 1.85, 0.05, 0, 1.3, 0.2, 0, 0.05], [0.75, 0.62, 1.9, 0.05, 0, 1.25, 0.2, 0, 0.05], [0.89, 0.25, 0.9, 0, -0.05, 0.6, 0.05, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0]]),
  plug: curve([[0, 0, 0, 0, 0, 0, 0, 0, 0], [0.18, 0.02, 0.2, 0.12, -0.1, -0.1, -0.05, 0.03, 0.05], [0.40, -0.02, 0.35, 0.38, -0.12, -0.2, -0.12, 0.05, 0.15], [0.46, -0.02, 0.4, 0.4, -0.12, -0.22, -0.12, 0.05, 0.15], [0.54, 0.62, 2.1, -0.3, 0.05, 1.15, 0.2, 0, -0.12], [0.58, 0.6, 2.0, -0.28, 0.05, 1.15, 0.18, 0, -0.12], [0.78, 0.6, 2.05, -0.28, 0.05, 1.1, 0.18, 0, -0.12], [0.9, 0.25, 0.9, -0.1, 0, 0.5, 0.05, 0, -0.05], [1, 0, 0, 0, 0, 0, 0, 0, 0]]),
  stomp: curve([[0, 0, 0, 0, 0, 0, 0, 0, 0], [0.2, 0.0, 0.25, -0.05, -0.32, 0, 0, 0.05, 0], [0.42, -0.12, 0.12, -0.1, -0.46, -0.15, -0.08, 0.1, -0.1], [0.46, -0.13, 0.1, -0.1, -0.46, -0.15, -0.09, 0.1, -0.1], [0.53, 0.22, 0.85, 0.12, 0.05, 0.75, 0.08, -0.03, 0.12], [0.6, 0.18, 0.65, 0.1, 0.05, 0.75, 0.06, -0.02, 0.1], [0.76, 0.14, 0.5, 0.06, 0.02, 0.55, 0.04, 0, 0.06], [1, 0, 0, 0, 0, 0, 0, 0, 0]]) };
const BV = new Float64Array(8), KV = new Float64Array(10), M1 = new Float64Array(9), M2 = new Float64Array(9), M3 = new Float64Array(9);
const body = (X, k, u) => { const K = BT[k]; if (!K) return; K(u, BV); X.lean += BV[0]; X.crouch += BV[1]; X.twist += BV[2]; X.side += BV[3]; X.fwd += BV[4]; X.chest += BV[5]; X.rol += BV[6]; X.hip = BV[7]; };

/* 招式裡自己跨一步：抬起來、放下，踩定了就不動；結束後走路的程式會自己走回來 */
const keep = ft => { ft.u = 0; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; ft.fw = ft.yw; }; // 招式被打斷（踉蹌、死掉）的時候，腳從現在的地方接著走，不會壞掉
function stepTo(r, A, i, a, b, lx, lz, h, id) {
  const ft = r.feet[i], q = A.ft || (A.ft = {}), k = q[id || i] || (q[id || i] = {}), u = (A.u - a) / (b - a); if (u <= 0 || k.done) return; if (!k.on) { k.on = true; k.x = ft.x; k.y = ft.y; k.z = ft.z; }
  const T = BM.local(r, lx, 0, lz), v = min(1, u), e = smooth(0, 1, v), gy = r.gy(T.x, T.z); ft.x = lerp(k.x, T.x, e); ft.z = lerp(k.z, T.z, e); ft.y = lerp(k.y, gy, e) + h * r.s * sin(PI * v); ft.s = v; ft.sw = v < 1; keep(ft); if (v >= 1) { ft.s = 0; ft.y = gy; ft.armed = false; k.done = true; r.landed.push(ft); r.stepped = i + 1; }
}

const home = (r, A, i, a, b) => stepTo(r, A, i, a, b, i ? -0.64 : 0.64, -0.2, 0.45, 'h' + i); // 收招的時候把腳收回來站好

/* ================= 右手＋電線桿 ================= */
/* 站好時：桿子朝上 U0、從桿心往手腕的方向 B0、手腕離桿心多遠 OFF */
const B0 = [-0.275, 0, -0.962], C0 = [-0.962, 0, 0.275], OFF = [-0.1, 0.06, -0.35];
const holdR = (o, U, B) => { const cx = U[1] * B[2] - U[2] * B[1], cy = U[2] * B[0] - U[0] * B[2], cz = U[0] * B[1] - U[1] * B[0], C = [cx, cy, cz]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = (j === 1 ? U[i] : 0) + B[i] * B0[j] + C[i] * C0[j]; };
const perp = (v, U, k) => { const d = v[0] * U[0] + v[1] * U[1] + v[2] * U[2], x = v[0] - U[0] * d, y = v[1] - U[1] * d, z = v[2] - U[2] * d, l = hyp(v[0], v[1], v[2]) || 1; return [x / l * k, y / l * k, z / l * k]; };
const unit = v => { const l = hyp(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
/* 手腕扭轉的一半分給前臂，皮才不會扭成一團 */
const E0R = [0.994, 0.088, -0.064], E0L = [1, 0, 0];
function twistFore(r, fo, ha, Rh, e0) {
  const R = r.R, p = r.p, m = fo * 9, a = unit([p[ha * 3] - p[fo * 3], p[ha * 3 + 1] - p[fo * 3 + 1], p[ha * 3 + 2] - p[fo * 3 + 2]]), f = [0, 0, 0], h = [0, 0, 0]; for (let i = 0; i < 3; i++) { f[i] = R[m + i * 3] * e0[0] + R[m + i * 3 + 1] * e0[1] + R[m + i * 3 + 2] * e0[2]; h[i] = Rh[i * 3] * e0[0] + Rh[i * 3 + 1] * e0[1] + Rh[i * 3 + 2] * e0[2]; }
  const F = perp(f, a, 1), H = perp(h, a, 1), l = hyp(H[0], H[1], H[2]), cr = (F[1] * H[2] - F[2] * H[1]) * a[0] + (F[2] * H[0] - F[0] * H[2]) * a[1] + (F[0] * H[1] - F[1] * H[0]) * a[2], an = atan2(cr, F[0] * H[0] + F[1] * H[1] + F[2] * H[2]) * 0.55 * smooth(0.12, 0.5, l);
  axang(M1, 0, a[0], a[1], a[2], clamp(an, -1.7, 1.7)); mul(M2, 0, M1, 0, R, m); for (let i = 0; i < 9; i++) R[m + i] = M2[i];
}
/* 兩個姿勢之間轉過去 */
const M4 = new Float64Array(9);
function rotLerp(o, A, B, w) { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M4[i * 3 + j] = B[i * 3] * A[j * 3] + B[i * 3 + 1] * A[j * 3 + 1] + B[i * 3 + 2] * A[j * 3 + 2]; const tr = clamp((M4[0] + M4[4] + M4[8] - 1) / 2, -1, 1), a = Math.acos(tr); let x = M4[7] - M4[5], y = M4[2] - M4[6], z = M4[3] - M4[1]; const l = hyp(x, y, z); if (l < 1e-6) { for (let i = 0; i < 9; i++) o[i] = w < 0.5 ? A[i] : B[i]; return; } axang(M1, 0, x / l, y / l, z / l, a * w); mul(o, 0, M1, 0, A, 0); }

function armR(r, X, dt, b) {
  const st = r.st, pl = st.pl, s = r.s, p = r.p, R = r.R, cl = b.clavR, ar = b.armR, fo = b.foreR, ha = b.handR, gp = b.gripR, po = b.pole, A = r.act, D = st.dead; let c = cos(r.yaw), n = sin(r.yaw), sl = 0, G0 = null, U = null, hint = null, dig = null; const g = [0, 0, 0];
  r.rot(cl, clamp(pl.g[2] / 5, -0.7, 1) * 0.28, 0, -clamp((pl.g[1] - 6) / 7, -0.25, 1) * 0.42); r.fk(cl); r.inheritRaw(ar); const SX = p[ar * 3], SY = p[ar * 3 + 1], SZ = p[ar * 3 + 2];
  if (pl.cv && A) { // 招式：桿子照關鍵姿勢走
    pl.cv(A.u, KV); if (A.aim && A.k === 'slam') { if (A.u < 0.47) A.off = clamp(angd(atan2(A.aim.x - r.x, A.aim.z - r.z) - r.yaw), -0.4, 0.4); const o = (A.off || 0) * smooth(0.2, 0.45, A.u) * (1 - smooth(0.78, 0.98, A.u)); c = cos(r.yaw + o); n = sin(r.yaw + o); }
    G0 = [r.x + (c * KV[0] + n * KV[2]) * s, r.y + KV[1] * s, r.z + (-n * KV[0] + c * KV[2]) * s]; U = unit([-(c * KV[3] + n * KV[5]), -KV[4], -(-n * KV[3] + c * KV[5])]); sl = KV[6]; hint = [c * KV[7] + n * KV[9], KV[8], -n * KV[7] + c * KV[9]];
    dig = G => { const Lb = (PG + sl) * s, La = (PL - PG - sl) * s, y0 = U[1], fix = uy => { const k = sqrt(max(0, 1 - uy * uy)) / (hyp(U[0], U[2]) || 1); U[0] *= k; U[1] = uy; U[2] *= k; }, gb = r.gy(G[0] - U[0] * Lb, G[2] - U[2] * Lb) + (0.1 + 0.62 * sqrt(max(0, 1 - y0 * y0))) * s; if (G[1] - U[1] * Lb < gb) fix(clamp((G[1] - gb) / Lb, -0.98, 0.98)); const ga = r.gy(G[0] + U[0] * La, G[2] + U[2] * La) + 0.5 * s; if (G[1] + U[1] * La < ga) fix(clamp((ga - G[1]) / La, -0.98, 0.98)); return Math.abs(U[1] - y0) > 1e-4; }; dig(G0); // 兩頭都不可以插進地面
  } else { // 當拐杖：斷口那頭踩在地上不動，跟左腳一起往前點
    const v = st.v, f = 0.2 + 0.08 * v, swT = 0.38 / f, stT = 0.62 / f, wo = -0.4 * smooth(0.1, 1, v), hm = BM.local(r, PX + wo, 0, PZ), L = r.feet[0]; if (!pl.T || hyp(pl.T.x - hm.x, pl.T.z - hm.z) > 7 * s) { pl.T = { x: hm.x, y: r.gy(hm.x, hm.z), z: hm.z }; pl.sw = false; } const T = pl.T, off = hyp(T.x - hm.x, T.z - hm.z) / s;
    if (!pl.sw && ((L.sw && !pl.was && off > 0.3 && !A) || off > 2.7)) { pl.sw = true; pl.u = 0; pl.fx = T.x; pl.fz = T.z; pl.fy = T.y; } pl.was = L.sw; let lift = 0;
    if (pl.sw) { pl.u += dt / (swT * 0.94); const u = min(1, pl.u), e = smooth(0, 1, u), rem = (1 - u) * swT, tx = hm.x + st.vx * rem + n * v * stT * 0.62, tz = hm.z + st.vz * rem + c * v * stT * 0.62; T.x = lerp(pl.fx, tx, e); T.z = lerp(pl.fz, tz, e); T.y = lerp(pl.fy, r.gy(tx, tz), e); lift = 0.6 * s * sin(PI * u); if (u >= 1) { pl.sw = false; pl.tap = (pl.tap || 0) + 1; } }
    sl = -clamp((9.2 * s - (SY - r.y)) / s * 0.5, -0.2, 1.5); const Lh = (PG + sl) * s, xo = -0.84 - (X.po || 0), hx = SX + (c * xo + n * 1.13) * s, hz = SZ + (-n * xo + c * 1.13) * s, H0 = hm, k = 0.55; let dx = lerp(H0.x, hx, k) - T.x, dz = lerp(H0.z, hz, k) - T.z; const dl = hyp(dx, dz), mx = 3 * s; if (dl > mx) { dx *= mx / dl; dz *= mx / dl; } const y = sqrt(max(1, Lh * Lh - dx * dx - dz * dz)); lift += 0.34 * s * hyp(dx, dz) / Lh; /* 斜著的時候是邊邊著地，不要插進地裡 */ U = unit([dx, y, dz]); G0 = [T.x + U[0] * Lh, T.y + U[1] * Lh + lift, T.z + U[2] * Lh]; hint = [c * -0.75 + n * -0.65, -0.1, n * 0.75 + c * -0.65];
    if (pl.ft < 0.6) { pl.ft += dt; const q = 1 - smooth(0, 0.6, pl.ft), g = pl.fg, d = pl.fd, gx = r.x + (c * g[0] + n * g[2]) * s, gz = r.z + (-n * g[0] + c * g[2]) * s; G0 = [lerp(G0[0], gx, q), lerp(G0[1], r.y + g[1] * s, q), lerp(G0[2], gz, q)]; U = unit([lerp(U[0], -(c * d[0] + n * d[2]), q), lerp(U[1], -d[1], q), lerp(U[2], -(-n * d[0] + c * d[2]), q)]); sl = lerp(sl, pl.fs, q); }
  }
  /* 手掌貼著桿子，手腕朝手肘那邊；手肘的位置要等手臂算完才知道，算兩次 */
  let B = perp([SX - G0[0], SY - G0[1] - 1.5 * s, SZ - G0[2]], U, 1); if (pl.B) { const q = perp(pl.B, U, 0.5); B = [B[0] + q[0], B[1] + q[1], B[2] + q[2]]; } unit(B); const Rh = pl.R;
  for (let ps = 0; ps < 3; ps++) { for (let it = 0; it < 3; it++) { holdR(Rh, U, B); const wx = G0[0] + (Rh[0] * OFF[0] + Rh[1] * OFF[1] + Rh[2] * OFF[2]) * s, wy = G0[1] + (Rh[3] * OFF[0] + Rh[4] * OFF[1] + Rh[5] * OFF[2]) * s, wz = G0[2] + (Rh[6] * OFF[0] + Rh[7] * OFF[1] + Rh[8] * OFF[2]) * s; r.inheritRaw(ar); r.ik2(ar, fo, ha, wx, wy, wz, hint[0], hint[1], hint[2]); if (it < 2) { const e = perp([p[fo * 3] - G0[0], p[fo * 3 + 1] - G0[1], p[fo * 3 + 2] - G0[2]], U, 1); B = unit([e[0] + B[0] * 0.35, e[1] + B[1] * 0.35, e[2] + B[2] * 0.35]); } }
    for (let i = 0; i < 3; i++) g[i] = p[ha * 3 + i] - (Rh[i * 3] * OFF[0] + Rh[i * 3 + 1] * OFF[1] + Rh[i * 3 + 2] * OFF[2]) * s; if (!dig || !dig(g)) break; G0 = g.slice(); B = unit(perp(B, U, 1)); }
  pl.B = B; twistFore(r, fo, ha, Rh, E0R); for (let i = 0; i < 9; i++) R[ha * 9 + i] = Rh[i]; r.inheritRaw(gp);
  { const cr = b.spine2 * 3, w = pl.cv && A ? smooth(0.03, 0.2, A.u) * (1 - smooth(0.93, 1, A.u)) : 0, L = [Rh[2], Rh[5], Rh[8]]; let al = 0; if (w > 0) { const cy = cos(r.yaw), sy = sin(r.yaw), o = perp([g[0] + U[0] * 2 * s - p[cr] - cy * 1.6 * s, g[1] + U[1] * 2 * s - p[cr + 1], g[2] + U[2] * 2 * s - p[cr + 2] + sy * 1.6 * s], U, 1); if (hyp(o[0], o[1], o[2]) > 0.15) al = w * atan2((L[1] * o[2] - L[2] * o[1]) * U[0] + (L[2] * o[0] - L[0] * o[2]) * U[1] + (L[0] * o[1] - L[1] * o[0]) * U[2], L[0] * o[0] + L[1] * o[1] + L[2] * o[2]); else al = pl.al || 0; } const k = min(1, dt * (pl.cv && A ? 14 : 5)), d = angd(al - (pl.al || 0)); pl.al = r.first ? 0 : (pl.al || 0) + d * k; axang(M1, 0, U[0], U[1], U[2], pl.al); mul(M2, 0, M1, 0, Rh, 0); for (let i = 0; i < 9; i++) R[po * 9 + i] = M2[i]; }
  /* 手搆不到的時候以手為準 */ for (let i = 0; i < 3; i++) p[po * 3 + i] = g[i] - U[i] * sl * s;
  r.done[cl] = r.done[ar] = r.done[fo] = r.done[ha] = r.done[gp] = r.done[po] = 1; pl.G = g; pl.U = U; const c1 = cos(r.yaw), n1 = sin(r.yaw), lx = g[0] - r.x, lz = g[2] - r.z; pl.g = [(lx * c1 - lz * n1) / s, (g[1] - r.y) / s, (lx * n1 + lz * c1) / s]; pl.d = [-(U[0] * c1 - U[2] * n1), -U[1], -(U[0] * n1 + U[2] * c1)]; pl.sl = sl; pl.h = [hint[0] * c1 - hint[2] * n1, hint[1], hint[0] * n1 + hint[2] * c1]; void D;
}

/* 左手也抓住桿子（w 0～1）：抓在右手往斷口那頭 1.25 公尺的地方 */
const RN = new Float64Array(9), RL = new Float64Array(9), RB = new Float64Array(9);
function twoHand(r, w, b) {
  const pl = r.st.pl, s = r.s, p = r.p, R = r.R, ar = b.armL, fo = b.foreL, ha = b.handL, gp = b.gripL, U = pl.U, q = -1.25 * s, cx = pl.G[0] + U[0] * q, cy = pl.G[1] + U[1] * q, cz = pl.G[2] + U[2] * q, c = cos(r.yaw), n = sin(r.yaw), hint = [c * 0.9 + n * 0.1, 0.0, -n * 0.9 + c * 0.1]; for (let i = 0; i < 9; i++) RN[i] = R[ha * 9 + i]; const nx = p[ha * 3], ny = p[ha * 3 + 1], nz = p[ha * 3 + 2];
  let Y = perp([p[ar * 3] - cx, p[ar * 3 + 1] - cy - 1.5 * s, p[ar * 3 + 2] - cz], U, 1); unit(Y);
  for (let it = 0; it < 3; it++) { const Z = [U[1] * Y[2] - U[2] * Y[1], U[2] * Y[0] - U[0] * Y[2], U[0] * Y[1] - U[1] * Y[0]]; for (let i = 0; i < 3; i++) { RL[i * 3] = U[i]; RL[i * 3 + 1] = Y[i]; RL[i * 3 + 2] = Z[i]; } const f = i => (RL[i * 3] * 0.04 - RL[i * 3 + 1] * 0.6 - RL[i * 3 + 2] * 0.16) * s; r.inheritRaw(ar); r.ik2(ar, fo, ha, lerp(nx, cx - f(0), w), lerp(ny, cy - f(1), w), lerp(nz, cz - f(2), w), hint[0], hint[1], hint[2]); if (it < 2) { const e = perp([p[fo * 3] - cx, p[fo * 3 + 1] - cy, p[fo * 3 + 2] - cz], U, 1); Y = unit([e[0] + Y[0] * 0.35, e[1] + Y[1] * 0.35, e[2] + Y[2] * 0.35]); } }
  rotLerp(RB, RN, RL, w); twistFore(r, fo, ha, RB, E0L); for (let i = 0; i < 9; i++) R[ha * 9 + i] = RB[i]; r.rot(gp, 0, lerp(0.35, 1.15, w), 0); r.fk(gp); r.loc[b.finL * 3 + 1] = lerp(0.22, 1.7, w);
}

/* 把繩子擺到指定的位置（電纜拿在手上、插進地面） */
function setRope(r, T) { const P = T.P, R = r.R, ids = T.ids; for (let i = 0; i < T.n; i++) { const id = ids[i]; if (i) { const q = ids[i - 1]; for (let k = 0; k < 9; k++) R[id * 9 + k] = R[q * 9 + k]; r.p[id * 3] = P[i * 3]; r.p[id * 3 + 1] = P[i * 3 + 1]; r.p[id * 3 + 2] = P[i * 3 + 2]; } r.aim(id, P[i * 3 + 3], P[i * 3 + 4], P[i * 3 + 5]); r.done[id] = 1; } }
const HP = {};
function bend(T, s) { const P = T.P, O = T.O; for (let i = 1; i < T.n; i++) { const a = i * 3 - 3, c = i * 3 + 3, L = (T.L[i - 1] + T.L[i]) * s * 0.93, x = P[c] - P[a], y = P[c + 1] - P[a + 1], z = P[c + 2] - P[a + 2], l = hyp(x, y, z) || 1e-6; if (l >= L) continue; const k = min(0.3, (L - l) / l * 0.5), D = [x * k, y * k, z * k]; if (l < L * 0.72) { const w = 0.05 * s, m = i * 3, cx = cos(T.ph * 7) * w, cz = sin(T.ph * 7) * w; P[m] += cx; O[m] += cx * 0.8; P[m + 2] += cz; O[m + 2] += cz * 0.8; } for (let q = 0; q < 3; q++) { P[c + q] += D[q] * (i > 1 ? 1 : 2); O[c + q] += D[q] * (i > 1 ? 1 : 2); if (i > 1) { P[a + q] -= D[q]; O[a + q] -= D[q]; } } } }
function calm(T, vmax) { const h = T.h; if (!T.init || !(h > 1e-5)) return; const P = T.P, O = T.O; for (let i = 1; i <= T.n; i++) { const q = i * 3, x = P[q] - O[q], y = P[q + 1] - O[q + 1], z = P[q + 2] - O[q + 2], v = hyp(x, y, z) / h; if (v > vmax) { const k = vmax / v; O[q] = P[q] - x * k; O[q + 1] = P[q + 1] - y * k; O[q + 2] = P[q + 2] - z * k; } } for (let i = 1; i < T.n; i++) for (let k = 0; k < 3; k++) { const q = i * 3 + k, m = ((P[q - 3] + P[q + 3]) / 2 - P[q]) * 0.3; P[q] += m; O[q] += m; } /* 粗電線是硬的：彎成弧，不會折成一節一節 */ if (T.n > 1) for (let k = 0; k < 3; k++) { const q = T.n * 3 + k, m = (2 * P[q - 3] - P[q - 6] - P[q]) * 0.14; P[q] += m; O[q] += m; } } // 橡皮電線很重，身體猛然一沉也不會整條往天上飛
/* 手快碰到地的時候，手掌放平，手指不要插進地裡 */
function flat(r, ha, gp, L) { const p = r.p, J = r.def.J, R = r.R, m = ha * 9, k = ha * 3, g = gp * 3, d = unit([J[g] - J[k], J[g + 1] - J[k + 1], J[g + 2] - J[k + 2]]), x = R[m] * d[0] + R[m + 1] * d[1] + R[m + 2] * d[2], y = R[m + 3] * d[0] + R[m + 4] * d[1] + R[m + 5] * d[2], z = R[m + 6] * d[0] + R[m + 7] * d[1] + R[m + 8] * d[2], h = max(0, p[k + 1] - r.gy(p[k], p[k + 2]) - 0.2 * r.s), lim = -h / (L * r.s); if (y >= lim) return; const y2 = max(-1, lim), q = sqrt(max(0, 1 - y2 * y2)), l = hyp(x, z), ux = l > 0.05 ? x / l : sin(r.yaw), uz = l > 0.05 ? z / l : cos(r.yaw); r.aimAt(ha, gp, p[k] + ux * q * 5, p[k + 1] + y2 * 5, p[k + 2] + uz * q * 5); }
function cable(r, X, dt, T, b) {
  calm(T, 8); bend(T, r.s); BM.rope(r, T, dt); const w = X.cab; if (!(w > 0)) return; const P = T.P, s = r.s, h = r.at('gripL', [1.76, 3.36, 0.24], HP), L = T.L[0] * s, m = b.handL * 9, R = r.R; let dx = -R[m + 1], dy = -R[m + 4], dz = -R[m + 7]; const k = X.pin || 0, tg = X.pinAt; if (tg && k > 0) { const e = unit([tg.x - h.x, tg.y - h.y, tg.z - h.z]); dx = lerp(dx, e[0], k); dy = lerp(dy, e[1], k); dz = lerp(dz, e[2], k); const l = hyp(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; }
  const n = T.n, H = n - 2, Q = [], c = cos(r.yaw), sy = sin(r.yaw), D = hyp(h.x - P[0], h.y - P[1], h.z - P[2]); let len = 0; for (let i = 0; i < H; i++) len += T.L[i] * s; const sl = 0.42 * sqrt(max(0.5 * s * s, len * len - D * D)), bo = max(0.55 * s, sl * 0.7); // 鬆的就往外、往下垂
  for (let i = 1; i < H; i++) { const t = i / H, g = 4 * t * (1 - t); Q[i] = [lerp(P[0], h.x, t) + c * bo * g, lerp(P[1], h.y, t) - sl * 0.75 * g, lerp(P[2], h.z, t) - sy * bo * g]; } Q[H] = [h.x, h.y, h.z]; Q[H + 1] = [h.x + dx * L, h.y + dy * L, h.z + dz * L]; Q[n] = [h.x + dx * L * 1.75, h.y + dy * L * 1.75 - 0.5 * L * (1 - k), h.z + dz * L * 1.75]; if (tg && k > 0) { const e = Q[n]; e[0] = lerp(e[0], tg.x, k); e[1] = lerp(e[1], tg.y - 0.1, k); e[2] = lerp(e[2], tg.z, k); Q[H + 1] = [(h.x + e[0]) / 2, (h.y + e[1]) / 2, (h.z + e[2]) / 2]; }
  for (let i = 1; i <= n; i++) for (let a = 0; a < 3; a++) { const q = i * 3 + a; P[q] = lerp(P[q], Q[i][a], w); T.O[q] = lerp(T.O[q], P[q], w); } setRope(r, T);
}

const P = {
  hip: 5.6, f: v => 0.2 + 0.08 * v, duty: 0.62, lift: 0.85, sway: 0.36, bob: 0.24, lean: 0.07, leanV: 1.6, hunch: 0.1, vmax: 6, fallT: 2.6, fallSide: 1, front: 0.5, headK: 9, headD: 5, neckP: [-0.55, 0.95], neckY: 1.05, breath: 0.8, settle: 0.35, armL: { yaw: 0.05, pit: -0.2, out: 0.07, el: -0.22, swing: 0.2, hand: 0.1, grip: 0.18, sh: 0.06 },
  init(r) { r.st.pl = { T: null, sw: false, u: 0, was: false, act: null, cv: null, g: [PX, PG, PZ], d: [0, -1, 0], sl: 0, h: [-0.75, -0.1, -0.65], B: null, ft: 9, G: [0, 0, 0], U: [0, 1, 0], R: new Float64Array(9), tap: 0 }; r.st.jk = { t: 4 + Math.random() * 4, u: 9, s: 1 }; },
  idle(r, X, dt) {
    const st = r.st, v = min(3, st.v), sw = sin(st.ph * 2 * PI) * smooth(0.05, 0.8, v), t = st.t; for (const f of r.feet) f.hold = false;
    X.crouch += 0.1 + 0.17 * v; /* 腿很長，走路時膝蓋要彎著才踩得到 */ if (sw > 0) { X.crouch += 0.14 * sw; X.rol += 0.045 * sw; X.lean += 0.02 * sw; } /* 左腳有傷：踩左腳的時候身體往拐杖那邊歪、沉下去 */
    X.chest += 0.02 * sin(t * 0.8) + 0.015; { const wk = smooth(0.05, 0.8, v), h = sin(st.ph * 2 * PI + 1.2); X.hip = 0.19 * h * wk; X.twist += -0.4 * h * wk; X.chest += 0.035 * cos(st.ph * 4 * PI) * wk; X.headR = -0.05 * sw; } X.jaw = 0.0 + 0.05 * sin(t * 0.8) + (r.alert ? 0.08 * (0.5 + 0.5 * sin(t * 1.7)) : 0);
    if (!r.look) { const q = sin(t * 0.37), e = sin(t * 0.23 + 1); X.headP = [0.75 * Math.sign(q) * smooth(0.2, 0.7, abs(q)), 0.12 + 0.18 * e]; } else X.jaw += 0.05;
    const J = st.jk; if ((J.t -= dt) <= 0) { J.t = 5 + Math.random() * 7; J.u = 0; J.s = Math.random() < 0.5 ? -1 : 1; } if (J.u < 1) { J.u += dt / 0.5; const e = sin(PI * min(1, J.u)) * (1 - J.u); X.rol += 0.05 * e * J.s; X.twist += 0.12 * e * J.s; X.headP = X.headP || null; X.jaw += 0.3 * e; } /* 偶爾被自己身上的電抽一下 */
    X.finL = 0.24 + 0.08 * sin(t * 1.1);
  },
  act(r, A, X) {
    const u = A.u, k = A.k, st = r.st, k2 = b => sat(b); for (const f of r.feet) f.hold = true; body(X, k, u);
    if (k === 'sweep') { X.jaw = lerp(0.15, 0.75, smooth(0.3, 0.52, u) * (1 - smooth(0.66, 0.85, u))); stepTo(r, A, 1, 0.12, 0.34, -1.35, -1.1, 0.5); stepTo(r, A, 0, 0.44, 0.55, 0.9, 1.7, 0.45); const q = smooth(0.12, 0.4, u) * (1 - smooth(0.46, 0.56, u)), h = q > 0 ? BM.local(r, 1.6, 7.2, 3.6) : BM.local(r, 4.2, 6.2, -1.2), w = max(q, 0.85 * smooth(0.5, 0.62, u) * (1 - smooth(0.74, 0.9, u))); X.armL = { x: h.x, y: h.y, z: h.z, w, pole: [0.8, -0.3, -0.4] }; X.finL = 0.35; home(r, A, 1, 0.74, 0.86); home(r, A, 0, 0.86, 0.985); }
    else if (k === 'slam') { X.jaw = lerp(0.15, 0.85, smooth(0.25, 0.45, u) * (1 - smooth(0.6, 0.8, u))); stepTo(r, A, 0, 0.44, 0.56, 0.75, 2.3, 0.7); X.two = smooth(0.2, 0.36, u) * (1 - smooth(0.76, 0.87, u)); home(r, A, 0, 0.83, 0.96); if (X.two > 0) X.armL = null; if (u > 0.4 && u < 0.5) X.headP = [0, 0.25, 0.6]; }
    else if (k === 'plug') {
      X.jaw = lerp(0.15, 0.7, smooth(0.3, 0.5, u) * (1 - smooth(0.7, 0.9, u))); stepTo(r, A, 0, 0.42, 0.54, 0.55, 2.0, 0.6); home(r, A, 0, 0.83, 0.96); X.po = 1.5 * smooth(0.3, 0.5, u) * (1 - smooth(0.78, 0.95, u)); X.headP = [0.55, 0.32, 0.85 * smooth(0.35, 0.5, u) * (1 - smooth(0.76, 0.9, u))]; const c = cos(r.yaw), n = sin(r.yaw); if (!A.pt || u < 0.22) { const a = A.aim; let lx = 1.8, lz = 5.0; if (a) { const dx = (a.x - r.x) / r.s, dz = (a.z - r.z) / r.s; lx = clamp(dx * c - dz * n, 1.6, 2.9); lz = clamp(dx * n + dz * c, 3.8, 6.3); } const q = BM.local(r, lx, 0, lz); q.y = r.gy(q.x, q.z); A.pt = q; }
      const T = A.pt, up = BM.local(r, 3.1, 10.9, 1.7), S = BM.local(r, 2.3, 5.4, 2.4), d = unit([T.x - S.x, T.y - S.y, T.z - S.z]), dn = { x: T.x - d[0] * 1.95 * r.s, y: T.y - d[1] * 1.95 * r.s, z: T.z - d[2] * 1.95 * r.s }, e = smooth(0.45, 0.535, u), w = smooth(0.06, 0.2, u) * (1 - smooth(0.8, 0.95, u)); X.armL = { x: lerp(up.x, dn.x, e), y: lerp(up.y, dn.y, e) + sin(PI * e) * 0.6, z: lerp(up.z, dn.z, e) + sin(PI * e) * 0.9, w, pole: [0.8, 0.1 + 0.3 * e, -0.35 - 0.2 * e] };
      { const h = smooth(0.08, 0.2, u) * (1 - smooth(0.8, 0.92, u)); X.gripL = lerp(0.2, 1.4, h); X.finL = lerp(0.22, 1.6, h); } /* 握拳，把電纜抓在手心 */ X.handL = [0, lerp(0.1, lerp(-0.2, 0.05, e), smooth(0.1, 0.3, u) * (1 - smooth(0.8, 0.92, u))), 0]; X.cab = smooth(0.1, 0.24, u) * (1 - smooth(0.8, 0.88, u)); X.pin = smooth(0.49, 0.535, u); X.pinAt = T;
    }
    else if (k === 'stomp') {
      X.jaw = lerp(0.15, 0.55, smooth(0.2, 0.5, u) * (1 - smooth(0.6, 0.85, u))); const ft = r.feet[0], c = cos(r.yaw), n = sin(r.yaw), q = A.st || (A.st = { x: ft.x, y: ft.y, z: ft.z }); if (!A.pt || u < 0.3) { const a = A.aim; let lx = 0.7, lz = 2.2; if (a) { const dx = (a.x - r.x) / r.s, dz = (a.z - r.z) / r.s; lx = clamp(dx * c - dz * n, 0.35, 1.5); lz = clamp(dx * n + dz * c - 0.5, 1.2, 2.9); } A.pt = BM.local(r, lx, 0, lz); A.pt.y = r.gy(A.pt.x, A.pt.z); }
      if (!A.dn) { const up = BM.local(r, 0.66, 2.75, 2.55), a = smooth(0.06, 0.4, u), e = k2((u - 0.455) / 0.065), f = e * e; ft.sw = true; ft.u = 0; ft.s = 0.94 * a; ft.x = lerp(lerp(q.x, up.x, a), A.pt.x, f); ft.z = lerp(lerp(q.z, up.z, a), A.pt.z, f); ft.y = lerp(lerp(q.y, up.y, a) + 0.4 * sin(PI * a), A.pt.y, f); keep(ft); if (e >= 1) { A.dn = true; ft.s = 0; ft.sw = false; ft.x = A.pt.x; ft.y = A.pt.y; ft.z = A.pt.z; ft.armed = false; } }
      const g = BM.local(r, 3.1, 6.6, 1.0); X.armL = { x: g.x, y: g.y, z: g.z, w: 0.8 * smooth(0.08, 0.35, u) * (1 - smooth(0.62, 0.9, u)), pole: [0.6, -0.6, -0.5] }; home(r, A, 0, 0.76, 0.95);
    }
    else if (k === 'stagger') { const e = sin(PI * Math.pow(sat(u), 0.7)), B = A.back || 1, sd = A.side || 1; X.lean -= 0.22 * e * B; X.chest -= 0.2 * e * B; X.crouch += 0.55 * e; X.rol -= 0.1 * e * sd; X.twist += 0.35 * e * sd; X.fwd -= 0.5 * e * B; X.jaw = 0.75 * e; X.headP = [0.4 * e * sd, -0.45 * e * B, 0.8]; stepTo(r, A, 1, 0.08, 0.42, -0.8, B > 0 ? -1.7 : 1.5, 0.35); const g = BM.local(r, 3.4, 7.6, 1.2 + 1.2 * B); X.armL = { x: g.x, y: g.y, z: g.z, w: 0.8 * e, pole: [0.5, -0.5, -0.6] }; }
    else if (k === 'roar' || k === 'dizzy') { const e = smooth(0, 0.25, u) * (1 - smooth(0.75, 1, u)); X.lean -= 0.1 * e; X.chest -= 0.22 * e; X.jaw = lerp(0.15, 0.95, e) + 0.06 * sin(st.t * 21) * e; X.headP = [0.25 * sin(u * 9) * e, -0.4 * e, e]; X.crouch += 0.3 * e; }
    X.jaw *= 0.72;
  },
  extra(r, X, dt, chain, b) {
    const st = r.st, pl = st.pl, A = r.act; r.loc[b.finL * 3 + 1] = X.finL === undefined ? 0.22 : X.finL; if (st.dead) { r.loc[b.finL * 3 + 1] = 0.02; fallen(r, X, dt, chain, b); return; }
    if (X.hip) chain[b.spine] = () => { axang(M1, 0, 0, 1, 0, X.hip); mul(M2, 0, M1, 0, r.R, 0); for (let i = 0; i < 9; i++) r.R[i] = M2[i]; r.inherit(b.spine); r.done[b.spine] = 1; }; // 骨盆先轉，肩膀再跟上
    if (A !== pl.act) { const K = A && PT[A.k]; if (K) { pl.cv = curve([[0, ...pl.g, ...pl.d, pl.sl, ...pl.h]].concat(K)); pl.sw = false; pl.T = null; } else if (pl.cv) { pl.cv = null; pl.fg = pl.g.slice(); pl.fd = pl.d.slice(); pl.fs = pl.sl; pl.ft = 0; const t = r.at('pole', [PX, 0, PZ]), h = BM.local(r, PX, 0, PZ), q = hyp(t.x - h.x, t.z - h.z) < 2 && t.y - r.y < 1 ? t : h; pl.T = { x: q.x, y: r.gy(q.x, q.z), z: q.z }; pl.sw = false; } pl.act = A; }
    chain[b.clavR] = () => armR(r, X, dt, b); if (X.two > 0) { const f0 = chain[b.clavL]; chain[b.clavL] = () => { f0(); twoHand(r, X.two, b); }; }
    for (const T of st.ropes) chain[T.ids[0]] = T.nm === 'cabD' ? () => cable(r, X, dt, T, b) : () => { calm(T, 7); bend(T, r.s); BM.rope(r, T, dt); };
  }
};

/* 骨頭末端（指尖）現在在哪裡 */
function tipOf2(r, i, o) { const d = r.def.d0, k = i * 3, m = i * 9, L = r.def.bl[i] * r.s, R = r.R, p = r.p; o.x = p[k] + (R[m] * d[k] + R[m + 1] * d[k + 1] + R[m + 2] * d[k + 2]) * L; o.y = p[k + 1] + (R[m + 3] * d[k] + R[m + 4] * d[k + 1] + R[m + 5] * d[k + 2]) * L; o.z = p[k + 2] + (R[m + 6] * d[k] + R[m + 7] * d[k + 1] + R[m + 8] * d[k + 2]) * L; return o; }
/* 電線桿倒下來：手一鬆就以著地的那一頭當支點往旁邊倒，先慢後快，砸到地上彈一下，最後整根躺平（燈臂平貼著地） */
function poleFall(r, D, DD, dt) {
  const s = r.s, L = PL * s, lo = D.lo, hi = D.hi; if (!D.go) {
    D.go = true; const ye = D.yaw + D.dy; D.lx = cos(ye); D.lz = -sin(ye); const mx = (lo[0] + hi[0]) / 2 - r.x, mz = (lo[2] + hi[2]) / 2 - r.z; D.sd = mx * D.lx + mz * D.lz > 0.6 ? 1 : -1; D.up = hi[1] >= lo[1]; D.f = (D.up ? lo : hi).slice(); const h = D.up ? hi : lo, V = unit([h[0] - D.f[0], h[1] - D.f[1], h[2] - D.f[2]]), ta = atan2(D.lx * D.sd, D.lz * D.sd);
    D.th = Math.acos(clamp(V[1], -1, 1)); D.az = D.th > 0.03 ? atan2(V[0], V[2]) : ta; D.ta = D.th > 0.9 ? D.az + clamp(angd(ta - D.az), -0.9, 0.9) : ta; D.lim = D.th > 0.9 ? 2.4 : 2.25; D.flatR = D.th > 0.9; D.om = 0.6; D.vy = 0; D.al = 0; D.M = new Float64Array(9); D.U = [0, 1, 0]; }
  const n = 4, h = min(0.05, dt) / n, f = D.f, e = [0, 0, 0]; let c = cos(D.th), sn = sin(D.th);
  if (DD < P.fallT + 5.5) for (let q = 0; q < n; q++) {
    const g = r.gy(f[0], f[2]) + (D.up ? 0.2 : 0.15) * s * sn; if (f[1] > g + 0.02) { D.vy -= 9.8 * h; f[1] = max(g, f[1] + D.vy * h); } else { f[1] = g; D.vy = 0; D.om += 1.67 / s * sn * h; } D.th += D.om * h;
    const gh = r.gy(f[0] + sin(D.az) * L * sn, f[2] + cos(D.az) * L * sn) + (D.up ? 0.15 : 0.2) * s, tm = Math.acos(clamp((gh - f[1]) / L, -1, 1)); if (D.th > tm) { D.th = tm; if (D.om > 0.45) D.clank = true; D.om = D.om > 0.3 ? -0.2 * D.om : 0; }
    if (!D.clank) D.az += clamp(angd(D.ta - D.az), -1.5 * h, 1.5 * h); c = cos(D.th); sn = sin(D.th);
    for (const k of [0, 1]) { const x = f[0] + (k ? sin(D.az) * L * sn : 0), z = f[2] + (k ? cos(D.az) * L * sn : 0), lt = ((x - r.x) * D.lx + (z - r.z) * D.lz) * D.sd / s; if (lt < D.lim) { const w = min(D.lim - lt, 1.2) * h * 3 * s * D.sd; f[0] += D.lx * w; f[2] += D.lz * w; } } // 不要倒在自己身上
  }
  const hx = sin(D.az), hz = cos(D.az); e[0] = f[0] + hx * L * sn; e[1] = f[1] + L * c; e[2] = f[2] + hz * L * sn; const A = D.up ? f : e, Z = D.up ? e : f; for (let i = 0; i < 3; i++) { lo[i] = A[i]; hi[i] = Z[i]; } const U = D.U = unit([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]), B = unit(perp(D.B, U, 1)); D.B = B; holdR(M3, U, B);
  const X = [M3[0], M3[3], M3[6]], T = [-hx * c, sn, -hz * c], al = atan2((X[1] * T[2] - X[2] * T[1]) * U[0] + (X[2] * T[0] - X[0] * T[2]) * U[1] + (X[0] * T[1] - X[1] * T[0]) * U[2], X[0] * T[0] + X[1] * T[1] + X[2] * T[2]); D.al += angd(al - D.al); axang(M1, 0, U[0], U[1], U[2], D.al * smooth(0.05, 1.3, DD)); mul(D.M, 0, M1, 0, M3, 0);
}

/* ================= 倒下：先跪下去，再往前趴；電線桿從手裡鬆開，自己倒在旁邊 ================= */
const HK3 = [[1.76, 0.2, 9.6]];
function fallen(r, X, dt, chain, b) {
  const st = r.st, pl = st.pl, s = r.s, p = r.p, R = r.R, DD = st.deadT, J = r.def.J;
  let D = st.dk; if (!D) { // 記下死掉那一刻的姿勢
    const yaw = r.yaw, dy = clamp(angd((st.fallYaw === undefined ? yaw : st.fallYaw) - yaw), -1.1, 1.1), e = (y) => [pl.G[0] - pl.U[0] * (pl.sl + y) * s, pl.G[1] - pl.U[1] * (pl.sl + y) * s, pl.G[2] - pl.U[2] * (pl.sl + y) * s]; D = st.dk = { yaw, dy, y0: p[1] - r.y, px: p[0], pz: p[2], R0: Float64Array.from(R.subarray(0, 9)), hL: [p[b.handL * 3], p[b.handL * 3 + 1], p[b.handL * 3 + 2]], hR: [p[b.handR * 3], p[b.handR * 3 + 1], p[b.handR * 3 + 2]], ft: r.feet.map(f => [f.x, f.y, f.z]), lo: e(PG), hi: e(PG - PL), B: pl.B ? pl.B.slice() : [0, 0, -1], v0: [0, 0, 0], v1: [0, 0, 0] }; { const q = Math.max(0, r.gy(D.lo[0], D.lo[2]) + 0.24 * s - D.lo[1]); D.lo[1] += q; D.hi[1] += q; } /* 一開始就不要卡在地裡，不然會被彈起來 */
  }
  const T1 = 1.0, T2 = 1.18, T3 = P.fallT, a = sat(DD / T1), k1 = a * a * (2.2 - 1.2 * a), f = sat((DD - T2) / (T3 - T2)), fa = Math.pow(f, 2.1), hit = DD > T3 ? Math.exp(-(DD - T3) * 6) * sin((DD - T3) * 15) * 0.05 : 0, yw = D.yaw + D.dy * smooth(0.1, T1 + 0.3, DD), c = cos(yw), n = sin(yw), ph = 1.46 * (fa - hit), wl = (x, y, z) => [r.x + (c * x + n * z) * s, r.y + y * s, r.z + (-n * x + c * z) * s];
  const zk = 2.35, kn = DD > T1 && DD < T1 + 0.4 ? 0.1 * sin((DD - T1) / 0.4 * PI) : 0, hy = 0.22 + 0.06 * fa + 2.55 * cos(ph) - kn, hz = zk + 2.55 * sin(ph), K0 = wl(0.04 * k1, hy, hz), pit = lerp(0.12, 0.3, sat((DD - T1) * 3)) * k1 + (1.5 - 0.3) * (fa - hit); // 骨盆：先往前下方跪、再繞著膝蓋往前倒
  chain[b.spine] = () => { const e = k1; p[0] = lerp(D.px, K0[0], e); p[1] = lerp(r.y + D.y0, K0[1], e); p[2] = lerp(D.pz, K0[2], e); BM.m.eul(M3, 0, yw, pit, 0.05 * k1 * st.fallS * (1 - fa)); rotLerp(RB, D.R0, M3, smooth(0, 0.7, DD)); for (let i = 0; i < 9; i++) R[i] = RB[i]; const L = r.loc, w = 1 - fa, sg = smooth(0.1, 0.9, DD); L[b.spine * 3 + 1] = 0.16 * sg * w - 0.03 * fa; L[b.spine1 * 3 + 1] = 0.14 * sg * w - 0.05 * fa; L[b.spine2 * 3 + 1] = 0.1 * sg * w - 0.02 * fa; L[b.spine2 * 3] = 0.12 * st.fallS * sg; r.inherit(b.spine); r.done[b.spine] = 1; };
  /* 腿：兩腳拖到身體底下，膝蓋著地，趴下後腳背貼地 */
  r.feet.forEach((ft, i) => { chain[ft.th] = () => { r.inheritRaw(ft.th); const h = wl(ft.sd * (0.66 + 0.14 * fa), 0, i ? -0.45 : -0.15), q = smooth(0.05, 0.6, DD), ax = lerp(D.ft[i][0], h[0], q), az = lerp(D.ft[i][2], h[2], q), m = smooth(0.3, 1, DD), dy = lerp(-0.26, -0.95, m), dz = lerp(0.68, 0.22, m), y2 = lerp(dy, -0.2, fa), z2 = lerp(dz, -0.68, fa), ph1 = atan2(-y2, z2), tr = clamp(PI * smooth(0.3, 0.75, fa) - (ph1 - 0.365), -1.05, 0.75), pt = ph1 - 0.365 + tr, ay = r.gy(ax, az) + (max(0.3, 0.72 * sin(ph1) + max(0.13, 0.5 * sin(pt) + 0.08)) + 0.12 * sin(PI * q) * (1 - fa)) * s; r.ik2(ft.th, ft.ca, ft.ft, ax, ay, az, n + c * ft.sd * 0.12, 0.15 - 0.15 * fa, c - n * ft.sd * 0.12); r.aimAt(ft.ft, ft.to, p[ft.ft * 3] + n * z2, p[ft.ft * 3 + 1] + y2, p[ft.ft * 3 + 2] + c * z2); r.rot(ft.to, 0, tr, 0); r.fk(ft.to); r.done[ft.th] = r.done[ft.ca] = r.done[ft.ft] = r.done[ft.to] = 1; }; });
  /* 手：右手一鬆開就張開；兩手往前撐，然後手掌貼著地、手指攤開 */
  const rl = DD > T3 ? smooth(0.2, 2.6, DD - T3) : 0, tw = DD > T3 + 1.1 && DD < T3 + 1.5 ? sin((DD - T3 - 1.1) / 0.4 * PI) : 0, gh = (x, z, q) => r.gy(x, z) + q * s; // 落地後慢慢鬆掉；手指最後抽一下
  const arm = (sd, H0, mid, end) => { const cl = b['clav' + sd], ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd], gp = b['grip' + sd], fi = b['fin' + sd], k = sd === 'L' ? 1 : -1; chain[cl] = () => { r.rot(cl, 0, 0, k * 0.1 * k1 * (1 - rl)); r.fk(cl); r.inheritRaw(ar); const M = wl(mid[0], mid[1], mid[2]), E = wl(end[0], end[1], end[2]), q = smooth(0.15, 1.0, DD), w = smooth(0.25, 1, f), x = lerp(lerp(H0[0], M[0], q), E[0], w), z = lerp(lerp(H0[2], M[2], q), E[2], w), bo = DD > T3 ? 0.16 * abs(sin((DD - T3) * 9)) * Math.exp(-(DD - T3) * 7) : 0, y = max(gh(x, z, 0.42), lerp(lerp(H0[1], M[1], q), E[1], w)) + bo * s; { const q = sd === 'R' && !D.flatR ? fa : 0, a = lerp(k * 0.9, 0.25, q), z1 = -0.3 * (1 - fa) + 0.9 * q; r.ik2(ar, fo, ha, x, y, z, c * a + n * z1, -0.25 * (1 - fa) - 0.12 * fa, -n * a + c * z1); }
    /* 手肘不要陷進地裡 */ { const e = fo * 3, lo = gh(p[e], p[e + 2], 0.19); if (p[e + 1] < lo) { r.aimAt(ar, fo, p[e], lo, p[e + 2]); r.inheritRaw(fo); r.aimAt(fo, ha, x, y, z); r.inheritRaw(ha); } }
    let fx = p[ha * 3] - p[fo * 3], fz = p[ha * 3 + 2] - p[fo * 3 + 2]; const lh = hyp(fx, fz) || 1; fx = lerp(n, fx / lh, 0.75); fz = lerp(c, fz / lh, 0.75); const l2 = hyp(fx, fz) || 1; fx /= l2; fz /= l2; /* 手指朝哪邊（平的） */ const LF = [fz, 0, -fx], hw = smooth(0.3, 1.15, DD) * smooth(2.6, 0.6, (p[ha * 3 + 1] - gh(x, z, 0)) / s); // 左＝上×前
    const C = sd === 'L' ? [LF, [-fx, 0, -fz], [0, 1, 0]] : [[0, -1, 0], LF, [fx, 0, fz]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) RL[i * 3 + j] = C[j][i]; for (let i = 0; i < 9; i++) RN[i] = R[ha * 9 + i]; rotLerp(RB, RN, RL, hw); for (let i = 0; i < 9; i++) R[ha * 9 + i] = RB[i];
    const op = smooth(0.08, 0.45, DD); if (sd === 'L') { r.inheritRaw(gp); const g3 = gp * 3; { const y1 = gh(p[g3], p[g3 + 2], 0.33), y2 = max(y1, lerp(p[g3 + 1], y1, hw * fa)); r.aimAt(ha, gp, p[g3], y2, p[g3 + 2]); } r.rot(gp, 0, lerp(0.35, 0.0, hw) , 0); r.fk(gp); r.rot(fi, 0, lerp(0.3, 0.02 - 0.05 * rl, hw) + 0.16 * tw, 0); r.fk(fi); const f3 = fi * 3; if (p[f3 + 1] < gh(p[f3], p[f3 + 2], 0.1)) { r.aimAt(gp, fi, p[f3], gh(p[f3], p[f3 + 2], 0.1), p[f3 + 2]); r.inheritRaw(fi); r.rot(fi, 0, 0.02, 0); } const T = tipOf2(r, fi, HP), lim = gh(T.x, T.z, 0.14); if (T.y < lim) r.aim(fi, T.x, lim, T.z); }
    else { r.rot(gp, -op * lerp(0.75, 0.42 + 0.1 * rl, hw), 0, 0); r.fk(gp); r.rot(fi, -op * lerp(0.7, 1.0 + 0.15 * rl - 0.3 * tw, hw), 0, 0); r.fk(fi); }
    r.done[cl] = r.done[ar] = r.done[fo] = r.done[ha] = r.done[gp] = r.done[fi] = 1; }; };
  arm('L', D.hL, [1.9, 2.6, 4.2], [2.6, 0.3, 12.1]); arm('R', D.hR, [-2.3, 2.6, 3.8], D.flatR ? [-2.0, 0.2, 12.0] : [-4.7, 0.2, 9.3]);
  { const ne = b.neck, he = b.head, ja = b.jaw; chain[ne] = () => { r.rot(ne, (0.25 + 0.1 * rl) * fa * st.fallS, lerp(0.25 * k1, -0.52 + 0.1 * rl, fa), 0); r.fk(ne); r.rot(he, (0.6 + 0.25 * rl) * fa * st.fallS, lerp(0.2 * k1, -0.34 + 0.06 * rl, fa), 0.1 * fa); r.fk(he); r.rot(ja, 0, lerp(0.3 * k1, 0.02 + 0.12 * rl, fa), 0); r.fk(ja); r.done[ne] = r.done[he] = r.done[ja] = 1; }; }
  poleFall(r, D, DD, dt); chain[b.pole] = () => { const po = b.pole * 9; for (let i = 0; i < 9; i++) R[po + i] = D.M[i]; const U = D.U; for (let i = 0; i < 3; i++) p[b.pole * 3 + i] = D.lo[i] + U[i] * PG * s; r.done[b.pole] = 1; };
  void HK3; void J; st.fz = { k1, fa, T1, T3 };
}

const ctl = BM.giant(P), die0 = ctl.die; ctl.die = function (r, o) { die0(r, o); for (const f of r.feet) { f.sw = false; f.s = 0; } if (o && hyp(o.vx || 0, o.vz || 0) > 0.05) r.st.fallYaw = atan2(o.vx, o.vz); };
/* 發光的地方外面一圈光暈（遊戲和看模型的工具用同一份）：路燈、眼睛、胸口、抓著的線頭、漏電的地面。{ k 0, x y z, s 半徑, c 顏色, o 多亮 } */
const LMP = [PX, 7.98, PZ + 1.9], EYE = [0.18, 10.92, 1.08], HRT = [0.05, 7.92, 0.55], TRF = [0, 0, 0], HO = {}; void TRF;
function halos(r, L) {
  const st = r.st, s = r.s, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), A = r.act, lk = st.lk === undefined ? (st.dead ? max(0, 1 - st.deadT * 0.3) : 1) : st.lk, hk = st.dead ? max(0, 1 - st.deadT * 0.28) : 1, put = (o, sz, c, a) => { if (a > 0.012) L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: sz * s, c, o: a, ux: 0, uy: 0, uz: 0 }); };
  const l = r.at('pole', LMP, HO); put(l, 0.8, 0xffb860, (0.16 + 0.72 * nt) * lk); put(l, 2.7, 0xff8c30, (0.04 + 0.42 * nt) * lk); const e = r.at('head', EYE, HO); put(e, 0.3, 0xffc060, (0.1 + 0.75 * nt) * hk); put(e, 0.85, 0xff8426, (0.03 + 0.4 * nt) * hk);
  const pu = 0.85 + 0.15 * sin(st.t * 2.2), h = r.at('spine1', HRT, HO); put(h, 0.95, 0xff5a28, (0.12 + 0.42 * nt) * hk * pu); put(h, 2.0, 0xd8331a, (0.03 + 0.24 * nt) * hk * pu);
  if (A && A.k === 'plug' && !st.dead && lk > 0.5) { const w = smooth(0.12, 0.26, A.u) * (1 - smooth(0.78, 0.9, A.u)), T = st.ropes.find(t => t.nm === 'cabD'), f = 0.86 + 0.14 * sin(st.t * 9); if (w > 0 && T && T.init) { const q = T.n * 3, hit = A.u > 0.53 ? 1 - smooth(0.53, 0.8, A.u) * 0.5 : 0; HO.x = T.P[q]; HO.y = T.P[q + 1] + 0.05; HO.z = T.P[q + 2]; put(HO, 0.5 + 0.5 * hit, 0xdcf2ff, 0.85 * w * f); put(HO, 1.5 + 1.5 * hit, 0x4f9cf0, 0.5 * w * f); const tr = r.at('spine2', r.def.meta.trafo, HO); put(tr, 1.3, 0x6fb4f4, (0.22 + 0.3 * nt) * w * f);
    if (A.pt && A.u > 0.3) { const g = smooth(0.3, 0.5, A.u) * w, n = A.u > 0.53 ? 7 : 5; for (let i = 0; i < n; i++) { const a = i * 2.4 + Math.floor(st.t * 3 + i * 0.37) * 1.9, d = (0.35 + 0.65 * ((i * 0.37 + 0.2) % 1)) * 2.4, z = abs(sin((st.t * 3 + i * 0.37) * PI)); HO.x = A.pt.x + cos(a) * d; HO.z = A.pt.z + sin(a) * d; HO.y = r.gy(HO.x, HO.z) + 0.08; put(HO, 0.22, 0xc8e8ff, 0.8 * g * z); put(HO, 0.7, 0x3f86d6, 0.4 * g * z); } } } }
  return L;
}
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 2); return [a, a, a]; };
BM.reg('pole', { ctl, halos, haloTex, light: [['pole', 0xffb058, 5.4, 1.5, [PX, 8.0, PZ + 1.83]], ['head', 0xffb060, 1.2, 0.2]] });

/* ================= 行為 ================= */
const BS = G.beasts; if (!BS || !BS.add) return; const { X, P: PLY, R, fwd, say, snd, VF, low, area, hitPlayer, dust, go } = BS.api, W = G.world, E = G.ent, FX = G.fx, Q1 = {}, Q2 = {}, Q3 = {};
const NH = 26, HB = [], CC = typeof THREE !== 'undefined' && THREE.Color ? new THREE.Color() : null, ends = { cabA: 5, cabB: 4, cabC: 5, cabD: 4, cabE: 4 };
/* 電線的線頭現在在哪裡 */
const tipOf = (r, nm, o) => { const T = r.st.ropes.find(t => t.nm === nm); if (!T || !T.init) return null; const k = T.n * 3; o.x = T.P[k]; o.y = T.P[k + 1]; o.z = T.P[k + 2]; return o; };
const spark = (V, x, y, z, k) => { V.puff('glow', { x, y, z, vx: R(-0.4, 0.4), vy: R(0, 0.6), vz: R(-0.4, 0.4), life: R(0.18, 0.34), s0: 0.1 * k, s1: 0.32 * k, a0: 0.75, a1: 0, c0: 0xd6efff, c1: 0x4a90d8 }); for (let i = 0; i < 2; i++) V.puff('spark', { x, y, z, vx: R(-2, 2) * k, vy: R(0.5, 3) * k, vz: R(-2, 2) * k, life: R(0.25, 0.5), s0: 0.035, s1: 0.02, a0: 1, a1: 0, c0: 0xf2fbff, c1: 0x5fa8ff, grav: 9 }); };

/* 橫掃：桿子掃到誰的那一刻才算打到。太靠近腳邊的打不到 */
function sweepTick(n, u, a, A) {
  const r = u.rig; if (A.u < 0.465 || A.u > 0.70) { a.pa = undefined; return 0; } const lo = r.at('pole', [PX, 0, PZ], Q1), g = r.st.pl.G, an = U.angDiff(n.yaw, atan2(lo.x - n.x, lo.z - n.z)), rr = hyp(lo.x - n.x, lo.z - n.z), V = VF(); if (!a.hs) { a.hs = new Set(); Sfx.swing(); } if (a.pa === undefined || an < a.pa - 1) { a.pa = an; return 0; } const p0 = a.pa - 0.16, p1 = an + 0.16; a.pa = an;
  const inA = (x, z, d, e) => { if (d < 2.6 || d > rr + 0.9) return null; const q = U.angDiff(n.yaw, atan2(x - n.x, z - n.z)), k = e / Math.max(1, d); if (q < p0 - k || q > p1 + k) return null; const th = n.yaw + q, ux = cos(th) + 0.35 * sin(th), uz = -sin(th) + 0.35 * cos(th), l = hyp(ux, uz); return [ux / l, uz / l]; }, F = fwd(n);
  area(n, n.x, n.z, rr + 1.2, (o, d) => { if (a.hs.has(o)) return; const q = inA(o.x, o.z, d, 0.3); if (!q) return; a.hs.add(o); X.fling(o, q[0], q[1], R(9, 13), R(4, 7), R(70, 130), n); }, d => { if (a.hs.has('p')) return; const p = PLY(), q = inA(p.x, p.z, d, 0.4); if (!q) return; a.hs.add('p'); G.shake = max(G.shake, 0.8); hitPlayer(n, 30, q[0], q[1], 9, '被整支電線桿掃飛了！'); }, (v, d) => { if (a.hs.has(v)) return; const q = inA(v.x, v.z, hyp(v.x - n.x, v.z - n.z), 1.6); if (!q) return; a.hs.add(v); X.shoveCar(v, q[0], q[1], 8, 170); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', 14, 6); }, { x: F.x, z: F.z, k: -1.1, h: 3 });
  if (u.see && V && V.puff && lo.y - X.surf(lo.x, lo.z) < 2.4) for (let i = 0; i < (low() ? 1 : 3); i++) V.puff('dust', { x: lo.x + R(-0.5, 0.5), y: X.surf(lo.x, lo.z) + 0.15, z: lo.z + R(-0.5, 0.5), vx: cos(n.yaw + an) * R(2, 5), vy: R(0.3, 1.2), vz: -sin(n.yaw + an) * R(2, 5), life: R(0.5, 0.9), s0: 0.35, s1: 1.3, a0: 0.35, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 2 }); // 桿子貼著地面掃過去帶起來的灰
  const l = hyp(lo.x - g[0], lo.y - g[1], lo.z - g[2]) || 1, wh = W.rayHit ? W.rayHit(g[0], g[1], g[2], (lo.x - g[0]) / l, (lo.y - g[1]) / l, (lo.z - g[2]) / l, l, true) : l; if (wh < l - 0.3 && u.see && !(a.wT > G.t)) { a.wT = G.t + 0.05; const k = wh / l; BS.hitStone(n, lerp(g[0], lo.x, k), lerp(g[1], lo.y, k), lerp(g[2], lo.z, k), -F.x, -F.z); if (!a.wS) { a.wS = true; Sfx.crash(Sfx.vol(lo.x, lo.z) * 0.6); } } // 刮到旁邊的房子：水泥灰、火花
  return 0;
}
/* 直直砸下來：從牠腳前到斷口的一長條 */
function slamHit(n, u) {
  const r = u.rig, F = fwd(n), lo = r.at('pole', [PX, 0, PZ], Q1), g = r.st.pl.G, dx = lo.x - g[0], dz = lo.z - g[2], l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l, ax = g[0] - ux * 0.6, az = g[2] - uz * 0.6, L = l + 1.4, V = VF(), p = PLY(), line = (x, z) => { const t = clamp((x - ax) * ux + (z - az) * uz, 0, L); return { d: hyp(x - ax - ux * t, z - az - uz * t), t, s: ((x - ax) * uz - (z - az) * ux) >= 0 ? 1 : -1 }; };
  snd('pole_slam', n, { v: 1, must: true, far: 95 }); Sfx.boom(Sfx.vol(lo.x, lo.z)); G.shake = max(G.shake, 1.1 * sat(1 - hyp(p.x - lo.x, p.z - lo.z) / 38)); X.NOI(lo.x, lo.z, 45);
  area(n, ax + ux * L / 2, az + uz * L / 2, L / 2 + 3, o => { const q = line(o.x, o.z); if (q.d < 3) { const k = 1 - q.d / 3; X.fling(o, uz * q.s, -ux * q.s, 3 + 6 * k, 4 + 3 * k, q.d < 1.3 ? R(150, 220) : R(25, 60), n); } }, () => { const q = line(p.x, p.z); if (q.d < 1.35) hitPlayer(n, 42, uz * q.s, -ux * q.s, 6, '被整支電線桿砸中了！'); else if (q.d < 2.5) hitPlayer(n, 16, uz * q.s, -ux * q.s, 5, '被震開了！'); }, v => { const q = line(v.x, v.z); if (q.d < 3.2) { const k = 1 - q.d / 3.2; E.damageVeh(v, q.d < 1.8 ? 340 : 60, false); X.shoveCar(v, uz * q.s, -ux * q.s, 2 + 5 * k, 60); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1.2, v.z, 'spark', 18, 7); } }, { x: F.x, z: F.z, k: -1.1, h: 3 });
  if (V && V.decal) { V.decal('ring', lo.x, 0, lo.z, { size: 0.6, grow: 5.5, ringT: 0.55, alpha: 0.5 }); for (let i = 0; i < 4; i++) { const t = L * (0.22 + i * 0.25); V.decal('scorch', ax + ux * t, 0, az + uz * t, { size: 1.1 + 0.25 * i, life: 40, alpha: 0.42 }); } }
  if (V && V.puff && u.dP < 80) for (let i = 0; i < (low() ? 18 : 46); i++) { const t = L * Math.sqrt(Math.random()), s = Math.random() < 0.5 ? 1 : -1, v = R(2, 7), x = ax + ux * t, z = az + uz * t, y = X.surf(x, z) + 0.15; if (i % 3) V.puff('dust', { x, y, z, vx: uz * s * v * 0.6 + R(-0.6, 0.6), vy: R(0.5, 2.6), vz: -ux * s * v * 0.6 + R(-0.6, 0.6), life: R(0.9, 1.7), s0: 0.5, s1: R(1.6, 2.8), a0: 0.5, a1: 0, c0: 0x9a948a, c1: 0x6a645c, drag: 2.4 }); else V.puff('dust', { x, y, z, vx: uz * s * v, vy: R(4, 9), vz: -ux * s * v, life: R(0.9, 1.5), s0: R(0.07, 0.17), s1: R(0.07, 0.17), a0: 1, a1: 0.9, c0: 0x4a4642, c1: 0x36322e, grav: 14, drag: 0.3, ground: true }); } FX.part(lo.x, lo.y + 0.2, lo.z, 'spark', 16, 6);
}
/* 地上漏電的一圈：細小的電弧貼著地面爬，慢慢淡掉（不會整片閃） */
function arcs(h, dt, q, V) {
  h.fT -= dt; if (h.fT > 0) return; h.fT = (h.pre ? 0.16 : 0.11) / Math.max(0.4, q); const k = h.pre ? 0.55 : sat((h.life - h.t) / 1.2), a0 = R(0, 6.28), r0 = R(0, 0.5) * h.r; let x = h.x + cos(a0) * r0, z = h.z + sin(a0) * r0, a = R(0, 6.28); const N = h.pre ? 3 : 7;
  for (let i = 0; i < N; i++) { a += R(-0.9, 0.9); x += cos(a) * h.r * 0.14; z += sin(a) * h.r * 0.14; if (hyp(x - h.x, z - h.z) > h.r) break; V.puff('glow', { x, y: X.surf(x, z) + 0.06, z, vx: 0, vy: 0.12, vz: 0, life: R(0.2, 0.34) + i * 0.015, s0: 0.17 * k + 0.05, s1: 0.09, a0: 0.8 * k, a1: 0, c0: 0xcfeaff, c1: 0x3f86d6 }); } if (Math.random() < 0.4) V.puff('spark', { x, y: X.surf(x, z) + 0.08, z, vx: R(-1.5, 1.5), vy: R(1, 3.4), vz: R(-1.5, 1.5), life: R(0.3, 0.6), s0: 0.04, s1: 0.02, a0: 1, a1: 0, c0: 0xf2fbff, c1: 0x5fa8ff, grav: 9 }); if (!h.pre && Math.random() < 0.12) V.puff('smoke', { x, y: X.surf(x, z) + 0.1, z, vx: R(-0.2, 0.2), vy: R(0.4, 0.9), vz: R(-0.2, 0.2), life: R(1, 1.7), s0: 0.2, s1: 0.9, a0: 0.22, a1: 0, c0: 0x8a8e94, c1: 0x5a5e64, drag: 0.6 });
}
const PR = 2.4;
function plugHit(n, u, a, A) {
  const t = A.pt; if (!t || u.noE) return; const p = PLY(), V = VF(), d = hyp(p.x - t.x, p.z - t.z) || 1; snd('pole_zap', n, { v: 1, must: true, far: 70 }); BS.hazard({ x: t.x, z: t.z, r: PR, life: 5.2, dps: 15, h: 0.55, car: 45, n, msg: '踩到漏電的地面了！快離開那一圈！', fx: arcs });
  area(n, t.x, t.z, PR, (o, e) => X.fling(o, (o.x - t.x) / (e || 1), (o.z - t.z) / (e || 1), 3, 2.5, R(30, 60), n), () => hitPlayer(n, 24, (p.x - t.x) / d, (p.z - t.z) / d, 4, '被電到彈開了！'), v => { E.damageVeh(v, 90, false); FX.part(v.x, 0.8, v.z, 'spark', 14, 5); }, { x: 0, z: 0, k: -9, h: 1.6 });
  if (V && V.light) V.light(t.x, t.y + 1, t.z, 5, 15, 1.1); if (V && V.puff) { V.puff('flare', { x: t.x, y: t.y + 0.3, z: t.z, vx: 0, vy: 0, vz: 0, life: 0.55, s0: 0.6, s1: 2.6, a0: 0.8, a1: 0, c0: 0xe4f4ff, c1: 0x3f86d6 }); for (let i = 0; i < 8; i++) spark(V, t.x + R(-0.4, 0.4), t.y + 0.15, t.z + R(-0.4, 0.4), 1.2); } if (V && V.decal) V.decal('scorch', t.x, 0, t.z, { size: 1.5, life: 40, alpha: 0.5 }); G.shake = max(G.shake, 0.35 * sat(1 - u.dP / 22));
}
/* 打到的弱點是胸口那個，還是背上的變壓器 */
const isChest = (u, x, y, z) => { if (x === undefined) return false; const h = u.rig.at('spine1', u.rig.def.meta.heart || HRT, Q1), t = u.rig.at('spine2', u.rig.def.meta.trafo, Q2); return hyp(x - h.x, y - h.y, z - h.z) < hyp(x - t.x, y - t.y + 0.7, z - t.z); };
/* 背上的變壓器炸掉：只有一次閃光，接著冒煙，燈慢慢暗掉 */
function blow(n, u, dx, dz) {
  u.noE = true; u.smT = 0; const q = u.rig.at('spine2', u.rig.def.meta.trafo, Q1), V = VF(); snd('pole_burst', n, { v: 1, must: true, far: 95 }); Sfx.boom(Sfx.vol(q.x, q.z) * 0.8); G.shake = max(G.shake, 0.7 * sat(1 - u.dP / 35)); if (V && V.light) V.light(q.x, q.y, q.z, 9, 26, 1.3);
  if (V && V.puff) { for (let i = 0; i < (low() ? 7 : 16); i++) { V.puff('fire', { x: q.x + R(-0.4, 0.4), y: q.y - R(0, 1), z: q.z + R(-0.4, 0.4), vx: R(-2, 2), vy: R(0.5, 3.5), vz: R(-2, 2), life: R(0.5, 1), s0: 0.6, s1: R(1.4, 2.2), a0: 0.9, a1: 0, c0: 0xffd890, c1: 0xb03a10, drag: 1.6 }); V.puff('smoke', { x: q.x + R(-0.5, 0.5), y: q.y, z: q.z + R(-0.5, 0.5), vx: R(-0.9, 0.9), vy: R(1, 2.6), vz: R(-0.9, 0.9), life: R(1.8, 3.2), s0: 0.6, s1: R(2.4, 3.8), a0: 0.6, a1: 0, c0: 0x3a3836, c1: 0x22201e, drag: 0.6 }); } for (let i = 0; i < 10; i++) spark(V, q.x + R(-0.5, 0.5), q.y, q.z + R(-0.5, 0.5), 2); }
  say('變壓器炸掉了！牠不能再放電了', 2.6); if (n.hp > 0 && n.hp > 60) { u.dmgA = 0; u.stagT = G.t + 7; go(n, u, 'stagger', 1.7, { back: -0.8, side: Math.random() < 0.5 ? 1 : -1 }); }
}
/* 燈和眼睛：變壓器壞掉、死掉以後慢慢暗下去；燈頭外面一圈柔柔的光暈 */
function lights(n, u, dt) {
  const r = u.rig, inst = u.inst, off = u.noE || n.hp <= 0; u.lk = clamp((u.lk === undefined ? 1 : u.lk) + (off ? -dt * 0.55 : dt), u.noE && n.hp > 0 ? 0.4 : 0, 1); const m = inst.mat && inst.mat.userData.u; if (m && m.uEmK) m.uEmK.value = u.lk; inst.glowK = u.lk; const T = BM.gtex && BM.gtex(); if (!T || !G.scene) return;
  r.st.lk = off ? u.lk : 1; const gone = m && m.uGone ? m.uGone.value : 0; if (!u.halo) { const g = new THREE.BufferGeometry(), ix = [], ua = new Float32Array(NH * 8); for (let i = 0; i < NH; i++) { const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); ua.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NH * 12), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NH * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(ua, 2)); g.setIndex(ix); u.halo = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: T.round, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })); u.halo.frustumCulled = false; u.halo.renderOrder = 4; G.scene.add(u.halo); }
  const M = u.halo, C = G.camera; M.visible = !!u.see && !!C && !!CC && gone < 0.95; if (!M.visible) return; HB.length = 0; halos(r, HB); const N = min(NH, HB.length), e = C.matrixWorld.elements, p = M.geometry.attributes.position, c = M.geometry.attributes.color; M.position.set(n.x, r.y, n.z); for (let i = 0; i < N; i++) { const h = HB[i], k = h.o * (1 - gone); CC.set(h.c); for (let q = 0; q < 4; q++) { const a = (q & 1 ? 1 : -1) * h.s, b = (q & 2 ? 1 : -1) * h.s, j = i * 12 + q * 3; p.array[j] = h.x - n.x + e[0] * a + e[4] * b + e[8] * 0.35; p.array[j + 1] = h.y - r.y + e[1] * a + e[5] * b + e[9] * 0.35; p.array[j + 2] = h.z - n.z + e[2] * a + e[6] * b + e[10] * 0.35; c.array[j] = CC.r * k; c.array[j + 1] = CC.g * k; c.array[j + 2] = CC.b * k; } } p.needsUpdate = c.needsUpdate = true; M.geometry.setDrawRange(0, N * 6);
}
const dropHalo = u => { if (u.halo) { G.scene.remove(u.halo); u.halo.geometry.dispose(); u.halo.material.dispose(); u.halo = null; } };
/* 死掉以後：膝蓋著地、整隻趴下、桿子倒地、變壓器冒煙 */
function dying(n, u) {
  const ev = {}; BS.hazard({ x: n.x, z: n.z, r: 0.01, life: 8.5, dps: 0, h: 0.01, n, fx(h, dt, q, V) {
    const r = u.rig, D = r.st.dk, DD = r.st.deadT || 0; if (n.removed) { dropHalo(u); h.life = 0; return; } lights(n, u, dt);
    if (!ev.k && DD > 0.98) { ev.k = 1; for (const b of ['calfL', 'calfR']) { const w = r.pt(b, Q1); dust(w.x, w.z, 9, 3); } Sfx.tone(38, 0.35, 0.7 * Sfx.vol(n.x, n.z), 'sine', 22); G.shake = max(G.shake, 0.35 * sat(1 - u.dP / 30)); }
    if (!ev.b && DD > 2.55) { ev.b = 1; const a = r.pt('pelvis', Q1), b = r.pt('head', Q2), dx = b.x - a.x, dz = b.z - a.z, L = hyp(dx, dz) || 1, p = PLY(); for (let i = 0; i < 5; i++) dust(a.x + dx * i / 4, a.z + dz * i / 4, 8, 4); Sfx.boom(Sfx.vol(a.x, a.z) * 0.9); G.shake = max(G.shake, 0.9 * sat(1 - u.dP / 35)); X.NOI(a.x, a.z, 35); const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (L * L), -0.4, 1.3), ex = p.x - a.x - dx * t, ez = p.z - a.z - dz * t, e = hyp(ex, ez) || 1; if (e < 1.5 && X.canHurt('player') && !p.room && p.y - X.surf(p.x, p.z) < 2) hitPlayer(n, 26, ex / e, ez / e, 5, '被牠倒下來的身體壓到了！'); }
    if (!ev.p && D && D.clank) { ev.p = 1; snd('pole_tap', n, { v: 1, r: 0.8, far: 60 }); dust(D.hi[0], D.hi[2], 8, 3); dust(D.lo[0], D.lo[2], 5, 2); FX.part(D.hi[0], D.hi[1], D.hi[2], 'spark', 8, 3); }
    if ((h.sT = (h.sT || 0) - dt) <= 0) { h.sT = 0.16 / q; const w = r.at('spine2', r.def.meta.trafo, Q1), k = sat((h.life - h.t) / 3); V.puff('smoke', { x: w.x + R(-0.3, 0.3), y: w.y, z: w.z + R(-0.3, 0.3), vx: R(-0.2, 0.2), vy: R(0.8, 1.5), vz: R(-0.2, 0.2), life: R(1.6, 2.6), s0: 0.35, s1: R(1.4, 2.2), a0: 0.4 * k, a1: 0, c0: 0x4a4846, c1: 0x2a2826, drag: 0.4 }); if (DD < 4 && Math.random() < 0.12) spark(V, w.x, w.y, w.z, 1.2); }
  } });
}

const US = G.undeadSnd, gen = () => US.gen, OOH = [[[[0, 300], [0.5, 420], [1, 260]], 80, 1], [[[0, 640], [0.5, 820], [1, 600]], 100, 0.55], [2100, 220, 0.14]], AAH = [[[[0, 420], [0.3, 620], [1, 380]], 95, 1], [[[0, 900], [0.3, 1180], [1, 820]], 120, 0.7], [2500, 220, 0.3]];
const hum = (d, e) => gen().vox(d, { f: [[0, 120], [1, 120]], F: [[120, 30, 1], [360, 50, 0.6], [1200, 140, 0.3], [3100, 260, 0.16]], n: 0.1, r: 0.6, rf: 120, j: 0.003, e, d: 2.4, low: 0 });
BS.add({
  id: 'pole', name: '電桿巨人', cls: 'giant', hp: 6200, rad: 1.6, run: 2.7, walk: 1.6, turn: 0.62, scare: 60, drop: [2800, 5400], hold: 6.2, near: 15, fall: [12, 1.9], dropR: 4.5, poolT: 2.6, stag: 460, stagCd: 7, stagD: 1.6, fillK: 0.4,
  emit: [1.9, 1.45, 0.95], glow: [1.5, 0.95, 0.45], warn: ['電桿巨人', '遠遠看像一盞會走路的路燈。胸口裂開發紅的地方最怕打；打爆背上的變壓器，牠就不能放電'],
  s: { hurt: ['pole_hurt', 1, 0.85], die: ['pole_die', 1, 1], warn: ['pole_groan', 0.85, 0.5], groan: [['pole_groan', 1, 0.75], ['pole_groan', 0.86, 0.7], ['pole_hum', 1, 0.45]] },
  snd: {
    groan: () => gen().mix([gen().vox(2.7, { f: [[0, 54], [0.35, 66], [0.7, 58], [1, 42]], F: OOH, n: 0.45, r: 0.7, rf: 17, j: 0.07, e: [[0, 0], [0.2, 0.8], [0.65, 1], [1, 0]], d: 2.0, low: 0.7 }), 1, 0], [hum(2.2, [[0, 0], [0.3, 0.5], [0.8, 0.4], [1, 0]]), 0.22, 0.2]),
    hurt: () => gen().mix([gen().vox(1.1, { f: [[0, 104], [0.2, 142], [1, 62]], F: AAH, n: 0.7, r: 0.7, rf: 29, j: 0.08, e: [[0, 0], [0.06, 1], [0.6, 0.6], [1, 0]], d: 2.4, low: 0.6 }), 1, 0], [gen().hiss(0.5, { bp: [[0, 4200], [1, 2200]], w: 900, e: [[0, 1], [1, 0]], grain: 4 }), 0.16, 0.05]),
    die: () => gen().mix([gen().vox(3.1, { f: [[0, 118], [0.25, 96], [0.7, 58], [1, 34]], F: AAH, n: 0.8, r: [[0, 0.5], [1, 0.95]], rf: 21, j: 0.09, e: [[0, 0], [0.05, 1], [0.6, 0.7], [1, 0]], d: 2.4, low: 0.8 }), 1, 0], [hum(2.6, [[0, 0.8], [0.5, 0.4], [1, 0]]), 0.2, 0]),
    hum: () => hum(1.6, [[0, 0], [0.15, 1], [0.8, 0.8], [1, 0]]),
    zap: () => gen().mix([gen().hiss(1.1, { bp: [[0, 5200], [0.2, 3400], [1, 1700]], w: 1100, e: [[0, 1], [0.12, 0.8], [0.5, 0.45], [1, 0]], grain: 4 }), 1, 0], [hum(1.3, [[0, 1], [0.3, 0.8], [1, 0]]), 0.75, 0]),
    burst: () => gen().mix([gen().hiss(1.6, { bp: [[0, 900], [0.2, 420], [1, 160]], w: 700, e: [[0, 1], [0.1, 0.7], [1, 0]] }), 1, 0], [gen().clicks(1.4, 26, { lo: 900, hi: 4200, len: 0.018, at: k => k * k * 0.8 }), 0.5, 0.03], [hum(1.2, [[0, 1], [1, 0]]), 0.4, 0]),
    slam: () => gen().mix([gen().hiss(1.3, { bp: [[0, 380], [0.15, 170], [1, 90]], w: 300, e: [[0, 1], [0.1, 0.75], [1, 0]] }), 1, 0], [gen().clicks(1.1, 22, { lo: 220, hi: 1500, len: 0.03, at: k => k * k * 0.8 }), 0.6, 0.01], [gen().clicks(0.9, 3, { lo: 520, hi: 980, len: 0.12, at: k => k * 0.12 }), 0.3, 0.02]),
    tap: () => gen().mix([gen().clicks(0.55, 2, { lo: 130, hi: 260, len: 0.05, at: k => k * 0.12 }), 1, 0], [gen().hiss(0.5, { bp: [[0, 1500], [1, 700]], w: 800, e: [[0, 1], [0.3, 0.35], [1, 0]], grain: 2 }), 0.28, 0.02])
  },
  pm: { head: 1.5, torso: 0.8, weak: 2.2, armL: 0.6, armR: 0.6, legL: 0.7, legR: 0.7, tent: 0.1 }, step: BS.thump(1.35),
  onHit(n, u, part, dmg, kind, x, y, z, dx, dz) { if (part !== 'weak' || isChest(u, x, y, z)) return; if (u.noE) return 0.4; u.tf = (u.tf === undefined ? 620 : u.tf) - Math.min(dmg, 260); if (u.tf <= 0) blow(n, u, dx, dz); },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (part === 'weak' && !isChest(u, x, y, z)) { BS.hitMetal(n, x, y, z, dx, dz); const V = VF(); if (!u.noE && V && V.puff && Math.random() < 0.6) spark(V, x, y, z, 1); } else if (part === 'tent') BS.hitStone(n, x, y, z, dx, dz); else { BS.gush(n, x, y, z, dx, dz, Math.min(55, dmg * 0.6)); const V = VF(); if (V && V.puff) V.puff('dust', { x, y, z, vx: -dx * 1.2, vy: 0.5, vz: -dz * 1.2, life: 0.7, s0: 0.12, s1: 0.6, a0: 0.35, a1: 0, c0: 0x8a7c68, c1: 0x6a6054, drag: 1.5 }); } }, noHole: part => part === 'weak' || part === 'tent',
  attacks: [
    { k: 'sweep', dur: 2.9, min: 3.4, max: 10.5, face: 0.65, cd: [1.5, 2.8], own: [3, 5.5], first: [0.5, 2], turn: [0.42, 1.5], lock: 0.42, hits: [[0.47, () => {}]], tick: sweepTick, snd: ['pole_groan', 1.25, 0.7], tip: '牠把電線桿拉到身後了——退遠一點，或是衝到牠腳邊！' },
    { k: 'slam', dur: 3.1, min: 4.2, max: 11.5, face: 0.5, cd: [1.8, 3], own: [5, 9], first: [2, 4], w: 1.1, turn: [0.37, 1.5], lock: 0.37, hits: [[0.565, slamHit]], snd: ['pole_groan', 1.1, 0.85], tip: '舉高了！往旁邊跑，不要站在牠正前方！' },
    { k: 'plug', dur: 3.1, min: 2.6, max: 9, face: 0.7, cd: [1.4, 2.4], own: [12, 19], first: [3, 7], w: 1.4, turn: [0.22, 1.3], lock: 0.22, when: (n, u) => !u.noE, start(n, u) { snd('pole_hum', n, { v: 0.9, must: true, far: 60 }); }, hits: [[0.24, (n, u, a, A) => { a.pre = { x: n.x, z: n.z, r: PR, t: 0, life: 99, fT: 0, pre: true }; void A; }], [0.28, (n, u, a, A) => { if (A.pt) BS.shade(A.pt.x, A.pt.z, PR * 1.1, 0.42); }], [0.535, plugHit]], tick(n, u, a, A, dt) { const V = VF(), h = a.pre; if (h && A.pt && A.u < 0.53 && V && V.puff && u.dP < 70) { h.x = A.pt.x; h.z = A.pt.z; arcs(h, dt, low() ? 0.45 : 1, V); } return 0; }, tip: '牠抓起漏電的電纜了——地上冒火花的那一圈不要站！' },
    { k: 'stomp', dur: 2.2, min: 0, max: 5.4, face: 1.1, cd: [1.2, 2.2], own: [2.5, 4.5], first: [0, 1], w: 3, turn: [0.3, 1.6], lock: 0.3, hits: [[0.52, (n, u, a, A) => { const t = A.pt || { x: n.x + fwd(n).x * 2, z: n.z + fwd(n).z * 2 }; BS.smash(n, t.x, t.z, 3.4, 1.4, '差點被踩扁！'); }]], tip: '牠抬腳了，快離開牠腳邊！' }],
  each(n, u, dt) { lights(n, u, dt); const pl = u.rig.st.pl; if (pl.tap !== u.tap) { u.tap = pl.tap; const T = pl.T; if (T && u.dP < 60) { snd('pole_tap', n, { v: 0.55, r: R(0.9, 1.1), far: 45 }); const V = VF(); if (u.see && V && V.puff && u.dP < 45) for (let i = 0; i < (low() ? 2 : 4); i++) V.puff('dust', { x: T.x + R(-0.2, 0.2), y: T.y + 0.1, z: T.z + R(-0.2, 0.2), vx: R(-1, 1), vy: R(0.2, 0.7), vz: R(-1, 1), life: R(0.5, 0.9), s0: 0.16, s1: 0.7, a0: 0.32, a1: 0, c0: 0x9a948a, c1: 0x6a645c, drag: 1.5 }); } } },
  fx(n, u, dt, q, V) {
    const r = u.rig, A = r.act; if (!u.noE) { if ((u.spT = (u.spT === undefined ? 1 : u.spT) - dt) <= 0) { const hot = A && A.k === 'plug' && A.u > 0.08 && A.u < 0.8; u.spT = hot ? 0.13 / q : R(1.1, 3); const w = tipOf(r, hot ? 'cabD' : ['cabA', 'cabB', 'cabC', 'cabE'][Math.random() * 4 | 0], Q2); if (w && u.dP < 60) spark(V, w.x, w.y, w.z, hot ? 1.1 : 0.8); } }
    else if ((u.smT = (u.smT || 0) - dt) <= 0) { u.smT = 0.17 / q; const w = r.at('spine2', r.def.meta.trafo, Q2); V.puff('smoke', { x: w.x + R(-0.3, 0.3), y: w.y, z: w.z + R(-0.3, 0.3), vx: R(-0.3, 0.3), vy: R(0.9, 1.7), vz: R(-0.3, 0.3), life: R(1.5, 2.5), s0: 0.35, s1: R(1.5, 2.4), a0: 0.42, a1: 0, c0: 0x4a4846, c1: 0x2a2826, drag: 0.4 }); }
  },
  onDie(n, u) { dying(n, u); }, onGone(n, u) { dropHalo(u); }
});
void ends;
})();
