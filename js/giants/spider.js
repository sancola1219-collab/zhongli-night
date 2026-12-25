'use strict';
/* 鋼筋屍蛛（spider）：工地的屍體、鋼筋和預拌車的攪拌桶長在一起。模型在 tools/undead/giants/spider.js，走路用 js/giants/legs.js。
   招式：
     stab  前面兩隻腳輪流往下刺（舉起來抖一下才刺，地上先有影子，第二下會重新瞄準一次）
     snap  整隻壓下來用大顎剪（躲到牠肚子底下也剪得到）
     spew  肚子翹到頭上，攪拌桶加速，噴出好幾團水泥漿；地上一灘一灘，踩到走不動，慢慢變乾、變硬
     cable 嘴裡的鋼索甩出去，鉤到人就拉回嘴邊（可以掙脫）
     leap  整隻壓低，彈起來砸在你站的地方（落點有影子）
     threat（不傷人）第一次看到你：前腳舉高張開、大顎喀喀兩聲
   弱點：桶子裡發紅、會跳的肉——桶口和鐵皮破掉的兩個洞（weak）；還有頭（head）。腳是鋼筋，打了只有火星。
   戴黃色安全帽的屍體（cor、corh、cora、corf）平常趴在桶子上，肚子翹起來時會被擠到右前方。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.legs) return;
const { clamp, lerp, sat, smooth, angd, rnd } = BM.u, { mul, axang } = BM.m, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, atan2 = Math.atan2;
const SPEW = [0.35, 0.405, 0.46, 0.515, 0.57, 0.625, 0.68], TK = [0, 0, 0, 0]; /* 每一團水泥漿噴出去的時候 */ const AX = new Float64Array(9), TM = new Float64Array(9), H1 = {}, H2 = {}, H3 = {}, pulse = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u));

