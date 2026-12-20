'use strict';
/* 戰車：停在陸軍專科學校營區的「戰車停放區」（沙包牆、紐澤西護欄、告示牌、照明燈），按 F 上車。
   模型：車身（傾斜首上裝甲、側裙板、引擎格柵、工具、車燈）、砲塔（楔形正面、砲盾、主砲＋排煙器、同軸機槍、車長塔、機槍架、煙幕彈發射器、天線、後置籃架），
   每邊 7 個雙輪負重輪、主動輪（齒）、誘導輪、托帶輪，履帶是一片一片的履帶板，開動時真的繞著輪子跑（左右可以不同速度）；綠色系三色迷彩。
   操作：W/S 前進後退（很重、慢慢加速）、A/D 原地轉向；砲塔跟著鏡頭方向轉，左鍵開砲（砲彈會飛、爆炸、範圍傷害），右鍵同軸機槍。
   撞到車子：開過去會把車壓扁，大車會被推開；撞人會撞飛；開走戰車、開砲、壓車都會被通緝。原創外形，沒有真實車型的標誌。 */
(function () {
const W = G.world, E = G.ent, MD = G.models, FX = G.fx, A = G.arms; if (!W || !W.ready || !E || !A) return;
const TK = G.tank = { list: [], spot: null, built: false };
const PL = () => G.player;
const V3 = THREE.Vector3, H2 = Math.PI / 2, rgb = Batch.rgb;
const PAINT = 0x56653f, PAINTD = 0x3f4c2f, STEEL = 0x55585c, DARK = 0x1c1d1f, RUBBER = 0x1a1a1b, GLASS = 0x1a2a36;
const RW = [-2.55, -1.75, -0.95, -0.15, 0.65, 1.45, 2.25], RWY = 0.43, RWR = 0.36, SPR = { z: -3.2, y: 0.74, r: 0.34 }, IDL = { z: 3.02, y: 0.68, r: 0.31 }, RR = [-1.75, -0.2, 1.35], RRY = 1.08, RRR = 0.11;
const TX = 1.36, TW = 0.62, TT = 0.07; // 履帶中心 x、寬、厚
const TUR = { y: 1.74, z: 0.25 }, TRN = { y: 0.42, z: 1.42 }, GUNL = 5.05; // 砲塔轉盤、砲耳（砲塔座標）、砲管長

/* ---------- 幾何小工具 ---------- */
const P = (b, k) => { const t = { paint: [0.66, 0.12, 0], steel: [0.42, 0.78, 0], rubber: [0.95, 0, 0], glass: [0.08, 0.9, 0], dark: [0.7, 0.2, 0], light: [0.25, 0, 0.6] }[k]; b.pbr(t[0], t[1], t[2]); return b; };
function slab(b, pts, x0, x1, col) { // 側面輪廓 (z,y) 從 x0 擠出到 x1
  const c = rgb(col), n = pts.length, tri = THREE.ShapeUtils.triangulateShape(pts.map(q => new THREE.Vector2(q[0], q[1])), []);
  for (const [i, j, k] of tri) for (const [x, s] of [[x0, -1], [x1, 1]]) b.fan3([x, pts[i][1], pts[i][0]], [x, pts[j][1], pts[j][0]], [x, pts[k][1], pts[k][0]], [s, 0, 0], c);
  let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], d = pts[(i + 1) % n]; area += a[0] * d[1] - d[0] * a[1]; }
  for (let i = 0; i < n; i++) {
    const a = pts[i], d = pts[(i + 1) % n], ez = d[0] - a[0], ey = d[1] - a[1], l = Math.hypot(ez, ey) || 1, s = area > 0 ? 1 : -1, nz = ey / l * s, ny = -ez / l * s, nn = [0, ny, nz];
    b.fan3([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, d[1], d[0]], nn, c); b.fan3([x0, a[1], a[0]], [x1, d[1], d[0]], [x0, d[1], d[0]], nn, c);
  }
}
function loftY(b, bot, top, y0, y1, col) { // 平面圖的多邊形 (x,z)：底面在 y0、頂面在 y1（點數相同、一一對應）
  const c = rgb(col), n = bot.length; let cx = 0, cz = 0; for (const q of bot) { cx += q[0] / n; cz += q[1] / n; }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = [bot[i][0], y0, bot[i][1]], d = [bot[j][0], y0, bot[j][1]], e = [top[j][0], y1, top[j][1]], f = [top[i][0], y1, top[i][1]];
    const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], v = [f[0] - a[0], f[1] - a[1], f[2] - a[2]]; let nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...nn) || 1; nn = nn.map(q => q / l); const mx = (a[0] + d[0]) / 2 - cx, mz = (a[2] + d[2]) / 2 - cz; if (nn[0] * mx + nn[2] * mz < 0) nn = nn.map(q => -q);
    b.fan3(a, d, e, nn, c); b.fan3(a, e, f, nn, c);
  }
  for (const [pts, y, s] of [[top, y1, 1], [bot, y0, -1]]) { const tri = THREE.ShapeUtils.triangulateShape(pts.map(q => new THREE.Vector2(q[0], q[1])), []); for (const [i, j, k] of tri) b.fan3([pts[i][0], y, pts[i][1]], [pts[j][0], y, pts[j][1]], [pts[k][0], y, pts[k][1]], [0, s, 0], c); }
}
const M4 = (x, y, z, rx, ry, rz) => Batch.M(x, y, z, rx, ry, rz);
function cylX(b, x, y, z, r, len, seg, col) { b.setM(M4(x, y, z, 0, 0, H2)); b.cyl(0, 0, 0, r, r, len, seg, { color: col }); b.setM(null); } // 沿 x 的圓柱
function cylZ(b, x, y, z, r0, r1, len, seg, col, caps) { b.setM(M4(x, y, z, H2, 0, 0)); b.cyl(0, 0, 0, r0, r1, len, seg, { color: col, caps }); b.setM(null); } // 沿 z（r0 在 -z、r1 在 +z）
/* 迷彩：把車身的底漆換成三色斑塊（依位置的平滑雜訊） */
function camo(b, seed) {
  const base = rgb(PAINT), C = [rgb(0x3a4a2c), rgb(0x6b5d3e), rgb(0x2c3324)], p = b.p, c = b.c;
  for (let i = 0; i < c.length; i += 3) {
    if (c[i] !== base[0] || c[i + 1] !== base[1] || c[i + 2] !== base[2]) continue;
    const x = p[i] + seed, y = p[i + 1], z = p[i + 2] * 0.9 + seed * 0.5;
    const n = Math.sin(x * 1.1 + Math.sin(z * 0.7) * 1.6) + Math.sin(z * 0.83 + y * 1.4 + 1.3) + Math.sin((x + z) * 0.47 + 2.1) * 0.8;
    const k = n > 1.15 ? 0 : n < -1.35 ? 1 : n < -0.55 && n > -0.85 ? 2 : -1; if (k < 0) continue; c[i] = C[k][0]; c[i + 1] = C[k][1]; c[i + 2] = C[k][2];
  }
}

