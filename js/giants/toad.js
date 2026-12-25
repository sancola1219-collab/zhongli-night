'use strict';
/* 埤塘屍蟾（toad）：從埤塘爬上來的大蟾蜍屍體，坐著約 5 公尺高、9 公尺長。雕塑在 tools/undead/giants/toad.js。
   前半是動作（看模型的工具也會載入），後半是行為。
   招式：喉嚨鼓大 → 舌頭射出來把人黏住拉進嘴裡（可以掙脫）、蹲低跳起來整隻壓下、背上膿包鼓起來爆開噴酸、大叫一聲把前面的人震退。
   平常慢慢爬（BM.quad 的步法，肚子拖在地上），追遠的目標用一下一下的小跳（hop）。
   弱點：喉囊。鼓起來的時候打最痛，打夠多會漏氣、招式中斷、趴下去喘。
   腳：四隻腳的關節自己算（quad 只會前後彎，蟾蜍的手肘往外後、膝蓋往外前）；手掌腳掌踩下去就釘在地上，轉身也不跟著轉。
   出招時（MAN）步法停掉：站著的招式腳離家太遠才自己補一步（shuffle），跳的時候四隻腳照 jump 擺。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.quad) return;
const { smooth, lerp, sat, clamp, frac } = BM.u, sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, hyp = Math.hypot, PI = Math.PI, atan2 = Math.atan2;
const pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u)), angd = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const PIV = [0, 1.7, -1.5], NT = 12;
/* 跳：進度 a 起跳、b 落地，跳多高（公尺） */
const LEAP = { dur: 3.3, a: 0.36, b: 0.665, H: 4.4, big: 1 }, HOP = { dur: 1.5, a: 0.33, b: 0.68, H: 1.35, big: 0.62 };
const TDUR = 4.1, FIRE = 0.3, CHEW = 0.55, FLY = 27, POP = 0.45, YELL = 0.44; // 舌頭射出去、膿包爆開、大叫的進度；舌頭每秒飛幾公尺

/* ================= 腳 ================= */
const FI = { LH: 0, RH: 1, LF: 2, RF: 3 }, FN = ['LH', 'RH', 'LF', 'RF'];
/* 腳的家往外 ox、往前 oz → 世界座標 */
const spot = (r, ft, ox, oz) => { const c = cos(r.yaw), s = sin(r.yaw), sg = ft.home[0] > 0 ? 1 : -1, x = (ft.home[0] + sg * ox) * r.s, z = (ft.home[1] + oz) * r.s; return [r.x + c * x + s * z, r.z - s * x + c * z]; };
const land = (r, ft, w) => { ft.x = w[0]; ft.z = w[1]; ft.y = r.gy(w[0], w[1]); ft.sw = false; ft.s = 0; ft.bd = undefined; ft.au = null; };
/* 站著出招：腳離家太遠（轉身對準的時候）就補一步，一次最多兩隻，而且不會是同一邊 */
function shuffle(r, dt, lim, T) {
  let up = 0; for (const f of r.feet) if (f.au) up++;
  for (const f of r.feet) {
    if (f.au) { const a = f.au; a.t += dt; const u = min(1, a.t / a.T), w = spot(r, f, 0, 0); if (u >= 1) { land(r, f, w); r.landed.push(f); continue; } const e = smooth(0.05, 0.92, u); f.x = lerp(a.x, w[0], e); f.z = lerp(a.z, w[1], e); f.y = lerp(a.y, r.gy(w[0], w[1]), e) + 0.42 * r.s * sin(PI * u); f.s = u; f.sw = true; continue; }
    const w = spot(r, f, 0, 0), d = hyp(f.x - w[0], f.z - w[1]), g = f.y - r.gy(f.x, f.z); if ((up < 2 && d > lim * r.s) || g > 0.05) { f.au = { t: 0, T: T || 0.34, x: f.x, y: f.y, z: f.z }; f.sw = true; up++; }
  }
}
/* 一隻腳：從現在踩的位置算出肩膀／大腿、手肘／膝蓋、手腕／腳跟。手掌永遠跟地面平（bend＝往後收多少） */
const FR = new Float64Array(9), F2 = new Float64Array(9);
function poleOf(d, ch) { const k = d.tdPole || (d.tdPole = {}); if (k[ch[0]]) return k[ch[0]]; const J = d.J, p = i => [J[i * 3], J[i * 3 + 1], J[i * 3 + 2]], a = p(ch[0]), b = p(ch[1]), c = p(ch[2]), u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2), q = v.map((x, i) => x - u[i] * t), l = hyp(...q); return k[ch[0]] = q.map(x => x / l); }
function leg(r, ft, X, dt) {
  const ch = ft.ch, hind = ft.L.hind, s = r.s, st = r.st, d = r.def; if (ft.cl >= 0) { const p = r.p, cl = ft.cl; r.rot(cl, 0, 0, 0); r.fk(cl); r.inheritRaw(ch[0]); const q = ch[0] * 3, lz = (ft.x - p[q]) * sin(r.yaw) + (ft.z - p[q + 2]) * cos(r.yaw), a = atan2(lz - 1.3 * s, max(0.6, p[q + 1] - ft.y)); r.rot(cl, 0, clamp(-a * 0.3, -0.4, 0.4), 0); r.fk(cl); r.done[cl] = 1; }
  r.inheritRaw(ch[0]); if (ft.yw === undefined || r.first) ft.yw = r.yaw; const dy = angd(r.yaw - ft.yw); if (ft.sw) ft.yw += dy * (1 - exp(-dt * 11)); else if (abs(dy) > 0.75) ft.yw += dy - clamp(dy, -0.75, 0.75);
  const sw1 = ft.sw && ft.bd === undefined ? sin(PI * ft.s) : 0, sg0 = ft.home[0] > 0 ? 1 : -1, arc = hind ? 0 : 0.46 * sw1 * s; /* 前手繞過下巴 */
  const b = ft.bd !== undefined ? ft.bd : ft.sw ? (hind ? 0.2 * sw1 : 0.34 * pulse(ft.s, 0, 0.2, 0.28, 0.55) - 0.34 * pulse(ft.s, 0.4, 0.66, 0.8, 1)) : 0, yw = ft.yw + (ft.tw || 0); BM.m.eul(FR, 0, yw, b, ft.rl || 0); BM.m.eul(F2, 0, yw, b * 1.55, ft.rl || 0); const tp = ft.tip, g3 = ch[3] * 3, J = d.J, ty0 = tp ? (F2[3] * (tp[0] - J[g3]) + F2[4] * (tp[1] - J[g3 + 1]) + F2[5] * (tp[2] - J[g3 + 2])) * s * (hind ? 1.3 : 1.1) + ft.y + ft.h0 * s - r.gy(ft.x, ft.z) : 1, up = max(0, (0.05 + (ft.sw && ft.bd === undefined ? 0.36 * sin(PI * ft.s) : 0)) * s - ty0); /* 手指、腳趾最後才離地：手掌先抬，指尖不會插進地裡 */ const h = ft.hko, ax = (FR[0] * h[0] + FR[1] * h[1] + FR[2] * h[2]) * s, ay = (FR[3] * h[0] + FR[4] * h[1] + FR[5] * h[2]) * s, az = (FR[6] * h[0] + FR[7] * h[1] + FR[8] * h[2]) * s;
  const P = poleOf(d, ch), F = st.F, dp = ft.dp || 0, p0 = P[0] * (1 + dp), p1 = P[1] * (1 - dp) - 0.25 * dp - 2.4 * (ft.dn || 0), p2 = P[2] * (1 - 0.6 * dp) - (hind ? 0 : 0.5 * sw1 + 0.5 * (ft.el || 0)), pe = hind ? sg0 * 0.75 * sw1 : sg0 * (1.0 * sw1 + 0.8 * (ft.el || 0)), pd = hind ? -0.45 * sw1 : -0.35 * sw1 - 0.3 * (ft.el || 0);
  const q0 = p0 + pe, q1 = p1 + pd, wx = F[0] * q0 + F[1] * q1 + F[2] * p2, wy = F[3] * q0 + F[4] * q1 + F[5] * p2, wz = F[6] * q0 + F[7] * q1 + F[8] * p2, axo = cos(r.yaw) * sg0 * arc, azo = -sin(r.yaw) * sg0 * arc, kn = ch[1] * 3, solve = k => { r.inheritRaw(ch[0]); r.ik2(ch[0], ch[1], ch[2], ft.x + ax + axo, ft.y + up + ft.h0 * s + ay, ft.z + az + azo, wx * (1 - k * 0.6), wy * (1 - k * sat((ft.dn || 0) * 3)) + 1.6 * k, wz * (1 - k * 0.6)); return r.p[kn + 1] - r.gy(r.p[kn], r.p[kn + 2]) - (hind ? 0.5 + (st.dead ? 0.32 * smooth(0.9, 1.5, st.deadT) : 0) : 0.36) * s; };
  if (solve(0) < 0) { let a = 0, c = 1; for (let i = 0; i < 5; i++) { const m = (a + c) / 2; if (solve(m) < 0) a = m; else c = m; } solve(c); } // 膝蓋、手肘不會插進地裡
  for (let q = 0; q < 9; q++) { r.R[ch[2] * 9 + q] = FR[q]; r.R[ch[3] * 9 + q] = F2[q]; } r.fk(ch[3]); for (const k of ch) r.done[k] = 1;
}

/* ================= 出招的姿勢 =================
   X.inf 喉囊鼓多大（1＝平常）、X.hd 頭往下（－往上）、X.hy 頭往左、X.pus 膿包多大、X.eye 眼睛縮進去多少 */
