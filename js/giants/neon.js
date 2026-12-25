'use strict';
/* 招牌怪 neon：九公尺高（連背上的招牌），身體裡長著整條老街的招牌和鐵架。
   前半是動作（離線看模型時也會載入），後半是招式、特效、聲音。
   招式：flash 胸口的跑馬燈慢慢變亮，閃一下強光（背對牠就沒事）；閃完燈會暗掉、面板垂下來，露出心臟　toss 拔下肩膀上的「麵」丟出去　slam 雙拳砸地　slash 把前臂上的「五金」招牌轉出來橫切
   弱點：跑馬燈後面的心臟，只有面板垂下來的時候打得到 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.giant) return;
const { smooth, lerp, sat, clamp } = BM.u, sin = Math.sin, cos = Math.cos, PI = Math.PI, hyp = Math.hypot, min = Math.min, max = Math.max, SP = BM.spr, L = BM.local;
const Q1 = {}, Q2 = {}, bump = (a, b, c, d, u) => smooth(a, b, u) * (1 - smooth(c, d, u));
/* 關鍵格：[進度, 怎麼過去, …數值]；0 平順、1 越來越快（出手）、2 一開始快（甩開）、3 等速 */
const key = (u, K) => { let i = 0; while (i < K.length - 2 && u >= K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = sat((u - a[0]) / (b[0] - a[0])), m = b[1], e = m === 1 ? t * t * (0.35 + 0.65 * t) : m === 2 ? 1 - Math.pow(1 - t, 2.6) : m === 3 ? t : t * t * (3 - 2 * t), o = []; for (let k = 2; k < a.length; k++) o.push(lerp(a[k], b[k], e)); return o; };
const hand = (r, X, sd, v, pole) => { if (v[3] > 0.001) X['arm' + sd] = Object.assign(L(r, v[0], v[1], v[2]), { w: v[3], pole: pole || null }); };
const body = (X, v) => { X.lean += v[0]; X.crouch += v[1]; X.chest += v[2]; X.twist += v[3]; X.fwd += v[4]; };
/* 站好時的點 */
const SGN = [1.62, 7.52, 0.05], STUB = [2.08, 7.2, 0.05], EDGE = [0.98, 5.16, 1.3], HEART = [0.06, 5.5, 0.98], BTIP = [-2.88, 5.75, -0.6], PALM = [2.36, 2.22, 0.42];

/* ---------- 每一招的關鍵格（手腕的位置：左, 上, 前，公尺；最後一個是比重） ---------- */
const mirK = K => K.map(k => [k[0], k[1], -k[2], ...k.slice(3)]);
const FL = [[0, 0, 2.5, 3.7, 0.8, 0], [0.1, 0, 3.3, 4.2, 1.3, 1], [0.27, 0, 3.35, 4.0, -1.5, 1], [0.37, 0, 3.05, 3.9, -1.95, 1], [0.402, 0, 3.0, 3.95, -2.0, 1], [0.425, 2, 4.4, 4.9, 1.3, 1], [0.5, 0, 3.5, 3.7, 1.9, 1], [0.6, 0, 2.6, 2.95, 2.1, 1], [0.82, 3, 2.55, 2.85, 2.1, 1], [0.95, 0, 2.7, 3.6, 1.6, 1], [1, 0, 2.5, 3.7, 0.8, 0]];
const SL = [[0, 0, 2.5, 3.7, 0.9, 0], [0.12, 0, 2.7, 4.7, 2.0, 1], [0.26, 0, 1.6, 7.0, 2.5, 1], [0.4, 0, 0.44, 8.6, 1.6, 1], [0.47, 0, 0.38, 8.6, 1.2, 1], [0.505, 1, 0.36, 7.5, 3.6, 1], [0.545, 3, 0.35, 0.56, 4.15, 1], [0.66, 0, 0.35, 0.56, 4.15, 1], [0.77, 0, 1.7, 2.5, 3.5, 1], [0.88, 0, 2.7, 3.5, 1.8, 1], [1, 0, 2.5, 3.7, 0.9, 0]];
const KF = {
  flash: { L: FL, R: mirK(FL), B: [[0, 0, 0, 0, 0, 0, 0], [0.12, 0, 0.2, 0.34, 0.14, 0, 0.05], [0.28, 0, -0.1, 0.22, -0.34, 0, -0.1], [0.402, 0, -0.2, 0.3, -0.42, 0, -0.15], [0.425, 2, 0.16, 0.34, -0.12, 0, 0.35], [0.47, 2, 0.2, 0.4, 0.14, 0, 0.35], [0.58, 0, 0.26, 0.55, 0.0, 0, 0.22], [0.82, 3, 0.24, 0.5, -0.02, 0, 0.18], [0.93, 0, 0.02, 0.15, -0.08, 0, 0], [1, 0, 0, 0, 0, 0, 0]] },
  slam: { L: SL, R: mirK(SL), B: [[0, 0, 0, 0, 0, 0, 0], [0.13, 0, 0.16, 0.42, 0.08, 0, 0], [0.33, 0, -0.1, 0.02, -0.12, 0, -0.1], [0.47, 0, -0.24, 0.1, -0.26, 0, -0.3], [0.505, 1, 0.12, 0.35, 0, 0, 0.15], [0.545, 3, 0.74, 1.12, 0.2, 0, 0.55], [0.59, 2, 0.78, 1.22, 0.22, 0, 0.6], [0.67, 0, 0.74, 1.15, 0.2, 0, 0.55], [0.78, 0, 0.4, 0.62, 0.08, 0, 0.4], [1, 0, 0, 0, 0, 0, 0]] },
  slash: { ang: [[0, 0, -1.9, 0.5], [0.3, 0, -1.9, 0.35], [0.46, 0, -2.3, 0.12], [0.5, 1, -1.7, 0.02], [0.55, 3, -0.8, -0.03], [0.6, 3, 0.15, -0.03], [0.66, 2, 1.1, 0.02], [0.78, 0, 1.25, 0.25], [1, 0, 1.25, 0.25]], // 刀朝哪邊（0 正前方、負的右邊）、刀尖抬多高
    R: [[0, 0, -2.5, 3.7, 0.8, 0], [0.1, 0, -3.3, 4.4, 1.6, 1], [0.22, 0, -4.0, 4.5, 1.0, 1], [0.36, 0, -4.3, 3.4, -0.6, 1], [0.46, 0, -4.2, 2.9, -1.1, 1], [0.5, 1, -4.2, 2.2, 0.9, 1], [0.55, 3, -2.6, 1.75, 3.2, 1], [0.6, 3, -0.1, 1.7, 3.8, 1], [0.66, 2, 2.1, 1.9, 3.1, 1], [0.74, 0, 2.0, 2.6, 2.8, 1], [0.86, 0, -1.8, 3.9, 2.7, 1], [1, 0, -2.5, 3.7, 0.8, 0]],
    L: [[0, 0, 2.5, 3.7, 0.7, 0], [0.22, 0, 3.3, 4.6, 1.6, 1], [0.45, 0, 3.5, 4.9, 1.9, 1], [0.56, 0, 3.9, 4.5, 0.2, 1], [0.68, 0, 3.8, 4.4, -1.0, 1], [0.86, 0, 3.2, 4.0, 0.3, 1], [1, 0, 2.5, 3.7, 0.7, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.2, 0, 0.08, 0.2, 0, -0.12, 0], [0.38, 0, 0.04, 0.34, -0.06, -0.62, -0.2], [0.45, 0, 0.08, 0.62, -0.06, -0.72, -0.25], [0.5, 1, 0.26, 0.85, 0.04, -0.4, 0.1], [0.55, 3, 0.42, 1.12, 0.12, 0.12, 0.35], [0.61, 3, 0.44, 1.12, 0.12, 0.56, 0.42], [0.7, 2, 0.32, 0.8, 0.06, 0.7, 0.35], [0.86, 0, 0.1, 0.25, 0, 0.15, 0.1], [1, 0, 0, 0, 0, 0, 0]]
  },
  toss: {
    L: [[0, 0, 2.5, 3.7, 0.8, 0], [0.09, 0, 3.1, 5.6, 2.0, 1], [0.165, 0, 2.55, 6.85, 0.95, 1], [0.195, 2, 2.95, 6.6, 1.3, 1], [0.215, 0, 2.65, 6.8, 1.0, 1], [0.245, 2, 3.15, 6.5, 1.45, 1], [0.262, 0, 2.95, 6.65, 1.25, 1], [0.32, 1, 3.5, 7.4, 1.4, 1], [0.42, 0, 3.3, 7.7, 0.5, 1], [0.56, 0, 3.4, 7.9, -0.85, 1], [0.605, 1, 3.0, 7.9, 1.6, 1], [0.645, 3, 2.3, 6.4, 3.5, 1], [0.73, 2, 1.0, 3.8, 3.5, 1], [0.85, 0, 2.0, 3.5, 2.1, 1], [1, 0, 2.5, 3.7, 0.8, 0]],
    R: [[0, 0, -2.5, 3.7, 0.8, 0], [0.2, 0, -3.1, 4.2, 1.0, 1], [0.5, 0, -3.0, 4.8, 2.2, 1], [0.64, 0, -3.5, 4.3, -0.2, 1], [0.85, 0, -3.0, 3.9, 0.6, 1], [1, 0, -2.5, 3.7, 0.8, 0]],
    B: [[0, 0, 0, 0, 0, 0, 0], [0.12, 0, 0.06, 0.2, 0.02, -0.1, 0], [0.27, 0, 0.14, 0.34, 0.1, -0.26, 0], [0.33, 2, -0.08, 0.05, -0.12, 0.18, 0], [0.56, 0, -0.2, 0.14, -0.18, 0.66, -0.35], [0.61, 1, 0.1, 0.25, 0, 0.2, 0.1], [0.65, 3, 0.32, 0.36, 0.16, -0.4, 0.42], [0.74, 2, 0.42, 0.46, 0.2, -0.56, 0.48], [1, 0, 0, 0, 0, 0, 0]],
    tug: [[0, 0, 0], [0.165, 0, 0], [0.195, 2, 0.6], [0.215, 0, 0.25], [0.245, 2, 1.05], [0.262, 0, 0.8], [0.3, 1, 1.4], [0.36, 0, 0], [1, 0, 0]], // 扯了兩下
    up: [[0, 0, 0, 0], [0.27, 0, 0, 0], [0.33, 1, 0.12, 0.15], [0.44, 0, -0.5, 0.35], [0.56, 0, -1.15, 0.2], [0.61, 1, 0.1, 0.1], [0.66, 3, 1.35, 0], [1, 0, 1.35, 0]] // 招牌往前倒多少、往左歪多少
  }
};

/* ---------- 小工具 ---------- */
const T9 = new Float64Array(9), T8 = new Float64Array(9);
/* 直接把手腕擺到世界上的一點，手肘朝 (px py pz) */
function armTo(r, b, sd, tx, ty, tz, px, py, pz) { const ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd]; r.rot(ar, 0, 0, 0); r.fk(ar); r.ik2(ar, fo, ha, tx, ty, tz, px, py, pz); BM.redo(r, fo); }
/* 前臂繞自己的軸轉，讓站好時的 +x 朝 (dx dy dz)；w 轉幾成 */
function twist(r, b, sd, dx, dy, dz, w) {
  if (w < 0.01) return; const p = r.p, R = r.R, fo = b['fore' + sd], f = fo * 3, h = b['hand' + sd] * 3, m = fo * 9; let ax = p[h] - p[f], ay = p[h + 1] - p[f + 1], az = p[h + 2] - p[f + 2]; const l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  const pr = (x, y, z) => { const q = x * ax + y * ay + z * az; return [x - q * ax, y - q * ay, z - q * az]; }, a = pr(R[m], R[m + 3], R[m + 6]), e = pr(dx, dy, dz), la = hyp(...a), lb = hyp(...e); if (la < 0.1 || lb < 0.05) return;
  const cx = a[1] * e[2] - a[2] * e[1], cy = a[2] * e[0] - a[0] * e[2], cz = a[0] * e[1] - a[1] * e[0], th = Math.atan2(cx * ax + cy * ay + cz * az, a[0] * e[0] + a[1] * e[1] + a[2] * e[2]) * w * smooth(0.05, 0.35, lb), c = cos(th), s = sin(th), k = 1 - c, T = [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s, ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s, az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k], O = R.slice(m, m + 9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[m + i * 3 + j] = T[i * 3] * O[j] + T[i * 3 + 1] * O[3 + j] + T[i * 3 + 2] * O[6 + j]; BM.redo(r, fo);
}
/* 手指往手心捲（手心朝裡面）：q 0 張開、1 握拳 */
function curl(r, b, sd, q) { const k = sd === 'L' ? -1 : 1; q = min(q, 1.2); r.loc[b['fin' + sd] * 3 + 2] = k * (0.12 + 1.75 * q); r.loc[b['fin' + sd] * 3 + 1] = 0; BM.redo(r, b['grip' + sd], i => { r.rot(i, 0, 0, k * (0.06 + 1.0 * q)); r.fk(i); }); }
/* 握拳時手腕打直：拳頭沿著前臂（或沿著 d），拇指那面朝 t */
function fist(r, b, sd, w, t, d) { if (w < 0.01) return; const p = r.p, h = b['hand' + sd], a = h * 3, f = b['fore' + sd] * 3; let y = d || [p[f] - p[a], p[f + 1] - p[a + 1], p[f + 2] - p[a + 2]]; const l = hyp(...y) || 1; y = y.map(v => v / l); const k = y[0] * t[0] + y[1] * t[1] + y[2] * t[2], z = t.map((v, i) => v - y[i] * k), lz = hyp(...z) || 1; for (let i = 0; i < 3; i++) z[i] /= lz; const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; for (let i = 0; i < 3; i++) { T9[i * 3] = x[i]; T9[i * 3 + 1] = y[i]; T9[i * 3 + 2] = z[i]; } BM.redo(r, h, () => mixR(r.R, h * 9, T9, w)); }
/* 五金招牌打橫：長邊朝 yw（世界方向）、刃口朝掃過去的那邊、板面水平 */
/* 左手扣住「麵」外側的上角：手心貼著側邊、手指從上面彎過去（w 幾成） */
const GW = [2.2086, 7.3252, -0.1152], GF = [[0.9645, -0.1204, -0.2351], [-0.1191, -0.9927, 0.0199], [-0.2358, 0.0089, -0.9718]];
function grab(r, b, w) { if (w < 0.01) return; const p = r.p, h = b.handL * 3, m = b.mian * 9, R = r.R, q = r.at('mian', GW, Q2), c = cos(r.yaw), n = sin(r.yaw); armTo(r, b, 'L', lerp(p[h], q.x, w), lerp(p[h + 1], q.y, w), lerp(p[h + 2], q.z, w), c * 0.95 + n * 0.4, -0.35, -n * 0.95 + c * 0.4); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) T9[i * 3 + j] = R[m + i * 3] * GF[j][0] + R[m + i * 3 + 1] * GF[j][1] + R[m + i * 3 + 2] * GF[j][2]; BM.redo(r, b.handL, () => mixR(R, b.handL * 9, T9, w)); }
const BD = [-0.0095, 0.9524, -0.3048], BE = [0, -0.3048, -0.9524];
function level(r, b, yw, pi, w) { if (w < 0.01) return; const D = [sin(yw) * cos(pi), sin(pi), cos(yw) * cos(pi)], E = [cos(yw), 0, -sin(yw)], N = [D[1] * E[2] - D[2] * E[1], D[2] * E[0] - D[0] * E[2], D[0] * E[1] - D[1] * E[0]], m = [BD[1] * BE[2] - BD[2] * BE[1], BD[2] * BE[0] - BD[0] * BE[2], BD[0] * BE[1] - BD[1] * BE[0]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) T9[i * 3 + j] = D[i] * BD[j] + E[i] * BE[j] + N[i] * m[j]; BM.redo(r, b.blade, () => mixR(r.R, b.blade * 9, T9, w)); }
/* 電線又重又硬：身體猛然一動也不會整條往天上飛；折到的地方拉回弧形 */
function rope(r, T, dt) { const h = T.h, P = T.P, O = T.O; if (T.init && h > 1e-5 && !T.stiff) { const vm = 4.5; for (let i = 1; i <= T.n; i++) { const q = i * 3, x = P[q] - O[q], y = P[q + 1] - O[q + 1], z = P[q + 2] - O[q + 2], v = hyp(x, y, z) / h, k = min(1, vm / max(v, 1e-6)) * 0.955; O[q] = P[q] - x * k; O[q + 1] = P[q + 1] - (y > 0 ? y * 0.8 : y) * k; O[q + 2] = P[q + 2] - z * k; } { const g = min(1, h * 2.2); for (let i = 1; i <= T.n; i++) { const q = i * 3, a = (P[q - 3] - P[q]) * g, c = (P[q - 1] - P[q + 2]) * g; P[q] += a; O[q] += a * 0.8; P[q + 2] += c; O[q + 2] += c * 0.8; } for (let i = 1; i <= T.n; i++) { const q = i * 3; O[q + 1] += h * h * 26; } } /* 重的燈座把電線往下拉直，走路時不會一直斜斜飄在後面 */ for (let i = 1; i < T.n; i++) for (let k = 0; k < 3; k++) { const q = i * 3 + k, m = ((P[q - 3] + P[q + 3]) / 2 - P[q]) * 0.09; P[q] += m; O[q] += m; } } BM.rope(r, T, dt); }
const setR = (r, i, cx, cy, cz) => { const m = i * 9, R = r.R; for (let q = 0; q < 3; q++) { R[m + q * 3] = cx[q]; R[m + q * 3 + 1] = cy[q]; R[m + q * 3 + 2] = cz[q]; } };
/* 兩個方向之間平順地轉過去 */
const mixR = (R, m, B, w) => { const c = [[], [], []]; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) c[j][i] = lerp(R[m + i * 3 + j], B[i * 3 + j], w); const n = v => { const l = hyp(...v) || 1; return v.map(q => q / l); }, y = n(c[1]), d = c[0][0] * y[0] + c[0][1] * y[1] + c[0][2] * y[2], x = n(c[0].map((q, i) => q - d * y[i])), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; for (let i = 0; i < 3; i++) { R[m + i * 3] = x[i]; R[m + i * 3 + 1] = y[i]; R[m + i * 3 + 2] = z[i]; } };

