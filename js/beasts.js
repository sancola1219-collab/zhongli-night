'use strict';
/* 第二批原創怪物（beasts.js）：樓梯怪、地獄三頭犬、惡靈戰馬、超大觸手殭屍。模型與動作在 beastmdl.js，模型事先用 tools/undead/beasts.js 做好。
   使用者要的是：「新增多處樓梯怪，一般是樓梯樣子，當別人靠近就會變成怪物。新增地獄三頭犬、惡靈戰馬、超大觸手殭屍（會伸出一堆觸手攻擊人物、車輛和吃掉人類，人類看到要逃跑），高度要一般人類五倍大。」
   - 樓梯怪：城裡很多棟樓的牆邊有一座「水泥樓梯」，白天晚上都在。有人（玩家走路或開車、路人、警察、幫派）走近就變身：
     踏階裂縫透出紅光、豎板長出眼睛、扶手抬起來變成手臂、六隻腳把整座樓梯撐起來、第一階掉下來變成下巴。會追人、用扶手的尖爪刺、撲咬、抓路人來吃。
     找不到人一陣子就爬回原位、慢慢縮回去，又變成一座樓梯。打死了那個位置過一陣子才會再有。
   - 地獄三頭犬：跑得比人快、三顆頭輪流咬、撲倒人、中間那顆頭噴火（燒人、燒車）、嚎叫會把路人嚇跑；咬死的人會被拖在地上啃。
   - 惡靈戰馬：遠遠就低頭衝過來，撞到的人、車都被撞飛；靠近時人立起來踏地（震波）、從後面靠近會被後腳踢飛、也會咬。身上的鬼火會飄。
   - 超大觸手殭屍：將近九公尺高（一般人的五倍），慢慢走、每一步地面都在震；十條觸手各自找目標：捲起路人送進肚子上的大嘴吃掉、
     把車子砸爛、捲住玩家（一直按鍵或推搖桿才掙脫，不然會被送進嘴裡咬一口再甩出去）；也會揮手掃、踩地、吼叫。附近的人看到都會逃。
   - 晚上的三種每晚抽（出現前有警告、小地圖紅色「怪」）；天亮時跟其他怪物一樣化成灰。樓梯怪不受天亮影響。
   - 全部都是 G.npcs 裡的殭屍（n.und，u.beast），所以槍、刀、車、爆炸、日輪刀的劍氣都走 E.hurtNPC → undead.js 的射線與部位判定 → 這裡的 hurt（不另做一套）。
   - 韋辰、三元、成蓉、王芳：不會被攻擊、不會被吃，怪物走不進他們那一圈，附近也不放樓梯怪。 */
