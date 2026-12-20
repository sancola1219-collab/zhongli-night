'use strict';
/* 精細模型（第二版）
   人物：放樣頭型＋繪製的臉部貼圖、手指、肌肉線條、衣領鈕扣口袋、多種髮型、隨身物品、雨傘；近看用高精細、遠處自動換低面數
   車輛：曲面車身、透明車窗看得到內裝與駕駛、煞車碟盤與輪框螺絲、夜間車燈光束 */
(function () {
const MD = G.models = {};
const gc = new Map();
function cg(key, build) { let g = gc.get(key); if (!g) { const b = new Batch(); build(b); g = b.geo(); gc.set(key, g); } return g; }
/* 人物零件的快取：有計數，人物被移除時把沒人用的幾何釋放掉（造型組合太多，不能無限累積） */
const HGC = new Map();
function hg(key, build) { let g = HGC.get(key); if (!g) { const b = new Batch(); build(b); g = b.geo(); g.userData.k = key; g.userData.n = 0; HGC.set(key, g); } return g; }
function shade(hex, f) {
  const r = Math.min(255, Math.round((hex >> 16 & 255) * f)), g = Math.min(255, Math.round((hex >> 8 & 255) * f)), b = Math.min(255, Math.round((hex & 255) * f));
  return (r << 16) | (g << 8) | b;
}
function mix(a, b, t) {
  const r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t), g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t), bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}
MD.shade = shade;
const css = hex => '#' + ('000000' + hex.toString(16)).slice(-6);
const ring = (y, rx, rz, cz, n) => { const r = []; for (let j = 0; j <= n; j++) { const a = j / n * TAU; r.push([Math.cos(a) * rx, y, (cz || 0) + Math.sin(a) * rz]); } return r; };
const H2 = Math.PI / 2;

/* ================= 臉部貼圖圖集：4 種膚色 × 8 種臉 ================= */
const SKIN = [0xf1c9a5, 0xe6b98a, 0xd9a574, 0xc68642];
const AW = 1024, AH = 576, CS = 128, WUV = [0.5, 0.05]; // 最下面留一條純白，給臉以外的部位取樣
function faceUV(tone, v) { return { u0: (v * CS + 1.5) / AW, u1: ((v + 1) * CS - 1.5) / AW, v1: 1 - (tone * CS + 1.5) / AH, v0: 1 - ((tone + 1) * CS - 1.5) / AH }; }
/* v: 0 青年男 1 年長男 2 青年女 3 年長女 4 兇狠(鬍渣) 5 小鬍子 6 濃妝 7 微笑 */
function drawFace(x, X, Y, tone, v) {
  const skin = SKIN[tone], female = v === 2 || v === 3 || v === 6, old = v === 1 || v === 3, SH = '92,48,26';
  const sh = a => 'rgba(' + SH + ',' + a + ')';
  x.save(); x.beginPath(); x.rect(X, Y, CS, CS); x.clip(); x.translate(X, Y);
  x.fillStyle = css(skin); x.fillRect(0, 0, CS, CS);
  const blob = (cx, cy, r, c, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(' + c + ',' + a + ')'); g.addColorStop(1, 'rgba(' + c + ',0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  blob(46.6, 55, 15, SH, 0.22); blob(81.4, 55, 15, SH, 0.22); blob(64, 114, 16, SH, 0.16); blob(64, 88, 9, SH, 0.16);
  if (female && !old) { blob(38, 78, 12, '235,110,115', 0.28); blob(90, 78, 12, '235,110,115', 0.28); }
  if (v === 6) { blob(46.6, 51.5, 9, '150,70,160', 0.45); blob(81.4, 51.5, 9, '150,70,160', 0.45); }
  x.lineCap = 'round';
  const eh = female ? 5.2 : 4.5; // 眼睛半高（貼圖橫向會被拉寬一些，所以虹膜畫成直的橢圓）
  for (const cx of [46.6, 81.4]) {
    const outer = cx < 64 ? -1 : 1;
    x.fillStyle = '#f7f4ef'; x.beginPath(); x.ellipse(cx, 57, 8.6, eh, 0, 0, TAU); x.fill();
    x.save(); x.clip();
    x.fillStyle = v === 4 ? '#1c120c' : '#3a2414'; x.beginPath(); x.ellipse(cx, 57.2, 3.5, 4.3, 0, 0, TAU); x.fill();
    x.fillStyle = '#080504'; x.beginPath(); x.ellipse(cx, 57.2, 1.7, 2.1, 0, 0, TAU); x.fill();
    x.fillStyle = 'rgba(40,20,10,0.3)'; x.fillRect(cx - 9, 57 - eh, 18, 2.2); // 上眼瞼的陰影
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(cx - 1.3, 55.6, 1.0, 0, TAU); x.fill();
    x.restore();
    x.strokeStyle = '#27170e'; x.lineWidth = female ? 2.4 : 1.8;
    x.beginPath(); x.moveTo(cx - 9.2, 57.6); x.quadraticCurveTo(cx, 56.4 - 2 * eh, cx + 9.2, 57.6); x.stroke();
    x.strokeStyle = sh(0.4); x.lineWidth = 1; x.beginPath(); x.moveTo(cx - 8, 58.4); x.quadraticCurveTo(cx, 55.6 + 2 * eh, cx + 8, 58.4); x.stroke();
    if (female) { x.strokeStyle = '#27170e'; x.lineWidth = 1.3; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(cx + outer * (6 + k * 1.2), 55 - k * 0.5); x.lineTo(cx + outer * (8.6 + k * 1.3), 52.6 - k); x.stroke(); } }
    if (old) {
      x.strokeStyle = sh(0.35); x.lineWidth = 1; x.beginPath(); x.moveTo(cx - 7, 62.5); x.quadraticCurveTo(cx, 66, cx + 7, 62.5); x.stroke();
      for (let k = -1; k <= 1; k++) { x.beginPath(); x.moveTo(cx + outer * 9.5, 57 + k * 1.5); x.lineTo(cx + outer * 13, 56 + k * 3.2); x.stroke(); }
    }
    x.strokeStyle = old ? '#8f8f8c' : '#20150e'; x.lineWidth = female ? 2.2 : (v === 4 ? 4.2 : 3.4); // 眉毛
    x.beginPath(); x.moveTo(cx + outer * 10, 47.6); x.quadraticCurveTo(cx + outer * 1, female ? 42.4 : 43.6, cx - outer * 9.5, v === 4 ? 47.6 : 45.8); x.stroke();
  }
  x.strokeStyle = sh(0.26); x.lineWidth = 1.6; x.beginPath(); x.moveTo(60.6, 60); x.quadraticCurveTo(58.6, 74, 59.2, 83); x.stroke();
  x.fillStyle = 'rgba(60,24,12,0.6)'; x.beginPath(); x.ellipse(60.2, 85.2, 2.2, 1.3, 0, 0, TAU); x.fill(); x.beginPath(); x.ellipse(67.8, 85.2, 2.2, 1.3, 0, 0, TAU); x.fill();
  const lipHex = female ? (v === 6 ? 0xc0283a : 0xcc5560) : mix(skin, 0x9a4a40, 0.6), my = 98;
  if (v === 7) {
    x.fillStyle = '#5a1e18'; x.beginPath(); x.moveTo(53, my - 1.5); x.quadraticCurveTo(64, my + 9, 75, my - 1.5); x.quadraticCurveTo(64, my + 1.5, 53, my - 1.5); x.fill();
    x.fillStyle = '#f4f1ea'; x.beginPath(); x.moveTo(56, my); x.quadraticCurveTo(64, my + 4.5, 72, my); x.quadraticCurveTo(64, my + 1.6, 56, my); x.fill();
  } else {
    x.fillStyle = css(lipHex); x.beginPath(); x.moveTo(54.5, my); x.quadraticCurveTo(59.5, my - 3.8, 64, my - 1.7); x.quadraticCurveTo(68.5, my - 3.8, 73.5, my); x.quadraticCurveTo(64, my + 1.8, 54.5, my); x.fill();
    x.fillStyle = css(mix(lipHex, 0xffffff, 0.18)); x.beginPath(); x.moveTo(55.5, my + 0.4); x.quadraticCurveTo(64, my + 7.4, 72.5, my + 0.4); x.quadraticCurveTo(64, my + 2.6, 55.5, my + 0.4); x.fill();
    x.strokeStyle = '#5a1e18'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(54.5, my + 0.2); x.quadraticCurveTo(64, my + (v === 4 ? 0.7 : 1.9), 73.5, my + 0.2); x.stroke();
  }
  if (old) { x.strokeStyle = sh(0.3); x.lineWidth = 1; for (const yy of [27, 32, 37]) { x.beginPath(); x.moveTo(44, yy); x.quadraticCurveTo(64, yy - 2, 84, yy); x.stroke(); } }
  if (old || v === 4 || v === 5) {
    x.strokeStyle = sh(old ? 0.38 : 0.22); x.lineWidth = 1.1;
    x.beginPath(); x.moveTo(56.5, 86); x.quadraticCurveTo(51.5, 92, 52.5, 101); x.stroke(); x.beginPath(); x.moveTo(71.5, 86); x.quadraticCurveTo(76.5, 92, 75.5, 101); x.stroke();
  }
  if (v === 4) {
    x.fillStyle = 'rgba(30,20,14,0.3)';
    for (let k = 0; k < 260; k++) { const px = 40 + Math.random() * 48, py = 88 + Math.random() * 30; if (Math.abs(px - 64) < 11 && py > 94 && py < 105) continue; x.fillRect(px, py, 1, 1); }
    x.strokeStyle = sh(0.5); x.lineWidth = 1.2; x.beginPath(); x.moveTo(86, 66); x.lineTo(92, 78); x.stroke();
  }
  if (v === 5) { x.fillStyle = '#1c130d'; x.beginPath(); x.moveTo(52.5, 95.5); x.quadraticCurveTo(64, 87.5, 75.5, 95.5); x.quadraticCurveTo(64, 93.4, 52.5, 95.5); x.fill(); x.beginPath(); x.ellipse(64, 111, 5.5, 4.5, 0, 0, TAU); x.fill(); }
  x.restore();
}
MD.faceTex = function () {
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, AW, AH);
  for (let t = 0; t < 4; t++) for (let v = 0; v < 8; v++) drawFace(x, v * CS, t * CS, t, v);
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
  return tex;
};

/* ================= 人物造型 ================= */
const SHIRTS = [0xd94f4f, 0x4f7fd9, 0xe8e8e8, 0x33363b, 0xe6b422, 0x4fae6a, 0x9b59b6, 0xf08a5d, 0x2c3e50, 0xf5c6d0, 0x7f8c8d, 0x16a085, 0xffffff, 0x8e2a2a];
const PANTS = [0x2c3e50, 0x34495e, 0x1c1c1e, 0x5d6d7e, 0x6e4b2a, 0x3b5998, 0x8a8a8a, 0xc9b28a];
const HAIR = [0x141414, 0x241710, 0x3a2a1c, 0x4a4a4a, 0x6b3a1a];
MD.SHIRTS = SHIRTS;
const DEF = { shirt: 0xf2f2f2, pants: 0x2b3a55, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', hat: null, hatColor: 0x222222, glasses: null, top: 'tee', bottom: 'pants',
  shoes: 'sneaker', shoe: 0xf0f0f0, bag: null, bagColor: 0x34495e, female: false, chain: false, mask: false, inner: 0xf2f2f2, logo: null, cop: false, old: false, face: null, carry: null, watch: false, scale: 1, build: 1 };
function nearestTone(hex) {
  let bi = 0, bd = 1e9;
  for (let i = 0; i < 4; i++) { const s = SKIN[i], d = Math.abs((s >> 16 & 255) - (hex >> 16 & 255)) + Math.abs((s >> 8 & 255) - (hex >> 8 & 255)) + Math.abs((s & 255) - (hex & 255)); if (d < bd) { bd = d; bi = i; } }
  return bi;
}
MD.fixLook = function (L) {
  const o = Object.assign({}, DEF, L || {});
  if (typeof o.hat === 'number') { o.hatColor = o.hat; o.hat = 'cap'; } // 相容舊格式：hat 給色碼時當成棒球帽
  o.tone = nearestTone(o.skin); o.skin = SKIN[o.tone];
  if (o.face === null || o.face === undefined) o.face = 0;
  const fFace = o.face === 2 || o.face === 3 || o.face === 6;
  if (o.old) o.face = o.female ? 3 : 1; else if (o.female !== fFace) o.face = o.female ? 2 : 0;
  o.key = [o.shirt, o.pants, o.tone, o.hair, o.hairStyle, o.hat, o.hatColor, o.glasses, o.top, o.bottom, o.shoes, o.shoe, o.bag, o.bagColor, o.female, o.chain, o.mask, o.inner, o.logo, o.cop, o.face, o.carry, o.watch].join('|');
  return o;
};
MD.randLook = function () {
  const f = Math.random() < 0.46, r = Math.random(), L = { female: f, shirt: U.pick(SHIRTS), pants: U.pick(PANTS), skin: U.pick(SKIN), hair: U.pick(HAIR) };
  L.hairStyle = f ? U.pick(['long', 'long', 'bob', 'bob', 'pony', 'pony', 'bun', 'short']) : U.pick(['short', 'short', 'side', 'side', 'spiky', 'buzz', 'bald']);
  L.face = f ? U.pick([2, 2, 6]) : U.pick([0, 0, 0, 7, 7, 5, 4]);
  L.top = r < 0.36 ? 'tee' : r < 0.52 ? 'long' : r < 0.66 ? 'jacket' : r < 0.78 ? 'hoodie' : r < 0.85 ? (f ? 'tee' : 'tank') : r < 0.93 ? 'suit' : 'vest';
  if (L.top === 'jacket') L.inner = U.pick([0xf2f2f2, 0x222222, 0xe6b422, 0xd94f4f]);
  if (L.top === 'suit') { L.shirt = U.pick([0x1c2230, 0x2a2a2e, 0x3a3f4a]); L.pants = L.shirt; L.inner = 0xc0392b; L.shoes = 'leather'; }
  if (L.top === 'vest') L.inner = U.pick([0xf39c12, 0xc8e62a, 0xe91e63]);
  const br = Math.random(); L.bottom = (f && br < 0.28) ? 'skirt' : br < 0.5 ? 'shorts' : 'pants';
  if (L.top === 'suit') L.bottom = f && Math.random() < 0.5 ? 'skirt' : 'pants';
  if (L.top !== 'suit') L.shoes = L.bottom === 'shorts' && Math.random() < 0.5 ? 'slipper' : Math.random() < 0.2 ? 'leather' : 'sneaker';
  L.shoe = U.pick([0xf0f0f0, 0x222222, 0xc0392b, 0x2980b9, 0xf1c40f]);
  if (Math.random() < 0.13) { L.hat = 'cap'; L.hatColor = U.pick([0xc0392b, 0x2980b9, 0x111111, 0xf1c40f, 0xffffff]); }
  if (Math.random() < 0.16) L.glasses = Math.random() < 0.3 ? 'sun' : 'clear';
  if (Math.random() < 0.13) L.mask = true;
  if (Math.random() < 0.14) { L.bag = 'backpack'; L.bagColor = U.pick([0x34495e, 0xc0392b, 0x111111, 0x27ae60, 0xe67e22]); }
  if (L.top === 'tee' && Math.random() < 0.4) L.logo = U.pick([0xffffff, 0x111111, 0xf1c40f, 0xe74c3c, 0x3498db]);
  const cr = Math.random(); L.carry = cr < 0.12 ? 'bag' : cr < 0.22 ? 'drink' : cr < 0.3 ? 'phone' : null;
  L.watch = Math.random() < 0.3;
  L.scale = U.rand(0.93, 1.05) * (f ? 0.95 : 1); L.build = U.rand(0.92, 1.12);
  return L;
};

/* ---------- 軀幹表面輔助 ---------- */
function torsoSecs(L) {
  const f = L.female, sw = f ? 0.155 : 0.18, cw = f ? 0.15 : 0.172, ww = f ? 0.122 : 0.146;
  return { sw, cw, ww, hw: f ? 0.168 : 0.158, secs: [[0.955, ww + 0.012, 0.106, 0], [1.05, ww, 0.1, 0.004], [1.17, cw - 0.012, 0.11, 0.012], [1.29, cw, f ? 0.128 : 0.118, f ? 0.026 : 0.016], [1.36, sw + 0.005, 0.104, 0.004], [1.41, sw * 0.92, 0.092, 0], [1.445, sw * 0.6, 0.074, 0], [1.468, 0.06, 0.058, 0]] };
}
function secAt(secs, y) {
  if (y <= secs[0][0]) return secs[0];
  for (let i = 0; i < secs.length - 1; i++) if (y <= secs[i + 1][0]) { const a = secs[i], c = secs[i + 1], t = (y - a[0]) / (c[0] - a[0]); return [y, U.lerp(a[1], c[1], t), U.lerp(a[2], c[2], t), U.lerp(a[3], c[3], t)]; }
  return secs[secs.length - 1];
}
/* 貼在軀幹表面、略為浮起的布片。a0/a1 可以是角度或 (y)=>角度 */
function cloth(b, secs, Y, ys, a0, a1, off, color, n) {
  n = n || 5;
  const f0 = typeof a0 === 'function' ? a0 : () => a0, f1 = typeof a1 === 'function' ? a1 : () => a1;
  b.surf(ys.map(y => { const s = secAt(secs, y), r = []; for (let j = 0; j <= n; j++) { const a = U.lerp(f0(y), f1(y), j / n); r.push([Math.cos(a) * (s[1] + off), y + Y, s[3] + Math.sin(a) * (s[2] + off)]); } return r; }), { color });
}
function onT(secs, Y, y, a, off) { const s = secAt(secs, y); return [Math.cos(a) * (s[1] + off), y + Y, s[3] + Math.sin(a) * (s[2] + off)]; }
/* 頭：沿高度放樣的曲面（下巴收窄、後腦較深），正面半圈貼臉部貼圖。每列：[高度, 半寬, 前半深, 後半深, 中心 z] */
const HEAD = [[-0.113, 0.02, 0.026, 0.02, 0.036], [-0.103, 0.04, 0.046, 0.034, 0.03], [-0.085, 0.054, 0.062, 0.05, 0.022], [-0.06, 0.065, 0.074, 0.074, 0.014], [-0.03, 0.072, 0.082, 0.09, 0.008],
  [0, 0.076, 0.085, 0.098, 0.004], [0.035, 0.078, 0.086, 0.102, 0], [0.068, 0.073, 0.078, 0.097, -0.002], [0.092, 0.058, 0.06, 0.08, -0.004], [0.107, 0.034, 0.034, 0.05, -0.006], [0.113, 0.01, 0.01, 0.016, -0.008]];
