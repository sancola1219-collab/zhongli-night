'use strict';
/* 公共設施：公園的公共廁所（洗手、洗臉、在裡面沖洗身體）和水龍頭（沖洗頭髮手臉、喝水）。
   放在哪裡：OpenStreetMap 上夠大的公園／綠地各一間公廁（旁邊一支水龍頭，大公園再多一支）、
   每三個公車站牌旁邊一支水龍頭、廟口一支水龍頭。位置用固定的亂數算，每次進遊戲都一樣。
   模型共用幾何，只把玩家附近的放進場景；公廁有碰撞，水龍頭的水泥槽也擋路。 */
(function () {
const A = G.amen = { list: [], ready: false, t: 0 };
const W = () => G.world;
const area = p => { let s = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(s) / 2; };
const pip = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const hash = (a, b) => { let h = Math.imul((a * 73856093) ^ (b * 19349663), 2654435761) >>> 0; h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const TW = 5.4, TD = 3.6; // 公廁的寬、深（公尺）

/* 這個點附近（半徑 r）沒有建築、沒有車道 */
function clear(x, z, r) {
  const w = W(); if (w.hitsSolid(x, z, r)) return false;
  if (w.onRoad(x, z)) return false;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (w.onRoad(x + Math.cos(a) * (r + 1.2), z + Math.sin(a) * (r + 1.2))) return false; }
  return true;
}
/* 離車道 1.5～5 公尺、本身不在車道上的點；回傳 [x, z, 面向車道的角度] */
function roadside(cx, cz, seed, rMin, rMax) {
  const w = W();
  for (let t = 0; t < 24; t++) {
    const a = (t * 0.785) + hash(seed, t) * 0.5, rr = rMin + (rMax - rMin) * (t % 3) / 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    if (w.onRoad(x, z) || w.hitsSolid(x, z, 0.7)) continue;
    let best = null;
    for (let k = 0; k < 8; k++) { const b = k * Math.PI / 4; for (const d of [1.6, 2.6, 3.8, 5]) { if (w.onRoad(x + Math.cos(b) * d, z + Math.sin(b) * d)) { if (!best || d < best[0]) best = [d, b]; break; } } }
    if (!best || best[0] < 1.6) continue;
    return [x, z, Math.atan2(Math.cos(best[1]), Math.sin(best[1]))]; // 本地 +z 朝向車道
  }
  return null;
}
function addToilet(x, z, yaw, name) {
  const s = Math.sin(yaw), c = Math.cos(yaw), L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const poly = [].concat(L(-TW / 2, -TD / 2), L(TW / 2, -TD / 2), L(TW / 2, TD / 2), L(-TW / 2, TD / 2));
  W().addPoly(poly, 3.2, 'amen');
  for (const sx of [-1.75, 1.75]) W().addPoly([].concat(L(sx - 0.75, TD / 2 + 0.93), L(sx + 0.75, TD / 2 + 0.93), L(sx + 0.75, TD / 2 + 1.07), L(sx - 0.75, TD / 2 + 1.07)), 1.8, 'amen'); // 門口的遮擋牆
  const it = { kind: 'toilet', x, z, yaw, mesh: null };
  A.list.push(it);
  const f = L(0, TD / 2 + 1.7);
  W().shops.push({ id: 'toilet', name: name || '公園廁所', x: f[0], z: f[1], r: 2.3, icon: '廁', color: '#8fd3ff', noMarker: true, mini: true, amen: it });
  return it;
}
function addFaucet(x, z, yaw, where) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  for (const q of A.list) if (q.kind === 'faucet' && Math.abs(q.x - x) < 12 && Math.abs(q.z - z) < 12) return null; // 太近就不要重複
  W().addCollider(x - 0.38, z - 0.38, x + 0.38, z + 0.38, 0.9, false, 'amen');
  const it = { kind: 'faucet', x, z, yaw, mesh: null }; A.list.push(it);
  W().shops.push({ id: 'faucet', name: '水龍頭' + (where ? '（' + where + '）' : ''), x: x + s * 0.75, z: z + c * 0.75, r: 1.5, color: '#5ac8ff', noMarker: true, small: true, mini: true, noBig: true, amen: it });
  return it;
}
function init() {
  A.ready = true;
  const M = window.ZHONGLI_MAP, RG = window.MAPRG, w = W(), nm = l => (l.n >= 0 && w.name ? w.name(l.n) : '');
  // 公園：夠大的放一間公廁，前面一支水龍頭
  let nT = 0, nF = 0;
  const park = l => {
    const p = l.p, ar = area(p); if (ar < 1500) return;
    const edges = []; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], len = Math.hypot(ex, ez); if (len >= 8) edges.push([p[j], p[j + 1], ex / len, ez / len, len]); }
    edges.sort((a, b) => hash(Math.round(a[0]), Math.round(a[1])) - hash(Math.round(b[0]), Math.round(b[1])));
    let done = null;
    for (const e of edges) {
      const mx = e[0] + e[2] * e[4] / 2, mz = e[1] + e[3] * e[4] / 2; let nx = -e[3], nz = e[2]; if (!pip(p, mx + nx * 1.5, mz + nz * 1.5)) { nx = -nx; nz = -nz; }
      for (const d of [7, 9.5, 13]) {
        const x = mx + nx * d, z = mz + nz * d; if (!pip(p, x, z) || !clear(x, z, 4.4)) continue;
        const yaw = Math.atan2(-nx, -nz), s = Math.sin(yaw), c = Math.cos(yaw);
        if (![[-3.2, -2.2], [3.2, -2.2], [3.2, 3.4], [-3.2, 3.4]].every(q => pip(p, x + q[0] * c + q[1] * s, z - q[0] * s + q[1] * c))) continue;
        done = addToilet(x, z, yaw, (nm(l) ? nm(l) + ' ' : '') + '公廁'); nT++;
        const fx = x + (-4.3) * c + 1.4 * s, fz = z - (-4.3) * s + 1.4 * c; if (clear(fx, fz, 0.7) && addFaucet(fx, fz, yaw, '公園')) nF++;
        break;
      }
      if (done) break;
    }
    if (ar > 8000) for (const e of edges.slice(-3)) { // 大公園：另一邊再一支水龍頭
      const mx = e[0] + e[2] * e[4] / 2, mz = e[1] + e[3] * e[4] / 2; let nx = -e[3], nz = e[2]; if (!pip(p, mx + nx * 1.5, mz + nz * 1.5)) { nx = -nx; nz = -nz; }
      const x = mx + nx * 4, z = mz + nz * 4; if (pip(p, x, z) && clear(x, z, 0.8) && addFaucet(x, z, Math.atan2(-nx, -nz), '公園')) { nF++; break; }
    }
  };
  // 路邊：每三個公車站牌旁邊一支（離公車亭 5 公尺以上，不要擠在長椅旁邊）
  const stop = i => { const b = w.busStops[i], q = roadside(b.x, b.z, i, 5, 6.5); if (q && addFaucet(q[0], q[1], q[2], '路邊')) nF++; };
  // 廟口
  const temple = (i, k) => { const q = w.pois[i], r = roadside(q.x, q.z, k + 9999, 4, 8); if (r && addFaucet(r[0], r[1], r[2], '廟口')) nF++; };
  /* 位置事先算好放在地圖骨幹裡（tools/packmap.js 呼叫 A.bake），開場不用把整張地圖的建築都拆開來查。
     已經蓋好的區塊（起點附近）照舊當場找：那裡有路樹、電線桿、騎樓，要避開 */
  const B = M.amen, T = w.TILE, built = (x, z) => w.tiles && w.tiles.has(w.key(Math.floor(x / T), Math.floor(z / T)));
  if (!B) {
    const bk = A.baked = [], rec = (t, ref, k, fn) => { const n0 = A.list.length; fn(); bk.push([t, ref, k].concat(...A.list.slice(n0).map(o => [o.kind === 'toilet' ? 1 : 2, Math.round(o.x * 100) / 100, Math.round(o.z * 100) / 100, Math.round(o.yaw * 1e4) / 1e4]))); };
    for (const l of M.land) if (l.t === 11 && area(l.p) >= 1500) rec(0, l.id, l.n, () => park(l));
    for (let i = 0; i < w.busStops.length; i += 3) rec(1, i, 0, () => stop(i));
    let k = 0; w.pois.forEach((q, i) => { if (q.c !== 'temple' || (k++ % 2)) return; const k1 = k; rec(2, i, k1, () => temple(i, k1)); });
  } else for (const r of B) {
    const t = r[0], l = t === 0 ? RG.land(r[1]) : null, q = t === 1 ? w.busStops[r[1]] : t === 2 ? w.pois[r[1]] : null;
    if (q && built(q.x, q.z)) { if (t === 1) stop(r[1]); else temple(r[1], r[2]); continue; }
    if (l) { const bb = l.bb; let on = false; for (let x = Math.floor(bb[0] / T) * T; x <= bb[2] && !on; x += T) for (let z = Math.floor(bb[1] / T) * T; z <= bb[3] && !on; z += T) on = built(x + 1, z + 1); if (on) { park(l); continue; } }
    for (let i = 3; i < r.length; i += 4) { if (r[i] === 1) { addToilet(r[i + 1], r[i + 2], r[i + 3], (t === 0 && r[2] >= 0 ? w.name(r[2]) + ' ' : '') + '公廁'); nT++; } else if (addFaucet(r[i + 1], r[i + 2], r[i + 3], ['公園', '路邊', '廟口'][t])) nF++; }
  }
  A.stats = { toilets: nT, faucets: nF };
}

