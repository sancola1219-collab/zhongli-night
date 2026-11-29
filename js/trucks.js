'use strict';
/* 大型車：市區公車、砂石車、油罐車、聯結車（平頭牽引車頭＋40 呎貨櫃拖車）。
   這裡只有「長相」：模型（近看的細緻版、遠處的簡化版、玻璃、駕駛）、大車專用的輪胎、車頂能站的高度、柴油引擎聲、公車的車門與 LED 路線看板。
   做法是把 G.models 原本的 vehGeo / glassGeo / driverGeo / vehInfo / carTop / updateWheels 包一層：遇到大車就用這裡的，其他車照舊。
   車子怎麼開（車流、轉彎、停靠站牌、拖車跟著轉、碰撞）在 entities.js。
   外觀全部是原創：沒有任何真實客運、貨運公司的塗裝或標誌。 */
(function () {
const MD = G.models, H2 = Math.PI / 2;
const PAINT = [0.32, 0.5, 0], GLOSS = [0.16, 0.5, 0], PLASTIC = [0.8, 0.02, 0], CHROME = [0.16, 1, 0], MATTE = [0.95, 0, 0], STEEL = [0.45, 0.8, 0], ALU = [0.26, 0.92, 0], RUBBER = [0.92, 0, 0], GLASSP = [0.06, 0.9, 0];
const P = (b, a) => b.pbr(a[0], a[1], a[2]);
const BLACK = 0x0b0b0c, DARK = 0x1b1c1f, CHROMEC = 0xd8dade, GLASSC = 0x1a242e, AMBER = 0xff9a2a, RED = 0xc81414, WHITE = 0xecedea;
function shade(c, k) { const r = Math.min(255, Math.round((c >> 16 & 255) * k)), g = Math.min(255, Math.round((c >> 8 & 255) * k)), bl = Math.min(255, Math.round((c & 255) * k)); return (r << 16) | (g << 8) | bl; }
const cache = new Map();
function cg(key, fn) { let g = cache.get(key); if (!g) { const b = new Batch(); fn(b); g = b.geo(); cache.set(key, g); } return g; }
const rgb = h => Batch.rgb(h);

/* ================= 圓角箱殼 =================
   截面是四角倒圓的矩形，沿 z（車頭為 +z）拉長；前、後兩面各是一張格子面，可以挖窗。
   前後面的四周再倒一圈圓角，整個殼看起來是一塊鈑金，不會有方塊感。
   S.col(part, c) 決定每一格：數字＝顏色、[顏色, 材質]、'G'＝玻璃、null＝開口（車門）。
   part：'S' 側面一圈（c.tag：'L' 左側 +x、'R' 右側 -x、'T' 車頂、'B' 車底、'C' 圓角）、'F' 前面、'K' 後面。
   mode：'body' 近看、'lod' 遠處（玻璃直接畫成深色、不做內襯）、'glass' 只輸出玻璃格。 */
function shell(b, S, mode) {
  const hw = S.hw, y0 = S.y0, y1 = S.y1, rT = S.rT, rB = S.rB, nA = mode === 'lod' ? 2 : 3, nE = mode === 'lod' ? 1 : 3, th = S.t || 0.045;
  const fF = S.fF || (() => 0), fB = S.fB || (() => 0), reF = S.reF, reB = S.reB, arches = S.arches || [];
  const half = [], add = (x, y, nx, ny, tag) => half.push({ x, y, nx, ny, tag });
  const xsT = S.xs.filter(x => x > 1e-4 && x < hw - rT - 1e-4), xsB = S.xs.filter(x => x > 1e-4 && x < hw - rB - 1e-4);
  add(0, y1, 0, 1, 'T'); for (const x of xsT) add(x, y1, 0, 1, 'T'); add(hw - rT, y1, 0, 1, 'T');
  for (let k = 1; k < nA; k++) { const a = k / nA * H2; add(hw - rT + rT * Math.sin(a), y1 - rT + rT * Math.cos(a), Math.sin(a), Math.cos(a), 'C'); }
  add(hw, y1 - rT, 1, 0, 'L'); for (let k = S.ys.length - 1; k >= 0; k--) { const y = S.ys[k]; if (y < y1 - rT - 1e-4 && y > y0 + rB + 1e-4) add(hw, y, 1, 0, 'L'); } add(hw, y0 + rB, 1, 0, 'L');
  for (let k = 1; k < nA; k++) { const a = k / nA * H2; add(hw - rB + rB * Math.cos(a), y0 + rB - rB * Math.sin(a), Math.cos(a), -Math.sin(a), 'C'); }
  add(hw - rB, y0, 0, -1, 'B'); for (let k = xsB.length - 1; k >= 0; k--) add(xsB[k], y0, 0, -1, 'B'); add(0, y0, 0, -1, 'B');
  const ring = half.slice(); for (let k = half.length - 2; k >= 0; k--) { const h = half[k]; ring.push({ x: -h.x, y: h.y, nx: -h.nx, ny: h.ny, tag: h.tag === 'L' ? 'R' : h.tag }); }
  const sec = (d, zfn) => ring.map(p => ({ x: p.x - p.nx * d, y: p.y - p.ny * d, z: zfn(p), p }));
  const archAt = (pts, z) => { // 輪拱：側板下緣沿著圓弧往上收，往內接輪拱內襯
    for (const A of arches) {
      const dz = z - A.z; if (Math.abs(dz) >= A.R) continue; const yA = A.yc + Math.sqrt(A.R * A.R - dz * dz);
      for (const q of pts) { if (q.y >= yA || Math.abs(q.x) < A.xi - 1e-4) continue; if (q.p.tag === 'L' || q.p.tag === 'R') q.y = yA; else { q.x = Math.sign(q.x) * A.xi; q.y = yA; } q.well = true; }
    }
    return pts;
  };
  const rows = [];
  for (let k = nE; k >= 0; k--) { const u = k / nE * H2, d = reB * (1 - Math.cos(u)), dz = reB * (1 - Math.sin(u)); rows.push(sec(d, p => S.zb + fB(p.x, p.y) + dz)); }
  const st = S.zs.slice(); for (const A of arches) { const n = mode === 'lod' ? 6 : 12; for (let k = 0; k <= n; k++) st.push(A.z - A.R * Math.cos(k / n * Math.PI) * 0.9999); st.push(A.z - A.R - 0.003, A.z + A.R + 0.003); }
  st.sort((a, c) => a - c);
  const zLo = S.zb + reB + (S.fBmax || 0) + 0.01, zHi = S.zf - reF + (S.fFmin || 0) - 0.01; let last = -1e9;
  for (const z of st) { if (z <= zLo || z >= zHi || z - last < 0.004) continue; rows.push(archAt(sec(0, () => z), z)); last = z; }
  for (let k = 0; k <= nE; k++) { const u = k / nE * H2, d = reF * (1 - Math.cos(u)), dz = -reF * (1 - Math.sin(u)); rows.push(sec(d, p => S.zf + fF(p.x, p.y) + dz)); }
  const nI = rows.length;
  const info = (i, j) => { const a = rows[i][j], c = rows[i + 1][j + 1], e = rows[i][j + 1], f = rows[i + 1][j], ta = ring[j].tag, tb = ring[j + 1].tag;
    return { x: (a.x + c.x + e.x + f.x) / 4, y: (a.y + c.y + e.y + f.y) / 4, z: (a.z + c.z) / 2, tag: ta === tb ? ta : 'C', well: !!(a.well || c.well || e.well || f.well), end: i < nE || i >= nI - 1 - nE, mode }; };
  const res = r => { // 把 col 的結果換成 [顏色, 材質] 或 null
    if (r === null) return mode === 'glass' ? null : null;
    if (r === 'G') return mode === 'glass' ? [0xffffff, GLASSP] : mode === 'lod' ? [GLASSC, GLASSP] : null;
    if (mode === 'glass') return null;
    return Array.isArray(r) ? r : [r, S.pbr || PAINT];
  };
  const cellS = (i, j) => { const c = info(i, j); if (c.well) return mode === 'glass' ? null : [0x0b0b0c, MATTE]; return res(S.col('S', c)); };
  const pts = rows.map(r => r.map(q => [q.x, q.y, q.z]));
  const memo = new Map(), getS = (i, j) => { const k = i * 1000 + j; if (!memo.has(k)) memo.set(k, cellS(i, j)); return memo.get(k); };
  b.surf(pts, { wrap: true, color: (i, j) => { const r = getS(i, j); return r ? r[0] : null; }, pbrFn: (i, j) => getS(i, j)[1] });
  if (mode === 'body' && S.inner !== null) { // 內襯：從車窗看進去才不會是空的
    const inn = rows.map((r, i) => r.map(q => [q.x - q.p.nx * th, q.y - q.p.ny * th, q.z + (i <= nE ? th : i >= nI - 1 - nE ? -th : 0)]));
    const ic = S.inner || 0x3a3c40;
    b.surf(inn, { wrap: true, flip: true, color: (i, j) => { const c = info(i, j); if (c.well || c.tag === 'B') return null; const r = S.col('S', c); return (r === 'G' || r === null) ? null : (typeof ic === 'function' ? ic(c) : ic); }, pbrFn: () => [0.95, 0, S.innerE || 0] });
  }
  const face = front => {
    const re = front ? reF : reB, m = 0.05, xi = hw - re - m, ylo = y0 + re + m, yhi = y1 - re - m, part = front ? 'F' : 'K';
    const xin = S.xs.filter(x => x > 1e-4 && x < xi - 1e-4), X = [-xi].concat(xin.map(x => -x).reverse(), [0], xin, [xi]);
    const Y = [ylo].concat(S.ys.filter(y => y > ylo + 1e-4 && y < yhi - 1e-4), [yhi]);
    const zf = (x, y) => front ? S.zf + fF(x, y) : S.zb + fB(x, y);
    const grid = Y.map(y => X.map(x => [x, y, zf(x, y)]));
    const fc = new Map(), getF = (i, j) => { const k = i * 1000 + j; if (!fc.has(k)) fc.set(k, res(S.col(part, { x: (X[j] + X[j + 1]) / 2, y: (Y[i] + Y[i + 1]) / 2, mode }))); return fc.get(k); };
    b.surf(grid, { flip: front, color: (i, j) => { const r = getF(i, j); return r ? r[0] : null; }, pbrFn: (i, j) => getF(i, j)[1] });
    const Pl = rows[front ? nI - 1 : 0], Pr = Pl.map(q => [q.x, q.y, q.z]), Qr = Pl.map(q => { const x = U.clamp(q.x, -xi, xi), y = U.clamp(q.y, ylo, yhi); return [x, y, zf(x, y)]; });
    if (mode !== 'glass') { // 面的四周：接到倒圓角的那一圈
      const ec = new Map(), getE = j => { if (!ec.has(j)) { const a = Pl[j], c = Pl[j + 1], ta = ring[j].tag, tb = ring[j + 1].tag, r = res(S.col('S', { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, z: a.z, tag: ta === tb ? ta : 'C', end: true, mode })); ec.set(j, r || [S.edge || 0x202022, PAINT]); } return ec.get(j); };
      b.surf([Pr, Qr], { flip: !front, color: (i, j) => getE(j)[0], pbrFn: (i, j) => getE(j)[1] });
    }
    if (mode === 'body' && S.inner !== null) { const ic = S.inner || 0x3a3c40; b.surf(grid.map(r => r.map(q => [q[0], q[1], q[2] + (front ? -th : th)])), { flip: !front, color: (i, j) => { const r = S.col(part, { x: (X[j] + X[j + 1]) / 2, y: (Y[i] + Y[i + 1]) / 2, mode }); return (r === 'G' || r === null) ? null : (typeof ic === 'function' ? ic({ x: X[j], y: Y[i], z: zf(0, Y[i]), tag: part }) : ic); }, pbrFn: () => MATTE }); }
  };
  if (S.faceF !== false) face(true); if (S.faceB !== false) face(false);
}
/* 兩面都看得到的薄片（擋泥板、防護板） */
function ds(b, rows, o) { b.surf(rows, o); b.surf(rows, Object.assign({}, o, { flip: !o.flip })); }
/* 沿折線的一串管子 */
function poly(b, pts, r, color, seg) { for (let i = 0; i < pts.length - 1; i++) b.tube(pts[i], pts[i + 1], r, r, seg || 6, { color, capA: i === 0, capB: true }); }
function lamp(b, x, y, z, w, h, d, color, e, lampE) { b.pbr(0.15, 0.1, e * lampE); b.box(x, y, z, w, h, d, { color: lampE ? color : (color === AMBER ? 0x3a2a12 : color === RED ? 0x2a1010 : 0x2a2a2a) }); }
function lampDisc(b, x, y, z, r, sgn, color, e, lampE, axis) { b.pbr(0.12, 0.1, e * lampE); b.disc(x, y, z, r, 14, { axis: axis || 'z', sign: sgn, color: lampE ? color : 0x2a2a2a }); }
/* 波浪鐵板：O 原點、U 沿著波浪的方向、V 另一個方向、N 朝外，(u0..u1)×(v0..v1)，深度 amp、間距 pitch */
const CORR = [[0, 0], [0.16, 0], [0.3, 1], [0.7, 1], [0.84, 0], [1, 0]];
function corrugate(b, O, Uv, Vv, Nv, u0, u1, v0, v1, amp, pitch, color) {
  const col = rgb(color), Pt = (u, v, d) => [O[0] + Uv[0] * u + Vv[0] * v + Nv[0] * d, O[1] + Uv[1] * u + Vv[1] * v + Nv[1] * d, O[2] + Uv[2] * u + Vv[2] * v + Nv[2] * d];
  const cx = Uv[1] * Vv[2] - Uv[2] * Vv[1], cy = Uv[2] * Vv[0] - Uv[0] * Vv[2], cz = Uv[0] * Vv[1] - Uv[1] * Vv[0], sw = cx * Nv[0] + cy * Nv[1] + cz * Nv[2] < 0;
  const n = Math.max(1, Math.round((u1 - u0) / pitch)), pw = (u1 - u0) / n;
  for (let k = 0; k < n; k++) for (let s = 0; s < CORR.length - 1; s++) {
    const ua = u0 + (k + CORR[s][0]) * pw, ub = u0 + (k + CORR[s + 1][0]) * pw, da = -CORR[s][1] * amp, db = -CORR[s + 1][1] * amp;
    const L = Math.hypot(ub - ua, db - da) || 1, nu = -(db - da) / L, nd = (ub - ua) / L, nn = [Uv[0] * nu + Nv[0] * nd, Uv[1] * nu + Nv[1] * nd, Uv[2] * nu + Nv[2] * nd];
    const a = Pt(ua, v0, da), c = Pt(ub, v0, db), e = Pt(ub, v1, db), f = Pt(ua, v1, da);
    if (sw) b.quad(a, f, e, c, nn, undefined, col); else b.quad(a, c, e, f, nn, undefined, col);
  }
}
/* 七段字（數字與幾個字母），在 (x,y) 平面上、面向 +z；h 字高 */
const SEG7 = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcfgd', A: 'abcefg', C: 'adef', E: 'adefg', F: 'aefg', H: 'bcefg', L: 'def', P: 'abefg', U: 'bcdef', '-': 'g' };
function text7(b, str, x, y, z, h, color) {
  const w = h * 0.55, t = h * 0.13, adv = w + h * 0.32, x0 = x - (str.length * adv - h * 0.32) / 2;
  for (let i = 0; i < str.length; i++) {
    const s = SEG7[str[i]]; if (!s) continue; const cx = x0 + i * adv + w / 2, o = { color };
    for (const g of s) {
      if (g === 'a') b.box(cx, y + h / 2 - t / 2, z, w, t, 0.004, o); else if (g === 'g') b.box(cx, y, z, w, t, 0.004, o); else if (g === 'd') b.box(cx, y - h / 2 + t / 2, z, w, t, 0.004, o);
      else { const sx = (g === 'b' || g === 'c') ? cx + w / 2 - t / 2 : cx - w / 2 + t / 2, sy = (g === 'b' || g === 'f') ? y + h / 4 : y - h / 4; b.box(sx, sy, z, t, h / 2, 0.004, o); }
    }
  }
}
function plate(b, x, y, z, sgn) { // 車牌：白底、深色字、框
  P(b, CHROME); b.box(x, y, z - sgn * 0.004, 0.42, 0.2, 0.01, { color: 0x8a8d92 });
  P(b, PLASTIC); b.box(x, y, z, 0.39, 0.17, 0.012, { color: 0xf2f2f2 });
  for (let k = 0; k < 6; k++) b.box(x - 0.14 + k * 0.056 + (k > 2 ? 0.02 : 0), y - 0.01, z + sgn * 0.008, 0.034, 0.085, 0.004, { color: 0x1a3a2a });
}
/* 駕駛、乘客的上半身。kind：數字＝路人、'c'＝員警、'p色碼'＝玩家；wc＝方向盤中心（乘客為 null：手放在腿上） */
function bust(b, x, z, hy, wc, kind) {
  const cop = kind === 'c', pl = typeof kind === 'string' && kind[0] === 'p', D = MD.DRV, SK = MD.SKIN, k = typeof kind === 'number' ? kind : 0;
  const shirt = cop ? 0x1b2a4a : pl ? (parseInt(kind.slice(1), 10) || 0x2b2f38) : D[k % 5][0], hc = (cop || pl) ? 0x141414 : D[k % 5][1], sk = SK[pl ? 2 : cop ? 1 : k % 4];
  P(b, MATTE);
  b.ell(x, hy - 0.27, z + 0.05, 0.2, 0.2, 0.12, { color: shirt, w: 8, h: 5 });
  b.cyl(x, hy - 0.1, z + 0.07, 0.045, 0.042, 0.08, 6, { color: sk, caps: false });
  b.ell(x, hy, z + 0.08, 0.085, 0.105, 0.095, { color: sk, w: 8, h: 6 });
  b.ell(x, hy + 0.03, z + 0.068, 0.092, 0.09, 0.1, { color: hc, w: 8, h: 4, t1: H2 });
  b.ell(x, hy - 0.02, z + 0.012, 0.086, 0.07, 0.05, { color: hc, w: 6, h: 4 });
  if (!wc && k % 3 === 1) b.ell(x, hy - 0.1, z + 0.0, 0.095, 0.12, 0.06, { color: hc, w: 6, h: 4 }); // 長頭髮
  if (cop) { b.cyl(x, hy + 0.1, z + 0.08, 0.098, 0.115, 0.05, 8, { color: 0x1b2a4a }); b.ell(x, hy + 0.06, z + 0.18, 0.07, 0.01, 0.05, { color: 0x0c0c0c, w: 6, h: 3 }); }
  for (const s of [-1, 1]) {
    b.ell(x + s * 0.035, hy + 0.012, z + 0.165, 0.018, 0.012, 0.01, { color: 0x151515, w: 5, h: 3 });
    if (wc) { b.tube([x + s * 0.17, hy - 0.2, z + 0.1], [wc[0] + s * 0.17, wc[1] + 0.04, wc[2] - 0.03], 0.042, 0.03, 5, { color: shirt }); b.ell(wc[0] + s * 0.17, wc[1] + 0.05, wc[2] - 0.02, 0.03, 0.03, 0.03, { color: sk, w: 5, h: 3 }); }
    else { b.tube([x + s * 0.17, hy - 0.2, z + 0.1], [x + s * 0.13, hy - 0.5, z + 0.26], 0.042, 0.034, 5, { color: shirt }); b.ell(x + s * 0.09, hy - 0.52, z + 0.34, 0.035, 0.03, 0.04, { color: sk, w: 5, h: 3 }); }
  }
}
/* 方向盤：中心 c、半徑 R，往後仰（大車的方向盤幾乎是平的） */
function wheelRing(b, c, R, tilt) {
  const ct = Math.cos(tilt), stl = Math.sin(tilt), pt = a => [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R * stl, c[2] - Math.sin(a) * R * ct];
  P(b, PLASTIC); for (let k = 0; k < 12; k++) b.tube(pt(k / 12 * TAU), pt((k + 1) / 12 * TAU), 0.016, 0.016, 4, { color: 0x0c0c0d, round: false });
  for (const a of [0, Math.PI, -H2]) b.tube(c, pt(a), 0.012, 0.01, 3, { color: 0x151517, round: false });
  b.cyl(c[0], c[1], c[2], 0.05, 0.05, 0.03, 8, { color: 0x151517 });
}

/* ================= 共用零件 ================= */
function rails(b, z0, z1, y0, y1, lod) { // 大樑（C 型鋼）與橫樑
  P(b, PAINT); const zc = (z0 + z1) / 2, L = z1 - z0;
  for (const s of [-1, 1]) { b.box(s * 0.43, (y0 + y1) / 2, zc, 0.05, y1 - y0, L, { color: 0x1d1e20, bottom: true }); if (!lod) { b.box(s * 0.405, y1 - 0.012, zc, 0.1, 0.024, L, { color: 0x232427 }); b.box(s * 0.405, y0 + 0.012, zc, 0.1, 0.024, L, { color: 0x232427, bottom: true }); } }
  if (!lod) for (let z = z0 + 0.25; z < z1 - 0.1; z += 1.15) b.box(0, y0 + 0.1, z, 0.82, 0.12, 0.07, { color: 0x1a1b1d, bottom: true });
}
function guard(b, s, z0, z1, xo, ys, col) { // 側邊防護欄：兩條橫桿＋支架
  P(b, PAINT); const zc = (z0 + z1) / 2, L = z1 - z0;
  for (const y of ys) { b.box(s * xo, y, zc, 0.045, 0.11, L, { color: col, bottom: true }); b.box(s * (xo + 0.024), y + 0.03, zc, 0.004, 0.022, L, { color: shade(col, 0.75) }); }
  const n = Math.max(2, Math.round(L / 1.25)); P(b, PLASTIC);
  for (let k = 0; k <= n; k++) { const z = z0 + 0.08 + (L - 0.16) * k / n; b.box(s * (xo - 0.04), (ys[0] + ys[ys.length - 1]) / 2, z, 0.035, ys[ys.length - 1] - ys[0] + 0.1, 0.05, { color: 0x202124 }); b.box(s * (0.5 + xo) / 2, ys[ys.length - 1] + 0.02, z, xo - 0.5, 0.035, 0.04, { color: 0x202124 }); }
}
function flatFender(b, s, z0, z1, yt, xi, xo, col) { // 雙軸上方的擋泥板：中間平、兩端往下彎
  const prof = [[z0 - 0.05, yt - 0.34], [z0 + 0.02, yt - 0.12], [z0 + 0.12, yt - 0.02], [z0 + 0.25, yt]], rows = [];
  for (const q of prof) rows.push(q); rows.push([z1 - 0.25, yt]); rows.push([z1 - 0.12, yt - 0.02]); rows.push([z1 - 0.02, yt - 0.12]); rows.push([z1 + 0.05, yt - 0.34]);
  P(b, PLASTIC); ds(b, rows.map(q => [[s * xi, q[1], q[0]], [s * xo, q[1], q[0]]]), { color: col });
  ds(b, rows.map(q => [[s * xo, q[1], q[0]], [s * xo, q[1] - 0.08, q[0]]]), { color: shade(col, 0.8) });
}
function archFender(b, s, zc, yc, R, xi, xo, a0, a1, col) { // 單輪的弧形擋泥板
  const rows = []; for (let k = 0; k <= 12; k++) { const a = a0 + (a1 - a0) * k / 12; rows.push([[s * xi, yc + Math.sin(a) * R, zc + Math.cos(a) * R], [s * xo, yc + Math.sin(a) * R, zc + Math.cos(a) * R]]); }
  P(b, PLASTIC); ds(b, rows, { color: col });
}
function flap(b, x, z, w, y0, y1) { P(b, RUBBER); b.box(x, (y0 + y1) / 2, z, w, y1 - y0, 0.014, { color: 0x111112 }); P(b, CHROME); b.box(x, y1 - 0.03, z, w + 0.02, 0.04, 0.03, { color: 0x8a8d92 }); }
function underrun(b, z, y, hw, lod) { // 後方防撞桿：紅白反光斜紋
  P(b, PAINT); b.box(0, y, z, hw * 2, 0.14, 0.1, { color: 0x26272a, bottom: true });
  if (!lod) { P(b, PLASTIC); const n = 12; for (let k = 0; k < n; k++) b.box(-hw + (k + 0.5) * hw * 2 / n, y, z - 0.052, hw * 2 / n - 0.004, 0.1, 0.004, { color: k % 2 ? 0xf2f2f2 : 0xc81e1e }); }
  for (const s of [-1, 1]) b.box(s * 0.43, y + 0.25, z + 0.18, 0.06, 0.4, 0.06, { color: 0x1d1e20 });
}
function truckTail(b, z, y, lampE) { // 尾燈組：紅、黃、紅、倒車白
  for (const s of [-1, 1]) {
    P(b, PLASTIC); b.box(s * 0.9, y, z, 0.52, 0.18, 0.06, { color: DARK });
    lamp(b, s * 0.7, y, z - 0.034, 0.12, 0.13, 0.012, RED, 1.1, lampE); lamp(b, s * 0.84, y, z - 0.034, 0.12, 0.13, 0.012, AMBER, 0.5, lampE);
    lamp(b, s * 0.98, y, z - 0.034, 0.12, 0.13, 0.012, RED, 1.1, lampE); lamp(b, s * 1.1, y, z - 0.034, 0.07, 0.1, 0.012, 0xf2f2f2, 0, lampE);
  }
}
function tape(b, s, x, y, z0, z1, h) { // 側邊紅白反光貼條
  const n = Math.max(2, Math.round((z1 - z0) / 0.3)); P(b, PLASTIC);
  for (let k = 0; k < n; k++) { const za = z0 + (z1 - z0) * k / n, zb = z0 + (z1 - z0) * (k + 1) / n; b.box(s * x, y, (za + zb) / 2, 0.004, h, zb - za - 0.01, { color: k % 2 ? 0xf0f0f0 : 0xd02020 }); }
}
/* 危險標誌：紅色菱形（白框、白色火焰、數字 3）——放在 (x,y,z)，面向 ry 方向（0＝+z） */
function hazDiamond(b, x, y, z, ry, sz) {
  b.setM(Batch.M(x, y, z, 0, ry, 0)); P(b, PLASTIC);
  const dia = (s, d, c) => { const n = [0, 0, 1], cc = rgb(c); b.fan3([0, 0, d], [0, s, d], [s, 0, d], n, cc); b.fan3([0, 0, d], [s, 0, d], [0, -s, d], n, cc); b.fan3([0, 0, d], [0, -s, d], [-s, 0, d], n, cc); b.fan3([0, 0, d], [-s, 0, d], [0, s, d], n, cc); };
  dia(sz, 0, 0xf2f2f2); dia(sz * 0.9, 0.002, 0xd01818); dia(sz * 0.84, 0.003, 0xf2f2f2); dia(sz * 0.8, 0.004, 0xd01818);
  const fl = [[0, 0.5], [0.12, 0.3], [0.2, 0.1], [0.22, -0.05], [0.16, -0.18], [0.05, -0.22], [-0.08, -0.21], [-0.18, -0.13], [-0.22, 0.02], [-0.16, 0.2], [-0.07, 0.15], [-0.04, 0.36]];
  const w = rgb(0xf8f8f8), n = [0, 0, 1]; for (let k = 0; k < fl.length; k++) { const a = fl[k], c = fl[(k + 1) % fl.length]; b.fan3([0, sz * 0.08, 0.006], [a[0] * sz, a[1] * sz + sz * 0.08, 0.006], [c[0] * sz, c[1] * sz + sz * 0.08, 0.006], n, w); }
  b.box(0, -sz * 0.36, 0.006, sz * 0.5, sz * 0.012, 0.002, { color: 0xf8f8f8 }); text7(b, '3', 0, -sz * 0.56, 0.007, sz * 0.24, 0xf8f8f8);
  b.setM(null);
}
function unPlate(b, x, y, z, ry, code) { // 橘色危險物品號碼牌：上面危險性編號、下面物質編號
  b.setM(Batch.M(x, y, z, 0, ry, 0)); P(b, PLASTIC);
  b.box(0, 0, 0, 0.42, 0.3, 0.012, { color: 0x111111 }); b.box(0, 0, 0.004, 0.39, 0.27, 0.01, { color: 0xf07a14 }); b.box(0, 0, 0.01, 0.39, 0.014, 0.004, { color: 0x111111 });
  text7(b, code[0], 0, 0.07, 0.012, 0.085, 0x111111); text7(b, code[1], 0, -0.07, 0.012, 0.085, 0x111111);
  b.setM(null);
}

/* ================= 平頭車頭（砂石車、油罐車、聯結車共用） =================
   C：zf 車室前緣、d 車室深度、y1 車頂、fa 前軸、hi 車頂有導流罩（聯結車）、acc 車身飾條顏色 */
const CAB = { hw: 1.17, y0: 1.08 };
function cab(b, C, paint, o, mode) {
  const hw = CAB.hw, y0 = CAB.y0, y1 = C.y1, zf = C.zf, zb = zf - C.d, lampE = o.wreck ? 0 : 1, lod = mode === 'lod', body = mode === 'body';
  const slant = (x, y) => -0.1 * Math.max(0, y - 1.95) / (y1 - 1.95) - 0.03 * (x / hw) * (x / hw), fz = (x, y) => zf + slant(x, y);
  const zw0 = zf - 1.1, zw1 = zf - 0.34, zDoor = zf - 1.22, wy0 = 2.0, wy1 = 2.72;
  shell(b, { hw, y0, y1, rT: 0.15, rB: 0.05, reF: 0.15, reB: 0.07, xs: [0.3, 0.62, 0.9], ys: [1.36, 1.62, 1.92, wy0, wy1], zb, zf, fF: slant, fFmin: -0.13,
    zs: lod ? [zDoor, zw0, zw1] : [zb + 0.25, zDoor - 0.02, zDoor, zw0, zw1], inner: 0x45474c,
    col(part, c) {
      const ax = Math.abs(c.x);
      if (part === 'F') { if (ax < 0.9 && c.y > wy0 && c.y < wy1) return 'G'; if (ax < 0.62 && c.y > 1.36 && c.y < 1.92) return [0x101012, PLASTIC]; return paint; }
      if (part === 'K') return (ax < 0.3 && c.y > wy0 && c.y < wy1) ? 'G' : paint;
      if ((c.tag === 'L' || c.tag === 'R') && c.y > wy0 && c.y < wy1 && c.z > zw0 && c.z < zw1) return 'G';
      if (c.tag === 'B') return [DARK, MATTE];
      return paint;
    } }, mode);
  if (C.hi) shell(b, { hw: 1.06, y0: y1 - 0.03, y1: y1 + 0.5, rT: 0.1, rB: 0.02, reF: 0.06, reB: 0.05, xs: [0.5], ys: [y1 + 0.22], zb: zb + 0.03, zf: zf - 0.22, fF: (x, y) => -(y - (y1 - 0.03)) * 2.1, fFmin: -1.1, zs: [], inner: null, col: () => paint }, mode); // 車頂導流罩
  if (mode === 'glass') return;
  const acc = C.acc !== undefined ? C.acc : shade(paint, 0.55);
  // 保險桿、霧燈、拖車鉤、車牌
  P(b, PAINT); b.box(0, 0.8, zf - 0.06, 2.46, 0.44, 0.28, { color: 0x2b2d31, bottom: true }); b.box(0, 1.03, zf - 0.04, 2.4, 0.03, 0.26, { color: 0x3a3c40 });
  P(b, PLASTIC); b.box(0, 0.54, zf - 0.1, 2.3, 0.1, 0.22, { color: BLACK, bottom: true });
  plate(b, 0, 0.78, zf + 0.085, 1);
  for (const s of [-1, 1]) {
    lampDisc(b, s * 0.86, 0.72, zf + 0.082, 0.055, 1, 0xfff4d6, 0.5, lampE); P(b, CHROME); b.disc(s * 0.86, 0.72, zf + 0.08, 0.072, 14, { axis: 'z', sign: 1, color: 0x6a6d72 });
    if (body) { P(b, PAINT); b.box(s * 0.45, 0.6, zf + 0.06, 0.08, 0.06, 0.12, { color: 0xc0392b }); P(b, PLASTIC); for (let k = 0; k < 4; k++) b.box(s * 1.0, 1.03 + 0.012, zf - 0.2 + k * 0.06, 0.34, 0.012, 0.02, { color: 0x15161a }); } // 拖車鉤、保險桿上的止滑條
  }
  // 頭燈組（車頭下方兩角）、方向燈、日行燈
  for (const s of [-1, 1]) {
    const lx = s * 0.8, ly = 1.5, z = fz(0.8, ly) + 0.012;
    P(b, GLOSS); b.box(lx, ly, z, 0.38, 0.22, 0.03, { color: 0x0e0f12 });
    b.pbr(0.08, 0.3, lampE * 0.45); b.box(lx, ly, z + 0.012, 0.34, 0.18, 0.01, { color: lampE ? 0xdfe7ee : 0x2a2a2a });
    for (const q of [-0.09, 0.07]) { b.pbr(0.3, 0.8, 0); b.disc(lx + s * q, ly, z + 0.019, 0.062, 14, { axis: 'z', sign: 1, color: 0x2c3036 }); lampDisc(b, lx + s * q, ly, z + 0.021, 0.042, 1, 0xffffff, 2, lampE); }
    lamp(b, s * 1.04, ly, fz(1.04, ly) + 0.014, 0.12, 0.18, 0.03, AMBER, 0.5, lampE); lamp(b, s * (hw + 0.008), ly, zf - 0.12, 0.02, 0.16, 0.14, AMBER, 0.5, lampE);
    lamp(b, lx, ly - 0.14, z + 0.008, 0.32, 0.022, 0.012, 0xf4f8ff, 1.3, lampE);
  }
  // 水箱罩橫條、鍍鉻邊框、原創的車頭飾章
  P(b, CHROME);
  for (let k = 0; k < 6; k++) { const y = 1.42 + k * 0.088; b.box(0, y, fz(0, y) + 0.018, 1.2, 0.03, 0.03, { color: k % 2 ? 0x8f9297 : 0xc9ccd1 }); }
  if (body) { poly(b, [[-0.62, 1.36, fz(0.6, 1.36) + 0.02], [0.62, 1.36, fz(0.6, 1.36) + 0.02], [0.62, 1.92, fz(0.6, 1.92) + 0.02], [-0.62, 1.92, fz(0.6, 1.92) + 0.02], [-0.62, 1.36, fz(0.6, 1.36) + 0.02]], 0.016, CHROMEC, 5);
    b.ell(0, 1.96, fz(0, 1.96) + 0.02, 0.13, 0.04, 0.02, { color: CHROMEC, w: 10, h: 4 }); b.box(0, 1.96, fz(0, 1.96) + 0.03, 0.05, 0.05, 0.01, { color: acc }); }
  // 擋風玻璃的黑色膠條、雨刷、遮陽板、車頂標誌燈
  if (body) {
    P(b, RUBBER); const ln = (ax, ay, bx, by) => { const n = 6; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, x0 = U.lerp(ax, bx, t0), y0b = U.lerp(ay, by, t0), x1 = U.lerp(ax, bx, t1), y1b = U.lerp(ay, by, t1); b.tube([x0, y0b, fz(x0, y0b) + 0.008], [x1, y1b, fz(x1, y1b) + 0.008], 0.024, 0.024, 4, { color: BLACK, round: false }); } };
    ln(-0.9, wy0, 0.9, wy0); ln(-0.9, wy1, 0.9, wy1); ln(-0.9, wy0, -0.9, wy1); ln(0.9, wy0, 0.9, wy1);
    P(b, PLASTIC); for (const x of [-0.72, 0.12]) { b.tube([x, wy0 + 0.04, fz(x, wy0) + 0.03], [x + 0.62, wy0 + 0.3, fz(x + 0.6, wy0 + 0.3) + 0.03], 0.01, 0.01, 4, { color: 0x0a0a0a, round: false }); b.cyl(x, wy0 + 0.03, fz(x, wy0) + 0.02, 0.025, 0.025, 0.03, 6, { color: 0x111111 }); }
  }
  P(b, PAINT); b.setM(Batch.M(0, wy1 + 0.13, fz(0, wy1 + 0.13) + 0.1, -0.18, 0, 0)); b.box(0, 0, 0, 1.98, 0.035, 0.26, { color: shade(paint, 0.92), bottom: true }); b.setM(null);
  for (let k = -2; k <= 2; k++) lamp(b, k * 0.28, wy1 + 0.17, fz(0, wy1) + 0.2, 0.08, 0.04, 0.05, AMBER, 0.7, lampE);
  // 後照鏡：A 柱伸出去的直立長鏡＋下面的廣角鏡；右前方的下視鏡
  for (const s of [-1, 1]) {
    const ax = s * (hw - 0.01), az = zf - 0.42, mx = s * (hw + 0.3), mz = zf - 0.16;
    P(b, CHROME); poly(b, [[ax, 2.66, az], [s * (hw + 0.22), 2.7, az + 0.1], [mx, 2.58, mz]], 0.016, 0x9a9da2); poly(b, [[ax, 1.9, az], [s * (hw + 0.2), 1.92, az + 0.12], [mx, 2.08, mz]], 0.016, 0x9a9da2);
    P(b, PLASTIC); b.box(mx, 2.34, mz, 0.08, 0.44, 0.24, { color: BLACK, bottom: true }); b.ell(mx + s * 0.02, 1.96, mz + 0.02, 0.05, 0.1, 0.11, { color: BLACK, w: 8, h: 5 });
    if (body) { b.pbr(0.04, 1, 0); b.box(mx, 2.34, mz - 0.124, 0.07, 0.4, 0.006, { color: 0xa9b8c6 }); b.ell(mx + s * 0.02, 1.96, mz - 0.07, 0.045, 0.085, 0.035, { color: 0xa9b8c6, w: 8, h: 4 }); }
  }
  if (body) { P(b, CHROME); poly(b, [[-hw + 0.08, y1 - 0.03, zf - 0.32], [-hw + 0.2, y1 + 0.12, zf - 0.1], [-hw + 0.28, y1 + 0.12, zf + 0.16]], 0.014, 0x9a9da2); P(b, PLASTIC); b.ell(-hw + 0.3, y1 + 0.06, zf + 0.22, 0.12, 0.06, 0.1, { color: BLACK, w: 8, h: 5 }); }
  // 側面：門縫、門把、扶手、飾條、側方向燈、踏板、前輪擋泥板
  for (const s of [-1, 1]) {
    const xs = s * (hw + 0.004);
    if (body) {
      P(b, MATTE); b.box(xs, (1.14 + 2.9) / 2, zDoor, 0.006, 1.76, 0.012, { color: 0x050506 }); b.box(xs, 1.14, (zDoor + zf - 0.22) / 2, 0.006, 0.012, zf - 0.22 - zDoor, { color: 0x050506 });
      b.box(xs, (1.14 + 2.0) / 2, zf - 0.24, 0.006, 0.86, 0.012, { color: 0x050506 });
      P(b, CHROME); b.box(s * (hw + 0.014), 1.86, zDoor + 0.2, 0.02, 0.04, 0.17, { color: CHROMEC });
      poly(b, [[s * (hw + 0.005), 1.42, zDoor - 0.06], [s * (hw + 0.045), 1.46, zDoor - 0.06], [s * (hw + 0.045), 2.28, zDoor - 0.06], [s * (hw + 0.005), 2.32, zDoor - 0.06]], 0.016, CHROMEC);
      P(b, PAINT); b.box(s * (hw + 0.006), 1.47, (zb + zf) / 2, 0.006, 0.07, C.d - 0.4, { color: acc }); b.box(s * (hw + 0.006), 1.39, (zb + zf) / 2, 0.006, 0.02, C.d - 0.4, { color: acc });
    }
    lamp(b, s * (hw + 0.008), 1.72, zf - 0.55, 0.016, 0.05, 0.1, AMBER, 0.5, lampE);
    const zs0 = C.fa + 0.58, zs1 = Math.min(zf - 0.12, C.fa + 1.0); P(b, PAINT); b.box(s * (hw - 0.03), 0.78, (zs0 + zs1) / 2, 0.06, 0.62, zs1 - zs0, { color: shade(paint, 0.8) });
    P(b, PLASTIC); for (const y of [0.62, 0.92]) { b.box(s * (hw - 0.14), y, (zs0 + zs1) / 2, 0.26, 0.04, zs1 - zs0 - 0.04, { color: 0x1a1b1e }); if (body) for (let k = 0; k < 3; k++) b.box(s * (hw - 0.14), y + 0.024, zs0 + 0.06 + k * (zs1 - zs0 - 0.12) / 2, 0.24, 0.01, 0.02, { color: 0x0a0a0a }); }
    archFender(b, s, C.fa, 0.52, 0.63, hw - 0.36, hw + 0.012, 0.35, Math.PI - 0.25, 0x141416);
    flap(b, s * (hw - 0.16), C.fa - 0.68, 0.32, 0.3, 0.9);
  }
  // 車內：地板、儀表台、方向盤、座椅、中間的引擎蓋
  if (body) {
    P(b, PLASTIC); b.box(0, 1.16, (zb + zf) / 2, 2.2, 0.04, C.d - 0.15, { color: 0x1a1a1c });
    b.box(0, 1.9, zf - 0.34, 2.18, 0.16, 0.4, { color: 0x2a2b2f }); b.box(0.58, 2.02, zf - 0.44, 0.44, 0.08, 0.16, { color: 0x111113 });
    b.pbr(0.4, 0, lampE * 0.4); b.box(0.58, 2.0, zf - 0.525, 0.32, 0.05, 0.006, { color: 0x7fd6ff }); P(b, PLASTIC);
    wheelRing(b, [0.58, 2.06, zf - 0.66], 0.22, 0.55); b.tube([0.58, 2.06, zf - 0.66], [0.58, 1.86, zf - 0.42], 0.03, 0.04, 6, { color: 0x151517, round: false });
    b.box(0, 1.36, zf - 0.95, 0.5, 0.36, 0.9, { color: 0x2a2b2f });
    for (const x of [0.58, -0.55]) { b.box(x, 1.6, zf - 1.02, 0.5, 0.12, 0.5, { color: 0x3a3d44 }); b.box(x, 1.98, zf - 1.3, 0.5, 0.7, 0.12, { color: 0x3a3d44 }); b.ell(x, 2.42, zf - 1.32, 0.13, 0.1, 0.06, { color: 0x34363c, w: 6, h: 4 }); }
  }
  // 車頂：雙喇叭、天線（聯結車）
  if (C.hi && body) { P(b, CHROME); for (const s of [-1, 1]) { b.tube([s * 0.35, y1 + 0.55, zb + 0.6], [s * 0.35, y1 + 0.55, zb + 1.05], 0.03, 0.065, 10, { color: CHROMEC, round: false }); b.box(s * 0.35, y1 + 0.52, zb + 0.6, 0.05, 0.06, 0.1, { color: 0x6a6d72 }); } P(b, PLASTIC); b.tube([0.85, y1 + 0.45, zb + 0.3], [0.85, y1 + 1.25, zb + 0.25], 0.008, 0.004, 4, { color: 0x111111, round: false }); }
}
const CAB_SEAT = (zf) => [0.58, zf - 1.02, 2.42, [0.58, 2.06, zf - 0.66]];

/* ================= 砂石車 ================= */
const DUMP = { zf: 4.16, d: 1.85, y1: 3.0, fa: 2.95, r1: -1.55, r2: -2.9 };
function dumpTruck(b, paint, o, mode) {
  cab(b, { zf: DUMP.zf, d: DUMP.d, y1: DUMP.y1, fa: DUMP.fa }, paint, o, mode); if (mode === 'glass') return;
  const lod = mode === 'lod', body = !lod, lampE = o.wreck ? 0 : 1, bc = o.wreck ? 0x232325 : (o.bc || 0xc8641e);
  rails(b, -4.2, 3.95, 0.78, 1.06, lod);
  const z0 = -4.25, z1 = 1.95, yb = 1.34, yt = 2.62, hb = 1.24, zc = (z0 + z1) / 2, L = z1 - z0;
  P(b, PAINT);
  b.box(0, yb + 0.04, zc, hb * 2, 0.08, L, { color: shade(bc, 0.8), bottom: true });
  for (const s of [-1, 1]) b.box(s * (hb - 0.025), (yb + yt) / 2, zc, 0.05, yt - yb, L, { color: bc });
  b.box(0, (yb + 2.96) / 2, z1 - 0.03, hb * 2, 2.96 - yb, 0.06, { color: bc }); b.box(0, 2.95, z1 + 0.13, hb * 2 - 0.1, 0.05, 0.3, { color: shade(bc, 0.9), bottom: true }); // 前擋板與護蓋
  b.box(0, (yb + yt) / 2 + 0.02, z0 + 0.03, hb * 2 - 0.02, yt - yb - 0.04, 0.06, { color: shade(bc, 0.96) });                                                        // 後車門
  for (const s of [-1, 1]) { b.box(s * (hb + 0.01), yt - 0.03, zc, 0.1, 0.08, L + 0.04, { color: shade(bc, 0.75) }); b.box(s * (hb + 0.01), yb + 0.07, zc, 0.1, 0.14, L + 0.04, { color: shade(bc, 0.62), bottom: true }); }
  if (body) {
    for (const s of [-1, 1]) for (let z = z0 + 0.42; z < z1 - 0.25; z += 0.62) b.box(s * (hb + 0.02), (yb + yt) / 2, z, 0.05, yt - yb - 0.12, 0.08, { color: shade(bc, 0.84) }); // 側板補強肋
    for (const y of [1.66, 2.0, 2.34]) b.box(0, y, z0 - 0.005, hb * 2 - 0.1, 0.06, 0.04, { color: shade(bc, 0.84) });
    for (let x = -0.9; x <= 0.91; x += 0.6) b.box(x, (yb + 2.9) / 2, z1 + 0.005, 0.07, 2.9 - yb - 0.1, 0.04, { color: shade(bc, 0.84) });
    P(b, STEEL); for (const s of [-1, 1]) { b.cyl(s * (hb - 0.1), yt + 0.02, z0 + 0.02, 0.05, 0.05, 0.16, 8, { color: 0x55585e }); b.box(s * (hb - 0.12), yb + 0.2, z0 - 0.04, 0.08, 0.16, 0.06, { color: 0x2a2b2e }); b.tube([s * (hb - 0.12), yb + 0.2, z0 - 0.08], [s * (hb - 0.12), yb + 0.75, z0 - 0.1], 0.02, 0.02, 5, { color: 0x3a3c40 }); }
    for (let z = z0 + 0.3; z < z1; z += 0.7) { P(b, PAINT); b.box(0, yb - 0.04, z, hb * 2 - 0.12, 0.08, 0.08, { color: 0x1d1e20 }); }
    for (const s of [-1, 1]) b.box(s * 0.45, yb - 0.08, zc, 0.12, 0.16, L, { color: 0x1d1e20 });
    P(b, STEEL); for (const s of [-1, 1]) { b.tube([s * (hb + 0.07), 1.05, z1 - 0.12], [s * (hb + 0.07), 2.6, z1 - 0.12], 0.018, 0.018, 5, { color: 0x4a4d52 }); b.tube([s * (hb + 0.07), 1.05, z1 - 0.42], [s * (hb + 0.07), 2.6, z1 - 0.42], 0.018, 0.018, 5, { color: 0x4a4d52 }); for (let y = 1.2; y < 2.6; y += 0.28) b.tube([s * (hb + 0.07), y, z1 - 0.12], [s * (hb + 0.07), y, z1 - 0.42], 0.014, 0.014, 4, { color: 0x4a4d52, round: false }); } // 爬梯
    P(b, CHROME); b.tube([0, 1.0, 2.13], [0, 1.7, 2.13], 0.1, 0.1, 12, { color: 0x9a9da2, round: false }); b.tube([0, 1.7, 2.13], [0, 2.2, 2.13], 0.08, 0.08, 12, { color: 0xc9ccd1, round: false }); b.tube([0, 2.2, 2.13], [0, 2.5, 2.13], 0.06, 0.06, 12, { color: 0xd8dade, round: false }); // 舉斗油壓缸
    P(b, PAINT); b.box(0, 2.5, 2.06, 0.3, 0.12, 0.16, { color: 0x1d1e20 }); b.cyl(0, 1.0, 2.13, 0.14, 0.14, 0.12, 10, { color: 0x1d1e20 });
    P(b, STEEL); b.tube([-hb + 0.1, yb - 0.02, z0 + 0.3], [hb - 0.1, yb - 0.02, z0 + 0.3], 0.05, 0.05, 8, { color: 0x3a3c40 });                                          // 後方的翻斗軸
    P(b, MATTE); b.tube([-hb + 0.06, 3.02, z1 + 0.02], [hb - 0.06, 3.02, z1 + 0.02], 0.09, 0.09, 10, { color: 0x2f6b3a }); for (const x of [-0.7, 0, 0.7]) b.tube([x, 3.0, z1 - 0.07], [x, 3.0, z1 + 0.11], 0.098, 0.098, 8, { color: 0x1a1a1a, round: false }); // 捲起來的帆布
    for (const s of [-1, 1]) tape(b, s, hb + 0.062, yb + 0.07, z0 + 0.1, z1 - 0.1, 0.06);
    P(b, PLASTIC); for (let k = 0; k < 8; k++) b.box(-hb + 0.18 + k * (hb * 2 - 0.36) / 7, yb + 0.12, z0 - 0.01, 0.2, 0.06, 0.004, { color: k % 2 ? 0xf0f0f0 : 0xd02020 });
  }
  if (o.load) { // 車斗裡的砂石：表面高低不平
    const sc = o.load === 2 ? 0x8a8885 : 0x9a7b55, sc2 = o.load === 2 ? 0x6f6e6b : 0x86683f; P(b, MATTE);
    b.box(0, yt - 0.18, zc, hb * 2 - 0.08, 0.06, L - 0.12, { color: sc });
    if (body) { b.ell(0, yt - 0.18, zc + 0.2, hb - 0.1, 0.36, L / 2 - 0.35, { color: sc, color2: sc2, w: 14, h: 6, t1: H2 }); b.ell(0.4, yt - 0.1, zc - 1.2, 0.6, 0.3, 1.0, { color: sc2, w: 10, h: 5, t1: H2 }); b.ell(-0.35, yt - 0.12, zc + 1.4, 0.7, 0.28, 1.1, { color: sc2, w: 10, h: 5, t1: H2 }); }
    else b.ell(0, yt - 0.18, zc + 0.2, hb - 0.1, 0.34, L / 2 - 0.35, { color: sc, w: 8, h: 3, t1: H2 });
  }
  // 車斗下：油箱、電瓶箱、儲氣筒、防護欄、擋泥板、尾燈、保險桿、車牌
  P(b, ALU); b.box(0.86, 0.86, 0.95, 0.5, 0.52, 1.15, { color: 0xb8bcc2, bottom: true });
  if (body) { P(b, PLASTIC); for (const z of [0.55, 1.35]) b.box(0.86, 0.86, z, 0.52, 0.54, 0.04, { color: 0x1d1e20 }); P(b, CHROME); b.cyl(0.98, 1.13, 1.3, 0.05, 0.05, 0.04, 8, { color: CHROMEC }); }
  P(b, PLASTIC); b.box(-0.9, 0.84, 1.2, 0.46, 0.46, 0.7, { color: 0x1a1b1d, bottom: true }); if (body) { b.box(-0.9, 1.08, 1.2, 0.48, 0.03, 0.72, { color: 0x2a2b2e }); P(b, STEEL); b.tube([-0.72, 0.62, -0.3], [-0.72, 0.62, 0.65], 0.12, 0.12, 10, { color: 0x6a6d72 }); }
  for (const s of [-1, 1]) {
    guard(b, s, -0.95, 2.28, 1.2, [0.58, 0.88], 0xd8d8d2);
    flatFender(b, s, DUMP.r2 - 0.62, DUMP.r1 + 0.62, 1.16, 0.58, 1.25, 0x141416);
    flap(b, s * 1.02, DUMP.r2 - 0.68, 0.42, 0.25, 0.95);
  }
  truckTail(b, -4.22, 0.95, lampE); underrun(b, -4.27, 0.55, 1.12, lod); plate(b, 0, 0.78, -4.33, -1);
  if (body) { P(b, STEEL); b.tube([-0.7, 0.55, 1.6], [-0.7, 0.55, 2.25], 0.1, 0.1, 10, { color: 0x6a6d72 }); b.tube([-0.7, 0.55, 1.6], [-0.95, 0.35, 1.5], 0.04, 0.04, 6, { color: 0x3a3c40 }); }
}
/* ================= 油罐車 ================= */
const TANK = { zf: 4.58, d: 1.85, y1: 3.0, fa: 3.35, r1: -1.9, r2: -3.25, z0: -4.45, z1: 2.45, rx: 1.2, ry: 0.86, cy: 2.2 };
function tanker(b, paint, o, mode) {
  cab(b, { zf: TANK.zf, d: TANK.d, y1: TANK.y1, fa: TANK.fa }, paint, o, mode); if (mode === 'glass') return;
  const lod = mode === 'lod', body = !lod, lampE = o.wreck ? 0 : 1, T = TANK, tc = o.wreck ? 0x2a2a2c : (o.bc || 0xc9ccd1), metal = !o.wreck && tc === 0xc9ccd1;
  rails(b, -4.6, 4.3, 0.78, 1.06, lod);
  // 罐體：橢圓斷面，兩端是碟形封頭，每隔一段有一圈加強環；中間一條飾帶
  const hd = 0.32, zs = []; const nH = lod ? 3 : 6;
  for (let k = 0; k <= nH; k++) { const ph = k / nH * H2; zs.push([T.z0 + hd * (1 - Math.cos(ph)), Math.max(0.02, Math.sin(ph))]); }
  for (let z = T.z0 + hd + 0.9; z < T.z1 - hd - 0.5; z += 1.38) { if (lod) continue; zs.push([z - 0.06, 1], [z - 0.04, 1.022], [z + 0.04, 1.022], [z + 0.06, 1]); }
  for (let k = nH; k >= 0; k--) { const ph = k / nH * H2; zs.push([T.z1 - hd * (1 - Math.cos(ph)), Math.max(0.02, Math.sin(ph))]); }
  zs.sort((a, c) => a[0] - c[0]);
  const nR = lod ? 14 : 28, rows = zs.map(q => { const r = []; for (let k = nR; k >= 0; k--) { const a = k / nR * TAU; r.push([T.rx * q[1] * Math.cos(a), T.cy + T.ry * q[1] * Math.sin(a), q[0]]); } return r; });
  const stripe = o.acc || 0xc0392b;
  b.surf(rows, { wrap: true, color: (i, j) => { const a = (nR - j - 0.5) / nR * TAU, sy = Math.sin(a); return (Math.abs(sy) < 0.1 && Math.abs(Math.cos(a)) > 0.5 && zs[i][1] > 0.9 && zs[i + 1][1] > 0.9) ? stripe : tc; }, pbrFn: (i, j) => { const a = (nR - j - 0.5) / nR * TAU; return (Math.abs(Math.sin(a)) < 0.1 && zs[i][1] > 0.9 && zs[i + 1][1] > 0.9) ? PAINT : metal ? ALU : GLOSS; } });
  const top = T.cy + T.ry;
  P(b, PAINT); for (const z of [T.z0 + 0.55, -1.0, T.z1 - 0.6]) b.box(0, 1.3, z, 1.5, 0.12, 0.3, { color: 0x1d1e20, bottom: true }); // 罐體托架
  P(b, STEEL); b.box(0, top + 0.02, (T.z0 + T.z1) / 2 - 0.1, 0.52, 0.04, 6.0, { color: 0x8a8d92 });
  if (body) {
    for (let z = T.z0 + 0.55; z < T.z1 - 0.4; z += 0.12) b.box(0, top + 0.043, z, 0.5, 0.008, 0.02, { color: 0x5a5d62 }); // 走道格柵
    for (const z of [1.55, -0.85, -3.2]) { P(b, ALU); b.cyl(0, top + 0.08, z, 0.3, 0.3, 0.12, 16, { color: 0xb0b4b9 }); b.ell(0, top + 0.14, z, 0.27, 0.05, 0.27, { color: 0xc9ccd1, w: 14, h: 4, t1: H2 }); P(b, STEEL); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; b.box(Math.cos(a) * 0.28, top + 0.15, z + Math.sin(a) * 0.28, 0.04, 0.03, 0.04, { color: 0x3a3c40 }); } b.cyl(0, top + 0.2, z, 0.05, 0.05, 0.05, 8, { color: 0x2a2b2e }); }
    P(b, PAINT); const ry = top + 0.5; // 折疊式護欄
    for (const s of [-1, 1]) { for (let z = T.z0 + 0.45; z <= T.z1 - 0.35; z += 1.2) b.tube([s * 0.3, top + 0.04, z], [s * 0.3, ry, z], 0.016, 0.016, 5, { color: 0xe8b320, round: false }); poly(b, [[s * 0.3, ry, T.z0 + 0.45], [s * 0.3, ry, T.z1 - 0.35]], 0.018, 0xe8b320); poly(b, [[s * 0.3, top + 0.28, T.z0 + 0.45], [s * 0.3, top + 0.28, T.z1 - 0.35]], 0.014, 0xe8b320); }
    P(b, STEEL); const lz = T.z0 - 0.17; for (const s of [-1, 1]) poly(b, [[s * 0.2, 0.95, lz], [s * 0.2, top - 0.15, lz], [s * 0.2, top + 0.35, lz + 0.25], [s * 0.2, top + 0.35, lz + 0.55]], 0.018, 0x9a9da2); // 後方爬梯
    for (let y = 1.1; y < top - 0.1; y += 0.3) b.tube([-0.2, y, lz], [0.2, y, lz], 0.014, 0.014, 4, { color: 0x9a9da2, round: false });
    P(b, ALU); for (const s of [-1, 1]) { b.tube([s * 0.98, 1.42, -3.75], [s * 0.98, 1.42, 1.7], 0.075, 0.075, 10, { color: 0xb8bcc2, round: false }); b.disc(s * 0.98, 1.42, -3.75, 0.075, 10, { axis: 'z', sign: -1, color: 0x6a6d72 }); b.disc(s * 0.98, 1.42, 1.7, 0.075, 10, { axis: 'z', sign: 1, color: 0x6a6d72 }); P(b, PLASTIC); b.box(s * 0.98, 1.42, 1.72, 0.03, 0.12, 0.02, { color: 0x1a1a1a }); P(b, ALU); } // 管線收納筒
    P(b, PAINT); b.box(-0.98, 1.0, 0.35, 0.44, 0.52, 1.0, { color: shade(paint, 0.9), bottom: true }); P(b, MATTE); b.box(-1.205, 1.0, 0.35, 0.004, 0.46, 0.012, { color: 0x111111 }); P(b, CHROME); b.box(-1.21, 1.0, 0.5, 0.012, 0.08, 0.03, { color: CHROMEC }); // 閥門箱
    P(b, STEEL); for (const z of [-3.4, -1.2, 0.95]) b.tube([0, T.cy - T.ry + 0.02, z], [0, 0.95, z], 0.05, 0.05, 8, { color: 0x6a6d72, round: false }); b.tube([0, 0.95, -3.6], [0, 0.95, 1.0], 0.06, 0.06, 8, { color: 0x6a6d72 }); b.tube([0, 0.95, -3.6], [-1.0, 0.95, -3.6], 0.06, 0.06, 8, { color: 0x6a6d72 }); P(b, PAINT); b.cyl(-1.05, 0.95, -3.6, 0.075, 0.075, 0.06, 10, { color: 0xe8b320 }); // 卸油管與黃色蓋
    P(b, PAINT); b.cyl(0.95, 1.6, 2.6, 0.09, 0.09, 0.5, 10, { color: 0xc81e1e }); P(b, CHROME); b.box(0.95, 1.6, 2.6, 0.2, 0.04, 0.2, { color: 0x6a6d72 }); // 滅火器
    P(b, STEEL); for (let k = 0; k < 7; k++) { const y = 0.78 - k * 0.12; b.tube([-0.85 + (k % 2) * 0.03, y, T.z0 + 0.05 - k * 0.015], [-0.85 + ((k + 1) % 2) * 0.03, y - 0.12, T.z0 + 0.05 - (k + 1) * 0.015], 0.018, 0.018, 4, { color: 0x6a6d72 }); } b.tube([-0.85, 0.06, T.z0 - 0.06], [-0.85, 0.03, T.z0 - 0.4], 0.018, 0.018, 4, { color: 0x6a6d72 }); // 拖地的靜電鏈條
  }
  // 危險標誌：後面一組（菱形＋號碼牌），兩側各一個菱形
  P(b, PAINT); b.box(0, 1.15, T.z0 - 0.06, 1.9, 0.42, 0.03, { color: 0x2a2b2e });
  hazDiamond(b, 0.62, 1.15, T.z0 - 0.08, Math.PI, 0.17); unPlate(b, -0.55, 1.15, T.z0 - 0.08, Math.PI, ['33', '1203']);
  for (const s of [-1, 1]) hazDiamond(b, s * (T.rx + 0.006), T.cy, 1.75, s * H2, 0.22);
  for (const s of [-1, 1]) { guard(b, s, -1.25, 2.68, 1.2, [0.58, 0.88], 0xd8d8d2); flatFender(b, s, TANK.r2 - 0.62, TANK.r1 + 0.62, 1.16, 0.58, 1.25, 0x141416); flap(b, s * 1.02, TANK.r2 - 0.68, 0.42, 0.25, 0.95); }
  P(b, ALU); b.box(0.86, 0.86, 2.0, 0.5, 0.5, 1.0, { color: 0xb8bcc2, bottom: true }); P(b, PLASTIC); b.box(-0.9, 0.84, 1.75, 0.46, 0.46, 0.65, { color: 0x1a1b1d, bottom: true });
  truckTail(b, -4.62, 0.86, lampE); underrun(b, -4.68, 0.52, 1.12, lod); plate(b, 0, 0.66, -4.74, -1);
}
/* ================= 聯結車：牽引車頭 ================= */
const SEMI = { zf: 3.06, d: 2.05, y1: 3.12, fa: 1.88, r1: -1.0, r2: -2.35, hitch: -1.45 };
function semiTractor(b, paint, o, mode) {
  cab(b, { zf: SEMI.zf, d: SEMI.d, y1: SEMI.y1, fa: SEMI.fa, hi: true }, paint, o, mode); if (mode === 'glass') return;
  const lod = mode === 'lod', body = !lod, lampE = o.wreck ? 0 : 1, zb = SEMI.zf - SEMI.d;
  rails(b, -3.12, 2.85, 0.78, 1.06, lod);
  P(b, STEEL); b.box(0, 1.1, (zb - 0.3) / 2 + 0.02, 1.5, 0.03, zb + 0.3, { color: 0x8a8d92 }); // 踏板（花紋鋼板）
  if (body) for (let k = 0; k < 40; k++) b.box(-0.62 + (k % 8) * 0.18, 1.118, -0.22 + Math.floor(k / 8) * 0.24, 0.07, 0.006, 0.02, { color: 0x6a6d72, ry: (k % 2) * 1.2 - 0.6 });
  // 第五輪（鞍座）
  P(b, PAINT); const hz = SEMI.hitch; for (const s of [-1, 1]) b.box(s * 0.42, 1.16, hz, 0.16, 0.16, 0.55, { color: 0x1d1e20 });
  P(b, STEEL); b.box(0, 1.28, hz, 1.0, 0.07, 0.95, { color: 0x232427, bottom: true }); b.box(0, 1.318, hz - 0.28, 0.16, 0.008, 0.44, { color: 0x070708 }); if (body) { b.box(0, 1.318, hz + 0.05, 0.86, 0.006, 0.22, { color: 0x4a4335 }); b.tube([0.5, 1.24, hz + 0.2], [0.72, 1.18, hz + 0.25], 0.016, 0.016, 4, { color: 0xc0392b }); }
  // 排氣管（右後方直立、有隔熱罩）、進氣筒（左後方）
  P(b, CHROME); b.tube([-1.0, 1.2, zb - 0.12], [-1.0, 3.62, zb - 0.12], 0.075, 0.075, 12, { color: CHROMEC, round: false }); b.tube([-1.0, 3.62, zb - 0.12], [-1.0, 3.7, zb - 0.2], 0.075, 0.07, 12, { color: CHROMEC, round: false });
  if (body) { b.tube([-1.0, 1.9, zb - 0.12], [-1.0, 3.0, zb - 0.12], 0.09, 0.09, 12, { color: 0xb8bcc2, color2: 0x5a5d62, round: false }); for (const y of [1.95, 2.95]) b.cyl(-1.0, y, zb - 0.12, 0.1, 0.1, 0.04, 12, { color: 0x6a6d72 }); }
  P(b, PLASTIC); b.cyl(0.98, 2.1, zb - 0.16, 0.16, 0.16, 1.1, 12, { color: 0x1a1b1d }); b.cyl(0.98, 2.7, zb - 0.16, 0.2, 0.17, 0.08, 12, { color: 0x111112 });
  // 油箱（左右兩個鋁製圓筒）
  for (const s of [-1, 1]) {
    P(b, ALU); b.tube([s * 0.9, 0.84, -0.4], [s * 0.9, 0.84, 1.18], 0.3, 0.3, lod ? 10 : 18, { color: 0xc9ccd1, round: false }); b.disc(s * 0.9, 0.84, -0.4, 0.3, lod ? 10 : 18, { axis: 'z', sign: -1, color: 0xa9adb3 }); b.disc(s * 0.9, 0.84, 1.18, 0.3, lod ? 10 : 18, { axis: 'z', sign: 1, color: 0xa9adb3 });
    if (body) { P(b, PLASTIC); for (const z of [-0.1, 0.88]) b.tube([s * 0.9, 0.84, z - 0.03], [s * 0.9, 0.84, z + 0.03], 0.305, 0.305, 18, { color: 0x1d1e20, round: false }); P(b, CHROME); b.cyl(s * 0.95, 1.14, 0.5, 0.05, 0.05, 0.04, 8, { color: CHROMEC }); }
    flatFender(b, s, SEMI.r2 - 0.6, SEMI.r1 + 0.6, 1.14, 0.6, 1.25, 0x141416); flap(b, s * 1.02, SEMI.r2 - 0.66, 0.42, 0.25, 0.95);
  }
  // 氣壓管、電線：從車頭後面的支架垂到拖車前面（紅、藍彎曲軟管＋黃色電線）
  if (body) {
    P(b, STEEL); b.tube([0.25, 1.1, zb - 0.06], [0.25, 2.3, zb - 0.06], 0.025, 0.025, 6, { color: 0x6a6d72, round: false }); b.tube([0.25, 2.3, zb - 0.06], [0.25, 2.3, zb - 0.4], 0.02, 0.02, 6, { color: 0x6a6d72 });
    P(b, PLASTIC); const coil = (dx, col) => { const a = [0.25 + dx, 2.25, zb - 0.4], c = [0.3 + dx * 2, 1.55, -0.6], n = 22, pts = []; for (let k = 0; k <= n; k++) { const t = k / n, sw = Math.sin(t * Math.PI) * 0.18; pts.push([U.lerp(a[0], c[0], t) + Math.cos(t * 26) * 0.055, U.lerp(a[1], c[1], t) - sw, U.lerp(a[2], c[2], t) + Math.sin(t * 26) * 0.055]); } poly(b, pts, 0.014, col, 5); };
    coil(-0.12, 0xc0392b); coil(0.12, 0x2a5fb0); poly(b, [[0.25, 2.2, zb - 0.38], [0.2, 1.7, -0.1], [0.15, 1.6, -0.6]], 0.012, 0xe8b320, 5);
  }
  truckTail(b, -3.12, 0.95, lampE); plate(b, 0, 0.8, -3.17, -1); P(b, PAINT); b.box(0, 0.86, -3.08, 2.0, 0.12, 0.08, { color: 0x26272a });
}
/* ================= 聯結車：40 呎貨櫃拖車 ================= */
const TRL = { z0: -6.1, z1: 6.09, y0: 1.32, H: 2.59, hw: 1.22, king: 5.3, axles: [-3.1, -4.4, -5.7], leg: 3.55 };
function containerTrailer(b, ctr, o, mode) {
  if (mode === 'glass') return;
  const lod = mode === 'lod', body = !lod, lampE = o.wreck ? 0 : 1, T = TRL, y0 = T.y0, yt = y0 + T.H, hw = T.hw, cz = (T.z0 + T.z1) / 2, L = T.z1 - T.z0;
  const c = o.wreck ? 0x2a2a2c : ctr, cd = shade(c, 0.72), dkText = ((c >> 16 & 255) + (c >> 8 & 255) + (c & 255)) / 3 > 140;
  P(b, PAINT);
  if (lod) { // 遠處：貨櫃是一塊箱子，側面用直條紋表示波浪
    b.box(0, y0 + T.H / 2, cz, hw * 2, T.H, L, { color: c, bottom: true });
    for (const s of [-1, 1]) for (let z = T.z0 + 0.3; z < T.z1 - 0.2; z += 0.56) b.box(s * (hw + 0.003), y0 + T.H / 2, z, 0.004, T.H - 0.3, 0.14, { color: shade(c, 0.82) });
  } else {
    for (const s of [-1, 1]) corrugate(b, [s * hw, 0, 0], [0, 0, 1], [0, 1, 0], [s, 0, 0], T.z0 + 0.16, T.z1 - 0.16, y0 + 0.16, yt - 0.12, 0.036, 0.278, c);
    corrugate(b, [0, 0, T.z1], [1, 0, 0], [0, 1, 0], [0, 0, 1], -hw + 0.16, hw - 0.16, y0 + 0.16, yt - 0.12, 0.03, 0.28, c);           // 前牆
    corrugate(b, [0, yt - 0.01, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0], T.z0 + 0.16, T.z1 - 0.16, -hw + 0.08, hw - 0.08, 0.012, 0.5, shade(c, 0.95)); // 車頂淺壓紋
    for (const s of [-1, 1]) corrugate(b, [0, 0, T.z0], [1, 0, 0], [0, 1, 0], [0, 0, -1], s < 0 ? -hw + 0.12 : 0.012, s < 0 ? -0.012 : hw - 0.12, y0 + 0.16, yt - 0.14, 0.02, 0.3, shade(c, 0.97)); // 後車門
    P(b, PAINT); b.box(0, y0 + 0.03, cz, hw * 2 - 0.08, 0.04, L - 0.1, { color: 0x1a1b1d, bottom: true });
  }
  // 上下邊樑、角柱、角件
  for (const s of [-1, 1]) { b.box(s * (hw - 0.045), yt - 0.06, cz, 0.09, 0.12, L - 0.3, { color: cd }); b.box(s * (hw - 0.045), y0 + 0.08, cz, 0.09, 0.16, L - 0.3, { color: cd, bottom: true }); }
  for (const z of [T.z1 - 0.06, T.z0 + 0.06]) { b.box(0, yt - 0.06, z, hw * 2 - 0.3, 0.12, 0.1, { color: cd }); b.box(0, y0 + 0.08, z, hw * 2 - 0.3, 0.16, 0.1, { color: cd, bottom: true }); }
  for (const s of [-1, 1]) for (const z of [T.z1 - 0.08, T.z0 + 0.08]) {
    b.box(s * (hw - 0.08), y0 + T.H / 2, z, 0.16, T.H - 0.2, 0.16, { color: cd });
    for (const y of [y0 + 0.06, yt - 0.06]) { b.box(s * (hw - 0.09), y, z + (z > 0 ? 0.01 : -0.01), 0.18, 0.12, 0.18, { color: shade(c, 0.55) }); if (body) { P(b, MATTE); b.box(s * (hw + 0.002), y, z, 0.004, 0.05, 0.09, { color: 0x050505 }); b.box(s * (hw - 0.09), y, z + (z > 0 ? 0.102 : -0.102), 0.08, 0.05, 0.004, { color: 0x050505 }); P(b, PAINT); } }
  }
  if (body) { // 後車門：中縫、四根鎖桿、把手、鉸鏈；貨櫃編號
    const zr = T.z0 - 0.025; P(b, RUBBER); b.box(0, y0 + T.H / 2, zr, 0.03, T.H - 0.28, 0.02, { color: 0x0c0c0c });
    P(b, STEEL);
    for (const x of [-0.86, -0.32, 0.32, 0.86]) {
      b.tube([x, y0 + 0.12, zr - 0.035], [x, yt - 0.1, zr - 0.035], 0.022, 0.022, 6, { color: 0x6a6d72, round: false });
      for (const y of [y0 + 0.14, yt - 0.12]) b.box(x, y, zr - 0.03, 0.09, 0.07, 0.05, { color: 0x3a3c40 });
      for (const y of [y0 + 0.75, y0 + 1.6]) b.box(x, y, zr - 0.02, 0.07, 0.05, 0.04, { color: 0x4a4d52 });
      const hx = x + (x > 0 ? -0.2 : 0.2) * (Math.abs(x) > 0.5 ? 1 : -1); b.tube([x, y0 + 1.05, zr - 0.06], [hx, y0 + 1.05, zr - 0.07], 0.016, 0.016, 5, { color: 0x6a6d72 }); b.box(hx, y0 + 1.05, zr - 0.05, 0.05, 0.08, 0.03, { color: 0x3a3c40 });
    }
    for (const s of [-1, 1]) for (const y of [y0 + 0.4, y0 + 1.0, y0 + 1.6, yt - 0.4]) b.box(s * (hw - 0.05), y, zr - 0.02, 0.1, 0.08, 0.06, { color: 0x3a3c40 });
    P(b, PLASTIC); const tc = dkText ? 0x1a1a1a : 0xf2f2f2, code = o.code || 'HPLU 4829135';
    b.setM(Batch.M(0.6, yt - 0.32, zr - 0.012, 0, Math.PI, 0)); text7(b, code.slice(0, 4), 0, 0.07, 0, 0.1, tc); text7(b, code.slice(5), 0, -0.08, 0, 0.1, tc); b.setM(null);
    b.setM(Batch.M(-0.6, y0 + 0.7, zr - 0.012, 0, Math.PI, 0)); b.box(0, 0, 0, 0.3, 0.2, 0.004, { color: 0x9a9da2 }); for (let k = 0; k < 4; k++) b.box(0, 0.06 - k * 0.04, 0.003, 0.22, 0.012, 0.002, { color: 0x333333 }); b.setM(null); // 安全檢驗牌
    for (const s of [-1, 1]) { b.setM(Batch.M(s * (hw + 0.006), yt - 0.35, s > 0 ? T.z0 + 1.2 : T.z1 - 1.2, 0, s * H2, 0)); text7(b, code, 0, 0, 0, 0.11, tc); b.setM(null); }
  }
  // 底盤：主樑、側樑、橫樑、鎖頭、牽引插銷、輔助腳、懸吊、軸
  P(b, PAINT);
  for (const s of [-1, 1]) { b.box(s * 0.5, 1.12, -0.1, 0.03, 0.3, 12.3, { color: 0x1d1e20 }); b.box(s * 0.5, 1.27, -0.1, 0.16, 0.025, 12.3, { color: 0x232427 }); b.box(s * 0.5, 0.97, -0.1, 0.16, 0.025, 12.3, { color: 0x232427, bottom: true }); b.box(s * 1.17, 1.22, -0.05, 0.08, 0.16, 12.4, { color: 0x1d1e20, bottom: true }); }
  if (body) {
    for (let z = -6.0; z <= 6.0; z += 0.75) b.box(0, 1.2, z, 2.3, 0.08, 0.06, { color: 0x1a1b1d, bottom: true });
    P(b, PAINT); for (const s of [-1, 1]) for (const z of [T.z0 + 0.1, T.z1 - 0.1]) b.box(s * 1.12, 1.31, z, 0.1, 0.05, 0.1, { color: 0xd8a020 });
    for (const s of [-1, 1]) tape(b, s, 1.212, 1.25, -6.0, 6.0, 0.06);
    for (let z = -5.2; z <= 5.3; z += 2.6) for (const s of [-1, 1]) lamp(b, s * 1.215, 1.16, z, 0.012, 0.05, 0.08, AMBER, 0.6, lampE);
    P(b, STEEL); b.box(0, 1.24, T.king + 0.05, 1.0, 0.03, 1.5, { color: 0x3a3c40 }); b.cyl(0, 1.14, T.king, 0.045, 0.045, 0.18, 8, { color: 0x6a6d72 });
    P(b, PLASTIC); for (const s of [-1, 1]) b.box(s * 0.3, 1.42, T.z1 + 0.04, 0.1, 0.08, 0.06, { color: s > 0 ? 0xc0392b : 0x2a5fb0 }); b.box(0, 1.45, T.z1 + 0.04, 0.12, 0.12, 0.06, { color: 0x1a1a1a });
  }
  P(b, STEEL); const lg = T.leg;
  for (const s of [-1, 1]) { b.box(s * 0.62, 0.72, lg, 0.12, 0.56, 0.12, { color: 0x4a4d52 }); b.box(s * 0.62, 0.3, lg, 0.09, 0.32, 0.09, { color: 0x5a5d62 }); P(b, PLASTIC); b.box(s * 0.62, 0.09, lg, 0.3, 0.06, 0.24, { color: 0x1a1b1d, bottom: true }); P(b, STEEL); if (body) { b.tube([s * 0.62, 0.6, lg], [s * 0.5, 1.0, lg + 0.7], 0.022, 0.022, 5, { color: 0x4a4d52 }); b.tube([s * 0.62, 0.6, lg], [s * 0.5, 1.0, lg - 0.7], 0.022, 0.022, 5, { color: 0x4a4d52 }); } }
  if (body) { b.tube([-0.62, 0.86, lg], [0.62, 0.86, lg], 0.025, 0.025, 6, { color: 0x3a3c40 }); b.box(-0.73, 0.88, lg, 0.12, 0.16, 0.16, { color: 0x3a3c40 }); P(b, CHROME); poly(b, [[-0.79, 0.88, lg], [-0.96, 0.88, lg], [-0.96, 0.66, lg + 0.02]], 0.014, 0x9a9da2); }
  for (const z of T.axles) {
    P(b, STEEL); b.tube([-0.95, 0.5, z], [0.95, 0.5, z], 0.065, 0.065, 8, { color: 0x2a2b2e, round: false });
    for (const s of [-1, 1]) { b.box(s * 0.62, 0.86, z, 0.1, 0.26, 0.22, { color: 0x232427 }); if (body) for (let k = 0; k < 3; k++) b.box(s * 0.62, 0.6 + k * 0.035, z, 0.09, 0.03, 1.1 - k * 0.25, { color: 0x2f3034 }); }
  }
  for (const s of [-1, 1]) { guard(b, s, -2.45, 3.3, 1.2, [0.58, 0.88], 0xd8d8d2); flap(b, s * 1.02, T.axles[2] - 0.7, 0.42, 0.22, 0.98); }
  // 車尾：後橫樑、圓形尾燈、車牌與牌照燈、防撞桿
  P(b, PAINT); b.box(0, 1.05, -6.25, 2.42, 0.22, 0.1, { color: 0x26272a, bottom: true });
  for (const s of [-1, 1]) { [[0.58, RED], [0.8, RED], [1.02, AMBER]].forEach(q => { P(b, PLASTIC); b.disc(s * q[0], 1.05, -6.302, 0.07, 14, { axis: 'z', sign: -1, color: 0x111111 }); lampDisc(b, s * q[0], 1.05, -6.306, 0.055, -1, q[1], q[1] === RED ? 1.1 : 0.5, lampE); }); lamp(b, s * 0.36, 1.05, -6.304, 0.07, 0.07, 0.008, 0xf2f2f2, 0, lampE); }
  plate(b, 0, 0.86, -6.31, -1); underrun(b, -6.22, 0.52, 1.12, lod);
}
/* ================= 市區公車 ================= */
const BUS = { hw: 1.25, y0: 0.3, y1: 3.12, zf: 5.6, zb: -5.6, fa: 3.0, ra: -2.9, R: 0.48, wy0: 1.55, wy1: 2.62, d1: [3.72, 4.95], d2: [-0.58, 0.62] };
const busPanes = (() => {
  const fill = (a, z0, z1, n) => { const w = (z1 - z0 - 0.1 * (n - 1)) / n; for (let k = 0; k < n; k++) a.push([z0 + k * (w + 0.1), z0 + k * (w + 0.1) + w]); };
  const L = [[3.82, 5.0]], R = []; fill(L, -5.15, 3.66, 7);
  for (const p of L.slice(1)) { // 右側（車門側）用同一組窗格，碰到車門的地方切掉：兩側共用切點，模型比較省
    let a = p[0], b = p[1]; for (const d of [BUS.d2]) { if (b > d[0] - 0.1 && a < d[1] + 0.1) { if (a < d[0] - 0.1) R.push([a, d[0] - 0.1]); a = Math.max(a, d[1] + 0.1); } } if (b - a > 0.3) R.push([a, b]);
  }
  return { L, R };
})();
const busFF = (x, y) => -0.035 * (x / 1.25) * (x / 1.25) - (y > 2.62 ? (y - 2.62) * 0.16 : 0) - (y < 0.8 ? (0.8 - y) * 0.06 : 0);
const busFB = (x, y) => 0.03 * (x / 1.25) * (x / 1.25) + (y > 2.7 ? (y - 2.7) * 0.12 : 0);
const inR = (z, r) => z > r[0] && z < r[1];
function busShell(b, acc, WH, mode) {
  const B = BUS, zs = [B.d1[0], B.d1[1], B.d2[0], B.d2[1]]; if (mode !== 'lod') for (const p of busPanes.L.concat(busPanes.R)) zs.push(p[0], p[1]); // 遠處：車窗一整條深色，不必每片切開
  const skirt = [0x2a2c30, PLASTIC], band = [0x0a0b0c, GLOSS];
  shell(b, { hw: B.hw, y0: B.y0, y1: B.y1, rT: 0.17, rB: 0.05, reF: 0.12, reB: 0.12, xs: [0.55, 0.83, 0.95], ys: [0.62, 1.0, B.wy0, 1.75, B.wy1, 2.7, 2.93], zb: B.zb, zf: B.zf, fF: busFF, fFmin: -0.12, fB: busFB, fBmax: 0.08, zs,
    arches: [{ z: B.fa, R: 0.6, yc: B.R, xi: 0.83 }, { z: B.ra, R: 0.6, yc: B.R, xi: 0.55 }], inner: c => c.y > 2.6 ? 0xe4e5e2 : 0xc9ccd0, innerE: 0.22, // 車內燈：晚上從外面看是亮的
    col(part, c) {
      const ax = Math.abs(c.x);
      if (part === 'F') { if (ax < 0.95 && c.y > 1.0 && c.y < B.wy1) return 'G'; if (ax < 0.95 && c.y > 2.7 && c.y < 2.93) return [0x050506, GLOSS]; if (c.y < 1.0) return c.y < 0.62 ? skirt : acc; return WH; }
      if (part === 'K') { if (ax < 0.83 && c.y > 1.75 && c.y < B.wy1) return 'G'; if (ax < 0.83 && c.y > B.wy1 && c.y < 2.93) return [0x050506, GLOSS]; if (c.y < 0.62) return skirt; if (ax < 0.83 && c.y < 1.55) return [0x1a1b1e, PLASTIC]; return WH; }
      if (c.tag === 'L' || c.tag === 'R') {
        if (c.tag === 'R' && c.y < B.wy1 && (inR(c.z, B.d1) || inR(c.z, B.d2))) return c.mode === 'lod' ? [0x202a33, GLASSP] : null;
        if (c.y > B.wy0 && c.y < B.wy1 && !c.end) return (c.tag === 'L' ? busPanes.L : busPanes.R).some(p => inR(c.z, p)) ? 'G' : band;
        if (c.y < 0.62) return skirt;
      }
      if (c.tag === 'B') return [0x1a1a1c, MATTE];
      return WH;
    } }, mode);
}
function busBuild(b, acc, o, mode) {
  const B = BUS; acc = o.wreck ? 0x232325 : acc;
  busShell(b, acc, o.wreck ? 0x2a2a2c : WHITE, mode); if (mode === 'glass') return;
  const lod = mode === 'lod', body = !lod, lampE = o.wreck ? 0 : 1, hw = B.hw, zf = B.zf, zb = B.zb, fz = (x, y) => zf + busFF(x, y), bz = (x, y) => zb + busFB(x, y);
  const acc2 = o.wreck ? 0x232325 : 0x9ccc3c;
  // 側面的波浪飾帶（深色主色＋一條細的亮綠）
  if (body || lod) for (const s of [-1, 1]) {
    const yc = z => 1.31 + 0.09 * Math.sin(z * 0.42 + 0.6) + 0.04 * Math.sin(z * 1.1);
    const strip = (lo, hi, col) => { let run = []; const flush = () => { if (run.length > 1) b.surf(run, { color: col, flip: s > 0 }); run = []; };
      for (let z = -5.32; z <= 5.33; z += lod ? 0.5 : 0.2) { if (s < 0 && (inR(z, [B.d1[0] - 0.02, B.d1[1] + 0.02]) || inR(z, [B.d2[0] - 0.02, B.d2[1] + 0.02]))) { flush(); continue; } const y = yc(z); run.push([[s * (hw + 0.004), Math.max(1.09, y + lo), z], [s * (hw + 0.004), Math.min(1.53, y + hi), z]]); } flush(); };
    P(b, PAINT); strip(-0.1, 0.1, acc); strip(-0.17, -0.125, acc2);
  }
  // 車頭：頭燈、方向燈、保險桿、霧燈、車牌、擋風玻璃中柱與膠條、雨刷、兔耳後照鏡
  for (const s of [-1, 1]) {
    const lx = s * 0.88, ly = 0.78, z = fz(0.88, ly) + 0.012;
    P(b, GLOSS); b.box(lx, ly, z, 0.46, 0.2, 0.03, { color: 0x0e0f12 });
    for (const q of [-0.1, 0.1]) { lampDisc(b, lx + q, ly, z + 0.02, 0.055, 1, 0xffffff, 2, lampE); P(b, CHROME); b.disc(lx + q, ly, z + 0.017, 0.07, 14, { axis: 'z', sign: 1, color: 0x4a4d52 }); }
    lamp(b, lx, ly + 0.13, z + 0.006, 0.42, 0.025, 0.012, 0xf4f8ff, 1.3, lampE); lamp(b, s * 1.16, ly, fz(1.16, ly) - 0.01, 0.1, 0.18, 0.05, AMBER, 0.5, lampE);
    lampDisc(b, s * 0.85, 0.47, zf + 0.085, 0.045, 1, 0xfff4d6, 0.4, lampE);
  }
  P(b, PLASTIC); b.box(0, 0.47, zf + 0.0, 2.46, 0.3, 0.16, { color: BLACK, bottom: true }); plate(b, 0, 0.5, zf + 0.09, 1);
  if (body) {
    P(b, RUBBER); b.tube([0, 1.0, fz(0, 1.0) + 0.01], [0, B.wy1, fz(0, B.wy1) + 0.01], 0.03, 0.03, 5, { color: BLACK, round: false });
    const ln = (ax, ay, bx, by) => { const n = 6; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, x0 = U.lerp(ax, bx, t0), ya = U.lerp(ay, by, t0), x1 = U.lerp(ax, bx, t1), yb = U.lerp(ay, by, t1); b.tube([x0, ya, fz(x0, ya) + 0.008], [x1, yb, fz(x1, yb) + 0.008], 0.025, 0.025, 4, { color: BLACK, round: false }); } };
    ln(-0.95, 1.0, 0.95, 1.0); ln(-0.95, B.wy1, 0.95, B.wy1); ln(-0.95, 1.0, -0.95, B.wy1); ln(0.95, 1.0, 0.95, B.wy1);
    P(b, PLASTIC); for (const x of [-0.78, 0.08]) { b.tube([x, 1.05, fz(x, 1.05) + 0.03], [x + 0.55, 1.85, fz(x + 0.5, 1.85) + 0.03], 0.012, 0.012, 4, { color: 0x0a0a0a, round: false }); b.cyl(x, 1.04, fz(x, 1.04) + 0.02, 0.03, 0.03, 0.03, 6, { color: 0x111111 }); }
  }
  for (const s of [-1, 1]) { // 兔耳鏡：從車頂前角伸出、彎到擋風玻璃前面
    P(b, PLASTIC); poly(b, [[s * 1.16, 2.98, zf - 0.28], [s * 1.28, 3.0, zf + 0.02], [s * 1.34, 2.82, zf + 0.3], [s * 1.34, 2.6, zf + 0.34]], 0.022, 0x111112, 6);
    b.ell(s * 1.34, 2.34, zf + 0.33, 0.07, 0.24, 0.11, { color: 0x111112, w: 8, h: 6 }); if (body) { b.pbr(0.04, 1, 0); b.box(s * 1.34, 2.34, zf + 0.22, 0.1, 0.36, 0.006, { color: 0xa9b8c6 }); }
  }
  // 車頂：冷氣機、逃生天窗、排水槽
  shell(b, { hw: 0.92, y0: B.y1 - 0.03, y1: B.y1 + 0.3, rT: 0.1, rB: 0.02, reF: 0.13, reB: 0.12, xs: [0.4], ys: [B.y1 + 0.14], zb: -1.9, zf: 1.5, zs: [], inner: null, col: () => 0xdfe0dc }, mode);
  if (body) {
    P(b, PLASTIC); for (const z of [-1.2, -0.2, 0.8]) for (const x of [-0.45, 0.45]) { b.disc(x, B.y1 + 0.275, z, 0.26, 16, { axis: 'y', sign: 1, color: 0x1a1b1d }); for (let k = 0; k < 4; k++) b.box(x, B.y1 + 0.278, z - 0.18 + k * 0.12, 0.48, 0.008, 0.016, { color: 0x6a6d72 }); }
    for (const s of [-1, 1]) for (let z = -1.6; z < 1.3; z += 0.12) b.box(s * 0.925, B.y1 + 0.14, z, 0.006, 0.16, 0.05, { color: 0x3a3c40 });
    P(b, PAINT); for (const z of [3.2, -3.6]) { b.box(0, B.y1 + 0.02, z, 0.8, 0.05, 0.7, { color: 0xc9ccd0 }); b.box(0, B.y1 + 0.05, z, 0.66, 0.02, 0.56, { color: 0xa9adb3 }); }
    for (const s of [-1, 1]) b.box(s * (hw - 0.1), B.y1 + 0.005, 0, 0.03, 0.03, 10.6, { color: 0xb8bcc2 });
  }
  // 側面：輪拱飾條、側標誌燈、油箱蓋、無障礙標誌
  for (const s of [-1, 1]) {
    for (let z = -4.6; z <= 4.4; z += 2.25) lamp(b, s * (hw + 0.006), 0.5, z, 0.012, 0.05, 0.09, AMBER, 0.6, lampE);
    if (body) { P(b, RUBBER); for (const zc of [B.fa, B.ra]) for (let k = 0; k < 12; k++) { const t0 = k / 12 * Math.PI, t1 = (k + 1) / 12 * Math.PI; b.tube([s * (hw + 0.006), B.R + 0.6 * Math.sin(t0), zc + 0.6 * Math.cos(t0)], [s * (hw + 0.006), B.R + 0.6 * Math.sin(t1), zc + 0.6 * Math.cos(t1)], 0.022, 0.022, 4, { color: 0x111112, round: false }); } }
  }
  if (body) {
    P(b, PAINT); b.box(hw + 0.005, 0.9, -4.3, 0.006, 0.3, 0.32, { color: 0xdadbd7 }); P(b, MATTE); b.box(hw + 0.008, 0.9, -4.3, 0.004, 0.3, 0.008, { color: 0x333333 });
    b.setM(Batch.M(-hw - 0.006, 1.32, 0.86, 0, -H2, 0)); P(b, PLASTIC); b.box(0, 0, 0, 0.26, 0.26, 0.004, { color: 0x1f5fb8 }); const w = 0xf8f8f8; b.ell(0.01, 0.075, 0.004, 0.022, 0.022, 0.004, { color: w, w: 8, h: 4 }); b.box(0.005, 0.02, 0.004, 0.02, 0.07, 0.004, { color: w }); b.box(0.03, -0.01, 0.004, 0.05, 0.016, 0.004, { color: w }); for (let k = 0; k < 10; k++) { const a0 = k / 10 * TAU, a1 = (k + 1) / 10 * TAU; b.tube([-0.02 + Math.cos(a0) * 0.055, -0.055 + Math.sin(a0) * 0.055, 0.004], [-0.02 + Math.cos(a1) * 0.055, -0.055 + Math.sin(a1) * 0.055, 0.004], 0.008, 0.008, 3, { color: w, round: false }); } b.setM(null);
  }
  // 車尾：直立尾燈、第三煞車燈、引擎散熱格柵、保險桿、車牌
  for (const s of [-1, 1]) {
    const x = s * 1.06, z = bz(1.06, 1.0) - 0.015; P(b, GLOSS); b.box(x, 1.05, z, 0.22, 0.8, 0.03, { color: 0x0e0f12 });
    lamp(b, x, 1.36, z - 0.016, 0.18, 0.16, 0.01, RED, 1.1, lampE); lamp(b, x, 1.16, z - 0.016, 0.18, 0.14, 0.01, AMBER, 0.5, lampE); lamp(b, x, 0.96, z - 0.016, 0.18, 0.14, 0.01, RED, 1.1, lampE); lamp(b, x, 0.77, z - 0.016, 0.18, 0.1, 0.01, 0xf2f2f2, 0, lampE);
  }
  lamp(b, 0, 2.97, bz(0, 2.97) - 0.01, 0.5, 0.04, 0.02, RED, 1.2, lampE);
  if (body) { P(b, PLASTIC); for (let k = 0; k < 8; k++) b.box(0, 0.72 + k * 0.095, bz(0, 0.8) - 0.012, 1.5, 0.035, 0.02, { color: 0x2c2e33 }); }
  P(b, PLASTIC); b.box(0, 0.46, zb - 0.0, 2.46, 0.28, 0.16, { color: BLACK, bottom: true }); plate(b, 0, 0.55, zb - 0.09, -1);
  if (!body) return;
  // 車內：低地板／後段高地板、輪拱、座椅、立桿、扶手橫桿與拉環、天花板燈條、駕駛座、刷卡機
  P(b, MATTE); b.box(0, 0.38, 2.15, 2.4, 0.04, 6.3, { color: 0x50535a, bottom: true }); b.box(0, 0.78, -3.2, 2.4, 0.04, 4.4, { color: 0x50535a, bottom: true }); b.box(0, 0.58, -1.0, 2.4, 0.4, 0.04, { color: 0x3a3c40 });
  P(b, PAINT); b.box(0, 0.8, -1.0, 2.36, 0.02, 0.05, { color: 0xe8b320 });
  P(b, MATTE); for (const [zc, xi] of [[B.fa, 0.83], [B.ra, 0.55]]) for (const s of [-1, 1]) { b.box(s * (xi + hw) / 2, 1.13, zc, hw - xi - 0.03, 0.04, 1.22, { color: 0x6a6d72 }); b.box(s * xi, 0.76, zc, 0.04, 0.74, 1.22, { color: 0x6a6d72 }); } // 車內的輪拱蓋（後輪是雙輪，比較寬）
  const seat = (x, z, yF) => { P(b, PLASTIC); b.box(x, yF + 0.45, z, 0.42, 0.09, 0.42, { color: 0x2a5ca8 }); b.setM(Batch.M(x, yF + 0.82, z - 0.21, -0.12, 0, 0)); b.box(0, 0, 0, 0.42, 0.62, 0.07, { color: 0x2a5ca8 }); b.box(0, 0.22, -0.045, 0.4, 0.14, 0.02, { color: 0x1f4a8a }); b.setM(null); b.box(x, yF + 0.22, z, 0.06, 0.42, 0.06, { color: 0x2a2b2e }); P(b, CHROME); b.tube([x - 0.18, yF + 1.12, z - 0.24], [x + 0.18, yF + 1.12, z - 0.24], 0.012, 0.012, 4, { color: 0xc9ccd1 }); };
  const seats = [];
  for (const z of [2.75, 1.95, 1.15]) seats.push([0.62, z, 0.38], [1.04, z, 0.38]);
  for (const z of [2.75, 1.95]) seats.push([-0.62, z, 0.38], [-1.04, z, 0.38]);
  for (const z of [-1.55, -2.35, -3.15, -3.95, -4.75]) seats.push([0.62, z, 0.78], [1.04, z, 0.78], [-0.62, z, 0.78], [-1.04, z, 0.78]);
  for (const q of seats) seat(q[0], q[1], q[2]);
  P(b, PAINT); for (const z of [3.5, 2.35, 1.55, 0.7, -0.9, -1.95, -3.55]) for (const s of [-1, 1]) b.tube([s * 0.4, z < -1 ? 0.8 : 0.4, z], [s * 0.4, 2.96, z], 0.02, 0.02, 6, { color: 0xe8b320, round: false });
  P(b, CHROME); for (const s of [-1, 1]) { b.tube([s * 0.42, 2.74, -5.0], [s * 0.42, 2.74, 4.1], 0.016, 0.016, 6, { color: 0xc9ccd1 }); for (let z = -4.8; z < 4.0; z += 0.5) { P(b, PLASTIC); b.tube([s * 0.42, 2.73, z], [s * 0.42, 2.52, z], 0.006, 0.006, 3, { color: 0x1a1a1a, round: false }); b.box(s * 0.42, 2.48, z, 0.012, 0.09, 0.1, { color: 0xe8b320 }); P(b, CHROME); } }
  b.pbr(0.4, 0, 0.9); for (const s of [-1, 1]) b.box(s * 0.72, 3.0, -0.4, 0.12, 0.012, 9.6, { color: 0xf4f6ff });
  P(b, MATTE); b.box(0.62, 0.5, 4.75, 1.0, 0.24, 1.0, { color: 0x3a3c40 }); P(b, PLASTIC); b.box(0.62, 1.05, 4.6, 0.46, 0.1, 0.46, { color: 0x2a2b2e }); b.box(0.62, 1.4, 4.36, 0.46, 0.6, 0.08, { color: 0x2a2b2e });
  b.box(0, 1.22, 5.3, 2.2, 0.24, 0.45, { color: 0x2a2b2e }); b.pbr(0.4, 0, lampE * 0.4); b.box(0.62, 1.36, 5.16, 0.36, 0.06, 0.006, { color: 0x7fd6ff }); P(b, PLASTIC);
  wheelRing(b, [0.62, 1.42, 5.02], 0.24, 0.35); b.tube([0.62, 1.42, 5.02], [0.62, 1.2, 5.2], 0.035, 0.04, 6, { color: 0x151517, round: false });
  b.box(-0.2, 1.0, 4.55, 0.22, 0.7, 0.2, { color: 0x3a3c40 }); b.pbr(0.3, 0, lampE * 0.8); b.box(-0.2, 1.3, 4.66, 0.14, 0.1, 0.006, { color: 0x3fd67a }); P(b, PLASTIC);
  P(b, CHROME); b.tube([0.2, 0.62, 4.25], [0.2, 2.95, 4.25], 0.018, 0.018, 6, { color: 0xc9ccd1, round: false }); b.pbr(0.06, 0.9, 0); b.box(0.62, 1.55, 4.22, 0.82, 0.8, 0.01, { color: 0x3a4652 });
  if (o.pax) { // 乘客：坐在位子上的上半身
    const pick = o.pax === 2 ? [0, 3, 5, 6, 9, 11, 13, 14, 17, 19, 20, 23, 25] : [1, 4, 8, 13, 18, 22];
    pick.forEach((i, k) => { const q = seats[i % seats.length]; bust(b, q[0], q[1] - 0.06, q[2] + 1.2, null, (k * 7 + i) % 5); });
  }
}
const BUS_SEAT = [0.62, 4.5, 1.84, [0.62, 1.42, 5.02]];