function headSurf(b, L, hy, seg) {
  const fu = faceUV(L.tone, L.face), h2 = seg / 2;
  const rows = HEAD.map(p => { const r = []; for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, sn = Math.sin(a); r.push([Math.cos(a) * p[1], hy + p[0], p[4] + sn * (sn >= 0 ? p[2] : p[3])]); } return r; });
  b.uvc();
  b.surf(rows, { wrap: true, color: 0xffffff, uv: (i, j) => [j === 0 ? fu.u1 : j <= h2 ? fu.u1 - (j / h2) * (fu.u1 - fu.u0) : fu.u0, fu.v0 + (HEAD[i][0] + 0.113) / 0.226 * (fu.v1 - fu.v0)] });
  b.uvc(WUV[0], WUV[1]);
  b.disc(0, hy + 0.113, -0.008, 0.01, 6, { color: L.skin }); b.disc(0, hy - 0.113, 0.036, 0.022, 6, { sign: -1, color: L.skin });
}
function bangs(b, hy, hc, d, hi) { for (const x of (hi ? [-0.05, -0.018, 0.018, 0.05] : [-0.036, 0.036])) b.ell(x, hy + 0.064, 0.068, 0.03, 0.03, 0.022, { color: hc, color2: d, w: 6, h: 3 }); }
/* 頭髮：每一團都隔欄換深淺兩色，看起來有髮絲的方向 */
function hair(b, L, hy, hi) {
  const hc = L.hair, st = L.hairStyle, d = mix(hc, 0x9a9a9a, 0.17), W = hi ? 24 : 12;
  if (st === 'bald') { b.ell(0, hy, -0.01, 0.084, 0.06, 0.106, { color: hc, color2: d, w: hi ? 14 : 8, h: 3, t0: Math.PI * 0.3, t1: Math.PI * 0.68, p0: Math.PI - 0.35, p1: TAU + 0.35 }); return; }
  const bz = st === 'buzz', r = bz ? 0.003 : 0.011;
  b.setM(Batch.M(0, hy, 0, -0.33, 0, 0));
  b.ell(0, 0.028, -0.008, 0.082 + r, 0.092 + r, 0.104 + r, { color: bz ? mix(hc, L.skin, 0.3) : hc, color2: bz ? mix(hc, L.skin, 0.34) : d, w: W, h: hi ? 6 : 4, t1: Math.PI * 0.5 }); // 髮際線留在眉毛上方
  b.setM(null);
  if (bz) return;
  if (st === 'short' || st === 'side' || st === 'spiky') {
    b.ell(0, hy - 0.04, -0.072, 0.068, 0.05, 0.034, { color: hc, color2: d, w: 8, h: 4 });
    if (hi) for (const s of [-1, 1]) b.ell(s * 0.076, hy + 0.012, 0.02, 0.006, 0.032, 0.016, { color: hc, w: 5, h: 3 });   // 鬢角
    if (st === 'short') { for (const x of [-0.042, 0, 0.042]) b.ell(x, hy + 0.08, 0.06, 0.034, 0.02, 0.032, { color: hc, color2: d, w: 6, h: 3 }); }
    else if (st === 'side') { b.setM(Batch.M(0.016, hy + 0.088, 0.04, 0.2, 0, -0.25)); b.ell(0, 0, 0, 0.074, 0.03, 0.055, { color: hc, color2: d, w: 10, h: 4 }); b.setM(null); }
    else {
      const n = hi ? 11 : 5;
      for (let k = 0; k < n; k++) { const a = k / n * TAU, rr = k % 3 === 0 ? 0.012 : 0.045; b.setM(Batch.M(Math.cos(a) * rr, hy + 0.108 - rr * 0.3, Math.sin(a) * rr + 0.005, Math.sin(a) * 0.5 + 0.2, 0, -Math.cos(a) * 0.5)); b.cyl(0, 0.02, 0, 0.022, 0.002, 0.07, 4, { color: k % 2 ? hc : d, caps: false }); b.setM(null); }
    }
  } else if (st === 'long') {
    b.ell(0, hy - 0.15, -0.066, 0.092, 0.2, 0.05, { color: hc, color2: d, w: hi ? 12 : 8, h: 6 });
    for (const s of [-1, 1]) { b.ell(s * 0.08, hy - 0.08, -0.004, 0.024, 0.13, 0.05, { color: hc, color2: d, w: 6, h: 5 }); if (hi) b.ell(s * 0.066, hy - 0.2, 0.036, 0.022, 0.09, 0.03, { color: d, color2: hc, w: 6, h: 4 }); }
    bangs(b, hy, hc, d, hi);
  } else if (st === 'bob') {
    b.ell(0, hy - 0.03, -0.012, 0.095, 0.1, 0.108, { color: hc, color2: d, w: hi ? 16 : 10, h: 5, t0: Math.PI * 0.35, t1: Math.PI * 0.78, p0: Math.PI - 0.45, p1: TAU + 0.45 });
    bangs(b, hy, hc, d, hi);
  } else if (st === 'pony') {
    b.tube([0, hy + 0.05, -0.1], [0, hy - 0.05, -0.165], 0.034, 0.03, 8, { color: hc, color2: d }); b.tube([0, hy - 0.05, -0.165], [0, hy - 0.19, -0.145], 0.03, 0.012, 8, { color: hc, color2: d });
    b.ell(0, hy + 0.045, -0.104, 0.03, 0.022, 0.03, { color: 0xd94f6a, w: 6, h: 3 });
    bangs(b, hy, hc, d, hi);
  } else if (st === 'bun') {
    b.ell(0, hy + 0.1, -0.068, 0.045, 0.042, 0.045, { color: hc, color2: d, w: 8, h: 5 });
    if (hi) b.tube([-0.05, hy + 0.12, -0.052], [0.05, hy + 0.085, -0.084], 0.004, 0.004, 4, { color: 0xd4af37, round: false });
  } else if (st === 'perm') { // 燙捲髮
    const n = hi ? 16 : 8;
    for (let k = 0; k < n; k++) { const a = k / n * TAU; b.ell(Math.cos(a) * 0.074, hy + 0.05 + (k % 2) * 0.035 + Math.max(0, Math.sin(a)) * 0.03, Math.sin(a) * 0.09 - 0.012, 0.034, 0.032, 0.034, { color: k % 3 ? hc : d, w: 5, h: 3 }); }
    for (let k = 0; k < (hi ? 5 : 3); k++) { const a = k / 5 * TAU; b.ell(Math.cos(a) * 0.04, hy + 0.118, Math.sin(a) * 0.04 - 0.01, 0.036, 0.03, 0.036, { color: hc, w: 5, h: 3 }); }
  }
}
function torsoGeo(L, hi) {
  return hg('T' + hi + L.key, b => {
    b.uvc(WUV[0], WUV[1]);
    const Y = -0.92, f = L.female, skin = L.skin, top = L.top, tc = L.shirt, T = torsoSecs(L), secs = T.secs, ww = T.ww, cw = T.cw, seg = hi ? 14 : 10;
    const dk = shade(tc, 0.8), pd = shade(L.pants, 0.78), ys = [0.96, 1.05, 1.17, 1.29, 1.36, 1.41, 1.44];
    const hem = c => b.surf([ring(0.935 + Y, ww + 0.024, 0.118, 0, seg), ring(0.975 + Y, ww + 0.018, 0.112, 0, seg)], { wrap: true, color: c });
    b.ell(0, 0.93 + Y, 0, T.hw, 0.12, 0.118, { color: L.pants, w: hi ? 10 : 8, h: 5 }); // 骨盆
    b.surf(secs.map(s => ring(s[0] + Y, s[1], s[2], s[3], seg)), { wrap: true, color: i => (top === 'tank' && i >= 4) ? skin : tc });
    if (top === 'tank') for (const s of [-1, 1]) b.box(s * 0.085, 1.425 + Y, 0, 0.045, 0.03, 0.19, { color: tc });
    if (top === 'jacket') {
      cloth(b, secs, Y, ys, H2 - 0.3, H2 + 0.3, 0.004, L.inner);
      b.ell(0, 1.452 + Y, -0.012, 0.088, 0.034, 0.082, { color: dk, w: 8, h: 4 });
      if (hi) {
        for (const s of [-1, 1]) { cloth(b, secs, Y, ys, H2 + s * 0.34 - 0.05, H2 + s * 0.34 + 0.05, 0.008, dk, 2); cloth(b, secs, Y, [1.0, 1.06, 1.12], H2 + s * 0.8 - 0.2, H2 + s * 0.8 + 0.2, 0.006, dk, 3); }
        hem(dk);
      }
    } else if (top === 'suit') {
      const wv = y => 0.08 + Math.max(0, y - 1.17) * 0.75, ysS = [1.17, 1.24, 1.31, 1.385, 1.44];
      cloth(b, secs, Y, ysS, y => H2 - wv(y), y => H2 + wv(y), 0.004, 0xf4f4f4);
      cloth(b, secs, Y, [1.14, 1.24, 1.34, 1.42], H2 - 0.05, H2 + 0.05, 0.01, L.inner, 2);
      if (hi) {
        const k = onT(secs, Y, 1.425, H2, 0.014); b.ell(k[0], k[1], k[2], 0.022, 0.02, 0.012, { color: shade(L.inner, 0.85), w: 6, h: 3 });
        for (const s of [-1, 1]) cloth(b, secs, Y, ysS, y => H2 + s * wv(y) - (s > 0 ? 0 : 0.13), y => H2 + s * wv(y) + (s > 0 ? 0.13 : 0), 0.009, shade(tc, 1.3), 2);
        for (const y of [1.06, 1.13]) { const q = onT(secs, Y, y, H2, 0.006); b.ell(q[0], q[1], q[2], 0.009, 0.009, 0.004, { color: 0x101010, w: 5, h: 3 }); }
        const pk = onT(secs, Y, 1.3, H2 - 0.62, 0.008); b.box(pk[0], pk[1], pk[2], 0.05, 0.012, 0.01, { color: 0xf4f4f4 });
      }
    } else if (top === 'long') {
      if (hi) {
        cloth(b, secs, Y, ys, H2 - 0.035, H2 + 0.035, 0.004, shade(tc, 0.9), 2);
        for (let k = 0; k < 5; k++) { const q = onT(secs, Y, 1.4 - k * 0.09, H2, 0.008); b.ell(q[0], q[1], q[2], 0.008, 0.008, 0.004, { color: 0xf2f2f2, w: 5, h: 3 }); }
        cloth(b, secs, Y, [1.25, 1.29, 1.33], H2 - 0.85, H2 - 0.45, 0.005, shade(tc, 0.9), 3);
        for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.042, 1.452 + Y, 0.066, 0.5, -s * 0.5, s * 0.45)); b.box(0, 0, 0, 0.07, 0.012, 0.05, { color: shade(tc, 1.08), bottom: true }); b.setM(null); }
      }
    } else if (top === 'hoodie') {
      b.ell(0, 1.455 + Y, -0.075, 0.105, 0.075, 0.07, { color: dk, w: 8, h: 5 });
      if (hi) {
        cloth(b, secs, Y, [0.985, 1.05, 1.115], H2 - 0.5, H2 + 0.5, 0.007, dk, 4);
        for (const s of [-1, 1]) b.tube(onT(secs, Y, 1.43, H2 + s * 0.2, 0.006), onT(secs, Y, 1.3, H2 + s * 0.16, 0.01), 0.005, 0.005, 4, { color: 0xf2f2f2 });
        hem(dk);
      }
    } else if (top === 'vest') {
      b.surf(secs.slice(0, 5).map(s => ring(s[0] + Y, s[1] + 0.007, s[2] + 0.007, s[3], seg)), { wrap: true, color: L.inner });
      for (const y of [1.1, 1.27]) b.ell(0, y + Y, 0.01, cw + 0.012, 0.016, 0.128, { color: 0xd9d9d9, w: seg, h: 3 });
      if (hi) cloth(b, secs, Y, ys.slice(0, 5), H2 - 0.03, H2 + 0.03, 0.011, 0x3a3a3a, 2);
    } else if (top === 'apron') {
      cloth(b, secs, Y, ys.slice(0, 5), H2 - 0.75, H2 + 0.75, 0.007, L.inner);
      b.box(0, 0.78 + Y, 0.118, 0.27, 0.36, 0.012, { color: L.inner, bottom: true });
      if (hi) { b.box(0, 0.86 + Y, 0.126, 0.14, 0.1, 0.006, { color: shade(L.inner, 0.88) }); for (const s of [-1, 1]) b.tube(onT(secs, Y, 1.385, H2 + s * 0.4, 0.008), [s * 0.05, 1.47 + Y, -0.02], 0.007, 0.007, 4, { color: L.inner, round: false }); }
    } else if (hi && top === 'tee') hem(shade(tc, 0.92));
    if (top !== 'tank' && top !== 'jacket' && top !== 'hoodie') b.ell(0, 1.452 + Y, 0.004, 0.074, 0.02, 0.07, { color: dk, w: 8, h: 3 });
    if (L.logo !== null && L.logo !== undefined) { const q = onT(secs, Y, 1.27, H2, 0.006); b.box(q[0], q[1], q[2], 0.11, 0.085, 0.006, { color: L.logo }); if (hi) b.box(q[0], q[1], q[2] + 0.004, 0.06, 0.03, 0.004, { color: shade(L.logo, 0.6) }); }
    b.ell(0, 0.985 + Y, 0.002, ww + 0.016, 0.022, 0.112, { color: L.cop ? 0x0c0c0c : 0x2a2018, w: 8, h: 3 }); // 皮帶
    b.box(0, 0.985 + Y, 0.114, 0.036, 0.028, 0.01, { color: 0xc9b037 });
    if (hi && L.bottom !== 'skirt') { // 褲子：拉鍊、後口袋、前口袋線
      b.box(0, 0.9 + Y, 0.116, 0.012, 0.1, 0.008, { color: pd });
      for (const s of [-1, 1]) { b.box(s * 0.075, 0.9 + Y, -0.108, 0.075, 0.08, 0.012, { color: pd }); b.box(s * 0.118, 0.945 + Y, 0.07, 0.012, 0.012, 0.07, { color: pd }); }
    }
    if (L.bottom === 'skirt') { b.cyl(0, 0.775 + Y, 0, 0.215, 0.135, 0.42, seg, { color: L.pants, caps: false }); if (hi) b.cyl(0, 0.575 + Y, 0, 0.219, 0.215, 0.025, seg, { color: pd, caps: false }); }
    if (L.cop) {
      b.box(-0.172, 0.94 + Y, 0.02, 0.05, 0.12, 0.085, { color: 0x101010 }); b.box(0.07, 1.3 + Y, 0.128, 0.036, 0.046, 0.006, { color: 0xd4af37 }); b.box(-0.1, 1.4 + Y, 0.06, 0.04, 0.07, 0.03, { color: 0x151515 });
      if (hi) { for (const x of [0.1, 0.16]) b.box(x, 0.955 + Y, 0.085, 0.045, 0.06, 0.04, { color: 0x101010 }); for (const s of [-1, 1]) b.box(s * 0.145, 1.428 + Y, 0, 0.05, 0.012, 0.085, { color: 0x0c1428 }); }
    }
    if (L.chain) b.ell(0, 1.432 + Y, 0.036, 0.078, 0.012, 0.086, { color: 0xd4af37, w: 8, h: 3 });
    if (L.bag === 'backpack') {
      b.ell(0, 1.2 + Y, -0.168, 0.125, 0.165, 0.07, { color: L.bagColor, w: 8, h: 5 }); b.ell(0, 1.12 + Y, -0.226, 0.08, 0.07, 0.03, { color: shade(L.bagColor, 0.78), w: 6, h: 4 });
      for (const s of [-1, 1]) b.tube([s * 0.115, 1.43 + Y, -0.03], [s * 0.118, 1.12 + Y, 0.105], 0.014, 0.014, 5, { color: shade(L.bagColor, 0.7) });
      if (hi) b.box(0, 1.27 + Y, -0.236, 0.14, 0.008, 0.008, { color: 0x151515 });
    } else if (L.bag === 'delivery') {
      b.box(0, 1.22 + Y, -0.29, 0.38, 0.38, 0.32, { color: L.bagColor, bottom: true }); b.box(0, 1.385 + Y, -0.29, 0.385, 0.02, 0.325, { color: shade(L.bagColor, 0.75) });
      for (const s of [-1, 1]) b.tube([s * 0.115, 1.43 + Y, -0.04], [s * 0.118, 1.12 + Y, 0.105], 0.016, 0.016, 5, { color: 0x1c1c1c });
    }
    b.cyl(0, 1.5 + Y, 0, 0.05, 0.046, 0.11, 8, { color: skin, caps: false }); // 脖子
  });
}
/* 頭（含頭髮、帽子、眼鏡、口罩）：獨立一塊，原點在脖子，才能轉頭、點頭 */
function headGeo(L, hi) {
  const g = hg('N' + hi + L.key, b => {
    b.uvc(WUV[0], WUV[1]);
    const Y = -0.92, skin = L.skin, hy = 1.64 + Y, sk2 = shade(skin, 0.94);
    b.cyl(0, 1.5 + Y, 0, 0.047, 0.044, 0.09, 8, { color: skin, caps: false });
    headSurf(b, L, hy, hi ? 24 : 12);
    for (const s of [-1, 1]) { b.ell(s * 0.078, hy - 0.006, -0.008, 0.011, 0.03, 0.019, { color: sk2, w: 6, h: 4 }); if (hi) b.ell(s * 0.085, hy - 0.004, -0.004, 0.005, 0.018, 0.01, { color: shade(skin, 0.8), w: 5, h: 3 }); }
    b.ell(0, hy - 0.016, 0.09, 0.012, 0.022, 0.02, { color: shade(skin, 0.97), w: hi ? 8 : 5, h: hi ? 4 : 3 });
    if (hi) for (const s of [-1, 1]) b.ell(s * 0.011, hy - 0.032, 0.089, 0.008, 0.007, 0.011, { color: sk2, w: 5, h: 3 });
    if (L.mask) { b.ell(0, hy - 0.052, 0.04, 0.066, 0.05, 0.06, { color: 0xcfe8f5, w: 10, h: 5 }); if (hi) for (const s of [-1, 1]) b.tube([s * 0.058, hy - 0.035, 0.05], [s * 0.08, hy - 0.004, -0.012], 0.003, 0.003, 3, { color: 0xf2f2f2, round: false }); }
    if (L.glasses === 'sun') { for (const s of [-1, 1]) { b.ell(s * 0.033, hy + 0.012, 0.09, 0.03, 0.019, 0.008, { color: 0x0a0a0c, w: 8, h: 4 }); b.box(s * 0.077, hy + 0.016, 0.036, 0.005, 0.007, 0.11, { color: 0x0c0c0c }); } b.box(0, hy + 0.018, 0.094, 0.024, 0.006, 0.006, { color: 0x0c0c0c }); }
    else if (L.glasses === 'clear') {
      for (const s of [-1, 1]) {
        for (let k = 0; k < 8; k++) { const a0 = k / 8 * TAU, a1 = (k + 1) / 8 * TAU; b.tube([s * 0.033 + Math.cos(a0) * 0.026, hy + 0.012 + Math.sin(a0) * 0.018, 0.093], [s * 0.033 + Math.cos(a1) * 0.026, hy + 0.012 + Math.sin(a1) * 0.018, 0.093], 0.0028, 0.0028, 3, { color: 0x1a1a1a, round: false }); }
        b.box(s * 0.077, hy + 0.016, 0.036, 0.004, 0.005, 0.11, { color: 0x1a1a1a });
      }
      b.box(0, hy + 0.018, 0.094, 0.016, 0.004, 0.004, { color: 0x1a1a1a });
    }
    hair(b, L, hy, hi);
    if (L.hat === 'cap') {
      b.ell(0, hy + 0.034, -0.006, 0.096, 0.09, 0.116, { color: L.hatColor, color2: shade(L.hatColor, 0.93), w: hi ? 12 : 10, h: 5, t1: Math.PI * 0.5 });
      b.ell(0, hy + 0.038, 0.118, 0.074, 0.01, 0.07, { color: shade(L.hatColor, 0.8), w: 8, h: 3 });
      if (hi) b.ell(0, hy + 0.123, -0.004, 0.012, 0.008, 0.012, { color: shade(L.hatColor, 0.8), w: 5, h: 3 });
    } else if (L.hat === 'pcap') {
      b.cyl(0, hy + 0.066, -0.008, 0.1, 0.1, 0.034, 14, { color: 0x0c0c0c, caps: false }); b.cyl(0, hy + 0.109, -0.008, 0.1, 0.12, 0.055, 14, { color: L.hatColor });
      b.ell(0, hy + 0.054, 0.1, 0.074, 0.01, 0.06, { color: 0x0c0c0c, w: 8, h: 3 }); b.box(0, hy + 0.104, 0.106, 0.03, 0.036, 0.008, { color: 0xd4af37 });
    } else if (L.hat === 'conical') b.cyl(0, hy + 0.135, 0, 0.27, 0.01, 0.13, 14, { color: 0xd9c48a });
  });
  if (!g.userData.tr) { g.translate(0, -0.55, 0); g.userData.tr = 1; }
  return g;
}
function upperGeo(L, hi) {
  return hg('U' + hi + [L.top, L.shirt, L.tone, L.female].join('|'), b => {
    b.uvc(WUV[0], WUV[1]);
    const f = L.female, ra = f ? 0.046 : 0.052, rm = f ? 0.046 : 0.054, rb = f ? 0.037 : 0.042, skin = L.skin, t = L.top, sg = hi ? 10 : 6;
    const sleeve = t === 'tank' ? 0 : (t === 'tee' || t === 'vest' || t === 'apron') ? 0.15 : 0.28, full = sleeve >= 0.28, col = full ? L.shirt : skin, e = full ? 0.004 : 0;
    { const r0 = sleeve ? ra + 0.013 : ra + 0.004; b.ell(0, 0, 0, r0, r0, r0, { color: sleeve ? L.shirt : skin, w: hi ? 8 : 6, h: hi ? 5 : 4 }); } // 肩頭要比袖管大一點，才不會露出袖口邊
    if (hi) { b.tube([0, 0, 0], [0, -0.12, 0.004], ra + e, rm + e, sg, { color: col, round: false }); b.tube([0, -0.12, 0.004], [0, -0.28, 0], rm + e, rb + e, sg, { color: col, round: false }); }
    else b.tube([0, 0, 0], [0, -0.28, 0], ra + e, rb + e, sg, { color: col, round: false });
    b.ell(0, -0.28, 0, rb + e, rb + e, rb + e, { color: col, w: 6, h: 4 });
    if (hi && full) for (const y of [-0.215, -0.245]) b.tube([0, y, 0.002], [0, y - 0.012, 0.001], rb + e + 0.007, rb + e + 0.004, sg, { color: shade(L.shirt, 0.86), round: false }); // 手肘皺褶
    if (sleeve && !full) {
      b.tube([0, 0, 0], [0, -sleeve, 0.003], ra + 0.01, rm + 0.008, sg, { color: L.shirt, round: false });
      if (hi) b.tube([0, -sleeve + 0.014, 0.003], [0, -sleeve, 0.003], rm + 0.011, rm + 0.011, sg, { color: shade(L.shirt, 0.82), round: false });
    }
  });
}
function foreGeo(L, hi, side) {
  return hg('F' + hi + side + [L.top, L.shirt, L.tone, L.female, side === 'L' ? L.carry : '', side === 'L' ? L.watch : ''].join('|'), b => {
    b.uvc(WUV[0], WUV[1]);
    const f = L.female, ra = f ? 0.036 : 0.041, rm = f ? 0.037 : 0.044, rb = f ? 0.027 : 0.031, skin = L.skin, t = L.top, sg = hi ? 10 : 6;
    const long = t === 'long' || t === 'jacket' || t === 'suit' || t === 'hoodie', col = long ? L.shirt : skin, e = long ? 0.004 : 0;
    if (hi) { b.tube([0, 0, 0], [0, -0.08, 0], ra + e, rm + e, sg, { color: col, round: false }); b.tube([0, -0.08, 0], [0, -0.25, 0], rm + e, rb + e, sg, { color: col, round: false }); }
    else b.tube([0, 0, 0], [0, -0.25, 0], ra + e, rb + e, sg, { color: col, round: false });
    if (long && hi) b.tube([0, -0.222, 0], [0, -0.252, 0], rb + 0.012, rb + 0.01, sg, { color: shade(L.shirt, 0.82), round: false });
    if (hi) { // 手掌、四指、拇指
      b.ell(0, -0.292, 0.004, 0.017, 0.042, 0.033, { color: skin, w: 6, h: 4 });
      for (let k = 0; k < 4; k++) { const z = -0.02 + k * 0.0135, l = 0.058 + ((k === 1 || k === 2) ? 0.008 : 0) - (k === 0 ? 0.008 : 0); b.tube([0, -0.326, z], [0.004, -0.326 - l, z + 0.004], 0.0078, 0.0064, 4, { color: skin, capA: false }); }
      b.tube([0, -0.272, 0.03], [0.004, -0.318, 0.05], 0.0095, 0.0075, 4, { color: skin, capA: false });
    } else { b.ell(0, -0.3, 0.004, 0.02, 0.05, 0.034, { color: skin, w: 6, h: 4 }); b.ell(0, -0.345, 0, 0.017, 0.028, 0.03, { color: skin, w: 5, h: 3 }); }
    if (side !== 'L') return;
    if (L.watch) { b.tube([0, -0.23, 0], [0, -0.25, 0], rb + 0.007, rb + 0.006, sg, { color: 0x1a1a1a, round: false }); b.box(rb + 0.008, -0.24, 0, 0.008, 0.026, 0.026, { color: 0xc9ccd1 }); }
    if (L.carry === 'bag') { // 塑膠袋
      for (const s of [-1, 1]) b.tube([0, -0.35, s * 0.012], [0, -0.45, s * 0.05], 0.004, 0.004, 3, { color: 0xf2e6e6, round: false });
      b.ell(0, -0.56, 0, 0.065, 0.115, 0.1, { color: 0xf4eaea, w: hi ? 8 : 6, h: hi ? 5 : 4 }); b.ell(0, -0.6, 0, 0.05, 0.06, 0.08, { color: U.pick([0xd94f4f, 0x4fae6a, 0xe6b422]), w: 6, h: 4 });
    } else if (L.carry === 'drink') { // 手搖飲
      b.cyl(0.012, -0.365, 0.03, 0.027, 0.033, 0.12, 8, { color: 0xf5efe6 }); b.cyl(0.012, -0.385, 0.03, 0.029, 0.031, 0.06, 8, { color: 0x8a5a34, caps: false });
      b.cyl(0.012, -0.3, 0.03, 0.035, 0.035, 0.012, 8, { color: 0xd8d8d8 }); b.tube([0.012, -0.3, 0.03], [0.02, -0.22, 0.04], 0.004, 0.004, 3, { color: 0xd94f4f, round: false });
    } else if (L.carry === 'phone') { b.box(0.014, -0.335, 0.03, 0.01, 0.13, 0.064, { color: 0x151517, bottom: true }); b.box(0.02, -0.335, 0.03, 0.002, 0.118, 0.056, { color: 0x9fd0ff }); }
  });
}
function thighGeo(L, hi) {
  return hg('H' + hi + [L.bottom, L.pants, L.tone, L.female].join('|'), b => {
    b.uvc(WUV[0], WUV[1]);
    const ra = L.female ? 0.084 : 0.082, rm = 0.08, rb = 0.058, skin = L.skin, bt = L.bottom, sg = hi ? 10 : 6;
    const col = bt === 'pants' ? L.pants : skin, e = bt === 'pants' ? 0 : -0.006;
    if (hi) { b.tube([0, 0, 0], [0, -0.16, 0.005], ra + e, rm + e, sg, { color: col, round: false }); b.tube([0, -0.16, 0.005], [0, -0.4, 0], rm + e, rb + e, sg, { color: col, round: false }); }
    else b.tube([0, 0, 0], [0, -0.4, 0], ra + e, rb + e, sg, { color: col, round: false });
    b.ell(0, -0.4, 0, rb + e, rb + e, rb + e, { color: col, w: 6, h: 4 });
    if (hi && bt === 'pants') { for (const y of [-0.33, -0.36]) b.tube([0, y, 0.002], [0, y - 0.012, 0.001], rb + 0.012, rb + 0.008, sg, { color: shade(L.pants, 0.86), round: false }); b.box(0.082, -0.2, 0, 0.004, 0.4, 0.012, { color: shade(L.pants, 0.8) }); } // 膝蓋皺褶、褲縫
    if (bt === 'shorts') { b.tube([0, 0, 0], [0, -0.27, 0.004], ra + 0.006, rm + 0.004, sg, { color: L.pants, round: false }); if (hi) b.tube([0, -0.255, 0.004], [0, -0.27, 0.004], rm + 0.008, rm + 0.008, sg, { color: shade(L.pants, 0.8), round: false }); }
  });
}
function shinGeo(L, hi) {
  return hg('S' + hi + [L.bottom, L.pants, L.tone, L.shoes, L.shoe].join('|'), b => {
    b.uvc(WUV[0], WUV[1]);
    const long = L.bottom === 'pants', col = long ? L.pants : L.skin, r0 = long ? 0.058 : 0.05, r1 = long ? 0.062 : 0.054, r2 = long ? 0.046 : 0.037, sg = hi ? 10 : 6;
    if (hi) { b.tube([0, 0, 0], [0, -0.13, -0.012], r0, r1, sg, { color: col, round: false }); b.tube([0, -0.13, -0.012], [0, -0.38, 0], r1, r2, sg, { color: col, round: false }); }
    else b.tube([0, 0, 0], [0, -0.38, 0], r0, r2, sg, { color: col, round: false });
    if (hi && long) b.tube([0, -0.345, 0], [0, -0.385, 0.004], r2 + 0.012, r2 + 0.016, sg, { color: shade(L.pants, 0.88), round: false }); // 褲腳
    if (L.shoes === 'slipper') { // 藍白拖
      b.ell(0, -0.435, 0.05, 0.042, 0.03, 0.11, { color: L.skin, w: 6, h: 4 });
      b.box(0, -0.468, 0.045, 0.095, 0.022, 0.26, { color: 0x2a6fdb, bottom: true }); b.box(0, -0.455, 0.045, 0.097, 0.006, 0.262, { color: 0xf2f2f2 });
      if (hi) { for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.024, -0.428, 0.1, 0, s * 0.5, 0)); b.box(0, 0, 0, 0.058, 0.012, 0.022, { color: 0xf2f2f2 }); b.setM(null); } for (let k = 0; k < 4; k++) b.ell(-0.027 + k * 0.018, -0.443, 0.152, 0.008, 0.008, 0.012, { color: L.skin, w: 5, h: 3 }); }
      else b.box(0, -0.425, 0.1, 0.1, 0.012, 0.03, { color: 0xf2f2f2 });
    } else {
      const lea = L.shoes === 'leather', c = lea ? 0x2a1c12 : L.shoe;
      if (hi) {
        b.box(0, -0.466, 0.045, 0.094, 0.022, 0.25, { color: lea ? 0x1a120c : 0xeeeeee, bottom: true });
        b.ell(0, -0.466, 0.168, 0.047, 0.011, 0.03, { color: lea ? 0x1a120c : 0xeeeeee, w: 6, h: 3 });
        b.box(0, -0.478, 0.05, 0.09, 0.006, 0.272, { color: 0x1c1c1c, bottom: true });
        b.ell(0, -0.428, 0.04, 0.047, 0.04, 0.115, { color: c, w: 8, h: 5 });
        b.ell(0, -0.44, 0.135, 0.044, 0.03, 0.045, { color: shade(c, lea ? 1.2 : 0.85), w: 6, h: 4 });
        b.tube([0, -0.358, 0], [0, -0.392, 0.002], r2 + 0.006, r2 + 0.01, 8, { color: shade(c, 0.78), round: false });
        if (!lea) { for (let k = 0; k < 3; k++) b.box(0, -0.398 - k * 0.006, 0.062 + k * 0.028, 0.05, 0.006, 0.012, { color: 0xffffff }); for (const s of [-1, 1]) b.box(s * 0.047, -0.436, 0.03, 0.004, 0.02, 0.1, { color: 0xffffff }); }
        else b.box(0, -0.46, -0.06, 0.08, 0.034, 0.05, { color: 0x120c08, bottom: true });
        if (!long && !lea) b.tube([0, -0.33, 0], [0, -0.365, 0], r2 + 0.004, r2 + 0.006, 8, { color: 0xf2f2f2, round: false });
      } else {
        b.ell(0, -0.432, 0.05, 0.05, 0.042, 0.125, { color: c, w: 6, h: 4 });
        b.box(0, -0.468, 0.048, 0.098, 0.024, 0.27, { color: lea ? 0x151515 : 0xe8e8e8, bottom: true });
      }
    }
  });
}
function helmetGeo(color) {
  return cg('helmet' + color, b => {
    b.uvc(WUV[0], WUV[1]);
    const hy = 1.64 - 0.92;
    b.setM(Batch.M(0, hy, 0, -0.22, 0, 0)); b.ell(0, 0.04, -0.01, 0.118, 0.115, 0.128, { color, w: 12, h: 6, t1: Math.PI * 0.56 }); b.setM(null);
    b.ell(0, hy + 0.045, 0.1, 0.085, 0.012, 0.05, { color: 0x1a1a1a, w: 8, h: 3 });
    b.box(0, hy + 0.09, -0.13, 0.03, 0.05, 0.01, { color: shade(color, 0.6) });
    for (const s of [-1, 1]) b.tube([s * 0.1, hy, -0.01], [s * 0.05, hy - 0.11, 0.05], 0.006, 0.006, 4, { color: 0x151515, round: false });
  });
}
function umbrellaGeo(color) { // 握把在原點，傘面在上方
  return cg('umb' + color, b => {
    b.cyl(0, 0.72, 0, 0.56, 0.03, 0.2, 8, { color, caps: false });
    b.disc(0, 0.622, 0, 0.555, 8, { sign: -1, color: shade(color, 0.6) });
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; b.tube([0, 0.8, 0], [Math.cos(a) * 0.54, 0.628, Math.sin(a) * 0.54], 0.004, 0.004, 3, { color: 0x555555, round: false }); }
    b.tube([0, 0.86, 0], [0, 0.1, 0], 0.008, 0.008, 4, { color: 0x9aa0a6, round: false });
    b.tube([0, 0.1, 0], [0, 0, 0], 0.014, 0.014, 5, { color: 0x2a1c12 });
  });
}
const UMB = [0x222226, 0x2a5fa8, 0xc0392b, 0xf1c40f, 0x7f8c8d, 0x2e7d5a, 0xff8fb1];
function geoSet(L, hi) { const s = [torsoGeo(L, hi), upperGeo(L, hi), foreGeo(L, hi, 'L'), foreGeo(L, hi, 'R'), thighGeo(L, hi), shinGeo(L, hi), headGeo(L, hi)]; for (const g of s) g.userData.n++; return s; }
function dropSet(s) { for (const g of s) if (--g.userData.n <= 0) { HGC.delete(g.userData.k); g.dispose(); } }
/* 切換精細度：1=近看用（手指、鈕扣、鞋帶……）0=遠處用。兩套都建過之後就留著，直到人物被移除 */
MD.setLOD = function (h, hi) {
  hi = hi ? 1 : 0; if (h.lod === hi) return; h.lod = hi;
  const s = h.sets[hi] || (h.sets[hi] = geoSet(h.look, hi)), m = h.meshes;
  m.torso.geometry = s[0]; m.upperL.geometry = m.upperR.geometry = s[1]; m.foreL.geometry = s[2]; m.foreR.geometry = s[3];
  m.thighL.geometry = m.thighR.geometry = s[4]; m.shinL.geometry = m.shinR.geometry = s[5]; m.head.geometry = s[6];
};
/* 人物從場景移除時呼叫：釋放它用到的幾何 */
MD.freeHuman = function (h) { if (h.sk && G.people) G.people.release(h); for (const s of h.sets) if (s) dropSet(s); h.sets = [null, null]; h.lod = -1; };
MD.humanCacheSize = () => HGC.size;
MD.makeHuman = function (L0, hi) {
  const L = MD.fixLook(L0), g = new THREE.Group(), mat = G.mat.human; g.rotation.order = 'YXZ';
  const mesh = parent => { const m = new THREE.Mesh(undefined, mat); m.castShadow = true; parent.add(m); return m; };
  const torso = new THREE.Group(); torso.position.y = 0.92; g.add(torso);
  const h = { g, look: L, torso, held: null, heldId: null, meshes: {}, lod: -1, sets: [null, null], umb: null, seed: Math.random() * 6 };
  h.meshes.torso = mesh(torso);
  h.head = new THREE.Group(); h.head.position.y = 0.55; h.head.rotation.order = 'YXZ'; torso.add(h.head); h.meshes.head = mesh(h.head);
  const sx = L.female ? 0.168 : 0.192;
  for (const s of [1, -1]) {
    const a = new THREE.Group(); a.position.set(s * sx, 0.455, 0); torso.add(a);
    const f = new THREE.Group(); f.position.y = -0.28; a.add(f);
    const t = new THREE.Group(); t.position.set(s * 0.095, 0.88, 0); g.add(t);
    const sh = new THREE.Group(); sh.position.y = -0.4; t.add(sh);
    const k = s > 0 ? 'L' : 'R';
    h['arm' + k] = a; h['fore' + k] = f; h['leg' + k] = t; h['shin' + k] = sh;
    h.meshes['upper' + k] = mesh(a); h.meshes['fore' + k] = mesh(f); h.meshes['thigh' + k] = mesh(t); h.meshes['shin' + k] = mesh(sh);
  }
  h.helmet = new THREE.Mesh(helmetGeo(L.helmetColor || 0xe8e8e8), mat); h.helmet.castShadow = true; h.helmet.visible = false; h.helmet.position.y = -0.55; h.head.add(h.helmet);
  g.scale.set(L.build * L.scale, L.scale, L.build * L.scale);
  MD.setLOD(h, hi ? 1 : 0);
  MD.pose(h, {});
  return h;
};
MD.relook = function (h, L0) { const lod = h.lod < 0 ? 0 : h.lod, old = h.sets; h.look = MD.fixLook(L0); h.sets = [null, null]; h.lod = -1; MD.setLOD(h, lod); for (const s of old) if (s) dropSet(s); };
/* 姿勢。o: {phase, amp(0~1，>0.75 視為跑步), sit, aim, attack(1→0), kind('jab'|'cross'|'kick'|'swing'), hands, dead, helmet, umbrella,
   talk(講話比手勢), phone(看手機), wave(揮手), hit(受擊 1→0), cower(抱頭蹲), film(舉手機拍), look(想看的方向，相對身體的角度), snap(不做平滑)}
   先算每個關節的目標角度，再往目標平滑靠近，動作之間不會瞬間切換。 */
