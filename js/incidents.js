'use strict';
/* 街頭突發事件（路人之間）：吵架、擦撞車禍下車理論、搶包包、有人昏倒、醉漢鬧事。
   每隔兩三分鐘，在玩家附近（但不在眼前）發生一件，同時最多兩件。小地圖上有橘色「!」，走近會有字幕和對話泡泡。
   玩家可以過去按 E 處理：勸架、作證、撲倒小偷、急救、叫救護車、幫醉漢叫車……處理好有錢和路人好感；
   不管或處理不好，會越吵越兇、打起來有人受傷，警察、救護車出動。
   事件裡的人由這裡接管：entities.js 的 updateNPC 看到 n.inc 就交給 I.drive()，移動、動作、姿勢都在這裡算。 */
(function () {
const W = G.world, E = G.ent, FX = G.fx;
const I = G.inc = { list: [], units: [], hits: [], vests: [], nextT: U.rand(60, 100), MAX: 2, off: false, last: null, stats: { ok: 0, bad: 0 } };
const pl = () => G.player;
let incN = 0;
const V1 = new THREE.Vector3();

/* ================= 共用小工具 ================= */
const near = (inc, r) => U.dist(pl().x, pl().z, inc.x, inc.z) < r;
const faceTo = (n, x, z, k, dt) => { n.yaw = U.angLerp(n.yaw, Math.atan2(x - n.x, z - n.z), Math.min(1, k * dt)); };
const walkOff = e => { const r = W.roads[e.ri]; return r.sw ? r.w / 2 + 1.3 : Math.max(1, r.w / 2 - 0.45); };
const allowed = (e, fwd) => !(e.o === 1 && !fwd) && !(e.o === -1 && fwd);
const laneOff = e => e.o ? 0 : Math.max(1.4, Math.min(e.w / 4, 3.4));
const flat = e => { const r = W.roads[e.ri]; return !r.elev && !r.tu; };
const later = (inc, sec, fn) => inc.q.push({ t: inc.t + sec, fn });
const alive = n => n && !n.removed && n.hp > 0;
/* 這一點玩家現在看不看得到（鏡頭前方、沒被房子擋住） */
function seen(x, z) {
  const p = pl(), d = U.dist(x, z, p.x, p.z); if (d > 150) return false;
  const fx = Math.sin(G.cam.yaw), fz = Math.cos(G.cam.yaw);
  if (((x - p.x) * fx + (z - p.z) * fz) / (d || 1) < 0.15) return false;
  return !W.segHit(p.x, p.z, x, z);
}
/* 某段路某一側的人行道上的一點：nx,nz 是從人行道往馬路中間的方向 */
function sidewalk(e, s, side) {
  const q = W.edgePt(e, s, side * walkOff(e));
  return { x: q.x, z: q.z, dx: q.dx, dz: q.dz, e, s, side, nx: q.dz * side, nz: -q.dx * side };
}
function okSpot(x, z, clear) { return !W.hitsSolid(x, z, clear) && !W.roomAt(x, z) && !(W.wetAt && W.wetAt(x, z)) && !(W.inCorr && W.inCorr(x, z, 3)); }
/* 找事件發生的地點：離玩家 min～max 公尺、在人行道上、玩家現在看不到（o.any=不管看不看得到） */
function findSpot(o) {
  const p = pl(), c = o.at || p;
  for (let t = 0; t < 50; t++) {
    const a = Math.random() * TAU, d = U.rand(o.min, o.max), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    const ne = W.nearestEdge(x, z, 30, e => flat(e) && e.len > (o.len || 14) && (!o.filter || o.filter(e))); if (!ne) continue;
    const s = U.clamp(ne.s, Math.min(7, ne.e.len / 2), Math.max(ne.e.len / 2, ne.e.len - 7));
    for (const side of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
      const q = sidewalk(ne.e, s, side), dd = U.dist(q.x, q.z, c.x, c.z);
      if (dd < o.min * 0.85 || dd > o.max + 12) continue;
      if (!okSpot(q.x, q.z, o.clear || 1.2)) continue;
      if (o.offRoad && t < 38 && W.onRoad(q.x, q.z)) continue;                            // 盡量在人行道、騎樓，不要站在車道上
      if (!o.any && seen(q.x, q.z)) continue;                                            // 不能在玩家眼前憑空冒出來
      if (I.list.some(m => !m.closed && U.dist(m.x, m.z, q.x, q.z) < 45)) continue;
      return q;
    }
  }
  return null;
}
const COPP = { id: 'cop', react: 'cop', names: ['員警'], lines: ['我們在處理事情，請不要靠近。'], nice: '好，注意安全。', mean: '講話客氣一點！' };
const EMTP = { id: 'emt', react: 'flee', names: ['救護員'], lines: ['我們是消防局救護人員。'], nice: '謝謝你的幫忙。', mean: '請不要妨礙救護！' };
/* 生一個事件裡的人（pid：路人的身分，look 可以蓋過外觀，av 指定真人模型） */
function person(inc, pid, role, o) {
  const ps = pid === 'cop' ? COPP : pid === 'emt' ? EMTP : (E.PERSONAS.find(q => q.id === pid) || U.pick(E.PERSONAS));
  const look = E.randLook(); if (ps.look) { const ov = ps.look(); for (const k in ov) if (ov[k] !== undefined) look[k] = ov[k]; }
  if (o.look) Object.assign(look, o.look);
  const n = E.spawnNPC(Object.assign({ type: pid === 'cop' ? 'cop' : 'civ', persona: ps, name: U.pick(ps.names), trait: 'chill', temp: true, umb: false }, o, { look, state: 'inc' }));
  const av = o.av || (pid === 'abei' ? 'Male_Adult_03' : null); if (av) n.h.avFix = av; // 真人模型裡只有這個是灰頭髮的長輩
  n.y = W.groundY(n.x, n.z);
  return enlist(inc, n, role);
}
function enlist(inc, n, role) {
  if (n.report) { n.report.inc.callers--; n.report = null; }
  n.inc = inc; n.role = role; n.state = 'inc'; n.leader = null; n.ilie = false; n.ifair = false; n.cd = 1; n.hits = 0;
  if (inc.npcs.indexOf(n) < 0) inc.npcs.push(n);
  setAct(n, { k: 'stand' }); return n;
}
/* 交還給原本的路人 AI */
function release(n, how) {
  if (!n || n.removed || !n.inc) return;
  n.inc = null; n.ia = null; n.ifair = false; n.temp = true; n.kbx = n.kbz = 0;
  if (n.hp <= 0) return;
  if (n.ilie) { n.ilie = false; n.state = 'down'; n.downT = U.rand(0.6, 1.4); return; }
  const p = pl();
  if (how === 'fight') { n.state = 'fight'; n.aggr = true; n.cd = 0.5; if (n.type === 'cop' && !n.weapon) { n.weapon = 'pistol'; E.setHeld(n.h, 'pistol'); } return; }
  if (how === 'flee') { n.state = 'flee'; n.fleeT = 6; n.fx = p.x; n.fz = p.z; return; }
  n.state = 'return'; n.rt = null;
}

/* ================= 動作（每個人身上的 n.ia） =================
   k: stand 站著（face 面向誰）｜talk 比手畫腳講話｜argue 跟 with 吵架｜brawl 跟 with 打架｜lie 躺在地上｜crouch 蹲下
      call 講電話｜film 舉手機拍｜hands 舉手投降｜goto 走到 x,z｜follow 跟著 who｜run 沿著路逃跑｜stagger 醉醺醺晃來晃去
      leave 走開（之後交還路人 AI）｜board 走到車門上車（消失）
   dur 秒數到了換下一個動作 then；done(n) 結束時呼叫；say 一開始講的話 */
function setAct(n, a) { a.t = 0; n.ia = a; if (a.say) E.say(n, a.say, a.sayT || 2.8); return a; }
function nextAct(n) { const a = n.ia; if (a.done) a.done(n); if (n.ia === a) setAct(n, a.then || { k: 'stand', face: a.face }); }
const posOf = f => (f && f.x !== undefined) ? f : null;
function stepTo(n, tx, tz, sp, dt) {
  const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < 0.03) return 0;
  const s = Math.min(sp, d / dt), ux = dx / d, uz = dz / d;
  n.x += ux * s * dt; n.z += uz * s * dt;
  const hit = W.collide(n, 0.35);
  if (hit) { // 沿牆滑動
    if (!n.side) n.side = Math.random() < 0.5 ? 1 : -1;
    if (Math.random() < dt * 0.4) n.side = -n.side;
    n.x += -hit.z * n.side * s * dt * 0.9; n.z += hit.x * n.side * s * dt * 0.9; W.collide(n, 0.35);
  }
  n.yaw = U.angLerp(n.yaw, Math.atan2(ux, uz), Math.min(1, 10 * dt));
  return s;
}
/* 走過去：直線走得到就直走，被房子擋住就用 A* 繞路 */
function goTo(n, tx, tz, sp, dt) {
  n.pT = (n.pT || 0) - dt;
  if (n.pT <= 0) { n.pT = 0.8 + Math.random() * 0.4; if (W.segHit(n.x, n.z, tx, tz, true)) { n.path = W.findPath(n.x, n.z, tx, tz, 3000); n.pi = 1; if (!n.path) n.pT = 2; } else n.path = null; }
  if (n.path) {
    while (n.pi < n.path.length - 1 && U.dist(n.x, n.z, n.path[n.pi][0], n.path[n.pi][1]) < 1.4) n.pi++;
    if (n.pi < n.path.length) return stepTo(n, n.path[n.pi][0], n.path[n.pi][1], sp, dt);
  }
  return stepTo(n, tx, tz, sp, dt);
}
/* 沿著路網跑（小偷）或走：到路口挑離玩家遠的方向（away），一直在行進方向的右手邊人行道 */
function edgeOut(o, j) { const a = o.a === j, q0 = W.edgePt(o, a ? 0 : o.len, 0), q1 = W.edgePt(o, a ? Math.min(6, o.len) : Math.max(0, o.len - 6), 0), dx = q1.x - q0.x, dz = q1.z - q0.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l, a]; }
function laneRun(n, dt, a) {
  const p = pl();
  if (!a.w) {
    const ne = W.nearestEdge(n.x, n.z, 40, flat); if (!ne) return stepTo(n, n.x + (n.x - p.x), n.z + (n.z - p.z), a.sp, dt);
    const q0 = W.edgePt(ne.e, ne.s, 0); let fwd = a.away ? (q0.dx * (n.x - p.x) + q0.dz * (n.z - p.z)) >= 0 : (a.fwd !== undefined ? a.fwd : Math.random() < 0.5);
    a.w = { e: ne.e, s: ne.s, fwd, rh: a.rh || 1 }; a.chk = { x: n.x, z: n.z, t: a.t };
  }
  const w = a.w;
  w.s += (w.fwd ? 1 : -1) * a.sp * dt;
  if (w.s > w.e.len || w.s < 0) { // 路口：選下一段
    w.s = U.clamp(w.s, 0, w.e.len);
    const j = w.fwd ? w.e.b : w.e.a, J = W.junctions[j], opts = (J.e || []).map(id => W.edges[id]).filter(o => o !== w.e && flat(o));
    if (opts.length) {
      let best = null, bs = -1e9;
      for (const o of opts) { const d = edgeOut(o, j), ax = J.x - p.x, az = J.z - p.z, al = Math.hypot(ax, az) || 1; const sc = (a.away ? (d[0] * ax + d[1] * az) / al * 2 : 0) + Math.random() * 0.8; if (sc > bs) { bs = sc; best = { o, a: d[2] }; } }
      w.e = best.o; w.fwd = best.a; w.s = w.fwd ? 0 : w.e.len;
    } else w.fwd = !w.fwd;
  }
  const q = W.edgePt(w.e, w.s + (w.fwd ? 2.2 : -2.2), w.rh * walkOff(w.e) * (w.fwd ? 1 : -1));
  const sp = stepTo(n, q.x, q.z, a.sp, dt);
  if (U.dist(n.x, n.z, q.x, q.z) > 7) a.w = null;                                            // 被擋住走偏了：重新找路
  if (a.t - a.chk.t > 1.2) { if (U.dist(n.x, n.z, a.chk.x, a.chk.z) < a.sp * 0.25) w.fwd = !w.fwd; a.chk = { x: n.x, z: n.z, t: a.t }; } // 卡住：回頭
  return sp;
}
/* 打架：靠近、出拳（刺拳／直拳／勾拳／擺拳／踢，動作在 models.js）或推人；打中的時間點（拳頭伸到最長，MD.ATK）排進 I.hits */
function brawl(n, o, dt, a) {
  const p = pl(), isP = o === p;
  if (!o || (isP ? p.dead : !alive(o))) { nextAct(n); return 0; }
  const d = U.dist(n.x, n.z, o.x, o.z); let sp = 0;
  if (d > 1.0 && !(n.atkT > 0) && !(n.hitT > 0.5)) sp = stepTo(n, o.x, o.z, d > 3 ? 4.4 : 2.2, dt);
  faceTo(n, o.x, o.z, 10, dt);
  n.cd -= dt;
  if (d < 1.3 && n.cd <= 0 && !(n.atkT > 0) && !(n.hitT > 0.55)) {
    const k = a.soft ? 'shove' : U.pick(['jab', 'cross', 'hook', 'kick', 'jab', 'hookR', 'shove']), A = G.models.ATK[k];
    n.atkKind = k; n.atkDur = A.dur; n.atkT = n.atkDur; n.cd = U.rand(0.75, 1.45) * (a.slow || 1);
    I.hits.push({ t: G.t + A.dur * A.hit, src: n, tgt: o, kind: k });
    if (Sfx.vol(n.x, n.z) > 0.2) Sfx.swing();
  }
  return sp;
}
function shove(s, o) {
  if (!alive(s) || !alive(o) || s.atkT > 0) return;
  s.atkKind = 'shove'; s.atkDur = 0.62; s.atkT = 0.62; I.hits.push({ t: G.t + 0.27, src: s, tgt: o, kind: 'shove' });
  if (Math.random() < 0.6) E.say(s, U.pick(['走開啦！', '你推屁喔！', '滾啦！', '少碰我！']), 1.8);
}
function impact(h) {
  const n = h.src, o = h.tgt, p = pl(), kind = h.kind;
  if (!alive(n) || n.ilie || n.state === 'down' || n.air) return;
  const d = U.dist(n.x, n.z, o.x, o.z); if (d > 1.5) return;                            // 對方閃開了
  const ux = (o.x - n.x) / (d || 1), uz = (o.z - n.z) / (d || 1);
  if (o === p) { if (!p.dead && !p.veh) { G.hurtPlayer(kind === 'shove' ? 2 : U.rand(4, 8), n); Sfx.punch(0.9); p.x += ux * 0.25; p.z += uz * 0.25; } return; }
  if (!alive(o) || o.air) return;
  const dmg = kind === 'shove' ? 0 : kind === 'kick' || kind === 'hookR' ? U.rand(9, 14) : kind === 'cross' || kind === 'hook' ? U.rand(7, 11) : U.rand(4, 7);
  o.hitT = kind === 'shove' ? 0.8 : 1; o.kbx = ux * (kind === 'shove' ? 2.4 : 1.3); o.kbz = uz * (kind === 'shove' ? 2.4 : 1.3);
  Sfx.punch(Sfx.vol(o.x, o.z) * (kind === 'shove' ? 0.5 : 1));
  if (dmg) { o.hp = Math.max(10, o.hp - dmg); FX.part(o.x, o.y + 1.45, o.z, 'blood', 2, 1.4); if (Math.random() < 0.45) E.say(o, U.pick(['啊！', '幹！', '你敢打我！', '痛死了！']), 1.4); }
  const K = o.inc && KIND[o.inc.kind]; if (K && K.struck) K.struck(o.inc, o, n, kind);
}
/* entities.js 的 updateNPC 每格呼叫：回傳 true 代表這個人這格由事件處理完了 */
I.drive = function (n, dt, dP) {
  const inc = n.inc;
  if (!inc || inc.closed) { release(n); return false; }
  if (n.state === 'down' && !n.ilie) return false;                                         // 被踢倒、被車撞倒：先照原本的倒地處理
  if (n.state !== 'inc' && !n.ilie) n.state = 'inc';                                     // 原本的 AI 改了狀態（被打之後想跑）：拿回來
  if (n.report) { n.report.inc.callers--; n.report = null; }
  const p = pl();
  if (n.type === 'cop' && p.wanted > 0 && !p.dead && dP < 45) { release(n, 'fight'); return false; } // 員警看到通緝犯：先抓人
  act(n, dt);
  return true;
};
function act(n, dt) {
  const a = n.ia || setAct(n, { k: 'stand' }), p = pl(), h = n.h; a.t += dt;
  let sp = 0, roll = 0; const po = { habit: false }, f = posOf(a.face);
  if (n.kbx || n.kbz) { n.x += n.kbx * dt; n.z += n.kbz * dt; const k = Math.min(1, dt * 7); n.kbx -= n.kbx * k; n.kbz -= n.kbz * k; if (Math.abs(n.kbx) + Math.abs(n.kbz) < 0.05) n.kbx = n.kbz = 0; W.collide(n, 0.35); }
  switch (a.k) {
    case 'stand': if (f) faceTo(n, f.x, f.z, 5, dt); po.talk = n.sayT > G.t; po.habit = !po.talk && !f; break;
    case 'talk': if (f) faceTo(n, f.x, f.z, 6, dt); po.talk = true; break;
    case 'argue': { // 面對面吵：保持一步的距離，越吵越靠近
      const o = a.with; if (!alive(o)) { nextAct(n); break; }
      const d = U.dist(n.x, n.z, o.x, o.z), want = a.close > G.t ? 0.72 : 1.12;
      if (Math.abs(d - want) > 0.2 && !(n.hitT > 0.3)) { const ux = (n.x - o.x) / (d || 1), uz = (n.z - o.z) / (d || 1); stepTo(n, o.x + ux * want, o.z + uz * want, 0.7, dt); }
      faceTo(n, o.x, o.z, 8, dt); po.talk = true; break;
    }
    case 'brawl': sp = brawl(n, a.with, dt, a); break;
    case 'lie': // 躺在地上（昏倒、被打倒、睡著）
      n.state = 'down'; n.ilie = true; n.y = W.groundY(n.x, n.z);
      E.pose(h, { dead: true }); h.g.rotation.set(-1.5, n.yaw, 0); h.g.position.set(n.x, n.y + 0.14, n.z);
      if (a.dur && a.t >= a.dur) { n.state = 'inc'; n.ilie = false; nextAct(n); }
      return;
    case 'crouch': if (f) faceTo(n, f.x, f.z, 5, dt); po.cower = true; break;
    case 'call': if (f) faceTo(n, f.x, f.z, 3, dt); po.call = true; break;
    case 'film': if (f) faceTo(n, f.x, f.z, 5, dt); po.film = true; break;
    case 'hands': { const t = f || p; faceTo(n, t.x, t.z, 6, dt); po.hands = true; break; }
    case 'goto': {
      const d = U.dist(n.x, n.z, a.x, a.z);
      if (d < (a.r || 0.5) || a.t > (a.max || 40)) { if (d >= (a.r || 0.5)) { n.x = a.x; n.z = a.z; } nextAct(n); break; }
      sp = goTo(n, a.x, a.z, a.sp || 1.5, dt); if (a.sway) roll = Math.sin(G.t * 1.7 + h.seed) * 0.08; break;
    }
    case 'follow': {
      const w = a.who; if (!w || w.removed) { nextAct(n); break; }
      const d = U.dist(n.x, n.z, w.x, w.z);
      if (d > (a.gap || 1.2)) sp = goTo(n, w.x, w.z, Math.min(a.sp || 4, 0.6 + (d - (a.gap || 1.2)) * 2.5), dt); else faceTo(n, w.x, w.z, 4, dt);
      break;
    }
    case 'run': sp = laneRun(n, dt, a); break;
    case 'stagger': { // 醉醺醺：在 anchor 附近晃、身體左右搖、偶爾踉蹌
      const c = a.anchor || n;
      if (!a.wp || a.t > a.wt) { a.wp = { x: c.x + U.rand(-1, 1), z: c.z + U.rand(-1, 1) }; if (!okSpot(a.wp.x, a.wp.z, 0.35)) a.wp = { x: c.x, z: c.z }; a.wt = a.t + U.rand(2.2, 4.5); }
      if (U.dist(n.x, n.z, a.wp.x, a.wp.z) > 0.3) sp = stepTo(n, a.wp.x, a.wp.z, 0.7, dt); else if (f) faceTo(n, f.x, f.z, 2.5, dt);
      n.yaw += Math.sin(G.t * 1.3 + h.seed) * 0.5 * dt;
      roll = Math.sin(G.t * 1.7 + h.seed) * 0.085 + Math.sin(G.t * 3.3) * 0.025;
      if (Math.random() < dt * 0.22 && !(n.atkT > 0)) n.hitT = 0.55;
      po.talk = n.sayT > G.t; break;
    }
    case 'leave': { // 走開：dur 秒後交還路人 AI
      if (!a.to) { const d = posOf(a.from) || n, dx = n.x - d.x, dz = n.z - d.z, l = Math.hypot(dx, dz) || 1; a.to = { x: n.x + dx / l * 30, z: n.z + dz / l * 30 }; }
      sp = goTo(n, a.to.x, a.to.z, a.sp || 1.5, dt); if (a.sway) roll = Math.sin(G.t * 1.7 + h.seed) * 0.08;
      if (a.t > (a.dur || 6)) { release(n); return; }
      break;
    }
    case 'board': { // 走到車門 → 上車（從畫面消失）
      const v = a.v; if (!v || v.removed || (v.ai && Math.abs(v.speed) > 2)) { release(n); return; }   // 車子開走了：上不了車
      const dp = doorPt(v, a.door), d = U.dist(n.x, n.z, dp.x, dp.z);
      if (d < 0.6 || a.t > 25) { n.boarded = true; E.removeNPC(n); if (a.done) a.done(n); return; }
      sp = goTo(n, dp.x, dp.z, a.sp || 1.6, dt); break;
    }
  }
  if (a.dur && a.t >= a.dur && n.ia === a && a.k !== 'goto' && a.k !== 'leave') nextAct(n);
  if (n.removed) return;
  n.y = W.groundY(n.x, n.z); n.phase += dt * sp * 2.3;
  po.phase = n.phase; po.spd = sp; po.amp = sp > 0.05 ? (sp > 3 ? 1 : 0.5) : 0; po.attack = n.atkT / (n.atkDur || 0.3); po.kind = n.atkKind || 'jab'; po.hit = n.hitT; po.guard = a && a.k === 'brawl' && !a.soft && sp < 3 ? 1 : 0; /* 打架時雙拳護在下巴前 */
  E.pose(h, po);
  h.g.rotation.set(0, n.yaw, roll); h.g.position.set(n.x, n.y, n.z);
}
/* 車門外面的位置：side 'R' 右邊（路邊）、'L' 左邊（駕駛座）、'B' 車尾 */
function doorPt(v, side) {
  const s = v.spec, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw);
  if (side === 'B') return { x: v.x - fx * (s.len / 2 + 0.7), z: v.z - fz * (s.len / 2 + 0.7) };
  const k = (side === 'L' ? 1 : -1) * (s.wid / 2 + 0.55);
  return { x: v.x + lx * k + fx * 0.25, z: v.z + lz * k + fz * 0.25 };
}

