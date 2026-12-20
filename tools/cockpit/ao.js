/* 算每個頂點的環境遮蔽（角落、縫裡比較暗）。車頂、玻璃外面沒有東西擋，所以只算車內自己擋自己。 */
const { L } = require('./lib'); const TH = require(L.path.join(L.ROOT, 'lib/three.min.js'));
function aoFor(b, wb, s, rays) {
  const w = s.wh, M = new TH.Matrix4().makeTranslation(w.x, w.y, w.z).multiply(new TH.Matrix4().makeRotationX(w.tilt)), v = new TH.Vector3(), nm = new TH.Matrix3().getNormalMatrix(M), P = b.p.slice(), I = [], n0 = b.p.length / 3, wp = [], wn = [];
  for (let i = 0; i < wb.p.length; i += 3) { v.set(wb.p[i], wb.p[i + 1], wb.p[i + 2]).applyMatrix4(M); wp.push(v.x, v.y, v.z); v.set(wb.n[i], wb.n[i + 1], wb.n[i + 2]).applyMatrix3(nm).normalize(); wn.push(v.x, v.y, v.z); }
  for (const g of b.g) for (const i of g) I.push(i); const Is = I.slice(); for (const g of wb.g) for (const i of g) I.push(i + n0); for (const x of wp) P.push(x);
  const full = new L.BVH(Float64Array.from(P), Uint32Array.from(I)), self = new L.BVH(Float64Array.from(b.p), Uint32Array.from(Is)), lift = (a) => a.map(x => Math.pow(x, 1.25));
  /* 抹勻：同一片面上相鄰的點互相平均，不會一塊一塊花花的（轉折的地方不混在一起） */
  const even = (ao, p, nn, g) => { const n = ao.length, id = new Map(), key = new Int32Array(n); for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(j => Math.round(p[i * 3 + j] * 4000)).join() + '|' + [0, 1, 2].map(j => Math.round(nn[i * 3 + j] * 3)).join(); let q = id.get(k); if (q === undefined) id.set(k, q = i); key[i] = q; }
    let cur = Float32Array.from(ao); for (let it = 0; it < 5; it++) { const sum = new Float32Array(n), w = new Float32Array(n); for (const q of g) for (let t = 0; t < q.length; t += 3) for (let e = 0; e < 3; e++) { const a = q[t + e], c = q[t + (e + 1) % 3]; if (nn[a * 3] * nn[c * 3] + nn[a * 3 + 1] * nn[c * 3 + 1] + nn[a * 3 + 2] * nn[c * 3 + 2] < 0.75) continue; const A = key[a], C = key[c], d = Math.hypot(p[a * 3] - p[c * 3], p[a * 3 + 1] - p[c * 3 + 1], p[a * 3 + 2] - p[c * 3 + 2]), k = 1 / (0.004 + d); sum[A] += cur[c] * k; w[A] += k; sum[C] += cur[a] * k; w[C] += k; } const nx = new Float32Array(n); for (let i = 0; i < n; i++) { const A = key[i]; nx[i] = w[A] ? cur[i] * 0.35 + sum[A] / w[A] * 0.65 : cur[i]; } cur = nx; } return cur; };
  b.ao = Float32Array.from(lift(Array.from(even(L.vertexAO(b.p, b.n, self, rays || 48, 0.45, 7), b.p, b.n, b.g)))); wb.ao = Float32Array.from(lift(Array.from(even(L.vertexAO(wp, wn, full, rays || 48, 0.25, 9), wp, wn, wb.g)))); return b;
}
module.exports = { aoFor };