/* 「麵」底下的肉絲和電線：上端黏著招牌，扯的時候拉長，斷了就彈回肩膀 */
function gum(r, b, dt, on) { const st = r.st; if (b.gum === undefined) return; st.gm = clamp((st.gm === undefined ? 1 : st.gm) + (on ? dt * 1.2 : -dt * 9), 0, 1); const J = r.def.J, i = b.gum, J3 = [J[i * 3], J[i * 3 + 1], J[i * 3 + 2]], w = smooth(0, 1, st.gm); r.sc[i] = lerp(0.3, 1, w); BM.redo(r, i, () => { r.inherit(i); if (w > 0.001 && st.mg >= 1) { const q = r.at('mian', J3, Q2), k = i * 3, o = [r.p[k], r.p[k + 1] - 0.22 * r.s * (1 - w), r.p[k + 2]]; r.p[k] = lerp(o[0], q.x, w); r.p[k + 1] = lerp(o[1], q.y, w); r.p[k + 2] = lerp(o[2], q.z, w); mixR(r.R, i * 9, r.R.slice(b.mian * 9, b.mian * 9 + 9), w); } else r.p[i * 3 + 1] -= 0.22 * r.s; }); }

/* ---------- 倒下：膝蓋一軟跪下去，撐一下，再整個往前趴；背上的招牌像墓碑一樣立著 ---------- */
const T1 = 0.95, T2 = 1.15, T3 = 2.35, HEADB = [['head', [0.18, 7.66, 1.5]], ['head', [0.5, 7.47, 1.15]], ['head', [0.4, 7.53, 1.35]], ['head', [-0.53, 7.59, 0.98]], ['head', [-0.34, 7.66, 1.31]], ['head', [-0.15, 7.66, 1.46]], ['head', [-0.06, 7.32, 1.65]], ['head', [0.33, 7.14, 1.51]], ['head', [-0.33, 7.13, 1.51]], ['head', [0, 6.84, 1.6]], ['head', [0.25, 7.63, 0.94]], ['jaw', [0.14, 6.73, 1.66]], ['jaw', [-0.15, 6.73, 1.65]], ['jaw', [0.33, 6.7, 1.2]], ['jaw', [-0.34, 6.7, 1.2]], ['jaw', [0.4, 6.98, 1.1]], ['jaw', [-0.4, 6.98, 1.12]], ['head', [0.6, 6.8, 1.05]], ['head', [-0.6, 6.8, 1.05]]];
function fallen(r, b) {
  const st = r.st, p = r.p, R = r.R, s = r.s, DD = st.deadT; let D = st.dk;
  if (!D) D = st.dk = { yaw: r.yaw, y0: st.pv[1] - r.y, px: st.pv[0], pz: st.pv[2], R0: Float64Array.from(st.pR), h: { L: st.hw.L.slice(), R: st.hw.R.slice() }, ft: r.feet.map(f => [f.x, f.y, f.z]) };
  const a = sat(DD / T1), k1 = a * a * (2.2 - 1.2 * a), f = sat((DD - T2) / (T3 - T2)), fa = Math.pow(f, 2.1), tq = max(0, DD - T3), hit = tq > 0 ? Math.exp(-tq * 6) * sin(tq * 15) * 0.05 : 0, rl = smooth(0.2, 2.4, tq), yw = D.yaw, c = cos(yw), n = sin(yw), wl = (x, y, z) => [r.x + (c * x + n * z) * s, r.y + y * s, r.z + (-n * x + c * z) * s];
  const zk = 0.85, kn = DD > T1 && DD < T1 + 0.4 ? 0.09 * sin((DD - T1) / 0.4 * PI) : 0, ph = 1.45 * (fa - hit), sg2 = smooth(0.25, 1.5, tq), hy = lerp(0.34, 0.8, fa) - 0.15 * smooth(-0.1, 0.25, DD - T3) - 0.05 * sg2 + 1.55 * cos(ph) - kn, hz = zk + 1.55 * sin(ph), K0 = wl(0.05 * k1 * st.fallS, hy, hz), pit = lerp(0.1, 0.34, sat((DD - T1) * 3)) * k1 + (1.38 - 0.34) * (fa - hit) + 0.05 * smooth(-0.1, 0.3, DD - T3) + 0.02 * sg2;
  p[0] = lerp(D.px, K0[0], k1); p[1] = lerp(r.y + D.y0, K0[1], k1); p[2] = lerp(D.pz, K0[2], k1); BM.m.eul(T8, 0, yw, pit, 0.05 * k1 * st.fallS * (1 - fa)); for (let i = 0; i < 9; i++) R[i] = D.R0[i]; mixR(R, 0, T8, smooth(0, 0.7, DD));
  const l = r.loc, w = 1 - fa, sg = smooth(0.1, 0.9, DD), S = (k, y, q, o) => { const i = b[k] * 3; l[i] = y; l[i + 1] = q; l[i + 2] = o || 0; }; S('spine', 0, 0.16 * sg * w - 0.02 * fa); S('spine1', 0, 0.14 * sg * w - 0.02 * fa); S('spine2', 0.1 * st.fallS * sg * w, 0.1 * sg * w); S('neck', (0.2 + 0.12 * rl) * fa * st.fallS, lerp(0.3 * k1, -0.3 + 0.36 * rl, fa)); S('head', (0.55 + 0.3 * rl) * fa * st.fallS, lerp(0.25 * k1, -0.3 + 0.3 * rl, fa), 0.12 * fa * st.fallS); S('jaw', 0, lerp(0.35 * k1, 0.12 + 0.1 * rl, fa));
  for (const k of ['clavL', 'clavR']) S(k, 0, 0, 0); BM.redo(r, 0);
  if (fa > 0.3) for (let j = 0; j < 6; j++) { let lo = 9; for (const q of HEADB) { const o = r.at(q[0], q[1], Q1); lo = min(lo, (o.y - r.gy(o.x, o.z)) / s); } if (lo > 0.03) break; const e = clamp((0.04 - lo) / 1.5, 0, 0.4); l[b.neck * 3 + 1] -= e * 0.7; l[b.head * 3 + 1] -= e * 0.5; BM.redo(r, b.neck); }
  r.feet.forEach((ft, i) => {
    const h = wl(ft.sd * (0.74 + 0.16 * fa), 0, (i ? -0.8 : -0.55) + 0.25 * fa), q = smooth(0.05, 0.62, DD), ax = lerp(D.ft[i][0], h[0], q), az = lerp(D.ft[i][2], h[2], q), m = smooth(0.35, 1, DD), an = lerp(lerp(0.41, 1.25, m), 2.98, fa), a0 = an - 0.31, tr = clamp(PI * smooth(0.3, 0.75, fa) - a0, -1.05, 0.75) * smooth(0, 0.3, a0), ay = r.gy(ax, az) + (lerp(max(ft.ah, 0.655 * max(0, sin(an)) + max(0.1, 0.45 * sin(a0 + tr) + 0.1)), 0.42, fa * fa * fa) + 0.12 * sin(PI * q) * (1 - fa) + 0.52 * Math.pow(sin(PI * smooth(0.25, 1, fa)), 1.1)) * s;
    r.inheritRaw(ft.th); r.ik2(ft.th, ft.ca, ft.ft, ax, ay, az, n + c * ft.sd * (0.12 + 0.2 * fa), 0.15 - 0.15 * fa, c - n * ft.sd * (0.12 + 0.2 * fa)); const F = ft.ft * 3; r.aimAt(ft.ft, ft.to, p[F] + n * cos(an), p[F + 1] - sin(an), p[F + 2] + c * cos(an)); r.fk(ft.to); r.rot(ft.to, 0, tr, 0); r.fk(ft.to);
  });
  const tw = tq > 1.1 && tq < 1.5 ? sin((tq - 1.1) / 0.4 * PI) : 0, lim = smooth(0.06, 0.5, tq), lb2 = tq > 0.5 ? Math.exp(-(tq - 0.5) * 9) * Math.abs(sin((tq - 0.5) * 12)) : 0; // 趴下以後手肘撐不住，軟掉、貼到地上
  for (const [sd, k, mid, end] of [['L', 1, [1.9, 1.9, 3.1], [4.55, 0.26, 6.35]], ['R', -1, [-2.3, 1.9, 2.9], [-2.9, 0.26, 8.0]]]) {
    const H0 = D.h[sd], M = wl(...mid), E = wl(...end), q = smooth(0.12, 1.0, DD), v = smooth(0.2, 1, f), x = lerp(lerp(H0[0], M[0], q), E[0], v), z = lerp(lerp(H0[2], M[2], q), E[2], v), y = max(r.gy(x, z) + 0.46 * s, lerp(lerp(H0[1], M[1], q), E[1], v)) + (tq > 0 ? 0.13 * Math.abs(sin(tq * 9)) * Math.exp(-tq * 7) * s : 0);
    { const lx = lerp(k * 0.8, k > 0 ? 0.35 : -1, lim), lz = lerp(0.1, k > 0 ? -1 : 0.25, lim); armTo(r, b, sd, x, y, z, c * lx + n * lz, lerp(lerp(-0.3, k > 0 ? 0.45 : 0.25, fa), -0.5 + 0.25 * lb2, lim), -n * lx + c * lz); } const fo = b['fore' + sd], ha = b['hand' + sd]; { const e = fo * 3, lo = r.gy(p[e], p[e + 2]) + 0.34 * s; if (p[e + 1] < lo) { r.aimAt(b['arm' + sd], fo, p[e], lo, p[e + 2]); BM.redo(r, fo); r.aimAt(fo, ha, x, y, z); BM.redo(r, ha); } }
    const hw = smooth(0.35, 1.15, DD) * smooth(2.4, 0.5, (p[ha * 3 + 1] - r.gy(x, z)) / s); twist(r, b, sd, 0, k, 0, 0.7 * hw);
    let fx = p[ha * 3] - p[fo * 3], fz = p[ha * 3 + 2] - p[fo * 3 + 2]; const lh = hyp(fx, fz) || 1; fx = lerp(n, fx / lh, 0.8); fz = lerp(c, fz / lh, 0.8); const l2 = hyp(fx, fz) || 1; fx /= l2; fz /= l2; /* 手掌貼地：手心朝下、手指朝前 */ const X0 = [0, k, 0], Y0 = [-fx, 0, -fz], Z0 = [X0[1] * Y0[2] - 0, 0, -X0[1] * Y0[0]]; for (let i = 0; i < 3; i++) { T9[i * 3] = X0[i]; T9[i * 3 + 1] = Y0[i]; T9[i * 3 + 2] = Z0[i]; } BM.redo(r, ha, () => mixR(R, ha * 9, T9, hw)); curl(r, b, sd, lerp(0.4, 0.13 + 0.1 * rl + 0.12 * tw, hw));
  }
}

