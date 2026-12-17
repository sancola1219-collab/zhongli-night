'use strict';
/* 中壢市區場景：道路格網、街區、地標、碰撞、小地圖底圖 */
(function () {
const W = G.world = {
  RX: [-300, -180, -60, 60, 180, 300],
  RZ: [-300, -180, -60, 60, 180, 300],
  HW: 8, LIM: 313, CELL: 32,
  colliders: [], grid: new Map(),
  shops: [], parkCars: [], parkScooters: [], policePark: [], rooms: [], busStops: [],
};
const RX = W.RX, RZ = W.RZ;

/* ---------- 碰撞 ---------- */
W.addCollider = function (x0, z0, x1, z1, h, thin) {
  const c = { x0, z0, x1, z1, h: h === undefined ? 10 : h, thin: !!thin };
  W.colliders.push(c);
  const S = W.CELL;
  for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++)
    for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
      const k = i * 1000 + j; let a = W.grid.get(k); if (!a) W.grid.set(k, a = []); a.push(c);
    }
  return c;
};
/* 圓形對所有 AABB 做推出；回傳碰撞法線或 null */
W.collide = function (p, r) {
  let hit = null; const S = W.CELL;
  const i0 = Math.floor((p.x - r) / S), i1 = Math.floor((p.x + r) / S), j0 = Math.floor((p.z - r) / S), j1 = Math.floor((p.z + r) / S);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = W.grid.get(i * 1000 + j); if (!a) continue;
    for (let k = 0; k < a.length; k++) {
      const c = a[k];
      const nx = p.x < c.x0 ? c.x0 : p.x > c.x1 ? c.x1 : p.x, nz = p.z < c.z0 ? c.z0 : p.z > c.z1 ? c.z1 : p.z;
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; hit = { x: dx / d, z: dz / d }; }
      else {
        const l = p.x - c.x0, rt = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rt, t, b);
        if (m === l) { p.x = c.x0 - r; hit = { x: -1, z: 0 }; }
        else if (m === rt) { p.x = c.x1 + r; hit = { x: 1, z: 0 }; }
        else if (m === t) { p.z = c.z0 - r; hit = { x: 0, z: -1 }; }
        else { p.z = c.z1 + r; hit = { x: 0, z: 1 }; }
      }
    }
  }
  const L = W.LIM;
  if (p.x < -L) { p.x = -L; hit = { x: 1, z: 0 }; } else if (p.x > L) { p.x = L; hit = { x: -1, z: 0 }; }
  if (p.z < -L) { p.z = -L; hit = { x: 0, z: 1 }; } else if (p.z > L) { p.z = L; hit = { x: 0, z: -1 }; }
  return hit;
};
/* 這個點在哪一間可以進去的店面／住家裡（沒有就回傳 null） */
W.roomAt = function (x, z) { const R = W.rooms; for (let i = 0; i < R.length; i++) { const r = R[i]; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return r; } return null; };
W.blocked = function (x, z, r) { const q = { x, z }; W.collide(q, r); return Math.abs(q.x - x) > 1e-4 || Math.abs(q.z - z) > 1e-4; };
/* 2D 視線：兩點之間是否被（夠高的）建物擋住 */
W.segHit = function (ax, az, bx, bz, low) {
  const dx = bx - ax, dz = bz - az;
  for (let k = 0; k < W.colliders.length; k++) {
    const c = W.colliders[k]; if ((!low && c.h < 2) || c.thin) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (ax < c.x0 || ax > c.x1) continue; }
    else { let a = (c.x0 - ax) / dx, b = (c.x1 - ax) / dx; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (az < c.z0 || az > c.z1) continue; }
    else { let a = (c.z0 - az) / dz, b = (c.z1 - az) / dz; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    return true;
  }
  return false;
};
/* 3D 射線：回傳最近命中距離（沒中就回傳 maxT） */
W.rayHit = function (ox, oy, oz, dx, dy, dz, maxT, skipThin) {
  let best = maxT;
  if (dy < -1e-6) { const t = -oy / dy; if (t > 0 && t < best) best = t; }
  for (let k = 0; k < W.colliders.length; k++) {
    const c = W.colliders[k]; if (skipThin && (c.thin || c.h < 1.5)) continue;
    let t0 = -1e9, t1 = 1e9, a, b, t;
    if (Math.abs(dx) < 1e-9) { if (ox < c.x0 || ox > c.x1) continue; }
    else { a = (c.x0 - ox) / dx; b = (c.x1 - ox) / dx; if (a > b) { t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dy) < 1e-9) { if (oy < 0 || oy > c.h) continue; }
    else { a = (0 - oy) / dy; b = (c.h - oy) / dy; if (a > b) { t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (oz < c.z0 || oz > c.z1) continue; }
    else { a = (c.z0 - oz) / dz; b = (c.z1 - oz) / dz; if (a > b) { t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (t0 > 0 && t0 < best) best = t0;
  }
  return best;
};
/* 是否壓到實心障礙（不含行道樹、柱子這類細小物體） */
W.hitsSolid = function (x, z, r) {
  if (Math.abs(x) > W.LIM || Math.abs(z) > W.LIM) return true;
  const S = W.CELL;
  for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++) for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) {
    const a = W.grid.get(i * 1000 + j); if (!a) continue;
    for (let k = 0; k < a.length; k++) {
      const c = a[k]; if (c.thin) continue;
      const nx = x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x, nz = z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z;
      if ((x - nx) * (x - nx) + (z - nz) * (z - nz) < r * r) return true;
    }
  }
  return false;
};
/* 行人導航格網（2m 一格）與 A* 尋路：讓警察、幫派能繞過建築物追人 */
W.buildNav = function () {
  const S = 2, N = 348, O = -348, g = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j * N + i] = W.hitsSolid(O + (i + 0.5) * S, O + (j + 0.5) * S, 0.75) ? 1 : 0;
  W.nav = { S, N, O, g, gs: new Float32Array(N * N), fs: new Float32Array(N * N), from: new Int32Array(N * N), seen: new Uint16Array(N * N), done: new Uint16Array(N * N), st: 0 };
};
W.findPath = function (ax, az, bx, bz, limit) {
  const nv = W.nav; if (!nv) return null;
  const S = nv.S, N = nv.N, O = nv.O, g = nv.g, gs = nv.gs, fs = nv.fs, from = nv.from, seen = nv.seen, done = nv.done;
  const ci = v => { const k = Math.floor((v - O) / S); return k < 0 ? 0 : k >= N ? N - 1 : k; };
  const near = (i, j) => {
    if (!g[j * N + i]) return j * N + i;
    for (let r = 1; r < 7; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < N && b < N && !g[b * N + a]) return b * N + a;
    }
    return -1;
  };
  const start = near(ci(ax), ci(az)), goal = near(ci(bx), ci(bz));
  if (start < 0 || goal < 0) return null;
  if (++nv.st > 60000) { seen.fill(0); done.fill(0); nv.st = 1; }
  const st = nv.st, gi = goal % N, gj = (goal - gi) / N;
  const H = k => { const i = k % N, dx = Math.abs(i - gi), dz = Math.abs((k - i) / N - gj); return dx + dz - 0.586 * Math.min(dx, dz); };
  const heap = [];
  const push = k => { heap.push(k); let c = heap.length - 1; while (c > 0) { const q = (c - 1) >> 1; if (fs[heap[q]] <= fs[heap[c]]) break; const t = heap[q]; heap[q] = heap[c]; heap[c] = t; c = q; } };
  const pop = () => {
    const top = heap[0], lastK = heap.pop();
    if (heap.length) {
      heap[0] = lastK; let c = 0;
      for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && fs[heap[l]] < fs[heap[m]]) m = l; if (r < heap.length && fs[heap[r]] < fs[heap[m]]) m = r; if (m === c) break; const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m; }
    }
    return top;
  };
  gs[start] = 0; fs[start] = H(start); from[start] = -1; seen[start] = st; push(start);
  let n = 0, ok = false; limit = limit || 8000;
  while (heap.length && n++ < limit) {
    const k = pop(); if (done[k] === st) continue; done[k] = st;
    if (k === goal) { ok = true; break; }
    const i = k % N, j = (k - i) / N;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue;
      const q = b * N + a; if (g[q] || done[q] === st) continue;
      if (di && dj && (g[j * N + a] || g[b * N + i])) continue; // 不斜切牆角
      const ng = gs[k] + (di && dj ? 1.414 : 1);
      if (seen[q] !== st || ng < gs[q]) { gs[q] = ng; fs[q] = ng + H(q); from[q] = k; seen[q] = st; push(q); }
    }
  }
  if (!ok) return null;
  const path = [];
  for (let k = goal; k !== -1; k = from[k]) { const i = k % N; path.push([O + (i + 0.5) * S, O + ((k - i) / N + 0.5) * S]); }
  path.reverse(); path.push([bx, bz]);
  return path;
};
function onRoad(v) { for (let i = 0; i < 6; i++) if (Math.abs(v - RX[i]) < 8) return true; return false; }
W.onRoad = function (x, z) { if (Math.abs(x) > 308 || Math.abs(z) > 308) return false; return onRoad(x) || onRoad(z); };
W.groundY = function (x, z) { return W.onRoad(x, z) ? 0 : 0.12; };

/* ---------- 區域名稱 ---------- */
const AREA = [
  ['老街溪河濱', '鐵皮倉庫區', '龍岡住宅區', '中壢大學', '內壢住宅區'],
  ['老街溪河濱', '中壢醫院', '中正路商圈', '中壢分局', '元化路商圈'],
  ['老街溪河濱', '中平商圈', '仁海宮', '中壢百貨', '中壢藝術公園'],
  ['老街溪河濱', '中壢觀光夜市', '新明商圈', '修車廠街', '興國住宅區'],
  ['老街溪河濱', '站前西區', '站前商圈', '站前東區', '後站住宅區'],
];
W.areaName = function (x, z) {
  if (z > 306 && Math.abs(x) < 60) return '中壢車站';
  let i = -1, j = -1;
  for (let k = 0; k < 5; k++) { if (x >= RX[k] && x < RX[k + 1]) i = k; if (z >= RZ[k] && z < RZ[k + 1]) j = k; }
  if (i < 0 || j < 0) return '中壢市區外圍';
  return AREA[j][i];
};

