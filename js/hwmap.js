'use strict';
/* 地圖上的國道、快速道路：粗線（橘色加深色外框，畫在所有道路最上面）、路線編號的盾牌、交流道名稱、
   每個「從平面道路開上去」的匝道入口（點一下就導航過去）、小地圖邊緣指向最近入口的箭頭。
   全部從 W.roads／W.edges 算出來（不寫死座標）：地圖加大、加進國道 2、3 號和快速道路以後也適用（W.onRegion 時路網有變就重算）。 */
(function () {
const W = G.world; if (!W.ready || !W.hw) return;
const R = W.roads, J = W.junctions, ED = W.edges, HW = W.hw, NAMES = window.ZHONGLI_MAP.names;
const HM = G.hwmap = { entries: [], ics: [], C: { main: '#ff8a1f', five: '#ffb02e', exp: '#f0553f', ramp: '#ffd98a', edge: '#3a1600', green: '#0b7a3f' } };
const touch = () => !!(G.touch && G.touch.on);

/* ================= 路線：名稱 → 編號、地圖上的字、兩個方向往哪裡 ================= */
const RT = [ // ns：南北向的路，ew：東西向；up＝北上／東向，dn＝南下／西向
  [/五股楊梅|五楊/, { no: '1', kind: 'nat', key: '1h', name: '五楊高架', full: '國道1號 五楊高架', ax: 'ns', up: '桃園、台北', dn: '楊梅、新竹' }],
  [/中山高|國道\s*1|國道一/, { no: '1', kind: 'nat', key: '1', name: '國道1號', full: '國道1號', ax: 'ns', up: '桃園、台北', dn: '楊梅、新竹' }],
  [/桃園內環|桃園環線|國道\s*2|國道二|機場支線/, { no: '2', kind: 'nat', key: '2', name: '國道2號', full: '國道2號', ax: 'ew', up: '大湳、鶯歌', dn: '機場、大園' }],
  [/福爾摩沙|第二高速|國道\s*3|國道三/, { no: '3', kind: 'nat', key: '3', name: '國道3號', full: '國道3號', ax: 'ns', up: '大溪、台北', dn: '龍潭、新竹' }],
  [/觀音大溪|觀大/, { no: '66', kind: 'exp', key: '66', name: '台66線快速道路', full: '台66線快速道路', ax: 'ew', up: '平鎮、大溪', dn: '觀音' }],
  [/西部濱海|西濱/, { no: '61', kind: 'exp', key: '61', name: '台61線快速道路', full: '台61線快速道路', ax: 'ns', up: '竹圍、八里', dn: '觀音、新竹' }],
];
const rtC = new Map();
HM.route = function (r) {
  let t = rtC.get(r.n); if (t) return t; const nm = NAMES[r.n] || '';
  for (const [re, o] of RT) if (re.test(nm)) { t = o; break; }
  if (!t) { const m = /(台|國道)\D{0,2}(\d+)/.exec(nm) || (r.ref && /(台|國道)?\D{0,2}(\d+)/.exec(r.ref)), nat = r.c === 1; t = { no: m ? m[2] : '', kind: nat ? 'nat' : 'exp', key: nm || 'x', name: nm || (nat ? '高速公路' : '快速道路'), full: nm || (nat ? '高速公路' : '快速道路'), ax: 'ns', up: '', dn: '' }; }
  rtC.set(r.n, t); return t;
};
/* 主線從某一點往下游走 800 公尺，看整體往哪個方向 */
const okDir = (e, fwd) => !((e.o === 1 && !fwd) || (e.o === -1 && fwd));
function heading(e, fwd) {
  const a = W.edgePt(e, fwd ? 0 : e.len, 0); let b = W.edgePt(e, fwd ? e.len : 0, 0), L = e.len, q = fwd ? e.b : e.a; if (L > 1500) b = W.edgePt(e, fwd ? 1500 : L - 1500, 0);
  for (let hop = 0; hop < 12 && L < 800; hop++) { let nx = null; for (const id of J[q].e || []) { const o = ED[id], f = o.a === q; if (o.mw === 1 && okDir(o, f) && o !== e) { nx = [o, f]; break; } } if (!nx) break; e = nx[0]; fwd = nx[1]; L += e.len; q = fwd ? e.b : e.a; b = W.edgePt(e, fwd ? Math.min(e.len, 1500) : Math.max(0, e.len - 1500), 0); }
  return [b.x - a.x, b.z - a.z];
}
function dirOf(e, fwd) { const t = HM.route(R[e.ri]), [dx, dz] = heading(e, fwd), up = t.ax === 'ew' ? dx > 0 : dx - dz > 0; return { rt: t, dir: t.ax === 'ew' ? (up ? '東向' : '西向') : up ? '北上' : '南下', to: up ? t.up : t.dn }; }

/* ================= 匝道入口、交流道 ================= */
/* 從一個地面路口沿著國道網路（照單行方向）走，會先碰到哪些主線 */
function reach(e0, f0) {
  const out = [], seen = new Set([f0 ? e0.a : e0.b]), st = [[f0 ? e0.b : e0.a, e0.len, [[e0, f0]]]]; if (e0.mw === 1) return [{ e: e0, fwd: f0, len: 0, via: [] }];
  while (st.length) { st.sort((a, b) => a[1] - b[1]); const [q, L, via] = st.shift(); if (seen.has(q)) continue; seen.add(q);
    for (const id of J[q].e || []) { const e = ED[id]; if (!e.mw) continue; const f = e.a === q; if (!okDir(e, f)) continue; if (e.mw === 1) out.push({ e, fwd: f, len: L, via }); else st.push([f ? e.b : e.a, L + e.len, via.concat([[e, f]])]); } }
  return out;
}
/* 開車到得了的地方：地面路網最大的那一塊，而且照單行道從市區開得過去（只能從國道進去的服務區不算） */
function mainland() {
  const comp = new Int32Array(J.length).fill(-1); let best = -1, bn = 0, nc = 0;
  for (let s = 0; s < J.length; s++) { if (comp[s] >= 0 || !J[s].gnd || !J[s].e) continue; const st = [s]; comp[s] = nc; let n = 0; while (st.length) { const q = st.pop(); n++; for (const id of J[q].e) { const e = ED[id]; if (e.mw || e.c > 9) continue; const t = e.a === q ? e.b : e.a; if (comp[t] < 0) { comp[t] = nc; st.push(t); } } } if (n > bn) { bn = n; best = nc; } nc++; }
  const main = []; for (let q = 0; q < J.length; q++) if (comp[q] === best) main.push(q); main.sort((a, b) => J[a].maxc - J[b].maxc);
  for (let k = 0; k < Math.min(40, main.length); k++) { const seen = new Uint8Array(J.length), st = [main[k]]; let n = 1; seen[main[k]] = 1; while (st.length) { const q = st.pop(); for (const id of J[q].e) { const e = ED[id]; if (e.mw || e.c > 9) continue; const f = e.a === q, t = f ? e.b : e.a; if (!okDir(e, f) || seen[t]) continue; seen[t] = 1; n++; st.push(t); } } if (n > main.length * 0.6) return q => !!seen[q]; }
  return q => comp[q] === best;
}
const places = () => { const M = window.ZHONGLI_MAP, a = []; for (const q of M.pois || []) if (/服務區|休息站|交流道$/.test(q.name || '')) a.push([q.name, q.x, q.z]); return a; };
HM.build = function () {
  const isMain = mainland(), PL = places(), raw = []; HM.nR = R.length; HM.nE = ED.length;
  // 匝道的名字：自己的名字、相連的匝道、附近的服務區
  const rampName = new Map(); const ramps = R.map((r, ri) => [r, ri]).filter(([r]) => r.c <= 2 && r.k);
  for (const [r, ri] of ramps) { const nm = NAMES[r.n] || ''; if (/交流道|系統|服務區|匝道/.test(nm)) rampName.set(ri, nm); }
  for (const [r, ri] of ramps) if (!rampName.has(ri)) { const m = Math.floor(r.p.length / 4) * 2, x = r.p[m], z = r.p[m + 1]; let b = null, bd = 450; for (const q of PL) { const d = U.dist(x, z, q[1], q[2]); if (d < bd) { bd = d; b = q[0]; } }
    if (!b) { bd = 700; for (const [o, oi] of ramps) { const nm = NAMES[o.n] || ''; if (!/交流道|系統/.test(nm)) continue; const k = Math.floor(o.p.length / 4) * 2, d = U.dist(x, z, o.p[k], o.p[k + 1]); if (d < bd) { bd = d; b = nm; } } } if (b) rampName.set(ri, b); }
  for (let q = 0; q < J.length; q++) {
    if (!J[q].gnd || !J[q].e || !isMain(q)) continue;
    for (const id of J[q].e) {
      const e = ED[id]; if (!e.mw) continue; const f = e.a === q; if (!okDir(e, f)) continue;
      if (e.mw === 1 && J[q].e.some(k => { const o = ED[k]; return o !== e && o.mw === 1 && okDir(o, o.b === q); })) continue; // 平面的快速道路中間的路口，不是入口
      const got = reach(e, f); if (!got.length) continue;
      const dirs = []; for (const g of got) { const d = dirOf(g.e, g.fwd); if (!dirs.some(o => o.rt.key === d.rt.key && o.dir === d.dir)) dirs.push(Object.assign(d, { len: g.len, ri: g.e.ri, e: g.e, fwd: g.fwd, via: g.via })); }
      let in0 = Math.min(14, e.len * 0.4); for (let k = 0; k < 12; k++) { const s = in0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 2; if (s < 3 || s > e.len * 0.7) continue; const t = W.edgePt(e, f ? s : e.len - s, 0), ne = W.nearestEdge(t.x, t.z, 20); if (ne && ne.e === e) { in0 = s; break; } } /* 匝道貼著平面道路分出去時，前後挪一點，導航的終點才會落在匝道上 */
      const a = W.edgePt(e, f ? in0 : e.len - in0, 0), L = got.reduce((m, g) => Math.min(m, g.len), 1e9);
      raw.push({ j: q, e, fwd: f, ri: e.ri, x: a.x, z: a.z, y: W.edgeY(e, f ? in0 : e.len - in0), jx: J[q].x, jz: J[q].z, yaw: Math.atan2(f ? a.dx : -a.dx, f ? a.dz : -a.dz), ic: rampName.get(e.ri) || dirs[0].rt.name, dirs, len: L, sig: dirs.map(d => d.rt.key + d.dir).sort().join('|') });
    }
  }
  // 同一個方向、靠在一起的入口只留最短的那個（服務區裡岔來岔去的小路算一個）
  raw.sort((a, b) => a.len - b.len); HM.entries = [];
  for (const q of raw) { const lim = /服務區|休息站/.test(q.ic) ? 400 : 110; if (!HM.entries.some(o => o.ic === q.ic && o.sig === q.sig && U.dist(o.jx, o.jz, q.jx, q.jz) < lim)) HM.entries.push(q); }
  for (const q of HM.entries) { const D = []; for (const d of q.dirs) if (!D.includes(d.dir)) D.push(d.dir); q.dir = D.join('、'); q.label = D.length > 1 ? '兩方向' : D[0]; q.full = q.ic + '入口（' + q.dirs[0].rt.full + ' ' + q.dir + '）'; q.to = q.dirs.length === 1 ? q.dirs[0].to : ''; q.id = Math.round(q.jx) + '_' + Math.round(q.jz) + '_' + q.ri; }
  // 交流道名稱放在所有匝道的中間（有入口的靠近入口）
  const IC = new Map(); for (const [ri, nm] of rampName) { const r = R[ri]; let a = IC.get(nm); if (!a) IC.set(nm, a = { name: nm, x: 0, z: 0, w: 0 }); for (let i = 0; i < r.p.length; i += 6) { a.x += r.p[i]; a.z += r.p[i + 1]; a.w++; } }
  for (const q of HM.entries) { const a = IC.get(q.ic); if (a) { a.x += q.jx * 30; a.z += q.jz * 30; a.w += 30; a.n = (a.n || 0) + 1; } }
  HM.ics = [...IC.values()].map(a => ({ name: a.name, x: a.x / a.w, z: a.z / a.w, n: a.n || 0 }));
  // 現場的綠色方向牌：入口還沒有牌子的補一面（cityb.js 產生區塊時照 HW.signs 立牌）
  for (const q of HM.entries) if (q.fwd && !HW.signs.some(s => s.ri === q.ri && s.kind === 'post')) HW.signs.push({ ri: q.ri, s: Math.min(R[q.ri].len[q.e.i0] + 10, R[q.ri].len[R[q.ri].len.length - 1] * 0.5), kind: 'post', t1: q.dirs[0].rt.full.replace(' ', '　') + (q.dirs.length === 1 && q.dirs[0].rt.key.length < 2 ? '　' + q.dirs[0].dir : ''), t2: q.dirs.length === 1 ? q.dirs[0].to.replace('、', '　') : q.dir.replace('、', '　') });
  HM.paths = null;
};
HM.build(); W.onRegion.push(() => { if (HM.nR !== R.length || HM.nE !== ED.length) HM.build(); }); // 分區載入房子、土地時也會叫到這裡：路網沒變就不重算
/* 從入口沿匝道開到主線（再往前 over 公尺）的路徑點，每 step 公尺一個：測試、沿路的提示用 */
HM.track = function (d, step, over) { const out = []; const add = (e, f, L) => { for (let s = 0; s < L; s += step) { const q = W.edgePt(e, f ? s : e.len - s, 0); out.push([q.x, q.z, W.edgeY(e, f ? s : e.len - s)]); } }; for (const [e, f] of d.via) add(e, f, e.len); add(d.e, d.fwd, Math.min(d.e.len, over || 60)); return out; };
HM.nearest = function (x, z) { let b = null, bd = 1e18; for (const q of HM.entries) { const d = U.dist(x, z, q.x, q.z); if (d < bd) { bd = d; b = q; } } return b ? { q: b, d: bd } : null; };
/* 設成導航點 */
HM.go = function (q) { G.waypoint = { x: q.x, z: q.z, name: q.full, hw: q, msg: '到匝道口了：沿著匝道開上去就是' + q.dirs[0].rt.full + '　' + q.dir + (q.to ? '（往' + q.to + '）' : '') }; UI.sub('導航到【' + q.ic + '】匝道入口：' + q.dirs[0].rt.full + '　' + q.dir + (q.to ? '（往' + q.to + '）' : ''), 5); return G.waypoint; };
if (G.marks) G.marks.extra.push(() => { const w = G.waypoint; return w && w.hw ? { key: w.hw, x: w.hw.x, z: w.hw.z, y: w.hw.y, h: 1.6, kind: G.marks.ROAD, icon: 'hw', main: true } : null; }); // 導航到入口時，現場也有一根綠色光柱

/* ================= 畫線 ================= */
function paths() {
  if (HM.paths && HM.nR === R.length) return HM.paths; if (HM.nR !== R.length) HM.build();
  const a = []; R.forEach((r, ri) => { if (r.c > 2) return; const p = new Path2D(), q = r.p; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; p.moveTo(q[0], q[1]); for (let k = 0; k < q.length; k += 2) { if (k) p.lineTo(q[k], q[k + 1]); x0 = Math.min(x0, q[k]); x1 = Math.max(x1, q[k]); z0 = Math.min(z0, q[k + 1]); z1 = Math.max(z1, q[k + 1]); }
    const t = r.k ? null : HM.route(r); a.push({ p, ri, ramp: !!r.k, w: r.w, bb: [x0, z0, x1, z1], col: r.k ? HM.C.ramp : t.kind === 'exp' ? HM.C.exp : t.key === '1h' ? HM.C.five : HM.C.main, o: r.k ? 0 : t.key === '1h' ? 1 : t.kind === 'exp' ? 2 : 3 }); });
  a.sort((u, v) => u.o - v.o); return (HM.paths = a);
}
/* ctx 上畫國道：外框一層、顏色一層，最寬到實際路寬，最細也看得清楚。o：{ sc 每公尺幾像素, x0,z0,x1,z1 看得到的範圍, min 主線最細, rmin 匝道最細 } */
HM.lines = function (c, toPx, o) {
  const L = paths().filter(q => q.bb[2] > o.x0 && q.bb[0] < o.x1 && q.bb[3] > o.z0 && q.bb[1] < o.z1), z = toPx(0, 0), sc = o.sc; HM.drawn = L.length; if (!L.length) return 0;
  c.save(); c.transform(sc, 0, 0, sc, z[0], z[1]); c.lineCap = 'round'; c.lineJoin = 'round';
  const wd = q => Math.max(q.ramp ? o.rmin : o.min, q.w * sc * (q.ramp ? 0.85 : 0.95));
  for (const ramp of [true, false]) { // 匝道在下、主線在上
    c.strokeStyle = HM.C.edge; for (const q of L) if (q.ramp === ramp) { c.lineWidth = (wd(q) + (ramp ? 2.4 : 3.4)) / sc; c.stroke(q.p); }
    for (const q of L) if (q.ramp === ramp) { c.strokeStyle = q.col; c.lineWidth = wd(q) / sc; c.stroke(q.p); }
  }
  if (sc > 0.45) { c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.2 / sc; c.lineCap = 'butt'; c.setLineDash([9 / sc, 9 / sc]); for (const q of L) if (!q.ramp && q.w * sc > 6) c.stroke(q.p); c.setLineDash([]); } // 放大時中間加白色虛線
  c.restore(); return L.length;
};

/* ================= 圖示 ================= */
/* 匝道入口：綠底白框，白色的「主線＋岔上去的匝道」箭頭 */
HM.icon = function (c, X, Y, r, hot) {
  c.save(); c.translate(X, Y); c.beginPath(); c.arc(0, 0, r, 0, 7); c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = r * 0.5; c.stroke(); c.strokeStyle = hot ? '#ffe14d' : '#fff'; c.lineWidth = r * 0.26; c.stroke(); c.fillStyle = HM.C.green; c.fill();
  const s = r / 11; c.scale(s, s); c.strokeStyle = c.fillStyle = '#fff'; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 2.3; c.beginPath(); c.moveTo(2.8, 6.6); c.lineTo(2.8, -3); c.stroke(); c.beginPath(); c.moveTo(-4.2, 6.6); c.quadraticCurveTo(-3.9, 2.2, 2, 0.4); c.stroke(); c.beginPath(); c.moveTo(2.8, -7.8); c.lineTo(6.6, -2); c.lineTo(-1, -2); c.closePath(); c.fill();
  c.restore();
};
/* 路線編號的盾牌：國道是梅花形（白底綠邊黑字），快速道路是紅色盾形 */
HM.shield = function (c, X, Y, r, t) {
  c.save(); c.translate(X, Y); c.lineJoin = 'round';
  if (t.kind === 'nat') { const pet = k => { c.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.4; c.moveTo(Math.cos(a) * r * 0.5 + r * k, Math.sin(a) * r * 0.5); c.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * k, 0, 7); } c.fill(); };
    c.fillStyle = 'rgba(0,0,0,.85)'; pet(0.68); c.fillStyle = '#0b8a45'; pet(0.58); c.fillStyle = '#fff'; pet(0.42); c.beginPath(); c.arc(0, 0, r * 0.62, 0, 7); c.fill(); c.fillStyle = '#111'; }
  else { c.beginPath(); c.moveTo(-r * 0.85, -r * 0.8); c.lineTo(r * 0.85, -r * 0.8); c.quadraticCurveTo(r * 1.05, r * 0.45, 0, r); c.quadraticCurveTo(-r * 1.05, r * 0.45, -r * 0.85, -r * 0.8); c.closePath(); c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = r * 0.5; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = r * 0.24; c.stroke(); c.fillStyle = '#c8202a'; c.fill(); c.fillStyle = '#fff'; }
  c.font = '900 ' + Math.round(r * (t.no.length > 1 ? 0.95 : 1.2)) + 'px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.no || '快', 0, r * (t.kind === 'nat' ? 0.05 : -0.05)); c.restore();
};

