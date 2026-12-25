'use strict';
/* 晚上的殭屍與大型怪物（undead.js）：出沒、追人、攻擊、受傷、聲音、地圖標示、掉落。模型與動作在 undeadmdl.js，聲音在 undeadsnd.js。
   玩家要的是：晚上街道上隨機出現殭屍和大型怪物，攻擊人類，但行動緩慢。怪物全部是原創的。
   - 晚上 8 點到早上 5 點，在玩家看不到的街角慢慢走出來；越晚越多，每晚的數量都不一樣，偶爾有「屍潮」。天快亮就往回走，天亮還在街上的會倒地化成灰。
   - 靠聽（槍聲、引擎、跑步）和看找人；攻擊玩家、路人、警察、幫派。路人會逃，警察、幫派會還手。被咬死的人有時候會爬起來變成殭屍。
   - 大型怪物兩種：「裂胸巨怪」（砸地、橫掃、吼叫時胸口裂開露出心臟＝弱點）、「長腳酸囊怪」（吐酸液、長手戳刺，肚子前的酸囊＝弱點）。每晚最多 1～2 隻，出現前有警告，小地圖有標示。
   - 韋辰、三元、成蓉、王芳（realnpc.js）不會變殭屍、不會被攻擊：他們附近不生怪，殭屍和怪物也走不進那一圈。
   - 不進室內、不上高架國道、不走進水裡。打殭屍不會被通緝。暫停選單可以關掉（存在 localStorage 的 zn_undead）。
   每一隻都是 G.npcs 裡的一筆（type:'undead'，資料在 n.und），所以玩家的槍、刀、車、戰車、直升機、爆炸都打得到。 */
