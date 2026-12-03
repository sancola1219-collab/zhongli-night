'use strict';
/* 河裡游泳（2026-12-03）：
   - 河岸、橋上、埤塘圍籬、排水溝矮牆前按跳：翻過去跳進水裡，落水有水花和水聲。
   - 在水裡：WASD 游（比較慢，Shift 快一點），深的地方只露出頭，河水會把人往下游帶一點；排水溝很淺，走在溝底。
   - 上岸：走到親水階梯就能一階一階走上去；排水溝、埤塘的岸比較矮，游到岸邊按跳可以爬上去。從階梯也可以直接走進水裡。
   - 不會淹死：只會全身濕、變髒、累一點。手機一樣用搖桿游、按「上岸」爬上去。
   main.js 只接三個地方：updateFoot 一開始（S.foot）、翻牆碰到水（S.vaultInto）、syncPlayer（S.sync）。 */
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
/* 面前是水（main.js 的翻牆檢查碰到水會問這裡）：找一個落水點，回傳一個翻欄杆的動作 */
S.vaultInto = function (gy, fx, fz) {
  const p = P(); if (p.roof || p.onVeh || p.swim) return null;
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
  return { water: true, u, wy: u.wy, sx: p.x, sz: p.z, rx: p.x + fx * (edge + 0.2), rz: p.z + fz * (edge + 0.2), ex, ez, y0: p.y, apex: gy + rail + 0.2, top: gy + rail, h: rail, t: 0, dur: 0.36 + rail * 0.14 };
};
function vaultStep(p, c, dt) { // 手撐欄杆翻過去，在水邊上方放手
  c.t = Math.min(1, c.t + dt / c.dur);
  const u = Math.min(1, c.t / 0.9), fw = u * u * (3 - 2 * u);
  p.x = U.lerp(c.sx, c.rx, fw); p.z = U.lerp(c.sz, c.rz, fw); p.y = U.lerp(c.y0, c.apex, Math.sin(u * Math.PI / 2));
  p.vy = 0; p.speed = 0; p.yaw = U.angLerp(p.yaw, Math.atan2(c.ex - c.sx, c.ez - c.sz), 10 * dt);
  if (c.t >= 1) {
    p.vault = null; const vy0 = 1.4, drop = Math.max(0.2, p.y - (c.wy - 0.15)), T = (vy0 + Math.sqrt(vy0 * vy0 + 2 * 17 * drop)) / 17;
    p.wfall = { vx: (c.ex - p.x) / T, vz: (c.ez - p.z) / T, wy: c.wy, u: c.u }; p.vy = vy0; p.jumpT = 0; p.jumpPrep = 0;
  }
}
function fallStep(p, dt) { // 往下掉，碰到水面：水花
  const f = p.wfall; p.x += f.vx * dt; p.z += f.vz * dt; p.vy -= 17 * dt; p.y += p.vy * dt; p.jumpT = (p.jumpT || 0) + dt; p.speed = 0;
  if (!W.wetAt(p.x, p.z)) { const gy = W.groundY(p.x, p.z); if (p.y <= gy) { p.wfall = null; p.y = gy; p.vy = 0; p.jumpT = undefined; p.landT = 0.32; } return; } // 萬一沒掉進水裡：落地
  if (p.y <= f.wy - 0.12) {
    const u = W.waterUnitAt(p.x, p.z) || f.u; splash(p.x, p.z, u.wy, Math.min(1.6, 0.35 + Math.abs(p.vy) / 7));
    p.wfall = null; p.jumpT = undefined; enterSwim(p, u, p.vy);
  }
}
function enterSwim(p, u, vy) {
  const deep = u.wy - u.by >= DEEP;
  p.swim = { u, wy: u.wy, by: u.by, deep, sink: deep ? Math.min(1.1, Math.abs(vy || 0) * 0.09) : 0, k: 0, rip: 0.3, st: 0, hint: 0, ct: null };
  p.crouch = false; p.act = null; p.landT = 0; p.wet = 1; p.vy = 0;
  if (p.cur && p.cur !== 'fist') { p.swimGun = p.cur; G.setWeapon('fist'); } // 游泳拿不了槍：先收起來，上岸再拿出來
  p.y = deep ? Math.min(p.y, u.wy - 1.45) : u.by;
  if (!S.told || G.t - S.told > 60) { S.told = G.t; UI.sub(deep ? '游泳中：WASD 游、Shift 游快一點。游到親水階梯就能走上岸' + (u.kind === 'pond' ? '，埤塘也可以游到岸邊按跳爬上去。' : '。') : '走在溝裡：走到矮牆邊按跳就能爬上去。', 4); }
  S.entered = (S.entered || 0) + 1;
}
function exitSwim(p) {
  p.swim = null; UI.prompt('');
  if (p.swimGun) { if (p.weapons && p.weapons[p.swimGun]) G.setWeapon(p.swimGun); p.swimGun = null; }
}

