'use strict';
/* 五星通緝：警方出動戰車和直升機（玩家要求：「當我達到五星星等級，警察也能開戰車和直升機，是我目前持有戰車和直升機的弱化8成威力的版本」）
   模型、動畫用玩家的戰車（tank.js）和直升機（heli.js），塗成警方的深藍色、白字「警察 POLICE」、紅藍警示燈。
   武器威力比玩家版弱很多：戰車主砲 ×0.2（CH.K）；直升機後來照玩家要求調強一點：飛彈 ×0.3（CH.KR）、導彈 ×0.25（CH.KM），還是比玩家的弱。
   戰車：沿著馬路開過來，看得到人、距離夠近就停下來轉砲塔開砲（裝填比玩家慢）。
   直升機：在玩家附近繞圈，飛得比附近的房子高；一次射幾發飛彈，隔一陣子發一枚導彈（轉彎慢、最後一段不再修正，跑起來或躲到房子後面就閃得掉）。
   同一時間最多 1 台戰車、1 台直升機，被打爆 60 秒後才會再派；星數降到 5 以下就撤走。警方的戰車、直升機不能搶來開；打爆後是燒黑的殘骸。 */
(function () {
const W = G.world, E = G.ent, A = G.arms, TK = G.tank, HL = G.heli; if (!W || !W.ready || !E || !A || !TK || !HL) return;
const K = 0.2, KR = 0.3, KM = 0.25; // 威力（玩家版的幾倍）：戰車主砲、直升機飛彈、直升機導彈
const CH = G.copHeavy = { K, KR, KM, on: true, tank: null, heli: null, cdT: 0, cdH: 0, t5: 0, came: { tank: 0, heli: 0 }, delayT: 25, delayH: 45, CD: 80, /* 五星之後 25 秒才出動戰車、45 秒才出動直升機 */ MAXT: 1, MAXH: 1,
  dmg: { shell: 430 * K, rocket: 170 * KR, missile: 520 * KM }, rad: { shell: 8.5 * 0.6, rocket: 5.5 * 0.7, missile: 7.5 * 0.6 }, stats: { shells: 0, rockets: 0, missiles: 0, spawnT: 0, spawnH: 0 } };
const P = () => G.player, V3 = THREE.Vector3, rgb = Batch.rgb;
const low = () => !!(G.touch && G.touch.on) || G.quality === 0; // 手機、省電：少一點彈、少一點煙

/* ================= 塗裝：把軍綠迷彩換成警方深藍（白色腹部），再貼字、裝警示燈 ================= */
const s2 = c => Math.pow(Math.max(0, c), 1 / 2.2), LUM = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function olive(r, g, b) { r = s2(r); g = s2(g); b = s2(b); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (mx > 0.62 || mx < 0.05 || d / mx < 0.12) return false; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return h >= 38 && h <= 115; }
const NAVY = rgb(0x1b2436), WHITE = rgb(0xe4e7ea), BELLY = rgb(0x787e7c), L0 = LUM(rgb(0x56653f));
const pcache = new Map();
function recolor(geo, pick, key) {
  const k = key + ':' + geo.uuid; let o = pcache.get(k); if (o) return o; o = geo.clone(); const c = o.attributes.color.array, p = o.attributes.position.array;
  for (let i = 0; i < c.length; i += 3) {
    const r = c[i], g = c[i + 1], b = c[i + 2], gray = Math.abs(r - BELLY[0]) < 0.01 && Math.abs(g - BELLY[1]) < 0.01 && Math.abs(b - BELLY[2]) < 0.01;
    if (!gray && !olive(r, g, b)) continue;
    const t = gray ? WHITE : pick(p[i], p[i + 1], p[i + 2]), sh = gray ? 1 : U.clamp(Math.sqrt(LUM([r, g, b]) / L0), 0.8, 1.12); // 保留一點原本的明暗
    c[i] = t[0] * sh; c[i + 1] = t[1] * sh; c[i + 2] = t[2] * sh;
  }
  o.attributes.color.needsUpdate = true; pcache.set(k, o); return o;
}
const canvasMat = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); };
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
let MAT = null;
function mats() {
  if (MAT) return MAT;
  MAT = {
    band: canvasMat(1024, 160, (x, w, h) => { // 側裙的白色帶子：藍色「警察」＋ POLICE
      x.fillStyle = '#eef0f2'; x.fillRect(0, 22, w, h - 44); x.fillStyle = '#1f4fb8'; x.fillRect(0, 22, w, 12); x.fillRect(0, h - 34, w, 12);
      x.fillStyle = '#1a3f9a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 86px ' + FONT; x.fillText('警察', w * 0.3, h / 2 + 2); x.font = '900 74px "Arial Black",' + FONT; x.fillText('POLICE', w * 0.68, h / 2 + 4);
    }),
    turret: canvasMat(512, 192, (x, w, h) => { x.fillStyle = '#f2f3f5'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 92px ' + FONT; x.fillText('警察', w / 2, 70); x.font = '900 48px "Arial Black",' + FONT; x.fillText('POLICE', w / 2, 150); }),
    tail: canvasMat(512, 128, (x, w, h) => { x.fillStyle = '#f2f3f5'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 96px ' + FONT; x.fillText('警 察', w / 2, 68); }),
    door: canvasMat(512, 128, (x, w, h) => { x.fillStyle = '#1f4fb8'; x.fillRect(0, 34, w, 60); x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 52px "Arial Black",' + FONT; x.fillText('POLICE', w / 2, 66); }),
    red: new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false }), blue: new THREE.MeshBasicMaterial({ color: 0x2a5cff, toneMapped: false }),
    redOff: new THREE.MeshLambertMaterial({ color: 0x5a1414 }), blueOff: new THREE.MeshLambertMaterial({ color: 0x15244a }), base: new THREE.MeshLambertMaterial({ color: 0x1a1b1e }), chrome: new THREE.MeshLambertMaterial({ color: 0xb8bcc2 }),
  };
  return MAT;
}
/* 警示燈（長條燈箱：左紅右藍，一閃一閃） */
function lightBar(parent, x, y, z, len, ry) {
  const M = mats(), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry || 0; parent.add(g);
  const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.3), M.base); base.position.y = -0.05; g.add(base);
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), M.chrome); st.position.set(s * len * 0.35, -0.14, 0); g.add(st); }
  const L = []; for (let i = 0; i < 4; i++) { const red = i < 2, m = new THREE.Mesh(new THREE.BoxGeometry(len / 4 - 0.03, 0.12, 0.26), red ? M.redOff : M.blueOff); m.position.set(-len / 2 + len / 8 + i * len / 4, 0.04, 0); g.add(m); L.push({ m, red, i }); }
  return { g, L };
}
function flash(u, on) { const M = mats(), ph = Math.floor(G.t * 6) % 4; for (const b of u.bars) for (const q of b.L) { const lit = on && (q.red ? ph === 0 || ph === 1 && q.i === 0 : ph === 2 || ph === 3 && q.i === 3); const mt = lit ? (q.red ? M.red : M.blue) : (q.red ? M.redOff : M.blueOff); if (q.m.material !== mt) q.m.material = mt; } }
const plane = (parent, mat, w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 2; parent.add(m); return m; };