/* ================= 各車種資料 ================= */
const wl = (z, R, w, steer, dual, tr) => dual ? [[tr, R, z, R, w, steer], [-tr, R, z, R, w, steer], [tr - 0.31, R, z, R, w, steer], [-tr + 0.31, R, z, R, w, steer]] : [[tr, R, z, R, w, steer], [-tr, R, z, R, w, steer]];
const cabTop = (zf, d, y1, lz) => lz > zf - 0.12 ? y1 - 0.12 : y1; // 車室頂；最前面圓角往下一點
const BIG = MD.BIG = {
  bus: { build: busBuild, seat: BUS_SEAT, len: 11.2, wid: 2.5, fa: BUS.fa, ra: BUS.ra, R: BUS.R, door: 4.35, beam: 1.15,
    wheels: [].concat(wl(BUS.fa, BUS.R, 0.29, true, false, 1.03), wl(BUS.ra, BUS.R, 0.27, false, true, 1.04)),
    top: lz => Math.abs(lz) > 5.42 ? 2.9 : (lz > -1.85 && lz < 1.42) ? BUS.y1 + 0.3 : BUS.y1, paint: [0x13897d, 0xe0762a, 0x2366b5] },
  dump: { build: dumpTruck, seat: CAB_SEAT(DUMP.zf), len: 8.6, wid: 2.5, fa: DUMP.fa, ra: (DUMP.r1 + DUMP.r2) / 2, R: 0.52, door: DUMP.zf - 0.8, beam: 1.1,
    wheels: [].concat(wl(DUMP.fa, 0.52, 0.3, true, false, 1.05), wl(DUMP.r1, 0.52, 0.27, false, true, 1.06), wl(DUMP.r2, 0.52, 0.27, false, true, 1.06)),
    top: lz => lz > DUMP.zf - DUMP.d ? cabTop(DUMP.zf, DUMP.d, DUMP.y1, lz) : lz > 1.95 ? 1.1 : 2.5,
    combos: [[0xf2f2ee, 0xc8641e, 1], [0x2a5fa8, 0x3a6b3a, 2], [0xe8c21a, 0x5a5d62, 1], [0x3a7a4a, 0x9a2a22, 1]] },
  tanker: { build: tanker, seat: CAB_SEAT(TANK.zf), len: 9.4, wid: 2.5, fa: TANK.fa, ra: (TANK.r1 + TANK.r2) / 2, R: 0.52, door: TANK.zf - 0.8, beam: 1.1,
    wheels: [].concat(wl(TANK.fa, 0.52, 0.3, true, false, 1.05), wl(TANK.r1, 0.52, 0.27, false, true, 1.06), wl(TANK.r2, 0.52, 0.27, false, true, 1.06)),
    top: lz => lz > TANK.zf - TANK.d ? cabTop(TANK.zf, TANK.d, TANK.y1, lz) : (lz > -4.2 && lz < 2.2) ? TANK.cy + TANK.ry + 0.04 : 1.1,
    combos: [[0xf2f2ee, 0xc9ccd1, 0xc0392b], [0xc0392b, 0xf0f0ec, 0x1f5fb8], [0x1f4f8a, 0xc9ccd1, 0xe8b320]] },
  semi: { build: semiTractor, seat: CAB_SEAT(SEMI.zf), len: 6.3, wid: 2.5, fa: SEMI.fa, ra: (SEMI.r1 + SEMI.r2) / 2, R: 0.52, hitch: SEMI.hitch, door: SEMI.zf - 0.8, beam: 1.1,
    wheels: [].concat(wl(SEMI.fa, 0.52, 0.3, true, false, 1.05), wl(SEMI.r1, 0.52, 0.27, false, true, 1.06), wl(SEMI.r2, 0.52, 0.27, false, true, 1.06)),
    top: lz => lz > 1.75 ? (lz > 2.55 ? cabTop(SEMI.zf, SEMI.d, SEMI.y1, lz) : SEMI.y1 + 0.47 - (lz - 1.75) * 0.55) : lz > SEMI.zf - SEMI.d ? SEMI.y1 + 0.47 : lz > -0.3 ? 1.12 : (lz > SEMI.hitch - 0.48 && lz < SEMI.hitch + 0.48) ? 1.32 : 1.1,
    paint: [0xf2f2ee, 0xb51f24, 0x1f4f8a, 0x2f6b3a, 0xe8c21a] },
  trailer: { build: containerTrailer, seat: null, len: 12.6, wid: 2.5, king: TRL.king, ra: TRL.axles[1], R: 0.5, noGlass: true, noBeam: true,
    wheels: [].concat(...TRL.axles.map(z => wl(z, 0.5, 0.27, false, true, 1.05))),
    top: lz => Math.abs(lz) < 6.05 ? TRL.y0 + TRL.H : 1.3, paint: [0x8f2a1e, 0x1f4f8a, 0x2f6b3a, 0x8a8f95, 0xc4602a, 0x6b2440, 0xe9e7e0] },
};
for (const k in BIG) { const B = BIG[k]; let roof = 0; for (let z = -B.len / 2; z <= B.len / 2; z += 0.25) roof = Math.max(roof, B.top(z)); B.roof = roof; B.info = { wheels: B.wheels, roof, glass: !B.noGlass }; }
const CODES = ['HPLU 4829135', 'CEFU 2207418', 'ELPU 5163902', 'FUHU 7731046', 'PCLU 3398527', 'LEHU 6012384', 'UCPU 9145570'];
/* 新車的顏色與選項（entities.js 生成時呼叫） */
MD.isBig = t => !!BIG[t];
MD.bigPaint = function (type, gopt) {
  const B = BIG[type];
  if (B.combos) { const c = U.pick(B.combos); if (type === 'dump') { gopt.bc = c[1]; gopt.load = c[2]; } else { gopt.bc = c[1]; gopt.acc = c[2]; } return c[0]; }
  const i = U.randi(0, B.paint.length - 1); if (type === 'trailer') gopt.code = CODES[i % CODES.length]; if (type === 'bus') { gopt.pax = U.pick([1, 2, 2]); gopt.route = U.randi(0, ROUTES.length - 1); }
  return B.paint[i];
};

