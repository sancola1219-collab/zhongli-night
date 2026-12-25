'use strict';
/* 鍋爐巨人 furnace：九公尺高，肚子和胸口長進一座老蒸汽鍋爐。右手拿著燒紅的火鉤，左手腕拖著一截鐵鍊，肩膀上兩支煙囪冒煙。
   前半是動作（離線看模型時也會載入），後半是招式、特效、聲音。
   招式：fire 自己拉開爐門往前噴火　coal 伸手進爐子掏一塊燒紅的煤丟出去　slam 雙手舉火鉤砸地　rake 火鉤橫掃　steam 縮起來再全身噴蒸汽
   弱點：爐門裡面，要等牠自己打開；關著的時候打鐵皮只有火花 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.giant) return;
const { smooth, lerp, sat, clamp } = BM.u, sin = Math.sin, cos = Math.cos, PI = Math.PI, hyp = Math.hypot, asin = Math.asin, min = Math.min, max = Math.max, SP = BM.spr, L = BM.local;
const Q1 = {}, Q2 = {}, bump = (a, b, c, d, u) => smooth(a, b, u) * (1 - smooth(c, d, u));
/* 關鍵格：[進度, 怎麼過去, …數值]；怎麼過去：0 平順、1 越來越快（出手）、2 一開始快（甩開）、3 等速 */
const key = (u, K) => { let i = 0; while (i < K.length - 2 && u >= K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = sat((u - a[0]) / (b[0] - a[0])), m = b[1], e = m === 1 ? t * t * (0.35 + 0.65 * t) : m === 2 ? 1 - Math.pow(1 - t, 2.6) : m === 3 ? t : t * t * (3 - 2 * t), o = []; for (let k = 2; k < a.length; k++) o.push(lerp(a[k], b[k], e)); return o; };
const hand = (r, X, sd, v, pole) => { if (v[3] > 0.001) X['arm' + sd] = Object.assign(L(r, v[0], v[1], v[2]), { w: v[3], pole: pole || null }); };
/* 噴火時左右掃的角度（畫面上的身體和燒得到的地方用同一個） */
const SWEEP = t => 0.2 * sin(max(0, t - 1.15) * 1.95);
const HOOK = [-2.42, 1.95, 3.8], TIP = [-2.42, 2.72, 4.9];

/* ---------- 每一招的關鍵格（手的位置：左, 上, 前，公尺；最後一個是比重） ---------- */
const KF = {
  fire: {
    L: [[0, 0, 1.9, 4.2, 1.6, 0], [0.055, 0, 1.25, 4.55, 2.4, 1], [0.1, 0, 1.15, 4.5, 2.32, 1], [0.145, 1, 1.35, 4.6, 3.05, 1], [0.24, 2, 4.5, 5.6, -0.5, 1], [0.8, 3, 4.3, 5.3, -0.4, 1], [0.9, 0, 2.7, 4.1, 1.1, 1], [1, 0, 2.5, 3.5, 0.6, 0]],
    R: [[0, 0, -2.5, 3.6, 0.8, 0], [0.09, 0, -3.3, 4.1, 0.9, 1], [0.2, 0, -3.75, 4.5, 0.5, 1], [0.8, 3, -3.7, 4.35, 0.4, 1], [0.9, 0, -3.1, 4.1, 0.9, 1], [1, 0, -2.5, 3.6, 0.8, 0]], // 右手讓開爐門，把火鉤插在旁邊的地上當拐杖撐著
    bar: [[0, 0, -0.12, -0.5], [0.09, 0, -0.6, -0.7], [0.2, 0, -0.85, -1.18], [0.8, 3, -0.85, -1.15], [0.9, 0, -0.5, -0.75], [1, 0, -0.12, -0.45]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.09, 0, 0.12, 0.12, 0.05, 0, 0.1], [0.15, 1, 0.1, 0.2, 0.1, 0.28, 0], [0.205, 0, 0.2, 0.34, 0.24, 0, -0.3], [0.25, 1, -0.17, 0.52, -0.32, 0, 0], [0.8, 3, -0.13, 0.46, -0.26, 0, -0.05], [0.88, 0, -0.06, 0.3, -0.1, -0.35, 0], [0.92, 1, 0.16, 0.3, 0.16, 0.3, 0.1], [1, 0, 0, 0, 0, 0, 0]] // 前傾、蹲、挺胸、扭腰、往前
  },
  coal: {
    L: [[0, 0, 1.9, 4.2, 1.6, 0], [0.07, 0, 1.25, 4.55, 2.4, 1], [0.1, 0, 1.15, 4.5, 2.32, 1], [0.15, 1, 1.35, 4.6, 3.0, 1], [0.21, 0, 0.7, 4.65, 3.05, 1], [0.28, 0, 0.3, 4.62, 2.5, 1], [0.35, 3, 0.26, 4.58, 2.44, 1], [0.42, 0, 0.75, 4.8, 3.2, 1], [0.52, 0, 2.9, 7.5, 0.2, 1], [0.6, 0, 3.0, 8.6, -1.3, 1], [0.655, 1, 2.7, 7.9, 3.4, 1], [0.73, 2, 1.9, 3.7, 5.0, 1], [0.79, 0, 2.2, 3.3, 4.2, 1], [0.88, 0, 3.1, 3.7, 1.9, 1], [1, 0, 2.5, 3.5, 0.7, 0]],
    R: [[0, 0, -2.5, 3.6, 0.8, 0], [0.12, 0, -3.1, 3.9, 0.9, 1], [0.52, 0, -3.1, 4.2, 1.5, 1], [0.6, 0, -2.9, 4.6, 2.0, 1], [0.7, 0, -3.5, 4.1, -0.2, 1], [0.86, 0, -3.0, 3.8, 0.5, 1], [1, 0, -2.5, 3.6, 0.8, 0]],
    bar: [[0, 0, -0.12, -0.5], [0.12, 0, -0.45, -0.45], [0.5, 0, -0.4, -0.45], [0.6, 0, -0.1, -0.2], [0.7, 0, -0.8, -0.4], [1, 0, -0.12, -0.45]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.09, 0, 0.12, 0.12, 0.05, 0, 0.1], [0.16, 1, 0.1, 0.18, 0.1, 0.2, 0], [0.28, 0, 0.3, 0.34, 0.24, -0.16, 0], [0.36, 3, 0.32, 0.36, 0.24, -0.12, 0], [0.44, 0, 0.1, 0.15, 0, 0.1, 0], [0.6, 0, -0.2, 0.1, -0.16, 0.62, -0.35], [0.67, 1, 0.34, 0.32, 0.2, -0.42, 0.45], [0.75, 2, 0.42, 0.42, 0.22, -0.55, 0.5], [1, 0, 0, 0, 0, 0, 0]]
  },
  slam: {
    R: [[0, 0, -2.5, 3.6, 0.9, 0], [0.1, 0, -3.3, 4.5, 1.3, 1], [0.21, 0, -3.0, 7.0, 1.9, 1], [0.33, 0, -1.0, 9.0, 1.35, 1], [0.45, 0, -0.42, 9.05, -0.15, 1], [0.5, 1, -0.4, 8.1, 3.1, 1], [0.55, 3, -0.36, 1.75, 4.95, 1], [0.66, 0, -0.4, 1.75, 4.95, 1], [0.7, 0, -1.2, 2.0, 4.9, 1], [0.76, 0, -2.3, 2.7, 4.0, 1], [0.86, 0, -3.3, 3.8, 1.9, 1], [1, 0, -2.5, 3.6, 0.9, 0]], // 從身體右邊外面舉上去、從外面收回來
    L: [[0, 0, 2.5, 3.6, 0.7, 0], [0.1, 0, 3.1, 4.6, 1.7, 1], [0.21, 0, 2.5, 7.0, 2.3, 1], [0.33, 0, 0.6, 8.3, 1.2, 1], [0.66, 3, 0.6, 1.9, 4.3, 1], [0.75, 0, 2.5, 2.7, 3.6, 1], [0.86, 0, 3.2, 3.6, 1.6, 1], [1, 0, 2.5, 3.6, 0.7, 0]],
    bar: [[0, 0, -0.12, -0.5], [0.1, 0, 0.15, 0.1], [0.21, 0, 0.35, 1.0], [0.33, 0, 0.05, 1.7], [0.45, 0, 0, 2.3], [0.5, 1, 0, 1.15], [0.55, 3, 0, -0.12], [0.66, 0, 0, -0.12], [0.71, 0, 0.55, -0.12], [0.77, 0, 0.6, -0.15], [0.86, 0, 0.15, -0.35], [1, 0, -0.12, -0.45]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.12, 0, 0.12, 0.35, 0.06, -0.1, 0], [0.32, 0, -0.14, 0.05, -0.12, 0, -0.1], [0.45, 0, -0.24, 0.12, -0.22, 0, -0.3], [0.5, 1, 0.1, 0.3, 0, 0, 0.1], [0.55, 3, 0.62, 0.95, 0.14, 0, 0.5], [0.6, 2, 0.66, 1.08, 0.16, 0, 0.55], [0.67, 0, 0.62, 1.0, 0.14, 0, 0.5], [0.76, 0, 0.36, 0.6, 0.06, -0.1, 0.4], [1, 0, 0, 0, 0, 0, 0]]
  },
  rake: {
    R: [[0, 0, -2.5, 3.6, 0.8, 0], [0.14, 0, -3.5, 4.0, 1.1, 1], [0.25, 0, -4.15, 4.5, 0.9, 1], [0.38, 0, -3.9, 4.75, -0.2, 1], [0.44, 0, -3.85, 4.8, -0.35, 1], [0.5, 1, -3.7, 3.9, 1.6, 1], [0.56, 3, -2.7, 3.6, 3.0, 1], [0.62, 3, -1.8, 3.6, 3.0, 1], [0.72, 2, -1.3, 3.9, 2.9, 1], [0.88, 0, -2.4, 3.9, 2.0, 1], [1, 0, -2.5, 3.6, 0.8, 0]],
    L: [[0, 0, 2.5, 3.6, 0.6, 0], [0.38, 0, 3.6, 4.5, 1.5, 1], [0.56, 0, 3.9, 4.7, 0.2, 1], [0.66, 0, 3.7, 4.7, -1.1, 1], [0.86, 0, 3.4, 4.0, 0.2, 1], [1, 0, 2.5, 3.6, 0.6, 0]],
    bar: [[0, 0, -0.12, -0.5], [0.16, 0, -0.5, -0.45], [0.27, 0, -1.4, -0.3], [0.38, 0, -2.4, 0.12], [0.44, 0, -2.5, 0.15], [0.5, 1, -1.35, -0.2], [0.56, 3, -0.1, -0.28], [0.62, 3, 0.8, -0.25], [0.72, 2, 1.3, -0.12], [0.88, 0, 0.4, -0.25], [1, 0, -0.12, -0.45]], // 桿子往外、往後拉，桿尾一直在肚子外面
    B: [[0, 0, 0, 0, 0, 0, 0], [0.4, 0, 0.02, 0.28, -0.05, -0.55, -0.15], [0.5, 1, 0.14, 0.42, 0.02, -0.25, 0.1], [0.56, 3, 0.22, 0.52, 0.06, 0.15, 0.25], [0.64, 2, 0.2, 0.46, 0.04, 0.6, 0.3], [0.74, 0, 0.16, 0.36, 0, 0.55, 0.2], [1, 0, 0, 0, 0, 0, 0]]
  },
  steam: {
    L: [[0, 0, 2.4, 3.8, 0.8, 0], [0.16, 0, 2.7, 3.7, 1.6, 1], [0.44, 0, 2.4, 2.85, 1.3, 1], [0.52, 1, 4.3, 6.6, 0.4, 1], [0.7, 0, 4.2, 6.9, 0, 1], [0.86, 0, 3.0, 4.6, 0.4, 1], [1, 0, 2.5, 3.6, 0.6, 0]],
    R: [[0, 0, -2.5, 3.6, 0.8, 0], [0.16, 0, -3.0, 4.0, 1.5, 1], [0.44, 0, -3.0, 3.3, 1.1, 1], [0.52, 1, -4.1, 6.2, 0.4, 1], [0.7, 0, -4.0, 6.5, 0, 1], [0.86, 0, -3.4, 4.4, 0.7, 1], [1, 0, -2.5, 3.6, 0.8, 0]],
    bar: [[0, 0, -0.12, -0.5], [0.44, 0, 0.12, -0.3], [0.52, 1, -0.9, 0.35], [0.7, 0, -0.95, 0.45], [0.84, 0, -0.2, -0.2], [1, 0, -0.12, -0.45]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.2, 0, 0.34, 0.45, 0.2, 0, -0.1], [0.45, 0, 0.44, 0.66, 0.26, 0, -0.15], [0.52, 1, -0.2, 0.2, -0.3, 0, 0.1], [0.7, 0, -0.18, 0.16, -0.28, 0, 0.05], [1, 0, 0, 0, 0, 0, 0]]
  }
};
const body = (X, v) => { X.lean += v[0]; X.crouch += v[1]; X.chest += v[2]; X.twist += v[3]; X.fwd += v[4]; };

