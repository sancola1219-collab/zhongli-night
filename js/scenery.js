/* 街景：圍牆、障礙物、草地、樹木。
   每個區塊（256 m）把道路、建築、攤子都建好以後，cityb.js 會呼叫 W.decorate，在這裡補上：
   1. 土地使用的圍牆：學校、醫院、廟、工廠、工地、鐵路用地，沿邊界砌牆，路口留門
   2. 街廓裡的空地：草地、樹、花圃、有圍牆的空地、菜園、盆栽
   3. 路邊的東西：消防栓、垃圾桶、台電變電箱、花台、人行道車阻、施工三角錐
   牆和大型物件都有碰撞；圍牆的高度記在碰撞多邊形上（h），翻牆用得到 */
(function () {
  const W = G.world, TAU = Math.PI * 2;
  const near = (px, pz, ax, az, bx, bz) => W.geo.near(px, pz, ax, az, bx, bz);

  /* 離任何一條路（含人行步道、小路）多近：用來在圍牆上留門、空地不要擋到路 */
  function nearAnyRoad(x, z, m) {
    if (W.dockPath && W.dockPath(x, z, m)) return true; // 快艇碼頭的引道（boatdock.js）：圍牆留開口、不放東西
    const a = W.segGrid.get(W.key(Math.floor(x / W.CELL), Math.floor(z / W.CELL))); if (!a) return false;
    for (const v of a) { const r = W.roads[v >> 12]; if (r.tu) continue; const i = v & 4095, p = r.p, q = near(x, z, p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]), lim = r.w / 2 + m; if (q[3] < lim * lim && !(r.elev && r.h && r.h[i] + (r.h[i + 1] - r.h[i]) * q[2] > 4.6)) return true; } /* 國道：架高的橋面底下可以放東西，貼著地面的匝道口、實心引道不行（不然圍牆會橫在匝道上） */
    return false;
  }
  /* 這個位置可以放東西嗎：不在車道上、不擋建築和其他東西、不在店裡、不在水裡、不在夜市街上 */
  let ROOMS = [];
  const roomAt = (x, z) => { for (const rm of ROOMS) { const b = rm.bb || (rm.bb = [Math.min(rm.poly[0], rm.poly[2], rm.poly[4], rm.poly[6]), Math.min(rm.poly[1], rm.poly[3], rm.poly[5], rm.poly[7]), Math.max(rm.poly[0], rm.poly[2], rm.poly[4], rm.poly[6]), Math.max(rm.poly[1], rm.poly[3], rm.poly[5], rm.poly[7])]); if (x < b[0] - 0.5 || x > b[2] + 0.5 || z < b[1] - 0.5 || z > b[3] + 0.5) continue; if (W.geo.pip(rm.poly, x, z)) return rm; } return null; };
  let KEEP = [];
  const plaza = (x, z, m) => !!W.landmarks && W.landmarks.plaza(x, z, m); // 火車站前的廣場
  const keepClear = (x, z) => plaza(x, z, 1) || W.kitAt(x, z) || KEEP.some(k => (k[0] - x) * (k[0] - x) + (k[1] - z) * (k[1] - z) < 484);
  function free(x, z, r) {
    if (keepClear(x, z)) return false;
    if (W.dockPath && W.dockPath(x, z, r + 0.25)) return false;
    if (W.roadPush(x, z, r + 0.25)) return false;
    if (W.blocked(x, z, r)) return false;
    if (roomAt(x, z)) return false;
    if (W.inMarket && W.inMarket(x, z)) return false;
    return true;
  }
  const gy = (x, z) => W.groundY(x, z);
  const STAT = W.decoStat = {}; const cnt = k => { STAT[k] = (STAT[k] || 0) + 1; }; // 各種街景物件產生了幾個（測試、除錯用）

  W.decorate = function* (c) {
    const { T, K, X0, Z0, X1, Z1, base, vc, det, thin, quadFlat, S, hash, tree } = c;
    const inT = (x, z) => x >= X0 && x < X1 && z >= Z0 && z < Z1;
    ROOMS = T.rooms; KEEP = []; for (const k in W.anchors || {}) { const a = W.anchors[k]; if (a && a.cx !== undefined) KEEP.push([a.cx, a.cz]); } let treeN = 0; const tree2 = (x, z, s) => { if (treeN >= 22) return; treeN++; cnt('tree'); tree(x, z, s); }; // 每個區塊的裝飾樹最多 22 棵（樹的面最多）
    const H = (a, b) => hash(Math.round(a), Math.round(b));
    vc.pbr(0.85, 0, 0); det.pbr(0.85, 0, 0);
    /* 斜的牆：碰撞用細長多邊形，h 是牆高 */
    const wallPoly = (ax, az, bx, bz, th, h) => { const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * th / 2, nz = (bx - ax) / L * th / 2; W.addPoly([ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, ax - nx, az - nz], h, T); };
    const rotPoly = (x, z, w, d, ry, h) => { const cs = Math.cos(ry), sn = Math.sin(ry), P = (u, o) => [x + u * cs + o * sn, z - u * sn + o * cs], a = P(-w / 2, -d / 2), b = P(w / 2, -d / 2), e = P(w / 2, d / 2), f = P(-w / 2, d / 2); W.addPoly([a[0], a[1], b[0], b[1], e[0], e[1], f[0], f[1]], h, T); };

    /* ---------- 1. 圍牆 ---------- */
    const STYLE = { 10: 'school', 14: 'hospital', 9: 'temple', 3: 'factory', 8: 'site', 17: 'factory' };
    const railIn = (p) => { for (const rl of W.railTile.get(K) || []) for (let i = 0; i < rl.p.length; i += 2) if (W.geo.pip(p, rl.p[i], rl.p[i + 1])) return true; return false; };
    /* 一段直牆 A→B（各種樣式），回傳碰撞高度 */
    function wallRun(ax, az, bx, bz, st, seed) {
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.6) return; STAT["wall_" + st] = (STAT["wall_" + st] || 0) + L;
      const dx = (bx - ax) / L, dz = (bz - az) / L, ry = Math.atan2(dx, dz), mx = (ax + bx) / 2, mz = (az + bz) / 2, y0 = Math.min(gy(ax, az), gy(bx, bz));
      const pillars = (every, w, h, col, cap) => { const n = Math.max(1, Math.round(L / every)); for (let k = 0; k <= n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; vc.box(x, y0 + h / 2, z, w, h, w, { color: col, ry }); if (cap) vc.box(x, y0 + h + 0.04, z, w + 0.08, 0.08, w + 0.08, { color: cap, ry }); } };
      if (st === 'school') { // 矮牆＋綠色鐵欄杆
        const h0 = 0.9, h1 = 2.1;
        vc.box(mx, y0 + h0 / 2, mz, 0.24, h0, L, { color: 0xd9d2c2, ry }); vc.box(mx, y0 + h0 + 0.04, mz, 0.32, 0.08, L + 0.04, { color: 0xb5ab98, ry });
        pillars(2.8, 0.34, h1, 0xd9d2c2, 0xb5ab98);
        det.pbr(0.5, 0.6, 0);
        for (const y of [h0 + 0.18, h1 - 0.12]) det.box(mx, y0 + y, mz, 0.05, 0.05, L, { color: 0x2f6b46, ry });
        for (let s = 0.15; s < L - 0.05; s += 0.25) { const x = ax + dx * s, z = az + dz * s; det.box(x, y0 + (h0 + h1) / 2 + 0.04, z, 0.035, h1 - h0 - 0.1, 0.035, { color: 0x2f6b46, ry, top: false }); }
        det.pbr(0.85, 0, 0); wallPoly(ax, az, bx, bz, 0.34, h1);
      } else if (st === 'hospital') { // 修剪整齊的矮樹籬＋白色欄杆
        const h = 1.0;
        vc.box(mx, y0 + 0.12, mz, 0.7, 0.24, L, { color: 0xc8c4bc, ry });
        vc.box(mx, y0 + 0.6, mz, 0.7, 0.72, L, { color: 0x3f7d35, ry }); for (let s = 0.6; s < L; s += 1.6) { const x = ax + dx * s, z = az + dz * s, g = [0x4a8a3c, 0x47863a, 0x55963f][Math.floor(H(x * 5, z * 5) * 3)]; vc.ell(x, y0 + 0.96, z, 0.42, 0.2, 0.4, { color: g, w: 6, h: 2, t1: Math.PI / 2 }); }
        det.pbr(0.4, 0.3, 0); for (const y of [0.55, 1.05]) det.box(mx + Math.cos(ry) * 0.45, y0 + y, mz - Math.sin(ry) * 0.45, 0.04, 0.04, L, { color: 0xf2f2f0, ry });
        for (let s = 0.2; s < L; s += 1.5) { const x = ax + dx * s + Math.cos(ry) * 0.45, z = az + dz * s - Math.sin(ry) * 0.45; det.box(x, y0 + 0.55, z, 0.05, 1.1, 0.05, { color: 0xf2f2f0, ry }); }
        det.pbr(0.85, 0, 0); wallPoly(ax, az, bx, bz, 0.9, h);
      } else if (st === 'temple') { // 紅磚牆＋綠色琉璃瓦牆頭
        const h = 1.75;
        vc.box(mx, y0 + h / 2, mz, 0.3, h, L, { color: 0xa8452e, ry });
        for (let y = 0.25; y < h - 0.1; y += 0.25) det.box(mx, y0 + y, mz, 0.31, 0.02, L, { color: 0x8a3522, ry }); // 磚縫
        vc.box(mx, y0 + h + 0.06, mz, 0.5, 0.12, L + 0.1, { color: 0x2e7d4a, ry }); vc.box(mx, y0 + h + 0.17, mz, 0.22, 0.12, L + 0.1, { color: 0x2a6e42, ry });
        for (let s = 0.2; s < L; s += 0.6) { const x = ax + dx * s, z = az + dz * s; det.box(x, y0 + h + 0.14, z, 0.5, 0.05, 0.1, { color: 0x3c8f58, ry, bottom: false }); }
        pillars(3.6, 0.42, h + 0.2, 0x9a3c28, 0x2e7d4a);
        wallPoly(ax, az, bx, bz, 0.42, h + 0.2);
      } else if (st === 'factory') { // 高水泥牆＋鐵絲網
        const h = 2.3;
        vc.box(mx, y0 + h / 2, mz, 0.24, h, L, { color: [0xb8b6ae, 0xc4c0b4, 0xa9aba6][Math.floor(H(seed, 3) * 3)], ry });
        vc.box(mx, y0 + 0.2, mz, 0.27, 0.4, L, { color: 0x8a8a84, ry }); // 牆腳髒污
        pillars(3.2, 0.36, h + 0.05, 0xa8a69e);
        for (let s = 0.2; s < L; s += 3.2) { const x = ax + dx * s, z = az + dz * s; det.tube([x, y0 + h, z], [x, y0 + h + 0.45, z], 0.025, 0.025, 4, { color: 0x6a6d72, round: false }); }
        for (const y of [0.15, 0.3, 0.45]) det.tube([ax, y0 + h + y, az], [bx, y0 + h + y, bz], 0.008, 0.008, 3, { color: 0x4a4d52, round: false });
        wallPoly(ax, az, bx, bz, 0.36, h + 0.4);
      } else if (st === 'site') { // 工地圍籬：藍白鐵皮
        const h = 2.4, n = Math.max(1, Math.round(L / 1.2));
        for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, x = ax + (bx - ax) * (t0 + t1) / 2, z = az + (bz - az) * (t0 + t1) / 2; vc.box(x, y0 + h / 2, z, 0.06, h, L / n - 0.01, { color: (k + seed) % 6 === 0 ? 0xf2f2ee : 0x2a6ab8, ry }); }
        det.pbr(0.5, 0.5, 0); for (let s = 0.3; s < L; s += 0.6) { const x = ax + dx * s, z = az + dz * s; det.box(x, y0 + h / 2, z, 0.1, h, 0.04, { color: 0x24599c, ry, top: false }); } det.pbr(0.85, 0, 0); // 鐵皮的波浪紋
        vc.box(mx, y0 + 0.15, mz, 0.3, 0.3, L, { color: 0xd8c27a, ry }); // 黃色防溢座
        pillars(2.4, 0.1, h + 0.05, 0x7a7d82);
        wallPoly(ax, az, bx, bz, 0.3, h);
      } else if (st === 'rail') { // 鐵路旁的鐵絲網圍籬
        const h = 1.8; det.pbr(0.5, 0.6, 0);
        for (let s = 0; s <= L; s += 2.5) { const x = ax + dx * Math.min(s, L), z = az + dz * Math.min(s, L); det.cyl(x, y0 + h / 2, z, 0.035, 0.035, h, 6, { color: 0x6a7a6a }); }
        for (let y = 0.1; y <= h; y += 0.2) det.tube([ax, y0 + y, az], [bx, y0 + y, bz], 0.008, 0.008, 3, { color: 0x7a8a7a, round: false });
                det.pbr(0.85, 0, 0); wallPoly(ax, az, bx, bz, 0.12, h);
      } else { // 一般空地、住家的圍牆：水泥牆＋牆頭＋柱子
        const h = 1.6, col = [0xd8d0c0, 0xc9c2b4, 0xe0dccf, 0xb9a48a][Math.floor(H(seed, 7) * 4)];
        vc.box(mx, y0 + h / 2, mz, 0.2, h, L, { color: col, ry }); vc.box(mx, y0 + h + 0.04, mz, 0.28, 0.08, L + 0.04, { color: G.models.shade(col, 0.82), ry });
        vc.box(mx, y0 + 0.12, mz, 0.22, 0.24, L, { color: G.models.shade(col, 0.7), ry });
        pillars(3, 0.3, h + 0.06, G.models.shade(col, 0.92), G.models.shade(col, 0.8));
        wallPoly(ax, az, bx, bz, 0.3, h + 0.1);
      }
    }
    let nw = 0;
    for (const l of W.landTile.get(K) || []) {
      let st = STYLE[l.t]; if (!st) continue;
      if (st === 'site' && railIn(l.p)) st = 'rail';
      const p = l.p, n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[(2 * i + 2) % p.length], bz = p[(2 * i + 3) % p.length], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        const k = Math.max(1, Math.round(L / 2.4)); let run = -1;
        const flush = (e) => { if (run < 0) return; const t0 = run / k, t1 = e / k; wallRun(ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, st, l.n * 13 + i); run = -1; };
        for (let q = 0; q < k; q++) {
          const t = (q + 0.5) / k, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          // 只蓋這個區塊範圍內的；路、建築、水、店面前面都留空；每 40 公尺留一個門
          const ok = inT(x, z) && !W.kitAt(x, z) && !plaza(x, z, 2) && !nearAnyRoad(x, z, 1.2) && !W.hitsSolid(x, z, 0.45) && !roomAt(x, z) && !(W.waterBlock && W.waterBlock(x, z, 0.5)) && (Math.round(q * 2.4 + i * 7) % 40 > 3);
          if (ok) { if (run < 0) run = q; } else flush(q);
        }
        flush(k);
        yield 'deco-w';
      }
    }
    yield 'deco-walls';

    /* ---------- 2. 街廓裡的空地 ---------- */
    const GREEN = [0x3f7d35, 0x4a8a3c, 0x55963f, 0x47863a, 0x3a7440, 0x5a9a48];
    const bush = (x, z, s, seed, y0) => { const g = GREEN[Math.floor(H(seed, 11) * GREEN.length)], y = gy(x, z) + (y0 || 0); vc.ell(x, y + 0.35 * s, z, 0.55 * s, 0.42 * s, 0.55 * s, { color: g, color2: G.models.shade(g, 0.86), w: 6, h: 3 }); vc.ell(x + 0.3 * s, y + 0.3 * s, z - 0.2 * s, 0.38 * s, 0.32 * s, 0.38 * s, { color: G.models.shade(g, 1.08), w: 5, h: 3 }); };
    const flowers = (x, z, seed, y0, s) => { s = s || 1; const y = gy(x, z) + (y0 || 0); det.ell(x, y + 0.08, z, 0.5 * s, 0.1, 0.45 * s, { color: 0x4a8a3c, w: 6, h: 2, t1: Math.PI / 2 }); for (let k = 0; k < 6; k++) { const a = H(seed + k, 3) * TAU, r = (0.1 + H(seed + k, 5) * 0.35) * s; det.box(x + Math.cos(a) * r, y + 0.19, z + Math.sin(a) * r, 0.09, 0.06, 0.09, { color: [0xe84a7a, 0xf4d03f, 0xffffff, 0xe67e22, 0xc070d0][(seed + k) % 5], bottom: false }); } };
    const pots = (x, z, ry, n, seed) => { const cs = Math.cos(ry), sn = Math.sin(ry), y = gy(x, z); for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 0.48, px = x + u * cs, pz = z - u * sn, pc = [0xb5651d, 0x8a4a2a, 0x2f6b8a, 0xd8d2c4][(seed + k) % 4]; vc.cyl(px, y + 0.18, pz, 0.15, 0.19, 0.36, 6, { color: pc, caps: false }); const g = GREEN[(seed + k) % GREEN.length]; vc.ell(px, y + 0.52, pz, 0.24, 0.26, 0.24, { color: g, color2: G.models.shade(g, 0.85), w: 5, h: 3 }); } };
    const weeds = (x, z, seed) => { const y = gy(x, z); for (let k = 0; k < 3; k++) { const a = H(seed + k, 7) * TAU, r = H(seed + k, 9) * 0.6; det.ell(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, 0.16, 0.12, 0.16, { color: [0x6a7a3a, 0x7a8a40, 0x5a6a30][k % 3], w: 4, h: 2 }); } };
    const OPEN_SKIP = { 4: 1, 5: 1, 6: 1, 11: 1, 12: 1, 13: 1, 15: 1, 16: 1, 17: 1 };
    /* 先把整個區塊切成 8 m 的格子，找出空地格；種類用 24 m 的大格決定，相鄰的空地連成一大片（大草坪、一整塊圍起來的空地、整片菜園）*/
    const STEP = 8, NG = Math.round((X1 - X0) / STEP), cell = new Array(NG * NG).fill(null); let nl = 0;
    /* 郊外：離房子遠、地圖上又只寫「住宅區」或什麼都沒寫的地方，原本會是一大片空白的水泥地。改成長草的空地，零星幾棵樹、灌木。鋪在馬路下面（比路面低），所以可以一路鋪到路邊 */
    const WILD = { 1: 1, 2: 1 }, wild = new Uint8Array(NG * NG); let nWild = 0;
    for (let a = 0; a < NG; a += 4) for (let b = 0; b < NG; b += 4) { // 一次看 32 公尺的一格：房子稀疏的地方才往下看 16 個小格
      const ci = Math.floor((X0 + a * STEP) / 32), cj = Math.floor((Z0 + b * STEP) / 32); if (W.density(ci, cj) >= 1 || Math.hypot(ci * 32 + 16, cj * 32 + 16) < 350) continue; /* 中壢車站一帶是市中心，空地維持水泥地 */ let d = 0; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) d += W.density(ci + u, cj + v); if (d >= 6) continue;
      const urb = W.urbCell(ci, cj); for (let i = a; i < a + 4; i++) for (let j = b; j < b + 4; j++) { const x = X0 + (i + 0.5) * STEP, z = Z0 + (j + 0.5) * STEP, land = W.landAt(x, z); if ((land ? !WILD[land.t] : !urb) || W.nearBld(x, z, 11) || plaza(x, z, 6) || (W.inMarket && W.inMarket(x, z))) continue; wild[i * NG + j] = 1; nWild++; }
      if (b === 12) yield 'deco-wild';
    }
    for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) { if (!wild[i * NG + j]) continue; let e = j; while (e + 1 < NG && wild[i * NG + e + 1]) e++; const x0 = X0 + i * STEP, z0 = Z0 + j * STEP, z1 = Z0 + (e + 1) * STEP; quadFlat(base, [x0, z0, x0 + STEP, z0, x0 + STEP, z1, x0, z1], 0.026, S.grass, 0xdce4c8, 6); j = e; }
    if (nWild) for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) { if (!wild[i * NG + j]) continue; cnt('lot_wild'); const x0 = X0 + i * STEP, z0 = Z0 + j * STEP, sd = Math.round(x0) * 7 + Math.round(z0) * 3, q = k => [x0 + 1 + H(sd + k * 13, k * 7 + 1) * (STEP - 2), z0 + 1 + H(sd + k * 17, k * 5 + 3) * (STEP - 2)]; if (W.grassLot) W.grassLot(T, x0, z0, 'wild');
      const r = H(sd, 91); if (r < 0.06) { const a = q(1); if (free(a[0], a[1], 1.3) && !nearAnyRoad(a[0], a[1], 1.2) && !(W.waterBlock && W.waterBlock(a[0], a[1], 1.5))) tree2(a[0], a[1], 0.8 + H(sd, 92) * 0.7); } else if (r < 0.13) { const a = q(2); if (free(a[0], a[1], 0.6) && !nearAnyRoad(a[0], a[1], 0.8) && !(W.waterBlock && W.waterBlock(a[0], a[1], 1))) { bush(a[0], a[1], 0.8 + H(sd, 93) * 0.8, sd); thin(a[0], a[1], 0.45, 0.8); } } else if (r < 0.22) { const a = q(3); if (!nearAnyRoad(a[0], a[1], 0.8)) weeds(a[0], a[1], sd); } }
    for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) {
      if (wild[i * NG + j]) continue; const x = X0 + (i + 0.5) * STEP, z = Z0 + (j + 0.5) * STEP;
      if (keepClear(x, z) || nearAnyRoad(x, z, 2.2) || W.hitsSolid(x, z, 2.6) || roomAt(x, z) || (W.waterBlock && W.waterBlock(x, z, 4.5)) || (W.inMarket && W.inMarket(x, z))) continue;
      const land = W.landAt(x, z); if (land && OPEN_SKIP[land.t]) continue;
      if (W.density(Math.floor(x / 32), Math.floor(z / 32)) < 1 && !W.hitsSolid(x, z, 11)) continue; // 郊外的大片空地不用填
      // 四個角也要空著（不然草地會鋪進房子裡）
      const h = STEP / 2; if ([[-h, -h], [h, -h], [h, h], [-h, h]].some(d => W.hitsSolid(x + d[0], z + d[1], 0.2) || nearAnyRoad(x + d[0], z + d[1], 0.3))) continue;
      const gi = Math.floor((X0 / STEP + i) / 3), gj = Math.floor((Z0 / STEP + j) / 3), r = H(gi * 7.3 + 11, gj * 5.1 + 3);
      cell[i * NG + j] = r < 0.42 ? 'grass' : r < 0.6 ? 'lot' : r < 0.72 ? 'farm' : r < 0.82 ? 'pots' : r < 0.9 ? 'shade' : 'bare';
      if (++nl % 24 === 0) yield 'deco-scan';
    }
    { let n = 0; for (const k of cell) if (k) n++; if (n > 120) for (let q = 0; q < cell.length; q++) if (cell[q] && H(q * 3.7, n) > 120 / n) cell[q] = 'bare'; }
    const kindAt = (i, j) => (i < 0 || j < 0 || i >= NG || j >= NG) ? null : cell[i * NG + j];
    nl = 0;
    for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) {
      const kind = kindAt(i, j); if (!kind || kind === 'bare') continue; cnt('lot_' + kind);
      const x0 = X0 + i * STEP, z0 = Z0 + j * STEP, x1 = x0 + STEP, z1 = z0 + STEP, x = x0 + STEP / 2, z = z0 + STEP / 2, y = gy(x, z), seed = Math.round(x) * 7 + Math.round(z) * 3;
      const flat = [x0, z0, x1, z0, x1, z1, x0, z1], rnd = (k) => H(seed + k * 13, k * 7 + 1), at = (k) => [x0 + 0.8 + rnd(k) * (STEP - 1.6), z0 + 0.8 + rnd(k + 50) * (STEP - 1.6)];
      // 這一格的四個邊：鄰格不是同一種 → 是外圍（要不要砌牆、圍籬）
      const edges = [[x0, z0, x1, z0, kindAt(i, j - 1)], [x1, z0, x1, z1, kindAt(i + 1, j)], [x1, z1, x0, z1, kindAt(i, j + 1)], [x0, z1, x0, z0, kindAt(i - 1, j)]].filter(e => e[4] !== kind);
      if (kind === 'grass' || kind === 'shade') { // 草地：樹、灌木、花
        quadFlat(base, flat, 0.035, S.grass, kind === 'shade' ? 0xd0dcbc : 0xdce8cc, 6);
        if (W.grassLot) W.grassLot(T, x0, z0, kind); /* 3D 草：登記這格草坪（grass.js） */
        if (kind === 'shade') { const q = [x + (rnd(1) - 0.5) * 2, z + (rnd(2) - 0.5) * 2]; if (free(q[0], q[1], 1.3)) tree2(q[0], q[1], 1.0 + rnd(3) * 0.4); }
        else if (rnd(4) < 0.45) { const q = at(5); if (free(q[0], q[1], 1.1)) tree2(q[0], q[1], 0.7 + rnd(6) * 0.45); }
        for (let k = 0; k < 2; k++) if (rnd(10 + k) < 0.55) { const q = at(12 + k); if (free(q[0], q[1], 0.6)) { bush(q[0], q[1], 0.8 + rnd(14 + k) * 0.6, seed + k); thin(q[0], q[1], 0.45, 0.8); } }
        if (rnd(16) < 0.35) { const q = at(17); flowers(q[0], q[1], seed); }
        if (rnd(18) < 0.4) weeds(...at(19), seed + 5);
        // 草地外圍靠路的那邊：一排矮矮的水泥邊石
        for (const e of edges) { const mx = (e[0] + e[2]) / 2, mz = (e[1] + e[3]) / 2; if (!nearAnyRoad(mx, mz, 3.2)) continue; const L = Math.hypot(e[2] - e[0], e[3] - e[1]); vc.box(mx, y + 0.08, mz, 0.15, 0.16, L, { color: 0xc8c4bc, ry: Math.atan2(e[2] - e[0], e[3] - e[1]) }); }
      } else if (kind === 'lot') { // 圍起來的空地：碎石、雜草、水桶、棧板
        quadFlat(base, flat, 0.035, S.gravel, 0xc4bcae, 4);
        for (const e of edges) { const mx = (e[0] + e[2]) / 2, mz = (e[1] + e[3]) / 2, L = STEP, ux = (e[2] - e[0]) / L, uz = (e[3] - e[1]) / L;
          if (nearAnyRoad(mx, mz, 2.6)) { wallRun(e[0], e[1], mx - ux * 1.4, mz - uz * 1.4, 'lot', seed); wallRun(mx + ux * 1.4, mz + uz * 1.4, e[2], e[3], 'lot', seed); } // 靠路那一邊留門
          else wallRun(e[0], e[1], e[2], e[3], 'lot', seed); }
        for (let k = 0; k < 3; k++) weeds(...at(20 + k), seed + k);
        if (rnd(24) < 0.35) { const q = at(25); if (free(q[0], q[1], 0.5)) { vc.cyl(q[0], y + 0.45, q[1], 0.32, 0.3, 0.9, 10, { color: 0x2a6ab8 }); vc.cyl(q[0], y + 0.92, q[1], 0.33, 0.33, 0.05, 10, { color: 0x24599c }); thin(q[0], q[1], 0.35, 1); } } // 藍色大水桶
        if (rnd(26) < 0.3) { const q = at(27); if (free(q[0], q[1], 0.8)) { for (let k = 0; k < 3; k++) { vc.box(q[0], y + 0.07 + k * 0.15, q[1], 1.2, 0.04, 1.0, { color: 0xb08a5a }); for (const u of [-0.5, 0, 0.5]) vc.box(q[0] + u, y + 0.12 + k * 0.15, q[1], 0.1, 0.08, 1.0, { color: 0x9a7448 }); } W.addCollider(q[0] - 0.6, q[1] - 0.5, q[0] + 0.6, q[1] + 0.5, 0.5, false, T); } } // 木棧板
      } else if (kind === 'farm') { // 菜園：一畦一畦的菜，外圍竹籬笆
        quadFlat(base, flat, 0.035, S.soil, 0xffffff, 4);
        for (let o = z0 + 0.9; o < z1 - 0.5; o += 1.3) { vc.box(x, y + 0.08, o, STEP - 0.8, 0.16, 0.6, { color: 0x6a4a30 }); const g = GREEN[Math.floor(H(o * 9, seed) * GREEN.length)]; vc.box(x, y + 0.22, o, STEP - 1.2, 0.14, 0.4, { color: g });
          for (let u = x0 + 0.9; u < x1 - 0.7; u += 1.1) det.ell(u, y + 0.3, o, 0.22, 0.13, 0.2, { color: G.models.shade(g, 1.1), color2: G.models.shade(g, 0.82), w: 5, h: 2 }); }
        det.pbr(0.9, 0, 0);
        for (const e of edges) { const L = STEP; for (let s = 0; s <= L; s += 0.8) { const t = s / L; det.cyl(e[0] + (e[2] - e[0]) * t, y + 0.45, e[1] + (e[3] - e[1]) * t, 0.025, 0.025, 0.9, 5, { color: 0xc8b070 }); } for (const hy of [0.35, 0.75]) det.tube([e[0], y + hy, e[1]], [e[2], y + hy, e[3]], 0.02, 0.02, 4, { color: 0xb8a060, round: false }); wallPoly(e[0], e[1], e[2], e[3], 0.1, 0.9); }
        det.pbr(0.85, 0, 0);
      } else if (kind === 'pots') { // 鄰居種的盆栽、花台、小樹
        quadFlat(base, flat, 0.035, S.concrete, 0xd8d2c6, 8); // 鋪水泥的小院子
        if (rnd(30) < 0.7) { const q = at(31); if (free(q[0], q[1], 1.6)) pots(q[0], q[1], rnd(32) < 0.5 ? 0 : Math.PI / 2, 5, seed); }
        if (rnd(33) < 0.5) { const q = at(34); if (free(q[0], q[1], 1.1)) { vc.box(q[0], y + 0.3, q[1], 1.8, 0.6, 0.6, { color: 0xc8c2b4 }); vc.box(q[0], y + 0.6, q[1], 1.7, 0.04, 0.5, { color: 0x5a3a24 }); bush(q[0] - 0.35, q[1], 0.62, seed, 0.5); bush(q[0] + 0.15, q[1], 0.5, seed + 5, 0.52); flowers(q[0] + 0.56, q[1], seed + 3, 0.56, 0.56); /* 種在土上（高 0.6） */ W.addCollider(q[0] - 0.9, q[1] - 0.3, q[0] + 0.9, q[1] + 0.3, 0.6, false, T); } }
        if (rnd(35) < 0.4) { const t = at(36); if (free(t[0], t[1], 1.0)) tree2(t[0], t[1], 0.6 + rnd(37) * 0.3); }
      }
      if (++nl % 3 === 0) yield 'deco-lot';
    }
    yield 'deco-lots';

    /* ---------- 3. 路邊：消防栓、垃圾桶、台電箱、花台、車阻、三角錐、行道樹 ---------- */
    function hydrant(x, z, ry) { cnt('hydrant');
      const y = gy(x, z); vc.cyl(x, y + 0.06, z, 0.17, 0.17, 0.12, 10, { color: 0x9a2a1e }); vc.cyl(x, y + 0.36, z, 0.12, 0.12, 0.5, 10, { color: 0xc0392b });
      vc.ell(x, y + 0.62, z, 0.13, 0.1, 0.13, { color: 0xf1c40f, w: 8, h: 4 }); vc.cyl(x, y + 0.72, z, 0.03, 0.03, 0.06, 6, { color: 0xd4ac0d });
      for (const s of [-1, 1]) { const ox = Math.cos(ry) * s * 0.15, oz = -Math.sin(ry) * s * 0.15; det.tube([x, y + 0.42, z], [x + ox, y + 0.42, z + oz], 0.045, 0.045, 6, { color: 0xc0392b, round: false }); det.cyl(x + ox * 1.15, y + 0.42, z + oz * 1.15, 0.055, 0.055, 0.05, 6, { color: 0xf1c40f }); }
      thin(x, z, 0.2, 0.8);
    }
    function bins(x, z, ry) { cnt('bins');
      const y = gy(x, z), cs = Math.cos(ry), sn = Math.sin(ry);
      [[0x2e7d32, -0.3], [0x1e6fb8, 0.3]].forEach(([col, u]) => { const bx = x + u * cs, bz = z - u * sn; vc.box(bx, y + 0.45, bz, 0.5, 0.9, 0.5, { color: col, ry }); vc.box(bx, y + 0.93, bz, 0.54, 0.06, 0.54, { color: G.models.shade(col, 0.75), ry }); det.box(bx + sn * 0.26, y + 0.6, bz + cs * 0.26, 0.26, 0.2, 0.01, { color: 0xf2f2ee, ry }); });
      rotPoly(x, z, 1.1, 0.55, ry, 1.0);
    }
    function powerBox(x, z, ry) { cnt('powerBox'); // 台電的綠色變電箱
      const y = gy(x, z); vc.box(x, y + 0.08, z, 1.3, 0.16, 0.66, { color: 0x9a9890, ry }); vc.box(x, y + 0.72, z, 1.2, 1.12, 0.56, { color: 0x4f7a55, ry }); vc.box(x, y + 1.31, z, 1.28, 0.06, 0.64, { color: 0x3f6645, ry });
      const sn = Math.sin(ry), cs = Math.cos(ry); det.box(x + sn * 0.285, y + 1.0, z + cs * 0.285, 0.22, 0.2, 0.01, { color: 0xf1c40f, ry }); det.box(x + sn * 0.285, y + 0.55, z + cs * 0.285, 0.02, 0.8, 0.01, { color: 0x2f4f35, ry });
      for (const u of [-0.25, 0.25]) det.box(x + sn * 0.285 + u * cs, y + 0.7, z + cs * 0.285 - u * sn, 0.03, 0.12, 0.02, { color: 0xb8b8b0, ry });
      rotPoly(x, z, 1.3, 0.66, ry, 1.35);
    }
    function planter(x, z, ry, seed) { cnt('planter');
      const y = gy(x, z); vc.box(x, y + 0.3, z, 2.0, 0.6, 0.7, { color: 0xbfb8aa, ry }); vc.box(x, y + 0.61, z, 2.06, 0.05, 0.76, { color: 0xa8a294, ry }); vc.box(x, y + 0.6, z, 1.86, 0.04, 0.56, { color: 0x4a3020, ry });
      const cs = Math.cos(ry), sn = Math.sin(ry); for (const u of [-0.6, 0, 0.6]) { const bx = x + u * cs, bz = z - u * sn, g = GREEN[(seed + Math.round(u * 5) + 9) % GREEN.length]; vc.ell(bx, y + 0.86, bz, 0.4, 0.3, 0.3, { color: g, color2: G.models.shade(g, 0.86), w: 7, h: 4 }); }
      flowers(x + 0.3 * cs, z - 0.3 * sn, seed, 0.6, 0.6); flowers(x - 0.3 * cs, z + 0.3 * sn, seed + 2, 0.6, 0.6); rotPoly(x, z, 2.0, 0.7, ry, 0.65);
    }
    function bollards(x, z, ry) { cnt('bollards'); // 人行道口的紅白車阻
      const cs = Math.cos(ry), sn = Math.sin(ry), y = gy(x, z);
      for (const u of [-0.9, 0, 0.9]) { const bx = x + u * cs, bz = z - u * sn; vc.cyl(bx, y + 0.42, bz, 0.08, 0.08, 0.84, 8, { color: 0xf2f2ee }); for (const hy of [0.25, 0.6]) det.cyl(bx, y + hy, bz, 0.083, 0.083, 0.12, 8, { color: 0xc0392b }); vc.ell(bx, y + 0.85, bz, 0.08, 0.05, 0.08, { color: 0xf2f2ee, w: 6, h: 3 }); thin(bx, bz, 0.1, 0.9); }
    }
    function works(x, z, ry, seed) { cnt('works'); // 施工：三角錐＋紅白拒馬
      const cs = Math.cos(ry), sn = Math.sin(ry), y = gy(x, z);
      for (const u of [-1.2, -0.4, 0.4, 1.2]) { const bx = x + u * cs, bz = z - u * sn; vc.box(bx, y + 0.02, bz, 0.4, 0.04, 0.4, { color: 0x1c1c1e, ry }); vc.cyl(bx, y + 0.37, bz, 0.16, 0.035, 0.7, 10, { color: 0xff6a13 }); det.cyl(bx, y + 0.45, bz, 0.11, 0.09, 0.1, 10, { color: 0xf2f2ee }); thin(bx, bz, 0.18, 0.75); }
      const ox = -sn * 0.6, oz = -cs * 0.6; det.pbr(0.6, 0.2, 0);
      for (const u of [-0.8, 0.8]) { const bx = x + ox + u * cs, bz = z + oz - u * sn; det.tube([bx - sn * 0.25, y, bz - cs * 0.25], [bx, y + 1.0, bz], 0.025, 0.025, 4, { color: 0x8a8d92, round: false }); det.tube([bx + sn * 0.25, y, bz + cs * 0.25], [bx, y + 1.0, bz], 0.025, 0.025, 4, { color: 0x8a8d92, round: false }); }
      det.pbr(0.85, 0, 0); for (let k = 0; k < 6; k++) { const u = -0.95 + k * 0.38; vc.box(x + ox + u * cs, y + 0.85, z + oz - u * sn, 0.38, 0.22, 0.04, { color: k % 2 ? 0xf2f2ee : 0xc0392b, ry }); }
      rotPoly(x + ox, z + oz, 2.0, 0.3, ry, 1.0);
    }
    // [機率上限, 種類, 沿路方向半長, 垂直路的半寬]
    const PROPS = [[0.05, 'hydrant', 0.2, 0.22], [0.11, 'bins', 0.6, 0.3], [0.16, 'power', 0.7, 0.36], [0.23, 'planter', 1.05, 0.4], [0.27, 'bollards', 1.0, 0.12], [0.29, 'works', 1.4, 0.22]], TREE_P = [1, 'tree', 0.9, 0.9];
    const freeAlong = (x, z, ux, uz, hl, hd) => { if (keepClear(x, z)) return false; for (const t of [-hl, 0, hl]) { const px = x + ux * t, pz = z + uz * t; if (W.roadPush(px, pz, hd + 0.15) || W.blocked(px, pz, hd) || roomAt(px, pz) || (W.inMarket && W.inMarket(px, pz))) return false; } return true; };
    const segs = W.segTile.get(K) || []; let ns = 0;
    for (const v of segs) {
      const r = W.roads[v >> 12], i = v & 4095; if (!r.drive || r.elev || r.c < 3 || r.c > 9) continue;
      const p = r.p, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 6) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L, hw = r.w / 2, s0 = r.len[i];
      const jS = []; for (let t = 0; t < r.j.length; t += 2) { const J = W.junctions[r.j[t + 1]]; if (J.deg >= 3) jS.push(r.len[r.j[t]]); }
      for (let s = 7; s < L - 4; s += 13) {
        const sg = s0 + s; if (jS.some(js => Math.abs(js - sg) < 9)) continue;
        for (const sd of [1, -1]) {
          const roll = H(sg * 3 + r.n * 7, sd * 31 + i); if (roll > 0.36) continue;
          // 物件沿著路擺（長邊順著路），正面朝路；離車道的距離看物件多寬
          const pr = PROPS.find(q => roll < q[0]) || TREE_P, hd = pr[3], o = hw + hd + 0.35, x = ax + dx * s - dz * o * sd, z = az + dz * s + dx * o * sd; if (!inT(x, z)) continue;
          const ryP = sd > 0 ? Math.atan2(dz, -dx) : Math.atan2(-dz, dx);
          if (roomAt(x - dz * 1.2 * sd, z + dx * 1.2 * sd) || roomAt(x - dz * 2.2 * sd, z + dx * 2.2 * sd)) continue; // 店門口、騎樓下不要放（擋路）
          if (!freeAlong(x, z, dx, dz, pr[2], hd)) continue;
          const k = pr[1];
          if (k === 'hydrant') hydrant(x, z, ryP);
          else if (k === 'bins') bins(x, z, ryP);
          else if (k === 'power') { if (r.c <= 8) powerBox(x, z, ryP); }
          else if (k === 'planter') { if (r.sw || r.w >= 8) planter(x, z, ryP, Math.round(sg)); }
          else if (k === 'bollards') { if (r.sw) bollards(x, z, ryP); }
          else if (k === 'works') { if (r.c <= 8 && freeAlong(x - dz * 0.7 * sd, z + dx * 0.7 * sd, dx, dz, 1.1, 0.2)) works(x, z, ryP, Math.round(sg)); }
          else if (r.c >= 5 && !W.hitsSolid(x, z, 2.0)) tree2(x, z, 0.6 + H(sg, 5) * 0.3); // 巷弄、次要道路也有行道樹
        }
        if (++ns % 12 === 0) yield 'deco-road';
      }
    }
    yield 'deco-roads';
  };
})();