/* ================= 被玩家打：見義勇為不算犯罪 ================= */
const hurt0 = E.hurtNPC;
E.hurtNPC = function (n, dmg, by, kind, dx, dz) {
  const inc = n && n.inc;
  if (!inc || inc.closed) return hurt0.apply(this, arguments);
  const fair = by === 'player' && n.ifair, t0 = n.type;                       // 小偷、動手打人的、找你打架的：打他不算犯罪
  if (fair) n.type = 'perp';
  hurt0.call(this, n, dmg, by, kind, dx, dz);
  if (fair) n.type = t0;
  if (n.removed) return;
  if (fair && n.hp <= 0) G.crime(4, n.x, n.z, { kind: 'kill' });              // 打死人還是殺人
  if (by === 'player') n.hits = (n.hits || 0) + 1;
  const K = KIND[inc.kind];
  if (n.hp <= 0) { if (K.died) K.died(inc, n); return; }
  if (by === 'player' && !fair) { botch(inc, n); return; }                    // 打無辜的人：事情鬧大了
  if (K.hurt) K.hurt(inc, n, by, kind);
};
/* 玩家動手打了不該打的人：事件失敗，當事人各自跑掉（被打的人會報警） */
function botch(inc, n) {
  if (inc.closing) { release(n, n.state === 'fight' ? 'fight' : 'flee'); return; }
  failNote(inc, '你動手打了' + n.name + '，事情鬧大了。');
  const st = n.state; release(n, st === 'fight' ? 'fight' : 'flee');
  for (const m of inc.npcs) if (m !== n && alive(m) && m.inc === inc && m.type !== 'cop') { if (m.ilie) continue; release(m, 'flee'); }
  wrap(inc, 2);
}

/* ================= 結果：獎勵與後果 ================= */
function praise(inc, money, title, text) {
  if (inc.result) return; inc.result = 'ok'; I.stats.ok++;
  const p = pl(); if (money > 0) { p.money += money; Sfx.cash(); }
  setTimeout(() => Sfx.win(), 150);
  UI.banner(title, text + (money > 0 ? '　+$' + money : ''), '#4dff88', 4.5);
  let k = 0;
  for (const n of G.npcs) { // 附近看到的人對你印象變好
    if (n.inc || n.type !== 'civ' || n.hp <= 0 || n.indoor || U.dist(n.x, n.z, inc.x, inc.z) > 28) continue;
    n.mood = Math.min(5, (n.mood || 0) + 1.5); n.feel = 'happy';
    if (k < 3 && !(n.sayT > G.t) && Math.random() < 0.7) { E.say(n, U.pick(['好樣的！', '年輕人做得好！', '哇，好有勇氣！', '還好有你在。', '太帥了吧！', '這個人不錯喔。']), 2.8); n.lookT = G.t + 3; k++; }
  }
  for (const n of inc.npcs) if (alive(n) && n.type === 'civ' && !n.ifair) n.mood = Math.min(5, (n.mood || 0) + 2.5);
  UI.sub('附近的人對你的印象變好了。', 3);
}
function failNote(inc, text, force) { if (inc.result) return; inc.result = 'bad'; I.stats.bad++; if (force || near(inc, 70)) UI.sub(text, 5); }
/* 事件收尾：sec 秒後（而且警察、救護車都走了）把剩下的人交還路人 AI */
function wrap(inc, sec) { if (inc.closing) return; inc.closing = true; inc.endT = inc.t + (sec || 8); }
function close(inc) {
  if (inc.closed) return; inc.closed = true;
  for (const n of inc.npcs) if (!n.removed && n.inc === inc) { if (n.hold) continue; release(n); }
  for (const m of inc.props) dropProp(m);
  for (const v of inc.cars) if (!v.removed && !v.ai && G.player.veh !== v) { v.cleanup = true; v.keep = false; if (v.haz) v.haz.forEach(b => { b.visible = false; }); }
  const i = I.list.indexOf(inc); if (i >= 0) I.list.splice(i, 1);
}
/* 附近的路人來圍觀（愛看熱鬧的拿手機拍）或嚇跑 */
function crowd(inc, r, lines) {
  for (const n of G.npcs) {
    if (n.inc || n.type !== 'civ' || n.hp <= 0 || n.air || n.mission || n.indoor || n.aggr) continue;
    const s = n.state; if (s !== 'walk' && s !== 'return' && s !== 'idle' && s !== 'chat' && s !== 'follow' && s !== 'react') continue;
    const d = U.dist(n.x, n.z, inc.x, inc.z); if (d > r) continue;
    if (lines && Math.random() < 0.35) E.say(n, U.pick(lines), 2.6);
    if (n.trait === 'timid' && d < r * 0.6) { n.state = 'flee'; n.fleeT = U.rand(3, 6); n.fx = inc.x; n.fz = inc.z; }
    else if (n.trait !== 'timid') { n.wx = inc.x; n.wz = inc.z; n.prevS = 'walk'; n.state = 'watch'; n.reactT = U.rand(7, 13); }
  }
}