(function () {
const UD = G.undead, BM = G.beastMdl, UM = G.undeadMdl, W = G.world, E = G.ent, FX = G.fx; if (!UD || !BM || !UM || !W || !E || !UD._) return;
const X = UD._, P = () => G.player, R = U.rand, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, PI = Math.PI, clamp = U.clamp, pick = U.pick, atan2 = Math.atan2, abs = Math.abs, min = Math.min, max = Math.max;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, phone = () => !!(G.touch && G.touch.on), low = () => phone() || G.quality === 0, VF = () => G.vfx;
const NAME = { hound: '地獄三頭犬', steed: '惡靈戰馬', titan: '超大觸手殭屍', stair: '樓梯怪' };
Object.assign(UD.NAME, NAME);
const K = { // hp、半徑、追人的速度、轉身（弧度／秒）
  hound: { hp: 1800, rad: 0.75, run: 8.4, walk: 1.7, turn: 3.6, scare: 28, drop: [700, 1600] },
  steed: { hp: 2400, rad: 0.8, run: 5, walk: 1.9, turn: 2.2, scare: 30, drop: [900, 2000] },
  titan: { hp: 6800, rad: 1.7, run: 1.7, walk: 1.1, turn: 0.55, scare: 62, drop: [2600, 5200] },
  stair: { hp: 950, rad: 1.05, run: 5.4, walk: 1.6, turn: 3.2, scare: 16, drop: [500, 1300] }
};
/* 晚上從鏡頭補的光（殭屍用的那一套）：大怪物補太多會像打了探照燈，只補一點，暗面留著 */
const FILLK = { hound: 0.4, steed: 0.4, titan: 0.3, stair: 0.45 };
const LOOK = { hound: { glow: [1.6, 0.7, 0.2], emit: [1.15, 1, 1] }, steed: { glow: [0.7, 1.7, 1.7], emit: [1, 1.1, 1.15] }, titan: { glow: [0, 0, 0], emit: [1.5, 0.55, 0.45] }, stair: { glow: [1.8, 1.25, 0.45], emit: [3.4, 0.55, 0.22] } };
const BS = G.beasts = { K, NAME, ld: {}, sites: null, night: null, stats: { spawn: 0, wake: 0, sleep: 0, eaten: 0, grabs: 0, pgrab: 0, lash: 0, charge: 0, trample: 0, fire: 0, stomp: 0, kick: 0, pounce: 0, bite: 0, kills: 0, sev: 0, fled: 0 }, held: null };
const list = () => UD.list.filter(n => n.und.beast);
BS.list = list;
/* 後來加的巨型怪物（js/giants.js、js/giants/<種類>.js）：跟這四種不一樣的地方都寫在 HK[種類] 裡，用 BS.add 登記 */
const HK = BS.HK = {};
const say = (t, s) => { if (UI.sub) UI.sub(t, s || 2.5); };
const snd = (k, n, o) => X.snd(k, n, o);
const mark = { once: {} }; const tip1 = (k, t, s) => { if (mark.once[k]) return; mark.once[k] = true; say(t, s || 3.5); };

/* ================= 做出一隻 ================= */
BS.make = function (id, x, z, yaw, o) {
  o = o || {}; const L = BM.defs[id]; if (!L || !L.def) return null; const def = L.def, k = K[id], hp = Math.round(k.hp * UD.HPX), seed = Math.random() * 100, lk = LOOK[id]; /* 血量倍數在 undead.js */
  const inst = BM.make(def, { seed, blood: 0, glow: lk.glow, emit: lk.emit, gy: X.surf }), r = inst.rig; inst.mat.userData.u.uFillK.value = FILLK[id]; r.place(x, z, yaw || 0); r.wall = (q, rad) => W.collide(q, rad);
  const n = { type: 'undead', name: NAME[id], h: { g: inst.grp, look: { shirt: 0x3a3030, pants: 0x3a3030, skin: 0x5a4a44, bottom: 'pants', scale: def.H / 1.75, build: 1.4 }, seed, held: null, sets: [], sk: inst, lod: 0 }, x, z, y: X.surf(x, z), yaw: yaw || 0, vx: 0, vy: 0, vz: 0, hp, hpMax: hp, state: 'und', found: true, keep: true, noDrop: true, pooled: true, hitT: 0, atkT: 0, cd: 0, phase: 0, deadT: 0, trait: 'chill', sayT: -9 };
  inst.n = n; n.h.n = n;
  const u = n.und = { id, big: true, beast: true, def, inst, rig: r, st: 'wander', i: UD.seq = (UD.seq || 0) + 1, t: 0, acc: 0, age: 0, sp: 1, rad: k.rad, fem: false, cd: R(0.5, 1.2), senseT: R(0, 0.4), tgt: null, seen: null, path: null, legs: 1e9, legN: 0, broken: false, groanT: R(2, 5), atk: null, hot: 0, gone: 0, goneV: 0, acc2: 0, dmgA: 0, dmgT: 0, weakN: 0, vis: true, wander: null, woke: false, jobs: [] };
  const H = HK[id]; if (H) { u.small = !!H.small; u.cls = H.cls; if (o.alt !== undefined) { u.alt = r.alt = o.alt; n.y += o.alt; } if (H.onMake) H.onMake(n, u, o); }
  if (id === 'stair') { u.mimic = true; u.hide = true; u.site = o.site || { x, z, yaw: yaw || 0 }; u.st = 'mimic'; u.calm = G.t + 3; disguise(n, 0); solid(n, true); }
  r.step(0.016, 0); BM.sync(inst); G.scene.add(inst.grp); G.npcs.push(n); UD.list.push(n); UD.stats.spawn++; BS.stats.spawn++; return n;
};
/* 樓梯怪偽裝的程度：0＝完全是樓梯（沒有怪物的補光、裂縫不發光、眼睛縮在裡面） */
function disguise(n, k) { const m = n.und.inst.mat.userData.u; m.uFillK.value = k * FILLK.stair; m.uEmK.value = k * k; m.uGlow.value.set(LOOK.stair.glow[0] * k, LOOK.stair.glow[1] * k, LOOK.stair.glow[2] * k); } BS.disguise = disguise;
BS.load = id => BM.load(id);

/* ================= 走路（每種轉身快慢不同；走不進真人 NPC 那一圈、不進室內；卡住就找路） ================= */
let pathT = 0;
function walk(n, u, tx, tz, sp, dt, turn) {
  let gx = tx, gz = tz; const dG = hyp(tx - n.x, tz - n.z);
  if (u.path) { const q = u.path[u.pi]; if (!q || hyp(tx - u.ptx, tz - u.ptz) > 8 || G.t > u.pend) u.path = null; else { gx = q[0]; gz = q[1]; if (hyp(gx - n.x, gz - n.z) < 1.8) { u.pi++; if (u.pi >= u.path.length) u.path = null; } } }
  const a = U.angDiff(n.yaw, atan2(gx - n.x, gz - n.z)), tr = (turn || K[u.id].turn) * dt; n.yaw += clamp(a, -tr, tr);
  const v = sp * max(0.15, cos(min(1.45, abs(a)))), ox = n.x, oz = n.z; n.x += sin(n.yaw) * v * dt; n.z += cos(n.yaw) * v * dt;
  if (X.blockedAt(n, u, n.x, n.z)) { n.x = ox; n.z = oz; u.bar = G.t + 1.5; }
  const hit = W.collide(n, u.rad), mv = hyp(n.x - ox, n.z - oz) / max(dt, 1e-4); if (hit && mv < v * 0.5 && dG > 2.5) u.stuck = (u.stuck || 0) + dt; else u.stuck = max(0, (u.stuck || 0) - dt * 2);
  if (u.stuck > 0.6 && !u.path && pathT < G.t && dG < 120) { pathT = G.t + 0.15; u.stuck = -0.6; const q = W.findPath(n.x, n.z, tx, tz); if (q && q.length > 1) { u.path = q; u.pi = 1; u.ptx = tx; u.ptz = tz; u.pend = G.t + 14; } else u.seen = null; }
  return v;
}
function face(n, x, z, dt, rate) { n.yaw += clamp(U.angDiff(n.yaw, atan2(x - n.x, z - n.z)), -rate * dt, rate * dt); }
/* 沒有目標：在附近晃，偶爾往玩家這邊靠；快天亮（leave）就往外走 */
function idle(n, u, dt, sp) {
  const p = P(); if (u.leave) return walk(n, u, n.x * 2 - p.x, n.z * 2 - p.z, sp * 1.3, dt);
  if (!u.seen && !p.dead && !p.room && hyp(p.x - n.x, p.z - n.z) < 140 && !UD.nearReal(p.x, p.z, X.SAFE.big + 4) && (u.prowl = (u.prowl || 0) - dt) <= 0) { u.prowl = R(7, 13); u.seen = { x: p.x + R(-16, 16), z: p.z + R(-16, 16), t: G.t, heard: true }; }
  const q = u.seen || u.wander; if (!q || hyp(q.x - n.x, q.z - n.z) < 3) { u.seen = null; const a = n.yaw + R(-1.2, 1.2) + (u.bar > G.t ? PI : 0), c = W.curbNear(n.x + sin(a) * 20, n.z + cos(a) * 20, 40, R(0, 2.5)); u.wander = { x: c.x, z: c.z }; return 0; }
  return walk(n, u, q.x, q.z, sp, dt);
}
const SMELL = { hound: 48, steed: 32, titan: 34, stair: 0 };
const NEAR = { hound: 4.5, steed: 5.5, titan: 12, stair: 4.5 }; // 已經在攻擊距離內，就不算「追不到」
const near = (u, base) => max(base, min(K[u.id].run, (u.tsp || 0) + 1.6)); // 近距離的速度：至少比目標快一點
function target(n, u, dt) { if ((u.senseT -= dt) <= 0) { u.senseT = R(0.25, 0.45); X.sense(n, u); const p = P(); if (!u.tgt && SMELL[u.id] && X.canHurt('player') && !p.room && !u.home && hyp(p.x - n.x, p.z - n.z) < SMELL[u.id] && !UD.nearReal(p.x, p.z, X.SAFE.big + 1)) u.seen = { x: p.x, z: p.z, t: G.t }; } /* 看不到也聞得到：繞過房子找過去 */ let t = u.tgt && X.canHurt(u.tgt) ? u.tgt : null;
  if (t && t === u.ign && G.t < u.ignT) t = u.tgt = null; // 剛放棄的目標先不追
  if (t && t !== 'player' && UD.roomAt(t.x, t.z)) { u.ign = t; u.ignT = G.t + 10; t = u.tgt = null; } // 躲進店裡的人進不去
  if (t) { const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (u.tl && u.tl.t === t && dt > 0) u.tsp = U.lerp(u.tsp || 0, min(30, hyp(o.x - u.tl.x, o.z - u.tl.z) / dt), 0.15); else u.tsp = 0; u.tl = { t, x: o.x, z: o.z }; // 目標移動多快（追車、追逃跑的人要跑得比它快）
    if (!u.prog || u.prog.o !== t) u.prog = { o: t, d, at: G.t }; else if (d < u.prog.d - 0.6 || d < NEAR[u.id]) { u.prog.d = d; u.prog.at = G.t; } else if (G.t - u.prog.at > 5 && !u.atk) { u.ign = t; u.ignT = G.t + 12; u.prog = null; t = u.tgt = null; } } // 追了五秒都靠不近（卡住、被擋住）：換別的目標
  if (t) { u.woke = true; u.lostT = 0; } else u.lostT = (u.lostT || 0) + dt; return t; }
function go(n, u, k, dur, x) { const t = u.tgt; u.atk = Object.assign({ k, t: 0, t0: t }, x || {}); u.rig.play(k, dur, Object.assign({ side: 1 }, x || {})); return 0; }
const fwd = n => ({ x: sin(n.yaw), z: cos(n.yaw) });
/* 打到玩家：走路的直接扣血；開車的打車子；機車騎士會被撞下來 */
function hitPlayer(n, dmg, ux, uz, throwV, msg) {
  const p = P(); if (p.dead) return; if (p.veh) { const v = p.veh; if (v.type === 'scooter' || v.type === 'bike') { X.shoveCar(v, ux, uz, throwV || 4, dmg * 3); } else { E.damageVeh(v, dmg * 3.2, false); v.speed *= 0.4; Sfx.crash(0.7); } G.shake = max(G.shake, 0.5); return; }
  if (throwV) { G.hurtPlayer(max(0, dmg - 6 - throwV * 1.8), n); if (!p.dead) G.throwPlayer(ux, uz, throwV); } else { G.hurtPlayer(dmg, n); Sfx.punch(1); p.vx = (p.vx || 0) + ux * 3; p.vz = (p.vz || 0) + uz * 3; }
  if (msg && !p.dead) say(msg, 1.8);
}
/* 一個範圍裡的人（不含真人 NPC、任務人物）、玩家、車子 */
function area(n, x, z, rad, fnNpc, fnP, fnV, cone) {
  const p = P(), ok = (ox, oz) => { if (!cone) return true; const dx = ox - n.x, dz = oz - n.z, d = hyp(dx, dz) || 1; return (dx * cone.x + dz * cone.z) / d > cone.k; };
  if (fnP && X.canHurt('player') && !p.room && abs(p.y - X.surf(x, z)) < (cone && cone.h || 2.6)) { const d = hyp(p.x - x, p.z - z); if (d < rad && ok(p.x, p.z)) fnP(d); }
  if (fnNpc) X.near(x, z, rad, (o, d) => { if (o === n || o.und || !X.canHurt(o) || !ok(o.x, o.z)) return; fnNpc(o, d); });
  if (fnV) for (const v of G.vehicles.slice()) { if (v.removed || v.spec.boat || (v.y || 0) > 2.5 || (v.spec.heli && v.y > 1.5)) continue; const d = X.vehDist({ x, z }, v); if (d < rad && ok(v.x, v.z)) fnV(v, d); }
}
function hurtNpc(n, o, dmg, ux, uz, kind) { E.hurtNPC(o, dmg, n, kind || 'melee', ux, uz); if (o.hp <= 0 && !o.und) { X.killed(n, o); BS.stats.kills++; } }
function dust(x, z, N, s, col) { const V = VF(); if (!V || !V.puff) return; N = Math.round(N * (low() ? 0.5 : 1)); for (let i = 0; i < N; i++) { const q = i / N * 6.283 + R(0, 0.4), v = R(s * 0.4, s); V.puff('dust', { x: x + cos(q) * 0.5, y: 0.25, z: z + sin(q) * 0.5, vx: cos(q) * v, vy: R(0.3, 1.4), vz: sin(q) * v, life: R(0.7, 1.4), s0: 0.4, s1: R(1.2, 2.2), a0: 0.5, a1: 0, c0: col || 0x8a8378, c1: 0x6a645c, drag: 2.6 }); } }
function shock(n, x, z, rad, pw, msgP) { // 踩地、砸地：周圍的人、車被震飛
  const V = VF(); Sfx.boom(Sfx.vol(x, z) * 0.8); G.shake = max(G.shake, 0.9 * sat(1 - hyp(P().x - x, P().z - z) / 35)); X.NOI(x, z, 35); dust(x, z, 22, 6); if (V && V.decal) { V.decal('ring', x, 0, z, { size: 0.5, grow: rad, ringT: 0.45, alpha: 0.5 }); V.decal('scorch', x, 0, z, { size: rad * 0.45, life: 40, alpha: 0.45 }); }
  area(n, x, z, rad, (o, d) => { const k = 1 - d / rad; X.fling(o, (o.x - x) / (d || 1), (o.z - z) / (d || 1), 3 + 5 * k * pw, 3.2 + 3 * k * pw, 20 + 55 * k * pw, n); if (o.hp <= 0) BS.stats.kills++; }, d => { const p = P(), k = 1 - d / rad; hitPlayer(n, 8 + 14 * k * pw, (p.x - x) / (d || 1), (p.z - z) / (d || 1), 3 + 5 * k * pw, msgP); }, (v, d) => { const k = 1 - d / rad, dl = hyp(v.x - x, v.z - z) || 1; X.shoveCar(v, (v.x - x) / dl, (v.z - z) / dl, 4 * k * pw + 1.5, 120 * k * pw + 25); });
}

/* ================= 受傷、倒下 ================= */
const PM = { hound: { head: 1.35, torso: 1, armL: 0.7, armR: 0.7, legL: 0.7, legR: 0.7 }, steed: { head: 1.3, torso: 0.85, weak: 2.6, armL: 0.65, armR: 0.65, legL: 0.65, legR: 0.65 }, titan: { head: 1.4, torso: 0.8, weak: 2.4, tent: 0.55, armL: 0.6, armR: 0.6, legL: 0.6, legR: 0.6 }, stair: { head: 1.3, torso: 0.55, weak: 2.8, armL: 0.5, armR: 0.5, legL: 0.9, legR: 0.9 } };
BS.hurt = function (n, u, dmg, by, kind, part, hx, hy, hz, dx, dz) {
  const r = u.rig, car = kind === 'car', V = VF(), H = HK[u.id]; if (n.hp <= 0) return; if (n.air) { n.air = false; n.vx = n.vy = n.vz = 0; n.y = X.surf(n.x, n.z) + (u.alt || 0); }
  if (u.hide) { wake(n, u, by); dmg *= 0.3; part = 'torso'; } // 打到裝成樓梯的：水泥擋住大部分，牠醒過來
  if (!(kind === 'gun' && u.hitTick === G.tickN && u.hit)) { const q = r.pt(part === 'head' ? (u.id === 'hound' ? pick(['headC', 'headL', 'headR']) : 'head') : part === 'armL' || part === 'armR' ? 'foreL' : part === 'legL' || part === 'legR' ? 'calfL' : 'spine1', {}); hx = q.x - dx * 0.1; hy = q.y + 0.05; hz = q.z - dz * 0.1; } // 沒有準確打到哪裡（刀、爆炸、車）：照部位找身上的點
  let k = (PM[u.id] || {})[part] || 1; if (u.id === 'titan' && part === 'weak' && r.st.maw < 0.35) k = 0.7; // 肚子上的嘴閉著時打不太進去
  if (H && H.onHit) { const q = H.onHit(n, u, part, dmg, kind, hx, hy, hz, dx, dz); if (q !== undefined) k *= q; }
  if (car) k *= u.id === 'titan' ? 0.35 : H ? (H.car === undefined ? 0.35 : H.car) : 0.8; dmg *= k; u.lastPart = part; n.hp -= dmg; n.hitT = 1; u.woke = true; u.lastHit = G.t; u.hot = min(part === 'weak' ? 0.5 : 0.12, u.hot + (part === 'weak' ? 0.3 : 0.06));
  r.react(part, dx, dz, clamp(dmg / (u.id === 'titan' ? 90 : H ? H.rd || 90 : 40), 0.3, 1.8));
  if (H && H.hitFx) H.hitFx(n, u, part, hx, hy, hz, dx, dz, dmg, kind);
  else if (u.id === 'stair' && (part === 'torso' || part === 'armL' || part === 'armR')) { if (V && V.puff) for (let i = 0; i < 4; i++) V.puff('dust', { x: hx, y: hy, z: hz, vx: -dx * R(0.5, 2) + R(-0.6, 0.6), vy: R(0.3, 1.6), vz: -dz * R(0.5, 2) + R(-0.6, 0.6), life: R(0.4, 0.8), s0: 0.06, s1: 0.3, a0: 0.6, a1: 0, c0: 0xb8b4aa, c1: 0x8a867c }); FX.part(hx, hy, hz, 'spark', part === 'torso' ? 2 : 4, 2); if (part === 'torso') X.bleed(n, hx, hy, hz, dx, dz, dmg * 0.3, true); else { /* 扶手是金屬 */ } }
  else if (u.id === 'steed' && part !== 'weak') { X.bleed(n, hx, hy, hz, dx, dz, min(60, dmg * 0.6), true); if (V && V.puff) V.puff('glow', { x: hx, y: hy, z: hz, vx: -dx * 1.2, vy: R(0.5, 1.4), vz: -dz * 1.2, life: 0.5, s0: 0.12, s1: 0.4, a0: 0.8, a1: 0, c0: 0x9ff6ff, c1: 0x2a8a9a }); }
  else X.bleed(n, hx, hy, hz, dx, dz, min(90, dmg), true);
  if (kind === 'gun' && u.hitTick === G.tickN && !(H && H.noHole && H.noHole(part)) && !(u.id === 'stair' && part !== 'head' && part !== 'weak' && part !== 'legL' && part !== 'legR')) X.wound(n, hx, hy, hz, dx, dz); // 水泥、扶手上不貼血洞
  if (part === 'tent') tentHurt(n, u, dmg, hx, hy, hz);
  if (by === 'player' || (by && by.hp > 0)) { const o = by === 'player' ? P() : by; u.seen = { x: o.x, z: o.z, t: G.t }; u.mad = by; u.madT = G.t + 8; }
  if (!(u.oT > G.t) && H) { u.oT = G.t + 1.1; const q = H.s.hurt; if (q) snd(q[0], n, { v: q[2] || 0.7, r: (q[1] || 1) * R(0.94, 1.06), far: H.small ? 30 : 60 }); }
  else if (!(u.oT > G.t)) { u.oT = G.t + 0.9; snd(u.id === 'hound' ? 'hgrowl' : u.id === 'steed' ? 'neigh' : u.id === 'titan' ? 'bgrunt' : 'sshriek', n, { v: 0.7, r: u.id === 'titan' ? 0.55 : u.id === 'steed' ? 1.2 : 1.1, far: 45 }); }
  if (n.hp <= 0) return die(n, u, by, dx, dz, kind);
  u.dmgA = (G.t - u.dmgT < 0.8 ? u.dmgA : 0) + dmg; u.dmgT = G.t;
  if (u.dmgA > (u.id === 'titan' ? 420 : H ? H.stag || 420 : 160) && !u.atk && !(u.stagT > G.t) && !u.hide && !(u.chg) && !(H && H.noStag && H.noStag(n, u))) { u.stagT = G.t + (u.id === 'titan' ? 6 : H ? H.stagCd || 6 : 2.5); u.dmgA = 0; const f = dx * sin(n.yaw) + dz * cos(n.yaw); go(n, u, 'stagger', u.id === 'titan' ? 1.2 : H ? H.stagD || 1.2 : 0.7, { back: f < 0 ? 1 : -0.7, side: (dx * cos(n.yaw) - dz * sin(n.yaw)) > 0 ? -1 : 1 }); dropJobs(n, u); }
};
function die(n, u, by, dx, dz, kind) {
  const r = u.rig, H = HK[u.id]; if (H && BS.dropGrabs) BS.dropGrabs(n, u); dropJobs(n, u); n.hp = 0; n.deadT = 0; n.state = 'dead'; u.st = 'dead'; u.atk = null; u.flop = false; u.chg = null; r.st.air = 0;
  const FL = u.id === 'titan' ? [9, 1.3] : u.id === 'steed' ? [3.2, 0.5] : H && H.fall;
  if (FL) { const L = FL[0], fw = FL[1], a0 = Math.atan2(dx, dz); let best = 1e9, ba = a0; for (const o of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6, PI]) { const a = a0 + o, sx = sin(a), sz = cos(a); let s = Math.abs(o) * 0.15; for (let d = 1.2; d <= L; d += 1.2) for (const w of [-1, 0, 1]) { const x = n.x + sx * d + sz * w * fw, z = n.z + sz * d - sx * w * fw; if (W.hitsSolid(x, z, 0.3) || W.obstacleH(x, z, 0.45) > 0.3) s += 1; } if (s < best) { best = s; ba = a; } if (s < 0.5) break; } const k = hyp(dx, dz) || 1; dx = sin(ba) * k; dz = cos(ba) * k; } /* 倒下的方向避開房子、售票機、電線桿、樹，不會整隻壓進去穿過 */
  if (H && H.onDie) H.onDie(n, u, by, dx, dz, kind); r.ragdoll(Object.assign({ vx: dx * 1.2, vy: 0.3, vz: dz * 1.2, buckle: 0.6, high: 0.3 }, H && H.rag)); u.poolAt = H && H.noPool ? null : { t: H && H.poolT || 1.2, big: !(H && H.small) };
  if (H) { const q = H.s.die || H.s.hurt; if (q) snd(q[0], n, { v: q[2] || 1, r: (q[1] || 1) * 0.92, must: !H.small, far: H.small ? 45 : 90 }); }
  else snd(u.id === 'hound' ? 'hhowl' : u.id === 'steed' ? 'neigh' : u.id === 'titan' ? 'troar' : 'sshriek', n, { v: 1, r: u.id === 'titan' ? 0.7 : 0.75, must: true, far: 80 });
  if (u.id === 'stair' && u.site) u.site.dead = G.t;
  const p = P(); if (hyp(p.x - n.x, p.z - n.z) < 70 && !u.small) { UI.banner(NAME[u.id] + '倒下了', by === 'player' ? '附近暫時安靜了一點' : '', '#b7e08a', 3.5); X.smallBan(); }
  if (by === 'player' && !u.burn) { if (!u.small) UD.big++; UD.kills++; UD.stats.kills++; if (u.fallTick && u.alt > 1) u.dropDue = true; /* 掉到地上才掉東西 */ else drops(n, u); }
}
/* 打倒以後掉在旁邊的錢、急救包、防彈衣 */
const drops = BS.drops = function (n, u) {
  const H = HK[u.id]; { const dR = u.id === 'titan' ? 4 : H && H.dropR || 2.6, a = R(0, 6.28), at = (k, b, o) => { let x = n.x, z = n.z; for (let i = 0; i < 9; i++) { const q = { x: n.x + cos(b + i * 0.7) * dR, z: n.z + sin(b + i * 0.7) * dR }; if (W.hitsSolid(q.x, q.z, 0.4) || G.pickups.some(m => hyp(m.x - q.x, m.z - q.z) < 1.2)) continue; x = q.x; z = q.z; break; } E.spawnPickup(k, x, z, Object.assign({ ttl: 90 }, o)); }; const dr = K[u.id].drop; if (dr) at('money', a, { amount: U.randi(dr[0], dr[1]) }); if (!u.small || Math.random() < 0.2) at('health', a + 2.1); if (u.id !== 'stair' && !u.small) at('armor', a + 4.2); UD.stats.drops += 3; }
}

/* ================= 地獄三頭犬 ================= */
function hound(n, u, dt) {
  const r = u.rig, p = P(), k = K.hound; let sp = 0; u.cd -= dt; u.fireT = (u.fireT === undefined ? R(2, 5) : u.fireT) - dt; u.howlT = (u.howlT === undefined ? R(4, 9) : u.howlT) - dt; u.pncT = (u.pncT || 0) - dt; r.alert = 0; r.look = null; r.st.air = 0;
  X.bossVeh(n, u, dt); if (u.stunT > 0) { u.stunT -= dt; return 0; } if (u.atk) return houndAtk(n, u, dt);
  if (u.st === 'feed') return feedTick(n, u, dt, 'maul');
  const t = target(n, u, dt);
  if (t) {
    const o = X.tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? X.vehDist(n, veh) : hyp(o.x - n.x, o.z - n.z), a = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)), f = abs(a); r.alert = 1; r.look = { x: o.x, y: o.y + 1, z: o.z };
    if (u.howlT <= 0 && d > 9 && d < 40) { u.howlT = R(16, 26); snd('hhowl', n, { v: 1, must: true, far: 90 }); X.scare(n, 45); X.NOI(n.x, n.z, 60); return go(n, u, 'howl', 2.4); }
    if (u.cd <= 0 && f < 0.6 && d < 3.1) { u.cd = R(0.8, 1.5); snd('hgrowl', n, { v: 0.6, r: 1.25, far: 30 }); return go(n, u, 'bite', 0.95); }
    if (u.cd <= 0 && u.pncT <= 0 && f < 0.3 && d > 4.5 && d < 9.5 && !veh && !W.segHit(n.x, n.z, o.x, o.z)) { u.pncT = R(5, 9); u.cd = R(1.2, 2); const dl = d || 1; return go(n, u, 'pounce', 1.15, { fx: n.x, fz: n.z, ux: (o.x - n.x) / dl, uz: (o.z - n.z) / dl, len: max(0, d - 1.6) }); }
    if (u.fireT <= 0 && f < 0.35 && d > 2.2 && d < 9 && !W.segHit(n.x, n.z, o.x, o.z) && !UD.nearReal(o.x, o.z, 12)) { u.fireT = R(6, 10); snd('hgrowl', n, { v: 0.7, r: 0.9, far: 40 }); tip1('hfire', '三頭犬中間那顆頭吸氣了——快閃開，會噴火！'); return go(n, u, 'breath', 2.1); }
    if (d > 2.4) sp = walk(n, u, o.x, o.z, d > 7 ? k.run : near(u, 4.2), dt); else face(n, o.x, o.z, dt, 3);
  } else sp = idle(n, u, dt, k.walk);
  return sp;
}
function houndAtk(n, u, dt) {
  const r = u.rig, a = u.atk, A = r.act, p = P(), t = a.t0, o = t && X.canHurt(t) ? X.tpos(t) : null, F = fwd(n); if (!A || A.k !== a.k) { u.atk = null; r.st.air = 0; return 0; }
  r.alert = 1; if (o) { r.look = { x: o.x, y: o.y + 0.9, z: o.z }; if (a.k !== 'pounce') face(n, o.x, o.z, dt, A.u < 0.4 ? 2.5 : 0.4); }
  if (a.k === 'bite' && !a.done && A.u > 0.46) { a.done = true; snd('hbite', n, { v: 0.9, far: 35 }); BS.stats.bite++; const hx = n.x + F.x * 2.2, hz = n.z + F.z * 2.2; area(n, hx, hz, 1.7, (m, d) => hurtNpc(n, m, R(45, 70), F.x, F.z), d => hitPlayer(n, 15, F.x, F.z, 0, '被三頭犬咬到了！'), (v, d) => { if (v.driver === 'player') { E.damageVeh(v, 30, false); Sfx.crash(0.5); } }); }
  else if (a.k === 'pounce') { // 0.25～0.82 在空中，沿著直線飛過去；落地時撲倒那裡的人
    const fl = (A.u - 0.25) / 0.57; if (fl > 0 && fl < 1) { const s = a.len / (0.57 * A.dur); r.st.air = sin(PI * fl) * 1.25; const ox = n.x, oz = n.z; n.x += a.ux * s * dt; n.z += a.uz * s * dt; n.yaw = atan2(a.ux, a.uz); if (W.collide(n, u.rad) && hyp(n.x - ox, n.z - oz) < s * dt * 0.4) a.len *= 0.5; } else r.st.air = 0;
    if (!a.done && A.u >= 0.82) { a.done = true; BS.stats.pounce++; dust(n.x + a.ux * 1.5, n.z + a.uz * 1.5, 10, 3); snd('hbite', n, { v: 1, far: 40 }); G.shake = max(G.shake, 0.3); const hx = n.x + a.ux * 2, hz = n.z + a.uz * 2; area(n, hx, hz, 2.3, (m, d) => { X.fling(m, a.ux, a.uz, 4, 2.5, R(55, 80), n); }, d => hitPlayer(n, 24, a.ux, a.uz, 5, '被三頭犬撲倒了！')); }
  } else if (a.k === 'breath') { const fire = r.st.fire || 0; if (fire > 0.15) breath(n, u, dt, fire); }
  else if (a.k === 'howl' && !a.done && A.u > 0.3) { a.done = true; X.scare(n, 45); G.shake = max(G.shake, 0.2 * sat(1 - hyp(p.x - n.x, p.z - n.z) / 30)); }
  return 0;
}
function breath(n, u, dt, fire) { // 中間那顆頭噴火：一道往前的火柱，燒到的人、車都受傷
  const r = u.rig, V = VF(), m = r.mouth('headC', {}), h = r.pt('headC', {}), nk = r.pt('neckC1', {}); let dx = h.x - nk.x, dy = h.y - nk.y, dz = h.z - nk.z, q = hyp(dx, dz); if (q < 0.3 * (hyp(dx, dy, dz) || 1)) { const F0 = fwd(n); dx = F0.x; dz = F0.z; q = 1; } dx /= q; dz /= q; const a0 = u.atk, o = a0 && a0.t0 && a0.t0 !== 'car' && X.canHurt(a0.t0) ? X.tpos(a0.t0) : null; dy = -0.06; if (o) { const ox = o.x - m.x, oz = o.z - m.z, od = hyp(ox, oz); if (od > 1 && (ox * dx + oz * dz) / od > 0.7) dy = ((o.y || 0) + 1.0 - m.y) / od; } dy = clamp(dy, -0.3, -0.02); const c = Math.sqrt(1 - dy * dy); dx *= c; dz *= c; const hl = c; /* 火往前平平地噴、對準人的胸口高度（頭抬起來時也不會變成往上噴的火柱） */
  if (!u.fireS) { u.fireS = true; snd('fire', n, { v: 1, must: true, far: 50 }); BS.stats.fire++; }
  if (V && V.puff && u.dP < 70) { u.fAcc = (u.fAcc || 0) + dt * (low() ? 70 : 110); for (; u.fAcc >= 1; u.fAcc--) { const s = R(14, 18), sp = R(-0.1, 0.1), sq = R(-0.06, 0.06), o0 = R(0, 1.2); const fl = Math.random() < 0.2; V.puff(fl ? 'flare' : 'fire', { x: m.x + dx * o0, y: m.y + dy * o0, z: m.z + dz * o0, vx: (dx + sp * dz / hl) * s, vy: (dy + sq) * s, vz: (dz - sp * dx / hl) * s, life: R(0.6, 0.85), s0: fl ? 0.34 : 0.28, s1: fl ? R(1.2, 1.8) : R(0.9, 1.6), a0: fl ? 0.32 : 0.55, a1: 0, fadeIn: fl ? 0.08 : 0.05, mid: 0.38, drag: 0.9, buoy: 0.6, vr: R(-2, 2), c0: fl ? 0xffc070 : 0xffd890, c1: fl ? 0xf06018 : 0xff7a1c, c2: 0x6a1806 }); /* 從嘴邊就開始（不會跟嘴隔一段空的），每顆小小的、不會疊成一團白；兩三公尺外最亮，尾巴變暗紅、散開 */ /* 一道往前八、九公尺的火舌（從嘴邊沿著火柱一路冒出來，不會全部疊在嘴前變成一團白）；燒得到的範圍跟看得到的一樣遠 */ /* 疊加的火：每顆淡一點，疊起來才是橘黃色的火柱，不會變成一團白 */ } if (Math.random() < 0.5) V.puff('smoke', { x: m.x + dx * 6, y: m.y + 1, z: m.z + dz * 6, vx: dx * 2, vy: R(1, 2), vz: dz * 2, life: R(1.2, 2), s0: 0.6, s1: 2.2, a0: 0.3, a1: 0, c0: 0x3a3430, c1: 0x1a1816 }); if (Math.random() < 0.6) V.puff('ember', { x: m.x + dx * R(2, 9), y: m.y + R(-0.5, 0.5), z: m.z + dz * R(2, 9), vx: R(-1, 1), vy: R(1, 3), vz: R(-1, 1), life: R(0.6, 1.2), s0: 0.05, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 }); }
  if ((u.fT = (u.fT || 0) - dt) > 0) return; u.fT = 0.12; const cone = { x: dx / hl, z: dz / hl, k: 0.9, h: 3 }, F = fwd(n);
  area(n, n.x, n.z, 9.5, (o, d) => { if (d < 1) return; hurtNpc(n, o, 12, cone.x, cone.z, 'fire'); X.flee(o, n); }, d => { if (d < 1) return; hitPlayer(n, 3.4, F.x, F.z, 0); tip1('hburn', '被火燒到了！', 1.6); }, (v, d) => { E.damageVeh(v, 9, false); }, cone);
  if (Math.random() < 0.25) { const V2 = VF(); if (V2 && V2.decal) V2.decal('scorch', m.x + dx * R(3, 8.5), 0, m.z + dz * R(3, 8.5), { size: R(0.6, 1.2), life: 50, alpha: 0.5 }); }
}
/* 咬死的人：拖在地上啃一陣子 */
function feedTick(n, u, dt, act) {
  const r = u.rig, q = u.feedO; u.feedT -= dt; if (!q || u.feedT <= 0 || (u.tgt && u.tgt === 'player' && hyp(P().x - n.x, P().z - n.z) < 6)) { u.st = 'wander'; if (r.act && r.act.k === act) r.act = null; return 0; }
  const d = hyp(q.x - n.x, q.z - n.z); if (d > 1.9) return walk(n, u, q.x, q.z, 3, dt); face(n, q.x, q.z, dt, 2); if (!r.act || r.act.k !== act) r.play(act, 2, { loop: true });
  if ((u.chT = (u.chT || 0) - dt) <= 0) { u.chT = R(0.6, 1.2); snd('chew', n, { v: 0.5, r: 0.8, far: 18 }); const V = VF(), m = r.mouth('headC', {}); if (V && V.puff && u.dP < 40) V.puff('blood', { x: m.x, y: m.y - 0.2, z: m.z, vx: R(-1, 1), vy: R(0.5, 1.6), vz: R(-1, 1), life: 0.7, s0: 0.025, s1: 0.06, a0: 0.95, a1: 0.85, c0: 0x6a0508, c1: 0x3a0204, grav: 9.5, drag: 0.4, ground: true, unlit: true }); }
  return 0;
}
BS.onKill = function (n, o) { const u = n.und; if (HK[u.id] && HK[u.id].onKill) HK[u.id].onKill(n, u, o); if (u.id === 'hound' && !u.atk) { u.st = 'feed'; u.feedT = R(5, 9); u.feedO = { x: o.x, z: o.z }; } };