/* 車身：遠近切換模型（entities.js 的 LOD）時也會再拿一次，所以包住 MD.vehGeo（gopt.police） */
const MD = G.models, baseGeo = MD.vehGeo, HPICK = (x, y, z) => y < 0.98 && z > -2.9 ? WHITE : NAVY;
MD.vehGeo = function (type, c, o) { const g = baseGeo.apply(this, arguments); return o && o.police && !o.wreck ? recolor(g, type === 'heli' ? HPICK : () => NAVY, type) : g; };
function paintTank(v) {
  const T = v.tk, M = mats(), nv = () => NAVY;
  v.gopt.police = true; v.g.geometry = MD.vehGeo(v.type, v.color, v.gopt); T.tm.geometry = recolor(T.tm.geometry, nv, 'tk'); T.gm.geometry = recolor(T.gm.geometry, nv, 'tk'); for (const w of T.wheels) w.m.geometry = recolor(w.m.geometry, nv, 'tk');
  const dec = []; for (const s of [-1, 1]) { dec.push(plane(v.g, M.band, 5.4, 0.62, s * 1.815, 1.07, -0.12, s * Math.PI / 2)); dec.push(plane(T.tur, M.turret, 1.05, 0.4, s * 1.372, 0.47, -0.75, s * Math.PI / 2)); }
  const bars = [lightBar(T.tur, -0.45, 0.98, -1.25, 0.95, 0)];
  v.cop = { kind: 'tank', dec, bars };
}
function paintHeli(v) {
  const M = mats();
  v.gopt.police = true; v.g.geometry = MD.vehGeo(v.type, v.color, v.gopt);
  const dec = [];
  for (const c of v.g.children.slice()) if (c.geometry && c.geometry.type === 'PlaneGeometry' && c.geometry.parameters.width === 1.3) { c.material = M.tail; dec.push(c); } // 尾桁上的機號 → 「警察」
  for (const s of [-1, 1]) dec.push(plane(v.g, M.door, 1.55, 0.39, s * 0.845, 1.0, -0.45, s * Math.PI / 2));
  const bars = [lightBar(v.g, 0, 0.46, 0.3, 0.7, 0), lightBar(v.g, 0, 2.5, -1.8, 0.5, 0)];
  // 機鼻下的探照燈
  const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.16, 14), M.chrome); sl.position.set(0, 0.5, 3.0); sl.rotation.x = Math.PI / 2; v.g.add(sl);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 14), new THREE.MeshBasicMaterial({ color: 0xfff4d8, toneMapped: false })); lens.position.set(0, 0.5, 3.085); v.g.add(lens);
  v.cop = { kind: 'heli', dec, bars, lens };
}

