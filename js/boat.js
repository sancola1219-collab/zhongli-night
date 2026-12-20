'use strict';
/* 快艇（玩家要求：「新增快艇，快艇上有機槍和導彈」「細節不要忘了」）
   - 開：WASD（手機左搖桿），空白鍵急停；起步船頭翹起、快了壓平、轉彎往內傾；尾流、側噴水、水珠（boatfx.js）。
   - 武器：船頭雙管機槍跟著準心轉（左鍵），船尾左右各兩枚導彈（右鍵／X）：鎖定框變紅會自己追目標，沒鎖定就飛向準心。打到水會有水柱。
   - 上下船有完整動作：跨過船邊、走到駕駛座坐下；下船會看旁邊是碼頭、階梯、矮岸還是水面。水裡也能從船邊爬上來。坐著時兩手真的握在方向盤上。
   - 撞到岸、橋墩、碼頭、別的船會停下來並受損：冒煙 → 起火 → 沉船，人掉進水裡。
   - 開得到的地方：河、圳、埤塘；上不了岸、進不了排水溝，橋下太低也過不去。
   - 碼頭（boatdock.js）、自己的快艇（equip.js，數字列的 =）、地圖標示、存檔也在這裡接。 */
(function () {
const W = G.world, E = G.ent, MD = G.models, FX = G.fx, A = G.arms, BM = G.boatMdl, DK = G.docks, BF = G.boatFx, S = G.swim, PP = G.people;
if (!W || !W.ready || !E || !A || !BM || !DK || !BF || !S) return;
const B = G.boat = { lock: null, fp: false, stats: { mg: 0, mis: 0, water: 0, bank: 0, hits: 0, crash: 0, sunk: 0, board: 0, leave: 0 }, msl: [] };
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, P = () => G.player, mob = () => !!(G.touch && G.touch.on), cl = U.clamp, lp = U.lerp, sm = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, ZERO = { thr: 0, st: 0, hb: false };
const SPEC = E.VSPEC.boat = { len: 6.9, wid: 2.3, max: 21, acc: 7.5, turn: 1, hp: 900, r: 1.1, name: '快艇', boat: true, mass: 3, brk: 4, cam: 9.4, camY: 1.6, armor: 1.6 };
const { HX, WH, CK, TUR, LAUNCH, MOT, PROP, LIGHT } = BM, SOLE = CK.sole, GUN = 0.53, SEAT = { y: 0.27, z: -0.045 }; // SEAT：坐著時髖關節的位置
const BEAM = 1.15;

/* ================= 模型接到遊戲的車輛系統 ================= */
const m0 = { geo: MD.vehGeo, glass: MD.glassGeo, drv: MD.driverGeo, info: MD.vehInfo, top: MD.carTop }, INFO = { wheels: [], roof: 1.2, glass: false }, SCH = BM.schemes;
let EMPTY = null; const empty = () => EMPTY || (EMPTY = (() => { const b = new Batch(); b.box(0, -50, 0, 0.001, 0.001, 0.001, { color: 0 }); return b.geo(); })());
const schOf = c => { const i = SCH.findIndex(s => s.id === c); return i >= 0 ? i : typeof c === 'number' && c < SCH.length ? c : 0; };
MD.vehGeo = function (t, c, o) { return t === 'boat' ? BM.hullGeo(schOf(c), mob() || (o && o.lod) ? 0 : 1, !!(o && o.wreck)) : m0.geo.apply(this, arguments); };
MD.glassGeo = function (t) { return t === 'boat' ? empty() : m0.glass.apply(this, arguments); };
MD.driverGeo = function (t) { return t === 'boat' ? empty() : m0.drv.apply(this, arguments); }; // 駕駛座上坐的是玩家真正的人物模型，不是替代人
MD.vehInfo = function (t) { return t === 'boat' ? INFO : m0.info.apply(this, arguments); };
MD.carTop = function (t) { return t === 'boat' ? -1e9 : m0.top.apply(this, arguments); };                                        // 不能從旁邊跳到船頂上

const TX = {}; const cvs = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif', NAMES = ['溪龍', '白鷺', '黑鯨', '翠鳥'];
const nameTex = s => TX['n' + s] || (TX['n' + s] = cvs(768, 104, (x, w, h) => { x.textBaseline = 'middle'; x.fillStyle = ['#f2efe6', '#f4ead8', '#e9e6cf', '#fdfdf8'][s % 4]; x.font = 'italic 900 88px ' + FONT; x.fillText(NAMES[s % 4] + '號', 18, h / 2 + 2); x.font = 'italic 800 66px "Arial Black",Arial,' + FONT; x.fillStyle = ['#ff8a3a', '#f7cf4a', '#e8c63a', '#ffffff'][s % 4]; x.fillText('CL-' + (27 + s * 13), 400, h / 2 + 8); }));
const dialTex = () => TX.dial || (TX.dial = cvs(512, 216, (x, w, h) => {
  x.fillStyle = '#0b0e10'; x.fillRect(0, 0, w, h); const dial = (cx, r, n, max, red, un) => { const g = x.createRadialGradient(cx, 108, r * 0.2, cx, 108, r); g.addColorStop(0, '#1c242a'); g.addColorStop(1, '#07090a'); x.fillStyle = g; x.beginPath(); x.arc(cx, 108, r, 0, 7); x.fill(); x.strokeStyle = '#b9c2c7'; x.lineWidth = 5; x.stroke(); x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i <= n * 5; i++) { const a = Math.PI * (0.75 + 1.5 * i / (n * 5)), b = i % 5 === 0, c = Math.cos(a), s = Math.sin(a); x.strokeStyle = i / (n * 5) > red ? '#ff5038' : '#eef5f7'; x.lineWidth = b ? 4 : 2; x.beginPath(); x.moveTo(cx + c * r * 0.9, 108 + s * r * 0.9); x.lineTo(cx + c * r * (b ? 0.74 : 0.82), 108 + s * r * (b ? 0.74 : 0.82)); x.stroke(); if (b) { x.fillStyle = '#dff1f7'; x.font = '700 18px Arial'; x.fillText(String(Math.round(max * i / (n * 5))), cx + c * r * 0.57, 108 + s * r * 0.57); } } x.fillStyle = '#7fc9e6'; x.font = '700 15px Arial'; x.fillText(un, cx, 108 + r * 0.62); };
  dial(126, 96, 8, 80, 0.9, 'km/h'); dial(386, 96, 7, 7, 0.8, 'rpm×1000'); x.fillStyle = '#0f1c22'; x.fillRect(232, 60, 48, 96); x.strokeStyle = '#5b6a72'; x.lineWidth = 2; x.strokeRect(232, 60, 48, 96); x.fillStyle = '#42e07a'; for (let i = 0; i < 6; i++) x.fillRect(239, 141 - i * 15, 34, 10); x.fillStyle = '#9fb4be'; x.font = '700 13px Arial'; x.fillText('FUEL', 256, 48); }));
const flashTex = () => TX.flash || (TX.flash = cvs(128, 128, x => { x.translate(64, 64); const g = x.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,226,140,.95)'); g.addColorStop(0.6, 'rgba(255,130,40,.4)'); g.addColorStop(1, 'rgba(255,80,10,0)'); x.fillStyle = g; for (let i = 0; i < 9; i++) { x.save(); x.rotate(i / 9 * 6.283 + (i % 2) * 0.2); x.beginPath(); x.moveTo(0, -11); x.quadraticCurveTo(30, -7, 38 + (i * 13 % 23), 0); x.quadraticCurveTo(30, 7, 0, 11); x.fill(); x.restore(); } x.beginPath(); x.arc(0, 0, 20, 0, 7); x.fill(); }));
const glowTex = () => TX.glow || (TX.glow = cvs(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
const beamTex = () => TX.beam || (TX.beam = cvs(128, 128, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = 1 - j / h, u = (i / w - 0.5) * 2 / (0.25 + 0.75 * v), a = Math.max(0, 1 - u * u) * Math.pow(Math.max(0, 1 - v), 0.8) * sm(0, 0.12, v) * 255, q = (j * w + i) * 4; im.data[q] = im.data[q + 1] = im.data[q + 2] = 255; im.data[q + 3] = a; } x.putImageData(im, 0, 0); }));
const MT = {}; const mats = () => {
  if (MT.ok) return MT; MT.ok = true; MT.glass = new THREE.MeshStandardMaterial({ color: 0xc4e0e6, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }); MT.mask = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide }); MT.dial = new THREE.MeshBasicMaterial({ map: dialTex() }); MT.needle = new THREE.MeshBasicMaterial({ color: 0xff4a24, toneMapped: false, side: THREE.DoubleSide });
  MT.flash = new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }); MT.name = SCH.map((s, i) => new THREE.MeshStandardMaterial({ map: nameTex(i), transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  MT.glow = [0xff2a1a, 0x20ff60, 0xfff4dc].map(c => new THREE.SpriteMaterial({ map: glowTex(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 })); MT.beam = new THREE.MeshBasicMaterial({ map: beamTex(), color: 0xfff0d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide });
  return MT;
};
/* 在船殼上裝零件：玻璃、方向盤、拉桿、馬達、螺旋槳、砲塔、導彈、船名、儀表、燈 */
function deco(v) {
  const g = v.g, M = G.mat.pbr, m = mats(), Q = mob() ? 0 : 1, s = schOf(v.color), T = v.bt = { vx: 0, vz: 0, yr: 0, thr: 0, st: 0, rpm: 0, pitch: 0, roll: 0, heave: 0, wk: 0, wy: v.y, ph: Math.random() * 9, rk: 0, rkV: 0, gy: 0, ge: 0.02, cd: 0, mcd: 0, rec: 0, brl: 1, mis: [], bt: 0, near: [], mid: [], Q, s, spT: 0, sink: 0 };
  const add = (geo, mat, par, lst) => { const o = new THREE.Mesh(geo, mat); (par || g).add(o); if (lst) lst.push(o); return o; };
  T.mask = add(BM.maskGeo(), m.mask); T.mask.renderOrder = 60;                                   // 不透明的東西都畫完之後，先把船艙開口的深度填上，水面就不會畫進船裡
  T.glass = add(BM.glassGeo(Q), m.glass, g, T.mid); T.glass.renderOrder = 6;
  T.wheel = add(BM.wheelGeo(Q), M, g, T.near); T.wheel.position.set(WH.x, WH.y, WH.z); T.wheel.rotation.x = WH.tilt; T.lev = [-0.755, -0.725].map(x => { const o = add(BM.leverGeo(), M, g, T.near); o.position.set(x, 0.475, 0.36); return o; });
  T.mot = MOT.map(q => { const o = add(BM.motorGeo(Q, s), M, g, T.mid); o.position.set(q[0], q[1], q[2]); o.castShadow = true; const pr = add(BM.propGeo(Q), M, o, T.near); pr.position.set(PROP[0], PROP[1], PROP[2]); o.userData.prop = pr; return o; });
  T.tur = add(BM.yawGeo(Q), M, g, T.mid); T.tur.position.set(TUR.x, TUR.y, TUR.z); T.tur.castShadow = true; T.gun = add(BM.gunGeo(Q), M, T.tur); T.gun.position.set(0, TUR.py, TUR.pz); T.gun.castShadow = true;
  T.fl = [1, -1].map(q => { const o = new THREE.Group(); o.position.set(q * TUR.dx, 0, TUR.mz); for (let i = 0; i < 2; i++) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.3), m.flash); pl.position.z = 0.24; pl.rotation.set(i ? Math.PI / 2 : 0, Math.PI / 2, 0); pl.renderOrder = 7; o.add(pl); } const st = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), m.flash); st.position.z = 0.04; st.renderOrder = 7; o.add(st); o.visible = false; T.gun.add(o); return o; });
  for (let i = 0; i < 4; i++) { const q = LAUNCH.tube(i), o = add(BM.missileGeo(Q), M, g, T.mid); o.position.set(q[0], q[1], q[2]); o.rotation.set(-LAUNCH.el, Math.PI, 0); T.mis.push({ m: o, t: 0, q }); }
  for (const sd of [1, -1]) { const o = add(BM.decalGeo(sd, 0.07, 0.39, 0.53, 0.9), m.name[s % m.name.length], g, T.mid); o.renderOrder = 1; }
  T.dash = add(new THREE.PlaneGeometry(0.275, 0.116), m.dial, g, T.near); T.dash.position.set(HX, 0.634, 0.6615); T.dash.rotation.set(0.1, Math.PI, 0, 'YXZ');
  T.ndl = [-0.07, 0.07].map(x => { const o = new THREE.Group(); o.position.set(x, 0, 0.002); const n = new THREE.Mesh(new THREE.PlaneGeometry(0.038, 0.0032), m.needle); n.position.x = 0.015; o.add(n); T.dash.add(o); return o; });
  T.lamps = [LIGHT.port, LIGHT.star, LIGHT.stern].map((q, i) => { const o = new THREE.Sprite(m.glow[i]); o.position.set(q[0], q[1], q[2]); o.scale.setScalar(i === 2 ? 0.8 : 0.62); o.renderOrder = 7; g.add(o); return o; });
  T.beam = add(new THREE.PlaneGeometry(11, 26), m.beam, null); T.beam.rotation.x = -Math.PI / 2; T.beam.renderOrder = 4; g.remove(T.beam); T.beam.visible = false; G.scene.add(T.beam);
  T.line = BF.line(); g.add(T.line); T.line.position.y = 0.02;
  T.tail = [T.glass]; return T;
}
/* 放一艘船：wy＝水面高度 */
B.spawn = function (x, z, yaw, o) {
  o = o || {}; const u = W.waterUnitAt(x, z), v = E.spawnVehicle('boat', x, z, yaw || 0, { fuel: 1, color: o.sch === undefined ? Math.floor(Math.random() * SCH.length) : o.sch % SCH.length });
  v.y = u ? u.wy : 0; v.keep = true; v.stolen = true; v.vdir = v.yaw; deco(v); place(v, 0); return v;
};
B.reset = v => { const T = v.bt; if (!T) return; const u = W.waterUnitAt(v.x, v.z); v.y = u ? u.wy : v.y; Object.assign(T, { vx: 0, vz: 0, yr: 0, thr: 0, st: 0, pitch: 0, roll: 0, rk: 0, rkV: 0, wy: v.y }); v.burn = 0; if (T.wake) T.wake.p.length = 0; place(v, 0); };