/* ---------- 燈有多亮：1 平常；放電前越來越亮；閃完暗掉 ---------- */
const GLOW = u => u < 0.4 ? 1 + 1.7 * Math.pow(smooth(0.05, 0.4, u), 1.4) : u < 0.415 ? lerp(2.7, 4.2, (u - 0.4) / 0.015) : lerp(lerp(4.2, 0.26, smooth(0.415, 0.5, u)), 1, smooth(0.86, 1, u));
const DROP = u => smooth(0.45, 0.475, u) * (1 - smooth(0.87, 0.955, u)); // 面板垂下來

const P0 = {
  hip: 3.5, f: v => 0.23 + 0.13 * v, duty: 0.64, lift: 0.5, sway: 0.34, bob: 0.2, lean: 0.1, leanV: 1.4, hunch: 0.1, vmax: 5, fallT: T3, fallSide: 1, back: -1.6, front: 1.4, kneeOut: 0.2, breath: 1.0, headK: 14, headD: 6, neckY: 0.9, reactK: 0.75,
  arm: { yaw: 0.04, pit: 0.04, out: 0.12, el: -0.34, swing: 0.34, hand: 0.05, grip: 0.3, sh: 0.05 }, armR: { pit: 0.06, out: 0.15, el: -0.42, swing: 0.24 },
  init(r) { Object.assign(r.st, { pan: 0, dep: 0, mw: 0, mg: 1, gone: false, emK: 1, gL: 0.25, gR: 0.3, pv: [0, 0, 0], pR: new Float64Array(9), hw: { L: [0, 0, 0], R: [0, 0, 0] } }); },
  idle(r, X) {
    const st = r.st, w = smooth(0.1, 0.8, X.v), t = st.t, ph = st.ph * 2 * PI, q = (st.ph * 2) % 1;
    /* 走路：腳踩下去往下沉、頂起來；倒向踩地的腳；肩膀跟腳反方向轉；背上的招牌慢半拍跟著晃 */
    X.crouch += 0.2 + (0.06 + 0.14 * min(X.v, 2.4) + 0.15 * bump(0, 0.16, 0.2, 0.6, q)) * w; X.rol += -0.05 * sin(ph - 0.35) * w; X.twist += 0.22 * cos(ph) * w; X.lean += 0.05 * bump(0, 0.2, 0.25, 0.7, q) * w; X.chest += 0.04 * sin(2 * ph - 0.9) * w + 0.03 * sin(t * 1.0); X.jaw += 0.1 * bump(0, 0.1, 0.12, 0.5, q) * w;
    X.side += 0.16 * sin(t * 0.5) * (1 - w); X.rol += -0.015 * sin(t * 0.5) * (1 - w); X.gl = 0.22 + 0.06 * sin(t * 0.7); X.gr = 0.28 + 0.06 * sin(t * 0.6 + 1);
    { const h = bump(0, 0.03, 0.05, 0.12, (t * 0.13) % 1) * (1 - w); X.rol += 0.05 * h; X.headP = h > 0.01 ? [0.35 * h, 0.25 * h, 0.7 * h] : null; } // 偶爾脖子抽一下
    X.em = 0.94 + 0.06 * sin(t * 1.7) - 0.12 * bump(0.02, 0.06, 0.1, 0.2, (t * 0.19) % 1);
  },
  act(r, A, X) {
    const u = A.u, t = A.t, K = KF[A.k];
    if (A.k === 'stagger') { const k = bump(0, 0.18, 0.38, 0.7, u), f = bump(0.42, 0.66, 0.74, 1, u), sd = A.side || 1; X.lean += (-0.3 * k + 0.22 * f) * (A.back || 1); X.chest += -0.16 * k + 0.1 * f; X.rol += sd * (0.12 * k - 0.05 * f); X.twist += sd * 0.22 * k; X.side -= sd * 0.25 * k; X.fwd += -0.4 * k + 0.12 * f; X.crouch += 0.3 * k + 0.55 * f; X.jaw = max(X.jaw, 0.8 * k); X.headP = [-sd * 0.3 * k, -0.5 * k + 0.35 * f, max(k, f)]; X.gl = X.gr = 0.1 + 0.5 * f; X.em = 1 - 0.45 * k; hand(r, X, 'L', [3.7, 5.6 - 2.0 * f, 0.9 + 0.8 * f, max(k, f * 0.8)], [0.8, -0.6, -0.2]); hand(r, X, 'R', [-3.7, 5.2 - 1.6 * f, 0.7 + 0.8 * f, max(k, f * 0.8)], [-0.8, -0.6, -0.2]); return; }
    if (!K) return; body(X, key(u, K.B)); if (K.L) hand(r, X, 'L', key(u, K.L), A.k === 'slam' ? [0.95, -0.25 + 0.5 * bump(0.2, 0.36, 0.46, 0.52, u), 0.45 * bump(0.2, 0.36, 0.48, 0.53, u) - 0.1] : A.k === 'flash' && u < 0.415 ? [0.75, 0.1, -0.9] : A.k === 'toss' && u < 0.3 ? [0.9, -0.55, 0.55] : [0.9, -0.5, -0.1]); if (K.R) hand(r, X, 'R', key(u, K.R), A.k === 'slam' ? [-0.95, -0.25 + 0.5 * bump(0.2, 0.36, 0.46, 0.52, u), 0.45 * bump(0.2, 0.36, 0.48, 0.53, u) - 0.1] : A.k === 'slash' ? [-0.8, 0.45 * bump(0.4, 0.5, 0.64, 0.8, u) - 0.3, -0.3] : A.k === 'flash' && u < 0.415 ? [-0.75, 0.1, -0.9] : [-0.9, -0.5, -0.1]);
    if (A.k === 'flash') {
      const ch = smooth(0.05, 0.38, u) * (1 - smooth(0.405, 0.42, u)), dn = bump(0.5, 0.58, 0.8, 0.88, u); X.em = GLOW(u); X.rol += sin(t * 31) * 0.012 * ch * ch; X.crouch += sin(t * 37) * 0.02 * ch * ch; X.jaw = max(X.jaw, 0.9 * bump(0.3, 0.41, 0.5, 0.62, u), 0.35 * dn); X.headP = [0.25 * sin(t * 1.9) * dn, -0.35 * ch + 0.45 * dn, max(ch, dn, 0.6 * bump(0.41, 0.43, 0.5, 0.55, u))];
      X.chest += 0.05 * sin(t * 4.2) * dn; X.crouch += 0.05 * sin(t * 4.2 + 0.7) * dn; X.gl = X.gr = 0.15 + 0.95 * bump(0.06, 0.2, 0.402, 0.425, u); X.fist = bump(0.08, 0.22, 0.402, 0.44, u); X.pan = DROP(u); { const f = smooth(0.4, 0.412, u) * (1 - smooth(0.42, 0.52, u)), g = 0.12 * ch; r.st.fl = max(f, g); } /* 喘氣 */
      const g = bump(0.78, 0.86, 0.945, 0.985, u); if (g > 0.01) { const e = r.at('panel', EDGE, Q1), c = cos(r.yaw), n = sin(r.yaw), o = [0.3, -0.42, 0.42], T = X.armL || (X.armL = Object.assign(L(r, 2.6, 3.4, 1.6), { w: g })); T.x = lerp(T.x, e.x + (c * o[0] + n * o[2]) * r.s, g); T.y = lerp(T.y, e.y + o[1] * r.s, g); T.z = lerp(T.z, e.z + (c * o[2] - n * o[0]) * r.s, g); T.w = max(T.w, g); X.pointL = { x: e.x, y: e.y, z: e.z, w: g }; X.gl = lerp(X.gl, 0.12, g); } // 左手把垂下來的面板推回去
    } else if (A.k === 'slam') { X.gl = X.gr = 0.2 + 1.0 * bump(0.03, 0.13, 0.74, 0.88, u); X.fist = bump(0.05, 0.16, 0.72, 0.86, u); X.mt = -0.75 * bump(0.1, 0.3, 0.76, 0.95, u); X.jaw = max(X.jaw, 0.85 * bump(0.4, 0.5, 0.62, 0.78, u)); X.headP = [0, -0.25, 0.6 * bump(0.2, 0.38, 0.48, 0.56, u)]; }
    else if (A.k === 'slash') { X.dep = smooth(0.08, 0.3, u) * (1 - smooth(0.78, 0.95, u)); X.roll = bump(0.26, 0.44, 0.68, 0.8, u); X.lev = bump(0.26, 0.42, 0.7, 0.82, u); X.la = key(u, K.ang); X.gr = 0.3 + 0.65 * bump(0.05, 0.2, 0.8, 0.95, u); X.jaw = max(X.jaw, 0.7 * bump(0.44, 0.52, 0.64, 0.8, u)); X.side += key(u, [[0, 0, 0], [0.44, 0, -0.3], [0.62, 0, 0.3], [1, 0, 0]])[0]; }
    else if (A.k === 'toss') {
      const g = bump(0.09, 0.155, 0.27, 0.32, u); X.tug = key(u, K.tug)[0]; X.grab = g; X.gl = u < 0.64 ? lerp(0.02, 0.66, smooth(0.14, 0.18, u)) : lerp(0.05, 0.25, smooth(0.72, 0.95, u)); if (u > 0.17 && u < 0.29) { const k = bump(0.17, 0.2, 0.26, 0.29, u); X.rol += sin(t * 17) * 0.02 * k; X.lean += 0.03 * sin(t * 13) * k; }
      X.hold = u > 0.16 && u < 0.645 ? 1 : 0; X.up = key(u, KF.toss.up); if (u >= 0.645 && !A.rel) { A.rel = true; r.st.mg = 0; r.st.mw = 0; } X.jaw = max(X.jaw, 0.7 * bump(0.56, 0.64, 0.72, 0.84, u));
    }
  },
  extra(r, X, dt, chain, b) {
    const st = r.st, n = max(1, Math.ceil(dt / 0.012)), l = r.loc, dd = dt / n;
    for (let i = 0; i < n; i++) { SP(st, 'pan', st.dead ? 0 : X.pan || 0, X.pan > 0.98 || !X.pan ? 60 : 400, X.pan > 0.98 ? 3.4 : 18, dd); SP(st, 'dep', st.dead ? 0 : X.dep || 0, 120, 13, dd); } if (st.pan < 0) { st.pan = 0; st.panV = 0; } if (st.dep < 0) { st.dep = 0; st.depV = -(st.depV || 0) * 0.3; }
    l[b.panel * 3 + 2] = -1.22 * st.pan; l[b.panel * 3 + 1] = -(X.lean + X.chest) * 0.75 * min(1, st.pan) * (st.dead ? 0 : 1); l[b.blade * 3 + 1] = 2.98 * st.dep;
    /* 背上的招牌：慢半拍跟著身體晃，腳踩下去會抖一下 */
    { const A0 = st.dead ? 0 : X.lean + X.chest + X.pit, R0 = st.dead ? 0 : X.rol + X.sw * 0.035; if (st.skP === undefined) { st.skP = A0; st.skR = R0; } if (!st.dead && r.landed.length) st.skPV = (st.skPV || 0) + 0.3; if (st.dead && st.deadT > T1 && !st.j1) { st.j1 = 1; st.skPV = (st.skPV || 0) - 0.9; } if (st.dead && st.deadT > T3 && !st.j2) { st.j2 = 1; st.skPV = (st.skPV || 0) - 2.2; st.skRV = (st.skRV || 0) + 0.8; } for (let i = 0; i < n; i++) { SP(st, 'skP', A0, 85, 3.6, dd); SP(st, 'skR', R0, 85, 3.6, dd); } const lp = clamp((st.skP - A0) * 0.5, -0.09, 0.09), lr = clamp((st.skR - R0) * 0.7, -0.09, 0.09); const tq = st.dead ? max(0, st.deadT - T3) : 0, cr = smooth(0, 0.16, tq), wb = tq > 0 ? Math.exp(-tq * 2.3) * sin(tq * 10.5) : 0, tg = X.tug || 0; st.mt = lerp(st.mt || 0, X.mt || 0, min(1, dt * 16)); for (const [k, m, p1, o1, a1] of [['signA', 1, 0.1, 0.24, 0.13], ['signB', 1.25, -0.06, -0.3, -0.17], ['mian', 0.8, 0.3, -0.42, 0.16]]) { l[b[k] * 3 + 1] = lp * m + p1 * cr + a1 * 0.8 * wb; l[b[k] * 3 + 2] = lr * m + o1 * cr + a1 * wb; } l[b.mian * 3 + 1] += 0.26 * tg + st.mt; l[b.mian * 3 + 2] -= 0.3 * tg; }
    { const h = (st.t * (st.dead ? 0.6 : 1.05 + 0.5 * min(1, st.pan))) % 1, be = (bump(0, 0.08, 0.1, 0.24, h) + 0.6 * bump(0.22, 0.3, 0.32, 0.5, h)) * (st.dead ? 1 - smooth(1, 4.5, st.deadT) : 1); r.sc[b.heart] = lerp(0.7, 1.04, st.dead ? 0.3 : sat(st.pan)) * (1 + 0.13 * be); st.beat = be; } // 心臟：咚咚
    if (st.mg < 1 && !st.dead) st.mg = min(1, st.mg + dt / (st.mg < 0.12 ? 9 : 1.5)); { const g = st.mg < 0.12 ? 0.001 : smooth(0.12, 0.86, st.mg) * (1 + 0.07 * sin(PI * sat((st.mg - 0.8) / 0.2))); r.sc[b.mian] = max(0.001, g); } // 新的招牌從肉裡長出來
    if (!st.dead) st.emK = X.em === undefined ? 1 : X.em; for (const T of st.ropes) chain[T.ids[0]] = () => { for (const i of T.ids) r.done[i] = 1; };
  },
  late(r, X, dt, b) {
    const st = r.st, p = r.p, c = cos(r.yaw), n = sin(r.yaw); if (st.dead) { fallen(r, b); BM.redo(r, b.panel, i => { r.inherit(i); const k = 0.3 * smooth(T3 - 0.1, T3 + 0.12, st.deadT) * r.s, m = b.spine2 * 9; for (let q = 0; q < 3; q++) p[i * 3 + q] -= r.R[m + q * 3 + 2] * k; }); gum(r, b, dt, 1); st.pt = null; for (const T of st.ropes) rope(r, T, dt); return; }
    if (st.pan > 0.01) { const k = sat(st.pan) * r.s, m = b.spine2 * 9; BM.redo(r, b.heart, i => { r.inherit(i); for (let q = 0; q < 3; q++) p[i * 3 + q] += (r.R[m + q * 3 + 2] * 0.34 - r.R[m + q * 3 + 1] * 0.12) * k; }); }
    if (X.grab > 0.01) grab(r, b, X.grab);
    if (X.pointL) { const T = X.pointL; BM.redo(r, b.handL, i => r.aim(i, T.x, T.y, T.z, T.w)); } if (X.roll > 0.01) twist(r, b, 'R', 0, 1, 0, X.roll); if (X.lev > 0.01) level(r, b, r.yaw + X.la[0], X.la[1], X.lev); // 橫切時招牌打橫、刃口朝前
    if (X.fist > 0.01) for (const sd of ['L', 'R']) { const h = b['hand' + sd] * 3, f = b['fore' + sd] * 3, fz = (p[h] - p[f]) * n + (p[h + 2] - p[f + 2]) * c, fy = p[h + 1] - p[f + 1], hit = r.act && r.act.k === 'slam' ? smooth(0.515, 0.545, r.act.u) * (1 - smooth(0.67, 0.76, r.act.u)) : 0; fist(r, b, sd, X.fist, r.act && r.act.k === 'flash' ? [n * 0.3, 1, c * 0.3] : [-n * fy, fz + 0.3 * hit, -c * fy], hit > 0.01 ? [-n * hit - (1 - hit) * (p[h] - p[f]), -(1 - hit) * fy + 0.1 * hit, -c * hit - (1 - hit) * (p[h + 2] - p[f + 2])] : null); }
    { const f = st.fl || 0; if (r.act && r.act.k === 'flash' && f > 0.01) { const q = r.at('panel', [0, 5.5, 2.6], Q2); st.pt = { x: q.x, y: q.y, z: q.z, c: [34 * f, 25 * f, 13 * f], far: 22 }; } else st.pt = null; }
    const e = min(1, dt * 14); st.gL += ((X.gl === undefined ? 0.25 : X.gl) - st.gL) * e; st.gR += ((X.gr === undefined ? 0.3 : X.gr) - st.gR) * e; curl(r, b, 'L', st.gL); curl(r, b, 'R', st.gR);
    st.mw = clamp(st.mw + (X.hold ? dt * 9 : -dt * 5), 0, 1); if (st.mw > 0.01 && st.mg >= 1) { // 手上抓著的招牌：握住下面那截鐵管
      const w = smooth(0, 1, st.mw), i = b.mian, m = i * 9, J = r.def.J, q = r.at('gripL', PALM, Q1), U = X.up || [0, 0], ca = cos(U[0]), sa = sin(U[0]), y = [n * sa + c * U[1], ca, c * sa - n * U[1]], f = [n * ca, -sa, c * ca], ly = hyp(...y); for (let k = 0; k < 3; k++) y[k] /= ly; const x = [y[1] * f[2] - y[2] * f[1], y[2] * f[0] - y[0] * f[2], y[0] * f[1] - y[1] * f[0]], lx = hyp(...x), z = []; for (let k = 0; k < 3; k++) x[k] /= lx; z[0] = x[1] * y[2] - x[2] * y[1]; z[1] = x[2] * y[0] - x[0] * y[2]; z[2] = x[0] * y[1] - x[1] * y[0]; for (let k = 0; k < 3; k++) { T9[k * 3] = x[k]; T9[k * 3 + 1] = y[k]; T9[k * 3 + 2] = z[k]; }
      mixR(r.R, m, T9, w * smooth(0.27, 0.4, r.act ? r.act.u : 1)); const o = [STUB[0] - J[i * 3], STUB[1] - J[i * 3 + 1], STUB[2] - J[i * 3 + 2]], R = r.R, g = w * smooth(0.258, 0.29, r.act ? r.act.u : 0); p[i * 3] = lerp(p[i * 3], q.x - (R[m] * o[0] + R[m + 1] * o[1] + R[m + 2] * o[2]) * r.s, g); p[i * 3 + 1] = lerp(p[i * 3 + 1], q.y - (R[m + 3] * o[0] + R[m + 4] * o[1] + R[m + 5] * o[2]) * r.s, g); p[i * 3 + 2] = lerp(p[i * 3 + 2], q.z - (R[m + 6] * o[0] + R[m + 7] * o[1] + R[m + 8] * o[2]) * r.s, g); }
    gum(r, b, dt, st.mg >= 1 && !(r.act && r.act.k === 'toss' && r.act.u > 0.325));
    for (const T of st.ropes) rope(r, T, dt);
    for (let i = 0; i < 3; i++) { st.pv[i] = p[i]; st.hw.L[i] = p[b.handL * 3 + i]; st.hw.R[i] = p[b.handR * 3 + i]; } for (let i = 0; i < 9; i++) st.pR[i] = r.R[i];
  },
  /* 燈一盞一盞暗掉：先亮一下、慢慢退，心臟最後才停 */
  dead(r, X, e, t) { r.st.emK = max(0, (1 - 0.5 * bump(0.6, 0.95, 1.05, 1.4, t) - 0.75 * bump(T3 - 0.05, T3 + 0.12, T3 + 0.22, T3 + 0.55, t)) * (1 - smooth(T3 + 0.7, T3 + 0.95, t)) + 0.34 * bump(T3 + 1.15, T3 + 1.35, T3 + 1.45, T3 + 1.75, t)); const m = r.mat && r.mat.userData.u; if (m) m.uEmK.value = r.st.emK; if (r.inst) r.inst.glowK = r.st.emK; }
};

