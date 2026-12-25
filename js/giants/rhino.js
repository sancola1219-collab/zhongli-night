'use strict';
/* 貨櫃犀（rhino）：背上長進一個生鏽貨櫃的四腳巨獸，肩膀約 5.4 公尺高。雕塑在 tools/undead/giants/rhino.js。
   前半是動作（看模型的工具也會載入），後半是行為。
   招式：刨地噴氣 → 直線衝撞 28 公尺（車子和人都撞飛；撞到房子自己暈 3 秒，弱點更痛）、把角鏟到腳邊再往上挑、前腳重踩、往旁邊撞出去（貨櫃側面）。
   弱點只有一個：貨櫃左邊破洞裡面會發紅光、會跳的心臟。打在貨櫃和角上只有火星。
   腳：走路和衝刺用 BM.quad 的步法；站著出招時（MAN）四隻腳都踩定，要跨步就用 step 寫清楚哪一隻、什麼時候。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.quad) return;
const { smooth, lerp, sat, clamp, frac } = BM.u, sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, hyp = Math.hypot, PI = Math.PI, atan2 = Math.atan2;
const WIND = 1.45, VMAX = 12.5, LEN = 28, PIV = [0, 2.6, -2.2]; // 刨地幾秒、衝多快、衝多遠、身體繞哪裡轉（後腿的髖部：前半身抬起來、壓下去時後腳不動）
const pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u));
const TOSS = { dur: 2.4, a: 0.39, b: 0.48, v: 3.2 }; // 挑：進度 a～b 往前鏟（每秒幾公尺）
/* 撞側面時身體往旁邊移多少（－先往反方向蓄力），撞完就站在那裡 */
const shift = u => -0.5 * pulse(u, 0.02, 0.24, 0.4, 0.47) + 1.25 * smooth(0.4, 0.5, u);

/* ================= 腳 ================= */
const FI = { LH: 0, RH: 1, LF: 2, RF: 3 }, FN = ['LH', 'RH', 'LF', 'RF'];
/* 腳的家（站好時的位置）再往左 ox、往前 oz → 世界座標 */
const spot = (r, ft, ox, oz) => { const c = cos(r.yaw), s = sin(r.yaw), x = (ft.home[0] + ox) * r.s, z = (ft.home[1] + oz) * r.s; return [r.x + c * x + s * z, r.z - s * x + c * z]; };
/* 這一格把腳擺在哪裡（離地 h）；k 0～0.5＝腳掌往後收多少 */
const put = (r, n, ox, oz, h, k) => { const ft = r.feet[FI[n]], w = spot(r, ft, ox, oz); ft.x = w[0]; ft.z = w[1]; ft.y = r.gy(w[0], w[1]) + h * r.s; ft.sw = true; ft.s = k; };
/* 跨一步：t0 秒開始、T 秒跨完，落在家的旁邊（ox, oz）。落地以後就釘在那裡 */
function step(r, A, n, t, t0, T, ox, oz, lift, shape) {
  if (t < t0) return; const ft = r.feet[FI[n]], K = A.fs || (A.fs = {}), k = n + t0, q = K[k] || (K[k] = { x: ft.x, y: ft.y, z: ft.z }); if (q.ok) return; const u = (t - t0) / T, w = spot(r, ft, ox, oz), g = r.gy(w[0], w[1]);
  if (u >= 1) { q.ok = 1; ft.x = w[0]; ft.z = w[1]; ft.y = g; ft.sw = false; ft.s = 0; r.landed.push(ft); return; }
  const e = smooth(0.03, 0.86, u); ft.x = lerp(q.x, w[0], e); ft.z = lerp(q.z, w[1], e); ft.y = lerp(q.y, g, e) + lift * r.s * (shape ? shape(u) : sin(PI * u)); ft.sw = true; ft.s = min(0.97, u);
}

/* ================= 出招的姿勢 =================
   X.nk 脖子往下多少、X.hd 頭往下多少、X.hy 頭往左多少（加在原本看人的角度上，給角要指哪裡用） */
