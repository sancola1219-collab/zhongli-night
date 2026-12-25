'use strict';
/* 巨型怪物共用的行為（giants.js，接在 beasts.js 後面）。每一種自己的檔案在 js/giants/<種類>.js，用 BS.add({...}) 登記。
   - BS.add(S)：名字、血量、速度、受傷倍率、聲音、出現時的字幕、出招表，一次登記。
   - 出招表 S.attacks：哪個距離、面對多正、冷卻多久、進度到哪裡打到人。瞄準的位置在出手前就鎖定（A.aim），玩家看得到、閃得掉。
   - BS.grab 抓人（可以掙脫）、BS.eat 吃掉、BS.toss 丟東西、BS.hazard 地上的火／酸／電、BS.shade 東西砸下來之前地上的影子、BS.smash 砸地、BS.sweep 橫掃。
   - 身體很長的怪物用 S.body 擋牆、推車。 */
(function () {
const BS = G.beasts, BM = G.beastMdl, UD = G.undead, W = G.world, E = G.ent, FX = G.fx; if (!BS || !BM || !UD || !BS.api || !BS.HK) return;
const A0 = BS.api, { X, P, R, VF, phone, low, sat, walk, face, idle, near, target, go, fwd, hitPlayer, area, hurtNpc, dust, shock, say, snd, tip1 } = A0, HK = BS.HK, T = BS.T, US = G.undeadSnd;
const { clamp } = U, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, atan2 = Math.atan2;
const pick = a => a[Math.random() * a.length | 0], rr = v => Array.isArray(v) ? R(v[0], v[1]) : v;

/* ================= 登記一種 ================= */
/* S：id、name、cls（'giant' 地上的巨型、'sky' 天上的巨型、'flock' 成群的小隻）、hp、rad、run、walk、turn、scare、drop [最少, 最多]、
      pm 各部位的受傷倍率、onHit(n,u,部位,傷害,種類,…) → 再乘多少、hitFx(…) 打到時噴什麼（不寫＝流血）、rd 越大越不會晃、stag 累積多少傷害會踉蹌、
      fall [倒下多長, 多寬]、dropR 錢掉多遠、s {hurt, die, warn, groan}、snd {名字: () => 聲音}（播放時的名字是「id_名字」）、step 腳步、warn [大標, 小字]、
      hold 停在多遠、attacks 出招表、tick(n,u,dt)（回傳數字＝這一格由它決定走路速度）、each(n,u,dt)、fx(n,u,dt,q,V)、body [[前後, 半徑], …]、fly(n,u,dt,目標) */
BS.add = function (S) {
  const id = S.id; S.s = S.s || {}; S.cls = S.cls || 'giant'; HK[id] = S;
  T.K[id] = { hp: S.hp, rad: S.rad, run: S.run, walk: S.walk, turn: S.turn, scare: S.scare === undefined ? 55 : S.scare, drop: S.drop };
  T.NAME[id] = UD.NAME[id] = S.name; T.FILLK[id] = S.fillK === undefined ? 0.35 : S.fillK; T.LOOK[id] = { glow: S.glow || [0, 0, 0], emit: S.emit || [1, 1, 1] };
  T.SMELL[id] = S.smell === undefined ? 42 : S.smell; T.NEAR[id] = S.near === undefined ? max((S.hold || 4) + 5, ...(S.attacks || []).map(a => (a.max || 0) <= 14 ? a.max || 0 : 0)) : S.near; /* 丟得很遠的那幾招不算：追不到的人還是會放棄 */
  T.PM[id] = Object.assign({ head: 1.4, torso: 0.8, weak: 2.4, armL: 0.6, armR: 0.6, legL: 0.6, legR: 0.6, tent: 0.55 }, S.pm); if (S.warn) T.WARN[id] = S.warn; T.AI[id] = S.ai || brain(S);
  if (S.snd && US && US.add) for (const k in S.snd) US.add(id + '_' + k, S.snd[k]); if (S.step === undefined && S.cls === 'giant') S.step = BS.thump(1); return S;
};
BS.kinds = cls => Object.keys(HK).filter(id => !cls || HK[id].cls === cls);

/* ================= 腳步 ================= */
/* w 多重：0.5 中型、1 八公尺高的巨人、1.4 十幾公尺 */
BS.thump = (w, o) => function (n, u, s, d, q) {
  o = o || {}; if (q > 0.02) { Sfx.tone(44 - 5 * w, 0.26 + 0.06 * w, 0.6 * w * q, 'sine', 24); Sfx.noise(0.14, 0.3 * w * q, o.f || 210); if (o.snd) snd(o.snd[0], n, { v: (o.snd[2] || 0.4), r: (o.snd[1] || 1) * R(0.92, 1.08), far: 40 }); }
  if (d < 34) G.shake = max(G.shake, 0.2 * w * sat(1 - d / (26 + 8 * w))); const V = VF(); if (d < 46 && V && V.puff && u.see) for (const f of u.rig.landed) for (let i = 0; i < (low() ? 2 : 4); i++) V.puff('dust', { x: f.x + R(-0.4, 0.4) * w, y: (f.y || 0) + 0.12, z: f.z + R(-0.4, 0.4) * w, vx: R(-1, 1) * w, vy: R(0.1, 0.5), vz: R(-1, 1) * w, life: R(0.6, 1), s0: 0.25 * w, s1: 0.95 * w, a0: 0.3, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 1.5 });
};

/* ================= 共用的腦 ================= */
/* 一招：{ k 名字（同 act 的 A.k）, dur 秒數（可以是函式）, min, max 距離, face 正前方正負幾弧度內才出（預設 0.7）, cd 出完要停幾秒, own 這一招自己的冷卻, first 第一次等多久, w 機率比重,
   los 要看得到, veh false＝不對車子用, when(n,u,o,d), start(n,u,a,A), turn [進度, 倍率] 進度以前可以轉身對準, lock 進度到這裡就鎖定瞄準的位置, hits [[進度, (n,u,a,A) => …], …], tick(n,u,a,A,dt) → 走路速度, end(n,u,a), snd [聲音, 快慢, 音量], tip 第一次看到時的提示 } */
function choose(S, n, u, t, o, d, f, veh) {
  const L = []; let tw = 0; u.own = u.own || {};
  for (const D of S.attacks || []) { if (u.only && u.only !== D.k) continue; /* 測試用：只准出這一招 */ if (u.own[D.k] === undefined) u.own[D.k] = G.t + (D.first ? rr(D.first) : 0); if (u.own[D.k] > G.t || d < (D.min || 0) || d > D.max || f > (D.face === undefined ? 0.7 : D.face) || (veh && D.veh === false)) continue; if (D.los && u.alt < 5 && W.segHit(n.x, n.z, o.x, o.z)) continue; if (D.when && !D.when(n, u, o, d, t)) continue; L.push(D); tw += D.w || 1; }
  if (!L.length) return null; let q = Math.random() * tw; for (const D of L) if ((q -= D.w || 1) <= 0) return D; return L[L.length - 1];
}
/* 出這一招（k 可以是招式名字；o2 想多記的東西） */
BS.use = function (n, u, k, o2) {
  const S = HK[u.id], D = typeof k === 'string' ? (S.attacks || []).find(q => q.k === k) : k; if (!D) return null; const t = u.tgt, o = t && X.canHurt(t) ? X.tpos(t) : null, side = o ? (U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)) > 0 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;
  go(n, u, D.k, typeof D.dur === 'function' ? D.dur(n, u) : D.dur, Object.assign({ D, side, hi: 0, aim: o ? { x: o.x, y: o.y, z: o.z } : null }, o2)); u.cd = rr(D.cd === undefined ? [1.6, 3] : D.cd); (u.own = u.own || {})[D.k] = G.t + rr(D.own || 0); u.cnt = u.cnt || {}; u.cnt[D.k] = (u.cnt[D.k] || 0) + 1; if (D.snd) snd(D.snd[0], n, { v: D.snd[2] || 0.9, r: D.snd[1] || 1, must: true, far: 80 }); if (D.tip && u.dP < 60) tip1(u.id + D.k, D.tip, 3.5); if (D.start) D.start(n, u, u.atk, u.rig.act); return u.atk;
};
function atkTick(S, n, u, dt) {
  const r = u.rig, a = u.atk, A = r.act, D = a.D; if (!A || A.k !== a.k) { u.atk = null; if (D && D.end) D.end(n, u, a); return 0; }
  r.alert = 1; a.t += dt; const t = a.t0, o = t && X.canHurt(t) ? X.tpos(t) : null; if (o) r.look = { x: o.x, y: o.y + 1.2, z: o.z }; if (!D) return 0;
  const tr = D.turn || [0.35, 1.2]; if (o && A.u < tr[0]) face(n, o.x, o.z, dt, T.K[u.id].turn * tr[1]); if (o && A.u < (D.lock === undefined ? 0.42 : D.lock)) a.aim = { x: o.x, y: o.y, z: o.z }; A.aim = a.aim; r.aimT = a.aim;
  if (D.hits) while (a.hi < D.hits.length && A.u >= D.hits[a.hi][0]) { const h = D.hits[a.hi++]; h[1](n, u, a, A); if (u.atk !== a) return 0; }
  return (D.tick && D.tick(n, u, a, A, dt)) || 0;
}
function brain(S) {
  return function (n, u, dt) {
    const r = u.rig, p = P(), k = T.K[S.id]; let sp = 0; u.cd -= dt; r.alert = 0; r.look = null; if (k.scare && (u.scT = (u.scT || 0) - dt) <= 0) { u.scT = 1.5; X.scare(n, k.scare); }
    if (S.each) S.each(n, u, dt); if (!S.fly) { if (S.body) longBody(n, u, S.body, dt); else X.bossVeh(n, u, dt); }
    if (S.tick) { const q = S.tick(n, u, dt); if (q !== undefined) return q; } if (u.stunT > 0) { u.stunT -= dt; return 0; } if (u.atk) return atkTick(S, n, u, dt);
    const t = target(n, u, dt); if (S.fly) return S.fly(n, u, dt, t) || 0;
    if (t) {
      const o = X.tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? min(X.vehDist(n, veh), hyp(o.x - n.x, o.z - n.z)) : hyp(o.x - n.x, o.z - n.z), f = abs(U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z))); r.alert = 1; r.look = { x: o.x, y: o.y + 1.2, z: o.z };
      if (u.cd <= 0) { const D = choose(S, n, u, t, o, d, f, veh); if (D) { BS.use(n, u, D); return 0; } } const H = S.hold || 3.5;
      if (d > H) sp = walk(n, u, o.x, o.z, d > H + 9 ? k.run : near(u, min(k.run, k.walk + 0.4)), dt); else face(n, o.x, o.z, dt, k.turn);
    } else sp = idle(n, u, dt, k.walk);
    return sp;
  };
}
BS.brain = brain; BS.atkTick = atkTick; BS.choose = choose;

