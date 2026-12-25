'use strict';
/* 枯角巨鹿（stag）：連角大約 10 公尺高的屍鹿，腿又長又瘦，胸口的肋骨裡燒著青白色的鬼火。雕塑在 tools/undead/giants/stag.js。
   前半是動作（看模型的工具也會載入），後半是行為。
   招式：低頭用角橫掃、刨地之後低頭衝刺、甩頭放出三顆慢慢追人的鬼火（打得掉）、前腳踏地讓一排尖樹根從地底刺到面前。
   弱點：肋骨裡的鬼火。打在角上只掉木屑。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.quad || !BM.topple) return;
const { smooth, lerp, sat, clamp } = BM.u, sin = Math.sin, cos = Math.cos, exp = Math.exp, abs = Math.abs, max = Math.max, min = Math.min, floor = Math.floor, hyp = Math.hypot, PI = Math.PI, atan2 = Math.atan2;
const WIND = 1.6, VMAX = 13, LEN = 24, PIV = [0, 4.92, -1.62], FH = 0.56; // 刨地幾秒、衝多快、衝多遠、身體繞哪裡轉（後腿的髖部）、蹄關節離地多高
const pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u));
/* 地面上的一點（左 x、離地 h、前 z，不管身體怎麼歪）→ 換回站好時的座標，給 X.legs 用 */
const FT = new Float64Array(9), ground = (r, X, x, h, z) => { const s = r.s, L = X.lift - X.crouch * s; BM.m.eul(FT, 0, 0, X.pit - X.rear, X.rol); const a = x - PIV[0], b = h - PIV[1] - L / s, c = z - PIV[2] - X.fwd; return [FT[0] * a + FT[3] * b + FT[6] * c + PIV[0], FT[1] * a + FT[4] * b + FT[7] * c + PIV[1], FT[2] * a + FT[5] * b + FT[8] * c + PIV[2]]; };

/* 關鍵格：K＝[[時間, 值, 值…], …]，中間平滑接過去（不會過頭） */
function kf(K, t, o) { o = o || []; const n = K.length; if (t <= K[0][0]) { for (let j = 1; j < K[0].length; j++) o[j - 1] = K[0][j]; return o; } if (t >= K[n - 1][0]) { for (let j = 1; j < K[0].length; j++) o[j - 1] = K[n - 1][j]; return o; }
  let i = 0; while (K[i + 1][0] < t) i++; const A = K[i], B = K[i + 1], h = B[0] - A[0], u = (t - A[0]) / h, m = (k, j) => { if (k <= 0 || k >= n - 1) return 0; const a = K[k - 1], b = K[k], c = K[k + 1], d0 = (b[j] - a[j]) / (b[0] - a[0]), d1 = (c[j] - b[j]) / (c[0] - b[0]); return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1); };
  for (let j = 1; j < A.length; j++) o[j - 1] = A[j] * (1 + 2 * u) * (1 - u) * (1 - u) + m(i, j) * h * u * (1 - u) * (1 - u) + B[j] * u * u * (3 - 2 * u) + m(i + 1, j) * h * u * u * (u - 1); return o; }
/* 掛在角上的東西：比較重、甩起來會被空氣拖慢，而且只能掛在綁的地方下面（不會飄到樹枝上面） */
const HANG = { lan: [2.6, 3.4, 0.55, 0.27], roo: [2.3, 3.6, 0.45], rib: [2, 4.6, 0.32], chi: [2.6, 3.2, 0.5, 0.1] };
function hang(r, T, dt) {
  const q = HANG[T.nm.slice(0, 3)]; if (T.init && q) { T.g = q[0]; if (q[3]) T.r = q[3]; const P = T.P, O = T.O, s = r.s, k = exp(-dt * q[1]), c = q[2], h = Math.sqrt(1 - c * c), V = T.av || (T.av = [0, 0, 0, P[0], P[1], P[2]]); for (let j = 0; j < 3; j++) { const v = (P[j] - V[j + 3]) * (j === 1 ? 1 : 0.86); V[j] = abs(v) > 1 ? 0 : v; V[j + 3] = P[j]; } // 綁的地方走多快：阻力是相對它算的，頭往下掉時東西跟著一起掉
    for (let i = 1; i <= T.n; i++) { const a = i * 3, b = a - 3, L = T.L[i - 1] * s, dy = P[a + 1] - P[b + 1], hi = P[a + 1] > r.gy(P[a], P[a + 2]) + 0.7, kk = hi && P[a + 1] - O[a + 1] - V[1] > 0 ? k * exp(-dt * 20 * sat((dy / L + 0.85) / 0.35)) : k; for (let j = 0; j < 3; j++) O[a + j] = P[a + j] - V[j] - (P[a + j] - O[a + j] - V[j]) * kk; if (!hi) continue; /* 盪得越高越快停 */ if (dy <= -c * L) continue; const dx = P[a] - P[b], dz = P[a + 2] - P[b + 2], l = hyp(dx, dz) || 1, e = min(1, dt * 22), nx = lerp(P[a], P[b] + dx / l * L * h, e), ny = lerp(P[a + 1], P[b + 1] - c * L, e), nz = lerp(P[a + 2], P[b + 2] + dz / l * L * h, e); O[a] = nx - V[0]; O[a + 1] = ny - V[1]; O[a + 2] = nz - V[2]; P[a] = nx; P[a + 1] = ny; P[a + 2] = nz; } }
  BM.rope(r, T, dt);
}

/* ================= 出招的姿勢 ================= */
const Q = {
  gait: [3.2, 7], walk: { f: v => 0.4 + 0.19 * v, duty: 0.66, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.52, bob: 0.05 }, trot: { f: v => 0.7 + 0.085 * v, duty: 0.5, off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, lift: 0.75, bob: 0.1 }, gallop: { f: v => 1.06 + 0.05 * v, duty: 0.3, off: { LH: 0, RH: 0.12, LF: 0.5, RF: 0.63 }, lift: 1.05, bob: 0.2, flex: 0.06 },
  hockBend: 0.62, wristBend: 0.85, jawMax: 0.5, maxStride: 3.1, settle: 0.45, runPit: 0.03, leanK: 0.7, neckK: 26, neckD: 8, reactK: 0.35, breath: 1.3
};
const KO = [], SW = [[0, 0, 0], [0.09, 0, -0.3], [0.32, 0.8, 0.5], [0.385, 0.86, 0.72], [0.44, 0.6, 1.25], [0.49, 0.05, 1.5], [0.56, -0.8, 1.42], [0.66, -0.95, 1.15], [0.86, -0.25, 0.45], [1, 0, 0]], // 橫掃：頭先往外、往上拉開，再從外面往前低低掃過去 [進度, 左右, 低頭]
  WY = [[0, 0, 0], [0.09, 0, 0.32], [0.3, -0.3, -0.55], [0.35, -0.72, -0.5], [0.415, 0.72, 0.42], [0.455, 0.62, -0.22], [0.505, -0.72, 0.42], [0.55, -0.45, -0.38], [0.605, 0.12, 0.78], [0.7, 0.05, 0.72], [0.93, 0, 0.08], [1, 0, 0]], // 甩出鬼火：吸氣後仰 → 左甩、右甩、往下甩 → 低頭喘
  WB = [[0, 0, 0, 0, 0], [0.1, 0.02, 0.3, 0.1, 0.4], [0.3, 0.2, 0.62, -0.42, 1.5], [0.36, 0.17, 0.55, -0.35, 1.7], [0.42, -0.03, 0.42, 0.22, 1.2], [0.46, 0.06, 0.4, 0.02, 1.4], [0.51, -0.03, 0.42, 0.24, 1.1], [0.555, 0.08, 0.42, -0.04, 1.3], [0.61, -0.07, 0.55, 0.32, 0.9], [0.72, -0.04, 0.4, 0.2, 0.35], [0.95, 0, 0, 0, 0], [1, 0, 0, 0, 0]]; // 身體跟著甩 [進度, 後仰, 蹲低, 往前, 胸口的火]
