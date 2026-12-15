'use strict';
/* 導航：沿著真實道路幫你找路（任務目標、地圖上標的點）。
   1. 路網 A*：路口＝節點、兩路口之間的路段＝邊；開車時遵守單行道，走路不用。
   2. 小地圖／大地圖畫出路線。
   3. 畫面上方的轉彎提示（「120 公尺後 右轉 進入 中正路」）＋腳邊／車頭前方的 3D 方向箭頭。 */
(function () {
const W = G.world; if (!W.ready) return;
const R = W.roads, J = W.junctions, EDG = W.edges;
const NAV = G.nav = { route: null, target: null, key: '', t: 0, info: null, arrow: null };

/* 一段路（e）從 s0 走到 s1 的折線點 */
function edgePts(e, s0, s1, out) {
  const r = R[e.ri], p = r.p, L = r.len, a = L[e.i0] + s0, b = L[e.i0] + s1;
  const push = (x, z) => { const n = out.length; if (n >= 2 && Math.abs(out[n - 2] - x) < 0.05 && Math.abs(out[n - 1] - z) < 0.05) return; out.push(x, z); };
  const at = t => { let i = e.i0; while (i < e.i1 - 1 && L[i + 1] < t) i++; const sl = L[i + 1] - L[i] || 1, u = (t - L[i]) / sl; return [p[2 * i] + (p[2 * i + 2] - p[2 * i]) * u, p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * u]; };
  const q0 = at(a); push(q0[0], q0[1]);
  if (a < b) { for (let i = e.i0 + 1; i < e.i1; i++) if (L[i] > a && L[i] < b) push(p[2 * i], p[2 * i + 1]); }
  else { for (let i = e.i1 - 1; i > e.i0; i--) if (L[i] < a && L[i] > b) push(p[2 * i], p[2 * i + 1]); }
  const q1 = at(b); push(q1[0], q1[1]);
}
const okDir = (e, fwd, drive) => !drive || !((e.o === 1 && !fwd) || (e.o === -1 && fwd));
/* 二元堆積 */
function Heap() { this.a = []; }
Heap.prototype.push = function (f, v) { const a = this.a; a.push([f, v]); let c = a.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (a[p][0] <= a[c][0]) break; const t = a[p]; a[p] = a[c]; a[c] = t; c = p; } };
Heap.prototype.pop = function () { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === c) break; const t = a[m]; a[m] = a[c]; a[c] = t; c = m; } } return top; };

