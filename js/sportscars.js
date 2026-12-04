'use strict';
/* 跑車：六種原創造型，用 models.js 同一套曲面車身（MD._car）做出來，再各自加上自己的燈組、進氣口、尾翼、排氣管、輪框。
   雷鋒（中置引擎楔形超跑）、長征（長車頭雙門 GT）、風箏（敞篷雙座）、蠻牛（肌肉車）、疾風（日系寬體改裝）、流光（電動超跑）。
   沒有仿任何真實品牌的外型、燈形或標誌。
   做法跟 trucks.js 一樣：包住 G.models 的 vehGeo / glassGeo / driverGeo / vehInfo / carTop / updateWheels / initWheels，其他車照舊。
   車子怎麼開（數值、車流比例）在 entities.js 的 VSPEC 與 spawnTraffic。 */
(function () {
const MD = G.models, K = MD._car, CARS = K.CARS, stAt = K.stAt, shade = K.shade, H2 = Math.PI / 2;
const PAINT = K.PAINT, PLASTIC = K.PLASTIC, CHROME = K.CHROME, MATTE = K.MATTE, GLOSS = [0.12, 0.45, 0], CARBON = [0.3, 0.35, 0], RUBBER = [0.92, 0, 0], ALU = [0.24, 0.9, 0], GLASSP = [0.06, 0.9, 0];
const P = (b, a) => b.pbr(a[0], a[1], a[2]);
const BLACK = 0x0b0b0c, DARK = 0x151517, CHROMEC = 0xd8dade, RED = 0xc81414, AMBER = 0xff9a2a;
const cache = new Map();
function cg(key, fn) { let g = cache.get(key); if (!g) { const b = new Batch(); fn(b); g = b.geo(); cache.set(key, g); } return g; }

/* ================= 車身斷面（st：[z, 半寬, 底, 腰線]；cz：車艙各段；yr：車頂高） ================= */
const SC = {
  super: { name: '雷鋒超跑', C: { hw: 1.0, R: 0.355, WW: 0.3, fa: 1.42, ra: -1.36, tx: 0.86, yr: 1.13, wi: 0.27, pil: [2], two: true, noLamp: true,
    st: [[-2.3, 0.86, 0.3, 0.8], [-2.24, 0.96, 0.22, 0.89], [-2.0, 1.0, 0.16, 0.93], [-1.2, 1.0, 0.13, 0.91], [-0.4, 0.98, 0.12, 0.86], [0.4, 0.97, 0.12, 0.8], [1.2, 0.97, 0.12, 0.72], [1.8, 0.94, 0.13, 0.64], [2.15, 0.86, 0.14, 0.55], [2.3, 0.76, 0.15, 0.45]],
    cz: [-1.32, -0.62, -0.22, -0.14, 0.2, 1.22] },
    wheels: { fr: 0.33, fw: 0.26, rr: 0.355, rw: 0.33, style: 'y10', rim: 0x2a2c30, cal: 0xf2c40f },
    paint: [0x7ed321, 0xff6a00, 0x6a2c91, 0xf6c400, 0x2b2b2e, 0xf2f2f0, 0xc0182a] },
  gt: { name: '長征 GT', C: { hw: 0.97, R: 0.35, WW: 0.28, fa: 1.52, ra: -1.42, tx: 0.84, yr: 1.27, wi: 0.25, pil: [2], two: true, noLamp: true,
    st: [[-2.38, 0.78, 0.3, 0.73], [-2.3, 0.88, 0.24, 0.87], [-2.05, 0.95, 0.17, 0.91], [-1.3, 0.97, 0.15, 0.89], [-0.4, 0.95, 0.15, 0.85], [0.6, 0.95, 0.15, 0.8], [1.6, 0.94, 0.15, 0.77], [2.1, 0.9, 0.17, 0.71], [2.3, 0.84, 0.2, 0.63], [2.38, 0.76, 0.25, 0.53]],
    cz: [-1.95, -0.85, -0.45, -0.37, -0.05, 0.85] },
    wheels: { fr: 0.34, fw: 0.26, rr: 0.35, rw: 0.3, style: 'twin5', rim: 0xc9ccd1, cal: 0xc0182a },
    paint: [0x1d3f8a, 0xb8bcc2, 0x1f4a35, 0x6b1426, 0x141416, 0xe8e4da] },
  roadster: { name: '風箏敞篷跑車', open: true, C: { hw: 0.88, R: 0.31, WW: 0.23, fa: 1.28, ra: -1.22, tx: 0.76, yr: 1.12, wi: 0.2, pil: [2], two: true, noLamp: true,
    st: [[-2.0, 0.74, 0.3, 0.74], [-1.94, 0.84, 0.24, 0.82], [-1.7, 0.88, 0.18, 0.84], [-1.05, 0.88, 0.16, 0.83], [-0.92, 0.88, 0.16, 0.68], [0.4, 0.86, 0.16, 0.66], [0.62, 0.86, 0.16, 0.72], [1.3, 0.87, 0.16, 0.74], [1.75, 0.84, 0.18, 0.67], [1.94, 0.78, 0.21, 0.58], [2.0, 0.7, 0.25, 0.5]],
    cz: [-0.95, -0.85, -0.5, -0.45, 0.25, 0.62] },
    wheels: { fr: 0.31, fw: 0.22, rr: 0.31, rw: 0.24, style: 'mesh', rim: 0xc9ccd1, cal: 0xb8bcc2 },
    paint: [0xb5121b, 0x1e4d2b, 0xe9e1c8, 0x8fa6c4, 0x101012] },
  muscle: { name: '蠻牛肌肉車', C: { hw: 0.98, R: 0.37, WW: 0.3, fa: 1.58, ra: -1.45, tx: 0.82, yr: 1.3, wi: 0.2, pil: [2], two: true, noLamp: true,
    st: [[-2.45, 0.86, 0.32, 0.84], [-2.4, 0.95, 0.24, 0.93], [-2.2, 0.98, 0.18, 0.93], [-1.3, 0.98, 0.16, 0.91], [-0.6, 0.94, 0.16, 0.87], [0.6, 0.93, 0.16, 0.87], [1.6, 0.94, 0.16, 0.87], [2.2, 0.94, 0.18, 0.86], [2.38, 0.92, 0.22, 0.83], [2.45, 0.9, 0.3, 0.81]],
    cz: [-1.45, -0.75, -0.3, -0.22, 0.1, 0.85] },
    wheels: { fr: 0.34, fw: 0.26, rr: 0.37, rw: 0.34, style: 'slot5', rim: 0xa9adb3, cal: 0xc0182a },
    paint: [0xe4571b, 0xf2c400, 0x1f4fb4, 0x141416, 0x2e6b3a, 0x8a1a1a], stripes: [0x111111, 0x111111, 0xf4f4f4, 0xc0182a, 0xf4f4f4, 0xf4f4f4] },
  tuner: { name: '疾風改裝車', C: { hw: 0.97, R: 0.33, WW: 0.28, fa: 1.4, ra: -1.32, tx: 0.86, yr: 1.3, wi: 0.22, pil: [2], two: true, noLamp: true,
    st: [[-2.22, 0.82, 0.3, 0.81], [-2.16, 0.92, 0.22, 0.92], [-1.95, 0.97, 0.15, 0.94], [-1.2, 0.96, 0.13, 0.9], [-0.3, 0.93, 0.13, 0.86], [0.6, 0.93, 0.13, 0.84], [1.4, 0.94, 0.13, 0.8], [1.9, 0.92, 0.14, 0.74], [2.12, 0.86, 0.16, 0.66], [2.22, 0.78, 0.19, 0.56]],
    cz: [-1.7, -1.0, -0.35, -0.27, 0.15, 0.95] },
    wheels: { fr: 0.33, fw: 0.27, rr: 0.33, rw: 0.3, style: 'dish6', rim: 0xb08a3e, cal: 0x1f5fd0 },
    paint: [0xf4f4f2, 0x1d4fa8, 0x5b2a86, 0x141416, 0xf2c400, 0xd8dde2], decal: [0xd0102a, 0xf4f4f4, 0xf2c400, 0xd0102a, 0x141416, 0x1d4fa8] },
  ev: { name: '流光電動超跑', C: { hw: 0.99, R: 0.35, WW: 0.28, fa: 1.45, ra: -1.4, tx: 0.86, yr: 1.17, wi: 0.26, pil: [2], two: true, noLamp: true,
    st: [[-2.35, 0.82, 0.3, 0.8], [-2.28, 0.93, 0.22, 0.88], [-2.0, 0.98, 0.15, 0.9], [-1.2, 0.99, 0.13, 0.86], [-0.3, 0.97, 0.13, 0.82], [0.6, 0.97, 0.13, 0.78], [1.5, 0.96, 0.13, 0.72], [2.0, 0.92, 0.14, 0.64], [2.25, 0.85, 0.16, 0.55], [2.35, 0.76, 0.2, 0.46]],
    cz: [-1.9, -0.95, -0.25, -0.17, 0.25, 1.15] },
    wheels: { fr: 0.35, fw: 0.27, rr: 0.35, rw: 0.3, style: 'aero', rim: 0xe6e8ea, cal: 0xff7a1a },
    paint: [0xf2f3f5, 0xa9b0b8, 0x19b5c9, 0x6a6e74, 0x101114, 0x2a3f6e] },
};
for (const k in SC) { const S = SC[k], C = S.C; C.seams = [C.cz[2], C.cz[C.cz.length - 1] - 0.05]; CARS[k] = C; S.zf = C.st[C.st.length - 1][0]; S.zr = C.st[0][0]; }
const isSport = t => !!SC[t];

/* ================= 共用的小工具 ================= */
/* 車身頂面在 (x, z) 的高度（跟 bodyRing 的斷面一致：中間平、往兩側圓下去） */
function topY(C, x, z) {
  const s = stAt(C.st, z), w = s.w, hgt = s.y1 - s.y0, ti = Math.min(0.16, hgt * 0.3), ax = Math.abs(x);
  if (ax <= w * 0.55) return s.y1 + 0.012 - 0.004 * ax / (w * 0.55);
  if (ax <= w - 0.06) return U.lerp(s.y1 + 0.008, s.y1 - 0.03, (ax - w * 0.55) / (w * 0.45 - 0.06));
  return U.lerp(s.y1 - 0.03, s.y1 - ti, Math.min(1, (ax - (w - 0.06)) / 0.06));
}
/* 沿著頂面的一條帶子（條紋、碳纖引擎蓋、玻璃車頂…）：x0..x1、z0..z1，lift 抬高一點避免閃爍 */
function topStrip(b, C, x0, x1, z0, z1, color, lift, nz, yfn) {
  const rows = [], n = nz || Math.max(2, Math.ceil(Math.abs(z1 - z0) / 0.12));
  for (let i = 0; i <= n; i++) { const z = U.lerp(z0, z1, i / n), r = []; for (let j = 0; j <= 4; j++) { const x = U.lerp(x0, x1, j / 4); r.push([x, (yfn ? yfn(x, z) : topY(C, x, z)) + (lift || 0.004), z]); } rows.push(r); }
  b.surf(rows, { color, flip: (z1 < z0) !== (x1 < x0) }); /* 法線朝上 */
}
/* 車艙頂（擋風玻璃和後窗之間）在 z 的高度 */
function roofY(C, z) { const cz = C.cz, n = cz.length; if (z >= cz[1] && z <= cz[n - 2]) return C.yr + 0.012; return -1; }
const front = (S, d) => S.zf + (d || 0), rear = (S, d) => S.zr - (d || 0);
function lamp(b, x, y, z, w, h, d, color, e, lampE, ry) { b.pbr(0.15, 0.1, e * lampE); b.box(x, y, z, w, h, d, { color: lampE ? color : (color === AMBER ? 0x3a2a12 : color === RED || color === 0xff2a2a ? 0x2a1010 : 0x2a2a2a), ry }); }
function lampDisc(b, x, y, z, r, sgn, color, e, lampE) { b.pbr(0.12, 0.1, e * lampE); b.disc(x, y, z, r, 16, { axis: 'z', sign: sgn, color: lampE ? color : 0x2a2a2a }); }
/* 斜的一條燈（z 平面上），角度 a */
function slantBar(b, x, y, z, len, th, a, color, e, lampE) { b.setM(Batch.M(x, y, z, 0, 0, a)); lamp(b, 0, 0, 0, len, th, 0.01, color, e, lampE); b.setM(null); }
function poly(b, pts, r, color, seg) { for (let i = 0; i < pts.length - 1; i++) b.tube(pts[i], pts[i + 1], r, r, seg || 6, { color, capA: i === 0, capB: true }); }
/* 排氣尾管：沿 -z 的短管、裡面黑的；shape 'oval' 就壓扁 */
function tip(b, x, y, z, r, len, col, oval) {
  P(b, CHROME); if (oval) { b.setM(Batch.M(x, y, z, 0, 0, 0)); b.ell(0, 0, -len / 2, r * 1.5, r, len / 2, { color: col, w: 12, h: 4 }); b.setM(null); b.pbr(0.9, 0, 0); b.disc(x, y, z - len - 0.002, r * 0.8, 12, { axis: 'z', sign: -1, color: 0x050505 }); return; }
  b.tube([x, y, z], [x, y, z - len], r, r, 12, { color: col, round: false }); b.pbr(0.9, 0, 0); b.disc(x, y, z - len - 0.001, r * 0.82, 12, { axis: 'z', sign: -1, color: 0x050505 });
}
/* 車牌（台灣的白底牌） */
function plate(b, z, y, sgn) { K.plate(b, z, y, sgn); }
/* 後照鏡：車身同色的鏡殼＋黑色支架；cam 為電動車的攝影機鏡頭 */
function mirrors(b, C, paint, cam) {
  const az = C.cz[C.cz.length - 1] - 0.12, as = stAt(C.st, az);
  for (const s of [-1, 1]) {
    const bx = s * (as.w - 0.02), mx = s * (as.w + (cam ? 0.1 : 0.15)), my = as.y1 + (cam ? 0.07 : 0.1);
    P(b, PLASTIC); b.tube([bx, as.y1 + 0.03, az + 0.02], [mx - s * 0.04, my, az - 0.04], 0.014, 0.012, 5, { color: BLACK });
    P(b, PAINT); b.ell(mx, my, az - 0.06, cam ? 0.05 : 0.08, cam ? 0.03 : 0.045, cam ? 0.06 : 0.075, { color: paint, w: 8, h: 5 });
    if (cam) { b.pbr(0.05, 0.6, 0); b.disc(mx, my, az - 0.121, 0.016, 8, { axis: 'z', sign: -1, color: 0x101418 }); }
    else { b.pbr(0.04, 1, 0); b.ell(mx, my, az - 0.12, 0.07, 0.038, 0.004, { color: 0xa9b8c6, w: 8, h: 4 }); }
  }
}
/* 門縫、隱藏式門把、側裙 */
function doors(b, C, paint, flush) {
  const z1 = C.cz[C.cz.length - 1] - 0.08, z0 = C.cz[2] - 0.02;
  for (const s of [-1, 1]) {
    P(b, MATTE);
    for (const z of [z0, z1]) { const q = stAt(C.st, z); b.box(s * (q.w + 0.005), (q.y0 + q.y1) / 2 + 0.04, z, 0.006, (q.y1 - q.y0) * 0.7, 0.012, { color: 0x050506 }); }
    const hz = z0 + 0.22, q = stAt(C.st, hz);
    if (flush) { b.pbr(0.2, 0.1, 0.25); b.box(s * (q.w + 0.006), q.y1 - 0.12, hz, 0.006, 0.012, 0.16, { color: 0xdfe7ee }); }
    else { P(b, CHROME); b.box(s * (q.w + 0.006), q.y1 - 0.12, hz, 0.012, 0.022, 0.14, { color: CHROMEC }); }
    P(b, PLASTIC); const zs0 = C.ra + 0.45, zs1 = C.fa - 0.45, qs = stAt(C.st, (zs0 + zs1) / 2); b.box(s * (qs.w - 0.01), qs.y0 + 0.05, (zs0 + zs1) / 2, 0.05, 0.08, zs1 - zs0, { color: BLACK, bottom: true }); // 側裙
  }
}
function wipers(b, C) { const zF = C.cz[C.cz.length - 1], q = stAt(C.st, zF); P(b, PLASTIC); for (const x of [-0.48, 0.12]) { b.setM(Batch.M(x, q.y1 + 0.03, zF - 0.06, 0, 0.1, 0)); b.box(0.2, 0, 0, 0.42, 0.012, 0.02, { color: 0x0a0a0a }); b.setM(null); } }
/* 擴散器：車尾下方的黑色底板＋幾片直立導流鰭 */
function diffuser(b, S, C, n, y0, h) { const z = rear(S), w = C.st[0][1] * 0.8; P(b, CARBON); b.box(0, y0 + h / 2, z + 0.06, w * 2, h, 0.16, { color: 0x101012, bottom: true }); for (let k = 0; k < n; k++) b.box(-w * 0.8 + k * w * 1.6 / (n - 1), y0 + h / 2 - 0.01, z - 0.02, 0.012, h * 0.9, 0.12, { color: 0x1a1a1c }); }
/* 碳纖前下巴 */
function splitter(b, S, C, y, ext) { const s = C.st[C.st.length - 1]; P(b, CARBON); b.box(0, y, front(S, ext / 2 - 0.04), s[1] * 2.15, 0.025, ext + 0.08, { color: 0x101012, bottom: true }); }
/* 黑網進氣口：z 平面上 */
function intake(b, x, y, z, w, h, sgn, fins) {
  P(b, MATTE); b.box(x, y, z, w, h, 0.02, { color: 0x060607 });
  P(b, PLASTIC); for (let k = 1; k < (fins || 4); k++) b.box(x, y - h / 2 + k * h / (fins || 4), z + sgn * 0.012, w * 0.96, 0.008, 0.008, { color: 0x2a2b2e });
}

/* ================= 各車細節 ================= */
/* 側面的一塊四邊形（進氣口、貼紙）：pts 是 [z, y] 四點，貼在 x = s*(半寬 + 0.004) */
function sideQuad(b, C, s, pts, color, lift) {
  const col = Batch.rgb(color), n = [s, 0, 0], P3 = q => [s * (stAt(C.st, q[0]).w + (lift || 0.005)), q[1], q[0]];
  const a = P3(pts[0]), c = P3(pts[1]), d = P3(pts[2]), e = P3(pts[3]); b.fan3(a, c, d, n, col); b.fan3(a, d, e, n, col);
}
/* 沿著頂面的一小塊（頭燈、通風口）：中心 (x, z)，依車頭斜度傾斜 */
function onTop(b, C, x, z, fn) { const dz = 0.08, sl = (topY(C, x, z + dz) - topY(C, x, z - dz)) / (2 * dz); b.setM(Batch.M(x, topY(C, x, z), z, -Math.atan(sl), 0, 0)); fn(); b.setM(null); }
function glassRoof(b, C) { const cz = C.cz, n = cz.length, xr = (C.hw - C.wi) * 0.62; P(b, GLOSS); topStrip(b, C, -xr, xr, cz[1] + 0.06, cz[n - 2] - 0.06, 0x0d1117, 0.006, 8, () => C.yr + 0.012); }

function superDetails(b, S, C, paint, lampE, lod) {
  const zf = front(S), zr = rear(S), carbon = 0x111113;
  for (const s of [-1, 1]) { // 頭燈：細長燈罩＋斜上去的日行燈
    P(b, GLOSS); b.box(s * 0.5, 0.385, zf + 0.004, 0.3, 0.052, 0.02, { color: 0x0b0c0f });
    lamp(b, s * 0.48, 0.388, zf + 0.016, 0.24, 0.014, 0.008, 0xf4f8ff, 2.2, lampE); slantBar(b, s * 0.62, 0.36, zf + 0.016, 0.11, 0.012, s * 0.55, 0xf4f8ff, 1.8, lampE);
    if (!lod) { intake(b, s * 0.5, 0.25, zf + 0.011, 0.24, 0.15, 1, 3); lamp(b, s * 0.72, 0.3, zf - 0.02, 0.06, 0.03, 0.04, AMBER, 0.5, lampE); }
  }
  if (lod) { lamp(b, 0, 0.72, zr - 0.006, 1.5, 0.03, 0.01, 0xff2a2a, 1.6, lampE); glassRoof(b, C); return; }
  intake(b, 0, 0.33, zf + 0.011, 0.5, 0.12, 1, 4); splitter(b, S, C, 0.15, 0.1); plate(b, zf + 0.024, 0.2, 1);
  for (const x of [-0.28, 0.28]) onTop(b, C, x, 1.9, () => { P(b, MATTE); b.box(0, 0.006, 0, 0.22, 0.01, 0.2, { color: 0x060607 }); P(b, PAINT); for (let k = 0; k < 4; k++) b.box(0, 0.012, -0.075 + k * 0.05, 0.22, 0.008, 0.012, { color: shade(paint, 0.7) }); }); // 引擎蓋散熱口
  for (const s of [-1, 1]) { // 車門後面的大進氣口
    sideQuad(b, C, s, [[-0.32, 0.72], [-0.98, 0.76], [-0.98, 0.42], [-0.58, 0.42]], 0x060607, 0.006);
    P(b, PAINT); for (const y of [0.52, 0.6, 0.68]) b.box(s * (stAt(C.st, -0.75).w + 0.008), y, -0.75, 0.01, 0.012, 0.42, { color: shade(paint, 0.75) });
  }
  P(b, MATTE); for (let k = 0; k < 6; k++) { const z = -1.5 - k * 0.1; b.box(0, topY(C, 0, z) + 0.006, z, 0.6, 0.012, 0.05, { color: 0x060607 }); } // 引擎蓋百葉
  P(b, GLOSS); b.box(0, 0.72, zr - 0.004, 1.56, 0.06, 0.012, { color: 0x0b0c0f }); lamp(b, 0, 0.72, zr - 0.012, 1.5, 0.022, 0.008, 0xff2a2a, 1.6, lampE); // 貫穿式尾燈
  for (const s of [-1, 1]) { lamp(b, s * 0.78, 0.6, zr - 0.01, 0.025, 0.2, 0.01, 0xff2a2a, 1.4, lampE); lamp(b, s * 0.5, 0.66, zr - 0.012, 0.12, 0.018, 0.008, 0xf2f2f2, 0, lampE); }
  diffuser(b, S, C, 6, 0.24, 0.2); tip(b, -0.13, 0.46, zr - 0.004, 0.055, 0.05, 0x8a8d92); tip(b, 0.13, 0.46, zr - 0.004, 0.055, 0.05, 0x8a8d92); plate(b, zr - 0.014, 0.58, -1);
  P(b, CARBON); b.setM(Batch.M(0, 0.905, zr + 0.13, -0.25, 0, 0)); b.box(0, 0, 0, 1.5, 0.022, 0.16, { color: carbon }); b.setM(null); // 小鴨尾
  glassRoof(b, C); mirrors(b, C, paint); doors(b, C, paint, true); wipers(b, C);
}
function gtDetails(b, S, C, paint, lampE, lod) {
  const zf = front(S), zr = rear(S);
  for (const s of [-1, 1]) { // 杏仁形頭燈，往後包到葉子板
    b.setM(Batch.M(s * 0.55, 0.49, zf - 0.04, 0, s * 0.32, 0)); P(b, GLOSS); b.ell(0, 0, 0, 0.19, 0.055, 0.1, { color: 0x0b0c0f, w: 12, h: 6 }); b.pbr(0.08, 0.3, lampE * 0.4); b.ell(0, 0.004, 0.012, 0.17, 0.045, 0.09, { color: lampE ? 0xdfe7ee : 0x2a2a2a, w: 12, h: 6 }); b.setM(null);
    for (const q of [0.48, 0.62]) { lampDisc(b, s * q, 0.495, zf + 0.04, 0.028, 1, 0xffffff, 2.2, lampE); }
    if (!lod) for (let k = 0; k < 3; k++) lamp(b, s * (0.46 + k * 0.08), 0.455, zf + 0.035, 0.05, 0.01, 0.01, 0xf4f8ff, 1.6, lampE); // 三段日行燈
  }
  P(b, PLASTIC); b.box(0, 0.36, zf + 0.006, 0.66, 0.17, 0.02, { color: 0x08080a }); // 大水箱罩
  if (lod) { lamp(b, 0, 0.66, zr - 0.006, 1.3, 0.04, 0.01, 0xff2a2a, 1.2, lampE); return; }
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) b.box(-0.28 + i * 0.07, 0.3 + j * 0.04, zf + 0.018, 0.035, 0.018, 0.008, { color: 0x2a2b2e }); // 網格
  P(b, CHROME); poly(b, [[-0.33, 0.27, zf + 0.02], [0.33, 0.27, zf + 0.02], [0.35, 0.445, zf + 0.02], [-0.35, 0.445, zf + 0.02], [-0.33, 0.27, zf + 0.02]], 0.011, CHROMEC, 5);
  for (const s of [-1, 1]) intake(b, s * 0.56, 0.31, zf + 0.011, 0.2, 0.08, 1, 2);
  P(b, PLASTIC); b.box(0, 0.255, zf - 0.02, 1.4, 0.02, 0.1, { color: 0x101012, bottom: true }); plate(b, zf + 0.024, 0.2, 1);
  for (const x of [-0.32, 0.32]) for (let k = 0; k < 6; k++) { const z = 1.2 + k * 0.16; onTop(b, C, x, z, () => { P(b, PAINT); b.box(0, 0.008, 0, 0.03, 0.016, 0.17, { color: shade(paint, 1.12) }); }); } // 引擎蓋上兩條隆起線
  for (const s of [-1, 1]) { const z = C.fa - 0.62, w = stAt(C.st, z).w; P(b, CHROME); for (const y of [0.56, 0.61, 0.66]) b.box(s * (w + 0.008), y, z, 0.012, 0.014, 0.22, { color: CHROMEC }); P(b, MATTE); b.box(s * (w + 0.004), 0.61, z, 0.006, 0.14, 0.24, { color: 0x060607 }); } // 側鰓
  P(b, GLOSS); b.box(0, 0.66, zr - 0.004, 1.34, 0.055, 0.012, { color: 0x0b0c0f }); lamp(b, 0, 0.66, zr - 0.012, 1.2, 0.01, 0.006, 0xff2a2a, 1.2, lampE);
  for (const s of [-1, 1]) for (const q of [0.5, 0.63]) { P(b, CHROME); b.disc(s * q, 0.66, zr - 0.014, 0.042, 16, { axis: 'z', sign: -1, color: 0x6a6d72 }); lampDisc(b, s * q, 0.66, zr - 0.016, 0.034, -1, 0xff2a2a, 1.8, lampE); }
  diffuser(b, S, C, 4, 0.26, 0.12); for (const x of [-0.56, -0.42, 0.42, 0.56]) tip(b, x, 0.36, zr - 0.004, 0.032, 0.05, 0xb8bcc2, true); plate(b, zr - 0.014, 0.5, -1);
  mirrors(b, C, paint); doors(b, C, paint, false); wipers(b, C);
}
/* 敞篷：擋風玻璃框、座艙、座椅、防滾架、頭枕整流罩 */
const RD = { wz0: 0.6, wy0: 0.73, wx0: 0.68, wz1: 0.31, wy1: 1.11, wx1: 0.62 };
function roadWindshieldRows() { const r0 = [], r1 = []; for (let j = 0; j <= 6; j++) { const t = j / 6, x0 = U.lerp(-RD.wx0, RD.wx0, t), x1 = U.lerp(-RD.wx1, RD.wx1, t), bow = Math.sin(t * Math.PI) * 0.03; r0.push([x0, RD.wy0, RD.wz0 + bow]); r1.push([x1, RD.wy1, RD.wz1 + bow]); } return [r0, r1]; }
function roadsterDetails(b, S, C, paint, lampE, lod, o) {
  const zf = front(S), zr = rear(S), trim = o.trim || 0xa0703a;
  for (const s of [-1, 1]) { // 罩在葉子板上的橢圓頭燈
    onTop(b, C, s * 0.58, 1.66, () => { P(b, CHROME); b.ell(0, 0.01, 0, 0.1, 0.055, 0.14, { color: CHROMEC, w: 12, h: 6 }); b.pbr(0.06, 0.4, lampE * 0.9); b.ell(0, 0.022, 0.01, 0.085, 0.048, 0.125, { color: lampE ? 0xeef4ff : 0x2a2a2a, w: 12, h: 6 }); });
    lamp(b, s * 0.58, 0.42, zf - 0.03, 0.08, 0.04, 0.04, AMBER, 0.5, lampE);
  }
  P(b, MATTE); b.ell(0, 0.35, zf - 0.015, 0.26, 0.075, 0.03, { color: 0x060607, w: 14, h: 6 }); // 橢圓水箱口
  P(b, PLASTIC); topStrip(b, C, -(0.86 - 0.1), 0.86 - 0.1, -0.88, 0.58, 0x2a2420, 0.008, 10); // 座艙地毯
  if (!lod) { P(b, CHROME); const ring = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 2; ring.push([Math.cos(a) * 0.27, 0.35 + Math.sin(a) * 0.08, zf + 0.012]); } poly(b, ring, 0.01, CHROMEC, 4); for (let k = -2; k <= 2; k++) b.box(k * 0.09, 0.35, zf + 0.015, 0.01, 0.12, 0.008, { color: 0x6a6d72 }); }
  // 擋風玻璃框
  P(b, PAINT); const [r0, r1] = roadWindshieldRows(); for (const s of [0, r0.length - 1]) b.tube(r0[s], r1[s], 0.022, 0.018, 6, { color: paint });
  for (let j = 0; j < r1.length - 1; j++) b.tube(r1[j], r1[j + 1], 0.02, 0.02, 6, { color: paint, round: false });
  P(b, PLASTIC); for (let j = 0; j < r0.length - 1; j++) b.tube(r0[j], r0[j + 1], 0.016, 0.016, 5, { color: BLACK, round: false }); b.box(0, 1.07, 0.36, 0.18, 0.045, 0.02, { color: 0x101012 }); // 車內後視鏡
  for (const sx of [-0.38, 0.38]) { // 座椅（高椅背、頭枕一體）、防滾架、整流罩
    P(b, MATTE); b.box(sx, 0.73, -0.32, 0.44, 0.08, 0.46, { color: trim });
    b.setM(Batch.M(sx, 0.98, -0.6, -0.2, 0, 0)); b.box(0, 0, 0, 0.44, 0.5, 0.1, { color: trim }); b.box(0, 0.05, 0.052, 0.3, 0.36, 0.006, { color: shade(trim, 0.8) }); b.setM(null);
    b.ell(sx, 1.24, -0.68, 0.12, 0.085, 0.06, { color: trim, w: 8, h: 5 });
    if (!lod) { P(b, CHROME); const hoop = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; hoop.push([sx + Math.cos(a) * 0.16, 0.82 + Math.sin(a) * 0.4, -0.84]); } poly(b, hoop, 0.022, CHROMEC, 6); }
    P(b, PAINT); b.ell(sx, 0.83, -1.2, 0.17, 0.13, 0.42, { color: paint, w: 10, h: 5, t1: H2 });
  }
  if (lod) { lamp(b, 0, 0.62, zr - 0.006, 1.2, 0.05, 0.01, 0xff2a2a, 1.2, lampE); return; }
  P(b, PLASTIC); b.box(0, 0.8, 0.5, 1.3, 0.12, 0.16, { color: 0x1c1d20 }); b.box(0, 0.75, -0.05, 0.2, 0.12, 0.8, { color: 0x1c1d20 }); // 儀表台、中央扶手
  for (const q of [0.3, 0.46]) { b.pbr(0.3, 0, lampE * 0.5); b.disc(q, 0.82, 0.418, 0.045, 14, { axis: 'z', sign: -1, color: 0xe8e4d4 }); P(b, CHROME); b.disc(q, 0.82, 0.421, 0.052, 14, { axis: 'z', sign: -1, color: 0x6a6d72 }); }
  P(b, CHROME); b.tube([0, 0.8, 0.12], [0, 0.92, 0.1], 0.008, 0.008, 4, { color: 0x9a9da2 }); b.ell(0, 0.93, 0.1, 0.022, 0.022, 0.022, { color: 0x111111, w: 6, h: 4 }); // 排檔桿
  { const c = [0.38, 0.88, 0.22]; P(b, MATTE); for (let k = 0; k < 12; k++) { const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2; b.tube([c[0] + Math.cos(a0) * 0.16, c[1] + Math.sin(a0) * 0.15, c[2] - Math.sin(a0) * 0.05], [c[0] + Math.cos(a1) * 0.16, c[1] + Math.sin(a1) * 0.15, c[2] - Math.sin(a1) * 0.05], 0.015, 0.015, 4, { color: 0x5a3a1e, round: false }); } b.tube(c, [0.38, 0.8, 0.42], 0.02, 0.025, 5, { color: 0x151517, round: false }); }
  P(b, MATTE); for (const s of [-1, 1]) poly(b, [[s * 0.8, 0.69, -0.86], [s * 0.82, 0.69, 0.5]], 0.025, 0x141414); poly(b, [[-0.8, 0.7, -0.88], [0.8, 0.7, -0.88]], 0.025, 0x141414); // 座艙邊緣的皮革包邊
  for (const s of [-1, 1]) for (const q of [0.48, 0.63]) { P(b, CHROME); b.disc(s * q, 0.63, zr - 0.012, 0.055, 16, { axis: 'z', sign: -1, color: CHROMEC }); lampDisc(b, s * q, 0.63, zr - 0.015, 0.044, -1, 0xff2a2a, 1.4, lampE); }
  P(b, CHROME); for (const s of [-1, 1]) b.box(s * 0.55, 0.42, zr - 0.03, 0.42, 0.04, 0.06, { color: CHROMEC }); tip(b, 0.36, 0.32, zr - 0.004, 0.032, 0.06, CHROMEC); tip(b, 0.46, 0.32, zr - 0.004, 0.032, 0.06, CHROMEC); plate(b, zr - 0.014, 0.52, -1);
  for (let k = 0; k < 3; k++) b.box(0, topY(C, 0, -1.6) + 0.04, -1.45 - k * 0.18, 0.7, 0.012, 0.012, { color: CHROMEC }); for (const s of [-1, 1]) b.box(s * 0.35, topY(C, 0, -1.6) + 0.03, -1.63, 0.012, 0.03, 0.4, { color: CHROMEC }); // 行李架
  for (const s of [-1, 1]) { P(b, CHROME); b.tube([s * 0.82, 0.72, 0.5], [s * 0.94, 0.78, 0.46], 0.01, 0.01, 4, { color: CHROMEC }); b.ell(s * 0.96, 0.79, 0.45, 0.05, 0.035, 0.05, { color: CHROMEC, w: 8, h: 5 }); } // 子彈型後照鏡
  doors(b, C, paint, false);
}
function muscleDetails(b, S, C, paint, lampE, lod, o) {
  const zf = front(S), zr = rear(S), stripe = o.stripe;
  P(b, PLASTIC); b.box(0, 0.62, zf + 0.004, 1.62, 0.25, 0.02, { color: 0x060607 }); // 內凹的整排水箱罩
  for (const s of [-1, 1]) for (const q of [0.58, 0.79]) { P(b, CHROME); b.disc(s * q, 0.62, zf + 0.016, 0.076, 16, { axis: 'z', sign: 1, color: CHROMEC }); lampDisc(b, s * q, 0.62, zf + 0.019, 0.058, 1, 0xfff6e2, 2, lampE); } // 四顆圓燈
  P(b, CHROME); b.box(0, 0.42, zf + 0.03, 1.86, 0.08, 0.12, { color: CHROMEC }); // 鍍鉻保桿
  if (stripe !== undefined) { // 雙條賽車紋：引擎蓋（跟著動力隆起）、車頂、行李箱
    const bul = (x, z) => { const u = x / 0.34, w = (z - 1.3) / 0.95, q = 1 - u * u - w * w; return q > 0 ? 0.06 * Math.sqrt(q) : 0; };
    P(b, PAINT); const cz = C.cz, n = cz.length;
    for (const [x0, x1] of [[0.06, 0.22], [-0.22, -0.06]]) { topStrip(b, C, x0, x1, cz[n - 1] + 0.02, zf - 0.02, stripe, 0.005, 14, (x, z) => topY(C, x, z) + bul(x, z)); topStrip(b, C, x0, x1, cz[1] + 0.04, cz[n - 2] - 0.04, stripe, 0.006, 6, () => C.yr + 0.012); topStrip(b, C, x0, x1, zr + 0.03, cz[0] - 0.02, stripe, 0.005, 8); }
  }
  P(b, PAINT); b.ell(0, topY(C, 0, 1.3) - 0.004, 1.3, 0.34, 0.06, 0.95, { color: paint, w: 12, h: 4, t1: H2 }); // 動力隆起
  b.box(0, topY(C, 0, 1.76) + 0.075, 1.76, 0.36, 0.07, 0.26, { color: paint }); P(b, MATTE); b.box(0, topY(C, 0, 1.76) + 0.075, 1.892, 0.3, 0.05, 0.006, { color: 0x050505 }); // 進氣口
  if (lod) { lamp(b, 0, 0.74, zr - 0.006, 1.6, 0.1, 0.01, 0xff2a2a, 1, lampE); return; }
  for (let k = 0; k < 4; k++) { P(b, CHROME); b.box(0, 0.53 + k * 0.06, zf + 0.012, 1.0, 0.012, 0.008, { color: 0x8a8d92 }); }
  P(b, CHROME); b.box(0, 0.62, zf + 0.02, 0.14, 0.04, 0.01, { color: CHROMEC }); for (const s of [-1, 1]) { lamp(b, s * 0.86, 0.42, zf + 0.092, 0.1, 0.04, 0.01, AMBER, 0.5, lampE); P(b, CHROME); b.disc(s * 0.62, topY(C, 0.62, 2.25) + 0.003, 2.25, 0.02, 8, { color: CHROMEC }); }
  P(b, PLASTIC); b.box(0, 0.33, zf - 0.02, 1.7, 0.08, 0.1, { color: 0x101012, bottom: true }); plate(b, zf + 0.092, 0.42 - 0.12, 1);
  for (const s of [-1, 1]) { sideQuad(b, C, s, [[-0.72, 0.62], [-1.02, 0.66], [-1.02, 0.44], [-0.8, 0.44]], 0x060607, 0.006); P(b, CHROME); b.box(s * (stAt(C.st, -0.88).w + 0.01), 0.64, -0.88, 0.01, 0.01, 0.3, { color: CHROMEC }); }
  P(b, PLASTIC); b.box(0, 0.74, zr - 0.004, 1.7, 0.16, 0.014, { color: 0x060607 });
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const x = s * (0.24 + k * 0.22); P(b, CHROME); b.box(x, 0.74, zr - 0.01, 0.2, 0.12, 0.006, { color: 0x6a6d72 }); lamp(b, x, 0.74, zr - 0.014, 0.18, 0.1, 0.006, 0xff2a2a, 1.3, lampE); }
  P(b, CHROME); b.disc(0, 0.74, zr - 0.012, 0.04, 12, { axis: 'z', sign: -1, color: CHROMEC }); b.box(0, 0.45, zr - 0.04, 1.84, 0.07, 0.1, { color: CHROMEC }); plate(b, zr - 0.014, 0.58, -1);
  P(b, PAINT); b.setM(Batch.M(0, 0.945, zr + 0.1, -0.3, 0, 0)); b.box(0, 0, 0, 1.68, 0.025, 0.12, { color: paint }); b.setM(null); // 鴨尾
  tip(b, -0.6, 0.31, zr + 0.02, 0.05, 0.08, CHROMEC); tip(b, 0.6, 0.31, zr + 0.02, 0.05, 0.08, CHROMEC);
  mirrors(b, C, paint); doors(b, C, paint, false); wipers(b, C);
}
function tunerDetails(b, S, C, paint, lampE, lod, o) {
  const zf = front(S), zr = rear(S), carbon = 0x16171a, decal = o.decal;
  for (const s of [-1, 1]) { // 細長稜角頭燈（帶一點藍）
    P(b, GLOSS); b.box(s * 0.55, 0.505, zf + 0.004, 0.32, 0.07, 0.02, { color: 0x0b0c0f });
    lamp(b, s * 0.5, 0.51, zf + 0.016, 0.16, 0.03, 0.008, 0xcfe2ff, 1.6, lampE); lampDisc(b, s * 0.64, 0.508, zf + 0.017, 0.026, 1, 0xffffff, 2.2, lampE); lamp(b, s * 0.55, 0.478, zf + 0.016, 0.28, 0.008, 0.008, 0x8fc8ff, 1.4, lampE);
  }
  // 寬體輪拱外擴（黑色＋鉚釘）
  const flare = (zc, R) => { for (const s of [-1, 1]) { const rows = []; for (let k = 0; k <= 12; k++) { const a = 0.12 + (Math.PI - 0.24) * k / 12, zz = zc + Math.cos(a) * (R + 0.11), yy = C.R + Math.sin(a) * (R + 0.13), w = stAt(C.st, zz).w; rows.push([[s * (w - 0.01), C.R + Math.sin(a) * (R + 0.02), zc + Math.cos(a) * (R + 0.02)], [s * (w + 0.085), yy + 0.02, zc + Math.cos(a) * (R + 0.15)]]); } P(b, PLASTIC); b.surf(rows, { color: 0x1a1b1e, flip: s < 0 }); b.surf(rows, { color: 0x1a1b1e, flip: s > 0 });
    if (!lod) { P(b, CHROME); for (let k = 1; k < 12; k += 2) { const a = 0.12 + (Math.PI - 0.24) * k / 12; b.disc(s * (stAt(C.st, zc + Math.cos(a) * (R + 0.1)).w + 0.065), C.R + Math.sin(a) * (R + 0.1), zc + Math.cos(a) * (R + 0.1), 0.014, 6, { axis: 'x', sign: s, color: 0xb8bcc2 }); } } } };
  flare(C.fa, C.R); flare(C.ra, C.R);
  // 大尾翼：鵝頸支架、翼片、端板
  P(b, CARBON); const wy = 1.3, wz = zr + 0.2;
  for (const x of [-0.42, 0.42]) poly(b, [[x, topY(C, x, zr + 0.45) - 0.01, zr + 0.45], [x, wy - 0.08, zr + 0.42], [x, wy - 0.02, wz + 0.04]], 0.022, carbon, 5);
  b.setM(Batch.M(0, wy, wz, -0.14, 0, 0)); b.box(0, 0, 0, 1.72, 0.036, 0.3, { color: carbon }); if (!lod) b.box(0, 0.03, -0.15, 1.72, 0.03, 0.012, { color: 0x0b0b0c }); b.setM(null);
  for (const s of [-1, 1]) b.box(s * 0.87, wy - 0.02, wz, 0.012, 0.2, 0.4, { color: carbon });
  if (decal !== undefined) for (const s of [-1, 1]) { sideQuad(b, C, s, [[0.75, 0.66], [0.95, 0.66], [0.25, 0.4], [0.05, 0.4]], decal, 0.007); sideQuad(b, C, s, [[0.48, 0.66], [0.58, 0.66], [-0.12, 0.4], [-0.22, 0.4]], decal, 0.007); } // 原創斜紋貼紙
  if (lod) { lamp(b, 0, 0.68, zr - 0.006, 1.3, 0.08, 0.01, 0xff2a2a, 1.2, lampE); return; }
  intake(b, 0, 0.3, zf + 0.011, 0.72, 0.16, 1, 5); for (const s of [-1, 1]) intake(b, s * 0.6, 0.3, zf + 0.011, 0.14, 0.12, 1, 3);
  splitter(b, S, C, 0.17, 0.12); P(b, CARBON); for (const s of [-1, 1]) for (const y of [0.28, 0.38]) { b.setM(Batch.M(s * 0.8, y, zf - 0.1, 0, 0, s * 0.25)); b.box(0, 0, 0, 0.16, 0.012, 0.12, { color: carbon }); b.setM(null); } // 前保桿翼片
  P(b, CARBON); topStrip(b, C, -0.62, 0.62, 1.15, 2.08, carbon, 0.006, 8); for (const x of [-0.3, 0.3]) onTop(b, C, x, 1.6, () => { P(b, MATTE); b.box(0, 0.012, 0, 0.26, 0.01, 0.2, { color: 0x050505 }); P(b, CARBON); for (let k = 0; k < 4; k++) b.box(0, 0.018, -0.075 + k * 0.05, 0.26, 0.008, 0.012, { color: 0x202124 }); });
  P(b, PAINT); b.box(-0.5, 0.21, zf + 0.04, 0.05, 0.08, 0.02, { color: 0xd0102a }); plate(b, zf + 0.024, 0.24, 1);
  for (const s of [-1, 1]) for (const q of [0.5, 0.68]) { P(b, CHROME); b.disc(s * q, 0.68, zr - 0.012, 0.066, 16, { axis: 'z', sign: -1, color: 0x2a2b2e }); lampDisc(b, s * q, 0.68, zr - 0.015, 0.055, -1, 0xff2a2a, 1.1, lampE); lampDisc(b, s * q, 0.68, zr - 0.017, 0.028, -1, 0xff6a5a, 2, lampE); }
  diffuser(b, S, C, 4, 0.22, 0.14); P(b, CHROME); b.tube([-0.45, 0.3, zr + 0.04], [-0.45, 0.3, zr - 0.07], 0.075, 0.075, 14, { color: 0x8a6ad0, color2: 0x3a6ad0, round: false }); b.pbr(0.9, 0, 0); b.disc(-0.45, 0.3, zr - 0.071, 0.062, 14, { axis: 'z', sign: -1, color: 0x050505 }); plate(b, zr - 0.014, 0.48, -1); // 燒鈦大排氣管
  mirrors(b, C, paint); doors(b, C, paint, false); wipers(b, C);
}
function evDetails(b, S, C, paint, lampE, lod) {
  const zf = front(S), zr = rear(S);
  P(b, GLOSS); for (let x = -0.72; x < 0.72 - 1e-6; x += 0.08) b.box(x + 0.04, topY(C, x + 0.04, zf) - 0.03, zf + 0.002, 0.082, 0.03, 0.012, { color: 0x0b0c0f });
  for (let x = -0.72; x < 0.72 - 1e-6; x += 0.08) lamp(b, x + 0.04, topY(C, x + 0.04, zf) - 0.03, zf + 0.01, 0.08, 0.012, 0.008, 0xf4f8ff, 2.4, lampE); // 貫穿車頭的燈條
  glassRoof(b, C);
  if (lod) { lamp(b, 0, 0.72, zr - 0.006, 1.5, 0.025, 0.01, 0xff2a2a, 1.6, lampE); return; }
  for (const s of [-1, 1]) intake(b, s * 0.55, 0.27, zf + 0.011, 0.22, 0.06, 1, 2);
  P(b, GLOSS); b.box(0, 0.3, zf + 0.006, 0.3, 0.08, 0.02, { color: 0x0b0c0f }); P(b, PLASTIC); b.box(0, 0.2, zf - 0.02, 1.3, 0.025, 0.1, { color: 0x101012, bottom: true }); plate(b, zf + 0.024, 0.2, 1);
  P(b, GLOSS); b.box(0, 0.72, zr - 0.004, 1.56, 0.045, 0.012, { color: 0x0b0c0f }); lamp(b, 0, 0.72, zr - 0.012, 1.5, 0.016, 0.008, 0xff2a2a, 1.8, lampE);
  for (const s of [-1, 1]) lamp(b, s * 0.77, 0.62, zr - 0.012, 0.022, 0.18, 0.008, 0xff2a2a, 1.6, lampE);
  diffuser(b, S, C, 5, 0.24, 0.16); P(b, GLOSS); b.box(0, 0.5, zr - 0.006, 0.6, 0.1, 0.012, { color: 0x0b0c0f }); plate(b, zr - 0.014, 0.5, -1);
  P(b, PAINT); b.box(0, 0.885, zr + 0.08, 1.4, 0.016, 0.14, { color: shade(paint, 0.95) }); // 尾端小擾流
  { const w = stAt(C.st, -1.9).w; P(b, PAINT); b.box(w + 0.006, 0.72, -1.9, 0.006, 0.12, 0.16, { color: shade(paint, 0.9) }); P(b, MATTE); b.box(w + 0.008, 0.72, -1.82, 0.004, 0.12, 0.006, { color: 0x111111 }); } // 充電口蓋
  mirrors(b, C, paint, true); doors(b, C, paint, true); wipers(b, C);
}
const DETAIL = { super: superDetails, gt: gtDetails, roadster: roadsterDetails, muscle: muscleDetails, tuner: tunerDetails, ev: evDetails };