/* ---------- 貼圖 ---------- */
const FONT = '"Microsoft JhengHei","PingFang TC","Noto Sans TC","Heiti TC",sans-serif';
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4; t.encoding = THREE.sRGBEncoding;
  return t;
}
function fitText(c, text, cx, cy, maxW, maxH) {
  let fs = maxH; c.font = '900 ' + fs + 'px ' + FONT;
  const mw = c.measureText(text).width;
  if (mw > maxW) { fs = fs * maxW / mw; c.font = '900 ' + fs + 'px ' + FONT; }
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cx, cy + fs * 0.05);
}
W.FONT = FONT;
function speckle(x, w, h, amp) {
  const id = x.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(id, 0, 0);
}
/* 地面貼圖：柏油（碎石、裂縫、補丁、油漬）、紅磚人行道、廣場石板、草地 */
function groundTex(kind) {
  const S = (kind === 'asphalt' || kind === 'pavers') ? 512 : 256;
  return canvasTex(S, S, (x) => {
    const blot = (cx, cy, r, c) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
    if (kind === 'asphalt') {
      x.fillStyle = '#3b3c41'; x.fillRect(0, 0, S, S); speckle(x, S, S, 36);
      for (let i = 0; i < 1400; i++) { const g = 78 + Math.random() * 70 | 0; x.fillStyle = 'rgba(' + g + ',' + g + ',' + (g + 5) + ',0.55)'; x.fillRect(Math.random() * S, Math.random() * S, 1.6, 1.6); } // 碎石
      for (let i = 0; i < 10; i++) blot(80 + Math.random() * (S - 160), 80 + Math.random() * (S - 160), 22 + Math.random() * 50, Math.random() < 0.6 ? 'rgba(16,16,18,0.3)' : 'rgba(96,96,100,0.14)');   // 油漬與磨亮處
      x.fillStyle = 'rgba(24,24,27,0.26)'; x.fillRect(70, 290, 170, 120); x.fillStyle = 'rgba(78,78,82,0.16)'; x.fillRect(320, 60, 120, 170);                                              // 補過的柏油
      x.strokeStyle = 'rgba(12,12,14,0.5)'; x.lineWidth = 1.3;
      for (let i = 0; i < 9; i++) { x.beginPath(); let px = 40 + Math.random() * (S - 80), py = 40 + Math.random() * (S - 80); x.moveTo(px, py); for (let k = 0; k < 7; k++) { px += (Math.random() - 0.5) * 70; py += (Math.random() - 0.5) * 70; x.lineTo(px, py); } x.stroke(); } // 裂縫
      x.strokeStyle = 'rgba(8,8,10,0.6)'; x.lineWidth = 3.2; x.beginPath(); x.moveTo(250, 120); x.bezierCurveTo(300, 200, 220, 280, 290, 380); x.stroke();                                    // 填縫膠
    } else if (kind === 'pavers') {
      x.fillStyle = '#5a4038'; x.fillRect(0, 0, S, S);
      for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) {
        const gray = Math.random() < 0.1, X = c * 64 + (r % 2) * 32 + 2, Y = r * 32 + 2, R0 = 146 + Math.random() * 34 | 0, G0 = 82 + Math.random() * 24 | 0, B0 = 64 + Math.random() * 20 | 0;
        x.fillStyle = gray ? '#8f8a84' : 'rgb(' + R0 + ',' + G0 + ',' + B0 + ')'; x.fillRect(X, Y, 60, 28);
        x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(X, Y, 60, 2); x.fillRect(X, Y, 2, 28);       // 受光的邊
        x.fillStyle = 'rgba(0,0,0,0.16)'; x.fillRect(X, Y + 26, 60, 2); x.fillRect(X + 58, Y, 2, 28);  // 背光的邊
      }
      for (let i = 0; i < 7; i++) blot(60 + Math.random() * (S - 120), 60 + Math.random() * (S - 120), 20 + Math.random() * 40, 'rgba(30,26,22,0.22)');  // 髒污
      for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(70,96,54,0.35)'; x.fillRect((Math.random() * 8 | 0) * 64 + Math.random() * 6, Math.random() * S, 3, 2 + Math.random() * 5); }   // 縫裡的青苔
      speckle(x, S, S, 16);
    } else if (kind === 'stone') {
      x.fillStyle = '#8d877c'; x.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const g = 150 + Math.random() * 26 | 0; x.fillStyle = 'rgb(' + g + ',' + (g - 5) + ',' + (g - 14) + ')'; x.fillRect(c * 64 + 1, r * 64 + 1, 62, 62); x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(c * 64 + 1, r * 64 + 1, 62, 2); }
      speckle(x, 256, 256, 14);
    } else {
      x.fillStyle = '#4c7a3a'; x.fillRect(0, 0, 256, 256); speckle(x, 256, 256, 38);
      for (let i = 0; i < 520; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(96,150,62,0.5)' : 'rgba(46,92,38,0.5)'; x.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 3 + Math.random() * 3); }
      for (let i = 0; i < 16; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(250,240,170,0.8)' : 'rgba(255,255,255,0.75)'; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }   // 小花
    }
  }, true);
}
/* 路面標字圖集：4x2 格（直行、左轉＋直行、直行＋右轉、慢 ／ 機車待轉(佔兩格)、停、斜線） */
function decalTex() {
  return canvasTex(512, 256, (x) => {
    x.clearRect(0, 0, 512, 256); x.fillStyle = '#f2f2f2'; x.strokeStyle = '#f2f2f2';
    const arrow = (cx, cy, dir) => {
      x.save(); x.translate(cx, cy); x.fillRect(-7, -10, 14, 62);
      if (dir === 0) { x.beginPath(); x.moveTo(0, -58); x.lineTo(24, -8); x.lineTo(-24, -8); x.closePath(); x.fill(); }
      else { x.fillRect(dir > 0 ? -7 : -34, -24, 41, 14); x.beginPath(); x.moveTo(dir * 56, -17); x.lineTo(dir * 28, -44); x.lineTo(dir * 28, 10); x.closePath(); x.fill(); }
      x.restore();
    };
    arrow(64, 64, 0);
    arrow(128 + 86, 64, 0); arrow(128 + 60, 64, -1);
    arrow(256 + 42, 64, 0); arrow(256 + 68, 64, 1);
    x.font = '900 104px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('慢', 448, 68);
    x.lineWidth = 8; x.strokeRect(10, 138, 236, 108); x.font = '900 44px ' + FONT; x.fillText('機車待轉', 128, 194);
    x.font = '900 104px ' + FONT; x.fillText('停', 320, 196);
    x.save(); x.beginPath(); x.rect(384, 128, 128, 128); x.clip(); x.lineWidth = 9;
    for (let i = -128; i < 128; i += 26) { x.beginPath(); x.moveTo(384 + i, 256); x.lineTo(384 + i + 128, 128); x.stroke(); }
    x.restore();
  }, false);
}
/* 公寓外牆：4x4 格窗戶（每格 4m×3.2m）。kind 決定牆面材質；每扇窗隨機配窗簾、百葉、鐵窗、冷氣、盆栽。lit=true 產生夜間亮燈圖 */
function facadeTex(base, glass, lit, kind, bare) { // bare：只要牆，不畫窗戶（門旁邊那段實牆用，lootdoor.js）
  const S = lit ? 512 : 1024;
  return canvasTex(S, S, (x) => {
    x.save(); x.scale(S / 512, S / 512); // 以下都用 512 單位作畫（128 單位＝一格）
    if (lit) { x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); }
    else {
      x.fillStyle = base; x.fillRect(0, 0, 512, 512);
      const pat = (pw, ph, draw) => { const c = document.createElement('canvas'); c.width = pw * 4; c.height = ph * 4; const q = c.getContext('2d'); q.scale(4, 4); draw(q); const p = x.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix().scale(0.25, 0.25)); x.fillStyle = p; x.fillRect(0, 0, 512, 512); };
      if (kind === 5) pat(16, 8, q => { q.fillStyle = 'rgba(232,222,205,0.5)'; q.fillRect(0, 0, 16, 0.8); q.fillRect(0, 4, 16, 0.8); q.fillRect(0, 0, 0.8, 4); q.fillRect(8, 4, 0.8, 4); q.fillStyle = 'rgba(0,0,0,0.1)'; q.fillRect(1, 1, 6, 2.6); q.fillRect(10, 5, 5, 2.6); });         // 紅磚
      else if (kind === 6) pat(32, 32, q => { q.fillStyle = 'rgba(0,0,0,0.28)'; q.fillRect(0, 0, 32, 0.8); q.fillRect(0, 0, 0.8, 32); q.fillStyle = 'rgba(255,255,255,0.1)'; q.fillRect(0, 0.8, 32, 0.6); q.fillRect(0.8, 0, 0.6, 32); });                                          // 金屬板
      else if (kind === 1 || kind === 3) pat(64, 64, q => { q.fillStyle = 'rgba(0,0,0,0.12)'; q.fillRect(0, 0, 64, 0.7); q.fillRect(0, 0, 0.7, 64); for (let i = 0; i < 260; i++) { q.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'; q.fillRect(Math.random() * 64, Math.random() * 64, 0.7, 0.7); } }); // 洗石子／油漆
      else pat(12, 6, q => { q.fillStyle = 'rgba(0,0,0,0.1)'; q.fillRect(0, 0, 12, 0.5); q.fillRect(0, 3, 12, 0.5); q.fillRect(0, 0, 0.5, 3); q.fillRect(6, 3, 0.5, 3); q.fillStyle = 'rgba(255,255,255,0.07)'; q.fillRect(1, 0.8, 4, 1.8); q.fillStyle = 'rgba(0,0,0,0.05)'; q.fillRect(7.5, 3.8, 3.5, 1.8); }); // 小口磚
      for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(30,30,20,' + (0.03 + Math.random() * 0.07) + ')'; x.fillRect(Math.random() * 512, Math.random() * 512, 1.5 + Math.random() * 5, 30 + Math.random() * 110); }   // 雨水垂流的髒痕
      for (let r = 0; r < 4; r++) { // 樓板線
        x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(0, r * 128 + 123, 512, 5); x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(0, r * 128 + 120, 512, 3);
        const g = x.createLinearGradient(0, r * 128, 0, r * 128 + 16); g.addColorStop(0, 'rgba(0,0,0,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, r * 128, 512, 16);
      }
      x.fillStyle = 'rgba(60,60,60,0.5)'; x.fillRect(3, 0, 3, 512); x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(6, 0, 1, 512);   // 排水管
    }
    const CUR = ['rgba(232,222,200,0.86)', 'rgba(186,204,222,0.84)', 'rgba(224,192,192,0.84)', 'rgba(202,222,192,0.84)', 'rgba(240,236,226,0.9)', 'rgba(150,120,100,0.86)'];
    if (!bare) for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const X = c * 128, Y = r * 128, q = Math.random(), q2 = Math.random(), q3 = Math.random();
      if (lit) {
        if (q < 0.44) {
          x.globalAlpha = 0.5 + Math.random() * 0.5; x.fillStyle = U.pick(['#ffd98a', '#ffe9b8', '#ffc76a', '#fff2cf', '#ffe2a0']); x.fillRect(X + 21, Y + 23, 86, 62); x.globalAlpha = 1;
          x.fillStyle = 'rgba(0,0,0,0.4)'; if (q2 < 0.5) x.fillRect(X + 21, Y + 23, 20 + q3 * 26, 62); if (q2 > 0.7) x.fillRect(X + 85, Y + 23, 22, 62);
          x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(X + 63, Y + 23, 2.4, 62);
          if (q3 < 0.3) { x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(X + 48 + q2 * 30, Y + 52, 12, 33); }                       // 窗邊的人影
        } else if (q < 0.53) { x.fillStyle = 'rgba(140,190,255,0.7)'; x.fillRect(X + 21, Y + 23, 86, 62); x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(X + 63, Y + 23, 2.4, 62); }
        continue;
      }
      const dark = kind === 6 || q3 < 0.3, fr = dark ? '#4a4640' : '#eceae4';
      x.fillStyle = 'rgba(0,0,0,0.26)'; x.fillRect(X + 15, Y + 87, 98, 5);                                                        // 窗台陰影
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(X + 110, Y + 20, 3, 70);
      x.fillStyle = fr; x.fillRect(X + 18, Y + 20, 92, 68);
      x.fillStyle = glass; x.fillRect(X + 21, Y + 23, 86, 62);
      if (q < 0.3) { // 兩側窗簾
        const cc = U.pick(CUR), wl = 14 + q2 * 22, wr2 = 10 + q3 * 16;
        x.fillStyle = cc; x.fillRect(X + 21, Y + 23, wl, 62); x.fillRect(X + 107 - wr2, Y + 23, wr2, 62);
        x.fillStyle = 'rgba(0,0,0,0.1)'; for (let i = 3; i < wl; i += 4) x.fillRect(X + 21 + i, Y + 23, 1, 62); for (let i = 3; i < wr2; i += 4) x.fillRect(X + 107 - wr2 + i, Y + 23, 1, 62);
      } else if (q < 0.42) { x.fillStyle = 'rgba(226,224,214,0.9)'; x.fillRect(X + 21, Y + 23, 86, 30 + q2 * 32); x.fillStyle = 'rgba(0,0,0,0.14)'; for (let i = 0; i < 30 + q2 * 32; i += 3) x.fillRect(X + 21, Y + 23 + i, 86, 1); } // 百葉窗
      else if (q < 0.5) { x.fillStyle = U.pick(CUR); x.fillRect(X + 21, Y + 23, 86, 62); x.fillStyle = 'rgba(0,0,0,0.08)'; for (let i = 4; i < 86; i += 6) x.fillRect(X + 21 + i, Y + 23, 1.2, 62); }                          // 全拉上的窗簾
      else if (q < 0.6) { x.fillStyle = 'rgba(255,236,180,0.3)'; x.fillRect(X + 21, Y + 23, 86, 62); }                                                                                                                            // 白天也開燈
      const gr = x.createLinearGradient(X + 21, Y + 23, X + 107, Y + 85);
      gr.addColorStop(0, 'rgba(255,255,255,0.3)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.02)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)');
      x.fillStyle = gr; x.fillRect(X + 21, Y + 23, 86, 62);
      x.fillStyle = fr;
      if (q2 < 0.3) { x.fillRect(X + 48.5, Y + 23, 2.4, 62); x.fillRect(X + 77, Y + 23, 2.4, 62); } else x.fillRect(X + 62.8, Y + 23, 2.6, 62);                 // 窗框直料
      if (q3 > 0.7) x.fillRect(X + 21, Y + 39, 86, 2.2);                                                                                                         // 氣窗橫料
      x.fillStyle = 'rgba(255,255,255,0.22)'; x.fillRect(X + 18, Y + 20, 92, 1.2); x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(X + 18, Y + 86.8, 92, 1.2);
      if (q2 > 0.76) { // 鐵窗
        x.strokeStyle = 'rgba(52,52,54,0.9)'; x.lineWidth = 1.1; x.strokeRect(X + 17, Y + 30, 94, 60);
        for (let i = 0; i <= 94; i += 7.8) { x.beginPath(); x.moveTo(X + 17 + i, Y + 30); x.lineTo(X + 17 + i, Y + 90); x.stroke(); }
        for (const yy of [48, 70]) { x.beginPath(); x.moveTo(X + 17, Y + yy); x.lineTo(X + 111, Y + yy); x.stroke(); }
        for (let i = 0; i < 3; i++) { x.fillStyle = '#9b5a34'; x.fillRect(X + 26 + i * 28 + q * 6, Y + 82, 9, 7); x.fillStyle = U.pick(['#3f8a3a', '#57a04a', '#2f7a3a']); x.beginPath(); x.arc(X + 30.5 + i * 28 + q * 6, Y + 78, 6.5, 0, TAU); x.fill(); } // 盆栽
      } else if (q2 > 0.56) { // 窗型冷氣＋滴水痕
        x.fillStyle = '#d6d4cc'; x.fillRect(X + 80, Y + 62, 27, 23); x.fillStyle = 'rgba(0,0,0,0.22)'; for (let i = 0; i < 6; i++) x.fillRect(X + 82, Y + 65 + i * 3.2, 23, 1.1);
        x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(X + 80, Y + 84, 27, 1.5); x.fillStyle = 'rgba(40,40,30,0.2)'; x.fillRect(X + 92, Y + 92, 4, 30);
      }
      if (q < 0.16) { x.fillStyle = 'rgba(40,40,30,0.17)'; x.fillRect(X + 28 + q2 * 50, Y + 92, 6, 30); }
    }
    x.restore();
  }, true);
}
/* 一樓店面圖集：8 種並排（每格 256px）。0 雜貨玻璃店面 1 鐵捲門 2 小吃 3 服飾 4 機車行 5 藥局診所 6 半開鐵捲門 7 手搖飲 */
function shopTex() {
  return canvasTex(2048, 256, (x) => {
    const T = (s, px, py, size, col, al) => { x.fillStyle = col; x.font = '900 ' + size + 'px ' + FONT; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.fillText(s, px, py); };
    const shutter = (X, y0, y1) => { x.fillStyle = '#9aa0a6'; x.fillRect(X + 10, y0, 236, y1 - y0); for (let y = y0 + 3; y < y1; y += 9) { x.fillStyle = 'rgba(0,0,0,0.24)'; x.fillRect(X + 10, y, 236, 2); x.fillStyle = 'rgba(255,255,255,0.2)'; x.fillRect(X + 10, y + 2, 236, 2); } };
    const glassDoor = (X, x0, x1) => { x.fillStyle = 'rgba(190,215,230,0.35)'; x.fillRect(X + x0, 60, x1 - x0, 188); x.strokeStyle = '#c9ccd0'; x.lineWidth = 5; x.strokeRect(X + x0, 60, x1 - x0, 188); x.fillStyle = '#c9ccd0'; x.fillRect(X + (x0 + x1) / 2 - 2.5, 60, 5, 188); x.fillStyle = '#6a6d72'; x.fillRect(X + (x0 + x1) / 2 - 12, 140, 5, 34); x.fillRect(X + (x0 + x1) / 2 + 7, 140, 5, 34); };
    const COLS = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ffffff', '#e67e22', '#9b59b6', '#1abc9c'];
    for (let k = 0; k < 8; k++) {
      const X = k * 256;
      x.fillStyle = '#34322f'; x.fillRect(X, 0, 256, 256);
      x.fillStyle = '#4a4744'; x.fillRect(X, 0, 256, 20); x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(X, 20, 256, 4);                         // 上緣的橫樑
      if (k === 0) { // 雜貨店：貨架、玻璃門、海報
        x.fillStyle = '#efe3c2'; x.fillRect(X + 10, 26, 236, 222);
        for (let s = 0; s < 4; s++) { x.fillStyle = '#b8a888'; x.fillRect(X + 10, 78 + s * 44, 236, 5); for (let i = 0; i < 13; i++) { x.fillStyle = U.pick(COLS); const h = 16 + Math.random() * 18; x.fillRect(X + 14 + i * 18, 78 + s * 44 - h, 13, h); } }
        x.fillStyle = 'rgba(40,60,80,0.3)'; x.fillRect(X + 10, 26, 236, 222); glassDoor(X, 84, 172);
        x.fillStyle = '#c0392b'; x.fillRect(X + 16, 96, 52, 70); T('特價', X + 42, 120, 22, '#fff'); T('99', X + 42, 148, 24, '#f1c40f');
        x.fillStyle = '#1e6fb8'; x.fillRect(X + 190, 100, 50, 60); T('冰品', X + 215, 130, 20, '#fff');
        x.fillStyle = '#c9ccd0'; x.fillRect(X + 10, 26, 236, 5); x.fillRect(X + 10, 243, 236, 5);
      } else if (k === 1) { // 鐵捲門：招租、塗鴉、信箱口
        shutter(X, 26, 250); // 住家車庫的鐵捲門：請勿停車的牌子（門牌掛在旁邊的門上）、信箱口、底部鏽痕、輪胎磨出的髒印（不貼招租，免得整條街都在出租）
        x.fillStyle = '#e8e6de'; x.fillRect(X + 190, 64, 44, 26); x.strokeStyle = '#b3201c'; x.lineWidth = 2; x.strokeRect(X + 192, 66, 40, 22); T('車庫門前', X + 212, 72, 8, '#b3201c'); T('請勿停車', X + 212, 82, 8, '#b3201c');
        x.fillStyle = '#2a2a2c'; x.fillRect(X + 106, 150, 44, 7); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(X + 106, 150, 44, 2);
        x.fillStyle = '#6a6d72'; x.fillRect(X + 120, 238, 16, 10); x.fillStyle = '#3a3b3e'; x.fillRect(X + 124, 241, 8, 5);
        const rust = x.createLinearGradient(0, 200, 0, 250); rust.addColorStop(0, 'rgba(120,70,30,0)'); rust.addColorStop(1, 'rgba(120,70,30,0.35)'); x.fillStyle = rust; x.fillRect(X + 10, 200, 236, 50);
        for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(40,40,40,' + (0.05 + Math.random() * 0.08) + ')'; x.fillRect(X + 20 + Math.random() * 200, 30 + Math.random() * 200, 2 + Math.random() * 3, 20 + Math.random() * 60); }
      } else if (k === 2) { // 小吃店：菜單燈箱、料理台、蒸籠、板凳
        x.fillStyle = '#2a2420'; x.fillRect(X + 10, 26, 236, 222);
        x.fillStyle = '#ffdf9a'; x.fillRect(X + 16, 32, 224, 44);
        for (let i = 0; i < 6; i++) { T(U.pick(['麵', '飯', '湯', '滷', '餃', '粄']), X + 36 + i * 37, 48, 20, '#b3122a'); T(String(U.randi(3, 12) * 10), X + 36 + i * 37, 66, 12, '#333'); }
        x.fillStyle = '#b8bcc2'; x.fillRect(X + 10, 168, 150, 80); x.fillStyle = '#8a8f96'; x.fillRect(X + 10, 168, 150, 8);
        for (let i = 0; i < 3; i++) { x.fillStyle = '#d8d0b8'; x.fillRect(X + 20 + i * 46, 138, 36, 30); x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(X + 20 + i * 46, 148, 36, 2); x.fillRect(X + 20 + i * 46, 158, 36, 2); }
        x.fillStyle = 'rgba(255,255,255,0.14)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(X + 40 + i * 24, 124 - (i % 2) * 10, 12, 0, TAU); x.fill(); }   // 蒸氣
        for (let i = 0; i < 2; i++) { x.fillStyle = '#c0392b'; x.fillRect(X + 176 + i * 34, 206, 24, 6); x.fillStyle = '#5a5d62'; x.fillRect(X + 180 + i * 34, 212, 3, 36); x.fillRect(X + 193 + i * 34, 212, 3, 36); }
        x.fillStyle = '#8a5a34'; x.fillRect(X + 170, 176, 76, 8);
      } else if (k === 3) { // 服飾店：櫥窗模特兒、衣架
        x.fillStyle = '#e8e2da'; x.fillRect(X + 10, 26, 236, 222);
        x.fillStyle = '#6a6d72'; x.fillRect(X + 16, 60, 110, 4);
        for (let i = 0; i < 7; i++) { x.fillStyle = U.pick(COLS); x.fillRect(X + 20 + i * 15, 66, 12, 46 + Math.random() * 20); }
        for (const mx of [166, 214]) { const cc = U.pick(COLS); x.fillStyle = '#d9c9b8'; x.beginPath(); x.arc(X + mx, 96, 11, 0, TAU); x.fill(); x.fillStyle = cc; x.fillRect(X + mx - 17, 110, 34, 58); x.fillStyle = '#34495e'; x.fillRect(X + mx - 14, 168, 12, 62); x.fillRect(X + mx + 2, 168, 12, 62); x.fillStyle = '#8a8f96'; x.fillRect(X + mx - 14, 232, 28, 5); }
        x.fillStyle = 'rgba(40,60,80,0.2)'; x.fillRect(X + 10, 26, 236, 222);
        x.fillStyle = '#e91e63'; x.fillRect(X + 22, 150, 86, 46); T('SALE', X + 65, 166, 24, '#fff'); T('全面 5 折', X + 65, 186, 13, '#fff');
        x.fillStyle = '#c9ccd0'; x.fillRect(X + 132, 26, 5, 222);
      } else if (k === 4) { // 機車行：輪胎、工具牆、機油
        x.fillStyle = '#1c1b1a'; x.fillRect(X + 10, 26, 236, 222);
        x.fillStyle = '#3a3835'; x.fillRect(X + 16, 34, 100, 70); for (let i = 0; i < 10; i++) { x.fillStyle = U.pick(['#c0392b', '#8a8f96', '#f1c40f', '#2980b9']); x.fillRect(X + 22 + (i % 5) * 19, 42 + Math.floor(i / 5) * 30, 5, 22); }
        for (let i = 0; i < 4; i++) { x.strokeStyle = '#0c0c0c'; x.lineWidth = 9; x.beginPath(); x.arc(X + 206, 222 - i * 15, 22, Math.PI, TAU); x.stroke(); }
        for (let i = 0; i < 6; i++) { x.fillStyle = U.pick(['#f1c40f', '#c0392b', '#2980b9', '#ecf0f1']); x.fillRect(X + 130 + i * 15, 60, 11, 26); } x.fillStyle = '#5a5d62'; x.fillRect(X + 126, 86, 96, 4);
        x.fillStyle = '#8a8f96'; x.fillRect(X + 40, 176, 70, 8); x.fillStyle = '#c0392b'; x.fillRect(X + 30, 150, 60, 28); x.fillStyle = '#0c0c0c'; x.beginPath(); x.arc(X + 36, 206, 22, 0, TAU); x.arc(X + 110, 206, 22, 0, TAU); x.fill(); x.fillStyle = '#6a6d72'; x.beginPath(); x.arc(X + 36, 206, 9, 0, TAU); x.arc(X + 110, 206, 9, 0, TAU); x.fill();
        x.fillStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.ellipse(X + 150, 244, 34, 5, 0, 0, TAU); x.fill();
      } else if (k === 5) { // 藥局／診所：白色貨架、綠十字
        x.fillStyle = '#f2f6f6'; x.fillRect(X + 10, 26, 236, 222);
        for (let s = 0; s < 5; s++) { x.fillStyle = '#c8d2d2'; x.fillRect(X + 10, 66 + s * 36, 236, 3); for (let i = 0; i < 16; i++) { x.fillStyle = U.pick(['#ffffff', '#d5f0e6', '#cfe3f5', '#f6d9d9', '#27ae60', '#2980b9']); x.fillRect(X + 14 + i * 14.5, 66 + s * 36 - 22, 10, 22); } }
        x.fillStyle = 'rgba(60,110,110,0.16)'; x.fillRect(X + 10, 26, 236, 222); glassDoor(X, 150, 240);
        x.fillStyle = '#1e8f4e'; x.fillRect(X + 28, 110, 70, 70); x.fillStyle = '#fff'; x.fillRect(X + 54, 122, 18, 46); x.fillRect(X + 40, 136, 46, 18);
        x.fillStyle = '#c9ccd0'; x.fillRect(X + 10, 26, 236, 5);
      } else if (k === 6) { // 半開的鐵捲門：裡面堆紙箱
        x.fillStyle = '#16150f'; x.fillRect(X + 10, 26, 236, 222);
        for (let i = 0; i < 9; i++) { x.fillStyle = U.pick(['#b5894a', '#a67c3d', '#c49a5a']); const bw = 34 + Math.random() * 20, bh = 26 + Math.random() * 16, bx = X + 14 + Math.random() * 190, by = 248 - bh - (i % 3) * 26; x.fillRect(bx, by, bw, bh); x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(bx, by, bw, 2); x.fillRect(bx + bw / 2 - 2, by, 4, bh); }
        shutter(X, 26, 132); x.fillStyle = '#5a5d62'; x.fillRect(X + 10, 130, 236, 7);
      } else { // 手搖飲：櫃台、封口機、菜單
        x.fillStyle = '#fbf3e3'; x.fillRect(X + 10, 26, 236, 222);
        x.fillStyle = '#ffffff'; x.fillRect(X + 16, 32, 224, 56);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { x.fillStyle = j === 0 ? '#b3122a' : '#555'; x.fillRect(X + 24 + i * 55, 40 + j * 15, 30 + Math.random() * 14, 5); x.fillStyle = '#e67e22'; x.fillRect(X + 66 + i * 55, 40 + j * 15, 8, 5); }
        x.fillStyle = '#e2a23a'; x.fillRect(X + 10, 160, 236, 88); x.fillStyle = '#c98a2a'; x.fillRect(X + 10, 160, 236, 8); T('飲料', X + 128, 212, 40, 'rgba(255,255,255,0.85)');
        for (let i = 0; i < 4; i++) { x.fillStyle = '#c8ccd0'; x.fillRect(X + 24 + i * 56, 112, 38, 48); x.fillStyle = '#2a2a2c'; x.fillRect(X + 30 + i * 56, 120, 26, 14); x.fillStyle = U.pick(['#8a5a34', '#d9b38c', '#7a3f1a']); x.fillRect(X + 34 + i * 56, 142, 18, 18); }
      }
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(X, 250, 256, 6);                                                                           // 門檻
      const g = x.createLinearGradient(0, 24, 0, 70); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(X, 24, 256, 46);
    }
  }, false);
}
const SIGNPAL = [['#c0392b', '#ffffff'], ['#1e6fb8', '#ffffff'], ['#e67e22', '#ffffff'], ['#1e8f4e', '#ffffff'], ['#7d3c98', '#ffffff'], ['#f4d03f', '#b3122a'], ['#fdfdfd', '#c0392b'], ['#151515', '#f4d03f'], ['#fdfdfd', '#1e6fb8']];
function signTex(text, vert, style) {
  let hsh = 7; for (let i = 0; i < text.length; i++) hsh = (hsh * 31 + text.charCodeAt(i)) >>> 0;
  const pal = style === 'road' ? ['#0b6b3f', '#ffffff'] : style === 'plaque' ? ['#2c2e2f', '#eadfc2'] : style === 'warn' ? ['#f0c419', '#1b1b1b'] : SIGNPAL[hsh % SIGNPAL.length], bg = pal[0], fg = pal[1]; // plaque：橋頭柱上的石刻名牌
  if (vert) return canvasTex(64, 256, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, 64, 256); c.fillStyle = fg;
    const n = text.length, fs = Math.min(50, 236 / n);
    c.font = '900 ' + fs + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < n; i++) c.fillText(text[i], 32, 128 + (i - (n - 1) / 2) * fs * 1.05);
    c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(3, 3, 58, 250);
  });
  return canvasTex(256, 64, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, 256, 64); c.fillStyle = fg; fitText(c, text, 128, 32, 232, 46);
    c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(3, 3, 250, 58);
  });
}

const HS = ['珍珠奶茶', '鹹酥雞', '牛肉麵', '滷肉飯', '機車行', '通訊行', '大藥局', '牙醫診所', '文理補習班', '彩券行', '阿美檳榔', '海產熱炒', '網咖', '當鋪', 'KTV', '理髮廳', '自助洗衣', '早餐店', '客家小炒', '客家粄條', '大旅社', '商務旅館', '站前大飯店', '銀樓', '中藥行', '眼鏡行', '豆花', '排骨飯', '麻辣火鍋', '鎖匙刻印', '房屋仲介', '手機維修'];
const VS = ['牙科', '補習班', '當鋪', '旅社', 'KTV', '網咖', '診所', '檳榔', '按摩', '律師', '卡拉OK', '藥局', '小吃', '代書'];
const FOODS = ['大雞排', '珍珠奶茶', '蚵仔煎', '臭豆腐', '滷味', '地瓜球', '烤香腸', '大腸包小腸', '章魚燒', '刈包', '藥燉排骨', '蔥油餅', '豆花', '射氣球', '套圈圈', '撈金魚', '鹽水雞', '烤玉米', '木瓜牛奶', '麻辣鴨血', '東山鴨頭', '潤餅', '車輪餅', '炸魷魚'];
const ADS = ['機車借款免留車', '房屋買賣請洽', '升學保證班', '結婚喜餅', '汽車美容', '健身房開幕', '客家美食節'];
const ROADX = ['新生路', '中央西路', '中正路', '中山路', '元化路', '環中東路'], ROADZ = ['環北路', '延平路', '中平路', '中美路', '興仁路', '站前路'];
const WALLC = [0xd9d6cc, 0xcbb894, 0xc9a59a, 0x9aa79b, 0xa9b4bd, 0x9b6f58, 0x56646f];
const FACDEF = [['#d9d6cc', '#3b4a5a'], ['#cbb894', '#3f4c55'], ['#c9a59a', '#40484f'], ['#9aa79b', '#34424c'], ['#a9b4bd', '#2f4257'], ['#9b6f58', '#3a4650'], ['#56646f', '#22313f']];
const LAY = [
  ['river', 'ware', 'res', 'campus', 'res'],
  ['river', 'hosp', 'cvs', 'police', 'gas'],
  ['river', 'betel', 'temple', 'dept', 'park'],
  ['river', 'market', 'hardware', 'garage', 'res'],
  ['river', 'shops', 'cloth', 'shops', 'shops'],
];
const MAPCOL = { river: '#35592f', park: '#35592f', campus: '#3f6b3a', market: '#6b4a2a', temple: '#6b2f2a', ware: '#3b4046', hosp: '#4a5560', police: '#2f3f66', dept: '#3a3d44' };
/* 紅綠燈：全市同步。南北向（沿 z）綠燈 20 秒、黃燈 3 秒，接著換東西向 */
W.lightState = function (axis) {
  const t = G.t % 46;
  if (axis === 'z') return t < 20 ? 'g' : t < 23 ? 'y' : 'r';
  return t < 23 ? 'r' : t < 43 ? 'g' : 'y';
};