/* ================= 包住 models.js 原本的函式 ================= */
const baseGeo = MD.vehGeo, baseGlass = MD.glassGeo, baseDrv = MD.driverGeo, baseInfo = MD.vehInfo, baseTop = MD.carTop;
MD.vehGeo = function (type, color, o) {
  const B = BIG[type]; if (!B) return baseGeo(type, color, o);
  o = o || {}; const mode = o.lod ? 'lod' : 'body', key = 'BV' + [type, color, o.wreck ? 1 : 0, mode, o.bc || 0, o.acc || 0, o.load || 0, o.wreck ? 0 : (o.pax || 0), o.code || ''].join('|');
  return cg(key, b => B.build(b, color, o, mode));
};
MD.glassGeo = type => BIG[type] ? cg('BG' + type, b => BIG[type].build(b, 0xffffff, {}, 'glass')) : baseGlass(type);
MD.driverGeo = (type, kind) => { const B = BIG[type]; if (!B) return baseDrv(type, kind); return cg('BD' + type + '|' + kind, b => { const s = B.seat; if (s) bust(b, s[0], s[1], s[2], s[3], kind); }); };
MD.vehInfo = t => BIG[t] ? BIG[t].info : baseInfo(t);
MD.carTopBase = baseTop; // 主程式有沒有爬車頂的功能（測試用）
MD.carTop = function (type, lz) { const B = BIG[type]; if (B) return B.top(lz); return baseTop ? baseTop(type, lz) : 1.2; };