function act(r, A, X) {
  const u = A.u, t = A.t, sd = A.side || 1;
  if (A.k === 'sweep') { // 前腳張開、低頭到地面，角先甩到一邊，再整排掃過去
    const k = pulse(u, 0.02, 0.33, 0.67, 0.96), q = smooth(0.4, 0.58, u), w = pulse(u, 0.06, 0.32, 0.4, 0.48), on = smooth(0, 0.03, u) * (1 - smooth(0.97, 1, u));
    X.pit += 0.4 * k; X.crouch += 0.5 * k; X.fwd += -0.3 * w + 0.5 * pulse(u, 0.4, 0.52, 0.62, 0.92); X.spineYaw += sd * (0.2 * w - 0.26 * q * k); X.rol += sd * (0.05 * w - 0.07 * q * k); X.tailP = -0.4 * k;
    X.headP = [[sd * kf(SW, u, KO)[0], KO[1], 1]]; X.jaw = [0.15 + 0.7 * pulse(u, 0.36, 0.44, 0.6, 0.8)]; X.nk = lerp(26, 95, smooth(0.34, 0.42, u)); X.nd = lerp(8, 15, smooth(0.34, 0.42, u)); X.flare = 0.5 * k;
    X.legs = {}; for (const e of [1, -1]) { const s = pulse(u, e > 0 ? 0.04 : 0.1, e > 0 ? 0.2 : 0.27, e > 0 ? 0.74 : 0.8, e > 0 ? 0.88 : 0.95); X.legs[e > 0 ? 'LF' : 'RF'] = [...ground(r, X, e * (0.35 + 0.5 * s), FH + 0.42 * sin(PI * s), 0.8 + 0.62 * s), 0, on]; }
  } else if (A.k === 'charge') { // 壓低頭刨地 → 狂奔 → 煞車
    const w = pulse(t, 0, 0.5, WIND - 0.1, WIND + 0.3), run = smooth(WIND - 0.15, WIND + 0.45, t), b = A.run === undefined ? 0 : pulse(t, A.run, A.run + 0.24, A.run + 0.78, A.run + 1.25), go = run * (A.run === undefined ? 1 : 1 - smooth(A.run + 0.15, A.run + 0.85, t));
    X.crouch += 0.34 * w + 0.5 * go + 0.95 * b; X.fwd += -0.42 * w + 0.3 * pulse(t, WIND - 0.1, WIND + 0.15, WIND + 0.4, WIND + 0.9) - 0.62 * b; X.pit += 0.12 * w + 0.13 * go; X.rear += 0.2 * b; if (A.run !== undefined && t < A.run + 1.05) X.brake = t - A.run; X.tailP = -0.6 * max(w, go); X.flare = max(w, go);
    const c = (t - 0.26) / 0.52, q = c - floor(c), on = c > 0 ? pulse(t, 0.26, 0.4, WIND - 0.18, WIND + 0.02) : 0, nod = sin(q * PI * 2) * on; X.rol -= sd * 0.035 * on; X.spineYaw += sd * 0.06 * nod;
    if (on > 0) { const z = q < 0.5 ? lerp(0.1, 1.95, smooth(0, 0.5, q)) : lerp(1.95, 0.1, smooth(0.5, 1, q)), h = FH + (q < 0.5 ? 0.85 * sin(PI * q / 0.5) : 0); X.legs = { [sd > 0 ? 'LF' : 'RF']: [...ground(r, X, sd * 0.4, h, z), 0, on] }; }
    X.headP = [[sd * 0.16 * nod, (lerp(1.08 + 0.16 * nod, 1.24 + 0.06 * sin(X.cyc), run)) * (1 - b * 0.72) - 0.1 * b, max(w, max(go, b))]]; X.jaw = [0.25 * w + 0.45 * go + 0.4 * b]; X.nk = 40; X.nd = 10;
  } else if (A.k === 'crash') { // 角撞進牆裡：頭被頂回來，前腿發軟，垂著頭晃，最後甩甩頭站直
    const k = pulse(t, 0.35, 0.85, 1.95, 2.55), hit = pulse(t, 0, 0.08, 0.18, 0.55), sh = pulse(t, 2.0, 2.15, 2.5, 2.8); X.fwd += -0.5 * hit - 0.45 * pulse(t, 0.1, 0.45, 2.0, 2.7); X.rear += 0.16 * hit; X.crouch += 0.62 * k + 0.1 * hit; X.pit += 0.14 * k; X.rol += sin(t * 2.4) * 0.08 * k; X.spineYaw += sin(t * 2.4 + 0.8) * 0.08 * k;
    X.headP = [[sin(t * 2.2) * 0.35 * k + sin((t - 2) * 17) * 0.4 * sh, -0.6 * hit + (1.0 + 0.1 * sin(t * 3.3)) * k - 0.2 * sh, 1 - smooth(2.55, 2.8, t)]]; X.jaw = [0.8 * hit + 0.55 * k]; X.tailP = 0.2 * k; X.nk = lerp(90, 30, smooth(0.2, 0.6, t));
  } else if (A.k === 'wisps') { // 前半身抬高、頭往後仰，用力甩角，燈籠裡的火一顆一顆飛出來
    kf(WB, u, KO); X.rear += KO[0]; X.crouch += KO[1]; X.fwd += KO[2]; X.flare = KO[3]; X.inhale = pulse(u, 0.04, 0.28, 0.34, 0.44); X.tailP = -0.5 * pulse(u, 0, 0.24, 0.6, 0.9); X.nk = lerp(28, 170, smooth(0.28, 0.35, u) * (1 - smooth(0.64, 0.75, u))); X.nd = lerp(9, 19, smooth(0.28, 0.35, u) * (1 - smooth(0.64, 0.75, u)));
    kf(WY, u, KO); X.spineYaw += sd * KO[0] * 0.16; X.rol -= sd * KO[0] * 0.06; X.headP = [[sd * KO[0], KO[1], 1]]; X.jaw = [0.75 * pulse(u, 0.06, 0.28, 0.6, 0.72) + 0.25 * pulse(u, 0.6, 0.7, 0.8, 0.95)];
  } else if (A.k === 'stomp') { // 人立起來、前腳縮著停一下，兩隻前腳一起重重踏下去
    const up = smooth(0.07, 0.34, u) * (1 - smooth(0.415, 0.465, u)), hit = smooth(0.45, 0.49, u) * (1 - smooth(0.6, 0.95, u)); X.crouch += 0.35 * pulse(u, 0, 0.09, 0.1, 0.24) + 0.1 * up + 0.85 * hit; X.rear += 0.56 * up; X.pit += 0.13 * hit; X.fwd += -0.35 * up + 0.25 * hit; X.flare = up + 0.6 * hit;
    if (up > 0.01) { const p = 0.1 * sin(t * 5.5), w = min(1, up * 1.7); X.legs = { LF: [0.36, 2.35 + p, 1.85, 0, w], RF: [-0.36, 2.1 - p, 1.62, 0, w] }; }
    X.headP = [[0.12 * sin(t * 3) * up, -0.12 * up + 0.75 * hit, max(up, hit)]]; X.jaw = [0.7 * up + 0.25 * hit]; X.tailP = -0.5 * up; X.nk = 45; X.nd = 10;
  } else if (A.k === 'bellow') { // 抬頭長長地叫一聲
    const k = pulse(u, 0, 0.22, 0.78, 1), op = pulse(u, 0.16, 0.32, 0.76, 0.93); X.rear += 0.07 * k; X.fwd -= 0.1 * k; X.headP = [[sin(t * 2.6) * 0.12 * op, 0.4 * pulse(u, 0, 0.09, 0.1, 0.24) - 0.62 * k, 1]]; X.jaw = [op]; X.inhale = k; X.tailP = -0.4 * k; X.flare = op;
  } else if (A.k === 'stagger') { const k = sin(PI * sat(u)); X.fwd -= k * 0.5 * (A.back || 1); X.rol += sd * 0.11 * k; X.crouch += 0.32 * k; X.headP = [[sd * 0.5 * k, -0.35 * k + 0.5 * pulse(u, 0.4, 0.6, 0.7, 1), k]]; X.jaw = [0.7 * k]; X.flare = 0.5 * k; }
}
/* 每一格：長腿跟著步伐傾斜、蹄踩平、重心一步一沉、鬼火在肋骨裡跳、角輕輕晃 */
function extra(r, X, dt, chain, b) {
  const st = r.st, v = X.v, s = r.s, H = st.heads[0], wk = smooth(0.15, 1, v), fast = smooth(4.5, 9, v), T = r.look, c = cos(r.yaw), sn = sin(r.yaw), t = st.ft = (st.ft === undefined ? Math.random() * 9 : st.ft) + dt;
  Q.P.neckK = X.nk || 26; Q.P.neckD = X.nd || 8; Q.P.wristBend = lerp(0.85, 1.35, fast); Q.P.hockBend = lerp(0.62, 0.95, fast);
  st.shV += 40 * ((0.07 * wk + 0.2 * fast) / 0.05) * dt; st.rolV += cos(2 * PI * (st.ph - 0.835)) * 0.8 * wk * (1 - smooth(2.6, 5, v)) * dt; H.pV = (H.pV || 0) + cos(4 * PI * st.ph + 0.6) * 2.2 * wk * (1 - fast) * dt; X.spineYaw += sin(2 * PI * st.ph + 0.5) * 0.04 * wk * (1 - fast);
  if (T) { const L = st.lk || (st.lk = { x: T.x, y: T.y, z: T.z }), k = 1 - exp(-dt * 2.6); L.x += (T.x - L.x) * k; L.y += (T.y - L.y) * k; L.z += (T.z - L.z) * k; if (!X.headP) { const k0 = b.neck0 * 3, lx = L.x - r.p[k0], ly = L.y - r.p[k0 + 1], lz = L.z - r.p[k0 + 2]; X.headP = [[clamp(atan2(lx * c - lz * sn, lx * sn + lz * c), -1.15, 1.15) + sin(t * 1.9) * 0.03, clamp(-atan2(ly, hyp(lx, lz)) * 0.75 - 0.04 + 0.12 * fast, -0.55, 0.62), 1]]; } } /* 頭抬著，只用眼睛往下盯，角才會高高的 */ else { st.lk = null; if (!X.headP) { st.iy = (st.iy || 0) + ((H.dy || 0) * 1.1 - (st.iy || 0)) * (1 - exp(-dt * 0.9)); X.headP = [[st.iy, 0.1 + sin(st.breath * 0.6) * 0.07 + 0.25 * smooth(0.2, 1.2, v), 1]]; } } // 頭和角很重：慢慢轉
  for (const T of st.ropes) chain[T.ids[0]] = () => hang(r, T, dt);
  // 煞車：前腳往前撐、後腳收到身體底下，四隻腳跟著身體一起在地上犁過去；停下來之後就踩在原地，再一步一步走回來
  if (X.brake !== undefined && (v > 0.35 || X.brake < 0.3)) { const B = st.brk || (st.brk = r.feet.map(f => { const dx = f.x - r.x, dz = f.z - r.z; return [(dx * c - dz * sn) / s, (dx * sn + dz * c) / s, f.y - r.gy(f.x, f.z)]; }));
    r.feet.forEach((f, i) => { const hd = f.L.hind, sg = f.home[0] > 0 ? 1 : -1, w = smooth(hd ? 0.06 : 0, hd ? 0.3 : 0.2, X.brake), lx = lerp(B[i][0], sg * (hd ? 0.46 : 0.5), w), lz = lerp(B[i][1], hd ? (sg > 0 ? -0.75 : -1.15) : (sg > 0 ? 2.25 : 1.85), w); f.x = r.x + (c * lx + sn * lz) * s; f.z = r.z + (-sn * lx + c * lz) * s; f.y = r.gy(f.x, f.z) + lerp(max(0, B[i][2]), 0, smooth(0, 1, w)) + 0.3 * s * sin(PI * w); f.sw = true; f.u = 0; f.s = 0; f.T = 1; f.fx = f.x; f.fz = f.z; f.fy = f.y; }); }
  else if (st.brk) { st.brk = null; for (const f of r.feet) { f.sw = false; f.armed = false; f.s = 0; f.y = r.gy(f.x, f.z); } }
  for (const ft of r.feet) {
    const n = ft.L.n, hind = ft.L.hind, hk = ft.hk0 || (ft.hk0 = ft.hko.slice()), hx = r.x + (c * ft.home[0] + sn * ft.home[1]) * s, hz = r.z + (-sn * ft.home[0] + c * ft.home[1]) * s; let d = ((ft.x - hx) * sn + (ft.z - hz) * c) / s - X.fwd, e = ((ft.x - hx) * c - (ft.z - hz) * sn) / s, air = 0;
    const q = X.legs && X.legs[n]; if (q) { const w = q[4] === undefined ? 1 : q[4]; d = lerp(d, q[2] - ft.home[1], w); e = lerp(e, q[0] - ft.home[0], w); air = w * sat((q[1] - 0.75) / 0.9) * (X.rear > 0.05 || q[1] > 0.8 ? 1 : 0); }
    const hh = hind ? 4.36 : 3.56, a = clamp(atan2(d, hh) * 0.95, -0.6, 0.6), ca = cos(a), sa = sin(a); ft.hko[0] = hk[0] - e * hk[1] / hh * 0.75; ft.hko[1] = hk[1] * ca + hk[2] * sa; ft.hko[2] = hk[2] * ca - hk[1] * sa;
    // 蹄：踩地時平貼，抬起來時往後折，落地前翻平
    const start = ft.cl >= 0 ? ft.cl : ft.ch[0], f0 = chain[start], toe = ft.ch[3], J = r.def.J, y0 = ft.tip[1] - J[toe * 3 + 1], z0 = ft.tip[2] - J[toe * 3 + 2];
    chain[start] = () => { f0(); const u = ft.sw ? ft.s : 0, fo = max(u ? 1.15 * sin(PI * min(1, u * 1.18)) - 0.1 * smooth(0.8, 0.95, u) : 0, 0.95 * air), cf = cos(fo), sf = sin(fo), y1 = y0 * cf - z0 * sf, z1 = z0 * cf + y0 * sf, k = toe * 3, p = r.p; r.inheritRaw(toe); r.aim(toe, p[k] + sn * z1 * s, p[k + 1] + y1 * s, p[k + 2] + c * z1 * s); };
  }
  // 鬼火：忽高忽低、往後飄、出招時燒得更旺
  st.fk = (st.fk || 0) + ((X.flare || 0) - (st.fk || 0)) * min(1, dt * 5); const n1 = sin(t * 10.7) * 0.5 + sin(t * 6.3 + 1) * 0.5, n2 = sin(t * 13.1 + 2) * 0.45 + sin(t * 7.9) * 0.55, F0 = b.fire0, F1 = b.fire1;
  r.sc[F0] = (0.94 + 0.05 * n1) * (1 + 0.1 * st.fk); r.sc[F1] = (0.95 + 0.17 * n2) * (1 + 0.16 * st.fk); r.loc[F0 * 3 + 1] = -0.045 * min(v, 7) + 0.05 * n2; r.loc[F0 * 3 + 2] = 0.06 * n1 - st.yr * 0.06; r.loc[F1 * 3 + 1] = -0.03 * min(v, 7) + 0.1 * n1; r.loc[F1 * 3 + 2] = 0.1 * n2;
  for (const [k, q] of [['antL1', 1], ['antR1', -1]]) { const i = b[k] * 3; r.loc[i + 1] = 0.014 * sin(t * 1.3 + q) + clamp((H.pV || 0) * -0.01, -0.03, 0.03); r.loc[i + 2] = q * 0.012 * sin(t * 1.7 + q) + clamp((H.yV || 0) * 0.012, -0.04, 0.04); }
}
/* ================= 倒下 =================
   前腳先跪（腕關節著地）→ 撐一下 → 後腳垮掉 → 往旁邊側躺，四條腿攤在肚子那一邊的地上，脖子往前倒，最後整副角重重躺到地上。
   下面的數字都是「往左邊倒」時的（左, 上, 前）公尺，相對死掉那一刻的位置；往右邊倒就左右對調。 */