/* ================= 惡靈戰馬 ================= */
function steed(n, u, dt) {
  const r = u.rig, p = P(), k = K.steed; let sp = 0; u.cd -= dt; u.chgT = (u.chgT === undefined ? R(1, 3) : u.chgT) - dt; u.scrT = (u.scrT === undefined ? R(3, 8) : u.scrT) - dt; r.alert = 0; r.look = null;
  if (u.chg) return charge(n, u, dt); X.bossVeh(n, u, dt); if (u.stunT > 0) { u.stunT -= dt; return 0; } if (u.atk) return steedAtk(n, u, dt);
  const t = target(n, u, dt);
  if (t) {
    const o = X.tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? X.vehDist(n, veh) : hyp(o.x - n.x, o.z - n.z), a = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)), f = abs(a); r.alert = 1; r.look = { x: o.x, y: o.y + 1.2, z: o.z };
    if (u.scrT <= 0 && d > 8 && d < 45) { u.scrT = R(14, 24); snd('neigh', n, { v: 1, must: true, far: 90 }); X.scare(n, 40); X.NOI(n.x, n.z, 55); return go(n, u, 'scream', 1.8); }
    if (u.cd <= 0 && f > 2.2 && d < 3.8) { u.cd = R(1.4, 2.4); return go(n, u, 'kick', 1.1); }
    if (u.cd <= 0 && f < 0.9 && d < 4.4 && (veh || Math.random() < 0.6)) { u.cd = R(2, 3.2); snd('neigh', n, { v: 0.9, r: 1.1, far: 60 }); return go(n, u, 'rear', 2.0); }
    if (u.cd <= 0 && f < 0.5 && d < 2.9) { u.cd = R(0.9, 1.6); return go(n, u, 'snap', 0.85); }
    if (u.chgT <= 0 && f < 0.5 && d > 9 && d < 48 && !W.segHit(n.x, n.z, o.x, o.z)) { u.chg = { t: 0, v: max(2, u.spd || 2), hit: [], len: d + 9 }; u.chgT = R(5, 8); BS.stats.charge++; snd('neigh', n, { v: 1, r: 0.95, must: true, far: 90 }); u.rig.play('charge', 9, { loop: true }); tip1('scharge', '戰馬低下頭衝過來了——往旁邊閃！'); return u.chg.v; }
    if (d > 3) sp = walk(n, u, o.x, o.z, d > 10 ? k.run : near(u, 3), dt); else face(n, o.x, o.z, dt, 2);
  } else sp = idle(n, u, dt, k.walk);
  return sp;
}
function charge(n, u, dt) { // 低頭狂奔：只能慢慢修正方向；撞到的人、車都飛出去；跑過頭或撞牆就停
  const c = u.chg, r = u.rig, p = P(), t = u.tgt && X.canHurt(u.tgt) ? X.tpos(u.tgt) : null; c.t += dt; c.v = min(12.5, c.v + dt * 7); r.alert = 1;
  if (t && !c.past) { const a = U.angDiff(n.yaw, atan2(t.x - n.x, t.z - n.z)); n.yaw += clamp(a, -0.55 * dt, 0.55 * dt); if ((t.x - n.x) * sin(n.yaw) + (t.z - n.z) * cos(n.yaw) < -2) c.past = true; r.look = { x: t.x, y: t.y + 1, z: t.z }; }
  const F = fwd(n), ox = n.x, oz = n.z; n.x += F.x * c.v * dt; n.z += F.z * c.v * dt; if (X.blockedAt(n, u, n.x, n.z)) { n.x = ox; n.z = oz; c.t = 99; } const hit = W.collide(n, u.rad);
  if (hit && hyp(n.x - ox, n.z - oz) < c.v * dt * 0.4 && c.v > 6) { Sfx.crash(Sfx.vol(n.x, n.z)); dust(n.x + F.x, n.z + F.z, 12, 3); G.shake = max(G.shake, 0.4 * sat(1 - u.dP / 25)); c.t = 99; u.stunT = 0.8; }
  const hx = n.x + F.x * 1.5, hz = n.z + F.z * 1.5, sx = F.z, sz = -F.x;
  area(n, hx, hz, 2.1, (o, d) => { if (c.hit.includes(o)) return; c.hit.push(o); const s = (o.x - n.x) * sx + (o.z - n.z) * sz > 0 ? 1 : -1; X.fling(o, F.x * 0.8 + sx * s * 0.6, F.z * 0.8 + sz * s * 0.6, 9, 5, R(60, 95), n); BS.stats.trample++; if (o.hp <= 0) BS.stats.kills++; }, d => { if (c.hit.includes('player')) return; c.hit.push('player'); const s = (p.x - n.x) * sx + (p.z - n.z) * sz > 0 ? 1 : -1; hitPlayer(n, 26, F.x * 0.7 + sx * s * 0.7, F.z * 0.7 + sz * s * 0.7, 9, '被惡靈戰馬撞飛了！'); BS.stats.trample++; }, (v, d) => { if (d > 1.3 || c.hit.includes(v)) return; c.hit.push(v); const s = (v.x - n.x) * sx + (v.z - n.z) * sz > 0 ? 1 : -1; X.shoveCar(v, F.x * 0.75 + sx * s * 0.6, F.z * 0.75 + sz * s * 0.6, 11, 170); c.v *= 0.3; c.t = max(c.t, 3.9); c.car = v; /* 撞上車：自己也被擋下來，不會穿過去 */ Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - F.x, 1, v.z - F.z, 'spark', 12, 6); G.shake = max(G.shake, v.driver === 'player' ? 1 : 0.4 * sat(1 - u.dP / 25)); if (v.ai && !v.tow) v.ai.stuck = 0; c.v *= 0.75; BS.stats.trample++; });
  if (c.car && !c.car.removed) { const d = X.vehDist(n, c.car); if (d < 1.2) { n.x -= F.x * (1.2 - d); n.z -= F.z * (1.2 - d); } } /* 身體不要卡進車裡 */
  if (c.t > 4.2 || (c.past && c.t > 1)) { u.chg = null; if (r.act && r.act.k === 'charge') r.act = null; u.cd = R(0.4, 1); }
  return c.v;
}
function steedAtk(n, u, dt) {
  const r = u.rig, a = u.atk, A = r.act, p = P(), t = a.t0, o = t && X.canHurt(t) ? X.tpos(t) : null, F = fwd(n); if (!A || A.k !== a.k) { u.atk = null; return 0; }
  r.alert = 1; if (o) { r.look = { x: o.x, y: o.y + 1.1, z: o.z }; if (a.k !== 'kick') face(n, o.x, o.z, dt, A.u < 0.35 ? 1.6 : 0.2); }
  if (a.k === 'rear' && !a.done && A.u > 0.72) { a.done = true; BS.stats.stomp++; const x = n.x + F.x * 1.6, z = n.z + F.z * 1.6; snd('hoof', n, { v: 1, r: 0.6, must: true, far: 50 }); shock(n, x, z, 5, 1, '被戰馬踏地的震波震飛了！'); ghostRing(x, z, 18); }
  else if (a.k === 'kick' && !a.done && A.u > 0.42) { a.done = true; BS.stats.kick++; snd('hoof', n, { v: 1, r: 0.8, far: 40 }); Sfx.swing(); const bx = n.x - F.x * 2.4, bz = n.z - F.z * 2.4; area(n, bx, bz, 2.2, (m, d) => X.fling(m, -F.x, -F.z, 12, 4, R(80, 110), n), d => hitPlayer(n, 30, -F.x, -F.z, 10, '被戰馬的後腳踢飛了！'), (v, d) => { X.shoveCar(v, -F.x, -F.z, 9, 150); Sfx.crash(Sfx.vol(v.x, v.z)); }); }
  else if (a.k === 'snap' && !a.done && A.u > 0.42) { a.done = true; snd('hbite', n, { v: 0.8, r: 0.8, far: 30 }); const hx = n.x + F.x * 2.6, hz = n.z + F.z * 2.6; area(n, hx, hz, 1.5, (m, d) => hurtNpc(n, m, R(35, 50), F.x, F.z), d => hitPlayer(n, 12, F.x, F.z, 0, '被戰馬咬到了！')); }
  else if (a.k === 'scream' && !a.done && A.u > 0.3) { a.done = true; X.scare(n, 40); }
  return 0;
}
function ghostRing(x, z, N) { const V = VF(); if (!V || !V.puff) return; N = Math.round(N * (low() ? 0.5 : 1)); for (let i = 0; i < N; i++) { const q = i / N * 6.283, s = R(3, 6); V.puff('glow', { x: x + cos(q) * 0.6, y: 0.3, z: z + sin(q) * 0.6, vx: cos(q) * s, vy: R(0.4, 1.4), vz: sin(q) * s, life: R(0.6, 1), s0: 0.3, s1: 0.9, a0: 0.8, a1: 0, c0: 0xa8faff, c1: 0x1f7f8f, drag: 2 }); } }

