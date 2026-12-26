'use strict';
/* 主程式：玩家操作、鏡頭、通緝判定、商店、日夜與天氣、存檔、主迴圈 */
(function () {
const W = G.world, E = G.ent, FX = G.fx, MS = G.missions, MD = G.models, GX = G.gfx;
let renderer, scene, camera, sun, hemi, plight, rain, canvas, last = 0;
const K = c => Input.down(c);
const TMP = new THREE.Vector3();
const SLOT_KEY = n => 'zhongli_city_slot_' + n; // 三格存檔（真實中壢版本，舊的格子地圖存檔不相容）
const PAINT = [0xdfe3e6, 0x1c1c1e, 0x2b4c7e, 0x8b1e1e, 0x1abc9c, 0xf39c12, 0x8e44ad, 0x2ecc71, 0xff8fb1];

const P = G.player = {
  x: 0, z: 311, y: 0.12, vy: 0, yaw: Math.PI, speed: 0, hp: 100, armor: 0, money: 500, bank: 0,
  weapons: { fist: true }, ammo: Object.fromEntries(WORDER.filter(w => !WEAPONS[w].melee).map(w => [w, 0])), cur: 'fist', veh: null, // 每把槍自己的子彈（總數，含彈匣裡的）
  wanted: 0, heat: 0, evadeT: 0, seen: false, lastSeen: null, seenVeh: null, bustT: 0,
  atkCd: 0, atkT: 0, aimT: 0, intT: 0, phase: 0, dead: false, deadT: 0, deadKind: '',
  look: { shirt: 0x2b2f38, top: 'jacket', inner: 0xf2f2f2, pants: 0x2b3a55, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', shoes: 'sneaker', shoe: 0xf0f0f0, hat: null },
};
const cam = G.cam = { yaw: Math.PI, pitch: 0.24, dist: 5, cur: 5, idle: 0 };
/* 鏡頭遠近（玩家自己調）：滑鼠滾輪、手機雙指捏合。走路時 0.85～8 公尺（預設 5），在室內、車上照比例；拉到最近再往前滾就進第一人稱，第一人稱往後滾回來。記在 localStorage */
const CAM_MIN = 0.85, CAM_MAX = 8, PITCH_UP = G.PITCH_UP = -1.15; /* 走路時最多抬頭看多高 */
cam.want = U.clamp(+((() => { try { return localStorage.getItem('zn_camDist'); } catch (e) { return null; } })() || 5) || 5, CAM_MIN, CAM_MAX); cam.push = 0; cam.pushAt = -9; cam.pushDir = 0; cam.saveT = 0;
G.camZoom = function (f) { /* f > 1 拉遠、< 1 拉近 */
  if (!(f > 0) || Math.abs(f - 1) < 1e-4 || G.busy || P.dead) return;
  const lf = Math.log(f); if (Math.sign(lf) !== cam.pushDir || G.t - cam.pushAt > 0.8) cam.push = 0; cam.pushAt = G.t; cam.pushDir = Math.sign(lf); /* 換方向、停了一下就重新算 */
  if (G.fpv && G.fpv.on && (!P.veh || (G.cockpit && G.cockpit.active()))) { if (lf > 0 && (cam.push += lf) > 0.12) { cam.push = 0; G.fpv.toggle(); cam.want = CAM_MIN; cam.dist = cam.cur = CAM_MIN; cam.saveT = 0.6; } return; } /* 第一人稱往後滾：回到最近的第三人稱 */
  const w = cam.want * f;
  if (w < CAM_MIN && cam.want <= CAM_MIN + 1e-3 && (!P.veh || (G.cockpit && G.cockpit.can(P.veh))) && G.fpv && !(G.arms && G.arms.scoped && G.arms.scoped())) { if ((cam.push += -lf) > 0.3) { cam.push = 0; G.fpv.toggle(); } return; } /* 已經最近還往前：多滾兩格進第一人稱 */
  cam.want = U.clamp(w, CAM_MIN, CAM_MAX); cam.saveT = 0.6;
};
G.rain = 0; G.raining = false; G.dayF = 1; G.tickN = 0;

/* ---------- 犯罪與報警 ----------
   員警親眼看到：馬上成立。警鈴、防盜器：直接通報。
   路人看到：要先跑開、拿手機打 110，電話講完警察才知道；講完之前把他打倒、嚇到舉手，就報不成。
   通報之後，警察要從中壢分局出發，距離越遠到得越慢。 */
let incN = 0;
function raiseHeat(pts, x, z, t) {
  P.heat += pts;
  const lv = P.heat >= 42 ? 5 : P.heat >= 24 ? 4 : P.heat >= 12 ? 3 : P.heat >= 5 ? 2 : 1;
  if (lv > P.wanted) { P.wanted = lv; Sfx.tone(880, 0.12, 0.2, 'square'); }
  t = t === undefined ? G.t : t;
  if (!P.lastSeen || (P.lastSeen.t || 0) <= t) { P.evadeT = 0; P.lastSeen = { x, z, t }; } // 比較舊的報案不會蓋掉警察手上比較新的線索
}
G.report = function (inc, by) {
  if (inc.done || P.dead) return; inc.done = true;
  const was = P.wanted;
  raiseHeat(inc.pts, inc.x, inc.z, inc.t); if (P.lastSeen && P.lastSeen.t === inc.t) P.seenVeh = inc.veh;
  if (was === 0) {
    const ps = W.anchors[W.nearestSpot(['police', 'pzPolice', 'oPolice'], inc.x, inc.z)] || { x: 0, z: 0 }, d = U.dist(inc.x, inc.z, ps.x, ps.z), delay = U.clamp(38 + d / 7, 45, 90); // 2026-12-20 使用者說警察來得太快、來不及跑：從 18～48 秒放慢成 45～90 秒
    E.polT = Math.max(E.polT, delay); E.eta = G.t + delay; E.dispatched = false;
    UI.sub(by && by.type === 'cop' ? '被員警看到了！' : inc.alarm ? '警報響了，警方已經接獲通報，正從分局出發！' : (by ? by.name : '目擊者') + '報警了！警察正從中壢分局出發。', 3.5);
  }
};
G.crime = function (pts, x, z, o) {
  o = o || {};
  if (P.dead) return false;
  if (x === undefined) { x = P.x; z = P.z; }
  const kind = o.kind || (o.loud ? 'gun' : 'hit');
  G.lastCrime = { pts, seen: false, t: G.t, x, z, kind };
  if (P.wanted > 0 && P.seen) { raiseHeat(pts, x, z); P.seenVeh = P.veh; G.lastCrime.seen = true; return true; } // 警察正盯著你
  if (o.alarm) { G.report({ pts, x, z, kind, veh: P.veh, alarm: true }, null); G.lastCrime.seen = true; return true; }
  for (const n of G.npcs) { // 員警親眼看到
    if (n.type !== 'cop' || n.hp <= 0 || n.air) continue;
    const sr = o.loud ? 45 : 30; /* 開槍聲傳得遠；徒手打人要近一點才看得清楚 */ if (Math.abs(n.x - x) > sr || Math.abs(n.z - z) > sr || U.dist(n.x, n.z, x, z) > sr || W.segHit(n.x, n.z, x, z)) continue;
    G.report({ pts, x, z, kind, veh: P.veh }, n); n.state = 'fight'; n.losT = 0; n.chaseAt = G.t + 4; /* 先喊站住、拿無線電，4 秒後才追上來 */ G.lastCrime.seen = true; return true;
  }
  const range = o.loud ? 55 : 28, cands = [];
  for (const n of G.npcs) {
    if (n.type !== 'civ' || n.hp <= 0 || n.air || n.mission || n.aggr) continue;
    const d = U.dist(n.x, n.z, x, z); if (d > range) continue;
    if (!o.loud && n !== o.caller && W.segHit(n.x, n.z, x, z)) continue;
    cands.push({ n, d: n === o.caller ? -1 : d });
  }
  if (o.caller && o.caller.hp > 0 && !o.caller.air && !cands.some(c => c.n === o.caller)) cands.push({ n: o.caller, d: -1 });
  if (!cands.length) return false;
  G.lastCrime.seen = true; G.lastCrime.pending = true;
  for (const c of cands) if (c.n.report && !c.n.report.inc.done) { c.n.report.inc.pts += pts; return true; } // 已經有人在打電話：一起講
  cands.sort((a, b) => a.d - b.d);
  const inc = { id: ++incN, pts, x, z, kind, veh: P.veh, t: G.t, callers: 0, done: false };
  for (const c of cands) { if (inc.callers >= 2) break; c.n.report = { inc, t: 0, ft: 0, need: U.rand(12, 18) * (c.n.trait === 'timid' ? 1.3 : 1) }; inc.callers++; }
  return true;
};
/* 被車撞飛：倒在地上一下才爬得起來 */
G.throwPlayer = function (dx, dz, rel) {
  const rode = !!P.veh; if (rode) G.exitVehicle(true);
  P.downT = 1.6 + Math.min(1.2, rel / 15); P.kx = dx * (3 + rel * 0.4); P.kz = dz * (3 + rel * 0.4); P.vy = 3 + rel * 0.1;
  G.hurtPlayer(6 + rel * 1.8, null); G.shake = Math.max(G.shake, 0.7);
  UI.sub(rode ? U.pick(['你被撞飛了！', '連人帶車摔出去了！']) : '你被撞飛了！', 2); // 走路的時候沒有車，不說「連人帶車」
};
G.hurtPlayer = function (d, src) {
  if (P.dead || G.god) return;
  if (P.veh && P.veh.type !== 'scooter') d *= 0.35;
  const a = Math.min(P.armor, d * 0.8); P.armor -= a; d -= a;
  P.hp -= d; P.flinch = 1; UI.hurt(); G.shake = Math.max(G.shake, 0.25);
  if (P.hp <= 0) { P.hp = 0; die('wasted'); }
};
function die(kind) {
  if (P.dead) return;
  if (P.veh) G.exitVehicle(true);
  P.dead = true; P.deadKind = kind; P.deadT = 4;
  UI.closeAll(); UI.prompt('');
  MS.fail(kind === 'busted' ? '你被逮捕了' : '你掛了', true);
  if (kind === 'busted') UI.banner('被逮捕了', '警察把你帶回中壢分局', '#5ab0ff', 4);
  else UI.banner('你掛了', '救護車把你送到' + ((W.anchors[hospNear(P.x, P.z)] || {}).name || '醫院'), '#ff4d4d', 4);
  Sfx.fail(); Sfx.engine(false, 0);
  UI.fade(1, 3);
}
G.die = die;
function hospNear(x, z) { return W.nearestSpot ? W.nearestSpot(['hospital', 'pzHosp', 'tyHosp', 'ltHosp'], x, z) : 'hospital'; } // 送到最近的醫院
function respawn() {
  const busted = P.deadKind === 'busted';
  E.clearPolice(); E.clearWanted();
  P.dead = false; P.hp = 100; P.bustT = 0; P.vy = 0; P.atkT = 0;
  if (busted) {
    const a = W.spot(W.nearestSpot ? W.nearestSpot(['police', 'pzPolice', 'oPolice'], P.x, P.z) : 'police'); P.x = a.x; P.z = a.z; P.armor = 0;
    for (const w of WORDER) if (w !== 'fist' && w !== 'bat') delete P.weapons[w];
    for (const w of WORDER) if (!WEAPONS[w].melee) P.ammo[w] = 0; G.setWeapon('fist');
    const fine = Math.min(P.money, 300 + Math.floor(P.money * 0.1)); P.money -= fine;
    UI.sub('繳了 $' + fine + ' 保釋金，刀槍全部被沒收。', 5);
  } else {
    const a = W.spot(hospNear(P.x, P.z)); P.x = a.x; P.z = a.z;
    const fee = Math.min(P.money, 200 + Math.floor(P.money * 0.1)); P.money -= fee;
    UI.sub('醫藥費 $' + fee + '。存在 ATM 裡的錢不會被扣。', 5);
  }
  placeAt(P.x, P.z, 0);
  G.life.advance(6);
  // 所有狀態恢復：生命、飽足、精神、清潔全滿，身上乾了，倒地、睡覺、受傷硬直全部清掉
  P.hp = 100; P.food = 100; P.energy = 100; P.clean = 100; P.wet = 0; P.downT = 0; P.flinch = 0; P.skip = null; P.speed = 0;
  P.heat = 0; P.seen = false; P.lastSeen = null; P.evadeT = 0; P.room = null; if (G.life.warned) G.life.warned = {};
  UI.sub((busted ? '在拘留室吃了便當、睡了一覺' : '醫院幫你治好了傷，還讓你吃飽睡飽') + '：生命、飽足、精神、清潔都恢復了。' + (UI.lastSub ? '　' + UI.lastSub : ''), 6);
  UI.fade(0, 1.5); save();
}

/* ---------- 武器 ---------- */
G.setWeapon = function (id) { if (!P.weapons[id]) return false; P.cur = id; E.setHeld(P.h, id === 'fist' ? null : id); return true; };
function cycleWeapon(d) { const own = WORDER.filter(w => P.weapons[w]); const i = (own.indexOf(P.cur) + d + own.length) % own.length; G.setWeapon(own[i]); }
/* 近戰打中的那一刻（attack 排進 P.pendHit，拳頭伸到最長時由 updatePlayer 呼叫）：用這時候的位置和面向找打到誰 */
const FISTS = ['jab', 'cross', 'hook', 'hookR'];
function meleeHit(ph) {
  const wd = WEAPONS[ph.w], m = ph.prey && G.prey && G.prey.ok(ph.prey) ? ph.prey : null, yaw = m ? Math.atan2(m.x - P.x, m.z - P.z) : P.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), mul = ph.mul, kd = ph.kd, cand = []; let hit = false; // 揮的時候鎖定了怪物：朝牠打
  for (const n of G.npcs) {
    if (n.hp <= 0 || n.air || (m && !n.und && !G.prey.foe(n))) continue; /* 正在打怪物：旁邊的路人不會被掃到 */
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.max(0.02, Math.hypot(dx, dz) - (n.und && G.prey ? G.prey.rad(n) : 0)); // 大型怪物量到身體邊緣
    if (d > wd.range || d < 0.01 || (dx * fx + dz * fz) / Math.hypot(dx, dz) < 0.3) continue;
    cand.push({ n, d });
  }
  cand.sort((a, b) => (b.n.und ? 1 : 0) - (a.n.und ? 1 : 0) || a.d - b.d); // 怪物優先
  for (let k = 0; k < cand.length && k < (wd.cleave || 1); k++) { // 一次揮擊最多打到幾個人
    const n = cand[k].n;
    E.hurtNPC(n, wd.dmg * mul * U.rand(0.85, 1.15), 'player', ph.w, fx, fz); hit = true;
    if (kd && n.hp > 0 && n.type !== 'giver' && n.state !== 'down' && Math.random() < kd) { n.state = 'down'; n.downT = U.rand(1.0, 1.8); n.x += fx * 0.6; n.z += fz * 0.6; } // 右擺拳打倒
    if (ph.w === 'bat' && n.hp > 0 && n.type !== 'giver' && n.state !== 'down' && Math.random() < 0.22) { n.state = 'down'; n.downT = U.rand(1.0, 1.8); }
  }
  for (const v of G.vehicles) {
    if (v.dead) continue;
    const dx = v.x - P.x, dz = v.z - P.z, d = Math.hypot(dx, dz);
    if (d > wd.range + 1.2 || (dx * fx + dz * fz) / (d || 1) < 0.3) continue;
    E.damageVeh(v, wd.dmg * 0.2, true); FX.part(P.x + fx * 1.2, P.y + 1.1, P.z + fz * 1.2, 'spark', 3, 2); hit = true;
  }
  if (hit) { Sfx.punch(1); G.shake = Math.max(G.shake, 0.12); } else E.notice('swing', P.x, P.z, 5);
}
function attack() {
  const wd = WEAPONS[P.cur];
  if (wd.blade && G.bladefx) { P.atkCd = 0.02; G.bladefx.press(); return; } /* 日輪刀：連段、劍氣、招式都在 bladefx.js */
  P.atkCd = wd.cd; P.yaw = cam.yaw;
  const prey = wd.melee && G.prey ? G.prey.melee(wd.range) : null; if (prey) P.yaw = prey.yaw; // 附近有怪物：轉過去先打牠（prey.js）
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  if (wd.melee) {
    // 空手：左刺拳 → 右直拳 → 左勾拳 → 右擺拳 連段（動作在 models.js 的 fistPose，左右拳輪流）；球棒與刀是揮擊
    // 打中的判定不在按下去的那一刻：排到拳頭（球棒、刀）伸到最長的那一刻（MD.ATK 的 hit），在 updatePlayer 裡結算（meleeHit）
    let mul = 1, kd = 0;
    if (P.cur === 'fist') { const combo = G.t - (P.lastAtk || -9) < 1.5 ? ((P.combo || 0) + 1) % 4 : 0, k = FISTS[combo], A = MD.ATK[k]; P.combo = combo; P.atkKind = k; P.atkDur = A.dur; P.atkCd = A.cd; mul = [0.8, 1.1, 1.2, 1.6][combo]; kd = combo === 3 ? 0.4 : 0; }
    else { P.atkKind = 'swing'; P.atkDur = 0.72; P.atkCd = Math.max(P.atkCd, 0.6); }
    P.lastAtk = G.t; P.atkT = P.atkDur; Sfx.swing();
    P.pendHit = { t: G.t + P.atkDur * (MD.ATK[P.atkKind] || MD.ATK.swing).hit, w: P.cur, mul, kd, prey: prey && prey.n };
    return;
  }
  G.fillAmmo(); if ((P.ammo[P.cur] | 0) <= 0) { Sfx.click(); UI.sub('沒子彈了！（醫院旁的黑市可以補）', 1.5); P.atkCd = 0.4; return; }
  if (G.arms && !G.arms.ready(P.cur)) { P.atkCd = 0.12; return; } // 彈匣空了：換彈匣中（guns.js）
  P.ammo[P.cur]--; if (G.arms) G.arms.spent(P.cur); P.aimT = 1.3; Sfx.shot(wd.snd || P.cur, 1);
  G.crime(P.wanted === 0 ? 1 : 0.2, P.x, P.z, { loud: !wd.quiet, kind: 'gun' }); // 滅音槍：只有附近的人聽得到
  E.panic(P.x, P.z, wd.quiet ? 12 : wd.proj ? 45 : 34);
  camera.getWorldDirection(TMP);
  const lk = G.prey ? G.prey.aim(camera.position, TMP, wd.range, cam.cur * 0.9) : null; // 準心附近有怪物：先瞄準牠
  const o = camera.position, fpS = G.fpv && G.fpv.active(), mx = fpS ? o.x + TMP.x * 0.6 + Math.cos(cam.yaw) * -0.12 : P.x + fx * 0.6, my = fpS ? o.y + TMP.y * 0.6 - 0.12 : P.y + 1.35, mz = fpS ? o.z + TMP.z * 0.6 - Math.sin(cam.yaw) * -0.12 : P.z + fz * 0.6, n = wd.pellets || 1;
  if (G.arms) G.arms.recoil(wd, fpS);
  if (wd.proj && G.arms) { G.arms.launch(P.cur, mx, my, mz, TMP.x, TMP.y, TMP.z, o, 'player'); G.shake = Math.max(G.shake, 0.3); if (fpS) G.fpv.kick(); return; } // 火箭、榴彈：會飛的彈體
  const bloom = G.arms ? G.arms.bloom(wd) : 1; // 連射越久越散
  for (let k = 0; k < n; k++) {
    let dx = TMP.x + U.rand(-1, 1) * wd.spread * bloom, dy = TMP.y + U.rand(-1, 1) * wd.spread * bloom, dz = TMP.z + U.rand(-1, 1) * wd.spread * bloom;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const h = G.prey ? G.prey.ray(o, dx, dy, dz, wd.range, cam.cur * 0.9, null, lk) : E.fireRay(o.x, o.y, o.z, dx, dy, dz, wd.range, cam.cur * 0.9, null);
    const hx = o.x + dx * h.t, hy = o.y + dy * h.t, hz = o.z + dz * h.t;
    FX.tracer(mx, my, mz, hx, hy, hz);
    if (h.npc) E.hurtNPC(h.npc, wd.dmg * (h.head ? 2.5 : 1), 'player', 'gun', dx, dz);
    else if (h.veh) { E.damageVeh(h.veh, wd.dmg * 0.4, true); FX.part(hx, hy, hz, 'spark', 3, 3); }
    else if (h.t < wd.range) { FX.part(hx, hy, hz, 'spark', 2, 2); if (G.arms) G.arms.impact(hx, hy, hz, wd); }
  }
  FX.part(mx, my, mz, 'spark', 2, 1.5); G.shake = Math.max(G.shake, 0.08 + (wd.rec || 0.02) * 1.5);
  if (G.fpv && G.fpv.active()) { G.fpv.kick(); cam.pitch -= wd.rec || 0.025; } // 第一人稱：每把槍後座力不同（第三人稱在 guns.js 的 kickP）
}
G.attack = attack;

/* ---------- 車輛 ---------- */
function enterVehicle(v) {
  if (v.tow) v = v.tow; // 拖車：上的是車頭
  if (v.dead || P.veh) return;
  if (v.ai) {
    if (v.ai.police) { G.crime(4, v.x, v.z, { alarm: true }); const c = E.spawnCop(v.x - Math.cos(v.yaw) * 1.9, v.z + Math.sin(v.yaw) * 1.9, false); W.collide(c, 0.35); }
    else { const d = E.ejectDriver(v); G.crime(2, v.x, v.z, { kind: 'car', caller: d }); }
    v.ai = null;
  } else if (v.police && !v.derelict) { G.crime(5, v.x, v.z, { alarm: true }); UI.sub('警車有防盜追蹤器！警方已經知道了。', 3); }
  if (v.fallen) { v.fallen = false; v.fallK = 0; v.g.rotation.z = 0; v.g.position.y = v.y; v.slx = v.slz = 0; UI.sub('把機車扶起來了。', 1.5); }
  v.driver = 'player'; v.derelict = false; v.cleanup = false; v.inp = { thr: 0, st: 0, hb: false };
  P.veh = v; P.h.g.visible = v.type === 'scooter'; cam.idle = 2;
  if (v.fuel <= 0) UI.sub('這台車沒油了！', 2.5);
  Sfx.click();
}
G.enterVehicle = enterVehicle;
G.exitVehicle = function (force) {
  const v = P.veh; if (!v) return;
  const side = v.spec.wid / 2 + 0.9, dz0 = v.spec.door || 0; let placed = false; // 大車：從車頭那扇門下車
  for (const s of [1, -1]) { // 先試左側（駕駛座），再試右側
    const x = v.x + Math.cos(v.yaw) * s * side + Math.sin(v.yaw) * dz0, z = v.z - Math.sin(v.yaw) * s * side + Math.cos(v.yaw) * dz0;
    if (v.y > 0.6 ? !!W.hwAt(x, z, v.y + 0.3, -0.6) : !W.blocked(x, z, 0.4)) { P.x = x; P.z = z; placed = true; break; } // 在國道橋面上：下車的位置要在護欄裡面
  }
  if (!placed) { P.x = v.x; P.z = v.z; if (v.y <= 0.6) W.collide(P, 0.4); }
  const sp = Math.abs(v.speed);
  v.driver = null; v.inp = null; P.veh = null;
  P.h.g.visible = true; P.yaw = v.yaw; P.y = W.groundY(P.x, P.z, v.y + 0.3); P.hwRi = v.hwRi; P.hwTop = P.y; P.vy = 0; P.speed = 0;
  Sfx.engine(false, 0);
  if (!force && sp > 12) { UI.sub('高速跳車！', 1.5); G.hurtPlayer(sp * 0.8, null); }
};

/* ---------- 商店 ---------- */
function heal(n) { P.hp = Math.min(100, P.hp + n); Sfx.pickup(); }
const hungry = () => P.hp < 100;
const eat = o => () => G.life.consume(o), canEat = () => P.food < 97 || P.hp < 100, canDrink = () => P.food < 97 || P.energy < 97 || P.hp < 100;
const EATW = '你吃不下了。', DRW = '你喝不下了。';
/* 子彈無限（玩家要求）：身上每把槍的子彈一直補滿，打不完，只是彈匣打空還是要換（R）。G.infAmmo = false 就回到原本要買子彈的規則（自我測試測舊規則時會關掉） */
G.infAmmo = true; const INF_AMMO = 9999;
G.fillAmmo = function () { if (!G.infAmmo) return; for (const w of WORDER) if (P.weapons[w] && !WEAPONS[w].melee && (P.ammo[w] | 0) < INF_AMMO) P.ammo[w] = INF_AMMO; };
function buyGun(id, ammo) { P.weapons[id] = true; P.ammo[id] += ammo; G.setWeapon(id); Sfx.pickup(); save(); }
function robStore() {
  const s = { x: P.x, z: P.z };
  if (G.t - (G.robT === undefined ? -999 : G.robT) < 150) { UI.sub('店員：剛剛才被搶過，收銀機是空的啦！', 3); return; }
  G.robT = G.t;
  if (P.cur === 'fist' && Math.random() < 0.5) { G.crime(3, s.x, s.z, { alarm: true, kind: 'rob' }); UI.sub('店員：空手也想搶？我按警鈴了！', 3); return; }
  const amt = U.randi(500, 1400); P.money += amt; Sfx.cash();
  G.crime(6, s.x, s.z, { alarm: true, kind: 'rob' }); E.panic(s.x, s.z, 25);
  UI.sub('店員：錢都給你！不要傷害我！（搶到 $' + amt + '，警鈴響了）', 4);
}
function changeLook(fn) { const L = Object.assign({}, P.look); fn(L); P.look = L; E.relook(P.h, L); save(); }
const SHOPS = {
  food: () => ({ title: '夜市小吃攤', note: '吃飽才有力氣跑路。', items: [
    { label: '大雞排（飽足 +35、生命 +40）', price: 80, ok: canEat, why: EATW, fn: eat({ food: 35, hp: 40 }) },
    { label: '珍珠奶茶（飽足 +15、精神 +10、生命 +25）', price: 60, ok: canDrink, why: DRW, fn: eat({ food: 15, energy: 10, hp: 25 }) },
    { label: '蚵仔煎（飽足 +45、生命 +60）', price: 110, ok: canEat, why: EATW, fn: eat({ food: 45, hp: 60 }) },
    { label: '地瓜球（飽足 +12、生命 +10）', price: 40, ok: canEat, why: EATW, fn: eat({ food: 12, hp: 10 }) },
  ] }),
  dmarket: s => ({ title: (s && s.name) || '市場', note: '早上最熱鬧，太陽下山就收攤了。', items: [
    { label: '現炒米粉＋貢丸湯（飽足 +45、生命 +40）', price: 75, ok: canEat, why: EATW, fn: eat({ food: 45, hp: 40 }) },
    { label: '紅豆餅三個（飽足 +20、生命 +15）', price: 45, ok: canEat, why: EATW, fn: eat({ food: 20, hp: 15 }) },
    { label: '切盤水果（飽足 +14、精神 +5、生命 +14）', price: 60, ok: canEat, why: EATW, fn: eat({ food: 14, energy: 5, hp: 14 }) },
    { label: '現打甘蔗汁（飽足 +8、精神 +12、生命 +12）', price: 45, ok: canDrink, why: DRW, fn: eat({ food: 8, energy: 12, hp: 12 }) },
  ] }),
  cvs: () => ({ title: '好鄰居便利商店', note: () => 'ATM 存款 $' + P.bank + '（掛掉或被抓都不會被扣）', items: [
    { label: '御飯糰（飽足 +20）', price: 35, ok: canEat, why: EATW, fn: eat({ food: 20, hp: 15 }) },
    { label: '微波便當（飽足 +45）', price: 89, ok: canEat, why: EATW, fn: eat({ food: 45, hp: 30 }) },
    { label: '美式咖啡（精神 +25）', price: 45, ok: () => P.energy < 97, why: '你現在很有精神。', fn: eat({ energy: 25 }) },
    { label: '報紙（可以鋪在地上睡覺，[Z]）', price: 10, fn: () => { P.items.paper++; Sfx.pickup(); UI.sub('買了一份報紙。累了按 [Z] 就能鋪在地上睡。', 3); } },
    { label: '雨傘（下雨時自動撐傘）', price: 150, ok: () => !P.items.umb, why: '你已經有傘了。', fn: () => { P.items.umb = true; Sfx.pickup(); } },
    G.life.jobItem('cvs'),
    { label: 'ATM：把現金全部存進去', ok: () => P.money > 0, why: '身上沒有現金。', fn: () => { P.bank += P.money; P.money = 0; Sfx.cash(); save(); } },
    { label: 'ATM：提領 $1000', ok: () => P.bank > 0, why: '戶頭是空的。', fn: () => { const a = Math.min(1000, P.bank); P.bank -= a; P.money += a; Sfx.cash(); save(); } },
    { label: '搶劫收銀機！', close: true, fn: robStore },
  ] }),
  hardware: () => ({ title: '阿土伯五金行', note: '阿土伯：少年欸，買回去不要亂來捏。', items: [
    { label: '球棒', price: 600, ok: () => !P.weapons.bat, why: '你已經有了。', fn: () => { P.weapons.bat = true; G.setWeapon('bat'); save(); } },
    { label: '西瓜刀', price: 1500, ok: () => !P.weapons.knife, why: '你已經有了。', fn: () => { P.weapons.knife = true; G.setWeapon('knife'); save(); } },
    { label: '開山刀（被警察沒收了可以再買）', price: 1200, ok: () => !P.weapons.machete, why: '你已經有一把了。', fn: () => { P.weapons.machete = true; G.setWeapon('machete'); save(); } },
  ] }),
  black: () => ({ title: '黑市阿龍', note: () => '阿龍：不問來源、不問用途。我這裡只有基本款，要大傢伙去' + ((W.anchors.hospital && W.anchors.hospital.name) || '醫院') + '旁邊找老K。', items: [
    { label: '手槍（附 48 發）', price: 3500, ok: () => !P.weapons.pistol, why: '你已經有了，買子彈就好。', fn: () => buyGun('pistol', 48) },
    { label: '衝鋒槍（附 120 發）', price: 9000, ok: () => !P.weapons.smg, why: '你已經有了，買子彈就好。', fn: () => buyGun('smg', 120) },
    { label: '霰彈槍（附 24 發）', price: 7000, ok: () => !P.weapons.shotgun, why: '你已經有了，買子彈就好。', fn: () => buyGun('shotgun', 24) },
    { label: '手槍子彈 ×48', price: 500, ok: () => !G.infAmmo && !!P.weapons.pistol, why: () => G.infAmmo ? '子彈無限，不用買。' : '你沒有手槍。', fn: () => { P.ammo.pistol += 48; } },
    { label: '衝鋒槍子彈 ×120', price: 1200, ok: () => !G.infAmmo && !!P.weapons.smg, why: () => G.infAmmo ? '子彈無限，不用買。' : '你沒有衝鋒槍。', fn: () => { P.ammo.smg += 120; } },
    { label: '霰彈 ×24', price: 900, ok: () => !G.infAmmo && !!P.weapons.shotgun, why: () => G.infAmmo ? '子彈無限，不用買。' : '你沒有霰彈槍。', fn: () => { P.ammo.shotgun += 24; } },
    { label: '防彈衣', price: 2500, ok: () => P.armor < 100, why: '你身上的防彈衣還是新的。', fn: () => { P.armor = 100; } },
  ] }),
  hospital: (s) => ({ title: s && s.name && s.name.indexOf('急診') > 0 ? s.name.replace(' 急診', '急診') : ((W.anchors.hospital && W.anchors.hospital.name) || '醫院') + '急診', note: '護理師：健保卡帶了嗎？', items: [
    { label: '掛急診（生命全滿）', price: 300, ok: hungry, why: '你很健康，不要浪費醫療資源。', fn: () => heal(100) },
  ] }),
  garage: () => {
    const v = P.veh;
    return { title: '阿義修車廠', note: '阿義：烤漆換色之後，條子就認不出這台車了。', items: [
      { label: '修車（車體全新）', price: 500, ok: () => v.hp < v.spec.hp, why: '這台車沒有壞。', fn: () => { v.hp = v.spec.hp; v.burn = 0; } },
      { label: '烤漆換色（洗掉通緝）', price: 1500, ok: () => !P.seen, why: '警察正盯著你，沒辦法偷偷烤漆！',
        fn: () => { E.recolor(v, U.pick(PAINT.filter(c => c !== v.color))); if (P.wanted > 0) { E.clearWanted(); UI.sub('換了顏色，警察認不出你了。', 3); } } },
    ] };
  },
  gas: (s) => {
    const v = P.veh;
    return { title: (s && s.name) || '加油站', note: () => '目前油量 ' + Math.round(v.fuel * 100) + '%', items: () => [
      { label: '加滿油', price: Math.max(20, Math.ceil((1 - v.fuel) * 40) * 10), ok: () => v.fuel < 0.97, why: '油箱是滿的。', fn: () => { v.fuel = 1; v.noFuelMsg = false; } },
      { label: '簡易修車', price: 700, ok: () => v.hp < v.spec.hp, why: '這台車沒有壞。', fn: () => { v.hp = v.spec.hp; v.burn = 0; } },
    ] };
  },
  cloth: () => ({ title: '潮流服飾店', note: '換一身行頭——沒被警察盯著時可以降低通緝。', items: [
    { label: '換一件新上衣', price: 300, fn: () => {
      changeLook(L => { L.shirt = U.pick(E.SHIRTS.filter(c => c !== P.look.shirt)); });
      if (P.wanted > 0) {
        if (P.seen) UI.sub('警察正看著你換衣服……沒用啦！', 3);
        else if (P.wanted <= 1) { E.clearWanted(); UI.sub('換了衣服，警察認不出你了。', 3); }
        else { P.wanted--; P.heat = [0, 1, 5, 12, 24, 42][P.wanted]; P.evadeT = 0; UI.sub('換了衣服，通緝降了一級。', 3); }
      }
    } },
    { label: '戴上／脫下帽子', price: 100, fn: () => changeLook(L => { L.hat = (L.hat === null || L.hat === undefined) ? U.pick([0x111111, 0xc0392b, 0x2980b9]) : null; }) },
  ] }),
  claw: () => ({ title: '夾娃娃機', note: '一次 $30，夾到限量公仔可以轉賣！', items: [
    { label: '投幣夾一次', price: 30, fn: () => UI.timing({ title: '看準時機放下爪子！', zone: [0.44, 0.58], speed: 1.5, onDone: ok => {
      if (ok) { P.money += 250; UI.sub('夾到限量公仔！轉手賣了 $250。', 3); Sfx.win(); } else { UI.sub('爪子太鬆了……差一點點。', 2.5); Sfx.click(); }
    } }) },
  ] }),
  hoop: () => ({ title: '籃球場鬥牛', note: '阿伯：投進一球，五十變一百五啦！', items: [
    { label: '下注 $50 投一球', price: 50, fn: () => UI.timing({ title: '在綠色區域出手！', zone: [0.4, 0.56], speed: 2.1, onDone: ok => {
      if (ok) { P.money += 150; UI.sub('唰！空心進籃！贏了 $150。', 3); Sfx.win(); } else { UI.sub('打鐵……', 2); Sfx.click(); }
    } }) },
  ] }),
};
/* 小吃攤、餐廳外帶窗口：依店名猜賣什麼。[名稱, 價錢, 飽足, 生命, 精神] */
const STALLFOOD = [
  [/水果/, [['切盤水果', 60, 14, 14, 5], ['芭樂一袋', 50, 12, 10], ['香蕉一串', 45, 16, 10]]], [/青菜|高麗菜|番茄/, [['水煮玉米', 40, 16, 10], ['番茄一袋', 50, 10, 12]]],
  [/海產/, [['現烤小卷', 120, 28, 35], ['鮮魚湯', 80, 22, 30]]], [/豬肉|土雞/, [['白斬雞一份', 120, 35, 38], ['滷豬腳', 130, 40, 40]]],
  [/雞排|鹽酥雞|炸|魷魚/, [['大雞排', 80, 35, 40], ['鹽酥雞', 70, 30, 30], ['甜不辣', 40, 15, 10]]],
  [/蚵仔煎/, [['蚵仔煎', 75, 40, 35], ['蚵仔湯', 50, 15, 12]]], [/臭豆腐|鴨血/, [['臭豆腐', 60, 30, 25], ['麻辣鴨血', 60, 25, 20]]],
  [/香腸|大腸/, [['烤香腸', 40, 15, 10], ['大腸包小腸', 65, 35, 25]]], [/滷味|鴨頭|鹽水雞/, [['滷味一盤', 90, 35, 30], ['鹽水雞', 100, 35, 30]]],
  [/藥燉|排骨/, [['藥燉排骨', 70, 30, 40], ['排骨飯', 85, 45, 30]]], [/刈包|潤餅|蔥油餅|車輪餅|地瓜|章魚|玉米/, [['招牌小點', 50, 22, 15], ['兩份帶走', 90, 40, 28]]],
  [/拉麵|牛肉麵|麵線|意麵|麵/, [['招牌麵', 110, 45, 40], ['乾麵', 55, 30, 20], ['貢丸湯', 35, 10, 8]]],
  [/飯|便當|滷肉|自助|燒臘|丼/, [['便當', 90, 50, 30], ['滷肉飯', 40, 30, 20], ['味噌湯', 20, 6, 5]]],
  [/餃|包子|饅頭|鍋貼/, [['水餃十顆', 60, 35, 20], ['鍋貼十個', 65, 35, 20], ['酸辣湯', 35, 10, 8]]],
  [/牛排/, [['牛排套餐', 220, 60, 60], ['玉米濃湯', 30, 8, 5]]], [/火鍋|麻辣|涮/, [['個人小火鍋', 180, 55, 50]]],
  [/漢堡|麥當勞|肯德基|摩斯|炸雞|披薩|Pizza/i, [['漢堡套餐', 160, 50, 35], ['薯條', 50, 15, 8], ['可樂', 35, 5, 3, 8]]],
  [/咖啡|Coffee|cafe|星巴克|路易莎|伯朗|cama/i, [['美式咖啡', 60, 0, 0, 25], ['拿鐵', 80, 8, 5, 22], ['可頌', 55, 18, 10]]],
  [/早餐|蛋餅|吐司|晨/, [['蛋餅＋奶茶', 55, 30, 15, 5], ['火腿蛋吐司', 45, 25, 12], ['蘿蔔糕', 35, 20, 10]]],
  [/冰|豆花|甜|木瓜牛奶|果汁/, [['豆花', 40, 12, 8], ['芒果冰', 90, 18, 12], ['木瓜牛奶', 55, 12, 8, 5]]],
  [/茶|飲|奶|50嵐|清心|迷客夏|CoCo|可不可|大苑子|珍煮丹|老賴/i, [['珍珠奶茶', 60, 15, 15, 10], ['四季春', 40, 5, 8, 8], ['冬瓜檸檬', 45, 5, 8, 8]]],
  [/粄條|客家/, [['客家粄條', 70, 38, 30], ['客家小炒', 120, 30, 30]]],
];
function stallMenu(s) {
  if (s.stall === 'convenience') return Object.assign(SHOPS.cvs(), { title: s.name });
  const hit = STALLFOOD.find(e => e[0].test(s.name)), list = hit ? hit[1] : [['招牌套餐', 100, 45, 35], ['小菜', 40, 12, 10], ['飲料', 30, 5, 5, 5]];
  return { title: s.name, note: s.night ? '老闆：帥哥美女，來喔！剛炸好的！' : '老闆：內用還是外帶？', items: list.map(it => ({ label: it[0] + '（飽足 +' + it[2] + (it[4] ? '、精神 +' + it[4] : '') + '）', price: it[1], ok: it[2] > 0 ? canEat : canDrink, why: it[2] > 0 ? EATW : DRW, fn: eat({ food: it[2], hp: it[3], energy: it[4] || 0 }) })) };
}
SHOPS.stall = stallMenu; SHOPS.nstall = stallMenu;
/* 走進店裡跟店員買東西 */
G.roomMenu = function (room, n) {
  const T = {
    grocery: { title: room.name, note: '老闆：要什麼自己拿。', items: [{ label: '茶葉蛋（飽足 +10）', price: 15, ok: canEat, why: EATW, fn: eat({ food: 10, hp: 5 }) }, { label: '便當（飽足 +50）', price: 85, ok: canEat, why: EATW, fn: eat({ food: 50, hp: 30 }) }, { label: '提神飲料（精神 +20）', price: 35, ok: () => P.energy < 97, why: '你現在很有精神。', fn: eat({ energy: 20 }) }, { label: '報紙（打地鋪用）', price: 10, fn: () => { P.items.paper++; Sfx.pickup(); } }] },
    eatery: { title: room.name, note: G.clock < 10.5 ? '老闆：早餐有蛋餅、蘿蔔糕喔！' : '老闆：內用外帶？', items: G.clock < 10.5 ? [{ label: '蛋餅＋奶茶（飽足 +30）', price: 55, ok: canEat, why: EATW, fn: eat({ food: 30, energy: 5, hp: 15 }) }, { label: '蘿蔔糕（飽足 +20）', price: 35, ok: canEat, why: EATW, fn: eat({ food: 20, hp: 10 }) }, { label: '鐵板麵（飽足 +35）', price: 60, ok: canEat, why: EATW, fn: eat({ food: 35, hp: 15 }) }]
      : [{ label: '招牌麵（飽足 +45）', price: 90, ok: canEat, why: EATW, fn: eat({ food: 45, hp: 40 }) }, { label: '滷肉飯（飽足 +35）', price: 55, ok: canEat, why: EATW, fn: eat({ food: 35, hp: 25 }) }, { label: '切一盤小菜（飽足 +12）', price: 40, ok: canEat, why: EATW, fn: eat({ food: 12, hp: 10 }) }] },
    drinks: { title: room.name, note: '店員：甜度冰塊？', items: [{ label: '珍珠奶茶（飽足 +15、精神 +10）', price: 60, ok: canDrink, why: DRW, fn: eat({ food: 15, energy: 10, hp: 15 }) }, { label: '冬瓜檸檬（精神 +8）', price: 40, ok: canDrink, why: DRW, fn: eat({ food: 5, energy: 8, hp: 10 }) }] },
    breakfast: { title: room.name, note: '阿姨：帥哥美女要吃什麼？', items: [{ label: '蛋餅＋大冰奶（飽足 +30、精神 +5）', price: 60, ok: canEat, why: EATW, fn: eat({ food: 30, energy: 5, hp: 15 }) }, { label: '火腿蛋吐司（飽足 +25）', price: 45, ok: canEat, why: EATW, fn: eat({ food: 25, hp: 12 }) }, { label: '蘿蔔糕加蛋（飽足 +25）', price: 45, ok: canEat, why: EATW, fn: eat({ food: 25, hp: 12 }) }, { label: '鐵板麵＋荷包蛋（飽足 +40）', price: 70, ok: canEat, why: EATW, fn: eat({ food: 40, hp: 20 }) }, { label: '熱豆漿（精神 +6）', price: 20, ok: canDrink, why: DRW, fn: eat({ food: 6, energy: 6, hp: 5 }) }] },
    cvs: Object.assign(SHOPS.cvs(), { title: room.name }),
    lobby: { title: room.name, note: '管理員：找哪一戶？要上頂樓的話電梯在後面。', items: [{ label: '問管理員今天有沒有什麼事', fn: () => UI.sub('管理員：' + U.pick(['樓上又在裝潢，吵死了。', '最近常有人來發傳單，我都趕出去。', '頂樓風景不錯喔，可以看到整個中壢。', '下個月要收管理費了。']), 3.5) }] },
    pharmacy: { title: room.name, note: '藥師：哪裡不舒服？', items: [{ label: 'OK 繃與藥膏（生命 +30）', price: 70, ok: hungry, why: '你沒有受傷。', fn: () => heal(30) }, { label: '急救包（生命全滿）', price: 220, ok: hungry, why: '你沒有受傷。', fn: () => heal(100) }] },
    clothes: { title: room.name, note: '店員：都可以試穿喔。', items: [{ label: '換一件上衣顏色', price: 150, fn: () => changeLook(L => { L.shirt = U.pick(E.SHIRTS.filter(c => c !== P.look.shirt)); }) }, { label: '換成連帽外套', price: 300, fn: () => changeLook(L => { L.top = 'hoodie'; }) }, { label: '換成西裝', price: 800, fn: () => changeLook(L => { L.top = 'suit'; L.inner = 0xc0392b; L.shoes = 'leather'; }) }, { label: '戴上／脫下帽子', price: 100, fn: () => changeLook(L => { L.hat = (L.hat === null || L.hat === undefined) ? 'cap' : null; L.hatColor = U.pick([0x111111, 0xc0392b, 0x2980b9]); }) }] },
    scooter: { title: room.name, note: '老闆：車牽進來我才能修，這裡先賣你零件。', items: [{ label: '安全帽內襯與手套（護甲 +25）', price: 200, ok: () => P.armor < 100, why: '已經穿滿了。', fn: () => { P.armor = Math.min(100, P.armor + 25); Sfx.pickup(); } }] },
  };
  if (!E.isOpen(room.type)) { UI.sub(room.name + '已經打烊了。', 2.5); return; }
  if (room.type === 'shop' && room.sub === 'clinic') T.shop = Object.assign({}, T.pharmacy, { note: '護理師：先掛號，醫生等一下就看你。' });
  else if (room.type === 'shop' && room.sub === 'bank') T.shop = { title: room.name, note: () => '存款 $' + P.bank, items: SHOPS.cvs().items.filter(i => i && /^ATM/.test(i.label)) };
  else if (room.type === 'shop' && room.sub === 'beauty') T.shop = { title: room.name, note: '設計師：今天想剪什麼樣子？', items: [{ label: '剪短髮（清潔 +15）', price: 200, fn: () => { changeLook(L => { L.hairStyle = 'short'; }); G.life.consume({ clean: 15 }); } }, { label: '理平頭（清潔 +15）', price: 150, fn: () => { changeLook(L => { L.hairStyle = 'buzz'; }); G.life.consume({ clean: 15 }); } }, { label: '洗頭（清潔 +30）', price: 250, fn: () => G.life.consume({ clean: 30 }) }] };
  const d = T[room.type] || (G.life.menus[room.type] && G.life.menus[room.type]({ name: room.name })); if (!d) return;
  if (Array.isArray(d.items)) d.items = d.items.filter(Boolean);
  const job = G.life.jobItem(room.type); if (job && d.items && !d.items.some(i => i && i.label === job.label)) d.items.push(job);
  UI.menu(d);
};
function openShop(s) {
  const def = SHOPS[s.id] || G.life.menus[s.id]; if (!def) return;
  if (s.veh && !P.veh) { UI.sub('把車開進來才能使用。', 2); return; }
  if (!E.isOpen(s.id)) { const h = E.HOURS[s.id]; UI.sub(s.name + '已經打烊了（營業時間 ' + h[0] + ':00–' + (h[1] % 24) + ':00）。', 3); return; }
  const d = def(s); if (Array.isArray(d.items)) d.items = d.items.filter(Boolean); UI.menu(d);
}
G.openShop = openShop;
const TAXI = []; // 計程車目的地：真實地點（W.setupAnchors 之後才知道座標）
function taxiList() {
  if (!TAXI.length) for (const id of ['station', 'market', 'market2', 'hospital', 'temple', 'sogo', 'cycu', 'ncu', 'garage', 'river', 'gas', 'police', 'park', 'camp']) { const a = W.anchors[id]; if (!a) continue; const sp = W.spot(id); TAXI.push([a.label || a.name, sp.x, sp.z, 'zhongli', Math.atan2(a.x - sp.x, a.z - sp.z)]); }
  if (!TAXI.more) { TAXI.more = true; for (const id of W.moreSpots) { const a = W.anchors[id]; if (a.label) TAXI.push([a.label, a.cx, a.cz, a.d, Math.atan2(a.x - a.cx, a.z - a.cz)]); } }
  return TAXI;
}
function callTaxi() {
  if (P.veh) return;
  // 跳表：起跳 85 元（1.25 公里），之後每 200 公尺 5 元；路程用直線距離乘 1.3 估算
  const fare = d => { const m = U.dist(P.x, P.z, d[1], d[2]) * 1.3; return 85 + Math.max(0, Math.ceil((m - 1250) / 200)) * 5; };
  UI.menu(W.destMenu({ title: '叫小黃（計程車）', note: '跳表計費（起跳 85 元）。被通緝或出任務時司機不載。', list: taxiList().concat(G.boat ? G.boat.taxi() : []).map(d => ({ n: d[0], x: d[1], z: d[2], d: d[3] || (W.placeAt(d[1], d[2]) || W.places[0]).id, q: d })) /* 碼頭沒有寫區名：照位置查 */, item: ({ q: d }) => ({
    label: d[0] + '（約 ' + (U.dist(P.x, P.z, d[1], d[2]) * 1.3 / 1000).toFixed(1) + ' 公里）', price: fare(d), close: true, ok: () => P.wanted === 0 && !MS.active, why: '司機：我不載麻煩人物，也不耽誤你辦正事！',
    fn: () => { const h = U.dist(P.x, P.z, d[1], d[2]) * 1.3 / 8 / 3600 + 0.08; placeAt(d[1], d[2], d[4]); /* 下車時面向目的地 */ G.life.advance(h); UI.fadeA = 1; UI.fade(0, 1.2); UI.sub('司機：到囉，' + d[0] + '！', 2.5); },
  }) }));
}

/* ---------- 玩家更新 ---------- */
function nearestInteract() {
  if (G.loot && G.loot.inside && G.loot.inside()) return G.loot.interact(); // 在別人家裡：搜櫃子、開關燈、出去（loot.js）
  for (const g of MS.givers) if (U.dist(g.npc.x, g.npc.z, P.x, P.z) < 2.8) return { label: '和' + g.name + '交談', act: () => MS.talk(g) };
  { const ic = G.inc && G.inc.interact(); if (ic) return ic; } // 路上的突發事件：勸架、撲倒小偷、急救…
  { const gi = G.gangs && G.gangs.interact && G.gangs.interact(); if (gi) return gi; } // 街頭幫派：繳保護費、說想加入、嗆聲（gangs.js）
  { const ti = G.train && G.train.interact(); if (ti) return ti; } // 火車站：買票進站、上車、出站（train.js）
  for (const f of G.interacts) { const it = f(); if (it) return it; } // 後來加的系統：回傳 { label, act } 或 null
  for (const s of W.shops) if (U.dist(s.x, s.z, P.x, P.z) < s.r) return { label: s.name + (s.veh ? '（要把車開進來）' : '') + (E.isOpen(s.id) ? '' : '（打烊）'), act: () => openShop(s) };
  for (const b of (W.busStops || [])) if (U.dist(b.x, b.z, P.x, P.z) < 2.4) return { label: '搭公車（$15）', act: () => UI.menu(G.life.menus.bus()) };
  if (P.roof) { const r = P.roof; if (U.dist(P.x, P.z, r.dx, r.dz) < 2.2) return { label: '搭電梯下樓', act: () => leaveRoof() }; return null; }
  const rm = P.room;
  if (rm && rm.type === 'lobby' && U.dist(P.x, P.z, rm.ex, rm.ez) < 1.8) return { label: '搭電梯到頂樓（' + Math.max(2, Math.round((rm.b.h - 0.6) / 3.3)) + ' 樓）', act: () => goRoof(rm) };
  if (G.meal && G.meal.carry && !P.veh && !P.roof) { const st = G.meal.nearSeat(P.x, P.z, 1.15); if (st) return { label: '坐下來吃' + G.meal.carry.name, act: () => G.meal.sitDown(st) }; }
  if (rm && rm.type === 'temple' && rm.pray && U.dist(P.x, P.z, rm.pray.x, rm.pray.z) < 2.4) return { label: '拜拜、上香：' + rm.name, act: () => G.roomMenu(rm) };
  if (rm && rm.type !== 'home' && rm.type !== 'lobby' && rm.type !== 'temple') return { label: (FOODT[rm.type] ? '點餐：' : '跟店員買東西：') + rm.name + (E.isOpen(rm.type) ? '' : '（打烊）'), act: () => G.roomMenu(rm) };
  let bn = null, bd = 2.6;
  for (const n of G.npcs) {
    if (n.hp <= 0 || n.air || !n.persona || n.mission || (n.state !== 'walk' && n.state !== 'return' && n.state !== 'idle' && n.state !== 'chat' && n.state !== 'follow' && n.state !== 'react' && n.state !== 'watch')) continue;
    const d = U.dist(n.x, n.z, P.x, P.z); if (d < bd) { bd = d; bn = n; }
  }
  if (bn) return { label: '和' + bn.name + '交談', act: () => E.talkTo(bn) };
  { const st = G.meal && !P.veh && G.meal.nearSeat(P.x, P.z, 0.8); if (st) return { label: '坐下休息', act: () => G.meal.sitDown(st) }; }
  return null;
}
/* 大樓：搭電梯上頂樓。頂樓時不跟這棟樓本身碰撞，改成不能走出屋頂邊緣（女兒牆） */
const FOODT = { eatery: 1, breakfast: 1, drinks: 1, grocery: 1, cvs: 1 };
function roofSpot(b) { // 屋頂上離樓梯間最近、離邊緣夠遠的點
  const p = b.p; let best = null;
  for (let k = 0; k < 40 && !best; k++) { const t = k / 40, x = b.cx + (W.hash(b.i, k) - 0.5) * (b.bb[2] - b.bb[0]) * (1 - t * 0.9), z = b.cz + (W.hash(b.i, k + 99) - 0.5) * (b.bb[3] - b.bb[1]) * (1 - t * 0.9); if (roofIn(b, x, z, 1.2)) best = { x, z }; }
  return best || { x: b.cx, z: b.cz };
}
/* 不管被什麼推到樓外：拉回屋頂上最近的地方，不會卡在半空中 */
function roofBack(b) { let s = null, sd = 1e9; for (let k = 0; k < 90; k++) { const x = U.lerp(b.bb[0], b.bb[2], W.hash(b.i, k)), z = U.lerp(b.bb[1], b.bb[3], W.hash(b.i, k + 199)), d = U.dist(x, z, P.x, P.z); if (d < sd && roofIn(b, x, z, 0.6)) { sd = d; s = [x, z]; } } if (s) { P.x = s[0]; P.z = s[1]; P.vx = P.vz = 0; } }
function roofIn(b, x, z, m) { if (!W.geo.pip(b.p, x, z)) return false; const p = b.p; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if (W.geo.near(x, z, p[j], p[j + 1], p[i], p[i + 1])[3] < m * m) return false; return true; }
function goRoof(rm) {
  const b = rm.b, sp = roofSpot(b);
  UI.fadeA = 1; UI.fade(0, 1.2); G.life.advance(0.03);
  P.roof = { b, y: b.h + 0.02, dx: sp.x, dz: sp.z, rm }; P.room = null;
  P.x = sp.x + 1.6; P.z = sp.z; if (!roofIn(b, P.x, P.z, 0.6)) { P.x = sp.x; P.z = sp.z; } P.y = P.roof.y; P.vy = 0;
  if (!W.roofDoor) W.roofDoor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), new THREE.MeshLambertMaterial({ color: 0xcfcac0 }));
  W.roofDoor.position.set(sp.x, P.roof.y + 1.3, sp.z); scene.add(W.roofDoor);
  UI.sub('到頂樓了。這裡看得到整個中壢。走回樓梯間（灰色小屋）按 [E] 搭電梯下樓。', 5);
}
function leaveRoof() {
  const r = P.roof; if (!r) return; P.roof = null; if (W.roofDoor) scene.remove(W.roofDoor);
  UI.fadeA = 1; UI.fade(0, 1.2); G.life.advance(0.03);
  P.x = r.rm.ex; P.z = r.rm.ez; P.y = W.groundY(P.x, P.z); P.vy = 0; UI.sub('回到一樓大廳。', 2);
}
G.goRoof = goRoof; G.leaveRoof = leaveRoof;
/* 車頂、引擎蓋可以站：在車子範圍內（往內縮一點）就回傳那個位置的頂面高度，不在範圍內回傳 -1e9 */
function vehTopAt(v, x, z, shrink) {
  if (v.type === 'scooter' || v === P.veh) return -1e9;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = x - v.x, dz = z - v.z, lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
  if (Math.abs(lz) > v.spec.len / 2 - shrink || Math.abs(lx) > v.spec.wid / 2 - shrink) return -1e9;
  return v.y + MD.carTop(v.type, lz);
}
/* 靠近車子、面向車子按跳：爬上去（車子不能開太快） */
function climbTarget() {
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  for (const v of G.vehicles) {
    if (v.type === 'scooter' || v.spec.boat || Math.abs(v.speed) > 3 || Math.abs(v.x - P.x) > v.spec.len / 2 + 1 || Math.abs(v.z - P.z) > v.spec.len / 2 + 1) continue;
    const vx = Math.sin(v.yaw), vz = Math.cos(v.yaw), dx = P.x - v.x, dz = P.z - v.z, lz = dx * vx + dz * vz, lx = -dx * vz + dz * vx, hl = v.spec.len / 2, hw = v.spec.wid / 2;
    const ox = Math.max(0, Math.abs(lx) - hw), oz = Math.max(0, Math.abs(lz) - hl); if (Math.hypot(ox, oz) > 0.85) continue; // 離車身 85 公分內
    const tx = U.clamp(lx, -hw + 0.45, hw - 0.45), tz = U.clamp(lz, -hl + 0.5, hl - 0.5), wx = v.x + vx * tz - vz * tx, wz = v.z + vz * tz + vx * tx;
    const ddx = wx - P.x, ddz = wz - P.z, dl = Math.hypot(ddx, ddz) || 1; if ((ddx * fx + ddz * fz) / dl < 0.35) continue; // 要面向車子
    return { v, lx: tx, lz: tz };
  }
  return null;
}
/* 蹲下（C）；動作選單（X）：坐在地上、躺下、跳舞。走路、按 E 或跳就停下來 */
const DANCES = ['搖擺舞', '機器人舞', '拍手扭腰'];
G.toggleCrouch = function () { if (P.veh || P.dead || P.act) return; P.crouch = !P.crouch; UI.sub(P.crouch ? '蹲下。（再按 C 站起來；蹲著走得慢）' : '站起來。', 1.4); };
G.startAct = function (k, d) {
  if (P.veh || P.dead || P.sit || P.vault || P.climb) return;
  P.crouch = false; P.act = k; P.actT = 0; P.danceK = d || 0;
  if (k === 'dance') E.notice('dance', P.x, P.z, 9);
  UI.sub(k === 'sitf' ? '坐在地上休息一下。（走路或按 E 起來）' : k === 'lie' ? '躺在地上看天空。（走路或按 E 起來）' : '跳' + DANCES[P.danceK] + '！（走路或按 E 停下來）', 2.2);
};
G.stopAct = function () { if (!P.act) return; P.act = null; P.actT = 0; };
G.actMenu = function () {
  if (P.act) { G.stopAct(); return; }
  UI.menu({ title: '動作', note: '走路、按 E 或跳就會停下來。', items: [
    { label: P.crouch ? '站起來（C）' : '蹲下（C）', close: true, fn: () => G.toggleCrouch() },
    ...(G.loot && G.loot.bagItem ? [G.loot.bagItem()] : []), // 搜刮來的東西（loot.js）
    { label: '坐在地上', close: true, fn: () => G.startAct('sitf') },
    { label: '躺下', close: true, fn: () => G.startAct('lie') },
    { label: '跳舞：' + DANCES[0], close: true, fn: () => G.startAct('dance', 0) },
    { label: '跳舞：' + DANCES[1], close: true, fn: () => G.startAct('dance', 1) },
    { label: '跳舞：' + DANCES[2], close: true, fn: () => G.startAct('dance', 2) },
  ] });
};
/* 面前有矮牆、欄杆、攤子、花台、垃圾桶（0.5～2.45 m 高）：按跳翻過去，另一邊要有地方站 */
function vaultTarget(gy) {
  if (P.roof) return null;
  if (W.hwVault) { const hv = W.hwVault(P, gy); if (hv) return hv; } // 國道橋面的護欄：翻過去（外面是空的就會掉下去）
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw); let top = 0, dW = 0;
  for (let d = 0.35; d <= 1.05; d += 0.1) { const h = W.obstacleH(P.x + fx * d, P.z + fz * d, 0.12); if (h > top) { top = h; dW = d; } if (top > 0 && d > dW + 0.25) break; }
  if (top >= 99 && G.swim) return G.swim.vaultInto(gy, fx, fz); // 前面是水（河岸欄杆、橋、埤塘圍籬）：翻過去跳進水裡（swim.js）
  if (top < 0.5 || top > 3.0) return null;
  if (top > 2.45) { let ts = 0; for (let d = 0.35; d <= 1.05; d += 0.1) ts = Math.max(ts, W.obstacleH(P.x + fx * d, P.z + fz * d, 0.12, true)); if (ts < top - 0.01) return null; } // 高的只能爬實心的牆（不爬路燈、樹）
  const kind = top <= 1.3 ? 1 : top <= 2.45 ? 2 : 3, wx = P.x + fx * dW, wz = P.z + fz * dW; // 1 單手側翻、2 雙手撐上去、3 跳起來抓牆頭爬上去
  for (let d = dW + 0.75; d <= dW + 2.4; d += 0.15) {
    const x = P.x + fx * d, z = P.z + fz * d;
    if (W.obstacleH(x, z, 0.42) > 0) continue;
    const y1 = W.groundY(x, z); if (Math.abs(y1 - gy) > 1.2) continue;
    return { sx: P.x, sz: P.z, ex: x, ez: z, wx, wz, y0: P.y, top: gy + top, y1, t: 0, dur: kind === 1 ? 0.6 : kind === 2 ? 0.8 + top * 0.15 : 2.4, h: top, kind };
  }
  return null;
}
function updateFoot(dt, busy) {
  // 站在車上：跟著車子一起移動、轉向（車子是上一格動的）
  if (P.onVeh && (!G.vehicles.includes(P.onVeh) || Math.abs(P.y - vehTopAt(P.onVeh, P.x, P.z, -0.3)) > 0.4)) P.onVeh = null; // 傳送、上下車之後就不算站在車上了
  if (P.onVeh && P.onPrev) { const v = P.onVeh, pr = P.onPrev, dy = v.yaw - pr.yaw, c = Math.cos(dy), s = Math.sin(dy), rx = P.x - pr.x, rz = P.z - pr.z; P.x = v.x + rx * c + rz * s; P.z = v.z - rx * s + rz * c; P.y += v.y - pr.y; P.yaw += dy; cam.yaw += dy; }
  const inH = !!(G.loot && G.loot.inside && G.loot.inside()); // 在房子裡（loot.js）：只跟室內的牆和家具碰撞
  if (!inH && G.swim && G.swim.foot(dt, busy)) return; // 跳進河裡、游泳、從階梯走進水裡（swim.js）
  // 爬車中：雙手撐著，身體沿著弧線上到車頂
  if (P.climb) {
    // 三段：先靠到車邊 → 手撐車頂把身體撐上去 → 跨進車頂（座標都跟著車子算，車子動了也沒關係）
    const c = P.climb, v = c.v; c.t = Math.min(1, c.t + dt / c.dur);
    const sm = (u, a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, u = c.t, h = sm(u, 0, 0.25), k = sm(u, 0.55, 1), up = sm(u, 0.15, 0.7);
    const lx = U.lerp(U.lerp(c.sx, c.ex, h), c.lx, k), lz = U.lerp(U.lerp(c.sz, c.ez, h), c.lz, k), vx = Math.sin(v.yaw), vz = Math.cos(v.yaw), ty = v.y + MD.carTop(v.type, c.lz);
    P.x = v.x + vx * lz - vz * lx; P.z = v.z + vz * lz + vx * lx; P.y = U.lerp(c.y0, ty, up) + Math.sin(k * Math.PI) * 0.06; P.vy = 0; P.speed = 0;
    P.yaw = U.angLerp(P.yaw, Math.atan2((v.x + vx * c.lz - vz * c.lx) - P.x, (v.z + vz * c.lz + vx * c.lx) - P.z) || P.yaw, 8 * dt);
    if (c.t >= 1) { P.climb = null; P.y = ty; P.onVeh = v; P.onPrev = { x: v.x, z: v.z, y: v.y, yaw: v.yaw }; UI.sub('爬上車頂了。走到邊邊就會跳下去。', 2); }
    else P.onPrev = { x: v.x, z: v.z, y: v.y, yaw: v.yaw };
    return;
  }
  // 翻牆中：跑上前、手撐牆頭把身體撐過去，再落到另一邊
  if (P.vault) {
    const c = P.vault; c.t = Math.min(1, c.t + dt / c.dur); const u = c.t, sm = (a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    if (c.kind === 3) { // 高牆：先靠到牆邊，跳起來雙手抓牆頭、掛著，引體向上，一腳跨上牆頭，再往另一邊跳下
      const dx = c.wx - c.sx, dz = c.wz - c.sz, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl, hx = c.wx - ux * 0.38, hz = c.wz - uz * 0.38, a1 = sm(0, 0.16), a2 = sm(0.6, 0.76), a3 = sm(0.8, 1);
      const bx = U.lerp(U.lerp(c.sx, hx, a1), c.wx, a2), bz = U.lerp(U.lerp(c.sz, hz, a1), c.wz, a2); P.x = U.lerp(bx, c.ex, a3); P.z = U.lerp(bz, c.ez, a3);
      const hang = c.top - 1.95; P.y = u < 0.16 ? U.lerp(c.y0, hang, Math.sin(u / 0.16 * Math.PI / 2)) : u < 0.42 ? hang + Math.sin(u * 40) * 0.03 : u < 0.6 ? U.lerp(hang, c.top - 0.95, sm(0.42, 0.6)) : u < 0.8 ? U.lerp(c.top - 0.95, c.top + 0.02, sm(0.6, 0.78)) : U.lerp(c.top + 0.02, c.y1, Math.pow(sm(0.8, 1), 1.7));
    } else {
    const fw = sm(0.08, 0.92), apex = c.top + (c.kind === 1 ? 0.2 : 0.12);
    P.x = U.lerp(c.sx, c.ex, fw); P.z = U.lerp(c.sz, c.ez, fw);
    P.y = u < 0.55 ? U.lerp(c.y0, apex, Math.sin(Math.min(1, u / 0.55) * Math.PI / 2)) : U.lerp(apex, c.y1, Math.pow((u - 0.55) / 0.45, 1.6));
    }
    P.vy = 0; P.speed = 0; P.yaw = U.angLerp(P.yaw, Math.atan2(c.ex - c.sx, c.ez - c.sz), 10 * dt);
    if (c.t >= 1) { P.vault = null; P.y = c.y1; P.landT = 0.32; P.jumpT = undefined; }
    return;
  }
  const ox = P.x, oz = P.z; let carTop = -1e9, onCar = null;
  let f = 0, s = 0;
  if (!busy) { f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0); s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); }
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  let dx = fx * f - fz * s, dz = fz * f + fx * s, sp = 0;
  const m = Math.hypot(dx, dz);
  if (m > 0) {
    const run = K('ShiftLeft') || K('ShiftRight'); if (run && P.crouch) P.crouch = false; // 蹲著按跑步：站起來跑
    dx /= m; dz /= m; sp = run ? (P.energy < 15 || P.food <= 0 ? 6 : 7.6) * (P.runMul || 1) * (inH ? 0.72 : 1) : P.crouch ? (inH ? 1.5 : 1.9) : inH ? 3 : 4.3; // 太累、太餓跑不快；蹲著走很慢；屋子裡地方小，走慢一點
    P.yaw = U.angLerp(P.yaw, Math.atan2(dx, dz), 11 * dt);
  }
  { // 起步、停下、轉彎有加減速（跑步加速比較猛、煞停最快），不再一按就全速、一放開就定住
    const tvx = m > 0 ? dx * sp : 0, tvz = m > 0 ? dz * sp : 0, acc = m > 0 ? (sp > 5 ? 15 : 12) : 18;
    P.vx = P.vx || 0; P.vz = P.vz || 0; if (P.lmx !== undefined && Math.hypot(ox - P.lmx, oz - P.lmz) > 2.5) P.vx = P.vz = 0; // 剛傳送（計程車、重生）：不要帶著原本的速度滑出去
    const ex = tvx - P.vx, ez = tvz - P.vz, el = Math.hypot(ex, ez), st = Math.min(el, acc * dt);
    if (el > 1e-6) { P.vx += ex / el * st; P.vz += ez / el * st; }
    P.x += P.vx * dt; P.z += P.vz * dt; P.lmx = P.x; P.lmz = P.z;
  }
  P.speed = Math.hypot(P.vx, P.vz);
  if (P.roof) { // 頂樓：只能在女兒牆裡面走，樓梯間也擋人
    const b = P.roof.b; if (!roofIn(b, P.x, P.z, 0.45)) { if (roofIn(b, P.x, oz, 0.45)) P.z = oz; else if (roofIn(b, ox, P.z, 0.45)) P.x = ox; else { P.x = ox; P.z = oz; if (!roofIn(b, ox, oz, 0.3)) roofBack(b); } }
    const ddx = P.x - P.roof.dx, ddz = P.z - P.roof.dz; if (Math.abs(ddx) < 1.6 && Math.abs(ddz) < 1.6) { if (Math.abs(ddx) > Math.abs(ddz)) P.x = P.roof.dx + Math.sign(ddx) * 1.6; else P.z = P.roof.dz + Math.sign(ddz) * 1.6; }
  } else if (inH) G.loot.foot(ox, oz);
  else {
    if (!W.hwFoot(P, 0.4)) W.collide(P, 0.4); // 在國道橋面上：只擋護欄，不跟橋下的東西碰撞
    { const rm = W.roomAt(P.x, P.z); if (rm !== P.room) { P.room = rm; if (rm && rm.name) UI.sub('走進：' + rm.name, 1.6); } } // 走進店面或民宅
    for (const v of G.vehicles) {
      if (Math.abs(v.x - P.x) > v.spec.len / 2 + 1 || Math.abs(v.z - P.z) > v.spec.len / 2 + 1) continue;
      const top = vehTopAt(v, P.x, P.z, 0.12);
      if (top > -1e8 && P.y >= top - 0.35) { if (top > carTop) { carTop = top; onCar = v; } continue; } // 在車上：不推開
      if (E.pushOut(P, 0.4, v)) W.collide(P, 0.4);
    }
  }
  if (dt > 0) { const ax = (P.x - ox) / dt, az = (P.z - oz) / dt; if (Math.hypot(ax, az) < P.speed - 0.05) { P.vx = ax; P.vz = az; P.speed = Math.hypot(ax, az); } } // 被擋住：速度只剩實際走得動的
  let gy = P.roof ? P.roof.y : W.groundY(P.x, P.z, P.y); if (onCar && carTop > gy) gy = carTop; // 國道橋面：照腳的高度找那一層
  if (!busy && Input.hit('Space') && P.y <= gy + 0.02 && !(P.jumpPrep > 0)) { const ct = !onCar && !inH && climbTarget(); if (ct) { const v = ct.v, vx = Math.sin(v.yaw), vz = Math.cos(v.yaw), dx = P.x - v.x, dz = P.z - v.z, sz = dx * vx + dz * vz, sx = -dx * vz + dz * vx, hw = v.spec.wid / 2 + 0.32, hl = v.spec.len / 2 + 0.32; P.climb = { v, lx: ct.lx, lz: ct.lz, sx, sz, ex: U.clamp(sx, -hw, hw), ez: U.clamp(sz, -hl, hl), y0: P.y, t: 0, dur: 0.85 }; P.jumpT = undefined; return; } const vt = !onCar && !inH && vaultTarget(gy); if (vt) { P.vault = vt; P.crouch = false; P.jumpT = undefined; return; } P.jumpPrep = 0.1; } // 面前有矮牆就翻過去；不然先蹲一下再跳
  if (P.jumpPrep > 0) { P.jumpPrep -= dt; if (P.jumpPrep <= 0) { P.jumpPrep = 0; P.vy = 6; P.jumpT = 0; } }
  if (!onCar && P.jumpT === undefined && P.y > gy + 0.45) P.jumpT = 0; // 從車頂走下去：也有空中、落地的動作
  P.vy -= 17 * dt; P.y += P.vy * dt;
  if (P.y < gy) { if (P.y < gy - 1e-4 && P.vy < -2.5 && P.jumpT !== undefined) P.landT = 0.32; P.y = gy; P.vy = 0; P.jumpT = undefined; } // 落地：屈膝緩衝一下
  else if (P.jumpT !== undefined) P.jumpT += dt;
  P.landT = Math.max(0, (P.landT || 0) - dt);
  P.onVeh = onCar && P.y <= carTop + 0.02 ? onCar : null; if (P.onVeh) P.onPrev = { x: P.onVeh.x, z: P.onVeh.z, y: P.onVeh.y, yaw: P.onVeh.yaw };

  const wd = WEAPONS[P.cur], gun = !wd.melee;
  if (gun && (Input.mb[2] || P.aimT > 0)) P.yaw = U.angLerp(P.yaw, cam.yaw, 20 * dt);
  if (!busy && gun && Input.mb[2]) { // 舉槍瞄準會嚇到路人
    P.intT -= dt;
    if (P.intT <= 0) {
      P.intT = 0.4;
      for (const n of G.npcs) { const ex = n.x - P.x, ez = n.z - P.z, d = Math.hypot(ex, ez); if (d < 12 && d > 0.1 && (ex * fx + ez * fz) / d > 0.92) E.intimidate(n); }
    }
  }
  if (!busy && P.atkCd <= 0 && ((wd.auto ? Input.mb[0] || Input.mpressed[0] : Input.mpressed[0]) || Input.hit('KeyJ') || (wd.auto && K('KeyJ')))) attack();

  let prompt = '';
  if (!busy) {
    let bv = null, bd = G.undead && G.undead.hold ? 0 : 3.3; /* 被殭屍、觸手抓住時不能上車（也不顯示「[F] 上車」） */
    for (const v of G.vehicles) { if (v.dead) continue; const d = E.reachDist(v, P.x, P.z); if (d < bd) { bd = d; bv = v; } } // 大車量到車身（站在公車前門旁也能上），拖車上不了
    const it = nearestInteract();
    if (it) prompt = '[E] ' + it.label;
    if (bv) prompt += (prompt ? '　　' : '') + '[F] ' + (bv.ai ? '搶' : '上') + bv.spec.name;
    if (Input.hit('KeyF') && bv) { if (bv.spec.boat && G.boat) G.boat.board(bv); else enterVehicle(bv); UI.prompt(''); return; }
    if (Input.hit('KeyE') && it) it.act();
    else if (Input.hit('KeyT') && !inH) callTaxi();
  }
  UI.prompt(G.busy ? '' : prompt);
}
function updateDriving(dt, busy) {
  const v = P.veh, i = v.inp;
  if (busy) { i.thr = 0; i.st = 0; i.hb = true; }
  else {
    const ax = Input.axis;
    if (ax && ax.on) { // 手機搖桿：類比方向盤、油門（推多少轉多少），中間一小段不反應；越快方向盤打得越少
      const dz = 0.12, sx = Math.abs(ax.x) < dz ? 0 : Math.sign(ax.x) * Math.pow((Math.abs(ax.x) - dz) / (1 - dz), 1.6), spd = Math.abs(v.speed);
      i.st = U.clamp(sx, -1, 1) / (1 + Math.max(0, spd - 6) / 20);
      i.thr = ax.y < -0.2 ? Math.min(1, (-ax.y - 0.2) / 0.55) : ax.y > 0.25 ? -Math.min(1, (ax.y - 0.25) / 0.5) : 0; i.assist = true;
    } else { i.thr = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0); i.st = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); i.assist = false; }
    i.hb = K('Space');
    if (Input.hit('KeyH')) { if (v.spec.big && Sfx.airHorn) Sfx.airHorn(1); else Sfx.horn(1); E.notice('horn', v.x + Math.sin(v.yaw) * 7, v.z + Math.cos(v.yaw) * 7, 10); E.panic(v.x + Math.sin(v.yaw) * 6, v.z + Math.cos(v.yaw) * 6, 6, null, 'gun'); }
  }
  const cv = !(G.touch && G.touch.on) && G.cockpit && G.cockpit.can(v) ? '　[V] ' + (G.fpv.on ? '第三人稱' : '駕駛座視角') : ''; let prompt = '[F] 下車' + cv;
  if (!busy) {
    for (const s of W.shops) if (s.veh && U.dist(s.x, s.z, v.x, v.z) < s.r) {
      prompt = '[E] ' + s.name + '　　[F] 下車' + cv;
      if (Input.hit('KeyE')) { if (Math.abs(v.speed) < 4 && !v.spec.heli) openShop(s); else UI.sub('先把車停好。', 1.5); }
    }
    if (Input.hit('KeyF')) { G.exitVehicle(false); UI.prompt(''); return; }
  }
  if (v.spec.turret && G.tank) prompt = G.tank.drive(v, dt, busy, prompt); // 戰車：砲塔跟著鏡頭轉、左鍵開砲（tank.js）
  if (v.spec.heli && G.heli) prompt = G.heli.drive(v, dt, busy, prompt); // 直升機：飛彈、導彈鎖定（heli.js）
  if (v.spec.boat && G.boat) prompt = G.boat.drive(v, dt, busy, prompt); // 快艇：船頭機槍、導彈、駕駛座視角（boat.js）
  if (cv && G.cockpit.active() && prompt === '[F] 下車' + cv && !G.cockpit.tip(v)) prompt = '';
  UI.prompt(G.busy ? '' : prompt);
  Sfx.engine(true, Math.abs(v.speed) / v.spec.max, v.type === 'scooter');
  if (v.fuel <= 0 && !v.noFuelMsg) { v.noFuelMsg = true; UI.sub('沒油了！去加油站，或換一台車。', 3); }
}
function updatePlayer(dt) {
  if (P.pendHit && G.t >= P.pendHit.t - 1e-6) { const ph = P.pendHit; P.pendHit = null; if (!P.dead && !P.veh) meleeHit(ph); } // 拳頭伸到最長：這時才算打中
  P.atkCd -= dt; P.atkT = Math.max(0, P.atkT - dt); P.flinch = Math.max(0, (P.flinch || 0) - dt * 2.6); P.aimT = Math.max(0, P.aimT - dt); P.bustT = Math.max(0, P.bustT - dt * 0.6);
  if (P.dead) { P.deadT -= dt; if (P.deadT <= 0) respawn(); return; }
  if (P.wanted > 0 && P.bustT > 1.6) { die('busted'); return; }
  if (G.life.tick(dt)) { P.speed = 0; return; }                                    // 睡覺、打工、搭公車中
  if (G.train && G.train.ride(dt)) { P.speed = 0; return; }                         // 搭火車中（train.js）
  if (P.downT > 0) { // 被撞倒在地上
    P.downT -= dt; const k = Math.min(1, dt * 3); P.x += P.kx * dt; P.z += P.kz * dt; P.kx -= P.kx * k; P.kz -= P.kz * k; if (!W.hwFoot(P, 0.4)) W.collide(P, 0.4);
    const gy = W.groundY(P.x, P.z, P.y); P.vy -= 17 * dt; P.y += P.vy * dt; if (P.y < gy) { P.y = gy; P.vy = 0; } P.speed = 0;
    if (P.downT <= 0) UI.sub('慢慢爬起來……', 1.2);
    return;
  }
  G.life.update(dt);
  const busy = G.busy;
  if (!busy) {
    if (G.arms) G.arms.keys(); // 換武器：數字鍵 1～8 選分類（同一個鍵再按換下一把）、9 換回上一把、Q 輪換、R 換彈匣（guns.js）
    else { for (let i = 0; i < 9 && i < WORDER.length; i++) if (Input.hit('Digit' + (i + 1))) G.setWeapon(WORDER[i]); if (Input.hit('KeyQ')) cycleWeapon(1); }
    if (Input.wheelD) G.camZoom(Math.exp(U.clamp(Input.wheelD, -600, 600) * 0.0016)); // 滾輪：鏡頭拉近拉遠（一格大約 17%）
    if (Input.hit('KeyM')) UI.toggleMap();
    if (Input.hit('KeyV') && G.fpv) G.fpv.toggle();
    if (Input.hit('KeyZ') && !P.veh) G.life.trySleep();
    if (Input.hit('KeyG') && G.meal) G.meal.eatWalk();                               // 邊走邊吃
    if (Input.hit('KeyO')) { GX.setShadow(!GX.shadowOn()); G.userShadow = GX.shadowOn(); UI.sub(GX.shadowOn() ? '陰影：開' : '陰影：關', 1.2); }
    if (Input.hit('KeyC') && !P.veh && !P.act && !P.sit) G.toggleCrouch();                  // 蹲下／站起來
    if (Input.hit('KeyX') && !P.veh && !P.sit) G.actMenu();                                   // 動作：坐地上、躺下、跳舞
  }
  if (P.act) { // 坐在地上、躺著、跳舞：按 E、X、跳或走路就起來
    if (!busy && (Input.hit('KeyE') || Input.hit('Space') || K('KeyW') || K('KeyS') || K('KeyA') || K('KeyD') || P.veh || P.dead)) G.stopAct();
    else { P.speed = 0; P.vx = P.vz = 0; P.actT = (P.actT || 0) + dt; return; }
  }
  if (P.sit) { if (!busy && (Input.hit('KeyE') || K('KeyW') || K('KeyS') || K('KeyA') || K('KeyD') || Input.hit('Space'))) G.meal.standUp(); else { P.speed = 0; P.vx = P.vz = 0; return; } } // 坐著：按 E 或走路就站起來
  if (P.veh) updateDriving(dt, busy); else updateFoot(dt, busy);
}
/* 車輛／NPC 更新完之後，把玩家模型對齊 */
function syncPlayer(dt) {
  const g = P.h.g;
  if (P.dead || P.downT > 0 || P.veh || P.skip) { P.vx = P.vz = 0; P.leanS = P.leanF = 0; if (P.dead) g.rotation.order = 'XYZ'; } // 死掉、被撞倒、開車、睡覺：走路的速度和傾身歸零（起來、下車才不會滑出去）
  if (P.dead) { g.visible = true; E.pose(P.h, { dead: true }); g.rotation.set(-1.57, P.yaw, 0); g.position.set(P.x, P.y + 0.14, P.z); return; }
  if (P.skip && /street|passout/.test(P.skip.kind)) { sleepAnim(g); return; } // 在路邊、累到昏倒：慢慢躺下睡、醒來慢慢起來
  g.rotation.order = 'XYZ'; P.sleepA = 0; // 沒在睡：躺下的角度歸零（下次睡才不會從一半開始）
  if (P.downT > 0) { g.visible = true; E.pose(P.h, { dead: true }); g.rotation.set(-1.5, P.yaw, 0); g.position.set(P.x, P.y + 0.14, P.z); return; }
  if (P.skip) { g.visible = /hotel|home|netcafe/.test(P.skip.kind) && P.skip.t < 0.6; if (g.visible) { E.pose(P.h, { phase: 0, spd: 0, amp: 0, habit: false }); g.rotation.set(0, P.yaw, 0); g.position.set(P.x, P.y, P.z); } return; } // 旅館、租屋、網咖：在房間裡睡，畫面暗了就不顯示
  const v = P.veh;
  if (v) {
    P.x = v.x; P.z = v.z; P.y = v.y; P.yaw = v.yaw; P.speed = Math.abs(v.speed);
    if (v.type === 'scooter') { // 騎機車：坐姿、戴安全帽
      g.position.set(v.x + Math.sin(v.yaw) * MD.SEAT.z, v.y + MD.SEAT.y, v.z + Math.cos(v.yaw) * MD.SEAT.z);
      g.rotation.set(0, v.yaw, v.g.rotation.z); E.pose(P.h, { sit: true, helmet: true });
    } else if (G.cockpit && G.cockpit.seat(v, dt)) { /* 第一人稱開車：身體坐在駕駛座裡（cockpit.js） */ } else if (!v.spec.boat) g.visible = false; // 坐在車裡：外面不可以再站著一個自己（每格確認一次）
    return;
  }
  g.visible = !((G.fpv && G.fpv.active()) || (G.arms && G.arms.scoped && G.arms.scoped())); // 走路時每格照現況決定身體要不要畫（第一人稱、狙擊鏡才藏）：洗澡、洗衣服、打電動、上班、搭公車快轉時畫面暗下來會把人藏起來，以前結束後沒有放回來，要切一次第一人稱才看得到
  if (G.swim && G.swim.sync(g, dt)) return; // 跳河、游泳、爬上岸、爬梯子、走階梯的全身動作（swim.js）
  const mf = moveFeel(dt); P.phase += dt * (P.speed > 0.05 ? Math.max(P.speed * (P.crouch ? 3.4 : 2.3), 6) : 0) + dt * mf.shuffle; // 慢慢走時步子變小但步頻不掉（一起步就跨出第一步、不會腳不動在滑）；原地轉身踩小碎步
  { const tgt = P.act === 'lie' ? 1.35 : P.act === 'sitf' ? 0.85 : P.crouch ? 0.6 : 0; P.eyeDrop = U.lerp(P.eyeDrop || 0, tgt, Math.min(1, dt * 6)); } // 蹲、坐、躺：眼睛（鏡頭）跟著往下
  const wd = WEAPONS[P.cur], gun = !wd.melee;
  E.pose(P.h, { rum: G.loot && G.loot.rum ? G.loot.rum() : 0, phase: P.phase, spd: P.speed, amp: P.speed > 5 ? 1 : Math.max(0.5 * Math.min(1, P.speed / 1.6), mf.shAmp), acc: mf.acc, look: mf.look, lookP: mf.lookP, attack: gun ? 0 : P.atkT / (P.atkDur || 0.3), kind: P.atkKind, guard: P.cur === 'fist' && P.speed < 3.6 && !P.act && !P.sit && (P.atkT > 0 || G.t - (P.lastAtk || -9) < 1.6) ? 1 : 0, aim: gun && (P.aimT > 0 || Input.mb[2]), hit: P.flinch, talk: G.busy && !!UI.D, habit: false, umbrella: !!P.umbOn, jump: P.vault && !P.vault.kind && P.vault.t >= 0.55 ? -3.5 : P.jumpT !== undefined ? P.vy : null, land: P.landT > 0 ? P.landT / 0.32 : 0, prep: P.jumpPrep > 0 ? 1 - P.jumpPrep / 0.1 : 0, climb: P.climb ? P.climb.t : P.vault && !P.vault.kind ? (P.vault.t < 0.55 ? P.vault.t / 0.55 : 0) : 0, vault: P.vault && P.vault.kind ? P.vault.t : -1, vk: P.vault ? P.vault.kind || 0 : 0, crouch: P.crouch ? 1 : 0, sitf: P.act === 'sitf' ? 1 : 0, lie: P.act === 'lie' ? 1 : 0, dance: P.act === 'dance' ? P.danceK : -1, pray: P.pray ? P.pray.t : 0, seat: P.sit ? 1 : 0, eat: G.meal && ((P.sit && G.meal.carry && !G.meal.carry.done) || P.eatWalk) ? G.meal.bite() : -1, carry: !!(G.meal && G.meal.inHand()) });
  if (P.act === 'lie') { const k = Math.min(1, (P.actT || 0) / 0.6); g.rotation.order = 'YXZ'; g.rotation.set(-1.52 * k, P.yaw, 0); g.position.set(P.x, P.y + 0.13 * k, P.z); }
  else { g.rotation.order = 'YXZ'; g.rotation.set(P.leanF || 0, P.yaw, P.leanS || 0); g.position.set(P.x, P.y, P.z); } // 以腳底為支點：轉彎往內傾、起跑往前、急停往後
}