const FALL = 3.05, C0 = [0, 4.7, -0.3], RK = [[0.4, -0.1, 4.55, -0.25, 0.05, 0.05, 0], [0.98, -0.12, 3.28, 0.12, 0.5, 0.05, 0.03], [1.3, -0.05, 3.18, 0.16, 0.5, 0.0, 0.03], [1.95, 0.42, 1.75, 0.1, 0.16, -0.42, 0.05], [2.45, 1.45, 1.1, 0.05, 0.05, -1.12, 0.08], [2.82, 2.2, 0.56, 0, 0, -1.52, 0.12], [2.98, 2.28, 0.61, 0, 0, -1.47, 0.12], [3.2, 2.32, 0.55, 0, 0, -1.5, 0.12]]; // [秒, 左, 上, 前, 往前傾, 往右歪, 轉]：身體中間（C0）在哪裡
/* 每隻腳：蹄關節、腕／飛節的位置（o＝+1 左腳、-1 右腳；倒下後左腳在下面、右腳疊在上面）。前面兩格是死掉時的位置，在 die 裡填 */
const LK = {
  LF: { h: [[0.6, 0.46, 0.52, 0.66], [0.98, 0.5, 0.15, 0.35], [1.3, 0.5, 0.14, 0.3], [1.95, 0.05, 0.14, 0.45], [2.82, -1.45, 0.13, 1.3], [3.2, -1.72, 0.12, 1.42]], k: [[0.98, 0.46, 0.15, 1.6], [1.3, 0.47, 0.14, 1.56], [1.95, 0.2, 0.2, 1.7], [2.82, -0.25, 0.14, 1.75], [3.2, -0.42, 0.13, 1.8]] },
  RF: { h: [[0.58, -0.4, 0.52, 0.6], [0.9, -0.4, 0.16, 0.2], [1.3, -0.42, 0.14, 0.15], [1.95, -0.75, 0.16, 0.2], [2.82, -1.35, 0.17, 0.35], [3.2, -1.52, 0.13, 0.4]], k: [[0.9, -0.38, 0.17, 1.45], [1.3, -0.4, 0.14, 1.4], [1.95, -0.3, 0.45, 1.3], [2.82, -0.2, 0.42, 0.85], [3.2, -0.25, 0.24, 0.9]] },
  LH: { h: [[1.35, 0.4, 0.68, -1.5], [1.95, 0.3, 0.6, -1.45], [2.4, -0.3, 0.32, -1.9], [2.82, -1.1, 0.15, -2.35], [3.2, -1.35, 0.15, -2.45]], k: [[0.98, 0.42, 1.95, -2.2], [1.35, 0.44, 1.75, -2.45], [1.95, 0.4, 0.7, -2.95], [2.82, 0.35, 0.16, -3.05], [3.2, 0.25, 0.14, -3.05]] },
  RH: { h: [[1.35, -0.4, 0.68, -1.6], [1.95, -0.5, 0.58, -1.5], [2.4, -0.8, 0.35, -1.42], [2.82, -1.15, 0.2, -1.35], [3.2, -1.3, 0.16, -1.4]], k: [[0.98, -0.4, 1.95, -2.3], [1.35, -0.42, 1.75, -2.5], [1.95, -0.4, 0.8, -2.8], [2.82, 0.25, 0.5, -2.15], [3.2, 0.15, 0.28, -2.2]] }
};
/* 四元數：頭要從站著的方向慢慢轉到躺平的方向 */
const mq = (R, i) => { const a = R[i], b = R[i + 4], c = R[i + 8], t = a + b + c; let w, x, y, z; if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (R[i + 7] - R[i + 5]) / s; y = (R[i + 2] - R[i + 6]) / s; z = (R[i + 3] - R[i + 1]) / s; } else if (a > b && a > c) { const s = Math.sqrt(1 + a - b - c) * 2; w = (R[i + 7] - R[i + 5]) / s; x = s / 4; y = (R[i + 1] + R[i + 3]) / s; z = (R[i + 2] + R[i + 6]) / s; } else if (b > c) { const s = Math.sqrt(1 + b - a - c) * 2; w = (R[i + 2] - R[i + 6]) / s; x = (R[i + 1] + R[i + 3]) / s; y = s / 4; z = (R[i + 5] + R[i + 7]) / s; } else { const s = Math.sqrt(1 + c - a - b) * 2; w = (R[i + 3] - R[i + 1]) / s; x = (R[i + 2] + R[i + 6]) / s; y = (R[i + 5] + R[i + 7]) / s; z = s / 4; } return [w, x, y, z]; };
const qm = (q, R, i) => { const [w, x, y, z] = q; R[i] = 1 - 2 * (y * y + z * z); R[i + 1] = 2 * (x * y - w * z); R[i + 2] = 2 * (x * z + w * y); R[i + 3] = 2 * (x * y + w * z); R[i + 4] = 1 - 2 * (x * x + z * z); R[i + 5] = 2 * (y * z - w * x); R[i + 6] = 2 * (x * z - w * y); R[i + 7] = 2 * (y * z + w * x); R[i + 8] = 1 - 2 * (x * x + y * y); };
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], g = 1; if (d < 0) { d = -d; g = -1; } let p = 1 - t, q = t; if (d < 0.9995) { const o = Math.acos(d), s = sin(o); p = sin(p * o) / s; q = sin(q * o) / s; } const r = a.map((x, i) => x * p + b[i] * g * q), l = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2] + r[3] * r[3]) || 1; return r.map(x => x / l); };
const eq = (y, p, r) => { const M = new Float64Array(9); BM.m.eul(M, 0, y, p, r); return mq(M, 0); };
/* 頭的方向：[秒, 四元數]。最後一格＝躺平：頭頂（角的那一面）朝前朝外貼著地、喉嚨朝上，角才會整副躺在地上 */
const HEND = (() => { const a = 0.80, y = [cos(a), -0.1, sin(a)], l = hyp(y[0], y[1], y[2]), Y = y.map(v => v / l), f = 0.2, u = [-Y[2], 0, Y[0]].map((v, i) => v * sin(f) + [0, cos(f), 0][i]), d = u[0] * Y[0] + u[1] * Y[1] + u[2] * Y[2], z = u.map((v, i) => v - Y[i] * d), m = hyp(z[0], z[1], z[2]), Z = z.map(v => v / m), X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]]; return mq([X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]], 0); })();
const HK = [[0, eq(0, 0, 0)], [0.45, eq(-0.3, -0.4, 0)], [1.02, eq(0.1, 0.42, -0.05)], [1.4, eq(0.2, 0.0, -0.1)], [1.95, eq(0.3, 0.15, -0.5)], [2.5, eq(0.45, 0.5, -1.1)], [3.08, HEND]], NW = [0.34, 0.66, 0.9, 1];
const fallDown = ctl => {
  const pose0 = ctl.pose, M = new Float64Array(9), A9 = new Float64Array(9), B9 = new Float64Array(9), O6 = [], O3 = [], P3 = [], mul = BM.m.mul, tr = (R, i, o) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) o[a * 3 + b] = R[i + b * 3 + a]; };
  ctl.die = function (r, v) {
    const st = r.st, d = r.def, b = d.bi, s = r.s, c = cos(r.yaw), sn = sin(r.yaw), lx = ((v && v.vx) || 0) * c - ((v && v.vz) || 0) * sn, sd = lx > 0.25 ? 1 : -1, R = r.R, p = r.p, D = st.fall = { x: r.x, z: r.z, c, sn, sd, yaw: r.yaw, q: {}, legs: [] }; st.dead = true; st.deadT = 0; st.landed = false; st.brk = null;
    const L = (i, o) => { const x = p[i * 3] - D.x, z = p[i * 3 + 2] - D.z; return [(x * c - z * sn) / s * sd, (p[i * 3 + 1] - r.gy(p[i * 3], p[i * 3 + 2])) / s, (x * sn + z * c) / s]; };
    { const i = b.pelvis, a = i * 9, k = i * 3, x = (C0[0] - d.J[k]) * s, y = (C0[1] - d.J[k + 1]) * s, z = (C0[2] - d.J[k + 2]) * s, w = [p[k] + R[a] * x + R[a + 1] * y + R[a + 2] * z - D.x, p[k + 1] + R[a + 3] * x + R[a + 4] * y + R[a + 5] * z - r.gy(D.x, D.z), p[k + 2] + R[a + 6] * x + R[a + 7] * y + R[a + 8] * z - D.z]; D.root = [[0, (w[0] * c - w[2] * sn) / s * sd, w[1] / s, (w[0] * sn + w[2] * c) / s, Math.asin(clamp(-R[a + 5], -1, 1)), atan2(R[a + 3], R[a + 4]) * sd, atan2(sin(atan2(R[a + 2], R[a + 8]) - r.yaw), cos(atan2(R[a + 2], R[a + 8]) - r.yaw)) * sd], ...RK]; }
    for (const f of r.feet) { const n = f.L.n, m = sd > 0 ? n : (n[0] === 'L' ? 'R' : 'L') + n[1], K = LK[m], h = L(f.ch[3]), k = L(f.ch[2]), h1 = [h[0], f.L.hind ? FH + 0.09 : FH, h[2]], k1 = [k[0], f.L.hind ? 2.3 : 1.9, f.L.hind ? h[2] - 0.35 : h[2] + 0.12]; D.legs.push({ f, H: [[0, ...h], [f.L.hind ? 0.85 : 0.42, ...h1], ...K.h], K: [[0, ...k], [0.42, ...k1], ...K.k], cl: f.cl >= 0 ? atan2(R[f.cl * 9 + 7] * 1, 1) * 0 : 0 }); }
    for (const n of ['neck0', 'neck1', 'neck2', 'head', 'jaw', 'tail0', 'tail1']) { const i = b[n]; tr(R, d.par[i] * 9, A9); mul(B9, 0, A9, 0, R, i * 9); D.q[n] = mq(B9, 0); }
  };
  ctl.pose = function (r, dt, sp) {
    const st = r.st; if (!st.dead) return pose0.call(this, r, dt, sp); const D = st.fall, d = r.def, b = d.bi, J = d.J, s = r.s, sd = D.sd, t = st.deadT += dt, w0 = 1 - smooth(0, 0.5, t), p = r.p, R = r.R, gy = r.gy;
    const W = (q, o) => { const x = q[0] * sd * s, z = q[2] * s; o[0] = D.x + D.c * x + D.sn * z; o[2] = D.z - D.sn * x + D.c * z; o[1] = gy(o[0], o[2]) + q[1] * s; return o; }, chain = {};
    if (t >= FALL - 0.2 && !st.landed) { st.landed = true; if (r.rag) r.rag.hit = 4; }
    for (let i = 0; i < r.loc.length; i++) r.loc[i] *= exp(-dt * 3);
    for (const L of D.legs) { const f = L.f, ch = f.ch, hind = f.L.hind; chain[f.cl >= 0 ? f.cl : ch[0]] = () => {
      if (f.cl >= 0) { r.inherit(f.cl); r.done[f.cl] = 1; } r.inheritRaw(ch[0]); const K = W(kf(L.K, t, O3), P3), kx = K[0], ky = K[1], kz = K[2], pole = hind ? 1 : -1, ly = smooth(1.7, 2.7, t); r.ik2(ch[0], ch[1], ch[2], kx, ky, kz, D.sn * pole, -0.15 * (1 - ly) + 0.25 * ly, D.c * pole);
      const H = W(kf(L.H, t, O3), P3); r.aimAt(ch[2], ch[3], H[0], H[1], H[2]); r.inheritRaw(ch[3]); const a = ch[2] * 3, e = ch[3] * 3, g = gy(p[e], p[e + 2]) + 0.14 * s; if (p[e + 1] < g) { r.aimAt(ch[2], ch[3], p[e], g + (g - p[e + 1]) * 0.2, p[e + 2]); r.inheritRaw(ch[3]); }
      /* 蹄：站著時平貼，跪下以後順著小腿往後折 */ const bl = d.bl[ch[3]] * s, fo = smooth(hind ? 1.85 : 0.4, hind ? 2.5 : 0.7, t), lo = lerp(0.02, 0.13, max(ly, fo)) * s; let dx = p[e] - p[a], dy = p[e + 1] - p[a + 1], dz = p[e + 2] - p[a + 2]; const l = hyp(dx, dy, dz) || 1; dx = lerp(D.sn * 0.49, dx / l, fo); dz = lerp(D.c * 0.49, dz / l, fo); dy = lerp(-0.87, dy / l * 0.4 - 0.02, fo); { const gt = gy(p[e] + dx * bl, p[e + 2] + dz * bl) + lo; dy = clamp(max(dy, (gt - p[e + 1]) / bl), -0.99, 0.99); const h = hyp(dx, dz) || 1, k = Math.sqrt(1 - dy * dy) / h; dx *= k; dz *= k; } r.aim(ch[3], p[e] + dx * bl, p[e + 1] + dy * bl, p[e + 2] + dz * bl); for (const k of ch) r.done[k] = 1; }; }
    /* 脖子和頭：從身體的方向一節一節轉到頭的方向 */
    const names = ['neck0', 'neck1', 'neck2', 'head'];
    chain[b.neck0] = () => {
      const base = d.par[b.neck0], cq = mq(R, base * 9); let i = 0; while (i < HK.length - 2 && HK[i + 1][0] < t) i++; const u = sat((t - HK[i][0]) / (HK[i + 1][0] - HK[i][0])), e = i === HK.length - 2 ? u * u * (1.7 - 0.7 * u) : u * u * (3 - 2 * u); let hq = slerp(HK[i][1], HK[i + 1][1], e); const bo = t > 3.08 ? exp(-(t - 3.08) * 7) * sin((t - 3.08) * 15) * 0.05 : 0; if (bo) { const z = eq(0, -bo, 0); hq = slerp(hq, HK[5][1], bo); void z; }
      if (sd < 0) hq = [hq[0], hq[1], -hq[2], -hq[3]]; const yq = [cos(D.yaw / 2), 0, sin(D.yaw / 2), 0], q = hq, tq = [yq[0] * q[0] - yq[2] * q[2], yq[0] * q[1] + yq[2] * q[3], yq[0] * q[2] + yq[2] * q[0], yq[0] * q[3] - yq[2] * q[1]];
      /* 角碰到地就把頭頂起來：找角上最低的一點，還在地底下就把脖子往上轉一點，轉到剛好靠著地 */ const PT = d.antP || (d.antP = (d.meta.antP || (d.meta.caps || []).filter(a => /^ant/.test(a[0]) && a[3]).map(a => a[3])).map(a => [a, 0.05]).concat(['antL1', 'antR1'].map(n => [[J[b[n] * 3], J[b[n] * 3 + 1], J[b[n] * 3 + 2]], 0.13])));
      const put = q => names.forEach((n, k) => { const j = b[n], pi = d.par[j]; qm(slerp(cq, q, NW[k]), A9, 0); if (w0 > 0.001) { tr(R, pi * 9, B9); mul(M, 0, B9, 0, A9, 0); qm(slerp(mq(M, 0), D.q[n], w0), B9, 0); mul(R, j * 9, R, pi * 9, B9, 0); } else for (let a = 0; a < 9; a++) R[j * 9 + a] = A9[a]; r.fk(j); r.done[j] = 1; }); let hw = tq; put(hw);
      if (t > 1.5) for (let it = 0; it < 5; it++) { let bad = 0.02, bx = 0, by = 0, bz = 0; for (const [q2, rd] of PT) { const o = r.at('head', q2, HO), pen = gy(o.x, o.z) + rd * s - o.y; if (pen > bad) { bad = pen; bx = o.x; by = o.y; bz = o.z; } } if (bad <= 0.02) break; const n1 = b.neck1 * 3, vx = bx - p[n1], vz = bz - p[n1 + 2], h = hyp(vx, vz) || 1, th = min(0.3, bad / max(h, 1) * 1.1) / 2, sq = sin(th), x = -vz / h * sq, z = vx / h * sq, w = cos(th), a = hw; hw = [w * a[0] - x * a[1] - z * a[3], w * a[1] + x * a[0] - z * a[2], w * a[2] + z * a[1] - x * a[3], w * a[3] + z * a[0] + x * a[2]]; put(hw); }
      r.rot(b.jaw, sd * 0.12 * smooth(2.6, 3.2, t), 0.12 + 0.4 * pulse(t, 0, 0.3, 0.8, 1.3) + 0.2 * smooth(2.8, 3.2, t), 0); r.fk(b.jaw); r.done[b.jaw] = 1; };
    r.loc[b.tail0 * 3 + 1] = 0.25 * smooth(1.5, 2.6, t); r.loc[b.tail0 * 3] = -sd * 0.3 * smooth(1.5, 2.8, t);
    for (const T of st.ropes) chain[T.ids[0]] = () => hang(r, T, dt);
    kf(D.root, t, O6); BM.m.eul(M, 0, D.yaw + O6[5] * sd, O6[3], O6[4] * sd); const RM = Float64Array.from(M), cx = W(O6, [0, 0, 0]);
    r.pass(i => { const k = i * 3, x = (J[k] - C0[0]) * s, y = (J[k + 1] - C0[1]) * s, z = (J[k + 2] - C0[2]) * s; for (let a = 0; a < 9; a++) R[i * 9 + a] = RM[a]; p[k] = cx[0] + RM[0] * x + RM[1] * y + RM[2] * z; p[k + 1] = cx[1] + RM[3] * x + RM[4] * y + RM[5] * z; p[k + 2] = cx[2] + RM[6] * x + RM[7] * y + RM[8] * z; }, chain);
    // 死掉之後鬼火慢慢熄掉
    const q = sat(1 - (t - 1.4) / 2.8), f = 0.02 + 0.98 * q * (0.92 + 0.08 * sin(t * 5)); st.fireK = q; r.sc[b.fire0] = f; r.sc[b.fire1] = f; if (r.emU) r.emU.value = 0.04 + 0.96 * q; if (r.inst0) r.inst0.glowK = q; if (t > FALL + 6) r.frozen = true; return true;
  };
};
const leg = (n, hind) => { const s = n[0]; return hind ? { n, hind: 1, ch: ['thigh' + s, 'calf' + s, 'foot' + s, 'toe' + s] } : { n, clav: 'clav' + s, ch: ['arm' + s, 'fore' + s, 'hand' + s, 'grip' + s] }; };
Q.P = Object.assign({}, Q, { root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: PIV, legs: [leg('LH', 1), leg('RH', 1), leg('LF'), leg('RF')], necks: [['neck0', 'neck1', 'neck2', 'head', 'jaw']], neckW: [0.3, 0.28, 0.24, 0.18], tail: ['tail0', 'tail1'], act, extra, init(r) { r.st.tent = []; } });
const ctl = BM.quad(Q.P); fallDown(ctl);
/* ================= 會發光的：肋骨裡的火舌、光暈（遊戲和看模型的工具共用同一份清單） =================
   halos(r, 清單)：每一項 { k 0＝圓的光暈 1＝火舌, x y z 位置（火舌是底部）, s 大小（火舌是半寬）, ux uy uz 火舌往哪裡長多高, c 顏色, o 多亮 }。都是疊加的，不擋東西。
   haloTex(k, u, v)：貼圖的一點 → [紅, 綠, 藍]（0～1，黑＝看不到）；火舌：底部中間白、外圍青、邊緣慢慢散掉。 */