/* ================= 超大觸手殭屍 ================= */
const tipOf = (r, T, o) => { const last = T.ids[T.ids.length - 1], tp = r.def.tips.find(q => q[0] === last); return tp ? r.at(last, tp[1], o) : r.pt(r.def.bones[last], o); };
function titan(n, u, dt) {
  const r = u.rig, st = r.st, p = P(), k = K.titan; let sp = 0; u.cd -= dt; u.roarT = (u.roarT === undefined ? R(3, 6) : u.roarT) - dt; r.alert = 0; r.look = null;
  if ((u.scT = (u.scT || 0) - dt) <= 0) { u.scT = 1.5; X.scare(n, k.scare); }
  X.bossVeh(n, u, dt); tents(n, u, dt); if (u.stunT > 0) { u.stunT -= dt; return 0; } if (u.atk) return titanAtk(n, u, dt);
  const t = target(n, u, dt), eating = u.jobs.some(j => j.ph === 'eat' || j.ph === 'feed'); st.mawGoal = eating ? 1 : 0;
  if (t) {
    const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z), a = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)), f = abs(a); r.alert = 1; r.look = { x: o.x, y: o.y + 1.5, z: o.z };
    if (u.roarT <= 0 && d < 55) { u.roarT = R(16, 26); snd('troar', n, { v: 1.2, must: true, far: 120 }); X.scare(n, 80); X.NOI(n.x, n.z, 80); G.shake = max(G.shake, 0.6 * sat(1 - d / 60)); if (d < 60) tip1('troar', '牠的觸手會把人捲起來吃掉——別站在觸手構得到的地方（大約十公尺）！', 4); return go(n, u, 'roar', 3.6); }
    if (u.cd <= 0 && d < 3.6 && f < 1.4) { u.cd = R(2.5, 4); return go(n, u, 'stomp', 1.6, { side: a > 0 ? 1 : -1 }); }
    if (u.cd <= 0 && d < 5.4 && f < 0.9) { u.cd = R(2, 3.4); return go(n, u, 'swipe', 1.4, { side: a > 0 ? 1 : -1 }); }
    if (d > 5.5) sp = walk(n, u, o.x, o.z, d > 14 ? k.run : 1.3, dt); else face(n, o.x, o.z, dt, k.turn);
  } else sp = idle(n, u, dt, k.walk);
  return sp;
}
function titanAtk(n, u, dt) {
  const r = u.rig, a = u.atk, A = r.act, p = P(), F = fwd(n); if (!A || A.k !== a.k) { u.atk = null; return 0; } r.alert = 1;
  if (a.k === 'stomp' && !a.done && A.u > 0.56) { a.done = true; BS.stats.stomp++; const f = r.feet[(A.side || 1) > 0 ? 0 : 1], x = f ? f.x : n.x, z = f ? f.z : n.z; shock(n, x, z, 6.5, 1.2, '被巨大的腳掌震飛了！'); }
  else if (a.k === 'swipe' && !a.done && A.u > 0.5) { a.done = true; Sfx.swing(); snd('scuff', n, { v: 1, r: 0.4, far: 40 }); const sd = A.side || 1, lx = cos(n.yaw) * sd, lz = -sin(n.yaw) * sd, hx = F.x * 0.7 - lx * 0.8, hz = F.z * 0.7 - lz * 0.8, hl = hyp(hx, hz) || 1, cone = { x: F.x, z: F.z, k: -0.2 };
    area(n, n.x, n.z, 6, (o, d) => X.fling(o, hx / hl, hz / hl, R(8, 11), R(4, 7), R(55, 90), n), d => hitPlayer(n, 22, hx / hl, hz / hl, 9, '被巨大的手掌掃飛了！'), (v, d) => { X.shoveCar(v, hx / hl, hz / hl, 10, 140); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', 10, 5); }, cone); G.shake = max(G.shake, 0.4 * sat(1 - u.dP / 18)); }
  else if (a.k === 'roar' && !a.done && A.u > 0.25) { a.done = true; X.scare(n, 80); }
  return 0;
}
/* 觸手：每 0.3 秒幫閒著的觸手找事做——捲人（送進肚子的嘴裡吃掉）、捲玩家、砸車 */
function tents(n, u, dt) {
  const r = u.rig, st = r.st, p = P(); for (const j of u.jobs.slice()) job(n, u, j, dt);
  if ((u.tjT = (u.tjT || 0) - dt) > 0 || u.stunT > 0 || (u.atk && u.atk.k === 'stagger')) return; u.tjT = R(0.25, 0.4);
  const free = st.tent.filter(T => !T.job && !(T.cd > G.t) && T.hp > 0.05 && T.limp < 0.3); if (!free.length) return;
  const busy = o => u.jobs.some(j => j.o === o || j.v === o), C = [];
  X.near(n.x, n.z, 13, (o, d) => { if (o.und || !X.canHurt(o) || busy(o) || o.undHeld > G.t) return; C.push({ k: 'grab', o, x: o.x, y: o.y + 1, z: o.z, s: d }); });
  if (X.canHurt('player') && !p.veh && !p.room && !UD.hold && !busy('player') && !(u.pgT > G.t) && !UD.nearReal(p.x, p.z, X.SAFE.big)) { const d = hyp(p.x - n.x, p.z - n.z); if (d < 12.5) C.push({ k: 'grab', o: 'player', x: p.x, y: p.y + 1, z: p.z, s: d * 0.8 }); }
  for (const v of G.vehicles) { if (v.removed || v.spec.boat || (v.y || 0) > 2.5 || (v.spec.heli && v.y > 1.5) || busy(v) || v.dead) continue; const d = X.vehDist(n, v); if (d < 11.5 && (v.driver === 'player' || Math.abs(v.speed || 0) > 0.5 || Math.random() < 0.15)) C.push({ k: 'lash', v, x: v.x, y: 0.8, z: v.z, s: d * (v.driver === 'player' ? 0.7 : 1.3) }); }
  C.sort((a, b) => a.s - b.s);
  for (const c of C) { if (!free.length) break; let best = -1, bd = 1e9; free.forEach((T, i) => { const rt = r.p[T.ids[0] * 3], ry = r.p[T.ids[0] * 3 + 1], rz = r.p[T.ids[0] * 3 + 2], dd = hyp(c.x - rt, c.y - ry, c.z - rz), len = T.L.reduce((a, b) => a + b, 0) * r.s; if (dd < len * 0.93 && dd < bd) { bd = dd; best = i; } }); if (best < 0) continue; const T = free.splice(best, 1)[0]; const j = { k: c.k, T, o: c.o, v: c.v, ph: c.k === 'lash' ? 'raise' : 'reach', t: 0 }; T.job = j; u.jobs.push(j); if (c.k === 'grab') { BS.stats.grabs++; snd('slurp', n, { v: 0.7, far: 40 }); } }
}
function endJob(n, u, j, cd) { const T = j.T; T.job = null; T.goal = null; T.w = 0; T.stiff = 0; T.cd = G.t + (cd === undefined ? R(1.5, 3) : cd); const i = u.jobs.indexOf(j); if (i >= 0) u.jobs.splice(i, 1); if (j.o && j.o !== 'player' && j.held) { j.o.undHeld = 0; if (j.o.hp > 0) { j.o.air = true; j.o.vx = R(-1, 1); j.o.vz = R(-1, 1); j.o.vy = 1; } } if (j.o === 'player' && UD.hold && UD.hold.n === n) UD.hold = null; if (j.o === 'player') BS.held = null; }
function dropJobs(n, u) { for (const j of u.jobs.slice()) { if (j.o === 'player' && UD.hold && UD.hold.n === n && P() && !P().dead) { G.throwPlayer(R(-1, 1), R(-1, 1), 3); } endJob(n, u, j, R(2, 4)); } }
function job(n, u, j, dt) {
  const r = u.rig, T = j.T, p = P(), tp = tipOf(r, T, {}); j.t += dt;
  if (T.hp <= 0.05 || T.limp > 0.5) return endJob(n, u, j, 6);
  if (j.k === 'lash') { const v = j.v; if (!v || v.removed || v.dead && j.ph !== 'back') return endJob(n, u, j);
    if (j.ph === 'raise') { T.goal = { x: v.x + (v.x - n.x) * 0.1, y: 6.5, z: v.z + (v.z - n.z) * 0.1 }; T.w = 1; T.stiff = 0.4; if (j.t > 0.7) { j.ph = 'slam'; j.t = 0; } }
    else if (j.ph === 'slam') { T.goal = { x: v.x, y: 0.4, z: v.z }; T.w = 1; T.stiff = 1; const d = hyp(tp.x - v.x, tp.y - 1, tp.z - v.z); if (d < 2 || j.t > 0.6) { j.ph = 'back'; j.t = 0; if (d < 3.2) { const dl = hyp(v.x - n.x, v.z - n.z) || 1; E.damageVeh(v, v.driver === 'player' ? 70 : 120, false); X.shoveCar(v, (v.x - n.x) / dl, (v.z - n.z) / dl, 4, 40); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(tp.x, 1, tp.z, 'spark', 14, 6); dust(v.x, v.z, 8, 3); G.shake = max(G.shake, v.driver === 'player' ? 1 : 0.5 * sat(1 - u.dP / 25)); BS.stats.lash++; if (v.driver === 'player') say('觸手砸在車上！', 1.6); if (v.ai && !v.tow) v.ai.stuck = 0; } } }
    else { T.goal = null; if (j.t > 0.5) endJob(n, u, j); } return; }
  // 捲人：伸過去 → 捲住舉起來 → 送到肚子的嘴 → 吃掉
  const isP = j.o === 'player', o = isP ? p : j.o, mouth = r.mouth('spine1', {}), F = fwd(n);
  if (!isP && (!o || o.removed || (o.hp <= 0 && !j.held) || o.indoor)) return endJob(n, u, j);
  if (isP && (p.dead || p.veh || p.room || (j.held && (!UD.hold || UD.hold.n !== n)))) { if (j.held && !p.dead && !p.veh) { G.throwPlayer(sin(n.yaw + R(-1, 1)), cos(n.yaw + R(-1, 1)), 3); say('掙脫了！快離開觸手構得到的地方！', 2.2); } u.pgT = G.t + 7; return endJob(n, u, j, 2.5); }
  if (j.ph === 'reach') { if (j.px !== undefined && dt > 0) { const k = min(1, dt * 6); j.vx = U.lerp(j.vx || 0, (o.x - j.px) / dt, k); j.vz = U.lerp(j.vz || 0, (o.z - j.pz) / dt, k); } j.px = o.x; j.pz = o.z; const ld = 0.45; /* 往人跑的方向多伸一點，逃跑的人也抓得到 */ T.goal = { x: o.x + U.clamp(j.vx || 0, -7, 7) * ld, y: o.y + 0.9, z: o.z + U.clamp(j.vz || 0, -7, 7) * ld }; T.w = 1; T.stiff = 0.7; const d = hyp(tp.x - o.x, tp.y - o.y - 0.9, tp.z - o.z);
    if (d < 1.5) { j.held = true; j.ph = 'lift'; j.t = 0; snd('slurp', n, { v: 0.9, far: 40 }); if (isP) { UD.hold = { n, k: 0, t: G.t, beast: true }; X.camSide(n); say(X.heldT(), 2); BS.held = j; BS.stats.pgrab++; } else { X.flee(o, n); } }
    else if (j.t > 2.8 || hyp(o.x - n.x, o.z - n.z) > 14) return endJob(n, u, j, 1); return; }
  if (!isP) { o.undHeld = G.t + 0.4; o.undBy = n; }
  if (j.ph === 'lift') { const sx = T.nm && T.nm[1] === 'R' ? -1 : 1; T.goal = { x: n.x + F.x * 3 + cos(n.yaw) * sx * 3, y: 6.5, z: n.z + F.z * 3 - sin(n.yaw) * sx * 3 }; T.w = 1; T.stiff = 0.5; if (isP) { const dps = 3; if ((j.sq = (j.sq || 0) - dt) <= 0) { j.sq = 0.5; G.hurtPlayer(dps * 0.5, n); } } if (j.t > (isP ? 3.4 : 1.2)) { j.ph = 'feed'; j.t = 0; } }
  else if (j.ph === 'feed') { T.goal = { x: mouth.x + F.x * 1.4, y: mouth.y, z: mouth.z + F.z * 1.4 }; T.w = 1; T.stiff = 0.7; const d = hyp(tp.x - mouth.x - F.x * 1.4, tp.y - mouth.y, tp.z - mouth.z - F.z * 1.4); if (d < 1.5 || j.t > 2.6) { j.ph = 'eat'; j.t = 0; snd('broar', n, { v: 0.7, r: 0.6, far: 50 }); } }
  else if (j.ph === 'eat') { T.goal = { x: mouth.x + F.x * 0.5, y: mouth.y, z: mouth.z + F.z * 0.5 }; T.w = 1; T.stiff = 1;
    if (j.t > 0.55 && !j.bit) { j.bit = true; const V = VF(); snd('chew', n, { v: 1, r: 0.6, far: 40 }); snd('hbite', n, { v: 1, r: 0.6, far: 40 }); if (V && V.puff && u.dP < 70) for (let i = 0; i < (low() ? 8 : 18); i++) V.puff(i % 3 ? 'blood' : 'mist', { x: mouth.x + F.x * 0.6, y: mouth.y, z: mouth.z + F.z * 0.6, vx: F.x * R(0.5, 2.5) + R(-1.5, 1.5), vy: R(-0.5, 2), vz: F.z * R(0.5, 2.5) + R(-1.5, 1.5), life: R(0.5, 1), s0: 0.08, s1: 0.35, a0: 0.9, a1: 0, c0: 0x8a1210, c1: 0x4a0808 }); if (V && V.decal) V.decal('pool', n.x + F.x * 1.2, 0, n.z + F.z * 1.2, { size: 0.3, grow: 1.4, gt: 5, life: 60 });
      if (isP) { G.hurtPlayer(36, n); UD.hold = null; if (!p.dead) { G.throwPlayer(F.x * 0.6 + R(-0.5, 0.5), F.z * 0.6 + R(-0.5, 0.5), 8); say('被咬了一大口，甩了出去！', 2.2); } u.pgT = G.t + 9; return endJob(n, u, j, 3); }
      else { o.noDrop = true; E.hurtNPC(o, 9999, n, 'melee', F.x, F.z); o.undHeld = 0; j.eaten = G.t; BS.stats.eaten++; } }
    if (j.eaten && G.t - j.eaten > 0.75) { if (!o.removed) { if (o.h && o.h.g) o.h.g.scale.setScalar(1); E.removeNPC(o); } return endJob(n, u, j, R(2.5, 4)); } }
}
/* 觸手被打：那條觸手掛彩，打夠了就軟掉一陣子（捲著的東西會掉下來） */
function tentHurt(n, u, dmg, hx, hy, hz) {
  const st = u.rig.st; let best = null, bd = 1e9; for (const T of st.tent || []) for (const i of T.ids) { const d = (u.rig.p[i * 3] - hx) ** 2 + (u.rig.p[i * 3 + 1] - hy) ** 2 + (u.rig.p[i * 3 + 2] - hz) ** 2; if (d < bd) { bd = d; best = T; } } if (!best) return;
  best.hp = (best.hp === undefined ? 1 : best.hp) - dmg / 420; if (best.job && dmg > 30) { const j = best.job; if (j.o === 'player' && UD.hold && UD.hold.n === n && Math.random() < 0.5) { /* 打中捲著自己的觸手：有機會鬆開 */ UD.hold.k += 0.35; } }
  if (best.hp <= 0.05 && !best.sev) { best.sev = true; best.limp = 1; best.regrow = G.t + 22; BS.stats.sev++; if (best.job) endJob(n, u, best.job, 8); snd('burst', n, { v: 0.8, r: 0.7, far: 50 }); X.bleed(n, hx, hy, hz, 0, 0, 90, true); tip1('tsev', '打爛了一條觸手！牠會軟掉一陣子', 2.5); }
}
/* 被觸手捲住的玩家、路人：每格跟著觸手尖端（在 E.update 之後，畫面才不會慢一格） */
function heldTick() {
  const p = P(); for (const n of UD.list) { const u = n.und; if (!u.beast || !u.jobs || !u.jobs.length || n.hp <= 0) continue; const r = u.rig;
    for (const j of u.jobs) { if (!j.held || j.k !== 'grab') continue; const tp = tipOf(r, j.T, {}), isP = j.o === 'player';
      if (isP) { if (!UD.hold || UD.hold.n !== n || p.dead || p.veh) continue; const y = Math.max(X.surf(tp.x, tp.z), tp.y - 1.15); p.x = tp.x; p.z = tp.z; p.y = y; p.vy = 0; p.vx = p.vz = 0; UD.hold.px = p.x; UD.hold.pz = p.z; if (p.h && p.h.g) { p.h.g.position.set(p.x, p.y, p.z); if (p.y - X.surf(p.x, p.z) > 0.35) X.liftPose(p); } }
      else { const o = j.o; if (!o || o.removed) continue; let x = tp.x, y = tp.y - 1.0, z = tp.z; if (j.ph === 'eat') { const m = r.mouth('spine1', {}), k = sat(j.t / 0.5); x = U.lerp(x, m.x, k); y = U.lerp(y, m.y - 0.9, k); z = U.lerp(z, m.z, k); } o.x = x; o.z = z; o.y = Math.max(X.surf(x, z), y); o.air = false; o.vx = o.vz = o.vy = 0; if (o.h && o.h.g) { o.h.g.position.set(o.x, o.y, o.z); if (!j.eaten && o.y - X.surf(x, z) > 0.35) X.liftPose(o); if (j.eaten) { const q = sat((G.t - j.eaten) / 0.7), F2 = fwd(n), mm = r.mouth('spine1', {}); o.x = U.lerp(o.x, mm.x - F2.x * 0.9, q); o.z = U.lerp(o.z, mm.z - F2.z * 0.9, q); o.y = U.lerp(o.y, mm.y - 0.7, q); o.h.g.position.set(o.x, o.y, o.z); o.h.g.scale.setScalar(1 - q * 0.65); o.h.g.visible = q < 1; } } } } } /* 吃掉：慢慢被吸進肚子上的嘴裡，不是一下就不見 */
}

/* ================= 樓梯怪 ================= */
function stair(n, u, dt) {
  const r = u.rig, st = r.st, p = P(), k = K.stair, s = u.site; let sp = 0; r.alert = 0; r.look = null;
  if (u.hide) { n.x = s.x; n.z = s.z; n.yaw = s.yaw; if ((u.trT = (u.trT || 0) - dt) <= 0) { u.trT = 0.2; const who = trigger(n, u); if (who) wake(n, u, who); } return 0; }
  disguise(n, st.wake); u.cd -= dt;
  if (st.goal === 0) { if (st.wake <= 0.001) { u.hide = true; u.st = 'mimic'; disguise(n, 0); BS.stats.sleep++; n.x = s.x; n.z = s.z; n.yaw = s.yaw; u.calm = G.t + 40; solid(n, true); } return 0; } // 縮回去當樓梯
  if (u.amb) { const m = u.amb; if (m.removed || m.hp <= 0 || !X.canHurt(m) && !(m.undHeld > G.t)) u.amb = null; else { const F = fwd(n), k = sat(st.wake * 3); m.undHeld = G.t + 0.5; m.undBy = n; const hx = n.x + F.x * 1.45, hz = n.z + F.z * 1.45; m.x = U.lerp(m.x, hx, k * 0.25); m.z = U.lerp(m.z, hz, k * 0.25); if (st.wake >= 0.92) { u.amb = null; u.eatO = m; m.undHeld = G.t + 3; snd('sshriek', n, { v: 0.8, r: 1.2, far: 40 }); u.cd = R(2, 3); return go(n, u, 'eat', 2.5, { tgt: m }); } } } // 踩上來的路人：第一階咬住腳，變身完就吃掉
  if (st.wake < 0.92) { r.look = u.wakeBy ? lookAt(u.wakeBy) : null; if (st.wake > 0.55 && !u.shr) { u.shr = true; snd('sshriek', n, { v: 1, must: true, far: 60 }); X.scare(n, k.scare + 6); } return 0; } // 變身中：站在原地
  if (X.blockedAt(n, u, n.x, n.z)) u.home = true;
  if (u.atk) return stairAtk(n, u, dt); if (u.stunT > 0) { u.stunT -= dt; return 0; }
  const t = target(n, u, dt);
  if (t && !u.home) {
    const o = X.tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? X.vehDist(n, veh) : hyp(o.x - n.x, o.z - n.z), a = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)), f = abs(a); r.alert = 1; r.look = { x: o.x, y: o.y + 1.2, z: o.z };
    if (hyp(n.x - s.x, n.z - s.z) > 55 || (t !== 'player' && (u.full > G.t || hyp(p.x - n.x, p.z - n.z) > 70))) u.home = true; // 不會離家太遠；吃飽了、玩家走遠了就回去
    const civ = t !== 'player' && o.type === 'civ'; if (civ && (u.cd > 0 || f >= 0.6 || d >= 2.6)) { if (d > 2.0) sp = walk(n, u, o.x, o.z, d > 4 ? k.run : near(u, 2.5), dt); else face(n, o.x, o.z, dt, 3); return sp; } // 路人：追上去抓來吃，不刺
    if (u.cd <= 0 && civ && f < 0.6 && d < 2.6 && !o.mission) { u.cd = R(2, 3); u.eatO = o; o.undHeld = G.t + 3; o.undBy = n; X.flee(o, n); snd('sshriek', n, { v: 0.8, r: 1.2, far: 40 }); return go(n, u, 'eat', 2.5, { tgt: o }); }
    if (u.cd <= 0 && f < 0.55 && d < 2.3) { u.cd = R(1, 1.8); return go(n, u, 'bite', 0.9); }
    if (u.cd <= 0 && f < 1.1 && d < 3.6) { u.cd = R(0.9, 1.6); return go(n, u, 'stab', 1.1, { side: a > 0 ? 1 : -1, tgt: { x: o.x, y: o.y + (veh ? 0.8 : 0.9), z: o.z } }); }
    if (d > 2.2) sp = walk(n, u, o.x, o.z, d > 5 ? k.run : near(u, 2.5), dt); else face(n, o.x, o.z, dt, 3);
  } else {
    if (!u.home && (u.lostT || 0) > 12) u.home = true; if (!u.home) return idle(n, u, dt, k.walk * 0.6);
    const d = hyp(s.x - n.x, s.z - n.z); if (d > 0.35) { sp = walk(n, u, s.x, s.z, d > 4 ? 3.5 : 1.2, dt); if (d < 1.2) { n.x = U.lerp(n.x, s.x, min(1, dt * 3)); n.z = U.lerp(n.z, s.z, min(1, dt * 3)); } } else { n.x = s.x; n.z = s.z; const a = U.angDiff(n.yaw, s.yaw); n.yaw += clamp(a, -1.5 * dt, 1.5 * dt); if (abs(a) < 0.02) { n.yaw = s.yaw; st.goal = 0; u.home = false; u.shr = false; u.woke = false; snd('crack', n, { v: 0.7, r: 0.8, far: 30 }); } }
  }
  return sp;
}
const lookAt = o => { const q = X.tpos(o); return q ? { x: q.x, y: q.y + 1.2, z: q.z } : null; };
function trigger(n, u) { // 誰走近了：玩家（走路 3.4 公尺、開車 5 公尺）、路人、警察、幫派（3 公尺）；真人 NPC、任務人物不算
  const p = P(); if (X.canHurt('player') && !p.room && abs(p.y - n.y) < 2.5) { const d = hyp(p.x - n.x, p.z - n.z); if (d < (p.veh ? 5 : 3.4)) return 'player'; }
  let who = null; if (G.t > (u.calm || 0) && hyp(p.x - n.x, p.z - n.z) < 70) X.near(n.x, n.z, 2.6, o => { if (!who && !o.und && X.canHurt(o)) who = o; }); if (who) return who; // 路人：玩家在附近才會（才看得到），剛縮回去的四十秒內不理路人
  for (const v of G.vehicles) { if (v.removed || v.spec.boat || (v.y || 0) > 2) continue; if (X.vehDist(n, v) < 1.4) { v.speed *= -0.2; E.damageVeh(v, 40, false); Sfx.crash(Sfx.vol(n.x, n.z)); return v.driver === 'player' ? 'player' : 'car'; } }
  return null;
}
/* 裝成樓梯的時候是實心的：路人、車子、玩家都會被擋住（醒來就拿掉） */
function solid(n, on) { const u = n.und; unsolid(u); if (!on) return; const c = cos(n.yaw), s = sin(n.yaw); for (const lz of [-1.25, -0.5, 0.25, 0.85]) { const x = n.x + s * lz, z = n.z + c * lz, h = 0.5 + 0.12 * (abs(c) + abs(s)); (u.cols || (u.cols = [])).push(W.addCollider(x - h, z - h, x + h, z + h, 1.3 - max(0, lz + 0.2) * 0.6, false, u)); } }
/* 拿掉自己登記的碰撞盒：只動自己那幾格（W.removeColliders 會掃整張表，太慢） */
function unsolid(u) { if (!u.cols || !u.cols.length) return; const C = W.CELL || 32, gk = (i, j) => (i + 2048) * 4096 + (j + 2048); let miss = false; for (const c of u.cols) { const k = W.colliders.indexOf(c); if (k >= 0) W.colliders.splice(k, 1); for (let i = Math.floor(c.x0 / C); i <= Math.floor(c.x1 / C); i++) for (let j = Math.floor(c.z0 / C); j <= Math.floor(c.z1 / C); j++) { const a = W.grid.get(gk(i, j)), m = a ? a.indexOf(c) : -1; if (m >= 0) a.splice(m, 1); else miss = true; } } u.cols.length = 0; if (miss) W.removeColliders(u); }
function wake(n, u, by) {
  if (!u.hide && u.rig.st.goal === 1) return; const r = u.rig; if (u.hide) solid(n, false); u.hide = false; u.st = 'hunt'; r.st.goal = 1; u.woke = true; u.home = false; u.lostT = 0; u.wakeBy = by && by !== 'car' ? by : null; u.cd = R(0.6, 1.2); BS.stats.wake++;
  snd('crack', n, { v: 1, must: true, far: 50 }); if (u.wakeBy && u.wakeBy !== 'player') { u.tgt = u.wakeBy; const m = u.wakeBy; if (hyp(m.x - n.x, m.z - n.z) < 3.4 && m.type === 'civ' && !m.mission) { u.amb = m; m.undHeld = G.t + 0.5; m.undBy = n; } else X.flee(m, n); }
  const V = VF(); if (V && V.puff && u.dP < 60) for (let i = 0; i < (low() ? 8 : 18); i++) { const q = R(-1.2, 1.4), sx = R(-0.65, 0.65), c = cos(n.yaw), s = sin(n.yaw); V.puff('dust', { x: n.x + c * sx + s * q, y: R(0.2, 1.2), z: n.z - s * sx + c * q, vx: R(-0.4, 0.4), vy: R(-0.5, 0.6), vz: R(-0.4, 0.4), life: R(0.8, 1.6), s0: 0.15, s1: 0.6, a0: 0.5, a1: 0, c0: 0xbcb8ae, c1: 0x8a867c }); }
  const p = P(), d = hyp(p.x - n.x, p.z - n.z); if (d < 45) { G.shake = max(G.shake, 0.25 * sat(1 - d / 20)); tip1('swake', '那座樓梯……在動！是樓梯怪！', 3); }
}
function stairAtk(n, u, dt) {
  const r = u.rig, a = u.atk, A = r.act, p = P(), F = fwd(n); if (!A || A.k !== a.k) { if (a.k === 'eat' && u.eatO) { u.eatO.undHeld = 0; if (u.eatO.h && u.eatO.h.g) { u.eatO.h.g.scale.setScalar(1); u.eatO.h.g.visible = true; } if (u.eatO.hp <= 0 && !u.eatO.removed) E.removeNPC(u.eatO); u.eatO = null; } u.atk = null; return 0; } r.alert = 1;
  const t = a.t0, o = t && t !== 'car' && X.canHurt(t) ? X.tpos(t) : null; if (o && a.k !== 'eat') { r.look = { x: o.x, y: o.y + 1, z: o.z }; if (A.u < 0.35) face(n, o.x, o.z, dt, 2.5); if (a.k === 'stab' && A.tgt && A.u < 0.4) { A.tgt.x = o.x; A.tgt.y = o.y + 0.9; A.tgt.z = o.z; } }
  if (a.k === 'stab' && !a.done && A.u > 0.46) { a.done = true; Sfx.swing(); const sd = A.side || 1, i = sd > 0 ? 0 : 1, am = r.st.arms[i], hl = r.def.tips.find(q => q[0] === am.ha), cl = hl ? r.at(am.ha, hl[1], {}) : r.pt(r.def.bones[am.ha], {}); area(n, cl.x, cl.z, 1.5, (m, d) => hurtNpc(n, m, R(40, 60), F.x, F.z), d => hitPlayer(n, 14, F.x, F.z, 0, '被扶手的尖爪刺到了！'), (v, d) => { if (d < 1) { E.damageVeh(v, 35, false); Sfx.crash(0.4); } }); FX.part(cl.x, cl.y, cl.z, 'spark', 3, 2); }
  else if (a.k === 'bite' && !a.done && A.u > 0.48) { a.done = true; snd('hbite', n, { v: 0.9, r: 0.9, far: 30 }); const hx = n.x + F.x * 1.6, hz = n.z + F.z * 1.6; area(n, hx, hz, 1.4, (m, d) => hurtNpc(n, m, R(45, 65), F.x, F.z), d => hitPlayer(n, 16, F.x, F.z, 0, '被樓梯怪咬到了！')); }
  else if (a.k === 'eat') { const m = u.eatO; if (!m || m.removed) { u.atk = null; r.act = null; return 0; } m.undHeld = G.t + 0.4; m.undBy = n; const mo = r.mouth('head', {}), k = sat(A.u / 0.25); m.x = U.lerp(m.x, mo.x + F.x * 0.3, k); m.z = U.lerp(m.z, mo.z + F.z * 0.3, k); m.y = max(X.surf(m.x, m.z), U.lerp(m.y, mo.y - 0.5, k)); if (m.h && m.h.g) m.h.g.position.set(m.x, m.y, m.z);
    if ((u.chT = (u.chT || 0) - dt) <= 0) { u.chT = 0.35; snd('chew', n, { v: 0.7, far: 25 }); const V = VF(); if (V && V.puff && u.dP < 40) V.puff('blood', { x: mo.x, y: mo.y, z: mo.z, vx: R(-1, 1) + F.x, vy: R(0.5, 2), vz: R(-1, 1) + F.z, life: 0.7, s0: 0.025, s1: 0.06, a0: 0.95, a1: 0.85, c0: 0x6a0508, c1: 0x3a0204, grav: 9.5, drag: 0.4, ground: true, unlit: true }); }
    if (!a.done && A.u > 0.42) { a.done = true; m.noDrop = true; E.hurtNPC(m, 9999, n, 'melee', -F.x * 0.3, -F.z * 0.3); /* 往嘴的方向倒下（不會先飛出去再被拖回來） */ m.undHeld = 0; BS.stats.eaten++; u.full = G.t + 50; a.eatenT = G.t; const V = VF(); if (V && V.decal) V.decal('pool', mo.x, 0, mo.z, { size: 0.2, grow: 1, gt: 4, life: 60 }); }
    if (a.eatenT && !m.removed) { const q = sat((G.t - a.eatenT) / 1.3), tx = mo.x - F.x * 0.7, tz = mo.z - F.z * 0.7, kk = 1 - Math.pow(1 - 0.06, dt * 60); m.x = U.lerp(m.x, tx, kk); m.z = U.lerp(m.z, tz, kk); m.y = X.surf(m.x, m.z); if (m.h && m.h.g) { m.h.g.position.set(m.x, m.y, m.z); m.h.g.scale.setScalar(1 - q * q * 0.75); m.h.g.visible = q < 1; } if (q >= 1) { if (m.h && m.h.g) { m.h.g.scale.setScalar(1); } E.removeNPC(m); u.eatO = null; } } } // 吃掉：屍體被拖進嘴裡、捲進樓梯底下（越拖越小、被樓梯擋住），不會沉進地面留一隻手在外面
  return 0;
}

/* ================= 每一隻的腦（undead.js 的 step 呼叫） ================= */
const AI = { hound, steed, titan, stair };
BS.ai = function (n, u, dt) { const f = AI[u.id]; const sp = f ? f(n, u, dt) : 0; fx(n, u, dt); return sp || 0; };
BS.T = { K, NAME, FILLK, LOOK, SMELL, NEAR, PM, AI };
/* 身上的效果：戰馬的鬼火、三頭犬嘴邊的煙和火星、巨怪肚子的嘴、樓梯怪醒來時掉下來的灰 */
function fx(n, u, dt) {
  const r = u.rig, st = r.st, V = VF(); if (u.id === 'titan') { st.mawX = (st.mawX || 0) + ((st.mawGoal ? 1 : 0) - (st.mawX || 0)) * min(1, dt * 3); for (const T of st.tent) if (T.sev && G.t > T.regrow) { T.sev = false; T.hp = 1; T.limp = 0; } }
  if (HK[u.id]) { if (HK[u.id].fx && u.dP < 90 && u.see && V && V.puff) HK[u.id].fx(n, u, dt, low() ? 0.45 : 1, V); return; }
  if (!V || !V.puff || u.dP > 60 || !u.see || u.hide) return; const q = low() ? 0.45 : 1;
  if (u.id === 'steed') { if (Math.random() < 14 * dt * q) { const b = pick(['neck1', 'neck2', 'neck0', 'tail1', 'tail2', 'tail3']), w = r.pt(b, {}); V.puff('glow', { x: w.x + R(-0.12, 0.12), y: w.y + R(0, 0.15), z: w.z + R(-0.12, 0.12), vx: R(-0.3, 0.3), vy: R(0.6, 1.4), vz: R(-0.3, 0.3), life: R(0.4, 0.8), s0: 0.16, s1: 0.05, a0: 0.75, a1: 0, c0: 0xb4fbff, c1: 0x2a8f9f }); }
    if (Math.random() < 6 * dt * q) { const w = r.at('spine1', [0.42, 1.8, -0.12], {}); V.puff('glow', { x: w.x, y: w.y, z: w.z, vx: R(0, 0.6) * cos(n.yaw), vy: R(0.5, 1.2), vz: -R(0, 0.6) * sin(n.yaw), life: R(0.5, 0.9), s0: 0.2, s1: 0.06, a0: 0.8, a1: 0, c0: 0xc8fdff, c1: 0x2a8f9f }); }
    for (const f of r.landed) if (u.spd > 4 || u.chg) { V.puff('glow', { x: f.x, y: 0.15, z: f.z, vx: R(-0.4, 0.4), vy: R(0.3, 0.8), vz: R(-0.4, 0.4), life: 0.6, s0: 0.25, s1: 0.06, a0: 0.7, a1: 0, c0: 0xa8faff, c1: 0x1f7f8f }); if (Math.random() < 0.5) V.puff('dust', { x: f.x, y: 0.1, z: f.z, vx: R(-0.6, 0.6), vy: R(0.1, 0.4), vz: R(-0.6, 0.6), life: 0.6, s0: 0.2, s1: 0.6, a0: 0.25, a1: 0, c0: 0x8a8378, c1: 0x6a645c }); } }
  else if (u.id === 'hound') { if (Math.random() < 5 * dt * q) { const h = pick(['headC', 'headL', 'headR']), m = r.mouth(h, {}); V.puff(Math.random() < 0.5 ? 'smoke' : 'ember', { x: m.x, y: m.y, z: m.z, vx: R(-0.2, 0.2), vy: R(0.3, 0.8), vz: R(-0.2, 0.2), life: R(0.6, 1.1), s0: 0.06, s1: 0.25, a0: 0.4, a1: 0, c0: 0x4a4440, c1: 0x1a1816 }); } if (!(r.st.fire > 0.15)) u.fireS = false; }
  else if (u.id === 'stair' && st.wake > 0.02 && st.wake < 0.9 && Math.random() < 20 * dt * q) { const c = cos(n.yaw), s = sin(n.yaw), a = R(-1.4, 1.0), b = R(-0.6, 0.6); V.puff('dust', { x: n.x + c * b + s * a, y: R(0.3, 1.3) + st.h, z: n.z - s * b + c * a, vx: R(-0.2, 0.2), vy: R(-1.2, -0.4), vz: R(-0.2, 0.2), life: R(0.6, 1.1), s0: 0.05, s1: 0.25, a0: 0.6, a1: 0, c0: 0xbcb8ae, c1: 0x8a867c }); }
}
/* 腳步、喘氣、低吼（undead.js 的 snds 換成這個） */
BS.snd = function (n, u, dt, d) {
  const r = u.rig, s = r.stepped, H = HK[u.id]; if (s) { r.stepped = 0; const q = Sfx.vol(n.x, n.z);
    if (H) { if (H.step) H.step(n, u, s, d, q); }
    else if (u.id === 'titan') { if (q > 0.02) { Sfx.tone(40, 0.3, 0.7 * q, 'sine', 22); Sfx.noise(0.16, 0.35 * q, 200); } if (d < 45) G.shake = max(G.shake, 0.35 * sat(1 - d / 45)); if (d < 50) { const f = r.feet[s - 1]; if (f) dust(f.x, f.z, 6, 2.5); } }
    else if (u.id === 'steed') { if (d < 45) snd('hoof', n, { v: u.chg ? 0.9 : 0.5, r: R(0.9, 1.1), far: 45 }); }
    else if (u.id === 'hound') { if (d < 30 && q > 0.02) Sfx.noise(0.06, 0.12 * q, 300); }
    else if (u.id === 'stair') { if (d < 25) snd('bone', n, { v: 0.35, r: 1.6, far: 20 }); } }
  if (u.hide) return; if ((u.groanT -= dt) <= 0) { const al = !!u.tgt; u.groanT = R(al ? 3 : 5, al ? 7 : 11);
    if (H) { const g = H.s.groan; if (g && g.length) { const c = pick(g); snd(c[0], n, { v: (c[2] || 0.7) * (al ? 1 : 0.7), r: c[1] || 1, far: H.small ? 34 : 70 }); } }
    else if (u.id === 'hound') snd('hgrowl', n, { v: al ? 0.7 : 0.45, far: 40 }); else if (u.id === 'steed') snd(Math.random() < 0.3 ? 'neigh' : 'bbreath', n, { v: 0.55, r: 1.25, far: 40 }); else if (u.id === 'titan') snd(Math.random() < 0.5 ? 'bbreath' : 'rattle', n, { v: 0.8, r: 0.5, far: 70 }); else snd('rattle', n, { v: 0.5, r: 1.3, far: 30 }); }
};

/* ================= 樓梯怪的位置：靠牆、旁邊是人行道（不在車道、水裡、別的東西上面），彼此隔開 ================= */
/* 晚上十倍（使用者要的）：再多一批「只有晚上才有」的位置，隔 24 公尺以上，同時最多電腦 20、省電 10、手機 5；白天維持原本的 2 座（手機 1 座），不然到處都是樓梯 */
const SITE = { gap: 105, gapN: 24, maxM: () => X.dark() ? (phone() ? 5 : low() ? 10 : 20) : phone() ? 1 : 2, near: 85, far: 125, back: ST_BACK() };
function ST_BACK() { return 1.58 + 0.04; }
function siteOk(x, z, yaw) { // 這個位置放得下一座樓梯：平的人行道、不在車道或水裡、不壓到東西、離真人 NPC 和夜市遠
  const c = cos(yaw), s = sin(yaw), at = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz], g0 = W.groundY(x, z); if (g0 > 0.35 || g0 < -0.2) return false;
  for (const lz of [-1.35, -0.6, 0.2, 0.9, 1.7, 2.4]) for (const lx of [-0.8, 0, 0.8]) { const [px, pz] = at(lx, lz); if (W.onRoad(px, pz) || W.waterBlock(px, pz, 0.3) || UD.roomAt(px, pz) || abs(W.groundY(px, pz) - g0) > 0.06) return false; if (W.blocked(px, pz, lz < -1 ? 0.08 : 0.28)) return false; }
  for (const lz of [-2.3, -3.6]) for (const lx of [-1.6, 0, 1.6]) { const [px, pz] = at(lx, lz); if (UD.roomAt(px, pz)) return false; } // 牆後面是店面（玻璃門、櫥窗）就不放：樓梯不會擋在店門口
  if (UD.nearReal(x, z, 50)) return false; if (W.inMarket && W.inMarket(x, z)) return false; return true;
}
const genQ = [], genSeen = new Set(); let genNow = null, genI = 0; const SG = new Map(), sgk = (x, z) => Math.floor(x / SITE.gap) + ',' + Math.floor(z / SITE.gap);
/* 先只用幾何挑「候選位置」（很便宜，一格看 1500 棟）：每棟抽籤、取最長那面牆、彼此隔 105 公尺。真的能不能放（人行道、不擋東西）等玩家走近才檢查。
   地圖是分區載入的（region.js）：開始時看已經載入的房子，之後每載入一塊就排進 genQ；看過的不再看，選好的位置走遠再回來還在原地 */