function act(r, A, X) {
  const u = A.u, t = A.t, sd = A.side || 1;
  if (A.k === 'die') return fall(r, A, X, t);
  if (MAN[A.k] && (A.k !== 'charge' || t < WIND)) { if (!A.on) { A.on = 1; A.air = FN.filter((n, i) => r.feet[i].y - r.gy(r.feet[i].x, r.feet[i].z) > 0.03); } for (const n of A.air) step(r, A, n, t, 0, 0.3, 0, 0, 0.2, u => sin(PI * Math.pow(u, 0.8))); } // 出招那一刻還在半空中的腳先放下來
  if (A.k === 'charge') {
    const w = pulse(t, 0, 0.4, WIND - 0.1, WIND + 0.25), run = smooth(WIND - 0.1, WIND + 0.3, t), br = A.run === undefined ? 0 : pulse(t, A.run, A.run + 0.2, A.run + 0.6, A.run + 1.05), go = run * (A.run === undefined ? 1 : 1 - smooth(A.run + 0.05, A.run + 0.55, t)), g = go * smooth(3, 8, X.v), c = X.cyc;
    X.crouch += w * 0.24 + g * 0.16 + br * 0.24; X.fwd += -0.55 * w + 0.25 * pulse(t, WIND - 0.06, WIND + 0.12, WIND + 0.4, WIND + 0.8) - 0.3 * br; X.pit += w * 0.05 - br * 0.075; X.tailP = -0.45 * max(w, go);
    // 衝：後腳蹬的時候前半身揚起來，前腳撐的時候屁股翹起來；背跟著一縮一伸
    { const p = 0.105 * sin(c - 0.15); X.pit += g * (0.02 - p); X.nq = g * (1.15 * p - 0.05 * sin(c + 0.4) - 0.12); } X.flex += g * 0.055 * cos(c); X.lift += g * 0.1 * cos(c) * r.s;
    // 刨地：一隻前腳抬起來往前伸，再貼著地往後刮，連刮兩次半；頭跟著一點一點
    const k = (t - 0.22) / 0.47, q = k - floor(k), on = t < WIND ? pulse(t, 0.22, 0.36, WIND - 0.22, WIND - 0.02) : 0, nod = sin(q * PI * 2) * on; X.rol += sd * 0.035 * on; X.spineYaw += sd * 0.05 * nod;
    if (t > 0.22 && t < WIND) { const z = q < 0.5 ? lerp(-0.75, 0.85, smooth(0, 0.5, q)) : lerp(0.85, -0.75, smooth(0.5, 1, q)), up = q < 0.5 ? sin(PI * q / 0.5) : 0; put(r, sd > 0 ? 'LF' : 'RF', 0, z * on, (0.02 + 0.62 * up) * on, 0.42 * up * on); }
    X.headP = [[sd * 0.1 * nod, 0.1 * nod * w - 0.1 * br, max(w, max(go, br))]]; const lv = max(w * 0.9, go); X.nk = -0.02 * lv - 0.12 * go; X.hd = 0.62 * lv - 0.03 * go; X.jaw = [0.25 * w * (0.5 + 0.5 * nod) + 0.35 * go + 0.5 * br]; X.inhale = w;
  } else if (A.k === 'crash') { // 整隻撞上去：頭被頂回來、屁股翹起來，前腿軟掉跪下去，頭垂著晃，最後甩甩頭站起來
    const k = pulse(t, 0.35, 0.85, 2.15, 2.75), hit = pulse(t, 0, 0.07, 0.16, 0.5), sh = pulse(t, 2.2, 2.35, 2.75, 3.0); X.fwd += -0.35 * hit - 0.5 * pulse(t, 0.1, 0.45, 2.2, 2.9); X.pit += 0.13 * hit + 0.06 * k - 0.05 * pulse(t, 0.3, 0.45, 0.5, 0.8); X.lift += 0.24 * hit * r.s; X.crouch += 0.42 * k + 0.12 * hit; X.rol += sin(t * 2.3) * 0.075 * k; X.spineYaw += sin(t * 2.3 + 0.8) * 0.06 * k;
    X.headP = [[sin(t * 2.1) * 0.3 * k + sin((t - 2.2) * 19) * 0.32 * sh, -0.55 * hit + (0.12 + 0.05 * sin(t * 3.3)) * k - 0.12 * sh, 1 - smooth(2.8, 3.05, t)]]; X.hd = 0.2 * k; X.jaw = [0.7 * hit + 0.28 * k]; X.tailP = 0.3 * k;
  } else if (A.k === 'toss') { // 往後坐、把角放到貼著地 → 往前鏟到腳邊 → 後腿踩穩，整個前半身往上挑 → 前腳落地沉一下
    const { a, b } = TOSS, D = A.dur, w = smooth(0.01, 0.25, u) * (1 - smooth(a, a + 0.055, u)), sc = smooth(a - 0.015, b, u), up = smooth(a + 0.01, 0.51, u) * (1 - smooth(0.585, 0.69, u)), dip = pulse(u, 0.64, 0.7, 0.74, 0.96), hi = smooth(a, 0.49, u) * (1 - smooth(0.62, 0.97, u));
    X.crouch += 0.42 * w - 0.03 * up + 0.3 * dip; X.fwd += -0.95 * smooth(0.01, 0.25, u) * (1 - sc) + 0.12 * sc * (1 - smooth(0.66, 0.9, u)); X.pit += 0.05 * w + 0.05 * dip; X.rear += 0.2 * up; X.spineYaw += sd * 0.08 * (hi - w); X.rol -= sd * 0.05 * up;
    X.headP = [[sd * (0.1 * w - 0.16 * hi), 0.06 * w - 0.5 * hi + 0.1 * dip, 1 - smooth(0.9, 1, u)]]; X.nk = 0.2 * w - 0.06 * hi; X.hd = 0.72 * w - 0.1 * hi; X.ns = 70; X.jaw = [0.2 + 0.55 * hi]; X.tailP = -0.5 * up;
    const L = D * 0.215; step(r, A, 'LF', t, D * 0.455, L, 0.05, 0.3, 0.75); step(r, A, 'RF', t, D * 0.47, L, -0.05, 0.12, 0.7); step(r, A, 'LH', t, D * 0.72, D * 0.11, 0, 0, 0.28); step(r, A, 'RH', t, D * 0.84, D * 0.11, 0, 0, 0.28);
  } else if (A.k === 'stomp') { // 前半身抬起來、兩隻前腳縮著，再一起砸下去
    const D = A.dur, up = smooth(0.06, 0.38, u) * (1 - smooth(0.465, 0.52, u)), hit = smooth(0.505, 0.54, u) * (1 - smooth(0.62, 0.95, u)); X.rear += 0.38 * up; X.crouch += 0.12 * smooth(0, 0.1, u) * (1 - smooth(0.12, 0.28, u)) + 0.3 * hit; X.pit += 0.05 * hit; X.fwd += -0.2 * up + 0.15 * hit;
    const sh = q => smooth(0, 0.42, q) * (1 - smooth(0.86, 1, q)) + 0.05 * sin(t * 6) * pulse(q, 0.3, 0.5, 0.7, 0.85); step(r, A, 'LF', t, D * 0.1, D * 0.42, 0, 0.12, 1.35, sh); step(r, A, 'RF', t, D * 0.115, D * 0.405, 0, 0.05, 1.25, sh); for (const n of ['LF', 'RF']) { const f = r.feet[FI[n]]; if (f.sw && u > 0.1) f.s = 0.42 * up; }
    X.headP = [[0, -0.28 * up + 0.2 * hit, 1 - smooth(0.9, 1, u)]]; X.hd = 0.1 * hit; X.jaw = [0.65 * up + 0.2 * hit]; X.tailP = -0.3 * up;
  } else if (A.k === 'bash') { // 頭和重心先甩到反方向、停一下，再用肩膀和貨櫃側面撞出去（頭留在後面，角不會掃到自己的腳），最後四隻腳站穩
    const D = A.dur, w = pulse(u, 0.02, 0.24, 0.4, 0.46), go = smooth(0.4, 0.49, u) * (1 - smooth(0.6, 0.86, u)), hd = pulse(u, 0.02, 0.22, 0.56, 0.88); X.rol += sd * (0.13 * w - 0.27 * go); X.spineYaw += sd * (0.1 * go - 0.16 * w); X.crouch += 0.24 * w + 0.22 * go; X.fwd += -0.15 * w;
    X.headP = [[-sd * (0.62 * hd - 0.1 * go), -0.16 * hd, 1 - smooth(0.88, 1, u)]]; X.jaw = [0.3 * w + 0.5 * go]; r.st.brV = (r.st.brV || 0) + sd * 4 * X.dt * go;
    const N = sd > 0 ? ['LF', 'LH', 'RF', 'RH'] : ['RF', 'RH', 'LF', 'LH']; step(r, A, N[0], t, D * 0.36, D * 0.13, sd * 0.32, 0.1, 0.5); step(r, A, N[1], t, D * 0.375, D * 0.13, sd * 0.26, 0, 0.42); step(r, A, N[2], t, D * 0.56, D * 0.12, 0, 0, 0.4); step(r, A, N[3], t, D * 0.66, D * 0.12, 0, 0, 0.36); step(r, A, N[0], t, D * 0.78, D * 0.1, 0, 0, 0.26); step(r, A, N[1], t, D * 0.87, D * 0.1, 0, 0, 0.24);
  } else if (A.k === 'bellow') { // 抬頭吼
    const k = pulse(u, 0, 0.22, 0.78, 1), op = pulse(u, 0.18, 0.3, 0.75, 0.92); X.rear += 0.07 * k; X.crouch += 0.1 * pulse(u, 0, 0.1, 0.12, 0.3); X.headP = [[sin(t * 5) * 0.07 * op, 0.2 * pulse(u, 0, 0.08, 0.1, 0.2) - 0.55 * k, max(k, 0.01)]]; X.jaw = [op]; X.inhale = k; X.tailP = -0.4 * k;
  } else if (A.k === 'stagger') { const k = sin(PI * sat(u)); X.fwd -= k * 0.35 * (A.back || 1); X.rol -= sd * 0.09 * k; X.crouch += 0.16 * k; X.headP = [[sd * 0.35 * k, -0.35 * k, k]]; X.jaw = [0.6 * k]; r.st.brV = (r.st.brV || 0) + sd * 3 * X.dt * k; }
}
/* 站著出的招：四隻腳踩定，自己寫什麼時候跨 */
const MAN = { charge: 1, crash: 1, toss: 1, stomp: 1, bash: 1, die: 1 }, STAND = { f: () => 0.4, duty: 1, off: { LH: 0, RH: 0, LF: 0, RF: 0 }, lift: 0, bob: 0 };

/* ================= 倒下 =================
   前腳先跪、胸口著地 → 後腿軟掉、肚子貼地 → 往旁邊翻，靠在肚子側面和貨櫃屋頂的邊 → 貨櫃晃一下、上面那兩隻腳垂下來、頭和角垂到地上。
   身體離地多高是用模型真正的點算的（翻到哪個角度，最低的那一點剛好碰地），所以不會穿到地底下，也不會懸空。 */