function haloTex(k, u, v) {
  const x = u * 2 - 1; if (!k) { const m = hyp(x, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.7); return [a, a, a]; }
  const xs = x + 0.16 * sin(v * 5.2 + 0.6) * v, w = 0.74 * Math.pow(v + 0.03, 0.32) * Math.pow(max(0, 1 - v), 0.72) + 0.012, d = abs(xs) / w, I = exp(-d * d * 1.9) * smooth(0, 0.16, v) * Math.pow(max(0, 1 - v), 0.42) * (0.84 + 0.16 * sin(xs * 11 + v * 7)) * smooth(1, 0.8, abs(x)), K = Math.pow(I, 2.4) * (1 - 0.55 * v);
  return [0.03 * I + 0.97 * K, 0.66 * I + 0.34 * K, 0.6 * I + 0.4 * K];
}
const lanAt = (r, i, o) => { const k = 'lan' + i + '_1', J = r.def.J, b = r.def.bi[k] * 3; return r.at(k, [J[b], J[b + 1] - 0.3, J[b + 2]], o); };
const TG = []; for (const sd of [1, -1]) [[-0.26, 0.17, 0.78, 0.16], [-0.04, 0.2, 1.08, 0.2], [0.2, 0.18, 1.16, 0.19], [0.43, 0.2, 0.8, 0.15]].forEach(([z, x, h, w], i) => TG.push([sd * (x + 0.14), 4.0 + 0.05 * (i % 2), 0.13 + z, h, w, i * 1.7 + sd])); // 胸口的火舌：中間那片爛肉的兩邊各四條
const HO = {};
function halos(r, L) {
  const st = r.st, s = r.s, t = st.ft || st.deadT || 0, fk = max(0, st.fk || 0), dead = st.dead ? (st.fireK === undefined ? 1 : st.fireK) : 1, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), n0 = L.length, vx = st.vx || 0, vz = st.vz || 0; if (dead < 0.02) return L;
  const put = (k, o, sz, c, a, h, ax, az) => L.push({ k, x: o.x, y: o.y, z: o.z, s: sz * s, c, o: a * dead, ux: ax || 0, uy: (h || 0) * s, uz: az || 0 });
  for (const [x, y, z, h, w, ph] of TG) { const o = r.at('fire0', [x, y, z], HO), f = 0.86 + 0.16 * sin(t * 6.1 + ph * 2) + 0.09 * sin(t * 10.3 + ph), H = h * f * (0.92 + 0.32 * fk) * (0.35 + 0.65 * dead); put(1, o, w * (1 + 0.2 * fk), 0xd4fff8, 1 - 0.42 * nt, H, 0.07 * sin(t * 4.3 + ph) - vx * 0.035 * H, 0.07 * cos(t * 3.7 + ph) - vz * 0.035 * H); }
  put(0, r.at('fire0', [0, 4.35, 0.13], HO), 1.0 * (1 + 0.3 * fk), 0x45d8cf, (0.1 + 0.2 * nt) * (1 + 0.6 * fk)); put(0, r.at('fire0', [0, 4.2, 0.13], HO), 2.3 * (1 + 0.22 * fk), 0x2fbdb6, (0.03 + 0.22 * nt) * (1 + 0.6 * fk));
  for (const sd of [1, -1]) { const o = r.at('head', [0.19 * sd, 7.0, 2.72], HO); put(1, o, 0.085, 0x9ff4ea, 0.8, 0.42 * (0.9 + 0.2 * sin(t * 8 + sd)), -vx * 0.02, -vz * 0.02); put(0, o, 0.34, 0x5fe8e0, 0.3 + 0.4 * nt); }
  const W0 = r.act && r.act.k === 'wisps' ? smooth(0.05, 0.4, r.act.u) * (1 - smooth(0.66, 0.95, r.act.u)) : 0; for (let i = 0; i < 3; i++) { const o = lanAt(r, i, HO), f = 1 + 0.9 * W0 + 0.05 * sin(t * 7 + i * 2), q = [0.9, 1, 0.55][i]; put(0, o, 0.5 * f, 0xffa850, (0.05 + 0.5 * nt) * q); put(0, o, 1.25 * f, 0xff9038, (0.02 + 0.26 * nt) * q); }
  for (const w of r.demoW || []) { put(0, w, 0.31, 0xe2fff9, 0.95); put(0, w, 0.95, 0x2fcfc6, 0.6); put(1, { x: w.x, y: w.y - 0.12, z: w.z }, 0.2, 0x9ff4ea, 0.85, 0.75, -w.vx * 0.09, -w.vz * 0.09); }
  void n0; return L;
}
/* 鬼火怎麼飛：甩頭時從燈籠被丟出來，飛一小段才慢慢追人（遊戲和看模型的工具共用） */
const wispGo = {
  start(o, fx, fz, i) { const sd = [1, -1, 0.15][i]; return { t: 0, x: o.x, y: o.y, z: o.z, vx: fx * 7.4 + fz * sd * 3.6, vy: -4.2, vz: fz * 7.4 - fx * sd * 3.6, ph: i * 2.1 }; },
  move(w, dt, o) { w.t += dt; const a = sat((w.t - 0.35) / 0.7), sp = 4.2 * a, wb = sin(w.t * 3.1 + w.ph) * 0.9; let tx = 0, ty = 0.25, tz = 0;
    if (o) { const dx = o.x - w.x, dy = (o.y || 0) + 1.1 - w.y, dz = o.z - w.z, d = hyp(dx, dy, dz) || 1, h = hyp(dx, dz) || 1; tx = dx / d * sp + dz / h * wb * a; ty = dy / d * sp + cos(w.t * 4.3 + w.ph) * 0.5; tz = dz / d * sp - dx / h * wb * a; } const e = min(1, dt * (0.9 + 1.2 * a)); w.vx += (tx - w.vx) * e; w.vy += (ty - w.vy) * e; w.vz += (tz - w.vz) * e; }
};
/* 看模型的工具用：照遊戲裡的速度演 */
const demo = {
  charge: { dur: 6, v: 0, step(r, S) { const A = r.act; if (!A || A.k !== 'charge') { S.v = 0; return; } S.v = A.t < WIND ? 0 : A.t < WIND + 1.9 ? min(VMAX, 2 + (A.t - WIND) * 12) : max(0, VMAX - (A.t - WIND - 1.9) * 15); if (A.t >= WIND + 1.9 && A.run === undefined) A.run = A.t; } },
  crash: { dur: 2.8, v: 0 }, bellow: { dur: 2.8, v: 0 }, stagger: { dur: 1.3, v: 0 }, sweep: { dur: 2.4, v: 0, person: true }, wisps: { dur: 2.8, v: 0, person: true, setup(r) { r.demoW = []; }, step(r, S, dt) { const A = r.act, L = r.demoW; if (A) [0.4, 0.49, 0.58].forEach((u, i) => { if (A.u >= u && !L.some(w => w.i === i)) { const o = lanAt(r, i, {}); L.push(Object.assign(wispGo.start(o, sin(r.yaw), cos(r.yaw), i), { i })); } }); for (const w of L) { wispGo.move(w, dt, S.tgt); const l = hyp(w.vx, w.vy, w.vz) * dt || 1; w.x += w.vx * dt; w.y = max(0.55, w.y + w.vy * dt); w.z += w.vz * dt; void l; } } }, stomp: { dur: 2.7, v: 0 }
};
BM.reg('stag', { ctl, demo, WIND, VMAX, LEN, halos, haloTex, wispGo, lanAt,
  sh: [['toeL', 0.55, 0.55], ['toeR', 0.55, 0.55], ['gripL', 0.55, 0.55], ['gripR', 0.55, 0.55], ['spine1', 1.9, 0.42, [0, 4.4, 0.1], 4.3], ['pelvis', 1.5, 0.36, [0, 4.8, -1.6], 4.6]],
  light: [['spine1', 0x3fcfc8, 6.2, 0.62, [0, 4.1, 0.15]], ['spine1', 0x58dcd6, 2.6, 0.36, [0, 2.4, 0.15]], ['head', 0x58dcd6, 3, 0.16, [0, 6.9, 2.9]], ['lan0_1', 0xffb765, 5, 0.42], ['lan1_1', 0xffb765, 5, 0.42]] });
})();