/* ================= 公車的車門與 LED 路線看板（另外的小網格，可以動） ================= */
const ROUTES = MD.BUS_ROUTES = [['132', '中壢火車站'], ['115', '中央大學'], ['5089', '中原大學'], ['170', '內壢火車站'], ['168', '平鎮・龍岡'], ['9', '青埔・高鐵站'], ['137', '觀音・新屋']];
const texC = new Map();
function ledMat(text, w, h, small) {
  const key = text + '|' + w + '|' + h; let m = texC.get(key); if (m) return m;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = '#050505'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#ffae1a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold ' + Math.round(h * (small ? 0.62 : 0.74)) + 'px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
  x.fillText(text, w / 2, h / 2 + 1, w - 8);
  x.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 0; i < w; i += 3) x.fillRect(i, 0, 1, h); for (let j = 0; j < h; j += 3) x.fillRect(0, j, w, 1); // LED 點陣
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
  m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); texC.set(key, m); return m;
}
let leafGeo = null;
function doorLeaf() { // 一片車門：外框、深色玻璃、膠條、裡面的扶手
  if (leafGeo) return leafGeo; const b = new Batch();
  P(b, PAINT); b.box(0, 0, 0, 0.03, 2.26, 0.6, { color: 0xdcdcd8 });
  b.pbr(0.06, 0.9, 0); b.box(-0.018, 0.12, 0, 0.012, 1.86, 0.48, { color: 0x1c2630 });
  P(b, RUBBER); b.box(-0.02, 0, -0.3, 0.02, 2.26, 0.03, { color: 0x0c0c0c });
  P(b, CHROME); b.tube([0.03, -0.3, -0.18], [0.03, 0.7, -0.18], 0.014, 0.014, 5, { color: 0xc9ccd1 });
  leafGeo = b.geo(); return leafGeo;
}
MD.bigDecor = function (v) {
  if (v.type !== 'bus') return null;
  const r = ROUTES[(v.gopt.route || 0) % ROUTES.length], g = v.g, parts = { doors: [], signs: [] };
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.22), ledMat(r[0] + '  ' + r[1], 512, 60)); front.position.set(0, 2.815, BUS.zf + busFF(0, 2.815) + 0.012); g.add(front);
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.22), ledMat(r[0], 180, 64)); rear.position.set(0, 2.78, BUS.zb + busFB(0, 2.78) - 0.012); rear.rotation.y = Math.PI; g.add(rear);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.2), ledMat(r[0] + ' ' + r[1], 420, 88, true)); side.position.set(-BUS.hw + 0.07, 2.4, 3.05); side.rotation.y = -H2; g.add(side);
  parts.signs.push(front, rear, side);
  for (const d of [BUS.d1, BUS.d2]) { const zc = (d[0] + d[1]) / 2; for (const s of [-1, 1]) { const m = new THREE.Mesh(doorLeaf(), G.mat.pbr); m.position.set(-BUS.hw + 0.02, 1.49, zc + s * 0.3); m.scale.z = s; m.userData = { zc, s }; g.add(m); parts.doors.push(m); } }
  return parts;
};
/* 車門打開的程度 k（0～1）：先往外推、再往兩邊滑開 */
MD.bigPose = function (v, show) {
  const P2 = v.parts; if (!P2) return;
  for (const m of P2.signs) m.visible = show;
  const k = v.doorK || 0, out = Math.min(1, k * 3), sl = U.clamp((k - 0.2) / 0.8, 0, 1), e = sl * sl * (3 - 2 * sl);
  for (const m of P2.doors) { m.visible = show; const u = m.userData; m.position.x = -BUS.hw + 0.02 - 0.09 * out; m.position.z = u.zc + u.s * (0.3 + 0.56 * e); }
};