/* ================= 船可以在哪裡：水、橋下夠高、沒有橋墩、碼頭 ================= */
const CLEAR = 1.22, OUT = []; // OUT：船身外圍的取樣點（沿船長、左右）
for (const t of [0, 0.16, 0.33, 0.5, 0.66, 0.8, 0.91]) for (const s of [1, -1]) OUT.push([s * (BM.beam(t) + 0.06), BM.zOf(t)]); OUT.push([0, BM.zOf(1) + 0.05], [0.4, -3.6], [-0.4, -3.6]);
function okAt(x, z, wy) {
  const u = W.waterUnitAt(x, z); if (!u || u.kind === 'drain' || Math.abs(u.wy - wy) > 0.08) return false;
  const c = W.inCorr(x, z, 0.1); if (c && -0.85 - wy < CLEAR) return false;
  const sa = W.stairAt(x, z); if (sa && sa.y > wy - 0.5) return false; if (DK.at(x, z, 0.04)) return false;
  const a = W.grid.get(W.key(Math.floor(x / W.CELL), Math.floor(z / W.CELL))); if (a) for (const q of a) if (q.h < 0.05 && x > q.x0 - 0.1 && x < q.x1 + 0.1 && z > q.z0 - 0.1 && z < q.z1 + 0.1) return false; // 橋墩
  return true;
}
B.okAt = okAt;
const BAD = []; function badPts(x, z, yaw, wy) { const s = Math.sin(yaw), c = Math.cos(yaw); BAD.length = 0; for (const q of OUT) { const px = x + c * q[0] + s * q[1], pz = z - s * q[0] + c * q[1]; if (!okAt(px, pz, wy)) BAD.push([px, pz]); } return BAD.length; }
B.fits = (x, z, yaw, m) => { const u = W.waterUnitAt(x, z); if (!u || u.kind === 'drain') return null; if (badPts(x, z, yaw, u.wy)) return null; if (m) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; if (!okAt(x + Math.sin(a) * m, z + Math.cos(a) * m, u.wy)) return null; } return u; };
function wallN(pts, x, z, wy) { // 撞到的地方，牆在哪個方向
  let nx = 0, nz = 0; for (const p of pts) { let ex = 0, ez = 0; for (let i = 0; i < 8; i++) { const a = i * 0.7854, dx = Math.sin(a), dz = Math.cos(a); if (!okAt(p[0] + dx * 0.7, p[1] + dz * 0.7, wy)) { ex += dx; ez += dz; } } const l = Math.hypot(ex, ez); if (l < 0.5) { ex = p[0] - x; ez = p[1] - z; } const m = Math.hypot(ex, ez) || 1; nx += ex / m; nz += ez / m; }
  const l = Math.hypot(nx, nz); return l > 1e-3 ? [nx / l, nz / l] : null;
}
function crash(v, vn, x, z, what) {
  const T = v.bt; if (vn < 1.6 || T.crT > G.t) return; T.crT = G.t + 0.35; B.stats.crash++; B.lastCrash = { vn, what, t: G.t }; const man = v.driver === 'player';
  Sfx.crash(Sfx.vol(v.x, v.z) * Math.min(1, vn / 9)); Sfx.tone(70, 0.22, 0.2 * Math.min(1, vn / 8), 'sine', 40); if (man) G.shake = Math.max(G.shake, Math.min(0.8, vn / 14)); T.rkV += (Math.random() < 0.5 ? -1 : 1) * vn * 0.06; T.pitchV = (T.pitchV || 0) + vn * 0.04;
  for (let i = 0; i < 10 + vn * 2; i++) BF.drop(x, T.wy + 0.1, z, U.rand(-2, 2), U.rand(1, 2 + vn * 0.3), U.rand(-2, 2), U.rand(0.015, 0.04), T.wy); if (vn > 4) { FX.part(x, T.wy + 0.4, z, 'spark', 6, 3); E.damageVeh(v, (vn - 3) * 15, false); }
}
/* 往前走一步：分小段，撞到就沿著牆滑、彈開一點、船頭被推開 */
function move(v, dt) {
  const T = v.bt, wy = T.wy, sp = Math.hypot(T.vx, T.vz), n = Math.max(1, Math.ceil(Math.max(sp, Math.abs(T.yr) * 3) * dt / 0.22)), h = dt / n;
  for (let i = 0; i < n; i++) {
    const ox = v.x, oz = v.z, oy = v.yaw, was = badPts(ox, oz, oy, wy); let x = ox + T.vx * h, z = oz + T.vz * h, yaw = oy + T.yr * h; const now = badPts(x, z, yaw, wy);
    if (!now || (was && now < was)) { v.x = x; v.z = z; v.yaw = yaw; continue; }
    const pts = BAD.slice(0, 6), N = wallN(pts, x, z, wy); if (!N) { T.vx *= -0.2; T.vz *= -0.2; T.yr = 0; break; }
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[1] / pts.length; } const vn = T.vx * N[0] + T.vz * N[1];
    if (vn > 0) { crash(v, vn, cx, cz, DK.at(cx, cz, 0.3) ? 'dock' : W.inCorr(cx, cz, 0.5) ? 'bridge' : 'bank'); T.vx -= N[0] * vn * 1.22; T.vz -= N[1] * vn * 1.22; T.vx *= 0.985; T.vz *= 0.985; const rx = cx - x, rz = cz - z; T.yr += cl((rz * -N[0] - rx * -N[1]) * 0.09 * Math.min(6, vn + 0.6), -1.1, 1.1); } // 力矩：船頭擦到牆會被推開
    let ok = false; for (let k = 1; k <= 7 && !ok; k++) for (const yw of [yaw, oy]) { const tx = x - N[0] * 0.07 * k, tz = z - N[1] * 0.07 * k, b = badPts(tx, tz, yw, wy); if (!b || (was && b <= was)) { v.x = tx; v.z = tz; v.yaw = yw; ok = true; break; } }
    if (!ok) { T.vx *= 0.3; T.vz *= 0.3; T.yr *= 0.3; break; }
  }
}
const CIR = [[-2.3, 1.05], [-0.8, 1.12], [0.8, 1.1], [2.2, 0.78], [3.15, 0.35]];
function boats(v) { // 跟別的船
  for (const o of G.vehicles) {
    if (o === v || !o.bt || o.removed || o.dead || Math.abs(o.y - v.y) > 0.3 || Math.abs(o.x - v.x) > 8 || Math.abs(o.z - v.z) > 8) continue; let best = 0, n = null; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), s2 = Math.sin(o.yaw), c2 = Math.cos(o.yaw);
    for (const a of CIR) for (const b of CIR) { const dx = o.x + s2 * b[0] - v.x - s * a[0], dz = o.z + c2 * b[0] - v.z - c * a[0], d = Math.hypot(dx, dz), pen = a[1] + b[1] - d; if (pen > best && d > 1e-3) { best = pen; n = [dx / d, dz / d, v.x + s * a[0], v.z + c * a[0]]; } }
    if (!n) continue; const T = v.bt, R = o.bt, rel = (T.vx - R.vx) * n[0] + (T.vz - R.vz) * n[1], q = { x: v.x - n[0] * best * 0.6, z: v.z - n[1] * best * 0.6 }; if (!badPts(q.x, q.z, v.yaw, T.wy)) { v.x = q.x; v.z = q.z; } else best *= 1.8; if (!badPts(o.x + n[0] * best * 0.4, o.z + n[1] * best * 0.4, o.yaw, R.wy)) { o.x += n[0] * best * 0.4; o.z += n[1] * best * 0.4; }
    if (rel > 0) { T.vx -= n[0] * rel * 0.62; T.vz -= n[1] * rel * 0.62; R.vx += n[0] * rel * 0.5; R.vz += n[1] * rel * 0.5; R.yr += cl(((n[2] - o.x) * n[1] - (n[3] - o.z) * n[0]) * -0.05 * rel, -0.8, 0.8); R.rkV += 0.08 * rel; crash(v, rel, n[2] + n[0], n[3] + n[1], 'boat'); if (rel > 4) E.damageVeh(o, (rel - 3) * 15, v.driver === 'player'); }
  }
}

/* ================= 開船 ================= */
function phys(v, thr, st, hb, dt) {
  const T = v.bt, s = Math.sin(v.yaw), c = Math.cos(v.yaw), M = SPEC.max; { const k = T.yr * dt * 0.62 * sm(1, 5, Math.abs(T.u || 0)) * (hb ? 0.3 : 1), ck = Math.cos(k), sk = Math.sin(k), ox = T.vx, oz = T.vz; T.vx = ox * ck + oz * sk; T.vz = oz * ck - ox * sk; } /* 船底的稜線咬住水：船頭轉，行進方向跟著轉，只有一部分變成側滑 */ let u = T.vx * s + T.vz * c, lat = T.vx * c - T.vz * s; const au = Math.abs(u), pl = sm(6.5, 12.5, au); T.u = u;
  T.thr += cl(thr - T.thr, -4.2 * dt, 2.6 * dt); T.st += cl(st - T.st, -4.5 * dt, 4.5 * dt); const th = T.thr;
  let a = 0; if (th > 0) a += th * SPEC.acc * (u < 0 ? 1.4 : 1 - 0.22 * sm(3, 6, au) * (1 - pl)); else if (th < 0) a += u > 0.8 ? th * 5.5 : th * 3.2 * Math.max(0, 1 + u / 5);
  const drag = SPEC.acc * Math.pow(au / M, 1.7) * (0.42 + 0.58 * Math.abs(th)) + 0.13 * au * (1 - Math.abs(th)) + (au < 1.2 ? 0.32 * au : 0) + (hb ? 6.5 * Math.min(1, au / 2) : 0); u += a * dt; u -= Math.sign(u) * Math.min(Math.abs(u), drag * dt);
  const grip = au < 0.3 ? 2.6 : 1.5 + 0.5 * pl; lat *= Math.exp(-dt * (hb ? 0.8 : grip));
  const bite = Math.min(1, au / 3 + Math.abs(th) * 0.42), rate = au < 8 ? lp(0.5, 1.2, au / 8) : lp(1.2, 0.92, (au - 8) / 13), yt = -T.st * rate * bite * (u < -0.4 ? -0.8 : 1) * (hb ? 1.25 : 1); T.yr += (yt - T.yr) * Math.min(1, dt * 3.4); u -= Math.sign(u) * Math.min(Math.abs(u), Math.abs(T.yr) * au * 0.045 * dt);
  T.vx = s * u + c * lat; T.vz = c * u - s * lat; if (au < 0.02 && Math.abs(lat) < 0.02 && !th) T.vx = T.vz = 0; if (Math.abs(T.yr) < 1e-3) T.yr = 0;
  T.a = lp(T.a || 0, (u - (T.u0 === undefined ? u : T.u0)) / Math.max(dt, 1e-3), Math.min(1, dt * 5)); T.u0 = u; T.pl = pl;
  if (T.vx || T.vz || T.yr) { move(v, dt); boats(v); } const nu = T.vx * Math.sin(v.yaw) + T.vz * Math.cos(v.yaw); v.speed = nu; v.vdir = Math.atan2(T.vx, T.vz); if (nu < 0 && Math.abs(nu) > 0.2) v.vdir += Math.PI; v.yawRate = T.yr; v.fuel = 1; v.steer = T.st;
  const on = v.driver === 'player'; T.rpm = lp(T.rpm, on ? 0.16 + Math.abs(th) * (0.62 + 0.22 * pl) : 0, Math.min(1, dt * (on ? 4 : 1.5))); T.wk = lp(T.wk, cl(Math.abs(th) * 0.95 + au * 0.028, 0, 1) * (on || au > 1 ? 1 : 0), Math.min(1, dt * 4));
}
/* 船身姿態和每個會動的零件 */
const _e = new THREE.Euler(), _m = new V3(), _c = new V3(), _d = new V3(), _q = new Q4();
function place(v, dt) {
  const T = v.bt, g = v.g, k = r => Math.min(1, dt * r), au = Math.abs(T.u || 0), pl = T.pl || 0, hump = Math.exp(-Math.pow((au - 6) / 3.2, 2)) * Math.max(0, Math.min(1, T.thr + 0.25)), t = G.t + T.ph;
  const pit = -(hump * 0.145 + pl * 0.052 + cl((T.a || 0) * 0.0085, -0.085, 0.07)) + (T.u < -0.5 ? 0.03 : 0), rol = cl(-T.yr * Math.min(T.u || 0, 19) * 0.0195, -0.36, 0.36), chop = pl * (Math.sin(t * 7.3) * 0.6 + Math.sin(t * 11.9 + 1) * 0.4);
  T.pitchV = (T.pitchV || 0) * Math.exp(-dt * 4); T.pitch = lp(T.pitch, pit + T.pitchV, k(3.2)); T.roll = lp(T.roll, rol, k(4)); T.rkV += (-T.rk * 16 - T.rkV * 1.9) * Math.min(dt, 0.04); T.rk = cl(T.rk + T.rkV * Math.min(dt, 0.04), -0.2, 0.2); T.heave = lp(T.heave, pl * 0.1 + hump * 0.04, k(2.5));
  const calm = 1 - 0.75 * pl, y = T.wy + T.heave + (Math.sin(t * 1.25) * 0.02 + Math.sin(t * 0.77 + 2) * 0.014) * calm + chop * 0.014; g.position.set(v.x, y, v.z); g.rotation.set(T.pitch + (Math.sin(t * 0.93) * 0.007 + Math.sin(t * 1.51 + 1) * 0.004) * calm + chop * 0.0055, v.yaw, T.roll + T.rk + (Math.sin(t * 1.07 + 3) * 0.013 + Math.sin(t * 0.61) * 0.007) * calm); v.y = T.wy;
  for (const m of T.mot) { m.rotation.set(0, T.st * 0.42, 0); m.userData.prop.rotation.z += dt * T.rpm * 60 * (T.thr < -0.05 ? -1 : 1); } T.wheel.rotation.z = T.st * 1.9; for (const l of T.lev) l.rotation.x = T.thr * 0.62 - 0.05;
  T.tur.rotation.y = T.gy; T.gun.rotation.x = -T.ge; T.rec = Math.max(0, T.rec - dt * 16); T.gun.position.z = TUR.pz - T.rec * 0.035;
  const rpm = T.rpm * 7, kmh = au * 3.6, A0 = Math.PI * 1.25; T.ndl[0].rotation.z = A0 - Math.PI * 1.5 * Math.min(1, kmh / 80); T.ndl[1].rotation.z = A0 - Math.PI * 1.5 * Math.min(1, rpm / 7 + (T.rpm > 0.05 ? Math.sin(t * 31) * 0.004 : 0));
  T.line.visible = !v.dead && Math.abs(T.pitch) < 0.045 && au < 4 && g.visible;
}
const nearPl = v => { const c = G.camera ? G.camera.position : P(); return Math.hypot(v.x - c.x, v.z - c.z); };
/* 遠近：遠的把小零件收掉 */
function lod(v) { const T = v.bt, d = nearPl(v), n = d < 26, m = d < 95 && g0(v); if (T.ln !== n) { T.ln = n; for (const o of T.near) o.visible = n; } if (T.lm !== m) { T.lm = m; for (const o of T.mid) o.visible = m; for (const q of T.mis) q.m.visible = m && q.t <= 0; } const q = mob() || d > 34 ? 0 : 1; if (q !== T.Q && !v.dead) { T.Q = q; T.glass.geometry = BM.glassGeo(q); T.wheel.geometry = BM.wheelGeo(q); for (const o of T.mot) { o.geometry = BM.motorGeo(q, T.s); o.userData.prop.geometry = BM.propGeo(q); } T.tur.geometry = BM.yawGeo(q); T.gun.geometry = BM.gunGeo(q); for (const o of T.mis) o.m.geometry = BM.missileGeo(q); v.g.geometry = BM.hullGeo(T.s, q, false); } }
const g0 = v => v.g.visible;
/* 水花：尾流、側噴水、船頭和螺旋槳的水珠 */
function water(v, dt) {
  const T = v.bt, au = Math.abs(T.u || 0), vis = v.g.visible, far = nearPl(v); if (vis && far < 170 && (au > 0.6 || T.wk > 0.12) && !T.wake && !v.dead) T.wake = new BF.Wake(v); if (T.wake) T.wake.add(dt, T.wk);
  const hard = sm(3.5, 13, T.u || 0), tl = cl((T.roll || 0) / 0.34, -1, 1); if (hard > 0.02 && vis && far < 120 && !v.dead) { if (!T.spray) { T.spray = BF.spray(); v.g.add(T.spray); } const q = T.spray.material.uniforms; q.kL.value = hard * cl(0.74 + tl * 0.6, 0.12, 1.3); q.kR.value = hard * cl(0.74 - tl * 0.6, 0.12, 1.3); q.uP.value = T.pl || 0; q.uS.value = cl(au / 12, 0.3, 1.8); T.spray.visible = true; } else if (T.spray) T.spray.visible = false;
  if (!vis || far > 60 || v.dead) return; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), at = (lx, lz) => [v.x + c * lx + s * lz, v.z - s * lx + c * lz], N = mob() ? 0.45 : 1;
  const tail = sm(8, 15, T.u || 0); T.spT += dt * (hard * 210 * N + T.wk * (80 + 150 * tail) * N); let n = Math.min(22, Math.floor(T.spT)); T.spT -= Math.floor(T.spT);
  while (n-- > 0) { if (Math.random() < hard * 210 / (hard * 210 + T.wk * (80 + 150 * tail) + 1e-6)) { const sd = Math.random() < 0.5 + tl * 0.33 ? 1 : -1, lz = U.rand(-2.2, 1.4 - 0.9 * (T.pl || 0)), p = at(sd * (BM.beam(BM.tOf(lz)) * 0.93), lz), o = U.rand(1.4, 4.2) * (0.5 + hard * 0.7); BF.drop(p[0], T.wy + 0.12, p[1], T.vx * 0.5 + c * sd * o, U.rand(0.7, 2.9) * (0.5 + hard * 0.6), T.vz * 0.5 - s * sd * o, 0.009 + 0.026 * Math.pow(Math.random(), 2), T.wy, 0.85); }
    else { const p = at(U.rand(-0.6, 0.6), -3.35 - Math.random() * 0.5), b = U.rand(0.5, 3) * T.wk, up = U.rand(0.6, 2.6) * (0.4 + T.wk * 0.7) + tail * U.rand(0, 3.2); BF.drop(p[0], T.wy + 0.05, p[1], T.vx * 0.35 - s * b + U.rand(-0.8, 0.8), up, T.vz * 0.35 - c * b + U.rand(-0.8, 0.8), 0.009 + 0.026 * Math.pow(Math.random(), 2), T.wy, 0.85); } } /* tail：高速時馬達後面往上揚的水尾巴 */
  T.mT = (T.mT || 0) + dt * 70 * N * (hard > 0.3 ? hard : 0); while (T.mT > 0) { T.mT -= 1; const sd = Math.random() < 0.5 + tl * 0.33 ? 1 : -1, k = hard * cl(0.74 + sd * tl * 0.6, 0.12, 1.3), lz = U.rand(-2.9, 0.7), p = at(sd * (BM.beam(BM.tOf(lz)) * 0.95 + U.rand(0, 0.7) * k), lz); BF.white({ x: p[0], y: T.wy + 0.2, z: p[1], vx: T.vx * 0.72 + c * sd * U.rand(1, 3.2) * k, vy: U.rand(0.7, 2.6) * k, vz: T.vz * 0.72 - s * sd * U.rand(1, 3.2) * k, drag: 1.2, grav: 5.5, life: U.rand(0.3, 0.62), s0: 0.18, s1: U.rand(0.55, 1.05), a0: Math.min(0.9, 0.85 * k), a1: 0, c0: 0xf2f7f7, c1: 0xe4eeee, vr: U.rand(-2, 2), fadeIn: 0.1 }); } // 兩側一團團的白色水霧
  T.nT = (T.nT || 0) + dt * (14 + 50 * tail) * N * (T.wk > 0.3 ? T.wk : 0); while (T.nT > 0) { T.nT -= 1; const p = at(U.rand(-0.55, 0.55), -3.4), b = U.rand(0.5, 2.5); BF.white({ x: p[0], y: T.wy + 0.1, z: p[1], vx: T.vx * 0.45 - s * b, vy: U.rand(0.5, 1.3) + tail * U.rand(0.8, 3.4), vz: T.vz * 0.45 - c * b, drag: 1, grav: 7, life: U.rand(0.35, 0.8), s0: 0.22, s1: U.rand(0.6, 1.25), a0: 0.8, a1: 0, c0: 0xf2f7f7, c1: 0xe4eeee, vr: U.rand(-2, 2), fadeIn: 0.08 }); } // 馬達後面
}

