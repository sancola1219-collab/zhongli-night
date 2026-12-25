'use strict';
/* 怪物優先（G.prey）：附近有殭屍、大型怪物的時候，玩家手上和車上的每一種武器都先瞄準怪物。
   - 開槍、火箭、榴彈：準心附近有看得到的怪物，子彈就飛向牠（準心已經壓在怪物身上時照玩家瞄的地方打，爆頭一樣有效）。
     擋在中間的路人不會被打到。火箭會稍微轉彎追過去，榴彈自動算好拋物線。按著瞄準或開槍時，鏡頭慢慢轉過去。
   - 拳頭、球棒、刀：揮出去的時候轉向最近的怪物，先打怪物再打人。
   - 戰車砲塔、快艇機槍、直升機火箭：對準準心附近的怪物；直升機、快艇的導彈先鎖定怪物，沒有怪物才鎖別的。
   裝成樓梯的怪物在現出原形之前不會被標出來。準心離怪物很遠時，想打別的東西還是打得到。 */
(function () {
const W = G.world, E = G.ent, V3 = THREE.Vector3, hyp = Math.hypot;
const PR = G.prey = { on: true, t: null, shot: null, stats: { gun: 0, melee: 0, proj: 0, thru: 0 } };
const P = () => G.player, list = () => (G.undead && G.undead.list) || [], herd = () => (G.horde && G.horde.list) || [], any = () => list().length > 0 || herd().length > 0, touch = () => !!(G.touch && G.touch.on);
const ok = PR.ok = n => !!n && !n.removed && n.hp > 0 && !!n.und && !n.und.hide && n.und.st !== 'play' && n.und.st !== 'mimic' && !n.indoor;
const _o = new V3(), _d = new V3(), _q = new V3(), _b = new V3(), _s = new V3();
/* 瞄怪物的哪裡：胸口；大型的（巨怪、戰馬）挑離準心最近的那一塊，不會一直瞄到天上 */
const BIGP = ['spine1', 'head', 'pelvis', 'spine'];
PR.pt = function (n, out, o, d) {
  const r = n.und.rig; if (!r || !r.pt) return out.set(n.x, n.y + 1.1, n.z);
  r.pt('spine1', out); if (!n.und.big && !n.und.beast) return out; if (!o) return out;
  let ba = 9; _b.copy(out);
  for (const k of BIGP) { r.pt(k, _q); const ex = _q.x - o.x, ey = _q.y - o.y, ez = _q.z - o.z, l = hyp(ex, ey, ez) || 1, a = Math.acos(U.clamp((ex * d.x + ey * d.y + ez * d.z) / l, -1, 1)) + (k === 'spine1' ? -0.03 : 0); if (a < ba && _q.y > n.y + 0.3) { ba = a; _b.copy(_q); } }
  return out.copy(_b);
};
const clear = (x, y, z, q, sl) => { const ex = q.x - x, ey = q.y - y, ez = q.z - z, l = hyp(ex, ey, ez); return l < 1 || W.rayHit(x, y, z, ex / l, ey / l, ez / l, l, true) > l - (sl || 1.2); };
/* 離準心多遠以內算「準心附近」（弧度）：越近的怪物佔畫面越大，放寬；手機用手指瞄，再放寬 */
const cone = d => (touch() ? 0.46 : 0.27) + (d < 14 ? 0.42 * (1 - d / 14) : 0);
/* 挑一隻：o＝從哪裡看（鏡頭），d＝準心方向，eye＝從哪裡打出去（人、砲塔）；離準心最近的優先，近的、正要撲過來的加分 */
PR.pick = function (o, d, R, eye, mul) {
  if (!PR.on || !any()) return null; const L = list(), p = P(), C = [];
  for (const n of L) {
    if (!ok(n)) continue; const ex = n.x - p.x, ez = n.z - p.z, h = hyp(ex, ez); if (h > R) continue;
    PR.pt(n, _q, o, d); const vx = _q.x - o.x, vy = _q.y - o.y, vz = _q.z - o.z, l = hyp(vx, vy, vz) || 1, a = Math.acos(U.clamp((vx * d.x + vy * d.y + vz * d.z) / l, -1, 1)); if (a > cone(h) * (mul || 1)) continue;
    C.push({ n, a, d: h, s: a + h / R * 0.3 - (n.und.tgt === 'player' ? 0.05 : 0) - (n === PR.t ? 0.06 : 0), q: _q.clone() });
  }
  for (const g of herd()) { // 遠處那一大群（horde.js）：挑到了才換成完整的一隻
    if (g.hp <= 0 || g.st === 2) continue; const ex = g.x - p.x, ez = g.z - p.z, h = hyp(ex, ez); if (h > R) continue; const vx = g.x - o.x, vy = g.y + (g.cr ? 0.35 : 1.2 * g.b.scale) - o.y, vz = g.z - o.z, l = hyp(vx, vy, vz) || 1, k = (vx * d.x + vy * d.y + vz * d.z) / l; if (k < 0.6) continue; const a = Math.acos(Math.min(1, k)); if (a > cone(h) * (mul || 1)) continue;
    C.push({ g, a, d: h, s: a + h / R * 0.3, q: new V3(g.x, g.y + (g.cr ? 0.35 : 1.2 * g.b.scale), g.z) });
  }
  C.sort((a, b) => a.s - b.s); for (let i = 0; i < Math.min(6, C.length); i++) { const c = C[i], e = eye || p; if (clear(o.x, o.y, o.z, c.q) && clear(e.x, e.y + (eye ? 0 : 1.45), e.z, c.q)) { if (c.g) { c.n = G.horde._.must(c.g); if (!c.n) continue; PR.pt(c.n, c.q, o, d); } return c; } } return null;
};
/* 開槍的那一刻：把方向 d 改成對準怪物。回傳 {n}；沒有怪物就不動，回傳 null */
PR.aim = function (o, d, R, minT, ign, eye, mul) {
  PR.shot = null; if (!PR.on || !any()) return null;
  const h = PR.ray(o, d.x, d.y, d.z, R, minT || 0, ign || null, true); if (h.npc && ok(h.npc)) { PR.t = h.npc; PR.hot = G.t + 1.2; return (PR.shot = { n: h.npc, direct: true }); }
  const c = PR.pick(o, d, Math.min(R, 260), eye, mul); if (!c) return null;
  d.copy(c.q).sub(o).normalize(); PR.t = c.n; PR.hot = G.t + 1.2; PR.stats.gun++; return (PR.shot = c);
};
/* 射線：瞄著怪物的時候，路人擋在中間不會被打到 */
PR.ray = function (o, dx, dy, dz, R, minT, ign, lk) {
  if (!lk) return E.fireRay(o.x, o.y, o.z, dx, dy, dz, R, minT, ign); E.rayUnd = true; try { return E.fireRay(o.x, o.y, o.z, dx, dy, dz, R, minT, ign); } finally { E.rayUnd = false; }
};
/* 近戰：前面（或貼在身邊）最近的怪物。回傳 {n, yaw} */
const radOf = PR.rad = n => n.und && (n.und.big || n.und.beast) ? Math.max(0, (n.und.rad || 0.4) - 0.35) : 0;
/* y＝自己的高度：天上的怪物照真正的距離算（不會因為牠剛好在頭頂上就去打牠） */
PR.near = function (x, z, R, yaw, half, y) {
  if (!PR.on) return null; let best = null, bs = 1e9;
  for (const n of list()) { if (!ok(n)) continue; const dx = n.x - x, dz = n.z - z, up = y === undefined ? 0 : Math.max(0, n.y - y - 1.6), d = hyp(hyp(dx, dz) - radOf(n), up); if (d > R) continue; const a = yaw === undefined ? 0 : Math.abs(U.angDiff(yaw, Math.atan2(dx, dz))); if (half && a > half + (up > 3 ? 0.8 : 0) && d > 1.6) continue; const s = d + a * 1.2; if (s < bs && !W.segHit(x, z, n.x, n.z)) { bs = s; best = n; } }
  return best;
};
PR.melee = function (range) { const p = P(), n = PR.near(p.x, p.z, range + 1.3, G.cam.yaw, 1.75, p.y); if (!n) return null; PR.t = n; PR.hot = G.t + 0.8; PR.stats.melee++; const yaw = Math.atan2(n.x - p.x, n.z - p.z); if (G.fpv && G.fpv.active()) PR.turn = { n, t: 0.28 }; return { n, yaw }; };
/* 天上的怪物：離「正在看的方向」最近的那一隻（yaw、往上看多少弧度） */
const flying = PR.flying = n => n.y - P().y > 2.4;
PR.sky = function (yaw, up, R) {
  if (!PR.on) return null; const p = P(); let best = null, bs = 1.15;
  for (const n of list()) { if (!ok(n) || !flying(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, dy = n.y + 0.8 - p.y - 1.4, h = hyp(dx, dz), d = hyp(h, dy); if (d > (R || 44)) continue; const el = Math.atan2(dy, h), k = Math.sin(el) * Math.sin(up) + Math.cos(el) * Math.cos(up) * Math.cos(U.angDiff(yaw, Math.atan2(dx, dz))), a = Math.acos(U.clamp(k, -1, 1)); if (a > 0.95) continue; const s = a + d / 60; if (s < bs && !(W.rayHit(p.x, p.y + 1.4, p.z, dx / d, dy / d, dz / d, d, true) < d - 1.5)) { bs = s; best = n; } }
  return best;
};
/* 日輪刀：抬頭看天上的時候先挑天上的；不然貼身的先砍；再沒有的話，劍氣朝前方 26 公尺內最近的怪物（天上的也算） */
PR.blade = function (yaw) { const p = P(), up = -G.cam.pitch, fp = G.fpv && G.fpv.active(), n = PR.bladeN = PR.on ? (up > 0.2 ? PR.sky(yaw, fp ? up : Math.min(1.3, up * 1.6)) : null) || PR.near(p.x, p.z, 4.5, yaw, 1.75, p.y) || PR.near(p.x, p.z, 26, yaw, 0.55, p.y) : null; if (n) PR.bladeT = G.t + 2.4; /* 最後一隻倒下後的 2.4 秒內，多按的幾刀也不會掃到旁邊的人 */ if (!n) return yaw; PR.t = n; PR.hot = G.t + 0.8; PR.stats.melee++; if (fp) PR.turn = { n, t: 0.28 }; else if (flying(n)) PR.turn = { n, t: 0.6, sky: true }; return Math.atan2(n.x - p.x, n.z - p.z); };
/* 正在打怪物的時候，旁邊無關的人和車不會被球棒、劍氣、招式掃到（不然打怪物會打到路人和員警，變成通緝犯）；在抓你的警察、正在跟你打的人照樣打得到 */
PR.foe = o => { const cop = o.type === 'cop' || (o.spec && (o.type === 'police' || !!o.copAI)); if (cop) return P().wanted > 0; return !o.spec && (o.state === 'fight' || !!o.aggr); };
PR.spare = o => PR.bladeT > G.t && !!o && !o.und && !PR.foe(o);
/* 鎖定用（直升機、快艇的導彈）：把怪物放進候選名單、排在最前面 */
PR.cands = function (C, x, z, R, ang, half) { if (!PR.on) return; if (herd().length && list().filter(n => ok(n) && U.dist(n.x, n.z, x, z) < R && ang(n) < half).length < 4) { const H = []; for (const g of herd()) { if (g.hp <= 0 || g.st === 2) continue; const d = U.dist(g.x, g.z, x, z); if (d > R) continue; const a = ang(g); if (a < half) H.push([a * 0.7 + d * 0.0004, g]); } H.sort((a, b) => a[0] - b[0]); for (let i = 0; i < 3 && i < H.length; i++) G.horde._.must(H[i][1]); } for (const n of list()) { if (!ok(n)) continue; const d = U.dist(n.x, n.z, x, z); if (d > R) continue; const a = ang(n); if (a > half) continue; const i = C.findIndex(c => c[1] === n), s = a * 0.7 + d * 0.0004; if (i >= 0) C[i][0] = s; else C.push([s, n]); } };
PR.order = (a, b) => (b[1].und ? 1 : 0) - (a[1].und ? 1 : 0) || a[0] - b[0];
PR.better = (n, L) => !!(PR.on && n && n.und && L && L.t && !L.t.und); // 鎖著別的東西時出現怪物：換成怪物

/* ---------- 會飛的彈體：火箭追過去一點、榴彈算好拋物線 ---------- */
const A = G.arms;
if (A && A.launch) {
  const l0 = A.launch;
  A.launch = function (id, mx, my, mz, dx, dy, dz, cp, owner) {
    const pj = l0.apply(this, arguments), s = PR.shot; PR.shot = null; if (!pj || owner !== 'player' || !s || !ok(s.n)) return pj;
    if (pj.kind === 'grenade') { const q = PR.pt(s.n, _s), g = 9.8, v2 = pj.vx * pj.vx + pj.vy * pj.vy + pj.vz * pj.vz, ex = q.x - pj.x, ez = q.z - pj.z, h = hyp(ex, ez) || 1, y = q.y - 0.3 - pj.y, D = v2 * v2 - g * (g * h * h + 2 * y * v2), th = D > 0 ? Math.atan((v2 - Math.sqrt(D)) / (g * h)) : Math.PI / 4, v = Math.sqrt(v2); pj.vx = ex / h * v * Math.cos(th); pj.vz = ez / h * v * Math.cos(th); pj.vy = v * Math.sin(th); }
    else if (pj.kind === 'rocket') pj.prey = s.n;
    PR.stats.proj++; return pj;
  };
}
function steer(dt) {
  if (!A || !A.pj) return;
  for (const pj of A.pj) { if (!pj.prey || pj.home) continue; if (!ok(pj.prey)) { pj.prey = null; continue; } if (pj.t < 0.06) continue;
    const q = PR.pt(pj.prey, _s), sp = hyp(pj.vx, pj.vy, pj.vz) || 1; let ux = q.x - pj.x, uy = q.y - pj.y, uz = q.z - pj.z; const l = hyp(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; let x = pj.vx / sp, y = pj.vy / sp, z = pj.vz / sp; const c = x * ux + y * uy + z * uz; if (c < 0.2) { pj.prey = null; continue; } const a = Math.acos(U.clamp(c, -1, 1)), k = a < 1e-4 ? 1 : Math.min(1, 1.9 * dt / a);
    x += (ux - x) * k; y += (uy - y) * k; z += (uz - z) * k; const m = hyp(x, y, z) || 1; pj.vx = x / m * sp; pj.vy = y / m * sp; pj.vz = z / m * sp; }
}

/* ---------- 每格：挑目標、鏡頭慢慢轉過去、畫出瞄準框 ---------- */
let box = null, sk = 0;
function mark(n) {
  if (!n) { if (box && box._on) { box._on = false; box.style.display = 'none'; } return; }
  if (!box) { const st = document.createElement('style'); st.textContent = '#preyBox{position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:none;z-index:6;display:none;color:#ff4a3d}#preyBox i{position:absolute;width:11px;height:11px;border:2px solid currentColor;filter:drop-shadow(0 0 2px rgba(0,0,0,.9))}#preyBox i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}#preyBox i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}#preyBox i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}#preyBox i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}'; document.head.appendChild(st); box = document.createElement('div'); box.id = 'preyBox'; box.innerHTML = '<i></i><i></i><i></i><i></i>'; document.body.appendChild(box); }
  const q = PR.pt(n, _s, G.camera.position, G.camera.getWorldDirection(_d)), d = q.distanceTo(G.camera.position); q.project(G.camera); if (q.z > 1) { mark(null); return; }
  if (!box._on) { box._on = true; box.style.display = 'block'; } const s = U.clamp(16 / Math.max(5, d), 0.55, 1.5) * (n.und.def && n.und.def.H > 5 ? 1.6 : 1);
  box.style.transform = 'translate(' + ((q.x + 1) / 2 * innerWidth).toFixed(1) + 'px,' + ((1 - q.y) / 2 * innerHeight).toFixed(1) + 'px) scale(' + s.toFixed(2) + ')';
}
PR.boxOn = () => !!(box && box._on);
PR.update = function (dt) {
  steer(dt); const p = P(), cam = G.cam, c = G.camera; if (PR.t && !ok(PR.t)) { PR.t = null; sk = 0; }
  if (!PR.on || !G.started || !c || p.dead || G.busy || p.skip || !any()) { PR.t = null; PR.turn = null; mark(null); return; }
  const wd = WEAPONS[p.cur], v = p.veh, gun = !v && wd && !wd.melee, tank = v && v.spec.turret, big = v && (v.spec.heli || v.spec.boat || tank);
  if (PR.turn) { const r = PR.turn; r.t -= dt; if (r.t <= 0 || !ok(r.n)) PR.turn = null; else { const dx = r.n.x - p.x, dz = r.n.z - p.z, el = Math.atan2(r.n.y + (r.up || 0.8) - p.y - 1.6, hyp(dx, dz)), mine = Math.abs(Input.mdx) + Math.abs(Input.mdy) > 9; if (r.sky) { if (!mine) cam.pitch = U.lerp(cam.pitch, U.clamp(-el * 0.72, G.PITCH_UP || -0.3, r.air ? 0.12 : cam.pitch), Math.min(1, dt * (r.air ? 5 : 3))); } /* 砍天上的怪物：鏡頭慢慢抬起來，看得到牠（自己在轉滑鼠時不搶） */ else { cam.yaw = U.angLerp(cam.yaw, Math.atan2(dx, dz), Math.min(1, dt * 11)); if ((flying(r.n) || r.air) && !mine) cam.pitch = U.lerp(cam.pitch, U.clamp(-el, -1.3, 1.25), Math.min(1, dt * (r.air ? 17 : 9))); /* 衝到牠面前以後要跟著低頭，不然只看到天空 */ } } } // 第一人稱揮拳、揮刀：視線轉過去
  if (!gun && !big) { if (!(PR.hot > G.t)) PR.t = null; mark(null); return; }
  if ((sk -= dt) <= 0) { sk = 0.1; c.getWorldDirection(_d); _o.copy(c.position); const h = E.fireRay(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, gun ? wd.range : 260, (cam.cur || 1) * 0.9, v || null), q = h.npc && ok(h.npc) ? { n: h.npc } : PR.pick(_o, _d, gun ? Math.min(wd.range, 120) : 220, v ? _b.set(v.x, v.y + 2, v.z) : null); PR.t = q ? q.n : null; }
  if (gun && PR.t && !PR.tip) { PR.tip = true; if (UI.sub) UI.sub('怪物靠近了：開槍會自動先瞄準怪物（紅框）。', 3); }
  const fire = Input.mb[0] || Input.mb[2] || p.aimT > 0.9;
  if (gun && PR.t && fire && !(Math.abs(Input.mdx) + Math.abs(Input.mdy) > 9)) { // 按著瞄準或開槍：鏡頭慢慢轉過去（自己用力轉滑鼠時不搶）
    const q = PR.pt(PR.t, _s, c.position, c.getWorldDirection(_d)).sub(c.position), l = q.length() || 1, yw = Math.atan2(q.x, q.z), pt = -Math.asin(U.clamp(q.y / l, -1, 1)), k = Math.min(1, dt * (touch() ? 5 : 3.2)); c.getWorldDirection(_d); const cy = Math.atan2(_d.x, _d.z), cpn = -Math.asin(U.clamp(_d.y, -1, 1));
    cam.yaw += U.angDiff(cy, yw) * k; cam.pitch = U.clamp(cam.pitch + (pt - cpn) * k * 0.8, G.fpv && G.fpv.active() ? -1.3 : G.PITCH_UP || -0.3, 1.25);
  }
  mark(gun || tank ? PR.t : null);
};
G.onTick.push(PR.update);
})();
