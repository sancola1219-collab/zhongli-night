// 把新的行政區（osm2game.js 轉出來的完整地圖）接到現有的地圖上：中壢的道路、建築、土地、店家編號全部不變，新的一律接在後面
// 用法：node tools/mergemap.js <現有完整地圖.js> <輸出.js> <區 id>:<區名>:<中心 x>,<中心 z>,<密度>=<區地圖.js> …
//   例：node tools/mergemap.js full.js merged.js taoyuan:桃園區:7400,-3900,1=taoyuan_raw.js
// 兩份資料在區界附近會重疊（同一條路、同一個埤塘兩邊都有），也可能因為下載時間不同而有一點差異：
//   一模一樣的線段只留原本的；新路在原本的路上有共同的點就接成路口；幾乎疊在一起的（OSM 後來有人微調過）也只留原本的。
const fs = require('fs'), vm = require('vm');
const [, , baseFile, outFile, ...regs] = process.argv; if (!regs.length) { console.error('用法見檔案開頭'); process.exit(1); }
const load = f => { const w = {}; vm.runInNewContext(fs.readFileSync(f, 'utf8'), { window: w }); return w.ZHONGLI_MAP; };
const M = load(baseFile);
M.first = M.first || { roads: M.roads.length, pois: M.pois.length, buses: M.buses.length, bld: M.bld.length + (M.gr || []).reduce((s, g) => s + g.length - 10, 0) };
M.districts = M.districts || [{ id: 'zhongli', name: '中壢區', rings: M.boundary, c: [0, 0, 1] }]; M.more = M.more || [];
const nameIx = new Map(M.names.map((s, i) => [s, i])), N = s => { if (!s) return -1; let i = nameIx.get(s); if (i === undefined) { i = M.names.length; M.names.push(s); nameIx.set(s, i); } return i; };
const pip = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const nd2 = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = L > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return (ax + dx * t - px) ** 2 + (az + dz * t - pz) ** 2; };
/* 原本就有的區（這次執行以前的）內部要維持原樣：離區界 30 公尺以上的地方，不接受新資料的水面、水道、土地（新資料有些是舊資料漏抓的大面積，蓋進來會改到原本的河岸、橋和階梯） */
const KEEP = M.districts.slice(), deepIn = (x, z) => KEEP.some(d => d.rings.some(r => pip(r, x, z)) && d.rings.every(r => { for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; if (nd2(x, z, r[i], r[i + 1], r[j], r[j + 1]) < 900) return false; } return true; }));
const deepN = p => { let n = 0; for (let i = 0; i < p.length; i += 2) if (deepIn(p[i], p[i + 1])) n++; return n / (p.length / 2); };
const vk = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10), sk = (a, b) => a < b ? a + '|' + b : b + '|' + a;
const cen = p => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / (p.length / 2), z / (p.length / 2)]; };
const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return Math.abs(a / 2); };
const C = 32, gk = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), put = (g, k, v) => { const a = g.get(k); if (a) a.push(v); else g.set(k, [v]); };
const cellsOf = (x0, z0, x1, z1, fn) => { for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) fn(i * 100003 + j); };