/* ---------- 火鉤：握在拳頭裡，指著 st.baz（往左幾弧度）、st.bel（往上幾弧度）；不會插進地裡 ---------- */
const Mz = new Float64Array(9);
function frame(ex, ey, ez, dx, dy, dz, ro) { // z 軸＝(dx dy dz)，y 軸盡量朝手肘
  let q = ex * dx + ey * dy + ez * dz, yx = ex - q * dx, yy = ey - q * dy, yz = ez - q * dz, l = hyp(yx, yy, yz); if (l < 0.25) { yy += 0.4; q = yx * dx + yy * dy + yz * dz; yx -= q * dx; yy -= q * dy; yz -= q * dz; l = hyp(yx, yy, yz) || 1; } yx /= l; yy /= l; yz /= l;
  let xx = yy * dz - yz * dy, xy = yz * dx - yx * dz, xz = yx * dy - yy * dx; if (ro) { const c = cos(ro), s = sin(ro), ax = xx * c + yx * s, ay = xy * c + yy * s, az = xz * c + yz * s; yx = yx * c - xx * s; yy = yy * c - xy * s; yz = yz * c - xz * s; xx = ax; xy = ay; xz = az; }
  Mz[0] = xx; Mz[1] = yx; Mz[2] = dx; Mz[3] = xy; Mz[4] = yy; Mz[5] = dy; Mz[6] = xz; Mz[7] = yz; Mz[8] = dz;
}
/* 前臂先轉一半，手腕才不會扭成一條 */
function untwist(r, fo, ha, dx, dy, dz) {
  const p = r.p, R = r.R, f = fo * 3, h = ha * 3, m = fo * 9; let ax = p[h] - p[f], ay = p[h + 1] - p[f + 1], az = p[h + 2] - p[f + 2], l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  const pr = (x, y, z) => { const q = x * ax + y * ay + z * az; return [x - q * ax, y - q * ay, z - q * az]; }, a = pr(R[m + 2], R[m + 5], R[m + 8]), b = pr(dx, dy, dz), la = hyp(...a), lb = hyp(...b); if (la < 0.1 || lb < 0.1) return;
  const cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0], th = Math.atan2(cx * ax + cy * ay + cz * az, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 0.55 * smooth(0.1, 0.45, lb), c = cos(th), s = sin(th), k = 1 - c;
  const T = [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s, ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s, az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k], O = R.slice(m, m + 9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[m + i * 3 + j] = T[i * 3] * O[j] + T[i * 3 + 1] * O[3 + j] + T[i * 3 + 2] * O[6 + j];
}
function holdBar(r, X, dt, b) {
  const st = r.st, p = r.p, R = r.R, s = r.s, ha = b.handR, fo = b.foreR, i = ha * 3, f = fo * 3, B = X.bar, K = X.barK || 45, D = 2 * Math.sqrt(K) * 0.8, n = max(1, Math.ceil(dt / 0.012)); for (let q = 0; q < n; q++) { SP(st, 'baz', B[0], K, D, dt / n); SP(st, 'bel', B[1], K, D, dt / n); }
  let ex = p[f] - p[i], ey = p[f + 1] - p[i + 1], ez = p[f + 2] - p[i + 2], l = hyp(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l; const sy = sin(r.yaw), cy = cos(r.yaw); let el = st.bel;
  const dir = e => { const lx = sin(st.baz) * cos(e), lz = cos(st.baz) * cos(e); return [cy * lx + sy * lz, sin(e), cy * lz - sy * lx]; };
  { const d = dir(el), gy = r.gy(p[i] + d[0] * 3.6 * s, p[i + 2] + d[2] * 3.6 * s), h = (p[i + 1] - ey * 0.5 * s - gy) / s, e1 = asin(clamp((h - 0.05) / 3.398, -0.24, 1)) - 0.2407, e2 = asin(clamp((h - 0.06) / 4.45, -0.24, 1)); if (cos(el) > 0) el = max(el, -lerp(min(e1, e2), e2, X.dead || 0)); } // 鉤子最低只碰到地面

  const d = dir(el); untwist(r, fo, ha, d[0], d[1], d[2]); frame(ex, ey, ez, d[0], d[1], d[2], X.dead ? X.dead * 1.45 : 0); BM.redo(r, fo); BM.redo(r, ha, () => { for (let q = 0; q < 9; q++) R[ha * 9 + q] = Mz[q]; }); st.bd = d;
}
/* 直接把手腕擺到世界上的一點 (tx ty tz)，手肘朝 (px py pz) */
function armTo(r, b, sd, tx, ty, tz, px, py, pz) {
  const ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd]; r.rot(ar, 0, 0, 0); r.fk(ar); r.ik2(ar, fo, ha, tx, ty, tz, px, py, pz); BM.redo(r, fo);

}
/* 左手也握住火鉤的尾端（舉起來砸的時候） */
function twoHand(r, X, dt, b, w) {
  const p = r.p, R = r.R, s = r.s, d = r.st.bd, k = b.poker * 3, fo = b.foreL, ha = b.handL, f = fo * 3;
  let tx = p[k] - d[0] * 0.72 * s, ty = p[k + 1] - d[1] * 0.72 * s, tz = p[k + 2] - d[2] * 0.72 * s, ex = p[f] - tx, ey = p[f + 1] - ty, ez = p[f + 2] - tz, l = hyp(ex, ey, ez) || 1; frame(ex / l, ey / l, ez / l, d[0], d[1], d[2], 0); const off = [-0.14 * s, -0.5 * s, 0.15 * s], h = ha * 3;
  tx -= Mz[0] * off[0] + Mz[1] * off[1] + Mz[2] * off[2]; ty -= Mz[3] * off[0] + Mz[4] * off[1] + Mz[5] * off[2]; tz -= Mz[6] * off[0] + Mz[7] * off[1] + Mz[8] * off[2]; tx = lerp(p[h], tx, w); ty = lerp(p[h + 1], ty, w); tz = lerp(p[h + 2], tz, w); const m = Mz.slice(), c = cos(r.yaw), sn = sin(r.yaw), pl = [0.9, -0.35, 0.1];
  armTo(r, b, 'L', tx, ty, tz, c * pl[0] + sn * pl[2], pl[1], c * pl[2] - sn * pl[0]); untwist(r, fo, ha, d[0], d[1], d[2]); BM.redo(r, fo); if (w > 0.5) BM.redo(r, ha, () => { for (let q = 0; q < 9; q++) R[ha * 9 + q] = m[q]; });

}

/* 幾根骨頭繞著世界上一點轉（ax ay az 是軸） */
function swing(r, ids, px, py, pz, ax, ay, az, th) {
  const c = cos(th), s = sin(th), k = 1 - c, T = [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s, ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s, az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k], R = r.R, p = r.p;
  for (const i of ids) { const m = i * 9, q = i * 3, O = R.slice(m, m + 9), x = p[q] - px, y = p[q + 1] - py, z = p[q + 2] - pz; for (let a = 0; a < 3; a++) for (let e = 0; e < 3; e++) R[m + a * 3 + e] = T[a * 3] * O[e] + T[a * 3 + 1] * O[3 + e] + T[a * 3 + 2] * O[6 + e]; p[q] = px + T[0] * x + T[1] * y + T[2] * z; p[q + 1] = py + T[3] * x + T[4] * y + T[5] * z; p[q + 2] = pz + T[6] * x + T[7] * y + T[8] * z; }
}
/* 倒下：膝蓋先軟、屁股往後坐，腳留在地上，腿不夠長了腳跟才被拖著走；背後的圓鼓先著地、震一下、屁股再沉下去；腿往兩邊攤開、腳掌往外倒 */
const FT = 2.5;
function fallen(r, b) {
  const st = r.st, p = r.p, s = r.s, sy = sin(r.yaw), cy = cos(r.yaw), dT = st.deadT, th = Math.pow(sat(dT / FT), 2.2) * 1.5, tq = max(0, dT - FT), dn = (1.3 * sin(th) * (1 - smooth(0.5, 1.35, th)) + 0.5 * bump(0.03, 0.45, 0.8, 1.3, th)) * s, go = 0.9 * smooth(0.15, 1.2, th) * s, hop = tq > 0 ? 0.2 * Math.exp(-4.2 * tq) * Math.abs(sin(8.5 * tq)) * s : 0;
  for (let i = 0; i < r.nb; i++) { p[i * 3] += sy * go; p[i * 3 + 1] -= dn - hop; p[i * 3 + 2] += cy * go; }
  { const k = smooth(0.7, 1.5, th) * (0.8 + 0.2 * smooth(0, 0.35, tq)) - (tq > 0 ? 0.1 * Math.exp(-5 * tq) * sin(8.5 * tq) : 0), q = b.spine1 * 3, q2 = b.spine * 3; swing(r, [b.pelvis, b.spine], p[q], p[q + 1], p[q + 2], cy, 0, -sy, 0.34 * k); swing(r, [b.pelvis], p[q2], p[q2 + 1], p[q2 + 2], cy, 0, -sy, 0.3 * k); }
  for (const ft of r.feet) {
    r.inheritRaw(ft.th); const H = ft.th * 3, ax = p[H], ay = p[H + 1], az = p[H + 2]; let g = r.gy(ft.x, ft.z), dx = ft.x - ax, dz = ft.z - az, d = hyp(dx, dz) || 1e-3; const h = max(0.05, ay - g - ft.ah * s), M = 2.6 * s, R0 = Math.sqrt(max(0.04, M * M - h * h)); if (d > R0) { dx *= R0 / d; dz *= R0 / d; d = R0; }
    const up = smooth(0.35, 1.05, Math.atan2(d, h)), sp = up * (ft.sd > 0 ? 0.3 : 0.42) + 0.06 * up * smooth(0, 0.6, tq), cs = cos(sp * ft.sd), sn = sin(sp * ft.sd), ex0 = dx * cs + dz * sn, ez0 = dz * cs - dx * sn; dx = ex0; dz = ez0; // 兩腿往外張開
    const fx = ax + dx, fz = az + dz, out = (0.35 + 0.95 * up) * ft.sd, tl = up * (0.62 - 0.12 * smooth(0, 0.5, tq)), fy = r.gy(fx, fz) + (ft.ah + 0.05 * up) * s, ox = sy * cos(out) + cy * sin(out), oz = cy * cos(out) - sy * sin(out);
    r.ik2(ft.th, ft.ca, ft.ft, fx, fy, fz, sy * 0.4 + cy * ft.sd * (0.35 + 0.5 * up), 0.8, cy * 0.4 - sy * ft.sd * (0.35 + 0.5 * up)); const a = hyp(ft.toeO[1], ft.toeO[2]) * s, e = Math.atan2(ft.toeO[1], ft.toeO[2]) + tl, ex = fx + ox * cos(e) * a, ey = fy + sin(e) * a, ez = fz + oz * cos(e) * a; r.aimAt(ft.ft, ft.to, ex, ey, ez); r.inheritRaw(ft.to); r.aim(ft.to, ex + ox * cos(tl) * s, ey + sin(tl) * s, ez + oz * cos(tl) * s);
  }
  const w = smooth(0.55, 1.3, th); if (w > 0.001) for (const [sd, k, out, fw, hh] of [['L', 1, 3.1, 0.5, 0.42], ['R', -1, 2.95, -0.2, 0.42]]) { const S = b['arm' + sd] * 3, H = b['hand' + sd] * 3, x = p[S] + (cy * k * out + sy * fw) * s, z = p[S + 2] + (cy * fw - sy * k * out) * s, y = r.gy(x, z) + hh * s + hop * 0.6; armTo(r, b, sd, lerp(p[H], x, w), lerp(p[H + 1], y, w), lerp(p[H + 2], z, w), cy * k * 0.5 - sy * 0.4, 0.75, -sy * k * 0.5 - cy * 0.4); const hx = p[H] + (cy * k * 0.9 + sy * 0.4) * s, hz = p[H + 2] + (cy * 0.4 - sy * k * 0.9) * s; BM.redo(r, b['hand' + sd], i => r.aim(i, hx, r.gy(hx, hz) + (sd === 'L' ? 0.52 : 0.44) * s, hz, w)); BM.redo(r, b['grip' + sd], i => { if (sd === 'L') { r.rot(i, 0, lerp(0.5, -0.12, w), 0); r.fk(i); } }); }
}
/* 手鬆開，火鉤掉到地上：桿尾先碰地、彈一下、鉤子往旁邊倒平 */
function dropBar(r, b) {
  const st = r.st, p = r.p, s = r.s, k = b.poker, t0 = 0.95; if (st.deadT < t0) return false; if (!st.rod) st.rod = { x: p[k * 3], y: p[k * 3 + 1], z: p[k * 3 + 2], el: asin(clamp(st.bd[1], -1, 1)), az: Math.atan2(st.bd[0], st.bd[2]) };
  const D = st.rod, t = st.deadT - t0, g = r.gy(D.x, D.z), h = max(0.01, D.y - g - 0.1 * s), tl = Math.sqrt(2 * h / 8.5), u = min(1, t / tl), q = max(0, t - tl), bo = q > 0 ? Math.exp(-5.5 * q) * Math.abs(sin(10 * q)) : 0, y = g + 0.1 * s + h * (1 - u * u) + bo * 0.12 * s, sd = sin(r.yaw), cd = cos(r.yaw), dr = 0.9 * smooth(0, 0.8, t) * s, x = D.x - cd * dr, z = D.z + sd * dr, az = D.az - 0.12 * smooth(0, 1, t / 0.9);
  /* 兩頭都不插進地裡 */
  const e1 = lerp(D.el, 0, u * u) - bo * 0.035, G = (dd, e) => r.gy(x + sin(az) * cos(e) * dd * s, z + cos(az) * cos(e) * dd * s), lo = asin(clamp((G(4.4, e1) + 0.06 * s - y) / (4.4 * s), -1, 1)), hi = asin(clamp((y - 0.08 * s - G(-1.6, e1)) / (1.7 * s), -1, 1)), el = clamp(e1, lo, max(lo, hi)), ro = 1.5 * smooth(0, 1, t / (tl + 0.12));
  frame(0, 1, 0, sin(az) * cos(el), sin(el), cos(az) * cos(el), ro); for (let i = 0; i < 9; i++) r.R[k * 9 + i] = Mz[i]; p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z; const w = smooth(0, 0.25, t); BM.redo(r, b.gripR, i => { r.rot(i, 0, 0, -0.95 * w); r.fk(i); }); return true;
}

BM.reg('furnace', {
  ctl: BM.giant({
    hip: 3.15, f: v => 0.21 + 0.115 * v, duty: 0.64, lift: 0.5, sway: 0.42, bob: 0.24, lean: 0.09, leanV: 1.4, hunch: 0.1, vmax: 5, fallT: 2.5, fallSide: -1, back: -1.72, front: 1.85, kneeOut: 0.28, breath: 0.95, headK: 14, headD: 6, neckY: 0.9, reactK: 0.7,
    arm: { yaw: 0.05, pit: 0.06, out: 0.13, el: -0.36, swing: 0.36, hand: 0.1, grip: 0.3, sh: 0.05 }, armR: { pit: 0.1, out: 0.16, el: -0.5, swing: 0.2, grip: 0 },
    init(r) { Object.assign(r.st, { baz: -0.1, bel: -0.5, door: 0.03, bd: [0, 0, 1] }); },
    idle(r, X, dt) {
      const st = r.st, w = smooth(0.1, 0.8, X.v), t = st.t, ph = st.ph * 2 * PI, q = (st.ph * 2) % 1; X.gripR = 0;
      /* 走路：腳踩下去那一刻整個人往下沉再頂起來、倒向踩地的那隻腳、肩膀跟腳反方向轉、頭慢半拍點一下；火鉤慢半拍跟著晃 */
      X.crouch += (0.1 + 0.15 * min(X.v, 2.4) + 0.17 * bump(0, 0.16, 0.2, 0.6, q)) * w; X.rol += -0.055 * sin(ph - 0.35) * w; X.twist += 0.2 * cos(ph) * w; X.lean += 0.05 * bump(0, 0.2, 0.25, 0.7, q) * w; X.chest += 0.05 * sin(2 * ph - 0.9) * w; X.jaw += 0.12 * bump(0, 0.1, 0.12, 0.5, q) * w;
      X.bar = [-0.14 - 0.2 * sin(ph - 1.0) * w, lerp(-0.72, -0.42, w) + 0.1 * sin(2 * ph - 1.4) * w]; X.barK = lerp(45, 26, w); X.side += 0.16 * sin(t * 0.45) * (1 - w); X.rol += -0.015 * sin(t * 0.45) * (1 - w);
      X.door = 0.03 + 0.035 * max(0, sin(t * 1.15)) * (1 + 0.6 * sin(t * 9)); X.chest += 0.03 * sin(t * 0.95); // 爐火一呼一吸，爐門跟著抖
    },
    act(r, A, X) {
      const u = A.u, t = A.t, K = KF[A.k]; if (A.k === 'stagger') { /* 踉蹌：先被頂得往後仰、兩手甩開，再往前栽、膝蓋一沉撐住 */ const k = bump(0, 0.18, 0.38, 0.7, u), f = bump(0.42, 0.66, 0.74, 1, u), sd = A.side || 1; X.lean += (-0.3 * k + 0.2 * f) * (A.back || 1); X.chest += -0.16 * k + 0.1 * f; X.rol += sd * (0.12 * k - 0.05 * f); X.twist += sd * 0.22 * k; X.side -= sd * 0.25 * k; X.fwd += -0.4 * k + 0.12 * f; X.crouch += 0.3 * k + 0.55 * f; X.jaw = max(X.jaw, 0.8 * k); X.headP = [-sd * 0.3 * k, -0.5 * k + 0.35 * f, max(k, f)]; X.bar = [-0.5 * k - 0.12, -0.45 + 0.25 * k]; X.barK = 60; X.door = 0.05 + 0.3 * k; X.gripL = 0.3 - 0.4 * k; hand(r, X, 'L', [3.9, 5.9 - 2.2 * f, 0.9 + 0.7 * f, max(k, f * 0.8)], [0.8, -0.6, -0.2]); hand(r, X, 'R', [-3.9, 4.9 - 1.0 * f, 0.7 + 0.7 * f, max(k, f * 0.8)], [-0.8, -0.6, -0.2]); return; }
      if (!K) return; body(X, key(u, K.B)); if (K.L) hand(r, X, 'L', key(u, K.L), A.k === 'coal' ? [0.9, -0.3, 0.9 * bump(0.12, 0.2, 0.4, 0.48, u) - 0.1] : [0.9, -0.5, -0.1]); if (K.R) hand(r, X, 'R', key(u, K.R), [-0.8, -0.6, -0.2]); X.bar = key(u, K.bar); X.barK = lerp(90, 900, smooth(0.05, 0.2, u));
      if (A.k === 'fire') {
        const blow = bump(0.225, 0.27, 0.8, 0.86, u), q = r.at('door', [0.62, 4.72, 1.92], Q1), w = bump(0.02, 0.06, 0.15, 0.19, u); if (w > 0.01) { X.pointL = { x: q.x, y: q.y, z: q.z, w }; X.gripL = 0.9 * w + 0.2; }
        X.door = 1.12 * smooth(0.105, 0.16, u) - 1.1 * smooth(0.885, 0.925, u); { const p1 = sin(t * 5.1), sw = SWEEP(t); X.twist += sw * 1.65 * blow; X.lean += (-0.05 + 0.07 * p1) * blow; X.chest += (0.05 * sin(t * 5.1 + 0.8) + 0.012 * sin(t * 31)) * blow; X.crouch += (0.05 + 0.1 * sin(t * 5.1 + 1.6)) * blow; X.fwd += (-0.22 + 0.13 * p1 + 0.022 * sin(t * 27)) * blow; X.rol += (sin(t * 33) * 0.01 - sw * 0.25) * blow; X.side += sw * 0.7 * blow; if (X.armL) { X.armL.y += (0.25 * sin(t * 5.1 + 2.2) + 0.03 * sin(t * 29)) * blow; X.armL.z += 0.15 * p1 * blow; } } X.jaw = max(X.jaw, 0.85 * blow); X.headP = [0.06 * sin(t * 5) * blow, -0.3, 0.75 * blow]; X.vent = blow; if (blow > 0.01) { X.handL = [0, 0.1 - 0.5 * blow, 0.35 * blow]; X.gripL = lerp(X.gripL === null || X.gripL === undefined ? 0.4 : X.gripL, -0.15 + 0.06 * sin(t * 21), blow); }
      } else if (A.k === 'coal') {
        const w = bump(0.03, 0.07, 0.15, 0.2, u), q = r.at(w > 0.01 ? 'door' : 'spine1', w > 0.01 ? [0.62, 4.72, 1.92] : [-0.08, 4.5, 0.9], Q1), w2 = bump(0.2, 0.27, 0.36, 0.42, u); if (w > 0.01) X.pointL = { x: q.x, y: q.y, z: q.z, w }; else if (w2 > 0.01) X.pointL = { x: q.x, y: q.y, z: q.z, w: w2 };
        X.gripL = u < 0.2 ? 0.3 + 0.7 * w : u < 0.36 ? 0.35 + 0.35 * smooth(0.3, 0.36, u) : u < 0.655 ? 0.7 : lerp(0.05, 0.3, smooth(0.7, 0.95, u)); X.door = 0.98 * smooth(0.105, 0.155, u) - 0.95 * smooth(0.76, 0.84, u); if (u > 0.28 && u < 0.37) { X.rol += sin(t * 19) * 0.012; X.armL.x += sin(t * 17) * 0.06; X.armL.y += sin(t * 23) * 0.05; } X.coal = u < 0.652 ? smooth(0.29, 0.33, u) : 0; X.jaw = max(X.jaw, 0.6 * bump(0.58, 0.66, 0.74, 0.86, u)); X.vent = 0.4 * bump(0.12, 0.16, 0.74, 0.82, u);
      } else if (A.k === 'slam') { X.two = bump(0.25, 0.34, 0.66, 0.71, u); X.gripL = 0.25 + 0.95 * X.two; X.jaw = max(X.jaw, 0.8 * bump(0.4, 0.5, 0.6, 0.75, u)); X.headP = [0, -0.2, 0.5 * bump(0.25, 0.4, 0.48, 0.55, u)];
      } else if (A.k === 'rake') { X.jaw = max(X.jaw, 0.7 * bump(0.44, 0.52, 0.64, 0.8, u)); X.side += key(u, [[0, 0, 0], [0.42, 0, -0.32], [0.62, 0, 0.3], [1, 0, 0]])[0];
      } else if (A.k === 'steam') { const h = bump(0.05, 0.3, 0.44, 0.5, u), o = bump(0.47, 0.53, 0.72, 0.86, u); X.rol += sin(t * 37) * 0.014 * h; X.crouch += 0.03 * sin(t * 29) * h; X.headP = [0, lerp(0.45, -0.45, smooth(0.46, 0.53, u)), max(h, o)]; X.jaw = max(X.jaw, o); X.gripL = 0.3 + 0.7 * h - 0.45 * o; X.handL = [0, 0.1 - 0.45 * o, 0.3 * o]; X.door = 0.05 + 0.12 * h * (0.5 + 0.5 * sin(t * 24)) + 0.2 * o * (0.5 + 0.5 * sin(t * 16)); X.vent = 0.5 * o; }
    },
    extra(r, X, dt, chain, b) { const st = r.st, n = max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n; i++) { SP(st, 'door', X.door || 0, 150, 13, dt / n); if (st.door < 0) { st.door = 0; st.doorV = -(st.doorV || 0) * 0.35; } if (st.door > 1.47) { st.door = 1.47; st.doorV = -(st.doorV || 0) * 0.3; } } r.loc[b.door * 3] = -st.door * 2.05; r.sc[b.coal] = max(0.001, X.coal || 0); { const P0 = st.dead ? 0 : X.lean + X.chest + X.pit, R0 = st.dead ? 0 : X.rol + X.sw * 0.035, hit = !st.dead && r.landed.length ? 0.3 : 0; if (st.skP === undefined) { st.skP = P0; st.skR = R0; } st.skPV = (st.skPV || 0) + hit; for (let i = 0; i < n; i++) { SP(st, 'skP', P0, 70, 4.5, dt / n); SP(st, 'skR', R0, 70, 4.5, dt / n); } const lp = clamp((st.skP - P0) * 0.55, -0.1, 0.1), lr = clamp((st.skR - R0) * 0.7, -0.1, 0.1); for (const [k, m] of [['stackL', 1], ['stackR', 1.35]]) { r.loc[b[k] * 3 + 1] = lp * m + (st.dead ? 0.1 * smooth(2.2, 2.55, st.deadT) : 0); r.loc[b[k] * 3 + 2] = lr * m; } } /* 煙囪接在肉上，慢半拍才跟著晃 */ for (const T of st.ropes) chain[T.ids[0]] = () => { for (const i of T.ids) r.done[i] = 1; }; },
    late(r, X, dt, b) {
      if (r.st.dead) { X.bar = [r.st.baz, r.st.bel]; X.barK = 30; if (r.st.deadT < 0.95) { fallen(r, b); holdBar(r, X, dt, b); } else { if (!r.st.rod) { fallen(r, b); holdBar(r, X, dt, b); } else fallen(r, b); dropBar(r, b); } } else { if (!X.bar) X.bar = [-0.1, -0.5]; holdBar(r, X, dt, b); }
      if (X.two > 0.01) twoHand(r, X, dt, b, smooth(0.15, 0.9, X.two)); else if (X.pointL) { const T = X.pointL; BM.redo(r, b.handL, i => r.aim(i, T.x, T.y, T.z, T.w)); }
      if (X.coal > 0.01) BM.redo(r, b.gripL, i => { r.rot(i, 0, 0.1, -0.8 * X.coal); r.fk(i); }); // 手指包住煤塊
      for (const T of r.st.ropes) BM.rope(r, T, dt); // 鐵鍊等手的位置全部擺好才算
    },
    /* 頭往旁邊倒、最後一口氣吐完肚子塌下去、爐火一明一暗慢慢熄掉（st.emK 是看模型的工具用的） */
    dead(r, X, e, t) { X.door = 1.47 * smooth(0.42, 0.75, e) - 0.22 * smooth(3.2, 5, t); X.jaw = 0.55 * e - 0.2 * smooth(3, 5.2, t); X.chest = -0.12 * smooth(0.6, 1, e) - 0.04 * smooth(2.5, 3.6, t); X.headP = [r.st.fallS * (0.25 * e + 0.5 * smooth(2.7, 4.6, t)), -0.35 * e]; r.st.emK = lerp(1.15, 0.07, smooth(0.5, 4.6, t)) * (1 - 0.18 * (1 - smooth(3, 6, t)) * (0.5 + 0.5 * sin(t * 5.3) * sin(t * 3.1))); const m = r.mat && r.mat.userData.u; if (m) m.uEmK.value = r.st.emK; if (r.inst) r.inst.glowK = 1 - smooth(0.6, 5, t); }
  }),
  sh: [['footL', 0.95, 0.62], ['footR', 0.95, 0.62], ['pelvis', 2.3, 0.34, [0, 0.9, 0.1], 0.9]],
  light: [['spine1', 0xff6a22, 5.5, 0.5, [0, 3.2, 3.2]]]
});
BM.furnace = { HOOK, TIP };

