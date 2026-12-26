'use strict';
/* 裝備欄、警察掉防彈衣、常駐戰車和直升機（玩家要求：「人物裝備欄才能看得到目前裝備，警察死亡隨機掉落防彈衣，新增永久常駐戰車可以數字欄位叫出」）
   1. 裝備欄：畫面左下（小地圖旁邊）一直顯示手上的武器（真的槍模型縮圖＋彈匣／∞）、身上所有武器、防彈衣（剩多少）、背包（有的話）、戰車（數字鍵 0）、直升機（-）。
      手機版縮小放在畫面下方中間，戰車格是可以點的按鈕。面板只在內容變了才重畫（不能每格重畫，電腦版的點擊會失效）。
   2. 警察死掉約三成機率掉一件防彈衣（撿到護甲補滿）。所有防彈衣撿取物都換成細緻的戰術背心模型（防彈板、肩帶、腰封、織帶、彈匣袋、無線電、POLICE 字樣），不是方塊。
   3. 常駐戰車、直升機：按 0／-（手機點裝備欄的「戰車」「直升機」）叫出來（直升機本身在 heli.js），停在附近空的路面（不會卡進房子、車子、人）；再按一次就開到你旁邊（同時只有一台）；被打爆後 45 秒可以再叫。
   4. 警察火力弱化：E.COPK（entities.js 的 npcShoot、開火距離會查）＝傷害、命中率、射速、射程的倍數，只對警察，幫派不變。 */