/* ================= 出動 ================= */
function roadSpot(rMin, rMax) { // 離玩家 rMin～rMax 的馬路上（地面），四周空得下戰車
  const p = P(), o = p.veh || p;
  for (let t = 0; t < 40; t++) {
    const a = Math.random() * Math.PI * 2, d = U.rand(rMin, rMax), ne = W.nearestEdge(o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, 40, e => e.c <= 7); if (!ne) continue;
    if (U.dist(ne.x, ne.z, o.x, o.z) < rMin * 0.8) continue; const q = { x: ne.x, z: ne.z }; if (W.collide(q, 2.4)) continue;
    if (G.vehicles.some(c => !c.removed && U.dist(c.x, c.z, ne.x, ne.z) < 6)) continue;
    return { x: ne.x, z: ne.z, yaw: Math.atan2(o.x - ne.x, o.z - ne.z) };
  }
  return null;
}
CH.spawnSpot = function () { // 挑一個沿著馬路開過來不用繞遠路的地方（火車站那種要繞過鐵路的不要）
  const p = P(), o = p.veh || p; let best = null, bs = 1e9;
  for (let i = 0; i < 10; i++) { const s = roadSpot(i < 6 ? 120 : 70, i < 6 ? 180 : 130); if (!s) continue; const r = G.nav && G.nav.find(s.x, s.z, o.x, o.z, false), d = U.dist(s.x, s.z, o.x, o.z), k = r ? r.len / d : 9; if (k < bs) { bs = k; best = s; } if (k < 1.5) break; }
  return best;
};
CH.spawnTank = function (x, z, yaw) {
  if (x === undefined) { const b = CH.spawnSpot(); if (!b) return null; x = b.x; z = b.z; yaw = b.yaw; }
  const v = TK.spawn(x, z, yaw || 0); v.copUnit = 'tank'; v.stolen = true; v.hp = 2000; v.blame = false;
  v.copAI = { path: null, pi: 0, rt: 0, losT: 0, los: false, stk: 0, sx: x, sz: z, rev: 0, leave: false, leaveT: 0 };
  paintTank(v); v.tk.cd = 2.5; CH.tank = v; CH.stats.spawnT++; return v;
};
CH.spawnHeli = function (x, z, y) {
  const p = P(), o = p.veh || p; let yaw = 0;
  if (x === undefined) { const a = Math.random() * Math.PI * 2; x = o.x + Math.cos(a) * 230; z = o.z + Math.sin(a) * 230; }
  if (y === undefined) y = Math.min(HL.CEIL - 6, Math.max((o.y || 0) + 60, HL.floorAt(x, z, HL.CEIL - 1, 0) + 14));
  yaw = Math.atan2(o.x - x, o.z - z);
  const v = HL.spawn(x, z, yaw, y), T = v.hl; v.copUnit = 'heli'; v.stolen = true; v.hp = 1400; /* 玩家的是 1500 */ v.blame = false;
  Object.assign(T, { air: true, rpm: 1, vx: Math.sin(yaw) * 20, vy: 0, vz: Math.cos(yaw) * 20, floor: 0 });
  v.copAI = { ang: Math.atan2(z - o.z, x - o.x), dir: Math.random() < 0.5 ? -1 : 1, R: U.rand(44, 56), alt: y, altT: 0, losT: 0, los: false, rk: 3, burst: 0, bt: 0, ms: 7, leave: false, leaveT: 0 };
  paintHeli(v); CH.heli = v; CH.stats.spawnH++; return v;
};