function jump(r, A, X, K) {
  const u = A.u, D = A.dur, B = K.big, t = A.t, c = smooth(0.01, K.a * 0.62, u) * (1 - smooth(K.a - 0.016, K.a + 0.02, u)), q = sat((u - K.a) / (K.b - K.a)), H = A.H || K.H, tl = (u - K.b) * D, air = u >= K.a && u < K.b, lift = air ? H * 4 * q * (1 - q) : 0;
  // 蹲：重心往後坐、越壓越低、最後抖一下；起跳：前半身先抬起來；空中：慢慢放平；落地：整隻壓扁再彈回來
  const tr = B > 0.9 ? sin(t * 38) * 0.012 * smooth(K.a * 0.55, K.a * 0.9, u) * c : 0; X.crouch += B * 1.05 * c + tr; X.fwd += -0.95 * B * c + 0.4 * B * pulse(q, 0, 0.08, 0.3, 0.7) * (air ? 1 : 0); X.rear += air ? B * (0.42 * pulse(q, -0.08, 0.08, 0.3, 0.66)) : 0; X.pit += 0.1 * B * c + (air ? 0.2 * B * pulse(q, 0.55, 0.82, 0.93, 1.02) : 0); X.lift += lift * r.s; X.sq = 0.3 * B * c; X.flat = c;
  for (const f of r.feet) f.el = c * B; /* 蹲到底：手肘往外張 */
  if (tl > 0) { const hd = B > 0.9 ? 0.2 : 0.11, h = tl < 0.07 ? tl / 0.07 : tl < hd ? 1 : exp(-(tl - hd) * (B > 0.9 ? 3.2 : 5.5)) * (0.78 + 0.22 * cos((tl - hd) * 9)); /* 壓到最扁停一下再撐起來 */ X.crouch += B * 0.95 * h; X.pit += 0.1 * B * h; X.fwd += 0.16 * B * h; }
  X.hd = 0.13 * B * c - (air ? 0.2 * pulse(q, 0, 0.12, 0.4, 0.8) - 0.02 * pulse(q, 0.6, 0.9, 1, 1.1) : 0) + (tl > 0 ? 0.1 * B * pulse(tl, 0.02, 0.12, 0.2, 0.6) : 0); X.ns = 70; X.near = u > K.a ? 1 : 0; X.inf = 1 + 0.3 * c + (air ? 0.3 * (1 - 0.4 * q) : 0) + (tl > 0 ? 0.45 * B * pulse(tl, 0, 0.08, 0.14, 0.6) : 0); X.jaw = [tl > 0 ? 0.32 * B * pulse(tl, 0, 0.06, 0.16, 0.45) : air ? 0.12 * B : 0.02]; X.eye = tl > 0 ? pulse(tl, 0, 0.05, 0.2, 0.6) : 0.5 * c;
  if (!air) { if (tl > 0 && !A.ld) { A.ld = 1; for (const f of r.feet) { land(r, f, spot(r, f, 0, 0)); f.yw = r.yaw; r.landed.push(f); } r.st.sqV = (r.st.sqV || 0) + 3.2 * B; r.st.rbV = (r.st.rbV || 0) + 2.6 * B; } if (tl > 0.5 || u < K.a * 0.8) shuffle(r, X.dt, 0.7); return; }
  const W = A.lp || (A.lp = r.feet.map(f => { const o = { x: f.x, y: f.y - r.gy(f.x, f.z), z: f.z }; f.au = null; return o; })), g = r.gy(r.x, r.z);
  r.feet.forEach((f, i) => { const hd = f.L.hind, o = W[i], a = hd ? [-0.75, -4.1 * (0.5 + 0.5 * B), lift * 0.86 + 0.1, 1.75] : [0.3, -1.2 * B, lift + 0.9, 0.5], e = hd ? [0.1, 0.55, lift * 0.6 + 0.2, 0.2] : [0.3, 1.45 * B, lift * 0.72, -0.4], /* 離地：後腿整條往後蹬直、前手收在身體旁邊；最高點收腿；落地前前手往前伸去撐 */ k1 = hd ? smooth(0.03, 0.2, q) : smooth(0.0, 0.16, q), k2 = hd ? smooth(0.38, 0.72, q) : smooth(0.34, 0.68, q), k3 = smooth(0.84, 1, q), w = spot(r, f, lerp(lerp(a[0], e[0], k2), 0, k3), lerp(lerp(a[1], e[1], k2), 0, k3)), h = lerp(a[2], e[2], k2) * r.s;
    f.x = lerp(o.x, w[0], k1); f.z = lerp(o.z, w[1], k1); f.y = lerp(r.gy(f.x, f.z) + o.y, g + h, k1); f.sw = true; f.s = 0; f.bd = lerp((hd ? 0.9 * smooth(0, 0.06, q) : 0), lerp(a[3], e[3], k2) * (1 - k3), k1); f.el = hd ? 0 : 0.5 * k2; });
}
function act(r, A, X) {
  const u = A.u, t = A.t, sd = A.side || 1, st = r.st, v = X.v, dt = X.dt; X.inf = 1; X.hd = 0; X.hy = 0;
  if (A.k === 'die') return fall(r, A, X, t);
  if (A.k === 'idle') { // 爬：一步一沉，重心壓到踩著的那一邊，肩膀左右扭；站著：喘、偶爾挪重心
    const w = smooth(0.12, 0.7, v), p = 2 * PI * st.ph, k = 1 - w; X.lift += (0.1 * w + 0.075 * w * cos(2 * p + 0.5)) * r.s; X.rol += 0.062 * w * sin(p - 0.7) + 0.012 * k * sin(st.breath * 0.6); X.spineYaw += 0.085 * w * sin(p + 0.3); X.fwd += 0.13 * w * sin(2 * p + 1.1); X.pit += 0.028 * w * sin(2 * p) - 0.012 * k * sin(st.breath * 1.1); X.hd = 0.07 * w * sin(2 * p + 2.4); X.hy = -0.05 * w * sin(p + 0.3); X.crouch += 0.05 * k * (0.5 + 0.5 * sin(st.breath * 1.1)); return;
  }
  if (A.k === 'leap') return jump(r, A, X, LEAP); if (A.k === 'hop') return jump(r, A, X, HOP);
  shuffle(r, dt, 0.8);
  if (A.k === 'tongue') { // 往後坐、喉嚨鼓起來 → 頭甩出去、嘴張開、舌頭射出去 → 黏住往回拉 → 合嘴、往上仰、吞
    const w = pulse(u, 0.0, 0.2, FIRE - 0.035, FIRE), go = pulse(u, FIRE - 0.025, FIRE + 0.012, FIRE + 0.06, FIRE + 0.17), L = r.lick || {}, on = L.s >= 1 && L.s <= 3, pull = A.got ? pulse(L.bk || 0, 0, 0.12, 0.9, 1) * (L.s === 3 ? 1 : 0) : 0, sh = sin(t * 13) * pull;
    if (L.s === 4 && A.end === undefined) A.end = t; const te0 = A.end === undefined ? -1 : t - A.end, chew = A.got && te0 >= 0 && te0 < CHEW ? 1 : 0, te = A.got ? te0 - CHEW : te0, gulp = A.got && te >= 0 ? 1 : 0, bite = chew ? 0.5 - 0.5 * cos(te0 / CHEW * PI * 6) : 0;
    X.fwd += -0.72 * w + 0.85 * go - 0.4 * pull; X.crouch += 0.2 * w + 0.22 * go + 0.2 * pull; X.rear += 0.1 * w - 0.03 * go; X.pit += 0.07 * go; X.rol += 0.025 * sh + 0.05 * chew * sin(te0 * 23); X.spineYaw += 0.05 * sh; X.ns = 85; if (chew) X.hy = 0.13 * sin(te0 * 23); X.hd = -0.2 * w + 0.1 * go - 0.06 * pull - (gulp ? 0.42 * pulse(te, 0.05, 0.25, 0.4, 0.7) : 0);
    X.inf = 1 + 0.78 * w - 0.32 * smooth(FIRE - 0.02, FIRE + 0.02, u) * (1 - smooth(0.85, 0.97, u)) + (gulp ? 0.75 * pulse(te, 0.18, 0.32, 0.36, 0.6) : 0) + w * 0.03 * sin(t * 34); X.eye = gulp ? pulse(te, 0.02, 0.14, 0.35, 0.6) : 0.3 * go;
    X.jaw = [chew ? 0.42 + 0.5 * bite : u > FIRE - 0.03 && te < 0 ? 1.0 - 0.18 * pull : te >= 0 && te < 0.55 && A.got ? 0.26 * max(0, sin((te - 0.12) * 17)) * (te > 0.12 ? 1 : 0) : 0]; X.js = 1; if (on) X.lick = 1;
  } else if (A.k === 'burst') { // 弓背、抖、膿包一顆一顆鼓起來 → 一起爆開、整隻往下一沉 → 甩甩身體
    const w = smooth(0, 0.3, u) * (1 - smooth(POP, POP + 0.03, u)), hit = pulse(u, POP, POP + 0.03, POP + 0.08, 0.8), sh = pulse(u, 0.68, 0.74, 0.86, 0.95), tm = smooth(0.12, 0.4, u) * (1 - smooth(POP, POP + 0.02, u)); X.crouch += 0.34 * w + 0.42 * hit + 0.02 * tm * sin(t * 44); X.rol += 0.018 * tm * sin(t * 41) + 0.06 * sh * sin(t * 15); X.pit += 0.06 * w; X.hd = 0.2 * w - 0.32 * pulse(u, POP, POP + 0.03, POP + 0.1, 0.72); X.ns = 80; X.jaw = [0.75 * pulse(u, POP, POP + 0.03, 0.6, 0.72)]; X.inf = 1 - 0.18 * w + 0.35 * hit; X.eye = max(w * 0.8, hit); X.pus = u < POP ? 1 + 1.25 * smooth(0.02, POP * 0.92, u) + 0.05 * tm * sin(t * 30) : 0.3; X.hy = 0.12 * sh * sin(t * 15);
  } else if (A.k === 'bellow' || A.k === 'croak') { // 吸氣：前半身撐高、喉嚨鼓到最大 → 頭往前壓、嘴張到底，整個喉嚨在抖
    const big = A.k === 'bellow' ? 1 : 0.6, w = pulse(u, 0.0, 0.3, YELL - 0.02, YELL + 0.02), op = pulse(u, YELL - 0.01, YELL + 0.025, 0.74, 0.86), vb = sin(t * 46) * op; X.rear += (0.17 * w + 0.13 * op) * big; X.fwd += (-0.5 * w + 0.56 * op) * big; X.crouch += -0.12 * w * big + 0.1 * op * big + 0.012 * vb; X.hd = (-0.3 * w - 0.46 * op) * big + 0.012 * vb; X.hy = 0.07 * op * big * sin(t * 5.5); X.ns = 75; X.jaw = [op * big]; X.inf = 1 + 0.8 * w * (big < 1 ? 0.85 : 1) + (0.42 + 0.05 * sin(t * 46) - 0.35 * smooth(YELL, 0.8, u)) * op; X.inhale = w; X.rol += 0.006 * vb; X.eye = 0.5 * op;
  } else if (A.k === 'stagger') { // 漏氣：喉嚨癟掉、前腳一軟、下巴差點碰地，再撐起來
    const k = pulse(u, 0, 0.12, 0.45, 1), h = pulse(u, 0, 0.05, 0.08, 0.3); X.fwd -= 0.3 * h * (A.back || 1); X.crouch += 0.62 * k; X.pit += 0.09 * k; X.rol -= sd * 0.09 * k; X.hd = -0.4 * h + 0.24 * k; X.hy = sd * 0.25 * k + 0.1 * sin(t * 9) * k; X.jaw = [0.5 * k]; X.inf = 1 - 0.38 * k; X.ns = 70; X.eye = k;
  }
}
/* 這些招式步法停掉、腳自己擺 */
const MAN = { tongue: 1, leap: 1, hop: 1, burst: 1, bellow: 1, croak: 1, stagger: 1, die: 1 }, STAND = { f: () => 0.4, duty: 1, off: { LH: 0, RH: 0, LF: 0, RF: 0 }, lift: 0, bob: 0 };

/* ================= 舌頭 =================
   根部黏在下巴前緣，舌尖平常往喉嚨收；射出去時一節一節拉長（皮會跟著拉細）。回傳舌尖該在哪裡、s：1 飛出去 2 停住 3 收回來 4 收完 */