const FT = new Float64Array(9), T0 = 1.0, T1 = 2.5; // 開始翻、翻完
function hull(d) { // 身體和貨櫃最外面的點（每一種模型只算一次）：每個角度最低的那幾點
  if (d.rhHull) return d.rhHull; const A = d.A, b = d.bi, O = []; if (!A || !A.pos || !A.si) return d.rhHull = [[0, 1.6, -0.4], [1.6, 3.1, 1.2], [-1.6, 3.1, 1.2], [1.6, 3.0, -2.4], [-1.6, 3.0, -2.4], [1.2, 6.4, 1.7], [-1.2, 6.4, 1.7], [1.2, 6.4, -3.6], [-1.2, 6.4, -3.6]];
  const ok = new Set(['pelvis', 'spine', 'spine1', 'spine2', 'box', 'clavL', 'clavR'].map(n => b[n])), V = [], P = A.pos; for (let i = 0; i < P.length / 4; i++) { let k = 0; for (let j = 1; j < 4; j++) if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; if (ok.has(A.si[i * 4 + k])) V.push([P[i * 4] / 32767 * d.half + d.c[0], P[i * 4 + 1] / 32767 * d.half + d.c[1], P[i * 4 + 2] / 32767 * d.half + d.c[2]]); }
  const S = new Set(); for (let pit = -0.15; pit < 0.45; pit += 0.1) for (let a = -2; a <= 2.001; a += 0.1) { BM.m.eul(FT, 0, 0, pit, a); let m = 1e9, bi = 0; for (let i = 0; i < V.length; i++) { const v = V[i], y = FT[3] * v[0] + FT[4] * v[1] + FT[5] * v[2]; if (y < m) { m = y; bi = i; } } S.add(bi); } for (const i of S) O.push(V[i]); return d.rhHull = O;
}
/* 轉成這個角度時，最低的那一點比「繞著 PIV 轉、不升不降」低多少；回傳 [要抬高多少, 碰地的是不是貨櫃] */
function lowest(H, pit, rol) { BM.m.eul(FT, 0, 0, pit, rol); let m = 1e9, k = 0; for (const v of H) { const y = PIV[1] + FT[3] * (v[0] - PIV[0]) + FT[4] * (v[1] - PIV[1]) + FT[5] * (v[2] - PIV[2]); if (y < m) { m = y; k = v[1] > 5 ? 1 : 0; } } return [-m, k]; }
/* 翻到幾弧度會剛好同時靠在側面和貨櫃屋頂的邊 */
function rest(d, side) { const c = d.rhRest || (d.rhRest = {}); if (c[side]) return c[side]; const H = hull(d); for (let a = 1; a < 2.2; a += 0.01) if (lowest(H, 0.02, -side * a)[1]) return c[side] = min(a, 1.82); return c[side] = 1.72; }
const rollAt = (D, t) => { const k = sat((t - T0) / (T1 - T0)); return D.A * k * k * (1.55 - 0.55 * k); };
/* 身體上的一點（站好時的座標）照現在的歪法在世界的哪裡 */
function bodyPt(r, X, x, y, z) { const s = r.s, c = cos(r.yaw), q = sin(r.yaw), a = x - PIV[0], b = y - PIV[1], e = z - PIV[2]; BM.m.eul(FT, 0, 0, X.pit, X.rol); const lx = (FT[0] * a + FT[1] * b + FT[2] * e + PIV[0]) * s, ly = (FT[3] * a + FT[4] * b + FT[5] * e + PIV[1]) * s, lz = (FT[6] * a + FT[7] * b + FT[8] * e + PIV[2] + X.fwd) * s; return { x: r.x + c * lx + q * lz, y: r.gy(r.x, r.z) + X.lift + ly, z: r.z - q * lx + c * lz }; }
function fall(r, A, X, t) {
  const st = r.st, D = st.fall, side = D.side, s = r.s, H = hull(r.def), kf = smooth(0.12, 0.72, t), kr = smooth(0.62, 1.2, t), ro = rollAt(D, t), bo = t > T1 ? exp(-(t - T1) * 5) * abs(sin((t - T1) * 9)) * 0.05 : 0, rol = -side * (ro - bo), pit = 0.27 * kf * (1 - 0.92 * smooth(0.75, 1.7, t)) + 0.02 * kr - 0.13 * smooth(1.2, T1, t);
  const L = max(lowest(H, pit, rol)[0], -(0.1 * kf + 2.6 * kr)); X.pit = pit; X.rol = rol; X.rear = 0; X.crouch = 0; X.fwd = 0.35 * kf; X.lift = L * s; X.spineYaw = side * 0.05 * smooth(T1, T1 + 0.5, t); X.flex = 0;
  // 翻的時候整隻往那一邊滾過去（不是原地打轉）
  const dl = max(0, ro - D.ro) * (PIV[1] + L) * 0.9 * s; D.ro = ro; D.x += cos(r.yaw) * side * dl; D.z -= sin(r.yaw) * side * dl; r.x = D.x; r.z = D.z;
  // 腳：前腳的膝蓋先折下去跪著，後腳跟著坐下去；翻過去以後下面的腳平放在地上、上面的腳慢慢垂下來
  const dr = smooth(T1 - 0.1, T1 + 0.55, t), up = side > 0 ? 'R' : 'L', dn = side > 0 ? 'L' : 'R'; Q.wristBend = 1.45; Q.hockBend = 1.3;
  for (const ft of r.feet) { ft.sw = true; ft.s = 0.5 * (ft.L.hind ? kr : kf); }
  const wU = smooth(0.4, 1.0, ro), wD = smooth(0.55, 1.35, ro); const lay = (n, x, y, z, w, k) => { const ft = r.feet[FI[n]], q = D.ft[FI[n]], o = bodyPt(r, X, x, y, z), g = r.gy(o.x, o.z); ft.x = lerp(q[0], o.x, w); ft.z = lerp(q[1], o.z, w); ft.y = max(r.gy(ft.x, ft.z) + 0.34 * s * sin(PI * ft.s), lerp(q[2] + 0.34 * s * sin(PI * ft.s), n[0] === dn ? g + 0.1 * s : max(g + 0.06, o.y - ft.h0 * s), w)); ft.s = lerp(ft.s, k, w); };
  lay(dn + 'F', side * 1.6, 0.9, 3.0, wD, 0.3); lay(dn + 'H', side * 1.6, 0.85, -2.2, wD, 0.3); lay(up + 'F', side * lerp(-0.75, 0.85, dr * dr), lerp(1.2, 1.0, dr), lerp(2.9, 2.35, dr), wU, lerp(0.3, 0.1, dr)); lay(up + 'H', side * lerp(-0.7, 0.8, dr * dr), lerp(1.1, 0.95, dr), lerp(-2.6, -2.95, dr), wU, lerp(0.3, 0.1, dr));
  X.jaw = [0.75 * pulse(t, 0, 0.2, 0.7, 1.3) + 0.3 * smooth(1.5, 2.6, t)]; X.tailP = 0.3 * kr; X.headP = [[0, 0, 1]]; X.nk = X.hd = X.hy = 0; X.dead = t;
  if (t > 0.7 && !D.h1) { D.h1 = 1; r.stepped = 1; r.landed.push(r.feet[2], r.feet[3]); st.bpV = (st.bpV || 0) + 0.8; } if (t > T1 && !D.h2) { D.h2 = 1; if (r.rag) r.rag.hit = 4; st.brV = 1.5; st.drV = (st.drV || 0) + 6; st.bpV = (st.bpV || 0) + 0.5; }
}
/* 頭的哪些點不可以穿到地底下：[骨頭, x, y, z, 半徑] */
const HPT = [['head', 0, 3.0, 5.1, 0.52], ['head', 0.3, 3.05, 4.6, 0.42], ['head', -0.3, 3.05, 4.6, 0.42], ['head', 0, 2.4, 6.2, 0.42], ['head', 0, 2.12, 6.2, 0.18], ['jaw', 0, 2.05, 5.75, 0.2], ['neck1', 0, 3.72, 3.4, 0.9], ['neck0', 0, 3.75, 2.7, 1.1], ['head', 0.72, 4.45, 3.95, 0.05], ['head', -0.6, 4.35, 3.95, 0.05], ['head', 0, 4.5, 5.1, 0.12]], HO = {};
const clear = r => { let m = 9; for (const q of HPT) { const o = r.at(q[0], [q[1], q[2], q[3]], HO); m = min(m, o.y - q[4] * r.s - r.gy(o.x, o.z)); } for (const q of r.def.meta.horn || []) { const o = r.at('head', q, HO); m = min(m, o.y - 0.2 * r.s - r.gy(o.x, o.z)); } return m; };

