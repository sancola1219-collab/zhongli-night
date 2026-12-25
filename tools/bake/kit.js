/* 細緻零件庫（離線）：用公尺畫東西，每個形狀都有倒角、貼圖座標、材質、顏色，之後由 light.js 算暗部和夜燈、out.js 存成遊戲讀的檔案。
   座標：x 右、y 上、z 朝外（朝看的人）。多邊形從外面看是逆時針。
   狀態（K.set / K.mat 會改）：
     mat 材質名稱、tint 平均顏色（0xrrggbb，不給就用材質本來的顏色）、em 自己發光 0～1、cls base｜det｜leaf、chunk 街道分段、
     lm 'auto'｜true｜false（大面用光照貼圖，小東西算在頂點）、lmd 每公尺幾格、occ 會不會擋光、bev 倒角、dirt 髒的程度、uo 貼圖位移 */
const N = require('./num'), { rng, add, sub, mul, dot, cross, len, norm, mix, hex, clamp } = N;
const CLS = { base: 0, det: 1, leaf: 2, prop: 3, cast: 6, stain: 7, near: 8, far: 9 }; /* near、far：同一個東西的細緻版（18 公尺內）和簡單版（更遠） */ // base 大塊（遠處也畫）、det 細節（近才畫、沒影子）、leaf 樹葉、prop 小物件（近才畫）、cast 只用來投影子（看不見）、stain 污漬（半透明，貼在別的面上）
const I12 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mulM = (a, b) => { const o = new Array(12); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return o; };
const area2 = p => { let s = 0; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/* 耳切法：平面多邊形 → 三角形索引（逆時針進、逆時針出） */
function earcut(p) {
  const n = p.length, id = Array.from({ length: n }, (_, i) => i), out = []; if (area2(p) < 0) id.reverse(); const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let guard = 0;
  while (id.length > 3 && guard++ < 4000) { let cut = false; for (let i = 0; i < id.length; i++) { const a = id[(i + id.length - 1) % id.length], b = id[i], c = id[(i + 1) % id.length], A = p[a], B = p[b], C = p[c]; if (cr(A, B, C) <= 1e-12) continue; let ok = true; for (const k of id) { if (k === a || k === b || k === c) continue; const q = p[k]; if (cr(A, B, q) >= -1e-12 && cr(B, C, q) >= -1e-12 && cr(C, A, q) >= -1e-12) { ok = false; break; } } if (!ok) continue; out.push(a, b, c); id.splice(i, 1); cut = true; break; } if (!cut) { id.splice(0, 1); } }
  if (id.length === 3) out.push(id[0], id[1], id[2]); return out;
}
/* 斷面 → 一圈一圈的點和法線：夾角大的地方是硬邊（拆成兩個點），小的是圓滑的。closed：頭尾相連。回傳 { v:[{p:[a,b], n:[na,nb], d 累計長度}], s:[[i,j]…] } */
function rings(pts, closed, ang) {
  const n = pts.length, m = closed ? n : n - 1, seg = []; let d = 0; const D = [0]; for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9; seg.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]); d += l; D.push(d); }
  const v = [], s = [], cos = Math.cos((ang === undefined ? 40 : ang) * Math.PI / 180), first = {}; let prev = -1;
  for (let i = 0; i < (closed ? n : n); i++) {
    const L = i > 0 ? seg[i - 1] : closed ? seg[m - 1] : null, R = i < m ? seg[i] : closed ? seg[0] : null, hard = pts[i][2] === 'h' || !L || !R || L[0] * R[0] + L[1] * R[1] < cos;
    const nn = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    let a, b; if (hard && L && R) { v.push({ p: pts[i], n: L, d: D[i] }); a = v.length - 1; v.push({ p: pts[i], n: R, d: D[i] }); b = v.length - 1; } else { v.push({ p: pts[i], n: L && R ? nn(L, R) : L || R, d: D[i] }); a = b = v.length - 1; }
    if (i === 0) first.a = a; if (prev >= 0) s.push([prev, a]); prev = b;
  }
  if (closed) { if (v[first.a].d === 0 && first.a !== prev) { v.push({ p: pts[0], n: v[first.a].n, d: D[n] }); s.push([prev, v.length - 1]); } }
  return { v, s, len: d };
}
class Kit {
  constructor(o) {
    this.mats = o.mats; if (!o.root) Object.values(o.mats).forEach((m, i) => { m.id = i; if (m.lay === undefined) m.lay = m.i; }); this.R = rng(o.seed || 1); this.p = []; this.n = []; this.uv = []; this.c = []; this.e = []; this.l = []; this.ch = []; this.st = []; this.q = []; this.sw = []; this.dt = []; this.t = []; this.tk = []; this.tc = []; this.to = [];
    this.charts = []; this.M = I12(); this.det = 1; this.ms = []; this.ss = []; this.defs = o.defs || {}; this.inst = []; this.lamps = []; this.halos = []; this.solids = []; this.decks = []; this.thins = []; this.seats = []; this.marks = {}; this.chunks = []; this.root = o.root || null;
    this.s = { mat: 'plaster', tint: null, em: 0, cls: 'base', chunk: 0, lm: 'auto', lmd: 20, occ: true, bev: 0.008, dirt: 1, uo: [0, 0], sway: 0, g: null }; }
  /* ---------- 狀態 ---------- */
  set(o) { Object.assign(this.s, o); return this; }
  mat(m, tint, o) { if (!this.mats[m]) throw new Error('沒有材質 ' + m); const k = this.mats[m]; Object.assign(this.s, { mat: m, tint: tint === undefined ? null : tint, em: 0, g: null, uo: k.snap ? [k.snap[0] * this.R.i(0, 40), k.snap[1] * this.R.i(0, 40)] : [this.R.r(0, 20), this.R.r(0, 20)] }, o || {}); return this; }
  keep(fn) { const s = Object.assign({}, this.s), M = this.M, d = this.det; fn(); this.s = s; this.M = M; this.det = d; return this; } // 做完把狀態、位置還原
  at(x, y, z, ry, fn) { return this.keep(() => { this.move(x, y, z); if (ry) this.ry(ry); fn(this); }); }
  xf(m) { this.M = mulM(this.M, m); const a = this.M; this.det = Math.sign(a[0] * (a[5] * a[10] - a[6] * a[9]) - a[1] * (a[4] * a[10] - a[6] * a[8]) + a[2] * (a[4] * a[9] - a[5] * a[8])) || 1; return this; }
  move(x, y, z) { return this.xf([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]); }
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return this.xf([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]); }
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return this.xf([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); }
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return this.xf([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); }
  sc(x, y, z) { return this.xf([x, 0, 0, 0, 0, y === undefined ? x : y, 0, 0, 0, 0, z === undefined ? x : z, 0]); }
  P(p) { const m = this.M; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; }
  D(d) { const m = this.M; return [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]]; }
  Nn(n) { const m = this.M, a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10], s = this.det; return norm([s * ((e * i - f * h) * n[0] + (f * g - d * i) * n[1] + (d * h - e * g) * n[2]), s * ((c * h - b * i) * n[0] + (a * i - c * g) * n[1] + (b * g - a * h) * n[2]), s * ((b * f - c * e) * n[0] + (c * d - a * f) * n[1] + (a * e - b * d) * n[2])]); }
  /* ---------- 頂點、三角形 ---------- */
  /* uv 給公尺，這裡換成材質的格數；q：算頂點暗部時往哪裡靠一點（避免端點埋在牆裡變全黑） */
  vert(p, n, u, v, q, ch, s, t, col) {
    const S = this.s, k = this.mats[S.mat], i = this.l.length, w = this.P(p), nn = this.Nn(n); this.p.push(w[0], w[1], w[2]); this.n.push(nn[0], nn[1], nn[2]);
    if (k.atlas) this.uv.push(u, v); else this.uv.push((u + S.uo[0]) / k.size[0], (v + S.uo[1]) / k.size[1]);
    const c = col || S.tint; if (c === null) this.c.push(-1, -1, -1); else { const h = typeof c === 'number' ? hex(c) : c; this.c.push(h[0], h[1], h[2]); }
    this.e.push(S.em); this.l.push(k.id); this.ch.push(ch === undefined || ch < 0 ? (S.cls === 'cast' ? -2 : -1) : ch); this.st.push(s || 0, t || 0); const Q = q ? this.P(q) : w; this.q.push(Q[0], Q[1], Q[2]); this.sw.push(S.sway); this.dt.push(S.dirt); return i;
  }
  tri(a, b, c) { if (this.det < 0) { const t = b; b = c; c = t; } this.t.push(a, b, c); this.tk.push(this.s.chunk); this.tc.push(CLS[this.s.cls]); this.to.push(this.s.occ && this.s.cls !== 'stain' ? 1 : 0); }
  chart(pts, n) { // 平面多邊形（世界座標）→ 光照貼圖上的一塊；回傳編號和每個點的位置
    const S = this.s, w = pts.map(p => this.P(p)), nn = this.Nn(n); let bi = 0, bl = 0; for (let i = 0; i < w.length; i++) { const l = len(sub(w[(i + 1) % w.length], w[i])); if (l > bl) { bl = l; bi = i; } }
    const U = norm(sub(w[(bi + 1) % w.length], w[bi])), V = cross(nn, U), o = w[0]; let s0 = 1e9, t0 = 1e9, s1 = -1e9, t1 = -1e9; const st = w.map(p => { const d = sub(p, o), s = dot(d, U), t = dot(d, V); s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); return [s, t]; });
    for (const q of st) { q[0] -= s0; q[1] -= t0; } const c = { o: add(add(o, U, s0), V, t0), u: U, v: V, n: nn, w: s1 - s0, h: t1 - t0, d: S.lmd, poly: st, dirt: S.dirt, mat: S.mat }; this.charts.push(c); return { id: this.charts.length - 1, st };
  }
  useLM(a, m) { const f = this.s.lm; return this.s.cls === 'leaf' || this.s.cls === 'cast' || this.s.cls === 'stain' || this.root ? false : f === true ? true : f === false ? false : a >= 0.22 && m >= 0.05; }
  /* 平面多邊形（可以凹）。pts 三維、逆時針；uv：每點的公尺座標（不給就用第一條邊當 u） */
  poly(pts, o) {
    o = o || {}; let n = o.n; if (!n) { n = [0, 0, 0]; for (let i = 0; i < pts.length; i++) { const c = cross(sub(pts[i], pts[0]), sub(pts[(i + 1) % pts.length], pts[0])); n = add(n, c); } n = norm(n); }
    const U = norm(sub(pts[1], pts[0])), V = cross(n, U), loc = pts.map(p => { const d = sub(p, pts[0]); return [dot(d, U), dot(d, V)]; }), uv = o.uv || loc.map(q => { const a = q[0] + (o.u0 || 0), b = q[1] + (o.v0 || 0); return o.rot || (this.s.g === 'u') ? [b, -a] : [a, b]; });
    const ar = Math.abs(area2(loc)); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of loc) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const lm = this.useLM(ar, Math.min(x1 - x0, y1 - y0)), C = lm ? this.chart(pts, n) : null, ctr = mul(pts.reduce((a, b) => add(a, b), [0, 0, 0]), 1 / pts.length), id = pts.map((p, i) => this.vert(p, n, uv[i][0], uv[i][1], ctr, C ? C.id : -1, C ? C.st[i][0] : 0, C ? C.st[i][1] : 0, o.col));
    const T = pts.length === 4 && !o.concave ? [0, 1, 2, 0, 2, 3] : pts.length === 3 ? [0, 1, 2] : earcut(loc); for (let i = 0; i < T.length; i += 3) this.tri(id[T[i]], id[T[i + 1]], id[T[i + 2]]);
    if (o.two) { const o2 = Object.assign({}, o, { two: false, n: mul(n, -1), uv: uv.slice().reverse() }); this.poly(pts.slice().reverse(), o2); } return this;
  }
  /* 四邊形：左下、右下、右上、左上（從外面看） */
  quad(a, b, c, d, o) { return this.poly([a, b, c, d], o); }
  /* 立著的牆面（面向 +z）：x0..x1、y0..y1，貼圖的 v 對齊地面（磚縫一路對齊） */
  wall(x0, x1, y0, y1, z, o) { o = o || {}; const u0 = o.u0 === undefined ? x0 : o.u0; return this.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], Object.assign({ uv: [[u0, y0], [u0 + x1 - x0, y0], [u0 + x1 - x0, y1], [u0, y1]].map(q => this.s.g === 'u' ? [q[1], -q[0]] : q) }, o)); }
  /* 有洞的牆（面向 +z）：洞 [x0,x1,y0,y1]，切成幾塊長方形；洞的四邊往裡面做出厚度 dep（窗洞、門洞） */
  wallHoles(x0, x1, y0, y1, z, holes, dep, o) {
    const ys = [...new Set([y0, y1].concat(...holes.map(h => [clamp(h[2], y0, y1), clamp(h[3], y0, y1)])))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < ys.length; i++) { const a = ys[i], b = ys[i + 1], m = (a + b) / 2, hs = holes.filter(h => h[2] < m && h[3] > m).sort((p, q) => p[0] - q[0]); let x = x0; for (const h of hs) { if (h[0] > x + 1e-6) this.wall(x, h[0], a, b, z, o); x = Math.max(x, h[1]); } if (x < x1 - 1e-6) this.wall(x, x1, a, b, z, o); }
    if (dep) for (const h of holes) this.reveal(h[0], h[1], h[2], h[3], z, dep, h[4]); return this;
  }
  reveal(x0, x1, y0, y1, z, dep, no) { no = no || ''; // 洞的內側四面
    if (!no.includes('l')) this.quad([x0, y0, z], [x0, y0, z - dep], [x0, y1, z - dep], [x0, y1, z], { uv: [[x0, y0], [x0 + dep, y0], [x0 + dep, y1], [x0, y1]] });
    if (!no.includes('r')) this.quad([x1, y0, z - dep], [x1, y0, z], [x1, y1, z], [x1, y1, z - dep], { uv: [[x1, y0], [x1 + dep, y0], [x1 + dep, y1], [x1, y1]] });
    if (!no.includes('t')) this.quad([x0, y1, z - dep], [x1, y1, z - dep], [x1, y1, z], [x0, y1, z], { uv: [[x0, 0], [x1, 0], [x1, dep], [x0, dep]] });
    if (!no.includes('b')) this.quad([x0, y0, z], [x1, y0, z], [x1, y0, z - dep], [x0, y0, z - dep], { uv: [[x0, 0], [x1, 0], [x1, dep], [x0, dep]] }); return this; }
  /* 有倒角的方塊。o.no 不做的面：'-x +x -y +y -z +z' 其中幾個；o.bev 倒角；o.g 木紋方向 x|y|z（不給就沿最長邊） */
  box(x0, y0, z0, x1, y1, z1, o) {
    o = o || {}; if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const cls0 = this.s.cls, occ0 = this.s.occ, B0 = cls0 === 'base' || cls0 === 'near', lo = [x0, y0, z0], hi = [x1, y1, z1], dm = sub(hi, lo), no = o.no || '', F = [['+x', 0, 1], ['-x', 0, 0], ['+y', 1, 1], ['-y', 1, 0], ['+z', 2, 1], ['-z', 2, 0]], has = {}; for (const f of F) has[f[0]] = !no.includes(f[0]);
    const b0 = Math.min(o.bev === undefined ? this.s.bev : o.bev, Math.min(dm[0], dm[1], dm[2]) * 0.42), b = b0 <= (B0 ? 0.0005 : 0.0065) ? 0 : b0, wood = this.mats[this.s.mat].grain, G = o.g || this.s.g || (wood ? 'xyz'[dm.indexOf(Math.max(...dm))] : 'y'), ctr = mul(add(lo, hi), 0.5), FV = {};
    const two = cls0 === 'base' && b > 0.0005 && !o.sharp && !this.root; if (two) this.s.cls = 'near';
    // 每個面：法線軸 a、u 軸、v 軸（直的面 v 朝上）
    for (const [nm, a, s] of F) {
      if (!has[nm]) continue; const ua = a === 0 ? 2 : 0, va = a === 1 ? 2 : 1, inU = [has['-' + 'xyz'[ua]] ? b : 0, has['+' + 'xyz'[ua]] ? b : 0], inV = [has['-' + 'xyz'[va]] ? b : 0, has['+' + 'xyz'[va]] ? b : 0], c = (su, sv) => { const q = [0, 0, 0]; q[a] = s ? hi[a] : lo[a]; q[ua] = su ? hi[ua] - inU[1] : lo[ua] + inU[0]; q[va] = sv ? hi[va] - inV[1] : lo[va] + inV[0]; return q; };
      const nn = [0, 0, 0]; nn[a] = s ? 1 : -1; const flip = (a === 0) !== !!s, cs = [[0, 0], [1, 0], [1, 1], [0, 1]], ord = (a === 1 ? !flip ? cs : cs.slice().reverse() : (a === 2 ? (s ? cs : [cs[1], cs[0], cs[3], cs[2]]) : (s ? [cs[1], cs[0], cs[3], cs[2]] : cs))); let pts = ord.map(q => c(q[0], q[1]));
      { const e = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])); if (dot(e, nn) < 0) { pts.reverse(); ord.reverse(); } }
      const u0 = o.lock ? -lo[ua] : (o.u0 || 0) + (a === 0 ? (s ? hi[0] : 0) : 0), uv = pts.map(q => { let u = q[ua] + u0, v = q[va]; const gr = 'xyz'.indexOf(G); return gr === ua && wood ? [v, u] : [u, v]; }), w = dm[ua], h = dm[va], lm = this.useLM(w * h, Math.min(w, h)), C = lm ? this.chart(pts, nn) : null, fc = mul(pts.reduce((x, y) => add(x, y), [0, 0, 0]), 0.25);
      const id = pts.map((p, i) => this.vert(p, nn, uv[i][0], uv[i][1], fc, C ? C.id : -1, C ? C.st[i][0] : 0, C ? C.st[i][1] : 0)); this.tri(id[0], id[1], id[2]); this.tri(id[0], id[2], id[3]); if (two) { this.s.cls = 'far'; this.s.occ = false; const f = ord.map((q, i) => { const p = [0, 0, 0]; p[a] = s ? hi[a] : lo[a]; p[ua] = q[0] ? hi[ua] : lo[ua]; p[va] = q[1] ? hi[va] : lo[va]; return this.vert(p, nn, uv[i][0], uv[i][1], fc, C ? C.id : -1, C ? C.st[i][0] : 0, C ? C.st[i][1] : 0); }); this.tri(f[0], f[1], f[2]); this.tri(f[0], f[2], f[3]); this.s.cls = 'near'; this.s.occ = occ0; } FV[nm] = { a, s, ua, va, nn, C, fc, k: {} }; ord.forEach((q, i) => { FV[nm].k[q[0] + '' + q[1]] = { id: id[i], p: pts[i], uv: uv[i], st: C ? C.st[i] : null }; });
    }
    if (b > (B0 ? 0.0005 : 0.0065) && !o.sharp) { // 小東西 6 公釐以下的倒角看不出來，不做（省一大半面數）
      const corner = (f, m) => { const q = FV[f]; return q.k[m[q.ua] + '' + m[q.va]]; }; // m：三個軸各在哪一端
      const cp = (from, f2, m) => { const A = FV[from], B = corner(f2, m), a = corner(from, m); return A.C || FV[f2].C ? this.vert(B.p, FV[f2].nn, a.uv[0], a.uv[1], A.fc, A.C ? A.C.id : -1, a.st ? a.st[0] : 0, a.st ? a.st[1] : 0) : B.id; }, quadN = (i, j, k, l, n) => { const g = q => [this.p[q * 3], this.p[q * 3 + 1], this.p[q * 3 + 2]], e = cross(sub(g(j), g(i)), sub(g(k), g(i))), w = this.D(n); const fl = dot(e, w) < 0; const t = (x, y, z) => { const d = this.det; this.det = 1; if (fl) this.tri(x, z, y); else this.tri(x, y, z); this.det = d; }; t(i, j, k); if (l !== undefined) t(i, k, l); };
      const sg = s => s ? '+' : '-';
      for (const [a1, a2, a3] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) for (const s1 of [0, 1]) for (const s2 of [0, 1]) { const f1 = sg(s1) + 'xyz'[a1], f2 = sg(s2) + 'xyz'[a2]; if (!has[f1] || !has[f2]) continue; const m0 = [0, 0, 0], m1 = [0, 0, 0]; m0[a1] = m1[a1] = s1; m0[a2] = m1[a2] = s2; m0[a3] = 0; m1[a3] = 1; const nn = add(FV[f1].nn, FV[f2].nn), A0 = corner(f1, m0).id, A1 = corner(f1, m1).id, B0 = cp(f1, f2, m0), B1 = cp(f1, f2, m1); quadN(A0, A1, B1, B0, nn); }
      for (let i = 0; i < 8; i++) { const m = [i & 1, i >> 1 & 1, i >> 2 & 1], fx = sg(m[0]) + 'x', fy = sg(m[1]) + 'y', fz = sg(m[2]) + 'z'; if (!has[fx] || !has[fy] || !has[fz]) continue; quadN(corner(fz, m).id, cp(fz, fx, m), cp(fz, fy, m), undefined, add(add(FV[fx].nn, FV[fy].nn), FV[fz].nn)); }
    }
    this.s.cls = cls0; return this;
  }
  bx(cx, y0, cz, w, h, d, o) { return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, o); } // 底面中心＋寬高深
  /* 旋轉成形：pr = [[半徑, y, 'h' 硬邊]…] 由下往上；seg 幾邊；o.a0、o.a1 只做一部分 */
  lathe(cx, cy, cz, pr, seg, o) {
    o = o || {}; const R = rings(pr.map(q => [q[0], q[1], q[2]]), false, o.ang), a0 = o.a0 || 0, a1 = o.a1 === undefined ? a0 + Math.PI * 2 : o.a1, rm = Math.max(...pr.map(q => q[0])), row = R.v.map(v => { const r = []; for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg, c = Math.sin(a), s = Math.cos(a); r.push(this.vert([cx + v.p[0] * c, cy + v.p[1], cz + v.p[0] * s], [v.n[0] * c, v.n[1], v.n[0] * s], (a - a0) * rm, v.d + (o.v0 || 0), o.q ? [cx, cy + v.p[1], cz] : null)); } return r; });
    for (const [i, j] of R.s) for (let k = 0; k < seg; k++) { const A = row[i][k], B = row[i][k + 1], C = row[j][k + 1], D = row[j][k]; if (R.v[i].p[0] > 1e-6) this.tri(A, B, C); if (R.v[j].p[0] > 1e-6) this.tri(A, C, D); } return this;
  }
  /* 圓柱（有倒角），從 a 到 b 任意方向 */
  rod(a, b, r, seg, o) { o = o || {}; const r2 = o.r2 === undefined ? r : o.r2; return this.sweep(Array.from({ length: seg || 8 }, (_, i) => { const t = i / (seg || 8) * Math.PI * 2; return [Math.cos(t), Math.sin(t)]; }), [a, b], Object.assign({ sc: [r, r2], ang: 70 }, o)); }
  /* 沿路徑掃：斷面 pr（逆時針、封閉）沿 path 走；sc 每點縮放、tw 每點扭轉、cap 封口 */
  sweep(pr, path, o) {
    o = o || {}; const n = path.length, seg = rings(pr, o.open ? false : true, o.ang), T = path.map((p, i) => o.closed ? norm(sub(path[(i + 1) % n], path[(i + n - 1) % n])) : norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]))); let up = o.up || (Math.abs(T[0][1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]), d = 0; const rows = []; let ctr = null; let X = null;
    for (let i = 0; i < n + (o.closed ? 1 : 0); i++) { const ii = i % n, t = T[ii]; if (i) d += len(sub(path[ii], path[(i - 1) % n])); if (X === null || o.up) X = norm(cross(up, t)); else X = norm(sub(X, mul(t, dot(X, t)))); let Y = cross(t, X); const tw = o.tw ? (Array.isArray(o.tw) ? o.tw[ii] : o.tw(ii / (n - 1))) : 0, c = Math.cos(tw), s = Math.sin(tw), x2 = add(mul(X, c), Y, s), y2 = add(mul(Y, c), X, -s), k = o.sc ? (Array.isArray(o.sc) ? o.sc[ii] : o.sc(ii / (n - 1))) : 1, kx = Array.isArray(k) ? k[0] : k, ky = Array.isArray(k) ? k[1] : k, p = path[ii];
      const pu = i === 0 && !o.closed ? path[1] : i === n - 1 && !o.closed ? path[n - 2] : p; ctr = i === 0 || i === n - 1 ? mix(p, pu, Math.min(1, 0.06 / (len(sub(p, pu)) || 1))) : p;
      const sh = mul(sub(ctr, p), 8); rows.push(seg.v.map(v => { const w = add(add(p, x2, v.p[0] * kx), y2, v.p[1] * ky); return this.vert(w, norm(add(mul(x2, v.n[0] / (kx || 1)), y2, v.n[1] / (ky || 1))), this.mats[this.s.mat].grain || o.along ? v.d * (kx + ky) / 2 : v.d * (kx + ky) / 2, d + (o.v0 || 0), add(w, sh)); })); }
    for (let i = 0; i + 1 < rows.length; i++) for (const [a, b] of seg.s) { this.tri(rows[i][a], rows[i][b], rows[i + 1][b]); this.tri(rows[i][a], rows[i + 1][b], rows[i + 1][a]); }
    if (!o.closed && !o.open && o.cap !== false) for (const e of [0, 1]) { if (o.cap === 'end' && !e || o.cap === 'start' && e) continue; const i = e ? n - 1 : 0, nn = mul(T[i], e ? 1 : -1), ring = []; const row = rows[e ? rows.length - 1 : 0]; const keep = new Set(); seg.v.forEach((v, k) => { const kk = v.p[0].toFixed(5) + ',' + v.p[1].toFixed(5); if (keep.has(kk)) return; keep.add(kk); const wi = row[k]; ring.push({ w: wi, v }); }); const loc = ring.map(q => q.v.p), tr = earcut(loc), id = ring.map(q => { const j = this.vert([0, 0, 0], [0, 1, 0], q.v.p[0] * 0.1, q.v.p[1] * 0.1); for (let a = 0; a < 3; a++) this.p[j * 3 + a] = this.p[q.w * 3 + a]; const wn = this.Nn(nn); this.n[j * 3] = wn[0]; this.n[j * 3 + 1] = wn[1]; this.n[j * 3 + 2] = wn[2]; for (let a = 0; a < 3; a++) this.q[j * 3 + a] = this.q[q.w * 3 + a]; return j; }); for (let k = 0; k < tr.length; k += 3) if (e) this.tri(id[tr[k]], id[tr[k + 1]], id[tr[k + 2]]); else this.tri(id[tr[k]], id[tr[k + 2]], id[tr[k + 1]]); }
    return this;
  }
  /* 平面形狀擠出（面向 +z，從 z0 到 z1），正面有倒角；holes 不支援（用幾塊拼） */
  extrude(sh, z0, z1, o) {
    o = o || {}; let p = sh.map(q => [q[0], q[1]]); if (area2(p) < 0) p.reverse(); const n = p.length, b = Math.min(o.bev === undefined ? this.s.bev : o.bev, (z1 - z0) * 0.45), off = p.map((q, i) => { const a = p[(i + n - 1) % n], c = p[(i + 1) % n], e1 = [q[0] - a[0], q[1] - a[1]], e2 = [c[0] - q[0], c[1] - q[1]], l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1, n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2], k = 1 + n1[0] * n2[0] + n1[1] * n2[1]; const m = Math.max(0.35, k); return [q[0] + (n1[0] + n2[0]) / m * b, q[1] + (n1[1] + n2[1]) / m * b]; });
    this.poly(off.map(q => [q[0], q[1], z1]), { n: [0, 0, 1], uv: off.map(q => [q[0], q[1]]), concave: true }); if (o.back) this.poly(p.slice().reverse().map(q => [q[0], q[1], z0]), { n: [0, 0, -1], uv: p.slice().reverse().map(q => [q[0], q[1]]), concave: true });
    const R = rings(p, true, o.ang === undefined ? 35 : o.ang), pos = new Map(p.map((q, i) => [q, i])), row = R.v.map(v => { const i = pos.get(v.p), nn = [v.n[0], v.n[1], 0], c = [v.p[0], v.p[1], (z0 + z1) / 2]; return [this.vert([v.p[0], v.p[1], z0], nn, v.d, 0, c), this.vert([v.p[0], v.p[1], z1 - b], nn, v.d, z1 - z0, c), b > 0.0004 ? this.vert([off[i][0], off[i][1], z1], [0, 0, 1], v.d, z1 - z0 + b, c) : -1]; });
    for (const [i, j] of R.s) { this.tri(row[i][0], row[j][0], row[j][1]); this.tri(row[i][0], row[j][1], row[i][1]); if (b > 0.0004) { this.tri(row[i][1], row[j][1], row[j][2]); this.tri(row[i][1], row[j][2], row[i][2]); } } return this;
  }
  /* 曲面：fn(u,v) → [x,y,z]（u、v 0～1），法線自動算；two 雙面；uv 用公尺（us、vs 是整塊的長寬） */
  grid(nu, nv, fn, o) {
    o = o || {}; const g = [], e = 1e-3, us = o.us || 1, vs = o.vs || 1; for (let j = 0; j <= nv; j++) { const r = []; for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = fn(u, v), a = fn(Math.max(0, u - e), v), b = fn(Math.min(1, u + e), v), c = fn(u, Math.max(0, v - e)), d = fn(u, Math.min(1, v + e)); let n = norm(cross(sub(b, a), sub(d, c))); if (o.nf) n = o.nf(u, v, n); r.push([p, n, u, v]); } g.push(r); }
    const mk = (s) => { const id = g.map(r => r.map(q => this.vert(q[0], mul(q[1], s), o.uvf ? o.uvf(q[2], q[3])[0] : q[2] * us, o.uvf ? o.uvf(q[2], q[3])[1] : q[3] * vs, null, -1, 0, 0, o.colf ? o.colf(q[2], q[3]) : undefined))); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j][i], b = id[j][i + 1], c = id[j + 1][i + 1], d = id[j + 1][i]; if (s > 0) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, c, b); this.tri(a, d, c); } } }; mk(1); if (o.two) mk(-1); return this;
  }
  /* 球／橢圓球（可以加起伏 f(dir) → 倍率） */
  ball(cx, cy, cz, rx, ry, rz, nu, nv, f, o) { return this.grid(nu, nv, (u, v) => { const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, d = [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)], k = f ? f(d) : 1; return [cx + d[0] * rx * k, cy + d[1] * ry * k, cz + d[2] * rz * k]; }, Object.assign({ us: Math.PI * 2 * rx, vs: Math.PI * ry, nf: (u, v, n) => { const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI; if (v < 0.001 || v > 0.999 || !isFinite(n[0]) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) return [0, v < 0.5 ? -1 : 1, 0]; const d = [Math.cos(b) * Math.sin(a) / rx, Math.sin(b) / ry, Math.cos(b) * Math.cos(a) / rz]; return dot(n, d) < 0 ? mul(n, -1) : n; } }, o || {})); }
  /* 電線：兩點之間垂下來 */
  /* 招牌貼紙：左下 (x0,y0) 右上 (x1,y1)，面向 +z；at 是圖集裡的位置 [u0,v0,u1,v1]（v 由上往下） */
  sign(at, x0, x1, y0, y1, z, o) { o = o || {}; return this.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], Object.assign({ uv: [[at[0], at[3]], [at[2], at[3]], [at[2], at[1]], [at[0], at[1]]] }, o)); }
  wire(a, b, sag, r, o) { const n = (o && o.n) || Math.max(4, Math.min(12, Math.round(len(sub(b, a)) / 1.4))), pts = []; for (let i = 0; i <= n; i++) { const t = i / n, p = mix(a, b, t); p[1] -= sag * 4 * t * (1 - t); pts.push(p); } return this.keep(() => { this.set({ lm: false, occ: false, cls: (o && o.cls) || 'det' }); this.sweep([[1, 0], [-0.5, 0.87], [-0.5, -0.87]], pts, { sc: () => r, ang: 179, cap: false }); }); }
  /* ---------- 重複的小物件 ---------- */
  def(name, fn, o) { const k = new Kit({ mats: this.mats, seed: N.hstr(name), root: this.root || this }); k.s.cls = 'prop'; k.s.lm = false; fn(k); k.ground = !(o && o.ground === false); k.opt = o || {}; this.defs[name] = k; return this; }
  put(name, x, y, z, ry, o) { o = o || {}; if (!this.defs[name]) throw new Error('沒有物件 ' + name); return this.keep(() => { this.move(x, y, z); if (ry) this.ry(ry); if (o.rx) this.rx(o.rx); if (o.rz) this.rz(o.rz); if (o.s) this.sc(o.s, o.sy || o.s, o.sz || o.s); this.inst.push({ k: name, m: this.M.slice(), c: o.tint === undefined ? null : hex(o.tint), chunk: this.s.chunk, cls: o.cls || (this.defs[name].opt.cls || 'prop'), occ: o.occ === undefined ? this.defs[name].opt.occ !== false : o.occ }); const D = this.defs[name]; for (const l of D.lamps) this.lamp(l.p, l); for (const h of D.halos) this.halo(h.p, h.s, h.c, h.k); }); }
  /* ---------- 燈、碰撞、座位、記號 ---------- */
  lamp(p, o) { const w = this.P(p); this.lamps.push(Object.assign({}, o, { p: w, d: o.d ? norm(this.D(o.d)) : null })); return this; } // I 亮度（1 公尺處）、r 照多遠、d＋cone 只往一個方向照
  halo(p, s, c, k) { this.halos.push({ p: this.P(p), s, c, k: k || 1 }); return this; }
  solid(pts, h, y0) { this.solids.push({ p: pts.map(q => { const w = this.P([q[0], 0, q[1]]); return [w[0], w[2]]; }), h, y0: y0 || 0 }); return this; }
  /* 可以走上去的平台（台階一階一塊、騎樓、戲台…）：遊戲裡走到上面會站在 y 這麼高；y1 有給的話，從第一個邊到對邊是斜坡 */
  deck(pts, y, y1) { this.decks.push({ p: pts.map(q => { const w = this.P([q[0], 0, q[1]]); return [w[0], w[2]]; }), y: this.P([0, y, 0])[1], y1: y1 === undefined ? null : this.P([0, y1, 0])[1] }); return this; }
  deckBox(x0, z0, x1, z1, y, y1) { return this.deck([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, y1); }
  solidBox(x0, z0, x1, z1, h) { return this.solid([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], h); }
  thin(x, z, r, h) { const w = this.P([x, 0, z]); this.thins.push([w[0], w[2], r, h]); return this; }
  seat(x, z, yaw, o) { const w = this.P([x, 0, z]), d = this.D([Math.sin(yaw), 0, Math.cos(yaw)]); this.seats.push(Object.assign({ x: w[0], z: w[2], yaw: Math.atan2(d[0], d[2]) }, o || {})); return this; }
  mark(name, p, yaw) { const w = this.P(p), d = this.D([Math.sin(yaw || 0), 0, Math.cos(yaw || 0)]); (this.marks[name] = this.marks[name] || []).push({ p: w, yaw: Math.atan2(d[0], d[2]) }); return this; }
  /* 只投影子、看不見的外殼：fn 裡畫的東西都不會出現在畫面上 */
  cast(fn) { return this.keep(() => { Object.assign(this.s, { mat: 'plain', tint: 0x808080, em: 0, g: null, uo: [0, 0], cls: 'cast', occ: false, lm: false }); fn(this); }); }
  castQuad(a, b, c, d) { return this.cast(() => this.poly([a, b, c, d])); }
  castBox(x0, y0, z0, x1, y1, z1, no) { return this.cast(() => this.box(x0, y0, z0, x1, y1, z1, { sharp: true, no: no || '-y' })); }
  count() { return { v: this.l.length, t: this.t.length / 3, charts: this.charts.length, inst: this.inst.length }; }
}
module.exports = { Kit, rings, earcut, area2, mulM, I12 };