/* ================= 道具：包包、酒瓶、三角警示牌、碎片 ================= */
const GEO = {};
const BUILD = {
  bag: b => { // 女用手提包：皮革包身、翻蓋、金扣、提把（原點在提把頂端，包身垂在手下）
    const C = 0x7a2430, D = 0x561820, M = 0xd9b45a;
    b.box(0, -0.22, 0, 0.3, 0.19, 0.11, { color: C, bottom: true });
    b.ell(0, -0.125, 0, 0.15, 0.018, 0.055, { color: C, w: 10, h: 4, t1: Math.PI / 2 });
    b.box(0, -0.16, 0.058, 0.3, 0.08, 0.008, { color: D });
    b.box(0, -0.19, 0.064, 0.045, 0.03, 0.006, { color: M }); b.box(0, -0.19, 0.068, 0.02, 0.012, 0.004, { color: 0x8a6a20 });
    for (const s of [-1, 1]) { b.box(s * 0.155, -0.22, 0, 0.012, 0.19, 0.115, { color: D }); b.cyl(s * 0.085, -0.115, 0, 0.012, 0.012, 0.02, 6, { color: M }); }
    const H = [[-0.085, -0.11], [-0.075, -0.06], [-0.045, -0.02], [0, -0.005], [0.045, -0.02], [0.075, -0.06], [0.085, -0.11]];
    for (let i = 0; i < H.length - 1; i++) b.tube([H[i][0], H[i][1], 0], [H[i + 1][0], H[i + 1][1], 0], 0.009, 0.009, 6, { color: D, round: i === 0 || i === H.length - 2 });
  },
  bottle: b => { // 綠色玻璃啤酒瓶（拎著瓶頸，瓶身朝下）
    const G1 = 0x2e6b36, G2 = 0x3f8a48;
    b.cyl(0, 0.015, 0, 0.0135, 0.0135, 0.012, 8, { color: 0xc9a43a });
    b.cyl(0, -0.03, 0, 0.0125, 0.0125, 0.08, 8, { color: G2 });
    b.cyl(0, -0.09, 0, 0.034, 0.0135, 0.045, 10, { color: G1 });
    b.cyl(0, -0.19, 0, 0.034, 0.034, 0.16, 12, { color: G1 });
    b.cyl(0, -0.19, 0, 0.0352, 0.0352, 0.07, 12, { color: 0xeee4c8, caps: false });
    b.cyl(0, -0.19, 0, 0.0356, 0.0356, 0.024, 12, { color: 0x2f7d3a, caps: false });
    b.cyl(0, -0.275, 0, 0.032, 0.034, 0.012, 12, { color: 0x24552b });
  },
  tri: b => { // 故障三角警示牌：紅色反光框、腳架
    const R = 0xd81e1e, R2 = 0xff5a3a, h = 0.42, w = 0.46, y0 = 0.07;
    const A = [-w / 2, y0, 0], B = [w / 2, y0, 0], C = [0, y0 + h, 0];
    b.tube(A, B, 0.022, 0.022, 6, { color: R }); b.tube(B, C, 0.022, 0.022, 6, { color: R }); b.tube(C, A, 0.022, 0.022, 6, { color: R });
    const s = 0.55, A2 = [-w / 2 * s, y0 + h * 0.17, 0.004], B2 = [w / 2 * s, y0 + h * 0.17, 0.004], C2 = [0, y0 + h * 0.7, 0.004];
    b.tube(A2, B2, 0.014, 0.014, 5, { color: R2 }); b.tube(B2, C2, 0.014, 0.014, 5, { color: R2 }); b.tube(C2, A2, 0.014, 0.014, 5, { color: R2 });
    b.box(0, 0.035, 0, 0.5, 0.02, 0.04, { color: 0x333333 }); b.tube([0, 0.04, 0], [0, 0.01, -0.22], 0.008, 0.008, 4, { color: 0x333333 });
  },
  debris: b => { // 擦撞掉滿地的保險桿碎片、燈殼碎片
    const C = [0x2a2a2c, 0x3a3a3e, 0xd84a20, 0xb8b8b8, 0x2a2a2c, 0xe8e8e8, 0xc23a2a];
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.25 + (i % 5) * 0.32; b.box(Math.cos(a) * r, 0.012, Math.sin(a) * r * 0.7, 0.05 + (i % 3) * 0.05, 0.015, 0.03 + (i % 4) * 0.025, { color: C[i % C.length], ry: a * 1.7 }); }
    b.box(0.55, 0.03, -0.2, 0.55, 0.05, 0.12, { color: 0x2a2a2c, ry: 0.4 });
  },
  shards: b => { // 摔破的酒瓶
    for (let i = 0; i < 12; i++) { const a = i * 2.1, r = 0.06 + (i % 4) * 0.08; b.box(Math.cos(a) * r, 0.01, Math.sin(a) * r, 0.025 + (i % 3) * 0.02, 0.008, 0.02 + (i % 2) * 0.02, { color: i % 4 === 0 ? 0xeee4c8 : 0x3f8a48, ry: a }); }
    b.cyl(0.05, 0.03, -0.04, 0.013, 0.02, 0.06, 8, { color: 0x3f8a48 });
  },
};
function propGeo(k) { return GEO[k] || (GEO[k] = (() => { const b = new Batch(); BUILD[k](b); return b.geo(); })()); }
function addProp(inc, k, x, z, yaw) {
  const m = new THREE.Mesh(propGeo(k), G.mat.vc); m.castShadow = true; m.position.set(x, W.groundY(x, z), z); m.rotation.y = yaw || 0;
  G.scene.add(m); inc.props.push(m); return m;
}
function dropProp(m) { if (m && m.parent) m.parent.remove(m); }
/* 手的位置：近處的真人模型用骨架的手，遠處的拼裝人物用前臂末端 */
function handPos(h, side, out) {
  const inst = h.sk;
  if (inst) {
    const b = side === 'R' ? inst.bones.handR : (inst.handL || (inst.handL = inst.inner.getObjectByName('Bip01_L_Hand')));
    if (b) { b.updateWorldMatrix(true, false); return b.getWorldPosition(out); }
  }
  const f = side === 'R' ? h.foreR : h.foreL; f.updateWorldMatrix(true, false); return out.set(0, -0.3, 0).applyMatrix4(f.matrixWorld);
}
/* 拿在手上的道具（包包、酒瓶）：每格跟著手走，垂直吊著 */
function syncHeld(m) {
  const o = m.userData.on; if (!o) return;
  if (o.removed || !o.h.g.visible) { m.visible = false; return; }
  m.visible = true; handPos(o.h, m.userData.side || 'R', V1);
  const yaw = (o === pl() ? o.yaw : o.yaw) + (m.userData.ry || 0);
  m.position.set(V1.x, V1.y - (m.userData.dy || 0.02), V1.z); m.rotation.set(0, yaw, 0);
}
function hold(m, who, side) { m.userData.on = who; m.userData.side = side; }
function putDown(m, x, z) { m.userData.on = null; m.visible = true; m.position.set(x, W.groundY(x, z) + 0.06, z); m.rotation.set(-Math.PI / 2, U.rand(TAU), 0); }

/* 汽車的雙黃燈（四個角各一顆會閃的橘燈） */
const HAZ = { sedan: [0.72, 0.665, 2.17, 0.78, 0.8, -2.21], taxi: [0.72, 0.665, 2.17, 0.78, 0.8, -2.21], hatch: [0.7, 0.675, 1.92, 0.8, 0.9, -1.97], suv: [0.78, 0.79, 2.24, 0.86, 0.98, -2.29], van: [0.74, 0.73, 2.28, 0.86, 0.9, -2.32], truck: [0.72, 0.6, 2.31, 0.8, 0.7, -2.37] };
let HMAT = null, HGEO = null;
function hazards(v) {
  const t = HAZ[v.type]; if (!t) return;
  HMAT = HMAT || new THREE.MeshBasicMaterial({ color: 0xffa21a, toneMapped: false }); HGEO = HGEO || new THREE.BoxGeometry(0.13, 0.065, 0.05);
  v.haz = [];
  for (const sx of [1, -1]) for (const r of [0, 1]) { const m = new THREE.Mesh(HGEO, HMAT); m.position.set(sx * t[r * 3], t[r * 3 + 1], t[r * 3 + 2] + (r ? -0.012 : 0.012)); v.g.add(m); v.haz.push(m); }
}
/* 救護車：白色廂型車加紅色燈條、側面紅色飾條和「救護車」字樣 */
let AMB = null;
function ambDecor(v) {
  if (!AMB) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = '#d42020'; c.font = 'bold 96px ' + (W.FONT || 'sans-serif'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('救護車  119', 256, 66);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4;
    AMB = { txt: new THREE.MeshLambertMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      red: new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false }), wht: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      dark: new THREE.MeshLambertMaterial({ color: 0x8a1010 }), stripe: new THREE.MeshLambertMaterial({ color: 0xd42020, polygonOffset: true, polygonOffsetFactor: -1 }) };
  }
  const roof = 1.82, add = (geo, mat, x, y, z, ry) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; v.g.add(m); return m; };
  add(new THREE.BoxGeometry(1.3, 0.1, 0.3), AMB.dark, 0, roof + 0.05, 1.05);
  v.amb = [add(new THREE.BoxGeometry(0.42, 0.11, 0.26), AMB.red, -0.42, roof + 0.13, 1.05), add(new THREE.BoxGeometry(0.42, 0.11, 0.26), AMB.red, 0.42, roof + 0.13, 1.05)];
  v.ambW = add(new THREE.BoxGeometry(0.3, 0.1, 0.24), AMB.wht, 0, roof + 0.13, 1.05);
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(0.012, 0.13, 3.7), AMB.stripe, s * 0.905, 0.98, -0.25);
    const t = add(new THREE.PlaneGeometry(1.5, 0.36), AMB.txt, s * 0.915, 0.74, -0.12, s * Math.PI / 2);
    t.renderOrder = 3;
  }
  add(new THREE.BoxGeometry(1.2, 0.13, 0.012), AMB.stripe, 0, 0.98, -2.33);
}

/* 救護員的橘色反光背心：真人模型裡沒有救護員，用穿制服的模型再套一件背心（跟著胸口的骨頭動，背後印「救護」） */
let VEST = null;
function vestMesh() {
  if (!VEST) {
    const b = new Batch(), RX = 0.19, RZ = 0.14, O = Batch.rgb(0xff6a12), S = Batch.rgb(0xdfe4ea), N = 22;
    const ys = [-0.18, -0.1, -0.075, 0.03, 0.13, 0.155, 0.24, 0.31];                 // 由下往上一圈一圈（第 2、5 段是銀色反光條）
    const P = (t, y, k) => [Math.sin(t) * RX * k, y, Math.cos(t) * RZ * k + 0.01], Nn = t => { const nx = Math.sin(t) / RX, nz = Math.cos(t) / RZ, l = Math.hypot(nx, nz); return [nx / l, 0, nz / l]; };
    for (let j = 0; j < ys.length - 1; j++) {
      const y0 = ys[j], y1 = ys[j + 1], k0 = 1 - Math.max(0, y0 - 0.12) * 0.9, k1 = 1 - Math.max(0, y1 - 0.12) * 0.9, c = (j === 1 || j === 4) ? S : O;
      for (let i = 0; i < N; i++) {
        const t0 = i / N * TAU, t1 = (i + 1) / N * TAU;
        if (y0 >= 0.13 && Math.abs(Math.sin((t0 + t1) / 2)) > 0.62) continue;            // 袖口
        b.quadN(P(t0, y0, k0), P(t1, y0, k0), P(t1, y1, k1), P(t0, y1, k1), Nn(t0), Nn(t1), Nn(t1), Nn(t0), c);
      }
    }
    for (const s of [-1, 1]) b.box(s * 0.1, 0.315, 0.01, 0.075, 0.018, 0.2, { color: 0xff6a12 });   // 肩帶
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = '#1b2a55'; c.font = 'bold 84px ' + (W.FONT || 'sans-serif'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('救護', 128, 68);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
    VEST = { geo: b.geo(), mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), tmat: new THREE.MeshLambertMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), Q: new THREE.Quaternion() };
  }
  const m = new THREE.Mesh(VEST.geo, VEST.mat); m.castShadow = true;
  const t = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), VEST.tmat); t.position.set(0, 0.06, -0.128); t.rotation.y = Math.PI; m.add(t);
  m.visible = false; G.scene.add(m); return m;
}
function syncVest(n) {
  const m = n.vest, inst = n.h.sk;
  if (n.removed) { dropProp(m); n.vest = null; return; }
  if (!inst || !n.h.g.visible) { m.visible = false; return; }
  const b = inst.bones.spine; b.updateWorldMatrix(true, false); b.getWorldPosition(m.position);
  b.getWorldQuaternion(m.quaternion); m.quaternion.multiply(VEST.Q.copy(inst.av.ref.spine).invert()); m.visible = true;
}