/* 每一格：走路時一步一沉、重心左右移、慢慢轉頭、貨櫃和鐵門跟著晃 */
function extra(r, X, dt, chain, b) {
  const st = r.st, v = X.v, s = r.s, H = st.heads[0], dead = st.dead, wk = smooth(0.15, 1, v), fast = smooth(4, 9, v), T = r.look;
  if (!dead) {
    let fy = 0, hy = 0; for (const f of r.feet) { const g = f.sw ? r.gy(f.x, f.z) : f.y; if (f.L.hind) hy += g / 2; else fy += g / 2; } const sl = atan2(fy - hy, st.span * s);
    st.shV += 40 * ((0.08 * wk + 0.24 * fast + 2.2 * sin(sl)) / 0.05) * dt; // 腳步大的時候身體壓低一點，腳才搆得到地；上下坡不會浮起來
    st.rolV += cos(2 * PI * (st.ph - 0.835)) * 1.05 * wk * (1 - smooth(2.6, 4.5, v)) * dt; H.pV = (H.pV || 0) + cos(4 * PI * st.ph + 0.6) * 2.6 * wk * (1 - fast) * dt; X.spineYaw += sin(2 * PI * st.ph + 0.5) * 0.035 * wk * (1 - fast);
    // 頭很重：慢慢轉過去看；看近的東西也不會把鼻子和角戳到地上
    if (T) { const L = st.lk || (st.lk = { x: T.x, y: T.y, z: T.z }), k = 1 - exp(-dt * 2.4), n0 = b.neck0 * 3, y0 = r.p[n0 + 1], d = hyp(T.x - r.p[n0], T.z - r.p[n0 + 2]), ty = max(T.y, y0 - 0.62 * d); L.x += (T.x - L.x) * k; L.y += (ty - L.y) * k; L.z += (T.z - L.z) * k; if (!X.headT) X.headT = [L]; } else { st.lk = null; if (!X.headP) { st.iy = (st.iy || 0) + ((H.dy || 0) * 0.8 - (st.iy || 0)) * (1 - exp(-dt * 1.1)); X.headP = [[st.iy, 0.1 + sin(st.breath * 0.7) * 0.05, 1]]; } }
    for (const f of r.landed) { const k = 0.5 + min(1.3, v * 0.11); st.bpV = (st.bpV || 0) + (f.L.hind ? -0.2 : 0.2) * k; st.brV = (st.brV || 0) + (f.home[0] > 0 ? 0.17 : -0.17) * k; st.drV = (st.drV || 0) + (Math.random() * 1.5 - 0.55) * k; }
    if (r.act && r.act.k === 'crash' && !r.act.jolt) { r.act.jolt = 1; st.bpV = (st.bpV || 0) + 1.5; st.drV = (st.drV || 0) + 5; }
  }
  /* 脖子和頭：在原本的角度上再加「脖子往下、頭往下」（角要平指前方、鏟到地上）；死掉以後慢慢垂到碰地為止 */
  const nk = BM.spr(st, 'nk', X.nk || 0, X.ns || 48, (X.ns || 48) > 60 ? 13 : 11, dt), hd = BM.spr(st, 'hd', X.hd || 0, X.ns || 48, (X.ns || 48) > 60 ? 13 : 11, dt), hy = BM.spr(st, 'hy', X.hy || 0, 48, 11, dt), n0 = b.neck0, ids = [b.neck0, b.neck1, b.head], W = Q.neckW, base = chain[n0];
  chain[n0] = () => {
    base(); const pose = (yaw, pit, a, c, e, tw) => { for (let k = 0; k < 3; k++) { r.rot(ids[k], yaw * W[k] + (k === 2 ? e : 0), pit * W[k] + (k === 2 ? c : a * 0.5), -yaw * W[k] * (k ? 0.2 : 0.3) + tw * 0.33); r.fk(ids[k]); } r.rot(b.jaw, 0, max(-0.05, H.j) * Q.jawMax, 0); r.fk(b.jaw); };
    if (!dead) { if (abs(nk) + abs(hd) + abs(hy) + abs(X.nq || 0) > 1e-4) pose(H.y, H.p, nk + (X.nq || 0), hd, hy, 0); if (r.act && MAN[r.act.k] && clear(r) < 0.04) { let a = -0.9, c = 0; for (let i = 0; i < 6; i++) { const m = (a + c) / 2; pose(H.y, H.p, nk + (X.nq || 0) + m * 0.5, hd + m, hy, 0); if (clear(r) < 0.04) c = m; else a = m; } pose(H.y, H.p, nk + (X.nq || 0) + a * 0.5, hd + a, hy, 0); } return; } /* 低頭的招式：鼻子和角最低只到地面 */
    const D = st.fall, t = X.dead, sd = D.side, lie = smooth(0.7, 1.5, D.ro), py = sd * (0.1 * lie + 0.75 * smooth(T1 - 0.05, T1 + 0.42, t)), pp = lerp(-0.35 * pulse(t, 0, 0.18, 0.3, 0.7) + 0.28 * smooth(0.45, 1.0, t), 0.16, lie), tw = sd * 0.25 * smooth(T1, T1 + 0.5, t), ph = 0.12 * lie, sy = -sd * 0.35 * lie, sp = lerp(-0.75, -0.2, lie), go = k => pose(H.y * (1 - lie) + lerp(sy, py, k), H.p * (1 - lie) + lerp(sp, pp, k), 0, ph * k, 0, tw * k);
    go(1); if (clear(r) < 0.01) { let a = 0, c = 1; for (let i = 0; i < 7; i++) { const m = (a + c) / 2; go(m); if (clear(r) < 0.01) c = m; else a = m; } go(a); }
  };
  const bp = clamp(BM.spr(st, 'bp', 0, 95, dead ? 4 : 6, dt), -0.07, 0.07), br0 = clamp(BM.spr(st, 'br', 0, 95, dead ? 4 : 6, dt), -0.08, 0.08), dr = clamp(BM.spr(st, 'dr', dead && st.fall.h2 ? 0.35 : -st.yr * 0.4, 13, 1.5, dt), -0.45, 0.65), br = dead && st.fall.ro > 0.8 ? st.fall.side * abs(br0) : br0;
  chain[b.box] = () => { r.rot(b.box, 0, dead ? bp * 0.4 : bp, br); r.fk(b.box); r.done[b.box] = 1; }; chain[b.door] = () => { r.rot(b.door, dr, 0, 0); r.fk(b.door); r.done[b.door] = 1; };
  /* 心臟：平常每秒跳一下多，衝和暈的時候跳得快；死了越跳越慢，光跟著暗掉 */
  const A = r.act, rate = dead ? 1.2 * (1 - smooth(0.5, 3.6, st.deadT)) : A && A.k === 'crash' ? 1.9 : A && A.k === 'charge' ? 1.7 : 1.15; st.hb = (st.hb || 0) + dt * rate; const p = frac(st.hb), g = (a, w) => exp(-(((p - a) / w) ** 2)); st.beat = (g(0.12, 0.085) + 0.6 * g(0.4, 0.1)) * (dead ? 1 - smooth(2.5, 3.8, st.deadT) : 1); st.live = dead ? 1 - 0.93 * smooth(1.2, 4.2, st.deadT) : 1; st.emK = st.live * (0.72 + 0.5 * st.beat); if (r.emU) r.emU.value = st.emK;
  if (b.heart !== undefined) r.sc[b.heart] = 1 + 0.085 * st.beat;
  for (const T2 of st.ropes) chain[T2.ids[0]] = () => { calm(T2, dt, s, r); BM.rope(r, T2, dt); };
}
/* 斷掉的綁帶是布，不是棍子：甩起來很快就停、不會豎在貨櫃上面 */
function calm(T, dt, s, r) {
  if (!T.init) return; const P = T.P, O = T.O, k = exp(-dt * 9), e = min(1, dt * 32); for (let i = 1; i <= T.n; i++) { const q = i * 3, a = q - 3, L = T.L[i - 1] * s, dy = P[q + 1] - P[a + 1]; for (let j = 0; j < 3; j++) O[q + j] = P[q + j] - (P[q + j] - O[q + j]) * k; const lim = i === 1 ? -0.15 : -0.6; if (dy > lim * L && P[q + 1] > r.gy(P[q], P[q + 2]) + 0.4) { const y = lerp(P[q + 1], P[a + 1] + lim * L, e); O[q + 1] += y - P[q + 1]; if (P[q + 1] - O[q + 1] > 0) O[q + 1] = y; P[q + 1] = y; } }
}