/* ---------- 車身 ---------- */
function buildHull(b, wreck) {
  const pc = wreck ? 0x2a2a28 : PAINT, pd = wreck ? 0x1e1e1c : PAINTD, st = wreck ? 0x222222 : STEEL;
  P(b, 'paint');
  slab(b, [[-3.55, 0.56], [3.3, 0.56], [3.78, 1.06], [3.8, 1.2], [3.06, 1.72], [-3.48, 1.72], [-3.66, 1.52], [-3.66, 0.72]], -1.05, 1.05, pc); // 下車身＋首上裝甲
  for (const s of [-1, 1]) slab(b, [[-3.6, 1.36], [3.18, 1.36], [3.62, 1.24], [3.7, 1.3], [3.05, 1.73], [-3.5, 1.73], [-3.66, 1.54]], s > 0 ? 1.05 : -1.74, s > 0 ? 1.74 : -1.05, pc); // 履帶上方的擋泥板／側艙
  // 側裙板：一塊一塊，有接縫、螺栓；最前面一塊往前斜
  for (const s of [-1, 1]) {
    const x = s * 1.77;
    for (let i = 0; i < 6; i++) { const z0 = -3.25 + i * 1.05, z1 = z0 + 1.03; slab(b, [[z0, 0.72], [z1, 0.72], [z1, 1.42], [z0, 1.42]], x - 0.03, x + 0.03, pc); for (const yy of [0.82, 1.32]) for (const zz of [z0 + 0.12, z1 - 0.12]) { P(b, 'steel'); b.cyl(x + s * 0.035, yy, zz, 0.022, 0.022, 0.01, 6, { color: st }); P(b, 'paint'); } }
    slab(b, [[3.05, 0.8], [3.55, 1.0], [3.62, 1.3], [3.05, 1.42]], x - 0.03, x + 0.03, pc);
    P(b, 'dark'); b.box(x + s * 0.034, 0.74, 0, 0.012, 0.04, 6.3, { color: pd }); P(b, 'paint');
    P(b, 'rubber'); b.box(x, 0.62, -3.42, 0.06, 0.25, 0.5, { color: RUBBER }); P(b, 'paint'); // 後擋泥皮
  }
  // 首上：駕駛艙蓋、潛望鏡、備用履帶板、車燈（護架）、拖車鉤
  P(b, 'paint'); b.cyl(0.35, 1.76, 2.62, 0.36, 0.36, 0.07, 20, { color: pd }); b.box(0.35, 1.81, 2.62, 0.5, 0.03, 0.3, { color: pc });
  P(b, 'glass'); for (const dx of [-0.22, 0, 0.22]) b.box(0.35 + dx, 1.8, 2.98, 0.16, 0.07, 0.06, { color: GLASS }); P(b, 'paint');
  for (let i = 0; i < 6; i++) { const z = 3.18 + (i % 2) * 0.17, y = 1.45 - (i % 2) * 0.13, x = -0.95 + Math.floor(i / 2) * 0.62; b.setM(M4(x, y, z, -0.62, 0, 0)); P(b, 'steel'); b.box(0, 0, 0, 0.56, 0.05, 0.15, { color: 0x3a3b3c }); for (const xx of [-0.2, 0.2]) b.box(xx, 0.04, 0, 0.05, 0.04, 0.1, { color: 0x2a2b2c }); b.setM(null); } // 備用履帶板
  for (const s of [-1, 1]) {
    P(b, 'steel'); b.box(s * 1.45, 1.62, 3.3, 0.36, 0.2, 0.08, { color: st }); P(b, 'light'); b.box(s * 1.38, 1.62, 3.35, 0.13, 0.12, 0.04, { color: 0xfff2c8 }); b.box(s * 1.54, 1.62, 3.35, 0.09, 0.09, 0.04, { color: 0xffb030 });
    P(b, 'steel'); for (const xx of [-0.17, 0, 0.17]) b.tube([s * 1.45 + xx, 1.52, 3.36], [s * 1.45 + xx, 1.74, 3.4], 0.012, 0.012, 5, { color: st, round: false }); b.tube([s * 1.45 - 0.2, 1.74, 3.4], [s * 1.45 + 0.2, 1.74, 3.4], 0.012, 0.012, 5, { color: st, round: false }); // 燈的護架
    b.box(s * 0.75, 0.88, 3.72, 0.16, 0.16, 0.12, { color: st }); b.setM(M4(s * 0.75, 0.88, 3.82, 0, 0, H2)); b.ell(0, 0, 0, 0.06, 0.06, 0.06, { color: st, w: 8, h: 5 }); b.setM(null); // 拖車鉤
    b.box(s * 0.75, 0.62, -3.68, 0.16, 0.16, 0.12, { color: st });
  }
  // 引擎蓋：散熱格柵、檢修蓋、排氣百葉（後面）
  P(b, 'dark'); for (let i = 0; i < 9; i++) b.box(0, 1.735, -1.25 - i * 0.24, 1.9, 0.02, 0.09, { color: 0x232421 });
  P(b, 'paint'); for (const s of [-1, 1]) b.box(s * 1.25, 1.74, -2.3, 0.62, 0.03, 1.6, { color: pd });
  P(b, 'dark'); for (let i = 0; i < 6; i++) b.box(0, 0.96 + i * 0.1, -3.67, 1.6, 0.03, 0.05, { color: 0x1a1a18 }); P(b, 'light'); for (const s of [-1, 1]) b.box(s * 1.4, 1.55, -3.67, 0.14, 0.08, 0.03, { color: 0xc01810 });
  // 工具：圓鍬、十字鎬、撬棍（擋泥板上）、拖車鋼索
  P(b, 'steel'); for (const s of [-1, 1]) { const x = s * 1.5; b.tube([x, 1.76, 0.6], [x, 1.76, 2.1], 0.022, 0.022, 6, { color: 0x6a4a2a, round: false }); b.box(x, 1.76, 2.25, 0.2, 0.025, 0.28, { color: st }); b.tube([x - s * 0.18, 1.76, -0.6], [x - s * 0.18, 1.76, 0.4], 0.02, 0.02, 6, { color: 0x6a4a2a, round: false }); b.box(x - s * 0.18, 1.77, -0.6, 0.5, 0.04, 0.05, { color: st }); }
  b.tube([-1.2, 1.78, -3.0], [1.2, 1.78, -3.0], 0.03, 0.03, 6, { color: 0x3a3a3a, round: false }); b.tube([-1.2, 1.78, -3.08], [1.2, 1.78, -3.08], 0.03, 0.03, 6, { color: 0x3a3a3a, round: false });
  // 砲塔座圈
  P(b, 'paint'); b.cyl(0, TUR.y + 0.02, TUR.z, 1.32, 1.32, 0.06, 32, { color: pd });
  if (!wreck) camo(b, 1.7);
}
/* ---------- 砲塔（原點在轉盤中心） ---------- */
function buildTurret(b, wreck) {
  const pc = wreck ? 0x2a2a28 : PAINT, pd = wreck ? 0x1e1e1c : PAINTD, st = wreck ? 0x222222 : STEEL;
  P(b, 'paint');
  const bot = [[1.22, -1.62], [1.32, 0.15], [1.12, 1.18], [0.42, 1.62], [-0.42, 1.62], [-1.12, 1.18], [-1.32, 0.15], [-1.22, -1.62]];
  const top = [[1.08, -1.5], [1.17, 0.12], [0.98, 0.95], [0.36, 1.25], [-0.36, 1.25], [-0.98, 0.95], [-1.17, 0.12], [-1.08, -1.5]];
  loftY(b, bot, top, 0.06, 0.8, pc);
  loftY(b, [[1.0, -2.1], [1.12, -1.6], [-1.12, -1.6], [-1.0, -2.1]], [[0.94, -2.05], [1.05, -1.6], [-1.05, -1.6], [-0.94, -2.05]], 0.12, 0.72, pc); // 後方尾艙
  // 車長塔（左）、裝填手艙蓋（右）、潛望鏡
  b.cyl(0.55, 0.92, -0.35, 0.4, 0.37, 0.24, 24, { color: pc }); b.cyl(0.55, 1.05, -0.35, 0.37, 0.33, 0.04, 24, { color: pd });
  P(b, 'glass'); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; b.box(0.55 + Math.sin(a) * 0.38, 0.95, -0.35 + Math.cos(a) * 0.38, 0.1, 0.06, 0.04, { color: GLASS, ry: a }); } P(b, 'paint');
  b.setM(M4(0.55, 1.08, -0.7, -1.2, 0, 0)); b.cyl(0, 0.17, 0, 0.32, 0.32, 0.05, 20, { color: pd }); b.setM(null); // 打開的艙蓋（往後掀）
  b.cyl(-0.55, 0.84, -0.3, 0.34, 0.34, 0.06, 20, { color: pd });
  // 砲手瞄準鏡（右前方的箱子）
  b.box(-0.62, 0.92, 0.75, 0.42, 0.26, 0.5, { color: pc }); P(b, 'glass'); b.box(-0.62, 0.95, 1.0, 0.32, 0.16, 0.02, { color: 0x203848 }); P(b, 'paint'); b.box(-0.62, 1.07, 0.75, 0.46, 0.04, 0.55, { color: pd });
  // 機槍架＋機槍（車長塔上）
  P(b, 'steel'); b.tube([0.55, 1.08, -0.35], [0.55, 1.24, -0.15], 0.025, 0.025, 6, { color: st, round: false });
  b.box(0.55, 1.27, 0.0, 0.08, 0.1, 0.38, { color: DARK }); b.tube([0.55, 1.29, 0.18], [0.55, 1.29, 0.95], 0.016, 0.014, 8, { color: DARK, round: false }); b.box(0.55, 1.29, 0.68, 0.035, 0.035, 0.32, { color: 0x2a2a2a }); b.box(0.6, 1.2, -0.02, 0.1, 0.14, 0.18, { color: 0x4a5236 }); b.box(0.55, 1.22, -0.25, 0.06, 0.1, 0.06, { color: DARK });
  // 煙幕彈發射器（兩側各四管，朝前上外）
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { b.setM(M4(s * (1.05 - i * 0.04), 0.55 + (i % 2) * 0.12, 0.65 + Math.floor(i / 2) * 0.16, -0.75, s * 0.5, 0)); b.cyl(0, 0, 0, 0.05, 0.05, 0.24, 10, { color: pd }); P(b, 'dark'); b.disc(0, 0.121, 0, 0.042, 10, { axis: 'y', sign: 1, color: 0x141414 }); P(b, 'paint'); b.setM(null); }
  // 側面置物箱、尾艙籃架（欄杆＋網）、捲起來的偽裝網、油桶
  for (const s of [-1, 1]) { b.box(s * 1.28, 0.45, -0.75, 0.16, 0.42, 1.2, { color: pd }); P(b, 'steel'); b.box(s * 1.37, 0.5, -0.75, 0.02, 0.06, 0.12, { color: st }); P(b, 'paint'); }
  P(b, 'steel'); for (const y of [0.25, 0.75]) { b.tube([-1.05, y, -2.12], [-1.05, y, -2.65], 0.02, 0.02, 5, { color: st }); b.tube([1.05, y, -2.12], [1.05, y, -2.65], 0.02, 0.02, 5, { color: st }); b.tube([-1.05, y, -2.65], [1.05, y, -2.65], 0.02, 0.02, 5, { color: st }); }
  for (let i = 0; i < 9; i++) b.tube([-1.05 + i * 0.2625, 0.25, -2.65], [-1.05 + i * 0.2625, 0.75, -2.65], 0.008, 0.008, 4, { color: st, round: false });
  b.setM(M4(0, 0.86, -2.38, 0, 0, H2)); b.cyl(0, 0, 0, 0.2, 0.2, 1.8, 14, { color: 0x4b5233 }); for (const y of [-0.6, 0, 0.6]) b.cyl(0, y, 0, 0.205, 0.205, 0.05, 14, { color: 0x2a2a20 }); b.setM(null);
  for (const x of [-0.6, -0.2]) { b.box(x, 0.45, -2.4, 0.18, 0.4, 0.3, { color: 0x3c4a2c }); b.box(x, 0.68, -2.4, 0.05, 0.05, 0.12, { color: 0x2a2a2a }); }
  // 天線、吊環、扶手
  for (const x of [-0.85, 0.85]) { b.cyl(x, 0.86, -1.35, 0.06, 0.07, 0.12, 10, { color: DARK }); b.tube([x, 0.9, -1.35], [x, 3.4, -1.35], 0.008, 0.004, 4, { color: 0x222222, round: false }); }
  for (const p of [[1.0, -1.1], [-1.0, -1.1], [0.85, 0.9], [-0.95, 0.4]]) { b.setM(M4(p[0], 0.84, p[1], 0, 0, H2)); b.cyl(0, 0, 0, 0.05, 0.05, 0.03, 10, { color: st, caps: false }); b.setM(null); }
  for (const s of [-1, 1]) b.tube([s * 1.15, 0.7, 0.4], [s * 1.18, 0.7, -0.4], 0.016, 0.016, 5, { color: st });
  P(b, 'paint'); b.box(0, 0.32, 1.66, 0.92, 0.5, 0.12, { color: pd }); // 砲盾的座
  if (!wreck) camo(b, 4.3);
}
/* ---------- 主砲（原點在砲耳；可以俯仰） ---------- */
function buildGun(b, wreck) {
  const pc = wreck ? 0x2a2a28 : PAINT, pd = wreck ? 0x1e1e1c : PAINTD;
  P(b, 'paint'); slab(b, [[0.15, -0.22], [0.42, -0.2], [0.5, -0.1], [0.5, 0.15], [0.42, 0.24], [0.15, 0.26]], -0.42, 0.42, pc); // 砲盾
  cylZ(b, 0, 0, 0.58, 0.16, 0.16, 0.2, 18, pd);
  const seg = [[0.68, 1.6, 0.112], [1.6, 2.55, 0.106], [2.55, 3.25, 0.1]];
  for (const q of seg) { cylZ(b, 0, 0, (q[0] + q[1]) / 2, q[2], q[2] - 0.004, q[1] - q[0], 18, pc); P(b, 'dark'); cylZ(b, 0, 0, q[1], q[2] + 0.008, q[2] + 0.008, 0.04, 18, 0x2a2e22, false); P(b, 'paint'); } // 隔熱套筒，一段一段有箍
  cylZ(b, 0, 0, 3.32, 0.1, 0.16, 0.14, 18, pc); cylZ(b, 0, 0, 3.72, 0.16, 0.16, 0.66, 20, pc); cylZ(b, 0, 0, 4.12, 0.16, 0.095, 0.14, 18, pc); // 排煙器
  cylZ(b, 0, 0, 4.6, 0.092, 0.088, 0.82, 18, pc);
  P(b, 'steel'); cylZ(b, 0, 0, GUNL - 0.02, 0.1, 0.1, 0.06, 18, 0x3a3c36); b.box(0, 0.115, GUNL - 0.12, 0.08, 0.05, 0.12, { color: 0x2a2c28 }); // 砲口、砲口校正鏡
  P(b, 'dark'); b.disc(0, 0, GUNL + 0.012, 0.062, 16, { axis: 'z', sign: 1, color: 0x050505 });
  // 同軸機槍（砲的左邊）
  P(b, 'dark'); b.box(0.3, -0.02, 0.52, 0.1, 0.1, 0.12, { color: DARK }); cylZ(b, 0.3, -0.02, 0.75, 0.02, 0.018, 0.4, 8, 0x1a1a1a);
}
/* ---------- 輪子、履帶板 ---------- */
function wheelGeo(r, w, kind) {
  const b = new Batch(); b.setM(M4(0, 0, 0, 0, 0, H2));
  if (kind === 'road') { // 雙輪：兩片輪子中間留導齒的空隙，橡膠輪緣、輪轂、螺栓
    for (const s of [-1, 1]) { const y = s * 0.1; P(b, 'rubber'); b.cyl(0, y, 0, r, r, 0.12, 26, { color: RUBBER, caps: false }); P(b, 'paint'); b.cyl(0, y, 0, r - 0.05, r - 0.05, 0.13, 22, { color: PAINT }); b.disc(0, y + s * 0.066, 0, r - 0.05, 22, { axis: 'y', sign: s, color: PAINT });
      P(b, 'steel'); b.cyl(0, y + s * 0.075, 0, 0.12, 0.11, 0.03, 14, { color: STEEL }); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; b.cyl(Math.cos(a) * 0.085, y + s * 0.09, Math.sin(a) * 0.085, 0.012, 0.012, 0.02, 6, { color: 0x3a3a3a }); } P(b, 'paint'); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; b.cyl(Math.cos(a) * 0.2, y + s * 0.068, Math.sin(a) * 0.2, 0.045, 0.045, 0.01, 8, { color: PAINTD }); } } // 減重孔
    P(b, 'steel'); b.cyl(0, 0, 0, 0.07, 0.07, 0.1, 10, { color: STEEL });
  } else if (kind === 'sprocket') { // 主動輪：兩片齒盤（齒）、輪轂
    for (const s of [-1, 1]) { const y = s * 0.11; P(b, 'steel'); b.cyl(0, y, 0, r - 0.05, r - 0.05, 0.05, 24, { color: 0x3d4033 }); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; b.box(Math.cos(a) * (r - 0.02), y, Math.sin(a) * (r - 0.02), 0.09, 0.05, 0.07, { color: 0x34372c, ry: -a }); } }
    P(b, 'paint'); b.cyl(0, 0, 0, 0.17, 0.17, 0.26, 16, { color: PAINT }); P(b, 'steel'); b.cyl(0, 0.14, 0, 0.12, 0.08, 0.06, 12, { color: STEEL });
  } else if (kind === 'idler') { // 誘導輪：輪輻
    for (const s of [-1, 1]) { const y = s * 0.1; P(b, 'steel'); b.cyl(0, y, 0, r, r, 0.1, 24, { color: 0x3d4033, caps: false }); P(b, 'paint'); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; b.box(Math.cos(a) * r * 0.5, y + s * 0.04, Math.sin(a) * r * 0.5, r * 0.95, 0.03, 0.06, { color: PAINT, ry: -a }); } }
    P(b, 'steel'); b.cyl(0, 0, 0, 0.1, 0.1, 0.3, 12, { color: STEEL });
  } else { P(b, 'rubber'); b.cyl(0, 0, 0, r, r, 0.22, 14, { color: RUBBER }); P(b, 'steel'); b.cyl(0, 0.11, 0, r * 0.5, r * 0.5, 0.02, 10, { color: STEEL }); } // 托帶輪
  b.setM(null); return b.geo();
}
function linkGeo() { // 一片履帶板：沿路徑 z，+y 朝內（導齒），-y 朝外（橡膠墊、抓地齒）
  const b = new Batch();
  P(b, 'steel'); b.box(0, 0, 0, TW, 0.035, 0.15, { color: 0x3b3d38 });
  P(b, 'rubber'); for (const s of [-1, 1]) b.box(s * 0.16, -0.032, 0, 0.24, 0.03, 0.12, { color: 0x141414 }); // 橡膠墊
  P(b, 'steel'); b.box(0, -0.028, 0.055, TW - 0.04, 0.028, 0.03, { color: 0x2e302b }); // 抓地齒
  for (const s of [-1, 1]) { b.box(s * (TW / 2 - 0.02), 0.01, 0.075, 0.05, 0.05, 0.05, { color: 0x2a2c28 }); b.box(s * 0.045, 0.06, 0, 0.03, 0.09, 0.07, { color: 0x45473f }); } // 端連接器、導齒
  return b.geo();
}
/* 履帶的路徑：所有輪子外圍的凸包（側面），往外偏半個履帶厚 */
let LOOP = null;
function loop() {
  if (LOOP) return LOOP;
  const circ = RW.map(z => [z, RWY, RWR]).concat([[SPR.z, SPR.y, SPR.r], [IDL.z, IDL.y, IDL.r]], RR.map(z => [z, RRY, RRR])), pts = [];
  for (const c of circ) for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, r = c[2] + TT / 2; pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1)), cum = [0]; // 逆時針（側面 z,y）
  for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  return (LOOP = { hull, cum, len: cum[cum.length - 1] });
}
function loopAt(s) { // 路徑上 s 處的位置與切線
  const L = loop(), n = L.hull.length; s = ((s % L.len) + L.len) % L.len; let i = 0, lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L.cum[m] <= s) lo = m; else hi = m; } i = lo;
  const a = L.hull[i], b = L.hull[(i + 1) % n], sl = L.cum[i + 1] - L.cum[i] || 1, t = (s - L.cum[i]) / sl;
  return { z: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, tz: (b[0] - a[0]) / sl, ty: (b[1] - a[1]) / sl };
}