/* ================= 警車、救護車、計程車 ================= */
const COP_LOOK = () => ({ shirt: 0x1b2a4a, pants: 0x141c33, hair: 0x141414, hairStyle: 'short', hat: 'pcap', hatColor: 0x1b2a4a, top: 'long', bottom: 'pants', shoes: 'leather', cop: true, female: Math.random() < 0.2, bag: null, carry: null, glasses: null, mask: false });
const EMT_LOOK = () => ({ shirt: 0xf06a12, inner: 0x1e2a48, pants: 0x1e2a48, top: 'vest', bottom: 'pants', shoes: 'leather', hat: null, bag: null, carry: null, glasses: null, mask: true, female: false, logo: null });
/* 派車到事件現場（goal 可以是會動的人，例如小偷）。cb.arrive(inc, v, crew) 到了之後安排下車的人做事 */
function sendUnit(inc, kind, goal) {
  const p = pl(), tg = goal || inc; let best = null;
  for (let t = 0; t < 36 && !best; t++) {
    const a = Math.random() * TAU, d = U.rand(50, 95), x = tg.x + Math.cos(a) * d, z = tg.z + Math.sin(a) * d;
    const ne = W.nearestEdge(x, z, 30, e => e.c <= 7 && e.len > 10 && flat(e)); if (!ne) continue;
    if (U.dist(ne.x, ne.z, p.x, p.z) < 38) continue;
    if (t < 26 && seen(ne.x, ne.z)) continue;                                                   // 從玩家看不到的地方出發
    if (G.vehicles.some(o => Math.abs(o.x - ne.x) < 9 && Math.abs(o.z - ne.z) < 9)) continue;
    best = ne;
  }
  if (!best) return null;
  const ne = best, d0 = W.edgePt(ne.e, ne.s, 0); let fwd = (d0.dx * (tg.x - ne.x) + d0.dz * (tg.z - ne.z)) >= 0; if (!allowed(ne.e, fwd)) fwd = !fwd;
  const type = kind === 'police' ? 'police' : kind === 'amb' ? 'van' : 'taxi', off = laneOff(ne.e);
  const q = W.edgePt(ne.e, ne.s, off * (fwd ? 1 : -1)), yaw = Math.atan2(q.dx * (fwd ? 1 : -1), q.dz * (fwd ? 1 : -1));
  const v = E.spawnVehicle(type, q.x, q.z, yaw, { color: kind === 'amb' ? 0xf4f4f2 : undefined, fuel: 1 });
  v.ai = { e: ne.e, fwd, s: ne.s, off, cruise: 13, next: null, stuck: 0, mode: 'lane', goal: { x: tg.x, z: tg.z } };
  if (kind === 'police') v.ai.police = 'inc';                                                  // 警車：開到現場的路上不會被當成多出來的車流收掉
  if (kind === 'amb') ambDecor(v);
  v.keep = true; v.unit = { inc, kind, t: 0, st: 'go', crew: [], goal: tg };
  I.units.push(v); inc.units.push(v);
  return v;
}
function unitTick(v, dt) {
  const u = v.unit, inc = u.inc, p = pl(); u.t += dt;
  if (v.removed || v.dead || !u) { I.units.splice(I.units.indexOf(v), 1); return; }
  const blink = Math.floor(G.t * 5) % 2, lit = u.st !== 'gone';
  if (v.lights && p.wanted === 0) { v.lights[0].visible = lit && blink === 0; v.lights[1].visible = lit && blink === 1; }
  if (v.amb) { v.amb[0].visible = lit && blink === 0; v.amb[1].visible = lit && blink === 1; v.ambW.visible = lit && Math.floor(G.t * 7) % 2 === 0; }
  if (u.st === 'go') {
    if (kind(u) === 'police' && p.wanted > 0) { v.unit = null; v.keep = false; I.units.splice(I.units.indexOf(v), 1); return; } // 你被通緝了：這台警車改來追你
    const tg = u.goal.removed ? inc : u.goal;
    if (v.ai) v.ai.goal = { x: tg.x, z: tg.z };
    const d = U.dist(v.x, v.z, tg.x, tg.z);
    if (u.kind !== 'taxi' && d < 140 && p.wanted === 0) { const dv = U.dist(v.x, v.z, p.x, p.z); if (dv < (I.sirenD || 1e9)) I.sirenD = dv; }
    if (u.best === undefined || d < u.best - 3) { u.best = d; u.bestT = u.t; }
    if ((u.t - u.bestT > 7 || u.t > 32) && !u.warped && v.ai) warpNear(v, tg);                       // 繞不過去：趁你看不到，移到現場附近的路上
    if (d < 14 || (d < 34 && v.ai && v.ai.stuck > 1.5) || (d < 30 && u.t > 30) || u.t > 55 || inc.closed) arrive(v);
  } else if (u.st === 'stop') {
    if (u.crew.every(n => n.removed) && (u.waitT === undefined || u.t > u.waitT)) depart(v);
    else if (u.t > 90) { for (const n of u.crew) if (!n.removed) { n.boarded = true; E.removeNPC(n); } depart(v); }
  } else if (u.st === 'gone') { if (u.t > 4) { I.units.splice(I.units.indexOf(v), 1); v.unit = null; } }
}
const kind = u => u.kind;
function warpNear(v, tg) {
  if (seen(v.x, v.z)) return;
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * TAU, r = U.rand(5, 16), ne = W.nearestEdge(tg.x + Math.cos(a) * r, tg.z + Math.sin(a) * r, 20, e => e.c <= 8 && flat(e)); if (!ne) continue;
    const d0 = W.edgePt(ne.e, ne.s, 0); let fwd = (d0.dx * (tg.x - ne.x) + d0.dz * (tg.z - ne.z)) >= 0; if (!allowed(ne.e, fwd)) fwd = !fwd;
    const off = laneOff(ne.e), q = W.edgePt(ne.e, ne.s, off * (fwd ? 1 : -1));
    if (seen(q.x, q.z) || U.dist(q.x, q.z, tg.x, tg.z) > (k < 6 ? 18 : 28) || G.vehicles.some(o => o !== v && U.dist(o.x, o.z, q.x, q.z) < 6)) continue;
    v.x = q.x; v.z = q.z; v.yaw = v.vdir = Math.atan2(q.dx * (fwd ? 1 : -1), q.dz * (fwd ? 1 : -1)); v.speed = 6;
    Object.assign(v.ai, { e: ne.e, fwd, s: ne.s, off, next: null, stuck: 0 }); v.unit.warped = true; v.g.position.set(v.x, v.y, v.z);
    return;
  }
}
function arrive(v) {
  const u = v.unit, inc = u.inc; u.st = 'stop'; u.t = 0;
  if (v.ai) { v.ai = null; }
  if (inc.closed) { depart(v); return; }
  const tg = u.goal.removed ? inc : u.goal, L = doorPt(v, 'L'), R = doorPt(v, 'R'), side = U.dist(L.x, L.z, tg.x, tg.z) < U.dist(R.x, R.z, tg.x, tg.z) ? 'L' : 'R';
  u.door = okSpot(doorPt(v, side).x, doorPt(v, side).z, 0.3) ? side : (side === 'L' ? 'R' : 'L');
  if (u.kind === 'police' || u.kind === 'amb') {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    for (let i = 0; i < 2; i++) {
      const dp = doorPt(v, u.door), o = i ? -1.1 : 0.6;
      const n = u.kind === 'police' ? person(inc, 'cop', 'cop', { x: dp.x + fx * o, z: dp.z + fz * o, yaw: v.yaw, look: COP_LOOK(), hp: 110 })
        : person(inc, 'emt', 'emt', { x: dp.x + fx * o, z: dp.z + fz * o, yaw: v.yaw, look: EMT_LOOK(), av: 'Police_Male_01' });
      if (u.kind === 'amb') { n.vest = vestMesh(); I.vests.push(n); }
      if (u.kind === 'police') n.name = i ? '員警' : '巡佐';
      W.collide(n, 0.35); u.crew.push(n); n.unit = v;
    }
  }
  const K = KIND[inc.kind], fn = K.unit && K.unit[u.kind];
  if (fn) fn(inc, v, u.crew); else for (const n of u.crew) setAct(n, { k: 'board', v, door: u.door, sp: 2.4 });
}
function depart(v) {
  const u = v.unit; if (!u) return; u.st = 'gone'; u.t = 0;
  if (v.lights) v.lights.forEach(l => { l.visible = false; }); if (v.amb) { v.amb.forEach(l => { l.visible = false; }); v.ambW.visible = false; }
  driveOff(v, 11); v.keep = false;
}
/* 停在路上的車重新上路（接回一般車流，開遠了自動收掉） */
function driveOff(v, cruise) {
  const ne = W.nearestEdge(v.x, v.z, 25, e => e.c <= 8 && flat(e)); v.cleanup = true;
  if (!ne) return false;
  const q0 = W.edgePt(ne.e, ne.s, 0); let fwd = (q0.dx * Math.sin(v.yaw) + q0.dz * Math.cos(v.yaw)) >= 0; if (!allowed(ne.e, fwd)) fwd = !fwd;
  v.ai = { e: ne.e, fwd, s: ne.s, off: laneOff(ne.e), cruise: cruise || 10, next: null, stuck: 0, mode: 'lane' }; v.derelict = false;
  if (v.haz) v.haz.forEach(b => { b.visible = false; });
  return true;
}
/* 員警：走過去問話 / 把人帶上警車 */
function statement(cop, who, v, line, sec) {
  const dx = cop.x - who.x, dz = cop.z - who.z, l = Math.hypot(dx, dz) || 1, k = who.ilie ? 1.3 : 1.15;          // 走到對方面前一步的地方
  setAct(cop, { k: 'goto', x: who.x + dx / l * k, z: who.z + dz / l * k, r: 0.35, sp: 2.8, then: { k: 'talk', face: who, dur: sec || 5, say: line, then: { k: 'board', v, door: v.unit.door, sp: 2.4 } } });
}
function arrest(cop, perp, v, line) {
  setAct(cop, { k: 'goto', x: perp.x, z: perp.z, r: 1.15, sp: 3.2, then: { k: 'talk', face: perp, dur: 2.6, say: line || '你跟我們回分局一趟。', done: () => {
    if (!alive(perp) || perp.inc !== cop.inc) return;
    if (perp.ilie) { perp.ilie = false; perp.state = 'inc'; }
    setAct(perp, { k: 'hands', face: cop, dur: 1.8, say: U.pick(['好啦好啦……', '我又沒怎樣……', '……']), then: { k: 'board', v, door: v.unit.door, sp: 1.3 } });
    setAct(cop, { k: 'follow', who: perp, gap: 1.0, sp: 1.6, then: { k: 'board', v, door: v.unit.door, sp: 2.4 } });
  } } });
}

