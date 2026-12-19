// 補上 OpenStreetMap 沒有畫到的建築：沿著真實道路兩側，依照當地的樣子補透天厝、街屋、工廠、農村住家。
// 只在「沒有任何既有建築、不是道路／水／鐵路／公園／學校／停車場」的地方補。結果寫回地圖檔的 gr 欄位（一排一筆）。
// 用法：node tools/fillblocks.js <完整地圖.js>            重新補中壢
//       node tools/fillblocks.js <完整地圖.js> --more     只補後來接上的區（mergemap.js 的 M.more），中壢補好的不動
const fs = require('fs');
const file = process.argv[2];
const src = fs.readFileSync(file, 'utf8');
const head = src.slice(0, src.indexOf('{')), M = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1));
const MORE = process.argv.includes('--more'), secs = MORE ? M.more : [], RINGS = MORE ? [].concat(...M.districts.slice(1).map(d => d.rings)) : M.boundary;
if (!MORE) delete M.gr;
const allBld = M.bld.concat(...secs.map(s => s.bld)), allLand = M.land.concat(...secs.map(s => s.land));

/* ---------- 工具 ---------- */
const hash = (a, b) => { let h = (Math.imul(a | 0, 2654435761) ^ Math.imul((b | 0) + 0x9e37, 40503)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const pip = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
function ptSeg(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const x = ax + dx * t - px, z = az + dz * t - pz; return Math.sqrt(x * x + z * z); }
function segX(ax, az, bx, bz, cx, cz, dx, dz) { const d1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), d2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax), d3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), d4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); }
function segSeg(ax, az, bx, bz, cx, cz, dx, dz) { if (segX(ax, az, bx, bz, cx, cz, dx, dz)) return 0; return Math.min(ptSeg(ax, az, cx, cz, dx, dz), ptSeg(bx, bz, cx, cz, dx, dz), ptSeg(cx, cz, ax, az, bx, bz), ptSeg(dx, dz, ax, az, bx, bz)); }
function polyDist(P, Q) { // 兩個多邊形的距離（重疊＝0）
  for (let i = 0; i < P.length; i += 2) if (pip(Q, P[i], P[i + 1])) return 0;
  for (let i = 0; i < Q.length; i += 2) if (pip(P, Q[i], Q[i + 1])) return 0;
  let d = 1e9;
  for (let i = 0, n = P.length, j = n - 2; i < n; j = i, i += 2) for (let k = 0, m = Q.length, l = m - 2; k < m; l = k, k += 2) { d = Math.min(d, segSeg(P[j], P[j + 1], P[i], P[i + 1], Q[l], Q[l + 1], Q[k], Q[k + 1])); if (d === 0) return 0; }
  return d;
}
function polySeg(P, ax, az, bx, bz) { if (pip(P, ax, az) || pip(P, bx, bz)) return 0; let d = 1e9; for (let i = 0, n = P.length, j = n - 2; i < n; j = i, i += 2) d = Math.min(d, segSeg(P[j], P[j + 1], P[i], P[i + 1], ax, az, bx, bz)); return d; }
const bbox = p => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return [x0, z0, x1, z1]; };
const C = 24, key = (i, j) => (i + 4096) * 8192 + (j + 4096);
function Grid() { this.m = new Map(); this.st = 0; }
Grid.prototype.add = function (o, bb) { for (let i = Math.floor(bb[0] / C); i <= Math.floor(bb[2] / C); i++) for (let j = Math.floor(bb[1] / C); j <= Math.floor(bb[3] / C); j++) { const k = key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(o); } };
Grid.prototype.each = function (bb, fn) { this.st++; for (let i = Math.floor(bb[0] / C); i <= Math.floor(bb[2] / C); i++) for (let j = Math.floor(bb[1] / C); j <= Math.floor(bb[3] / C); j++) { const a = this.m.get(key(i, j)); if (a) for (const o of a) { if (o.st === this.st) continue; o.st = this.st; if (fn(o) === false) return false; } } return true; };