const TO = {}, RT = [0, 2.74, 4.74]; // 下嘴唇上面那一點：舌頭一定從這裡翻出去
const HOLD = [0.1, 2.42, 5.02]; // 拉回來的人停在嘴唇前面
function lick(r, A) {
  const L = r.lick || (r.lick = {}), tf = A.t - FIRE * A.dur, m = r.at('jaw', RT, TO); if (tf < 0) { L.s = 0; L.wr = 0; return L; } const a = A.aim || { x: r.x + sin(r.yaw) * 10, y: r.gy(r.x, r.z), z: r.z + cos(r.yaw) * 10 };
  if (!L.o || L.A !== A) { L.A = A; L.o = { x: m.x, y: m.y, z: m.z }; L.wr = 0; } const ty = r.gy(a.x, a.z) + 1.05, d = hyp(a.x - m.x, ty - m.y, a.z - m.z) || 1, T = A.fly !== undefined ? A.fly : d / FLY, hold = A.got ? 0.2 : 0.1, back = A.got ? A.back || 1 : 0.42;
  const e = { x: a.x, y: ty, z: a.z }; if (tf < T) { const q = tf / T; L.s = 1; L.q = q; L.x = lerp(m.x, e.x, q); L.y = lerp(m.y, e.y, q) + 0.35 * sin(PI * q); L.z = lerp(m.z, e.z, q); return L; }
  if (tf < T + hold) { const q = tf - T; L.s = 2; L.q = 1; L.x = e.x; L.y = e.y + (A.got ? 0 : -0.55 * smooth(0, hold, q)); L.z = e.z; return L; }
  /* 收回來：先繃緊（幾乎不動），再一頓一頓地拖，最後才離地拉到嘴邊 */
  const q = sat((tf - T - hold) / back), k = A.got ? sat(q * q * (1.55 - 0.55 * q) + 0.028 * sin(q * 25) * sin(PI * q)) : 1 - (1 - q) * (1 - q), y0 = e.y - (A.got ? 0 : 0.55); L.bk = q; if (q >= 1) { L.s = 4; L.q = 0; return L; } L.s = 3; L.q = 1 - k; const i = A.got ? r.at('head', HOLD, TO) : r.at('jaw', RT, TO); L.x = lerp(e.x, i.x, k); L.z = lerp(e.z, i.z, k); L.y = A.got ? lerp(r.gy(L.x, L.z) + 1.05, i.y, smooth(0.55, 1, k)) : max(r.gy(L.x, L.z) + 0.25, lerp(y0, i.y, k) - 0.6 * sin(PI * k)); return L;
}
/* 被黏住的人在哪裡、往後仰多少（遊戲和看模型的工具共用）。回傳 { x, y（腳底）, z, lean } */
const HP = {}; function heldAt(r, A, o) {
  const L = r.lick; o = o || {}; if (L.s >= 4) { const te = A.end === undefined ? 0 : A.t - A.end, m = r.at('head', [HOLD[0], HOLD[1], lerp(HOLD[2], 3.7, smooth(0.05, CHEW, te))], HP); o.lean = 1.52 + 0.1 * sin(te * 40); o.x = m.x; o.y = m.y; o.z = m.z; } else { const k = 1 - (L.q === undefined ? 1 : L.q); o.x = L.x; o.y = L.y; o.z = L.z; o.lean = L.s === 3 ? lerp(0.5, 0.72, smooth(0, 0.2, k)) + 0.1 * sin(A.t * 21) + 0.6 * smooth(0.72, 1, k) : 0.35 * (L.wr || 0); }
  /* 腰在舌頭上：往後仰的時候腳往牠那邊滑，腳跟拖在地上 */
  const c = cos(o.lean), n = sin(o.lean), fx = sin(r.yaw), fz = cos(r.yaw); o.x -= fx * n; o.z -= fz * n; o.y -= c; const g = r.gy(o.x, o.z); if (o.y < g + 0.02 || L.s < 3) o.y = g + 0.02; return o;
}
const NP = Array.from({ length: NT + 1 }, () => [0, 0, 0]), CP = Array.from({ length: 8 }, () => [0, 0, 0]), IN = [null, [0, 2.52, 2.5], [0, 2.56, 3.7], RT], NI = 3;
function tongue(r, X, dt, b) {
  const st = r.st, A = r.act, J = r.def.J, t0 = b.tg_0, jw = b.jaw, s = r.s, R = r.R, p = r.p, D = st.dead ? st.fall : null; let L = null, w = 0, out = 1;
  if (A && A.k === 'tongue' && !st.dead) { L = lick(r, A); w = L.s === 1 ? smooth(0, 0.1, L.q) : L.s === 2 ? 1 : L.s === 3 ? (A.got ? 1 : smooth(0, 0.1, L.q)) : L.s === 4 && A.got && A.end !== undefined ? 1 - smooth(0.02, 0.2, A.t - A.end) : 0; if (L.s >= 1) L.wr = clamp((L.wr || 0) + (A.got && L.s < 4 ? dt * 8 : -dt * 7), 0, 1); }
  if (D) { const q = smooth(1.2, 2.7, st.deadT); w = smooth(0, 0.3, q); out = smooth(0.2, 1, q); }
  /* 平常：根部跟著喉嚨、前面跟著下巴。拉出去：根部 → 嘴裡的地板 → 下嘴唇上面 → 外面那一段 */
  const c0 = cos(r.yaw), s0 = sin(r.yaw), m = r.at('jaw', RT, TO), mx = m.x, my = m.y, mz = m.z, tt = A ? A.t : 0, wr = L ? L.wr || 0 : 0, NW = NT - 4; let n = 0, ln = 0; const add = (x, y, z) => { const q = CP[n++]; q[0] = x; q[1] = y; q[2] = z; };
  if (w > 0) { add(mx, my, mz); if (D) { const q = D.side, e = r.at('jaw', [q * 0.12, 2.68, 5.08], TO), x = e.x, y = e.y, z = e.z, g = r.gy(x, z), at = (f, sd, h) => { const X1 = x + s0 * f * s + c0 * q * sd * s, Z1 = z + c0 * f * s - s0 * q * sd * s; add(X1, r.gy(X1, Z1) + h * s, Z1); }; add(x, y, z); add(x + s0 * 0.16, lerp(y, g, 0.5), z + c0 * 0.16); at(0.24, 0.06, 0.17); at(0.62, 0.28, 0.14); at(0.95, 0.72, 0.14); at(1.0, 1.25, 0.13); }
    else { let gx = L.s === 4 ? mx : L.x, gy2 = L.s === 4 ? my : L.y, gz = L.s === 4 ? mz : L.z; if (wr > 0) { const dx = gx - mx, dz = gz - mz, l = hyp(dx, dz) || 1, k = 0.5 * wr; gx += -dz / l * k * -1; gz += dx / l * k * -1; } const d = hyp(gx - mx, gy2 - my, gz - mz), k = min(1.6, d * 0.4), f = r.at('jaw', [0, RT[1] - 0.02, RT[2] + 1], TO), ux = f.x - mx, uy = f.y - my, uz = f.z - mz; for (let i = 1; i <= 7; i++) { const q = i / 7, h0 = (1 - q) * (1 - q), h1 = 2 * q * (1 - q), h2 = q * q; add(h0 * mx + h1 * (mx + ux * k) + h2 * gx, h0 * my + h1 * (my + uy * k * 0.6 + 0.1) + h2 * gy2, h0 * mz + h1 * (mz + uz * k) + h2 * gz); } }
    for (let i = 1; i < n; i++) ln += hyp(CP[i][0] - CP[i - 1][0], CP[i][1] - CP[i - 1][1], CP[i][2] - CP[i - 1][2]); }
  const pt = (d, o) => { for (let i = 1; i < n; i++) { const a = CP[i - 1], e = CP[i], l = hyp(e[0] - a[0], e[1] - a[1], e[2] - a[2]); if (d <= l || i === n - 1) { const f = l ? min(1, d / l) : 0; for (let k = 0; k < 3; k++) o[k] = lerp(a[k], e[k], f); return o; } d -= l; } return o; }, E = TE, wv = D ? 0 : L && L.s === 1 ? 0.3 : L && L.s === 3 ? (A.got ? 0.05 : 0.16) : 0.06, last = lerp(NT, NW, wr);
  for (let i = 0; i <= NT; i++) {
    const q = i < NT ? [J[(t0 + i) * 3], J[(t0 + i) * 3 + 1], J[(t0 + i) * 3 + 2]] : r.def.meta.tip['tg_' + (NT - 1)], kj = smooth(1.5, 2.7, q[2]), h = r.at('head', q, TO); let x = h.x, y = h.y, z = h.z; const o = r.at('jaw', q, TO); x = lerp(x, o.x, kj); y = lerp(y, o.y, kj); z = lerp(z, o.z, kj);
    if (w > 0) { if (i > 0 && i <= NI) { const e = r.at('jaw', IN[i], TO); E[0] = e.x; E[1] = e.y; E[2] = e.z; } else if (i === 0) { E[0] = x; E[1] = y; E[2] = z; } else { const f = min(1, (i - NI) / (last - NI)); pt(ln * f * out, E); if (!D) { const e = sin(PI * f), k = wv * e * min(1, ln * 0.25) * sin(f * 11 - tt * 24), sg = (L.s === 3 && A.got ? 0.012 : 0.03) * ln * e; E[0] += c0 * k; E[2] -= s0 * k; E[1] += k * 0.6 - sg; E[1] = max(E[1], r.gy(E[0], E[2]) + 0.13 * s); }
        /* 捲住人：最後四節繞著腰轉一圈 */
        if (wr > 0 && i >= NW) { const dx = L.x - mx, dz = L.z - mz, l = hyp(dx, dz) || 1, fx = dx / l, fz = dz / l, a = -0.5 * PI + (i - NW) / (NT - NW) * 1.72 * PI * wr, rr = 0.36 - 0.015 * (i - NW), qx = L.x + (fx * sin(a + PI / 2) + -fz * -cos(a + PI / 2)) * rr, qz = L.z + (fz * sin(a + PI / 2) + fx * -cos(a + PI / 2)) * rr; E[0] = lerp(E[0], qx, wr); E[2] = lerp(E[2], qz, wr); E[1] = lerp(E[1], L.y + 0.05 * (i - NW) - 0.08, wr); } }
      x = lerp(x, E[0], w); y = lerp(y, E[1], w); z = lerp(z, E[2], w); }
    NP[i][0] = x; NP[i][1] = y; NP[i][2] = z;
  }
  const j9 = jw * 9, th = w > 0 ? D ? 0.92 : clamp(2.4 / (1 + ln * 0.2), 0.55, 1) : 1;
  for (let i = 0; i < NT; i++) {
    const n9 = t0 + i, a = NP[max(0, i - 1)], c = NP[i + 1], q = n9 * 9, tw = wr * w * smooth(NW - 3, NW, i); let tx = c[0] - a[0], ty = c[1] - a[1], tz = c[2] - a[2], l = hyp(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; /* 舌頭的寬邊：平常是左右，捲人的那幾節轉成上下 */ const X0 = lerp(R[j9], 0, tw), X1 = lerp(R[j9 + 3], 1, tw), X2 = lerp(R[j9 + 6], 0, tw), k = X0 * tx + X1 * ty + X2 * tz; let ax = X0 - tx * k, ay = X1 - ty * k, az = X2 - tz * k; l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const ux = ty * az - tz * ay, uy = tz * ax - tx * az, uz = tx * ay - ty * ax;
    R[q] = ax; R[q + 3] = ay; R[q + 6] = az; R[q + 1] = ux; R[q + 4] = uy; R[q + 7] = uz; R[q + 2] = tx; R[q + 5] = ty; R[q + 8] = tz; p[n9 * 3] = NP[i][0]; p[n9 * 3 + 1] = NP[i][1]; p[n9 * 3 + 2] = NP[i][2];
    const f = (i - NI) / (NT - NI), mid = w > 0 && !D && i > NI ? 1 - (L && L.s === 3 && A.got ? 0.42 : 0.2) * sin(PI * sat(f * (wr > 0.5 ? 1.45 : 1.1))) : 1; r.sc[n9] = i <= 1 ? 1 : i >= NT - 3 ? lerp(1, wr > 0.05 ? lerp(1.05, 0.62, wr) : L && L.s === 2 ? 1.3 : 1.08, D ? 0 : w) : lerp(1, th * mid, w); r.done[n9] = 1;
  }
}
const TE = [0, 0, 0];

/* ================= 倒下 =================
   往後仰、哀叫 → 前腳一軟，胸口和下巴砸在地上、彈一下、喉嚨漏氣 → 後腿往外滑開、整隻歪向一邊攤平 → 嘴巴鬆開、舌頭滑出來 → 喉嚨最後弱弱鼓一下 → 不動。
   身體能壓多低是用模型真正的點算的（肚子那團肉另外貼著地，會被壓扁）。 */
const FT = new Float64Array(9);
function hull(d) { // 軀幹最外面的點（肚子除外）
  if (d.tdHull) return d.tdHull; const A = d.A, b = d.bi, O = []; if (!A || !A.pos || !A.si) return d.tdHull = [[0, 0.7, -0.6], [1.7, 1.2, 0], [-1.7, 1.2, 0], [0, 0.9, -2.9], [0, 1.1, 1.4]];
  const ok = new Set(['pelvis', 'spine', 'spine1', 'spine2', 'clavL', 'clavR', 'neck0'].map(n => b[n])), V = [], P = A.pos; for (let i = 0; i < P.length / 4; i++) { let k = 0, w = 0; for (let j = 0; j < 4; j++) { w += A.sw[i * 4 + j]; if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; } if (ok.has(A.si[i * 4 + k]) && A.sw[i * 4 + k] > w * 0.62) V.push([P[i * 4] / 32767 * d.half + d.c[0], P[i * 4 + 1] / 32767 * d.half + d.c[1], P[i * 4 + 2] / 32767 * d.half + d.c[2]]); }
  const S = new Set(); for (let pit = -0.3; pit < 0.4; pit += 0.1) for (let a = -0.7; a <= 0.71; a += 0.1) { BM.m.eul(FT, 0, 0, pit, a); let m = 1e9, q = 0; for (let i = 0; i < V.length; i++) { const v = V[i], y = FT[3] * v[0] + FT[4] * v[1] + FT[5] * v[2]; if (y < m) { m = y; q = i; } } S.add(q); } for (const i of S) O.push(V[i]); return d.tdHull = O;
}
function lowest(H, pit, rol) { BM.m.eul(FT, 0, 0, pit, rol); let m = 1e9; for (const v of H) { const y = PIV[1] + FT[3] * (v[0] - PIV[0]) + FT[4] * (v[1] - PIV[1]) + FT[5] * (v[2] - PIV[2]); if (y < m) m = y; } return m; }
function fall(r, A, X, t) {
  const st = r.st, D = st.fall, q = D.side, s = r.s, up = pulse(t, 0, 0.3, 0.38, 0.62), k2 = sat((t - 0.42) / 0.46), dn = k2 * k2, b1 = t > 0.88 ? exp(-(t - 0.88) * 5) * abs(sin((t - 0.88) * 9.5)) : 0, k3 = sat((t - 1.0) / 0.85), hd = k3 * k3 * (3 - 2 * k3), ro = t < 1.85 ? 0.34 * sat((t - 1.05) / 0.8) ** 2 : 0.25 + 0.09 * exp(-(t - 1.85) * 2.6) * cos((t - 1.85) * 7.5) - 0.05 * smooth(2.6, 4.2, t), set = smooth(1.7, 3.8, t);
  X.rear = 0.27 * up; X.pit = 0.17 * dn - 0.09 * b1 - 0.1 * hd; X.rol = -q * ro + 0.05 * q * dn * (1 - hd); X.crouch = 0; X.fwd = -0.35 * up + 0.3 * dn; X.spineYaw = q * 0.12 * hd; X.flex = 0;
  const want = 0.1 * up + (-0.5 * dn + 0.32 * b1 - 0.24 * hd - 0.06 * set), floorY = -lowest(hull(r.def), X.pit - X.rear, X.rol) + 0.03; X.lift = max(want, floorY) * s; const k = 0.55 * hd; r.x = D.x + cos(r.yaw) * q * k * s; r.z = D.z - sin(r.yaw) * q * k * s;
  // 腳：前腳往外往前滑開，後腿往外往後攤，膝蓋和手肘倒向地面
  r.feet.forEach((f, i) => { const h = f.L.hind, sg = f.home[0] > 0 ? 1 : -1, near = sg === q ? 1 : 0, e = h ? smooth(1.0, 1.75, t) : smooth(0.5, 0.98, t), w = spot(D.r0, f, h ? 0.95 + 0.1 * near : 0.35 + 1.1 * near, h ? -1.2 - 0.45 * near : 0.7 - 1.1 * near), o = D.ft[i], l = h ? 0 : up * 0.5; f.x = lerp(o[0], w[0], e); f.z = lerp(o[1], w[1], e); const g = r.gy(f.x, f.z); f.y = g + (o[2] - o[3]) * (1 - smooth(0, 0.3, t)) + l * s; f.sw = true; f.s = 0; f.bd = h ? 0.1 * hd : 0.22 * up; f.tw = sg * (h ? 0.5 : 0.35) * e + (h && !near ? 0.16 * pulse(t, 2.5, 2.7, 2.9, 3.6) * sin(t * 13) : 0); /* 最後抽兩下 */ f.dp = h ? hd : 0.75 * dn; f.dn = h ? hd : hd; if (h && !near) { const kick = pulse(t, 2.45, 2.68, 2.78, 3.05); f.y += 0.2 * kick * s; f.bd += 0.3 * kick; } f.rl = 0; });
  X.jaw = [0.95 * pulse(t, 0.02, 0.2, 0.6, 0.86) + 0.24 * smooth(1.25, 1.9, t) + 0.14 * smooth(2.2, 3.6, t)]; X.inf = 1 + 0.55 * pulse(t, 0, 0.25, 0.5, 0.9) - 0.4 * smooth(0.6, 1.3, t) + 0.3 * pulse(t, 2.7, 3.05, 3.15, 3.7); X.hd = -0.5 * up + 0.3 * dn; X.hy = q * (0.2 * smooth(1.2, 1.9, t) + 0.14 * smooth(2.0, 3.6, t)); X.ns = 60; X.pus = 1 - 0.32 * smooth(1.0, 2.4, t); X.sq = 0.16 * pulse(t, 2.7, 3.0, 3.1, 3.6) + 0.1 * pulse(t, 3.9, 4.2, 4.3, 5.0); /* 最後兩口氣，肚子鼓一下 */ X.eye = smooth(0.8, 1.2, t); X.dead = t;
  if (t > 0.88 && !D.h1) { D.h1 = 1; r.stepped = 1; r.landed.push(r.feet[2], r.feet[3]); st.rbV = (st.rbV || 0) + 2.4; st.sqV = (st.sqV || 0) + 2.6; } if (t > 1.8 && !D.h2) { D.h2 = 1; if (r.rag) r.rag.hit = 4; st.rbV = (st.rbV || 0) + 1.5; st.sqV = (st.sqV || 0) + 1.8; }
}
/* 下巴的哪些點不可以穿到地底下 */
const HPT = [[0, 1.98, 4.75], [1.1, 1.98, 4.3], [-1.1, 1.98, 4.3], [1.75, 2.08, 3.4], [-1.75, 2.08, 3.4], [0, 1.95, 3.6]], HO = {};
const clear = r => { let m = 9; for (const q of HPT) { const o = r.at('jaw', q, HO); m = min(m, o.y - r.gy(o.x, o.z)); } return m; };

const LIDA = (() => { const l = hyp(0.62, 0.72); return [0.62 / l, 0, -0.72 / l]; })(); // 眼皮轉動的軸（＝眼睛朝的方向的左右）
/* 每一格：腳、頭、喉囊、肚子、舌頭、膿包、背上的東西 */
function extra(r, X, dt, chain, b) {
  const st = r.st, v = X.v, s = r.s, H = st.heads[0], dead = st.dead, T = r.look, A = r.act; for (const f of r.feet) chain[f.cl >= 0 ? f.cl : f.ch[0]] = () => leg(r, f, X, dt);
  if (!dead) { if (T) { const L = st.lk || (st.lk = { x: T.x, y: T.y, z: T.z }), k = 1 - exp(-dt * 3), n0 = b.neck0 * 3, d = hyp(T.x - r.p[n0], T.z - r.p[n0 + 2]), ty = max(T.y, r.p[n0 + 1] - 0.45 * d), hx = r.p[n0], hy0 = r.p[n0 + 1], hz = r.p[n0 + 2]; L.x += (T.x - L.x) * k; L.y += (ty - L.y) * k; L.z += (T.z - L.z) * k; const a0 = angd(atan2(L.x - hx, L.z - hz) - r.yaw), lm = X.near ? 0.12 : 0.42, a1 = clamp(a0, -lm, lm) * (1 - smooth(1.7, 2.6, abs(a0))), dd = max(6, hyp(L.x - hx, L.z - hz)), HT = st.ht || (st.ht = {}); HT.x = hx + sin(r.yaw + a1) * dd; HT.z = hz + cos(r.yaw + a1) * dd; HT.y = clamp(L.y, hy0 - (X.near ? 0.1 : 0.2) * dd, hy0 + 0.25 * dd); X.headT = [HT]; /* 頭最多轉 24 度、低頭最多 11 度，不夠的靠身體轉 */ } else st.lk = null; for (const f of r.landed) { const k = 0.22 + min(0.25, v * 0.1); st.rbV = (st.rbV || 0) + k * (f.home[0] > 0 ? 1 : -1) * 0.8; st.sqV = (st.sqV || 0) + k * 0.8; } } else X.headP = [[0, 0, 1]];
  /* 脖子、頭、下巴、喉囊 */
  const hd = BM.spr(st, 'hd', X.hd || 0, X.ns || 45, (X.ns || 45) > 60 ? 13 : 11, dt), hy = BM.spr(st, 'hy', X.hy || 0, 45, 11, dt), n0 = b.neck0, hb = b.head, jb = b.jaw, th = b.throat, W = Q.neckW, base = chain[n0];
  st.pump = (st.pump || 0) + dt * (r.alert ? 1.9 : 1.3); const calmK = dead ? 0 : 1 - sat(abs(X.inf - 1) * 3), inf = max(0.5, BM.spr(st, 'inf', (X.inf - 1) + 0.055 * calmK * max(0, sin(st.pump * 2 * PI)), dead ? 40 : 130, dead ? 9 : 14, dt) + 1); st.infN = inf;
  chain[n0] = () => {
    base(); if (X.js) { H.j += clamp((X.jaw[0] || 0) - H.j, -9 * dt, 14 * dt); H.jV = 0; } const pose = e => { r.rot(n0, H.y * W[0] + hy * 0.4, H.p * W[0] + (hd + e) * 0.4, -H.y * W[0] * 0.25); r.fk(n0); r.rot(hb, H.y * W[1] + hy * 0.6, H.p * W[1] + (hd + e) * 0.6, -H.y * W[1] * 0.2 + (dead ? st.fall.side * 0.3 * smooth(1.2, 1.9, st.deadT) : 0)); r.fk(hb); r.rot(jb, 0, max(-0.03, H.j) * Q.jawMax, 0); r.fk(jb); };
    pose(0); const m = clear(r), lay = dead ? smooth(0.6, 1.0, st.deadT) : 0; if (m < 0.03 || lay > 0) { let a = -0.95, c = lay > 0 ? 0.7 : 0; for (let i = 0; i < 8; i++) { const e = (a + c) / 2; pose(e); if (clear(r) < 0.03) c = e; else a = e; } pose(a > 0 ? a * lay : a); }
    r.sc[th] = 1; r.inherit(th); r.done[th] = 1; const e = inf - 1, R9 = r.R, h = th * 9, kx = e > 0 ? 1 + 0.62 * e : inf, kz = e > 0 ? 1 + 0.72 * e : inf; let ky = e > 0 ? 1 + 1.12 * e : inf; const M = [R9[h + 3], R9[h + 4], R9[h + 5]], low = y => { const ax = M[0] * kx * 1.5, ay = M[1] * y * 0.68, az = M[2] * kz * 1.32; return r.p[th * 3 + 1] + (M[1] * y * -0.62 + M[2] * kz * 0.23 - hyp(ax, ay, az)) * s; }, g = r.gy(r.p[th * 3] + (R9[h + 2] * 0.23 - R9[h + 1] * 0.62) * s, r.p[th * 3 + 2] + (R9[h + 8] * 0.23 - R9[h + 7] * 0.62) * s) + 0.03 * s, ky0 = ky;
    for (let i = 0; i < 8 && low(ky) < g && ky > ky0 * 0.5; i++) ky *= 0.92; const m2 = low(ky); if (m2 < g) r.p[th * 3 + 1] += min(g - m2, 0.7 * s); for (let q = 0; q < 3; q++) { R9[h + q * 3] *= kx; R9[h + q * 3 + 1] *= ky; R9[h + q * 3 + 2] *= kz; }
  };
  /* 肚子：一團肥肉拖在地上。身體抬高它就垂、身體壓低它就被壓扁往外擠；走路時慢半拍地晃 */
  const sq = clamp(BM.spr(st, 'sq', X.sq || 0, 85, 6, dt), -0.3, 0.5), bx = BM.spr(st, 'bx', -(st.yr || 0) * 0.12 + X.rol * 0.9, 30, 5, dt);
  chain[b.belly] = () => { const i = b.belly, y3 = i * 3, F = st.F; r.inherit(i); BM.m.eul(FT, 0, r.yaw, X.pit * 0.12, X.rol * 0.16); const fl = smooth(0.25, 1.0, (r.p[y3 + 1] - r.gy(r.p[y3], r.p[y3 + 2])) / s - 1.7); /* 離地了：肚子跟著身體轉，不再壓平 */ for (let q = 0; q < 3; q++) { let l = 0; for (let k = 0; k < 3; k++) { const m = i * 9 + k * 3 + q; r.R[m] = lerp(FT[k * 3 + q], r.R[m], fl * 0.5); l += r.R[m] * r.R[m]; } l = Math.sqrt(l) || 1; for (let k = 0; k < 3; k++) r.R[i * 9 + k * 3 + q] /= l; } r.sc[i] = 1; const tilt = (abs(X.rol) * 0.16 * 1.7 + abs(X.pit) * 0.12 * 1.7) * s, o = r.at(i, [0, 0.012, -0.6], TO), g = r.gy(o.x, o.z) + tilt, e = g - o.y; void F; let dy = clamp(e, -0.3 * s, 1.3 * s) * (1 - 0.6 * fl); r.p[y3 + 1] += dy; r.p[y3] += cos(r.yaw) * bx * 0.5 * s; r.p[y3 + 2] -= sin(r.yaw) * bx * 0.5 * s; const pr = dead ? 0.35 : sat(dy / s); const k = 1 + 0.1 * pr + 0.22 * sq + (dead ? 0.1 * smooth(1.6, 3.8, st.deadT) : 0); r.sc[i] = k; if (e > -0.3 * s) { const o2 = r.at(i, [0, 0.012, -0.6], TO), g2 = r.gy(o2.x, o2.z) + tilt; r.p[y3 + 1] += g2 - o2.y; } r.done[i] = 1; };
  /* 木樁、竹筏：根長在肉裡，震一下會晃 */
  const rb = clamp(BM.spr(st, 'rb', 0, 110, 5, dt), -0.13, 0.13); chain[b.stake] = () => { r.rot(b.stake, 0, rb * 0.6, rb * 0.5); r.fk(b.stake); r.done[b.stake] = 1; }; chain[b.raft] = () => { r.rot(b.raft, 0, -rb * 0.8, rb * 0.25); r.fk(b.raft); r.done[b.raft] = 1; };
  /* 眼睛：吞東西、受震時縮進頭裡（蟾蜍真的會這樣） */
  const ey = clamp(BM.spr(st, 'ey', X.eye || 0, 160, 18, dt), 0, 1.1); for (const n of ['eyeL', 'eyeR']) chain[b[n]] = () => { const i = b[n]; r.inherit(i); const h = hb * 9, k = (0.3 * ey + (dead && n === 'eyeL' ? 0.14 * smooth(1.2, 2.8, st.deadT) : 0)) * s; r.p[i * 3] -= r.R[h + 1] * k; r.p[i * 3 + 1] -= r.R[h + 4] * k; r.p[i * 3 + 2] -= r.R[h + 7] * k; r.done[i] = 1; };
  /* 上眼皮：平常偶爾眨一下，縮眼睛時跟著閉，死掉後半閉著 */
  if (b.blink !== undefined) { st.bkT = (st.bkT === undefined ? 2.2 : st.bkT) - dt; if (st.bkT < -0.34) st.bkT = 2.4 + 3.1 * abs(sin(st.breath * 7.3)); const bk = dead ? 0.78 * smooth(1.0, 2.3, st.deadT) : max(0.85 * sat(ey), st.bkT < 0 ? sin(PI * sat(-st.bkT / 0.34)) : 0); chain[b.blink] = () => { const i = b.blink, q = i * 9; r.inherit(i); if (bk > 0.01) { const th2 = 1.18 * bk, c = cos(th2), sn = sin(th2), x = LIDA[0], z = LIDA[2], t = 1 - c, M = [t * x * x + c, -sn * z, t * x * z, sn * z, c, -sn * x, t * x * z, sn * x, t * z * z + c], R0 = Array.from(r.R.subarray(q, q + 9)); for (let u = 0; u < 3; u++) for (let w = 0; w < 3; w++) r.R[q + u * 3 + w] = R0[u * 3] * M[w] + R0[u * 3 + 1] * M[3 + w] + R0[u * 3 + 2] * M[6 + w]; } r.done[i] = 1; }; }
  chain[b.tg_0] = () => tongue(r, X, dt, b);
  /* 膿包：平常各自慢慢脹縮；爆掉以後癟著，慢慢再長回來 */
  if (!st.pu) st.pu = [1, 1, 1, 1, 1]; for (let i = 0; i < 5; i++) { const wt = X.pus !== undefined ? (X.pus < 0.9 && !dead ? (A && A.u > POP + i * 0.012 ? 0.3 : 2.25) : 1 + (X.pus - 1) * (0.85 + 0.09 * i)) : 1 + 0.045 * sin(st.breath * 1.3 + i * 2), k = X.pus !== undefined ? (X.pus < 0.9 && !dead ? 40 : 9) : st.pu[i] < 0.9 ? 0.12 : 0.5; st.pu[i] += (wt - st.pu[i]) * (1 - exp(-dt * k)); r.sc[b['pus' + i]] = st.pu[i]; }
  st.live = dead ? 1 - 0.95 * smooth(1.0, 3.6, st.deadT) + 0.25 * pulse(st.deadT, 2.7, 3.05, 3.15, 3.7) : 1; st.emK = st.live * (0.55 + 0.1 * sin(st.pump * 2 * PI) + 1.35 * sat((inf - 1) / 0.7)) * (G.dayF === undefined ? 0.7 : 1 - 0.4 * G.dayF); /* 白天太陽大，光看起來弱一點 */ { const k = st.live * sat((inf - 1.12) / 0.6) * (G.dayF === undefined ? 1 : 1 - 0.8 * G.dayF); if (k > 0.03 && b.throat !== undefined) { const o = st.pt || (st.pt = {}), q = r.p, t3 = th * 3, F = [sin(r.yaw), cos(r.yaw)]; o.x = q[t3] + F[0] * 1.5 * s; o.z = q[t3 + 2] + F[1] * 1.5 * s; o.y = q[t3 + 1] - 1.0 * s; o.k = k; o.c = [5 * k, 1.35 * k, 0.55 * k]; o.far = 9; } else st.pt = null; } st.glK = 1; /* 看模型的工具看到這個才會照 st.emK 調亮度 */ if (r.emU) r.emU.value = st.emK;
  for (const T2 of st.ropes) chain[T2.ids[0]] = () => BM.rope(r, T2, dt);
}
const lg = (n, hind) => { const s = n[0]; return hind ? { n, hind: 1, ch: ['thigh' + s, 'calf' + s, 'foot' + s, 'toe' + s] } : { n, clav: 'clav' + s, ch: ['arm' + s, 'fore' + s, 'hand' + s, 'grip' + s] }; };
const Q = { root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: PIV, legs: [lg('LH', 1), lg('RH', 1), lg('LF'), lg('RF')], necks: [['neck0', 'head', 'jaw']], neckW: [0.24, 0.36], jawMax: 0.62, runPit: 0, leanK: 0.5, neckK: 30, neckD: 9, reactK: 0.25, breath: 1.2, act, extra },
  GAIT = { gait: [90, 91], settle: 0.4, maxStride: 3.2, walk: { f: v => 0.3 + 0.17 * v, duty: 0.72, off: { LH: 0, LF: 0.27, RH: 0.5, RF: 0.77 }, lift: 0.42, bob: 0 } }; GAIT.walk && (GAIT.trot = GAIT.gallop = GAIT.walk);
Object.assign(Q, GAIT);
const ctl = BM.quad(Q), pose0 = ctl.pose, IDLE = { k: 'idle', t: 0, u: 0, dur: 1 };
ctl.die = function (r, v) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), vx = v && v.vx || 0, vz = v && v.vz || 0; st.dead = true; st.deadT = 0; st.fall = { side: vx * c - vz * s >= 0 ? 1 : -1, x: r.x, z: r.z, r0: { x: r.x, z: r.z, yaw: r.yaw, s: r.s }, ft: r.feet.map(f => [f.x, f.z, f.y, r.gy(f.x, f.z)]) }; for (const f of r.feet) f.au = null; r.look = null; r.landed.length = 0; };
ctl.pose = function (r, dt, v) {
  const st = r.st; Object.assign(Q, GAIT);
  if (st.dead) { st.deadT += dt; r.landed.length = 0; if (st.deadT > 6.5) r.frozen = true; r.act = { k: 'die', t: st.deadT, u: 0, dur: 9 }; }
  const own = r.act, A = own || (r.act = IDLE), man = MAN[A.k];
  if (man) { Q.walk = Q.trot = Q.gallop = STAND; Q.settle = Q.maxStride = 99; if (!A.on) { A.on = 1; for (const f of r.feet) { f.sw = false; f.au = null; } } } else if (st.man) for (const f of r.feet) { f.au = null; f.bd = undefined; f.armed = false; if (f.sw) { f.u = f.s || 0; f.T = 0.5; f.fx = f.x; f.fy = f.y; f.fz = f.z; } }
  if (!man && A !== IDLE) { /* 沒見過的招式：當作站著 */ } st.man = man; const keep = man ? r.feet.map(f => f.sw) : null; if (keep) for (const f of r.feet) f.sw = false;
  const sw0 = keep; if (man) Q.act = (r2, A2, X) => { r2.feet.forEach((f, i) => { f.sw = sw0[i]; }); act(r2, A2, X); }; else Q.act = act;
  pose0.call(this, r, dt, v); if (!own || st.dead) r.act = null; return true;
};
/* ================= 噴出來的東西（遊戲和看模型的工具用同一份數字） =================
   每一顆：[種類, { x y z vx vy vz grav drag life s0 s1 a0 a1 c0 c1 ground }]，put 收下去畫 */
