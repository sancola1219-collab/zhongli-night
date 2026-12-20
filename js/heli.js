'use strict';
/* 常駐直升機（玩家要求：「除了戰車外，新增直升機一樣有飛彈和導彈」）
   叫出：數字列的「-」（手機點裝備欄的「直升機」），跟戰車同一套（equip.js）。
   操作：滑鼠轉方向、W/S 前進後退、A/D 左右平移、空白鍵上升、C（或 Shift）下降；左鍵連發飛彈（直射火箭）、右鍵發射導彈（鎖定框變紅後自動追蹤）。
         手機：左搖桿移動、右邊滑動轉方向，按鈕「上升」「下降」「飛彈」「導彈」。
   可以降落在地面、國道橋面、大樓屋頂；房子、招牌、路燈、牆都會擋住機身和主旋翼，不會穿過去。離地時不能下機。
   被打爆（hp 歸零）時會冒火打轉往下掉，落地後 3 秒爆炸，來得及按 F 跳出去。原創外形，沒有真實機型的標誌。 */
(function () {
const W = G.world, E = G.ent, MD = G.models, FX = G.fx, A = G.arms; if (!W || !W.ready || !E || !A) return;
const HL = G.heli = { mdl: {}, lock: null };
const V3 = THREE.Vector3, P = () => G.player, rgb = Batch.rgb;
const OL = 0x4a5340, OLD = 0x343c2e, OLL = 0x6a6f55, BELLY = 0x787e7c, DARK = 0x1b1d1f, STEEL = 0x6f7478, BLACK = 0x101112;
const pb = (b, k) => { const t = { paint: [0.62, 0.15, 0], steel: [0.36, 0.85, 0], dark: [0.75, 0.15, 0], rubber: [0.95, 0, 0], cloth: [0.9, 0, 0], gloss: [0.15, 0.6, 0], lamp: [0.3, 0, 3.2], lens: [0.06, 0.9, 0] }[k]; b.pbr(t[0], t[1], t[2]); return b; };

/* ================= 模型（+z 機頭、+x 左邊、y=0 是滑橇底） ================= */
const ROT = { y: 3.3, z: -0.5, r: 5.0 }, TROT = { x: 0.3, y: 2.62, z: -5.62, r: 0.95 };
/* 機身：一圈一圈的斷面 [z, 半寬, 底, 頂] */
const ST = [[3.82, 0.03, 1.02, 1.08], [3.74, 0.17, 0.9, 1.2], [3.5, 0.36, 0.77, 1.32], [3.1, 0.5, 0.67, 1.41], [2.6, 0.6, 0.6, 1.46], [2.0, 0.67, 0.56, 1.5], [1.35, 0.73, 0.54, 1.56], [0.6, 0.79, 0.53, 1.66], [0.0, 0.82, 0.53, 1.74], [-0.12, 0.82, 0.53, 2.42], [-0.6, 0.83, 0.54, 2.56], [-1.2, 0.8, 0.58, 2.54], [-1.8, 0.68, 0.72, 2.42], [-2.3, 0.5, 0.95, 2.26], [-2.8, 0.36, 1.16, 2.12], [-3.5, 0.27, 1.36, 2.02], [-4.3, 0.22, 1.48, 1.97], [-5.1, 0.17, 1.58, 1.95], [-5.55, 0.1, 1.68, 1.9], [-5.62, 0.02, 1.77, 1.82]];
const SEG = 28;
function ring(s, k) { const o = [], [z, w, y0, y1] = s, cy = (y0 + y1) / 2, h = (y1 - y0) / 2, e = 2 / 2.7; k = k || 1; for (let j = 0; j <= SEG; j++) { const a = j / SEG * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); o.push([Math.sign(c) * Math.pow(Math.abs(c), e) * w * k, cy + Math.sign(n) * Math.pow(Math.abs(n), e) * h * k, z]); } return o; }
function at(z) { for (let i = 0; i < ST.length - 1; i++) if (z <= ST[i][0] && z >= ST[i + 1][0]) { const t = (ST[i][0] - z) / (ST[i][0] - ST[i + 1][0] || 1); return ST[i].map((q, k) => k ? U.lerp(q, ST[i + 1][k], t) : z); } return ST[ST.length - 1]; }
function dense() { const o = []; for (let i = 0; i < ST.length - 1; i++) { const n = Math.abs(ST[i][0] - ST[i + 1][0]) > 0.4 ? 3 : 1; for (let k = 0; k < n; k++) { const t = k / n; o.push(ST[i].map((q, m) => U.lerp(q, ST[i + 1][m], t))); } } o.push(ST[ST.length - 1]); return o; }
/* 座艙罩：前後兩個座位，一前一後、後面高 [z, 半寬, 窗台高, 頂高] */
const CN = [[3.06, 0.16, 1.32, 1.42], [2.82, 0.4, 1.27, 1.66], [2.4, 0.52, 1.25, 1.96], [1.9, 0.58, 1.27, 2.18], [1.45, 0.62, 1.31, 2.28], [1.28, 0.64, 1.33, 2.46], [0.9, 0.68, 1.37, 2.7], [0.4, 0.72, 1.42, 2.8], [-0.1, 0.74, 1.46, 2.74], [-0.22, 0.74, 1.5, 2.56]];
function arch(s, k) { const o = [], e = 2 / 2.5; k = k || 1; for (let j = 0; j <= 14; j++) { const a = j / 14 * Math.PI, c = Math.cos(a), n = Math.sin(a); o.push([Math.sign(c) * Math.pow(Math.abs(c), e) * s[1] * k, s[2] + Math.pow(n, e) * (s[3] - s[2]) * k, s[0]]); } return o; }
const poly = (b, pts, r, col) => { for (let i = 0; i < pts.length - 1; i++) b.tube(pts[i], pts[i + 1], r, r, 6, { color: col, round: i > 0, capB: false }); };
/* 扁的翼面（葉片、短翼、尾翼）：從 a 到 b，弦長 c0→c1、厚 t0→t1；弦的方向 cd、厚的方向 td */
function foil(b, a, q, c0, c1, t0, t1, cd, td, col, n) {
  const rows = [], NN = n || 1, K = 10;
  for (let i = 0; i <= NN; i++) { const u = i / NN, c = U.lerp(c0, c1, u), t = U.lerp(t0, t1, u), r = []; for (let j = 0; j <= K; j++) { const g = j / K * Math.PI * 2, x = Math.cos(g) * c / 2, y = Math.sin(g) * t / 2 * (0.75 + 0.25 * Math.cos(g)); r.push([0, 1, 2].map(m => U.lerp(a[m], q[m], u) + cd[m] * x + td[m] * y)); } rows.push(r); }
  const cr = [cd[1] * td[2] - cd[2] * td[1], cd[2] * td[0] - cd[0] * td[2], cd[0] * td[1] - cd[1] * td[0]], dir = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], fl = cr[0] * dir[0] + cr[1] * dir[1] + cr[2] * dir[2] > 0;
  b.surf(rows, { color: col, flip: !fl });
  const cp = (r, nn) => { const l = Math.hypot(...nn); nn = nn.map(v => v / l); for (let j = 0; j < K; j++) b.fan3(r[0], r[j], r[(j + 1) % K], nn, rgb(typeof col === 'number' ? col : OL)); };
  cp(rows[NN], dir); cp(rows[0], dir.map(v => -v));
}
const H = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
function hull(b, wreck) {
  const C = c => wreck ? 0x1d1c1b : c, rows = dense().map(s => ring(s));
  const camo = (x, y, z) => Math.sin(z * 1.9 + Math.sin(y * 3 + x * 2) * 1.3) + Math.sin(y * 2.6 - z * 1.1 + x * 2.2) * 0.8;
  pb(b, 'paint'); b.surf(rows, { color: (i, j) => { const q = rows[i][j], y = q[1], z = q[2], s = at(z); if (z < 2.95 && z > -0.1 && y > s[3] - 0.17) return DARK; /* 座艙裡面 */ if (y < s[2] + (s[3] - s[2]) * 0.16) return C(BELLY); const k = camo(q[0] > 0 ? 1 : -1, y, z); return C(k > 0.55 ? OLL : k < -0.5 ? OLD : OL); } });
  // 鈑件接縫、鉚釘（沿機身一圈）
  pb(b, 'dark'); for (const z of [3.1, 2.0, 0.55, -0.55, -1.3, -2.1, -2.95, -3.7, -4.5]) { const s = at(z), r = ring(s, 1.002); for (let j = 0; j < SEG; j++) { if (z > -0.1 && z < 2.95 && r[j][1] > s[3] - 0.2) continue; b.tube(r[j], r[j + 1], 0.006, 0.006, 4, { color: C(0x262b22), round: false }); } }
  pb(b, 'paint'); for (const z of [2.35, 0.95, -0.95, -1.75, -3.2, -4.1]) { const r = ring(at(z), 1.0); for (let j = 1; j < SEG; j += 1) if (r[j][1] < at(z)[3] - 0.25) b.ell(r[j][0], r[j][1], r[j][2], 0.011, 0.011, 0.011, { color: C(0x59614d), w: 5, h: 3 }); }
  // 側面檢修門（凸一點點的板子＋把手）、登機踏板、扶手
  for (const s of [-1, 1]) {
    pb(b, 'paint'); b.box(s * 0.8, 1.15, -0.5, 0.05, 0.55, 0.75, { color: C(OLD) }); b.box(s * 0.79, 1.1, 0.65, 0.05, 0.5, 0.6, { color: C(OL) });
    pb(b, 'steel'); b.box(s * 0.835, 1.2, -0.22, 0.02, 0.03, 0.12, { color: C(STEEL) }); b.box(s * 0.82, 1.15, 0.45, 0.02, 0.03, 0.1, { color: C(STEEL) });
    pb(b, 'dark'); b.box(s * 0.86, 0.72, 1.0, 0.2, 0.03, 0.22, { color: DARK }); b.box(s * 0.8, 0.95, 1.75, 0.18, 0.03, 0.18, { color: DARK }); b.tube([s * 0.74, 1.42, 1.15], [s * 0.78, 1.42, 0.8], 0.014, 0.014, 6, { color: DARK });
  }
  // 引擎艙（左右各一）：整流罩、進氣口（葉片）、排氣管
  for (const s of [-1, 1]) {
    pb(b, 'paint'); b.ell(s * 0.72, 2.2, -1.25, 0.32, 0.34, 1.12, { color: C(OL), color2: C(OL), w: 18, h: 12 });
    pb(b, 'steel'); b.tube([s * 0.73, 2.21, -0.95], [s * 0.74, 2.22, 0.14], 0.315, 0.27, 20, { color: C(STEEL), round: false }); b.tube([s * 0.74, 2.22, 0.14], [s * 0.74, 2.22, 0.02], 0.27, 0.21, 20, { color: C(0x4a4f52), round: false });
    pb(b, 'dark'); b.disc(s * 0.74, 2.22, 0.03, 0.215, 20, { color: BLACK, axis: 'z', sign: 1 }); pb(b, 'steel'); b.ell(s * 0.74, 2.22, 0.04, 0.07, 0.07, 0.1, { color: C(0x8a8f92), w: 10, h: 6 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; b.tube([s * 0.74 + Math.cos(a) * 0.06, 2.22 + Math.sin(a) * 0.06, 0.05], [s * 0.74 + Math.cos(a + 0.35) * 0.2, 2.22 + Math.sin(a + 0.35) * 0.2, 0.045], 0.011, 0.006, 4, { color: C(0x5e6468), round: false }); }
    pb(b, 'steel'); b.tube([s * 0.74, 2.2, -1.9], [s * 0.98, 2.28, -2.38], 0.22, 0.2, 18, { color: C(0x4d423a), round: false }); pb(b, 'dark'); b.tube([s * 0.97, 2.277, -2.36], [s * 0.85, 2.24, -2.12], 0.195, 0.17, 18, { color: BLACK, round: false }); b.setM(Batch.M(s * 0.88, 2.25, -2.18, 0, Math.atan2(s * 0.24, -0.48), 0)); b.disc(0, 0, 0, 0.18, 16, { color: BLACK, axis: 'z', sign: 1 }); b.setM(null);
    for (let i = 0; i < 5; i++) b.box(s * 1.02, 2.2 + 0.0, -0.75 - i * 0.14, 0.03, 0.2, 0.05, { color: BLACK }); // 散熱百葉
  }
  // 主旋翼塔
  pb(b, 'paint'); b.ell(0, 2.5, -0.7, 0.42, 0.38, 1.05, { color: C(OLD), w: 18, h: 10 }); b.cyl(0, 2.83, ROT.z, 0.3, 0.17, 0.36, 18, { color: C(OL) }); pb(b, 'steel'); b.cyl(0, 3.08, ROT.z, 0.08, 0.08, 0.5, 12, { color: C(STEEL) });
  for (const a of [0, 2.1, 4.2]) b.tube([Math.cos(a) * 0.2, 2.9, ROT.z + Math.sin(a) * 0.2], [Math.cos(a) * 0.16, 3.2, ROT.z + Math.sin(a) * 0.16], 0.018, 0.018, 6, { color: C(0x9a9ea2) });
  // 尾翼：垂直尾翼（後掠）、腹鰭、水平尾翼＋端板、尾橇
  pb(b, 'paint'); foil(b, [0, 1.85, -5.1], [0, 3.15, -5.95], 0.95, 0.5, 0.15, 0.08, [0, 0, 1], [1, 0, 0], C(OL), 4); foil(b, [0, 1.7, -5.15], [0, 1.18, -5.6], 0.6, 0.35, 0.1, 0.06, [0, 0, 1], [1, 0, 0], C(OLD), 2);
  for (const s of [-1, 1]) { foil(b, [s * 0.1, 1.85, -4.35], [s * 1.25, 1.88, -4.45], 0.62, 0.45, 0.09, 0.06, [0, 0, 1], [0, 1, 0], C(OL), 2); foil(b, [s * 1.27, 1.6, -4.5], [s * 1.27, 2.3, -4.62], 0.5, 0.36, 0.05, 0.04, [0, 0, 1], [1, 0, 0], C(OLD), 1); }
  pb(b, 'steel'); b.tube([0, 1.3, -5.5], [0, 0.95, -5.9], 0.025, 0.02, 6, { color: C(STEEL) }); b.tube([0, TROT.y, TROT.z], [TROT.x, TROT.y, TROT.z], 0.09, 0.07, 12, { color: C(STEEL) });
  // 滑橇起落架：兩根滑管（前端翹起）、兩道彎橫管、防滑條
  for (const s of [-1, 1]) {
    pb(b, 'dark'); const sk = [[s * 1.18, 0.34, 2.75], [s * 1.18, 0.18, 2.6], [s * 1.18, 0.08, 2.35], [s * 1.18, 0.06, 2.0], [s * 1.18, 0.06, -1.7], [s * 1.18, 0.1, -1.95]]; poly(b, sk, 0.06, C(0x25282a)); b.ell(...sk[0], 0.06, 0.06, 0.06, { color: C(0x25282a), w: 8, h: 6 }); b.ell(...sk[5], 0.06, 0.06, 0.06, { color: C(0x25282a), w: 8, h: 6 });
    for (const z of [1.25, -1.05]) { const l = []; for (let i = 0; i <= 6; i++) { const t = i / 6; l.push([s * (0.35 + 0.83 * Math.sin(t * Math.PI / 2)), 0.7 - 0.62 * (1 - Math.cos(t * Math.PI / 2)), z]); } poly(b, l, 0.05, C(0x2c3033)); b.ell(s * 1.18, 0.07, z, 0.085, 0.08, 0.12, { color: C(0x1c1e20), w: 10, h: 6 }); }
    pb(b, 'rubber'); b.box(s * 1.18, 0.02, 0.4, 0.07, 0.04, 2.6, { color: 0x0e0e0e, bottom: true }); b.box(s * 1.18, 0.125, 0.9, 0.13, 0.012, 0.6, { color: 0x151515 });
    pb(b, 'steel'); b.tube([s * 1.18, 0.1, 0.3], [s * 0.75, 0.62, 0.3], 0.02, 0.02, 6, { color: C(STEEL) });
  }
  // 機鼻：感測球、下巴機砲塔、割線刀、空速管
  pb(b, 'dark'); b.ell(0, 0.86, 3.55, 0.2, 0.2, 0.2, { color: C(0x2b2f31), w: 16, h: 12 }); b.cyl(0, 1.02, 3.5, 0.16, 0.14, 0.12, 14, { color: C(OLD) }); pb(b, 'lens'); b.ell(0.06, 0.87, 3.7, 0.075, 0.075, 0.06, { color: 0x1c3a55, w: 12, h: 8 }); b.ell(-0.08, 0.83, 3.7, 0.045, 0.045, 0.05, { color: 0x552020, w: 10, h: 6 });
  pb(b, 'dark'); b.ell(0, 0.56, 2.35, 0.27, 0.2, 0.3, { color: C(0x2f3432), w: 16, h: 10 }); pb(b, 'steel'); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.5; b.tube([Math.cos(a) * 0.04, 0.5 + Math.sin(a) * 0.04, 2.45], [Math.cos(a) * 0.04, 0.48 + Math.sin(a) * 0.04, 3.35], 0.022, 0.018, 8, { color: C(0x2a2c2e) }); } b.tube([0, 0.495, 2.5], [0, 0.49, 2.85], 0.085, 0.085, 12, { color: C(0x34383a) }); b.tube([0, 0.483, 3.2], [0, 0.483, 3.25], 0.075, 0.075, 12, { color: C(0x34383a), round: false });
  b.tube([0.12, 1.3, 3.5], [0.14, 1.32, 4.15], 0.016, 0.009, 6, { color: C(0x9a9ea2) }); foil(b, [0, 2.75, 0.2], [0, 3.05, 0.42], 0.16, 0.05, 0.02, 0.015, [0, 0, 1], [1, 0, 0], C(0x3a3e40), 1); foil(b, [0, 0.62, 1.7], [0, 0.35, 1.95], 0.16, 0.05, 0.02, 0.015, [0, 0, 1], [1, 0, 0], C(0x3a3e40), 1);
  // 天線、警示燈座、尾桁上的線
  pb(b, 'dark'); b.tube([0, 2.05, -2.9], [0, 2.55, -3.15], 0.02, 0.008, 6, { color: C(0x202224) }); foil(b, [0, 2.0, -3.6], [0, 2.28, -3.75], 0.22, 0.12, 0.03, 0.02, [0, 0, 1], [1, 0, 0], C(0x202224), 1); foil(b, [0, 0.6, -0.4], [0, 0.4, -0.5], 0.2, 0.12, 0.03, 0.02, [0, 0, 1], [1, 0, 0], C(0x202224), 1);
  // 短翼＋掛架（飛彈莢艙、導彈發射架）
  for (const s of [-1, 1]) {
    pb(b, 'paint'); foil(b, [s * 0.75, 1.5, -0.65], [s * 2.2, 1.36, -0.7], 0.85, 0.6, 0.16, 0.1, [0, 0, 1], [0, 1, 0], C(OL), 3); b.ell(s * 2.22, 1.36, -0.7, 0.06, 0.06, 0.36, { color: C(OLD), w: 8, h: 8 });
    b.box(s * 1.38, 1.3, -0.6, 0.1, 0.22, 0.6, { color: C(OLD), bottom: true }); b.box(s * 1.95, 1.24, -0.6, 0.09, 0.2, 0.55, { color: C(OLD), bottom: true });
    pb(b, 'dark'); b.box(s * 1.95, 1.14, -0.55, 0.5, 0.05, 0.9, { color: C(0x2a2d2c), bottom: true }); for (const d of [-0.2, 0.2]) b.box(s * 1.95 + d, 1.095, -0.45, 0.05, 0.06, 1.2, { color: C(0x1f2122), bottom: true });
    podGeo(b, s * 1.38, 1.0, -0.45, C);
    if (!wreck) { pb(b, 'lamp'); b.ell(s * 2.28, 1.36, -0.55, 0.035, 0.035, 0.06, { color: s > 0 ? 0xff2a20 : 0x20ff50, w: 8, h: 6 }); }
  }
  if (!wreck) { pb(b, 'lamp'); b.ell(0, 3.2, -6.0, 0.045, 0.045, 0.045, { color: 0xffffff, w: 8, h: 6 }); b.ell(0, 0.53, -0.9, 0.06, 0.05, 0.06, { color: 0xff3020, w: 8, h: 6 }); }
  // 座艙裡：兩張彈射椅、儀表板、操縱桿
  for (const [z, y] of [[1.85, 1.36], [0.6, 1.6]]) { pb(b, 'cloth'); b.box(0, y + 0.08, z, 0.44, 0.14, 0.44, { color: 0x2e3328 }); b.box(0, y + 0.45, z - 0.26, 0.44, 0.75, 0.12, { color: 0x2e3328 }); b.box(0, y + 0.83, z - 0.24, 0.26, 0.2, 0.12, { color: 0x1d201b }); pb(b, 'dark'); b.box(0, y + 0.18, z + 0.58, 0.62, 0.3, 0.12, { color: 0x141516 }); if (!wreck) { pb(b, 'lamp'); b.box(-0.15, y + 0.22, z + 0.515, 0.2, 0.14, 0.01, { color: 0x1c6a4a }); b.box(0.15, y + 0.22, z + 0.515, 0.2, 0.14, 0.01, { color: 0x1a4a78 }); } }
  // 座艙罩骨架
  pb(b, 'paint'); for (const i of [1, 2, 4, 5, 7, 8]) poly(b, arch(CN[i], 1.005), 0.024, C(OLD)); for (const j of [0, 14, 7]) poly(b, CN.map(s => arch(s, 1.005)[j]), 0.024, C(OLD)); for (const j of [4, 10]) poly(b, CN.slice(1, 9).map(s => arch(s, 1.005)[j]), 0.013, C(OLD));
}
function podGeo(b, x, y, z, C) { // 19 管火箭莢艙
  pb(b, 'paint'); b.tube([x, y, z - 0.75], [x, y, z + 0.75], 0.235, 0.235, 22, { color: C(0x5b6350), round: false }); b.tube([x, y, z - 1.0], [x, y, z - 0.75], 0.15, 0.235, 22, { color: C(OLD), round: false }); pb(b, 'steel'); b.disc(x, y, z + 0.742, 0.23, 22, { color: C(0x4a4d4c), axis: 'z', sign: 1 }); b.disc(x, y, z - 1.0, 0.15, 18, { color: BLACK, axis: 'z', sign: -1 });
  const hole = (hx, hy) => { pb(b, 'dark'); b.disc(x + hx, y + hy, z + 0.746, 0.04, 12, { color: BLACK, axis: 'z', sign: 1 }); pb(b, 'steel'); b.tube([x + hx, y + hy, z + 0.74], [x + hx, y + hy, z + 0.775], 0.043, 0.043, 12, { color: C(0x6d7270), round: false }); pb(b, 'paint'); b.ell(x + hx, y + hy, z + 0.735, 0.026, 0.026, 0.045, { color: C(0x8a2a1e), w: 8, h: 6 }); };
  hole(0, 0); for (let i = 0; i < 6; i++) hole(Math.cos(i / 6 * 6.283) * 0.094, Math.sin(i / 6 * 6.283) * 0.094); for (let i = 0; i < 12; i++) hole(Math.cos(i / 12 * 6.283 + 0.26) * 0.183, Math.sin(i / 12 * 6.283 + 0.26) * 0.183);
  pb(b, 'dark'); for (const d of [-0.5, 0, 0.55]) b.tube([x, y, z + d], [x, y, z + d + 0.03], 0.24, 0.24, 22, { color: C(0x3d4238), round: false });
}
function glass(b) { const rows = []; for (let i = 0; i < CN.length - 1; i++) for (let k = 0; k < 3; k++) rows.push(arch(CN[i].map((q, m) => U.lerp(q, CN[i + 1][m], k / 3)))); rows.push(arch(CN[CN.length - 1])); pb(b, 'lens'); b.surf(rows, { color: 0xffffff }); }
function mainRotor(b) {
  pb(b, 'steel'); b.cyl(0, 0, 0, 0.17, 0.17, 0.12, 16, { color: STEEL }); b.ell(0, 0.09, 0, 0.2, 0.1, 0.2, { color: 0x3c4143, w: 16, h: 8, t1: 1.6 }); b.cyl(0, -0.16, 0, 0.21, 0.21, 0.05, 18, { color: 0x3a3e40 });
  for (let i = 0; i < 4; i++) { b.setM(Batch.M(0, 0, 0, 0, i * Math.PI / 2, 0));
    pb(b, 'steel'); b.box(0, 0, 0.36, 0.16, 0.08, 0.5, { color: 0x53585b, bottom: true }); b.tube([0.12, -0.15, 0.1], [0.12, 0, 0.42], 0.016, 0.016, 6, { color: 0x9a9ea2 }); b.cyl(0, 0.0, 0.3, 0.05, 0.05, 0.16, 8, { color: 0x2a2c2e });
    pb(b, 'dark'); foil(b, [0, 0, 0.55], [0.0, 0.03, 4.55], 0.3, 0.36, 0.06, 0.045, [1, 0, 0], [0, 1, 0], 0x1f2224, 6); pb(b, 'paint'); foil(b, [0, 0.03, 4.55], [0.02, 0.035, 4.8], 0.36, 0.35, 0.046, 0.042, [1, 0, 0], [0, 1, 0], 0xd9b21c, 1); pb(b, 'dark'); foil(b, [0.02, 0.035, 4.8], [0.1, 0.035, 5.0], 0.35, 0.2, 0.042, 0.025, [1, 0, 0], [0, 1, 0], 0x1f2224, 1); }
  b.setM(null);
}
function tailRotor(b) { pb(b, 'steel'); b.tube([-0.06, 0, 0], [0.08, 0, 0], 0.08, 0.06, 12, { color: STEEL }); for (let i = 0; i < 4; i++) { b.setM(Batch.M(0, 0, 0, i * Math.PI / 2 + (i % 2 ? 0.2 : 0), 0, 0)); pb(b, 'dark'); foil(b, [0, 0.07, 0], [0, 0.8, 0], 0.13, 0.15, 0.03, 0.025, [0, 0, 1], [1, 0, 0], 0x222527, 1); pb(b, 'paint'); foil(b, [0, 0.8, 0], [0, 0.95, 0], 0.15, 0.13, 0.026, 0.02, [0, 0, 1], [1, 0, 0], 0xc0392b, 1); } b.setM(null); }
function missileGeo(b) { // 追蹤導彈（-z 是前面，跟 arms.js 的彈體一樣）：彈體、導引頭玻璃、黃色環、前後兩組彈翼、噴嘴
  pb(b, 'paint'); b.tube([0, 0, 0.75], [0, 0, -0.55], 0.075, 0.075, 16, { color: 0xc9ccc8, round: false }); b.tube([0, 0, -0.55], [0, 0, -0.68], 0.075, 0.055, 16, { color: 0x3a3d3c, round: false }); pb(b, 'lens'); b.ell(0, 0, -0.68, 0.055, 0.055, 0.08, { color: 0x203a58, w: 14, h: 10 });
  pb(b, 'paint'); b.tube([0, 0, -0.35], [0, 0, -0.28], 0.0765, 0.0765, 16, { color: 0xd9b21c, round: false }); b.tube([0, 0, 0.1], [0, 0, 0.14], 0.0765, 0.0765, 16, { color: 0x7a2a20, round: false }); pb(b, 'dark'); b.tube([0, 0, 0.75], [0, 0, 0.8], 0.06, 0.07, 14, { color: 0x1c1d1e, round: false }); b.disc(0, 0, 0.77, 0.06, 14, { color: BLACK, axis: 'z', sign: 1 });
  pb(b, 'paint'); for (let i = 0; i < 4; i++) { b.setM(Batch.M(0, 0, 0, 0, 0, i * Math.PI / 2 + Math.PI / 4)); foil(b, [0.06, 0, 0.58], [0.23, 0, 0.66], 0.28, 0.14, 0.014, 0.01, [0, 0, 1], [0, 1, 0], 0x59605a, 1); foil(b, [0.06, 0, -0.16], [0.17, 0, -0.1], 0.2, 0.08, 0.012, 0.008, [0, 0, 1], [0, 1, 0], 0x59605a, 1); } b.setM(null);
}
function pilot(b) { // 飛行員（後座）：飛行服、頭盔、護目鏡、氧氣面罩、手臂
  const z = 0.62, y = 1.78; pb(b, 'cloth'); b.ell(0, y + 0.22, z - 0.04, 0.2, 0.3, 0.15, { color: 0x4a5237, w: 14, h: 10 }); b.box(0, y + 0.24, z + 0.1, 0.26, 0.3, 0.06, { color: 0x2f3526 }); for (const s of [-1, 1]) { b.tube([s * 0.2, y + 0.38, z - 0.02], [s * 0.26, y + 0.14, z + 0.14], 0.065, 0.055, 8, { color: 0x4a5237 }); b.tube([s * 0.26, y + 0.14, z + 0.14], [s * 0.1, y + 0.1, z + 0.36], 0.055, 0.045, 8, { color: 0x4a5237 }); b.ell(s * 0.1, y + 0.1, z + 0.38, 0.045, 0.045, 0.05, { color: 0x1c1c1c, w: 8, h: 6 }); }
  pb(b, 'paint'); b.ell(0, y + 0.66, z, 0.15, 0.16, 0.17, { color: 0x5a6148, w: 16, h: 12 }); pb(b, 'cloth'); b.ell(0, y + 0.57, z + 0.06, 0.09, 0.1, 0.1, { color: 0xc99a72, w: 12, h: 8 }); pb(b, 'lens'); b.ell(0, y + 0.66, z + 0.09, 0.125, 0.075, 0.1, { color: 0x1a1d22, w: 14, h: 8 }); pb(b, 'dark'); b.ell(0, y + 0.55, z + 0.14, 0.055, 0.06, 0.06, { color: 0x1d1f20, w: 10, h: 8 }); b.tube([0, y + 0.5, z + 0.17], [0.1, y + 0.25, z + 0.2], 0.02, 0.02, 6, { color: 0x1d1f20 });
}
const cache = {}, cg = (k, f) => cache[k] || (cache[k] = (() => { const b = new Batch(); f(b); return b.geo(); })());
HL.geo = cg;
const b0 = { geo: MD.vehGeo, glass: MD.glassGeo, drv: MD.driverGeo, info: MD.vehInfo, top: MD.carTop, decor: MD.bigDecor, paint: MD.bigPaint }, INFO = { wheels: [], roof: 2.8, glass: true };
MD.vehGeo = function (type, c, o) { return type === 'heli' ? cg('hull' + (o && o.wreck ? 'W' : ''), b => hull(b, !!(o && o.wreck))) : b0.geo.apply(this, arguments); };
MD.glassGeo = function (t) { return t === 'heli' ? cg('glass', glass) : b0.glass.apply(this, arguments); };
MD.driverGeo = function (t) { return t === 'heli' ? cg('pilot', pilot) : b0.drv.apply(this, arguments); };
MD.vehInfo = function (t) { return t === 'heli' ? INFO : b0.info.apply(this, arguments); };
MD.carTop = function (t, lz) { return t === 'heli' ? (lz > 2.8 ? 1.3 : lz > -2 ? 2.5 : 2.0) : b0.top.apply(this, arguments); };
MD.bigPaint = function (t) { return t === 'heli' ? OL : b0.paint.apply(this, arguments); };
E.VSPEC.heli = { len: 9.8, wid: 2.9, max: 42, acc: 8, turn: 1, hp: 1500, r: 1.25, name: '直升機', big: true, mass: 7, brk: 8, cam: 15, camY: 5.4, heli: true, armor: 4 };
let DECAL = null, BLUR = null;
function decalMat() { if (DECAL) return DECAL; const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#d9dccf'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 84px "Arial Black","Microsoft JhengHei",sans-serif'; x.fillText('ZL-07', 256, 68); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return (DECAL = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false })); }
function blurMat() { // 旋翼高速轉動時的殘影圓盤
  if (BLUR) return BLUR; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); for (let i = 0; i < 4; i++) { x.rotate(Math.PI / 2); for (let k = 0; k < 18; k++) { x.fillStyle = 'rgba(25,27,30,' + (0.2 * (1 - k / 18)) + ')'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 126, -k * 0.07 - 0.07, -k * 0.07); x.closePath(); x.fill(); } } x.globalCompositeOperation = 'source-over'; x.strokeStyle = 'rgba(217,178,28,.3)'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 119, 0, 7); x.stroke();
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return (BLUR = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
}
const RAIL = [[1.75, 0.98], [-1.75, 0.98], [2.15, 0.98], [-2.15, 0.98]]; // 四枚導彈的位置（x, y）
MD.bigDecor = function (v) {
  if (v.type !== 'heli') return b0.decor ? b0.decor.apply(this, arguments) : null;
  const g = v.g, mat = G.mat.pbr, T = { rpm: 0, vx: 0, vy: 0, vz: 0, ph: 0, pitch: 0, roll: 0, side: 1, cd: 0, mcd: 0, floor: v.y, air: false, mis: [] };
  T.main = new THREE.Mesh(cg('main', mainRotor), mat); T.main.position.set(0, ROT.y, ROT.z); T.main.castShadow = true; g.add(T.main);
  T.tail = new THREE.Mesh(cg('tail', tailRotor), mat); T.tail.position.set(TROT.x, TROT.y, TROT.z); g.add(T.tail);
  T.disc = new THREE.Mesh(new THREE.CircleGeometry(ROT.r, 40), blurMat().clone()); T.disc.rotation.x = -Math.PI / 2; T.disc.position.set(0, ROT.y + 0.02, ROT.z); T.disc.renderOrder = 3; g.add(T.disc);
  T.tdisc = new THREE.Mesh(new THREE.CircleGeometry(TROT.r, 24), T.disc.material); T.tdisc.rotation.y = Math.PI / 2; T.tdisc.position.copy(T.tail.position); g.add(T.tdisc);
  for (const r of RAIL) { const m = new THREE.Mesh(cg('missile', missileGeo), mat); m.rotation.y = Math.PI; m.position.set(r[0], r[1], -0.35); m.castShadow = true; g.add(m); T.mis.push({ m, t: 0, x: r[0], y: r[1] }); }
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.325), decalMat()); d.position.set(s * 0.3, 1.72, -3.35); d.rotation.y = s * (Math.PI / 2 - 0.0); d.rotation.order = 'YXZ'; d.rotation.y += s * -0.06; g.add(d); }
  v.hl = T; return T;
};

