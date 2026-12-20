'use strict';
/* 遠處的怪物：把細緻的模型減面，給「一大群」用（js/horde.js）。
   用法（在專案資料夾）：node tools/undead/crowd.js        → assets/undead/crowd.bin
   做法：只挑原本模型上的點（不產生新的點），所以檔案裡只存三角形用到「原本的第幾個點」，位置、法線、骨頭、貼圖座標都用原本的。
   每種三份：m＝中距離（細緻的那一隻走遠一點就換這份，貼圖照舊）、a＝群體近、b＝群體遠（幾乎只剩輪廓，顏色改用點的顏色）；大型怪物只有 m。
   檔案：4 位元組表頭長度 + JSON {kinds:{名字:{m:[位置,個數], …}}} + Uint16 資料 */
const fs = require('fs'), path = require('path'), D = path.join(__dirname, '../../assets/undead');
const TY = { i16: Int16Array, i8: Int8Array, u16: Uint16Array, u8: Uint8Array, u32: Uint32Array, f32: Float32Array };
function read(id) { const b = fs.readFileSync(path.join(D, id + '.bin')), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), n = new DataView(ab).getUint32(0, true), h = JSON.parse(Buffer.from(ab, 4, n).toString()), off = 4 + n, A = {}; for (const k in h.arr) { const [t, o, l] = h.arr[k], C = TY[t] || globalThis[t]; A[k] = new C(ab.slice(off + o, off + o + l * C.BYTES_PER_ELEMENT)); } return { h, A }; }
/* 二次誤差減面，只收到原本的點上；允許破口（衣角、頭髮片），破口加一道牆避免縮進去 */
function decimate(P, T0, target, imp, wall) {
  const n = P.length / 3, T = Int32Array.from(T0), nt = T.length / 3, al = new Uint8Array(nt).fill(1), VT = Array.from({ length: n }, () => new Set()), Q = new Float64Array(n * 10), ver = new Int32Array(n), dead = new Uint8Array(n);
  const tn = t => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const addQ = (v, N, d, w) => { const q = [N[0] * N[0], N[0] * N[1], N[0] * N[2], N[0] * d, N[1] * N[1], N[1] * N[2], N[1] * d, N[2] * N[2], N[2] * d, d * d], o = v * 10; for (let j = 0; j < 10; j++) Q[o + j] += q[j] * w; };
  const EC = new Map(), ek = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
  for (let t = 0; t < nt; t++) { for (let k = 0; k < 3; k++) { VT[T[t * 3 + k]].add(t); const e = ek(T[t * 3 + k], T[t * 3 + (k + 1) % 3]); if (!EC.has(e)) EC.set(e, []); EC.get(e).push(t); } const N = tn(t), l = Math.hypot(...N); if (l < 1e-14) continue; const a = T[t * 3] * 3, u = N.map(x => x / l), d = -(u[0] * P[a] + u[1] * P[a + 1] + u[2] * P[a + 2]); for (let k = 0; k < 3; k++) addQ(T[t * 3 + k], u, d, l * 0.5 * imp(T[t * 3 + k])); }
  EC.forEach((L, e) => { if (L.length !== 1) return; const a = Math.floor(e / 1e6), b = e % 1e6, N = tn(L[0]), ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2], l2 = ex * ex + ey * ey + ez * ez; let m = [ey * N[2] - ez * N[1], ez * N[0] - ex * N[2], ex * N[1] - ey * N[0]]; const l = Math.hypot(...m); if (l < 1e-14) return; m = m.map(x => x / l); const d = -(m[0] * P[a * 3] + m[1] * P[a * 3 + 1] + m[2] * P[a * 3 + 2]); const q = l2 * (wall || 0.6); addQ(a, m, d, q); addQ(b, m, d, q); });
  const H = [], push = e => { H.push(e); let i = H.length - 1; while (i) { const p = (i - 1) >> 1; if (H[p].e <= H[i].e) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1].e < H[c].e) c++; if (H[i].e <= H[c].e) break; [H[i], H[c]] = [H[c], H[i]]; i = c; } } return r; };
  const er = (a, b, at) => { const x = P[at * 3], y = P[at * 3 + 1], z = P[at * 3 + 2], q = j => Q[a * 10 + j] + Q[b * 10 + j]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const edge = (a, b) => { const ea = er(a, b, a), eb = er(a, b, b), L = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); push(ea <= eb ? { e: Math.max(0, ea) + L * L * 1e-7, a, b, va: ver[a], vb: ver[b] } : { e: Math.max(0, eb) + L * L * 1e-7, a: b, b: a, va: ver[b], vb: ver[a] }); }; // 留下 a
  EC.forEach((L, e) => edge(Math.floor(e / 1e6), e % 1e6));
  let cnt = nt; while (cnt > target && H.length) {
    const { a, b, va, vb } = pop(); if (dead[a] || dead[b] || ver[a] !== va || ver[b] !== vb) continue; const na = new Set(); for (const t of VT[a]) for (let k = 0; k < 3; k++) na.add(T[t * 3 + k]); const cm = new Set(); let sh = 0; for (const t of VT[b]) { if (VT[a].has(t)) sh++; for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== a && v !== b && na.has(v)) cm.add(v); } } if (cm.size !== sh) continue;
    let bad = false; for (const t of VT[b]) { if (VT[a].has(t)) continue; const n0 = tn(t), k = T[t * 3] === b ? 0 : T[t * 3 + 1] === b ? 1 : 2; T[t * 3 + k] = a; const n1 = tn(t); T[t * 3 + k] = b; if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.15 * Math.hypot(...n0) * Math.hypot(...n1)) { bad = true; break; } } if (bad) continue;
    for (let j = 0; j < 10; j++) Q[a * 10 + j] += Q[b * 10 + j]; for (const t of VT[b]) { if (VT[a].has(t)) { al[t] = 0; cnt--; for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== b) VT[T[t * 3 + k]].delete(t); } else { for (let k = 0; k < 3; k++) if (T[t * 3 + k] === b) T[t * 3 + k] = a; VT[a].add(t); } } dead[b] = 1; VT[b].clear(); ver[a]++; const ns = new Set(); for (const t of VT[a]) for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== a) ns.add(T[t * 3 + k]); for (const v of ns) edge(a, v);
  }
  const I = []; for (let t = 0; t < nt; t++) if (al[t]) I.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); return I;
}
/* 貼圖還看得到的距離：不合併接縫（一片一片各自減面，接縫很用力守住），貼圖座標才不會歪 */
function makeT(id, tris, min) {
  const { h, A } = read(id), N = A.pos.length / 4, lo = h.lo, hi = h.hi, P = new Float64Array(N * 3); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = (A.pos[i * 4 + k] + 32767) / 65534 * (hi[k] - lo[k]) + lo[k];
  const I = A.idx.subarray(0, h.legs + h.core), map = new Map(), W = new Int32Array(N), par = []; const find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (const i of new Set(I)) { const key = [0, 1, 2].map(k => Math.round(P[i * 3 + k] * 5000)).join(); let w = map.get(key); if (w === undefined) { w = par.length; par.push(w); map.set(key, w); } W[i] = w; } for (let t = 0; t < I.length; t += 3) { par[find(W[I[t]])] = find(W[I[t + 1]]); par[find(W[I[t + 1]])] = find(W[I[t + 2]]); }
  const bb = new Map(); for (const i of I) { const r = find(W[i]); let b = bb.get(r); if (!b) bb.set(r, b = [99, 99, 99, -99, -99, -99]); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]); } } const dia = i => { const b = bb.get(find(W[i])); return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); };
  const S = []; for (let t = 0; t < I.length; t += 3) if (dia(I[t]) > min) S.push(I[t], I[t + 1], I[t + 2]);
  const hd = new Set(h.bones ? h.bones.map((b, i) => /^(head|jaw|eye)/.test(b) ? i : -1).filter(i => i >= 0) : [5, 6]), imp = i => { let w = 1; for (let k = 0; k < 4; k++) if (hd.has(A.si[i * 4 + k])) w += 1.8 * A.sw[i * 4 + k] / 255; return w; };
  return decimate(P, S, tris, imp, 4);
}
function make(id, LV) {
  const { h, A } = read(id), big = !!h.bones, lo = h.lo, hi = h.hi, N = A.pos.length / 4, X = new Float64Array(N * 3); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) X[i * 3 + k] = (A.pos[i * 4 + k] + 32767) / 65534 * (hi[k] - lo[k]) + lo[k];
  const I = A.idx.subarray(0, h.legs + h.core), map = new Map(), W = new Int32Array(N).fill(-1), P = [], reps = []; // 同一個位置的點合成一個
  for (const i of I) { if (W[i] >= 0) continue; const key = [0, 1, 2].map(k => Math.round(X[i * 3 + k] * 5000)).join(); let w = map.get(key); if (w === undefined) { w = P.length / 3; map.set(key, w); P.push(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); reps.push([]); } W[i] = w; reps[w].push(i); }
  const T = [], ar = new Float64Array(N); for (let t = 0; t < I.length; t += 3) { const a = W[I[t]], b = W[I[t + 1]], c = W[I[t + 2]]; if (a === b || b === c || a === c) continue; T.push(a, b, c); const p = (i, k) => P[i * 3 + k], S = Math.hypot((p(b, 1) - p(a, 1)) * (p(c, 2) - p(a, 2)) - (p(b, 2) - p(a, 2)) * (p(c, 1) - p(a, 1)), (p(b, 2) - p(a, 2)) * (p(c, 0) - p(a, 0)) - (p(b, 0) - p(a, 0)) * (p(c, 2) - p(a, 2)), (p(b, 0) - p(a, 0)) * (p(c, 1) - p(a, 1)) - (p(b, 1) - p(a, 1)) * (p(c, 0) - p(a, 0))); for (let k = 0; k < 3; k++) ar[I[t + k]] += S; }
  const rep = reps.map(L => L.reduce((a, b) => ar[b] > ar[a] ? b : a)), hb = h.bones ? h.bones.indexOf('head') : 5, jw = h.bones ? h.bones.indexOf('jaw') : 6;
  // 小零件（牙齒、眼球、鈕扣）：遠處看不到，先拿掉
  const par = Int32Array.from({ length: P.length / 3 }, (_, i) => i), find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }; for (let t = 0; t < T.length; t += 3) { par[find(T[t])] = find(T[t + 1]); par[find(T[t + 1])] = find(T[t + 2]); } const bb = new Map(); for (let i = 0; i < par.length; i++) { const r = find(i); let b = bb.get(r); if (!b) bb.set(r, b = [9, 9, 9, -9, -9, -9]); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]); } } const dia = i => { const b = bb.get(find(i)); return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); };
  return LV.map(({ tris, min }) => { const S = []; for (let t = 0; t < T.length; t += 3) if (dia(T[t]) > min * (big ? 2 : 1)) S.push(T[t], T[t + 1], T[t + 2]);
    const imp = v => { const i = rep[v]; let w = 1; for (let k = 0; k < 4; k++) { const b = A.si[i * 4 + k]; if (b === hb || b === jw) w += 2.2 * A.sw[i * 4 + k] / 255; } return w; }, R = decimate(P, S, tris, imp), m = new Map(), V = [], O = []; for (const w of R) { if (!m.has(w)) { m.set(w, V.length); V.push(rep[w]); } O.push(m.get(w)); } return { V, T: O }; });
}
module.exports = { read, make, makeT };
if (require.main === module) {
  const Z = ['office_m', 'office_f', 'rider', 'patient', 'worker', 'fat', 'girl', 'aunt', 'old', 'jacket'], B = ['brute', 'stilt', 'hound', 'steed', 'titan', 'stair'], only = process.argv[2], out = {}, data = []; let off = 0;
  const put = a => { const r = [off, a.length]; data.push(Uint16Array.from(a)); off += a.length; return r; };
  for (const id of Z.concat(B)) { if (only && only !== id) continue; const big = B.includes(id), L = big ? { m: makeT(id, id === 'titan' ? 11000 : 6000, 0.04) } : { m: makeT(id, 4200, 0.02), a: makeT(id, 1700, 0.05) }; if (!big) { const q = make(id, [{ tris: 340, min: 0.12 }])[0]; L.b = q.T.map(i => q.V[i]); } out[id] = {}; for (const k in L) out[id][k] = put(L[k]); console.log(id, Object.keys(L).map(k => k + ' ' + new Set(L[k]).size + ' 點 ' + L[k].length / 3 + ' 面').join('、')); }
  if (!only) { const hd = Buffer.from(JSON.stringify({ kinds: out })), p = Buffer.alloc((4 - (hd.length % 4)) % 4, 32), n = Buffer.alloc(4); n.writeUInt32LE(hd.length + p.length); const all = Buffer.concat([n, hd, p, ...data.map(a => Buffer.from(a.buffer))]); fs.writeFileSync(path.join(D, 'crowd.bin'), all); console.log('crowd.bin', all.length); }
}