const leg = (n, hind) => { const s = n[0]; return hind ? { n, hind: 1, ch: ['thigh' + s, 'calf' + s, 'foot' + s, 'toe' + s] } : { n, clav: 'clav' + s, ch: ['arm' + s, 'fore' + s, 'hand' + s, 'grip' + s] }; };
const Q = {
  root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: PIV, legs: [leg('LH', 1), leg('RH', 1), leg('LF'), leg('RF')], necks: [['neck0', 'neck1', 'head', 'jaw']], neckW: [0.4, 0.34, 0.26], tail: ['tail0', 'tail1', 'tail2'],
  jawMax: 0.42, runPit: 0.02, leanK: 0.7, neckK: 42, neckD: 10, reactK: 0.35, breath: 1.4, act, extra
}, GAIT = { gait: [2.5, 6], hockBend: 0.75, wristBend: 1.05, settle: 0.3, maxStride: 2.7,
  walk: { f: v => 0.34 + 0.15 * v, duty: 0.68, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.42, bob: 0.045 }, trot: { f: v => 0.62 + 0.09 * v, duty: 0.5, off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, lift: 0.5, bob: 0.08 }, gallop: { f: v => 1.0 + 0.024 * v, duty: 0.32, off: { LH: 0, RH: 0.13, LF: 0.48, RF: 0.62 }, lift: 0.8, bob: 0.13, flex: 0.02 } };
Object.assign(Q, GAIT);
const ctl = BM.quad(Q), pose0 = ctl.pose;
ctl.die = function (r, v) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), vx = v && v.vx || 0, vz = v && v.vz || 0, side = vx * c - vz * s >= 0 ? 1 : -1; st.dead = true; st.deadT = 0; st.fall = { side, x: r.x, z: r.z, ro: 0, ft: r.feet.map(f => [f.x, f.z, f.y]), A: rest(r.def, side) }; r.look = null; r.landed.length = 0; };
ctl.pose = function (r, dt, v) {
  const st = r.st; Object.assign(Q, GAIT);
  if (st.dead) { st.deadT += dt; r.landed.length = 0; if (st.deadT > T1 + 6) r.frozen = true; r.act = { k: 'die', t: st.deadT, u: 0, dur: 9, on: 1, air: [] }; }
  const A = r.act, man = A && MAN[A.k] && (A.k !== 'charge' || A.t < WIND);
  if (man) { Q.walk = Q.trot = Q.gallop = STAND; Q.settle = Q.maxStride = 99; for (const f of r.feet) f.sw = false; } // 踩定：步法停下來，腳由 act 自己擺
  else if (A && A.k === 'charge') { if (!A.go) { A.go = 1; st.ph = 0.1; for (const f of r.feet) { f.armed = true; f.sw = false; } } Q.gait = A.run === undefined || st.v > 3.5 ? [-2, -1] : [2.5, 6]; }
  pose0.call(this, r, dt, v); if (man) for (const f of r.feet) f.armed = false; if (st.dead) { r.act = null; under(r); } return true;
};
/* 倒下時腿被壓在身體底下：整隻跟著墊高，不會插進地裡（只看腿和腳最外面的點） */
const LP = {};
function under(r) {
  const d = r.def, A = d.A; if (!A || !A.pos || !A.si) return; let L = d.rhLeg;
  if (!L) { // 每一根骨頭挑最外面的四十個點，用真正的權重算位置
    L = d.rhLeg = []; const ok = new Set(), B = {}, half = d.half; d.bones.forEach((n, i) => { if (/^(clav|arm|fore|hand|grip|thigh|calf|foot|toe|pelvis|spine)/.test(n)) ok.add(i); });
    for (let i = 0; i < A.pos.length / 4; i++) { let k = 0, ws = 0; for (let j = 0; j < 4; j++) { ws += A.sw[i * 4 + j]; if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; } const j = A.si[i * 4 + k]; if (!ok.has(j)) continue; const p = [0, 1, 2].map(q => A.pos[i * 4 + q] / 32767 * half + d.c[q]), w = []; for (let q = 0; q < 4; q++) if (A.sw[i * 4 + q] > ws * 0.02) w.push([A.si[i * 4 + q], A.sw[i * 4 + q] / ws]); (B[j] || (B[j] = [])).push([p, w]); }
    for (const j in B) { const S = new Set(); for (let a = 0; a < 40; a++) { const y = 1 - (a + 0.5) / 20, h = Math.sqrt(max(0, 1 - y * y)), x = cos(a * 2.4) * h, z = sin(a * 2.4) * h; let m = -1e9, b = 0; B[j].forEach(([v], i) => { const e = v[0] * x + v[1] * y + v[2] * z; if (e > m) { m = e; b = i; } }); S.add(b); } for (const i of S) L.push(B[j][i]); }
  }
  let m = 0; for (const [p, w] of L) { let x = 0, y = 0, z = 0; for (const [b, k] of w) { const o = r.at(b, p, LP); x += o.x * k; y += o.y * k; z += o.z * k; } y -= r.gy(x, z) - 0.01; if (y < m) m = y; } if (m < 0) for (let i = 0; i < r.nb; i++) r.p[i * 3 + 1] -= m;
}
/* 看模型的工具用：照遊戲裡的速度演 */
const demo = {
  charge: { dur: 6, v: 0, step(r, S) { const A = r.act; if (!A || A.k !== 'charge') { S.v = 0; return; } S.v = A.t < WIND ? 0 : A.t < WIND + 2.2 ? min(VMAX, 2 + (A.t - WIND) * 11) : max(0, VMAX - (A.t - WIND - 2.2) * 15); if (A.t >= WIND + 2.2 && A.run === undefined) A.run = A.t; } },
  crash: { dur: 3.1, v: 0 }, bellow: { dur: 2.5, v: 0 }, stagger: { dur: 1.3, v: 0 },
  toss: { dur: TOSS.dur, v: 0, person: true, step(r, S) { const u = r.act ? r.act.u : 1; S.v = u > TOSS.a && u < TOSS.b ? TOSS.v : 0; } }, stomp: { dur: 2.4, v: 0, person: true },
  bash: { dur: 2.2, v: 0, setup(r, S) { S.sh = 0; }, step(r, S) { const A = r.act; if (!A) return; const q = shift(A.u) * A.side; S.x += q - S.sh; S.sh = q; } }
};
/* 心臟外面一圈紅光（遊戲和看模型的工具共用）：跟著心跳一亮一暗，晚上比較明顯 */
const HRT = [1.02, 5.05, -1.35], HO2 = {};
function halos(r, L) { const st = r.st, b = r.def.bi, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), be = st.beat || 0, k = st.live === undefined ? 1 : st.live; if (k < 0.1 || b.heart === undefined) return L; const o = r.at('heart', r.def.meta.weak, HO2); L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 1.05 * r.s, c: 0xff3a1c, o: k * (0.16 + 0.3 * nt) * (0.7 + 0.5 * be) }, { k: 0, x: o.x, y: o.y, z: o.z, s: 2.3 * r.s, c: 0xff2a14, o: k * (0.05 + 0.2 * nt) * (0.7 + 0.45 * be) }); return L; }
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.7); return [a, a, a]; };
const EMIT = [1.9, 1.35, 1.1], GLOW = [1.9, 0.62, 0.2];
BM.reg('rhino', { ctl, demo, halos, haloTex, light: [['head', 0xffa642, 2.0, 0.22, [0.5, 3.1, 5.05]], ['heart', 0xff3a1c, 4.6, 0.55]] });

