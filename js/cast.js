'use strict';
/* 任務人物的樣子（cast.js，G.cast）：六個接任務的人、任務裡要找要護送的人，近看一律是細緻的真人模型，不會看到拼裝人物。
   - 六個接任務的人各有固定的臉、髮型、衣服（SPEC），加上自己的小東西（WEAR）：阿德的口袋巾、老陳的駕駛證、阿珠姨的圍裙、豹哥的金鍊刺青豹紋、阿義的油漬和名牌、小馬背後的火焰。
   - 模型由 looks.js 組。這裡一開場（標題畫面）就先叫它組，而且排在所有路人前面；常用的不會被清掉。
   - 萬一還沒組好人就走近了：先用同一種身體的原版真人模型頂著（people.js 的 standIn），組好馬上換上。
   - 人再多，任務人物也優先用真人模型（people.js 排順序）。
   小東西（圍裙、名牌…）是照身體表面量出來的布，跟身體用同一副骨架，所以走路、講話比手勢都貼著身體動。 */
(function () {
const MS = G.missions, LK = G.looks, PP = G.people, GK = G.gangs; if (!MS || !LK || !LK.npcPick || !PP) return;
const CA = G.cast = { on: true, err: null, parts: {}, range: 320 };
const lite = () => !!LK.npc.lite, TAU = Math.PI * 2;

/* ================= 1. 六個人的外觀 ================= */
const S = o => Object.assign({ g: 'm', hat: null, hatC: null, pom: false, glass: null, mask: false, maskC: 0xf4f4f4, skin: 0xc79474, shoe: 0x1c1712 }, o);
const SPEC = CA.SPEC = {
  quest: S({ body: 'Business_Male_01', face: 'Business_Male_01', cut: 'Business_Male_01', hair: 0x14120f, shirt: 0x18233d, pants: 0x151e35, glass: 'clear', glassC: 0x1a1a1c }),               // 阿德：深藍西裝、紅領帶、黑框眼鏡
  chen: S({ body: 'Delivery_Male_01', face: 'Male_Adult_03', cut: 'Male_Adult_03', hair: 0xb4b4b0, shirt: 0xe0a92a, pants: 0x2b3442, glass: 'clear', glassC: 0x8a6a2a }),                    // 老陳：灰白頭髮、小黃色格子襯衫、金框眼鏡、駕駛證
  zhu: S({ g: 'f', body: 'Female_Adult_01', face: 'Female_Adult_09', cut: 'Female_Adult_09', hair: 0x3c1e14, skin: 0xd2a084, shirt: 0x6f5fb8, pants: 0x2c3446, shoe: 0xb8485a }),         // 阿珠姨：紅棕色盤髮、碎花上衣、紅圍裙
  bao: S({ body: 'Male_Adult_09', face: 'Male_Adult_12', cut: 'Male_Adult_12', hair: 0x141414, skin: 0xb88160, shirt: 0xc8923e, pants: 0x141416, glass: 'sun', glassC: 0x0c0c0e }),        // 豹哥：平頭、墨鏡、豹紋、刺青、金鍊、夾著菸
  yi: S({ body: 'Male_Adult_06', face: 'Male_Adult_01', cut: 'Male_Adult_01', hair: 0x1a1512, shirt: 0x2f4f78, pants: 0x223e60, shoe: 0x2a2018, hat: 'cap', hatC: 0xc0392b }),            // 阿義：紅帽子、整套藍色工作服、油漬、名牌
  ma: S({ body: 'Male_Adult_12', face: 'Male_Adult_06', cut: 'Male_Adult_06', hair: 0xa98a5e, skin: 0xd2a084, shirt: 0x7d3fb0, pants: 0x1a1a1c, shoe: 0xf1c40f }),                        // 小馬：染金的捲髮、紫外套（背後火焰）、黃鞋
};
const WEAR = CA.WEAR = {
  quest: { hanky: true }, chen: { card: true }, zhu: { pat: 'floral', patS: 8, apron: true },
  bao: { pat: 'leopard', patS: 7, tat: true, chainOn: true, smoker: true }, yi: { pat: 'grease', patS: 2.6, tag: true }, ma: { flame: true },
};

/* 衣服花紋（畫在 gangs.js 的花紋貼圖裡：透明底，底下是衣服本來的顏色） */
if (GK) GK.PAT = Object.assign(GK.PAT || {}, {
  leopard(x, N, rnd, wrap) { // 豹紋：一圈斷開的深色斑、中間深一點的棕
    const spots = []; for (let t = 0; t < 900 && spots.length < 34; t++) { const a = rnd() * N, b = rnd() * N, r = 13 + rnd() * 8; if (spots.every(s => { const dx = Math.abs(s[0] - a), dy = Math.abs(s[1] - b); return Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)) > s[2] + r + 3; })) spots.push([a, b, r]); }
    for (const [a, b, r] of spots) { const ro = rnd() * TAU, n = 2 + Math.floor(rnd() * 2), sq = 0.72 + rnd() * 0.25, seg = []; for (let i = 0; i < n; i++) seg.push([ro + i / n * TAU + rnd() * 0.3, TAU / n * (0.62 + rnd() * 0.18), 5 + rnd() * 3]);
      wrap((u, v) => { x.save(); x.translate(u, v); x.rotate(ro); x.scale(1, sq); x.fillStyle = 'rgba(128,74,28,.85)'; x.beginPath(); x.arc(0, 0, r * 0.72, 0, TAU); x.fill(); x.lineCap = 'round'; x.strokeStyle = '#1c110a'; for (const [s, l, w] of seg) { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r * 0.86, s, s + l); x.stroke(); } x.restore(); }, a, b, r + 8); }
    for (let i = 0; i < 46; i++) { const a = rnd() * N, b = rnd() * N, r = 1.6 + rnd() * 2.2; if (spots.some(s => { const dx = Math.abs(s[0] - a), dy = Math.abs(s[1] - b); return Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)) < s[2] + 4; })) continue; wrap((u, v) => { x.fillStyle = '#24150b'; x.beginPath(); x.ellipse(u, v, r * 1.4, r, a, 0, TAU); x.fill(); }, a, b, 6); }
  },
  floral(x, N, rnd, wrap) { // 碎花：五瓣小花、葉子、小圓點
    const C = [['#f7f1f4', '#f0b93a'], ['#f3a6bd', '#fff0b0'], ['#f6dc7a', '#b8622a']], put = []; for (let t = 0; t < 900 && put.length < 30; t++) { const a = rnd() * N, b = rnd() * N, r = 9 + rnd() * 8; if (put.every(s => { const dx = Math.abs(s[0] - a), dy = Math.abs(s[1] - b); return Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)) > s[2] + r + 5; })) put.push([a, b, r]); }
    for (const [a, b, r] of put) { const ro = rnd() * TAU, c = C[Math.floor(rnd() * 3)];
      wrap((u, v) => { x.save(); x.translate(u, v); x.rotate(ro); x.fillStyle = '#3f7a4c'; for (const s of [-1, 1]) { x.save(); x.rotate(s * 0.9); x.beginPath(); x.ellipse(r * 1.25, 0, r * 0.5, r * 0.2, 0, 0, TAU); x.fill(); x.restore(); } x.fillStyle = c[0]; for (let i = 0; i < 5; i++) { x.save(); x.rotate(i / 5 * TAU); x.beginPath(); x.ellipse(0, r * 0.52, r * 0.34, r * 0.46, 0, 0, TAU); x.fill(); x.restore(); } x.fillStyle = c[1]; x.beginPath(); x.arc(0, 0, r * 0.25, 0, TAU); x.fill(); x.restore(); }, a, b, r * 2 + 2); }
    for (let i = 0; i < 40; i++) { const a = rnd() * N, b = rnd() * N; wrap((u, v) => { x.fillStyle = 'rgba(255,255,255,.75)'; x.beginPath(); x.arc(u, v, 1.5, 0, TAU); x.fill(); }, a, b, 4); }
  },
  grease(x, N, rnd, wrap) { // 機油漬：一塊塊邊緣糊掉的黑漬、手指抹過的痕跡
    for (let i = 0; i < 11; i++) { const a = rnd() * N, b = rnd() * N, r = 10 + rnd() * 24, k = 0.1 + rnd() * 0.2; for (let j = 0; j < 5; j++) { const da = (rnd() - 0.5) * r, db = (rnd() - 0.5) * r, q = r * (0.4 + rnd() * 0.5); wrap((u, v) => { const g = x.createRadialGradient(u + da, v + db, 0, u + da, v + db, q); g.addColorStop(0, 'rgba(14,12,10,' + k + ')'); g.addColorStop(0.6, 'rgba(14,12,10,' + k * 0.7 + ')'); g.addColorStop(1, 'rgba(14,12,10,0)'); x.fillStyle = g; x.fillRect(u + da - q, v + db - q, q * 2, q * 2); }, a, b, r * 2); } }
    x.lineCap = 'round'; for (let i = 0; i < 7; i++) { const a = rnd() * N, b = rnd() * N, an = rnd() * TAU, l = 18 + rnd() * 26; for (let f = 0; f < 3; f++) { const ox = -Math.sin(an) * f * 7, oy = Math.cos(an) * f * 7, al = 0.16 + rnd() * 0.2; wrap((u, v) => { x.strokeStyle = 'rgba(20,16,12,' + al + ')'; x.lineWidth = 5; x.beginPath(); x.moveTo(u + ox, v + oy); x.lineTo(u + ox + Math.cos(an) * l, v + oy + Math.sin(an) * l); x.stroke(); }, a, b, 60); } }
  },
});

