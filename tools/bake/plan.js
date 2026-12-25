/* 細緻地標的「平面圖」：遊戲一開始就要知道、不能等模型下載好的小資料（幾 KB）。
   ・範圍：這塊地原本的房子、樹、路燈、電線桿、路邊停車都不要放進來（2 公尺一格，存成一串字）
   ・房子的輪廓和高度：地圖上畫、怪物和警察知道這裡有房子
   ・門：每一棟都進得去（js/lootdoor.js）；哪一扇門是哪一棟
   ・車、機車、椅子的位置
   寫成 assets/<名字>/plan.js，用 <script> 在 city.js 前面載入。座標都是地標自己的（x、z 公尺）。 */
const fs = require('fs'), path = require('path');
const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
const pip = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const dseg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz; let t = l > 1e-9 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
const dpoly = (p, x, z) => { if (pip(p, x, z)) return 0; let d = 1e9; for (let i = 0; i < p.length; i++) d = Math.min(d, dseg(x, z, p[i], p[(i + 1) % p.length])); return d; };
/* 把模型投影到地上，2 公尺一格；o.grow：往外多留幾格；o.skip：這些段不算（很遠的背景山） */
function foot(K, o) {
  const D = 2, P = K.p, nT = K.t.length / 3, S = new Set(), skip = new Set(o.skip || []), top = o.top || 14;
  for (let i = 0; i < nT; i++) {
    const c = K.tc[i]; if ((c !== 0 && c !== 8 && c !== 2) || skip.has(K.tk[i])) continue; const v = [0, 1, 2].map(q => { const a = K.t[i * 3 + q] * 3; return [P[a], P[a + 2], P[a + 1]]; }); if (Math.min(v[0][2], v[1][2], v[2][2]) > top) continue;
    const x0 = Math.min(v[0][0], v[1][0], v[2][0]), x1 = Math.max(v[0][0], v[1][0], v[2][0]), z0 = Math.min(v[0][1], v[1][1], v[2][1]), z1 = Math.max(v[0][1], v[1][1], v[2][1]);
    const thin = Math.abs((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) < 0.02;
    for (let a = Math.floor(x0 / D); a <= Math.floor(x1 / D); a++) for (let b = Math.floor(z0 / D); b <= Math.floor(z1 / D); b++) { const k = a * 4096 + b; if (S.has(k)) continue; const cx = (a + 0.5) * D, cz = (b + 0.5) * D; if (x1 - x0 < D * 1.5 && z1 - z0 < D * 1.5 || (thin ? Math.min(dseg(cx, cz, v[0], v[1]), dseg(cx, cz, v[1], v[2]), dseg(cx, cz, v[0], v[2])) : dpoly(v, cx, cz)) < D * 0.72) S.add(k); }
  }
  for (const s of K.solids) { const p = s.p; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } for (let a = Math.floor(x0 / D); a <= Math.floor(x1 / D); a++) for (let b = Math.floor(z0 / D); b <= Math.floor(z1 / D); b++) if (dpoly(p, (a + 0.5) * D, (b + 0.5) * D) < D * 0.72) S.add(a * 4096 + b); }
  for (const p of o.clear || []) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } for (let a = Math.floor(x0 / D); a <= Math.floor(x1 / D); a++) for (let b = Math.floor(z0 / D); b <= Math.floor(z1 / D); b++) if (pip(p, (a + 0.5) * D, (b + 0.5) * D)) S.add(a * 4096 + b); }
  let i0 = 1e9, j0 = 1e9, i1 = -1e9, j1 = -1e9; const L = [...S].map(k => { const b = ((k % 4096) + 4096 + 2048) % 4096 - 2048, a = (k - b) / 4096; i0 = Math.min(i0, a); i1 = Math.max(i1, a); j0 = Math.min(j0, b); j1 = Math.max(j1, b); return [a, b]; });
  const g = o.grow === undefined ? 1 : o.grow; i0 -= g; j0 -= g; i1 += g; j1 += g; const w = i1 - i0 + 1, h = j1 - j0 + 1, B = new Uint8Array(w * h); for (const [a, b] of L) B[(b - j0) * w + a - i0] = 1;
  const G = Uint8Array.from(B); for (let r = 0; r < g; r++) { const C = Uint8Array.from(G); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!C[j * w + i]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + a, Jj = j + b; if (I >= 0 && Jj >= 0 && I < w && Jj < h && C[Jj * w + I]) { G[j * w + i] = 1; break; } } }
  /* 被整圈圍住的小洞補起來（中庭、兩棟房子中間） */
  const out = new Uint8Array(w * h), q = []; for (let i = 0; i < w; i++) q.push(i, (h - 1) * w + i); for (let j = 0; j < h; j++) q.push(j * w, j * w + w - 1); while (q.length) { const c = q.pop(); if (out[c] || G[c]) continue; out[c] = 1; const i = c % w, j = (c - i) / w; if (i) q.push(c - 1); if (i < w - 1) q.push(c + 1); if (j) q.push(c - w); if (j < h - 1) q.push(c + w); } let n = 0; for (let k = 0; k < w * h; k++) { if (!out[k]) G[k] = 1; n += G[k]; }
  let s = '', run = 0, cur = 0; for (let k = 0; k <= w * h; k++) { const v = k < w * h ? G[k] : 2; if (v === cur) { run++; continue; } s += (s ? ' ' : '') + run.toString(36); run = 1; cur = v; } // 輪流記「幾格沒有、幾格有」
  return { d: D, x0: i0 * D, z0: j0 * D, w, h, s, m2: n * D * D, G };
}
/* 比地面低的地方（水池、水溝）：遊戲原本的地板要在這裡挖洞，不然會蓋住。半公尺一格，一排一排合成長條 [x0, z0, x1, z1] */
function low(K) {
  const D = 0.5, P = K.p, S = new Set(); for (let i = 0; i < K.t.length / 3; i++) { if (K.tc[i] !== 0 && K.tc[i] !== 8) continue; const v = [0, 1, 2].map(q => { const a = K.t[i * 3 + q] * 3; return [P[a], P[a + 2], P[a + 1]]; }); if (Math.max(v[0][2], v[1][2], v[2][2]) > -0.07) continue; const xs = v.map(q => q[0]), zs = v.map(q => q[1]); if (Math.abs((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) < 0.01) continue; for (let a = Math.floor(Math.min(...xs) / D); a <= Math.floor(Math.max(...xs) / D); a++) for (let b = Math.floor(Math.min(...zs) / D); b <= Math.floor(Math.max(...zs) / D); b++) if (dpoly(v, (a + 0.5) * D, (b + 0.5) * D) < D * 0.3) S.add(a + ',' + b); }
  const C = [...S].map(k => k.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]), R = []; for (const [a, b] of C) { const l = R[R.length - 1]; if (l && l[1] === b && l[2] === a) l[2]++; else R.push([a, b, a + 1]); } const M = []; for (const r of R) { const m = M.find(q => q[0] === r[0] && q[2] === r[2] && q[3] === r[1]); if (m) m[3]++; else M.push([r[0], r[1], r[2], r[1] + 1]); } return M.map(r => r.map(v => v * D));
}
module.exports = function plan(K, name, o) {
  o = o || {}; const r2 = v => Math.round(v * 100) / 100, F = foot(K, o), HS = []; for (const s of K.solids) { const a = Math.abs(area(s.p)); if (o.houses !== false && s.h >= 2.4 && a >= 5 && (s.y0 || 0) < 0.6) HS.push({ h: r2(Math.max(s.h, 3)), p: s.p.map(q => q.map(r2)), a }); }
  for (const q of o.hs || []) HS.push({ h: q[0], p: q[1].map(v => v.map(r2)), a: Math.abs(area(q[1])) }); const used = new Map(), doors = (K.marks.door || []).map(m => { const n = [Math.sin(m.yaw), Math.cos(m.yaw)], x = m.p[0], z = m.p[2]; let best = -1, bs = 1e9; HS.forEach((q, i) => { const d = dpoly(q.p, x - n[0] * 0.9, z - n[1] * 0.9); if (d > 2.2) return; const sc = d * 3 - Math.min(60, q.a) * 0.05; if (sc < bs) { bs = sc; best = i; } });
    if (best < 0) { const t = [n[1], -n[0]], c = (u, v) => [r2(x + t[0] * u - n[0] * v), r2(z + t[1] * u - n[1] * v)]; HS.push({ h: 3.2, p: [c(-2.4, 0.6), c(2.4, 0.6), c(2.4, 7), c(-2.4, 7)], a: 30, fake: 1 }); best = HS.length - 1; } used.set(best, (used.get(best) || 0) + 1); const q = [r2(x), r2(m.p[1]), r2(z), Math.round(m.yaw * 1000) / 1000, best]; const e = m.o || {}; if (e.kind || e.nm || e.st) q.push(e); return q; });
  const J = { foot: { d: F.d, x0: F.x0, z0: F.z0, w: F.w, h: F.h, s: F.s }, houses: HS.map(q => q.fake ? [q.h, q.p.flat(), 1] : [q.h, q.p.flat()]), doors }; const lw = o.low === false ? [] : low(K); if (lw.length) J.low = lw; for (const k of ['scooter', 'car', 'truck', 'taxi']) if (K.marks[k]) J[k] = K.marks[k].map(m => [r2(m.p[0]), r2(m.p[2]), Math.round(m.yaw * 1000) / 1000]);
  const js = '/* 由 tools/bake/plan.js 產生，不要手改：' + name + ' 的範圍、房子輪廓、門 */\nKITP.plan(' + JSON.stringify(name) + ', ' + JSON.stringify(J) + ');\n', f = path.join(o.root, 'assets', name, 'plan.js'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, js);
  return { bytes: js.length, m2: F.m2, houses: HS.length, fake: HS.filter(q => q.fake).length, doors: doors.length, foot: F, J };
};
module.exports.foot = foot; module.exports.pip = pip; module.exports.dpoly = dpoly;