/* ================= 小地圖 ================= */
HM.mini = function (c, toPx, S, sc) {
  const p = G.player, H = S / 2, k = touch() ? 1.4 : 1, Rm = H / sc; HM.miniInfo = { lines: 0, icons: 0, arrow: null };
  HM.miniInfo.lines = HM.lines(c, toPx, { sc, x0: p.x - Rm, z0: p.z - Rm, x1: p.x + Rm, z1: p.z + Rm, min: 6 * k, rmin: 3.4 * k });
};
HM.miniIcons = function (c, toPx, S) {
  const p = G.player, H = S / 2, k = touch() ? 1.4 : 1, I = HM.miniInfo || (HM.miniInfo = {}); I.icons = 0; I.arrow = null;
  for (const q of HM.entries) { const t = toPx(q.x, q.z); if (Math.hypot(t[0] - H, t[1] - H) > H - 9 * k) continue; I.icons++; HM.icon(c, t[0], t[1], 8.5 * k, G.waypoint && G.waypoint.hw === q); }
  if (I.icons || p.y > 3.5 || (G.waypoint && G.waypoint.hw) || !G.marks) return; // 看得到入口、已經在國道上、正在導航過去：不用箭頭
  const n = HM.nearest(p.x, p.z); if (!n) return; const e = G.marks.edge(c, toPx, S, n.q.x, n.q.z, 8.5 * k + 8); if (!e.out) return;
  const r = 8.5 * k, lim = H - r - 8, L = G.marks.plan(toPx, S).filter(m => m.e.out), free = (x, y) => L.every(m => Math.hypot(m.e.X - x, m.e.Y - y) >= m.r + r + 3); // 同一個方向已經有任務的人：沿著邊上往旁邊挪一點，箭頭方向不變
  if (!free(e.X, e.Y)) { let ok = false; for (let i = 1; i <= 10 && !ok; i++) for (const s of [1, -1]) { const a = e.a + s * i * 0.07, x = H + Math.cos(a) * lim, y = H + Math.sin(a) * lim; if (free(x, y)) { e.X = x; e.Y = y; ok = true; break; } } }
  c.save(); c.translate(e.X, e.Y); c.rotate(e.a); c.beginPath(); c.moveTo(r + 7.5, 0); c.lineTo(r - 2, -6.5); c.lineTo(r - 2, 6.5); c.closePath(); c.fillStyle = HM.C.main; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 2; c.stroke(); c.fill(); c.restore();
  HM.icon(c, e.X, e.Y, r); G.marks.tag(e, r, G.marks.dist(n.d), '#ffc27a', 1); I.arrow = { id: n.q.id, d: n.d, X: e.X, Y: e.Y };
};

