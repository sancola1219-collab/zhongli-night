'use strict';
/* 屍化石獅（lion）：廟口的石獅子活過來，頭頂約 6 公尺高。雕塑在 tools/undead/giants/lion.js。
   前半是動作（看模型的工具也會載入），後半是行為。
   招式：壓低身體、屁股左右扭 → 飛撲 5～15 公尺（地上有影子，落地震波）；前腳撐開吸飽氣 → 大吼（往前一大片，灰塵一圈一圈推出去）；
         前掌一左一右拍；把嘴裡的石珠吐出來砸（落地彈一下，再往前滾，過一陣子喉嚨裡又滾上來一顆）；躲在牠後面會被黏著石座的右後腳往後踢。
   弱點：胸口石頭破掉的洞裡，像還沒熄的炭一樣發紅的肉。打在石頭上只有碎石和火星。
   腳：走路用 BM.quad 的步法；出招時（MAN）四隻腳都踩定，要抬要跨就在 act 裡寫清楚哪一隻、什麼時候。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.quad) return;
const { smooth, lerp, sat, clamp, frac } = BM.u, sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, hyp = Math.hypot, PI = Math.PI, atan2 = Math.atan2;
const PIV = [0, 2.6, -2.0], pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u));
/* 飛撲的時間表（秒）：蹲到 set、go 蹬出去、land 前腳落地、hind 後腳落地 */
const PO = { dur: 3.9, set: 1.1, go: 1.24, land: 2.14, hind: 2.36, h: 2.7 };
const ROAR = { dur: 3.4, a: 0.4, b: 0.68 }, SWP = { dur: 3.1, a: 0.3, b: 0.62 }, SPIT = { dur: 3.0, a: 0.45 }, KICK = { dur: 2.5, a: 0.5 };
/* 飛撲時往前的速度（占全長的比例，每秒）：蹬的時候一下子快起來，落地後腳撐住、慢下來 */
const pv = t => smooth(1.1, 1.26, t) * (1 - smooth(2.06, 2.4, t)) / 1.05;

/* ================= 腳 ================= */
const FI = { LH: 0, RH: 1, LF: 2, RF: 3 }, FN = ['LH', 'RH', 'LF', 'RF'];
/* 身體座標（左 x、離地 h、前 z，只跟著身體轉方向，不跟著歪）→ 世界座標 */
const loc = (r, x, z) => { const c = cos(r.yaw), s = sin(r.yaw); x *= r.s; z *= r.s; return [r.x + c * x + s * z, r.z - s * x + c * z]; };
const spot = (r, ft, ox, oz) => loc(r, ft.home[0] + ox, ft.home[1] + oz);
/* 把掌放在身體座標的某一點；k 0～0.5＝手腕往後收多少 */
const paw = (r, n, x, h, z, k) => { const ft = r.feet[FI[n]], w = loc(r, x, z); ft.x = w[0]; ft.z = w[1]; ft.y = r.gy(w[0], w[1]) + max(0, h) * r.s; ft.sw = true; ft.s = k; };
/* 跨一步：t0 秒開始、T 秒跨完，落在家的旁邊（ox, oz）。落地以後就釘在那裡 */
function step(r, A, n, t, t0, T, ox, oz, lift, shape) {
  if (t < t0) return; const ft = r.feet[FI[n]], K = A.fs || (A.fs = {}), k = n + t0, q = K[k] || (K[k] = { x: ft.x, y: ft.y, z: ft.z }); if (q.ok) return; const u = (t - t0) / T, w = spot(r, ft, ox, oz), g = r.gy(w[0], w[1]);
  if (u >= 1) { q.ok = 1; ft.x = w[0]; ft.z = w[1]; ft.y = g; ft.sw = false; ft.s = 0; r.landed.push(ft); return; }
  const e = smooth(0.03, 0.86, u); ft.x = lerp(q.x, w[0], e); ft.z = lerp(q.z, w[1], e); ft.y = lerp(q.y, g, e) + lift * r.s * (shape ? shape(u) : sin(PI * u)); ft.sw = true; ft.s = min(0.97, u);
}
/* 一條路：keys＝[[秒, 左, 離地, 前, 手腕], …]，中間平順接起來 */
const path = (K, t) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[max(0, i - 1)], b = K[i], c = K[i + 1], d = K[min(K.length - 1, i + 2)], u = sat((t - b[0]) / (c[0] - b[0])), o = []; for (let k = 1; k < 5; k++) { const m0 = i ? (c[k] - a[k]) / (c[0] - a[0]) * (c[0] - b[0]) : 0, m1 = i + 2 < K.length ? (d[k] - b[k]) / (d[0] - b[0]) * (c[0] - b[0]) : 0, u2 = u * u, u3 = u2 * u; o.push((2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1); } return o; };
/* 掌照著路走：t0 從踩著的地方離地、t1 落到世界座標 W（不寫＝自己的家）。中間的路在 keys；hop＝身體離地多高（一起往上加） */
function swing(r, A, n, t, t0, t1, keys, hop, W, bl) {
  if (t < t0) return; const ft = r.feet[FI[n]], K = A.fs || (A.fs = {}), k = n + 'w' + t0, q = K[k] || (K[k] = { x: ft.x, y: ft.y, z: ft.z }); if (q.ok) return; const w = W || spot(r, ft, 0, 0);
  if (t >= t1) { q.ok = 1; ft.x = w[0]; ft.z = w[1]; ft.y = r.gy(w[0], w[1]); ft.sw = false; ft.s = 0; r.landed.push(ft); return; }
  const o = path(keys, t), p = loc(r, o[0], o[2]), B = bl || 0.2, a = smooth(0, B, t - t0), ah = smooth(0.05, B + 0.07, t - t0), b = smooth(t1 - B * 1.1, t1, t), g = r.gy(p[0], p[1]); ft.x = lerp(lerp(q.x, p[0], ah), w[0], b); ft.z = lerp(lerp(q.z, p[1], ah), w[1], b); ft.y = lerp(lerp(q.y, g + (max(0, o[1]) + (hop || 0)) * r.s, a), r.gy(w[0], w[1]), b * b); ft.sw = true; ft.s = lerp(o[3] * a, 0, b);
}

/* ================= 出招的姿勢 =================
   X.nk 脖子往下多少、X.hd 頭往下多少、X.hy 頭往左多少（加在原本看人的角度上） */