const rr = (a, b) => a + Math.random() * (b - a), MUD = [0x4a4031, 0x352e24], ACID = [0x948a4a, 0x5f5c30], SPIT = [0xb0a688, 0x7a7052], SKIN = [0x6a2a1e, 0x3c1610];
function drops(put, x, y, z, N, v, up, C, o) { o = o || {}; for (let i = 0; i < N; i++) { const a = rr(0, 6.28), k = rr(0.35, 1.1) * v; put('blood', { x: x + cos(a) * (o.r || 0.2) * rr(0.5, 1), y: y + rr(0, 0.25), z: z + sin(a) * (o.r || 0.2) * rr(0.5, 1), vx: cos(a) * k + (o.vx || 0), vy: rr(0.5, 1.1) * up, vz: sin(a) * k + (o.vz || 0), grav: 9.8, drag: 0.35, life: 1.9, s0: rr(0.05, 0.17) * (o.s || 1), s1: 0.07 * (o.s || 1), a0: 0.97, a1: 0.9, c0: C[0], c1: C[1], ground: true }); } }
function clouds(put, x, y, z, N, v, C, s, a, r0) { for (let i = 0; i < N; i++) { const q = (i + rr(0, 1)) / N * 6.283, k = rr(0.6, 1) * v; put('dust', { x: x + cos(q) * (r0 || 0.4), y: y + rr(0, 0.5), z: z + sin(q) * (r0 || 0.4), vx: cos(q) * k, vy: rr(0.2, 1), vz: sin(q) * k, life: rr(0.8, 1.5), s0: 0.4 * s, s1: 1.9 * s, a0: a || 0.34, a1: 0, c0: C[0], c1: C[1], drag: 1.8 }); } }
/* 膿包爆開：五顆一起往外噴一圈酸，夾著破掉的皮 */
function popFx(r, S, M) { const tp = r.def.meta.tip, o = {}; for (let i = 0; i < 5; i++) { r.at('pus' + i, tp['pus' + i], o); const dx = o.x - r.x, dz = o.z - r.z, l = hyp(dx, dz) || 1; S(o.x, o.y, o.z, 46, 4.6, 4.6, ACID, { vx: dx / l * 3.2, vz: dz / l * 3.2, s: 0.8 }); S(o.x, o.y, o.z, 7, 3, 4, SKIN, { vx: dx / l * 2, vz: dz / l * 2, s: 1.2 }); M(o.x, o.y, o.z, 5, 3.4, [0x9d9670, 0x75704f], 0.9, 0.26); } }
/* 整隻落地：泥水像皇冠一樣往外噴、貼著地的一圈灰塵 */
function slamFx(x, y, z, S, M) { S(x, y + 0.2, z, 70, 8.5, 6.5, MUD, { r: 3, s: 1.9 }); S(x, y + 0.1, z, 26, 11, 2.2, MUD, { r: 3.2, s: 1.3 }); M(x, y + 0.25, z, 30, 10, [0x94897a, 0x645b4e], 1.6, 0.6, 2.8); }
/* 大叫：貼著地往前衝的一股風、一條一條的口水 */
function yellFx(r, S, put, n, first) { const m = r.mouth('head', {}), Fx = sin(r.yaw), Fz = cos(r.yaw), g = r.gy(m.x, m.z); for (let i = 0; i < n; i++) { const a = first ? (i / (n - 1) - 0.5) * 0.95 : rr(-0.4, 0.4), c = cos(a), q = sin(a), dx = Fx * c + Fz * q, dz = Fz * c - Fx * q, v = first ? 15 : rr(9, 14), d0 = first ? 2.2 : rr(0.8, 2.6); put('dust', { x: m.x + dx * d0, y: g + (first ? 0.35 : rr(0.1, 1.9)), z: m.z + dz * d0, vx: dx * v, vy: rr(0, 1), vz: dz * v, life: rr(0.55, 0.85), s0: first ? 0.45 : 0.35, s1: first ? 2.2 : 1.8, a0: first ? 0.44 : 0.32, a1: 0, c0: 0xa49b87, c1: 0x746c5d, drag: 1.1 }); } S(m.x, m.y, m.z, first ? 22 : 5, 1.6, 1.4, SPIT, { vx: Fx * 10, vz: Fz * 10, s: 0.36 }); }
/* 工具裡沒有遊戲的特效，這裡照同一份數字自己算每一顆飛到哪 */
function demoFx(r, dt) { const L = r.dfx || (r.dfx = []); for (let i = L.length - 1; i >= 0; i--) { const e = L[i]; e.t += dt; if (e.t > e.life) { L.splice(i, 1); continue; } if (e.on) continue; e.vy -= (e.grav || 0) * dt; const k = exp(-(e.drag || 0) * dt); e.vx *= k; e.vy *= k; e.vz *= k; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; const g = r.gy(e.x, e.z) + 0.03; if (e.y < g) { e.y = g; if (e.ground) e.on = 1; e.vy = 0; } } }
const dput = r => (k, o) => { (r.dfx || (r.dfx = [])).push(Object.assign({ k, t: 0 }, o)); }, dS = r => (x, y, z, N, v, up, C, o) => drops(dput(r), x, y, z, N, v, up, C, o), dM = r => (x, y, z, N, v, C, s, a, r0) => clouds(dput(r), x, y, z, N, v, C, s, a, r0);
/* 看模型的工具用：照遊戲裡的速度演（舌頭會抓住站在前面的人） */
const fling = (S, r, dt, v, up) => { const p = S.person; if (!p) return; if (p.vx === undefined) { const a1 = r.yaw + 0.5, dx = p.x - S.x + sin(a1) * 3, dz = p.z - S.z + cos(a1) * 3, l = hyp(dx, dz) || 1; p.vx = dx / l * v; p.vz = dz / l * v; p.vy = up; p.tilt = 0; p.y = max(p.y, 0.25); } p.vy -= 9.8 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.tilt = min(1.5, p.tilt + dt * 5); if (p.y < 0.12) { p.y = 0.12; p.vy = 0; p.vx *= 0.86; p.vz *= 0.86; } }; // 被震飛的人
const jd = (K, d) => ({ dur: K.dur, v: 0, setup(r, S) { S.go = 0; }, step(r, S, dt) { const u = S.u; S.v = u > K.a && u < K.b ? d / ((K.b - K.a) * K.dur) : 0; if (K.big === 1) { if (u >= K.a && !S.f0) { S.f0 = 1; drops(dput(r), S.x - sin(r.yaw) * 2.6, 0.1, S.z - cos(r.yaw) * 2.6, 22, 3, 4, MUD, { r: 1.6 }); } if (u >= K.b && !S.f1) { S.f1 = 1; slamFx(S.x, 0, S.z, dS(r), dM(r)); } if (S.f1) fling(S, r, dt, 12, 4.5); } demoFx(r, dt); } });
const demo = {
  leap: jd(LEAP, 11), hop: jd(HOP, 4.6), burst: { dur: 2.8, v: 0, person: true, step(r, S, dt) { if (S.u >= POP && !S.f1) { S.f1 = 1; popFx(r, dS(r), dM(r)); } demoFx(r, dt); } }, bellow: { dur: 2.8, v: 0, person: true, step(r, S, dt) { const u = S.u; if (u >= YELL && u < 0.74) { S.wT = (S.wT || 0) - dt; if (!S.f1) { S.f1 = 1; yellFx(r, dS(r), dput(r), 22, 1); } if (S.wT <= 0) { S.wT = 0.09; yellFx(r, dS(r), dput(r), 6); } } if (u > YELL + 0.03) fling(S, r, dt, 9, 4); demoFx(r, dt); } }, croak: { dur: 2.4, v: 0 }, stagger: { dur: 2, v: 0 },
  tongue: { dur: TDUR, v: 0, person: true, step(r, S, dt) { demoFx(r, dt); const A = r.act, L = r.lick, p = S.person; if (!A || A.k !== 'tongue') return; if (p && !A.p0) A.p0 = { x: p.x, z: p.z }; const q = A.p0 || S.tgt; if (!A.aim && q) A.aim = { x: q.x, y: 0, z: q.z }; if (L && L.s === 2 && A.got === undefined) { A.got = 1; A.back = 1; A.fly = A.t - FIRE * A.dur; } if (p && L && A.got && L.s >= 2) { if (L.s === 4 && A.end !== undefined && A.t - A.end > CHEW) { p.y = -50; return; } const h = heldAt(r, A, {}); p.x = h.x; p.y = h.y; p.z = h.z; p.tilt = h.lean; } } }
};
/* 喉囊外面的紅光（遊戲和看模型的工具共用）：鼓起來才明顯 */
const HA = {}, LIT = [['throat', 0xff4a20, 6.0, 0.4, [0, 1.7, 3.4]], ['head', 0xff5a30, 2.6, 0.3, [0, 2.7, 3.4]]]; function halos(r, L) { const st = r.st, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), i = st.infN || 1, k = (st.live === undefined ? 1 : st.live) * (0.25 + 0.75 * sat((i - 1) / 0.7)); LIT[0][3] = 0.95 * k; if (r.dfx) { const q = 0.3 + 0.7 * (1 - nt); for (const e of r.dfx) { const f = e.t / e.life, a = lerp(e.a0, e.a1, f), c = e.c0, sz = lerp(e.s0, e.s1, f) * (e.k === 'dust' ? 0.9 : 1.15); const A = [(c >> 16 & 255) * q, (c >> 8 & 255) * q, (c & 255) * q]; if (e.k === 'dust') L.push({ k: 0, x: e.x, y: e.y, z: e.z, s: sz * 1.15, c: 0, o: a * 1.8, a: A, p: 0.3 }); else { /* 水滴：飛的時候沿著飛的方向拉長，落地變成扁扁一灘 */ const v = hyp(e.vx, e.vy, e.vz) || 1, l = e.on ? 0 : (0.6 + v * 0.14) * sz, w = e.on ? sz * 1.2 : 0; L.push({ k: 1, x: e.x - e.vx / v * l - w, y: e.y - e.vy / v * l, z: e.z - e.vz / v * l, ux: e.vx / v * 2 * l + 2 * w, uy: e.vy / v * 2 * l, uz: e.vz / v * 2 * l, s: e.on ? sz * 0.4 : sz * 0.8, c: 0, o: (e.on ? 1.8 : 3) * (1 - sat((f - 0.75) * 4)), a: A, p: 0.05 }); } } } if (k < 0.06 || r.def.bi.throat === undefined) return L; const o = r.at('throat', [0, 1.75, 3.2], HA); L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 1.6 * i * r.s, c: 0xff4a20, o: k * (0.07 + 0.22 * nt) }, { k: 0, x: o.x, y: o.y, z: o.z, s: 3.0 * i * r.s, c: 0xff3014, o: k * (0.02 + 0.14 * nt) }); return L; }
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.8); return [a, a, a]; };
const EMIT = [1.45, 0.5, 0.3], GLOW = [1.6, 0.6, 0.3];
BM.reg('toad', { ctl, demo, halos, haloTex, light: LIT });