/* ================= 大車輪胎：鋼圈、輪轂螺帽、深胎紋；後輪是雙輪 ================= */
function twGeo(hi) {
  const b = new Batch(), sg = hi ? 22 : 10;
  b.setM(Batch.M(0, 0, 0, 0, 0, -H2));
  P(b, RUBBER); b.cyl(0, 0, 0, 1, 1, 0.78, sg, { caps: false, color: 0x141416 });
  if (hi) for (const y of [-0.27, -0.09, 0.09, 0.27]) b.cyl(0, y, 0, 1.008, 1.008, 0.045, sg, { caps: false, color: 0x07070a });
  b.cyl(0, 0.44, 0, 1, 0.9, 0.12, sg, { caps: false, color: 0x141416 }); b.cyl(0, -0.44, 0, 0.9, 1, 0.12, sg, { caps: false, color: 0x141416 });
  b.cyl(0, 0.5, 0, 0.9, 0.6, 0.012, sg, { caps: false, color: 0x18181b }); b.disc(0, -0.5, 0, 0.9, 8, { axis: 'y', sign: -1, color: 0x0c0c0d });
  P(b, STEEL); b.cyl(0, 0.46, 0, 0.6, 0.58, 0.08, sg, { caps: false, color: 0xc9ccd0 }); b.disc(0, 0.4, 0, 0.58, sg, { axis: 'y', sign: 1, color: 0xd4d6d8 });
  if (hi) { P(b, MATTE); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; b.disc(Math.cos(a) * 0.4, 0.405, Math.sin(a) * 0.4, 0.075, 8, { axis: 'y', sign: 1, color: 0x101012 }); } }
  P(b, STEEL); b.cyl(0, 0.46, 0, 0.23, 0.21, 0.12, hi ? 14 : 8, { color: 0x4a4d52 });
  if (hi) { P(b, CHROME); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; b.cyl(Math.cos(a) * 0.17, 0.53, Math.sin(a) * 0.17, 0.026, 0.026, 0.05, 6, { color: 0xd8dade }); } b.ell(0, 0.54, 0, 0.1, 0.05, 0.1, { color: 0xd8dade, w: 10, h: 4, t1: H2 }); }
  b.setM(null); return b.geo();
}
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), CW = new THREE.Color(1, 1, 1), CD = new THREE.Color(0.12, 0.12, 0.12);
const NL = 420, NHI = 160;
const baseInit = MD.initWheels;
MD.initWheels = function (scene) {
  baseInit(scene);
  const mk = (hi, n) => { const w = new THREE.InstancedMesh(twGeo(hi), G.mat.pbr, n); w.frustumCulled = false; w.count = 0; w.castShadow = false; for (let i = 0; i < n; i++) w.setColorAt(i, CW); scene.add(w); return w; };
  MD.twLo = mk(false, NL); MD.twHi = mk(true, NHI);
};
const baseUW = MD.updateWheels;
MD.updateWheels = function (dt) {
  baseUW(dt);
  const m = MD.twLo; if (!m) return;
  const mh = MD.twHi, pl = G.player, bm = MD.beamMesh, beams = bm && bm.visible; let n = 0, nh = 0, nb = bm ? bm.count : 0;
  for (const v of G.vehicles) {
    const B = BIG[v.type]; if (!B || !v.g.visible) continue;
    v.spin = (v.spin || 0) + v.speed * dt;
    M1.makeRotationY(v.yaw); M1.setPosition(v.x, v.g.position.y, v.z);
    const ddx = v.x - pl.x, ddz = v.z - pl.z, near = ddx * ddx + ddz * ddz < 1600;
    for (const w of B.wheels) {
      const left = w[0] >= 0, sp = v.spin / w[3];
      M2.makeTranslation(w[0], w[1], w[2]); M3.makeRotationY((w[5] ? -v.steer * 0.45 : 0) + (left ? 0 : Math.PI)); M2.multiply(M3);
      M3.makeRotationX(left ? sp : -sp); M2.multiply(M3); M3.makeScale(w[4], w[3], w[3]); M2.multiply(M3); M2.premultiply(M1);
      if (near && nh < NHI) { mh.setMatrixAt(nh, M2); mh.setColorAt(nh, v.dead ? CD : CW); nh++; }
      else if (n < NL) { m.setMatrixAt(n, M2); m.setColorAt(n, v.dead ? CD : CW); n++; }
    }
    if (beams && nb < 120 && !v.dead && !B.noBeam && (v.ai || v.driver === 'player')) {
      const l = v.spec.len / 2; M2.makeRotationY(v.yaw); M3.makeScale(B.beam || 1.1, 1, 1.15); M2.multiply(M3);
      M2.setPosition(v.x + Math.sin(v.yaw) * l, v.y + 0.075, v.z + Math.cos(v.yaw) * l); bm.setMatrixAt(nb++, M2);
    }
  }
  m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  mh.count = nh; mh.instanceMatrix.needsUpdate = true; if (mh.instanceColor) mh.instanceColor.needsUpdate = true;
  if (bm) { bm.count = nb; bm.instanceMatrix.needsUpdate = true; }
};