(function () {
const W = G.world, E = G.ent, MD = G.models, FX = G.fx, UM = G.undeadMdl, US = G.undeadSnd; if (!W || !E || !UM) return;
const P = () => G.player, R = U.rand, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, PI = Math.PI, clamp = U.clamp, pick = U.pick, sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const phone = () => !!(G.touch && G.touch.on), low = () => phone() || G.quality === 0;
const UD = G.undead = { on: true, want: true, list: [], noises: [], globs: [], pools: [], night: null, kills: 0, big: 0, hold: null, ms: 0, stats: { spawn: 0, bite: 0, turned: 0, kills: 0, boss: 0, drops: 0 } };
try { UD.want = localStorage.getItem('zn_undead') !== '0'; } catch (e) { /* 讀不到就用預設：開 */ }
UD.set = function (v) { UD.want = !!v; try { localStorage.setItem('zn_undead', v ? '1' : '0'); } catch (e) { /* 不能存就算了 */ } if (!v) UD.clear(); };
/* 十倍（使用者要的）：電腦 720 隻、省電畫質 360、手機 240。最近的幾十隻是完整的，其他的在 horde.js 一次畫完；群體的模型還沒準備好（或載入失敗）就維持以前的數量 */
const HD = () => G.horde, crowd = () => { const h = G.horde; return h && h.ready() ? h : null; };
UD.max0 = () => phone() ? 24 : G.quality === 0 ? 36 : 72; UD.max = () => UD.max0() * (crowd() ? 10 : 1);
UD.isNight = h => { h = h === undefined ? G.clock : h; return h >= 20 || h < 5; };
const active = () => UD.on && UD.want && G.started !== false;
const alive = n => n && n.hp > 0 && !n.removed, dark = () => !!UD.force || UD.isNight(); // force：測試用，白天也當晚上

/* ---------- 地面高度（每半公尺記一次，布娃娃、腳每格都要問很多次） ---------- */
const gyM = new Map();
if (W.onRegion && W.onRegion.push) W.onRegion.push(() => gyM.clear());
const surf = (x, z) => { const dk = G.docks && G.docks.at(x, z); if (dk) return dk.y; /* 碼頭的棧橋、浮台：照實際高度 */ const k = Math.round(x * 2) * 100003 + Math.round(z * 2); let v = gyM.get(k); if (v === undefined) { const g = W.groundY(x, z); v = g < 0.05 && g > -0.05 ? (W.onRoad(x, z) ? 0.088 : 0.072) : g; /* 親水階梯比路面低：照實際高度 */ if (gyM.size > 6000) gyM.clear(); gyM.set(k, v); } return v < -0.05 ? W.groundY(x, z) : v; /* 階梯上不用快取 */ };

/* ---------- 四位真人 NPC 附近：不生怪、走不進去、不會挨打 ---------- */
const RNK = () => G.realnpc, isReal = n => !!(n && n.h && typeof n.h.avFix === 'string' && n.h.avFix.slice(0, 3) === 'RN:') || !!(n && RNK() && RNK().npc && Object.keys(RNK().npc).some(k => RNK().npc[k] === n));
let safeT = -9, safeL = [];
const safe = () => { if (G.t - safeT > 0.5 || G.t < safeT) { safeT = G.t; safeL = []; const rn = RNK(); if (rn && rn.on !== false) { const hs = rn.homes && rn.homes(); for (const k in hs || {}) safeL.push(hs[k]); for (const k in rn.npc || {}) { const n = rn.npc[k]; if (n && !n.removed) safeL.push(n); } } } return safeL; };
UD.nearReal = (x, z, r) => safe().some(h => Math.abs(h.x - x) < r && Math.abs(h.z - z) < r && hyp(h.x - x, h.z - z) < r);
const SAFE = { spawn: 45, walk: 11, big: 17 };

/* ================= 外觀：每一隻都不一樣 ================= */
const NAME = { office_m: '上班族殭屍', office_f: '粉領族殭屍', rider: '騎士殭屍', patient: '病人殭屍', worker: '工人殭屍', fat: '胖殭屍', girl: '年輕女殭屍', aunt: '阿姨殭屍', old: '老人殭屍', jacket: '外套男殭屍', brute: '裂胸巨怪', stilt: '長腳酸囊怪' }, FEM = { office_f: 1, girl: 1, aunt: 1 };
UD.NAME = NAME;
const FARL = { office_m: [0x4a4d52, 0x2e3036], office_f: [0x7a7672, 0x2e3036], rider: [0x6b3340, 0x2d3038], patient: [0x7d8a88, 0x7d8a88], worker: [0x8a8a3a, 0x5b5140], fat: [0x56606a, 0x3a3c40], girl: [0x6f5a62, 0x39414f], aunt: [0x6a4a55, 0x3c3640], old: [0x77736a, 0x4a463e], jacket: [0x3b3f36, 0x2f333a], brute: [0x7a4a44, 0x6a4a44], stilt: [0x8d8a6c, 0x8d8a6c] };
function variant(id, seed) { // 膚色（灰綠、灰藍、蠟黃、發黑）、衣服顏色、血的位置與多寡、身高
  const s = pick([[1, 1, 1], [0.92, 1.04, 0.94], [0.9, 0.98, 1.06], [1.1, 1.03, 0.82], [0.78, 0.82, 0.76], [1.04, 0.94, 0.92]]), b = R(0.82, 1.08), c = pick([[1, 1, 1], [1.12, 0.98, 0.86], [0.84, 0.94, 1.1], [0.9, 1.04, 0.9], [1.06, 0.9, 0.9], [0.74, 0.76, 0.8]]), d = R(0.72, 1.12), big = id === 'brute' || id === 'stilt';
  return { scale: id === 'brute' ? R(1.06, 1.15) : big ? R(0.98, 1.08) : R(0.94, 1.05), gy: surf, skin: big ? [R(0.94, 1.06), R(0.94, 1.04), R(0.92, 1.04)] : s.map(x => x * b), cloth: c.map(x => x * d), seed, blood: big ? R(0.2, 0.34) : R(0.26, 0.5), glow: id === 'brute' ? [2.4, 0.5, 0.25] : id === 'stilt' ? [1.5, 1.35, 0.35] : [0.5, 0.56, 0.5] };
}
/* 大型怪物（裂胸巨怪、長腳酸囊怪、beasts.js 和 js/giants 的每一種）血量乘幾倍。只加血：傷害、速度、出招都是另外的數字，不要跟著改。一般殭屍不乘 */ UD.HPX = 2;
/* 造一隻（模型要先載入好） */
UD.make = function (id, x, z, yaw, o) {
  o = o || {}; const L = UM.defs[id]; if (!L || !L.def) return null; const def = L.def, big = !!def.big, seed = Math.random() * 100, v = variant(id, seed); if (o.v) Object.assign(v, o.v); v.gait = big ? null : v.gait || (HD() && HD().gait(id)) || UM.gait(); if (!v.gait) delete v.gait;
  const inst = UM.make(def, v), r = inst.rig; r.place(x, z, yaw || 0); r.wall = (q, rad, y) => { const a = W.collide(q, rad); return carPush(inst.cars, q, rad, y) || a; };
  const hp = big ? Math.round((id === 'brute' ? 2600 : 1400) * UD.HPX) : Math.round(R(62, 118) * (id === 'fat' ? 1.5 : id === 'worker' ? 1.15 : id === 'old' ? 0.8 : 1));
  const n = { type: 'undead', name: NAME[id] || '殭屍', h: { g: inst.grp, look: { shirt: FARL[id][0], pants: FARL[id][1], skin: 0x7f8a70, bottom: 'pants', scale: def.H * v.scale / 1.75, build: big ? (id === 'brute' ? 1.5 : 0.7) : id === 'fat' ? 1.25 : 1 }, seed, held: null, sets: [], sk: inst, lod: 0 }, x, z, y: surf(x, z), yaw: yaw || 0, vx: 0, vy: 0, vz: 0, hp, hpMax: hp, state: 'und', found: true, keep: true, noDrop: true, pooled: true, hitT: 0, atkT: 0, cd: 0, phase: 0, deadT: 0, trait: 'chill', sayT: -9 };
  inst.n = n; n.h.n = n;
  const u = n.und = { id, big, def, inst, rig: r, st: 'wander', i: UD.seq = (UD.seq || 0) + 1, t: 0, acc: 0, age: 0, sp: big ? (id === 'brute' ? R(0.85, 1.05) : R(0.95, 1.2)) : R(0.6, 1.15) * (id === 'old' ? 0.85 : id === 'girl' ? 1.1 : 1), rad: id === 'brute' ? 0.85 : id === 'stilt' ? 0.45 : id === 'fat' ? 0.36 : 0.28, fem: !!FEM[id], cd: R(0.4, 1.2), senseT: R(0, 0.5), tgt: null, seen: null, path: null, legs: big ? 1e9 : R(32, 60), legN: 0, broken: false, groanT: R(1, 7), atk: null, hot: 0, gone: 0, goneV: 0, acc2: 0, dmgA: 0, dmgT: 0, weakN: 0, vis: true, wander: null };
  if (id === 'stilt') u.spitT = R(1.5, 3); if (id === 'brute') u.roarT = 1.2;
  if (o.crawl) { u.broken = true; u.legs = 0; if (o.crawl !== 'legs') UM.crawlGeo(inst, true); r.setMode('crawl', 0); u.sp *= 0.7; }
  if (o.lie) { u.st = 'play'; u.playT = o.lie === true ? R(12, 40) : o.lie; r.setMode(Math.random() < 0.65 ? 'prone' : 'sit', 0); n.state = 'down'; }
  r.step(0.016, 0); UM.sync(inst); G.scene.add(inst.grp); G.npcs.push(n); UD.list.push(n); UD.stats.spawn++; if (big) UD.stats.boss++; return n;
};
UD.remove = function (n) { n.removed = true; const i = G.npcs.indexOf(n), j = UD.list.indexOf(n); if (i >= 0) G.npcs.splice(i, 1); if (j >= 0) UD.list.splice(j, 1); if (UD.hold && UD.hold.n === n) UD.hold = null; UM.free(n.und.inst); if (!n.und.big && n.h) n.h.sk = null; /* 收起來重用：身上的彈孔不會跟到下一隻 */ if (n.und.big) bossBar(null); };
UD.clear = function () { for (const n of UD.list.slice()) UD.remove(n); if (HD()) HD().clear(); for (const g of UD.globs) g.m.visible = false; UD.globs.length = 0; for (const q of UD.pools) { q.t = 99; q.m.visible = false; } UD.noises.length = 0; UD.inf = []; UD.hold = null; bossBar(null); };
UD.inf = [];

/* ================= 車子 ================= */
/* 倒在地上的身體碰到車：推到車身外面，不會跟車子疊在一起。躺平的、車又開很快：從底盤下面輾過去 */
function carPush(L, q, rad, y) {
  let hit = false; if (L) for (const v of L) {
    if (v.removed) continue; const fx = sin(v.yaw), fz = cos(v.yaw), dx = q.x - v.x, dz = q.z - v.z; let lz = dx * fx + dz * fz, lx = dx * fz - dz * fx; const hl = v.spec.len / 2 + rad, hw = v.spec.wid / 2 * 0.94 + rad; if (Math.abs(lz) > hl || Math.abs(lx) > hw) continue;
    const h = y - v.y; if (h > (v.type === 'scooter' ? 1.2 : MD.carTop(v.type, lz)) || (h < 0.3 && Math.abs(v.speed) > 5 && v.type !== 'scooter')) continue;
    if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = lx < 0 ? -hw : hw; else lz = lz < 0 ? -hl : hl; q.x = v.x + fx * lz + fz * lx; q.z = v.z + fz * lz - fx * lx; hit = true;
  } return hit;
}
/* 路上的車看到殭屍：先煞車、按喇叭（entities.js 會試著繞開）；等一下還不走，就慢慢往前開把牠推開、撞倒，不會一直塞在路上 */
UD.brake = function (v, n) {
  if (n.und.big) return true; const a = v.ai; if (!a) return false; if (a.unGo > G.t) return false; if (!(a.unT > G.t - 1)) a.un0 = G.t; a.unT = G.t;
  if (G.t - a.un0 > (v.type === 'scooter' ? 4.5 : 2.6)) { a.unGo = G.t + 5; return false; } UD.brakes = (UD.brakes || 0) + 1; return true;
};

/* ================= 聲音小工具 ================= */
const snd = (k, n, o) => US && US.play(k, n.x, n.z, o);
const NOI = UD.noise = (x, z, r) => { const L = UD.noises; for (const q of L) if (hyp(q.x - x, q.z - z) < 4) { q.t = G.t; q.r = Math.max(q.r, r); q.x = x; q.z = z; return; } if (L.length > 10) L.shift(); L.push({ x, z, r, t: G.t }); };

/* ================= 血（暗紅發黑，份量跟一般人的血一樣） ================= */
const DK = [0.34, 0.36, 0.4], BLD = [[0x7e0f0b, 0x62090a, 0x8c1a12], [0x9a1410, 0x7a0c0b, 0xa8221a]], redC = i => BLD[(G.dayF === undefined ? 1 : G.dayF) > 0.4 ? 1 : 0][i % 3], VF = () => G.vfx, _a = {}, _m4 = new THREE.Matrix4(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
function bleed(n, x, y, z, dx, dz, amt, big) {
  const V = VF(); if (!V || !V.puff) return; const k = low() ? 0.5 : 1, L = clamp(amt / 40, 0.35, 2.2), N = Math.round((9 + 14 * L) * k);
  for (let i = 0; i < N; i++) { const s = R(1, 3.4) * (0.6 + L * 0.4), z0 = (Math.random() < 0.2 ? R(0.016, 0.024) : R(0.006, 0.014)) * (big ? 1.6 : 1); V.puff('blood', { x, y, z, vx: dx * s + R(-0.9, 0.9), vy: R(0.2, 2.2), vz: dz * s + R(-0.9, 0.9), life: R(0.5, 0.95), s0: z0, s1: z0 * 1.25, stretch: R(0.5, 1.1), unlit: true, a0: 0.97, a1: 0.9, c0: redC(i), c1: redC(i), grav: 9.5, drag: 0.6, ground: true, land: q => { if (Math.random() < 0.3) V.decal('splat', q.x, 0, q.z, { size: R(0.06, 0.16), life: 40, tint: DK }); } }); }
  V.puff('mist', { x, y, z, vx: dx * 0.8, vy: 0.3, vz: dz * 0.8, life: 0.45, s0: 0.12, s1: 0.5 * (0.6 + L * 0.4), a0: 0.5, a1: 0, unlit: true, c0: 0x5c0f0c, c1: 0x300806 });
  if (amt > 12) V.decal('splat', x + dx * R(0.4, 1.3) + R(-0.2, 0.2), 0, z + dz * R(0.4, 1.3) + R(-0.2, 0.2), { size: R(0.22, 0.42) * (0.7 + 0.3 * L), life: 70, tint: DK });
}
UD.bleedPlayer = function (n, dx, dz, dmg) { // 玩家被牠們咬、抓：血點小、往下流（vfx.js 包 G.hurtPlayer 的地方叫；被酸液燙到不噴血）
  if (!n.und || n.und.acid) return; const p = P(), a = { x: p.x - dx * 0.1 + R(-0.08, 0.08), y: p.y + (n.und.rig && n.und.rig.mode === 'crawl' ? 0.35 : R(1.25, 1.45)), z: p.z - dz * 0.1 + R(-0.08, 0.08) }; bleed(p, a.x, a.y, a.z, dx * 0.35, dz * 0.35, Math.min(24, dmg * 2), false); const V = VF(); if (V && V.decal) V.decal('splat', p.x + R(-0.3, 0.3), 0, p.z + R(-0.3, 0.3), { size: R(0.12, 0.24), life: 60, tint: DK });
};
const ACSRC = { x: 0, z: 0, und: { acid: 1 } };
function wound(n, x, y, z, dx, dz) { // 彈孔貼在打中的那根骨頭上
  const V = VF(), u = n.und, r = u.rig, p = r.p, def = u.def; if (!V || !V.decal) return; let b = -1, bd = 1e9; for (let i = 0; i < def.nb; i++) { const q = (p[i * 3] - x) ** 2 + (p[i * 3 + 1] - y) ** 2 + (p[i * 3 + 2] - z) ** 2; if (q < bd) { bd = q; b = i; } } if (b < 0 || bd > (u.big ? 1.2 : 0.3)) return;
  const bn = u.inst.bones[def.bones[b]]; bn.updateWorldMatrix(true, false); _m4.copy(bn.matrixWorld).invert(); const lp = _v1.set(x, y, z).applyMatrix4(_m4), ln = _v2.set(-dx, 0.05, -dz).normalize().transformDirection(_m4);
  const d = V.decal('wound', x, y, z, { bone: bn, h: n.h, lx: lp.x, ly: lp.y, lz: lp.z, lnx: ln.x, lny: ln.y, lnz: ln.z, size: R(0.07, 0.12) * (u.big ? 1.7 : 1), life: 200, fade: 5, alpha: 0.95, tint: [0.5, 0.5, 0.5] }); if (d) d.inst = u.inst;
}

/* ================= 受傷 ================= */
const PART = { head: 1, torso: 1, armL: 0.7, armR: 0.7, legL: 0.7, legR: 0.7, weak: 1 };
UD.hurt = function (n, dmg, by, kind, dx, dz) {
  const u = n.und; if (n.hp <= 0 || u.gone > 0) return; if (kind === 'car' && !u.big) { const again = u.carT > G.t; if (n.air) { const cs = hyp(n.vx, n.vz), k = sat((cs - 3) / 8); n.vy *= k * k; n.vx *= 0.75 + 0.25 * k; n.vz *= 0.75 + 0.25 * k; u.carV = cs; } if (again) { n.air = false; n.vx = n.vy = n.vz = 0; n.y = surf(n.x, n.z); return; } u.carT = G.t + 0.9; } const r = u.rig, gun = kind === 'gun', car = kind === 'car', exact = gun && u.hitTick === G.tickN && u.hit; let part = exact ? u.hit.part : null;
  if (dx === undefined) { dx = R(-1, 1); dz = R(-1, 1); } const dl = hyp(dx, dz) || 1; dx /= dl; dz /= dl;
  if (!part) { const q = Math.random(); part = car ? 'torso' : u.st === 'down' || u.st === 'play' || r.mode === 'crawl' ? (q < 0.45 ? 'head' : 'torso') : q < 0.28 ? 'head' : q < 0.8 ? 'torso' : q < 0.9 ? 'armL' : 'legL'; if (!exact && !car && part === 'head') dmg *= 1.3; }
  const hpt = exact ? u.hit : r.pt(part === 'head' ? 'head' : part === 'armL' ? 'foreL' : part === 'legL' ? 'calfL' : 'spine1', _a), hx = exact ? hpt.x : hpt.x - dx * 0.1, hy = exact ? hpt.y : hpt.y + 0.05, hz = exact ? hpt.z : hpt.z - dz * 0.1;
  if (by === 'player' || (by && by.hp > 0)) { const o = by === 'player' ? P() : by; u.seen = { x: o.x, z: o.z, t: G.t }; u.mad = by === 'player' ? 'player' : by; u.madT = G.t + 8; if (u.leave) u.leave = false; }
  if (u.big) return bossHurt(n, u, dmg, by, kind, part, hx, hy, hz, dx, dz);
  dmg *= PART[part] || 1; if (car && !by) dmg *= 0.35; /* 路上的車撞到大多只是撞倒，爬起來繼續走；玩家開車撞的照算 */ n.hp -= dmg; n.hitT = 1; u.hot = Math.min(0.16, u.hot + 0.1);
  if (!car || Math.random() < 0.7) bleed(n, hx, hy, hz, dx, dz, dmg); if (gun && exact) wound(n, hx, hy, hz, dx, dz);
  u.dmgA = (G.t - u.dmgT < 0.6 ? u.dmgA : 0) + dmg; u.dmgT = G.t;
  if (part === 'legL' || part === 'legR') { u.legs -= dmg * 1.35; r.hurtLeg = sat(1 - u.legs / 40); } if (car) u.legs -= dmg * 0.45;
  const thrown = n.air; n.air = false; const vx = thrown ? n.vx : dx * 1.6, vy = thrown ? n.vy : 0.4, vz = thrown ? n.vz : dz * 1.6; n.vx = n.vy = n.vz = 0; if (thrown) n.y = surf(n.x, n.z);
  if (n.hp <= 0) { if (car && dmg > 90 && !u.noLegs && Math.random() < 0.4) legless(n, u); die(n, by, kind, part, { vx: vx * (thrown ? 0.75 : 1) + dx * Math.min(3, dmg / 60), vy: thrown ? vy * 0.7 : 0.3 + Math.min(1.6, dmg / 90), vz: vz * (thrown ? 0.75 : 1) + dz * Math.min(3, dmg / 60), dmg }); return; }
  if (u.legs <= 0 && !u.broken && (thrown || u.st === 'down')) { u.broken = true; snd('snap', n, { v: 0.8 }); }
  if (thrown) { if (car && dmg > 70 && Math.random() < 0.35) legless(n, u); knock(n, { vx: vx * 0.75, vy: vy * 0.7, vz: vz * 0.75, high: car ? -0.15 : 0.1, spin: car && u.carV < 6 ? R(-1, 1) : R(-3, 3) }); snd(u.fem ? 'hurtf' : 'hurt1', n, { v: 0.5 }); return; }
  if (u.st === 'play') { u.playT = 0; return; } if (u.st === 'down') { r.impulse(hx, hy, hz, dx * 2.4, 0.8, dz * 2.4, 0.7); return; }
  if (u.legs <= 0 && !u.broken && r.mode === 'stand') { u.broken = true; snd('snap', n, { v: 0.8 }); const side = part === 'legR' ? -1 : 1; knock(n, { vx: dx * 0.8, vy: 0, vz: dz * 0.8, buckle: 0.5, spin: side * 1.2, t: R(0.9, 1.4) }); return; }
  r.react(part, dx, dz, clamp(dmg / 18, 0.7, 2.6) * clamp((G.t - (u.reT || 0)) / 0.22, 0.35, 1)); u.reT = G.t; /* 連發的時候每一發小一點，不會亂抖 */
  if (r.mode === 'stand' && u.st !== 'hold') {
    const heavy = u.dmgA > 85 || (kind === 'bat' && Math.random() < 0.3), st = u.dmgA > 34 || (!gun && dmg > 18);
    if (heavy && Math.random() < 0.6) { knock(n, { vx: dx * 2.4, vy: 0.6, vz: dz * 2.4, high: part === 'legL' || part === 'legR' ? -0.4 : 0.5, spin: R(-1.5, 1.5) }); }
    else if (st && !(u.stagT > G.t)) { u.stagT = G.t + 0.9; u.atk = null; const f = dx * sin(n.yaw) + dz * cos(n.yaw); r.play('stagger', R(0.55, 0.85), { back: f < 0 ? 1 : -0.7, pow: clamp(dmg / 40, 0.6, 1.4) }); u.push = { x: dx * 2.2, z: dz * 2.2, t: 0.45, T: 0.45 }; }
  } else if (u.st === 'hold' && dmg > 14) endHold(n, true);
  if (Math.random() < 0.4 && !(u.oT > G.t)) { u.oT = G.t + 1.2; snd(u.fem ? 'hurtf' : 'hurt1', n, { v: 0.45 }); }
};
function legless(n, u) { if (u.noLegs || u.big) return; u.noLegs = u.broken = true; u.legs = 0; UM.crawlGeo(u.inst, true); const b = u.rig.pt('pelvis', _a); bleed(n, b.x, b.y, b.z, R(-1, 1), R(-1, 1), 80); snd('snap', n, { v: 0.9 }); const V = VF(); if (V && V.decal) V.decal('pool', b.x, 0, b.z, { size: 0.15, grow: 0.6, gt: 4, life: 60, tint: DK }); }
function knock(n, o) { const u = n.und, r = u.rig; if (UD.hold && UD.hold.n === n) endHold(n); u.atk = null; u.st = 'down'; n.state = 'down'; u.lyaw = n.yaw; r.ragdoll(o); u.downT = o.t || R(1.3, 2.6); if (!o.t && Math.random() < 0.22) u.downT += R(2.5, 6); u.flop = false; } // 有時候躺著裝死一下才爬起來
/* 死掉怎麼倒：打頭往後仰、打腿跪下去、重擊（散彈、爆炸）整個往後飛，其他有時候膝蓋一軟往前撲 */
UD.fall = function (part, kind, hard, air) { return part === 'head' ? { high: 0.8, spin: R(-1, 1) } : hard ? { high: R(0.25, 0.6), spin: R(-1.6, 1.6) } : part === 'legL' || part === 'legR' ? { high: -0.5, buckle: 0.6, spin: R(-0.8, 0.8) } : Math.random() < 0.35 && !air && kind !== 'car' ? { buckle: 0.7, high: 0, spin: R(-1.2, 1.2) } : { high: 0.35, spin: R(-2, 2) }; };
function die(n, by, kind, part, o) {
  const u = n.und, r = u.rig, V = VF(); if (UD.hold && UD.hold.n === n) endHold(n); n.hp = 0; n.deadT = 0; n.state = 'dead'; u.st = 'dead'; u.atk = null; u.flop = false;
  r.ragdoll(Object.assign({}, o, UD.fall(part, kind, kind !== 'car' && (kind === 'boom' || (o.dmg || 0) > 70), n.air)));
  snd('die', n, { v: 0.5, r: u.fem ? 1.4 : 1 }); if (V && V.decal) { const b = r.pt(part === 'head' ? 'head' : 'spine', _a); u.poolAt = { t: 1.4 }; if (part === 'head') bleed(n, b.x, b.y + 0.1, b.z, (o.vx || 0) * 0.3, (o.vz || 0) * 0.3, 60); }
  if (by === 'player') { UD.kills++; UD.stats.kills++; if (!u.burn) drop(n); }
}
function drop(n) { // 打死掉一點錢、偶爾有補給（用現成的補給物）
  const q = Math.random(); let k = null, x = n.x, z = n.z; for (let i = 0; i < 8; i++) { const a = R(0, 6.283), o = { x: n.x + cos(a) * 1.25, z: n.z + sin(a) * 1.25 }; if (W.hitsSolid(o.x, o.z, 0.35)) continue; x = o.x; z = o.z; break; } if (q < 0.34) E.spawnPickup(k = 'money', x, z, { amount: U.randi(25, 130), ttl: 40 }); else if (q < 0.44) E.spawnPickup(k = 'health', x, z, { ttl: 45 }); else if (q < 0.48) E.spawnPickup(k = 'armor', x, z, { ttl: 45 }); if (k) UD.stats.drops++;
}

/* ================= 走路 ================= */
let pathT = 0;
/* 室內判斷：W.roomAt 每次要掃過全部房間（約 0.08 毫秒），殭屍變三倍後每格會叫上百次；這裡先用 32 公尺的格子分好，只看同一格的房間（結果一樣） */
const RG = { m: new Map(), list: null, n: -1, f: W.roomAt }; UD.roomAt = function (x, z) { const L = W.rooms; if (!L || W.roomAt !== RG.f) return W.roomAt(x, z); /* 別的程式換掉了 W.roomAt（例如進屋）：照它的 */ if (RG.list !== L || RG.n !== L.length) { RG.list = L; RG.n = L.length; RG.m.clear(); for (const r of L) { if (!r.bb) { const p = r.poly; if (!p) { RG.f = null; return W.roomAt(x, z); } r.bb = [Math.min(p[0], p[2], p[4], p[6]), Math.min(p[1], p[3], p[5], p[7]), Math.max(p[0], p[2], p[4], p[6]), Math.max(p[1], p[3], p[5], p[7])]; } const b = r.bb; for (let i = Math.floor(b[0] / 32); i <= Math.floor(b[2] / 32); i++) for (let j = Math.floor(b[1] / 32); j <= Math.floor(b[3] / 32); j++) { const k = i * 65536 + j; let a = RG.m.get(k); if (!a) RG.m.set(k, a = []); a.push(r); } } } const a = RG.m.get(Math.floor(x / 32) * 65536 + Math.floor(z / 32)); if (!a) return null; for (const r of a) { const b = r.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; if (inPoly(r.poly, x, z)) return r; } return null; };
function inPoly(p, x, z) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
const blockedAt = (n, u, x, z) => UD.nearReal(x, z, u.big ? SAFE.big : SAFE.walk) || !!UD.roomAt(x, z);
function walk(n, u, tx, tz, sp, dt) { // 轉身慢、往自己面對的方向走；撞牆卡住就找路繞過去；回傳實際走的速度
  let gx = tx, gz = tz; const dG = hyp(tx - n.x, tz - n.z);
  if (u.path) { const q = u.path[u.pi]; if (!q || hyp(tx - u.ptx, tz - u.ptz) > 6 || G.t > u.pend) u.path = null; else { gx = q[0]; gz = q[1]; if (hyp(gx - n.x, gz - n.z) < (u.big ? 1.6 : 0.9)) { u.pi++; if (u.pi >= u.path.length) u.path = null; } } }
  const a = U.angDiff(n.yaw, Math.atan2(gx - n.x, gz - n.z)), tr = (u.big ? 0.9 : u.rig.mode === 'crawl' ? 1.1 : 1.9) * dt; n.yaw += clamp(a, -tr, tr);
  const g = u.rig.g, lur = g.drag && u.rig.mode === 'stand' ? 1 + 0.45 * sin((u.rig.ph - (g.drag > 0 ? 0.3 : 0.8)) * 2 * PI) : u.rig.mode === 'crawl' ? 1 + 0.7 * sin((u.rig.phH || 0) * 4 * PI) : 1, v = sp * Math.max(0.12, cos(Math.min(1.5, Math.abs(a)))) * lur, ox = n.x, oz = n.z;
  n.x += sin(n.yaw) * v * dt; n.z += cos(n.yaw) * v * dt;
  if (blockedAt(n, u, n.x, n.z)) { n.x = ox; n.z = oz; u.bar = G.t + 1.5; }
  const hit = W.collide(n, u.rad), mv = hyp(n.x - ox, n.z - oz) / Math.max(dt, 1e-4), fw = ((n.x - ox) * sin(n.yaw) + (n.z - oz) * cos(n.yaw)) / Math.max(dt, 1e-4);
  if (hit && mv < v * 0.5 && dG > 1.6) u.stuck = (u.stuck || 0) + dt; else u.stuck = Math.max(0, (u.stuck || 0) - dt * 2);
  if (u.stuck > 0.55 && !u.path && pathT < G.t && dG < 110) { pathT = G.t + 0.12; u.stuck = -0.5; const q = W.findPath(n.x, n.z, tx, tz); if (q && q.length > 1) { u.path = q; u.pi = 1; u.ptx = tx; u.ptz = tz; u.pend = G.t + 12; } else u.seen = null; }
  return Math.max(0, fw);
}
/* 彼此、和車子推開 */
/* 一大群圍上來：貼身最多四隻，後面的在外圈伸著手等（前面的倒了才補上去），手和身體才不會全部穿在一起 */
function ring(n, u, d) { if (!(u.rkT > G.t)) { u.rkT = G.t + R(0.25, 0.45); let k = 0; for (const m of UD.list) { if (m === n || m.hp <= 0 || m.und.big || m.und.st === 'down' || m.und.st === 'play') continue; if (m.und.dP < d - 0.1 || (m.und.rk < 4 && m.und.dP < d + 0.1)) k++; } u.rk = k; } const k = u.rk; return k < 4 ? 0.95 : k < 10 ? 1.95 : k < 18 ? 2.9 : 3.8; }
/* 不要站在鏡頭的位置：被圍住的時候，畫面才不會被一顆大頭整個擋住。慢慢讓開（每秒最多 1.1 公尺） */
function offCam(n, u, dt) { const c = G.camera && G.camera.position, p = P(); if (!c || u.big || G.freezeCam || p.veh || u.st === 'hold' || u.dP > 9) return; const dx = n.x - c.x, dz = n.z - c.z, h = c.y - n.y; if (dx > 1.1 || dx < -1.1 || dz > 1.1 || dz < -1.1 || h > 2.15 || h < -0.5 || hyp(c.x - p.x, c.z - p.z) < 1.6) return; const d = hyp(dx, dz) || 0.01; if (d < 1.1) { const k = Math.min(1.1 - d, dt * 1.1) / d; n.x += dx * k; n.z += dz * k; } }
UD.offCam = offCam;
function apart(n, u, dt) {
  if (u.hide) return; /* 裝成樓梯的樓梯怪不會被擠動 */
  offCam(n, u, dt);
  for (const m of UD.list) { if (m === n || m.hp <= 0 || m.und.st === 'down' || m.und.st === 'play' || Math.abs((u.alt || 0) - (m.und.alt || 0)) > 3 /* 天上的不會擠到地上的 */) continue; const dx = n.x - m.x, dz = n.z - m.z, rr = (u.rad + m.und.rad) * 1.15; if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue; const d = hyp(dx, dz); if (d < rr && d > 1e-3) { const k = (u.big && !m.und.big ? 0.05 : m.und.big && !u.big ? 1 : 0.5) * (rr - d) * Math.min(1, dt * 8) / d; n.x += dx * k; n.z += dz * k; } }
}
function bossVeh(n, u, dt) { // 大型怪物跟車：撞上去車子會停下來（牠只晃一下），慢慢擠過去時把車推開
  const rr = u.rad + 0.1; for (const v of G.vehicles) {
    if (v.removed || (v.y || 0) > 2.5 || (v.spec.heli && v.y > 1.5)) continue; const s = v.spec, R0 = s.len / 2 + rr + 1; if (Math.abs(v.x - n.x) > R0 || Math.abs(v.z - n.z) > R0) continue;
    const q = { x: n.x, z: n.z }; if (!E.pushOut(q, rr, v)) continue; let nx = q.x - n.x, nz = q.z - n.z; const sp = Math.abs(v.speed || 0);
    if (sp > 4 && !(u.carT > G.t)) { u.carT = G.t + 0.7; const turret = s.turret, hd = sp * (s.big || turret ? 11 : 6); Sfx.crash(Sfx.vol(n.x, n.z)); FX.part((n.x + v.x) / 2, 0.8, (n.z + v.z) / 2, 'spark', 8, 4); bossHurt(n, u, hd, v.driver === 'player' ? 'player' : null, 'car', 'torso', n.x, n.y + 1, n.z, sin(v.yaw), cos(v.yaw)); if (!turret) E.damageVeh(v, sp * 5, false); if (sp > 14) stun(n, u, 1.3); v.speed *= turret ? 0.6 : -0.12; if (v.driver === 'player') G.shake = Math.max(G.shake, 0.6); }
    if (s.turret || s.big || v.tow) { n.x = q.x; n.z = q.z; continue; } const ox = v.x, oz = v.z; v.x -= nx * 0.7; v.z -= nz * 0.7; n.x += nx * 0.3; n.z += nz * 0.3; if (W.hitsSolid(v.x, v.z, s.wid / 2)) { v.x = ox; v.z = oz; n.x = q.x; n.z = q.z; }
  }
}

/* ================= 找目標 ================= */
const tpos = t => t === 'player' ? P() : t;
function canHurt(o) { return o === 'player' ? !P().dead && !P().skip : alive(o) && !o.indoor && !o.mission && !o.air && !o.und && o.type !== 'giver' && !isReal(o); }
const reach = (n, o) => { const p = tpos(o); return p.y - n.y; };
function sense(n, u) {
  const p = P(), fx = sin(n.yaw), fz = cos(n.yaw), C = [], big = u.big, SR = big ? 42 : 21, look = (o, x, z, k) => { const dx = x - n.x, dz = z - n.z, d = hyp(dx, dz); if (d > SR * k || UD.nearReal(x, z, big ? SAFE.big + 1 : SAFE.walk + 1)) return; const f = (dx * fx + dz * fz) / (d || 1), cur = o === u.tgt; if (!cur && d > 4 && f < (big ? -0.6 : -0.15)) return; C.push({ o, d, s: d * (cur ? 0.65 : 1) * (o === 'player' ? 0.85 : o.state === 'down' ? 1.2 : 1) * (u.mad === o && u.madT > G.t ? 0.4 : 1) }); };
  if (canHurt('player') && !p.room && !G.busy && !(p.veh && p.veh.spec.heli && p.y > n.y + 4) && Math.abs(p.y - (n.y - (u.alt || 0))) < (big ? 9 : 4.5) && !p.swim) look('player', p.x, p.z, p.veh ? 1.25 : p.crouch ? 0.5 : 1);
  if (!u.leave) for (const o of G.npcs) { if (o.und || o.hp <= 0 || Math.abs(o.x - n.x) > SR || Math.abs(o.z - n.z) > SR || !canHurt(o) || Math.abs(o.y - (n.y - (u.alt || 0))) > 2) continue; look(o, o.x, o.z, 0.8); }
  C.sort((a, b) => a.s - b.s); let best = null; for (let i = 0; i < C.length && i < 3; i++) { const o = tpos(C[i].o); if (C[i].d < 1.6 || u.alt > 5 /* 在天上：從屋頂上面看得到 */ || !W.segHit(n.x, n.z, o.x, o.z)) { best = C[i]; break; } }
  const was = u.tgt; u.tgt = best ? best.o : null;
  if (best) { const o = tpos(best.o); u.seen = { x: o.x, z: o.z, t: G.t }; if (!was && !(u.alT > G.t)) { u.alT = G.t + 9; if (!big) snd(u.fem ? 'alertf' : 'alert1', n, { v: 0.55 }); u.groanT = R(2, 5); } }
  else { if (u.seen && G.t - u.seen.t > 14) u.seen = null; let h = null, hd = 1e9; for (const q of UD.noises) { if (G.t - q.t > 4) continue; const d = hyp(q.x - n.x, q.z - n.z); if (d < q.r * (big ? 1.3 : 1) && d < hd) { hd = d; h = q; } } if (h && (!u.seen || h.t > u.seen.t + 1)) { const e = Math.min(6, hd * 0.2); u.seen = { x: h.x + R(-e, e), z: h.z + R(-e, e), t: G.t, heard: true }; u.path = null; } }
}

/* ================= 一般殭屍 ================= */
function zombie(n, u, dt) {
  const r = u.rig, p = P(); let sp = 0; u.cd -= dt; r.alert = 0; r.look = null;
  if (u.push && u.push.t > 0) { u.push.t -= dt; const k = dt * Math.max(0, u.push.t / u.push.T); n.x += u.push.x * k; n.z += u.push.z * k; W.collide(n, u.rad); if (u.push.t > 0.12) { u.atk = null; return 0; } } // 被推開：越來越慢，踉蹌幾步
  if ((u.senseT -= dt) <= 0) { u.senseT = R(0.35, 0.7) * (u.far ? 2 : 1); sense(n, u); }
  if (u.st === 'hold') return holdTick(n, u, dt);
  const crawl = r.mode === 'crawl', t = u.tgt && canHurt(u.tgt) ? u.tgt : null;
  if (t) {
    const o = tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? vehDist(n, veh) : hyp(o.x - n.x, o.z - n.z), dy = reach(n, t), f = Math.abs(U.angDiff(n.yaw, Math.atan2(o.x - n.x, o.z - n.z)));
    r.alert = 1; r.look = { x: o.x, y: o.y + (t !== 'player' && o.state === 'down' ? 0.2 : 1.5), z: o.z };
    if (u.atk) sp = zAttack(n, u, dt, t, o, veh, d, dy);
    else if (d < (crawl ? 1.15 : veh ? 0.95 : 1.45) && f < 0.8 && u.cd <= 0 && !(r.act && r.act.k === 'stagger') && Math.abs(dy) < 2.2 && !(t === 'player' && UD.pT > G.t - 0.45 && UD.pT <= G.t)) { /* 圍上來一大群：輪流出手，不會同一瞬間全部咬下去 */
      const down = t !== 'player' && o.state === 'down', busy = t === 'player' ? UD.hold || UD.safeT > G.t || G.busy : o.undHeld > G.t, k = crawl ? 'ankle' : veh || busy || Math.abs(dy) > 0.9 || Math.random() < 0.36 ? 'swipe' : 'grab';
      u.atk = { k: down && !crawl ? 'swipe' : k, done: false }; r.play(u.atk.k, k === 'grab' ? 1.15 : k === 'ankle' ? 1.2 : 1.0, { side: Math.random() < 0.5 ? 1 : -1 });
    if (t === 'player') UD.pT = G.t;
    } else if (d > (crawl ? 0.85 : veh ? 0.75 : t === 'player' ? ring(n, u, d) : 0.95)) sp = walk(n, u, o.x, o.z, u.sp * (d < 2.4 ? 1.25 : 1.12) * (crawl ? 0.62 : 1 - r.hurtLeg * 0.3), dt);
    else n.yaw = U.angLerp(n.yaw, Math.atan2(o.x - n.x, o.z - n.z), dt * 2.5);
  } else {
    u.atk = null; if (u.st === 'feed') return feedTick(n, u, dt);
    if (u.seen) { r.alert = u.seen.heard ? 0.3 : 0.6; const d = hyp(u.seen.x - n.x, u.seen.z - n.z); if (d < 1.4) { u.seen = null; if (r.mode === 'stand') r.play('sniff', 2.2); u.idleT = 2; } else sp = walk(n, u, u.seen.x, u.seen.z, u.sp * (crawl ? 0.6 : 1), dt); }
    else if (u.leave) sp = walk(n, u, n.x * 2 - p.x, n.z * 2 - p.z, u.sp * (crawl ? 0.6 : 1), dt);
    else if ((u.idleT = (u.idleT || 0) - dt) > 0) sp = 0;
    else { // 沒事：沿著街慢慢晃，走一段停一下
      if (!u.wander || hyp(u.wander.x - n.x, u.wander.z - n.z) < 1.5 || (u.wander.t -= dt) < 0 || u.bar > G.t) { const a = n.yaw + R(-1.1, 1.1) + (u.bar > G.t ? PI : 0), d = R(8, 20), c = W.curbNear(n.x + sin(a) * d, n.z + cos(a) * d, 26, R(-1.4, 1.6)); u.wander = { x: c.x, z: c.z, t: R(10, 22) }; u.bar = 0; if (Math.random() < 0.45) u.idleT = R(1.5, 5); }
      sp = walk(n, u, u.wander.x, u.wander.z, u.sp * (crawl ? 0.5 : 0.82), dt);
    }
  }
  return sp;
}
function vehDist(n, v) { const fx = sin(v.yaw), fz = cos(v.yaw), dx = n.x - v.x, dz = n.z - v.z, lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx, ez = Math.max(0, Math.abs(lz) - v.spec.len / 2), ex = Math.max(0, Math.abs(lx) - v.spec.wid / 2); return hyp(ex, ez); }
function zAttack(n, u, dt, t, o, veh, d, dy) {
  const r = u.rig, a = u.atk, A = r.act; if (!A || A.k !== a.k) { u.atk = null; u.cd = R(0.5, 1.2); return 0; }
  const hitU = a.k === 'grab' ? 0.4 : a.k === 'ankle' ? 0.45 : 0.54; let sp = 0; n.yaw += clamp(U.angDiff(n.yaw, Math.atan2(o.x - n.x, o.z - n.z)), -dt * 1.6, dt * 1.6) * (A.u < hitU ? 1 : 0.2);
  if (a.k === 'grab' && A.u > 0.16 && A.u < 0.5 && d > 0.75) sp = walk(n, u, o.x, o.z, 1.9, dt); // 往前撲一步
  if (a.k === 'swipe' && r.mode === 'stand' && A.u > 0.3 && A.u < 0.58 && d > 0.85) sp = walk(n, u, o.x, o.z, 1.1, dt); // 揮手的時候跟著踏出去
  if (a.done || A.u < hitU) return sp; a.done = true; const f = Math.abs(U.angDiff(n.yaw, Math.atan2(o.x - n.x, o.z - n.z))); u.cd = R(0.7, 1.7);
  if (veh && veh.type !== 'scooter') { if (d < 1.1) { E.damageVeh(veh, veh.spec.turret ? 0 : 7, false); Sfx.punch(0.55); FX.part(n.x + sin(n.yaw) * 0.7, n.y + 1, n.z + cos(n.yaw) * 0.7, 'spark', 2, 2); G.shake = Math.max(G.shake, 0.12); } return sp; }
  if (d > (a.k === 'ankle' ? 1.25 : 1.38) || f > 1 || Math.abs(dy) > (a.k === 'swipe' ? 1.5 : 1.05)) return sp; // 躲開了
  const ux = (o.x - n.x) / (d || 1), uz = (o.z - n.z) / (d || 1);
  if (a.k === 'grab' && !veh) { if (t === 'player' ? !UD.hold && !(UD.safeT > G.t) && !(P().downT > 0) : !(o.undHeld > G.t)) { startHold(n, u, t); return 0; } }
  bite(n, t, a.k === 'ankle' ? 5 : 7, ux, uz, false); return sp;
}
function bite(n, t, dmg, ux, uz, real) {
  const o = tpos(t); if (t === 'player') { if (P().dead) return; G.hurtPlayer(dmg, n); Sfx.punch(0.7); if (real) UD.stats.bite++; }
  else { Sfx.punch(Sfx.vol(o.x, o.z) * 0.8); E.hurtNPC(o, dmg * 1.7, n, 'melee', ux, uz); if (o.hp <= 0) killed(n, o); if (real) UD.stats.bite++; }
  snd(real ? 'bite' : 'scuff', n, { v: real ? 0.75 : 0.5 });
}
/* 抓住咬：玩家走不動，一直按（滑鼠、方向鍵、搖桿）就掙脫；被咬兩下牠自己會鬆開 */
function startHold(n, u, t) { u.st = 'hold'; u.atk = null; u.ht = 0; u.bites = 0; u.htgt = t; u.hlen = t === 'player' ? 1.75 : R(2, 3.2); u.rig.play('hold', 0.78, { loop: true }); if (t === 'player') { UD.hold = { n, k: 0, t: G.t }; camSide(n); UI.sub(heldT(), 1.8); UD.held = (UD.held || 0) + 1; } }
function holdTick(n, u, dt) {
  const t = u.htgt, o = tpos(t), r = u.rig; r.alert = 1; if (!canHurt(t) || (t === 'player' && (P().veh || P().room || !UD.hold || UD.hold.n !== n))) { endHold(n); return 0; }
  u.ht += dt; const dx = o.x - n.x, dz = o.z - n.z, d = hyp(dx, dz) || 1, ux = dx / d, uz = dz / d; n.yaw = U.angLerp(n.yaw, Math.atan2(dx, dz), dt * 8); const w = (0.64 + (t === 'player' ? 0.16 * sat(UD.hold.k) : 0)) * r.s; if (d > 1.9) { endHold(n); return 0; } n.x += ux * (d - w) * Math.min(1, dt * 7); n.z += uz * (d - w) * Math.min(1, dt * 7); r.look = { x: o.x, y: o.y + 1.45, z: o.z };
  if (t !== 'player') { o.undHeld = G.t + 0.25; o.undBy = n; }
  const nb = 0.6 + u.bites * 0.75; if (u.ht > nb && u.ht < u.hlen) { u.bites++; const m = r.pt('head', _a); bite(n, t, t === 'player' ? 8 : 10, ux, uz, true); if (t !== 'player') { const V = VF(); if (V && V.puff && !isReal(o)) V.puff('mist', { x: m.x + ux * 0.1, y: m.y - 0.05, z: m.z + uz * 0.1, life: 0.35, s0: 0.08, s1: 0.3, a0: 0.5, a1: 0, c0: 0x8a1210, c1: 0x5a0b0a }); } }
  if (u.ht > u.hlen || (t !== 'player' && !alive(o))) endHold(n); return 0;
}
function endHold(n, shoved) {
  const u = n.und; if (u.st !== 'hold') { if (UD.hold && UD.hold.n === n) UD.hold = null; return; } const t = u.htgt; u.st = 'wander'; u.htgt = null; u.cd = R(1.1, 2); if (u.rig.act && u.rig.act.k === 'hold') u.rig.act = null;
  if (UD.hold && UD.hold.n === n) { UD.hold = null; UD.safeT = G.t + 1.5; if (shoved) UD.shove = { t: G.t, n }; }
  if (shoved && n.hp > 0) { u.rig.play('stagger', 0.8, { back: 1, pow: 1.1 }); u.stagT = G.t + 0.9; u.push = { x: -sin(n.yaw) * 4, z: -cos(n.yaw) * 4, t: 0.6, T: 0.6 }; } if (t && t !== 'player') { t.undHeld = 0; if (!alive(t) && n.hp > 0 && u.rig.mode === 'stand') feed(n, u, t); } // 咬死了：蹲下去啃
}
/* 被抓住的時候鏡頭慢慢繞到側面，才看得到牠在咬、自己在推（不然整隻被玩家的背擋住）；第一人稱是轉過去面對牠。結束後轉回來；滑鼠照樣可以動 */
const fpv = () => G.fpv && G.fpv.active && G.fpv.active();
function camSide(n) {
  const p = P(), c = G.cam; if (!c) return; const a = Math.atan2(n.x - p.x, n.z - p.z), rel = U.angDiff(a, c.yaw), ab = Math.abs(rel); UD.camOff = UD.camOff || { o: 0, w: 0 }; if (fpv()) { UD.camOff.w = UD.camOff.o - rel; UD.camOff.fp = true; return; } UD.camOff.fp = false; if (ab > 0.75 && ab < 2.2) { UD.camOff.w = UD.camOff.o; return; }
  const want = ab >= 2.2 ? 2 : 1.05, room = s => { const y = a + s * want; return W.rayHit(p.x, p.y + 1.6, p.z, -sin(y), 0.2, -cos(y), 5, true); }, r1 = room(1), r2 = room(-1), s = Math.abs(r1 - r2) > 0.8 ? (r1 > r2 ? 1 : -1) : rel >= 0 ? 1 : -1; UD.camOff.w = UD.camOff.o + s * want - rel;
}
function camBack(dt) { const o = UD.camOff; if (!o || !G.cam) return; if (!UD.hold && !(UD.shove && G.t - UD.shove.t < 0.75)) { if (o.fp) { o.o = o.w = 0; return; } o.w = 0; } const q = o.o + (o.w - o.o) * (1 - Math.exp(-dt * (o.w ? 7 : 3.5))); if (Math.abs(q - o.o) < 1e-5) { if (!o.w) o.o = 0; return; } G.cam.yaw += q - o.o; o.o = q; }
/* 被抓住的玩家：走不動；按鍵、推搖桿累積到滿就把牠推開 */
function playerHeld(dt) {
  const h = UD.hold, p = P(); if (!h) { const s = UD.shove; if (s && (p.dead || p.veh || p.downT > 0 || G.t - s.t > 0.55)) UD.shove = null; else if (s && p.h) { const u = (G.t - s.t) / 0.55; p.vx = (p.vx || 0) * 0.6; p.vz = (p.vz || 0) * 0.6; if (alive(s.n)) p.yaw = U.angLerp(p.yaw, Math.atan2(s.n.x - p.x, s.n.z - p.z), dt * 10); E.pose(p.h, { phase: p.phase || 0, spd: 0, amp: 0, attack: 1 - (0.42 + 0.57 * u), kind: 'shove', habit: false }); p.h.g.rotation.set(0.1 * sin(u * PI), p.yaw, 0); } return; } if (!alive(h.n) || p.dead) { UD.hold = null; return; }
  p.vx = (p.vx || 0) * 0.15; p.vz = (p.vz || 0) * 0.15; if (h.px !== undefined) { p.x += (h.px - p.x) * 0.85; p.z += (h.pz - p.z) * 0.85; } h.px = p.x; h.pz = p.z;
  let k = 0; for (const c in Input.pressed) if (Input.pressed[c]) k += 0.19; for (const b in Input.mpressed) if (Input.mpressed[b]) k += 0.2; if (p.h && !p.dead && !(p.downT > 0)) { p.yaw = U.angLerp(p.yaw, Math.atan2(h.n.x - p.x, h.n.z - p.z), dt * 7); if (h.beast && p.y - surf(p.x, p.z) > 0.35) liftPose(p); /* 被觸手舉到半空：手腳亂踢掙扎 */ else { E.pose(p.h, { phase: G.t * 5, spd: 0, amp: 0, attack: 1 - (0.36 + 0.025 * sin(G.t * 10) + 0.045 * sat(h.k)), kind: 'shove', habit: false }); p.h.g.rotation.set(-0.07 + 0.06 * sin(G.t * 9), p.yaw + 0.13 * sin(G.t * 11), 0.05 * sin(G.t * 7)); } } const mv = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(c => Input.keys[c]) || Input.axis; h.k += k + (mv ? dt * 0.55 : 0) - dt * 0.06; G.shake = Math.max(G.shake, 0.1);
  if (h.k >= 1) { UD.broke = (UD.broke || 0) + 1; endHold(h.n, true); Sfx.punch(0.8); }
}
/* 咬死人：蹲在旁邊啃一陣子；死掉的人過一會兒可能爬起來 */
function killed(n, o) {
  const u = n.und; o.found = true; /* 被咬死的人：路人看到會怕，但不會報警說是玩家做的 */ if (UD.inf.length < 5 && !o.mission && !isReal(o) && o.type !== 'undead' && (o.type === 'civ' || o.type === 'cop' || o.type === 'gang') && Math.random() < (UD.infK === undefined ? 0.55 : UD.infK)) UD.inf.push({ n: o, t: G.t + R(6, 11) });
  if (!u.big && u.rig.mode === 'stand' && u.st !== 'hold') feed(n, u, o);
}
function feed(n, u, o) { u.st = 'feed'; u.feedT = R(5, 10); u.feedO = { x: o.x, z: o.z }; u.atk = null; }
function feedTick(n, u, dt) {
  const r = u.rig, q = u.feedO, d = hyp(q.x - n.x, q.z - n.z); u.feedT -= dt; if (u.feedT <= 0 || u.seen && !u.seen.heard && G.t - u.seen.t < 0.3) { u.st = 'wander'; if (r.mode === 'feed') r.setMode('stand', 0.8); return 0; }
  if (d > 0.85 && r.mode !== 'feed') return walk(n, u, q.x, q.z, u.sp, dt); if (r.mode !== 'feed') r.setMode('feed', 0.8); n.yaw = U.angLerp(n.yaw, Math.atan2(q.x - n.x, q.z - n.z), dt * 3); if ((u.chT = (u.chT || 0) - dt) <= 0) { u.chT = R(0.9, 1.7); snd('chew', n, { v: 0.35, far: 14 }); } return 0;
}
function infect() { // 被咬死的人變成殭屍：屍體抽搐，接著換成殭屍從地上爬起來
  for (let i = UD.inf.length - 1; i >= 0; i--) {
    const q = UD.inf[i], o = q.n; if (o.removed || o.hp > 0 || !active() || !dark()) { UD.inf.splice(i, 1); continue; } if (G.t < q.t - 1.6) continue;
    if (G.t < q.t) { o.yaw += R(-0.05, 0.05); if (!q.s) { q.s = true; US && US.play('bone', o.x, o.z, { v: 0.5 }); } continue; }
    UD.inf.splice(i, 1); const fem = o.h && o.h.look && o.h.look.female, L = UM.KINDS.filter(k => UM.ready(k) && !!FEM[k] === !!fem), id = pick(L.length ? L : UM.KINDS.filter(k => UM.ready(k))); if (!id || UD.count() >= UD.max() || UD.nearReal(o.x, o.z, SAFE.walk)) continue;
    const z = UD.make(id, o.x, o.z, o.yaw, { lie: 0.3 }); if (!z) continue; const V = VF(); if (V && V.puff) for (let k = 0; k < 6; k++) V.puff('mist', { x: o.x + R(-0.4, 0.4), y: o.y + 0.25, z: o.z + R(-0.4, 0.4), vy: 0.3, life: 0.8, s0: 0.3, s1: 0.9, a0: 0.4, a1: 0, c0: 0x2c1210, c1: 0x120606 });
    z.y = o.y; E.removeNPC(o); UD.stats.turned++; snd(z.und.fem ? 'alertf' : 'alert1', z, { v: 0.6 });
  }
}
/* 倒地 → 趴著／坐著 → 蹲起來 → 站起來；腿斷了就用爬的 */
function downTick(n, u, dt) {
  const r = u.rig; if (r.mode === 'rag') {
    if (!u.flop && r.rag && r.rag.hit > 1.5) { u.flop = true; snd('flop', n, { v: 0.6 }); } n.x = r.p[0]; n.z = r.p[2]; n.y = surf(n.x, n.z); u.downT -= dt; if (u.downT > 0 || !(r.frozen || r.rag.still > 0.25 || r.rag.t > 3.5)) return 0;
    const L = r.lying(); n.yaw = L.yaw; const k = L.up ? 0.2 : 0.42; n.x += sin(L.yaw) * k * r.s; n.z += cos(L.yaw) * k * r.s; r.yaw = r.lyaw = L.yaw; r.x = n.x; r.z = n.z; r.trail = L.yaw; snd('bone', n, { v: 0.45, far: 20 }); snd(u.fem ? 'groanf' : 'groan2', n, { v: 0.4 });
    if (u.broken) { r.setMode('crawl', 0.9); u.st = 'wander'; n.state = 'und'; u.cd = 1.2; return 0; } u.upK = L.up ? 'sit' : 'prone'; r.setMode(u.upK, 0.7); u.upT = 0; return 0;
  }
  u.upT += dt; if (u.upK === 'sit' || u.upK === 'prone') { if (u.upT > 0.85) { u.upT = 0; u.upK = 'crouch'; r.setMode('crouch', 0.8); } } else if (u.upT > 0.9) { r.setMode('stand', 0.85); u.st = 'wander'; n.state = 'und'; u.cd = 0.9; u.upK = null; u.senseT = 0; }
  return 0;
}
function playTick(n, u, dt) { // 躺在地上裝死：有人走近才爬起來
  const p = P(), r = u.rig; u.playT -= dt; const d = hyp(p.x - n.x, p.z - n.z); if (u.playT > 0 && (d > 4.2 || p.dead || p.veh && Math.abs(p.veh.speed) > 6)) return 0;
  u.st = 'down'; u.upK = r.mode; u.upT = 0.4; snd('bone', n, { v: 0.5 }); snd(u.fem ? 'alertf' : 'groan3', n, { v: 0.55 }); if (u.broken) { r.setMode('crawl', 0.9); u.st = 'wander'; n.state = 'und'; } return 0;
}

/* ================= 大型怪物 ================= */
const H2 = { brute: '胸口裂開時，打裡面那顆心臟！', stilt: '打牠肚子前面那個酸囊！' };
function stun(n, u, t) { u.atk = null; u.stunT = Math.max(u.stunT || 0, t); u.rig.play('kneel', t); snd(u.id === 'brute' ? 'bgrunt' : 'shriek', n, { v: 0.9, must: true, far: 60 }); }
function bossHurt(n, u, dmg, by, kind, part, hx, hy, hz, dx, dz) {
  if (u.beast && G.beasts) return G.beasts.hurt(n, u, dmg, by, kind, part, hx, hy, hz, dx, dz); /* 第二批怪物（beasts.js） */
  const r = u.rig, I = UM.I, car = kind === 'car'; if (n.air) { n.air = false; n.vx = n.vy = n.vz = 0; n.y = surf(n.x, n.z); } let weak = part === 'weak'; const open = u.id === 'stilt' ? !r.burst : r.S[I.x1] > 0.45; if (weak && !open) weak = false;
  dmg *= weak ? (u.id === 'brute' ? 3.4 : 2.4) : part === 'head' ? 0.55 : part === 'torso' ? (u.id === 'brute' ? 0.6 : 0.85) : 0.6; if (car) dmg *= u.stunT > 0 ? 1 : 0.8;
  n.hp -= dmg; n.hitT = 1; u.hot = Math.min(weak ? 0.5 : 0.1, u.hot + (weak ? 0.3 : 0.05)); u.woke = true; u.lastHit = G.t; r.pulse = weak ? 1 : r.pulse; r.react(part, dx, dz, clamp(dmg / 40, 0.3, 1.8)); bleed(n, hx, hy, hz, dx, dz, Math.min(90, dmg), true); if (kind === 'gun' && u.hitTick === G.tickN) wound(n, hx, hy, hz, dx, dz);
  if (n.hp <= 0) return bossDie(n, u, by, dx, dz);
  if (weak) { u.weakN += dmg; if (!(u.oT > G.t)) { u.oT = G.t + 0.9; snd(u.id === 'brute' ? 'bgrunt' : 'shriek', n, { v: 0.8, r: 1.15, must: true, far: 50 }); }
    if (u.weakN > (u.id === 'brute' ? 520 : 330) && !(u.stunT > 0)) { u.weakN = 0; if (u.id === 'stilt') { r.burst = true; u.regrow = G.t + 14; const s = r.at('sac', [0, 2.56, 0.13], _a); snd('burst', n, { v: 1, must: true, far: 50 }); acidFx(s.x, s.y, s.z, 22, 3.2); for (let i = 0; i < 3; i++) pool(n.x + R(-1.8, 1.8), n.z + R(-1.8, 1.8), R(0.9, 1.4)); stun(n, u, 3.2); } else stun(n, u, 3.4); UD.stuns = (UD.stuns || 0) + 1; } }
  else if (dmg > 130 && !(u.stunT > 0) && !(u.stT > G.t)) { u.stT = G.t + 5; stun(n, u, 1.1); }
}
function bossDie(n, u, by, dx, dz) {
  const r = u.rig; n.hp = 0; n.deadT = 0; n.state = 'dead'; u.st = 'dead'; u.atk = null; u.flop = false; r.ragdoll({ vx: dx * 1.1, vy: 0.2, vz: dz * 1.1, buckle: u.id === 'brute' ? 0.9 : 0.4, high: 0.4 }); snd(u.id === 'brute' ? 'broar' : 'shriek', n, { v: 1, r: 0.72, must: true, far: 80 }); u.poolAt = { t: 1.2, big: true };
  UI.banner(NAME[u.id] + '倒下了', by === 'player' ? '附近暫時安靜了一點' : '', '#b7e08a', 3.5); smallBan(); bossBar(null); if (by === 'player' && !u.burn) { UD.big++; UD.kills++; UD.stats.kills++; const a = R(0, 6.28), at = (k, b, o) => { let x = n.x, z = n.z; for (let i = 0; i < 9; i++) { const q = { x: n.x + cos(b + i * 0.7) * 2.7, z: n.z + sin(b + i * 0.7) * 2.7 }; if (W.hitsSolid(q.x, q.z, 0.4) || G.pickups.some(m => hyp(m.x - q.x, m.z - q.z) < 1.2)) continue; x = q.x; z = q.z; break; } E.spawnPickup(k, x, z, Object.assign({ ttl: 90 }, o)); }; at('money', a, { amount: U.randi(1500, 3200) }); at('health', a + 2.1); at('armor', a + 4.2); UD.stats.drops += 3; }
}
function boss(n, u, dt) {
  const r = u.rig, p = P(); let sp = 0; u.cd -= dt; r.alert = 0; r.look = null; if ((u.senseT -= dt) <= 0) { u.senseT = R(0.3, 0.5); sense(n, u); } bossVeh(n, u, dt); if (r.burst && G.t > u.regrow) r.burst = false;
  if (u.stunT > 0) { u.stunT -= dt; return 0; } const t = u.tgt && canHurt(u.tgt) ? u.tgt : null; u.roarT = (u.roarT === undefined ? R(9, 16) : u.roarT) - dt;
  if (u.atk) return bossAtk(n, u, dt, t);
  if (t) {
    const o = tpos(t), veh = t === 'player' ? p.veh : null, d = veh ? vehDist(n, veh) : hyp(o.x - n.x, o.z - n.z), a = U.angDiff(n.yaw, Math.atan2(o.x - n.x, o.z - n.z)), f = Math.abs(a), dy = reach(n, t); r.alert = 1; r.look = { x: o.x, y: o.y + 1.2, z: o.z }; const go = (k, dur, x) => { u.atk = Object.assign({ k, t: 0, t0: t }, x); r.play(k, dur, { side: x && x.side || 1 }); };
    if (u.id === 'brute') {
      if (u.roarT <= 0 && f < 1.2 && d > 2) { u.roarT = R(11, 17); go('roar', 2.6); snd('broar', n, { v: 1.1, must: true, far: 90 }); NOI(n.x, n.z, 40); if (!u.hint && d < 45) { u.hint = true; UI.sub(H2.brute, 4); } return 0; }
      if (u.cd <= 0 && f < 0.75 && d < 4.3) { const side = a > 0 ? 1 : -1; if (veh || d < 2.4 || Math.random() < 0.45) { go('sweep', 1.75, { side }); u.cd = R(1.6, 2.8); } else { go('slam', 2.1); u.cd = R(2.2, 3.6); } snd('bgrunt', n, { v: 0.8, must: true, far: 45 }); return 0; }
      if (d > 2.3) sp = walk(n, u, o.x, o.z, u.sp * 1.25, dt); else n.yaw += clamp(a, -dt * 1.1, dt * 1.1);
    } else {
      u.spitT -= dt; const far = d > 5.2;
      if (u.spitT <= 0 && !r.burst && far && d < 30 && f < 0.5 && !W.segHit(n.x, n.z, o.x, o.z) && !UD.nearReal(o.x, o.z, 9)) { u.spitT = R(3.6, 5.6); go('spit', 1.7); snd('rattle', n, { v: 0.8, must: true, far: 45 }); if (!u.hint && d < 45) { u.hint = true; UI.sub(H2.stilt, 4); } return 0; }
      if (u.cd <= 0 && d < 3.7 && f < 0.8 && Math.abs(dy) < 3.4) { go('stab', 1.45, { side: a > 0 ? 1 : -1 }); u.cd = R(1.1, 2.1); snd('rattle', n, { v: 0.7, far: 30 }); return 0; }
      if (u.roarT <= 0) { u.roarT = R(12, 20); snd('shriek', n, { v: 0.9, must: true, far: 80 }); r.kick('jw', 12); }
      if (d > 3) sp = walk(n, u, o.x, o.z, u.sp * (d > 13 ? 1.3 : d > 7.5 && !r.burst ? 0.7 : 1), dt); /* 吐酸液的空檔也慢慢逼近，不會定住不動 */ else n.yaw += clamp(a, -dt * 1.2, dt * 1.2);
    }
  } else if (u.leave) sp = walk(n, u, n.x * 2 - p.x, n.z * 2 - p.z, u.sp * 1.2, dt);
  else { if (!u.seen && !p.dead && !p.room && hyp(p.x - n.x, p.z - n.z) < 130 && !UD.nearReal(p.x, p.z, SAFE.big + 4) && (u.prowl = (u.prowl || 0) - dt) <= 0) { u.prowl = R(8, 14); u.seen = { x: p.x + R(-14, 14), z: p.z + R(-14, 14), t: G.t, heard: true }; } // 會慢慢往玩家這邊晃過來
    const q = u.seen || u.wander; if (!q || hyp(q.x - n.x, q.z - n.z) < 3) { u.seen = null; const a = n.yaw + R(-1.2, 1.2) + (u.bar > G.t ? PI : 0), c = W.curbNear(n.x + sin(a) * 18, n.z + cos(a) * 18, 40, R(0, 2.5)); u.wander = { x: c.x, z: c.z, t: 30 }; } else sp = walk(n, u, q.x, q.z, u.sp, dt); }
  return sp;
}
const near = (x, z, r, fn) => { for (const o of G.npcs.slice()) { if (o.hp <= 0 || o.removed || o.indoor || o.type === 'giver' || isReal(o) || (o.und && o.und.big)) continue; const d = hyp(o.x - x, o.z - z); if (d < r && Math.abs(o.y - surf(x, z)) < 2.5) fn(o, d); } };
function fling(o, dx, dz, v, vy, dmg, n) { if (o.mission) return; o.vx = dx * v; o.vz = dz * v; o.vy = vy; o.air = true; o.y += 0.05; o.undHeld = 0; E.hurtNPC(o, dmg, n, 'car'); if (o.hp <= 0 && !o.und) killed(n, o); }
function shoveCar(v, dx, dz, sp, dmg) { if (v.spec.turret || (v.spec.heli && v.y > 1.5)) { E.damageVeh(v, dmg * 0.2, false); return; } const big = v.spec.big; E.damageVeh(v, dmg, false); if (v.dead) return; if (v.type === 'scooter' && E.knockScooter) { E.knockScooter(v, dx, dz, sp * 1.4, false); return; } v.vdir = Math.atan2(dx, dz); v.speed = big ? sp * 0.35 : sp; v.slideT = 0.8; v.und = { w: big ? 0 : R(1.6, 3) * (Math.random() < 0.5 ? -1 : 1), t: 0.7 }; if (v.driver === 'player') G.shake = 1; }
function bossAtk(n, u, dt, t) {
  const r = u.rig, a = u.atk, A = r.act, p = P(); r.alert = 1; if (!A || A.k !== a.k) { u.atk = null; return 0; } const o = t && tpos(t), fx = sin(n.yaw), fz = cos(n.yaw);
  if (o) { r.look = { x: o.x, y: o.y + 1, z: o.z }; const k = A.u < (a.k === 'spit' ? 0.56 : a.k === 'sweep' ? 0.42 : 0.5) ? 1.2 : 0.1; n.yaw += clamp(U.angDiff(n.yaw, Math.atan2(o.x - n.x, o.z - n.z)), -dt * k, dt * k); }
  const at = { slam: 0.6, sweep: 0.55, stab: 0.57, spit: 0.6, roar: 0.2 }[a.k]; if (a.done || A.u < at) return 0; a.done = true; const V = VF(), dP = hyp(p.x - n.x, p.z - n.z);
  if (a.k === 'roar') { G.shake = Math.max(G.shake, 0.5 * sat(1 - dP / 40)); scare(n, 34); return 0; }
  if (a.k === 'slam') {
    const x = n.x + fx * 2.7, z = n.z + fz * 2.7, RR = 4.4; Sfx.boom(Sfx.vol(x, z) * 0.9); snd('flop', n, { v: 1, must: true, far: 60, r: 0.6 }); G.shake = Math.max(G.shake, 1.1 * sat(1 - hyp(p.x - x, p.z - z) / 30)); NOI(x, z, 30);
    if (V && V.puff) { const N = low() ? 10 : 22; for (let i = 0; i < N; i++) { const q = i / N * 6.283 + R(0, 0.3), s = R(2.5, 6); V.puff('dust', { x: x + cos(q) * 0.7, y: 0.25, z: z + sin(q) * 0.7, vx: cos(q) * s, vy: R(0.3, 1.5), vz: sin(q) * s, life: R(0.7, 1.4), s0: 0.5, s1: R(1.4, 2.4), a0: 0.5, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 2.6 }); } V.decal('scorch', x, 0, z, { size: 2.1, life: 45, alpha: 0.55 }); V.decal('ring', x, 0, z, { size: 0.5, grow: 4.4, ringT: 0.45, alpha: 0.5 }); } FX.part(x, 0.3, z, 'smoke', 5, 3);
    if (!p.dead && !p.veh && Math.abs(p.y - n.y) < 1.6) { const dx = p.x - x, dz = p.z - z, d = hyp(dx, dz); if (d < RR) { const k = 1 - d / RR; G.hurtPlayer(6 + 14 * k, n); if (!p.dead) { G.throwPlayer(dx / (d || 1), dz / (d || 1), 3 + 5 * k); UI.sub('被震飛了！離牠的拳頭遠一點', 2); } } }
    near(x, z, RR, (m, d) => { if (m === n) return; const k = 1 - d / RR; fling(m, (m.x - x) / (d || 1), (m.z - z) / (d || 1), 3 + 5 * k, 3.4 + 3 * k, 22 + 60 * k, n); });
    for (const v of G.vehicles.slice()) { const d = vehDist({ x, z }, v); if (d < RR * 0.75 && !v.removed && (v.y || 0) < 2) { const dl = hyp(v.x - x, v.z - z) || 1; shoveCar(v, (v.x - x) / dl, (v.z - z) / dl, 5 * (1 - d / RR) + 1.5, 150 * (1 - d / RR) + 30); } }
  } else if (a.k === 'sweep') {
    const RR = 4.5, sd = r.act.side || 1, lx = cos(n.yaw) * sd, lz = -sin(n.yaw) * sd; Sfx.swing(); snd('scuff', n, { v: 0.9, r: 0.5 }); const test = (x, z) => { const dx = x - n.x, dz = z - n.z, d = hyp(dx, dz); return d < RR && (dx * fx + dz * fz) / (d || 1) > -0.15; }, hx = fx * 0.75 - lx * 0.8, hz = fz * 0.75 - lz * 0.8, hl = hyp(hx, hz); // 從這一側掃到另一側，被掃到的往那邊飛
    if (!p.dead && !p.veh && test(p.x, p.z) && p.y - n.y < 2.4) { G.hurtPlayer(10, n); if (!p.dead) { G.throwPlayer(hx / hl, hz / hl, 8); UI.sub('被一掌掃飛了！', 2); } Sfx.punch(1.2); }
    near(n.x, n.z, RR, m => { if (m !== n && test(m.x, m.z)) fling(m, hx / hl, hz / hl, R(7, 10), R(4, 6), R(45, 80), n); });
    for (const v of G.vehicles.slice()) { if (v.removed || (v.y || 0) > 2 || vehDist(n, v) > 3.1) continue; const dx = v.x - n.x, dz = v.z - n.z, d = hyp(dx, dz) || 1; if ((dx * fx + dz * fz) / d < -0.1) continue; shoveCar(v, hx / hl * 0.7 + dx / d * 0.5, hz / hl * 0.7 + dz / d * 0.5, 9, 110); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x - dx / d, 0.9, v.z - dz / d, 'spark', 10, 5); UD.swept = (UD.swept || 0) + 1; if (v.ai && !v.tow) v.ai.stuck = 0; }
    G.shake = Math.max(G.shake, 0.4 * sat(1 - dP / 15));
  } else if (a.k === 'stab') {
    Sfx.swing(); if (o && t) { const d = t === 'player' && p.veh ? vehDist(n, p.veh) : hyp(o.x - n.x, o.z - n.z), f = (o.x - n.x) * fx + (o.z - n.z) * fz; if (d < 4 && f > 0) { const ux = (o.x - n.x) / (d || 1), uz = (o.z - n.z) / (d || 1); if (t === 'player') { if (p.veh && p.veh.type !== 'scooter') { E.damageVeh(p.veh, 35, false); Sfx.crash(0.6); } else { G.hurtPlayer(16, n); Sfx.punch(1); p.vx = (p.vx || 0) + ux * 4; p.vz = (p.vz || 0) + uz * 4; } } else { E.hurtNPC(o, 45, n, 'melee', ux, uz); if (o.hp <= 0) killed(n, o); } snd('bite', n, { v: 0.6 }); } }
  } else if (a.k === 'spit' && o) spit(n, u, o);
  return 0;
}
/* 大型怪物附近的路人全部嚇跑 */
function scare(n, r) { for (const o of G.npcs) if (o.type === 'civ' && !o.und && hyp(o.x - n.x, o.z - n.z) < r) flee(o, n); }

/* ================= 酸液 ================= */
let GB = null, PM = null;
function acidBase(N, D) { // 一灘酸液：邊緣表面張力鼓起來、有反光，裡面一團濃一團淡，外圍幾滴濺出去的
  const S = [], F = new Float32Array(N * N); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + R(-0.25, 0.25), d = R(34, 74); S.push([128 + cos(a) * d, 128 + sin(a) * d, R(15, 36)]); } S.push([128, 128, 62]); for (let i = 0; i < 16; i++) { const a = R(0, 6.283), d = R(86, 119); S.push([128 + cos(a) * d, 128 + sin(a) * d, R(1.8, 6.5)]); }
  const k0 = 256 / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * k0, y = j * k0, w = 3.5 * sin(y * 0.09 + 1) + 2 * sin(x * 0.17), v = 3 * cos(x * 0.1) + 2 * sin(y * 0.19); let f = 0; for (const s of S) { const q = ((x + w - s[0]) ** 2 + (y + v - s[1]) ** 2) / (s[2] * s[2]); if (q < 4) f += (1 - q / 4) ** 2; } F[j * N + i] = f; }
  const H = f => 1 - Math.exp(-Math.max(0, f - 0.4) * 7); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const f = F[j * N + i], k = (j * N + i) * 4; if (f < 0.38) { D[k] = 70; D[k + 1] = 80; D[k + 2] = 18; D[k + 3] = 0; continue; } const x = i * k0, y = j * k0, gx = H(F[j * N + Math.min(N - 1, i + 1)]) - H(F[j * N + Math.max(0, i - 1)]), gy = H(F[Math.min(N - 1, j + 1) * N + i]) - H(F[Math.max(0, j - 1) * N + i]);
    const q = 1 / hyp(gx * 5, gy * 5, 1), li = (gx * 5 * 0.55 + gy * 5 * 0.6) * q + 0.58 * q, sp = Math.pow(Math.max(0, li * 0.75 + q * 0.28), 14), n = 0.5 + 0.27 * sin(x * 0.07 + 2.2 * sin(y * 0.05 + sin(x * 0.04) * 2)) + 0.23 * sin(y * 0.11 + 1.8 * sin(x * 0.06)), dp = sat((f - 0.42) / 0.9), m = 0.42 + 0.3 * n * dp + 0.42 * li;
    D[k] = Math.min(255, (128 + 22 * n) * m + 150 * sp); D[k + 1] = Math.min(255, (142 + 14 * n) * m + 150 * sp); D[k + 2] = Math.min(255, (26 + 14 * n) * m + 95 * sp); D[k + 3] = 255 * sat((f - 0.4) / 0.05) * (0.66 + 0.24 * dp + 0.1 * sp); }
  return F;
}
function acidTex() { // 底圖放大後再畫一串一串的泡泡
  const N = 256, c0 = document.createElement('canvas'), c = document.createElement('canvas'); c0.width = c0.height = N; c.width = c.height = 512; const x0 = c0.getContext('2d'), im = x0.createImageData(N, N), F = acidBase(N, im.data); x0.putImageData(im, 0, 0); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c0, 0, 0, 512, 512);
  for (let g = 0; g < 11; g++) { const a = R(0, 6.283), d = R(10, 170), gx = 256 + cos(a) * d, gy = 256 + sin(a) * d; for (let i = U.randi(3, 9); i > 0; i--) { const r = Math.random() < 0.12 ? R(8, 13) : R(1.6, 6), px = gx + R(-22, 22), py = gy + R(-22, 22); if (!(F[(py * 0.5 | 0) * N + (px * 0.5 | 0)] > 0.6)) continue; const q = x.createRadialGradient(px - r * 0.2, py - r * 0.2, r * 0.2, px, py, r); q.addColorStop(0, 'rgba(60,70,10,.28)'); q.addColorStop(0.72, 'rgba(120,132,40,.3)'); q.addColorStop(0.9, 'rgba(206,214,130,.6)'); q.addColorStop(1, 'rgba(90,100,24,0)'); x.fillStyle = q; x.beginPath(); x.arc(px, py, r, 0, 6.2832); x.fill(); x.fillStyle = 'rgba(250,252,225,.75)'; x.beginPath(); x.arc(px - r * 0.36, py - r * 0.4, Math.max(0.7, r * 0.15), 0, 6.2832); x.fill(); } }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; }