(function () {
const E = G.ent, W = G.world, MD = G.models, FX = G.fx; if (!E || !W) return;
const EQ = G.equip = { slots: [], tankCd: 45, vestDrop: 0.3 };
const P = () => G.player;

/* ================= 警察火力（倍數） ================= */
E.COPK = { dmg: 0.62, acc: 0.78, rof: 1.35, rng: 0.85 };

/* ================= 防彈衣模型（戰術背心，背心座標：+y 上、+z 前，原點在胸口中間） ================= */
const NAVY = 0x1f2a3c, NAVYD = 0x151c29, WEB = 0x121822, BUCK = 0x17181a, STEEL = 0x8c9198;
const pb = (b, k) => { const t = { cloth: [0.92, 0, 0], web: [0.85, 0, 0], plastic: [0.5, 0.05, 0], metal: [0.38, 0.8, 0], rubber: [0.9, 0, 0] }[k]; b.pbr(t[0], t[1], t[2]); };
/* 彎的板子：輪廓 (x,y)（凸多邊形，逆時針）沿 z 擠出 t 厚，再套彎曲（貼著身體），s=+1 前面、-1 背後 */
function panel(b, pts, z0, t, s, col, bend) {
  const C = Batch.rgb(col), k = bend === undefined ? 0.9 : bend, F = (x, y, z) => [x, y, z0 + s * (z - k * x * x)];
  const Nf = (x, d) => { const nx = 2 * k * x * s * d, nz = s * d, l = Math.hypot(nx, nz); return [nx / l, 0, nz / l]; };
  let cx = 0, cy = 0; for (const q of pts) { cx += q[0]; cy += q[1]; } cx /= pts.length; cy /= pts.length;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n];
    // 外面（朝外 s）、裡面
    const A0 = s > 0 ? a : c, C0 = s > 0 ? c : a; /* 背面鏡像：繞向對調 */
    b.tri(F(cx, cy, t), F(A0[0], A0[1], t), F(C0[0], C0[1], t), Nf(cx, 1), Nf(A0[0], 1), Nf(C0[0], 1), C);
    b.tri(F(cx, cy, 0), F(C0[0], C0[1], 0), F(A0[0], A0[1], 0), Nf(cx, -1), Nf(C0[0], -1), Nf(A0[0], -1), C);
    // 側邊
    const ex = c[0] - a[0], ey = c[1] - a[1], el = Math.hypot(ex, ey) || 1, sn = [ey / el, -ex / el, 0];
    if (s > 0) b.quadN(F(a[0], a[1], 0), F(c[0], c[1], 0), F(c[0], c[1], t), F(a[0], a[1], t), sn, sn, sn, sn, C); else b.quadN(F(a[0], a[1], t), F(c[0], c[1], t), F(c[0], c[1], 0), F(a[0], a[1], 0), sn, sn, sn, sn, C);
  }
  return F;
}
function rrect(w, h, r, seg) { // 圓角矩形輪廓（中心在原點）
  const o = [], cs = [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]];
  for (const [x, y, a0] of cs) for (let i = 0; i <= seg; i++) { const a = a0 + i / seg * Math.PI / 2; o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  return o;
}
const off = (pts, dx, dy) => pts.map(q => [q[0] + dx, q[1] + dy]);
function edgeTube(b, F, pts, t, col, r) { const n = pts.length; for (let i = 0; i < n; i++) { const a = pts[i], c = pts[(i + 1) % n]; b.tube(F(a[0], a[1], t * 0.5), F(c[0], c[1], t * 0.5), r, r, 5, { color: col, round: false }); } }
/* 布做的盒子（袋子）：圓角、套彎曲 */
function pouch(b, F, x, y, w, h, d, col, s) {
  const C = Batch.rgb(col), r = Math.min(w, h) * 0.18, o = off(rrect(w, h, r, 3), x, y), n = o.length;
  const G2 = (q, z) => F(q[0], q[1], z), nrm = (x0, d0) => { const a = F(x0, 0, 1), c = F(x0, 0, 0); const v = [a[0] - c[0], 0, a[2] - c[2]]; const l = Math.hypot(v[0], v[2]); return [v[0] / l * d0, 0, v[2] / l * d0]; };
  const zf = d, bulge = d * 0.18;
  for (let i = 0; i < n; i++) { const a = s > 0 ? o[i] : o[(i + 1) % n], c = s > 0 ? o[(i + 1) % n] : o[i]; /* 背後鏡像：繞向對調 */
    b.tri(F(x, y, zf + bulge), G2(a, zf), G2(c, zf), nrm(x, 1), nrm(a[0], 1), nrm(c[0], 1), C);
    const ex = (c[0] - a[0]) * s, ey = (c[1] - a[1]) * s, el = Math.hypot(ex, ey) || 1, sn0 = [ey / el, -ex / el, 0]; /* 法線照原本的輪廓方向（朝外） */
    b.quadN(G2(a, 0), G2(c, 0), G2(c, zf), G2(a, zf), sn0, sn0, sn0, sn0, C); }
}
let VEST = null;
function vestGeo() {
  if (VEST) return VEST;
  const b = new Batch(), ZF = 0.118, ZB = -0.118, T = 0.032;
  // 前、後防彈板（肩膀斜下來，上面有領口）
  const front = [[-0.19, -0.2], [0.19, -0.2], [0.2, -0.17], [0.2, 0.1], [0.16, 0.19], [0.1, 0.22], [0.05, 0.2], [-0.05, 0.2], [-0.1, 0.22], [-0.16, 0.19], [-0.2, 0.1], [-0.2, -0.17]];
  pb(b, 'cloth'); const Ff = panel(b, front, ZF, T, 1, NAVY), back = front.map(q => [q[0] * 1.03, q[1] < 0.15 ? q[1] : q[1] + 0.02]), Fb = panel(b, back, ZB, T, -1, NAVY);
  pb(b, 'web'); edgeTube(b, Ff, front, T, NAVYD, 0.0075); edgeTube(b, Fb, back, T, NAVYD, 0.0075); // 包邊
  // 前面的織帶（MOLLE）：一排一排的帶子，每隔 3.8 cm 一道車縫
  for (const y of [-0.165, -0.13, -0.095]) { b.setM(null); for (let x = -0.17; x < 0.17; x += 0.038) { const a = Ff(x + 0.002, y, T + 0.004), c = Ff(x + 0.036, y, T + 0.004); b.tube(a, c, 0.0085, 0.0085, 4, { color: WEB, round: false }); } }
  // 三個彈匣袋（袋身、上蓋、拉環彈力繩、露出的彈匣底）
  for (const x of [-0.095, 0, 0.095]) {
    pb(b, 'cloth'); pouch(b, (px, py, pz) => Ff(px, py, T + pz), x, -0.105, 0.078, 0.115, 0.042, NAVY, 1);
    pb(b, 'cloth'); pouch(b, (px, py, pz) => Ff(px, py, T + 0.044 + pz), x, -0.06, 0.084, 0.034, 0.012, NAVYD, 1);
    pb(b, 'rubber'); b.tube(Ff(x - 0.03, -0.072, T + 0.047), Ff(x + 0.03, -0.072, T + 0.047), 0.0035, 0.0035, 5, { color: 0x0c0c0c, round: false });
    pb(b, 'plastic'); b.box(...Ff(x, -0.082, T + 0.05), 0.016, 0.022, 0.006, { color: BUCK }); // 拉環
    pb(b, 'metal'); b.box(...Ff(x, -0.037, T + 0.026), 0.07, 0.014, 0.03, { color: 0x24262a }); // 彈匣底座露出來
  }
  // 胸前文件袋＋魔鬼氈「警察 POLICE」貼片（字是另外的貼圖平面）、無線電袋＋天線、手電筒扣環
  pb(b, 'cloth'); pouch(b, (px, py, pz) => Ff(px, py, T + pz), 0, 0.075, 0.17, 0.07, 0.022, NAVY, 1);
  pb(b, 'web'); pouch(b, (px, py, pz) => Ff(px, py, T + 0.022 + pz), 0, 0.075, 0.12, 0.045, 0.003, 0x0f1520, 1);
  pb(b, 'cloth'); pouch(b, (px, py, pz) => Ff(px, py, T + pz), 0.145, 0.105, 0.05, 0.085, 0.03, NAVYD, 1);
  pb(b, 'plastic'); b.box(...Ff(0.145, 0.13, T + 0.04), 0.038, 0.05, 0.016, { color: 0x101010 }); b.tube(Ff(0.155, 0.15, T + 0.04), Ff(0.16, 0.25, T + 0.035), 0.0045, 0.003, 5, { color: 0x0d0d0d });
  pb(b, 'metal'); b.tube(Ff(-0.145, 0.07, T + 0.012), Ff(-0.145, 0.13, T + 0.012), 0.004, 0.004, 6, { color: STEEL }); b.tube(Ff(-0.15, 0.13, T + 0.012), Ff(-0.14, 0.13, T + 0.012), 0.004, 0.004, 6, { color: STEEL });
  // 肩帶：從前面繞過肩膀到背後（加厚的襯墊）、前面有快拆扣
  for (const s of [-1, 1]) {
    const x = s * 0.125, rows = [];
    for (const [dx, lift] of [[-0.032, 0], [-0.03, 0.012], [0.03, 0.012], [0.032, 0]]) { const r = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI, R = 0.135 + lift; r.push([x + dx, 0.19 + Math.sin(a) * (0.07 + lift), Math.cos(a) * R]); } rows.push(r); }
    pb(b, 'cloth'); b.surf(rows, { color: NAVYD }); b.surf(rows, { color: NAVYD, flip: true });
    pb(b, 'plastic'); b.box(x, 0.235, 0.15, 0.05, 0.03, 0.014, { color: BUCK }); b.box(x, 0.218, 0.152, 0.03, 0.008, 0.012, { color: 0x0a0a0a });
  }
  // 兩側腰封（包住腰部的彈性布，上面也有織帶）
  pb(b, 'cloth');
  for (const s of [-1, 1]) {
    const rows = [], RX = 0.215, RZ = 0.145;
    for (const y of [-0.19, -0.11, -0.03, 0.03]) { const r = []; for (let i = 0; i <= 8; i++) { const a = (0.62 + i / 8 * (Math.PI - 1.24)) * s; r.push([Math.sin(a) * RX, y, Math.cos(a) * RZ * (1 + 0.0) ]); } rows.push(r); }
    b.surf(rows, { color: NAVY, flip: s < 0 }); b.surf(rows.map(r => r.map(q => [q[0] * 0.93, q[1], q[2] * 0.93])), { color: NAVYD, flip: s > 0 });
    pb(b, 'web'); for (const y of [-0.16, -0.12, -0.08, -0.04]) { const r = rows[0]; for (let i = 0; i < 8; i += 2) { const a = r[i], c = r[i + 1]; b.tube([a[0] * 1.03, y, a[2] * 1.03], [c[0] * 1.03, y, c[2] * 1.03], 0.006, 0.006, 4, { color: WEB, round: false }); } }
    pb(b, 'cloth');
  }
  // 背後：拖拉帶環、水袋、織帶
  pb(b, 'web'); { const r = 0.045, y0 = 0.2; let prev = null; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI, q = Fb(Math.cos(a) * r, y0 + Math.sin(a) * 0.04, T + 0.012); if (prev) b.tube(prev, q, 0.008, 0.008, 5, { color: WEB, round: false }); prev = q; } }
  pb(b, 'cloth'); pouch(b, (px, py, pz) => Fb(px, py, T + pz), 0, -0.1, 0.2, 0.15, 0.03, NAVYD, -1);
  pb(b, 'web'); for (const y of [-0.17, -0.135, -0.03]) for (let x = -0.17; x < 0.17; x += 0.038) b.tube(Fb(x + 0.002, y, T + 0.004), Fb(x + 0.036, y, T + 0.004), 0.0085, 0.0085, 4, { color: WEB, round: false });
  VEST = b.geo(); VEST.computeBoundingBox(); return VEST;
}
function txtTex(lines, bg, fg, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach((l, i) => { x.font = '900 ' + l[1] + 'px "Microsoft JhengHei", "PingFang TC", sans-serif'; x.fillText(l[0], w / 2, h * (i + 0.5) / lines.length); });
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
let VM = null;
function vestMats() { return VM || (VM = {
  front: new THREE.MeshStandardMaterial({ map: txtTex([['警察', 54], ['POLICE', 44]], '#10161f', '#e9edf2', 256, 128), roughness: 0.8 }),
  back: new THREE.MeshStandardMaterial({ map: txtTex([['POLICE', 70], ['警察', 56]], null, '#dfe6ee', 256, 180), transparent: true, roughness: 0.45, metalness: 0.1, emissive: 0x303438 }), // 反光字
}); }
/* 一件完整的防彈衣（Group），原點在背心中心 */
function vestModel() {
  const g = new THREE.Group(), m = new THREE.Mesh(vestGeo(), G.mat.pbr); m.castShadow = true; g.add(m);
  const M = vestMats(), f = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.038), M.front); f.position.set(0, 0.075, 0.118 + 0.032 + 0.0315); g.add(f);
  const k = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.16), M.back); k.position.set(0, 0.06, -(0.118 + 0.032 + 0.0015)); k.rotation.y = Math.PI; g.add(k);
  return g;
}
EQ.vestModel = vestModel; EQ.vestGeo = vestGeo;
/* 所有「防彈衣」撿取物：換成這件背心（原本是一個藍色方塊） */
const baseSP = E.spawnPickup;
E.spawnPickup = function (kind, x, z, o) {
  const pk = baseSP.apply(this, arguments);
  if (kind === 'armor' && pk && pk.g) {
    const old = pk.g.children[0]; if (old && old.isMesh) pk.g.remove(old);
    const v = vestModel(); v.scale.setScalar(1.25); v.position.y = 0.02; v.rotation.x = -0.08; pk.g.add(v); pk.vest = v;
  }
  return pk;
};
/* 警察死掉：約三成機率掉一件防彈衣（撿到護甲補滿，entities.js 原本的撿取邏輯） */
const baseHurt = E.hurtNPC;
E.hurtNPC = function (n, dmg, by, kind, dx, dz) {
  const was = n ? n.hp : 0, r = baseHurt.apply(this, arguments);
  if (n && n.type === 'cop' && was > 0 && n.hp <= 0 && !n.noDrop && !n.vestRolled) {
    n.vestRolled = true;
    if (Math.random() < EQ.vestDrop) { const a = Math.random() * 6.283; EQ.lastVest = E.spawnPickup('armor', n.x + Math.sin(a) * 0.9, n.z + Math.cos(a) * 0.9, { ttl: 75, cop: true }); }
  }
  return r;
};