/* ---------- 模型快取、包住 models.js 的車輛函式 ---------- */
const cache = {};
const cg = (k, f) => cache[k] || (cache[k] = (() => { const b = new Batch(); f(b); return b.geo(); })());
const baseGeo = MD.vehGeo, baseGlass = MD.glassGeo, baseDrv = MD.driverGeo, baseInfo = MD.vehInfo, baseTop = MD.carTop, baseDecor = MD.bigDecor;
const INFO = { wheels: [], roof: 2.6, glass: false };
MD.vehGeo = function (type, color, o) { if (type !== 'tank') return baseGeo.apply(this, arguments); o = o || {}; return cg('hull' + (o.wreck ? 'W' : ''), b => buildHull(b, !!o.wreck)); };
MD.glassGeo = type => type === 'tank' ? cg('empty', () => {}) : baseGlass(type);
MD.driverGeo = (type, kind) => type === 'tank' ? cg('empty', () => {}) : baseDrv(type, kind);
MD.vehInfo = t => t === 'tank' ? INFO : baseInfo(t);
MD.carTop = function (type, lz) { if (type !== 'tank') return baseTop.apply(this, arguments); return Math.abs(lz) < 1.5 ? 2.55 : lz < 3.0 && lz > -3.4 ? 1.74 : 1.3; }; // 可以爬上戰車：砲塔頂、車身甲板
const basePaint = MD.bigPaint; MD.bigPaint = (type, o) => type === 'tank' ? PAINT : basePaint(type, o);
E.VSPEC.tank = { len: 7.6, wid: 3.6, max: 12.5, acc: 2.6, turn: 0.75, hp: 3000, r: 1.65, name: '戰車', big: true, mass: 40, brk: 8, cam: 13.5, camY: 3.6, turret: true, armor: 8 };
/* 生成時：砲塔、主砲、輪子、履帶、車長都是掛在車身上的子物件 */
MD.bigDecor = function (v) {
  if (v.type !== 'tank') return baseDecor ? baseDecor(v) : null;
  const g = v.g, mat = G.mat.pbr, T = { sL: 0, sR: 0, ty: 0, el: 0, cd: 0, rec: 0, mg: 0, wheels: [], links: [] };
  const tur = new THREE.Group(); tur.position.set(0, TUR.y, TUR.z); g.add(tur); T.tur = tur;
  const tm = new THREE.Mesh(cg('turret', b => buildTurret(b, false)), mat); tm.castShadow = true; tur.add(tm); T.tm = tm;
  const gun = new THREE.Group(); gun.position.set(0, TRN.y, TRN.z); tur.add(gun); T.gun = gun;
  const barrel = new THREE.Group(); gun.add(barrel); T.barrel = barrel; const gm = new THREE.Mesh(cg('gun', b => buildGun(b, false)), mat); gm.castShadow = true; barrel.add(gm); T.gm = gm;
  const cmd = new THREE.Mesh(cg('cmdr', b => commander(b)), mat); cmd.position.set(0.55, 0.95, -0.35); cmd.visible = false; tur.add(cmd); T.cmd = cmd;
  const rg = cache.road || (cache.road = wheelGeo(RWR, 0.3, 'road')), sg = cache.spr || (cache.spr = wheelGeo(SPR.r, 0.3, 'sprocket')), ig = cache.idl || (cache.idl = wheelGeo(IDL.r, 0.3, 'idler')), rrg = cache.rr || (cache.rr = wheelGeo(RRR, 0.2, 'roller')), lg = cache.link || (cache.link = linkGeo());
  for (const s of [-1, 1]) {
    for (const z of RW) { const m = new THREE.Mesh(rg, mat); m.position.set(s * TX, RWY, z); m.castShadow = true; g.add(m); T.wheels.push({ m, s, r: RWR }); }
    { const m = new THREE.Mesh(sg, mat); m.position.set(s * TX, SPR.y, SPR.z); g.add(m); T.wheels.push({ m, s, r: SPR.r }); }
    { const m = new THREE.Mesh(ig, mat); m.position.set(s * TX, IDL.y, IDL.z); g.add(m); T.wheels.push({ m, s, r: IDL.r }); }
    for (const z of RR) { const m = new THREE.Mesh(rrg, mat); m.position.set(s * TX, RRY, z); g.add(m); T.wheels.push({ m, s, r: RRR }); }
    const n = Math.floor(loop().len / 0.155), im = new THREE.InstancedMesh(lg, mat, n); im.frustumCulled = false; im.castShadow = true; g.add(im); T.links.push({ im, s, n });
  }
  v.tk = T; placeLinks(v, true); return T;
};
function commander(b) { // 從車長塔探出上半身的車長（戰車帽、耳機、護目鏡）
  P(b, 'paint'); b.ell(0, 0.18, 0, 0.21, 0.2, 0.16, { color: 0x3f4a32, w: 12, h: 8 }); b.cyl(0, 0.0, 0, 0.2, 0.21, 0.2, 12, { color: 0x3f4a32 });
  b.ell(0, 0.47, 0.02, 0.095, 0.115, 0.105, { color: 0xc99a72, w: 12, h: 9 }); P(b, 'dark'); b.ell(0, 0.53, 0.0, 0.112, 0.1, 0.118, { color: 0x2a2c24, w: 12, h: 8, t1: 1.7 });
  for (const s of [-1, 1]) b.ell(s * 0.105, 0.47, 0.0, 0.035, 0.05, 0.045, { color: 0x1a1a1a, w: 8, h: 6 }); P(b, 'glass'); b.box(0, 0.58, 0.07, 0.17, 0.05, 0.06, { color: 0x203848 }); P(b, 'dark'); b.tube([-0.1, 0.42, 0.06], [-0.03, 0.39, 0.12], 0.008, 0.008, 4, { color: 0x111111 });
}
function placeLinks(v, force) { // 履帶板沿路徑排好（s：這一邊履帶跑了多遠）
  const T = v.tk, L = loop(), M = new THREE.Matrix4(), X = new V3(1, 0, 0), Y = new V3(), Z = new V3();
  for (const l of T.links) {
    const sh = l.s > 0 ? T.sL : T.sR; if (!force && Math.abs(sh - (l.last || 0)) < 0.004) continue; l.last = sh;
    const step = L.len / l.n;
    for (let i = 0; i < l.n; i++) { const q = loopAt(i * step - sh); Z.set(0, q.ty, q.tz); Y.set(0, q.tz, -q.ty); M.makeBasis(X, Y, Z); M.setPosition(l.s * TX, q.y, q.z); l.im.setMatrixAt(i, M); } // 逆時針路徑：Y＝切線轉 90 度，指向內側（導齒朝輪子）
    l.im.instanceMatrix.needsUpdate = true;
  }
}