/* ================= 飛行：撞房子、地板（地面、屋頂、國道橋面） ================= */
const BODY = [[2.4, 0.9], [0.6, 1.25], [-1.0, 1.2], [-2.6, 0.6], [-4.2, 0.45], [-5.5, 0.4], [0.2, 1.2, 1.1], [0.2, 1.2, -1.1]]; // 機身的圓（沿機身 z、半徑、左右）
const near = [], NB = { x: 1e9, z: 1e9, t: -9 };
/* 屋頂上的樓梯間、鐵皮加蓋、大樓機房（cityb.js 的 roofStuff 畫的，沒有碰撞盒）：照同一套公式算出位置，直升機才不會降落在裡面 */
function roofBoxes(b) {
  if (b._rb) return b._rb; const o = b._rb = []; if (b.a < 30 || b.t === 6 || b.t === 13) return o;
  const p = b.p, n = p.length / 2; let best = 0, ang = 0; for (let k = 0; k < n; k++) { const c = (k + 1) % n, L = Math.hypot(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); if (L > best) { best = L; ang = Math.atan2(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); } }
  const ux = Math.sin(ang), uz = Math.cos(ang), vx = -uz, vz = ux; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < p.length; i += 2) { const s = (p[i] - b.cx) * ux + (p[i + 1] - b.cz) * uz, c = (p[i] - b.cx) * vx + (p[i + 1] - b.cz) * vz; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, c); b1 = Math.max(b1, c); }
  const RP = (a, c) => [b.cx + ux * a + vx * c, b.cz + uz * a + vz * c], quad = (a, c, ha, hc) => [...RP(a - ha, c - hc), ...RP(a + ha, c - hc), ...RP(a + ha, c + hc), ...RP(a - ha, c + hc)], inside = (a, c, ha, hc) => { const q = quad(a, c, ha, hc); for (let i = 0; i < 8; i += 2) if (!W.geo.pip(p, q[i], q[i + 1])) return false; return true; };
  const low = b.h < 20, A = a1 - a0, Bw = b1 - b0; let sa = a1 - 1.5, sc = b0 + 1.5; if (!inside(sa, sc, 1.2, 1.4)) { sa = (a0 + a1) / 2; sc = (b0 + b1) / 2; }
  if (inside(sa, sc, 1.1, 1.3) && b.h >= 6) o.push({ p: quad(sa, sc, 1.25, 1.45), h: b.h + 4.1 });
  if (low && b.a < 900 && W.hash(b.i, 42) < 0.55) { const len = A * (0.35 + W.hash(b.i, 43) * 0.35), ca = a0 + 0.6 + len / 2, cw = Bw - 1.2, cc = (b0 + b1) / 2; if (len > 3 && cw > 3 && inside(ca, cc, len / 2, cw / 2)) o.push({ p: quad(ca, cc, len / 2, cw / 2), h: b.h + 3 }); }
  if (!low) { const ca = (a0 + a1) / 2, cc = (b0 + b1) / 2; if (inside(ca, cc, 2.2, 2.6)) o.push({ p: quad(ca, cc, 2.4, 2.8), h: b.h + 5 }); }
  return o;
}
/* 這棟樓的屋頂上，離 (x,z) 最近、放得下直升機的點 */
HL.spotOn = function (b, x, z, yaw, ok) {
  let best = null, bs = 1e9; for (let i = b.bb[0] + 2; i < b.bb[2]; i += 1) for (let j = b.bb[1] + 2; j < b.bb[3]; j += 1) { const d = U.dist(i, j, x, z); if (d >= bs || !roofIn(b, i, j, 3) || (ok && !ok(i, j, d)) || HL.blocked(null, i, j, b.h + 0.05, yaw)) continue; best = { x: i, z: j, yaw, y: b.h + 0.02 }; bs = d; } return best;
};
function gather(x, z) { // 附近的實心東西（房子、牆、招牌、路燈）：一格抓一次
  near.length = 0; const R = 14;
  W.eachPoly(x - R, z - R, x + R, z + R, (p, h, o) => { near.push({ p, h: h || 10, o }); if (o && o.bb && o.i !== undefined && o.p) for (const q of roofBoxes(o)) near.push(q); });
  const C = W.CELL, seen = new Set();
  for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++) for (let j = Math.floor((z - R) / C); j <= Math.floor((z + R) / C); j++) { const a = W.grid.get(W.key(i, j)); if (a) for (const c of a) if (!seen.has(c)) { seen.add(c); near.push(c); } }
}
const pip = W.geo.pip, nr = W.geo.near;
function topAt(x, z, r, y, noThin) { // 這個圓碰到的東西裡：比 y 高的最低／最高頂面 → 回傳 [擋住嗎, 腳下最高的頂面]
  let block = false, under = -1e9;
  for (const c of near) {
    if (c.p) { let hit = pip(c.p, x, z); if (!hit) for (let i = 0, n = c.p.length, j = n - 2; i < n && !hit; j = i, i += 2) if (nr(x, z, c.p[j], c.p[j + 1], c.p[i], c.p[i + 1])[3] < r * r) hit = true; if (!hit) continue; }
    else { if (noThin && c.thin) continue; const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) ** 2 + (z - nz) ** 2 >= r * r) continue; }
    if (c.h > y) block = true; else if (c.h > under) under = c.h;
  }
  const d = W.hwAt && W.hwAt(x, z, undefined, 0.3); if (d && d.h > y && y + 3.6 > d.h - 1.3) block = true; // 國道橋面（從底下飛過去可以，橋面側邊會撞到）
  return [block, under];
}
function blocked(x, z, y, yaw) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  for (const q of BODY) { const l = q[2] || 0; if (topAt(x + s * q[0] + c * l, z + c * q[0] - s * l, q[1], y + 0.35)[0]) return true; }
  return topAt(x + s * ROT.z, z + c * ROT.z, ROT.r - 0.3, y + 2.5, true)[0]; // 主旋翼只算實心的東西
}
function floorAt(x, z, y, yaw) {
  const s = Math.sin(yaw), c = Math.cos(yaw); let f = W.groundY(x, z, y);
  if (W.inWater && W.inWater(x, z)) f = Math.max(f, 0.25);
  for (const q of BODY) { const l = q[2] || 0, t = topAt(x + s * q[0] + c * l, z + c * q[0] - s * l, q[1] * 0.85, y + 0.36)[1]; if (t > f) f = t; }
  return f;
}
HL.blocked = (v, x, z, y, yaw) => { gather(x, z); return blocked(x, z, y, yaw === undefined ? v.yaw : yaw); };
HL.floorAt = (x, z, y, yaw) => { gather(x, z); return floorAt(x, z, y, yaw || 0); };
HL.CEIL = 120;
const keyDn = () => Input.keys.KeyC || Input.keys.ShiftLeft;
/* 一步：v.hl 的速度 → 位置，撞到就停、沿著牆滑 */
function fly(v, thr, st, hb, dt) {
  const T = v.hl; if (!T || v.dead) return; dt = Math.min(dt, 0.05);
  const man = v.driver === 'player', busy = !man || G.busy, broken = v.burn > 0;
  T.rpm = U.clamp(T.rpm + (man && !broken ? 0.5 : broken ? -0.16 : T.air ? -0.02 : -0.25) * dt, broken ? 0.5 * (T.air ? 1 : 0) : 0, 1);
  gather(v.x, v.z); const fl = T.floor = floorAt(v.x, v.z, v.y, v.yaw), hgt = v.y - fl, lift = T.rpm > 0.8 && !broken;
  const up = lift && !busy ? (hb ? 1 : 0) - (keyDn() ? 1 : 0) : 0;
  // 上升、下降（越接近地面降得越慢，不會摔壞）
  let vy = up * 11; if (!man && T.air) vy = -6; if (broken) vy = -8; if (vy < 0 && !broken) vy = Math.max(vy, -(1.2 + hgt * 1.3)); if (v.y > HL.CEIL - 10 && vy > 0) vy *= U.clamp((HL.CEIL - v.y) / 10, 0, 1);
  T.vy += U.clamp(vy - T.vy, -13 * dt, 13 * dt);
  if (!T.air && T.vy <= 0) T.vy = 0;
  // 轉向：機頭慢慢轉到鏡頭看的方向；冒火時打轉
  let yr = 0; if (broken && T.air) yr = 2.4; else if (T.air && lift && man && !busy && G.cam) yr = U.clamp(U.angDiff(v.yaw, G.cam.yaw) * 3.2, -1.7, 1.7);
  T.yr = U.lerp(T.yr || 0, yr, Math.min(1, dt * 7)); if (Math.abs(T.yr) > 1e-3 && T.air) { const ny = v.yaw + T.yr * dt; if (!blocked(v.x, v.z, v.y, ny) || blocked(v.x, v.z, v.y, v.yaw)) v.yaw = ny; else T.yr = 0; }
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw); let tx = 0, tz = 0;
  if (T.air && lift && !busy) { const f = thr * (thr > 0 ? v.spec.max : 18), r = st * 20; tx = s * f - c * r; tz = c * f + s * r; }
  const acc = (T.air ? (tx || tz ? 13 : 7) : 30) * dt, ex = tx - T.vx, ez = tz - T.vz, el = Math.hypot(ex, ez); if (el > 1e-6) { const k = Math.min(1, acc / el); T.vx += ex * k; T.vz += ez * k; }
  // 移動（分小步，逐軸檢查）
  const bb = W.bounds, n = Math.max(1, Math.ceil(Math.hypot(T.vx, T.vz) * dt / 0.5)), h = dt / n; let hit = 0;
  if (blocked(v.x, v.z, v.y, v.yaw)) { // 卡住了（例如被車子推進去）：往旁邊或上面退出來
    let done = false; for (let r = 0.3; r < 4 && !done; r += 0.4) for (let a = 0; a < 12 && !done; a++) { const x = v.x + Math.sin(a * 0.5236) * r, z = v.z + Math.cos(a * 0.5236) * r; if (!blocked(x, z, v.y, v.yaw)) { v.x = x; v.z = z; done = true; } }
    if (!done) v.y += 4 * dt;
  }
  for (let i = 0; i < n; i++) {
    const nx = U.clamp(v.x + T.vx * h, bb[0] + 8, bb[2] - 8), nz = U.clamp(v.z + T.vz * h, bb[1] + 8, bb[3] - 8);
    if (!blocked(nx, nz, v.y, v.yaw)) { v.x = nx; v.z = nz; continue; }
    const v0 = Math.hypot(T.vx, T.vz); let ok = false;
    if (Math.abs(T.vx) > Math.abs(T.vz)) { if (!blocked(nx, v.z, v.y, v.yaw)) { v.x = nx; T.vz *= 0.2; ok = true; } else if (!blocked(v.x, nz, v.y, v.yaw)) { v.z = nz; T.vx = 0; ok = true; } }
    else { if (!blocked(v.x, nz, v.y, v.yaw)) { v.z = nz; T.vx *= 0.2; ok = true; } else if (!blocked(nx, v.z, v.y, v.yaw)) { v.x = nx; T.vz = 0; ok = true; } }
    if (!ok) { T.vx = T.vz = 0; }
    hit = Math.max(hit, v0 - Math.hypot(T.vx, T.vz)); if (!ok) break;
  }
  if (hit > 7 && !(T.hitT > G.t)) { T.hitT = G.t + 0.4; E.damageVeh(v, (hit - 6) * 9, false); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x + s * 2, v.y + 2, v.z + c * 2, 'spark', 12, 5); if (man) G.shake = Math.max(G.shake, 0.6); }
  const ny = v.y + T.vy * dt, f2 = floorAt(v.x, v.z, v.y, v.yaw);
  if (ny <= f2) { v.y = f2; T.vy = 0; } else if (T.vy > 0 && blocked(v.x, v.z, ny, v.yaw) && !blocked(v.x, v.z, v.y, v.yaw)) T.vy = 0; else v.y = ny;
  T.floor = f2; const was = T.air; T.air = v.y > f2 + 0.06; if (was && !T.air && man) { Sfx.noise(0.18, 0.25, 300); T.landed = { y: v.y, t: G.t }; }
  if (broken && T.air) v.burn = Math.max(v.burn, 3); // 還在天上：等落地才開始倒數爆炸
  v.speed = T.vx * s + T.vz * c; v.vdir = v.yaw; v.yawRate = T.yr; v.fuel = 1; v.steer = 0;
  // 機身傾斜：往前飛機頭壓低、平移往那邊傾、轉彎也傾
  const fs = v.speed, ls = T.vx * -c + T.vz * s; // ls：往右
  T.pitch = U.lerp(T.pitch, T.air ? U.clamp(fs * 0.0075 + (tx * s + tz * c - fs) * 0.009, -0.3, 0.36) : 0, Math.min(1, dt * 3)); T.roll = U.lerp(T.roll, T.air ? U.clamp(ls * 0.012 + (tx * -c + tz * s - ls) * 0.01 - T.yr * Math.min(1, Math.abs(fs) / 20) * 0.2, -0.42, 0.42) : 0, Math.min(1, dt * 3));
}
const basePhys = E.physDrive;
E.physDrive = function (v, thr, st, hb, dt) { if (!v.spec.heli) return basePhys.apply(this, arguments); if (v.driver === 'player') fly(v, thr, st, hb, dt); else v.speed = 0; };