/* ---------- 障礙物：道路（含人行道）、既有建築、水、鐵路、公車站 ---------- */
const roadG = new Grid(), bldG = new Grid(), waterG = new Grid(), landG = new Grid();
const len = r => { let l = 0; for (let i = 2; i < r.p.length; i += 2) l += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]); return l; };
for (const r of M.roads) {
  const L = len(r); r.L = L;
  r.flatTu = r.c >= 3 && r.tu && L < 400;
  r.elev = r.c <= 2 && !!(r.b || (r.l || 0) >= 1);
  r.swk = !r.elev && (!r.tu || r.flatTu) && (r.c >= 3 && r.c <= 5 || (r.c === 6 && r.w >= 8));
  const clr = r.c >= 12 ? r.w / 2 + 0.3 : r.c >= 10 ? r.w / 2 + 0.5 : r.w / 2 + (r.swk ? 2.75 : 0.9) + (r.c <= 2 ? 3 : 0);
  if (r.tu && !r.flatTu) continue; // 長隧道在地下，不擋房子
  r.clr = clr;
  for (let i = 0; i + 3 < r.p.length; i += 2) { const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], clr, r }; roadG.add(s, [Math.min(s.ax, s.bx) - clr, Math.min(s.az, s.bz) - clr, Math.max(s.ax, s.bx) + clr, Math.max(s.az, s.bz) + clr]); }
}
for (const b of allBld) { const o = { p: b.p, bb: bbox(b.p), m: 0.35 }; bldG.add(o, o.bb); }
if (MORE) for (const g of M.gr) { let x = g[0], z = g[1]; for (let k = 10; k < g.length; k++) { const w = g[k], p = [x, z, x + g[2] * w, z + g[3] * w, x + g[2] * w + g[4] * g[6], z + g[3] * w + g[5] * g[6], x + g[4] * g[6], z + g[5] * g[6]], o = { p, bb: bbox(p), m: 0.35 }; bldG.add(o, o.bb); x += g[2] * w; z += g[3] * w; } } // 中壢已經補好的房子也是障礙物
for (const w of M.waterL) { const clr = w.w / 2 + 1.5; for (let i = 0; i + 3 < w.p.length; i += 2) { const s = { ax: w.p[i], az: w.p[i + 1], bx: w.p[i + 2], bz: w.p[i + 3], clr }; waterG.add(s, [Math.min(s.ax, s.bx) - clr, Math.min(s.az, s.bz) - clr, Math.max(s.ax, s.bx) + clr, Math.max(s.az, s.bz) + clr]); } }
for (const r of M.rails) { if (r.tu) continue; const clr = 5; for (let i = 0; i + 3 < r.p.length; i += 2) { const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], clr }; waterG.add(s, [Math.min(s.ax, s.bx) - clr, Math.min(s.az, s.bz) - clr, Math.max(s.ax, s.bx) + clr, Math.max(s.az, s.bz) + clr]); } }
for (const b of M.buses) { const s = { ax: b.x, az: b.z, bx: b.x + 0.01, bz: b.z, clr: 3.5 }; waterG.add(s, [b.x - 4, b.z - 4, b.x + 4, b.z + 4]); }
for (const w of M.waterP) { const o = { p: w.p, bb: bbox(w.p), m: 1 }; bldG.add(o, o.bb); }
for (const l of allLand) { const o = { t: l.t, p: l.p, bb: bbox(l.p) }; landG.add(o, o.bb); }
const landAt = (x, z) => { let best = null, ba = 1e18; landG.each([x, z, x, z], l => { const bb = l.bb; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) return; const a = (bb[2] - bb[0]) * (bb[3] - bb[1]); if (a < ba && pip(l.p, x, z)) { ba = a; best = l; } }); return best; };
const inDistrict = (x, z) => RINGS.some(b => pip(b, x, z));