/* 一組線（道路、鐵路、水道）：已經有的線段、每個頂點在哪條線上 */
function lineIndex(list) {
  const seg = new Set(), vtx = new Map(), grid = new Map();
  const add = (o, i) => { const p = o.p; for (let k = 0; k < p.length; k += 2) { const a = vk(p[k], p[k + 1]); put(vtx, a, [i, k / 2]); if (k) { seg.add(sk(vk(p[k - 2], p[k - 1]), a)); cellsOf(Math.min(p[k - 2], p[k]) - 3, Math.min(p[k - 1], p[k + 1]) - 3, Math.max(p[k - 2], p[k]) + 3, Math.max(p[k - 1], p[k + 1]) + 3, c => put(grid, c, [i, k - 2])); } } };
  list.forEach(add);
  /* 把新的線切成「原本沒有的」幾段：[[起點, 終點], …]（頂點索引） */
  const fresh = p => { const out = []; let s = -1; for (let k = 1; k < p.length / 2; k++) { const a = vk(p[2 * k - 2], p[2 * k - 1]), b = vk(p[2 * k], p[2 * k + 1]); if (a === b) continue; if (seg.has(sk(a, b))) { if (s >= 0) out.push([s, k - 1]); s = -1; } else if (s < 0) s = k - 1; } if (s >= 0) out.push([s, p.length / 2 - 1]); return out; };
  /* 這一段幾乎整條疊在原本的線上（2.5 公尺內）嗎 */
  const onTop = (p, same) => { let n = 0, h = 0; for (let k = 0; k + 3 < p.length; k += 2) { const L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]), m = Math.max(4, Math.ceil(L / 8)); for (let s = 0; s <= m; s++) { const x = p[k] + (p[k + 2] - p[k]) * s / m, z = p[k + 1] + (p[k + 3] - p[k + 1]) * s / m; n++; if ((grid.get(gk(x, z)) || []).some(([i, q]) => same(list[i]) && nd2(x, z, list[i].p[q], list[i].p[q + 1], list[i].p[q + 2], list[i].p[q + 3]) < 6.25)) h++; } } return n > 0 && h / n > 0.85; };
  return { vtx, fresh, onTop };
}
const samePoly = (list, exact) => { const ex = new Set(), g = new Map(); const key = p => p.slice(0, 4).join() + ':' + p.length; const note = p => { ex.add(key(p)); const c = cen(p); put(g, gk(c[0], c[1]), [c[0], c[1], area(p)]); }; for (const o of list) note(o.p);
  /* 已經有的回傳 true；沒有的記下來（同一份資料裡重複的也只留一個） */
  return p => { if (hit(p)) return true; if (exact) ex.add(key(p)); else note(p); return false; }; // exact：新資料裡只去掉一模一樣的（連棟透天厝一間挨一間、大小又一樣，不能當成重複）
  function hit(p) { if (ex.has(key(p))) return true; const c = cen(p), a = area(p); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of g.get(gk(c[0] + i * C, c[1] + j * C)) || []) if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 4 && q[2] > a * 0.8 && q[2] < a * 1.25) return true; return false; }; };