/* ================= 預先建好模型（一次一個，趁空檔做，第一次遇到大車才不會卡一下） ================= */
const warmQ = [];
for (const t of ['bus', 'semi', 'trailer', 'dump', 'tanker']) {
  const B = BIG[t];
  if (B.combos) for (const c of B.combos) { const o = t === 'dump' ? { bc: c[1], load: c[2] } : { bc: c[1], acc: c[2] }; warmQ.push([t, c[0], o]); }
  else B.paint.forEach((p, i) => { if (t === 'bus') { warmQ.push([t, p, { pax: 1 }]); warmQ.push([t, p, { pax: 2 }]); } else warmQ.push([t, p, t === 'trailer' ? { code: CODES[i % CODES.length] } : {}]); });
}
MD.bigWarm = function (budgetMs) { // 每次呼叫最多花 budgetMs 毫秒
  const t0 = performance.now();
  while (warmQ.length && performance.now() - t0 < (budgetMs || 4)) { const q = warmQ.shift(); MD.vehGeo(q[0], q[1], Object.assign({ lod: 1 }, q[2])); MD.vehGeo(q[0], q[1], q[2]); MD.glassGeo(q[0]); }
  return warmQ.length;
};

/* 標題畫面等空檔（瀏覽器閒置時）慢慢建；玩的時候幾乎沒有空檔，就等真的遇到再建 */
function idleWarm(dl) { while (warmQ.length && dl.timeRemaining() > 30) MD.bigWarm(1); if (warmQ.length) window.requestIdleCallback(idleWarm); }
if (typeof window !== 'undefined' && window.requestIdleCallback) setTimeout(() => window.requestIdleCallback(idleWarm), 2500);