/* ================= 每格（entities.js 的 updateVehicle 會呼叫） ================= */
B.step = function (v, dt) {
  const T = v.bt || deco(v); dt = Math.min(dt, 0.05); if (v.dead) { sinking(v, dt); return; } const man = v.driver === 'player', i = man && v.inp ? v.inp : ZERO, p = P();
  if (T.hold > G.t) { T.vx = T.vz = T.yr = 0; T.thr = T.st = 0; T.u = 0; T.a = 0; v.speed = 0; } else { const u = W.waterUnitAt(v.x, v.z); if (u && u.kind !== 'drain') T.wy = u.wy; if (man || T.vx || T.vz || T.yr || T.thr || T.rpm > 0.01) phys(v, v.burn > 0 ? 0 : i.thr, i.st, i.hb, dt); else { T.u = 0; T.a = 0; v.speed = 0; } }
  if (v.burn > 0) { v.burn -= dt; const q = local(v, U.rand(-0.5, 0.5), U.rand(-2.8, -1.6)); if (Math.random() < dt * 30) FX.part(q[0], T.wy + 0.9, q[1], 'fire', 1, 0.8); if (Math.random() < dt * 14) FX.part(q[0], T.wy + 1.3, q[1], 'smoke', 1, 0.7); if (v.burn <= 0) { sink(v); return; } }
  else if (v.hp < SPEC.hp * 0.45) { const bad = 1 - v.hp / (SPEC.hp * 0.45); if (Math.random() < dt * (3 + bad * 9)) { const q = local(v, U.rand(-0.4, 0.4), -2.9); FX.part(q[0], T.wy + 1.0, q[1], 'smoke', 1, 0.35 + bad * 0.3); } }
  T.cd -= dt; T.mcd -= dt; for (const q of T.mis) if (q.t > 0) { q.t -= dt; if (q.t <= 0) { q.m.visible = T.lm !== false; Sfx.vol(v.x, v.z) > 0.5 && man && Sfx.click(); } }
  for (const f of T.fl) if (f.visible && (f.userData.t -= dt) <= 0) f.visible = false;
  place(v, dt); lod(v); water(v, dt); if (man) { seat(v, dt); if (v !== p.veh) v.driver = null; } if (G.tickN % 3 === 0) night(v);
};
const local = (v, lx, lz) => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); return [v.x + c * lx + s * lz, v.z - s * lx + c * lz]; };
const toLoc = (v, x, z) => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw), ex = x - v.x, ez = z - v.z; return [ex * c - ez * s, ex * s + ez * c]; };
B.local = local; B.toLoc = toLoc;
function night(v) { const T = v.bt, n = 1 - (G.dayF === undefined ? 1 : G.dayF), on = !v.dead && (v.driver === 'player' ? n > 0.25 : n > 0.5) && v.g.visible; for (const l of T.lamps) l.visible = on; for (const m of MT.glow) m.opacity = cl(n * 1.2, 0, 1); const bm = v.driver === 'player' && n > 0.4 && !v.dead; T.beam.visible = bm; if (bm) { MT.beam.opacity = 0.34 * n; const q = local(v, 0, 16.5); T.beam.position.set(q[0], T.wy + 0.06, q[1]); T.beam.rotation.set(-Math.PI / 2, 0, v.yaw + Math.PI); } }

/* ================= 坐在駕駛座：姿勢、兩手握方向盤、第一人稱 ================= */
const LK = MD.LKEY;
Object.assign(LK, { // 關節值的順序同 models.js 的 LKEY
  helm: [-0.04, 0, 0, 0, -0.95, 0, 0.12, -0.95, 0, -0.12, -0.75, -0.75, -1.5, -1.5, 0.74, 0.74, 0.13, -0.13, 0, 0, 0.02, 0],      // 坐著開船：腿往前伸、踩在地板上
  bwA: [0.06, -0.08, 0, 0, 0.35, 0, 0.14, -0.4, 0, -0.14, -0.3, -0.45, -0.5, 0.3, 0.15, 0.4, 0.02, -0.02, 0, 0, 0.12, 0], bwB: [0.06, 0.08, 0, 0, -0.4, 0, 0.14, 0.35, 0, -0.14, -0.45, -0.3, 0.3, -0.5, 0.4, 0.15, 0.02, -0.02, 0, 0, 0.12, 0], // 走路的兩步
  bup: [0.3, 0, 0, 0, -0.5, 0, 0.75, -0.5, 0, -0.75, -0.35, -0.35, 0.1, -1.35, 0.15, 1.45, 0.05, -0.08, 0.04, 0, 0.25, 0],            // 一腳踩上船邊、張開手平衡
  bover: [0.2, 0, 0.06, 0, -0.3, 0, 0.95, -0.45, 0, -0.8, -0.3, -0.35, -1.1, -0.35, 1.25, 0.5, 0.12, -0.06, 0.02, 0, 0.3, 0],         // 另一腳跨過去
  bhang: [0.3, 0, 0, 0, -2.0, 0, 0.3, -2.0, 0, -0.3, -0.9, -0.9, 0.25, 0.4, 0.35, 0.6, 0.1, -0.1, 0, 0, -0.35, 0],                     // 抓住船邊，身體貼過去
  bpush: [0.95, 0, 0, 0, -0.5, 0, 0.35, -0.5, 0, -0.35, -0.5, -0.5, 0.45, 0.3, 0.2, 0.45, 0.08, -0.08, 0, 0, -0.45, 0],             // 手往下壓，上半身撐過船邊
  bknee: [1.05, 0, 0.08, -0.2, -0.6, 0, 0.35, -0.6, 0, -0.35, -0.4, -0.4, 0.5, -1.75, 0.35, 2.05, 0.06, -0.3, 0.06, 0, -0.4, 0],     // 右膝跨上船邊
  bdown: [0.32, 0, 0, -0.08, -0.9, 0, 0.3, -0.8, 0, -0.35, -0.4, -0.5, -0.5, -0.7, 0.95, 1.1, 0.08, -0.08, 0.03, 0, 0.25, 0],           // 踩進船艙
  bsit: [0.35, 0, 0, 0, -1.0, 0, 0.2, -1.0, 0, -0.2, -0.6, -0.6, -1.1, -1.1, 1.35, 1.35, 0.1, -0.1, 0, 0, 0.1, 0],                        // 往下坐到一半
});
const scaleOf = p => (p.look && p.look.scale) || 1, rootY = p => SEAT.y - 0.88 * scaleOf(p);
function seat(v, dt) {
  const p = P(), T = v.bt, h = LK.helm, g = p.h.g; if (p.veh !== v || p.dead) return; if (p.cur && p.cur !== 'fist') { p.btGun = p.cur; G.setWeapon('fist'); } // 兩手開船：槍先收起來，下船再拿出來
  const ly = cl(U.angDiff(v.yaw, G.cam ? G.cam.yaw : v.yaw), -1.1, 1.1); h[0] = 0.07 + cl(-(T.a || 0) * 0.012, -0.12, 0.14) - T.pitch * 0.4; h[1] = lp(h[1], ly * 0.1, 0.1); h[2] = lp(h[2], -T.roll * 0.55, 0.15); h[19] = lp(h[19], ly * 0.8, 0.12); h[20] = 0.02 + T.pitch * 0.5; h[21] = -T.roll * 0.35;
  v.g.updateMatrixWorld(true); g.visible = true; g.rotation.order = 'XYZ'; g.position.set(HX, rootY(p), SEAT.z).applyMatrix4(v.g.matrixWorld); g.quaternion.copy(v.g.quaternion); p.eyeDrop = 0; E.pose(p.h, { ledge: { a: 'helm', b: 'helm', u: 1 }, habit: false });
}
/* 兩手握住方向盤（真人骨架更新完之後才對準）；催油門、收油門時右手去推拉桿 */
const _M = new THREE.Matrix4(), _M2 = new THREE.Matrix4(), vv = () => new V3(), KS = [vv(), vv(), vv()];
B.hand = {}; let headB = null;
/* 手指包住方向盤的圈：從指根開始，每一節彎到碰到盤緣為止（每個人的手大小不同，算一次記起來） */
const ZAX = new V3(0, 0, 1), FA = {}, RIM = 0.0245;
const bend = (o, i, k, a) => { const b = o.f[i][k]; b.quaternion.copy(o.q0.get(b)).multiply(_q.setFromAxisAngle(ZAX, a * o.sign[i][k])); b.updateMatrixWorld(true); };
function wrapF(inst, S2, v, onRim) {
  const o = inst['tp' + S2], key = (inst.av.rig || inst.av.name) + S2; if (!o) return; let F = FA[key];
  if (!F && onRim) {
    const w = v.bt.wheel, p0 = vv(), p1 = vv(), q = vv(); w.updateWorldMatrix(true, false); const dist = () => { let m = 9; for (let s = 0; s <= 1.001; s += 0.25) { w.worldToLocal(q.copy(p0).lerp(p1, s)); m = Math.min(m, Math.hypot(Math.hypot(q.x, q.y) - WH.r, q.z)); } return m; }; F = [];
    for (let i = 1; i < 5; i++) { const A = [0, 0, 0], mx = [1.45, 1.75, 1.2]; for (let k = 0; k < 3; k++) bend(o, i, k, 0.12); for (let k = 0; k < 3; k++) for (let a = [0.25, 0.5, 0.3][k]; ; a += 0.04) { bend(o, i, k, a); A[k] = a; o.f[i][k].getWorldPosition(p0); if (k < 2) o.f[i][k + 1].getWorldPosition(p1); else p1.set(o.f[i][2].position.length() * 0.85, 0, 0).applyMatrix4(o.f[i][2].matrixWorld); if (a > mx[k] || dist() < RIM) break; } F.push(A); }
    FA[key] = F;
  }
  if (!F) { G.fpv.tpFist(inst, S2, 1, true); return; } for (let i = 1; i < 5; i++) for (let k = 0; k < 3; k++) bend(o, i, k, F[i - 1][k]);
  const th = o.f[0], t = THUMB; th[0].quaternion.copy(o.q0.get(th[0])).multiply(_q.setFromEuler(_e.set(t[0], t[1], t[2]))); for (let k = 1; k < 3; k++) bend(o, 0, k, t[k + 2]);
}
const THUMB = B.THUMB = [0.1, 0, 0.5, 0.7, 0.55]; B.fit = FA;
function hands() {
  const p = P(), v = p.veh, inst = p.h && p.h.sk; const hb = inst && inst.bones.head; if (headB && (headB !== hb || !(v && v.bt && B.fp))) { headB.scale.setScalar(1); headB = null; } if (!(v && v.bt) || !inst || v.dead) return;
  const T = v.bt, F = G.fpv; inst.root.updateWorldMatrix(true, true); v.g.updateMatrixWorld(true); _M.copy(inst.root.matrixWorld).invert().multiply(v.g.matrixWorld); const th = WH.tilt, ct = Math.cos(th), st = Math.sin(th), phi = cl(T.wheel.rotation.z, -0.8, 0.8);
  T.rh = lp(T.rh || 0, Math.abs(T.thr - (T.thP || 0)) > 0.004 && Math.abs(T.st) < 0.35 ? 1 : 0, 0.09); T.thP = T.thr;
  const put = (S2, K, z, x, pole) => { KS[0].copy(K).applyMatrix4(_M); KS[1].copy(z).transformDirection(_M); KS[2].copy(x).transformDirection(_M); F.tpReach(inst, S2, { K: KS[0].toArray(), z: KS[1].toArray(), x: KS[2].toArray(), pole }, 1); wrapF(inst, S2, v, !(S2 === 'R' && T.rh > 0.02)); B.hand[S2] = { K: K.clone() }; };
  for (const S2 of ['L', 'R']) {
    const L = S2 === 'L', a = (L ? 0.3 : Math.PI - 0.3) + phi, ca = Math.cos(a), sa = Math.sin(a), e = vv().set(ca, sa * ct, sa * st), up = vv().set(-sa, ca * ct, ca * st).multiplyScalar(L ? 1 : -1), n = vv().set(0, -st, ct);
    const K = vv().set(WH.x, WH.y, WH.z).addScaledVector(e, WH.r + 0.037).addScaledVector(n, -0.002), z = n.clone().multiplyScalar(0.9).addScaledVector(e, -0.3).normalize(), x = up.clone().negate(); if (!L && T.rh > 0.02) { const lv = vv().set(-0.742, 0.475 + Math.cos(T.lev[0].rotation.x) * 0.125, 0.36 + Math.sin(T.lev[0].rotation.x) * 0.125 - 0.012), k = sm(0, 1, T.rh); K.lerp(lv.add(vv().set(0.03, 0.012, 0)), k); z.lerp(vv().set(-0.25, -0.12, 0.96), k).normalize(); x.lerp(vv().set(-0.35, -0.94, -0.2), k); x.addScaledVector(z, -x.dot(z)).normalize(); }
    put(S2, K, z, x, L ? [0.55, -1, -0.25] : [-0.55, -1, -0.25]);
  }
  if (hb) { inst.root.updateMatrixWorld(true); hb.getWorldPosition(_m); T.eye = T.eye || vv(); T.eye.copy(_m).applyMatrix4(_M2.copy(v.g.matrixWorld).invert()); if (B.fp) { hb.scale.setScalar(0.001); headB = hb; } }
}
/* 從水裡爬上船：兩手真的按在船邊上 */
function climbHands() {
  const p = P(), L = p.ledge, H = L && L.hold, inst = p.h && p.h.sk; if (!H || !inst || !L.boat || !L.boat.bt) return; const w = sm(H.t0, H.t1, L.T) * (1 - sm(H.t2, H.t3, L.T)); if (w < 0.01) return;
  const v = L.boat; inst.root.updateWorldMatrix(true, true); v.g.updateMatrixWorld(true); _M.copy(inst.root.matrixWorld).invert().multiply(v.g.matrixWorld);
  for (const S2 of ['L', 'R']) { const q = S2 === 'L' ? 1 : -1, e = H.s * q * 0.27; KS[0].set(H.s * 0.93, GUN + 0.035, H.z + e).applyMatrix4(_M); KS[1].set(-H.s, -0.08, e * 0.5).normalize().transformDirection(_M); KS[2].set(0, 0, H.s * q).transformDirection(_M); G.fpv.tpReach(inst, S2, { K: KS[0].toArray(), z: KS[1].toArray(), x: KS[2].toArray(), pole: [q, 0.15, -0.6] }, w); G.fpv.tpFist(inst, S2, 0.3 * w, true); }
}
if (PP) { const u0 = PP.update; PP.update = function (dt) { u0.call(this, dt); try { hands(); climbHands(); } catch (e) { if (!B.err) { B.err = e; console.warn('boat hands', e); } } }; PP.update.__base = u0.__base; }
/* 手握得準不準（自我測試用）：中指彎起來圍住的地方，離方向盤的圓圈多遠 */
B.grip = function (S2) { const p = P(), v = p.veh, inst = p.h && p.h.sk; if (!v || !v.bt || !inst) return null; inst.root.updateMatrixWorld(true); v.bt.wheel.updateWorldMatrix(true, false); const c = vv(); let n = 0; for (const k of ['2', '21', '22']) { const b = inst.inner.getObjectByName('Bip01_' + S2 + '_Finger' + k); if (b) { c.add(b.getWorldPosition(_m)); n++; } } if (!n) return null; c.divideScalar(n); v.bt.wheel.worldToLocal(c); return Math.hypot(Math.hypot(c.x, c.y) - WH.r, c.z); };
const EYE = { x: HX, y: 1.0, z: -0.02 }; B.EYE = EYE;

