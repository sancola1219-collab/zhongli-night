'use strict';
/* 每棟房子的門（一）：門在哪一面牆、站在哪裡、走不走得到。走到附近才算，算過的記著；
   房子沒有店面就開一扇真的門，有騎樓店面的開「樓梯門」上二樓，拉下鐵捲門的店從旁邊的小門撬開。
   門本身（門框、門把、門牌、門燈…）怎麼畫也在這個檔案後半段。進去以後的事在 loot.js。 */
(function () {
const W = G.world; if (!W || !W.ready || !W.bTile) return;
const G2 = W.geo, TILE = 256;
const D = G.doors = {};
const LT = G.loot = G.loot || {};
/* 固定亂數：用位置算，不用房子的編號（地圖擴大後編號會變） */
const hstr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
D.hash = hstr;
D.rng = function (seed) { let a = typeof seed === 'string' ? hstr(seed) : seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/* 牆的座標系：u 沿著牆（從外面看由左到右）、o 往外；P(u,o) 是世界座標。a→b 是逆時針多邊形的一條邊 */
const frame = D.frame = function (ax, az, bx, bz) {
  const L = Math.hypot(ax - bx, az - bz) || 1e-6, tx = (ax - bx) / L, tz = (az - bz) / L, nx = -tz, nz = tx;
  return { L, tx, tz, nx, nz, ry: Math.atan2(-tz, tx), yaw: Math.atan2(nx, nz), P: (u, o) => [bx + tx * u + nx * o, bz + tz * u + nz * o], U: (x, z) => [(x - bx) * tx + (z - bz) * tz, (x - bx) * nx + (z - bz) * nz] };
};
const edgeF = (p, k) => { const n = p.length / 2, c = (k + 1) % n; return frame(p[2 * k], p[2 * k + 1], p[2 * c], p[2 * c + 1]); };
D.edgeF = edgeF;

/* ---------- 站得到嗎 ---------- */
const railD = (x, z) => { let bd = 1e9; const i = Math.floor(x / TILE), j = Math.floor(z / TILE); for (const r of W.railTile.get(W.key ? W.key(i, j) : 0) || []) { if (r.tu) continue; const p = r.p, bb = r.bb; if (bb && (x < bb[0] - 8 || x > bb[2] + 8 || z < bb[1] - 8 || z > bb[3] + 8)) continue; for (let k = 0; k + 3 < p.length; k += 2) { const q = G2.near(x, z, p[k], p[k + 1], p[k + 2], p[k + 3]); if (q[3] < bd) bd = q[3]; } } return Math.sqrt(bd); };
D.railD = railD;
const RS = 0.42; // 人的半徑 0.4，再多一點點
/* 門外 out 公尺的地方站得下人、走到門口中間沒有東西、不在水裡、離鐵軌夠遠 */
const thinHit = (x, z, r) => { const q = { x, z }, i0 = x, j0 = z; W.collide(q, r); return Math.abs(q.x - i0) > 0.03 || Math.abs(q.z - j0) > 0.03; };
function standOK(x, z, r) { return !W.hitsSolid(x, z, r || RS) && !thinHit(x, z, (r || RS) - 0.02); }
D.standOK = standOK;
/* 從 (x,z) 用走的走得到馬路嗎：整張地圖共用半公尺的格子，往最近的路找過去（圍牆、房子、河都算擋住）。
   找過的格子記著「通／不通」，同一個院子裡的房子只要找一次 */
const S = 0.5, cellV = new Map(), ck = (i, j) => (i + 40000) * 100000 + j + 40000;
const freeC = (i, j) => !W.hitsSolid((i + 0.5) * S, (j + 0.5) * S, 0.38);
function reach(x, z, lim) {
  if (W.onRoad(x, z)) return true;
  let i0 = Math.floor(x / S), j0 = Math.floor(z / S);
  if (!freeC(i0, j0)) { let f = null; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (freeC(i0 + a, j0 + c)) { f = [i0 + a, j0 + c]; break; } if (!f) return false; i0 = f[0]; j0 = f[1]; }
  const v0 = cellV.get(ck(i0, j0)); if (v0 !== undefined) return v0;
  const ne = W.nearestEdge(x, z, 90) || W.nearestEdge(x, z, 600), tx = ne ? ne.x : x + 500, tz = ne ? ne.z : z, seen = new Set([ck(i0, j0)]), heap = [];
  const push = (i, j, g) => { heap.push([g * 0.6 + Math.hypot((i + 0.5) * S - tx, (j + 0.5) * S - tz), i, j, g]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m; } } return top; };
  push(i0, j0, 0); let n = 0, res = false;
  while (heap.length) {
    const [, i, j, g] = pop(); if (++n > (lim || 14000)) { res = false; break; }
    if (W.onRoad((i + 0.5) * S, (j + 0.5) * S) || Math.hypot(i - i0, j - j0) * S > 60) { res = true; break; }              // 到馬路了，或走出 60 公尺都沒被圍住
    let known; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = ck(i + a, j + c); if (seen.has(k)) continue; const v = cellV.get(k); if (v !== undefined) { known = v; break; } seen.add(k); if (freeC(i + a, j + c)) push(i + a, j + c, g + S); else seen.delete(k); }
    if (known !== undefined) { res = known; break; }
  }
  if (cellV.size > 400000) cellV.clear(); for (const k of seen) cellV.set(k, res);
  return res;
}
D.reach = reach; D.clearReach = () => cellV.clear(); // 區塊卸載再重建，圍牆、攤子可能不一樣
W.onUntile.push(() => cellV.clear());

/* ---------- 一棟房子的門 ---------- */
const KIND = { 5: 'factory', 8: 'school', 9: 'clinic', 10: 'office', 11: 'office', 12: 'site', 14: 'factory' };
/* 這棟房子在地圖上是什麼（醫院、派出所、學校、銀行…）：先看房子的名字，再看裡面的地點，最後看它蓋在哪種土地上。回傳 [室內種類, 用途, 名稱] 或 null（一般房子） */
const USES = { hospital: ['clinic', 'hospital', '醫院'], police: ['office', 'police', '派出所'], fire: ['office', 'fire', '消防隊'], school: ['school', 'school', '學校教室'], bank: ['office', 'bank', '銀行'], post: ['office', 'bank', '郵局'], hotel: ['office', 'hotel', '旅館'], gov: ['office', 'gov', '公家機關'], church: ['office', 'church', '教會'], temple: ['temple', 'temple', '廟的廂房'], station: ['office', 'gov', '車站辦公室'], hall: ['office', 'gov', '活動中心'] };
const NAMES = [[/醫院/, 'hospital'], [/派出所|分駐所|警察|^(?!.*(檢驗|稅|水|電信)).*分局/, 'police'], [/消防/, 'fire'], [/國小|國中|高中|高商|家商|高工|大學$|學院|幼兒園|幼稚園/, 'school'], [/銀行/, 'bank'], [/郵局/, 'post'], [/飯店|旅館|旅店|旅社|輕旅|酒店/, 'hotel'], [/區公所|戶政|稅務|地政|法院|健保/, 'gov'], [/教會|天主|教堂|禮拜堂|聖心堂/, 'church']];
D.use = function (b) {
  const nm = b.n >= 0 ? W.name(b.n) : '', t = b.t, pick = k => k && USES[k], byN = s => { for (const q of NAMES) if (q[0].test(s)) return q[1]; return null; };
  if (t === 9) return USES.hospital; if (t === 10) return USES.station; if (t === 8) return USES.school; if (t === 5 || t === 12 || t === 14) return null;
  const k = nm && byN(nm); if (k && (k !== 'school' || t !== 3)) return pick(k); if (t === 11) return USES.hall;
  if (W.poiTile && W.poiTile.get && W.key) { const bb = b.bb || [b.cx - 40, b.cz - 40, b.cx + 40, b.cz + 40], p = b.p, pip = (x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }; let best = null;
    for (let i = Math.floor(bb[0] / TILE); i <= Math.floor(bb[2] / TILE); i++) for (let j = Math.floor(bb[1] / TILE); j <= Math.floor(bb[3] / TILE); j++) for (const q of W.poiTile.get(W.key(i, j)) || []) { if (q.x < bb[0] || q.x > bb[2] || q.z < bb[1] || q.z > bb[3] || !pip(q.x, q.z)) continue; let c = null; if (q.c === 'hospital' || q.c === 'police' || q.c === 'fire') c = q.c; else if (t !== 3 && (t !== 2 || b.a < 400)) { if (q.c === 'temple') c = /教會|基督|天主|教堂|聖心/.test(q.name || '') && !/宮|廟|寺/.test(q.name) ? 'church' : b.a < 600 ? 'temple' : null; else if (t !== 2 && t !== 1 && (q.c === 'bank' && !/ATM|提款/i.test(q.name || '') || q.c === 'hotel' || q.c === 'post' || q.c === 'gov' || q.c === 'school' && byN(q.name || '') === 'school')) c = q.c; } if (c && (!best || USES[c][1] === 'hospital' || USES[c][1] === 'police')) best = c; }
    if (best) return pick(best); }
  if (t !== 2 && t !== 3 && t !== 1 && b.a >= 50) { const l = W.landAt && W.landAt(b.cx, b.cz); if (l && l.t === 14) return USES.hospital; if (l && l.t === 10 && !/宿舍|舍$|餐廳|會館/.test(nm)) return USES.school; }
  return null;
};
const mk = (b, id, f, u, A, st, o) => { const w = f.P(u, -A), s = f.P(u, -A + (o && o.out || 0.95)); return Object.assign({ b, id, f, u, A, x: w[0], z: w[1], nx: f.nx, nz: f.nz, yaw: f.yaw, ry: f.ry, sx: s[0], sz: s[1], st }, o); };
/* 這個位置開門行不行；out：站的地方離牆多遠（窄巷子用 0.6） */
function tryAt(b, id, f, u, A, st, o, strict) {
  for (const out of strict ? [0.95] : [0.95, 0.7, 0.55]) {
    const s = f.P(u, -A + out), r = out < 0.6 ? 0.4 : RS;
    if (!standOK(s[0], s[1], r)) continue;
    if (railD(s[0], s[1]) < 3) continue;
    if (!reach(s[0], s[1])) continue;
    return mk(b, id, f, u, A, st, Object.assign({ out }, o));
  }
  return null;
}
D.skip = b => b.t === 6 || (b.m && !b.kit) || !b.p || b.p.length < 6; // 車棚、雨棚只有柱子和屋頂，沒有牆
/* 每一面牆都試試看，離馬路近的先試；avoid：已經有的門，不要擠在一起 */
function anyWall(b, ft, id, st, avoid, o) {
  const p = b.p, n = p.length / 2, c = [];
  for (let k = 0; k < n; k++) {
    const f = edgeF(p, k); if (f.L < 1.15) continue; if (ft.t === 'temple' && b.hall && b.hall.k === k) continue; if ((ft.t === 'arc' || ft.t === 'plain') && k === ft.k) continue;
    const us = [], hw = (st === 'glass' ? 0.85 : st === 'temple' ? 0.75 : 0.56); if (f.L < hw * 2 + 0.02) continue; if (f.L < 2.6) us.push(f.L / 2); else { const e = Math.min(1.3, f.L / 2 - 0.15), m = Math.min(9, Math.max(1, Math.round(f.L / 1.4))); for (let i = 0; i < m; i++) us.push(e + (f.L - 2 * e) * (m === 1 ? 0.5 : i / (m - 1))); if (f.L > 3) us.push(hw + 0.2, f.L - hw - 0.2); }
    for (const u of us) { const s = f.P(u, 1), w = f.P(u, 0); if (avoid.some(d => Math.hypot(d.x - w[0], d.z - w[1]) < 1.6)) continue; const ne = W.nearestEdge(s[0], s[1], 60); c.push([ne ? Math.max(0, ne.d) + (W.onRoad(s[0], s[1]) ? 6 : 0) - Math.min(3, f.L * 0.3) + (Math.min(u, f.L - u) < 1.1 ? 1.2 : 0) : 80, f, u]); } /* 太靠牆角的最後才試：門旁邊要放得下春聯、信箱 */
  }
  c.sort((q, d) => q[0] - d[0]);
  for (const strict of [true, false]) { let t = 0; for (const q of c) { if (t++ > 60) break; const m = tryAt(b, id, q[1], q[2], 0, st, Object.assign({ side: true }, o), strict); if (m) return m; } }
  return null;
}
/* 四面都被別棟圍住的房子：門開在附近走得到的牆上（防火巷旁的鐵門，門牌寫「後棟」），進去是這一棟 */
function backDoor(b) {
  const c = [], i0 = Math.floor(b.cx / TILE), j0 = Math.floor(b.cz / TILE);
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const q of W.bTile.get(W.key(i, j)) || []) {
    const bb = q.bb, dx = Math.max(bb[0] - b.cx, 0, b.cx - bb[2]), dz = Math.max(bb[1] - b.cz, 0, b.cz - bb[3]); if (q === b || q.kit || D.skip(q) || dx * dx + dz * dz > 110 * 110) continue;
    const p = q.p, n = p.length / 2; for (let k = 0; k < n; k++) { if (q.ft && (q.ft.t === 'arc' || q.ft.t === 'plain') && q.ft.k === k) continue; if (q.hall && q.hall.k === k) continue; const f = edgeF(p, k), fl = q.ft && q.ft.t === 'flat' && q.ft.k === k ? 25 : 0; if (f.L < 1.2) continue; const m = Math.max(1, Math.min(12, Math.floor(f.L / 1.5))); for (let a = 0; a < m; a++) { const u = (a + 0.5) * f.L / m; if (u < 0.55 || u > f.L - 0.55) continue; const s = f.P(u, 0.95), d = Math.hypot(s[0] - b.cx, s[1] - b.cz); if (d < 120) c.push([d + fl, f, u, q]); } }
  }
  c.sort((a, d) => a[0] - d[0]); let t = 0, hosts = new Map();
  for (const q of c) {
    const s = q[1].P(q[2], 0.95); if (!standOK(s[0], s[1])) continue; if (++t > 1500) break;
    let hm = hosts.get(q[3]); if (hm === undefined) hosts.set(q[3], hm = D.compute(q[3], true)); const w = q[1].P(q[2], 0);
    if (hm.some(d => Math.hypot(d.x - w[0], d.z - w[1]) < 1.7) || D.near(w[0], w[1], 1.7, b)) continue;
    const d = tryAt(b, 0, q[1], q[2], 0, 'alley', { back: true, host: q[3] }, true); if (d) return d;
  }
  return null;
}
D.near = () => false; // 已經有別的門在這裡（下面的快取會換掉）
/* 店面旁邊可以開門的地方：拉下鐵捲門的那一間、或玻璃櫥窗那一片（換成實牆）；寬的排前面。cl：鐵捲門 */
function panels(b, ft, f) {
  const out = [], glass = (u0, u1) => { const uc = (u0 + u1) / 2; out.push({ a: uc + 0.8, b: u1 }, { a: u0, b: uc - 0.8 }); };
  if (ft.t === 'arc' && ft.un) { const n = ft.un.length, uw = f.L / n; for (let j = n - 1; j >= 0; j--) if (ft.un[j] === 'closed') out.push({ a: j * uw, b: (j + 1) * uw, cl: true }); else glass(j * uw, (j + 1) * uw); }
  else if (b.h >= 20) { const w = Math.min(f.L, 7.5), u0 = (f.L - w) / 2; if (u0 > 1.15) out.push({ a: u0 + w, b: f.L, cl: true }, { a: 0, b: u0, cl: true }); glass(u0, u0 + w); }
  else glass(0, f.L);
  return out.map((q, i) => [q.b - q.a >= 1.45 ? 0 : q.b - q.a >= 1.12 ? 1 : 2, i, q]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
}
D.compute = function (b, noBack) {
  if (D.skip(b)) return []; if (b.kit) return D.kitDoors ? D.kitDoors(b, mk) : []; // 細緻地標：門的位置跟著模型（kitplace.js）
  const p = b.p, n = p.length / 2, ft = b.ft || { t: 'none', k: -1, A: 0, D: 0 }, out = [], key = W.bldKey(b), R = D.rng(key), r1 = R(), r2 = R(), use = ft.church ? (b.n >= 0 && /宮|廟|寺|殿/.test(W.name(b.n)) ? USES.temple : USES.church) : ft.t === 'temple' ? null : D.use(b);
  const add = d => { if (d) out.push(d); return d; };
  const style = (o) => { // 門的樣子
    if (b.t === 5 || b.t === 14) return 'steel'; if (b.t === 12) return 'site'; if (b.t === 8 || b.t === 9 || b.t === 10 || b.t === 11 || ft.church || (use && use[1] !== 'temple')) return 'glass'; if (ft.t === 'temple') return 'temple';
    return b.a < 45 && r1 < 0.35 ? 'wood' : ['red', 'inox', 'bronze', 'green', 'wood', 'alu'][Math.floor(r1 * 6) % 6];
  };
  let main = null;
  if (ft.t === 'arc' || ft.t === 'plain') { // 一樓是店面（或客廳、大廳）：門開在店的旁邊那段實牆上，裡面是上樓的樓梯
    const f = edgeF(p, ft.k), A = ft.A, c = panels(b, ft, f);
    const st = use && use[1] !== 'temple' ? 'glassf' : b.t === 12 ? 'site' : f.L < 7.5 && b.h < 14 ? style() : b.h > 20 ? 'glassf' : ['inox', 'alu', 'steelgrid'][Math.floor(r1 * 3) % 3];
    for (const strict of [true, false]) { for (const q of c) { if (main) break; const w = q.b - q.a, us = w < 2.6 ? [(q.a + q.b) / 2] : [q.b - 1.1, q.a + 1.1, (q.a + q.b) / 2]; for (const u0 of us) { const u = Math.min(f.L - 0.56, Math.max(0.56, u0)); if ((main = tryAt(b, 0, f, u, A, st, { up: true, seg: q }, strict))) break; } } }
  } else if (ft.t === 'flat') { // 一樓貼著鐵捲門：旁邊開一扇小門
    const f = edgeF(p, ft.k), us = f.L > 3 ? [f.L - 1.2, 1.2] : [f.L / 2]; us.push(f.L - 0.78, 0.78); for (let u = f.L - 1.6; u > 0.8; u -= 0.8) us.push(u);
    for (const u of us) if (u > 0.5 && u < f.L - 0.5 && (main = tryAt(b, 0, f, u, 0, style(), {}, true))) break;
  }
  if (!main) main = anyWall(b, ft, 0, style(), []) || (style() === 'glass' ? anyWall(b, ft, 0, 'alu', []) : null); // 牆太短放不下雙開玻璃門，改單扇
  if (!main && !noBack) main = backDoor(b);
  if (main) { if (use) { main.use = use[1]; main.nm = window.BRANDS ? window.BRANDS.sub(use[2]) : use[2]; } main.kind = ft.t === 'temple' ? 'temple' : use ? use[0] : KIND[b.t] || (main.up ? (r2 < (b.t === 4 ? 0.2 : 0.06) ? 'office' : 'home') : 'home'); if (b.t === 5 && b.a < 60) main.kind = 'shed'; if (main.up && (use || (main.kind !== 'home' && main.kind !== 'office'))) main.up = false; /* 醫院、派出所、工地、學校、工廠：門進去就是它自己，不是上樓的樓梯 */ add(main); }
  if (ft.t === 'arc' && ft.un) { // 拉下鐵捲門的店：鐵捲門上有一扇小門，撬開就能進去
    const f = edgeF(p, ft.k), nU = ft.un.length, uw = f.L / nU;
    ft.un.forEach((t, j) => { if (t !== 'closed' || uw < 1.6) return; for (const q of [0.27, 0.73, 0.5, 0.17, 0.83]) { const u = (j + q) * uw, w = f.P(u, -ft.A); if (u < 0.5 || u > f.L - 0.5 || (main && Math.hypot(main.x - w[0], main.z - w[1]) < 1.3)) continue; if (main && main.seg && main.seg.cl && Math.abs(u - main.u) < 1.45) continue; const d = tryAt(b, 1 + j, f, u, ft.A, 'pry', { kind: 'shop', pry: true, un: j, uw }, false); if (d) { add(d); return; } } add(anyWall(b, ft, 1 + j, 'steel', out, { kind: 'shop', un: j, uw })); });
  }
  return out;
};
/* ---------- 附近的門：走到附近才算、走遠就放掉 ---------- */
D.forget = f => { for (const b of byB.keys()) if (f(b)) byB.delete(b); D.dirty = true; };
const byB = new Map(); // 房子 → 它的門
D.get = function (b) { let a = byB.get(b); if (!a) { const k = W.key(Math.floor(b.cx / TILE), Math.floor(b.cz / TILE)); if (!W.tiles.has(k) || (b.kit && !b.kit.K.S)) return null; byB.set(b, a = D.compute(b)); for (const d of a) { d.gy = W.groundY(d.sx, d.sz, 0); d.y = W.groundY(d.x + d.nx * 0.3, d.z + d.nz * 0.3, 0); } D.dirty = true; } return a; };
D.near = (x, z, r, b) => { for (const [q, a] of byB) if (q !== b && Math.abs(q.cx - x) < 130 && Math.abs(q.cz - z) < 130) for (const d of a) if (Math.hypot(d.x - x, d.z - z) < r) return true; return false; };
W.onUntile.push(T => { for (const b of byB.keys()) if (Math.floor(b.cx / TILE) === T.tx && Math.floor(b.cz / TILE) === T.tz) byB.delete(b); D.dirty = true; });
D.act = []; let scanT = 0, todo = [];
const distB = (b, x, z) => { const bb = b.bb, dx = Math.max(bb[0] - x, 0, x - bb[2]), dz = Math.max(bb[1] - z, 0, z - bb[3]); return Math.hypot(dx, dz); };
const small = () => !!(G.touch && G.touch.on);
D.scan = function (x, z, R) { // 附近還沒算過的房子，近的先算
  const out = [], i0 = Math.floor((x - R) / TILE) - 1, i1 = Math.floor((x + R) / TILE) + 1, j0 = Math.floor((z - R) / TILE) - 1, j1 = Math.floor((z + R) / TILE) + 1, on = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = W.key(i, j); if (!W.tiles.has(k)) continue; for (const b of W.bTile.get(k) || []) { const d = distB(b, x, z); if (d > R) continue; const a = byB.get(b); if (a) { for (const q of a) on.push(q); } else if (!D.skip(b)) out.push([d, b]); } }
  out.sort((a, c) => a[0] - c[0]); return { todo: out.map(a => a[1]), on };
};
/* 站在門口（1.35 公尺內、在門的外側） */
D.at = function (x, z, y) { let best = null, bd = 1.45; for (const d of D.act) { const dx = x - d.x, dz = z - d.z, o = dx * d.nx + dz * d.nz, r = Math.hypot(dx, dz); if (o < 0.05 || r > bd || (y !== undefined && Math.abs(y - d.gy) > 1.2)) continue; bd = r; best = d; } return best; };
D.update = function (dt) {
  const p = G.player, inside = LT.inside && LT.inside(); if (!p || inside) return;
  const R = small() ? 46 : 68; scanT -= dt;
  if (scanT <= 0) { scanT = 0.3; const s = D.scan(p.x, p.z, R); todo = s.todo; D.act = s.on; }
  const t0 = performance.now(), lim = G.simming ? 30 : 1.4; let n = 0;
  while (todo.length && performance.now() - t0 < lim) { const b = todo.shift(), a = D.get(b); if (a) for (const d of a) D.act.push(d); n++; }
  drawDoors(dt, p);
};
/* 測試用：附近的門全部馬上算好 */
D.flush = function (x, z, R) { const s = D.scan(x, z, R || 60); for (const b of s.todo) D.get(b); D.act = D.scan(x, z, R || 60).on; todo = []; scanT = 0.3; drawT = 0; drawDoors(0, { x, z }); return D.act; };