/* ---------- 開戰車：很重、慢慢加速，可以原地轉 ---------- */
const basePhys = E.physDrive;
E.physDrive = function (v, thr, st, hb, dt) {
  if (!v.spec.turret) return basePhys.call(this, v, thr, st, hb, dt);
  const s = v.spec;
  if (thr > 0) v.speed += (v.speed < -0.2 ? 7 : s.acc * Math.max(0, 1 - v.speed / s.max)) * dt;
  else if (thr < 0) { if (v.speed > 0.3) v.speed -= 7 * dt; else v.speed = Math.max(-5, v.speed - 2.0 * dt); }
  else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (1.4 + Math.abs(v.speed) * 0.1) * dt);
  if (hb) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 9 * dt);
  v.steer = U.lerp(v.steer, st, Math.min(1, 3.5 * dt));
  const yr = -v.steer * (0.72 - 0.3 * Math.min(1, Math.abs(v.speed) / s.max)); v.yaw += yr * dt; v.vdir = v.yaw; v.yawRate = yr; // 原地轉向：左右履帶反著轉
  const ox = v.x, oz = v.z; v.x += Math.sin(v.yaw) * v.speed * dt; v.z += Math.cos(v.yaw) * v.speed * dt;
  const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw); let hn = null;
  for (const off of [-2.6, -0.9, 0.9, 2.6]) { const q = { x: v.x + sn * off, z: v.z + cs * off }, n = W.collide(q, 1.62); if (n) { v.x = q.x - sn * off; v.z = q.z - cs * off; hn = n; } }
  if (hn) { const vn = Math.sin(v.yaw) * v.speed * hn.x + Math.cos(v.yaw) * v.speed * hn.z; if (vn < -3 && v.driver === 'player') { G.shake = Math.max(G.shake, 0.35); Sfx.crash(0.6); } if (vn < 0) v.speed *= 0.6; }
  v.y = W.groundY(v.x, v.z); v.fuel = 1; v.moved = (v.moved || 0) + Math.hypot(v.x - ox, v.z - oz);
};
/* 開車時每格（main.js updateDriving 呼叫）：砲塔跟著鏡頭的準心轉、主砲俯仰、左鍵開砲、右鍵同軸機槍 */
const _c = new V3(), _d = new V3(), _m = new V3();
TK.drive = function (v, dt, busy, prompt) {
  const T = v.tk; if (!T || v.dead) return prompt;
  if (!v.stolen) { v.stolen = true; G.crime(6, v.x, v.z, { alarm: true, kind: 'car' }); UI.sub('營區的警報響了！你開走了一台戰車。滑鼠瞄準、左鍵開砲、右鍵機槍。', 4.5); }
  if (busy) return prompt;
  // 準心那條線打到的點 → 砲塔要轉的方向、主砲要抬多高（含彈道下墜）
  const cam = G.camera; cam.getWorldDirection(_d); _c.copy(cam.position);
  const h = E.fireRay(_c.x, _c.y, _c.z, _d.x, _d.y, _d.z, 420, (G.cam.cur || 12) * 0.95, v), t = Math.min(h.t, 420), pq = G.prey && !(h.npc && h.npc.und) ? G.prey.pick(_c, _d, 260, _m.set(v.x, v.y + 2.2, v.z)) : null, tx = pq ? pq.q.x : _c.x + _d.x * t, ty = pq ? pq.q.y : _c.y + _d.y * t, tz = pq ? pq.q.z : _c.z + _d.z * t; // 準心附近有怪物：砲塔先對準牠（prey.js）
  v.g.updateMatrixWorld(true); _m.set(0, TRN.y, TRN.z).applyMatrix4(T.tur.matrixWorld);
  const hd = Math.hypot(tx - _m.x, tz - _m.z), wantY = U.angDiff(v.yaw, Math.atan2(tx - _m.x, tz - _m.z)), drop = 0.5 * 3.2 * Math.pow(hd / 170, 2);
  const wantE = U.clamp(Math.atan2(ty - _m.y + drop, hd), -0.11, 0.33);
  const dy = U.angDiff(T.ty, wantY), ms = 1.0 * dt; T.ty = U.angDiff(0, T.ty + U.clamp(dy, -ms, ms)); T.turning = Math.abs(dy) > 0.01;
  T.el += U.clamp(wantE - T.el, -0.5 * dt, 0.5 * dt);
  if (Input.mb[0] && T.cd <= 0) fireCannon(v);
  if (Input.mb[2]) { T.mg -= dt; if (T.mg <= 0) { T.mg = 0.09; fireCoax(v); } }
  T.aim = { x: tx, y: ty, z: tz };
  const rl = T.cd > 0 ? '主砲裝填中 ' + T.cd.toFixed(1) + ' 秒' : (G.touch && G.touch.on ? '「開砲」發射' : '[左鍵] 開砲');
  return rl + '　' + (G.touch && G.touch.on ? '' : '[右鍵] 機槍　') + prompt;
};
function fireCannon(v) {
  const T = v.tk; T.cd = 3.5; T.rec = 1;
  v.g.updateMatrixWorld(true); /* 快轉（沒有畫面）時位置也要是最新的 */ const mw = T.barrel.matrixWorld, mp = new V3(0, 0, GUNL + 0.1).applyMatrix4(mw), dir = new V3(0, 0, 1).transformDirection(mw);
  A.launch('cannon', mp.x, mp.y, mp.z, dir.x, dir.y, dir.z, null, 'player', { kind: 'shell', vel: 170, R: 8.5, D: 430, ignore: v, wd: { spread: 0.0012, vel: 170 } });
  // 砲口火球、砲口煙圈、車身周圍揚起的塵土
  for (let i = 0; i < 8; i++) A.puff('fire', { x: mp.x + dir.x * 0.6, y: mp.y + dir.y * 0.6, z: mp.z + dir.z * 0.6, vx: dir.x * U.rand(8, 22) + U.rand(-3, 3), vy: dir.y * 12 + U.rand(-2, 3), vz: dir.z * U.rand(8, 22) + U.rand(-3, 3), drag: 5, life: U.rand(0.12, 0.3), s0: 1.2, s1: U.rand(3, 4.5), a0: 0.9, a1: 0, c0: 0xfff0c0, c1: 0xff5a10 });
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, rx = -dir.z, rz = dir.x; A.puff('smoke', { x: mp.x + dir.x, y: mp.y, z: mp.z + dir.z, vx: dir.x * 6 + Math.cos(a) * rx * 4, vy: Math.sin(a) * 4 + 0.5, vz: dir.z * 6 + Math.cos(a) * rz * 4, drag: 2.2, life: U.rand(1.5, 2.6), s0: 0.8, s1: U.rand(3.5, 5), a0: 0.55, a1: 0, c0: 0x8a867e, c1: 0xbdb8ae }); }
  for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2; A.puff('smoke', { x: v.x + Math.cos(a) * 2.5, y: v.y + 0.4, z: v.z + Math.sin(a) * 3.5, vx: Math.cos(a) * 5, vy: 0.6, vz: Math.sin(a) * 5, drag: 2.5, life: U.rand(1.2, 2), s0: 1, s1: 3.5, a0: 0.4, a1: 0, c0: 0xe0d4bc, c1: 0xefe8da }); }
  Sfx.shot('cannon', 1); G.shake = Math.max(G.shake, 0.9); v.pitchK = 1;
  G.crime(PL().wanted === 0 ? 3 : 0.5, v.x, v.z, { loud: true, kind: 'gun' }); E.panic(v.x, v.z, 70, null, 'gun');
}
function fireCoax(v) {
  const T = v.tk; v.g.updateMatrixWorld(true); const mw = T.barrel.matrixWorld, mp = new V3(0.3, -0.02, 0.98).applyMatrix4(mw), dir = new V3(0, 0, 1).transformDirection(mw);
  const sp = 0.012, dx = dir.x + U.rand(-sp, sp), dy = dir.y + U.rand(-sp, sp) - 0.004, dz = dir.z + U.rand(-sp, sp), l = Math.hypot(dx, dy, dz);
  const h = E.fireRay(mp.x, mp.y, mp.z, dx / l, dy / l, dz / l, 220, 0, v), hx = mp.x + dx / l * h.t, hy = mp.y + dy / l * h.t, hz = mp.z + dz / l * h.t;
  FX.tracer(mp.x, mp.y, mp.z, hx, hy, hz); FX.part(mp.x, mp.y, mp.z, 'spark', 1, 1);
  if (h.npc) E.hurtNPC(h.npc, 24, 'player', 'gun', dx / l, dz / l); else if (h.veh) { E.damageVeh(h.veh, 7, true); FX.part(hx, hy, hz, 'spark', 3, 3); } else if (h.t < 220) FX.part(hx, hy, hz, 'spark', 2, 2);
  Sfx.shot('lmg', 0.8); G.crime(PL().wanted === 0 ? 1 : 0.1, v.x, v.z, { loud: true, kind: 'gun' });
}
/* 被打的時候：戰車裝甲很厚，玩家幾乎不會受傷（main.js 比這個檔案晚載入，所以第一次更新時才包） */
function wrapHurt() { const b0 = G.hurtPlayer; if (!b0 || b0.tank) return; const nf = function (d, src) { const p = PL(); if (p.veh && p.veh.spec.turret) d *= 0.08; return b0.call(this, d, src); }; Object.assign(nf, b0); nf.tank = true; G.hurtPlayer = nf; } /* 保留別的檔案包過的標記（vfx.js 也會包），才不會每格互相一直包 */
/* 引擎聲：低沉的柴油渦輪＋履帶的喀啦聲 */
const baseEngine = Sfx.engine;
Sfx.engine = function (on, ratio, scooter) {
  const v = G.player && G.player.veh;
  if (!on || !v || !v.spec.turret || !this.ctx) return baseEngine.call(this, on, ratio, scooter);
  const t = this.ctx.currentTime, sp = Math.abs(v.speed) + Math.abs(v.yawRate || 0) * 2;
  this.eg.gain.setTargetAtTime(0.12, t, 0.1); this.eo.frequency.setTargetAtTime(26 + sp * 4.5, t, 0.12); this.ef.frequency.setTargetAtTime(180 + sp * 45, t, 0.12);
  TK.clk = (TK.clk || 0) - 1 / 60 * sp; if (sp > 0.4 && TK.clk <= 0) { TK.clk = 0.55; this.noise(0.05, 0.05 + Math.min(0.08, sp * 0.008), 2400, 'bandpass'); } // 履帶板一片一片壓過去
};

