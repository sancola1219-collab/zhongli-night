'use strict';
/* 警察依通緝星數升級武器與裝備（用 guns.js 的新槍）：
   1～2 星：巡邏員警，手槍；勤務腰帶（槍套、無線電、手銬、警棍、手電筒）＋肩上的無線電麥克風。
   3 星：員警換上戰術背心（防彈板、彈匣袋、「警察 POLICE」臂章／背後字樣），一半戴鎮暴頭盔（透明面罩）、少數拿透明鎮暴盾＋手槍；武器多半是衝鋒槍或霰彈槍。
   4～5 星：霹靂小組（特勤）黑色防彈背心（更多彈匣袋）、防彈頭盔＋護目鏡、步槍／半自動霰彈槍／輕機槍；有人拿黑色防彈盾（觀察窗）＋手槍。
   背心擋掉一部分子彈傷害，盾牌從正面擋子彈（爆炸擋不住）。裝備跟著真人模型的骨頭走（跟 incidents.js 的救護員背心同一套做法）。 */
(function () {
const E = G.ent, W = G.world, FX = G.fx; if (!E || !E.spawnCop) return;
const PO = G.police = { list: [] };
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, _q = new Q4(), _q2 = new Q4(), _v = new V3(), TAUp = Math.PI * 2;
const P = () => G.player;

/* ---------- 裝備模型（Batch，跟車子一樣用 G.mat.pbr） ---------- */
const GEO = {};
const pb = (b, k) => { const t = { cloth: [0.9, 0, 0], plate: [0.75, 0.05, 0], metal: [0.4, 0.75, 0], plastic: [0.55, 0.05, 0], shiny: [0.25, 0.3, 0], leather: [0.6, 0.05, 0] }[k]; b.pbr(t[0], t[1], t[2]); };
function shell(b, RX, RZ, ys, col, armHole) { // 一圈一圈的橢圓筒（背心）
  const C = Batch.rgb(col), N = 24, Pt = (t, y, k) => [Math.sin(t) * RX * k, y, Math.cos(t) * RZ * k + 0.01], Nn = t => { const nx = Math.sin(t) / RX, nz = Math.cos(t) / RZ, l = Math.hypot(nx, nz); return [nx / l, 0, nz / l]; };
  for (let j = 0; j < ys.length - 1; j++) { const y0 = ys[j], y1 = ys[j + 1], k0 = 1 - Math.max(0, y0 - 0.12) * 0.9, k1 = 1 - Math.max(0, y1 - 0.12) * 0.9;
    for (let i = 0; i < N; i++) { const t0 = i / N * TAUp, t1 = (i + 1) / N * TAUp; if (armHole && y0 >= 0.13 && Math.abs(Math.sin((t0 + t1) / 2)) > 0.6) continue; b.quadN(Pt(t0, y0, k0), Pt(t1, y0, k0), Pt(t1, y1, k1), Pt(t0, y1, k1), Nn(t0), Nn(t1), Nn(t1), Nn(t0), C); } }
}
function vestGeo(kind) { // kind: 'tac'（員警戰術背心，深藍）| 'swat'（特勤，黑色、裝備多）
  const k = 'vest' + kind; if (GEO[k]) return GEO[k];
  const b = new Batch(), swat = kind === 'swat', C = swat ? 0x17191c : 0x1e2838, D = swat ? 0x0e0f11 : 0x141b28, RX = 0.205, RZ = 0.158;
  pb(b, 'cloth'); shell(b, RX, RZ, [-0.2, -0.12, -0.02, 0.08, 0.16, 0.24, 0.31], C, true);
  // 前後防彈板：貼著身體彎的弧面（比背心大一圈、有收邊），不是方塊
  const plate = (t0, t1, y0, y1, k) => { const rows = []; for (let i = 0; i <= 6; i++) { const y = y0 + (y1 - y0) * i / 6, kk = k * (1 - Math.max(0, y - 0.12) * 0.75), r = []; for (let j = 0; j <= 10; j++) { const t = t0 + (t1 - t0) * j / 10; r.push([Math.sin(t) * RX * kk, y, Math.cos(t) * RZ * kk + 0.01]); } rows.push(r); } return rows; };
  pb(b, 'plate'); const fr = plate(-0.78, 0.78, -0.13, 0.26, 1.13), bk = plate(Math.PI - 0.82, Math.PI + 0.82, -0.12, 0.28, 1.13);
  b.surf(fr, { color: C, flip: true }); b.surf(bk, { color: C, flip: true });
  for (const rows of [fr, bk]) { const top = rows[rows.length - 1], bot = rows[0]; for (let j = 0; j < top.length - 1; j++) { b.tube(top[j], top[j + 1], 0.008, 0.008, 4, { color: D, round: false }); b.tube(bot[j], bot[j + 1], 0.008, 0.008, 4, { color: D, round: false }); } b.tube(top[0], bot[0], 0.008, 0.008, 4, { color: D, round: false }); b.tube(top[top.length - 1], bot[bot.length - 1], 0.008, 0.008, 4, { color: D, round: false }); } // 收邊
  // 肩帶：從前面繞過肩膀到背後的弧形帶子；背後上緣的拖拉帶環
  pb(b, 'cloth'); for (const s of [-1, 1]) { const x = s * 0.1, rows = []; for (const dx of [-0.035, 0.035]) { const r = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; r.push([x + dx, 0.27 + Math.sin(a) * 0.075, Math.cos(a) * RZ * 0.95 + 0.01]); } rows.push(r); } b.surf(rows, { color: D }); b.surf(rows, { color: D, flip: true }); }
  for (let i = 0; i < 6; i++) { const a0 = i / 6 * Math.PI, a1 = (i + 1) / 6 * Math.PI; b.tube([Math.cos(a0) * 0.05, 0.3 + Math.sin(a0) * 0.04, -RZ * 1.1], [Math.cos(a1) * 0.05, 0.3 + Math.sin(a1) * 0.04, -RZ * 1.1], 0.008, 0.008, 4, { color: D, round: false }); }
  // 前面的彈匣袋（一排），特勤多一排、還有手榴彈袋、急救包
  pb(b, 'cloth'); const rows = swat ? [-0.1, 0.06] : [-0.08];
  for (const y of rows) for (const x of [-0.085, 0, 0.085]) { b.box(x, y, RZ + 0.05, 0.072, 0.11, 0.035, { color: D }); b.box(x, y + 0.06, RZ + 0.053, 0.078, 0.025, 0.042, { color: C }); pb(b, 'plastic'); b.box(x, y + 0.04, RZ + 0.075, 0.018, 0.012, 0.005, { color: 0x111111 }); pb(b, 'cloth'); }
  if (swat) { b.ell(-0.15, -0.08, RZ - 0.01, 0.04, 0.05, 0.035, { color: D, w: 10, h: 6 }); b.box(0.15, -0.09, RZ - 0.0, 0.06, 0.09, 0.05, { color: 0x3a1a1a }); pb(b, 'metal'); b.box(0.1, 0.14, RZ + 0.045, 0.025, 0.12, 0.012, { color: 0x2a2a2a }); } // 手榴彈袋、急救包、刀
  // 無線電（左胸）＋天線、肩上的麥克風（右肩，有捲線）
  pb(b, 'plastic'); b.box(0.105, 0.17, RZ + 0.045, 0.055, 0.09, 0.03, { color: 0x101010 }); b.tube([0.12, 0.22, RZ + 0.045], [0.12, 0.32, RZ + 0.04], 0.004, 0.003, 4, { color: 0x111111, round: false });
  b.box(-0.1, 0.3, 0.06, 0.04, 0.05, 0.025, { color: 0x151515 }); for (let i = 0; i < 6; i++) b.tube([-0.1, 0.27 - i * 0.02, RZ + 0.02], [-0.1, 0.25 - i * 0.02, RZ + 0.03], 0.006, 0.006, 4, { color: 0x111111, round: false });
  GEO[k] = b.geo(); return GEO[k];
}
function beltGeo() { // 勤務腰帶（骨盆骨頭座標，+z 前、+x 左）：皮帶、右邊槍套（看得到手槍握把）、無線電、手銬套、警棍、手電筒
  if (GEO.belt) return GEO.belt;
  const b = new Batch(), RX = 0.175, RZ = 0.13, C = Batch.rgb(0x101012), N = 22;
  pb(b, 'leather'); for (let i = 0; i < N; i++) { const t0 = i / N * TAUp, t1 = (i + 1) / N * TAUp, Pq = (t, y) => [Math.sin(t) * RX, y, Math.cos(t) * RZ + 0.0], n0 = [Math.sin(t0), 0, Math.cos(t0)], n1 = [Math.sin(t1), 0, Math.cos(t1)]; b.quadN(Pq(t0, -0.03), Pq(t1, -0.03), Pq(t1, 0.03), Pq(t0, 0.03), n0, n1, n1, n0, C); }
  pb(b, 'metal'); b.box(0, 0, RZ + 0.006, 0.05, 0.04, 0.012, { color: 0x9aa0a6 }); // 皮帶扣
  pb(b, 'leather'); b.box(-RX - 0.02, -0.08, 0.02, 0.05, 0.16, 0.07, { color: 0x111111 }); pb(b, 'plastic'); b.box(-RX - 0.022, 0.03, 0.035, 0.03, 0.08, 0.035, { color: 0x1a1a1a }); // 槍套＋握把
  pb(b, 'plastic'); b.box(RX * 0.6, -0.02, -RZ - 0.02, 0.06, 0.09, 0.035, { color: 0x101010 }); b.tube([RX * 0.6 + 0.02, 0.03, -RZ - 0.03], [RX * 0.6 + 0.02, 0.12, -RZ - 0.03], 0.004, 0.003, 4, { color: 0x111111, round: false }); // 無線電
  pb(b, 'leather'); b.box(-RX * 0.5, -0.01, -RZ - 0.015, 0.09, 0.05, 0.035, { color: 0x111111 }); // 手銬套
  pb(b, 'plastic'); b.tube([RX + 0.02, -0.01, 0.0], [RX + 0.03, -0.42, 0.02], 0.014, 0.014, 8, { color: 0x151515 }); b.tube([RX + 0.018, -0.06, 0.0], [RX + 0.06, -0.06, 0.0], 0.01, 0.01, 6, { color: 0x151515 }); // 警棍
  pb(b, 'metal'); b.tube([RX * 0.85, 0.0, RZ * 0.55], [RX * 0.85, -0.14, RZ * 0.55], 0.014, 0.012, 8, { color: 0x2a2a2a }); // 手電筒
  GEO.belt = b.geo(); return GEO.belt;
}
function helmetGeo(kind) { // 頭盔（頭骨頭座標）：riot 鎮暴頭盔（白色、透明面罩另做）| swat 防彈頭盔（黑、側邊導軌、夜視鏡座、護目鏡）
  const k = 'helm' + kind; if (GEO[k]) return GEO[k];
  const b = new Batch(), swat = kind === 'swat', C = swat ? 0x1a1c1f : 0x22324e;
  pb(b, swat ? 'plate' : 'shiny'); b.ell(0, 0.1, 0.012, 0.128, 0.122, 0.142, { color: C, w: 18, h: 10, t1: 1.62 }); // 盔體
  b.ell(0, 0.1, 0.012, 0.13, 0.03, 0.144, { color: swat ? 0x111214 : 0x18243a, w: 18, h: 3, t0: 1.45, t1: 1.7 }); // 帽緣
  if (swat) { pb(b, 'metal'); for (const s of [-1, 1]) b.box(s * 0.126, 0.1, 0.01, 0.012, 0.03, 0.12, { color: 0x2a2a2a }); b.box(0, 0.17, 0.14, 0.06, 0.04, 0.02, { color: 0x2a2a2a }); // 側邊導軌、夜視鏡座
    pb(b, 'cloth'); b.ell(0, 0.105, 0.0, 0.132, 0.022, 0.146, { color: 0x262626, w: 16, h: 3, t0: 1.2, t1: 1.95 }); pb(b, 'shiny'); for (const s of [-1, 1]) b.ell(s * 0.045, 0.14, 0.135, 0.04, 0.028, 0.02, { color: 0x202a2a, w: 10, h: 6 }); } // 護目鏡（推在頭盔上）
  else { pb(b, 'plastic'); for (const s of [-1, 1]) b.cyl(s * 0.13, 0.09, 0.03, 0.025, 0.025, 0.012, 10, { color: 0x111111 }); b.box(0, 0.2, -0.02, 0.05, 0.015, 0.12, { color: 0x18243a }); }
  pb(b, 'cloth'); for (const s of [-1, 1]) b.tube([s * 0.11, 0.06, 0.04], [s * 0.06, -0.06, 0.07], 0.006, 0.006, 4, { color: 0x111111, round: false }); // 下巴帶
  GEO[k] = b.geo(); return GEO[k];
}
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const txt = (lines, bg, fg, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach((l, i) => { x.font = 'bold ' + l[1] + 'px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; x.fillText(l[0], w / 2, h * (i + 0.5) / lines.length); }); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; };
  MATS = {
    back: new THREE.MeshLambertMaterial({ map: txt([['警察', 60], ['POLICE', 44]], null, '#f2f2f2', 256, 160), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    backS: new THREE.MeshLambertMaterial({ map: txt([['特勤隊', 56], ['POLICE', 44]], null, '#f2f2f2', 256, 160), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    chest: new THREE.MeshLambertMaterial({ map: txt([['警察', 64]], '#1b2a55', '#ffffff', 192, 96), polygonOffset: true, polygonOffsetFactor: -2 }),
    patch: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#c9a227'; x.beginPath(); x.arc(64, 64, 63, 0, 7); x.fill(); x.fillStyle = '#1b2a55'; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill();
      x.strokeStyle = '#c9a227'; x.lineWidth = 3; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 14 : 30; x.lineTo(64 + Math.cos(a) * r, 46 + Math.sin(a) * r); } x.closePath(); x.stroke();
      x.fillStyle = '#ffffff'; x.font = 'bold 30px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; x.textAlign = 'center'; x.fillText('警察', 64, 102); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
      return new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }); })(), // 臂章：金邊、星形警徽、「警察」
    visor: new THREE.MeshStandardMaterial({ color: 0xc8dcea, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    riot: new THREE.MeshStandardMaterial({ color: 0xd6e6f2, metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    riotTxt: new THREE.MeshBasicMaterial({ map: txt([['警察', 70], ['POLICE', 50]], null, '#ffffff', 256, 200), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    swatTxt: new THREE.MeshBasicMaterial({ map: txt([['POLICE', 60], ['警察', 50]], null, '#f2f2f2', 256, 200), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
  return MATS;
}
function shieldGroup(kind) { // 盾牌（世界座標，跟著人的 root 走）：riot 透明鎮暴盾（黑框、白字）| swat 黑色防彈盾（觀察窗、燈）
  const g = new THREE.Group(), M = mats(), swat = kind === 'swat', W2 = swat ? 0.27 : 0.29, H = swat ? 0.95 : 1.0;
  const rows = []; for (let i = 0; i <= 8; i++) { const y = -H / 2 + i / 8 * H, r = []; for (let j = 0; j <= 10; j++) { const u = -W2 + j / 10 * W2 * 2; r.push([u, y, -Math.pow(u / W2, 2) * 0.06]); } rows.push(r); } // 微微彎的盾面
  if (swat) {
    const b = new Batch(); pb(b, 'plate'); b.surf(rows, { color: (i, j) => (i === 6 && j >= 3 && j <= 6) ? null : 0x15171a }); b.surf(rows.map(r => r.map(q => [q[0], q[1], q[2] - 0.025])), { color: (i, j) => (i === 6 && j >= 3 && j <= 6) ? null : 0x101113, flip: true });
    pb(b, 'metal'); b.box(0, H / 2 + 0.012, -0.012, W2 * 2, 0.025, 0.03, { color: 0x222222 }); b.box(0, -H / 2 - 0.012, -0.012, W2 * 2, 0.025, 0.03, { color: 0x222222 }); for (const s of [-1, 1]) b.box(s * W2, 0, -0.04, 0.025, H, 0.03, { color: 0x222222 });
    pb(b, 'shiny'); b.box(0.18, 0.34, 0.025, 0.07, 0.05, 0.05, { color: 0x333333 }); b.pbr(0.2, 0, 1); b.box(0.18, 0.34, 0.051, 0.05, 0.035, 0.005, { color: 0xfff6d8 }); // 盾燈
    pb(b, 'metal'); b.box(0, 0.0, -0.08, 0.04, 0.2, 0.04, { color: 0x333333 }); // 把手
    const m = new THREE.Mesh(b.geo(), G.mat.pbr); m.castShadow = true; g.add(m);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 0.75, H / 8), M.visor); win.position.set(0, -H / 2 + 6.5 / 8 * H, 0.0); g.add(win); // 觀察窗
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), M.swatTxt); t.position.set(0, -0.12, 0.012); g.add(t);
  } else {
    const gm = new THREE.Mesh(new Batch().surf(rows, { color: 0xffffff }).geo(), M.riot); g.add(gm);
    const b = new Batch(); pb(b, 'plastic'); b.box(0, H / 2, 0, W2 * 2 + 0.02, 0.03, 0.03, { color: 0x111111 }); b.box(0, -H / 2, 0, W2 * 2 + 0.02, 0.03, 0.03, { color: 0x111111 }); for (const s of [-1, 1]) b.box(s * W2, 0, -0.06, 0.03, H, 0.03, { color: 0x111111 }); b.box(0, 0.0, -0.08, 0.04, 0.2, 0.04, { color: 0x222222 });
    const m = new THREE.Mesh(b.geo(), G.mat.pbr); g.add(m);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.33), M.riotTxt); t.position.set(0, 0.12, 0.01); g.add(t);
  }
  return g;
}

/* ---------- 依通緝星數決定配備 ---------- */
const PICK = (list) => { let r = Math.random(), a = 0; for (const [v, p] of list) { a += p; if (r < a) return v; } return list[list.length - 1][0]; };
function loadout(wanted, swat) {
  if (swat || wanted >= 4) {
    const shield = Math.random() < (wanted >= 5 ? 0.3 : 0.22);
    const weapon = shield ? 'pistol' : wanted >= 5 ? PICK([['rifle', 0.5], ['lmg', 0.15], ['ashotgun', 0.2], ['smg', 0.15]]) : PICK([['rifle', 0.45], ['smg', 0.3], ['ashotgun', 0.25]]);
    return { weapon, vest: 'swat', helmet: 'swat', shield: shield ? 'swat' : null, hp: shield ? 190 : 175, name: shield ? '特勤隊（持盾）' : '霹靂小組' };
  }
  if (wanted >= 3) {
    const shield = Math.random() < 0.15, helmet = shield || Math.random() < 0.5;
    return { weapon: shield ? 'pistol' : PICK([['smg', 0.4], ['shotgun', 0.35], ['pistol', 0.25]]), vest: 'tac', helmet: helmet ? 'riot' : null, shield: shield ? 'riot' : null, hp: 140, name: shield ? '鎮暴警察' : '員警' };
  }
  return { weapon: 'pistol', vest: null, helmet: null, shield: null, hp: 110, name: null };
}
/* ---------- 穿上裝備 ---------- */
function outfit(n, L) {
  if (!n || n.removed) return n;
  if (L.weapon && n.weapon !== L.weapon) { n.weapon = L.weapon; E.setHeld(n.h, L.weapon); }
  if (L.hp) n.hp = Math.max(n.hp, L.hp); if (L.name) n.name = L.name;
  const scene = G.scene, gear = n.gear = { L, belt: new THREE.Mesh(beltGeo(), G.mat.pbr) }; scene.add(gear.belt);
  if (L.vest) { const m = new THREE.Mesh(vestGeo(L.vest), G.mat.pbr); m.castShadow = true; const t = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), L.vest === 'swat' ? mats().backS : mats().back); t.position.set(0, 0.11, -0.191); t.rotation.y = Math.PI; m.add(t); if (L.vest === 'tac') { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), mats().chest); c.position.set(-0.085, 0.2, 0.186); m.add(c); } scene.add(m); gear.vest = m; }
  gear.patch = new THREE.Mesh(new THREE.CircleGeometry(0.042, 20), mats().patch); scene.add(gear.patch); gear.patchR = new THREE.Mesh(gear.patch.geometry, mats().patch); scene.add(gear.patchR); // 兩邊袖子的臂章（警察），蓋住原本模型袖子上的外國國旗
  if (L.helmet) { const m = new THREE.Mesh(helmetGeo(L.helmet), G.mat.pbr); m.castShadow = true; if (L.helmet === 'riot') { const v = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 10, -1.2, 2.4, 1.3, 0.9), mats().visor); v.position.set(0, 0.08, 0.02); m.add(v); } scene.add(m); gear.helmet = m; }
  if (L.shield) { gear.shield = shieldGroup(L.shield); scene.add(gear.shield); }
  for (const k of ['belt', 'vest', 'helmet', 'shield', 'patch', 'patchR']) if (gear[k]) gear[k].visible = false;
  PO.list.push(n); return n;
}
PO.outfit = outfit; PO.loadout = loadout;
const baseSpawnCop = E.spawnCop;
E.spawnCop = function (x, z, swat) { const n = baseSpawnCop.apply(this, arguments); return outfit(n, loadout(P().wanted, swat)); };
if (E.spawnPatrolCop) { const baseP = E.spawnPatrolCop; E.spawnPatrolCop = function () { const n = baseP.apply(this, arguments); return outfit(n, loadout(0, false)); }; }