/* ================= 行為 ================= */
(function () {
const BS = G.beasts, BM = G.beastMdl; if (!BS || !BS.add || !BM || !BM.REG.stag) return;
const { X, P, R, fwd, snd, tip1, VF, low, phone, area, hitPlayer, dust, go, sat } = BS.api, W = G.world, E = G.ent, FX = G.fx, { WIND, VMAX, LEN, halos, haloTex, wispGo, lanAt } = BM.REG.stag, { clamp, lerp, smooth } = BM.u;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, floor = Math.floor, hyp = Math.hypot, atan2 = Math.atan2, PI = Math.PI, O3 = {}, canv = typeof document !== 'undefined';

/* ---------- 聲音 ---------- */
const SG = () => G.undeadSnd.gen, S0 = {
  // 空洞的鹿鳴：從低吼一路拔高成哨音，再垮下來
  cry: () => { const { vox, hiss, mix } = SG(); return mix([vox(2.7, { f: [[0, 96], [0.16, 142], [0.33, 430], [0.6, 520], [0.78, 370], [1, 104]], F: [[[[0, 380], [0.34, 880], [0.7, 1050], [1, 460]], 170, 1], [[[0, 1150], [0.4, 2050], [1, 1250]], 280, 0.55], [3100, 420, 0.2]], n: 0.6, r: 0.3, rf: 29, j: 0.03, e: [[0, 0], [0.08, 0.5], [0.33, 1], [0.7, 0.8], [1, 0]], d: 2.4 }), 1], [vox(2.5, { f: [[0, 58], [0.4, 74], [1, 41]], F: [[260, 90, 1], [540, 130, 0.5]], n: 1, r: 0.7, rf: 24, e: [[0, 0], [0.12, 0.8], [0.6, 0.6], [1, 0]], d: 3, low: 1 }), 0.5], [hiss(2.7, { bp: [[0, 500], [0.35, 1700], [0.7, 1500], [1, 420]], w: 480, e: [[0, 0], [0.3, 0.7], [0.7, 0.6], [1, 0]] }), 0.4]); },
  snort: () => { const { vox, hiss, mix } = SG(); return mix([hiss(0.7, { bp: [[0, 1700], [0.25, 900], [1, 420]], w: 800, e: [[0, 0], [0.05, 1], [0.35, 0.55], [1, 0]] }), 1], [vox(0.55, { f: [[0, 82], [0.3, 66], [1, 46]], F: [[300, 90, 1], [760, 160, 0.4]], n: 1.3, r: 0.8, rf: 26, e: [[0, 0], [0.08, 0.8], [0.5, 0.45], [1, 0]], d: 2.8, low: 1 }), 0.55]); },
  hurt: () => { const { vox, hiss, mix } = SG(); return mix([vox(0.8, { f: [[0, 190], [0.18, 330], [0.5, 240], [1, 96]], F: [[[[0, 600], [0.3, 1100], [1, 520]], 160, 1], [1900, 300, 0.4]], n: 0.9, r: 0.55, rf: 30, e: [[0, 0], [0.05, 1], [0.45, 0.6], [1, 0]], d: 3 }), 1], [hiss(0.8, { bp: 1300, w: 700, e: [[0, 0], [0.1, 0.6], [1, 0]] }), 0.35]); },
  // 樹枝、樹根折斷
  crack: () => { const { hiss, clicks, mix } = SG(); return mix([clicks(0.9, 26, { lo: 500, hi: 2600, len: 0.02, at: t => t * t * 0.7 }), 1], [hiss(0.9, { bp: [[0, 420], [0.2, 190], [1, 90]], w: 220, e: [[0, 1], [0.12, 0.6], [0.5, 0.2], [1, 0]] }), 1]); },
  creak: () => { const { vox, clicks, mix } = SG(); return mix([vox(0.7, { f: [[0, 74], [0.4, 118], [0.7, 92], [1, 60]], F: [[620, 60, 1], [1240, 90, 0.6], [2100, 140, 0.25]], n: 0.4, r: 0.95, rf: 17, e: [[0, 0], [0.15, 0.7], [0.6, 0.5], [1, 0]], d: 2 }), 0.8], [clicks(0.6, 5, { lo: 700, hi: 2200, len: 0.014, at: t => t * 0.8 }), 0.5]); },
  // 角上的風鈴
  chime: () => { const { clicks, hiss, mix } = SG(); return mix([clicks(2.2, 11, { lo: 1350, hi: 3300, len: 0.34, at: t => t * 0.62 }), 1], [hiss(1.6, { bp: 900, w: 500, e: [[0, 0], [0.3, 0.5], [1, 0]] }), 0.12]); },
  // 鬼火飛出來、炸開
  wisp: () => { const { vox, hiss, mix } = SG(); return mix([hiss(1.3, { bp: [[0, 480], [0.3, 1500], [1, 620]], w: 320, e: [[0, 0], [0.18, 1], [0.6, 0.45], [1, 0]] }), 1], [vox(1.3, { f: [[0, 240], [0.3, 410], [1, 300]], F: [[480, 60, 1], [980, 90, 0.5]], n: 0.7, r: 0.1, rf: 6, e: [[0, 0], [0.25, 0.7], [1, 0]], d: 1.2 }), 0.4]); },
  pop: () => { const { hiss, clicks, mix } = SG(); return mix([hiss(0.75, { bp: [[0, 1500], [0.1, 520], [1, 160]], w: 700, e: [[0, 1], [0.1, 0.7], [0.4, 0.25], [1, 0]] }), 1.1], [clicks(0.7, 14, { lo: 900, hi: 3400, len: 0.012, at: t => 0.04 + t * t * 0.8 }), 0.4]); }
};

/* ---------- 有重量的碎塊（土塊、木屑） ---------- */
function bits(x, y, z, vx, vz, N, c0, c1, up) { const V = VF(); if (!V || !V.puff) return; for (let i = 0; i < (low() ? N * 0.45 : N); i++) V.puff('dust', { x: x + R(-0.3, 0.3), y: y + R(-0.2, 0.2), z: z + R(-0.3, 0.3), vx: vx * R(0.4, 1.2) + R(-1.2, 1.2), vy: R(0.6, 1.6) * (up || 2), vz: vz * R(0.4, 1.2) + R(-1.2, 1.2), life: R(0.7, 1.4), s0: R(0.05, 0.12), s1: R(0.05, 0.12), a0: 1, a1: 0.9, c0, c1, grav: 14, drag: 0.3, ground: true }); }
/* 青白色的火苗 */
function flame(x, y, z, vx, vy, vz, s, life) { const V = VF(); if (V && V.puff) V.puff('fire', { x, y, z, vx, vy, vz, life: life || R(0.35, 0.7), s0: s, s1: s * 0.25, a0: 0.8, a1: 0, c0: 0xc8fff6, c1: 0x1f9a94, drag: 0.8 }); }
const mote = (x, y, z, vx, vy, vz, s, life) => { const V = VF(); if (V && V.puff) V.puff('glow', { x, y, z, vx, vy, vz, life, s0: s, s1: s * 0.4, a0: 0.8, a1: 0, c0: 0x9ff6ec, c1: 0x1f8f8a, drag: 0.6 }); };
/* 從鼻孔噴兩道帶青光的白氣 */
const NOS = [[0.06, 6.38, 3.42], [-0.06, 6.38, 3.42]];
function steam(n, u, k, N) { const V = VF(); if (!V || !V.puff || !u.see || u.dP > 70) return; const F = fwd(n); for (const q of NOS) { const o = u.rig.at('head', q, O3), sd = q[0] > 0 ? 1 : -1; for (let i = 0; i < (low() ? 1 : N || 3); i++) V.puff('smoke', { x: o.x, y: o.y, z: o.z, vx: F.x * R(1.5, 4) * k + F.z * sd * R(0.5, 1.6), vy: R(-1.4, -0.1), vz: F.z * R(1.5, 4) * k - F.x * sd * R(0.5, 1.6), life: R(0.5, 1), s0: 0.09, s1: R(0.4, 0.8), a0: 0.42, a1: 0, c0: 0xcfe8e4, c1: 0x8fa6a4, drag: 2.4 }); } }

/* ---------- 肋骨裡的火舌、發光的地方外面一圈光暈：清單在前半的 halos（看模型的工具畫的是同一份），一次畫完 ---------- */
/* 一招裡面到了某個進度就做一次的小事（聲音） */
const cue = (a, A, L) => { a.ci = a.ci || 0; while (a.ci < L.length && A.u >= L[a.ci][0]) { const q = L[a.ci++]; if (q[1]) snd('stag_' + q[1], q[2], { v: q[3], r: q[4], must: true, far: q[5] || 60 }); } };
let HT = null; const NH = 40;
function haloMap() { // 左半邊圓的光暈、右半邊火舌
  if (HT) return HT; const c = document.createElement('canvas'), N = 64; c.width = N * 2; c.height = N; const x = c.getContext && c.getContext('2d'); if (x && x.createImageData) { const im = x.createImageData(N * 2, N); for (let j = 0; j < N; j++) for (let i = 0; i < N * 2; i++) { const k = i >= N ? 1 : 0, q = haloTex(k, (i % N + 0.5) / N, 1 - (j + 0.5) / N), o = (j * N * 2 + i) * 4; for (let a = 0; a < 3; a++) im.data[o + a] = min(255, q[a] * 255); im.data[o + 3] = 255; } x.putImageData(im, 0, 0); } return HT = new THREE.CanvasTexture(c);
}
function halo(u) {
  if (!canv || !u.inst.grp.add) return; const T = haloMap(), g = new THREE.BufferGeometry(), p = new Float32Array(NH * 12), t = new Float32Array(NH * 8), c = new Float32Array(NH * 12), ix = []; for (let i = 0; i < NH; i++) { const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(ix); for (const k of ['position', 'uv', 'color']) g.attributes[k].usage = THREE.DynamicDrawUsage;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: T, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; m.renderOrder = 4; u.inst.grp.add(m); u.halo = m; const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); m.material.dispose(); g.dispose(); };
}
const HB = [], CC = canv ? new THREE.Color() : null;
function haloTick(u) {
  const m = u.halo, C = G.camera; if (!m || !C) return; const r = u.rig, on = u.dP < 130 && u.vis !== false; m.visible = on; if (!on) return; const e = C.matrixWorld.elements, G0 = u.inst.grp.position, A = m.geometry.attributes, p = A.position.array, uv = A.uv.array, cl = A.color.array; HB.length = 0; halos(r, HB); const N = min(NH, HB.length);
  for (let i = 0; i < N; i++) { const h = HB[i]; CC.set(h.c); let ax = e[0], ay = e[1], az = e[2], bx = e[4] * h.s, by = e[5] * h.s, bz = e[6] * h.s, x = h.x - G0.x, y = h.y - G0.y, z = h.z - G0.z; if (h.k) { bx = h.ux / 2; by = h.uy / 2; bz = h.uz / 2; const dx = e[12] - h.x, dy = e[13] - h.y, dz = e[14] - h.z; ax = by * dz - bz * dy; ay = bz * dx - bx * dz; az = bx * dy - by * dx; const l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; x += bx; y += by; z += bz; } else { x += e[8] * 0.42; y += e[9] * 0.42; z += e[10] * 0.42; }
    for (let k = 0; k < 4; k++) { const a = (k & 1 ? 1 : -1) * h.s, b = k & 2 ? 1 : -1, j = (i * 4 + k) * 3, q = (i * 4 + k) * 2; p[j] = x + ax * a + bx * b; p[j + 1] = y + ay * a + by * b; p[j + 2] = z + az * a + bz * b; uv[q] = (h.k ? 0.502 : 0.002) + (k & 1 ? 0.496 : 0); uv[q + 1] = k & 2 ? 0.995 : 0.005; cl[j] = CC.r * h.o; cl[j + 1] = CC.g * h.o; cl[j + 2] = CC.b * h.o; } }
  A.position.needsUpdate = A.uv.needsUpdate = A.color.needsUpdate = true; m.geometry.setDrawRange(0, N * 6);
}
/* ---------- 會追人的鬼火：飛得比人跑還慢，打得掉，碰到就炸 ---------- */
const WS = []; let WM = null;
const wmat = () => { if (WM) return WM; const T = canv && BM.gtex && BM.gtex(); if (!T) return null; const mk = (color, opacity) => new THREE.SpriteMaterial({ map: T.round, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-PI / 2); return WM = { core: mk(0xe2fff9, 0.95), ring: mk(0x2fcfc6, 0.55), geo, gnd: new THREE.MeshBasicMaterial({ map: T.round, color: 0x2aa8a0, opacity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }) }; };
function wisp(n, u, i) {
  const o = lanAt(u.rig, i, {}), F = fwd(n), w = Object.assign(wispGo.start(o, F.x, F.z, i), { n, tgt: (u.atk && u.atk.t0) || u.tgt || 'player', ph: R(0, 6), fT: 0 }), M = wmat();
  if (M) { w.g = new THREE.Group(); const c = new THREE.Sprite(M.core), h = new THREE.Sprite(M.ring); c.scale.setScalar(0.62); h.scale.setScalar(1.9); w.h = h; w.g.add(c, h); w.g.position.set(w.x, w.y, w.z); G.scene.add(w.g); w.d = new THREE.Mesh(M.geo, M.gnd); w.d.renderOrder = 3; G.scene.add(w.d); }
  WS.push(w); snd('stag_wisp', w, { v: 0.8, r: R(0.92, 1.1), must: true, far: 60 }); for (let k = 0; k < (low() ? 4 : 9); k++) flame(w.x, w.y, w.z, R(-1.4, 1.4), R(0.2, 2), R(-1.4, 1.4), R(0.25, 0.45)); return w;
}
const gone = w => { const i = WS.indexOf(w); if (i >= 0) WS.splice(i, 1); if (w.g) G.scene.remove(w.g); if (w.d) G.scene.remove(w.d); };
function burst(w, dmg) { // dmg 0＝被打掉，只散成一團火星
  gone(w); const V = VF(), N = low() ? 7 : dmg ? 20 : 12, k = dmg ? 1 : 0.6; for (let i = 0; i < N; i++) { const a = R(0, 6.28), v = R(1, 4.6) * k; flame(w.x, w.y, w.z, cos(a) * v, R(-0.6, 3.4) * k, sin(a) * v, R(0.35, 0.7) * k, R(0.35, 0.8)); if (i % 2) mote(w.x, w.y, w.z, cos(a) * v * 1.5, R(0.5, 4), sin(a) * v * 1.5, 0.09, R(0.6, 1.2)); } if (V && V.light && dmg) V.light(w.x, w.y, w.z, 2.2, 11, 0.45); snd('stag_pop', w, { v: dmg ? 1 : 0.6, r: dmg ? 0.9 : 1.3, must: true, far: 55 }); if (!dmg) return;
  const n = w.n, l = hyp(w.vx, w.vz) || 1, ux = w.vx / l, uz = w.vz / l; G.shake = max(G.shake, 0.4 * sat(1 - hyp(P().x - w.x, P().z - w.z) / 14)); area(n, w.x, w.z, 2, o => X.fling(o, ux, uz, R(2, 4), R(2, 4), R(40, 60), n), () => hitPlayer(n, dmg, ux, uz, 0, '被鬼火炸到了！'), v => { E.damageVeh(v, dmg * 3, false); Sfx.crash(Sfx.vol(v.x, v.z) * 0.5); });
}
function wispTick(dt) {
  const p = P(), BX = G.bladefx, sw = BX && BX.st && BX.st.mv ? 3.2 : p.atkT > 0 && typeof WEAPONS !== 'undefined' && WEAPONS[p.cur] && WEAPONS[p.cur].melee ? 2.1 : 0;
  for (const w of WS.slice()) {
    const alive = w.tgt && X.canHurt(w.tgt) && !(w.tgt === 'player' && p.room), o = alive ? X.tpos(w.tgt) : null; wispGo.move(w, dt, o);
    const ox = w.x, oy = w.y, oz = w.z; w.x += w.vx * dt; w.y = max(X.surf(w.x, w.z) + 0.55, w.y + w.vy * dt); w.z += w.vz * dt; const l = hyp(w.x - ox, w.y - oy, w.z - oz) || 1e-5;
    if (w.t > 9.5 || (w.t > 0.6 && W.rayHit(ox, oy, oz, (w.x - ox) / l, (w.y - oy) / l, (w.z - oz) / l, l + 0.3, true) < l + 0.3)) { burst(w, 0); continue; }
    const q = Math.exp(-w.t * 6), gy = X.surf(w.x, w.z), f = 1 + 0.12 * sin(w.t * 17 + w.ph) + 0.8 * q; if (w.g) { w.g.position.set(w.x, w.y, w.z); w.h.scale.setScalar(1.9 * f); w.d.position.set(w.x, gy + 0.05, w.z); w.d.scale.setScalar(max(0.01, 2.6 / (1 + (w.y - gy) * 0.35))); }
    if ((w.fT -= dt) <= 0) { w.fT = low() ? 0.09 : 0.045; flame(w.x + R(-0.08, 0.08), w.y + R(-0.05, 0.12), w.z + R(-0.08, 0.08), w.vx * 0.35 + R(-0.2, 0.2), R(0.5, 1.3), w.vz * 0.35 + R(-0.2, 0.2), R(0.22, 0.36), R(0.35, 0.6)); if (Math.random() < 0.2) mote(w.x, w.y, w.z, R(-0.4, 0.4), R(-0.2, 0.7), R(-0.4, 0.4), 0.06, 0.9); }
    const dx = w.x - p.x, dz = w.z - p.z, dy = w.y - p.y - 1.1, dp = hyp(dx, dy, dz);
    if (sw && !p.dead && !p.veh && dp < sw && (dp < 1.2 || (dx * sin(p.yaw) + dz * cos(p.yaw)) / (hyp(dx, dz) || 1) > 0.1)) { burst(w, 0); continue; } // 用刀、棒子、拳頭打散
    if (BX && BX.qi && BX.qi.some(k => k.pos && hyp(k.pos.x - w.x, k.pos.y - w.y, k.pos.z - w.z) < 1.7)) { burst(w, 0); continue; } if (w.t < 0.5) continue;
    if (!p.dead && !p.room && hyp(dx, clamp(w.y, p.y + 0.1, p.y + 1.7) - w.y, dz) < (p.veh ? 2 : 0.85)) { burst(w, 14); continue; } let hit = false; X.near(w.x, w.z, 0.8, m => { if (!m.und && X.canHurt(m) && w.y < m.y + 2.2) hit = true; }); if (hit) burst(w, 14);
  }
}
/* 開槍打得到：準心附近有鬼火就先瞄它；子彈經過它旁邊就打散 */
{ const PR = G.prey; if (PR && PR.aim) { const a0 = PR.aim; PR.aim = function (o, d, R0) { if (WS.length) { let best = null, bs = 1; for (const w of WS) { const x = w.x - o.x, y = w.y - o.y, z = w.z - o.z, l = hyp(x, y, z); if (l > min(R0, 70) || l < 0.5) continue; const a = Math.acos(clamp((x * d.x + y * d.y + z * d.z) / l, -1, 1)), k = a / ((phone() ? 0.12 : 0.045) + 0.5 / l); if (k < bs) { bs = k; best = w; } } if (best) { d.set(best.x - o.x, best.y - o.y, best.z - o.z).normalize(); PR.shot = null; return null; } } return a0.apply(this, arguments); }; }
  if (FX && FX.tracer) { const t0 = FX.tracer; FX.tracer = function (ax, ay, az, bx, by, bz) { if (WS.length) for (const w of WS.slice()) { const dx = bx - ax, dy = by - ay, dz = bz - az, L = dx * dx + dy * dy + dz * dz || 1e-6, q = clamp(((w.x - ax) * dx + (w.y - ay) * dy + (w.z - az) * dz) / L, 0, 1); if (hyp(ax + dx * q - w.x, ay + dy * q - w.y, az + dz * q - w.z) < 0.7) burst(w, 0); } return t0.apply(this, arguments); }; } }

/* ---------- 從地底刺出來的樹根：地面先裂開、裂縫透出青光，再一根一根竄出來 ---------- */
const SP = [], POOL = { def: null, src: null, free: [] }; let CM = null;
function rootObj(def) { if (POOL.def !== def) { POOL.def = def; POOL.src = null; POOL.free.length = 0; } if (POOL.free.length) return POOL.free.pop(); if (!POOL.src) POOL.src = BM.prop(def); if (!POOL.src) return null; const s = POOL.src.children[0], g = new THREE.Group(), m = new THREE.Mesh(s.geometry, s.material); m.matrixAutoUpdate = false; m.matrix.copy(s.matrix); m.castShadow = true; m.frustumCulled = false; g.add(m); return g; }
function crackMat() { // 裂縫：一條主裂痕、兩邊分岔，深色的縫裡透出一點青光
  if (CM) return CM; const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext && c.getContext('2d'); if (x && x.beginPath && x.stroke) { let s = 7; const rr = () => (s = (s * 16807) % 2147483647) / 2147483647, L = [], go2 = (px, py, a, n, w) => { const q = [[px, py, w]]; for (let i = 0; i < n; i++) { a += (rr() - 0.5) * 1.1; a *= 0.86; px += sin(a) * 12; py += cos(a) * 12; q.push([px, py, w * (1 - (i + 1) / (n + 2))]); if (w > 3 && rr() < 0.6) go2(px, py, (rr() < 0.5 ? 1 : -1) * (0.7 + rr() * 0.7), 3 + (rr() * 5 | 0), w * 0.55); } L.push(q); }; go2(64, 2, 0, 21, 7.5); go2(60, 40, 0.6, 9, 4.5); go2(70, 90, -0.7, 9, 4.5); const draw = (k, st) => { x.strokeStyle = st; x.lineCap = 'round'; x.lineJoin = 'round'; for (const q of L) for (let i = 1; i < q.length; i++) { x.lineWidth = max(0.6, q[i][2] * k); x.beginPath(); x.moveTo(q[i - 1][0], q[i - 1][1]); x.lineTo(q[i][0], q[i][1]); x.stroke(); } }; draw(3.2, 'rgba(60,54,46,0.28)'); draw(1.5, 'rgba(12,9,7,0.92)'); draw(0.5, 'rgba(70,214,204,0.9)'); }
  const g = new THREE.PlaneGeometry(1.7, 2.5); g.rotateX(-PI / 2); return CM = { t: new THREE.CanvasTexture(c), g };
}
function rootTick(dt) {
  for (let i = SP.length - 1; i >= 0; i--) {
    const s = SP[i], k = s.k, sy = X.surf(s.x, s.z); s.t += dt; if (s.t > 4.4) { if (s.cr) { G.scene.remove(s.cr); s.cr.material.dispose(); } if (s.o) { G.scene.remove(s.o); POOL.free.push(s.o); } SP.splice(i, 1); continue; }
    if (!s.pre && s.t > -0.46) { s.pre = true; if (canv) { const M = crackMat(), m = s.cr = new THREE.Mesh(M.g, new THREE.MeshBasicMaterial({ map: M.t, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); m.renderOrder = 2; m.position.set(s.x, sy + 0.045, s.z); m.rotation.order = 'YXZ'; m.rotation.y = s.yaw + (s.i % 2 ? PI : 0); m.rotation.x = atan2(X.surf(s.x - sin(m.rotation.y), s.z - cos(m.rotation.y)) - X.surf(s.x + sin(m.rotation.y), s.z + cos(m.rotation.y)), 2); G.scene.add(m); } bits(s.x, sy + 0.1, s.z, 0, 0, 4, 0x5a5248, 0x3c352e, 1.6); dust(s.x, s.z, 4, 1.4); if (s.i % 3 === 0) snd('stag_crack', s, { v: 0.45, r: 1.4, far: 45 }); }
    if (s.cr) s.cr.material.opacity = smooth(-0.46, -0.3, s.t) * (1 - smooth(3.3, 4.3, s.t)); if (s.t < 0) continue;
    if (!s.up) { s.up = true; s.o = rootObj(s.def); if (s.o) { s.o.scale.setScalar(k); s.o.rotation.set(0, s.yaw + R(-0.7, 0.7), 0); s.o.position.set(s.x, sy - 2.9 * k, s.z); G.scene.add(s.o); } stab(s, sy); }
    if (s.o) { const e = 1 - Math.pow(1 - sat(s.t / 0.13), 3), dn = smooth(2.5, 3.5, s.t); s.o.position.y = sy - 2.9 * k * (1 - e) + 0.16 * k * sin(min(PI, max(0, s.t - 0.1) * 13)) - 3 * k * dn; s.o.visible = dn < 1; if (dn > 0 && dn < 1 && Math.random() < dt * 5) dust(s.x, s.z, 2, 0.8); }
  }
}
function stab(s, sy) {
  const n = s.n, F = s.F, p = P(); bits(s.x, sy + 0.3, s.z, F.x * 1.2, F.z * 1.2, 12, 0x5a5044, 0x38302a, 3.4); dust(s.x, s.z, 7, 2.6); for (let i = 0; i < (low() ? 2 : 4); i++) flame(s.x + R(-0.4, 0.4), sy + 0.2, s.z + R(-0.4, 0.4), 0, R(1, 2.6), 0, R(0.25, 0.4)); if (s.i % 2 === 0) snd('stag_crack', s, { v: 0.9, r: R(0.8, 1), must: true, far: 65 }); G.shake = max(G.shake, 0.35 * sat(1 - hyp(p.x - s.x, p.z - s.z) / 18));
  area(n, s.x, s.z, 1.3 * s.k, o => { if (s.hit.includes(o)) return; s.hit.push(o); X.fling(o, F.x, F.z, R(1.5, 3), R(8, 11), R(70, 110), n); }, () => { if (s.hit.includes('player')) return; s.hit.push('player'); hitPlayer(n, 27, F.x, F.z, 4, '被地底刺出來的樹根頂飛了！'); if (!p.dead && !p.veh) p.vy = max(p.vy || 0, 6); }, v => { if (s.hit.includes(v)) return; s.hit.push(v); X.shoveCar(v, F.x, F.z, v.spec.big ? 2 : 4.5, 120); if (v.driver === 'player') hitPlayer(n, 14, F.x, F.z, 3); Sfx.crash(Sfx.vol(v.x, v.z) * 0.8); FX.part(v.x, 0.6, v.z, 'spark', low() ? 5 : 10, 5); });
}
function slam(n, u, a, A) { // 前腳踏下去：腳邊一圈震波，樹根朝鎖定的方向一路刺過去
  const q = A.aim, F0 = fwd(n), l = q ? hyp(q.x - n.x, q.z - n.z) : 0, F = q && l > 2 ? { x: (q.x - n.x) / l, z: (q.z - n.z) / l } : F0; BS.smash(n, n.x + F0.x * 1.3, n.z + F0.z * 1.3, 4.2, 0.95, '被牠踏地的震波震倒了！', { snd: ['stag_crack', 0.7, 1] }); const hit = [], N = low() ? 7 : 9, st = low() ? 2.3 : 1.8;
  for (let i = 0; i < N; i++) { const d = 5 + i * st, w = R(-0.3, 0.3), x = n.x + F.x * d + F.z * w, z = n.z + F.z * d - F.x * w; if (W.hitsSolid(x, z, 0.35) || W.obstacleH(x, z, 0.45) > 1.5) break; SP.push({ n, F, x, z, i, hit, def: u.rig.def, yaw: atan2(F.x, F.z), k: R(0.78, 1.02) * (i === N - 1 ? 1.2 : 1), t: -(0.5 + i * 0.085) }); }
}

/* ---------- 衝刺 ---------- */
function charge(n, u, a, A, dt) {
  const r = u.rig, F = fwd(n), V = VF();
  if (A.t < WIND) { const c = (A.t - 0.26) / 0.52, q = c - floor(c), k = floor(c); if (c > 0 && a.sn !== k) { a.sn = k; snd('stag_snort', n, { v: 0.95, r: R(0.92, 1.08), must: true, far: 70 }); steam(n, u, 1, 4); } if (c > 0 && q > 0.52 && (a.dT = (a.dT || 0) - dt) <= 0 && u.dP < 60) { a.dT = 0.06; const o = BM.local(r, A.side * 0.4, 0.15, lerp(1.95, 0.1, (q - 0.5) * 2)); bits(o.x, o.y, o.z, -F.x * 5, -F.z * 5, 4, 0x4a4038, 0x342c26, 2.2); if (V && V.puff) V.puff('dust', { x: o.x, y: o.y + 0.1, z: o.z, vx: -F.x * R(2, 4), vy: R(0.4, 1), vz: -F.z * R(2, 4), life: R(0.6, 1.1), s0: 0.25, s1: 1.2, a0: 0.42, a1: 0, c0: 0x8a8070, c1: 0x6a6258, drag: 2 }); } return 0; }
  if (!a.go) { a.go = { x: n.x, z: n.z }; a.v = 2; a.hit = []; BS.stats.charge = (BS.stats.charge || 0) + 1; snd('stag_cry', n, { v: 1, r: 1.25, must: true, far: 95 }); X.NOI(n.x, n.z, 50); }
  a.v = A.run === undefined ? min(VMAX, a.v + dt * 12) : max(0, a.v - dt * 15); const mv = a.v * dt, stop = () => { if (A.run === undefined) A.run = A.t; };
  const h = { x: n.x + F.x * (4.6 + mv), z: n.z + F.z * (4.6 + mv) }, hx = h.x, hz = h.z; W.collide(h, 0.8); const bx = h.x - hx, bz = h.z - hz, back = bx * F.x + bz * F.z, lat = bx * F.z - bz * F.x; // 角前面有沒有東西：正面撞上去就暈，擦到邊就滑開
  if (back < -max(0.05, abs(lat) * 0.5) && W.obstacleH(hx, hz, 1.1, true) > 1.5) { if (a.v > 6) return crash(n, u, A, hx, hz); a.v = 0; stop(); } else if (lat) { const k = clamp(lat, -3 * dt, 3 * dt); n.x += F.z * k; n.z -= F.x * k; }
  const ox = n.x, oz = n.z; if (X.blockedAt(n, u, n.x + F.x * (5 + mv), n.z + F.z * (5 + mv)) || X.blockedAt(n, u, n.x + F.x * mv, n.z + F.z * mv)) { a.v = 0; stop(); } else { n.x += F.x * mv; n.z += F.z * mv; W.collide(n, u.rad); if (a.v > 6 && (n.x - ox) * F.x + (n.z - oz) * F.z < mv * 0.3) return crash(n, u, A, n.x + F.x * 2, n.z + F.z * 2); }
  if (a.v > 3) ram(n, u, a, F);
  if (hyp(n.x - a.go.x, n.z - a.go.z) > LEN || A.t > WIND + 3) stop(); if (A.run !== undefined && A.t > A.run + 1.1) r.act = null; if (A.run !== undefined && a.v > 2 && (a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.05; for (const f of r.feet) if (!f.L.hind) dust(f.x, f.z, 2, 2); }
  if (u.see && u.dP < 60 && (a.fT = (a.fT || 0) - dt) <= 0) { a.fT = low() ? 0.1 : 0.05; const o = r.at('fire0', [R(-0.3, 0.3), R(4.1, 4.9), R(-0.6, 0.2)], O3); flame(o.x, o.y, o.z, F.x * a.v * 0.3, R(0.2, 1), F.z * a.v * 0.3, R(0.3, 0.5), R(0.4, 0.7)); }
  return a.v;
}
function ram(n, u, a, F) {
  const p = P(), sx = F.z, sz = -F.x, sideOf = o => (o.x - n.x) * sx + (o.z - n.z) * sz > 0 ? 1 : -1;
  for (const [d, r] of [[4.9, 1.7], [2.6, 1.5], [0.4, 1.3]]) area(n, n.x + F.x * d, n.z + F.z * d, r, o => { if (a.hit.includes(o)) return; a.hit.push(o); const s = sideOf(o); X.fling(o, F.x * 0.75 + sx * s * 0.6, F.z * 0.75 + sz * s * 0.6, R(8, 11), R(6, 9), R(70, 110), n); }, () => { if (a.hit.includes('player')) return; a.hit.push('player'); const s = sideOf(p.veh || p); hitPlayer(n, 36, F.x * 0.7 + sx * s * 0.7, F.z * 0.7 + sz * s * 0.7, 10, '被牠的角頂飛了！'); if (p.veh) { u.carT = G.t + 1; a.v *= 0.7; } }, v => {
    if (a.hit.includes(v) || v.driver === 'player') return; a.hit.push(v); const s = sideOf(v); u.carT = G.t + 1; if (v.spec.turret) { a.v *= 0.35; X.shoveCar(v, F.x, F.z, 4, 200); return; } X.shoveCar(v, F.x * 0.72 + sx * s * 0.7, F.z * 0.72 + sz * s * 0.7, v.spec.big ? 5 : 10, 160); a.v *= v.spec.big ? 0.5 : 0.8; Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - F.x, 1.2, v.z - F.z, 'spark', low() ? 7 : 15, 7); G.shake = max(G.shake, 0.5 * sat(1 - u.dP / 28)); });
}
function crash(n, u, A, hx, hz) {
  const F = fwd(n), gy = X.surf(n.x, n.z); u.atk = null; u.rig.play('crash', 2.8, { side: A.side }); u.stunT = 2.75; u.daze = G.t + 2.75; u.cd = max(u.cd, 3.4); BS.stats.wall = (BS.stats.wall || 0) + 1; snd('stag_crack', n, { v: 1, r: 0.75, must: true, far: 100 }); snd('stag_hurt', n, { v: 0.9, r: 0.85, must: true, far: 80 }); Sfx.boom(Sfx.vol(hx, hz) * 0.6); G.shake = max(G.shake, 0.8 * sat(1 - u.dP / 42)); X.NOI(hx, hz, 40);
  dust(hx, hz, 20, 5, 0x9a948a); bits(hx - F.x, gy + 3, hz - F.z, -F.x * 4, -F.z * 4, 18, 0x9c9489, 0x6e675e, 2.4); bits(hx - F.x, gy + 3.4, hz - F.z, -F.x * 3, -F.z * 3, 14, 0x6f5f4c, 0x473b2e, 2); if (u.dP < 60) tip1('stagdaze', '牠的角卡住了！快打牠肋骨裡的鬼火！'); return 0;
}

BS.add({
  id: 'stag', name: '枯角巨鹿', cls: 'giant', hp: 5600, rad: 1.0, run: 4.6, walk: 1.7, turn: 1.15, scare: 60, drop: [2600, 5000], dropR: 5, hold: 5.2, rd: 95, stag: 430, stagCd: 7, stagD: 1.3, fall: [5, 1.5], poolT: 2.8, body: [[1.1, 1.0], [-1.7, 0.95], [2.8, 0.6]],
  warn: ['枯角巨鹿來了', '牠用蹄刨地就是要衝過來：往旁邊閃。打肋骨裡的鬼火最痛'], glow: [1, 1, 1], emit: [1.15, 1.15, 1.15],
  s: { hurt: ['stag_hurt', 1, 0.8], die: ['stag_cry', 0.76, 1], warn: ['stag_cry', 0.95, 0.55], groan: [['stag_snort', 0.9], ['stag_chime', 1], ['stag_creak', 0.8], ['stag_cry', 0.85]] }, snd: S0, step: BS.thump(0.7, { snd: ['stag_creak', 1, 0.2], f: 230 }),
  pm: { head: 1.25, torso: 0.7, weak: 2.5, tent: 0.3, armL: 0.6, armR: 0.6, legL: 0.6, legR: 0.6 }, noStag: (n, u) => u.stunT > 0, noHole: part => part === 'tent' || part === 'weak' || part === 'head',
  onHit(n, u, part) { if (part === 'weak') u.rig.st.fk = 1.7; return u.daze > G.t ? 1.35 : 1; },
  hitFx(n, u, part, x, y, z, dx, dz, dmg) {
    if (part === 'tent') { BS.hitStone(n, x, y, z, dx, dz, 0x7a6a56, 0x4a3e31); bits(x, y, z, -dx * 2, -dz * 2, 4, 0x6f5f4c, 0x473b2e, 1.2); }
    else if (part === 'weak') { for (let i = 0; i < (low() ? 3 : 8); i++) { flame(x, y, z, -dx * R(1, 3.4) + R(-1, 1), R(0.2, 2.6), -dz * R(1, 3.4) + R(-1, 1), R(0.25, 0.5)); if (i % 2) mote(x, y, z, -dx * 2 + R(-1.5, 1.5), R(0.5, 3), -dz * 2 + R(-1.5, 1.5), 0.08, R(0.6, 1.1)); } if (!(u.wpT > G.t)) { u.wpT = G.t + 0.35; snd('stag_pop', n, { v: 0.45, r: 1.35, far: 45 }); } }
    else if (part === 'head') { BS.hitStone(n, x, y, z, dx, dz, 0xd6cdb6, 0x9a917c); bits(x, y, z, -dx * 2, -dz * 2, 3, 0xd2c8b0, 0x9a917c, 1.4); }
    else { BS.gush(n, x, y, z, dx, dz, min(60, dmg * 0.5)); if (!low()) BS.hitStone(n, x, y, z, dx, dz, 0x7a6b58, 0x54493c); }
  },
  attacks: [
    { k: 'sweep', dur: 2.4, min: 0, max: 7, face: 1.0, cd: [1.2, 2.4], own: [2.4, 4], w: 3, lock: 0.38, turn: [0.38, 1.3], tip: '枯角巨鹿把頭拉到旁邊了，角要橫掃過來——往後退！', tick(n, u, a, A, dt) { cue(a, A, [[0.12, 'snort', n, 0.95, 0.9], [0.42, 'chime', n, 1, 1.1]]); if (A.u > 0.4 && A.u < 0.62 && u.see && u.dP < 50 && (a.dT = (a.dT || 0) - dt) <= 0) { a.dT = 0.04; for (const k of ['antL1', 'antR1']) { const o = u.rig.pt(k, O3), g = X.surf(o.x, o.z), V = VF(); if (o.y - g < 3.2 && V && V.puff) V.puff('dust', { x: o.x, y: g + 0.25, z: o.z, vx: R(-1, 1), vy: R(0.3, 1.2), vz: R(-1, 1), life: R(0.6, 1), s0: 0.3, s1: 1.2, a0: 0.38, a1: 0, c0: 0x8a8070, c1: 0x6a6258, drag: 1.8 }); } } return 0; },
      hits: [[0.5, (n, u, a, A) => BS.sweep(n, 6.9, A.side, 27, 8, '被牠的角掃飛了！', 1.25, 4)]] },
    { k: 'charge', dur: 6.4, min: 10, max: 30, face: 0.5, cd: [1.4, 2.6], own: [8, 12], first: [1, 3], w: 3, los: true, turn: [0.21, 1.1], lock: 0.21, tick: charge, tip: '枯角巨鹿在刨地，要衝過來了——往旁邊閃！' },
    { k: 'wisps', dur: 2.8, min: 9, max: 34, face: 1.2, cd: [1.6, 2.8], own: [13, 18], first: [3, 6], w: 2.4, lock: 0.3, when: n => WS.filter(w => w.n === n).length < 1, tip: '燈籠裡的鬼火會追人：跑開，或是把它打掉！', tick(n, u, a, A) { cue(a, A, [[0.1, 'creak', n, 0.9, 0.8], [0.2, 'chime', n, 1, 0.9, 70]]); return 0; }, hits: [[0.4, (n, u) => wisp(n, u, 0)], [0.49, (n, u) => wisp(n, u, 1)], [0.58, (n, u) => wisp(n, u, 2)]] },
    { k: 'stomp', dur: 2.7, min: 4, max: 19, face: 0.7, cd: [1.6, 3], own: [5.5, 8.5], first: [1, 4], w: 2.4, lock: 0.42, tip: '地面裂開的地方會刺出樹根，往旁邊跑！', tick(n, u, a, A) { cue(a, A, [[0.08, 'cry', n, 0.9, 1.35, 80]]); return 0; }, hits: [[0.465, slam]] }
  ],
  test(n, u, k) { if (k !== 'wisps') return; const p = P(), F = fwd(n); n.x = p.x - F.x * 10.5; n.z = p.z - F.z * 10.5; }, // 只有測試用：鬼火飛得慢，站近一點才等得到
  onMake(n, u) { const r = u.rig, m = u.inst.mat.userData.u; r.emU = m.uEmK; r.inst0 = u.inst; halo(u); },
  each(n, u) { // 看到人先長長地叫一聲，之後隔很久才再叫；平常走路角上的風鈴偶爾響
    if ((u.chT = u.chT === undefined ? G.t + R(2, 6) : u.chT) < G.t) { u.chT = G.t + R(5, 11); snd('stag_chime', n, { v: 0.5, r: R(0.9, 1.1), far: 45 }); }
    if (u.yell === undefined) u.yell = G.t + R(0.4, 1.5); const t = u.tgt; if (u.only || !t || u.atk || u.stunT > 0 || u.yell > G.t || !X.canHurt(t)) return; const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (d < 11 || d > 55) return; u.yell = G.t + R(28, 48); go(n, u, 'bellow', 2.8); snd('stag_cry', n, { v: 1, must: true, far: 110 }); X.NOI(n.x, n.z, 60);
  },
  fx(n, u, dt, q, V) { // 肋骨裡竄出來的火苗、飄起來的光點、鼻孔的白氣、角上掉下來的枯葉
    const r = u.rig, A = r.act, k = r.st.fk || 0; if (u.dP > 60) return; if ((u.fT = (u.fT || 0) - dt) <= 0) { u.fT = (0.11 - 0.045 * min(1, k)) / q; const o = r.at('fire0', [R(-0.18, 0.18), R(4.1, 4.75), R(-0.4, 0.6)], O3); flame(o.x, o.y, o.z, R(-0.25, 0.25), R(0.6, 1.5), R(-0.25, 0.25), R(0.2, 0.34) * (1 + 0.4 * k), R(0.35, 0.65)); }
    if (Math.random() < dt * (2.4 + 5 * k) * q) { const s = Math.random() < 0.5 ? 1 : -1, o = r.at('fire0', [s * 0.4, R(4.1, 4.9), R(-0.4, 0.6)], O3), c = cos(n.yaw), z = sin(n.yaw); mote(o.x, o.y, o.z, c * s * R(0.2, 0.8), R(0.3, 1), -z * s * R(0.2, 0.8), R(0.05, 0.09), R(1, 2)); }
    if ((u.stT = (u.stT || 0) - dt) <= 0 && u.dP < 40) { u.stT = A && (A.k === 'bellow' || A.k === 'crash') ? 0.2 : r.st.v > 5 ? 0.5 : R(2, 3.4); steam(n, u, A && A.k === 'bellow' ? 1.3 : 0.5, 2); }
    if (A && A.k === 'wisps' && A.u > 0.12 && A.u < 0.62 && Math.random() < dt * 30 * q) { const o = lanAt(r, Math.random() * 3 | 0, O3); mote(o.x, o.y, o.z, R(-1.2, 1.2), R(-0.4, 1.2), R(-1.2, 1.2), 0.08, R(0.5, 0.9)); }
    if (Math.random() < dt * (r.st.v > 0.5 || A ? 1.3 : 0.4) * q) { const o = r.pt(Math.random() < 0.5 ? 'antL1' : 'antR1', O3); V.puff('dust', { x: o.x + R(-0.8, 0.8), y: o.y + R(-0.6, 0.8), z: o.z + R(-0.8, 0.8), vx: R(-0.5, 0.5), vy: R(-0.6, -0.2), vz: R(-0.5, 0.5), life: R(2, 3.4), s0: 0.05, s1: 0.05, a0: 0.9, a1: 0.6, c0: 0x6a5a3a, c1: 0x4a3f2a, grav: 0.5, drag: 1.2, ground: true }); }
  }
});
G.onTick.push(dt => { if (WS.length) wispTick(dt); if (SP.length) rootTick(dt); for (const n of BS.list()) if (n.und.id === 'stag' && n.und.halo && !n.removed) haloTick(n.und); });
const wipe = () => { for (const w of WS.slice()) gone(w); for (const s of SP) { if (s.cr) { G.scene.remove(s.cr); s.cr.material.dispose(); } if (s.o) { G.scene.remove(s.o); POOL.free.push(s.o); } } SP.length = 0; }, c0 = BS.clearFx; BS.clearFx = function () { wipe(); return c0.apply(this, arguments); }; BS.stagX = { WS, SP, burst };
})();