/* ================= 大地圖 ================= */
/* 沿著一條路線找一個看得到、不會蓋到別人的地方放盾牌。畫面上同一條路線每隔一段放一個 */
/* 入口圖示（靠太近的合成一個，字寫在一起）：先算好位置、佔住地方，別的名字才不會寫在上面 */
HM.prep = function (toPx, o) {
  const S = o.S, k = o.fs || 1, v = o.sc, P = []; for (const q of HM.entries) { const t = toPx(q.x, q.z); if (t[0] < -8 || t[1] < -8 || t[0] > S + 8 || t[1] > S + 8 || (o.under && o.under(t[0], t[1]))) continue; const r = (v < 0.12 ? 8 : 10.5) * k, g = P.find(a => Math.hypot(a.X - t[0], a.Y - t[1]) < r * (v < 0.12 ? 2.1 : 1.8)); if (g) { g.qs.push(q); continue; } P.push({ X: t[0], Y: t[1], r, qs: [q] }); }
  for (const a of P) o.occ.push([a.X - a.r - 2, a.Y - a.r - 2, a.r * 2 + 4, a.r * 2 + 4]); return (o.ents = P);
};
HM.labels = function (c, toPx, o) {
  const S = o.S, k = o.fs || 1, v = o.sc, I = HM.bigInfo = { shields: [], ics: [], icons: [], entries: 0, far: null }, P = o.ents || HM.prep(toPx, o); for (const a of P) I.entries += a.qs.length;
  I.icons = P; if (!P.length) farSign(c, toPx, o, I);
  // 交流道名稱（綠底白字，像路上的牌子）。縮到手機看得到整個五區的時候只留圖示；縮小時放不下的就不寫，不要硬疊上去
  if (!o.far) for (const q of HM.ics) { if (!q.n && v < 0.3) continue; const t = toPx(q.x, q.z); if (t[0] < 0 || t[1] < 0 || t[0] > S || t[1] > S) continue; const l = UI.mapLabel(c, o, t[0], t[1], (v < 0.2 ? 12 : 30) * k, q.name, { size: 13.5 * k, color: '#fff', bg: '#0b6b38', border: '#fff', wide: q.n > 0, must: q.n > 0 && v >= (k > 1.3 ? 0.2 : 0.12) }); if (l) I.ics.push({ name: q.name, r: l }); }
  for (const a of P) HM.icon(c, a.X, a.Y, a.r, G.waypoint && a.qs.includes(G.waypoint.hw));
  if (v >= 0.1) for (const a of P) { const D = []; for (const q of a.qs) for (const d of q.dir.split('、')) if (!D.includes(d)) D.push(d); UI.mapLabel(c, o, a.X, a.Y, a.r + 3, D.join('、') + '入口', { size: 11.5 * k, color: '#0b3d20', bg: '#d8ffe6', border: '#0b7a3f' }); }
  // 盾牌＋路線名稱：沿著線每 20 公尺一個候選點，挑離其他盾牌夠遠、沒有壓到字的
  const by = new Map(); for (const q of paths()) if (!q.ramp) { const t = HM.route(R[q.ri]); if (!by.has(t.key)) by.set(t.key, [t, []]); by.get(t.key)[1].push(q); }
  const put = [], keys = [...by.values()].sort((a, b) => a[0].key.length - b[0].key.length), gap = 300 * Math.sqrt(k);
  for (const [t, L] of keys) { const cand = []; for (const q of L) { if (q.bb[2] < o.x0 || q.bb[0] > o.x1 || q.bb[3] < o.z0 || q.bb[1] > o.z1) continue; const p = R[q.ri].p; let lx = -1e9, ly = 0; for (let i = 0; i < p.length; i += 2) { const s = toPx(p[i], p[i + 1]); if (s[0] < 50 || s[1] < 34 || s[0] > S - 50 || s[1] > S - 50 || Math.hypot(s[0] - lx, s[1] - ly) < 24) continue; lx = s[0]; ly = s[1]; cand.push(s); } }
    let n = 0; const mid = S / 2; cand.sort((a, b) => Math.hypot(a[0] - mid, a[1] - mid) - Math.hypot(b[0] - mid, b[1] - mid));
    for (const s of cand) { if (n >= (o.far ? 2 : 4)) break; if (put.some(q => Math.hypot(q[0] - s[0], q[1] - s[1]) < (q[2] === t.key ? gap : 64 * k))) continue;
      const r = 13 * k, size = 13 * k; c.font = '900 ' + size + 'px ' + W.FONT; const w = o.far ? r * 2 : r * 2 + c.measureText(t.name).width + 10 * k, h = r * 2, x = s[0] - r, y = s[1] - r; if (x + w > S - 4 || UI.mapHit(o.occ, x, y, w, h)) continue;
      o.occ.push([x, y, w, h]); put.push([s[0], s[1], t.key]); n++; I.shields.push({ name: t.name, X: s[0], Y: s[1] });
      if (o.far) { HM.shield(c, s[0], s[1], r, t); c.textAlign = 'center'; continue; } /* 縮到很小：只留盾牌和號碼 */
      const x1 = s[0] + r * 0.5, w1 = w - r * 1.5, y1 = s[1] - 9.5 * k; c.fillStyle = 'rgba(30,12,0,.9)'; c.fillRect(x1, y1, w1, 19 * k); c.strokeStyle = t.kind === 'exp' ? HM.C.exp : t.key === '1h' ? HM.C.five : HM.C.main; c.lineWidth = 1.6 * k; c.strokeRect(x1, y1, w1, 19 * k);
      c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(t.name, s[0] + r + 3 * k, s[1] + 1); HM.shield(c, s[0], s[1], r, t); c.textAlign = 'center'; } }
};
/* 這個畫面裡一個入口都沒有（剛打開地圖、拉到別的地方）：邊上放一個箭頭指向最近的入口，寫路名和距離，點下去就導航過去 */
function farSign(c, toPx, o, I) {
  const S = o.S, k = o.fs || 1, H = S / 2, n = HM.nearest((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2), p = G.player; if (!n) return;
  const t = toPx(n.q.x, n.q.z), dx = t[0] - H, dy = t[1] - H, r = 13 * k, pad = r + 15 * k, a = Math.atan2(dy, dx), m = Math.min((H - pad) / Math.max(1e-3, Math.abs(dx)), (dy > 0 ? H - pad - 26 : H - pad) / Math.max(1e-3, Math.abs(dy))); let X = H + dx * m, Y = H + dy * m;
  const side = H - pad - Math.abs(X - H) < 1, free = (x, y) => !UI.mapHit(o.occ, x - r - 12 * k, y - r - 12 * k, 2 * r + 24 * k, 2 * r + 24 * k); // 壓到別的圖示就沿著邊挪開
  for (const s of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) { const x = side ? X : U.clamp(X + s * 26 * k, pad, S - pad), y = side ? U.clamp(Y + s * 26 * k, pad, S - pad - 26) : Y; if (free(x, y)) { X = x; Y = y; break; } }
  o.occ.push([X - r - 12 * k, Y - r - 12 * k, 2 * r + 24 * k, 2 * r + 24 * k]);
  c.save(); c.translate(X, Y); c.rotate(a); c.lineJoin = 'round'; c.beginPath(); c.moveTo(r + 12 * k, 0); c.lineTo(r - 1 * k, -10 * k); c.lineTo(r - 1 * k, 10 * k); c.closePath(); c.fillStyle = HM.C.main; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 3 * k; c.stroke(); c.fill(); c.restore();
  HM.icon(c, X, Y, r, G.waypoint && G.waypoint.hw === n.q);
  const lab = UI.mapLabel(c, o, X, Y, r + 12 * k, (n.q.dirs[0].rt.kind === 'nat' ? '國道入口' : '快速道路入口') + '（' + n.q.dirs[0].rt.name + '）' + G.marks.dist(U.dist(p.x, p.z, n.q.x, n.q.z)), { size: 13.5 * k, color: '#fff', bg: '#0b6b38', border: '#fff', must: true });
  I.far = { X, Y, r, q: n.q, lab };
}
/* 大地圖點在哪一個入口上（一個圖示代表好幾個入口時，選最近的） */
HM.hit = function (X, Y, wx, wz, fs) { const I = HM.bigInfo; if (!I) return null; const F = I.far; if (F && (Math.hypot(F.X - X, F.Y - Y) < F.r + 12 * (fs || 1) || UI.mapHit([F.lab], X - 2, Y - 2, 4, 4))) return F.q; let b = null, bd = 1e9; for (const a of I.icons) { const d = Math.hypot(a.X - X, a.Y - Y); if (d < a.r + 7 * (fs || 1) && d < bd) { bd = d; b = a; } } if (!b) return null; return b.qs.slice().sort((u, v) => U.dist(u.x, u.z, wx, wz) - U.dist(v.x, v.z, wx, wz))[0]; };
/* 點在國道的線上（不是平面道路）：要從匝道口才上得去，改成最近的入口。人已經在國道上就照原本的 */
HM.onLine = function (x, z) { if (G.player.y > 3.5) return null; const a = W.nearestEdge(x, z, 14, e => e.mw === 1, 'any'); if (!a || a.d > a.e.w / 2 + 2) return null; const b = W.nearestEdge(x, z, 14, e => !e.mw); if (b && b.d < b.e.w / 2 + 1) return null; const n = HM.nearest(x, z); return n && n.q; };
})();