/* ================= 柴油引擎聲、氣喇叭 ================= */
const baseEngine = Sfx.engine;
Sfx.engine = function (on, ratio, scooter) {
  const v = G.player && G.player.veh;
  if (!on || !v || !BIG[v.type] || !this.ctx) return baseEngine.call(this, on, ratio, scooter);
  const t = this.ctx.currentTime, sp = Math.abs(v.speed), gear = Math.min(5, Math.floor(sp / 4.2)), inG = (sp - gear * 4.2) / 4.2; // 換檔：每一檔轉速從低爬到高
  this.eg.gain.setTargetAtTime(0.11, t, 0.08);
  this.eo.frequency.setTargetAtTime(30 + (sp < 0.5 ? 0 : 14 + inG * 30) + gear * 3, t, 0.08);
  this.ef.frequency.setTargetAtTime(220 + inG * 380 + gear * 30, t, 0.08);
};
Sfx.airHorn = function (v) { v = v === undefined ? 1 : v; this.tone(196, 0.7, 0.3 * v, 'sawtooth'); this.tone(247, 0.7, 0.24 * v, 'sawtooth'); }; // 大車的氣喇叭（低沉）
Sfx.airBrake = function (v) { this.noise(0.55, 0.32 * v, 3200, 'highpass'); };
})();