/* ---------- 壓車：開過去把車壓扁（大車推開） ---------- */
function crush(v, dt) {
  if (Math.abs(v.speed) < 1.2) return;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dir = Math.sign(v.speed), hl = v.spec.len / 2, hw = v.spec.wid / 2, byP = v.driver === 'player';
  for (const c of G.vehicles) {
    if (c === v || c.crushed || c.spec.big || c.spec.turret || c.spec.boat || c.type === 'scooter' || c.tow) continue;
    const dx = c.x - v.x, dz = c.z - v.z; if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
    const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
    if (Math.abs(lx) > hw + c.spec.wid / 2 - 0.5 || lz * dir < 0 || Math.abs(lz) > hl + c.spec.len / 2 - 0.4) continue;
    c.crushed = { k: 0, x: c.x, z: c.z, yaw: c.yaw }; c.spec = Object.assign({}, c.spec, { r: 0.05, crushedSpec: true }); // 壓扁了：釘在原地，戰車從上面開過去
    if (c.ai) { c.ai = null; E.ejectDriver(c); } c.speed = 0; c.derelict = true; c.hp = Math.min(c.hp, 5);
    if (c.glass) c.glass.visible = false; Sfx.crash(Sfx.vol(c.x, c.z) * 1.2); setTimeout(() => Sfx.noise(0.5, 0.4, 900), 60); FX.part(c.x, 1, c.z, 'spark', 14, 5); FX.part(c.x, 0.5, c.z, 'smoke', 4, 1);
    v.bumpK = 1; v.speed *= 0.85; if (byP) { G.shake = Math.max(G.shake, 0.6); G.crime(3, c.x, c.z, { loud: true, kind: 'car' }); }
    TK.crushed = (TK.crushed || 0) + 1;
  }
}
function tickCrushed(dt) {
  for (const c of G.vehicles) { const k = c.crushed; if (!k) continue; c.x = k.x; c.z = k.z; c.yaw = c.vdir = k.yaw; c.speed = 0; c.g.position.x = c.x; c.g.position.z = c.z; if (k.k >= 1) continue; k.k = Math.min(1, k.k + dt * 4); c.g.scale.y = 1 - 0.58 * k.k; c.g.rotation.z = Math.sin(k.k * 3) * 0.04; }
}