/* ================= 吵架（也用在擦撞理論） ================= */
const HOT1 = ['你講話客氣一點喔。', '你這樣對嗎？', '欸，你給我說清楚。', '你是不是搞錯了？', '我跟你講道理你聽不懂喔？'];
const HOT2 = ['你再說一次看看！', '你是在大聲什麼啦！', '你以為我怕你喔？', '我忍你很久了！', '你什麼態度啊！', '有種你再講一次！'];
const HOT3 = ['你再靠近一步試試看！', '來啊！你動手啊！', '今天不道歉你就不要走！', '你找死嗎！', '你給我記住！'];
const CALM = ['好啦，剛剛是我太衝了，不好意思。', '算了算了，我也有不對。', '好啦好啦，大家各退一步。', '……對不起啦，我口氣太差了。'];
const WATCH = ['欸欸，那邊在吵架。', '吵什麼啊？', '快看快看，要打起來了。', '好可怕喔……', '快拍下來上傳爆料公社！'];
const REASONS = [ // [起因, A 說, B 回, 旁觀者聽完的說法, 比較有理的一方]
  ['搶停車位', '這個位子是我先看到的！我車頭都倒進去一半了！', '你停那麼慢誰知道你要停？先到先贏啦！', '先來的那位已經倒車進去一半，後來的那位硬是從旁邊切進來。', 'a'],
  ['插隊', '大家都在排隊，你憑什麼插隊？', '我剛剛就在這裡了，只是去旁邊一下好不好！', '他說自己「去旁邊一下」，其實離開快十分鐘了。', 'a'],
  ['擦肩撞到', '你撞到我連一聲對不起都沒有喔？', '是你自己邊走邊看手機撞上來的！', '兩個人都沒在看路，其實是互相撞到的。', ''],
  ['機車擋路', '你機車停在騎樓正中間，大家要怎麼走？', '我停一下下而已，你在大小聲什麼？', '機車真的整台橫在騎樓中間，推娃娃車的人都過不去。', 'a'],
  ['外送灑了', '我等了一個小時，湯都灑光了你跟我說沒關係？', '下雨天路上塞車，我也不想啊！', '餐點是店家包得不好才漏的，外送員一路上其實騎得很小心。', 'b'],
  ['欠錢不還', '上個月借你的五千塊什麼時候要還？', '我不是說下個月發薪水就還了嗎？在大街上講很難看欸！', '錢是真的借了，只是借的人一直拖。', 'a'],
  ['狗大便', '你家的狗在我店門口大便，你都不用清的喔？', '你哪隻眼睛看到是我的狗？', '地上那坨確實是他牽的那隻狗拉的，旁邊的人都有看到。', 'a'],
  ['音響太吵', '你每天晚上音響開那麼大聲，我小孩都睡不著！', '我在我家聽音樂也犯法喔？', '過了晚上十點還開那麼大聲，鄰居抱怨也是有道理的。', 'a'],
];
const CRASH = [
  ['擦撞', '你怎麼開車的？我停紅燈你也能撞上來！', '你自己突然急煞，我哪煞得住！', '前車是看到黃燈停下來，後車跟太近才撞上去。', 'a'],
  ['擦撞', '我車子才剛買三個月欸！你看保險桿都裂了！', '輕輕碰一下而已，有那麼嚴重嗎？', '後車邊開邊看手機，沒注意前面車子停了。', 'a'],
];
function quarrelSetup(inc, q, A, B) {
  inc.a = A; inc.b = B; inc.ph = 'argue'; inc.heat = U.rand(8, 22); inc.rate = U.rand(1.05, 1.5); inc.turn = 0; inc.sayT = 0.8; inc.n0 = 0; inc.shT = 2; inc.R = q;
  inc.hot = A.trait === 'grumpy' || A.trait === 'brave' ? A : B;
  setAct(A, { k: 'argue', with: B }); setAct(B, { k: 'argue', with: A });
}
function argueTick(inc, dt) {
  const { a, b } = inc;
  if (inc.ph !== 'argue' || !alive(a) || !alive(b)) return;
  const talking = G.busy && UI.D && near(inc, 9);                       // 你在跟他們講話的時候先不會更火
  if (!talking) inc.heat += inc.rate * dt * (inc.copSoon ? 0.4 : 1);
  inc.sayT -= dt;
  if (inc.sayT <= 0 && !talking) {
    const s = inc.turn ? b : a; inc.turn ^= 1;
    const line = inc.n0 < 2 ? inc.R[1 + inc.n0++] : U.pick(inc.heat < 40 ? HOT1 : inc.heat < 72 ? HOT2 : HOT3);
    inc.sayT = U.rand(2.4, 3.3) - inc.heat / 170; E.say(s, line, inc.sayT - 0.15);          // 講完才換對方，泡泡不會疊在一起
    if (inc.heat > 45 && Math.random() < 0.35 && s.ia && s.ia.k === 'argue') s.ia.close = G.t + 1.6;   // 逼近對方
  }
  if (inc.heat > 64) { inc.shT -= dt; if (inc.shT <= 0) { inc.shT = U.rand(3, 5.2); const s = Math.random() < 0.65 ? inc.hot : (inc.hot === a ? b : a); shove(s, s === a ? b : a); } }
  if (inc.heat >= 100) startFight(inc);
}
function startFight(inc) {
  if (inc.ph !== 'argue') return;
  const { a, b } = inc; inc.ph = 'fight'; inc.fightT = 0;
  a.ifair = b.ifair = true; inc.hot.cd = 0.2; (inc.hot === a ? b : a).cd = 0.9;
  setAct(a, { k: 'brawl', with: b }); setAct(b, { k: 'brawl', with: a });
  E.say(inc.hot, U.pick(['我今天就跟你拚了！', '給你死啦！', '來啊！誰怕誰！']), 2);
  crowd(inc, 16, ['打起來了打起來了！', '快叫警察！', '不要打了啦！', '快拍快拍！']);
  if (near(inc, 45)) UI.sub('打起來了！走過去按 [E] 把他們拉開，或者直接出手制止。', 4);
  if (!inc.cop) later(inc, U.rand(4, 7), () => { if (!inc.cop && !inc.closing) { inc.cop = sendUnit(inc, 'police'); if (inc.cop && near(inc, 50)) UI.sub('有路人打電話報警了，警察正趕過來。', 3); } });
}
/* 兩個人和好：道歉 → 給你一點謝禮 → 各走各的 */
function calmDown(inc, how, money, title, text) {
  if (inc.ph === 'calm' || inc.closing) return;
  inc.ph = 'calm'; const { a, b } = inc, p = pl();
  for (const n of [a, b]) { if (!alive(n)) continue; n.ifair = false; if (n.ilie) { n.ilie = false; n.state = 'inc'; } }
  setAct(a, { k: 'talk', face: b, dur: 1.8, say: U.pick(CALM) }); later(inc, 1.6, () => { if (alive(b)) setAct(b, { k: 'talk', face: a, dur: 1.8, say: U.pick(CALM) }); });
  const tip = how === 'side' ? inc.winner : (Math.random() < 0.5 ? a : b);
  later(inc, 3.3, () => {
    if (alive(tip)) setAct(tip, { k: 'talk', face: p, dur: 2.4, say: money > 0 ? U.pick(['朋友，謝謝你啦，這拿去喝飲料。', '不好意思讓你看笑話，這一點心意。', '還好有你，不然真的要打起來了。']) : '謝謝你喔。' });
    praise(inc, money, title || (inc.kind === 'crash' ? '處理車禍' : '勸架成功'), text || (inc.kind === 'crash' ? '你幫忙把擦撞糾紛處理好了' : '你把吵架的兩個人勸開了'));
  });
  later(inc, 6, () => {
    for (const n of [a, b]) if (alive(n) && n.inc === inc) { const o = n === a ? b : a; if (inc.cars.length) continue; setAct(n, { k: 'leave', from: o, dur: 7 }); }
    if (!inc.cars.length) wrap(inc, 8);
  });
}
function tryCalm(inc, chance, how, money) {
  if (inc.ph !== 'argue') return;
  if (Math.random() < chance) { calmDown(inc, how, money === undefined ? U.randi(80, 220) : money); return; }
  inc.heat += 14; const s = inc.hot;
  UI.dialog({ name: s.name, lines: [s.name + '：' + U.pick(['你誰啊？這不關你的事！', '你閃邊啦！', '你不知道他剛剛做了什麼！', '少在那邊裝好人！'])] });
  E.say(s, '這不關你的事！', 2); if (inc.heat >= 100) startFight(inc);
}
/* 選邊站：選對（比較有理的那邊）比較容易成功；選錯，理虧的人反而會被你激怒 */
function side(inc, w, l) {
  if (inc.ph !== 'argue') return;
  const right = (inc.R[4] === 'a' ? inc.a : inc.R[4] === 'b' ? inc.b : null);
  let ch = (right === w ? 0.88 : right ? 0.35 : 0.6) - inc.heat / 400 + (l.trait === 'timid' || l.trait === 'chill' || l.trait === 'friendly' ? 0.1 : -0.05);
  if (Math.random() < ch) {
    inc.winner = w; l.mood = (l.mood || 0) - 1;
    UI.dialog({ name: l.name, lines: [l.name + '：' + U.pick(['……好啦，算我理虧，對不起。', '好啦好啦，是我不對。', '……我知道了啦。'])], onEnd: () => calmDown(inc, 'side', U.randi(150, 300)) });
    return;
  }
  inc.heat += 22; l.mood = (l.mood || 0) - 3;
  UI.dialog({ name: l.name, lines: [l.name + '：' + U.pick(['你跟他同一國的喔？！', '你根本不知道發生什麼事！', '你是在幫他講話喔？'])] });
  if ((l.trait === 'brave' || l.trait === 'grumpy') && inc.heat > 65) turnOnPlayer(inc, l);
  else if (inc.heat >= 100) startFight(inc);
}
/* 有人改找你打架：打他不算犯罪；把他打到受傷他就認輸 */
function turnOnPlayer(inc, n) {
  inc.ph = 'argue'; inc.vsP = n; n.ifair = true; n.cd = 0.5;
  const o = n === inc.a ? inc.b : inc.a; setAct(o, { k: 'stand', face: n });
  setAct(n, { k: 'brawl', with: pl(), say: U.pick(['你很愛管閒事喔？', '那我先處理你！', '你是在講什麼！']) });
  UI.sub(n.name + '改衝著你來了！（還手不算犯罪，把他打到認輸）', 3.5);
}
function quarrelDialog(inc) {
  const { a, b } = inc, R = inc.R, p = pl(), crash = inc.kind === 'crash', who = a.name + '和' + b.name;
  const lines = inc.heard ? ['（兩個人還在吵，' + (inc.heat > 70 ? '已經快打起來了' : '越吵越大聲') + '。）'] : [a.name + '：' + R[1], b.name + '：' + R[2]];
  inc.heard = true; inc.heat = Math.max(0, inc.heat - 4);
  const ch = [{ text: crash ? '好言相勸：「先拍照存證，交給保險處理就好，不要吵。」' : '好言相勸：「兩位冷靜一點，有話好好說。」', fn: () => tryCalm(inc, 1.02 - inc.heat / 115, 'talk', crash ? U.randi(60, 150) : undefined) }];
  if (crash) ch.push({ text: '「追撞就是後車要負責啦，好好談賠償。」', fn: () => side(inc, a, b) });
  else ch.push({ text: '問清楚，看誰比較有道理', fn: () => UI.dialog({ name: who + '（' + R[0] + '）', lines: ['（你聽兩邊講完：' + R[3] + '）'], choices: [
    { text: '「' + a.name + '說得有道理，' + b.name + '你道個歉吧。」', fn: () => side(inc, a, b) },
    { text: '「' + b.name + '說得有道理，' + a.name + '你讓一下啦。」', fn: () => side(inc, b, a) },
    { text: '「兩個人都有錯，各退一步吧。」', fn: () => tryCalm(inc, (R[4] ? 0.62 : 0.9) - inc.heat / 230, 'both') },
  ] }) });
  if (!crash) ch.push({ text: '「我請兩位喝杯飲料，消消氣啦。」（$100）', fn: () => { if (p.money < 100) { UI.dialog({ name: who, lines: ['（你身上的錢不夠。）'] }); return; } p.money -= 100; Sfx.cash(); tryCalm(inc, inc.heat < 92 ? 1 : 0.5, 'treat', U.randi(0, 40)); } });
  ch.push({ text: crash ? '「我幫你們打 110，車禍讓警察來處理。」' : '打 110 叫警察來處理', fn: () => callCops(inc) });
  ch.push({ text: '嗆聲：「要打就打啦，吵什麼吵！」', fn: () => { a.mood -= 2; b.mood -= 2; if (Math.random() < 0.4) { inc.heat = 90; turnOnPlayer(inc, inc.hot); } else { inc.heat = 100; startFight(inc); } } });
  ch.push({ text: '不管了，離開' });
  UI.dialog({ name: who + '（' + R[0] + '）', lines, choices: ch });
}
function callCops(inc) {
  if (inc.cop) { UI.sub('警察已經在路上了。', 2); return; }
  inc.copByP = true; inc.copSoon = true; inc.cop = sendUnit(inc, inc.kind === 'faint' ? 'amb' : 'police');
  UI.sub(inc.cop ? '你打了 110。警察正趕過來，先在旁邊看著。' : '電話一直佔線……', 3);
  if (inc.a && alive(inc.a)) E.say(inc.a, '好啊，叫警察來啊！', 2.4);
}
function pullApart(inc) {
  const { a, b } = inc, p = pl();
  if (Math.random() < 0.72) {
    inc.ph = 'argue'; inc.heat = 76; a.ifair = b.ifair = false;
    for (const n of [a, b]) { const o = n === a ? b : a, dx = n.x - o.x, dz = n.z - o.z, l = Math.hypot(dx, dz) || 1; n.kbx = dx / l * 3.2; n.kbz = dz / l * 3.2; n.atkT = 0; setAct(n, { k: 'argue', with: o }); }
    inc.shT = 5; UI.sub('你衝上去把兩個人拉開了！趁現在跟他們講道理（按 E）。', 3.5); G.shake = Math.max(G.shake, 0.15);
    E.say(inc.hot, '放開我！', 1.6);
  } else { G.hurtPlayer(7, inc.hot); Sfx.punch(1); UI.sub('你被揮過來的拳頭打到了！再試一次，或者直接制止動手的人。', 3); }
}
/* 吵架被你打（見義勇為）：打了兩下或打傷了，就不敢再打 */
function quarrelHurt(inc, n, by) {
  if (by !== 'player') return;
  if (inc.vsP === n || inc.ph === 'fight') {
    if (n.hits >= 3 || n.hp < 62) {
      inc.vsP = null; inc.ph = 'argue';
      const o = n === inc.a ? inc.b : inc.a;
      setAct(n, { k: 'hands', dur: 2.2, say: U.pick(['好啦好啦！不打了！', '別打了別打了！', '我認輸、我認輸……']) });
      if (alive(o)) setAct(o, { k: 'stand', face: n });
      later(inc, 2.4, () => calmDown(inc, 'force', U.randi(60, 160), '制止鬥毆', '你出手制止了打架'));
    }
  }
}
function quarrelStruck(inc, o, src) {
  if (inc.ph === 'fight' && o.hp <= 46) { // 被打倒了
    inc.ph = 'hurt'; inc.victim = o; inc.perp = src; src.ifair = true;
    setAct(o, { k: 'lie', dur: 26, then: { k: 'stand', dur: 2.5, say: '……好痛……', then: { k: 'leave', from: src, sp: 0.9, dur: 10 } } });
    setAct(src, { k: 'stand', face: o, dur: 2.2, say: U.pick(['哼！看你還敢不敢！', '活該！', '下次給我小心一點！']), then: { k: 'leave', from: o, sp: 3.4, dur: 9 } });
    failNote(inc, '沒人勸架，' + src.name + '把' + o.name + '打倒在地，受了傷。');
    later(inc, 34, () => { if (!inc.cop || inc.cop.removed) wrap(inc, 2); });
  }
}
const QUARREL = {
  start(inc, o) {
    const sp = o.spot; const pids = ['abei', 'ayi', 'office', 'tough', 'delivery', 'student'];
    const q = U.pick(REASONS), pa = q[0] === '外送灑了' ? 'office' : U.pick(pids), pb = q[0] === '外送灑了' ? 'delivery' : U.pick(pids);
    const ax = sp.x + sp.dx * 0.58, az = sp.z + sp.dz * 0.58, bx = sp.x - sp.dx * 0.58, bz = sp.z - sp.dz * 0.58;
    const A = person(inc, pa, 'a', { x: ax, z: az, yaw: Math.atan2(bx - ax, bz - az), trait: U.pick(['grumpy', 'grumpy', 'brave']) });
    const B = person(inc, pb, 'b', { x: bx, z: bz, yaw: Math.atan2(ax - bx, az - bz), trait: U.pick(['grumpy', 'brave', 'chill', 'timid']) });
    quarrelSetup(inc, q, A, B);
    inc.hint = '附近好像有人在大聲吵架……'; inc.near = '有兩個人在吵架，越吵越兇。走過去按 [E] 勸架。';
  },
  tick(inc, dt) {
    const { a, b } = inc;
    if ((!alive(a) || !alive(b)) && !inc.closing) { wrap(inc, 3); return; }
    argueTick(inc, dt);
    if (inc.ph === 'fight') { inc.fightT += dt; if (inc.fightT > 3 && Math.random() < dt * 0.5) crowd(inc, 14); }
  },
  interact(inc, p) {
    const { a, b } = inc; if (!alive(a) || !alive(b) || inc.closing) return null;
    const d = Math.min(U.dist(a.x, a.z, p.x, p.z), U.dist(b.x, b.z, p.x, p.z));
    if (inc.vsP) return null;
    if (inc.ph === 'argue') return { d, label: inc.kind === 'crash' ? '幫忙處理車禍（' + a.name + '和' + b.name + '在吵）' : '勸架（' + a.name + '和' + b.name + '在吵' + inc.R[0] + '）', act: () => quarrelDialog(inc) };
    if (inc.ph === 'fight') return { d, label: '把打架的兩個人拉開', act: () => pullApart(inc) };
    if (inc.ph === 'hurt' && inc.victim && inc.victim.ilie) { const v = inc.victim; return { d: U.dist(v.x, v.z, p.x, p.z), label: '扶起受傷的' + v.name, act: () => helpUp(inc, v) }; }
    return null;
  },
  hurt: quarrelHurt, struck: quarrelStruck,
  died(inc) { failNote(inc, '鬧出人命了……'); wrap(inc, 3); },
  unit: {
    police(inc, v, crew) {
      const [c1, c2] = crew, { a, b } = inc;
      if (inc.ph === 'argue' || inc.ph === 'fight') { // 警察到的時候還在吵：分開問話、勸離
        inc.ph = 'calm';
        for (const n of [a, b]) if (alive(n)) { n.ifair = false; setAct(n, { k: 'stand', face: n === a ? c1 : c2 }); }
        if (alive(a)) statement(c1, a, v, '好了好了，兩位都冷靜一下，有什麼事跟我講。', 5);
        if (alive(b)) statement(c2, b, v, '你先站過來這邊，身分證借我登記一下。', 5);
        later(inc, 6.5, () => { for (const n of [a, b]) if (alive(n) && n.inc === inc) setAct(n, { k: 'leave', from: n === a ? b : a, dur: 7 }); });
        if (inc.copByP) praise(inc, 0, '處理得當', '你叫來的警察把吵架的人勸開了'); else failNote(inc, '警察來把吵架的人勸開了。');
        wrap(inc, 10);
      } else { // 已經有人受傷：一個問受傷的人，一個去抓打人的（還在附近的話）
        const vi = inc.victim, pe = inc.perp;
        if (alive(vi)) statement(c1, vi, v, '你還好嗎？誰打你的？', 5); else setAct(c1, { k: 'board', v, door: v.unit.door, sp: 2.4 });
        if (alive(pe) && pe.inc === inc && U.dist(pe.x, pe.z, v.x, v.z) < 45) arrest(c2, pe, v, '剛剛是你打人的吧？跟我們回分局。'); else setAct(c2, { k: 'board', v, door: v.unit.door, sp: 2.4 });
        wrap(inc, 12);
      }
    },
  },
};
function helpUp(inc, v) {
  if (!v.ilie) return;
  v.ilie = false; v.state = 'inc';
  setAct(v, { k: 'crouch', face: pl(), dur: 1.6, then: { k: 'talk', face: pl(), dur: 2.5, say: '謝、謝謝你……', then: { k: 'leave', from: inc.perp || pl(), sp: 1.0, dur: 9 } } });
  pl().money += 0; v.mood = Math.min(5, (v.mood || 0) + 3);
  UI.sub('你把' + v.name + '扶了起來。', 2.5);
}

/* ================= 擦撞車禍：兩台車追撞，下車理論 ================= */
const CRASHK = {
  start(inc, o) {
    const p = pl(), ne = o.edge, fwd = ne.fwd, dir = fwd ? 1 : -1;
    const ta = U.pick(['sedan', 'hatch', 'suv', 'taxi', 'sedan']), tb = U.pick(['sedan', 'hatch', 'suv', 'van', 'truck']), off = laneOff(ne.e);
    const la = E.VSPEC[ta].len, lb = E.VSPEC[tb].len, s0 = ne.s;
    for (const v of G.vehicles.slice()) if (v.ai && !v.ai.police && !v.mission && U.dist(v.x, v.z, ne.x, ne.z) < 18 && !v.g.visible) E.removeVeh(v); // 清出空間
    const qa = W.edgePt(ne.e, s0, off * dir), ya = Math.atan2(qa.dx * dir, qa.dz * dir);
    const A = E.spawnVehicle(ta, qa.x, qa.z, ya, { fuel: U.rand(0.4, 1) });
    // 後車：車頭頂在前車車尾、歪一個角度（直接用前車的方向算，彎路上也不會疊在一起）
    const sb = s0 - dir * (la / 2 + lb / 2 - 0.12), yb = ya + U.rand(0.12, 0.22) * (Math.random() < 0.5 ? 1 : -1);
    const rx = A.x - Math.sin(ya) * la / 2, rz = A.z - Math.cos(ya) * la / 2, wb = E.VSPEC[tb].wid;                     // 前車車尾中間
    const side0 = Math.sign(U.angDiff(ya, yb)) * 0.25 * wb;                                                              // 車頭撞在車尾偏一邊
    const B = E.spawnVehicle(tb, rx - Math.sin(yb) * (lb / 2 - 0.08) + Math.cos(ya) * side0, rz - Math.cos(yb) * (lb / 2 - 0.08) - Math.sin(ya) * side0, yb, { fuel: U.rand(0.4, 1) });
    A.hp = A.spec.hp * 0.62; B.hp = B.spec.hp * 0.5; A.keep = B.keep = true; inc.cars.push(A, B); inc.carA = A; inc.carB = B;
    hazards(A); hazards(B);
    // 撞擊點的碎片、後面擺三角警示牌
    const mx = (A.x - Math.sin(ya) * la / 2 + B.x + Math.sin(yb) * lb / 2) / 2, mz = (A.z - Math.cos(ya) * la / 2 + B.z + Math.cos(yb) * lb / 2) / 2;
    addProp(inc, 'debris', mx, mz, ya);
    const qt = W.edgePt(ne.e, sb - dir * (lb / 2 + 5), off * dir); addProp(inc, 'tri', qt.x, qt.z, ya + Math.PI);
    // 兩個駕駛下車站在路邊那一側吵
    const cs = W.edgePt(ne.e, (s0 + sb) / 2, (off + 2.0) * dir), cs2 = W.edgePt(ne.e, (s0 + sb) / 2, (off - 2.0) * dir), c = okSpot(cs.x, cs.z, 0.6) ? cs : cs2;
    const ax = c.x + qa.dx * dir * 0.58, az = c.z + qa.dz * dir * 0.58, bx = c.x - qa.dx * dir * 0.58, bz = c.z - qa.dz * dir * 0.58;
    const DA = person(inc, U.pick(['office', 'ayi', 'abei', 'tough']), 'a', { x: ax, z: az, yaw: Math.atan2(bx - ax, bz - az), trait: U.pick(['grumpy', 'grumpy', 'brave']), look: { old: false } });
    const DB = person(inc, U.pick(['office', 'student', 'delivery', 'tough']), 'b', { x: bx, z: bz, yaw: Math.atan2(ax - bx, az - bz), trait: U.pick(['grumpy', 'chill', 'brave', 'timid']) });
    DA.car = A; DB.car = B; inc.x = c.x; inc.z = c.z;
    quarrelSetup(inc, U.pick(CRASH), DA, DB); inc.rate *= 0.85;
    if (U.dist(inc.x, inc.z, p.x, p.z) < 110) Sfx.crash(Math.min(0.7, Sfx.vol(inc.x, inc.z) * 3 + 0.15));
    inc.hint = '附近傳來「碰」的一聲，好像有車子追撞了。'; inc.near = '兩台車追撞，駕駛下車在吵。走過去按 [E] 幫忙處理。';
  },
  tick(inc, dt) {
    const { a, b } = inc, p = pl();
    if (!inc.closing) {
      for (const v of inc.cars) if (p.veh === v) { // 你把出車禍的車開走了
        const own = v === inc.carA ? a : b;
        if (alive(own) && own.inc === inc) { E.say(own, '欸！！那是我的車！！', 3); failNote(inc, '你把人家出車禍的車開走了！'); release(own, 'flee'); G.crime(2, v.x, v.z, { kind: 'car', caller: own }); }
        for (const m of [a, b]) if (alive(m) && m.inc === inc) release(m, 'flee');
        wrap(inc, 1); return;
      }
      if (inc.cars.some(v => v.removed || v.dead)) { wrap(inc, 2); return; }
      if ((!alive(a) || !alive(b))) { wrap(inc, 4); return; }
    }
    for (const v of inc.cars) if (v.haz && !v.ai) { const on = Math.floor(G.t * 2.4) % 2 === 0; v.haz.forEach(m => { m.visible = on; }); }
    argueTick(inc, dt);
    if (inc.ph === 'calm' && !inc.leaving) { // 和好之後：拍照存證、回車上、開走
      inc.leaving = true;
      later(inc, 5.5, () => { for (const n of [a, b]) if (alive(n) && n.inc === inc) setAct(n, { k: 'film', face: n.car, dur: 3.2, then: { k: 'board', v: n.car, door: 'R', sp: 1.3, done: () => { driveOff(n.car, 9); n.car.keep = false; } } }); });
      wrap(inc, 22);
    }
  },
  interact: (inc, p) => QUARREL.interact(inc, p),
  hurt: quarrelHurt, struck: quarrelStruck, died: QUARREL.died,
  unit: {
    police(inc, v, crew) {
      const [c1, c2] = crew, { a, b } = inc;
      if (inc.ph === 'argue' || inc.ph === 'fight') {
        inc.ph = 'police';
        for (const n of [a, b]) if (alive(n)) { n.ifair = false; setAct(n, { k: 'stand', face: n === a ? c1 : c2 }); }
        if (alive(a)) statement(c1, a, v, '車禍喔？駕照、行照借我看一下，我幫你們做紀錄。', 6);
        if (alive(b)) statement(c2, b, v, '後車追撞要負責喔。先拍照，車子移到路邊，再談賠償。', 6);
        later(inc, 7, () => { for (const n of [a, b]) if (alive(n) && n.inc === inc) setAct(n, { k: 'board', v: n.car, door: 'R', sp: 1.3, done: () => { driveOff(n.car, 9); n.car.keep = false; } }); });
        if (inc.copByP) praise(inc, 0, '處理得當', '你報警讓員警來處理車禍'); else failNote(inc, '吵到警察都來了，才把車禍處理完。');
        wrap(inc, 20);
      } else return QUARREL.unit.police(inc, v, crew);
    },
  },
};