W.onRegion.push(C => { if (!BS.sites) return; genQ.push(C.blds.slice().sort((a, b) => a.i - b.i)); BS.sitesDone = false; });
function genSites(budget) {
  if (!BS.sites) { BS.sites = []; genQ.push(W.blds.slice().sort((a, b) => a.i - b.i)); } const S = BS.sites; let k = 0;
  while (k < budget) { if (!genNow) { genNow = genQ.shift() || null; genI = 0; if (!genNow) break; } if (genI >= genNow.length) { genNow = null; continue; } const b = genNow[genI++]; k++; if (genSeen.has(b.i)) continue; genSeen.add(b.i); const h = ((b.i + 1) * 2654435761 >>> 0) / 4294967296; if (h > 0.22 || !b.p || b.p.length < 6) continue;
    const p = b.p, E2 = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, l = hyp(p[j] - p[i], p[j + 1] - p[i + 1]); if (l >= 3.6) E2.push({ i, l }); } if (!E2.length) continue; E2.sort((a, b) => b.l - a.l);
    const c = E2[0], j = (c.i + 2) % p.length, mx = (p[c.i] + p[j]) / 2, mz = (p[c.i + 1] + p[j + 1]) / 2, gx = Math.floor(mx / SITE.gap), gz = Math.floor(mz / SITE.gap); let near = false;
    for (let ox = -1; ox <= 1 && !near; ox++) for (let oz = -1; oz <= 1 && !near; oz++) { const L = SG.get((gx + ox) + ',' + (gz + oz)); if (L) for (const q of L) if (hyp(q.x - mx, q.z - mz) < SITE.gap) { near = true; break; } }
    if (near) continue; const q = { x: mx, z: mz, yaw: 0, i: S.length, b: b.i, p, E: E2.slice(0, 3), ok: undefined, dead: -1e9, n: null }; S.push(q); const key = gx + ',' + gz; if (!SG.has(key)) SG.set(key, []); SG.get(key).push(q); }
  BS.sitesDone = !genNow && !genQ.length; return BS.sitesDone;
}
/* 走近才檢查：最長的三面牆、每面試三個位置，第一個合格的就是樓梯的位置（之後都固定在那裡） */
function validate(q) {
  const p = q.p, sf = W.sfSide && W.sfSide.get(q.b); for (const e of q.E) { if (sf !== undefined && e.i === sf * 2) continue; /* 不擋住鐵捲門 */ const j = (e.i + 2) % p.length, dx = (p[j] - p[e.i]) / e.l, dz = (p[j + 1] - p[e.i + 1]) / e.l, nx = dz, nz = -dx, yaw = atan2(nx, nz);
    for (const f of q.night ? [0.5, 0.3, 0.7, 0.15, 0.85] : [0.5, 0.3, 0.7]) { if (e.l * min(f, 1 - f) < 0.9) continue; const x = p[e.i] + dx * e.l * f + nx * SITE.back, z = p[e.i + 1] + dz * e.l * f + nz * SITE.back; if (siteOk(x, z, yaw)) { q.x = x; q.z = z; q.yaw = yaw; return q.ok = true; } } }
  return q.ok = false;
}
BS.validate = validate;
/* 晚上才有的樓梯怪：玩家附近的房子一棟一棟試（近的先），放得下、離其他的 24 公尺以上就收。一次最多試 n 棟（每半秒一次）。
   房子直接問 W.bldsNear：地圖分區載入，走遠的會收掉，不能先排好一張表 */