function act(r, A, X) {
  const u = A.u, t = A.t, sd = A.side || 1, st = r.st;
  if (A.k === 'die') return fall(r, A, X, t);
  if (MAN[A.k]) { let fy = 0, hy = 0, gf = 0, gh = 0; for (const f of r.feet) { const g = r.gy(f.x, f.z); if (f.L.hind) { hy += f.y / 2; gh += g / 2; } else { fy += f.y / 2; gf += g / 2; } } X.pit += atan2(fy - hy, st.span * r.s) - atan2(gf - gh, st.span * r.s); /* 步法把抬起來的腳也當成地面，會讓身體跟著翹起來：扣回去，只看真的地面 */ if (!A.on) { A.on = 1; A.air = FN.filter((n, i) => r.feet[i].y - r.gy(r.feet[i].x, r.feet[i].z) > 0.03); } for (const n of A.air) step(r, A, n, t, 0, 0.26, 0, 0, 0.2, u => sin(PI * Math.pow(u, 0.8))); } // 出招那一刻還在半空中的腳先放下來
  if (A.k === 'pounce') {
    const { set, go, land, hind } = PO, w = smooth(0, 0.42, t) * (1 - smooth(set, go + 0.02, t)), wig = pulse(t, 0.42, 0.55, 0.95, 1.08), up = pulse(t, set - 0.02, go, 1.42, 1.86), dn = pulse(t, 1.62, land - 0.1, land, hind - 0.02), q = sat((t - 1.2) / (2.27 - 1.2)), h = t > 1.2 && t < 2.27 ? 4 * PO.h * (A.hk || 1) * q * (1 - q) : 0, sq = pulse(t, land + 0.1, hind + 0.14, hind + 0.26, 3.3), sh = pulse(t, 2.95, 3.1, 3.45, 3.75);
    X.crouch += 0.72 * w + 0.82 * sq; X.pit += 0.15 * w + 0.3 * dn + 0.04 * sq; X.rear += 0.31 * up; X.fwd += -0.5 * w + 0.35 * pulse(t, set, go, go + 0.1, 1.6) + 0.25 * sq; X.lift += h * r.s; X.flex += -0.1 * w - 0.16 * pulse(t, go, 1.42, 1.5, 1.8) + 0.2 * pulse(t, 1.75, 2.05, 2.2, 2.6);
    X.rol += sin((t - 0.42) * 15) * 0.055 * wig + sin(t * 17) * 0.05 * sh; X.spineYaw += sin((t - 0.42) * 15 + 0.5) * 0.09 * wig; X.tailP = 0.35 * w - 0.75 * pulse(t, go, 1.4, 2.0, 2.4) + 0.3 * sq;
    step(r, A, 'LH', t, 0.5, 0.2, 0.1, 0.18, 0.22); step(r, A, 'RH', t, 0.72, 0.2, -0.1, 0.1, 0.2); // 後腳踩兩下，踩穩
    if (t > set - 0.02) { const J = A.J, W = (n, ox, oz) => { if (!J) return null; const f = r.feet[FI[n]], c = cos(r.yaw), s = sin(r.yaw), x = (f.home[0] + ox) * r.s, z = (f.home[1] + oz) * r.s; return [J.x + c * x + s * z, J.z - s * x + c * z]; };
      for (const n of ['LF', 'RF']) { const k = n[0] === 'L' ? 1 : -1, d = k * sd > 0 ? 0 : 0.05; swing(r, A, n, t, set - 0.02 + d, land + d * 0.8, [[set, k * 1.1, 0, 1.3, 0.1], [go + 0.06, k * 0.95, 1.5, 2.0, 0.42], [1.52, k * 1.3, 1.75, 3.3, 0.22], [1.85, k * 1.42, 0.95, 3.75, 0.06], [land, k * 1.15, 0, 3.2, 0]], h, W(n, k * 0.12, 0.35), 0.16); }
      for (const n of ['LH', 'RH']) { const k = n[0] === 'L' ? 1 : -1, d = k > 0 ? 0 : 0.045; swing(r, A, n, t, go + 0.03 + d, hind + d, [[go, k * 1.05, 0, -2.6, 0.1], [1.42, k * 0.95, 0.35, -3.7, 0.45], [1.75, k * 0.9, 0.75, -3.1, 0.6], [2.08, k * 1.0, 0.7, -1.7, 0.5], [hind, k * 1.1, 0.0, -1.5, 0.05]], h, W(n, k * 0.08, 0.25), 0.16); } }
    step(r, A, 'LF', t, 3.0, 0.28, 0, 0, 0.32); step(r, A, 'RF', t, 3.24, 0.28, 0, 0, 0.32); step(r, A, 'LH', t, 3.42, 0.24, 0, 0, 0.25); step(r, A, 'RH', t, 3.58, 0.24, 0, 0, 0.25);
    const fl = smooth(set - 0.1, go + 0.1, t) * (1 - smooth(3.0, 3.8, t)), dip = pulse(t, land - 0.03, land + 0.24, land + 0.4, land + 1.15); X.headP = [[0, 0.02 + 0.1 * sat((t - go) / 0.9), fl]]; // 騰空時頭抬起來看著前面；落地時胸口先沉、頭跟著往下點，再慢慢抬起來
    X.hd = 0.1 * w - 0.05 * up - 0.16 * dn + 0.12 * dip; X.nk = 0.2 * w - 0.4 * dn - 0.02 * up + 0.3 * dip; X.hy = sin(t * 17 + 0.8) * 0.06 * sh; X.jaw = [0.12 * w + 0.95 * pulse(t, go, 1.45, land, hind + 0.5) + 0.15 * sq]; X.ns = 70;
  } else if (A.k === 'roar') { // 兩隻前腳往外撐開 → 整個胸口鼓起來、頭往後仰 → 往前一傾，吼出來，身體一直抖
    const D = A.dur, { a, b } = ROAR, inh = pulse(u, 0.08, a - 0.07, a - 0.04, a + 0.02), go = pulse(u, a - 0.03, a + 0.035, b, b + 0.17), tr = go * (0.7 + 0.3 * sin(t * 3)); step(r, A, 'LF', t, D * 0.05, 0.3, 0.38, 0.42, 0.42); step(r, A, 'RF', t, D * 0.15, 0.3, -0.38, 0.42, 0.42);
    X.fwd += -0.75 * inh + 0.85 * go; X.crouch += 0.18 * inh + 0.42 * go; X.rear += 0.16 * inh; X.pit += 0.055 * go; X.rol += sin(t * 41) * 0.011 * go; X.lift += sin(t * 47) * 0.018 * go; X.inhale = 5.5 * inh + 1.5 * go; X.flex += -0.09 * inh + 0.05 * go;
    X.headP = [[sin(t * 2.6) * 0.16 * go, -0.42 * inh + 0.02 * go, max(inh, go)]]; X.nk = -0.16 * inh + 0.05 * go; X.hd = -0.2 * inh - 0.1 * go + sin(t * 37) * 0.012 * go; X.hy = sin(t * 31) * 0.014 * go; X.jaw = [0.02 + 0.98 * tr]; X.tailP = -0.35 * go; X.ns = 80;
    step(r, A, 'LF', t, D * 0.84, 0.25, 0, 0, 0.26); step(r, A, 'RF', t, D * 0.92, 0.25, 0, 0, 0.26);
  } else if (A.k === 'swipe') { // 重心壓到一邊、舉起另一邊的前掌 → 從外面往裡、往下拍 → 換另一隻
    const D = A.dur, { a, b } = SWP, ONE = (k, c, w0, sg) => { // sg：這一下用左掌（1）還是右掌（－1）
      const w = pulse(u, w0, c - 0.075, c - 0.05, c), g = smooth(c - 0.05, c, u) * (1 - smooth(c + 0.07, c + 0.2, u)), n = sg > 0 ? 'LF' : 'RF'; X.rol += sg * 0.13 * w - sg * 0.1 * g; X.spineYaw += -sg * 0.1 * w + sg * -0.2 * g + sg * 0.16 * w; X.rear += 0.13 * w; X.pit += 0.1 * g; X.crouch += 0.3 * w + 0.45 * g; X.fwd += -0.35 * w + 0.7 * g; X.hy = (X.hy || 0) + sg * (0.16 * w - 0.2 * g); X.nk = (X.nk || 0) - 0.14 * w + 0.04 * g; X.jaw = [max(X.jaw ? X.jaw[0] : 0, 0.25 * w + 0.7 * g)];
      const S = x => D * x; swing(r, A, n, t, S(w0 + 0.03), S(c + 0.2), [[S(w0 + 0.03), sg * 1.1, 0, 1.3, 0.05], [S(w0 + (c - w0) * 0.45), sg * 1.6, 1.7, 2.3, 0.42], [S(c - 0.075), sg * 1.8, 2.75, 3.0, 0.3], [S(c - 0.045), sg * 1.75, 2.6, 3.25, 0.12], [S(c), sg * 0.25, 0.03, 3.35, 0.03], [S(c + 0.065), sg * 0.25, 0.03, 3.35, 0.03], [S(c + 0.13), sg * 0.6, 0.6, 2.4, 0.3], [S(c + 0.2), sg * 1.08, 0, 1.22, 0]], 0, null, 0.14); };
    ONE(0, a, 0.02, sd); ONE(1, b, 0.4, -sd); X.ns = 80; X.tailP = -0.2;
  } else if (A.k === 'spit') { // 石珠在嘴裡滾兩圈 → 往後坐、頭往後仰 → 整個頭往前甩，吐出去 → 被自己的力氣推得晃一下
    const D = A.dur, a = SPIT.a, w = pulse(u, 0.1, a - 0.1, a - 0.05, a), go = smooth(a - 0.045, a, u) * (1 - smooth(a + 0.09, a + 0.32, u)), ch = pulse(u, 0.0, 0.05, 0.22, 0.32), rc = pulse(u, a + 0.03, a + 0.09, a + 0.12, a + 0.4); X.fwd += -0.8 * w + 0.5 * go - 0.25 * rc; X.crouch += 0.36 * w + 0.2 * go; X.rear += 0.15 * w; X.pit += 0.07 * go; X.flex += -0.08 * w + 0.07 * go; X.inhale = 3 * w;
    X.nk = -0.32 * w + 0.13 * go; X.hd = -0.36 * w + 0.1 * go - 0.1 * rc; X.hy = sin(t * 7) * 0.09 * ch + sd * 0.14 * w; X.jaw = [0.32 * ch * (0.5 + 0.5 * sin(t * 11)) + 0.1 * w + 1.0 * go]; X.ns = 95; X.tailP = -0.3 * go; X.chew = ch + w;
    step(r, A, 'LF', t, D * 0.06, 0.26, 0.2, 0.3, 0.3); step(r, A, 'RF', t, D * (a + 0.13), 0.24, 0, 0.0, 0.28); step(r, A, 'LF', t, D * 0.8, 0.26, 0, 0, 0.26);
  } else if (A.k === 'kick') { // 回頭看 → 重心往前、右後腳（黏著石座）收到肚子底下 → 整隻往後蹬直 → 放下來
    const D = A.dur, a = KICK.a, w = pulse(u, 0.04, a - 0.12, a - 0.06, a), go = smooth(a - 0.05, a, u) * (1 - smooth(a + 0.1, a + 0.3, u)); X.fwd += 0.34 * w + 0.02 * go; X.crouch += 0.02 * w - 0.04 * go; X.pit += 0.1 * w + 0.27 * go; X.rol += 0.09 * w + 0.1 * go; X.spineYaw += -0.2 * w - 0.06 * go; X.headP = [[-0.95 * max(w, 0.55 * go), 0.05 * w + 0.12 * go, max(w, go)]]; X.nk = 0.08 * go; X.jaw = [0.3 * w + 0.6 * go]; X.tailP = -0.5 * go; X.ns = 80; const S = x => D * x;
    swing(r, A, 'RH', t, S(0.12), S(0.84), [[S(0.12), -1.06, 0, -2.16, 0.05], [S(0.27), -1.35, 0.7, -1.7, 0.2], [S(a - 0.06), -1.62, 1.0, -1.15, 0.3], [S(a - 0.03), -1.5, 1.1, -1.9, 0.2], [S(a), -1.26, 1.3, -4.1, 0.04], [S(a + 0.09), -1.24, 1.15, -4.05, 0.04], [S(a + 0.2), -1.2, 0.65, -3.0, 0.25], [S(0.84), -1.06, 0, -2.16, 0]], 0, null, 0.16);
  } else if (A.k === 'shake') { // 剛活過來、看到人：從頭到尾巴抖一抖，灰和碎石掉下來
    const k = pulse(u, 0.12, 0.26, 0.72, 0.9), f = t * 16; X.rol += sin(f) * 0.085 * k; X.spineYaw += sin(f + 1.1) * 0.06 * k; X.crouch += 0.24 * k; X.hy = sin(f + 0.5) * 0.26 * k; X.nk = 0.18 * k; X.jaw = [0.2 * k + 0.5 * pulse(u, 0.74, 0.82, 0.9, 1)]; X.tailP = -0.3 * k; X.ns = 120;
  } else if (A.k === 'stagger') { const k = sin(PI * sat(u)); X.fwd -= k * 0.45 * (A.back || 1); X.rol -= sd * 0.09 * k; X.crouch += 0.3 * k; X.headP = [[sd * 0.35 * k, -0.35 * k, k]]; X.jaw = [0.7 * k]; X.rear += 0.06 * k; }
}
/* 站著出的招：四隻腳踩定，自己寫什麼時候跨 */
const MAN = { pounce: 1, roar: 1, swipe: 1, spit: 1, kick: 1, die: 1 }, STAND = { f: () => 0.4, duty: 1, off: { LH: 0, RH: 0, LF: 0, RF: 0 }, lift: 0, bob: 0 };

/* ================= 倒下 =================
   前腳的膝蓋先垮、胸口砸在地上 → 後腿撐一下才軟掉 → 往旁邊翻過去，砸在地上彈一下 → 上面那兩隻腳垂下來、頭落到地上、下巴掉開，嘴裡的石珠滾出來。
   身體離地多高是用模型真正的點算的（翻到哪個角度，最低的那一點剛好碰地），所以不會穿到地底下，也不會懸空。 */
const FT = new Float64Array(9), T0 = 0.95, T1 = 2.15, REST = 1.5; // 開始翻、翻完、最後躺幾弧度
const PROP = v => hyp(v[0], v[1], v[2]) < 0.5; // 模型裡放在原點的那顆石珠（丟出去用的），不是身體
function hull(d) {
  if (d.liHull) return d.liHull; const A = d.A, b = d.bi, O = []; if (!A || !A.pos || !A.si) return d.liHull = [[0, 1.9, 0], [1.25, 3, 1.2], [-1.25, 3, 1.2], [1.2, 3, -2], [-1.2, 3, -2], [0, 4.2, 0.4], [0, 4, -2.4]];
  const ok = new Set(['pelvis', 'spine', 'spine1', 'spine2', 'clavL', 'clavR'].map(n => b[n])), V = [], P = A.pos; for (let i = 0; i < P.length / 4; i++) { let k = 0; for (let j = 1; j < 4; j++) if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; if (ok.has(A.si[i * 4 + k])) { const v = [P[i * 4] / 32767 * d.half + d.c[0], P[i * 4 + 1] / 32767 * d.half + d.c[1], P[i * 4 + 2] / 32767 * d.half + d.c[2]]; if (!PROP(v)) V.push(v); } }
  const S = new Set(); for (let pit = -0.15; pit < 0.45; pit += 0.1) for (let a = -1.8; a <= 1.801; a += 0.1) { BM.m.eul(FT, 0, 0, pit, a); let m = 1e9, bi = 0; for (let i = 0; i < V.length; i++) { const v = V[i], y = FT[3] * v[0] + FT[4] * v[1] + FT[5] * v[2]; if (y < m) { m = y; bi = i; } } S.add(bi); } for (const i of S) O.push(V[i]); return d.liHull = O;
}
/* 轉成這個角度時，最低的那一點比「繞著 PIV 轉、不升不降」低多少＝要抬高多少 */
function lowest(H, pit, rol) { BM.m.eul(FT, 0, 0, pit, rol); let m = 1e9; for (const v of H) { const y = PIV[1] + FT[3] * (v[0] - PIV[0]) + FT[4] * (v[1] - PIV[1]) + FT[5] * (v[2] - PIV[2]); if (y < m) m = y; } return -m; }
const rollAt = t => { const k = sat((t - T0) / (T1 - T0)); return REST * k * k * (1.5 - 0.5 * k); };
/* 身體上的一點（站好時的座標）照現在的歪法在世界的哪裡 */
function bodyPt(r, X, x, y, z) { const s = r.s, c = cos(r.yaw), q = sin(r.yaw), a = x - PIV[0], b = y - PIV[1], e = z - PIV[2]; BM.m.eul(FT, 0, 0, X.pit, X.rol); const lx = (FT[0] * a + FT[1] * b + FT[2] * e + PIV[0]) * s, ly = (FT[3] * a + FT[4] * b + FT[5] * e + PIV[1]) * s, lz = (FT[6] * a + FT[7] * b + FT[8] * e + PIV[2] + X.fwd) * s; return { x: r.x + c * lx + q * lz, y: r.gy(r.x, r.z) + X.lift + ly, z: r.z - q * lx + c * lz }; }
function fall(r, A, X, t) {
  const st = r.st, D = st.fall, side = D.side, s = r.s, H = hull(r.def), kf = smooth(0.08, 0.62, t), kr = smooth(0.55, 1.15, t), ro = rollAt(t), t2 = t - T1, bo = t2 > 0 ? exp(-t2 * 2.7) * abs(sin(t2 * 6.4)) * 0.1 : 0, hop = t2 > 0 ? exp(-t2 * 5) * abs(sin(t2 * 8.5)) * 0.16 : 0, rol = -side * (ro - bo), pit = 0.33 * kf * (1 - 0.94 * smooth(0.72, 1.5, t)) + 0.02 * kr - 0.06 * smooth(1.1, T1, t);
  const lo = lowest(H, pit, rol), L = max(lo, -(0.12 * kf + 2.8 * kr)) + hop; X.pit = pit; X.rol = rol; X.rear = 0; X.crouch = 0; X.fwd = 0.5 * kf; X.lift = L * s; X.spineYaw = side * ((G.QD === undefined ? 0.02 : G.QD) * smooth(T1 - 0.1, T1 + 0.6, t) - 0.1 * pulse(t, 0.5, 0.9, 1.2, T1)); X.flex = -0.06 * smooth(T1, T1 + 0.5, t);
  const dl = max(0, ro - D.ro) * (PIV[1] + L) * 0.85 * s; D.ro = ro; D.x += cos(r.yaw) * side * dl; D.z -= sin(r.yaw) * side * dl; r.x = D.x; r.z = D.z; // 整隻往那一邊滾過去（不是原地打轉）
  const dr = smooth(T1 - 0.05, T1 + 0.95, t), up = side > 0 ? 'R' : 'L', dn = side > 0 ? 'L' : 'R', wob = t2 > 0 ? exp(-t2 * 2.2) * sin(t2 * 9) * 0.2 : 0; Q.wristBend = 1.35; Q.hockBend = 1.2;
  /* 前腳撐不住，往前、往外滑出去（看得到前臂）；掌一直放平，手腕不折 */
  const sl = smooth(0.12, 0.66, t), D2 = D.ft.map((q, i) => { const f = r.feet[i]; if (f.L.hind) return q; const x = (f.home[0] > 0 ? 1 : -1) * 0.75 * sl * s, z = 1.75 * sl * s, c = cos(r.yaw), n = sin(r.yaw), a = q[0] + c * x + n * z, b = q[1] - n * x + c * z; return [a, b, r.gy(a, b)]; }); for (const ft of r.feet) { ft.sw = true; ft.s = ft.L.hind ? 0.5 * kr : 0; }
  const wU = smooth(0.35, 1.0, ro), wD = smooth(0.05, 0.7, ro); const lay = (n, x, y, z, w, k) => { const ft = r.feet[FI[n]], q = D2[FI[n]], o = bodyPt(r, X, x, y, z), g = r.gy(o.x, o.z), bh = 0.3 * s * sin(PI * ft.s); ft.x = lerp(q[0], o.x, w); ft.z = lerp(q[1], o.z, w); ft.y = max(r.gy(ft.x, ft.z) + bh, lerp(q[2] + bh, n[0] === dn ? g + (0.05 + (n === 'RH' ? 0.6 : n === 'LH' ? 0.27 : 0.2) * w) * s : max(g + 0.1, o.y - ft.h0 * s), w)) + (n === 'RH' && dn === 'R' ? 0.45 * s * sin(PI * w) : 0); ft.s = lerp(ft.s, k, w); };
  lay(dn + 'F', side * 1.25, 0.95, 2.5, wD, 0.26); lay(dn + 'H', side * (1.25 - 0.8 * sin(PI * wD)), 0.85, -2.6 - 1.2 * sin(PI * wD), wD, 0.22); lay(up + 'F', side * lerp(-0.8, 0.75 + wob, dr * dr), lerp(1.1, 0.95, dr), lerp(2.6, 1.55, dr) + 0.35 * smooth(T1 + 1.0, T1 + 1.9, t), wU, lerp(0.3, 0.12, dr)); lay(up + 'H', side * lerp(-0.7, 0.4 + wob, dr * dr), lerp(1.0, 0.95, dr), lerp(-1.6, -1.75, dr), wU, lerp(0.3, 0.12, dr));
  X.jaw = [0.8 * pulse(t, 0, 0.18, 0.6, 1.0) + 0.55 * smooth(T1 - 0.1, T1 + 0.3, t) + 0.4 * smooth(T1 + 0.5, T1 + 2.2, t) - 0.1 * abs(wob)]; X.tailP = 0.3 * kr; X.headP = [[0, 0, 1]]; X.nk = X.hd = X.hy = 0; X.dead = t;
  if (t > 0.6 && !D.h1) { D.h1 = 1; r.stepped = 1; r.landed.push(r.feet[2], r.feet[3]); st.blV = (st.blV || 0) + 4; } if (t > T1 && !D.h2) { D.h2 = 1; r.stepped = 1; r.landed.push(r.feet[0], r.feet[1], r.feet[2]); if (r.rag) r.rag.hit = 4; st.blV = (st.blV || 0) + 9; }
}
/* 頭的哪些點不可以穿到地底下：[骨頭, x, y, z, 半徑] */
const HPT = [['jaw', 0, 3.2, 3.7, 0.2], ['jaw', 0.42, 3.2, 3.2, 0.3], ['jaw', -0.42, 3.2, 3.2, 0.3], ['jaw', 0, 3.05, 2.8, 0.25], ['head', 0, 4.55, 3.95, 0.3], ['head', 0.62, 4.3, 3.5, 0.3], ['head', -0.62, 4.3, 3.5, 0.3], ['head', 1.55, 5.05, 2.55, 0.12], ['head', 1.15, 4.4, 2.6, 0.45], ['head', -1.15, 4.4, 2.6, 0.45], ['head', 0.7, 5.6, 2.6, 0.3], ['head', -0.7, 5.6, 2.6, 0.3], ['neck1', 1.15, 4.2, 1.8, 0.4], ['neck1', -1.15, 4.2, 1.8, 0.4], ['neck1', 1.05, 3.6, 1.5, 0.4], ['neck1', -1.05, 3.6, 1.5, 0.4]], HO = {};
const clear = r => { let m = 9; for (const q of HPT) { const o = r.at(q[0], [q[1], q[2], q[3]], HO); m = min(m, o.y - q[4] * r.s - r.gy(o.x, o.z)); } return m; };