/* ---------- 營區：戰車停放區的位置（陸軍專科學校裡，靠近營區道路的空地） ---------- */
function findSpot() {
  const MP = window.ZHONGLI_MAP, L = MP && MP.land && MP.land.find(l => l.t === 3 && l.n >= 0 && /陸軍/.test(W.name(l.n)));
  let c = L ? W.geo.centroid(L.p) : null; if (!c) { const a = W.anchors.ncu || { x: 1500, z: 800 }; c = [a.x + 200, a.z]; }
  const nb = W.blds.filter(b => b.bb[2] > c[0] - 450 && b.bb[0] < c[0] + 450 && b.bb[3] > c[1] - 450 && b.bb[1] < c[1] + 450); // 只看附近的房子
  const ok = (x, z, poly) => { if (poly && !W.geo.pip(poly, x, z)) return false; for (let dx = -8; dx <= 8; dx += 4) for (let dz = -8; dz <= 8; dz += 4) if (W.onRoad(x + dx, z + dz)) return false; for (const b of nb) { if (x < b.bb[0] - 12 || x > b.bb[2] + 12 || z < b.bb[1] - 12 || z > b.bb[3] + 12) continue; return false; } return true; };
  for (let r = 0; r < 400; r += 4) for (let a = 0; a < Math.PI * 2; a += 4 / Math.max(4, r)) {
    const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r; if (!ok(x, z, L && L.p)) continue;
    const ne = W.nearestEdge(x, z, 30); if (!ne) continue; const d = ne.d - W.roads[ne.e.ri].w / 2; if (d < 9 || d > 15) continue;
    const ep = W.edgePt(ne.e, ne.s, 0); return { x, z, yaw: Math.atan2(ep.x - x, ep.z - z), rx: ep.x, rz: ep.z, name: L ? W.name(L.n) : '營區' };
  }
  return null;
}
const baseSetup = W.setupAnchors;
W.setupAnchors = function () {
  baseSetup.apply(this, arguments);
  const s = TK.spot = findSpot(); if (!s) return;
  const mx = (s.x + s.rx) / 2, mz = (s.z + s.rz) / 2; // 計程車放你在停放區前面
  W.anchors.camp = { id: 'camp', x: s.x, z: s.z, cx: mx, cz: mz, cyaw: s.yaw, label: s.name + '（戰車）', name: s.name, r: 40 };
};
/* 停放區的佈置：水泥地（黃色停車線）、三面沙包牆、紐澤西護欄、告示牌、照明燈、彈藥箱 */
let padMesh = null, padTile = null, signMat = null;
function padBuild(T) {
  const s = TK.spot, b = new Batch(), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = fz, rz = -fx, at = (u, w) => [s.x + rx * u + fx * w, s.z + rz * u + fz * w]; // u：左右、w：前後（前面＝道路那邊）
  const ry = s.yaw, gy = W.groundY(s.x, s.z);
  const box = (u, w, y, sw, sh, sd, col, k) => { const p = at(u, w); P(b, k || 'paint'); b.box(p[0], gy + y, p[1], sw, sh, sd, { color: col, ry }); };
  const poly = (u0, w0, u1, w1, h) => { const a = at(u0, w0), c = at(u1, w0), d = at(u1, w1), e = at(u0, w1); W.addPoly([a[0], a[1], e[0], e[1], d[0], d[1], c[0], c[1]], h, T); };
  box(0, 0, 0.03, 9, 0.06, 12, 0x8e8b84, 'dark');                                                         // 水泥地
  for (const u of [-4.3, 4.3]) box(u, 0, 0.065, 0.14, 0.01, 11.6, 0xe8c21a, 'dark'); box(0, -5.85, 0.065, 8.6, 0.01, 0.14, 0xe8c21a, 'dark');
  for (let i = 0; i < 5; i++) box(-2.4 + i * 1.2, 4.6, 0.066, 0.5, 0.01, 0.9, 0xe8c21a, 'dark');           // 斜線警示
  // 沙包牆（一層一層、交錯排，每個沙包圓圓的）
  const bag = (u, w, y, along) => { const p = at(u, w); P(b, 'paint'); b.setM(Batch.M(p[0], gy + y, p[1], 0, ry + (along ? 0 : H2), 0)); b.ell(0, 0, 0, 0.34, 0.12, 0.2, { color: [0xa09068, 0x958660, 0xaa9a72][Math.abs(Math.round(u * 7 + w * 3)) % 3], w: 9, h: 6 }); b.setM(null); };
  for (let row = 0; row < 4; row++) { const y = 0.12 + row * 0.22, off = row % 2 ? 0.33 : 0;
    for (let w = -6.6 + off; w <= 5.4; w += 0.66) { bag(-5.2, w, y, false); bag(5.2, w, y, false); }
    for (let u = -5.2 + off; u <= 5.2; u += 0.66) bag(u, -6.7, y, true); }
  poly(-5.45, -6.95, -4.95, 5.6, 1.0); poly(4.95, -6.95, 5.45, 5.6, 1.0); poly(-5.45, -6.95, 5.45, -6.45, 1.0);
  // 紐澤西護欄（入口兩側）
  for (const u of [-6.6, 6.6]) { const p = at(u, 6.4); P(b, 'dark'); b.setM(Batch.M(p[0], gy, p[1], 0, ry, 0)); b.box(0, 0.12, 0, 0.62, 0.24, 2.0, { color: 0xc8c6c0 }); b.box(0, 0.5, 0, 0.36, 0.55, 2.0, { color: 0xd2d0ca }); b.box(0, 0.8, 0, 0.22, 0.08, 2.0, { color: 0xd8d6d0 }); for (const w of [-0.6, 0, 0.6]) b.box(0, 0.5, w, 0.38, 0.12, 0.25, { color: 0xc0392b }); b.setM(null); poly(u - 0.32, 5.4, u + 0.32, 7.4, 0.9); }
  // 照明燈柱（後角）、彈藥箱堆、告示牌
  { const p = at(-4.6, -6.0); P(b, 'steel'); b.cyl(p[0], gy + 3, p[1], 0.07, 0.09, 6, 8, { color: 0x5a5d62 }); b.setM(Batch.M(p[0], gy + 6, p[1], 0, ry, 0)); b.box(0, 0, 0.0, 1.2, 0.1, 0.12, { color: 0x3a3c40 }); P(b, 'light'); for (const x of [-0.4, 0, 0.4]) b.box(x, -0.05, 0.12, 0.3, 0.22, 0.08, { color: 0xfff6d8 }); b.setM(null); W.addCollider(p[0] - 0.15, p[1] - 0.15, p[0] + 0.15, p[1] + 0.15, 6, true, T); }
  for (let i = 0; i < 5; i++) { const u = 3.4 - (i % 2) * 0.6, w = -5.4 + Math.floor(i / 2) * 0.0, y = 0.2 + Math.floor(i / 2) * 0.32; box(u, w + (i === 4 ? 0.4 : 0), y + (i === 4 ? 0 : 0), 0.55, 0.3, 0.4, 0x3c4a2c); box(u, w, y + 0.16, 0.57, 0.04, 0.12, 0x2a2a20); }
  poly(2.8, -5.8, 3.9, -5.0, 1.0);
  const sp = at(8.4, 6.6); P(b, 'steel'); for (const d of [-0.55, 0.55]) b.cyl(sp[0] + rx * d, gy + 0.9, sp[1] + rz * d, 0.04, 0.04, 1.8, 6, { color: 0x6a6d72 });
  const m = new THREE.Mesh(b.geo(), G.mat.pbr); m.receiveShadow = true; m.castShadow = true;
  // 告示牌（字用 canvas 畫）
  if (!signMat) { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#f4f1e6'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#b3241e'; x.lineWidth = 14; x.strokeRect(10, 10, 492, 236);
    x.fillStyle = '#b3241e'; x.font = 'bold 74px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; x.textAlign = 'center'; x.fillText('戰車停放區', 256, 110); x.fillStyle = '#222'; x.font = 'bold 40px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; x.fillText('軍事重地　閒人勿近', 256, 190);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; signMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }); }
  const sg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.04), signMat); sg.position.set(sp[0], gy + 1.55, sp[1]); sg.rotation.y = ry; m.add(sg); m.userData.sign = sg;
  W.addCollider(sp[0] - 0.7, sp[1] - 0.7, sp[0] + 0.7, sp[1] + 0.7, 1.9, true, T);
  G.scene.add(m); padMesh = m; padTile = T;
}
W.onTile.push(T => { const s = TK.spot; if (!s || padMesh) return; if (Math.floor(s.x / W.TILE) === T.tx && Math.floor(s.z / W.TILE) === T.tz) padBuild(T); });
W.onUntile.push(T => { if (T !== padTile || !padMesh) return; G.scene.remove(padMesh); padMesh.geometry.dispose(); padMesh = null; padTile = null; });