/* 走路的身體感：轉彎時整個人往彎內傾（側向加速度越大傾越多）、起跑往前壓、急停往後頓；原地轉身時腳踩小碎步；頭和上身跟著鏡頭方向看 */
function moveFeel(dt) {
  const vx = P.vx || 0, vz = P.vz || 0, sp = Math.hypot(vx, vz), fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), vf = vx * fx + vz * fz;
  const yr = dt > 0 && P.lyaw !== undefined ? U.angDiff(P.lyaw, P.yaw) / dt : 0;                                   // 面向轉動的速度（往左為正）
  let lat = dt > 0 && P.lvx !== undefined ? (P.lvz * vx - P.lvx * vz) / Math.max(sp, 0.5) / dt : 0;                // 側向加速度 v·ω（往左彎為正）
  let acc = dt > 0 && P.lvf !== undefined ? (vf - P.lvf) / dt : 0;                                                  // 前後加速度
  P.lyaw = P.yaw; P.lvx = vx; P.lvz = vz; P.lvf = vf;
  if (Math.abs(acc) > 40) acc = 0; if (Math.abs(lat) > 40) lat = 0;                                                 // 傳送、撞牆瞬間停住：不算
  const still = P.vault || P.climb || P.act || P.sit || P.pray || P.jumpT !== undefined || G.busy, lim = 0.02 * sp;
  P.leanS = U.lerp(P.leanS || 0, still ? 0 : U.clamp(-lat * 0.05, -lim, lim), Math.min(1, dt * 7));               // 約側向加速度一半的傾角，跑步最多 ~9°
  P.leanF = U.lerp(P.leanF || 0, still ? 0 : U.clamp(acc * 0.012, -0.08, 0.1), Math.min(1, dt * 8));
  P.accK = U.lerp(P.accK || 0, still ? 0 : U.clamp(acc / 15, -1, 1), Math.min(1, dt * 8));                          // 給上半身用：起跑彎腰、煞車屈膝
  const turn = sp < 0.6 && !still ? Math.min(1, Math.abs(yr) / 5) : 0;
  // 頭看鏡頭看的方向：鏡頭轉到角色身後左右 100° 以內才跟，再過去（鏡頭在前面看臉）就慢慢轉回正前方；跑步、瞄準、動作中不看
  const d = U.angDiff(P.yaw, cam.yaw), ad = Math.abs(d), fp = G.fpv && G.fpv.active();
  const can = !still && !fp && !P.crouch && !(P.atkT > 0) && !(P.aimT > 0) && !Input.mb[2] && !P.umbOn;
  const lk = can ? U.clamp(d, -1.2, 1.2) * U.clamp((1.75 - ad) / 0.45, 0, 1) * (sp > 5 ? 0.35 : 1) : 0;
  P.lookS = U.lerp(P.lookS || 0, lk, Math.min(1, dt * 5)); P.lookPS = U.lerp(P.lookPS || 0, can && ad < 1.75 ? U.clamp((cam.pitch - 0.28) * 0.5, -0.25, 0.3) : 0, Math.min(1, dt * 5));
  return { shuffle: turn * 7, shAmp: turn * 0.3, acc: P.accK, look: Math.abs(P.lookS) > 0.01 ? P.lookS : 0, lookP: P.lookPS };
}
/* 睡在地上：down 從 0 到 1 是「蹲下 → 坐在地上 → 往後躺平」，醒來倒過來；躺下時以屁股為支點，腳往前、頭往後 */
function sleepAnim(g) {
  const s = P.skip, pre = s.pre || 1.6, post = s.post || 2.4, t = s.t, wake = pre + 2.8, sm = (a, b, x) => { const k = U.clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const down = t < pre ? t / pre : t < wake ? 1 : 1 - Math.min(1, (t - wake) / post);
  const o = { phase: 0, spd: 0, amp: 0, habit: false, slow: true };
  if (down > 0.3) { o.sitf = 1; o.lieK = sm(0.6, 1, down); o.sleep = down >= 0.999; } else if (down > 0.04) o.crouch = 1;
  g.visible = true; E.pose(P.h, o);
  // 整個人以屁股（離地約 0.14 m）為支點往後倒；角度用和姿勢一樣的速度慢慢跟上，腿和身體才不會一高一低
  const tgt = o.lieK ? 1.47 * o.lieK : 0; P.sleepA = U.lerp(P.sleepA || 0, tgt, 0.07); // 和 o.slow 的姿勢同樣每格 7%
  const a = P.sleepA, h = 0.14, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  g.rotation.order = 'YXZ'; g.rotation.set(-a, P.yaw, 0); g.position.set(P.x + h * Math.sin(a) * sy, P.y + h - h * Math.cos(a), P.z + h * Math.sin(a) * cy);
}
/* ---------- 鏡頭 ---------- */
/* 鏡頭的射線打到哪一台車（車身當成方盒）：走路時鏡頭拉近，才不會鑽進旁邊停的車裡 */
function camVehHit(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT;
  for (const v of G.vehicles) {
    const ex = v.x - ox, ez = v.z - oz, R = maxT + 7; if (ex * ex + ez * ez > R * R || !v.spec) continue;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), hw = (v.spec.wid || 1.8) / 2, hl = (v.spec.len || 4.4) / 2, y0 = v.y || 0, y1 = y0 + (v.spec.big ? 3.2 : v.type === 'scooter' ? 1.15 : 1.5);
    const lx = -ex * c + ez * s, lz = -ex * s - ez * c, ldx = dx * c - dz * s, ldz = dx * s + dz * c; /* 換到車身座標：x 往右、z 往車頭 */
    let t0 = -1e9, t1 = 1e9; const slab = (o, d, a, b) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let p = (a - o) / d, q = (b - o) / d; if (p > q) { const k = p; p = q; q = k; } t0 = Math.max(t0, p); t1 = Math.min(t1, q); return t0 <= t1; };
    if (slab(lx, ldx, -hw, hw) && slab(oy, dy, y0, y1) && slab(lz, ldz, -hl, hl) && t0 > 0 && t0 < best) best = t0;
  }
  return best;
}
function updateCamera(dt) {
  const ax = (K('ArrowLeft') ? 1 : 0) - (K('ArrowRight') ? 1 : 0), ay = (K('ArrowDown') ? 1 : 0) - (K('ArrowUp') ? 1 : 0);
  const fp = (G.fpv && G.fpv.active()) || (G.arms && G.arms.scoped()), aimFp = fp && Input.mb[2] && !WEAPONS[P.cur].melee; // 狙擊鏡：第三人稱瞄準時也換成鏡內視角
  const sens = aimFp ? 0.6 * ((G.arms && G.arms.adsFov()) || 42) / 42 : 1; // 放大越多，轉得越慢
  cam.yaw += (-Input.mdx * 0.0026 + ax * 2.2 * dt) * sens;
  cam.pitch = U.clamp(cam.pitch + (Input.mdy * 0.0022 + ay * 1.2 * dt) * sens, fp ? -1.3 : P.veh && P.veh.spec.boat ? -0.85 : P.veh || (G.loot && G.loot.inside && G.loot.inside()) ? -0.3 : PITCH_UP, fp ? 1.3 : 1.25);
  if (G.train && G.train.cam(camera, dt, fp)) return; // 搭火車：鏡頭跟著火車（train.js）
  if (G.boat && G.boat.cam(camera, dt)) return; // 開快艇：水面比地面低，鏡頭有自己的算法（boat.js）
  if (G.cockpit && G.cockpit.cam(camera, dt)) return; // 第一人稱開車、騎機車：鏡頭在駕駛的眼睛（cockpit.js）
  if (G.boutique && G.boutique.cam(camera, dt)) return; // 服飾店試穿：鏡頭對著人（boutique.js）
  if (fp) { // 第一人稱：鏡頭在眼睛，身體跟著轉；右鍵瞄準時視野縮小（放大）
    if (Input.mdx || Input.mdy || ax || ay) cam.idle = 0; else cam.idle += dt; if (G.loot && G.loot.cam && G.loot.inside()) G.loot.cam(dt, cam); // 搜東西：視線帶到抽屜（loot.js）
    if (!G.busy) P.yaw = cam.yaw;
    const eh = 1.6 * ((P.look && P.look.scale) || 1) - (P.eyeDrop || 0), bob = P.speed > 0.5 ? Math.abs(Math.sin(P.phase || 0)) * 0.035 * Math.min(1, P.speed / 7) : 0;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), ex = P.x + Math.sin(cam.yaw) * 0.12, ez = P.z + Math.cos(cam.yaw) * 0.12, ey = P.y + eh + bob;
    let sh = 0; if (G.shake > 0) sh = (Math.random() - 0.5) * G.shake * 0.25;
    camera.position.set(ex + sh, ey + sh, ez); camera.lookAt(ex + Math.sin(cam.yaw) * cp, ey - sp, ez + Math.cos(cam.yaw) * cp);
    const fov = aimFp ? (G.arms && G.arms.adsFov()) || 42 : 72; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = U.lerp(camera.fov, fov, Math.min(1, dt * 12)); camera.updateProjectionMatrix(); }
    cam.cur = 0.3; cam.dist = 0.3; return;
  }
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  if (Input.mdx || Input.mdy || ax || ay) cam.idle = 0; else cam.idle += dt;
  if (cam.saveT > 0 && (cam.saveT -= dt) <= 0) { try { localStorage.setItem('zn_camDist', cam.want.toFixed(2)); } catch (e) { /* 不能存就算了 */ } }
  const v = P.veh, inH = !!(G.loot && G.loot.inside && G.loot.inside()); let td, tx = P.x, ty, tz = P.z;
  if (v) {
    td = (v.spec.cam ? v.spec.cam + (v.trl ? 6 : 0) : v.type === 'scooter' ? 6.5 : 9) * U.clamp(cam.want / 5, 0.55, 1.6); ty = P.y + (v.spec.camY || 1.7); /* 滾輪也能拉近拉遠（照比例，不會鑽進車裡） */ // 大車：鏡頭拉遠拉高（聯結車要看得到拖車）
    if (cam.idle > 1.2 && Math.abs(v.speed) > 2 && !v.spec.turret && !v.spec.heli) { cam.yaw = U.angLerp(cam.yaw, v.speed < -1 ? v.yaw + Math.PI : v.yaw, 2.5 * dt); cam.pitch = U.lerp(cam.pitch, 0.28, Math.min(1, 2 * dt)); } // 戰車：鏡頭不自動轉回車頭（砲塔跟著鏡頭）
  } else {
    const gun = !WEAPONS[P.cur].melee, base = cam.want * (P.room ? 0.54 : 1); td = Math.max(CAM_MIN, gun && Input.mb[2] ? Math.min(3, base) : base); /* 玩家調的距離（室內照比例拉近、舉槍瞄準最遠 3 公尺） */
    const near = U.clamp((2.4 - cam.dist) / (2.4 - CAM_MIN), 0, 1), sh = gun ? 0.55 : 0.4 * near * near * (3 - 2 * near) * U.clamp(0.25 + G.camera.aspect * 0.6, 0.45, 1) /* 手機直拿畫面窄：偏少一點，人才不會跑到畫面外 */; /* 拉很近時鏡頭移到右肩後面，人不會擋住正前方 */
    ty = P.y + 1.65 - (P.eyeDrop || 0) * 0.8 - 0.1 * near;
    if (sh) { const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw), s2 = Math.max(0, Math.min(sh, W.rayHit(tx, ty, tz, rx, 0, rz, sh + 0.3, true) - 0.3)); tx += rx * s2; tz += rz * s2; } /* 右手邊貼著牆：肩膀的偏移縮小，鏡頭不會穿到牆的另一邊 */
    if (inH && G.loot.cam) { const T = G.loot.T0 || (G.loot.T0 = {}); T.x = tx; T.y = ty; T.z = tz; T.d = td; G.loot.cam(dt, cam, T); tx = T.x; ty = T.y; tz = T.z; td = T.d; } /* 搜東西：鏡頭轉到側面、靠近抽屜（loot.js） */
  }
  { const bl = !v && !inH && WEAPONS[P.cur] && WEAPONS[P.cur].blade, air = bl && P.y - W.groundY(P.x, P.z, P.y + 0.3) > 0.9, sw = bl && G.bladefx && G.bladefx.st.mv; cam.lkM = U.lerp(cam.lkM === undefined ? 1 : cam.lkM, air ? 0.2 : sw ? 0.32 : 1, Math.min(1, dt * (air ? 9 : sw ? 6 : 1.2))); } /* 拿刀往上砍：視線最多再抬一點，人和刀留在畫面裡看得到；在空中更少，落下來的時候人不會掉到畫面外 */
  const lkUp = v || inH ? 0 : Math.min(cam.lkM, Math.max(0, -0.3 - cam.pitch)); const bar0 = G.equip && G.equip.barK ? G.equip.barK() : 0, wv = bar0 ? U.clamp((1 - cam.lkM) / 0.6, 0, 1) : 0; td *= 1 - 0.42 * (1 - wv) * Math.min(1, lkUp / 0.7); /* 抬頭看天上：鏡頭留在人的後下方、靠近一點，視線再往上抬 */
  cam.dist = U.lerp(cam.dist, td, Math.min(1, 6 * dt));
  const cp = Math.cos(cam.pitch + lkUp), sp = Math.sin(cam.pitch + lkUp);
  const dx = -Math.sin(cam.yaw) * cp, dy = sp, dz = -Math.cos(cam.yaw) * cp;
  let d = cam.dist; const t = Math.min(W.rayHit(tx, ty, tz, dx, dy, dz, d + 0.4, d > 2.2), v || inH ? 1e9 : camVehHit(tx, ty, tz, dx, dy, dz, d + 0.4) + 0.05); /* 拉近時連細柱子、售票機也算；走路時旁邊的車也會擋鏡頭（不會鑽進車身裡） */
  d = inH ? Math.max(0.25, Math.min(d, t - 0.12)) : Math.max(0.7, Math.min(d, t - 0.3)); cam.cur = d; /* 屋子裡牆很近：鏡頭可以貼到牆邊 */
  let cx = tx + dx * d, cy = inH ? ty + dy * d : Math.max(ty + dy * d, 0.35), cz = tz + dz * d;
  if (G.shake > 0) { cx += (Math.random() - 0.5) * G.shake * 0.5; cy += (Math.random() - 0.5) * G.shake * 0.5; cz += (Math.random() - 0.5) * G.shake * 0.5; }
  if (!inH && !P.swim) { let g = 0; for (const [ox, oz] of [[0, 0], [dx * -0.6, dz * -0.6]]) g = Math.max(g, W.groundY(cx + ox, cz + oz, Math.max(P.y, cy) + 0.3)); cy = Math.max(cy, g + 0.42); } /* 鏡頭（連震動）都要在地面上面：不然畫面下緣會看到地底下的天空 */
  camera.position.set(cx, cy, cz); camera.lookAt(tx, ty, tz); if (lkUp > 0.001) { let up = lkUp; if (wv) { const hd = Math.hypot(tx - cx, tz - cz), lim = Math.atan2(P.y - 0.05 - cy, hd) - Math.atan2(ty - cy, hd) + Math.atan(Math.tan(camera.fov * Math.PI / 360) * 0.95); up = U.lerp(up, Math.min(up, Math.max(0.08, lim)), wv); } camera.rotateX(up); } /* 電腦拿刀往天上空揮：腳留在畫面裡，不會只剩上半身 */
  { /* 拿刀打天上的怪物：鏡頭拉遠、壓低、往上抬，人的腳和怪物的頭都留在畫面裡（怪物在正上方時才看得到自己在打什麼） */
    const sk = !v && !inH && !P.swim && WEAPONS[P.cur] && WEAPONS[P.cur].blade && G.bladefx && G.bladefx.skyCam ? G.bladefx.skyCam() : null, on = sk && (sk.n.y - P.y > 0.9 || P.y - W.groundY(P.x, P.z, P.y + 0.3) > 1) && cam.pitch < 0.45 ? 1 : 0, S = cam.sk || (cam.sk = { w: 0, h: 0, d: 6, al: 0, p: new THREE.Vector3(), q: new THREE.Quaternion() });
    S.w += (on - S.w) * (1 - Math.exp(-dt * (on ? 5.5 : 2.2))); if (S.w < 0.004) S.w = 0;
    if (S.w) { if (on && cam.idle > 0.12) { const ex = sk.n.x - P.x, ez = sk.n.z - P.z, D = Math.hypot(ex, ez), df = U.angDiff(cam.yaw, Math.atan2(ex, ez)), al = camera.aspect < 1 ? 0.16 : 0.4; const hv = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect), seen = S.w > 0.6 && Math.abs(U.angDiff(cam.yaw, Math.atan2(sk.n.x - camera.position.x, sk.n.z - camera.position.z))) < hv * 0.72; if (D > 1 && Math.abs(df) > al && !seen) cam.yaw += (df - Math.sign(df) * al) * (1 - Math.exp(-dt * 7)) * Math.min(1, D - 1); } /* 怪物跑到旁邊：鏡頭跟著轉過去 */
      if (on && cam.idle > 0.12) skyDodge(S, sk, dt);
      const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), first = S.w < 0.12 && on; if (on) { const h = sk.top + 0.5, al = U.clamp((sk.n.x - P.x) * fx + (sk.n.z - P.z) * fz, -3, 14), k = first ? 1 : 1 - Math.exp(-dt * 7); S.top = first || S.top === undefined ? h : S.top + (h - S.top) * k; S.al += (al - S.al) * k; S.bt = first || S.bt === undefined ? sk.n.y : S.bt + (sk.n.y - S.bt) * k; } const bot = Math.max(-7, Math.min(0, (S.bt || 0) - P.y)); /* 人跳得比怪物高：往下也要看得到牠 */ S.h = Math.max(2.2, S.top - P.y);
      const yc = 0.75, sp0 = camera.aspect < 1 ? 0.74 : 0.86; let d2 = Math.max(4.6, td), lo = 0, hi = 0; for (; d2 < 12; d2 += 0.25) { lo = Math.min(Math.atan2(-yc - 0.15, d2), Math.atan2(bot - yc, Math.max(1.5, d2 + S.al))); hi = Math.atan2(S.h - yc, Math.max(1.5, d2 + S.al)); if (hi - lo < sp0) break; }
      S.d += (d2 - S.d) * (first ? 1 : 1 - Math.exp(-dt * 5)); const hx = P.x, hy = P.y + 1.5, hz = P.z, ex = -fx * S.d, ey = yc - 1.5, ez = -fz * S.d, L = Math.hypot(ex, ey, ez), t2 = Math.min(W.rayHit(hx, hy, hz, ex / L, ey / L, ez / L, L + 0.4, true), camVehHit(hx, hy, hz, ex / L, ey / L, ez / L, L + 0.4) + 0.05), dd = Math.max(1.2, Math.min(L, t2 - 0.3));
      S.p.set(hx + ex / L * dd, hy + ey / L * dd, hz + ez / L * dd); S.p.y = Math.max(S.p.y, W.groundY(S.p.x, S.p.z, Math.max(P.y, S.p.y) + 0.3) + 0.4); const hd = Math.hypot(S.p.x - hx, S.p.z - hz), l2 = Math.min(Math.atan2(P.y - 0.15 - S.p.y, hd), Math.atan2(P.y + bot - S.p.y, Math.max(1.2, hd + S.al))), h2 = Math.atan2(P.y + S.h - S.p.y, Math.max(1.2, hd + S.al)), bk = S.bk = bar0 ? U.lerp(S.bk || bar0, bar0 + (UI.subT > 0 ? Math.min(64, (UI._c._sh || 0) + 10) / window.innerHeight : 0), first ? 1 : 1 - Math.exp(-dt * 5)) : 0, md = h2 - l2 > 0.98 ? h2 - 0.49 : (l2 + h2) / 2, mid = bk ? Math.max(h2 - 0.5, Math.min(md, l2 + Math.atan(Math.tan(camera.fov * Math.PI / 360) * (1 - 2 * bk - 0.03)))) : md, w = S.w * S.w * (3 - 2 * S.w); /* 電腦：下面有裝備欄，視線放低一點，腳留在裝備欄和字幕上面（怪物的頭還是在畫面裡） */
      const q0 = camera.quaternion.clone(); camera.position.lerp(S.p, w); const p0 = camera.position.clone(); camera.position.set(0, 0, 0); camera.lookAt(fx * Math.cos(mid), Math.sin(mid), fz * Math.cos(mid)); S.q.copy(camera.quaternion); camera.position.copy(p0); camera.quaternion.copy(q0).slerp(S.q, w); }
  }
  if (P.swim && !v && G.swim) G.swim.cam(camera, tx, ty, tz, dx, dy, dz, cam.dist); // 游泳：鏡頭留在河道裡、不鑽進岸裡（swim.js）
  if (G.arms && G.arms.kickP > 1e-4) camera.rotateX(G.arms.kickP); // 第三人稱的後座力：準心往上跳，再慢慢回來
}