/* ================= 常駐戰車、直升機（同一套叫出方式，各只有一台） ================= */
const OWN = EQ.own = {
  tank: { id: 'tank', name: '戰車', key: '0', v: null, deadAt: -1e9, ok: () => G.tank && G.tank.spawn && E.VSPEC.tank, spawn: s => G.tank.spawn(s.x, s.z, s.yaw) },
  heli: { id: 'heli', name: '直升機', key: '-', v: null, deadAt: -1e9, ok: () => G.heli && G.heli.spawn && E.VSPEC.heli, spawn: s => G.heli.spawn(s.x, s.z, s.yaw, s.y) },
};
EQ.tank = OWN.tank; EQ.heli = OWN.heli;
const liveOf = o => o.v && !o.v.removed && !o.v.dead ? o.v : null, leftOf = o => Math.max(0, EQ.tankCd - (G.t - o.deadAt));
EQ.tankLeft = () => leftOf(OWN.tank); EQ.heliLeft = () => leftOf(OWN.heli);
/* 找玩家附近空的路面：沿著路的方向擺，車身不壓到房子、牆、路燈、樹，旁邊沒有車、沒有人 */
function freeAt(x, z, yaw, S, self) {
  if (!E.bodyClear(x, z, yaw, S, true)) return false;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), hl = S.len / 2, hw = S.wid / 2;
  for (const v of G.vehicles) { if (v === self || v.removed) continue; const d = U.dist(v.x, v.z, x, z); if (d > hl + (v.spec.len || 4) / 2 + 1.5) continue;
    const s = v.spec, vx = Math.sin(v.yaw), vz = Math.cos(v.yaw); // 兩個長方形（各加 0.6 m）有沒有交疊：分離軸
    const ax = [[fx, fz], [fz, -fx], [vx, vz], [vz, -vx]], dxv = v.x - x, dzv = v.z - z; let sep = false;
    for (const [ux, uz] of ax) { const ra = Math.abs(fx * ux + fz * uz) * (hl + 0.6) + Math.abs(fz * ux - fx * uz) * (hw + 0.6), rb = Math.abs(vx * ux + vz * uz) * (s.len / 2) + Math.abs(vz * ux - vx * uz) * (s.wid / 2); if (Math.abs(dxv * ux + dzv * uz) > ra + rb) { sep = true; break; } }
    if (!sep) return false; }
  for (const n of G.npcs) if (n.hp > 0 && !n.indoor && U.dist(n.x, n.z, x, z) < hl + 0.8) { const lx = (n.x - x) * fx + (n.z - z) * fz, lz = (n.x - x) * fz - (n.z - z) * fx; if (Math.abs(lx) < hl + 0.8 && Math.abs(lz) < hw + 0.8) return false; }
  const p = P(), lx = (p.x - x) * fx + (p.z - z) * fz, lz = (p.x - x) * fz - (p.z - z) * fx; if (Math.abs(lx) < hl + 1.2 && Math.abs(lz) < hw + 1.2) return false;
  return true;
}
EQ.freeAt = freeAt;
function findSpot(self, id) {
  const p = P(), S = id === 'heli' ? Object.assign({}, E.VSPEC.heli, { len: 10.5, wid: 4.4 }) : E.VSPEC.tank, cy = G.cam ? G.cam.yaw : p.yaw; let best = null, bs = 1e9;
  if (p.y > 1.5 && !p.veh) return null; // 在高架、屋頂上：叫不上來
  for (const R of [9, 13, 17, 22, 28, 36, 46, 60]) {
    for (let i = 0; i < 16; i++) {
      const a = cy + i / 16 * Math.PI * 2, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R;
      const ne = W.nearestEdge(x, z, 14, e => !e.mw && !e.market && (e.w || 6) >= 4.5); if (!ne) continue;
      const q = W.edgePt(ne.e, ne.s, 0), d = U.dist(q.x, q.z, p.x, p.z); if (d < 7 || d > 70) continue;
      if (W.groundY(q.x, q.z) > 1.2 || (W.inWater && W.inWater(q.x, q.z))) continue;
      const lane = (ne.e.w || 6) >= 8 ? [(ne.e.w / 4), -(ne.e.w / 4), 0] : [0];
      for (const sd of lane) {
        const pt = W.edgePt(ne.e, ne.s, sd), yaw0 = Math.atan2(pt.dx, pt.dz);
        // 車頭朝向玩家看的方向比較順（叫來就能直接開走）
        const yaw = Math.cos(U.angDiff(yaw0, cy)) >= 0 ? yaw0 : yaw0 + Math.PI;
        const sc = Math.abs(d - 14) + (Math.cos(U.angDiff(Math.atan2(pt.x - p.x, pt.z - p.z), cy)) < 0 ? 6 : 0) + Math.abs(sd) * 0.3;
        if (sc >= bs) continue;
        if (!freeAt(pt.x, pt.z, yaw, S, self)) continue;
        if (W.segHit && W.segHit(p.x, p.z, pt.x, pt.z) && d > 30) continue; // 太遠又隔著房子：不要
        best = { x: pt.x, z: pt.z, yaw }; bs = sc;
      }
    }
    if (best && R >= 17) break;
  }
  if (!best && id === 'heli') best = openSpot(self, S); // 旁邊沒有夠寬的路：找空地（停車場、公園、廣場）
  return best;
}
function openSpot(self, S) {
  const p = P(), cy = G.cam ? G.cam.yaw : p.yaw;
  for (let R = 8; R <= 80; R += 6) for (let i = 0; i < 16; i++) {
    const a = cy + i / 16 * Math.PI * 2, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R;
    if (W.groundY(x, z) > 1.2 || W.obstacleH(x, z, 5.5) > 0.3 || (W.hwAt && W.hwAt(x, z, undefined, 4)) || !freeAt(x, z, cy, S, self)) continue;
    return { x, z, yaw: cy };
  }
  return null;
}
/* 站在屋頂上叫直升機：降落在屋頂上（夠大的話） */
function roofSpot() {
  const p = P(), r = p.roof, cy = G.cam ? G.cam.yaw : p.yaw;
  return G.heli && G.heli.spotOn ? G.heli.spotOn(r.b, p.x, p.z, cy, (x, z, d) => d > 4.5 && U.dist(x, z, r.dx, r.dz) > 4.5) : null;
}
EQ.findSpot = findSpot;
function dust(x, z) { if (!G.vfx) return; const gy = W.groundY(x, z); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; G.vfx.puff('dust', { x: x + Math.cos(a) * 3, y: gy + 0.4, z: z + Math.sin(a) * 3, vx: Math.cos(a) * U.rand(2, 4), vy: U.rand(0.3, 1.2), vz: Math.sin(a) * U.rand(2, 4), drag: 2.2, life: U.rand(1.2, 2.2), s0: 1.2, s1: U.rand(3, 4.5), a0: 0.45, a1: 0, c0: 0xa89a82, c1: 0xbdb3a2 }); } }
EQ.summon = function (id) {
  const o = OWN[id || 'tank'], p = P(), nm = o && o.name; if (!o || !o.ok()) return false;
  if (p.dead) return false;
  const v = liveOf(o);
  if (v && p.veh === v) { UI.sub('你已經在' + nm + '上了。', 1.6); return false; }
  if (p.veh && p.veh.hl && p.veh.hl.air) { UI.sub('先降落再叫' + nm + '。', 1.8); return false; }
  if (!v && o.v && o.v.dead && leftOf(o) > 0) { UI.sub(nm + '被打爆了，修好還要 ' + Math.ceil(leftOf(o)) + ' 秒。', 2); Sfx.click(); return false; }
  const s = o.find ? o.find(v) : p.roof && o.id === 'heli' ? roofSpot() : findSpot(v, o.id); if (!s && o.miss) { o.miss(); Sfx.click(); return false; } /* 快艇：找水面（boat.js） */ if (!s) { UI.sub(p.roof ? (o.id === 'heli' ? '這個屋頂太小，直升機停不下來。' : '在屋頂上叫不到戰車，先下樓。') : '附近沒有空的地方可以停' + nm + '，走到大一點的路上再叫。', 2.4); Sfx.click(); return false; }
  const y = s.y !== undefined ? s.y : W.groundY(s.x, s.z);
  if (v) { // 舊的那台開過來（同時只有一台）
    if (!o.fx) dust(v.x, v.z); else if (v.dock) { v.dock.v = null; v.dock = null; } v.x = s.x; v.z = s.z; v.yaw = s.yaw; v.vdir = s.yaw; v.speed = 0; v.yawRate = 0; v.slideT = 0; v.y = y; v.driver = null; v.ai = null; v.toss = null;
    if (v.hl) Object.assign(v.hl, { vx: 0, vy: 0, vz: 0, rpm: 0, pitch: 0, roll: 0, air: false, floor: y });
    if (v.tk) { v.tk.ty = 0; v.tk.el = 0; } v.g.position.set(v.x, v.y, v.z); v.g.rotation.set(0, v.yaw, 0);
    if (v.bt) { G.boat.reset(v); if (s.dock) { v.dock = s.dock; s.dock.v = v; } }
    UI.sub(o.say ? '你的' + o.say(s) : '你的' + nm + '過來了。', o.say ? 3 : 1.8);
  } else {
    if (o.v && !o.v.removed) o.v.mine = false; // 打爆的那台留著當殘骸（走遠了會收掉）
    const nv = o.spawn(s); nv.mine = true; nv.stolen = true; /* 自己的，開走不算偷、警報不會響 */ nv.fuel = 1; o.v = nv; o.deadAt = -1e9;
    UI.sub(o.say ? o.say(s) : nm + '到了！按 F 上去（再按 ' + o.key + ' 叫它過來）。', o.say ? 3.4 : 2.4);
  }
  if (o.fx) o.fx(s); else dust(s.x, s.z); Sfx.noise(1.2, 0.35, 260); Sfx.tone(55, 0.8, 0.25, 'sawtooth', 40);
  o.at = { x: s.x, z: s.z, yaw: s.yaw, t: G.t }; return true;
};
function ownTick() {
  for (const k in OWN) { const o = OWN[k], v = o.v; if (!v) continue;
    if (v.removed) { if (!v.dead) o.deadAt = -1e9; o.v = null; continue; }
    if (v.dead && !v.deadSeen) { v.deadSeen = true; o.deadAt = G.t; UI.sub('你的' + o.name + '被打爆了！' + EQ.tankCd + ' 秒後可以再叫一台（按 ' + o.key + '）。', 3); } }
}