function acidInit() { if (GB) return; GB = []; const g = new THREE.SphereGeometry(0.15, 30, 22), m = new THREE.MeshPhongMaterial({ color: 0x8c9a2a, emissive: 0x1e240a, specular: 0xf2f6c8, shininess: 110, transparent: true, opacity: 0.88 }), ps = g.attributes.position, nm = g.attributes.normal; for (let i = 0; i < ps.count; i++) { const x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i), t = z < 0 ? 1 + z * 2.2 : 1, k = 1 + 0.07 * sin(x * 24 + 1) * cos(y * 21) + 0.04 * sin(z * 30 + x * 12); ps.setXYZ(i, x * k * t, y * k * t, z * k * (z < 0 ? 1.9 : 1)); } g.computeVertexNormals(); void nm; /* 前圓後尖的水滴形，尾巴拖在後面 */ for (let i = 0; i < 6; i++) { const q = new THREE.Mesh(g, m); q.visible = false; G.scene.add(q); GB.push(q); }
  const tx = acidTex(), pg = new THREE.PlaneGeometry(2, 2); pg.rotateX(-PI / 2); PM = []; for (let i = 0; i < 7; i++) { const q = new THREE.Mesh(pg, new THREE.MeshPhongMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, emissive: 0x2a3010, emissiveMap: tx, specular: 0x4c5230, shininess: 120 })); q.visible = false; q.renderOrder = 3; G.scene.add(q); PM.push(q); } }