/* ================= 搶包包：小偷搶了就跑，追上去制伏、把包包還給失主 ================= */
const THIEF_LOOK = () => ({ female: false, top: 'jacket', shirt: 0x1c1d22, inner: 0x2a2a2e, pants: 0x25272c, hat: 'cap', hatColor: 0x111111, mask: true, shoes: 'sneaker', shoe: 0x222222, bag: null, carry: null, glasses: null, logo: null, chain: false, hairStyle: 'short' });
const SNATCH = {
  start(inc, o) {
    const sp = o.spot, fwd = Math.random() < 0.5, dir = fwd ? 1 : -1;
    const V = person(inc, U.pick(['office', 'student', 'ayi']), 'victim', { x: sp.x, z: sp.z, yaw: Math.atan2(sp.dx * dir, sp.dz * dir), trait: 'timid', look: { female: true, old: false, bag: null, carry: null } });
    V.name = U.pick(['林小姐', '陳小姐', '王太太', '張小姐', '李同學']);
    const T = person(inc, 'tough', 'thief', { x: sp.x - sp.dx * dir * 7, z: sp.z - sp.dz * dir * 7, yaw: V.yaw, trait: 'brave', look: THIEF_LOOK(), av: 'Delivery_Male_01' });
    T.name = '搶匪'; T.speed = 6.2; W.collide(T, 0.35);
    inc.v = V; inc.th = T; inc.st = 'stalk'; inc.x = sp.x; inc.z = sp.z;
    inc.bag = addProp(inc, 'bag', V.x, V.z, 0); hold(inc.bag, V, 'L');
    setAct(V, { k: 'run', sp: 1.25, fwd, rh: sp.side * dir });
    setAct(T, { k: 'follow', who: V, gap: 6, sp: 1.6 });
    inc.silent = true; // 搶之前不顯示提示
  },
  tick(inc, dt) {
    const { v: V, th: T } = inc, p = pl();
    if (inc.closing) return;
    if (!alive(V) || T.removed) { if (inc.st !== 'stalk') failNote(inc, '小偷跑掉了……'); wrap(inc, 2); return; }
    if (inc.st === 'stalk') {
      inc.x = V.x; inc.z = V.z;
      const dp = U.dist(V.x, V.z, p.x, p.z);
      if (((dp < 40 && !W.segHit(p.x, p.z, V.x, V.z)) || inc.t > 28) && T.ia.k === 'follow' && T.ia.gap > 1) { setAct(T, { k: 'follow', who: V, gap: 0.55, sp: 5.6 }); inc.st = 'rush'; }
      return;
    }
    if (inc.st === 'rush') {
      inc.x = V.x; inc.z = V.z;
      if (U.dist(T.x, T.z, V.x, V.z) < 0.95) { // 搶！
        inc.st = 'run'; inc.runT = 0; inc.silent = false; T.ifair = true;
        hold(inc.bag, T, 'R');
        const dx = V.x - T.x, dz = V.z - T.z, l = Math.hypot(dx, dz) || 1; V.kbx = dx / l * 2; V.kbz = dz / l * 2; V.hitT = 1;
        setAct(V, { k: 'stand', face: T, dur: 1.2, say: '啊！！我的包包！', then: { k: 'talk', face: T, dur: 3.2, say: '搶劫啊！！抓小偷！！', then: { k: 'call', face: T, dur: 7, say: '喂！110 嗎？我的包包被搶了！', done: () => { if (!inc.cop && !inc.closing) inc.cop = sendUnit(inc, 'police', inc.th); }, then: { k: 'stand', face: T } } } });
        setAct(T, { k: 'run', sp: 6.2, away: true });
        crowd(inc, 18, ['搶劫！', '抓小偷啊！', '有人搶包包！']);
        UI.sub('「搶劫啊！抓小偷！」——' + V.name + '的包包被搶了！（小地圖上的紅點，追上去按 [E] 撲倒他）', 5);
        inc.hint = null;
      }
      return;
    }
    if (inc.st === 'run') {
      inc.runT += dt; inc.x = T.x; inc.z = T.z;
      if (U.dist(T.x, T.z, p.x, p.z) > 105 || inc.runT > 95) { failNote(inc, '小偷跑掉了……' + V.name + '的包包追不回來了。', true); inc.st = 'lost'; setAct(V, { k: 'stand', face: T, say: '我的包包……' }); release(T); wrap(inc, 6); }
      return;
    }
    if (inc.st === 'caught' || inc.st === 'back') {
      inc.x = V.x; inc.z = V.z;
      // 包包在地上：走過去撿
      if (!inc.bag.userData.on && !p.veh && U.dist(inc.bag.position.x, inc.bag.position.z, p.x, p.z) < 1.4) { hold(inc.bag, p, 'L'); inc.st = 'back'; UI.sub('撿回被搶的包包了！拿去還給' + V.name + '（小地圖上的綠點，走過去按 [E]）。', 4); Sfx.pickup(); }
      // 小偷：警察沒來、你也走遠了，他就趁機溜走
      if (alive(T) && T.inc === inc && !(inc.cop && !inc.cop.removed)) { inc.lone = U.dist(T.x, T.z, p.x, p.z) > 28 ? (inc.lone || 0) + dt : 0; if (inc.lone > 12) { setAct(T, { k: 'run', sp: 5.2, away: true }); T.ifair = true; later(inc, 6, () => release(T)); inc.lone = -1e9; } }
      if (inc.st === 'back' && inc.bag.userData.on === p && (p.dead || p.veh)) { putDown(inc.bag, p.x + 0.5, p.z); inc.st = 'caught'; }
    }
  },
  interact(inc, p) {
    const { v: V, th: T } = inc; if (inc.closing) return null;
    if (inc.st === 'run' && alive(T)) { const d = U.dist(T.x, T.z, p.x, p.z); if (d < 2.1) return { d: d - 1, label: '撲倒搶匪', act: () => tackle(inc) }; }
    if (inc.st === 'back' && alive(V) && inc.bag.userData.on === p) return { d: U.dist(V.x, V.z, p.x, p.z), label: '把包包還給' + V.name, act: () => giveBack(inc) };
    return null;
  },
  hurt(inc, n, by, kind) {
    if (n !== inc.th || inc.st !== 'run') return;
    if (by === 'player' && (n.hits >= 2 || n.hp < 80 || kind === 'car' || n.state === 'down')) caught(inc, '搶匪：好啦好啦！還你！不要再打了！');
  },
  died(inc, n) { if (n === inc.th && inc.st === 'run') { putDown(inc.bag, n.x + 0.6, n.z); inc.st = 'caught'; failNote(inc, '搶匪被你打死了……'); } else if (n === inc.v) { failNote(inc, '……'); wrap(inc, 3); } },
  unit: {
    police(inc, v, crew) {
      const [c1, c2] = crew, T = inc.th, V = inc.v;
      if (alive(T) && T.inc === inc && inc.st !== 'run' && U.dist(T.x, T.z, v.x, v.z) < 60) arrest(c1, T, v, '搶劫現行犯，跟我們走！'); else setAct(c1, { k: 'board', v, door: v.unit.door, sp: 2.4 });
      if (alive(V) && V.inc === inc && U.dist(V.x, V.z, v.x, v.z) < 60) statement(c2, V, v, '小姐，被搶的是什麼東西？我幫你做筆錄。', 5); else setAct(c2, { k: 'board', v, door: v.unit.door, sp: 2.4 });
      if (inc.st === 'run') { v.unit.waitT = 4; }
    },
  },
};
function caught(inc, line) {
  const T = inc.th; if (inc.st !== 'run') return;
  inc.st = 'caught'; putDown(inc.bag, T.x + Math.sin(T.yaw) * 0.6, T.z + Math.cos(T.yaw) * 0.6);
  setAct(T, { k: 'hands', say: line.replace(/^搶匪：/, ''), sayT: 3 });
  UI.sub(line + '（包包掉在地上了，撿起來還給失主）', 4);
  if (!inc.cop) inc.cop = sendUnit(inc, 'police', T);
}
function tackle(inc) {
  const T = inc.th, p = pl(); if (inc.st !== 'run') return;
  T.kbx = (T.x - p.x) * 1.5; T.kbz = (T.z - p.z) * 1.5; Sfx.punch(1); G.shake = Math.max(G.shake, 0.3); p.atkKind = 'kick'; p.atkDur = 0.5; p.atkT = 0.5;
  caught(inc, '搶匪：哎唷！好啦好啦！我投降！');
  setAct(T, { k: 'lie', dur: 2.4, then: { k: 'hands', say: '不要打我……我把包包還你了……', sayT: 3 } });
  UI.sub('你一把撲倒了搶匪！包包掉在地上了，撿起來還給' + inc.v.name + '。', 4);
}
function giveBack(inc) {
  const V = inc.v, p = pl();
  UI.dialog({ name: V.name, lines: [V.name + '：我的包包！你幫我搶回來了！'], choices: [
    { text: '把包包還給她', fn: () => {
      hold(inc.bag, V, 'L'); inc.st = 'done';
      const r = U.randi(300, 600);
      setAct(V, { k: 'talk', face: p, dur: 3, say: '真的太謝謝你了！這一點心意請你收下！', then: { k: 'leave', from: inc.th, sp: 1.3, dur: 10 } });
      praise(inc, r, '見義勇為', '你追回了' + V.name + '被搶的包包');
      wrap(inc, 14);
    } },
    { text: '（趁她不注意，先把錢包裡的鈔票抽走再還）', fn: () => {
      hold(inc.bag, V, 'L'); inc.st = 'done'; const r = U.randi(500, 1200); p.money += r; Sfx.cash();
      if (Math.random() < 0.55) {
        UI.sub('你偷偷抽走了 $' + r + '……', 3);
        later(inc, 1.2, () => { if (!alive(V)) return; E.say(V, '等一下！我錢包裡的錢怎麼少了？！你……', 3.5); failNote(inc, V.name + '發現錢少了，要報警抓你！'); release(V, 'flee'); G.crime(1, V.x, V.z, { kind: 'steal', caller: V }); });
      } else { UI.sub('你偷偷抽走了 $' + r + '，她沒有發現。', 3); setAct(V, { k: 'talk', face: p, dur: 2.5, say: '謝謝你……真的謝謝你。', then: { k: 'leave', from: inc.th, sp: 1.3, dur: 10 } }); inc.result = 'ok'; I.stats.ok++; }
      wrap(inc, 14);
    } },
  ] });
}