A.bake = () => { init(); return A.baked; }; // tools/packmap.js 用：算出整張地圖的位置

/* ---------- 模型 ---------- */
let toiletGeo = null, faucetGeo = null, signMat = null;
function signTex() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 144; const x = cv.getContext('2d');
  x.fillStyle = '#2f5a3a'; x.fillRect(0, 0, 1024, 144); x.strokeStyle = '#e8e2c8'; x.lineWidth = 6; x.strokeRect(6, 6, 1012, 132);
  const man = (cx, col) => { x.fillStyle = col; x.beginPath(); x.arc(cx, 34, 13, 0, 7); x.fill(); x.fillRect(cx - 15, 51, 30, 44); x.fillRect(cx - 13, 92, 11, 36); x.fillRect(cx + 2, 92, 11, 36); };
  const woman = (cx, col) => { x.fillStyle = col; x.beginPath(); x.arc(cx, 34, 13, 0, 7); x.fill(); x.beginPath(); x.moveTo(cx, 50); x.lineTo(cx + 24, 104); x.lineTo(cx - 24, 104); x.closePath(); x.fill(); x.fillRect(cx - 10, 100, 8, 28); x.fillRect(cx + 2, 100, 8, 28); };
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 84px ' + (W().FONT || 'sans-serif');
  man(110, '#6fb2ff'); x.fillText('男', 210, 76);
  x.font = 'bold 92px ' + (W().FONT || 'sans-serif'); x.fillStyle = '#fff6d6'; x.fillText('公　廁', 512, 76);
  x.font = 'bold 84px ' + (W().FONT || 'sans-serif'); x.fillStyle = '#fff'; x.fillText('女', 814, 76); woman(914, '#ff8c9e');
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function buildGeos() {
  const b = new Batch(), hw = TW / 2, hd = TD / 2;
  b.box(0, 0.08, 0.45, TW + 1.2, 0.16, TD + 1.9, { color: 0x9e9b93 });                    // 地基＋前面的平台
  b.box(0, 0.62, 0, TW, 1.0, TD, { color: 0x6f5f50 });                                    // 下半截深色磁磚
  b.box(0, 2.07, 0, TW, 1.9, TD, { color: 0xe4d8c1 });                                    // 上半截米色磁磚
  for (let y = 0.3; y < 1.1; y += 0.25) b.box(0, y, 0, TW + 0.012, 0.012, TD + 0.012, { color: 0x5a4c40 }); // 磁磚縫
  b.box(0, 1.13, 0, TW + 0.04, 0.06, TD + 0.04, { color: 0xb8ab94 });                      // 腰帶
  b.box(0, 3.14, 0, TW + 0.9, 0.24, TD + 0.9, { color: 0x4d5a62 }); b.box(0, 3.27, 0, TW + 0.7, 0.03, TD + 0.7, { color: 0x6c7479 }); // 屋簷、屋頂
  for (const sx of [-1.75, 1.75]) {                                                          // 男廁、女廁的門口（開著，裡面暗）＋門口的遮擋牆
    b.box(sx, 1.17, hd + 0.006, 0.98, 2.1, 0.02, { color: 0x1a1b1d }); b.box(sx, 2.25, hd + 0.03, 1.1, 0.07, 0.06, { color: 0x8c8172 });
    b.box(sx, 0.55, hd + 1.0, 1.5, 0.95, 0.14, { color: 0x6f5f50 }); b.box(sx, 1.45, hd + 1.0, 1.5, 0.85, 0.14, { color: 0xe4d8c1 }); b.box(sx, 1.9, hd + 1.0, 1.56, 0.05, 0.18, { color: 0xb8ab94 });
  }
  b.box(0, 1.12, hd + 0.012, 0.86, 2.0, 0.03, { color: 0x3a6db3 }); b.box(0.3, 1.1, hd + 0.035, 0.05, 0.16, 0.03, { color: 0xd0d4d8 }); // 無障礙廁所的藍色門
  b.box(0, 1.7, hd + 0.03, 0.3, 0.3, 0.01, { color: 0xffffff }); b.box(0, 1.7, hd + 0.04, 0.22, 0.22, 0.01, { color: 0x2a62c9 }); // 無障礙標誌
  for (const sx of [-1, 1]) { b.box(sx * (hw + 0.006), 2.7, 0, 0.02, 0.36, 2.2, { color: 0x262626 }); for (let k = 0; k < 4; k++) b.box(sx * (hw + 0.02), 2.56 + k * 0.09, 0, 0.03, 0.025, 2.2, { color: 0xcfc6b2 }); } // 側面的通風百葉
  b.box(0, 2.7, -hd - 0.006, 3.4, 0.36, 0.02, { color: 0x262626 }); for (let k = 0; k < 4; k++) b.box(0, 2.56 + k * 0.09, -hd - 0.02, 3.4, 0.025, 0.03, { color: 0xcfc6b2 });
  // 右側外牆的洗手台：檯面、兩個水槽、兩支水龍頭、鏡子
  b.box(hw + 0.36, 0.86, 0.5, 0.72, 0.1, 1.9, { color: 0xbab6ad }); b.box(hw + 0.36, 0.45, 0.5, 0.5, 0.8, 1.7, { color: 0x8e8a82 });
  for (const zz of [0.05, 0.95]) { b.box(hw + 0.4, 0.915, zz, 0.44, 0.01, 0.5, { color: 0xe9eef0 }); b.box(hw + 0.4, 0.92, zz, 0.36, 0.005, 0.42, { color: 0x9aa5ab });
    b.pbr(0.25, 0.9); b.tube([hw + 0.02, 1.08, zz], [hw + 0.2, 1.08, zz], 0.014, 0.014, 8, { color: 0xc9ced3 }); b.tube([hw + 0.2, 1.08, zz], [hw + 0.24, 1.0, zz], 0.012, 0.01, 8, { color: 0xc9ced3 }); b.cyl(hw + 0.08, 1.13, zz, 0.018, 0.018, 0.05, 8, { color: 0xc9ced3 }); b.pbr(0.85, 0); }
  b.pbr(0.1, 0.8); b.box(hw + 0.012, 1.65, 0.5, 0.02, 0.7, 1.6, { color: 0x9fb3bf }); b.pbr(0.85, 0);
  b.box(hw + 0.02, 1.65, 0.5, 0.03, 0.78, 1.68, { color: 0x6a6a6a });
  b.cyl(-hw - 0.08, 1.6, -hd - 0.08, 0.05, 0.05, 3.1, 8, { color: 0x8a9196 });               // 落水管
  b.pbr(0.5, 0, 1.4); b.box(0, 2.98, hd + 0.18, 0.7, 0.06, 0.2, { color: 0xfff3d0 }); b.pbr(0.85, 0); // 門口的燈
  for (const q of [[-hw - 0.5, -hd + 0.3], [hw + 0.6, -hd - 0.4], [-hw - 0.4, hd - 0.4]]) { b.ell(q[0], 0.42, q[1], 0.55, 0.45, 0.55, { color: 0x3d7a37 }); b.ell(q[0] + 0.25, 0.55, q[1] + 0.15, 0.38, 0.35, 0.38, { color: 0x4b8d42 }); } // 灌木
  toiletGeo = b.geo();
  const f = new Batch();
  f.box(0, 0.11, 0.3, 0.72, 0.22, 0.58, { color: 0xa19e97 }); f.pbr(0.12, 0); f.box(0, 0.223, 0.31, 0.58, 0.004, 0.44, { color: 0x4a5257 }); f.pbr(0.85, 0); // 水泥槽（底部濕濕的）
  f.cyl(0, 0.228, 0.31, 0.04, 0.04, 0.006, 10, { color: 0x2a2a2a });                       // 排水孔
  f.box(0, 0.55, 0, 0.17, 1.1, 0.17, { color: 0xb3afa5 }); f.box(0, 1.12, 0, 0.21, 0.05, 0.21, { color: 0x9d998f }); // 水泥柱
  f.pbr(0.3, 0.9);
  f.tube([0, 0.84, 0.08], [0, 0.84, 0.2], 0.019, 0.019, 10, { color: 0xc9a24a }); f.tube([0, 0.84, 0.2], [0, 0.75, 0.23], 0.017, 0.014, 10, { color: 0xc9a24a }); // 黃銅水龍頭
  f.ell(0, 0.88, 0.13, 0.026, 0.03, 0.026, { color: 0xc9a24a }); f.tube([0, 0.9, 0.13], [0, 0.95, 0.13], 0.007, 0.007, 6, { color: 0xc9a24a });
  f.tube([-0.045, 0.955, 0.13], [0.045, 0.955, 0.13], 0.008, 0.008, 6, { color: 0xd04040 }); f.tube([0, 0.955, 0.085], [0, 0.955, 0.175], 0.008, 0.008, 6, { color: 0xd04040 }); // 紅色十字把手
  f.pbr(0.85, 0);
  f.box(0, 0.62, 0.088, 0.13, 0.1, 0.006, { color: 0x2f7bd0 }); f.box(0, 0.62, 0.092, 0.09, 0.01, 0.004, { color: 0xffffff }); // 小藍牌
  faucetGeo = f.geo();
  signMat = new THREE.MeshLambertMaterial({ map: signTex() });
}
function show(it) {
  if (!toiletGeo) buildGeos();
  const m = new THREE.Mesh(it.kind === 'toilet' ? toiletGeo : faucetGeo, G.mat.vc);
  m.castShadow = it.kind === 'toilet'; m.receiveShadow = true;
  if (it.kind === 'toilet') { const s = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 0.66), signMat); s.position.set(0, 2.62, TD / 2 + 0.035); m.add(s); }
  const gy = W().groundY ? W().groundY(it.x, it.z) : 0;
  m.position.set(it.x, gy, it.z); m.rotation.y = it.yaw; m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true);
  G.scene.add(m); it.mesh = m;
}
function hide(it) { G.scene.remove(it.mesh); it.mesh = null; }
A.update = function (dt) {
  if (!A.ready) { if (!G.started || !W().anchors || !W().busStops) return; init(); }
  A.t += dt; if (A.t < 0.4) return; A.t = 0;
  const p = G.player;
  for (const it of A.list) { const d = (it.x - p.x) ** 2 + (it.z - p.z) ** 2; if (!it.mesh && d < 240 * 240) show(it); else if (it.mesh && d > 300 * 300) hide(it); }
};
/* 最近的公廁／水龍頭（給提示用） */
A.nearest = function (kind, x, z) { let best = null, bd = 1e18; for (const it of A.list) { if (it.kind !== kind) continue; const d = (it.x - x) ** 2 + (it.z - z) ** 2; if (d < bd) { bd = d; best = it; } } return best ? { it: best, d: Math.sqrt(bd) } : null; };
})();