function acidFx(x, y, z, n, v) { const V = VF(); if (!V || !V.puff) return; n = Math.round(n * (low() ? 0.5 : 1)); for (let i = 0; i < n; i++) { const z0 = R(0.02, 0.06); V.puff('blood', { x, y, z, vx: R(-v, v), vy: R(0.5, v), vz: R(-v, v), life: R(0.5, 1), s0: z0, s1: z0 * 0.8, stretch: R(0.3, 0.7), unlit: true, a0: 0.9, a1: 0.75, c0: 0x98a232, c1: 0x7c8626, grav: 9.5, drag: 0.5, ground: true }); } for (let i = 0; i < 4; i++) V.puff('smoke', { x: x + R(-0.4, 0.4), y: y + 0.1, z: z + R(-0.4, 0.4), vy: R(0.3, 0.9), life: R(0.9, 1.7), s0: 0.35, s1: 1.2, a0: 0.2, a1: 0, fadeIn: 0.25, unlit: true, c0: 0x8d9460, c1: 0x6a7050 }); }
function pool(x, z, r) { acidInit(); let q = UD.pools.find(q => q.t >= q.life) || null; if (!q) { if (UD.pools.length >= PM.length) { q = UD.pools.reduce((a, b) => a.t > b.t ? a : b); } else { q = { m: PM[UD.pools.length], t: 0, life: 0 }; UD.pools.push(q); } } q.x = x; q.z = z; q.r = r; q.t = 0; q.life = 6.5; q.hit = 0; q.m.position.set(x, surf(x, z) + 0.03 + UD.pools.indexOf(q) * 0.003, z); q.m.rotation.y = R(0, 6.28); q.m.scale.setScalar(0.2); q.m.visible = true; return q; }
function spit(n, u, o) {
  acidInit(); const r = u.rig, h = r.def.mouth ? r.at('head', r.def.mouth, {}) : r.pt('head', {}), m = GB.find(q => !UD.globs.some(g => g.m === q)); if (!m) return; const lead = 0.55, vx0 = o === P() ? (o.veh ? sin(o.veh.yaw) * o.veh.speed : o.vx || 0) : 0, vz0 = o === P() ? (o.veh ? cos(o.veh.yaw) * o.veh.speed : o.vz || 0) : 0, d = hyp(o.x - h.x, o.z - h.z), T = clamp(d / 12.5, 0.65, 1.7), tx = o.x + vx0 * T * lead + R(-0.5, 0.5), tz = o.z + vz0 * T * lead + R(-0.5, 0.5), ty = o.y + 0.4, g = 9.8;
  UD.globs.push({ m, x: h.x, y: h.y, z: h.z, vx: (tx - h.x) / T, vy: (ty - h.y) / T + 0.5 * g * T, vz: (tz - h.z) / T, t: 0, src: n, tr: 0 }); m.visible = true; m.position.set(h.x, h.y, h.z); snd('spit', n, { v: 1, must: true, far: 45 }); acidFx(h.x, h.y, h.z, 7, 1.4); UD.spits = (UD.spits || 0) + 1;
}
function splash(g, x, y, z) {
  const p = P(), n = g.src, gy = surf(x, z); acidFx(x, Math.max(y, gy + 0.1), z, 20, 2.6); US && US.play('sizzle', x, z, { v: 0.8, far: 30 }); if (y - gy < 0.8 && !W.waterBlock(x, z, 0.3)) pool(x, z, R(1.3, 1.7)); UD.splashes = (UD.splashes || 0) + 1;
  const hit = (o, d) => 15 * (1 - d / 2.4) + 4; if (!p.dead) { const d = hyp(p.x - x, p.z - z); if (d < 2.3 && Math.abs(p.y - gy) < 2.2) { if (p.veh && p.veh.type !== 'scooter') E.damageVeh(p.veh, p.veh.spec.turret ? 3 : 28, false); else G.hurtPlayer(hit(p, d), n); } } near(x, z, 2.3, (o, d) => { if (o !== n && !o.und) { E.hurtNPC(o, hit(o, d) * 1.8, n, 'melee'); if (o.hp <= 0) killed(n, o); } });
}
function acidTick(dt) {
  for (let i = UD.globs.length - 1; i >= 0; i--) {
    const g = UD.globs[i], ox = g.x, oy = g.y, oz = g.z; g.t += dt; g.vy -= 9.8 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; const l = hyp(g.x - ox, g.y - oy, g.z - oz) || 1e-5; g.m.position.set(g.x, g.y, g.z); g.m.lookAt(g.x + g.vx, g.y + g.vy, g.z + g.vz); { const w = 0.09 * sin(g.t * 23); g.m.scale.set(1 + w, 1 - w, 1.05 + 0.1 * sin(g.t * 17 + 2)); }
    if ((g.tr -= dt) <= 0) { g.tr = 0.035; const V = VF(); if (V && V.puff) V.puff('blood', { x: g.x, y: g.y, z: g.z, vx: g.vx * 0.2 + R(-0.4, 0.4), vy: R(-0.4, 0.4), vz: g.vz * 0.2 + R(-0.4, 0.4), life: 0.5, s0: 0.05, s1: 0.015, stretch: 0.25, unlit: true, a0: 0.85, a1: 0.1, c0: 0x98a232, c1: 0x7c8626, grav: 6 }); }
    const p = P(); let hx = null; if (g.y <= surf(g.x, g.z) + 0.1 || g.t > 4) hx = [g.x, surf(g.x, g.z), g.z]; else if (W.rayHit(ox, oy, oz, (g.x - ox) / l, (g.y - oy) / l, (g.z - oz) / l, l, false) < l - 1e-3) hx = [ox, oy, oz]; else if (!p.dead && hyp(p.x - g.x, p.y + 1 - g.y, p.z - g.z) < (p.veh ? 1.6 : 0.65)) hx = [g.x, g.y, g.z];
    if (hx) { UD.globs.splice(i, 1); g.m.visible = false; splash(g, hx[0], hx[1], hx[2]); }
  }
  const p = P(); for (const q of UD.pools) { if (q.t >= q.life) continue; q.t += dt; const s = q.r * (1 - Math.pow(1 - Math.min(1, q.t / 0.35), 3)) * (1 - 0.25 * sat((q.t - q.life + 1.5) / 1.5)); q.m.scale.setScalar(Math.max(0.05, s)); q.m.material.opacity = sat((q.life - q.t) / 1.5); if (q.t >= q.life) { q.m.visible = false; continue; }
    if ((q.hit -= dt) <= 0) { q.hit = 0.5; const V = VF(); if (V && V.puff && Math.random() < 0.8) V.puff('smoke', { x: q.x + R(-0.6, 0.6) * q.r, y: q.m.position.y + 0.1, z: q.z + R(-0.6, 0.6) * q.r, vy: 0.6, life: 1.5, s0: 0.3, s1: 1.1, a0: 0.16, a1: 0, fadeIn: 0.3, unlit: true, c0: 0x8d9460, c1: 0x6a7050 }); if (!p.dead && !p.veh && p.y - q.m.position.y < 0.35 && hyp(p.x - q.x, p.z - q.z) < q.r * 0.85) { ACSRC.x = q.x; ACSRC.z = q.z; G.hurtPlayer(3, ACSRC); US && US.play('sizzle', p.x, p.z, { v: 0.3, r: 1.4 }); } near(q.x, q.z, q.r * 0.85, o => { if (!o.und) E.hurtNPC(o, 4, null, 'melee'); }); } }
}