/* 身體很長：前面、後面都不會插進房子，經過的車子被推開。B＝[[離中心多遠（前面是正的）, 半徑], …]，第一個是撞車算的主要那一塊 */
function longBody(n, u, B, dt) {
  const c = cos(n.yaw), s = sin(n.yaw); let mx = 0, mz = 0, tw = 0;
  for (const b of B) { const q = { x: n.x + s * b[0], z: n.z + c * b[0] }, ox = q.x, oz = q.z; W.collide(q, b[1]); const dx = q.x - ox, dz = q.z - oz; if (dx || dz) { mx += dx * 0.6; mz += dz * 0.6; if (abs(b[0]) > 0.5) tw += (dx * c - dz * s) / b[0]; } }
  if (mx || mz) { const l = hyp(mx, mz), k = min(1, 6 * dt / l); n.x += mx * k; n.z += mz * k; n.yaw += clamp(tw, -1.2 * dt, 1.2 * dt); }
  const LX = u.rad, x0 = n.x, z0 = n.z; for (const b of B) { const ax = x0 + s * b[0], az = z0 + c * b[0]; n.x = ax; n.z = az; u.rad = b[1]; X.bossVeh(n, u, dt); mx = n.x - ax; mz = n.z - az; n.x = x0; n.z = z0; if (mx || mz) { n.x += mx * 0.5; n.z += mz * 0.5; } } u.rad = LX;
}
BS.longBody = longBody;