/* ================= 鏡頭（main.js 的 updateCamera 會呼叫） ================= */
/* 第三人稱的準心在畫面中間偏上（船頭上方），瞄準線從那裡出去：鏡頭不用動，不調準心也是打前面二十幾公尺的水，不會打在船頭前面 */
const RY = 0.2; B.aimRY = () => (B.fp ? 0 : RY);
B.aimDir = out => { const c = G.camera; c.updateMatrixWorld(); return out.set(0, B.aimRY(), 0.5).unproject(c).sub(c.position).normalize(); };
function crossUp(on) { const e = UI.el && UI.el.cross; if (!e || !e.style) return; const px = on ? Math.round(RY * innerHeight / 2) : 0; if (e._up !== px) { e._up = px; e.style.marginTop = px ? (-4 - px) + 'px' : ''; } }
B.cam = function (camera, dt) {
  const p = P(), v = p.veh; if (!v || !v.bt) { crossUp(false); if (B.camOn) { B.camOn = false; camera.up.set(0, 1, 0); if (camera.near < 0.4) { camera.near = 0.4; camera.updateProjectionMatrix(); } } return false; } const T = v.bt, cam = G.cam; B.camOn = true; const dy = U.angDiff(T.cy === undefined ? v.yaw : T.cy, v.yaw); T.cy = v.yaw;
  if (Input.mdx || Input.mdy) cam.idle = 0; else cam.idle += dt; const follow = cam.idle > 1.1 && Math.abs(v.speed) > 2 && !Input.mb[0];
  if (B.fp) { // 駕駛座視角：跟著船轉、跟著船傾斜
    cam.yaw += dy; cam.pitch = cl(cam.pitch, -1.1, 1.1); if (follow) { cam.yaw = U.angLerp(cam.yaw, v.yaw, 2 * dt); cam.pitch = lp(cam.pitch, 0.1, Math.min(1, 1.6 * dt)); }
    v.g.updateMatrixWorld(true); _c.set(EYE.x, EYE.y, EYE.z).applyMatrix4(v.g.matrixWorld); const sh = G.shake > 0 ? (Math.random() - 0.5) * G.shake * 0.12 : 0, cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch); camera.position.set(_c.x + sh, _c.y + sh, _c.z); const rl = (T.roll + T.rk) * 0.75 * Math.cos(U.angDiff(v.yaw, cam.yaw)); camera.up.set(-Math.cos(cam.yaw) * -rl, 1, Math.sin(cam.yaw) * -rl).normalize(); camera.lookAt(_c.x + sh + Math.sin(cam.yaw) * cp, _c.y + sh - sp, _c.z + Math.cos(cam.yaw) * cp); camera.up.set(0, 1, 0);
    if (Math.abs(camera.fov - 72) > 0.05 || camera.near > 0.1) { camera.fov = 72; camera.near = 0.08; camera.updateProjectionMatrix(); } cam.cur = 0.3; cam.dist = 3; crossUp(false); return true;
  }
  const fv = 62 + 7 * (T.pl || 0); if (camera.near < 0.4) { camera.near = 0.4; camera.updateProjectionMatrix(); } if (Math.abs(camera.fov - fv) > 0.05) { camera.fov = lp(camera.fov, fv, Math.min(1, dt * 3)); camera.updateProjectionMatrix(); }
  if (follow) { cam.yaw = U.angLerp(cam.yaw, v.speed < -1.5 ? v.yaw + Math.PI : v.yaw, 2.2 * dt); cam.pitch = lp(cam.pitch, 0.24, Math.min(1, 1.8 * dt)); }
  const td = SPEC.cam * (camera.aspect < 1 ? 1.12 : 1) * cl(cam.want / 5, 0.5, 1.6); cam.dist = lp(cam.dist, td, Math.min(1, 5 * dt)); const ty = v.y + SPEC.camY; let pit = Math.max(cam.pitch, -0.05), best = null;
  for (let k = 0; k < 9; k++) { // 岸比水面高：視線被岸擋住就把鏡頭抬高一點
    const cp = Math.cos(pit), sp = Math.sin(pit), dx = -Math.sin(cam.yaw) * cp, dz = -Math.cos(cam.yaw) * cp; let d = Math.min(cam.dist, Math.max(2.4, W.rayHit(v.x, Math.max(ty, 0.3), v.z, dx, Math.max(sp, 0), dz, cam.dist + 0.4, true) - 0.35)), clear = true, under = false; for (let q = 1.2; q <= d + 0.01; q += 0.6) { const x = v.x + dx * q, z = v.z + dz * q, y = ty + sp * q; if (W.inCorr(x, z, 0.3)) under = true; else if (y < 0.55 && !W.wetAt(x, z)) { clear = false; break; } } best = { dx, dz, sp, d, under, dx0: -Math.sin(cam.yaw), dz0: -Math.cos(cam.yaw) }; if (clear) break; pit += 0.09;
  }
  T.lo = lp(T.lo || 0, best.under || W.inCorr(v.x, v.z, 0.5) ? 1 : 0, Math.min(1, dt * 6)); let d = best.d, cx = v.x + best.dx * d, cz = v.z + best.dz * d, cy = Math.max(ty + best.sp * d, v.y + 0.45); if (T.lo > 0.01) { cy = lp(cy, Math.min(cy, Math.max(v.y + 0.75, -1.25)), T.lo); while (d > 2.4 && cy < 0.2 && !W.wetAt(cx, cz)) { d -= 0.4; cx = v.x + best.dx * d; cz = v.z + best.dz * d; } } if (!W.wetAt(cx, cz) || W.inCorr(cx, cz, 0.2)) { if (T.lo < 0.5) cy = Math.max(cy, 0.6); }
  T.cyS = T.cyS === undefined || dt === 0 || Math.abs(T.cyS - cy) > 6 ? cy : lp(T.cyS, cy, Math.min(1, dt * 9)); cam.cur = d; let sh = 0; if (G.shake > 0) sh = (Math.random() - 0.5) * G.shake * 0.5; camera.position.set(cx + sh, T.cyS + sh, cz + sh);
  const lb = Math.atan2(T.cyS - ty, Math.hypot(cx - v.x, cz - v.z)), ls = cam.pitch >= lb ? lb : lp(cam.pitch, lb, sm(0.02, 0.22, cam.pitch)); /* 準心往上抬（岸上的人、天上的直升機）：鏡頭留在原位，視線跟著抬，船退到畫面下緣 */ T.lkS = T.lkS === undefined || dt === 0 ? ls : lp(T.lkS, ls, Math.min(1, dt * 18)); const lc = Math.cos(T.lkS); camera.lookAt(cx + sh - best.dx0 * lc, T.cyS + sh - Math.sin(T.lkS), cz + sh - best.dz0 * lc); crossUp(true); return true;
};

/* ================= 射線：打到人、車、船、水面、岸 ================= */
const fr0 = E.fireRay;
function ray(ox, oy, oz, dx, dy, dz, R, ign, t0) {
  const h = fr0(ox, oy, oz, dx, dy, dz, R, t0 || 0, ign); let t = h.t, k = h.npc ? 'npc' : h.veh ? (h.veh.bt ? 'boat' : 'veh') : t < R - 1e-4 ? 'solid' : null, o = h.npc || h.veh || null; const at = q => [ox + dx * q, oz + dz * q], tg = dy < -1e-6 ? -oy / dy : oy < 0 ? 0 : 1e9; // tg：穿過地面高度（y=0）的地方
  const go = tg < 0 ? 0 : tg; if (k === 'solid' && oy > 0 && Math.abs(t - tg) < 1e-3) { const q = at(t), c = W.onDeck(q[0], q[1], 0); if (W.waterUnitAt(q[0], q[1]) && !c && !DK.at(q[0], q[1])) { t = R; k = null; } }
  if (k === null || t > go) { // 到了地面以下：河道裡面
    for (const v of G.vehicles) { if (!v.bt || v === ign || v.dead) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); for (const q of CIR) { const mx = ox - v.x - s * q[0], my = oy - v.y - 0.35, mz = oz - v.z - c * q[0], b = mx * dx + my * dy + mz * dz, cc = mx * mx + my * my + mz * mz - q[1] * q[1], D = b * b - cc; if (D < 0) continue; const tt = -b - Math.sqrt(D); if (tt > (t0 || 0) && tt < t) { t = tt; k = 'boat'; o = v; } } }
    if (go < R && go < t) { let u0 = null; for (let q = go + 0.01; q < Math.min(t, R); q += 0.45) { const c = at(q), y = oy + dy * q, u = W.waterUnitAt(c[0], c[1]); if (y > 0.02 && dy >= 0) break; if (!u) { if (y < 0.02) { t = q; k = 'bank'; o = null; } break; } const dk = DK.at(c[0], c[1]); if (dk && y < dk.y && y > dk.y - 0.5) { t = q; k = 'solid'; o = null; break; } if (y > -0.85 && y < 0.15 && W.inCorr(c[0], c[1], 0) && q > go + 0.5) { t = q; k = 'solid'; o = null; break; } if (y < u.wy) { const tw = (u.wy - oy) / dy; if (tw < t) { t = tw; k = 'water'; o = u; } break; } u0 = u; } }
  }
  return { t, kind: k, o, npc: k === 'npc' ? o : null, veh: k === 'veh' || k === 'boat' ? o : null, head: h.head && k === 'npc', u: k === 'water' ? o : null };
}
B.ray = ray;
E.fireRay = function (ox, oy, oz, dx, dy, dz, R, t0, ign) { // 從岸上、橋上、空中往水面開槍：水面比地面低，原本會停在地面的高度，打不到河裡的船
  const h = fr0.apply(this, arguments); if (h.npc || h.veh || !(dy < 0) || oy <= 0) return h; const tg = -oy / dy; if (Math.abs(h.t - tg) > 1e-3) return h; const x = ox + dx * tg, z = oz + dz * tg; if (!W.waterUnitAt(x, z) || W.onDeck(x, z, 0) || DK.at(x, z)) return h;
  const q = ray(ox, oy, oz, dx, dy, dz, R, ign, t0); return Object.assign({}, h, { t: q.t, veh: q.kind === 'boat' ? q.o : null });
};

/* ================= 機槍 ================= */
let CAS = null; const NCA = 60; // 彈殼
function casing(x, y, z, vx, vy, vz, wy) { if (!CAS) { const g = new THREE.CylinderGeometry(0.0075, 0.0075, 0.062, 7); g.rotateX(Math.PI / 2); const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xd2a244, roughness: 0.28, metalness: 0.9 }), NCA); m.frustumCulled = false; m.count = 0; G.scene.add(m); CAS = { m, L: [] }; } if (CAS.L.length >= NCA) CAS.L.shift(); CAS.L.push({ x, y, z, vx, vy, vz, wy, r: Math.random() * 6, rv: U.rand(14, 30), t: 0 }); }
B.casings = () => CAS ? CAS.L : [];
function tickCasings(dt) { if (!CAS || (!CAS.L.length && !CAS.m.count)) return; let w = 0; for (const q of CAS.L) { q.t += dt; q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < q.wy || q.t > 3) { if (q.y < q.wy) { for (let i = 0; i < 2; i++) BF.drop(q.x, q.wy + 0.02, q.z, U.rand(-0.4, 0.4), U.rand(0.6, 1.3), U.rand(-0.4, 0.4), 0.011, q.wy); if (Math.random() < 0.25) S.ring(q.x, q.z, q.wy, 0.4, 0.4, false, 0.8); } continue; } _M.makeRotationFromEuler(_e.set(q.r + q.t * q.rv, q.r * 2, q.t * 9)); _M.setPosition(q.x, q.y, q.z); CAS.m.setMatrixAt(w, _M); CAS.L[w++] = q; } CAS.L.length = w; CAS.m.count = w; CAS.m.instanceMatrix.needsUpdate = true; }
const YMAX = 2.4, minEl = y => lp(-0.16, 0.15, sm(1.35, 2.1, Math.abs(y))); // 往後面打時槍口抬高，不會打到自己的擋風玻璃
/* 準心指到哪裡；砲塔往那裡轉 */
function aim(v, dt) {
  const T = v.bt, cam = G.camera; B.aimDir(_d); const t0 = B.fp ? 1.6 : (G.cam.cur || 8) * 0.95, h = ray(cam.position.x + _d.x * t0, cam.position.y + _d.y * t0, cam.position.z + _d.z * t0, _d.x, _d.y, _d.z, 260, v); T.at = T.at || vv(); T.at.copy(cam.position).addScaledVector(_d, t0 + h.t); T.ah = h; if (G.prey && !(h.npc && h.npc.und)) { const q = G.prey.pick(cam.position, _d, 230, _c.set(v.x, v.y + 1.6, v.z)); if (q) { T.at.copy(q.q); T.ah = { kind: 'npc', t: cam.position.distanceTo(q.q) - t0, npc: q.n, o: q.n }; } } /* 準心附近有怪物：機槍對準牠 */ if (G.prey && !(h.npc && h.npc.und)) { const q = G.prey.pick(cam.position, _d, 230, _c.set(v.x, v.y + 1.6, v.z)); if (q) { T.at.copy(q.q); T.ah = { kind: 'npc', t: cam.position.distanceTo(q.q) - t0, npc: q.n, o: q.n }; } } /* 準心附近有怪物：機槍對準牠 */ v.g.updateMatrixWorld(true); _m.copy(T.at).applyMatrix4(_M.copy(v.g.matrixWorld).invert()); const ex = _m.x - TUR.x, ey = _m.y - TUR.y - TUR.py, ez = _m.z - TUR.z, y0 = Math.atan2(ex, ez); T.arc = Math.abs(y0) < YMAX; const ty = cl(y0, -YMAX, YMAX), te = cl(Math.atan2(ey, Math.hypot(ex, ez)), minEl(T.gy), 1.15), mx = 5.5 * dt; T.gy += cl(ty - T.gy, -mx, mx); T.ge += cl(te - T.ge, -mx * 0.8, mx * 0.8); T.onT = Math.abs(ty - T.gy) < 0.05 && Math.abs(te - T.ge) < 0.05 && Math.abs(te - Math.atan2(ey, Math.hypot(ex, ez))) < 0.02;
}
function fireMG(v) {
  const T = v.bt; T.cd = 0.072; T.brl = -T.brl; T.rec = 1; v.g.updateMatrixWorld(true); T.tur.rotation.y = T.gy; T.gun.rotation.x = -T.ge; T.gun.updateWorldMatrix(true, false); const mw = T.gun.matrixWorld, mp = vv().set(T.brl * TUR.dx, 0, TUR.mz).applyMatrix4(mw), dir = vv(); if (T.onT && T.at) dir.copy(T.at).sub(mp).normalize(); else dir.set(0, 0, 1).transformDirection(mw);
  const sp = 0.006 + Math.abs(T.u || 0) * 0.0002; dir.x += U.rand(-sp, sp); dir.y += U.rand(-sp, sp) * 0.45; /* 上下晃少一點：貼著水面射，差一點點落點就差很遠 */ dir.z += U.rand(-sp, sp); dir.normalize(); let h = ray(mp.x, mp.y, mp.z, dir.x, dir.y, dir.z, 230, v), hx = mp.x + dir.x * h.t, hy = mp.y + dir.y * h.t, hz = mp.z + dir.z * h.t;
  if (h.kind === 'bank' && T.onT && T.ah && T.ah.kind && T.ah.kind !== 'bank' && T.ah.kind !== 'water' && T.at.y > -0.3) { /* 河面比路面低兩公尺多：鏡頭看得到岸上的目標、槍口卻被岸邊擋住。準心看得到就打得到 */ const c = G.camera.position, d2 = vv().copy(dir).multiplyScalar(mp.distanceTo(T.at)).add(mp).sub(c).normalize(), t0 = B.fp ? 1.6 : (G.cam.cur || 8) * 0.95, q = ray(c.x + d2.x * t0, c.y + d2.y * t0, c.z + d2.z * t0, d2.x, d2.y, d2.z, 260, v); if (q.kind !== 'bank' && q.kind !== 'water') { h = q; hx = c.x + d2.x * (t0 + q.t); hy = c.y + d2.y * (t0 + q.t); hz = c.z + d2.z * (t0 + q.t); } }
  B.stats.mg++; B.lastShot = { kind: h.kind, x: hx, y: hy, z: hz, o: h.o, m: mp };
  const f = T.fl[T.brl > 0 ? 0 : 1]; f.visible = true; f.userData.t = 0.034; f.rotation.z = Math.random() * 6; f.scale.setScalar(U.rand(0.75, 1.25)); T.shots = (T.shots || 0) + 1; if (T.shots % 2) FX.tracer(mp.x, mp.y, mp.z, hx, hy, hz);
  if (G.vfx) { if (T.shots % 2) BF.white({ x: mp.x, y: mp.y, z: mp.z, vx: dir.x * 2.2 + T.vx * 0.6, vy: U.rand(0.2, 0.7), vz: dir.z * 2.2 + T.vz * 0.6, drag: 2, life: U.rand(0.35, 0.7), s0: 0.08, s1: U.rand(0.35, 0.6), a0: 0.28, a1: 0, c0: 0xd8d4cc, c1: 0xe6e4e0 }); }
  _m.set(T.brl * (TUR.dx + 0.05), 0.01, 0.02).applyMatrix4(mw); _c.set(T.brl, 0, 0).transformDirection(mw); casing(_m.x, _m.y, _m.z, _c.x * U.rand(1.6, 2.6) + T.vx, U.rand(1.2, 2.1), _c.z * U.rand(1.6, 2.6) + T.vz, T.wy);
  if (h.kind === 'npc') { E.hurtNPC(h.npc, 26, 'player', 'gun', dir.x, dir.z); B.stats.hits++; } else if (h.veh) { E.damageVeh(h.veh, 9, true); FX.part(hx, hy, hz, 'spark', 3, 3); B.stats.hits++; } else if (h.kind === 'water') { B.stats.water++; BF.column(hx, hz, h.u.wy, U.rand(0.75, 1.15), { vx: dir.x * 0.8, vz: dir.z * 0.8 }); } else if (h.kind) { if (h.kind === 'bank') B.stats.bank++; FX.part(hx, hy, hz, 'spark', 2, 2); if (G.vfx) G.vfx.puff('dust', { x: hx - dir.x * 0.1, y: hy, z: hz - dir.z * 0.1, vx: -dir.x * 1.2, vy: U.rand(0.4, 1.1), vz: -dir.z * 1.2, life: U.rand(0.4, 0.8), s0: 0.15, s1: 0.8, a0: 0.5, a1: 0, c0: 0xa39a8a, c1: 0xbdb6a8 }); }
  Sfx.shot('lmg', 0.85); G.shake = Math.max(G.shake, 0.05); crime(v);
}
function crime(v) { G.crime(P().wanted === 0 ? 1 : 0.1, v.x, v.z, { loud: true, kind: 'gun' }); if (!(v.bt.pan > G.t)) { v.bt.pan = G.t + 0.8; E.panic(v.x, v.z, 45, null, 'gun'); } }