/* ---------- 子彈：背心擋一部分、盾牌從正面擋 ---------- */
const baseHurt = E.hurtNPC;
E.hurtNPC = function (n, dmg, by, kind, dx, dz) {
  const gear = n && n.gear;
  if (gear && kind === 'gun' && n.hp > 0) {
    if (gear.shield && dx !== undefined) { const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw); if (-(dx * fx + dz * fz) > 0.45) { dmg *= 0.08; FX.part(n.x + fx * 0.5, n.y + 1.0, n.z + fz * 0.5, 'spark', 4, 3); Sfx.tone(1700, 0.05, 0.12, 'triangle'); } } // 子彈打在盾上
    if (gear.vest) dmg *= gear.L.vest === 'swat' ? 0.55 : 0.7;
  }
  return baseHurt.call(this, n, dmg, by, kind, dx, dz);
};
/* 員警開槍：每把槍射速、傷害不同（entities.js 的 npcShoot 會查這張表） */
E.NPCGUN = {
  pistol: { cd: [0.7, 1.4], dmg: 9 }, revolver: { cd: [1.0, 1.6], dmg: 14 },
  smg: { cd: [0.12, 0.3], dmg: 6 }, micro: { cd: [0.08, 0.22], dmg: 5 }, pdw: { cd: [0.12, 0.28], dmg: 7 },
  shotgun: { cd: [1.1, 1.8], dmg: 8, near: 12, dmgN: 20 }, ashotgun: { cd: [0.45, 0.9], dmg: 7, near: 13, dmgN: 17 },
  rifle: { cd: [0.14, 0.32], dmg: 9, acc: 0.12 }, lmg: { cd: [0.07, 0.18], dmg: 7, acc: 0.05 }, sniper: { cd: [1.6, 2.4], dmg: 30, acc: 0.25 },
};

