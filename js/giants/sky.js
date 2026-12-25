'use strict';
/* 會飛的怪物共用的腦（sky.js）：在街道上空巡邏、盤旋、俯衝、懸停、被打下來摔到地上。
   骨架動作不在這裡：翅膀在 js/giants/wings.js，浮肺怪在自己的檔案。兩邊靠 r.fly 溝通：

   這個檔案每一格寫進 r.fly（r＝n.u.rig），骨架的 pose(r, dt, 速度) 讀來擺姿勢：
     air    1＝在空中；0＝已經摔在地上（死了以後才會變 0）
     vy     往上（正）往下（負）的速度，公尺／秒
     bank   轉彎時身體往旁邊傾多少（弧度，正＝往牠的左邊壓）
     pitch  頭抬多高（弧度，正＝往上）
     flap   0 滑翔 … 1 用力拍翅膀
     fold   0 翅膀全開 … 1 半收（俯衝）
     hover  0 往前飛（身體放平） … 1 停在空中（身體直立、腳垂下、拍得快）
     v      水平速度（公尺／秒）
     dive   0～1 正在收翅膀衝下來
     land   0～1 趴在地上（直直砸下來那一招落地以後，還沒飛起來）
     gy     牠正下方地面的高度（世界座標；影子、垂下來的觸手用）
   原點＝全身最低點（腳爪或觸手根部）離地 u.alt 公尺；雕塑時的姿勢＝翅膀張開、停在空中。

   死掉：ctl.die(r, { vx, vz }) 開始軟掉、翅膀往上飄、慢慢翻滾；高度由這個檔案往下掉，落地那一格 r.fly.air 變 0（同時有巨響和灰塵），骨架再攤平在地上。
        掉下來的時候，位置由這個檔案每一格寫進 r.x、r.z、r.alt：pose 要從這三個值擺根骨頭，不要自己另外算掉落。

   行為那邊（BS.add）寫：
     BS.add({ id, cls: 'sky' 或 'flock', fly: BS.sky({ … }), attacks: [ { k: 'swoop', dive: {…} }, … ] })
   BS.sky 的參數和俯衝招式的寫法在下面。 */
/* ---------- BS.sky(P)：平常怎麼飛 ----------
     span  翅膀張開時半邊多寬（公尺；離房子多遠要看它）      v   平常飛多快      vmax 追人最快      turn 每秒最多轉幾弧度
     alt   [低, 高] 有目標時在頭頂上多高來回（預設 [10, 14]）  high [低, 高] 沒有目標時多高（預設 [18, 28]，經過房子會自己拉高）
     climb／sink 每秒最多升／降幾公尺    glide 滑翔的時間比例 0～1（鳥 0.5、蟲 0）
     float 1＝飄的（浮肺怪）：不來回飛，停在目標旁邊 keep 公尺、慢慢飄
   ---------- BS.dive(o)：俯衝（放進出招表：{ k: 'swoop', ...BS.dive({…}), hits: [[0.6, fn]], cd, own, tip }） ----------
     進度固定：0～0.22 往上一挺、對準（預兆，地上出現影子）；0.22～0.6 收翅膀衝下來；**0.6 到最低點（打到人的那一格）**；0.6～1 拉高飛走。位置在 0.36 鎖定，閃得掉。
     v 衝下來多快、low 最低點離地多高（原點＝腳爪）、out 衝過頭多遠、up 拉到多高、w 半收翅膀時半邊多寬、min／max 多遠可以開始、dur [最短, 最長] 秒
     steep: 1＝飛到頭頂再直直砸下來：0～0.34 飛到正上方、0.34～0.44 停一下、0.44～0.6 掉下來、0.6～0.8 趴在地上（可以打）、0.8～1 飛起來
   沒有寫 dive 的招式：停在空中做（r.fly.hover＝1），D.at [近, 遠] 會先飛到這個距離、D.alt 停多高。
   ---------- 抓著人飛 ----------
     BS.grab 之後會自己拉到 9 公尺左右沿著街飛，時間到放開（玩家摔下來不會扣大血）；抓著人的時候不出別的招。 */
