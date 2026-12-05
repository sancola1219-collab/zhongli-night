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
/* 大盤帽（頭骨頭座標，+y 上、+z 前）：深藍帽頂（前高後低的馬鞍形）、黑色帽圈、亮面黑帽簷、金色帽帶與兩顆鈕釦、正面金色警徽（藍色琺瑯、星、兩邊翅膀） */
function capGeo() {
  if (GEO.cap) return GEO.cap;
  const b = new Batch(), N = 36, RX = 0.117, RZ = 0.132, ZC = 0.014, CN = 0x1a2440, BK = 0x0d0f14, GD = 0xd2a23a;
  const y0 = t => 0.074 - 0.014 * (1 - Math.cos(t)) / 2, ring = (t, k, y) => [Math.sin(t) * RX * k, y, Math.cos(t) * RZ * k + ZC];
  const yr = t => y0(t) + 0.098 + 0.034 * Math.pow(Math.max(0, Math.cos(t)), 2) - 0.008 * Math.max(0, -Math.cos(t)); // 帽頂邊緣：前面翹高
  const rowsBand = [], rowsSide = [], rowsTop = [];
  for (const [k, dy] of [[1.0, 0], [1.012, 0.004], [1.012, 0.046], [1.0, 0.05]]) { const r = []; for (let i = 0; i <= N; i++) { const t = i / N * TAUp; r.push(ring(t, k, y0(t) + dy)); } rowsBand.push(r); }
  pb(b, 'cloth'); b.surf(rowsBand, { color: BK, wrap: true, flip: true });
  for (const [k, f] of [[1.0, 0], [1.08, 0.3], [1.2, 0.62], [1.29, 0.88], [1.31, 1]]) { const r = []; for (let i = 0; i <= N; i++) { const t = i / N * TAUp, ya = y0(t) + 0.05, yb = yr(t); r.push(ring(t, k, ya + (yb - ya) * f)); } rowsSide.push(r); }
  b.surf(rowsSide, { color: CN, wrap: true, flip: true });
  for (const [k, d] of [[1.31, 0], [1.2, 0.006], [0.9, 0.012], [0.5, 0.015], [0.02, 0.016]]) { const r = []; for (let i = 0; i <= N; i++) { const t = i / N * TAUp; r.push(ring(t, k, yr(t) * (k / 1.31) + (0.185) * (1 - k / 1.31) + d)); } rowsTop.push(r); }
  b.surf(rowsTop, { color: CN, wrap: true, flip: true });
  pb(b, 'cloth'); for (let i = 0; i < N; i++) { const t0 = i / N * TAUp, t1 = (i + 1) / N * TAUp; b.tube(ring(t0, 1.315, yr(t0)), ring(t1, 1.315, yr(t1)), 0.0045, 0.0045, 5, { color: 0x121a30, round: false }); } // 帽頂邊的滾邊
  // 帽簷：前面半圈往下斜、微微彎，上下兩面＋邊
  const vt = 1.2, NV = 16, vis = [], vis2 = [];
  for (const [o, dy] of [[0, 0], [1, 0]]) { const r = []; for (let i = 0; i <= NV; i++) { const t = -vt + 2 * vt * i / NV, L = 0.012 + 0.064 * Math.pow(Math.cos(t / vt * Math.PI / 2), 0.7), sx = Math.sin(t), sz = Math.cos(t), xin = sx * RX * 1.005, zin = sz * RZ * 1.005 + ZC; r.push(o ? [xin + sx * L, y0(t) - 0.036 * (L / 0.076) + 0.004, zin + sz * L] : [xin, y0(t) + 0.004, zin]); } vis.push(r); vis2.push(r.map(q => [q[0], q[1] - 0.005, q[2]])); }
  b.pbr(0.16, 0.25, 0); b.surf(vis, { color: 0x08090b }); b.surf(vis2, { color: 0x0a0b0d, flip: true });
  for (let i = 0; i < NV; i++) { const a = vis[1][i], c = vis[1][i + 1]; b.quad(a, c, [c[0], c[1] - 0.005, c[2]], [a[0], a[1] - 0.005, a[2]], [a[0] - vis[0][i][0], 0, a[2] - vis[0][i][2]], null, Batch.rgb(0x08090b)); }
  // 金色帽帶、兩邊鈕釦
  b.pbr(0.3, 0.9, 0); const NC = 14; for (let i = 0; i < NC; i++) { const t0 = -1.3 + 2.6 * i / NC, t1 = -1.3 + 2.6 * (i + 1) / NC; b.tube(ring(t0, 1.03, y0(t0) + 0.014), ring(t1, 1.03, y0(t1) + 0.014), 0.0032, 0.0032, 5, { color: GD, round: false }); }
  for (const s of [-1, 1]) { const q = ring(s * 1.33, 1.04, y0(s * 1.33) + 0.014); b.ell(q[0], q[1], q[2], 0.0075, 0.0075, 0.0075, { color: GD, w: 8, h: 5 }); }
  // 警徽：貼在帽頂正面的斜面上
  const yb = y0(0) + 0.088, zb = RZ * 1.19 + ZC + 0.002; b.setM(Batch.M(0, yb, zb, -0.62, 0, 0));
  b.pbr(0.28, 0.95, 0); b.ell(0, 0, 0, 0.024, 0.028, 0.005, { color: GD, w: 16, h: 6 }); for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.03, yb + 0.004, zb - 0.001, -0.62, 0, s * 0.35)); b.ell(0, 0, 0, 0.024, 0.009, 0.004, { color: GD, w: 10, h: 4 }); for (let k = 0; k < 3; k++) b.box(s * (0.006 + k * 0.006), -0.004, 0.003, 0.003, 0.012 - k * 0.003, 0.002, { color: 0xb8892c }); } // 兩邊翅膀（羽毛紋）
  b.setM(Batch.M(0, yb, zb, -0.62, 0, 0)); b.pbr(0.35, 0.1, 0); b.ell(0, 0.001, 0.003, 0.016, 0.019, 0.003, { color: 0x1f3d8c, w: 14, h: 5 }); b.pbr(0.25, 0.95, 0.15);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAUp; b.tube([0, 0.001, 0.0055], [Math.sin(a) * 0.011, 0.001 + Math.cos(a) * 0.011, 0.0055], 0.0035, 0.0006, 4, { color: 0xf0c75a, round: false }); } // 五角星
  b.setM(null);
  GEO.cap = b.geo().rotateX(-0.09); return GEO.cap; // 帽子微微往後戴：帽簷在眉毛上面，不會遮住眼睛
}
/* 制服胸前的配件（脊椎骨頭座標，+x 左、+z 前）：左胸金色警徽、右胸名牌、胸口密錄器（鏡頭、紅燈）、左肩無線電麥克風（捲線）、兩肩肩章（銀色橫槓、金鈕釦） */
function kitGeo() {
  if (GEO.kit) return GEO.kit;
  const b = new Batch(), ZS = KIT.z, GD = 0xd2a23a;
  b.pbr(0.28, 0.95, 0); b.ell(0.085, 0.17, ZS, 0.021, 0.026, 0.005, { color: GD, w: 14, h: 6 }); b.pbr(0.35, 0.1, 0); b.ell(0.085, 0.171, ZS + 0.003, 0.014, 0.018, 0.003, { color: 0x1f3d8c, w: 12, h: 5 }); b.pbr(0.25, 0.95, 0.15); b.ell(0.085, 0.172, ZS + 0.0055, 0.006, 0.006, 0.002, { color: 0xf0c75a, w: 8, h: 4 }); // 警徽
  b.pbr(0.4, 0.2, 0); b.box(-0.085, 0.185, ZS + 0.001, 0.072, 0.019, 0.004, { color: 0x0e1420 }); b.pbr(0.3, 0.8, 0); b.box(-0.085, 0.185, ZS + 0.0032, 0.05, 0.004, 0.001, { color: 0xd8dde2 }); b.box(-0.085, 0.1765, ZS + 0.0032, 0.074, 0.0016, 0.0012, { color: 0xc9a227 }); // 名牌
  pb(b, 'plastic'); b.box(0, 0.115, ZS + 0.016, 0.052, 0.078, 0.028, { color: 0x121314 }); b.box(0, 0.158, ZS + 0.006, 0.03, 0.012, 0.012, { color: 0x1a1a1a }); // 密錄器＋夾子
  b.pbr(0.08, 0.6, 0); b.ell(0, 0.128, ZS + 0.031, 0.011, 0.011, 0.005, { color: 0x10203a, w: 12, h: 5 }); b.pbr(0.3, 0, 1); b.ell(0.017, 0.09, ZS + 0.0305, 0.003, 0.003, 0.002, { color: 0xff2020, w: 6, h: 4 }); // 鏡頭、紅燈
  pb(b, 'plastic'); b.box(0.115, 0.255, 0.075, 0.034, 0.05, 0.022, { color: 0x111214 }); b.ell(0.115, 0.265, 0.087, 0.012, 0.014, 0.004, { color: 0x1c1c1c, w: 8, h: 4 });
  for (let i = 0; i < 16; i++) { const u0 = i / 16, u1 = (i + 1) / 16, P2 = u => [0.13 + Math.cos(u * 40) * 0.008, 0.23 - u * 0.2, 0.09 + Math.sin(u * 40) * 0.008]; b.tube(P2(u0), P2(u1), 0.0028, 0.0028, 4, { color: 0x111111, round: false }); } // 捲線
  for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.145, KIT.sy, 0.0, 0, 0, -s * 0.28)); pb(b, 'cloth'); b.box(0, 0, 0, 0.1, 0.012, 0.052, { color: 0x18213a }); b.pbr(0.3, 0.85, 0); for (let k = 0; k < 2; k++) b.box(s * (0.012 - k * 0.018), 0.0068, 0, 0.007, 0.002, 0.04, { color: 0xd4d8dc }); b.ell(-s * 0.042, 0.007, 0, 0.007, 0.004, 0.007, { color: GD, w: 8, h: 4 }); b.setM(null); } // 肩章
  GEO.kit = b.geo(); return GEO.kit;
}
const KIT = { z: 0.138, sy: 0.3 }; // 胸口表面、肩膀的高度（量過再調）
/* 反光背心（交通勤務）：螢光黃綠、兩圈銀色反光條、過肩反光條、背後「警察 POLICE」 */
function hivizGeo() {
  if (GEO.hiviz) return GEO.hiviz;
  const b = new Batch(), RX = 0.19, RZ = 0.147, ys = [-0.2, -0.12, -0.04, 0.04, 0.12, 0.2, 0.27, 0.31];
  b.pbr(0.85, 0, 0.18); shell(b, RX, RZ, ys, 0xb8f02a, true);
  b.pbr(0.35, 0.55, 0.22); for (const yc of [-0.11, 0.0]) shell(b, RX * 1.012, RZ * 1.012, [yc - 0.018, yc + 0.018], 0xdfe5ea, false);
  for (const tc of [0.42, -0.42, Math.PI + 0.42, Math.PI - 0.42]) { const rows = []; for (const dt of [-0.07, 0.07]) { const r = []; for (let j = 0; j <= 6; j++) { const y = 0.02 + j / 6 * 0.29, k = (1 - Math.max(0, y - 0.12) * 0.9) * 1.012, t = tc + dt * (1 + Math.max(0, y - 0.2) * 3); r.push([Math.sin(t) * RX * k, y, Math.cos(t) * RZ * k + 0.01]); } rows.push(r); } b.surf(rows, { color: 0xdfe5ea }); b.surf(rows, { color: 0xdfe5ea, flip: true }); }
  pb(b, 'plastic'); b.box(0.0, 0.08, RZ + 0.012, 0.014, 0.17, 0.006, { color: 0x9aa41a }); // 前面的拉鍊
  GEO.hiviz = b.geo(); return GEO.hiviz;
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
    hvBack: new THREE.MeshLambertMaterial({ map: txt([['警察', 62], ['POLICE', 44]], null, '#13204c', 256, 160), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), // 反光背心背後的字
    hvFront: new THREE.MeshLambertMaterial({ map: txt([['警察', 64]], null, '#13204c', 160, 80), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    laser: new THREE.MeshBasicMaterial({ color: 0xff2414, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), // 雷射瞄準器的光束
    dot: new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,80,60,0.95)'); g.addColorStop(0.5, 'rgba(255,30,20,0.25)'); g.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }), // 打在人身上的紅點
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
  if (swat || wanted >= 4) { // 霹靂小組：黑色制服、防彈背心、頭盔護目鏡、黑色面罩；長槍都裝雷射瞄準器
    const shield = Math.random() < (wanted >= 5 ? 0.25 : 0.2);
    const weapon = shield ? 'pistol' : wanted >= 5 ? PICK([['rifle', 0.42], ['lmg', 0.18], ['ashotgun', 0.14], ['sniper', 0.1], ['smg', 0.16]]) : PICK([['rifle', 0.5], ['smg', 0.25], ['ashotgun', 0.25]]);
    return { weapon, vest: 'swat', helmet: 'swat', shield: shield ? 'swat' : null, hp: shield ? 200 : 185, name: shield ? '特勤隊（持盾）' : weapon === 'sniper' ? '特勤狙擊手' : '霹靂小組', laser: !shield };
  }
  if (wanted >= 3) { // 戰術背心；沒戴鎮暴頭盔的戴大盤帽
    const shield = Math.random() < 0.15, helmet = shield || Math.random() < 0.5, weapon = shield ? 'pistol' : PICK([['smg', 0.5], ['shotgun', 0.3], ['pistol', 0.2]]);
    return { weapon, vest: 'tac', helmet: helmet ? 'riot' : null, cap: !helmet, shield: shield ? 'riot' : null, hp: 150, name: shield ? '鎮暴警察' : '員警', laser: weapon === 'smg' && Math.random() < 0.5 };
  }
  if (wanted >= 2) { const smg = Math.random() < 0.35; return { weapon: smg ? 'smg' : 'pistol', vest: null, helmet: null, shield: null, cap: true, kit: true, hp: 125, name: smg ? '員警（衝鋒槍）' : null }; } // 兩顆星：三分之一換衝鋒槍
  return { weapon: 'pistol', vest: null, helmet: null, shield: null, cap: true, kit: true, hiviz: Math.random() < 0.3, hp: 115, name: null }; // 巡邏員警：大盤帽、警徽、密錄器、肩章，三成穿反光背心
}
/* ---------- 台灣新式深藍制服、每個人不同的臉：用 looks.js 路人的換色模型（同一組「身體｜臉｜髮型」共用網格和貼圖，每個人只是自己的一組顏色） ---------- */
const PFACE = [['Male_Adult_09', 'Male_Adult_01'], ['Male_Adult_01', 'Male_Adult_01'], ['Business_Male_01', 'Business_Male_01'], ['Male_Adult_06', 'Male_Adult_12'], ['Male_Adult_12', 'Male_Adult_12'], ['Male_Adult_09', 'Business_Male_01']];
const NSK = [0xd2a084, 0xc79474, 0xb88160];
const lite = () => !!(G.looks && G.looks.npc && G.looks.npc.lite); // 手機：只用兩張臉、自己的頭髮
function uniformSpec(L, k) {
  const f = PFACE[k === undefined ? Math.floor(Math.random() * (lite() ? 2 : PFACE.length)) : k], swat = L.vest === 'swat';
  return { body: 'Police_Male_01', face: f[0], cut: lite() ? f[0] : f[1], hair: U.pick([0x141414, 0x1c1714, 0x221a14]), skin: U.pick(NSK), shirt: swat ? 0x1b1d21 : 0x1f2b47, pants: swat ? 0x18191c : 0x161d30, g: 'm', shoe: 0x0c0c0e,
    hat: null, hatC: null, pom: false, glass: !swat && !L.helmet && !L.hiviz && Math.random() < 0.18 ? 'sun' : null, mask: swat, maskC: 0x121314 };
}
PO.uniformSpec = uniformSpec;
/* 讓這個人換上組好的模型（還沒組好就排隊，先維持原本的真人模型） */
function wearLK(n) {
  const LK = G.looks, PP = G.people; if (!LK || !LK.npcPick || !PP || !n.h.lkSpec) return false;
  const nm = LK.npcPick(n.h, null); if (!nm) return false;
  if (n.h.avFix !== nm) { n.h.avFix = nm; PP.release(n.h); n.h.av = null; }
  return true;
}
PO.wearLK = wearLK;
/* 幾組臉先在背景組好（每秒問一次，也讓這幾組不會被當成沒人用的丟掉） */
const warmH = [];
function warm() {
  const LK = G.looks; if (!LK || !LK.npcPick || !G.people || !G.people.ready) return;
  if (!warmH.length) { if (!lite() && LK.npc) LK.npc.max += 6; for (let k = 0; k < (lite() ? 2 : PFACE.length); k++) warmH.push({ lkSpec: uniformSpec({}, k), seed: k, look: {} }); }
  for (const h of warmH) LK.npcPick(h, null);
}
/* ---------- 穿上裝備 ---------- */
function outfit(n, L) {
  if (!n || n.removed) return n;
  if (L.weapon && n.weapon !== L.weapon) { n.weapon = L.weapon; E.setHeld(n.h, L.weapon); }
  if (L.hp) n.hp = Math.max(n.hp, L.hp); if (L.name) n.name = L.name;
  const scene = G.scene, gear = n.gear = { L, belt: new THREE.Mesh(beltGeo(), G.mat.pbr) }; scene.add(gear.belt);
  if (L.vest) { const m = new THREE.Mesh(vestGeo(L.vest), G.mat.pbr); m.castShadow = true; const t = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), L.vest === 'swat' ? mats().backS : mats().back); t.position.set(0, 0.11, -0.191); t.rotation.y = Math.PI; m.add(t); if (L.vest === 'tac') { const c = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), mats().chest); c.position.set(-0.085, 0.2, 0.186); m.add(c); } scene.add(m); gear.vest = m; }
  gear.patch = new THREE.Mesh(new THREE.CircleGeometry(0.047, 24), mats().patch); scene.add(gear.patch); gear.patchR = new THREE.Mesh(gear.patch.geometry, mats().patch); scene.add(gear.patchR); // 兩邊袖子的臂章（警察），蓋住原本模型袖子上的外國國旗
  if (L.helmet) { const m = new THREE.Mesh(helmetGeo(L.helmet), G.mat.pbr); m.castShadow = true; if (L.helmet === 'riot') { const v = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 10, -1.2, 2.4, 1.3, 0.9), mats().visor); v.position.set(0, 0.08, 0.02); m.add(v); } scene.add(m); gear.helmet = m; }
  if (L.shield) { gear.shield = shieldGroup(L.shield); scene.add(gear.shield); }
  if (L.cap && !L.helmet) { const m = new THREE.Mesh(capGeo(), G.mat.pbr); m.castShadow = true; scene.add(m); gear.cap = m; } // 大盤帽
  if (L.kit && !L.vest) { const m = new THREE.Mesh(kitGeo(), G.mat.pbr); scene.add(m); gear.kit = m; } // 警徽、名牌、密錄器、麥克風、肩章
  if (L.hiviz && !L.vest) { const m = new THREE.Mesh(hivizGeo(), G.mat.pbr); m.castShadow = true; const t = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.155), mats().hvBack); t.position.set(0, 0.13, -0.164); t.rotation.y = Math.PI; m.add(t); const f = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.037), mats().hvFront); f.position.set(-0.085, 0.165, 0.158); f.rotation.x = -0.12; m.add(f); scene.add(m); gear.hiviz = m; } // 反光背心
  if (L.laser) { const m = new THREE.Mesh(LASER_GEO || (LASER_GEO = new THREE.BoxGeometry(0.006, 0.006, 1).translate(0, 0, 0.5)), mats().laser); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); gear.laser = m; const d = new THREE.Sprite(mats().dot); d.scale.set(0.09, 0.09, 1); d.renderOrder = 5; scene.add(d); gear.dot = d; }
  for (const k of GK) if (gear[k]) gear[k].visible = false;
  n.h.lkSpec = uniformSpec(L); n.lkWant = true; wearLK(n); // 深藍制服（霹靂小組黑色）、每個人不同的臉
  PO.list.push(n); return n;
}
const GK = ['belt', 'vest', 'helmet', 'shield', 'patch', 'patchR', 'cap', 'kit', 'hiviz', 'laser', 'dot']; let LASER_GEO = null;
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
/* 火力升級：手槍射得快一點、會連開兩槍（dbl）；衝鋒槍、步槍、機槍點放（burst 發一串、pause 停一下）；rng 開火距離（步槍、狙擊槍在遠處就開槍） */
E.NPCGUN = {
  pistol: { cd: [0.55, 1.1], dmg: 11, dbl: 0.35 }, revolver: { cd: [0.9, 1.5], dmg: 15 }, hpistol: { cd: [0.7, 1.3], dmg: 18 }, mpistol: { cd: [0.08, 0.2], dmg: 5, burst: 6, pause: [0.5, 1.1] },
  smg: { cd: [0.09, 0.14], dmg: 7, burst: 6, pause: [0.45, 0.95], rng: 40 }, micro: { cd: [0.07, 0.12], dmg: 5, burst: 7, pause: [0.5, 1.0] }, pdw: { cd: [0.09, 0.13], dmg: 8, burst: 6, pause: [0.45, 0.9], rng: 42 },
  shotgun: { cd: [1.0, 1.6], dmg: 9, near: 12, dmgN: 22 }, ashotgun: { cd: [0.4, 0.8], dmg: 8, near: 13, dmgN: 18 }, dbarrel: { cd: [0.35, 1.6], dmg: 10, near: 11, dmgN: 26 },
  rifle: { cd: [0.09, 0.12], dmg: 11, acc: 0.18, burst: 3, pause: [0.45, 0.9], rng: 58 }, lmg: { cd: [0.07, 0.1], dmg: 8, acc: 0.1, burst: 7, pause: [0.6, 1.2], rng: 55 }, sniper: { cd: [1.8, 2.6], dmg: 34, acc: 0.42, rng: 100 },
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
function drop(n) { const g = n.gear; if (!g) return; for (const k of GK) if (g[k] && g[k].parent) g[k].parent.remove(g[k]); n.gear = null; }
const _a = new V3(), _b = new V3(), _s = new V3(), _o = new V3();
function armPatch(m, inst, S) { // 臂章貼在上臂外側（肩膀往手肘 22% 的地方，蓋住原本袖子上的國旗），面朝外
  inst.bones['arm' + S].getWorldPosition(_a); inst.bones['fore' + S].getWorldPosition(_b); inst.bones.spine.getWorldPosition(_s);
  const px = _a.x + (_b.x - _a.x) * 0.22, py = _a.y + (_b.y - _a.y) * 0.22, pz = _a.z + (_b.z - _a.z) * 0.22;
  _o.set(px - _s.x, 0, pz - _s.z).normalize(); m.position.set(px + _o.x * 0.058, py, pz + _o.z * 0.058);
  m.up.copy(_a).sub(_b).normalize(); m.lookAt(m.position.x + _o.x, m.position.y, m.position.z + _o.z); m.visible = true;
}
let warmAt = 0; const CAPO = [0, 0.016, -0.006]; // 大盤帽在頭骨頭上的位移（量過再調）
/* 雷射瞄準器：開火狀態、看得到人的時候，從槍口拉一條紅色光束到瞄準點（身上一個紅點），微微晃動 */
const _m = new V3(), _t = new V3();
function laser(n, g, inst) {
  const p = P(), on = n.hp > 0 && !n.air && n.state === 'fight' && n.sees && !p.dead && n.weapon && !WEAPONS[n.weapon].melee && U.dist(n.x, n.z, p.x, p.z) < 90;
  if (!on) { g.laser.visible = g.dot.visible = false; return; }
  const hand = inst.bones.handR; if (hand) { hand.updateWorldMatrix(true, false); hand.getWorldPosition(_m); } else _m.set(n.x, n.y + 1.35, n.z);
  const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw), long = WEAPONS[n.weapon].long; _m.x += fx * (long ? 0.55 : 0.22); _m.z += fz * (long ? 0.55 : 0.22); _m.y += long ? 0.06 : 0.03;
  const sw = 0.12 + Math.min(0.5, U.dist(n.x, n.z, p.x, p.z) / 120); _t.set(p.x + Math.sin(G.t * 1.7 + n.h.seed) * sw * 0.5, (p.veh ? p.veh.y + 1.0 : p.y + 1.2) + Math.sin(G.t * 2.3 + n.h.seed * 2) * sw * 0.4, p.z + Math.cos(G.t * 1.3 + n.h.seed) * sw * 0.5);
  const L = _m.distanceTo(_t); g.laser.position.copy(_m); g.laser.lookAt(_t); g.laser.scale.set(1, 1, L); g.laser.visible = true;
  g.dot.position.copy(_t).addScaledVector(_t.sub(_m).normalize(), -0.25); g.dot.visible = true;
}
function tick() {
  if (!(G.t < warmAt)) { warmAt = G.t + 1; warm(); }
  for (let i = PO.list.length - 1; i >= 0; i--) {
    const n = PO.list[i], g = n.gear; if (!g) { PO.list.splice(i, 1); continue; }
    if (n.removed) { drop(n); PO.list.splice(i, 1); continue; }
    const inst = n.h.sk, vis = !!inst && n.h.g.visible;
    if (n.lkWant && n.h.g.visible && !(n.lkT > G.t)) { n.lkT = G.t + 0.6; if (wearLK(n) && n.h.sk && n.h.sk.av.name === n.h.avFix) n.lkWant = false; } // 換上深藍制服、自己的臉
    else if (!n.lkWant && n.h.avFix && G.people && !G.people.avs[n.h.avFix]) n.lkWant = true; // 組好的模型被丟掉了：重新排隊
    if (!vis) { for (const k of GK) if (g[k]) g[k].visible = false; continue; }
    const av = inst.av;
    if (g.patch) armPatch(g.patch, inst, 'L'); if (g.patchR) armPatch(g.patchR, inst, 'R');
    if (g.vest) follow(g.vest, inst.bones.spine, av.ref.spine);
    if (g.helmet) follow(g.helmet, inst.bones.head, av.ref.head, [0, 0.0, 0.0]);
    if (g.cap) follow(g.cap, inst.bones.head, av.ref.head, CAPO);
    if (g.kit) follow(g.kit, inst.bones.spine, av.ref.spine);
    if (g.hiviz) follow(g.hiviz, inst.bones.spine, av.ref.spine);
    if (g.laser) laser(n, g, inst);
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