function nightSites(p, n) {
  const S = BS.sites, D = SITE.gapN, L = W.bldsNear(p.x, p.z, SITE.near + 10).filter(b => !b.stT && b.p && b.p.length >= 6); if (L.length > 1) { const dd = new Map(L.map(b => [b, hyp(b.p[0] - p.x, b.p[1] - p.z)])); L.sort((u, v) => dd.get(u) - dd.get(v)); }
  for (const b of L) { if (n <= 0) return; if (b.stT) continue; const P0 = b.p, x = P0[0], z = P0[1]; if (hyp(x - p.x, z - p.z) > SITE.near + 10) continue; const E2 = []; for (let a = 0; a < P0.length; a += 2) { const c = (a + 2) % P0.length, l = hyp(P0[c] - P0[a], P0[c + 1] - P0[a + 1]); if (l >= 3.6) E2.push({ i: a, l }); } b.stT = true; if (!E2.length) continue; E2.sort((u, v) => v.l - u.l);
    const c = E2[0], e = (c.i + 2) % P0.length, q = { x: (P0[c.i] + P0[e]) / 2, z: (P0[c.i + 1] + P0[e + 1]) / 2, yaw: 0, i: S.length, b: b.i, p: P0, E: E2.slice(0, 5), ok: undefined, dead: -1e9, n: null, night: true }, near = () => S.some(o => o.ok !== false && abs(o.x - q.x) < D && abs(o.z - q.z) < D && hyp(o.x - q.x, o.z - q.z) < D); if (near()) continue; n--; if (validate(q) && !near()) S.push(q); }
}
BS.genSites = genSites; BS.nightSites = (p, n) => nightSites(p, n);
function mimics(dt) {
  if ((BS.mT = (BS.mT || 0) - dt) > 0) return; BS.mT = 0.5; const p = P(), S = BS.sites; if (!S) return;
  for (const n of UD.list.slice()) { const u = n.und; if (!u.mimic) continue; if (u.hide && (u.dP > SITE.far || (u.site && u.site.night && !X.dark() && (u.dP > 60 || X.hid(n.x, n.z, 0.6))))) { if (u.site) u.site.n = null; UD.remove(n); } else if (!u.hide && n.hp > 0 && u.dP > 160) { u.home = true; } }
  if (!BM.ready('stair')) { if (!BS.ld.stair && S.some(q => q.ok !== false && hyp(q.x - p.x, q.z - p.z) < SITE.near + 60)) { BS.ld.stair = true; BM.load('stair').catch(() => { }); } return; }
  let cnt = UD.list.filter(n => n.und.mimic).length; if (cnt >= SITE.maxM() || p.dead) return;
  const dk = X.dark(), mx = SITE.maxM(); if (dk && BS.sitesDone) nightSites(p, phone() ? 3 : 6); let vb = phone() ? 1 : dk ? 3 : 2; for (const q of S) { if (cnt >= mx) break; if (q.night && !dk) continue; if (abs(q.x - p.x) > SITE.near + 20 || abs(q.z - p.z) > SITE.near + 20) continue; if (q.n && !q.n.removed) continue; q.n = null; if (G.t - q.dead < 480) continue; const d = hyp(q.x - p.x, q.z - p.z); if (d > SITE.near + 20) continue; if (q.ok === undefined) { if (vb-- <= 0) continue; validate(q); } if (!q.ok || hyp(q.x - p.x, q.z - p.z) > SITE.near) continue; if (d < 40 && !X.hid(q.x, q.z, 0.6)) continue; if (G.vehicles.some(v => hyp(v.x - q.x, v.z - q.z) < 3.5) || G.npcs.some(o => !o.und && hyp(o.x - q.x, o.z - q.z) < 3.2)) continue; const n = BS.make('stair', q.x, q.z, q.yaw, { site: q }); if (n) { q.n = n; cnt++; } }
}

