/* 岳家鍛刀攤的模型（smith.js 的 buildStall 呼叫 G.smithStall.build）
   - 不用方塊直接拼：木料、鐵件都有倒角；磚一塊一塊、有灰縫和凹凸；鐵有鏽斑；麻袋有織紋；屋頂是浪板。
   - 貼圖在載入時用程式畫（可以無縫重複），只畫一次。
   - 暗部算進頂點色（地板附近、牆腳、爐口裡的煙燻）；東西底下貼柔和的暗影；
     爐火和燈泡有光暈，照亮地面和牆。
   - 小東西（刀架上的刀、工具、木炭、杯子、螺絲）放在 near 群組，遠了就藏起來。 */
(function () {
'use strict';
const V3 = THREE.Vector3, TAU = Math.PI * 2, PI = Math.PI;
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const tint = hex => [lin(hex >> 16 & 255), lin(hex >> 8 & 255), lin(hex & 255)];
let SEED = 11;
const rnd = () => (SEED = SEED * 16807 % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * rnd();
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const md = (k, P) => ((k % P) + P) % P;
/* 可以無縫重複的雜訊：x 方向每 px 格、y 方向每 py 格重複 */
function vn(x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(md(xi, px), md(yi, py)), b = hash(md(xi + 1, px), md(yi, py)), c = hash(md(xi, px), md(yi + 1, py)), d = hash(md(xi + 1, px), md(yi + 1, py));
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function fbm(x, y, px, py, o) { let s = 0, w = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += w * vn(x * f, y * f, px * f, py * f); t += w; w *= 0.5; f *= 2; } return s / t; }
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- 貼圖 ---------- */
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texOf(c, srgb) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
/* fn(u, v, out, i, j)：out[0..2] 顏色（0~255），out[3] 高低（凹凸用） */
function paint(w, h, fn) {
  const c = canvasOf(w, h), b = canvasOf(w, h), cx = c.getContext('2d'), bx = b.getContext('2d'), im = cx.createImageData(w, h), bm = bx.createImageData(w, h), D = im.data, B = bm.data, o = [0, 0, 0, 128];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    o[3] = 128; fn(i / w, j / h, o, i, j); const k = (j * w + i) * 4;
    D[k] = o[0]; D[k + 1] = o[1]; D[k + 2] = o[2]; D[k + 3] = 255; B[k] = B[k + 1] = B[k + 2] = o[3]; B[k + 3] = 255;
  }
  cx.putImageData(im, 0, 0); bx.putImageData(bm, 0, 0); return { map: texOf(c, true), bump: texOf(b, false) };
}
const knot = (u, v, cx, cy) => { const d = Math.hypot((u - cx) / 0.05, (v - cy) / 0.05); return Math.exp(-d * d) * (0.7 + 0.3 * Math.sin(d * 9)); };
let TX = null, TXI = 0; const STEPS = [];
  STEPS.push(() => {
  /* 木頭（0.5 × 1 公尺）：順著 v 的年輪紋、纖維、兩個節 */
  TX.wood = paint(256, 512, (u, v, o, i, j) => {
    const wob = fbm(u * 4, v * 2, 4, 2, 3), ring = 0.5 + 0.5 * Math.sin((u * 22 + wob * 3.2) * TAU), fib = vn(u * 160, v * 6, 160, 6), kn = knot(u, v, 0.3, 0.3) + knot(u, v, 0.72, 0.78);
    const s = 0.74 + 0.16 * ring * ring + 0.1 * fib - 0.4 * kn + 0.05 * (hash(i, j) - 0.5);
    o[0] = 200 * s; o[1] = 166 * s; o[2] = 124 * s; o[3] = 150 + 70 * ring + 30 * fib - 90 * kn;
  });
  });
  STEPS.push(() => {
  /* 紅磚（0.52 公尺見方）：4 排、交丁，每塊顏色不同，灰縫凹下去，磚角有缺 */
  TX.brick = paint(256, 256, (u, v, o, i, j) => {
    const row = j >> 6, y = j & 63, xx = (i + (row & 1) * 64) & 255, col = xx >> 7, x = xx & 127, id = row * 2 + col, r = hash(id, 3.7);
    const n = fbm(u * 8, v * 8, 8, 8, 3), m = Math.min(x, 127 - x, y, 63 - y), chip = hash(id, 9.1) > 0.6 && m < 9 && fbm(u * 32, v * 32, 32, 32, 2) > 0.62;
    const mt = chip ? 1 : 1 - sstep(1.8 + n * 3, 3.6 + n * 3, m), gm = 118 + n * 46; /* 灰縫和磚的交界柔和過渡 */
    const base = [[150, 70, 48], [128, 58, 40], [166, 88, 60], [112, 52, 38], [142, 82, 58], [100, 46, 34]][Math.floor(r * 6)], s = 0.8 + 0.28 * n + 0.1 * (hash(i, j) - 0.5) - 0.1 * (1 - sstep(3, 7, m));
    o[0] = base[0] * s * (1 - mt) + gm * mt; o[1] = base[1] * s * (1 - mt) + gm * 0.95 * mt; o[2] = base[2] * s * (1 - mt) + gm * 0.88 * mt; o[3] = (190 + 50 * n - 40 * (1 - sstep(3, 6, m))) * (1 - mt) + (50 + n * 30) * mt;
  });
  });
  STEPS.push(() => {
  /* 舊鐵（0.4 公尺）：深灰、斑駁、鏽斑、小坑 */
  TX.iron = paint(256, 256, (u, v, o, i, j) => {
    const n = fbm(u * 6, v * 6, 6, 6, 4), r = fbm(u * 9 + 3, v * 9 + 7, 9, 9, 3), rust = Math.min(1, Math.max(0, (r - 0.58) * 6)), pit = hash(i, j) > 0.985 ? 1 : 0, g = (62 + n * 40) * (1 - pit * 0.4);
    o[0] = g * (1 - rust) + (128 + 40 * n) * rust; o[1] = g * (1 - rust) + (70 + 22 * n) * rust; o[2] = (g + 5) * (1 - rust) + (40 + 10 * n) * rust; o[3] = 110 + n * 80 + rust * 30 - pit * 60;
  });
  });
  STEPS.push(() => {
  /* 磨亮的砧面（0.25 公尺）：細刮痕、錘痕 */
  });
  STEPS.push(() => {
  const dents = []; for (let k = 0; k < 22; k++) dents.push([hash(k, 1.3), hash(k, 2.7), 0.015 + 0.035 * hash(k, 4.1)]);
  const SC = new Float32Array(256 * 256); for (let k = 0; k < 90; k++) { const px = hash(k, 5.1) * 256, py = hash(k, 6.3) * 256, a = (hash(k, 7.7) - 0.5) * 1.2, L = (0.05 + 0.25 * hash(k, 8.9)) * 256, ca = Math.cos(a), sa = Math.sin(a), b = 0.4 + 0.6 * hash(k, 9.3); for (let t = -L; t <= L; t += 0.7) { const x = Math.round(px + ca * t) & 255, y = Math.round(py + sa * t) & 255; SC[y * 256 + x] = Math.max(SC[y * 256 + x], b); } } /* 細刮痕：先畫在一張表上 */
  TX.steel = paint(256, 256, (u, v, o, i, j) => {
    const n = fbm(u * 5, v * 5, 5, 5, 3); let d = 0, sc = 0;
    for (const [px, py, pr] of dents) { let dx = Math.abs(u - px), dy = Math.abs(v - py); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const q = Math.hypot(dx, dy) / pr; if (q < 1) d = Math.max(d, 1 - q); }
    sc = SC[j * 256 + i];
    const g = 112 + 30 * n + 12 * sc - 26 * d; o[0] = g; o[1] = g * 0.99; o[2] = g * 0.97; o[3] = 128 + 30 * n - 70 * d - 8 * sc;
  });
  });
  STEPS.push(() => {
  /* 麻布（0.1 公尺）：一上一下的粗織紋 */
  TX.burlap = paint(128, 128, (u, v, o, i, j) => {
    const a = i >> 3, b = j >> 3, x = (i & 7) / 8, y = (j & 7) / 8, hz = (a + b) & 1, sh = hz ? Math.sin(PI * y) : Math.sin(PI * x), n = vn(u * 8, v * 8, 8, 8), gap = (hz ? y : x) < 0.12 ? 0.55 : 1;
    const s = (0.62 + 0.38 * sh) * gap * (0.85 + 0.25 * n) + 0.06 * (hash(i, j) - 0.5); o[0] = 182 * s; o[1] = 154 * s; o[2] = 108 * s; o[3] = 255 * sh * gap;
  });
  });
  STEPS.push(() => {
  /* 浪板（1 公尺）：鍍鋅的灰、順著斜坡往下流的鏽、髒 */
  TX.roof = paint(256, 256, (u, v, o) => {
    const n = fbm(u * 8, v * 4, 8, 4, 4), st = fbm(u * 2, v * 24, 2, 24, 3), rust = Math.min(1, Math.max(0, (st * 0.7 + n * 0.5 - 0.62) * 4)), dirt = vn(u * 4, v * 4, 4, 4), g = 150 + 30 * n - 25 * dirt;
    o[0] = g * (1 - rust) + (126 + 20 * n) * rust; o[1] = (g + 2) * (1 - rust) + (74 + 14 * n) * rust; o[2] = (g + 2) * (1 - rust) + (44 + 8 * n) * rust; o[3] = 128 + 40 * n;
  });
  });
  STEPS.push(() => {
  /* 石頭、耐火磚、塑膠的細斑點（0.2 公尺；顏色由頂點色給） */
  TX.stone = paint(128, 128, (u, v, o, i, j) => {
    const n = fbm(u * 6, v * 6, 6, 6, 4), sp = hash(i, j), s = 0.8 + 0.22 * n + (sp > 0.97 ? -0.25 : sp < 0.03 ? 0.15 : 0);
    o[0] = o[1] = o[2] = 220 * s; o[3] = 100 + 120 * n + (sp > 0.97 ? -60 : 0);
  });
  });
  STEPS.push(() => {
  /* 樹皮（0.4 × 0.8 公尺）：直的深溝 */
  TX.bark = paint(128, 256, (u, v, o) => {
    const n = fbm(u * 6, v * 3, 6, 3, 4), rid = Math.abs(Math.sin((u * 9 + n * 1.6) * PI)), cr = Math.pow(rid, 0.55), s = 0.56 + 0.44 * cr * (0.8 + 0.3 * vn(u * 20, v * 40, 20, 40));
    o[0] = 120 * s; o[1] = 92 * s; o[2] = 66 * s; o[3] = 255 * cr;
  });
  });
  STEPS.push(() => {
  /* 木樁頂面：年輪、裂縫、外圈的樹皮、中間的髓心 */
  TX.rings = paint(256, 256, (u, v, o) => {
    const dx = u - 0.5, dy = v - 0.5, d = Math.hypot(dx, dy) * 2, a = Math.atan2(dy, dx), n = fbm(u * 6, v * 6, 6, 6, 3), r = 0.5 + 0.5 * Math.sin((d * 24 + n * 1.2) * PI);
    let ck = 0; for (const ak of [0.6, 2.4, 4.4]) { const da = Math.abs(((a + 0.22 * (fbm(d * 5, ak, 5, 5, 2) - 0.5) - ak + PI) % TAU + TAU) % TAU - PI); ck = Math.max(ck, Math.max(0, 1 - da * 26 / (0.3 + d)) * (d > 0.15 && d < 0.85 ? 1 : 0)); }
    const s = (0.72 + 0.16 * r + 0.1 * n) * (1 - 0.6 * ck) * (d > 0.93 ? 0.5 : 1) * (1 - 0.3 * Math.max(0, 1 - d * 8));
    o[0] = 176 * s; o[1] = 138 * s; o[2] = 96 * s; o[3] = 140 + 60 * r - 120 * ck;
  });
  });
  STEPS.push(() => {
  /* 暗影貼片：左半是柔和的圓形暗影，右半是地上的鐵屑、炭灰 */
  { const c = canvasOf(256, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.78)'); g.addColorStop(0.45, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    for (let k = 0; k < 1100; k++) { const a = rnd() * TAU, r = Math.pow(rnd(), 0.7) * 58; x.fillStyle = 'rgba(' + (rnd() < 0.3 ? '70,46,30' : '14,12,10') + ',' + ((0.25 + 0.5 * rnd()) * (1 - r / 62)).toFixed(3) + ')'; x.fillRect(192 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1 + rnd() * 2.2, 1 + rnd() * 2.2); }
    TX.decal = new THREE.CanvasTexture(c); TX.decal.encoding = THREE.sRGBEncoding; }
  });
  STEPS.push(() => {
  /* 光暈 */
  { const c = canvasOf(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); TX.glow = new THREE.CanvasTexture(c); }
  });
/* 一次畫一張（走近時每格畫一張，不會一下子卡住）；全部畫完才回傳 true */
function prep() { if (!TX) TX = {}; if (TX.done) return true; const f = STEPS[TXI++]; if (f) f(); if (TXI >= STEPS.length) TX.done = true; return !!TX.done; }
function textures() { while (!prep()); return TX; }
const FONT = () => (G.world && G.world.FONT) || 'serif';
/* 紅燈籠：紅底、竹骨的橫紋、兩面一個「岳」字 */
function lanternTex() {
  const c = canvasOf(256, 128), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#7a1410'); g.addColorStop(0.5, '#c82a1e'); g.addColorStop(1, '#7a1410'); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.strokeStyle = 'rgba(40,8,4,0.5)'; x.lineWidth = 1.5; for (let y = 6; y < 128; y += 9) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
  x.fillStyle = '#1a0a06'; x.font = '900 64px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('岳', 64, 66); x.fillText('岳', 192, 66);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
/* 春聯（左右兩條）＋月曆，畫在同一張圖上 */
function paperTex() {
  const c = canvasOf(512, 512), x = c.getContext('2d');
  const strip = (x0, text) => { const g = x.createLinearGradient(x0, 0, x0 + 96, 0); g.addColorStop(0, '#9c1a14'); g.addColorStop(0.5, '#c4281c'); g.addColorStop(1, '#a01c14'); x.fillStyle = g; x.fillRect(x0, 0, 96, 512);
    for (let k = 0; k < 160; k++) { x.fillStyle = 'rgba(255,255,255,' + (0.03 + 0.05 * rnd()) + ')'; x.fillRect(x0 + rnd() * 96, rnd() * 512, 1 + rnd() * 3, 1 + rnd() * 6); }
    x.fillStyle = '#1a0c06'; x.font = '900 78px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; [...text].forEach((ch, k) => x.fillText(ch, x0 + 48, 64 + k * 124)); };
  strip(0, '千錘百鍊'); strip(104, '一火成鋼');
  /* 月曆（右半） */
  x.fillStyle = '#efeae0'; x.fillRect(216, 0, 296, 400); x.fillStyle = '#b8261c'; x.fillRect(216, 0, 296, 70); x.fillStyle = '#fff'; x.font = '900 40px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('十二月', 364, 36);
  x.fillStyle = '#222'; x.font = '900 150px ' + FONT(); x.fillText('19', 364, 175); x.fillStyle = '#b8261c'; x.font = '700 30px ' + FONT(); x.fillText('星期六', 364, 270);
  x.fillStyle = '#555'; x.font = '24px ' + FONT(); x.fillText('宜 開市 動土', 364, 318); x.fillText('忌 遠行', 364, 352);
  for (let k = 0; k < 12; k++) { x.fillStyle = 'rgba(0,0,0,0.06)'; x.fillRect(216, 380 + k, 296, 1); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}

/* ---------- 形狀 ---------- */
/* 倒角的長方體（圓角半徑 r，s 段） */
function rbox(w, h, d, r, s) {
  s = s || 1; r = Math.max(0.0005, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const n = 2 * s + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), P = g.attributes.position.array, N = g.attributes.normal.array, hs = 0.5 / n, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, q = new V3();
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2]; q.set(x - Math.sign(x) * hs, y - Math.sign(y) * hs, z - Math.sign(z) * hs).normalize();
    P[i] = bx * Math.sign(x) + q.x * r; P[i + 1] = by * Math.sign(y) + q.y * r; P[i + 2] = bz * Math.sign(z) + q.z * r; N[i] = q.x; N[i + 1] = q.y; N[i + 2] = q.z;
  }
  return g;
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 16);
const M = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new V3(sx || 1, sy || sx || 1, sz || sx || 1));
/* 把一個沿 y 軸的東西擺成從 a 到 b（長度自己給） */
const along = (a, b, roll) => { const d = b.clone().sub(a), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.multiplyScalar(1 / L)); if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), roll)); return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new V3(1, 1, 1)); };
/* 木炭塊：不規則的多面體（同一個頂點的抖動一樣，面是平的） */
let LUMP = null;
function lump() {
  if (LUMP) return LUMP;
  const g = new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 0.8 + 0.35 * hash(Math.round(x * 50) + 3, Math.round(y * 50) * 7 + Math.round(z * 50) * 13); P.setXYZ(i, x * k, y * k, z * k); }
  g.computeVertexNormals(); return LUMP = g;
}
/* 浪板：沿 x 起伏 */
function corrugated(w, d, lam, amp) {
  const g = new THREE.PlaneGeometry(w, d, Math.round(w / lam) * 4, 2); g.rotateX(-PI / 2); const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, amp * Math.sin(P.getX(i) / lam * TAU)); g.computeVertexNormals(); return g;
}
/* 麻袋：中間鼓、袋口收緊綁起來（open：開口、裡面裝炭） */
function sackGeo(h, r, open) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 26, 16, false), P = g.attributes.position, q = new V3();
  for (let i = 0; i < P.count; i++) {
    q.fromBufferAttribute(P, i); const v = q.y + 0.5, a = Math.atan2(q.x, q.z), rad = Math.hypot(q.x, q.z);
    let R = open ? (v < 0.9 ? 0.9 + 0.16 * Math.sin(PI * Math.min(1, v / 0.92)) : 1.0 + 0.1 * Math.sin((v - 0.9) * 16)) : (v < 0.76 ? 0.9 + 0.16 * Math.sin(PI * v / 0.86) : v < 0.9 ? 0.98 - (v - 0.76) / 0.14 * 0.72 : 0.26 + (v - 0.9) * 2.6);
    R *= 1 + 0.05 * Math.sin(a * 7 + v * 5) + 0.03 * Math.sin(a * 13 - v * 9); if (v < 0.04) R *= 0.92;
    P.setXYZ(i, Math.sin(a) * R * r * rad, v * h * (1 - 0.04 * Math.cos(a * 3)), Math.cos(a) * R * r * rad);
  }
  g.computeVertexNormals(); return g;
}
/* 投影 UV：照法線挑兩個軸（公尺）；grain：木紋（貼圖的 v）順著哪個軸 */
function proj(v, n, gr) {
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z); let a, b;
  if (ax >= ay && ax >= az) { a = 'z'; b = 'y'; } else if (ay >= az) { a = 'x'; b = 'z'; } else { a = 'x'; b = 'y'; }
  if (gr && a === gr) { const t = a; a = b; b = t; }
  return [v[a], v[b]];
}