/* 每一格：走路時一步一沉、重心左右移、慢慢轉頭；石珠在嘴裡滾、鈴鐺晃、胸口的炭一亮一暗 */
const BO = {};
/* 綵帶讓開多少：[上臂往前抬幾弧度, 往外, 往上, 往前]。band＝肩膀上那一段；bow＝手臂前面那一段（手臂抬起來時滑到手臂上面） */
const BND = [[0, 0, 0, 0], [0.5, 0.05, 0.12, 0.04], [1.0, 0.08, 0.32, 0.1], [1.6, 0.06, 0.56, 0.16]], BOW = [[0, 0, 0, 0], [0.3, 0, 0.08, 0.1], [0.7, -0.05, 0.42, 0.3], [1.1, -0.1, 0.72, 0.5], [1.6, -0.18, 0.92, 0.6]];
const curve = (K, x) => { if (x <= K[0][0]) return K[0].slice(1); let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], k = smooth(a[0], b[0], x); return [1, 2, 3].map(q => lerp(a[q], b[q], k)); };
function extra(r, X, dt, chain, b) {
  /* 紅綵帶：肩膀舉起來時，那一段綵帶被頂起來（往上、往外） */
  for (const s of ['L', 'R']) for (const [nm, F] of [['band', BND], ['bow', BOW]]) { const i = b[nm + s], a = b['arm' + s] * 9, c = b.spine2 * 9, m = s === 'L' ? 1 : -1; if (i === undefined) continue; chain[i] = () => { r.inherit(i); const R = r.R, th = atan2(-(R[a + 1] * R[c + 2] + R[a + 4] * R[c + 5] + R[a + 7] * R[c + 8]), R[a + 1] * R[c + 1] + R[a + 4] * R[c + 4] + R[a + 7] * R[c + 7]); if (r.dbg) r.dbg(nm + s, th); const o = curve(F, th); for (let q = 0; q < 3; q++) r.p[i * 3 + q] += (R[c + q * 3] * o[0] * m + R[c + q * 3 + 1] * o[1] + R[c + q * 3 + 2] * o[2]) * r.s; }; }
  const st = r.st, v = X.v, s = r.s, H = st.heads[0], dead = st.dead, wk = smooth(0.15, 1, v), fast = smooth(3, 5.5, v), T = r.look, A = r.act;
  if (!dead) {
    let fy = 0, hy = 0; for (const f of r.feet) { const g = f.sw ? r.gy(f.x, f.z) : f.y; if (f.L.hind) hy += g / 2; else fy += g / 2; } const sl = atan2(fy - hy, st.span * s);
    st.shV += 40 * ((0.1 * wk + 0.2 * fast + 2.2 * sin(sl)) / 0.05) * dt;
    st.rolV += cos(2 * PI * (st.ph - 0.835)) * 1.25 * wk * (1 - fast) * dt; H.pV = (H.pV || 0) + cos(4 * PI * st.ph + 0.6) * 2.4 * wk * dt; X.spineYaw += sin(2 * PI * st.ph + 0.5) * 0.06 * wk * (1 - 0.5 * fast);
    // 頭很重：慢慢轉過去看；看近的東西也不會把下巴戳到地上
    if (T) { const L = st.lk || (st.lk = { x: T.x, y: T.y, z: T.z }), k = 1 - exp(-dt * 2.6), n0 = b.neck0 * 3, y0 = r.p[n0 + 1], d = hyp(T.x - r.p[n0], T.z - r.p[n0 + 2]), ty = max(T.y, y0 - 0.5 * d); L.x += (T.x - L.x) * k; L.y += (ty - L.y) * k; L.z += (T.z - L.z) * k; if (!X.headT) { /* 人跑到下巴底下時不要一直扭頭：看前面 */ const n = smooth(1.6, 3.2, hyp(L.x - r.p[n0], L.z - r.p[n0 + 2])), f = st.lf || (st.lf = {}), x = r.p[n0] + sin(r.yaw) * 5, z = r.p[n0 + 2] + cos(r.yaw) * 5; f.x = lerp(x, L.x, n); f.z = lerp(z, L.z, n); f.y = lerp(y0 - 2.4 * s, L.y, n); X.headT = [f]; } } else { st.lk = null; if (!X.headP) { st.iy = (st.iy || 0) + ((H.dy || 0) * 0.8 - (st.iy || 0)) * (1 - exp(-dt * 1.1)); X.headP = [[st.iy, 0.04 + sin(st.breath * 0.7) * 0.05, 1]]; } }
    for (const f of r.landed) { const k = 0.5 + min(1.3, v * 0.16); st.blV = (st.blV || 0) + (Math.random() * 3 - 0.8) * k; st.brlV = (st.brlV || 0) + (f.home[0] > 0 ? 2.2 : -2.2) * k; st.bvx = (st.bvx || 0) + (Math.random() - 0.5) * 4 * k; }
  }
  /* 脖子和頭：在原本的角度上再加；低頭的招式下巴最低只到地面；死掉以後慢慢垂到碰地為止 */
  /* 沒出招的時候頭抬高、嘴半閉著含住石珠：胸口發紅的洞露得出來 */
  st.pr = (st.pr === undefined ? 1 : st.pr) + ((dead || (A && A.u < 0.8) ? 0 : 1) - (st.pr === undefined ? 1 : st.pr)) * (1 - exp(-dt * (A && A.u < 0.8 ? 9 : 3.2))); X.nk = (X.nk || 0) - 0.3 * st.pr; X.hd = (X.hd || 0) + 0.13 * st.pr; if (st.nk === undefined) { st.nk = X.nk; st.hd = X.hd; }
  const S0 = X.ns || 48, nk = BM.spr(st, 'nk', X.nk || 0, S0, S0 > 60 ? 13 : 11, dt), hd = BM.spr(st, 'hd', X.hd || 0, S0, S0 > 60 ? 13 : 11, dt), hy = BM.spr(st, 'hy', X.hy || 0, S0 > 60 ? 160 : 48, S0 > 60 ? 18 : 11, dt), n0 = b.neck0, ids = [b.neck0, b.neck1, b.head], W = Q.neckW, base = chain[n0];
  chain[n0] = () => {
    base(); const pose = (yaw, pit, a, c, e, tw) => { for (let k = 0; k < 3; k++) { r.rot(ids[k], yaw * W[k] + (k === 2 ? e : 0), pit * W[k] + (k === 2 ? c : a * 0.5), -yaw * W[k] * (k ? 0.2 : 0.3) + tw * 0.33); r.fk(ids[k]); } r.rot(b.jaw, 0, (max(-0.05, H.j) - 0.34 * st.pr) * Q.jawMax, 0); r.fk(b.jaw); };
    if (!dead) { if (abs(nk) + abs(hd) + abs(hy) > 1e-4) pose(H.y, H.p, nk, hd, hy, 0); if (A && MAN[A.k] && clear(r) < 0.05) { let a = -1.0, c = 0; for (let i = 0; i < 6; i++) { const m = (a + c) / 2; pose(H.y, H.p, nk + m * 0.6, hd + m * 0.8, hy, 0); if (clear(r) < 0.05) c = m; else a = m; } pose(H.y, H.p, nk + a * 0.6, hd + a * 0.8, hy, 0); } }
    else { const D = st.fall, t = X.dead, sd = D.side, lie = smooth(0.6, 1.4, D.ro), dw = smooth(T1 - 0.12, T1 + 0.3, t), rb = t > T1 + 0.3 ? exp(-(t - T1 - 0.3) * 6) * abs(sin((t - T1 - 0.3) * 10)) * 0.12 : 0, py = sd * (-0.12 * lie * (1 - dw) + ((G.QA === undefined ? 0.5 : G.QA) - rb) * dw), pp = lerp(-0.4 * pulse(t, 0, 0.16, 0.26, 0.6) + 0.2 * smooth(0.4, 0.85, t), lerp(0.1, G.QB === undefined ? -0.1 : G.QB, dw), lie), tw = sd * (G.QC === undefined ? 0 : G.QC) * dw, sy = -sd * 0.42 * lie, sp = lerp(-0.7, -0.1, lie), go = k => pose(H.y * (1 - lie) + lerp(sy, py, k), H.p * (1 - lie) + lerp(sp, pp, k), 0, 0.12 * lie * k, 0, tw * k);
      const HL = outer(r.def) && r.def.liHead, cl = HL ? () => lowY(r, HL) - (t > T1 ? st.um || 0 : 0) : () => clear(r); go(1); if (cl() < 0.01) { let a = 0, c = 1; for (let i = 0; i < 7; i++) { const m = (a + c) / 2; go(m); if (cl() < 0.01) c = m; else a = m; } go(a); } }
    marble(r, X, dt, b, A);
  };
  /* 死了以後尾巴根沒力，整片往下倒，貼到地上 */
  if (dead && outer(r.def) && r.def.liTail.length) { const t0 = b.tail0, c1 = chain[t0], ids = [t0, b.tail1, b.tail2], sd = st.fall.side, w = smooth(T1 - 0.35, T1 + 0.22, X.dead), t2 = X.dead - T1 - 0.22, bo = t2 > 0 ? exp(-t2 * 4) * abs(sin(t2 * 9)) * 0.14 : 0; if (w > 0) chain[t0] = () => { const go = k => ids.forEach((i, j) => { r.rot(i, sd * [0.3, 0.12, 0.1][j] * w, [-0.1, 0.1, 0.15][j] * w, -sd * k * [1, 0.3, 0.2][j]); r.fk(i); r.done[i] = 1; }); let a = 0, c = 1.0 * w; go(c); if (lowY(r, r.def.liTail) < 0.02 + (st.um || 0)) for (let i = 0; i < 7; i++) { const m = (a + c) / 2; go(m); if (lowY(r, r.def.liTail) < 0.02 + (st.um || 0)) c = m; else a = m; } else a = c; go(max(0, a - bo)); }; }
  /* 掌很大：剛離地、快落地的時候放平，中間才往下垂，爪子不會刮到地；右後腳黏著一大塊石座，幾乎一直放平 */
  if (!dead) for (const f of r.feet) { const n0 = f.cl >= 0 ? f.cl : f.ch[0], c1 = chain[n0], tp = f.ch[3], pl = f.L.n === 'RH'; chain[n0] = () => { c1(); if (pl && A && A.k === 'kick') { /* 收腿：膝蓋往前、往外彎，留在肚子外面 */ const k = smooth(0.1, 0.26, A.u) * (1 - smooth(0.46, 0.52, A.u)); if (k > 0.01) { const [a, m, h] = f.ch, H = [0, 1, 2].map(j => r.p[h * 3 + j]), E = [0, 1, 2].map(j => r.p[tp * 3 + j]), q = 0.85 * k, cy = cos(r.yaw), sy = sin(r.yaw); r.inheritRaw(a); r.ik2(a, m, h, H[0], H[1], H[2], sy - cy * q, -0.15, cy + sy * q); r.aimAt(h, tp, E[0], E[1], E[2]); r.inheritRaw(tp); } } let e = f.yw === undefined ? 0 : r.yaw - f.yw; e = atan2(sin(e), cos(e)); if (f.sw) e *= exp(-dt * 11); e = clamp(e, -0.75, 0.75); f.yw = r.yaw - e; if (!f.sw) { if (abs(e) > 1e-3) { const i = tp * 3, x = r.p[i] + sin(f.yw) * 0.83 * s, z = r.p[i + 2] + cos(f.yw) * 0.83 * s; r.aim(tp, x, r.gy(x, z) + 0.216 * s, z); } return; } /* 踩著的掌不會跟著身體轉：身體轉過去，掌還釘在原來的方向 */ const kk = pl && A && A.k === 'kick' ? smooth(0.3, 0.47, A.u) * (1 - smooth(0.62, 0.8, A.u)) : 0, hg = max(0, r.p[tp * 3 + 1] - r.gy(r.p[tp * 3], r.p[tp * 3 + 2]) - 0.36 * s), dn = min(pl ? 0.1 : 0.75, hg * (pl ? 0.15 : 0.8)) * sin(PI * f.s) + 1.15 * kk, i = tp * 3, sy = sin(f.yw), cy = cos(f.yw), l = 1; r.aim(tp, r.p[i] + sy * l * cos(dn), r.p[i + 1] - l * (sin(dn) + 0.17), r.p[i + 2] + cy * l * cos(dn)); }; }
  /* 倒下以後掌側躺在地上：掌心朝旁邊、爪子放平，不會用腳尖把整隻撐起來 */
  if (dead) for (const f of r.feet) { const n0 = f.cl >= 0 ? f.cl : f.ch[0], c1 = chain[n0], tp = f.ch[3], T = r.def.meta.tip[(f.L.hind ? 'toe' : 'grip') + f.L.n[0]], down = (f.L.n[0] === 'L') === (st.fall.side > 0); if (!T) continue; chain[n0] = () => { c1(); const w = smooth(0.3, 0.95, st.fall.ro); if (w <= 0) return; const o = r.at(tp, T, HO), i = tp * 3, dx = o.x - r.p[i], dy = o.y - r.p[i + 1], dz = o.z - r.p[i + 2], h = hyp(dx, dz) || 1, L = hyp(h, dy), e = lerp(atan2(dy, h), down ? -0.04 : -0.22, w); r.aim(tp, r.p[i] + dx / h * L * cos(e), r.p[i + 1] + L * sin(e), r.p[i + 2] + dz / h * L * cos(e)); r.done[tp] = 1; }; }
  /* 鈴鐺：掛著晃；身體歪的時候也往下垂 */
  const bl = clamp(BM.spr(st, 'bl', dead ? 0 : -X.pit * 0.6, 34, 1.6, dt), -0.9, 0.9), brl = clamp(BM.spr(st, 'brl', dead ? 0 : -X.rol * 0.7, 34, 1.6, dt), -0.8, 0.8); st.ring = abs(st.blV || 0) + abs(st.brlV || 0); if (dead) { st.blV *= exp(-dt * 1.5); st.brlV *= exp(-dt * 1.5); }
  chain[b.bell] = () => { r.rot(b.bell, 0, bl * 0.6, brl * 0.6); r.fk(b.bell); r.done[b.bell] = 1; };
  /* 胸口的炭：平常慢慢一亮一暗，吸氣、大吼時燒得很旺；死了慢慢熄掉 */
  const rate = dead ? 0.7 : A && (A.k === 'roar' || A.k === 'pounce') ? 1.5 : 0.75; st.hb = (st.hb || 0) + dt * rate; const hot = dead ? 0 : A && A.k === 'roar' ? pulse(A.u, 0.05, 0.36, 0.66, 0.95) : A && (A.k === 'spit' || A.k === 'pounce') ? 0.45 * pulse(A.t, 0.1, 0.9, 1.4, 2.4) : 0; st.hot = (st.hot || 0) + (hot - (st.hot || 0)) * (1 - exp(-dt * 7)); st.beat = 0.5 + 0.5 * sin(st.hb * 2 * PI) * 0.8 + 0.12 * sin(st.hb * 17); st.live = dead ? 1 - 0.94 * smooth(1.4, 4.4, st.deadT) : 1; st.emK = st.live * (0.62 + 0.34 * st.beat + 1.0 * st.hot); st.glK = st.live * (1 + 0.5 * st.hot); if (r.emU) r.emU.value = st.emK;
  r.sc[b.core] = 1 + 0.03 * st.beat + 0.09 * st.hot;
  for (const T2 of st.ropes) chain[T2.ids[0]] = () => { calm(T2, dt, s, r); BM.rope(r, T2, dt); };
}
/* 石珠：平常在舌頭上滾來滾去；吐出去以後嘴裡是空的，過一陣子從喉嚨滾上來一顆新的；死的時候從嘴角掉出來、在地上滾 */
const JB = [0, 3.82, 3.36], RAD = 0.34;
function marble(r, X, dt, b, A) {
  const st = r.st, m = st.mb || (st.mb = { x: 0, z: 0, vx: 0, vz: 0, a: 0, b: 0, k: 1, gone: 0 }), i = b.ball, s = r.s; if (i === undefined) return; r.inherit(i); r.done[i] = 1;
  if (st.dead) { // 掉出來
    const D = st.fall, t = st.deadT; if (m.out || (t > T1 + 0.05 && m.k > 0.5)) {
      if (!m.out) { const o = r.at('jaw', JB, BO); m.out = { x: o.x, y: o.y, z: o.z, vx: sin(r.yaw) * 2.6 + cos(r.yaw) * D.side * 0.5, vy: 0.6, vz: cos(r.yaw) * 2.6 - sin(r.yaw) * D.side * 0.5, a: 0, b: 0 }; } const q = m.out, h = min(dt, 0.05); q.vy -= 9.8 * h; q.x += q.vx * h; q.y += q.vy * h; q.z += q.vz * h; const g = r.gy(q.x, q.z) + RAD * s; if (q.y < g) { q.y = g; q.vy = abs(q.vy) > 0.7 ? -q.vy * 0.35 : 0; const f = exp(-h * 0.95); q.vx *= f; q.vz *= f; if (hyp(q.vx, q.vz) < 0.12) q.vx = q.vz = 0; }
      const c = cos(r.yaw), n = sin(r.yaw), vf = q.vx * n + q.vz * c, vl = q.vx * c - q.vz * n; q.a += vf * h / RAD; q.b -= vl * h / RAD; BM.m.eul(FT, 0, r.yaw, q.a, q.b); for (let k = 0; k < 9; k++) r.R[i * 9 + k] = FT[k]; r.p[i * 3] = q.x; r.p[i * 3 + 1] = q.y; r.p[i * 3 + 2] = q.z; r.sc[i] = 1; return;
    } }
  const ch = X.chew || 0, tx = -(X.rol || 0) * 3 + sin(st.breath * 1.3) * 0.05 + sin((A && A.t || 0) * 9) * 0.16 * ch, tz = (X.pit - X.rear) * 0.7 + cos((A && A.t || 0) * 9) * 0.1 * ch; m.vx += ((tx - m.x) * 30 - m.vx * 3 + (st.bvx || 0)) * dt; m.vz += ((tz - m.z) * 30 - m.vz * 3) * dt; st.bvx = 0; const x0 = m.x, z0 = m.z; m.x += m.vx * dt; m.z += m.vz * dt; if (abs(m.x) > 0.14) { m.x = clamp(m.x, -0.14, 0.14); m.vx *= -0.3; } if (abs(m.z) > 0.1) { m.z = clamp(m.z, -0.1, 0.1); m.vz *= -0.3; } m.a += (m.z - z0) / RAD * 1.6; m.b -= (m.x - x0) / RAD * 1.6;
  if (A && A.k === 'spit' && A.u > SPIT.a - 0.004 && !A.shot) { A.shot = 1; m.k = 0; m.gone = 8; m.fly = 1; } if (m.k < 1) { m.gone -= dt; if (m.gone <= 0) m.k = min(1, m.k + dt * 0.9); }
  const up = smooth(0, 1, m.k), bk = 1 - up, o = r.at('jaw', [JB[0] + m.x, JB[1] - 0.25 * bk + 0.02, JB[2] + m.z - 1.35 * bk], BO); r.rot(i, 0, m.a, m.b); r.p[i * 3] = o.x; r.p[i * 3 + 1] = o.y; r.p[i * 3 + 2] = o.z; r.sc[i] = max(0.001, m.k <= 0 ? 0.001 : 0.45 + 0.55 * up);
}
/* 紅綵布是布，不是棍子：甩起來很快就停、不會豎起來 */
function calm(T, dt, s, r) {
  if (!T.init) return; const P = T.P, O = T.O, k = exp(-dt * 7), e = min(1, dt * 26); for (let i = 1; i <= T.n; i++) { const q = i * 3, a = q - 3, L = T.L[i - 1] * s, dy = P[q + 1] - P[a + 1]; for (let j = 0; j < 3; j++) O[q + j] = P[q + j] - (P[q + j] - O[q + j]) * k; const lim = -0.45; if (dy > lim * L && P[q + 1] > r.gy(P[q], P[q + 2]) + 0.4) { const y = lerp(P[q + 1], P[a + 1] + lim * L, e); O[q + 1] += y - P[q + 1]; if (P[q + 1] - O[q + 1] > 0) O[q + 1] = y; P[q + 1] = y; } }
}