/* ================= 戰車：沿路開過來、停下來開砲 ================= */
let RUN = false;
const basePhys = E.physDrive; E.physDrive = function (v) { if (v.copAI && v.copUnit === 'tank' && !RUN) return; return basePhys.apply(this, arguments); }; // 只有這裡開得動它
const _m = new V3(), _d = new V3();
function los(ox, oy, oz, tx, ty, tz) { const dx = tx - ox, dy = ty - oy, dz = tz - oz, d = Math.hypot(dx, dy, dz) || 1; return W.rayHit(ox, oy, oz, dx / d, dy / d, dz / d, d, true) > d - 2.5; }
/* 附近有怪物：警方的戰車、直升機也先打怪物（prey.js） */
function prey(v, c, dt, x, z, R) { if (!G.prey) return null; c.monT = (c.monT || 0) - dt; if (c.monT <= 0) { c.monT = 0.5; c.mon = G.prey.near(x, z, R); } return G.prey.ok(c.mon) ? c.mon : null; }
function tankAI(v, dt) {
  const T = v.tk, c = v.copAI, p = P(), mon = c.leave ? null : prey(v, c, dt, v.x, v.z, 70), tg = mon || p.veh || p, ty = (tg.y || 0) + (mon ? 1.2 : p.veh ? (p.veh.spec.heli ? 1.5 : 1.0) : 1.1), d = U.dist(v.x, v.z, tg.x, tg.z);
  if (c.leave) c.leaveT += dt;
  v.g.updateMatrixWorld(true); _m.set(0, 0.42, 1.42).applyMatrix4(T.tur.matrixWorld); // 砲耳
  c.losT -= dt; if (c.losT <= 0) { c.losT = 0.3; c.los = !p.dead && d < 170 && los(_m.x, _m.y + 0.3, _m.z, tg.x, ty, tg.z); }
  // 開：看得到、夠近就停；不然沿著馬路開過去（撤退時往反方向開）
  let thr = 0, st = 0, hb = false;
  const stop = !c.leave && c.los && d < 95;
  if (stop) { hb = true; c.bd = d; c.bt = 0; }
  else {
    let gx = tg.x, gz = tg.z; if (c.leave) { const k = 300 / Math.max(1, d); gx = v.x + (v.x - tg.x) * k; gz = v.z + (v.z - tg.z) * k; }
    c.rt -= dt; if (c.rt <= 0 || !c.path) { c.rt = 3; const r = G.nav && G.nav.find(v.x, v.z, gx, gz, false); c.path = r && r.pts && r.pts.length >= 4 ? r.pts : null; c.pi = 0; }
    let wx = gx, wz = gz; if (c.path) { const q = c.path; while (c.pi < q.length - 2 && U.dist(v.x, v.z, q[c.pi], q[c.pi + 1]) < 8) c.pi += 2; wx = q[c.pi]; wz = q[c.pi + 1]; }
    const da = U.angDiff(v.yaw, Math.atan2(wx - v.x, wz - v.z)); st = -U.clamp(da * 2.5, -1, 1); thr = Math.abs(da) < 0.45 ? 1 : Math.abs(da) < 1.1 ? 0.35 : 0;
    if (!c.leave && d < 40) thr = Math.min(thr, 0.3);
    // 卡住了（圍籬、公車擋住）：倒車、往沒擋住的那邊轉；一直卡著、玩家又看不到它，就換一條路從別的地方開過來
    c.stk += dt; if (c.stk > 2.5) { if (U.dist(v.x, v.z, c.sx, c.sz) < 1.5 && thr > 0) { c.rev = 1.8; const s1 = Math.sin(v.yaw), c1 = Math.cos(v.yaw), q = { x: v.x + s1 * 3, z: v.z + c1 * 3 }, nn = W.collide(q, 1.9); c.rvs = nn ? (nn.x * c1 - nn.z * s1 > 0 ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1); } c.stk = 0; c.sx = v.x; c.sz = v.z; }
    if (c.rev > 0) { c.rev -= dt; thr = -1; st = c.rvs || -st; }
    if (d < (c.bd || 1e9) - 3) { c.bd = d; c.bt = 0; } else c.bt = (c.bt || 0) + dt;
    if (c.bt > 15 && !c.leave) { const cam = G.camera, cp = cam.position, dx = v.x - cp.x, dz = v.z - cp.z, dl = Math.hypot(dx, dz) || 1; cam.getWorldDirection(_d); const seen = (dx * _d.x + dz * _d.z) / dl > 0.5 && dl < 160;
      if (!seen) { const n = CH.spawnSpot && CH.spawnSpot(); if (n) { v.x = n.x; v.z = n.z; v.yaw = v.vdir = n.yaw; v.y = W.groundY(n.x, n.z); c.spd = 0; c.path = null; c.bd = 1e9; c.bt = 0; c.moved = (c.moved || 0) + 1; } else c.bt = 0; } }
  }
  v.speed = c.spd || 0; RUN = true; E.physDrive(v, thr, st, hb, dt); RUN = false; c.spd = v.speed; /* entities.js 會把沒人開、很慢的車速度歸零：自己記著 */
  // 砲塔、主砲：對著人（含彈道下墜），轉得比玩家慢
  const hd = Math.hypot(tg.x - _m.x, tg.z - _m.z), wantY = U.angDiff(v.yaw, Math.atan2(tg.x - _m.x, tg.z - _m.z)), drop = 0.5 * 3.2 * Math.pow(hd / 170, 2), wantE = U.clamp(Math.atan2(ty - _m.y + drop, hd), -0.11, 0.42);
  const dy = U.angDiff(T.ty, c.leave ? 0 : wantY), ms = 0.8 * dt; T.ty = U.angDiff(0, T.ty + U.clamp(dy, -ms, ms)); T.el += U.clamp((c.leave ? 0 : wantE) - T.el, -0.4 * dt, 0.4 * dt);
  if (!c.leave && c.los && d < 160 && Math.abs(dy) < 0.04 && Math.abs(wantE - T.el) < 0.04 && T.cd <= 0 && !p.dead) fireShell(v);
}
function fireShell(v) {
  const T = v.tk; T.cd = 4.5; T.rec = 1; v.g.updateMatrixWorld(true);
  const mw = T.barrel.matrixWorld, mp = new V3(0, 0, 5.15).applyMatrix4(mw), dir = new V3(0, 0, 1).transformDirection(mw);
  A.launch('cannon', mp.x, mp.y, mp.z, dir.x, dir.y, dir.z, null, 'police', { kind: 'shell', vel: 170, R: CH.rad.shell, D: CH.dmg.shell, ignore: v, wd: { spread: 0.008, vel: 170 } });
  const n = low() ? 3 : 7; for (let i = 0; i < n; i++) A.puff('fire', { x: mp.x + dir.x * 0.6, y: mp.y + dir.y * 0.6, z: mp.z + dir.z * 0.6, vx: dir.x * U.rand(8, 20) + U.rand(-3, 3), vy: dir.y * 12 + U.rand(-2, 3), vz: dir.z * U.rand(8, 20) + U.rand(-3, 3), drag: 5, life: U.rand(0.12, 0.25), s0: 0.6, s1: 1.6, a0: 0.9, a1: 0, c0: 0xffe08a, c1: 0xff7a2a });
  for (let i = 0; i < n; i++) A.puff('smoke', { x: mp.x + dir.x, y: mp.y, z: mp.z + dir.z, vx: dir.x * 6 + U.rand(-2, 2), vy: U.rand(0, 2), vz: dir.z * 6 + U.rand(-2, 2), drag: 2, life: U.rand(1, 1.8), s0: 0.6, s1: 2.6, a0: 0.45, a1: 0, c0: 0x9a958c, c1: 0xbcb8b0 });
  Sfx.shot('cannon', Math.min(1, Sfx.vol(v.x, v.z) * 2.5)); v.pitchK = 1; CH.stats.shells++;
  E.panic(v.x, v.z, 60, null, 'gun');
}