(function () {
const BS = G.beasts, BM = G.beastMdl, UD = G.undead, W = G.world; if (!BS || !BS.add || !BS.api || !W || !W.eachPoly || !W.geo) return;
const { X, P, R, VF, phone, low, sat, area, hitPlayer, dust, snd } = BS.api, { clamp, lerp, angDiff } = U, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, atan2 = Math.atan2, sqrt = Math.sqrt;
const smooth = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }, ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/* ================= 房子多高：四公尺一格，算過就記住 ================= */
const CS = 4, RC = new Map(), pip = W.geo.pip, nr = W.geo.near; if (W.onRegion) W.onRegion.push(() => RC.clear());
function cell(i, j) {
  const x = (i + 0.5) * CS, z = (j + 0.5) * CS, q = CS * 0.7; let h = 0;
  W.eachPoly(x - q, z - q, x + q, z + q, (p, hh) => { hh = hh || 10; if (hh <= h) return; let hit = pip(p, x, z); for (let a = 0, n = p.length, b = n - 2; a < n && !hit; b = a, a += 2) if (nr(x, z, p[b], p[b + 1], p[a], p[a + 1])[3] < CS * CS * 0.4) hit = true; if (hit) h = hh; });
  const d = W.hwAt && W.hwAt(x, z, undefined, 3); if (d && d.h + 1.4 > h) h = d.h + 1.4; /* 國道橋面 */ if (UD.nearReal(x, z, X.SAFE.big)) h = max(h, 30); /* 醫院前面那幾位：不從他們頭上低飛 */ return h;
}
const roof = BS.roofAt = (x, z) => { const i = Math.floor(x / CS), j = Math.floor(z / CS), k = i * 200003 + j; let h = RC.get(k); if (h === undefined) { if (RC.size > 40000) RC.clear(); RC.set(k, h = cell(i, j)); } return h; };
/* 兩公尺一格、只算真的房子（3.6 公尺以上；長椅、矮牆、站牌不擋飛的）：低飛、俯衝、找街道用這個 */
const FC = 2, RF = new Map(); if (W.onRegion) W.onRegion.push(() => RF.clear());
function fine(x, z) {
  const i = Math.floor(x / FC), j = Math.floor(z / FC), k = i * 400009 + j; let h = RF.get(k); if (h !== undefined) return h; if (RF.size > 90000) RF.clear(); h = 0; const cx = (i + 0.5) * FC, cz = (j + 0.5) * FC, q = 1.2;
  W.eachPoly(cx - q, cz - q, cx + q, cz + q, (p, hh) => { hh = hh || 10; if (hh < 3.6 || hh <= h) return; let hit = pip(p, cx, cz); for (let a = 0, n = p.length, b = n - 2; a < n && !hit; b = a, a += 2) if (nr(cx, cz, p[b], p[b + 1], p[a], p[a + 1])[3] < 1.1) hit = true; if (hit) h = hh; });
  const d = W.hwAt && W.hwAt(cx, cz, undefined, 2); if (d && d.h + 1.4 > h) h = d.h + 1.4; if (UD.nearReal(cx, cz, X.SAFE.big)) h = max(h, 30); RF.set(k, h); return h;
}
BS.bldAt = fine;
const fine3 = (x, z, a, w) => { const c = cos(a) * w, s = sin(a) * w; let h = max(fine(x, z), fine(x + c, z - s), fine(x - c, z + s)); if (w > 1.6) h = max(h, fine(x + c * 0.5, z - s * 0.5), fine(x - c * 0.5, z + s * 0.5)); return h; };
const fineAll = (x, z, r) => { let h = fine(x, z); for (let k = 0; k < 8; k++) h = max(h, fine(x + sin(k * 0.7854) * r, z + cos(k * 0.7854) * r)); if (r > 2.4) for (let k = 0; k < 6; k++) h = max(h, fine(x + sin(k * 1.0472) * r * 0.5, z + cos(k * 1.0472) * r * 0.5)); return h; };
/* 離地 y 往 a 方向飛，多遠會撞到真的房子（最遠看到 L） */
function clearLow(x, z, a, y, w, L) { for (let s = FC; s <= L; s += FC) if (fine3(x + sin(a) * s, z + cos(a) * s, a, w) > y) return s - FC; return L; }
/* 這一點、左右各 w 公尺以內最高的屋頂（a＝前進方向） */
const top3 = (x, z, a, w) => { const c = cos(a) * w, s = sin(a) * w; return max(roof(x, z), roof(x + c, z - s), roof(x - c, z + s), roof(x + c * 0.5, z - s * 0.5), roof(x - c * 0.5, z + s * 0.5)); };
const topAll = (x, z, r) => { let h = roof(x, z); for (let k = 0; k < 8; k++) h = max(h, roof(x + sin(k * 0.7854) * r, z + cos(k * 0.7854) * r)); return h; };
BS.topAll = topAll;
/* 從 (x,z) 往 a 方向、離地 y 那麼高飛，多遠會撞到房子（最遠看到 L） */
function clearTo(x, z, a, y, w, L) { for (let s = CS; s <= L; s += CS) if (top3(x + sin(a) * s, z + cos(a) * s, a, w) > y) return s - CS; return L; }

/* ================= 移動 ================= */
/* 往 (gx, gz)、離地 ga 飛。會自己繞開比牠高太多的樓、經過矮的房子就拉高、轉彎時傾斜 */
function steer(n, u, C, dt, gx, gz, ga, gv, o) {
  const F = u.F, f = u.rig.fly, dx = gx - n.x, dz = gz - n.z, d = hyp(dx, dz), w = C.span * 0.62; let want = d > 0.6 ? atan2(dx, dz) : n.yaw;
  if ((F.chk = (F.chk || 0) - dt) <= 0) { // 前面有高樓就換方向（每 0.15 秒看一次）
    F.chk = 0.15; const L = min(24, max(8, d)), y = u.alt + 5; let b = 0, bc = 1e9; for (const q of [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6, -2.6]) { const cl = clearTo(n.x, n.z, want + q, y, w, L), c = abs(q) + (1 - cl / L) * 3.2 + (F.dv !== undefined ? abs(q - F.dv) * 0.25 : 0); if (c < bc) { bc = c; b = q; F.cl = cl; } } F.dv = b;
    let fl = top3(n.x, n.z, n.yaw, w); for (const s of [4, 9, 15]) if (s < max(6, F.v * 1.9)) fl = max(fl, top3(n.x + sin(n.yaw) * s, n.z + cos(n.yaw) * s, n.yaw, w)); F.floor = fl > 0.6 ? fl + (C.clr || 2.2) : 0;
  }
  want += F.dv || 0; const da = angDiff(n.yaw, want), slow = max(sat((abs(da) - 0.5) / 1.6), sat(1 - (F.cl === undefined ? 24 : F.cl) / 9) * 0.8), hv = sat(1 - F.v / (C.v * 0.5)), tr = C.turn * (1 + 0.8 * hv);
  F.yr = ease(F.yr, clamp(da * 2.2, -tr, tr), 3.2, dt); n.yaw += F.yr * dt; const near = o && o.stop ? sat(d / 7) : 1; F.v = ease(F.v, gv * (1 - 0.75 * slow) * near, gv > F.v ? 1.3 : 2.2, dt);
  const goal = max(ga, F.floor || 0, C.low || 1.4), e = goal - u.alt, vt = clamp(e * 0.9, -(C.sink || 6) * (1 + sat((u.alt - 22) / 20) * 0.9), (C.climb || 5) * (F.floor > u.alt ? 1.7 : 1)); F.vy = ease(F.vy, vt, 2.4, dt); move(n, u, C, dt);
  glide(n, u, C, dt); return F.v;
}
function move(n, u, C, dt) { // 走這一格：不會鑽進房子
  const F = u.F, nx = n.x + sin(n.yaw) * F.v * dt, nz = n.z + cos(n.yaw) * F.v * dt, rf = roof(nx, nz); if (rf > u.alt + 0.3 && rf > roof(n.x, n.z) + 0.3) { F.v = max(0, F.v - 26 * dt); F.vy = max(F.vy, C.climb || 5); F.chk = 0; } else { n.x = nx; n.z = nz; }
  u.alt = max(C.low || 1, u.alt + F.vy * dt); const r0 = roof(n.x, n.z); if (r0 > 0.6 && u.alt < r0 + 0.4) { u.alt += min((r0 + 0.4 - u.alt) * min(1, dt * 5), 13 * dt); F.vy = max(0, F.vy); }
}
/* 平常的姿勢：拍幾下、滑一段；往上、慢下來就用力拍 */
function glide(n, u, C, dt) {
  const F = u.F, f = u.rig.fly, hv = sat(1 - F.v / (C.v * 0.42)); F.gt = (F.gt || 0) - dt; if (F.gt <= 0) { F.gl = !F.gl && Math.random() < (C.glide === undefined ? 0.5 : C.glide); F.gt = F.gl ? R(1.1, 2.6) : R(1.2, 2.4); }
  const need = max(hv, sat(F.vy / 2.2), sat((C.v * 0.7 - F.v) / C.v)), fl = need > 0.3 ? 0.55 + 0.45 * need : F.gl || F.vy < -1.5 ? 0 : 0.5; f.flap = ease(f.flap, fl, 3, dt); f.fold = ease(f.fold, F.vy < -3 ? 0.35 : 0, 4, dt); f.hover = ease(f.hover, hv, 3, dt); pose(n, u, dt);
}
function pose(n, u, dt, bank) { const F = u.F, f = u.rig.fly, v = max(F.v, 3.5); f.vy = F.vy; f.v = F.v; f.bank = ease(f.bank, bank === undefined ? clamp(Math.atan(F.yr * F.v / 9.8) * 1.15, -0.95, 0.95) : bank, 4, dt); f.pitch = ease(f.pitch, clamp(atan2(F.vy, v) * 0.75, -1.1, 0.8), 5, dt); f.gy = X.surf(n.x, n.z); }
/* 停在空中，面向目標 */
function hang(n, u, C, dt, alt, tx, tz, rate) {
  const F = u.F, f = u.rig.fly; F.v = ease(F.v, 0, 2.6, dt); if (tx !== undefined) { const da = angDiff(n.yaw, atan2(tx - n.x, tz - n.z)), tr = rate === undefined ? C.turn * 1.5 : rate; F.yr = ease(F.yr, clamp(da * 2.5, -tr, tr), 4, dt); } else F.yr = ease(F.yr, 0, 3, dt); n.yaw += F.yr * dt;
  F.vy = ease(F.vy, clamp((max(alt, C.low || 1.4) - u.alt) * 1.2, -(C.sink || 6), C.climb || 5), 3, dt); move(n, u, C, dt); f.hover = ease(f.hover, 1, 3.5, dt); f.flap = ease(f.flap, 0.85, 4, dt); f.fold = ease(f.fold, 0, 5, dt); pose(n, u, dt); return F.v;
}

/* ================= 目標上空哪個方向飛得過去：順著街道來回，空地就繞圈 ================= */
const LN = new Map(); let lnId = 0; const ND = 24;
function centre(x, z) { // 站在牆邊也找得到馬路中間
  const run = (x0, z0, a, L) => { for (let s = FC; s <= L; s += FC) if (fine(x0 + sin(a) * s, z0 + cos(a) * s) > 3.2) return s - FC; return L; }; let bx = x, bz = z, bs = -1;
  for (const r of [0, 3, 6, 9]) for (let k = 0; k < (r ? 8 : 1); k++) { const a = k * 0.7854, x0 = x + sin(a) * r, z0 = z + cos(a) * r; if (r && run(x, z, a, r) < r - FC) continue; let m = 12; for (let q = 0; q < 8 && m > bs; q++) m = min(m, run(x0, z0, q * 0.7854, 12)); const s = m - r * 0.35; if (s > bs) { bs = s; bx = x0; bz = z0; } } return [bx, bz];
}
function street(C, x, z) {
  C.li = C.li || ++lnId; const key = C.li + '_' + Math.round(x / 2) + '_' + Math.round(z / 2); let Q = LN.get(key); if (Q && G.t >= Q.t && G.t - Q.t < 30) return Q; const c = centre(x, z), lo = [], hi = [], sc = [], wl = min(C.span * 0.32, 2.6), w = C.span * 0.55; let k0 = 0, op = 30;
  for (let k = 0; k < ND; k++) { const a = k * PI * 2 / ND; lo.push(clearLow(c[0], c[1], a, 3.2, wl, 30)); hi.push(clearLow(c[0], c[1], a, C.alt[0] + 1, w, 30)); op = min(op, lo[k], hi[k]); }
  for (let k = 0; k < ND / 2; k++) { const m = k + ND / 2; sc.push(min(lo[k], 26) + min(lo[m], 26) + min(lo[k], lo[m], 14) * 0.8 + (min(hi[k], 26) + min(hi[m], 26)) * 0.6); if (sc[k] > sc[k0]) k0 = k; }
  if (LN.size > 80) LN.clear(); LN.set(key, Q = { t: G.t, cx: c[0], cz: c[1], lo, hi, sc, k: k0, open: op }); return Q;
}
function lane(n, u, C, x, z) {
  const F = u.F; let L = F.lane; if (L && G.t - L.t < 1 && hyp(L.x - x, L.z - z) < 3) return L; const Q = street(C, x, z), k = L && Q.sc[L.k] > Q.sc[Q.k] * 0.82 ? L.k : Q.k, a = k * PI * 2 / ND, m = k + ND / 2; if (!L || abs(angDiff(L.a, a)) > 0.8) F.end = abs(angDiff(atan2(n.x - Q.cx, n.z - Q.cz), a)) > PI / 2 ? 1 : -1;
  return F.lane = { t: G.t, x, z, k, a, cx: Q.cx, cz: Q.cz, l1: max(Q.hi[k], Q.lo[k]), l0: max(Q.hi[m], Q.lo[m]), open: Q.open, sum: Q.hi[k] + Q.hi[m] };
}

/* ================= 腦 ================= */
BS.sky = function (C) {
  C = Object.assign({ span: 4, v: 10, vmax: 15, turn: 1.1, alt: [10, 14], high: [18, 28], climb: 5, sink: 7, low: 1.4, orbit: 15, keep: 5 }, C);
  const fly = function (n, u, dt, t) {
    const F = u.F, r = u.rig, p = P(), S = BS.HK[u.id], hold = BS.holding && BS.holding(n); if (!F || !r.fly) return 0; if (hold) u.cd = max(u.cd, 1.2);
    if (F.alt === undefined) { F.alt = R(C.alt[0], C.alt[1]); F.hi = R(C.high[0], C.high[1]); F.dir = Math.random() < 0.5 ? 1 : -1; F.ph = R(0, 6.28); }
    if (u.leave && !t) { F.hi = min(60, F.hi + dt * 2); return steer(n, u, C, dt, n.x * 2 - p.x + 1, n.z * 2 - p.z, F.hi, C.v); }
    if (!t) return patrol(n, u, C, dt, hold);
    const o = X.tpos(t), gy = X.surf(o.x, o.z), up = max(0, o.y - gy), d = hyp(o.x - n.x, o.z - n.z), f = abs(angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z))), veh = t === 'player' ? p.veh : null, L = lane(n, u, C, o.x, o.z); r.alert = 1; if (!r.look) r.look = { x: o.x, y: o.y + 1.2, z: o.z }; F.dT = d;
    const turn = !hold && (!u.flk || mates(u, n) < (phone() ? 1 : 2)); if (u.cd <= 0 && turn) { const D = BS.choose(S, n, u, t, o, d, f, veh); if (D) { F.alt = R(C.alt[0], C.alt[1]); F.run = 0; BS.use(n, u, D); return F.v; } }
    if (C.float) { // 飄的：停在目標旁邊，一直慢慢換位置
      F.ph += dt * 0.35 * F.dir; const k = C.keep * (hold ? 0.3 : 1), a = L.sum > 10 ? L.a + (F.end > 0 ? 0 : PI) : F.ph, s = min(k, F.end > 0 ? L.l1 : L.l0); const gx = L.cx + sin(a) * s + sin(F.ph * 1.3) * 1.2, gz = L.cz + cos(a) * s + cos(F.ph) * 1.2; if (Math.random() < dt * 0.08) F.end = -F.end;
      return steer(n, u, C, dt, gx, gz, up + F.alt + sin(F.ph * 2.1) * 0.5, d > 16 ? C.vmax : C.v, { stop: 1 }); }
    if (hold) return steer(n, u, C, dt, n.x + sin(L.a) * F.end * 20, n.z + cos(L.a) * F.end * 20, C.carry || 9, C.v * 0.7);
    if (d > 42) return steer(n, u, C, dt, o.x, o.z, max(F.alt, 12), C.vmax);
    if (L.open >= C.orbit + 5) { // 空地：繞圈；輪到自己出招就先飛遠、再轉回來衝
      const ra = min(C.app || (C.span > 3 ? 25 : 18), L.open - 1); if (u.cd < 0.9 && turn) { if (!F.run) { F.run = d > ra * 0.8 ? 2 : 1; F.runT = 0; } } else F.run = 0;
      if (F.run) { F.runT += dt; if (F.run === 1 && (d > ra * 0.88 || F.runT > 5)) { F.run = 2; F.runT = 0; } else if (F.run === 2 && (d < 7 || F.runT > 6)) { F.run = 1; F.runT = 0; } if (F.run === 1) { const a = d > 3 ? atan2(n.x - o.x, n.z - o.z) : n.yaw; return steer(n, u, C, dt, o.x + sin(a) * (ra + 6), o.z + cos(a) * (ra + 6), up + F.alt, C.v); } return steer(n, u, C, dt, o.x, o.z, up + F.alt, C.v); }
      const a = atan2(n.x - o.x, n.z - o.z) + F.dir * 0.75; return steer(n, u, C, dt, o.x + sin(a) * C.orbit, o.z + cos(a) * C.orbit, up + F.alt, C.v); }
    const reach = max(9, min(26, (F.end > 0 ? L.l1 : L.l0) - 2)), ex = L.cx + sin(L.a) * F.end * reach, ez = L.cz + cos(L.a) * F.end * reach, de = hyp(ex - n.x, ez - n.z); if (de < 6 || (F.legT = (F.legT || 0) + dt) > 7) { F.end = -F.end; F.legT = 0; F.alt = R(C.alt[0], C.alt[1]); }
    return steer(n, u, C, dt, ex, ez, up + F.alt, d > 24 ? (C.v + C.vmax) / 2 : C.v);
  };
  fly.C = C; return fly;
};
/* 沒有目標：在街道上空慢慢巡，偶爾往玩家這邊靠過來 */
function patrol(n, u, C, dt, hold) {
  const F = u.F, p = P(); if (hold) return steer(n, u, C, dt, n.x + sin(n.yaw) * 20, n.z + cos(n.yaw) * 20, C.carry || 9, C.v * 0.7);
  let g = F.goal; if (u.seen && !u.seen.used) { u.seen.used = 1; const c = W.curbNear(u.seen.x, u.seen.z, 30, 0); g = F.goal = { x: c.x, z: c.z, t: G.t }; }
  if (!g || hyp(g.x - n.x, g.z - n.z) < 9 || G.t - g.t > 16) { const nearP = !p.dead && !p.room && !UD.nearReal(p.x, p.z, X.SAFE.big + 4) && hyp(p.x - n.x, p.z - n.z) < 160, far = hyp(p.x - n.x, p.z - n.z) > 55, a = far && nearP ? atan2(p.x - n.x, p.z - n.z) + R(-0.5, 0.5) : n.yaw + R(-1.5, 1.5), d = R(18, 38), c = W.curbNear(n.x + sin(a) * d, n.z + cos(a) * d, 40, 0); g = F.goal = { x: c.x, z: c.z, t: G.t }; F.hi = R(C.high[0], C.high[1]); }
  return steer(n, u, C, dt, g.x, g.z, F.hi, C.v * 0.85);
}
const mates = (u, n) => { let c = 0; for (const m of UD.list) if (m !== n && m.hp > 0 && m.und.flk === u.flk && m.und.atk && m.und.atk.D) c++; return c; };