const leg = (n, hind) => { const s = n[0]; return hind ? { n, hind: 1, ch: ['thigh' + s, 'calf' + s, 'foot' + s, 'toe' + s] } : { n, clav: 'clav' + s, ch: ['arm' + s, 'fore' + s, 'hand' + s, 'grip' + s] }; };
const Q = {
  root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: PIV, legs: [leg('LH', 1), leg('RH', 1), leg('LF'), leg('RF')], necks: [['neck0', 'neck1', 'head', 'jaw']], neckW: [0.36, 0.34, 0.3], tail: ['tail0', 'tail1', 'tail2'],
  jawMax: 0.5, runPit: 0.02, leanK: 0.7, neckK: 46, neckD: 10, reactK: 0.3, breath: 1.4, act, extra
}, GAIT = { gait: [2.3, 5.2], hockBend: 0.75, wristBend: 1.1, settle: 0.26, maxStride: 2.4,
  walk: { f: v => 0.36 + 0.17 * v, duty: 0.67, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.46, bob: 0.05 }, trot: { f: v => 0.62 + 0.11 * v, duty: 0.52, off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, lift: 0.55, bob: 0.09 }, gallop: { f: v => 1.0 + 0.03 * v, duty: 0.34, off: { LH: 0, RH: 0.13, LF: 0.48, RF: 0.62 }, lift: 0.8, bob: 0.14, flex: 0.03 } };