/* ================= 後半：招式、特效、聲音 ================= */
const BS = G.beasts; if (!BS || !BS.add || !BS.api) return;
const { X, P, R, fwd, snd, VF, low, area, hurtNpc, hitPlayer, tip1 } = BS.api, E = G.ent, M1 = {};
const isOpen = u => (u.rig.st.door || 0) > 0.35;
/* 蒸汽：一條往外噴的白氣 */
const jet = (V, x, y, z, dx, dy, dz, v, s, a) => V.puff('smoke', { x, y, z, vx: dx * v + R(-0.5, 0.5), vy: dy * v + R(-0.2, 0.6), vz: dz * v + R(-0.5, 0.5), life: R(0.5, 1.0) * (0.7 + s * 0.4), s0: 0.14 * s, s1: R(0.9, 1.5) * s, a0: a || 0.34, a1: 0, fadeIn: 0.05, drag: 2.2, buoy: 0.8, vr: R(-1, 1), c0: 0xd6d8d6, c1: 0xa8aaa8 });
/* 冒蒸汽的地方：兩邊的蒸汽管、安全閥、後面的管子（站好時的座標，都跟著 spine1／spine2） */
const VENT = [['spine1', [1.25, 5.35, 1.35], [0.7, 0.15, 0.7]], ['spine1', [-1.25, 5.3, 1.35], [-0.7, 0.15, 0.7]], ['spine1', [1.35, 4.0, 1.1], [0.9, -0.1, 0.4]], ['spine1', [-1.35, 4.05, 1.1], [-0.9, -0.1, 0.4]], ['spine2', [0.95, 6.6, 1.0], [0.5, 0.6, 0.6]], ['spine2', [-0.95, 6.6, 1.0], [-0.5, 0.6, 0.6]], ['spine1', [0.9, 5.2, -1.4], [0.5, 0.2, -0.85]], ['spine1', [-0.9, 5.2, -1.4], [-0.5, 0.2, -0.85]]];
function vent(n, u, V, i, v, s, a) { const q = VENT[i], r = u.rig, p = r.at(q[0], q[1], M1), c = Math.cos(n.yaw), k = Math.sin(n.yaw), d = q[2]; jet(V, p.x, p.y, p.z, c * d[0] + k * d[2], d[1], c * d[2] - k * d[0], v, s, a); }