/* ================= 俯衝 ================= */
const UR = 0.22, UH = 0.6, H4 = [0, 0, 0, 0];
const herm = (a, va, b, vb, h, t) => { const t2 = t * t, t3 = t2 * t; return a * (2 * t3 - 3 * t2 + 1) + va * h * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + vb * h * (t3 - t2); };
const hermV = (a, va, b, vb, h, t) => { const t2 = t * t; return (a * (6 * t2 - 6 * t) + b * (6 * t - 6 * t2)) / h + va * (3 * t2 - 4 * t + 1) + vb * (3 * t2 - 2 * t); };
/* 一條路線：q＝{ x0 y0 z0 vx vy vz（現在）, ax az（方向）, tx tz（目標）, yb 最低點, D 距離, T 秒, out, up, v } → u 進度時的位置和速度 */
function along(q, k, O) {
  const T = q.T, hA = UR * T, hB = (UH - UR) * T, hC = (1 - UH) * T, v = min(q.D * 1.5 / hB, q.v * 1.25), x1 = q.x0 + q.ax * q.b1, z1 = q.z0 + q.az * q.b1, y1 = q.y0 + q.lift, vb = v * 1.05, ve = min(v, q.out * 1.3 / hC) * 0.75;
  if (k < UR) { const t = k / UR; O.x = herm(q.x0, q.vx, x1, q.ax * v * 0.32, hA, t); O.z = herm(q.z0, q.vz, z1, q.az * v * 0.32, hA, t); O.y = herm(q.y0, q.vy, y1, 0, hA, t); O.vx = hermV(q.x0, q.vx, x1, q.ax * v * 0.32, hA, t); O.vz = hermV(q.z0, q.vz, z1, q.az * v * 0.32, hA, t); O.vy = hermV(q.y0, q.vy, y1, 0, hA, t); }
  else if (k < UH) { const t = (k - UR) / (UH - UR); O.x = herm(x1, q.ax * v * 0.32, q.tx, q.ax * vb, hB, t); O.z = herm(z1, q.az * v * 0.32, q.tz, q.az * vb, hB, t); O.y = herm(y1, 0, q.yb, 0, hB, t); O.vx = hermV(x1, q.ax * v * 0.32, q.tx, q.ax * vb, hB, t); O.vz = hermV(z1, q.az * v * 0.32, q.tz, q.az * vb, hB, t); O.vy = hermV(y1, 0, q.yb, 0, hB, t); }
  else { const t = (k - UH) / (1 - UH), ex = q.tx + q.ax * q.out, ez = q.tz + q.az * q.out; O.x = herm(q.tx, q.ax * vb, ex, q.ax * ve, hC, t); O.z = herm(q.tz, q.az * vb, ez, q.az * ve, hC, t); O.y = herm(q.yb, 0, q.up, 1, hC, t); O.vx = hermV(q.tx, q.ax * vb, ex, q.ax * ve, hC, t); O.vz = hermV(q.tz, q.az * vb, ez, q.az * ve, hC, t); O.vy = hermV(q.yb, 0, q.up, 1, hC, t); }
  return O;
}
const OO = {};
function free(q, w) { for (let k = UR; k <= 1.001; k += 0.05) { along(q, min(k, 0.999), OO); if (fine3(OO.x, OO.z, atan2(q.ax, q.az), w * (k > 0.8 ? 1.4 : 1)) > OO.y + 0.4) return false; } return true; }
let diveN = 0;
function plan(n, u, C, o, t) {
  const F = u.F, N = F.pN = F.pN || {}; if (N[o.n] > G.t) return null; const S = sin(n.yaw), K = cos(n.yaw), D0 = hyp(t.x - n.x, t.z - n.z), up = max(0, t.y - X.surf(t.x, t.z)); if (D0 < 3) return null; const a0 = atan2(t.x - n.x, t.z - n.z), w = o.w || C.span * 0.32, sh = u.alt + o.lift - up - o.low; if (sh > 27) return null;
  for (const s of [0, 0.8, -0.8, 1.6, -1.6]) { const ox = cos(a0) * s, oz = -sin(a0) * s, tx = t.x + ox, tz = t.z + oz; if (fine3(tx, tz, a0, w) > up + o.low + 0.4) continue; const dx = tx - n.x, dz = tz - n.z, D = hyp(dx, dz), B = min(2.2, D * 0.12), q = { x0: n.x, y0: u.alt, z0: n.z, vx: S * F.v, vy: F.vy, vz: K * F.v, ax: dx / D, az: dz / D, tx, tz, ox, oz, yb: up + o.low, D: D - B, v: o.v, b1: B, lift: o.lift, up: up + o.up, out: o.out }; q.T = max(clamp((D - B) / o.v / (UH - UR), o.dur[0], o.dur[1]), (D - B) / (o.v * 1.25) / (UH - UR), sh / 15 / (UH - UR)); for (const k of [1, 0.7, 0.45]) { q.out = o.out * k; if (free(q, w)) return q; } }
  N[o.n] = G.t + 0.2; return null;
}
BS.dive = function (o) {
  o = Object.assign({ v: 17, low: 1.3, out: 22, up: 11, lift: 1.4, min: 9, max: 34, face: 1.1, dur: [2.2, 4.2], lead: 0.35, shade: 1.6 }, o); o.n = ++diveN; if (o.steep) return drop(o);
  const C0 = u => (BS.HK[u.id].fly && BS.HK[u.id].fly.C) || { span: 3 };
  return { min: o.min, max: o.max, face: o.face, lock: 0.36, turn: [0, 0], dive: o,
    when(n, u, t) { if (!u.F) return false; const M = u.F.plans = u.F.plans || {}; return !!(M[o.n] = plan(n, u, C0(u), o, t)); }, dur: (n, u) => { const q = u.F && u.F.plans && u.F.plans[o.n]; return q ? q.T : o.dur[0]; },
    start(n, u, a, A) { const M = u.F.plans || {}; a.path = M[o.n] || plan(n, u, C0(u), Object.assign({}, o, { w: 0.1, n: 0 }), a.aim || { x: n.x + sin(n.yaw) * 12, y: n.y - u.alt, z: n.z + cos(n.yaw) * 12 }); M[o.n] = null; if (!a.path) return; if (A) A.dur = a.path.T; /* 秒數跟路線一樣，不會忽然快一倍 */ if (o.shade && a.path) BS.shade(a.path.tx, a.path.tz, o.shade, a.path.T * UH, { at: () => a.path && { x: a.path.tx, z: a.path.tz }, a: 0.5 }); if (o.go) o.go(n, u, a); },
    tick(n, u, a, A, dt) {
      const q = a.path, F = u.F, f = u.rig.fly; if (!q) return hang(n, u, C0(u), dt, u.alt); const k = A.u; if (k < 0.36 && a.aim) { const m = a.t0 && X.canHurt(a.t0) ? X.tpos(a.t0) : null, vx = m ? (m.veh ? sin(m.veh.yaw) * m.veh.speed : m.vx || 0) : 0, vz = m ? (m.veh ? cos(m.veh.yaw) * m.veh.speed : m.vz || 0) : 0, L = o.lead * (UH - k) * q.T; q.tx = ease(q.tx, a.aim.x + (q.ox || 0) + vx * L, 9, dt); q.tz = ease(q.tz, a.aim.z + (q.oz || 0) + vz * L, 9, dt); const dx = q.tx - q.x0, dz = q.tz - q.z0, d = hyp(dx, dz) || 1; q.ax = dx / d; q.az = dz / d; q.D = d - q.b1; }
      along(q, k, OO); const px = n.x, pz = n.z, rf = fine(OO.x, OO.z); if (rf > OO.y + 0.4 && rf > fine(px, pz) + 0.3) { u.atk = null; u.rig.act = null; F.v *= 0.3; F.vy = 5; F.chk = 0; return 0; } /* 前面忽然有房子：放棄這一招 */
      n.x = OO.x; n.z = OO.z; u.alt = max(0.2, OO.y); const vh = hyp(OO.vx, OO.vz), yw = vh > 1.2 ? atan2(OO.vx, OO.vz) : n.yaw, da = angDiff(n.yaw, yw), yr = clamp(da * 6, -3, 3); n.yaw += clamp(yr * dt, -abs(da), abs(da)); F.yr = yr * 0.5; F.v = vh; F.vy = OO.vy;
      const w = smooth(UR, UR + 0.1, k) * (1 - smooth(UH - 0.13, UH - 0.02, k)); f.fold = ease(f.fold, w, 12, dt); f.flap = ease(f.flap, k < UR ? 1 : k < UH + 0.02 ? 0 : 1, 8, dt); f.hover = ease(f.hover, k < UR ? 0.75 : k > UH - 0.1 && k < UH + 0.05 ? 0.5 : 0, 7, dt); f.dive = w; pose(n, u, dt, 0); return vh;
    },
    end(n, u) { u.rig.fly.dive = 0; u.F.chk = 0; u.F.legT = 0; if (o.done) o.done(n, u); } };
};
/* 飛到頭頂直直砸下來 */
function drop(o) {
  o = Object.assign({}, o, { top: o.top || 13, w: o.w || 2.5 }); const T1 = 0.34, T2 = 0.44, T3 = UH, T4 = 0.8;
  return { min: o.min0 || 0, max: o.max, face: 3.2, lock: 0.42, turn: [0, 0], dive: o, dur: (n, u) => clamp((u.F.dT || 0) * 1.5 / 24 / T1, o.time || 3.4, (o.time || 3.4) + 1.6), /* 遠的飛久一點，不會用瞬移的速度衝過來 */
    when(n, u, t) {
      const F = u.F, N = F && (F.pN = F.pN || {}); if (!F || N[o.n] > G.t || u.alt > 24) return false; const up = max(0, t.y - X.surf(t.x, t.z)), d = hyp(t.x - n.x, t.z - n.z); N[o.n] = G.t + 0.2; if (d > 1 && clearLow(n.x, n.z, atan2(t.x - n.x, t.z - n.z), max(u.alt, o.top) + 0.5, 1.6, d) < d - 4) return false;
      for (const r of [0, 1.2, 2.2]) for (let k = 0; k < (r ? 8 : 1); k++) { const ox = sin(k * 0.7854) * r, oz = cos(k * 0.7854) * r; if (fineAll(t.x + ox, t.z + oz, o.w) < up + 0.8) { F.off = [ox, oz]; return true; } } return false;
    },
    start(n, u, a, A) { const F = u.F; a.x0 = n.x; a.z0 = n.z; a.y0 = u.alt; a.vx = sin(n.yaw) * F.v; a.vz = cos(n.yaw) * F.v; a.vy = F.vy; a.of = F.off || [0, 0]; F.off = null; a.tx = a.aim ? a.aim.x + a.of[0] : n.x; a.tz = a.aim ? a.aim.z + a.of[1] : n.z; BS.shade(a.tx, a.tz, o.shade * 1.6, A.dur * T3, { at: () => ({ x: a.tx, z: a.tz }) }); if (o.go) o.go(n, u, a); },
    tick(n, u, a, A, dt) {
      const F = u.F, f = u.rig.fly, k = A.u, up = a.aim ? max(0, a.aim.y - X.surf(a.aim.x, a.aim.z)) : 0, yt = up + o.top, h = T1 * A.dur; if (k < 0.42 && a.aim) { a.tx = ease(a.tx, a.aim.x + a.of[0], 6, dt); a.tz = ease(a.tz, a.aim.z + a.of[1], 6, dt); } let y; const px = n.x, pz = n.z, py = u.alt;
      if (k < T1) { const t = k / T1; n.x = herm(a.x0, a.vx, a.tx, 0, h, t); n.z = herm(a.z0, a.vz, a.tz, 0, h, t); y = herm(a.y0, a.vy, yt, 0, h, t); } else { n.x = a.tx; n.z = a.tz; if (k < T2) y = yt + sin((k - T1) / (T2 - T1) * PI) * 0.8; else if (k < T3) { const t = (k - T2) / (T3 - T2); y = lerp(yt, up + o.low, t * t); } else if (k < T4) y = up + o.low; else { const t = (k - T4) / (1 - T4); y = up + lerp(o.low, 7, t * t * (3 - 2 * t)); } }
      u.alt = max(0, y); const vh = hyp(n.x - px, n.z - pz) / max(dt, 1e-3); F.v = min(vh, 16); F.vy = clamp((u.alt - py) / max(dt, 1e-3), -24, 9); if (k < T2 && a.aim) { const da = angDiff(n.yaw, atan2(a.tx - px, a.tz - pz)); if (vh > 2) n.yaw += clamp(da, -3 * dt, 3 * dt); } F.yr = 0; const fall = smooth(T2, T2 + 0.03, k) * (1 - smooth(T3 - 0.02, T3 + 0.03, k)), dn = k > T3 && k < T4 ? 1 : 0;
      f.fold = ease(f.fold, max(fall, dn * 0.5), 12, dt); f.flap = ease(f.flap, k < T2 ? 0.9 : k < T4 ? 0 : 1, 8, dt); f.hover = ease(f.hover, k > T1 * 0.7 && k < T2 ? 1 : 0, 6, dt); f.dive = fall; f.land = ease(f.land || 0, dn, 14, dt); pose(n, u, dt, 0); return vh;
    },
    end(n, u) { const f = u.rig.fly; f.dive = 0; f.land = 0; u.F.chk = 0; if (o.done) o.done(n, u); } };
}