/* ================= 行為（遊戲裡才有） ================= */
const BS = G.beasts, W = G.world, E = G.ent, FX = G.fx; if (!BS || !BS.add || !W) return;
const { X, P, R, VF, low, say, snd, fwd, hitPlayer, hurtNpc, area, dust, tip1 } = BS.api, H1 = {}, H2 = {}, r3 = o => ({ x: o.x, y: o.y, z: o.z }), fwdPt = (n, d) => { const F = fwd(n), x = n.x + F.x * d, z = n.z + F.z * d; return { x, y: X.surf(x, z), z }; };
const u0 = (x, z) => hyp(P().x - x, P().z - z), quake = (u, k, far) => { G.shake = max(G.shake, k * sat(1 - u.dP / far)); };
const SG = () => G.undeadSnd.gen, S0 = {
  /* 咕——呱：氣從鬆掉的喉嚨擠出來，低、一格一格地抖 */
  croak: () => { const { vox, hiss, mix } = SG(); return mix([vox(1.7, { f: [[0, 38], [0.25, 56], [0.7, 48], [1, 30]], F: [[[[0, 190], [0.3, 420], [1, 230]], 90, 1], [[[0, 520], [0.35, 880], [1, 560]], 140, 0.55], [1500, 260, 0.18]], n: 0.55, r: 0.98, rf: 13, j: 0.05, e: [[0, 0], [0.08, 0.7], [0.35, 1], [0.75, 0.8], [1, 0]], d: 3.8, low: 1 }), 1], [hiss(1.7, { bp: [[0, 260], [0.4, 520], [1, 220]], w: 240, e: [[0, 0], [0.3, 0.5], [1, 0]], grain: 0.8 }), 0.25]); },
  /* 大叫：濕的、好幾層，後面破掉 */
  roar: () => { const { vox, hiss, mix } = SG(); return mix([vox(2.0, { f: [[0, 58], [0.1, 124], [0.5, 104], [1, 40]], F: [[[[0, 320], [0.15, 760], [0.7, 560], [1, 260]], 130, 1], [[[0, 820], [0.2, 1380], [1, 760]], 190, 0.65], [2450, 340, 0.28]], n: 1.05, r: 0.86, rf: 27, j: 0.08, e: [[0, 0], [0.04, 1], [0.55, 0.9], [1, 0]], d: 4.6, low: 1 }), 1], [vox(1.9, { f: [[0, 41], [0.15, 73], [1, 29]], F: [[250, 80, 1], [610, 120, 0.5]], n: 0.8, r: 0.95, rf: 17, e: [[0, 0], [0.06, 1], [0.7, 0.8], [1, 0]], d: 4, low: 1 }), 0.8], [hiss(1.9, { bp: [[0, 900], [0.3, 1500], [1, 500]], w: 900, e: [[0, 0], [0.05, 0.7], [0.6, 0.5], [1, 0]], grain: 1 }), 0.4]); },
  hurt: () => { const { vox, clicks, mix } = SG(); return mix([vox(0.8, { f: [[0, 92], [0.15, 118], [1, 46]], F: [[360, 100, 1], [900, 150, 0.6], [1800, 260, 0.2]], n: 0.95, r: 0.85, rf: 21, e: [[0, 0], [0.05, 1], [0.4, 0.7], [1, 0]], d: 3.4, low: 0.9 }), 1], [clicks(0.7, 12, { lo: 180, hi: 620, len: 0.025 }), 0.4]); },
  /* 舌頭：啪一聲濕的甩出去、破風 */
  lash: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.5, { bp: [[0, 500], [0.2, 2300], [1, 700]], w: 900, e: [[0, 0], [0.08, 1], [0.5, 0.4], [1, 0]] }), 1], [hiss(0.24, { bp: 190, w: 160, e: [[0, 1], [1, 0]] }), 1], [clicks(0.4, 10, { lo: 240, hi: 900, len: 0.018, at: t => t * 0.5 }), 0.6]); },
  /* 吞：咕嚕，骨頭喀一下 */
  gulp: () => { const { vox, hiss, clicks, mix } = SG(); return mix([vox(0.7, { f: [[0, 70], [0.35, 34], [1, 58]], F: [[[[0, 520], [0.4, 210], [1, 380]], 70, 1], [820, 120, 0.4]], n: 0.6, r: 0.8, rf: 15, e: [[0, 0], [0.1, 1], [0.5, 0.6], [0.7, 1], [1, 0]], d: 3, low: 1 }), 1], [clicks(0.55, 7, { lo: 200, hi: 900, len: 0.024 }), 0.7], [hiss(0.6, { bp: [[0, 700], [1, 200]], w: 260, e: [[0, 0.8], [0.4, 0.3], [1, 0]], grain: 1.1 }), 0.5]); },
  /* 一大包爛泥、膿爆開 */
  splat: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.9, { bp: [[0, 1100], [0.2, 420], [1, 180]], w: 560, e: [[0, 1], [0.15, 0.65], [1, 0]], grain: 1.2 }), 1], [clicks(0.9, 24, { lo: 130, hi: 620, len: 0.024, at: t => t * t }), 0.8], [hiss(0.45, { bp: 95, w: 80, e: [[0, 1], [0.3, 0.5], [1, 0]] }), 1.1]); },
  /* 腳掌：濕的手掌拍在地上 */
  step: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.32, { bp: [[0, 420], [1, 170]], w: 240, e: [[0, 1], [0.25, 0.4], [1, 0]], grain: 0.9 }), 1], [clicks(0.3, 6, { lo: 160, hi: 700, len: 0.016, at: t => t * 0.7 }), 0.6]); }
};
/* 一團濕的東西噴開：N 顆、多快、往上多少 */
const pf = (k, o) => { VF().puff(k, o); }; function spray(x, y, z, N, v, up, C, o) { const V = VF(); if (!V || !V.puff || u0(x, z) > 65) return; drops(pf, x, y, z, low() ? N * 0.4 : N, v, up, C, o); }
function mist(x, y, z, N, v, C, s, a, r0) { const V = VF(); if (!V || !V.puff || u0(x, z) > 65) return; clouds(pf, x, y, z, low() ? Math.ceil(N * 0.4) : N, v, C, s, a, r0); }
const stain = (x, z, r, life, ac) => { const V = VF(); if (V && V.decal && u0(x, z) < 80) V.decal(ac ? 'pool' : 'scorch', x, 0, z, { size: r, life: life || 40, fade: 4, alpha: ac ? 0.85 : 0.5, tint: ac ? [0.95, 1.5, 0.35] : [1, 0.92, 0.78] }); }; // 泥漬、酸
/* 地上的酸：冒泡、一點一點的煙 */
function acid(n, x, z, r) { if (W.waterBlock && W.waterBlock(x, z, 0.2)) return; stain(x, z, r * 1.1, 7, 1); BS.hazard({ n, x, z, r, life: 5.5, dps: 7, h: 0.7, car: 6, msg: '踩到酸了，好燙！', fx(h, dt, q, V) { if (Math.random() < dt * 9 * q) { const a = R(0, 6.28), d = Math.sqrt(Math.random()) * h.r * 0.85; V.puff('blood', { x: h.x + cos(a) * d, y: h.y + 0.05, z: h.z + sin(a) * d, vx: 0, vy: R(0.5, 1.3), vz: 0, grav: 6, life: 0.6, s0: R(0.04, 0.09), s1: 0.02, a0: 0.95, a1: 0.6, c0: ACID[0], c1: ACID[1], ground: true }); } if (Math.random() < dt * 4 * q) { const a = R(0, 6.28), d = Math.random() * h.r * 0.8; V.puff('dust', { x: h.x + cos(a) * d, y: h.y + 0.1, z: h.z + sin(a) * d, vx: R(-0.2, 0.2), vy: R(0.4, 0.9), vz: R(-0.2, 0.2), life: R(0.9, 1.6), s0: 0.15, s1: 0.8, a0: 0.24, a1: 0, c0: 0xb4ac74, c1: 0x8c8860, drag: 0.8 }); } } }); }
/* 喉囊外面的紅光 */
const HB = []; function halo(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; u.hglow = [0, 1].map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff4a20, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); return m; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const m of u.hglow || []) { g.remove(m); m.material.dispose(); } u.hglow = null; }; }
/* 晚上喉囊鼓起來：真的照亮下巴、胸口、地面和旁邊的人（一次只照最近的一隻；有爆炸的光就讓給爆炸） */
let litT = 0; G.onTick.push(() => { const V = VF(); if (!V || !V.light || !V.lights || low()) return; let best = null, bd = 60; for (const n of BS.list()) { const u = n.und, o = u && u.id === 'toad' && u.rig && u.rig.st.pt; if (o && o.k > 0.05 && u.see !== false && u.dP < bd) { bd = u.dP; best = o; } } const cur = V.lights()[0] || 0; if (!best) { litT = 0; return; } if (cur > 0.01 && !litT) return; if (cur > 3.2) { litT = 0; return; } litT = 1; V.light(best.x, best.y, best.z, 2.6 * best.k, 11, 0.4, 1); });
const QL = typeof THREE !== 'undefined' && THREE.Quaternion ? [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)] : null;
G.onTick.push(() => { for (const g of BS.grabs) { const A = g.toad, h = A && A.hp, o = g.isP ? P() : g.who; if (!h || !QL || !o || !o.h || !o.h.g || !o.h.g.quaternion || !o.h.g.quaternion.multiply || g.t < 0.12) continue; const a = g.n.yaw + PI; QL[0].setFromAxisAngle(QL[3], a); QL[1].setFromAxisAngle(QL[2], -h.lean * sat(g.t / 0.3)); o.h.g.quaternion.copy(QL[0]).multiply(QL[1]); o.h.g.position.set(o.x, o.y, o.z); }
  for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'toad' || !u.hglow) continue; HB.length = 0; if (u.see !== false && u.dP < 110) halos(u.rig, HB); const o = u.inst.grp.position; u.hglow.forEach((m, i) => { const h = HB[i]; m.visible = !!h; if (!h) return; m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); m.material.color.set(h.c); m.material.opacity = min(0.8, h.o); }); } });