Object.assign(Q, GAIT);
const ctl = BM.quad(Q), pose0 = ctl.pose;
ctl.die = function (r, v) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), vx = v && v.vx || 0, vz = v && v.vz || 0, side = vx * c - vz * s >= 0 ? 1 : -1; st.dead = true; st.deadT = 0; st.fall = { side, x: r.x, z: r.z, ro: 0, ft: r.feet.map(f => [f.x, f.z, r.gy(f.x, f.z)]) }; r.look = null; r.landed.length = 0; };
ctl.pose = function (r, dt, v) {
  const st = r.st, tn = 0.95 * min(0.8, abs(st.yr || 0)) * (1 - 0.6 * smooth(0.5, 3, st.v || 0)); Object.assign(Q, GAIT); if (tn > 0.02) Q.walk = Object.assign({}, GAIT.walk, { f: v => GAIT.walk.f(v) + tn }); /* 原地轉身時腳要換得比較勤，掌才不會被身體帶著轉 */
  if (st.dead) { st.deadT += dt; r.landed.length = 0; if (st.deadT > T1 + 6.5) r.frozen = true; r.act = { k: 'die', t: st.deadT, u: 0, dur: 9, on: 1, air: [] }; }
  const A = r.act, man = A && MAN[A.k]; if (man) { Q.walk = Q.trot = Q.gallop = STAND; Q.settle = Q.maxStride = 99; for (const f of r.feet) f.sw = false; } // 踩定：步法停下來，腳由 act 自己擺
  pose0.call(this, r, dt, v); if (man) for (const f of r.feet) f.armed = false; if (st.dead) { r.act = null; under(r); } return true;
};
/* 每根骨頭最外面的點（倒下時量離地多高用） */
const LP = {}, EAR = p => abs(p[0]) > 1.24 && p[1] > 4.45 && p[2] > 2.0; // 耳朵和旁邊那顆捲毛：側躺時稍微壓進地裡，臉頰才貼得到地
function outer(d) {
  const A = d.A; if (!A || !A.pos || !A.si) return null; let L = d.liLeg;
  if (!L) { L = d.liLeg = []; const ok = new Set(), B = {}, half = d.half; d.bones.forEach((n, i) => { if (/^(clav|arm|fore|hand|grip|thigh|calf|foot|toe|pelvis|spine|tail|neck|head|jaw)/.test(n)) ok.add(i); });
    for (let i = 0; i < A.pos.length / 4; i++) { let k = 0, ws = 0; for (let j = 0; j < 4; j++) { ws += A.sw[i * 4 + j]; if (A.sw[i * 4 + j] > A.sw[i * 4 + k]) k = j; } const j = A.si[i * 4 + k]; if (!ok.has(j)) continue; const p = [0, 1, 2].map(q => A.pos[i * 4 + q] / 32767 * half + d.c[q]), w = []; if (PROP(p)) continue; for (let q = 0; q < 4; q++) if (A.sw[i * 4 + q] > ws * 0.02) w.push([A.si[i * 4 + q], A.sw[i * 4 + q] / ws]); (B[j] || (B[j] = [])).push([p, w]); }
    for (const j in B) { const S = new Set(); for (let a = 0; a < 40; a++) { const y = 1 - (a + 0.5) / 20, h = Math.sqrt(max(0, 1 - y * y)), x = cos(a * 2.4) * h, z = sin(a * 2.4) * h; let m = -1e9, b = 0; B[j].forEach(([v], i) => { const e = v[0] * x + v[1] * y + v[2] * z; if (e > m) { m = e; b = i; } }); S.add(b); } for (const i of S) L.push(B[j][i]); } const is = re => L.filter(q => re.test(d.bones[q[1].reduce((a, b) => b[1] > a[1] ? b : a)[0]])); d.liTail = is(/^tail/); d.liHead = is(/^(neck1|head|jaw)/);d.liLeg = L = L.filter(([p]) => !EAR(p)); } return L;
}
/* 這些點最低的離地多高 */
const lowY = (r, L) => { let m = 9; for (const [p, w] of L) { let x = 0, y = 0, z = 0; for (const [b, k] of w) { const o = r.at(b, p, LP); x += o.x * k; y += o.y * k; z += o.z * k; } m = min(m, y - r.gy(x, z) + (EAR(p) ? 0.2 : 0)); } return m; };
/* 倒下時腿被壓在身體底下：整隻跟著墊高，不會插進地裡（只看最外面的點） */
function under(r) {
  const d = r.def, L = outer(d); if (!L) return;
  let m = r.st.deadT > T1 ? 9 : 0, mb = 0; /* 躺好以後懸空也往下放 */ for (const [p, w] of L) { let x = 0, y = 0, z = 0; for (const [b, k] of w) { const o = r.at(b, p, LP); x += o.x * k; y += o.y * k; z += o.z * k; } y -= r.gy(x, z) - 0.01; if (y < m) { m = y; mb = w[0][0]; } } if (m === 9) m = 0; r.st.um = m; r.st.und = [m.toFixed(2), d.bones[mb]]; if (m) { const ball = r.st.mb && r.st.mb.out ? d.bi.ball : -1; for (let i = 0; i < r.nb; i++) if (i !== ball) r.p[i * 3 + 1] -= m; }
}

/* ================= 看模型的工具用：照遊戲裡的速度演，灰塵也畫出來 ================= */
const RN = (a, b) => a + (b - a) * Math.random(), puffD = (r, x, y, z, n, v, o) => { const L = r.dmP || (r.dmP = []); for (let i = 0; i < n; i++) { const a = RN(0, 6.28), k = RN(0.35, 1) * v; L.push(Object.assign({ x: x + sin(a) * 0.3, y, z: z + cos(a) * 0.3, vx: sin(a) * k, vy: RN(0.2, 1.1), vz: cos(a) * k, s: RN(0.35, 0.6), gs: 1.3, o: 0.42, T: RN(0.7, 1.3), t: 0, c: [142, 136, 124] }, o)); } }, stepD = (r, dt) => { if (!r.dmP) return; r.dmP = r.dmP.filter(q => (q.t += dt) < q.T); for (const q of r.dmP) { const f = exp(-dt * (q.g ? 0.2 : 2.4)); q.vx *= f; q.vz *= f; q.vy = (q.g ? q.vy - q.g * dt : q.vy * f); q.x += q.vx * dt; q.y = max(0.05, q.y + q.vy * dt); q.z += q.vz * dt; } };
const chipD = (r, x, y, z, n, v) => puffD(r, x, y, z, n, v, { g: 12, vy: RN(2, 5), s: 0.09, gs: 0, o: 1, T: 1.1, c: [92, 94, 88] });
/* 大吼的塵浪現在推到離牠幾公尺（跟 WAVE 打到人的時間一樣）；0＝還沒開始或已經推完 */
const HALF = 0.42, front = t => { const u = (t / ROAR.dur - 0.405) / (0.545 - 0.405); return u < 0 || u > 1 ? 0 : 3.2 + 10 * u; };
const demo = {
  pounce: { dur: PO.dur, v: 0, person: true, setup(r, S) { S.x0 = S.x; S.z0 = S.z; r.dmP = []; S.tgt.z = max(S.tgt.z, S.z + 12.5); const d = S.tgt.z - S.z - 1.7; S.L = d; r.act.J = { x: S.x, z: S.z + d }; }, step(r, S, dt) { const A = r.act; stepD(r, dt); if (!A) { S.shades = null; return; } S.z += pv(A.t) * S.L * dt; S.shades = A.t < PO.land && A.t > PO.set - 0.1 ? (q => [{ x: S.tgt.x, z: S.tgt.z, w: 7 * (1.6 - 0.6 * q), l: 7 * (1.6 - 0.6 * q), yaw: 0, o: 0.65 * (0.15 + 0.85 * q * q) }])(sat((A.t - PO.set + 0.1) / (PO.land - PO.set + 0.1))) : null; if (S.person && A.t > 1.15 && A.t < 2.4) { S.person.x += 5.4 * dt; } if (A.t > PO.go && !S.j) { S.j = 1; puffD(r, S.x, 0.2, S.z - 2, 14, 4); } if (A.t > PO.land && !S.k) { S.k = 1; puffD(r, S.x, 0.2, S.z + 2, 44, 9, { s: 0.6, gs: 1.9 }); chipD(r, S.x, 0.2, S.z + 2.2, 26, 6); } } },
  roar: { dur: ROAR.dur, v: 0, person: true, setup(r) { r.dmP = []; }, step(r, S, dt) { stepD(r, dt); const A = r.act; if (!A || A.k !== 'roar') return; const rf = front(A.t); if (rf > 0) for (let i = 0; i < 9; i++) { const a = RN(-HALF, HALF), v = RN(6, 9), hi = Math.random(), sh = -44 + 74 * hi + RN(-14, 14), q = rf + RN(-0.7, 0.3), T = RN(0.45, 0.95); r.dmP.push({ x: S.x + sin(a) * q, y: 0.2 + 1.25 * hi * hi, z: S.z + cos(a) * q, vx: sin(a) * v, vy: RN(0.4, 1.8), vz: cos(a) * v, lx: RN(-0.5, 0.5), s: RN(0.3, 0.55), gs: RN(0.45, 0.95), o: 0.8, T, t: 0, c: [146 + sh, 141 + sh, 131 + sh] }); if (i < 3) r.dmP.push({ x: S.x + sin(a) * q, y: 0.2, z: S.z + cos(a) * q, vx: sin(a) * v * 1.5, vy: RN(2, 5), vz: cos(a) * v * 1.5, g: 12, s: RN(0.05, 0.13), gs: 0, o: 1, T: 1, t: 0, c: [84, 86, 80] }); } if (S.person && A.u > ROAR.a + 0.08) S.person.z += 5 * dt * exp(-(A.t - ROAR.dur * (ROAR.a + 0.08)) * 2.4); } },
  swipe: { dur: SWP.dur, v: 0, person: true, setup(r) { r.dmP = []; }, step(r, S, dt) { stepD(r, dt); const A = r.act; if (!A) return; for (const [i, c, k] of [[0, SWP.a, 1], [1, SWP.b, -1]]) if (A.u > c && !S['h' + i]) { S['h' + i] = 1; const w = loc(r, k * A.side * 0.35, 3.6); puffD(r, w[0], 0.15, w[1], 12, 4); chipD(r, w[0], 0.15, w[1], 9, 3.4); } } },
  spit: { dur: SPIT.dur, v: 0, person: true, setup(r, S) { r.dmP = []; S.props = []; S.tgt.z = max(S.tgt.z, 11); }, step(r, S, dt) { stepD(r, dt); const A = r.act; if (A && A.shot && !S.b) { const o = r.at('jaw', JB, {}); S.b = { x: o.x, y: o.y, z: o.z, a: 0 }; const T = 0.62, dx = S.tgt.x - o.x, dz = S.tgt.z - o.z; Object.assign(S.b, { vx: dx / T, vz: dz / T, vy: (0.34 - o.y) / T + 0.5 * 14 * T }); } const q = S.b; if (!q) return; q.vy -= 14 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < RAD) { q.y = RAD; if (!q.h) { q.h = 1; q.vy = 4.2; q.vx *= 0.42; q.vz *= 0.42; puffD(r, q.x, 0.1, q.z, 18, 5); chipD(r, q.x, 0.1, q.z, 14, 5); } else { q.vy = abs(q.vy) > 1 ? -q.vy * 0.3 : 0; const f = exp(-dt * 0.8); q.vx *= f; q.vz *= f; } } q.a += q.vz * dt / RAD; const c = cos(q.a), n = sin(q.a); S.props = [[1, 0, 0, 0, 0, c, n, 0, 0, -n, c, 0, q.x, q.y, q.z, 1]]; if (S.person && S.t > 1.2 && S.t < 2) S.person.x += 5.4 * dt; } },
  kick: { dur: KICK.dur, v: 0, setup(r) { r.dmP = []; }, step(r, S, dt) { stepD(r, dt); if (r.act && r.act.u > KICK.a && !S.k) { S.k = 1; const w = loc(r, -1.2, -4.6); puffD(r, w[0], 1.2, w[1], 12, 4); chipD(r, w[0], 1.0, w[1], 8, 3); } } },
  die: { setup(r) { r.dmP = []; }, step(r, S, dt) { stepD(r, dt); const t = r.st.deadT || 0, on = (k, T, f) => { if (t > T && !S[k]) { S[k] = 1; f(); } }, at = (n, N, v, M) => { const o = r.pt(n, {}); puffD(r, o.x, 0.25, o.z, N, v, { s: 0.6, gs: 1.7 }); chipD(r, o.x, 0.5, o.z, M, v * 0.6); }; on('d1', 0.6, () => at('spine2', 24, 5, 12)); on('d2', T1, () => { at('spine2', 34, 8, 22); at('pelvis', 26, 7, 14); }); on('d3', T1 + 0.3, () => at('head', 22, 5, 16)); on('d4', T1 + 0.42, () => at('tail2', 14, 4, 8)); on('d5', T1 + 1.1, () => at('head', 5, 1.5, 4)); } },
  shake: { dur: 2.2, v: 0, setup(r) { r.dmP = []; }, step(r, S, dt) { stepD(r, dt); if (r.act && r.act.u > 0.15 && r.act.u < 0.8) { const w = loc(r, RN(-1.2, 1.2), RN(-2, 2.5)); puffD(r, w[0], RN(3, 5), w[1], 1, 1.4, { vy: -0.4, o: 0.3 }); if (Math.random() < 0.4) chipD(r, w[0], RN(3, 4.5), w[1], 1, 1.5); } } }, stagger: { dur: 1.3, v: 0 }
};
/* 光暈（遊戲和看模型的工具共用）：胸口的炭、兩顆眼睛；看模型時再加灰塵 */
const EYE = [[0.56, 4.94, 3.56], [-0.56, 4.94, 3.56]], CORE = [0.03, 2.34, 2.02], HO2 = {};
function halos(r, L) {
  const st = r.st, b = r.def.bi, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), be = st.beat || 0, k = st.live === undefined ? 1 : st.live, hot = st.hot || 0, F = [r.R[b.spine2 * 9 + 2], r.R[b.spine2 * 9 + 5], r.R[b.spine2 * 9 + 8]], E = [r.R[b.head * 9 + 2], r.R[b.head * 9 + 5], r.R[b.head * 9 + 8]];
  if (k > 0.1) { const o = r.at('core', CORE, HO2), q = (0.13 + 0.26 * nt) * (0.75 + 0.4 * be) + 0.35 * hot; L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 0.75 * r.s, c: 0xff7a2c, o: k * q, f: F }, { k: 0, x: o.x, y: o.y, z: o.z, s: 1.9 * r.s, c: 0xff4a14, o: k * q * 0.42, f: F }); const X9 = [r.R[b.head * 9], r.R[b.head * 9 + 3], r.R[b.head * 9 + 6]]; for (const e of EYE) { const p = r.at('head', e, HO2), q = e[0] > 0 ? 0.62 : -0.62; /* 光朝眼睛自己的方向（往外斜）：鏡頭在臉的另一邊時就看不到 */ L.push({ k: 0, x: p.x, y: p.y, z: p.z, s: 0.27 * r.s, c: 0xd8902a, o: k * (0.05 + 0.4 * nt) * (1 + 0.6 * hot), f: [0, 1, 2].map(j => E[j] * 0.78 + X9[j] * q), p: 0.1 }); } }
  if (r.dmP) for (const q of r.dmP) { const u = q.t / q.T; const s = q.s + q.gs * Math.sqrt(u); if (q.g) { L.push({ k: 0, x: q.x, y: q.y, z: q.z, s, c: 0, a: q.c, o: 1, p: 0 }); continue; } L.push({ k: 1, x: q.x, y: q.y - s * 0.55, z: q.z, ux: q.lx || 0, uy: 1.7 * s, uz: 0, s, c: 0, a: q.c, o: q.o * (1 - u) * smooth(0, 0.1, u), p: 0 }); } return L;
}
const HS = (x, y) => frac(sin(x * 127.1 + y * 311.7) * 43758.5453), VN = (x, y) => { const i = floor(x), j = floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j); return lerp(lerp(HS(i, j), HS(i + 1, j), a), lerp(HS(i, j + 1), HS(i + 1, j + 1), a), b); };
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1); if (k) { /* 灰塵：邊緣一坨一坨的雲 */ const n = VN(u * 4 + 3, v * 4) * 0.5 + VN(u * 9, v * 9 + 5) * 0.3 + VN(u * 21, v * 21) * 0.2, a = sat((1.12 - m - n * 0.75) * 2.1) * (0.55 + 0.6 * n) * smooth(1, 0.8, m); return [a, a, a]; } const a = m >= 1 ? 0 : Math.pow(1 - m, 1.6); return [a, a, a]; }; haloTex.n = 96;
const EMIT = [2.1, 1.35, 0.9], GLOW = [1.5, 0.92, 0.24];
BM.reg('lion', { ctl, demo, halos, haloTex, light: [['core', 0xff7030, 4.4, 0.55, [0.03, 2.3, 2.7]], ['head', 0xffb040, 1.8, 0.16, [0, 3.2, 4.9]]] });