/* ================= 動作 ================= */
/* 一隻前腳去刺：t0 開始舉、t1 舉到最高（之後發抖）、t2 開始刺、t3 刺到地上、t4 拔出來 */
function spear(r, X, A, nm, t0, t1, t2, t3, t4, aim) {
  const u = A.u, f = r.feet.find(q => q.nm === nm); if (!f || u < t0 || u > t4 + 0.02) return 0; const w = smooth(t0, t0 + 0.045, u) * (1 - smooth(t4, t4 + 0.02, u)), up = smooth(t0, t1, u), go = u < t2 ? 0 : Math.pow(sat((u - t2) / (t3 - t2)), 1.8), tr = u > t1 - 0.03 && u < t2 ? 1 : 0;
  const D = max(2.6, hyp(aim.x - r.x, aim.z - r.z)), a = angd(atan2(aim.x - r.x, aim.z - r.z) - r.yaw), T = BM.legLocal(r, f.sd * 1.25 + sin(a) * 2.6, 6.5, 1.9 + cos(a) * min(2.4, D * 0.3), H1), gy = r.gy(aim.x, aim.z) - 0.14 * r.s;
  let x = lerp(f.x, T.x, up), z = lerp(f.z, T.z, up), y = lerp(f.y, T.y, smooth(t0, lerp(t0, t1, 0.8), u)) + tr * sin(A.t * 41) * 0.05; x = lerp(x, aim.x, go); z = lerp(z, aim.z, go); y = lerp(y, gy, go);
  (X.leg = X.leg || {})[nm] = { x, y, z, w, lean: 0.5 * up * (1 - go) + 0.22 * go }; return { up: up * (1 - go), go: go * (1 - smooth(t4 - 0.06, t4, u)) };
}
const front = (r, A) => A.aim || BM.legLocal(r, 0, 0, 6.2, H3);
const ctl = BM.legs({
  f: v => 0.36 + 0.15 * v, lift: 1.05, stride: 1.05, bob: 0.09, thud: 0.6, tar: [0.08, 0.1], pole: 0.3, coxK: 0.75, coxMax: 0.95, fidget: [1.2, 3], tuck: [0.5, 0.42, 0], deadH: 1.36, deadPit: 0.06, deadRol: 0.1, curl: 1.45, limp: 1.2, kneeR: 0.62, sprawl: [[1.12, 4.7, 0.75, 1.9], [1.5, 5.1, -0.55, 1.75], [1.95, 5.0, 0.6, 1.8], [2.5, 4.6, -0.7, 1.9]],
  init(r) { Object.assign(r.st, { spin: 0, spV: 0.2, abd: 0, abdV: 0, ly: 0, lp: 0, jw: 0, glow: 1, scan: rnd(0, 9), hw: 0, twT: rnd(1, 4), tw: 0 }); r.hook = { x: 0, y: 0, z: 0, s: 0 }; },
  idle(r, X, dt) { // 沒事：慢慢轉頭看、大顎抽動、桶子偶爾自己轉半圈
    const st = r.st; X.abd = 0.03 * sin(st.t * 0.9); X.jawT = 0.12 + 0.06 * sin(st.t * 1.1); X.spin = 0.12 + 0.5 * X.wk; if ((st.twT -= dt) <= 0) { st.twT = rnd(2.5, 6); st.tw = 1; } st.tw = max(0, st.tw - dt * 1.6); X.jawT += 0.35 * Math.pow(max(0, sin(st.tw * PI * 2)), 2); if (st.tw > 0) X.spin += 1.6 * st.tw;
  },
  act(r, A, X, dt) {
    const u = A.u, k = A.k;
    if (k === 'stab') {
      const s1 = (A.side || 1) > 0 ? 'L0' : 'R0', s2 = s1 === 'L0' ? 'R0' : 'L0', q1 = spear(r, X, A, s1, 0.03, 0.24, 0.35, 0.385, 0.5, front(r, A)), q2 = spear(r, X, A, s2, 0.44, 0.59, 0.685, 0.72, 0.83, A.aim2 || front(r, A)), e = s1 === 'L0' ? 1 : -1;
      const up1 = q1 ? q1.up : 0, up2 = q2 ? q2.up : 0, g1 = q1 ? q1.go : 0, g2 = q2 ? q2.go : 0, up = up1 + up2, go = g1 + g2; X.fwd += -0.6 * up + 0.75 * go; X.pit += -0.13 * up + 0.15 * go; X.h += 0.25 * up - 0.5 * go; X.rol += (up1 - up2) * e * 0.09 - (g1 - g2) * e * 0.07; X.side += -(up1 - up2) * e * 0.35; X.yaw += (up1 - up2) * e * 0.1 - (g1 - g2) * e * 0.12; X.jawT = 0.25 + 0.4 * up; X.abd = -0.12 * up + 0.16 * go; X.hold = u > 0.02 && u < 0.86;
    } else if (k === 'snap') { // 前半身抬起來、大顎張開 → 整隻撲下去剪 → 咬住甩兩下 → 慢慢撐起來
      const up = pulse(u, 0, 0.26, 0.36, 0.42), dn = smooth(0.37, 0.45, u) * (1 - smooth(0.62, 0.94, u)), sh = pulse(u, 0.46, 0.5, 0.6, 0.66) * sin(A.t * 17); X.pit += -0.24 * up + 0.36 * dn; X.h += 0.45 * up - 1.95 * dn; const o = front(r, A), D = clamp(hyp(o.x - r.x, o.z - r.z) / r.s, 1.6, 5.2); /* 人在多遠就撲多遠，大顎剛好落在人身上（不往前撲的話落在 1.95 公尺） */ X.fwd += -0.75 * up + (D - 1.95) * smooth(0.345, 0.44, u) * (1 - smooth(0.62, 0.95, u)); X.yaw += sh * 0.09; X.rol += sh * 0.05; X.jawT = max(0.12, pulse(u, 0.04, 0.24, 0.42, 0.45) * 1.15); X.jawF = u > 0.36; X.abd = 0.1 * up - 0.2 * dn; X.hold = u < 0.9;
      for (const nm of ['L0', 'R0']) { const f = r.feet.find(q => q.nm === nm), q = pulse(u, 0.05, 0.24, 0.35, 0.44); if (q > 0) { const T = BM.legLocal(r, f.sd * 3.6, 5.0 + 0.2 * sin(A.t * 9 + f.sd), 4.6, f.sd > 0 ? H1 : H2); (X.leg = X.leg || {})[nm] = { x: lerp(f.x, T.x, q), y: lerp(f.y, T.y, q), z: lerp(f.z, T.z, q), w: smooth(0.05, 0.1, u) * (1 - smooth(0.42, 0.46, u)), lean: 0.4 * q }; } }
    } else if (k === 'spew') { // 頭壓低、肚子翹到頭上，一下一下往外噴
      const q = pulse(u, 0.02, 0.24, 0.74, 0.96), wind = pulse(u, 0.05, 0.26, 0.315, 0.355), thr = pulse(u, 0.315, 0.355, 0.7, 0.86); let kick = 0; for (const h of SPEW) { const t = (u - h) * (A.dur || 3.3); if (t > -0.03) kick = max(kick, t < 0.02 ? (t + 0.03) / 0.05 : Math.exp(-(t - 0.02) * 15)); } kick *= u < 0.8 ? 1 : 0;
      const w = thr * sin((u - 0.35) / 0.35 * 2 * PI); X.pit += 0.1 * q - 0.2 * wind + 0.27 * thr - 0.05 * kick; X.h += -0.5 * q + 0.35 * wind - 0.45 * thr - 0.24 * kick; X.fwd += -0.35 * q - 0.75 * wind + 0.55 * thr - 0.32 * kick; X.yaw += 0.07 * w; X.rol += -0.05 * w; X.abd = 1.3 * q - 0.12 * wind + 0.42 * thr; X.abdK = 0.17 * kick; X.abdY = 0.26 * w; X.spin = 0.4 + 9.5 * pulse(u, 0.05, 0.3, 0.68, 0.98); X.jawT = 0.25 + 0.3 * q + 0.35 * kick; X.jawF = kick > 0.3; X.hold = u < 0.9; X.headUp = 0.3 * q + 0.25 * wind - 0.12 * thr; X.shk = 0.02 * pulse(u, 0.1, 0.3, 0.68, 0.8); X.hot = pulse(u, 0.05, 0.3, 0.7, 0.95);
    } else if (k === 'cable') { // 頭往後仰、大顎張開 → 鉤子射出去 → 身體跟著一頓、往回拉
      const fire = A.fire === undefined ? 0.3 : A.fire, up = pulse(u, 0.02, 0.22, fire - 0.01, fire + 0.035), go = smooth(fire, fire + 0.04, u) * (1 - smooth(fire + 0.08, fire + 0.22, u)), pull = pulse(u, fire + 0.12, fire + 0.24, 0.8, 0.95); X.pit += -0.3 * up + 0.2 * go - 0.19 * pull; X.fwd += -0.55 * up + 0.75 * go - 0.85 * pull; X.h += 0.25 * up - 0.4 * go - 0.45 * pull; { const s = up * sin(A.t * 11); X.rol += 0.03 * s; X.yaw += 0.03 * s; } X.jawT = 0.2 + 0.85 * pulse(u, 0.05, 0.2, 0.82, 0.9); X.headUp = 0.62 * up - 0.18 * go + 0.2 * pull; X.abd = 0.1 * up - 0.16 * pull; X.hold = u < 0.9; X.cable = 1; if (A.got) { const s = sin(A.t * 11) * pull; X.yaw += s * 0.035; X.fwd += abs(s) * 0.12; }
    } else if (k === 'leap') { // 壓低 → 腳一蹬 → 腳收起來 → 落地前往下伸 → 砸下去、撐住、慢慢站起來
      const t0 = 0.28, t1 = 0.66, q = sat((u - t0) / (t1 - t0)), cr = smooth(0.02, 0.2, u) * (1 - smooth(t0 - 0.045, t0, u)), sq = smooth(t1 - 0.004, t1 + 0.02, u) * (1 - smooth(t1 + 0.07, 0.95, u)); const psh = pulse(u, t0 - 0.06, t0 - 0.004, t0 + 0.03, t0 + 0.11); X.h += -1.75 * cr - 1.5 * sq + 1.35 * psh; X.pit += 0.1 * cr - 0.26 * pulse(u, t0 - 0.02, t0 + 0.04, t0 + 0.12, t0 + 0.2) + 0.2 * pulse(u, t0 + 0.18, t0 + 0.28, t1, t1 + 0.06); X.fwd += -0.4 * cr; X.lift = 4.7 * 4 * q * (1 - q); X.air = pulse(u, t0 + 0.012, t0 + 0.055, t1 - 0.05, t1 - 0.004); { /* 腳：剛離地拖在後面 → 往前張開 → 落地前往下伸 */ const m = smooth(t0 + 0.05, t0 + 0.2, u), d = smooth(t1 - 0.2, t1 - 0.05, u); X.tuckF = f => { const k = f.k / 3, o = TK; o[0] = lerp(lerp(0.95, 1.22 - 0.12 * k, m), 1.0, d); o[1] = lerp(lerp(1.12, 0.3 + 0.42 * k, m), 1.04, d); o[2] = lerp(lerp(-1.3, 1.15 - 0.95 * k, m), 0.15, d); o[3] = f.sd * m * (1 - d) * (f.k === 0 ? -0.05 : 0.1 * (f.k - 1)); return o; }; } X.abd = 0.32 * cr - 0.3 * pulse(u, t0, t0 + 0.06, t0 + 0.2, t0 + 0.3) + 0.22 * pulse(u, t0 + 0.2, t0 + 0.3, t1, t1 + 0.1); X.jawT = 0.2 + 0.6 * pulse(u, 0.12, 0.26, t1, t1 + 0.05); X.hold = u < 0.9; X.shk = 0.02 * cr;
    } else if (k === 'stagger') { // 被打到站不穩：猛地一沉、往後退、抬一隻前腳擋、桶子甩過頭，再慢慢撐回來（基本的晃動 legs.js 已經有）
      const q = pulse(u, 0, 0.09, 0.3, 0.9), bk = A.back || 1, e = A.side || 1, w = sin(A.t * 12) * Math.exp(-A.t * 2.4); X.h -= 0.85 * q; X.pit += -0.15 * q * bk + 0.07 * w; X.rol += e * 0.11 * q + 0.08 * w; X.fwd -= 0.75 * q * bk; X.side += e * 0.5 * q; X.yaw += e * 0.12 * q; X.jawT = 0.15 + 0.95 * pulse(u, 0, 0.07, 0.32, 0.7); X.abd = -0.22 * q + 0.35 * w; X.spin = 0.2 + 3.5 * q; X.headUp = 0.28 * q; X.hold = u < 0.55;
      const nm = e > 0 ? 'R0' : 'L0', t = r.feet.find(z => z.nm === nm), g = pulse(u, 0.03, 0.17, 0.42, 0.62); if (t && g > 0) { const T = BM.legLocal(r, t.sd * 2.4 + 0.3 * sin(A.t * 9), 5.0, 3.6, H1); (X.leg = X.leg || {})[nm] = { x: lerp(t.x, T.x, g), y: lerp(t.y, T.y, g), z: lerp(t.z, T.z, g), w: smooth(0.03, 0.08, u) * (1 - smooth(0.6, 0.64, u)), lean: 0.45 * g }; }
    } else if (k === 'threat') { // 示威：前腳舉高張開，大顎喀、喀
      const q = pulse(u, 0.02, 0.26, 0.74, 0.96), c = max(pulse(u, 0.3, 0.38, 0.4, 0.43), pulse(u, 0.5, 0.58, 0.6, 0.63)); X.pit -= 0.27 * q; X.h += 0.25 * q; X.fwd -= 0.7 * q; X.jawT = 0.12 + 1.0 * c; X.jawF = true; X.abd = -0.15 * q; X.headUp = 0.12 * q; X.hold = u < 0.92; X.shk = 0.012 * q;
      for (const nm of ['L0', 'R0']) { const f = r.feet.find(z => z.nm === nm), b = smooth(0.03, 0.1, u) * (1 - smooth(0.86, 0.9, u)), T = BM.legLocal(r, f.sd * (3.7 + 0.2 * sin(A.t * 5)), 6.7 + 0.25 * sin(A.t * 6 + f.sd), 3.7, f.sd > 0 ? H1 : H2); (X.leg = X.leg || {})[nm] = { x: lerp(f.x, T.x, q), y: lerp(f.y, T.y, q), z: lerp(f.z, T.z, q), w: b, lean: 0.55 * q }; }
    }
  },
  extra(r, X, dt, chain, b) {
    const st = r.st, L = r.loc, A = r.act, dead = X.dead;
    /* 頭：看著目標，前半身也跟著轉一點 */
    let wy = 0.16 * sin(st.t * 0.43 + st.scan) + 0.08 * sin(st.t * 1.1 + st.scan), wp = 0.04 * sin(st.t * 0.7); const T = r.look; if (T && !dead) { const h = r.at('head', [0, 4.3, 1.85], H1), d = hyp(T.x - r.x, T.z - r.z); wy = clamp(angd(atan2(T.x - r.x, T.z - r.z) - r.yaw - X.yaw), -0.95, 0.95) * smooth(0.6, 2.5, d); wp = clamp(atan2(h.y - T.y, max(1.5, d - 2)) * 0.62, -0.5, 0.55); }
    if (dead) { wy = 0.25 * st.fs * dead; wp = 0.16 * dead + 0.14 * smooth(0.5, 2.8, X.tl) * dead; } const kk = min(1, dt * 5); st.ly += (wy - st.ly) * kk; st.lp += (wp - (X.headUp || 0) - X.pit * 0.6 - st.lp) * kk; L[b.spine1 * 3] = st.ly * 0.35; L[b.spine1 * 3 + 1] = st.lp * 0.3; L[b.head * 3] = st.ly * 0.55; L[b.head * 3 + 1] = st.lp * 0.7; L[b.head * 3 + 2] = st.ly * -0.12 + 0.03 * sin(st.t * 0.8);
    if (X.shk) { L[b.abd * 3] = rnd(-1, 1) * X.shk; L[b.head * 3] += rnd(-1, 1) * X.shk; L[b.head * 3 + 2] += rnd(-1, 1) * X.shk; }
    /* 大顎：X.jawF 剪下去的時候要快 */
    const jw = dead ? 0.55 * dead - 0.3 * smooth(1.2, 3, X.tl) + 0.25 * max(0, sin(clamp((X.tl - 1.7) * 9, 0, PI))) : X.jawT === undefined ? 0.15 : X.jawT; st.jw += (jw - st.jw) * min(1, dt * (X.jawF ? 26 : 9)); const jo = (st.jw + max(0, st.jaw - 0.2) * 0.25) * 0.52 - 0.05; L[b.jawL * 3] = jo; L[b.jawR * 3] = -jo; L[b.jawL * 3 + 1] = L[b.jawR * 3 + 1] = -0.06 + 0.05 * st.jw;
    /* 肚子（攪拌桶）：有重量，會甩、會慢半拍 */
    st.abd = BM.spr(st, 'abd', dead ? -0.12 * dead : (X.abd || 0), 60, 11, dt); L[b.abd * 3] += -st.yr * 0.1 - st.ly * 0.08; L[b.abd * 3] += X.abdY || 0; L[b.abd * 3 + 1] = st.abd + (X.abdK || 0); L[b.abd * 3 + 2] = 0.02 * sin(2 * PI * st.ph) * X.wk; L[b.chute * 3 + 1] = -0.55 * max(0, st.abd - 0.2) + 0.05 * sin(st.t * 1.3); L[b.chute * 3] = 0.06 * sin(st.t * 0.9);
    st.spV += ((dead ? 0 : X.spin || 0.12) - st.spV) * min(1, dt * (dead ? 0.8 : 2.2)); st.spin = (st.spin + st.spV * dt) % (2 * PI); if (dead && st.landed && st.tl < 2.8) st.spin += st.fs * 0.34 * dt * (2.8 - st.tl); // 砸到地上時桶子滾一點點
    /* 戴黃帽的屍體：趴在桶子上跟著晃；肚子翹起來就被擠到右前方，手甩開、頭垂下來 */
    if (b.cor !== undefined) { const ab = st.abd + (X.abdK || 0), co = BM.spr(st, 'co', smooth(0.16, 0.85, st.abd), 70, 10, dt), sm = clamp(ab, -0.3, 0.3) * (1 - sat(co)), wv = clamp((st.abdV || 0) * 0.08, -0.25, 0.25), wb = sin(4 * PI * st.ph) * X.wk; L[b.cor * 3] = 1.75 * co; L[b.cor * 3 + 1] = 0.55 * sm - 0.42 * co - (X.abdK || 0) * 0.5 * co + 0.02 * wb; L[b.cor * 3 + 2] = 0.1 * wv + 0.02 * wb; L[b.corh * 3] = 0.3 * co + wv * 0.4; L[b.corh * 3 + 1] = 0.35 * co + wv + 0.05 * wb + 0.3 * dead + (X.abdK || 0); L[b.corh * 3 + 2] = 0.06 * sin(st.t * 0.7); L[b.cora * 3] = -0.5 * co; L[b.cora * 3 + 1] = -0.7 * co + wv * 0.6; L[b.corf * 3 + 1] = 0.5 * co - wv * 0.8 + 0.04 * wb; }
    /* 桶子裡的肉：慢慢地跳（一秒一下多一點），噴之前鼓起來；死掉停住、縮一點 */
    if (b.heart !== undefined) { st.hb = (st.hb || 0) + dt * (dead ? 0.7 : 1.05 + 0.35 * (X.hot || 0)); const f = st.hb % 1, bt = Math.exp(-Math.pow((f - 0.16) / 0.07, 2)) + 0.6 * Math.exp(-Math.pow((f - 0.42) / 0.09, 2)); st.beat = bt * (dead ? 1 - smooth(0.4, 2.4, X.tl) : 1); r.sc[b.heart] = 1 + 0.065 * st.beat + 0.05 * (X.hot || 0) - 0.05 * dead * smooth(0.4, 2.4, X.tl); st.live = dead ? 1 - smooth(0.3, 2.8, X.tl) : 1; }
    chain[b.drum] = () => { const i = b.drum, D = r.def.meta.drum, x = D[1][0] - D[0][0], y = D[1][1] - D[0][1], z = D[1][2] - D[0][2], l = hyp(x, y, z); r.inheritRaw(i); axang(AX, 0, x / l, y / l, z / l, st.spin); for (let q = 0; q < 9; q++) TM[q] = r.R[i * 9 + q]; mul(r.R, i * 9, TM, 0, AX, 0); r.done[i] = 1; };
    /* 嘴裡的鋼索（好幾節）：平常垂著甩；出招時鉤子先在臉前面甩一圈 → 射出去時整條往上拱、有波浪往前跑 → 往回拉才繃直，微微抖 */
    const K = st.ropes.find(q => q.nm === 'hk'); if (K) chain[K.ids[0]] = () => {
      BM.rope(r, K, dt); const P = K.P, n = K.ids.length, i0 = K.ids[0], R = r.R, Q = r.p, ax = Q[i0 * 3], ay = Q[i0 * 3 + 1], az = Q[i0 * 3 + 2]; let w = 0, o = null; if (!dead && X.cable && A) { o = hookAt(r, A, ax, ay, az); w = o.w; r.hook.s = o.s; st.hx = o.x; st.hy = o.y; st.hz = o.z; } else r.hook.s = 0; st.hw = w;
      if (w > 0) {
        const dx = st.hx - ax, dy = st.hy - ay, dz = st.hz - az, l = hyp(dx, dy, dz) || 1, lh = hyp(dx, dz) || 1, nx = -dz / lh, nz = dx / lh, t = A.t, amp = o.s === 1 ? 1 - o.q * 0.45 : 0, bow = o.s === 1 ? min(1.7, l * 0.13) : o.s === 2 ? (A.got ? -0.012 : -0.035) * l : 0, sh = o.s === 2 && A.got ? 0.035 : 0;
        const pt = (k, out) => { const q = k / n, e = sin(PI * q); if (o.s === 0) { swing(r, o.f - 0.75 * (1 - q), Math.pow(q, 0.8), ax, ay, az, out); } else { const v = sin(q * 11 - t * 34) * 0.3 * amp * e, g = e * bow + v * 0.5; out[0] = ax + dx * q + nx * (v + sh * sin(t * 47 + q * 20) * e); out[1] = ay + dy * q + g + sh * sin(t * 41 + q * 17) * e; out[2] = az + dz * q + nz * (v + sh * sin(t * 47 + q * 20) * e); } const j = k * 3; for (let a = 0; a < 3; a++) out[a] = lerp(P[j + a], out[a], w); out[1] = max(r.gy(out[0], out[2]) + 0.05, out[1]); return out; };
        let a = [ax, ay, az], c = [0, 0, 0]; for (let k = 0; k < n; k++) { const i = K.ids[k]; pt(k + 1, c); if (k) { const pi = r.def.par[i]; for (let q = 0; q < 9; q++) R[i * 9 + q] = R[pi * 9 + q]; Q[i * 3] = a[0]; Q[i * 3 + 1] = a[1]; Q[i * 3 + 2] = a[2]; } r.aim(i, c[0], c[1], c[2]); r.done[i] = 1; [a, c] = [c, a]; }
        r.hook.x = a[0]; r.hook.y = a[1]; r.hook.z = a[2]; } else { r.hook.x = P[n * 3]; r.hook.y = P[n * 3 + 1]; r.hook.z = P[n * 3 + 2]; }
    };
    /* 眼睛和桶子裡的肉：跟著心跳慢慢明暗，出招前慢慢變亮，死掉慢慢熄 */
    const gl = dead ? 0 : 0.82 + 0.24 * (st.beat || 0) + (A && A.k !== 'stagger' ? 0.3 * smooth(0, 0.25, A.u) * (1 - smooth(0.6, 1, A.u)) : 0); st.glow += (gl - st.glow) * min(1, dt * (dead ? 1.1 : 6)); st.emK = st.glow; if (r.onGlow) r.onGlow(st.glow);
  }
});
/* 甩圈圈：f 轉到哪裡（0＝最上面），k 離嘴巴多遠（0～1）；圈圈在大顎前面，面對前方 */
function swing(r, f, k, ax, ay, az, out) { const c = cos(r.yaw), s = sin(r.yaw), x = sin(f) * 1.75 * k * r.s, y = (cos(f) * 1.45 + 0.2) * k * r.s, z = 1.45 * k * r.s; out[0] = ax + c * x + s * z; out[1] = ay + y; out[2] = az - s * x + c * z; return out; }
/* 鉤子現在在哪裡：s 0＝還在嘴邊甩圈、1＝飛出去、2＝往回拉；w＝鋼索聽話多少（0＝自己垂著）、q 飛了多少、f 圈圈轉到哪。A.fire 進度多少射出去、A.fly 飛幾秒、A.got 鉤到人了（拉慢一點）、A.hold 到底以後停多久、A.back 往回拉幾秒 */
const SW = [0, 0, 0];
function hookAt(r, A, mx, my, mz) {
  const o = hookAt.o, dur = A.dur || 3, a = front(r, A), t = A.t - (A.fire === undefined ? 0.3 : A.fire) * dur, ty = a.y + (A.hookY === undefined ? 1.1 : A.hookY), D = hyp(a.x - mx, a.z - mz), fly = A.fly || clamp(D / 34, 0.14, 0.5), hold = A.hold === undefined ? 0.1 : A.hold, back = A.back || (A.got ? 1.25 : 0.75); o.s = 0; o.w = 0; o.q = 0;
  if (t < 0) { const T0 = 0.78, p = sat(1 + t / T0); if (t < -T0) return o; o.f = 2 * PI * 1.5 * (0.45 * p + 0.55 * p * p) - 3 * PI; o.w = smooth(0, 0.25, p); swing(r, o.f, 1, mx, my, mz, SW); o.x = SW[0]; o.y = SW[1]; o.z = SW[2]; return o; }
  if (t < fly) { const q = t / fly, k = 1 - smooth(0, 0.4, q); swing(r, 0, 1, mx, my, mz, SW); o.s = 1; o.w = 1; o.q = q; o.x = lerp(mx, a.x, q) + (SW[0] - mx) * k; o.z = lerp(mz, a.z, q) + (SW[2] - mz) * k; o.y = lerp(my, ty, q) + (SW[1] - my) * k + sin(PI * q) * 0.6; return o; }
  const q = sat((t - fly - hold) / back), e = A.got ? q * q * (3 - 2 * q) : Math.pow(q, 1.4), gx = lerp(a.x, mx, e * 0.93), gz = lerp(a.z, mz, e * 0.93), g = r.gy(gx, gz); o.s = 2; o.x = gx; o.z = gz; o.y = A.got ? lerp(ty, my - 0.35, smooth(0.55, 1, q)) : max(g + 0.12, lerp(lerp(ty, g + 0.12, smooth(0, 0.12, q)), my - 1.2, smooth(0.62, 1, q))); o.w = 1 - smooth(0.9, 1.25, (t - fly - hold) / back); return o;
}
hookAt.o = { x: 0, y: 0, z: 0, s: 0, w: 0, q: 0, f: 0 };
const LEAP = [0.28, 0.66];
/* 紅光（遊戲和看模型的工具共用）：桶口、兩個破洞、兩顆大眼睛；晚上比較明顯 */
const HQ = {};
function halos(r, L) { const st = r.st, D = r.def, k = (st.live === undefined ? 1 : st.live), nt = 1 - (G.dayF === undefined ? 1 : G.dayF), be = st.beat || 0; if (k < 0.05 || D.bi.heart === undefined) return L; const M = D.meta, wk = M.caps.filter(c => c[4] === 'weak'), put = (b, p, s, o) => { const q = r.at(b, p, HQ); L.push({ k: 0, x: q.x, y: q.y, z: q.z, s: s * r.s, c: 0xff3216, o: o * k * (0.75 + 0.4 * be) }); }; wk.forEach((c, i) => { const m = i ? 0.75 : 1.15; put('drum', c[3], m, 0.13 + 0.3 * nt); put('drum', c[3], m * 2.1, 0.03 + 0.17 * nt); }); for (const e of [1, -1]) put('head', [0.23 * e, 4.52, 2.62], 0.34, 0.06 + 0.3 * nt); return L; }
const haloTex = (k, u, v) => { const m = hyp(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.7); return [a, a, a]; };
BM.reg('spider', { ctl, halos, haloTex, light: [['head', 0xff3a1c, 4.2, 0.36, [0, 4.2, 3.1]], ['drum', 0xff3216, 5.4, 0.7, [0, 5.98, -5.2]]], demo: { leap: { dur: 3, step(r, S) { S.v = S.u > LEAP[0] && S.u < LEAP[1] ? 7 : 0; } }, threat: { dur: 2.6 } } });