/* 往 to 跳：碰到房子就跳短一點。回傳落點 */
function aimJump(n, o, mx, mn) { const dx = o.x - n.x, dz = o.z - n.z, l = hyp(dx, dz) || 1; let q = min(l, mx); for (const e of [-1.9, 0, 1.9]) { const h = W.rayHit(n.x + dz / l * e, X.surf(n.x, n.z) + 1.7, n.z - dx / l * e, dx / l, 0, dz / l, q + 4.6, true); q = min(q, h - 4.6); } for (let k = 0; k < 8 && q > 0; k++) { if (!X.blockedAt(n, n.und, n.x + dx / l * q, n.z + dz / l * q)) break; q -= 1.6; } q = max(0, q); return q < (mn || 0) ? null : { x: n.x + dx / l * q, z: n.z + dz / l * q, q }; }
function jumpTick(n, u, a, A, K, mx) {
  const F = fwd(n); if (A.u >= K.a && !a.to) { const o = a.aim || fwdPt(n, 6); a.to = aimJump(n, o, mx) || { x: n.x, z: n.z, q: 0 }; a.x0 = n.x; a.z0 = n.z; if (K === LEAP) BS.shade(a.to.x, a.to.z, 4.4, (K.b - K.a) * A.dur, { a: 0.72 }); snd('toad_lash', n, { v: K === LEAP ? 0.9 : 0.4, r: 0.55, far: 70 }); spray(n.x - F.x * 2.6, X.surf(n.x, n.z) + 0.1, n.z - F.z * 2.6, K === LEAP ? 22 : 9, 3, 4, MUD, { r: 1.6 }); if (K === LEAP) { snd('toad_croak', n, { v: 0.8, r: 1.35, must: true, far: 80 }); dust(n.x, n.z, 14, 4); quake(u, 0.4, 32); } }
  if (a.to && A.u < K.b) { const q = sat((A.u - K.a) / (K.b - K.a)); n.x = lerp(a.x0, a.to.x, q); n.z = lerp(a.z0, a.to.z, q); W.collide(n, u.rad); } return 0;
}
/* 小跳：追遠的目標用。不算一招（不傷人，只有剛好在底下才會被擠開） */
const HOPD = { k: 'hop', dur: HOP.dur, cd: [0, 0], turn: [HOP.a * 0.9, 1.7], lock: HOP.a, tick: (n, u, a, A) => jumpTick(n, u, a, A, HOP, 5.4),
  hits: [[HOP.b, (n, u) => { const x = n.x, z = n.z, q = Sfx.vol(x, z); Sfx.tone(46, 0.24, 0.7 * q, 'sine', 26); Sfx.noise(0.18, 0.4 * q, 200); snd('toad_step', n, { v: 1, r: 0.7, far: 60 }); dust(x, z, 9, 3); spray(x, X.surf(x, z) + 0.1, z, 12, 3.2, 2.6, MUD, { r: 2.2 }); quake(u, 0.32, 34); X.NOI(x, z, 20); BS.poke(n, x + fwd(n).x * 1.5, z + fwd(n).z * 1.5, 2.6, 12, '被牠落地擠開了！', { npc: 3, v: 3, h: 2.5 }); }]] };