/* ================= 行為 ================= */
const BS = G.beasts; if (!BS || !BS.add) return; const { X, P, R, fwd, say, snd, tip1, VF, low, area, hitPlayer, dust, go } = BS.api, W = G.world, E = G.ent, FX = G.fx, O3 = {}, shake = (k, u, d) => { G.shake = max(G.shake, k * sat(1 - u.dP / d)); };
/* 聲音：喉嚨裡是石頭和爛肉，每一聲都夾著石頭磨石頭 */
const SG = () => G.undeadSnd.gen, S0 = {
  roar: () => { const { vox, hiss, clicks, mix } = SG(); return mix([vox(2.6, { f: [[0, 50], [0.1, 92], [0.5, 78], [1, 34]], F: [[[[0, 260], [0.14, 640], [0.7, 520], [1, 230]], 120, 1], [[[0, 700], [0.2, 1120], [1, 620]], 170, 0.7], [2300, 380, 0.2]], n: 1.25, r: 0.9, rf: 31, j: 0.07, e: [[0, 0], [0.06, 0.9], [0.3, 1], [0.7, 0.85], [1, 0]], d: 5, low: 1 }), 1], [hiss(2.6, { bp: 340, w: 300, e: [[0, 0], [0.1, 0.6], [0.7, 0.45], [1, 0]] }), 0.35], [clicks(2.4, 60, { lo: 300, hi: 1500, len: 0.02, at: t => t }), 0.25]); },
  growl: () => { const { vox, clicks, mix } = SG(); return mix([vox(1.5, { f: [[0, 44], [0.4, 54], [1, 36]], F: [[260, 80, 1], [560, 130, 0.5]], n: 0.9, r: 0.95, rf: 22, j: 0.08, e: [[0, 0], [0.2, 0.9], [0.6, 0.8], [1, 0]], d: 3.6, low: 1 }), 1], [clicks(1.4, 22, { lo: 240, hi: 900, len: 0.025, at: t => t }), 0.4]); },
  hurt: () => { const { vox, clicks, mix } = SG(); return mix([vox(0.8, { f: [[0, 84], [0.2, 104], [1, 46]], F: [[340, 100, 1], [820, 150, 0.6], [1900, 300, 0.2]], n: 1.1, r: 0.9, rf: 27, e: [[0, 0], [0.05, 1], [0.4, 0.7], [1, 0]], d: 4, low: 1 }), 1], [clicks(0.7, 14, { lo: 400, hi: 2200, len: 0.018, at: t => t * t }), 0.5]); },
  inhale: () => { const { hiss, vox, mix } = SG(); return mix([hiss(1.1, { bp: [[0, 240], [0.8, 900], [1, 700]], w: 380, e: [[0, 0], [0.7, 1], [1, 0]] }), 1], [vox(1.1, { f: [[0, 34], [1, 58]], F: [[300, 90, 1], [760, 160, 0.4]], n: 1.6, r: 0.9, rf: 18, e: [[0, 0], [0.8, 0.8], [1, 0]], d: 2.4, low: 1 }), 0.6]); },
  // 石頭磨石頭
  grind: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.9, { bp: [[0, 210], [0.5, 330], [1, 180]], w: 170, e: [[0, 0], [0.15, 1], [0.6, 0.7], [1, 0]] }), 1], [clicks(0.85, 34, { lo: 260, hi: 1300, len: 0.022, at: t => t }), 0.8]); },
  // 石頭砸地、裂開
  crack: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(1.2, { bp: [[0, 420], [0.1, 160], [1, 70]], w: 260, e: [[0, 1], [0.1, 0.6], [0.4, 0.2], [1, 0]] }), 1.1], [clicks(1.2, 34, { lo: 320, hi: 2600, len: 0.024, at: t => t * t * 0.9 }), 0.9]); },
  // 吐出石珠：喉嚨「啵」一聲
  spit: () => { const { vox, hiss, mix } = SG(); return mix([vox(0.5, { f: [[0, 150], [0.15, 70], [1, 40]], F: [[420, 110, 1], [980, 180, 0.5]], n: 1, r: 0.5, rf: 30, e: [[0, 0], [0.02, 1], [0.25, 0.4], [1, 0]], d: 3.4, low: 1 }), 1], [hiss(0.45, { bp: [[0, 1500], [1, 260]], w: 700, e: [[0, 1], [0.3, 0.4], [1, 0]] }), 0.55]); },
  roll: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.7, { bp: 150, w: 110, e: [[0, 0], [0.2, 1], [0.8, 0.9], [1, 0]] }), 1], [clicks(0.68, 12, { lo: 200, hi: 700, len: 0.03, at: t => t }), 0.8]); },
  bell: () => { const { vox, mix } = SG(); return mix([vox(0.9, { f: [[0, 220], [1, 218]], F: [[1180, 14, 1], [1870, 18, 0.7], [2960, 26, 0.45], [4100, 40, 0.2]], n: 1.6, r: 0.15, rf: 7, e: [[0, 1], [0.08, 0.5], [0.4, 0.14], [1, 0]], d: 1.6 }), 1]); }
};
/* 有重量的碎石 */
function bits(x, y, z, vx, vz, N, up, big) { const V = VF(); if (!V || !V.puff) return; for (let i = 0; i < (low() ? N * 0.45 : N); i++) { const s = R(0.04, 0.12) * (big || 1); V.puff('dust', { x: x + R(-0.3, 0.3), y: y + R(-0.2, 0.2), z: z + R(-0.3, 0.3), vx: vx * R(0.4, 1.2) + R(-1.3, 1.3), vy: R(0.5, 1.5) * (up || 2), vz: vz * R(0.4, 1.2) + R(-1.3, 1.3), life: R(0.7, 1.5), s0: s, s1: s, a0: 1, a1: 0.9, c0: 0x8d9088, c1: 0x62655e, grav: 14, drag: 0.3, ground: true }); } }
const smoke = (x, y, z, vx, vy, vz, T, s0, s1, a, c0, c1, dr) => { const V = VF(); if (V && V.puff) V.puff('dust', { x, y, z, vx, vy, vz, life: T, s0, s1, a0: a, a1: 0, c0: c0 || 0xa09a8c, c1: c1 || 0x7c776c, drag: dr === undefined ? 2 : dr }); };
const cue = (a, A, L) => { a.cu = a.cu || {}; for (const [q, k, n, v, r] of L) if (A.u > q && !a.cu[q + k]) { a.cu[q + k] = 1; snd('lion_' + k, n, { v, r: r * R(0.96, 1.05), must: true, far: 80 }); } };

/* 胸口炭火、眼睛的光暈（遊戲裡用疊加的光暈片；清單在前半的 halos） */
const HB = [];
function halo(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; u.hglow = [0, 1, 2, 3].map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff6a24, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); return m; }); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const m of u.hglow || []) { g.remove(m); m.material.dispose(); } u.hglow = null; }; }
/* 倒下時：胸口砸地、整隻翻倒砸地，各揚一次灰、掉一堆碎石 */
function thud(n, u) { const D = u.rig.st.fall; if (!D) return; const at = (k, w, N) => { const o = u.rig.pt(k, O3), g = X.surf(o.x, o.z); dust(o.x, o.z, 12 * w | 0, 3 * w, 0x9a948a); bits(o.x, g + 0.4, o.z, 0, 0, N, 3, 1.3); shake(0.6 * w, u, 36); }; if (D.h1 && !D.f1) { D.f1 = 1; at('spine2', 1, 16); snd('lion_crack', n, { v: 0.8, r: 0.85, must: true, far: 80 }); } if (D.h2 && !D.f2) { D.f2 = 1; at('spine2', 1.6, 26); at('pelvis', 1.2, 14); at('head', 0.8, 10); snd('lion_crack', n, { v: 1, r: 0.62, must: true, far: 100 }); Sfx.boom(Sfx.vol(n.x, n.z) * 0.45); } }
G.onTick.push(() => { for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'lion') continue; if (u.rig.st.dead) thud(n, u); if (!u.hglow) continue; const on = u.see !== false && u.dP < 110; HB.length = 0; if (on) halos(u.rig, HB); const o = u.inst.grp.position; u.hglow.forEach((m, i) => { const h = HB[i]; m.visible = !!h; if (!h) return; let hf = 1; if (h.f && G.camera) { const c = G.camera.position, x = c.x - h.x, y = c.y - h.y, z = c.z - h.z; hf = smooth(0.1, 0.8, (x * h.f[0] + y * h.f[1] + z * h.f[2]) / (hyp(x, y, z) || 1)); } m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); m.material.color.set(h.c); m.material.opacity = min(0.8, h.o * hf); }); } });