/* ================= 晚上的三種：每晚抽、出現前警告 ================= */
const nh = () => G.clock < 12 ? G.clock + 24 : G.clock;
/* 哪一類：giant 地上的巨型、beast 中型（三頭犬、戰馬）、sky 天上的巨型、flock 成群的小隻飛行怪。同時最多幾隻照類別分開算，巨型的才不會被中型的擠掉 */
const CLS = id => HK[id] ? HK[id].cls : id === 'titan' ? 'giant' : 'beast';
const CAP = () => phone() ? { giant: 1, beast: 1, sky: 1, flock: 3, all: 2 } : low() ? { giant: 2, beast: 2, sky: 1, flock: 4, all: 3 } : { giant: 3, beast: 3, sky: 2, flock: 7, all: 6 }; BS.CAP = CAP; BS.CLS = CLS;
/* 巨型的像發牌：每一種都出來過一次，才會再抽到同一種 */
const DECK = {}; BS.deal = function (cls) { let D = DECK[cls]; if (!D || !D.length) { D = DECK[cls] = Object.keys(HK).filter(id => HK[id].cls === cls && !HK[id].off); if (cls === 'giant') D.push('titan'); for (let i = D.length - 1; i > 0; i--) { const j = U.randi(0, i), t = D[i]; D[i] = D[j]; D[j] = t; } } return D.pop(); };
/* 今晚排到了卻一直沒輪到的種類：放回最上面，下一晚先出來 */
BS.giveBack = function (q) { if (q) for (const e of q.ev) if (!e.done && HK[e.id]) { const c = CLS(e.id), D = DECK[c] || (DECK[c] = []), i = D.indexOf(e.id); if (i >= 0) D.splice(i, 1); D.push(e.id); } };
/* 十倍：以前平均一晚三頭犬 0.7、戰馬 0.55、觸手巨怪 0.4 隻；現在 7、5～6 隻，地上的巨型 9～11 隻、天上的巨型 3～4 隻、成群的飛屍 5～7 群，整晚分散著來 */
function newNight() {
  const day = G.clock < 12 ? G.day - 1 : G.day, ev = [], horde = UD.night && UD.night.horde, add = (id, n, a, b) => { for (let i = 0; i < n; i++) ev.push({ id, h: a + (i + R(0, 0.9)) * (b - a) / n }); }, many = (cls, n, a, b) => { for (let i = 0; i < n; i++) { const id = BS.deal(cls); if (id) ev.push({ id, h: a + (i + R(0, 0.9)) * (b - a) / n }); } };
  add('hound', U.randi(6, 8), 20.6, 27.4); add('steed', U.randi(5, 6), 21, 27.4); if (Object.keys(HK).some(id => HK[id].cls === 'giant')) many('giant', U.randi(9, horde ? 13 : 11), 20.4, 27.3); else add('titan', U.randi(3, horde ? 7 : 5), 21.6, 27.2);
  many('sky', U.randi(3, 4), 20.9, 27.2); many('flock', U.randi(5, 7), 20.6, 27.4); ev.sort((a, b) => a.h - b.h); return BS.night = { day, ev };
}
BS.newNight = newNight;
const WARN = { hound: ['遠處傳來三重的嚎叫……', '大型怪物「地獄三頭犬」出現在附近（小地圖上的紅色標記）'], steed: ['馬蹄聲越來越近……', '大型怪物「惡靈戰馬」出現在附近（小地圖上的紅色標記）'], titan: ['地面在震動……有個巨大的影子', '「超大觸手殭屍」出現了！觸手會捲人、砸車（小地圖上的紅色標記）'] };
BS.T.WARN = WARN; const WS = { hound: ['hhowl', 1, 0.3], steed: ['neigh', 1, 0.3], titan: ['troar', 0.8, 0.8] }; // 出現時的叫聲、快慢、畫面震多大
BS.warn = function (n, again) { const id = n.und.id, w = WARN[id], H = HK[id], s = H ? H.s.warn || ['troar', 1, 0.5] : WS[id]; if (!w || !s) return; if (again) { X.snd2(s[0], 0.6, s[1]); return; } UI.banner(w[0], w[1], '#e0563c', phone() ? 3.5 : 5); X.smallBan(); X.snd2(s[0], 0.75, s[1]); G.shake = max(G.shake, s[2] || 0.3); };
/* 血量加倍以後一隻要打比較久。身邊已經有大型怪物在打玩家時，新的先等，免得越打越多隻、變相變強：有 n 隻在打（r 公尺內）、或追著玩家的（含還在路上的）滿 all 隻就不來；有 1 隻在打，離上一隻來至少隔 gap 秒。只是晚一點來（成群的飛屍照舊） */
BS.WAIT = { n: 2, all: 3, gap: 14, r: 45 };
const fighting = (L, r) => L.filter(n => CLS(n.und.id) !== 'flock' && n.und.dP < r && (n.und.tgt === 'player' || n.und.atk)).length;
function night(dt) {
  const p = P(); if (UD.manual || !X.dark()) { if (BS.night) { BS.giveBack(BS.night); BS.night = null; } return; } const h = nh(); let q = BS.night; const day = G.clock < 12 ? G.day - 1 : G.day; if (!q || q.day !== day) q = newNight();
  if (p.dead || (G.busy && !UD.force)) return;
  for (const e of q.ev) { if (e.done) continue; if (h > e.h - 1.2 && !BM.ready(e.id) && !BS.ld[e.id]) { BS.ld[e.id] = true; BM.load(e.id).catch(() => { }); }
    if (h < e.h || h > e.h + 3 || !BM.ready(e.id)) continue; const al = list().filter(n => !n.und.mimic && n.hp > 0), c = CLS(e.id), cap = CAP(), H = HK[e.id]; if (c !== 'flock' && al.filter(n => CLS(n.und.id) !== 'flock').length >= cap.all) continue; if (al.filter(n => CLS(n.und.id) === c).length >= cap[c] || (c !== 'flock' && c !== 'beast' && al.some(n => n.und.id === e.id))) continue; if (c !== 'flock') { const f = fighting(al, BS.WAIT.r); if (f >= BS.WAIT.n || fighting(al, 110) >= BS.WAIT.all || (f && G.t - (q.last === undefined ? -99 : q.last) < BS.WAIT.gap)) continue; } if ((e.tr = (e.tr || 0) - dt) > 0) continue; e.tr = 1.5;
    if (H && H.spawn) { const L = H.spawn(e, p); if (!L || !L.length) continue; e.done = true; if (c !== 'flock') q.last = G.t; BS.warn(L[0], (q.wk = q.wk || {})[e.id]); q.wk[e.id] = true; break; }
    const sp = H && H.spot || (e.id === 'titan' ? [70, 115, 2.6] : [58, 100, 1.3]), s = UD.spot(sp[0], sp[1], sp[2], true); if (!s) continue; e.done = true; q.last = G.t; const n = BS.make(e.id, s.x, s.z, atan2(p.x - s.x, p.z - s.z)); if (n) { BS.warn(n, (q.wk = q.wk || {})[e.id]); q.wk[e.id] = true; } break; }
}
/* ================= 血條：沒有其他大型怪物在打的時候，顯示最近那隻醒著的 ================= */
BS.bar = function () { let best = null, bd = 48; for (const n of UD.list) { const u = n.und; if (!u.beast || n.hp <= 0 || u.hide || !(u.woke || u.tgt) || (u.id === 'stair' && !(u.rig.st.wake > 0.35))) continue; /* 樓梯怪要看得出在變身了才出血條（剛裂開那一下還像樓梯，不先說破） */ if (u.dP < bd) { bd = u.dP; best = n; } } return best; };