/* ---------- 門的樣子 ---------- */
const MB = LT.MB; if (!MB) return;
const W0 = 0.92, H0 = 2.08;
/* 門框；w、h 是門洞 */
const frameB = (m, w, h, c, g, t, dp) => { t = t || 0.07; dp = dp || 0.1; m.col(c, g); m.box(-w / 2 - t / 2, 0, dp / 2, t, h + t, dp, 0.012); m.box(w / 2 + t / 2, 0, dp / 2, t, h + t, dp, 0.012); m.box(0, h, dp / 2, w, t, dp, 0.012); m.col(0x8f8b82, 0.2); m.box(0, -0.02, 0.13, w + 2 * t + 0.06, 0.05, 0.3, 0.012); };
const hinge = (m, x, h) => { m.col(0x8a8d90, 0.7); for (const y of [0.22, h / 2, h - 0.26]) m.cyl(x, y, 0.065, 0.012, 0.012, 0.1, 8); };
const lever = (m, x, y, c, s) => { m.col(c, 0.75); m.box(x, y - 0.09, 0.07, 0.05, 0.2, 0.012, 0.005); m.at(x, y, 0.075, 0, q => q.cyl(0, 0, 0, 0.011, 0.011, 0.045, 8), Math.PI / 2); m.pipe([[x, y, 0.12], [x - s * 0.1, y, 0.12], [x - s * 0.125, y - 0.006, 0.112]], 0.0105, 7); m.col(0x1b1b1c, 0.1); m.at(x, y - 0.06, 0.077, 0, q => q.cyl(0, 0, 0, 0.008, 0.008, 0.003, 8), Math.PI / 2); };
const peep = (m, x, y) => { m.col(0xc9a44a, 0.8); m.at(x, y, 0.066, 0, q => q.cyl(0, 0, 0, 0.016, 0.016, 0.012, 10), Math.PI / 2); m.col(0x0c0d10, 0.6); m.at(x, y, 0.079, 0, q => q.cyl(0, 0, 0, 0.009, 0.009, 0.002, 10), Math.PI / 2); };
const panelR = (m, x, y, w, h, z, c, g) => { m.col(G.models.shade(c, 0.62), g); m.box(x, y, z, w, h, 0.006); m.col(c, g); m.box(x, y + 0.018, z + 0.006, w - 0.036, h - 0.036, 0.016, 0.009); };
const glassP = (m, x, y, w, h, z, c) => { m.col(c || 0x2c3840, 0.9); m.box(x, y, z, w, h, 0.012); m.col(0xffffff, 0.92); m.at(x - w * 0.16, y + h / 2, z + 0.0075, 0, q => q.box(0, -h * 0.36, 0, w * 0.05, h * 0.72, 0.0015), 0, -0.16); };
const ring = (m, x, y, z, r, c) => { m.col(c, 0.75); const p = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU; p.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]); } m.pipe(p, r * 0.13, 6); };
const STYLE = {
  red(m) { frameB(m, W0, H0, 0x6d1c18, 0.35); m.col(0x9c2b22, 0.35); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.045); for (const x of [-0.215, 0.215]) { panelR(m, x, 0.1, 0.36, 0.5, 0.058, 0x9c2b22, 0.35); panelR(m, x, 0.68, 0.36, 0.62, 0.058, 0x9c2b22, 0.35); panelR(m, x, 1.38, 0.36, 0.6, 0.058, 0x9c2b22, 0.35); } for (const x of [-0.215, 0.215]) for (let i = 0; i < 6; i++) { m.col(0x7d2019, 0.35); m.at(x, 1.46 + i * 0.076, 0.085, 0, q => q.box(0, 0, 0, 0.28, 0.012, 0.05), 0.6); } hinge(m, -0.45, H0); lever(m, 0.37, 1.0, 0xc9a44a, 1); peep(m, 0, 1.5); },
  inox(m) { frameB(m, W0, H0, 0xb4b9bd, 0.78); m.col(0xc6cace, 0.8); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.045); for (const [x, w] of [[-0.215, 0.37], [0.215, 0.37]]) { panelR(m, x, 0.09, w, 0.42, 0.058, 0xbcc1c6, 0.78); panelR(m, x, 1.5, w, 0.5, 0.058, 0xbcc1c6, 0.78); m.col(0x9aa0a5, 0.8); m.box(x, 0.57, 0.06, w, 0.87, 0.006); m.col(0xd3d7da, 0.84); for (let i = 0; i < 5; i++) m.at(x, 0.66 + i * 0.172, 0.066, 0, q => q.box(0, -0.06, 0, 0.12, 0.12, 0.012, 0.005), 0, Math.PI / 4); } hinge(m, -0.45, H0); lever(m, 0.385, 1.02, 0xd9dcde, 1); peep(m, 0, 1.47); m.col(0xb01a1f, 0.2); m.at(0, 1.74, 0.0895, 0, q => q.box(0, -0.1, 0, 0.2, 0.2, 0.002), 0, Math.PI / 4); m.col(0xe2b43c, 0.5); m.box(0, 1.69, 0.091, 0.07, 0.09, 0.002); },
  bronze(m) { frameB(m, W0, H0, 0x4a3320, 0.55, 0.09, 0.13); m.col(0x5f4228, 0.5); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.05); panelR(m, -0.1, 0.12, 0.52, 0.56, 0.06, 0x6c4c2f, 0.5); panelR(m, -0.1, 0.76, 0.52, 0.5, 0.06, 0x6c4c2f, 0.5); panelR(m, -0.1, 1.34, 0.52, 0.62, 0.06, 0x6c4c2f, 0.5); m.col(0x8b6a3c, 0.72); for (const y of [0.4, 1.01, 1.65]) { ring(m, -0.1, y, 0.088, 0.1, 0x9a7740); m.at(-0.1, y, 0.085, 0, q => q.box(0, -0.035, 0, 0.07, 0.07, 0.012, 0.004), 0, Math.PI / 4); } m.col(0xc8a24c, 0.8); m.box(0.345, 0.72, 0.066, 0.075, 0.66, 0.012, 0.005); m.pipe([[0.345, 0.82, 0.08], [0.345, 0.84, 0.13], [0.345, 1.24, 0.13], [0.345, 1.26, 0.08]], 0.014, 8); m.col(0x15161a, 0.85); m.box(0.345, 1.4, 0.066, 0.07, 0.16, 0.014, 0.005); m.col(0x49b7ff, 0, 0.5); m.box(0.345, 1.5, 0.074, 0.03, 0.012, 0.002); peep(m, -0.1, 1.31); },
  green(m) { frameB(m, W0, H0, 0x2f4a3a, 0.25); m.col(0x1c211e, 0.1); m.box(0, 0.02, 0.02, W0, H0 - 0.02, 0.012); m.col(0x43705a, 0.3); m.box(0, 0.015, 0.045, W0 - 0.01, 0.82, 0.04); m.box(-0.415, 0.83, 0.045, 0.08, 1.23, 0.04, 0.008); m.box(0.415, 0.83, 0.045, 0.08, 1.23, 0.04, 0.008); m.box(0, 1.98, 0.045, 0.75, 0.085, 0.04, 0.008); m.box(0, 1.36, 0.045, 0.75, 0.05, 0.04, 0.008); for (let i = 0; i < 8; i++) { m.col(0x5a8a70, 0.35); m.cyl(-0.33 + i * 0.094, 0.83, 0.05, 0.008, 0.008, 1.15, 6); } for (const y of [1.09, 1.67]) for (let i = 0; i < 4; i++) ring(m, -0.28 + i * 0.188, y, 0.058, 0.055, 0x5a8a70); panelR(m, 0, 0.12, 0.7, 0.58, 0.065, 0x43705a, 0.3); hinge(m, -0.45, H0); lever(m, 0.41, 1.0, 0x9a9da0, 1); },
  wood(m) { frameB(m, W0, H0, 0x5a3a22, 0.2, 0.09, 0.12); for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) { m.col([0x7a5030, 0x835839, 0x70492b][i], 0.2); m.box(s * (0.08 + i * 0.152), 0.02, 0.04, 0.147, H0 - 0.03, 0.035, 0.006); } m.col(0x5f3d24, 0.2); for (const y of [0.3, 1.02, 1.72]) m.box(s * 0.232, y, 0.065, 0.44, 0.075, 0.022, 0.006); m.col(0x3c3733, 0.55); m.at(s * 0.075, 1.06, 0.08, 0, q => q.cyl(0, 0, 0, 0.034, 0.034, 0.01, 12), Math.PI / 2); ring(m, s * 0.075, 1.02, 0.098, 0.045, 0x3c3733); } m.col(0x2c2a28, 0.6); m.box(0, 1.16, 0.085, 0.2, 0.028, 0.02, 0.004); m.col(0xb98d3a, 0.75); m.box(0, 1.1, 0.098, 0.045, 0.05, 0.022, 0.006); },
  alu(m) { frameB(m, W0, H0, 0xe9ebea, 0.45); m.col(0xe4e7e6, 0.45); for (const x of [-0.415, 0.415]) m.box(x, 0.015, 0.045, 0.08, H0 - 0.02, 0.045, 0.008); for (const [y, h] of [[0.015, 0.1], [0.9, 0.09], [1.965, 0.1]]) m.box(0, y, 0.045, 0.75, h, 0.045, 0.008); m.col(0xbfd0d4, 0.6); m.box(0, 0.11, 0.04, 0.755, 0.8, 0.014); m.box(0, 0.985, 0.04, 0.755, 0.985, 0.014); m.col(0xd6e3e6, 0.7); for (let i = 0; i < 9; i++) m.box(-0.33 + i * 0.083, 0.12, 0.05, 0.02, 0.77, 0.006); hinge(m, -0.45, H0); lever(m, 0.41, 1.0, 0xc2c6c8, 1); },
  steel(m) { frameB(m, W0, H0, 0x5d646a, 0.4); m.col(0x7d868d, 0.4); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.05, 0.006); m.col(0x4d545a, 0.4); m.box(0.16, 1.4, 0.06, 0.3, 0.42, 0.012, 0.004); glassP(m, 0.16, 1.43, 0.24, 0.36, 0.062, 0x3a474e); m.col(0x9aa2a6, 0.6); for (let i = 1; i < 5; i++) m.box(0.16, 1.43 + i * 0.072, 0.071, 0.24, 0.003, 0.002); for (let i = 0; i < 9; i++) { m.col(i & 1 ? 0x1a1a1a : 0xe6b91e, 0.2); m.box(-0.4 + i * 0.1, 0.02, 0.062, 0.1, 0.12, 0.003); } hinge(m, -0.45, H0); lever(m, 0.385, 1.0, 0xb9bdc0, 1); m.col(0x2a2e31, 0.4); m.box(-0.1, 1.96, 0.08, 0.36, 0.07, 0.05, 0.01); m.pipe([[0.08, 1.99, 0.09], [0.3, 1.99, 0.16], [0.36, 2.09, 0.1]], 0.009, 6); },
  site(m) { frameB(m, W0, H0, 0x9a7a4e, 0.1); m.col(0xc09a64, 0.1); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.03); m.col(0xa8834f, 0.1); for (const y of [0.15, 1.02, 1.88]) m.box(0, y, 0.06, 0.86, 0.09, 0.028, 0.004); m.at(0, 0.64, 0.06, 0, q => q.box(0, -0.6, 0, 0.08, 1.2, 0.024, 0.004), 0, 0.82); m.col(0xf0c21a, 0.15); m.box(0, 1.35, 0.082, 0.52, 0.34, 0.01, 0.003); m.col(0xc41d22, 0.15); m.box(0, 1.58, 0.089, 0.46, 0.07, 0.003); m.col(0x1a1a1a, 0.15); for (let i = 0; i < 3; i++) m.box(0, 1.4 + i * 0.05, 0.089, 0.4 - i * 0.06, 0.02, 0.002); m.col(0x8d9094, 0.75); for (let i = 0; i < 5; i++) ring(m, 0.36 + i * 0.022, 1.0 - Math.abs(i - 2) * -0.012, 0.085, 0.02, 0x8d9094); m.col(0xc9a038, 0.8); m.box(0.41, 0.91, 0.085, 0.05, 0.055, 0.025, 0.006); },
  glass(m) { const w = 1.5; frameB(m, w, 2.15, 0xaab0b5, 0.75, 0.06); for (const s of [-1, 1]) { glassP(m, s * 0.375, 0.1, 0.7, 1.98, 0.035, 0x33454e); m.col(0xb6bcc0, 0.78); m.box(s * 0.375, 0.02, 0.045, 0.745, 0.09, 0.04, 0.006); m.box(s * 0.375, 2.07, 0.045, 0.745, 0.07, 0.04, 0.006); m.box(s * 0.725, 0.1, 0.045, 0.045, 1.98, 0.04, 0.006); m.box(s * 0.024, 0.1, 0.045, 0.045, 1.98, 0.04, 0.006); m.pipe([[s * 0.1, 0.8, 0.05], [s * 0.1, 0.82, 0.12], [s * 0.1, 1.42, 0.12], [s * 0.1, 1.44, 0.05]], 0.014, 8); m.col(0xf2f4f4, 0.3); m.box(s * 0.375, 1.28, 0.052, 0.5, 0.022, 0.002); m.col(0x2a6fb0, 0.3); m.box(s * 0.375, 1.5, 0.052, 0.2, 0.13, 0.002, 0); m.col(0xffffff, 0.3); m.box(s * 0.375, 1.54, 0.0535, 0.14, 0.018, 0.001); m.box(s * 0.375, 1.575, 0.0535, 0.1, 0.018, 0.001); } },
  glassf(m) { const w = 1.02; frameB(m, w, 2.15, 0xc2c7ca, 0.8, 0.07, 0.12); glassP(m, 0, 0.12, 0.92, 1.94, 0.04, 0x2a3a42); m.col(0xc8cdd0, 0.8); m.box(0, 0.02, 0.05, 1.0, 0.1, 0.045, 0.008); m.box(0, 2.06, 0.05, 1.0, 0.08, 0.045, 0.008); m.box(-0.48, 0.1, 0.05, 0.05, 1.98, 0.045, 0.008); m.box(0.48, 0.1, 0.05, 0.05, 1.98, 0.045, 0.008); m.pipe([[0.38, 0.72, 0.055], [0.38, 0.75, 0.13], [0.38, 1.45, 0.13], [0.38, 1.48, 0.055]], 0.016, 8); },
  steelgrid(m) { frameB(m, W0, H0, 0xa9afb3, 0.78); m.col(0x23282b, 0.2); m.box(0, 0.015, 0.02, W0 - 0.01, H0 - 0.02, 0.02); m.col(0xc3c8cb, 0.8); for (const x of [-0.42, 0.42]) m.box(x, 0.015, 0.055, 0.07, H0 - 0.02, 0.04, 0.008); for (const y of [0.015, 0.95, 1.98]) m.box(0, y, 0.055, 0.78, 0.08, 0.04, 0.008); for (let i = 0; i < 8; i++) m.cyl(-0.336 + i * 0.096, 0.09, 0.055, 0.0085, 0.0085, 1.9, 7); for (const y of [0.52, 1.5]) { m.at(0, y, 0.066, 0, q => q.box(0, -0.15, 0, 0.3, 0.3, 0.012, 0.004), 0, Math.PI / 4); ring(m, 0, y, 0.08, 0.1, 0xd8b85a); } lever(m, 0.42, 1.0, 0xd9dcde, 1); m.col(0xb7bcc0, 0.75); },
  temple(m) { const w = 1.3; frameB(m, w, 2.25, 0x7a1d12, 0.35, 0.1, 0.14); for (const s of [-1, 1]) { m.col(0xa52a1a, 0.4); m.box(s * 0.326, 0.02, 0.045, 0.64, 2.22, 0.05, 0.006); m.col(0xd9ae3c, 0.75); for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) m.soft(s * (0.1 + c * 0.15), 0.32 + r * 0.41, 0.078, 0.05, 0.05, 0.045, 1, 8); m.at(s * 0.1, 1.12, 0.072, 0, q => q.cyl(0, 0, 0, 0.06, 0.045, 0.03, 14), Math.PI / 2); ring(m, s * 0.1, 1.05, 0.11, 0.062, 0xd9ae3c); } m.col(0x8f8b82, 0.2); m.box(0, 0, 0.16, w + 0.1, 0.14, 0.09, 0.012); },
  alley(m) { frameB(m, W0, H0, 0x57504a, 0.3); m.col(0x6f6a62, 0.3); m.box(0, 0.015, 0.035, W0 - 0.01, H0 - 0.02, 0.04); m.col(0x22201e, 0.1); m.box(0, 1.35, 0.057, 0.56, 0.5, 0.004); m.col(0x8a857c, 0.4); for (let i = 0; i < 6; i++) m.cyl(-0.24 + i * 0.096, 1.35, 0.068, 0.009, 0.009, 0.5, 6); panelR(m, 0, 0.2, 0.7, 0.9, 0.057, 0x6f6a62, 0.3); hinge(m, -0.45, H0); lever(m, 0.385, 1.0, 0x9a948a, 1); },
  pry(m) { // 鐵捲門上的小門：門板就是鐵捲門自己（同一片橫紋），只多一圈縫、角鐵框、鉸鏈、插銷和鎖
    const w = 0.8, h = 1.86; m.col(0x0d0e10, 0.05); for (const s of [-1, 1]) m.box(s * (w / 2), 0.03, 0.004, 0.016, h, 0.008); m.box(0, h + 0.022, 0.004, w + 0.016, 0.016, 0.008); m.box(0, 0.022, 0.004, w + 0.016, 0.016, 0.008);
    m.col(0x7d848a, 0.6); for (const s of [-1, 1]) { m.box(s * (w / 2 - 0.028), 0.045, 0.007, 0.034, h - 0.02, 0.014, 0.003); m.box(s * (w / 2 + 0.028), 0, 0.009, 0.036, h + 0.07, 0.018, 0.003); } for (const y of [0.045, h - 0.005]) m.box(0, y, 0.007, w - 0.09, 0.034, 0.014, 0.003); m.box(0, h + 0.035, 0.009, w + 0.092, 0.036, 0.018, 0.003);
    m.col(0x9aa1a7, 0.6); for (const s of [-1, 1]) for (const y of [0.1, 0.95, 1.8]) m.at(s * (w / 2 - 0.028), y, 0.016, 0, q => q.cyl(0, 0, 0, 0.007, 0.007, 0.004, 8), Math.PI / 2); m.col(0x6c7278, 0.65); for (const y of [0.3, 0.95, 1.6]) { m.cyl(-w / 2, y, 0.02, 0.013, 0.013, 0.13, 9); m.box(-w / 2 + 0.035, y + 0.02, 0.016, 0.06, 0.09, 0.005); m.box(-w / 2 - 0.035, y + 0.02, 0.02, 0.06, 0.09, 0.005); }
    m.col(0x565c62, 0.6); m.box(0.3, 0.93, 0.018, 0.2, 0.075, 0.008, 0.002); m.at(0.4, 0.968, 0.032, 0, q => q.cyl(0, -0.13, 0, 0.0095, 0.0095, 0.26, 10), 0, Math.PI / 2); for (const x of [0.24, 0.34, 0.45]) m.box(x, 0.945, 0.028, 0.022, 0.046, 0.026, 0.004); m.pipe([[0.29, 0.968, 0.038], [0.29, 0.93, 0.05], [0.29, 0.9, 0.05]], 0.0075, 6);
    m.col(0xb8bcc0, 0.8); m.pipe([[0.322, 0.9, 0.05], [0.322, 0.944, 0.05], [0.34, 0.962, 0.05], [0.358, 0.944, 0.05], [0.358, 0.9, 0.05]], 0.0062, 7); m.col(0xc9a038, 0.8); m.box(0.34, 0.845, 0.05, 0.062, 0.062, 0.028, 0.008); m.col(0x2a2214, 0.2); m.at(0.34, 0.868, 0.0645, 0, q => q.cyl(0, 0, 0, 0.008, 0.008, 0.002, 8), Math.PI / 2);
    m.col(0x6c7278, 0.6); m.pipe([[0.16, 1.05, 0.014], [0.16, 1.06, 0.05], [0.16, 1.22, 0.05], [0.16, 1.23, 0.014]], 0.009, 7); m.col(0xf4f0e0, 0.1); m.at(-0.1, 1.42, 0.0125, 0, q => q.box(0, -0.12, 0, 0.3, 0.21, 0.002), 0, 0.04); m.col(0xc41d22, 0.1); m.at(-0.1, 1.42, 0.014, 0, q => { q.box(0, 0.03, 0, 0.22, 0.04, 0.001); q.box(0, -0.035, 0, 0.18, 0.02, 0.001); q.box(0, -0.075, 0, 0.14, 0.02, 0.001); }, 0, 0.04); m.col(0xd8cfa0, 0.3); for (const [x, y] of [[-0.235, 1.505], [0.035, 1.515]]) m.at(x, y, 0.0145, 0, q => q.box(0, -0.012, 0, 0.05, 0.022, 0.001), 0, 0.7);
  },
};
/* 遠一點只畫大塊的（框＋門板） */
const LOW = { red: [0x6d1c18, 0x9c2b22], inox: [0xb4b9bd, 0xc6cace], bronze: [0x4a3320, 0x64462b], green: [0x2f4a3a, 0x3a6350], wood: [0x5a3a22, 0x7a5030], alu: [0xe9ebea, 0xc4d2d5], steel: [0x5d646a, 0x7d868d], site: [0x9a7a4e, 0xc09a64], glass: [0xaab0b5, 0x33454e, 1.5, 2.15], glassf: [0xc2c7ca, 0x2a3a42, 1.02, 2.15], steelgrid: [0xa9afb3, 0x7d8488], temple: [0x7a1d12, 0xa52a1a, 1.3, 2.25], alley: [0x57504a, 0x6f6a62], pry: [0x7d848a, null, 0.8, 1.86] };
/* 門邊的東西：門燈、雨遮、信箱＋電鈴、盆栽、拖鞋 */
const KIT = {
  lamp(m) { m.col(0x3a3630, 0.4); m.box(0.24, 2.36, 0.02, 0.1, 0.14, 0.03, 0.008); m.pipe([[0.24, 2.43, 0.03], [0.24, 2.47, 0.1], [0.24, 2.46, 0.17]], 0.011, 7); m.lathe(0.24, 2.3, 0.17, [[0.085, 0.02], [0.07, 0.1], [0.03, 0.155], [0.012, 0.17]], 12); m.col(0xffe2ac, 0.3, 1.5); m.soft(0.24, 2.29, 0.17, 0.095, 0.095, 0.095, 1, 10); },
  awn(m) { m.col(0x8fa4a0, 0.35); m.at(0, 2.62, 0.02, 0, q => { for (let i = 0; i < 12; i++) q.box(-0.66 + i * 0.12, i & 1 ? 0.012 : 0, 0.4, 0.122, 0.016, 0.82, 0); }, 0.2); m.col(0x55595c, 0.5); for (const x of [-0.6, 0.6]) m.pipe([[x, 2.28, 0.02], [x, 2.49, 0.62], [x, 2.6, 0.02]], 0.012, 6); m.box(0, 2.455, 0.79, 1.42, 0.03, 0.02, 0.004); },
  mail(m) { m.col(0xa8231f, 0.35); m.box(0, 1.12, 0.07, 0.28, 0.36, 0.13, 0.014); m.col(0x6e1512, 0.35); m.box(0, 1.4, 0.137, 0.2, 0.022, 0.004); m.col(0xf2f0e6, 0.1); m.at(0.02, 1.415, 0.135, 0.1, q => q.box(0, 0, 0, 0.16, 0.08, 0.004), -0.4); m.col(0xd9b04a, 0.6); m.box(0, 1.2, 0.137, 0.1, 0.06, 0.003); },
  bell(m) { m.col(0xe9e6dc, 0.3); m.box(0, 1.2, 0.02, 0.07, 0.11, 0.03, 0.01); m.col(0xd04030, 0.3, 0.3); m.at(0, 1.24, 0.037, 0, q => q.cyl(0, 0, 0, 0.012, 0.012, 0.006, 10), Math.PI / 2); },
  boxes(m) { for (let r = 0; r < 4; r++) { m.col([0xb7bcc0, 0xaeb4b9, 0xbcc0c2, 0xb2b8bc][r], 0.75); m.box(0, 0.92 + r * 0.235, 0.06, 0.3, 0.22, 0.12, 0.008); m.col(0x22262a, 0.2); m.box(0, 1.085 + r * 0.235, 0.122, 0.2, 0.018, 0.003); m.col(0xe9e6da, 0.1); m.box(0, 1.0 + r * 0.235, 0.122, 0.1, 0.04, 0.002); m.col(0x8a8f94, 0.7); m.at(0.115, 1.02 + r * 0.235, 0.121, 0, q => q.cyl(0, 0, 0, 0.009, 0.009, 0.005, 8), Math.PI / 2); } m.col(0xf2f0e6, 0.1); m.at(-0.03, 1.33, 0.13, 0.15, q => q.box(0, 0, 0, 0.17, 0.07, 0.003), -0.5); },
  keypad(m) { m.col(0x2b2f33, 0.6); m.box(0, 1.1, 0.03, 0.17, 0.4, 0.06, 0.012); m.col(0x6ab0ff, 0.5, 0.35); m.box(0, 1.37, 0.061, 0.11, 0.08, 0.004); m.col(0xc9ccd0, 0.7); for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) m.box(-0.04 + c * 0.04, 1.16 + r * 0.045, 0.062, 0.026, 0.028, 0.008, 0.003); },
  pipe(m) { m.col(0x9aa0a2, 0.25); m.pipe([[0, 0, 0.07], [0, 2.9, 0.07]], 0.045, 10); for (const y of [0.5, 1.6, 2.6]) { m.col(0x6a6e70, 0.5); m.cyl(0, y, 0.07, 0.052, 0.052, 0.035, 10); m.box(0, y + 0.004, 0.03, 0.14, 0.026, 0.06, 0.004); } },
  pots(m) { const pot = (x, z, s, c, l) => { m.col(c, 0.25); m.lathe(x, 0, z, [[0.07 * s, 0], [0.1 * s, 0.14 * s], [0.112 * s, 0.15 * s], [0.112 * s, 0.175 * s], [0.095 * s, 0.175 * s]], 12); m.col(0x3a2c20, 0.05); m.cyl(x, 0.15 * s, z, 0.095 * s, 0.095 * s, 0.015 * s, 10); for (let i = 0; i < 14; i++) { const a = i * 2.4, t = 0.35 + (i % 5) * 0.2, L = (0.18 + (i % 3) * 0.07) * s; m.col(l[i % l.length], 0.25); m.push(x, 0.16 * s, z, a, t * 0.7, 0); m.soft(0, L * 0.4, 0, 0.045 * s, L, 0.012 * s, 0.9, 6); m.pop(); } }; pot(0, 0.22, 1.35, 0xa85a38, [0x3f7a35, 0x558f42, 0x2f6a2c]); pot(-0.28, 0.18, 0.95, 0x3f5f8a, [0x6a9a4a, 0x8ab05a]); },
  shoes(m) { for (const [x, z, c, a] of [[-0.3, 0.42, 0x2a4f8a, 0.1], [-0.19, 0.44, 0x2a4f8a, -0.05], [0.14, 0.4, 0xc24f6a, 0.3], [0.26, 0.45, 0xc24f6a, 0.15]]) m.at(x, 0, z, a, q => { q.col(c, 0.2); q.soft(0, 0, 0, 0.09, 0.03, 0.25, 0.6, 10); q.col(0xe8e4da, 0.15); q.soft(0, 0.018, 0.035, 0.092, 0.055, 0.1, 0.8, 8); }); },
};
let meshN = null, meshF = null, meshK = null, plateM = null, poolM = null, pGeo = null, drawT = 0, sig = '';
const CAP = 72;
const inst = (geo, mat, cap) => { const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; im.matrixAutoUpdate = false; G.scene.add(im); return im; };
function buildMeshes() {
  // 自己的材質：G.mat.pbr 也給車輪用（有逐個上色），three r149 分不出「有上色／沒上色」的實例網格，混用會整扇門變黑
  const mp = G.mat.pbr.clone(), mv = G.mat.vc.clone(); mp.onBeforeCompile = G.mat.pbr.onBeforeCompile; mp.customProgramCacheKey = G.mat.pbr.customProgramCacheKey; mv.onBeforeCompile = G.mat.vc.onBeforeCompile; mv.customProgramCacheKey = G.mat.vc.customProgramCacheKey;
  meshN = {}; meshF = {}; meshK = {};
  for (const k in STYLE) { const m = new MB(); STYLE[k](m); meshN[k] = inst(m.geo(true), mp, CAP); const q = new MB(), l = LOW[k], w = l[2] || W0, h = l[3] || H0; const ft = k === 'pry' ? 0.04 : 0.07, fd = k === 'pry' ? 0.02 : 0.1; q.col(l[0]); q.box(-w / 2 - ft / 2, 0, fd / 2, ft, h + ft, fd); q.box(w / 2 + ft / 2, 0, fd / 2, ft, h + ft, fd); q.box(0, h, fd / 2, w, ft, fd); if (l[1] !== null) { q.col(l[1]); q.box(0, 0, 0.03, w, h, 0.05, 0, { f: { b: 0, t: 0 } }); } meshF[k] = inst(q.geo(true), mv, 220); }
  for (const k in KIT) { const m = new MB(); KIT[k](m); meshK[k] = inst(m.geo(true), mp, CAP * 2); }
  // 門燈在地上、牆上的光
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,214,150,.9)'); g.addColorStop(0.5, 'rgba(255,200,130,.32)'); g.addColorStop(1, 'rgba(255,190,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const pg = new THREE.PlaneGeometry(3.4, 3.0); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.03, 1.1); const pt = new THREE.CanvasTexture(c); pt.encoding = THREE.sRGBEncoding;
  poolM = inst(pg, new THREE.MeshBasicMaterial({ map: pt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), CAP * 2); poolM.receiveShadow = false; poolM.renderOrder = 1;
  plateInit(); bareInit(); rustInit();
}
/* 門牌、春聯：同一張貼圖，用到哪一個門牌才寫上去 */
let pc, px, ptex, cells = [], cellOf = new Map(), pDirty = false;
const PAIR = [['天增歲月人增壽', '春滿乾坤福滿門'], ['花開富貴年年好', '竹報平安歲歲春'], ['五湖四海皆春色', '萬水千山盡得輝'], ['迎新春事事如意', '接鴻福步步高升']];
function plateInit() {
  pc = document.createElement('canvas'); pc.width = 1024; pc.height = 512; px = pc.getContext('2d'); px.textAlign = 'center'; px.textBaseline = 'middle'; px.fillStyle = '#b5121b'; px.fillRect(768, 0, 256, 512);
  PAIR.forEach((q, i) => q.forEach((s, k) => [...s].forEach((ch, j) => { px.fillStyle = '#191010'; px.font = '700 25px "DFKai-SB","BiauKai","KaiTi","Noto Serif TC",serif'; px.fillText(ch, 768 + (i * 2 + k) * 32 + 16, 20 + j * 35); })));
  px.save(); px.translate(832, 384); px.strokeStyle = '#e0b13a'; px.lineWidth = 4; px.strokeRect(-56, -56, 112, 112); px.fillStyle = '#e8bd4a'; px.font = '700 76px "DFKai-SB","BiauKai","KaiTi",serif'; px.fillText('福', 0, 4); px.restore();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) cells.push({ x: c * 128, y: r * 64, k: null, t: 0 });
  ptex = new THREE.CanvasTexture(pc); ptex.encoding = THREE.sRGBEncoding; ptex.anisotropy = 4;
  pGeo = new THREE.BufferGeometry(); plateM = new THREE.Mesh(pGeo, new THREE.MeshLambertMaterial({ map: ptex, emissive: 0xffffff, emissiveMap: ptex, emissiveIntensity: 0.1 })); plateM.frustumCulled = false; plateM.matrixAutoUpdate = false; G.scene.add(plateM);
}
let cellT = 0;
function plateCell(text, n2) {
  const key = text + '|' + n2; let c = cellOf.get(key); if (c) { c.t = ++cellT; return c; }
  c = cells[0]; for (const q of cells) if (q.t < c.t) c = q; if (c.k) cellOf.delete(c.k); c.k = key; c.t = ++cellT; cellOf.set(key, c);
  px.fillStyle = '#e9ecea'; px.fillRect(c.x, c.y, 128, 64); px.fillStyle = '#14603f'; px.fillRect(c.x + 3, c.y + 3, 122, 58); px.fillStyle = '#fff'; let f = 19; px.font = '700 ' + f + 'px "Microsoft JhengHei","Noto Sans TC",sans-serif'; while (px.measureText(text).width > 114 && f > 9) { f--; px.font = '700 ' + f + 'px "Microsoft JhengHei","Noto Sans TC",sans-serif'; } px.fillText(text, c.x + 64, c.y + 16); let f2 = 30; do px.font = '900 ' + f2 + 'px Arial,"Microsoft JhengHei",sans-serif'; while (px.measureText(n2).width > 112 && f2-- > 10); px.fillText(n2, c.x + 64, c.y + 43); pDirty = true; return c;
}
/* 門牌號碼：照馬路的名字和沿路的距離編，同一邊單號、另一邊雙號 */
D.addr = function (d) {
  if (d.addr) return d.addr; const ne = W.nearestEdge(d.x, d.z, 60); let road = '', num = 1 + (hstr(W.bldKey(d.b)) % 199);
  if (ne) { const r = W.roads[ne.e.ri]; road = r.n >= 0 ? W.name(r.n) : ''; const s = ne.s + r.len[ne.e.i0], ep = W.edgePt(ne.e, ne.s, 0), sd = ((d.x - ep.x) * -ep.dz + (d.z - ep.z) * ep.dx) >= 0 ? 0 : 1; num = Math.floor(s / 4.6) * 2 + 1 + sd; }
  if (!road) road = W.areaName(d.x, d.z) || '中壢'; if (road.length > 9) road = road.slice(0, 9);
  return (d.addr = { road, num: num + (d.back ? '-1' : '') + ' 號' + (d.up ? (d.b.h > 20 ? ' 大樓' : '') : d.back ? ' 後棟' : '') });
};
const MT = new THREE.Matrix4();
function setM(im, i, d, oz, du) { const o = oz || 0, u = du || 0; MT.makeRotationY(d.ry); MT.setPosition(d.x + d.nx * o + d.f.tx * u, d.y, d.z + d.nz * o + d.f.tz * u); im.setMatrixAt(i, MT); }
const host = d => d.host || d.b, hostK = d => { if (d.hk !== undefined) return d.hk; const p = host(d).p, n = p.length / 2; let u = 0; d.hk = -1; for (let k = 0; k < n; k++) { const f = edgeF(p, k), c = f.U(d.x + d.nx * d.A, d.z + d.nz * d.A); if (d.hk < 0 && Math.abs(c[1]) < 0.05 && c[0] > 0 && c[0] < f.L && f.nx * d.nx + f.nz * d.nz > 0.99) { d.hk = k; d.hu = u; } u += f.L; } return d.hk; };
/* 門後面是哪一種牆：win 一般外牆（有窗）、pier 鐵捲門或店面（要立一段實牆）、bare 本來就沒有窗 */
const wallKind = d => { if (d.wk) return d.wk; const b = host(d), k = hostK(d), ft = b.ft || {}; return (d.wk = d.pry ? 'bare' : d.up ? 'pier' : ft.t === 'flat' && ft.k === k ? 'pier' : ft.t === 'temple' || b.t === 5 || k < 0 ? 'bare' : 'win'); };
/* 門距離牆多遠：實牆柱子比鐵捲門凸出來一點，門裝在柱子的正面 */
const offOf = d => d.pry ? (d.A > 0 ? 0.004 : 0.034) : wallKind(d) === 'pier' ? 0.078 : 0.035;
/* 門兩邊各有多寬的牆可以用：到牆角、到隔壁那扇門 */
function layout(d) {
  if (d.lay) return d.lay; const wd = (LOW[d.st][2] || W0) / 2 + 0.07, sg = d.seg && !d.seg.cl ? d.seg : d.seg || { a: 0, b: d.f.L }; let L = d.u - sg.a, R = sg.b - d.u;
  for (const q of D.act) { if (q === d || q.nx * d.nx + q.nz * d.nz < 0.99) continue; const c = d.f.U(q.x, q.z), du = c[0] - d.u; if (Math.abs(c[1] + d.A) > 0.4 || Math.abs(du) > 3) continue; const w = Math.abs(du) - ((LOW[q.st][2] || W0) / 2 + 0.16); if (du > 0) R = Math.min(R, w); else L = Math.min(L, w); }
  const h = D.rng(W.bldKey(d.b) + 'k' + d.id), r = [h(), h(), h(), h(), h()], home = d.kind === 'home', o = { wd, r, home, pair: false, kits: [], L, R }; let eL = wd, eR = wd;
  const put = (k, l, rr, g, right, low) => { const a = low ? wd + 0.06 : eR, b = low ? wd + 0.06 : eL, can = [a + g + l + rr <= R, b + g + l + rr <= L], s = can[right ? 0 : 1] ? (right ? 1 : -1) : can[right ? 1 : 0] ? (right ? -1 : 1) : 0; if (!s) return 0; const du = s > 0 ? a + g + l : -(b + g + rr); o.kits.push([k, du]); if (!low) { if (s > 0) eR = du + rr; else eL = -du + l; } return s; };
  if (!d.pry) {
    const st = d.st; if (home && r[3] < 0.5 && st !== 'steelgrid' && st !== 'glassf' && st !== 'alley' && L >= wd + 0.2 && R >= wd + 0.2) { o.pair = true; eL = eR = wd + 0.185; }
    if (home && !d.up && !d.back && r[0] < 0.6 && L >= 0.76 && R >= 0.76) o.kits.push(['awn', 0]);
    if (st === 'steelgrid') put('boxes', 0.15, 0.15, 0.06, false); if (st === 'glassf') put('keypad', 0.085, 0.085, 0.05, false); if (st === 'alley') put('pipe', 0.07, 0.07, 0.04, true);
    if (home && st !== 'steelgrid' && st !== 'glassf' && !d.back) { if (put('mail', 0.15, 0.2, 0.05, true)) put('bell', 0.035, 0.06, 0.05, true); /* 信箱和牆角、門鈴之間留一點距離 */ }
    if (home && r[1] < 0.5 && !d.up && !d.back) put('pots', 0.42, 0.2, 0.06, false, true); if (home && r[2] < 0.55 && !d.back) o.kits.push(['shoes', 0]); o.kits.push(['lamp', 0]);
  }
  o.eL = eL; o.eR = eR; return (d.lay = o);
}
/* 門旁邊的實牆：一般外牆把壓到的那一格窗換成牆面；鐵捲門、店面立一段和外牆同色的牆柱（踢腳、鐵捲門的軌道）。
   貼圖和外牆同一種、同一個位置對齊，只是沒有窗戶 */