/* ================= 打人的共用做法 ================= */
/* 砸在地上：震波、碎石、裂痕。pw 1＝戰馬踏地，1.3＝巨人踩，1.8＝整根柱子砸下來 */
BS.smash = function (n, x, z, rad, pw, msg, o) {
  shock(n, x, z, rad, pw, msg); const V = VF(); if (V && V.puff && u0(x, z) < 60) for (let i = 0; i < (low() ? 8 : 20); i++) { const a = R(0, 6.28), v = R(1.5, 5) * pw; V.puff('dust', { x: x + cos(a) * 0.4, y: X.surf(x, z) + 0.15, z: z + sin(a) * 0.4, vx: cos(a) * v, vy: R(2, 6) * pw, vz: sin(a) * v, life: R(0.7, 1.3), s0: R(0.05, 0.13), s1: R(0.05, 0.13), a0: 1, a1: 0.9, c0: 0x4a4642, c1: 0x36322e, grav: 14, drag: 0.3, ground: true }); } /* 被砸飛起來的柏油碎屑 */ if (o && o.snd) snd(o.snd[0], n, { v: o.snd[2] || 1, r: o.snd[1] || 1, must: true, far: 70 });
};
const u0 = (x, z) => hyp(P().x - x, P().z - z);
/* 橫掃：reach 多遠、side 1＝從左掃到右（玩家往右飛）、half 前方幾弧度內 */
BS.sweep = function (n, reach, side, dmg, v, msg, half, h) {
  const F = fwd(n), lx = cos(n.yaw) * side, lz = -sin(n.yaw) * side, hx = F.x * 0.6 - lx * 0.9, hz = F.z * 0.6 - lz * 0.9, hl = hyp(hx, hz) || 1, cone = { x: F.x, z: F.z, k: cos(half === undefined ? 1.7 : half), h: h || 3.2 }; Sfx.swing(); G.shake = max(G.shake, 0.4 * sat(1 - n.und.dP / 22));
  area(n, n.x, n.z, reach, (o, d) => X.fling(o, hx / hl, hz / hl, R(0.8, 1.1) * v, R(4, 7), dmg * R(2.2, 3.6), n), d => hitPlayer(n, dmg, hx / hl, hz / hl, v, msg), (c, d) => { X.shoveCar(c, hx / hl, hz / hl, v, dmg * 6); Sfx.crash(Sfx.vol(c.x, c.z)); FX.part(c.x, 1, c.z, 'spark', 10, 5); }, cone);
};
/* 一個點附近打一下（咬、戳、爪）：y 是高度，差太多打不到 */
BS.poke = function (n, x, z, rad, dmg, msg, o) {
  o = o || {}; const F = fwd(n); let hit = 0; area(n, x, z, rad, m => { hit++; hurtNpc(n, m, dmg * (o.npc || 3), F.x, F.z); }, d => { hit++; hitPlayer(n, dmg, F.x, F.z, o.v || 0, msg); }, o.car === false ? null : v => { hit++; E.damageVeh(v, dmg * 4, false); X.shoveCar(v, F.x, F.z, o.v || 3, 20); Sfx.crash(Sfx.vol(v.x, v.z) * 0.7); FX.part(v.x, 1, v.z, 'spark', 8, 4); }, o.h ? { x: 0, z: 0, k: -1, h: o.h } : null); return hit;
};

