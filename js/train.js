'use strict';
/* 台鐵縱貫線的通勤電聯車（原創外觀）：沿著地圖上的鐵軌來回跑，停靠中壢、內壢；
   平交道（紅燈、鈴聲、柵欄、方向指示燈），車子和路人會停下來等；可以在車站買票搭車。 */
(function () {
const W = G.world; if (!W.ready || !window.ZHONGLI_MAP) return;
const M = window.ZHONGLI_MAP, E = G.ent, FX = G.fx;
const TR = G.train = { trains: [], xings: [], stations: [], paths: [], off: false, ready: false, prof: { gear: 0, cat: 0, upd: 0 } };
const RT = 0.23;                 // 軌頂高度（cityb.js 畫的鐵軌：道碴 0.06、鋼軌頂 0.23）
const NCAR = 4, PITCH = 20, TLEN = NCAR * PITCH, HALF = 9.75, BOG = 7.0; // 4 節車廂、每節 20 公尺、轉向架中心距車廂中心 7 公尺
const VMAX = 22, ACC = 0.85, DEC = 0.75, DEC_E = 1.5, DWELL = 34, TURN = 40, EXT = 320;
const hyp = Math.hypot;

/* ================= 路線：把 OSM 的縱貫線鐵軌接成兩條連續的軌道（往東、往西） ================= */
function buildPaths() {
  const main = M.rails.filter(r => r.k === 0 && !r.tu && W.name(r.n) === '縱貫線');
  const A = r => [r.p[0], r.p[1]], B = r => [r.p[r.p.length - 2], r.p[r.p.length - 1]], close = (a, b) => hyp(a[0] - b[0], a[1] - b[1]) < 1.5;
  // OSM 有幾座小橋的軌道方向畫反了：接到一半找不到下一段時，短的（120 公尺內）可以倒過來接，不然路線會斷在橋頭
  const short = q => hyp(q.p[0] - q.p[q.p.length - 2], q.p[1] - q.p[q.p.length - 1]) < 120, rev = r => { const p = []; for (let k = r.p.length - 2; k >= 0; k -= 2) p.push(r.p[k], r.p[k + 1]); return Object.assign({}, r, { p, of: r }); };
  const out = [];
  for (const r of main) {
    if (main.some(q => q !== r && (close(B(q), A(r)) || (short(q) && close(A(q), A(r)))))) continue; // 不是起點
    const ch = [r]; let c = r;
    for (;;) { const used = q => ch.some(o => (o.of || o) === q); let nx = main.find(q => !used(q) && close(A(q), B(c))); if (!nx) { nx = main.find(q => !used(q) && short(q) && close(B(q), B(c))); if (nx) nx = rev(nx); } if (!nx) break; ch.push(nx); c = nx; }
    const p = []; for (const q of ch) for (let k = 0; k < q.p.length; k += 2) { if (p.length && hyp(q.p[k] - p[p.length - 2], q.p[k + 1] - p[p.length - 1]) < 0.3) continue; p.push(q.p[k], q.p[k + 1]); }
    let L = 0; for (let k = 2; k < p.length; k += 2) L += hyp(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
    if (L > 2000) out.push(mkPath(p));
  }
  // 只用經過中壢車站的那兩條（往東、往西各一條最長的），往東（x 越走越大）的放第 0 條
  const thru = out.filter(P => proj(P, 0, 0).dist < 80), dir = P => P.x[P.n - 1] - P.x[0], lng = a => a.sort((p, q) => q.L - p.L)[0], E1 = lng(thru.filter(P => dir(P) > 0)), W1 = lng(thru.filter(P => dir(P) <= 0));
  if (E1 && W1) { out.length = 0; out.push(E1, W1); } else { out.sort((a, b) => dir(b) - dir(a)); out.length = Math.min(2, out.length); }
  out.forEach((P, i) => { P.id = i; P.name = i === 0 ? '往東' : '往西'; });
  return out;
}
function mkPath(p) {
  const n0 = p.length / 2, d0 = [p[0] - p[2], p[1] - p[3]], d1 = [p[2 * n0 - 2] - p[2 * n0 - 4], p[2 * n0 - 1] - p[2 * n0 - 3]];
  const l0 = hyp(d0[0], d0[1]), l1 = hyp(d1[0], d1[1]);
  const q = [p[0] + d0[0] / l0 * EXT, p[1] + d0[1] / l0 * EXT].concat(p, [p[2 * n0 - 2] + d1[0] / l1 * EXT, p[2 * n0 - 1] + d1[1] / l1 * EXT]);
  const n = q.length / 2, x = new Float64Array(n), z = new Float64Array(n), c = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = q[2 * i]; z[i] = q[2 * i + 1]; if (i) c[i] = c[i - 1] + hyp(x[i] - x[i - 1], z[i] - z[i - 1]); }
  return { x, z, c, n, L: c[n - 1], s0: EXT, s1: c[n - 1] - EXT, stops: [], xs: [] };
}
/* 沿著軌道 s 公尺處的點與方向 */
function seg(P, s) { let lo = 0, hi = P.n - 2; if (s <= 0) return 0; if (s >= P.c[hi]) return hi; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.c[m] <= s) lo = m; else hi = m - 1; } return lo; }
function at(P, s, o) {
  const i = seg(P, s), l = (P.c[i + 1] - P.c[i]) || 1, t = (s - P.c[i]) / l, dx = (P.x[i + 1] - P.x[i]) / l, dz = (P.z[i + 1] - P.z[i]) / l;
  o = o || {}; o.x = P.x[i] + (P.x[i + 1] - P.x[i]) * t; o.z = P.z[i] + (P.z[i + 1] - P.z[i]) * t; o.dx = dx; o.dz = dz; return o;
}
/* 點投影到軌道上：回傳 {s, d（往右為正的橫向距離）} */
function proj(P, x, z, s0, s1) {
  let best = 1e18, bs = 0, bd = 0; const i0 = s0 === undefined ? 0 : seg(P, s0), i1 = s1 === undefined ? P.n - 2 : seg(P, s1);
  for (let i = i0; i <= i1; i++) {
    const ax = P.x[i], az = P.z[i], ex = P.x[i + 1] - ax, ez = P.z[i + 1] - az, L2 = ex * ex + ez * ez || 1e-9;
    let t = ((x - ax) * ex + (z - az) * ez) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t, qz = az + ez * t, d2 = (x - qx) ** 2 + (z - qz) ** 2;
    if (d2 < best) { best = d2; const L = Math.sqrt(L2); bs = P.c[i] + t * L; bd = ((x - ax) * -ez + (z - az) * ex) / L; }
  }
  return { s: bs, d: bd, dist: Math.sqrt(best) }; // d>0：在行進方向的右邊（右手邊 = (-dz, dx)）
}
TR.at = at; TR.proj = proj;

TR.init0 = function () {
  const P = TR.paths = buildPaths();
  if (P.length < 2) return false;
  /* ---------- 車站 ---------- */
  const poi = re => { let b = null; for (const q of M.pois) { const nm = W.name(q.n); if (re.test(nm) && (!b || (q.area || 0) > (b.area || 0))) b = q; } return b; };
  const nl = poi(/^內壢火車站$/) || poi(/內壢火車站/) || poi(/內壢/);
  const defs = [{ id: 'zhongli', name: '中壢', en: 'Zhongli', x: 0, z: 0 }];
  if (nl) defs.push({ id: 'neili', name: '內壢', en: 'Neili', x: nl.x, z: nl.z });
  { let ty = null; for (let k = M.first.pois; k < M.pois.length; k++) { const q = M.pois[k]; if (q.c === 'station' && /^(臺鐵|台鐵)?桃園(火車站|車站)?$/.test(W.name(q.n)) && P.some(p => proj(p, q.x, q.z).dist < 120) && (!ty || (q.area || 0) > (ty.area || 0))) ty = q; } if (ty) defs.push({ id: 'taoyuan', name: '桃園', en: 'Taoyuan', x: ty.x, z: ty.z }); }
  for (const d of defs) {
    const st = Object.assign({ tracks: [] }, d);
    for (const p of P) { const q = proj(p, d.x, d.z); st.tracks.push({ P: p, s: q.s }); }
    TR.stations.push(st);
  }
  /* 月台：看軌道兩側哪邊有空間（旁邊另一條軌道離太近就放另一邊）；兩條主線中間夠寬就做共用的島式月台 */
  const others = M.rails.filter(r => r.k === 0 && !r.tu);
  for (const st of TR.stations) for (const tk of st.tracks) {
    const o = at(tk.P, tk.s), side = [[], []];
    for (const r of others) {
      let best = 1e18, bd = 0;
      for (let k = 0; k + 3 < r.p.length; k += 2) { const q = W.geo.near(o.x, o.z, r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3]); if (q[3] < best) { best = q[3]; bd = (q[0] - o.x) * -o.dz + (q[1] - o.z) * o.dx; } }
      if (best < 900 && Math.abs(bd) > 1) side[bd > 0 ? 1 : 0].push({ d: Math.abs(bd), main: P.some(p => p !== tk.P && proj(p, o.x + -o.dz * bd, o.z + o.dx * bd).dist < 0.8) });
    }
    const opt = [0, 1].map(k => { const a = side[k].sort((u, v) => u.d - v.d)[0]; return { sgn: k ? 1 : -1, w: a ? Math.min(6, a.d - 3.3) : 5.5, shared: !!(a && a.main) }; }).filter(q => q.w >= 4.2);
    opt.sort((u, v) => (v.shared - u.shared) || (v.w - u.w));
    tk.plat = opt[0] || { sgn: -1, w: 5.5, shared: false };
    tk.stop = tk.s + TLEN / 2; // 列車停在月台中間：車頭停在這裡
    tk.P.stops.push({ st, tk, s: tk.stop });
  }
  for (const p of P) p.stops.sort((a, b) => a.s - b.s);
  buildXings();
  return true;
};
/* 路上第 s 公尺、往右偏 side 的點 */
function roadPt(r, s, side) {
  const p = r.p, L = r.len; let i = 0; while (i < L.length - 2 && L[i + 1] < s) i++;
  const sl = (L[i + 1] - L[i]) || 1, t = (s - L[i]) / sl, dx = (p[2 * i + 2] - p[2 * i]) / sl, dz = (p[2 * i + 3] - p[2 * i + 1]) / sl;
  return { x: p[2 * i] + dx * (s - L[i]) - dz * (side || 0), z: p[2 * i + 1] + dz * (s - L[i]) + dx * (side || 0), dx, dz };
}
TR.roadPt = roadPt;
/* ================= 平交道：道路和兩條主線交叉的地方 ================= */
function buildXings() {
  const R = W.roads, hits = [];
  const PB = TR.paths.map(P => { const b = []; for (let i = 0; i < P.n - 1; i++) b.push(Math.min(P.x[i], P.x[i + 1]), Math.min(P.z[i], P.z[i + 1]), Math.max(P.x[i], P.x[i + 1]), Math.max(P.z[i], P.z[i + 1])); return b; });
  R.forEach((r, ri) => {
    if (r.elev || r.tu || r.c > 12) return; const p = r.p;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], bx = p[k + 2], bz = p[k + 3], x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      TR.paths.forEach((P, pi) => {
        const bb = PB[pi];
        for (let i = 0; i < P.n - 1; i++) {
          if (bb[4 * i] > x1 || bb[4 * i + 2] < x0 || bb[4 * i + 1] > z1 || bb[4 * i + 3] < z0) continue;
          if (P.c[i + 1] < P.s0 || P.c[i] > P.s1) continue;
          const t = W.geo.segX(ax, az, bx, bz, P.x[i], P.z[i], P.x[i + 1], P.z[i + 1]); if (t < 0) continue;
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t, sl = hyp(bx - ax, bz - az) || 1, pl = (P.c[i + 1] - P.c[i]) || 1;
          const sn = Math.abs(((bx - ax) * (P.z[i + 1] - P.z[i]) - (bz - az) * (P.x[i + 1] - P.x[i])) / sl / pl);
          hits.push({ ri, rs: r.len[k / 2] + t * sl, pi, ps: P.c[i] + hyp(x - P.x[i], z - P.z[i]), x, z, sn });
        }
      });
    }
  });
  // 同一條路、30 公尺內的交點合成一個平交道
  const byR = new Map(); for (const h of hits) { let a = byR.get(h.ri); if (!a) byR.set(h.ri, a = []); a.push(h); }
  const X = [];
  for (const [ri, a] of byR) {
    a.sort((u, v) => u.rs - v.rs);
    let cur = null;
    for (const h of a) { if (!cur || h.rs - cur[cur.length - 1].rs > 30) X.push(cur = []); if (!cur.some(q => q.pi === h.pi && Math.abs(q.ps - h.ps) < 2)) cur.push(h); }
  }
  const edgesOf = new Map(); for (const e of W.edges) { let a = edgesOf.get(e.ri); if (!a) edgesOf.set(e.ri, a = []); a.push(e); }
  for (const cl of X) {
    const r = R[cl[0].ri], sn = Math.max(0.35, Math.min(...cl.map(h => h.sn)));
    const sMin = Math.min(...cl.map(h => h.rs)), sMax = Math.max(...cl.map(h => h.rs)), g = 3.3 / sn;
    const x = cl.reduce((u, h) => u + h.x, 0) / cl.length, z = cl.reduce((u, h) => u + h.z, 0) / cl.length;
    // 在月台範圍裡的（車站內的通道）不算
    if (TR.stations.some(st => st.tracks.some(tk => cl.some(h => h.pi === tk.P.id && h.ps > tk.s - 58 && h.ps < tk.s + 58)))) continue;
    const xg = { id: TR.xings.length, ri: cl[0].ri, r, c: r.c, w: r.w, x, z, sn, foot: r.c >= 10 || !r.drive, ga: sMin - g, gb: sMax + g, hits: cl, on: false, onT: 0, boom: 0, lamp: 0, dir: 0, gear: true, built: null };
    xg.name = W.name(r.n) || ''; { const q = at(TR.paths[cl[0].pi], cl[0].ps); xg.rdx = q.dx; xg.rdz = q.dz; }
    TR.xings.push(xg);
    for (const h of cl) TR.paths[h.pi].xs.push({ xg, s: h.ps });
    for (const e of edgesOf.get(xg.ri) || []) { const s0 = r.len[e.i0], s1 = r.len[e.i1]; if (xg.gb < s0 - 40 || xg.ga > s1 + 40) continue; (e.rx = e.rx || []).push({ xg, a: xg.ga - s0, b: xg.gb - s0 }); }
  }
  // 兩條路疊在一起（同一條街分成兩段資料）：只畫寬的那一條的設備
  for (const a of TR.xings) for (const b of TR.xings) if (a !== b && a.gear && b.gear && hyp(a.x - b.x, a.z - b.z) < 8 && (b.w < a.w || (b.w === a.w && b.id > a.id))) { b.gear = false; b.twin = a; }
  for (const P of TR.paths) P.xs.sort((u, v) => u.s - v.s);
}

/* ================= 列車運行 =================
   t.s＝車頭（前端連結器）在軌道上的位置；每節車廂往後 20 公尺。開到終點（地圖邊界外）就藏起來，等一下從另一條軌道開回來。 */
function mkTrain(pid, s, mode) {
  const t = { id: TR.trains.length, pid, s, v: mode === 'dwell' ? 0 : 16, mode: mode || 'run', t: mode === 'dwell' ? DWELL : 0, ns: 0, door: 0, doorSide: 0, brake: 0, hornT: 0, holdT: 0, spin: 0, cars: [], hit: [] };
  t.ns = nextStop(t);
  TR.trains.push(t); return t;
}
function nextStop(t) { const st = TR.paths[t.pid].stops; let i = 0; while (i < st.length && st[i].s < t.s - 1) i++; return i; }
TR.trackFree = function (pid, except) { for (const o of TR.trains) if (o !== except && o.pid === pid && o.mode !== 'off' && o.s - TLEN < TR.paths[pid].s0 + 600) return false; return true; };
/* 前方障礙物（站在軌道上的人、卡在軌道上的車）：回傳距離車頭幾公尺，沒有就回傳 Infinity */
const TMPO = {};
function obstacleAhead(t, range) {
  const P = TR.paths[t.pid], f = at(P, t.s, TMPO), fx = f.dx, fz = f.dz, fx0 = f.x, fz0 = f.z; let best = Infinity;
  const test = (x, z, r, y) => {
    if (y !== undefined && y > 2.2) return; const dx = x - fx0, dz = z - fz0, al = dx * fx + dz * fz; if (al < -1 || al > range) return;
    const q = at(P, t.s + al, TMPO), lat = Math.abs((x - q.x) * -q.dz + (z - q.z) * q.dx); if (lat < 1.5 + r && al < best) best = Math.max(0, al); // 有壓到車身的範圍才算（被推到旁邊的車不算）
  };
  const p = G.player;
  if (p && !p.dead && !TR.riding) { if (p.veh) { if (!p.veh.spec.boat) test(p.veh.x, p.veh.z, p.veh.spec.wid / 2); } else test(p.x, p.z, 0.35, p.y); }
  for (const v of G.vehicles) { if (v.spec.boat || Math.abs(v.x - fx0) > range + 10 || Math.abs(v.z - fz0) > range + 10) continue; test(v.x, v.z, v.spec.wid / 2); }
  for (const n of G.npcs) { if (n.hp <= 0 && !n.air) continue; if (Math.abs(n.x - fx0) > range + 5 || Math.abs(n.z - fz0) > range + 5) continue; test(n.x, n.z, 0.3, n.y); }
  return best;
}
function stepTrain(t, dt, quick) {
  const P = TR.paths[t.pid];
  if (t.mode === 'off') { t.t -= dt; if (t.t <= 0 && TR.trackFree(1 - t.pid, t)) { t.pid = 1 - t.pid; t.s = TR.paths[t.pid].s0 - 30; t.v = 14; t.mode = 'run'; t.ns = nextStop(t); t.brake = 0; } return; }
  if (t.mode === 'dwell') {
    t.t -= dt;
    const open = t.t > 4 && t.t < DWELL - 2.2; t.door = U.clamp(t.door + (open ? dt : -dt) / 1.6, 0, 1);
    if (!quick && open && !t.chimed) { t.chimed = true; }
    if (t.t <= 4 && !t.closing) { t.closing = true; if (!quick) TR.sfxDoor(t); }
    if (t.t <= 0) { t.mode = 'run'; t.ns++; t.closing = false; t.chimed = false; t.door = 0; if (!quick) TR.sfxDepart(t); }
    return;
  }
  if (t.mode === 'hold') { // 撞到東西：停下來處理
    t.holdT -= dt; t.v = Math.max(0, t.v - DEC_E * dt); t.s += t.v * dt;
    if (t.holdT <= 0 && t.v <= 0) { t.mode = 'run'; t.brake = 0; }
    return;
  }
  let vt = VMAX;
  const stp = P.stops[t.ns];
  if (stp) { const d = stp.s - t.s; vt = Math.min(vt, Math.sqrt(2 * DEC * Math.max(0, d)) + (d > 0.5 ? 0.35 : 0)); if (d < 0.12) { t.s = stp.s; t.v = 0; t.mode = 'dwell'; t.t = DWELL; t.doorSide = stp.tk.plat.sgn; t.st = stp; if (!quick) TR.sfxArrive(t); return; } }
  for (const o of TR.trains) if (o !== t && o.pid === t.pid && o.mode !== 'off' && o.s > t.s) vt = Math.min(vt, Math.sqrt(2 * DEC * Math.max(0, o.s - TLEN - t.s - 150)));
  t.brake = 0;
  if (!quick) { // 前方有人或車：緊急煞車、鳴笛
    const range = Math.max(60, t.v * t.v / (2 * DEC_E) + 40), ob = obstacleAhead(t, range);
    if (ob < range) { vt = Math.min(vt, Math.sqrt(2 * DEC_E * Math.max(0, ob - 6))); t.brake = 2; if (G.t > t.hornT) { t.hornT = G.t + 2.6; TR.sfxHorn(t); } }
  }
  const dv = vt - t.v; t.v += U.clamp(dv, -(t.brake === 2 ? DEC_E : Math.max(DEC, -dv > 2 ? DEC_E : DEC)) * dt, ACC * dt * (t.v < 10 ? 1 : 0.7));
  if (t.v < 0) t.v = 0;
  t.s += t.v * dt;
  if (t.s - TLEN > P.s1 + 40) { t.mode = 'off'; t.t = TURN; t.v = 0; }
}
TR.step = stepTrain;
/* 快轉：只算列車移動（不撞東西、不出聲），直到 cond() 成立或時間到；回傳經過幾秒 */
TR.simUntil = function (cond, maxSec) {
  let s = 0; const dt = 0.25;
  while (s < maxSec) { if (cond()) break; for (const t of TR.trains) stepTrain(t, dt, true); s += dt; }
  return s;
};
TR.sfxDoor = TR.sfxDepart = TR.sfxArrive = TR.sfxHorn = function () {};