/* ================= 每一隻每一格（entities.js 的 updateNPC 呼叫） ================= */
const FWD = new THREE.Vector3(); let frN = -1, fr = 0, camF = null;
function step(n, dt0) {
  const u = n.und, r = u.rig, p = P(), inst = u.inst, dx = n.x - p.x, dz = n.z - p.z, d = hyp(dx, dz); if (frN !== G.tickN) { frN = G.tickN; fr++; if (G.camera) { G.camera.getWorldDirection(FWD); camF = G.camera.position; } }
  u.acc += dt0; u.dP = d; let see = true; if (camF) { const cx = n.x - camF.x, cz = n.z - camF.z, cd = hyp(cx, cz); see = cd < 6 || (cx * FWD.x + cz * FWD.z) / cd > 0.25 * hyp(FWD.x, FWD.z); } u.see = see;
  const lim = u.big ? 150 : 62, draw = d < lim; u.far = d > 30; const many = UD.list.length > 30 && !u.big, k = !UD.full && !(u.st === 'hold') ? (d > (many ? 40 : 55) ? 4 : d > 28 || !see ? (low() ? 3 : 2) : d > (low() ? 11 : many ? 12 : 1e9) ? 2 : 1) : 1; // 遠的、背後的隔幾格算一次，時間累積起來補上
  if (draw && G.horde) G.horde.detail(n, u, d); if (inst.grp.visible !== draw) inst.grp.visible = draw; if (!draw && d < 170 && n.hp > 0 && u.st !== 'down' && u.st !== 'play' && !u.beast) MD.farAdd(n.x, n.y, n.z, n.yaw, n.h.look); const sh = d < (u.cls ? 28 /* 巨型、會飛的：更遠只留腳下的暗影，投在地上的影子看不出來 */ : u.big ? 45 : 30) && draw; if (inst.mesh.castShadow !== sh) inst.mesh.castShadow = sh;
  if (k > 1 && (fr + u.i) % k) return; const dt = Math.min(u.acc, 0.12); u.acc = 0; u.age += dt;
  if (n.state === 'down' && u.st !== 'down' && u.st !== 'play' && n.hp > 0) { if (u.big) n.state = 'und'; else { knock(n, { vx: sin(p.yaw) * 1.6, vy: 0.5, vz: cos(p.yaw) * 1.6, high: 0.5, t: Math.max(1, n.downT || 1) }); } } // 被玩家的拳頭、球棒打倒（main.js 直接改 state）
  if (n.air && n.hp > 0) { if (u.big) { n.air = false; n.vx = n.vy = n.vz = 0; } else { n.air = false; knock(n, { vx: n.vx * 0.75, vy: n.vy * 0.7, vz: n.vz * 0.75, spin: R(-3, 3) }); } }
  let sp = 0; n.hitT = Math.max(0, n.hitT - dt * 2.6); inst.cars = null;
  if (r.mode === 'rag') { const L = inst.cars = G.vehicles.filter(v => Math.abs(v.x - n.x) < 8 && Math.abs(v.z - n.z) < 8 && Math.abs(v.y - n.y) < 2); if (r.frozen && L.some(v => Math.abs(v.speed) > 0.4 && hyp(v.x - n.x, v.z - n.z) < v.spec.len / 2 + 1.1)) { r.frozen = false; r.rag.still = 0; r.rag.t = 2; } } // 已經躺定的，車子碰到會再被推動
  if (n.hp <= 0) return corpse(n, u, dt, draw);
  if (u.burnT !== undefined && (u.burnT -= dt) <= 0) { u.burn = true; if (u.big) bossDie(n, u, null, 0, 0); else die(n, null, 'sun', 'torso', { vx: 0, vy: 0, vz: 0 }); u.goneAt = 1.2; return; }
  if (u.st === 'down') sp = downTick(n, u, dt); else if (u.st === 'play') sp = playTick(n, u, dt); else if (u.burnT !== undefined) sunTick(n, u, dt, draw); else if (!u.still) sp = u.beast && G.beasts ? G.beasts.ai(n, u, dt) : u.big ? boss(n, u, dt) : zombie(n, u, dt); // still：測試、拍照用，站著不動腦
  if (n.removed) return; if (r.mode !== 'rag') { if (u.st !== 'hold' && u.st !== 'play') apart(n, u, dt); n.y = surf(n.x, n.z) + (u.alt || 0); /* alt：會飛的離地多高 */ r.alt = u.alt || 0; r.x = n.x; r.z = n.z; r.yaw = n.yaw; } n.phase = r.ph * 2 * PI;
  /* 腳步照身體真正移動的速度走：被推開、被抓過去、被車頂著走、卡在牆邊，腳都跟得上，不會拖長也不會原地踏步 */
  let ms = sp; if (r.mode === 'stand' || r.mode === 'crouch' || r.mode === 'crawl') { if (u.lx !== undefined && dt > 0.004) { const vx = (n.x - u.lx) / dt, vz = (n.z - u.lz) / dt, v = hyp(vx, vz), f = vx * sin(n.yaw) + vz * cos(n.yaw), a = v < 0.06 ? 0 : Math.min(4.2, v) * (f < -0.25 * v ? -1 : 1); ms = u.ms = (u.ms || 0) + (a - (u.ms || 0)) * 0.6; } u.lx = n.x; u.lz = n.z; } else { u.lx = undefined; u.ms = 0; }
  u.spd = sp; const mv = r.step(dt, Math.abs(ms) < 0.05 ? 0 : ms); fxTick(n, u, dt); if (mv && draw) UM.sync(inst); snds(n, u, dt, d);
}
/* 天亮了：不再攻擊，站在原地冒煙、搖搖晃晃，輪到自己就倒下化成灰 */
function sunTick(n, u, dt, draw) {
  if (u.sunFly) u.sunFly(n, u, dt);
  if (!u.sun) { u.sun = true; u.atk = null; u.rig.play('dizzy', u.burnT + 1.5); u.rig.look = null; u.tgt = null; if (u.st === 'hold') endHold(n, false); if (u.rig.mode === 'feed') u.rig.setMode('stand'); u.st = 'sun'; }
  if (draw && u.dP < 40 && (u.ashT = (u.ashT || 0) - dt) <= 0) { u.ashT = low() ? 0.3 : 0.14; const V = VF(), b = u.rig.pt(Math.random() < 0.5 ? 'spine2' : 'head', _a); if (V && V.puff) V.puff('smoke', { x: b.x + R(-0.15, 0.15), y: b.y + R(-0.2, 0.15), z: b.z + R(-0.15, 0.15), vx: R(-0.15, 0.15), vy: R(0.4, 0.9), vz: R(-0.15, 0.15), life: R(0.7, 1.3), s0: 0.08, s1: 0.42, a0: 0.4, a1: 0, c0: 0x4a4642, c1: 0x1d1b19 }); }
}
function fxTick(n, u, dt) {
  const m = u.inst.mat.userData.u, r = u.rig; if (u.hot > 0) { u.hot = Math.max(0, u.hot - dt * 1.1); m.uHot.value = u.hot; } if (r.pulse > 0) r.pulse = Math.max(0, r.pulse - dt * 3);
  if (u.id === 'brute') { const o = sat(r.S[UM.I.x1]), b = r.beat || 0; m.uGlow.value.set(0.4 + 1.5 * b * (0.3 + o), 0.12 + 0.3 * b, 0.08 + 0.14 * b); } else if (u.id === 'stilt') { const b = (r.beat || 0) * (r.burst ? 0.1 : 1); m.uGlow.value.set(0.28 + 0.5 * b, 0.28 + 0.52 * b, 0.07 + 0.1 * b); }
}
function snds(n, u, dt, d) {
  if (u.beast) { if (G.beasts) G.beasts.snd(n, u, dt, d); return; }
  const r = u.rig, s = r.stepped; if (s) { r.stepped = 0;
    if (u.big && s <= 2 || u.id === 'brute' && s > 2) { const k = u.id === 'brute' ? (s > 2 ? 0.6 : 1) : 0.42, q = Sfx.vol(n.x, n.z); if (q > 0.02) { Sfx.tone(u.id === 'brute' ? 48 : 74, 0.24, 0.55 * k * q, 'sine', 26); Sfx.noise(0.12, 0.28 * k * q, 240); } if (d < 30) G.shake = Math.max(G.shake, 0.22 * k * sat(1 - d / 30)); if (d < 40 && s <= 2) { const V = VF(), f = r.feet[s - 1]; if (V && V.puff && f) for (let i = 0; i < 3; i++) V.puff('dust', { x: f.x + R(-0.2, 0.2), y: 0.12, z: f.z + R(-0.2, 0.2), vx: R(-0.7, 0.7), vy: R(0.1, 0.4), vz: R(-0.7, 0.7), life: 0.7, s0: 0.2, s1: 0.7, a0: 0.28, a1: 0, c0: 0x8a8378, c1: 0x6a645c }); } }
    else if (d < 16) snd(r.stepDrag ? 'drag' : 'scuff', n, { v: r.stepDrag ? 0.2 : 0.11, far: 12 }); }
  if (u.st === 'play') return; if ((u.groanT -= dt) <= 0) { const al = !!u.tgt; u.groanT = u.big ? R(4, 8) : R(al ? 2.5 : 4, al ? 6 : 11); if (u.big) snd(u.id === 'brute' ? 'bbreath' : 'rattle', n, { v: 0.6, far: 36 }); else if (u.st !== 'feed') snd(u.fem ? (Math.random() < 0.8 ? 'groanf' : 'breath') : pick(['groan1', 'groan2', 'groan3', 'breath']), n, { v: al ? 0.42 : 0.3, r: u.id === 'fat' ? 0.82 : u.id === 'old' ? 0.92 : 1, far: 28 }); if (Math.random() < 0.18 && !u.big) snd('bone', n, { v: 0.25, far: 14 }); }
}
function corpse(n, u, dt, draw) {
  const r = u.rig; n.deadT += dt; if (r.mode !== 'rag') r.ragdoll({}); if (u.fallTick) u.fallTick(n, u, dt); /* 會飛的：從天上掉下來（js/giants/sky.js） */ const mv = r.step(dt, 0); n.x = r.p[0]; n.z = r.p[2]; n.y = surf(n.x, n.z); n.air = false;
  if (!u.flop && r.rag.hit > 1.5) { u.flop = true; snd('flop', n, { v: u.big ? 1 : 0.6, r: u.big ? 0.6 : 1, must: u.big, far: u.big ? 60 : 30 }); if (u.big) { G.shake = Math.max(G.shake, 0.6 * sat(1 - u.dP / 30)); } }
  if (u.poolAt && (u.poolAt.t -= dt) <= 0) { const b = r.pt('spine1', _a), V = VF(), g = u.poolAt.big ? 2 : 1; u.poolAt = null; if (V && V.decal && !u.burn) V.decal('pool', b.x, 0, b.z, { size: 0.1, grow: R(0.55, 0.85) * g, gt: 9, life: 60, tint: DK }); }
  const m = u.inst.mat.userData.u, wait = u.goneAt !== undefined ? u.goneAt : u.big ? 22 : 13; if (u.hot > 0) { u.hot = Math.max(0, u.hot - dt); m.uHot.value = u.hot; } if (u.big) m.uGlow.value.multiplyScalar(Math.max(0, 1 - dt * 1.5));
  if (n.deadT > wait) { u.gone = Math.min(1, u.gone + dt / (u.big ? 4.5 : 3)); m.uGone.value = u.gone; if (draw && u.dP < 40 && (u.ashT = (u.ashT || 0) - dt) <= 0) { u.ashT = low() ? 0.22 : 0.1; const V = VF(), i = U.randi(0, Math.min(17, r.rag.P.length / 3 - 1)); if (V && V.puff) V.puff('smoke', { x: r.rag.P[i * 3], y: r.rag.P[i * 3 + 1] + 0.05, z: r.rag.P[i * 3 + 2], vx: R(-0.2, 0.2), vy: R(0.25, 0.7), vz: R(-0.2, 0.2), life: R(0.9, 1.6), s0: 0.15, s1: 0.6, a0: 0.35, a1: 0, c0: 0x2b2926, c1: 0x151413 }); } if (u.gone >= 1) { UD.remove(n); return; } }
  if (mv && draw) UM.sync(u.inst);
}