/* ---------- 在水裡 ---------- */
/* 面前的岸夠矮（排水溝、埤塘）：爬上去的位置；太高（河、圳）回傳 null */
function climbTarget(p, sw) {
  if (0 - sw.wy > 1.0) return null;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let d0 = -1;
  for (let d = 0.3; d <= 1.3; d += 0.1) if (!W.wetAt(p.x + fx * d, p.z + fz * d)) { d0 = d; break; }
  if (d0 < 0 || W.inCorr(p.x + fx * d0, p.z + fz * d0, 0.2)) return null;
  const rail = RAIL[sw.u.kind] || 0.5;
  for (let d = d0 + 0.55; d <= d0 + 2.2; d += 0.15) {
    const x = p.x + fx * d, z = p.z + fz * d; if (W.wetAt(x, z) || W.obstacleH(x, z, 0.42) > 0 || W.hitsSolid(x, z, 0.42)) continue;
    return { sx: p.x, sz: p.z, ex: x, ez: z, y0: sw.deep ? sw.wy - 1.15 : p.y, top: rail + 0.02, y1: W.groundY(x, z), t: 0, dur: 1.05, h: rail + 0.02 - sw.wy };
  }
  return null;
}
function swimStep(p, dt, busy) {
  const sw = p.swim, cam = G.cam, u = W.waterUnitAt(p.x, p.z);
  if (!u) { exitSwim(p); return false; } // 傳送、復活之後不在水裡了
  sw.u = u; sw.wy = u.wy; sw.by = u.by; const deep = u.wy - u.by >= DEEP; if (deep !== sw.deep) { sw.deep = deep; if (!deep) p.y = u.by; }
  let f = 0, s = 0; if (!busy) { f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0); s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); }
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), m = Math.hypot(f, s); let dx = fx * f - fz * s, dz = fz * f + fx * s, sp = 0;
  const run = K('ShiftLeft') || K('ShiftRight');
  if (m > 0) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; sp = deep ? (run && (p.energy === undefined || p.energy > 8) ? 2.5 : 1.6) : (run ? 2.6 : 1.8); }
  let vx = dx * sp, vz = dz * sp;
  if (deep && u.kind !== 'pond') { // 河水把人往下游帶一點（OSM 水道的方向就是水流方向）
    let ux = 0, uz = 0; if (u.t === 1) { const L = Math.hypot(u.bx - u.ax, u.bz - u.az) || 1; ux = (u.bx - u.ax) / L; uz = (u.bz - u.az) / L; }
    else { const a = W.flowUV(u, p.x, p.z), b = a && W.flowUV(u, p.x + 1, p.z), c = a && W.flowUV(u, p.x, p.z + 1); if (b && c) { ux = b[0] - a[0]; uz = c[0] - a[0]; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L; } }
    const fl = u.kind === 'river' ? 0.32 : 0.22; vx += ux * fl; vz += uz * fl; sw.fx = ux; sw.fz = uz;
  }
  const nx = p.x + vx * dt, nz = p.z + vz * dt, r = probe(nx, nz, sw);
  if (r && r.stair) { // 碰到親水階梯：站上去（下一格開始照一般走路，走上岸）
    p.x = nx; p.z = nz; p.y = Math.max(r.stair.y, p.y); exitSwim(p); ring(p.x, p.z, sw.wy, 1.1, 0.5, false, 1.2); S.stairOut = (S.stairOut || 0) + 1; return true;
  }
  if (r) { p.x = nx; p.z = nz; }
  else { const rx = probe(nx, p.z, sw), rz = probe(p.x, nz, sw); if (rx && !rx.stair) p.x = nx; else if (rz && !rz.stair) p.z = nz; }
  aabbPush(p, R);
  if (m > 0) p.yaw = U.angLerp(p.yaw, Math.atan2(dx, dz), (deep ? 5 : 12) * dt);
  p.speed = sp; sw.k = U.lerp(sw.k, m > 0 ? 1 : 0, Math.min(1, dt * 3));
  if (deep) { sw.sink = Math.max(0, sw.sink - dt * 1.4); p.y = U.lerp(p.y, sw.wy - 1.45 - sw.sink, Math.min(1, dt * 5)); } else p.y = sw.by;
  p.vy = 0; p.jumpT = undefined; p.wet = 1;
  if (p.energy !== undefined) p.energy = Math.max(0, p.energy - dt * (sp > 2 ? 0.05 : deep ? 0.02 : 0.005)); // 游泳很累
  if (p.clean !== undefined && u.kind !== 'pond') p.clean = Math.max(0, p.clean - dt * 0.05);    // 溪水不太乾淨
  sw.rip -= dt; if (sw.rip <= 0) { sw.rip = m > 0 ? (deep ? 0.6 : 0.45) : 1.7; ring(p.x + Math.sin(p.yaw) * (deep ? 0.45 : 0), p.z + Math.cos(p.yaw) * (deep ? 0.45 : 0), sw.wy, m > 0 ? 1.4 : 0.9, m > 0 ? 0.55 : 0.35, false, 1.4); if (m > 0 && deep && Sfx.noise) Sfx.noise(0.22, 0.05, 1500, 'lowpass'); }
  sw.hint -= dt; if (sw.hint <= 0) { sw.hint = 0.2; sw.ct = climbTarget(p, sw); }
  if (!busy && Input.hit('Space')) {
    const ct = climbTarget(p, sw);
    if (ct) { p.vault = ct; exitSwim(p); p.y = ct.y0; ring(p.x, p.z, sw.wy, 1.3, 0.6, false, 1.3); S.climbs = (S.climbs || 0) + 1; return true; } // 爬上矮岸（用翻牆的動作）
    if (deep) sw.sink = -0.18; // 往上一竄
  }
  UI.prompt(G.busy ? '' : sw.ct ? '[空白鍵] 爬上岸' : deep ? '游泳中　（游到親水階梯就能上岸）' : '');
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
/* main.js updateFoot 一開始呼叫：回傳 true 表示這一格由游泳處理 */
S.foot = function (dt, busy) {
  const p = P();
  if (p.vault && p.vault.water) { vaultStep(p, p.vault, dt); return true; }
  if (p.wfall) { fallStep(p, dt); return true; }
  if (p.swim) return swimStep(p, dt, busy);
  return stairToWater(p, busy);
};
/* main.js syncPlayer：游泳時的姿勢（整個人前傾、只露出頭；不動時直立踩水） */
S.sync = function (g, dt) {
  const p = P(), sw = p.swim; if (!sw || !sw.deep) return false;
  p.phase += dt * (sw.k > 0.2 ? 3.6 * Math.max(0.8, p.speed / 1.6) : 2.2);
  E.pose(p.h, { phase: p.phase, swim: sw.k, habit: false });
  const sc = (p.look && p.look.scale) || 1, pitch = U.lerp(0.14, 1.2, sw.k), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), back = 0.8 * sc * Math.sin(pitch);
  const bob = Math.sin(G.t * 2.1 + p.phase * 0.5) * 0.03 * (1 - sw.k * 0.5);
  g.rotation.order = 'YXZ'; g.rotation.set(pitch, p.yaw, 0);
  g.position.set(p.x - fx * back, sw.wy + 0.1 - 1.6 * sc * Math.cos(pitch) + bob - sw.sink, p.z - fz * back);
  p.eyeDrop = 0;
  return true;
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