/* 往上打的時候，鏡頭後面、旁邊有牆：試左右幾個角度，挑「人和怪物都看得到、牆不會貼在鏡頭旁邊」的那個，慢慢轉過去 */
const DGO = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.15, -1.15, 1.6, -1.6, 2.2, -2.2, 2.8];
function skyDodge(S, sk, dt) {
  S.ck = (S.ck || 0) - dt; if (S.ck <= 0) { S.ck = 0.14; const n = sk.n, hx = P.x, hy = P.y + 1.3, hz = P.z, dv = Math.max(4.6, S.d), hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect), my = Math.max(n.y + 1, (n.y + sk.top) / 2), Dn = Math.hypot(n.x - hx, n.z - hz); let bc = 1e9, bo = 0;
    for (const o of DGO) { const y = cam.yaw + o, s = Math.sin(y), c = Math.cos(y), t = Math.min(W.rayHit(hx, hy, hz, -s, -0.08, -c, dv + 0.6, false), dv + 0.6), d = Math.max(1, t - 0.5), X = hx - s * d, Y = hy - 0.08 * d, Z = hz - c * d; let k = Math.max(0, dv - d) / dv * 2 + Math.abs(o) * 0.3;
      const vx = n.x - X, vy = my - Y, vz = n.z - Z, V = Math.hypot(vx, vy, vz) || 1; if (W.rayHit(X, Y, Z, vx / V, vy / V, vz / V, V - 1, true) < V - 1) k += 1.6; if (Dn > 1) k += Math.max(0, Math.abs(U.angDiff(y, Math.atan2(vx, vz))) - hf * 0.62) * 4;
      for (const [q, w] of [[0.95, 0.5], [0.55, 0.9], [-0.55, 0.9], [-0.95, 0.5]]) for (const up of [0.05, 0.55]) { const a = y + q * hf, h = W.rayHit(X, Y, Z, Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up), 7, true); if (h < 7) k += w * (1 - h / 7) * 1.5; }
      if (k < bc) { bc = k; bo = o; } }
    S.yt = bo ? cam.yaw + bo : null; }
  if (S.yt !== null && S.yt !== undefined) { const df = U.angDiff(cam.yaw, S.yt); if (Math.abs(df) < 0.02) S.yt = null; else cam.yaw += df * (1 - Math.exp(-dt * 5)); }
}