let bareT = null, wallM = null, wallMat = null;
function bareInit() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024; const x = c.getContext('2d'), F = W.FACDEF;
  for (let i = 0; i < 7; i++) { const t = G.texLib.facadeTex(F[i][0], F[i][1], false, i, true), im = t.image; x.drawImage(im, 0, im.height * 0.75, im.width, im.height * 0.25, 0, i * 128, 512, 128); t.dispose(); }
  x.fillStyle = '#8a9096'; x.fillRect(0, 896, 512, 128); for (let i = 0; i < 512; i += 16) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(i, 896, 3, 128); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(i + 3, 896, 2, 128); }
  bareT = new THREE.CanvasTexture(c); bareT.wrapS = THREE.RepeatWrapping; bareT.encoding = THREE.sRGBEncoding; bareT.anisotropy = 8;
  wallMat = new THREE.MeshLambertMaterial({ map: bareT, vertexColors: true }); wallMat.onBeforeCompile = sh => { sh.uniforms.uWet = W.uWet; sh.uniforms.uWetSky = W.uWetSky; sh.fragmentShader = 'uniform float uWet;\nuniform vec3 uWetSky;\n' + sh.fragmentShader.replace('#include <output_fragment>', 'float wf = uWet * 0.3; float fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0); outgoingLight = outgoingLight * (1.0 - 0.36 * wf) + uWetSky * fr * 0.55 * wf;\n#include <output_fragment>'); }; wallMat.customProgramCacheKey = () => 'lootwall';
  wallM = new THREE.Mesh(new THREE.BufferGeometry(), wallMat); wallM.frustumCulled = false; wallM.matrixAutoUpdate = false; wallM.receiveShadow = true; G.scene.add(wallM);
}
function wallOf(d) {
  if (d.wg !== undefined) return d.wg; const kd = wallKind(d); if (kd === 'bare') return (d.wg = null);
  const b = host(d), l = layout(d), f = d.f, row = Math.max(0, Math.min(7, b.fac)), k = hostK(d), u0 = k < 0 ? 0 : d.hu, P = [], N = [], U2 = [], C = []; /* f 就是這面牆的座標，u 和外牆貼圖同一個起點 */
  const lin = v => Math.pow(v, 2.2), V = y => 1 - (row + 1) / 8 + 0.002 + Math.min(y, 3.05) / 3.2 * 0.121;
  const tri = (a, c, e, g, n, col, uv) => { for (const i of [0, 1, 2, 0, 2, 3]) { const q = [a, c, e, g][i]; P.push(q[0], q[1], q[2]); N.push(n[0], n[1], n[2]); U2.push(uv[i][0], uv[i][1]); C.push(col[0], col[1], col[2]); } };
  const fc = (a, c, y0, y1, o, t, up) => { const A = f.P(a, o), B = f.P(c, o), v = up ? [V(3.05 - (y1 - y0)), V(3.05)] : [V(y0), V(y1)], q = lin(t || 1), ua = (u0 + a) / 16, ub = (u0 + c) / 16; tri([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [f.nx, 0, f.nz], [q, q, q], [[ua, v[0]], [ub, v[0]], [ub, v[1]], [ua, v[1]]]); };
  const sd = (u, s, y0, y1, o0, o1, t) => { const A = f.P(u, s > 0 ? o1 : o0), B = f.P(u, s > 0 ? o0 : o1), q = lin(t), ua = (u0 + u) / 16, v = [V(y0), V(Math.min(3.05, y1))]; tri([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [f.tx * s, 0, f.tz * s], [q, q, q], [[ua, v[0]], [ua + 0.006, v[0]], [ua + 0.006, v[1]], [ua, v[1]]]); };
  const tp = (a, c, y, o0, o1, t) => { const A = f.P(a, o1), B = f.P(c, o1), E = f.P(c, o0), G3 = f.P(a, o0), q = lin(t); tri([A[0], y, A[1]], [B[0], y, B[1]], [E[0], y, E[1]], [G3[0], y, G3[1]], [0, 1, 0], [q, q, q], [[0.1, V(1)], [0.14, V(1)], [0.14, V(1.1)], [0.1, V(1.1)]]); };
  if (kd === 'win') {
    if (b.ft && b.ft.t === 'none' && b.t === 13) return (d.wg = null); let a = d.u - l.eL - 0.08, c = d.u + l.eR + 0.08, hit = false; const a0 = a, c0 = c;
    for (let i = Math.floor((u0 + a0) / 4) - 1; i <= Math.ceil((u0 + c0) / 4); i++) { const w0 = i * 4 + 0.43 - u0, w1 = i * 4 + 3.57 - u0; if (w0 < c0 && w1 > a0) { a = Math.min(a, w0); c = Math.max(c, w1); hit = true; } }
    if (!hit) return (d.wg = null); a = Math.max(0, a); c = Math.min(f.L, c); fc(a, c, 0, Math.min(3.05, b.h), 0.012);
  } else {
    const open = d.seg && !d.seg.cl, A = d.A, o1 = -A + 0.07, o0 = -A - (open ? 0.13 : 0.0), top = A > 0 || (d.up && b.ft.t === 'plain') ? (open ? 2.54 : 3.45) : 3.4; let a, c;
    if (open) { a = Math.min(d.seg.a, d.u - l.wd - 0.02); c = Math.max(d.seg.b, d.u + l.wd + 0.02); } else { a = d.u - l.eL - 0.16; c = d.u + l.eR + 0.16; if (a < (d.seg ? d.seg.a : 0) + 0.45) a = d.seg ? d.seg.a : 0; if (c > (d.seg ? d.seg.b : f.L) - 0.45) c = d.seg ? d.seg.b : f.L; }
    a = Math.max(0, a); c = Math.min(f.L, c); const y3 = Math.min(3.05, top); fc(a, c, 0, y3, o1); if (top > y3) fc(a, c, y3, top, o1, 1, true); for (const [u, s] of [[a, -1], [c, 1]]) sd(u, s, 0, top, o0, o1, 0.86);
    fc(a, c, 0.1, 0.44, o1 + 0.014, 0.5); tp(a, c, 0.44, o1, o1 + 0.014, 0.62); for (const [u, s] of [[a, -1], [c, 1]]) sd(u, s, 0.1, 0.44, o0, o1 + 0.014, 0.45); /* 踢腳 */
    if (open) { const A2 = f.P(c, o0), B2 = f.P(a, o0), q = lin(0.9); tri([A2[0], 0.1, A2[1]], [B2[0], 0.1, B2[1]], [B2[0], top, B2[1]], [A2[0], top, A2[1]], [-f.nx, 0, -f.nz], [q, q, q], [[0.1, V(0)], [0.2, V(0)], [0.2, V(2.5)], [0.1, V(2.5)]]); }
    else for (const [u, s] of [[a, -1], [c, 1]]) if (u > 0.2 && u < f.L - 0.2) { const g0 = s > 0 ? u : u - 0.07, g1 = g0 + 0.07; fc(g0, g1, 0.1, top - 0.02, -A + 0.055, 0.42); sd(s > 0 ? g1 : g0, s, 0.1, top - 0.02, -A, -A + 0.055, 0.34); fc(g0 + 0.028, g0 + 0.042, 0.1, top - 0.02, -A + 0.0565, 0.16); } /* 鐵捲門的軌道 */
  }
  return (d.wg = { P, N, U: U2, C });
}
/* 生鏽：從邊緣、鉸鏈、門底往外蔓延，深淺好幾層，邊邊是碎的，下面拖著鏽水 */
let rustT = null, rustM = null;
function rustInit() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d'), R = D.rng('rust'), cols = ['#5a2a12', '#7c3d1a', '#9a5224', '#b56b32', '#6b3316', '#3f2012'];
  for (const X of [0, 256]) {
    const im = x.createImageData(256, 512), d = im.data, H = new Float32Array(256 * 512), gr = [5, 11, 23, 47].map(s => { const n = Math.ceil(513 / s) + 2, a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = R(); return [s, n, a]; });
    const ns = (px, py) => { let v = 0, w = 0; for (const [s, n, a] of gr) { const fx = px / s, fy = py / s, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, t = fy - j, q = a[j * n + i] * (1 - u) * (1 - t) + a[j * n + i + 1] * u * (1 - t) + a[(j + 1) * n + i] * (1 - u) * t + a[(j + 1) * n + i + 1] * u * t, k = Math.sqrt(s); v += q * k; w += k; } return v / w; };
    const seeds = [[0, 0.1, 0.16], [0, 0.5, 0.13], [0, 0.9, 0.2], [1, 0.94, 0.2], [0.45, 1, 0.16], [0.85, 0.52, 0.07], [0.62, 0, 0.1], [0.3 + R() * 0.4, 0.68, 0.05]].map(q => [q[0] * 255, q[1] * 511 + (R() - 0.5) * 30, q[2] * 255 * (0.8 + R() * 0.7)]);
    for (let j = 0; j < 512; j++) for (let i = 0; i < 256; i++) { const e = Math.min(i, 255 - i), b = 511 - j, n = ns(i, j), ed = Math.max(Math.exp(-e / 7) * 0.5, Math.exp(-b / 26) * 0.62, Math.exp(-j / 8) * 0.4); let s = ed; for (const q of seeds) { const dx = i - q[0], dy = (j - q[1]) * (j > q[1] ? 0.55 : 1.1), r = Math.hypot(dx, dy) / q[2]; s = Math.max(s, Math.exp(-r * r * 0.8) * 0.75); } const v = s + (n - 0.5) * 1.15 - 0.36, a = v < 0 ? 0 : Math.min(1, v * 5.5); H[j * 256 + i] = a; const k = Math.min(0.999, Math.max(0, v * 1.5 + (ns(255 - i, 511 - j) - 0.5) * 0.9 + 0.25)), L = [[178, 108, 52], [150, 80, 34], [122, 60, 26], [92, 44, 20], [62, 32, 16]], ci = k * 4, c0 = L[Math.floor(ci)], c1 = L[Math.min(4, Math.floor(ci) + 1)], t = ci % 1, g = (R() - 0.5) * 22, o = 4 * (j * 256 + i); d[o] = c0[0] + (c1[0] - c0[0]) * t + g; d[o + 1] = c0[1] + (c1[1] - c0[1]) * t + g * 0.8; d[o + 2] = c0[2] + (c1[2] - c0[2]) * t + g * 0.6; d[o + 3] = a * 235; }
    x.putImageData(im, X, 0); for (let i = 0; i < 46; i++) { const u = Math.floor(R() * 250) + 2, v = Math.floor(R() * 470); if (H[v * 256 + u] < 0.5) continue; const l = 20 + R() * 90, g = x.createLinearGradient(0, v, 0, v + l); g.addColorStop(0, 'rgba(120,62,28,.5)'); g.addColorStop(1, 'rgba(140,80,40,0)'); x.fillStyle = g; x.fillRect(X + u, v, 1 + R() * 2.5, Math.min(l, 511 - v)); } void cols;
  }
  rustT = new THREE.CanvasTexture(c); rustT.encoding = THREE.sRGBEncoding; rustT.anisotropy = 4; rustM = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: rustT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); rustM.frustumCulled = false; rustM.matrixAutoUpdate = false; rustM.receiveShadow = true; G.scene.add(rustM);
}
const geoOf = (P, N, U2, C) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U2), 2)); if (C) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3)); return g; };
D.layout = layout; D.wallOf = wallOf; D.wallKind = wallKind;
function drawDoors(dt, p) {
  drawT -= dt; if (!meshN) { if (!G.scene || !G.mat.pbr) return; buildMeshes(); }
  const nt = 1 - (G.dayF === undefined ? 1 : G.dayF), pn = Math.max(0, nt - 0.3) / 0.7; poolM.material.opacity = pn * 0.55; plateM.material.emissiveIntensity = 0.06 + nt * 0.3; poolM.visible = pn > 0.02;
  if (drawT > 0) return; drawT = 0.22;
  const ph = small(), RN = ph ? 15 : 26, near = [], far = [];
  for (const d of D.act) { if (d.kit) continue; /* 模型裡已經有門了 */ const r = Math.hypot(d.x - p.x, d.z - p.z); (r < RN ? near : far).push([r, d]); }
  near.sort((a, b) => a[0] - b[0]); if (near.length > CAP) far.push(...near.splice(CAP));
  const s = near.map(q => q[1].x.toFixed(1) + q[1].id).join() + '/' + far.length + (far[0] ? far[0][1].x.toFixed(1) + far[far.length - 1][1].z.toFixed(1) : ''); if (s === sig && !D.dirty) return; sig = s; D.dirty = false;
  const cn = {}, cf = {}, ck = {}; for (const k in meshN) { cn[k] = 0; cf[k] = 0; } for (const k in meshK) ck[k] = 0; let np = 0;
  const P = [], U2 = [], N = [], I = [], RP = [], RU = [], RN2 = [], WP = [], WN = [], WU = [], WC = [], quad = (d, u, y, o, w, h, uv) => { const b = P.length / 3; for (const [a, c, e, g] of [[-1, 0, uv[0], uv[1]], [1, 0, uv[2], uv[1]], [1, 1, uv[2], uv[3]], [-1, 1, uv[0], uv[3]]]) { const uu = u + a * w / 2; P.push(d.x + d.f.tx * uu + d.nx * o, d.y + y + c * h, d.z + d.f.tz * uu + d.nz * o); U2.push(e, g); N.push(d.nx, 0, d.nz); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const [, d] of near) {
    const im = meshN[d.st], i = cn[d.st]; if (i >= CAP) continue; const off = offOf(d); setM(im, i, d, off); cn[d.st]++;
    const l = layout(d), ht = (LOW[d.st][3] || H0) + 0.07; for (const [k, du] of l.kits) if (ck[k] < CAP * 2) setM(meshK[k], ck[k]++, d, off, du);
    if (!d.pry) { if (np < CAP * 2) setM(poolM, np++, d, off); const a = D.addr(d), c = plateCell(a.road, a.num); quad(d, -0.22, ht + 0.02, off + 0.06, 0.3, 0.15, [(c.x + 1) / 1024, 1 - (c.y + 63) / 512, (c.x + 127) / 1024, 1 - (c.y + 1) / 512]); }
    if (l.pair) { const q = Math.floor(l.r[4] * 4) % 4; for (const k of [0, 1]) quad(d, (k ? -1 : 1) * (l.wd + 0.1), 0.62, off - (wallKind(d) === 'pier' ? -0.002 : 0.014), 0.15, 1.16, [(768 + (q * 2 + k) * 32 + 1) / 1024, 1 - 246 / 512, (768 + (q * 2 + k) * 32 + 31) / 1024, 1]); }
    if (d.st === 'alley' || (d.st === 'steel' && l.r[4] < 0.4) || (d.st === 'pry' && l.r[4] < 0.6)) { const b = l.r[0] < 0.5 ? 0 : 0.5, pr = d.st === 'pry', rq = (u, y, w, h, o, uv) => { const s = [P, U2, N, I].map(q => q.length); quad(d, u, y, o, w, h, uv); RP.push(...P.splice(s[0])); RU.push(...U2.splice(s[1])); RN2.push(...N.splice(s[2])); I.length = s[3]; }; if (pr) rq(0, 0.03, 0.78, 1.84, off + 0.003, [b, 0, b + 0.5, 1]); else { rq(0, 0.015, 0.91, 2.06, off + 0.0606, [b, 0, b + 0.5, 1]); if (d.st === 'alley') rq(0, 0.218, 0.664, 0.864, off + 0.0722, [b + 0.1, 0.1, b + 0.45, 0.52]); } }
  }
  for (const [, d] of far) { const im = meshF[d.st], i = cf[d.st]; if (i >= 220) continue; setM(im, i, d, offOf(d)); cf[d.st]++; if (!d.pry && np < CAP * 2) setM(poolM, np++, d, 0); }
  const put = (m, n) => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }; /* 附近沒有的款式就不畫 */ for (const k in meshN) { put(meshN[k], cn[k]); put(meshF[k], cf[k]); } for (const k in meshK) put(meshK[k], ck[k]); poolM.count = np; poolM.instanceMatrix.needsUpdate = true;
  pGeo.dispose(); pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); pGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); pGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U2), 2)); pGeo.setIndex(I); plateM.geometry = pGeo; plateM.visible = P.length > 0;
  if (pDirty) { pDirty = false; ptex.needsUpdate = true; }
  for (const q of [near, far]) for (const [, d] of q) { const w = wallOf(d); if (!w) continue; for (const v of w.P) WP.push(v); for (const v of w.N) WN.push(v); for (const v of w.U) WU.push(v); for (const v of w.C) WC.push(v); }
  wallM.geometry.dispose(); wallM.geometry = geoOf(WP, WN, WU, WC); wallM.visible = WP.length > 0;
  { const ix = []; for (let i = 0; i < RP.length / 3; i += 4) ix.push(i, i + 1, i + 2, i, i + 2, i + 3); rustM.geometry.dispose(); rustM.geometry = geoOf(RP, RN2, RU); rustM.geometry.setIndex(ix); rustM.visible = ix.length > 0; }
}
D.stats = () => { let n = 0, v = 0; if (meshN) for (const M of [meshN, meshF, meshK]) for (const k in M) { n += M[k].count; v += M[k].count * M[k].geometry.attributes.position.count; } return { doors: D.act.length, inst: n, verts: v, per: meshN && Object.fromEntries(Object.keys(meshN).map(k => [k, meshN[k].geometry.attributes.position.count])) }; };
})();