/* ================= 導彈 ================= */
const tgtPos = (t, o) => t.und && G.prey ? G.prey.pt(t, o) : o.set(t.x, (t.y || 0) + (t.spec ? (t.spec.heli ? 1.5 : t.bt ? 0.4 : 0.8) : 1.05), t.z), tgtOK = t => t && !t.removed && !t.dead && t.hp > 0;
function seek(v, dt) { // 鎖定準心附近看得到的車、船、警察、殭屍、正在打你的人
  const T = v.bt, cam = G.camera; B.aimDir(_d); T.sk = (T.sk || 0) - dt; let L = B.lock; const ang = t => { tgtPos(t, _c).sub(cam.position); return Math.acos(cl(_c.dot(_d) / (_c.length() || 1), -1, 1)); }, seen = t => { tgtPos(t, _c); _m.set(v.x, v.y + 1.2, v.z); _c.sub(_m); const d = _c.length(); if (d > 260 || d < 8) return false; _c.divideScalar(d); const y0 = Math.max(_m.y, 0.4); return W.rayHit(_m.x, y0, _m.z, _c.x, _c.y, _c.z, d, true) > d - 3; };
  if (L && (!tgtOK(L.t) || ang(L.t) > 0.32)) L = B.lock = null;
  if (T.sk <= 0) {
    T.sk = 0.12; if (L && !seen(L.t)) { L.lost = (L.lost || 0) + 1; if (L.lost > 5) L = B.lock = null; } else if (L) L.lost = 0; const C = [];
    for (const q of G.vehicles) { if (q === v || q.dead || q.hp <= 0 || q.tow || q.removed || (q.bt && !q.driver && q.dock)) continue; const d = U.dist(q.x, q.z, v.x, v.z); if (d > 260) continue; const a = ang(q); if (a > 0.17) continue; C.push([a * (q.police || q.copUnit || (q.spec.turret && !q.mine) ? 0.55 : q.mine ? 3 : q.ai ? 0.9 : 1.15) + d * 0.0002, q]); }
    for (const n of G.npcs) { if (n.hp <= 0 || n.indoor || !(n.type === 'cop' || n.und || n.type === 'undead' || n.state === 'fight' || (n.type === 'gang' && n.crew && n.crew.mode === 'hostile'))) continue; const d = U.dist(n.x, n.z, v.x, v.z); if (d > 190) continue; const a = ang(n); if (a > 0.16) continue; C.push([a * 0.7 + d * 0.0002, n]); }
    if (G.prey) G.prey.cands(C, v.x, v.z, 240, ang, 0.3); /* 怪物優先 */ C.sort(G.prey ? G.prey.order : (a, b) => a[0] - b[0]); let best = null; for (let i = 0; i < Math.min(12, C.length); i++) if (seen(C[i][1])) { best = C[i]; break; } if (best && (!L || (G.prey && G.prey.better(best[1], L)) || (best[1] !== L.t && !(L.t.und && !best[1].und) && best[0] < ang(L.t) * 0.55 - 0.01))) { L = B.lock = { t: best[1], k: 0 }; Sfx.tone(700, 0.04, 0.08, 'square'); }
  }
  if (L) { const was = L.k; L.k = Math.min(1, L.k + dt / 0.65); if (was < 1 && L.k >= 1) Sfx.tone(1400, 0.09, 0.14, 'square'); else if (L.k < 1) { L.bp = (L.bp || 0) - dt; if (L.bp <= 0) { L.bp = 0.16; Sfx.tone(900, 0.03, 0.06, 'square'); } } }
}
let box = null, boxT = null;
function lockBox(on) {
  if (!on) { if (box && box._on) { box._on = false; box.style.display = 'none'; } return; }
  if (!box) { const st = document.createElement('style'); st.textContent = '#btLock{position:fixed;left:0;top:0;width:64px;height:64px;margin:-32px 0 0 -32px;pointer-events:none;z-index:6;display:none;color:#ffd24d}#btLock.ok{color:#ff3b30}#btLock i{position:absolute;width:18px;height:18px;border:3px solid currentColor;filter:drop-shadow(0 0 3px rgba(0,0,0,.9))}#btLock i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}#btLock i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}#btLock i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}#btLock i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}#btLock b{position:absolute;left:50%;top:100%;transform:translateX(-50%);white-space:nowrap;font:700 13px "Microsoft JhengHei",sans-serif;text-shadow:0 1px 3px #000,0 0 3px #000;margin-top:3px}#btLock.ok::after{content:"";position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px;border:2px solid #ff3b30;transform:rotate(45deg)}'; document.head.appendChild(st); box = document.createElement('div'); box.id = 'btLock'; box.innerHTML = '<i></i><i></i><i></i><i></i><b></b>'; document.body.appendChild(box); boxT = box.querySelector('b'); }
  const L = B.lock, v = P().veh; tgtPos(L.t, _c); const d = Math.hypot(_c.x - v.x, _c.y - v.y, _c.z - v.z); _c.project(G.camera); if (_c.z > 1) { lockBox(false); return; } if (!box._on) { box._on = true; box.style.display = 'block'; }
  const sc = (1 + (1 - L.k) * 0.9) * cl(60 / Math.max(12, d), 0.75, 1.7); box.style.transform = 'translate(' + ((_c.x + 1) / 2 * innerWidth).toFixed(1) + 'px,' + ((1 - _c.y) / 2 * innerHeight).toFixed(1) + 'px) scale(' + sc.toFixed(3) + ') rotate(' + ((1 - L.k) * 45).toFixed(1) + 'deg)'; const ok = L.k >= 1; if (box._ok !== ok) { box._ok = ok; box.className = ok ? 'ok' : ''; } const tx = (ok ? '已鎖定 ' : '鎖定中 ') + Math.round(d) + ' 公尺'; if (boxT._t !== tx) { boxT._t = tx; boxT.textContent = tx; }
}
function fireMissile(v) {
  const T = v.bt, r = T.mis.find(q => q.t <= 0); if (!r || T.mcd > 0) { Sfx.click(); if (!r && !(T.msgT > G.t)) { T.msgT = G.t + 1; UI.sub('導彈裝填中……', 1); } return false; }
  r.t = 4; r.m.visible = false; T.mcd = 0.4; v.g.updateMatrixWorld(true); const el = LAUNCH.el, q = r.q, m = vv().set(q[0], q[1] + Math.sin(el) * 0.75, q[2] + Math.cos(el) * 0.75).applyMatrix4(v.g.matrixWorld), d = vv().set(0, Math.sin(el + 0.1), Math.cos(el + 0.1)).transformDirection(v.g.matrixWorld), L = B.lock && B.lock.k >= 1 && tgtOK(B.lock.t) ? B.lock.t : null;
  const g = new THREE.Group(), o = new THREE.Mesh(BM.missileFlyGeo(mob() ? 0 : 1), G.mat.pbr); g.add(o); const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: 0xffc070 })); fl.position.z = 0.85; fl.scale.setScalar(0.9); g.add(fl); G.scene.add(g);
  const s0 = 15, pj = { x: m.x, y: m.y, z: m.z, dx: d.x, dy: d.y, dz: d.z, sp: s0 + Math.max(0, T.u || 0), vx0: T.vx, vz0: T.vz, t: 0, v, home: L, pt: L ? null : misPt(v, T, m, d), g, fl, tr: 0, life: 12 }; B.msl.push(pj); B.lastMissile = pj; B.stats.mis++; posMsl(pj);
  if (G.vfx) { const bk = vv().set(q[0], q[1] - Math.sin(el) * 0.75, q[2] - Math.cos(el) * 0.75).applyMatrix4(v.g.matrixWorld); for (let i = 0; i < (mob() ? 10 : 18); i++) BF.white({ x: bk.x, y: bk.y, z: bk.z, vx: -d.x * U.rand(4, 11) + T.vx * 0.5 + U.rand(-1.2, 1.2), vy: U.rand(-0.6, 1.4), vz: -d.z * U.rand(4, 11) + T.vz * 0.5 + U.rand(-1.2, 1.2), drag: 2.6, life: U.rand(0.9, 1.9), s0: 0.35, s1: U.rand(1.6, 2.8), a0: 0.7, a1: 0, c0: 0xeeeae4, c1: 0xf4f2ee, vr: U.rand(-1, 1) }, 3); for (let i = 0; i < 4; i++) G.vfx.puff('fire', { x: bk.x, y: bk.y, z: bk.z, vx: -d.x * U.rand(5, 10), vy: 0.3, vz: -d.z * U.rand(5, 10), drag: 5, life: 0.2, s0: 0.5, s1: 1.5, a0: 1, a1: 0, c0: 0xffffff, c1: 0xff7020 }); }
  const bw = local(v, q[0], -4.6); for (let i = 0; i < 22; i++) BF.drop(bw[0], T.wy + 0.05, bw[1], U.rand(-2, 2) - d.x * 3, U.rand(0.8, 3.2), U.rand(-2, 2) - d.z * 3, U.rand(0.015, 0.035), T.wy); // 尾焰把船尾後面的水吹起來
  T.pitchV = (T.pitchV || 0) - 0.12; Sfx.shot('rpg', 1); Sfx.tone(900, 0.25, 0.12, 'sawtooth', 300); G.shake = Math.max(G.shake, 0.22); crime(v); return true;
}
/* 沒鎖定、準心指著船邊的水：導彈先平飛到安全距離才往下打（船開得快就再遠一點），不會炸到自己 */
function misPt(v, T, m, d) {
  if (!T.at) return vv().set(m.x + d.x * 200, 0, m.z + d.z * 200); const q = T.at.clone(), dx = q.x - v.x, dz = q.z - v.z, dh = Math.hypot(dx, dz), fl = Math.hypot(d.x, d.z) || 1, ux = dh > 1 ? dx / dh : d.x / fl, uz = dh > 1 ? dz / dh : d.z / fl, need = 28 + Math.max(0, T.vx * ux + T.vz * uz) * 1.3;
  if (dh >= need || !(T.ah && T.ah.kind === 'water') && q.y > T.wy + 0.6) return q; return q.set(v.x + ux * need, T.wy, v.z + uz * need);
}
const posMsl = q => { q.g.position.set(q.x, q.y, q.z); q.g.lookAt(q.x - q.dx, q.y - q.dy, q.z - q.dz); }; // 彈體的 -z 是前面
function tickMsl(dt) {
  for (let i = B.msl.length - 1; i >= 0; i--) {
    const q = B.msl[i]; q.t += dt; q.sp = Math.min(105, q.sp + (q.t < 0.12 ? 10 : q.off ? -6 : 66) * dt); if (q.sp < 16) q.sp = 16; if (q.home && !tgtOK(q.home)) { q.pt = q.last ? q.last.clone() : null; q.home = null; } if (q.home) { q.last = q.last || vv(); tgtPos(q.home, q.last); }
    const tg = q.home ? q.last : q.pt; if (tg && q.t > 0.16) { _c.copy(tg).sub(_m.set(q.x, q.y, q.z)); const d = _c.length() || 1, flat = Math.hypot(_c.x, _c.z); _c.divideScalar(d); if (q.y < 1.5 && flat > 14 && tg.y > -0.4) _c.y = Math.max(_c.y, 0.2); /* 目標在岸上：先爬升，不要撞到岸 */ const ah = _c.x * q.dx + _c.z * q.dz; q.off = ah < 0.62 && q.t < 2.5; /* 還沒對準：先轉過去再加速 */ if (ah > 0.7) q.ahead = true; if (!q.home && q.ahead && ah < 0.1) q.pt = null; /* 沒鎖定又飛過頭：不繞回來，慢慢往下掉 */ _c.normalize(); const a = Math.acos(cl(_c.x * q.dx + _c.y * q.dy + _c.z * q.dz, -1, 1)), mx = (d < 30 ? 8 : 4.5) * dt, k = a < 1e-4 ? 1 : Math.min(1, mx / a); q.dx += (_c.x - q.dx) * k; q.dy += (_c.y - q.dy) * k; q.dz += (_c.z - q.dz) * k; const n = Math.hypot(q.dx, q.dy, q.dz) || 1; q.dx /= n; q.dy /= n; q.dz /= n; }
    else if (!tg && q.t > 0.3) { q.dy -= 0.55 * dt; const n = Math.hypot(q.dx, q.dy, q.dz); q.dx /= n; q.dy /= n; q.dz /= n; }
    const L = q.sp * dt, h = ray(q.x, q.y, q.z, q.dx, q.dy, q.dz, L + 0.35, q.v); if ((h.kind && h.t < L + 0.3) || q.t > q.life) { const b = Math.max(0, Math.min(h.t, L) - 0.15); G.scene.remove(q.g); q.fl.material.dispose(); B.msl.splice(i, 1); hitMsl(q.x + q.dx * b, q.y + q.dy * b, q.z + q.dz * b, h); continue; }
    q.x += q.dx * L; q.y += q.dy * L; q.z += q.dz * L; posMsl(q); q.g.children[0].rotation.z = q.t * 7; q.fl.scale.setScalar(U.rand(0.7, 1.25)); q.tr -= dt;
    if (G.vfx && q.tr <= 0) { q.tr = mob() ? 0.03 : 0.016; const bx = q.x - q.dx * 0.8, by = q.y - q.dy * 0.8, bz = q.z - q.dz * 0.8; BF.white({ x: bx, y: by, z: bz, vx: U.rand(-0.3, 0.3), vy: U.rand(0.05, 0.45), vz: U.rand(-0.3, 0.3), drag: 1.4, life: U.rand(1.7, 2.8), s0: 0.28, s1: U.rand(1.3, 2.1), a0: 0.75, a1: 0, c0: 0xf0ece6, c1: 0xf4f2ee, fadeIn: 0.04, vr: U.rand(-0.8, 0.8) }, 3); if (Math.random() < 0.6) G.vfx.puff('fire', { x: bx, y: by, z: bz, vx: -q.dx * 5, vy: -q.dy * 5, vz: -q.dz * 5, drag: 4, life: 0.14, s0: 0.3, s1: 0.6, a0: 0.9, a1: 0, c0: 0xfff0c0, c1: 0xff6a18 }); }
    if (q.y > 0 && q.y - 0 < 4 || q.y < 0) { const u = W.waterUnitAt(q.x, q.z); if (u && q.y - u.wy < 2.6 && Math.random() < dt * 40) BF.drop(q.x + U.rand(-0.4, 0.4), u.wy + 0.05, q.z + U.rand(-0.4, 0.4), U.rand(-1.5, 1.5), U.rand(0.8, 2.2), U.rand(-1.5, 1.5), 0.022, u.wy); } // 貼著水面飛：帶起一排水花
  }
}
function hitMsl(x, y, z, h) { const u = W.waterUnitAt(x, z), wet = h.kind === 'water' || h.kind === 'boat' || (u && y < u.wy + 1.5); if (wet) { y = Math.max(y, u.wy + 0.25); B.stats.water++; } B.lastBoom = { x, y, z, kind: h.kind, o: h.o, t: G.t, res: A.blast(x, y, z, 7.5, 520, 'player', { kind: 'rocket' }) }; if (h.kind === 'npc' || h.veh) B.stats.hits++; }
/* 任何爆炸（火箭筒、戰車、直升機、導彈）落在水上：大水柱，不會有焦痕、塵土 */
if (G.vfx && G.vfx.boom) { const b0 = G.vfx.boom; G.vfx.boom = function (x, y, z, R, o) { const u = W.waterUnitAt(x, z); if (!u || W.onDeck(x, z, 0) || DK.at(x, z) || y > u.wy + 3.4) return b0.apply(this, arguments); B.stats.boom = (B.stats.boom || 0) + 1; BF.boom(x, y, z, u.wy, R, o || {}); rock(x, z, R); }; }
function rock(x, z, R) { for (const v of G.vehicles) if (v.bt && !v.dead) { const d = U.dist(v.x, v.z, x, z); if (d < R * 3) { const l = toLoc(v, x, z), k = 1 - d / (R * 3); v.bt.rkV += (l[0] > 0 ? -1 : 1) * 1.5 * k; v.bt.pitchV = (v.bt.pitchV || 0) + (l[1] > 0 ? -0.25 : 0.25) * k; } } } // 大浪把附近的船晃起來