/* ---------- 日夜與天氣 ---------- */
function updateSky(dt) {
  G.life.advance(dt / 30); // 現實 30 秒 = 遊戲 1 小時
  GX.update(dt, P);
}
function makeRain() {
  const n = 2200, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = U.rand(-30, 30); pos[i * 3 + 1] = U.rand(0, 28); pos[i * 3 + 2] = U.rand(-30, 30); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc4d8ff, size: 0.22, transparent: true, opacity: 0.6, depthWrite: false }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
}
function updateWeather(dt) {
  if (G.weather) { if (rain) rain.visible = false; G.weather.update(dt); return; } // 雨絲、水花、閃電、颱風在 weather.js
  if (G.wT === undefined) G.wT = U.rand(150, 300);
  G.wT -= dt;
  if (G.wT <= 0) { G.raining = !G.raining; G.wT = G.raining ? U.rand(80, 140) : U.rand(240, 480); if (G.raining) UI.sub('午後雷陣雨來了，路面變滑，小心駕駛。', 4); }
  G.rain = U.clamp(G.rain + (G.raining ? 1 : -1) * dt / 6, 0, 1);
  rain.visible = G.rain > 0.02;
  if (!rain.visible) return;
  rain.material.opacity = 0.6 * G.rain; rain.position.set(camera.position.x, 0, camera.position.z);
  const a = rain.geometry.attributes.position, arr = a.array;
  for (let i = 1; i < arr.length; i += 3) { arr[i] -= 34 * dt; if (arr[i] < 0) arr[i] += 28; }
  a.needsUpdate = true;
  G.rsT = (G.rsT || 0) - dt; if (G.rsT <= 0) { G.rsT = 0.35; Sfx.noise(0.5, 0.05 * G.rain, 5000, 'highpass'); }
}