/* ================= 活人的反應：路人逃、警察和幫派還手、被抓住的人掙扎 ================= */
const SCR = ['殭、殭屍啊！！', '那是什麼東西！', '不要過來！！', '快跑！！', '牠在咬人！', '救命啊——！', '夭壽喔！這什麼鬼啦！', '打電話報警啊！'];
const CALM = { walk: 1, talk: 1, return: 1, idle: 1, chat: 1, follow: 1, react: 1, watch: 1 };
function flee(o, n) { if (o.hp <= 0 || o.air || o.mission || o.indoor || o.aggr || o.inc || isReal(o) || (!CALM[o.state] && o.state !== 'flee')) return; if (o.state !== 'flee' && Math.random() < 0.4 && !(o.undSay > G.t) && E.say) { o.undSay = G.t + 12; E.say(o, pick(SCR), 2.2); } o.state = 'flee'; o.fleeT = R(4, 7); o.fx = n.x; o.fz = n.z; o.leader = null; UD.fled = (UD.fled || 0) + 1; }
function foeOf(o, r) { let best = null, bd = r; for (const n of UD.list) { if (n.hp <= 0 || n.und.st === 'play' || n.und.hide) continue; if (Math.abs(n.x - o.x) > r || Math.abs(n.z - o.z) > r) continue; const d = hyp(n.x - o.x, n.z - o.z); if (d < bd) { bd = d; best = n; } } return best; }
function human(o, dt) {
  if (o.hp <= 0 || o.air || o.indoor || o.mission || o.inc || isReal(o)) return false; const arm = o.type === 'cop' || (o.type === 'gang' && o.crew);
  if ((o.unT = (o.unT === undefined ? R(0, 0.5) : o.unT) - dt) <= 0) { o.unT = R(0.3, 0.6); let f = foeOf(o, arm ? 24 : 13); if (HD() && HD().list.length) { const g = HD().foe(o, f ? hyp(f.x - o.x, f.z - o.z) - 1 : arm ? 24 : 13, arm); if (g) f = g; } o.unFoe = f && (hyp(f.x - o.x, f.z - o.z) < 3 || !W.segHit(o.x, o.z, f.x, f.z)) ? f : null; if (o.unFoe && !arm) flee(o, o.unFoe); }
  const f = o.unFoe; if (!arm || !f || f.removed || f.hp <= 0 || o.state === 'down') return false; const p = P(), d = hyp(f.x - o.x, f.z - o.z);
  if (o.type === 'cop' && p.wanted > 0 && o.state === 'fight' && d > 18 && hyp(p.x - o.x, p.z - o.z) < 12) return false; // 正在追捕玩家：附近有怪物就先打怪物（玩家已經在眼前、怪物還很遠才繼續追）
  if (o.crew && o.ga && o.ga.k === 'brawl' && d > 5) return false; return fight(o, f, d, dt);
}
function fight(o, f, d, dt) { // 舉槍瞄準開槍、太近就邊退邊打；沒槍的上前砍
  const wd = o.weapon && WEAPONS[o.weapon], gun = wd && !wd.melee, ux = (f.x - o.x) / (d || 1), uz = (f.z - o.z) / (d || 1), h = o.h; let sp = 0; o.yaw = U.angLerp(o.yaw, Math.atan2(ux, uz), dt * 8); o.atkT = Math.max(0, o.atkT - dt); o.hitT = Math.max(0, o.hitT - dt * 2.6); o.ucd = (o.ucd === undefined ? R(0.2, 0.7) : o.ucd) - dt;
  const reachR = f.und.big ? 5.5 : 2.6, mv = (x, z, s) => { o.x += x * s * dt; o.z += z * s * dt; W.collide(o, 0.3); sp = s; };
  if (gun) { if (d < reachR + 1.4) mv(-ux, -uz, 1.5); else if (d > 19) return false; if (o.ucd <= 0) { o.ucd = R(0.55, 1.05); const mx = o.x + ux * 0.5, mz = o.z + uz * 0.5, my = o.y + 1.35, hit = Math.random() < clamp(0.85 - d / 40, 0.3, 0.8), tp = pick(['torso', 'torso', 'torso', 'head', 'legL', 'armR']), b = f.und.rig.pt({ torso: 'spine1', head: 'head', legL: 'calfL', armR: 'foreR' }[tp], {}); Sfx.shot(wd.snd || o.weapon, Sfx.vol(o.x, o.z) * 0.8); FX.part(mx, my, mz, 'spark', 2, 1.5); if (hit) { FX.tracer(mx, my, mz, b.x, b.y, b.z); f.und.hit = { part: tp, x: b.x - ux * 0.08, y: b.y, z: b.z - uz * 0.08 }; f.und.hitTick = G.tickN; E.hurtNPC(f, (tp === 'head' ? 48 : 24), o, 'gun', ux, uz); } else FX.tracer(mx, my, mz, f.x + R(-1.4, 1.4), f.y + R(0.4, 2.2), f.z + R(-1.4, 1.4)); NOI(o.x, o.z, 45); UD.copShots = (UD.copShots || 0) + 1; if (o.type === 'cop' && !(o.undSay > G.t) && E.say && Math.random() < 0.4) { o.undSay = G.t + 9; E.say(o, pick(['不要動！……你、你有聽到嗎？', '呼叫支援！中彈了牠還在走！', '退後！全部退後！', '瞄準頭！']), 2.4); } } }
  else if (f.und.big) { mv(-ux, -uz, 4.2); o.yaw = Math.atan2(-ux, -uz); } else { if (d > 1.25 && !(o.atkT > 0)) mv(ux, uz, 2.8); if (o.hitAt2 && G.t >= o.hitAt2) { o.hitAt2 = 0; if (d < 1.9) { Sfx.punch(Sfx.vol(o.x, o.z)); E.hurtNPC(f, wd ? wd.dmg * 0.6 : 11, o, wd ? o.weapon : 'fist', ux, uz); } } if (d < 1.5 && o.ucd <= 0) { const k = wd ? 'swing' : pick(['jab', 'cross', 'hook', 'kick']), A = (MD.ATK && MD.ATK[k]) || { dur: 0.5, hit: 0.5 }; o.atkKind = k; o.atkDur = A.dur; o.atkT = A.dur; o.ucd = R(0.8, 1.4); o.hitAt2 = G.t + A.dur * A.hit; Sfx.swing(); } }
  o.phase += dt * sp * 2.3; o.y = W.groundY(o.x, o.z); E.pose(h, { phase: o.phase, spd: sp, amp: sp > 3 ? 1 : sp > 0.05 ? 0.5 : 0, aim: !!gun, attack: o.atkT / (o.atkDur || 0.5), kind: o.atkKind, hit: o.hitT, guard: !gun && !wd ? 1 : 0 }); h.g.rotation.set(0, o.yaw, 0); h.g.position.set(o.x, o.y, o.z); return true;
}
UD.drive = function (n, dt) {
  if (n.und) { const t0 = performance.now(); try { step(n, dt); } catch (e) { UD.err = String(e && e.stack || e); if (!UD.errN) console.error('undead', e); UD.errN = (UD.errN || 0) + 1; if (UD.errN > 40) UD.remove(n); } UD.msA = (UD.msA || 0) + performance.now() - t0; return true; }
  if (!UD.list.length && !(HD() && HD().list.length)) return false;
  if (n.undHeld > G.t && n.hp > 0 && !n.air) { const b = n.undBy; if (b) n.yaw = U.angLerp(n.yaw, Math.atan2(b.x - n.x, b.z - n.z), dt * 6); n.hitT = Math.max(0, n.hitT - dt * 2.6); if (n.y - surf(n.x, n.z) > 0.35) { liftPose(n); return true; } else if (b && b.und && b.und.beast) { const q = sin(G.t * 12 + n.x); E.pose(n.h, { phase: G.t * 7, spd: 0, amp: 0, hit: 0.55 + 0.4 * q }); EH.set(-0.2 + 0.08 * sin(G.t * 7 + n.z), n.yaw + 0.3 * sin(G.t * 4 + n.x), 0.1 * sin(G.t * 9)); n.h.g.quaternion.setFromEuler(EH); } /* 被怪物咬住腳：身體往後仰想掙脫、手亂揮 */ else { E.pose(n.h, { phase: G.t * 5, spd: 0, amp: 0, guard: 1, hit: 0.35 + 0.35 * sin(G.t * 13 + n.x) }); n.h.g.rotation.set(0.08 * sin(G.t * 9), n.yaw + 0.16 * sin(G.t * 11), 0); } n.h.g.position.set(n.x, n.y, n.z); return true; }
  return human(n, dt);
};

