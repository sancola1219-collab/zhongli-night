'use strict';
/* 快艇碼頭：位置從水域資料自動算（不寫死），地圖擴大時（W.onRegion）有新的水才重算。
   一座碼頭＝岸邊的引道＋鋁合金棧橋＋浮動平台，快艇停在平台外側，船身跟岸邊平行。
   本地座標：a 沿著岸邊、o 往水裡（0＝岸邊線，負的在岸上）。人走得到的範圍、高度、圍籬開口都在這裡。 */
(function () {
const W = G.world; if (!W || !W.ready || !W.wUnits) return;
const { pip, near } = W.geo, CELL = W.CELL;
const DK = G.docks = { list: [], ms: 0, seen: -1 };
const PW = 2.4, PL = 10.4, GW = 1.5, RW = 1.7;          // 平台寬、長、棧橋寬、引道寬
const FREE = 0.46;                                       // 平台甲板離水面
DK.dim = { PW, PL, GW, RW, FREE };
const KINDS = { pond: 1, river: 1, canal: 0 };

/* ---------- 最寬的圓（polylabel 的做法：四叉格子，先看最有希望的） ---------- */
function edgeDist(p, x, z, lim) { let d = 1e18; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const q = near(x, z, p[j], p[j + 1], p[i], p[i + 1])[3]; if (q < d) { d = q; if (d < lim) break; } } return Math.sqrt(d); }
function widest(p, bb, min) {
  const w = bb[2] - bb[0], h = bb[3] - bb[1], s = Math.min(w, h); if (s < min * 2) return null;
  let best = { x: 0, z: 0, r: min }, ok = false; const q = [];
  const put = (x, z, hs) => { const ins = pip(p, x, z), d = edgeDist(p, x, z, -1), sd = ins ? d : -d; if (sd > best.r) { best = { x, z, r: sd }; ok = true; } const mx = sd + hs * 1.4143; if (mx > best.r + 2) q.push([x, z, hs, mx]); };
  const c0 = s / 2; for (let x = bb[0]; x < bb[2]; x += s) for (let z = bb[1]; z < bb[3]; z += s) put(x + c0, z + c0, c0);
  let n = 0; while (q.length && n++ < 260) { let b = 0; for (let i = 1; i < q.length; i++) if (q[i][3] > q[b][3]) b = i; const c = q.splice(b, 1)[0]; if (c[3] <= best.r + 2) continue; const k = c[2] / 2; put(c[0] - k, c[1] - k, k); put(c[0] + k, c[1] - k, k); put(c[0] - k, c[1] + k, k); put(c[0] + k, c[1] + k, k); }
  return ok ? best : null;
}
DK.widest = widest;

/* ---------- 岸邊取樣：每一點的位置、平滑過的往水裡的方向 ---------- */
function bankPts(u, step) {
  const p = u.p, n = p.length / 2, L = [0]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; L.push(L[i] + Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1])); }
  const T = L[n], at = s => { s = ((s % T) + T) % T; let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; } const j = (lo + 1) % n, t = (s - L[lo]) / ((L[lo + 1] - L[lo]) || 1); return [p[2 * lo] + (p[2 * j] - p[2 * lo]) * t, p[2 * lo + 1] + (p[2 * j + 1] - p[2 * lo + 1]) * t, lo]; };
  const out = []; for (let s = 0; s < T; s += step) { const q = at(s); if (u.seam && (u.seam.has ? u.seam.has(q[2]) : u.seam[q[2]])) continue; const a = at(s - 4), b = at(s + 4), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 4) continue; let nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (!pip(p, q[0] + nx * 3, q[1] + nz * 3)) { nx = -nx; nz = -nz; } out.push({ x: q[0], z: q[1], nx, nz, s }); }
  out.T = T; return out;
}
const wetSame = (x, z, wy) => { const u = W.waterUnitAt(x, z); return !!u && Math.abs(u.wy - wy) < 0.02 && u.kind !== 'drain'; };
const gangL = wy => wy < -1.8 ? 6.2 : wy < -1 ? 4.6 : 3.9;  // 水面越低，棧橋越長才不會太陡