/* ---------- 存檔（三格）：角色、名字、位置、錢、武器、任務進度、時間、生活狀態 ---------- */
G.slot = 0;
function snapshot() {
  const c = G.charOf ? G.charOf(P.char) : null, sp = (G.loot && G.loot.savePos && G.loot.savePos()) || P; // 在別人家裡存檔：記門口的位置
  return { v: 2, char: P.char, pname: P.pname, x: Math.round(sp.x * 10) / 10, z: Math.round(sp.z * 10) / 10, yaw: sp.yaw,
    money: P.money, bank: P.bank, weapons: P.weapons, ammo: P.ammo, done: MS.done, look: P.look, clock: G.clock, day: G.day, date0: G.date0,
    ext: Object.keys(G.saveExt).reduce((o, k) => { const v = G.saveExt[k].get(); if (v !== undefined) o[k] = v; return o; }, {}), // 後來加的系統自己要存的東西
    food: P.food, energy: P.energy, clean: P.clean, items: P.items, rentUntil: P.rentUntil, luckDay: P.luckDay,
    meta: { name: P.pname, cname: c ? c.title : '', money: P.money + P.bank, day: G.day, date: G.life.dateStr(), time: G.life.hhmm(), area: W.areaName(P.x, P.z), done: Object.keys(MS.done).length, at: Date.now() } };
}
function save() {
  if (!G.slot || !G.started) return false;
  try { localStorage.setItem(SLOT_KEY(G.slot), JSON.stringify(snapshot())); return true; } catch (e) { return false; } // 無痕模式等情況下略過
}
G.readSlot = n => { try { const s = JSON.parse(localStorage.getItem(SLOT_KEY(n)) || 'null'); return s && s.v === 2 ? s : null; } catch (e) { return null; } };
G.deleteSlot = n => { try { localStorage.removeItem(SLOT_KEY(n)); } catch (e) { /* ignore */ } };
/* 換角色：外觀（拼裝模型的顏色）＋真人模型 */
function applyChar(c) {
  P.char = c.id; P.look = Object.assign({}, c.look, G.charLook ? G.charLook(c) : null); E.relook(P.h, P.look); // 選角畫面挑的臉、髮型、顏色（looks.js）
  P.h.avFix = c.av; if (G.people && G.people.release) G.people.release(P.h); P.h.av = null;
  P.runMul = c.runMul || 1;
}
G.applyChar = applyChar;
function placeAt(x, z, yaw) {
  if (G.loot && G.loot.placeHook) G.loot.placeHook(); // 在屋子裡被送走（醫院、讀檔）：先收掉室內
  if (P.roof) { P.roof = null; if (W.roofDoor) scene.remove(W.roofDoor); }
  P.x = x; P.z = z; P.yaw = yaw || 0; cam.yaw = P.yaw; W.ensure(P.x, P.z); P.y = W.groundY(P.x, P.z);
  if (E.repopulate) E.repopulate();
}
G.placeAt = placeAt;
/* 開新遊戲：從三坑老街的街頭出發，面向永福宮（W.startAt 在 kitdata.js；2026-12-25 使用者決定。以前是中壢車站） */
function startPos() { const q = W.startAt, st = W.anchors.station; return q ? { x: q[0], z: q[1], yaw: q[2] } : st ? { x: st.cx, z: st.cz, yaw: st.cyaw + Math.PI } : null; }
G.newGame = function (c, name, slot) {
  G.slot = slot; P.pname = name || c.name; applyChar(c);
  P.money = c.money; P.bank = 0; P.hp = 100; P.armor = c.armor || 0; P.weapons = { fist: true }; for (const k of WORDER) if (!WEAPONS[k].melee) P.ammo[k] = 0;
  for (const w of (c.weapons || [])) P.weapons[w] = true;
  for (const k in (c.ammo || {})) if (WEAPONS[k] && !WEAPONS[k].melee) P.ammo[k] = c.ammo[k] | 0; if (G.arms) G.arms.mag = {}; // 開局的子彈（衝鋒槍、火箭筒），彈匣重新裝滿
  P.items = Object.assign({ paper: 0, umb: false }, c.items || {}); P.food = 80; P.energy = 90; P.clean = 90; P.rentUntil = 0; P.luckDay = -1;
  MS.done = {}; G.clock = c.clock || 9; for (const k in G.saveExt) G.saveExt[k].set(undefined);
  { const q = startPos(); if (q) placeAt(q.x, q.z, q.yaw); }
  G.setWeapon('fist'); G.started = false; G.resume(); save();
  if (P.weapons.smg && P.weapons.rpg) UI.sub((P.pname ? P.pname + '，' : '') + '歡迎來到三坑老街。身上有三把日輪刀：水、炎、雷（' + (G.touch && G.touch.on ? '點「換武器」換刀' : '按 1 換刀，按 3 衝鋒槍、按 8 火箭筒') + '）。沿著老街走到永福宮前找【任務仲介 阿德】（小地圖上的「關」），或者……隨你高興。', 9);
};
/* 讀檔 */
G.loadSlot = function (slot) {
  const s = G.readSlot(slot); if (!s) return false;
  G.slot = slot; P.pname = s.pname;
  const c = G.charOf ? G.charOf(s.char) : null; if (c) applyChar(c);
  if (s.look) { P.look = s.look; E.relook(P.h, P.look); }
  P.money = s.money | 0; P.bank = s.bank | 0; P.weapons = { fist: true };
  for (const w of WORDER) if (s.weapons && s.weapons[w]) P.weapons[w] = true;
  for (const k of WORDER) if (!WEAPONS[k].melee) P.ammo[k] = (s.ammo && s.ammo[k]) | 0;
  MS.done = s.done || {}; for (const k in G.saveExt) G.saveExt[k].set(s.ext ? s.ext[k] : undefined);
  if (typeof s.clock === 'number') G.clock = s.clock;
  if (typeof s.day === 'number') { G.day = s.day; G.date0 = s.date0 || G.date0; }
  for (const k of ['food', 'energy', 'clean', 'rentUntil', 'luckDay']) if (typeof s[k] === 'number') P[k] = s[k];
  P.items = Object.assign({ paper: 0, umb: false }, s.items || {});
  if (typeof s.x === 'number') placeAt(s.x, s.z, s.yaw);
  G.setWeapon('fist'); G.started = false; G.resume();
  UI.sub('讀取存檔 ' + slot + '：' + (s.pname || '') + '，' + (s.meta ? s.meta.date + ' ' + s.meta.time + '，在' + s.meta.area : ''), 5);
  return true;
};
G.save = save;