let gScore = null, from = null, fromE = null, seen = null, stamp = 0;
/* 找路：回傳 { pts:[x,z,...], len, steps:[{x,z,ri}] }；drive=true 遵守單行道；offHw=true 走平面道路（要去國道的匝道入口：不要先從別的入口繞國道過去） */
NAV.find = function (ax, az, bx, bz, drive, offHw) {
  const filt = e => e.c <= 9;
  const pp = G.player.veh || G.player, s = W.nearestEdge(ax, az, 160, filt, Math.abs(ax - pp.x) + Math.abs(az - pp.z) < 6 && pp.y > 1.5 ? pp.y : undefined), t = W.nearestEdge(bx, bz, 220, filt); // 起點在國道橋面上：從國道出發
  if (!s || !t) return null;
  const N = J.length;
  if (!gScore || gScore.length !== N) { gScore = new Float64Array(N); from = new Int32Array(N); fromE = new Int32Array(N); seen = new Uint32Array(N); }
  stamp++;
  const H = q => Math.hypot(J[q].x - bx, J[q].z - bz);
  const heap = new Heap();
  const open = (q, g, pj, pe) => { if (seen[q] === stamp && gScore[q] <= g) return; seen[q] = stamp; gScore[q] = g; from[q] = pj; fromE[q] = pe; heap.push(g + H(q), q); };
  const se = s.e, te = t.e;
  // 同一段路：直接沿路走
  if (se === te && okDir(se, t.s >= s.s, drive)) { const pts = [ax, az]; edgePts(se, s.s, t.s, pts); pts.push(bx, bz); return { pts, len: Math.abs(t.s - s.s) }; }
  if (okDir(se, false, drive)) open(se.a, s.s, -1, se.id);           // 往 a 端
  if (okDir(se, true, drive)) open(se.b, se.len - s.s, -1, se.id);   // 往 b 端
  const goal = new Map(); // 到終點那段路的兩端
  if (okDir(te, true, drive)) goal.set(te.a, t.s);
  if (okDir(te, false, drive)) goal.set(te.b, te.len - t.s);
  let best = -1, bestG = 1e18, it = 0;
  while (heap.a.length && it++ < 60000) {
    const [f, q] = heap.pop(); if (f - H(q) > gScore[q] + 1e-6) continue;
    if (f >= bestG) break;
    if (goal.has(q)) { const g = gScore[q] + goal.get(q); if (g < bestG) { bestG = g; best = q; } }
    const es = J[q].e; if (!es) continue;
    for (const id of es) {
      const e = EDG[id]; if (!filt(e)) continue;
      const fwd = e.a === q, o = fwd ? e.b : e.a; if (!okDir(e, fwd, drive)) continue;
      if (o === q) continue;
      open(o, gScore[q] + e.len * (e.mw ? (offHw ? 8 : drive ? (e.mw === 1 ? 0.55 : 0.85) : 4) : e.c >= 8 ? 1.35 : e.c >= 6 ? 1.1 : 1), q, id); // 小巷子稍微不鼓勵；開車走國道比較快，走路不走國道
    }
  }
  if (best < 0) return drive ? NAV.find(ax, az, bx, bz, false, offHw) : null;
  // 回溯
  const chain = []; let q = best;
  while (q >= 0) { chain.push([q, fromE[q]]); q = from[q]; }
  chain.reverse();
  const pts = [ax, az]; const first = chain[0];
  edgePts(se, s.s, first[0] === se.a ? 0 : se.len, pts);
  const steps = [];
  for (let k = 1; k < chain.length; k++) { const jq = chain[k][0], e = EDG[chain[k][1]], fwd = e.b === jq; steps.push({ x: J[chain[k - 1][0]].x, z: J[chain[k - 1][0]].z, ri: e.ri }); edgePts(e, fwd ? 0 : e.len, fwd ? e.len : 0, pts); }
  steps.push({ x: J[best].x, z: J[best].z, ri: te.ri });
  edgePts(te, best === te.a ? 0 : te.len, t.s, pts);
  pts.push(bx, bz);
  return { pts, len: bestG, steps };
};