const CROAK = { k: 'croak', dur: 2.4, cd: [0.3, 0.9], turn: [0.6, 1], lock: 0.1, hits: [[YELL, n => { snd('toad_croak', n, { v: 1, must: true, far: 110 }); X.scare(n, 45); X.NOI(n.x, n.z, 45); }]] };

/* 舌頭飛的時候：碰到人就黏住 */
function stick(n, u, a, A) {
  const L = u.rig.lick; if (!L || !(L.s >= 1)) return; if (L.s === 3 && !A.got && a.g === undefined) a.g = null; if (L.s === 4 && !a.end) { a.end = 1; if (!A.got) snd('toad_step', n, { v: 0.6, r: 1.3, far: 40 }); return; }
  if (L.s === 2 && A.got === undefined && !A.miss) { A.miss = 1; const g = X.surf(L.x, L.z); spray(L.x, g + 0.1, L.z, 10, 2, 2, [0xb0a688, 0x7a7052], { s: 0.7 }); snd('toad_step', n, { v: 0.9 * Sfx.vol(L.x, L.z) + 0.1, r: 1.2, far: 60 }); return; }
  if (L.s !== 1 || A.got || A.miss) return; const o0 = a.h0 || r3(u.rig.at('jaw', RT, H1)), o1 = { x: L.x, y: L.y, z: L.z }, p = P(); a.h0 = o1; const near = (x, y, z) => { const dx = o1.x - o0.x, dy = o1.y - o0.y, dz = o1.z - o0.z, l = dx * dx + dy * dy + dz * dz || 1e-6, q = sat(((x - o0.x) * dx + (y - o0.y) * dy + (z - o0.z) * dz) / l); return hyp(x - o0.x - dx * q, y - o0.y - dy * q, z - o0.z - dz * q); };
  let who = null; if (BS.canGrab(n, 'player') && near(p.x, (p.y || 0) + 1.05, p.z) < 1.05) who = 'player'; else X.near(o1.x, o1.z, 2, m => { if (!who && !m.und && BS.canGrab(n, m) && near(m.x, (m.y || 0) + 1.05, m.z) < 1.4) who = m; }); if (!who) return;
  const w = who === 'player' ? p : who, end = () => { A.got = 0; A.miss = 1; }; A.got = 1; A.aim = a.aim = a.fix = { x: w.x, y: w.y || X.surf(w.x, w.z), z: w.z }; A.fly = max(0.05, A.t - FIRE * A.dur); A.back = clamp(hyp(w.x - n.x, w.z - n.z) / 9, 0.75, 1.2); snd('toad_splat', n, { v: 0.8, r: 1.4, must: true, far: 60 }); spray(w.x, (w.y || 0) + 1.1, w.z, 10, 2, 1.6, [0xb0a688, 0x7a7052], { s: 0.6 }); if (who === 'player') G.hurtPlayer(5, n);
  a.g = BS.grab(n, who, { dur: 0.2 + A.back + CHEW, sq: 3, toad: A, at() { return heldAt(u.rig, A, A.hp || (A.hp = {})); }, done(g) { snd('toad_gulp', n, { v: 1, must: true, far: 60 }); spray(k0(u).x, k0(u).y, k0(u).z, 14, 2.4, 1.5, [0x6a1712, 0x3a0c0a], { s: 0.8 }); BS.eat(g, () => u.rig.at('throat', [0, 2.5, 2.9], H2), 14, '被牠嚼了好幾口，連泥巴一起吐出來！'); }, escape: end, lost: end }); if (!a.g) end();
}
const k0 = u => u.rig.mouth('head', H2);
/* 喉嚨鼓起來的時候被打夠多：漏氣、招式中斷、趴著喘 */
function leak(n, u) {
  const o = u.rig.at('throat', [0.5, 1.6, 3.5], H1), F = fwd(n); if (u.atk && u.atk.g && BS.grabs.indexOf(u.atk.g) >= 0) BS.letGo(u.atk.g, 2.5); u.atk = null; u.puff = 0; u.rig.play('stagger', 2.4, { side: Math.random() < 0.5 ? 1 : -1 }); u.stunT = 2.35; u.cd = max(u.cd, 3); BS.stats.leak = (BS.stats.leak || 0) + 1; snd('toad_splat', n, { v: 1, r: 1.1, must: true, far: 80 }); snd('toad_hurt', n, { v: 1, r: 0.8, must: true, far: 80 }); spray(o.x, o.y, o.z, 30, 3, 2.4, [0x7a1c14, 0x3e0e0a], { vx: F.x * 3, vz: F.z * 3 }); mist(o.x, o.y, o.z, 8, 2.4, [0xb88a6c, 0x7c5a48], 0.8); if (u.dP < 60) tip1('toadleak', '喉嚨被打破了！牠在喘，趁現在！');
}