const ease = u => u * u * (3 - 2 * u), seg01 = (u, a, b) => u <= a ? 0 : u >= b ? 1 : ease((u - a) / (b - a));
/* 全身姿勢的關鍵格（22 個關節值，順序同 MD.pose）：翻欄杆跳河、空中、入水、從水裡爬上岸、翻圍籬、爬梯子（swim.js 在兩格之間內插） */
const LKEY = {
  stand: [0, 0, 0, 0, 0.04, 0, 0.09, 0.04, 0, -0.09, -0.22, -0.22, 0, 0, 0.05, 0.05, 0.02, -0.02, 0, 0, 0, 0],
  reach: [0.05, 0, 0, 0, -2.75, 0, 0.2, -2.75, 0, -0.2, -0.25, -0.25, -0.25, -0.1, 0.5, 0.35, 0.1, -0.1, 0, 0, -0.3, 0],            // 手往上伸到岸邊
  hang: [0.12, 0, 0, 0, -2.25, 0, 0.32, -2.25, 0, -0.32, -1.25, -1.25, -0.35, 0.1, 0.65, 0.3, 0.12, -0.12, 0, 0, -0.2, 0],         // 雙手抓住岸邊、手肘彎
  push: [0.28, 0, 0, 0, -0.35, 0, 0.3, -0.35, 0, -0.3, -0.05, -0.05, 0.05, 0.05, 0.15, 0.15, 0.05, -0.05, 0, 0, 0.15, 0],          // 手撐直，身體撐出水面
  knee: [0.7, 0, 0.05, -0.15, -0.55, 0, 0.25, -0.55, 0, -0.25, -0.35, -0.35, 0.25, -1.7, 0.35, 2.0, 0.05, -0.1, 0.05, 0, 0.2, 0],    // 右腳跨上岸、膝蓋頂著
  grab: [0.15, 0, 0, 0, -1.2, 0, 0.2, -1.2, 0, -0.2, -0.6, -0.6, 0, 0, 0.1, 0.1, 0.03, -0.03, 0, 0, 0.15, 0],                       // 兩手撐住欄杆
  over: [0.45, 0.25, 0.1, 0, -0.7, 0, 0.3, -0.7, 0, -0.3, -0.1, -0.1, -1.5, -1.5, 1.8, 1.8, 0.45, -0.1, 0, 0.2, 0.2, 0],           // 撐在欄杆上、雙腳收起來甩過去
  land: [0.3, 0, 0, -0.17, -0.45, 0, 0.35, -0.45, 0, -0.35, -0.4, -0.4, -0.75, -0.75, 1.35, 1.35, 0.06, -0.06, 0.05, 0, 0.12, 0],     // 落地屈膝
  step: [0.15, 0, 0, 0, 0.25, 0, 0.12, -0.35, 0, -0.12, -0.4, -0.4, 0.15, -1.25, 0.2, 1.35, 0.03, -0.05, 0.04, 0, 0.1, 0],          // 抬腳跨過矮牆
  airUp: [0.05, 0, 0, 0, -1.6, 0, 0.65, -1.6, 0, -0.65, -0.4, -0.4, -0.5, -0.3, 0.9, 0.6, 0.1, -0.1, 0, 0, -0.1, 0],              // 剛放手：手張開、膝蓋收
  pencil: [0, 0, 0, 0, -0.12, 0, 0.1, -0.12, 0, -0.1, -0.05, -0.05, 0.02, 0.02, 0.03, 0.03, 0, 0, 0, 0, 0.05, 0],                 // 往下掉：雙腳併攏、手貼身體
  enter: [0, 0, 0, 0, -2.95, 0, 0.12, -2.95, 0, -0.12, -0.05, -0.05, 0.02, 0.02, 0.03, 0.03, 0, 0, 0, 0, -0.1, 0],               // 快碰到水面：手舉高
};
function ledgeKey(n, ph, t) {
  if (n === 'tread') { const tA = Math.sin(t * 2.4), tB = Math.sin(t * 2.4 + 1.6), tL = Math.sin(t * 3.1); return [0, 0, 0, 0, -0.4 + tA * 0.25, 0, 0.95 + tB * 0.22, -0.4 - tA * 0.25, 0, -0.95 - tB * 0.22, -0.95 + tA * 0.2, -0.95 - tA * 0.2, -0.55 + tL * 0.35, -0.55 - tL * 0.35, 1.15 + tL * 0.4, 1.15 - tL * 0.4, 0.28, -0.28, 0, 0, -0.15, 0]; }
  if (n === 'ladder') { // 爬梯子：左手和右腳一起往上、右手和左腳一起往上，一階一階換手換腳；頭往上看
    const s = Math.sin(ph || 0);
    return [0.1, 0, 0, 0, -2.3 - 0.45 * s, 0, 0.15, -2.3 + 0.45 * s, 0, -0.15, -1.0 + 0.5 * s, -1.0 - 0.5 * s, -0.55 + 0.45 * s, -0.55 - 0.45 * s, 0.9 - 0.6 * s, 0.9 + 0.6 * s, 0.06, -0.06, 0, 0, -0.25, 0];
  }
  return LKEY[n] || LKEY.stand;
}
MD.LKEY = LKEY; // 其他檔案可以加自己的姿勢（快艇 boat.js）
/* ---------- 徒手格鬥：護架＋四種拳（左刺拳、右直拳、左勾拳、右擺拳） ----------
   每一拳都從護架（雙拳護在下巴前、手肘往下）出發：先蓄力（轉腰、拳頭微收）→ 腰和肩膀轉出去、重心往前，拳頭直線（直拳）或弧線（勾拳）打到正前方
   → 停一下（這時打中）→ 收回護架。拳頭的位置在角色座標裡指定，再用兩節 IK 反推上臂、前臂角度，所以不管身體轉多少，拳都打向正前方。
   ATK：dur＝整個動作秒數，hit＝打中的時間點（佔 dur 的比例，拳頭伸到最長），cd＝多久後可以再出手（main.js、entities.js、incidents.js 共用） */
const ATK = MD.ATK = {
  jab: { dur: 0.36, hit: 0.41, cd: 0.3 }, cross: { dur: 0.48, hit: 0.45, cd: 0.4 }, hook: { dur: 0.5, hit: 0.48, cd: 0.42 }, hookR: { dur: 0.62, hit: 0.51, cd: 0.6 },
  kick: { dur: 0.74, hit: 0.5, cd: 0.7 }, shove: { dur: 0.62, hit: 0.44, cd: 0.6 }, swing: { dur: 0.72, hit: 0.42, cd: 0.6 },
};
const PK = { jab: [0.1, 0.36, 0.46, 0.86], cross: [0.14, 0.4, 0.5, 0.9], hook: [0.2, 0.44, 0.52, 0.92], hookR: [0.24, 0.46, 0.56, 0.95] }; // 蓄力結束、伸到最長、停留結束、收回結束
/* 出拳進度：l＝蓄力（0→1），e＝打出去（0→1，先快後慢；擺拳停留時再多甩一點），r＝收回（0→1），w＝離開護架的程度。第一人稱（fpview.js）用同一條曲線 */
MD.punchPhase = function (kind, u) {
  const k = PK[kind]; if (!k) return null;
  const l = seg01(u, 0, k[0]), x = U.clamp((u - k[0]) / (k[1] - k[0]), 0, 1), r = seg01(u, k[2], k[3]);
  let e = 1 - Math.pow(1 - x, 2.4); if (kind === 'hookR') e += 0.12 * seg01(u, k[1], k[2]);
  return { l, e, r, w: l * (1 - r), side: kind === 'jab' || kind === 'hook' ? 'L' : 'R' };
};
const FA = { piv: 1.1, sx: 0.2, sy: 0.26, sz: -0.02, a: 0.275, c: 0.345 }; // 胸口轉動中心高度、肩膀相對位置、上臂長、前臂＋拳頭長（真人模型的比例）
const _fq = new THREE.Quaternion(), _fq2 = new THREE.Quaternion(), _fqT = new THREE.Quaternion(), _fe = new THREE.Euler(), _fm = new THREE.Matrix4();
const _fS = new THREE.Vector3(), _fT = new THREE.Vector3(), _fU = new THREE.Vector3(), _fP = new THREE.Vector3(), _fE = new THREE.Vector3(), _fD = new THREE.Vector3(), _fF = new THREE.Vector3(), _fB = new THREE.Vector3(), _fH = new THREE.Vector3();
/* 一隻手臂：拳頭到 T（角色座標），手肘往 pole 那邊彎 → 寫進 V（上臂 x,y,z 和前臂彎曲） */
function fistArm(V, L, T, pole, qT) {
  const sg = L ? 1 : -1;
  _fS.set(FA.sx * sg, FA.sy, FA.sz).applyQuaternion(qT); _fS.y += FA.piv;
  _fT.set(T[0], T[1], T[2]); _fU.copy(_fT).sub(_fS); let d = _fU.length(); _fU.multiplyScalar(1 / (d || 1));
  const a = FA.a, c = FA.c; d = U.clamp(d, Math.abs(a - c) + 0.02, (a + c) * 0.995);
  _fP.set(pole[0], pole[1], pole[2]); _fP.addScaledVector(_fU, -_fP.dot(_fU)).normalize();
  const ca = (a * a + d * d - c * c) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  _fE.copy(_fS).addScaledVector(_fU, a * ca).addScaledVector(_fP, a * sa);                   // 手肘
  _fD.copy(_fE).sub(_fS).normalize(); _fF.copy(_fS).addScaledVector(_fU, d).sub(_fE).normalize(); // 上臂、前臂方向
  const cb = U.clamp(_fD.dot(_fF), -1, 1); _fB.copy(_fF).addScaledVector(_fD, -cb);
  if (_fB.lengthSq() < 1e-6) _fB.copy(_fP).negate(); _fB.normalize();                        // 前臂往哪邊彎（伸直時照 pole）
  _fH.crossVectors(_fB, _fD);                                                                // 手肘的轉軸
  _fm.makeBasis(_fH, _fD.negate(), _fB); _fq2.copy(qT).invert(); _fq.setFromRotationMatrix(_fm).premultiply(_fq2); _fe.setFromQuaternion(_fq, 'XYZ');
  const i = L ? 4 : 7; V[i] = _fe.x; V[i + 1] = _fe.y; V[i + 2] = _fe.z; V[L ? 10 : 11] = -Math.acos(cb);
}
const lerp3 = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
/* 拳的弧線（勾拳、擺拳）：以胸前一點為圓心，從身體外側掃到正前方 */
const arc = (C, r, sg, ps, y0, y1, t) => { const q = ps[0] + (ps[1] - ps[0]) * t; return [C[0] + sg * r * Math.cos(q), y0 + (y1 - y0) * U.clamp(t, 0, 1), C[2] + r * Math.sin(q)]; };
const FX0 = [0, 0, 0, 0, 0];
/* 護架：雙拳在下巴兩側（左手在前）、手肘往下；z＝手腕→指根的方向（朝前上方），m＝掌心朝向（朝內，拳眼朝上） */
const FG = { tw: -0.22, lean: 0.12, hip: -0.12, L: [0.12, 1.43, 0.27], R: [-0.11, 1.41, 0.17], pL: [0.35, -1, -0.15], pR: [-0.35, -1, -0.15], zL: [-0.12, 0.62, 0.78], zR: [0.12, 0.62, 0.78], mL: [-1, 0, 0.15], mR: [1, 0, 0.15] };
const DOWN = [0, -1, 0];
/* 拳頭的 x（食指根→小指根）：由掌心朝向和 z 算（跟 fpview.js 的手部框架一樣：Y＝Z×X＝掌心×左右手，所以 X＝Y×Z） */
function palmX(z, m, sg) { _fB.set(m[0] * sg, m[1] * sg, m[2] * sg).cross(_fH.set(z[0], z[1], z[2])); return [_fB.x, _fB.y, _fB.z]; }
/* 護架＋出拳，寫進 V；g＝護架程度（0～1），legs＝站著不動時才改腳（走路、跑步時腳照原本的步伐）。
   ik：給真人模型的拳頭目標（角色座標的位置、方向、手肘方向），people.js 用骨架本身的兩節 IK 對準（比角度準）；回傳轉胯、握拳、肩膀前送的量 */