/* ================= 被打到、被太陽曬、掉下來 ================= */
function pre(S, C, n, u, dt) {
  const F = u.F, r = u.rig, f = r.fly; if (!F || !f) return; if (!u.atk) f.land = ease(f.land || 0, 0, 5, dt);
  if ((u.atk && !u.atk.D) || u.stunT > 0) { F.v = ease(F.v, 1.5, 2, dt); F.vy = ease(F.vy, u.alt > 4 ? -5.5 : 1, 3, dt); F.yr = ease(F.yr, sin(G.t * 7 + u.i) * 1.2, 4, dt); n.yaw += F.yr * dt; move(n, u, C, dt); f.flap = ease(f.flap, 0.9, 6, dt); f.fold = ease(f.fold, 0.3, 6, dt); f.hover = ease(f.hover, 0.6, 4, dt); pose(n, u, dt); } /* 踉蹌：掉一截再穩住 */
  if (u.alt < 7 && f.flap > 0.5 && u.dP < 45 && (F.dsT = (F.dsT || 0) - dt) <= 0) { F.dsT = low() ? 0.3 : 0.14; const V = VF(), a = R(0, 6.28), k = S.cls === 'sky' ? 1 : 0.35, d = R(0.6, 1.6) * C.span * 0.4; if (V && V.puff) V.puff('dust', { x: n.x + cos(a) * d, y: X.surf(n.x, n.z) + 0.12, z: n.z + sin(a) * d, vx: cos(a) * R(2, 5) * k, vy: R(0.1, 0.6), vz: sin(a) * R(2, 5) * k, life: R(0.6, 1.1), s0: 0.3 * k, s1: 1.3 * k, a0: 0.22, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 2 }); }
}
function sunFly(n, u, dt) { const C = BS.HK[u.id].fly.C; hang(n, u, C, dt, max(u.alt - dt * 1.5, 3)); }
/* 死了：從高處掉下來，盡量掉在旁邊的馬路上（不要卡在屋頂） */
function fall(n, u, dt) {
  const r = u.rig, f = r.fly, F = u.F; if (!f || !f.air) return; if (!F.fell) { F.fell = true; r.x = n.x; r.z = n.z; F.vy = min(F.vy, 1.5); let L = null; for (const d of [0, 3, 6, 9, 12, 16, 20, 25]) { for (let k = 0; k < 12 && !L; k++) { const a = n.yaw + k * PI / 6, x = n.x + sin(n.yaw) * F.v * 0.5 + sin(a) * d, z = n.z + cos(n.yaw) * F.v * 0.5 + cos(a) * d; if (fineAll(x, z, BS.HK[u.id].fly.C.span * 0.3) < 0.6 && !W.waterBlock(x, z, 1)) L = [x, z]; if (!d) break; } if (L) break; } F.lx = L ? L[0] : n.x; F.lz = L ? L[1] : n.z; F.g = u.small ? 9.8 : 8.6; const tt = (F.vy + sqrt(F.vy * F.vy + 2 * F.g * max(0.1, u.alt))) / F.g; F.fx = (F.lx - r.x) / max(0.25, tt); F.fz = (F.lz - r.z) / max(0.25, tt); if (!u.small && u.alt > 3) BS.shade(F.lx, F.lz, 3.2, tt, { a: 0.6 }); F.v = hyp(F.fx, F.fz); }
  F.vy = max(-19, F.vy - F.g * dt); const nx = r.x + F.fx * dt, nz = r.z + F.fz * dt, rf = fine(nx, nz); if (!(rf > u.alt + 0.5 && rf > fine(r.x, r.z) + 0.3)) { r.x = nx; r.z = nz; } u.alt += F.vy * dt; const fl = fine(r.x, r.z), g = fl > 0.6 ? fl : 0; f.vy = F.vy;
  if (u.alt <= g) { u.alt = g; f.air = 0; f.vy = 0; land(n, u, g); } r.alt = u.alt;
}
function land(n, u, g) {
  const r = u.rig, x = r.x, z = r.z, V = VF(); n.x = x; n.z = z; if (u.small) { snd('flop', n, { v: 0.8, r: 0.9, far: 40 }); dust(x, z, 6, 2); }
  else { Sfx.boom(Sfx.vol(x, z) * 0.7); snd('flop', n, { v: 1, r: 0.55, must: true, far: 70 }); G.shake = max(G.shake, 0.8 * sat(1 - hyp(P().x - x, P().z - z) / 40)); dust(x, z, 30, 7); if (V && V.decal && !g) { V.decal('ring', x, 0, z, { size: 0.5, grow: 6, ringT: 0.5, alpha: 0.4 }); V.decal('scorch', x, 0, z, { size: 2.6, life: 40, alpha: 0.35 }); } if (!g) area(n, x, z, 3, (o, d) => X.fling(o, (o.x - x) / (d || 1), (o.z - z) / (d || 1), 4, 4, 40, n), d => hitPlayer(n, 14, (P().x - x) / (d || 1), (P().z - z) / (d || 1), 4, '被掉下來的屍體壓到了！'), (c, d) => { X.shoveCar(c, (c.x - x) / 3, (c.z - z) / 3, 3, 120); }); }
  if (u.dropDue && BS.drops) { u.dropDue = false; if (g) { const c = W.curbNear(x, z, 40, 0); n.x = c.x; n.z = c.z; } BS.drops(n, u); n.x = x; n.z = z; } /* 掉在屋頂上：東西滾到旁邊路上 */ const S = BS.HK[u.id]; if (S.onLand) S.onLand(n, u);
}
/* 拍翅膀的聲音（骨架每次往下拍會 r.stepped = 1） */
BS.flap = w => function (n, u, s, d, q) { if (q > 0.02) Sfx.noise(0.16 + 0.12 * w, 0.24 * w * q, 420 - 220 * w); };