/* ================= 行為 ================= */
const BS = G.beasts; if (!BS || !BS.add) return; const { X, P, R, fwd, say, snd, tip1, VF, low, area, hitPlayer, dust, go } = BS.api, W = G.world, E = G.ent, FX = G.fx, bi = n => n.und.rig.def.bi;
/* 聲音 */
const SG = () => G.undeadSnd.gen, S0 = {
  snort: () => { const { vox, hiss, mix } = SG(); return mix([hiss(0.75, { bp: [[0, 1300], [0.25, 700], [1, 320]], w: 700, e: [[0, 0], [0.05, 1], [0.35, 0.6], [1, 0]] }), 1], [vox(0.6, { f: [[0, 64], [0.3, 52], [1, 38]], F: [[240, 80, 1], [620, 140, 0.4]], n: 1.2, r: 0.85, rf: 24, e: [[0, 0], [0.08, 0.8], [0.5, 0.5], [1, 0]], d: 3, low: 1 }), 0.7]); },
  bellow: () => { const { vox, hiss, mix } = SG(); return mix([vox(2.3, { f: [[0, 46], [0.14, 80], [0.55, 68], [1, 33]], F: [[[[0, 230], [0.22, 520], [0.7, 420], [1, 210]], 105, 1], [[[0, 600], [0.3, 900], [1, 540]], 150, 0.62], [1750, 280, 0.24]], n: 1.05, r: 0.8, rf: 26, j: 0.06, e: [[0, 0], [0.08, 0.8], [0.3, 1], [0.7, 0.85], [1, 0]], d: 4.4, low: 1 }), 1], [hiss(2.3, { bp: 420, w: 320, e: [[0, 0], [0.12, 0.5], [0.7, 0.4], [1, 0]] }), 0.28]); },
  hurt: () => { const { vox } = SG(); return vox(0.85, { f: [[0, 70], [0.2, 84], [1, 42]], F: [[300, 90, 1], [700, 130, 0.6], [1600, 260, 0.2]], n: 0.95, r: 0.85, rf: 23, e: [[0, 0], [0.06, 1], [0.4, 0.7], [1, 0]], d: 3.6, low: 1 }); },
  // 撞牆：一聲悶響、貨櫃像鐘一樣嗡嗡響、碎磚掉下來
  crash: () => { const { vox, hiss, clicks, mix } = SG(); return mix([hiss(1.8, { bp: [[0, 260], [0.15, 120], [1, 70]], w: 180, e: [[0, 1], [0.12, 0.7], [0.4, 0.25], [1, 0]] }), 1.1], [vox(1.7, { f: [[0, 108], [1, 104]], F: [[212, 16, 1], [337, 18, 0.8], [581, 22, 0.55], [911, 28, 0.4], [1390, 40, 0.22]], n: 2.2, r: 0.2, rf: 9, e: [[0, 1], [0.1, 0.55], [0.4, 0.2], [1, 0]], d: 2.2 }), 0.75], [clicks(1.8, 30, { lo: 260, hi: 1900, len: 0.03, at: t => 0.08 + t * t * 0.85 }), 0.6]); },
  // 走路時鐵門、鎖桿匡噹響
  clank: () => { const { vox, clicks, mix } = SG(); return mix([vox(0.5, { f: [[0, 160], [1, 150]], F: [[318, 20, 1], [523, 22, 0.8], [887, 30, 0.6], [1460, 44, 0.35], [2290, 60, 0.2]], n: 2, r: 0.2, rf: 11, e: [[0, 1], [0.12, 0.45], [0.5, 0.12], [1, 0]], d: 2 }), 1], [clicks(0.45, 4, { lo: 900, hi: 2600, len: 0.012, at: t => t * 0.6 }), 0.4]); }
};
/* 從鼻孔噴兩道熱氣 */
const NOS = [[0.42, 2.41, 6.3], [-0.42, 2.41, 6.3]], O3 = {};
function steam(n, u, k, N) { const V = VF(); if (!V || !V.puff || !u.see || u.dP > 70) return; const F = fwd(n); for (const q of NOS) { const o = u.rig.at('head', q, O3), sd = q[0] > 0 ? 1 : -1; for (let i = 0; i < (low() ? 1 : N || 3); i++) V.puff('smoke', { x: o.x, y: o.y, z: o.z, vx: F.x * R(1.5, 4) * k + F.z * sd * R(0.6, 1.8), vy: R(-1.2, 0.1), vz: F.z * R(1.5, 4) * k - F.x * sd * R(0.6, 1.8), life: R(0.5, 1), s0: 0.1, s1: R(0.45, 0.85), a0: 0.42, a1: 0, c0: 0xdcd8d0, c1: 0xa8a49c, drag: 2.4 }); } }
/* 有重量的碎塊（土塊、磚塊） */
function bits(x, y, z, vx, vz, N, c0, c1, up) { const V = VF(); if (!V || !V.puff) return; for (let i = 0; i < (low() ? N * 0.45 : N); i++) V.puff('dust', { x: x + R(-0.3, 0.3), y: y + R(-0.2, 0.2), z: z + R(-0.3, 0.3), vx: vx * R(0.4, 1.2) + R(-1.2, 1.2), vy: R(0.6, 1.6) * (up || 2), vz: vz * R(0.4, 1.2) + R(-1.2, 1.2), life: R(0.7, 1.5), s0: R(0.05, 0.13), s1: R(0.05, 0.13), a0: 1, a1: 0.9, c0, c1, grav: 14, drag: 0.3, ground: true }); }

/* 心臟外面的紅光（遊戲裡用兩片疊加的光暈；清單在前半的 halos） */
const HB = [];
function halo(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; u.hglow = [0, 1].map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff3a1c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); return m; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const m of u.hglow || []) { g.remove(m); m.material.dispose(); } u.hglow = null; }; }
G.onTick.push(() => { for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'rhino' || !u.hglow) continue; const on = u.see !== false && u.dP < 110; HB.length = 0; if (on) halos(u.rig, HB); const o = u.inst.grp.position; u.hglow.forEach((m, i) => { const h = HB[i]; m.visible = !!h; if (!h) return; m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); m.material.color.set(h.c); m.material.opacity = min(0.85, h.o); }); } });

/* 被頂飛的車：車身離地、在空中翻一圈再摔下來（往前滑的部分照遊戲原本被撞開的車） */
const HOP = [];
function hop(v, h, T) { if (!v || v.removed || !v.g || v.spec.turret || v.spec.boat || v.tow || HOP.some(q => q.v === v)) return; const me = v.driver === 'player', big = !!v.spec.big; HOP.push({ v, t: 0, T: T * (big ? 0.6 : 1), h: big ? h * 0.22 : me ? min(1.5, h) : h, roll: big || me || h < 1.4 ? R(0.18, 0.4) * (Math.random() < 0.5 ? -1 : 1) : 2 * PI * (Math.random() < 0.5 ? -1 : 1), me: big || me || h < 1.4, c: v.type === 'scooter' || v.type === 'bike' ? 0.5 : 0.75 }); }
G.onTick.push(dt => { for (let i = HOP.length - 1; i >= 0; i--) { const s = HOP[i], v = s.v; s.t += dt; const q = s.t / s.T; if (v.removed) { HOP.splice(i, 1); continue; } if (q >= 1) { HOP.splice(i, 1); v.g.rotation.z = 0; v.g.position.set(v.x, v.y, v.z); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 0.4, v.z, 'spark', low() ? 6 : 14, 6); dust(v.x, v.z, 10, 3); if (!v.dead && !s.me) E.damageVeh(v, 90 + s.h * 40, false); continue; } const a = s.me ? s.roll * sin(PI * q) : s.roll * smooth(0, 1, q); v.g.rotation.z = a; v.g.position.set(v.x + cos(v.yaw) * sin(a) * s.c, v.y + 4 * s.h * q * (1 - q) + s.c * (1 - cos(a)), v.z - sin(v.yaw) * sin(a) * s.c); } });