/* 目前要導航去哪裡：任務目標優先，其次是地圖上標的點 */
function currentTarget() {
  const MS = G.missions;
  if (MS && MS.active && MS.target) return { x: MS.target.x, z: MS.target.z, name: '任務目標', mission: true };
  if (G.waypoint) return G.waypoint;
  return null;
}
/* 玩家在路線上的位置：回傳最近的線段索引與投影點 */
function project(pts, x, z) {
  let bi = 0, bd = 1e18, bx = pts[0], bz = pts[1], bt = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) { const q = W.geo.near(x, z, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); if (q[3] < bd) { bd = q[3]; bi = i; bx = q[0]; bz = q[1]; bt = q[2]; } }
  return { i: bi, x: bx, z: bz, d: Math.sqrt(bd), t: bt };
}
NAV.project = project;
const TURN = (a) => { const d = Math.abs(a) * 180 / Math.PI; if (d < 30) return null; if (d > 150) return '迴轉'; return (a > 0 ? '右' : '左') + (d < 60 ? '前方' : '轉'); };
/* 路線上某個頂點前後 L 公尺的點（用來判斷路口的轉向，不會被彎曲道路的小折點騙到） */
function walkFrom(pts, i, L, dir) {
  let x = pts[i], z = pts[i + 1], left = L;
  for (let k = i + 2 * dir; k >= 0 && k + 1 < pts.length; k += 2 * dir) {
    const dx = pts[k] - x, dz = pts[k + 1] - z, l = Math.hypot(dx, dz);
    if (l >= left) return [x + dx / l * left, z + dz / l * left];
    left -= l; x = pts[k]; z = pts[k + 1];
  }
  return [x, z];
}
/* 從玩家位置沿路線往前找下一個要轉彎的路口（只看路口，不看路本身的彎） */
function nextTurn(route, pr) {
  const pts = route.pts, steps = route.steps || [];
  if (!route.vix) { // 每個路口對到折線上的頂點
    route.vix = steps.map(st => { let bi = 2, bd = 1e18; for (let i = 2; i + 3 < pts.length; i += 2) { const d = (pts[i] - st.x) ** 2 + (pts[i + 1] - st.z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; });
    const cum = [0]; for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1])); route.cum = cum;
  }
  const here = route.cum[pr.i / 2] + Math.hypot(pr.x - pts[pr.i], pr.z - pts[pr.i + 1]);
  for (let k = 0; k < steps.length; k++) {
    const vi = route.vix[k], at = route.cum[vi / 2]; if (at < here + 7 || at < 10) continue; // 已經在路口上（或剛起步接上道路）就不再提示這個路口
    const a = walkFrom(pts, vi, 12, -1), b = walkFrom(pts, vi, 12, 1);
    const ax = pts[vi] - a[0], az = pts[vi + 1] - a[1], bx = b[0] - pts[vi], bz = b[1] - pts[vi + 1];
    if (Math.hypot(ax, az) < 2 || Math.hypot(bx, bz) < 2) continue;
    const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); // 正＝右轉（x 東 z 南的座標系）
    const tn = TURN(ang); if (!tn) continue;
    return { x: pts[vi], z: pts[vi + 1], d: at - here, turn: tn, ang, vi };
  }
  return null;
}
/* 沿路線往前 ahead 公尺的點（箭頭要指的方向） */
function lookAhead(pts, pr, ahead) {
  let x = pr.x, z = pr.z, left = ahead;
  for (let i = pr.i + 2; i + 1 < pts.length; i += 2) {
    const dx = pts[i] - x, dz = pts[i + 1] - z, l = Math.hypot(dx, dz);
    if (l >= left) return { x: x + dx / l * left, z: z + dz / l * left };
    left -= l; x = pts[i]; z = pts[i + 1];
  }
  return { x, z };
}
function roadNameAt(x, z) { const pp = G.player.veh || G.player, n = W.nearestEdge(x, z, 25, null, pp.y > 1.5 ? pp.y : undefined); return n ? W.name(R[n.e.ri].n) : ''; } // 在國道橋面上：顯示國道的名字

/* 3D 箭頭：平放的粗箭頭，黃色發光，跟著玩家 */
function makeArrow() {
  const sh = new THREE.Shape();
  sh.moveTo(0, 1.25); sh.lineTo(0.85, 0.2); sh.lineTo(0.32, 0.2); sh.lineTo(0.32, -0.95); sh.lineTo(-0.32, -0.95); sh.lineTo(-0.32, 0.2); sh.lineTo(-0.85, 0.2); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.04, bevelSegments: 1 });
  geo.rotateX(Math.PI / 2);  // 平放，尖端朝 +z（原本多轉了半圈，箭頭指著路線的反方向）
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.92, depthTest: true });
  const edge = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x3a2a00, transparent: true, opacity: 0.55 }));
  edge.scale.set(1.12, 1, 1.12); edge.position.y = -0.03;
  const m = new THREE.Mesh(geo, mat); const g = new THREE.Group(); g.add(edge); g.add(m); g.renderOrder = 5;
  g.visible = false; G.scene.add(g); return g;
}