/* ================= 抓住人 ================= */
/* who＝'player' 或路人；o：at(g) → 那個人的腳現在該在哪裡 {x,y,z}、dur 幾秒、sq 每秒壓多少血、done(g) 時間到、escape(g) 掙脫了、free 1＝放開時不要丟出去 */
const GR = BS.grabs = [];
BS.canGrab = (n, who) => { const p = P(); return who === 'player' ? !(p.dead || p.veh || p.room || p.skip || G.busy || UD.hold || n.und.pgT > G.t || UD.nearReal(p.x, p.z, X.SAFE.big)) : !!who && !who.removed && who.hp > 0 && !(who.undHeld > G.t) && X.canHurt(who); };
BS.grab = function (n, who, o) {
  if (!BS.canGrab(n, who)) return null; const isP = who === 'player', q = isP ? P() : who, g = Object.assign({ n, who, isP, t: 0, sqT: 0.5, sx: q.x, sy: q.y, sz: q.z, dur: 2 }, o); GR.push(g); BS.stats.grabs++;
  if (isP) { UD.hold = { n, k: 0, t: G.t, beast: true }; X.camSide(n); say(X.heldT(), 2); BS.stats.pgrab++; } else X.flee(who, n); return g;
};
/* 放開（throwV 0＝直接放下） */
BS.letGo = function (g, throwV, dx, dz) {
  const i = GR.indexOf(g); if (i >= 0) GR.splice(i, 1); const p = P(), v = throwV === undefined ? 3 : throwV, l = hyp(dx || 0, dz || 0) || 1, a = R(0, 6.28), ux = dx === undefined ? sin(a) : dx / l, uz = dz === undefined ? cos(a) : dz / l;
  if (g.isP) { if (UD.hold && UD.hold.n === g.n) UD.hold = null; g.n.und.pgT = G.t + 6; if (!p.dead && !p.veh) { if (v || p.y > X.surf(p.x, p.z) + 0.4) G.throwPlayer(ux, uz, max(2, v)); } } else { const o = g.who; o.undHeld = 0; if (o.hp > 0 && !o.removed) { o.air = true; o.vx = ux * v; o.vz = uz * v; o.vy = 1; } }
};
BS.dropGrabs = (n, u) => { for (const g of GR.slice()) if (g.n === n) BS.letGo(g, 2.5); };
BS.holding = n => GR.find(g => g.n === n) || null;
function grabTick(dt) {
  const p = P(); for (const g of GR.slice()) {
    if (GR.indexOf(g) < 0) continue; const n = g.n, o = g.isP ? p : g.who; if (n.removed || n.hp <= 0) { BS.letGo(g, 2.5); continue; } g.t += dt;
    if (g.isP) { if (p.dead || p.veh || p.room) { GR.splice(GR.indexOf(g), 1); if (UD.hold && UD.hold.n === n) UD.hold = null; continue; } if (!UD.hold || UD.hold.n !== n) { BS.letGo(g, 3.5, sin(n.yaw + R(-1, 1)), cos(n.yaw + R(-1, 1))); say('掙脫了！快離開牠身邊！', 2); if (g.escape) g.escape(g); continue; } if (g.sq && (g.sqT -= dt) <= 0) { g.sqT = 0.5; G.hurtPlayer(g.sq * 0.5, n); if (p.dead) continue; } }
    else { if (!o || o.removed || o.hp <= 0) { GR.splice(GR.indexOf(g), 1); if (g.lost) g.lost(g); continue; } o.undHeld = G.t + 0.4; o.undBy = n; }
    const w = g.at(g); if (w) { const k = U.lerp(0, 1, sat(g.t / 0.28)), e = k * k * (3 - 2 * k), x = U.lerp(g.sx, w.x, e), z = U.lerp(g.sz, w.z, e), gy = X.surf(x, z), y = max(gy, U.lerp(g.sy, w.y, e)); o.x = x; o.z = z; o.y = y; o.vx = o.vz = o.vy = 0; if (g.isP) { UD.hold.px = x; UD.hold.pz = z; } else o.air = false; if (o.h && o.h.g) { o.h.g.position.set(x, y, z); if (y - gy > 0.35) X.liftPose(o); } }
    if (g.t >= g.dur) { const i = GR.indexOf(g); if (i >= 0) { if (g.done) { g.done(g); if (GR.indexOf(g) >= 0) BS.letGo(g, 0); } else BS.letGo(g, 3); } }
  }
}
/* 吃掉抓著的人：at() 是嘴的位置，慢慢被吸進去（不是一下就不見）。玩家是被咬一大口再甩出去（dmg） */
const EAT = [];
BS.eat = function (g, at, dmg, msg) {
  const n = g.n, F = fwd(n); if (g.isP) { G.hurtPlayer(dmg || 34, n); const p = P(); BS.letGo(g, p.dead ? 0 : 7, F.x + R(-0.5, 0.5), F.z + R(-0.5, 0.5)); if (!p.dead) say(msg || '被咬了一大口，甩了出去！', 2.2); n.und.pgT = G.t + 9; return; }
  const o = g.who, i = GR.indexOf(g); if (i >= 0) GR.splice(i, 1); o.noDrop = true; E.hurtNPC(o, 9999, n, 'melee', F.x, F.z); o.undHeld = 0; if (!o.und) { BS.stats.eaten++; EAT.push({ o, n, at, t: 0, x: o.x, y: o.y, z: o.z }); }
};
function eatTick(dt) { for (let i = EAT.length - 1; i >= 0; i--) { const e = EAT[i], o = e.o; e.t += dt; if (o.removed) { EAT.splice(i, 1); continue; } const q = sat(e.t / 0.7), w = e.n.removed ? e : e.at(e); o.x = U.lerp(e.x, w.x, q); o.y = U.lerp(e.y, w.y - 0.6, q); o.z = U.lerp(e.z, w.z, q); o.air = false; if (o.h && o.h.g) { o.h.g.position.set(o.x, o.y, o.z); o.h.g.scale.setScalar(1 - q * 0.7); o.h.g.visible = q < 1; } if (q >= 1) { if (o.h && o.h.g) o.h.g.scale.setScalar(1); E.removeNPC(o); EAT.splice(i, 1); } } }

