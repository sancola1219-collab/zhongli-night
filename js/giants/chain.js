'use strict';
/* 身體很長、一節一節的怪物共用的動作（chain.js）：千手蜈蚣 centi、埤塘屍蟒 python。
   ＝＝ 牠會自己做好的事 ＝＝
   · 頭走過哪裡，身體就跟著走過哪裡（記住走過的路；不會整條平移、不會甩尾穿牆）；每一節的長度永遠不變；高低跟著地面；身體壓到自己時會疊上去；站著轉身時身體跟著擺，不會原地打轉。
   · 前段可以抬起來再撲下去、尾段可以抬起來甩或往前刺；碰到地面就貼著地面，不會插進去。
   · 腳（arm＋fore 兩節、一對一對）由後往前一波一波落地，踩定了就不動；抬起來的那幾節，手在空中抓。沒有腳的（蛇）不寫 gait 就好。
   · 死掉：從頭到尾一節一節癱軟、掉在地上、躺平。

   ＝＝ 模型要照這樣取骨頭名字（單位公尺，z=0 是脖子，頭朝 +z，身體往 −z 拖在後面，地面 y=0）＝＝
     s0  第一根骨頭、沒有父骨頭。關節在「最前端」＝脖子，要剛好在原點正上方：J.s0 = [0, 身體中心高, 0]
     s1 s2 … sN−1  父骨頭是前一節，關節都在自己的最前端；最後一節的尾巴尖寫在 meta.tip['s' + (N−1)]。每節 0.6～1.5 公尺都可以，越短彎得越順
     head  父骨頭 s0，關節位置跟 s0 一樣；meta.tip.head＝嘴尖。jaw（可以沒有）父骨頭 head
     armL0 foreL0 armR0 foreR0 armL1 …（有腳才要）arm 的父骨頭是它長在哪一節；手掌碰地的那一點寫在 meta.tip.foreL0 …
     其他骨頭（大顎、尾鉤、舌頭）自己取名字，掛在 head 或某一節下面，用 P.bones 動；會甩的繩子照 meta.ropes 的寫法就會自己動
     meta.rad = [每個關節的身體半徑，N＋1 個]（碰撞、疊起來、躺平都用它）；meta.R 至少要比全長多 1.5 公尺；全部骨頭最多 60 根
     meta.alias 要有 { spine1:'s2', spine2:'s1', spine:'s3', pelvis:'s4', calfL:'s6', foreL:'s1', foreR:'s1' }（打擊、瞄準會用名字找）

   ＝＝ 前半：動作（node 裡也會載入）＝＝
     BM.reg('python', { ctl: BM.chain({ headLen: 1.4, wave: [0.75, 5.2, 5], rise: [4, 0.3], jawMax: 0.9,
       act(r, A, X, dt) { const u = A.u;                                                     // u 進度 0～1
         if (A.k === 'strike') { const up = smooth(0.02, 0.34, u) * (1 - smooth(0.8, 1, u)), go = smooth(0.5, 0.58, u) * (1 - smooth(0.66, 0.85, u));
           X.D = 8;                                                                            // 從頭往後 8 公尺開始抬
           X.el = t => up * (1.5 * smooth(0, 0.25, t) - 1.3 * smooth(0.6, 1, t));              // t：0 抬起來的根部 → 1 頭；回傳仰角（弧度）。直直往上是 1.57，最前面往下彎就把 t 大的地方扣掉
           X.jaw = up; if (A.aim) { X.headT = { x: A.aim.x, y: A.aim.y + 1, z: A.aim.z }; X.reach = Object.assign({ w: go }, X.headT); X.K = 160; X.Dm = 20; } } // 出手的那一下彈簧要硬
         if (A.k === 'tail') { X.TD = 8; X.thd = t => 2.2 * A.side * (smooth(0.35, 0.6, u) * 2 - 1) * smooth(0, 0.6, t); X.tel = t => 0.2 * Math.sin(3.14 * t); X.TK = 90; X.TDm = 14; }
       } }), sh: [['s1', 0.9, 0.5], …], demo: {…} });

   BM.chain(P) 的 P（括號裡是不寫時的值）：
     neck(3) 頭轉彎時前面幾公尺跟著彎　wave([0.2, 7, 3]) 左右擺：[幅度, 一個波多長, 離頭多遠才擺滿]　drift(0.05) 站著時波慢慢動　wmax(0.8) 最寬的半徑
     rise([3, 0.12]) 平常從頭往後幾公尺開始抬、仰角　headLen(1.2) 脖子到嘴尖　headLim([0.9, 0.8]) 頭能轉的 [左右, 上下]　headK(40) headD(9) 頭的彈簧　jawMax(0.9) 嘴張到底幾弧度
     tailLen(0) 最後一節後面還多出來的鉤子多長（尾刺用）　over(0.85) 疊起來時多高　fat(d, t) 身體粗細的倍率（d 離頭幾公尺）
     deadH(0.72) 躺著時身體中心離地是半徑的幾倍　limp(0.12) 每一節晚幾秒軟掉　deadRoll(0.4) 躺著時最多歪幾弧度　minBend(0.8) 躺著時能折多彎　headR 頭躺著的高度倍率
     gait { f(v) 每秒走幾步, duty(0.6) 踩在地上的比例, lift(0.45) 抬多高, off(0.13) 前後兩對差多少, side(0.5) 左右差多少, far(1.1) 落後幾公尺就一定要跨, home([1.7, 0]) 落腳點 [往外, 往前]（往外寫 0＝照模型站好的位置）, settle(0.4), air([1.3, −0.3, 0.6]) 抬起來時手伸向 [外, 上, 前], pole 手肘朝哪裡, ankle(0.03), deadY }
     回呼：init(r)　idle(r, X, dt) 每一格　act(r, A, X, dt) 出招時　bones(r, X, dt, b) 動自己的骨頭（r.rot(b.mandL, 左右, 上下, 歪); r.fk(b.mandL); r.done[b.mandL] = 1）　late(r, X, dt, b) 全部算完之後　react(r, 部位, dx, dz, 力)　die(r, o)
   X（每一格都是新的，在 idle／act 裡改）：
     前段 D 從頭往後幾公尺開始抬、el(t, m, j) 仰角、hd(t, m, j) 往左彎幾弧度、yaw＋yk＋yb 整段轉向世界方向 yaw（yk 比重、yb 前面多少比例用來轉）、K Dm 彈簧（平常 34／9，出手 160～260／20～26）、reach {x, y, z, w, soft} 嘴尖伸到那一點
     頭 headT {x, y, z} 看哪裡、headP [左右, 上下, 歪, 比重]、HK JK 頭和下巴的彈簧、jaw 0～1
     尾段 TD 尾巴往前幾公尺開始抬、tel(t, m, j) 仰角、thd(t, m, j) 往左彎、TK TDm、treach {x, y, z, w} 尾巴尖刺到那一點
     全身 press 0～1 壓扁貼地、wave 擺幅倍率、hump(d, i) 離頭 d 公尺的地方多抬高幾公尺、roll(j, t) 歪幾弧度、bulge [[離頭幾公尺, 鼓多少, 多寬], …]、spread 手張開多少、hand(t, px, py, pz) 指定某隻手去哪裡、own＝1 被打歪的動作自己來
   r.st.bul = [{ d, k, w }, …]：吞下去的東西，那一節會變粗；自己每一格把 d 加大，鼓起的一團就往後移
   量位置：BM.chainAt(r, d) 離頭 d 公尺的那一點（抬起來也算）→ {x, y, z, r 半徑, i 第幾節, h 朝向}；BM.chainNear(r, x, z, up) 離 (x, z) 最近的身體 → 多一個 d＝離皮多遠（負的＝壓到了）；up＝離地幾公尺以上的不算

   ＝＝ 後半：行為（if (!BS || !BS.add) return; 之後）＝＝
     const S = BS.add({ id, name, …照合約，不要寫 body… }); if (BS.chain) BS.chain(S, { piv: 3, trample: 7, msg: '被牠的身體撞到了！' });
     這樣整條身體都會推車子、推人、壓傷人；刀、拳頭、瞄準、爆炸都量到離玩家最近的那一節。n.x、n.z 在 attacks／each／tick 裡是頭的位置，其他時候是最近的那一節。
     立起來打的招式：start 裡 u.piv = 8（離頭 8 公尺的地方釘在地上，牠轉身時前段繞著那裡轉）、u.str = 1（順便拉直），end 裡 u.piv = 0; u.str = 0;
     自己動頭的招式（繞圈、衝撞）：u.free = 1，每一格 return BS.chainRing(n, 圓心, 半徑, ±1, 速度, dt)（離線看模型時用 BM.chainRing(S, …)，S 一樣有 x z yaw）；end 裡 u.free = 0
     尾巴、身體掃人：hits／tick 裡用 BM.chainNear(u.rig, P().x, P().z, 1.6) 看離多遠再扣血，不要用 BS.sweep（那是從頭量的）
     u.hitV＝這時候身體掃多快（公尺／秒，大於 2.2 才會傷人）、u.noPush＝1 不要推開玩家（抓著的時候） */