/* ================= 組裝：近看、遠處、玻璃 ================= */
function build(b, type, paint, o, mode) {
  const S = SC[type], C = S.C, lampE = o.wreck ? 0 : 1, lod = mode === 'lod';
  if (mode === 'glass') { if (S.open) b.surf(roadWindshieldRows(), { color: 0xffffff }); else K.carCabin(b, C, 0xffffff, 'glass'); return; }
  K.carBody(b, C, paint, o.wreck, lod);
  if (!S.open) K.carCabin(b, C, paint, lod ? 'solid' : 'frame');
  else if (lod) { P(b, GLASSP); b.surf(roadWindshieldRows(), { color: 0x1a242e, flip: true }); }
  if (!lod && !S.open) K.interior(b, C, o);
  DETAIL[type](b, S, C, paint, lampE, lod, o);
}
const ROAD_SEAT = [0.38, -0.5, 1.18, [0.38, 0.88, 0.22]];

/* ================= 輪框：每種車不一樣（Y 字十輻、雙五輻、交叉網狀、五孔、深碟六輻、電動車導流盤），後面有煞車碟與卡鉗 ================= */
function rimGeo(style, hi) {
  const b = new Batch(), sg = hi ? 24 : 12, W = 0xffffff, M = 0xd9dbde;
  b.setM(Batch.M(0, 0, 0, 0, 0, -H2));
  P(b, RUBBER); b.cyl(0, 0, 0, 1, 1, 0.74, sg, { caps: false, color: 0x131315 });
  if (hi) for (const y of [-0.18, 0, 0.18]) b.cyl(0, y, 0, 1.006, 1.006, 0.04, sg, { caps: false, color: 0x070708 });
  b.cyl(0, 0.43, 0, 1, 0.9, 0.14, sg, { caps: false, color: 0x131315 }); b.cyl(0, -0.43, 0, 0.9, 1, 0.14, sg, { caps: false, color: 0x131315 });
  b.cyl(0, 0.5, 0, 0.9, 0.75, 0.012, sg, { caps: false, color: 0x1a1a1d }); b.disc(0, -0.5, 0, 0.9, 8, { axis: 'y', sign: -1, color: 0x0c0c0d });
  if (hi) { b.pbr(0.4, 0.9, 0); b.disc(0, 0.2, 0, 0.6, 18, { axis: 'y', sign: 1, color: 0x7a7d82 }); P(b, MATTE); for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; b.disc(Math.cos(a) * 0.46, 0.205, Math.sin(a) * 0.46, 0.022, 6, { axis: 'y', sign: 1, color: 0x2a2b2e }); } }
  P(b, CHROME); b.cyl(0, 0.47, 0, 0.75, 0.7, 0.06, sg, { caps: false, color: M });
  b.pbr(0.5, 0.6, 0); b.cyl(0, 0.3, 0, 0.7, 0.7, 0.32, sg, { caps: false, color: 0x2a2b2e });
  const spoke = (a, r0, r1, wd, y, col) => b.box(Math.cos(a) * (r0 + r1) / 2, y, Math.sin(a) * (r0 + r1) / 2, r1 - r0, 0.06, wd, { ry: -a, color: col || W });
  P(b, ALU);
  if (style === 'y10') { for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; spoke(a, 0.15, 0.42, 0.1, 0.44); if (hi) { spoke(a - 0.17, 0.38, 0.7, 0.065, 0.44); spoke(a + 0.17, 0.38, 0.7, 0.065, 0.44); } else spoke(a, 0.38, 0.7, 0.16, 0.44); } }
  else if (style === 'twin5') { for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; for (const d of hi ? [-0.1, 0.1] : [0]) spoke(a + d, 0.15, 0.7, hi ? 0.06 : 0.14, 0.44); } }
  else if (style === 'mesh') { const n = hi ? 16 : 8; for (let k = 0; k < n; k++) { const a = k / n * TAU; spoke(a + (k % 2 ? 0.22 : -0.22), 0.16, 0.68, 0.035, k % 2 ? 0.45 : 0.43); } P(b, CHROME); b.cyl(0, 0.49, 0, 0.75, 0.62, 0.02, sg, { caps: false, color: W }); }
  else if (style === 'slot5') { b.disc(0, 0.43, 0, 0.7, sg, { axis: 'y', sign: 1, color: M }); if (hi) { P(b, MATTE); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU, rows = []; for (const r of [0.3, 0.56]) { const row = []; for (let j = 0; j <= 4; j++) { const t = a - 0.33 + 0.66 * j / 4; row.push([Math.cos(t) * r, 0.436, Math.sin(t) * r]); } rows.push(row); } b.surf(rows, { color: 0x101012, flip: true }); } } P(b, CHROME); b.cyl(0, 0.49, 0, 0.75, 0.64, 0.025, sg, { caps: false, color: W }); }
  else if (style === 'dish6') { P(b, CHROME); b.cyl(0, 0.49, 0, 0.75, 0.6, 0.02, sg, { caps: false, color: W }); b.cyl(0, 0.36, 0, 0.6, 0.6, 0.24, sg, { caps: false, color: M }); P(b, ALU); for (let k = 0; k < 6; k++) spoke(k / 6 * TAU, 0.13, 0.6, hi ? 0.11 : 0.16, 0.25); }
  else { b.disc(0, 0.45, 0, 0.71, sg, { axis: 'y', sign: 1, color: W }); if (hi) { P(b, MATTE); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; for (let q = 0; q < 3; q++) spoke(a + q * 0.12, 0.26 + q * 0.13, 0.4 + q * 0.13, 0.03, 0.456, 0x202226); } } }
  P(b, CHROME); b.cyl(0, 0.47, 0, 0.16, 0.13, 0.07, hi ? 12 : 6, { color: style === 'aero' ? 0x202226 : M });
  if (hi && style !== 'aero') for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + 0.6; b.cyl(Math.cos(a) * 0.1, 0.51, Math.sin(a) * 0.1, 0.022, 0.022, 0.03, 5, { color: 0x6a6d72 }); }
  b.setM(null); return b.geo();
}
function caliperGeo() { const b = new Batch(); b.setM(Batch.M(0, 0, 0, 0, 0, -H2)); const a = Math.PI + 0.7; P(b, GLOSS); b.box(Math.cos(a) * 0.5, 0.29, Math.sin(a) * 0.5, 0.17, 0.14, 0.38, { ry: -a, color: 0xffffff }); b.box(Math.cos(a) * 0.5, 0.36, Math.sin(a) * 0.5, 0.1, 0.012, 0.22, { ry: -a, color: 0xf2f2f2 }); b.setM(null); return b.geo(); }
for (const k in SC) { const S = SC[k], C = S.C, w = S.wheels; S.wtab = [[C.tx, w.fr, C.fa, w.fr, w.fw, true], [-C.tx, w.fr, C.fa, w.fr, w.fw, true], [C.tx, w.rr, C.ra, w.rr, w.rw, false], [-C.tx, w.rr, C.ra, w.rr, w.rw, false]]; S.info = { wheels: S.wtab, roof: C.yr, glass: true }; S.rimC = new THREE.Color(w.rim); S.calC = new THREE.Color(w.cal); }
const STYLES = ['y10', 'twin5', 'mesh', 'slot5', 'dish6', 'aero'], RIM = {};
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), CD = new THREE.Color(0.12, 0.12, 0.12);
const prevInit = MD.initWheels;
MD.initWheels = function (scene) {
  prevInit(scene);
  const mk = (geo, n) => { const w = new THREE.InstancedMesh(geo, G.mat.pbr, n); w.frustumCulled = false; w.count = 0; w.castShadow = false; w.visible = false; for (let i = 0; i < n; i++) w.setColorAt(i, CD); scene.add(w); return w; };
  for (const s of STYLES) RIM[s] = { lo: mk(rimGeo(s, false), 64), hi: mk(rimGeo(s, true), 28), nl: 0, nh: 0 };
  RIM.cal = mk(caliperGeo(), 96);
};
const prevUW = MD.updateWheels;
MD.updateWheels = function (dt) {
  prevUW(dt);
  if (!RIM.cal) return;
  for (const s of STYLES) { RIM[s].nl = 0; RIM[s].nh = 0; }
  const pl = G.player, cal = RIM.cal, bm = MD.beamMesh, beams = bm && bm.visible; let nc = 0, nb = bm ? bm.count : 0;
  for (const v of G.vehicles) {
    const S = SC[v.type]; if (!S || !v.g.visible) continue;
    v.spin = (v.spin || 0) + v.speed * dt;
    M1.makeRotationY(v.yaw); M1.setPosition(v.x, v.g.position.y, v.z);
    const ddx = v.x - pl.x, ddz = v.z - pl.z, near = ddx * ddx + ddz * ddz < 1225, R = RIM[S.wheels.style];
    for (const w of S.wtab) {
      const left = w[0] >= 0, sp = v.spin / w[3], st = (w[5] ? -v.steer * 0.45 : 0) + (left ? 0 : Math.PI);
      M2.makeTranslation(w[0], w[1], w[2]); M3.makeRotationY(st); M2.multiply(M3);
      if (near && nc < 96) { M3.makeScale(w[4], w[3], w[3]); const Mc = M2.clone().multiply(M3).premultiply(M1); cal.setMatrixAt(nc, Mc); cal.setColorAt(nc, v.dead ? CD : S.calC); nc++; }
      M3.makeRotationX(left ? sp : -sp); M2.multiply(M3); M3.makeScale(w[4], w[3], w[3]); M2.multiply(M3); M2.premultiply(M1);
      if (near && R.nh < 28) { R.hi.setMatrixAt(R.nh, M2); R.hi.setColorAt(R.nh, v.dead ? CD : S.rimC); R.nh++; }
      else if (R.nl < 64) { R.lo.setMatrixAt(R.nl, M2); R.lo.setColorAt(R.nl, v.dead ? CD : S.rimC); R.nl++; }
    }
    if (beams && nb < 120 && !v.dead && (v.ai || v.driver === 'player')) { const l = v.spec.len / 2; M2.makeRotationY(v.yaw); M3.makeScale(1, 1, 1.1); M2.multiply(M3); M2.setPosition(v.x + Math.sin(v.yaw) * l, v.y + 0.075, v.z + Math.cos(v.yaw) * l); bm.setMatrixAt(nb++, M2); }
  }
  for (const s of STYLES) for (const [m, n] of [[RIM[s].lo, RIM[s].nl], [RIM[s].hi, RIM[s].nh]]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  cal.count = nc; cal.visible = nc > 0; if (nc) { cal.instanceMatrix.needsUpdate = true; cal.instanceColor.needsUpdate = true; }
  if (bm) { bm.count = nb; bm.instanceMatrix.needsUpdate = true; }
};

/* ================= 包住 models.js（車身、玻璃、駕駛、輪胎資料、車頂高度） ================= */
const baseGeo = MD.vehGeo, baseGlass = MD.glassGeo, baseDrv = MD.driverGeo, baseInfo = MD.vehInfo, baseTop = MD.carTop;
MD.vehGeo = function (type, color, o) {
  if (!SC[type]) return baseGeo(type, color, o);
  o = o || {}; const mode = o.lod ? 'lod' : 'body', key = 'SC' + [type, color, o.wreck ? 1 : 0, mode, o.stripe === undefined ? 'n' : o.stripe, o.decal === undefined ? 'n' : o.decal, o.trim || 0].join('|');
  return cg(key, b => build(b, type, color, o, mode));
};
MD.glassGeo = type => SC[type] ? cg('SCG' + type, b => build(b, type, 0xffffff, {}, 'glass')) : baseGlass(type);
MD.driverGeo = (type, kind) => (SC[type] && SC[type].open) ? cg('SCD' + type + '|' + kind, b => { const s = ROAD_SEAT; K.driverBust(b, s[0], s[1], s[2], s[3], kind); }) : baseDrv(type, kind);
MD.vehInfo = t => SC[t] ? SC[t].info : baseInfo(t);
MD.carTop = function (type, lz) { const S = SC[type]; if (S && S.open) return stAt(S.C.st, lz).y1 + 0.01; return baseTop(type, lz); }; // 敞篷沒有車頂：站的是車身上緣
MD.isSport = isSport;
MD.SPORTS = Object.keys(SC);
MD.sportName = t => SC[t] && SC[t].name;
MD.sportRim = t => SC[t] && SC[t].wheels.style;
/* 新車的顏色與選項（entities.js 生成時呼叫）：肌肉車配賽車紋、改裝車配貼紙、敞篷配內裝皮色 */
MD.sportPaint = function (type, gopt) {
  const S = SC[type], i = U.randi(0, S.paint.length - 1);
  if (S.stripes && Math.random() < 0.8) gopt.stripe = S.stripes[i % S.stripes.length];
  if (S.decal && Math.random() < 0.75) gopt.decal = S.decal[i % S.decal.length];
  if (type === 'roadster') gopt.trim = U.pick([0xa0703a, 0x1a1a1c, 0x7a1e1e, 0xd8cdb4]);
  return S.paint[i];
};

/* ================= 引擎聲：每種跑車的音色、轉速範圍、檔數不一樣（電動車是高頻嗡嗡聲） ================= */
/* [怠速頻率, 轉速範圍, 檔數, 波形, 濾波起點, 濾波範圍, 音量] */
const ENG = { super: [46, 300, 7, 'sawtooth', 600, 2400, 0.1], gt: [40, 210, 6, 'sawtooth', 420, 1600, 0.1], roadster: [52, 230, 5, 'sawtooth', 480, 1700, 0.09], muscle: [27, 120, 4, 'sawtooth', 230, 860, 0.13], tuner: [44, 260, 6, 'square', 520, 1900, 0.075], ev: [170, 900, 1, 'triangle', 2200, 3000, 0.05] };
MD.ENGINE = ENG;
const prevEngine = Sfx.engine;
Sfx.engine = function (on, ratio, scooter) {
  const v = G.player && G.player.veh, E2 = (on && v && this.ctx) ? ENG[v.type] : null;
  if (!E2) { if (this.eo && this.eo.type !== 'sawtooth') this.eo.type = 'sawtooth'; return prevEngine.call(this, on, ratio, scooter); }
  const t = this.ctx.currentTime, sp = Math.abs(v.speed), ng = E2[2], gs = v.spec.max / ng, gear = Math.min(ng - 1, Math.floor(sp / gs)), inG = (sp - gear * gs) / gs;
  if (this.eo.type !== E2[3]) this.eo.type = E2[3];
  const rev = ng === 1 ? sp / v.spec.max : 0.18 + 0.82 * inG;
  this.eg.gain.setTargetAtTime(E2[6], t, 0.06);
  this.eo.frequency.setTargetAtTime(E2[0] + rev * E2[1] * (0.6 + 0.4 * gear / Math.max(1, ng - 1)), t, 0.05);
  this.ef.frequency.setTargetAtTime(E2[4] + rev * E2[5], t, 0.05);
  if (v.type === 'tuner' && v._gear !== undefined && gear > v._gear) this.noise(0.28, 0.16, 2600, 'highpass'); // 換檔時渦輪洩壓「嘶」
  v._gear = gear; v._rev = rev;
};

/* ================= 標題畫面等空檔先把模型建好 ================= */
const warmQ = []; for (const t in SC) SC[t].paint.forEach(p => warmQ.push([t, p]));
MD.sportWarm = function (ms) { const t0 = performance.now(); while (warmQ.length && performance.now() - t0 < (ms || 4)) { const q = warmQ.shift(); MD.vehGeo(q[0], q[1], { lod: 1 }); MD.vehGeo(q[0], q[1], {}); MD.glassGeo(q[0]); } return warmQ.length; };
function idleWarm(dl) { while (warmQ.length && dl.timeRemaining() > 30) MD.sportWarm(1); if (warmQ.length) window.requestIdleCallback(idleWarm); }
if (typeof window !== 'undefined' && window.requestIdleCallback) setTimeout(() => window.requestIdleCallback(idleWarm), 4000);
})();