/* ---------- 合併：同一種材質的東西合成一塊（一次繪製） ---------- */
function Bag() { this.L = {}; }
Bag.prototype.add = function (key, geo, m, col, o) { (this.L[key] = this.L[key] || []).push({ geo, m: m || new THREE.Matrix4(), col: col === undefined ? 0xffffff : col, o: o || {} }); };
Bag.prototype.geo = function (key, aoFn, gain) {
  gain = gain || 1;
  const L = this.L[key]; if (!L) return null;
  const P = [], N = [], UV = [], C = [], v = new V3(), n = new V3(), nm = new THREE.Matrix3();
  for (const it of L) {
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, o = it.o, c = tint(it.col), mode = o.uv || 'local';
    nm.getNormalMatrix(it.m); const ou = o.ou !== undefined ? o.ou : rnd() * 3, ov = o.ov !== undefined ? o.ov : rnd() * 3;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i); n.fromBufferAttribute(na, i); let uv = [0, 0];
      if (mode === 'native' && ua) uv = [ua.getX(i) * (o.us || 1), ua.getY(i) * (o.vs || 1)]; else if (mode === 'local') uv = proj(v, n, o.grain);
      v.applyMatrix4(it.m); n.applyMatrix3(nm).normalize(); if (mode === 'stall') uv = proj(v, n, o.grain);
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); UV.push(uv[0] + ou, uv[1] + ov);
      const k = (o.k || 1) * (o.ao === false || !aoFn ? 1 : aoFn(v.x, v.y, v.z, n.x, n.y, n.z)); C.push(c[0] * k * gain, c[1] * k * gain, c[2] * k * gain);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g;
};
/* 貼片（暗影、光暈）：一張張平面合成一塊，顏色帶透明度 */
function Quads() { this.P = []; this.U = []; this.C = []; }
Quads.prototype.add = function (m, w, h, uv, rgba) {
  const c = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new V3(x, y, 0).applyMatrix4(m)), t = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
  for (const k of [0, 1, 2, 0, 2, 3]) { this.P.push(c[k].x, c[k].y, c[k].z); this.U.push(t[k][0], t[k][1]); this.C.push(rgba[0], rgba[1], rgba[2], rgba[3]); }
};
Quads.prototype.geo = function () { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 4)); g.computeBoundingSphere(); return g; };
const FLAT = (x, y, z) => M(x, y, z, -PI / 2, 0, 0), WALL = (x, y, z, ry) => M(x, y, z, 0, ry || 0, 0);