(function () {
const BM = G.beastMdl; if (!BM || !BM.ropes) return;
const { clamp, lerp, sat, smooth, angd, frac, rnd } = BM.u, { frame, fromTo } = BM.m, spr = BM.spr;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, atan2 = Math.atan2, sqrt = Math.sqrt;
const STEP = 0.2, M = 14, MAXT = 420, TX = new Float64Array(MAXT), TZ = new Float64Array(MAXT), TS = new Float64Array(MAXT), OX = new Float64Array(MAXT), OZ = new Float64Array(MAXT), F1 = new Float64Array(9), R1 = new Float64Array(9), FB = new Float64Array(70 * 3), FL = new Float64Array(70), QO = {}, QP = {}, QS = {};
/* 一排彈簧：a 目前的值、v 速度 */
function sp1(a, v, i, t, K, D, dt) { const n = dt > 0.013 ? Math.ceil(dt / 0.013) : 1, h = dt / n; let x = a[i], w = v[i]; for (let k = 0; k < n; k++) { w += ((t - x) * K - w * D) * h; x += w * h; } a[i] = x; v[i] = w; }

/* ---------- 走過的路 ---------- */
function herm(r, c) { // 從記住的路的最後一點，平滑地接到頭現在的位置和方向
  const n = c.px.length, bx = c.px[n - 1], bz = c.pz[n - 1], tx = c.tx, tz = c.tz, ex = sin(r.yaw), ez = cos(r.yaw), d = hyp(r.x - bx, r.z - bz); let s = 0, qx = bx, qz = bz;
  for (let i = 0; i <= M; i++) { const t = i / M, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * d, e = 3 * t2 - 2 * t3, f = (t3 - t2) * d, x = a * bx + b * tx + e * r.x + f * ex, z = a * bz + b * tz + e * r.z + f * ez; s += hyp(x - qx, z - qz); qx = x; qz = z; c.gx[i] = x; c.gz[i] = z; c.gs[i] = s; } c.hl = s;
}
const tang = c => { const n = c.px.length, k = max(0, n - 3); let x = c.px[n - 1] - c.px[k], z = c.pz[n - 1] - c.pz[k]; const l = hyp(x, z) || 1; c.tx = x / l; c.tz = z / l; }, pop = c => { c.px.pop(); c.pz.pop(); c.ps.pop(); };
/* 轉太急的地方慢慢拉順（身體折不了那麼尖） */
function relax(c, lo, lim) { const X = c.px, Z = c.pz, S = c.ps, n = X.length; let any = false; lo = max(lo, n - 34, 1); for (let it = 0; it < 3; it++) for (let i = n - 2; i > lo; i--) { const ax = X[i] - X[i - 1], az = Z[i] - Z[i - 1], bx = X[i + 1] - X[i], bz = Z[i + 1] - Z[i], cr = abs(ax * bz - az * bx), l = (hyp(ax, az) * hyp(bx, bz)) || 1e-6; if (cr / l < lim && ax * bx + az * bz > 0) continue; X[i] += ((X[i - 1] + X[i + 1]) / 2 - X[i]) * 0.4; Z[i] += ((Z[i - 1] + Z[i + 1]) / 2 - Z[i]) * 0.4; any = true; } if (any) for (let i = lo; i < n; i++) S[i] = S[i - 1] + hyp(X[i] - X[i - 1], Z[i] - Z[i - 1]); return any; }
function track(r, c, neck) { // c.sh＝頭一共走了多遠（往後退會減少）；離頭 neck 公尺以內是活的曲線，再後面是定下來的路
  const X = c.px, Z = c.pz, S = c.ps, lo = c.pin ? c.pin.n : 8, fw = (r.x - c.lx) * sin(r.yaw) + (r.z - c.lz) * cos(r.yaw); c.lx = r.x; c.lz = r.z; let once = false;
  if (c.pin) { if (X.length > lo) { while (X.length > lo) pop(c); tang(c); } c.sh = S[S.length - 1] + c.pin.D * r.s; } else { const e = S[S.length - 1]; relax(c, 8, STEP / (c.rmin || 0.9 * r.s + c.wmax * 0.5)); c.sh += fw + S[S.length - 1] - e; }
  for (let it = 0; it < 120; it++) {
    herm(r, c); const gap = c.sh - S[S.length - 1]; if (gap > neck + STEP || c.hl > neck * 1.4 + STEP) { let i = 1; while (i < M && c.gs[i] < STEP) i++; const f = clamp((STEP - c.gs[i - 1]) / (c.gs[i] - c.gs[i - 1] || 1), 0, 1), x = lerp(c.gx[i - 1], c.gx[i], f), z = lerp(c.gz[i - 1], c.gz[i], f), j = min(M, i + 1), ux = c.gx[j] - c.gx[i - 1], uz = c.gz[j] - c.gz[i - 1], l = hyp(ux, uz) || 1; X.push(x); Z.push(z); S.push(S[S.length - 1] + STEP); c.tx = ux / l; c.tz = uz / l; c.sh = max(c.sh, S[S.length - 1] + neck * 0.6); continue; }
    if (X.length > lo && gap < neck - STEP * 1.6) { pop(c); tang(c); continue; } if (X.length > lo && !once && c.hl < neck * 0.5) { once = true; pop(c); tang(c); continue; } break;
  }
  let k = 0; while (c.sh - S[k] > c.len + 9 && k < X.length - 8) k++; if (k > 12) { X.splice(0, k); Z.splice(0, k); S.splice(0, k); if (c.pin) c.pin.n = max(4, c.pin.n - k); }
}
/* 重新擺：身體直直拖在後面，碰到牆就順著牆彎 */
function reset(r, c, neck) {
  let x = r.x - sin(r.yaw) * neck, z = r.z - cos(r.yaw) * neck, a = r.yaw; const P = [[x, z]], q = { x: 0, z: 0 }, n = Math.ceil((c.len + 4 - neck) / STEP); for (let i = 0; i < n; i++) { q.x = x - sin(a) * STEP; q.z = z - cos(a) * STEP; if (r.wall && r.wall(q, c.wmax * 1.05, 1)) { const b = atan2(x - q.x, z - q.z), l = hyp(x - q.x, z - q.z); if (l > 0.02) a += clamp(angd(b - a), -0.3, 0.3); else a += 0.2 * (c.turnS || 1); } x = q.x; z = q.z; P.push([x, z]); }
  c.px = []; c.pz = []; c.ps = []; let s = 0; for (let i = P.length - 1; i >= 0; i--) { if (c.px.length) { const d = hyp(P[i][0] - c.px[c.px.length - 1], P[i][1] - c.pz[c.pz.length - 1]); if (d < 0.01) continue; s += d; } c.px.push(P[i][0]); c.pz.push(P[i][1]); c.ps.push(s); } if (c.px.length < 2) { c.px.unshift(x - sin(a)); c.pz.unshift(z - cos(a)); c.ps = [0, 1]; } c.pin = null; c.lx = r.x; c.lz = r.z; c.sh = c.ps[c.ps.length - 1] + neck; tang(c); c.E.fill(0); c.Ev.fill(0); c.B.fill(0); c.Bv.fill(0); c.T.fill(0); c.Tv.fill(0); c.U.fill(0); c.Uv.fill(0); c.lf.fill(0); c.dy.fill(0); c.rl.fill(0); c.rlv.fill(0);
}
/* 沿著路把每一個關節放好（在地面上的樣子） */
function lay(r, c, W, amp) {
  let n = 0; const last = c.px.length - 1, s1 = c.ps[last], s0 = c.sh, ks = (s0 - s1) / (c.hl || 1); for (let i = M; i >= 0; i--) { TX[n] = c.gx[i]; TZ[n] = c.gz[i]; TS[n] = s1 + c.gs[i] * ks; n++; } for (let i = last - 1; i >= 0 && n < MAXT - 2; i--) { TX[n] = c.px[i]; TZ[n] = c.pz[i]; TS[n] = c.ps[i]; n++; if (s0 - c.ps[i] > c.len * 1.25 + 3) break; }
  { const k = max(0, n - 5); let dx = TX[n - 1] - TX[k], dz = TZ[n - 1] - TZ[k]; const l = hyp(dx, dz) || 1; for (let i = 0; i < 2; i++) { TX[n] = TX[n - 1] + dx / l * 9; TZ[n] = TZ[n - 1] + dz / l * 9; TS[n] = TS[n - 1] - 9; n++; } }
  const w0 = 2 * PI / W[1]; for (let i = 0; i < n; i++) { const a = max(0, i - 1), b = min(n - 1, i + 1); let dx = TX[a] - TX[b], dz = TZ[a] - TZ[b]; const l = hyp(dx, dz) || 1, d = s0 - TS[i], o = amp * W[0] * smooth(W[2] * 0.2, W[2], d) * sin(TS[i] * w0 + c.wp); OX[i] = TX[i] + dz / l * o; OZ[i] = TZ[i] - dx / l * o; }
  const Q = c.Q, N = c.N; let k = 0, x = OX[0], z = OZ[0]; Q[0] = x; Q[2] = z;
  for (let i = 0; i < N; i++) { const L = c.L[i], L2 = L * L - min(c.dy[i] * c.dy[i], L * L * 0.6), l2 = sqrt(L2); while (k < n - 2 && hyp(OX[k + 1] - x, OZ[k + 1] - z) < l2) k++; const ax = OX[k] - x, az = OZ[k] - z, ex = OX[k + 1] - OX[k], ez = OZ[k + 1] - OZ[k], a = ex * ex + ez * ez || 1e-9, b = 2 * (ax * ex + az * ez), q = ax * ax + az * az - L2, t = clamp((-b + sqrt(max(0, b * b - 4 * a * q))) / (2 * a), 0, 1); x = OX[k] + ex * t; z = OZ[k] + ez * t; Q[(i + 1) * 3] = x; Q[(i + 1) * 3 + 2] = z; }
}
/* 頭往後 d 公尺的地方（在地面上的樣子）；d 是負的＝頭前面還沒走到的地方 */
function qAt(r, c, d, o) { const Q = c.Q, D = c.D, N = c.N; if (d <= 0) { o.x = Q[0] - sin(r.yaw) * d; o.z = Q[2] - cos(r.yaw) * d; o.h = r.yaw; o.i = 0; return o; } let i = 0; while (i < N - 1 && D[i + 1] < d) i++; const t = (d - D[i]) / c.L[i], a = i * 3, b = a + 3; o.x = lerp(Q[a], Q[b], t); o.z = lerp(Q[a + 2], Q[b + 2], t); o.h = c.h[i]; o.i = i; return o; }

BM.chain = function (P) {
  P = Object.assign({ neck: 3, wave: [0.2, 7, 3], rise: [3, 0.12], headLim: [0.9, 0.8], headLen: 1.2, headK: 40, headD: 9, wmax: 0.8, deadH: 0.72, limp: 0.12, deadRoll: 0.4, minBend: 0.8, reactK: 1, over: 0.85, drift: 0.05 }, P);
  const GA = P.gait ? Object.assign({ f: v => 0.6 + 0.27 * v, duty: 0.6, lift: 0.45, off: 0.13, side: 0.5, far: 1.1, home: [1.7, 0], settle: 0.4, air: [1.3, -0.3, 0.6] }, P.gait) : null;
  const C = {
    P, GA,
    init(r) {
      const d = r.def, b = d.bi, st = r.st, J = d.J, s = r.s, ids = []; for (let i = 0; b['s' + i] !== undefined; i++) ids.push(b['s' + i]); const N = ids.length, tip = d.meta.tip['s' + (N - 1)], pt = i => i < N ? [J[ids[i] * 3], J[ids[i] * 3 + 1], J[ids[i] * 3 + 2]] : tip, F = n => new Float64Array(n);
      const c = st.c = { N, ids, L: F(N), D: F(N + 1), H: F(N + 1), w: F(N + 1), Q: F((N + 1) * 3), P: F((N + 1) * 3), O: F((N + 1) * 3), h: F(N), e0: F(N), dy: F(N), E: F(N), Ev: F(N), B: F(N), Bv: F(N), T: F(N), Tv: F(N), U: F(N), Uv: F(N), lf: F(N + 1), rl: F(N), rlv: F(N), f: F(N * 3), u: F(N * 3), F0: F(N * 9), gx: F(M + 1), gz: F(M + 1), gs: F(M + 1), g: F(N + 1), hl: 0, sh: 0, pin: null, tx: 0, tz: 1, wp: rnd(0, 6), px: [], pz: [], ps: [], len: 0, wmax: P.wmax * s, ib: 0, it: N, amp: 1, press: 0 };
      const rad = P.rad || d.meta.rad; for (let i = 0; i <= N; i++) { const q = pt(i); c.H[i] = q[1] * s; c.w[i] = (typeof rad === 'function' ? rad(i, N) : rad && rad[i] !== undefined ? rad[i] : 0.6) * s; if (i < N) { const e = pt(i + 1), x = q[0] - e[0], y = q[1] - e[1], z = q[2] - e[2]; c.L[i] = hyp(x, y, z) * s; c.D[i + 1] = c.D[i] + c.L[i]; frame(c.F0, i * 9, x, y, z, 0, 1, 0); } } c.len = c.D[N];
      Object.assign(st, { t: rnd(0, 9), v: 0, yr: 0, ph: Math.random(), jaw: 0, hy: 0, hp: 0, hr: 0, gp: 0 }); c.own = new Uint8Array(d.nb); for (const i of ids) c.own[i] = 1; st.bul = []; c.kick = F(N);
      r.feet = []; if (GA) for (const n of d.bones) { const m = /^arm([LR])(\d+)$/.exec(n); if (!m || b['fore' + m[1] + m[2]] === undefined) continue; const a = b[n], f = b['fore' + m[1] + m[2]], k = +m[2], sd = m[1] === 'L' ? 1 : -1, sg = ids.indexOf(d.par[a]), z = J[a * 3 + 2]; c.own[a] = c.own[f] = 1; const tp = d.meta.tip['fore' + m[1] + m[2]]; r.feet.push({ k, sd, a, f, sg, dd: (pt(0)[2] - z) * s, sh: [J[a * 3], J[a * 3 + 1], z], tp, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, sw: false, u: 0, s: 0, armed: true, bw: 0, jx: rnd(-0.12, 0.12), jz: rnd(-0.14, 0.14), rp: rnd(0, 6.28) }); } const kn = r.feet.length ? max(...r.feet.map(f => f.k)) : 0; for (const f of r.feet) f.off = (kn - f.k) * GA.off + (f.sd < 0 ? GA.side : 0);
      st.ropes = BM.ropes(r); for (const T of st.ropes) for (const i of T.ids) c.own[i] = 1; if (P.init) P.init(r);
    },
    place(r) { const st = r.st, c = st.c; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; reset(r, c, P.neck * r.s); herm(r, c); for (let q = 0; q < 2; q++) { lay(r, c, P.wave, c.amp); C.ground(r, c, 0); } for (const f of r.feet) { C.home(r, f, 0, f); f.sw = false; f.bw = 0; f.armed = true; } for (const T of st.ropes) T.init = false; },
    home(r, f, ahead, o) { const c = r.st.c, i0 = max(0, f.sg - 1), i1 = min(c.N - 1, f.sg + 1), cv = angd(c.h[i0] - c.h[i1]) / (c.D[i1] - c.D[i0] || 1) * f.sd, q = qAt(r, c, f.dd - (GA.home[1] + (GA.home[0] ? 0 : f.tp[2] - f.sh[2])) * r.s - ahead - f.jz, QO), l = ((GA.home[0] || abs(f.tp[0])) + f.jx) * f.sd * r.s * (cv > 0.12 ? clamp(0.62 / cv / ((GA.home[0] || abs(f.tp[0])) * r.s), 0.45, 1) : 1); o.x = q.x + cos(q.h) * l; o.z = q.z - sin(q.h) * l; o.y = r.gy(o.x, o.z); return o; },
    react(r, part, dx, dz, pow) { const st = r.st, c = st.c, k = pow * P.reactK, i0 = part === 'head' ? 0 : r.hitI === undefined ? 2 : r.hitI; for (let i = max(0, i0 - 2); i <= min(c.N - 1, i0 + 2); i++) { const f = 1 - abs(i - i0) / 3, s = dx * cos(c.h[i]) - dz * sin(c.h[i]); c.Ev[i] -= 0.5 * k * f * (c.E[i] > 0.1 ? 1 : 0.3); c.Bv[i] += 0.9 * k * f * s * (c.E[i] > 0.1 ? 1 : 0.15); c.rlv[i] += 1.1 * k * f * s; } st.hpV = (st.hpV || 0) - 2.4 * k * (part === 'head' ? 1 : 0.35); st.jawV = (st.jawV || 0) + 2 * k; if (P.react) P.react(r, part, dx, dz, pow); },
    /* 地面高低、自己壓到自己就疊上去、每一節的方向 */
    ground(r, c, dt, X) {
      const Q = c.Q, N = c.N, g = c.g; for (let i = 0; i <= N; i++) g[i] = r.gy(Q[i * 3], Q[i * 3 + 2]); let any = false; const lf = c.lt || (c.lt = new Float64Array(N + 1)); lf.fill(0);
      for (let i = N - 4; i >= 0; i--) for (let j = i + 4; j <= N; j++) { const rr = (c.w[i] + c.w[j]) * 0.92, dx = Q[i * 3] - Q[j * 3]; if (dx > rr || dx < -rr) continue; const dz = Q[i * 3 + 2] - Q[j * 3 + 2]; if (dz > rr || dz < -rr) continue; const d2 = dx * dx + dz * dz; if (d2 > rr * rr) continue; const y = sqrt(rr * rr - d2) * P.over + lf[j]; if (y > lf[i]) { lf[i] = y; any = true; } }
      if (X && X.hump) for (let i = 0; i <= N; i++) { const h = X.hump(c.D[i], i); if (h > lf[i]) { lf[i] = h; any = true; } }
      if (any) { for (let i = 1; i <= N; i++) lf[i] = max(lf[i], lf[i - 1] - c.L[i - 1] * 0.5); for (let i = N - 1; i >= 0; i--) lf[i] = max(lf[i], lf[i + 1] - c.L[i] * 0.5); } const k = dt ? 1 - Math.exp(-dt * 9) : 1; for (let i = 0; i <= N; i++) c.lf[i] += (lf[i] - c.lf[i]) * k;
      for (let i = 0; i <= N; i++) { const a = g[max(0, i - 1)], b = g[min(N, i + 1)]; Q[i * 3 + 1] = max((a + 2 * g[i] + b) / 4, g[i] - 0.05) + lerp(c.H[i], c.w[i] * 0.9, c.press) + c.lf[i]; }
      for (let i = 0; i < N; i++) { const a = i * 3, b = a + 3, dx = Q[a] - Q[b], dy = Q[a + 1] - Q[b + 1], dz = Q[a + 2] - Q[b + 2]; c.h[i] = atan2(dx, dz); c.e0[i] = atan2(dy, hyp(dx, dz)); c.dy[i] = dy; }
    },
    pose(r, dt) {
      const d = r.def, b = d.bi, st = r.st, c = st.c, s = r.s; if (r.first && !st.dead) C.place(r); st.t += dt; if (st.dead) return C.dead(r, dt); if (r.pull) r.pull(r); // 沒有跑到腦的時候（天亮、暫停），把位置放回頭那裡
      const idt = 1 / max(dt, 1e-3); let vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt; const jump = hyp(r.x - st.lx, r.z - st.lz) > 5; st.lx = r.x; st.lz = r.z; if (jump) { C.place(r); vx = vz = 0; } const yr = clamp(angd(r.yaw - st.lyaw) * idt, -4, 4); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 5); const sp = min(hyp(vx, vz), 16); st.v += (sp - st.v) * min(1, dt * 6); st.vx = vx; st.vz = vz; r.y = r.gy(r.x, r.z); const v = st.v, A = r.act;
      track(r, c, (c.nk || P.neck) * s); /* c.rmin、c.nk（可不寫）：這一招身體最急可以彎到半徑幾公尺、頭後面幾公尺還是活的 */
      const X = c.X = { D: P.rise[0], el: null, hd: null, yaw: r.yaw, yk: 0, yb: 0.4, K: 34, Dm: 9, reach: null, headT: r.look, headP: null, jaw: 0.06 + 0.04 * sin(st.t * 1.6), TD: 4, tel: null, thd: null, TK: 26, TDm: 8, treach: null, press: 0, wave: 1, bulge: null, spread: 0, roll: null, hump: null, air: 1, v, dt, wk: smooth(0.1, 1.2, v) };
      const br = st.t * (r.alert ? 1.5 : 0.8); X.el = t => P.rise[1] * (1.6 * sin(PI * min(1, t * 1.25)) - 0.35 * t) + 0.02 * sin(br + t * 2); // 平常：頭微微抬著
      if (P.idle) P.idle(r, X, dt); if (A && P.act) P.act(r, A, X, dt); if (A && A.k === 'stagger' && !X.own) { const q = sin(PI * sat(A.u)); const e0 = X.el, sd = A.side || 1; X.D = max(X.D, P.rise[0] + 2); X.el = t => e0(t) + q * 0.35 * sin(PI * t) - q * 0.5 * t; X.hd = t => q * sd * 0.5 * sin(PI * t * 1.3); X.jaw = max(X.jaw, 0.6 * q); X.headP = [sd * 0.4 * q, -0.4 * q, sd * 0.5 * q, q]; }
      if (st.dizzy) { const e0 = X.el; X.el = t => e0(t) + 0.06 * sin(st.t * 2.1 + t * 2); X.hd = t => 0.22 * t * sin(st.t * 1.7); X.jaw = max(X.jaw, 0.35); }
      c.amp += (X.wave - c.amp) * min(1, dt * 1.6); c.wp += dt * P.drift * (1 - X.wk) * sin(st.t * 0.23); c.press += (X.press - c.press) * min(1, dt * 14); lay(r, c, P.wave, c.amp); C.ground(r, c, dt, X); C.shape(r, c, X, dt); C.bones(r, c, X, dt); if (GA) C.legs(r, c, X, dt);
      for (const T of st.ropes) BM.rope(r, T, dt); const own = c.own; if (P.bones) P.bones(r, X, dt, b); for (let i = 0; i < r.nb; i++) if (!own[i] && !r.done[i]) r.inherit(i); C.bulge(r, c, X, dt); if (P.late) P.late(r, X, dt, b); if (r.push2) r.push2(r); // 行為那邊：把 n.x、n.z 移到離玩家最近的那一節
    },
    /* 前段抬起來、尾段抬起來：從還在地上的那一節開始，一節一節接出去 */
    shape(r, c, X, dt) {
      const { N, L, D, E, B, T, U, Q, P: p, h, e0 } = c, s = r.s; let ib = 0; while (ib < N && D[ib] < X.D * s) ib++; const Db = D[ib] || 1; let j0 = 0, it = N; while (it > ib + 1 && c.len - D[it] < X.TD * s) it--; const Dt = c.len - D[it] || 1; let t0 = N;
      for (let j = 0; j < N; j++) {
        let e = 0, a = 0; if (j < ib) { const m = Db - D[j] - L[j] * 0.5, t = m / Db; e = X.el(t, m / s, j); if (X.yk) a = clamp(angd(X.yaw - h[j]), -2.7, 2.7) * X.yk * smooth(0, X.yb, t); if (X.hd) a += X.hd(t, m / s, j); } sp1(E, c.Ev, j, e, X.K, X.Dm, dt); sp1(B, c.Bv, j, a, X.K, X.Dm, dt); if (abs(E[j]) > 0.004 || abs(B[j]) > 0.004) j0 = j + 1; else if (j >= ib) { E[j] = B[j] = 0; c.Ev[j] = c.Bv[j] = 0; }
        e = 0; a = 0; if (j >= it && X.tel) { const m = D[j] - D[it] + L[j] * 0.5, t = m / Dt; e = X.tel(t, m / s, j); if (X.thd) a = X.thd(t, m / s, j); } sp1(T, c.Tv, j, e, X.TK, X.TDm, dt); sp1(U, c.Uv, j, a, X.TK, X.TDm, dt); if (abs(T[j]) > 0.004 || abs(U[j]) > 0.004) t0 = min(t0, j); else if (j < it) { T[j] = U[j] = 0; c.Tv[j] = c.Uv[j] = 0; }
      }
      if (X.reach && X.reach.w > 0) j0 = max(j0, ib); if (X.treach && X.treach.w > 0) t0 = min(t0, it); if (j0 > t0) j0 = t0; p.set(Q); c.ib = j0; c.it = t0;
      // 地上的部分：照方向一節一節接（長度剛好）
      for (let j = j0; j < t0; j++) { const a = j * 3, ce = cos(e0[j]), l = L[j]; p[a + 3] = p[a] - sin(h[j]) * ce * l; p[a + 4] = p[a + 1] - sin(e0[j]) * l; p[a + 5] = p[a + 2] - cos(h[j]) * ce * l; }
      const low = (i, x, z) => r.gy(x, z) + lerp(c.H[i], c.w[i] * 0.9, X.press), yy = r.y;
      for (let j = j0 - 1; j >= 0; j--) { const a = j * 3, q = a + 3, e = e0[j] * (1 - min(1, abs(E[j]) * 2)) + E[j], g = h[j] + B[j], ce = cos(e), l = L[j]; let x = p[q] + sin(g) * ce * l, y = p[q + 1] + sin(e) * l, z = p[q + 2] + cos(g) * ce * l; if (y < yy + c.H[j] + 1.2) { const f = low(j, x, z); if (y < f) { const dy = clamp(f - p[q + 1], -l * 0.98, l * 0.98), hz = sqrt(l * l - dy * dy), k = ce >= 0 ? 1 : -1; y = p[q + 1] + dy; x = p[q] + sin(g) * hz * k; z = p[q + 2] + cos(g) * hz * k; if (c.Ev[j] < 0) c.Ev[j] *= 0.5; } } p[a] = x; p[a + 1] = y; p[a + 2] = z; }
      c.hw = 0; if (X.reach && X.reach.w > 0) C.reach(r, c, X.reach, ib, low);
      for (let j = t0; j < N; j++) { const a = j * 3, q = a + 3, e = -e0[j] * (1 - min(1, abs(T[j]) * 2)) + T[j], g = h[j] + U[j], ce = cos(e), l = L[j]; let x = p[a] - sin(g) * ce * l, y = p[a + 1] + sin(e) * l, z = p[a + 2] - cos(g) * ce * l; if (y < yy + c.H[j + 1] + 1.2) { const f = low(j + 1, x, z); if (y < f) { const dy = clamp(f - p[a + 1], -l * 0.98, l * 0.98), hz = sqrt(l * l - dy * dy), k = ce >= 0 ? 1 : -1; y = p[a + 1] + dy; x = p[a] - sin(g) * hz * k; z = p[a + 2] - cos(g) * hz * k; } } p[q] = x; p[q + 1] = y; p[q + 2] = z; }
      if (X.treach && X.treach.w > 0) C.treach(r, c, X.treach, it, low);
    },
    /* 頭（嘴尖）伸到某一點：根部是第 ib 個關節 */
    reach(r, c, T, ib, low) {
      const { L, P: p } = c, n = ib + 1, hl = P.headLen * r.s; if (ib < 1) return; for (let i = 0; i < ib; i++) { const a = (ib - i) * 3; FB[i * 3] = p[a]; FB[i * 3 + 1] = p[a + 1]; FB[i * 3 + 2] = p[a + 2]; FL[i] = L[ib - 1 - i]; } FL[ib] = hl; FB[ib * 3] = p[0]; FB[ib * 3 + 1] = p[1]; FB[ib * 3 + 2] = p[2]; { let x = p[0] - p[3], y = p[1] - p[4], z = p[2] - p[5]; const l = hyp(x, y, z) || 1; FB[n * 3] = p[0] + x / l * hl; FB[n * 3 + 1] = p[1] + y / l * hl; FB[n * 3 + 2] = p[2] + z / l * hl; }
      const O = FB.slice(0, (n + 1) * 3); BM.fabrik(FB, FL, n, 1, FB[0], FB[1], FB[2], T.x, T.y, T.z); const w = T.w; let x = O[0], y = O[1], z = O[2];
      for (let i = 1; i <= n; i++) { const q = i * 3, wi = w * smooth(0, T.soft || 0.2, i / n); let dx = lerp(O[q] - O[q - 3], FB[q] - FB[q - 3], wi), dy = lerp(O[q + 1] - O[q - 2], FB[q + 1] - FB[q - 2], wi), dz = lerp(O[q + 2] - O[q - 1], FB[q + 2] - FB[q - 1], wi); const l = hyp(dx, dy, dz) || 1, k = FL[i - 1]; dx *= k / l; dy *= k / l; dz *= k / l; let nx = x + dx, ny = y + dy, nz = z + dz; if (i < n) { const f = low(ib - i, nx, nz); if (ny < f) { const h2 = clamp(f - y, -k * 0.98, k * 0.98), hz = sqrt(k * k - h2 * h2), m = hyp(dx, dz) || 1; ny = y + h2; nx = x + dx / m * hz; nz = z + dz / m * hz; } const a = (ib - i) * 3; p[a] = nx; p[a + 1] = ny; p[a + 2] = nz; } else { c.hx = (nx - x) / k; c.hy = (ny - y) / k; c.hz = (nz - z) / k; c.hw = w; } x = nx; y = ny; z = nz; }
    },
    treach(r, c, T, it, low) { // 尾巴尖端刺到某一點
      const { L, P: p, N } = c, n = N - it, tl = (P.tailLen || 0) * r.s; if (n < 2) return; const m = n + (tl ? 1 : 0); for (let i = 0; i <= n; i++) { const a = (it + i) * 3; FB[i * 3] = p[a]; FB[i * 3 + 1] = p[a + 1]; FB[i * 3 + 2] = p[a + 2]; if (i < n) FL[i] = L[it + i]; } if (tl) { FL[n] = tl; const a = n * 3; const x = FB[a] - FB[a - 3], y = FB[a + 1] - FB[a - 2], z = FB[a + 2] - FB[a - 1], l = hyp(x, y, z) || 1; FB[a + 3] = FB[a] + x / l * tl; FB[a + 4] = FB[a + 1] + y / l * tl; FB[a + 5] = FB[a + 2] + z / l * tl; }
      const O = FB.slice(0, (m + 1) * 3); BM.fabrik(FB, FL, m, 1, FB[0], FB[1], FB[2], T.x, T.y, T.z); let x = O[0], y = O[1], z = O[2]; for (let i = 1; i <= n; i++) { const q = i * 3, wi = T.w * smooth(0, T.soft || 0.2, i / n); let dx = lerp(O[q] - O[q - 3], FB[q] - FB[q - 3], wi), dy = lerp(O[q + 1] - O[q - 2], FB[q + 1] - FB[q - 2], wi), dz = lerp(O[q + 2] - O[q - 1], FB[q + 2] - FB[q - 1], wi); const l = hyp(dx, dy, dz) || 1, k = FL[i - 1]; x += dx * k / l; y += dy * k / l; z += dz * k / l; const f = r.gy(x, z) + c.w[it + i] * 0.8; if (y < f) y = f; const a = (it + i) * 3; p[a] = x; p[a + 1] = y; p[a + 2] = z; }
    },
    /* 關節的位置 → 每一節的方向（背朝上；抬起來的部分順著前一節扭過去，不會突然翻轉） */
    bones(r, c, X, dt) {
      const { N, ids, P: p, f, u, F0, rl } = c, R = r.R, dn = r.done; dn.fill(0); for (let j = 0; j < N; j++) { const a = j * 3; let x = p[a] - p[a + 3], y = p[a + 1] - p[a + 4], z = p[a + 2] - p[a + 5]; const l = hyp(x, y, z) || 1; f[a] = x / l; f[a + 1] = y / l; f[a + 2] = z / l; sp1(rl, c.rlv, j, X.roll ? X.roll(j, j / N) : 0, 30, 8, dt); }
      const up = (j, x, y, z) => { const a = j * 3, k = f[a] * x + f[a + 1] * y + f[a + 2] * z; x -= f[a] * k; y -= f[a + 1] * k; z -= f[a + 2] * k; const l = hyp(x, y, z) || 1; u[a] = x / l; u[a + 1] = y / l; u[a + 2] = z / l; }, carry = (j, k) => { const a = j * 3, q = k * 3; fromTo(R1, f[q], f[q + 1], f[q + 2], f[a], f[a + 1], f[a + 2]); const x = u[q], y = u[q + 1], z = u[q + 2]; up(j, R1[0] * x + R1[1] * y + R1[2] * z, R1[3] * x + R1[4] * y + R1[5] * z, R1[6] * x + R1[7] * y + R1[8] * z); };
      const j0 = min(c.ib, N - 1), t0 = max(c.it, j0); for (let j = j0; j < t0; j++) up(j, 0, 1, 0); for (let j = max(t0, 1); j < N; j++) carry(j, j - 1); if (j0 >= t0) up(j0, 0, 1, 0); for (let j = j0 - 1; j >= 0; j--) carry(j, j + 1);
      for (let j = 0; j < N; j++) { const a = j * 3, i = ids[j], o = i * 9, q = j * 9, w = rl[j], cw = cos(w), sw = sin(w); let x = u[a], y = u[a + 1], z = u[a + 2]; if (w) { const cx = f[a + 1] * z - f[a + 2] * y, cy = f[a + 2] * x - f[a] * z, cz = f[a] * y - f[a + 1] * x; x = x * cw + cx * sw; y = y * cw + cy * sw; z = z * cw + cz * sw; } frame(F1, 0, f[a], f[a + 1], f[a + 2], x, y, z); for (let m = 0; m < 3; m++) for (let n = 0; n < 3; n++) R[o + m * 3 + n] = F1[m * 3] * F0[q + n * 3] + F1[m * 3 + 1] * F0[q + n * 3 + 1] + F1[m * 3 + 2] * F0[q + n * 3 + 2]; r.p[i * 3] = p[a]; r.p[i * 3 + 1] = p[a + 1]; r.p[i * 3 + 2] = p[a + 2]; dn[i] = 1; }
      C.head(r, c, X, dt);
    },
    head(r, c, X, dt) {
      const st = r.st, hd = r.def.bi.head, R = r.R, o = c.ids[0] * 9, p = c.P; if (hd === undefined) return; let ty = 0, tp = 0, tr = 0; const T = X.headT, loc = (x, y, z) => { const lx = R[o] * x + R[o + 3] * y + R[o + 6] * z, ly = R[o + 1] * x + R[o + 4] * y + R[o + 7] * z, lz = R[o + 2] * x + R[o + 5] * y + R[o + 8] * z; return [atan2(lx, lz), -atan2(ly, hyp(lx, lz))]; };
      if (T) { const q = loc(T.x - p[0], T.y - p[1], T.z - p[2]); if (abs(q[0]) < 2.3) { ty = clamp(q[0], -P.headLim[0], P.headLim[0]); tp = clamp(q[1], -P.headLim[1], P.headLim[1]); } } else { ty = 0.25 * sin(st.t * 0.5) * (1 - X.wk * 0.6); tp = 0.06 * sin(st.t * 0.7); } if (c.hw) { const q = loc(c.hx, c.hy, c.hz); ty = lerp(ty, clamp(q[0], -1.4, 1.4), c.hw); tp = lerp(tp, clamp(q[1], -1.4, 1.4), c.hw); } if (X.headP) { const w = X.headP[3] === undefined ? 1 : X.headP[3]; ty = lerp(ty, X.headP[0], w); tp = lerp(tp, X.headP[1], w); tr = (X.headP[2] || 0) * w; }
      const K = X.HK || (c.hw > 0.5 ? 260 : P.headK), D = X.HK ? sqrt(X.HK) * 1.5 : c.hw > 0.5 ? 26 : P.headD, n = Math.ceil(dt / 0.013) || 1; for (let i = 0; i < n; i++) { spr(st, 'hy', ty, K, D, dt / n); spr(st, 'hp', tp, K, D, dt / n); spr(st, 'hr', tr, K, D, dt / n); spr(st, 'jaw', X.jaw, X.JK || 160, X.JK ? sqrt(X.JK) * 1.4 : 17, dt / n); } r.rot(hd, st.hy, st.hp, st.hr); r.fk(hd); r.done[hd] = 1; const j = r.def.bi.jaw; if (j !== undefined) { r.rot(j, 0, max(-0.04, st.jaw) * (P.jawMax || 0.9), 0); r.fk(j); r.done[j] = 1; }
    },
    /* 吞下去的東西沿著身體往後移：那一節變粗 */
    bulge(r, c, X, dt) { const L = r.st.bul, br = 1 + 0.012 * sin(r.st.t * 1.4); for (let i = 0; i < c.N; i++) { let k = br; const d = c.D[i] / r.s; for (const q of L) k += q.k * Math.exp(-((d - q.d) / q.w) * ((d - q.d) / q.w)); if (X && X.bulge) for (const q of X.bulge) k += q[1] * Math.exp(-((d - q[0]) / q[2]) * ((d - q[0]) / q[2])); if (P.fat) k *= P.fat(d, r.st.t); r.sc[c.ids[i]] = k; } },
    /* ---------- 一對一對的手 ---------- */
    legs(r, c, X, dt) {
      const st = r.st, s = r.s, v = st.v, FT = r.feet, f = GA.f(v / s) * (st.fk || 1), duty = GA.duty, swT = clamp((1 - duty) / f, 0.12, 0.6), stT = duty / f; let far = 0; for (const t of FT) { C.home(r, t, 0, QO.h2 || (QO.h2 = {})); const q = QO.h2; t.df = hyp(t.x - q.x, t.z - q.z) / s; if (!t.sw && t.bw < 0.1) far = max(far, t.df); } const mv = v > 0.15 || far > GA.settle || abs(st.yr) > 0.25; if (mv) st.ph += f * dt; r.ph = st.ph;
      for (const t of FT) {
        const i = t.sg, a3 = t.a * 3; r.inheritRaw(t.a); const px = r.p[a3], py = r.p[a3 + 1], pz = r.p[a3 + 2], up2 = c.P[i * 3 + 1] - c.Q[i * 3 + 1], hi = up2 > 0.34 * s || hyp(c.P[i * 3] - c.Q[i * 3], c.P[i * 3 + 2] - c.Q[i * 3 + 2]) > 0.55 * s ? 1 : 0; t.bw += clamp(hi - t.bw, -dt * 7, dt * 3.5); const w = smooth(0, 1, t.bw);
        // 地上的落腳點
        if (t.bw > 0.6) { C.home(r, t, 0, t); t.sw = t.air = true; t.s = 0; } else {
          if (t.air) { t.air = t.sw = false; t.armed = false; r.landed.push(t); r.stepped = t.k + 1; }
          const q = frac(st.ph - t.off); if (q < duty) t.armed = true; if (!t.sw && ((mv && q >= duty && t.armed && t.df > 0.06) || t.df > GA.far)) { t.sw = true; t.armed = false; t.u = 0; t.fx = t.x; t.fy = t.y; t.fz = t.z; t.T = t.df > GA.far ? swT * 0.75 : swT; t.jx = rnd(-0.14, 0.14); t.jz = rnd(-0.16, 0.16); }
          if (t.sw) { t.T = min(t.T, swT * 1.15); t.u += dt / t.T; const e = min(1, t.u), rem = (1 - e) * t.T; C.home(r, t, v * (rem + stT * 0.48), QS); if (e >= 1) { t.sw = false; t.s = 0; t.x = QS.x; t.y = QS.y; t.z = QS.z; r.landed.push(t); r.stepped = t.k + 1; } else { const k = smooth(0.05, 0.9, e), arc = e < 0.55 ? smooth(0, 0.55, e) : 1 - Math.pow((e - 0.55) / 0.45, 2.2); t.x = lerp(t.fx, QS.x, k); t.z = lerp(t.fz, QS.z, k); t.y = lerp(t.fy, QS.y, k) + GA.lift * s * arc; t.s = e; } }
        }
        let tx = t.x, ty = t.y + (GA.ankle || 0.03) * s, tz = t.z; const io = c.ids[i] * 9, R = r.R, rx = (x, y, z) => R[io] * x + R[io + 1] * y + R[io + 2] * z, ry = (x, y, z) => R[io + 3] * x + R[io + 4] * y + R[io + 5] * z, rz = (x, y, z) => R[io + 6] * x + R[io + 7] * y + R[io + 8] * z;
        if (w > 0) { const G1 = GA.air, tt = st.t * (2.2 + 0.25 * (t.k % 3)) + t.rp, gr = X.spread, ax = t.sd * (G1[0] + 0.45 * gr + 0.16 * sin(tt)) * s, ay = (G1[1] + 0.35 * sin(tt * 0.8 + 1)) * s, az = (G1[2] + 0.35 * cos(tt * 0.9) + 0.3 * gr) * s, qx = px + rx(ax, ay, az), qy = py + ry(ax, ay, az), qz = pz + rz(ax, ay, az); const w2 = smooth(0.2, 1, t.bw); tx = lerp(tx, qx, w2); ty = lerp(ty, qy, smooth(0, 0.7, t.bw)); tz = lerp(tz, qz, w2); } /* 離地的時候手先往上抬、再往外伸，才不會在地上拖 */ if (X.hand) { const q = X.hand(t, px, py, pz); if (q && q.w) { tx = lerp(tx, q.x, q.w); ty = lerp(ty, q.y, q.w); tz = lerp(tz, q.z, q.w); } } if (w > 0 || X.hand) ty = max(ty, r.gy(tx, tz) + (GA.ankle || 0.03) * s); // 抬起來亂抓的手不可以伸進地裡
        const o1 = t.sd * (GA.pole ? GA.pole[0] : 0.35), o2 = GA.pole ? GA.pole[1] : 1, o3 = GA.pole ? GA.pole[2] : 0.05; C.ik(r, t, tx, ty, tz, rx(o1, o2, o3), ry(o1, o2, o3), rz(o1, o2, o3));
      }
    },
    /* 上臂、前臂（手掌算在前臂裡）：指尖到 t，手肘朝 p 那邊彎 */
    ik(r, L, tx, ty, tz, px, py, pz) {
      const s = r.s, a = L.a, A = a * 3, J = r.def.J, f3 = L.f * 3, l1 = hyp(J[f3] - J[A], J[f3 + 1] - J[A + 1], J[f3 + 2] - J[A + 2]) * s, l2 = hyp(L.tp[0] - J[f3], L.tp[1] - J[f3 + 1], L.tp[2] - J[f3 + 2]) * s, p = r.p; let dx = tx - p[A], dy = ty - p[A + 1], dz = tz - p[A + 2], d = hyp(dx, dy, dz) || 1e-6; dx /= d; dy /= d; dz /= d; d = clamp(d, abs(l1 - l2) * 1.05 + 1e-3, (l1 + l2) * 0.998); const k = px * dx + py * dy + pz * dz; let mx = px - dx * k, my = py - dy * k, mz = pz - dz * k; const ml = hyp(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml; const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = sqrt(1 - ca * ca); r.aimAt(a, L.f, p[A] + (dx * ca + mx * sa) * l1, p[A + 1] + (dy * ca + my * sa) * l1, p[A + 2] + (dz * ca + mz * sa) * l1); r.inheritRaw(L.f); r.aim(L.f, p[A] + dx * d, p[A + 1] + dy * d, p[A + 2] + dz * d); r.done[a] = r.done[L.f] = 1;
    },
    /* ---------- 倒下 ---------- */
    die(r, o) {
      const st = r.st, c = st.c, N = c.N, n = N + 2, P0 = c.P; st.dead = true; st.deadT = 0; c.V = new Float64Array(n * 3); c.VO = new Float64Array(n * 3); c.VL = new Float64Array(n); c.VR = new Float64Array(n); c.acc = 0; c.hitT = 0; c.high = 0; const hl = P.headLen * r.s * 0.8, hd = r.def.bi.head, R = r.R, V = c.V; // 0＝頭尖、1…N+1＝每個關節
      if (hd !== undefined) { const m = hd * 9; V[0] = P0[0] + R[m + 2] * hl; V[1] = P0[1] + R[m + 5] * hl; V[2] = P0[2] + R[m + 8] * hl; } else { V[0] = P0[0] + c.f[0] * hl; V[1] = P0[1] + c.f[1] * hl; V[2] = P0[2] + c.f[2] * hl; } for (let i = 0; i <= N; i++) { for (let k = 0; k < 3; k++) V[(i + 1) * 3 + k] = P0[i * 3 + k]; c.high = max(c.high, P0[i * 3 + 1] - r.gy(P0[i * 3], P0[i * 3 + 2]) - c.H[i]); c.VL[i + 1] = i < N ? c.L[i] : 0; c.VR[i + 1] = c.w[i] * P.deadH; } c.VL[0] = hl; c.VR[0] = c.w[0] * P.deadH * (P.headR || 0.7);
      const vx = ((o && o.vx) || 0) * 0.8 + (st.vx || 0) * 0.4, vz = ((o && o.vz) || 0) * 0.8 + (st.vz || 0) * 0.4, h = 1 / 60; for (let i = 0; i < n; i++) { const k = i < 5 ? 1 : 0; c.VO[i * 3] = V[i * 3] - vx * h * k; c.VO[i * 3 + 1] = V[i * 3 + 1]; c.VO[i * 3 + 2] = V[i * 3 + 2] - vz * h * k; }
      const sd = Math.random() < 0.5 ? -1 : 1, p1 = rnd(0, 6.28); c.rt = new Float64Array(N); for (let j = 0; j < N; j++) c.rt[j] = clamp(sd * P.deadRoll * (0.55 + 0.6 * sin(p1 + j * 0.42) + 0.25 * sin(p1 * 2 + j * 0.9)), -P.deadRoll * 1.3, P.deadRoll * 1.3); for (const f of r.feet) { f.t0 = 0.1 + f.sg * P.limp + rnd(0, 0.12); f.cx = rnd(0.72, 0.98); f.cz = rnd(-0.7, 0.45); f.dx = f.x; f.dy = f.y; f.dz = f.z; if (f.bw > 0.4) { const q = r.at(f.f, f.tp, QO); f.dx = q.x; f.dy = q.y; f.dz = q.z; } } c.E.fill(0); if (P.die) P.die(r, o);
    },
    dead(r, dt) {
      const st = r.st, c = st.c, N = c.N, V = c.V, VO = c.VO, n = N + 2, h = 1 / 60, DD = st.deadT += dt; c.acc = min(c.acc + dt, 0.12); let mv = 0, k0 = 0; const TW = P.limp, rel = i => 0.05 + max(0, i - 1) * TW;
      while (c.acc >= h) { c.acc -= h; k0++; mv = 0; const T = DD - c.acc;
        for (let i = 0; i < n; i++) { const q = i * 3, on = sat((T - rel(i)) / 0.45), g = r.gy(V[q], V[q + 2]) + c.VR[i], gr = V[q + 1] <= g + 0.02, fr = gr ? 0.72 : 0.996, x = V[q], y = V[q + 1], z = V[q + 2]; if (on <= 0) { VO[q] = x; VO[q + 1] = y; VO[q + 2] = z; continue; } V[q] += (x - VO[q]) * fr; V[q + 1] += (y - VO[q + 1]) * 0.99 - 9.8 * h * h * on * (1 - 0.35 * (1 - on)); V[q + 2] += (z - VO[q + 2]) * fr; VO[q] = x; VO[q + 1] = y; VO[q + 2] = z; }
        for (let it = 0; it < 12; it++) { for (let i = 0; i < n - 1; i++) { const a = i * 3, b = a + 3, dx = V[b] - V[a], dy = V[b + 1] - V[a + 1], dz = V[b + 2] - V[a + 2], l = hyp(dx, dy, dz) || 1e-6, wa = T > rel(i) ? 1 : 0, wb = T > rel(i + 1) ? 1 : 0, w = wa + wb; if (!w) continue; const f = (l - c.VL[i]) / l / w; V[a] += dx * f * wa; V[a + 1] += dy * f * wa; V[a + 2] += dz * f * wa; V[b] -= dx * f * wb; V[b + 1] -= dy * f * wb; V[b + 2] -= dz * f * wb; }
          for (let i = 0; i < n - 2; i++) { const a = i * 3, b = a + 6, L0 = (c.VL[i] + c.VL[i + 1]) * P.minBend, dx = V[b] - V[a], dy = V[b + 1] - V[a + 1], dz = V[b + 2] - V[a + 2], l = hyp(dx, dy, dz) || 1e-6; if (l >= L0) continue; const wa = T > rel(i) ? 1 : 0, wb = T > rel(i + 2) ? 1 : 0, w = wa + wb; if (!w) continue; const f = (l - L0) / l / w * 0.6; V[a] += dx * f * wa; V[a + 1] += dy * f * wa; V[a + 2] += dz * f * wa; V[b] -= dx * f * wb; V[b + 1] -= dy * f * wb; V[b + 2] -= dz * f * wb; }
          for (let i = 0; i < n; i++) { const q = i * 3, g = r.gy(V[q], V[q + 2]) + c.VR[i]; if (V[q + 1] < g) { const vy = (VO[q + 1] - V[q + 1]) / h; if (it === 0 && vy > c.hitT) c.hitT = vy; V[q + 1] = g; if (VO[q + 1] > g) VO[q + 1] = g - min(0.05, (VO[q + 1] - g) * 0.22); } } }
        for (let i = 0; i < n; i++) { const q = i * 3; if (r.wall && (i & 1) === 0 && T > rel(i)) { const w = QP; w.x = V[q]; w.z = V[q + 2]; if (r.wall(w, c.VR[i] * 0.9, V[q + 1])) { V[q] = w.x; V[q + 2] = w.z; } } mv = max(mv, abs(V[q] - VO[q]) + abs(V[q + 1] - VO[q + 1]) + abs(V[q + 2] - VO[q + 2])); } }
      if (r.rag && !r.rag.hit && ((c.high > 0.8 && c.hitT > 2.2) || DD > (c.high > 0.8 ? 1.6 : 0.55))) r.rag.hit = 4; const p = c.P, R = r.R; for (let i = 0; i <= N; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = V[(i + 1) * 3 + k];
      const X = c.X = Object.assign(c.X || {}, { roll: j => c.rt[j] * smooth(0, 1.1, DD - rel(j + 1)), headT: null, headP: null, jaw: 0.75 * smooth(0, 1, DD) + 0.1 * Math.exp(-DD * 0.7) * sin(DD * 9), reach: null, bulge: null, dead: smooth(0, 1.4, DD), dt, v: 0, wk: 0, spread: 0 }); c.ib = 0; c.it = N; { let x = V[0] - V[3], y = V[1] - V[4], z = V[2] - V[5]; const l = hyp(x, y, z) || 1; c.hx = x / l; c.hy = y / l; c.hz = z / l; c.hw = 1; } C.bones(r, c, X, max(dt, 1e-3));
      for (const f of r.feet) { // 手一對一對軟掉：手肘倒向旁邊，手掌滑開攤在地上，偶爾抽一下
        r.inheritRaw(f.a); const a3 = f.a * 3, i = f.sg, w = smooth(0, 0.8, DD - f.t0), q = c.h2 || (c.h2 = {}), fx = c.f[i * 3], fz = c.f[i * 3 + 2], l = hyp(fx, fz) || 1, ux = fx / l, uz = fz / l, reach = (GA.home[0] || abs(f.tp[0])) * f.cx * r.s; q.x = r.p[a3] + uz * f.sd * reach * 0.72 + ux * f.cz * r.s; q.z = r.p[a3 + 2] - ux * f.sd * reach * 0.72 + uz * f.cz * r.s; q.y = r.gy(q.x, q.z) + (GA.deadY || 0.09) * r.s; const tw = Math.exp(-DD * 0.55) * max(0, sin(DD * 13 + f.rp * 3) - 0.55) * 0.5 * r.s; const tx = lerp(f.dx, q.x, w), tz = lerp(f.dz, q.z, w), ty = max(lerp(f.dy, q.y, w), r.gy(tx, tz) + 0.05) + tw, g = r.gy(r.p[a3], r.p[a3 + 2]), lo = sat((r.p[a3 + 1] - g) / (0.9 * r.s)), hz = f.cz > -0.1 ? -1 : 1, py = lerp(1, 0.22 + 0.5 * lo, w); C.ik(r, f, tx, ty, tz, uz * f.sd * 0.5 + ux * hz * w, py, -ux * f.sd * 0.5 + uz * hz * w); const e = f.f * 3, ge = r.gy(r.p[e], r.p[e + 2]) + 0.1 * r.s; if (r.p[e + 1] < ge) { C.ik(r, f, tx, ty, tz, uz * f.sd * 0.4, 1, -ux * f.sd * 0.4); }
      }
      for (const T of st.ropes) BM.rope(r, T, dt); if (P.bones) P.bones(r, X, dt, r.def.bi); for (let i = 0; i < r.nb; i++) if (!c.own[i] && !r.done[i]) r.inherit(i); C.bulge(r, c, null, dt); if (P.late) P.late(r, X, dt, r.def.bi); if (DD > 2.5 + N * TW && (mv < 0.0015 || DD > 9) && k0) r.frozen = true;
    }
  };
  return C;
};
/* 把離頭 D 公尺的那一點釘在地上（立起來的時候，後半身不動）；BM.chainPin(r, 0) 放開 */
BM.chainPin = function (r, D) { const c = r.st.c; if (!D) { c.pin = null; return; } if (c.pin && c.pin.D === D) return; const q = qAt(r, c, D * r.s, QO), X = c.px, Z = c.pz; let b = 1e9, bi = X.length; for (let i = X.length - 1; i >= 6; i--) { const d = hyp(X[i] - q.x, Z[i] - q.z); if (d < b) { b = d; bi = i; } else if (d > b + 3) break; } c.pin = { D, n: min(X.length, bi + 1), x: q.x, z: q.z }; };
/* 頭繞著身上某一點轉（那一點離頭 D 公尺，留在原地）：回傳頭的新位置。dy 轉多少弧度、str 0～1 順便把這一段拉直 */
BM.chainAim = function (r, D, dy, str, o) { const c = r.st.c, q = c.pin ? c.pin : qAt(r, c, D * r.s, QO), dx = r.x - q.x, dz = r.z - q.z, l = hyp(dx, dz) || 1, a = atan2(dx, dz) + dy, l2 = lerp(l, D * r.s * 0.985, str || 0); o = o || {}; o.x = q.x + sin(a) * l2; o.z = q.z + cos(a) * l2; o.bx = q.x; o.bz = q.z; o.a = a; return o; };
/* 繞圈：頭沿著圓走。o {x, z, yaw}（遊戲裡是 n，看模型時是 S）、c 圓心 {x, z}、rr 半徑、dir 1＝往牠的左邊轉；回傳走的速度 */
BM.chainRing = function (o, c, rr, dir, v, dt) { const dx = o.x - c.x, dz = o.z - c.z, d = hyp(dx, dz) || 1, a = atan2(dx, dz), da = dir * v * dt / max(rr, 0.5), r2 = d + (rr - d) * min(1, dt * 2.6), b = a + da; o.x = c.x + sin(b) * r2; o.z = c.z + cos(b) * r2; const ty = b + dir * PI / 2; o.yaw += clamp(angd(ty - o.yaw), -dt * 5, dt * 5); return v; };
/* 頭往後 d 公尺那一點現在在哪裡（抬起來也算） */
BM.chainAt = function (r, d, o) { const c = r.st.c, D = c.D, N = c.N, p = c.P; d = clamp(d * r.s, 0, c.len); let i = 0; while (i < N - 1 && D[i + 1] < d) i++; const t = (d - D[i]) / c.L[i], a = i * 3; o = o || {}; o.x = lerp(p[a], p[a + 3], t); o.y = lerp(p[a + 1], p[a + 4], t); o.z = lerp(p[a + 2], p[a + 5], t); o.r = lerp(c.w[i], c.w[i + 1], t); o.i = i; o.h = c.h[i]; return o; };
/* 離 (x, z) 最近的那一節（up 公尺以上的不算） */
BM.chainNear = function (r, x, z, up, o, y0) { const c = r.st.c, N = c.N, p = c.P, g = c.g; let bd = 1e9; o = o || {}; for (let i = 0; i < N; i++) { const a = i * 3; if (up !== undefined && min(p[a + 1], p[a + 4]) - c.w[i] - (y0 === undefined ? g[i] : y0) > up) continue; const ex = p[a + 3] - p[a], ez = p[a + 5] - p[a + 2], l = ex * ex + ez * ez, t = l > 1e-6 ? clamp(((x - p[a]) * ex + (z - p[a + 2]) * ez) / l, 0, 1) : 0, qx = p[a] + ex * t, qz = p[a + 2] + ez * t, w = lerp(c.w[i], c.w[i + 1], t), d = hyp(x - qx, z - qz) - w; if (d < bd) { bd = d; o.x = qx; o.z = qz; o.y = lerp(p[a + 1], p[a + 4], t); o.r = w; o.i = i; o.d = d; o.t = t; } } o.d = bd; return o; };

/* ================= 行為 ================= */
const BS = G.beasts, UD = G.undead, W = G.world, E = G.ent; if (!BS || !BS.add || !BS.api || !W || !E) return;
const { X: XX, P: PL, R, hitPlayer, hurtNpc } = BS.api, LIST = BM.chains = [], NR = {}, NQ = {}, QH = {};
/* 讓 S（BS.add 的那一份）變成長身體：
   o：piv 站著轉身時，頭往後幾公尺的地方不動（預設 3）、rad 身體多粗（撞車、推人；預設用骨架的）、trample 走路時碰到的人扣多少血（0＝只推開）、msg 被壓到的字 */
BS.chain = function (S, o) {
  o = Object.assign({ piv: 3, trample: 7, msg: '被牠的身體撞到了！' }, o); const each0 = S.each, make0 = S.onMake, die0 = S.onDie, gone0 = S.onGone, hit0 = S.onHit;
  S.onMake = function (n, u, q) { const r = u.rig; r.nn = n; u.long = o; u.ly = n.yaw; r.x = n.x; r.z = n.z; r.yaw = n.yaw; r.place(n.x, n.z, n.yaw); r.pull = pull; r.push2 = push; u.hx = n.x; u.hz = n.z; u.fr = 1; LIST.push(n); if (make0) make0(n, u, q); };
  S.each = function (n, u, dt) { back(n, u); if (!u.free) swing(n, u, dt); bodyHits(n, u, dt, o); if (each0) each0(n, u, dt); };
  S.onHit = function (n, u, part, dmg, kind, x, y, z, ...a) { u.rig.hitI = BM.chainNear(u.rig, x, z, undefined, QH).i; return hit0 ? hit0(n, u, part, dmg, kind, x, y, z, ...a) : undefined; };
  S.onDie = function (n, u, ...a) { back(n, u); u.ex = 0; if (die0) die0(n, u, ...a); }; S.onGone = function (n, u) { const i = LIST.indexOf(n); if (i >= 0) LIST.splice(i, 1); if (gone0) gone0(n, u); }; return S;
};
/* n.x、n.z 平常放在「離玩家最近的那一節」，刀、拳頭、瞄準、聲音才會照身體的位置算；輪到牠自己動的時候先放回頭那裡 */
function push(r) { const n = r.nn, u = n && n.und; if (!u || n.hp <= 0 || r.mode === 'rag') return; const p = PL(), q = BM.chainNear(r, p.x, p.z, 1.9, NR); u.hx = r.x; u.hz = r.z; if (q.d > 60) { u.ex = 0; return; } n.x = u.px = q.x; n.z = u.pz = q.z; u.rad0 = u.rad0 || u.rad; u.rad = q.r; u.ex = 1; }
function back(n, u) { if (!u.ex) return; n.x = u.hx + (n.x - u.px); n.z = u.hz + (n.z - u.pz); u.rad = u.rad0; u.ex = 0; }
function pull(r) { const n = r.nn, u = n && n.und; if (!u || !u.ex) return; back(n, u); r.x = n.x; r.z = n.z; r.y = r.gy(r.x, r.z); }
/* 站著轉身：頭不是在原地自轉，是繞著身上的一點擺過去 */
function swing(n, u, dt) { const r = u.rig, dy = U.angDiff(u.ly, n.yaw), D = u.piv || u.long.piv; u.ly = n.yaw; BM.chainPin(r, u.piv || 0); const w = u.piv ? 1 : 1 - smooth(0.4, 1.6, r.st.v); if ((abs(dy) > 1e-4 || u.piv) && w > 0.01) { r.x = n.x; r.z = n.z; const q = BM.chainAim(r, D, dy * w, (u.str || 0) * min(1, dt * 5)); n.x = q.x; n.z = q.z; if (!u.piv) { const k = abs(dy) * w * 1.1; n.x += sin(n.yaw) * k; n.z += cos(n.yaw) * k; } W.collide(n, u.rad * 0.8); } }
/* 整條身體：推開車子、推開人，走得快的時候會壓傷人 */
function bodyHits(n, u, dt, o) {
  const r = u.rig, c = r.st.c, N = c.N, p = c.P, x0 = n.x, z0 = n.z, r0 = u.rad, sp = r.st.v, pl = PL(), t = G.t; u.alt2 = (u.alt2 || 0) ^ 1;
  for (let i = 1 + u.alt2; i <= N; i += 2) { const a = i * 3; if (p[a + 1] - c.w[i] - c.g[i] > 1.7) continue; n.x = p[a]; n.z = p[a + 2]; u.rad = c.w[i] * 0.92; XX.bossVeh(n, u, dt); } n.x = x0; n.z = z0; u.rad = r0;
  if (XX.canHurt('player') && !pl.veh && !pl.room && !(UD.hold && UD.hold.n === n) && !u.noPush) { const q = BM.chainNear(r, pl.x, pl.z, 1.5, NQ, pl.y); if (q.d < 0.32 && q.d > -9) { const dx = pl.x - q.x, dz = pl.z - q.z, l = hyp(dx, dz) || 1, k = (0.32 - q.d) * min(1, dt * 14); pl.x += dx / l * k; pl.z += dz / l * k; W.collide(pl, 0.32); const mv = u.hitV || sp; if (o.trample && mv > 2.2 && !(u.trT > t)) { u.trT = t + 1.1; hitPlayer(n, o.trample, dx / l, dz / l, mv > 6 ? 3.5 : 0, o.msg); } } }
  if ((u.nT = (u.nT || 0) - dt) <= 0) { u.nT = 0.12; const mv = u.hitV || sp; for (let i = 0; i <= N; i += 2) { const a = i * 3; if (p[a + 1] - c.w[i] - c.g[i] > 1.5) continue; XX.near(p[a], p[a + 2], c.w[i] + 0.4, (m, d) => { if (m === n || (m.und && (m.und.big || m.und === u)) || (m.undHeld > t && m.undBy === n)) return; const dx = m.x - p[a], dz = m.z - p[a + 2], l = hyp(dx, dz) || 1, k = c.w[i] + 0.4 - d; m.x += dx / l * k * 0.6; m.z += dz / l * k * 0.6; if (mv > 2.2 && !m.und && !(m.chT > t) && XX.canHurt(m)) { m.chT = t + 1.4; XX.fling(m, dx / l, dz / l, 2 + mv * 0.4, 2.4, (o.trample || 6) * 3, n); if (m.hp <= 0) BS.stats.kills++; } }); } }
}
BS.chainRing = BM.chainRing;
/* 爆炸：量到離爆炸最近的那一節，不是離玩家最近的 */
{ const A = G.arms, f0 = A && A.blast; if (f0 && !f0.chain) { const f = A.blast = function (x, y, z) { const sv = []; for (const n of LIST) { const u = n.und; if (n.hp <= 0 || n.removed || !u || !u.rig || !u.ex) continue; const q = BM.chainNear(u.rig, x, z, undefined, {}); sv.push([n, n.x, n.z, q.x, q.z, u.rad]); n.x = q.x; n.z = q.z; u.rad = q.r; } try { return f0.apply(this, arguments); } finally { for (const [n, a, b, x1, z1, r0] of sv) if (n.hp > 0 && n.und.ex) { n.x = a + (n.x - x1); n.z = b + (n.z - z1); n.und.rad = r0; } } }; f.chain = true; } }
})();