/* ================= 開船時的操作（main.js 的 updateDriving 會呼叫） ================= */
B.drive = function (v, dt, busy, prompt) {
  const T = v.bt, tc = mob(); if (!T || v.dead) return prompt; if (v.burn > 0) { B.lock = null; return '船要沉了！' + (tc ? '按「下船」' : '[F]') + '跳進水裡！'; }
  if (!busy) {
    if (Input.hit('KeyV')) { B.fp = !B.fp; G.cam.yaw = v.yaw; G.cam.pitch = B.fp ? 0.1 : 0.24; }
    aim(v, dt); seek(v, dt); if (Input.mb[0] && T.cd <= 0) { if (T.arc) fireMG(v); else if (!(T.msgT > G.t)) { T.msgT = G.t + 1.5; T.cd = 0.2; UI.sub('機槍在船頭，轉不到正後方；轉一下船頭，或用導彈。', 1.6); } } if (Input.mpressed[2] || Input.hit('KeyX')) fireMissile(v);
  } const rd = T.mis.filter(q => q.t <= 0).length, m = '導彈 ' + rd + '/4', lk = B.lock && B.lock.k >= 1 ? '（已鎖定）' : '', slow = Math.abs(v.speed) < 3.2;
  if (tc) return m + lk + '　[F] 下船'; return '[左鍵] 機槍　[右鍵] ' + m + lk + '　[空白] 急停　[V] ' + (B.fp ? '第三人稱' : '駕駛座視角') + '　[F] ' + (slow ? '下船' : '跳船');
};

/* ================= 上船、下船 ================= */
/* 船的座標（lx 左右、lz 前後、y 離水面）寫的動作時間軸 → swim.js 的 p.ledge */
function plan(v, K, done) {
  const p = P(), T = v.bt, s = Math.sin(v.yaw), c = Math.cos(v.yaw); let t = 0; const l = toLoc(v, p.x, p.z); K[0].lx = l[0]; K[0].lz = l[1]; K[0].y = p.y - T.wy; for (let i = 0; i < K.length; i++) { const k = K[i], q = K[i - 1]; t += k.dt || 0; k.t = t; if (k.lx === undefined) k.lx = q.lx; if (k.lz === undefined) k.lz = q.lz; if (k.y === undefined) k.y = q.y; k.d = k.lz; k.a = -k.lx; k.y += 0; const f = k.fx, yw = k.yaw; if (yw !== undefined || f) k.fx = pp => { if (yw !== undefined && pp.ledge) pp.ledge.yaw = yw; if (f) f(pp); }; }
  for (const k of K) k.y = T.wy + k.y; p.ledge = { ex: v.x, ez: v.z, fx: s, fz: c, tx: -c, tz: s, yaw: p.yaw, K, T: 0, done, pa: K[0].key, pb: K[0].key, pu: 0, boat: v }; p.vy = 0; p.speed = 0; p.vx = p.vz = 0; p.jumpPrep = 0; p.jumpT = undefined; p.crouch = false; p.act = null; p.vault = null; T.hold = G.t + t + 0.3; T.vx = T.vz = T.yr = 0; UI.prompt('');
}
const tilt = (v, k) => () => { v.bt.rkV += k; Sfx.noise(0.14, 0.12, 380, 'lowpass'); }, lapS = v => { const q = v.bt; S.ring(v.x, v.z, q.wy, 2.6, 0.4, false, 1.6); Sfx.noise(0.4, 0.08, 900, 'lowpass'); };
/* 從船艙後半走到駕駛座坐下 */
const inSeat = (v, p) => [{ dt: 0.38, lx: 0, lz: 0.04, y: SOLE, key: 'bwB', yaw: v.yaw }, { dt: 0.34, lx: HX * 0.45, lz: 0.1, y: SOLE - 0.18, key: 'bsit' }, { dt: 0.42, lx: HX, lz: SEAT.z, y: rootY(p), key: 'helm', fx: tilt(v, 0.12) }];
function rawEnter(v) { const p = P(); v.btIn = true; G.enterVehicle(v); v.btIn = false; if (p.veh !== v) return; p.h.g.visible = true; v.bt.hold = 0; v.dock = null; v.used = G.t; G.cam.idle = 2; B.stats.board++; B.fp = !!(G.fpv && G.fpv.on); B.hintT = B.hintT || 0; if (!(B.told > G.t)) { B.told = G.t + 240; UI.sub(mob() ? '左搖桿開船，「機槍」「導彈」在右邊，「急停」可以馬上慢下來。' : 'W 加速、S 倒退、A／D 轉彎；滑鼠瞄準，左鍵機槍、右鍵導彈，V 換成駕駛座視角。', 5); } }
B.board = function (v) {
  const p = P(); if (v.dead || v.burn > 0 || p.veh || p.ledge || p.dead) return false; const T = v.bt || deco(v), l = toLoc(v, p.x, p.z), s = l[0] >= 0 ? 1 : -1, zc = -0.76, face = v.yaw + (s > 0 ? -Math.PI / 2 : Math.PI / 2), end = () => rawEnter(v); let K;
  if (p.cur && p.cur !== 'fist' && !p.swim) { p.btGun = p.cur; G.setWeapon('fist'); }
  const cross = [{ dt: 0.34, lx: s * 0.5, lz: zc, y: 0.26, key: 'bover' }, { dt: 0.36, lx: s * 0.06, lz: zc, y: SOLE, key: 'bdown', fx: tilt(v, -s * 0.5) }], far = (x, z) => Math.hypot(x - l[0], z - l[1]);
  if (p.swim) { if (p.swimGun) { p.btGun = p.swimGun; p.swimGun = null; } p.swim = null; UI.prompt(''); const drip = () => lapS(v); K = [{ key: 'tread' }, { dt: 0.25 + far(s * 1.62, zc) / 1.7, lx: s * 1.62, lz: zc, y: -1.45, key: 'tread', yaw: face }, { dt: 0.4, lx: s * 1.5, y: GUN - 1.85, key: 'reach' }, { dt: 0.34, lx: s * 1.4, y: GUN - 1.5, key: 'bhang', fx: tilt(v, s * 0.35) }, { dt: 0.55, lx: s * 1.3, y: GUN - 0.8, key: 'bpush', fx: drip }, { dt: 0.22, lx: s * 1.27, y: GUN - 0.76, key: 'bpush' }, { dt: 0.5, lx: s * 1.0, y: GUN - 0.52, key: 'bknee' }, ...cross, ...inSeat(v, p)]; } // 抓住船邊 → 撐上來 → 跨進船艙
  else { const y0 = p.y - T.wy, high = y0 > 0.8 || !DK.at(p.x, p.z); if (!high || W.stairAt(p.x, p.z)) { const n = Math.max(1, Math.round(far(s * 1.5, zc) / 0.65)); K = [{ key: 'stand' }]; for (let i = 1; i <= n; i++) K.push({ dt: 0.3, lx: lp(l[0], s * Math.min(Math.abs(l[0]), 1.5), i / n), lz: lp(l[1], zc, i / n), y: y0, key: i % 2 ? 'bwA' : 'bwB', yaw: i === n ? face : v.yaw + Math.atan2(s * 1.5 - l[0], zc - l[1]) }); K.push({ dt: 0.4, lx: s * 1.0, lz: zc, y: GUN, key: 'bup', yaw: face, fx: tilt(v, s * 0.3) }, ...cross, ...inSeat(v, p)); }
    else { const rail = W.stairGap(p.x, p.z) ? 0 : 1.17; K = [{ key: 'stand' }, { dt: 0.35, lz: lp(l[1], zc, 0.5), y: y0, key: rail ? 'grab' : 'stand', yaw: face }]; if (rail) K.push({ dt: 0.6, lx: lp(l[0], s * 0.9, 0.55), lz: lp(l[1], zc, 0.8), y: y0 + rail - 0.72, key: 'over' }); K.push({ dt: 0.42, lx: s * 0.2, lz: zc, y: SOLE, key: 'land', fx: tilt(v, s * 0.9) }, { dt: 0.25, key: 'stand' }, ...inSeat(v, p)); } } // 矮岸：翻過圍籬跳進船裡
  plan(v, K, end); const hk = k => p.ledge.K.find(q => q.key === k); if (hk('bhang')) p.ledge.hold = { s, z: zc, t0: hk('reach').t, t1: hk('bhang').t, t2: hk('bknee').t, t3: hk('bover').t - 0.1 }; return true;
};
/* 旁邊哪裡可以下船：碼頭 → 親水階梯 → 矮的岸 */
B.landing = function (v) {
  const T = v.bt; let best = null, bs = 1e9; const put = (x, z, y, w, o) => { const l = toLoc(v, x, z), q = Math.max(0, Math.abs(l[0]) - 1.1) + Math.abs(l[1] + 0.76) * 0.35 + w; if (q < bs && Math.abs(l[1]) < 3.4) { bs = q; best = Object.assign({ x, z, y, s: l[0] >= 0 ? 1 : -1, lx: l[0], lz: l[1] }, o); } };
  for (const s of [1, -1]) for (const lz of [-0.76, -1.6, 0.2, 1.2, -2.4, 2]) for (let o = 1.45; o <= 2.9; o += 0.25) { const q = local(v, s * o, lz), d = DK.at(q[0], q[1], -0.22); if (d && d.pon && !DK.posts(d.d).some(k => Math.hypot(k[0] - d.a, k[1] - d.o) < k[2] + 0.3)) { put(q[0], q[1], d.y, 0, { kind: 'dock', dk: d.d }); break; } const st = W.stairAt(q[0], q[1]); if (st && st.y < T.wy + 1.1 && st.y > T.wy - 0.6) { put(q[0], q[1], st.y, 0.5, { kind: 'stair' }); break; } }
  if (!best && T.wy > -0.95) for (const s of [1, -1]) for (const lz of [-0.76, 0.4, -2, 1.6]) { const a = local(v, s * 1.1, lz), b = W.bankNear(a[0], a[1], 1.7); if (!b || W.inCorr(b.x, b.z, 0.3)) continue; for (let d = 0.8; d <= 1.8; d += 0.2) { const x = b.x + b.nx * d, z = b.z + b.nz * d; if (W.wetAt(x, z) || W.hitsSolid(x, z, 0.42)) continue; const l = toLoc(v, x, z); if (l[0] * s < 1.2) continue; put(x, z, W.groundY(x, z), 1, { kind: 'bank', rail: W.stairGap(b.x - b.nx * 0.3, b.z - b.nz * 0.3) ? 0 : 1.17, bx: b.x, bz: b.z }); break; } }
  return best;
};
function gunBack(p) { if (p.btGun) { if (p.weapons && p.weapons[p.btGun]) G.setWeapon(p.btGun); p.btGun = null; } }
function rawExit(v) { const p = P(); v.driver = null; v.inp = null; p.veh = null; p.h.g.visible = true; p.yaw = v.yaw; p.vy = 0; p.speed = 0; p.hwRi = -1; B.lock = null; lockBox(false); Sfx.engine(false, 0); G.shake = Math.min(G.shake, 0.3); v.used = G.t; if (G.cam) { G.cam.pitch = Math.max(G.cam.pitch, 0.18); } }
function jumpOff(v, s, k) { const p = P(), T = v.bt, c = Math.cos(v.yaw), sn = Math.sin(v.yaw), u = W.waterUnitAt(v.x, v.z); p.y = T.wy + GUN; p.wfall = { vx: c * s * 2.4 * k + T.vx * 0.55, vz: -sn * s * 2.4 * k + T.vz * 0.55, wy: T.wy, u }; p.vy = 3.1 * k; p.jumpT = 0; p.jumpPrep = 0; p.landT = 0; }
B.leave = function (v) { // 正常下船
  const p = P(), T = v.bt; if (Math.abs(v.speed) > 3.2) { const s = T.yr > 0 ? -1 : 1, q = local(v, s * 1.3, -0.6); rawExit(v); p.x = q[0]; p.z = q[1]; if (!W.wetAt(p.x, p.z)) { p.x = v.x; p.z = v.z; } jumpOff(v, s, 1.1); UI.sub('跳船！', 1.2); B.stats.leave++; return true; } // 還在跑：直接跳進水裡
  const L = B.landing(v), s = L ? L.s : 1, face = v.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2), q0 = local(v, HX, SEAT.z); rawExit(v); p.x = q0[0]; p.z = q0[1]; p.y = T.wy + rootY(p);
  const K = [{ key: 'helm' }, { dt: 0.4, lx: HX * 0.45, lz: 0.08, y: SOLE - 0.18, key: 'bsit' }, { dt: 0.34, lx: 0, lz: -0.2, y: SOLE, key: 'bwA', yaw: face }, { dt: 0.34, lx: s * 0.06, lz: -0.76, y: SOLE, key: 'bwB' }, { dt: 0.36, lx: s * 0.52, lz: -0.76, y: 0.26, key: 'bup', yaw: face, fx: tilt(v, s * 0.4) }, { dt: 0.34, lx: s * 1.0, lz: -0.76, y: GUN, key: 'bover' }];
  if (L && L.kind === 'bank' && L.rail) K.push({ dt: 0.5, lx: lp(s, L.lx, 0.55), lz: lp(-0.76, L.lz, 0.55), y: L.rail - 0.72 - T.wy, key: 'over', fx: tilt(v, -s * 0.8) });
  if (L) { K.push({ dt: L.kind === 'bank' ? 0.4 : 0.34, lx: L.lx, lz: lp(-0.76, L.lz, 1), y: L.y - T.wy, key: 'land', fx: L.rail ? undefined : tilt(v, -s * 0.5) }, { dt: 0.28, key: 'stand' }); plan(v, K, pp => { pp.y = W.groundY(pp.x, pp.z); gunBack(pp); v.bt.hold = 0; }); }
  else { UI.sub('旁邊沒有碼頭，直接跳進水裡。', 2); plan(v, K, () => { v.bt.hold = 0; jumpOff(v, s, 1); if (P().btGun) { P().swimGun = P().btGun; P().btGun = null; } }); }
  B.stats.leave++; B.lastLand = L; return true;
};
function wrapExit() {
  const x0 = G.exitVehicle; if (!x0 || x0.boat) return; const f = function (force) {
    const p = P(), v = p.veh; if (!v || !v.bt) return x0.apply(this, arguments); if (!force && !v.dead && !(v.burn > 0)) return B.leave(v);
    if (!force) { const s = Math.random() < 0.5 ? 1 : -1, q = local(v, s * 1.2, -0.6); rawExit(v); p.x = q[0]; p.z = q[1]; jumpOff(v, s, 1.25); return; }
    const L = v.dead ? null : B.landing(v); rawExit(v); p.ledge = null; gunBack(p); if (L) { p.x = L.x; p.z = L.z; p.y = L.y; } else { const q = local(v, 0, -0.5); p.x = q[0]; p.z = q[1]; p.y = v.bt.wy + SOLE; B.wetT = G.t; } // 被迫下船（死掉、被捕、傳送）
  }; Object.assign(f, x0); f.boat = true; G.exitVehicle = f;
}
function wrapHurt() { const h0 = G.hurtPlayer; if (!h0 || h0.boat) return; const f = function (d, src) { const p = P(); if (p.veh && p.veh.bt && d < 400) d *= 0.6; return h0.call(this, d, src); }; Object.assign(f, h0); f.boat = true; G.hurtPlayer = f; }

/* 站的位置離船身多遠（超過就不能上船） */
const r0 = E.reachDist; E.reachDist = function (v, x, z) { if (!v.spec.boat) return r0.apply(this, arguments); if (v.dead || v.burn > 0) return 1e9; const p = P(); if (p && x === p.x && z === p.z && Math.abs((p.swim ? v.y : p.y) - v.y) > 1.3) return 1e9; const l = toLoc(v, x, z); return Math.hypot(Math.max(0, Math.abs(l[0]) - 1.05), Math.max(0, Math.abs(l[1]) - 3.1)) / 1.9 * 3.3; };
const nearBoat = (p, m) => { let b = null, bd = m; for (const v of G.vehicles) { if (!v.bt || v.dead) continue; const d = E.reachDist(v, p.x, p.z); if (d < bd) { bd = d; b = v; } } return b; };