/* ================= 有人昏倒：看症狀急救，或打 119 ================= */
const CAUSE = {
  sugar: { see: '滿頭冷汗、手一直發抖，迷迷糊糊地說：「糖……給我一點糖……」', fix: 'sweet' },
  heat: { see: '滿臉通紅、皮膚很燙，在大太陽底下曬了很久，一直喊熱、想吐。', fix: 'cool' },
  heart: { see: '抓著胸口、喘不太過氣，嘴唇有點發紫，叫{ta}也只能勉強回應。', fix: 'call' },
};
const FAINT = {
  start(inc, o) {
    const sp = o.spot, old = Math.random() < 0.6;
    const hot = G.clock >= 10 && G.clock <= 16 && G.rain < 0.2;
    inc.cause = U.pick(hot ? ['sugar', 'heat', 'heat', 'heart'] : ['sugar', 'sugar', 'heart']); inc.life = 100;
    const yaw = U.rand(TAU), V = person(inc, old ? 'abei' : U.pick(['office', 'student']), 'victim', { x: sp.x, z: sp.z, yaw, trait: 'friendly', look: old ? { old: true } : { female: true, old: false } });
    inc.v = V; inc.who = old ? '阿伯' : '小姐'; inc.ta = old ? '他' : '她'; V.name = '昏倒的' + inc.who;
    setAct(V, { k: 'lie' });
    // 旁邊有人蹲著叫他、有人不知所措
    const hx = sp.x + Math.cos(yaw) * 0.85, hz = sp.z - Math.sin(yaw) * 0.85;
    const H = person(inc, U.pick(['ayi', 'student', 'office']), 'helper', { x: hx, z: hz, trait: 'friendly' }); W.collide(H, 0.35);
    setAct(H, { k: 'crouch', face: V });
    inc.helper = H;
    if (Math.random() < 0.75) {
      const bx = sp.x + sp.nx * 1.9 + sp.dx * 1.2, bz = sp.z + sp.nz * 1.9 + sp.dz * 1.2;
      const B = person(inc, U.pick(['student', 'tourist', 'office', 'delivery']), 'by', { x: bx, z: bz, trait: 'nosy' }); W.collide(B, 0.35);
      setAct(B, { k: 'film', face: V }); inc.by = B;
    }
    inc.sayT = 1; inc.x = sp.x; inc.z = sp.z;
    inc.hint = '附近好像有人昏倒了，旁邊的人在喊救命！'; inc.near = '有人倒在路邊。走過去按 [E] 查看狀況。';
  },
  tick(inc, dt) {
    const V = inc.v, H = inc.helper; if (inc.closing) return;
    if (!alive(V)) { wrap(inc, 2); return; }
    if (inc.ok) return;
    const rate = inc.cause === 'heart' ? 0.95 : inc.cause === 'heat' ? 0.7 : 0.6;
    inc.life -= dt * rate * (inc.cop ? 0.3 : 1) * (G.busy && UI.D && near(inc, 8) ? 0 : 1);
    inc.sayT -= dt;
    if (inc.sayT <= 0) { inc.sayT = U.rand(3, 4.5);
      if (alive(H) && H.inc === inc && Math.random() < 0.6) E.say(H, U.pick([inc.who + '！' + inc.who + '！你聽得到嗎？', '有沒有人可以幫忙？', '他剛剛走一走就突然倒下去了！', '怎麼辦……要不要叫救護車？']), 2.8);
      else if (inc.by && alive(inc.by) && inc.by.inc === inc) E.say(inc.by, U.pick(['我不敢亂動' + inc.ta + '……', '要不要叫救護車啊？', '好可怕……', inc.ta + '是不是中暑了？']), 2.6);
      else if (Math.random() < 0.4) E.say(V, U.pick(['嗯……', '……', '好……不舒服……']), 2);
    }
    if (inc.life <= 0 && !inc.cop) { // 拖太久，旁邊的人終於自己打了 119
      inc.late = true; if (alive(H) && H.inc === inc) setAct(H, { k: 'call', face: V, dur: 6, say: '喂，119 嗎？這裡有人昏倒了！', then: { k: 'crouch', face: V } });
      inc.cop = sendUnit(inc, 'amb'); failNote(inc, '沒人及時幫忙，等了很久旁邊的人才打 119。');
    }
  },
  interact(inc, p) {
    const V = inc.v; if (inc.closing || inc.ok || inc.ambHere || !alive(V) || !V.ilie) return null;
    return { d: U.dist(V.x, V.z, p.x, p.z), label: '查看' + V.name, act: () => faintDialog(inc) };
  },
  hurt(inc, n, by) { if (n === inc.v && by === 'player') botch(inc, n); },
  died(inc, n) { failNote(inc, '……'); wrap(inc, 3); },
  unit: {
    amb(inc, v, crew) {
      const V = inc.v, [m1, m2] = crew; inc.ambHere = true;
      if (!alive(V) || V.inc !== inc) { for (const n of crew) setAct(n, { k: 'board', v, door: 'B' }); wrap(inc, 8); return; }
      const side = (k) => ({ x: V.x + Math.cos(V.yaw) * 0.8 * k, z: V.z - Math.sin(V.yaw) * 0.8 * k });
      const s1 = side(1), s2 = side(-1);
      if (inc.helper && alive(inc.helper) && inc.helper.inc === inc) setAct(inc.helper, { k: 'leave', from: V, dur: 3, sp: 1.2, then: null });
      // 兩個救護員都蹲到旁邊檢查一陣子之後，才把人扶起來
      let n0 = 0; const ready = () => { if (++n0 === 2) later(inc, 5, lift); };
      setAct(m1, { k: 'goto', x: s1.x, z: s1.z, r: 0.45, sp: 3.6, max: 18, say: '讓一下！救護車來了！', then: { k: 'crouch', face: V, say: inc.who + '，我們是救護人員，聽得到嗎？' }, done: ready });
      setAct(m2, { k: 'goto', x: s2.x, z: s2.z, r: 0.45, sp: 3.6, max: 18, then: { k: 'crouch', face: V }, done: ready });
      const lift = () => { // 扶起來、慢慢走上救護車
        if (!alive(V) || V.inc !== inc) return;
        V.ilie = false; V.state = 'inc'; inc.ok = true;
        setAct(V, { k: 'crouch', face: m1, dur: 1.5, say: '……', then: { k: 'board', v, door: 'B', sp: 1.0 } });
        setAct(m1, { k: 'follow', who: V, gap: 0.8, sp: 1, then: { k: 'board', v, door: 'B' } }); setAct(m2, { k: 'follow', who: V, gap: 1.1, sp: 1, then: { k: 'board', v, door: 'B' } });
        if (inc.copByP && !inc.late) praise(inc, inc.cause === 'heart' ? U.randi(250, 400) : U.randi(80, 160), '熱心救人', inc.cause === 'heart' ? '還好你及時叫了救護車，家屬事後塞了紅包給你' : '你叫來的救護車把' + inc.who + '送醫了');
        wrap(inc, 16);
      };
    },
  },
};
function faintDialog(inc) {
  const V = inc.v, C = CAUSE[inc.cause], w = inc.who;
  UI.dialog({ name: V.name, lines: ['（' + w + '躺在地上，' + C.see.replace('{ta}', inc.ta) + '）'], choices: [
    { text: '打 119 叫救護車', fn: () => { if (inc.cop) { UI.sub('救護車已經在路上了。', 2); return; } inc.copByP = true; inc.cop = sendUnit(inc, 'amb'); UI.sub(inc.cop ? '你打了 119。救護車大約半分鐘到，先陪在旁邊。' : '電話一直佔線……', 3.5); if (alive(inc.helper)) E.say(inc.helper, '太好了，有人叫救護車了！', 2.4); } },
    { text: '給' + w + '吃點甜的（糖果、含糖飲料）', fn: () => aid(inc, 'sweet') },
    { text: '扶到陰涼的地方、給' + w + '喝水、搧風', fn: () => aid(inc, 'cool') },
    { text: '先不要動，離開' },
  ] });
}
function aid(inc, how) {
  const V = inc.v, C = CAUSE[inc.cause], w = inc.who, p = pl();
  if (C.fix === how) { // 對症下藥：慢慢醒過來
    inc.ok = true;
    UI.sub(how === 'sweet' ? '你把含糖飲料遞給' + w + '，' + w + '慢慢喝了幾口……' : '你把' + w + '扶到騎樓陰涼處，給' + inc.ta + '喝水、搧風……', 3.5);
    later(inc, 2.5, () => { if (!alive(V)) return; V.ilie = false; V.state = 'inc'; setAct(V, { k: 'crouch', face: p, dur: 4, say: '……我、我怎麼了？' }); });
    later(inc, 6.8, () => {
      if (!alive(V)) return;
      setAct(V, { k: 'talk', face: p, dur: 3.2, say: w === '阿伯' ? '少年仔，多謝你喔！這給你買點東西吃。' : '真的很謝謝你……這給你，請你喝杯飲料。', then: { k: 'leave', from: p, sp: 0.9, dur: 10 } });
      if (alive(inc.helper)) setAct(inc.helper, { k: 'talk', face: p, dur: 2.5, say: '哇，你好厲害喔！', then: { k: 'leave', from: V, dur: 6 } });
      praise(inc, U.randi(150, 300), '熱心救人', '你救醒了昏倒的' + w);
      wrap(inc, 12);
    });
    return;
  }
  inc.life -= 22;
  const msg = inc.cause === 'heart' ? (how === 'sweet' ? inc.ta + '吞不下去，還是喘不過氣，好像更嚴重了……（這不是低血糖！）' : '一移動' + inc.ta + '就痛得更厲害，呼吸更急了……（這種情況不要亂動' + inc.ta + '！）')
    : how === 'sweet' ? '喝了一點，但' + w + '還是很燙、一直說熱……' : '喝了水好一點了，但' + w + '還是一直發抖冒冷汗……';
  UI.dialog({ name: V.name, lines: [msg], onEnd: () => { if (inc.life <= 0 && !inc.cop) inc.life = 1; } });
}

/* ================= 醉漢鬧事：纏著攤販或路人 ================= */
const DRUNK_L = ['老闆！再……再來一手台啤！嗝——', '你、你瞧不起我是不是？', '我跟你講……我以前……也是當過老闆的！', '收什麼錢啦！我是你大哥欸！', '今天沒喝夠……誰都不准走！', '笑什麼笑？你也想喝喔？', '嗝……我沒醉……我還可以……', '你給我站住！我話還沒講完！'];
const VEND_L = ['先生，你喝醉了，先回家休息好不好？', '拜託你不要在這邊鬧，我還要做生意。', '再這樣我要叫警察了喔！', '你不要再拉我了啦！'];
const PASS_L = ['先生你不要靠我那麼近……', '我不認識你，請你走開。', '你喝醉了啦，不要跟著我！', '救命……有沒有人……'];
const DRUNK = {
  start(inc, o) {
    const p = pl(); let stallPt = null, vend = null;
    if (o.stall) { // 攤子：店家站在攤子後面
      const st = o.stall; stallPt = { x: st.x, z: st.z };
      for (let k = 0; k < 16 && !vend; k++) { const a = k / 16 * TAU, dx = Math.sin(a), dz = Math.cos(a); if (!W.hitsSolid(st.x + dx * 1.45, st.z + dz * 1.45, 0.25)) continue; const vx = st.x + dx * 3.2, vz = st.z + dz * 3.2; if (okSpot(vx, vz, 0.35)) vend = { x: vx, z: vz }; else { const sx = st.x + dx * 1.4 + dz * 1.5, sz = st.z + dz * 1.4 - dx * 1.5; if (okSpot(sx, sz, 0.35)) vend = { x: sx, z: sz }; } }
    }
    const sp = o.spot || { x: stallPt.x, z: stallPt.z, dx: 1, dz: 0 };
    const tgtPt = vend || { x: sp.x + sp.dx * 1.3, z: sp.z + sp.dz * 1.3 }, dpt = stallPt ? { x: stallPt.x + (stallPt.x - tgtPt.x) * 0.15, z: stallPt.z + (stallPt.z - tgtPt.z) * 0.15 } : { x: sp.x - sp.dx * 0.4, z: sp.z - sp.dz * 0.4 };
    const vt = person(inc, vend ? U.pick(['ayi', 'abei']) : U.pick(['student', 'office']), 'target', { x: tgtPt.x, z: tgtPt.z, yaw: Math.atan2(dpt.x - tgtPt.x, dpt.z - tgtPt.z), trait: 'timid', look: vend ? { old: false, top: 'apron', inner: U.pick([0xfff3d6, 0xe84393, 0x2e7d5a]), carry: null, bag: null } : { female: true, old: false } });
    vt.name = vend ? (o.stall.name || '攤販') + '老闆' : U.pick(['路過的小姐', '女學生', '上班族小姐']);
    const D = person(inc, U.pick(['office', 'tough', 'abei']), 'drunk', { x: dpt.x, z: dpt.z, yaw: Math.atan2(tgtPt.x - dpt.x, tgtPt.z - dpt.z), trait: 'grumpy', look: { old: false, female: false, glasses: null, carry: null, bag: null } });
    D.name = '醉漢'; W.collide(D, 0.35);
    inc.d = D; inc.vt = vt; inc.vend = !!vend; inc.rage = U.rand(5, 20); inc.sayT = 0.5; inc.x = (D.x + vt.x) / 2; inc.z = (D.z + vt.z) / 2;
    inc.bottle = addProp(inc, 'bottle', D.x, D.z, 0); hold(inc.bottle, D, 'R');
    setAct(D, { k: 'stagger', anchor: { x: dpt.x, z: dpt.z }, face: vt });
    setAct(vt, { k: 'stand', face: D });
    inc.hint = '附近有個醉漢在大吼大叫……'; inc.near = '有個醉漢在' + (vend ? '找攤販麻煩' : '纏著路人') + '。走過去按 [E] 處理。';
  },
  tick(inc, dt) {
    const { d: D, vt } = inc, p = pl(); if (inc.closing) return;
    if (!alive(D) || !alive(vt)) { wrap(inc, 3); return; }
    if (inc.calm) return;
    const talking = G.busy && UI.D && near(inc, 9);
    if (!talking && !inc.vsP) inc.rage += dt * (inc.cop ? 0.5 : 1.3);
    inc.sayT -= dt;
    if (inc.sayT <= 0 && !talking) {
      inc.sayT = U.rand(2.8, 4); inc.turn ^= 1;
      if (inc.turn) E.say(D, U.pick(DRUNK_L), inc.sayT - 0.2); else E.say(vt, U.pick(inc.vend ? VEND_L : PASS_L), inc.sayT - 0.2);
      if (!inc.vend && !inc.turn && vt.ia.k === 'stand') { // 路人往後退、醉漢跟上去
        const dx = vt.x - D.x, dz = vt.z - D.z, l = Math.hypot(dx, dz) || 1, tx = vt.x + dx / l * 1.6, tz = vt.z + dz / l * 1.6;
        if (okSpot(tx, tz, 0.35)) { setAct(vt, { k: 'goto', x: tx, z: tz, r: 0.3, sp: 1.2, then: { k: 'stand', face: D } }); if (D.ia.k === 'stagger') D.ia.anchor = { x: vt.x - dx / l * 0.2, z: vt.z - dz / l * 0.2 }; }
      }
    }
    if (inc.rage > 55 && !inc.smashed && D.ia.k === 'stagger') { // 把酒瓶摔在地上
      inc.smashed = true; D.atkKind = 'cross'; D.atkDur = 0.6; D.atkT = 0.6; E.say(D, '（把酒瓶往地上一摔）看什麼看！', 2.8);
      later(inc, 0.32, () => { if (!alive(D)) return; const bx = D.x + Math.sin(D.yaw) * 0.8, bz = D.z + Math.cos(D.yaw) * 0.8; dropProp(inc.bottle); inc.bottle.userData.on = null; addProp(inc, 'shards', bx, bz, U.rand(TAU)); FX.part(bx, 0.1, bz, 'spark', 8, 2.5); Sfx.crash(Sfx.vol(bx, bz) * 0.5);
        if (alive(vt)) setAct(vt, { k: 'crouch', face: D, dur: 2.2, say: '啊！！', then: { k: 'stand', face: D } }); crowd(inc, 14, ['哇，醉漢在摔酒瓶！', '好可怕……', '快去叫警察啦！']); });
    }
    if (inc.rage > 68 && !inc.called && inc.vend) { inc.called = true; setAct(vt, { k: 'call', face: D, dur: 6, say: '喂，110 嗎？這裡有個醉漢在鬧事！', done: () => { if (!inc.cop && !inc.closing) inc.cop = sendUnit(inc, 'police'); }, then: { k: 'stand', face: D } }); }
    if (inc.rage >= 100 && !inc.hit && !inc.vsP) { // 動手打人
      inc.hit = true; D.ifair = true; setAct(D, { k: 'brawl', with: vt, slow: 1.4, say: '你給我過來！' });
      if (!inc.cop) later(inc, 5, () => { if (!inc.cop && !inc.closing) inc.cop = sendUnit(inc, 'police'); });
      if (near(inc, 45)) UI.sub('醉漢動手打人了！', 3);
    }
  },
  struck(inc, o, src) {
    if (o === inc.vt && o.hp <= 55 && !o.ilie) { // 被醉漢打倒
      setAct(o, { k: 'lie', dur: 20, then: { k: 'crouch', face: src, dur: 3, then: { k: 'stand', face: src } } });
      if (alive(src)) setAct(src, { k: 'stagger', anchor: { x: src.x, z: src.z }, face: o, say: '哼……誰叫你……瞧不起我……' });
      failNote(inc, '沒人管，醉漢把' + o.name + '打傷了。');
    }
  },
  interact(inc, p) {
    const D = inc.d; if (inc.closing || inc.calm || inc.vsP || !alive(D)) return null;
    return { d: U.dist(D.x, D.z, p.x, p.z), label: '處理醉漢', act: () => drunkDialog(inc) };
  },
  hurt(inc, n, by, kind) {
    if (n !== inc.d || by !== 'player') return;
    if (n.hits >= 3 || n.hp < 55 || n.state === 'down') {
      inc.calm = true; inc.vsP = null; n.ifair = false;
      setAct(n, { k: 'hands', dur: 2.4, say: '好啦好啦……我走……我走就是了……', then: { k: 'leave', from: inc.vt, sp: 0.9, sway: true, dur: 12 } });
      if (alive(inc.vt) && !inc.vt.ilie) setAct(inc.vt, { k: 'talk', face: pl(), dur: 2.6, say: '謝謝你！還好有你！' });
      later(inc, 1, () => praise(inc, U.randi(60, 150), '趕走醉漢', '你把鬧事的醉漢趕走了'));
      wrap(inc, 14);
    }
  },
  died(inc) { failNote(inc, '……'); wrap(inc, 3); },
  unit: {
    police(inc, v, crew) {
      const [c1, c2] = crew, D = inc.d, vt = inc.vt;
      if (alive(D) && D.inc === inc && !inc.calm) { D.ifair = false; arrest(c1, D, v, '先生，你喝醉了，跟我們回去醒醒酒。'); }
      else setAct(c1, { k: 'board', v, door: v.unit.door, sp: 2.4 });
      if (alive(vt) && vt.inc === inc) { if (vt.ilie) { vt.ilie = false; vt.state = 'inc'; } statement(c2, vt, v, '有沒有受傷？他剛剛做了什麼？', 5); } else setAct(c2, { k: 'board', v, door: v.unit.door, sp: 2.4 });
      inc.calm = true;
      if (inc.copByP && !inc.hit) praise(inc, U.randi(40, 100), '處理得當', '你叫來的警察把醉漢帶走了'); else failNote(inc, '最後是警察來把醉漢帶走的。');
      wrap(inc, 14);
    },
    taxi(inc, v) {
      const D = inc.d; if (!alive(D) || D.inc !== inc) { v.unit.waitT = 1; wrap(inc, 4); return; }
      setAct(D, { k: 'board', v, door: v.unit.door, sp: 0.8, say: '計、計程車……來了喔……' });
      v.unit.crew.push(D); v.unit.waitT = 2; wrap(inc, 16);                         // 等醉漢坐上車才開走
    },
  },
};
function drunkDialog(inc) {
  const D = inc.d, vt = inc.vt, p = pl();
  UI.dialog({ name: '醉漢', lines: ['醉漢：' + U.pick(['你誰啊……嗝……你也要來管我喔？', '我、我沒醉！我還可以再喝……', '你評評理！他……他瞧不起我！'])], choices: [
    { text: '「大哥，你喝多了，我幫你叫台計程車回家。」（$150）', fn: () => {
      if (p.money < 150) { UI.dialog({ name: '醉漢', lines: ['（你身上的錢不夠付車資。）'] }); return; }
      if (inc.rage > 85 && Math.random() < 0.5) { inc.rage += 10; UI.dialog({ name: '醉漢', lines: ['醉漢：我不要回家！誰都不准趕我走！'] }); return; }
      p.money -= 150; Sfx.cash(); inc.calm = true; D.ifair = false;
      setAct(D, { k: 'stagger', anchor: { x: D.x, z: D.z }, face: p, say: '計、計程車喔……好啦……你這個人……不錯……' });
      if (alive(vt)) setAct(vt, { k: 'talk', face: p, dur: 2.6, say: '謝謝你！我終於可以好好做生意了。' });
      inc.cop = sendUnit(inc, 'taxi', D); if (!inc.cop) { setAct(D, { k: 'leave', from: vt, sp: 0.8, sway: true, dur: 12 }); wrap(inc, 14); }
      UI.sub('你幫醉漢叫了計程車。', 2.5);
      praise(inc, inc.vend ? U.randi(60, 120) : 0, '排解成功', '你幫醉漢叫車送他回家' + (inc.vend ? '，老闆請你吃了一份' : ''));
      if (inc.vend) p.food = Math.min(100, (p.food || 0) + 25);
    } },
    { text: '好言相勸：「大哥，人家要做生意，我們先走吧。」', fn: () => {
      if (Math.random() < 0.62 - inc.rage / 220) {
        inc.calm = true; D.ifair = false;
        setAct(D, { k: 'leave', from: vt, sp: 0.85, sway: true, dur: 12, say: '好啦好啦……給你面子……嗝……' });
        praise(inc, U.randi(50, 120), '排解成功', '你勸走了鬧事的醉漢'); wrap(inc, 14);
      } else {
        inc.rage += 20; UI.dialog({ name: '醉漢', lines: ['醉漢：你誰啊你！管我！'] });
        if (inc.rage > 72) { inc.vsP = true; D.ifair = true; setAct(D, { k: 'brawl', with: p, slow: 1.5, say: '你很囂張喔！' }); UI.sub('醉漢衝著你來了！（還手不算犯罪）', 3); }
      }
    } },
    { text: '「來，我陪你坐一下，聽你說說。」（請他一瓶 $60）', fn: () => {
      if (p.money < 60) { UI.dialog({ name: '醉漢', lines: ['（你身上的錢不夠。）'] }); return; }
      p.money -= 60; Sfx.cash(); inc.calm = true; D.ifair = false;
      UI.dialog({ name: '醉漢', lines: ['醉漢：……我今天……被公司裁員了……二十年欸……', '醉漢：回家要怎麼跟老婆講……（他說著說著，就趴在地上睡著了。）'], onEnd: () => {
        setAct(D, { k: 'lie', say: '呼……呼……' }); D.hold = true; inc.sleep = true;
        if (alive(vt)) setAct(vt, { k: 'talk', face: p, dur: 2.8, say: inc.vend ? '謝謝你！我等一下打電話叫他家人來載。' : '謝謝你……' });
        praise(inc, U.randi(80, 160), '排解成功', '你陪醉漢聊到他睡著了'); wrap(inc, 10);
      } });
    } },
    { text: '打 110 叫警察來把他帶走', fn: () => callCops(inc) },
    { text: '（不說了，直接把他架走）', fn: () => { inc.vsP = true; D.ifair = true; setAct(D, { k: 'brawl', with: p, slow: 1.4, say: '你敢碰我？！' }); UI.sub('醉漢跟你打起來了！（還手不算犯罪，把他打到認輸）', 3); } },
    { text: '不管了，離開' },
  ] });
}