/* 依位置把幾何分到 120m 的區塊裡：每塊是獨立的 Mesh，鏡頭與陰影都能做視錐裁切 */
class Chunked {
  constructor() { this.map = new Map(); this.m = null; }
  at(x, z) {
    const k = Math.floor((x + 300) / 120) * 100 + Math.floor((z + 300) / 120);
    let b = this.map.get(k); if (!b) { b = new Batch(); this.map.set(k, b); }
    b.m = this.m; return b;
  }
  setM(m) { this.m = m || null; return this; }
  _b(x, z) { return this.m ? this.at(this.m.elements[12], this.m.elements[14]) : this.at(x, z); }
  box(x, y, z, w, h, d, o) { this._b(x, z).box(x, y, z, w, h, d, o); return this; }
  cyl(x, y, z, r0, r1, h, seg, o) { this._b(x, z).cyl(x, y, z, r0, r1, h, seg, o); return this; }
  ell(x, y, z, rx, ry, rz, o) { this._b(x, z).ell(x, y, z, rx, ry, rz, o); return this; }
  tube(a, b, ra, rb, seg, o) { this._b(a[0], a[2]).tube(a, b, ra, rb, seg, o); return this; }
  each(fn) { this.map.forEach(b => { b.m = null; if (b.p.length) fn(b); }); }
}