/* ================= 槍、背心的縮圖（真的模型，畫一次存成圖片） ================= */
const TH = {}, THQ = []; let thRT = null, thRTs = null, thSc = null, thCam = null; const TW = 192, THH = 72;
function thumb(id) { if (TH[id]) return TH[id]; if (THQ.indexOf(id) < 0) THQ.push(id); return null; }
function thumbStep() {
  const id = THQ[0], R = G.renderer; if (!id || !R || !G.started) return; THQ.shift();
  try {
    if (!thRT) {
      thRT = new THREE.WebGLRenderTarget(TW * 2, THH * 2); thRT.texture.encoding = THREE.sRGBEncoding;
      thSc = new THREE.Scene(); thSc.add(new THREE.HemisphereLight(0xffffff, 0x6a7080, 2.3)); const d1 = new THREE.DirectionalLight(0xffffff, 2.6); d1.position.set(3, 4, 2); thSc.add(d1); const d2 = new THREE.DirectionalLight(0xd8e6ff, 1.4); d2.position.set(-2, 1, -3); thSc.add(d2);
      thCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
    }
    let obj, side = true; const sq = id === 'vest', tw = sq ? 112 : TW, thh = sq ? 112 : THH, rt = sq ? (thRTs || (thRTs = new THREE.WebGLRenderTarget(224, 224))) : thRT; rt.texture.encoding = THREE.sRGBEncoding;
    if (id === 'vest') { obj = vestModel(); side = false; }
    else if (WEAPONS[id] && WEAPONS[id].blade && G.blades && G.blades.thumbObj) { obj = G.blades.thumbObj(id); obj.scale.set(1.9, 1, 1.9); } /* 日輪刀：真的材質（blades.js）；小格子裡刀太細看不清楚，畫粗一點 */
    else { const b = new Batch(); G.arms.bakeInto(b, id, new THREE.Matrix4()); obj = new THREE.Mesh(b.geo(), G.mat.pbr); }
    const box0 = new THREE.Box3().setFromObject(obj), sz = box0.getSize(new THREE.Vector3());
    if (side && sz.y > sz.z) obj.rotation.x = -Math.PI / 2; // 球棒、開山刀是直的：躺下來
    obj.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const wv = side ? s.z : s.x, hv = s.y, asp = tw / thh, half = Math.max(wv / 2, hv / 2 * asp) * 1.08;
    thCam.left = -half; thCam.right = half; thCam.top = half / asp; thCam.bottom = -half / asp; thCam.updateProjectionMatrix();
    if (side) { thCam.position.set(c.x + 5, c.y, c.z); } else { thCam.position.set(c.x + 2.2, c.y + 1.2, c.z + 4.4); }
    thCam.lookAt(c); thSc.add(obj);
    const cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), rt0 = R.getRenderTarget(), sm = R.shadowMap.autoUpdate;
    R.shadowMap.autoUpdate = false; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(true, true, true); R.render(thSc, thCam);
    const px = new Uint8Array(tw * 2 * thh * 2 * 4); R.readRenderTargetPixels(rt, 0, 0, tw * 2, thh * 2, px);
    R.setRenderTarget(rt0); R.setClearColor(cc, ca); R.shadowMap.autoUpdate = sm;
    thSc.remove(obj); obj.traverse(o => { if (o.isMesh && o.geometry !== VEST) o.geometry.dispose(); });
    const cv = document.createElement('canvas'); cv.width = tw * 2; cv.height = thh * 2; const x = cv.getContext('2d'), im = x.createImageData(tw * 2, thh * 2);
    for (let j = 0; j < thh * 2; j++) im.data.set(px.subarray((thh * 2 - 1 - j) * tw * 2 * 4, (thh * 2 - j) * tw * 2 * 4), j * tw * 2 * 4); // 上下翻過來
    x.putImageData(im, 0, 0); TH[id] = cv.toDataURL('image/png'); dirty = true;
  } catch (e) { TH[id] = 'x'; console.warn('縮圖失敗', id, e); }
}
EQ.thumb = thumb;