/* ================= 列車模型（原創塗裝：不鏽鋼車身、深青色腰帶、橘色細線） =================
   車廂座標：+z 往車頭、+x 往右、y=0 在軌頂。車身長 19.5 m、寬 2.94 m，地板高 1.0 m。 */
const C = { steel: 0xc6cbcf, steelD: 0xa3aaaf, teal: 0x0f7d78, tealD: 0x0a5a56, orange: 0xf08a24, black: 0x16191c, rubber: 0x232527, under: 0x33363a, under2: 0x44484d,
  roof: 0x6d747a, inWall: 0xe3e5e1, inLow: 0xc9cdc9, inCeil: 0xf3f3ef, floor: 0x6b7178, seat: 0x3a69a0, seatP: 0xb4532e, pole: 0xd8dbde, yellow: 0xf0c02e, lamp: 0xfffbf0 };
const PB = { steel: [0.3, 0.78, 0], paint: [0.38, 0.35, 0], gloss: [0.12, 0.6, 0], rub: [0.92, 0, 0], matte: [0.85, 0.05, 0], lam: [0.6, 0, 0], light: [0.6, 0, 1.0], led: [0.5, 0, 0.6], chrome: [0.18, 1, 0] };
const pb = (b, k) => b.pbr(PB[k][0], PB[k][1], PB[k][2]);
const XO = 1.47, XI = 1.43, FL = 1.0, YB = 0.95, YS = 1.1, YT = 3.35, WIN0 = 1.95, WIN1 = 3.0, DR1 = 3.05;
function face(b, a, p1, c, d, n, hex) {
  const ux = p1[0] - a[0], uy = p1[1] - a[1], uz = p1[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, col = Batch.rgb(hex);
  if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) b.quad(a, p1, c, d, n, null, col); else b.quad(a, d, c, p1, n, null, col);
}
const rX = (b, x, z0, z1, y0, y1, s, hex) => face(b, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [s, 0, 0], hex);
const rY = (b, y, x0, x1, z0, z1, s, hex) => face(b, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, s, 0], hex);
const rZ = (b, z, x0, x1, y0, y1, s, hex) => face(b, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, s], hex);
/* 側牆分段：P＝窗間柱、W＝客室窗、D＝客室門、K＝駕駛室門、V＝駕駛室側窗 */
const DOORS = [-6.4, 0, 6.4];
function layout(cab) {
  const h = [['P', -9.75, -9.3], ['W', -9.3, -7.9], ['P', -7.9, -7.05], ['D', -7.05, -5.75], ['P', -5.75, -4.95], ['W', -4.95, -3.3], ['P', -3.3, -3.0], ['W', -3.0, -1.35], ['P', -1.35, -0.65], ['D', -0.65, 0.65],
    ['P', 0.65, 1.35], ['W', 1.35, 3.0], ['P', 3.0, 3.3], ['W', 3.3, 4.95], ['P', 4.95, 5.75], ['D', 5.75, 7.05]];
  if (cab) h.push(['P', 7.05, 7.75], ['K', 7.75, 8.45], ['P', 8.45, 8.6], ['V', 8.6, 9.25], ['P', 9.25, 9.4]);
  else h.push(['P', 7.05, 7.9], ['W', 7.9, 9.3], ['P', 9.3, 9.75]);
  return h;
}
/* 外板顏色分層（由下往上）：不鏽鋼、橘線、深青腰帶、窗帶（黑） */
const BANDS = [[YS, 1.6, C.steel, 'steel'], [1.6, 1.645, C.orange, 'paint'], [1.645, 1.69, C.steel, 'steel'], [1.69, 1.92, C.teal, 'paint'], [1.92, WIN0, C.steel, 'steel']];
function outerBands(b, x, s, z0, z1, y0, y1) {
  for (const q of BANDS) { const a = Math.max(y0, q[0]), c = Math.min(y1, q[1]); if (c - a < 1e-4) continue; pb(b, q[3]); rX(b, x, z0, z1, a, c, s, q[2]); }
  if (y1 > WIN0 + 1e-4) { const a = Math.max(y0, WIN0), c = Math.min(y1, WIN1); if (c > a) { pb(b, 'gloss'); rX(b, x, z0, z1, a, c, s, C.black); } }
  if (y1 > WIN1 + 1e-4) { pb(b, 'steel'); rX(b, x, z0, z1, Math.max(y0, WIN1), y1, s, C.steel); }
}
function sideWall(b, s, cab, full, glass) {
  const X = XO * s, Xi = XI * s;
  for (const [k, z0, z1] of layout(cab)) {
    const inCab = cab && z0 >= 7.5;
    if (k === 'P' || !full) { outerBands(b, X, s, z0, z1, YS, YT); if (full) { pb(b, 'lam'); rX(b, Xi, z0, z1, FL, WIN0, -s, C.inLow); rX(b, Xi, z0, z1, WIN0, 3.3, -s, inCab ? 0x5a5f64 : C.inWall); } if (!full && k !== 'P' && glass) glass.push([k, z0, z1]); continue; }
    const top = k === 'W' ? WIN1 : k === 'V' ? 2.92 : DR1, bot = k === 'W' ? WIN0 : k === 'V' ? 2.05 : FL;
    // 開口上下的牆
    if (bot > YS) outerBands(b, X, s, z0, z1, YS, bot);
    outerBands(b, X, s, z0, z1, top, YT);
    pb(b, 'lam'); if (bot > FL) rX(b, Xi, z0, z1, FL, bot, -s, C.inLow); rX(b, Xi, z0, z1, top, 3.3, -s, inCab ? 0x5a5f64 : C.inWall);
    // 開口的內緣（牆厚）
    pb(b, 'matte'); rY(b, top, Math.min(X, Xi), Math.max(X, Xi), z0, z1, -1, C.rubber); if (bot > FL) rY(b, bot, Math.min(X, Xi), Math.max(X, Xi), z0, z1, 1, C.steelD);
    face(b, [X, bot, z0], [Xi, bot, z0], [Xi, top, z0], [X, top, z0], [0, 0, 1], C.rubber); face(b, [X, bot, z1], [Xi, bot, z1], [Xi, top, z1], [X, top, z1], [0, 0, -1], C.rubber);
    // 黑色橡膠窗框
    const fx = X + s * 0.012, e = 0.035;
    pb(b, 'rub'); rX(b, fx, z0, z1, top - e, top, s, C.rubber); if (k !== 'D' && k !== 'K') rX(b, fx, z0, z1, bot, bot + e, s, C.rubber); rX(b, fx, z0, z0 + e, bot, top, s, C.rubber); rX(b, fx, z1 - e, z1, bot, top, s, C.rubber);
    if (k === 'D' || k === 'K') { pb(b, 'chrome'); rY(b, FL + 0.005, Math.min(X, Xi), Math.max(X, Xi) + (s > 0 ? 0.03 : -0.03) * 0, z0, z1, 1, 0xb9bdc0); } // 門檻
    if (glass && (k === 'W' || k === 'V')) glass.push([k, z0, z1]);
  }
}
/* 輪廓：車頂 */
const ROOF = [[XO, YT], [1.455, 3.47], [1.41, 3.58], [1.32, 3.68], [1.15, 3.77], [0.85, 3.85], [0.45, 3.9], [0, 3.92]];
const roofHW = y => { if (y <= YT) return XO; for (let i = 1; i < ROOF.length; i++) if (y <= ROOF[i][1]) { const a = ROOF[i - 1], c = ROOF[i], t = (y - a[1]) / (c[1] - a[1]); return a[0] + (c[0] - a[0]) * t; } return 0; };
function roofShell(b, z0, z1) {
  const prof = []; for (let i = ROOF.length - 1; i >= 0; i--) prof.push([-ROOF[i][0], ROOF[i][1]]); for (let i = 1; i < ROOF.length; i++) prof.push(ROOF[i]);
  const rows = [z0, z1].map(z => prof.map(p => [p[0], p[1], z]));
  const nP = prof.length; pb(b, 'matte');
  b.surf(rows, { color: (i, j) => { const k = Math.min(j, nP - 2 - j); return k <= 0 ? C.steel : C.roof; }, pbrFn: (i, j) => { const k = Math.min(j, nP - 2 - j); return k <= 0 ? PB.steel : PB.matte; } });
  pb(b, 'rub'); for (const s of [-1, 1]) b.box(s * 1.462, 3.47, (z0 + z1) / 2, 0.03, 0.035, z1 - z0, { color: C.rubber }); // 雨水槽
}
function skirt(b, z0, z1) {
  pb(b, 'steel');
  for (const s of [-1, 1]) face(b, [s * 1.4, YB, z0], [s * 1.4, YB, z1], [s * XO, YS, z1], [s * XO, YS, z0], [s * 0.9, -0.43, 0], C.steelD);
  pb(b, 'matte'); rY(b, YB, -1.4, 1.4, z0, z1, -1, C.under);
}
/* 車端牆（貫通道那一側）：外面、裡面、通道門 */
function endWall(b, z, s, full, glass) {
  const zo = z, zi = z - s * 0.05;
  pb(b, 'steel'); rZ(b, zo, -XO, -0.55, YB, YT, s, C.steelD); rZ(b, zo, 0.55, XO, YB, YT, s, C.steelD); rZ(b, zo, -0.55, 0.55, 3.0, YT, s, C.steelD);
  // 車頂端面
  const cap = []; for (let i = 0; i < ROOF.length; i++) cap.push(ROOF[i]);
  for (let i = 0; i + 1 < cap.length; i++) for (const m of [-1, 1]) { const a = cap[i], c = cap[i + 1]; face(b, [m * a[0], a[1], zo], [m * c[0], c[1], zo], [0, c[1], zo], [0, a[1], zo], [0, 0, s], C.steelD); }
  pb(b, 'rub'); rZ(b, zo + s * 0.01, -0.62, 0.62, 2.98, 3.06, s, C.rubber);
  if (!full) { rZ(b, zo, -0.55, 0.55, YB, 3.0, s, C.rubber); return; }
  pb(b, 'lam'); rZ(b, zi, -XI, -0.55, FL, 3.3, -s, C.inWall); rZ(b, zi, 0.55, XI, FL, 3.3, -s, C.inWall); rZ(b, zi, -0.55, 0.55, 3.0, 3.3, -s, C.inWall);
  // 通道門（不鏽鋼、上半部大玻璃）
  const zd = zi - s * 0.02; pb(b, 'steel');
  rZ(b, zd, -0.5, 0.5, FL, 1.72, -s, 0xb7bcc0); rZ(b, zd, -0.5, -0.34, 1.72, 2.82, -s, 0xb7bcc0); rZ(b, zd, 0.34, 0.5, 1.72, 2.82, -s, 0xb7bcc0); rZ(b, zd, -0.5, 0.5, 2.82, 2.98, -s, 0xb7bcc0);
  rZ(b, zd + s * 0.04, -0.5, 0.5, FL, 1.72, s, 0xb7bcc0);
  pb(b, 'chrome'); b.box(0.36, 1.85, zd - s * 0.03, 0.03, 0.3, 0.04, { color: C.pole });
  pb(b, 'steel'); rZ(b, zd + s * 0.04, -0.5, -0.34, 1.72, 2.98, s, 0xb7bcc0); rZ(b, zd + s * 0.04, 0.34, 0.5, 1.72, 2.98, s, 0xb7bcc0); rZ(b, zd + s * 0.04, -0.34, 0.34, 2.82, 2.98, s, 0xb7bcc0);
  if (glass) glass.push(['E', zd, s]);
}
/* ---------- 駕駛室車頭（流線形前罩、大片擋風玻璃、頭燈尾燈、排障器、自動連結器） ---------- */
const hwF = y => y < YS ? 1.40 + (y - YB) / (YS - YB) * 0.07 : roofHW(y);
const zfF = y => y <= 1.95 ? 9.98 + 0.03 * Math.sin(Math.PI * U.clamp((y - YB) / 1.0, 0, 1)) : y <= 3.2 ? 9.98 - (y - 1.95) / 1.25 * 0.24 : 9.74 - Math.pow((y - 3.2) / 0.72, 1.5) * 0.3;
const shF = a => a <= 0.62 ? 1 : Math.sqrt(Math.max(0, 1 - ((a - 0.62) / 0.38) ** 2));
const ZS = 9.4; // 側牆到這裡為止，前面是車頭
const zAt = (x, y) => ZS + (zfF(y) - ZS) * shF(Math.min(1, Math.abs(x) / hwF(y)));
const FY = [YB, 1.0, 1.1, 1.3, 1.5, 1.7, 1.9, 1.95, 1.98, 2.3, 2.7, 3.05, 3.18, 3.2, 3.35, 3.5, 3.62, 3.72, 3.8, 3.87, 3.92];
const FU = [-1, -0.97, -0.92, -0.86, -0.8, -0.72, -0.62, -0.45, -0.22, 0, 0.22, 0.45, 0.62, 0.72, 0.8, 0.86, 0.92, 0.97, 1];
const isWS = (y0, y1, u0, u1) => y0 >= 1.98 - 1e-6 && y1 <= 3.18 + 1e-6 && Math.max(Math.abs(u0), Math.abs(u1)) <= 0.8 + 1e-6;
function cabFront(b, full, glass) {
  const rows = FY.map(y => FU.map(u => { const hw = hwF(y); return [u * hw, y, ZS + (zfF(y) - ZS) * shF(Math.abs(u))]; }));
  const colOf = (i, j) => {
    const y0 = FY[i], y1 = FY[i + 1], u0 = FU[j], u1 = FU[j + 1], au = Math.max(Math.abs(u0), Math.abs(u1));
    if (isWS(y0, y1, u0, u1)) return full ? null : C.black;
    if (y1 <= 1.0 + 1e-6) return C.under;
    if (y0 >= 1.9 - 1e-6 && y1 <= 1.95 + 1e-6) return C.orange;
    if (y0 >= 1.95 - 1e-6 && y1 <= 3.2 + 1e-6) return C.black;
    if (y1 <= 1.9 + 1e-6) return au > 0.86 && y0 < 1.6 ? C.steel : C.teal;
    if (y1 <= 3.5 + 1e-6) return C.teal;
    return au > 0.8 ? C.steel : C.roof;
  };
  b.surf(rows, { flip: true, color: colOf, pbrFn: (i, j) => { const c = colOf(i, j); return c === C.black ? PB.gloss : c === C.steel ? PB.steel : c === C.roof || c === C.under ? PB.matte : PB.paint; } });
  if (glass) glass.push(['F']);
  // 頭燈、尾燈的黑色燈箱
  pb(b, 'gloss');
  for (const s of [-1, 1]) {
    const z = zAt(s * 0.95, 1.55) + 0.012; b.box(s * 0.95, 1.55, z, 0.64, 0.3, 0.05, { color: 0x0d0f11 });
    pb(b, 'chrome'); for (const lx of [0.77, 0.97]) { b.setM(Batch.M(s * lx, 1.56, z + 0.03, Math.PI / 2, 0, 0)); b.cyl(0, 0, 0, 0.088, 0.088, 0.03, 14, { color: 0xd9dcdf }); b.setM(null); }
    pb(b, 'led'); for (const lx of [0.77, 0.97]) b.disc(s * lx, 1.56, z + 0.047, 0.07, 14, { axis: 'z', color: 0xe9ecf0 });
    b.box(s * 1.17, 1.56, zAt(s * 1.17, 1.56) + 0.03, 0.16, 0.11, 0.03, { color: 0x6a1212 });
    pb(b, 'gloss');
  }
  // 雨刷、車號牌、扶手
  pb(b, 'rub'); for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.42, 2.06, zfF(2.06) + 0.03, 0, 0, s * 0.18)); b.box(0, 0, 0, 0.62, 0.025, 0.02, { color: 0x101010 }); b.setM(null); }
  pb(b, 'gloss'); b.box(0, 1.25, zfF(1.25) + 0.02, 0.42, 0.12, 0.02, { color: 0x0d0f11 }); pb(b, 'led'); b.box(0, 1.25, zfF(1.25) + 0.032, 0.36, 0.07, 0.005, { color: 0xd8d8d0 });
  pb(b, 'chrome'); for (const s of [-1, 1]) b.tube([s * 1.36, 1.35, zAt(s * 1.36, 1.35) + 0.06], [s * 1.36, 2.55, zAt(s * 1.36, 2.55) + 0.06], 0.018, 0.018, 6, { color: C.pole });
  // 排障器（V 形擋板）、自動連結器、喇叭
  pb(b, 'matte');
  for (const s of [-1, 1]) { const a = [s * 1.25, 0, 9.82], c = [0, 0, 10.16], L = hyp(c[0] - a[0], c[2] - a[2]); b.box((a[0] + c[0]) / 2, 0.55, (a[2] + c[2]) / 2, L, 0.72, 0.05, { color: 0x2e3135, ry: Math.atan2(c[2] - a[2], c[0] - a[0]) * -1 }); }
  for (let k = 0; k < 4; k++) b.box(0, 0.32 + k * 0.15, 10.18, 0.5, 0.03, 0.02, { color: 0x1c1e21 });
  b.box(0, 0.85, 10.05, 0.26, 0.24, 0.5, { color: 0x3b3e42 }); b.box(0, 0.85, 10.36, 0.36, 0.3, 0.14, { color: 0x4a4e53 }); b.box(0.08, 0.85, 10.45, 0.12, 0.18, 0.06, { color: 0x2a2c2f });
  pb(b, 'chrome'); for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.55, 0.88, 9.98, Math.PI / 2, 0, 0)); b.cyl(0, 0, 0, 0.05, 0.11, 0.22, 10, { color: 0xb9bdc0 }); b.setM(null); }
  if (!full) return;
  // 駕駛室裡面：操作台、儀表、駕駛座、後隔牆
  pb(b, 'matte'); rY(b, FL, -XI, XI, 7.55, 9.6, 1, 0x3c4045); rY(b, 3.3, -XI, XI, 7.55, 9.6, -1, 0x55595e);
  b.box(0, 1.6, 9.45, 2.6, 0.9, 0.42, { color: 0x2c3034 }); b.setM(Batch.M(0, 2.08, 9.38, -0.5, 0, 0)); b.box(0, 0, 0, 2.5, 0.05, 0.5, { color: 0x24272b }); b.setM(null);
  pb(b, 'led'); for (let k = 0; k < 6; k++) b.box(-0.6 + k * 0.24, 2.12, 9.36, 0.16, 0.012, 0.1, { color: [0x3fd27a, 0xf2a33a, 0x3aa0f2, 0xe23b3b, 0x3fd27a, 0xf2f2f2][k] });
  pb(b, 'matte'); b.box(0, 1.45, 8.75, 0.55, 0.12, 0.55, { color: 0x2b2f33 }); b.box(0, 1.85, 8.48, 0.55, 0.75, 0.1, { color: 0x2b2f33 }); b.box(0, 1.2, 8.75, 0.1, 0.4, 0.1, { color: 0x1c1e21 });
  pb(b, 'lam'); rZ(b, 7.55, -XI, -0.35, FL, 3.3, -1, C.inWall); rZ(b, 7.55, 0.45, XI, FL, 3.3, -1, C.inWall); rZ(b, 7.55, -0.35, 0.45, FL, 1.75, -1, C.inWall); rZ(b, 7.55, -0.35, 0.45, 2.75, 3.3, -1, C.inWall);
  pb(b, 'matte'); rZ(b, 7.57, -XI, XI, FL, 3.3, 1, 0x5a5f64);
  if (glass) glass.push(['B']);
}
/* ---------- 車廂裡面：地板、長條椅、扶手桿、吊環、天花板燈條、廣告框、到站顯示器、乘客 ---------- */
const SHIRT = [0xf2f2f0, 0x2b2f38, 0x3d5a80, 0x8b1e1e, 0x6b8f71, 0xd9a441, 0x2a2a2a, 0xe8b4b8, 0x4a6fa5, 0x7a6a58, 0xc9c9c9, 0x1f4e5f];
const PANTS = [0x2b3a55, 0x1c1c1e, 0x4a4a4a, 0xc2b28f, 0x3b4b6b, 0x24324a], SKINS = [0xe0ac69, 0xd9a066, 0xf1c27d, 0xc68642, 0xe8b88a], HAIRS = [0x141414, 0x2a1d14, 0x3b2a1e, 0x141414, 0x5a4636];
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function person(b, x, z, s, seated, R) {
  const shirt = SHIRT[Math.floor(R() * SHIRT.length)], pants = PANTS[Math.floor(R() * PANTS.length)], skin = SKINS[Math.floor(R() * SKINS.length)], hair = HAIRS[Math.floor(R() * HAIRS.length)];
  const f = -s, lean = (R() - 0.5) * 0.06, phone = R() < 0.45; pb(b, 'matte');
  if (seated) {
    const hy = FL + 0.47, hx = x, sx = x + s * 0.06 + lean, sy = FL + 1.02;
    for (const dz of [-0.1, 0.1]) {
      const K = [hx + f * 0.42, hy + 0.04, z + dz * 1.05], Fo = [hx + f * 0.48, FL + 0.08, z + dz * 1.15];
      b.tube([hx, hy, z + dz], K, 0.078, 0.07, 6, { color: pants }); b.tube(K, Fo, 0.06, 0.05, 6, { color: pants });
      b.box(Fo[0] + f * 0.06, FL + 0.04, Fo[2], 0.22, 0.08, 0.1, { color: 0x222222, ry: 0 });
    }
    b.ell(hx, hy + 0.02, z, 0.16, 0.1, 0.19, { color: pants, w: 8, h: 4 });
    b.tube([hx + lean * 0.3, hy + 0.05, z], [sx, sy, z], 0.15, 0.17, 8, { color: shirt });
    b.ell(sx, sy + 0.02, z, 0.13, 0.08, 0.21, { color: shirt, w: 8, h: 4 });
    for (const dz of [-0.2, 0.2]) { const El = [sx + f * 0.12, sy - 0.32, z + dz * 1.05], Hd = [hx + f * (phone ? 0.36 : 0.3), hy + (phone ? 0.3 : 0.12), z + dz * (phone ? 0.25 : 0.6)]; b.tube([sx, sy - 0.03, z + dz], El, 0.055, 0.05, 6, { color: shirt }); b.tube(El, Hd, 0.045, 0.04, 6, { color: skin }); }
    if (phone) b.box(hx + f * 0.38, hy + 0.35, z, 0.02, 0.14, 0.08, { color: 0x111318 });
    const hdx = sx + f * (phone ? 0.08 : 0.02), hdy = sy + 0.24 - (phone ? 0.04 : 0);
    b.tube([sx, sy, z], [hdx, hdy - 0.08, z], 0.045, 0.045, 6, { color: skin });
    b.ell(hdx, hdy, z, 0.09, 0.115, 0.1, { color: skin, w: 9, h: 6 }); b.ell(hdx - f * 0.012, hdy + 0.035, z, 0.098, 0.1, 0.106, { color: hair, w: 9, h: 4, t1: 1.7 });
  } else {
    const yaw = R() * TAU, fx = Math.cos(yaw), fz = Math.sin(yaw), hy = FL + 0.92, sy = FL + 1.42;
    for (const d of [-0.1, 0.1]) { const px = x - fz * d, pz = z + fx * d; b.tube([px, hy, pz], [px, FL + 0.48, pz], 0.08, 0.07, 6, { color: pants }); b.tube([px, FL + 0.48, pz], [px, FL + 0.07, pz], 0.065, 0.055, 6, { color: pants }); b.box(px + fx * 0.04, FL + 0.04, pz + fz * 0.04, 0.12, 0.08, 0.12, { color: 0x222222 }); }
    b.tube([x, hy - 0.02, z], [x, sy, z], 0.15, 0.17, 8, { color: shirt }); b.ell(x, sy + 0.02, z, 0.2, 0.08, 0.14, { color: shirt, w: 8, h: 4 });
    const up = R() < 0.6; // 一手拉吊環
    for (const d of [-0.2, 0.2]) { const px = x - fz * d, pz = z + fx * d, hand = up && d > 0 ? [px, FL + 1.95, pz] : [px + fx * 0.08, FL + 0.78, pz + fz * 0.08]; const el = up && d > 0 ? [px, FL + 1.68, pz] : [px + fx * 0.04, FL + 1.1, pz + fz * 0.04]; b.tube([px, sy - 0.04, pz], el, 0.055, 0.05, 6, { color: shirt }); b.tube(el, hand, 0.045, 0.04, 6, { color: skin }); }
    b.tube([x, sy, z], [x, sy + 0.14, z], 0.045, 0.045, 6, { color: skin });
    b.ell(x, sy + 0.26, z, 0.09, 0.115, 0.1, { color: skin, w: 9, h: 6 }); b.ell(x - fx * 0.012, sy + 0.295, z - fz * 0.012, 0.098, 0.1, 0.106, { color: hair, w: 9, h: 4, t1: 1.7 });
  }
}
function bench(b, s, z0, z1, prio) {
  const X = s * XI, xc = s * 1.18, seat = prio ? C.seatP : C.seat;
  pb(b, 'steel'); b.box(s * 1.22, FL + 0.18, (z0 + z1) / 2, 0.36, 0.34, z1 - z0 - 0.04, { color: 0xaeb3b7 });
  pb(b, 'lam'); b.box(xc, FL + 0.41, (z0 + z1) / 2, 0.5, 0.1, z1 - z0 - 0.06, { color: seat });
  b.tube([s * 0.94, FL + 0.41, z0 + 0.04], [s * 0.94, FL + 0.41, z1 - 0.04], 0.05, 0.05, 6, { color: seat, round: false });
  b.setM(Batch.M(X - s * 0.07, FL + 0.74, (z0 + z1) / 2, 0, 0, s * 0.12)); b.box(0, 0, 0, 0.09, 0.52, z1 - z0 - 0.08, { color: seat }); b.setM(null);
  for (let z = z0 + 0.46; z < z1 - 0.2; z += 0.46) b.box(s * 1.2, FL + 0.465, z, 0.44, 0.012, 0.012, { color: 0x24486e }); // 座位分隔線
  pb(b, 'steel'); for (const z of [z0, z1]) { b.box(s * 1.2, FL + 0.55, z, 0.46, 1.05, 0.04, { color: 0xb9bec2 }); b.tube([s * 0.96, FL, z], [s * 0.96, 3.3, z], 0.02, 0.02, 8, { color: C.pole, round: false }); }
}
function interior(b, cab, R) {
  const zA = -9.7, zB = cab ? 7.55 : 9.7;
  pb(b, 'matte'); rY(b, FL, -XI, XI, zA, zB, 1, C.floor);
  for (const dc of DOORS) { b.box(0, FL + 0.004, dc, 2.8, 0.006, 1.2, { color: 0x8b8f95 }); for (const s of [-1, 1]) b.box(s * 1.25, FL + 0.008, dc, 0.3, 0.006, 1.3, { color: C.yellow }); }
  pb(b, 'lam'); rY(b, 3.3, -XI, XI, zA, zB, -1, C.inCeil);
  pb(b, 'light'); for (const s of [-1, 1]) b.box(s * 0.62, 3.285, (zA + zB) / 2, 0.16, 0.03, zB - zA - 0.4, { color: C.lamp });
  pb(b, 'lam'); b.box(0, 3.28, (zA + zB) / 2, 0.5, 0.035, zB - zA - 0.4, { color: 0xd6d8d6 }); for (let z = zA + 0.6; z < zB - 0.4; z += 0.5) b.box(0, 3.26, z, 0.44, 0.01, 0.05, { color: 0x9fa4a8 });
  const benches = [[-5.6, -1.45], [1.45, 5.6], [-9.62, -7.2]]; if (!cab) benches.push([7.2, 9.62]);
  for (const [z0, z1] of benches) for (const s of [-1, 1]) bench(b, s, z0, z1, Math.abs(z0) > 7);
  // 扶手桿、吊環
  pb(b, 'steel'); for (const s of [-1, 1]) { b.tube([s * 0.78, 2.98, zA + 0.2], [s * 0.78, 2.98, zB - 0.2], 0.018, 0.018, 6, { color: C.pole, round: false });
    for (let z = zA + 0.5; z < zB - 0.4; z += 0.42) { if (DOORS.some(d => Math.abs(z - d) < 0.7)) continue; b.box(s * 0.78, 2.84, z, 0.025, 0.26, 0.04, { color: 0xf0f0ee }); b.box(s * 0.78, 2.68, z, 0.025, 0.09, 0.14, { color: 0xf0f0ee }); } }
  for (const dc of DOORS) for (const s of [-1, 1]) for (const dz of [-0.78, 0.78]) b.tube([s * 1.25, FL, dc + dz], [s * 1.25, 3.3, dc + dz], 0.02, 0.02, 8, { color: C.pole, round: false });
  for (const dc of [-3.2, 3.2]) b.tube([0, FL, dc], [0, 3.3, dc], 0.022, 0.022, 8, { color: C.pole, round: false });
  // 窗上的廣告框、門上的到站顯示器
  for (const s of [-1, 1]) for (const [z0, z1] of [[-4.95, -3.3], [-3.0, -1.35], [1.35, 3.0], [3.3, 4.95]]) { pb(b, 'led'); b.box(s * (XI - 0.012), 3.15, (z0 + z1) / 2, 0.012, 0.22, z1 - z0 - 0.2, { color: [0xf4d35e, 0x9ad1d4, 0xf28f3b, 0xc8e6a0, 0xe7a3c4][Math.floor(R() * 5)] }); }
  for (const dc of DOORS) for (const s of [-1, 1]) { pb(b, 'matte'); b.box(s * (XI - 0.03), 3.15, dc, 0.06, 0.2, 0.62, { color: 0x15171a }); pb(b, 'led'); b.box(s * (XI - 0.065), 3.15, dc, 0.005, 0.15, 0.56, { color: R() < 0.5 ? 0x2f86d6 : 0xe08a2a }); }
  // 乘客：坐著的（看手機、打瞌睡）、站在門邊拉吊環的
  for (const [z0, z1] of benches) for (const s of [-1, 1]) for (let z = z0 + 0.3; z < z1 - 0.2; z += 0.46) if (R() < 0.36) person(b, s * 1.17, z, s, true, R);
  for (const dc of DOORS) if (R() < 0.55) person(b, (R() - 0.5) * 1.2, dc + (R() - 0.5) * 2.2, 1, false, R);
}
/* ---------- 車底設備、車頂冷氣、集電弓 ---------- */
function underbody(b, motor) {
  pb(b, 'matte');
  const boxes = motor ? [[0, 2.3, 0.5, -4.9, -1.1, C.under], [0.15, 2.0, 0.42, 1.0, 4.6, C.under2], [-0.95, 0.5, 0.36, -0.6, 0.6, 0x2a2d31]] : [[0, 2.1, 0.46, -4.6, -1.4, C.under2], [0.3, 1.6, 0.4, 0.9, 3.4, C.under], [-0.8, 0.6, 0.32, 3.6, 4.9, 0x2a2d31]];
  for (const q of boxes) { b.box(q[0], YB - q[2] / 2, (q[3] + q[4]) / 2, q[1], q[2], q[4] - q[3], { color: q[5] }); for (let z = q[3] + 0.3; z < q[4] - 0.1; z += 0.35) b.box(q[0] + q[1] / 2 + 0.005, YB - q[2] / 2, z, 0.01, q[2] * 0.7, 0.04, { color: 0x1c1e21 }); }
  pb(b, 'steel'); for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.95, 0.68, 0, Math.PI / 2, 0, 0)); b.cyl(0, 0, 0, 0.19, 0.19, 1.9, 12, { color: 0x8d9398 }); b.setM(null); } // 風缸
  pb(b, 'matte'); for (const s of [-1, 1]) b.tube([s * 1.3, 0.9, -9.4], [s * 1.3, 0.9, 9.4], 0.03, 0.03, 5, { color: 0x1a1c1e, round: false }); // 配線管
  for (const z of [-9.55, 9.55]) b.box(0, 0.78, z, 2.6, 0.32, 0.25, { color: 0x2c2f33 }); // 端樑
}
function acUnit(b, z) {
  pb(b, 'paint'); b.box(0, 3.95, z, 2.3, 0.36, 2.1, { color: 0xb6bcc1 }); b.box(0, 4.15, z, 2.1, 0.06, 1.9, { color: 0xc4c9cd });
  pb(b, 'matte'); for (let k = -3; k <= 3; k++) for (const s of [-1, 1]) b.box(s * 1.155, 3.97, z + k * 0.26, 0.01, 0.18, 0.18, { color: 0x34383c });
  for (const dz of [-0.5, 0.5]) { b.disc(0.35, 4.185, z + dz, 0.33, 16, { color: 0x24272a }); b.disc(-0.35, 4.185, z + dz, 0.33, 16, { color: 0x24272a }); b.box(0.35, 4.19, z + dz, 0.6, 0.01, 0.04, { color: 0x6a6e72 }); b.box(-0.35, 4.19, z + dz, 0.6, 0.01, 0.04, { color: 0x6a6e72 }); }
}
const PZ = 7.1; // 集電弓的位置（靠車廂前端）
function pantograph(b, full) {
  pb(b, 'matte'); b.box(0, 3.93, PZ, 1.5, 0.05, 2.9, { color: 0x6d7378 }); // 車頂平台
  for (const sx of [-0.55, 0.55]) for (const sz of [PZ - 1.05, PZ + 1.05]) { pb(b, 'gloss'); for (let k = 0; k < 4; k++) b.cyl(sx, 3.99 + k * 0.05, sz, 0.075, 0.075, 0.03, 10, { color: 0x8c8f8a }); pb(b, 'matte'); b.cyl(sx, 4.05, sz, 0.035, 0.035, 0.2, 8, { color: 0x6a6d6a }); }
  pb(b, 'paint'); b.box(0, 4.18, PZ, 1.25, 0.07, 2.25, { color: 0x3a3e42 }); b.box(0, 4.26, PZ - 0.75, 0.5, 0.12, 0.25, { color: 0x2c3034 });
  const H = [0, 4.25, PZ - 0.75], K = [0, 4.98, PZ + 1.05], Hd = [0, 5.38, PZ - 0.05];
  pb(b, 'paint');
  for (const s of [-1, 1]) b.tube([s * 0.2, H[1], H[2]], [s * 0.05, K[1], K[2]], 0.038, 0.03, full ? 8 : 5, { color: 0x8c9298 });
  b.tube([-0.22, H[1], H[2]], [0.22, H[1], H[2]], 0.04, 0.04, 8, { color: 0x8c9298 });
  b.tube(K, Hd, 0.03, 0.025, full ? 8 : 5, { color: 0x8c9298 }); b.ell(K[0], K[1], K[2], 0.06, 0.06, 0.06, { color: 0x3a3e42, w: 8, h: 5 });
  if (full) { b.tube([0.12, 4.3, PZ - 0.55], [0.03, 5.0, PZ + 0.95], 0.012, 0.012, 5, { color: 0xc9ccd0 }); b.tube([0, 4.3, PZ - 0.9], [0, 4.42, PZ - 1.4], 0.04, 0.04, 6, { color: 0x6a6e72 }); }
  // 集電舟：兩根碳滑板、兩端彎下來的導角
  pb(b, 'matte'); b.box(0, Hd[1] - 0.05, Hd[2], 0.5, 0.05, 0.42, { color: 0x3a3e42 });
  for (const dz of [-0.16, 0.16]) { b.box(0, Hd[1] + 0.02, Hd[2] + dz, 1.45, 0.05, 0.07, { color: 0x1b1c1e }); for (const s of [-1, 1]) { b.tube([s * 0.72, Hd[1] + 0.02, Hd[2] + dz], [s * 0.9, Hd[1] - 0.06, Hd[2] + dz], 0.018, 0.018, 5, { color: 0x9aa0a5 }); b.tube([s * 0.9, Hd[1] - 0.06, Hd[2] + dz], [s * 0.98, Hd[1] - 0.2, Hd[2] + dz], 0.018, 0.016, 5, { color: 0x9aa0a5 }); } }
  // 車頂高壓線
  pb(b, 'gloss'); b.tube([0.55, 4.0, PZ - 1.4], [0.55, 4.0, -8.5], 0.03, 0.03, 5, { color: 0x2c2d2e, round: false });
}
/* ---------- 轉向架（側樑、軸箱、一系彈簧、空氣彈簧、牽引馬達、減震器）＝ 共用 InstancedMesh ---------- */
const WB = 1.05, WR = 0.43; // 軸距一半、車輪半徑
function bogieGeo() {
  const b = new Batch(); pb(b, 'matte'); const D = 0x2e3135, D2 = 0x3b3f44;
  for (const s of [-1, 1]) {
    const x = s * 0.98;
    b.box(x, 0.66, 0, 0.2, 0.26, 1.5, { color: D }); // 側樑中段
    for (const e of [-1, 1]) { b.setM(Batch.M(x, 0.6, e * 0.95, e * -0.32, 0, 0)); b.box(0, 0, 0, 0.18, 0.2, 0.55, { color: D }); b.setM(null); }
    for (const e of [-1, 1]) { // 軸箱＋一系彈簧
      const z = e * WB; b.box(x, WR, z, 0.26, 0.28, 0.36, { color: D2 }); b.setM(Batch.M(x + s * 0.13, WR, z, 0, 0, Math.PI / 2)); b.cyl(0, 0, 0, 0.1, 0.1, 0.04, 10, { color: 0x55595e }); b.setM(null);
      for (let k = 0; k < 5; k++) b.cyl(x, 0.6 + k * 0.045, z, 0.1, 0.1, 0.025, 10, { color: k % 2 ? 0x5a5e63 : 0x26292c, caps: false });
      b.cyl(x, 0.69, z, 0.06, 0.06, 0.2, 8, { color: 0x1c1e21 });
    }
    b.ell(x, 0.93, 0, 0.27, 0.12, 0.27, { color: 0x1d1e20, w: 14, h: 6 }); b.cyl(x, 1.03, 0, 0.26, 0.26, 0.04, 14, { color: 0x3a3d41 }); // 空氣彈簧
    b.tube([x + s * 0.14, 0.72, -0.6], [x + s * 0.14, 0.86, 0.55], 0.04, 0.04, 6, { color: 0x6e3a1e }); // 減震器
    b.box(x + s * 0.12, 0.42, 0, 0.06, 0.12, 0.5, { color: 0x24272a }); // 排障板
  }
  for (const dz of [-0.26, 0.26]) { b.setM(Batch.M(0, 0.66, dz, 0, 0, Math.PI / 2)); b.cyl(0, 0, 0, 0.09, 0.09, 1.9, 10, { color: D }); b.setM(null); } // 橫樑
  for (const e of [-1, 1]) { b.setM(Batch.M(-0.15, 0.48, e * 0.55, 0, 0, Math.PI / 2)); b.cyl(0, 0, 0, 0.22, 0.22, 0.55, 14, { color: 0x3f4348 }); b.setM(null); b.box(0.32, 0.43, e * 0.78, 0.22, 0.3, 0.3, { color: 0x34373b }); } // 牽引馬達、齒輪箱
  b.box(0, 0.86, 0, 0.5, 0.14, 0.5, { color: D2 });
  return b.geo();
}
function wheelsetGeo() {
  const b = new Batch();
  b.setM(Batch.M(0, WR, 0, 0, 0, -Math.PI / 2)); // 輪軸沿 x
  pb(b, 'steel'); b.cyl(0, 0, 0, 0.085, 0.085, 1.96, 10, { color: 0x6e7378 });
  for (const s of [-1, 1]) {
    const y = s * 0.6;
    pb(b, 'chrome'); b.cyl(0, y + s * 0.01, 0, WR, WR - 0.012, 0.12, 22, { color: 0xa8adb2, caps: false }); // 踏面
    pb(b, 'steel'); b.cyl(0, y - s * 0.07, 0, 0.462, 0.462, 0.025, 22, { color: 0x7b8085, caps: false }); // 輪緣
    pb(b, 'matte');
    b.disc(0, y + s * 0.07, 0, WR - 0.012, 22, { axis: 'y', sign: s, color: 0x3d4044 }); b.disc(0, y - s * 0.082, 0, 0.462, 22, { axis: 'y', sign: -s, color: 0x3d4044 });
    b.disc(0, y + s * 0.073, 0, 0.16, 12, { axis: 'y', sign: s, color: 0x55595e });
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; b.disc(Math.cos(a) * 0.27, y + s * 0.074, Math.sin(a) * 0.27, 0.04, 8, { axis: 'y', sign: s, color: 0x16181a }); }
    pb(b, 'paint'); b.disc(0.36, y + s * 0.075, 0, 0.025, 6, { axis: 'y', sign: s, color: 0xe8e8e2 }); // 白色記號（看得出輪子在轉）
  }
  b.setM(null);
  return b.geo();
}
/* 客室門（一片門扇，兩側都有橡膠條，上半部有窗）＝ InstancedMesh */
function doorGeo() {
  const b = new Batch(), hw = 0.325, t = 0.017;
  for (const q of BANDS) { pb(b, q[3]); rX(b, t, -hw, hw, q[0], q[1], 1, q[2]); }
  pb(b, 'steel'); rX(b, t, -hw, hw, FL + 0.01, YS, 1, C.steel); rX(b, t, -hw, -0.2, WIN0, 2.85, 1, C.steel); rX(b, t, 0.2, hw, WIN0, 2.85, 1, C.steel); rX(b, t, -hw, hw, 2.85, DR1 - 0.01, 1, C.steel);
  pb(b, 'gloss'); rX(b, t - 0.01, -0.2, 0.2, WIN0, 2.85, 1, 0x1b232a); pb(b, 'rub'); for (const z of [-0.2, 0.2]) b.box(t, 2.4, z, 0.01, 0.92, 0.025, { color: C.rubber }); b.box(t, WIN0, 0, 0.01, 0.025, 0.42, { color: C.rubber }); b.box(t, 2.85, 0, 0.01, 0.025, 0.42, { color: C.rubber });
  for (const z of [-hw, hw]) b.box(t * 0.5, (FL + DR1) / 2, z, 0.04, DR1 - FL - 0.02, 0.035, { color: C.rubber });
  pb(b, 'lam'); rX(b, -t, -hw, hw, FL + 0.01, WIN0, -1, 0xcfd3d6); rX(b, -t, -hw, hw, 2.85, DR1 - 0.01, -1, 0xcfd3d6); rX(b, -t, -hw, -0.2, WIN0, 2.85, -1, 0xcfd3d6); rX(b, -t, 0.2, hw, WIN0, 2.85, -1, 0xcfd3d6); pb(b, 'gloss'); rX(b, -t + 0.01, -0.2, 0.2, WIN0, 2.85, -1, 0x1b232a);
  return b.geo();
}
/* 車廂連接處：橡膠伸縮蓬、連結器、跨接電纜（長度 0.5 m，依實際間距縮放） */
function gangGeo() {
  const b = new Batch(); pb(b, 'rub'); const n = 6;
  for (let k = 0; k < n; k++) {
    const z0 = -0.27 + k * 0.54 / n, z1 = z0 + 0.54 / n, bulge = k % 2 ? 0.66 : 0.63, col = k % 2 ? 0x2a2c2f : 0x1a1b1d;
    rX(b, bulge, z0, z1, 1.0, 3.12, 1, col); rX(b, -bulge, z0, z1, 1.0, 3.12, -1, col); rY(b, 3.12 + (k % 2) * 0.02, -bulge, bulge, z0, z1, 1, col);
  }
  pb(b, 'matte'); b.box(0, 0.76, 0, 0.14, 0.16, 1.4, { color: 0x3b3e42 }); b.box(0, 0.76, 0, 0.3, 0.26, 0.24, { color: 0x4a4e53 });
  for (const s of [-1, 1]) { b.tube([s * 0.9, 1.0, -0.3], [s * 0.9, 0.82, 0], 0.03, 0.03, 5, { color: 0x151617 }); b.tube([s * 0.9, 0.82, 0], [s * 0.9, 1.0, 0.3], 0.03, 0.03, 5, { color: 0x151617 }); }
  return b.geo();
}
/* ---------- 一節車廂的車身（full：近看，含車內與乘客；否則是遠處的簡化版） ---------- */
function carGeo(kind, full, seed) {
  const b = new Batch(), cab = kind === 'cab', motor = kind === 'mot', glass = full ? [] : null, R = rnd(seed || 7);
  const zF = cab ? ZS : HALF;
  for (const s of [-1, 1]) sideWall(b, s, cab, full, glass);
  if (!full) for (const s of [-1, 1]) for (const dc of DOORS) { outerBands(b, s * (XO + 0.004), s, dc - 0.65, dc + 0.65, YS, DR1); pb(b, 'rub'); rX(b, s * (XO + 0.008), dc - 0.012, dc + 0.012, FL + 0.1, DR1, s, C.rubber); }
  skirt(b, -HALF, zF); roofShell(b, -HALF, zF);
  endWall(b, -HALF, -1, full, glass); if (cab) cabFront(b, full, glass); else endWall(b, HALF, 1, full, glass);
  if (full) interior(b, cab, R);
  underbody(b, motor || cab);
  for (const z of [-4.2, motor ? 3.6 : 4.2]) acUnit(b, z);
  if (motor) pantograph(b, full);
  if (cab) { pb(b, 'matte'); b.box(0.3, 4.0, 8.1, 0.06, 0.18, 0.4, { color: 0x2a2d31 }); b.box(-0.4, 3.97, 8.4, 0.3, 0.08, 0.3, { color: 0x3a3e42 }); } // 天線
  // 側面車號
  pb(b, 'gloss'); for (const s of [-1, 1]) { b.box(s * (XO + 0.006), 3.18, -8.6, 0.01, 0.12, 0.55, { color: 0x101214 }); pb(b, 'led'); b.box(s * (XO + 0.012), 3.18, -8.6, 0.005, 0.06, 0.45, { color: 0xd8d8d0 }); pb(b, 'gloss'); }
  // 門上方的車門指示燈
  pb(b, 'led'); for (const dc of DOORS) for (const s of [-1, 1]) b.box(s * (XO + 0.02), 3.12, dc + 0.75, 0.03, 0.06, 0.1, { color: 0xb0561c });
  if (!full) { // 遠處：轉向架、車輪畫成簡單的
    pb(b, 'matte'); for (const bz of [-BOG, BOG]) { b.box(0, 0.62, bz, 2.1, 0.4, 2.9, { color: 0x2c2f33 }); for (const e of [-1, 1]) for (const s of [-1, 1]) { b.setM(Batch.M(s * 0.6, WR, bz + e * WB, 0, 0, Math.PI / 2)); b.cyl(0, 0, 0, WR, WR, 0.12, 10, { color: 0x45484c }); b.setM(null); } }
  }
  return { geo: b.geo(), glass };
}
/* 玻璃：側窗、駕駛室擋風玻璃、通道門窗 */
function glassGeo(list) {
  const b = new Batch(); const col = Batch.rgb(0xffffff);
  const q = (pts, n) => face(b, pts[0], pts[1], pts[2], pts[3], n, 0xffffff);
  for (const g of list) {
    if (g[0] === 'W' || g[0] === 'V') { const top = g[0] === 'W' ? WIN1 : 2.92, bot = g[0] === 'W' ? WIN0 : 2.05; for (const s of [-1, 1]) q([[s * (XO - 0.012), bot, g[1]], [s * (XO - 0.012), bot, g[2]], [s * (XO - 0.012), top, g[2]], [s * (XO - 0.012), top, g[1]]], [s, 0, 0]); }
    else if (g[0] === 'E') { const z = g[1]; q([[-0.34, 1.72, z], [0.34, 1.72, z], [0.34, 2.82, z], [-0.34, 2.82, z]], [0, 0, g[2]]); }
    else if (g[0] === 'B') q([[-0.35, 1.75, 7.56], [0.45, 1.75, 7.56], [0.45, 2.75, 7.56], [-0.35, 2.75, 7.56]], [0, 0, 1]);
    else if (g[0] === 'F') {
      const rows = []; for (let i = 0; i < FY.length; i++) { if (FY[i] < 1.98 - 1e-6 || FY[i] > 3.18 + 1e-6) continue; rows.push(FU.filter(u => Math.abs(u) <= 0.8 + 1e-6).map(u => [u * hwF(FY[i]), FY[i], ZS + (zfF(FY[i]) - ZS) * shF(Math.abs(u)) + 0.004])); }
      b.surf(rows, { flip: true, color: 0xffffff });
    }
  }
  return b.geo();
}
/* LED 行先顯示器（橘色點陣字） */
function ledMat(text) {
  const t = G.texLib.canvasTex(512, 96, (x, w, h) => {
    x.fillStyle = '#050505'; x.fillRect(0, 0, w, h); x.fillStyle = '#ff9a1f'; G.texLib.fitText(x, text, w / 2, h / 2, w - 30, 72);
    x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.beginPath(); for (let yy = 0; yy < h; yy += 4) for (let xx = 0; xx < w; xx += 4) x.rect(xx, yy, 3, 3); x.fill();
    x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#060606'; x.fillRect(0, 0, w, h);
  });
  return new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xffffff });
}
function ledGeo(cab) {
  const b = new Batch(), uv = [0, 0, 1, 1];
  const quad = (pts, n) => { const c = Batch.rgb(0xffffff); b.quadUV(pts[0], pts[1], pts[2], pts[3], n, n, n, n, c, [0, 0], [1, 0], [1, 1], [0, 1]); };
  for (const s of [-1, 1]) { const x = s * (XO + 0.008), z0 = 2.18 - s * 0.48, z1 = 2.18 + s * 0.48; quad([[x, 3.09, z0], [x, 3.09, z1], [x, 3.27, z1], [x, 3.27, z0]], [s, 0, 0]); }
  if (cab) { const z = zfF(3.05) - 0.05; quad([[-0.5, 2.96, z], [0.5, 2.96, z], [0.5, 3.13, z], [-0.5, 3.13, z]], [0, 0, 1]); }
  return b.geo();
}
/* 晚上車窗灑在地上的光 */
function poolMat() {
  const t = G.texLib.canvasTex(64, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); const g2 = x.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.15, 'rgba(0,0,0,0)'); g2.addColorStop(0.85, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = g2; x.fillRect(0, 0, w, h); });
  return new THREE.MeshBasicMaterial({ map: t, color: 0xfff1d6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}
function poolGeo() {
  const b = new Batch(); const c = Batch.rgb(0xffffff), y = 0.1 - RT;
  for (const s of [-1, 1]) { const x0 = s * 1.5, x1 = s * 5.5; b.quadUV([x0, y, -9.4], [x0, y, 9.4], [x1, y, 9.4], [x1, y, -9.4], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], c, [0, 0], [0, 1], [1, 1], [1, 0]); }
  return b.geo();
}
function glowTex() { return G.texLib.canvasTex(64, 64, (x, w, h) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,245,220,0.55)'); g.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }); }

const GF = TR.GF = {}; let scene = null;
TR.initGfx = function () {
  scene = G.scene; const t0 = performance.now();
  GF.glassMat = new THREE.MeshStandardMaterial({ color: 0xa9bec6, roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.26, depthWrite: false, envMapIntensity: 1.5, side: THREE.DoubleSide });
  GF.led = [ledMat('區間車　往內壢'), ledMat('區間車　往中壢')];
  GF.cab = carGeo('cab', true, 11); GF.mot = carGeo('mot', true, 23); GF.mot2 = carGeo('mot', true, 41);
  GF.cabL = carGeo('cab', false).geo; GF.motL = carGeo('mot', false).geo;
  GF.cabG = glassGeo(GF.cab.glass); GF.motG = glassGeo(GF.mot.glass);
  GF.ledCab = ledGeo(true); GF.ledMot = ledGeo(false);
  GF.pool = poolGeo(); GF.poolMat = poolMat();
  GF.headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); GF.tailMat = new THREE.MeshBasicMaterial({ color: 0xff2414, toneMapped: false });
  { const b = new Batch(); for (const s of [-1, 1]) for (const lx of [0.77, 0.97]) b.disc(s * lx, 1.56, zAt(s * 0.95, 1.55) + 0.064, 0.066, 14, { axis: 'z', color: 0xffffff }); GF.headGeo = b.geo(); }
  { const b = new Batch(); for (const s of [-1, 1]) b.box(s * 1.17, 1.56, zAt(s * 1.17, 1.56) + 0.047, 0.14, 0.09, 0.005, { color: 0xffffff }); GF.tailGeo = b.geo(); }
  GF.glow = new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff4dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
  const N = TR.trains.length, WC = new THREE.Color(1, 1, 1), mk = (geo, n) => { const m = new THREE.InstancedMesh(geo, G.mat.pbr, n); for (let i = 0; i < n; i++) m.setColorAt(i, WC); m.count = 0; m.frustumCulled = false; m.castShadow = false; scene.add(m); return m; };
  GF.bogie = mk(bogieGeo(), N * NCAR * 2); GF.wheel = mk(wheelsetGeo(), N * NCAR * 4); GF.door = mk(doorGeo(), N * NCAR * 6 * 2); GF.gang = mk(gangGeo(), N * (NCAR - 1));
  GF.redLit = new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false }); GF.redGlow = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff3018, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }); GF.arrowLit = new THREE.MeshBasicMaterial({ color: 0xffe8a0, toneMapped: false }); GF.signMat = signMat(); GF.boomGeo = new Map(); GF.postGate = postProto(true); GF.postFoot = postProto(false); GF.cat = catProto();
  { const WC2 = new THREE.Color(1, 1, 1), im = (geo, mat, n, sh) => { const m = new THREE.InstancedMesh(geo, mat, n); for (let i = 0; i < n; i++) m.setColorAt(i, WC2); m.count = 0; m.frustumCulled = false; m.castShadow = !!sh; scene.add(m); return m; };
    GF.catIM = { wire: im(GF.cat.wire, G.mat.pbr, 160), mess: im(GF.cat.mess, G.mat.pbr, 160), drop: im(GF.cat.drop, G.mat.pbr, 800) }; for (const k in GF.cat.mast) GF.catIM['m' + k] = im(GF.cat.mast[k], G.mat.pbr, 80, true);
    GF.xIM = { post: im(GF.postGate.post, G.mat.pbr, 96, true), foot: im(GF.postFoot.post, G.mat.pbr, 32, true), sign: im(GF.postGate.sign, GF.signMat, 128), lit0: im(GF.postGate.lit[0], GF.redLit, 128), lit1: im(GF.postGate.lit[1], GF.redLit, 128), glow0: im(GF.postGate.glow[0], GF.redGlow, 128), glow1: im(GF.postGate.glow[1], GF.redGlow, 128), arrP: im(GF.postGate.arr[0], GF.arrowLit, 128), arrN: im(GF.postGate.arr[1], GF.arrowLit, 128) }; }
  GF.ms = performance.now() - t0;
  for (const t of TR.trains) makeCars(t);
  buildStations();
  // 暖機：先建一次平交道設備和電車線（JIT、柵欄模型），再預先編譯所有材質，玩的時候第一次看到不會卡
  for (const X of TR.xings) if (X.gear && !X.foot) for (const ap of [0, 1]) { const L = X.w >= 8 ? X.w / 2 + 0.45 : X.w + 0.4; if (!GF.boomGeo.has(L.toFixed(1))) { const g = boomGeo(L); g.userData.shared = true; GF.boomGeo.set(L.toFixed(1), g); } }
  try { const X = TR.xings.find(q => q.gear && !q.foot); if (X) { X.built = buildXingGear(X); X.on = true; X.lamp = 0; X.dirs = 3; gearInstances(); } TR.cat = TR.cat || new Map(); TR.cat.set('warm', buildCatChunk(TR.paths[0], 3)); catRefresh(); G.renderer.compile(scene, G.camera); TR.cat.delete('warm'); catRefresh(); if (X) { dropXingGear(X); X.on = false; X.lamp = -1; X.dirs = 0; gearInstances(); } } catch (e) { console.warn(e); }
  GF.ms = performance.now() - t0;
};
function makeCars(t) {
  for (let k = 0; k < NCAR; k++) {
    const cab = k === 0 || k === NCAR - 1, rev = k === NCAR - 1 || k === 2;
    const fullG = cab ? GF.cab.geo : (k === 1 ? GF.mot.geo : GF.mot2.geo), lodG = cab ? GF.cabL : GF.motL;
    const body = new THREE.Mesh(fullG, G.mat.pbr); body.castShadow = true; body.receiveShadow = false; body.visible = false; body.matrixAutoUpdate = true;
    const glass = new THREE.Mesh(cab ? GF.cabG : GF.motG, GF.glassMat); glass.renderOrder = 3; body.add(glass);
    const led = new THREE.Mesh(cab ? GF.ledCab : GF.ledMot, GF.led[t.pid]); body.add(led);
    const pool = new THREE.Mesh(GF.pool, GF.poolMat); pool.renderOrder = 1; body.add(pool);
    const car = { k, cab, rev, body, glass, led, pool, fullG, lodG, lod: 0, x: 0, z: 0, yaw: 0, fx: 0, fz: 1 };
    if (cab) {
      const lamp = new THREE.Mesh(k === 0 ? GF.headGeo : GF.tailGeo, k === 0 ? GF.headMat : GF.tailMat); body.add(lamp); car.lamp = lamp;
      if (k === 0) { car.glows = [-1, 1].map(s => { const sp = new THREE.Sprite(GF.glow); sp.position.set(s * 0.87, 1.56, zAt(s * 0.95, 1.55) + 0.25); sp.scale.set(1.6, 1.6, 1); body.add(sp); return sp; }); }
    }
    scene.add(body); t.cars.push(car);
  }
  t.ledPid = t.pid;
}
/* 每格：依軌道位置擺好每節車廂、轉向架、車輪、車門、連接處 */
const Q = {}, Q2 = {}, MT = new THREE.Matrix4(), MR = new THREE.Matrix4(), MS2 = new THREE.Matrix4(), V3 = new THREE.Vector3(), QU = new THREE.Quaternion(), YAX = new THREE.Vector3(0, 1, 0), XAX = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
function setIM(im, i, x, y, z, yaw, rx, sz) {
  MT.makeRotationY(yaw); if (rx) { MR.makeTranslation(0, WR, 0); MT.multiply(MR); MR.makeRotationX(rx); MT.multiply(MR); MR.makeTranslation(0, -WR, 0); MT.multiply(MR); }
  if (sz) { MR.makeScale(1, 1, sz); MT.multiply(MR); }
  MT.setPosition(x, y, z); im.setMatrixAt(i, MT);
}
function poseTrains() {
  const cam = G.camera ? G.camera.position : G.player, night = 1 - (G.dayF === undefined ? 1 : G.dayF);
  let nb = 0, nw = 0, nd = 0, ng = 0;
  GF.poolMat.opacity = night > 0.45 ? (night - 0.45) * 0.9 : 0; GF.glow.opacity = night > 0.3 ? Math.min(1, (night - 0.3) * 2) : 0;
  for (const t of TR.trains) {
    const P = TR.paths[t.pid], off = t.mode === 'off';
    if (t.ledPid !== t.pid) { t.ledPid = t.pid; for (const c of t.cars) c.led.material = GF.led[t.pid]; }
    for (const c of t.cars) {
      if (off) { c.body.visible = false; continue; }
      const sc = t.s - PITCH / 2 - c.k * PITCH, A = at(P, sc + BOG, Q), ax = A.x, az = A.z, adx = A.dx, adz = A.dz, B = at(P, sc - BOG, Q2);
      let fx = ax - B.x, fz = az - B.z; const fl = hyp(fx, fz) || 1; fx /= fl; fz /= fl;
      c.x = (ax + B.x) / 2; c.z = (az + B.z) / 2; c.fx = fx; c.fz = fz; c.yaw = Math.atan2(fx, fz); c.sc = sc;
      const d = hyp(c.x - cam.x, c.z - cam.z), vis = d < 520;
      c.body.visible = vis; if (!vis) continue;
      const lod = (c.lod ? d > 150 : d > 168) ? 1 : 0; // 遠近切換留一點緩衝，不會在邊界閃來閃去
      if (lod !== c.lod) { c.lod = lod; c.body.geometry = lod ? c.lodG : c.fullG; c.glass.visible = c.led.visible = !lod; }
      c.body.castShadow = d < 130;
      c.body.position.set(c.x, RT, c.z); c.body.rotation.set(0, c.yaw + (c.rev ? Math.PI : 0), 0);
      c.pool.visible = GF.poolMat.opacity > 0.01;
      if (c.glows) for (const g of c.glows) g.visible = GF.glow.opacity > 0.01;
      if (lod) continue;
      // 轉向架、車輪
      for (const e of [1, -1]) {
        const sb = sc + e * BOG, q = at(P, sb, Q), yw = Math.atan2(q.dx, q.dz);
        setIM(GF.bogie, nb++, q.x, RT, q.z, yw);
        for (const w of [1, -1]) { const qw = at(P, sb + w * WB, Q2); setIM(GF.wheel, nw++, qw.x, RT, qw.z, Math.atan2(qw.dx, qw.dz), -(t.s / WR) % TAU); }
      }
      // 車門：月台那一側打開
      const ls = c.rev ? t.doorSide : -t.doorSide, yaw = c.yaw + (c.rev ? Math.PI : 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
      for (const dc of DOORS) for (const s of [-1, 1]) for (const e of [-1, 1]) {
        const op = s === ls ? t.door : 0, lz = dc + e * (0.325 + op * 0.63), lx = s * 1.45;
        setIM(GF.door, nd++, c.x + lx * cs + lz * sn, RT, c.z - lx * sn + lz * cs, yaw + (s < 0 ? Math.PI : 0));
      }
    }
    // 車廂之間的伸縮蓬
    for (let k = 0; k + 1 < t.cars.length; k++) {
      const a = t.cars[k], b = t.cars[k + 1]; if (off || !a.body.visible || a.lod || b.lod) continue;
      const ex = a.x - a.fx * HALF, ez = a.z - a.fz * HALF, gx = b.x + b.fx * HALF, gz = b.z + b.fz * HALF, gl = hyp(ex - gx, ez - gz);
      setIM(GF.gang, ng++, (ex + gx) / 2, RT, (ez + gz) / 2, Math.atan2(ex - gx, ez - gz), 0, Math.max(0.2, gl / 0.5));
    }
  }
  GF.bogie.count = nb; GF.wheel.count = nw; GF.door.count = nd; GF.gang.count = ng;
  for (const m of [GF.bogie, GF.wheel, GF.door, GF.gang]) m.instanceMatrix.needsUpdate = true;
}
TR.pose = poseTrains;

/* ================= 平交道設備：警報器（叉形標誌、兩顆紅燈、方向指示燈、警鈴）、遮斷機與柵欄、停看聽牌 ================= */
function signMat() {
  const t = G.texLib.canvasTex(256, 192, (x, w, h) => {
    x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, w, h); x.strokeStyle = '#c8161d'; x.lineWidth = 10; x.strokeRect(6, 6, w - 12, h - 12);
    x.fillStyle = '#c8161d'; G.texLib.fitText(x, '停 看 聽', w / 2, 70, w - 40, 76); x.fillStyle = '#111'; G.texLib.fitText(x, '平交道', w / 2, 146, w - 70, 50);
  });
  return new THREE.MeshLambertMaterial({ map: t });
}
const STRIPE = (k) => (k % 2 ? 0x141414 : 0xf2c12e);
function boomGeo(L) {
  const b = new Batch(), n = Math.max(2, Math.round(L / 0.45)), sl = L / n;
  pb(b, 'paint');
  for (let k = 0; k < n; k++) { const x0 = 0.15 + k * sl, x1 = x0 + sl, t0 = 0.075 - 0.03 * (k / n), t1 = 0.075 - 0.03 * ((k + 1) / n); b.box((x0 + x1) / 2, 0, 0, sl, (t0 + t1), (t0 + t1) * 0.8, { color: STRIPE(k) }); }
  pb(b, 'led'); for (let x = 1; x < L; x += 1.6) for (const s of [-1, 1]) b.box(0.15 + x, 0, s * 0.065, 0.12, 0.06, 0.01, { color: 0xd01a1a });
  pb(b, 'matte'); b.box(-0.35, 0, 0, 0.6, 0.12, 0.12, { color: 0x3a3c3f }); b.box(-0.62, 0, 0, 0.22, 0.32, 0.26, { color: 0x2a2c2e }); // 平衡錘
  b.setM(Batch.M(0, 0, 0, Math.PI / 2, 0, 0)); b.cyl(0, 0, 0, 0.09, 0.09, 0.34, 10, { color: 0x55595e }); b.setM(null);
  return b.geo();
}
/* 一支警報器柱子（站在 (x,z)，燈面朝向 (fx,fz)）；燈（亮）的位置記在 lit 裡 */
function signalPost(b, x, z, fx, fz, lit, arrows, signs, gate) {
  const rx = -fz, rz = fx, P = (lat, y, fwd) => [x + rx * lat + fx * fwd, y, z + rz * lat + fz * fwd], yaw = Math.atan2(fx, fz);
  pb(b, 'paint'); b.cyl(x, 0.08, z, 0.28, 0.32, 0.16, 10, { color: 0xa7a59f }); b.cyl(x, 1.75, z, 0.075, 0.075, 3.4, 10, { color: 0xe9e9e6 });
  for (let k = 0; k < 6; k++) b.cyl(x, 0.3 + k * 0.32, z, 0.078, 0.078, 0.16, 10, { color: 0x1a1a1a, caps: false }); // 柱子下半段黑黃相間
  // 叉形標誌（黃底黑邊）
  for (const a of [Math.PI / 4, -Math.PI / 4]) { b.setM(Batch.M(...P(0, 3.25, 0.09), 0, yaw, a)); b.box(0, 0, 0, 1.15, 0.2, 0.03, { color: 0x151515 }); b.box(0, 0, 0.016, 1.08, 0.13, 0.01, { color: 0xf2c12e }); b.setM(null); }
  // 紅燈：橫桿、黑色背板、遮光罩，前後兩面
  pb(b, 'matte'); b.setM(Batch.M(...P(0, 2.55, 0), 0, yaw, 0)); b.box(0, 0, 0, 1.25, 0.1, 0.1, { color: 0x2a2a2a }); b.setM(null);
  for (const side of [-1, 1]) for (const face of [1, -1]) {
    const c = P(side * 0.5, 2.55, face * 0.1); b.setM(Batch.M(c[0], c[1], c[2], 0, yaw + (face < 0 ? Math.PI : 0), 0));
    pb(b, 'gloss'); b.cyl(0, 0, 0.0, 0.3, 0.3, 0.02, 18, { color: 0x101010 }); b.setM(Batch.M(c[0], c[1], c[2], Math.PI / 2, yaw + (face < 0 ? Math.PI : 0), 0)); b.cyl(0, 0.02, 0, 0.3, 0.3, 0.03, 18, { color: 0x101010 }); b.cyl(0, 0.08, 0, 0.17, 0.17, 0.1, 14, { color: 0x1a1a1a, caps: false });
    pb(b, 'led'); b.disc(0, 0.04, 0, 0.14, 14, { axis: 'y', color: 0x5a0d0d }); b.setM(null);
    const lp = P(side * 0.5, 2.55, face * 0.1 + face * 0.045); lit[side < 0 ? 0 : 1].push([lp, yaw + (face < 0 ? Math.PI : 0)]);
    // 遮光罩（上半圈）
    pb(b, 'matte'); b.setM(Batch.M(c[0], c[1], c[2], Math.PI / 2, yaw + (face < 0 ? Math.PI : 0), 0)); b.cyl(0, 0.17, 0, 0.18, 0.2, 0.22, 12, { color: 0x111111, caps: false, a0: Math.PI, a1: TAU }); b.setM(null);
  }
  // 方向指示燈（黑盒子，亮箭頭指出火車往哪邊開）
  pb(b, 'gloss'); b.setM(Batch.M(...P(0, 2.12, 0), 0, yaw, 0)); b.box(0, 0, 0, 0.7, 0.24, 0.16, { color: 0x111111 }); b.setM(null);
  for (const face of [1, -1]) for (const dir of [-1, 1]) arrows.push([P(dir * 0.17 * face, 2.12, face * 0.085), yaw + (face < 0 ? Math.PI : 0), dir]);
  // 警鈴
  pb(b, 'matte'); b.ell(...P(0, 3.62, 0), 0.17, 0.12, 0.17, { color: 0x1c1c1c, w: 10, h: 5, t1: Math.PI / 2 }); b.cyl(...P(0, 3.54, 0), 0.17, 0.17, 0.06, 10, { color: 0x262626 });
  signs.push([P(0.0, 1.55, 0.09), yaw]);
  if (gate) { pb(b, 'paint'); const g = P(0, 0.55, -0.42); b.setM(Batch.M(g[0], g[1], g[2], 0, yaw, 0)); b.box(0, 0, 0, 0.5, 1.0, 0.38, { color: 0x6f7378 }); for (let k = 0; k < 4; k++) b.box(0, -0.35 + k * 0.22, 0.195, 0.5, 0.11, 0.01, { color: STRIPE(k) }); b.box(0, 0.52, 0, 0.56, 0.05, 0.44, { color: 0x55595e }); b.setM(null); }
}
/* 零件只做一次（在原點、面向 +z），之後每個平交道只是把零件複製到位置上合併成一個網格：不用重新算幾何，開車經過不會卡 */
function stamp(parts) {
  let nv = 0, ni = 0; for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index.count; } TR.prof.sv = (TR.prof.sv || 0) + nv;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), pbrA = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const [g, m] of parts) {
    const e = m.elements, A = g.attributes, Pp = A.position.array, Nn = A.normal.array, n = A.position.count;
    for (let i = 0; i < n; i++) {
      const x = Pp[3 * i], y = Pp[3 * i + 1], z = Pp[3 * i + 2], a = Nn[3 * i], b = Nn[3 * i + 1], c = Nn[3 * i + 2], o = (ov + i) * 3;
      pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = e[0] * a + e[4] * b + e[8] * c, ny = e[1] * a + e[5] * b + e[9] * c, nz = e[2] * a + e[6] * b + e[10] * c, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nor[o] = nx * l; nor[o + 1] = ny * l; nor[o + 2] = nz * l;
    }
    uv.set(A.uv.array, ov * 2); col.set(A.color.array, ov * 3); if (A.pbr) pbrA.set(A.pbr.array, ov * 3);
    const I = g.index.array; for (let k = 0; k < I.length; k++) idx[oi + k] = I[k] + ov;
    ov += n; oi += I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('pbr', new THREE.BufferAttribute(pbrA, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}
const M4 = (x, y, z, yaw, sx, sy, sz) => { const m = new THREE.Matrix4().makeRotationY(yaw || 0); if (sx !== undefined) m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz)); m.setPosition(x, y, z); return m; };
function postProto(gate) {
  const b = new Batch(), lit = [[], []], arrows = [], signs = []; signalPost(b, 0, 0, 0, 1, lit, arrows, signs, gate);
  const litG = lit.map(set => { const lb = new Batch(); for (const [p, yaw] of set) { lb.setM(Batch.M(p[0], p[1], p[2], 0, yaw, 0)); lb.disc(0, 0, 0, 0.13, 14, { axis: 'z', color: 0xffffff }); lb.setM(null); } return lb.geo(); });
  const glowG = lit.map(set => { const gb = new Batch(), c = Batch.rgb(0xffffff); for (const [p, yaw] of set) { gb.setM(Batch.M(p[0], p[1], p[2], 0, yaw, 0)); gb.quadUV([-0.6, -0.6, 0.03], [0.6, -0.6, 0.03], [0.6, 0.6, 0.03], [-0.6, 0.6, 0.03], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], c, [0, 0], [1, 0], [1, 1], [0, 1]); gb.setM(null); } return gb.geo(); }); // 紅燈的光暈
  const arrG = [1, -1].map(sgn => { const ab = new Batch(); for (const [p, yaw, s] of arrows) { if ((Math.cos(yaw) * s >= 0 ? 1 : -1) !== sgn) continue; ab.setM(Batch.M(p[0], p[1], p[2], 0, yaw, 0)); const c = Batch.rgb(0xffffff); ab.fan3([s * 0.1, 0, 0], [-s * 0.02, 0.07, 0], [-s * 0.02, -0.07, 0], [0, 0, 1], c); face(ab, [-s * 0.1, -0.025, 0], [-s * 0.02, -0.025, 0], [-s * 0.02, 0.025, 0], [-s * 0.1, 0.025, 0], [0, 0, 1], 0xffffff); ab.setM(null); } return ab.geo(); });
  const sb = new Batch(), c = Batch.rgb(0xffffff); for (const [p, yaw] of signs) { sb.setM(Batch.M(p[0], p[1], p[2], 0, yaw, 0)); sb.quadUV([-0.32, -0.24, 0], [0.32, -0.24, 0], [0.32, 0.24, 0], [-0.32, 0.24, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], c, [0, 0], [1, 0], [1, 1], [0, 1]); sb.quadUV([0.32, -0.24, -0.01], [-0.32, -0.24, -0.01], [-0.32, 0.24, -0.01], [0.32, 0.24, -0.01], [0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1], Batch.rgb(0x9a9a96), [0, 0], [0, 0], [0, 0], [0, 0]); sb.setM(null); }
  return { post: b.geo(), lit: litG, glow: glowG, arr: arrG, sign: sb.geo() };
}
/* 警報器柱子、燈、箭頭、停看聽牌：所有平交道共用 InstancedMesh（只記位置矩陣，建造不用算幾何、繪製次數也少）；柵欄會轉動，個別做 */
function buildXingGear(X) {
  const posts = [], booms = [], r = X.r, hw = X.w / 2;
  for (const ap of [0, 1]) { // 兩個方向的路口：0＝沿路往 +s 開過來，1＝往 -s
    const sg = ap ? X.gb : X.ga, dir = ap ? -1 : 1, q = roadPt(r, sg, 0), fx = q.dx * dir, fz = q.dz * dir;
    for (const side of X.foot ? [1] : X.w >= 8 ? [1, -1] : [1]) {
      const lat = side * (hw + 0.75), px = q.x + -fz * lat, pz = q.z + fx * lat, yaw = Math.atan2(-fx, -fz); // 右手邊（side=1），燈面朝向開過來的車
      posts.push({ m: M4(px, 0, pz, yaw), g: (Math.cos(yaw) * X.rdx - Math.sin(yaw) * X.rdz) >= 0 ? 1 : 0 }); // g：這支柱子的 +x 是不是火車的「正方向」
      if (X.foot) continue;
      const L = X.w >= 8 ? hw + 0.45 : X.w + 0.4; // 柵欄從遮斷機往路中間伸
      booms.push({ x: px + fx * 0.42, z: pz + fz * 0.42, y: 1.02, ax: fz * side, az: -fx * side, L, delay: side < 0 ? 1.2 : 0 });
    }
  }
  for (const o of booms) { let g = GF.boomGeo.get(o.L.toFixed(1)); if (!g) { g = boomGeo(o.L); g.userData.shared = true; GF.boomGeo.set(o.L.toFixed(1), g); } const m = new THREE.Mesh(g, G.mat.pbr); m.position.set(o.x, o.y, o.z); m.rotation.order = 'YZX'; m.rotation.y = Math.atan2(-o.az, o.ax); m.rotation.z = Math.PI / 2; m.castShadow = true; scene.add(m); o.m = m; }
  return { posts, booms };
}
function dropXingGear(X) { const g = X.built; if (!g) return; for (const o of g.booms) scene.remove(o.m); X.built = null; }
const HID = new THREE.Matrix4().makeScale(0, 0, 0);
function gearInstances() { // 每格把看得到的平交道設備填進共用的 InstancedMesh
  const I = GF.xIM; let np = 0, nf = 0, nl0 = 0, nl1 = 0, na0 = 0, na1 = 0, ns = 0;
  GF.redGlow.opacity = 0.3 + 0.6 * (1 - (G.dayF === undefined ? 1 : G.dayF)); // 晚上光暈比較明顯
  const bl = Math.floor(G.t / 0.5) % 2 === 0;
  for (const X of TR.xings) {
    const g = X.built; if (!g) continue;
    for (const q of g.posts) {
      if (X.foot) I.foot.setMatrixAt(nf++, q.m); else I.post.setMatrixAt(np++, q.m);
      I.sign.setMatrixAt(ns++, q.m);
      if (X.lamp === 0) { I.glow0.setMatrixAt(nl0, q.m); I.lit0.setMatrixAt(nl0++, q.m); } else if (X.lamp === 1) { I.glow1.setMatrixAt(nl1, q.m); I.lit1.setMatrixAt(nl1++, q.m); }
      if (X.on && bl) { // 方向箭頭：火車往哪個方向開，就亮哪個方向的箭頭
        if (X.dirs & (q.g ? 2 : 1)) I.arrP.setMatrixAt(na0++, q.m);
        if (X.dirs & (q.g ? 1 : 2)) I.arrN.setMatrixAt(na1++, q.m);
      }
    }
  }
  const fin = (m, n) => { m.count = n; m.instanceMatrix.needsUpdate = true; };
  fin(I.post, np); fin(I.foot, nf); fin(I.sign, ns); fin(I.lit0, nl0); fin(I.lit1, nl1); fin(I.glow0, nl0); fin(I.glow1, nl1); fin(I.arrP, na0); fin(I.arrN, na1);
}
/* 平交道狀態：火車接近 → 紅燈閃、響鈴，3 秒後柵欄放下；火車整列通過 → 柵欄升起 */
function updateXings(dt) {
  const cam = G.camera ? G.camera.position : G.player, p = G.player; let built = 0, bell = null, bd = 1e9;
  for (const X of TR.xings) {
    let want = false, dirs = 0;
    for (const h of X.hits) for (const t of TR.trains) {
      if (t.pid !== h.pi || t.mode === 'off') continue;
      const ahead = h.ps - t.s; // 平交道在車頭前方幾公尺
      if (ahead < -(TLEN + 6)) continue;
      const appr = Math.max(130, t.v * 27);
      if (ahead > appr) continue;
      if (t.mode === 'dwell' && t.t > 12 && ahead > 30) continue; // 停在車站裡、還要很久才開
      want = true;
      const q = at(TR.paths[t.pid], h.ps, Q); dirs |= (q.dx * X.rdx + q.dz * X.rdz) >= 0 ? 2 : 1;
    }
    const tw = X.twin; if (tw) want = want || tw.on; X.dirs = dirs;
    if (want) { if (!X.on) { X.on = true; X.onT = 0; } X.onT += dt; } else if (X.on) { X.on = false; X.onT = 0; }
    const target = X.on && X.onT > 3 ? 1 : 0;
    X.boom = U.clamp(X.boom + (target ? dt / 5 : -dt / 4), 0, 1);
    X.closed = X.on || X.boom > 0.05;
    X.lamp = X.on ? (Math.floor(G.t / 0.5) % 2) : -1;
    const d = hyp(X.x - cam.x, X.z - cam.z);
    if (X.gear && !X.built && d < 280 && built < 1 && GF.redLit) { const t0 = performance.now(); X.built = buildXingGear(X); built++; const dt0 = performance.now() - t0; TR.prof.gear = Math.max(TR.prof.gear, dt0); (TR.prof.gearL = TR.prof.gearL || []).push(dt0); if (TR.prof.gearL.length > 300) TR.prof.gearL.shift(); }
    else if (X.built && d > 380) dropXingGear(X);
    if (X.built) {
      const g = X.built;
      for (const o of g.booms) {
        const k = U.clamp(X.boom * 1.25 - o.delay / 5, 0, 1), e = k * k * (3 - 2 * k); o.m.rotation.z = (1 - e) * Math.PI / 2;
        if (X.boom < 0.02) o.broken = false; // 柵欄升起來（修好了）
        if (o.broken) { o.m.rotation.z = -0.42; continue; }
        // 玩家開車硬闖放下來的柵欄：柵欄被撞斷
        const v = p && p.veh; if (v && e > 0.7 && Math.abs(v.speed) > 2.5) { const ex = o.x + o.ax * o.L, ez = o.z + o.az * o.L, q = W.geo.near(v.x, v.z, o.x, o.z, ex, ez); if (q[3] < (v.spec.wid / 2 + 0.4) ** 2 && q[2] > 0.08) { o.broken = true; Sfx.crash(0.6); FX.part(q[0], 1, q[1], 'spark', 6, 3); E.damageVeh(v, 4, true); UI.sub('撞斷了平交道的柵欄！火車要來了，快離開！', 2.5); } }
      }
    }
    if (X.on && d < bd) { bd = d; bell = X; }
  }
  if (GF.xIM) gearInstances();
  // 警鈴：最近的一個響（噹、噹、噹）
  if (bell && bd < 170 && p) { TR.bellT = (TR.bellT || 0) - dt; if (TR.bellT <= 0) { TR.bellT = 0.42; TR.bellN = (TR.bellN || 0) + 1; const v = Sfx.vol(bell.x, bell.z) * 1.6; Sfx.tone(1180, 0.32, 0.11 * v, 'triangle'); Sfx.tone(790, 0.28, 0.07 * v, 'square'); } }
  // 路人：走到柵欄前停下來等
  TR.pedT = (TR.pedT || 0) - dt;
  if (TR.pedT <= 0) {
    TR.pedT = 0.2;
    for (const n of G.npcs) {
      if (n.state !== 'walk' || !n.pw || !n.pw.e.rx || n.hp <= 0) continue;
      const w = n.pw;
      for (const q of w.e.rx) { if (!q.xg.closed) continue; const dEntry = w.fwd ? q.a - w.s : w.s - q.b; if (dEntry > -0.4 && dEntry < 2.6) { n.pause = Math.max(n.pause || 0, 0.45); n.xWait = q.xg; } }
    }
  }
}
/* 車流掛鉤（entities.js laneDrive 呼叫）：前面的平交道關著就在柵欄前停下來 */
TR.laneStop = function (v, ai, rem, tgt) {
  if (!TR.ready) return tgt;
  const hl = v.spec.len / 2; let best = Infinity;
  if (ai.e.rx) for (const q of ai.e.rx) { if (!q.xg.closed) continue; const front = ai.s + (ai.fwd ? hl : -hl), d = ai.fwd ? q.a - front : front - q.b; if (d > -0.3 && d < best) best = d; }
  const n = ai.next; if (n && n.e.rx && rem < 45) for (const q of n.e.rx) { if (!q.xg.closed) continue; const d = rem + (n.fwd ? q.a : n.e.len - q.b) - hl; if (d > -0.3 && d < best) best = d; }
  if (best === Infinity) return tgt;
  const ds = best - 1.3; if (ds < 6 + v.speed * 1.4) { ai.stuck = 0; ai.xWait = true; return ds < 0.4 ? 0 : Math.min(tgt, ds * 0.75); }
  return tgt;
};