/* ---------- 主迴圈 ---------- */
function tick(dt) {
  G.fillAmmo(); /* 子彈無限：撿到、買到、任務給的槍也馬上補滿 */
  G.t += dt; G.tickN++; G.shake = Math.max(0, G.shake - dt * 2.5);
  updateSky(dt); updateWeather(dt);
  if (G.loot && G.loot.scope) G.loot.scope(updatePlayer, dt); else updatePlayer(dt); // 在屋子裡：只看得到、打得到屋子裡的人
  E.update(dt);
  syncPlayer(dt);
  MS.update(dt); if (G.nav) G.nav.update(dt); if (G.fpv) G.fpv.update(dt);
  if (G.train) G.train.update(dt); // 火車、平交道（train.js）
  for (const f of G.onTick) f(dt); // 後來加的系統（光環、搜刮、快艇、殭屍…）：自己的檔案裡 G.onTick.push(fn)
  if (G.meal) G.meal.update(dt); // 手上、桌上的食物
  FX.update(dt); W.update(dt);
  if (G.loot && G.loot.scope) G.loot.scope(updateCamera, dt, undefined, true); else updateCamera(dt);
  UI.update(dt); if (G.equip && G.equip.dim) G.equip.dim(); if (G.tickN % 2 === 0) E.bubbles();
  G.saveT = (G.saveT || 0) + dt; if (G.saveT > 20) { G.saveT = 0; save(); }
}
G.tick = tick;
/* 不經過畫面更新直接快轉模擬（自動測試用） */
G.sim = function (sec, dt) { dt = dt || 1 / 60; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { tick(dt); Input.endFrame(); } };
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016;
  if (!G.paused && dt < 0.5) autoQuality(dt);
  dt = Math.min(dt, 0.05);
  G.frameN = (G.frameN || 0) + 1; renderer.shadowMap.needsUpdate = G.frameN % 2 === 0 && GX.shadowOn();
  if (G.busy || G.paused || UI.mapOpen) G.busyOff = performance.now(); // 選單、暫停剛關掉的那一下滑鼠點擊不算攻擊（core.js 的 mousedown 會看）
  if (UI.mapOpen && G.started) { if (Input.hit('KeyM') || Input.hit('Escape')) UI.toggleMap(false); } // 看大地圖時遊戲暫停
  else if (!G.paused) tick(dt);
  else if (!G.started && !G.freezeCam) {
    if (G.selCam) { // 選角色：鏡頭從正面拍人物，人物在畫面左半邊
      syncPlayer(dt); if (G.people) { G.people.want(P.h, 0, 'player'); G.people.update(dt); }
      // 橫向：人物在左半邊（面板在右）；直向（手機直拿）：面板在下面，人物放在上半部
      const land = window.innerWidth > window.innerHeight * 1.1, zf = G.selZ = U.lerp(G.selZ || 0, G.selZoom || 0, Math.min(1, dt * 5)), hy = P.h && P.h.sk ? P.h.sk.av.headY : 1.5; // 改臉、髮型時鏡頭拉近看臉，左右繞一點看得到側面和後面的頭髮
      const yw = P.yaw + Math.sin(performance.now() / 2600) * U.lerp(0.08, 0.55, zf), sx = Math.sin(yw), cz = Math.cos(yw), rx = cz, rz = -sx;
      const dist = U.lerp(land ? 3.1 : 4.6, land ? 0.8 : 1.0, zf), off = U.lerp(land ? (window.innerWidth > 900 ? 0.75 : 0.95) : 0, land ? 0.42 : 0, zf), ly = U.lerp(land ? 1.0 : 0.2, land ? hy + 0.07 : hy - 0.26, zf);
      camera.position.set(P.x + sx * dist + rx * off, P.y + U.lerp(1.45, hy + 0.12, zf), P.z + cz * dist + rz * off); camera.lookAt(P.x + rx * off, P.y + ly, P.z + rz * off); GX.update(dt, P);
    } else if (W.titleCam && W.titleCam(camera, now / 1000)) GX.update(dt, P); /* 標題畫面：沿著老街慢慢走（kitplace.js） */
    else { cam.yaw += dt * 0.06; cam.pitch = 0.34; cam.dist = 9; updateCamera(dt); GX.update(dt, P); }
  }
  UI.drawMaps(); if (G.touch && G.touch.on) G.touch.update();
  if (!(G.cockpit && G.cockpit.render(renderer, scene, camera))) renderer.render(scene, camera); // 坐在駕駛座裡：車內和街道分開畫（cockpit.js）
  if (G.fpv) G.fpv.render(renderer, camera);
  Input.endFrame();
}
/* 畫質（暫停選單）：0 省電、1 標準（原本的設定）、2 高、3 最高。調的是解析度倍數、陰影、貼圖斜看的清晰度；選了高、最高就不會被自動降回去。記在 localStorage */
const QN = G.QN = ['省電', '標準', '高', '最高'];
G.quality = (() => { try { const q = localStorage.getItem('zn_quality'); return q === null ? 1 : U.clamp(q | 0, 0, 3); } catch (e) { return 1; } })();
function qualityPR(q) { const d = window.devicePixelRatio || 1; return G.touch && G.touch.on ? [0.75, 1, Math.min(d, 1.5), Math.min(d, 2.25)][q] : [Math.min(d, 1) * 0.8, Math.min(d, 1.5), U.clamp(d, 1.5, 2), U.clamp(d * 1.5, 2, 3)][q]; } /* 電腦：高＝至少 1.5 倍、最高＝螢幕的 1.5 倍（超取樣，邊緣更細）；手機：標準 1 倍、高 1.5、最高 2.25 */
G.setQuality = function (q, quiet) {
  q = U.clamp(q | 0, 0, 3); G.quality = q; try { localStorage.setItem('zn_quality', String(q)); } catch (e) { /* 不能存就算了 */ }
  const tc = G.touch && G.touch.on; G.prLow = false; renderer.setPixelRatio(qualityPR(q)); resize(); G.qT = 0; G.avgDt = 0.02; G.qWarn = false;
  GX.setShadow(q === 0 ? false : q === 1 ? !tc : true); G.userShadow = q >= 2 ? true : q === 0 || tc ? false : undefined; /* 標準：跟原本一樣（電腦開、手機關，卡的時候自動關） */
  const ms = q >= 3 ? 4096 : 2048; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } /* 最高：陰影貼圖 4096，影子邊緣更細 */
  const an = q >= 3 ? 8 : q === 2 ? 4 : 1; THREE.Texture.DEFAULT_ANISOTROPY = an;
  const seen = new Set(); scene.traverse(o => { const ms2 = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null; if (!ms2) return; for (const m of ms2) for (const k of ['map', 'normalMap', 'emissiveMap', 'bumpMap', 'alphaMap', 'roughnessMap']) { const t = m[k]; if (!t || seen.has(t) || t.isRenderTargetTexture || !t.image) continue; seen.add(t); if (t.userData.an0 === undefined) t.userData.an0 = t.anisotropy; const w = Math.max(t.userData.an0, an); if (t.anisotropy !== w) { t.anisotropy = w; t.needsUpdate = true; } } }); /* 已經做好的貼圖也換（原本就設高的不降） */
  if (!quiet) { const s = renderer.getDrawingBufferSize(new THREE.Vector2()); UI.sub('畫質：' + QN[q] + '（畫面 ' + s.x + '×' + s.y + '、陰影' + (GX.shadowOn() ? (q >= 3 ? '精細' : '開') : '關') + '）', 3); }
};
/* 畫面持續低於約 30fps 時：先關陰影，再降解析度（只有標準以下；高、最高是玩家自己選的，只提醒一次） */
function autoQuality(dt) {
  G.avgDt = U.lerp(G.avgDt || 0.016, dt, 0.04);
  if (window.KITP && KITP.loading) { G.qT = 0; G.avgDt = 0.02; return; } /* 旁邊的地標正在載入：卡是暫時的，不要因為這樣關陰影 */
  G.qT = (G.qT || 0) + dt;
  if (G.qT < 6 || G.avgDt < 0.034) return;
  if (G.quality >= 2) { G.qT = 0; G.avgDt = 0.02; if (!G.qWarn) { G.qWarn = true; UI.sub('畫面有點卡：可以在暫停選單把畫質調低。', 5); } return; }
  if (GX.shadowOn() && !G.userShadow) { GX.setShadow(false); G.qT = 0; G.avgDt = 0.02; UI.sub('畫面有點卡，已自動關閉陰影（按 O 可以再打開）。', 5); }
  else if (renderer.getPixelRatio() > 1) { G.prLow = true; renderer.setPixelRatio(1); resize(); G.qT = 0; G.avgDt = 0.02; UI.sub('已自動降低解析度以維持流暢。', 4); }
}
G.autoQuality = autoQuality; /* 測試用 */
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = G.prLow ? Math.min(1, qualityPR(G.quality)) : qualityPR(G.quality); if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) renderer.setPixelRatio(pr); /* 視窗移到另一個螢幕（縮放比例不同）也照畫質重新算 */
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
}
function lock() { if (G.touch && G.touch.on) return; try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 沒有滑鼠鎖定也能玩（方向鍵轉視角） */ } }
function pause() {
  if (!G.started || G.paused) return;
  G.paused = true; UI.el.overlay.style.display = 'flex'; if (G.title) G.title.showPause(); else { UI.el.ovtitle.textContent = '遊戲暫停'; UI.el.go.textContent = '點擊畫面繼續'; }
  Sfx.engine(false, 0); Sfx.siren(false, 0); save();
}
function resume() {
  Sfx.init(); if (Sfx.ctx && Sfx.ctx.state === 'suspended') Sfx.ctx.resume();
  if (!G.started) {
    G.started = true; cam.yaw = P.yaw; cam.pitch = 0.24; cam.dist = 5;
    if (!G.loadedMsg) UI.sub((P.pname ? P.pname + '，' : '') + '歡迎來到三坑老街。去永福宮前找頭上有金色光環的【任務仲介 阿德】（小地圖上的「關」）聊聊，或者……隨你高興。', 8);
  }
  G.paused = false; UI.el.overlay.style.display = 'none'; Input.endFrame(); lock();
}
G.pause = pause; G.resume = resume; G.lock = lock;
function init() {
  canvas = document.getElementById('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(qualityPR(G.quality)); // 畫質（暫停選單）：標準＝手機 1 倍（高解析螢幕畫 3 倍太吃力）、電腦最多 1.5 倍
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.4, G.touch && G.touch.on ? 760 : 900); // 手機也要比天空球（720）遠，不然天空會被切出黑洞
  GX.init(renderer, scene, camera); sun = GX.sun;
  G.scene = scene; G.camera = camera; G.renderer = renderer;

  W.build(scene); FX.init(scene); MD.initWheels(scene); MD.initFar(scene); if (G.people) G.people.load();
  { const st = startPos(); if (st) { P.x = st.x; P.z = st.z; P.yaw = st.yaw; cam.yaw = P.yaw; } } // 從三坑老街出發
  W.ensure(P.x, P.z); P.y = W.groundY(P.x, P.z);
  P.h = E.makeHuman(P.look, true); scene.add(P.h.g); // 主角永遠用高精細模型
  E.populate(); MS.init(); UI.init(); G.life.init();
  G.setWeapon('fist');
  makeRain(); Input.init(canvas); resize(); window.addEventListener('resize', resize);

  UI.el.overlay.addEventListener('click', e => { if (G.started && !e.target.closest('button')) resume(); }); // 標題畫面要用按鈕選；暫停時點畫面繼續
  canvas.addEventListener('click', () => { if (!G.paused && document.pointerLockElement !== canvas) lock(); });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) G.hadLock = true;
    else if (G.hadLock && G.started && !G.paused && !UI.mapOpen) pause();
  });
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyP' || !G.started) return;
    if (G.paused) resume(); else { pause(); if (document.exitPointerLock) document.exitPointerLock(); }
  });
  updateSky(0); syncPlayer(0); updateCamera(0.016);
  if (G.touch && G.touch.on) { G.touch.init(); GX.setShadow(false); G.userShadow = false; } // 手機：預設不開陰影
  G.setQuality(G.quality, true); /* 存下來的畫質（標準就是上面原本的設定） */
  if (window.KITP && KITP.tick) KITP.tick(); // 出生點在老街：標題畫面就開始載入
  for (const n of G.npcs.slice()) if (n.type === 'civ' && !n.real && U.dist(n.x, n.z, P.x, P.z) < 9) E.removeNPC(n); // 選角色的畫面旁邊不要擠人
  if (G.title) G.title.init();
  requestAnimationFrame(frame);
}
window.addEventListener('error', e => { const el = document.getElementById('err'); if (el) el.textContent += (e.message || e) + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno + '\n'; });
init();
})();