/* ---------- 飛撲 ---------- */
function plan(n, u, a, A) { // 起跳前算好落在哪裡；路上有房子就跳短一點
  const F = fwd(n), q = A.aim || (u.tgt && X.tpos(u.tgt)) || { x: n.x + F.x * 10, z: n.z + F.z * 10 }, d = clamp((q.x - n.x) * F.x + (q.z - n.z) * F.z - 2, 2.5, 14.5); let L = d; for (let k = 1; k <= d + 3; k += 0.8) if (W.hitsSolid(n.x + F.x * k, n.z + F.z * k, 1.1)) { L = max(0, k - 4.4); break; }
  while (L > 0.6 && X.blockedAt(n, u, n.x + F.x * L, n.z + F.z * L)) L -= 0.8; L = max(0, L); a.L = L; A.hk = clamp(L / 9, 0.55, 1.1); A.J = { x: n.x + F.x * L, z: n.z + F.z * L }; a.P = { x: A.J.x + F.x * 2, z: A.J.z + F.z * 2 }; BS.shade(a.P.x, a.P.z, 3.3, PO.land - A.t);
}
function pounce(n, u, a, A, dt) {
  const t = A.t, F = fwd(n); cue(a, A, [[0.03, 'growl', n, 1, 0.8], [0.13, 'grind', n, 0.8, 1.05], [0.185, 'grind', n, 0.8, 1.2]]);
  if (t < PO.set && t > 0.45 && u.dP < 60 && (a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.1; for (const i of [0, 1]) { const f = u.rig.feet[i]; smoke(f.x, X.surf(f.x, f.z) + 0.15, f.z, R(-1.2, 1.2) - F.x * 1.2, R(0.3, 0.8), R(-1.2, 1.2) - F.z * 1.2, R(0.5, 0.9), 0.25, 1, 0.35); } }
  if (!a.P && t > PO.dur * 0.2) plan(n, u, a, A); if (!a.P) return 0;
  if (t > PO.go && !a.up) { a.up = 1; BS.stats.pounce = (BS.stats.pounce || 0) + 1; snd('lion_roar', n, { v: 0.85, r: 1.35, must: true, far: 90 }); for (const i of [0, 1]) { const f = u.rig.feet[i]; dust(f.x, f.z, 8, 3.5); bits(f.x, X.surf(f.x, f.z) + 0.2, f.z, -F.x * 3, -F.z * 3, 8, 2.6); } shake(0.3, u, 30); }
  const v = pv(t) * a.L; if (v > 0.02) { n.x += F.x * v * dt; n.z += F.z * v * dt; } return 0;
}
function landed(n, u, a) { if (!a.P) return; const F = fwd(n), p = P(); u.carT = G.t + 1; BS.smash(n, a.P.x, a.P.z, 3.5, 1.7, '被石獅撲下來的震波震飛了！', { snd: ['lion_crack', 0.75, 1] }); dust(a.P.x, a.P.z, 24, 7, 0x9a948a); bits(a.P.x, X.surf(a.P.x, a.P.z) + 0.3, a.P.z, 0, 0, 22, 4, 1.4); const V = VF(); if (V && V.decal) V.decal('ring', a.P.x, 0, a.P.z, { size: 1.6, grow: 5, ringT: 0.5, alpha: 0.6 }); shake(1, u, 42); X.NOI(n.x, n.z, 60); void F; void p; }

/* ---------- 大吼：一圈一圈往前推出去，跑到牠側面就沒事 ---------- */
const WAVE = [[0.42, 0, 6], [0.475, 6, 9.5], [0.53, 9.5, 13]];
function wave(i) { return (n, u, a) => { const F = fwd(n), [, r0, r1] = WAVE[i], hit = a.hit || (a.hit = []), once = o => { if (hit.includes(o)) return false; hit.push(o); return true; }, dir = o => { const x = o.x - n.x, z = o.z - n.z, l = hyp(x, z) || 1; return [x / l, z / l, l]; }, k = 1 - i * 0.2;
  area(n, n.x, n.z, r1, o => { const [x, z, l] = dir(o); if (l < r0 - 1 || !once(o)) return; X.fling(o, x, z, R(8, 11) * k, R(3, 5), R(30, 46) * k, n); if (o.hp <= 0) BS.stats.kills++; }, () => { const p = P(), q = p.veh || p, [x, z, l] = dir(q); if (l < r0 - 1.5 || !once('player')) return; hitPlayer(n, 21 * k, x, z, 9 * k, '被石獅的吼聲震飛了！'); }, v => { const [x, z, l] = dir(v); if (l < r0 - 1.5 || v.driver === 'player' || !once(v)) return; X.shoveCar(v, x, z, (v.spec.big ? 3 : 7) * k, 60 * k); }, { x: F.x, z: F.z, k: cos(HALF), h: 6 });
}; }
function roar(n, u, a, A, dt) {
  cue(a, A, [[0.06, 'grind', n, 0.7, 0.9], [0.1, 'inhale', n, 1, 0.95], [ROAR.a - 0.012, 'roar', n, 1, 0.92]]); if (A.u > ROAR.a && !a.no) { a.no = 1; X.NOI(n.x, n.z, 70); BS.stats.roar = (BS.stats.roar || 0) + 1; }
  if (u.dP > 80) return 0; const F = fwd(n), o = u.rig.at('jaw', [0, 3.9, 3.9], O3);
  if (A.u > 0.12 && A.u < ROAR.a - 0.05) { if ((a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.05; const c = R(-0.7, 0.7), d = R(3, 6), x = n.x + sin(n.yaw + c) * (d + 3), z = n.z + cos(n.yaw + c) * (d + 3); smoke(x, X.surf(x, z) + R(0.2, 2), z, (o.x - x) * 1.1, (o.y - 1.5) * 0.6, (o.z - z) * 1.1, 0.7, 0.4, 0.15, 0.3, 0, 0, 0.3); } return 0; } // 吸氣：地上的灰往嘴裡捲
  if (A.u > ROAR.a && A.u < ROAR.b) { shake(0.42, u, 34); if ((a.dT = (a.dT || 0) - dt) <= 0) { a.dT = low() ? 0.09 : 0.045; const g = X.surf(n.x, n.z); /* 一道扇形的塵浪往外推：前緣又高又濃，夾著碎石，後面先散掉 */ const rf = front(A.t); if (rf > 0) { for (let i = 0; i < (low() ? 5 : 13); i++) { const c = R(-HALF, HALF), sx = sin(n.yaw + c), sz = cos(n.yaw + c), v = R(6, 9), q = rf + R(-0.6, 0.3), hi = Math.random(), x = n.x + sx * q, z = n.z + sz * q, dk = hi < 0.5; smoke(x, X.surf(x, z) + 0.25 + 1.1 * hi * hi, z, sx * v, R(0.4, 1.8), sz * v, R(0.7, 1.2), R(0.4, 0.75), R(1.3, 2.1), 0.62, dk ? 0x7d776b : 0xb0a999, dk ? 0x605b52 : 0x8a8477, 2.2); } const c = R(-HALF, HALF), sx = sin(n.yaw + c), sz = cos(n.yaw + c); bits(n.x + sx * rf, g + 0.2, n.z + sz * rf, sx * 11, sz * 11, 4, 2.4, 1.2); } smoke(o.x + F.x, o.y, o.z + F.z, F.x * 13 + R(-3, 3), R(-3, 1), F.z * 13 + R(-3, 3), 0.55, 0.3, 1.5, 0.22, 0xd8d4c8, 0xb0aca0, 1.4); } }
  return 0;
}
/* ---------- 前掌左右拍 ---------- */
const slap = k => (n, u, a, A) => { const F = fwd(n), sg = A.side * k, lx = cos(n.yaw) * sg, lz = -sin(n.yaw) * sg, x = n.x + F.x * 3.6 + lx * 0.25, z = n.z + F.z * 3.6 + lz * 0.25, hx = F.x * 0.55 - lx * 0.85, hz = F.z * 0.55 - lz * 0.85; u.carT = G.t + 1; Sfx.swing(); snd('lion_crack', n, { v: 0.85, r: 1.15, must: true, far: 70 }); shake(0.55, u, 26); dust(x, z, 12, 4, 0x9a948a); bits(x, X.surf(x, z) + 0.2, z, hx * 5, hz * 5, 12, 2.6, 1.1);
  area(n, x, z, 2.05, o => { X.fling(o, hx, hz, R(8, 11), R(4, 7), R(70, 110), n); if (o.hp <= 0) BS.stats.kills++; }, () => hitPlayer(n, 24, hx, hz, 7, '被石獅的前掌拍飛了！'), v => { X.shoveCar(v, hx, hz, v.spec.big ? 4 : 9, 150); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', low() ? 6 : 14, 6); }); };
/* ---------- 石珠：吐出去砸、落地彈一下、再往前滾 ---------- */
const RL = []; let QA = null;
function shoot(n, u, a, A) {
  const o = u.rig.at('jaw', JB, {}), F = fwd(n), q = A.aim || (u.tgt && X.tpos(u.tgt)) || { x: n.x + F.x * 14, z: n.z + F.z * 14 }, d = hyp(q.x - o.x, q.z - o.z), k = min(1, 26 / (d || 1)), to = { x: o.x + (q.x - o.x) * k, z: o.z + (q.z - o.z) * k }, obj = BM.prop(u.rig.def, { emK: 1 }); if (obj) obj.scale.setScalar(u.rig.s); snd('lion_spit', n, { v: 1, must: true, far: 80 }); BS.stats.spit = (BS.stats.spit || 0) + 1;
  for (let i = 0; i < (low() ? 4 : 10); i++) smoke(o.x, o.y, o.z, F.x * R(3, 9) + R(-1, 1), R(-0.5, 1.5), F.z * R(3, 9) + R(-1, 1), R(0.4, 0.8), 0.15, R(0.6, 1.1), 0.4, 0xc8c2b4, 0x8c867a, 2.4);
  const s = BS.toss(n, { obj, x: o.x, y: o.y, z: o.z, to, v: 21, g: 14, r: 0.6, rest: RAD, spin: [9, 0, 0], rad: 2.4, pw: 0, dmg: 27, stay: 0, trail(s, dt) { if ((s.tT = (s.tT || 0) - dt) <= 0) { s.tT = 0.04; smoke(s.x, s.y, s.z, R(-0.4, 0.4), R(-0.2, 0.3), R(-0.4, 0.4), 0.5, 0.22, 0.5, 0.25); } }, hit(s, k, x, y, z, who) {
    const l = hyp(s.vx, s.vz) || 1, ux = s.vx / l, uz = s.vz / l, hit = []; if (k === 'player') { hit.push('player'); hitPlayer(n, 27, ux, uz, 7, '被石獅吐出來的石珠砸中了！'); } else if (k === 'npc') { hit.push(who); X.fling(who, ux, uz, 7, 4, 85, n); } else if (k === 'car') { hit.push(who); X.shoveCar(who, ux, uz, 6, 170); Sfx.crash(Sfx.vol(who.x, who.z)); FX.part(x, 1, z, 'spark', 12, 6); }
    snd('lion_crack', n, { v: 0.9, r: 1.3, must: true, far: 80 }); const g = X.surf(x, z); dust(x, z, 14, 4, 0x9a948a); bits(x, g + 0.2, z, ux * 3, uz * 3, 14, 3); if (k === 'ground') { const V = VF(); if (V && V.decal) V.decal('ring', x, 0, z, { size: 0.8, grow: 2.6, ringT: 0.35, alpha: 0.55 }); area(n, x, z, 1.9, o => { if (hit.includes(o)) return; hit.push(o); X.fling(o, ux, uz, 6, 5, 60, n); }, () => { hit.push('player'); hitPlayer(n, 22, ux, uz, 6, '被石獅吐出來的石珠砸中了！'); }, null); }
    const w = k === 'wall', ob = s.obj; if (ob) { s.obj = null; RL.push({ n, o: ob, x: x - (w ? ux * 0.4 : 0), y: max(y, g + RAD), z: z - (w ? uz * 0.4 : 0), vx: ux * (w ? -3.5 : 9.5), vz: uz * (w ? -3.5 : 9.5), vy: w ? 0 : k === 'ground' ? 4.6 : 2, t: 0, end: 0, sT: 0, hit }); } return true; } }); return s;
}
function rollFree(q) { G.scene.remove(q.o); if (q.o.userData.free) q.o.userData.free(); }
G.onTick.push(dt => { for (let i = RL.length - 1; i >= 0; i--) { const q = RL[i], p = P(), h = min(dt, 0.05); q.t += h; if (q.end) { q.end -= h; if (q.end < 1.5) q.o.traverse(m => { const k = m.material && m.material.userData && m.material.userData.u; if (k && k.uGone) k.uGone.value = sat(1 - q.end / 1.5); }); if (q.end <= 0) { rollFree(q); RL.splice(i, 1); } continue; }
  q.vy -= 14 * h; const c = { x: q.x + q.vx * h, z: q.z + q.vz * h }, tx = c.x, tz = c.z; W.collide(c, RAD); const bx = c.x - tx, bz = c.z - tz, bl = hyp(bx, bz); if (bl > 1e-4) { const nx = bx / bl, nz = bz / bl, vn = q.vx * nx + q.vz * nz; if (vn < 0) { q.vx -= 1.45 * vn * nx; q.vz -= 1.45 * vn * nz; if (vn < -2.5) { snd('lion_crack', q.n, { v: 0.5, r: 1.6, far: 50 }); bits(q.x, q.y, q.z, nx * 2, nz * 2, 6); } } } q.x = c.x; q.z = c.z; q.y += q.vy * h; const g = X.surf(q.x, q.z) + RAD, v = hyp(q.vx, q.vz), gd = q.y <= g; if (gd) { q.y = g; if (q.vy < -2.4) { dust(q.x, q.z, 5, 2); snd('lion_crack', q.n, { v: 0.45, r: 1.5, far: 45 }); } q.vy = q.vy < -1.6 ? -q.vy * 0.32 : 0; const f = max(0, 1 - (0.35 + 1.4 / max(0.4, v)) * h); q.vx *= f; q.vz *= f; }
  q.o.position.set(q.x, q.y, q.z); if (v > 0.01 && THREE.Quaternion) { QA = QA || { q: new THREE.Quaternion(), v: new THREE.Vector3() }; QA.v.set(q.vz / v, 0, -q.vx / v); QA.q.setFromAxisAngle(QA.v, v * h / RAD); q.o.quaternion.premultiply(QA.q); }
  if (gd && v > 2.2 && (q.sT -= h) <= 0) { q.sT = 0.4; snd('lion_roll', q.n, { v: min(0.7, v / 11), r: 0.8 + v * 0.04, far: 40 }); smoke(q.x, g - 0.2, q.z, 0, 0.3, 0, 0.6, 0.15, 0.6, 0.3); }
  if (v > 2.6) { const ux = q.vx / v, uz = q.vz / v; if (!q.hit.includes('player') && !p.dead && !p.room && abs(p.y - (g - RAD)) < 0.75 && hyp(p.x - q.x, p.z - q.z) < RAD + (p.veh ? 1.3 : 0.42)) { q.hit.push('player'); hitPlayer(q.n, 19, ux, uz, 5, '被滾過來的石珠撞倒了！'); q.vx *= 0.55; q.vz *= 0.55; } X.near(q.x, q.z, RAD + 0.45, o => { if (o.und || q.hit.includes(o) || !X.canHurt(o)) return; q.hit.push(o); X.fling(o, ux, uz, 5, 3, 50, q.n); }); }
  if (v < 0.25 && gd || q.t > 9) { q.vx = q.vz = 0; q.end = 5; } } });

BS.add({
  id: 'lion', name: '屍化石獅', cls: 'giant', hp: 6800, rad: 1.7, run: 3.0, walk: 1.5, turn: 0.7, scare: 60, drop: [2800, 5400], dropR: 5.5, hold: 4.9, rd: 110, stag: 460, stagCd: 8, stagD: 1.3, fall: [4, 3.5], poolT: 2.4, body: [[2.0, 1.5], [-2.2, 1.4]],
  warn: ['石獅活過來了', '牠蹲低、屁股左右扭就是要撲過來：離開地上的影子。胸口石頭破掉、發紅光的地方是弱點'], emit: EMIT, glow: GLOW, onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; halo(u); },
  s: { hurt: ['lion_hurt', 1, 0.8], die: ['lion_roar', 0.72, 1], warn: ['lion_roar', 1, 0.5], groan: [['lion_growl', 1], ['lion_growl', 0.85], ['lion_grind', 0.9]] }, snd: S0,
  step: (t => function (n, u, s, d, q) { t(n, u, s, d, q); if (d < 45 && Math.random() < 0.6) snd('lion_bell', n, { v: 0.22, r: R(0.94, 1.08), far: 45 }); })(BS.thump(1.05, { snd: ['lion_grind', 1.1, 0.16], f: 200 })),
  pm: { head: 1.0, torso: 0.65, weak: 2.6, armL: 0.55, armR: 0.55, legL: 0.55, legR: 0.55 },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) { if (part === 'weak') { BS.gush(n, x, y, z, dx, dz, min(90, dmg * 1.4)); FX.part(x, y, z, 'spark', low() ? 2 : 5, 3); return; } BS.hitStone(n, x, y, z, dx, dz, 0xa4a79e, 0x74776f); bits(x, y, z, -dx * 2.5, -dz * 2.5, dmg > 60 ? 7 : 3, 1.4, 0.8); if (Math.random() < 0.3) BS.gush(n, x, y, z, dx, dz, min(20, dmg * 0.25)); /* 石縫裡的肉滲一點血 */ },
  noHole: (n, u, part) => part !== 'weak',
  attacks: [
    { k: 'pounce', dur: PO.dur, min: 7, max: 17, face: 0.5, cd: [1.4, 2.6], own: [6, 9], first: [1, 3], w: 4, los: true, lock: 0.2, turn: [0.2, 1.3], tick: pounce, tip: '石獅壓低身體，要撲過來了——離開地上的影子！', hits: [[PO.land / PO.dur, landed]] },
    { k: 'roar', dur: ROAR.dur, min: 3, max: 11.5, face: 0.6, cd: [1.4, 2.6], own: [9, 13], first: [3, 6], w: 2.4, lock: 0.15, turn: [0.15, 1.5], tick: roar, tip: '石獅在吸氣，胸口露出來了——打牠胸口，再跑到牠側面躲開吼聲！', hits: WAVE.map((q, i) => [q[0], wave(i)]) },
    { k: 'swipe', dur: SWP.dur, min: 0, max: 5.9, face: 0.9, cd: [1.2, 2.4], own: [2.6, 4.4], w: 3, lock: 0.16, turn: [0.15, 1.1], tick(n, u, a, A) { cue(a, A, [[0.03, 'growl', n, 0.9, 1.1], [0.42, 'grind', n, 0.6, 1.1]]); return 0; }, hits: [[SWP.a, slap(1)], [SWP.b, slap(-1)]] },
    { k: 'spit', dur: SPIT.dur, min: 8, max: 26, face: 0.7, cd: [1.4, 2.6], own: [9, 12], first: [2, 5], w: 2.4, los: true, lock: 0.38, turn: [0.38, 1.1], when: (n, u) => { const m = u.rig.st.mb; return !m || m.k >= 1; }, tip: '石獅要把嘴裡的石珠吐出來——往旁邊跑，石珠落地還會往前滾！', tick(n, u, a, A) { cue(a, A, [[0.02, 'roll', n, 0.8, 1.2], [0.12, 'roll', n, 0.8, 1.35], [0.2, 'inhale', n, 0.8, 1.2]]); return 0; }, hits: [[SPIT.a, shoot]] },
    { k: 'kick', shot: ['215,8', '-0.8,-5.4'], dur: KICK.dur, min: 1.5, max: 6.6, face: 3.2, cd: [1.2, 2.2], own: [3, 5], w: 4, lock: 0.24, turn: [0, 0], when: (n, u, o) => abs(U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z))) > 1.9, tip: '別站在石獅正後方，牠會用黏著石座的後腳往後踢！', tick(n, u, a, A, dt) { if (A.u < 0.24 && A.aim) { const q = U.angDiff(n.yaw, atan2(n.x - A.aim.x, n.z - A.aim.z) + 0.15); n.yaw += clamp(q, -0.9 * dt, 0.9 * dt); } /* 屁股挪過去對準後面的人 */ cue(a, A, [[0.05, 'growl', n, 0.9, 1.2], [0.3, 'grind', n, 0.8, 0.8]]); return 0; },
      hits: [[KICK.a, (n, u) => { const F = fwd(n), rx = -cos(n.yaw), rz = sin(n.yaw), x = n.x - F.x * 4.5 + rx * 0.7, z = n.z - F.z * 4.5 + rz * 0.7; u.carT = G.t + 1; Sfx.swing(); snd('lion_crack', n, { v: 0.9, r: 0.9, must: true, far: 70 }); shake(0.45, u, 26); bits(x, X.surf(x, z) + 1.1, z, -F.x * 5, -F.z * 5, 12, 2); smoke(x, X.surf(x, z) + 1, z, -F.x * 3, 0.5, -F.z * 3, 0.8, 0.5, 1.8, 0.4); area(n, x, z, 2.5, o => { X.fling(o, -F.x, -F.z, R(9, 12), R(4, 7), R(80, 120), n); if (o.hp <= 0) BS.stats.kills++; }, () => hitPlayer(n, 27, -F.x, -F.z, 9, '被石獅後腳上的石座踢飛了！'), v => { X.shoveCar(v, -F.x, -F.z, v.spec.big ? 5 : 11, 170); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', low() ? 6 : 14, 6); }); }]] }
  ],
  test(n, u, k) { if (k === 'kick') { n.yaw += PI; u.rig.yaw = n.yaw; u.cd = 0; u.tgt = 'player'; u.senseT = 0.5; for (const f of u.rig.feet) { const w = loc(u.rig, f.home[0], f.home[1]); f.x = w[0]; f.z = w[1]; f.yw = n.yaw; } } }, // 自動檢查用：後踢時人要在後面（一瞬間轉過去，腳也跟著擺好）
  each(n, u) { // 看到人先甩身抖灰、低吼一聲，之後隔很久才再來一次
    if (u.yell === undefined) u.yell = G.t + R(0.4, 1.5); const t = u.tgt; if (u.only || !t || u.atk || u.stunT > 0 || u.yell > G.t || !X.canHurt(t)) return; const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (d < 9 || d > 55) return; u.yell = G.t + R(26, 45); go(n, u, 'shake', 2.2); snd('lion_grind', n, { v: 1, r: 0.8, must: true, far: 80 }); snd('lion_growl', n, { v: 1, must: true, far: 90 }); snd('lion_bell', n, { v: 0.6, r: 0.96, must: true, far: 60 });
  },
  fx(n, u, dt, q, V) { // 胸口的火星、香灰煙、關節掉灰；甩身時灰塵四散
    const r = u.rig, A = r.act; if (u.dP > 55) return; const hot = r.st.hot || 0;
    if (Math.random() < dt * (2.2 + 16 * hot) * q) { const o = r.at('core', [R(-0.25, 0.25), R(2.2, 2.6), 2.0], O3), F = fwd(n); V.puff('dust', { x: o.x, y: o.y, z: o.z, vx: F.x * R(0.2, 1) + R(-0.4, 0.4), vy: R(0.5, 1.7), vz: F.z * R(0.2, 1) + R(-0.4, 0.4), life: R(0.6, 1.3), s0: 0.035, s1: 0.015, a0: 1, a1: 0.5, c0: 0xffa040, c1: 0xc83a10, drag: 0.8, unlit: true }); }
    if (Math.random() < dt * 1.5 * q) { const o = r.at('core', [R(-0.2, 0.2), 2.75, 1.95], O3); smoke(o.x, o.y, o.z, R(-0.15, 0.15), R(0.5, 0.9), R(-0.15, 0.15), R(1.4, 2.2), 0.08, 0.6, 0.2, 0xb8b4ac, 0x98948c, 0.4); }
    if (Math.random() < dt * (r.st.v > 0.4 || A ? 3 : 0.5) * q) { const b = ['armL', 'armR', 'thighL', 'thighR', 'neck0'][Math.random() * 5 | 0], o = r.pt(b, O3); smoke(o.x + R(-0.7, 0.7), o.y - 0.3, o.z + R(-0.5, 0.5), 0, -0.6, 0, R(0.7, 1.2), 0.1, 0.45, 0.3, 0, 0, 0.6); }
    if (A && A.k === 'shake' && A.u > 0.12 && A.u < 0.8 && Math.random() < dt * 60 * q) { const b = ['neck1', 'spine1', 'spine2', 'pelvis', 'head'][Math.random() * 5 | 0], o = r.pt(b, O3), a = R(0, 6.28); smoke(o.x + cos(a) * 1.3, o.y + R(-0.3, 1), o.z + sin(a) * 1.3, cos(a) * 2, R(0, 0.8), sin(a) * 2, R(0.8, 1.4), 0.25, 1.2, 0.35); if (Math.random() < 0.3) bits(o.x + cos(a) * 1.3, o.y, o.z + sin(a) * 1.3, cos(a) * 2, sin(a) * 2, 1, 1); }
  }
});
const c0 = BS.clearFx; BS.clearFx = function () { for (const q of RL) rollFree(q); RL.length = 0; return c0.apply(this, arguments); }; BS.lionX = { RL };
})();