/* ---------- 發光的地方外面的光暈（遊戲和看模型的工具用同一份） ---------- */
const HL = [['panel', [-0.6, 5.5, 1.44], 1.3, 0xff7a18, 0.27, 1], ['panel', [0.6, 5.5, 1.44], 1.3, 0xff7a18, 0.27, 1], ['signA', [0.88, 8.35, -0.7], 1.5, 0xffe2a8, 0.42, 1], ['mian', [1.7, 7.53, 0.32], 1.05, 0xffcf80, 0.4, 1], ['armR', [-2.45, 6.55, 0.27], 0.85, 0xff5a40, 0.34, 1], ['signB', [-1.3, 7.7, -0.5], 1.0, 0x9fc4ff, 0.26, 1], ['head', [0.03, 7.62, 1.08], 0.85, 0xe8f2e4, 0.17, 1], ['head', [0.155, 7.22, 1.54], 0.24, 0xff9a2c, 0.62, 1], ['head', [-0.155, 7.22, 1.54], 0.2, 0xff9a2c, 0.55, 1], ['armL', [2.15, 5.35, 0.1], 0.75, 0xff4a44, 0.42, 1], ['foreL', [2.45, 3.85, 0.15], 0.75, 0x5ad4e6, 0.36, 1], ['spine1', [0.76, 5.8, -1.24], 0.7, 0xe8d8d0, 0.28, 1], ['calfR', [-0.92, 1.25, 0.05], 0.5, 0xffa040, 0.3, 1]], HO = {};
function halos(r, O) {
  const st = r.st, s = r.s, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), em = st.emK === undefined ? 1 : st.emK, put = (o, sz, c, a) => { if (a > 0.012) O.push({ k: 0, x: o.x, y: o.y, z: o.z, s: sz * s, c, o: min(1.6, a), ux: 0, uy: 0, uz: 0 }); }, A = r.act, u = A && A.k === 'flash' && !st.dead ? A.u : -1;
  for (const h of HL) { let k = em; if (h[0] === 'mian') k *= st.mg < 1 ? 0 : 1; put(r.at(h[0], h[1], HO), h[2] * (0.85 + 0.15 * em), h[3], h[4] * (0.14 + 0.86 * nt) * k); }
  const op = st.dead ? 0.12 * (1 - smooth(1, 3.2, st.deadT)) : sat(st.pan * 1.4 - 0.3), h = r.at('spine2', HEART, HO); put(h, 0.8, 0xff4a2a, (0.25 + 0.55 * nt) * op * (0.7 + 0.5 * (st.beat || 0))); put(h, 1.8, 0xd8261a, (0.08 + 0.3 * nt) * op * (0.7 + 0.5 * (st.beat || 0)));
  if (u > 0) { const g = smooth(0.12, 0.4, u) * (1 - smooth(0.4, 0.43, u)), f = u > 0.4 ? smooth(0.4, 0.415, u) * (1 - smooth(0.42, 0.52, u)) : 0, q = r.at('panel', [0, 5.5, 1.6], HO); put(q, 1.5 + 1.2 * g + 1.6 * f, 0xffd9a0, 0.4 * g + 0.7 * f); put(q, 3.4 + 1.4 * g + 3.6 * f, 0xff9a3c, 0.2 * g + 0.3 * f); }
  return O;
}
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 2) * (1 - m * m); return [a, a, a]; }; haloTex.n = 256;
const dm = (dur, v) => ({ dur, v: v || 0 });
BM.reg('neon', { ctl: BM.giant(P0), halos, haloTex, light: [['panel', 0xff8a2a, 5.5, 0.6, [0, 2.6, 3.4]], ['signA', 0xffdfa0, 4.6, 0.35, [1.0, 3.2, -1.6]], ['foreL', 0x4cc8dc, 2.4, 0.4, [2.9, 2.0, 0.4]], ['armR', 0xff5a40, 2.6, 0.3, [-3.2, 2.6, 0.6]]], demo: { flash: dm(5), toss: { dur: 3.3, v: 0, step(r, S, dt) { // 看模型的工具：把丟出去的招牌也畫出來
  if (S.u < 0.02) S.pr = null; if (S.u < 0.645) { const q = r.at('mian', SGN, {}); S.p0 = [q.x, q.y, q.z]; S.props = []; return; } if (!S.p0) return; if (!S.pr) S.pr = { t: 0 }; S.pr.t += dt; const g0 = S.tgt || { x: 0, z: 15 }, g = { x: g0.x - 1.7, z: g0.z + 0.5 }, dx = g.x - S.p0[0], dz = g.z - S.p0[2], T = hyp(dx, dz) / 17, t = min(T, S.pr.t), hy = 0.16, vy = (hy - S.p0[1]) / T + 6 * T, yw = Math.atan2(dx, dz), a = S.pr.t < T ? 1.2 + 7.5 * t : -PI / 2, c = cos(yw), n = sin(yw), ca = cos(a), sa = sin(a);
  S.props = [[c, 0, -n, 0, n * sa, ca, c * sa, 0, n * ca, -sa, c * ca, 0, S.p0[0] + dx * t / T, S.p0[1] + vy * t - 6 * t * t, S.p0[2] + dz * t / T, 1]]; } }, slam: dm(2.7), slash: dm(3) } });