/* 打到的地方是不是鐵（貨櫃、護欄角） */
let metal = false; const isMetal = (u, part, x, y, z) => { const r = u.rig, b = r.def.bi.box, M = r.R, p = r.p, dx = x - p[b * 3], dy = y - p[b * 3 + 1], dz = z - p[b * 3 + 2], m = b * 9, lx = M[m] * dx + M[m + 3] * dy + M[m + 6] * dz, ly = M[m + 1] * dx + M[m + 4] * dy + M[m + 7] * dz, lz = M[m + 2] * dx + M[m + 5] * dy + M[m + 8] * dz; if (part === 'head') { const a = r.at('head', [0, 3.35, 6.6], {}), c = r.at('head', [0, 4.6, 7.85], {}); return min(hyp(a.x - x, a.y - y, a.z - z), hyp(c.x - x, c.y - y, c.z - z)) < 0.75; } if (part !== 'torso' || ly < 0.05 || abs(lx) > 1.6 || abs(lz) > 3) return false; return !(lx > 0.5 && lz > -1.35 && lz < 0.6 && ly < 1.5); /* 左邊撕開的缺口裡是肉 */ };

/* 衝撞：刨地噴氣 → 照鎖定的方向直直衝 → 撞到房子自己暈；沒撞到就煞車 */
function charge(n, u, a, A, dt) {
  const r = u.rig, F = fwd(n), V = VF();
  if (A.t < WIND) { const c = (A.t - 0.22) / 0.47, q = c - floor(c), k = floor(c); if (c > 0 && a.sn !== k) { a.sn = k; snd('rhino_snort', n, { v: 0.95, r: R(0.92, 1.06), must: true, far: 70 }); steam(n, u, 1.2, 5); } if (c > 0 && q > 0.52 && (a.dT = (a.dT || 0) - dt) <= 0 && u.dP < 60) { a.dT = 0.06; const o = BM.local(r, A.side * 1.05, 0.15, lerp(3.05, 1.35, (q - 0.5) * 2)); bits(o.x, o.y, o.z, -F.x * 5, -F.z * 5, 4, 0x4a4038, 0x342c26, 2.4); if (V && V.puff) V.puff('dust', { x: o.x, y: 0.25, z: o.z, vx: -F.x * R(2, 4), vy: R(0.4, 1), vz: -F.z * R(2, 4), life: R(0.6, 1.1), s0: 0.3, s1: 1.4, a0: 0.42, a1: 0, c0: 0x8a8070, c1: 0x6a6258, drag: 2 }); } return 0; }
  if (!a.go) { a.go = { x: n.x, z: n.z }; a.v = 2; a.hit = []; BS.stats.charge = (BS.stats.charge || 0) + 1; snd('rhino_bellow', n, { v: 1, r: 1.2, must: true, far: 95 }); X.NOI(n.x, n.z, 55); }
  a.v = A.run === undefined ? min(VMAX, a.v + dt * 11) : max(0, a.v - dt * 15); const mv = a.v * dt, stop = () => { if (A.run === undefined) A.run = A.t; };
  // 頭前面有沒有東西擋著：正面撞上去就暈，擦到邊就滑開
  const h = { x: n.x + F.x * (5.4 + mv), z: n.z + F.z * (5.4 + mv) }, hx = h.x, hz = h.z; W.collide(h, 0.95); const bx = h.x - hx, bz = h.z - hz, back = bx * F.x + bz * F.z, lat = bx * F.z - bz * F.x;
  if (back < -max(0.05, abs(lat) * 0.5) && W.obstacleH(hx, hz, 1.1, true) > 1.5) { if (a.v > 6) return crash(n, u, A, hx, hz); a.v = 0; stop(); } else if (lat) { const k = clamp(lat, -3 * dt, 3 * dt); n.x += F.z * k; n.z -= F.x * k; }
  const ox = n.x, oz = n.z; if (X.blockedAt(n, u, n.x + F.x * (6 + mv), n.z + F.z * (6 + mv)) || X.blockedAt(n, u, n.x + F.x * mv, n.z + F.z * mv)) { a.v = 0; stop(); } else { n.x += F.x * a.v * dt; n.z += F.z * a.v * dt; W.collide(n, u.rad); if (a.v > 6 && (n.x - ox) * F.x + (n.z - oz) * F.z < a.v * dt * 0.3) return crash(n, u, A, n.x + F.x * 2, n.z + F.z * 2); }
  if (a.v > 3) ram(n, u, a, F);
  if (hyp(n.x - a.go.x, n.z - a.go.z) > LEN || A.t > WIND + 3) stop(); if (A.run !== undefined && A.run > 0 && A.t > A.run + 1.05) r.act = null;
  if (A.run !== undefined && a.v > 2 && (a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.05; for (const f of r.feet) if (!f.sw) dust(f.x, f.z, 2, 2); }
  return a.v;
}
function ram(n, u, a, F) {
  const p = P(), sx = F.z, sz = -F.x, sideOf = o => (o.x - n.x) * sx + (o.z - n.z) * sz > 0 ? 1 : -1;
  for (const [d, r] of [[5.6, 1.9], [2.4, 2.5]]) area(n, n.x + F.x * d, n.z + F.z * d, r, o => { if (a.hit.includes(o)) return; a.hit.push(o); const s = sideOf(o); X.fling(o, F.x * 0.75 + sx * s * 0.65, F.z * 0.75 + sz * s * 0.65, R(9, 12), R(5, 8), R(80, 120), n); if (o.hp <= 0) BS.stats.kills++; }, () => { if (a.hit.includes('player')) return; a.hit.push('player'); const s = sideOf(p.veh || p); hitPlayer(n, 38, F.x * 0.65 + sx * s * 0.75, F.z * 0.65 + sz * s * 0.75, 11, '被貨櫃犀撞飛了！'); if (p.veh) { u.carT = G.t + 1; hop(p.veh, 1.3, 0.9); } }, v => {
    if (a.hit.includes(v) || v.driver === 'player') return; a.hit.push(v); const s = sideOf(v); u.carT = G.t + 1; if (v.spec.turret) { a.v *= 0.35; X.shoveCar(v, F.x, F.z, 4, 200); snd('rhino_crash', n, { v: 0.9, must: true, far: 90 }); return; }
    X.shoveCar(v, F.x * 0.7 + sx * s * 0.72, F.z * 0.7 + sz * s * 0.72, v.spec.big ? 8 : 13, 190); hop(v, R(1.6, 2.8), R(1.0, 1.35)); a.v *= v.spec.big ? 0.55 : 0.86; Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - F.x, 1.2, v.z - F.z, 'spark', low() ? 8 : 18, 8); G.shake = max(G.shake, 0.6 * sat(1 - u.dP / 30)); });
}
function crash(n, u, A, hx, hz) {
  const F = fwd(n), gy = X.surf(n.x, n.z), k = sat(1 - u.dP / 48); u.atk = null; u.rig.play('crash', 3.1, { side: A.side }); u.stunT = 3.05; u.daze = G.t + 3.05; u.cd = max(u.cd, 3.6); BS.stats.wall = (BS.stats.wall || 0) + 1;
  snd('rhino_crash', n, { v: 1, must: true, far: 120 }); Sfx.boom(Sfx.vol(hx, hz) * 0.7); G.shake = max(G.shake, 0.95 * k); X.NOI(hx, hz, 45); dust(hx, hz, 26, 6, 0x9a948a); bits(hx - F.x, gy + 2.6, hz - F.z, -F.x * 4, -F.z * 4, 26, 0x9c9489, 0x6e675e, 2.6); bits(hx - F.x, gy + 3.4, hz - F.z, -F.x * 3, -F.z * 3, 12, 0x8a5a48, 0x5e3a30, 1.6); FX.part(hx, gy + 3, hz, 'spark', low() ? 8 : 20, 8);
  if (u.dP < 60) tip1('rhinodaze', '牠撞暈了！快繞到左邊，打貨櫃破洞裡發紅光的心臟！'); return 0;
}