/* 開門、關門的聲音 */
function doors(n, a, A, u0, u1) { if (!a.d1 && A.u > u0) { a.d1 = 1; snd('furnace_door', n, { v: 1, must: true, far: 60 }); } if (!a.d2 && A.u > u1) { a.d2 = 1; snd('furnace_door', n, { v: 0.85, r: 1.12, far: 60 }); } }
/* 噴火：從打開的爐門往前往下噴，到地上再往前滾；燒得到的範圍跟看得到的一樣遠 */
function fireTick(n, u, a, A, dt) {
  const r = u.rig, V = VF(), blow = smooth(0.225, 0.255, A.u) * (1 - smooth(0.8, 0.85, A.u)); if (blow < 0.1) return 0; const m = r.at('spine1', [0, 4.72, 1.75], M1), F = fwd(n), w = SWEEP(A.t), dx = F.x * cos(w) + F.z * sin(w), dz = F.z * cos(w) - F.x * sin(w), o = a.aim, D = o ? clamp(hyp(o.x - m.x, o.z - m.z), 5.5, 10) : 8, gy = X.surf(m.x + dx * D, m.z + dz * D), dy = clamp((gy + 0.9 - m.y) / D, -0.62, -0.25), hl = 1 / hyp(1, dy);
  if (!a.fireS) { a.fireS = true; snd('fire', n, { v: 1, r: 0.72, must: true, far: 70 }); G.shake = max(G.shake, 0.25 * sat(1 - u.dP / 26)); BS.stats.fire++; }
  if (V && V.puff && u.dP < 80) {
    a.fA = (a.fA || 0) + dt * (low() ? 62 : 120) * blow; for (; a.fA >= 1; a.fA--) { const s = R(13, 19), sp = R(-0.17, 0.17), sq = R(-0.1, 0.1), t = R(-0.35, 1.2), fl = Math.random() < 0.2; V.puff(fl ? 'flare' : 'fire', { x: m.x + dx * t * hl + dz * R(-0.3, 0.3), y: m.y + dy * t * hl + R(-0.3, 0.3), z: m.z + dz * t * hl - dx * R(-0.3, 0.3), vx: (dx + sp * dz) * s * hl, vy: (dy + sq) * s * hl, vz: (dz - sp * dx) * s * hl, life: R(0.62, 0.95), s0: fl ? 1.1 : 0.85, s1: fl ? R(1.8, 2.6) : R(1.4, 2.5), a0: fl ? 0.24 : 0.42, a1: 0, fadeIn: 0.015, mid: 0.4, drag: 0.8, buoy: 0.9, vr: R(-2, 2), c0: fl ? 0xffb058 : 0xffc068, c1: fl ? 0xe8500f : 0xf56412, c2: 0x6a1806 }); }
    if (Math.random() < dt * 40 * blow) { const t = R(-1, 1), g = D * R(0.75, 1.15); V.puff('fire', { x: m.x + dx * g + dz * t * 1.6, y: gy + R(0.2, 0.7), z: m.z + dz * g - dx * t * 1.6, vx: dx * R(2, 6) + dz * t * 4, vy: R(0.6, 2.4), vz: dz * R(2, 6) - dx * t * 4, life: R(0.5, 0.9), s0: 0.6, s1: R(1.6, 2.6), a0: 0.45, a1: 0, fadeIn: 0.06, mid: 0.4, drag: 1.4, buoy: 1.6, vr: R(-2, 2), c0: 0xffc878, c1: 0xf0641a, c2: 0x5a1606 }); } // 噴到地上往兩邊滾
    if (Math.random() < dt * 14) V.puff('smoke', { x: m.x + dx * D * 0.8, y: gy + R(1.5, 3), z: m.z + dz * D * 0.8, vx: dx * 2, vy: R(1.5, 3), vz: dz * 2, life: R(1, 1.7), s0: 0.8, s1: 2.4, a0: 0.15, a1: 0, c0: 0x57504a, c1: 0x6a645e });
    if (Math.random() < dt * 40) { const g = R(2, D); V.puff('ember', { x: m.x + dx * g, y: lerp(m.y, gy + 0.6, g / D) + R(-0.6, 0.6), z: m.z + dz * g, vx: dx * R(1, 5) + R(-1.5, 1.5), vy: R(1, 4), vz: dz * R(1, 5) + R(-1.5, 1.5), life: R(0.7, 1.6), s0: 0.06, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 }); }
  }
  if ((a.fH = (a.fH || 0.3) - dt) <= 0 && (a.nH = (a.nH || 0) + 1) <= (low() ? 2 : 4)) { a.fH = 0.6; const g = [6, 8.5, 5, 10][a.nH - 1], t = [0.6, -1.1, -0.5, 0.9][a.nH - 1]; BS.hazard({ x: n.x + dx * g + dz * t, z: n.z + dz * g - dx * t, r: 1.35, life: R(5, 7), dps: 6, kind: 'fire', n, msg: '地上在燒，快離開！' }); }
  if ((a.fT = (a.fT || 0) - dt) > 0) return 0; a.fT = 0.15; const cone = { x: dx, z: dz, k: 0.955, h: 3.4 };
  area(n, n.x, n.z, 11, (q, d) => { if (d < 1.4) return; hurtNpc(n, q, 14, dx, dz, 'fire'); X.flee(q, n); }, d => { if (d < 1.4) return; hitPlayer(n, 1.3, dx, dz, 0); tip1('fnburn', '被爐火燒到了！往旁邊跑', 1.8); }, v => { E.damageVeh(v, 11, false); }, cone); return 0;
}
/* 從爐子裡掏出來的煤塊：先拿在手上，出手那一格才丟 */
function coalTick(n, u, a, A, dt) {
  if (A.u > 0.3 && A.u < 0.65 && !a.done) glowBits(u.rig.pt('coal', M1), dt, 0.8); // 手上那一塊是模型自己的（骨頭 coal）
  return 0;
}
function glowBits(q, dt, k) { const V = VF(); if (!V || !V.puff) return; if (Math.random() < dt * 26 * k) V.puff('fire', { x: q.x + R(-0.25, 0.25), y: q.y + R(0, 0.3), z: q.z + R(-0.25, 0.25), vx: R(-0.4, 0.4), vy: R(1, 2.2), vz: R(-0.4, 0.4), life: R(0.35, 0.6), s0: 0.3, s1: 0.75, a0: 0.4, a1: 0, mid: 0.4, buoy: 1.2, c0: 0xffd088, c1: 0xf0701c, c2: 0x5a1606 }); if (Math.random() < dt * 22 * k) V.puff('ember', { x: q.x, y: q.y, z: q.z, vx: R(-1, 1), vy: R(0.5, 2.5), vz: R(-1, 1), life: R(0.6, 1.2), s0: 0.05, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 }); if (Math.random() < dt * 9 * k) V.puff('smoke', { x: q.x, y: q.y + 0.4, z: q.z, vx: 0, vy: 1.4, vz: 0, life: 0.9, s0: 0.25, s1: 0.8, a0: 0.16, a1: 0, c0: 0x57504a, c1: 0x6a645e }); }
function throwCoal(n, u, a) {
  a.done = true; const q = u.rig.pt('coal', M1), o0 = BM.prop(u.inst.def, { emK: 1.2 }); if (!o0) return; o0.position.set(q.x, q.y, q.z); o0.rotation.set(0.4, 0.3, 0.2); G.scene.add(o0); a.obj = o0; const p = a.obj.position, t = a.aim || { x: n.x + fwd(n).x * 15, z: n.z + fwd(n).z * 15 }, obj = a.obj; a.obj = null; snd('fire', n, { v: 0.5, r: 1.4, far: 50 }); Sfx.swing && Sfx.swing();
  BS.toss(n, { obj, x: p.x, y: p.y, z: p.z, to: { x: t.x, z: t.z }, v: 17, g: 12, spin: [6, 1.5, 1], r: 0.75, dmg: 18, pw: 0.6, rad: 3, rest: 0.34, stay: 7, msg: '被燒紅的煤塊砸到了！', trail: (s, dt) => glowBits(s, dt, 2.2), hit: (s, k, x, y, z) => { BS.hazard({ x, z, r: 1.7, life: 7, dps: 9, kind: 'fire', n, msg: '地上在燒，快離開！' }); const V = VF(); if (V && V.puff) for (let i = 0; i < (low() ? 10 : 24); i++) { const b = R(0, 6.28), v = R(2, 7); V.puff('ember', { x, y: y + 0.3, z, vx: cos(b) * v, vy: R(2, 7), vz: sin(b) * v, life: R(0.6, 1.4), s0: 0.08, s1: 0.03, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010, grav: 9, ground: true }); } } });
}
/* 全身噴蒸汽：把旁邊的人推開 */
function burst(n, u) {
  const V = VF(); snd('furnace_steam', n, { v: 1, must: true, far: 70 }); G.shake = max(G.shake, 0.45 * sat(1 - u.dP / 24)); if (V && V.puff && u.dP < 80) for (let i = 0; i < (low() ? 26 : 64); i++) { const b = i / 64 * 6.28 * (low() ? 2.46 : 1), y = R(0.4, 5.5), v = R(7, 13); jet(V, n.x + cos(b) * 1.8, n.y + y, n.z + sin(b) * 1.8, cos(b), R(-0.12, 0.1), sin(b), v, R(1.6, 2.4), 0.3); }
  area(n, n.x, n.z, 6, (o, d) => { const dx = (o.x - n.x) / (d || 1), dz = (o.z - n.z) / (d || 1); X.fling(o, dx, dz, R(7, 10), R(3, 5), 26, n); }, d => { const p = P(), dx = (p.x - n.x) / (d || 1), dz = (p.z - n.z) / (d || 1); hitPlayer(n, 10, dx, dz, 12, '被蒸汽噴開了！'); }, (c, d) => { X.shoveCar(c, (c.x - n.x) / (d || 1), (c.z - n.z) / (d || 1), 5, 30); });
}
const gen = G.undeadSnd && G.undeadSnd.gen, OO = [[330, 90, 1], [760, 130, 0.7], [2100, 260, 0.25]];
BS.add({
  id: 'furnace', name: '鍋爐巨人', cls: 'giant', hp: 7000, rad: 1.75, run: 2.1, walk: 1.25, turn: 0.62, scare: 60, drop: [2800, 5400], hold: 4.5, fall: [7, 1.9], stag: 420, stagCd: 9,
  warn: ['鍋爐巨人！', '等牠打開肚子上的爐門，往火裡面打'],
  s: { hurt: ['furnace_hurt', 1, 0.8], die: ['furnace_die', 1, 1], warn: ['furnace_roar', 1, 0.5], groan: [['furnace_breath', 1], ['furnace_breath', 0.85], ['bgrunt', 0.6]] },
  snd: gen && {
    hurt: () => gen.mix([gen.vox(0.9, { f: [[0, 78], [0.25, 104], [1, 52]], F: OO, n: 0.8, r: 0.6, rf: 26, j: 0.07, e: [[0, 0], [0.08, 1], [0.5, 0.7], [1, 0]], d: 3, low: 0.9 }), 1], [gen.clicks(0.8, 3, { lo: 380, hi: 900, len: 0.09, at: k => k * 0.16 }), 0.4]),
    die: () => gen.mix([gen.vox(4.2, { f: [[0, 92], [0.15, 118], [0.6, 60], [1, 30]], F: OO, n: 1, r: 0.7, rf: 19, j: 0.06, e: [[0, 0], [0.06, 1], [0.5, 0.75], [1, 0]], d: 4, low: 1 }), 1], [gen.hiss(4.4, { bp: [[0, 3000], [0.4, 1800], [1, 500]], w: 1400, e: [[0, 0], [0.2, 0.5], [0.5, 1], [1, 0]] }), 0.55, 0.4], [gen.clicks(2, 9, { lo: 160, hi: 620, len: 0.12 }), 0.5, 1.8]),
    roar: () => gen.mix([gen.vox(3, { f: [[0, 48], [0.2, 84], [0.6, 72], [1, 36]], F: OO, n: 1.2, r: 0.85, rf: 22, j: 0.06, e: [[0, 0], [0.12, 0.9], [0.4, 1], [0.8, 0.8], [1, 0]], d: 5, low: 1 }), 1], [gen.hiss(2.8, { bp: [[0, 300], [0.3, 900], [1, 260]], w: 500, e: [[0, 0], [0.2, 0.8], [0.6, 1], [1, 0]], grain: 0.5 }), 0.7, 0.1]),
    breath: () => gen.mix([gen.hiss(2.6, { bp: [[0, 240], [0.35, 620], [0.5, 220], [1, 160]], w: 260, e: [[0, 0], [0.25, 0.7], [0.42, 0.1], [0.62, 1], [1, 0]], grain: 0.4 }), 1], [gen.vox(1.2, { f: 40, F: OO, n: 0.8, r: 0.9, rf: 10, j: 0.08, e: [[0, 0], [0.4, 1], [1, 0]], low: 1 }), 0.55, 1.1]),
    door: () => gen.mix([gen.vox(0.55, { f: [[0, 240], [0.5, 390], [1, 330]], F: [[900, 160, 1], [2200, 260, 0.7], [3400, 400, 0.4]], n: 0.15, r: 0.45, rf: 44, j: 0.03, e: [[0, 0], [0.2, 0.7], [0.8, 0.9], [1, 0]], d: 2 }), 0.5], [gen.clicks(1.3, 6, { lo: 170, hi: 760, len: 0.16, at: k => 0.38 + k * 0.05 }), 1]),
    steam: () => gen.hiss(2.4, { bp: [[0, 2600], [0.08, 5200], [0.4, 4200], [1, 2200]], w: 2600, e: [[0, 0], [0.03, 1], [0.45, 0.75], [1, 0]] })
  },
  pm: { weak: 2.6, iron: 1, head: 1.35, torso: 0.7 },
  /* 爐門打開時打進去才是弱點；鐵皮幾乎打不動 */
  onHit(n, u, part) { if (part === 'weak') { if (isOpen(u)) { u.vHit = G.t; return 1; } tip1('fnshut', '爐門關著，打不進去。等牠自己打開！', 3); return 0.09; } if (part === 'iron') return 0.25; return 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { const V = VF(); if (part === 'iron' || (part === 'weak' && !isOpen(u))) return BS.hitMetal(n, x, y, z, dx, dz); if (part === 'weak') { if (V && V.puff) for (let i = 0; i < (low() ? 5 : 12); i++) V.puff('ember', { x, y, z, vx: -dx * R(1, 6) + R(-2, 2), vy: R(0, 4), vz: -dz * R(1, 6) + R(-2, 2), life: R(0.5, 1.2), s0: 0.09, s1: 0.03, a0: 1, a1: 0, c0: 0xffd070, c1: 0xff4a10, grav: 7, ground: true }); return; } BS.gush(n, x, y, z, dx, dz, dmg); },
  noHole: part => part === 'iron' || part === 'weak',
  attacks: [
    { k: 'fire', dur: 4.8, min: 3, max: 10, face: 0.4, cd: [2, 3.2], own: [8, 13], first: [1, 4], w: 1.6, lock: 0.12, turn: [0.12, 1.1], los: true, start(n, u) { snd('furnace_roar', n, { v: 0.7, r: 1.15, far: 70 }); }, tick(n, u, a, A, dt) { doors(n, a, A, 0.115, 0.9); return fireTick(n, u, a, A, dt); }, tip: '爐門打開了！往旁邊閃，再往爐子裡面打' },
    { k: 'coal', dur: 3.4, min: 9, max: 34, face: 0.6, cd: [1.6, 3], own: [6, 10], first: [1, 4], lock: 0.56, turn: [0.56, 0.9], los: true, hits: [[0.655, throwCoal]], tick(n, u, a, A, dt) { doors(n, a, A, 0.115, 0.8); return coalTick(n, u, a, A, dt); }, end(n, u, a) { if (a.obj) { G.scene.remove(a.obj); if (a.obj.userData.free) a.obj.userData.free(); a.obj = null; } }, tip: '牠在掏燒紅的煤塊，準備躲開！' },
    { k: 'slam', dur: 2.7, min: 4.2, max: 10, face: 0.45, cd: [1.6, 3], own: [4, 8], first: [0, 2], lock: 0.19, turn: [0.19, 1.6], start(n) { snd('bgrunt', n, { v: 0.9, r: 0.6, far: 60 }); }, hits: [[0.555, (n, u) => { const q = u.rig.at('poker', HOOK, M1); BS.smash(n, q.x, q.z, 3.1, 1.5, '被火鉤砸到了！', { snd: ['crack', 0.6, 0.9] }); sparks(q, 26); }]], tip: '牠舉起火鉤要砸下來了，往旁邊跑！' },
    { k: 'rake', dur: 2.75, min: 0, max: 6.9, face: 0.9, cd: [1.6, 3], own: [4, 7], first: [0, 2], lock: 0.2, turn: [0.2, 1.1], start(n) { snd('bgrunt', n, { v: 0.8, r: 0.7, far: 50 }); }, hits: [[0.545, n => BS.sweep(n, 6.7, -1, 24, 11, '被火鉤掃到了！', 1.3, 3.4)]], tick(n, u, a, A, dt) { if (A.u > 0.46 && A.u < 0.66) sparks(u.rig.at('poker', TIP, M1), 60 * dt, 1); return 0; }, tip: '牠把火鉤拉到後面，要橫掃了，快往後退！' },
    { k: 'steam', dur: 2.4, min: 0, max: 5, face: 3.2, cd: [1.4, 2.4], own: [7, 11], first: [2, 5], w: 2.4, lock: 0.1, turn: [0, 0], veh: true, start(n) { snd('furnace_breath', n, { v: 1, r: 1.3, far: 50 }); }, hits: [[0.5, (n, u) => burst(n, u)]], tick(n, u, a, A, dt) { const V = VF(); if (!V || !V.puff || u.dP > 70) return 0; const h = A.u < 0.5 ? smooth(0.08, 0.45, A.u) * 0.7 : A.u < 0.74 ? 1.6 : 0; a.sA = (a.sA || 0) + dt * h * (low() ? 26 : 56); for (; a.sA >= 1; a.sA--) vent(n, u, V, Math.random() * 8 | 0, A.u < 0.5 ? R(3, 5) : R(8, 12), A.u < 0.5 ? 0.6 : 1.5, 0.32); return 0; }, tip: '牠在憋氣！快離開牠身邊' }
  ],
  onMake(n, u) { u.rig.mat = u.inst.mat; u.rig.inst = u.inst; },
  onDie(n, u) { // 爐火慢慢熄掉：漏蒸汽、冒煙、火星越來越少（不爆炸、不傷人）
    snd('furnace_steam', n, { v: 0.8, r: 0.6, far: 60 }); const r = u.rig; BS.hazard({ x: n.x, z: n.z, r: 0.01, life: 9, dps: 0, car: 0, fx(h, dt, q, V) {
      if (n.removed) { h.t = h.life; return; } const k = 1 - h.t / h.life, go = v => Math.random() < dt * v * q; if (go(30 * k)) vent(n, u, V, Math.random() * 8 | 0, R(3, 7) * k + 1, 0.9, 0.26 * k + 0.06); if (go(16 * k * k)) { const p = r.at('spine1', [R(-0.3, 0.3), 4.72 + R(-0.3, 0.3), 1.6], M1); V.puff('fire', { x: p.x, y: p.y, z: p.z, vx: R(-0.4, 0.4), vy: R(0.8, 2), vz: R(-0.4, 0.4), life: R(0.3, 0.6), s0: 0.3, s1: 0.8, a0: 0.4 * k, a1: 0, mid: 0.4, buoy: 1.2, c0: 0xffd088, c1: 0xf0701c, c2: 0x5a1606 }); }
      if (go(20 * k)) { const p = r.at('spine1', [R(-0.4, 0.4), 4.72 + R(-0.4, 0.4), 1.6], M1); V.puff('ember', { x: p.x, y: p.y, z: p.z, vx: R(-1, 1), vy: R(1, 3.5), vz: R(-1, 1), life: R(0.8, 1.8), s0: 0.05, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 }); } if (go(9 * k + 3)) { const p = r.mouth(Math.random() < 0.6 ? 'stackL' : 'stackR', M1); V.puff('smoke', { x: p.x, y: p.y, z: p.z, vx: R(-0.3, 0.3), vy: R(0.6, 1.6), vz: R(-0.3, 0.3), life: R(2, 3.4), s0: 0.3, s1: R(1.4, 2.4), a0: 0.36 * k + 0.08, a1: 0, fadeIn: 0.1, drag: 0.6, buoy: 0.5, vr: R(-0.6, 0.6), c0: 0x2c2927, c1: 0x4a4744 }); }
    } }); },
  fx(n, u, dt, q, V) {
    const r = u.rig, st = r.st, f = u.atk && r.act && r.act.k === 'fire' ? smooth(0.2, 0.3, r.act.u) * (1 - smooth(0.8, 0.9, r.act.u)) : 0, op = sat(st.door || 0), U = u.inst.mat.userData.u; if (st.dead) return; U.uEmK.value = 1.02 + 0.14 * Math.sin(st.t * 1.15) + 0.04 * Math.sin(st.t * 7.3) + 0.55 * f + 0.2 * op; u.inst.glowK = 0.75 + 0.15 * Math.sin(st.t * 5) + 0.8 * op + 0.8 * f; if (!V || !V.puff) return;
    const go = k => Math.random() < dt * k * q;
    /* 兩支煙囪：高的冒黑煙，斷掉的夾火星 */
    if (go(7 + 7 * f)) { const p = r.mouth('stackL', M1); V.puff('smoke', { x: p.x, y: p.y + 0.1, z: p.z, vx: R(-0.3, 0.3), vy: R(1.8, 2.8) + f * 2, vz: R(-0.3, 0.3), life: R(2.2, 3.6), s0: 0.32, s1: R(1.6, 2.6), a0: 0.2, a1: 0, fadeIn: 0.1, drag: 0.35, buoy: 1.1, vr: R(-0.6, 0.6), c0: 0x4c4742, c1: 0x6e6963 }); }
    if (go(5 + 6 * f)) { const p = r.mouth('stackR', M1); V.puff('smoke', { x: p.x + R(-0.15, 0.15), y: p.y, z: p.z + R(-0.15, 0.15), vx: R(-0.4, 0.4), vy: R(1.2, 2.2) + f * 2, vz: R(-0.4, 0.4), life: R(1.8, 3), s0: 0.3, s1: R(1.3, 2.2), a0: 0.18, a1: 0, fadeIn: 0.1, drag: 0.4, buoy: 1.1, vr: R(-0.6, 0.6), c0: 0x524d48, c1: 0x746f69 }); }
    if (go(5 + 20 * f)) { const p = r.mouth('stackR', M1); V.puff('ember', { x: p.x, y: p.y, z: p.z, vx: R(-0.8, 0.8), vy: R(1.5, 4), vz: R(-0.8, 0.8), life: R(0.8, 1.8), s0: 0.05, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 }); }
    /* 爐門縫漏出來的火星、管子漏的一點蒸汽 */
    if (op > 0.2 && go(26 * op)) { const p = r.at('spine1', [R(-0.35, 0.35), 4.72 + R(-0.35, 0.35), 1.8], M1), F = fwd(n); V.puff('fire', { x: p.x, y: p.y, z: p.z, vx: F.x * R(0.5, 2), vy: R(0.8, 2.2), vz: F.z * R(0.5, 2), life: R(0.35, 0.6), s0: 0.35, s1: 0.9, a0: 0.35, a1: 0, mid: 0.4, buoy: 1.2, c0: 0xffd088, c1: 0xf0701c, c2: 0x5a1606 }); }
    if ((u.lkT = (u.lkT || R(1, 3)) - dt) <= 0) { u.lkT = u.lk > 0 ? R(2, 5) : 0.7; u.lk = u.lk > 0 ? 0 : 1; u.lkI = Math.random() * 8 | 0; } if (u.lk > 0 && u.dP < 45 && go(34)) vent(n, u, V, u.lkI, R(3, 5), 0.5, 0.26);
    /* 火鉤尖端：走路時拖著一點熱氣和火星 */
    if (go(4)) sparks(r.at('poker', TIP, M1), 0.6, 1);
  },
  test(n, u, k) { if (k === 'steam') u.own = Object.assign(u.own || {}, { steam: 0 }); }
});
function sparks(p, k, soft) { const V = VF(); if (!V || !V.puff) return; k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); if (low()) k = Math.ceil(k * 0.5); for (let i = 0; i < k; i++) { const b = R(0, 6.28), v = soft ? R(0.3, 1.5) : R(2, 8); V.puff('ember', { x: p.x, y: p.y, z: p.z, vx: cos(b) * v, vy: soft ? R(-0.5, 1) : R(1.5, 6), vz: sin(b) * v, life: R(0.5, 1.2), s0: 0.07, s1: 0.02, a0: 1, a1: 0, c0: 0xffd070, c1: 0xff4a10, grav: 8, ground: true }); } }
})();