/* ---------- 場景生成 ---------- */
W.build = function (scene) {
  const NF = 7, H2 = Math.PI / 2;
  const B = { g: new Batch(), road: new Batch(), walk: new Batch(), stone: new Batch(), grass: new Batch(), water: new Batch(), decal: new Batch(), col: new Chunked(), det: new Chunked(), glow: new Batch(), shop: new Batch(), pool: new Batch(), wgl: new Batch(), fac: [], signs: new Map(), lit: {} };
  for (let i = 0; i < NF; i++) B.fac.push(new Chunked());
  for (const k of ['zr', 'zy', 'zg', 'xr', 'xy', 'xg']) B.lit[k] = new Batch();
  const trees = [], labels = [];
  const C = (x, y, z, w, h, d, color, o) => { o = o || {}; o.color = color; if (o.bottom === undefined && y - h / 2 > 1.9 && h < 0.8 && (w > 1.2 || d > 1.2)) o.bottom = true; B.col.box(x, y, z, w, h, d, o); };
  const CY = (x, y, z, r0, r1, h, seg, color, o) => { o = o || {}; o.color = color; B.col.cyl(x, y, z, r0, r1, h, seg, o); };
  const EL = (x, y, z, rx, ry, rz, color, o) => { o = o || {}; o.color = color; B.col.ell(x, y, z, rx, ry, rz, o); };
  const TB = (a, b, r, color, seg, r2) => B.col.tube(a, b, r, r2 === undefined ? r : r2, seg || 5, { color, round: false });
  const GLOW = (x, y, z, w, h, d, color) => B.glow.box(x, y, z, w, h, d, { color, bottom: true });
  const signB = (text, vert, style) => { const k = (vert ? 'v' : 'h') + (style || '') + text; let b = B.signs.get(k); if (!b) { b = new Batch(); b.text = text; b.vert = !!vert; b.style = style; B.signs.set(k, b); } return b; };
  const label = (text, w, h, x, y, z, ry, bg, fg) => labels.push({ text, w, h, x, y, z, ry: ry || 0, bg: bg || '#b3122a', fg: fg || '#ffffff' });
  const rect = (i, j) => ({ x0: RX[i] + 12, x1: RX[i + 1] - 12, z0: RZ[j] + 12, z1: RZ[j + 1] - 12, cx: (RX[i] + RX[i + 1]) / 2, cz: (RZ[j] + RZ[j + 1]) / 2 });
  const thin = (x, z, r, h) => W.addCollider(x - r, z - r, x + r, z + r, h, true);
  const GR = (x0, z0, x1, z1) => B.grass.plane(x0, z0, x1, z1, 0.14, 0xffffff, 6);
  const ST = (x0, z0, x1, z1, y) => B.stone.plane(x0, z0, x1, z1, y === undefined ? 0.14 : y, 0xffffff, 4);
  /* 夜間打在地上的光暈（加色混合）。uv 可指定只取貼圖的一部分，讓同一個光圈跨過路緣時分成高低兩片 */
  const POOL = (x0, z0, x1, z1, y, color, uv) => { B.pool.uc4 = uv || null; B.pool.plane(x0, z0, x1, z1, y, color); };
  const DEC = (cell, x, z, w, l, dx, dz, y) => { // 路面標字，朝行車方向
    const uv = cell === 4 ? [0, 0, 0.5, 0.5] : [(cell % 4) / 4, cell > 3 ? 0 : 0.5, (cell % 4 + 1) / 4, cell > 3 ? 0.5 : 1];
    B.decal.box(x, y || 0.03, z, w, 0.002, l, { sides: false, uvTop: uv, ry: Math.atan2(-dx, -dz) });
  };

  /* ----- 小型街道家具 ----- */
  function tree(x, z, s) { // 行道樹：樹幹（樹皮紋）＋分枝＋多團樹冠，直接併入所在區塊
    s = s || U.rand(0.85, 1.3);
    const g = U.pick([0x3f7d35, 0x4a8a3c, 0x55963f, 0x47863a, 0x3a7440]), bk = U.pick([0x5b4030, 0x4f3a2c, 0x66503c]);
    const top = [x + U.rand(-0.12, 0.12) * s, 0.1 + 2.3 * s, z + U.rand(-0.12, 0.12) * s];
    B.col.tube([x, 0.1, z], top, 0.21 * s, 0.14 * s, 8, { color: bk, color2: MDshade(bk, 0.8), round: false });
    B.col.cyl(x, 0.16, z, 0.3 * s, 0.2 * s, 0.14, 8, { color: MDshade(bk, 0.85), caps: false });
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + U.rand(0, 1); B.col.tube(top, [x + Math.cos(a) * 0.95 * s, 0.1 + U.rand(3.3, 3.8) * s, z + Math.sin(a) * 0.95 * s], 0.11 * s, 0.05 * s, 5, { color: bk, round: false }); }
    B.col.ell(x, 0.1 + 4.35 * s, z, 1.5 * s, 1.25 * s, 1.5 * s, { color: g, color2: MDshade(g, 0.92), w: 8, h: 5 });
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + U.rand(-0.3, 0.3), r = U.rand(0.85, 1.25) * s; B.col.ell(x + Math.cos(a) * r, 0.1 + U.rand(3.5, 4.9) * s, z + Math.sin(a) * r, U.rand(0.8, 1.05) * s, 0.8 * s, U.rand(0.8, 1.05) * s, { color: MDshade(g, U.rand(0.82, 1.18)), w: 7, h: 4 }); }
    thin(x, z, 0.22 * s, 3);
  }
  function lampPost(x, z, ax, az) {
    B.col.tube([x, 0.1, z], [x, 7.2, z], 0.1, 0.065, 6, { color: 0x5a5d62, round: false });
    B.col.tube([x, 7.15, z], [x + ax * 1.9, 7.7, z + az * 1.9], 0.05, 0.04, 5, { color: 0x5a5d62, round: false });
    C(x + ax * 2.15, 7.7, z + az * 2.15, ax ? 0.85 : 0.3, 0.1, az ? 0.85 : 0.3, 0x6a6d72);
    GLOW(x + ax * 2.15, 7.62, z + az * 2.15, ax ? 0.66 : 0.24, 0.05, az ? 0.66 : 0.24, 0xfff1c4);
    const cx = x + ax * 2.15, cz = z + az * 2.15, r = 8, col = 0xffd9a0;
    if (ax) { const xc = x + ax * 0.7, uc = (xc - (cx - r)) / (2 * r); if (ax < 0) { POOL(cx - r, cz - r, xc, cz + r, 0.062, col, [0, 0, uc, 1]); POOL(xc, cz - r, cx + r, cz + r, 0.148, col, [uc, 0, 1, 1]); } else { POOL(xc, cz - r, cx + r, cz + r, 0.062, col, [uc, 0, 1, 1]); POOL(cx - r, cz - r, xc, cz + r, 0.148, col, [0, 0, uc, 1]); } }
    else { const zc = z + az * 0.7, vc = (cz + r - zc) / (2 * r); if (az < 0) { POOL(cx - r, cz - r, cx + r, zc, 0.062, col, [0, vc, 1, 1]); POOL(cx - r, zc, cx + r, cz + r, 0.148, col, [0, 0, 1, vc]); } else { POOL(cx - r, zc, cx + r, cz + r, 0.062, col, [0, 0, 1, vc]); POOL(cx - r, cz - r, cx + r, zc, 0.148, col, [0, vc, 1, 1]); } }
  }
  function hydrant(x, z) { CY(x, 0.42, z, 0.11, 0.1, 0.6, 8, 0xc62828); EL(x, 0.74, z, 0.11, 0.08, 0.11, 0xc62828, { w: 8, h: 4 }); C(x, 0.5, z, 0.34, 0.09, 0.09, 0xc62828); thin(x, z, 0.16, 0.9); }
  function bin(x, z) { CY(x, 0.55, z, 0.26, 0.22, 0.85, 10, 0x4a6a4a); CY(x, 1.0, z, 0.27, 0.27, 0.06, 10, 0x2a2a2a); thin(x, z, 0.28, 1.1); }
  function mailbox(x, z, alongX) { // 綠色平信＋紅色限時郵筒
    for (const q of [[-0.3, 0x1e8f4e], [0.3, 0xc0392b]]) {
      const mx = alongX ? x + q[0] : x, mz = alongX ? z : z + q[0];
      C(mx, 0.92, mz, 0.45, 0.75, 0.42, q[1]); EL(mx, 1.29, mz, 0.225, 0.13, 0.21, q[1], { w: 8, h: 4, t1: H2 }); CY(mx, 0.3, mz, 0.05, 0.05, 0.5, 6, 0x333333);
    }
    thin(x, z, 0.55, 1.4);
  }
  function bench(x, z, alongX) {
    C(x, 0.56, z, alongX ? 1.8 : 0.5, 0.06, alongX ? 0.5 : 1.8, 0x8a5a34);
    C(alongX ? x : x - 0.22, 0.88, alongX ? z - 0.22 : z, alongX ? 1.8 : 0.06, 0.42, alongX ? 0.06 : 1.8, 0x8a5a34);
    for (const s of [-0.75, 0.75]) C(alongX ? x + s : x, 0.33, alongX ? z : z + s, alongX ? 0.08 : 0.44, 0.44, alongX ? 0.44 : 0.08, 0x2e2e30);
    thin(x, z, 0.45, 0.9);
  }
  function planter(x, z) { CY(x, 0.33, z, 0.2, 0.26, 0.42, 8, 0xa0522d); EL(x, 0.8, z, 0.34, 0.38, 0.34, U.pick([0x3f8a3a, 0x4a9a45, 0x2f7a3a]), { w: 8, h: 5 }); }
  function bollard(x, z) { CY(x, 0.5, z, 0.08, 0.08, 0.8, 6, 0xd8b227); thin(x, z, 0.1, 0.9); }
  function vending(x, z, alongX) { const c = U.pick([0xc0392b, 0x2980b9, 0xf2f2f2]); C(x, 1.02, z, alongX ? 0.95 : 0.7, 1.8, alongX ? 0.7 : 0.95, c); GLOW(x, 1.25, z, alongX ? 0.8 : 0.72, 0.9, alongX ? 0.72 : 0.8, 0xdff3ff); thin(x, z, 0.5, 1.9); }
  function busStop(x, z, alongX, name) {
    const w = alongX ? 3.6 : 1.3, d = alongX ? 1.3 : 3.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) TB([x + sx * (w / 2 - 0.08), 0.1, z + sz * (d / 2 - 0.08)], [x + sx * (w / 2 - 0.08), 2.5, z + sz * (d / 2 - 0.08)], 0.045, 0x5a5d62);
    C(x, 2.56, z, w + 0.3, 0.1, d + 0.3, 0x2e7d5a);
    C(alongX ? x : x - d * 0 + (w / 2 - 0.06) * 0, 0.5, z, alongX ? 2.6 : 0.4, 0.06, alongX ? 0.4 : 2.6, 0x8a5a34);
    signB(name || '公車站', false, 'road').box(alongX ? x + w / 2 + 0.5 : x, 2.3, alongX ? z : z + d / 2 + 0.5, alongX ? 0.06 : 1.2, 0.5, alongX ? 1.2 : 0.06);
    TB([alongX ? x + w / 2 + 0.5 : x, 0.1, alongX ? z : z + d / 2 + 0.5], [alongX ? x + w / 2 + 0.5 : x, 2.6, alongX ? z : z + d / 2 + 0.5], 0.04, 0x5a5d62);
    thin(x, z, 0.3, 1);
    W.busStops.push({ x, z });
  }
  function bike(x, z, color) { // 公共自行車（車頭朝 +z）
    for (const dz of [-0.52, 0.52]) { B.col.setM(Batch.M(x, 0.42, z + dz, 0, 0, H2)); B.col.cyl(0, 0, 0, 0.33, 0.33, 0.04, 10, { color: 0x1a1a1a }); B.col.setM(null); }
    TB([x, 0.42, z - 0.52], [x, 0.78, z - 0.1], 0.025, color); TB([x, 0.78, z - 0.1], [x, 0.9, z + 0.4], 0.025, color); TB([x, 0.42, z + 0.52], [x, 1.0, z + 0.4], 0.022, color);
    TB([x, 0.42, z - 0.52], [x, 0.45, z], 0.02, color); TB([x, 0.45, z], [x, 0.78, z - 0.1], 0.02, color); TB([x, 0.45, z], [x, 0.9, z + 0.4], 0.022, color);
    C(x, 0.88, z - 0.14, 0.14, 0.05, 0.26, 0x1a1a1a); TB([x - 0.25, 1.02, z + 0.4], [x + 0.25, 1.02, z + 0.4], 0.018, 0x1a1a1a);
    C(x, 0.82, z + 0.62, 0.3, 0.2, 0.22, 0x8a8f96);
  }
  function upole(x, z, alongZ) { // 電線桿
    B.col.tube([x, 0.1, z], [x, 9.2, z], 0.15, 0.1, 6, { color: 0x8a8a84, round: false });
    for (const y of [8.6, 7.8]) C(x, y, z, alongZ ? 1.9 : 0.1, 0.1, alongZ ? 0.1 : 1.9, 0x5a5a56);
    for (const k of [-0.85, 0, 0.85]) CY(alongZ ? x + k : x, 8.75, alongZ ? z : z + k, 0.04, 0.05, 0.16, 5, 0xd8d8d0);
    if (Math.random() < 0.3) { CY(x + (alongZ ? 0.4 : 0), 6.6, z + (alongZ ? 0 : 0.4), 0.3, 0.3, 0.9, 8, 0x7a7f86); C(x + (alongZ ? 0.2 : 0), 6.6, z + (alongZ ? 0 : 0.2), alongZ ? 0.5 : 0.08, 0.08, alongZ ? 0.08 : 0.5, 0x5a5a56); }
    thin(x, z, 0.18, 9);
  }
  function wires(x0, z0, x1, z1, alongZ) {
    for (const k of [-0.85, 0, 0.85]) {
      const ox = alongZ ? k : 0, oz = alongZ ? 0 : k;
      const a = [x0 + ox, 8.83, z0 + oz], b = [x1 + ox, 8.83, z1 + oz], m1 = [(a[0] * 2 + b[0]) / 3, 8.42, (a[2] * 2 + b[2]) / 3], m2 = [(a[0] + b[0] * 2) / 3, 8.42, (a[2] + b[2] * 2) / 3];
      B.col.tube(a, m1, 0.016, 0.016, 3, { color: 0x151515, round: false }); B.col.tube(m1, m2, 0.016, 0.016, 3, { color: 0x151515, round: false }); B.col.tube(m2, b, 0.016, 0.016, 3, { color: 0x151515, round: false });
    }
  }
  /* 紅綠燈＋路名牌。控制朝 (dx,dz) 行駛的車流，立在路口遠端的右側 */
  function signal(X, Z, dx, dz) {
    const rx = -dz, rz = dx, px = X + rx * 9.3 + dx * 9.3, pz = Z + rz * 9.3 + dz * 9.3, ax = dz !== 0 ? 'z' : 'x', wide = Math.abs(rx) > 0.5;
    B.col.tube([px, 0.1, pz], [px, 6.4, pz], 0.12, 0.09, 6, { color: 0x4a4d52, round: false });
    B.col.tube([px, 6.1, pz], [px - rx * 6.4, 6.3, pz - rz * 6.4], 0.07, 0.05, 5, { color: 0x4a4d52, round: false });
    const hx = px - rx * 5.4, hz = pz - rz * 5.4, hy = 5.85, fx = -dx * 0.17, fz = -dz * 0.17;
    C(hx, hy, hz, wide ? 1.55 : 0.32, 0.52, wide ? 0.32 : 1.55, 0x18181a);
    [['r', -0.5, 0xff2a1a], ['y', 0, 0xffc21a], ['g', 0.5, 0x2aff6a]].forEach(q => {
      const lx = hx + rx * q[1], lz = hz + rz * q[1];
      C(lx + fx, hy, lz + fz, wide ? 0.34 : 0.05, 0.34, wide ? 0.05 : 0.34, 0x2a2a2c);
      B.lit[ax + q[0]].box(lx + fx * 1.15, hy, lz + fz * 1.15, wide ? 0.3 : 0.05, 0.3, wide ? 0.05 : 0.3, { color: q[2], bottom: true });
      C(lx + fx * 1.7, hy + 0.2, lz + fz * 1.7, wide ? 0.4 : 0.18, 0.03, wide ? 0.18 : 0.4, 0x18181a);
    });
    thin(px, pz, 0.16, 6);
    const nm = ax === 'z' ? ROADZ[RZ.indexOf(Z)] : ROADX[RX.indexOf(X)], sb = signB(nm, false, 'road');
    if (wide) sb.box(px - rx * 1.5, 4.3, pz, 2.2, 0.5, 0.06); else sb.box(px, 4.3, pz - rz * 1.5, 0.06, 0.5, 2.2);
  }

  /* 細節 LOD：以下這些小東西改放進「細節」分塊（只在近處繪製、不投影） */
  const withDet = fn => (...a) => { const s = B.col; B.col = B.det; try { return fn(...a); } finally { B.col = s; } };
  hydrant = withDet(hydrant); bin = withDet(bin); mailbox = withDet(mailbox); bench = withDet(bench); planter = withDet(planter);
  bollard = withDet(bollard); vending = withDet(vending); busStop = withDet(busStop); bike = withDet(bike); wires = withDet(wires);

  /* ----- 建築 ----- */
  function faceMap(face, x0, z0, x1, z1) { // 把「沿牆面距離 u、往外距離 out」換成世界座標
    if (face === 'n') return { len: x1 - x0, P: (u, o) => [x1 - u, z0 - o], bx: (w, d) => [w, d] };
    if (face === 's') return { len: x1 - x0, P: (u, o) => [x0 + u, z1 + o], bx: (w, d) => [w, d] };
    if (face === 'w') return { len: z1 - z0, P: (u, o) => [x0 - o, z0 + u], bx: (w, d) => [d, w] };
    return { len: z1 - z0, P: (u, o) => [x1 + o, z1 - u], bx: (w, d) => [d, w] };
  }
  const FB = (fm, u, y, out, w, h, d, color, o) => { const p = fm.P(u, out), s = fm.bx(w, d); C(p[0], y, p[1], s[0], h, s[1], color, o); };
  const ROOMT = { 0: 'grocery', 2: 'eatery', 3: 'clothes', 4: 'scooter', 5: 'pharmacy', 7: 'drinks' };
  const OUTYAW = { n: Math.PI, s: 0, w: -H2, e: H2 };
  /* 一間可以走進去的房間：地板、天花板、三面牆、有門的玻璃店面、依店種擺設的家具，並登記給遊戲邏輯用 */
  function room(fm, face, u0, u1, A, D, type, nm, v) {
    const i0 = -A, ib = -A - D, uc = (u0 + u1) / 2, wall = type === 'home' ? 0xe8e2d2 : U.pick([0xf2efe6, 0xe6ecef, 0xf3e9d8, 0xdfe6dc]), home = type === 'home';
    const RB = (ua, oa, ub, ob, y, hh, color, opt, bt) => { const a = fm.P(ua, oa), b = fm.P(ub, ob); (bt || B.det).box((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]), hh, Math.abs(a[1] - b[1]), Object.assign({ color }, opt)); };
    const RC = (ua, oa, ub, ob, hh) => { const a = fm.P(ua, oa), b = fm.P(ub, ob); W.addCollider(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), hh); };
    const SOLID = (ua, oa, ub, ob, hh, color, opt) => { RB(ua, oa, ub, ob, 0.14 + hh / 2, hh, color, opt); RC(ua, oa, ub, ob, hh + 0.1); };
    RB(u0, ib, u1, i0, 0.13, 0.02, home ? 0xb08a5a : U.pick([0xd8d4cc, 0xc9ccd0, 0xbfb8a8, 0xe0d8c8]), { sides: false });                                // 地板
    RB(u0, ib, u1, i0, 3.4, 0.04, 0xf4f2ec, { top: false, sides: false, bottom: true });                                                                   // 天花板
    RB(u0, ib, u1, ib + 0.1, 1.77, 3.3, wall, { top: false });                                                                                             // 後牆
    RB(u0, ib, u0 + 0.1, i0, 1.77, 3.3, wall, { top: false }); RB(u1 - 0.1, ib, u1, i0, 1.77, 3.3, wall, { top: false });                                  // 兩側牆
    RC(u0 - 0.08, ib, u0 + 0.1, i0, 3.4); RC(u1 - 0.1, ib, u1 + 0.08, i0, 3.4);
    { const g = fm.P(uc, ib + D / 2), gs = fm.bx(1.4, 0.2); GLOW(g[0], 3.36, g[1], gs[0], 0.04, gs[1], 0xfff6e0); }                                       // 吸頂燈
    // 店面：門開在中間，兩邊是矮牆＋玻璃（住家則是實牆開窗）
    const dw = 0.8, fc = home ? WALLC[v] : 0x3a3d42;
    for (const q of [[u0 + 0.1, uc - dw], [uc + dw, u1 - 0.1]]) {
      RC(q[0], i0 - 0.12, q[1], i0 + 0.06, 3.4);
      RB(q[0], i0 - 0.1, q[1], i0 + 0.04, home ? 0.64 : 0.39, home ? 1.0 : 0.5, home ? WALLC[v] : 0x55585e);
      RB(q[0], i0 - 0.05, q[1], i0 - 0.01, home ? 1.84 : 1.59, home ? 1.4 : 1.9, 0xffffff, { top: false }, B.wgl);
      if (home) RB(q[0], i0 - 0.1, q[1], i0 + 0.04, 2.97, 0.86, WALLC[v], { bottom: true });
      RB(q[0], i0 - 0.08, q[0] + 0.07, i0 + 0.02, 1.59, 2.9, fc, { top: false }); RB(q[1] - 0.07, i0 - 0.08, q[1], i0 + 0.02, 1.59, 2.9, fc, { top: false });
    }
    if (!home) RB(u0 + 0.1, i0 - 0.1, u1 - 0.1, i0 + 0.04, 2.97, 0.86, 0x2c2e33, { bottom: true });                                                        // 門楣
    else RB(uc - dw, i0 - 0.1, uc + dw, i0 + 0.04, 2.87, 1.06, WALLC[v], { bottom: true });
    RB(uc - dw - 0.5, i0 + 0.1, uc + dw + 0.5, i0 + 0.9, 0.145, 0.012, home ? 0x7a3a2a : 0x2e5a3a, { sides: false });                                     // 門口踏墊
    // 家具
    const cc = U.pick([0x8a5a34, 0xc9ccd0, 0x6a4a2a, 0xe8e2d2]);
    const shelf = (ua, oa, ub, ob) => { SOLID(ua, oa, ub, ob, 1.7, 0xd8d2c4); for (const y of [0.5, 0.95, 1.4]) RB(ua - 0.02, oa, ub + 0.02, ob, y + 0.14, 0.24, U.pick([0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0xffffff]), { top: false }); };
    const counter = () => { SOLID(uc - 1.2, ib + 1.3, uc + 1.2, ib + 1.85, 0.95, cc); RB(uc + 0.6, ib + 1.4, uc + 1.0, ib + 1.75, 1.22, 0.24, 0x2a2a2c); };
    let kp = [uc, ib + 0.75], kf = 0;
    if (type === 'grocery' || type === 'pharmacy') {
      counter(); shelf(u0 + 0.15, ib + 2.5, u0 + 0.6, i0 - 0.9); shelf(u1 - 0.6, ib + 2.5, u1 - 0.15, i0 - 0.9);
      if (u1 - u0 > 5) shelf(uc - 0.25, ib + 3.0, uc + 0.25, i0 - 1.7);
      if (type === 'pharmacy') RB(uc - 0.5, ib + 0.12, uc + 0.5, ib + 0.16, 2.4, 0.7, 0x1e8f4e, null, B.glow);
    } else if (type === 'eatery') {
      SOLID(u0 + 0.15, ib + 0.15, u1 - 0.15, ib + 0.75, 0.9, 0xb8bcc2); for (let k = 0; k < 3; k++) { const g = fm.P(u0 + 0.8 + k * 0.9, ib + 0.45); B.det.cyl(g[0], 1.2, g[1], 0.26, 0.24, 0.3, 8, { color: 0x8a8f96 }); }
      kp = [uc, ib + 1.25];
      for (const tu of [u0 + 1.3, u1 - 1.3]) for (const to of [ib + 3.0, ib + 5.2]) if (to < i0 - 1.0) {
        SOLID(tu - 0.45, to - 0.35, tu + 0.45, to + 0.35, 0.74, 0x9a6a3a);
        for (const sx of [-0.75, 0.75]) { const g = fm.P(tu + sx, to); B.det.cyl(g[0], 0.37, g[1], 0.17, 0.15, 0.46, 8, { color: 0xc0392b }); }
      }
      RB(u0 + 0.5, ib + 0.12, u1 - 0.5, ib + 0.16, 2.5, 0.6, 0xffdf9a, null, B.glow);
    } else if (type === 'clothes') {
      counter();
      for (const su of [u0 + 0.45, u1 - 0.45]) { RB(su - 0.03, ib + 2.4, su + 0.03, i0 - 0.9, 1.7, 0.05, 0x8a8f96); for (let q = ib + 2.6; q < i0 - 1.0; q += 0.34) RB(su - 0.24, q, su + 0.24, q + 0.07, 1.25, 0.82, U.pick([0xd94f4f, 0x4f7fd9, 0xe8e8e8, 0x33363b, 0xe6b422, 0x4fae6a, 0x9b59b6, 0xf5c6d0]), { bottom: true }); RC(su - 0.25, ib + 2.4, su + 0.25, i0 - 0.9, 1.8); }
      { const g = fm.P(uc + 1.1, i0 - 0.8); B.det.cyl(g[0], 0.95, g[1], 0.16, 0.2, 1.4, 8, { color: U.pick([0xe91e63, 0x2980b9, 0xf1c40f]) }); B.det.ell(g[0], 1.82, g[1], 0.1, 0.13, 0.11, { color: 0xd9c9b8, w: 8, h: 5 }); thin(g[0], g[1], 0.25, 1.9); }
    } else if (type === 'scooter') {
      SOLID(u0 + 0.15, ib + 0.15, u0 + 0.75, ib + 2.2, 1.9, 0xa83a2a); counter();
      for (let k = 0; k < 4; k++) { const g = fm.P(u1 - 0.6, ib + 2.6 + (k % 2) * 0.1); B.det.cyl(g[0], 0.3 + k * 0.22, g[1], 0.32, 0.32, 0.2, 10, { color: 0x111113 }); }
      { const g = fm.P(u1 - 0.6, ib + 2.65); thin(g[0], g[1], 0.35, 1.1); }
      SOLID(uc - 0.35, ib + 3.2, uc + 0.35, ib + 4.9 < i0 - 0.8 ? ib + 4.9 : i0 - 0.8, 0.3, 0x5a5d62);
    } else if (type === 'drinks') {
      SOLID(u0 + 0.15, ib + 1.6, u1 - 0.15, ib + 2.15, 1.0, 0xe2a23a);
      for (let k = 0; k < 3; k++) RB(u0 + 0.6 + k * 1.2, ib + 1.7, u0 + 1.05 + k * 1.2, ib + 2.05, 1.42, 0.55, 0xc8ccd0);
      RB(u0 + 0.4, ib + 0.12, u1 - 0.4, ib + 0.16, 2.5, 0.7, 0xfff3d8, null, B.glow); kp = [uc, ib + 1.0];
    } else if (type === 'hotel') { // 旅館大廳：櫃台、鑰匙牆、沙發、盆栽
      SOLID(uc - 1.3, ib + 1.0, uc + 1.3, ib + 1.55, 1.05, 0x5a3a24); RB(uc - 1.3, ib + 1.0, uc + 1.3, ib + 1.55, 1.2, 0.05, 0xd8cfbf);
      RB(uc - 1.0, ib + 0.12, uc + 1.0, ib + 0.18, 1.9, 0.8, 0x6a4a2a); for (let q = 0; q < 8; q++) RB(uc - 0.85 + (q % 4) * 0.5, ib + 0.18, uc - 0.75 + (q % 4) * 0.5, ib + 0.22, 1.7 + Math.floor(q / 4) * 0.3, 0.12, 0xd4af37);
      SOLID(u0 + 0.15, i0 - 2.4, u0 + 0.85, i0 - 0.9, 0.45, 0x2f4f6a); { const g = fm.P(u1 - 0.5, i0 - 0.6); B.det.cyl(g[0], 0.35, g[1], 0.22, 0.18, 0.5, 8, { color: 0x8a5a34 }); B.det.ell(g[0], 1.05, g[1], 0.35, 0.55, 0.35, { color: 0x3f8a3a, w: 7, h: 5 }); }
    } else if (type === 'lottery') { // 彩券行：櫃台、刮刮樂展示架、號碼看板
      counter(); RB(u0 + 0.2, ib + 0.12, u1 - 0.2, ib + 0.16, 2.3, 0.9, 0x1a1a1c); RB(u0 + 0.4, ib + 0.165, u1 - 0.4, ib + 0.17, 2.3, 0.7, 0xffd34d, null, B.glow);
      for (let q = 0; q < 6; q++) RB(u0 + 0.2, ib + 2.4 + q * 0.4, u0 + 0.26, ib + 2.7 + q * 0.4, 1.35, 0.9, U.pick([0xe74c3c, 0x2ecc71, 0x3498db, 0xf1c40f]));
      SOLID(u1 - 1.2, ib + 2.6, u1 - 0.3, ib + 3.4, 0.9, 0xd8d2c4);
    } else if (type === 'netcafe') { // 網咖：一排排電腦桌、發光的螢幕、電競椅
      SOLID(uc - 1.0, i0 - 1.4, uc + 1.0, i0 - 0.9, 1.0, 0x1a1a1c);
      for (const su of [u0 + 0.5, u1 - 0.5]) for (let q = ib + 0.6; q < i0 - 1.8; q += 1.1) { SOLID(su - 0.35, q - 0.3, su + 0.35, q + 0.3, 0.72, 0x2a2a2e); RB(su - 0.25, q + 0.18, su + 0.25, q + 0.22, 1.12, 0.32, 0x6ab0ff, null, B.glow); const g = fm.P(su, q - 0.55); B.det.box(g[0], 0.5, g[1], 0.5, 0.9, 0.5, { color: 0xc0392b }); }
    } else if (type === 'laundry') { // 自助洗衣：洗衣機、烘衣機、長椅
      for (let q = ib + 0.5; q < i0 - 1.2; q += 0.75) { SOLID(u0 + 0.15, q - 0.33, u0 + 0.8, q + 0.33, 0.9, 0xe8e8e8); RB(u0 + 0.8, q - 0.2, u0 + 0.82, q + 0.2, 0.62, 0.4, 0x3a6ea8); SOLID(u1 - 0.8, q - 0.33, u1 - 0.15, q + 0.33, 1.6, 0xd8d8d8); RB(u1 - 0.82, q - 0.2, u1 - 0.8, q + 0.2, 1.2, 0.4, 0x2a2a2e); }
      SOLID(uc - 0.6, i0 - 1.1, uc + 0.6, i0 - 0.7, 0.42, 0x8a5a34);
    } else { // 住家客廳：沙發、茶几、電視櫃、鞋櫃
      SOLID(u0 + 0.15, ib + 1.4, u0 + 1.0, ib + 3.6, 0.42, 0x6a4a3a); RB(u0 + 0.15, ib + 1.4, u0 + 0.4, ib + 3.6, 0.72, 0.62, 0x5a3e30);
      SOLID(u0 + 1.5, ib + 2.0, u0 + 2.2, ib + 3.0, 0.4, 0x8a6a4a);
      SOLID(u1 - 0.6, ib + 1.6, u1 - 0.15, ib + 3.4, 0.55, 0x4a3a2a); RB(u1 - 0.3, ib + 1.9, u1 - 0.24, ib + 3.1, 1.3, 0.7, 0x0c0c0e); RB(u1 - 0.32, ib + 1.95, u1 - 0.31, ib + 3.05, 1.3, 0.6, 0x3a5a8a, null, B.glow);
      SOLID(u1 - 0.5, i0 - 1.3, u1 - 0.15, i0 - 0.3, 1.0, 0x7a5a3a);
      SOLID(uc - 0.5, ib + 0.15, uc + 0.5, ib + 0.55, 1.1, 0x8e2a2a); RB(uc - 0.3, ib + 0.2, uc + 0.3, ib + 0.5, 1.5, 0.4, 0xd4af37);                  // 神明桌
      kp = [u0 + 1.25, ib + 2.5]; kf = 1;
    }
    const a = fm.P(u0, ib), b = fm.P(u1, i0), kq = fm.P(kp[0], kp[1]), dq = fm.P(uc, i0 + 0.6);
    if (type === 'hotel' || type === 'lottery' || type === 'netcafe' || type === 'laundry') { const c = fm.P(uc, ib + D * 0.5); W.shops.push({ id: type, name: nm, x: c[0], z: c[1], r: 1.8, small: true, noMarker: true, icon: { hotel: '宿', lottery: '彩', netcafe: '網', laundry: '洗' }[type], color: { hotel: '#ff9be0', lottery: '#ffd34d', netcafe: '#6ab0ff', laundry: '#8fe3ff' }[type] }); }
    W.rooms.push({ x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]), x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, type, name: home ? '民宅' : nm, kx: kq[0], kz: kq[1], kyaw: OUTYAW[face] + (kf ? (face === 'n' || face === 'e' ? -H2 : H2) : 0), dx: dq[0], dz: dq[1] });
  }
  function storefront(x0, z0, x1, z1, h, face, o, A, v, D) {
    const fm = faceMap(face, x0, z0, x1, z1), n = Math.max(1, Math.round(fm.len / 6)), seg = fm.len / n, yS = A ? 3.5 : 3.25;
    for (let k = 0; k < n; k++) {
      const u = k * seg + seg / 2, nm = o.name || U.pick(HS);
      let sv = /機車|修車|輪胎/.test(nm) ? 4 : /藥|診所|牙醫|眼鏡|銀樓/.test(nm) ? 5 : /奶茶|豆花|茶|飲/.test(nm) ? 7 : /麵|飯|雞|炒|粄|火鍋|早餐|熱炒|小吃/.test(nm) ? 2 : /服飾|理髮|洗衣/.test(nm) ? 3 : U.pick([0, 0, 1, 3, 6, 0, 0]);
      const special = o.home ? null : /旅社|旅館|飯店/.test(nm) ? 'hotel' : /彩券/.test(nm) ? 'lottery' : /網咖/.test(nm) ? 'netcafe' : /洗衣/.test(nm) ? 'laundry' : null;
      if (special) sv = 0;
      if (o.home) sv = Math.random() < 0.3 ? 1 : 0;
      const open = D > 0 && sv !== 1 && sv !== 6;
      if (open) room(fm, face, k * seg, (k + 1) * seg, A, D, o.home ? 'home' : special || ROOMT[sv], nm, v);
      else {
        const uv = [sv / 8 + 0.002, 0, (sv + 1) / 8 - 0.002, 1];
        const p = fm.P(u, -A + 0.08), s = fm.bx(seg - 0.3, 0.3); B.shop.box(p[0], 1.7, p[1], s[0], 3.2, s[1], { uv });
        if (D > 0) { const a = fm.P(k * seg, -A - D), b = fm.P((k + 1) * seg, -A); W.addCollider(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), 3.6); C((a[0] + b[0]) / 2, 1.8, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]), 3.4, Math.abs(a[1] - b[1]), WALLC[v], { top: false }); }
      }
      if (!o.home) { const q = fm.P(u, 0.3), s2 = fm.bx(seg - 0.5, 0.5); signB(nm, false).box(q[0], yS + 0.6, q[1], s2[0], 1.1, s2[1]); }
      if (!o.home && h > 9 && Math.random() < 0.6) {
        const y = U.rand(6.8, Math.min(h - 2, 11.5)), q2 = fm.P(k * seg + 0.5, 0.78), s3 = fm.bx(0.25, 1.2);
        signB(U.pick(VS), true).box(q2[0], y, q2[1], s3[0], 3.4, s3[1]);
        FB(fm, k * seg + 0.5, y + 1.6, 0.4, 0.05, 0.05, 0.8, 0x3a3a3c); FB(fm, k * seg + 0.5, y - 1.6, 0.4, 0.05, 0.05, 0.8, 0x3a3a3c);
      }
      if (sv !== 1 && !o.home) { const p0 = fm.P(k * seg + 0.3, -A), p1 = fm.P((k + 1) * seg - 0.3, 3.3); POOL(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), 0.15, sv === 6 ? 0x6a5a40 : U.pick([0xffe6b8, 0xfff2d8, 0xe6f0ff, 0xffdca0])); } // 店裡透出來的光
      if (A) { // 騎樓柱與雜物
        const cl = fm.P(u, -A * 0.5), cs = fm.bx(1.3, 0.16); GLOW(cl[0], yS - 0.15, cl[1], cs[0], 0.05, cs[1], 0xfff3d8);                               // 騎樓日光燈
        if (!o.home) {
          const hp = fm.P(k * seg + seg * 0.22, -A * 0.5), hs = fm.bx(0.07, 1.5); signB(nm, false).box(hp[0], 2.86, hp[1], hs[0], 0.42, hs[1]);        // 垂直走道的吊牌
          for (const q of [-0.6, 0.6]) { const hq = fm.P(k * seg + seg * 0.22, -A * 0.5 + q); B.det.box(hq[0], 3.2, hq[1], 0.03, 0.3, 0.03, { color: 0x4a4a4c, top: false }); }
        }
        const c = fm.P(k * seg, -0.3); C(c[0], 1.8, c[1], 0.55, 3.4, 0.55, WALLC[v], { top: false }); thin(c[0], c[1], 0.3, 3.4);
        B.det.box(c[0], 0.3, c[1], 0.63, 0.36, 0.63, { color: MDshade(WALLC[v], 0.68) }); B.det.box(c[0], 3.36, c[1], 0.66, 0.1, 0.66, { color: MDshade(WALLC[v], 0.8), top: false, bottom: true }); // 柱腳、柱頭
        const r = Math.random();
        if (r < 0.34) { const g = fm.P(k * seg + 0.75, -0.45); planter(g[0], g[1]); if (r < 0.16) { const g2 = fm.P(k * seg + 1.35, -0.4); planter(g2[0], g2[1]); } } // 門口的盆栽
        else if (r < 0.42 && !open) { const g = fm.P(k * seg + 1.0, -2.0); vending(g[0], g[1], face === 'n' || face === 's'); }
        if (!o.home && Math.random() < 0.3) FB(fm, u, yS + 0.02, 1.0, seg - 0.6, 0.06, 1.7, U.pick([0x2e7d5a, 0x2a5fa8, 0xa83a2a, 0xd8d8d8, 0xe6b422]), { bottom: true });   // 伸出騎樓的鐵皮遮雨棚
      }
    }
    if (A) { const c = fm.P(fm.len, -0.3); C(c[0], 1.8, c[1], 0.55, 3.4, 0.55, WALLC[v], { top: false }); thin(c[0], c[1], 0.3, 3.4); }
  }
  /* 臨街立面的立體細節：陽台、欄杆、曬衣、冷氣室外機、鐵窗、遮雨棚 */
  function facadeDetail(fm, yb, h, v, style) {
    const floors = Math.floor((h - yb + 0.05) / 3.2), bays = Math.floor(fm.len / 4), trim = MDshade(WALLC[v], 0.8);
    for (let f = 0; f <= Math.min(floors, 9); f++) FB(fm, fm.len / 2, yb + f * 3.2 - 0.03, 0.06, fm.len, 0.15, 0.13, trim);                          // 每層的樓板線
    { const p = fm.P(0.32, 0.1), q = fm.P(fm.len - 0.32, 0.1); TB([p[0], yb, p[1]], [p[0], h + 0.1, p[1]], 0.055, 0x8a8f96, 5); if (fm.len > 12) TB([q[0], yb, q[1]], [q[0], h + 0.1, q[1]], 0.045, 0x9a8f80, 5); } // 排水管
    for (let f = 0; f < floors; f++) for (let k = 0; k < bays; k++) {
      const u = k * 4 + 2, fy = yb + f * 3.2, r = Math.random();
      if (f < 5 && !(style === 1 || (style === 3 && (f + k) % 2 === 0))) FB(fm, u, fy + 1.04, 0.08, 3.05, 0.07, 0.17, 0xd9d6cf);                   // 窗台
      if (style === 1 || (style === 3 && (f + k) % 2 === 0)) {
        FB(fm, u, fy + 0.08, 0.5, 3.3, 0.14, 1.0, 0xb8b4aa);
        if ((v + f) % 2) FB(fm, u, fy + 0.6, 0.96, 3.3, 0.95, 0.09, WALLC[v]);
        else { FB(fm, u, fy + 1.06, 0.96, 3.3, 0.06, 0.06, 0x3a3a3c, { bottom: false }); FB(fm, u, fy + 0.6, 0.96, 3.2, 0.03, 0.02, 0x3a3a3c, { bottom: false }); for (const q of [-1.55, 0, 1.55]) FB(fm, u + q, fy + 0.58, 0.96, 0.05, 0.92, 0.05, 0x3a3a3c, { top: false, bottom: false }); }
        if (r < 0.2) { FB(fm, u, fy + 2.3, 0.75, 3.0, 0.03, 0.03, 0x888888); for (let q = -1; q <= 1; q += 1) FB(fm, u + q, fy + 1.92, 0.75, 0.5, 0.7, 0.03, U.pick([0xd94f4f, 0xf2f2f2, 0x4f7fd9, 0xe6b422, 0x333333])); }
      } else if (style === 2 || style === 3) {
        if (r < 0.3) { FB(fm, u + 1.0, fy + 0.7, 0.2, 0.78, 0.52, 0.34, 0xdadad6); FB(fm, u + 1.0, fy + 0.7, 0.38, 0.5, 0.36, 0.02, 0x555555); }
        else if (r < 0.42) {
          FB(fm, u, fy + 1.05, 0.25, 3.0, 0.04, 0.5, 0x4a4a4c); FB(fm, u, fy + 2.65, 0.25, 3.0, 0.04, 0.5, 0x4a4a4c);
          for (let q = -1.45; q <= 1.45; q += 0.97) FB(fm, u + q, fy + 1.85, 0.48, 0.04, 1.6, 0.04, 0x4a4a4c, { top: false });
        } else if (r < 0.5) FB(fm, u, fy + 2.78, 0.4, 3.0, 0.05, 0.85, U.pick([0x2e7d5a, 0x2a5fa8, 0xd8d8d8, 0xa83a2a]));
      } else if (r < 0.26) { FB(fm, u + 1.0, fy + 0.7, 0.2, 0.78, 0.52, 0.34, 0xdadad6); FB(fm, u + 1.0, fy + 0.7, 0.38, 0.5, 0.36, 0.02, 0x555555); FB(fm, u + 1.0, fy + 0.42, 0.2, 0.7, 0.04, 0.36, 0x6a6a6c); }
      else if (r < 0.34) FB(fm, u, fy + 2.78, 0.4, 3.0, 0.05, 0.85, U.pick([0x2e7d5a, 0x2a5fa8, 0xd8d8d8, 0xa83a2a]));
    }
  }
  facadeDetail = withDet(facadeDetail);
  /* 屋頂：女兒牆、樓梯間、不鏽鋼水塔、天線、頂樓加蓋、鴿舍、廣告看板 */
  function roofDetail(x0, z0, x1, z1, h, v, face, plain) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, y = h + 0.2;
    C(cx, h + 0.15, cz, w + 0.1, 0.1, d + 0.1, 0x77787a);
    C(cx, y + 0.4, z0 + 0.1, w, 0.8, 0.2, WALLC[v]); C(cx, y + 0.4, z1 - 0.1, w, 0.8, 0.2, WALLC[v]);
    C(x0 + 0.1, y + 0.4, cz, 0.2, 0.8, d - 0.4, WALLC[v]); C(x1 - 0.1, y + 0.4, cz, 0.2, 0.8, d - 0.4, WALLC[v]);
    if (plain || w < 7 || d < 7) return;
    const rx = () => cx + U.rand(-w * 0.28, w * 0.28), rz = () => cz + U.rand(-d * 0.28, d * 0.28);
    if (Math.random() < 0.6) { const sx = rx(), sz = rz(); C(sx, y + 1.3, sz, 2.8, 2.6, 2.8, WALLC[v]); C(sx, y + 2.68, sz, 3.1, 0.16, 3.1, 0x6a6a6c); C(sx, y + 1.0, sz + 1.41, 0.9, 2.0, 0.04, 0x4a3a2a); }
    if (h > 9 && Math.random() < 0.65) {
      const tx = rx(), tz = rz();
      CY(tx, y + 2.1, tz, 0.75, 0.75, 1.5, 10, 0xc9cdd2); EL(tx, y + 2.85, tz, 0.75, 0.22, 0.75, 0xc9cdd2, { t1: H2, w: 10, h: 3 });
      for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) C(tx + sx, y + 0.68, tz + sz, 0.07, 1.35, 0.07, 0x8a8a8a, { top: false });
    }
    if (Math.random() < 0.3) { // 太陽能熱水器
      const ax = rx(), az = rz();
      B.col.setM(Batch.M(ax, y + 0.78, az, -0.5, 0, 0)); B.col.box(0, 0, 0, 1.9, 0.08, 1.3, { color: 0x1c2a44, bottom: true }); B.col.box(0, 0.05, 0, 1.7, 0.02, 1.1, { color: 0x2f4a7a }); B.col.setM(null);
      B.col.setM(Batch.M(ax, y + 1.28, az - 0.72, 0, 0, H2)); B.col.cyl(0, 0, 0, 0.26, 0.26, 2.0, 8, { color: 0xc9cdd2 }); B.col.setM(null);
      for (const sx of [-0.8, 0.8]) C(ax + sx, y + 0.52, az - 0.6, 0.06, 1.04, 0.06, 0x8a8a8a, { top: false });
    }
    if (Math.random() < 0.22) { const ax = rx(), az = rz(); TB([ax, y, az], [ax, y + 1.1, az], 0.04, 0x8a8a8a); B.col.setM(Batch.M(ax, y + 1.3, az, -0.75, U.rand(0, 6), 0)); B.col.ell(0, 0, 0, 0.52, 0.1, 0.52, { color: 0xdcdcdc, w: 10, h: 4 }); B.col.setM(null); } // 小耳朵
    if (Math.random() < 0.25) { const ax = rx(), az = rz(); TB([ax, y, az], [ax, y + 3.6, az], 0.03, 0x8a8a8a); for (const q of [2.6, 3.0, 3.3]) C(ax, y + q, az, 1.0 - (q - 2.6), 0.03, 0.03, 0x8a8a8a); }
    if (h < 26 && Math.random() < 0.25) { // 頂樓加蓋
      const ax = cx + U.rand(-1, 1), az = cz + U.rand(-1, 1), aw = w * 0.5, ad = d * 0.45, c = U.pick([0x3f7a5a, 0x7a3f3f, 0x4a6a8a, 0x8a8a8a]);
      C(ax, y + 1.3, az, aw, 2.6, ad, 0xd8d3c8); C(ax, y + 2.72, az, aw + 0.7, 0.14, ad + 0.7, c);
      for (let q = -aw / 2; q <= aw / 2; q += 0.7) C(ax + q, y + 2.8, az, 0.06, 0.05, ad + 0.7, MDshade(c, 0.8));
    }
    if (Math.random() < 0.05) { const ax = rx(), az = rz(); C(ax, y + 1.9, az, 2.4, 1.5, 1.8, 0x3f7a5a); C(ax, y + 2.72, az, 2.7, 0.12, 2.1, 0xa83a2a); for (const sx of [-1, 1]) for (const sz of [-0.7, 0.7]) C(ax + sx, y + 0.58, az + sz, 0.08, 1.15, 0.08, 0x6a4a2a, { top: false }); }
    if (face && h > 12 && Math.random() < 0.09) { // 屋頂廣告看板
      const fm = faceMap(face, x0, z0, x1, z1), u = fm.len / 2, p = fm.P(u, -0.4), s = fm.bx(Math.min(8, fm.len - 2), 0.2);
      signB(U.pick(ADS), false).box(p[0], y + 3.1, p[1], s[0], 2.6, s[1]);
      for (const q of [-2.5, 2.5]) { const p2 = fm.P(u + q, -0.7); TB([p2[0], y, p2[1]], [p2[0], y + 4.3, p2[1]], 0.06, 0x4a4a4c); }
    }
  }
  const MDshade = G.models.shade;
  function building(x0, z0, x1, z1, h, face, o) {
    o = o || {};
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const v = o.variant !== undefined ? o.variant : U.randi(0, 5);
    const arc = !!face && !o.noArcade && h >= 6.4 && ((face === 'n' || face === 's') ? d : w) > 8;
    const A = arc ? 2.6 : 0, yb = arc ? 3.5 : 0.1;
    B.fac[v].box(cx, (yb + h + 0.1) / 2, cz, w, h + 0.1 - yb, d, { tw: 16, th: 12.8, top: false });
    let gx0 = x0, gz0 = z0, gx1 = x1, gz1 = z1, D = 0;
    const depth = (face === 'n' || face === 's') ? d : w;
    if (arc && !o.name && !o.plain && depth - A >= 7 && Math.random() < 0.72) D = Math.min(7.5, depth - A - 1.5); // 這棟的一樓可以走進去
    if (arc) { // 騎樓：一樓退縮，上面的樓層挑出
      if (face === 'n') gz0 += A + D; else if (face === 's') gz1 -= A + D; else if (face === 'w') gx0 += A + D; else gx1 -= A + D;
      C((gx0 + gx1) / 2, yb / 2 + 0.05, (gz0 + gz1) / 2, gx1 - gx0, yb - 0.1, gz1 - gz0, WALLC[v], { top: false });
      const sx0 = face === 'e' ? gx1 + D : x0, sx1 = face === 'w' ? gx0 - D : x1, sz0 = face === 's' ? gz1 + D : z0, sz1 = face === 'n' ? gz0 - D : z1;
      B.col.box((sx0 + sx1) / 2, yb - 0.05, (sz0 + sz1) / 2, sx1 - sx0, 0.1, sz1 - sz0, { color: 0xd8d3c8, top: false, sides: false, bottom: true });
      B.g.plane(sx0, sz0, sx1, sz1, 0.135, U.pick([0xa8a29a, 0x8f9aa0, 0xb0a090, 0x9a8f86, 0x7f8a80, 0xb8b0a8]));
    }
    W.addCollider(gx0, gz0, gx1, gz1, h + 0.6);
    roofDetail(x0, z0, x1, z1, h, v, face, !!o.plain);
    if (face) {
      storefront(x0, z0, x1, z1, h, face, o, A, v, D);
      if (!o.noDetail) facadeDetail(faceMap(face, x0, z0, x1, z1), yb, h, v, o.style !== undefined ? o.style : U.pick([0, 1, 1, 2, 2, 3]));
    }
  }
  /* 沿街區四邊排建物，中間留天井與防火巷 */
  function genEdges(r, o) {
    o = o || {};
    const res = o.reserve || [], edges = o.edges || 'nsew', tall = o.tall || 0, dmin = o.dmin || 13, dmax = o.dmax || 18;
    const free = (a, b, c, d) => !res.some(q => a < q.x1 && c > q.x0 && b < q.z1 && d > q.z0);
    const H = () => (Math.random() < tall ? U.randi(8, 14) : U.randi(2, 6)) * 3.2;
    const hasN = edges.includes('n'), hasS = edges.includes('s');
    const bo = o.b;
    const run = (from, to, fn) => {
      let a = from;
      while (a < to - 6) {
        let w = U.rand(7, 14); if (to - (a + w) < 8) w = to - a;
        fn(a, a + w, U.rand(dmin, dmax));
        a += w + ((Math.random() < 0.18 && to - (a + w) > 12) ? 3 : 0);
      }
    };
    if (hasN) run(r.x0, r.x1, (a, b, d) => { if (free(a, r.z0, b, r.z0 + d)) building(a, r.z0, b, r.z0 + d, H(), 'n', bo); });
    if (hasS) run(r.x0, r.x1, (a, b, d) => { if (free(a, r.z1 - d, b, r.z1)) building(a, r.z1 - d, b, r.z1, H(), 's', bo); });
    const za = r.z0 + (hasN ? dmax + 1.5 : 0), zb = r.z1 - (hasS ? dmax + 1.5 : 0);
    if (edges.includes('w')) run(za, zb, (a, b, d) => { if (free(r.x0, a, r.x0 + d, b)) building(r.x0, a, r.x0 + d, b, H(), 'w', bo); });
    if (edges.includes('e')) run(za, zb, (a, b, d) => { if (free(r.x1 - d, a, r.x1, b)) building(r.x1 - d, a, r.x1, b, H(), 'e', bo); });
  }

  /* ----- 地面、人行道、標線 ----- */
  B.road.plane(-460, -460, 460, 460, 0, 0xffffff, 8);
  const slab = (x0, z0, x1, z1) => { B.walk.plane(x0, z0, x1, z1, 0.12, 0xffffff, 3); B.g.box((x0 + x1) / 2, 0.06, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0, { color: 0xa9a9a2, top: false }); };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const x0 = RX[i] + 8, x1 = RX[i + 1] - 8, z0 = RZ[j] + 8, z1 = RZ[j + 1] - 8;
    slab(x0, z0, x1, z1);
    B.g.plane(x0 - 0.22, z0 - 0.22, x1 + 0.22, z0 - 0.06, 0.022, 0xd8b227); B.g.plane(x0 - 0.22, z1 + 0.06, x1 + 0.22, z1 + 0.22, 0.022, 0xd8b227); // 黃色路緣線
    B.g.plane(x0 - 0.22, z0, x0 - 0.06, z1, 0.022, 0xd8b227); B.g.plane(x1 + 0.06, z0, x1 + 0.22, z1, 0.022, 0xd8b227);
    for (const cx of [x0, x1]) for (const cz of [z0, z1]) { const sx = cx === x0 ? 1 : -1, sz = cz === z0 ? 1 : -1; // 路口轉角紅線
      B.g.plane(Math.min(cx, cx + sx * 9), cz - sz * 0.22 - 0.08, Math.max(cx, cx + sx * 9), cz - sz * 0.22 + 0.08, 0.026, 0xc62828);
      B.g.plane(cx - sx * 0.22 - 0.08, Math.min(cz, cz + sz * 9), cx - sx * 0.22 + 0.08, Math.max(cz, cz + sz * 9), 0.026, 0xc62828);
    }
  }
  slab(-460, -460, 460, -308); slab(-460, 308, 460, 460); slab(-460, -308, -308, 308); slab(308, -308, 460, 308);
  for (const R of RX) {
    B.g.plane(R - 0.22, -308, R - 0.08, 308, 0.02, 0xd8b227); B.g.plane(R + 0.08, -308, R + 0.22, 308, 0.02, 0xd8b227); // 雙黃線
    B.g.plane(-308, R - 0.22, 308, R - 0.08, 0.02, 0xd8b227); B.g.plane(-308, R + 0.08, 308, R + 0.22, 0.02, 0xd8b227);
    for (const o of [-4, 4]) for (let a = -306; a < 306; a += 8) {
      B.g.plane(R + o - 0.07, a, R + o + 0.07, a + 3.5, 0.02, 0xdddddd);
      B.g.plane(a, R + o - 0.07, a + 3.5, R + o + 0.07, 0.02, 0xdddddd);
    }
  }
  const HEAD = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const X of RX) for (const Z of RZ) {
    B.road.plane(X - 8, Z - 8, X + 8, Z + 8, 0.035, 0xffffff, 8);
    if ((Math.abs(X) < 200 && Math.abs(Z) < 200) && (X + Z) % 240 === 0) { // 黃網線（幾個主要路口）
      for (const e of [[-7.6, -7.6, 7.6, -7.4], [-7.6, 7.4, 7.6, 7.6], [-7.6, -7.6, -7.4, 7.6], [7.4, -7.6, 7.6, 7.6]]) B.g.plane(X + e[0], Z + e[1], X + e[2], Z + e[3], 0.052, 0xd8b227);
      for (let k = -6; k <= 6; k += 3) for (const sg of [1, -1]) { B.g.setM(Batch.M(X + k, 0.05, Z, 0, sg * Math.PI / 4, 0)); B.g.box(0, 0, 0, 0.16, 0.004, Math.min(21, (7.5 - Math.abs(k)) * 2.83 + 0.2), { color: 0xd8b227, sides: false }); B.g.setM(null); }
    }
    for (const s of [-10, 10]) for (let k = -7; k < 7; k += 1.4) { // 斑馬線
      B.g.plane(X + k, Z + s - 1.5, X + k + 0.7, Z + s + 1.5, 0.05, 0xe6e6e6);
      B.g.plane(X + s - 1.5, Z + k, X + s + 1.5, Z + k + 0.7, 0.05, 0xe6e6e6);
    }
    for (const hd of HEAD) {
      const dx = hd[0], dz = hd[1], rx = -dz, rz = dx;
      // 這個方向的來車是否存在（最外圈的路口沒有從地圖外開進來的車）
      if ((dx > 0 && X <= -300) || (dx < 0 && X >= 300) || (dz > 0 && Z <= -300) || (dz < 0 && Z >= 300)) continue;
      signal(X, Z, dx, dz);
      const sx = X - dx * 12.4 + rx * 4, sz = Z - dz * 12.4 + rz * 4; // 停止線
      if (dz !== 0) B.g.plane(sx - 3.8, sz - 0.2, sx + 3.8, sz + 0.2, 0.05, 0xe6e6e6); else B.g.plane(sx - 0.2, sz - 3.8, sx + 0.2, sz + 3.8, 0.05, 0xe6e6e6);
      DEC(1, X - dx * 19 + rx * 2, Z - dz * 19 + rz * 2, 1.9, 4.2, dx, dz); DEC(2, X - dx * 19 + rx * 6, Z - dz * 19 + rz * 6, 1.9, 4.2, dx, dz); // 車道箭頭
      DEC(4, X + dx * 5.6 + rx * 5.4, Z + dz * 5.6 + rz * 5.4, 3.4, 1.9, dx, dz, 0.045);                                                         // 機車待轉區
      if (Math.random() < 0.3) DEC(3, X - dx * 45 + rx * 4, Z - dz * 45 + rz * 4, 2.6, 2.6, dx, dz);                                             // 慢
    }
  }

  /* ----- 各種街區 ----- */
  const gens = {
    shops(r) { genEdges(r, { tall: 0.28 }); },
    res(r) { genEdges(r, { tall: 0.08, b: { home: true } }); for (let i = 0; i < 5; i++) tree(r.cx + U.rand(-16, 16), r.cz + U.rand(-16, 16)); },
    river(r) { // 老街溪河濱
      GR(r.x0 - 3, r.z0 - 3, r.x1 + 3, r.z1 + 3);
      B.water.plane(-255, r.z0, -225, r.z1, 0.16, 0xffffff);
      for (const x of [-255.4, -224.6]) { C(x, 0.6, r.cz, 0.5, 1.0, 96.6, 0x9a9a92); for (let z = r.z0 + 2; z < r.z1; z += 4) CY(x, 1.2, z, 0.13, 0.13, 0.22, 6, 0x8a8a84); }
      C(-240, 0.6, r.z0 - 0.25, 31, 1.0, 0.5, 0x9a9a92); C(-240, 0.6, r.z1 + 0.25, 31, 1.0, 0.5, 0x9a9a92);
      W.addCollider(-255.6, r.z0 - 0.5, -224.4, r.z1 + 0.5, 1.1);
      for (let i = 0; i < 9; i++) EL(U.rand(-253, -227), 0.2, U.rand(r.z0 + 3, r.z1 - 3), U.rand(0.5, 1.3), U.rand(0.25, 0.5), U.rand(0.5, 1.1), 0x7f7f78, { w: 7, h: 4 }); // 溪石
      B.g.plane(-215, r.z0 - 3, -212, r.z1 + 3, 0.15, 0x9c4a3a); B.g.plane(-213.6, r.z0 - 3, -213.4, r.z1 + 3, 0.155, 0xf2f2f2); // 自行車道
      for (let z = r.z0 + 6; z < r.z1 - 9; z += 13) { tree(-262 + U.rand(-2, 2), z); tree(-219, z + 6); tree(-203 + U.rand(-2, 2), z + 3); tree(-280 + U.rand(-3, 3), z + 8); }
      for (let z = r.z0 + 20; z < r.z1; z += 30) { bench(-221.5, z, false); lampPost(-209.5, z + 10, -1, 0); }
      for (let i = 0; i < 6; i++) { const fx = U.rand(-285, -262), fz = U.rand(r.z0 + 4, r.z1 - 4); EL(fx, 0.34, fz, 0.8, 0.3, 0.8, U.pick([0xe74c3c, 0xf1c40f, 0xff8fb1, 0xffffff]), { w: 7, h: 4, t1: H2 }); } // 花圃
    },
    ware(r) { // 鐵皮倉庫區
      B.g.plane(r.x0, r.z0, r.x1, r.z1, 0.14, 0x56585b);
      const shed = (x0, z0, x1, z1, h, color) => {
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
        C(cx, h / 2 + 0.1, cz, w, h, d, color);
        B.col.setM(Batch.M(cx, h + 0.75, cz - d / 4, -0.22, 0, 0)); B.col.box(0, 0, 0, w + 0.8, 0.12, d / 2 + 0.5, { color: 0x3a3f45, bottom: true }); B.col.setM(null);
        B.col.setM(Batch.M(cx, h + 0.75, cz + d / 4, 0.22, 0, 0)); B.col.box(0, 0, 0, w + 0.8, 0.12, d / 2 + 0.5, { color: 0x3a3f45, bottom: true }); B.col.setM(null);
        for (let x = x0 + 1; x < x1; x += 1.4) { C(x, h / 2 + 0.1, z1 + 0.03, 0.07, h, 0.06, MDshade(color, 0.72), { top: false }); C(x, h / 2 + 0.1, z0 - 0.03, 0.07, h, 0.06, MDshade(color, 0.72), { top: false }); }
        C(cx, 1.9, z1 + 0.06, Math.min(6, w * 0.4), 3.6, 0.08, 0x8f959c); for (let y = 0.4; y < 3.6; y += 0.4) C(cx, y, z1 + 0.11, Math.min(6, w * 0.4), 0.04, 0.02, 0x6a7078); // 鐵捲門
        W.addCollider(x0, z0, x1, z1, h + 1.4);
      };
      shed(-164, -284, -130, -250, 8, 0x3f6f9f); shed(-110, -284, -76, -240, 9, 0x4f8f6a); shed(-164, -230, -120, -198, 7, 0x8a8f96);
      const cont = (x, z, alongX, color) => {
        const w = alongX ? 6 : 2.4, d = alongX ? 2.4 : 6; C(x, 1.4, z, w, 2.6, d, color);
        for (let q = -2.6; q <= 2.6; q += 0.52) { if (alongX) { C(x + q, 1.4, z + 1.22, 0.1, 2.5, 0.05, MDshade(color, 0.78), { top: false }); C(x + q, 1.4, z - 1.22, 0.1, 2.5, 0.05, MDshade(color, 0.78), { top: false }); } else { C(x + 1.22, 1.4, z + q, 0.05, 2.5, 0.1, MDshade(color, 0.78), { top: false }); C(x - 1.22, 1.4, z + q, 0.05, 2.5, 0.1, MDshade(color, 0.78), { top: false }); } }
        W.addCollider(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 2.7);
      };
      cont(-104, -214, true, 0xb5452a); cont(-90, -222, false, 0x2a6fb5); cont(-116, -262, false, 0xc9a227); cont(-97, -203, true, 0x3a8a4a); cont(-126, -272, false, 0x8a3a3a);
      for (const q of [[-112, -200], [-88, -236], [-124, -244], [-80, -196]]) { for (let k = 0; k < 3; k++) CY(q[0] + (k % 2) * 0.7, 0.58, q[1] + (k > 1 ? 0.7 : 0), 0.3, 0.3, 0.9, 10, U.pick([0x2a5fa8, 0xc0392b, 0x555555])); thin(q[0] + 0.3, q[1] + 0.3, 0.7, 1.1); } // 油桶
      for (const q of [[-100, -196], [-84, -224]]) { for (let k = 0; k < 4; k++) C(q[0], 0.2 + k * 0.16, q[1], 1.2, 0.14, 1.0, 0xb08a5a); thin(q[0], q[1], 0.6, 0.9); } // 棧板
      label('大園冷凍倉儲', 16, 2.2, -93, 6.8, -239.9, 0, '#1b3a5a', '#ffffff');
      C(-75, 0.62, -232, 1.2, 1.0, 2.4, 0x4a3a2a); W.addCollider(-75.6, -233.2, -74.4, -230.8, 1.1);
      B.glow.box(-75, 1.2, -232, 0.5, 0.15, 0.9, { color: 0xb84dff });
      C(-75, 1.2, -232.8, 0.5, 0.2, 0.4, 0x222222); C(-75, 1.18, -231.4, 0.6, 0.12, 0.3, 0x3a3a3a);
      W.shops.push({ id: 'black', name: '黑市阿龍', x: -78, z: -232, r: 2.6, icon: '黑', color: '#b84dff' });
    },
    hosp(r) { // 中壢醫院
      building(-160, -162, -100, -112, 32, null, { variant: 0, plain: true });
      building(-100, -162, -80, -130, 19.2, null, { variant: 0, plain: true });
      label('中壢醫院', 24, 4.5, -130, 27.5, -111.85, 0, '#ffffff', '#0a7a3a');
      C(-130, 21.5, -111.9, 3.4, 1.1, 0.2, 0xd22a2a); C(-130, 21.5, -111.86, 1.1, 3.4, 0.2, 0xd22a2a);
      C(-130, 3.9, -107.5, 18, 0.4, 9, 0xe8e8e8); C(-130, 4.5, -103.1, 18, 1.2, 0.3, 0xd22a2a);
      label('急診 EMERGENCY', 10, 1, -130, 4.5, -102.9, 0, '#d22a2a', '#ffffff');
      C(-130, 1.7, -111.9, 8, 3.2, 0.2, 0x1d2a36); for (const x of [-132, -130, -128]) C(x, 1.7, -111.78, 0.08, 3.2, 0.06, 0xb8bcc2, { top: false });
      for (const x of [-138, -122]) { CY(x, 1.95, -103.6, 0.28, 0.28, 3.6, 10, 0xd8d8d8); W.addCollider(x - 0.3, -103.9, x + 0.3, -103.3, 3.8, true); }
      B.g.plane(-142, -106, -118, -99, 0.135, 0xc8c2b8); C(-124, 0.2, -98.5, 6, 0.16, 1.2, 0xb0aaa0); // 無障礙坡道
      for (const x of [-146, -114]) planter(x, -104);
      bench(-150, -108, true); bench(-110, -108, true);
      W.shops.push({ id: 'hospital', name: '中壢醫院急診', x: -130, z: -100, r: 3, icon: '醫', color: '#ff5a5a' });
      for (const p of [[-152, -90], [-108, -90], [-90, -104], [-162, -104], [-90, -80]]) tree(p[0], p[1]);
      W.parkCars.push({ x: -156, z: -84, yaw: 0 }, { x: -150, z: -84, yaw: 0 });
      for (const x of [-159, -153, -147]) B.g.plane(x - 0.07, -88, x + 0.07, -80, 0.135, 0xf2f2f2);
    },
    cvs(r) {
      genEdges(r, { tall: 0.28, reserve: [{ x0: -9, z0: -90, x1: 9, z1: -72 }] });
      building(-8, -88, 8, -72, 6.4, 's', { variant: 0, name: '好鄰居便利商店', plain: true, noArcade: true, noDetail: true });
      B.glow.box(0, 4.55, -71.4, 16, 0.25, 0.3, { color: 0x39d98a }); B.glow.box(0, 3.1, -71.4, 16, 0.2, 0.3, { color: 0xff8a2a });
      bench(-5.5, -71.2, true); bin(6.6, -71.3); vending(4.8, -71.5, true);
      W.shops.push({ id: 'cvs', name: '好鄰居便利商店', x: 0, z: -69.6, r: 2.6, icon: '超', color: '#39d98a' });
    },
    cloth(r) {
      genEdges(r, { tall: 0.28, reserve: [{ x0: -9, z0: 270, x1: 9, z1: 288 }] });
      building(-8, 272, 8, 288, 9.6, 's', { variant: 2, name: '潮流服飾', plain: true, noArcade: true });
      W.shops.push({ id: 'cloth', name: '潮流服飾店', x: 0, z: 290.4, r: 2.6, icon: '衣', color: '#ff8fd0' });
    },
    gas(r) { // 加油站
      genEdges(r, { tall: 0.28, reserve: [{ x0: 192, z0: -119, x1: 239, z1: -72 }] });
      B.g.plane(192, -118, 238, -72, 0.14, 0x3a3b3f);
      C(214, 5.3, -94, 22, 0.6, 14, 0xf2f2f2); C(214, 5.4, -86.9, 22, 1.4, 0.2, 0xd22a2a); C(214, 5.4, -101.1, 22, 1.4, 0.2, 0xd22a2a);
      label('中壢加油站', 12, 1.2, 214, 5.4, -86.78, 0, '#d22a2a', '#ffffff');
      for (const x of [206, 214, 222]) for (const z of [-90, -98]) B.glow.box(x, 4.96, z, 2.4, 0.06, 1.2, { color: 0xfff6dc });
      for (const x of [206, 222]) {
        CY(x, 2.6, -94, 0.3, 0.3, 5, 10, 0xd8d8d8); W.addCollider(x - 0.35, -94.35, x + 0.35, -93.65, 5, true);
        C(x, 0.2, -94, 1.6, 0.2, 11, 0xb8b8b0);
        for (const z of [-90, -98]) {
          C(x, 1.05, z, 0.8, 1.6, 0.5, 0xd22a2a); C(x, 1.5, z, 0.82, 0.4, 0.52, 0x222222); GLOW(x, 1.5, z, 0.6, 0.26, 0.54, 0x9fe8ff);
          TB([x + 0.3, 1.2, z], [x + 0.55, 0.6, z + 0.3], 0.025, 0x151515); TB([x - 0.3, 1.2, z], [x - 0.55, 0.6, z - 0.3], 0.025, 0x151515);
          W.addCollider(x - 0.4, z - 0.25, x + 0.4, z + 0.25, 1.7);
        }
      }
      C(230, 1.85, -111, 10, 3.4, 6, 0xe8e8e8); C(230, 3.7, -111, 10.4, 0.3, 6.4, 0xd22a2a); C(230, 1.7, -107.95, 6, 2.6, 0.1, 0x1d2a36); W.addCollider(225, -114, 235, -108, 3.6);
      C(196, 3.6, -76, 0.4, 7, 0.4, 0xd8d8d8); C(196, 5.6, -76, 2.6, 3.2, 0.5, 0xd22a2a); thin(196, -76, 0.3, 7); // 油價立牌
      label('92  95  98', 2.3, 0.6, 196, 6.4, -75.73, 0, '#ffffff', '#d22a2a'); label('31.5 33.0 35.0', 2.3, 0.6, 196, 5.5, -75.73, 0, '#151515', '#ffd24d');
      W.shops.push({ id: 'gas', name: '中壢加油站', x: 214, z: -94, r: 8, veh: true, icon: '油', color: '#ff8a2a' });
    },
    police(r) { // 中壢分局
      building(90, -162, 150, -122, 16, null, { variant: 4, plain: true });
      C(120, 9.7, -121.85, 60, 0.9, 0.2, 0x1b3fae);
      label('中壢分局', 20, 3.2, 120, 13, -121.8, 0, '#1b2a6b', '#ffffff');
      label('POLICE 警察局', 10, 1.2, 120, 4.7, -121.8, 0, '#ffffff', '#1b2a6b');
      C(120, 1.7, -121.9, 6, 3.2, 0.2, 0x1d2a36); C(120, 3.6, -120.6, 10, 0.3, 3, 0xe8e8e8);
      for (const x of [116, 124]) { CY(x, 1.85, -119.4, 0.22, 0.22, 3.5, 8, 0xd8d8d8); thin(x, -119.4, 0.25, 3.5); }
      B.glow.box(120, 4.1, -119.1, 0.5, 0.5, 0.5, { color: 0xff3030 });
      for (const x of [98, 104, 110]) { W.policePark.push({ x, z: -100, yaw: 0 }); B.g.plane(x - 2.9, -104, x - 2.76, -96, 0.135, 0xf2f2f2); }
      B.g.plane(113.1, -104, 113.24, -96, 0.135, 0xf2f2f2);
      TB([140, 0.1, -112], [140, 10.1, -112], 0.07, 0xcccccc); C(140.9, 9.3, -112, 1.6, 1.1, 0.05, 0xd22a2a); C(140.5, 9.57, -111.96, 0.8, 0.55, 0.05, 0x1b2a9b); EL(140, 10.15, -112, 0.12, 0.12, 0.12, 0xd4af37, { w: 6, h: 4 });
      for (const x of [84, 156]) { C(x, 0.6, -76, 0.5, 1.0, 0.5, 0xe8e8e8); C(x, 1.0, -76 + (x < 100 ? 0 : 0), 0.14, 0.14, 0.14, 0xff3030); }
      for (const p of [[80, -90], [160, -90], [160, -150], [80, -150]]) tree(p[0], p[1]);
    },
    campus(r) { // 中壢大學
      GR(r.x0, r.z0, r.x1, r.z1);
      building(78, -282, 118, -262, 16, null, { variant: 5, plain: true });
      building(130, -282, 164, -240, 19.2, null, { variant: 5, plain: true });
      building(78, -250, 100, -215, 12.8, null, { variant: 5, plain: true });
      label('圖書館', 10, 2, 98, 13.6, -261.9, 0, '#7a2a1a', '#ffffff');
      label('工學院', 10, 2, 129.9, 16.5, -261, -H2, '#7a2a1a', '#ffffff');
      B.g.plane(126, -234, 166, -196, 0.15, 0xa5502e); GR(131, -229, 161, -201);
      for (let k = 0; k < 4; k++) { B.g.plane(126.6 + k * 1.1, -234, 126.7 + k * 1.1, -196, 0.155, 0xf2f2f2); B.g.plane(165.3 - k * 1.1, -234, 165.4 - k * 1.1, -196, 0.155, 0xf2f2f2); } // 跑道線
      ST(116, -262, 124, -192, 0.15);
      for (const x of [111, 129]) { C(x, 2.6, -193, 1.6, 5, 1.6, 0x8a3a2a); C(x, 5.3, -193, 1.9, 0.3, 1.9, 0xd8d3c8); EL(x, 5.75, -193, 0.4, 0.4, 0.4, 0xfff1c4, { w: 8, h: 5 }); W.addCollider(x - 0.8, -193.8, x + 0.8, -192.2, 5); }
      C(120, 5.7, -193, 20, 1.4, 1.2, 0x8a3a2a);
      label('中壢大學', 12, 1.2, 120, 5.7, -192.35, 0, '#8a3a2a', '#ffe9a0');
      C(120, 1.0, -230, 3, 2, 3, 0x9a9a92); EL(120, 2.9, -230, 0.7, 0.9, 0.5, 0x7a6a4a, { w: 8, h: 6 }); thin(120, -230, 1.6, 2); // 銅像
      for (const z of [-205, -218, -245]) { bench(114.6, z, false); lampPost(125.4, z + 6, -1, 0); }
      for (const p of [[106, -200], [106, -212], [108, -226], [110, -240], [108, -254], [128, -250], [128, -238], [104, -258], [86, -205], [94, -200]]) tree(p[0], p[1]);
    },
    temple(r) { // 仁海宮
      ST(-34, -48, 34, 48);
      C(0, 0.6, -18, 40, 1, 28, 0xbdb7aa); W.addCollider(-20, -32, 20, -4, 1.1);
      for (let k = 0; k < 3; k++) C(0, 0.25 + k * 0.28, -3.4 + k * 0.4, 14, 0.28, 1.6 - k * 0.4, 0xa9a39a);
      for (let x = -19; x <= 19; x += 2) { if (Math.abs(x) < 7.5) continue; CY(x, 1.5, -4.2, 0.12, 0.12, 0.8, 6, 0xd8d3c8); } // 石欄杆
      for (const sx of [-1, 1]) C(sx * 13.5, 1.95, -4.2, 12, 0.14, 0.2, 0xd8d3c8);
      C(0, 4.1, -20, 34, 6, 20, 0x8c2f1f); W.addCollider(-17, -30, 17, -10, 12);
      for (const x of [-15, -9, -3, 3, 9, 15]) { CY(x, 4.1, -8.5, 0.42, 0.42, 6, 12, 0xc0301c, { caps: false }); CY(x, 1.3, -8.5, 0.55, 0.5, 0.4, 12, 0xc9a227); CY(x, 6.9, -8.5, 0.5, 0.58, 0.4, 12, 0xc9a227); }
      for (const x of [-8, 0, 8]) { // 門板與門釘
        C(x, 3.0, -9.95, 3.4, 3.8, 0.12, 0x6a1410); C(x, 3.0, -9.87, 0.06, 3.8, 0.04, 0x2a0a08, { top: false });
        if (x === 0) for (let a = -1.2; a <= 1.2; a += 0.6) for (let y = 1.8; y <= 4.2; y += 0.6) EL(a, y, -9.87, 0.07, 0.07, 0.05, 0xd4af37, { w: 5, h: 3 });
      }
      // 屋頂（下層）
      C(0, 7.55, -18, 43, 0.5, 31, 0xd9731a); C(0, 8.05, -18, 38, 0.5, 26, 0xc65a12);
      for (let x = -21; x <= 21; x += 1.2) C(x, 7.86, -18, 0.2, 0.14, 31, 0xb5500f); // 瓦壟
      for (const sz of [-1, 1]) C(0, 8.0, -18 + sz * 15.4, 43.4, 0.34, 0.5, 0x2f8f5a);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.col.tube([sx * 20.5, 8.0, -18 + sz * 15.2], [sx * 24, 9.8, -18 + sz * 17.4], 0.4, 0.1, 6, { color: 0x2f8f5a }); // 翹角
      // 上層
      C(0, 10.4, -20, 24, 3.4, 14, 0x8c2f1f);
      for (let x = -9; x <= 9; x += 3) C(x, 10.4, -12.95, 1.6, 1.6, 0.1, 0xd4af37);
      C(0, 12.45, -20, 31, 0.5, 21, 0xd9731a); C(0, 12.95, -20, 26, 0.5, 16, 0xc65a12);
      for (let x = -15; x <= 15; x += 1.2) C(x, 12.76, -20, 0.2, 0.14, 21, 0xb5500f);
      C(0, 13.75, -20, 23, 0.9, 1.0, 0x2f8f5a);
      for (const sx of [-1, 1]) { B.col.tube([sx * 11, 13.9, -20], [sx * 14.6, 16.2, -20], 0.42, 0.08, 6, { color: 0x2f8f5a }); for (const sz of [-1, 1]) B.col.tube([sx * 14.8, 12.9, -20 + sz * 10.2], [sx * 17.6, 14.5, -20 + sz * 12.2], 0.34, 0.08, 6, { color: 0x2f8f5a }); }
      EL(0, 14.75, -20, 0.6, 0.6, 0.6, 0xffc21f, { w: 10, h: 6 }); CY(0, 14.3, -20, 0.3, 0.45, 0.3, 8, 0xc9a227);
      label('仁海宮', 7, 2.2, 0, 5.6, -9.9, 0, '#7a1010', '#ffd34d'); C(0, 5.6, -9.97, 7.5, 2.6, 0.1, 0xd4af37);
      for (let x = -16; x <= 16; x += 2) { B.glow.ell(x, 6.35, -7.4, 0.38, 0.46, 0.38, { color: (x / 2) % 2 ? 0xff3b1f : 0xffb21f, w: 8, h: 5 }); C(x, 6.92, -7.4, 0.03, 0.3, 0.03, 0x222222, { top: false }); C(x, 5.78, -7.4, 0.08, 0.26, 0.08, 0xd4af37, { top: false }); }
      C(0, 6.98, -7.4, 33, 0.05, 0.05, 0x222222);
      // 香爐
      for (const s of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) CY(s[0], 0.5, 6 + s[1], 0.14, 0.1, 0.8, 6, 0x6a4f12);
      CY(0, 1.35, 6, 1.25, 0.95, 1.1, 14, 0x8a6a1f); CY(0, 1.95, 6, 1.4, 1.3, 0.12, 14, 0xc9a227); B.glow.box(0, 2.08, 6, 0.9, 0.1, 0.9, { color: 0xff7a1a });
      for (const sx of [-1, 1]) CY(sx * 1.45, 1.75, 6, 0.1, 0.1, 0.5, 6, 0xc9a227);
      W.addCollider(-1.3, 4.7, 1.3, 7.3, 2.2);
      C(0, 0.85, -1.2, 5, 0.1, 1.4, 0x7a1010); for (const s of [[-2.2, -0.5], [2.2, -0.5], [-2.2, 0.5], [2.2, 0.5]]) C(s[0], 0.45, -1.2 + s[1], 0.12, 0.7, 0.12, 0x5a0c0c); // 供桌
      for (const x of [-1.4, 0, 1.4]) EL(x, 1.05, -1.2, 0.25, 0.16, 0.25, U.pick([0xf39c12, 0xe74c3c, 0xf1c40f]), { w: 7, h: 4 });
      thin(0, -1.2, 1.0, 1);
      W.shops.push({ id: 'temple', name: '仁海宮　上香', x: 0, z: 1.2, r: 2.4, icon: '廟', color: '#ff9f40' });
      // 石獅
      for (const sx of [-1, 1]) {
        C(sx * 5, 0.55, 2, 1.4, 0.9, 2.0, 0xa9a39a); EL(sx * 5, 1.5, 1.85, 0.5, 0.6, 0.75, 0x9a9a92, { w: 8, h: 6 }); EL(sx * 5, 2.2, 2.4, 0.42, 0.42, 0.42, 0x9a9a92, { w: 8, h: 6 });
        EL(sx * 5, 1.25, 2.75, 0.14, 0.4, 0.16, 0x9a9a92, { w: 6, h: 4 }); W.addCollider(sx * 5 - 0.8, 0.9, sx * 5 + 0.8, 3.1, 2);
      }
      // 牌樓
      for (const sx of [-1, 1]) { CY(sx * 10, 4.1, 40, 0.6, 0.6, 8, 12, 0xc0301c, { caps: false }); CY(sx * 10, 0.55, 40, 0.85, 0.75, 0.9, 12, 0xbdb7aa); W.addCollider(sx * 10 - 0.7, 39.3, sx * 10 + 0.7, 40.7, 8); }
      C(0, 8.5, 40, 27, 0.5, 3.4, 0xd9731a); C(0, 8.95, 40, 23, 0.4, 2.4, 0xc65a12); C(0, 9.5, 40, 19, 0.7, 0.8, 0x2f8f5a); C(0, 7.4, 40, 20, 1.5, 0.6, 0x7a1010);
      for (const sx of [-1, 1]) B.col.tube([sx * 13, 8.6, 40], [sx * 16, 10.4, 40], 0.36, 0.08, 6, { color: 0x2f8f5a });
      label('仁海宮', 8, 1.3, 0, 7.4, 40.32, 0, '#7a1010', '#ffd34d'); label('仁海宮', 8, 1.3, 0, 7.4, 39.68, Math.PI, '#7a1010', '#ffd34d');
      for (const sx of [-1, 1]) for (const z of [18, 30]) lampPost(sx * 30, z, -sx, 0);
      genEdges(r, { edges: 'we', dmin: 10, dmax: 13 });
    },
    dept(r) { // 中壢百貨
      building(76, -44, 164, 10, 44.8, null, { variant: 6, plain: true });
      storefront(76, -44, 164, 10, 44.8, 's', {}, 0, 6); storefront(76, -44, 164, 10, 44.8, 'n', {}, 0, 6);
      label('中壢百貨', 34, 7, 120, 36, 10.15, 0, '#b3122a', '#ffffff'); label('中壢百貨', 34, 7, 120, 36, -44.15, Math.PI, '#b3122a', '#ffffff');
      label('週年慶 SALE', 14, 3, 96, 22, 10.15, 0, '#f4d03f', '#b3122a');
      B.glow.box(144, 20, 10.2, 14, 8, 0.2, { color: 0x6fb8ff }); label('全館滿千送百', 12, 2.4, 144, 20, 10.34, 0, '#12306a', '#ffffff'); // 電視牆
      C(120, 4.6, 12.4, 16, 0.3, 4.8, 0xe8e8e8); for (const x of [113, 127]) { CY(x, 2.3, 14.2, 0.25, 0.25, 4.5, 10, 0xd8d8d8); thin(x, 14.2, 0.3, 4.5); }
      B.g.plane(74, 14, 166, 46, 0.14, 0x38393d);
      for (let x = 80; x <= 160; x += 5) { B.g.plane(x - 0.08, 18, x + 0.08, 26, 0.15, 0xdddddd); B.g.plane(x - 0.08, 34, x + 0.08, 42, 0.15, 0xdddddd); if (x < 160) { C(x + 2.5, 0.22, 18.4, 1.8, 0.14, 0.2, 0xd8b227); C(x + 2.5, 0.22, 41.6, 1.8, 0.14, 0.2, 0xd8b227); } }
      C(73, 1.2, 30, 1.6, 2.2, 1.6, 0xe8e8e8); C(73, 2.4, 30, 2.0, 0.2, 2.0, 0xb3122a); TB([73.9, 1.1, 30], [78, 1.1, 30], 0.05, 0xd22a2a); thin(73, 30, 0.9, 2.4); // 停車場收費亭
      for (const x of [82.5, 97.5, 112.5, 127.5]) W.parkCars.push({ x, z: 22, yaw: 0 });
      for (const x of [87.5, 107.5, 132.5]) W.parkCars.push({ x, z: 38, yaw: Math.PI });
    },
    park(r) { // 中壢藝術公園
      GR(r.x0, r.z0, r.x1, r.z1);
      ST(r.x0, -2, r.x1, 2, 0.15); ST(238, r.z0, 242, r.z1, 0.15);
      for (const d of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { CY(240 + d[0], 1.7, d[1], 0.22, 0.22, 3.2, 8, 0x8c2f1f, { caps: false }); CY(240 + d[0], 0.25, d[1], 0.32, 0.32, 0.3, 8, 0xbdb7aa); W.addCollider(240 + d[0] - 0.25, d[1] - 0.25, 240 + d[0] + 0.25, d[1] + 0.25, 3.3, true); }
      ST(235.5, -4.5, 244.5, 4.5, 0.16);
      CY(240, 3.9, 0, 5.2, 2.6, 1.2, 6, 0xd9731a); CY(240, 3.35, 0, 5.4, 5.2, 0.16, 6, 0x8c2f1f); CY(240, 4.9, 0, 2.6, 0.2, 1.0, 6, 0xc65a12); EL(240, 5.5, 0, 0.3, 0.4, 0.3, 0xd4af37, { w: 6, h: 4 });
      B.g.plane(204, -42, 232, -26, 0.15, 0x2f6f5f);
      B.g.plane(217.9, -42, 218.1, -26, 0.16, 0xffffff); B.g.plane(204, -42, 232, -41.8, 0.16, 0xffffff); B.g.plane(204, -26.2, 232, -26, 0.16, 0xffffff); B.g.plane(204, -42, 204.2, -26, 0.16, 0xffffff); B.g.plane(231.8, -42, 232, -26, 0.16, 0xffffff);
      for (const x of [205, 231]) { // 籃球架
        const s = x < 218 ? 1 : -1;
        TB([x, 0.15, -34], [x, 3.4, -34], 0.09, 0x555555); TB([x, 3.3, -34], [x + s * 1.0, 3.5, -34], 0.06, 0x555555);
        C(x + s * 1.05, 3.5, -34, 0.06, 1.05, 1.8, 0xf2f2f2); C(x + s * 1.09, 3.3, -34, 0.02, 0.45, 0.6, 0xd22a2a);
        for (let a = 0; a < 8; a++) { const t0 = a / 8 * TAU, t1 = (a + 1) / 8 * TAU; TB([x + s * 1.32 + Math.cos(t0) * 0.23, 3.05, -34 + Math.sin(t0) * 0.23], [x + s * 1.32 + Math.cos(t1) * 0.23, 3.05, -34 + Math.sin(t1) * 0.23], 0.015, 0xd9731a, 4); }
        W.addCollider(x - 0.2, -34.2, x + 0.2, -33.8, 3, true);
      }
      W.shops.push({ id: 'hoop', name: '籃球場鬥牛', x: 210, z: -34, r: 2.4, icon: '籃', color: '#ff9f43' });
      B.water.plane(252, 18, 282, 42, 0.16, 0xffffff); W.addCollider(252, 18, 282, 42, 0.6);
      C(267, 0.3, 17.8, 30.4, 0.4, 0.4, 0x9a9a92); C(267, 0.3, 42.2, 30.4, 0.4, 0.4, 0x9a9a92); C(251.8, 0.3, 30, 0.4, 0.4, 24, 0x9a9a92); C(282.2, 0.3, 30, 0.4, 0.4, 24, 0x9a9a92);
      for (let i = 0; i < 7; i++) EL(U.rand(254, 280), 0.25, U.rand(20, 40), U.rand(0.5, 1.2), U.rand(0.3, 0.6), U.rand(0.5, 1.0), 0x7f7f78, { w: 7, h: 4 });
      for (let i = 0; i < 12; i++) CY(U.rand(254, 280), 0.19, U.rand(20, 40), 0.5, 0.5, 0.02, 8, 0x3f8a3a);
      // 兒童遊戲區
      B.g.plane(250, -42, 280, -24, 0.15, 0xd9b38a);
      TB([256, 0.15, -38], [256, 2.4, -38], 0.06, 0xd22a2a); TB([262, 0.15, -38], [262, 2.4, -38], 0.06, 0xd22a2a); TB([256, 2.4, -38], [262, 2.4, -38], 0.06, 0xd22a2a);
      for (const x of [257.5, 260.5]) { TB([x - 0.25, 2.4, -38], [x - 0.25, 0.7, -38], 0.012, 0x333333); TB([x + 0.25, 2.4, -38], [x + 0.25, 0.7, -38], 0.012, 0x333333); C(x, 0.68, -38, 0.6, 0.05, 0.25, 0x2a5fa8); }
      C(272, 1.2, -32, 1.6, 0.12, 1.6, 0xf1c40f); for (const s of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) TB([272 + s[0], 0.15, -32 + s[1]], [272 + s[0], 1.2, -32 + s[1]], 0.05, 0x2a5fa8);
      B.col.setM(Batch.M(274.6, 0.68, -32, 0, 0, -0.42)); B.col.box(0, 0, 0, 3.0, 0.08, 1.0, { color: 0xd22a2a, bottom: true }); B.col.setM(null);
      thin(259, -38, 0.2, 2); thin(272, -32, 0.9, 1.2);
      for (let i = 0; i < 34; i++) {
        const x = U.rand(196, 284), z = U.rand(-44, 44);
        if (Math.abs(z) < 6 || Math.abs(x - 240) < 7) continue;
        if (x > 247 && (z > 14 || z < -20)) continue; if (x < 236 && z < -22) continue;
        tree(x, z);
      }
      for (const x of [215, 228, 252, 265]) { bench(x, 3.2, true); }
      for (const x of [205, 222, 258, 275]) lampPost(x, -3.4, 0, 1);
      for (let i = 0; i < 8; i++) { const fx = U.rand(198, 234), fz = U.rand(8, 42); EL(fx, 0.34, fz, 0.9, 0.3, 0.9, U.pick([0xe74c3c, 0xf1c40f, 0xff8fb1, 0xffffff, 0x9b59b6]), { w: 7, h: 4, t1: H2 }); }
    },
    market(r) { // 中壢觀光夜市
      B.g.plane(r.x0, r.z0, r.x1, r.z1, 0.14, 0x47443f);
      for (const x of [-130, -110]) { CY(x, 3.6, 73, 0.5, 0.5, 7, 12, 0xc0301c, { caps: false }); CY(x, 0.5, 73, 0.7, 0.65, 0.8, 12, 0xbdb7aa); W.addCollider(x - 0.5, 72.5, x + 0.5, 73.5, 7); }
      C(-120, 7.1, 73, 24, 1.8, 1.2, 0xc0301c); C(-120, 8.3, 73, 27, 0.4, 2.6, 0xd9731a); C(-120, 8.7, 73, 23, 0.36, 1.8, 0xc65a12);
      for (const sx of [-1, 1]) B.col.tube([-120 + sx * 13, 8.4, 73], [-120 + sx * 15.6, 10, 73], 0.3, 0.07, 6, { color: 0x2f8f5a });
      label('中壢觀光夜市', 20, 1.6, -120, 7.1, 72.35, Math.PI, '#c0301c', '#ffe9a0'); label('中壢觀光夜市', 20, 1.6, -120, 7.1, 73.65, 0, '#c0301c', '#ffe9a0');
      for (let x = -128; x <= -112; x += 2) B.glow.ell(x, 5.85, 73, 0.3, 0.38, 0.3, { color: x % 4 ? 0xff3b1f : 0xffc21f, w: 8, h: 5 });
      let fi = 0;
      const stall = (x, z, f) => {
        const c1 = U.pick([0xd94f4f, 0xe6b422, 0x4f7fd9, 0x4fae6a, 0xf08a5d]), food = FOODS[fi++ % FOODS.length];
        C(x, 0.66, z, 1.5, 0.9, 4.2, 0xc8ccd0); C(x, 1.14, z, 1.56, 0.06, 4.26, 0x8f959c);
        for (const sz of [-1.6, 1.6]) for (const sx of [-0.6, 0.6]) EL(x + sx, 0.2, z + sz, 0.06, 0.2, 0.2, 0x1a1a1a, { w: 6, h: 4 });
        C(x - f * 0.25, 1.42, z - 0.9, 0.9, 0.5, 1.6, 0xbfe0ea); C(x - f * 0.25, 1.69, z - 0.9, 0.94, 0.04, 1.64, 0x8f959c); // 玻璃展示櫃
        for (let k = 0; k < 4; k++) EL(x - f * 0.25 + U.rand(-0.25, 0.25), 1.28, z - 1.4 + k * 0.33, 0.13, 0.08, 0.13, U.pick([0xb5651d, 0xe67e22, 0xf5deb3, 0x8b4513, 0xc0392b]), { w: 6, h: 4 });
        CY(x + f * 0.1, 1.36, z + 0.9, 0.3, 0.26, 0.38, 10, 0x9aa0a6); CY(x + f * 0.1, 1.56, z + 0.9, 0.27, 0.27, 0.02, 10, U.pick([0x7a3b12, 0xd9a441, 0x8a2a1a]));
        CY(x - f * 0.1, 1.32, z + 1.6, 0.2, 0.18, 0.3, 8, 0x9aa0a6);
        CY(x - f * 0.95, 0.5, z + 1.9, 0.17, 0.17, 0.72, 8, 0x7a8a98); EL(x - f * 0.95, 0.9, z + 1.9, 0.1, 0.07, 0.1, 0x555555, { w: 6, h: 3 }); // 瓦斯桶
        for (let k = 0; k < 6; k++) C(x + f * 0.4, 2.76, z - 2.0 + k * 0.8, 3.2, 0.1, 0.8, k % 2 ? c1 : 0xf2f2f2);
        for (const sz of [-2.3, 2.3]) for (const sx of [-0.95, 1.9]) TB([x + f * sx - f * 0.15, 0.15, z + sz], [x + f * sx - f * 0.15, 2.72, z + sz], 0.035, 0x555555);
        signB(food, false).box(x + f * 1.97, 3.25, z, 0.12, 0.8, 4.2);
        C(x + f * 1.96, 2.25, z, 0.03, 0.9, 1.2, c1); // 垂掛布條
        for (const sz of [-1.3, 0, 1.3]) { B.glow.ell(x + f * 0.9, 2.52, z + sz, 0.09, 0.12, 0.09, { color: 0xffe9a0, w: 6, h: 4 }); C(x + f * 0.9, 2.66, z + sz, 0.015, 0.14, 0.015, 0x222222, { top: false }); }
        for (const sz of [-1.0, 1.0]) CY(x + f * 1.5, 0.36, z + sz, 0.17, 0.15, 0.45, 8, 0xc0392b);
        W.addCollider(x - 0.75, z - 2.1, x + 0.75, z + 2.1, 1.3);
      };
      for (const col of [[-146, 1], [-134, -1], [-106, 1], [-94, -1]]) for (let z = 84; z <= 156; z += 6.5) stall(col[0], z, col[1]);
      for (let z = 90; z <= 146; z += 9) { // 座位區
        CY(-120, 0.86, z, 0.85, 0.85, 0.06, 12, 0xdddddd); CY(-120, 0.5, z, 0.07, 0.07, 0.72, 6, 0x777777); CY(-120, 0.16, z, 0.4, 0.45, 0.06, 8, 0x777777);
        for (const d of [[-1.25, 0], [1.25, 0], [0, -1.25], [0, 1.25]]) CY(-120 + d[0], 0.37, z + d[1], 0.19, 0.17, 0.46, 8, 0xc0392b);
        CY(-120.2, 0.98, z + 0.1, 0.06, 0.06, 0.18, 6, 0xf2f2f2); EL(-119.8, 0.94, z - 0.2, 0.16, 0.05, 0.16, 0xf5deb3, { w: 6, h: 3 });
        W.addCollider(-120.8, z - 0.8, -119.2, z + 0.8, 0.9);
      }
      for (const x of [-140, -100]) { // 燈籠串
        C(x, 4.72, 118, 0.04, 0.04, 76, 0x222222);
        for (const z of [80, 156]) { for (const sx of [-4.7, 4.7]) TB([x + sx, 0.15, z], [x + sx, 4.8, z], 0.07, 0x444444); C(x, 4.78, z, 9.6, 0.12, 0.12, 0x444444); }
        for (let z = 81; z <= 155; z += 3) { B.glow.ell(x, 4.35, z, 0.25, 0.32, 0.25, { color: (Math.round(z / 3) % 2) ? 0xff3b1f : 0xffc21f, w: 8, h: 5 }); C(x, 4.03, z, 0.05, 0.16, 0.05, 0xd4af37, { top: false }); }
      }
      // 夾娃娃機
      for (const dx of [-1.1, 0, 1.1]) { C(-120 + dx, 0.55, 164, 1.0, 0.9, 1.3, 0xff5fa2); C(-120 + dx, 1.5, 164, 0.96, 1.0, 1.26, 0xbfe6f2); C(-120 + dx, 2.1, 164, 1.0, 0.2, 1.3, 0xff5fa2); for (let k = 0; k < 5; k++) EL(-120 + dx + U.rand(-0.3, 0.3), 1.12, 164 + U.rand(-0.4, 0.4), 0.13, 0.12, 0.13, U.pick([0xf1c40f, 0xe74c3c, 0x3498db, 0xffffff, 0x9b59b6]), { w: 6, h: 4 }); }
      B.glow.box(-120, 2.3, 164, 3.3, 0.14, 1.4, { color: 0x6ff0ff }); W.addCollider(-121.7, 163.3, -118.3, 164.7, 2.4);
      signB('夾娃娃機', false).box(-120, 2.95, 164, 3.2, 0.8, 0.2);
      for (const p of [[-147, 80], [-93, 80], [-133, 158], [-107, 158]]) bin(p[0], p[1]);
      W.shops.push({ id: 'food', name: '夜市小吃攤', x: -140, z: 104, r: 2.6, icon: '食', color: '#ffb347' });
      W.shops.push({ id: 'food', name: '夜市小吃攤', x: -100, z: 136, r: 2.6, icon: '食', color: '#ffb347' });
      W.shops.push({ id: 'claw', name: '夾娃娃機', x: -120, z: 161.6, r: 2.4, icon: '夾', color: '#6ff0ff' });
      genEdges(r, { edges: 'swe', dmin: 8, dmax: 10, reserve: [{ x0: -129, z0: 150, x1: -111, z1: 168 }] });
    },
    betel(r) { // 阿豹檳榔攤
      genEdges(r, { tall: 0.25, reserve: [{ x0: -97, z0: 24, x1: -72, z1: 48 }] });
      C(-82, 0.25, 38, 5.2, 0.3, 4.2, 0x8a8f96); C(-82, 1.9, 38, 5, 3.0, 4, 0x9fd8e8); C(-82, 3.5, 38, 5.3, 0.2, 4.3, 0xf2f2f2); W.addCollider(-84.5, 36, -79.5, 40, 3.3);
      for (const sx of [-2.5, 2.5]) for (const sz of [-2, 2]) C(-82 + sx, 1.9, 38 + sz, 0.12, 3.0, 0.12, 0xd8d8d8, { top: false });
      B.glow.box(-82, 3.68, 38, 5.4, 0.16, 4.4, { color: 0x39ff88 }); B.glow.box(-82, 0.46, 38, 5.3, 0.1, 4.3, { color: 0xff3fa0 });
      for (const sx of [-2.6, 2.6]) B.glow.box(-82 + sx, 1.9, 40.06, 0.08, 3.0, 0.08, { color: 0xff3fa0 });
      signB('阿豹檳榔', false).box(-82, 4.3, 40.1, 5, 1.0, 0.3);
      C(-82, 1.0, 39.4, 3.6, 0.08, 0.8, 0xf2f2f2); for (let k = -1.4; k <= 1.4; k += 0.7) C(-82 + k, 1.12, 39.4, 0.4, 0.16, 0.3, U.pick([0x2e7d32, 0xc62828, 0xf1c40f]));
    },
    hardware(r) {
      genEdges(r, { tall: 0.2, reserve: [{ x0: -12, z0: 72, x1: 12, z1: 92 }] });
      building(-10, 72, 10, 90, 9.6, 'n', { variant: 1, name: '阿土伯五金行', plain: true });
      for (const x of [-6, -3.5, 3.5, 6]) { C(x, 0.7, 73.4, 1.4, 1.1, 0.7, 0x6a4a2a); for (let k = 0; k < 3; k++) TB([x - 0.5 + k * 0.5, 1.25, 73.4], [x - 0.5 + k * 0.5, 2.3, 73.6], 0.03, U.pick([0x8a5a2b, 0x9aa0a6, 0xd22a2a])); } // 門口的掃把、工具
      W.shops.push({ id: 'hardware', name: '阿土伯五金行', x: 0, z: 69.6, r: 2.6, icon: '五', color: '#ffd24d' });
    },
    garage(r) { // 阿義修車廠
      genEdges(r, { tall: 0.2, reserve: [{ x0: 72, z0: 72, x1: 106, z1: 103 }] });
      C(75.5, 2.6, 87, 1, 5, 24, 0x6a7a8a); C(100.5, 2.6, 87, 1, 5, 24, 0x6a7a8a); C(88, 2.6, 98.5, 26, 5, 1, 0x6a7a8a);
      C(88, 5.3, 87, 27, 0.4, 25, 0x4a6a8a); for (let x = 76; x <= 100; x += 1.5) C(x, 5.55, 87, 0.12, 0.1, 25, 0x3a5a78);
      W.addCollider(75, 75, 76, 99, 5.3); W.addCollider(100, 75, 101, 99, 5.3); W.addCollider(75, 98, 101, 99, 5.3);
      B.g.plane(76, 72, 100, 98, 0.14, 0x3d3d3d); B.g.plane(84, 80, 92, 92, 0.145, 0xd8b227); B.g.plane(84.3, 80.3, 91.7, 91.7, 0.15, 0x3d3d3d);
      C(78, 1.1, 96, 3, 2, 1.2, 0xaa3333); for (let k = 0; k < 4; k++) C(78, 0.35 + k * 0.5, 95.38, 2.8, 0.04, 0.02, 0x7a1a1a); W.addCollider(76.5, 95.4, 79.5, 96.6, 2.1); // 工具櫃
      for (let k = 0; k < 4; k++) { B.col.setM(Batch.M(97, 0.2 + k * 0.26, 96, 0, 0, 0)); B.col.cyl(0, 0, 0, 0.42, 0.42, 0.24, 12, { color: 0x151515 }); B.col.setM(null); } W.addCollider(96.3, 95.3, 97.7, 96.7, 1.3); // 輪胎堆
      for (const q of [[94, 96.6], [92.6, 96.8]]) { CY(q[0], 0.6, q[1], 0.3, 0.3, 0.9, 10, 0x2a5fa8); } thin(93.3, 96.7, 0.9, 1.1);
      for (const x of [85.2, 90.8]) { C(x, 1.9, 86, 0.25, 3.6, 0.25, 0xd8b227, { top: false }); thin(x, 86, 0.18, 3.6); } C(88, 3.75, 86, 5.9, 0.16, 0.3, 0xd8b227); // 頂車機
      for (const x of [80, 88, 96]) B.glow.box(x, 5.05, 87, 0.3, 0.06, 6, { color: 0xf2f6ff });
      signB('阿義修車廠', false).box(88, 6.2, 74.9, 14, 1.4, 0.3);
      W.shops.push({ id: 'garage', name: '阿義修車廠', x: 88, z: 87, r: 11, veh: true, icon: '修', color: '#5ab0ff' });
    },
  };
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) gens[LAY[j][i]](rect(i, j), i, j);

  /* ----- 外圍建物與車站 ----- */
  const HR = () => U.randi(4, 12) * 3.2;
  const ringRun = (from, to, fn) => { let a = from; while (a < to - 1) { let w = U.rand(14, 26); if (to - (a + w) < 10) w = to - a; fn(a, a + w); a += w; } };
  const RS = () => ({ style: U.pick([0, 2, 2]) });
  ringRun(-344, 344, (a, b) => building(a, -344, b, -314, HR(), 's', RS()));
  ringRun(-344, -92, (a, b) => building(a, 314, b, 344, HR(), 'n', RS()));
  ringRun(92, 344, (a, b) => building(a, 314, b, 344, HR(), 'n', RS()));
  ringRun(-314, 314, (a, b) => building(-344, a, -314, b, HR(), 'e', RS()));
  ringRun(-314, 314, (a, b) => building(314, a, 344, b, HR(), 'w', RS()));
  ringRun(-220, 220, (a, b) => building(a, 372, b, 398, HR(), null, { plain: true }));
  // 中壢車站
  C(0, 7.1, 329, 100, 14, 26, 0xd8cfbf); W.addCollider(-50, 316, 50, 342, 14.2);
  C(0, 16.1, 329, 70, 4, 20, 0xc9bfae); C(0, 14.3, 329, 101, 0.5, 27, 0xb8ae9c);
  C(0, 3.6, 315.9, 60, 7, 0.25, 0x223344);
  for (let x = -30; x <= 30; x += 3) C(x, 3.6, 315.76, 0.12, 7, 0.1, 0xb8bcc2, { top: false });
  for (const y of [2.4, 4.8]) C(0, y, 315.76, 60, 0.1, 0.1, 0xb8bcc2);
  for (const x of [-9, -3, 3, 9]) C(x, 1.25, 315.7, 2.2, 2.3, 0.08, 0x0d141b);
  C(0, 5.5, 313.2, 70, 0.4, 6, 0x8a8f96); C(0, 5.95, 310.4, 70, 0.5, 0.4, 0x1b2a4a);
  for (const x of [-32, -12, 12, 32]) { CY(x, 2.7, 312.4, 0.26, 0.26, 5.2, 10, 0xc8ccd0, { caps: false }); W.addCollider(x - 0.3, 312.1, x + 0.3, 312.7, 5, true); }
  label('中壢車站', 28, 4.6, 0, 10.6, 315.85, Math.PI, '#d8cfbf', '#1b2a4a');
  label('Zhongli Station ・ 桃園', 16, 1.2, 0, 7.6, 315.6, Math.PI, '#d8cfbf', '#444444');
  B.glow.box(-20, 4.4, 315.6, 6, 1.4, 0.1, { color: 0x10240f }); label('往臺北 17:42 區間車 準點', 5.8, 1.2, -20, 4.4, 315.52, Math.PI, '#0a1a0a', '#7dff7d'); // 發車資訊
  for (const x of [22, 27]) bench(x, 312.5, true);
  for (let k = 0; k < 6; k++) bike(38 + k * 0.75, 312.1, 0xf39c12);
  C(40, 1.0, 313.1, 5.4, 0.1, 0.1, 0x8a8f96); for (const x of [37.4, 42.6]) C(x, 0.55, 313.1, 0.1, 0.9, 0.1, 0x8a8f96, { top: false }); thin(40, 312.4, 0.4, 1);
  signB('公共自行車', false, 'road').box(43.6, 2.2, 312.6, 1.6, 0.5, 0.06); TB([43.6, 0.15, 312.6], [43.6, 2.5, 312.6], 0.04, 0x5a5d62);
  signB('計程車排班', false).box(-9, 2.6, 309.2, 2.0, 0.6, 0.06); TB([-9, 0.15, 309.2], [-9, 2.9, 309.2], 0.04, 0x5a5d62); thin(-9, 309.2, 0.1, 2.9);
  B.g.plane(-460, 344, 460, 364, 0.14, 0x6b6258);
  for (const z of [349.3, 350.7, 356.3, 357.7]) C(0, 0.25, z, 920, 0.12, 0.14, 0xa0a0a0);
  for (let x = -200; x <= 200; x += 1.2) { C(x, 0.17, 350, 0.26, 0.08, 2.4, 0x5a4a3a); }
  for (const sx of [-1, 1]) { C(sx * 71, 0.82, 316, 42, 1.4, 0.2, 0x7d8186); W.addCollider(sx * 71 - 21, 315.9, sx * 71 + 21, 316.1, 1.5); }
  // 區間車
  const tb = new Batch();
  for (let k = 0; k < 4; k++) {
    tb.box(k * 21, 2.2, 0, 20, 3.2, 2.9, { color: 0xe8e8e8 }); tb.box(k * 21, 1.5, 0, 20.05, 0.5, 2.96, { color: 0x1b4f9b }); tb.box(k * 21, 2.9, 0, 18, 0.8, 2.97, { color: 0x1d2a36 });
    tb.box(k * 21, 3.9, 0, 19, 0.3, 2.4, { color: 0xc8ccd0 }); for (const dx of [-7, 7]) tb.box(k * 21 + dx, 0.4, 0, 2.6, 0.7, 2.2, { color: 0x222226 });
    for (const dx of [-5, 0, 5]) tb.box(k * 21 + dx, 1.9, 0, 1.2, 2.2, 2.98, { color: 0xd8d8d8 });
  }

  /* ----- 路燈、電線桿與電線、街道家具 ----- */
  for (const R of RX) for (const s of [-1, 1]) for (let a = -290; a <= 290; a += 40) {
    if (RX.some(q => Math.abs(a - q) < 14)) continue;
    lampPost(R + s * 8.7, a, -s, 0); lampPost(a, R + s * 8.7, 0, -s);
  }
  for (const R of RX) { // 每條路的一側立電線桿並拉線
    let pv = null, ph = null;
    for (let a = -306; a <= 310; a += 34) {
      const q = RX.find(c => Math.abs(a - c) < 12), b = q !== undefined ? q + (a >= q ? 12.5 : -12.5) : a; // 避開路口，改立在轉角人行道上
      upole(R - 8.95, b, true); if (pv !== null) wires(R - 8.95, pv, R - 8.95, b, true); pv = b;
      upole(b, R - 8.95, false); if (ph !== null) wires(ph, R - 8.95, b, R - 8.95, false); ph = b;
    }
  }
  for (const axis of ['z', 'x']) for (let ri = 0; ri < 6; ri++) for (let si = 0; si < 5; si++) for (const s of [-1, 1]) {
    const R = RX[ri], a0 = RX[si] + 16, a1 = RX[si + 1] - 16, put = (a, off, fn) => (axis === 'z' ? fn(R + s * off, a) : fn(a, R + s * off));
    for (let k = 0; k < 4; k++) {
      const a = U.rand(a0, a1), r = Math.random();
      if (s > 0) { const mm = ((a + 270) % 40 + 40) % 40; if (mm < 2 || mm > 38) continue; } // 這一側有行道樹
      if (r < 0.2) put(a, 8.75, hydrant); else if (r < 0.42) put(a, 8.8, bin); else if (r < 0.52) put(a, 11.5, (x, z) => bench(x, z, axis === 'x'));
      else if (r < 0.6) put(a, 8.85, (x, z) => mailbox(x, z, axis === 'x')); else if (r < 0.75) put(a, 8.6, bollard);
    }
    if (Math.random() < 0.16) { let ab = (a0 + a1) / 2 + U.rand(-20, 20); if (s > 0) { const mm = ((ab + 270) % 40 + 40) % 40; if (mm < 4.5 || mm > 35.5) ab += 9; } put(ab, 9.0, (x, z) => busStop(x, z, axis === 'x')); }
  }
  /* ----- 行道樹（每條路的一側、兩盞路燈之間）與樹穴 ----- */
  const KEEP = [[-22, 311, 8], [-112, 70, 5], [-80, 44, 5], [80, 70, 5], [-190, 120, 5]].concat(W.shops.map(q => [q.x, q.z, q.veh ? 20 : 6]));
  const treeOK = (x, z) => !(Math.abs(x) < 62 && z > 300) && !KEEP.some(q => Math.abs(x - q[0]) < q[2] && Math.abs(z - q[1]) < q[2]);
  for (const R of RX) for (let a = -270; a <= 290; a += 40) {
    if (RX.some(q => Math.abs(a - q) < 14)) continue;
    for (const t of [[R + 9.35, a], [a, R + 9.35]]) {
      if (!treeOK(t[0], t[1])) continue;
      tree(t[0], t[1], U.rand(0.8, 1.05));
      B.g.plane(t[0] - 0.7, t[1] - 0.7, t[0] + 0.7, t[1] + 0.7, 0.126, 0xb9b5ac); B.g.plane(t[0] - 0.6, t[1] - 0.6, t[0] + 0.6, t[1] + 0.6, 0.129, 0x3a2e22);
    }
  }
  /* ----- 導盲磚：沿每個街區的人行道繞一圈 ----- */
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const x0 = RX[i] + 10.75, x1 = RX[i + 1] - 10.75, z0 = RZ[j] + 10.75, z1 = RZ[j + 1] - 10.75, c = 0xc9a53a, y = 0.1235;
    B.g.plane(x0 - 0.15, z0 - 0.15, x1 + 0.15, z0 + 0.15, y, c); B.g.plane(x0 - 0.15, z1 - 0.15, x1 + 0.15, z1 + 0.15, y, c);
    B.g.plane(x0 - 0.15, z0, x0 + 0.15, z1, y, c); B.g.plane(x1 - 0.15, z0, x1 + 0.15, z1, y, c);
  }
  /* ----- 路面：人孔蓋、水溝蓋、柏油補丁、管線挖補的長條 ----- */
  const manhole = (x, z) => { B.g.disc(x, 0.024, z, 0.43, 12, { color: 0x27282c }); B.g.disc(x, 0.026, z, 0.35, 12, { color: 0x4a4b50 }); B.g.plane(x - 0.3, z - 0.025, x + 0.3, z + 0.025, 0.028, 0x2c2d31); B.g.plane(x - 0.025, z - 0.3, x + 0.025, z + 0.3, 0.028, 0x2c2d31); };
  const drain = (x, z, alongZ) => { const hw = alongZ ? 0.18 : 0.45, hd = alongZ ? 0.45 : 0.18; B.g.plane(x - hw, z - hd, x + hw, z + hd, 0.024, 0x141416); for (let k = -2; k <= 2; k++) { if (alongZ) B.g.plane(x - hw, z + k * 0.17 - 0.03, x + hw, z + k * 0.17 + 0.03, 0.026, 0x6a6c70); else B.g.plane(x + k * 0.17 - 0.03, z - hd, x + k * 0.17 + 0.03, z + hd, 0.026, 0x6a6c70); } };
  const TINT = [0x9c9c9c, 0xb6b6b6, 0xd4d4d4, 0x8a8a8a];
  for (const R of RX) for (let si = 0; si < 5; si++) {
    const a0 = RX[si] + 15, a1 = RX[si + 1] - 15;
    for (let k = 0; k < 3; k++) { manhole(R + U.pick([-5.8, -2.1, 2.1, 5.8]) + U.rand(-0.3, 0.3), U.rand(a0, a1)); manhole(U.rand(a0, a1), R + U.pick([-5.8, -2.1, 2.1, 5.8]) + U.rand(-0.3, 0.3)); }
    for (let a = a0; a < a1; a += 22) for (const s of [-1, 1]) { drain(R + s * 7.74, a + U.rand(0, 6), true); drain(a + U.rand(0, 6), R + s * 7.74, false); }
    for (let k = 0; k < 4; k++) { // 補丁（用同一張柏油貼圖、不同深淺）
      const a = U.rand(a0, a1 - 6), o = U.rand(-7, 4), l = U.rand(2, 6), d = U.rand(1.4, 3.2), c = U.pick(TINT);
      B.road.plane(R + o, a, R + o + d, a + l, 0.012, c, 8); B.road.plane(a, R + o, a + l, R + o + d, 0.012, U.pick(TINT), 8);
    }
    if (Math.random() < 0.6) { const o = U.rand(-6.5, 5.5), l = U.rand(18, 50), a = U.rand(a0, a1 - l); B.road.plane(R + o, a, R + o + 0.9, a + l, 0.013, 0xa2a2a2, 8); }
    if (Math.random() < 0.6) { const o = U.rand(-6.5, 5.5), l = U.rand(18, 50), a = U.rand(a0, a1 - l); B.road.plane(a, R + o, a + l, R + o + 0.9, 0.013, 0xa2a2a2, 8); }
  }

  /* ----- 路邊停車格 ----- */
  const noPark = (axis, R, a, s) => axis === 'x' && s === 1 && ((R === 60 && a > -180 && a < 180) || (R === 300 && a > -60 && a < 60));
  for (const axis of ['z', 'x']) for (let ri = 0; ri < 6; ri++) for (let si = 0; si < 5; si++) for (const s of [-1, 1]) {
    const R = RX[ri], a0 = RX[si] + 24, a1 = RX[si + 1] - 24;
    if (noPark(axis, R, (a0 + a1) / 2, s)) continue;
    const rr = Math.random();
    if (rr < 0.3) {
      const n = U.randi(2, 5); let a = U.rand(a0, a1 - n * 6.5);
      for (let k = 0; k < n; k++, a += 6.5) {
        W.parkCars.push(axis === 'z' ? { x: R + s * 6.9, z: a, yaw: s > 0 ? Math.PI : 0 } : { x: a, z: R + s * 6.9, yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 });
        if (axis === 'z') { B.g.plane(R + s * 5.75 - 0.05, a - 3.2, R + s * 5.75 + 0.05, a + 3.2, 0.021, 0xe6e6e6); B.g.plane(Math.min(R + s * 5.75, R + s * 7.9), a + 3.15, Math.max(R + s * 5.75, R + s * 7.9), a + 3.25, 0.021, 0xe6e6e6); }
        else { B.g.plane(a - 3.2, R + s * 5.75 - 0.05, a + 3.2, R + s * 5.75 + 0.05, 0.021, 0xe6e6e6); B.g.plane(a + 3.15, Math.min(R + s * 5.75, R + s * 7.9), a + 3.25, Math.max(R + s * 5.75, R + s * 7.9), 0.021, 0xe6e6e6); }
      }
    } else if (rr < 0.72) {
      const n = U.randi(3, 7); let a = U.rand(a0, a1 - n);
      if (axis === 'z') B.g.plane(Math.min(R + s * 6.1, R + s * 7.95), a - 0.6, Math.max(R + s * 6.1, R + s * 7.95), a + n * 0.95 - 0.3, 0.021, 0x4a4b50); else B.g.plane(a - 0.6, Math.min(R + s * 6.1, R + s * 7.95), a + n * 0.95 - 0.3, Math.max(R + s * 6.1, R + s * 7.95), 0.021, 0x4a4b50);
      for (let k = 0; k < n; k++, a += 0.95) W.parkScooters.push(axis === 'z' ? { x: R + s * 7.05, z: a, yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 } : { x: a, z: R + s * 7.05, yaw: s > 0 ? 0 : Math.PI });
    }
  }
  for (let k = 0; k < 5; k++) W.parkScooters.push({ x: 15 + k * 0.95, z: 292.95, yaw: Math.PI });
  for (let k = 0; k < 4; k++) W.parkScooters.push({ x: -187.05, z: 111 + k * 0.95, yaw: -Math.PI / 2 });
  W.parkCars.push({ x: -1.5, z: 306.9, yaw: Math.PI / 2, type: 'taxi' }, { x: 5, z: 306.9, yaw: Math.PI / 2, type: 'taxi' });

  /* ----- 產生 Mesh ----- */
  const add = (m, cast, recv) => { m.castShadow = !!cast; m.receiveShadow = !!recv; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m; };
  const texMat = kind => new THREE.MeshLambertMaterial({ map: groundTex(kind), vertexColors: true });
  add(B.road.mesh(texMat('asphalt')), false, true); add(B.walk.mesh(texMat('pavers')), false, true);
  add(B.stone.mesh(texMat('stone')), false, true); add(B.grass.mesh(texMat('grass')), false, true);
  add(B.g.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })), false, true);
  W.waterMat = new THREE.MeshPhongMaterial({ color: 0x2a6a96, shininess: 120, specular: 0x8fb8d8, transparent: true, opacity: 0.9 });
  add(B.water.mesh(W.waterMat), false, true);
  add(B.decal.mesh(new THREE.MeshLambertMaterial({ map: decalTex(), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), false, true);
  W.chunks = [];
  B.col.each(b => W.chunks.push(add(b.mesh(G.mat.vc), true, true)));
  W.detChunks = [];
  B.det.each(b => W.detChunks.push(add(b.mesh(G.mat.vc), false, true)));
  W.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  add(B.glow.mesh(W.glowMat), false, false);
  { // 夜間光暈：一張圓形漸層貼圖，加色混合
    const pt = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.55)'); g.addColorStop(0.65, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.clearRect(0, 0, 128, 128); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
    B.pool.uc4 = null;
    W.poolMat = new THREE.MeshBasicMaterial({ map: pt, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
    W.poolMesh = add(B.pool.mesh(W.poolMat), false, false); W.poolMesh.renderOrder = 1; W.poolMesh.visible = false;
  }
  add(B.wgl.mesh(new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })), false, false).renderOrder = 2; // 店面玻璃
  W.litMesh = {};
  for (const k in B.lit) W.litMesh[k] = add(B.lit[k].mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), false, false);
  W.facMats = [];
  for (let i = 0; i < NF; i++) {
    const mat = new THREE.MeshLambertMaterial({ map: facadeTex(FACDEF[i][0], FACDEF[i][1], false, i), emissiveMap: facadeTex(FACDEF[i][0], FACDEF[i][1], true, i), emissive: 0xffffff, emissiveIntensity: 0 });
    W.facMats.push(mat);
    B.fac[i].each(b => W.chunks.push(add(b.mesh(mat), true, true)));
  }
  const st = shopTex();
  W.shopMat = new THREE.MeshLambertMaterial({ map: st, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0 });
  add(B.shop.mesh(W.shopMat), false, true);
  B.signs.forEach(b => add(b.mesh(new THREE.MeshBasicMaterial({ map: signTex(b.text, b.vert, b.style), toneMapped: false })), false, false));
  for (const l of labels) {
    const cw = 512, ch = Math.max(32, Math.round(512 * l.h / l.w));
    const tex = canvasTex(cw, ch, (c) => { c.fillStyle = l.bg; c.fillRect(0, 0, cw, ch); c.fillStyle = l.fg; fitText(c, l.text, cw / 2, ch / 2, cw * 0.92, ch * 0.76); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    m.position.set(l.x, l.y, l.z); m.rotation.y = l.ry; add(m, false, false);
  }
  W.train = tb.mesh(G.mat.vc); W.train.position.set(-900, 0.3, 350); W.train.frustumCulled = false; scene.add(W.train);
  { // 你可以租的套房：離車站最近的一間民宅
    let best = null, bd = 1e9; for (const r of W.rooms) if (r.type === 'home') { const d = U.dist(r.x, r.z, 0, 300); if (d < bd) { bd = d; best = r; } }
    if (best) { best.mine = true; best.name = '出租套房'; W.shops.push({ id: 'home', name: '出租套房', x: best.x, z: best.z, r: 2.2, icon: '家', color: '#7dd3ff', noMarker: true }); W.myHome = best; }
  }
  W.buildNav();

  /* ----- 小地圖底圖（1px = 1m，原點在 350,350） ----- */
  const mc = W.mapCanvas = document.createElement('canvas'); mc.width = mc.height = 700;
  const m = mc.getContext('2d');
  m.fillStyle = '#1d2024'; m.fillRect(0, 0, 700, 700);
  m.fillStyle = '#2b2f35'; m.fillRect(350 - 346, 350 - 346, 692, 692);
  m.fillStyle = '#676d76';
  for (const R of RX) { m.fillRect(R - 8 + 350, 350 - 308, 16, 616); m.fillRect(350 - 308, R - 8 + 350, 616, 16); }
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    const c = MAPCOL[LAY[j][i]]; if (!c) continue; const r = rect(i, j);
    m.fillStyle = c; m.fillRect(r.x0 - 4 + 350, r.z0 - 4 + 350, 104, 104);
  }
  m.fillStyle = '#4d535c';
  for (const c of W.colliders) if (c.h > 5 && !c.thin) m.fillRect(c.x0 + 350, c.z0 + 350, c.x1 - c.x0, c.z1 - c.z0);
  m.fillStyle = '#2f6f9f';
  for (let j = 0; j < 5; j++) m.fillRect(-255 + 350, RZ[j] + 12 + 350, 30, 96);
  m.fillRect(252 + 350, 18 + 350, 30, 24);
  m.fillStyle = '#8a7f6a'; m.fillRect(-50 + 350, 316 + 350, 100, 26);
  m.fillStyle = '#5a5248'; m.fillRect(4, 344 + 350, 692, 5);
  m.strokeStyle = 'rgba(216,178,39,0.55)'; m.lineWidth = 0.6;
  for (const R of RX) { m.beginPath(); m.moveTo(R + 350, 42); m.lineTo(R + 350, 658); m.moveTo(42, R + 350); m.lineTo(658, R + 350); m.stroke(); }
};