BS.add({
  id: 'rhino', name: '貨櫃犀', cls: 'giant', hp: 7000, rad: 1.7, run: 2.5, walk: 1.3, turn: 0.6, scare: 60, drop: [2800, 5400], dropR: 5.5, hold: 5.6, rd: 110, stag: 480, stagCd: 8, stagD: 1.3, fall: [4.2, 4], poolT: 2.4, body: [[2.3, 1.55], [-2.4, 1.45], [5.1, 0.95]],
  warn: ['貨櫃犀衝過來了', '牠用腳刨地就是要直直衝：往旁邊閃，讓牠去撞牆。撞暈時繞到牠左邊，打貨櫃破洞裡發紅光的心臟'], emit: EMIT, glow: GLOW, onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; halo(u); },
  s: { hurt: ['rhino_hurt', 1, 0.8], die: ['rhino_bellow', 0.78, 1], warn: ['rhino_bellow', 0.95, 0.5], groan: [['rhino_snort', 0.85], ['rhino_snort', 1], ['rhino_bellow', 0.85]] }, snd: S0, step: BS.thump(1.15, { snd: ['rhino_clank', 1, 0.2], f: 180 }),
  pm: { head: 1.2, torso: 0.75, weak: 2.5, armL: 0.6, armR: 0.6, legL: 0.6, legR: 0.6 }, noStag: (n, u) => u.stunT > 0,
  onHit(n, u, part, dmg, kind, x, y, z) { metal = isMetal(u, part, x, y, z); return (metal ? 0.4 : 1) * (u.daze > G.t ? (part === 'weak' ? 1.5 : 1.25) : 1); },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (metal) { BS.hitMetal(n, x, y, z, dx, dz, 1); const V = VF(); if (V && V.puff && !low()) V.puff('dust', { x, y, z, vx: -dx * 0.8, vy: 0.4, vz: -dz * 0.8, life: 0.6, s0: 0.06, s1: 0.4, a0: 0.5, a1: 0, c0: 0x8a5638, c1: 0x5c3a28, drag: 1.5 }); } else BS.gush(n, x, y, z, dx, dz, min(90, dmg * (part === 'weak' ? 1.4 : 0.8))); },
  noHole: () => metal,
  attacks: [
    { k: 'charge', dur: 6.4, min: 9, max: 30, face: 0.5, cd: [1.4, 2.6], own: [7, 11], first: [1, 3], w: 4, los: true, turn: [0.19, 1.1], lock: 0.19, tick: charge, tip: '貨櫃犀在刨地，要衝過來了——往旁邊閃！' },
    { k: 'toss', dur: TOSS.dur, min: 4.6, max: 9, face: 0.55, cd: [1.6, 2.8], own: [3, 5], w: 2, lock: 0.18, turn: [0.18, 1.2], tick(n, u, a, A, dt) { if (A.u > 0.2 && !a.sn) { a.sn = 1; snd('rhino_snort', n, { v: 1, r: 0.9, must: true, far: 60 }); } if (A.u > TOSS.a && A.u < TOSS.b && !a.stop) { const F = fwd(n), x = n.x + F.x * TOSS.v * dt, z = n.z + F.z * TOSS.v * dt; if (X.blockedAt(n, u, x, z) || W.hitsSolid(x + F.x * 5, z + F.z * 5, 0.8)) a.stop = 1; else { n.x = x; n.z = z; W.collide(n, u.rad); } return TOSS.v; } return 0; },
      hits: [[0.45, (n, u) => { const F = fwd(n), p = P(); Sfx.swing(); steam(n, u, 1.4, 4); G.shake = max(G.shake, 0.35 * sat(1 - u.dP / 20)); u.carT = G.t + 1; area(n, n.x + F.x * 6.9, n.z + F.z * 6.9, 2.4, o => { X.fling(o, F.x, F.z, R(4, 7), R(9, 12), R(90, 130), n); if (o.hp <= 0) BS.stats.kills++; }, () => { hitPlayer(n, 36, F.x, F.z, 8, '被牠的角挑上天了！'); if (!p.dead && !p.veh) p.vy = max(p.vy, 6.5); if (p.veh) hop(p.veh, 1.5, 1.1); }, v => { if (v.driver === 'player') return; X.shoveCar(v, F.x, F.z, v.spec.big ? 3 : 7, 210); hop(v, 3.8, 1.5); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - F.x, 1, v.z - F.z, 'spark', low() ? 8 : 18, 8); }, { x: F.x, z: F.z, k: 0.5, h: 4 }); }]] },
    { k: 'stomp', dur: 2.4, min: 0, max: 6.2, face: 1.0, cd: [1.6, 3], own: [4, 7], w: 1.4, lock: 0.2, turn: [0.2, 0.9], start: n => snd('rhino_snort', n, { v: 0.9, r: 0.8, must: true, far: 60 }), hits: [[0.52, (n, u) => { const F = fwd(n); BS.smash(n, n.x + F.x * 2.6, n.z + F.z * 2.6, 4.7, 1.4, '被牠前腳砸地的震波震飛了！', { snd: ['rhino_clank', 0.6, 1] }); }]] },
    { k: 'bash', dur: 2.2, min: 0, max: 5.4, face: 2.8, cd: [1.4, 2.6], own: [3, 6], w: 1.6, lock: 0.2, turn: [0, 0], when: (n, u, o) => { const d = abs(U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z))); return d > 0.6 || hyp(o.x - n.x, o.z - n.z) < 4; }, start(n, u, a) { a.sh = 0; },
      tick(n, u, a, A) { const F = fwd(n), q = shift(A.u) * A.side, d = q - a.sh; a.sh = q; n.x += F.z * d; n.z -= F.x * d; W.collide(n, u.rad); return 0; }, hits: [[0.47, (n, u, a, A) => { u.carT = G.t + 1; snd('rhino_clank', n, { v: 1, r: 0.55, must: true, far: 70 }); BS.sweep(n, 5.4, -A.side, 24, 8, '被牠背上的貨櫃撞飛了！', 2.55, 4); }]] }
  ],
  test(n, u, k) { if (k === 'bash') { n.yaw += PI / 2; u.rig.yaw = n.yaw; } }, // 自動檢查用：甩貨櫃時人要在旁邊
  each(n, u, dt) { // 看到人先吼一聲，之後隔很久才再吼
    if (u.yell === undefined) u.yell = G.t + R(0.4, 1.5); const t = u.tgt; if (u.only || !t || u.atk || u.stunT > 0 || u.yell > G.t || !X.canHurt(t)) return; const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (d < 10 || d > 55) return; u.yell = G.t + R(26, 45); go(n, u, 'bellow', 2.5); snd('rhino_bellow', n, { v: 1, must: true, far: 110 }); X.NOI(n.x, n.z, 60);
  },
  fx(n, u, dt, q, V) { // 喘氣、從貨櫃邊緣滴下來的血水、撞暈時頭上掉灰
    const A = u.rig.act, hot = A && (A.k === 'bellow' || A.k === 'crash'); if ((u.stT = (u.stT || 0) - dt) <= 0 && u.dP < 45) { u.stT = hot ? 0.16 : u.rig.st.v > 5 ? 0.45 : R(1.8, 3); steam(n, u, A && A.k === 'bellow' ? 1.6 : 0.6, 2); }
    if (u.dP < 40 && Math.random() < dt * 2.2 * q) { const s = Math.random() < 0.5 ? 1 : -1, o = u.rig.at('spine1', [s * 1.45, 3.7, R(-2.2, 1.6)], O3); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.3, vz: 0, life: 1, s0: 0.05, s1: 0.06, a0: 0.9, a1: 0.7, c0: 0x4a0f0c, c1: 0x2c0807, grav: 9, ground: true, unlit: true }); }
    if (u.daze > G.t && Math.random() < dt * 9 * q) { const o = u.rig.at('head', [R(-0.5, 0.5), 3.6, R(4.6, 6)], O3); V.puff('dust', { x: o.x, y: o.y, z: o.z, vx: R(-0.4, 0.4), vy: R(-0.6, 0.2), vz: R(-0.4, 0.4), life: R(0.6, 1.1), s0: 0.08, s1: 0.4, a0: 0.45, a1: 0, c0: 0xa8a298, c1: 0x7c776e, drag: 1, grav: 2 }); }
  }
});
})();