/* ---------- 材質 ---------- */
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const T = textures(); MAT = {};
  const L = (k, t, tile, bs, o) => { t.map.repeat.set(1 / tile[0], 1 / tile[1]); t.bump.repeat.copy(t.map.repeat); MAT[k] = new THREE.MeshLambertMaterial(Object.assign({ map: t.map, bumpMap: t.bump, bumpScale: bs, vertexColors: true }, o || {})); };
  L('wood', T.wood, [0.5, 1.6], 0.02); L('brick', T.brick, [0.52, 0.52], 0.075); L('stone', T.stone, [0.2, 0.2], 0.012); L('burlap', T.burlap, [0.1, 0.1], 0.025);
  L('roof', T.roof, [1, 1], 0.01, { side: THREE.DoubleSide }); L('bark', T.bark, [0.4, 0.8], 0.05); L('endgrain', T.rings, [1, 1], 0.02);
  T.iron.map.repeat.set(2.5, 2.5); T.iron.bump.repeat.set(2.5, 2.5);
  MAT.iron = new THREE.MeshStandardMaterial({ map: T.iron.map, bumpMap: T.iron.bump, bumpScale: 0.02, roughness: 0.74, metalness: 0.3, envMapIntensity: 0.5, vertexColors: true, side: THREE.DoubleSide });
  T.steel.map.repeat.set(2, 2); T.steel.bump.repeat.set(2, 2);
  MAT.steel = new THREE.MeshStandardMaterial({ map: T.steel.map, bumpMap: T.steel.bump, bumpScale: 0.006, roughness: 0.42, metalness: 0.7, envMapIntensity: 0.55, vertexColors: true });
  MAT.plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, envMapIntensity: 0.4 });
  MAT.coal = new THREE.MeshStandardMaterial({ map: T.stone.map, roughness: 0.82, metalness: 0.05, envMapIntensity: 0.3, vertexColors: true });
  MAT.water = new THREE.MeshStandardMaterial({ color: 0x1a1c18, roughness: 0.08, metalness: 0, envMapIntensity: 0.9 }); /* 淬火水：混濁、帶鐵鏽和炭灰 */
  MAT.ember = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  MAT.decal = new THREE.MeshBasicMaterial({ map: T.decal, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const gl = { map: T.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide };
  MAT.glowH = new THREE.MeshBasicMaterial(Object.assign({ opacity: 0.6 }, gl)); MAT.glowL = new THREE.MeshBasicMaterial(Object.assign({ opacity: 0 }, gl));
  MAT.lan = new THREE.MeshStandardMaterial({ map: lanternTex(), emissive: 0xff4a20, emissiveIntensity: 0.4, roughness: 0.8 }); MAT.lan.emissiveMap = MAT.lan.map;
  MAT.paper = new THREE.MeshLambertMaterial({ map: paperTex() });
  MAT.bulb = new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false });
  return MAT;
}

/* 頂點色裡的暗部：地板附近、後牆腳、爐口裡面燻黑、屋頂底下 */
const FX = -1.25, FY = 0.14;
function ao(x, y, z, nx, ny, nz) {
  let a = 0.72 + 0.28 * sstep(0.14, 0.6, y);
  if (y < 0.15 && ny > 0.5) a = 1;
  if (z < -1.5) a *= 0.9 + 0.1 * sstep(0.14, 1.8, y);
  if (Math.abs(nz) < 0.5 && z > -0.98 && z < -0.79 && Math.hypot(x - FX, y - (FY + 0.42)) < 0.38) a *= 0.2;
  if (y > 2.5 && ny < -0.3) a *= 0.85;
  return a;
}