/* ================= 出現：從鏡頭看不到的方向、天上飛過來 ================= */
const _v = new THREE.Vector3(); const off = (x, y, z) => { const c = G.camera; if (!c) return true; _v.set(x, y, z).project(c); return _v.z > 1 || abs(_v.x) > 1.12 || abs(_v.y) > 1.2; };
function spawn(S) {
  return function (e, p) {
    const fk = S.cls === 'flock', cap = BS.CAP(), al = UD.list.filter(n => n.hp > 0 && n.und.cls === S.cls).length, N = fk ? min(U.randi(3, 6), cap.flock - al) : 1; if (N < 1) return null;
    for (let i = 0; i < 16; i++) { const a = R(0, 6.283), d = R(fk ? 60 : 85, fk ? 90 : 120), x = p.x + sin(a) * d, z = p.z + cos(a) * d; if (UD.nearReal(x, z, X.SAFE.spawn)) continue; const h = topAll(x, z, 7); if (h > 45) continue; const y = max(h + 6, R(22, 32)); if (!off(x, y, z) && d < 105) continue; if (!W.edges && !W.nearestEdge(x, z, 60)) continue;
      const L = [], id = 'f' + (BS.flkN = (BS.flkN || 0) + 1); for (let k = 0; k < N; k++) { const n = BS.make(S.id, x + (k ? R(-7, 7) : 0), z + (k ? R(-7, 7) : 0), atan2(p.x - x, p.z - z) + R(-0.2, 0.2), { alt: y + (k ? R(-3, 3) : 0) }); if (!n) break; n.und.flk = fk ? id : null; n.und.F.v = S.fly.C.v; n.und.seen = { x: p.x + R(-8, 8), z: p.z + R(-8, 8), t: G.t, heard: true }; L.push(n); } return L; }
    return null;
  };
}
/* 登記會飛的：BS.add 會自動接上飛行、掉下來、拍翅膀的聲音、從天上出現 */
const add0 = BS.add; BS.add = function (S) {
  if (S.cls !== 'sky' && S.cls !== 'flock') return add0.apply(this, arguments); if (S.cls === 'flock' && S.small === undefined) S.small = true; S.fly = S.fly || BS.sky({}); const C = S.fly.C || { span: 3 }; if (S.near === undefined) S.near = 46; if (S.smell === undefined) S.smell = 60; if (S.step === undefined) S.step = BS.flap(S.cls === 'sky' ? 1 : 0.35); if (S.spawn === undefined) S.spawn = spawn(S);
  const m0 = S.onMake, e0 = S.each; S.onMake = function (n, u, o) { if (u.alt === undefined) { u.alt = u.rig.alt = C.high[0]; n.y += u.alt; } u.F = { v: 0, vy: 0, yr: 0, end: 1 }; u.rig.fly = { air: 1, vy: 0, v: 0, bank: 0, pitch: 0, flap: 0.6, fold: 0, hover: 0, dive: 0, land: 0, gy: X.surf(n.x, n.z) }; u.fallTick = fall; u.sunFly = sunFly; if (m0) m0(n, u, o); };
  S.each = function (n, u, dt) { pre(S, C, n, u, dt); if (e0) e0(n, u, dt); };
  for (const D of S.attacks || []) if (!D.dive) { const t0 = D.tick, w0 = D.when; if (D.at) { D.min = D.min === undefined ? D.at[0] : D.min; D.max = D.max === undefined ? D.at[1] : D.max; } if (D.face === undefined) D.face = 1; if (D.turn === undefined) D.turn = [0, 0]; const ha = D.alt || C.alt[0]; D.when = function (n, u, o, d, t) { return u.alt < ha + 8 && (!w0 || w0(n, u, o, d, t)); }; D.tick = function (n, u, a, A, dt) { if ((a.flT = (a.flT || 0) - dt) <= 0) { a.flT = 0.25; const h = fineAll(n.x, n.z, C.span * 0.55); a.fl = h > 0.6 ? h + 1.2 : 0; } const q = t0 && t0(n, u, a, A, dt); if (q !== undefined && q !== null) return q; const o = a.aim || (a.t0 && X.canHurt(a.t0) ? X.tpos(a.t0) : null); return hang(n, u, C, dt, max(a.fl || 0, D.alt || max(C.alt[0], min(u.alt, C.alt[1]))), o ? o.x : undefined, o ? o.z : undefined); }; }
  return add0(S);
};
Object.assign(BS, { skySteer: steer, skyHang: hang });
})();