/* ================= 接到現有的函式上 ================= */
{ const h0 = E.hurtNPC; E.hurtNPC = function (n, dmg, by, kind, dx, dz) { if (n && n.und) return UD.hurt(n, dmg, by, kind, dx, dz); if (by && by.und && isReal(n)) return; return h0.apply(this, arguments); }; }
{ const r0 = E.removeNPC; E.removeNPC = function (n) { if (n && n.und) return UD.remove(n); return r0.apply(this, arguments); }; }
{ const f0 = E.fireRay; E.fireRay = function (ox, oy, oz, dx, dy, dz, range, minT) { const h = f0.apply(this, arguments); if (!UD.list.length) return h; let bt = h.t, bn = null, bh = null; const l = hyp(dx, dy, dz) || 1; for (const n of UD.list) { if (n.hp <= 0) continue; const R0 = n.und.def.rayR || n.und.def.H * 1.2, ex = n.x - ox, ey = n.y + R0 * 0.4 - oy, ez = n.z - oz, b = (ex * dx + ey * dy + ez * dz) / l; if (b < -R0 || ex * ex + ey * ey + ez * ez - b * b > R0 * R0) continue; const q = n.und.rig.ray(ox, oy, oz, dx, dy, dz, bt); if (q && q.t > (minT || 0) && q.t < bt) { bt = q.t; bn = n; bh = q; } } if (!bn) return h; bn.und.hit = { part: bh.part, x: ox + dx * bt, y: oy + dy * bt, z: oz + dz * bt }; bn.und.hitTick = G.tickN; return { t: bt, npc: bn, head: bh.part === 'head', part: bh.part }; }; }
{ const p0 = E.panic; E.panic = function (x, z, r, ex, kind) { if ((UD.list.length || (HD() && HD().list.length)) && (r >= 30 || kind === 'gun')) NOI(x, z, Math.min(90, r * 1.5)); return p0.apply(this, arguments); }; }
let wrapped = false;
function wrapLate() { // main.js 比這個檔案晚載入：第一次更新時才包
  wrapped = true; const c0 = G.crime; G.crime = function (pts, x, z, o) { // 附近有殭屍時開槍、爆炸是在打殭屍：不算犯罪（打到人、搶劫照算）
    if (UD.list.length && o && o.loud && !o.caller && !o.alarm && (o.kind === 'gun' || o.kind === 'boom')) { const r = o.kind === 'boom' ? 22 : 45; if (UD.list.some(n => !n.und.hide /* 還裝成樓梯的不算：旁邊有一座假樓梯，不代表開槍就沒事 */ && (n.hp > 0 || n.deadT < 4) && hyp(n.x - x, n.z - z) < r) || (HD() && HD().list.some(a => hyp(a.x - x, a.z - z) < r))) { UD.noCrime = (UD.noCrime || 0) + 1; return false; } } return c0.apply(this, arguments); };
  if (Sfx.horn) { const k0 = Sfx.horn; Sfx.horn = function (v) { if (UD.list.length && (v === undefined || v >= 1)) NOI(P().x, P().z, 45); return k0.apply(this, arguments); }; }
}