NAV.update = function (dt) {
  const p = G.player, tg = currentTarget();
  if (!NAV.arrow && G.scene) NAV.arrow = makeArrow();
  if (!tg || p.dead) { NAV.route = null; NAV.info = null; NAV.target = null; if (NAV.arrow) NAV.arrow.visible = false; return; }
  const drive = !!p.veh && p.veh.type !== 'scooter' ? true : !!p.veh;
  const key = Math.round(tg.x) + ',' + Math.round(tg.z) + ',' + drive;
  NAV.t -= dt;
  const moved = NAV.target && U.dist(NAV.target.x, NAV.target.z, tg.x, tg.z) > 12;
  let off = false, pr = null;
  if (NAV.route) { pr = project(NAV.route.pts, p.x, p.z); off = pr.d > 28; }
  if (!NAV.route || NAV.key !== key && (moved || NAV.key.split(',')[2] !== String(drive)) || (off && NAV.t <= 0) || (moved && NAV.t <= 0)) {
    NAV.route = NAV.find(p.x, p.z, tg.x, tg.z, drive, !!tg.hw); NAV.key = key; NAV.target = { x: tg.x, z: tg.z }; NAV.t = 1.5;
    pr = NAV.route ? project(NAV.route.pts, p.x, p.z) : null;
  }
  const direct = U.dist(p.x, p.z, tg.x, tg.z);
  let aim;
  if (!NAV.route || direct < 30) { aim = { x: tg.x, z: tg.z }; NAV.info = { d: direct, turn: null, name: tg.name, left: direct }; }
  else {
    const pts = NAV.route.pts;
    // 剩餘距離
    let left = Math.hypot(pts[pr.i + 2] - pr.x, pts[pr.i + 3] - pr.z); for (let i = pr.i + 2; i + 3 < pts.length; i += 2) left += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    const nt = nextTurn(NAV.route, pr);
    let road = '';
    if (nt) { const ah = walkFrom(pts, nt.vi, 18, 1); road = roadNameAt(ah[0], ah[1]); }
    NAV.info = { d: nt ? nt.d : left, turn: nt ? nt.turn : null, road, left, name: tg.name, cur: roadNameAt(p.x, p.z) };
    aim = lookAhead(pts, pr, p.veh ? 22 : 9);
  }
  // 3D 箭頭
  const A = NAV.arrow; if (!A) return;
  const ax = aim.x - p.x, az = aim.z - p.z, yaw = Math.atan2(ax, az);
  const v = p.veh, fwd = v ? 4.6 : 1.6, fy = v ? v.yaw : p.yaw;
  const px = p.x + Math.sin(fy) * fwd * (v ? 1 : 0.6) + Math.sin(yaw) * (v ? 0 : 0.9), pz = p.z + Math.cos(fy) * fwd * (v ? 1 : 0.6) + Math.cos(yaw) * (v ? 0 : 0.9);
  const y = (v ? v.y + 2.4 : p.y + 0.18) + Math.sin(G.t * 3) * (v ? 0.15 : 0.04);
  A.position.set(px, y, pz); A.rotation.y = yaw; A.scale.setScalar(v ? 1.25 : 0.7);
  A.visible = direct > 6 && !G.busy;
};
/* 給地圖畫路線用 */
NAV.drawRoute = function (ctx, toPx, width, color) {
  const r = NAV.route; if (!r) return;
  const pts = r.pts, p = G.player, pr = project(pts, p.x, p.z);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pass of [0, 1]) {
    ctx.beginPath(); let q = toPx(pr.x, pr.z); ctx.moveTo(q[0], q[1]);
    for (let i = pr.i + 2; i + 1 < pts.length; i += 2) { q = toPx(pts[i], pts[i + 1]); ctx.lineTo(q[0], q[1]); }
    ctx.strokeStyle = pass ? (color || '#ffd23d') : 'rgba(0,0,0,.55)'; ctx.lineWidth = pass ? width : width + 3; ctx.stroke();
  }
  ctx.restore();
};
})();