/* 沒在追人、離玩家很遠的巨型怪物：走了，換別種出來，不會一直佔著名額；很久沒出現的種類把模型從記憶體收掉 */
let rotT = 0; function rotate(dt) {
  if ((rotT -= dt) > 0) return; rotT = 2; if (!UD.manual) for (const n of list()) { const u = n.und; if (u.mimic || n.hp <= 0 || u.keep) continue; if (u.dP > 105 && !u.tgt && !u.atk) { u.farT = (u.farT || 0) + 2; if (u.farT > 22 && X.hid(n.x, n.z, n.y)) UD.remove(n); } else u.farT = 0; }
  const live = {}; for (const n of UD.list) live[n.und.id] = 1; for (const id in HK) { if (!BM.ready(id)) continue; const L = BM.defs[id]; if (live[id] || UD.manual || (BS.night && BS.night.ev.some(e => !e.done && e.id === id && nh() > e.h - 1.3 && nh() < e.h + 3))) { L.used = G.t; continue; } if (L.used === undefined) L.used = G.t; if (G.t - L.used > (phone() ? 40 : 100)) { BM.unload(id); BS.ld[id] = false; } }
}
/* 給 js/giants.js、js/giants/<種類>.js 用的零件 */
BS.api = { X, P, R, VF, phone, low, sat, walk, face, idle, near, target, go, fwd, hitPlayer, area, hurtNpc, dust, shock, say, snd, tip1, die };
/* ================= 每格 ================= */
BS.tick = function (dt) {
  if (!UD.on || !UD.want || G.started === false) { BS.held = null; return; } const t0 = performance.now();
  if (!BS.sitesDone) genSites(phone() ? 700 : 1500);
  mimics(dt); night(dt); rotate(dt); if (BS.late) BS.late(dt); for (const n of UD.list) { const u = n.und; if (u.beast && u.burnT !== undefined && u.jobs.length) dropJobs(n, u); } heldTick();
  BS.ms = (BS.ms || 0) * 0.95 + (performance.now() - t0) * 0.05;
};
G.onTick.push(BS.tick);
{ const r0 = UD.remove; UD.remove = function (n) { if (n && n.und && n.und.beast) { const u = n.und; if (u.jobs) for (const j of u.jobs.slice()) endJob(n, u, j, 1); if (BS.dropGrabs) BS.dropGrabs(n, u); if (HK[u.id] && HK[u.id].onGone) HK[u.id].onGone(n, u); if (u.mimic) unsolid(u); } return r0.apply(this, arguments); }; }
/* 被殭屍咬死的人：三頭犬會留下來啃（undead.js 的 killed 只讓一般殭屍蹲下來吃） */
{ const k0 = X.killed; X.killed = function (n, o) { k0(n, o); if (n && n.und && n.und.beast && BS.onKill) BS.onKill(n, o); }; }
})();
