'use strict';
/* 醫院旁邊的黑市：從醫院附近的一般店面裡（固定選同一間：離醫院最近、沒有招牌的店）改裝成「老K 地下槍店」。
   用 cityb.js 的店面（room）與「走近才擺設」（rm.furnish）機制：
   外面看起來像一間關著的店（玻璃後面拉了黑色布簾），裡面很暗：深色木牆、蓋住日光燈的黑天花板、一顆紅燈泡、紫色霓虹，
   後牆洞洞板上掛滿真的槍（用槍的模型烤進去，不是方塊）、側牆長槍架、玻璃展示櫃裡放手槍、彈藥箱、保險箱、數錢的桌子、監視器螢幕、後門。
   老闆是 entities.js 的 KEEP.black（老K），手上拿著霰彈槍；選單在 life.js 的 menus.black。 */
(function () {
const W = G.world, E = G.ent, A = G.arms; if (!W || !W.ready || !E || !A) return;
const BM = G.blackmkt = { rm: null, loaded: new Set(), tiles: null };
const R = 95; // 醫院周圍多遠以內的店可以選
const tkey = (i, j) => i + ',' + j;
function needTiles() { // 醫院周圍 R 公尺會碰到的區塊：全部載入了才選，選出來的店才會每次都一樣
  const a = W.anchors.hospital; if (!a) return null; const T = W.TILE, out = [];
  for (let i = Math.floor((a.x - R) / T); i <= Math.floor((a.x + R) / T); i++) for (let j = Math.floor((a.z - R) / T); j <= Math.floor((a.z + R) / T); j++) out.push(tkey(i, j));
  return out;
}
W.onTile.push(T => { BM.loaded.add(tkey(T.tx, T.tz)); });
W.onUntile.push(T => { BM.loaded.delete(tkey(T.tx, T.tz)); if (BM.rm && BM.rm.tile === T) BM.rm = null; });
const SKIP = { home: 1, lobby: 1, temple: 1, cvs: 1, black: 1, hotel: 1, lottery: 1, netcafe: 1, laundry: 1 }; // 這幾種店有自己的選單，不拿來改
function pick() {
  const a = W.anchors.hospital; if (!a) return null; let best = null, bs = 1e9;
  for (const rm of W.rooms) {
    if (rm.real || rm.mine || SKIP[rm.type]) continue;
    const d = Math.hypot(rm.x - a.x, rm.z - a.z); if (d > R || d < 12) continue;
    const s = d + (rm.name ? 12 : 0) + (/^(eatery|breakfast|drinks)$/.test(rm.type) ? 30 : 0) + (W.geo && rm.poly ? 0 : 0); // 沒有招牌、門口沒擺桌椅的店優先
    if (s < bs) { bs = s; best = rm; }
  }
  return best;
}
/* ---------- 店裡的座標框架：從店面的地板四邊形算回來 ---------- */
function frameOf(rm) { // poly = [後左, 後右, 前右, 前左]（P(u0,ib), P(u1,ib), P(u1,i0), P(u0,i0)）
  const p = rm.poly, ox = p[0], oz = p[1], wx = p[2] - ox, wz = p[3] - oz, Wd = Math.hypot(wx, wz), dx = p[6] - ox, dz = p[7] - oz, D = Math.hypot(dx, dz);
  const tx = wx / Wd, tz = wz / Wd, nx = dx / D, nz = dz / D;
  return { W: Wd, D, tx, tz, nx, nz, ry: Math.atan2(tx, tz) - Math.PI / 2, P: (u, o) => [ox + tx * u + nx * o, oz + tz * u + nz * o] }; // u：沿著店面（左→右）、o：從後牆往門口
}
function convert(rm) {
  if (rm.fm) W.unfurnish(rm);
  if (rm.npc && !rm.npc.removed) E.removeNPC(rm.npc); if (rm.cust && !rm.cust.removed) E.removeNPC(rm.cust); rm.npc = rm.cust = null; rm.cd = 0;
  rm.type = 'black'; rm.sub = null; rm.name = '老K 地下槍店'; rm.black = true; W.shops = W.shops.filter(s => s.room !== rm);
  const f = frameOf(rm), kq = f.P(f.W / 2 + 0.6, 0.85); rm.kx = kq[0]; rm.kz = kq[1]; rm.kyaw = Math.atan2(f.nx, f.nz); // 老闆站在櫃台後面，面向門口
  rm.furnish = () => {
    const d = new Batch(), g = new Batch(), sgl = new Batch(); g.pbr(0, 0, 0); furnish(rm, f, d, g, sgl); rm.fm = [];
    for (const [bt, mat] of [[d, W.mat.vc], [g, W.mat.glow], [sgl, W.mat.glass]]) { if (!bt.p.length) continue; const m = bt.mesh(mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); if (mat === W.mat.glass) m.renderOrder = 2; G.scene.add(m); rm.fm.push(m); }
  };
  BM.rm = rm; BM.f = f;
}
/* ---------- 擺設 ---------- */
const GUNS_WALL = [['rifle', 'lmg', 'ashotgun'], ['pdw', 'smg', 'micro'], ['dbarrel', 'gl']];
function furnish(rm, f, d, g, gls) {
  const Wd = f.W, D = f.D, ry = f.ry, y0 = 0.13;
  const RB = (u0, o0, u1, o1, y, h, col, bt, opt) => { const c = f.P((u0 + u1) / 2, (o0 + o1) / 2); (bt || d).box(c[0], y, c[1], Math.abs(u1 - u0), h, Math.abs(o1 - o0), Object.assign({ color: col, ry }, opt)); };
  const RC = (u0, o0, u1, o1, h) => { const a = f.P(u0, o0), b = f.P(u1, o0), c = f.P(u1, o1), e = f.P(u0, o1); W.addPoly([a[0], a[1], e[0], e[1], c[0], c[1], b[0], b[1]], h, rm); };
  const SOLID = (u0, o0, u1, o1, h, col) => { RB(u0, o0, u1, o1, y0 + h / 2, h, col); RC(u0, o0, u1, o1, h + 0.1); };
  const gunM = (id, u, o, y, basis) => { const p = f.P(u, o), m = new THREE.Matrix4().makeBasis(...basis).setPosition(p[0], y, p[1]); A.bakeInto(d, id, m); }; // 真的槍模型烤進擺設
  const T3 = new THREE.Vector3(f.tx, 0, f.tz), N3 = new THREE.Vector3(f.nx, 0, f.nz), UP = new THREE.Vector3(0, 1, 0);
  const flat = (side) => { const X = N3.clone(), Y = UP.clone(), Z = new THREE.Vector3().crossVectors(X, Y); if (side) Z.negate(), X.negate(); return [X, Y, Z]; };           // 掛在後牆：槍身側面朝屋內、槍管沿著牆
  // 深色木牆、黑天花板（蓋住原本的日光燈）、地毯
  d.pbr(0.8, 0, 0);
  RB(0.1, 0.05, 0.16, D - 0.25, 1.75, 3.25, 0x2c2018); RB(Wd - 0.16, 0.05, Wd - 0.1, D - 0.25, 1.75, 3.25, 0x2c2018); RB(0.1, 0.06, Wd - 0.1, 0.13, 1.75, 3.25, 0x2a1e16);
  for (let u = 0.4; u < Wd - 0.2; u += 0.42) RB(u, 0.13, u + 0.02, 0.14, 1.75, 3.2, 0x1a120c); // 木板接縫
  RB(0.1, 0.05, Wd - 0.1, D - 0.1, 3.3, 0.04, 0x141416, null, { bottom: true });
  RB(Wd / 2 - 1.3, D * 0.38, Wd / 2 + 1.3, D * 0.62, y0 + 0.006, 0.01, 0x4a1418); RB(Wd / 2 - 1.15, D * 0.4, Wd / 2 + 1.15, D * 0.6, y0 + 0.012, 0.01, 0x6a2a20); // 地毯
  // 玻璃後面拉黑色布簾（一摺一摺），門口上半掛塑膠條簾
  for (const [ua, ub] of [[0.12, Wd / 2 - 0.85], [Wd / 2 + 0.85, Wd - 0.12]]) for (let u = ua, k = 0; u < ub - 0.05; u += 0.11, k++) RB(u, D - 0.17 - (k % 2) * 0.05, Math.min(ub, u + 0.11), D - 0.14 - (k % 2) * 0.05, 1.72, 3.18, k % 2 ? 0x161012 : 0x221418);
  for (let u = Wd / 2 - 0.78; u < Wd / 2 + 0.78; u += 0.1) RB(u, D - 0.2, u + 0.07, D - 0.19, 2.75, 0.9, 0x303436);
  // 洞洞板（後牆）＋掛著的槍
  RB(0.45, 0.14, Wd - 0.45, 0.16, 1.95, 1.9, 0x1d1d1f);
  for (let u = 0.55; u < Wd - 0.5; u += 0.12) for (let y = 1.1; y < 2.85; y += 0.12) RB(u, 0.161, u + 0.018, 0.163, y, 0.018, 0x060606);
  const rows = [2.55, 2.0, 1.45], per = Math.max(1, Math.floor((Wd - 1) / 1.15));
  rows.forEach((y, ri) => { const ids = GUNS_WALL[ri].slice(0, per); ids.forEach((id, k) => { const u = 0.95 + (k + 0.5) * (Wd - 1.9) / ids.length; gunM(id, u, 0.27, y, flat(k % 2)); RB(u - 0.25, 0.165, u - 0.22, 0.24, y - 0.06, 0.02, 0x8a8a8a); RB(u + 0.22, 0.165, u + 0.25, 0.24, y - 0.06, 0.02, 0x8a8a8a); }); }); // 掛鉤
  // 側牆：直立的長槍架（槍管朝上）
  for (const s of [0, 1]) {
    const u = s ? Wd - 0.38 : 0.38, o0 = D * 0.32, o1 = D * 0.32 + 1.6, ids = s ? ['sniper', 'shotgun', 'rifle'] : ['rpg', 'lmg', 'ashotgun'];
    RB(u - 0.2, o0, u + 0.2, o1, y0 + 0.08, 0.16, 0x3a2a1c); RB(u - 0.2, o0, u + 0.2, o1, 1.55, 0.06, 0x3a2a1c); RC(u - 0.25, o0, u + 0.25, o1, 2);
    ids.forEach((id, k) => { const o = o0 + 0.3 + k * 0.5, X = s ? T3.clone().negate() : T3.clone(), Z = UP.clone().negate(), Y = new THREE.Vector3().crossVectors(Z, X); const bb = A.gunBox(id); gunM(id, u, o, y0 + 0.17 + bb.max.z, [X, Y, Z]); }); // 槍托著地、槍口朝上、側面朝屋內
  }
  // 玻璃展示櫃（櫃台）：木頭底座、玻璃面、裡面放手槍
  const cu0 = 0.6, cu1 = Wd - 1.2, co0 = 1.35, co1 = 1.95;
  RB(cu0, co0, cu1, co1, y0 + 0.35, 0.7, 0x241a12); RC(cu0, co0, cu1, co1, 1.1);
  RB(cu0, co0, cu1, co1, y0 + 0.72, 0.04, 0x9aa0a6); RB(cu0 + 0.03, co0 + 0.03, cu1 - 0.03, co1 - 0.03, y0 + 0.92, 0.36, 0xffffff, gls, { bottom: false });
  RB(cu0, co0 - 0.02, cu1, co0, y0 + 1.11, 0.02, 0x9aa0a6); RB(cu0, co1, cu1, co1 + 0.02, y0 + 1.11, 0.02, 0x9aa0a6);
  RB(cu0 + 0.05, co0 + 0.05, cu1 - 0.05, co1 - 0.05, y0 + 0.75, 0.02, 0x5a1a1e); // 紅絨布
  ['pistol', 'revolver', 'hpistol', 'mpistol', 'micro'].forEach((id, k) => { const n = 5, u = cu0 + 0.25 + (k + 0.5) * (cu1 - cu0 - 0.5) / n; if (u > cu1 - 0.2) return; const X = UP.clone(), Y = N3.clone().negate(), Z = new THREE.Vector3().crossVectors(X, Y); gunM(id, u, (co0 + co1) / 2, y0 + 0.79, [X, Y, Z]); }); // 平躺在絨布上
  g.pbr(0, 0, 0); RB(cu0 + 0.05, co0 + 0.05, cu1 - 0.05, co0 + 0.08, y0 + 1.08, 0.02, 0xffe0a0, g); // 櫃台裡的燈條
  // 數錢的桌子：鈔票、點鈔機、筆電；後面的保險箱、監視器、後門
  SOLID(Wd - 1.05, 0.5, Wd - 0.35, 1.05, 0.75, 0x2a2622); for (let k = 0; k < 5; k++) RB(Wd - 0.95 + (k % 3) * 0.16, 0.6 + Math.floor(k / 3) * 0.2, Wd - 0.82 + (k % 3) * 0.16, 0.66 + Math.floor(k / 3) * 0.2, y0 + 0.8 + (k % 2) * 0.02, 0.05 + (k % 2) * 0.04, 0x4a8a5a);
  RB(Wd - 0.6, 0.62, Wd - 0.42, 0.82, y0 + 0.85, 0.14, 0x2a2a2a); RB(Wd - 0.58, 0.85, Wd - 0.4, 0.95, y0 + 0.79, 0.02, 0x444444);
  SOLID(0.25, 0.25, 0.85, 0.85, 1.05, 0x2e3236); RB(0.85, 0.4, 0.87, 0.7, y0 + 0.6, 0.6, 0x1c1e20); { const c = f.P(0.88, 0.55); d.pbr(0.4, 0.8, 0); d.setM(Batch.M(c[0], y0 + 0.6, c[1], 0, ry + Math.PI / 2, Math.PI / 2)); d.cyl(0, 0, 0, 0.07, 0.07, 0.03, 14, { color: 0xb0b4b8 }); d.setM(null); d.pbr(0.8, 0, 0); } // 保險箱＋轉盤
  RB(Wd * 0.5 - 0.35, 0.17, Wd * 0.5 + 0.35, 0.2, 2.95, 0.45, 0x111111); g.pbr(0, 0, 0); RB(Wd * 0.5 - 0.31, 0.2, Wd * 0.5 + 0.31, 0.205, 2.95, 0.38, 0x3a6a8a, g); // 監視器畫面
  RB(Wd - 1.0, 0.13, Wd - 0.25, 0.15, y0 + 1.05, 2.1, 0x1a1410); RB(Wd - 0.95, 0.15, Wd - 0.3, 0.16, y0 + 1.05, 2.0, 0x3a2a1c); RB(Wd - 0.42, 0.16, Wd - 0.38, 0.2, y0 + 1.0, 0.04, 0xb8a060); // 後門
  // 彈藥箱：木箱（模板噴字的深色條）、綠色彈藥罐
  for (let k = 0; k < 4; k++) { const u = 0.3 + (k % 2) * 0.62, o = D * 0.68 + Math.floor(k / 2) * 0.0, y = y0 + 0.2 + Math.floor(k / 2) * 0.4; RB(u, o, u + 0.58, o + 0.42, y, 0.38, 0x5a4428); RB(u + 0.1, o + 0.425, u + 0.48, o + 0.43, y + 0.02, 0.06, 0x1a1208); RB(u, o - 0.005, u + 0.58, o + 0.425, y + 0.17, 0.03, 0x3a2a18); }
  RC(0.28, D * 0.68, 1.52, D * 0.68 + 0.44, 0.9);
  for (let k = 0; k < 3; k++) { RB(1.6 + k * 0.3, D * 0.7, 1.85 + k * 0.3, D * 0.7 + 0.14, y0 + 0.1, 0.2, 0x3d4a2e); RB(1.65 + k * 0.3, D * 0.7 + 0.02, 1.8 + k * 0.3, D * 0.7 + 0.12, y0 + 0.215, 0.02, 0x2a2a2a); }
  // 昏暗的燈：一顆吊著的紅燈泡、紫色霓虹燈管（後牆上，槍的形狀）、桌燈
  { const c = f.P(Wd / 2, D * 0.5); d.tube([c[0], 3.3, c[1]], [c[0], 2.75, c[1]], 0.006, 0.006, 4, { color: 0x111111, round: false }); g.ell(c[0], 2.68, c[1], 0.07, 0.09, 0.07, { color: 0xff3020, w: 10, h: 7 }); }
  g.pbr(0, 0, 0); RB(Wd / 2 - 0.9, 0.2, Wd / 2 + 0.6, 0.22, 3.1, 0.04, 0xb84dff, g); RB(Wd / 2 + 0.6, 0.2, Wd / 2 + 0.64, 0.22, 3.0, 0.22, 0xb84dff, g); RB(Wd / 2 + 0.3, 0.2, Wd / 2 + 0.6, 0.22, 2.88, 0.04, 0xb84dff, g); // 霓虹：一把槍的輪廓
  { const c = f.P(Wd - 0.5, 0.7); g.ell(c[0], y0 + 1.15, c[1], 0.06, 0.05, 0.06, { color: 0xffd890, w: 8, h: 5 }); d.tube([c[0], y0 + 0.78, c[1]], [c[0], y0 + 1.1, c[1]], 0.01, 0.01, 4, { color: 0x222222, round: false }); }
}
/* ---------- 每 0.5 秒：選店、照顧老闆 ---------- */
let t = 0;
function tick(dt) {
  t -= dt; if (t > 0) return; t = 0.5;
  if (!BM.rm) { const need = BM.tiles || (BM.tiles = needTiles()); if (need && need.every(k => BM.loaded.has(k))) { const rm = pick(); if (rm) convert(rm); } }
  const rm = BM.rm; if (!rm) return;
  const n = rm.npc;
  if (n && !n.removed && !n.bm) { // 老K：滿臉鬍子、戴毛帽的男人（固定用這個真人模型；可選角色用過的模型不用，免得跟主角撞臉），手上拿霰彈槍
    n.bm = true; n.name = '老K'; n.weapon = 'shotgun'; E.setHeld(n.h, 'shotgun'); n.noDrop = false;
    if (n.h.sk && G.people) G.people.release(n.h); n.h.av = null; n.h.avFix = 'Delivery_Male_01';
  }
  if (rm.cust && !rm.cust.removed) { E.removeNPC(rm.cust); rm.cust = null; } // 黑市不會有一般客人在裡面逛
}
const baseFxU = G.fx.update; G.fx.update = function (dt) { baseFxU.call(this, dt); tick(dt); };
/* 小地圖、大地圖：紫色「黑」 */
{ const MS0 = G.missions; if (MS0 && MS0.blips) { const b0 = MS0.blips; MS0.blips = function () { const a = b0.apply(this, arguments); const rm = BM.rm; if (rm) a.push({ x: rm.dx, z: rm.dz, color: '#b84dff', r: 3.2, ch: '黑' }); else { const h = W.anchors.hospital; if (h) a.push({ x: h.x, z: h.z, color: '#b84dff', r: 3.2, ch: '黑' }); } return a; }; } }
BM.pick = pick; BM.frameOf = frameOf;
})();