/* 日夜變化：dayF 1=白天 0=深夜 */
W.setDay = function (dayF) {
  const n = 1 - dayF;
  for (const mt of W.facMats) mt.emissiveIntensity = n * 1.25;
  W.shopMat.emissiveIntensity = n * 0.75;
  W.glowMat.color.setScalar(0.5 + n * 0.5);
  const pn = Math.max(0, n - 0.3) / 0.7; W.poolMat.opacity = pn * 0.5; W.poolMesh.visible = pn > 0.02; // 天黑才看得到地上的光
};
W.update = function (dt) {
  if (W.train) W.train.position.x = ((G.t * 32) % 1900) - 950;
  W.cullT = (W.cullT || 0) - dt;
  if (W.cullT <= 0 && W.chunks && G.camera) { // 太遠（已經被霧蓋掉）的區塊不畫
    W.cullT = 0.4; const c = G.camera.position;
    for (const m of W.chunks) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - c.x, s.center.z - c.z) - s.radius < 470; }
    for (const m of W.detChunks) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - c.x, s.center.z - c.z) - s.radius < (G.lowDetail ? 50 : 100); } // 細節只畫近處
  }
  if (W.litMesh) for (const ax of ['z', 'x']) { const s = W.lightState(ax); for (const c of ['r', 'y', 'g']) W.litMesh[ax + c].visible = s === c; } // 紅綠燈
};
G.texLib = { canvasTex, fitText, groundTex, facadeTex, shopTex, signTex, decalTex, FONT }; // 真實中壢的產生器（cityb.js）共用這些貼圖
})();