/* ================= 東西砸下來之前，地上的影子（越近越黑越清楚）：看得到要砸在哪裡 ================= */
let SHM = null; const SHL = [];
BS.shade = function (x, z, r, T0, o) {
  const X1 = BM.gtex && BM.gtex(); if (!X1) return null; if (!SHM) { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-PI / 2); SHM = []; for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0, map: X1.round, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); m.visible = false; m.renderOrder = 2; G.scene.add(m); SHM.push(m); } }
  const m = SHM.find(q => !SHL.some(s => s.m === q)); if (!m) return null; const s = Object.assign({ m, x, z, r, T: T0, t: 0, a: 0.62 }, o); SHL.push(s); m.visible = true; m.position.set(x, X.surf(x, z) + 0.035, z); return s;
};
function shadeTick(dt) { for (let i = SHL.length - 1; i >= 0; i--) { const s = SHL[i]; s.t += dt; const q = sat(s.t / s.T), out = sat((s.t - s.T) / 0.35); if (s.at) { const w = s.at(); if (w) { s.x = w.x; s.z = w.z; } } s.m.position.set(s.x, X.surf(s.x, s.z) + 0.035, s.z); s.m.scale.setScalar(s.r * (1.7 - 0.7 * q)); s.m.material.opacity = s.a * (0.15 + 0.85 * q * q) * (1 - out); if (out >= 1) { s.m.visible = false; SHL.splice(i, 1); } } }