/* ---------- 每格：生成、動畫（履帶、輪子、砲塔、後座、壓車） ---------- */
let respawnT = 0;
TK.spawn = function (x, z, yaw) { const s = TK.spot; const v = E.spawnVehicle('tank', x === undefined ? s.x : x, z === undefined ? s.z : z, yaw === undefined ? s.yaw : yaw, { fuel: 1, color: PAINT }); v.keep = true; TK.list.push(v); return v; };
function tick(dt) {
  const p = PL(), s = TK.spot; wrapHurt();
  TK.list = TK.list.filter(v => !v.removed);
  if (s && G.started) { // 營區裡隨時有一台（被炸掉、開遠了，玩家不在附近時補一台新的）
    const home = TK.list.find(v => !v.dead && U.dist(v.x, v.z, s.x, s.z) < 6);
    if (!home && U.dist(p.x, p.z, s.x, s.z) < 300 && TK.list.filter(v => !v.dead && !v.mine && !v.copUnit).length < 2) { respawnT -= dt; const away = TK.list.every(v => v === p.veh || U.dist(v.x, v.z, s.x, s.z) > 30); if (respawnT <= 0 && away && U.dist(p.x, p.z, s.x, s.z) > (TK.list.length ? 120 : 0)) { TK.spawn(); respawnT = 5; } }
    for (const v of TK.list) if (v.dead && v !== p.veh && v.wreckT > 90 && U.dist(v.x, v.z, p.x, p.z) > 200) E.removeVeh(v);
  }
  for (const v of TK.list) {
    const T = v.tk; if (!T) continue;
    if (v.dead && !T.wreck) { T.wreck = true; T.tm.geometry = cg('turretW', b => buildTurret(b, true)); T.gm.geometry = cg('gunW', b => buildGun(b, true)); T.cmd.visible = false; T.el = -0.08; } // 被炸毀：整台燒黑
    const yr = v.yawRate || 0, dl = (v.speed - yr * TX) * dt, dr = (v.speed + yr * TX) * dt; if (v.driver !== 'player') v.yawRate = 0;
    T.sL += dl; T.sR += dr;
    for (const w of T.wheels) w.m.rotation.x += (w.s > 0 ? dl : dr) / w.r;
    const near = U.dist(v.x, v.z, G.camera.position.x, G.camera.position.z) < 140; if (near && v.g.visible) placeLinks(v, false);
    T.cd = Math.max(0, T.cd - dt); T.rec = Math.max(0, T.rec - dt * 2.2);
    T.tur.rotation.y = T.ty; T.gun.rotation.x = -T.el; T.barrel.position.z = -Math.sin(Math.min(1, T.rec) * Math.PI * 0.5) * 0.42 * (T.rec > 0.6 ? 1 : T.rec / 0.6); // 開砲後座：砲管往後縮再推回
    T.cmd.visible = v.driver === 'player' && !v.dead;
    // 車身的晃動：起步、煞車前後點頭；開砲往後一沉；壓過車子往上一跳
    const acc = (v.speed - (T.lastSp || 0)) / Math.max(dt, 1e-4); T.lastSp = v.speed; T.pitch = U.lerp(T.pitch || 0, U.clamp(-acc * 0.006, -0.03, 0.03), Math.min(1, dt * 4));
    v.pitchK = Math.max(0, (v.pitchK || 0) - dt * 2.5); v.bumpK = Math.max(0, (v.bumpK || 0) - dt * 2);
    if (!v.toss) { v.g.rotation.x = T.pitch - Math.sin(v.pitchK * Math.PI) * 0.035 * Math.cos(T.ty) - Math.sin(v.bumpK * Math.PI) * 0.09; v.g.position.y = v.y + Math.sin(v.bumpK * Math.PI) * 0.35; }
    v.brkArm = false; // 不要放大車的煞車洩氣聲
    if (!v.dead) crush(v, dt);
  }
  tickCrushed(dt);
}
const baseFxU = FX.update; FX.update = function (dt) { baseFxU.call(this, dt); tick(dt); };
TK.loop = loop; TK.findSpot = findSpot;
})();