const KIND = { quarrel: QUARREL, crash: CRASHK, snatch: SNATCH, faint: FAINT, drunk: DRUNK };
I.KIND = KIND;
const LABEL = { quarrel: '路人吵架', crash: '擦撞車禍', snatch: '搶包包', faint: '有人昏倒', drunk: '醉漢鬧事' };
I.LABEL = LABEL;

/* ================= 開始一件事 =================
   o: { at:{x,z} 在這附近, min, max 距離, any: 不管玩家看不看得到 }；回傳事件，找不到地點回傳 null */
I.start = function (kind, o) {
  o = Object.assign({ min: 38, max: 78 }, o || {});
  const inc = { id: ++incN, kind, t: 0, npcs: [], props: [], cars: [], units: [], q: [], x: 0, z: 0 };
  if (kind === 'crash') { // 車道上要有兩台車的空間（路邊停的車不算擋到）
    let edge = null;
    for (let t = 0; t < 12 && !edge; t++) {
      const sp = findSpot(Object.assign({}, o, { filter: e => e.c <= 7 && e.len > 26, len: 26 })); if (!sp) break;
      const fwd = allowed(sp.e, true) && (Math.random() < 0.5 || !allowed(sp.e, false)), dir = fwd ? 1 : -1, s0 = U.clamp(sp.s, fwd ? 13 : 6, sp.e.len - (fwd ? 6 : 13)), off = laneOff(sp.e);
      const pts = [0, -2.3, -4.6, -6.9].map(k => W.edgePt(sp.e, s0 + k * dir, off * dir));
      if (G.vehicles.some(v => (!v.ai || v.g.visible || v.ai.police) && pts.some(q => U.dist(v.x, v.z, q.x, q.z) < 2.6))) continue;
      const q = W.edgePt(sp.e, s0, 0); edge = { e: sp.e, s: s0, fwd, x: q.x, z: q.z };
    }
    if (!edge) return null;
    o.edge = edge;
  } else if (kind === 'drunk') {
    const p = pl(), c = o.at || p, open = s => E.isOpen(s.id);
    const st = W.shops.filter(s => s.stall && open(s) && U.dist(s.x, s.z, c.x, c.z) > o.min * 0.8 && U.dist(s.x, s.z, c.x, c.z) < o.max + 30 && (o.any || !seen(s.x, s.z)) && !I.list.some(m => U.dist(m.x, m.z, s.x, s.z) < 45));
    if (st.length && Math.random() < 0.8) o.stall = U.pick(st);
    else { o.spot = findSpot(Object.assign({ offRoad: true }, o, { clear: 1.4 })); if (!o.spot) return null; }
  } else { o.spot = findSpot(Object.assign({ offRoad: true }, o)); if (!o.spot) return null; }
  if (o.spot) { inc.x = o.spot.x; inc.z = o.spot.z; }
  try { KIND[kind].start(inc, o); }
  catch (e) { console.warn('incident', kind, e); inc.closed = true; for (const n of inc.npcs) if (!n.removed) E.removeNPC(n); for (const v of inc.cars) E.removeVeh(v); for (const m of inc.props) dropProp(m); return null; }
  I.list.push(inc); I.last = kind;
  if (!inc.silent && inc.hint && near(inc, 120)) UI.sub(inc.hint + '（小地圖上的橘色「!」）', 4.5);
  return inc;
};
/* 全部取消（測試、讀檔用） */
I.clear = function () {
  for (const inc of I.list.slice()) {
    inc.closed = true;
    for (const n of inc.npcs) if (!n.removed && n.inc === inc) E.removeNPC(n);
    for (const v of inc.cars) if (!v.removed && G.player.veh !== v) E.removeVeh(v);
    for (const m of inc.props) dropProp(m);
  }
  for (const v of I.units.slice()) if (!v.removed && G.player.veh !== v) E.removeVeh(v);
  for (const n of I.vests) if (n.vest) dropProp(n.vest);
  I.list.length = 0; I.units.length = 0; I.hits.length = 0; I.vests.length = 0;
};
function pickKind() {
  const h = G.clock, night = h >= 19 || h < 3, w = { quarrel: 1.2, crash: 1, snatch: 1, faint: night ? 0.6 : 1, drunk: night ? 1.6 : 0.45 };
  if (I.last) w[I.last] *= 0.2;
  let s = 0; for (const k in w) s += w[k]; let r = Math.random() * s;
  for (const k in w) { r -= w[k]; if (r <= 0) return k; }
  return 'quarrel';
}

/* ================= 每格更新（missions.js 的 MS.update 呼叫） ================= */
I.update = function (dt) {
  const p = pl();
  I.sirenD = 1e9;
  for (let i = I.hits.length - 1; i >= 0; i--) if (G.t >= I.hits[i].t) { const h = I.hits[i]; I.hits.splice(i, 1); impact(h); }
  for (const inc of I.list.slice()) {
    inc.t += dt;
    for (let i = inc.q.length - 1; i >= 0; i--) if (inc.t >= inc.q[i].t) { const f = inc.q[i].fn; inc.q.splice(i, 1); f(); }
    if (inc.closed) continue;
    KIND[inc.kind].tick(inc, dt);
    // 走近的提示
    if (!inc.told && !inc.silent && !inc.closing && inc.near && near(inc, 32)) { inc.told = true; UI.sub(inc.near, 4); }
    for (const m of inc.props) syncHeld(m);
    // 玩家跑太遠，或是已經收尾：結束
    const far = U.dist(p.x, p.z, inc.x, inc.z) > 170; inc.farT = far ? (inc.farT || 0) + dt : 0;
    const unitsBusy = inc.units.some(v => !v.removed && v.unit && v.unit.st !== 'gone');
    if (inc.farT > 15 || (inc.closing && inc.t >= inc.endT && (!unitsBusy || inc.t > inc.endT + 60))) {
      if (inc.sleep && alive(inc.d) && inc.d.inc === inc && !inc.d.h.g.visible && U.dist(p.x, p.z, inc.d.x, inc.d.z) > 60) E.removeNPC(inc.d); // 睡著的醉漢：你走遠就不見了
      if (!inc.sleep || inc.farT > 15 || (inc.d && inc.d.removed)) close(inc);
    }
  }
  for (const v of I.units.slice()) unitTick(v, dt);
  for (let i = I.vests.length - 1; i >= 0; i--) { const n = I.vests[i]; syncVest(n); if (!n.vest) I.vests.splice(i, 1); }
  if (I.sirenD < 140) Sfx.siren(true, 0.8 / (1 + I.sirenD / 45));
  // 隨機發生新的事件
  if (I.off || !G.started || p.dead || p.wanted > 0 || (G.missions && G.missions.active) || p.room || p.roof || p.skip || G.busy) return;
  const live = I.list.filter(m => !m.closing).length;
  if (live >= (p.veh ? 1 : I.MAX)) return;
  I.nextT -= dt; if (I.nextT > 0) return;
  const inc = I.start(pickKind());
  I.nextT = (inc ? U.rand(110, 190) : 12) * (E.isNight && E.isNight() ? 5 : 1); // 晚上街上沒什麼人：事件也少
};
/* [E] 處理事件（main.js 的 nearestInteract 呼叫） */
I.interact = function () {
  const p = pl(); let best = null, bd = 2.6;
  for (const inc of I.list) { if (inc.closed) continue; const it = KIND[inc.kind].interact(inc, p); if (it && it.d < bd) { bd = it.d; best = it; } }
  return best;
};
/* 小地圖上的提示點 */
I.blips = function () {
  const out = [], fl = Math.floor(performance.now() / 280) % 2;
  for (const inc of I.list) {
    if (inc.closed || inc.closing || inc.silent) continue;
    if (inc.kind === 'snatch') {
      if (inc.st === 'run' && alive(inc.th)) out.push({ x: inc.th.x, z: inc.th.z, color: fl ? '#ff3b3b' : '#ffb0b0', r: 5.5, edge: true, pulse: true, ch: '!' });
      else if (inc.st === 'back' && alive(inc.v)) out.push({ x: inc.v.x, z: inc.v.z, color: '#4dff88', r: 6, edge: true, pulse: true });
      else if (inc.st === 'caught') out.push({ x: inc.bag.position.x, z: inc.bag.position.z, color: '#4dff88', r: 4.5, edge: true, pulse: true });
      continue;
    }
    if (inc.kind === 'faint' && inc.ok) continue;
    out.push({ x: inc.x, z: inc.z, color: '#ffa31a', r: 6, edge: true, pulse: true, ch: '!' });
  }
  return out;
};
})();