for (const spec of regs) {
  const [head, file] = spec.split('='), [id, name, c0] = head.split(':'), S = load(file), nm = i => N(i >= 0 ? S.names[i] : ''), st = { id };
  if (S.origin.lat !== M.origin.lat || S.origin.lon !== M.origin.lon) throw new Error(id + ' 的原點和現有地圖不一樣，osm2game.js 要加 --origin');
  const inD = (x, z) => S.boundary.some(b => pip(b, x, z)), center = (c0 || '').split(',').map(Number);
  /* ---- 道路 ---- */
  const X = lineIndex(M.roads), jOf = new Map(); let cut = 0, dup = 0, near = 0, link = 0, added = 0;
  const oldJ = (x, z) => { // 原本的路在這一點的路口編號：沒有就在那條路上加一個
    const at = X.vtx.get(vk(x, z)); if (!at) return -1; let q = -1; for (const [ri, vi] of at) { const j = M.roads[ri].j; for (let k = 0; k < j.length; k += 2) if (j[k] === vi) q = j[k + 1]; }
    if (q < 0) { q = M.junctions++; link++; } for (const [ri, vi] of at) { const j = M.roads[ri].j; let k = 0; while (k < j.length && j[k] < vi) k += 2; if (j[k] !== vi) j.splice(k, 0, vi, q); } return q; };
  /* 同一條路兩份資料的路口差了幾公尺（OSM 後來有人移過）：原本那條路在區界斷頭，新的同名路的端點就搬過去接上 */
  const has2 = new Set(); for (const r of S.roads) for (let i = 0; i < r.p.length; i += 2) has2.add(vk(r.p[i], r.p[i + 1])); // 新資料裡也有這一點，就表示沒人移過（本來就是死巷），不要動
  const ends = [], isEnd = new Set(); { const dg = new Map(); for (const r of M.roads) { const n = r.p.length / 2; for (let k = 0; k < r.j.length; k += 2) dg.set(r.j[k + 1], (dg.get(r.j[k + 1]) || 0) + (r.j[k] > 0) + (r.j[k] < n - 1)); }
    for (const r of M.roads) { const L = r.p.length; if (r.j.length) for (const [k, e] of [[r.j[1], 0], [r.j[r.j.length - 1], L - 2]]) if (dg.get(k) === 1) { isEnd.add(vk(r.p[e], r.p[e + 1])); if (!has2.has(vk(r.p[e], r.p[e + 1]))) ends.push({ x: r.p[e], z: r.p[e + 1], c: r.c, n: M.names[r.n] || '' }); } } }
  const move = new Map();
  for (const r of S.roads) { const n = S.names[r.n]; if (!n) continue; for (const e of [0, r.p.length - 2]) { const x = r.p[e], z = r.p[e + 1], k = vk(x, z); if (move.has(k) || X.vtx.has(k)) continue; let b = null, bd = 144; for (const q of ends) { if (q.n !== n || Math.abs(q.c - r.c) > 1) continue; const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; b = q; } } if (b) move.set(k, [b.x, b.z, n + ' ' + Math.sqrt(bd).toFixed(1) + 'm']); } }
  if (move.size) for (const r of S.roads) for (let i = 0; i < r.p.length; i += 2) { const q = move.get(vk(r.p[i], r.p[i + 1])); if (q) { r.p[i] = q[0]; r.p[i + 1] = q[1]; } }
  st.搬過去接上的端點 = [...move.values()].map(q => q[2]);
  for (const r of S.roads) {
    const parts = X.fresh(r.p); if (!parts.length) { dup++; continue; } if (parts.length > 1 || parts[0][0] > 0 || parts[0][1] < r.p.length / 2 - 1) cut++;
    for (const [a, b] of parts) {
      const p = r.p.slice(2 * a, 2 * b + 2), k0 = vk(p[0], p[1]), k1 = vk(p[p.length - 2], p[p.length - 1]); let pl = 0; for (let i = 2; i < p.length; i += 2) pl += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const joins = isEnd.has(k0) && isEnd.has(k1) || pl < 15 && (X.vtx.has(k0) || X.vtx.has(k1)); /* 區界上的短橋、接到原本路上的小短路（看起來像疊在一起）：一定要留，不然路會斷 */ if (!joins && X.onTop(p, o => Math.abs(o.c - r.c) <= 1)) { near++; continue; }
      const j = []; for (let v = a; v <= b; v++) { const x = r.p[2 * v], z = r.p[2 * v + 1]; let lj = -1; for (let k = 0; k < r.j.length; k += 2) if (r.j[k] === v) lj = r.j[k + 1];
        let q = oldJ(x, z); if (q < 0 && lj >= 0) { q = jOf.get(lj); if (q === undefined) q = M.junctions++; } if (q < 0 && (v === a || v === b)) q = M.junctions++; if (q >= 0) { j.push(v - a, q); if (lj >= 0) jOf.set(lj, q); } }
      const o = Object.assign({}, r, { p, j, n: nm(r.n) }); M.roads.push(o); added++;
    }
  }
  /* 路口編號是邊走邊給的：同一個節點先在新路、後在舊路出現的情況（jOf 換過）再統一一次 */
  Object.assign(st, { 道路: added, 重複: dup, 切開: cut, 疊在一起: near, 接上中壢的點: link });
  /* ---- 鐵路、水 ---- */
  for (const k of ['rails', 'waterL']) { const I = lineIndex(M[k]), add = []; for (const r of S[k]) for (const [a, b] of I.fresh(r.p)) { const p = r.p.slice(2 * a, 2 * b + 2); if (I.onTop(p, () => true)) continue; 
    let s = -1; const put2 = (i, j) => { if (j - i >= 1) add.push(Object.assign({}, r, { p: p.slice(2 * i, 2 * j + 2), n: nm(r.n) })); }; for (let i = 0; i < p.length / 2; i++) { if (deepIn(p[2 * i], p[2 * i + 1])) { if (s >= 0) put2(s, i - 1); s = -1; } else if (s < 0) s = i; } if (s >= 0) put2(s, p.length / 2 - 1); } M[k].push(...add); st[k] = add.length; }
  { const sp = samePoly(M.waterP.concat(M.land.filter(l => l.t === 15))), add = S.waterP.filter(w => !sp(w.p)).map(w => ({ p: w.p, n: nm(w.n) })), ok = add.filter(w => deepN(w.p) === 0); M.waterP.push(...ok); st.waterP = ok.length; st.壓到原有區的水面 = add.filter(w => !ok.includes(w)).map(w => (w.n >= 0 ? M.names[w.n] : '') + Math.round(area(w.p)) + 'm²'); }
  /* ---- 土地、建築：放在新的一段（M.more），編號接在後面 ---- */
  const allLand = M.land.concat(...M.more.map(o => o.land)), allB = M.bld.concat(...M.more.map(o => o.bld)), sl = samePoly(allLand), sb = samePoly(allB, true), bg = new Map();
  for (const b of allB) { const c = cen(b.p); cellsOf(c[0] - 40, c[1] - 40, c[0] + 40, c[1] + 40, k => put(bg, k, b)); }
  const sec = { id, land: S.land.filter(l => !sl(l.p) && deepN(l.p) < 0.3).map(l => ({ t: l.t, p: l.p, n: nm(l.n) })), bld: [], gr: [] };
  /* 原始資料裡有些房子的輪廓壓在馬路中間，車子會撞牆：沿著路邊把壓到的那一側切掉，剩太少就不要 */
  const rg = new Map(); M.roads.forEach((r, ri) => { if (r.c > 7 || r.tu || r.b || r.l > 0) return; for (let k = 2; k < r.p.length; k += 2) cellsOf(Math.min(r.p[k - 2], r.p[k]) - 3, Math.min(r.p[k - 1], r.p[k + 1]) - 3, Math.max(r.p[k - 2], r.p[k]) + 3, Math.max(r.p[k - 1], r.p[k + 1]) + 3, g => put(rg, g, [ri, k])); });
  let trim = 0, gone = 0;
  const offRoad = p0 => { let p = p0; const A0 = area(p0); for (let it = 0; it < 6; it++) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    const done = new Set(); let worst = 0, cut2 = null; cellsOf(x0, z0, x1, z1, g => { for (const [ri, k] of rg.get(g) || []) { const id2 = ri * 4096 + k; if (done.has(id2)) continue; done.add(id2); const q = M.roads[ri].p, ax = q[k - 2], az = q[k - 1], dx = q[k] - ax, dz = q[k + 1] - az, L = Math.hypot(dx, dz); if (L < 0.5) continue; const m = Math.ceil(L); let h = 0;
      for (let s = 0; s <= m; s++) { const x = ax + dx * s / m, z = az + dz * s / m; if (x < x0 - 1.5 || x > x1 + 1.5 || z < z0 - 1.5 || z > z1 + 1.5) continue; const nx = -dz / L * 1.4, nz = dx / L * 1.4; if (pip(p, x, z) || pip(p, x + nx, z + nz) || pip(p, x - nx, z - nz)) h++; }
      if (h > worst) { worst = h; cut2 = [ax, az, -dz / L, dx / L, Math.min(M.roads[ri].w, 9) / 2 + 0.4]; } } });
    if (!cut2) break; const [ax, az, nx, nz, w] = cut2, side = sg => { const o = []; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n, a = ((p[i] - ax) * nx + (p[i + 1] - az) * nz) * sg - w, b = ((p[j] - ax) * nx + (p[j + 1] - az) * nz) * sg - w; if (a >= 0) o.push(p[i], p[i + 1]); if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); o.push(+(p[i] + (p[j] - p[i]) * t).toFixed(1), +(p[i + 1] + (p[j + 1] - p[i + 1]) * t).toFixed(1)); } } return o; };
    const a = side(1), b = side(-1), aa = a.length > 5 ? area(a) : 0, ab = b.length > 5 ? area(b) : 0; p = aa > ab ? a : b; if (Math.max(aa, ab) < 24 || Math.max(aa, ab) < A0 * 0.25) { gone++; return null; } } if (p !== p0) trim++; return p; };
  for (const b of S.bld) { const c = cen(b.p); if (!inD(c[0], c[1]) || sb(b.p) || (bg.get(gk(c[0], c[1])) || []).some(o => pip(o.p, c[0], c[1]))) continue; const bp = offRoad(b.p); if (!bp) continue; const o = { p: bp, t: b.t, a: bp === b.p ? b.a : Math.round(area(bp)) }; if (b.h) o.h = b.h; if (b.m) o.m = 1; if (b.n !== undefined) o.n = nm(b.n); sec.bld.push(o); }
  M.more.push(sec); Object.assign(st, { 土地: sec.land.length, 建築: sec.bld.length, 切掉壓到馬路的: trim, 拿掉擋路的: gone });
  /* ---- 店家、站牌、紅綠燈 ---- */
  const pk = q => Math.round(q.x / 2) + ',' + Math.round(q.z / 2) + ',' + q.n, hasP = new Set(M.pois.map(pk)), hasB = new Set(M.buses.map(pk)); let np = 0, nb = 0, ns = 0;
  for (const q of S.pois) { if (!inD(q.x, q.z)) continue; const o = Object.assign({}, q, { n: nm(q.n) }); if (hasP.has(pk(o))) continue; M.pois.push(o); np++; }
  for (const q of S.buses) { if (!inD(q.x, q.z)) continue; const o = { x: q.x, z: q.z, n: nm(q.n) }; if (hasB.has(pk(o))) continue; M.buses.push(o); nb++; }
  { const has = new Set(); for (let i = 0; i < M.signals.length; i += 2) has.add(vk(M.signals[i], M.signals[i + 1])); for (let i = 0; i < S.signals.length; i += 2) if (!has.has(vk(S.signals[i], S.signals[i + 1]))) { M.signals.push(S.signals[i], S.signals[i + 1]); ns++; } }
  Object.assign(st, { 店家: np, 站牌: nb, 紅綠燈: ns });
  M.districts.push({ id, name, rings: S.boundary, c: center.length === 3 ? center : undefined });
  for (const b of S.boundary) for (let i = 0; i < b.length; i += 2) { M.bounds[0] = Math.min(M.bounds[0], b[i]); M.bounds[2] = Math.max(M.bounds[2], b[i]); M.bounds[1] = Math.min(M.bounds[1], b[i + 1]); M.bounds[3] = Math.max(M.bounds[3], b[i + 1]); }
  console.log(JSON.stringify(st));
}
/* ---- 檢查：路口座標一致、從原點附近出發走得到多少路 ---- */
{
  const J = []; let bad = 0; M.roads.forEach(r => { for (let k = 0; k < r.j.length; k += 2) { const x = r.p[2 * r.j[k]], z = r.p[2 * r.j[k] + 1], q = r.j[k + 1]; if (!J[q]) J[q] = { x, z, o: [] }; else if (Math.hypot(J[q].x - x, J[q].z - z) > 0.3) bad++; if (k) { const p = r.j[k - 1]; J[p].o.push(q); J[q].o.push(p); } } });
  const seen = new Set(); let s = -1, bd = 1e9; J.forEach((q, i) => { const d = q.x ** 2 + q.z ** 2; if (q.o.length > 2 && d < bd) { bd = d; s = i; } }); const st = [s]; seen.add(s); while (st.length) for (const o of J[st.pop()].o) if (!seen.has(o)) { seen.add(o); st.push(o); }
  const by = M.districts.map(d => { let n = 0, h = 0; J.forEach((q, i) => { if (d.rings.some(b => pip(b, q.x, q.z))) { n++; if (seen.has(i)) h++; } }); return d.name + ' ' + h + '/' + n; });
  console.log('路口 ' + M.junctions + '、座標對不上 ' + bad + '；從中壢車站走得到的路口：' + by.join('、')); if (bad) process.exit(2);
}
fs.writeFileSync(outFile, 'window.ZHONGLI_MAP = ' + JSON.stringify(M) + ';\n'); console.log('寫出 ' + outFile + ' ' + (fs.statSync(outFile).size / 1048576).toFixed(1) + ' MB');