/* ================= 水裡：爬上碼頭、爬上船、不會穿過碼頭和船；從碼頭跳水 ================= */
const PW = DK.dim.PW, PL = DK.dim.PL;
function dockEdge(p) { const q = DK.at(p.x, p.z, 0.95); if (!q) { return null; } const d = q.d, H = PL / 2; let a = q.a, o = q.o; const c = [[H - a, 1, 0], [a + H, -1, 0], [d.Lg + PW - o, 0, 1], [o - d.Lg, 0, -1]].map(k => [Math.abs(k[0]), k[1], k[2]]).sort((x, y) => x[0] - y[0])[0]; a = cl(a, -H + 0.5, H - 0.5); o = cl(o, d.Lg + 0.5, d.Lg + PW - 0.5); if (c[1]) a = c[1] * H; else o = c[2] > 0 ? d.Lg + PW : d.Lg; const e = DK.pt(d, a, o), n = [d.tx * c[1] + d.nx * c[2], d.tz * c[1] + d.nz * c[2]]; if (DK.posts(d).some(k => Math.hypot(k[0] - (a - c[1] * 0.5), k[1] - (o - c[2] * 0.5)) < k[2] + 0.35)) return null; return { d, x: e[0], z: e[1], nx: n[0], nz: n[1] }; }
B.climbDock = function () { // 抓住碼頭邊緣 → 撐上來 → 站起來
  const p = P(), e = dockEdge(p); if (!p.swim || !e) return false; const dk = e.d.deck, fx = -e.nx, fz = -e.nz, K = [{ key: 'tread' }, { t: 0.4, d: -0.42, a: 0, y: dk - 1.85, key: 'reach' }, { t: 0.7, d: -0.36, a: 0, y: dk - 1.55, key: 'hang', fx: () => S.ring(p.x, p.z, e.d.wy, 1, 0.5, false, 1.2) }, { t: 1.3, d: -0.3, a: 0, y: dk - 0.95, key: 'push', fx: () => Sfx.noise(0.35, 0.08, 1100, 'lowpass') }, { t: 1.8, d: 0.04, a: 0, y: dk - 0.35, key: 'knee' }, { t: 2.25, d: 0.22, a: 0, y: dk, key: 'bdown' }, { t: 2.6, d: 0.62, a: 0, y: dk, key: 'stand' }], tx = -fz, tz = fx;
  p.swim = null; UI.prompt(''); K[0].t = 0; K[0].d = (p.x - e.x) * fx + (p.z - e.z) * fz; K[0].a = (p.x - e.x) * tx + (p.z - e.z) * tz; K[0].y = p.y; p.ledge = { ex: e.x, ez: e.z, fx, fz, tx, tz, yaw: Math.atan2(fx, fz), K, T: 0, pa: 'tread', pb: 'tread', pu: 0, done: q => { q.y = W.groundY(q.x, q.z); if (q.swimGun) { if (q.weapons[q.swimGun]) G.setWeapon(q.swimGun); q.swimGun = null; } } }; p.vy = 0; p.speed = 0; p.jumpPrep = 0; p.jumpT = undefined; B.stats.climb = (B.stats.climb || 0) + 1; return true;
};
const f0 = S.foot; S.foot = function (dt, busy) {
  const p = P(); if (p.vault && p.vault.dock) { const c = p.vault; p.vault = null; p.wfall = { vx: c.vx, vz: c.vz, wy: c.u.wy, u: c.u }; p.vy = 3.4; p.jumpT = 0; p.jumpPrep = 0; p.crouch = false; Sfx.noise(0.1, 0.1, 500, 'lowpass'); }
  if (p.swim && !p.ledge) { const bt = nearBoat(p, 3.3), e = !bt || Input.hit('Space') ? dockEdge(p) : null; if (!busy && !(p.swim.surf > 0.4)) { if (bt && Input.hit('KeyF')) { B.board(bt); return true; } if (e && Input.hit('Space')) { B.climbDock(); return true; } } const r = f0.call(this, dt, busy); if (p.swim) { for (let k = 0; k < 2; k++) { const q = DK.at(p.x, p.z, 0.34); if (q && (q.pon || q.o > 0.7)) { const H = PL / 2 + 0.35, d = q.d, c = q.pon ? [[H - q.a, 1, 0], [q.a + H, -1, 0], [d.Lg + PW + 0.35 - q.o, 0, 1], [q.o - d.Lg + 0.35, 0, -1]] : [[DK.dim.GW / 2 + 0.35 - q.a, 1, 0], [q.a + DK.dim.GW / 2 + 0.35, -1, 0]]; c.sort((x, y) => x[0] - y[0]); const m = c[0], t = DK.pt(d, q.a + m[0] * m[1], q.o + m[0] * m[2]); if (S.freeAt(t[0], t[1], 0.2)) { p.x = t[0]; p.z = t[1]; } } }
      for (const v of G.vehicles) if (v.bt && !v.dead && Math.abs(v.x - p.x) < 5 && Math.abs(v.z - p.z) < 5) { const ox = p.x, oz = p.z; if (E.pushOut(p, 0.3, v) && !W.wetAt(p.x, p.z)) { p.x = ox; p.z = oz; } }
      if (!G.busy) { if (bt) UI.prompt('[F] 爬上快艇'); else if (dockEdge(p)) UI.prompt('[空白鍵] 爬上碼頭'); } } return r; }
  return f0.call(this, dt, busy);
};
const vi = S.vaultInto; S.vaultInto = function (gy, fx, fz) { // 站在碼頭上往水裡跳：沒有欄杆，助跑一步直接跳；離邊緣還遠就當成原地跳
  const p = P(), on = DK.at(p.x, p.z, 0.05); if (!on) return vi.apply(this, arguments); if (!on.pon) return null; for (let d = 0.2; d <= 1.5; d += 0.1) { const x = p.x + fx * d, z = p.z + fz * d; if (DK.at(x, z, 0.02)) continue; const tx = p.x + fx * (d + 1.1), tz = p.z + fz * (d + 1.1), u = W.waterUnitAt(tx, tz); if (!u || !S.freeAt(tx, tz, 0.5) || DK.at(tx, tz, 0.3)) return null; for (const v of G.vehicles) if (v.bt && !v.dead) { const l = toLoc(v, tx, tz); if (Math.abs(l[0]) < 1.5 && Math.abs(l[1]) < 3.9) return null; } return { water: true, dock: true, u, vx: fx * 2.9, vz: fz * 2.9, t: 0 }; } return null;
};

/* ================= 沉船 ================= */
function sink(v) {
  const p = P(), T = v.bt, on = p.veh === v, q = local(v, 0, -2.2); v.burn = 0; v.hp = 0; v.dead = true; v.wreckT = 0; v.speed = 0; T.sink = 0; T.hold = 0; B.stats.sunk++; B.lock = null;
  if (on) { const s = Math.random() < 0.5 ? 1 : -1, e = local(v, s * 1.35, 0); rawExit(v); p.x = e[0]; p.z = e[1]; jumpOff(v, s, 1.6); if (p.btGun) { p.swimGun = p.btGun; p.btGun = null; } G.hurtPlayer(22, null); UI.sub('船炸掉了！你掉進水裡。', 2.5); }
  v.g.geometry = BM.hullGeo(T.s, mob() ? 0 : 1, true); T.mask.visible = T.glass.visible = T.line.visible = T.beam.visible = false; if (T.spray) T.spray.visible = false; for (const l of T.lamps) l.visible = false; for (const m of T.mis) m.m.visible = false; T.dash.visible = false; T.glass.geometry = empty();
  const all = [T.mot[0], T.mot[1], T.tur, T.gun, T.wheel]; B.burnt = B.burnt || new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.95, metalness: 0.1 }); for (const o of all) o.material = B.burnt; if (G.vfx) { G.vfx.boom(q[0], T.wy + 0.7, q[1], 7, { kind: 'car' }); for (let i = 0; i < 3; i++) { const e = local(v, U.rand(-0.6, 0.6), U.rand(-2.4, 0.6)); T.fl2 = T.fl2 || []; T.fl2.push(G.vfx.flame(e[0], T.wy + 0.5, e[1], 4.2, 0.7)); } }
  for (const n of G.npcs.slice()) { const d = U.dist(n.x, n.z, v.x, v.z); if (n.hp > 0 && d < 6) E.hurtNPC(n, 120 * (1 - d / 6), v.blame ? 'player' : null, 'car'); } for (const o of G.vehicles) if (o !== v && !o.dead) { const d = U.dist(o.x, o.z, v.x, v.z); if (d < 6) E.damageVeh(o, 60 * (1 - d / 6), v.blame); } E.panic(v.x, v.z, 40); floats(v);
}
let FLT = []; function floats(v) { // 漂在水面上的救生衣、坐墊
  const T = v.bt, b = G.boatFx._flt || (G.boatFx._flt = (() => { const a = new Batch(), c = new Batch(); BM.pb(a, 'cloth'); for (const s of [-1, 1]) BM.rb(a, s * 0.13, 0.03, 0, 0.12, 0.05, 0.26, 0.5, 0xff6a14, 16, 8); BM.rb(a, 0, 0.04, -0.24, 0.16, 0.045, 0.07, 0.6, 0xff6a14, 14, 8); for (const z of [-0.06, 0.12]) a.box(0, 0.085, z, 0.5, 0.008, 0.035, { color: 0xe9efe9 }); BM.pb(c, 'leather'); BM.rb(c, 0, 0.02, 0, 0.23, 0.055, 0.22, 0.45, 0xd8cfbb, 18, 8); return [a.geo(), c.geo()]; })());
  for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28, m = new THREE.Mesh(b[i % 2], G.mat.pbr); G.scene.add(m); FLT.push({ m, x: v.x + Math.cos(a) * 0.6, z: v.z + Math.sin(a) * 0.6, vx: Math.cos(a) * U.rand(0.6, 1.5), vz: Math.sin(a) * U.rand(0.6, 1.5), y: T.wy + 0.5, vy: U.rand(2, 4), wy: T.wy, r: a, t: 0 }); }
}
function tickFloats(dt) { for (let i = FLT.length - 1; i >= 0; i--) { const q = FLT[i]; q.t += dt; if (q.t > 45) { G.scene.remove(q.m); FLT.splice(i, 1); continue; } const x = q.x + q.vx * dt, z = q.z + q.vz * dt; if (okAt(x, z, q.wy)) { q.x = x; q.z = z; } else { q.vx *= -0.3; q.vz *= -0.3; } const k = Math.exp(-dt * 0.8); q.vx *= k; q.vz *= k; q.vy -= 9.8 * dt; q.y += q.vy * dt; if (q.y < q.wy) { if (q.vy < -1) BF.column(q.x, q.z, q.wy, 0.5); q.y = q.wy; q.vy = 0; } const u = q.t > 40 ? (q.t - 40) * 0.08 : 0; q.m.position.set(q.x, q.y + Math.sin(q.t * 1.7 + q.r) * 0.02 - u, q.z); q.m.rotation.set(Math.sin(q.t * 1.3 + q.r) * 0.1, q.r + q.t * 0.12, Math.sin(q.t * 1.6) * 0.1); } }
function sinking(v, dt) { // 船尾先進水，船頭翹起來，慢慢滑下去
  const T = v.bt; v.wreckT += dt; T.sink += dt; const t = T.sink, e = sm(1, 11.5, t); if (T.wake) { T.wk = 0; } T.vx *= Math.exp(-dt); T.vz *= Math.exp(-dt); if (t > 12.5) { v.g.visible = false; v.g.position.y = -30; return; }
  v.g.position.set(v.x, T.wy - 0.1 * t * (1 - e) - e * 5 + Math.sin(t * 2) * 0.03 * (1 - e), v.z); v.g.rotation.set(-(0.1 * sm(0, 1.5, t) + 0.92 * sm(1.5, 8.5, t)), v.yaw, 0.28 * sm(0.5, 7, t) * (v.vid % 2 ? 1 : -1)); v.y = T.wy; if (T.fl2) for (const f of T.fl2) f.y = Math.max(T.wy + 0.05, v.g.position.y + 0.5);
  const bow = local(v, U.rand(-0.8, 0.8), U.rand(-3, 2.5)); if (Math.random() < dt * 26 * (1 - sm(9, 12, t))) { BF.drop(bow[0], T.wy + 0.02, bow[1], U.rand(-0.5, 0.5), U.rand(0.6, 1.9), U.rand(-0.5, 0.5), U.rand(0.015, 0.035), T.wy); if (Math.random() < 0.14) S.ring(bow[0], bow[1], T.wy, U.rand(0.6, 1.8), 0.5, Math.random() < 0.5, 1.4); } if (t < 7 && Math.random() < dt * 12) FX.part(bow[0], T.wy + 0.8, bow[1], 'smoke', 1, 0.8); if (t > 2 && t < 10 && Math.random() < dt * 9) BF.white({ x: bow[0], y: T.wy + 0.05, z: bow[1], vx: U.rand(-0.5, 0.5), vy: U.rand(0.8, 2), vz: U.rand(-0.5, 0.5), drag: 1, grav: 5, life: U.rand(0.4, 0.8), s0: 0.2, s1: U.rand(0.7, 1.3), a0: 0.7, a1: 0, c0: 0xf2f7f7, c1: 0xe4eeee, fadeIn: 0.1 }); T.glT = (T.glT || 0) - dt; if (T.glT <= 0 && t < 9.5) { T.glT = U.rand(0.25, 0.6); Sfx.noise(0.3, 0.16 * Sfx.vol(v.x, v.z), U.rand(250, 480), 'lowpass'); }
}

/* ================= 聲音：船尾馬達（怠速「噗噗」）、水聲 ================= */
const e0 = Sfx.engine; Sfx.engine = function (on, ratio, sc) {
  const v = P() && P().veh; if (!on || !v || !v.bt || !this.ctx) return e0.apply(this, arguments); const T = v.bt, t = this.ctx.currentTime, r = T.rpm; this.eg.gain.setTargetAtTime(0.022 + 0.085 * sm(0.2, 0.9, r), t, 0.08); this.eo.frequency.setTargetAtTime(38 + r * 118, t, 0.09); this.ef.frequency.setTargetAtTime(220 + r * 1150, t, 0.1);
  if (t >= (B.pop || 0)) { const it = 0.15 - 0.115 * sm(0.14, 0.75, r); B.pop = t + it * U.rand(0.9, 1.12); if (r < 0.75) { this.noise(0.07, 0.24 * (1 - r), 210, 'lowpass'); this.tone(56 + r * 46, 0.055, 0.1 * (1 - r * 0.8), 'sine', 36); } } // 噗、噗、噗
  const sp = Math.abs(T.u || 0); if (t >= (B.hiss || 0)) { B.hiss = t + 0.2; if (sp > 1) this.noise(0.34, Math.min(0.2, 0.015 + sp * 0.0095), 700 + sp * 95, 'lowpass'); else if (Math.random() < 0.12) this.noise(0.4, 0.04, 800, 'lowpass'); } // 水被切開的聲音、停著時水拍船身
};

/* ================= 碼頭：靠近才蓋、旁邊停一艘船 ================= */
const DKR = () => mob() ? 190 : 290;
function buildDock(d) {
  const Q = mob() ? 0 : 1, g = DK.geo(d, Q), o = d.obj = new THREE.Group(); o.position.set(d.x, 0, d.z); o.rotation.y = d.ry; const add = (geo, mat, sh) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !!sh; m.receiveShadow = !!sh; o.add(m); return m; };
  add(g.b, G.mat.pbr, true); add(g.glow, W.glowMat); const pl = add(g.pool, W.poolMat); pl.renderOrder = 3; d.pool = pl; const tx = DK.signTex(d), mt = new THREE.MeshLambertMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0 }), sg = DK.SGN; d.sgM = mt; for (const s of [-1, 1]) { const m = add(new THREE.PlaneGeometry(1.46, 0.912), mt); m.position.set(sg.a, 1.5, sg.o + s * 0.036); if (s < 0) m.rotation.y = Math.PI; }
  d.rope = add(DK.ropeGeo(d), G.mat.pbr, true); o.updateMatrixWorld(true); o.traverse(m => { m.matrixAutoUpdate = false; }); G.scene.add(o);
}
function dropDock(d) { if (!d.obj) return; G.scene.remove(d.obj); d.obj.traverse(m => { if (m.isMesh) m.geometry.dispose(); }); d.sgM.map.dispose(); d.sgM.dispose(); d.obj = null; }
const moored = d => d.v && !d.v.removed && !d.v.dead && d.v.dock === d;
function park(d) { const b = DK.berth(d); d.v = B.spawn(b.x, b.z, b.yaw, { sch: Math.floor(W.hash(Math.round(d.x), Math.round(d.z)) * SCH.length) }); d.v.dock = d; d.v.parked = true; }
let dkT = 0; B.near = [];
function docks(dt) {
  dkT -= dt; if (dkT > 0) return; dkT = 0.35; const p = P(), R = DKR(), n = 1 - (G.dayF === undefined ? 1 : G.dayF); DK.need(p.x, p.z); B.near.length = 0; let left = 1;
  for (const d of DK.list) { const m = U.dist(d.x, d.z, p.x, p.z); if (m < R) { if (!d.obj && left-- > 0) { buildDock(d); dkT = 0.06; } B.near.push(d); } else if (m > R + 70) { if (d.obj) dropDock(d); if (moored(d) && d.v !== p.veh) { E.removeVeh(d.v); d.v = null; } } }
  for (const d of B.near) { if (!d.obj) continue; d.pool.visible = n > 0.3; d.sgM.emissiveIntensity = n * 0.55;
    if (d.v && d.v.dock === d) { const b = DK.berth(d); if (U.dist(d.v.x, d.v.z, b.x, b.z) > 1.1) d.v.dock = null; } // 被撞開、被打跑：纜繩鬆掉
    if (!moored(d)) { if (d.goneT === undefined && d.v) d.goneT = G.t; const b = DK.berth(d), far = U.dist(p.x, p.z, d.x, d.z) > 55, busy = G.vehicles.some(v => v.bt && !v.removed && U.dist(v.x, v.z, b.x, b.z) < 6.5); if (!busy && (!d.v || (far && G.t - d.goneT > 60)) && B.fits(b.x, b.z, b.yaw)) { park(d); d.goneT = undefined; } } d.rope.visible = moored(d); }
  for (const v of G.vehicles.slice()) if (v.bt && v.parked && !v.dock && v !== p.veh && !v.mine && !v.dead && U.dist(v.x, v.z, p.x, p.z) > 200) E.removeVeh(v); // 開出去丟著不管的船收掉，碼頭會再停一艘
}
B.docks = docks; B.park = park; B.dropDock = dropDock;