/* ---------- 每格：裝備跟著骨頭 ---------- */
const REF = {};
function pelvisRef(av) { // 骨盆骨頭在綁定姿勢時的方向（people.js 只算了常用的骨頭）
  if (REF[av.name]) return REF[av.name];
  const b = av.fbx.getObjectByName('Bip01_Pelvis'); av.fbx.updateMatrixWorld(true);
  const q = new Q4().setFromAxisAngle(new V3(0, 1, 0), av.flip ? Math.PI : 0).multiply(b.getWorldQuaternion(new Q4()));
  return (REF[av.name] = q);
}
function follow(m, bone, ref, off) { bone.updateWorldMatrix(true, false); bone.getWorldPosition(m.position); bone.getWorldQuaternion(m.quaternion); m.quaternion.multiply(_q.copy(ref).invert()); if (off) m.position.add(_v.set(off[0], off[1], off[2]).applyQuaternion(m.quaternion)); m.visible = true; }
function drop(n) { const g = n.gear; if (!g) return; for (const k of ['belt', 'vest', 'helmet', 'shield', 'patch', 'patchR']) if (g[k] && g[k].parent) g[k].parent.remove(g[k]); n.gear = null; }
const _a = new V3(), _b = new V3(), _s = new V3(), _o = new V3();
function armPatch(m, inst, S) { // 臂章貼在上臂外側（肩膀往手肘 27% 的地方），面朝外
  inst.bones['arm' + S].getWorldPosition(_a); inst.bones['fore' + S].getWorldPosition(_b); inst.bones.spine.getWorldPosition(_s);
  const px = _a.x + (_b.x - _a.x) * 0.27, py = _a.y + (_b.y - _a.y) * 0.27, pz = _a.z + (_b.z - _a.z) * 0.27;
  _o.set(px - _s.x, 0, pz - _s.z).normalize(); m.position.set(px + _o.x * 0.058, py, pz + _o.z * 0.058);
  m.up.copy(_a).sub(_b).normalize(); m.lookAt(m.position.x + _o.x, m.position.y, m.position.z + _o.z); m.visible = true;
}
function tick() {
  for (let i = PO.list.length - 1; i >= 0; i--) {
    const n = PO.list[i], g = n.gear; if (!g) { PO.list.splice(i, 1); continue; }
    if (n.removed) { drop(n); PO.list.splice(i, 1); continue; }
    const inst = n.h.sk, vis = !!inst && n.h.g.visible;
    if (!vis) { for (const k of ['belt', 'vest', 'helmet', 'shield', 'patch', 'patchR']) if (g[k]) g[k].visible = false; continue; }
    const av = inst.av;
    if (g.patch) armPatch(g.patch, inst, 'L'); if (g.patchR) armPatch(g.patchR, inst, 'R');
    if (g.vest) follow(g.vest, inst.bones.spine, av.ref.spine);
    if (g.helmet) follow(g.helmet, inst.bones.head, av.ref.head, [0, 0.0, 0.0]);
    const pel = inst.pel || (inst.pel = inst.inner.getObjectByName('Bip01_Pelvis')); if (pel) follow(g.belt, pel, pelvisRef(av), [0, 0.06, 0]);
    if (g.shield) { // 盾牌：舉在身體左前方（倒地時掉在旁邊）
      const s = g.shield, dead = n.hp <= 0 || n.air;
      if (dead) { if (!g.shDown) { g.shDown = true; s.position.set(n.x + Math.cos(n.yaw) * 0.7, W.groundY(n.x, n.z) + 0.04, n.z - Math.sin(n.yaw) * 0.7); s.rotation.set(-Math.PI / 2, n.yaw, 0); } }
      else { const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw), lx = Math.cos(n.yaw), lz = -Math.sin(n.yaw); s.position.set(n.x + fx * 0.42 + lx * 0.12, n.y + 1.0, n.z + fz * 0.42 + lz * 0.12); s.rotation.set(0, n.yaw, 0); }
      s.visible = true;
    }
  }
}
const baseFx = FX.update; FX.update = function (dt) { baseFx.call(this, dt); tick(); };
})();