/* ================= 出沒 ================= */
UD.count = () => { let c = HD() ? HD().count() : 0; for (const n of UD.list) if (n.hp > 0 && !n.und.big) c++; return c; };
UD.bosses = () => { let c = 0; for (const n of UD.list) if (n.und.big && !n.und.beast && n.hp > 0) c++; return c; };
UD.boss = () => { const p = P(); let b = null, bd = 1e9; for (const n of UD.list) { if (!n.und.big || n.und.beast || n.hp <= 0) continue; const d = hyp(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; b = n; } } return b; }; /* 離玩家最近的那一隻 */
const hid = (x, z, y) => { const c = G.camera; if (!c) return true; const q = _v1.set(x, (y || 0) + 1, z).project(c); if (q.z > 1 || Math.abs(q.x) > 1.08) return true; return W.segHit(c.position.x, c.position.z, x, z); };
/* 找一個玩家看不到的街邊（不在水裡、室內、國道、真人 NPC 附近） */
UD.spot = function (d0, d1, rad, big) {
  const p = P(), L = UD.list; for (let k = 0; k < 14; k++) {
    let a = R(0, 6.283); if (p.veh && Math.abs(p.veh.speed) > 5 && Math.random() < 0.7) a = p.veh.yaw + R(-0.6, 0.6); const d = R(d0, d1), c = W.curbNear(p.x + sin(a) * d, p.z + cos(a) * d, 30, big ? R(1, 3) : R(-1.6, 1.2)); if (!c.road) continue; const q = { x: c.x, z: c.z }; W.collide(q, rad); const e = hyp(q.x - p.x, q.z - p.z);
    if (e < d0 * 0.8 || e > d1 * 1.25 || W.hitsSolid(q.x, q.z, rad) || W.waterBlock(q.x, q.z, 1) || W.roomAt(q.x, q.z) || W.groundY(q.x, q.z) > 0.6 || UD.nearReal(q.x, q.z, SAFE.spawn)) continue; if (!hid(q.x, q.z, 0) && e < (big ? 110 : 58)) continue; if (L.some(n => hyp(n.x - q.x, n.z - q.z) < 1.2)) continue; if (G.vehicles.some(v => hyp(v.x - q.x, v.z - q.z) < v.spec.len / 2 + rad + 0.3)) continue; return { x: q.x, z: q.z, yaw: R(0, 6.28) };
  } return null;
};
function newNight() { // 每晚抽一次：種類、最多幾隻、有沒有屍潮、大型怪物幾點出來
  const day = G.clock < 12 ? G.day - 1 : G.day, ph = phone(), all = UM.KINDS.slice().sort((a, b) => (UM.ready(b) ? 1 : 0) - (UM.ready(a) ? 1 : 0) + (Math.random() - 0.5) * (ph ? 0.2 : 4)), horde = (UD.nights || 0) > 0 && Math.random() < 0.22, bosses = []; UD.nights = (UD.nights || 0) + 1;
  const nb = U.randi(9, 13); for (let i = 0; i < nb; i++) bosses.push({ h: 20.8 + (i + R(0, 0.8)) * 6.6 / nb, id: i % 2 ? (bosses[i - 1].id === 'brute' ? 'stilt' : 'brute') : pick(UM.BIG) }); /* 大型怪物也十倍：一晚 9～13 隻（以前平均 1 隻），隔一陣子來一隻 */
  UD.night = { day, kinds: all.slice(0, crowd() || (HD() && HD().on && !HD().fail) ? (ph ? 6 : 10) : ph ? 4 : 7) /* 一大群的時候種類全部出來，才不會到處是同一張臉 */, k: R(0.55, 1) * Math.min(1.15, 0.8 + (G.day || 0) * 0.03), horde: horde ? R(22, 25.5) : 0, bosses, t: 0, spT: 3, warn: false }; return UD.night;
}
UD.newNight = newNight;
const nh = () => G.clock < 12 ? G.clock + 24 : G.clock; // 晚上用 20～29 點來算，跨過午夜不會斷
UD.target = function () { const q = UD.night; if (!q) return 0; const h = nh(); let f = h < 24 ? 0.3 + 0.7 * sat((h - 20) / 4) : h > 27.5 ? 0.6 : 1; f *= q.k; if (q.horde && h > q.horde && h < q.horde + 2.2) f = 1; if (G.missions && G.missions.active) f *= 0.5; return Math.max(1, Math.round(UD.max() * f)); };
function director(dt) {
  const p = P(), N = dark(), h = nh(); if (UD.manual) return; if (!N) { if (UD.night) { UD.night = null; UD.dawn(); } if ((UD.sunT = (UD.sunT || 0) - dt) <= 0) { UD.sunT = 0.5; for (const n of UD.list) if (n.hp > 0 && !n.und.mimic && !n.mission && n.und.burnT === undefined) n.und.burnT = R(0.3, 4); } /* 天亮那一下漏掉的（從一大群換成完整模型的、天亮後才從屍體爬起來的）也要化成灰 */ if (G.clock > 19.3 && G.clock < 20 && US) US.warm(); return; }
  let q = UD.night; if (!q) q = newNight(); q.t += dt; if (US && !US.ready) US.warm();
  if (!q.warn && G.clock >= 20 && G.clock < 21 && !G.busy && !(G.missions && G.missions.active)) { q.warn = true; UI.sub(UD.told ? '天黑了……街上又有東西在走動。' : '天黑了……街上有東西在拖著腳走。那些「人」不太對勁，小心一點。（暫停選單可以關掉夜間怪物）', UD.told ? 3 : 6.5); UD.told = true; }
  // 模型一種一種載入，不要一次全部
  if (!UD.ld) { const id = q.kinds.find(k => !UM.defs[k]) || (q.bosses.some(b => h > b.h - 1.2 && !b.done) ? q.bosses.find(b => h > b.h - 1.2 && !b.done && !UM.defs[b.id]) || {} : {}).id; if (id) { UD.ld = id; UM.load(id).then(() => { UD.ld = null; if (id === 'stilt') acidInit(); }, () => { UD.ld = null; }); } }
  for (const n of UD.list) { const u = n.und; if (u.mimic) continue; if (u.big) { if (u.dP > 260) u.lost = true; } else if (u.dP > 95 && !(n.hp > 0 && u.st === 'hold')) u.lost = true; } for (const n of UD.list.slice()) if (n.und.lost) UD.remove(n);
  const leaving = h > 28.5; if (leaving) { if (HD()) HD().leave(); for (const n of UD.list) { const u = n.und; if (u.mimic) continue; if (u.leave === undefined && n.hp > 0) u.leave = Math.random() < 0.75; if (u.leave && u.dP > 26 && n.hp > 0 && hid(n.x, n.z, n.y)) { UD.remove(n); break; } } return; }
  if (p.dead || G.busy && !UD.force) return;
  if (q.horde && h > q.horde && !q.hb) { q.hb = true; UI.banner('屍潮', '街上到處都是牠們……找地方躲，或是殺出一條路', '#c9d27a', 4.5); snd2('broar', 0.5, 0.8); }
  const hz = q.horde && h > q.horde && h < q.horde + 2.2, C = UD.count(); if (crowd()) { HD().direct(dt, hz, UD.target()); } else if ((q.spT -= dt) <= 0) { q.spT = (hz ? R(0.5, 1.1) : R(1.2, 3.2)) / 3; /* 數量變三倍，出來的速度也快三倍 */ const ks = q.kinds.filter(k => UM.ready(k)).length; if (C < UD.target() && (ks >= q.kinds.length || C < 4 * ks * ks) /* 模型一種一種載入：只有一種的時候先不要站滿一樣的 */ && UD.list.length < UD.max() + 8 && !(p.y > 6 && !p.veh)) { const R1 = p.veh && Math.abs(p.veh.speed) > 6 ? [42, 75] : hz ? [20, 48] : [24, 60], id = pick(q.kinds.filter(k => UM.ready(k))), s = id && UD.spot(R1[0], R1[1], 0.5); if (s) { const c = Math.random(); const z = UD.make(id, s.x, s.z, s.yaw, c < 0.09 ? { crawl: true } : c < 0.2 ? { lie: true } : null); if (z && (hz || Math.random() < 0.5)) z.und.seen = { x: p.x + R(-9, 9), z: p.z + R(-9, 9), t: G.t + (hz ? 40 : 25), heard: true }; } } }
  for (const b of q.bosses) if (!b.done && h > b.h && h < b.h + 3 && UD.bosses() < (phone() ? 1 : low() ? 2 : 3) && !(G.missions && G.missions.active) && UM.ready(b.id)) { if ((b.tr = (b.tr || 0) - dt) > 0) continue; b.tr = 1.5; const s = UD.spot(55, 95, 1.1, true); if (s) { b.done = true; const n = UD.make(b.id, s.x, s.z, Math.atan2(p.x - s.x, p.z - s.z)); if (n) { UD.warn(n, (q.wk = q.wk || {})[b.id]); q.wk[b.id] = true; } break; } }
}
const snd2 = (k, v, r) => { const c = G.camera ? G.camera.position : P(); US && US.play(k, c.x + 8, c.z, { v, r, must: true, far: 60 }); };
/* 警告的大字縮小，才不會蓋到裝備列和怪物；換成別的橫幅就還原 */
let banT = null, cssOn = false; function css() { if (cssOn || typeof document === 'undefined' || !document.head) return; cssOn = true; const s = document.createElement('style'); s.id = 'undcss'; s.textContent = '#undbar{position:fixed;left:50%;top:66px;transform:translateX(-50%);width:min(340px,38vw);text-align:center;pointer-events:none;display:none;z-index:5;text-shadow:0 1px 3px #000;color:#f1d9d0;font-weight:700;font-size:14px;letter-spacing:2px}body.touch #undbar{top:54px;font-size:12px}'
  + '#banner.undw{top:112px;left:50%;right:auto;transform:translateX(-50%);width:max-content;max-width:min(620px,80vw);background:rgba(0,0,0,.55);padding:6px 18px 8px;border-radius:8px;word-break:keep-all;overflow-wrap:anywhere}#banner.undw #b1{font-size:34px;letter-spacing:4px;-webkit-text-stroke:0;text-shadow:0 1px 3px #000}#banner.undw #b2{font-size:17px;color:#fff}' /* 跟字幕一樣放在半透明黑底上（晚上也讀得到）；手機上不在詞的中間斷行 */ // 電腦：縮小、移到血條下面，不蓋住怪物
  + 'body.touch #banner.undw{top:86px;left:50%;right:auto;transform:translateX(-50%);box-sizing:border-box;width:max(220px,min(300px,calc(100vw - 580px)));max-width:none;padding:4px 10px 6px}body.touch #banner.undw #b1{font-size:16px;letter-spacing:0;-webkit-text-stroke:0}body.touch #banner.undw #b2{font-size:12px}body.touch #banner.undw #b2{font-size:13px;margin:2px 12px 0}' // 橫拿：在血條下面，寬度避開左上的裝備列（碰到會被排到畫面中間蓋住主角）
  + '@media (max-aspect-ratio:1/1){body.touch #undbar{top:193px;left:10px;right:auto;transform:none;width:calc(100vw - 136px);font-size:12px;letter-spacing:1px;white-space:nowrap}body.touch:has(#eqbar.two) #undbar{top:234px}body.touch #undbar.ob{left:38vw;width:calc(62vw - 124px)}body.touch #banner.undw{top:auto!important;bottom:92px;left:10px;right:122px;transform:none;width:auto;max-width:none}body.touch #banner.undw #b1{font-size:17px;letter-spacing:1px}body.touch #banner.undw #b2{margin:2px 0 0}}' // 直拿：血條放在裝備格下面、狀態欄左邊的空位（不蓋住上面的按鈕和中間的怪物）；有任務文字時縮短、往右讓；警告放左下角的空地，不蓋住怪物和右下的按鈕
  + '#sub.undh{background:linear-gradient(90deg,rgba(190,48,30,.78) var(--k,0%),rgba(0,0,0,.55) var(--k,0%))}body.touch #sub.undh{top:auto!important;bottom:13%;max-width:50vw}@media (max-aspect-ratio:1/1){body.touch #sub.undh{bottom:27%;max-width:60vw}}'; document.head.appendChild(s); } // 被抓住那行字放低一點，不擋住臉；紅色越滿表示快掙脫了
const heldT = () => phone() ? '被抓住了！一直推搖桿或按攻擊鍵掙脫！' : '被抓住了！一直按滑鼠左鍵或方向鍵掙脫！'; let subOn = false;
function heldSub() { const e = UI.el && UI.el.sub; if (!e || !e.classList) return; const h = UD.hold, on = UI.lastSub === heldT() && (h || UI.subT > 0); if (h && on) { UI.subT = Math.max(UI.subT, 0.3); e.style.opacity = 1; } if (on !== subOn) { subOn = on; css(); e.classList.toggle('undh', !!on); } if (on) e.style.setProperty('--k', Math.round(h ? 100 * sat(h.k) : 100) + '%'); }
function smallBan() { const b = UI.el && UI.el.banner; if (!b || !b.classList) return; css(); b.classList.add('undw'); banT = UI.lastBanner; }
UD.warn = function (n, again) { const u = n.und, b = u.id === 'brute'; if (again) { snd2(b ? 'broar' : 'shriek', 0.55, 0.85); u.roarT = 3; return; } /* 同一晚第二隻起只有聲音和地圖標示，大字不會一直跳 */ UI.banner(b ? '地面在震動……' : '空氣裡有一股酸味……', '大型怪物「' + NAME[u.id] + '」出現在附近（小地圖上的紅色標記）', '#e0563c', phone() ? 3.5 : 5); smallBan(); snd2(b ? 'broar' : 'shriek', 0.7, 0.85); G.shake = Math.max(G.shake, b ? 0.7 : 0.35); u.roarT = 3; };
UD.dawn = function () { if (HD()) HD().dawn(); for (const n of UD.list.slice()) { if (n.hp <= 0 || n.und.mimic) continue; if (n.und.dP > 45 || hid(n.x, n.z, n.y)) UD.remove(n); else n.und.burnT = R(0.3, 9); } if (UD.list.some(n => !n.und.mimic) || (HD() && HD().list.length)) UI.sub('天亮了。還在街上的那些東西，一隻一隻倒下去，化成了灰。', 4); };

/* ---------- 大型怪物的血條 ---------- */
let bb = null; function bossBar(n) {
  if (typeof document === 'undefined') return; if (!bb) { if (!n) return; css(); const e = document.createElement('div'); e.id = 'undbar'; e.className = 'ui'; e.innerHTML = '<div></div><div style="height:7px;margin-top:4px;background:rgba(0,0,0,.6);border:1px solid rgba(255,220,200,.35);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:linear-gradient(90deg,#7c1410,#d8432c);transition:width .2s"></i></div>'; document.body.appendChild(e); bb = { e, t: e.firstChild, f: e.querySelector('i') }; }
  if (!n) { if (bb.on) { bb.on = UD.barOn = false; bb.e.style.display = 'none'; } return; } if (!bb.on) { bb.on = UD.barOn = true; bb.e.style.display = 'block'; } const ob = !!(UI.el.objective && UI.el.objective.textContent.trim() && UI.el.objective.style.display !== 'none'); if (bb.ob !== ob) { bb.ob = ob; bb.e.classList.toggle('ob', ob); } const s = n.name + (n.und.stunT > 0 ? '・暈眩' : ''); if (bb.s !== s) { bb.s = s; bb.t.textContent = s; } const w = Math.round(n.hp / n.hpMax * 100); if (bb.w !== w) { bb.w = w; bb.f.style.width = w + '%'; }
}

/* ================= 每格 ================= */
UD.tick = function (dt) {
  { const f = (0.3 + 0.7 * (1 - (G.dayF === undefined ? 1 : G.dayF))) * UM.fillK; UM.lift.value = 1 - 0.22 * (1 - (G.dayF === undefined ? 1 : G.dayF)); UM.fill.value.set(0.2 * f, 0.23 * f, 0.27 * f); }
  if (subOn || UD.hold) heldSub();
  if (banT && UI.lastBanner !== banT) { banT = null; UI.el.banner.classList.remove('undw'); }
  if (banT && UD.hold && UI.banT > 0.4) UI.banT = 0.4; /* 被抓住時，出現的警告先收掉，不要跟「被抓住了！」疊在一起 */
  if (!wrapped) wrapLate(); UD.ms += ((UD.msA || 0) - UD.ms) * 0.05; UD.msA = 0; if (!active()) { if (UD.list.length || UD.globs.length || (HD() && HD().list.length)) UD.clear(); UD.night = null; return; } const t0 = performance.now(), p = P();
  director(dt); if (UD.list.length || (HD() && HD().list.length)) {
    if ((UD.nT = (UD.nT || 0) - dt) <= 0) { UD.nT = 0.5; if (!p.dead && !p.room) { const v = p.veh, s = v ? Math.abs(v.speed) : hyp(p.vx || 0, p.vz || 0); if (v ? s > 2 : s > 1) NOI(p.x, p.z, v ? (v.spec.turret ? 45 : 28) : p.crouch ? 2.5 : s > 5.5 ? 15 : 7); } }
    infect(); playerHeld(dt); camBack(dt); const b = UD.boss(); bossBar(b && b.und.dP < 48 && (b.und.woke || b.und.tgt) ? b : G.beasts ? G.beasts.bar() : null);
  } if (UD.globs.length || UD.pools.length) acidTick(dt); for (const v of G.vehicles) if (v.und) { v.yaw += v.und.w * dt * (v.und.t / 0.7); v.und.t -= dt; if (v.und.t <= 0) v.und = null; } UD.tickMs = (UD.tickMs || 0) * 0.95 + (performance.now() - t0) * 0.05;
};
G.onTick.push(UD.tick);
/* 被觸手捲到半空的人：手腳亂踢亂划，身體以腰（被捲住的地方）為中心往前倒、左右晃，不是直挺挺站著 */
const QH = new THREE.Quaternion(), EH = new THREE.Euler(0, 0, 0, 'YXZ'), VH = new THREE.Vector3();
function liftPose(n) { if (!n.h || !n.h.g) return; E.pose(n.h, { phase: G.t * 9 + n.x, spd: 0, amp: 0, swim: 0 }); EH.set(0.55 + 0.2 * sin(G.t * 7 + n.z), n.yaw + 0.3 * sin(G.t * 3 + n.x), 0.25 * sin(G.t * 5)); QH.setFromEuler(EH); n.h.g.quaternion.copy(QH); VH.set(0, 1, 0).applyQuaternion(QH); n.h.g.position.set(n.x - VH.x, n.y + 1 - VH.y, n.z - VH.z); }
/* 小地圖：大型怪物一直標（出界貼在邊上）；一般殭屍靠近 32 公尺才有小點 */
G.mapMarks.push((c, toPx, o) => { const H = o.mini && c && c.rect && G.horde ? G.horde.list : null; if (H && H.length) { c.beginPath(); for (const a of H) if (a.hp > 0 && a.dP < 90) { const [X, Y] = toPx(a.x, a.z); if (hyp(X - 105, Y - 105) < 95) c.rect(X - 1.1, Y - 1.1, 2.2, 2.2); } c.fillStyle = 'rgba(150,190,90,0.8)'; c.fill(); } /* 遠處那一大群：小綠點，看得出從哪邊來 */ if (!UD.list.length) return; const p = P(); if (o.mini) for (const n of UD.list) if ((!n.und.big || n.und.small) && n.hp > 0 && n.und.st !== 'play' && hyp(n.x - p.x, n.z - p.z) < (n.und.small ? 60 : 32)) o.mark(n.x, n.z, n.und.small ? '#d98a4a' : '#8fb35a', 2.6, null, false); const B = UD.list.filter(n => n.und.big && !n.und.small && n.hp > 0 && !n.und.hide); if (o.mini && B.length > 3) { B.sort((a, b) => hyp(a.x - p.x, a.z - p.z) - hyp(b.x - p.x, b.z - p.z)); for (const n of B.splice(3)) o.mark(n.x, n.z, '#ff3a1c', 4, null, false); } /* 小地圖：只有最近的三隻有「怪」字，其他是小紅點，字才不會疊成一團 */ for (const n of B) { if (o.mini) { const [X, Y] = toPx(n.x, n.z), q = (G.t * 1.2) % 1; if (hyp(X - 105, Y - 105) < 92) { c.beginPath(); c.arc(X, Y, 9 + q * 12, 0, 7); c.strokeStyle = 'rgba(255,70,40,' + (0.85 * (1 - q)).toFixed(2) + ')'; c.lineWidth = 2.5; c.stroke(); } } /* 往外擴散的紅圈：小地圖上一眼看得到 */ o.mark(n.x, n.z, '#ff3a1c', o.mini ? 8.5 : 12, '怪', true); if (o.mini) { const [X, Y] = toPx(n.x, n.z); if (hyp(X - 105, Y - 105) < 96) { c.beginPath(); c.arc(X, Y, 8.5, 0, 7); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); } } } });
G.saveExt.undead = { get: () => UD.kills || UD.told ? { k: UD.kills, b: UD.big, n: UD.nights || 0, t: UD.told ? 1 : 0 } : undefined, set: v => { UD.clear(); UD.night = null; UD.kills = v && v.k || 0; UD.big = v && v.b || 0; UD.nights = v && v.n || 0; UD.told = !!(v && v.t); } };
UD._ = { liftPose, foeOf, pool, splash, startHold, endHold, knock, die, legless, stun, feed, flee, sense, hid, surf, isReal, human, walk, fight, camSide, bleed, wound, near, fling, shoveCar, killed, scare, snd, NOI, vehDist, canHurt, tpos, bossBar, smallBan, drop, apart, bossVeh, SAFE, alive, VF, heldT, snd2, acidFx: (x, y, z, n, v) => acidFx(x, y, z, n, v), blockedAt, dark, active, phone, low };
})();
