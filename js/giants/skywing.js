'use strict';
/* 裂空屍翼（skywing）：翼展大約 16 公尺的飛天屍體，翅膀是人皮和廣告帆布縫成的。骨架動作用 js/giants/wings.js、飛行用 js/giants/sky.js。
   招式：swoop 俯衝用腳爪抓人飛起來再丟下、gust 停在空中用力拍三下颳風、bile 從喉囊吐一排腐液落在街上、slam 收翅膀整隻砸下來。
   弱點：發亮的喉囊、翅膀根部腫起來的地方。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.wings) return; const { smooth, lerp, sat, clamp } = BM.u, sin = Math.sin, cos = Math.cos, PI = Math.PI;
const hump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
/* 照時間表走的曲線：[[進度, 值], …]，中間是平滑的 */
const key = (L, u) => { if (u <= L[0][0]) return L[0][1]; for (let i = 1; i < L.length; i++) if (u < L[i][0]) { const a = L[i - 1], b = L[i], t = (u - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t); } return L[L.length - 1][1]; };
/* 颳風：三下，每一下往前拍到底的進度（行為那邊也用這個）。第一下之前翅膀先往後張到最大、停一下 */
const GUST = [0.36, 0.55, 0.74], GSTR = [[0, 0], [0.15, 1], [0.295, 1.18], [0.372, -1.05], [0.415, -0.95], [0.475, 1.05], [0.5, 1.1], [0.562, -1.05], [0.605, -0.95], [0.665, 1.05], [0.69, 1.1], [0.752, -1.05], [0.8, -0.9], [0.9, 0]];
/* 吐腐液：六口的進度 */
const BILE = [0.38, 0.45, 0.52, 0.59, 0.66, 0.73];
/* 砸下來：腳先著地（0.6）→ 身體被壓低 → 撐回來一點、抬頭吼 → 再蹲低 → 蹬地飛走 */
const SL = { H: [[0.6, 3.75], [0.63, 2.5], [0.662, 1.92], [0.705, 2.4], [0.745, 2.28], [0.778, 1.95], [0.79, 1.98], [0.822, 3.7], [0.86, 4]], P: [[0.44, -0.2], [0.48, 0.22], [0.585, 0.3], [0.655, 1.12], [0.71, 0.86], [0.75, 0.9], [0.785, 1.02], [0.822, 0.35], [0.9, 0.5]],
  W: [[0.3, 0], [0.4, 0.5], [0.46, 0.45], [0.5, 1.0], [0.6, 1.05], [0.652, -0.26], [0.7, 0.05], [0.745, 0.06], [0.782, 0.72], [0.802, 0.78], [0.846, -0.8], [0.9, -0.25], [0.97, 0]] };