/* 這一點放不放得下：平台、棧橋、停船的位置都要是水，離橋、階梯、爬梯、房子遠一點；岸上走得到馬路 */
function tryAt(u, b, lim) {
  const tx = b.nz, tz = -b.nx, Lg = gangL(u.wy), P = (a, o) => [b.x + tx * a + b.nx * o, b.z + tz * a + b.nz * o];
  const O1 = Lg + PW + 3.6, H = PL / 2 + 0.8;
  for (const a of [-H, -H / 2, 0, H / 2, H]) for (const o of [Lg - 1.1, Lg + PW, O1, O1 + 5]) { const q = P(a, o); if (!pip(u.p, q[0], q[1])) return null; }
  if (wetAnyLand(P)) return null;
  for (const [a, o] of [[0, 0.5], [-0.9, 1.6], [0.9, 1.6], [0, Lg / 2], [0, Lg + PW + 2], [-H, Lg], [H, Lg], [-H, O1], [H, O1]]) { const q = P(a, o); if (W.inCorr(q[0], q[1], 5)) return null; }
  if (u.kind !== 'pond') for (const o of [0, Lg + 1]) { const q = P(0, o); for (const s of W.wStairs) if ((s.cx - q[0]) ** 2 + (s.cz - q[1]) ** 2 < 160) return null; for (const l of W.wLadders) if ((l.x0 - q[0]) ** 2 + (l.z0 - q[1]) ** 2 < 130) return null; }
  // 往前、往後哪邊開得出去
  const run = d => { let k = 0; for (let s = 6; s <= 60; s += 4) { const q = P(d * s, Lg + PW + 1.8); if (!wetSame(q[0], q[1], u.wy)) break; k = s; } return k; };
  const rf = run(1), rb = run(-1), dir = rf >= rb ? 1 : -1; if (Math.max(rf, rb) < 18) return null;
  // 岸上的路：從岸邊直直走到最近的馬路邊，中間不能有房子、水
  const L0 = P(0, -1.5), e = W.nearestEdge(L0[0], L0[1], 80); if (!e) return null;
  if (e.d - 25 > lim) return null; const rd = W.roads[e.e.ri], cb = W.curbNear(L0[0], L0[1], 80), dx = cb.x - L0[0], dz = cb.z - L0[1], D = Math.hypot(dx, dz); if (D < 0.4 || D > 75) return null;
  const n = Math.ceil(D / 0.8); for (let i = 0; i <= n; i++) { const x = L0[0] + dx * i / n, z = L0[1] + dz * i / n; if (W.waterBlock(x, z, 0.75) && i > 1) return null; let hit = false; W.eachPoly(x - 1, z - 1, x + 1, z + 1, poly => { if (pip(poly, x, z)) { hit = true; return false; } for (let k = 0, m = poly.length, j = m - 2; k < m; j = k, k += 2) if (near(x, z, poly[j], poly[j + 1], poly[k], poly[k + 1])[3] < 0.81) { hit = true; return false; } }); if (hit) return null; }
  const l = W.landAt(L0[0], L0[1]), lt = l ? l.t : 0, bad = lt === 1 || lt === 3 || lt === 7 || lt === 17 ? 25 : 0, park = lt === 11 || lt === 5 ? -12 : 0;
  return { score: D + bad + park + (rd.c >= 8 ? 8 : 0) - Math.min(40, Math.max(rf, rb)) * 0.2, D, dir, cb, L0, lt, rn: rd.n, rc: rd.c, tx, tz, Lg };
}
function wetAnyLand(P) { for (const a of [-0.9, 0.9]) for (const o of [-0.5, -1.4]) { const q = P(a, o); if (W.wetAt(q[0], q[1])) return true; } return false; }

/* ---------- 哪些水要有碼頭 ----------
   先挑候選的水（很快，只看大小和位置），真正的碼頭位置等到玩家靠近、打開地圖，或背景慢慢算的時候才算（一個約幾毫秒）。 */