/* ================= 自己的快艇（數字列的 =） ================= */
const DIR8 = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'], dirOf = (dx, dz) => DIR8[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
const clearOf = (x, z, self) => !G.vehicles.some(o => o !== self && o.bt && !o.removed && !o.dead && U.dist(o.x, o.z, x, z) < 7.2);
B.find = function (self) { // 附近的水面上放得下一艘船的位置：先看碼頭，再看岸邊（離玩家最近、上得去的優先）
  const p = P(); if (p.roof || (p.y > 1.5 && !p.veh)) return null; DK.need(p.x, p.z); const near = DK.nearest(p.x, p.z); if (near && near.m < 48) { const d = near.d, b = DK.berth(d); if (moored(d) && d.v !== self && d.v !== p.veh) { E.removeVeh(d.v); d.v = null; } if (clearOf(b.x, b.z, self) && B.fits(b.x, b.z, b.yaw)) return { x: b.x, z: b.z, yaw: b.yaw, y: d.wy, dock: d }; }
  let best = null, bs = 1e9; const tr = (x, z, yaw, w) => { const u = B.fits(x, z, yaw); if (!u || !clearOf(x, z, self)) return; const d = U.dist(x, z, p.x, p.z), st = W.stairGap && u.wy < -1 ? 6 : 0, sc = d + w + st; if (sc < bs) { bs = sc; best = { x, z, yaw, y: u.wy, u }; } };
  if (p.swim) for (let r = 4; r <= 12; r += 2) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; for (const y of [a, a + 1.57]) tr(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, y, 0); }
  for (let r = 2; r <= 46 && !(best && bs < r); r += 4) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, b = W.bankNear(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 5); if (!b || b.u.kind === 'drain') continue; for (const o of [1.5, 1.75]) { const x = b.x - b.nx * o, z = b.z - b.nz * o, y0 = Math.atan2(-b.nz, b.nx); for (const y of [y0, y0 + Math.PI]) tr(x, z, y, o); } }
  return best;
};
const EQ = G.equip; if (EQ && EQ.own) EQ.own.boat = { id: 'boat', name: '快艇', key: '=', v: null, deadAt: -1e9, ok: () => true, find: v => B.find(v), spawn: s => { const v = B.spawn(s.x, s.z, s.yaw, { sch: 0 }); if (s.dock) { v.dock = s.dock; s.dock.v = v; } return v; },
  say: s => s.dock ? '快艇停在' + s.dock.name + '了，按 F 上船。' : s.y > -0.95 ? '快艇停在岸邊了，走過去按 F 上船。' : '快艇停在河面上了：從階梯或爬梯下水，游過去按 F 上船。', fx: s => { BF.column(s.x, s.z, s.y, 1.6); S.ring(s.x, s.z, s.y, 5, 0.7, false, 2); },
  miss: () => { const p = P(); if (p.roof) { UI.sub('在屋頂上叫不到快艇，先下樓。', 2.2); return; } DK.all(); const n = DK.nearest(p.x, p.z); if (!n) { UI.sub('附近沒有夠大的水面可以停快艇。', 2.4); return; } B.go(n.d, true); UI.sub('附近沒有夠大的水面。最近的是【' + n.d.name + '】，往' + dirOf(n.d.x - p.x, n.d.z - p.z) + ' ' + (n.m < 1000 ? Math.round(n.m) + ' 公尺' : (n.m / 1000).toFixed(1) + ' 公里') + '，路線已經標在地圖上。', 5); } };

/* ================= 地圖、導航、計程車、光環 ================= */
B.go = function (d, quiet) { G.waypoint = { x: d.cb.x, z: d.cb.z, name: d.name, dock: d, msg: '到' + d.name + '了：沿著石板路走到浮台，站在船邊按 F 上船。' }; if (!quiet) UI.sub('導航到【' + d.name + '】。' + (U.dist(P().x, P().z, d.x, d.z) < 1500 ? '' : '（按 T 也可以叫計程車去）'), 4); return G.waypoint; };
function icon(c, X, Y, r, dark) { c.save(); c.translate(X, Y); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = dark ? '#0b4d78' : '#1390d4'; c.fill(); c.lineWidth = Math.max(1.2, r * 0.2); c.strokeStyle = '#fff'; c.stroke(); const k = r / 10; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-6.6 * k, 0.6 * k); c.lineTo(6.9 * k, -0.6 * k); c.quadraticCurveTo(5 * k, 4.2 * k, 1.5 * k, 4.4 * k); c.lineTo(-5.6 * k, 4.4 * k); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-2.6 * k, -0.4 * k); c.lineTo(-0.6 * k, -4.4 * k); c.lineTo(1.4 * k, -4.4 * k); c.lineTo(2.6 * k, -1 * k); c.closePath(); c.fill(); c.restore(); }
B.icon = icon; B.drawn = []; let allT = 0;
G.mapMarks.push((c, toPx, o) => {
  const p = P(); if (o.mini) { const r = U.clamp(p.veh && p.veh.bt ? 900 : 420, 0, 2000); let n = 0; const L = DK.list.filter(d => U.dist(d.x, d.z, p.x, p.z) < r).sort((a, b) => U.dist(a.x, a.z, p.x, p.z) - U.dist(b.x, b.z, p.x, p.z)); for (const d of L) { const q = toPx(d.x + d.nx * d.Lg, d.z + d.nz * d.Lg), m = Math.hypot(q[0] - o.S / 2, q[1] - o.S / 2), R = o.S / 2 - 12; if (m > R) { if (n++ > 0) continue; icon(c, o.S / 2 + (q[0] - o.S / 2) * R / m, o.S / 2 + (q[1] - o.S / 2) * R / m, 6.5); } else icon(c, q[0], q[1], 7.5); } for (const v of G.vehicles) if (v.bt && v.mine && !v.dead && v !== p.veh) { const q = toPx(v.x, v.z); o.mark && o.mark(v.x, v.z, '#8fe3ff', 5, '', false); void q; } return; }
  const k = UI.bigFs ? UI.bigFs() : 1, occ = o.occ || (B.occ = []); if (!o.occ) occ.length = 0; B.drawn.length = 0; const r = (o.sc < 0.12 ? 6.5 : 9) * k, es = o.sc / (o.k || 1), gap = es >= 0.16 ? 0 : (o.far || es < 0.04 ? 62 : 34) * k, LP = W.anchors.ltPond, top = d => LP && U.dist(d.x, d.z, LP.x, LP.z) < 400 ? 1e6 : d.w || 0, L = gap ? DK.list.slice().sort((a, b) => top(b) - top(a)) : DK.list; /* 五個區有一百多座碼頭：縮小的時候大的先畫，隔開一段距離、不蓋到字和別的圖示，放大才全部出現 */
  for (const d of L) { const q = toPx(d.x, d.z); if (q[0] < -10 || q[1] < -10 || q[0] > o.S + 10 || q[1] > o.S + 10 || (o.under && o.under(q[0], q[1]))) continue; if (gap && (B.drawn.some(u => Math.hypot(u.X - q[0], u.Y - q[1]) < gap) || (o.occ && UI.mapHit(o.occ, q[0] - r, q[1] - r, r * 2, r * 2)))) continue; icon(c, q[0], q[1], r); occ.push([q[0] - r, q[1] - r, r * 2, r * 2]); B.drawn.push({ d, X: q[0], Y: q[1], r }); }
});
let hwPts = null, hwN = -1; /* 國道主線、匝道每 10 公尺一點（大地圖上的橘線），路網變了才重算 */
function hwSamples() { if (hwPts && hwN === W.edges.length) return hwPts; hwN = W.edges.length; hwPts = []; for (const e of W.edges) if (e.mw > 0) for (let s = 0; s < e.len + 10; s += 10) { const q = W.edgePt(e, Math.min(s, e.len), 0); hwPts.push(q.x, q.z); } return hwPts; }
(G.mapLabels = G.mapLabels || []).push((c, toPx, o) => { /* 碼頭名字最後排：避開地標、任務的人、國道標示、手機的地圖按鈕，也不蓋在國道的橘線上（找不到空位就只畫圖示） */
  const k = UI.bigFs ? UI.bigFs() : 1; if (o.sc < 0.16 || !B.drawn.length) { for (const q of B.drawn) q.lab = null; return; }
  const H = hwSamples(), hb = Math.max(5, 14 * o.sc), sp = []; for (let i = 0; i < H.length; i += 2) { const t = toPx(H[i], H[i + 1]); if (t[0] > -hb && t[1] > -hb && t[0] < o.S + hb && t[1] < o.S + hb) sp.push(t[0], t[1]); }
  for (const q of B.drawn) { const occ = o.occ.slice(); for (let i = 0; i < sp.length; i += 2) if (Math.abs(sp[i] - q.X) < 240 && Math.abs(sp[i + 1] - q.Y) < 240) occ.push([sp[i] - hb, sp[i + 1] - hb, hb * 2, hb * 2]);
    q.lab = UI.mapLabel(c, { S: o.S, occ }, q.X, q.Y, q.r + 3, q.d.name, { size: 12.5 * k, color: '#e2f5ff', bg: 'rgba(9,52,82,.92)', border: '#58c0f0' }); if (q.lab) o.occ.push(q.lab); }
});
B.hit = function (X, Y, fs) { let b = null, bd = 1e9; for (const q of B.drawn) { const d = Math.hypot(q.X - X, q.Y - Y); if ((d < q.r + 9 * (fs || 1) || (q.lab && UI.mapHit([q.lab], X - 2, Y - 2, 4, 4))) && d < bd) { bd = d; b = q.d; } } return b; };
B.taxi = function () { const p = P(), L = DK.list.slice().sort((a, b) => U.dist(a.x, a.z, p.x, p.z) - U.dist(b.x, b.z, p.x, p.z)).slice(0, 3); return L.map(d => ['快艇碼頭：' + d.name, d.cb.x, d.cb.z]); };
if (G.marks) G.marks.extra.push(() => { const p = P(); if (p.veh && p.veh.bt) return null; const w = G.waypoint && G.waypoint.dock, n = w ? { d: w, m: 0 } : DK.nearest(p.x, p.z, d => !!d.obj); if (!n || n.m > 70 || DK.at(p.x, p.z, 0.2)) return null; const d = n.d; return { key: 'dock' + d.k, n: null, x: d.x - d.nx * 0.75, z: d.z - d.nz * 0.75, y: 0.08, kind: G.marks.ROAD, icon: 'talk', main: !!w }; });

/* ================= 存檔：開船時存檔，讀檔回來還在船上；在水上存檔不會卡在水裡 ================= */
G.saveExt.boat = { get: () => { const p = P(), v = p.veh && p.veh.bt ? p.veh : null; if (v && !v.dead) return { v: 1, x: Math.round(v.x * 10) / 10, z: Math.round(v.z * 10) / 10, yaw: +v.yaw.toFixed(3), hp: Math.round(v.hp), s: v.bt.s, mine: !!v.mine }; return undefined; }, set: q => { B.load = { q, t: 0 }; const p = P(); if (p.btGun) p.btGun = null; p.ledge = null; } };
function afterLoad() {
  const L = B.load; if (!L || ++L.t < 2) return; B.load = null; const p = P(), q = L.q; if (p.veh || p.dead) return;
  if (q && typeof q.x === 'number') { const u = B.fits(q.x, q.z, q.yaw); if (u) { for (const v of G.vehicles.slice()) if (v.bt && U.dist(v.x, v.z, q.x, q.z) < 7) { if (v.dock) v.dock.v = null; E.removeVeh(v); } const o = EQ && EQ.own.boat; if (q.mine && o && o.v && !o.v.removed) E.removeVeh(o.v); const v = B.spawn(q.x, q.z, q.yaw, { sch: q.s | 0 }); v.hp = cl(q.hp || SPEC.hp, 120, SPEC.hp); if (q.mine && o) { v.mine = true; o.v = v; } else v.parked = true; p.ledge = null; p.swim = null; rawEnter(v); G.cam.yaw = v.yaw; B.stats.loaded = (B.stats.loaded || 0) + 1; return; } }
  rescue();
}
/* 人在水面上又沒有在游泳（讀檔、強制下船）：送到最近的碼頭或岸上 */
function rescue() { const p = P(); if (p.veh || p.swim || p.wfall || p.ledge || p.vault || !W.wetAt(p.x, p.z) || W.onDeck(p.x, p.z, 0.3) || W.stairAt(p.x, p.z) || DK.at(p.x, p.z)) return false; DK.need(p.x, p.z); const n = DK.nearest(p.x, p.z), b = W.bankNear(p.x, p.z, 60); if (n && n.m < 400 && !(b && b.d < 12)) { const s = DK.side(n.d); p.x = s.x; p.z = s.z; } else if (b) { let ok = false; for (let d = 1; d < 6 && !ok; d += 0.5) { const x = b.x + b.nx * d, z = b.z + b.nz * d; if (!W.wetAt(x, z) && !W.hitsSolid(x, z, 0.4)) { p.x = x; p.z = z; ok = true; } } if (!ok) { p.x = b.x + b.nx; p.z = b.z + b.nz; W.collide(p, 0.4); } } else return false; p.y = W.groundY(p.x, p.z); p.vy = 0; B.stats.rescue = (B.stats.rescue || 0) + 1; return true; }
B.rescue = rescue;

/* ================= 每格 ================= */
const x0 = FX.update; FX.update = function (dt) {
  x0.apply(this, arguments); const p = P(); if (!p) return; wrapExit(); wrapHurt(); if (B.load) afterLoad(); else if (B.wetT !== undefined && G.t - B.wetT > 0.05) { if (p.dead || p.veh) { if (!p.dead) B.wetT = undefined; } else { B.wetT = undefined; rescue(); } }
  if (p.dead || p.veh || p.downT > 0) { if (p.ledge && p.ledge.boat) { p.ledge.boat.bt.hold = 0; p.ledge = null; } } if (p.btGun && !p.veh && !p.ledge && !p.swim && !p.wfall && !p.dead) gunBack(p); tickMsl(dt); tickCasings(dt); tickFloats(dt); docks(dt); BF.tick(dt);
  const on = p.veh && p.veh.bt && !p.veh.dead; if (!on) B.lock = null; lockBox(!!(on && B.lock && !G.busy));
  for (const v of G.vehicles) if (v.bt && v.removed) clean(v);
};
const clean = v => { const T = v.bt; if (!T || T.gone) return; T.gone = true; if (T.wake) T.wake.dispose(); if (T.beam) G.scene.remove(T.beam); if (T.spray) T.spray.material.dispose(); };
const rm0 = E.removeVeh; E.removeVeh = function (v) { const r = rm0.apply(this, arguments); if (r !== false && v && v.bt) clean(v); return r; };
/* 背景把遠的碼頭一個一個算好（每格最多算一個，開場幾秒內做完），地圖才看得到全部 */
G.onTick.push(() => { if (DK.left && G.started && (allT = (allT + 1) % 4) === 0) { const p = P(); let b = null, bd = 1e18; for (const c of DK.cand) if (!c.done) { const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2; if (d < bd) { bd = d; b = c; } } if (b) DK.resolve(b); else DK.left = false; } });
B.deco = deco; B.sink = sink; B.rawEnter = rawEnter; B.fireMG = fireMG; B.fireMissile = fireMissile; B.moored = moored;
})();