function build(opt) {
  SEED = 11; const MT = mats(), A = new Bag(), N = new Bag(), dec = new Quads(), glH = new Quads(), glL = new Quads();
  const g = new THREE.Group(), near = new THREE.Group(); g.add(near);
  const a = (k, geo, m, col, o) => A.add(k, geo, m, col, o), nr = (k, geo, m, col, o) => N.add(k, geo, m, col, o);
  const shadow = (x, z, w, d, al, y, ry) => dec.add(M(x, y || 0.146, z, -PI / 2, 0, ry || 0), w, d, [0, 0, 0.5, 1], [1, 1, 1, al]);
  const scatter = (x, z, w, d, al, y) => dec.add(M(x, y || 0.147, z, -PI / 2, 0, rr(0, TAU)), w, d, [0.5, 0, 1, 1], [1, 1, 1, al]);
  const WOOD = [0x8a6c4e, 0x7c6044, 0x947456, 0x82664a]; /* 曬舊的木板：偏灰的褐 */

  /* 地板：一片片木板（顏色、高低一點點不同），底下的托樑、四邊的裙板 */
  { let x = -2.32; while (x < 2.3) { const w = Math.min(rr(0.3, 0.46), 2.32 - x - 0.01); if (w < 0.12) break; a('wood', rbox(w, 0.06, 3.8, 0.01), M(x + w / 2, 0.11 + rr(-0.003, 0.003), 0, 0, rr(-0.004, 0.004), 0), WOOD[Math.floor(rnd() * 4)], { grain: 'z' }); x += w + 0.018; } }
  a('wood', rbox(4.66, 0.01, 3.76, 0.003), M(0, 0.077, 0), 0x2a2018, { grain: 'z', ao: false }); /* 板子底下的暗面：板縫不透光 */
  a('stone', rbox(1.7, 0.03, 1.35, 0.012), M(FX - 0.03, 0.155, -1.2), 0x8a867e); /* 爐子底下的水泥墊（打鐵的地方不鋪木板） */
  for (const [x, z, w, d] of [[FX, -0.62, 1.1, 0.55], [FX + 0.5, -0.75, 0.6, 0.4]]) dec.add(M(x, 0.172, z, -PI / 2, 0, rr(0, TAU)), w, d, [0, 0, 0.5, 1], [0.55, 0.42, 0.3, 0.55]); /* 水泥墊上燒焦、炭灰 */
  for (const z of [-1.87, 1.87]) a('wood', rbox(4.72, 0.12, 0.05, 0.01), M(0, 0.06, z), 0x4e3824, { grain: 'x' });
  for (const x of [-2.33, 2.33]) a('wood', rbox(0.05, 0.12, 3.7, 0.01), M(x, 0.06, 0), 0x4e3824, { grain: 'z' });
  /* 柱子、斜撐、橫樑 */
  for (const [x, z] of [[-2.25, -1.8], [2.25, -1.8], [-2.25, 1.8], [2.25, 1.8]]) {
    a('wood', rbox(0.14, 2.62, 0.14, 0.014), M(x, FY + 1.31, z), 0x5e4028, { grain: 'y' });
    a('wood', rbox(0.06, 0.61, 0.06, 0.008), M(x - Math.sign(x) * 0.225, 2.455, z, 0, 0, Math.sign(x) * 0.832), 0x553a24, { grain: 'y' });
    a('wood', rbox(0.06, 0.61, 0.06, 0.008), M(x, 2.455, z - Math.sign(z) * 0.225, -Math.sign(z) * 0.832, 0, 0), 0x553a24, { grain: 'y' });
  }
  for (const [x, z] of [[-2.25, -1.8], [2.25, -1.8], [-2.25, 1.8], [2.25, 1.8]]) for (const fz of [1, -1]) { const zz = z + Math.sign(z) * 0.075 * fz; if (fz < 0) continue; nr('iron', rbox(0.15, 0.32, 0.006, 0.003), M(x, 2.58, zz), 0x3a3634); for (const dy of [-0.1, 0.06]) for (const dx of [-0.04, 0.04]) nr('iron', new THREE.CylinderGeometry(0.011, 0.011, 0.012, 6), M(x + dx, 2.58 + dy, zz + Math.sign(z) * 0.006, PI / 2, 0, 0), 0x2a2624); }
  for (const z of [-1.8, 1.8]) a('wood', rbox(4.7, 0.16, 0.16, 0.016), M(0, 2.66, z), 0x4a3220, { grain: 'x' });
  for (const x of [-2.25, 2.25]) a('wood', rbox(0.16, 0.16, 3.44, 0.016), M(x, 2.66, 0), 0x4a3220, { grain: 'z' });
  /* 屋頂：後面墊高的短柱和桁條、順著斜坡的椽子、浪板、浪板上的螺絲 */
  const SL = Math.atan(0.5 / 3.6), yr = z => 2.8 + (1.8 - z) * 0.5 / 3.6;
  for (const x of [-2.25, 0, 2.25]) a('wood', rbox(0.12, 0.42, 0.12, 0.012), M(x, 2.95, -1.8), 0x4a3220, { grain: 'y' });
  a('wood', rbox(4.9, 0.12, 0.12, 0.012), M(0, 3.2, -1.8), 0x4a3220, { grain: 'x' });
  for (let i = 0; i < 7; i++) a('wood', rbox(0.07, 0.1, 4.04, 0.008), M(-2.25 + i * 0.75, yr(0) - 0.05, 0, SL, 0, 0), 0x5a3e26, { grain: 'z' });
  a('roof', corrugated(5.1, 4.4, 0.076, 0.022), M(0, yr(0) + 0.012, 0, SL, 0, 0), 0xffffff);
  a('roof', rbox(5.1, 0.006, 0.05, 0.002), M(0, yr(0.3) + 0.03, 0.3, SL, 0, 0), 0x9a9690); /* 兩張浪板上下搭接的地方 */
  for (const [x, z, r] of [[-1.4, 0.9, 0.3], [1.1, -0.6, -0.5]]) a('brick', rbox(0.23, 0.06, 0.11, 0.006), M(x, yr(z) + 0.06, z, SL, r, 0), 0xffffff, { uv: 'stall' });
  a('iron', lathe([[0.17, 0.05], [0.2, 0.075], [0.27, 0.08], [0.305, 0.06], [0.315, 0.0], [0.305, -0.06], [0.27, -0.08], [0.2, -0.075], [0.17, -0.05], [0.165, 0.0], [0.17, 0.05]], 24), M(0.4, yr(1.1) + 0.082, 1.1, SL, 0.3, 0), 0x3a3836); /* 舊輪胎 */
  for (let i = 0; i < 7; i++) for (let k = 0; k < 7; k++) { const x = Math.round((-2.25 + i * 0.75) / 0.076 - 0.25) * 0.076 + 0.019, z = -1.8 + k * 0.6; nr('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), M(x, yr(z) + 0.026, z, SL, 0, 0), 0x8a8c8a); }
  /* 後牆：木板（板縫看得到後面）、裡面的橫木、釘子 */
  for (let i = 0; i < 12; i++) a('wood', rbox(0.37, 2.6, 0.045, 0.008), M(-2.2 + i * 0.4, FY + 1.3, -1.86, 0, 0, rr(-0.004, 0.004)), [0x6e5236, 0x644a30, 0x765a3c][i % 3], { grain: 'y' });
  a('wood', rbox(4.6, 2.6, 0.01, 0.003), M(0, FY + 1.3, -1.893), 0x1e1814, { grain: 'y', ao: false }); /* 板子後面的油毛氈：板縫看到的是暗的，不是外面 */
  for (const y of [0.55, 2.25]) { a('wood', rbox(4.5, 0.08, 0.03, 0.006), M(0, y, -1.82), 0x4a3220, { grain: 'x' }); for (let i = 0; i < 12; i++) for (const dx of [-0.1, 0.1]) nr('iron', new THREE.CylinderGeometry(0.007, 0.007, 0.01, 6), M(-2.2 + i * 0.4 + dx, y, -1.802, PI / 2, 0, 0), 0x2a2622); }

  /* ---- 爐子：磚砌爐身、拱形爐口（耐火磚圍一圈、石頭爐檻）、鐵板爐面中間是火床、角鐵、拉桿和螺帽、集煙罩、煙囪 ---- */
  a('brick', rbox(1.16, 0.9, 0.72, 0.015), M(FX, FY + 0.45, -1.32), 0xffffff, { uv: 'stall' });
  { const sh = new THREE.Shape(); sh.moveTo(-0.58, 0); sh.lineTo(0.58, 0); sh.lineTo(0.58, 0.9); sh.lineTo(-0.58, 0.9); sh.lineTo(-0.58, 0);
    const ho = new THREE.Path(); ho.moveTo(-0.22, 0.22); ho.lineTo(0.22, 0.22); ho.lineTo(0.22, 0.4); ho.absarc(0, 0.4, 0.22, 0, PI, false); ho.lineTo(-0.22, 0.22); sh.holes.push(ho);
    a('brick', new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 14 }), M(FX, FY, -0.952), 0xffffff, { uv: 'stall' }); }
  a('iron', rbox(0.48, 0.44, 0.004, 0.001), M(FX, FY + 0.43, -0.958), 0x0e0c0a, { ao: false });
  a('stone', new THREE.RingGeometry(0.2, 0.36, 24, 1, 0, PI), M(FX, FY + 0.4, -0.818), 0x8a8276); /* 拱磚之間的灰縫 */
  for (let k = 0; k <= 8; k++) { const t = k / 8 * PI; a('stone', rbox(rr(0.068, 0.08), rr(0.11, 0.13), 0.035, 0.008), M(FX + Math.cos(t) * 0.285, FY + 0.4 + Math.sin(t) * 0.285, -0.8, rr(-0.04, 0.04), 0, t - PI / 2 + rr(-0.05, 0.05)), [0xc9a77a, 0xb8946a, 0xd2b488, 0xa88a64][Math.floor(rnd() * 4)]); }
  for (const s of [-1, 1]) for (const y of [0.27, 0.355]) a('stone', rbox(0.12, 0.08, 0.035, 0.008), M(FX + s * 0.282, FY + y, -0.8), y > 0.3 ? 0xb08a60 : 0xc19c70);
  a('stone', rbox(0.64, 0.05, 0.09, 0.01), M(FX, FY + 0.195, -0.79), 0x9a948a);
  const ty = FY + 0.925;
  a('iron', rbox(1.24, 0.05, 0.3, 0.008), M(FX, ty, -0.94), 0x56504a); a('iron', rbox(1.24, 0.05, 0.3, 0.008), M(FX, ty, -1.56), 0x56504a);
  a('iron', rbox(0.39, 0.05, 0.36, 0.008), M(FX - 0.425, ty, -1.25), 0x5a5048); a('iron', rbox(0.39, 0.05, 0.36, 0.008), M(FX + 0.425, ty, -1.25), 0x5a5048);
  for (const [x, z] of [[-0.42, -0.94], [0.4, -1.5], [-0.35, -1.45], [0.45, -1.0]]) dec.add(M(FX + x, ty + 0.027, z, -PI / 2, 0, rr(0, TAU)), 0.32, 0.26, [0.5, 0, 1, 1], [0.9, 0.85, 0.8, 0.9]); /* 爐面上的灰燼、氧化皮 */
  for (const s of [-1, 1]) { a('iron', rbox(0.05, 0.9, 0.006, 0.002), M(FX + s * 0.565, FY + 0.45, -0.805), 0x2e2c2a); a('iron', rbox(0.006, 0.9, 0.05, 0.002), M(FX + s * 0.593, FY + 0.45, -0.835), 0x2e2c2a); }
  for (const y of [0.08, 0.86]) { nr('iron', new THREE.CylinderGeometry(0.008, 0.008, 1.3, 6), M(FX, FY + y, -0.795, 0, 0, PI / 2), 0x34302c); for (const s of [-1, 1]) nr('iron', new THREE.CylinderGeometry(0.02, 0.02, 0.018, 6), M(FX + s * 0.61, FY + y, -0.795, 0, 0, PI / 2), 0x4a4440); }
  a('iron', new THREE.CylinderGeometry(0.16, 0.6, 0.55, 4, 3, true), M(FX, 1.92, -1.3, 0, PI / 4, 0), 0x6a6058);
  a('iron', new THREE.CylinderGeometry(0.61, 0.62, 0.05, 4, 1, true), M(FX, 1.645, -1.3, 0, PI / 4, 0), 0x4a4440);
  for (let k = 0; k < 4; k++) { const t = k / 4 * TAU + PI / 4; for (let j = 0; j < 5; j++) { const v = 0.06 + j / 4 * 0.86, r = 0.6 - 0.44 * v + 0.004, y = 1.645 + 0.55 * v; nr('iron', new THREE.SphereGeometry(0.009, 6, 4), M(FX + Math.cos(t) * r * 1.0, y, -1.3 + Math.sin(t) * r * 1.0), 0x3a3430); } } /* 集煙罩接縫上的鉚釘 */
  dec.add(M(FX, 1.66, -1.3, PI / 2, 0, 0), 1.0, 1.0, [0, 0, 0.5, 1], [1, 1, 1, 0.7]); /* 集煙罩底下燻黑 */
  a('iron', new THREE.CylinderGeometry(0.13, 0.13, 1.6, 16, 1, true), M(FX, 2.98, -1.3), 0x5a524c);
  for (const y of [2.45, 2.95, 3.55]) a('iron', new THREE.TorusGeometry(0.136, 0.012, 6, 20), M(FX, y, -1.3, PI / 2, 0, 0), 0x2a2624);
  a('iron', new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16), M(FX, yr(-1.3) + 0.03, -1.3), 0x55504a);
  a('iron', new THREE.ConeGeometry(0.25, 0.16, 16, 1, true), M(FX, 3.92, -1.3), 0x3a3634);
  for (let k = 0; k < 3; k++) { const t = k / 3 * TAU; a('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), M(FX + Math.cos(t) * 0.12, 3.8, -1.3 + Math.sin(t) * 0.12), 0x2a2624); }
  for (const s of [-1, 1]) nr('iron', rbox(0.03, 0.006, 0.42, 0.002), M(FX + s * 0.14, 2.12, -1.62), 0x2a2624);
  /* 火：火床上、爐口裡燒紅的炭；爐口和爐面的光、照在地上和牆上的光 */
  for (let k = 0; k < 30; k++) nr('ember', lump(), M(FX + rr(-0.2, 0.2), 1.05 + rr(0, 0.04), -1.25 + rr(-0.14, 0.14), rr(0, TAU), rr(0, TAU), 0, rr(0.026, 0.045), rr(0.02, 0.035), rr(0.026, 0.045)), [0x1c1a18, 0xff6a1a, 0x2a2420, 0x8a1a06, 0xd0300a, 0x161412, 0x3a1a10, 0xffb040, 0x6a6660, 0x241e1a, 0xc02a08, 0x1e1a18][k % 12], { ao: false });
  for (let k = 0; k < 16; k++) nr('coal', lump(), M(FX + rr(-0.24, 0.24), 1.04 + rr(0, 0.03), -1.25 + rr(-0.17, 0.17), rr(0, TAU), rr(0, TAU), 0, rr(0.022, 0.04)), [0x1a1816, 0x242220, 0x2c2a27][k % 3]); /* 火床邊上還沒燒起來的炭 */
  nr('stone', rbox(0.5, 0.01, 0.36, 0.004), M(FX, 1.035, -1.25), 0x6a6660); /* 火床底的灰 */
  for (let k = 0; k < 8; k++) nr('ember', lump(), M(FX + rr(-0.17, 0.17), FY + 0.24, -0.92 + rr(-0.03, 0.04), rr(0, TAU), rr(0, TAU), 0, rr(0.025, 0.04)), [0xff7a20, 0x2a2420, 0xd03a0c, 0x701a08, 0x8a8278, 0x1c1a18][k % 6], { ao: false });
  glH.add(FLAT(FX, 1.12, -1.25), 0.95, 0.8, [0, 0, 1, 1], [1, 0.45, 0.12, 1]);
  glH.add(WALL(FX, FY + 0.42, -0.775), 0.8, 0.62, [0, 0, 1, 1], [1, 0.42, 0.1, 1]);
  glH.add(FLAT(FX, 0.176, -0.55), 1.6, 1.2, [0, 0, 1, 1], [0.75, 0.3, 0.07, 1]); glH.add(FLAT(FX, 0.226 + FY - 0.14, -0.79), 0.8, 0.3, [0, 0, 1, 1], [1, 0.5, 0.15, 1]); /* 爐口前面的地和石檻 */
  glH.add(WALL(FX, 1.5, -1.832), 1.7, 1.4, [0, 0, 1, 1], [0.6, 0.24, 0.06, 1]);
  glH.add(FLAT(FX, 1.63, -1.3), 0.9, 0.9, [0, 0, 1, 1], [0.6, 0.24, 0.05, 1]);
  dec.add(WALL(FX, FY + 0.68, -0.806), 0.95, 0.75, [0, 0, 0.5, 1], [1, 1, 1, 0.8]); /* 爐口上方燻黑 */
  dec.add(WALL(FX, 2.35, -1.833), 0.95, 1.7, [0, 0, 0.5, 1], [1, 1, 1, 0.5]);
  shadow(FX, -0.76, 1.6, 0.5, 0.6); scatter(FX, -0.5, 1.3, 0.9, 0.85);

  /* ---- 風箱：木箱、鐵箍、底下的滑木、拉桿和 T 形把手、送風管接進爐子 ---- */
  { const bx = -1.95, bz = 0.02, by = 0.19 + 0.27;
    a('wood', rbox(0.48, 0.54, 0.95, 0.03, 2), M(bx, by, bz), 0x7a5634, { grain: 'z' });
    for (const s of [-1, 1]) for (const y of [-0.09, 0.09]) a('wood', rbox(0.004, 0.006, 0.9, 0.001), M(bx + s * 0.241, by + y, bz), 0x241a12, { ao: false }); /* 側板的板縫 */
    for (const z of [-0.16, 0.16]) a('wood', rbox(0.44, 0.004, 0.006, 0.001), M(bx, by + 0.271, bz + z), 0x241a12, { ao: false });
    for (const z of [-0.36, 0.36]) for (const s of [-1, 1]) for (const y of [-0.18, 0, 0.18]) nr('iron', new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6), M(bx + s * 0.249, by + y, bz + z, 0, 0, PI / 2), 0x8a8478); /* 鐵箍上的釘子 */
    a('iron', new THREE.CylinderGeometry(0.05, 0.04, 0.05, 14), M(bx + 0.05, 0.4, bz - 0.49, PI / 2, 0, 0), 0x3a3430); /* 出風口 */
    for (const s of [-1, 1]) a('wood', rbox(0.06, 0.05, 1.02, 0.01), M(bx + s * 0.17, 0.165, bz), 0x4a3220, { grain: 'z' });
    for (const z of [-0.36, 0.36]) { a('iron', rbox(0.5, 0.01, 0.045, 0.003), M(bx, by + 0.272, bz + z), 0x34302c); for (const s of [-1, 1]) a('iron', rbox(0.01, 0.55, 0.045, 0.003), M(bx + s * 0.243, by, bz + z), 0x34302c); }
    a('iron', new THREE.CylinderGeometry(0.035, 0.035, 0.012, 14), M(bx, by + 0.06, bz + 0.478, PI / 2, 0, 0), 0x1a1816);
    a('iron', new THREE.CylinderGeometry(0.011, 0.011, 0.36, 8), M(bx, by + 0.06, bz + 0.66, PI / 2, 0, 0), 0x55504a);
    a('wood', new THREE.CylinderGeometry(0.02, 0.02, 0.34, 10), M(bx, by + 0.06, bz + 0.84, 0, 0, PI / 2), 0x8a6438, { grain: 'x' });
    a('iron', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(bx + 0.05, 0.4, bz - 0.46), new V3(bx + 0.1, 0.39, bz - 0.66), new V3(-1.66, 0.38, -0.78), new V3(-1.64, 0.38, -0.86)]), 16, 0.032, 8), null, 0x3a3430);
    shadow(bx, bz, 0.8, 1.25, 0.55); }

  /* ---- 鐵砧和木樁：樹皮、年輪頂面、兩道鐵箍；砧身有腰、砧角、磨亮的砧面、方孔圓孔；上面一根燒紅的鐵條、一把錘子 ---- */
  { const ax = 0.2, az = 0.25, J = t => 1 + 0.035 * Math.sin(3 * t + 1) + 0.02 * Math.sin(7 * t + 2) + 0.012 * Math.sin(13 * t);
    const jit = geo => { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z); if (r < 1e-4) continue; const k = J(Math.atan2(x, z)); P.setX(i, x * k); P.setZ(i, z * k); } geo.computeVertexNormals(); return geo; };
    a('bark', jit(new THREE.CylinderGeometry(0.28, 0.32, 0.5, 20, 4, true)), M(ax, FY + 0.25, az), 0xffffff, { uv: 'native', us: 1.9, vs: 0.5 });
    a('endgrain', jit(new THREE.CircleGeometry(0.28, 20).rotateX(-PI / 2)), M(ax, FY + 0.5, az), 0xffffff, { uv: 'native', ou: 0, ov: 0, ao: false });
    for (const y of [0.18, 0.42]) { const r0 = 0.32 - y / 0.5 * 0.04, pts = []; for (let k = 0; k < 48; k++) { const t = k / 48 * TAU; pts.push(new V3(Math.sin(t) * r0 * J(t) * 1.012, 0, Math.cos(t) * r0 * J(t) * 1.012)); } a('iron', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.009, 5, true), M(ax, FY + y, az), 0x2e2a26); }
    const top = FY + 0.5, am = M(ax, top, az, 0, 0.08, 0), put = (k, geo, m, col, o) => a(k, geo, am.clone().multiply(m), col, o);
    const foot = new THREE.Shape(); foot.moveTo(-0.2, 0); foot.lineTo(0.2, 0); foot.lineTo(0.19, 0.035); foot.quadraticCurveTo(0.12, 0.05, 0.1, 0.085); foot.lineTo(-0.1, 0.085); foot.quadraticCurveTo(-0.12, 0.05, -0.19, 0.035); foot.lineTo(-0.2, 0);
    const waist = (geo, dep, fn) => { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i); P.setZ(i, (z - dep / 2) * fn(y) + dep / 2); } geo.computeVertexNormals(); return geo; };
    put('iron', waist(new THREE.ExtrudeGeometry(foot, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2, curveSegments: 8, steps: 1 }), 0.17, y => 1 - 0.38 * sstep(0.0, 0.085, y)), M(0, 0, -0.085), 0x46464a);
    const body = new THREE.Shape(); body.moveTo(-0.11, 0.06); body.lineTo(0.11, 0.06); body.lineTo(0.11, 0.16); body.quadraticCurveTo(0.13, 0.2, 0.21, 0.205); body.lineTo(0.21, 0.26); body.lineTo(-0.26, 0.26); body.lineTo(-0.26, 0.215); body.quadraticCurveTo(-0.14, 0.205, -0.11, 0.16); body.lineTo(-0.11, 0.06);
    put('iron', waist(new THREE.ExtrudeGeometry(body, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 10, steps: 1 }), 0.11, y => y < 0.2 ? 0.7 + 0.3 * sstep(0.13, 0.2, y) + 0.12 * (1 - sstep(0.06, 0.11, y)) : 1), M(0, 0, -0.055), 0x4a4a4e);
    dec.add(M(ax, top + 0.003, az, -PI / 2, 0, 0.08), 0.5, 0.32, [0, 0, 0.5, 1], [1, 1, 1, 0.8]); /* 鐵砧壓在木樁上的暗影 */
    put('iron', lathe([[0, 0], [0.05, 0], [0.05, 0.012], [0.045, 0.06], [0.035, 0.12], [0.022, 0.18], [0.008, 0.22], [0, 0.226]], 16), M(0.205, 0.222, 0, 0, 0, -PI / 2, 0.82, 1, 1), 0x4a4a4e);
    put('steel', rbox(0.47, 0.014, 0.114, 0.005), M(-0.025, 0.264, 0), 0xd8d2c8, { ao: false });
    nr('iron', rbox(0.026, 0.003, 0.026, 0.001), am.clone().multiply(M(-0.2, 0.2695, 0)), 0x0a0a0a, { ao: false });
    nr('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.003, 10), am.clone().multiply(M(-0.15, 0.2695, 0)), 0x0a0a0a, { ao: false });
    { const bar = am.clone().multiply(M(-0.06, 0.276, -0.03, 0, 0.04, 0)); [[-0.13, 0x3a1a10], [-0.09, 0x8a1a08], [-0.05, 0xd04010], [-0.01, 0xff8a2a], [0.03, 0xffc060], [0.07, 0xff9a3a], [0.11, 0xc03a10]].forEach(([x, c]) => nr('ember', rbox(0.042, 0.012, 0.03, 0.004), bar.clone().multiply(M(x, 0, 0)), c, { ao: false })); MT.barAt = new V3(-0.04, 0.3, -0.03).applyMatrix4(am); } /* 燒紅的鐵條：中間黃白、往兩頭變紅、最後是黑的 */
    glH.add(am.clone().multiply(FLAT(-0.06, 0.285, -0.02)), 0.5, 0.3, [0, 0, 1, 1], [1, 0.4, 0.1, 1]);
    nr('wood', new THREE.CylinderGeometry(0.013, 0.016, 0.33, 8), am.clone().multiply(along(new V3(0.1, 0.284, 0.035), new V3(-0.23, 0.278, 0.03))), 0x8a6438, { grain: 'y' });
    nr('iron', rbox(0.042, 0.042, 0.11, 0.008), am.clone().multiply(M(0.135, 0.29, 0.035, 0, 0.05, 0)), 0x3a3c40); /* 錘子平放在砧面上 */
    shadow(ax, az, 1.0, 1.0, 0.65); scatter(ax, az, 1.6, 1.6, 0.9); }

  /* ---- 工具架（後牆）：木條、掛鉤，掛著兩把火鉗、兩把錘子、銼刀、鑿子 ---- */
  { const wy = 1.45, wz = -1.81; a('wood', rbox(0.95, 0.07, 0.05, 0.01), M(-0.1, wy, wz), 0x4a3220, { grain: 'x' });
    for (const x of [-0.48, -0.32, -0.16, 0, 0.16, 0.3]) nr('iron', new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6), M(x, wy, wz + 0.05, PI / 2, 0, 0), 0x2a2622);
    for (const x of [-0.48, -0.32]) for (const s of [-1, 1]) nr('iron', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(s * 0.012, 0, 0), new V3(s * 0.008, -0.25, 0), new V3(-s * 0.004, -0.4, 0.004), new V3(-s * 0.012, -0.47, 0.01), new V3(-s * 0.002, -0.53, 0.012)]), 14, 0.009, 6), M(x, wy - 0.01, wz + 0.07), 0x3e3a36);
    for (const x of [-0.48, -0.32]) { nr('iron', new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8), M(x, wy - 0.4, wz + 0.075, PI / 2, 0, 0), 0x2a2826); for (const s of [-1, 1]) nr('iron', rbox(0.022, 0.07, 0.012, 0.004), M(x - s * 0.01, wy - 0.56, wz + 0.083, 0, 0, s * 0.25), 0x34302c); } /* 火鉗的鉚釘和鉗口 */
    for (const x of [0, 0.16]) { nr('wood', new THREE.CylinderGeometry(0.013, 0.015, 0.34, 8), M(x, wy - 0.19, wz + 0.07), 0x8a6438, { grain: 'y' }); nr('iron', rbox(0.11, 0.042, 0.042, 0.008), M(x, wy - 0.37, wz + 0.07), 0x3a3c40); }
    nr('iron', rbox(0.022, 0.24, 0.005, 0.002), M(-0.16, wy - 0.24, wz + 0.07), 0x5a5c5e); nr('wood', new THREE.CylinderGeometry(0.012, 0.014, 0.1, 8), M(-0.16, wy - 0.07, wz + 0.07), 0x6a4a2c, { grain: 'y' });
    nr('iron', new THREE.CylinderGeometry(0.011, 0.007, 0.2, 8), M(0.3, wy - 0.11, wz + 0.07), 0x4a4a4c); }
  /* ---- 刀架（後牆右邊）：兩根黑漆木架、四層掛鉤，四把入鞘的刀 ---- */
  { const ys = [1.25, 1.5, 1.75, 2.0], wz = -1.83;
    for (const x of [0.75, 1.55]) { a('wood', rbox(0.07, 1.05, 0.04, 0.01), M(x, 1.62, wz), 0x7a4630, { grain: 'y' });
      for (const y of ys) { a('wood', rbox(0.05, 0.035, 0.1, 0.008), M(x, y, wz + 0.07), 0x7a4630, { grain: 'z' }); a('wood', rbox(0.05, 0.06, 0.02, 0.006), M(x, y + 0.025, wz + 0.115), 0x7a4630); }
      for (const y of [1.12, 2.12]) nr('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), M(x, y, wz + 0.022, PI / 2, 0, 0), 0x8a7a50); }
    const BL = G.blades; if (BL && BL.lite) BL.ids.slice(0, 4).forEach((id, k) => { try { const sw = BL.lite(id), bb = new THREE.Box3().setFromObject(sw), cy = (bb.min.y + bb.max.y) / 2;
      sw.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(1, 0, 0), new V3(0, 1, 0))); sw.position.set(1.15 - cy, ys[k] + 0.034, wz + 0.07); near.add(sw); } catch (e) { console.warn('smith lite', e); } }); }
  /* ---- 淬火水槽：木板、底板、兩道鐵箍、水面、斜靠在槽邊的水杓 ---- */
  { const qx = 1.55, qz = -1.25, qh = 0.55, qy = FY + qh / 2;
    for (const s of [-1, 1]) { a('wood', rbox(1.0, qh, 0.045, 0.01), M(qx, qy, qz + s * 0.278), 0x5a3e26, { grain: 'x' }); a('wood', rbox(0.045, qh, 0.51, 0.01), M(qx + s * 0.478, qy, qz), 0x5a3e26, { grain: 'z' }); }
    a('wood', rbox(0.95, 0.04, 0.53, 0.008), M(qx, 0.17, qz), 0x4a3420, { grain: 'x' });
    for (const y of [0.24, 0.6]) for (const s of [-1, 1]) { a('iron', rbox(1.02, 0.035, 0.008, 0.003), M(qx, y, qz + s * 0.303), 0x2e2a26); a('iron', rbox(0.008, 0.035, 0.6, 0.003), M(qx + s * 0.503, y, qz), 0x2e2a26); }
    a('water', new THREE.PlaneGeometry(0.91, 0.51).rotateX(-PI / 2), M(qx, 0.62, qz), 0xffffff, { ao: false });
    nr('wood', new THREE.CylinderGeometry(0.008, 0.008, 0.48, 6), along(new V3(qx + 0.42, 0.705, qz + 0.3), new V3(qx + 0.1, 0.66, qz - 0.06)), 0x8a6a40, { grain: 'y' });
    nr('iron', lathe([[0, 0], [0.046, 0.002], [0.05, 0.07], [0.046, 0.07], [0.043, 0.007], [0, 0.005]], 14), M(qx + 0.07, 0.6, qz - 0.09), 0x7a5232);
    shadow(qx, qz + 0.05, 1.35, 0.85, 0.6); }
  /* ---- 磨刀台：桌面、四隻腳、橫撐，三塊磨刀石（粗、中、細）在木座上；保溫瓶、茶杯 ---- */
  { const gx = 1.6, gz = 0.6;
    a('wood', rbox(1.1, 0.06, 0.48, 0.012), M(gx, 0.51, gz), 0x6a4a2c, { grain: 'x' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a('wood', rbox(0.06, 0.38, 0.06, 0.008), M(gx + sx * 0.46, FY + 0.185, gz + sz * 0.18, sz * 0.05, 0, -sx * 0.05), 0x4a3220, { grain: 'y' });
    for (const sz of [-1, 1]) a('wood', rbox(0.9, 0.04, 0.03, 0.006), M(gx, 0.27, gz + sz * 0.18), 0x4a3220, { grain: 'x' });
    [[1.25, 0x7c8278, 0.055, 0.21, 0.07], [1.55, 0xb59a84, 0.042, 0.19, 0.062], [1.85, 0xd6ccb4, 0.03, 0.17, 0.055]].forEach(([x, c, h, w, d], k) => { const ry = rr(-0.12, 0.12); a('wood', rbox(w + 0.04, 0.03, d + 0.025, 0.006), M(x, 0.555, gz, 0, ry, 0), 0x3a2618, { grain: 'x' }); const sg = rbox(w, h, d, 0.006, 2), P = sg.attributes.position; for (let i = 0; i < P.count; i++) { const px = P.getX(i), py = P.getY(i); if (py > 0) P.setY(i, py - 0.012 * (1 - Math.pow(2 * px / w, 2))); } sg.computeVertexNormals(); a('stone', sg, M(x, 0.57 + h / 2, gz, 0, ry, 0), c); dec.add(M(x, 0.542, gz + 0.02, -PI / 2, 0, rr(0, TAU)), w * 1.4, d * 2.2, [0, 0, 0.5, 1], [0.6, 0.6, 0.6, 0.45]); }); /* 磨凹的磨刀石、桌上的水漬 */
    nr('plastic', lathe([[0, 0], [0.044, 0], [0.046, 0.01], [0.046, 0.2], [0.04, 0.24], [0, 0.24]], 18), M(1.12, 0.54, 0.78), 0xa83228); nr('plastic', new THREE.CylinderGeometry(0.0475, 0.0475, 0.016, 20), M(1.12, 0.6, 0.78), 0xd8b040); nr('plastic', new THREE.TorusGeometry(0.055, 0.006, 6, 14, PI), M(1.12 + 0.03, 0.69, 0.78, 0, 0, -PI / 2), 0x2a2a2a); nr('plastic', new THREE.CylinderGeometry(0.038, 0.042, 0.05, 16), M(1.12, 0.805, 0.78), 0xe8e4da); /* 保溫瓶：紅色瓶身、金色腰帶、白蓋 */
    nr('plastic', lathe([[0, 0], [0.026, 0.001], [0.032, 0.012], [0.036, 0.06], [0.033, 0.06], [0.03, 0.014], [0, 0.008]], 14), M(1.25, 0.54, 0.8), 0xeeeee8);
    shadow(gx, gz, 1.35, 0.75, 0.5); }
  /* ---- 水桶（地上）：木條桶身、兩道箍、桶裡的水、提把 ---- */
  { const x = 2.05, z = 1.25; a('wood', new THREE.CylinderGeometry(0.15, 0.13, 0.28, 16, 1, true), M(x, FY + 0.14, z), 0x6a4a2c, { grain: 'y' });
    a('wood', new THREE.CircleGeometry(0.13, 16).rotateX(-PI / 2), M(x, FY + 0.01, z), 0x5a3e26);
    for (const y of [0.07, 0.22]) a('iron', new THREE.TorusGeometry(0.143 + y * 0.07, 0.006, 5, 24), M(x, FY + y, z, PI / 2, 0, 0), 0x2e2a26);
    a('water', new THREE.CircleGeometry(0.142, 16).rotateX(-PI / 2), M(x, FY + 0.23, z), 0xffffff, { ao: false });
    nr('iron', new THREE.TorusGeometry(0.15, 0.005, 5, 14, PI), M(x, FY + 0.28, z, 0, 0.6, 0), 0x3a3632);
    shadow(x, z, 0.5, 0.5, 0.55); }
  /* ---- 麻袋三個（兩個綁著、一個打開裝炭）＋炭箱和炭堆、靠牆的鏟子 ---- */
  { [[2.0, -0.72, 0.64, 0.2, 0, 0xb09868], [1.98, -0.2, 0.5, 0.17, 0, 0x8a7a5c], [1.62, -0.48, 0.46, 0.23, 1, 0xc4ac7c]].forEach(([x, z, h, r, open, c]) => {
      a('burlap', sackGeo(h, r, open), M(x, FY, z, rr(-0.06, 0.06), rr(0, TAU), rr(-0.06, 0.06)), c, { uv: 'native', us: TAU * r, vs: h });
      if (!open) a('burlap', new THREE.TorusGeometry(r * 0.34, 0.012, 6, 16), M(x, FY + h * 0.89, z, PI / 2, 0, 0), 0x8a7450, { uv: 'native', us: 0.4, vs: 0.05 });
      else for (let k = 0; k < 24; k++) nr('coal', lump(), M(x + rr(-0.15, 0.15), FY + h * 0.95 + rr(0, 0.05), z + rr(-0.15, 0.15), rr(0, TAU), rr(0, TAU), 0, rr(0.03, 0.05)), [0x242220, 0x1a1816, 0x2c2a27][k % 3], { ao: false });
      shadow(x, z, r * 3.2, r * 3.2, 0.6); }); }
  { const cx = -0.35, cz = -1.32;
    for (const s of [-1, 1]) { a('wood', rbox(0.56, 0.22, 0.03, 0.006), M(cx, FY + 0.11, cz + s * 0.2), 0x5a3e26, { grain: 'x' }); a('wood', rbox(0.03, 0.22, 0.4, 0.006), M(cx + s * 0.265, FY + 0.11, cz), 0x5a3e26, { grain: 'z' }); }
    for (let k = 0; k < 46; k++) { const u = rr(-1, 1), w = rr(-1, 1), hgt = Math.max(0, 1 - u * u * 0.8 - w * w * 0.8); nr('coal', lump(), M(cx + u * 0.22, FY + 0.06 + hgt * 0.16 + rr(0, 0.03), cz + w * 0.15, rr(0, TAU), rr(0, TAU), 0, rr(0.03, 0.05), rr(0.022, 0.04), rr(0.03, 0.05)), [0x242220, 0x1a1816, 0x2c2a27][k % 3], { ao: false }); }
    const s0 = new V3(0.05, 0.36, -1.0), s1 = new V3(0.12, 1.05, -1.8); nr('wood', new THREE.CylinderGeometry(0.016, 0.018, s0.distanceTo(s1), 8), along(s0, s1), 0x8a6438, { grain: 'y' });
    const d = s1.clone().sub(s0).normalize(); nr('iron', rbox(0.2, 0.25, 0.006, 0.004), along(s0.clone().addScaledVector(d, -0.13), s0.clone().addScaledVector(d, 0.0)).multiply(M(0, 0, 0, 0, 0, 0, 1, 0.52, 1)), 0x4a4644);
    shadow(cx, cz, 0.85, 0.65, 0.55); scatter(cx + 0.1, cz + 0.35, 0.9, 0.6, 0.9); }
  /* ---- 紅色塑膠椅、滅火器 ---- */
  { const x = 1.0, z = 1.15; a('plastic', rbox(0.29, 0.025, 0.29, 0.03, 2), M(x, FY + 0.43, z), 0xb82a26, { ao: false });
    for (const s of [0, 1, 2, 3]) a('plastic', rbox(0.27, 0.05, 0.012, 0.005), M(x + [0, 0.13, 0, -0.13][s], FY + 0.395, z + [0.13, 0, -0.13, 0][s], 0, s % 2 ? PI / 2 : 0, 0), 0xa82422); /* 椅面下的裙邊 */
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a('plastic', new THREE.CylinderGeometry(0.022, 0.03, 0.42, 4, 1), M(x + sx * 0.115, FY + 0.21, z + sz * 0.115, sz * 0.09, PI / 4, -sx * 0.09), 0xa82422);
    for (const s of [0, 1, 2, 3]) a('plastic', rbox(0.26, 0.016, 0.012, 0.004), M(x + [0, 0.135, 0, -0.135][s], FY + 0.08, z + [0.135, 0, -0.135, 0][s], 0, s % 2 ? PI / 2 : 0, 0), 0xa82422); /* 下面的橫撐 */
    nr('iron', new THREE.CylinderGeometry(0.03, 0.03, 0.002, 12), M(x, FY + 0.446, z), 0x0a0a0a, { ao: false }); shadow(x, z, 0.5, 0.5, 0.35); }
  { const x = -2.05, z = 1.55; a('plastic', new THREE.CylinderGeometry(0.075, 0.075, 0.42, 16), M(x, FY + 0.21, z), 0xb02020); a('plastic', new THREE.CylinderGeometry(0.03, 0.075, 0.06, 16), M(x, FY + 0.45, z), 0xb02020);
    nr('plastic', new THREE.CylinderGeometry(0.0765, 0.0765, 0.14, 16, 1, true, -0.9, 1.8), M(x, FY + 0.24, z), 0xe8e4da); nr('plastic', new THREE.CylinderGeometry(0.0767, 0.0767, 0.03, 16, 1, true, -0.9, 1.8), M(x, FY + 0.29, z), 0x2a5aa0); /* 標籤 */
    nr('iron', new THREE.CylinderGeometry(0.016, 0.016, 0.01, 12), M(x - 0.022, FY + 0.51, z + 0.012, PI / 2, 0, 0), 0xe8e8e0); nr('iron', new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), M(x - 0.022, FY + 0.51, z + 0.006, PI / 2, 0, 0), 0x2a2a2a); /* 壓力錶 */
    nr('iron', rbox(0.03, 0.06, 0.03, 0.005), M(x, FY + 0.5, z), 0x3a3a3a); nr('iron', rbox(0.1, 0.012, 0.02, 0.004), M(x + 0.03, FY + 0.53, z, 0, 0, -0.2), 0x2a2a2a);
    nr('iron', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(x + 0.02, FY + 0.5, z + 0.02), new V3(x + 0.07, FY + 0.45, z + 0.06), new V3(x + 0.085, FY + 0.25, z + 0.04)]), 10, 0.008, 6), null, 0x151515);
    shadow(x, z, 0.4, 0.4, 0.55); }

  /* ---- 招牌、門簾、春聯、月曆、燈籠、吊燈 ---- */
  a('wood', rbox(2.1, 0.5, 0.06, 0.012), M(0, 2.42, 1.91), 0x3a2614, { grain: 'x' });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.42), new THREE.MeshLambertMaterial({ map: opt.signTex('岳家鍛刀', '日輪刀　只鑄有緣人', 1024, 220, '#3a2414', '#f0d8a0') })); sign.position.set(0, 2.42, 1.942); g.add(sign);
  { const nt = opt.signTex('刀', null, 256, 256, '#1d2946', '#f2efe4'); nt.wrapS = THREE.ClampToEdgeWrapping; const ng = new THREE.PlaneGeometry(0.46, 0.62, 6, 6), P = ng.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), t = (0.31 - y) / 0.62; P.setZ(i, (0.03 * Math.sin(x * 20 + y * 2) + 0.012 * Math.sin(x * 47)) * t + 0.035 * t * t); P.setX(i, x * (1 - 0.06 * (1 - t))); } ng.computeVertexNormals();
    const nm = new THREE.MeshLambertMaterial({ map: nt, side: THREE.DoubleSide }); for (const x of [-1.86, -1.38]) { const n = new THREE.Mesh(ng, nm); n.position.set(x, 1.85, 1.84); n.rotation.set(-0.04, x < -1.5 ? 0.06 : -0.05, 0); g.add(n); }
    a('wood', new THREE.CylinderGeometry(0.015, 0.015, 1.25, 8), M(-1.62, 2.17, 1.84, 0, 0, PI / 2), 0x9a8a50, { grain: 'x' });
    for (const x of [-2.15, -1.1]) a('iron', new THREE.CylinderGeometry(0.004, 0.004, 0.42, 4), M(x + (x < -2 ? 0.05 : -0.05), 2.38, 1.84), 0x2a2622); }
  { const pq = new Quads(); pq.add(WALL(-2.25, 1.45, 1.872), 0.12, 0.95, [0, 0, 96 / 512, 1], [1, 1, 1, 1]); pq.add(WALL(2.25, 1.45, 1.872), 0.12, 0.95, [104 / 512, 0, 200 / 512, 1], [1, 1, 1, 1]);
    pq.add(WALL(-0.42, 2.05, -1.832), 0.3, 0.405, [216 / 512, 112 / 512, 1, 1], [1, 1, 1, 1]); const pg = pq.geo(); pg.deleteAttribute('color'); pg.computeVertexNormals(); const pm = new THREE.Mesh(pg, MT.paper); pm.receiveShadow = true; g.add(pm);
    nr('iron', new THREE.CylinderGeometry(0.005, 0.005, 0.012, 6), M(-0.42, 2.24, -1.826, PI / 2, 0, 0), 0x2a2622); }
  /* 紅燈籠（前樑右邊） */
  { const lx = 2.0, ly = 2.15, lz = 1.72, pts = []; for (let k = 0; k <= 16; k++) { const t = k / 16, r = 0.17 * Math.sin(PI * (0.08 + 0.84 * t)) * (1 + 0.025 * Math.cos(t * PI * 22)); pts.push([Math.max(0.05, r), -0.21 + 0.42 * t]); }
    const lan = new THREE.Mesh(lathe(pts, 24), MT.lan); lan.position.set(lx, ly, lz); g.add(lan);
    for (const s of [-1, 1]) a('iron', new THREE.CylinderGeometry(0.06, 0.07, 0.035, 16), M(lx, ly + s * 0.215, lz), 0x6a4a1e);
    a('iron', new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), M(lx, 2.47, lz), 0x2a2622); for (let k = 0; k < 14; k++) { const t = k / 14 * TAU, r = 0.012 + 0.008 * (k % 2); a('iron', new THREE.CylinderGeometry(0.0014, 0.0014, 0.15 + 0.02 * (k % 3), 3), M(lx + Math.cos(t) * r, ly - 0.32, lz + Math.sin(t) * r, Math.sin(t) * 0.12, 0, -Math.cos(t) * 0.12), 0xb8241c); } a('iron', new THREE.CylinderGeometry(0.014, 0.01, 0.035, 10), M(lx, ly - 0.235, lz), 0xd8a030); /* 流蘇：一束紅線、金色的結 */
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow, color: 0xff5a28, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false })); sp.position.set(lx, ly, lz); sp.scale.setScalar(1.6); g.add(sp); MT.lanSpr = sp; glL.add(WALL(lx + 0.25, ly - 0.1, 1.79), 0.9, 1.3, [0, 0, 1, 1], [0.9, 0.22, 0.12, 1]); glL.add(FLAT(lx - 0.1, 0.152, lz - 0.2), 1.6, 1.4, [0, 0, 1, 1], [0.7, 0.2, 0.1, 1]); }
  /* 吊燈：電線、綠色琺瑯燈罩、燈泡；晚上照亮地板和後牆 */
  { const lx = 0.55, lz = 0.15, ly = 2.3; a('iron', new THREE.CylinderGeometry(0.004, 0.004, yr(lz) - ly - 0.1, 4), M(lx, (yr(lz) + ly + 0.1) / 2, lz), 0x1a1a1a);
    a('iron', lathe([[0.02, 0.0], [0.05, -0.02], [0.12, -0.1], [0.16, -0.14], [0.165, -0.15]], 20), M(lx, ly + 0.08, lz), 0x2f5a3a);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), MT.bulb); bulb.position.set(lx, ly - 0.02, lz); g.add(bulb);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow, color: 0xffe0a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false })); sp.position.set(lx, ly - 0.05, lz); sp.scale.setScalar(1.3); g.add(sp); MT.lampSpr = sp;
    glL.add(FLAT(lx, 0.15, lz), 3.2, 3.2, [0, 0, 1, 1], [1, 0.82, 0.55, 1]); glL.add(WALL(lx, 1.5, -1.83), 2.6, 1.9, [0, 0, 1, 1], [0.55, 0.45, 0.3, 1]); glL.add(FLAT(lx - 0.3, 0.02, 2.9), 5.6, 2.8, [0, 0, 1, 1], [0.75, 0.55, 0.32, 1]); } /* 晚上攤子的燈照到前面的人行道 */
  /* 爐火、燒紅的鐵條的光暈（白天也看得到一點） */
  const fsp = (x, y, z, sc, c) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3, fog: false })); sp.position.set(x, y, z); sp.scale.setScalar(sc); g.add(sp); return sp; };
  MT.fireSpr = [fsp(FX, 1.12, -1.25, 0.9, 0xff6a20), fsp(FX, FY + 0.32, -0.75, 0.75, 0xff5a18)];
  MT.flames = []; for (let k = 0; k < 4; k++) { const sp = fsp(FX + [-0.12, 0.05, 0.14, -0.02][k], 1.13, -1.25 + [0.03, -0.06, 0.04, 0.08][k], 0.12, [0xffa040, 0xff7a20, 0xffc060, 0xff8a30][k]); sp.scale.set(0.09, 0.16, 1); sp.userData.k = k; MT.flames.push(sp); } if (MT.barAt) MT.fireSpr.push(fsp(MT.barAt.x, MT.barAt.y, MT.barAt.z, 0.45, 0xff8a30));
  /* 人行道上的立牌（兩片板子、上面鉸鍊、黑板寫字）＋攤子旁邊堆的木柴 */
  { const sx = -2.85, sz = 2.55, ry = 0.35, base = M(sx, 0, sz, 0, ry, 0), bt = opt.signTex('磨刀', '打刀・修菜刀・剪刀', 256, 384, '#1e2a22', '#ece6d4');
    const bm = new THREE.MeshLambertMaterial({ map: bt });
    for (const k of [-1, 1]) { const tilt = M(0, 0.86, 0, k * 0.17, 0, 0), pm = base.clone().multiply(tilt); a('wood', rbox(0.56, 0.86, 0.025, 0.006), pm.clone().multiply(M(0, -0.43, k * 0.014)), 0x6a4a2c, { grain: 'y' });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.72), bm); pl.applyMatrix4(pm.clone().multiply(M(0, -0.45, k * 0.028, 0, k > 0 ? 0 : PI, 0))); g.add(pl); }
    nr('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), base.clone().multiply(M(0, 0.86, 0, 0, 0, PI / 2)), 0x3a3632);
    shadow(sx, sz, 0.9, 0.7, 0.5, 0.012, ry); }
  { const wx = 2.75, wz = -1.0; let k = 0; for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) { const x = wx, y = 0.07 + row * 0.12, z = wz - 0.18 * (3 - row) / 2 + i * 0.18 + rr(-0.01, 0.01), L = rr(0.5, 0.6), r = rr(0.05, 0.065);
      a('bark', new THREE.CylinderGeometry(r, r * 1.04, L, 10, 1, true), M(x + rr(-0.03, 0.03), y, z, 0, 0, PI / 2), 0xd8ccc0, { uv: 'native', us: 0.4, vs: 0.6 });
      for (const s of [-1, 1]) a('endgrain', new THREE.CircleGeometry(r, 10).rotateZ(PI / 2).rotateY(s * PI / 2), M(x + s * L / 2, y, z), 0xffffff, { uv: 'native', ou: 0, ov: 0, ao: false }); k++; }
    shadow(wx, wz, 0.9, 0.9, 0.55, 0.012); }
  { const rz = 1.86, ry = 2.08; a('wood', rbox(0.95, 0.04, 0.04, 0.008), M(1.3, ry + 0.06, rz), 0x4a3220, { grain: 'x' }); for (const [x, top] of [[0.9, 2.22], [1.72, 2.58]]) nr('iron', rbox(0.016, top - ry - 0.06, 0.016, 0.004), M(x, (top + ry + 0.06) / 2, rz), 0x2a2624);
    const knife = (x, kind) => { const hk = M(x, ry + 0.02, rz + 0.012); nr('iron', new THREE.TorusGeometry(0.012, 0.002, 4, 10), hk, 0x6a645c);
      if (kind === 'cleaver' || kind === 'chop') { const w = kind === 'cleaver' ? 0.1 : 0.085, h = kind === 'cleaver' ? 0.19 : 0.21; nr('steel', rbox(w, h, 0.004, 0.002), M(x, ry - 0.11, rz + 0.012), 0xc8c4bc); nr('steel', rbox(w, 0.02, 0.0045, 0.001), M(x, ry - 0.11 - h / 2 + 0.01, rz + 0.012), 0xf0eee8); a('wood', new THREE.CylinderGeometry(0.012, 0.014, 0.11, 8), M(x, ry - 0.11 + h / 2 + 0.055, rz + 0.012), 0x5a3a20, { grain: 'y' }); }
      else { const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12 * 2.4; pts.push(new V3(x + 0.09 * Math.sin(t) - 0.02, ry - 0.06 - 0.09 * (1 - Math.cos(t)) * 0.9, rz + 0.012)); } nr('steel', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.006, 4), null, 0xb8b4ac); a('wood', new THREE.CylinderGeometry(0.011, 0.013, 0.14, 8), M(x - 0.02, ry - 0.0, rz + 0.012), 0x6a4426, { grain: 'y' }); } };
    knife(1.0, 'cleaver'); knife(1.2, 'chop'); knife(1.4, 'cleaver'); knife(1.64, 'sickle'); /* 掛在右半邊，不擋住師父的臉 */
    const pt = opt.signTex('磨刀 每把 100', '剪刀 80・訂做另議', 384, 160, '#f2ead6', '#3a2414'), pb = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.21), new THREE.MeshLambertMaterial({ map: pt })); pb.position.set(-0.45, ry - 0.05, rz + 0.03); g.add(pb); a('wood', rbox(0.54, 0.25, 0.012, 0.004), M(-0.45, ry - 0.05, rz + 0.02), 0x3a2618, { grain: 'x' }); for (const x of [-0.65, -0.25]) nr('iron', new THREE.CylinderGeometry(0.0015, 0.0015, 0.06, 3), M(x, ry + 0.1, rz + 0.02), 0x2a2624); }
  /* 整個攤子底下（人行道上）柔和的暗影 */
  for (const [x, z] of [[-2.3, -1.9], [2.3, -1.9], [-2.3, 1.9], [2.3, 1.9], [0, -1.9], [0, 1.9], [-2.3, 0], [2.3, 0]]) shadow(x, z, 1.7, 1.7, 0.55, 0.012);
  for (const z of [-1.95, 1.95]) shadow(0, z, 5.0, 0.55, 0.65, 0.014); for (const x of [-2.4, 2.4]) shadow(x, 0, 0.55, 4.1, 0.65, 0.014); /* 平台邊和地面交界 */

  /* ---- 組起來 ---- */
  const BIG = { wood: 1, brick: 1, iron: 1, roof: 1, stone: 1, bark: 1, burlap: 1 }, GAIN = { wood: 1.4, iron: 1.25, bark: 1.15, burlap: 1.1 };
  for (const k in A.L) { const m = new THREE.Mesh(A.geo(k, ao, GAIN[k]), MT[k]); m.castShadow = !!BIG[k]; m.receiveShadow = k !== 'water'; g.add(m); }
  for (const k in N.L) { const m = new THREE.Mesh(N.geo(k, ao, GAIN[k]), MT[k]); m.receiveShadow = true; near.add(m); }
  const dm = new THREE.Mesh(dec.geo(), MT.decal); dm.renderOrder = 2; g.add(dm);
  const gh = new THREE.Mesh(glH.geo(), MT.glowH); gh.renderOrder = 3; g.add(gh);
  const gl = new THREE.Mesh(glL.geo(), MT.glowL); gl.renderOrder = 3; g.add(gl);
  let tris = 0; g.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return { g, near, coalM: MT.ember, lanM: MT.lan, glowH: MT.glowH, glowL: MT.glowL, lanSpr: MT.lanSpr, lampSpr: MT.lampSpr, fireSpr: MT.fireSpr, flames: MT.flames, tris: Math.round(tris) };
}
G.smithStall = { build, prep };
})();