/* ================= 丟出去的東西 ================= */
/* o：obj（THREE.Object3D，用 BM.prop(def) 或自己做的）、x y z 從哪裡、to 丟到哪裡、v 速度（或 T 飛多久）、g 重力、spin [x,y,z] 每秒轉多少、r 打到人的半徑、dmg、pw 落地震波大小（0＝沒有）、rad 震波半徑、
   msg 打到玩家的字、trail(s, dt)、hit(s, 'ground'|'wall'|'player'|'npc'|'car', x, y, z)（回傳 true＝自己處理完，不要用共用的）、stay 落地後留幾秒（再慢慢化掉）、rest 躺平時離地多高 */
const SH = BS.shots = [];
BS.toss = function (n, o) {
  const dx = o.to.x - o.x, dz = o.to.z - o.z, dy = (o.to.y === undefined ? X.surf(o.to.x, o.to.z) : o.to.y) - o.y, d = hyp(dx, dz), g = o.g === undefined ? 9.8 : o.g, T1 = o.T || clamp(d / (o.v || 15), 0.45, 2.4), s = Object.assign({ n, t: 0, r: 0.8, spin: [R(-4, 4), R(-2, 2), R(-4, 4)], stay: 7, rest: 0.25, dmg: 20, pw: 0.8, rad: 3 }, o, { g, vx: dx / T1, vy: dy / T1 + 0.5 * g * T1, vz: dz / T1, T1 });
  if (s.obj && !s.obj.parent) G.scene.add(s.obj); if (s.obj) s.obj.position.set(s.x, s.y, s.z); SH.push(s); if (o.shade !== false) BS.shade(o.to.x, o.to.z, max(1.1, s.rad * 0.6), T1); return s;
};
function freeShot(s) { if (!s.obj) return; G.scene.remove(s.obj); if (s.free) s.free(s); else if (s.obj.userData.free) s.obj.userData.free(); }
function shotTick(dt) {
  const p = P(); for (let i = SH.length - 1; i >= 0; i--) {
    const s = SH[i]; if (s.down) { s.dt -= dt; if (s.obj) { if (s.dt < 1.6) { let has = false; s.obj.traverse(m => { const q = m.material && m.material.userData && m.material.userData.u; if (q && q.uGone) { q.uGone.value = sat(1 - s.dt / 1.6); has = true; } }); if (!has) s.obj.position.y -= dt * 0.4; } } if (s.dt <= 0) { freeShot(s); SH.splice(i, 1); } continue; }
    const ox = s.x, oy = s.y, oz = s.z; s.t += dt; s.vy -= s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.obj) { s.obj.position.set(s.x, s.y, s.z); s.obj.rotation.x += s.spin[0] * dt; s.obj.rotation.y += s.spin[1] * dt; s.obj.rotation.z += s.spin[2] * dt; } if (s.trail) s.trail(s, dt);
    const l = hyp(s.x - ox, s.y - oy, s.z - oz) || 1e-5, gy = X.surf(s.x, s.z); let k = null, hx = s.x, hy = s.y, hz = s.z, who = null;
    if (!p.dead && p.y > -5 && hyp(p.x - s.x, clamp(s.y, p.y, p.y + 1.7) - s.y, p.z - s.z) < s.r + (p.veh ? 1.3 : 0.35)) { k = 'player'; } if (!k) X.near(s.x, s.z, s.r + 0.4, (o, d) => { if (!k && o !== s.n && !o.und && X.canHurt(o) && s.y < o.y + 2 + s.r) { k = 'npc'; who = o; } });
    if (!k && s.t > 0.12) for (const v of G.vehicles) if (!v.removed && v.driver !== 'player' && abs(v.x - s.x) < 7 && abs(v.z - s.z) < 7 && s.y < (v.y || 0) + 1.9 && X.vehDist({ x: s.x, z: s.z }, v) < s.r * 0.6) { k = 'car'; who = v; break; }
    if (!k && s.t > 0.15 && W.rayHit(ox, oy, oz, (s.x - ox) / l, (s.y - oy) / l, (s.z - oz) / l, l + 0.02, true) < l) { k = 'wall'; hx = ox; hy = oy; hz = oz; } if (!k && (s.y <= gy + s.rest || s.t > 8)) { k = 'ground'; hy = gy; }
    if (!k) continue; s.x = hx; s.z = hz; if (s.hit && s.hit(s, k, hx, hy, hz, who)) { freeShot(s); SH.splice(i, 1); continue; }
    const vl = hyp(s.vx, s.vz) || 1, ux = s.vx / vl, uz = s.vz / vl; if (k === 'player') hitPlayer(s.n, s.dmg, ux, uz, 6, s.msg); else if (k === 'npc') X.fling(who, ux, uz, 6, 4, s.dmg * 3, s.n); else if (k === 'car') { X.shoveCar(who, ux, uz, 5, s.dmg * 6); Sfx.crash(Sfx.vol(who.x, who.z)); FX.part(hx, 1, hz, 'spark', 12, 6); }
    if (s.pw) { shock(s.n, hx, hz, s.rad, s.pw, s.msg); } if (s.obj && s.stay) { s.down = true; s.dt = s.stay; s.y = X.surf(hx, hz) + s.rest; s.obj.position.set(hx, s.y, hz); if (s.flat) s.obj.rotation.set(s.flat[0], s.obj.rotation.y, s.flat[1]); } else { freeShot(s); SH.splice(i, 1); }
  }
}