/* ================= 武器：飛彈（連發火箭）、導彈（鎖定追蹤） ================= */
const _d = new V3(), _c = new V3(), _m = new V3();
function muzzle(v, x, y, z) { v.g.position.set(v.x, v.y, v.z); v.g.rotation.set(v.hl.pitch, v.yaw, v.hl.roll); v.g.updateMatrixWorld(true); return _m.set(x, y, z).applyMatrix4(v.g.matrixWorld); }
HL.stats = { rockets: 0, missiles: 0, hits: 0 };
HL.missileMesh = old => missileMesh(old); /* 警方直升機（copheavy.js）也用 */
function fireRocket(v) {
  const T = v.hl; T.cd = 0.12; T.side = -T.side; const m = muzzle(v, T.side * 1.38 + U.rand(-0.12, 0.12), 1.0 + U.rand(-0.1, 0.1), 0.6), cam = G.camera; cam.getWorldDirection(_d); if (G.prey) G.prey.aim(cam.position, _d, 280, (G.cam.cur || 12) * 0.9, v, _c.set(v.x, v.y + 1.2, v.z)); // 準心附近有怪物：先打怪物
  const ws = 88 + Math.max(0, v.speed); A.launch('rpg', m.x, m.y, m.z, _d.x, _d.y, _d.z, cam.position, 'player', { kind: 'rocket', vel: ws, R: 5.5, D: 170, ignore: v, wd: { spread: 0.006, vel: ws } });
  HL.stats.rockets++; Sfx.shot('rpg', 0.55); G.shake = Math.max(G.shake, 0.1); crimeShot(v);
}
function crimeShot(v) { G.crime(P().wanted === 0 ? 2 : 0.15, v.x, v.z, { loud: true, kind: 'gun' }); if (!(v.hl.pan > G.t)) { v.hl.pan = G.t + 0.8; E.panic(v.x, v.z, 50, null, 'gun'); } }
let MSL = null;
function missileMesh(old) { const g = new THREE.Group(), m = new THREE.Mesh(MSL || (MSL = cg('missile', missileGeo)), G.mat.pbr); g.add(m); const gl = old && old.userData.glow; if (gl) { gl.position.set(0, 0, 0.95); g.add(gl); g.userData.glow = gl; } g.userData.shared = true; return g; }
const tgtPos = (t, o) => t.und && G.prey ? G.prey.pt(t, o) : o.set(t.x, (t.y || 0) + (t.spec ? (t.spec.heli ? 1.5 : 0.8) : 1.05), t.z);
const tgtOK = t => t && !t.removed && !t.dead && t.hp > 0;
function fireMissile(v) {
  const T = v.hl, L = HL.lock, r = T.mis.find(q => q.t <= 0);
  if (!L || L.k < 1 || !tgtOK(L.t)) { if (!(T.msgT > G.t)) { T.msgT = G.t + 1; UI.sub('導彈還沒鎖定：準心對著怪物、車子、戰車、警察，等框變紅再發射。', 1.8); Sfx.click(); } return false; }
  if (!r || T.mcd > 0) { Sfx.click(); return false; }
  r.t = 3.5; r.m.visible = false; T.mcd = 0.45; const m = muzzle(v, r.x, r.y - 0.1, 0.4), s = Math.sin(v.yaw), c = Math.cos(v.yaw);
  const pj = A.launch('rpg', m.x, m.y, m.z, s, -0.05, c, null, 'player', { kind: 'rocket', vel: 34 + Math.max(0, v.speed), R: 7.5, D: 520, ignore: v, wd: { spread: 0, vel: 34 } });
  G.scene.remove(pj.mesh); pj.mesh = missileMesh(pj.mesh); G.scene.add(pj.mesh); pj.mesh.position.set(pj.x, pj.y, pj.z); pj.home = L.t; pj.heli = true; pj.life = 14; pj.sp = 34 + Math.max(0, v.speed);
  HL.stats.missiles++; HL.lastMissile = pj; Sfx.shot('rpg', 1); Sfx.tone(900, 0.25, 0.12, 'sawtooth', 300); G.shake = Math.max(G.shake, 0.25); crimeShot(v); return true;
}
/* 導彈追蹤：每格把飛行方向轉向目標（轉得動的角度有上限），速度慢慢加上去 */
function homing(dt) {
  for (const pj of A.pj) {
    if (!pj.heli) continue; pj.sp = Math.min(pj.spMax || 115, pj.sp + 62 * dt); let l = Math.hypot(pj.vx, pj.vy, pj.vz) || 1, dx = pj.vx / l, dy = pj.vy / l, dz = pj.vz / l;
    if (pj.home && !tgtOK(pj.home)) pj.home = null;
    if (pj.home && pj.t > 0.12) {
      tgtPos(pj.home, _c); let ux = _c.x - pj.x, uy = _c.y - pj.y, uz = _c.z - pj.z; const d = Math.hypot(ux, uy, uz) || 1; ux /= d; uy /= d; uz /= d;
      if (pj.blindD && d < pj.blindD) pj.home = null; /* 警方導彈：最後一段不再修正 */ const a = Math.acos(U.clamp(ux * dx + uy * dy + uz * dz, -1, 1)), mx = (pj.turn || (d < 25 ? 5 : 2.8)) * dt, k = a < 1e-4 ? 1 : Math.min(1, mx / a); dx += (ux - dx) * k; dy += (uy - dy) * k; dz += (uz - dz) * k; const q = Math.hypot(dx, dy, dz) || 1; dx /= q; dy /= q; dz /= q;
    }
    pj.vx = dx * pj.sp; pj.vy = dy * pj.sp; pj.vz = dz * pj.sp;
  }
}
/* 鎖定：準心附近看得到的車、戰車、警察、正在打你的人 */
function seek(v, dt) {
  const T = v.hl, cam = G.camera; cam.getWorldDirection(_d); T.sk = (T.sk || 0) - dt; let L = HL.lock;
  const ang = t => { tgtPos(t, _c); const ex = _c.x - cam.position.x, ey = _c.y - cam.position.y, ez = _c.z - cam.position.z, d = Math.hypot(ex, ey, ez) || 1; return Math.acos(U.clamp((ex * _d.x + ey * _d.y + ez * _d.z) / d, -1, 1)); };
  const seen = t => { tgtPos(t, _c); _m.set(v.x, v.y + 1.6, v.z); const ex = _c.x - _m.x, ey = _c.y - _m.y, ez = _c.z - _m.z, d = Math.hypot(ex, ey, ez); if (d > 280 || d < 9) return false; return W.rayHit(_m.x, _m.y, _m.z, ex / d, ey / d, ez / d, d, true) > d - 2.5; };
  if (L && (!tgtOK(L.t) || ang(L.t) > 0.3)) L = HL.lock = null;
  if (T.sk <= 0) {
    T.sk = 0.12; if (L && !seen(L.t)) { L.lost = (L.lost || 0) + 1; if (L.lost > 5) L = HL.lock = null; } else if (L) L.lost = 0;
    const cand = []; for (const q of G.vehicles) { if (q === v || q.dead || q.hp <= 0 || q.tow || q.removed) continue; const d = U.dist(q.x, q.z, v.x, v.z); if (d > 280) continue; const a = ang(q); if (a > 0.19) continue; cand.push([a * (q.police || q.copUnit || (q.spec.turret && !q.mine) ? 0.55 : q.mine ? 3 : q.ai ? 0.9 : 1.15) + d * 0.0002, q]); }
    for (const n of G.npcs) { if (n.hp <= 0 || n.indoor || !(n.type === 'cop' || n.state === 'fight' || (n.type === 'gang' && n.crew && n.crew.mode === 'hostile'))) continue; const d = U.dist(n.x, n.z, v.x, v.z); if (d > 200) continue; const a = ang(n); if (a > 0.17) continue; cand.push([a * 0.7 + d * 0.0002, n]); }
    if (G.prey) G.prey.cands(cand, v.x, v.z, 260, ang, 0.3); /* 怪物優先 */ cand.sort(G.prey ? G.prey.order : (a, b) => a[0] - b[0]); let best = null; for (let i = 0; i < Math.min(12, cand.length); i++) if (seen(cand[i][1])) { best = cand[i]; break; }
    if (best && (!L || (G.prey && G.prey.better(best[1], L)) || (best[1] !== L.t && !(L.t.und && !best[1].und) && best[0] < ang(L.t) * 0.55 - 0.01))) { L = HL.lock = { t: best[1], k: 0 }; Sfx.tone(700, 0.04, 0.08, 'square'); }
  }
  if (L) { const was = L.k; L.k = Math.min(1, L.k + dt / 0.65); if (was < 1 && L.k >= 1) { Sfx.tone(1400, 0.09, 0.14, 'square'); } else if (L.k < 1) { L.bp = (L.bp || 0) - dt; if (L.bp <= 0) { L.bp = 0.16; Sfx.tone(900, 0.03, 0.06, 'square'); } } }
}
/* 鎖定框（四個角＋距離），只改位置和顏色 */
let box = null, boxT = null;
function lockBox(on) {
  if (!on) { if (box && box._on) { box._on = false; box.style.display = 'none'; } return; }
  if (!box) { const st = document.createElement('style'); st.textContent = '#hlLock{position:fixed;left:0;top:0;width:64px;height:64px;margin:-32px 0 0 -32px;pointer-events:none;z-index:6;display:none;color:#ffd24d;--c:currentColor}#hlLock.ok{color:#ff3b30}#hlLock i{position:absolute;width:18px;height:18px;border:3px solid var(--c);filter:drop-shadow(0 0 3px rgba(0,0,0,.9))}#hlLock i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}#hlLock i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}#hlLock i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}#hlLock i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}#hlLock b{position:absolute;left:50%;top:100%;transform:translateX(-50%);white-space:nowrap;font:700 13px "Microsoft JhengHei",sans-serif;text-shadow:0 1px 3px #000,0 0 3px #000;margin-top:3px}#hlLock.ok::after{content:"";position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px;border:2px solid #ff3b30;transform:rotate(45deg)}'; document.head.appendChild(st); box = document.createElement('div'); box.id = 'hlLock'; box.innerHTML = '<i></i><i></i><i></i><i></i><b></b>'; document.body.appendChild(box); boxT = box.querySelector('b'); }
  const L = HL.lock; tgtPos(L.t, _c); const v = P().veh, d = Math.hypot(_c.x - v.x, _c.y - v.y, _c.z - v.z); _c.project(G.camera); if (_c.z > 1) { lockBox(false); return; }
  if (!box._on) { box._on = true; box.style.display = 'block'; }
  const sc = (1 + (1 - L.k) * 0.9) * U.clamp(60 / Math.max(12, d), 0.75, 1.7); box.style.transform = 'translate(' + ((_c.x + 1) / 2 * innerWidth).toFixed(1) + 'px,' + ((1 - _c.y) / 2 * innerHeight).toFixed(1) + 'px) scale(' + sc.toFixed(3) + ') rotate(' + ((1 - L.k) * 45).toFixed(1) + 'deg)';
  const ok = L.k >= 1; if (box._ok !== ok) { box._ok = ok; box.className = ok ? 'ok' : ''; } const tx = (ok ? '已鎖定 ' : '鎖定中 ') + Math.round(d) + ' 公尺'; if (boxT._t !== tx) { boxT._t = tx; boxT.textContent = tx; }
}
/* main.js 開車時每格呼叫 */
HL.drive = function (v, dt, busy, prompt) {
  const T = v.hl, tc = !!(G.touch && G.touch.on); if (!T || v.dead) return prompt;
  if (v.burn > 0) { HL.lock = null; return T.air ? '直升機中彈失控，正在往下掉！落地馬上' + (tc ? '「下車」' : '按 [F]') + '跳出去！' : '[F] 快跳出去！要爆炸了！'; }
  if (T.rpm < 0.8) return '引擎啟動中…… ' + Math.round(T.rpm / 0.8 * 100) + '%　　' + prompt;
  if (!busy) {
    seek(v, dt); if (Input.mb[0] && T.cd <= 0) fireRocket(v);
    if (Input.mpressed[2] || Input.hit('KeyX')) fireMissile(v);
  }
  const h = Math.round(v.y - T.floor), rd = T.mis.filter(q => q.t <= 0).length, m = '導彈 ' + rd + '/4';
  if (tc) return '高度 ' + h + ' 公尺　' + m + (T.air ? '' : '　[F] 下機');
  return (T.air ? '高度 ' + h + ' 公尺　' : '[空白鍵] 起飛　') + (T.air ? '[空白] 上升　[C] 下降　' : '') + '[左鍵] 飛彈　[右鍵] ' + m + (HL.lock && HL.lock.k >= 1 ? '（已鎖定）' : '') + (T.air ? '　降落後 [F] 下機' : '　[F] 下機');
};