const FT = [[0.62, -0.62], [-0.62, -0.62]], O0 = {}, YW = new Float64Array(9), T9 = new Float64Array(9);
/* 兩個旋轉取中間再扶正 */
const blend = (R, i, B, w) => { const a = i * 9; for (let q = 0; q < 9; q++) T9[q] = R[a + q] + (B[q] - R[a + q]) * w; let x = T9[1], y = T9[4], z = T9[7], l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; let e = T9[2], f = T9[5], g = T9[8]; const k = e * x + f * y + g * z; e -= x * k; f -= y * k; g -= z * k; l = Math.hypot(e, f, g) || 1; e /= l; f /= l; g /= l; R[a] = y * g - z * f; R[a + 3] = z * e - x * g; R[a + 6] = x * f - y * e; R[a + 1] = x; R[a + 4] = y; R[a + 7] = z; R[a + 2] = e; R[a + 5] = f; R[a + 8] = g; };
/* 這一格如果什麼都不加，身體中心離「飛的高度」多高、往前趴幾弧度（要把身體擺到指定的高度和角度時用） */
const base = (r, X) => { const P = ctl.P, h = lerp(P.low, P.cy, X.hov), B = r.st.X; return [h, B ? B.pit0 - B.pit : lerp(P.cruP, P.hovP, X.hov)]; };
const act = (r, A, X) => {
  const u = A.u, a = A.aim, s = r.s, st = r.st, yc = cos(r.yaw), ys = sin(r.yaw);
  if (A.k === 'swoop') {
    const up = hump(0.02, 0.14, 0.18, 0.3, u), open = smooth(0.2, 0.4, u), grip = smooth(0.585, 0.625, u), out = smooth(0.7, 0.9, u), hold = r.carry ? 1 : 0;
    X.pit -= 0.16 * up; X.up += 0.12 * up; X.jaw = Math.max(X.jaw, 0.95 * hump(0.06, 0.15, 0.26, 0.4, u), 0.6 * hump(0.48, 0.58, 0.66, 0.8, u)); X.sac += 0.12 * hump(0.04, 0.14, 0.24, 0.36, u); X.legP -= 0.3 * up + 0.75 * hump(0.36, 0.56, 0.64, 0.85, u);
    X.talon = lerp(lerp(X.talon, -1, open), 0.95, grip); if (!hold) X.talon = lerp(X.talon, 0.3, out); X.curl += 0.12 * up - 0.18 * hump(0.4, 0.56, 0.64, 0.84, u);
    { const y0 = r.y + 1.2 - (a ? a.y || r.gy(a.x, a.z) : 0), d = a ? (a.x - r.x) * ys + (a.z - r.z) * yc : 9, k = d > 1.5 ? Math.atan2(y0, d) : 0.5; X.headP = [0, lerp(-0.1, clamp(k, 0.05, 0.72), smooth(0.16, 0.26, u)) * (1 - smooth(0.6, 0.72, u)) + 0.12 * smooth(0.6, 0.72, u), hump(0.02, 0.12, 0.74, 0.92, u)]; } // 嘴對準要抓的人，抓完抬頭看前面
    if (a && !hold) { const w = hump(0.4, 0.575, 0.625, 0.74, u), y = (a.y || r.gy(a.x, a.z)) + 1.2; for (const [k, K] of [['legL', 1], ['legR', -1]]) X[k] = { x: a.x + yc * 0.42 * K * s, y, z: a.z - ys * 0.42 * K * s, w, back: 0.75, up: 0.6 }; }
  } else if (A.k === 'gust') {
    const on = smooth(0, 0.12, u) * (1 - smooth(0.82, 0.98, u)), q = key(GSTR, u), q1 = key(GSTR, u - 0.022), q2 = key(GSTR, u - 0.05); X.str = q; X.strW = on; X.amp = lerp(X.amp, 1.62, on); X.pit += on * (0.12 - 0.36 * q1); X.curl += on * (0.12 - 0.26 * q1); X.lift += on * (-0.62 * q2 - 0.1); X.fwd += on * (0.3 * q2 - 0.1); // 往前拍：身體往前撲、被頂起來、往後退；往後張：胸口打開
    X.legP += on * (0.1 - 0.42 * q2); X.lq = [on * (-0.2 * q2 + 0.16), on * (-0.05 * key(GSTR, u - 0.075) - 0.2)]; X.lk = [on * (0.3 + 0.42 * q2), on * (0.12 + 0.5 * key(GSTR, u - 0.075))]; X.talon = lerp(X.talon, -0.75 * sat(-q1) + 0.7 * sat(q1), on);
    X.jaw = Math.max(X.jaw, on * (0.25 + 0.7 * sat(-q1))); X.fold += on * 0.2 * sat(q) * hump(0.4, 0.44, 0.62, 0.65, u); X.sac += on * (0.1 + 0.1 * q1); X.tail += on * 0.4 * q2; X.shake += 0.5 * on * hump(0.2, 0.28, 0.3, 0.34, u); X.headP = [0, 0.32 - 0.3 * q1, 0.6 * on];
  } else if (A.k === 'bile') {
    const back = hump(0.02, 0.27, 0.325, 0.39, u), spit = smooth(0.345, 0.385, u) * (1 - smooth(0.78, 0.9, u)), w = smooth(0, 0.1, u) * (1 - smooth(0.88, 1, u)); let pu = 0; for (const t of BILE) pu = Math.max(pu, hump(t - 0.028, t - 0.004, t + 0.004, t + 0.045, u)); // 每一口：脖子往前甩一下、囊縮一下
    X.pit += -0.36 * back + (0.16 + 0.13 * pu) * spit; X.curl += -0.28 * back + (0.14 + 0.2 * pu) * spit; X.fwd += 0.4 * pu * spit - 0.35 * back; X.lift += 0.3 * back; const full = smooth(0.02, 0.29, u), left = 1 - 0.97 * smooth(0.37, 0.77, u); X.sac += (0.92 * full * left - 0.2 * smooth(0.6, 0.78, u) * (1 - smooth(0.9, 1, u))) + 0.05 * back * sin(A.t * 17) - 0.13 * pu * spit; st.emT = 1 + 1.7 * full * left - 0.55 * smooth(0.55, 0.78, u) * (1 - smooth(0.92, 1, u)); X.shake += 0.7 * hump(0.14, 0.28, 0.32, 0.38, u) + 0.2 * spit;
    X.headP = [0.07 * sin(u * 38) * spit, -0.85 * back + lerp(0.8, 0.26, smooth(0.38, 0.76, u)) * spit + 0.16 * pu * spit, w * Math.max(back, spit)]; X.jaw = Math.max(X.jaw * (1 - 0.7 * back), (0.78 + 0.32 * pu) * spit); X.amp = lerp(X.amp, 0.9, w); X.legP += 0.3 * back - 0.25 * spit + 0.25 * pu * spit; X.lk = [-0.35 * back + 0.3 * pu * spit, -0.15 * back + 0.42 * pu * spit]; X.talon = lerp(X.talon, 0.95, back);
  } else if (A.k === 'slam') {
    const rise = hump(0.02, 0.16, 0.3, 0.4, u), top = hump(0.3, 0.41, 0.44, 0.48, u), fall = hump(0.43, 0.47, 0.585, 0.62, u), gd = smooth(0.588, 0.6, u) * (1 - smooth(0.802, 0.83, u)), w = smooth(0.44, 0.49, u) * (1 - smooth(0.815, 0.9, u)), roar = hump(0.675, 0.7, 0.755, 0.785, u), [h0, p0] = base(r, X);
    X.lift += 0.12 * rise + w * (key(SL.H, u) - h0) - gd * (r.alt || 0); X.pit += smooth(0.43, 0.48, u) * (1 - smooth(0.82, 0.93, u)) * (key(SL.P, u) - p0) - 0.35 * top; X.up += key(SL.W, u); X.str = 0.2; X.strW = Math.max(top, smooth(0.44, 0.47, u) * (1 - smooth(0.85, 0.95, u))); X.fold += 0.5 * fall + 0.3 * gd * (1 - smooth(0.76, 0.8, u)) + 0.1 * hump(0.76, 0.78, 0.8, 0.83, u);
    X.curl += -0.2 * top + 0.12 * fall + 0.3 * hump(0.6, 0.65, 0.67, 0.7, u) - 0.3 * roar + 0.25 * hump(0.755, 0.78, 0.79, 0.815, u); X.jaw = Math.max(X.jaw, 0.9 * hump(0.32, 0.4, 0.55, 0.6, u), 1.0 * roar); X.headP = [0.3 * sin((u - 0.69) * 60) * roar, key([[0.44, 0.35], [0.5, 0.75], [0.6, 0.6], [0.645, 0.95], [0.7, -0.2], [0.755, -0.1], [0.785, 0.5], [0.83, -0.35], [0.92, 0]], u), 0.92 * smooth(0.43, 0.48, u) * (1 - smooth(0.84, 0.96, u))];
    X.shake += 0.9 * hump(0.6, 0.606, 0.63, 0.68, u) + 0.3 * roar; X.sac += 0.2 * roar - 0.12 * hump(0.61, 0.65, 0.67, 0.7, u); X.tail += -0.3 * fall + 0.35 * gd; X.talon = lerp(lerp(X.talon, -1, Math.max(top, fall)), 0, smooth(0.585, 0.61, u) * (1 - smooth(0.81, 0.84, u)));
    /* 兩隻腳：掉下來時往下伸，碰到地的那一刻釘住，蹬完才離地 */
    if (u > 0.5) { if (u < 0.596) st.plant = null; else if (!st.plant && u < 0.8) st.plant = FT.map(([x, z]) => ({ x: r.x + (yc * x + ys * z) * s, z: r.z + (-ys * x + yc * z) * s })); const off = smooth(0.812, 0.86, u); for (let i = 0; i < 2; i++) { const [x, z] = FT[i], bx = r.x + (yc * x + ys * z) * s, bz = r.z + (-ys * x + yc * z) * s, q = st.plant && st.plant[i], g = r.gy(bx, bz); X[i ? 'legR' : 'legL'] = { x: q ? lerp(q.x, bx, off) : bx, z: q ? lerp(q.z, bz, off) : bz, y: g + 0.29 * s + (u < 0.6 ? (r.alt || 0) : off * ((r.alt || 0) + 1.2)), w: smooth(0.5, 0.56, u) * (1 - smooth(0.825, 0.86, u)), back: 0.12, up: 0.62 }; } st.flat = smooth(0.585, 0.602, u) * (1 - smooth(0.805, 0.83, u)); }
  }
};
/* 平常的小動作 */
const idle = (r, X, dt) => {
  const st = r.st, A = r.act, hov = X.hov, P = ctl.P, ez = k => 1 - Math.exp(-dt * k); st.flat = 0; st.emT = 1; if (!A || A.k !== 'slam') st.plant = null;
  if (!st.ra) { st.ra = 1; for (const T of st.ropes) { if (T.nm === 'tail') T.ra = [0.3, 0.34, 0.34, 0.27, 0.22, 0.2, 0.2, 0.2]; if (T.nm === 'hair') T.ra = [0.36, 0.34, 0.28, 0.2]; if (/^flg/.test(T.nm)) T.ra = [0.16, 0.14, 0.1]; } }
  P.pitMax = A && A.k === 'swoop' ? 0.75 : lerp(0.4, 0.85, hov); // 往前飛的時候嘴朝前面，不要往下掛
  X.talon = lerp(0.42, 0.5, hov); st.cr = (st.cr || 0) + ((r.carry ? 1 : 0) - (st.cr || 0)) * ez(5); if (st.cr > 0.01) { X.legP -= 0.95 * st.cr * (1 - hov); X.talon = lerp(X.talon, 0.95, st.cr); }
  /* 停在空中：往下拍時身體被頂起來，兩條腿慢半拍往後甩、再盪回來，左右不一樣 */
  { const q = -(st.vs || 0) * hov * (st.X ? Math.min(1.3, st.X.rel || 0) : 0), n = dt > 0.04 ? 2 : 1; st.l0 = st.l0 || { a: 0, b: 0, c: 0, d: 0 }; for (let i = 0; i < n; i++) { const h = dt / n; BM.spr(st.l0, 'a', 0.42 * q, 34, 4.2, h); BM.spr(st.l0, 'b', 0.36 * q, 24, 3.6, h); BM.spr(st.l0, 'c', st.l0.a * 1.5 - 0.1, 46, 5, h); BM.spr(st.l0, 'd', st.l0.b * 1.7 + 0.1, 36, 4.6, h); } const t = X.t; X.lq = [st.l0.a + hov * (0.07 * sin(t * 0.9) - 0.12), st.l0.b + hov * (0.08 * sin(t * 0.73 + 2) + 0.14)]; X.lk = [st.l0.c - hov * 0.1, st.l0.d + hov * 0.12]; }
  if (r.alert && !A) X.jaw += 0.12 + 0.12 * sat(sin(X.t * 0.9) * 3 - 2);
  if (st.cry > 0) { const k = smooth(0, 0.25, 1.5 - st.cry) * smooth(0, 0.4, st.cry); X.jaw = Math.max(X.jaw, k); X.sac += 0.14 * k; X.shake += 0.25 * k; X.headP = [0, -0.25, 0.5 * k]; }
  /* 沒有在飛（看模型的時候）：好好站在地上，腳趾整根壓著地 */
  if (!r.fly && !A && !(r.alt > 0.05) && X.v < 0.2) { const [h0, p0] = base(r, X), yc = cos(r.yaw), ys = sin(r.yaw), g = r.gy(r.x, r.z); X.lift += 3.98 - h0; X.pit += 0.1 - p0; X.amp = 0.22; X.frq = 0.5; X.up += 0.16; X.talon = 0; st.flat = 1; [[0.6, 0.12], [-0.58, -0.22]].forEach(([x, z], i) => { X[i ? 'legR' : 'legL'] = { x: r.x + (yc * x + ys * z) * r.s, z: r.z + (-ys * x + yc * z) * r.s, y: g + 0.26 * r.s, w: 1, back: 0.13, up: 0.66 }; }); X.lq = X.lk = null; }
};
/* 頭髮：濕的，貼著後腦往下垂，飛起來順著風往後飄，一節慢一節；不會整束朝天 */
const extra = (r, X, dt, chain, b) => {
  const st = r.st, I = [b.hair_0, b.hair_1, b.hair_2], F = X.F; if (I[0] === undefined) return; const H = st.hr || (st.hr = [0, 1, 2].map(() => ({ x: 0, y: -1, z: 0 })));
  chain[I[0]] = () => { const R = r.R, p = r.p, d = r.def, hd = b.head * 9; r.inherit(I[0]); const bx = -R[hd + 2], bz = -R[hd + 8], vx = -(st.vx || 0), vz = -(st.vz || 0), vy = clamp(-(F.vy || 0), -14, 14), sp = Math.hypot(vx, vz, vy), t = X.t;
    for (let j = 0; j < 3; j++) { const i = I[j], w = Math.min(1.9, sp * 0.13), n = sp > 0.1 ? w / sp : 0, fl = 0.05 + 0.05 * Math.min(2.4, sp * 0.16), h = H[j]; let x = bx * (0.55 - 0.18 * j) + vx * n + fl * sin(t * 6.1 - j * 1.3), y = -0.95 + clamp(vy * n, -0.6, 1.15) + fl * sin(t * 7.7 - j * 1.6 + 1), z = bz * (0.55 - 0.18 * j) + vz * n + fl * cos(t * 5.3 - j * 1.1); const l = Math.hypot(x, y, z) || 1, k = 1 - Math.exp(-dt * (9 - j * 2.4)); h.x += (x / l - h.x) * k; h.y += (y / l - h.y) * k; h.z += (z / l - h.z) * k;
      if (j) { const q = I[j - 1]; for (let e = 0; e < 9; e++) R[i * 9 + e] = R[q * 9 + e]; r.fk(i); } r.aim(i, p[i * 3] + h.x, p[i * 3 + 1] + h.y, p[i * 3 + 2] + h.z); r.done[i] = 1; } void d; };
};
/* 最後：踩在地上的腳把腳掌、腳趾放平；喉囊多亮 */
const FEET = [['toeL', 'toetL', 'halL', 'haltL'], ['toeR', 'toetR', 'halR', 'haltR']];
const late = (r, X, dt, b) => {
  const st = r.st; st.emT *= 1 + 1.1 * (1 - (G.dayF === undefined ? 1 : G.dayF)); st.emK = (st.emK === undefined ? 1 : st.emK) + (st.emT - (st.emK === undefined ? 1 : st.emK)) * (1 - Math.exp(-dt * 14)); if (r.emU) r.emU.value = st.emK;
  r.feet.length = 0; const w = st.flat || 0; if (w < 0.01) return; const c = cos(r.yaw), s = sin(r.yaw); YW[0] = c; YW[1] = 0; YW[2] = s; YW[3] = 0; YW[4] = 1; YW[5] = 0; YW[6] = -s; YW[7] = 0; YW[8] = c;
  for (const f of FEET) { for (const n of f) { r.fk(b[n]); blend(r.R, b[n], YW, w); } const o = r.pt(f[0], O0); r.feet.push({ x: o.x, z: o.z, sw: w < 0.9 }); }
};
/* 死掉以後：囊破掉、癟下去、不亮了 */
const lateDead = (r, dt, b) => { const st = r.st, k = st.gT >= 0 ? 1 - Math.exp(-dt * 3.2) : 0; r.sc[b.sac] += (0.55 - r.sc[b.sac]) * k; st.emK = (st.emK === undefined ? 1 : st.emK) * (1 - (st.gT >= 0 ? 0.9 : 0.25) * Math.min(1, dt * 1.6)); if (r.emU) r.emU.value = st.emK; };
const ctl = BM.wings({ cy: 4.2, low: 1.55, legH: [-0.42, 0.62, 0.42], hovP: 0.2, cruP: 1.2, gliP: 1.36, f0: 0.62, f1: 0.92, ampC: 0.6, ampH: 0.74, bob: 0.5, pb: 0.1, toeO: -0.5, toeC: 1.15, lieP: 0.78, act, idle, extra, late, lateDead, feet: { slam: 1 }, tipG: 0.44, crash: { bounce: 0.4, slide: 3.4, body: 0.5, rad: { spine: 0.42, spine1: 0.6, spine2: 0.66, neck: 0.5, neck1: 0.5, neck2: 0.4, head: 0.5, beakL: 0.16, beakR: 0.16, fingDL0: 0.24, fingDR0: 0.24, fingDL1: 0.18, fingDR1: 0.18, fingCL0: 0.18, fingCR0: 0.18, toetL: 0.2, toetR: 0.2, haltL: 0.16, haltR: 0.16 } } });
/* 發光的地方外面一圈光暈（看模型的工具和遊戲共用）；另外 r.demoB＝看模型時代替遊戲特效的腐液 */
const haloTex = (k, u, v) => { const m = Math.hypot(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.8); return [a, a, a]; };
const halos = (r, L) => { const st = r.st, e = st.emK === undefined ? 1 : st.emK, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), o = r.at('sac', [0, 5.24, 0.62], O0), k = r.sc[r.def.bi.sac] || 1; L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 0.5 * k * r.s, c: 0xc88c34, o: Math.min(0.6, (0.04 + 0.2 * nt) * e) }, { k: 0, x: o.x, y: o.y, z: o.z, s: 1.5 * k * r.s, c: 0xb07428, o: Math.min(0.4, (0.015 + 0.13 * nt) * e) }); for (const q of r.demoB || []) L.push({ k: 0, x: q.x, y: q.y, z: q.z, s: q.s, c: 0x8a7428, o: 0.45 }); return L; };
/* 看模型的工具：吐腐液時讓人看得到吐出去的東西（遊戲裡是真的液體特效） */
const bileDemo = { setup(r) { r.fly = { air: 1, vy: 0, v: 0, bank: 0, pitch: 0, flap: 0.85, fold: 0, hover: 1, dive: 0, land: 0 }; r.alt = 6; r.demoB = []; }, step(r, S, dt) { r.alt = 6; if (r.act) r.act.aim = { x: S.tgt.x, y: 0, z: S.tgt.z }; for (const q of r.demoB) { q.t += dt; if (q.y > 0.25) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= 11 * dt; } else q.s *= 1 - dt * 1.5; } if (r.act && r.act.k === 'bile') for (let i = 0; i < 6; i++) if (r.act.u >= BILE[i] && !(r.demoN > i)) { r.demoN = i + 1; const m = r.at('head', [0, 5.95, 1.5], {}); for (let j = 0; j < 7; j++) { const d = 7 + i * 1.7, T = 0.75; r.demoB.push({ t: 0, x: m.x, y: m.y, z: m.z, vx: (j - 3) * 0.12, vy: (0 - m.y) / T + 5.5 * T - j * 0.35, vz: (S.z + d - m.z) / T - j * 0.7, s: 0.42 - j * 0.035 }); } } } };
BM.reg('skywing', { fly: 1, ctl, halos, haloTex,
  sh: [['pelvis', 1.3, 0.42, [0, 2.8, 0]], ['spine2', 1.7, 0.5, [0, 4.4, 0]], ['tail_4', 0.6, 0.25], ['memDL', 1.5, 0.36], ['memDR', 1.5, 0.36], ['memCL', 1.3, 0.3], ['memCR', 1.3, 0.3], ['memAL', 1.3, 0.24], ['memAR', 1.3, 0.24]],
  light: [['sac', 0xb8ad50, 4.2, 0.42, [0, 5.24, 0.6]]],
  demo: Object.assign(BM.flyDemo({ v: 10, alt: 12, low: 1.3, T: 2.8, top: 13, land: 0, steepT: 3.9, hovAlt: 6, hang: { gust: 3.6, bile: 3.3 }, more: { bile: bileDemo } }), { stagger: { dur: 2, v: 0, setup(r) { bileDemo.setup(r); r.demoB = null; }, step(r) { r.alt = 6 - 1.2 * smooth(0, 1, r.act ? r.act.u : 1); } } }) });