/* ================= 月台：高月台（1.15 m）、黃色警示帶、乘車位置標記、雨棚、站名牌、長椅、出口樓梯間、售票機 ================= */
const PH = 1.15, PL = 56, EDGE = 1.62;
function stationName(st) { return st.name; }
/* 這張票可以坐到的站：同方向、還沒過站就坐到票上那一站，不然就是下一站 */
function rideTo(st, P) { const i = P.stops.findIndex(q => q.st === st), k = P_().ticket; if (i < 0) return null; const n = P.stops.findIndex((q, j) => j > i && k && k.pid === P.id && q.st === k.to); return (P.stops[n > 0 ? n : i + 1] || {}).st || null; }
function nextName(st, P) { const i = P.stops.findIndex(q => q.st === st), n = P.stops[i + 1]; return n ? n.st.name : null; }
/* 地圖外的下一站：往東是鶯歌（地圖還沒包含桃園車站時是桃園），往西是埔心 */
const beyond = pid => pid !== 0 ? '埔心' : TR.stations.some(s => s.id === 'taoyuan') ? '鶯歌' : '桃園';
function nameMat(st) {
  const P0 = TR.paths[0], P1 = TR.paths[1], east = nextName(st, P0) || beyond(0), west = nextName(st, P1) || beyond(1);
  const t = G.texLib.canvasTex(512, 160, (x, w, h) => {
    x.fillStyle = '#0d4f4b'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2f2ee'; x.fillRect(0, h - 44, w, 44);
    x.fillStyle = '#ffffff'; G.texLib.fitText(x, st.name, w / 2, 44, w - 120, 62); x.font = '600 20px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(st.en, w / 2, 104);
    x.fillStyle = '#16302e'; x.font = '700 24px ' + G.texLib.FONT; x.textAlign = 'left'; x.fillText('◀ ' + west, 14, h - 14); x.textAlign = 'right'; x.fillText(east + ' ▶', w - 14, h - 14);
  });
  return new THREE.MeshLambertMaterial({ map: t });
}
function exitMat() { const t = G.texLib.canvasTex(256, 96, (x, w, h) => { x.fillStyle = '#1d6e3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; G.texLib.fitText(x, '出口　售票', w / 2, 40, w - 30, 46); x.font = '600 20px sans-serif'; x.textAlign = 'center'; x.fillText('EXIT · TICKETS', w / 2, 80); }); return new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xd8d8d8 }); }
/* 沿著軌道 s、往右偏 o 的點 */
const PO = (P, s, o) => { const q = at(P, s); return [q.x - q.dz * o, q.z + q.dx * o]; };
function buildStations() {
  const owner = TR.platOwner = { id: 'train-platforms' }, plats = [];
  for (const st of TR.stations) {
    for (const tk of st.tracks) {
      const P = tk.P, sg = tk.plat.sgn, w = tk.plat.w, oIn = sg * EDGE, oOut = sg * (EDGE + w), c = PO(P, tk.s, sg * (EDGE + w / 2));
      const ex = plats.find(pl => pl.st === st && W.geo.pip(pl.poly, c[0], c[1]));
      if (ex) { tk.pl = ex; ex.tks.push(tk); continue; }
      const pl = { st, P, tks: [tk], sg, w, s0: tk.s - PL, s1: tk.s + PL, oIn, oOut, island: tk.plat.shared };
      const inner = [], outer = []; for (let s = pl.s0; s <= pl.s1 + 1e-6; s += Math.min(4, pl.s1 - s || 4)) { inner.push(PO(P, s, oIn)); outer.push(PO(P, s, oOut)); if (pl.s1 - s < 1e-6) break; }
      pl.poly = [].concat(...inner, ...outer.reverse()); tk.pl = pl; plats.push(pl);
      // 走得上去：月台面墊高，兩端是樓梯；長邊擋住（不會從軌道爬上來，也不會從月台掉下去）
      const band = (sa, sb, oa, ob) => { const p = []; const n = Math.max(1, Math.ceil((sb - sa) / 4)); for (let k = 0; k <= n; k++) p.push(...PO(P, sa + (sb - sa) * k / n, oa)); for (let k = n; k >= 0; k--) p.push(...PO(P, sa + (sb - sa) * k / n, ob)); return p; };
      W.addRaised(band(pl.s0 + 3.2, pl.s1 - 3.2, oIn, oOut), PH, owner);
      for (let k = 1; k <= 8; k++) { const y = PH - k * 0.128; W.addRaised(band(pl.s1 - 3.2 + (k - 1) * 0.4, pl.s1 - 3.2 + k * 0.4, oIn, oOut), y, owner); W.addRaised(band(pl.s0 + 3.2 - k * 0.4, pl.s0 + 3.2 - (k - 1) * 0.4, oIn, oOut), y, owner); }
      for (const o of [oIn, oOut]) W.addPoly(band(pl.s0 - 0.2, pl.s1 + 0.2, o - sg * 0.06, o + sg * 0.12), 1.3, owner);
      pl.exit = PO(P, tk.s + 6, sg * (EDGE + w / 2)); // 出口樓梯間（月台中間）
      pl.cx = c[0]; pl.cz = c[1];
    }
    // 車站前的售票口（地面）
    const f = st.id === 'zhongli' && W.anchors.station ? { x: W.anchors.station.cx, z: W.anchors.station.cz } : W.safeCurb(st.x, st.z, 90, -0.8);
    st.front = { x: f.x, z: f.z };
    { const K = window.KITP && KITP.list.find(k => k.o.train && k.o.train.id === st.id); if (K) { const t = K.o.train, w = K.world(t.at[0], t.at[1]); st.front = { x: w[0], z: w[1], y: t.y, dx: -Math.sin(K.ry), dz: -Math.cos(K.ry) }; } } // 照街景重做的站房：在雨遮下面
  }
  TR.plats = plats;
  // 模型
  const nm = new Map(); for (const st of TR.stations) nm.set(st, nameMat(st));
  GF.exitMat = exitMat();
  for (const pl of plats) {
    const b = new Batch(), P = pl.P, sg = pl.sg, sb = new Batch(), eb = new Batch(), col = Batch.rgb(0xffffff);
    const pt = (s, o, y) => { const q = PO(P, s, o); return [q[0], y, q[1]]; };
    const strip = (o0, o1, y, hex, sa, sbb) => { pb(b, 'matte'); for (let s = sa === undefined ? pl.s0 + 3.2 : sa; s < (sbb === undefined ? pl.s1 - 3.2 : sbb) - 1e-6; s += 4) { const e = Math.min(s + 4, sbb === undefined ? pl.s1 - 3.2 : sbb); face(b, pt(s, o0, y), pt(e, o0, y), pt(e, o1, y), pt(s, o1, y), [0, 1, 0], hex); } };
    // 月台面：水泥、白色邊石、黃色導盲警示帶
    strip(pl.oIn + sg * 0.95, pl.oOut, PH, 0x8f8d87); strip(pl.oIn, pl.oIn + sg * 0.3, PH + 0.004, 0xc9c6bd); strip(pl.oIn + sg * 0.3, pl.oIn + sg * 0.6, PH, 0x85837d); strip(pl.oIn + sg * 0.6, pl.oIn + sg * 0.95, PH + 0.006, 0xe9b923);
    if (pl.island) { strip(pl.oOut - sg * 0.3, pl.oOut, PH + 0.004, 0xc9c6bd); strip(pl.oOut - sg * 0.95, pl.oOut - sg * 0.6, PH + 0.006, 0xe9b923); }
    for (let s = pl.s0 + 3.4; s < pl.s1 - 3.4; s += 0.6) for (const o of pl.island ? [pl.oIn + sg * 0.775, pl.oOut - sg * 0.775] : [pl.oIn + sg * 0.775]) { const q = pt(s, o, PH + 0.012); b.box(q[0], q[1], q[2], 0.05, 0.012, 0.05, { color: 0xd9a81c }); }
    // 月台側面：上緣突出、下面內縮的避難空間
    for (const o of pl.island ? [pl.oIn, pl.oOut] : [pl.oIn]) { const out = o === pl.oIn ? -sg : sg; pb(b, 'matte'); for (let s = pl.s0; s < pl.s1 - 1e-6; s += 4) { const e = Math.min(s + 4, pl.s1); face(b, pt(s, o, PH - 0.2), pt(e, o, PH - 0.2), pt(e, o, PH + 0.005), pt(s, o, PH + 0.005), [0, 0, 0], 0x9c998f); face(b, pt(s, o - out * 0.35, 0.06), pt(e, o - out * 0.35, 0.06), pt(e, o - out * 0.35, PH - 0.2), pt(s, o - out * 0.35, PH - 0.2), [0, 0, 0], 0x6a675f); face(b, pt(s, o, PH - 0.2), pt(e, o, PH - 0.2), pt(e, o - out * 0.35, PH - 0.2), pt(s, o - out * 0.35, PH - 0.2), [0, -1, 0], 0x5a5850); } }
    if (!pl.island) { const o = pl.oOut; for (let s = pl.s0; s < pl.s1 - 1e-6; s += 4) { const e = Math.min(s + 4, pl.s1); face(b, pt(s, o, 0.06), pt(e, o, 0.06), pt(e, o, PH), pt(s, o, PH), [0, 0, 0], 0x8f8c84); } }
    // 兩端樓梯
    for (const end of [1, -1]) for (let k = 1; k <= 8; k++) {
      const sA = end > 0 ? pl.s1 - 3.2 + (k - 1) * 0.4 : pl.s0 + 3.2 - k * 0.4, sB = sA + 0.4, y = PH - k * 0.128, yUp = y + 0.128, sEdge = end > 0 ? sA : sB;
      face(b, pt(sA, pl.oIn, y), pt(sB, pl.oIn, y), pt(sB, pl.oOut, y), pt(sA, pl.oOut, y), [0, 1, 0], 0xaeaba3);
      face(b, pt(sEdge, pl.oIn, y), pt(sEdge, pl.oOut, y), pt(sEdge, pl.oOut, yUp), pt(sEdge, pl.oIn, yUp), [0, 0, 0], 0x8f8c84);
      for (const o of [pl.oIn, pl.oOut]) face(b, pt(sA, o, 0.06), pt(sB, o, 0.06), pt(sB, o, y), pt(sA, o, y), [0, 0, 0], 0x8f8c84);
    }
    pb(b, 'chrome'); for (const end of [1, -1]) for (const o of [pl.oIn + sg * 0.25, pl.oOut - sg * 0.25]) { const sTop = end > 0 ? pl.s1 - 3.2 : pl.s0 + 3.2, sBot = end > 0 ? pl.s1 : pl.s0; b.tube(pt(sTop - end * 0.5, o, PH + 0.95), pt(sBot, o, 0.06 + 0.95), 0.025, 0.025, 6, { color: 0xc9ccd0 }); for (const s of [sTop - end * 0.5, sBot]) { const q = pt(s, o, 0); b.tube([q[0], s === sBot ? 0.06 : PH, q[2]], [q[0], (s === sBot ? 0.06 : PH) + 0.95, q[2]], 0.025, 0.025, 6, { color: 0xc9ccd0, round: false }); } }
    // 乘車位置標記（對到停車時每個車門）
    const tk0 = pl.tks[0];
    for (const tk of pl.tks) for (let k = 0; k < NCAR; k++) for (const dc of DOORS) { const sc = tk.stop - PITCH / 2 - k * PITCH, s = sc + dc; if (s < pl.s0 + 4 || s > pl.s1 - 4) continue; const o = (tk.P === P ? 1 : 1) * (pl.oIn + sg * 1.2); const q = tk.P === P ? pt(s, o, PH + 0.008) : null; if (!q) continue; b.box(q[0], q[1], q[2], 0.6, 0.01, 0.6, { color: 0x2f7fbf, ry: Math.atan2(at(P, s).dx, at(P, s).dz) }); }
    // 雨棚：柱子、屋頂、燈具、站名牌
    const cOff = pl.island ? (pl.oIn + pl.oOut) / 2 : pl.oOut - sg * 0.9, rw = pl.w - 0.3, roofY = 4.25;
    for (let s = tk0.s - 36; s <= tk0.s + 36.1; s += 9) {
      const q = pt(s, cOff, 0), a = at(P, s), ry = Math.atan2(a.dx, a.dz);
      pb(b, 'paint'); b.box(q[0], PH + (roofY - PH) / 2, q[2], 0.22, roofY - PH, 0.22, { color: 0x3d5a57, ry }); b.box(q[0], PH + 0.1, q[2], 0.4, 0.2, 0.4, { color: 0x8a8a84, ry });
      const l = pt(s, cOff - sg * (rw / 2 - 0.2), roofY - 0.15), r = pt(s, cOff + sg * (rw / 2 - 0.2), roofY - 0.15); b.tube(l, r, 0.07, 0.07, 6, { color: 0x3d5a57, round: false });
    }
    { pb(b, 'paint'); const rA = tk0.s - 40, rB = tk0.s + 40; for (let s = rA; s < rB - 1e-6; s += 4) { const e = Math.min(s + 4, rB), o0 = cOff - sg * rw / 2, o1 = cOff + sg * rw / 2; face(b, pt(s, o0, roofY + 0.25), pt(e, o0, roofY + 0.25), pt(e, o1, roofY + 0.05), pt(s, o1, roofY + 0.05), [0, 1, 0], 0x9aa2a6); face(b, pt(s, o0, roofY - 0.02), pt(e, o0, roofY - 0.02), pt(e, o1, roofY - 0.02), pt(s, o1, roofY - 0.02), [0, -1, 0], 0xd5d8d6);
        for (const o of [o0, o1]) face(b, pt(s, o, roofY - 0.02), pt(e, o, roofY - 0.02), pt(e, o, roofY + (o === o0 ? 0.25 : 0.05)), pt(s, o, roofY + (o === o0 ? 0.25 : 0.05)), [0, 0, 0], 0x7e868a);
        pb(b, 'light'); if (Math.round((s - rA) / 4) % 1 === 0) { const q = pt(s + 2, cOff, roofY - 0.09); const a = at(P, s + 2); b.box(q[0], q[1], q[2], 0.18, 0.06, 1.3, { color: C.lamp, ry: Math.atan2(a.dx, a.dz) }); } pb(b, 'paint'); } }
    // 站名牌（兩面），長椅、垃圾桶
    for (const s of [tk0.s - 22, tk0.s + 18]) { const q = pt(s, cOff, 2.95), a = at(P, s), ry = Math.atan2(a.dx, a.dz) + Math.PI / 2; pb(b, 'paint'); for (const e of [-0.7, 0.7]) { const r2 = pt(s + e, cOff, 0); b.tube([r2[0], 3.25, r2[2]], [r2[0], roofY - 0.05, r2[2]], 0.015, 0.015, 5, { color: 0x333333, round: false }); }
      for (const fs of [1, -1]) { sb.setM(Batch.M(q[0], q[1], q[2], 0, ry + (fs < 0 ? Math.PI : 0), 0)); sb.quadUV([-0.9, -0.28, 0.04], [0.9, -0.28, 0.04], [0.9, 0.28, 0.04], [-0.9, 0.28, 0.04], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], col, [0, 0], [1, 0], [1, 1], [0, 1]); sb.setM(null); }
      b.box(q[0], q[1], q[2], 0.07, 0.6, 1.86, { color: 0x2a2f33, ry: ry - Math.PI / 2 }); }
    for (const s of [tk0.s - 30, tk0.s - 12, tk0.s + 26]) { const q = pt(s, cOff + (pl.island ? 0 : -sg * 0.1), PH), a = at(P, s), ry = Math.atan2(a.dx, a.dz); pb(b, 'paint'); b.box(q[0], PH + 0.45, q[2], 0.45, 0.06, 1.8, { color: 0x3a6fa0, ry }); b.box(q[0], PH + 0.22, q[2], 0.3, 0.44, 0.06, { color: 0x6b6f73, ry }); pb(b, 'steel'); const tq = pt(s + 1.4, cOff, PH); b.cyl(tq[0], PH + 0.45, tq[2], 0.22, 0.22, 0.9, 12, { color: 0x9aa1a7 }); }
    // 出口樓梯間＋售票機
    { const q = pt(tk0.s + 6, cOff, PH), a = at(P, tk0.s + 6), ry = Math.atan2(a.dx, a.dz), bw = Math.min(2.6, pl.w - 1.8); pl.exit = [q[0], q[2]];
      { const c4 = [[-2.1, -1], [2.1, -1], [2.1, 1], [-2.1, 1]].map(([ds, dl]) => pt(tk0.s + 6 + ds, cOff + sg * dl * bw / 2, 0)); W.addPoly([].concat(...c4.map(c => [c[0], c[2]])), 2.8, TR.platOwner); } // 樓梯間是實心的
      pb(b, 'paint'); b.box(q[0], PH + 1.3, q[2], bw, 2.6, 4.2, { color: 0xd9dcd8, ry }); b.box(q[0], PH + 2.65, q[2], bw + 0.2, 0.12, 4.4, { color: 0x5b6266, ry });
      pb(b, 'gloss'); const fr = pt(tk0.s + 6 - 2.11, cOff, PH); b.box(fr[0], PH + 1.1, fr[2], bw - 0.6, 2.0, 0.04, { color: 0x1d2a33, ry });
      const ex = pt(tk0.s + 6 - 2.16, cOff, PH + 2.35), eyaw = ry + Math.PI; eb.setM(Batch.M(ex[0], ex[1], ex[2], 0, eyaw, 0)); eb.quadUV([-0.75, -0.26, 0], [0.75, -0.26, 0], [0.75, 0.26, 0], [-0.75, 0.26, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], col, [0, 0], [1, 0], [1, 1], [0, 1]); eb.setM(null);
      const tm = pt(tk0.s + 9.2, cOff + sg * (bw / 2 - 0.3), PH); pb(b, 'paint'); b.box(tm[0], PH + 0.85, tm[2], 0.7, 1.7, 0.6, { color: 0x2f6b8f, ry }); pb(b, 'led'); const sc = pt(tk0.s + 9.2 - 0.31, cOff + sg * (bw / 2 - 0.3), PH); b.box(sc[0], PH + 1.15, sc[2], 0.45, 0.32, 0.02, { color: 0x9fd2ef, ry }); }
    const m = b.mesh(G.mat.pbr); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    const sm = sb.mesh(nm.get(pl.st)); scene.add(sm); const em = eb.mesh(GF.exitMat); scene.add(em);
    pl.meshes = [m, sm, em];
  }
  // 車站前：雨遮下兩台自動售票機（斜面觸控螢幕、投幣孔、紙鈔口、出票口、頂部燈箱）＋站名立牌
  GF.tvmMat = GF.tvmMat || (() => { const t = G.texLib.canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#0f6f6a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; G.texLib.fitText(x, '售票　TICKETS', w / 2, h / 2, w - 20, 40); }); return new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xe6e6e6 }); })();
  for (const st of TR.stations) {
    const f = st.front, b = new Batch(), tb = new Batch(), nb = new Batch(); let dx = st.x - f.x, dz = st.z - f.z; const l = hyp(dx, dz) || 1; dx /= l; dz /= l; if (f.dx !== undefined) { dx = f.dx; dz = f.dz; }
    const yaw = Math.atan2(-dx, -dz), base = [f.x + dx * 1.5, f.z + dz * 1.5], col = Batch.rgb(0xffffff); // 機器正面朝向街上（玩家站的地方）
    const at2 = (lx, lz) => [base[0] + Math.cos(yaw) * lx + Math.sin(yaw) * lz, base[1] - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
    for (const e of [-0.48, 0.48]) {
      const c = at2(e, 0); b.setM(Batch.M(c[0], 0, c[1], 0, yaw, 0));
      pb(b, 'matte'); b.box(0, 0.05, 0, 0.84, 0.1, 0.66, { color: 0x2a2d31 });
      pb(b, 'paint'); b.box(0, 0.95, -0.04, 0.8, 1.7, 0.56, { color: 0xe9ebec }); b.setM(Batch.M(c[0], 1.8, c[1], 0, yaw, Math.PI / 2)); b.cyl(0, 0, -0.04, 0.28, 0.28, 0.8, 14, { color: 0xe9ebec, a0: -Math.PI / 2, a1: Math.PI / 2 }); b.setM(Batch.M(c[0], 0, c[1], 0, yaw, 0)); // 圓弧頂
      for (const sx of [-0.405, 0.405]) b.box(sx, 0.95, -0.04, 0.012, 1.6, 0.4, { color: 0x0f7d78 }); // 側面青色條
      pb(b, 'gloss'); b.box(0, 1.17, 0.245, 0.68, 1.0, 0.04, { color: 0x2a3036 }); // 前面板
      b.setM(Batch.M(c[0], 1.32, c[1], -0.28, yaw, 0)); b.box(0, 0, 0.32, 0.56, 0.42, 0.05, { color: 0x15181c }); pb(b, 'led'); b.box(0, 0.01, 0.348, 0.48, 0.34, 0.01, { color: 0x8fd0f6 }); // 斜面觸控螢幕
      pb(b, 'led'); for (let k = 0; k < 3; k++) b.box(-0.12 + k * 0.12, 0.08, 0.354, 0.09, 0.05, 0.004, { color: [0xf2b134, 0xffffff, 0x4cc38a][k] }); b.setM(Batch.M(c[0], 0, c[1], 0, yaw, 0));
      pb(b, 'matte'); b.box(0.2, 0.98, 0.27, 0.16, 0.04, 0.02, { color: 0x101010 }); b.box(-0.18, 0.98, 0.27, 0.2, 0.025, 0.02, { color: 0x101010 }); // 投幣孔、紙鈔口
      pb(b, 'chrome'); b.box(0.2, 1.02, 0.275, 0.2, 0.08, 0.01, { color: 0xb9bdc0 }); b.box(-0.18, 1.02, 0.275, 0.24, 0.08, 0.01, { color: 0xb9bdc0 });
      pb(b, 'matte'); for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) b.box(-0.05 + q * 0.045, 0.9 - r * 0.045, 0.27, 0.035, 0.035, 0.015, { color: 0x9aa0a5 }); // 數字鍵
      b.box(0, 0.48, 0.24, 0.4, 0.2, 0.06, { color: 0x0b0c0e }); pb(b, 'chrome'); b.box(0, 0.39, 0.27, 0.44, 0.025, 0.06, { color: 0xb9bdc0 }); // 出票口
      b.setM(null);
      const h = at2(e, 0.27); tb.setM(Batch.M(h[0], 1.98, h[1], 0, yaw, 0)); tb.quadUV([-0.36, -0.08, 0], [0.36, -0.08, 0], [0.36, 0.08, 0], [-0.36, 0.08, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], col, [0, 0], [1, 0], [1, 1], [0, 1]); tb.setM(null); // 頂部燈箱
    }
    // 雨遮：兩根柱子、斜屋頂、屋簷燈
    pb(b, 'paint'); for (const e of [-1.25, 1.25]) { const c = at2(e, -0.45); b.cyl(c[0], 1.4, c[1], 0.05, 0.05, 2.8, 10, { color: 0x3d5a57 }); }
    { const c = at2(0, 0.05); b.setM(Batch.M(c[0], 2.82, c[1], 0.12, yaw, 0)); b.box(0, 0, 0, 2.8, 0.06, 1.5, { color: 0x9aa2a6 }); b.box(0, -0.06, 0.74, 2.8, 0.1, 0.04, { color: 0x3d5a57 }); pb(b, 'light'); b.box(0, -0.05, 0.3, 2.2, 0.02, 0.1, { color: C.lamp }); b.setM(null); }
    // 站名立牌（跟月台站名牌同一款）
    { const c = at2(-1.9, 0.1), cp = at2(-1.9, 0.02); pb(b, 'paint'); b.cyl(cp[0], 1.2, cp[1], 0.045, 0.045, 2.4, 8, { color: 0x333333 }); /* 柱子在牌子後面，不擋站名 */ const c2 = at2(-1.9, 0.12); nb.setM(Batch.M(c2[0], 2.15, c2[1], 0, yaw, 0)); nb.quadUV([-0.8, -0.25, 0], [0.8, -0.25, 0], [0.8, 0.25, 0], [-0.8, 0.25, 0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], col, [0, 0], [1, 0], [1, 1], [0, 1]); nb.setM(null); b.setM(Batch.M(c[0], 2.15, c[1], 0, yaw, 0)); b.box(0, 0, -0.01, 1.66, 0.56, 0.03, { color: 0x2a2f33 }); b.setM(null); }
    const m = b.mesh(G.mat.pbr); m.castShadow = true; scene.add(m); const m2 = tb.mesh(GF.tvmMat); scene.add(m2); const m3 = nb.mesh(nm.get(st)); scene.add(m3); st.meshes = [m, m2, m3]; if (f.y) for (const q of st.meshes) q.position.y += f.y;
    { const c4 = [[-1.0, -0.4], [1.0, -0.4], [1.0, 0.3], [-1.0, 0.3]].map(([lx, lz]) => at2(lx, lz)); W.addPoly([].concat(...c4), 2.2, owner); } // 售票機是實心的
  }
}

/* ================= 搭火車 ================= */
const P_ = () => G.player;
const FARE = 15;
TR.riding = null; // 搭車中：{ t, car, lx, lz, side, dest, pid }
function platAt(x, z) { for (const pl of TR.plats || []) if (W.geo.pip(pl.poly, x, z)) return pl; return null; }
TR.platAt = platAt;
/* 下一班：往 pid 方向、停 st 站的車，還要幾秒進站（大約） */
function etaTo(st, pid) {
  const P = TR.paths[pid], stp = P.stops.find(q => q.st === st); if (!stp) return null; let best = Infinity, bt = null;
  for (const t of TR.trains) {
    let d;
    if (t.mode === 'off') d = (t.pid === pid ? Infinity : (t.t + (stp.s - (P.s0 - 30)) / 15));
    else if (t.pid === pid) { if (t.mode === 'dwell' && t.st === stp) d = 0; else if (stp.s >= t.s - 1) d = (stp.s - t.s) / 15 + (t.mode === 'dwell' ? t.t : 0) + P.stops.filter(q => q.s > t.s + 1 && q.s < stp.s - 1).length * DWELL; else d = Infinity; }
    else { const Q0 = TR.paths[t.pid]; d = (Q0.s1 + TLEN + 40 - t.s) / 15 + TURN + (stp.s - (P.s0 - 30)) / 15 + Q0.stops.filter(q => q.s > t.s).length * DWELL; }
    if (d < best) { best = d; bt = t; }
  }
  return { sec: best, t: bt };
}
TR.eta = etaTo;
const fmt = sec => sec < 60 ? Math.max(5, Math.round(sec / 5) * 5) + ' 秒' : Math.floor(sec / 60) + ' 分 ' + (Math.round(sec % 60 / 10) * 10) + ' 秒';
function destOf(st) { // 在地圖範圍內，從這站搭得到的每一站（中壢 → 內壢、桃園）
  const out = []; for (const P of TR.paths) { const i = P.stops.findIndex(q => q.st === st), L = i >= 0 ? P.stops.slice(i + 1) : []; for (const n of L) out.push({ pid: P.id, st: n.st }); } return out;
}
function goPlatform(st, pid) { // 進站：走到往 pid 方向的月台、站在乘車位置上
  const tk = st.tracks.find(q => q.P.id === pid), pl = tk.pl, s = tk.stop - PITCH / 2 - PITCH + DOORS[1], q = PO(tk.P, s, tk.plat.sgn * (EDGE + 1.6)), a = at(tk.P, s);
  G.placeAt(q[0], q[1], Math.atan2(a.dz * tk.plat.sgn, -a.dx * tk.plat.sgn));
  const p = P_(); p.y = PH; G.cam.yaw = p.yaw; G.cam.pitch = 0.2;
}
TR.goPlatform = goPlatform;
function frontMenu(st) {
  const p = P_(), ds = destOf(st);
  UI.menu({ title: st.name + '車站　售票口', note: '區間車單程票 $' + FARE + '。買票後走到月台等車，車門打開時按 E 上車；被通緝時站務員不讓你進站。', items: ds.map(d => {
    const e = etaTo(st, d.pid); return { label: '往' + d.st.name + '（下一班約 ' + (e && isFinite(e.sec) ? fmt(e.sec) : '—') + ' 後進站）', price: FARE, close: true, ok: () => p.wanted === 0, why: '站務員：警察在找你，不能進站！',
      fn: () => { p.ticket = { pid: d.pid, from: st, to: d.st }; UI.fadeA = 1; UI.fade(0, 0.9); goPlatform(st, d.pid); UI.sub('到月台了：往' + d.st.name + '的區間車約 ' + fmt(etaTo(st, d.pid).sec) + ' 後進站。按 E 可以坐著等。', 4.5); } };
  }).concat([{ label: '不用了', close: true, fn: () => {} }]) });
}
/* 站在月台上：E 的選項 */
TR.interact = function () {
  if (!TR.ready || TR.riding) return null;
  const p = P_();
  for (const st of TR.stations) if (st.front && U.dist(st.front.x, st.front.z, p.x, p.z) < 3.2 && p.y < 0.6) return { label: '買車票（' + st.name + '站）', act: () => frontMenu(st) };
  const pl = p.y > PH - 0.3 ? platAt(p.x, p.z) : null; if (!pl) return null;
  if (U.dist(pl.exit[0], pl.exit[1], p.x, p.z) < 3) return { label: '出站（到' + pl.st.name + '車站前）', act: () => { UI.fadeA = 1; UI.fade(0, 0.9); const f = pl.st.front; G.placeAt(f.x, f.z, P_().yaw); P_().ticket = null; UI.sub('出站了：' + pl.st.name + '車站前。', 2.5); } };
  // 車門開著：上車
  for (const tk of pl.tks) {
    const t = TR.trains.find(o => o.mode === 'dwell' && o.st === tk.P.stops.find(q => q.tk === tk) && o.door > 0.5);
    if (!t) continue;
    const d = nearestDoor(t, p.x, p.z), nx = (rideTo(pl.st, tk.P) || {}).name, ok = !!nx; if (!d || d.dist > (ok ? 4.5 : 2.5)) continue;
    return { label: ok ? '上車（往' + nx + '）' + (p.ticket && p.ticket.pid === tk.P.id ? '' : '　補票 $' + FARE) : '這班車開往地圖外（' + beyond(tk.P.id) + '方向）', act: () => board(t, tk, d) };
  }
  if (p.ticket && p.ticket.from === pl.st && pl.tks.some(tk => tk.P.id === p.ticket.pid)) {
    const e = etaTo(pl.st, p.ticket.pid); return { label: '坐著等車（往' + p.ticket.to.name + '，約 ' + fmt(e.sec) + ' 後進站）', act: () => waitTrain(pl, p.ticket.pid) };
  }
  return null;
};
function nearestDoor(t, x, z) {
  let best = null;
  for (const c of t.cars) for (const dc of DOORS) {
    const s = c.sc + (c.rev ? -dc : dc), q = at(TR.paths[t.pid], s), side = t.doorSide, px = q.x - q.dz * side * 1.5, pz = q.z + q.dx * side * 1.5, d = hyp(px - x, pz - z);
    if (!best || d < best.dist) best = { car: c, s, dc, x: px, z: pz, dist: d };
  }
  return best;
}
function board(t, tk, d) {
  const p = P_(), dest = rideTo(tk.st || tk.pl.st, tk.P), nx = dest && dest.name;
  if (!nx) { const bk = tk.P.stops[tk.P.stops.length - 2]; UI.sub('這班車開往地圖外面，請搭往' + (bk ? bk.st.name : '中壢') + '的車。', 3); return; }
  if (p.wanted > 0) { UI.sub('列車長：被通緝的人不能上車！', 2.5); return; }
  if (!(p.ticket && p.ticket.pid === tk.P.id)) { if (p.money < FARE) { UI.sub('錢不夠補票（$' + FARE + '）。', 2.5); return; } p.money -= FARE; Sfx.cash(); }
  const R = Math.random;
  // 找一個空位：門旁邊的長椅
  const c = d.car, ls = c.rev ? -1 : 1, seatZ = (d.dc >= 0 ? d.dc - 1.2 - R() * 2 : d.dc + 1.2 + R() * 2) * 1, side = (R() < 0.5 ? -1 : 1);
  TR.riding = { t, car: c, lz: U.clamp(seatZ, -9.2, c.cab ? 7.0 : 9.2), lx: side * 1.17, side, dest, pid: tk.P.id, t0: G.t };
  p.ticket = null; p.trainT = 0; if (p.veh) G.exitVehicle(true);
  if (!(G.fpv && G.fpv.active())) { const ds = t.doorSide || 1, ox = -ds * -c.fz * 0.3 - c.fx * 0.95, oz = -ds * c.fx * 0.3 - c.fz * 0.95; G.cam.yaw = Math.atan2(-ox, -oz); G.cam.pitch = 0.3; } // 鏡頭在車廂後上方、沿著軌道（不會被月台雨棚擋住）
  UI.sub('上車了：往' + nx + '，大約 ' + fmt((dest ? (tk.P.stops.find(q => q.st === dest).s - t.s) / 15 : 200) + Math.max(0, t.t)) + '。按 [空白鍵] 快轉到站。', 4);
}
/* 搭車中（main.js updatePlayer 呼叫）：玩家坐在車廂裡，到站自動下車 */
TR.ride = dt => TR.rideTick(dt);
TR.rideTick = function (dt) {
  const R = TR.riding, p = P_(); if (!R) return false;
  const t = R.t, c = R.car;
  if (p.dead || t.mode === 'off' || !TR.trains.includes(t)) { TR.riding = null; return false; }
  if (R.placed && hyp(p.x - R.px, p.z - R.pz) > 3) { TR.riding = null; return false; } // 被傳送走了
  if (t.mode === 'dwell' && t.st && t.st.st === R.dest && t.door > 0.6) { alight(); return false; }
  const busy = G.busy;
  if (!busy && Input.hit('Space') && !R.ff) { R.ff = true; const stp = TR.paths[t.pid].stops.find(q => q.st === R.dest), est = stp ? Math.max(20, (stp.s - t.s) / 15) : 120;
    G.life.skip({ hours: 0, kind: 'train', title: R.dest.name + '站到了', apply: () => { const sec = TR.simUntil(() => t.mode === 'dwell' && t.st && t.st.st === R.dest && t.t < DWELL - 3, 1800); G.life.advance(sec / 3600 + 0.01); t.door = 1; poseTrains(); alight(); W.ensure(p.x, p.z); }, msg: '列車到站，下車請小心月台間隙。' }); }
  UI.prompt(busy ? '' : '搭乘區間車往' + R.dest.name + '　[空白鍵] 快轉到站');
  return true;
};
function seatWorld(R) {
  const c = R.car, yaw = c.yaw + (c.rev ? Math.PI : 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
  return { x: c.x + R.lx * cs + R.lz * sn, z: c.z - R.lx * sn + R.lz * cs, yaw: yaw + (R.lx > 0 ? -Math.PI / 2 : Math.PI / 2) };
}
function placeRider() {
  const R = TR.riding, p = P_(); if (!R || !p.h) return;
  const w = seatWorld(R); p.x = w.x; p.z = w.z; p.y = RT + FL; p.yaw = w.yaw; R.px = p.x; R.pz = p.z; R.placed = true;
  const g = p.h.g; g.visible = !(G.fpv && G.fpv.active()); E.pose(p.h, { sit: true }); g.rotation.set(0, w.yaw, 0); g.position.set(w.x, RT + FL + 0.46 - 0.47, w.z);
}
function alight() {
  const R = TR.riding, p = P_(); if (!R) return; const t = R.t, d = nearestDoor(t, p.x, p.z) || { x: p.x, z: p.z };
  TR.riding = null; const stp = t.st, P = TR.paths[t.pid], q = at(P, d.s || t.s), side = t.doorSide, x = q.x - q.dz * side * (EDGE + 1.0), z = q.z + q.dx * side * (EDGE + 1.0);
  G.placeAt(x, z, Math.atan2(-q.dz * side, q.dx * side)); p.y = PH; p.vy = 0; G.cam.yaw = p.yaw; G.cam.pitch = 0.22;
  UI.sub((stp ? stp.st.name : '') + '站到了。出口在月台中間的樓梯間（按 E 出站）。', 4); if (p.h) p.h.g.visible = true;
}
TR.alight = alight;
function waitTrain(pl, pid) {
  const p = P_(), tk = pl.tks.find(q => q.P.id === pid), stp = tk.P.stops.find(q => q.tk === tk);
  G.life.skip({ hours: 0, kind: 'trainwait', title: '列車進站了', apply: () => {
    const sec = TR.simUntil(() => TR.trains.some(t => t.mode === 'dwell' && t.st === stp && t.t < DWELL - 3 && t.t > 12), 1200);
    G.life.advance(sec / 3600 + 0.005); const t = TR.trains.find(o => o.mode === 'dwell' && o.st === stp); if (t) { t.door = 1; poseTrains(); const d = nearestDoor(t, p.x, p.z); if (d) { const a = at(TR.paths[t.pid], d.s), sd = t.doorSide; G.placeAt(a.x - a.dz * sd * (EDGE + 1.2), a.z + a.dx * sd * (EDGE + 1.2), Math.atan2(a.dz * sd, -a.dx * sd)); p.y = PH; } }
  }, msg: '車門開了，按 E 上車。' });
}
/* 搭車鏡頭（main.js updateCamera 呼叫）：繞著車廂轉；第一人稱就從座位看出去 */
TR.cam = function (camera, dt, fp) {
  const R = TR.riding; if (!R || !R.placed) return false;
  const cam = G.cam, c = R.car;
  if (fp) { const w = seatWorld(R), ey = RT + FL + 1.22; camera.position.set(w.x, ey, w.z); const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch); camera.lookAt(w.x + Math.sin(cam.yaw) * cp, ey - sp, w.z + Math.cos(cam.yaw) * cp); if (camera.fov !== 72) { camera.fov = 72; camera.updateProjectionMatrix(); } return true; }
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  const tx = c.x, ty = RT + 2.4, tz = c.z, pitch = U.clamp(cam.pitch, -0.05, 1.0), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const dx = -Math.sin(cam.yaw) * cp, dy = sp, dz = -Math.cos(cam.yaw) * cp; let d = 17; const hit = W.rayHit(tx, ty, tz, dx, dy, dz, d + 0.4, true); d = Math.max(4, Math.min(d, hit - 0.3));
  camera.position.set(tx + dx * d, Math.max(ty + dy * d, 0.6), tz + dz * d); camera.lookAt(tx, ty, tz);
  return true;
};

/* ================= 碰撞：火車撞到人、車；人和車不能穿過車廂 ================= */
function hitPed(t, n, c) {
  const sd = ((n.x - c.x) * -c.fz + (n.z - c.z) * c.fx) >= 0 ? 1 : -1, sp = t.v;
  n.vx = c.fx * sp * 0.75 - c.fz * sd * 3; n.vz = c.fz * sp * 0.75 + c.fx * sd * 3; n.vy = 4 + sp * 0.18; n.air = true; n.y += 0.1;
  E.hurtNPC(n, 60 + sp * 9, null, 'car'); Sfx.punch(Sfx.vol(n.x, n.z) * 1.6); FX.part(n.x, 1.2, n.z, 'blood', 8, 3);
  E.panic(n.x, n.z, 30); accident(t, '火車撞到人了！');
}
function hitVeh(t, v, c) {
  const sd = ((v.x - c.x) * -c.fz + (v.z - c.z) * c.fx) >= 0 ? 1 : -1, sp = t.v, P = G.player;
  if (v.type === 'scooter') E.knockScooter(v, c.fx * 0.7 - c.fz * sd * 0.7, c.fz * 0.7 + c.fx * sd * 0.7, sp + 8, false);
  else {
    if (v.ai) { if (!v.ai.police) E.ejectDriver(v); v.ai = null; }
    v.speed = sp * 0.8 + 3; v.vdir = Math.atan2(c.fx * 0.8 - c.fz * sd * 0.6, c.fz * 0.8 + c.fx * sd * 0.6); v.yaw += sd * 0.9;
    E.damageVeh(v, 45 + sp * 7, false); if (P.veh === v) { G.hurtPlayer(25 + sp * 4, null); G.shake = 1; UI.sub('被火車撞了！快下車！', 2.5); }
  }
  Sfx.crash(Sfx.vol(v.x, v.z) * 1.5); FX.part(v.x, 1, v.z, 'spark', 16, 6); E.panic(v.x, v.z, 30); accident(t, '火車撞到車了！');
}
function hitPlayer(t, c) {
  const P = G.player, sd = ((P.x - c.x) * -c.fz + (P.z - c.z) * c.fx) >= 0 ? 1 : -1, sp = t.v;
  G.throwPlayer(c.fx * 0.8 - c.fz * sd * 0.6, c.fz * 0.8 + c.fx * sd * 0.6, sp * 1.4 + 6); G.hurtPlayer(20 + sp * 7, null);
  if (!P.dead) UI.sub('被火車撞飛了！', 2.5); accident(t, null);
}
function accident(t, msg) { if (t.mode !== 'hold') { t.mode = 'hold'; t.holdT = 25; TR.sfxHorn(t); } else t.holdT = Math.max(t.holdT, 20); if (msg && hyp(t.cars[0].x - G.player.x, t.cars[0].z - G.player.z) < 120) UI.sub(msg, 2.5); }
function collide(t) {
  if (t.mode === 'off') return;
  const P = G.player, moving = t.v > 1.2;
  for (const c of t.cars) {
    const near = (x, z, r) => { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 14 || Math.abs(dz) > 14) return null; const al = dx * c.fx + dz * c.fz, lat = dx * -c.fz + dz * c.fx; if (Math.abs(al) > HALF + 0.3 + r || Math.abs(lat) > 1.55 + r) return null; return { al, lat }; };
    const front = c.k === 0;
    // 玩家（走路或開車）
    if (!TR.riding && !P.dead) {
      if (P.veh) { const v = P.veh, q = v.spec.boat ? null : near(v.x, v.z, v.spec.wid / 2); /* 快艇在鐵路橋下的水面 */ if (q) { if (front && moving && q.al > HALF - 2.5) hitVeh(t, v, c); else pushVeh(v, c, q); } }
      else if (P.y < RT + 2.5) { const q = near(P.x, P.z, 0.38); if (q) { if (front && moving && q.al > HALF - 1.2 && G.t - (P.trainHitT || -9) > 2) { P.trainHitT = G.t; hitPlayer(t, c); } else { const s = q.lat >= 0 ? 1 : -1; P.x += -c.fz * (s * (1.55 + 0.38) - q.lat); P.z += c.fx * (s * (1.55 + 0.38) - q.lat); } } }
    }
    for (const v of G.vehicles) { if (v === P.veh || v.dead || v.spec.boat) continue; const q = near(v.x, v.z, v.spec.wid / 2); if (!q) continue; if (front && moving && q.al > HALF - 2.5 && !v.trainHit) { v.trainHit = true; hitVeh(t, v, c); } else pushVeh(v, c, q); }
    for (const n of G.npcs) { if (n.air || (n.hp <= 0)) continue; const q = near(n.x, n.z, 0.3); if (!q) continue; if (front && moving && q.al > HALF - 1.2) hitPed(t, n, c); else { const s = q.lat >= 0 ? 1 : -1; n.x += -c.fz * (s * 1.85 - q.lat); n.z += c.fx * (s * 1.85 - q.lat); } }
  }
}
function pushVeh(v, c, q) {
  const s = q.lat >= 0 ? 1 : -1, r = v.spec.wid / 2, k = s * (1.55 + r) - q.lat; v.x += -c.fz * k; v.z += c.fx * k;
  const vx = Math.sin(v.vdir) * v.speed, vz = Math.cos(v.vdir) * v.speed, vn = -(vx * -c.fz + vz * c.fx) * s;
  if (vn > 6 && G.t - (v.trainBump || -9) > 1) { v.trainBump = G.t; E.damageVeh(v, (vn - 4) * 2.5, v.driver === 'player'); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 0.8, v.z, 'spark', 8, 4); if (v.driver === 'player') G.shake = Math.max(G.shake, 0.6); }
  if (vn > 0) v.speed *= 0.3;
}

/* ================= 聲音：行駛聲、過鐵軌接縫的喀噹聲、鳴笛、到站音樂、關門提示音 ================= */
let rum = null;
function rumble(gain, freq) {
  const c = Sfx.ctx; if (!c) return;
  if (!rum) { const s = c.createBufferSource(); s.buffer = Sfx.nb; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(Sfx.out); s.start(); rum = { s, f, g }; }
  const t = c.currentTime; rum.g.gain.setTargetAtTime(gain, t, 0.15); rum.f.frequency.setTargetAtTime(freq, t, 0.2);
}
TR.sfxHorn = function (t) { const c = t.cars[0], v = Math.min(1.4, Sfx.vol(c.x, c.z) * 3 + 0.05); Sfx.tone(330, 1.1, 0.16 * v, 'sawtooth', 326); Sfx.tone(415, 1.1, 0.13 * v, 'sawtooth', 411); };
TR.sfxArrive = function (t) { const c = t.cars[1], v = Sfx.vol(c.x, c.z); if (v < 0.02) return; [659, 784, 988, 784, 880].forEach((f, i) => setTimeout(() => Sfx.tone(f, 0.38, 0.07 * Math.min(1, v * 4), 'triangle'), 300 + i * 260)); };
TR.sfxDoor = function (t) { const c = t.cars[1], v = Sfx.vol(c.x, c.z); if (v < 0.02) return; for (let i = 0; i < 3; i++) setTimeout(() => Sfx.tone(1046, 0.16, 0.06 * Math.min(1, v * 5), 'square'), i * 330); };
TR.sfxDepart = function (t) { const c = t.cars[1], v = Sfx.vol(c.x, c.z); if (v < 0.02) return; Sfx.tone(360, 5.5, 0.05 * Math.min(1, v * 4), 'sawtooth', 1150); };
function sounds(dt) {
  const p = G.player; let best = null, bd = 1e9;
  for (const t of TR.trains) { if (t.mode === 'off') continue; for (const c of t.cars) { const d = hyp(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = t; } } }
  if (!best || bd > 260) { rumble(0, 120); return; }
  const k = 1 / (1 + bd * bd / 900), sp = best.v / VMAX, inside = TR.riding && TR.riding.t === best;
  rumble((inside ? 0.05 : 0.16) * k * Math.min(1, sp * 1.4) + (inside ? 0.04 * sp : 0), 120 + sp * 260);
  // 喀噹喀噹：每根車軸壓過鋼軌接縫（每 25 公尺一個）
  if (bd < 90 && best.v > 2) for (const c of best.cars) for (const e of [BOG, -BOG]) for (const w of [WB, -WB]) {
    const s = c.sc + e + w, j = Math.floor(s / 25), key = c.k * 4 + (e > 0 ? 2 : 0) + (w > 0 ? 1 : 0); best.jt = best.jt || [];
    if (best.jt[key] !== undefined && best.jt[key] !== j) { const dd = hyp(c.x - p.x, c.z - p.z), v = (inside ? 0.25 : 1) * 0.5 / (1 + dd * dd / 300); if (v > 0.01) { Sfx.noise(0.07, v * Math.min(1, 0.4 + sp), 900); Sfx.tone(95, 0.07, v * 0.5, 'sine', 60); } }
    best.jt[key] = j;
  }
}
/* 車站廣播（玩家在月台上）：列車快進站時提醒 */
function announce() {
  const p = G.player, pl = p.y > PH - 0.3 ? platAt(p.x, p.z) : null; if (!pl) return;
  for (const tk of pl.tks) { const e = etaTo(pl.st, tk.P.id); if (!e || !isFinite(e.sec)) continue; const key = pl.st.id + tk.P.id;
    if (e.sec < 30 && e.sec > 3 && !(TR.ann && TR.ann[key] > G.t)) { (TR.ann = TR.ann || {})[key] = G.t + 60; const nx = nextName(pl.st, tk.P); UI.sub('（廣播）往' + (nx || beyond(tk.P.id)) + '方向的區間車即將進站，請站在黃色警戒線後方候車。', 4); } }
}

/* ================= 架空電車線（電桿、懸臂、吊線、接觸線）：分段在玩家附近才建 ================= */
const CH = 160, CONTACT = RT + 5.4, MESS = RT + 6.55;
function catProto() {
  const mast = {}; // 電桿＋懸臂（軌道中心在原點、軌道往 +z；side＝電桿在行進方向右邊(1)或左邊(-1)、stag＝接觸線往右偏多少）
  for (const side of [-1, 1]) for (const stag of [-0.2, 0.2]) {
    const b = new Batch(), mx = -side * 3.2, cx = -stag; pb(b, 'paint'); // 車廂／物件座標的 +x 是行進方向的左邊
    b.box(mx, 0.25, 0, 0.6, 0.5, 0.6, { color: 0x9a978f }); b.box(mx, 3.9, 0, 0.26, 7.4, 0.18, { color: 0x6f777b }); b.box(mx, 3.9, 0, 0.06, 7.4, 0.3, { color: 0x6f777b });
    b.tube([mx, MESS + 0.1, 0], [side * 0.4, MESS + 0.1, 0], 0.04, 0.04, 5, { color: 0x8d9397 });
    b.tube([mx, CONTACT + 0.35, 0], [cx, CONTACT + 0.15, 0], 0.035, 0.035, 5, { color: 0x8d9397 });
    b.tube([-side * 0.6, MESS + 0.1, 0], [cx, CONTACT + 0.15, 0], 0.02, 0.02, 4, { color: 0x8d9397 });
    for (const y of [MESS + 0.1, CONTACT + 0.35]) { pb(b, 'gloss'); b.cyl(mx + side * 0.35, y, 0, 0.06, 0.06, 0.18, 8, { color: 0x7f5a3a }); pb(b, 'paint'); } // 礙子
    mast[side + ':' + stag] = b.geo();
  }
  const w = new Batch(); pb(w, 'gloss'); w.box(0, 0, 0, 0.025, 0.025, 1, { color: 0x6b4a2e });
  const m = new Batch(); pb(m, 'gloss'); m.box(0, 0, 0, 0.02, 0.02, 1, { color: 0x3c3f42 });
  const d = new Batch(); pb(d, 'gloss'); d.box(0, 0.5, 0, 0.012, 1, 0.012, { color: 0x3c3f42 });
  return { mast, wire: w.geo(), mess: m.geo(), drop: d.geo() };
}
function buildCatChunk(P, i) {
  const s0 = P.s0 + i * CH, s1 = Math.min(P.s1, s0 + CH), O = TR.paths[1 - P.id], C0 = GF.cat, parts = [];
  let prev = null;
  for (let s = Math.ceil(s0 / 48) * 48; s < s1 + 48; s += 48) {
    const q = at(P, s), ry = Math.atan2(q.dx, q.dz), oq = proj(O, q.x, q.z); // 電桿放在離另一條軌道遠的那一側
    const oa = at(O, oq.s), rel = ((oa.x - q.x) * -q.dz + (oa.z - q.z) * q.dx) >= 0 ? 1 : -1, side = oq.dist < 14 ? -rel : 1;
    const stag = (Math.round((s - P.s0) / 48) % 2 ? 0.2 : -0.2), cx = q.x - q.dz * stag, cz = q.z + q.dx * stag, mx = q.x - q.dz * side * 3.2, mz = q.z + q.dx * side * 3.2;
    if (s < s1 && !(W.onRoad(mx, mz) || W.hitsSolid(mx, mz, 0.3))) parts.push(['m' + side + ':' + stag, M4(q.x, 0, q.z, ry)]);
    const cur = { cx, cz, x: q.x, z: q.z };
    if (prev) { // 接觸線、吊線、吊弦
      const L = hyp(cur.cx - prev.cx, cur.cz - prev.cz), r2 = Math.atan2(cur.cx - prev.cx, cur.cz - prev.cz), Lm = hyp(cur.x - prev.x, cur.z - prev.z), rm = Math.atan2(cur.x - prev.x, cur.z - prev.z);
      parts.push(['wire', M4((cur.cx + prev.cx) / 2, CONTACT, (cur.cz + prev.cz) / 2, r2, 1, 1, L)]);
      parts.push(['mess', M4((cur.x + prev.x) / 2, MESS - 0.18, (cur.z + prev.z) / 2, rm, 1, 1, Lm)]);
      for (let k = 1; k < 6; k++) { const u = k / 6, sag = Math.sin(u * Math.PI) * 0.75, h = MESS - 0.18 - sag - CONTACT; parts.push(['drop', M4(prev.cx + (cur.cx - prev.cx) * u, CONTACT, prev.cz + (cur.cz - prev.cz) * u, r2, 1, h, 1)]); }
    }
    prev = cur;
  }
  return parts; // [種類, 矩陣]：畫在共用的 InstancedMesh 裡（catRefresh）
}
function catRefresh() { // 把附近每一段的電桿、電線填進共用的 InstancedMesh
  const I = GF.catIM, n = {}; for (const k in I) n[k] = 0;
  for (const parts of TR.cat.values()) for (const [k, m] of parts) { const im = I[k]; if (n[k] < im.instanceMatrix.count) im.setMatrixAt(n[k]++, m); }
  for (const k in I) { I[k].count = n[k]; I[k].instanceMatrix.needsUpdate = true; }
}
function catTick() {
  if (!GF.bogie) return; const cam = G.camera ? G.camera.position : G.player; let made = 0;
  TR.cat = TR.cat || new Map();
  for (const P of TR.paths) {
    const q = proj(P, cam.x, cam.z); if (q.dist > 600) { for (const k of [...TR.cat.keys()]) if (k.startsWith(P.id + ':')) { TR.cat.delete(k); TR.catDirty = true; } continue; }
    const ic = Math.floor((q.s - P.s0) / CH), n = Math.ceil((P.s1 - P.s0) / CH);
    for (let i = Math.max(0, ic - 3); i <= Math.min(n - 1, ic + 3); i++) { const k = P.id + ':' + i, mid = P.s0 + (i + 0.5) * CH, near = Math.abs(mid - q.s) < 420 && q.dist < 380; if (near && !TR.cat.has(k) && made < 1) { const t0 = performance.now(); TR.cat.set(k, buildCatChunk(P, i)); made++; TR.catDirty = true; const dt0 = performance.now() - t0; TR.prof.cat = Math.max(TR.prof.cat, dt0); (TR.prof.catL = TR.prof.catL || []).push(dt0); if (TR.prof.catL.length > 300) TR.prof.catL.shift(); } }
    for (const [k, m] of TR.cat) { if (!k.startsWith(P.id + ':')) continue; const i = +k.split(':')[1], mid = P.s0 + (i + 0.5) * CH; if (Math.abs(mid - q.s) > 560 || q.dist > 480) { TR.cat.delete(k); TR.catDirty = true; } }
  }
  if (TR.catDirty) { TR.catDirty = false; catRefresh(); }
}

/* ================= 主迴圈 ================= */
TR.update = function (dt) {
  if (!TR.ready || TR.off) return;
  const pr = TR.prof.parts, T0 = pr ? performance.now() : 0, mark = k => { if (pr) { const n = performance.now(); pr[k] = (pr[k] || 0) + n - mark.t; mark.t = n; } }; mark.t = T0;
  for (const t of TR.trains) stepTrain(t, dt, false); mark('step');
  updateXings(dt); mark('xing');
  if (GF.bogie) poseTrains(); mark('pose');
  for (const t of TR.trains) collide(t); mark('collide');
  if (TR.riding) placeRider();
  sounds(dt); mark('sound');
  TR.slowT = (TR.slowT || 0) - dt; if (TR.slowT <= 0) { TR.slowT = 0.25; catTick(); announce(); } mark('slow');
};
/* 開場：資料在載入時算好；模型等場景建好（標題畫面時）再做，玩的時候不會卡 */
/* 小地圖、大地圖上的火車位置（加在任務光點旁邊） */
{ const MS0 = G.missions; if (MS0 && MS0.blips) { const b0 = MS0.blips; MS0.blips = function () { const a = b0.apply(this, arguments); if (TR.ready) for (const t of TR.trains) if (t.mode !== 'off' && t.cars[1]) a.push({ x: t.cars[1].x, z: t.cars[1].z, color: '#33d6c8', r: 3.4, ch: '車', train: true }); return a; }; } }
TR._dbg = { buildXingGear, dropXingGear, buildCatChunk, stamp }; // 測試、量效能用
TR.pct = (a, q) => { if (!a || !a.length) return 0; const b = a.slice().sort((u, v) => u - v); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };
/* 路線變長（到桃園）之後，列車數跟著加，等車的時間才不會變久：大約每 7.3 公里一列，補在最空的地方 */
function moreTrains() {
  const [E, W1] = TR.paths, loop = E.L + W1.L, pos = t => t.pid === 0 ? t.s : E.L + t.s;
  for (let n = Math.round(loop / 7300); TR.trains.length < n;) {
    const a = TR.trains.map(pos).sort((p, q) => p - q); let gap = 0, g0 = 0; a.forEach((p, i) => { const d = (i + 1 < a.length ? a[i + 1] : a[0] + loop) - p; if (d > gap) { gap = d; g0 = p; } });
    let s = (g0 + gap / 2) % loop; const pid = s < E.L ? 0 : 1, P = TR.paths[pid]; if (pid) s -= E.L; mkTrain(pid, U.clamp(s, P.s0 + 200, P.s1 - 200));
  }
}
TR.start = function () {
  if (TR.ready) return true; if (!G.scene || !G.texLib) return false;
  if (!TR.paths.length && !TR.init0()) return false;
  const E0 = TR.paths[0].stops, W0 = TR.paths[1].stops;
  if (!TR.trains.length) { mkTrain(0, E0[0] ? E0[0].s - 700 : 1500); const wz = W0.find(q => q.st.id === 'zhongli') || W0[1]; mkTrain(1, wz ? wz.s - 2400 : 2000); moreTrains(); }
  TR.initGfx(); TR.ready = true; return true;
};
TR.init0();
{ const iv = setInterval(() => { try { if (TR.start()) clearInterval(iv); } catch (e) { clearInterval(iv); console.error(e); } }, 250); }
})();