/* ================= 下機：只能在停著的時候；停在屋頂上就站在屋頂上 ================= */
const roofIn = (b, x, z, m) => { if (!pip(b.p, x, z)) return false; const p = b.p; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if (nr(x, z, p[j], p[j + 1], p[i], p[i + 1])[3] < m * m) return false; return true; };
function roofUnder(v) { let r = null; W.eachPoly(v.x - 1, v.z - 1, v.x + 1, v.z + 1, (p, h, b) => { if (b.p && b.bb && b.i !== undefined && Math.abs(h - v.y) < 0.8 && pip(b.p, v.x, v.z)) r = b; }); return r; }
HL.roofUnder = roofUnder;
function groundExit(b) { const cx = (b.bb[0] + b.bb[2]) / 2, cz = (b.bb[1] + b.bb[3]) / 2, R0 = Math.hypot(b.bb[2] - b.bb[0], b.bb[3] - b.bb[1]) / 2; for (let R = R0 * 0.6; R < R0 + 60; R += 3) for (let a = 0; a < 16; a++) { const x = cx + Math.sin(a * 0.3927) * R, z = cz + Math.cos(a * 0.3927) * R; if (!W.blocked(x, z, 0.6) && W.obstacleH(x, z, 0.8) < 0.3) return { x, z }; } return { x: cx, z: cz }; }
function exitRoof(v, b) {
  let px = null; for (const r of [2.5, 3.2, 4.2]) { for (let a = 0; a < 12 && !px; a++) { const x = v.x + Math.cos(v.yaw + a * 0.5236) * r, z = v.z - Math.sin(v.yaw + a * 0.5236) * r; if (roofIn(b, x, z, 0.6) && !roofBoxes(b).some(q => pip(q.p, x, z)) && E.reachDist0(v, x, z) > 0.3) px = { x, z }; } if (px) break; }
  if (!px) return false;
  let dr = null; for (let k = 0; k < 60 && !dr; k++) { const x = U.lerp(b.bb[0], b.bb[2], W.hash(b.i, k)), z = U.lerp(b.bb[1], b.bb[3], W.hash(b.i, k + 99)); if (roofIn(b, x, z, 1.6) && E.reachDist0(v, x, z) > 3 && U.dist(x, z, px.x, px.z) > 2.6) dr = { x, z }; }
  const p = P(), g = groundExit(b); v.driver = null; v.inp = null; p.veh = null; p.h.g.visible = true; p.x = px.x; p.z = px.z; p.y = b.h + 0.02; p.vy = 0; p.vx = p.vz = 0; p.speed = 0; p.yaw = v.yaw; p.room = null;
  p.roof = { b, y: b.h + 0.02, dx: dr ? dr.x : 1e6, dz: dr ? dr.z : 1e6, rm: { ex: g.x, ez: g.z, b, name: '頂樓' }, heli: true };
  if (dr) { if (!W.roofDoor) W.roofDoor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), new THREE.MeshLambertMaterial({ color: 0xcfcac0 })); W.roofDoor.position.set(dr.x, b.h + 1.32, dr.z); G.scene.add(W.roofDoor); }
  Sfx.engine(false, 0); UI.sub(dr ? '降落在屋頂上。可以再上機飛走，或走到樓梯間（灰色小屋）搭電梯下樓。' : '降落在屋頂上。要離開就再上直升機。', 3.5); return true;
}
function wrapExit() {
  const x0 = G.exitVehicle; if (!x0 || x0.heli) return;
  const f = function (force) {
    const v = P().veh; if (!v || !v.spec.heli || v.dead) return x0.apply(this, arguments);
    if (!force) {
      if (v.hl.air) { UI.sub('還在天上！先降落（' + (G.touch && G.touch.on ? '按「下降」' : '按住 C') + '）才能下機。', 2); return; }
      if (W.inWater && W.inWater(v.x, v.z)) { UI.sub('下面是水，飛到岸上再下機。', 2); return; }
      const b = roofUnder(v); if (b) { if (!exitRoof(v, b)) UI.sub('這個屋頂太小了，下不去。', 2); return; }
      if (v.y > 0.6 && !W.hwAt(v.x, v.z, v.y + 0.3, -0.6)) { UI.sub('這裡沒有地方站，換個地方降落再下機。', 2); return; }
    }
    HL.lock = null; return x0.apply(this, arguments);
  };
  Object.assign(f, x0); f.heli = true; G.exitVehicle = f;
}
/* 屋頂上不會抓到樓下的車、地面也抓不到屋頂上的直升機 */
E.reachDist0 = E.reachDist;
E.reachDist = function (v, x, z) { const p = P(); if (p && (p.roof || v.spec.heli) && x === p.x && z === p.z && Math.abs((v.y || 0) - p.y) > 2.2) return 1e9; return E.reachDist0.apply(this, arguments); };
function wrapHurt() { const h0 = G.hurtPlayer; if (!h0 || h0.heli) return; const f = function (d, src) { const p = P(); if (p.veh && p.veh.spec.heli && d < 400) d *= 0.35; return h0.call(this, d, src); }; Object.assign(f, h0); f.heli = true; G.hurtPlayer = f; } // 有機身擋著