BM.neon = { SGN, BTIP, HEART };

/* ================= 後半：招式、特效、聲音 ================= */
const BS = G.beasts; if (!BS || !BS.add || !BS.api) return;
const { X, P, R, fwd, say, snd, VF, low, area, hurtNpc, hitPlayer, dust, go, tip1 } = BS.api, W = G.world, M1 = {}, M2 = {}, atan2 = Math.atan2;
const isOpen = u => (u.rig.st.pan || 0) > 0.45;
const NH = 26, HB = [], CC = typeof THREE !== 'undefined' && THREE.Color ? new THREE.Color() : null;
/* 光暈：一次畫完，跟著鏡頭轉 */
function lights(n, u) {
  const r = u.rig, inst = u.inst, st = r.st, m = inst.mat && inst.mat.userData.u; if (m && m.uEmK) m.uEmK.value = st.emK; inst.glowK = st.dead ? st.emK : min(2.6, 0.25 + 0.75 * st.emK); const T = BM.gtex && BM.gtex(); if (!T || !G.scene) return;
  const gone = m && m.uGone ? m.uGone.value : 0; if (!u.halo) { const g = new THREE.BufferGeometry(), ix = [], ua = new Float32Array(NH * 8); for (let i = 0; i < NH; i++) { const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); ua.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NH * 12), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NH * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(ua, 2)); g.setIndex(ix); u.halo = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: T.round, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })); u.halo.frustumCulled = false; u.halo.renderOrder = 4; G.scene.add(u.halo); }
  const M = u.halo, C = G.camera; M.visible = !!u.see && u.dP < 110 && !!C && !!CC && gone < 0.95; if (!M.visible) return; HB.length = 0; halos(r, HB); const N = min(NH, HB.length), e = C.matrixWorld.elements, p = M.geometry.attributes.position, c = M.geometry.attributes.color; M.position.set(n.x, r.y, n.z);
  for (let i = 0; i < N; i++) { const h = HB[i], k = h.o * (1 - gone); CC.set(h.c); for (let q = 0; q < 4; q++) { const a = (q & 1 ? 1 : -1) * h.s, b = (q & 2 ? 1 : -1) * h.s, j = i * 12 + q * 3; p.array[j] = h.x - n.x + e[0] * a + e[4] * b + e[8] * 0.35; p.array[j + 1] = h.y - r.y + e[1] * a + e[5] * b + e[9] * 0.35; p.array[j + 2] = h.z - n.z + e[2] * a + e[6] * b + e[10] * 0.35; c.array[j] = CC.r * k; c.array[j + 1] = CC.g * k; c.array[j + 2] = CC.b * k; } } p.needsUpdate = c.needsUpdate = true; M.geometry.setDrawRange(0, N * 6);
}
const dropHalo = u => { if (u.halo) { G.scene.remove(u.halo); u.halo.geometry.dispose(); u.halo.material.dispose(); u.halo = null; } };
const LIVE = new Set(); if (G.onTick && G.onTick.push) G.onTick.push(() => { for (const n of LIVE) if (n.removed) { dropHalo(n.und); LIVE.delete(n); } else lights(n, n.und); }); /* 倒下以後 fx 不會再被叫到，所以光暈在這裡跟著身體走，不然會留在半空 */
/* 漏電的小火花、掉下來的碎玻璃 */
const spark = (V, p, k, c) => { V.puff('glow', { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, life: R(0.15, 0.3), s0: 0.1 * k, s1: 0.34 * k, a0: 0.6, a1: 0, c0: c || 0xffe0b0, c1: 0xe07820 }); for (let i = 0; i < 3; i++) V.puff('spark', { x: p.x, y: p.y, z: p.z, vx: R(-1.6, 1.6) * k, vy: R(0, 2.4) * k, vz: R(-1.6, 1.6) * k, life: R(0.25, 0.55), s0: 0.035, s1: 0.02, a0: 1, a1: 0, c0: 0xfff2d0, c1: 0xffa040, grav: 9 }); };
function glass(x, y, z, k, v) { const V = VF(); if (!V || !V.puff) return; k = Math.ceil(k * (low() ? 0.45 : 1)); for (let i = 0; i < k; i++) { const b = R(0, 6.28), s = R(0.5, 1) * (v || 4); V.puff('dust', { x: x + R(-0.4, 0.4), y: y + R(0, 0.4), z: z + R(-0.4, 0.4), vx: cos(b) * s, vy: R(0.5, 1.3) * s, vz: sin(b) * s, life: R(0.7, 1.4), s0: R(0.04, 0.12), s1: R(0.04, 0.1), a0: 1, a1: 0.8, c0: i % 3 ? 0xe4dcc4 : 0xb84034, c1: 0x8a8478, grav: 13, drag: 0.3, ground: true }); } }