/* ================= 直升機：繞著人飛、比房子高；飛彈一串、導彈一枚 ================= */
function muzzle(v, x, y, z) { const T = v.hl; v.g.position.set(v.x, v.y, v.z); v.g.rotation.set(T.pitch, v.yaw, T.roll); v.g.updateMatrixWorld(true); return _m.set(x, y, z).applyMatrix4(v.g.matrixWorld); }
function heliAI(v, dt) {
  const T = v.hl, c = v.copAI, p = P(), mon = c.leave ? null : prey(v, c, dt, p.x, p.z, 60), tg = mon || p.veh || p, ty = (tg.y || 0) + (mon || p.veh ? 1.2 : 1.1), d = U.dist(v.x, v.z, tg.x, tg.z);
  if (c.leave) c.leaveT += dt;
  // 目標點：繞著人轉（撤退：往外飛、爬高）
  c.ang += dt * 0.16 * c.dir; let gx = tg.x + Math.cos(c.ang) * c.R, gz = tg.z + Math.sin(c.ang) * c.R;
  if (c.leave) { const k = 400 / Math.max(1, d); gx = v.x + (v.x - tg.x) * k; gz = v.z + (v.z - tg.z) * k; }
  // 高度：比路上、目標點附近最高的房子高 12 公尺以上，比人高 24 公尺
  c.altT -= dt; if (c.altT <= 0) { c.altT = 0.4; let top = 0; for (const k of [0, 0.35, 0.7, 1]) { const x = U.lerp(v.x, gx, k), z = U.lerp(v.z, gz, k); top = Math.max(top, HL.floorAt(x, z, HL.CEIL - 1, v.yaw)); } c.alt = U.clamp(Math.max(top + 12, (tg.y || 0) + 24), 18, HL.CEIL - 5); if (c.leave) c.alt = HL.CEIL - 8; }
  const dx = gx - v.x, dz = gz - v.z, dl = Math.hypot(dx, dz) || 1, sp = Math.min(c.leave ? 34 : 24, dl * 0.7), wvx = dx / dl * sp, wvz = dz / dl * sp;
  const ac = 9 * dt, ex = wvx - T.vx, ez = wvz - T.vz, el = Math.hypot(ex, ez); if (el > 1e-6) { const k = Math.min(1, ac / el); T.vx += ex * k; T.vz += ez * k; }
  // 太低：先爬高再往前（不會一頭撞進大樓）
  const under = v.y < c.alt - 6; if (under) { T.vx *= 1 - Math.min(1, dt * 2); T.vz *= 1 - Math.min(1, dt * 2); }
  T.vy += U.clamp(U.clamp((c.alt - v.y) * 0.8, -6, 10) - T.vy, -12 * dt, 12 * dt);
  // 移動：一小步一小步，撞到就停下來往上爬
  const n = Math.max(1, Math.ceil(Math.hypot(T.vx, T.vz) * dt / 0.5)), h = dt / n;
  for (let i = 0; i < n; i++) { const nx = v.x + T.vx * h, nz = v.z + T.vz * h; if (!HL.blocked(v, nx, nz, v.y, v.yaw)) { v.x = nx; v.z = nz; } else { T.vx *= 0.3; T.vz *= 0.3; c.alt = Math.min(HL.CEIL - 5, Math.max(c.alt, v.y + 10)); break; } }
  const f = HL.floorAt(v.x, v.z, v.y, v.yaw); let ny = v.y + T.vy * dt; if (ny < f + 3) { ny = Math.max(v.y, f + 3); T.vy = Math.max(0, T.vy); }
  if (!HL.blocked(v, v.x, v.z, ny, v.yaw)) v.y = ny; else T.vy = 0;
  T.floor = f; T.air = true; T.rpm = 1;
  // 機頭對著人
  const want = c.leave ? Math.atan2(gx - v.x, gz - v.z) : Math.atan2(tg.x - v.x, tg.z - v.z), rot = U.clamp(U.angDiff(v.yaw, want) * 2, -1.1, 1.1), nyaw = v.yaw + rot * dt;
  if (!HL.blocked(v, v.x, v.z, v.y, nyaw)) v.yaw = nyaw; T.yr = U.lerp(T.yr || 0, rot, Math.min(1, dt * 6));
  const s = Math.sin(v.yaw), co = Math.cos(v.yaw), fs = T.vx * s + T.vz * co, ls = T.vx * -co + T.vz * s;
  T.pitch = U.lerp(T.pitch, U.clamp(fs * 0.011, -0.25, 0.3), Math.min(1, dt * 3)); T.roll = U.lerp(T.roll, U.clamp(ls * 0.014 - T.yr * 0.12, -0.38, 0.38), Math.min(1, dt * 3));
  v.speed = fs; v.vdir = v.yaw; v.yawRate = T.yr; v.fuel = 1;
  // 武器
  c.losT -= dt; if (c.losT <= 0) { c.losT = 0.3; c.los = !p.dead && d < 230 && los(v.x, v.y + 0.8, v.z, tg.x, ty, tg.z); }
  if (c.leave || p.dead) return;
  const face = Math.abs(U.angDiff(v.yaw, Math.atan2(tg.x - v.x, tg.z - v.z))) < 0.35, L = low();
  c.rk -= dt; if (c.rk <= 0 && c.los && face && d < 180) { c.rk = L ? 5.8 : 4.5; c.burst = L ? 4 : 5; c.bt = 0; }
  if (c.burst > 0) { c.bt -= dt; if (c.bt <= 0) { c.bt = 0.15; c.burst--; c.side = -(c.side || 1); const m = muzzle(v, c.side * 1.38, 1.0, 0.6); let ux = tg.x - m.x, uy = ty - m.y, uz = tg.z - m.z; const l = Math.hypot(ux, uy, uz) || 1;
    A.launch('rpg', m.x, m.y, m.z, ux / l, uy / l, uz / l, null, 'police', { kind: 'rocket', vel: 80, R: CH.rad.rocket, D: CH.dmg.rocket, ignore: v, wd: { spread: 0.024, vel: 80 } }); CH.stats.rockets++; Sfx.shot('rpg', Math.min(0.8, Sfx.vol(v.x, v.z) * 2)); } }
  c.ms -= dt; if (c.ms <= 0 && c.los && d < 220) { const r = T.mis.find(q => q.t <= 0); if (r) { c.ms = L ? 10.5 : 8; fireMissile(v, r, tg, ty); } }
}
function fireMissile(v, r, tg, ty) {
  r.t = 9; r.m.visible = false; const m = muzzle(v, r.x, r.y - 0.1, 0.4); let ux = tg.x - m.x, uy = ty - m.y, uz = tg.z - m.z; const l = Math.hypot(ux, uy, uz) || 1;
  const pj = A.launch('rpg', m.x, m.y, m.z, ux / l, uy / l, uz / l, null, 'police', { kind: 'rocket', vel: 30, R: CH.rad.missile, D: CH.dmg.missile, ignore: v, wd: { spread: 0, vel: 30 } });
  G.scene.remove(pj.mesh); pj.mesh = HL.missileMesh(pj.mesh); G.scene.add(pj.mesh); pj.mesh.position.set(pj.x, pj.y, pj.z);
  Object.assign(pj, { home: tg, heli: true, life: 7, sp: 30, turn: 0.85, spMax: 48, blindD: 32 }); // 轉彎慢、最後 32 公尺不再修正：跑起來就閃得掉
  CH.stats.missiles++; CH.lastMissile = pj; Sfx.shot('rpg', Math.min(1, Sfx.vol(v.x, v.z) * 2.5));
  if (tg.und) return; // 打的是怪物，不用叫玩家跑
  UI.sub('警方直升機發射導彈！快跑、或躲到房子後面！', 2.5); let k = 0; const beep = () => { if (k++ < 5 && A.pj.includes(pj)) { Sfx.tone(1250, 0.07, 0.12, 'square'); setTimeout(beep, 260); } }; beep();
}