/* ================= 2. 貼著身體的布（圍裙、名牌…） =================
   先把身體網格換到「站著的人」座標：x 左手邊、y 往上（腳底 0）、z 前面，單位公尺；
   某個高度的身體輪廓取凸包（布是繃在最凸的地方之間，不會陷進去），布就放在輪廓外面一點點，骨架權重抄最近的身體頂點。 */
function bodyOf(I) {
  if (I.castB) return I.castB;
  const g = I.mesh.geometry.attributes, P = g.position.array, SI = g.skinIndex.array, SW = g.skinWeight.array, N = g.position.count;
  const at = n => new THREE.Vector3().setFromMatrixPosition(I.bind[I.idx[n]]).applyMatrix4(I.bindInv), axis = v => { const a = v.toArray(), k = [0, 1, 2].sort((i, j) => Math.abs(a[j]) - Math.abs(a[i]))[0], r = [0, 0, 0]; r[k] = Math.sign(a[k]); return new THREE.Vector3().fromArray(r); };
  const pel = at('Bip01_Pelvis'), up = axis(at('Bip01_Head').sub(pel)), left = axis(at('Bip01_L_UpperArm').sub(at('Bip01_R_UpperArm'))), fr = new THREE.Vector3().crossVectors(left, up), v = new THREE.Vector3();
  let lo = 1e9, hi = -1e9; for (let i = 0; i < N; i++) { const h = v.fromArray(P, i * 3).dot(up); if (h < lo) lo = h; if (h > hi) hi = h; }
  const um = (hi - lo) / (I.av.female ? 1.63 : 1.74), o = pel.clone().addScaledVector(up, lo - pel.dot(up)), arm = I.names.map(n => /UpperArm|Forearm|Hand|Finger/.test(n)), hd = I.names.map((n, i) => !!I.face[i] || n === 'Bip01_Neck');
  // 身體的三角面（手臂、頭不算）：量輪廓時用平面切過去，不能只看頂點（面數少的地方會量得太小，布就陷進衣服裡）
  const TR = []; for (let t = 0; t < N; t += 3) { let a = 0, h = 0; const q = []; for (let c = 0; c < 3; c++) { for (let k = 0; k < 4; k++) { const b = SI[(t + c) * 4 + k], w = SW[(t + c) * 4 + k]; if (arm[b]) a += w; if (hd[b]) h += w; } v.fromArray(P, (t + c) * 3).sub(o); q.push(v.dot(left) / um, v.dot(up) / um, v.dot(fr) / um); } if (a < 0.9 && h < 1.2) TR.push(q); }
  const X = [], Y = [], Z = [], V = [], HN = [], seen = new Set();
  for (let i = 0; i < N; i++) { let a = 0, h = 0; for (let k = 0; k < 4; k++) { const b = SI[i * 4 + k], w = SW[i * 4 + k]; if (arm[b]) a += w; if (hd[b]) h += w; } if (a > 0.45) continue;
    v.fromArray(P, i * 3).sub(o); const x = v.dot(left) / um, y = v.dot(up) / um, z = v.dot(fr) / um, key = Math.round(x * 400) + ',' + Math.round(y * 400) + ',' + Math.round(z * 400); if (seen.has(key)) continue; seen.add(key); X.push(x); Y.push(y); Z.push(z); V.push(i); HN.push(h > 0.5 ? 1 : 0); }
  { const od = X.map((_, i) => i).sort((a, b) => Y[a] - Y[b]), re = L => { const r = od.map(i => L[i]); L.length = 0; for (const e of r) L.push(e); }; for (const L of [X, Z, V, HN, Y]) re(L); } // 照高度排好：找最近的頂點只看上下 9 公分
  const B = { I, X, Y, Z, V, HN, SI, SW, TR, n: X.length, hull: new Map(), side: new Map() };
  B.put = (x, y, z, out, k) => { v.copy(o).addScaledVector(left, x * um).addScaledVector(up, y * um).addScaledVector(fr, z * um); out[k] = v.x; out[k + 1] = v.y; out[k + 2] = v.z; };
  return (I.castB = B);
}
const HK = 72;
function support(pts) { const h = new Float32Array(HK).fill(-1e9); for (let k = 0; k < HK; k++) { const s = Math.sin(k / HK * TAU), c = Math.cos(k / HK * TAU); for (let i = 0; i < pts.length; i += 2) { const d = pts[i] * s + pts[i + 1] * c; if (d > h[k]) h[k] = d; } } return h; }
function radial(h, th) { let r = 9; for (let k = 0; k < HK; k++) { const c = Math.cos(k / HK * TAU - th); if (c > 0.2) { const q = h[k] / c; if (q < r) r = q; } } return r; }
/* 平面（第 ax 軸＝c）切過身體三角面的交點，取另外兩軸 i、j */
function slice(B, ax, c, i, j, sub, test) { const out = []; for (const q of B.TR) { if (test && !test(q)) continue; for (let k = 0; k < 3; k++) { const a = k * 3, b = (k + 1) % 3 * 3, u = q[a + ax] - c, w = q[b + ax] - c; if (u * w > 0 || u === w) continue; const t = u / (u - w); out.push(q[a + i] + (q[b + i] - q[a + i]) * t, q[a + j] + (q[b + j] - q[a + j]) * t - sub); } } return out; }
/* 某個高度、某個方向（0＝正面、＋往左手邊）的身體半徑 */
function rad(B, y, th) {
  const j = y / 0.02, j0 = Math.floor(j), f = j - j0, H = q => { let h = B.hull.get(q); if (!h) { const pts = slice(B, 1, q * 0.02, 0, 2, 0); h = pts.length > 8 ? support(pts) : null; B.hull.set(q, h); } return h; };
  const a = H(j0), b = H(j0 + 1); if (!a && !b) return 0.12; return radial(a || b, th) * (1 - f) + radial(b || a, th) * f;
}
/* 從前胸越過肩膀到背後：x 固定的切面（0＝正上方、＋往前） */
function over(B, x, ps) {
  const q = Math.round(x * 50); let h = B.side.get(q); if (!h) { const pts = slice(B, 0, x, 2, 1, 1.12, t => t[1] > 0.95 && t[4] > 0.95 && t[7] > 0.95); h = support(pts); B.side.set(q, h); } return radial(h, ps);
}
/* 一塊布：cols×rows 的格子，at(u, v) 給每個點的 [x, y, z]，uv(u, v) 給貼圖位置；hang(y) 回傳多少要跟著骨盆（裙擺） */
function sheet(B, list) {
  const pos = [], uv = [], si = [], sw = [], ix = [], t3 = [0, 0, 0], I = B.I.idx, pelvis = I.Bip01_Pelvis, thL = I.Bip01_L_Thigh, thR = I.Bip01_R_Thigh, low = y => { let a = 0, b = B.n; while (a < b) { const m = (a + b) >> 1; if (B.Y[m] < y) a = m + 1; else b = m; } return a; };
  for (const q of list) { const s0 = pos.length / 3;
    for (let j = 0; j <= q.rows; j++) for (let i = 0; i <= q.cols; i++) {
      const u = i / q.cols, v = j / q.rows, [x, y, z] = q.at(u, v); B.put(x, y, z, t3, 0); pos.push(t3[0], t3[1], t3[2]); const t = q.uv(u, v); uv.push(t[0], t[1]);
      const best = [[1e9, 0], [1e9, 0], [1e9, 0], [1e9, 0]]; for (let k = low(y - 0.09); k < B.n; k++) { const dy = B.Y[k] - y; if (dy > 0.09) break; if (B.HN[k] && y < 1.42) continue; const dx = B.X[k] - x, dz = B.Z[k] - z, d = dx * dx + dy * dy + dz * dz; if (d < best[3][0]) { let m = 3; while (m > 0 && best[m - 1][0] > d) { best[m] = best[m - 1]; m--; } best[m] = [d, B.V[k]]; } }
      const W = new Map(), hang = q.hang ? q.hang(y) : 0; let sum = 0; for (const [d, vi] of best) { if (d > 1e8) continue; const k = 1 / (d + 1e-5); sum += k; for (let c = 0; c < 4; c++) { const w = B.SW[vi * 4 + c]; if (w > 0) W.set(B.SI[vi * 4 + c], (W.get(B.SI[vi * 4 + c]) || 0) + w * k); } }
      for (const [b, w] of W) W.set(b, w / (sum || 1) * (1 - hang)); const add = (b, w) => W.set(b, (W.get(b) || 0) + w); if (!sum) add(pelvis, 1); else if (hang) { const s = Math.min(1, Math.max(0, x / 0.16 + 0.5)); add(pelvis, hang * 0.3); add(thL, hang * 0.7 * s); add(thR, hang * 0.7 * (1 - s)); } // 裙擺：左半邊跟左腿、右半邊跟右腿，中間各一半
      const L = Array.from(W).sort((a, b) => b[1] - a[1]).slice(0, 4), tt = L.reduce((s, e) => s + e[1], 0) || 1; for (let c = 0; c < 4; c++) { si.push(L[c] ? L[c][0] : 0); sw.push(L[c] ? L[c][1] / tt : 0); }
    }
    for (let j = 0; j < q.rows; j++) for (let i = 0; i < q.cols; i++) { const a = s0 + j * (q.cols + 1) + i, b = a + 1, c = a + q.cols + 1, d = c + 1; ix.push(a, c, b, b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const pol = (B, th, y, off) => { const r = rad(B, y, th) + off; return [Math.sin(th) * r, y, Math.cos(th) * r]; };
/* 貼在身上的一小片（名牌、背後的圖）：中心方向 th0、寬 w、下緣 y0、上緣 y1 */
const patch = (B, th0, w, y0, y1, off, n) => ({ cols: n || 6, rows: n || 6, at: (u, v) => { const y = y1 + (y0 - y1) * v; return pol(B, th0 + (u - 0.5) * w / rad(B, y, th0), y, off); }, uv: (u, v) => [u, 1 - v] });
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
const cloth = (map, o) => new THREE.MeshLambertMaterial(Object.assign({ map, side: THREE.DoubleSide, alphaTest: 0.4 }, o || {}));
const FONT = () => (G.world && G.world.FONT) || 'sans-serif';

const MAKE = {
  apron(B) { // 圍裙：胸前一塊、腰帶一圈、裙擺、兩條肩帶、背後打結垂下來的帶子
    const yW = 0.99, yT = 1.19, yB = 0.5, NR = 14, NC = 34, half = 1.36, R = []; // 裙擺：腰以下順順垂下來，不會往內縮
    for (let j = 0; j <= NR; j++) { const y = yW + (yB - yW) * j / NR, row = []; for (let i = 0; i <= NC; i++) { const th = (i / NC - 0.5) * 2 * half; let r = rad(B, Math.max(y, 0.62), th) + 0.014 + 0.016 * j / NR; if (j) r = Math.max(r, R[j - 1][i] - 0.002); row.push(r); } R.push(row); }
    const tu = (arc) => 0.5 + arc / 1.1, tv = y => (y - 0.45) / 0.8, PL = [0.03, 0.03];
    const skirt = { cols: NC, rows: NR, hang: y => Math.min(1, Math.max(0, (0.93 - y) / 0.16)), at: (u, v) => { const j = Math.round(v * NR), i = Math.round(u * NC), th = (u - 0.5) * 2 * half, r = R[j][i] + Math.sin(th * 8.5 + 0.6) * 0.0095 * v + Math.sin(th * 15) * 0.004 * v; return [Math.sin(th) * r, yW + (yB - yW) * v + Math.cos(th * 3) * 0.004 * v, Math.cos(th) * r]; }, uv: (u, v) => [tu((u - 0.5) * 2 * half * 0.2), tv(yW + (yB - yW) * v)] };
    const bib = { cols: 14, rows: 10, at: (u, v) => { const y = yW + (yT - yW) * v, w = 0.3 - 0.07 * v; return pol(B, (u - 0.5) * w / rad(B, y, 0), y, 0.014); }, uv: (u, v) => [tu((u - 0.5) * (0.3 - 0.07 * v)), tv(yW + (yT - yW) * v)] };
    const band = { cols: 48, rows: 2, at: (u, v) => pol(B, (u - 0.5) * TAU, yW - 0.018 + 0.036 * v, 0.016), uv: (u, v) => [0.02 + 0.03 * v, 0.02] };
    const strap = s => ({ cols: 2, rows: 26, at: (u, v) => { const x = s * 0.1, ps = 1.28 - v * 3.35, r = over(B, x, ps) + 0.011; return [x + (u - 0.5) * 0.03, 1.12 + Math.cos(ps) * r, Math.sin(ps) * r]; }, uv: () => PL });
    const tail = s => ({ cols: 2, rows: 8, at: (u, v) => pol(B, Math.PI + s * (0.05 + 0.16 * v) + (u - 0.5) * 0.13, yW - 0.01 - 0.24 * v, 0.02 + Math.sin(v * 5 + s) * 0.004), uv: () => PL });
    const bow = s => ({ cols: 6, rows: 4, at: (u, v) => { const a = u * Math.PI, w = 0.014 + 0.02 * Math.sin(a); return pol(B, Math.PI + s * u * 0.42, yW + 0.004 + (v - 0.5) * 2 * w - 0.02 * u, 0.022 + 0.02 * Math.sin(a)); }, uv: () => PL });
    const tex = canvasTex(768, 600, (x, w, h) => {
      x.fillStyle = '#b3202b'; x.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 3) { x.fillStyle = 'rgba(255,255,255,.028)'; x.fillRect(i, 0, 1, h); } for (let i = 0; i < h; i += 3) { x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(0, i, w, 1); }
      const X = a => w * (0.5 + a / 1.1), Yy = y => h * (1 - (y - 0.45) / 0.8), st = (pts, col) => { x.strokeStyle = col || 'rgba(255,214,160,.75)'; x.lineWidth = 1.6; x.setLineDash([6, 4]); x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(X(p[0]), Yy(p[1])) : x.moveTo(X(p[0]), Yy(p[1]))); x.stroke(); x.setLineDash([]); };
      st([[-0.108, 1.178], [0.108, 1.178]]); st([[-0.108, 1.178], [-0.142, 1.0]]); st([[0.108, 1.178], [0.142, 1.0]]); st([[-0.5, 0.515], [0.5, 0.515]]);
      x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(X(-0.135), Yy(0.845), X(0.135) - X(-0.135), Yy(0.67) - Yy(0.845)); x.fillStyle = '#a51c27'; x.fillRect(X(-0.13), Yy(0.85), X(0.13) - X(-0.13), Yy(0.68) - Yy(0.85)); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(X(-0.13), Yy(0.85), X(0.13) - X(-0.13), 7); // 大口袋
      st([[-0.126, 0.84], [-0.126, 0.684], [0.126, 0.684], [0.126, 0.84]]); st([[0, 0.846], [0, 0.684]]); st([[-0.126, 0.832], [0.126, 0.832]]);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe9b8'; x.font = '900 33px ' + FONT(); x.fillText('阿珠雞排', X(0), Yy(1.115)); x.font = '700 15px ' + FONT(); x.fillText('中壢觀光夜市', X(0), Yy(1.07)); x.strokeStyle = '#ffd24d'; x.lineWidth = 3; x.beginPath(); x.moveTo(X(-0.08), Yy(1.145)); x.lineTo(X(0.08), Yy(1.145)); x.stroke();
      for (let i = 0; i < 26; i++) { const a = ((i * 37) % 100) / 100 - 0.5, b = 0.52 + ((i * 61) % 100) / 100 * 0.6, r = 2 + (i * 13) % 7; x.fillStyle = i % 3 ? 'rgba(255,236,200,.13)' : 'rgba(60,10,8,.2)'; x.beginPath(); x.ellipse(X(a * 0.6), Yy(b), r * 1.3, r, i, 0, TAU); x.fill(); } // 麵粉、油漬
      x.fillStyle = '#93161f'; x.fillRect(0, h - 40, 60, 40); });
    return [{ geo: sheet(B, [skirt, bib, band, strap(1), strap(-1), tail(1), tail(-1), bow(1), bow(-1)]), mat: cloth(tex, { alphaTest: 0 }) }];
  },
  card(B) { // 掛在脖子上的計程車駕駛證
    const line = s => ({ cols: 1, rows: 22, at: (u, v) => { const th = s * (1.18 * (1 - v) + 0.07), y = 1.475 - 0.245 * Math.pow(v, 0.92) + (u - 0.5) * 0.011; return pol(B, th + (u - 0.5) * 0.03 * s, y, 0.007); }, uv: () => [0.98, 0.02] });
    const tex = canvasTex(256, 384, (x, w, h) => { x.fillStyle = '#fbfaf4'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2b705'; x.fillRect(0, 0, w, 92); x.fillStyle = '#1a1a1a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 40px ' + FONT(); x.fillText('計程車駕駛', w / 2, 48);
      x.fillStyle = '#b9cbd8'; x.fillRect(64, 112, 128, 150); x.fillStyle = '#c99a78'; x.beginPath(); x.ellipse(128, 174, 33, 41, 0, 0, TAU); x.fill(); x.fillStyle = '#b4b4b0'; x.beginPath(); x.ellipse(128, 146, 36, 23, 0, Math.PI, TAU); x.fill(); x.fillStyle = '#e0a92a'; x.beginPath(); x.ellipse(128, 262, 62, 42, 0, Math.PI, TAU); x.fill(); x.strokeStyle = '#8a6a2a'; x.lineWidth = 3; x.strokeRect(101, 165, 22, 15); x.strokeRect(133, 165, 22, 15);
      x.fillStyle = '#1a1a1a'; x.font = '900 46px ' + FONT(); x.fillText('老　陳', w / 2, 302); x.fillStyle = '#555'; x.font = '700 22px ' + FONT(); x.fillText('中壢車站排班', w / 2, 346); x.strokeStyle = '#8c8c88'; x.lineWidth = 5; x.strokeRect(3, 3, w - 6, h - 6); x.fillStyle = '#1f4f9c'; x.fillRect(w - 12, h - 12, 12, 12); });
    return [{ geo: sheet(B, [patch(B, 0, 0.062, 1.135, 1.228, 0.013, 3), line(1), line(-1)]), mat: cloth(tex) }];
  },
  hanky(B) { // 西裝口袋巾、金色領章
    const tex = canvasTex(128, 96, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#f5f1e6'; x.beginPath(); x.moveTo(10, h); x.lineTo(22, 40); x.lineTo(44, 58); x.lineTo(66, 14); x.lineTo(88, 52); x.lineTo(108, 34); x.lineTo(118, h); x.closePath(); x.fill(); x.strokeStyle = 'rgba(120,105,80,.55)'; x.lineWidth = 3; x.beginPath(); x.moveTo(44, 58); x.lineTo(50, h); x.moveTo(88, 52); x.lineTo(82, h); x.stroke(); });
    const pin = canvasTex(64, 64, (x, w) => { x.clearRect(0, 0, w, w); const g = x.createRadialGradient(26, 24, 2, 32, 32, 30); g.addColorStop(0, '#fff2b0'); g.addColorStop(0.5, '#e0b030'); g.addColorStop(1, '#8a6414'); x.fillStyle = g; x.beginPath(); x.arc(32, 32, 29, 0, TAU); x.fill(); x.fillStyle = '#5a3c08'; x.font = '900 34px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('仲', 32, 34); });
    return [{ geo: sheet(B, [patch(B, 0.52, 0.058, 1.268, 1.31, 0.006, 4)]), mat: cloth(tex) }, { geo: sheet(B, [patch(B, -0.36, 0.021, 1.345, 1.366, 0.008, 2)]), mat: cloth(pin) }];
  },
  tag(B) { // 胸前的名牌「阿義」
    const tex = canvasTex(256, 144, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#f4f2ea'; x.strokeStyle = '#b5271f'; x.lineWidth = 11; x.beginPath(); x.ellipse(w / 2, h / 2, w / 2 - 9, h / 2 - 9, 0, 0, TAU); x.fill(); x.stroke(); x.fillStyle = '#17305c'; x.font = '900 66px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('阿義', w / 2, h / 2 + 3); x.fillStyle = 'rgba(20,16,12,.3)'; x.beginPath(); x.ellipse(190, 104, 34, 15, 0.4, 0, TAU); x.fill(); });
    const back = canvasTex(512, 160, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#f2efe4'; x.font = '900 104px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('阿義修車', w / 2, h / 2 + 4); });
    return [{ geo: sheet(B, [patch(B, 0.5, 0.088, 1.27, 1.32, 0.006, 5)]), mat: cloth(tex) }, { geo: sheet(B, [patch(B, Math.PI, 0.27, 1.245, 1.33, 0.009, 12)]), mat: cloth(back) }];
  },
  flame(B) { // 外套背後：火焰圓徽＋「飆」
    const tex = canvasTex(512, 512, (x, w) => { x.clearRect(0, 0, w, w); const c = w / 2, fl = (R, n, col, ro, k) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + ro + i / n * TAU, b = a + TAU / n * 0.5, up = 0.72 + 0.28 * Math.max(0, -Math.sin(a)), r1 = R * (0.94 + 0.06 * ((i * 7) % 3) / 2) * up, r0 = R * k; const p = [c + Math.cos(a + 0.14) * r1, c + 22 + Math.sin(a + 0.14) * r1], q = [c + Math.cos(b) * r0, c + 22 + Math.sin(b) * r0]; if (!i) x.moveTo(p[0], p[1]); else x.quadraticCurveTo(c + Math.cos(a - 0.1) * r0 * 1.1, c + 22 + Math.sin(a - 0.1) * r0 * 1.1, p[0], p[1]); x.quadraticCurveTo(c + Math.cos(a + 0.2) * r0 * 1.12, c + 22 + Math.sin(a + 0.2) * r0 * 1.12, q[0], q[1]); } x.fill(); };
      fl(250, 13, '#e8381a', 0, 0.68); fl(222, 13, '#ff8a1c', 0.1, 0.68); fl(196, 13, '#ffd23a', 0.2, 0.7); x.fillStyle = '#17121c'; x.beginPath(); x.arc(c, c + 22, 138, 0, TAU); x.fill(); x.lineWidth = 8; x.strokeStyle = '#fff6da'; x.stroke(); x.fillStyle = '#fff'; x.font = '900 176px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('飆', c, c + 28); });
    return [{ geo: sheet(B, [patch(B, Math.PI, 0.27, 1.13, 1.4, 0.01, 16)]), mat: cloth(tex) }];
  },
};
CA.MAKE = MAKE; CA.kit = { sheet, pol, patch, canvasTex, cloth, rad, over, FONT }; /* 鑄刀師父（smith.js）也用同一套做圍裙、手巾、家紋 */
/* 某個人的配件（做一次就留著） */
function partsOf(id, I) {
  const key = id + '|' + I.name; let L = CA.parts[key]; if (L) return L; const t0 = performance.now(), w = WEAR[id]; L = CA.parts[key] = []; const B = bodyOf(I); for (const k in MAKE) if (w[k]) L.push(...MAKE[k](B)); CA.ms = Math.max(CA.ms || 0, performance.now() - t0); return L;
}
/* 穿上：looks.js 每次把模型套到人身上時呼叫（同一副模型可能先後給不同人用，所以先拿掉上一個人的） */
CA.wear = function (av, h, inst) {
  if (inst.castG) { for (const m of inst.castG) if (m.parent) m.parent.remove(m); inst.castG = null; }
  const id = h && h.cast, w = id && WEAR[id]; if (!w || !av.npc) return;
  try {
    const L = partsOf(id, av.B);
    const b = inst.mesh; inst.castG = L.map(q => { const m = new THREE.SkinnedMesh(q.geo, q.mat); m.frustumCulled = false; m.castShadow = true; m.position.copy(b.position); m.quaternion.copy(b.quaternion); m.scale.copy(b.scale); b.parent.add(m); m.bind(b.skeleton, b.bindMatrix); return m; });
  } catch (e) { CA.err = String(e && e.stack || e); console.warn('cast', e); }
};

/* ================= 3. 提早組好、每格更新 ================= */
const dist = n => { const p = G.player; return Math.hypot(n.x - p.x, n.z - p.z); };
/* 玩家選的角色剛好是同一張臉（阿豪＝阿德、大熊＝小馬…）：那個人換成沒人用的另一張臉 */
const ALT = {}; function specFor(id) {
  const s = SPEC[id], h = G.player && G.player.h, f = h && h.avFix, av = f && PP.avs[f], mine = av && av.uses ? av.uses[1] : f; if (s.face !== mine) return s;
  const k = s.g === 'f' ? 'Business_Female_01' : 'Male_Adult_09'; return ALT[id] || (ALT[id] = Object.assign({}, s, { face: k, cut: k }));
}
CA.specFor = specFor;
/* 這個人要用的模型（六個人用指定的；其他任務人物照自己的外觀） */
function claim(n, id) {
  const h = n.h; if (!h) return; if (id) { const sp = specFor(id); if (h.cast === id && h.lkSpec === sp) return; h.cast = id; h.lkSpec = sp; h.lkMats = null; h.vip = 2; Object.assign(n, { pat: WEAR[id].pat || null, patS: WEAR[id].patS, tat: !!WEAR[id].tat, chainOn: !!WEAR[id].chainOn, smoker: !!WEAR[id].smoker }); if (h.sk) PP.release(h); h.av = null; return; }
  if (h.vip || h.avFix) return; h.vip = n.type === 'gang' || n.type === 'cop' ? 1 : 2;
  if (h.vip === 2 && h.look && h.look.old && h.look.female && h.lkSpec === undefined) { const s = LK.npcSpec(h); s.face = s.cut = 'Female_Adult_09'; s.body = 'Female_Adult_09'; } // 阿嬤：比較有年紀的那張臉
}
CA.claim = claim;
/* 叫 looks.js 組：離得近的先、任務人物排在所有路人前面 */
function warm() {
  if (!CA.on || !PP.ready || !G.player) return;
  let made = false; for (const g of MS.givers) { const n = g.npc; if (!n || n.removed || !SPEC[g.id]) continue; claim(n, g.id); const d = dist(n); if (lite() && d > CA.range) continue; n.h.lkSpec.vip = 1e7 - d; const nm = LK.npcPick(n.h, null); if (nm && !made && !CA.parts[g.id + '|' + n.h.lkSpec.body]) { made = true; partsOf(g.id, PP.avs[nm].B); } } // 配件也先做好（一次做一個人的），走近時不會卡一下
  if (MS.active) for (const n of G.npcs) if (n.mission && !n.removed && n.type !== 'giver' && n.hp > 0 && n.h && !n.h.avFix && n.type !== 'cop') { claim(n); const d = dist(n); if (d > CA.range) continue; LK.npcSpec(n.h).vip = (n.h.vip === 2 ? 1e7 : 5e6) - d; LK.npcPick(n.h, null); }
}
CA.warm = warm;
CA.ready = () => MS.givers.filter(g => SPEC[g.id] && PP.avs[LK.npcKey(specFor(g.id))]).length;
if (LK.npc) { LK.npc.max += lite() ? 6 : 10; LK.npc.faceMax += 4; }
if (PP.first) { const f = PP.first.slice(), add = []; for (const id of ['quest', 'chen', 'zhu', 'bao', 'yi', 'ma']) for (const n of [SPEC[id].body, SPEC[id].face]) if (f.indexOf(n) < 0 && add.indexOf(n) < 0) add.push(n); PP.first = f.slice(0, 1).concat(add, f.slice(1)); } // 主角的模型之後，先下載六個人要用的
setInterval(() => { if (G.started && !G.paused) return; try { warm(); } catch (e) { CA.err = String(e); } }, 600); // 標題畫面、暫停時也繼續組
let wt = 0;
G.onTick.push(function castTick(dt) {
  wt -= dt; if (wt <= 0) { wt = 0.5; warm(); }
  for (const g of MS.givers) { const n = g.npc; if (!n || n.removed || !n.h.cast || !GK) continue;
    if (n.h.sk && n.h.lkMats && !n.h.lkMats.gk && (n.pat || n.tat) && GK.dress) GK.dress(n); // 花紋、刺青
    if ((n.chainOn || n.smoker) && GK.wearGear) GK.wearGear(n, dt); } // 金項鍊、香菸
});
})();