/* ================= 地上危險的一塊（火、酸、漏電） ================= */
/* o：x z r、life 幾秒、dps 每秒扣多少、h 多高以內算踩到（預設 0.8）、car 每秒傷車多少、n 誰放的、fx(h, dt, q, V) 樣子、kind 'fire'＝共用的火 */
const HZ = BS.hazards = [];
BS.hazard = function (o) { const h = Object.assign({ t: 0, r: 1.5, life: 6, dps: 8, h: 0.8, tk: 0, fT: 0 }, o); h.y = X.surf(h.x, h.z); HZ.push(h); if (HZ.length > (phone() ? 10 : 24)) HZ.shift(); const V = VF(); if (h.kind === 'fire' && V && V.flame) { const N = low() ? 1 : 2; for (let i = 0; i < N; i++) { const a = R(0, 6.28), d = R(0.1, 0.6) * h.r; V.flame(h.x + cos(a) * d, h.y + 0.05, h.z + sin(a) * d, h.life * R(0.7, 1), 0.5 + h.r * 0.25).soft = true; } if (V.decal) V.decal('scorch', h.x, 0, h.z, { size: h.r, life: 45, alpha: 0.6 }); } return h; };
function hazTick(dt) {
  const p = P(), V = VF(), q = low() ? 0.45 : 1; for (let i = HZ.length - 1; i >= 0; i--) {
    const h = HZ[i]; h.t += dt; if (h.t > h.life) { HZ.splice(i, 1); continue; } if (h.fx && V && V.puff && u0(h.x, h.z) < 70) h.fx(h, dt, q, V); if ((h.tk -= dt) > 0) continue; h.tk = 0.4; const f = min(1, h.t / 0.4) * sat((h.life - h.t) / 0.8), d = hyp(p.x - h.x, p.z - h.z);
    if (!p.dead && !p.room && d < h.r && p.y - h.y < h.h && p.y - h.y > -1) { if (p.veh && p.veh.type !== 'scooter' && p.veh.type !== 'bike') E.damageVeh(p.veh, (h.car === undefined ? h.dps * 1.5 : h.car) * 0.4 * f, false); else { G.hurtPlayer(h.dps * 0.4 * f, h.n && !h.n.removed ? h.n : null); if (h.msg && !h.said) { h.said = true; say(h.msg, 1.6); } } }
    X.near(h.x, h.z, h.r, o => { if (!o.und && X.canHurt(o)) { hurtNpc(h.n || null, o, h.dps * 1.6 * 0.4, 0, 0); if (o.hp > 0 && h.n) X.flee(o, { x: h.x, z: h.z }); } });
  }
}