/* ================= 聲音：「噠噠噠」的旋翼聲＋渦輪 ================= */
const baseEngine = Sfx.engine;
Sfx.engine = function (on, ratio, scooter) {
  const v = G.player && G.player.veh; if (!on || !v || !v.spec.heli || !this.ctx) return baseEngine.apply(this, arguments);
  const t = this.ctx.currentTime, r = v.hl.rpm; this.eg.gain.setTargetAtTime(0.05 * r, t, 0.1); this.eo.frequency.setTargetAtTime(60 + r * 90, t, 0.2); this.ef.frequency.setTargetAtTime(300 + r * 500, t, 0.2);
  if (r > 0.15 && t >= (HL.chop || 0)) { HL.chop = t + 0.25 - 0.155 * r; this.noise(0.07, 0.1 + 0.2 * r, 260); this.tone(52, 0.06, 0.12 * r, 'sine', 38); }
};

/* ================= 每格 ================= */
HL.spawn = function (x, z, yaw, y) { const v = E.spawnVehicle('heli', x, z, yaw || 0, { fuel: 1, color: OL }); v.keep = true; if (y !== undefined) { v.y = y; v.g.position.y = y; } return v; };
const baseFx = FX.update; let dustT = 0;
FX.update = function (dt) {
  baseFx.apply(this, arguments); const p = P(); if (!p) return; wrapExit(); wrapHurt(); homing(dt);
  if (p.veh && p.roof) { p.roof = null; if (W.roofDoor) G.scene.remove(W.roofDoor); }
  for (const v of G.vehicles) {
    if (!v.hl) continue; const T = v.hl; T.cd = Math.max(0, T.cd - dt); T.mcd = Math.max(0, T.mcd - dt);
    for (const q of T.mis) if (q.t > 0) { q.t -= dt; if (q.t <= 0 && !v.dead) q.m.visible = true; }
    if (v.dead) { // 殘骸：還在空中就掉下去
      if (!T.deadT) { T.deadT = 1; T.main.rotation.z = 0.12; T.disc.visible = T.tdisc.visible = false; for (const q of T.mis) q.m.visible = false; }
      gather(v.x, v.z); const f = floorAt(v.x, v.z, v.y, v.yaw); if (v.y > f + 0.05) { T.vy = Math.min(T.vy, 0) - 14 * dt; v.y = Math.max(f, v.y + T.vy * dt); T.pitch = U.lerp(T.pitch, 0.4, dt); v.yaw += dt * 1.5; if (v.y <= f + 0.01 && G.vfx) G.vfx.boom(v.x, v.y + 0.8, v.z, 6, { kind: 'car' }); } else { T.pitch = U.lerp(T.pitch, 0.06, Math.min(1, dt * 5)); T.roll = U.lerp(T.roll, 0.14, Math.min(1, dt * 5)); }
      v.g.position.set(v.x, v.y, v.z); v.g.rotation.set(T.pitch, v.yaw, T.roll); continue;
    }
    if (v.driver !== 'player' && !v.copAI && (T.air || T.rpm > 0 || v.y > T.floor + 0.06)) fly(v, 0, 0, false, dt);
    const near2 = v.g.visible; T.ph += T.rpm * dt * 26; if (near2) { T.main.rotation.y = T.ph; T.tail.rotation.x = T.ph * 2.3; const o = U.clamp((T.rpm - 0.45) * 1.4, 0, 0.75); T.disc.material.opacity = o; T.disc.visible = T.tdisc.visible = o > 0.02; T.disc.rotation.z = -T.ph * 0.23; T.tdisc.rotation.z = T.ph * 0.4; }
    const w = T.air ? 1 : 0; v.g.position.set(v.x, v.y + w * Math.sin(G.t * 1.7) * 0.05, v.z); v.g.rotation.set(T.pitch, v.yaw, T.roll);
    if (T.rpm > 0.6 && G.vfx && near2 && v.y - T.floor < 9) { dustT -= dt; if (dustT <= 0) { dustT = 0.07; const a = Math.random() * 6.283, r = U.rand(2.5, 5); G.vfx.puff('dust', { x: v.x + Math.cos(a) * r, y: T.floor + 0.2, z: v.z + Math.sin(a) * r, vx: Math.cos(a) * U.rand(5, 9), vy: U.rand(0.2, 0.9), vz: Math.sin(a) * U.rand(5, 9), drag: 1.6, life: U.rand(0.9, 1.6), s0: 0.8, s1: U.rand(2.4, 3.6), a0: 0.3 * (1 - (v.y - T.floor) / 9), a1: 0, c0: 0xa89a82, c1: 0xc4baa8 }); } }
  }
  const on = p.veh && p.veh.hl && !p.veh.dead; if (!on) HL.lock = null; lockBox(!!(on && HL.lock && !G.busy));
};
})();