/* ================= 裝備欄（畫面） ================= */
let el = null, sig = '', dirty = true, magEl = null, arEl = null, tkEl = null;
const css = `
#eqbar{left:244px;bottom:16px;display:flex;align-items:stretch;gap:6px;font-size:12px;line-height:1.25;text-shadow:0 1px 2px #000}
#eqbar .eq{background:linear-gradient(180deg,rgba(18,22,30,.72),rgba(8,10,14,.72));border:1px solid rgba(255,255,255,.16);border-radius:9px;padding:4px 7px;display:flex;flex-direction:column;justify-content:center;min-width:44px}
#eqbar .eq .k{font-size:10px;color:#9fb3c8;letter-spacing:1px}
#eqbar .hand img,#eqbar .vest img{background:radial-gradient(ellipse at 50% 50%,rgba(200,210,225,.28),transparent 70%)}
#eqbar .hand{min-width:140px;border-color:rgba(255,210,77,.55);background:linear-gradient(180deg,rgba(48,38,8,.72),rgba(14,11,4,.75))}
#eqbar .hand img{width:120px;height:42px;object-fit:contain;display:block;margin:-2px auto -1px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.7))}
#eqbar .hand .nm{font-size:14px;font-weight:900;color:#fff}#eqbar .hand .am{font-size:13px;color:#ffe9a8;font-weight:700;margin-left:6px}
#eqbar .ico{font-size:26px;text-align:center;height:42px;line-height:42px}
#eqbar .guns{display:grid;grid-template-columns:repeat(4,58px);grid-auto-rows:26px;gap:2px 3px;align-content:center}
#eqbar .guns i{position:relative;display:block;border-radius:5px;background:radial-gradient(ellipse at 50% 45%,rgba(190,200,215,.32),rgba(255,255,255,.05) 75%);border:1px solid rgba(255,255,255,.08);overflow:hidden}
#eqbar .guns i img{width:100%;height:100%;object-fit:contain;opacity:.85}
#eqbar .guns i b{position:absolute;left:2px;top:0;font-size:9px;color:#ffd24d;font-weight:700}
#eqbar .guns i.on{border-color:#ffd24d;background:rgba(255,210,77,.18)}#eqbar .guns i.on img{opacity:1}
#eqbar em{position:absolute;right:1px;bottom:1px;font-style:normal;font-size:10px;line-height:12px;width:12px;text-align:center;font-weight:700;border-radius:3px;text-shadow:none;box-shadow:0 0 0 1px rgba(0,0,0,.45)}#eqbar .hand{position:relative}#eqbar .guns i.bd img{width:calc(100% - 11px)}#eqbar .hand em{right:5px;bottom:auto;top:5px;font-size:12px;line-height:15px;width:15px;border-radius:4px}
body.eqbd #weapon{display:none}/* 日輪刀的名字裝備列已經有了，右上角不再寫一次 */
#eqbar .bl{position:relative;pointer-events:auto;font:inherit;color:#fff;text-align:center}
#eqbar .guns i span{position:absolute;inset:0;font-size:10px;display:flex;align-items:center;justify-content:center;color:#ddd}
#eqbar .vest img{width:50px;height:50px;object-fit:contain;display:block;margin:0 auto}
#eqbar .vest .bar{width:60px;height:5px;margin:2px auto 0;border-radius:3px}#eqbar .vest.off img{opacity:.28;filter:grayscale(1)}
#eqbar .tank{pointer-events:auto;cursor:pointer;font:inherit;color:#fff;text-align:center;border-color:rgba(140,200,110,.55);background:linear-gradient(180deg,rgba(30,44,22,.78),rgba(10,16,8,.78))}
#eqbar .heli{border-color:rgba(120,180,220,.55);background:linear-gradient(180deg,rgba(18,36,48,.78),rgba(6,12,18,.78))}#eqbar .heli .st{color:#a8d8f0}
#eqbar .boat{border-color:rgba(80,200,220,.55);background:linear-gradient(180deg,rgba(10,44,52,.78),rgba(4,16,20,.78))}#eqbar .boat .st{color:#9be9f0}
#eqbar .tank canvas{display:block;margin:0 auto}#eqbar .tank .st{font-size:11px;color:#bfe8a8;white-space:nowrap}#eqbar .tank.cd .st{color:#ff9b8a}#eqbar .tank.out .st{color:#ffe9a8}
#eqbar .pack img,#eqbar .pack canvas{display:block;margin:0 auto}
#eqbar{transition:opacity .25s}body:not(.touch) #eqbar.dim{opacity:.34}
body.eqon:not(.touch) #sub{bottom:max(104px,calc(var(--eqh,82px) + 22px))}body.eqon:not(.touch) #prompt{bottom:max(150px,calc(var(--eqh,82px) + 68px),calc(113px + var(--subh,0px)),calc(var(--eqh,82px) + 31px + var(--subh,0px)))}body.eqon:not(.touch) #wsel{bottom:max(118px,calc(var(--eqh,82px) + 22px))}
/* 手機：小地圖正下方一排小格子（不再是一大條） */
body.touch #eqbar{left:max(8px,env(safe-area-inset-left));top:142px;bottom:auto;transform:none;gap:3px;font-size:10px;line-height:1.1}
body.touch #eqbar .arms,body.touch.eqveh #eqbar .eq:not(.tank){display:none}
body.touch #eqbar .eq{min-width:0;width:40px;height:40px;padding:2px;border-radius:7px;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden}
body.touch #eqbar .eq .k{display:none}
body.touch #eqbar .hand{width:76px;min-width:0}
body.touch #eqbar .hand img{width:56px;height:20px;margin:0 auto}
body.touch #eqbar .hand em{right:3px;top:2px;font-size:10px;line-height:12px;width:12px;border-radius:3px}
body.touch #eqbar .hand .ico{font-size:17px;height:20px;line-height:20px}
body.touch #eqbar .hand>div:last-child{white-space:nowrap;text-align:center;max-width:72px;overflow:hidden;text-overflow:ellipsis}
body.touch #eqbar .hand .nm{font-size:10px;letter-spacing:-.3px}body.touch #eqbar .hand .am{font-size:9px;margin-left:2px}
body.touch #eqbar .ico{font-size:19px;height:24px;line-height:24px}
body.touch #eqbar .vest img{width:26px;height:26px}body.touch #eqbar .vest .bar{width:30px;height:4px;margin-top:2px}
body.touch #eqbar .bl{width:54px}body.touch #eqbar .bl img{width:48px;height:20px;object-fit:contain;display:block;margin:0 auto}body.touch #eqbar .bl .nm{font-size:10px;font-weight:700;line-height:1.1}body.touch #eqbar .bl em{right:2px;top:2px;bottom:auto}
body.touch #eqbar.two{flex-wrap:wrap;width:260px;align-content:flex-start}body.touch #eqbar.two .brk{flex-basis:100%;height:0}
body.touch #eqbar .tank{width:46px}body.touch #eqbar .tank canvas{width:40px!important;height:21px!important}
body.touch #eqbar .tank .st{font-size:9px}
/* 直拿：六格要排得進右上角狀態欄的左邊（多了快艇那一格，不縮會蓋住日期和血條） */
@media (max-aspect-ratio:1/1){body.touch #eqbar{--w:calc(100vw - 128px);gap:2px}body.touch #eqbar .eq{width:min(40px,calc(var(--w)*.12))}body.touch #eqbar .hand{width:min(76px,calc(var(--w)*.25))}body.touch #eqbar .hand>div:last-child{max-width:100%}body.touch #eqbar .hand .nm{font-size:9px}body.touch #eqbar .hand img{width:50px}body.touch #eqbar.two{width:var(--w);gap:3px}body.touch #eqbar .bl{width:min(54px,calc(var(--w)*.2))}body.touch #eqbar .bl img{width:min(46px,calc(var(--w)*.18))}body.touch #eqbar .vest img{width:22px;height:22px}body.touch #eqbar .vest .bar{width:24px}body.touch #eqbar .tank{width:min(46px,calc(var(--w)*.155))}body.touch #eqbar .tank canvas{width:34px!important;height:18px!important}body.touch #eqbar .tank .st{white-space:normal;line-height:1}}
body.touch.eqon #objective{top:188px}body.touch.eqon #timer{top:218px}
html body.touch.eqon.eqtwo #objective{top:232px}body.touch.eqon.eqtwo #timer{top:262px}
#eqbar .guns.many{grid-template-columns:repeat(6,44px)}
@media (max-width:1100px){#eqbar .guns{grid-template-columns:repeat(3,54px)}#eqbar .guns.many{grid-template-columns:repeat(5,38px)}}
`;
function tankIcon(w, h, k) { // 戰車的剪影（車身、砲塔、砲管、負重輪、履帶）
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2);
  const col = k === 'cd' ? '#8a6a62' : '#93a86c', dk = k === 'cd' ? '#4a3a36' : '#4d5a38';
  x.fillStyle = dk; x.beginPath(); x.moveTo(w * 0.08, h * 0.66); x.lineTo(w * 0.92, h * 0.66); x.lineTo(w * 0.84, h * 0.92); x.lineTo(w * 0.16, h * 0.92); x.closePath(); x.fill(); // 履帶
  x.fillStyle = '#20241a'; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(w * (0.22 + i * 0.112), h * 0.8, h * 0.075, 0, 6.3); x.fill(); }
  x.fillStyle = col; x.beginPath(); x.moveTo(w * 0.04, h * 0.66); x.lineTo(w * 0.14, h * 0.5); x.lineTo(w * 0.9, h * 0.5); x.lineTo(w * 0.97, h * 0.66); x.closePath(); x.fill(); // 車身
  x.beginPath(); x.moveTo(w * 0.3, h * 0.5); x.lineTo(w * 0.36, h * 0.3); x.lineTo(w * 0.66, h * 0.3); x.lineTo(w * 0.72, h * 0.5); x.closePath(); x.fill(); // 砲塔
  x.fillRect(w * 0.66, h * 0.36, w * 0.33, h * 0.06); x.fillRect(w * 0.94, h * 0.34, w * 0.05, h * 0.1); // 砲管、砲口
  x.fillStyle = dk; x.fillRect(w * 0.44, h * 0.22, w * 0.1, h * 0.08);
  return c;
}
function build() {
  if (!el) {
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    el = document.createElement('div'); el.id = 'eqbar'; el.className = 'ui'; document.body.appendChild(el);
    el.addEventListener('pointerdown', e => { const w = e.target.closest('.bl'); if (w) { e.preventDefault(); e.stopPropagation(); if (!G.busy) { if (G.arms && G.arms.equip) G.arms.equip(w.dataset.w); else G.setWeapon(w.dataset.w); dirty = true; } return; } const b = e.target.closest('.tank'); if (!b) return; e.preventDefault(); e.stopPropagation(); EQ.summon(b.dataset.own); });
  }
}
const WN = id => WEAPONS[id].name;
/* 日輪刀的屬性字（水、炎、雷…）：小圖右下角的色塊，三把一眼分得出來 */
const elTag = id => { const d = WEAPONS[id] && WEAPONS[id].blade && G.blades && G.blades.byId[id]; if (!d) return ''; const c = d.color, lum = (c >> 16 & 255) * 0.3 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11; return '<em style="background:#' + c.toString(16).padStart(6, '0') + ';color:' + (lum > 150 ? '#1a1408' : '#fff') + '">' + d.el + '</em>'; };
EQ.elTag = elTag;
/* 手機：手上那格旁邊放另外兩把（手上不是刀就放三把），點一下就換。超過三把時從手上那把往後輪 */
const otherBlades = (own, cur) => { const B = own.filter(w => WEAPONS[w].blade), i = B.indexOf(cur); if (i < 0) return B.slice(0, 3); if (B.length <= 3) return B.filter(w => w !== cur); return [1, 2].map(k => B[(i + k) % B.length]); };
function heliIcon(w, h, k) { // 直升機的剪影（主旋翼、機身、座艙、尾桁、尾旋翼、滑橇、莢艙）
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2);
  const col = k === 'cd' ? '#8a6a62' : '#8fb0c4', dk = k === 'cd' ? '#4a3a36' : '#42596a';
  x.strokeStyle = dk; x.lineWidth = 1.6; x.beginPath(); x.moveTo(w * 0.3, h * 0.93); x.lineTo(w * 0.86, h * 0.93); x.quadraticCurveTo(w * 0.92, h * 0.93, w * 0.93, h * 0.85); x.moveTo(w * 0.48, h * 0.74); x.lineTo(w * 0.44, h * 0.93); x.moveTo(w * 0.7, h * 0.74); x.lineTo(w * 0.74, h * 0.93); x.stroke();
  x.fillStyle = col; x.beginPath(); x.moveTo(w * 0.97, h * 0.62); x.quadraticCurveTo(w * 0.92, h * 0.36, w * 0.72, h * 0.3); x.lineTo(w * 0.44, h * 0.28); x.lineTo(w * 0.36, h * 0.44); x.lineTo(w * 0.06, h * 0.46); x.lineTo(w * 0.06, h * 0.54); x.lineTo(w * 0.36, h * 0.64); x.quadraticCurveTo(w * 0.5, h * 0.8, w * 0.8, h * 0.76); x.quadraticCurveTo(w * 0.95, h * 0.74, w * 0.97, h * 0.62); x.fill();
  x.beginPath(); x.moveTo(w * 0.02, h * 0.2); x.lineTo(w * 0.09, h * 0.2); x.lineTo(w * 0.14, h * 0.5); x.lineTo(w * 0.06, h * 0.52); x.fill();
  x.fillStyle = '#122230'; x.beginPath(); x.moveTo(w * 0.93, h * 0.55); x.quadraticCurveTo(w * 0.88, h * 0.38, w * 0.72, h * 0.35); x.lineTo(w * 0.68, h * 0.55); x.fill();
  x.fillStyle = dk; x.fillRect(w * 0.45, h * 0.6, w * 0.22, h * 0.12); x.fillRect(w * 0.54, h * 0.12, w * 0.04, h * 0.18); x.fillRect(w * 0.14, h * 0.09, w * 0.84, h * 0.055);
  x.strokeStyle = dk; x.lineWidth = 1.2; x.beginPath(); x.arc(w * 0.06, h * 0.3, h * 0.2, 0, 6.3); x.stroke();
  return c;
}
function boatIcon(w, h, k) { // 快艇的剪影（船殼、擋風玻璃、船頭機槍、船尾導彈架、馬達、水花）
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2);
  const col = k === 'cd' ? '#8a6a62' : '#e8f1f2', dk = k === 'cd' ? '#4a3a36' : '#1f6f80';
  x.fillStyle = dk; x.beginPath(); x.moveTo(w * 0.1, h * 0.6); x.lineTo(w * 0.98, h * 0.46); x.quadraticCurveTo(w * 0.88, h * 0.8, w * 0.66, h * 0.82); x.lineTo(w * 0.13, h * 0.82); x.closePath(); x.fill(); // 船殼
  x.fillStyle = col; x.beginPath(); x.moveTo(w * 0.1, h * 0.52); x.lineTo(w * 0.4, h * 0.5); x.lineTo(w * 0.98, h * 0.4); x.lineTo(w * 0.97, h * 0.5); x.quadraticCurveTo(w * 0.5, h * 0.62, w * 0.1, h * 0.62); x.closePath(); x.fill(); // 上緣
  x.fillStyle = k === 'cd' ? '#6a5a56' : '#7fd3e6'; x.beginPath(); x.moveTo(w * 0.6, h * 0.46); x.lineTo(w * 0.5, h * 0.2); x.lineTo(w * 0.45, h * 0.2); x.lineTo(w * 0.47, h * 0.49); x.closePath(); x.fill(); // 擋風玻璃
  x.fillStyle = '#3a444a'; x.fillRect(w * 0.71, h * 0.26, w * 0.06, h * 0.2); x.save(); x.translate(w * 0.72, h * 0.3); x.rotate(-0.08); x.fillRect(0, -h * 0.035, w * 0.25, h * 0.07); x.restore(); // 機槍
  x.save(); x.translate(w * 0.17, h * 0.4); x.rotate(-0.16); x.fillRect(0, -h * 0.07, w * 0.2, h * 0.14); x.fillStyle = k === 'cd' ? '#8a6a62' : '#ff7a2a'; x.fillRect(w * 0.18, -h * 0.07, w * 0.035, h * 0.14); x.restore(); // 導彈
  x.fillStyle = '#2b3236'; x.beginPath(); x.moveTo(w * 0.1, h * 0.36); x.lineTo(w * 0.02, h * 0.4); x.lineTo(w * 0.03, h * 0.62); x.lineTo(w * 0.1, h * 0.62); x.closePath(); x.fill(); x.fillRect(w * 0.045, h * 0.6, w * 0.035, h * 0.3); // 馬達
  x.strokeStyle = k === 'cd' ? '#7a6a66' : '#bfeef5'; x.lineWidth = 1.3; x.beginPath(); for (let i = 0; i < 4; i++) { x.moveTo(w * (0.1 + i * 0.22), h * 0.93); x.quadraticCurveTo(w * (0.155 + i * 0.22), h * 0.84, w * (0.21 + i * 0.22), h * 0.93); } x.stroke(); // 水波
  return c;
}
function ownState(o) { const v = liveOf(o), p = P(); if (v) return p.veh === v ? ['out', '駕駛中'] : ['out', U.dist(v.x, v.z, p.x, p.z) < 60 ? '在旁邊' : '叫過來']; if (o.v && o.v.dead && leftOf(o) > 0) return ['cd', '修理 ' + Math.ceil(leftOf(o)) + ' 秒']; return ['', '叫出來']; }
function render() {
  build(); const p = P(), touch = !!(G.touch && G.touch.on), own = (G.arms ? G.arms.owned() : WORDER.filter(w => p.weapons[w])), cur = p.cur, wd = WEAPONS[cur];
  document.body.classList.toggle('eqveh', !!p.veh);
  const bp = G.backpack || G.pack || null, extra = EQ.slots.map(f => { try { return f(); } catch (e) { return null; } }).filter(Boolean);
  const os = Object.keys(OWN).filter(k => OWN[k].ok()).map(k => [k, ...ownState(OWN[k])]), ar = Math.round(p.armor);
  const s = [cur, own.join(','), ar > 0 ? 1 : 0, os.map(q => q[0] + q[1]).join(','), touch, !!bp, extra.map(q => q.key || q.html).join('|'), Object.keys(TH).length, G.started, p.dead, !!p.veh].join(';');
  if (s !== sig) {
    sig = s; let h = '';
    const im = cur === 'fist' ? null : thumb(cur);
    h += '<div class="eq hand"><div class="k">手上</div>' + (cur === 'fist' ? '<div class="ico">✊</div>' : im && im !== 'x' ? '<img src="' + im + '">' : '<div class="ico">🔫</div>') + elTag(cur) + '<div><span class="nm">' + wd.name + '</span><span class="am" id="eqMag"></span></div></div>';
    const ob = touch && !p.veh ? otherBlades(own, cur) : []; for (const w of ob) { const t = thumb(w); h += '<button class="eq bl" data-w="' + w + '">' + (t && t !== 'x' ? '<img src="' + t + '">' : '<div style="height:20px"></div>') + '<div class="nm">' + WN(w).split('・').pop() + '</div>' + elTag(w) + '</button>'; } if (ob.length) h += '<div class="brk"></div>';
    el.classList.toggle('two', ob.length > 0); document.body.classList.toggle('eqtwo', ob.length > 0); document.body.classList.toggle('eqbd', !!wd.blade);
    const gs = own.filter(w => w !== 'fist');
    if (gs.length) h += '<div class="eq arms"><div class="k">身上武器（' + gs.length + '）・子彈 ∞</div><div class="guns' + (gs.length > 8 ? ' many' : '') + '">' + gs.map(w => { const t = thumb(w); return '<i class="' + (w === cur ? 'on' : '') + (WEAPONS[w].blade ? ' bd' : '') + '" title="' + WN(w) + '"><b>' + WEAPONS[w].cat + '</b>' + (t && t !== 'x' ? '<img src="' + t + '">' : '<span>' + WN(w) + '</span>') + elTag(w) + '</i>'; }).join('') + '</div></div>';
    const vi = thumb('vest');
    h += '<div class="eq vest' + (ar > 0 ? '' : ' off') + '"><div class="k">防彈衣</div>' + (vi && vi !== 'x' ? '<img src="' + vi + '">' : '<div class="ico">🦺</div>') + '<div class="bar ar"><i id="eqAr"></i></div><div class="k" id="eqArT" style="text-align:center;white-space:nowrap"></div></div>';
    if (bp) h += '<div class="eq pack"><div class="k">背包</div><div class="ico">🎒</div><div class="k" style="text-align:center">' + (bp.label || '背著') + '</div></div>';
    for (const q of extra) h += '<div class="eq">' + q.html + '</div>';
    for (const q of os) { const o = OWN[q[0]]; h += '<button class="eq tank ' + q[0] + ' ' + q[1] + '" data-own="' + q[0] + '"><div class="k">' + (touch ? o.name : o.key + '　' + o.name) + '</div><canvas></canvas><div class="st"></div></button>'; }
    el.innerHTML = h; magEl = el.querySelector('#eqMag'); arEl = el.querySelector('#eqAr'); tkEl = {};
    for (const q of os) { const bt = el.querySelector('[data-own=' + q[0] + ']'), cv = bt.querySelector('canvas'), ic = (q[0] === 'boat' ? boatIcon : q[0] === 'heli' ? heliIcon : tankIcon)(58, 30, q[1]); cv.width = ic.width; cv.height = ic.height; cv.style.width = '58px'; cv.style.height = '30px'; cv.getContext('2d').drawImage(ic, 0, 0); tkEl[q[0]] = bt.querySelector('.st'); }
    magEl._t = arEl._w = null;
  }
  // 常常變的數字只改文字（不重畫面板）
  const mag = wd.melee ? '' : G.arms ? (wd.noMag ? '連發 ∞' : (G.arms.rl ? '換彈匣…' : Math.min(G.arms.magOf(cur), p.ammo[cur] | 0) + ' / ' + (G.infAmmo ? '∞' : Math.max(0, (p.ammo[cur] | 0) - G.arms.magOf(cur))))) : '';
  if (magEl._t !== mag) { magEl._t = mag; magEl.textContent = mag; }
  if (arEl._w !== ar) { arEl._w = ar; arEl.style.width = Math.max(0, Math.min(100, ar)) + '%'; el.querySelector('#eqArT').textContent = ar > 0 ? ar + ' / 100' : '沒穿'; }
  for (const q of os) { const t = tkEl[q[0]]; if (t && t._t !== q[2]) { t._t = q[2]; t.textContent = q[2]; } }
  const show = G.started && !p.dead && !G.busy && !p.skip; if (el._show !== show) { el._show = show; el.style.display = show ? 'flex' : 'none'; document.body.classList.toggle('eqon', show); }
  if (show && !touch && (el._hs !== sig || el._ih !== innerHeight || el._iw !== innerWidth)) { const h = el.offsetHeight; if (h) { el._hs = sig; el._ih = innerHeight; el._iw = innerWidth; document.body.style.setProperty('--eqh', h + 'px'); const b = el.getBoundingClientRect(); EQ.box = [b.left, b.top, b.right]; } } /* 武器多、裝備列變高時，字幕和提示跟著往上（六把日輪刀加上槍會有三排） */
}
/* 裝備欄遮住畫面下面多少（0～1）：鏡頭往上抬的時候，人的腳要留在它上面（main.js 的鏡頭）。手機的裝備欄在上面，不算 */
EQ.barK = () => EQ.box && el && el._show && !(G.touch && G.touch.on) ? Math.max(0, Math.min(0.4, 1 - EQ.box[1] / innerHeight)) : 0;
/* 人的腳還是落在裝備欄後面時（抬頭看天空、鏡頭被牆頂到很近），裝備欄變淡，看得到腳 */
const FTV = new THREE.Vector3(); EQ.dim = function () {
  if (!el || !EQ.box) return; const p = P(), c = G.camera; let on = false;
  if (el._show && !(G.touch && G.touch.on) && !p.veh && !(G.fpv && G.fpv.active()) && !(G.loot && G.loot.inside && G.loot.inside())) { c.updateMatrixWorld(); FTV.set(p.x, p.y, p.z).project(c); const x = (FTV.x + 1) / 2 * innerWidth, y = (1 - FTV.y) / 2 * innerHeight; on = FTV.z < 1 && x > EQ.box[0] - 20 && x < EQ.box[2] + 20 && y > EQ.box[1] + (el._dim ? -10 : 2); }
  if (el._dim !== on) { el._dim = on; el.classList.toggle('dim', on); }
};
EQ.render = render; EQ.el = () => el;

/* ================= 每格 ================= */
const baseFx = FX.update;
FX.update = function (dt) {
  baseFx.call(this, dt);
  const p = P(); if (!p || !G.started) return;
  if (!G.busy && (Input.hit('Digit0') || Input.hit('Numpad0'))) EQ.summon('tank');
  if (!G.busy && (Input.hit('Minus') || Input.hit('NumpadSubtract'))) EQ.summon('heli');
  if (!G.busy && OWN.boat && (Input.hit('Equal') || Input.hit('NumpadAdd'))) EQ.summon('boat');
  ownTick(); thumbStep();
  if (!dirty && (EQ._acc = (EQ._acc || 0) + dt) < 0.1) return; EQ._acc = 0; dirty = false;
  render();
};
})();