function fistPose(V, g, kind, u, legs, ik) {
  const ph = kind && MD.punchPhase(kind, u), w = ph ? ph.w : 0, e = ph ? ph.e : 0, l = ph ? ph.l : 0;
  let tw = FG.tw, lean = FG.lean, hip = FG.hip, fL = FG.L, fR = FG.R, pL = FG.pL, pR = FG.pR, kF = 0, drop = 0, clL = 0, clR = 0, zL = FG.zL, zR = FG.zR, mL = FG.mL, mR = FG.mR;
  if (ph) {
    const mix = (gv, lv, pv) => gv + ((lv + (pv - lv) * e) - gv) * w;   // 護架 → 蓄力 → 打出去 → 收回
    if (kind === 'jab') {
      tw = mix(FG.tw, -0.18, -0.62); lean = mix(FG.lean, 0.11, 0.2); hip = mix(FG.hip, -0.1, -0.24);
      fL = lerp3(FG.L, lerp3([0.13, 1.41, 0.235], [0.035, 1.42, 0.74], e), w); pL = lerp3(FG.pL, lerp3(FG.pL, [1, -0.45, 0], e), w);
      fR = lerp3(FG.R, [-0.09, 1.43, 0.15], w); kF = 0.08 * e * w; clL = e * w;
      zL = lerp3(FG.zL, lerp3(FG.zL, [-0.17, 0.08, 1], e), w); mL = lerp3(FG.mL, lerp3(FG.mL, DOWN, e), w);       // 伸直時拳心轉向下
    } else if (kind === 'cross') {
      tw = mix(FG.tw, -0.36, 0.62); lean = mix(FG.lean, 0.08, 0.24); hip = mix(FG.hip, -0.2, 0.3);
      fR = lerp3(FG.R, lerp3([-0.13, 1.4, 0.13], [-0.01, 1.42, 0.78], e), w); pR = lerp3(FG.pR, lerp3(FG.pR, [-1, -0.45, 0], e), w);
      fL = lerp3(FG.L, [0.09, 1.43, 0.16], w * e); kF = 0.14 * e * w; drop = 0.015 * e * w; clR = e * w;
      zR = lerp3(FG.zR, lerp3(FG.zR, [0.2, 0.08, 1], e), w); mR = lerp3(FG.mR, lerp3(FG.mR, DOWN, e), w);
    } else if (kind === 'hook') {
      tw = mix(FG.tw, 0.02, -0.72); lean = mix(FG.lean, 0.12, 0.18); hip = mix(FG.hip, -0.02, -0.3);
      fL = lerp3(FG.L, arc([0.02, 0, 0.1], 0.4, 1, [0.55, 1.75], 1.42, 1.41, e), w); pL = lerp3(FG.pL, [1, 0.12, -0.35], w);
      fR = lerp3(FG.R, [-0.09, 1.43, 0.15], w); kF = 0.1 * e * w; clL = 0.6 * e * w;
      zL = lerp3(FG.zL, lerp3([0.1, 0.25, 1], [-0.85, 0, 0.5], e), w); mL = lerp3(FG.mL, lerp3([-0.4, -0.9, 0], DOWN, e), w); // 拳頭橫著掃過來
    } else { // hookR：右擺拳，由右後上方大弧線往前下方掃過去，整個身體轉出去
      tw = mix(FG.tw, -0.55, 0.85); lean = mix(FG.lean, 0.04, 0.28); hip = mix(FG.hip, -0.28, 0.38);
      fR = lerp3(FG.R, arc([-0.02, 0, 0.08], 0.46, -1, [0.35, 1.8], 1.46, 1.33, e), w); pR = lerp3(FG.pR, lerp3([-1, 0.12, -0.35], [-1, -0.25, -0.3], e), w);
      fL = lerp3(FG.L, [0.09, 1.43, 0.16], w * Math.max(l * 0.4, e)); kF = 0.18 * e * w; drop = 0.03 * e * w; clR = 0.6 * e * w;
      const e1 = Math.min(1, e); zR = lerp3(FG.zR, lerp3([0, 0.35, 0.94], [0.85, -0.1, 0.5], e1), w); mR = lerp3(FG.mR, lerp3([0.4, -0.9, 0], DOWN, e1), w);
    }
  }
  if (g < 1) { tw *= g; lean = V[0] + (lean - V[0]) * g; hip *= g; }
  V[0] = lean; V[1] = tw; V[2] = 0; V[19] = -0.85 * tw; V[20] = 0.1 * g; V[21] = 0;
  _fqT.setFromEuler(_fe.set(V[0], V[1], V[2], 'XYZ'));
  const A = V.slice(4, 12); fistArm(V, true, fL, pL, _fqT); fistArm(V, false, fR, pR, _fqT);
  if (g < 1) for (let i = 4; i < 12; i++) V[i] = A[i - 4] + (V[i] - A[i - 4]) * g;
  if (ik) { ik.L.K = fL; ik.L.z = zL; ik.L.x = palmX(zL, mL, -1); ik.L.pole = pL; ik.R.K = fR; ik.R.z = zR; ik.R.x = palmX(zR, mR, 1); ik.R.pole = pR; }
  if (legs) { // 拳擊站姿：左腳在前、右腳在後，膝蓋微彎；出拳時前膝再彎、重心壓過去
    const s = g; V[12] = -0.3 * s - 0.04 * kF; V[14] = 0.16 * s + kF; V[13] = 0.22 * s + 0.05 * kF; V[15] = 0.04 * s - 0.02 * kF; V[16] = 0.06 * s; V[17] = -0.06 * s; V[3] = -(0.025 + drop) * s; V[18] = 0.06 * kF;
  }
  return [hip * g, g, g, clL, clR];
}
MD.pose = function (h, o) {
  // 0 軀幹前傾 1 軀幹扭轉 2 軀幹側傾 3 上下起伏 | 4,5,6 左臂 x,y,z | 7,8,9 右臂 x,y,z | 10 左前臂 11 右前臂 | 12,13 左右大腿 | 14,15 左右小腿 | 16,17 大腿外張 | 18 重心前後 | 19 轉頭 20 點頭 21 歪頭
  const V = [0, 0, 0, 0, 0.04, 0, 0.09, 0.04, 0, -0.09, -0.22, -0.22, 0, 0, 0, 0, 0.02, -0.02, 0, 0, 0, 0];
  const t = G.t + h.seed * 3, hab = Math.floor(h.seed) % 4; h.po = o;
  let snap = !!o.snap || !h.pv || h.pv.length !== 22, fast = false, fx = null; // fx：拳頭的附加量（給真人模型：轉胯、握拳、肩膀往前送）
  if (o.dead) { V[4] = -0.5; V[6] = 1.1; V[7] = 0.3; V[9] = -0.9; V[10] = -0.6; V[11] = -0.3; V[12] = 0.12; V[13] = -0.2; V[15] = 0.55; V[19] = 0.5; snap = true; }
  else if (o.sit) { V[12] = V[13] = -1.28; V[14] = V[15] = 1.2; V[4] = V[7] = -0.98; V[10] = V[11] = -0.42; V[6] = 0.13; V[9] = -0.13; V[0] = 0.1; V[20] = -0.08; snap = true; }
  else {
    const amp = o.amp || 0, run = amp > 0.75, s = Math.sin(o.phase || 0), c = Math.cos(o.phase || 0);
    if (amp > 0) {
      if (run) { // 跑步：膝蓋抬高、手肘彎著前後擺、身體前傾、肩膀跟著扭、頭保持看前方
        V[12] = s * 1.0 - 0.2; V[13] = -s * 1.0 - 0.2;
        V[14] = 0.3 + 1.5 * Math.max(0, -c) + 0.3 * Math.max(0, -s); V[15] = 0.3 + 1.5 * Math.max(0, c) + 0.3 * Math.max(0, s);
        V[4] = -s * 1.1 - 0.15; V[7] = s * 1.1 - 0.15; V[10] = -1.5 - 0.25 * s; V[11] = -1.5 + 0.25 * s;
        V[6] = 0.18; V[9] = -0.18; V[0] = 0.26; V[1] = -s * 0.26; V[2] = c * 0.04; V[3] = Math.abs(c) * 0.07 - 0.02; V[19] = s * 0.2; V[20] = -0.2; fast = true;
      } else { // 走路：手自然擺、骨盆與肩膀反向扭、頭微微晃
        const a = amp * 2;
        V[12] = s * 0.52 * a; V[13] = -s * 0.52 * a;
        V[14] = (0.08 + 0.9 * Math.max(0, -c)) * a; V[15] = (0.08 + 0.9 * Math.max(0, c)) * a;
        V[4] = -s * 0.48 * a + 0.04; V[7] = s * 0.48 * a + 0.04; V[10] = -0.22 - 0.35 * Math.max(0, -s) * a; V[11] = -0.22 - 0.35 * Math.max(0, s) * a;
        V[0] = 0.045; V[1] = -s * 0.13 * a; V[2] = c * 0.04 * a; V[3] = Math.abs(c) * 0.025 * a;
        V[19] = s * 0.1 * a + Math.sin(t * 0.33) * 0.28 * (hab > 1 ? 1 : 0.4); V[20] = Math.sin(t * 0.21) * 0.06; V[21] = -c * 0.03 * a; // 邊走邊看看四周
      }
    } else { // 站著：呼吸、重心換腳、東張西望，每個人還有自己的習慣站姿
      const br = Math.sin(t * 1.5), sw = Math.sin(t * 0.37), lk = Math.sin(t * 0.29) + Math.sin(t * 0.71 + 2) * 0.5;
      V[0] = 0.02 + br * 0.014; V[2] = sw * 0.045; V[1] = Math.sin(t * 0.23) * 0.06; V[6] = 0.09 + br * 0.014; V[9] = -0.09 - br * 0.014;
      V[12] = sw * 0.05; V[13] = -sw * 0.05; V[14] = Math.max(0, sw) * 0.2; V[15] = Math.max(0, -sw) * 0.2; V[16] = 0.05; V[17] = -0.05;
      V[10] = -0.24 + Math.sin(t * 0.9) * 0.05; V[11] = -0.24 + Math.cos(t * 0.8) * 0.05;
      V[19] = lk * 0.42; V[20] = Math.sin(t * 0.43) * 0.09; V[21] = -sw * 0.04;
      if (o.habit !== false) {
        if (hab === 1) { V[4] = -0.62; V[6] = -0.62; V[10] = -1.75; V[7] = -0.58; V[9] = 0.62; V[11] = -1.7; }            // 雙手抱胸
        else if (hab === 2) { V[7] = 0.25; V[9] = -0.62; V[11] = -1.35; V[2] += 0.05; }                                      // 單手插腰
        else if (hab === 3) { V[4] = 0.3; V[6] = -0.12; V[10] = -0.55; V[7] = 0.3; V[9] = 0.12; V[11] = -0.55; V[0] -= 0.03; } // 手背在後面
      }
    }
    if (o.acc && amp > 0) { const q = o.acc; if (q > 0) { V[0] += 0.22 * q; V[3] -= 0.03 * q; V[20] -= 0.1 * q; } else { V[0] -= 0.12 * q; V[14] -= 0.45 * q; V[15] -= 0.45 * q; V[12] += 0.25 * q; V[13] += 0.25 * q; V[3] += 0.06 * q; V[4] -= 0.3 * q; V[7] -= 0.3 * q; } } // 起跑：彎腰往前衝；急停：屈膝壓低、手往前擺穩住
    if (o.look) { const lk = U.clamp(o.look, -1.3, 1.3); V[19] = lk * 0.75; V[1] += lk * 0.25; }                       // 轉頭看向注意的對象
    if (o.lookP) V[20] += o.lookP;                                                                                     // 跟著鏡頭抬頭、低頭
    if (o.phone) { V[4] = -0.62; V[5] = 0; V[6] = -0.12; V[10] = -1.75; V[0] += 0.06; V[19] = 0.1; V[20] = 0.45; }        // 低頭看手機（手機在左手）
    if (o.film) { V[4] = -1.35; V[6] = -0.2; V[10] = -1.0; V[7] = -1.2; V[9] = 0.25; V[11] = -1.15; V[20] = -0.05; }
    if (o.talk) { const g = Math.sin(t * 3.1), g2 = Math.sin(t * 1.7 + 1); V[7] = -0.55 + g2 * 0.18; V[9] = -0.25; V[11] = -1.35 + g * 0.4; V[0] += g2 * 0.03; V[1] += g * 0.05; V[20] = Math.max(0, Math.sin(t * 4.2)) * 0.16; V[21] = g2 * 0.08; if (hab > 1) { V[4] = -0.35; V[6] = 0.3; V[10] = -1.2 + g2 * 0.35; } }
    if (o.wave > 0) { V[7] = -2.75; V[9] = -0.35 + Math.sin(t * 11) * 0.3; V[11] = -0.35; V[2] += 0.05; V[21] = 0.1; }
    if (o.cower) { V[0] = 0.55; V[12] = V[13] = -0.7; V[14] = V[15] = 1.3; V[4] = V[7] = -2.5; V[6] = -0.4; V[9] = 0.4; V[10] = V[11] = -1.6; V[3] = -0.28; V[20] = 0.5; }
    if (o.umbrella && !o.hands && !o.aim && !(o.attack > 0)) { V[7] = -0.45; V[11] = -1.7; V[9] = -0.03; }
    if (o.call && !o.hands && !(o.attack > 0)) { V[7] = -0.55; V[9] = -0.62; V[11] = -2.45; V[21] = 0.14; V[19] *= 0.3; } // 手機貼在耳邊
    if (o.hands) { V[4] = V[7] = -2.85; V[6] = 0.35; V[9] = -0.35; V[10] = V[11] = -0.3; V[20] = 0.1; }
    else if (o.aim) { V[7] = -1.5; V[11] = -0.06; V[9] = 0.12; V[4] = -1.3; V[6] = -0.5; V[10] = -0.55; V[1] = -0.12; V[19] = 0.1; V[20] = 0; }
    else if (o.attack > 0 ? PK[o.kind || 'jab'] : o.guard > 0) { // 徒手：護架＋出拳（fistPose）；踢腿、推人等其他招式照舊走下面
      const atk = o.attack > 0 && PK[o.kind || 'jab']; fast = true;
      fx = fistPose(V, atk ? 1 : Math.min(1, o.guard), atk ? o.kind || 'jab' : null, atk ? 1 - o.attack : 0, !(o.amp > 0), h.fik || (h.fik = { L: {}, R: {} }));
    }
    else if (o.attack > 0) {
      const u = 1 - o.attack, k = o.kind || 'jab'; fast = true; V[19] = 0; V[20] = 0.08; V[21] = 0;
      // 蓄力（0~0.3）→ 打出去（0.3~0.5）→ 停一下 → 收回（0.62~1）
      const wind = seg01(u, 0, 0.3), go = seg01(u, 0.3, 0.5), back = seg01(u, 0.64, 1), on = go * (1 - back), up = wind * (1 - back);
      V[14] = V[15] = 0.3 * up; V[3] = -0.05 * up; V[16] = 0.12 * up; V[17] = -0.12 * up;                                // 壓低重心、雙腳站開
      if (k === 'swing') { // 棒球式揮擊：球棒先拉到右肩後方，整個身體轉過去橫掃到左邊
        const sw = go;                                                              // 0 → 1：從右後方掃到左前方
        V[1] = (-0.95 + 2.0 * sw) * up; V[0] = 0.12 * up; V[2] = (0.1 - 0.2 * sw) * up;
        V[7] = -1.45 * up; V[9] = (-1.0 + 1.9 * sw) * up - 0.09 * (1 - up); V[11] = -0.75 * up + 0.45 * on * up - 0.22 * (1 - up);
        V[4] = -1.35 * up; V[6] = (-1.25 + 1.5 * sw) * up + 0.09 * (1 - up); V[10] = -0.9 * up - 0.22 * (1 - up);
        V[12] = (0.15 - 0.45 * sw) * up; V[13] = (-0.15 + 0.4 * sw) * up; V[18] = 0.12 * on; V[19] = (0.5 - 0.9 * sw) * up * -1;
      } else if (k === 'kick') { // 前踢：先提膝，再把小腿彈出去踢直，上身後仰、雙手張開保持平衡
        V[13] = -1.5 * up; V[15] = 1.9 * wind * (1 - go) * (1 - back); V[12] = 0.18 * up; V[14] = 0.3 * up; V[17] = -0.05;
        V[0] = -0.32 * up; V[1] = 0.25 * on; V[4] = -0.5 * up; V[6] = 0.9 * up + 0.09; V[10] = -1.0 * up - 0.2; V[7] = -0.2 * up; V[9] = -0.9 * up - 0.09; V[11] = -0.9 * up - 0.2; V[18] = -0.1 * on; V[20] = 0.25 * up;
      } else if (k === 'shove') { // 雙手推人（路人吵架推擠）：兩手收到胸前，再往前一推，身體跟著壓過去
        V[4] = V[7] = (-1.0 - 0.32 * go) * up + 0.04 * (1 - up); V[6] = -0.1 * up + 0.09 * (1 - up); V[9] = 0.1 * up - 0.09 * (1 - up);
        V[10] = V[11] = (-1.75 + 1.5 * go) * up - 0.22 * (1 - up); V[0] = (0.05 + 0.26 * go) * up; V[18] = 0.14 * on; V[20] = 0.12 * up;
        V[12] = -0.38 * on; V[13] = 0.18 * up;
      } else { // 不認得的招式：簡單的左手前伸（拳頭的四種拳在上面的 fistPose）
        V[1] = (0.2 * wind - 0.75 * go) * (1 - back); V[0] = 0.14 * on + 0.05 * up;
        V[4] = (-0.95 - 0.6 * go) * up; V[6] = (0.25 - 0.4 * go) * up + 0.09 * (1 - up); V[10] = -2.05 * up * (1 - go) - 0.1;
        V[7] = -1.0 * up; V[9] = -0.25 * up - 0.09; V[11] = -2.05 * up - 0.22 * (1 - up);
        V[12] = -0.4 * on; V[13] = 0.25 * up; V[18] = 0.1 * on;
      }
    }
    if (o.seat) { // 坐在塑膠椅上：大腿往前、膝蓋彎、身體往下坐；吃東西時右手（筷子）一口一口拿到嘴邊
      fast = true; V[12] = V[13] = -1.5; V[14] = V[15] = 1.55; V[3] = -0.47; V[0] = 0.14; V[16] = 0.12; V[17] = -0.12; V[19] = 0; V[20] = 0.12; V[1] = 0; V[2] = 0;
      V[4] = -0.75; V[6] = -0.2; V[10] = -1.15; V[7] = -0.75; V[9] = 0.2; V[11] = -1.15;
      if (o.edge >= 0) { V[14] = V[15] = 0.1 + 1.4 * o.edge * o.edge; V[4] = V[7] = 0.16; V[6] = 0.3; V[9] = -0.3; V[10] = V[11] = -0.28; V[0] = 0.2; V[20] = 0.04; if (o.rise > 0) { const r = o.rise, q = 1 - r; V[12] = V[13] = -1.5 * q; V[14] = V[15] = (0.1 + 1.4 * o.edge * o.edge) * q; V[3] = -0.47 * q; V[0] = 0.2 * q + 0.62 * Math.sin(Math.PI * Math.min(1, Math.pow(r, 0.8))); V[4] = V[7] = 0.16 * q - 0.45 * Math.sin(Math.PI * r); V[6] = 0.3 * q + 0.09 * r; V[9] = -0.3 * q - 0.09 * r; V[20] = -0.2 * Math.sin(Math.PI * r); } } // 下床：兩手往後推、上身前傾、站起來（rise 0～1）。下床：兩手撐在身體兩邊的床墊上，腿慢慢放下來（lootppl.js）
      if (o.eat >= 0) { const k = o.eat; V[7] = -0.6 - 0.55 * k; V[9] = 0.15 + 0.25 * k; V[11] = -1.2 - 1.05 * k; V[20] = 0.12 + 0.12 * k; V[0] = 0.14 + 0.06 * (1 - k); V[4] = -0.85; V[10] = -1.35; }
    } else if (o.carry) { // 拿著食物：左手前臂往前抬（杯子直立），邊走邊吃時拿到嘴邊
      const k = o.eat >= 0 ? o.eat : 0; V[4] = -0.28 - 0.62 * k; V[6] = 0.06 - 0.42 * k; V[10] = -1.45 - 0.85 * k; V[5] = 0; if (o.eat >= 0) V[20] = 0.08 * k;
    }
    if (o.pray > 0) { // 拜拜：雙手拿香舉到胸前 → 拜三拜 → 走上前插香 → 合十再拜
      const t = o.pray, sm = (a, b) => { const x = U.clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, k = sm(0, 0.7) * (1 - sm(6.9, 7.4));
      let bow = 0; if (t > 0.8 && t < 4.4) bow = Math.pow(Math.sin(((t - 0.8) % 1.2) / 1.2 * Math.PI), 1.4); if (t > 5.9 && t < 6.9) bow = Math.sin((t - 5.9) * Math.PI) * 0.7;
      const ins = sm(4.6, 5.0) * (1 - sm(5.25, 5.7)); fast = true;
      V[4] = V[7] = -0.95 * k - 0.35 * ins; V[6] = -0.42 * k + 0.3 * ins; V[9] = 0.42 * k - 0.3 * ins; V[10] = V[11] = -1.3 * k + 0.75 * ins; V[5] = V[8] = 0;
      V[0] = 0.02 + 0.5 * bow + 0.28 * ins; V[20] = 0.22 * bow + 0.15 * ins; V[19] = 0; V[1] = 0; V[18] = 0.06 * ins;
    } else if (o.vault >= 0) { // 翻牆、爬牆：1 矮的單手撐住側翻過去、2 中等的雙手撐上去縮腿跨過、3 高牆跳起來抓牆頭→掛著腳蹬牆→引體向上→跨腳上去→往下跳
      const u = o.vault, sm = (a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, k = o.vk; fast = true; V[19] = 0; V[21] = 0;
      if (k === 1) { const reach = sm(0, 0.25) * (1 - sm(0.6, 0.85)), over = sm(0.2, 0.45) * (1 - sm(0.62, 0.9)), land = sm(0.7, 1) * (1 - sm(0.92, 1));
        V[0] = 0.4 * reach + 0.1 * over; V[2] = 0.28 * over; V[1] = 0.32 * over; V[3] = -0.12 * land;
        V[4] = -1.25 * reach + 0.85 * over; V[6] = 0.12 + 0.35 * over; V[10] = -0.15;                                   // 左手往前撐在牆上，身體翻過去時手撐直
        V[7] = -0.6 * reach - 0.7 * over; V[9] = -0.25 - 0.9 * over; V[11] = -0.5;                                      // 右手往外張開保持平衡
        V[12] = -0.4 * reach - 1.25 * over - 0.5 * land; V[13] = -0.2 * reach - 1.35 * over - 0.5 * land; V[14] = 0.5 * reach + 1.5 * over + 0.9 * land; V[15] = 0.3 * reach + 1.6 * over + 0.9 * land; V[16] = 0.06 + 0.3 * over; V[17] = -0.06 + 0.25 * over; // 兩腳縮起來從側邊甩過去
        V[20] = 0.25 * reach;
      } else if (k === 2) { const up = sm(0, 0.3), push = sm(0.3, 0.6), over = sm(0.55, 0.8), land = sm(0.78, 1);
        V[4] = V[7] = -2.6 * up * (1 - push) - 0.35 * push * (1 - over) - 0.9 * over * (1 - land) - 0.3 * land; V[6] = 0.3; V[9] = -0.3; // 雙手舉高搭上牆頭 → 往下撐 → 跨過去時手往前
        V[10] = V[11] = -0.7 * up * (1 - push) - 0.1 * push - 0.5 * over;
        V[0] = 0.15 * up + 0.55 * push * (1 - land) + 0.15 * land; V[3] = -0.1 * land;
        V[12] = -0.9 * up * (1 - push) - 1.45 * push * (1 - land) - 0.6 * land; V[13] = -0.3 * up - 1.5 * push * (1 - land) - 0.6 * land; // 一腳先抬、兩腳縮起來跨過牆頭
        V[14] = 1.2 * up * (1 - push) + 1.75 * push * (1 - land) + 0.9 * land; V[15] = 0.6 * up + 1.8 * push * (1 - land) + 0.9 * land; V[20] = 0.2 * up - 0.1 * push;
      } else { const jump = sm(0, 0.16), hangW = sm(0.16, 0.2) * (1 - sm(0.42, 0.46)), pull = sm(0.42, 0.6), legUp = sm(0.6, 0.78), drop = sm(0.8, 1), kick = Math.sin(u * 46) * hangW;
        const armUp = Math.max(jump, hangW, 1 - pull * 0.3) * (1 - legUp);
        V[4] = V[7] = -2.95 * armUp * (1 - pull) - 1.5 * pull * (1 - legUp) - 0.6 * legUp * (1 - drop) - 2.2 * drop * (1 - sm(0.95, 1)); V[6] = 0.22; V[9] = -0.22; // 雙手抓牆頭 → 引體向上手肘彎到胸前 → 撐在牆頭 → 跳下時舉手平衡
        V[10] = V[11] = -0.2 * armUp * (1 - pull) - 2.0 * pull * (1 - legUp) - 0.4 * legUp;
        V[0] = -0.08 * hangW + 0.45 * pull * (1 - drop) + 0.2 * legUp * (1 - drop); V[20] = -0.35 * jump * (1 - pull) + 0.2 * pull;   // 掛著時抬頭看牆頭
        V[12] = -0.35 * hangW + kick * 0.45 - 0.6 * pull * (1 - legUp) - 0.3 * legUp - 0.5 * drop; V[13] = -0.35 * hangW - kick * 0.45 - 0.6 * pull * (1 - legUp) - 1.7 * legUp * (1 - drop) - 0.5 * drop; // 掛著時兩腳輪流蹬牆、右腳跨上牆頭
        V[14] = 0.6 * hangW + Math.max(0, kick) * 0.6 + 0.9 * pull * (1 - legUp) + 0.4 * legUp + 0.9 * drop; V[15] = 0.6 * hangW + Math.max(0, -kick) * 0.6 + 0.9 * pull * (1 - legUp) + 1.9 * legUp * (1 - drop) + 0.9 * drop;
        V[2] = 0.18 * legUp * (1 - drop); V[16] = 0.06; V[17] = -0.06 - 0.25 * legUp * (1 - drop);
      }
    } else if (o.climb > 0) { // 爬上車：雙手撐上去、一腳跨上去，身體往前壓
      const u = o.climb, up = Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.5); fast = true;
      V[4] = V[7] = -2.3 * (1 - u) - 1.0 * u; V[6] = 0.35; V[9] = -0.35; V[10] = V[11] = -0.5 * (1 - u) - 1.2 * u;
      V[13] = -1.5 * up; V[15] = 1.7 * up; V[12] = 0.25 - 0.9 * u; V[14] = 0.6 + 0.8 * u; V[0] = 0.55 * (1 - u) + 0.2; V[3] = -0.12 * u; V[20] = -0.25;
    } else if (o.prep > 0) { // 起跳前先蹲一下、手往後擺
      const q = Math.sin(Math.min(1, o.prep) * Math.PI * 0.5); fast = true;
      V[12] = V[13] = -0.6 * q; V[14] = V[15] = 1.15 * q; V[3] = -0.15 * q; V[0] = 0.32 * q; V[4] = V[7] = 0.55 * q; V[10] = V[11] = -0.35 * q; V[20] = 0.1 * q;
    } else if (o.jump !== null && o.jump !== undefined && !o.aim && !(o.attack > 0)) { // 跳躍：起跳抬膝、手往上擺 → 空中縮腿、手張開保持平衡 → 下降時腿伸直準備落地
      const vy = o.jump, up = U.clamp(vy / 5.6, 0, 1), dn = U.clamp(-vy / 5.6, 0, 1), top = 1 - Math.max(up, dn); fast = true;
      V[12] = 0.3 * up - 0.75 * top - 0.4 * dn; V[13] = -1.05 * up - 0.7 * top - 0.3 * dn;                 // 左腿往後蹬、右膝抬起 → 兩膝縮起 → 腳往下伸
      V[14] = 0.45 * up + 1.15 * top + 0.45 * dn; V[15] = 1.25 * up + 1.05 * top + 0.35 * dn;
      V[4] = -1.25 * up - 0.55 * top - 0.75 * dn; V[7] = -0.9 * up - 0.55 * top - 0.75 * dn;               // 手往前上方擺 → 往兩旁張開
      V[6] = 0.15 + 0.55 * top + 0.75 * dn; V[9] = -0.15 - 0.55 * top - 0.75 * dn; V[10] = -0.9 * up - 0.5 * top - 0.3 * dn; V[11] = -0.9 * up - 0.5 * top - 0.3 * dn;
      V[0] = 0.12 * up + 0.05 * top - 0.04 * dn; V[16] = 0.06 + 0.06 * dn; V[17] = -0.06 - 0.06 * dn; V[20] = 0.12 * dn;
    } else if (o.land > 0 && !o.aim && !(o.attack > 0)) { // 落地：膝蓋彎下去緩衝，身體往前壓，再站起來
      const q = Math.sin(Math.PI * Math.pow(1 - Math.min(1, o.land), 0.6)); fast = true; // 一落地很快蹲下，再慢慢站起來
      V[12] = V[12] - 0.75 * q; V[13] = V[13] - 0.75 * q; V[14] = V[14] + 1.35 * q; V[15] = V[15] + 1.35 * q; V[3] = V[3] - 0.17 * q; V[0] += 0.3 * q;
      V[4] = Math.min(V[4], -0.45 * q); V[7] = Math.min(V[7], -0.45 * q); V[6] += 0.25 * q; V[9] -= 0.25 * q; V[20] += 0.15 * q;
    }
    if (o.lie) { // 躺在地上（整個人由外面轉成水平）：雙手枕在頭後面、一腳屈膝，頭慢慢左右看
      fast = true; V[0] = 0; V[1] = 0; V[2] = 0; V[3] = 0; V[18] = 0; V[19] = Math.sin(t * 0.3) * 0.3; V[20] = 0.12; V[21] = 0;
      V[4] = V[7] = -2.75; V[5] = V[8] = 0; V[6] = -0.5; V[9] = 0.5; V[10] = V[11] = -2.15;
      V[12] = 0.04; V[14] = 0.04; V[13] = -0.75; V[15] = 1.4; V[16] = 0.06; V[17] = -0.12;
      if (o.sleep) { const br = Math.sin(t * 1.15); V[19] = 0.55; V[20] = 0.05; V[21] = 0.12; V[0] = br * 0.025; V[3] = br * 0.008; // 睡著：頭側一邊、左手枕在頭下、右手放在肚子上、右腳微彎，胸口慢慢起伏
        V[4] = -2.65; V[6] = -0.55; V[10] = -2.25; V[7] = -0.35; V[9] = 0.42; V[11] = -1.35 + br * 0.03; V[13] = -0.4; V[15] = 0.7; V[12] = 0.08; V[14] = 0.12;
        if (o.bed) { V[4] = V[7] = 0.06; V[5] = V[8] = 0; V[6] = 0.12; V[9] = -0.12; V[10] = -0.12; V[11] = -0.14 + br * 0.02; V[12] = V[13] = 0; V[14] = 0.04; V[15] = 0.06; V[16] = 0.05; V[17] = -0.05; V[0] = 0.2 + br * 0.015; V[3] = 0.1; V[20] = 0.06; if (o.bedUp > 0) { const u = o.bedUp; V[0] += 1.2 * u; V[4] = V[7] = 0.06 + 0.42 * u; V[6] = 0.12 + 0.12 * u; V[9] = -0.12 - 0.12 * u; V[10] = V[11] = -0.12 - 0.18 * u; V[20] = 0.06 - 0.16 * u; V[19] = 0.55 * (1 - u); V[21] = 0.12 * (1 - u); } } } /* bed：睡在床上蓋棉被，兩手放身體旁邊、腿伸直，上身微微彎起來枕在枕頭上（lootppl.js） */
    } else if (o.sitf) { // 坐在地上：左腿往前伸、右腳屈膝，手撐在身後，上身往後靠
      fast = true; V[3] = -0.78; V[0] = -0.24; V[1] = 0; V[2] = 0; V[18] = 0;
      V[12] = -1.5; V[14] = 0.12; V[13] = -1.95; V[15] = 2.0; V[16] = 0.14; V[17] = -0.2;
      V[4] = V[7] = 0.72; V[5] = V[8] = 0; V[6] = 0.28; V[9] = -0.28; V[10] = V[11] = -0.06; V[20] = Math.sin(t * 0.4) * 0.05; V[19] = Math.sin(t * 0.25) * 0.45;
      if (o.lieK > 0) { const k = o.lieK, L = (a, b) => a + (b - a) * k, br = o.sleep ? Math.sin(t * 1.15) : 0; // 往後躺：先用手肘撐著慢慢放下去，最後平躺
        V[0] = L(-0.24, 0.02); V[3] = L(-0.78, -0.8) + br * 0.006; V[12] = -1.5 + 1.47 * k; V[14] = L(0.12, 0.06); V[13] = -1.95 + 1.5 * k; V[15] = L(2.0, 0.6); V[17] = L(-0.2, -0.1); // 外面整個人往後轉 1.47·k，腿反過來轉，才會一直平放在地上
        const el = Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - k); V[4] = L(0.72, 0.12) - el * 0.9; V[6] = L(0.28, 0.32); V[10] = L(-0.06, -0.3) - el * 1.2; /* 左手自然放在身側 */ V[7] = L(0.72, 0.12) - el * 0.9; V[9] = L(-0.28, -0.32); V[11] = L(-0.06, -0.3) + br * 0.02; /* 右手也自然放在身側 */
        V[19] = L(V[19], 0.55); V[20] = L(V[20], 0.08); V[21] = 0.12 * k; fast = false; }
    } else if (o.dance >= 0) { // 跳舞：三種舞步
      fast = true; const T2 = Math.PI * 2;
      if (o.dance === 1) { // 機器人舞：每一拍很快動到位、停住，像機器人
        const KP = [[-1.57, -1.57, -1.57, 0, 0.4, 0.5], [-1.57, 0, 0, -1.57, -0.4, -0.5], [-0.3, -1.57, -2.4, 0, 0, 0.6], [-1.57, -1.57, 0, -1.57, 0.3, -0.6], [-2.6, -0.2, -2.6, -0.2, 0, 0], [-1.57, -1.57, -1.57, -1.57, 0, 0], [0, -2.2, -1.57, 0, 0.5, 0.8], [-1.57, 0, 0, -2.2, -0.5, -0.8]];
        const st = Math.floor(t * 3.2), e = Math.min(1, ((t * 3.2) % 1) * 5), A = KP[(st + 7) % 8], B = KP[st % 8], L2 = k => A[k] + (B[k] - A[k]) * e;
        V[4] = L2(0); V[10] = L2(1); V[7] = L2(2); V[11] = L2(3); V[1] = L2(4); V[19] = L2(5); V[6] = 0.15; V[9] = -0.15; V[5] = V[8] = 0;
        V[3] = -0.04 * (st % 2); V[14] = V[15] = 0.14 * (st % 2); V[12] = V[13] = -0.07 * (st % 2); V[0] = 0.03; V[20] = 0; V[21] = 0;
      } else if (o.dance === 2) { // 拍手扭腰：屁股左右扭、在胸前拍手
        const b = t * 2.0 * T2, tw = Math.sin(b / 2), clap = Math.pow(Math.max(0, Math.sin(b)), 3);
        V[1] = tw * 0.45; V[2] = -tw * 0.08; V[3] = -0.05 * Math.abs(Math.sin(b / 2)); V[12] = -0.15 + tw * 0.2; V[13] = -0.15 - tw * 0.2; V[14] = 0.25 - tw * 0.2; V[15] = 0.25 + tw * 0.2; V[16] = 0.1; V[17] = -0.1;
        V[4] = V[7] = -1.25; V[5] = V[8] = 0; V[6] = 0.3 - 0.62 * clap; V[9] = -0.3 + 0.62 * clap; V[10] = V[11] = -0.85; V[20] = 0.12 * clap; V[19] = -tw * 0.3; V[0] = 0.08; V[21] = tw * 0.1;
      } else { // 搖擺舞：身體左右擺、膝蓋跟著拍子彈，雙手舉高左右揮
        const b = t * 2.1 * T2, s1 = Math.sin(b / 2), s2 = Math.sin(b), bo = Math.abs(Math.sin(b / 2));
        V[2] = s1 * 0.18; V[1] = s1 * 0.25; V[3] = -0.06 * bo; V[14] = V[15] = 0.28 * bo; V[12] = V[13] = -0.13 * bo; V[16] = 0.12; V[17] = -0.12; V[0] = 0.04;
        V[4] = -2.3 + s2 * 0.35; V[7] = -2.3 - s2 * 0.35; V[5] = V[8] = 0; V[6] = 0.35 + s1 * 0.25; V[9] = -0.35 + s1 * 0.25; V[10] = V[11] = -0.5 - 0.3 * bo;
        V[20] = 0.1 * bo; V[21] = s1 * 0.15; V[19] = s1 * 0.3;
      }
    } else if (o.crouch) { // 蹲著：膝蓋彎、重心壓低、上身前傾；蹲著走時步伐小
      fast = true;
      V[12] = V[12] * 0.6 - 0.95; V[13] = V[13] * 0.6 - 0.95; V[14] = V[14] * 0.5 + 1.55; V[15] = V[15] * 0.5 + 1.55; V[3] = -0.42; V[0] += 0.38; V[18] = 0.04; V[20] -= 0.25;
      if (!o.aim && !(o.attack > 0)) { V[4] = V[4] * 0.6 - 0.35; V[7] = V[7] * 0.6 - 0.35; V[10] = Math.min(V[10], -0.9); V[11] = Math.min(V[11], -0.9); }
    }
    if (o.rum) { // 翻東西（loot.js）：低頭、兩手輪流伸進抽屜或櫃子裡撥；矮的地方蹲下去翻
      fast = true; const a = Math.sin(t * 7.2), b = Math.sin(t * 5.3 + 1.1), lo = o.rum === 2;
      if (lo) { V[12] = V[13] = -1.15; V[14] = V[15] = 1.75; V[3] = -0.46; V[0] = 0.5; V[18] = 0.05; V[16] = 0.16; V[17] = -0.16; } else { V[0] = 0.26 + 0.03 * b; V[12] = -0.1; V[13] = 0.06; V[14] = 0.16; V[15] = 0.06; }
      V[4] = -1.0 - 0.2 * a; V[7] = -1.0 + 0.2 * b; V[5] = V[8] = 0; V[6] = -0.16 + 0.12 * b; V[9] = 0.16 + 0.12 * a; V[10] = -0.5 - 0.35 * Math.max(0, -a); V[11] = -0.5 - 0.35 * Math.max(0, b); V[1] = 0.07 * a; V[19] = 0.22 * Math.sin(t * 1.7); V[20] = 0.42; V[21] = 0;
    }
    if (o.swim >= 0) { // 游泳（整個人的前傾由外面轉，swim.js）：不動時直立踩水（手在兩側划、腳像打蛋器輪流踩）；往前游是蛙式（手往前伸 → 往兩邊划開 → 收到胸前，同時收腿 → 往後蹬、滑行）
      fast = true; const k = o.swim, u = (((o.phase || 0) / (Math.PI * 2)) % 1 + 1) % 1, sm = (a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
      const tA = Math.sin(t * 2.4), tB = Math.sin(t * 2.4 + 1.6), tL = Math.sin(t * 3.1);
      const TR = [0, 0, 0, 0, -0.4 + tA * 0.25, 0, 0.95 + tB * 0.22, -0.4 - tA * 0.25, 0, -0.95 - tB * 0.22, -0.95 + tA * 0.2, -0.95 - tA * 0.2, -0.55 + tL * 0.35, -0.55 - tL * 0.35, 1.15 + tL * 0.4, 1.15 - tL * 0.4, 0.28, -0.28, 0, Math.sin(t * 0.5) * 0.3, -0.15, 0];
      const pull = sm(0, 0.32), tuck = sm(0.32, 0.5), ext = sm(0.55, 0.9), rec = sm(0.38, 0.62) * (1 - sm(0.66, 0.82)), kick = sm(0.66, 0.8) * (1 - sm(0.82, 1));
      const ax = -2.95 + 1.35 * pull + 0.4 * tuck - 1.75 * ext, az = 0.15 + 0.95 * pull - 0.85 * tuck - 0.1 * ext, fa = -0.15 - 0.6 * pull - 1.25 * tuck + 2.0 * ext;
      const BR = [0, 0, 0, 0, ax, 0, az, ax, 0, -az, fa, fa, 0.05 - 0.85 * rec, 0.05 - 0.85 * rec, 0.05 + 1.9 * rec, 0.05 + 1.9 * rec, 0.1 + 0.45 * rec + 0.15 * kick, -0.1 - 0.45 * rec - 0.15 * kick, 0, 0, -1.05 + 0.12 * pull, 0];
      for (let i = 0; i < 22; i++) V[i] = TR[i] * (1 - k) + BR[i] * k;
      if (o.crawl > 0) { // 抬頭自由式（Shift）：兩手輪流往前伸、在水裡往後划，出水時手肘彎起來從旁邊繞回前面；腳上下快速打水
        const ph = o.phase || 0, cr = o.crawl, arm = q => { const c = Math.cos(q), s = Math.sin(q); return [-1.45 - 1.45 * c, 0.12 + 0.6 * Math.max(0, -s), -0.15 - 1.0 * Math.max(0, -s)]; }, l = arm(ph), r = arm(ph + Math.PI), kk = Math.sin(ph * 3);
        const CR = [0, 0.16 * Math.sin(ph), 0.05 * Math.sin(ph), 0, l[0], 0, l[1], r[0], 0, -r[1], l[2], r[2], 0.3 * kk, -0.3 * kk, 0.25 + 0.25 * Math.max(0, kk), 0.25 + 0.25 * Math.max(0, -kk), 0.04, -0.04, 0, 0.1 * Math.sin(ph), -1.1, 0.08 * Math.sin(ph)];
        for (let i = 0; i < 22; i++) V[i] = V[i] * (1 - cr) + CR[i] * cr;
      }
      if (o.surf > 0) { // 剛跳下水：在水裡雙手往下壓、雙腳用力踢，往上浮
        const sf = Math.min(1, o.surf * 1.4), w = Math.sin(t * 7), SU = [0.1, 0, 0, 0, -0.5 + 0.55 * w, 0, 1.15 - 0.3 * w, -0.5 + 0.55 * w, 0, -1.15 + 0.3 * w, -0.55, -0.55, -0.35 + 0.45 * w, -0.35 - 0.45 * w, 0.8 - 0.3 * w, 0.8 + 0.3 * w, 0.15, -0.15, 0, 0, -0.4, 0];
        for (let i = 0; i < 22; i++) V[i] = V[i] * (1 - sf) + SU[i] * sf;
      }
    }
    if (o.ledge) { // 分段全身動作（swim.js 依時間在兩個關鍵格之間內插）：翻欄杆、空中、入水、爬上岸、爬梯子
      fast = true; const A = ledgeKey(o.ledge.a, o.ledge.ph, t), B = ledgeKey(o.ledge.b, o.ledge.ph, t), u = U.clamp(o.ledge.u || 0, 0, 1);
      for (let i = 0; i < 22; i++) V[i] = A[i] + (B[i] - A[i]) * u;
    }
    if (o.stair) { // 走階梯：上樓抬高膝蓋、一腳一階；下樓支撐腳彎膝、另一腳往下伸
      fast = true; const s = Math.sin(o.phase || 0), Lf = Math.max(0, -s), Rf = Math.max(0, s);
      if (o.stair > 0) { V[12] = -0.18 - 0.95 * Lf; V[14] = 0.2 + 1.3 * Lf; V[13] = -0.18 - 0.95 * Rf; V[15] = 0.2 + 1.3 * Rf; V[0] += 0.14; V[3] = -0.02; V[20] += 0.12; }
      else { V[12] = -0.5 * Lf + 0.08 * Rf; V[14] = 0.1 + 0.5 * Rf + 0.15 * Lf; V[13] = -0.5 * Rf + 0.08 * Lf; V[15] = 0.1 + 0.5 * Lf + 0.15 * Rf; V[0] -= 0.03; V[3] = -0.06 * Math.abs(s); V[20] += 0.22; }
    }
    if (o.hit > 0) { const q = o.hit; V[0] -= 0.4 * q; V[1] += (h.seed > 3 ? 0.5 : -0.5) * q; V[4] -= 0.7 * q; V[7] -= 0.6 * q; V[10] -= 0.9 * q; V[11] -= 0.9 * q; V[14] += 0.35 * q; V[15] += 0.35 * q; V[3] -= 0.05 * q; V[20] = -0.45 * q; V[19] += (h.seed > 3 ? 0.5 : -0.5) * q; fast = true; }
  }
  if (snap) h.pv = V.slice(); else { const pv = h.pv, kk = o.slow ? 0.07 : o.attack > 0 ? 0.9 : fast ? 0.6 : 0.22; for (let i = 0; i < 22; i++) pv[i] += (V[i] - pv[i]) * kk; }
  h.fikOn = !!fx;
  { const X = fx || FX0, kk = snap ? 1 : o.attack > 0 ? 0.9 : 0.35; if (!h.pvx) h.pvx = X.slice(); else for (let i = 0; i < 5; i++) h.pvx[i] += (X[i] - h.pvx[i]) * kk; } // 跟關節角度一起平滑
  const p = h.pv;
  h.torso.rotation.set(p[0], p[1], p[2]); h.torso.position.set(0, 0.92 + p[3], p[18]);
  h.head.rotation.set(p[20] - p[0] * 0.6, p[19] - p[1] * 0.55, p[21] - p[2] * 0.7);                                   // 頭會抵銷一部分身體的晃動，視線才穩
  h.armL.rotation.set(p[4], p[5], p[6]); h.armR.rotation.set(p[7], p[8], p[9]); h.foreL.rotation.x = p[10]; h.foreR.rotation.x = p[11];
  h.legL.rotation.set(p[12], 0, p[16]); h.legR.rotation.set(p[13], 0, p[17]); h.shinL.rotation.x = p[14]; h.shinR.rotation.x = p[15];
  h.legL.position.y = h.legR.position.y = 0.88 + p[3]; h.legL.position.z = h.legR.position.z = p[18];
  h.helmet.visible = !!o.helmet;
  const showU = !!o.umbrella && !o.dead && !o.sit && !o.hands && !o.aim && !(o.attack > 0);
  if (showU && !h.umb) { h.umb = new THREE.Mesh(umbrellaGeo(U.pick(UMB)), G.mat.vc); h.umb.castShadow = true; h.umb.position.set(-0.19, 0.317, 0.373); h.torso.add(h.umb); }
  if (h.umb) h.umb.visible = showU;
};

/* ================= 武器（掛在右前臂，座標是前臂局部：手掌在 y≈-0.3） ================= */
const WGEO = {
  bat: b => {
    b.ell(0, -0.25, 0, 0.024, 0.014, 0.024, { color: 0x5a3a1b, w: 8, h: 4 });
    b.tube([0, -0.26, 0], [0, -0.52, 0.03], 0.016, 0.02, 8, { color: 0x8a5a2b });
    b.tube([0, -0.52, 0.03], [0, -1.05, 0.09], 0.02, 0.034, 8, { color: 0xa9743a });
    for (let k = 0; k < 4; k++) b.tube([0, -0.28 - k * 0.04, 0.002 + k * 0.004], [0, -0.3 - k * 0.04, 0.004 + k * 0.004], 0.019, 0.019, 6, { color: 0x1c1c1c, round: false });
  },
  knife: b => {
    b.tube([0, -0.27, 0], [0, -0.36, 0.012], 0.016, 0.016, 6, { color: 0x2a1c12 });
    b.box(0, -0.37, 0.014, 0.05, 0.012, 0.03, { color: 0x9aa0a6 });
    b.setM(Batch.M(0, -0.6, 0.035, 0.09, 0, 0)); b.box(0, 0, 0, 0.006, 0.46, 0.07, { color: 0xcfd4d8, bottom: true }); b.box(0, 0, 0.03, 0.008, 0.46, 0.012, { color: 0xf2f4f6, bottom: true }); b.setM(null);
  },
  pistol: b => {
    b.box(0, -0.385, 0.014, 0.028, 0.19, 0.036, { color: 0x1c1c1e, bottom: true });
    b.setM(Batch.M(0, -0.305, -0.03, 0.25, 0, 0)); b.box(0, 0, 0, 0.026, 0.06, 0.09, { color: 0x121212, bottom: true }); b.setM(null);
    b.box(0, -0.35, -0.012, 0.01, 0.05, 0.035, { color: 0x1c1c1e, bottom: true });
    b.box(0, -0.47, 0.03, 0.006, 0.012, 0.012, { color: 0x0c0c0c }); b.cyl(0, -0.485, 0.014, 0.008, 0.008, 0.012, 6, { color: 0x050505 });
  },
  smg: b => {
    b.box(0, -0.43, 0.014, 0.04, 0.34, 0.065, { color: 0x1f1f22, bottom: true });
    b.tube([0, -0.6, 0.02], [0, -0.71, 0.02], 0.012, 0.012, 6, { color: 0x0e0e0e });
    b.box(0, -0.42, -0.1, 0.028, 0.05, 0.16, { color: 0x141414, bottom: true });
    b.box(0, -0.31, -0.035, 0.028, 0.05, 0.08, { color: 0x141414, bottom: true });
    b.box(0, -0.2, 0.016, 0.03, 0.14, 0.04, { color: 0x1a1a1a, bottom: true });
    b.box(0, -0.45, 0.052, 0.012, 0.16, 0.012, { color: 0x2a2a2e });
  },
  shotgun: b => {
    b.tube([0, -0.3, 0.018], [0, -1.0, 0.03], 0.016, 0.015, 8, { color: 0x222224 });
    b.tube([0, -0.55, -0.014], [0, -0.95, -0.006], 0.013, 0.013, 6, { color: 0x1a1a1c });
    b.tube([0, -0.6, -0.012], [0, -0.82, -0.008], 0.024, 0.024, 8, { color: 0x6b4a2a });
    b.box(0, -0.36, 0.01, 0.04, 0.2, 0.07, { color: 0x2a2a2c, bottom: true });
    b.tube([0, -0.26, 0], [0, -0.02, -0.03], 0.028, 0.036, 8, { color: 0x6b4a2a });
  },
};
MD.weaponGeo = id => cg('W' + id, WGEO[id]);
MD.setHeld = function (h, id) {
  if (h.heldId === (id || null)) return;
  if (h.held) { if (h.held.parent) h.held.parent.remove(h.held); h.held = null; }
  h.heldId = id || null;
  if (id && WGEO[id]) { h.held = new THREE.Mesh(MD.weaponGeo(id), G.mat.vc); h.held.castShadow = true; h.foreR.add(h.held); }
};

/* ================= 車輛 ================= */
const PAINT = [0.3, 0.55, 0], PLASTIC = [0.8, 0.02, 0], CHROME = [0.2, 1, 0], MATTE = [0.95, 0, 0];
const DARK = 0x121214, CHROMEC = 0xd8dade;
const P = (b, a) => b.pbr(a[0], a[1], a[2]);
const CARS = {
  sedan: { hw: 0.9, R: 0.33, WW: 0.21, fa: 1.38, ra: -1.32, tx: 0.79, yr: 1.42, wi: 0.2, pil: [2], cp: true,
    st: [[-2.25, 0.74, 0.34, 0.7], [-2.19, 0.84, 0.26, 0.86], [-1.95, 0.89, 0.19, 0.93], [-1.2, 0.9, 0.17, 0.95], [0, 0.9, 0.17, 0.93], [0.95, 0.9, 0.17, 0.92], [1.7, 0.89, 0.18, 0.85], [2.08, 0.86, 0.21, 0.76], [2.2, 0.82, 0.26, 0.68], [2.25, 0.74, 0.32, 0.58]],
    cz: [-1.38, -0.78, -0.06, 0.04, 0.42, 1.08], hl: [0.62, 0.665, 2.165, 0.17, 0.055, 0.09], tl: [0.68, 0.8, -2.2, 0.15, 0.06, 0.07], seams: [-1.12, -0.01, 1.0] },
  hatch: { hw: 0.88, R: 0.31, WW: 0.2, fa: 1.22, ra: -1.2, tx: 0.77, yr: 1.46, wi: 0.19, pil: [2],
    st: [[-2.0, 0.74, 0.34, 0.78], [-1.95, 0.84, 0.25, 1.0], [-1.75, 0.87, 0.19, 1.0], [-1.0, 0.88, 0.17, 0.97], [0, 0.88, 0.17, 0.94], [0.75, 0.88, 0.17, 0.93], [1.45, 0.87, 0.18, 0.87], [1.83, 0.84, 0.21, 0.77], [1.95, 0.8, 0.26, 0.69], [2.0, 0.72, 0.32, 0.59]],
    cz: [-1.93, -1.5, -0.35, -0.25, 0.22, 0.86], hl: [0.6, 0.675, 1.915, 0.17, 0.055, 0.09], tl: [0.72, 0.9, -1.965, 0.08, 0.13, 0.06], seams: [-1.02, -0.3, 0.8] },
  suv: { hw: 0.96, R: 0.38, WW: 0.24, fa: 1.42, ra: -1.38, tx: 0.84, yr: 1.68, wi: 0.16, pil: [2],
    st: [[-2.32, 0.8, 0.42, 0.9], [-2.26, 0.9, 0.34, 1.08], [-2.0, 0.95, 0.29, 1.1], [-1.2, 0.96, 0.28, 1.08], [0, 0.96, 0.28, 1.06], [0.95, 0.96, 0.28, 1.05], [1.7, 0.95, 0.29, 0.99], [2.12, 0.92, 0.32, 0.9], [2.27, 0.88, 0.37, 0.8], [2.32, 0.8, 0.43, 0.7]],
    cz: [-2.25, -1.85, -0.1, 0, 0.4, 1.12], hl: [0.68, 0.79, 2.235, 0.17, 0.065, 0.09], tl: [0.78, 0.98, -2.28, 0.08, 0.14, 0.06], seams: [-1.2, -0.05, 1.02], rails: true },
  van: { hw: 0.9, R: 0.33, WW: 0.21, fa: 1.55, ra: -1.35, tx: 0.79, yr: 1.82, wi: 0.13, pil: [2, 4],
    st: [[-2.35, 0.78, 0.38, 0.94], [-2.29, 0.86, 0.28, 1.0], [-2.0, 0.9, 0.22, 1.02], [-1.0, 0.9, 0.2, 1.0], [0.5, 0.9, 0.2, 0.98], [1.5, 0.9, 0.2, 0.96], [2.0, 0.89, 0.22, 0.9], [2.25, 0.85, 0.27, 0.8], [2.35, 0.76, 0.34, 0.66]],
    cz: [-2.31, -2.05, -0.6, -0.5, 0.35, 0.45, 1.3, 1.98], hl: [0.64, 0.73, 2.275, 0.16, 0.07, 0.08], tl: [0.79, 0.9, -2.31, 0.07, 0.16, 0.06], seams: [-0.55, 0.4, 1.28] },
  sports: { hw: 0.96, R: 0.34, WW: 0.26, fa: 1.36, ra: -1.28, tx: 0.84, yr: 1.18, wi: 0.24, pil: [2], two: true, cp: true,
    st: [[-2.2, 0.78, 0.28, 0.64], [-2.13, 0.9, 0.2, 0.78], [-1.9, 0.95, 0.15, 0.81], [-1.1, 0.96, 0.13, 0.79], [0, 0.96, 0.13, 0.77], [0.8, 0.96, 0.13, 0.75], [1.6, 0.94, 0.14, 0.7], [2.02, 0.9, 0.17, 0.62], [2.15, 0.84, 0.2, 0.54], [2.2, 0.74, 0.25, 0.45]],
    cz: [-1.7, -0.75, -0.25, -0.17, 0.15, 0.92], hl: [0.66, 0.535, 2.1, 0.17, 0.035, 0.1], tl: [0.7, 0.68, -2.14, 0.18, 0.04, 0.06], seams: [-0.2, 0.85], spoiler: true },
  truck: { hw: 0.86, R: 0.34, WW: 0.2, fa: 1.55, ra: -1.25, tx: 0.74, yr: 1.8, wi: 0.08, pil: [], two: true,
    st: [[0.5, 0.84, 0.3, 1.0], [0.62, 0.86, 0.28, 1.0], [1.9, 0.86, 0.28, 0.98], [2.2, 0.85, 0.3, 0.93], [2.3, 0.82, 0.34, 0.86]],
    cz: [0.55, 0.68, 1.72, 2.2], hl: [0.62, 0.6, 2.3, 0.14, 0.08, 0.05], tl: [0.72, 0.7, -2.36, 0.1, 0.07, 0.04], seams: [0.7, 1.75], truck: true },
};
CARS.taxi = CARS.sedan; CARS.police = CARS.sedan;
/* 車子在本地 z（往前為正）位置的頂面高度：引擎蓋／行李箱是腰線高度，中間是車頂，擋風玻璃那段斜上去；小貨車後面是貨台 */
MD.carTop = function (type, lz) {
  const C = CARS[type]; if (!C) return type === 'scooter' ? 0.78 : 1.2;
  if (C.truck && lz < C.st[0][0]) return 0.95;
  let belt = C.st[0][1]; for (let i = 0; i < C.st.length - 1; i++) { const a = C.st[i], b = C.st[i + 1]; if (lz >= a[0] && lz <= b[0]) { belt = a[1] + (b[1] - a[1]) * (lz - a[0]) / (b[0] - a[0]); break; } }
  if (lz > C.st[C.st.length - 1][0]) belt = C.st[C.st.length - 1][1];
  const cz = C.cz, r0 = cz[0], r1 = cz[1], f1 = cz[cz.length - 2], f0 = cz[cz.length - 1];
  if (lz <= r0 || lz >= f0) return belt;
  if (lz < r1) return belt + (C.yr - belt) * (lz - r0) / (r1 - r0);
  if (lz > f1) return belt + (C.yr - belt) * (f0 - lz) / (f0 - f1);
  return C.yr;
};
function stAt(st, z) {
  if (z <= st[0][0]) return { w: st[0][1], y0: st[0][2], y1: st[0][3] };
  for (let i = 0; i < st.length - 1; i++) if (z <= st[i + 1][0]) { const a = st[i], c = st[i + 1], t = (z - a[0]) / (c[0] - a[0]); return { w: U.lerp(a[1], c[1], t), y0: U.lerp(a[2], c[2], t), y1: U.lerp(a[3], c[3], t) }; }
  const l = st[st.length - 1]; return { w: l[1], y0: l[2], y1: l[3] };
}
/* 車身沿車長的取樣位置：各段面，加上輪拱弧線上的點（輪拱兩端各多一欄，做出垂直的切口） */
function colInfo(C, z) {
  const Ra = C.R + 0.06, Rb = Ra + 0.12, n = C.cz.length, zF = C.cz[n - 1], zR = C.cz[0];
  let arc = -1, fl = 0;
  for (const zc of (C.truck ? [C.fa] : [C.fa, C.ra])) { const d = Math.abs(z - zc); if (d < Ra - 1e-5) arc = Math.sqrt(Ra * Ra - d * d); if (d < Rb) fl = Math.max(fl, Math.sqrt(1 - d * d / (Rb * Rb))); }
  return { z, arc, fl, cr: z > zF ? 0.022 * Math.min(1, (z - zF) / 0.25) : z < zR ? 0.016 * Math.min(1, (zR - z) / 0.25) : 0 };
}
function bodyCols(C) {
  const st = C.st, Ra = C.R + 0.06, zs = st.map(s => s[0]);
  for (const zc of (C.truck ? [C.fa] : [C.fa, C.ra])) { for (let k = 0; k <= 12; k++) zs.push(zc - Ra * Math.cos(k / 12 * Math.PI) * 0.9999); zs.push(zc - Ra - 0.002, zc + Ra + 0.002); }
  const z0 = st[0][0], z1 = st[st.length - 1][0], out = [];
  zs.push(z1 - 0.25, z1 - 0.33); if (!C.truck) zs.push(z0 + 0.23, z0 + 0.31); // 車燈邊界
  zs.sort((a, c) => a - c);
  for (const z of zs) { if (z < z0 - 1e-6 || z > z1 + 1e-6 || (out.length && z - out[out.length - 1].z < 0.001)) continue; out.push(colInfo(C, z)); }
  return out;
}
/* 一圈斷面（左半 9 點＋右半鏡射）。輪拱處：側板下緣沿著圓弧，往內接輪拱內襯 */
function bodyRing(C, c) {
  const z = c.z, s = stAt(C.st, z), w = s.w, y0 = s.y0, y1 = s.y1, hgt = y1 - y0, ti = Math.min(0.16, hgt * 0.3), bi = Math.min(0.1, hgt * 0.25);
  const open = c.arc >= 0, Ra = C.R + 0.06, bul = C.R + (Ra + 0.045) * c.fl;
  const y3 = Math.max(y1 - ti, c.fl > 0 ? bul : 0), y2 = Math.max(y1 - 0.03, c.fl > 0 ? bul + 0.035 * c.fl : 0), y5 = open ? C.R + c.arc : y0 + bi, xi = C.tx - C.WW / 2 - 0.06;
  const h = [[0, y1 + 0.012 + c.cr], [w * 0.55, y1 + 0.008 + c.cr * 0.7], [w - 0.06, y2], [w, y3], [w + 0.006, (y3 + y5) / 2], [w, y5], open ? [xi, y5] : [w - 0.1, y0], open ? [xi, y0] : [w * 0.5, y0], [0, y0]];
  const r = h.map(p => [p[0], p[1], z]);
  for (let k = 7; k >= 0; k--) r.push([-h[k][0], h[k][1], z]);
  return r;
}
function carBody(b, C, paint, wreck, lod) {
  const cols = bodyCols(C), rows = cols.map(c => bodyRing(C, c)), st = C.st, zf = st[st.length - 1][0], zr = st[0][0], e = wreck ? 0 : 1;
  const seg = j => j < 8 ? j : 15 - j, op = i => cols[i].arc >= 0 || cols[i + 1].arc >= 0;
  /* 車燈直接畫在車身的面上：1 頭燈罩 2 前方向燈 3 尾燈 4 後方向燈 */
  const lamp = (i, k) => {
    if (C.noLamp || (k !== 2 && k !== 3)) return 0; /* noLamp：燈組另外做（跑車） */
    const za = cols[i].z, zb = cols[i + 1].z;
    if (za >= zf - 0.251) return 1;
    if (za >= zf - 0.331 && k === 3) return 2;
    if (C.truck) return 0;
    if (zb <= zr + 0.231) return 3;
    if (zb <= zr + 0.311 && k === 3) return 4;
    return 0;
  };
  const LC = wreck ? [0, 0x2a2a2a, 0x2a2a2a, 0x2a1010, 0x2a1010] : [0, 0xdfe7ee, 0xff9a2a, 0xc81414, 0xff9a2a], LP = [null, [0.08, 0.3, e * 0.45], [0.25, 0.1, e * 0.6], [0.25, 0.1, e * 0.8], [0.25, 0.1, e * 0.5]];
  b.surf(rows, { wrap: true,
    color: (i, j) => { const k = seg(j), l = lamp(i, k); return l ? LC[l] : k <= 4 ? paint : k === 5 ? (op(i) ? 0x050506 : DARK) : 0x08080a; },
    pbrFn: (i, j) => { const k = seg(j), l = lamp(i, k); return l ? LP[l] : k <= 4 ? PAINT : (k === 5 && !op(i)) ? PLASTIC : MATTE; } });
  P(b, PAINT);
  const cap = (row, s, n) => { const c = [0, (s[2] + s[3]) / 2, s[0]], col = Batch.rgb(paint); for (let j = 0; j < row.length - 1; j++) b.fan3(c, row[j], row[j + 1], n, col); };
  cap(rows[0], st[0], [0, 0, -1]); cap(rows[rows.length - 1], st[st.length - 1], [0, 0, 1]);
  if (lod) return;
  // 輪拱飾條（休旅車是黑色塑膠護板，其他車同車色）
  const Ra = C.R + 0.06, lipR = C.rails ? 0.03 : 0.013, lipC = C.rails ? 0x141416 : shade(paint, 0.82);
  P(b, C.rails ? PLASTIC : PAINT);
  for (const zc of (C.truck ? [C.fa] : [C.fa, C.ra])) for (const s of [-1, 1]) for (let k = 0; k < 12; k++) {
    const t0 = k / 12 * Math.PI, t1 = (k + 1) / 12 * Math.PI, za = zc - Ra * Math.cos(t0), zb = zc - Ra * Math.cos(t1);
    b.tube([s * (stAt(st, za).w + 0.004), C.R + Ra * Math.sin(t0), za], [s * (stAt(st, zb).w + 0.004), C.R + Ra * Math.sin(t1), zb], lipR, lipR, 4, { color: lipC, round: false });
  }
  P(b, PAINT);
}
/* 車艙。mode 'frame'：只有車頂與柱子；'glass'：只有玻璃（另外用半透明材質畫） */
function carCabin(b, C, paint, mode) {
  const zs = C.cz, n = zs.length, rows = [];
  for (let k = 0; k < n; k++) {
    const z = zs[k], s = stAt(C.st, z), wb = s.w - 0.035, yb = s.y1 - 0.004, end = k === 0 || k === n - 1;
    const top = end ? yb + 0.003 : C.yr - ((k === 1 || k === n - 2) ? 0.035 : 0), wr = end ? wb - 0.03 : wb - C.wi, dr = end ? 0 : 0.055;
    rows.push([[-wb, yb, z], [-wr, top - dr, z], [-wr * 0.6, top, z], [0, top + (end ? 0 : 0.014), z], [wr * 0.6, top, z], [wr, top - dr, z], [wb, yb, z]]);
  }
  const isGlass = (i, j) => { const side = j === 0 || j === 5; if (i === n - 2) return true; if (i === 0) return !side; if (C.pil.includes(i)) return false; return side; };
  if (mode === 'solid') { b.surf(rows, { color: (i, j) => isGlass(i, j) ? 0x1a242e : paint, pbrFn: (i, j) => isGlass(i, j) ? [0.08, 0.9, 0] : PAINT }); P(b, PAINT); } // 遠處用：玻璃直接畫成深色面
  else if (mode === 'glass') b.surf(rows, { color: (i, j) => isGlass(i, j) ? 0xffffff : null });
  else {
    P(b, PAINT); b.surf(rows, { color: (i, j) => isGlass(i, j) ? null : paint });
    const strut = (a, c, r) => b.tube(a, c, r, r, 5, { color: paint, round: false });
    for (const j of [1, 5]) {
      strut(rows[n - 1][j], rows[n - 2][j], 0.03);                               // A 柱
      for (let i = 1; i < n - 2; i++) strut(rows[i][j], rows[i + 1][j], 0.024);   // 車頂邊框
    }
    // 車頂內襯與柱子內側（從車窗看進去才不會是空的）
    P(b, MATTE); b.surf(rows.map(r => r.map(p => [p[0] * 0.984, p[1] - 0.014, p[2]])), { flip: true, color: (i, j) => isGlass(i, j) ? null : 0x33353a });
    P(b, PAINT);
  }
}
/* 車艙內部的基準尺寸：座椅、方向盤、駕駛都依這個擺 */
function cabinDims(C) {
  const n = C.cz.length, zF = C.cz[n - 1], zR = C.cz[0], sm = stAt(C.st, (zF + zR) / 2), yF = stAt(C.st, zF).y1;
  const yb = sm.y1 + 0.02, top = C.yr - 0.1, hw = C.hw, slope = (C.yr - 0.035 - yF) / (zF - C.cz[n - 2]);
  const glassY = z => yF + (zF - z) * slope;                                   // 擋風玻璃在 z 處的高度
  const sz = zF - 0.95, sx = Math.min(0.4, hw - 0.5), sh = Math.max(0.16, Math.min(0.46, top - yb - 0.16));
  const wz = zF - 0.5, wy = Math.min(yb + 0.09, glassY(wz + 0.063) - 0.18);
  return { zF, zR, sm, yF, yb, top, hw, sz, sx, sh, glassY, wc: [sx, wy, wz], hy: Math.min(yb + sh + 0.1, top - 0.05) };
}
const DRV = [[0xd94f4f, 0x141414], [0x4f7fd9, 0x2b1b10], [0xe8e8e8, 0x555555], [0x33363b, 0x141414], [0xe6b422, 0x3a2a1c]];
/* 駕駛（上半身）。kind：數字=路人，'c'=員警，'p色碼'=玩家 */
function driverBust(b, x, z, hy, wc, kind) {
  const cop = kind === 'c', pl = typeof kind === 'string' && kind[0] === 'p';
  const shirt = cop ? 0x1b2a4a : pl ? (parseInt(kind.slice(1), 10) || 0x2b2f38) : DRV[kind % 5][0], hc = (cop || pl) ? 0x141414 : DRV[kind % 5][1];
  const sk = SKIN[pl ? 2 : cop ? 1 : kind % 4];
  P(b, MATTE);
  b.ell(x, hy - 0.27, z + 0.05, 0.2, 0.2, 0.12, { color: shirt, w: 8, h: 5 });
  b.cyl(x, hy - 0.1, z + 0.07, 0.045, 0.042, 0.08, 6, { color: sk, caps: false });
  b.ell(x, hy, z + 0.08, 0.085, 0.105, 0.095, { color: sk, w: 8, h: 6 });
  b.ell(x, hy + 0.03, z + 0.068, 0.092, 0.09, 0.1, { color: hc, w: 8, h: 4, t1: H2 });
  b.ell(x, hy - 0.02, z + 0.012, 0.086, 0.07, 0.05, { color: hc, w: 6, h: 4 });
  if (cop) { b.cyl(x, hy + 0.1, z + 0.08, 0.098, 0.115, 0.05, 8, { color: 0x1b2a4a }); b.ell(x, hy + 0.06, z + 0.18, 0.07, 0.01, 0.05, { color: 0x0c0c0c, w: 6, h: 3 }); }
  for (const s of [-1, 1]) {
    b.ell(x + s * 0.09, hy + 0.012, z + 0.16, 0.022, 0.014, 0.012, { color: 0x151515, w: 5, h: 3 });
    b.tube([x + s * 0.17, hy - 0.2, z + 0.1], [wc[0] + s * 0.14, wc[1] + 0.03, wc[2] - 0.03], 0.042, 0.03, 5, { color: shirt }); b.ell(wc[0] + s * 0.14, wc[1] + 0.04, wc[2] - 0.02, 0.03, 0.03, 0.03, { color: sk, w: 5, h: 3 });
  }
}
/* 內裝：玻璃底下看得到的儀表台、方向盤、座椅與頭枕、後視鏡（以及駕駛） */
function interior(b, C, o) {
  const D = cabinDims(C), zF = D.zF, zR = D.zR, sm = D.sm, yb = D.yb, top = D.top, hw = D.hw, sz = D.sz, sx = D.sx, sh = D.sh, wc = D.wc;
  const fab = o.wreck ? 0x0e0e0e : 0x34363b, lea = o.wreck ? 0x0a0a0a : 0x1c1d20, dw = hw - 0.12;
  P(b, PLASTIC);
  { const fr = []; for (let k = 0; k <= 8; k++) { const z = U.lerp(zF - 0.02, zR + 0.02, k / 8), q = stAt(C.st, z); fr.push([[q.w - 0.07, q.y1 + 0.02, z], [-(q.w - 0.07), q.y1 + 0.02, z]]); } b.surf(fr, { color: 0x151517 }); } // 車艙底：順著腰線
  // 儀表台：順著擋風玻璃往後升高的斜面
  const dy = z => Math.min(yb + 0.11, D.glassY(z) - 0.045);
  b.surf([zF - 0.03, zF - 0.16, zF - 0.3, zF - 0.42].map(z => [[dw, dy(z), z], [-dw, dy(z), z]]).concat([[[dw, yb - 0.06, zF - 0.44], [-dw, yb - 0.06, zF - 0.44]]]), { color: lea });
  b.box(sx, dy(zF - 0.36) + 0.02, zF - 0.4, 0.34, 0.045, 0.13, { color: 0x101012 });                          // 儀表罩
  if (!o.wreck) { b.pbr(0.4, 0, 0.5); b.box(sx, dy(zF - 0.36) + 0.012, zF - 0.468, 0.26, 0.03, 0.006, { color: 0x7fd6ff }); b.box(0, dy(zF - 0.42) - 0.02, zF - 0.447, 0.2, 0.09, 0.006, { color: 0x3a6ea8 }); P(b, PLASTIC); } // 儀表與中控螢幕的光
  const R = 0.15;
  for (let k = 0; k < 8; k++) { const a0 = k / 8 * TAU, a1 = (k + 1) / 8 * TAU; b.tube([wc[0] + Math.cos(a0) * R, wc[1] + Math.sin(a0) * R * 0.9, wc[2] + Math.sin(a0) * R * 0.42], [wc[0] + Math.cos(a1) * R, wc[1] + Math.sin(a1) * R * 0.9, wc[2] + Math.sin(a1) * R * 0.42], 0.014, 0.014, 4, { color: 0x0c0c0d, round: false }); }
  for (const a of [0.52, 2.62, -H2]) b.tube(wc, [wc[0] + Math.cos(a) * R, wc[1] + Math.sin(a) * R * 0.9, wc[2] + Math.sin(a) * R * 0.42], 0.012, 0.01, 3, { color: 0x151517, round: false }); // 輪輻
  b.tube(wc, [sx, yb + 0.02, zF - 0.34], 0.022, 0.03, 5, { color: 0x151517, round: false });
  const seat = x => {
    b.box(x, yb + sh / 2, sz - 0.04, 0.46, sh, 0.13, { color: fab }); b.box(x, yb + sh / 2, sz + 0.03, 0.3, sh * 0.9, 0.012, { color: shade(fab, 0.8) });
    b.ell(x, yb + sh + 0.075, sz - 0.05, 0.11, 0.08, 0.055, { color: fab, w: 6, h: 4 });
    for (const s of [-1, 1]) b.tube([x + s * 0.06, yb + sh - 0.01, sz - 0.05], [x + s * 0.06, yb + sh + 0.04, sz - 0.05], 0.008, 0.008, 3, { color: 0x9a9da2, round: false });
  };
  seat(sx); seat(-sx);
  if (!C.two) for (let zb = sz - 0.9; zb > zR + 0.3; zb -= 0.9) { b.box(0, yb + sh * 0.42, zb - 0.04, (hw - 0.2) * 2, sh * 0.84, 0.14, { color: fab }); for (const s of [-1, 1]) b.ell(s * 0.36, yb + sh * 0.84 + 0.06, zb - 0.05, 0.1, 0.07, 0.05, { color: fab, w: 6, h: 4 }); }
  b.box(0, Math.min(top + 0.015, D.glassY(zF - 0.62) - 0.045), zF - 0.62, 0.2, 0.05, 0.02, { color: 0x101012 }); // 車內後視鏡
}
function plate(b, z, y, sgn) { // 車牌：白底、深色字、鍍鉻框
  P(b, CHROME); b.box(0, y, z - sgn * 0.003, 0.39, 0.14, 0.01, { color: 0x9a9da2 });
  P(b, PLASTIC); b.box(0, y, z, 0.36, 0.115, 0.012, { color: 0xf2f2f2 });
  for (let k = 0; k < 6; k++) b.box(-0.125 + k * 0.05 + (k > 2 ? 0.02 : 0), y, z + sgn * 0.008, 0.03, 0.06, 0.004, { color: 0x161616 });
}
function carDetails(b, C, type, paint, wreck) {
  const st = C.st, zf = st[st.length - 1][0], zr = st[0][0], hw = C.hw, lampE = wreck ? 0 : 1, sf = st[st.length - 1], sr = st[0];
  const gy = (sf[2] + sf[3]) / 2, fh = sf[3] - sf[2], lw = Math.min(0.3, sf[1] * 0.38), lh = Math.min(0.13, fh * 0.46), lx = sf[1] - 0.035 - lw / 2, ly = sf[3] - 0.022 - lh / 2;
  const off = wreck ? 0x2a2a2a : null;
  for (const s of [-1, 1]) { // 頭燈：車頭正面的燈組（魚眼、日行燈），燈罩再包到側面
    b.pbr(0.3, 0.6, 0); b.box(s * lx, ly, zf + 0.003, lw + 0.02, lh + 0.02, 0.008, { color: 0x15171b });
    b.pbr(0.08, 0.3, lampE * 0.45); b.box(s * lx, ly, zf + 0.007, lw, lh, 0.01, { color: off || 0xdfe7ee });
    for (const q of [-0.24, 0.2]) {
      b.pbr(0.3, 0.8, 0); b.disc(s * (lx + q * lw), ly, zf + 0.0135, lh * 0.4, 12, { axis: 'z', sign: 1, color: 0x2c3036 });
      b.pbr(0.1, 0.1, lampE * 2); b.disc(s * (lx + q * lw), ly, zf + 0.015, lh * 0.27, 12, { axis: 'z', sign: 1, color: off || 0xffffff });
    }
    b.pbr(0.2, 0.1, lampE * 1.3); b.box(s * lx, ly - lh / 2 - 0.016, zf + 0.007, lw, 0.012, 0.01, { color: off || 0xf4f8ff });                  // 日行燈
    b.pbr(0.2, 0.1, lampE * 0.4); b.ell(s * sf[1] * 0.78, sf[2] + 0.015, zf - 0.02, 0.055, 0.035, 0.03, { color: off || 0xfff4d6, w: 6, h: 4 }); // 霧燈
  }
  if (!C.truck) { // 尾燈
    const rh = sr[3] - sr[2], tw = Math.min(0.3, sr[1] * 0.4), th = Math.min(0.13, rh * 0.4), tx2 = sr[1] - 0.035 - tw / 2, ty = sr[3] - 0.03 - th / 2, red = wreck ? 0x2a1010 : 0xc81414;
    for (const s of [-1, 1]) {
      b.pbr(0.25, 0.1, lampE * 0.8); b.box(s * tx2, ty, zr - 0.006, tw, th, 0.012, { color: red });
      b.pbr(0.2, 0.1, lampE * 1.6); b.box(s * (tx2 + tw * 0.14), ty, zr - 0.012, tw * 0.56, th * 0.42, 0.006, { color: wreck ? 0x2a1010 : 0xff3a2a });
      b.pbr(0.2, 0.1, 0); b.box(s * (tx2 - tw * 0.36), ty, zr - 0.012, tw * 0.2, th * 0.5, 0.006, { color: wreck ? 0x2a2a2a : 0xf2f2f2 });      // 倒車燈
    }
    if (C.spoiler) { b.pbr(0.2, 0.1, lampE * 1.2); b.box(0, ty, zr - 0.008, (tx2 - tw / 2) * 2, 0.02, 0.008, { color: red }); }                 // 跑車的貫穿式尾燈
  }
  // 水箱罩、鍍鉻飾條、廠徽、保桿、車牌
  const gw = Math.max(0.3, (lx - lw / 2 - 0.04) * 2);
  P(b, PLASTIC); b.box(0, gy + 0.01, zf + 0.004, gw, fh * 0.55, 0.02, { color: 0x0a0a0b });
  for (let k = -3; k <= 3; k++) b.box(k * gw * 0.14, gy + 0.01, zf + 0.012, 0.01, fh * 0.5, 0.008, { color: 0x3a3a3e });
  for (let k = -1; k <= 1; k++) b.box(0, gy + 0.01 + k * fh * 0.16, zf + 0.013, gw * 0.96, 0.008, 0.008, { color: 0x3a3a3e });
  P(b, CHROME); b.box(0, sf[3] - 0.015, zf + 0.008, gw + 0.03, 0.018, 0.02, { color: CHROMEC });
  b.ell(0, sf[3] + 0.02, zf - 0.03, 0.05, 0.03, 0.02, { color: CHROMEC, w: 6, h: 4 });
  plate(b, zf + 0.022, sf[2] + 0.03, 1);
  if (!C.truck) { plate(b, zr - 0.012, (sr[2] + sr[3]) / 2 + 0.02, -1); P(b, CHROME); b.ell(0, sr[3] - 0.04, zr + 0.01, 0.045, 0.028, 0.015, { color: CHROMEC, w: 6, h: 4 }); }
  P(b, PLASTIC);
  b.box(0, sf[2] - 0.02, zf - 0.1, sf[1] * 2.3, 0.07, 0.2, { color: DARK, bottom: true });
  if (!C.truck) { b.box(0, sr[2] - 0.02, zr + 0.1, sr[1] * 2.3, 0.07, 0.2, { color: DARK, bottom: true }); P(b, CHROME); b.tube([-0.45, sr[2] - 0.03, zr + 0.14], [-0.45, sr[2] - 0.03, zr - 0.03], 0.034, 0.036, 8, { color: 0x9a9da2, round: false }); }
  // 後照鏡、門縫、門把、腰線、雨刷、引擎蓋線、油箱蓋
  const az = C.cz[C.cz.length - 1] - 0.08, as = stAt(st, az), hz = (az + 0.2 + zf - 0.3) / 2;
  for (const s of [-1, 1]) {
    P(b, PAINT); b.ell(s * (as.w + 0.11), as.y1 + 0.068, az - 0.014, 0.085, 0.05, 0.07, { color: paint, w: 8, h: 5, p0: 0, p1: Math.PI }); P(b, PLASTIC); b.box(s * (as.w + 0.03), as.y1 + 0.04, az + 0.005, 0.09, 0.022, 0.04, { color: DARK });
    b.pbr(0.04, 1, 0); b.ell(s * (as.w + 0.11), as.y1 + 0.068, az - 0.014, 0.076, 0.043, 0.004, { color: 0xa9b8c6, w: 8, h: 4 });
    P(b, MATTE);
    for (const z of C.seams) { const q = stAt(st, z); b.box(s * (q.w + 0.005), (q.y0 + q.y1) / 2 + 0.03, z, 0.006, (q.y1 - q.y0) * 0.78, 0.014, { color: 0x050506 }); }
    { const a = stAt(st, az + 0.2), c = stAt(st, zf - 0.3); b.tube([s * (a.w - 0.2), a.y1 + 0.012, az + 0.2], [s * (c.w - 0.22), c.y1 + 0.014, zf - 0.3], 0.004, 0.004, 3, { color: 0x050506, round: false }); }
    P(b, CHROME);
    for (let k = 0; k < C.seams.length - 1; k++) { const z = (C.seams[k] + C.seams[k + 1]) / 2 - 0.25, q = stAt(st, z); b.box(s * (q.w + 0.006), q.y1 - 0.2, z, 0.012, 0.024, 0.13, { color: CHROMEC }); }
    const z0 = C.cz[0] + 0.1, z1 = C.cz[C.cz.length - 1] - 0.05, qm = stAt(st, (z0 + z1) / 2);
    P(b, PLASTIC); b.box(s * (qm.w - 0.028), qm.y1 + 0.004, (z0 + z1) / 2, 0.014, 0.022, z1 - z0, { color: 0x0c0c0d });
    b.setM(Batch.M(s * 0.3, as.y1 + 0.02, az + 0.12, 0, 0.12 * s, 0)); b.box(0, 0, 0, 0.42, 0.012, 0.022, { color: 0x0a0a0a }); b.setM(null);
  }
  if (!C.truck) { const q = stAt(st, C.ra + 0.5); P(b, PAINT); b.disc(-(q.w + 0.008), q.y1 - 0.24, C.ra + 0.52, 0.07, 10, { axis: 'x', sign: -1, color: shade(paint, 0.86) }); b.pbr(0.25, 0.1, lampE * 0.6); b.box(0, C.yr - 0.085, C.cz[1] + 0.02, 0.26, 0.022, 0.02, { color: wreck ? 0x2a1010 : 0xd81818 }); }
  const roof = C.yr;
  if (type === 'taxi') { b.pbr(0.4, 0, wreck ? 0 : 0.9); b.box(0, roof + 0.085, -0.2, 0.46, 0.13, 0.17, { color: wreck ? 0x2a2a2a : 0xfff1a8 }); P(b, PLASTIC); b.box(0, roof + 0.02, -0.2, 0.5, 0.03, 0.2, { color: DARK }); b.box(0, roof + 0.085, -0.112, 0.3, 0.06, 0.004, { color: 0xc0392b }); }
  if (type === 'police') {
    P(b, PAINT); for (const s of [-1, 1]) { b.box(s * (hw + 0.008), 0.56, 0.03, 0.006, 0.17, 1.78, { color: 0x1b3fae }); b.box(s * (hw + 0.009), 0.69, 0.03, 0.006, 0.03, 1.78, { color: 0xc62828 }); b.box(s * (hw + 0.009), 0.5, 0.03, 0.006, 0.02, 1.78, { color: 0xf4f4f4 }); }
    P(b, PLASTIC); b.box(0, roof + 0.03, -0.2, 1.2, 0.045, 0.3, { color: 0x18181a });
    b.pbr(0.3, 0, 0); b.box(0, roof + 0.085, -0.2, 0.22, 0.07, 0.24, { color: 0xe8e8e8 });
    P(b, PLASTIC); for (const s of [-1, 1]) b.tube([s * 0.5, 0.36, zf + 0.06], [s * 0.5, 0.72, zf + 0.1], 0.03, 0.03, 6, { color: 0x151515 });
    b.tube([-0.5, 0.6, zf + 0.09], [0.5, 0.6, zf + 0.09], 0.03, 0.03, 6, { color: 0x151515 });
    b.tube([0.55, roof, -1.1], [0.55, roof + 0.5, -1.2], 0.006, 0.004, 3, { color: 0x151515, round: false });
  }
  if (C.rails) { P(b, CHROME); for (const s of [-1, 1]) b.tube([s * (hw - C.wi - 0.1), roof + 0.04, C.cz[1] + 0.15], [s * (hw - C.wi - 0.1), roof + 0.04, C.cz[C.cz.length - 2] - 0.15], 0.022, 0.022, 6, { color: 0x2a2a2e }); }
  if (C.spoiler) { P(b, PAINT); b.box(0, 0.93, zr + 0.2, hw * 1.7, 0.03, 0.26, { color: paint, bottom: true }); for (const s of [-1, 1]) b.box(s * 0.6, 0.86, zr + 0.22, 0.04, 0.13, 0.12, { color: DARK }); P(b, MATTE); for (const s of [-1, 1]) b.box(s * (hw + 0.008), 0.42, -0.6, 0.006, 0.16, 0.44, { color: 0x060607 }); }
  if (C.truck) truckBed(b, paint, wreck, lampE);
}
function truckBed(b, paint, wreck, lampE) {
  P(b, PLASTIC); b.box(0, 0.5, -0.9, 1.0, 0.16, 3.0, { color: 0x1a1a1c, bottom: true });
  for (const s of [-1, 1]) b.box(s * 0.74, 0.725, -1.25, 0.26, 0.03, 0.86, { color: 0x101012, bottom: true }); // 後輪擋泥板
  P(b, PAINT);
  b.box(0, 0.78, -0.92, 1.74, 0.07, 2.86, { color: paint, bottom: true });
  for (const s of [-1, 1]) { b.box(s * 0.85, 0.99, -0.92, 0.045, 0.36, 2.86, { color: paint }); for (let z = -2.1; z <= 0.3; z += 0.6) b.box(s * 0.878, 0.99, z, 0.02, 0.36, 0.06, { color: shade(paint, 0.7) }); }
  b.box(0, 0.99, -2.33, 1.74, 0.36, 0.045, { color: paint }); b.box(0, 1.12, 0.5, 1.74, 0.62, 0.05, { color: paint });
  P(b, CHROME); for (const s of [-1, 1]) b.tube([s * 0.8, 1.2, 0.48], [s * 0.8, 1.78, 0.48], 0.022, 0.022, 6, { color: 0x3a3a3e }); b.tube([-0.8, 1.78, 0.48], [0.8, 1.78, 0.48], 0.022, 0.022, 6, { color: 0x3a3a3e });
  for (const s of [-1, 1]) { b.pbr(0.25, 0.1, lampE * 0.8); b.box(s * 0.72, 0.68, -2.36, 0.2, 0.09, 0.03, { color: wreck ? 0x2a1010 : 0xd81818 }); }
  plate(b, -2.37, 0.56, -1);
  P(b, PLASTIC); for (const s of [-1, 1]) b.box(s * 0.74, 0.36, -1.72, 0.22, 0.34, 0.02, { color: 0x101010 });
  b.cyl(0.55, 0.42, -0.2, 0.2, 0.2, 0.5, 8, { color: 0x2a2a2e });
}
function truckCargo(b, kind) { // 小發財車斗上的貨
  P(b, PLASTIC);
  if (kind === 1) { for (let i = 0; i < 6; i++) { const x = -0.5 + (i % 3) * 0.5, y = 0.98 + Math.floor(i / 3) * 0.32, z = -1.2 - (i % 2) * 0.55, c = U.pick([0xb5651d, 0x2e7d32, 0x1565c0, 0xc62828]); b.box(x, y, z, 0.46, 0.3, 0.5, { color: c }); b.box(x, y + 0.1, z, 0.47, 0.03, 0.51, { color: shade(c, 0.7) }); } }
  else if (kind === 2) { b.pbr(0.4, 0.6, 0); for (let i = 0; i < 6; i++) { const x = -0.5 + (i % 3) * 0.5, z = -0.4 - Math.floor(i / 3) * 0.5; b.cyl(x, 1.3, z, 0.17, 0.17, 0.95, 10, { color: 0x8a9aa8 }); b.ell(x, 1.8, z, 0.1, 0.06, 0.1, { color: 0x6a7a88, w: 8, h: 4 }); b.cyl(x, 1.88, z, 0.03, 0.03, 0.08, 6, { color: 0xc9a227 }); } }
  else if (kind === 3) { b.ell(0, 1.05, -1.0, 0.78, 0.5, 1.25, { color: 0x2a6fdb, w: 10, h: 6, t1: H2 }); for (let z = -2.0; z <= 0; z += 0.5) b.box(0, 1.34, z, 1.2, 0.02, 0.1, { color: 0xf2f2f2 }); }
}
function scooter(b, paint, o) {
  const wreck = o.wreck, lampE = wreck ? 0 : 1, dark = 0x151517;
  P(b, CHROME);
  for (const s of [-1, 1]) b.tube([s * 0.07, 0.24, 0.62], [s * 0.055, 0.64, 0.52], 0.018, 0.02, 6, { color: 0x8a8d92 });
  b.tube([0, 0.62, 0.52], [0, 1.02, 0.4], 0.03, 0.03, 6, { color: 0x2a2a2e });
  P(b, PAINT);
  b.ell(0, 0.27, 0.62, 0.078, 0.29, 0.31, { color: paint, w: 8, h: 6, t1: Math.PI * 0.46 });
  b.ell(0, 0.68, 0.44, 0.2, 0.36, 0.085, { color: paint, w: 8, h: 6 });
  b.ell(0, 0.87, 0.52, 0.13, 0.12, 0.1, { color: paint, w: 8, h: 5 });
  b.ell(0, 1.06, 0.38, 0.17, 0.045, 0.075, { color: paint, w: 10, h: 5 });
  b.ell(0, 0.6, -0.35, 0.19, 0.2, 0.42, { color: paint, w: 8, h: 6 });
  b.ell(0, 0.66, -0.78, 0.125, 0.09, 0.13, { color: paint, w: 8, h: 5 });
  for (const s of [-1, 1]) { b.box(s * 0.16, 0.335, 0.1, 0.03, 0.09, 0.52, { color: paint, bottom: true }); b.box(s * 0.192, 0.6, -0.36, 0.006, 0.04, 0.5, { color: shade(paint, 0.7) }); }
  b.pbr(0.3, 0.7, 0); b.ell(0, 0.9, 0.598, 0.08, 0.06, 0.03, { color: 0x1c1e22, w: 8, h: 5 });
  b.pbr(0.15, 0.1, lampE * 1.3); b.ell(0, 0.9, 0.608, 0.065, 0.046, 0.03, { color: wreck ? 0x2a2a2a : 0xfff4d6, w: 8, h: 5 });
  b.pbr(0.25, 0.1, lampE * 0.9); b.ell(0, 0.665, -0.9, 0.07, 0.035, 0.022, { color: wreck ? 0x2a1010 : 0xd81818, w: 8, h: 4 });
  b.pbr(0.3, 0.1, lampE * 0.4); for (const s of [-1, 1]) { b.ell(s * 0.14, 0.82, 0.5, 0.03, 0.022, 0.03, { color: 0xff9a2a, w: 6, h: 4 }); b.ell(s * 0.11, 0.64, -0.86, 0.025, 0.02, 0.02, { color: 0xff9a2a, w: 6, h: 4 }); }
  P(b, PLASTIC);
  if (o.lod) { b.ell(0, 0.84, -0.36, 0.15, 0.055, 0.42, { color: 0x101012, w: 6, h: 4 }); b.box(0, 0.345, 0.1, 0.3, 0.045, 0.5, { color: 0x2a2a2c }); if (o.box !== undefined && o.box !== null) b.box(0, 1.12, -0.72, 0.4, 0.4, 0.4, { color: o.box }); return; } // 遠處的簡化版
  b.box(0, 0.345, 0.1, 0.3, 0.045, 0.5, { color: 0x2a2a2c, bottom: true });
  for (let k = -2; k <= 2; k++) b.box(0, 0.37, 0.1 + k * 0.09, 0.26, 0.006, 0.03, { color: 0x151517 });       // 踏板止滑條
  b.box(0, 1.085, 0.4, 0.14, 0.02, 0.06, { color: 0x0c0c0c }); b.pbr(0.3, 0, lampE * 0.3); b.box(0, 1.097, 0.4, 0.09, 0.004, 0.04, { color: 0x9fe8ff }); P(b, PLASTIC);
  b.ell(0, 0.835, -0.27, 0.15, 0.055, 0.36, { color: 0x101012, w: 8, h: 5 });
  b.ell(0, 0.865, -0.52, 0.14, 0.05, 0.17, { color: 0x101012, w: 8, h: 5 });
  for (const s of [-1, 1]) {
    b.tube([s * 0.17, 1.06, 0.36], [s * 0.31, 1.05, 0.33], 0.017, 0.017, 6, { color: 0x0c0c0c });
    b.tube([s * 0.19, 1.065, 0.39], [s * 0.3, 1.04, 0.4], 0.005, 0.005, 3, { color: 0x9a9da2, round: false });   // 煞車拉桿
    b.tube([s * 0.2, 1.07, 0.38], [s * 0.27, 1.27, 0.36], 0.006, 0.006, 4, { color: dark, round: false });
    b.ell(s * 0.28, 1.3, 0.36, 0.045, 0.03, 0.012, { color: dark, w: 8, h: 4 });
  }
  b.box(0, 0.46, -0.9, 0.16, 0.2, 0.02, { color: 0x151515 });
  b.box(0, 0.5, -0.915, 0.15, 0.09, 0.008, { color: 0xf2f2f2 });
  for (let k = 0; k < 5; k++) b.box(-0.05 + k * 0.025, 0.5, -0.92, 0.016, 0.04, 0.004, { color: 0x161616 });
  b.tube([0.02, 0.25, -0.1], [-0.12, 0.05, -0.02], 0.01, 0.01, 4, { color: dark, round: false });
  b.box(0, 0.62, 0.36, 0.02, 0.03, 0.03, { color: 0x151515 });                                                  // 掛鉤
  P(b, CHROME);
  b.tube([0.14, 0.82, -0.56], [0.1, 0.84, -0.84], 0.011, 0.011, 5, { color: 0x9a9da2 }); b.tube([-0.14, 0.82, -0.56], [-0.1, 0.84, -0.84], 0.011, 0.011, 5, { color: 0x9a9da2 });
  b.tube([0.1, 0.84, -0.84], [-0.1, 0.84, -0.84], 0.011, 0.011, 5, { color: 0x9a9da2 });
  b.pbr(0.35, 0.8, 0);
  b.tube([-0.13, 0.28, -0.22], [-0.16, 0.33, -0.86], 0.046, 0.052, 8, { color: 0x4a4d52 });
  b.tube([-0.185, 0.33, -0.4], [-0.2, 0.36, -0.8], 0.012, 0.012, 4, { color: 0x1a1a1c, round: false });         // 排氣管防燙蓋
  b.ell(0.1, 0.3, -0.5, 0.07, 0.11, 0.26, { color: 0x3a3d42, w: 8, h: 6 });
  for (let k = 0; k < 4; k++) b.box(0.165, 0.3, -0.62 + k * 0.07, 0.01, 0.14, 0.02, { color: 0x2a2d32 });       // 引擎散熱片
  b.tube([0.12, 0.3, -0.63], [0.14, 0.6, -0.6], 0.02, 0.02, 6, { color: 0xc0392b });
  if (o.box !== undefined && o.box !== null) { P(b, PLASTIC); b.box(0, 1.12, -0.72, 0.4, 0.4, 0.4, { color: o.box, bottom: true }); b.box(0, 1.33, -0.72, 0.41, 0.02, 0.41, { color: shade(o.box, 0.75) }); b.box(0, 0.9, -0.72, 0.3, 0.04, 0.3, { color: 0x1a1a1a }); b.box(0, 1.14, -0.518, 0.2, 0.12, 0.004, { color: 0xffffff }); }
}
MD._scooter = scooter; // 給室內（lootfur.js）用同一台的形狀
const VINFO = {};
for (const k in CARS) { const C = CARS[k], w = [[C.tx, C.R, C.fa, C.R, C.WW, true], [-C.tx, C.R, C.fa, C.R, C.WW, true], [C.tx, C.R, C.ra, C.R, C.WW, false], [-C.tx, C.R, C.ra, C.R, C.WW, false]]; VINFO[k] = { wheels: w, roof: C.yr, glass: true }; }
VINFO.scooter = { wheels: [[0, 0.24, 0.62, 0.24, 0.12, true], [0, 0.24, -0.63, 0.24, 0.14, false]], roof: 1.1, glass: false };
MD.vehInfo = t => VINFO[t];
MD.SEAT = { y: 0.03, z: -0.2 };
/* 駕駛的上半身（獨立的小模型，掛在車上；依車種對好座椅位置） */
MD.DRV = DRV; MD.SKIN = SKIN;
MD.driverGeo = (type, kind) => cg('D' + type + '|' + kind, b => { const D = cabinDims(CARS[type]); driverBust(b, D.sx, D.sz, D.hy, D.wc, kind); });
/* 車身（不含玻璃與駕駛）。o: {wreck, cargo, box} */
MD.vehGeo = function (type, color, o) {
  o = o || {};
  const key = 'V' + [type, color, o.wreck ? 1 : 0, o.cargo || 0, o.box === undefined ? 'n' : o.box, o.lod ? 1 : 0].join('|');
  return cg(key, b => {
    if (type === 'scooter') { scooter(b, color, o); return; }
    if (o.lod) { // 遠處：只有車殼、深色車窗、（貨車的）車斗
      const C = CARS[type]; carBody(b, C, color, o.wreck, true); carCabin(b, C, color, 'solid'); if (C.truck) truckBed(b, color, o.wreck, o.wreck ? 0 : 1);
      if (type === 'taxi') { b.pbr(0.4, 0, 0.9); b.box(0, C.yr + 0.085, -0.2, 0.46, 0.13, 0.17, { color: 0xfff1a8 }); } else if (type === 'police') { P(b, PLASTIC); b.box(0, C.yr + 0.05, -0.2, 1.2, 0.09, 0.3, { color: 0x18181a }); }
      return;
    }
    const C = CARS[type]; carBody(b, C, color, o.wreck); carCabin(b, C, color, 'frame'); interior(b, C, o); carDetails(b, C, type, color, o.wreck);
    if (C.truck && o.cargo) truckCargo(b, o.cargo);
  });
};
MD.glassGeo = type => cg('G' + type, b => carCabin(b, CARS[type], 0xffffff, 'glass'));
MD._car = { CARS, stAt, carBody, carCabin, cabinDims, interior, driverBust, plate, shade, PAINT, PLASTIC, CHROME, MATTE }; // 給 sportscars.js 用同一套車身做跑車

/* 輪胎：所有車共用一個 InstancedMesh，每格更新位置、滾動與轉向 */
function wheelGeo(hi) {
  const b = new Batch(), S = 0x26262a, rim = 0xc9ccd1, sg = hi ? 20 : 10;
  b.setM(Batch.M(0, 0, 0, 0, 0, -Math.PI / 2)); // 把 Y 軸轉成輪軸方向，+Y 面朝車外
  P(b, MATTE);
  b.cyl(0, 0, 0, 1, 1, 0.72, sg, { caps: false, color: 0x131315 });
  if (hi) for (const y of [-0.2, 0, 0.2]) b.cyl(0, y, 0, 1.006, 1.006, 0.035, sg, { caps: false, color: 0x070708 });       // 胎紋溝
  b.cyl(0, 0.43, 0, 1, 0.86, 0.14, sg, { caps: false, color: 0x131315 }); b.cyl(0, -0.43, 0, 0.86, 1, 0.14, sg, { caps: false, color: 0x131315 });
  b.cyl(0, 0.505, 0, 0.86, 0.62, 0.012, sg, { caps: false, color: 0x17171a });
  b.disc(0, -0.5, 0, 0.86, 8, { axis: 'y', sign: -1, color: 0x0c0c0d });
  P(b, MATTE); b.disc(0, 0.355, 0, 0.62, sg, { axis: 'y', sign: 1, color: S });
  if (hi) { b.pbr(0.4, 0.9, 0); b.disc(0, 0.365, 0, 0.55, 16, { axis: 'y', sign: 1, color: 0x8a8d92 }); b.disc(0, 0.37, 0, 0.2, 10, { axis: 'y', sign: 1, color: 0x3a3d42 }); } // 煞車碟盤
  P(b, CHROME);
  b.cyl(0, 0.475, 0, 0.64, 0.6, 0.07, sg, { caps: false, color: rim });
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * TAU; b.box(Math.cos(a) * 0.32, 0.46, Math.sin(a) * 0.32, 0.56, 0.07, 0.13, { ry: -a, color: rim });                      // 輪輻
    if (hi) b.cyl(Math.cos(a + 0.63) * 0.11, 0.515, Math.sin(a + 0.63) * 0.11, 0.03, 0.03, 0.03, 5, { color: 0x6a6d72 });                      // 螺絲
  }
  b.cyl(0, 0.495, 0, 0.17, 0.14, 0.07, hi ? 10 : 6, { color: 0xa9acb2 });
  b.setM(null);
  return b.geo();
}
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), CW = new THREE.Color(1, 1, 1), CD = new THREE.Color(0.12, 0.12, 0.12);
const NW = 720, NH = 200, NB = 120, NF = 320;
MD.initWheels = function (scene) {
  const mk = (hi, n) => { const w = new THREE.InstancedMesh(wheelGeo(hi), G.mat.pbr, n); w.frustumCulled = false; w.count = 0; w.castShadow = false; for (let i = 0; i < n; i++) w.setColorAt(i, CW); scene.add(w); return w; };
  MD.wheelMesh = mk(false, NW); MD.wheelHi = mk(true, NH);
  // 車頭燈打在地上的光束（夜間）
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.05, 'rgba(255,255,255,0.28)'); g.addColorStop(0.13, 'rgba(255,255,255,0.9)'); g.addColorStop(0.38, 'rgba(255,255,255,0.38)'); /* 靠車頭那一邊慢慢亮起來，不會有一條直直的切邊 */ g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  x.globalCompositeOperation = 'destination-in'; g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
  const bb = new Batch(); bb.plane(-2.7, 0.4, 2.7, 11, 0, 0xffffff);
  const bm = new THREE.InstancedMesh(bb.geo(), new THREE.MeshBasicMaterial({ map: tex, color: 0xfff0c8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }), NB);
  bm.frustumCulled = false; bm.count = 0; bm.renderOrder = 1; bm.visible = false; scene.add(bm); MD.beamMesh = bm;
};
/* 遠處的路人：不做動作，全部合成三個 InstancedMesh（上衣、褲子、頭），各用一次繪製 */
MD.initFar = function (scene) {
  const mk = build => { const b = new Batch(); build(b); const im = new THREE.InstancedMesh(b.geo(), G.mat.vc, NF); im.frustumCulled = false; im.count = 0; im.castShadow = false; scene.add(im); return im; };
  MD.far = [
    mk(b => { b.ell(0, 1.2, 0, 0.19, 0.3, 0.12, { color: 0xffffff, w: 6, h: 4 }); for (const s of [-1, 1]) b.tube([s * 0.21, 1.4, 0], [s * 0.24, 0.85, 0.02], 0.05, 0.04, 4, { color: 0xffffff, round: false }); }),
    mk(b => { for (const s of [-1, 1]) { b.tube([s * 0.09, 0.95, 0], [s * 0.09, 0.08, 0], 0.085, 0.055, 4, { color: 0xffffff, round: false }); b.box(s * 0.09, 0.04, 0.04, 0.1, 0.08, 0.26, { color: 0x555555 }); } }),
    mk(b => { b.ell(0, 1.64, 0, 0.08, 0.11, 0.09, { color: 0xe0b088, w: 6, h: 4 }); b.ell(0, 1.68, -0.012, 0.09, 0.1, 0.1, { color: 0x1a1512, w: 6, h: 3, t1: Math.PI * 0.55 }); }),
  ];
  MD.farN = 0;
};
const FC = new Map(), fcol = hex => { let c = FC.get(hex); if (!c) { c = new THREE.Color(hex); FC.set(hex, c); } return c; };
MD.farAdd = function (x, y, z, yaw, L) {
  const i = MD.farN; if (i >= NF) return false;
  M1.makeRotationY(yaw); const s = L.scale || 1; M2.makeScale((L.build || 1) * s, s, (L.build || 1) * s); M1.multiply(M2); M1.setPosition(x, y, z);
  const F = MD.far; F[0].setMatrixAt(i, M1); F[1].setMatrixAt(i, M1); F[2].setMatrixAt(i, M1);
  F[0].setColorAt(i, fcol(L.shirt)); F[1].setColorAt(i, fcol(L.bottom === 'pants' ? L.pants : L.skin)); F[2].setColorAt(i, CW);
  MD.farN = i + 1; return true;
};
MD.farFlush = function () { for (const f of MD.far) { f.count = MD.farN; f.instanceMatrix.needsUpdate = true; if (f.instanceColor) f.instanceColor.needsUpdate = true; } MD.farN = 0; };
MD.setNight = function (n) { const m = MD.beamMesh; if (!m) return; m.visible = n > 0.25; m.material.opacity = Math.min(1, n) * 0.55; };
MD.updateWheels = function (dt) {
  const m = MD.wheelMesh; if (!m) return;
  const mh = MD.wheelHi, pl = G.player, bm = MD.beamMesh, beams = bm.visible; let n = 0, nh = 0, nb = 0;
  for (const v of G.vehicles) {
    if (!v.g.visible) continue;
    const info = VINFO[v.type]; if (!info) continue;
    v.spin = (v.spin || 0) + v.speed * dt;
    M1.makeRotationY(v.yaw); if (v.type === 'scooter') { M2.makeRotationZ(v.g.rotation.z); M1.multiply(M2); } M1.setPosition(v.x, v.g.position.y, v.z);
    const ddx = v.x - pl.x, ddz = v.z - pl.z, near = ddx * ddx + ddz * ddz < 900; // 30 公尺內用高精細輪胎
    for (const w of info.wheels) {
      const left = w[0] >= 0, sp = v.spin / w[3];
      M2.makeTranslation(w[0], w[1], w[2]); M3.makeRotationY((w[5] ? -v.steer * 0.45 : 0) + (left ? 0 : Math.PI)); M2.multiply(M3);
      M3.makeRotationX(left ? sp : -sp); M2.multiply(M3); M3.makeScale(w[4], w[3], w[3]); M2.multiply(M3);
      M2.premultiply(M1);
      if (near && nh < NH) { mh.setMatrixAt(nh, M2); mh.setColorAt(nh, v.dead ? CD : CW); nh++; }
      else if (n < NW) { m.setMatrixAt(n, M2); m.setColorAt(n, v.dead ? CD : CW); n++; }
    }
    if (beams && nb < NB && !v.dead && (v.ai || v.driver === 'player')) { // 有人開的車才亮大燈
      const l = v.spec.len / 2, sc = v.type === 'scooter' ? 0.5 : 1;
      M2.makeRotationY(v.yaw); M3.makeScale(sc, 1, sc === 1 ? 1 : 0.8); M2.multiply(M3);
      M2.setPosition(v.x + Math.sin(v.yaw) * l, v.y + 0.075, v.z + Math.cos(v.yaw) * l); bm.setMatrixAt(nb++, M2);
    }
  }
  m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  mh.count = nh; mh.instanceMatrix.needsUpdate = true; if (mh.instanceColor) mh.instanceColor.needsUpdate = true;
  bm.count = nb; bm.instanceMatrix.needsUpdate = true;
};
})();