BS.add({
  id: 'toad', name: '埤塘屍蟾', cls: 'giant', hp: 6600, rad: 2.2, run: 1.9, walk: 1.05, turn: 0.72, scare: 55, drop: [2600, 5200], dropR: 5, hold: 5.4, near: 8, rd: 110, stag: 520, stagCd: 8, stagD: 1.5, fall: [1.9, 3.8], poolT: 2.2, body: [[1.1, 2.15], [-1.7, 1.9], [3.4, 1.6]],
  warn: ['埤塘屍蟾從水裡爬上來了', '喉嚨鼓起來就是要出招：往旁邊閃，或直接打那顆發紅的喉囊，打破了牠會趴下去喘'], emit: EMIT, glow: GLOW, onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; halo(u); },
  s: { hurt: ['toad_hurt', 1, 0.8], die: ['toad_roar', 0.72, 1], warn: ['toad_croak', 0.9, 0.7], groan: [['toad_croak', 1, 0.7], ['toad_croak', 0.8, 0.6], ['toad_gulp', 0.7, 0.4]] }, snd: S0,
  step(n, u, s, d, q) { if (u.rig.act && (u.rig.act.k === 'leap' || u.rig.act.k === 'hop')) return; BS.thump(0.85, { snd: ['toad_step', 0.8, 0.5], f: 190 })(n, u, s, d, q); if (d < 45 && u.see) for (const f of u.rig.landed) spray(f.x, (f.y || 0) + 0.08, f.z, 5, 1.6, 1.6, MUD, { r: 0.5, s: 0.7 }); },
  pm: { head: 1.2, torso: 0.75, weak: 1.7, armL: 0.6, armR: 0.6, legL: 0.6, legR: 0.6, wood: 0.15 }, noStag: (n, u) => u.stunT > 0,
  onHit(n, u, part, dmg) { if (part !== 'weak') return u.stunT > 0 ? 1.2 : 1; const k = u.rig.st.infN || 1; if (k > 1.25 && !(u.stunT > 0)) { u.puff = (u.puff || 0) + dmg; if (u.puff > 260) leak(n, u); return 1.6; } return u.stunT > 0 ? 1.4 : 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (part === 'wood') { BS.hitStone(n, x, y, z, dx, dz, 0x8a7a5c, 0x5c5040); return; } BS.gush(n, x, y, z, dx, dz, min(90, dmg * (part === 'weak' ? 1.4 : 0.7))); if (part === 'torso' || part === 'weak') spray(x, y, z, part === 'weak' ? 7 : 4, 1.4, 1.4, part === 'weak' ? ACID : MUD, { vx: -dx * 2, vz: -dz * 2, s: 0.7 }); },
  noHole: k => k === 'wood',
  attacks: [
    { k: 'tongue', dur: TDUR, min: 6.5, max: 16, face: 0.4, w: 2.2, own: [6, 10], first: [1, 4], cd: [1.4, 2.4], turn: [0.215, 1.2], lock: 0.235, los: true, veh: false, tip: '喉嚨鼓起來了，舌頭要射出來——往旁邊閃！被黏住就連按掙脫',
      start(n) { snd('toad_croak', n, { v: 0.8, r: 0.8, must: true, far: 70 }); },
      hits: [[FIRE, (n, u, a) => { const m = u.rig.at('jaw', RT, H1), o = a.aim || fwdPt(n, 10), dx = o.x - m.x, dz = o.z - m.z, l = hyp(dx, dz) || 1, L = l + clamp(17 - l, 0, 1.2), q = max(1, min(L, W.rayHit(m.x, X.surf(n.x, n.z) + 1.4, m.z, dx / l, 0, dz / l, L, true) - 0.3)), x = m.x + dx / l * q, z = m.z + dz / l * q; a.fix = a.aim = { x, y: X.surf(x, z), z }; snd('toad_lash', n, { v: 1, must: true, far: 80 }); quake(u, 0.2, 20); spray(m.x, m.y, m.z, 10, 2, 1.5, [0xb0a688, 0x7a7052], { vx: dx / l * 6, vz: dz / l * 6, s: 0.6 }); }]],
      tick(n, u, a, A) { if (a.fix) { A.aim = a.aim = a.fix; stick(n, u, a, A); } return 0; }, end(n, u, a) { if (a.g && BS.grabs.indexOf(a.g) >= 0) BS.letGo(a.g, 2.5); } },
    { k: 'leap', dur: LEAP.dur, min: 7, max: 18, face: 0.6, w: 1.8, own: [7, 12], first: [3, 7], cd: [1.6, 2.6], turn: [0.19, 1.7], lock: 0.2, tip: '牠蹲下去就是要跳起來壓你，快離開黑影！',
      start(n) { snd('toad_croak', n, { v: 0.7, r: 0.65, must: true, far: 70 }); }, tick: (n, u, a, A) => jumpTick(n, u, a, A, LEAP, 18),
      hits: [[LEAP.b, (n, u) => { const x = n.x, z = n.z, y = X.surf(x, z); BS.smash(n, x, z, 4.0, 1.8, '被整隻蟾蜍壓下來震飛了！', { snd: ['toad_splat', 0.6, 1] }); quake(u, 1, 48); slamFx(x, y, z, spray, mist); stain(x, z, 3.6, 45); }]] },
    { k: 'burst', dur: 2.8, min: 0, max: 6, face: 3.2, w: 1.6, own: [6, 10], first: [1, 4], cd: [1.4, 2.4], turn: [0, 0], lock: 0.12, tip: '背上的膿包鼓起來了，快跑開，要爆了！',
      start(n) { snd('toad_gulp', n, { v: 1, r: 0.6, must: true, far: 60 }); },
      tick(n, u, a, A) { if (A.u < POP && (a.bT = (a.bT || 0) - 1) <= 0 && u.dP < 45) { a.bT = 7; const i = floor(R(0, 5)), o = u.rig.at('pus' + i, u.rig.def.meta.tip['pus' + i], H1); spray(o.x, o.y, o.z, 2, 0.8, 1.4, ACID, { s: 0.6 }); } return 0; },
      hits: [[POP, (n, u) => { const r = u.rig; snd('toad_splat', n, { v: 1, must: true, far: 90 }); snd('toad_hurt', n, { v: 0.6, r: 0.8, far: 60 }); quake(u, 0.55, 30); popFx(r, spray, mist);
          area(n, n.x, n.z, 6.5, o => { const dx = o.x - n.x, dz = o.z - n.z, l = hyp(dx, dz) || 1; hurtNpc(n, o, R(80, 120), dx / l, dz / l); }, () => { const p = P(), dx = p.x - n.x, dz = p.z - n.z, l = hyp(dx, dz) || 1; hitPlayer(n, 22, dx / l, dz / l, 0, '被酸噴到了！'); }, v => { E.damageVeh(v, 90, false); }, null);
          const s = R(0, 6); for (let i = 0; i < 6; i++) { const q = s + i * 1.047 + R(-0.25, 0.25), d = R(4.2, 6); acid(n, n.x + sin(q) * d, n.z + cos(q) * d, R(0.9, 1.35)); } X.NOI(n.x, n.z, 40); }]] },
    { k: 'bellow', dur: 2.8, min: 3, max: 11, face: 0.5, w: 1.5, own: [8, 13], first: [2, 6], cd: [1.4, 2.4], turn: [0.16, 1.7], lock: 0.16, tip: '牠吸飽氣要大叫了，繞到旁邊去！',
      start(n) { snd('toad_gulp', n, { v: 0.9, r: 0.55, must: true, far: 60 }); },
      tick(n, u, a, A, dt) { if (A.u > YELL && A.u < 0.74 && (a.wT = (a.wT || 0) - dt) <= 0) { a.wT = 0.09; const V = VF(); if (V && V.puff && u.dP < 60) { yellFx(u.rig, spray, pf, a.w1 ? (low() ? 3 : 6) : (low() ? 9 : 22), !a.w1); a.w1 = 1; } quake(u, 0.3, 30); } return 0; },
      hits: [[YELL + 0.02, (n, u) => { const F = fwd(n); snd('toad_roar', n, { v: 1, must: true, far: 130 }); X.scare(n, 45); X.NOI(n.x, n.z, 65); quake(u, 0.7, 36); area(n, n.x, n.z, 12.5, o => { const dx = o.x - n.x, dz = o.z - n.z, l = hyp(dx, dz) || 1; X.fling(o, dx / l, dz / l, R(8, 11), R(3, 5), R(40, 70), n); }, () => { const p = P(), dx = p.x - n.x, dz = p.z - n.z, l = hyp(dx, dz) || 1; hitPlayer(n, 26, dx / l, dz / l, 8, '被牠的叫聲震飛了！'); }, v => X.shoveCar(v, F.x, F.z, v.spec.big ? 2 : 5, 30), { x: F.x, z: F.z, k: cos(0.37), h: 5 }); }]] }
  ],
  each(n, u, dt) {
    if ((u.puff || 0) > 0) u.puff = max(0, u.puff - 45 * dt); if (u.atk || u.stunT > 0 || !u.tgt || !X.canHurt(u.tgt)) return; const o = X.tpos(u.tgt); if (!o) return; const d = hyp(o.x - n.x, o.z - n.z), f = abs(U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)));
    if (!u.only && d > 8 && d < 45 && !(u.crT > G.t)) { u.crT = G.t + R(32, 52); const c = u.cd; BS.use(n, u, CROAK); u.cd = max(c, 0.4); return; } // 看到人先叫一聲
    if (d > (u.only ? 19 : 11) && f < 0.55 && !(u.hopT > G.t)) { const w = aimJump(n, { x: o.x, z: o.z }, min(5.4, d - 6), 2.2); if (!w) { u.hopT = G.t + 1.2; return; } const c = u.cd; BS.use(n, u, HOPD); u.cd = c; u.hopT = G.t + HOP.dur + R(0.02, 0.18); }
  },
  fx(n, u, dt, q, V) { // 泥水一直往下滴；嘴角的口水；喉嚨鼓起來時的熱氣
    if (u.dP > 55) return; if (Math.random() < dt * 9 * q) { const s = Math.random() < 0.5 ? 1 : -1, k = Math.random(), o = k < 0.4 ? u.rig.at('spine1', [s * 2.1, R(1.4, 2.2), R(-1.6, 1.2)], H1) : k < 0.65 ? u.rig.at('raft', [-1.5, 3.4, R(-3, -2)], H1) : k < 0.85 ? u.rig.at('calf' + (s > 0 ? 'L' : 'R'), [s * 2.95, 1.7, -2.2], H1) : u.rig.at('fore' + (s > 0 ? 'L' : 'R'), [s * 2.75, 1.4, 1.1], H1); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.3, vz: 0, grav: 9.8, life: 1.3, s0: R(0.04, 0.1), s1: 0.05, a0: 0.95, a1: 0.9, c0: MUD[0], c1: MUD[1], ground: true }); }
    if (Math.random() < dt * 2.5 * q) { const o = u.rig.at('jaw', [R(-1.4, 1.4), 2.2, R(3.9, 4.6)], H1); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.2, vz: 0, grav: 9.8, life: 1.2, s0: R(0.03, 0.06), s1: 0.04, a0: 0.85, a1: 0.7, c0: 0xa89e80, c1: 0x7a7052, ground: true }); }
    if ((u.mdT = (u.mdT || 0) - dt) <= 0 && u.rig.st.v > 0.3) { u.mdT = 1.5; stain(n.x, n.z, 1.7, 14); } // 肚子拖過的泥痕
  }
});
})();