/* ---------- 市區程度：附近 200 公尺內的道路總長 ---------- */
const DC = 50, dens = new Map(), dk = (i, j) => i * 100000 + j;
for (const r of M.roads) { if (r.c > 9 || r.elev) continue; for (let i = 0; i + 3 < r.p.length; i += 2) { const l = Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]), k = dk(Math.floor((r.p[i] + r.p[i + 2]) / 2 / DC), Math.floor((r.p[i + 1] + r.p[i + 3]) / 2 / DC)); dens.set(k, (dens.get(k) || 0) + l); } }
const urban = (x, z) => { const ci = Math.floor(x / DC), cj = Math.floor(z / DC); let s = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (a * a + b * b <= 17) s += dens.get(dk(ci + a, cj + b)) || 0; return s; }; // 約半徑 200 m

if (process.argv[3] === 'stats') { const v = []; for (const r of M.roads) if (r.c >= 3 && r.c <= 8) for (let i = 0; i < r.p.length; i += 8) v.push(urban(r.p[i], r.p[i + 1])); v.sort((a, b) => a - b); console.log([0.1, 0.25, 0.5, 0.75, 0.9].map(q => Math.round(v[Math.floor(q * v.length)])).join(' '), 'station', Math.round(urban(0, -200)), 'ncu', Math.round(urban(-3160, -1300)), 'neili', Math.round(urban(2600, -800)), 'hz', Math.round(urban(2634, -755))); process.exit(0); }
/* ---------- 檢查一塊地能不能蓋 ---------- */
const BAD_LAND = new Set([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
const genG = new Grid();
function free(P, own) {
  const bb = bbox(P), ex = [bb[0] - 0.5, bb[1] - 0.5, bb[2] + 0.5, bb[3] + 0.5];
  let why = '';
  let ok = roadG.each(ex, s => { if (polySeg(P, s.ax, s.az, s.bx, s.bz) < s.clr - (s.r === own ? 0.15 : 0)) { why = 'road c' + s.r.c + (s.r === own ? ' own' : ''); return false; } });
  if (!ok) return why;
  ok = waterG.each(ex, s => { if (polySeg(P, s.ax, s.az, s.bx, s.bz) < s.clr) return false; }); if (!ok) return 'water/rail/bus';
  ok = bldG.each(ex, o => { if (o.bb[2] < ex[0] || o.bb[0] > ex[2] || o.bb[3] < ex[1] || o.bb[1] > ex[3]) return; if (polyDist(P, o.p) < o.m) return false; }); if (!ok) return 'bld';
  // 跟剛補上的房子：可以貼在一起（共用牆），但不能重疊 → 先把自己往內縮 10 公分再比
  const cx = (P[0] + P[2] + P[4] + P[6]) / 4, cz = (P[1] + P[3] + P[5] + P[7]) / 4, S = [];
  for (let i = 0; i < 8; i += 2) { const dx = cx - P[i], dz = cz - P[i + 1], l = Math.hypot(dx, dz) || 1; S.push(P[i] + dx / l * 0.12, P[i + 1] + dz / l * 0.12); }
  ok = genG.each(ex, o => { if (o.bb[2] < bb[0] || o.bb[0] > bb[2] || o.bb[3] < bb[1] || o.bb[1] > bb[3]) return; if (polyDist(S, o.p) < 0.01) return false; }); if (!ok) return 'gen';
  return '';
}
function landOK(P, kind) {
  const cx = (P[0] + P[2] + P[4] + P[6]) / 4, cz = (P[1] + P[3] + P[5] + P[7]) / 4;
  if (!inDistrict(cx, cz)) return 'outside';
  for (const q of [[cx, cz], [(P[4] + P[6]) / 2, (P[5] + P[7]) / 2]]) { const l = landAt(q[0], q[1]); if (l && BAD_LAND.has(l.t)) return 'land' + l.t; if (kind === 'factory' && (!l || l.t !== 3)) return 'notind'; }
  return '';
}

/* ---------- 沿路兩側排房子 ---------- */
const DBG = process.env.DBG ? process.env.DBG.split(',').map(Number) : null;
const rows = []; let lots = 0; const stat = { core: 0, town: 0, rural: 0, factory: 0 };
const TIER = u => u > 2700 ? 'core' : u > 1700 ? 'town' : 'rural';
function polyAt(r) { // 沿路取點
  const p = r.p, cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return s => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < s) i++; const sl = cum[i + 1] - cum[i] || 1, t = (s - cum[i]) / sl; return [p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t]; };
}
// 老街（路名完全一樣才算）：平常不補房子的小巷，兩旁補一整排一、兩層的紅磚街屋。放在最後做，前面的房子編號不會變
const OLDST = /^三坑老街$/;
function fillRoad(r, ri, old) {
  if (!old && (r.c < 3 || r.c > 8) || r.elev || r.k || (r.tu && !r.flatTu) || r.L < 12) return;
  const at = polyAt(r);
  for (const side of [1, -1]) {
    let s = 3, row = null, seed = ri * 2 + (side > 0 ? 0 : 1), n = 0;
    const endRow = () => { if (row && row.w.length) { rows.push(row); } row = null; };
    while (s < r.L - 3 && n++ < 4000) {
      const a = at(s), u = urban(a[0], a[1]), tier = TIER(u), l0 = landAt(a[0], a[1]), ind = l0 && l0.t === 3, farm = l0 && l0.t === 4;
      const kind = old ? 'row' : ind ? 'factory' : (tier === 'rural' || farm) ? 'house' : 'row';
      if (!row) { // 新的一排（或空地）
        const pBuild = old ? 1 : kind === 'factory' ? 0.75 : kind === 'house' ? (tier === 'rural' ? 0.16 : 0.3) : (tier === 'core' ? 0.93 : 0.78);
        if (hash(seed, Math.round(s)) > pBuild) { s += kind === 'row' ? 6 + hash(seed, s + 1) * 10 : 20 + hash(seed, s + 1) * 60; continue; }
        const h0 = hash(seed, Math.round(s * 7) + 3), main = r.c <= 5;
        let fl, depth, t;
        if (old) { fl = h0 < 0.55 ? 1 : 2; depth = 10 + h0 * 3; t = 2; }
        else if (kind === 'factory') { fl = 1 + Math.floor(h0 * 2); depth = 18 + h0 * 22; t = 5; }
        else if (kind === 'house') { fl = 2 + Math.floor(h0 * 2); depth = 9 + h0 * 4; t = 1; }
        else if (main) { fl = tier === 'core' ? (h0 < 0.12 ? 9 + Math.floor(h0 * 50) : 4 + Math.floor(h0 * 4)) : 3 + Math.floor(h0 * 3); depth = fl >= 9 ? 18 + h0 * 6 : 13 + h0 * 5; t = 4; }
        else { fl = 3 + Math.floor(h0 * 2.6); depth = 11 + h0 * 5; t = 2; }
        row = { kind, fl, depth, t, f: old ? 5 : Math.floor(hash(seed, s * 13) * 7), lotsMax: kind === 'row' ? 3 + Math.floor(hash(seed, s * 3) * 7) : kind === 'house' ? 1 : 1, w: [], P0: null };
      }
      const wl = old ? 6 + hash(seed, s * 5) * 1.2 : row.kind === 'factory' ? 18 + hash(seed, s * 5) * 20 : row.kind === 'house' ? 8 + hash(seed, s * 5) * 4 : row.fl >= 9 ? 14 + hash(seed, s * 5) * 10 : 4.2 + hash(seed, s * 5) * 1.6;
      if (s + wl > r.L - 2) { endRow(); break; }
      const p0 = at(s), p1 = at(s + wl), dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz); if (L < wl * 0.92) { endRow(); s += 3; continue; } // 彎太多的地方不蓋
      let tx = dx / L, tz = dz / L, nx = -tz * side, nz = tx * side; const off = r.clr + 0.2;
      let fa = [p0[0] + nx * off, p0[1] + nz * off];
      if (row.w.length) { // 同一排沿著第一間的方向直直排下去；路彎開就換一排
        tx = row.tx; tz = row.tz; nx = row.nx; nz = row.nz; fa = row.cur.slice();
        const fbx = fa[0] + tx * wl, fbz = fa[1] + tz * wl, a2 = at(s + wl), drift = (fbx - a2[0]) * nx + (fbz - a2[1]) * nz;
        if (Math.abs(drift - off) > 0.9) { endRow(); continue; }
      }
      let ok = false, P = null, why = '';
      for (const dScale of [1, 0.75, 0.55]) {
        const d = row.depth * dScale; if (d < (row.kind === 'factory' ? 12 : 8)) break;
        if (dScale < 1 && row.w.length) break; // 一排的深度要一樣
        const fb = [fa[0] + tx * wl, fa[1] + tz * wl];
        P = [fa[0], fa[1], fb[0], fb[1], fb[0] + nx * d, fb[1] + nz * d, fa[0] + nx * d, fa[1] + nz * d];
        why = landOK(P, row.kind) || free(P, r);
        if (!why) { ok = true; if (dScale < 1) row.depth = d; break; }
      }
      if (DBG && Math.hypot(p0[0] - DBG[0], p0[1] - DBG[1]) < 70) console.log('dbg', ri, side, Math.round(s), row.kind, ok ? 'OK' : why, 'u=' + Math.round(u));
      if (!ok) { endRow(); s += 2; continue; }
      if (!row.w.length) { row.P0 = fa.slice(); row.tx = tx; row.tz = tz; row.nx = nx; row.nz = nz; }
      row.cur = [fa[0] + tx * wl, fa[1] + tz * wl];
      const o = { p: P, bb: bbox(P) }; genG.add(o, o.bb); row.w.push(+wl.toFixed(2)); lots++; stat[row.kind === 'row' ? TIER(urban(p0[0], p0[1])) : row.kind === 'factory' ? 'factory' : 'rural']++;
      s += wl;
      if (row.w.length >= row.lotsMax) { const k = row.kind; endRow(); s += k === 'house' ? 15 + hash(seed, s * 9) * 40 : k === 'factory' ? 4 + hash(seed, s * 9) * 10 : (hash(seed, s * 9) < 0.5 ? 0.1 : 1.2 + hash(seed, s * 11) * 2); } // 排與排之間的防火巷
    }
    endRow();
  }
}
M.roads.forEach((r, ri) => fillRoad(r, ri, false));
if (MORE) M.roads.forEach((r, ri) => { if (r.c === 9 && r.n >= 0 && OLDST.test(M.names[r.n])) fillRoad(r, ri, true); });
/* ---------- 輸出：一排一筆 [x, z, tx, tz, nx, nz, 深度, 樓高, 外牆, 類型, 寬1, 寬2, …] ---------- */
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
const grs = rows.map(w => [r1(w.P0[0]), r1(w.P0[1]), r3(w.tx), r3(w.tz), r3(w.nx), r3(w.nz), r1(w.depth), r1(w.fl * 3.3 + 0.6), w.f, w.t].concat(w.w));
if (!MORE) M.gr = grs; else { for (const s of secs) s.gr = []; for (const g of grs) { const i = M.districts.slice(1).findIndex(d => d.rings.some(b => pip(b, g[0], g[1]))); (secs[i < 0 ? 0 : i]).gr.push(g); } }
const js = head + JSON.stringify(M) + ';\n';
fs.writeFileSync(file, js);
console.log(JSON.stringify({ rows: rows.length, lots, byTier: stat, MB: (js.length / 1048576).toFixed(2) }));