/* ================= 打到不是肉的地方 ================= */
/* 水泥、石頭：灰和碎屑；鐵：火星和叮一聲 */
BS.hitStone = function (n, x, y, z, dx, dz, c0, c1) { const V = VF(); if (V && V.puff) for (let i = 0; i < (low() ? 3 : 6); i++) V.puff('dust', { x, y, z, vx: -dx * R(0.5, 2.4) + R(-0.8, 0.8), vy: R(0.2, 1.8), vz: -dz * R(0.5, 2.4) + R(-0.8, 0.8), life: R(0.4, 0.9), s0: 0.08, s1: 0.45, a0: 0.6, a1: 0, c0: c0 || 0xb8b4aa, c1: c1 || 0x8a867c, drag: 1.5 }); FX.part(x, y, z, 'spark', 2, 2); };
BS.hitMetal = function (n, x, y, z, dx, dz, k) { FX.part(x, y, z, 'spark', low() ? 4 : 8, 4); const q = Sfx.vol(x, z); if (q > 0.03 && !(n.und.clT > G.t)) { n.und.clT = G.t + 0.07; Sfx.tone(R(900, 1700), 0.12, 0.18 * q * (k || 1), 'triangle', R(500, 800)); Sfx.noise(0.05, 0.2 * q, 3200, 'highpass'); } };
/* 噴血（位置、方向、多少） */
BS.gush = (n, x, y, z, dx, dz, dmg) => X.bleed(n, x, y, z, dx, dz, dmg, true);

/* ================= 每格：聲音先準備好、抓著的人、飛的東西、影子、地上的火 ================= */
const WNT = {};
BS.late = function (dt) {
  for (const id in HK) { const on = !!BS.ld[id] || BM.ready(id); if (on !== !!WNT[id]) { WNT[id] = on; if (US && US.want) { if (on) US.want(id); else US.drop(id); } } } if (US && US.slow && US.ready === false && US.warm) US.warm(); /* 只補這些怪物自己的聲音 */
  if (GR.length) grabTick(dt); if (EAT.length) eatTick(dt); if (SH.length) shotTick(dt); if (HZ.length) hazTick(dt); if (SHL.length) shadeTick(dt);
};
BS.clearFx = function () { for (const g of GR.slice()) BS.letGo(g, 0); for (const s of SH) freeShot(s); SH.length = 0; HZ.length = 0; for (const s of SHL) s.m.visible = false; SHL.length = 0; for (const e of EAT) if (e.o.h && e.o.h.g) e.o.h.g.scale.setScalar(1); EAT.length = 0; };
{ const c0 = UD.clear; UD.clear = function () { BS.clearFx(); return c0.apply(this, arguments); }; }
})();