/* ================= 每格：派遣、撤退、清殘骸、警示燈 ================= */
const alive = v => v && !v.removed && !v.dead;
function units() { return G.vehicles.filter(v => v.copUnit && !v.removed); }
CH.units = units;
CH.update = function (dt) {
  const p = P(); if (!p) return;
  const want = CH.on && G.started && p.wanted >= 5 && !p.dead && !(E.wave && E.wave.over); if (!p.wanted) CH.came = { tank: 0, heli: 0 }; // 一次通緝：戰車、直升機各只來一次
  CH.t5 = want ? CH.t5 + dt : 0; CH.cdT = Math.max(0, CH.cdT - dt); CH.cdH = Math.max(0, CH.cdH - dt);
  for (const v of units()) {
    const c = v.copAI;
    if (v.dead || v.burn > 0) { // 被打爆：交給 tank.js／heli.js 處理（直升機會冒火掉下來）；過一陣子才再派
      if (c) { v.copAI = null; if (v.copUnit === 'tank') CH.cdT = CH.CD; else CH.cdH = CH.CD; }
      for (const q of v.cop.dec) q.visible = false; flash(v.cop, false); if (v.cop.lens) v.cop.lens.visible = false;
      if (v.dead && (v.wreckT || 0) > 40 && U.dist(v.x, v.z, p.x, p.z) > 120) E.removeVeh(v);
      continue;
    }
    if (!c) continue;
    c.leave = !want;
    const far = U.dist(v.x, v.z, p.x, p.z);
    if (c.leave && (far > (v.copUnit === 'heli' ? 330 : 170) || c.leaveT > (v.copUnit === 'heli' ? 40 : 45))) { E.removeVeh(v); continue; }
    if (!c.leave) c.leaveT = 0;
    if (v.copUnit === 'tank') tankAI(v, dt); else heliAI(v, dt);
    flash(v.cop, true);
  }
  if (CH.tank && (CH.tank.removed || CH.tank.dead)) CH.tank = null;
  if (CH.heli && (CH.heli.removed || CH.heli.dead)) CH.heli = null;
  if (want) {
    const nt = units().filter(v => v.copUnit === 'tank' && alive(v)).length, nh = units().filter(v => v.copUnit === 'heli' && alive(v)).length;
    if (nt < CH.MAXT && !CH.came.tank && CH.cdT <= 0 && CH.t5 > CH.delayT && CH.spawnTank()) { CH.came.tank = 1; UI.sub('警方出動戰車了！', 2.5); }
    if (nh < CH.MAXH && !CH.came.heli && CH.cdH <= 0 && CH.t5 > CH.delayH && CH.spawnHeli()) { CH.came.heli = 1; UI.sub('警方直升機正在趕來！', 2.5); }
  }
};
CH.clear = function () { for (const v of units()) if (P().veh !== v) E.removeVeh(v); CH.tank = CH.heli = null; CH.t5 = 0; CH.cdT = CH.cdH = 0; CH.came = { tank: 0, heli: 0 }; };
/* 包住：清警察時一起收；警方的戰車、直升機不能上 */
const baseClear = E.clearPolice; E.clearPolice = function () { baseClear.apply(this, arguments); CH.clear(); };
const baseReach = E.reachDist; E.reachDist = function (v) { if (v.copUnit && !v.dead) return 1e9; return baseReach.apply(this, arguments); };
const baseFx = G.fx.update; G.fx.update = function (dt) { CH.update(dt); baseFx.apply(this, arguments); };
})();
