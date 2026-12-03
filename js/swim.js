'use strict';
/* 河裡游泳（2026-12-03）：
   - 河岸、橋上、埤塘圍籬、排水溝矮牆前按跳：翻過去跳進水裡，落水有水花和水聲。
   - 每一段都有動作：手撐欄杆、雙腳甩過去 → 空中雙腳併攏往下掉、快到水面手舉高 → 入水沉下去、雙手往下壓浮上來 → 開始游。
   - 在水裡：WASD 游（蛙式，比較慢；Shift 抬頭自由式：手臂輪流划、腳打水），不動時直立踩水；深的地方只露出頭，河水會把人往下游帶一點；排水溝很淺，走在溝底。
   - 上岸：親水階梯一階一階走上去（腳一階一階踩）；護岸上的鋼筋爬梯雙手雙腳交替爬上去，岸上站在爬梯口按跳也能爬下來；
     排水溝、埤塘的岸比較矮，游到岸邊按跳：手伸上岸邊 → 撐起來 → 一腳跨上岸 → 站起來 → 翻過圍籬或跨過矮牆。從階梯也可以直接走進水裡。
   - 不會淹死：只會全身濕、變髒、累一點。手機一樣用搖桿游、按「上岸」爬上去。
   main.js 只接四個地方：updateFoot 一開始（S.foot）、翻牆碰到水（S.vaultInto）、syncPlayer（S.sync）、updateCamera（S.cam）。 */