/* ================= 行為（遊戲裡才有） ================= */
const BS = G.beasts, W = G.world, E = G.ent, FX = G.fx; if (!BS || !BS.add || !W) return;
const { X, P, R, VF, low, say, snd, fwd, hitPlayer, hurtNpc } = BS.api, gen = G.undeadSnd && G.undeadSnd.gen, r3 = o => ({ x: o.x, y: o.y, z: o.z }), fwdPt = (n, d) => { const F = fwd(n), x = n.x + F.x * d, z = n.z + F.z * d; return { x, y: X.surf(x, z), z }; };

/* ---------- 地上的水泥漿：中間厚、邊緣圓滑的一灘；濕的時候發亮、踩到走不動，慢慢變乾變淺，最後硬掉 ---------- */
const PUD = [], WET = 8.5, DRY = 15; let PG = null, PT = null, BG = null, BMt = null, slowT = 0, slowSay = 0, stepT = 0;
function pudGeo() {
  const seg = 28, rr = [0, 0.3, 0.58, 0.8, 0.93, 0.985, 1], hh = [1, 0.96, 0.86, 0.74, 0.55, 0.28, -0.12], p = [], uv = [], ix = []; for (let j = 0; j < rr.length; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * PI, e = 0.76 + 0.13 * sin(a * 3 + 0.7) + 0.08 * sin(a * 5 + 2.2) + 0.05 * sin(a * 8 + 1), q = rr[j] * e, lump = 1 + 0.35 * sin(q * 9 + 1) * sin(a * 2 + 0.5) * (1 - rr[j]) + 0.18 * sin(a * 7) * rr[j]; p.push(cos(a) * q, hh[j] * 0.075 * lump, sin(a) * q); uv.push(cos(a) * q * 0.5 + 0.5, sin(a) * q * 0.5 + 0.5); }
  for (let j = 0; j + 1 < rr.length; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; ix.push(a, a + 1, b + 1, a, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function mudTex() { // 灰泥、砂粒、攪拌的紋路
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#b9b5ab'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { const a = R(0, 256), b = R(0, 256), r = R(12, 46), v = R(120, 210) | 0, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${v},${v - 3},${v - 12},.22)`); g.addColorStop(1, `rgba(${v},${v - 3},${v - 12},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); }
  for (let k = 0; k < 9; k++) { x.strokeStyle = k % 2 ? 'rgba(96,92,84,.35)' : 'rgba(226,222,212,.3)'; x.lineWidth = R(1.5, 5); x.beginPath(); const r = 14 + k * 13, a0 = R(0, 6); for (let a = 0; a < 5.4; a += 0.15) { const q = r + 5 * sin(a * 3 + k); x.lineTo(128 + cos(a + a0) * q, 128 + sin(a + a0) * q); } x.stroke(); } for (let i = 0; i < 900; i++) { const v = R(70, 200) | 0; x.fillStyle = `rgba(${v},${v - 4},${v - 14},.55)`; const s = R(0.6, 2.6); x.beginPath(); x.arc(R(0, 256), R(0, 256), s, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function kit() {
  if (PG) return; PG = pudGeo(); PT = mudTex(); BG = new THREE.IcosahedronGeometry(1, 3); const p = BG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * sin(x * 3.1 + 1) * sin(y * 2.7 + 2) + 0.12 * sin(z * 5.3 + y * 3) + 0.07 * sin(x * 9 + z * 7); p.setXYZ(i, x * k, y * k, z * k * (z < 0 ? 1.35 : 1)); } BG.computeVertexNormals(); BMt = new THREE.MeshPhongMaterial({ map: PT, color: 0x8d8a83, specular: 0x5a5a56, shininess: 55 });
}
function puddle(n, x, z, r) {
  if (W.waterBlock && W.waterBlock(x, z, 0.2)) return null; kit(); const mx = low() ? 7 : 14; let q = PUD.length < mx ? null : PUD.reduce((a, b) => b.t > a.t ? b : a); if (!q) { const m = new THREE.Mesh(PG, new THREE.MeshPhongMaterial({ map: PT, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 })); m.receiveShadow = true; m.renderOrder = 1; PUD.push(q = { m }); }
  const y = X.surf(x, z), e = r * 0.7, sx = (X.surf(x + e, z) - X.surf(x - e, z)) / (2 * e), sz = (X.surf(x, z + e) - X.surf(x, z - e)) / (2 * e); Object.assign(q, { x, y, z, r, t: 0, n }); const m = q.m; if (!m.parent) G.scene.add(m); m.visible = true; m.position.set(x, y + 0.012, z); m.rotation.set(clamp(sz, -0.35, 0.35), 0, clamp(-sx, -0.35, 0.35)); m.rotateY(R(0, 6.28)); m.material.opacity = 1; return q;
}
function mudTick(dt) {
  const p = P(); let k = 0, at = null; for (let i = PUD.length - 1; i >= 0; i--) {
    const q = PUD[i], m = q.m; q.t += dt; const g = min(1, q.t / 0.45), e = 1 - (1 - g) * (1 - g), dry = smooth(2.5, WET + 1.5, q.t), M = m.material; m.scale.set(q.r * (0.35 + 0.65 * e), 1.7 - 0.7 * e, q.r * (0.35 + 0.65 * e)); const c = 0.4 + 0.34 * dry; M.color.setRGB(c, c * 0.985, c * (0.93 + 0.02 * dry)); M.specular.setScalar(0.34 * (1 - dry)); M.shininess = 70 - 50 * dry; M.opacity = 1 - smooth(DRY, DRY + 2.5, q.t);
    if (q.t > DRY + 2.5) { G.scene.remove(m); M.dispose(); PUD.splice(i, 1); continue; } if (q.t < WET && !p.dead && !p.room && abs((p.y || 0) - q.y) < 0.7) { const d = hyp(p.x - q.x, p.z - q.z) / (q.r * 0.82 * (0.35 + 0.65 * e)); if (d < 1 && 1 - dry * 0.75 > k) { k = 1 - dry * 0.75; at = q; } }
  }
  if (slowT > 0) { slowT -= dt; k = max(k, 0.75 * sat(slowT / 0.6)); } if (k <= 0.02 || p.dead) return;
  if (p.veh) { const v = p.veh; if (at && v.speed) v.speed *= 1 - min(0.5, 1.5 * k * dt); return; } const lim = lerp(8, 1.25, sat(k * 1.15)), s = hyp(p.vx || 0, p.vz || 0); if (s > lim) { p.vx *= lim / s; p.vz *= lim / s; if (at && (stepT -= dt) <= 0) { stepT = 0.34; const V = VF(); Sfx.noise(0.12, 0.16, 420); if (V && V.puff) for (let i = 0; i < 4; i++) V.puff('blood', { x: p.x + R(-0.2, 0.2), y: at.y + 0.12, z: p.z + R(-0.2, 0.2), vx: R(-1, 1), vy: R(0.8, 2), vz: R(-1, 1), grav: 9.8, life: 0.8, s0: R(0.03, 0.07), s1: 0.05, a0: 0.95, a1: 0.9, c0: 0x77746c, ground: true }); } }
  if (at && G.t > slowSay) { slowSay = G.t + 14; say('踩到水泥漿，腳拔不太起來！', 2); }
}
{ const l0 = BS.late, c0 = BS.clearFx; BS.late = function (dt) { l0.apply(this, arguments); if (PUD.length || slowT > 0) mudTick(dt); }; BS.clearFx = function () { for (const q of PUD) { G.scene.remove(q.m); q.m.material.dispose(); } PUD.length = 0; slowT = 0; return c0 && c0.apply(this, arguments); }; }
BS.mud = { list: PUD, puddle, tick: mudTick }; // 測試用
/* 紅光：疊加的貼片（清單在前半的 halos） */
const HB = []; function halo(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; u.hglow = []; for (let i = 0; i < 8; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff3216, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); u.hglow.push(m); } const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); for (const m of u.hglow || []) { g.remove(m); m.material.dispose(); } u.hglow = null; }; }
G.onTick.push(() => { for (const n of BS.list()) { const u = n.und; if (!u || u.id !== 'spider' || !u.hglow) continue; HB.length = 0; if (u.see !== false && u.dP < 110) halos(u.rig, HB); const o = u.inst.grp.position; u.hglow.forEach((m, i) => { const h = HB[i]; m.visible = !!h; if (!h) return; m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); m.material.opacity = min(0.8, h.o); }); } });
/* 水泥漿濺開 */
function splat(x, y, z, k, dx, dz) { const V = VF(); Sfx.noise(0.2, 0.35 * Sfx.vol(x, z) * k, 480); if (!V || !V.puff || hyp(P().x - x, P().z - z) > 60) return; const m = low() ? 7 : 16; for (let i = 0; i < m; i++) { const a = R(0, 6.28), v = R(1, 4.5) * k; V.puff('blood', { x, y: y + 0.15, z, vx: cos(a) * v + (dx || 0) * 1.5, vy: R(1.2, 4.2) * k, vz: sin(a) * v + (dz || 0) * 1.5, grav: 9.8, drag: 0.4, life: 1.6, s0: R(0.05, 0.16) * k, s1: 0.07, a0: 0.97, a1: 0.95, c0: 0x827f77, c1: 0x6d6a62, ground: true }); } for (let i = 0; i < 3; i++) V.puff('dust', { x, y: y + 0.3, z, vx: R(-1, 1), vy: R(0.3, 1), vz: R(-1, 1), life: R(0.5, 0.9), s0: 0.3, s1: 1.2 * k, a0: 0.28, a1: 0, c0: 0xa09c92, c1: 0x8a867c, drag: 1.5 }); }
function blob(n, u, to, dmg) {
  kit(); const m = r3(u.rig.mouth('drum', H1)), o = new THREE.Mesh(BG, BMt), s = R(0.3, 0.46), D = hyp(to.x - m.x, to.z - m.z) || 1, T1 = clamp(0.75 + D / 17, 0.95, 1.85); o.scale.setScalar(s); o.castShadow = true; splat(m.x, m.y, m.z, 0.7, (to.x - m.x) / D, (to.z - m.z) / D);
  BS.toss(n, { obj: o, x: m.x, y: m.y, z: m.z, to, T: T1, r: 0.55, rad: 1.4, dmg, pw: 0, stay: 0, spin: [R(-3, 3), R(-2, 2), R(-3, 3)], free() { }, trail(q, dt) { const V = VF(); o.scale.set(s, s, s * (1 + min(0.5, hyp(q.vx, q.vy, q.vz) * 0.018))); if (V && V.puff && Math.random() < 26 * dt * (low() ? 0.4 : 1)) V.puff('blood', { x: q.x + R(-0.2, 0.2), y: q.y + R(-0.2, 0.2), z: q.z + R(-0.2, 0.2), vx: q.vx * 0.5, vy: q.vy * 0.5, vz: q.vz * 0.5, grav: 9.8, life: 1.2, s0: R(0.05, 0.12), s1: 0.05, a0: 0.95, a1: 0.9, c0: 0x827f77, ground: true }); },
    hit(q, kind, x, y, z, who) { const vl = hyp(q.vx, q.vz) || 1, ux = q.vx / vl, uz = q.vz / vl, g = X.surf(x, z); splat(x, max(y, g), z, 1, -ux * 0.4, -uz * 0.4); snd('spider_splat', n, { v: 0.7 * Sfx.vol(x, z) + 0.05, r: R(0.85, 1.15), far: 60 }); if (kind === 'player') { hitPlayer(n, dmg, ux, uz, 1, '水泥漿糊在身上了，走不動！'); slowT = 2.6; } else if (kind === 'npc') hurtNpc(n, who, dmg * 3, ux, uz); else if (kind === 'car') { E.damageVeh(who, 25, false); if (who.speed) who.speed *= 0.6; } if (y - g < 2.6) puddle(n, x, z, R(1.55, 2.15)); return true; } });
}

/* ---------- 招式用的小東西 ---------- */
/* 腳刺得到的地方：不要太近（自己肚子底下）、太遠、太偏 */
function reach(n, o) { const dx = o.x - n.x, dz = o.z - n.z, a = n.yaw + clamp(U.angDiff(n.yaw, atan2(dx, dz)), -0.95, 0.95), q = clamp(hyp(dx, dz), 2.7, 8.9), x = n.x + sin(a) * q, z = n.z + cos(a) * q; return { x, y: X.surf(x, z), z }; }
const aimOf = a => { const t = a.t0; return t && X.canHurt(t) ? X.tpos(t) : null; };
function pierce(n, u, at) { // 尖端刺進地裡：碎柏油、裂痕、震一下
  const x = at.x, z = at.z, V = VF(), d = hyp(P().x - x, P().z - z); BS.poke(n, x, z, 1.15, 22, '被鋼筋腳刺到了！', { npc: 3.2, v: 3.5, h: 4 }); BS.api.dust(x, z, 9, 3); snd('spider_stab', n, { v: 1, r: R(0.9, 1.1), far: 70 }); G.shake = max(G.shake, 0.5 * sat(1 - d / 26)); X.NOI(x, z, 25); if (V && V.decal) V.decal('scorch', x, 0, z, { size: 0.6, life: 60, alpha: 0.75 });
  if (V && V.puff && d < 60) for (let i = 0; i < (low() ? 6 : 14); i++) { const a = R(0, 6.28), v = R(1, 4); V.puff('dust', { x, y: X.surf(x, z) + 0.12, z, vx: cos(a) * v, vy: R(2, 5.5), vz: sin(a) * v, life: R(0.6, 1.1), s0: R(0.05, 0.11), s1: R(0.05, 0.11), a0: 1, a1: 0.9, c0: 0x4a4642, c1: 0x36322e, grav: 14, drag: 0.3, ground: true }); }
}
/* 鉤子飛的時候：碰到人就鉤住 */
function hookTick(n, u, a, A) {
  const h = u.rig.hook; if (h.s !== 1 || A.got || A.miss) { if (h.s === 2 && !A.got && !A.miss && A.aim) { A.miss = 1; const g = X.surf(A.aim.x, A.aim.z); FX.part(A.aim.x, g + 0.15, A.aim.z, 'spark', 10, 4); snd('spider_clank', n, { v: 0.8 * Sfx.vol(A.aim.x, A.aim.z) + 0.1, r: 1.2, far: 60 }); } return; }
  const o0 = a.h0 || r3(u.rig.mouth('head', H1)), o1 = r3(h), p = P(); a.h0 = o1; const near = (x, y, z) => { const dx = o1.x - o0.x, dy = o1.y - o0.y, dz = o1.z - o0.z, l = dx * dx + dy * dy + dz * dz || 1e-6, q = sat(((x - o0.x) * dx + (y - o0.y) * dy + (z - o0.z) * dz) / l); return hyp(x - o0.x - dx * q, y - o0.y - dy * q, z - o0.z - dz * q); };
  let who = null; if (BS.canGrab(n, 'player') && near(p.x, (p.y || 0) + 1.05, p.z) < 0.95) who = 'player'; else X.near(o1.x, o1.z, 1.6, m => { if (!who && !m.und && BS.canGrab(n, m) && near(m.x, (m.y || 0) + 1.05, m.z) < 0.9) who = m; }); if (!who) return;
  const w = who === 'player' ? p : who, end = () => { A.got = 0; A.miss = 1; }; A.got = 1; a.fix = A.aim = a.aim = { x: w.x, y: w.y || X.surf(w.x, w.z), z: w.z }; A.fly = max(0.05, A.t - A.fire * A.dur); A.hold = 0.18; A.back = clamp(hyp(w.x - n.x, w.z - n.z) / 7.5, 0.75, 1.4); snd('spider_clank', n, { v: 0.9, r: 0.9, must: true, far: 50 }); X.bleed(n, w.x, (w.y || 0) + 1.1, w.z, 0, 0, 14, true);
  if (who === 'player') G.hurtPlayer(6, n); const g = BS.grab(n, who, { dur: A.hold + A.back + 0.04, sq: 3, at() { const k = u.rig.hook; return { x: k.x, y: k.y - 1.15, z: k.z }; }, done(g2) { snd('spider_snap', n, { v: 1, must: true, far: 60 }); BS.eat(g2, () => u.rig.mouth('head', H2), 20, '被大顎剪到，甩了出去！'); }, escape: end, lost: end }); a.g = g; if (!g) end();
}

/* 示威：不傷人，把附近的人嚇跑 */
const THREAT = { k: 'threat', dur: 2.6, cd: [0.3, 0.8], turn: [0.7, 1], lock: 0.1, hits: [[0.08, n => { snd('spider_cry', n, { v: 1, r: 0.9, must: true, far: 90 }); X.scare(n, 40); }], [0.42, n => snd('spider_snap', n, { v: 0.8, r: 1.1, must: true, far: 60 })], [0.62, n => snd('spider_snap', n, { v: 0.9, r: 1, must: true, far: 60 })]] };

BS.add({
  id: 'spider', name: '鋼筋屍蛛', cls: 'giant', hp: 5600, rad: 2.1, run: 4.4, walk: 1.7, turn: 0.95, scare: 60, drop: [2300, 4600], hold: 5.2, near: 9.5, dropR: 4.5, fall: [3.2, 3.6], rd: 110, stag: 470, stagCd: 7, stagD: 1.5, car: 0.3, fillK: 0.42, emit: [1.5, 0.95, 0.9], poolT: 1.6,
  warn: ['鋼筋屍蛛', '腳是鋼筋，打了沒用；打頭，或打桶子裡發紅在跳的肉（桶口、鐵皮破掉的洞）'],
  s: { hurt: ['spider_cry', 1.25, 0.75], die: ['spider_cry', 0.72, 1], warn: ['spider_cry', 0.82, 0.7], groan: [['spider_creak', 1, 0.6], ['spider_creak', 0.8, 0.7], ['spider_cry', 0.6, 0.4]] },
  snd: gen ? {
    /* 好幾個人一起叫，底下是鐵被扭彎的聲音 */
    cry: () => gen.mix([gen.vox(1.9, { f: [[0, 128], [0.16, 236], [0.55, 208], [1, 104]], F: [[[[0, 520], [0.3, 860], [1, 560]], 110, 1], [[[0, 1180], [0.3, 1620], [1, 1100]], 170, 0.7], [2700, 260, 0.35]], n: 0.8, r: 0.62, rf: 36, j: 0.09, e: [[0, 0], [0.1, 1], [0.6, 0.85], [1, 0]], d: 2.8, low: 0.7 }), 1], [gen.vox(1.8, { f: [[0, 92], [0.2, 164], [0.6, 150], [1, 70]], F: [[430, 90, 1], [1010, 130, 0.6]], n: 0.9, r: 0.75, rf: 27, j: 0.08, e: [[0, 0], [0.2, 1], [0.7, 0.8], [1, 0]], d: 3, low: 0.9 }), 0.7, 0.07], [gen.vox(1.6, { f: [[0, 210], [0.3, 338], [1, 176]], F: [[760, 120, 1], [1900, 200, 0.6]], n: 0.8, r: 0.7, rf: 43, j: 0.12, e: [[0, 0], [0.25, 1], [1, 0]], d: 2.5, low: 0.5 }), 0.42, 0.16], [gen.vox(1.9, { f: [[0, 36], [0.4, 58], [1, 41]], F: [[640, 16, 1], [1430, 20, 0.8], [2310, 28, 0.5]], n: 0.25, r: 0.95, rf: 17, j: 0.05, e: [[0, 0], [0.3, 0.8], [1, 0]] }), 0.38]),
    /* 鋼筋互相磨、扭：短短的 */
    creak: () => gen.mix([gen.vox(1.5, { f: [[0, 27], [0.3, 46], [0.6, 33], [1, 52]], F: [[[[0, 560], [0.5, 760], [1, 610]], 14, 1], [[[0, 1290], [0.5, 1610], [1, 1340]], 18, 0.9], [2480, 26, 0.5]], n: 0.18, r: 0.96, rf: 13, j: 0.09, e: [[0, 0], [0.15, 0.9], [0.45, 0.4], [0.7, 1], [1, 0]] }), 1], [gen.clicks(1.3, 9, { lo: 300, hi: 900, len: 0.012 }), 0.4], [gen.hiss(1.4, { bp: 150, w: 130, e: [[0, 0], [0.4, 1], [1, 0]] }), 0.4]),
    /* 鐵釘一樣的腳尖戳到柏油 */
    step: () => gen.mix([gen.clicks(0.2, 3, { lo: 1300, hi: 3000, len: 0.007, at: t => t * 0.12 }), 1], [gen.hiss(0.22, { bp: 170, w: 130, e: [[0, 1], [0.25, 0.5], [1, 0]] }), 1.1], [gen.hiss(0.2, { bp: 1700, w: 1200, e: [[0, 0.6], [0.4, 0.3], [1, 0]], grain: 2 }), 0.35]),
    stab: () => gen.mix([gen.hiss(0.6, { bp: 105, w: 90, e: [[0, 1], [0.25, 0.6], [1, 0]] }), 1.3], [gen.clicks(0.6, 16, { lo: 260, hi: 1300, len: 0.013, at: t => t * t }), 0.9], [gen.vox(0.6, { f: 240, F: [[1180, 12, 1], [2650, 16, 0.7], [4100, 24, 0.4]], n: 0.4, e: [[0, 1], [0.15, 0.45], [1, 0]] }), 0.4]),
    /* 大顎剪下去：鏗 */
    snap: () => gen.mix([gen.clicks(0.5, 4, { lo: 900, hi: 2100, len: 0.03, at: t => t * 0.06 }), 1], [gen.vox(0.8, { f: 320, F: [[1650, 10, 1], [3150, 14, 0.8], [4700, 22, 0.4]], n: 0.5, e: [[0, 1], [0.12, 0.5], [1, 0]] }), 0.6], [gen.hiss(0.3, { bp: 210, w: 170, e: [[0, 1], [1, 0]] }), 0.9]),
    clank: () => gen.mix([gen.clicks(0.5, 5, { lo: 1500, hi: 3800, len: 0.02, at: t => t * 0.5 }), 1], [gen.vox(0.6, { f: 410, F: [[2050, 12, 1], [3900, 18, 0.7]], n: 0.4, e: [[0, 1], [0.2, 0.4], [1, 0]] }), 0.45]),
    /* 鋼索射出去：棘輪越轉越快＋破風 */
    cable: () => gen.mix([gen.clicks(0.9, 46, { lo: 1700, hi: 3300, len: 0.0035, at: t => Math.sqrt(t) }), 0.7], [gen.hiss(0.9, { bp: [[0, 700], [0.25, 2600], [1, 900]], w: 900, e: [[0, 0], [0.12, 1], [0.5, 0.5], [1, 0]], grain: 0.8 }), 1], [gen.hiss(0.25, { bp: 130, w: 110, e: [[0, 1], [1, 0]] }), 0.9]),
    /* 攪拌桶轉起來、裡面的石子滾 */
    drum: () => gen.mix([gen.hiss(2.6, { bp: [[0, 90], [0.4, 150], [1, 80]], w: 80, e: [[0, 0], [0.25, 1], [0.8, 0.9], [1, 0]] }), 1.1], [gen.clicks(2.5, 70, { lo: 240, hi: 1100, len: 0.012 }), 0.6], [gen.vox(2.5, { f: [[0, 24], [0.4, 41], [1, 22]], F: [[410, 30, 1], [930, 40, 0.6]], n: 0.4, r: 0.8, rf: 9, e: [[0, 0], [0.3, 1], [0.8, 0.8], [1, 0]] }), 0.5]),
    splat: () => gen.mix([gen.hiss(0.45, { bp: [[0, 900], [0.3, 420], [1, 240]], w: 520, e: [[0, 1], [0.2, 0.6], [1, 0]], grain: 1.1 }), 1], [gen.clicks(0.4, 9, { lo: 130, hi: 480, len: 0.02, at: t => t * 0.6 }), 0.7], [gen.hiss(0.3, { bp: 110, w: 90, e: [[0, 1], [1, 0]] }), 0.7])
  } : null,
  pm: { head: 1.6, weak: 2.5, torso: 0.9, drum: 0.3, legL: 0.38, legR: 0.38, armL: 0.38, armR: 0.38 },
  onHit(n, u, part, dmg, kind) { if (kind === 'melee' && /^(leg|arm)/.test(part)) return 1.5; /* 刀砍得斷綁紮鐵絲 */ },
  noHole: k => /^(leg|arm|drum)/.test(k),
  hitFx(n, u, part, x, y, z, dx, dz, dmg) {
    if (/^(leg|arm)/.test(part)) { BS.hitMetal(n, x, y, z, dx, dz, 0.9); if (Math.random() < 0.4) BS.hitStone(n, x, y, z, dx, dz); return; } const V = VF();
    if (part === 'drum') { BS.hitMetal(n, x, y, z, dx, dz, 0.5); const q = Sfx.vol(x, z); if (q > 0.03 && !(u.gongT > G.t)) { u.gongT = G.t + 0.16; Sfx.tone(R(150, 190), 0.5, 0.35 * q, 'sine', 120); Sfx.tone(R(410, 460), 0.3, 0.12 * q, 'triangle', 380); } if (V && V.puff) for (let i = 0; i < 3; i++) V.puff('dust', { x, y, z, vx: -dx * R(0.3, 1.5), vy: R(-0.5, 0.8), vz: -dz * R(0.3, 1.5), life: R(0.4, 0.8), s0: 0.06, s1: 0.35, a0: 0.5, a1: 0, c0: 0xb4b0a6, c1: 0x8a867c }); return; }
    BS.gush(n, x, y, z, dx, dz, min(80, dmg)); if (part === 'weak' && V && V.puff) for (let i = 0; i < (low() ? 3 : 7); i++) V.puff('blood', { x, y, z, vx: -dx * R(1, 4) + R(-1, 1), vy: R(0.5, 3), vz: -dz * R(1, 4) + R(-1, 1), grav: 9.8, life: 1.4, s0: R(0.05, 0.13), s1: 0.06, a0: 0.95, a1: 0.9, c0: 0x827f77, ground: true });
    if (part === 'head') FX.part(x, y, z, 'spark', 3, 2);
  },
  onMake(n, u) { BS.legWall(u.rig); halo(u); u.rig.onGlow = g => { const m = u.inst && u.inst.mat && u.inst.mat.userData.u; if (m) { m.uEmK.value = g; u.inst.glowK = min(1, g); } }; },
  /* 腳步：每一下是尖尖的鐵戳柏油，加一點灰 */
  step(n, u, s, d, q) { if (q > 0.02 && !(u.stT > G.t)) { u.stT = G.t + 0.07; snd('spider_step', n, { v: 0.42 + 0.16 * sat((u.spd || 0) / 4), r: R(0.85, 1.2), far: 46 }); } if (d < 24) G.shake = max(G.shake, 0.07 * sat(1 - d / 24)); const V = VF(); if (d < 45 && V && V.puff && u.see) for (const f of u.rig.landed) for (let i = 0; i < (low() ? 1 : 2); i++) V.puff('dust', { x: f.x + R(-0.12, 0.12), y: (f.y || 0) + 0.06, z: f.z + R(-0.12, 0.12), vx: R(-0.7, 0.7), vy: R(0.15, 0.6), vz: R(-0.7, 0.7), life: R(0.45, 0.8), s0: 0.1, s1: 0.5, a0: 0.3, a1: 0, c0: 0x8f897e, c1: 0x6a645c, drag: 1.6 }); },
  each(n, u, dt) { // 第一次看到你、或很久沒看到：先示威一次
    if (u.tgt && !u.atk && !u.only && !(u.thT > G.t) && !(u.stunT > 0) && u.cd < 1.2) { const o = X.tpos(u.tgt), d = o ? hyp(o.x - n.x, o.z - n.z) : 99; if (d > 7 && d < 34) { u.thT = G.t + R(38, 60); BS.use(n, u, THREAT); } }
  },
  attacks: [
    { k: 'stab', dur: 2.75, min: 2.4, max: 8.6, face: 0.75, w: 3, cd: [0.9, 1.9], turn: [0.25, 1.6], lock: 0.235, tip: '地上出現黑影就往旁邊跑，牠會刺兩下！',
      start(n, u, a, A) { const o = aimOf(a); a.pin1 = a.aim2 = reach(n, o || a.aim || fwdPt(n, 6)); BS.shade(a.pin1.x, a.pin1.z, 1.25, 0.385 * A.dur, { at: () => u.atk === a ? a.pin1 : null }); snd('spider_creak', n, { v: 0.8, r: 1.2, far: 50 }); },
      tick(n, u, a, A) { const o = aimOf(a); if (A.u < 0.235 && o) a.pin1 = reach(n, o); A.aim = a.pin1; if (A.u < 0.565) a.aim2 = o ? reach(n, o) : a.pin1; A.aim2 = a.aim2; if (!a.s2 && A.u > 0.44) { a.s2 = 1; BS.shade(a.aim2.x, a.aim2.z, 1.25, 0.28 * A.dur, { at: () => u.atk === a ? a.aim2 : null }); snd('spider_creak', n, { v: 0.7, r: 1.35, far: 50 }); } return 0; },
      hits: [[0.385, (n, u, a) => pierce(n, u, a.pin1)], [0.72, (n, u, a) => pierce(n, u, a.aim2)]] },
    { k: 'snap', dur: 2.0, min: 0, max: 5.7, face: 1.5, w: 2.6, cd: [1, 2], turn: [0.24, 2.1], lock: 0.215, tip: '大顎張開就往旁邊閃！',
      start(n) { snd('spider_cry', n, { v: 0.6, r: 1.35, far: 60 }); },
      hits: [[0.445, (n, u) => { const m = u.rig.at('jawL', u.rig.def.meta.tip.jawL, H1), F = fwd(n), x = m.x - F.x * 0.5, z = m.z - F.z * 0.5; snd('spider_snap', n, { v: 1, must: true, far: 60 }); FX.part(m.x, m.y, m.z, 'spark', 10, 4); G.shake = max(G.shake, 0.45 * sat(1 - u.dP / 20)); BS.poke(n, x, z, 1.45, 26, '被大顎剪到了！', { npc: 4, v: 5, h: 4 }); BS.api.dust(m.x, m.z, 8, 2.5); }]] },
    { k: 'spew', dur: 3.3, min: 7, max: 25, face: 0.6, w: 1.5, own: [7, 12], first: [2, 6], cd: [1.4, 2.4], turn: [0.62, 0.9], lock: 0.32, tip: '別踩水泥漿，會走不動！牠肚子翹起來時，桶口裡發紅的肉是弱點',
      snd: ['spider_drum', 1, 1],
      hits: SPEW.map((t, i) => [t, (n, u, a) => { const o = aimOf(a), b = a.aim || fwdPt(n, 12); let x = b.x, z = b.z; if (i === 3 && o) { x = o.x; z = o.z; } else if (i) { const q = i * 2.4 + a.side, d = R(1.5, 3.1); x += cos(q) * d; z += sin(q) * d; } if (low() && i % 2 && i !== 3) return; blob(n, u, { x, z }, 12); snd('spider_splat', n, { v: 0.6, r: R(0.6, 0.75), far: 60 }); }]) },
    { k: 'cable', dur: 3.2, min: 6.5, max: 17, face: 0.35, w: 1.4, own: [8, 14], first: [3, 8], cd: [1.6, 2.6], turn: [0.24, 1.3], lock: 0.24, los: true, veh: false, tip: '牠要甩鋼索了，往旁邊閃！被鉤到就連按掙脫',
      start(n, u, a, A) { A.fire = 0.3; A.hookY = 1.05; snd('spider_creak', n, { v: 0.9, r: 0.9, far: 60 }); },
      hits: [[0.3, (n, u, a) => { const m = u.rig.mouth('head', H1), o = a.aim || fwdPt(n, 10), dx = o.x - m.x, dz = o.z - m.z, l = hyp(dx, dz) || 1, L = l + clamp(19 - l, 0, 1.8), q = min(L, W.rayHit(m.x, m.y - 1.2, m.z, dx / l, 0, dz / l, L, true) - 0.3), x = m.x + dx / l * q, z = m.z + dz / l * q; a.fix = a.aim = { x, y: X.surf(x, z), z }; snd('spider_cable', n, { v: 1, must: true, far: 70 }); }]],
      tick(n, u, a, A) { if (a.fix) { A.aim = a.aim = a.fix; hookTick(n, u, a, A); } return 0; },
      end(n, u, a) { if (a.g && BS.grabs.indexOf(a.g) >= 0) BS.letGo(a.g, 2.5); } },
    { k: 'leap', dur: 3.0, min: 0, max: 15.5, face: 0.7, w: 1, own: [9, 15], first: [4, 9], cd: [1.8, 2.8], turn: [0.24, 1.4], lock: 0.24, tip: '牠壓低身體就是要跳過來，快離開黑影！',
      start(n) { snd('spider_creak', n, { v: 1, r: 0.75, far: 60 }); },
      tick(n, u, a, A) { const [t0, t1] = LEAP; if (A.u >= t0 && !a.to) { const o = a.aim || fwdPt(n, 5), dx = o.x - n.x, dz = o.z - n.z, l = hyp(dx, dz) || 1; let q = min(l, 15.5); if (l > 1) for (const e of [-1.4, 0, 1.4]) { const h = W.rayHit(n.x + dz / l * e, X.surf(n.x, n.z) + 1.7, n.z - dx / l * e, dx / l, 0, dz / l, q + 2.4, true); q = max(0, min(q, h - 2.4)); } a.x0 = n.x; a.z0 = n.z; a.to = { x: n.x + dx / l * q, z: n.z + dz / l * q }; BS.shade(a.to.x, a.to.z, 4, (t1 - t0) * A.dur, { a: 0.7 }); snd('spider_cry', n, { v: 0.8, r: 1.1, far: 70 }); BS.api.dust(n.x, n.z, 14, 4); G.shake = max(G.shake, 0.35 * sat(1 - u.dP / 30)); }
        if (a.to && A.u < t1) { const q = sat((A.u - t0) / (t1 - t0)); n.x = lerp(a.x0, a.to.x, q); n.z = lerp(a.z0, a.to.z, q); W.collide(n, 2.1); } return 0; },
      hits: [[0.66, (n, u) => { BS.smash(n, n.x, n.z, 3.95, 1.6, '被牠從天上砸到了！', { snd: ['spider_stab', 0.6, 1] }); G.shake = max(G.shake, 0.9 * sat(1 - u.dP / 40)); const V = VF(); for (const f of u.rig.feet) { FX.part(f.x, f.y + 0.1, f.z, 'spark', 3, 3); if (V && V.decal) V.decal('scorch', f.x, 0, f.z, { size: 0.45, life: 45, alpha: 0.6 }); } }]] }
  ],
  /* 桶口滴下來的水泥漿 */
  fx(n, u, dt, q, V) { if (Math.random() < 1.6 * dt * q) { const m = u.rig.mouth('drum', H1); V.puff('blood', { x: m.x + R(-0.4, 0.4), y: m.y - 0.6, z: m.z + R(-0.4, 0.4), vy: -0.3, grav: 9.8, life: 1.8, s0: R(0.05, 0.1), s1: 0.06, a0: 0.95, a1: 0.9, c0: 0x827f77, ground: true }); } },
  body: [[0.7, 2.0], [-2.4, 1.6]]
});
})();