DK.scan = function () {
  const t0 = performance.now(), bb0 = W.bounds, cand = [];
  const inB = (x, z) => x > bb0[0] + 60 && x < bb0[2] - 60 && z > bb0[1] + 60 && z < bb0[3] - 60;
  for (const u of W.wUnits) {
    if (u.t !== 2 || !KINDS[u.kind] || !(u.area > 2800)) continue;
    if (u.kind === 'pond') { const w = widest(u.p, u.bb, 28); if (!w || !inB(w.x, w.z)) continue; const km = Math.hypot(w.x, w.z) / 1000; if (w.r < 50 && km > 3.3) continue; cand.push({ u, x: w.x, z: w.z, w: Math.round(w.r * 2), pr: w.r * 2 + Math.max(0, 200 - km * 55) }); }
    else { // 河：沿著其中一岸，大約每 1500 公尺一段，每段找一個
      const per = bankPts(u, 8), H = per.T / 2; if (per.length < 20) continue; const m = Math.max(1, Math.round(H / 1500));
      for (let k = 0; k < m; k++) { const a = H * k / m, b = H * (k + 1) / m, c = (b - a) * (m > 1 ? 0.22 : 0), pts = per.filter(q => q.s >= a + c && q.s <= b - c && inB(q.x, q.z)); if (pts.length < 4) continue; const q = pts[pts.length >> 1]; cand.push({ u, x: q.x, z: q.z, w: 0, pr: 1e4, pts }); }
    }
  }
  cand.sort((a, b) => b.pr - a.pr || a.x - b.x);
  const keep = [], old = new Map(DK.cand.map(c => [c.k, c]));
  for (const c of cand) { if (c.w && keep.some(o => o.w && (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < (560 + c.w / 2) ** 2)) continue; c.k = Math.round(c.x) + '_' + Math.round(c.z); const o = old.get(c.k); if (o) { c.done = o.done; c.dock = o.dock; } c.R = c.w ? Math.hypot(c.u.bb[2] - c.u.bb[0], c.u.bb[3] - c.u.bb[1]) / 2 + 60 : 900; keep.push(c); }
  DK.cand = keep; DK.list = keep.filter(c => c.dock).map(c => c.dock); DK.seen = W.wUnits.length; DK.ms = performance.now() - t0; return keep;
};
/* 算出這個候選的碼頭（算過就不再算） */
DK.resolve = function (c) {
  if (c.done) return c.dock; c.done = true; const u = c.u, per = c.pts || bankPts(u, 8), st = Math.max(1, Math.floor(per.length / 110)), bb0 = W.bounds; let best = null;
  for (let i = 0; i < per.length; i += st) { const b = per[i]; if (b.x < bb0[0] || b.x > bb0[2] || b.z < bb0[1] || b.z > bb0[3]) continue; const r = tryAt(u, b, best ? best[0].score : 1e9); if (r && (!best || r.score < best[0].score)) best = [r, b]; }
  if (!best) return null; const [r, b] = best;
  const d = { k: c.k, x: b.x, z: b.z, nx: b.nx, nz: b.nz, tx: r.tx, tz: r.tz, Lg: r.Lg, wy: u.wy, kind: u.kind, u, dir: r.dir, cb: { x: r.cb.x, z: r.cb.z, yaw: r.cb.yaw }, path: [r.L0[0], r.L0[1], r.cb.x, r.cb.z], n: u.n, w: c.w, D: r.D, lt: r.lt, rn: r.rn, rc: r.rc };
  d.deck = u.wy + FREE; c.dock = d; DK.list.push(d); DK.index(d); return d;
};
DK.all = function () { for (const c of DK.cand) DK.resolve(c); return DK.list; };
DK.cand = [];

/* ---------- 站得上去的範圍 ---------- */
const grid = new Map(), K = (x, z) => W.key(Math.floor(x / CELL), Math.floor(z / CELL));
DK.index = function (d) { // 登記在格子裡（碼頭＋引道），查詢很快
  const ks = new Set(), put = (x, z) => ks.add(K(x, z)); for (let a = -PL / 2 - 4; a <= PL / 2 + 4; a += 4) for (let o = -4; o <= d.Lg + PW + 8; o += 4) { const p = DK.pt(d, a, o); put(p[0], p[1]); }
  const [x0, z0, x1, z1] = d.path, L = Math.hypot(x1 - x0, z1 - z0); for (let t = 0; t <= L + 2; t += 2) for (const e of [-3, 0, 3]) { const ux = (x1 - x0) / (L || 1), uz = (z1 - z0) / (L || 1); put(x0 + ux * t - uz * e, z0 + uz * t + ux * e); }
  for (const k of ks) { let a = grid.get(k); if (!a) grid.set(k, a = []); if (!a.includes(d)) a.push(d); }
  d.name = DK.nameOf(d); d.ry = Math.atan2(d.nx, d.nz);
};
DK.nameOf = function (d) { const n = (W.name(d.n) || '').replace(/[（(].*$/, '').trim(), r = (W.name(d.rn) || '').replace(/(\d+巷.*|\d+弄.*)$/, ''), ar = W.districtAt ? (W.districtAt(d.x, d.z) || {}).name : ''; return (n || (r ? r : (ar || '中壢') + (d.kind === 'pond' ? '埤塘' : '河岸'))) + '碼頭'; };
DK.pt = (d, a, o) => [d.x + d.tx * a + d.nx * o, d.z + d.tz * a + d.nz * o];
DK.loc = (d, x, z) => { const ex = x - d.x, ez = z - d.z; return [ex * d.tx + ez * d.tz, ex * d.nx + ez * d.nz]; };
const onG = (d, a, o, m) => Math.abs(a) <= GW / 2 + m && o >= -1.5 && o <= d.Lg + 0.45 + m, onP = (d, a, o, m) => Math.abs(a) <= PL / 2 + m && o >= d.Lg - m && o <= d.Lg + PW + m;
/* 腳下是不是碼頭（m 往外多算幾公尺）：回傳 { d, a, o, y, pon（平台上） } */
DK.at = function (x, z, m) {
  const A = grid.get(K(x, z)); if (!A) return null; m = m || 0;
  for (const d of A) { const l = DK.loc(d, x, z); if (onP(d, l[0], l[1], m)) return { d, a: l[0], o: l[1], y: d.deck, pon: true }; if (onG(d, l[0], l[1], m)) return { d, a: l[0], o: l[1], y: gangY(d, l[1]), pon: false }; }
  return null;
};
const gangY = (d, o) => o < -0.25 ? 0.07 : o > d.Lg + 0.1 ? Math.max(d.deck, d.deck + 0.07 * (1 - (o - d.Lg - 0.1) / 0.35)) : U.lerp(0.09, d.deck + 0.07, (o + 0.25) / (d.Lg + 0.35)); DK.gangY = gangY;
/* 碼頭上擋路的東西（圓）：導樁、燈柱、救生圈架、工具箱 */
DK.posts = d => [[-PL / 2 + 0.3, d.Lg + 0.24, 0.13], [PL / 2 - 0.3, d.Lg + 0.24, 0.13], [-2.6, d.Lg + 0.2, 0.1], [2.6, d.Lg + 0.2, 0.1], [-3.75, d.Lg + 0.34, 0.34], [3.9, d.Lg + 0.3, 0.22]];
/* 把人留在碼頭上：離開邊緣就拉回來（要下水得按跳） */
DK.hold = function (p, r) {
  const A = grid.get(K(p.x, p.z)); if (!A) return null;
  for (const d of A) {
    const l = DK.loc(d, p.x, p.z); let a = l[0], o = l[1]; if (!(onP(d, a, o, 0.9) || (o > -1.5 && onG(d, a, o, 0.9)))) continue;
    if (o < 0.02 && !onG(d, a, o, 0)) continue;                                   // 還在岸上、不在棧橋口：照平常的規則
    const c = U.clamp, ga = c(a, -(GW / 2 - 0.3), GW / 2 - 0.3), go = c(o, -1.6, d.Lg + 0.5), pa = c(a, -PL / 2 + 0.24, PL / 2 - 0.24), po = c(o, d.Lg + 0.2, d.Lg + PW - 0.2);
    let na, no; const dg = (a - ga) ** 2 + (o - go) ** 2, dp = (a - pa) ** 2 + (o - po) ** 2; if (o < -0.3) { na = a; no = o; } else if (dp <= dg) { na = pa; no = po; } else { na = ga; no = go; }
    if (no > d.Lg) for (const q of DK.posts(d)) { const ex = na - q[0], ez = no - q[1], R0 = q[2] + r * 0.7, m = Math.hypot(ex, ez); if (m < R0) { const k = R0 / (m || 1); na = c(q[0] + (m ? ex : 1) * k, -PL / 2 + 0.24, PL / 2 - 0.24); no = c(q[1] + (m ? ez : 1) * k, d.Lg + 0.2, d.Lg + PW - 0.2); } }
    const mv = Math.abs(na - a) + Math.abs(no - o) > 1e-4; if (mv) { const q = DK.pt(d, na, no); p.x = q[0]; p.z = q[1]; } return { hit: mv ? { x: 0, z: 0 } : null, d };
  }
  return null;
};
const c0 = W.collide, g0 = W.groundY, s0 = W.stairGap;
W.collide = function (p, r) { if (r < 0.6) { const h = DK.hold(p, r); if (h) return h.hit; } return c0.call(this, p, r); };
W.groundY = function (x, z) { const q = DK.at(x, z); return q ? q.y : g0.apply(this, arguments); };
/* 圍籬在棧橋口留開口（cityb.js 蓋岸邊的時候會問）；問到還沒算的水就先算出它的碼頭，所以不管從哪裡過來，圍籬都對 */
W.stairGap = function (x, z) { DK.need(x, z); const A = grid.get(K(x, z)); if (A) for (const d of A) { const l = DK.loc(d, x, z); if (Math.abs(l[0]) < GW / 2 + 0.62 && Math.abs(l[1]) < 1.3) return true; } return s0.apply(this, arguments); };
DK.need = function (x, z) { if (!DK.left) return; for (const c of DK.cand) if (!c.done && Math.abs(c.x - x) < c.R && Math.abs(c.z - z) < c.R) DK.resolve(c); DK.left = DK.cand.some(c => !c.done); };
/* 引道：從碼頭口到馬路邊；蓋圍牆、種樹、放雜物的時候要讓開（scenery.js、cityb.js 會問） */
W.dockPath = function (x, z, m) {
  const A = grid.get(K(x, z)); if (!A) return false; m = (m || 0) + RW / 2;
  for (const d of A) { const q = near(x, z, d.path[0], d.path[1], d.path[2], d.path[3]); if (q[3] < m * m) return true; const l = DK.loc(d, x, z); if (Math.abs(l[0]) < 2.6 + m - RW / 2 && l[1] > -2.8 && l[1] < 0.5) return true; }
  return false;
};
DK.nearest = function (x, z, fn) { let b = null, bd = 1e18; for (const d of DK.list) { if (fn && !fn(d)) continue; const q = (d.x - x) ** 2 + (d.z - z) ** 2; if (q < bd) { bd = q; b = d; } } return b && { d: b, m: Math.sqrt(bd) }; };
/* 船停的位置（平台外側，船身跟岸邊平行）：中心、方向 */
DK.berth = d => { const p = DK.pt(d, 0.35 * d.dir, d.Lg + PW + 1.42); return { x: p[0], z: p[1], yaw: Math.atan2(d.tx * d.dir, d.tz * d.dir) }; };
/* 站在平台上、船邊的位置 */
DK.side = d => { const p = DK.pt(d, 0.1 * d.dir, d.Lg + PW - 0.45); return { x: p[0], z: p[1], yaw: Math.atan2(d.nx, d.nz) }; };
DK.rescan = function () { if (W.wUnits.length !== DK.seen) { DK.scan(); DK.left = true; } };
W.onRegion && W.onRegion.push(() => DK.rescan()); // 地圖擴大：有新的水才重算，已經算好的碼頭不動
/* ================= 碼頭的模型（本地座標：x＝沿岸 a、z＝往水裡 o、y 是真正的高度） ================= */
const BM = G.boatMdl, rgb = Batch.rgb, PI = Math.PI, TAU = PI * 2, lp = (a, b, t) => a + (b - a) * t;
const rnd = (i, s) => W.hash(i, s);
DK.geo = function (d, Q) {
  const { sf, rb, pipe, foil, lathe, pb } = BM, b = new Batch(), glow = new Batch(), pool = new Batch(), seed = Math.abs(Math.round(d.x * 7 + d.z * 13)), dk = d.deck, wy = d.wy, Lg = d.Lg, O0 = Lg, O1 = Lg + PW, H = PL / 2;
  const ALU = 0xaeb4b7, GAL = 0x8f979b, DK_ = 0x1b1f22;
  // 浮箱（半泡在水裡）
  pb(b, 'plastic'); const nf = 5; for (let i = 0; i < nf; i++) rb(b, lp(-H + 1.05, H - 1.05, i / (nf - 1)), wy + 0.04, (O0 + O1) / 2, 0.92, 0.26, PW / 2 - 0.14, 0.16, 0x22323c, Q ? 24 : 12, Q ? 8 : 5);
  // 鋁框、橡膠護舷（半圓，整圈）
  pb(b, 'alu'); for (const [cx, cz, w, l] of [[0, O0 + 0.05, PL, 0.1], [0, O1 - 0.05, PL, 0.1], [-H + 0.05, (O0 + O1) / 2, 0.1, PW - 0.2], [H - 0.05, (O0 + O1) / 2, 0.1, PW - 0.2]]) b.box(cx, dk - 0.09, cz, w, 0.19, l, { color: ALU, bottom: true });
  pb(b, 'rubber'); { const L = [[-H, O0], [-H, O1], [H, O1], [H, O0]], half = (p, q, nx, nz) => { const rows = []; for (const t of [0, 1]) { const r = []; for (let j = 0; j <= 6; j++) { const a = -PI / 2 + PI * j / 6; r.push([lp(p[0], q[0], t) + nx * Math.cos(a) * 0.055, dk - 0.1 + Math.sin(a) * 0.07, lp(p[1], q[1], t) + nz * Math.cos(a) * 0.055]); } rows.push(r); } sf(b, rows, { color: 0x121314 }, [0, dk - 0.1, (O0 + O1) / 2]); }; half(L[0], L[1], -1, 0); half(L[1], L[2], 0, 1); half(L[2], L[3], 1, 0); for (const c of [L[1], L[2]]) b.ell(c[0], dk - 0.1, c[1], 0.06, 0.07, 0.06, { color: 0x121314, w: 8, h: 6 }); }
  // 甲板：一條一條的木塑板，顏色深淺不一、有縫和螺絲
  { const n = Q ? 69 : 35, w = (PL - 0.2) / n, gap = Q ? 0.007 : 0.01; pb(b, 'rubber'); b.plane(-H + 0.1, O0 + 0.1, H - 0.1, O1 - 0.1, dk - 0.012, 0x15120f);
    for (let i = 0; i < n; i++) { const x = -H + 0.1 + (i + 0.5) * w, k = rnd(seed + i, 5), c = [0x8d7459, 0x99805f, 0x85705a, 0xa08868, 0x7d6a55][Math.floor(k * 5)], y = dk + (rnd(seed + i, 9) - 0.5) * 0.003; pb(b, 'wood'); b.plane(x - w / 2 + gap / 2, O0 + 0.1, x + w / 2 - gap / 2, O1 - 0.1, y, c); if (Q) { pb(b, 'alu'); for (const z of [O0 + 0.2, (O0 + O1) / 2, O1 - 0.2]) b.disc(x, y + 0.002, z, 0.007, 5, { color: 0x6b6f70 }); } } }
  // 導樁：鍍鋅鋼管、白色尖帽、套環
  for (const a of [-H + 0.3, H - 0.3]) { const z = O0 + 0.24; pb(b, 'alu'); b.cyl(a, (dk + 1.75 + wy - 1.7) / 2, z, 0.1, 0.1, dk + 1.75 - wy + 1.7, Q ? 18 : 10, { color: GAL, caps: false }); pb(b, 'gel'); lathe(b, 'y', [a, dk + 1.74, z], [[0, 0.115], [0.04, 0.115], [0.2, 0.01], [0.201, 0]], 0xf1f2ef, Q ? 18 : 10); pb(b, 'gloss'); lathe(b, 'y', [a, dk + 1.3, z], [[0, 0.102], [0.14, 0.102]], 0xe2541b, Q ? 18 : 10); pb(b, 'gun'); lathe(b, 'y', [a, dk, z], [[0, 0.15], [0.02, 0.155], [0.06, 0.155], [0.075, 0.104]], 0x3b4246, Q ? 18 : 10); pb(b, 'cloth'); b.cyl(a, wy + 0.06, z, 0.102, 0.102, 0.16, Q ? 18 : 10, { color: 0x4a5340, caps: false }); }
  // 繫船柱（蘑菇形鑄鐵，頂面黃色）
  DK.bollards = [-3.2, 3.2]; for (const a of [-3.2, -1.0, 3.2]) { const z = O1 - 0.24; pb(b, 'gun'); lathe(b, 'y', [a, dk, z], [[0, 0.11], [0.015, 0.11], [0.025, 0.07], [0.12, 0.052], [0.17, 0.06], [0.2, 0.092], [0.235, 0.096]], 0x24292c, Q ? 18 : 10); pb(b, 'gloss'); lathe(b, 'y', [a, dk, z], [[0.235, 0.096], [0.262, 0.07], [0.27, 0]], 0xe0b21f, Q ? 18 : 10); }
  // 護舷球（掛在平台外側，船靠著）
  for (const a of [-1.9, 0.4, 2.3]) { pb(b, 'gel'); lathe(b, 'y', [a, wy + 0.02, O1 + 0.14], [[0, 0.02], [0.03, 0.075], [0.08, 0.1], [0.38, 0.1], [0.43, 0.075], [0.46, 0.028]], 0xe9ebe8, Q ? 16 : 9); pb(b, 'gloss'); lathe(b, 'y', [a, wy + 0.02, O1 + 0.14], [[0.36, 0.1015], [0.4, 0.095]], 0x24508a, Q ? 16 : 9); pb(b, 'cloth'); pipe(b, [[a, wy + 0.47, O1 + 0.14], [a, dk + 0.03, O1 + 0.06], [a, dk + 0.012, O1 - 0.06]], 0.008, 0xe9e4d6, 5); }
  // 燈柱：彎頭燈（晚上會亮，甲板上有一圈光）
  for (const a of [-2.6, 2.6]) { const z = O0 + 0.2; pb(b, 'gun'); lathe(b, 'y', [a, dk, z], [[0, 0.09], [0.02, 0.09], [0.03, 0.05], [0.3, 0.042]], 0x2c3236, Q ? 14 : 8); pipe(b, [[a, dk + 0.28, z], [a, dk + 2.2, z], [a, dk + 2.5, z + 0.06], [a, dk + 2.66, z + 0.24], [a, dk + 2.66, z + 0.46], [a, dk + 2.58, z + 0.56]], t => 0.036 - 0.014 * t, 0x2c3236, Q ? 10 : 6); lathe(b, 'y', [a, dk + 2.38, z + 0.58], [[0, 0.17], [0.03, 0.165], [0.1, 0.1], [0.16, 0.05], [0.2, 0.0]], 0x2c3236, Q ? 16 : 9); glow.ell(a, dk + 2.375, z + 0.58, 0.085, 0.07, 0.085, { color: 0xffdf9a, w: Q ? 12 : 8, h: 8 }); poolQ(pool, a, dk + 0.012, z + 0.75, 2.1, 0xffc878); poolQ(pool, a, wy + 0.03, O1 + 1.6, 1.7, 0x7a6038); }
  // 救生圈架
  { const a = -3.75, z = O0 + 0.3; pb(b, 'gel'); for (const s of [-0.2, 0.2]) b.tube([a + s, dk, z], [a + s, dk + 1.25, z], 0.022, 0.022, 8, { color: 0xf2f3f0 }); b.box(a, dk + 1.3, z, 0.6, 0.035, 0.34, { color: 0xd8452a, bottom: true }); b.box(a, dk + 0.8, z - 0.02, 0.5, 0.8, 0.025, { color: 0xf2f3f0 }); const n = Q ? 28 : 16, R = 0.25, r = 0.062, rows = []; for (let i = 0; i <= n; i++) { const t = i / n * TAU, row = []; for (let j = 0; j <= 8; j++) { const u = j / 8 * TAU; row.push([a + Math.cos(t) * (R + Math.cos(u) * r), dk + 0.82 + Math.sin(t) * (R + Math.cos(u) * r), z + 0.07 + Math.sin(u) * r * 0.8]); } rows.push(row); } const t0 = ((rows.length - 1) >> 1) / n * TAU; pb(b, 'gel'); sf(b, rows, { wrap: true, color: i => (i * 4 / n) % 1 < 0.28 ? 0xf4f4f0 : 0xe0401f }, [a + Math.cos(t0) * R, dk + 0.82 + Math.sin(t0) * R, z + 0.07]); if (Q) { pb(b, 'cloth'); for (let k = 0; k < 4; k++) { const p = []; for (let i = 0; i <= 8; i++) { const t = (k + i / 8) * PI / 2 + 0.16 * PI, rr = R + r + 0.012 + 0.03 * Math.sin(i / 8 * PI); p.push([a + Math.cos(t) * rr, dk + 0.82 + Math.sin(t) * rr, z + 0.07]); } pipe(b, p, 0.007, 0xe9e4d6, 5); } } }
  // 岸電箱（水電座）
  { const a = 3.9, z = O0 + 0.3; pb(b, 'gel'); rb(b, a, dk + 0.48, z, 0.14, 0.48, 0.12, 0.25, 0xe8ebea, Q ? 20 : 10, 8); pb(b, 'plastic'); rb(b, a, dk + 0.98, z, 0.155, 0.045, 0.135, 0.4, 0x1f5f8a, Q ? 20 : 10, 6); rb(b, a, dk + 0.68, z + 0.115, 0.09, 0.09, 0.02, 0.3, 0x23282b, 12, 6); pb(b, 'gloss'); for (const s of [-0.04, 0.04]) b.ell(a + s, dk + 0.68, z + 0.137, 0.022, 0.022, 0.01, { color: 0x2f74b5, w: 10, h: 6 }); glow.box(a, dk + 0.9, z + 0.121, 0.16, 0.03, 0.004, { color: 0xbfe6ff }); if (Q) { pb(b, 'rubber'); const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * TAU * 2.5; p.push([a + 0.19 + 0.01 * Math.sin(t * 0.5), dk + 0.42 + Math.sin(t) * 0.13, z + Math.cos(t) * 0.13]); } pipe(b, p, 0.011, 0x1d6b3a, 6); } }
  // 下水用的扶梯（平台兩端）
  for (const s of [-1, 1]) { const x = s * (H + 0.07), z = O1 - 0.7; pb(b, 'chrome'); for (const e of [-0.2, 0.2]) pipe(b, [[s * (H - 0.35), dk, z + e], [s * (H - 0.35), dk + 0.6, z + e], [s * (H - 0.25), dk + 0.72, z + e], [s * (H - 0.05), dk + 0.7, z + e], [x, dk + 0.5, z + e], [x, wy - 0.9, z + e]], 0.017, 0xd2d7da, Q ? 8 : 6); for (const y of [dk - 0.2, wy + 0.02, wy - 0.26, wy - 0.54]) b.tube([x, y, z - 0.2], [x, y, z + 0.2], 0.014, 0.014, 6, { color: 0xd2d7da, round: false }); }
  // 棧橋：斜的走道（防滑條）、兩邊桁架扶手
  { const y = o => gangY(d, o) - 0.012, a1 = GW / 2, oA = -0.28, oB = Lg + 0.42; pb(b, 'alu'); const n = Q ? 20 : 10; for (let i = 0; i < n; i++) { const u = lp(oA, oB, i / n), v = lp(oA, oB, (i + 1) / n), g = 0.006; b.quad([-a1, y(u), u + g], [-a1, y(v), v - g], [a1, y(v), v - g], [a1, y(u), u + g], [0, 1, 0], undefined, rgb(i % 2 ? 0x9aa1a5 : 0xa3aaae)); }
    pb(b, 'skid'); for (let o = oA + 0.15; o < oB; o += Q ? 0.16 : 0.32) b.box(0, y(o) + 0.007, o, GW - 0.2, 0.012, 0.03, { color: 0x54595c });
    for (const s of [-1, 1]) { const x = s * (a1 + 0.02), P = (o, h) => [x, y(o) + h, o]; pb(b, 'alu'); pipe(b, [P(oA, -0.08), P(Lg + 0.05, -0.08)], 0.045, ALU, Q ? 10 : 6); pipe(b, [P(oA - 0.02, 0.0), P(oA - 0.02, 0.92), P(oA + 0.1, 1.02), P(Lg - 0.1, 1.02), P(Lg + 0.02, 0.94), P(Lg + 0.02, 0.0)], 0.024, 0xc9ced1, Q ? 10 : 6); pipe(b, [P(oA, 0.52), P(Lg, 0.52)], 0.014, 0xc9ced1, 6); const m = Math.max(3, Math.round((Lg - oA) / 0.95)); for (let i = 0; i <= m; i++) { const o = lp(oA, Lg, i / m); if (i && i < m) b.tube(P(o, 0), P(o, 1.02), 0.016, 0.016, 6, { color: 0xc9ced1, round: false }); if (Q && i < m) { const o2 = lp(oA, Lg, (i + 1) / m); b.tube(P(i % 2 ? o2 : o, 0.02), P(i % 2 ? o : o2, 0.52), 0.01, 0.01, 5, { color: 0xb5bbbf, round: false }); } } }
    // 岸上的橋台（水泥）、下面的滾輪
    pb(b, 'skid'); b.box(0, 0.02, -0.75, 2.5, 0.1, 1.5, { color: 0xaaa79d }); b.box(0, (0.03 + wy - 0.6) / 2, 0.1, 2.1, 0.03 - wy + 0.6, 0.4, { color: 0x9b988e }); pb(b, 'rubber'); for (const s of [-1, 1]) b.tube([s * 0.55 - 0.04, dk + 0.045, Lg + 0.3], [s * 0.55 + 0.04, dk + 0.045, Lg + 0.3], 0.045, 0.045, 12, { color: 0x1a1b1c }); pb(b, 'gloss'); for (let i = 0; i < 6; i++) b.box(lp(-0.62, 0.62, i / 5), 0.0745, -0.34, 0.14, 0.004, 0.1, { color: i % 2 ? 0x1d1d1d : 0xe6b91e }); }
  // 告示牌的架子（牌面的字另外貼）
  { const x = SGN.a, z = SGN.o; pb(b, 'wood'); for (const s of [-0.82, 0.82]) { b.box(x + s, 1.05, z, 0.1, 2.1, 0.1, { color: 0x5b4330 }); pb(b, 'gun'); b.box(x + s, 0.1, z, 0.13, 0.16, 0.13, { color: 0x33383b }); pb(b, 'wood'); } rb(b, x, 1.5, z, 0.78, 0.5, 0.03, 0.12, 0x6b5039, Q ? 24 : 12, 8); for (const s of [-1, 1]) { const A = [x - 0.98, 2.1, z + s * 0.26], B = [x + 0.98, 2.1, z + s * 0.26], C = [x + 0.98, 2.28, z], D = [x - 0.98, 2.28, z], N = [0, 0.82, s * 0.57]; pb(b, 'paint'); if (s > 0) { b.quad(A, B, C, D, N, undefined, rgb(0x21465f)); b.quad([A[0], 2.08, A[2]], [D[0], 2.26, D[2]], [C[0], 2.26, C[2]], [B[0], 2.08, B[2]], [0, -1, 0], undefined, rgb(0x2e2a26)); } else { b.quad(B, A, D, C, N, undefined, rgb(0x21465f)); b.quad([B[0], 2.08, B[2]], [C[0], 2.26, C[2]], [D[0], 2.26, D[2]], [A[0], 2.08, A[2]], [0, -1, 0], undefined, rgb(0x2e2a26)); } } glow.box(x, 2.06, z - 0.12, 1.2, 0.03, 0.05, { color: 0xfff0cc, bottom: true }); poolQ(pool, x, 0.1, z - 0.9, 1.5, 0xc9a060); }
  // 引道：石板一塊一塊鋪到馬路邊，兩旁有矮燈
  { const A = DK.loc(d, d.path[0], d.path[1]), B = DK.loc(d, d.path[2], d.path[3]), L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / (L || 1), uz = (B[1] - A[1]) / (L || 1), px = -uz, pz = ux; const st = Q ? 0.56 : 1.0, n = Math.floor(L / st), at = (t, e) => [A[0] + ux * t + px * e, A[1] + uz * t + pz * e];
    for (let i = 0; i <= n; i++) { const t0 = i * st, t1 = Math.min(L, t0 + st); if (t1 - t0 < 0.1) continue; const mid = at((t0 + t1) / 2, 0), w = DK.pt(d, mid[0], mid[1]), gy = g0(w[0], w[1]); if (gy > 0.1 || W.onRoad(w[0], w[1])) continue; const cut = (i % 2 ? [-1, -0.28, 0.42, 1] : [-1, -0.45, 0.24, 1]).map(v => v * RW / 2); for (let k = 0; k < 3; k++) { const g = 0.014, y = 0.062 + rnd(seed + i * 3 + k, 3) * 0.012, c = [0x9c978b, 0xa8a296, 0x8f8a80, 0xb0aa9c][Math.floor(rnd(seed + i * 3 + k, 7) * 4)], a = at(t0 + g, cut[k] + g), e = at(t1 - g, cut[k] + g), f = at(t1 - g, cut[k + 1] - g), h = at(t0 + g, cut[k + 1] - g), P = (q, yy) => [q[0], yy, q[1]]; pb(b, 'skid'); b.fan3(P(a, y), P(e, y), P(f, y), [0, 1, 0], rgb(c)); b.fan3(P(a, y), P(f, y), P(h, y), [0, 1, 0], rgb(c)); if (Q) for (const [q, r] of [[a, h], [f, e], [h, f], [e, a]]) { const nx = r[1] - q[1], nz = q[0] - r[0], l = Math.hypot(nx, nz) || 1; b.fan3(P(q, y), P(r, y), P(r, 0), [-nx / l, 0, -nz / l], rgb(0x77736a)); b.fan3(P(q, y), P(r, 0), P(q, 0), [-nx / l, 0, -nz / l], rgb(0x77736a)); } } }
    for (let t = 3, k = 0; t < L - 1.2; t += 5, k++) { const q = at(t, (k % 2 ? 1 : -1) * (RW / 2 + 0.22)), w = DK.pt(d, q[0], q[1]); if (W.onRoad(w[0], w[1])) continue; pb(b, 'gun'); b.cyl(q[0], 0.25, q[1], 0.045, 0.04, 0.5, Q ? 12 : 7, { color: 0x2c3236 }); glow.cyl(q[0], 0.53, q[1], 0.038, 0.038, 0.07, Q ? 12 : 7, { color: 0xffe2a8 }); pb(b, 'gun'); lathe(b, 'y', [q[0], 0.565, q[1]], [[0, 0.06], [0.015, 0.058], [0.035, 0]], 0x2c3236, Q ? 12 : 7); poolQ(pool, q[0], 0.1, q[1], 1.0, 0xb08850); } }
  return { b: b.geo(), glow: glow.geo(), pool: pool.geo() };
};
const SGN = { a: 1.95, o: -1.15 };
function poolQ(b, x, y, z, r, c) { b.quad([x - r, y, z + r], [x + r, y, z + r], [x + r, y, z - r], [x - r, y, z - r], [0, 1, 0], [0, 0, 1, 1], rgb(c)); }
/* 纜繩：船停著的時候綁在繫船柱上（船開走就收起來） */
DK.ropeGeo = function (d) {
  const b = new Batch(), B = G.boatMdl, Z = d.deck, o1 = d.Lg + PW, dir = d.dir; B.pb(b, 'cloth');
  const line = (A, C, sag) => { const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12; p.push([lp(A[0], C[0], t), lp(A[1], C[1], t) - sag * Math.sin(t * PI), lp(A[2], C[2], t)]); } B.pipe(b, p, 0.011, 0xe6dcc2, 6); };
  for (const [a, z] of [[3.2, 2.35], [-3.2, -2.86]]) { const A = a * dir, bx = 0.35 * dir + z * dir, hb = B.beam(B.tOf(z)) - 0.13, C = [bx, d.wy + B.deckY(B.tOf(z), hb) + 0.035, o1 + 1.42 - hb]; line([A, Z + 0.15, o1 - 0.24], C, 0.07); const w = []; for (let i = 0; i <= 22; i++) { const t = i / 22 * TAU * 2.2; w.push([A + Math.cos(t) * 0.066, Z + 0.1 + i * 0.0035, o1 - 0.24 + Math.sin(t) * 0.066]); } B.pipe(b, w, 0.011, 0xe6dcc2, 6); }
  return b.geo();
};
/* 告示牌的字 */
DK.signTex = function (d) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 480; const x = c.getContext('2d'), F = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
  const g = x.createLinearGradient(0, 0, 0, 480); g.addColorStop(0, '#12507a'); g.addColorStop(1, '#0b3553'); x.fillStyle = g; x.fillRect(0, 0, 768, 480); x.strokeStyle = '#f2f5f4'; x.lineWidth = 8; x.strokeRect(16, 16, 736, 448);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let fs = 78; x.font = '900 ' + fs + 'px ' + F; while (x.measureText(d.name).width > 660 && fs > 34) { fs -= 4; x.font = '900 ' + fs + 'px ' + F; } x.fillText(d.name, 384, 92);
  x.font = '700 30px ' + F; x.fillStyle = '#bfe3f5'; x.fillText('快艇停靠處　SPEEDBOAT PIER', 384, 160);
  x.save(); x.translate(160, 300); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(-96, -6); x.quadraticCurveTo(-30, 2, 104, -34); x.quadraticCurveTo(80, 40, 20, 44); x.lineTo(-84, 44); x.closePath(); x.fill(); x.beginPath(); x.moveTo(-30, -8); x.lineTo(2, -48); x.lineTo(26, -50); x.lineTo(34, -20); x.closePath(); x.fill(); x.strokeStyle = '#7fd0f5'; x.lineWidth = 9; x.lineCap = 'round'; for (const y of [66, 88]) { x.beginPath(); for (let i = -104; i <= 104; i += 4) x[i === -104 ? 'moveTo' : 'lineTo'](i, y + Math.sin(i / 15) * 6); x.stroke(); } x.restore();
  x.textAlign = 'left'; x.font = '700 33px ' + F; x.fillStyle = '#ffffff'; ['水深危險，請穿救生衣', '靠岸請減速、綁好纜繩', '禁止跳水、釣魚'].forEach((t, i) => { x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(318, 252 + i * 56, 8, 0, 7); x.fill(); x.fillStyle = '#ffffff'; x.fillText(t, 340, 254 + i * 56); });
  x.textAlign = 'center'; x.font = '600 22px ' + F; x.fillStyle = '#9cc6dc'; x.fillText('水面高度 ' + d.wy.toFixed(1) + ' 公尺' + (d.w ? '　水域最寬 ' + d.w + ' 公尺' : '') + '　緊急電話 119', 384, 434);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
};
DK.SGN = SGN;
DK.scan(); DK.left = true;
})();