(function () {
const W = G.world; if (!W || !W.ready || !W.wUnits) return;
const S = G.swim = {}, E = G.ent;
const P = () => G.player, K = c => Input.down(c);
const RAIL = { river: 1.1, canal: 1.1, drain: 0.44, pond: 1.17 }; // 岸上欄杆、矮牆、圍籬的高度
const DEEP = 1.3, R = 0.35;                                            // 水比 1.3 公尺深就要游；游泳時身體的半徑

/* ---------- 這裡能不能游 ---------- */
function freeAt(x, z, r) { // 圓（半徑 r）整個在水裡
  if (!W.wetAt(x, z)) return false;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (!W.wetAt(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; }
  return true;
}
/* 往 (x,z) 游過去：回傳 {ok} 可以游、{stair} 碰到親水階梯（站得上去）、null 擋住（岸、階梯高的那一段、太低的橋下） */
function probe(x, z, sw) {
  const sa = W.stairAt(x, z);
  if (sa) return sa.y <= sw.wy + 0.45 ? { stair: sa } : null;
  if (!freeAt(x, z, R)) return null;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, sb = W.stairAt(x + Math.cos(a) * R, z + Math.sin(a) * R); if (sb && sb.y > sw.wy + 0.45) return null; }
  if (!sw.deep && W.inCorr(x, z, 0.1) && sw.by + 1.8 > -0.85) return null; // 走在淺溝裡：橋下太低，鑽不過去
  return { ok: true };
}
/* 橋墩（cityb.js 登記在 W.grid 的方塊）：推出去 */
function aabbPush(p, r) {
  const CELL = W.CELL;
  for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) for (let j = Math.floor((p.z - r) / CELL); j <= Math.floor((p.z + r) / CELL); j++) {
    const a = W.grid.get(W.key(i, j)); if (!a) continue;
    for (const c of a) {
      const nx = Math.max(c.x0, Math.min(p.x, c.x1)), nz = Math.max(c.z0, Math.min(p.z, c.z1)), dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue; const d = Math.sqrt(d2);
      if (d > 1e-6) { p.x = nx + dx / d * r; p.z = nz + dz / d * r; }
    }
  }
}

/* ---------- 水花、漣漪、水聲 ---------- */
let drops = null, dpos = null, dvel = null, dfl = null, dlive = 0, di = 0, mi = 0; const NDR = 360, rings = [], mists = [];
function canvasTex(n, fn) { const c = document.createElement('canvas'); c.width = c.height = n; fn(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; }
function initFx() {
  if (drops || !G.scene) return;
  const g = new THREE.BufferGeometry(); dpos = new Float32Array(NDR * 3); dvel = new Float32Array(NDR * 3); dfl = new Float32Array(NDR);
  for (let i = 0; i < NDR; i++) dpos[i * 3 + 1] = -999;
  g.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dt = canvasTex(32, (x, n) => { const gr = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(236,246,255,.75)'); gr.addColorStop(1, 'rgba(220,236,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, n, n); });
  drops = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: dt, transparent: true, depthWrite: false, color: 0xe4eef2 }));
  drops.frustumCulled = false; drops.renderOrder = 3; G.scene.add(drops);
  for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dt, transparent: true, depthWrite: false, color: 0xf2f7f9, opacity: 0 })); sp.visible = false; sp.renderOrder = 3; G.scene.add(sp); mists.push({ s: sp, t: 9, life: 1 }); }
  const ring = canvasTex(128, (x, n) => { const c = n / 2; for (const [r, w, a] of [[0.86, 0.06, 0.9], [0.7, 0.04, 0.45], [0.55, 0.03, 0.25]]) { x.strokeStyle = 'rgba(255,255,255,' + a + ')'; x.lineWidth = w * n; x.beginPath(); x.arc(c, c, r * c, 0, Math.PI * 2); x.stroke(); } });
  const foam = canvasTex(128, (x, n) => { const c = n / 2; for (let i = 0; i < 260; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * c * 0.9, s = 1 + Math.random() * 4; x.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * 0.5) * (1 - r / c) + ')'; x.beginPath(); x.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, s, 0, 6.283); x.fill(); } });
  for (let i = 0; i < 20; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: i < 4 ? foam : ring, transparent: true, depthWrite: false, opacity: 0, color: 0xe8f0f0, fog: true }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 3; G.scene.add(m); rings.push({ m, foam: i < 4, t: 9, life: 1, r0: 0.3, r1: 2, a: 0.8 });
  }
}
function ring(x, z, y, r1, a, foam, life) {
  initFx(); if (!rings.length) return;
  let best = null; for (const g of rings) if (g.foam === !!foam && (!best || g.t / g.life > best.t / best.life)) best = g;
  best.t = 0; best.life = life || 1.3; best.r0 = foam ? r1 * 0.5 : 0.25; best.r1 = r1; best.a = a; best.m.position.set(x, y + 0.025, z); best.m.visible = true;
}
function splash(x, z, wy, k) { // k：大小（0.3 輕輕走進去 ～ 1.6 從橋上跳下來）
  initFx(); if (!drops) return;
  const n = Math.round(40 + 110 * k);
  for (let i = 0; i < n; i++) { // 水珠：大部分往上噴成一圈水冠，少數飛得比較遠
    const j = di = (di + 1) % NDR, a = Math.random() * 6.283, h = Math.random(), far = Math.random() < 0.2, sp = (far ? 1.2 + Math.random() * 1.4 : 0.3 + Math.random() * 0.9) * (0.6 + k * 0.35);
    dpos[j * 3] = x + Math.cos(a) * 0.3; dpos[j * 3 + 1] = wy + 0.05; dpos[j * 3 + 2] = z + Math.sin(a) * 0.3;
    dvel[j * 3] = Math.cos(a) * sp; dvel[j * 3 + 1] = (1.2 + h * h * 3.6) * (0.6 + k * 0.35); dvel[j * 3 + 2] = Math.sin(a) * sp; dfl[j] = wy;
  }
  dlive = 3;
  for (let i = 0; i < 3 + Math.round(k * 4); i++) { const a = Math.random() * 6.283, r = Math.random() * 0.35, m = mists[mi = (mi + 1) % mists.length]; m.t = 0; m.life = U.rand(0.45, 0.8); m.s0 = 0.4; m.s1 = 1.0 + k * 0.7; m.vy = U.rand(1.4, 3) * (0.6 + k * 0.4); m.vx = Math.cos(a) * U.rand(0.2, 0.8); m.vz = Math.sin(a) * U.rand(0.2, 0.8); m.s.position.set(x + Math.cos(a) * r, wy + 0.25, z + Math.sin(a) * r); m.s.visible = true; } // 白色水霧
  ring(x, z, wy, 1.2 + k * 1.1, 0.85, true, 1.6); ring(x, z, wy, 2.2 + k * 1.8, 0.75, false, 1.5); setTimeout(() => ring(x, z, wy, 1.6 + k * 1.4, 0.5, false, 1.4), 220);
  const v = Sfx.vol ? Sfx.vol(x, z) : 0.5;
  if (Sfx.noise) { Sfx.noise(0.55 + k * 0.25, (0.18 + k * 0.22) * v, 700, 'lowpass'); Sfx.noise(0.3, (0.1 + k * 0.12) * v, 2600, 'highpass'); }
  S.splashes = (S.splashes || 0) + 1; S.lastSplash = { x, z, k, t: G.t };
}
function tickFx(dt) {
  if (drops && dlive > 0) {
    dlive -= dt; let any = false;
    for (let i = 0; i < NDR; i++) { const j = i * 3; if (dpos[j + 1] < -900) continue; if (dlive <= 0) { dpos[j + 1] = -999; continue; } dvel[j + 1] -= 9.8 * dt; dpos[j] += dvel[j] * dt; dpos[j + 1] += dvel[j + 1] * dt; dpos[j + 2] += dvel[j + 2] * dt; if (dpos[j + 1] < dfl[i] && dvel[j + 1] < 0) dpos[j + 1] = -999; else any = true; }
    if (!any) dlive = 0; // 水滴都掉回水裡了
    drops.geometry.attributes.position.needsUpdate = true;
  }
  for (const m of mists) { if (!m.s.visible) continue; m.t += dt; const u = m.t / m.life; if (u >= 1) { m.s.visible = false; continue; } m.vy -= 6 * dt; m.s.position.x += m.vx * dt; m.s.position.y += m.vy * dt; m.s.position.z += m.vz * dt; m.s.scale.setScalar(U.lerp(m.s0, m.s1, u)); m.s.material.opacity = 0.75 * (1 - u) * Math.min(1, u * 8); }
  for (const g of rings) {
    if (!g.m.visible) continue; g.t += dt; const u = g.t / g.life;
    if (u >= 1) { g.m.visible = false; continue; }
    const s = U.lerp(g.r0, g.r1, 1 - Math.pow(1 - u, 2)); g.m.scale.set(s * 2, s * 2, 1); g.m.material.opacity = g.a * (1 - u) * (g.foam ? 1 : Math.min(1, u * 6));
  }
}
const baseFx = G.fx.update; G.fx.update = function (dt) { baseFx.call(this, dt); tickFx(dt); };
S.splash = splash; S.ring = ring;