BM.SKYW = { GUST, BILE };
void PI;

/* ================= 行為（在 node 裡看模型時跑不到這裡） ================= */
const BS = G.beasts; if (!BS || !BS.add || !BS.api || !BS.sky || !BS.dive) return; const { X, P, R, fwd, say, snd, VF, low, area, hitPlayer, hurtNpc, dust } = BS.api, W = G.world, E = G.ent, hyp = Math.hypot, abs = Math.abs, max = Math.max, min = Math.min, O = {}, O2 = {}, O3 = {};
/* 聲音：兩條喉嚨同時叫（頭裂成兩半），高低差一點點，聽起來怪怪的 */
const SG = () => G.undeadSnd.gen, S0 = {
  screech: () => { const { vox, hiss, mix } = SG(), one = (k, f) => vox(1.7, { f: [[0, 330 * k], [0.1, 860 * k], [0.45, 700 * k], [0.7, 560 * k], [1, 230 * k]], F: [[1050 * f, 190, 1], [2250 * f, 320, 0.65], [3500, 420, 0.32]], n: 0.75, r: 0.6, rf: 34, j: 0.05, e: [[0, 0], [0.05, 1], [0.55, 0.8], [1, 0]], d: 3 }); return mix([one(1, 1), 1], [one(1.075, 0.93), 0.8, 0.03], [hiss(1.7, { bp: [[0, 2600], [0.3, 3600], [1, 1500]], w: 1300, e: [[0, 0], [0.08, 0.5], [0.6, 0.35], [1, 0]] }), 0.35]); },
  hurt: () => { const { vox, mix } = SG(), one = k => vox(0.6, { f: [[0, 520 * k], [0.18, 780 * k], [1, 300 * k]], F: [[1150, 200, 1], [2400, 340, 0.55]], n: 0.8, r: 0.75, rf: 31, e: [[0, 0], [0.06, 1], [0.4, 0.7], [1, 0]], d: 3 }); return mix([one(1), 1], [one(1.09), 0.7, 0.02]); },
  die: () => { const { vox, hiss, mix } = SG(), one = k => vox(2.5, { f: [[0, 700 * k], [0.12, 880 * k], [0.5, 480 * k], [1, 95 * k]], F: [[1000, 190, 1], [2100, 320, 0.6], [420, 110, 0.5]], n: 0.9, r: 0.75, rf: 27, j: 0.08, e: [[0, 0], [0.04, 1], [0.6, 0.75], [1, 0]], d: 3.4 }); return mix([one(1), 1], [one(1.06), 0.75, 0.04], [hiss(2.5, { bp: [[0, 1900], [1, 420]], w: 700, e: [[0, 0], [0.1, 0.4], [1, 0]] }), 0.4]); },
  gust: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(1.15, { bp: [[0, 130], [0.28, 560], [0.6, 300], [1, 90]], w: 320, e: [[0, 0], [0.26, 1], [0.55, 0.5], [1, 0]] }), 1.2], [hiss(1.15, { bp: 95, w: 70, e: [[0, 0], [0.2, 1], [0.6, 0.3], [1, 0]] }), 0.9], [clicks(1.0, 11, { lo: 260, hi: 900, len: 0.045 }), 0.3, 0.12]); }, // 帆布翅膀：一大口風、啪啦啪啦
  spit: () => { const { vox, hiss, mix } = SG(); return mix([vox(0.7, { f: [[0, 78], [0.4, 130], [1, 62]], F: [[380, 90, 1], [820, 150, 0.6], [1500, 240, 0.25]], n: 1.15, r: 0.95, rf: 17, e: [[0, 0], [0.1, 1], [0.6, 0.6], [1, 0]], d: 3.4, low: 1 }), 1], [hiss(0.55, { bp: [[0, 700], [0.3, 1700], [1, 500]], w: 800, e: [[0, 0], [0.12, 1], [0.5, 0.4], [1, 0]] }), 0.6, 0.05]); }
};
/* 兩隻腳爪中間那一點 */
const claw = r => { const a = r.at('toeL', [0.55, 0.06, 0.42], O), b = r.at('toeR', [-0.55, 0.06, 0.42], O2); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }; };
/* 抓著人：吊在兩隻爪子下面 */
const hold = (n, u, isP) => ({ dur: isP ? 2.7 : R(2, 2.8), sq: isP ? 6 : 0, at: () => { const c = claw(u.rig); return { x: c.x, y: c.y - 1.45, z: c.z }; }, done(g) { const F = fwd(n); snd('skywing_screech', n, { v: 0.7, r: 1.15, far: 90 }); if (isP) say('牠把你丟下來了！', 1.8); else (u.drops = u.drops || []).push(g.who); BS.letGo(g, isP ? 3.2 : 4, F.x, F.z); } });
function snatch(n, u) { // 俯衝到最低點：抓得到人就抓走，抓不到就用爪子掃過去
  const c = claw(u.rig), p = P(), F = fwd(n), dp = hyp(p.x - c.x, p.z - c.z); Sfx.swing(); snd('skywing_gust', n, { v: 0.8, r: 1.35, must: true, far: 60 }); if (u.alt < 2.6) dust(c.x, c.z, 12, 5);
  if (dp < 2.1 && abs(p.y - X.surf(p.x, p.z)) < 2 && BS.canGrab(n, 'player')) { hitPlayer(n, 6, F.x, F.z, 0); if (!p.dead && BS.grab(n, 'player', hold(n, u, true))) { say('你被抓上天了！' + (X.heldT ? X.heldT() : ''), 2); return; } }
  let q = null, qd = 2.3; X.near(c.x, c.z, 2.3, (o, d) => { if (d < qd && BS.canGrab(n, o)) { qd = d; q = o; } }); if (q && dp > 2.1) BS.grab(n, q, hold(n, u, false));
  area(n, c.x, c.z, 2.2, o => { if (o !== q) X.fling(o, F.x, F.z, R(6, 9), R(3, 5), R(45, 80), n); }, () => hitPlayer(n, 24, F.x, F.z, 7, '被牠的腳爪掃飛了！'), v => { X.shoveCar(v, F.x, F.z, 6, 110); Sfx.crash(Sfx.vol(v.x, v.z)); G.fx.part(v.x, 1.4, v.z, 'spark', 12, 6); });
}
/* 颳風：正前方一條扇形，人被吹倒、機車小車被推走；有牆擋著就吹不到 */
const HALF = 0.3, REACH = 21;
function gust(n, u, a, k) {
  const F = fwd(n), p = P(), V = VF(), gy = X.surf(n.x, n.z); snd('skywing_gust', n, { v: 1, r: 0.86 + k * 0.05, must: true, far: 90 }); G.shake = max(G.shake, 0.45 * sat(1 - u.dP / 32));
  const open = o => { const y = gy + u.alt + 2.5, dx = o.x - n.x, dy = (o.y || 0) + 1.1 - y, dz = o.z - n.z, l = hyp(dx, dy, dz) || 1; return W.rayHit(n.x, y, n.z, dx / l, dy / l, dz / l, l - 0.7, true) >= l - 0.75; };
  area(n, n.x, n.z, REACH, (o, d) => { if (!open(o)) return; const q = 1 - d / REACH; X.fling(o, F.x, F.z, 3.5 + 5 * q, 2 + 2.6 * q, 6 + 14 * q, n); }, d => { if (a.pl || !open(p)) return; a.pl = 1; hitPlayer(n, 15 + 9 * (1 - d / REACH), F.x, F.z, 5.5, '被牠搧出來的狂風吹倒了！'); }, (v, d) => { const l = v.len || (v.spec && v.spec.l) || 4; if (l > 5.6 || !open(v)) return; const q = 1 - d / REACH; X.shoveCar(v, F.x, F.z, (v.type === 'scooter' || v.type === 'bike' ? 7 : 3.2) * (0.4 + q), 18); }, { x: F.x, z: F.z, k: cos(HALF), h: 4 });
  if (!V || !V.puff || u.dP > 90) return; const N = low() ? 12 : 30; if (V.decal) V.decal('ring', n.x, 0, n.z, { size: 1, grow: 7, ringT: 0.5, alpha: 0.35 });
  for (let i = 0; i < N; i++) { const b = R(-HALF, HALF) * 1.05, d = R(1.5, 13), sx = F.x * cos(b) + F.z * sin(b), sz = F.z * cos(b) - F.x * sin(b), x = n.x + sx * d, z = n.z + sz * d, v = R(9, 15) * (1 - d / 30), bit = i % 4 === 0; V.puff('dust', { x, y: X.surf(x, z) + R(0.1, bit ? 1.6 : 0.8), z, vx: sx * v, vy: R(0.4, bit ? 3.4 : 1.8), vz: sz * v, life: R(0.7, 1.4), s0: bit ? 0.05 : 0.35, s1: bit ? 0.06 : R(1.4, 2.6), a0: bit ? 1 : 0.42, a1: bit ? 0.8 : 0, c0: bit ? 0x4a4438 : 0x9a9182, c1: bit ? 0x35302a : 0x77705f, drag: bit ? 0.6 : 1.5, grav: bit ? 4 : 0 }); } // 沙塵、碎紙、樹葉被吹起來
}
/* 腐液：從喉囊吐出來，一團接一團，由近到遠落成一排；地上會留一攤燙腳的 */
const pool = (h, dt, q, V) => { if ((h.fT -= dt) > 0) return; h.fT = 0.1 / q; const a = R(0, 6.28), d = Math.sqrt(Math.random()) * h.r * 0.85, f = sat((h.life - h.t) / 1.2), y = h.y + 0.08; V.puff('mist', { x: h.x + cos(a) * d, y, z: h.z + sin(a) * d, vx: 0, vy: R(0.3, 0.8), vz: 0, life: R(0.7, 1.2), s0: 0.18, s1: R(0.5, 0.9), a0: 0.26 * f, a1: 0, c0: 0xa89a4a, c1: 0x6e6838, drag: 1 }); if (Math.random() < 0.5) V.puff('blood', { x: h.x + cos(a) * d, y, z: h.z + sin(a) * d, vx: R(-0.4, 0.4), vy: R(1, 2.2), vz: R(-0.4, 0.4), life: 0.6, s0: 0.05, s1: 0.03, a0: 0.9 * f, a1: 0.3, c0: 0xb8a63c, c1: 0x7c6e28, grav: 7, ground: true }); };
function spit(n, u, a, i) {
  const m = u.rig.at('head', [0, 5.95, 1.5], O3), F = fwd(n), d0 = a.aim ? hyp(a.aim.x - n.x, a.aim.z - n.z) : 11, d = max(3, d0 - 3.6 + i * 1.9), side = R(-0.35, 0.35), to = { x: n.x + F.x * d + F.z * side, z: n.z + F.z * d - F.x * side }; snd('skywing_spit', n, { v: 0.8, r: R(0.92, 1.12), must: true, far: 60 });
  BS.toss(n, { x: m.x, y: m.y, z: m.z, to, T: 0.75, g: 11, r: 0.6, dmg: 14, pw: 0, rad: 1.6, stay: 0, trail(s, dt) { const V = VF(); if (!V || !V.puff) return; for (let k = 0; k < (low() ? 1 : 3); k++) V.puff('blood', { x: s.x + R(-0.12, 0.12) - s.vx * dt * k * 0.4, y: s.y + R(-0.12, 0.12) - s.vy * dt * k * 0.4, z: s.z + R(-0.12, 0.12) - s.vz * dt * k * 0.4, vx: s.vx * 0.35, vy: s.vy * 0.35, vz: s.vz * 0.35, life: R(0.18, 0.34), s0: R(0.16, 0.3), s1: 0.06, a0: 0.95, a1: 0.4, c0: 0xb0a040, c1: 0x6e6028, grav: 5 }); },
    hit(s, k, x, y, z, who) {
      const V = VF(), gy = X.surf(x, z); if (k === 'player') hitPlayer(n, 14, F.x, F.z, 0, '被腐液噴到了，好燙！'); else if (k === 'npc') hurtNpc(n, who, 60, F.x, F.z); else if (k === 'car') E.damageVeh(who, 60, false); Sfx.noise(0.3, 0.35 * Sfx.vol(x, z), 700);
      if (V && V.puff) for (let j = 0; j < (low() ? 6 : 14); j++) { const b = R(0, 6.28), v = R(1, 4.5); V.puff('blood', { x, y: gy + 0.15, z, vx: cos(b) * v, vy: R(1.5, 4.5), vz: sin(b) * v, life: R(0.4, 0.8), s0: R(0.06, 0.16), s1: 0.05, a0: 0.95, a1: 0.5, c0: 0xb0a040, c1: 0x6a5c26, grav: 11, ground: true }); }
      if (V && V.decal) V.decal('pool', x, 0, z, { size: 1.45, life: 8, fade: 3, alpha: 0.9, tint: [0.95, 1.5, 0.35] }); BS.hazard({ x, z, r: 1.45, life: 4.6, dps: 4.5, car: 6, n, fx: pool, msg: '踩到腐液了，腳底在冒煙！快離開！' }); return true;
    } });
}
const cry = r => n => snd('skywing_screech', n, { v: 1, r, must: true, far: 110 }); /* 出招前先叫一聲 */
const SW = BS.sky({ span: 8, v: 9.5, vmax: 15, turn: 0.95, alt: [10, 14], high: [20, 30], climb: 5.5, sink: 7.5, low: 1.5, orbit: 17, glide: 0.5, app: 27, carry: 9 });
BS.add({
  id: 'skywing', name: '裂空屍翼', cls: 'sky', fly: SW, hp: 5200, rad: 1.6, run: 6, walk: 4, turn: 0.95, scare: 70, drop: [2600, 4800], dropR: 5, stag: 420, stagCd: 9, stagD: 1.2, emit: [1.05, 0.95, 0.56], glow: [0, 0, 0], fillK: 0.42, near: 60,
  warn: ['裂空屍翼從天上飛過來了', '地上出現大影子就往旁邊跑。打牠發亮的喉囊和翅膀根部最痛，被抓走就掙脫'],
  s: { hurt: ['skywing_hurt', 1, 0.85], die: ['skywing_die', 1, 1], warn: ['skywing_screech', 0.95, 0.6], groan: [['skywing_screech', 0.82], ['skywing_spit', 0.8], ['skywing_screech', 1.1]] }, snd: S0,
  step(n, u, s, d, q) { if (q > 0.02) { Sfx.noise(0.3, 0.3 * q, 170); Sfx.noise(0.06, 0.1 * q, 1100, 'highpass'); } }, // 每拍一下翅膀：一口風、帆布啪一聲
  pm: { head: 1.25, torso: 0.9, weak: 2.4, armL: 0.45, armR: 0.45, legL: 0.65, legR: 0.65, tent: 0.55 },
  onHit: (n, u) => u.rig.fly && u.rig.fly.land > 0.5 ? 1.3 : 1, /* 趴在地上的時候比較痛 */
  hitFx(n, u, part, x, y, z, dx, dz, dmg) {
    const V = VF(), c = part === 'weak' ? [0xc4ae44, 0x7a6628] : [0x9a8a70, 0x6a5c4a]; BS.gush(n, x, y, z, dx, dz, min(80, dmg * (part === 'weak' ? 0.7 : part === 'armL' || part === 'armR' ? 0.35 : 0.8))); if (!V || !V.puff) return;
    if (part === 'weak') for (let i = 0; i < (low() ? 5 : 11); i++) V.puff('blood', { x, y, z, vx: -dx * R(1, 4) + R(-1.4, 1.4), vy: R(0.4, 3), vz: -dz * R(1, 4) + R(-1.4, 1.4), life: R(0.5, 1), s0: R(0.05, 0.14), s1: 0.05, a0: 0.95, a1: 0.5, c0: c[0], c1: c[1], grav: 9, ground: true }); // 弱點噴黃水
    else if (part === 'armL' || part === 'armR') for (let i = 0; i < (low() ? 2 : 5); i++) V.puff('dust', { x, y, z, vx: R(-1, 1), vy: R(-0.4, 0.8), vz: R(-1, 1), life: R(0.8, 1.6), s0: R(0.03, 0.09), s1: 0.05, a0: 0.9, a1: 0.5, c0: c[0], c1: c[1], drag: 2, grav: 1.6 }); // 翼膜：布屑、皮屑慢慢飄下來
  },
  onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; },
  attacks: [
    Object.assign({ k: 'swoop' }, BS.dive({ v: 18, low: 1.25, out: 24, up: 12, min: 9, max: 36, w: 2.7, shade: 2.6, go: cry(1.04) }), { cd: [1.6, 3], own: [3, 6], first: [0.5, 2], w: 4, hits: [[0.6, snatch]], tip: '牠要衝下來抓人了——往旁邊跑！' }),
    Object.assign({ k: 'slam' }, BS.dive({ steep: 1, low: 0, max: 26, top: 14, w: 2.6, shade: 2.6, time: 3.9, go: cry(0.82) }), { lock: 0.28, cd: [2.2, 3.8], own: [11, 17], first: [7, 13], w: 2, hits: [[0.6, (n, u) => { u.carT = G.t + 1; BS.smash(n, n.x, n.z, 3.3, 1.8, '被牠整隻砸下來的震波震飛了！', { snd: ['skywing_gust', 0.6, 1] }); }]], tip: '牠飛到頭頂上，要整隻砸下來——快離開影子！' }),
    { k: 'gust', dur: 3.6, at: [6, 15], alt: 5.5, face: 0.6, lock: 0.05, cd: [1.8, 3.2], own: [9, 14], first: [3, 8], w: 2.4, start(n, u, a) { a.pl = 0; cry(0.92)(n); }, hits: [...GUST.map((t, k) => [t - 0.015, (n, u, a) => gust(n, u, a, k)])], tip: '牠停在空中要搧風了——躲到牆後面，或跑到牠旁邊！' },
    { k: 'bile', dur: 3.3, at: [8, 18], alt: 6, face: 0.6, lock: 0.24, cd: [1.8, 3.2], own: [7, 12], first: [2, 6], w: 2.6, start(n) { snd('skywing_spit', n, { v: 0.8, r: 0.6, must: true, far: 60 }); }, hits: [...BILE.map((t, i) => [t, (n, u, a) => spit(n, u, a, i)])], tip: '喉囊鼓起來了，要吐腐液——往旁邊跑！' }
  ],
  each(n, u, dt) {
    u.rig.carry = !!BS.holding(n); if (u.drops) for (let i = u.drops.length - 1; i >= 0; i--) { const o = u.drops[i]; if (!o || o.removed || o.hp <= 0) { u.drops.splice(i, 1); continue; } if (o.air) continue; u.drops.splice(i, 1); dust(o.x, o.z, 6, 2); Sfx.punch && Sfx.punch(Sfx.vol(o.x, o.z)); hurtNpc(n, o, R(70, 130), 0, 0); } // 從天上丟下去的路人
    if (u.yell === undefined) u.yell = G.t + R(0.5, 2); if (!u.only && u.tgt && !u.atk && u.yell < G.t) { u.yell = G.t + R(14, 26); snd('skywing_screech', n, { v: 0.9, r: R(0.9, 1.05), must: true, far: 120 }); X.NOI(n.x, n.z, 60); u.rig.st.cry = 1.5; }
    u.rig.st.cry = max(0, (u.rig.st.cry || 0) - dt);
  },
  fx(n, u, dt, q, V) { // 喉囊滴下來的黃水、低飛時捲起來的沙
    if (u.dP < 45 && Math.random() < dt * 5 * q) { const o = u.rig.at('sac', [R(-0.1, 0.1), 4.95, 0.64], O3); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.5, vz: 0, life: 1.6, s0: 0.06, s1: 0.07, a0: 0.9, a1: 0.7, c0: 0xb0a040, c1: 0x6e6028, grav: 9, ground: true }); }
    if (u.alt < 4 && u.F && u.F.v > 7 && Math.random() < dt * 24 * q) { const x = n.x + R(-2, 2), z = n.z + R(-2, 2); V.puff('dust', { x, y: X.surf(x, z) + 0.2, z, vx: sin(n.yaw) * u.F.v * 0.4, vy: R(0.4, 1.4), vz: cos(n.yaw) * u.F.v * 0.4, life: R(0.7, 1.3), s0: 0.4, s1: R(1.4, 2.4), a0: 0.36, a1: 0, c0: 0x9a9182, c1: 0x77705f, drag: 1.8 }); }
  },
  /* 喉囊外面一圈暗黃色的光暈，吐之前會慢慢變大變亮 */
  onLand(n, u) { const V = VF(), o = u.rig.pt('sac', O3); if (!V || !V.puff) return; for (let i = 0; i < (low() ? 10 : 24); i++) { const a = R(0, 6.28), v = R(1, 5); V.puff('blood', { x: o.x, y: X.surf(o.x, o.z) + 0.3, z: o.z, vx: cos(a) * v, vy: R(1, 5), vz: sin(a) * v, life: R(0.6, 1.1), s0: R(0.07, 0.2), s1: 0.06, a0: 0.95, a1: 0.5, c0: 0xb0a040, c1: 0x6a5c26, grav: 10, ground: true }); } if (V.decal) V.decal('pool', o.x, 0, o.z, { size: 2, life: 40, alpha: 0.85, tint: [0.95, 1.5, 0.35] }); } // 摔下來喉囊爆開
});
/* 喉囊的光暈：兩張疊加的貼片，大小、位置照前半的 halos */
let HM = null; const HL = [], glowMat = () => { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(); return T && T.round && THREE.Sprite ? (HM = HM || new THREE.SpriteMaterial({ map: T.round, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })) : null; };
G.onTick.push(() => {
  const C = G.camera; for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'skywing' || n.removed || !u.inst || !u.inst.grp || !u.inst.grp.add) continue;
    if (!u.sacGlow) { const m = glowMat(); if (!m) return; u.sacGlow = [0, 1].map(() => { const q = new THREE.Sprite(m.clone()); q.renderOrder = 4; u.inst.grp.add(q); return q; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const q of u.sacGlow) q.material.dispose(); }; }
    const on = u.dP < 130 && u.vis !== false; HL.length = 0; if (on) halos(u.rig, HL); const e = C && C.matrixWorld.elements, g = u.inst.grp.position; u.sacGlow.forEach((q, i) => { const h = HL[i]; q.visible = !!(on && h && h.o > 0.01); if (!q.visible) return; const k = e ? 0.42 : 0; q.position.set(h.x - g.x + (e ? e[8] * k : 0), h.y - g.y + (e ? e[9] * k : 0), h.z - g.z + (e ? e[10] * k : 0)); q.scale.set(h.s * 2, h.s * 2, 1); q.material.color.setHex(h.c); q.material.opacity = h.o; }); }
});
})();