/* ---------- 強光：只閃一次，畫面白一下、慢慢退掉；背對牠、躲在牆後面、不在正前方都沒事 ---------- */
let OV = null, ovA = 0; const VIEW = () => G.cam && G.camera && G.cam.yaw !== undefined && !G.headless ? G.cam.yaw : P().yaw;
function white(a) { if (typeof document === 'undefined' || !document.body || !document.createElement) return; if (!OV) { OV = document.createElement('div'); OV.id = 'neonwhite'; OV.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:4;opacity:0;display:none;background:radial-gradient(circle at 50% 42%,#fffdf4 0%,#ffeccb 55%,#f3c48c 100%)'; document.body.appendChild(OV); } ovA = max(ovA, a); }
if (G.onTick && G.onTick.push) G.onTick.push(dt => { if (!OV || ovA <= 0) return; ovA = max(0, ovA - (typeof dt === 'number' ? dt : 0.016) / 1.9); OV.style.display = ovA > 0 ? 'block' : 'none'; OV.style.opacity = (ovA * ovA * (3 - 2 * ovA) * 0.92).toFixed(3); });
/* 玩家看得到這道光嗎：0 沒事、1 直接看著 */
function seen(n, u) { const p = P(), dx = n.x - p.x, dz = n.z - p.z, d = hyp(dx, dz) || 1, F = fwd(n); if (d > 16 || p.room || p.dead) return 0; if (d > 2.5 && (-dx * F.x - dz * F.z) / d < 0.9) return 0; if (W.segHit && W.segHit(n.x + F.x * 1.5, n.z + F.z * 1.5, p.x, p.z)) return 0; const v = VIEW(); return (sin(v) * dx + cos(v) * dz) / d > 0.17 ? 1 : 0; }
function flash(n, u, a) {
  const q = u.rig.at('panel', [0, 5.5, 1.6], M1), F = fwd(n), V = VF(), s = seen(n, u), p = P(); a.fl = true; BS.stats.flash = (BS.stats.flash || 0) + 1; snd('neon_zap', n, { v: 1, must: true, far: 80 }); G.shake = max(G.shake, 0.3 * sat(1 - u.dP / 24)); if (V && V.light) V.light(q.x + F.x * 1.2, q.y, q.z + F.z * 1.2, 7, 30, 0.6);
  if (V && V.puff && u.dP < 80) for (let i = 0; i < (low() ? 3 : 6); i++) spark(V, u.rig.at('panel', [R(-1, 1), R(5.1, 5.9), 1.4], M2), 1.6);
  if (s) { white(1); const dx = p.x - n.x, dz = p.z - n.z, d = hyp(dx, dz) || 1; hitPlayer(n, 12, dx / d, dz / d, 7, '眼睛被強光閃到了！下次轉身背對牠'); a.got = 1; } else if (u.dP < 16) { white(0.12); tip1('nnok', '躲過強光了！牠的燈暗了，快打胸口的心臟', 3); }
  area(n, n.x, n.z, 14, (o, d) => { const dx = (o.x - n.x) / (d || 1), dz = (o.z - n.z) / (d || 1); hurtNpc(n, o, 14, dx, dz); X.flee(o, n); }, null, null, { x: F.x, z: F.z, k: 0.9, h: 6 });
}
/* 拔下來的招牌：在天上轉，砸到地上壓克力碎一地 */
function throwSign(n, u, a) {
  const q = u.rig.at('mian', SGN, M1), o = BM.prop(u.inst.def, { emK: 1 }); if (!o) return; o.rotation.order = 'YXZ'; o.position.set(q.x, q.y, q.z); o.rotation.set(1.2, n.yaw, 0); const F = fwd(n), t = a.aim || { x: n.x + F.x * 15, z: n.z + F.z * 15 }; Sfx.swing && Sfx.swing(); snd('neon_creak', n, { v: 0.7, r: 1.3, far: 60 }); glass(q.x, q.y, q.z, 6, 2);
  BS.toss(n, { obj: o, x: q.x, y: q.y, z: q.z, to: { x: t.x, z: t.z }, v: 17, g: 12, spin: [7.5, 0.4, 0], r: 0.8, dmg: 15, pw: 0.6, rad: 2.8, rest: 0.16, stay: 8, flat: [-PI / 2, 0], msg: '被招牌砸到了！', trail: (s, dt) => { const V = VF(); if (V && V.puff && Math.random() < dt * 16) V.puff('dust', { x: s.x, y: s.y, z: s.z, vx: R(-1, 1), vy: R(-1, 1), vz: R(-1, 1), life: 0.8, s0: 0.06, s1: 0.04, a0: 1, a1: 0.5, c0: 0xe0d6bc, c1: 0x8a8478, grav: 9 }); }, hit: (s, k, x, y, z) => { snd('neon_glass', n, { v: 1, must: true, far: 70 }); glass(x, y + 0.2, z, 34, 5); const V = VF(); if (V && V.puff) for (let i = 0; i < 3; i++) spark(V, { x: x + R(-0.5, 0.5), y: y + 0.4, z: z + R(-0.5, 0.5) }, 1.8); } });
}
/* 死掉：膝蓋著地、整個趴下、燈管爆掉幾根、冒一點煙 */
function dying(n, u) {
  const ev = {}; BS.hazard({ x: n.x, z: n.z, r: 0.01, life: 9, dps: 0, h: 0.01, car: 0, n, fx(h, dt, q, V) {
    const r = u.rig, DD = r.st.deadT || 0; if (n.removed) { dropHalo(u); h.life = 0; return; }
    if (!ev.k && DD > T1) { ev.k = 1; for (const b of ['calfL', 'calfR']) { const w = r.pt(b, M1); dust(w.x, w.z, 9, 3); } Sfx.tone(38, 0.35, 0.7 * Sfx.vol(n.x, n.z), 'sine', 22); G.shake = max(G.shake, 0.35 * sat(1 - u.dP / 30)); snd('neon_creak', n, { v: 0.9, r: 0.8, far: 60 }); }
    if (!ev.b && DD > T3 - 0.04) { ev.b = 1; const a = r.pt('pelvis', M1), b = r.pt('head', M2), dx = b.x - a.x, dz = b.z - a.z, L2 = hyp(dx, dz) || 1, p = P(); for (let i = 0; i < 5; i++) dust(a.x + dx * i / 4, a.z + dz * i / 4, 8, 4); Sfx.boom(Sfx.vol(a.x, a.z) * 0.9); snd('neon_glass', n, { v: 1, r: 0.85, must: true, far: 70 }); G.shake = max(G.shake, 0.9 * sat(1 - u.dP / 35)); for (const [k, v] of [['signA', [0.9, 8.4, -0.7]], ['mian', SGN], ['armR', [-2.4, 6.5, 0.2]]]) { const w = r.at(k, v, M1); glass(w.x, w.y, w.z, 9, 3); spark(V, w, 1.6); } { const a2 = r.pt('pelvis', M1), t = clamp(((p.x - a2.x) * dx + (p.z - a2.z) * dz) / (L2 * L2), -0.4, 1.3), ex = p.x - a2.x - dx * t, ez = p.z - a2.z - dz * t, e = hyp(ex, ez) || 1; if (e < 1.5 && X.canHurt('player') && !p.room && p.y - X.surf(p.x, p.z) < 2) hitPlayer(n, 24, ex / e, ez / e, 5, '被牠倒下來的身體壓到了！'); } }
    const k = 1 - h.t / h.life; if (Math.random() < dt * 5 * k * q) { const w = Math.random() < 0.5 ? r.at('signB', [-1.2, 7.3, -0.5], M1) : r.at('signA', [0.8, 7.6, -0.7], M1); spark(V, w, 1.1); } if (DD > 1 && Math.random() < dt * 7 * k * q) { const w = r.at(Math.random() < 0.5 ? 'spine2' : 'signA', [R(-0.8, 0.8), 6.6, -0.7], M1); V.puff('smoke', { x: w.x, y: w.y, z: w.z, vx: R(-0.3, 0.3), vy: R(0.6, 1.4), vz: R(-0.3, 0.3), life: R(1.6, 2.8), s0: 0.3, s1: R(1.2, 2), a0: 0.26 * k + 0.05, a1: 0, fadeIn: 0.1, drag: 0.6, buoy: 0.5, vr: R(-0.6, 0.6), c0: 0x4a4642, c1: 0x5c5854 }); }
  } });
}
const gen = G.undeadSnd && G.undeadSnd.gen, OO = [[300, 90, 1], [820, 140, 0.7], [2300, 280, 0.3]];
BS.add({ shots: { '6近看_弱點': ['--act', 'flash', '--t', '3', '--r', '1.25', '--view', '斜前,前'], '招式4_slash': ['--view', '15,30'] },
  id: 'neon', name: '招牌怪', cls: 'giant', hp: 6600, rad: 1.7, run: 2.2, walk: 1.3, turn: 0.66, scare: 60, drop: [2600, 5200], hold: 4.4, fall: [6.8, 1.9], stag: 420, stagCd: 9,
  warn: ['招牌怪！', '胸口的燈越來越亮時轉身背對牠；燈暗掉後打牠的心臟'],
  s: { hurt: ['neon_hurt', 1, 0.8], die: ['neon_die', 1, 1], warn: ['neon_roar', 1, 0.5], groan: [['neon_creak', 0.75], ['neon_roar', 0.62], ['bgrunt', 0.62]] },
  snd: gen && {
    hurt: () => gen.mix([gen.vox(0.85, { f: [[0, 92], [0.22, 128], [1, 60]], F: OO, n: 0.8, r: 0.6, rf: 33, j: 0.08, e: [[0, 0], [0.08, 1], [0.5, 0.7], [1, 0]], d: 3, low: 0.8 }), 1], [gen.clicks(0.7, 6, { lo: 1400, hi: 4200, len: 0.05 }), 0.35]),
    die: () => gen.mix([gen.vox(4, { f: [[0, 104], [0.15, 136], [0.6, 66], [1, 32]], F: OO, n: 1, r: 0.7, rf: 21, j: 0.07, e: [[0, 0], [0.06, 1], [0.5, 0.75], [1, 0]], d: 4, low: 1 }), 1], [gen.vox(3.6, { f: [[0, 120], [0.4, 118], [1, 38]], F: [[1200, 200, 1], [2600, 300, 0.6]], n: 0.1, r: 0.9, rf: 60, j: 0.02, e: [[0, 0], [0.1, 0.5], [0.6, 0.6], [1, 0]], d: 5 }), 0.3, 0.3], [gen.clicks(1.8, 12, { lo: 700, hi: 3200, len: 0.08 }), 0.4, 2]),
    roar: () => gen.mix([gen.vox(2.7, { f: [[0, 58], [0.2, 98], [0.6, 84], [1, 42]], F: OO, n: 1.1, r: 0.85, rf: 27, j: 0.07, e: [[0, 0], [0.12, 0.9], [0.4, 1], [0.8, 0.8], [1, 0]], d: 5, low: 1 }), 1], [gen.vox(2.5, { f: [[0, 60], [1, 60]], F: [[1500, 260, 1], [3000, 380, 0.6]], n: 0.2, r: 1, rf: 120, j: 0.01, e: [[0, 0], [0.3, 0.6], [1, 0]], d: 5 }), 0.22]),
    charge: () => gen.mix([gen.vox(2.1, { f: [[0, 60], [0.6, 120], [1, 240]], F: [[600, 200, 0.8], [1800, 300, 1], [3600, 500, 0.6]], n: 0.15, r: 0.9, rf: 120, j: 0.01, e: [[0, 0.1], [0.5, 0.5], [0.97, 1], [1, 0]], d: 4 }), 1], [gen.hiss(2.1, { bp: [[0, 900], [1, 6200]], w: 900, e: [[0, 0], [0.6, 0.3], [0.97, 1], [1, 0]] }), 0.35]),
    zap: () => gen.mix([gen.hiss(0.9, { bp: [[0, 5200], [0.2, 2600], [1, 500]], w: 3000, e: [[0, 0], [0.01, 1], [0.15, 0.5], [1, 0]] }), 1], [gen.vox(0.7, { f: [[0, 90], [1, 34]], F: OO, n: 0.4, r: 0.3, rf: 50, j: 0.02, e: [[0, 0], [0.02, 1], [1, 0]], d: 3, low: 1 }), 0.8], [gen.clicks(0.8, 8, { lo: 1800, hi: 5200, len: 0.05, at: k => k * k }), 0.35]),
    creak: () => gen.mix([gen.vox(1.3, { f: [[0, 210], [0.3, 330], [0.55, 270], [1, 190]], F: [[900, 160, 1], [2100, 240, 0.7], [3500, 400, 0.4]], n: 0.15, r: 0.5, rf: 38, j: 0.05, e: [[0, 0], [0.2, 0.7], [0.75, 0.9], [1, 0]], d: 2 }), 0.7], [gen.clicks(1.2, 5, { lo: 260, hi: 1100, len: 0.14 }), 0.8]),
    glass: () => gen.mix([gen.clicks(1.5, 34, { lo: 2200, hi: 7600, len: 0.07, at: k => k * k }), 1], [gen.clicks(0.9, 5, { lo: 170, hi: 800, len: 0.16, at: k => k * 0.4 }), 0.9], [gen.hiss(0.6, { bp: [[0, 5200], [1, 3000]], w: 3000, e: [[0, 0], [0.02, 1], [1, 0]] }), 0.4])
  },
  pm: { weak: 2.7, iron: 1, head: 1.35, torso: 0.75 },
  onHit(n, u, part) { if (part === 'weak') { if (isOpen(u)) { u.vHit = G.t; return 1; } tip1('nnshut', '跑馬燈擋著心臟。等牠閃完光、燈暗掉再打！', 3); return 0.09; } if (part === 'iron') return 0.3; return 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (part === 'iron' || (part === 'weak' && !isOpen(u))) { BS.hitMetal(n, x, y, z, dx, dz); if (Math.random() < 0.35) glass(x, y, z, 4, 2.4); return; } BS.gush(n, x, y, z, dx, dz, dmg); },
  noHole: part => part === 'iron' || part === 'weak',
  attacks: [
    { k: 'flash', dur: 5, min: 3.5, max: 12, face: 0.4, cd: [1.6, 2.8], own: [10, 15], first: [2, 5], w: 1.6, lock: 0.14, turn: [0.14, 1.2], los: true, start(n) { snd('neon_charge', n, { v: 1, must: true, far: 70 }); }, hits: [[0.41, flash], [0.47, n => snd('neon_creak', n, { v: 0.9, r: 0.85, far: 50 })], [0.955, n => snd('neon_creak', n, { v: 0.7, r: 1.2, far: 40 })]], tip: '胸口越來越亮！快轉身背對牠，或跑到旁邊' },
    { k: 'toss', dur: 3.3, min: 9, max: 32, face: 0.6, cd: [1.6, 3], own: [8, 12], first: [1, 4], lock: 0.56, turn: [0.56, 0.9], los: true, when: (n, u) => u.rig.st.mg >= 1, hits: [[0.28, (n, u) => { const q = u.rig.at('spine2', STUB, M1); snd('neon_creak', n, { v: 1, must: true, far: 60 }); BS.gush(n, q.x, q.y, q.z, 0, 0, 30); glass(q.x, q.y, q.z, 8, 2.5); }], [0.645, throwSign]], tip: '牠把招牌拔下來了，準備躲開！' },
    { k: 'slam', dur: 2.7, min: 2.6, max: 7.6, face: 0.45, cd: [1.6, 3], own: [4, 8], first: [0, 2], lock: 0.19, turn: [0.19, 1.6], start(n) { snd('bgrunt', n, { v: 0.9, r: 0.7, far: 60 }); }, hits: [[0.547, (n, u) => { const a = u.rig.pt('finL', M1), b = u.rig.pt('finR', M2); BS.smash(n, (a.x + b.x) / 2, (a.z + b.z) / 2, 3.1, 1.5, '被兩隻拳頭砸到了！', { snd: ['crack', 0.65, 0.9] }); }]], tip: '牠兩隻手舉起來了，往旁邊跑！' },
    { k: 'slash', dur: 3, min: 0, max: 5.8, face: 0.8, cd: [1.6, 3], own: [4, 7], first: [0, 2], lock: 0.2, turn: [0.2, 1.1], start(n) { snd('neon_creak', n, { v: 1, must: true, far: 50 }); }, hits: [[0.58, n => BS.sweep(n, 6.2, -1, 26, 11, '被招牌掃到了！', 1.05, 3.4)]], tick(n, u, a, A, dt) { const V = VF(); if (V && V.puff && A.u > 0.5 && A.u < 0.66 && Math.random() < dt * 50) { const p = u.rig.at('blade', BTIP, M1); if (p.y - u.rig.y < 1.6) spark(V, p, 1); } return 0; }, tip: '手臂上的招牌轉出來了，快往後退！' }
  ],
  onMake(n, u) { u.rig.mat = u.inst.mat; u.rig.inst = u.inst; LIVE.add(n); },
  onDie(n, u) { dying(n, u); },
  fx(n, u, dt, q, V) {
    const r = u.rig, st = r.st; if (st.dead || !V || !V.puff) return; const go2 = k => Math.random() < dt * k * q;
    /* 斷掉的電線頭、破掉的燈箱偶爾冒火花（不照亮整個畫面） */
    if ((u.spT = (u.spT || R(1, 3)) - dt) <= 0) { u.spT = R(1.6, 4.5); const T = st.ropes.find(t => t.nm === 'cabA'); if (Math.random() < 0.6 && T && T.init) { const k = T.n * 3; M1.x = T.P[k]; M1.y = T.P[k + 1]; M1.z = T.P[k + 2]; } else r.at('signB', [-1.1, 7.1, -0.4], M1); spark(V, M1, 1); if (u.dP < 25) Sfx.noise(0.06, 0.12 * Sfx.vol(n.x, n.z), 3600, 'highpass'); }
    const A = r.act; if (A && A.k === 'flash' && A.u < 0.41 && go2(30 * A.u)) spark(V, r.at('panel', [R(-1, 1), Math.random() < 0.5 ? 5.12 : 5.88, 1.38], M1), 0.8);
    if (isOpen(u) && go2(14)) { const p = r.at('spine2', [R(-0.4, 0.5), 5.2, 1.05], M1); BS.gush(n, p.x, p.y, p.z, -fwd(n).x * 0.3, -fwd(n).z * 0.3, 6); }
    if (go2(1.2)) { const p = r.at('spine1', [-0.42, 5.1, -1.2], M1); V.puff('smoke', { x: p.x, y: p.y, z: p.z, vx: R(-0.2, 0.2), vy: R(0.4, 0.9), vz: R(-0.2, 0.2), life: R(1.4, 2.4), s0: 0.2, s1: 1, a0: 0.16, a1: 0, fadeIn: 0.1, drag: 0.6, buoy: 0.4, c0: 0x8a8680, c1: 0x9a9690 }); }
  },
  test() {}
});
BM.neon.seen = seen;
})();