/* ---------- 跳進水裡 ---------- */
/* 面前是水（main.js 的翻牆檢查碰到水會問這裡）：旁邊有爬梯就爬下去；不然找一個落水點，回傳一個翻欄杆跳下去的動作 */
S.vaultInto = function (gy, fx, fz) {
  const p = P(); if (p.roof || p.onVeh || p.swim || p.ledge) return null;
  const Ld = W.ladderNear(p.x, p.z, 1.5); if (Ld && (p.x - Ld.x0) * -Ld.nx + (p.z - Ld.z0) * -Ld.nz > 0.1) return { water: true, ladderDown: Ld, t: 0 }; // 站在爬梯口：爬下去
  let u = null, ex = 0, ez = 0, edge = -1;
  for (let d = 0.3; d <= 8; d += 0.2) {
    const x = p.x + fx * d, z = p.z + fz * d, uu = W.waterUnitAt(x, z);
    if (!uu || W.inCorr(x, z, 0.35) || W.stairAt(x, z)) { if (edge >= 0 && !uu) break; continue; } // 還在岸上、橋上、階梯上
    if (edge < 0) edge = d;
    if (d - edge < (uu.kind === 'drain' ? 0.45 : 0.9) || !freeAt(x, z, uu.kind === 'drain' ? 0.3 : 0.6)) continue;
    u = uu; ex = x; ez = z; break;
  }
  if (!u) return null;
  const rail = W.onDeck(p.x, p.z, 0.2) ? 1.15 : W.onStair(p.x, p.z, 0.2) ? 0.95 : (RAIL[u.kind] || 1);
  return { water: true, u, wy: u.wy, sx: p.x, sz: p.z, rx: p.x + fx * (edge + 0.2), rz: p.z + fz * (edge + 0.2), ex, ez, y0: p.y, apex: gy + rail + 0.2, top: gy + rail, h: rail, t: 0, dur: 0.5 + rail * 0.2 };
};
function vaultStep(p, c, dt) { // 兩手撐住欄杆 → 身體撐上去、雙腳收起來從欄杆上面甩過去 → 在水邊上方放手
  c.t = Math.min(1, c.t + dt / c.dur);
  const u = c.t, sm = (a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const fw = 0.25 * sm(0, 0.4) + 0.75 * sm(0.45, 1);                                   // 先靠到欄杆前，撐起來之後才整個翻過去
  p.x = U.lerp(c.sx, c.rx, fw); p.z = U.lerp(c.sz, c.rz, fw); p.y = U.lerp(c.y0, c.apex, Math.sin(sm(0.15, 0.85) * Math.PI / 2));
  p.vy = 0; p.speed = 0; p.yaw = U.angLerp(p.yaw, Math.atan2(c.ex - c.sx, c.ez - c.sz), 10 * dt);
  if (c.t >= 1) {
    p.vault = null; const vy0 = 1.4, drop = Math.max(0.2, p.y - (c.wy - 0.15)), T = (vy0 + Math.sqrt(vy0 * vy0 + 2 * 17 * drop)) / 17;
    p.wfall = { vx: (c.ex - p.x) / T, vz: (c.ez - p.z) / T, wy: c.wy, u: c.u }; p.vy = vy0; p.jumpT = 0; p.jumpPrep = 0;
  }
}
function fallStep(p, dt) { // 在空中：雙腳併攏往下掉，快碰到水面時手舉高；入水濺起水花
  const f = p.wfall; p.x += f.vx * dt; p.z += f.vz * dt; p.vy -= 17 * dt; p.y += p.vy * dt; p.jumpT = (p.jumpT || 0) + dt; p.speed = 0;
  if (!W.wetAt(p.x, p.z)) { const gy = W.groundY(p.x, p.z); if (p.y <= gy) { p.wfall = null; p.y = gy; p.vy = 0; p.jumpT = undefined; p.landT = 0.32; } return; } // 萬一沒掉進水裡：落地
  if (p.y <= f.wy - 0.12) {
    const u = W.waterUnitAt(p.x, p.z) || f.u; splash(p.x, p.z, u.wy, Math.min(1.6, 0.35 + Math.abs(p.vy) / 7));
    p.wfall = null; p.jumpT = undefined; enterSwim(p, u, p.vy);
  }
}
function enterSwim(p, u, vy) {
  const deep = u.wy - u.by >= DEEP, sink = deep ? Math.min(1.3, Math.abs(vy || 0) * 0.13) : 0;
  p.swim = { u, wy: u.wy, by: u.by, deep, sink, surf: sink > 0.25 ? 1 : 0, k: 0, cr: 0, rip: 0.3, hint: 0, ct: null };
  p.crouch = false; p.act = null; p.landT = 0; p.wet = 1; p.vy = 0;
  if (p.cur && p.cur !== 'fist') { p.swimGun = p.cur; G.setWeapon('fist'); } // 游泳拿不了槍：先收起來，上岸再拿出來
  p.y = deep ? Math.min(p.y, u.wy - 1.45) : u.by;
  if (!S.told || G.t - S.told > 60) { S.told = G.t; UI.sub(deep ? '游泳中：WASD 游、Shift 抬頭自由式。游到親水階梯就能走上岸，靠近爬梯按跳爬上去' + (u.kind === 'pond' ? '；埤塘游到岸邊按跳就能爬上去。' : '。') : '走在溝裡：走到矮牆邊按跳就能爬上去。', 4.5); }
  S.entered = (S.entered || 0) + 1;
}
function restoreGun(p) { if (p.swimGun) { if (p.weapons && p.weapons[p.swimGun]) G.setWeapon(p.swimGun); p.swimGun = null; } }
function exitSwim(p, keepGun) { p.swim = null; UI.prompt(''); if (!keepGun) restoreGun(p); }

/* ---------- 分段動作（爬上岸、爬梯子）：時間軸上每一格 {t 秒, d 離岸邊的距離（往岸上為正）, a 沿著岸邊, y 腳的高度, key 全身姿勢, lin 等速} ---------- */
function startPlan(p, ex, ez, fx, fz, K, done) {
  const tx = -fz, tz = fx; K[0].d = (p.x - ex) * fx + (p.z - ez) * fz; K[0].a = (p.x - ex) * tx + (p.z - ez) * tz; K[0].y = p.y;
  p.ledge = { ex, ez, fx, fz, tx, tz, yaw: Math.atan2(fx, fz), K, T: 0, done, pa: K[0].key, pb: K[0].key, pu: 0 };
  p.vy = 0; p.speed = 0; p.jumpPrep = 0; p.jumpT = undefined; p.crouch = false; p.act = null; p.vault = null; UI.prompt('');
}
function runPlan(p, dt) {
  const L = p.ledge, K = L.K; L.T += dt; let i = 0; while (i < K.length - 2 && L.T > K[i + 1].t) i++;
  const a = K[i], b = K[i + 1], u0 = U.clamp((L.T - a.t) / Math.max(1e-3, b.t - a.t), 0, 1), u = b.lin ? u0 : u0 * u0 * (3 - 2 * u0), d = U.lerp(a.d, b.d, u), al = U.lerp(a.a || 0, b.a || 0, u);
  p.x = L.ex + L.fx * d + L.tx * al; p.z = L.ez + L.fz * d + L.tz * al; p.y = U.lerp(a.y, b.y, u); p.vy = 0; p.speed = 0; p.yaw = U.angLerp(p.yaw, L.yaw, Math.min(1, 9 * dt));
  L.pa = a.key; L.pb = b.key; L.pu = u;
  if (b.fx && !b.fired) { b.fired = true; b.fx(p); } // 這一段一開始的效果（水聲、漣漪、滴水）
  if (L.T >= K[K.length - 1].t) { p.ledge = null; if (L.done) L.done(p); }
}
const acc = K => { let t = 0; for (const k of K) { t += k.dt || 0; k.t = t; } return K; }; // 每一格寫「這一段花幾秒」，換成累計時間
/* 岸夠矮（排水溝、埤塘）、面向岸邊、上面有地方站：可以爬上去 */
function ledgeTarget(p, sw) {
  if (0 - sw.wy > 1.0) return null; // 河、圳的護岸太高：要走親水階梯或爬梯子
  const b = W.bankNear(p.x, p.z, 1.15); if (!b) return null;
  if (Math.sin(p.yaw) * b.nx + Math.cos(p.yaw) * b.nz < 0.25 || W.inCorr(b.x, b.z, 0.3)) return null; // 要面向岸邊；橋下不行
  for (let d = 0.8; d <= 2.0; d += 0.15) { const x = b.x + b.nx * d, z = b.z + b.nz * d; if (W.wetAt(x, z) || W.hitsSolid(x, z, 0.42)) continue; return { b, land: d, rail: W.stairGap(b.x - b.nx * 0.3, b.z - b.nz * 0.3) || W.ladderGap(b.x - b.nx * 0.3, b.z - b.nz * 0.3) ? 0 : (RAIL[sw.u.kind] || 0.5), y1: W.groundY(x, z) }; }
  return null;
}
/* 從水裡爬上矮岸：手伸上岸邊 → 抓住 → 撐起來（腰到岸邊）→ 一腳跨上岸 → 站起來 → 手撐圍籬翻過去（或抬腳跨過矮牆） */
function ledgeClimb(p, sw, ct) {
  const b = ct.b, deep = sw.deep, wy = sw.wy, Ld = ct.land, drip = () => { ring(p.x, p.z, wy, 1.0, 0.5, false, 1.2); if (Sfx.noise) Sfx.noise(0.35, 0.08, 1100, 'lowpass'); };
  const K = [{ key: deep ? 'tread' : 'stand' }];
  if (deep) K.push({ dt: 0.4, d: -0.4, y: Math.max(sw.by, -1.85), key: 'reach' });                  // 手往上伸到岸邊
  K.push({ dt: deep ? 0.3 : 0.35, d: -0.35, y: Math.max(sw.by, deep ? -1.55 : sw.by), key: 'hang', fx: drip }); // 抓住岸邊
  K.push({ dt: 0.6, d: -0.3, y: -0.95, key: 'push', fx: drip });                                      // 手撐直，身體撐出水面（腰到岸邊）
  K.push({ dt: 0.5, d: 0.02, y: -0.35, key: 'knee' });                                                // 一腳跨上岸、膝蓋跪在岸邊
  if (ct.rail > 0.8) K.push({ dt: 0.45, d: 0.12, y: 0.02, key: 'stand' }, { dt: 0.3, d: 0.15, y: 0.02, key: 'grab' }, { dt: 0.65, d: Ld * 0.5 + 0.1, y: ct.rail - 0.72, key: 'over' }, { dt: 0.35, d: Ld, y: ct.y1, key: 'land' }, { dt: 0.3, d: Ld, y: ct.y1, key: 'stand' }); // 站起來、手撐圍籬、雙腳甩過去
  else if (ct.rail > 0.2) K.push({ dt: 0.45, d: 0.1, y: ct.rail, key: 'stand' }, { dt: 0.5, d: Ld * 0.65, y: ct.rail * 0.5, key: 'step' }, { dt: 0.3, d: Ld, y: ct.y1, key: 'land' }, { dt: 0.25, d: Ld, y: ct.y1, key: 'stand' }); // 站到矮牆上，再跨下去
  else K.push({ dt: 0.45, d: 0.14, y: 0.02, key: 'stand' }, { dt: 0.45, d: Ld, y: ct.y1, key: 'stand' });
  exitSwim(p, true); startPlan(p, b.x, b.z, b.nx, b.nz, acc(K), p2 => { p2.y = W.groundY(p2.x, p2.z); restoreGun(p2); });
  S.climbs = (S.climbs || 0) + 1;
}
/* 爬梯子：從水裡抓住踏桿，雙手雙腳交替一階一階往上爬，到頂上一腳跨上岸、穿過欄杆開口站到岸上 */
function ladderUp(p, sw, Ld) {
  const fx = -Ld.nx, fz = -Ld.nz, yG = Math.max(sw.by + 0.2, sw.wy - 1.25), yT = -0.95, land = W.groundY(Ld.x0 + fx * 0.95, Ld.z0 + fz * 0.95);
  const K = acc([{ key: 'tread' }, { dt: 0.45, d: -0.4, a: 0, y: yG, key: 'ladder', fx: () => ring(p.x, p.z, sw.wy, 1.0, 0.5, false, 1.2) }, { dt: (yT - yG) / 0.75, d: -0.4, y: yT, key: 'ladder', lin: true },
    { dt: 0.5, d: 0.02, y: -0.35, key: 'knee' }, { dt: 0.45, d: 0.14, y: 0.02, key: 'stand' }, { dt: 0.45, d: 0.7, y: 0.04, key: 'step' }, { dt: 0.3, d: 0.95, y: land, key: 'stand' }]);
  exitSwim(p, true); startPlan(p, Ld.x0, Ld.z0, fx, fz, K, p2 => { p2.y = W.groundY(p2.x, p2.z); restoreGun(p2); UI.sub('爬上岸了。', 1.5); });
  S.ladderUps = (S.ladderUps || 0) + 1;
}
/* 從岸上爬下梯子：走到岸邊、轉身背對河、一腳往下踩到踏桿，一階一階爬到水裡 */
function ladderDown(p, Ld) {
  const fx = -Ld.nx, fz = -Ld.nz, yG = Math.max(Ld.by + 0.2, Ld.wy - 1.25);
  const K = acc([{ key: 'stand' }, { dt: 0.45, d: 0.2, a: 0, y: 0.02, key: 'stand' }, { dt: 0.5, d: 0.02, y: -0.35, key: 'knee' }, { dt: 0.45, d: -0.4, y: -0.95, key: 'ladder' },
    { dt: (-0.95 - yG) / 0.75, d: -0.4, y: yG, key: 'ladder', lin: true }, { dt: 0.4, d: -0.6, y: Ld.wy - 1.45, key: 'tread', fx: () => ring(p.x, p.z, Ld.wy, 1.2, 0.55, false, 1.3) }]);
  startPlan(p, Ld.x0, Ld.z0, fx, fz, K, p2 => { const u = W.waterUnitAt(p2.x, p2.z) || Ld.u; enterSwim(p2, u, 0); });
  S.ladderDowns = (S.ladderDowns || 0) + 1;
}

/* ---------- 在水裡 ---------- */
function ladderHere(p, sw) { const Ld = W.ladderNear(p.x, p.z, 1.6); if (!Ld) return null; const bx = Ld.x0 + Ld.nx * 0.4, bz = Ld.z0 + Ld.nz * 0.4; return Math.hypot(p.x - bx, p.z - bz) < 1.15 ? Ld : null; }
function swimStep(p, dt, busy) {
  const sw = p.swim, cam = G.cam, u = W.waterUnitAt(p.x, p.z);
  if (!u) { exitSwim(p); return false; } // 傳送、復活之後不在水裡了
  sw.u = u; sw.wy = u.wy; sw.by = u.by; const deep = u.wy - u.by >= DEEP; if (deep !== sw.deep) { sw.deep = deep; if (!deep) p.y = u.by; }
  let f = 0, s = 0; if (!busy) { f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0); s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); }
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), m = Math.hypot(f, s); let dx = fx * f - fz * s, dz = fz * f + fx * s, sp = 0;
  const run = (K('ShiftLeft') || K('ShiftRight')) && (p.energy === undefined || p.energy > 8);
  if (m > 0) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; sp = deep ? (run ? 2.5 : 1.6) : (run ? 2.6 : 1.8); }
  if (sw.surf > 0.3) sp *= 0.3; // 剛跳下來還在水裡往上浮
  let vx = dx * sp, vz = dz * sp;
  if (deep && u.kind !== 'pond') { // 河水把人往下游帶一點（OSM 水道的方向就是水流方向）
    let ux = 0, uz = 0; if (u.t === 1) { const L = Math.hypot(u.bx - u.ax, u.bz - u.az) || 1; ux = (u.bx - u.ax) / L; uz = (u.bz - u.az) / L; }
    else { const a = W.flowUV(u, p.x, p.z), b = a && W.flowUV(u, p.x + 1, p.z), c = a && W.flowUV(u, p.x, p.z + 1); if (b && c) { ux = b[0] - a[0]; uz = c[0] - a[0]; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L; } }
    const fl = u.kind === 'river' ? 0.32 : 0.22; vx += ux * fl; vz += uz * fl; sw.fx = ux; sw.fz = uz;
  }
  const nx = p.x + vx * dt, nz = p.z + vz * dt, r = probe(nx, nz, sw);
  if (r && r.stair) { // 碰到親水階梯：站上去（之後一階一階走上岸）
    p.x = nx; p.z = nz; p.y = Math.max(r.stair.y, p.y); exitSwim(p); ring(p.x, p.z, sw.wy, 1.1, 0.5, false, 1.2); S.stairOut = (S.stairOut || 0) + 1; return true;
  }
  if (r) { p.x = nx; p.z = nz; }
  else { const rx = probe(nx, p.z, sw), rz = probe(p.x, nz, sw); if (rx && !rx.stair) p.x = nx; else if (rz && !rz.stair) p.z = nz; }
  aabbPush(p, R);
  if (m > 0) p.yaw = U.angLerp(p.yaw, Math.atan2(dx, dz), (deep ? 5 : 12) * dt);
  p.speed = sp; sw.k = U.lerp(sw.k, m > 0 ? 1 : 0, Math.min(1, dt * 3)); sw.cr = U.lerp(sw.cr, m > 0 && run && deep ? 1 : 0, Math.min(1, dt * 3));
  if (deep) {
    const was = sw.sink; sw.sink = Math.max(0, sw.sink - dt * 1.1); sw.surf = Math.max(0, sw.surf - dt * 0.9);
    if (was > 0.06 && sw.sink <= 0.06) { ring(p.x, p.z, sw.wy, 1.3, 0.7, false, 1.3); splash(p.x, p.z, sw.wy, 0.15); } // 浮出水面：噗一下
    p.y = U.lerp(p.y, sw.wy - 1.45 - sw.sink, Math.min(1, dt * 5));
  } else p.y = sw.by;
  p.vy = 0; p.jumpT = undefined; p.wet = 1;
  if (p.energy !== undefined) p.energy = Math.max(0, p.energy - dt * (sp > 2 ? 0.05 : deep ? 0.02 : 0.005)); // 游泳很累
  if (p.clean !== undefined && u.kind !== 'pond') p.clean = Math.max(0, p.clean - dt * 0.05);    // 溪水不太乾淨
  sw.rip -= dt; if (sw.rip <= 0) { sw.rip = m > 0 ? (deep ? (sw.cr > 0.5 ? 0.4 : 0.6) : 0.45) : 1.7; ring(p.x + Math.sin(p.yaw) * (deep ? 0.45 : 0), p.z + Math.cos(p.yaw) * (deep ? 0.45 : 0), sw.wy, m > 0 ? 1.4 : 0.9, m > 0 ? 0.55 : 0.35, false, 1.4); if (m > 0 && deep && Sfx.noise) Sfx.noise(0.22, 0.05, 1500, 'lowpass'); }
  sw.hint -= dt; if (sw.hint <= 0) { sw.hint = 0.2; sw.lad = ladderHere(p, sw); sw.ct = sw.lad ? null : ledgeTarget(p, sw); }
  const ldAuto = sw.lad && m > 0 && Math.hypot(p.x - (sw.lad.x0 + sw.lad.nx * 0.4), p.z - (sw.lad.z0 + sw.lad.nz * 0.4)) < 0.55 && dx * -sw.lad.nx + dz * -sw.lad.nz > 0.5; // 往爬梯游過去：直接抓住
  if ((!busy && Input.hit('Space')) || ldAuto) {
    if (sw.lad && sw.surf < 0.3) { ladderUp(p, sw, sw.lad); return true; }
    const ct = sw.surf < 0.3 && ledgeTarget(p, sw); if (ct) { ledgeClimb(p, sw, ct); return true; }
    if (deep && !ldAuto) sw.sink = Math.min(sw.sink, -0.18); // 往上一竄
  }
  UI.prompt(G.busy ? '' : sw.lad ? '[空白鍵] 爬梯子上岸' : sw.ct ? '[空白鍵] 爬上岸' : deep ? '游泳中　（游到親水階梯、爬梯就能上岸）' : '');
  return true;
}
/* 站在親水階梯下面幾階：往水裡走就開始游 */
function stairToWater(p, busy) {
  if (busy || p.vault || p.climb) return false;
  const sa = W.stairAt(p.x, p.z); if (!sa || sa.y > sa.s.wy + 0.65) return false;
  const f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); if (!f && !s) return false;
  const cam = G.cam, fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); let dx = fx * f - fz * s, dz = fz * f + fx * s; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
  const ax = p.x + dx * 0.6, az = p.z + dz * 0.6; if (W.onStair(ax, az, 0.3) || W.stairAt(ax, az)) return false;
  const u = W.waterUnitAt(ax, az); if (!u || !freeAt(ax, az, R)) return false;
  p.x = ax; p.z = az; p.yaw = Math.atan2(dx, dz); ring(ax, az, u.wy, 1.2, 0.55, false, 1.3); enterSwim(p, u, 0); S.stairIn = (S.stairIn || 0) + 1;
  return true;
}
/* 走親水階梯：放慢、腳一階一階踩（踩的節奏跟著踏面，兩階一步）；從低的幾階往水裡走就開始游 */
function stairWalk(p, dt, busy) {
  if (p.vault || p.climb || p.roof || p.onVeh) return false;
  const sa = W.stairAt(p.x, p.z); if (!sa) { p.onSt = null; return false; }
  if (stairToWater(p, busy)) return true;
  let f = 0, s = 0; if (!busy) { f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0); s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); }
  const cam = G.cam, fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), run = K('ShiftLeft') || K('ShiftRight'); let dx = fx * f - fz * s, dz = fz * f + fx * s, sp = 0; const ox = p.x, oz = p.z;
  if (f || s) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; sp = run ? 3.4 : 2.0; p.x += dx * sp * dt; p.z += dz * sp * dt; p.yaw = U.angLerp(p.yaw, Math.atan2(dx, dz), 12 * dt); }
  W.collide(p, 0.4);
  const gy = W.groundY(p.x, p.z); p.y = gy > p.y ? Math.min(gy, p.y + dt * 4.5) : Math.max(gy, p.y - dt * 5); p.vy = 0; p.jumpT = undefined; p.landT = 0; p.crouch = false;
  const st = sa.s, along = (p.x - ox) * st.tx + (p.z - oz) * st.tz; p.speed = sp; p.onSt = { dir: along > 1e-4 ? -1 : along < -1e-4 ? 1 : (p.onSt ? p.onSt.dir : 1), t: G.t };
  if (!busy && Input.hit('Space')) { const vt = S.vaultInto(p.y, Math.sin(p.yaw), Math.cos(p.yaw)); if (vt && !vt.ladderDown) p.vault = vt; } // 從階梯上跳進水裡
  UI.prompt('');
  return true;
}
/* main.js updateFoot 一開始呼叫：回傳 true 表示這一格由這裡處理 */
S.foot = function (dt, busy) {
  const p = P();
  if (p.ledge) { runPlan(p, dt); return true; }
  if (p.vault && p.vault.ladderDown) { const Ld = p.vault.ladderDown; p.vault = null; ladderDown(p, Ld); return true; }
  if (p.vault && p.vault.water) { vaultStep(p, p.vault, dt); return true; }
  if (p.wfall) { fallStep(p, dt); return true; }
  if (p.swim) return swimStep(p, dt, busy);
  if (stairWalk(p, dt, busy)) return true;
  if (!busy && !p.vault && !p.climb && (S.ldT = (S.ldT || 0) - dt) <= 0) { S.ldT = 0.5; const Ld = W.ladderNear(p.x, p.z, 1.3); if (Ld && Ld !== S.ldTold) { S.ldTold = Ld; UI.sub('這裡有爬梯：面向河按空白鍵爬下去。', 2.2); } } // 走到爬梯口提示一下
  return false;
};
/* main.js syncPlayer：這些時候的全身動作由這裡決定（翻欄杆、空中、入水、游泳、爬上岸、爬梯子、走階梯） */
S.sync = function (g, dt) {
  const p = P(), up = () => { g.rotation.order = 'XYZ'; g.rotation.set(0, p.yaw, 0); g.position.set(p.x, p.y, p.z); p.eyeDrop = 0; };
  if (p.ledge) { const L = p.ledge; E.pose(p.h, { ledge: { a: L.pa, b: L.pb, u: L.pu, ph: p.y / 0.3 * Math.PI }, habit: false }); up(); return true; }
  if (p.vault && p.vault.water && !p.vault.ladderDown) { const t = p.vault.t; E.pose(p.h, { ledge: t < 0.4 ? { a: 'stand', b: 'grab', u: t / 0.4 } : { a: 'grab', b: 'over', u: (t - 0.4) / 0.6 }, habit: false }); up(); return true; }
  if (p.wfall) {
    const f = p.wfall, h = p.y - f.wy;
    E.pose(p.h, { ledge: p.vy > 0 ? { a: 'over', b: 'airUp', u: U.clamp(1 - p.vy / 1.4, 0, 1) } : h > 1.4 ? { a: 'airUp', b: 'pencil', u: U.clamp(-p.vy / 4, 0, 1) } : { a: 'pencil', b: 'enter', u: U.clamp(1 - h / 1.4, 0, 1) }, habit: false }); up(); return true;
  }
  const sw = p.swim;
  if (sw && sw.deep) { // 游泳：整個人前傾、只露出頭；不動時直立踩水；剛跳下來時在水裡往上浮
    p.phase += dt * (sw.k > 0.2 ? (sw.cr > 0.5 ? 5.2 : 3.6) * Math.max(0.8, p.speed / 1.6) : 2.2);
    E.pose(p.h, { phase: p.phase, swim: sw.k * (1 - sw.surf), crawl: sw.cr, surf: sw.surf, habit: false });
    const sc = (p.look && p.look.scale) || 1, pitch = U.lerp(0.14, U.lerp(1.2, 1.3, sw.cr), sw.k) * (1 - sw.surf), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), back = 0.8 * sc * Math.sin(pitch);
    const bob = Math.sin(G.t * 2.1 + p.phase * 0.5) * 0.03 * (1 - sw.k * 0.5);
    g.rotation.order = 'YXZ'; g.rotation.set(pitch, p.yaw, 0);
    g.position.set(p.x - fx * back, sw.wy + 0.1 - 1.6 * sc * Math.cos(pitch) + bob - sw.sink, p.z - fz * back);
    p.eyeDrop = 0; return true;
  }
  if (!sw && p.onSt && G.t - p.onSt.t < 0.1 && p.speed > 0.1) { // 走階梯：腳一階一階踩
    p.phase += dt * p.speed * (Math.PI / 0.6);
    E.pose(p.h, { phase: p.phase, spd: p.speed, amp: 0.5, stair: p.onSt.dir, habit: false }); up(); return true;
  }
  return false;
};
/* main.js updateCamera：游泳時鏡頭留在河道上方（不鑽進岸裡）；離牆太近就把鏡頭抬高、往下看 */
S.cam = function (camera, tx, ty, tz, dx, dy, dz, dist) {
  const sw = P().swim; if (!sw || !sw.deep) return;
  let best = 0.6; for (let d = 0.6; d <= dist; d += 0.25) { if (!freeAt(tx + dx * d, tz + dz * d, 0.3)) break; best = d; }
  const cx = tx + dx * best, cz = tz + dz * best; let cy = Math.min(ty + dist, Math.max(ty + dy * best, ty + 0.45, ty + (2.8 - best) * 1.2));
  if (W.inCorr(cx, cz, 0.6) || W.inCorr(tx, tz, 0.3)) cy = Math.min(cy, -1.05); // 在橋下：鏡頭不要穿過橋面
  camera.position.set(cx, cy, cz); camera.lookAt(tx, ty, tz);
};
S.freeAt = freeAt;
})();
