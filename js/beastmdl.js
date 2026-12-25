'use strict';
/* 第二批原創怪物的模型與動作（beastmdl.js）：地獄三頭犬、惡靈戰馬、超大觸手殭屍、樓梯怪。行為在 beasts.js。
   模型事先在 tools/undead/beasts.js 做好（assets/undead/<種類>.bin、.webp 顏色、_n.webp 法線＋光澤、_e.webp 自己發亮的地方）。
   - 骨架跟 undeadmdl.js 一樣記「每根骨頭的世界旋轉 R（相對站好時）＋關節位置 p」，所以彈孔、噴血、打擊判定、屍體化灰、畫面同步都走 undead.js 現成的流程。
   - 四隻腳：每隻腳踩定了就不滑，抬腳時沿弧線跨到預測的落點；走、小跑、狂奔三種步法，轉彎時身體往內傾、脊椎彎。
   - 脖子、尾巴、觸手：彈簧＋鏈條；觸手可以伸向目標、捲住東西。
   - 倒下：所有關節變成一串互相牽著的點（布娃娃），落地後躺定就不再算。 */
(function () {
const UM = G.undeadMdl; if (!UM) return;
const BM = G.beastMdl = { defs: {}, base: 'assets/undead/', ver: 1, KINDS: ['hound', 'steed', 'titan', 'stair'], CTL: {}, REG: {} };
/* 登記一種新的怪物（js/giants/<種類>.js）：ctl 動作、sh 腳底的暗影 [[骨頭, 半徑, 濃度, 站好時的點], …]、light 晚上照亮地面 [[骨頭, 顏色, 半徑, 強度], …] */
BM.reg = function (id, o) { BM.REG[id] = o; if (!BM.KINDS.includes(id)) BM.KINDS.push(id); if (o.ctl) BM.CTL[o.kind || id] = o.ctl; return o; };
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, sqrt = Math.sqrt, atan2 = Math.atan2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, sat = x => x < 0 ? 0 : x > 1 ? 1 : x, smooth = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const angd = a => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; }, frac = x => x - Math.floor(x), rnd = (a, b) => a + Math.random() * (b - a);
BM.u = { clamp, lerp, sat, smooth, angd, frac, rnd };

/* ---------- 3×3 旋轉（列優先，和 undeadmdl.js 同一種排法） ---------- */
function mul(o, oi, a, ai, b, bi) { for (let r = 0; r < 3; r++) { const x = a[ai + r * 3], y = a[ai + r * 3 + 1], z = a[ai + r * 3 + 2]; o[oi + r * 3] = x * b[bi] + y * b[bi + 3] + z * b[bi + 6]; o[oi + r * 3 + 1] = x * b[bi + 1] + y * b[bi + 4] + z * b[bi + 7]; o[oi + r * 3 + 2] = x * b[bi + 2] + y * b[bi + 5] + z * b[bi + 8]; } }
function eul(o, oi, yaw, pit, rol) { // Ry·Rx·Rz：yaw 往左轉（往 +x）、pit 往前彎（朝前的骨頭往下）、rol 往右歪
  const cy = cos(yaw), sy = sin(yaw), cx = cos(pit), sx = sin(pit), cz = cos(rol), sz = sin(rol);
  o[oi] = cy * cz + sy * sx * sz; o[oi + 1] = -cy * sz + sy * sx * cz; o[oi + 2] = sy * cx; o[oi + 3] = cx * sz; o[oi + 4] = cx * cz; o[oi + 5] = -sx; o[oi + 6] = -sy * cz + cy * sx * sz; o[oi + 7] = sy * sz + cy * sx * cz; o[oi + 8] = cy * cx;
}
function axang(o, oi, x, y, z, a) { const c = cos(a), s = sin(a), t = 1 - c; o[oi] = t * x * x + c; o[oi + 1] = t * x * y - s * z; o[oi + 2] = t * x * z + s * y; o[oi + 3] = t * x * y + s * z; o[oi + 4] = t * y * y + c; o[oi + 5] = t * y * z - s * x; o[oi + 6] = t * x * z - s * y; o[oi + 7] = t * y * z + s * x; o[oi + 8] = t * z * z + c; }
function ident(o, oi) { o.fill(0, oi, oi + 9); o[oi] = o[oi + 4] = o[oi + 8] = 1; }
function fromTo(o, ux, uy, uz, vx, vy, vz) { // 把方向 u 轉到 v 的最短旋轉（兩個都是單位向量）
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, d = ux * vx + uy * vy + uz * vz, s = hyp(cx, cy, cz);
  if (s < 1e-9) { if (d > 0) { ident(o, 0); return; } let ax = -uy, ay = ux, az = 0; if (hyp(ax, ay) < 1e-6) { ax = 0; ay = -uz; az = uy; } const l = hyp(ax, ay, az); axang(o, 0, ax / l, ay / l, az / l, PI); return; }
  axang(o, 0, cx / s, cy / s, cz / s, atan2(s, d));
}
function frame(o, oi, ax, ay, az, bx, by, bz) { // 主軸 a、副軸 b（扶正）→ 三軸當成欄
  let l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const k = ax * bx + ay * by + az * bz; bx -= ax * k; by -= ay * k; bz -= az * k; l = hyp(bx, by, bz); if (l < 1e-6) { bx = abs(ay) > 0.9 ? 1 : 0; by = abs(ay) > 0.9 ? 0 : 1; bz = 0; l = 1; } bx /= l; by /= l; bz /= l; const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  o[oi] = ax; o[oi + 3] = ay; o[oi + 6] = az; o[oi + 1] = bx; o[oi + 4] = by; o[oi + 7] = bz; o[oi + 2] = cx; o[oi + 5] = cy; o[oi + 8] = cz;
}
const T9 = new Float64Array(9), U9 = new Float64Array(9), E9 = new Float64Array(9), F1 = new Float64Array(9), F2 = new Float64Array(9), V3 = [0, 0, 0];
BM.m = { mul, eul, axang, ident, fromTo, frame };

/* ---------- 模型檔 ---------- */
const TY = { i16: Int16Array, i8: Int8Array, u16: Uint16Array, u8: Uint8Array, u32: Uint32Array, f32: Float32Array };
/* 檔案裡只存一份、擺很多次的零件（head.rep，沒有就跳過）：一隻手、一節身體各存一份，每擺一次只多記「擺哪裡、跟哪根骨頭」。寫檔的在 tools/undead/rep.js */
/*rep*/BM.unrep = function (head, A) {
  if (A.zz) { /* meta.ix＝2：所有陣列接成一條，用算術編碼壓過（寫的在 tools/undead/rep.js 的 crush） */ const Z = A.zz, TA = [Int16Array, Int8Array, Uint16Array, Uint8Array, Float32Array]; let q = 4, code = (Z[0] << 24 | Z[1] << 16 | Z[2] << 8 | Z[3]) >>> 0, rng = 4294967295;
    for (const [k, t, l, st, w] of head.zz) { const C = TA[t], o = new C(l), s = o.BYTES_PER_ELEMENT, b = s === 1 ? new Uint8Array(o.buffer) : s === 2 ? new Uint16Array(o.buffer) : null, raw = b ? null : new Uint8Array(o.buffer), N = l * (raw ? 4 : s), pr = new Uint16Array(w * 1024).fill(2048); let pv = 0, hb = 0;
      for (let i = 0; i < N; i++) { const c = ((i % w) * 4 + (pv < 3 ? pv : 3)) * 256; let n = 1; while (n < 256) { const p = pr[c + n], bd = (rng >>> 12) * p; if (code < bd) { rng = bd; pr[c + n] = p + ((4096 - p) >> 5); n = n * 2; } else { code = code - bd; rng = rng - bd; pr[c + n] = p - (p >> 5); n = n * 2 + 1; } while (rng < 16777216) { code = (code * 256 + (Z[q++] || 0)) >>> 0; rng = rng * 256; } } n &= 255; pv = n;
        if (raw) raw[i] = n; else if (s === 1) b[i] = st ? (n >> 1 ^ -(n & 1)) + (i >= st ? b[i - st] : 0) : n; else if (i & 1) { const j = i >> 1, d = hb << 8 | n; b[j] = (d >> 1 ^ -(d & 1)) + (j >= st ? b[j - st] : 0); } else hb = n; } A[k] = o; } delete A.zz; }
  if (A.p3) { const n = A.p3.length / 3, P = A.pos = new Int16Array(n * 4), N = A.nor = new Int8Array(n * 4), I = A.si = new Uint8Array(n * 4), S = A.sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const w = A.wi[i] * 8; for (let k = 0; k < 4; k++) { if (k < 3) { P[i * 4 + k] = A.p3[i * 3 + k]; N[i * 4 + k] = A.n3[i * 3 + k]; } I[i * 4 + k] = A.wp[w + k]; S[i * 4 + k] = A.wp[w + 4 + k]; } } delete A.p3; delete A.n3; delete A.wi; delete A.wp; } /* meta.tight：不存沒用到的格子、一樣的骨頭比例只存一次 */
  if (A.ix) { const L = head.rep.src, z = L[L.length - 1], I = A.idx = new Uint16Array(z[2] + z[3]), b = A.ix; let p = 0; const seg = (a, e, h, v0) => { for (let i = a; i < e; i++) { let v = 0, s = 0, x; do { x = b[p++]; v |= (x & 127) << s; s += 7; } while (x > 127); I[i] = h - v - v0; if (!v) h++; } }; seg(0, head.rep.i, 0, 0); for (const [v0, , i0, n] of L) seg(i0, i0 + n, v0, v0); delete A.ix; } /* meta.ix：三角形編號只存跟最大的差多少 */
  const H = head.rep, S = H.src, CP = H.cp, rm = A.rm, lo = head.lo, hi = head.hi, n0 = H.n, b0 = head.legs + head.core; let nv = n0, ni = 0; for (const c of CP) { nv += S[c[0]][1]; ni += S[c[0]][3]; }
  const grow = (a, k) => { const o = new a.constructor(nv * k); o.set(a.subarray(0, n0 * k)); return o; }, P = grow(A.pos, 4), Q = grow(A.nor, 4), T = grow(A.uv, 2), C = grow(A.col, 4), B = grow(A.si, 4), W = grow(A.sw, 4), I = new Uint16Array(H.i + ni); I.set(A.idx.subarray(0, b0)); I.set(A.idx.subarray(b0, H.i), b0 + ni); let v = n0, w = b0; const M = new Float64Array(12), bw = new Float64Array(256), us = [];
  for (const [si, m0, sl, fl, r, g, b] of CP) { const [s0, sn, i0, il] = S[si], tint = [r, g, b];
    for (let i = 0; i < sn; i++) { const a = s0 + i, q = v + i; M.fill(0); us.length = 0; for (let k = 0; k < 4; k++) { const x = A.sw[a * 4 + k] / 255; if (!x) continue; const L = sl[A.si[a * 4 + k]], o = (m0 + L[0]) * 12; for (let j = 0; j < 12; j++) M[j] += rm[o + j] * x; for (let j = 1; j < L.length; j += 2) { if (!bw[L[j]]) us.push(L[j]); bw[L[j]] += L[j + 1] * x; } }
      const c = [0, 1, 2].map(k => (A.pos[a * 4 + k] + 32767) / 65534 * (H.hi[k] - H.lo[k]) + H.lo[k]), e = [A.nor[a * 4], A.nor[a * 4 + 1], A.nor[a * 4 + 2]], n = [0, 0, 0]; for (let k = 0; k < 3; k++) { const z = k * 4, y = M[z] * c[0] + M[z + 1] * c[1] + M[z + 2] * c[2] + M[z + 3]; P[q * 4 + k] = Math.max(-32767, Math.min(32767, Math.round((y - lo[k]) / (hi[k] - lo[k]) * 65534 - 32767))); n[k] = M[z] * e[0] + M[z + 1] * e[1] + M[z + 2] * e[2]; C[q * 4 + k] = Math.min(255, A.col[a * 4 + k] * tint[k]); } const l = Math.hypot(n[0], n[1], n[2]) || 1; for (let k = 0; k < 3; k++) Q[q * 4 + k] = Math.round(n[k] / l * 127); C[q * 4 + 3] = A.col[a * 4 + 3]; T[q * 2] = A.uv[a * 2]; T[q * 2 + 1] = A.uv[a * 2 + 1];
      us.sort((x, y) => bw[y] - bw[x]); let t = 0, z = 0; for (let k = 0; k < us.length && k < 4; k++) t += bw[us[k]]; for (let k = 0; k < us.length && k < 4; k++) { B[q * 4 + k] = us[k]; z += W[q * 4 + k] = Math.round(bw[us[k]] / t * 255); } W[q * 4] += 255 - z; for (const k of us) bw[k] = 0; }
    for (let t = 0; t < il; t += 3) { I[w++] = v + A.idx[i0 + t]; I[w++] = v + A.idx[i0 + t + (fl ? 2 : 1)]; I[w++] = v + A.idx[i0 + t + (fl ? 1 : 2)]; } v += sn; }
  Object.assign(A, { pos: P, nor: Q, uv: T, col: C, si: B, sw: W, idx: I }); delete A.rm; head.core += ni; delete head.rep;
  if (head.meta && head.meta.sm) BM.round(head, A, typeof G !== 'undefined' && G.touch && G.touch.on ? 1 : head.meta.sm);
};
/* 輪廓變圓（meta.sm＝細分幾次，沒寫就完全不動）：載入時把彎的地方的長邊從中間切開、照兩端的法線往外推成弧，檔案不會變大。
   頂點顏色第四格剛好是 1 的地方（方的鐵片）不切。用同一個位置、同一個法線算，所以貼圖接縫不會裂開。 */
BM.round = function (head, A, lv) {
  const lo = head.lo, hi = head.hi, kx = lo.map((x, i) => (hi[i] - x) / 65534), bw = new Float64Array(256), low = A.idx.slice(0, head.legs + head.core + (head.stump || 0)); /* 磨圓以前的那一份：走遠了換回來用（頂點還是同一批，不多佔記憶體；horde.js 的 HD.detail 切換） */
  for (let ps = 0; ps < lv; ps++) {
    const n0 = A.pos.length / 4, P0 = A.pos, N0 = A.nor, C0 = A.col, mp = new Map(), E = [], S = []; let nv = n0;
    const mid = (a, b) => {
      if (a > b) { const t = a; a = b; b = t; } const key = a * 65536 + b, m = mp.get(key); if (m !== undefined) return m; let r = -1; if (C0[a * 4 + 3] !== 1 && C0[b * 4 + 3] !== 1) {
        const i = a * 4, j = b * 4, dx = (P0[j] - P0[i]) * kx[0], dy = (P0[j + 1] - P0[i + 1]) * kx[1], dz = (P0[j + 2] - P0[i + 2]) * kx[2], L = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (L > 0.03) { let ax = N0[i], ay = N0[i + 1], az = N0[i + 2], bx = N0[j], by = N0[j + 1], bz = N0[j + 2]; const la = Math.sqrt(ax * ax + ay * ay + az * az) || 1, lb = Math.sqrt(bx * bx + by * by + bz * bz) || 1; ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb; const cs = ax * bx + ay * by + az * bz;
          if (cs < 0.985 && cs > -0.25) { const f = x => Math.asin(Math.max(-1, Math.min(1, x))), s = L / 2 * Math.tan((f(-(dx * ax + dy * ay + dz * az) / L) + f((dx * bx + dy * by + dz * bz) / L)) / 4); if (Math.abs(s) > (ps ? head.meta.smt || 0.011 /* meta.smt（可不寫）：第二次細分的門檻（公尺），越小越圓、面越多 */ : 0.004)) {
            let mx = ax + bx, my = ay + by, mz = az + bz; const q = (mx * dx + my * dy + mz * dz) / (L * L); let ox = mx - dx * q, oy = my - dy * q, oz = mz - dz * q; const lo2 = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1, lm = Math.sqrt(mx * mx + my * my + mz * mz) || 1; r = nv++; E.push(a, b); S.push(s * ox / lo2, s * oy / lo2, s * oz / lo2, mx / lm, my / lm, mz / lm); } } } }
      mp.set(key, r); return r;
    };
    const cut = (from, len) => { const o = [], I = A.idx; for (let t = from; t < from + len; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (nv > 65000) { o.push(a, b, c); continue; } const p = mid(a, b), q = mid(b, c), r = mid(c, a), k = (p >= 0 ? 1 : 0) + (q >= 0 ? 2 : 0) + (r >= 0 ? 4 : 0); if (!k) o.push(a, b, c); else if (k === 7) o.push(a, p, r, p, b, q, r, q, c, p, q, r); else if (k === 1) o.push(a, p, c, p, b, c); else if (k === 2) o.push(a, b, q, a, q, c); else if (k === 4) o.push(a, b, r, r, b, c); else if (k === 3) o.push(p, b, q, a, p, q, a, q, c); else if (k === 6) o.push(r, q, c, a, b, q, a, q, r); else o.push(a, p, r, p, b, c, p, c, r); } return o; };
    const l0 = head.legs, c0 = head.core, s0 = head.stump || 0, p0 = head.prop || 0, I1 = cut(l0, c0), I2 = p0 ? cut(l0 + c0 + s0, p0) : [], idx = new Uint16Array(l0 + I1.length + s0 + I2.length); if (nv === n0) return;
    idx.set(A.idx.subarray(0, l0)); idx.set(I1, l0); idx.set(A.idx.subarray(l0 + c0, l0 + c0 + s0), l0 + I1.length); idx.set(I2, l0 + I1.length + s0); head.core = I1.length; if (p0) head.prop = I2.length; A.low = low;
    const grow = (a, k) => { const o = new a.constructor(nv * k); o.set(a.subarray(0, n0 * k)); return o; }, P = grow(A.pos, 4), N = grow(A.nor, 4), T = grow(A.uv, 2), C = grow(A.col, 4), B = grow(A.si, 4), W = grow(A.sw, 4);
    for (let e = 0; e * 2 < E.length; e++) { const a = E[e * 2], b = E[e * 2 + 1], v = n0 + e, us = []; for (let k = 0; k < 3; k++) { P[v * 4 + k] = Math.max(-32767, Math.min(32767, Math.round((P0[a * 4 + k] + P0[b * 4 + k]) / 2 + S[e * 6 + k] / kx[k]))); N[v * 4 + k] = Math.round(S[e * 6 + 3 + k] * 127); C[v * 4 + k] = (C0[a * 4 + k] + C0[b * 4 + k] + 1) >> 1; } C[v * 4 + 3] = (C0[a * 4 + 3] + C0[b * 4 + 3]) >> 1; for (let k = 0; k < 2; k++) T[v * 2 + k] = (A.uv[a * 2 + k] + A.uv[b * 2 + k] + 1) >> 1;
      for (const i of [a, b]) for (let k = 0; k < 4; k++) { const w = A.sw[i * 4 + k], g = A.si[i * 4 + k]; if (w) { if (!bw[g]) us.push(g); bw[g] += w; } } us.sort((x, y) => bw[y] - bw[x]); let t = 0, z = 0; const m = Math.min(4, us.length); for (let k = 0; k < m; k++) t += bw[us[k]]; for (let k = 0; k < m; k++) { B[v * 4 + k] = us[k]; z += W[v * 4 + k] = Math.round(bw[us[k]] / t * 255); } W[v * 4] += 255 - z; for (const g of us) bw[g] = 0; }
    Object.assign(A, { pos: P, nor: N, uv: T, col: C, si: B, sw: W, idx });
  }
};/*rep*/
BM.parse = function (buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), off = 4 + n, A = {};
  for (const k in head.arr) { const [t, o, l] = head.arr[k], C = TY[t] || self[t]; A[k] = new C(buf.slice(off + o, off + o + l * C.BYTES_PER_ELEMENT)); }
  if (head.rep) BM.unrep(head, A);
  const meta = head.meta || {}, def = { id: head.id, A, legs: head.legs, core: head.core, stump: head.stump || 0, prop: head.prop || 0, bones: head.bones, par: Int16Array.from(head.par), big: true, beast: true, meta, kind: meta.kind || head.id }, nb = def.nb = def.bones.length, bi = def.bi = {}; def.bones.forEach((b, i) => bi[b] = i);
  const J = def.J = new Float64Array(nb * 3); def.bones.forEach((b, i) => { for (let k = 0; k < 3; k++) J[i * 3 + k] = head.J[b][k]; });
  const lo = head.lo, hi = head.hi, c = def.c = lo.map((x, i) => (x + hi[i]) / 2), half = def.half = max(...lo.map((x, i) => (hi[i] - x) / 2)), P = A.pos; for (let i = 0; i < P.length; i += 4) for (let k = 0; k < 3; k++) { const v = (P[i + k] + 32767) / 65534 * (hi[k] - lo[k]) + lo[k]; P[i + k] = Math.round((v - c[k]) / half * 32767); }
  def.j = b => [J[bi[b] * 3], J[bi[b] * 3 + 1], J[bi[b] * 3 + 2]];
  // 每根骨頭站好時指向哪裡（第一個子骨頭，沒有就看 tip）
  const kids = def.kids = Array.from({ length: nb }, () => []); for (let i = 0; i < nb; i++) if (def.par[i] >= 0) kids[def.par[i]].push(i);
  const d0 = def.d0 = new Float64Array(nb * 3), bl = def.bl = new Float64Array(nb), tip = meta.tip || {}, tips = def.tips = [];
  for (let i = 0; i < nb; i++) { const b = def.bones[i], k = (meta.aimKid && meta.aimKid[b] && bi[meta.aimKid[b]] !== undefined) ? bi[meta.aimKid[b]] : kids[i][0]; let e = null; if (tip[b]) e = tip[b]; else if (k !== undefined) e = [J[k * 3], J[k * 3 + 1], J[k * 3 + 2]]; if (tip[b] && !kids[i].length) tips.push([i, tip[b]]); let x = 0, y = 1, z = 0, l = 0.1; if (e) { x = e[0] - J[i * 3]; y = e[1] - J[i * 3 + 1]; z = e[2] - J[i * 3 + 2]; l = hyp(x, y, z) || 0.1; } else { const p = def.par[i]; if (p >= 0) { x = J[i * 3] - J[p * 3]; y = J[i * 3 + 1] - J[p * 3 + 1]; z = J[i * 3 + 2] - J[p * 3 + 2]; l = hyp(x, y, z) || 0.1; } } d0[i * 3] = x / l; d0[i * 3 + 1] = y / l; d0[i * 3 + 2] = z / l; bl[i] = l; }
  def.H = meta.H || 2; if (meta.kind === 'stair') meta.R = 3.8; /* 手臂舉起來會超出樓梯很多 */ def.rayR = meta.R || 0; def.dist = (a, b) => { const i = bi[a] * 3, j = bi[b] * 3; return hyp(J[i] - J[j], J[i + 1] - J[j + 1], J[i + 2] - J[j + 2]); };
  return def;
};
BM.load = function (id) {
  const L = BM.defs[id]; if (L) return L.p; const e = BM.defs[id] = { id, def: null, fail: false }, ph = !!(G.touch && G.touch.on);
  const img = (f, srgb) => new Promise((ok, no) => new THREE.TextureLoader().load(BM.base + f + '?v=' + BM.ver, t => { if (ph && t.image.width > 512) { const c = document.createElement('canvas'), k = 2; c.width = t.image.width / k; c.height = t.image.height / k; const x = c.getContext('2d'); x.drawImage(t.image, 0, 0, c.width, c.height); t.dispose(); t = new THREE.CanvasTexture(c); t.premultiplyAlpha = false; } if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = ph ? 1 : 4; t.needsUpdate = true; ok(t); }, undefined, no));
  e.p = Promise.all([fetch(BM.base + id + '.bin?v=' + BM.ver).then(r => { if (!r.ok) throw new Error(id + ' ' + r.status); return r.arrayBuffer(); }), img(id + '.webp', true), img(id + '_n.webp', false), img(id + '_e.webp', false)]).then(([b, map, nrm, em]) => { const d = BM.parse(b); d.map = map; d.nrm = nrm; d.em = em; geo(d); return e.def = d; }).catch(err => { e.fail = true; console.warn('怪物模型載入失敗', id, err); throw err; }); e.p.catch(() => {}); return e.p;
};
BM.ready = id => !!(BM.defs[id] && BM.defs[id].def);
/* 很久沒出現的種類：把貼圖、網格從顯示卡記憶體收掉，下次要用再載入（瀏覽器有快取） */
BM.unload = id => { const L = BM.defs[id], d = L && L.def; if (!d) return false; for (const t of [d.map, d.nrm, d.em]) if (t && t.dispose) t.dispose(); if (d.geo) d.geo.dispose(); if (d.geoM) d.geoM.dispose(); if (d.geoP) d.geoP.dispose(); delete BM.defs[id]; return true; };
/* 跟身體同一個檔案裡的小東西（丟出去的招牌、石塊）：一個普通的網格 */
BM.prop = function (d, v) { if (!d.prop) return null; if (!d.geoP) { const g = d.geoP = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) g.setAttribute(k, d.geo.attributes[k]); g.setIndex(d.geo.index); g.setDrawRange(d.legs + d.core + d.stump, d.prop); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3); } const o = new THREE.Group(), m = new THREE.Mesh(d.geoP, BM.material(d, v || {})); m.matrixAutoUpdate = false; m.matrix.copy(d.bind); m.castShadow = true; m.frustumCulled = false; o.add(m); o.userData.free = () => m.material.dispose(); return o; };
/* 同步做出模型（自我測試用：網格已經讀進來，貼圖可以先給一個灰點） */
BM.build = function (buf, map, nrm, em) { const d = BM.parse(buf); d.map = map; d.nrm = nrm; d.em = em; geo(d); return d; };
function geo(d) {
  const A = d.A, BA = THREE.BufferAttribute, q = new THREE.BufferGeometry(), R0 = d.meta.R || d.H * 1.15;
  q.setAttribute('position', new BA(A.pos, 4, true)); q.setAttribute('normal', new BA(A.nor, 4, true)); q.setAttribute('uv', new BA(A.uv, 2, true)); q.setAttribute('color', new BA(A.col, 4, true)); q.setAttribute('skinIndex', new BA(A.si, 4, false)); q.setAttribute('skinWeight', new BA(A.sw, 4, true)); q.setIndex(new BA(A.idx, 1));
  q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, d.H * 0.4, 0), R0); q.boundingBox = new THREE.Box3(new THREE.Vector3(-R0, -0.5, -R0), new THREE.Vector3(R0, R0, R0)); q.setDrawRange(0, d.legs + d.core + d.stump);
  d.geo = q; d.bind = new THREE.Matrix4().makeScale(d.half, d.half, d.half).setPosition(d.c[0], d.c[1], d.c[2]);
}

/* ---------- 材質：顏色貼圖＋法線＋光澤；_e 貼圖亮的地方自己發光（岩漿裂縫、鬼火）；晚上從鏡頭補一點冷光（跟殭屍一樣） ---------- */
/* 近看的細紋（毛孔、細皺、顆粒）：一張可以無縫接起來的小圖，全部怪物共用；離遠了就淡掉。大怪物的貼圖每公分只有一個點，靠這層近看才不會糊 */
let DT = null; const ZK = new THREE.Vector3(1, 0, 0);
function detTex() {
  if (DT) return DT; const N = 256, h = new Float32Array(N * N), a = new Uint8Array(N * N * 4); let sd = 7; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const lay = (n, k) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rn() * 2 - 1; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * n, v = y / N * n, X = u | 0, Y = v | 0, X1 = (X + 1) % n, Y1 = (Y + 1) % n; let fx = u - X, fy = v - Y; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); h[y * N + x] += k * ((g[Y * n + X] * (1 - fx) + g[Y * n + X1] * fx) * (1 - fy) + (g[Y1 * n + X] * (1 - fx) + g[Y1 * n + X1] * fx) * fy); } };
  lay(9, 0.35); lay(23, 0.4); lay(61, 0.35); lay(128, 0.22);
  { const n = 26, c = []; for (let i = 0; i < n * n; i++) c.push([rn(), rn(), rn()]); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * n, v = y / N * n, X = u | 0, Y = v | 0; let d = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = c[((Y + j + n) % n) * n + (X + i + n) % n], e = Math.hypot(X + i + q[0] - u, Y + j + q[1] - v) + q[2] * 0.25; if (e < d) d = e; } h[y * N + x] -= 0.75 * Math.max(0, 1 - d / 0.32); } } // 毛孔、小坑
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (i, j) => h[((y + j + N) % N) * N + (x + i + N) % N], gx = (at(1, 0) - at(-1, 0)) * 0.9, gy = (at(0, 1) - at(0, -1)) * 0.9, l = Math.hypot(gx, gy, 1), i = (y * N + x) * 4; a[i] = (-gx / l * 0.5 + 0.5) * 255; a[i + 1] = (-gy / l * 0.5 + 0.5) * 255; a[i + 2] = clamp(0.5 + h[y * N + x] * 0.42, 0, 1) * 255; a[i + 3] = 255; }
  DT = new THREE.DataTexture(a, N, N, THREE.RGBAFormat); DT.wrapS = DT.wrapT = THREE.RepeatWrapping; DT.magFilter = THREE.LinearFilter; DT.minFilter = THREE.LinearMipmapLinearFilter; DT.generateMipmaps = true; DT.anisotropy = 2; DT.needsUpdate = true; return DT;
}
BM.detTex = detTex;
const NOISE = 'float uh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float un(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(uh(i), uh(i + vec2(1.0, 0.0)), f.x), mix(uh(i + vec2(0.0, 1.0)), uh(i + vec2(1.0, 1.0)), f.x), f.y); }';
BM.material = function (d, v) {
  const m = new THREE.MeshPhongMaterial({ map: d.map, normalMap: d.nrm, normalScale: new THREE.Vector2(1.15, 1.15), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, shininess: 40, specular: d.meta.spec !== undefined ? d.meta.spec : 0x6a6660 }); m.alphaToCoverage = !(G.touch && G.touch.on);
  const u = m.userData.u = { uSkin: { value: new THREE.Vector3(...(v.skin || [1, 1, 1])) }, uBlood: { value: new THREE.Vector3((v.seed || 1) * 17.3 % 31, (v.seed || 1) * 7.7 % 29, v.blood || 0) }, uGlow: { value: new THREE.Vector3(...(v.glow || [0, 0, 0])) }, uEmit: { value: new THREE.Vector3(...(v.emit || [1, 1, 1])) }, uEmK: { value: v.emK === undefined ? 1 : v.emK }, uGone: { value: 0 }, uHot: { value: 0 }, uFill: UM.fill, uFar: UM.far, uLift: UM.lift, uFillK: { value: 1 }, uEm: { value: d.em } }, dk = d.meta.det; if (dk) { u.uDet = { value: dk[4] && BM.detStone ? BM.detStone() : detTex() }; u.uDetK = { value: new THREE.Vector3(dk[0], dk[1], dk[2]) }; }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = (dk ? 'uniform sampler2D uDet; uniform vec3 uDetK;\n' : '') + 'uniform vec3 uSkin, uBlood, uGlow, uFill, uEmit; uniform float uGone, uHot, uFar, uLift, uFillK, uEmK; uniform sampler2D uEm;\n' + NOISE + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', () => `float uVa = vColor.a; vec3 uTx = diffuseColor.rgb; diffuseColor.rgb *= vColor.rgb * uSkin;${dk ? (dk[4] ? /* meta.det 第五個值（可不寫）＝1：磨石子的小石粒（貼圖用 BM.detStone），亮的地方（肉、銅條）不加 */ ' vec4 uDt = texture2D(uDet, vUv * uDetK.x); float uDn = (1.0 - smoothstep(18.0, 60.0, length(vViewPosition))) * (1.0 - smoothstep(0.2, 0.31, texture2D(normalMap, vUv).b));' : ' vec3 uDt = texture2D(uDet, vUv * uDetK.x).rgb; float uDn = 1.0 - smoothstep(8.0, 26.0, length(vViewPosition));') + (dk[3] ? ' uDn *= step(' + dk[3].toFixed(4) + ', vUv.y);' : '') + (dk[4] ? ' diffuseColor.rgb *= 1.0 + ((uDt.b - 0.5) * 2.0 * uDetK.z + (uDt.a - 0.5) * vec3(0.5, -0.04, -0.46)) * uDn;' : ' diffuseColor.rgb *= 1.0 + (uDt.b - 0.5) * 2.0 * uDetK.z * uDn;') : ''}
  float uWet = 0.0; if (uBlood.z > 0.0) { float n1 = un(vUv * vec2(38.0, 19.0) + uBlood.xy) * 0.6 + un(vUv * vec2(96.0, 48.0) + uBlood.yx) * 0.4; uWet = smoothstep(1.0 - uBlood.z, 1.12 - uBlood.z, n1) * 0.85; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.006, 0.006), uWet); }
  if (uLift < 1.0 && uFillK > 0.5) { float l0 = max(0.002, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))); diffuseColor.rgb *= min(2.4, pow(l0, uLift - 1.0)); }
  if (uGone > 0.0) { float g = un(vUv * vec2(120.0, 60.0)) * 0.7 + un(vUv * vec2(300.0, 150.0)) * 0.3; if (g < uGone) discard; diffuseColor.rgb *= smoothstep(uGone, uGone + 0.22, g) * 0.9 + 0.1; }`)
      .replace('#include <specularmap_fragment>', () => 'vec4 uNt = texture2D(normalMap, vUv); float uGl = clamp(uNt.b + uWet * 0.25, 0.0, 1.0); float specularStrength = uGl * uGl * 1.5;')
      .replace('#include <normal_fragment_maps>', () => 'vec3 mapN; mapN.xy = (uNt.xy * 2.0 - 1.0) * normalScale;' + (dk ? ' mapN.xy += (uDt.xy * 2.0 - 1.0) * uDetK.y * uDn;' : '') + ' mapN.z = sqrt(max(0.04, 1.0 - dot(mapN.xy, mapN.xy))); normal = perturbNormal2Arb(-vViewPosition, normal, mapN, faceDirection);')
      .replace('#include <lights_phong_fragment>', () => '#include <lights_phong_fragment>\n material.specularShininess = mix(9.0, 70.0, uGl);')
      .replace('#include <emissivemap_fragment>', () => `float uE = texture2D(uEm, vUv).r; totalEmissiveRadiance += uTx * uEmit * uE * uE * uEmK * (1.0 - uGone) + diffuseColor.rgb * uGlow * uVa + vec3(0.9, 0.12, 0.05) * uHot;
  { float nv = abs(dot(normalize(vViewPosition), normal)), rim = 1.0 - nv, fk = 1.0 + uFar * smoothstep(8.0, 30.0, length(vViewPosition)); totalEmissiveRadiance += uFillK * (diffuseColor.rgb * uFill * fk * (0.25 + 0.75 * nv * nv + 0.6 * rim * rim) + vec3(0.5, 0.6, 0.75) * uFill * uGl * uGl * 0.22 * pow(nv, 12.0)); }`);
  };
  m.customProgramCacheKey = () => dk ? 'beastD' + (dk[3] || '') + (dk[4] ? 'S' : '') : 'beast'; return m;
};

/* ---------- 骨架 ---------- */
class Rig {
  constructor(def, o) {
    o = o || {}; this.def = def; const nb = this.nb = def.nb; this.R = new Float64Array(nb * 9); this.p = new Float64Array(nb * 3); this.sc = new Float64Array(nb).fill(1); this.s = o.scale || 1; this.gy = o.gy || (() => 0);
    for (let i = 0; i < nb; i++) { ident(this.R, i * 9); for (let k = 0; k < 3; k++) this.p[i * 3 + k] = def.J[i * 3 + k] * this.s; }
    this.loc = new Float64Array(nb * 3); this.done = new Uint8Array(nb); this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.mode = 'stand'; this.act = null; this.ph = 0; this.stepped = 0; this.feet = []; this.hands = []; this.look = null; this.alert = 0; this.g = { drag: 0 }; this.first = true; this.pulse = 0; this.beat = 0; this.frozen = false; this.rag = null; this.landed = []; this.wall = null;
    this.ctl = BM.CTL[def.kind]; this.st = {}; if (this.ctl && this.ctl.init) this.ctl.init(this);
  }
  place(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw || 0; this.y = this.gy(x, z); this.first = true; if (this.ctl && this.ctl.place) this.ctl.place(this); }
  play(k, dur, o) { this.act = Object.assign({ k, t: 0, dur, u: 0 }, o || {}); return this.act; }
  setMode(m) { if (m === 'rag') return; this.mode = m === 'stand' || m === 'crouch' || m === 'feed' || m === 'crawl' || m === 'sit' || m === 'prone' ? 'stand' : m; }
  kick() {}
  react(part, dx, dz, pow) { if (this.ctl && this.ctl.react) this.ctl.react(this, part, dx, dz, pow); }
  step(dt, speed) { if (this.mode === 'rag') { if (!this.rag || !this.rag.custom) return this.ragStep(dt); if (this.frozen) return false; this.rag.t += dt; this.ctl.pose(this, dt, 0); return true; } if (!this.ctl) return false; this.landed.length = 0; const A = this.act; if (A) { A.t += dt; A.u = A.t / A.dur; if (A.u >= 1) { if (A.loop) { A.t -= A.dur; A.u = A.t / A.dur; } else this.act = null; } } const q = this.ctl.pose(this, dt, speed || 0); this.first = false; return q !== false; }
  /* 基本動作：子骨頭跟著父骨頭；loc＝相對父骨頭再轉多少（站好時的軸） */
  fk(i) { const J = this.def.J, R = this.R, p = this.p, s = this.s, pi = this.def.par[i], a = i * 3, b = pi * 3, m = pi * 9, x = (J[a] - J[b]) * s, y = (J[a + 1] - J[b + 1]) * s, z = (J[a + 2] - J[b + 2]) * s; p[a] = p[b] + R[m] * x + R[m + 1] * y + R[m + 2] * z; p[a + 1] = p[b + 1] + R[m + 3] * x + R[m + 4] * y + R[m + 5] * z; p[a + 2] = p[b + 2] + R[m + 6] * x + R[m + 7] * y + R[m + 8] * z; }
  rot(i, yaw, pit, rol) { const pi = this.def.par[i]; eul(E9, 0, yaw, pit, rol); mul(this.R, i * 9, this.R, pi * 9, E9, 0); }
  inherit(i) { const l = this.loc, k = i * 3; this.rot(i, l[k], l[k + 1], l[k + 2]); this.fk(i); }
  /* 把骨頭從現在的方向（通常是跟著父骨頭的方向）擺過去指向 t；w＜1 只擺一部分 */
  aim(i, tx, ty, tz, w) { const R = this.R, d = this.def.d0, k = i * 3, r = i * 9, cx = R[r] * d[k] + R[r + 1] * d[k + 1] + R[r + 2] * d[k + 2], cy = R[r + 3] * d[k] + R[r + 4] * d[k + 1] + R[r + 5] * d[k + 2], cz = R[r + 6] * d[k] + R[r + 7] * d[k + 1] + R[r + 8] * d[k + 2]; let x = tx - this.p[k], y = ty - this.p[k + 1], z = tz - this.p[k + 2], l = hyp(x, y, z); if (l < 1e-6) return; x /= l; y /= l; z /= l; if (w !== undefined && w < 1) { x = lerp(cx, x, w); y = lerp(cy, y, w); z = lerp(cz, z, w); l = hyp(x, y, z) || 1; x /= l; y /= l; z /= l; } fromTo(U9, cx, cy, cz, x, y, z); mul(T9, 0, U9, 0, R, r); for (let q = 0; q < 9; q++) R[r + q] = T9[q]; }
  /* 兩節的關節（大腿、小腿）：a 根、b 中間、c 末端；末端到 t，中間的關節往 pole 那邊彎 */
  ik2(a, b, c, tx, ty, tz, px, py, pz) {
    const J = this.def.J, p = this.p, s = this.s, l1 = this.def.dist(this.def.bones[a], this.def.bones[b]) * s, l2 = this.def.dist(this.def.bones[b], this.def.bones[c]) * s, A = a * 3; let dx = tx - p[A], dy = ty - p[A + 1], dz = tz - p[A + 2], d = hyp(dx, dy, dz); const dmax = (l1 + l2) * 0.999, dmin = abs(l1 - l2) * 1.02 + 1e-3; if (d < 1e-6) return; dx /= d; dy /= d; dz /= d; d = clamp(d, dmin, dmax);
    let k = px * dx + py * dy + pz * dz, mx = px - dx * k, my = py - dy * k, mz = pz - dz * k, ml = hyp(mx, my, mz); if (ml < 1e-6) { mx = 0; my = 1; mz = 0; ml = 1; } mx /= ml; my /= ml; mz /= ml; const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = sqrt(1 - ca * ca), kx = p[A] + dx * l1 * ca + mx * l1 * sa, ky = p[A + 1] + dy * l1 * ca + my * l1 * sa, kz = p[A + 2] + dz * l1 * ca + mz * l1 * sa;
    this.aimAt(a, b, kx, ky, kz); this.inheritRaw(b); this.aimAt(b, c, p[A] + dx * d, p[A + 1] + dy * d, p[A + 2] + dz * d); this.inheritRaw(c); return d;
  }
  /* 讓 a→b 這段指向 t（不管 a 的主子骨頭是哪一根） */
  aimAt(a, b, tx, ty, tz) { const J = this.def.J, R = this.R, r = a * 9, A = a * 3, B = b * 3; let ux = J[B] - J[A], uy = J[B + 1] - J[A + 1], uz = J[B + 2] - J[A + 2]; const ul = hyp(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; const cx = R[r] * ux + R[r + 1] * uy + R[r + 2] * uz, cy = R[r + 3] * ux + R[r + 4] * uy + R[r + 5] * uz, cz = R[r + 6] * ux + R[r + 7] * uy + R[r + 8] * uz; let x = tx - this.p[A], y = ty - this.p[A + 1], z = tz - this.p[A + 2]; const l = hyp(x, y, z); if (l < 1e-6) return; fromTo(U9, cx, cy, cz, x / l, y / l, z / l); mul(T9, 0, U9, 0, R, r); for (let q = 0; q < 9; q++) R[r + q] = T9[q]; }
  inheritRaw(i) { const pi = this.def.par[i]; for (let q = 0; q < 9; q++) this.R[i * 9 + q] = this.R[pi * 9 + q]; this.fk(i); }
  /* 整組動作：沒有特別處理的骨頭都照 loc 跟著父骨頭；chain[i] 是某根骨頭開始的特別處理（腳、脖子、觸手） */
  pass(rootFn, chain) { const nb = this.nb, par = this.def.par, dn = this.done; dn.fill(0); for (let i = 0; i < nb; i++) { if (dn[i]) continue; if (par[i] < 0) { rootFn(i); dn[i] = 1; continue; } const f = chain && chain[i]; if (f) { f(i); continue; } this.inherit(i); dn[i] = 1; } }
  wp(i, o) { o = o || V3; o[0] = this.p[i * 3]; o[1] = this.p[i * 3 + 1]; o[2] = this.p[i * 3 + 2]; return o; }
  /* 某根骨頭上站好時的某一點，現在在哪裡 */
  at(b, v, o) { const i = typeof b === 'number' ? b : this.def.bi[b] !== undefined ? this.def.bi[b] : this.alias(b), R = this.R, J = this.def.J, s = this.s * this.sc[i], x = (v[0] - J[i * 3]) * s, y = (v[1] - J[i * 3 + 1]) * s, z = (v[2] - J[i * 3 + 2]) * s, r = i * 9; o = o || {}; o.x = this.p[i * 3] + R[r] * x + R[r + 1] * y + R[r + 2] * z; o.y = this.p[i * 3 + 1] + R[r + 3] * x + R[r + 4] * y + R[r + 5] * z; o.z = this.p[i * 3 + 2] + R[r + 6] * x + R[r + 7] * y + R[r + 8] * z; return o; }
  alias(b) { const a = this.def.meta.alias; let i = a && a[b] !== undefined ? this.def.bi[a[b]] : undefined; if (i === undefined) i = 0; return i; }
  pt(b, o) { const i = (this.def.bi[b] !== undefined ? this.def.bi[b] : this.alias(b)) * 3; o = o || {}; o.x = this.p[i]; o.y = this.p[i + 1]; o.z = this.p[i + 2]; return o; }
  skin(M, ox, oy, oz) { const R = this.R, p = this.p, J = this.def.J; for (let i = 0, n = this.nb; i < n; i++) { const r = i * 9, j = i * 3, o = i * 16, k = this.s * this.sc[i], a = J[j], b = J[j + 1], c = J[j + 2]; for (let q = 0; q < 3; q++) { const x = R[r + q * 3] * k, y = R[r + q * 3 + 1] * k, z = R[r + q * 3 + 2] * k; M[o + q] = x; M[o + 4 + q] = y; M[o + 8 + q] = z; M[o + 12 + q] = p[j + q] - (q ? q === 1 ? oy : oz : ox) - x * a - y * b - z * c; } M[o + 3] = M[o + 7] = M[o + 11] = 0; M[o + 15] = 1; } }
  /* 射線打到哪裡：{t, part, bone}；caps＝[起點骨頭, 終點骨頭, 半徑, 終點（站好時的座標）, 部位, 球] */
  ray(ox, oy, oz, dx, dy, dz, far) {
    const c = this.def.meta.caps || [], p = this.p, s = this.s, b = this.def.bi; let best = null, bt = far;
    for (const q of c) { const a = b[q[0]] * 3, e = b[q[1]] * 3; if (a === undefined || isNaN(a)) continue; let x0 = p[a], y0 = p[a + 1], z0 = p[a + 2], x1 = p[e], y1 = p[e + 1], z1 = p[e + 2]; if (q[3]) { const m = this.at(q[0], q[3], RO); x1 = m.x; y1 = m.y; z1 = m.z; if (q[0] === q[1] && q[5]) { x0 = x1; y0 = y1; z0 = z1; } } const t = UM.rayCap(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1, q[2] * s); if (t > 0 && t < bt) { bt = t; best = q; } }
    return best ? { t: bt, part: best[4], bone: best[0] } : null;
  }
  /* ---------- 布娃娃 ---------- */
  ragdoll(o) {
    if (this.ctl && this.ctl.die) { this.ctl.die(this, o || {}); this.mode = 'rag'; this.frozen = false; this.act = null; this.rag = { P: this.p, hit: 0, t: 0, still: 0, custom: true }; return; }
    o = o || {}; const def = this.def, nb = this.nb, tips = def.tips, N = nb + tips.length, P = new Float64Array(N * 3), O = new Float64Array(N * 3), h = 1 / 60, st = this.st;
    for (let i = 0; i < nb; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = this.p[i * 3 + k]; tips.forEach(([b, v], j) => { const m = this.at(b, v, RO), q = (nb + j) * 3; P[q] = m.x; P[q + 1] = m.y; P[q + 2] = m.z; });
    const bvx = (st.vx || 0) * 0.8 + (o.vx || 0), bvz = (st.vz || 0) * 0.8 + (o.vz || 0), H = def.H * this.s, y0 = this.y, cx = this.x, cz = this.z, sp = o.spin || 0;
    for (let i = 0; i < N; i++) { const q = i * 3, hy = sat((P[q + 1] - y0) / H), up = o.high || 0, bk = o.buckle || 0; let vx = bvx * (1 + up * hy), vy = (o.vy || 0) * (0.4 + hy) - bk * (1 - hy) * 1.5, vz = bvz * (1 + up * hy); vx += -(P[q + 2] - cz) * sp; vz += (P[q] - cx) * sp; O[q] = P[q] - vx * h; O[q + 1] = P[q + 1] - vy * h; O[q + 2] = P[q + 2] - vz * h; }
    if (!def.ragC) buildRag(def); this.rag = { P, O, N, t: 0, still: 0, hit: 0, acc: 0, mx: 0 }; this.mode = 'rag'; this.frozen = false; this.act = null; if (this.ctl && this.ctl.onRag) this.ctl.onRag(this);
  }
  impulse(x, y, z, vx, vy, vz, r) { const g = this.rag; if (!g || g.custom) return; this.frozen = false; g.still = 0; const h = 1 / 60; for (let i = 0; i < g.N; i++) { const q = i * 3, d = hyp(g.P[q] - x, g.P[q + 1] - y, g.P[q + 2] - z); if (d > r * 2.5) continue; const k = 1 / (1 + (d / r) * (d / r) * 3); g.O[q] -= vx * h * k; g.O[q + 1] -= vy * h * k; g.O[q + 2] -= vz * h * k; } }
  ragStep(dt) {
    if (this.frozen || !this.rag) return false; const g = this.rag, h = 1 / 60; g.t += dt; g.acc += Math.min(dt, 0.1); let n = 0, mv = 0; while (g.acc >= h && n < 5) { g.acc -= h; n++; mv = Math.max(mv, this.ragSub(h)); }
    this.ragBones(); g.still = mv < 0.0009 * this.s && g.t > 1 ? g.still + dt : 0; if (g.still > 0.8) this.frozen = true; return true;
  }
  ragSub(h) {
    const g = this.rag, P = g.P, O = g.O, N = g.N, def = this.def, C = def.ragC, RR = def.ragR, s = this.s, gr = 9.8 * h * h; let mv = 0;
    for (let i = 0; i < N; i++) { const q = i * 3, x = P[q], y = P[q + 1], z = P[q + 2], gy = this.gy(x, z), on = y <= gy + RR[i] * s + 0.01, f = on ? 0.82 : 0.995; P[q] += (x - O[q]) * f; P[q + 1] += (y - O[q + 1]) * 0.995 - gr; P[q + 2] += (z - O[q + 2]) * f; O[q] = x; O[q + 1] = y; O[q + 2] = z; }
    for (let it = 0; it < 7; it++) for (let c = 0; c < C.length; c += 4) { const a = C[c] * 3, b = C[c + 1] * 3, L = C[c + 2] * s, k = C[c + 3], dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = hyp(dx, dy, dz) || 1e-6, f = (d - L) / d * 0.5 * k; P[a] += dx * f; P[a + 1] += dy * f; P[a + 2] += dz * f; P[b] -= dx * f; P[b + 1] -= dy * f; P[b + 2] -= dz * f; }
    for (let i = 0; i < N; i++) { const q = i * 3, r = RR[i] * s, gy = this.gy(P[q], P[q + 2]) + r; if (P[q + 1] < gy) { const vy = (O[q + 1] - P[q + 1]) / h; if (vy > g.hit) g.hit = vy; P[q + 1] = gy; O[q + 1] = lerp(O[q + 1], gy, 0.6); O[q] = lerp(O[q], P[q], 0.25); O[q + 2] = lerp(O[q + 2], P[q + 2], 0.25); } if (this.wall && i < this.nb && (i & 3) === 0) { const w = RO2; w.x = P[q]; w.z = P[q + 2]; if (this.wall(w, r, P[q + 1])) { P[q] = w.x; P[q + 2] = w.z; } } mv = Math.max(mv, abs(P[q] - O[q]) + abs(P[q + 1] - O[q + 1]) + abs(P[q + 2] - O[q + 2])); }
    return mv;
  }
  ragBones() { // 點的位置 → 每根骨頭的旋轉
    const g = this.rag, P = g.P, R = this.R, def = this.def, J = def.J, nb = this.nb, par = def.par, d0 = def.d0, kids = def.kids, r0 = def.meta.rootRef || null;
    for (let i = 0; i < nb; i++) { const q = i * 3; this.p[q] = P[q]; this.p[q + 1] = P[q + 1]; this.p[q + 2] = P[q + 2]; }
    for (let i = 0; i < nb; i++) {
      const q = i * 3, k = def.ragK[i]; if (k < 0) { if (par[i] >= 0) for (let z = 0; z < 9; z++) R[i * 9 + z] = R[par[i] * 9 + z]; continue; }
      if (par[i] < 0) { const a = def.ragK[i], b2 = def.ragK2[i]; if (b2 >= 0) { frame(F1, 0, J[a * 3] - J[q], J[a * 3 + 1] - J[q + 1], J[a * 3 + 2] - J[q + 2], J[b2 * 3] - J[q], J[b2 * 3 + 1] - J[q + 1], J[b2 * 3 + 2] - J[q + 2]); frame(F2, 0, P[a * 3] - P[q], P[a * 3 + 1] - P[q + 1], P[a * 3 + 2] - P[q + 2], P[b2 * 3] - P[q], P[b2 * 3 + 1] - P[q + 1], P[b2 * 3 + 2] - P[q + 2]); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R[i * 9 + r * 3 + c] = F2[r * 3] * F1[c * 3] + F2[r * 3 + 1] * F1[c * 3 + 1] + F2[r * 3 + 2] * F1[c * 3 + 2]; continue; } ident(R, i * 9); }
      else for (let z = 0; z < 9; z++) R[i * 9 + z] = R[par[i] * 9 + z];
      const tx = P[k * 3], ty = P[k * 3 + 1], tz = P[k * 3 + 2], rx = def.ragV[i * 3], ry = def.ragV[i * 3 + 1], rz = def.ragV[i * 3 + 2], r = i * 9, cx = R[r] * rx + R[r + 1] * ry + R[r + 2] * rz, cy = R[r + 3] * rx + R[r + 4] * ry + R[r + 5] * rz, cz = R[r + 6] * rx + R[r + 7] * ry + R[r + 8] * rz; let x = tx - P[q], y = ty - P[q + 1], z = tz - P[q + 2]; const l = hyp(x, y, z); if (l < 1e-6) continue; fromTo(U9, cx, cy, cz, x / l, y / l, z / l); mul(T9, 0, U9, 0, R, r); for (let z2 = 0; z2 < 9; z2++) R[r + z2] = T9[z2];
    }
  }
  lying() { const P = this.p, i = this.def.meta.head ? this.def.bi[this.def.meta.head] * 3 : 3; return { up: true, yaw: atan2(P[i] - P[0], P[i + 2] - P[2]) }; }
  mouth(b, o) { const m = this.def.meta.mouths && this.def.meta.mouths[b]; return m ? this.at(b, m, o) : this.pt(b, o); }
}
const RO = {}, RO2 = { x: 0, z: 0 };
function buildRag(def) { // 布娃娃的連線：父子、隔一代（不要折得太誇張）、meta.rag 額外的（軀幹撐住）
  const nb = def.nb, tips = def.tips, N = nb + tips.length, J = def.J, pos = i => i < nb ? [J[i * 3], J[i * 3 + 1], J[i * 3 + 2]] : tips[i - nb][1], C = [], add = (a, b, k) => { if (a === b || a < 0 || b < 0) return; const A = pos(a), B = pos(b); C.push(a, b, hyp(A[0] - B[0], A[1] - B[1], A[2] - B[2]), k); };
  const par = def.par, tipOf = {}; tips.forEach(([b], j) => tipOf[b] = nb + j);
  for (let i = 0; i < nb; i++) { if (par[i] >= 0) { add(i, par[i], 1); if (par[par[i]] >= 0) add(i, par[par[i]], def.meta.ragBend === undefined ? 0.35 : def.meta.ragBend); } if (tipOf[i] !== undefined) { add(tipOf[i], i, 1); if (par[i] >= 0) add(tipOf[i], par[i], 0.35); } }
  for (const [a, b, k] of def.meta.rag || []) add(def.bi[a] !== undefined ? def.bi[a] : -1, def.bi[b] !== undefined ? def.bi[b] : -1, k === undefined ? 1 : k);
  def.ragC = Float64Array.from(C);
  const RR = def.ragR = new Float64Array(N).fill(def.meta.prad || 0.06); for (const q of def.meta.caps || []) { const a = def.bi[q[0]], b = def.bi[q[1]]; if (a !== undefined) RR[a] = Math.max(RR[a] === (def.meta.prad || 0.06) ? 0 : RR[a], q[2] * 0.8); if (b !== undefined && q[0] !== q[1]) RR[b] = Math.max(RR[b] === (def.meta.prad || 0.06) ? 0 : RR[b], q[2] * 0.7); } for (let i = 0; i < N; i++) if (!RR[i]) RR[i] = def.meta.prad || 0.06;
  // 每根骨頭用哪一點來決定方向
  const K = def.ragK = new Int32Array(nb).fill(-1), K2 = def.ragK2 = new Int32Array(nb).fill(-1), V = def.ragV = new Float64Array(nb * 3);
  for (let i = 0; i < nb; i++) { const ak = def.meta.aimKid && def.meta.aimKid[def.bones[i]], k = ak && def.bi[ak] !== undefined ? def.bi[ak] : def.kids[i].length ? def.kids[i][0] : tipOf[i] !== undefined ? tipOf[i] : -1; K[i] = k; if (k >= 0) { const A = pos(i), B = pos(k), l = hyp(B[0] - A[0], B[1] - A[1], B[2] - A[2]) || 1; V[i * 3] = (B[0] - A[0]) / l; V[i * 3 + 1] = (B[1] - A[1]) / l; V[i * 3 + 2] = (B[2] - A[2]) / l; } if (par[i] < 0) { const rr = def.meta.rootRef; if (rr) { K[i] = def.bi[rr[0]]; K2[i] = def.bi[rr[1]]; } else if (def.kids[i].length > 1) K2[i] = def.kids[i][1]; } }
}
BM.Rig = Rig;

/* ---------- 四隻腳的走法（三頭犬、戰馬共用；參數在 BM.quad(…) 給） ---------- */
const SPR = (s, t, v, k, d, dt) => { v += ((t - s) * k - v * d) * dt; return [s + v * dt, v]; };
function spr(o, key, t, k, d, dt) { const v = o[key + 'V'] || 0, s = o[key] || 0, nv = v + ((t - s) * k - v * d) * dt; o[key + 'V'] = nv; o[key] = s + nv * dt; return o[key]; }
BM.spr = spr;
BM.quad = function (P) {
  /* P：hind/front 腳的骨頭、necks 脖子鏈（每條最後是 頭、下巴）、tail、gait 速度門檻、各步法頻率、抬腳高度、hockBend 等 */
  const C = {
    init(r) {
      const d = r.def, b = d.bi, st = r.st, J = d.J; st.v = 0; st.yr = 0; st.ph = Math.random(); st.hk = {}; st.lean = 0; st.pit = 0; st.rol = 0; st.bob = 0; st.heads = P.necks.map(() => ({ y: 0, p: 0, j: 0.1, jt: 0, nx: rnd(0, 9), sn: rnd(1, 4) })); st.tail = {};
      r.feet = P.legs.map(L => { const ch = L.ch.map(n => b[n]), end = ch[3], hk = ch[2]; return { L, ch, cl: L.clav ? b[L.clav] : -1, off: 0, x: 0, y: 0, z: 0, sw: false, s: 0, fx: 0, fy: 0, fz: 0, home: [d.J[end * 3], d.J[end * 3 + 2]], h0: d.J[end * 3 + 1], hko: [d.J[hk * 3] - d.J[end * 3], d.J[hk * 3 + 1] - d.J[end * 3 + 1], d.J[hk * 3 + 2] - d.J[end * 3 + 2]], tip: d.meta.tip[d.bones[end]] }; });
      st.neck = P.necks.map(names => { const ids = names.map(n => b[n]), h = names[names.length - 2], m = (d.meta.mouths && d.meta.mouths[h]) || d.meta.tip[h] || d.j(h), n0 = ids[0], dx = m[0] - J[n0 * 3], dy = m[1] - J[n0 * 3 + 1], dz = m[2] - J[n0 * 3 + 2]; return { ids, ry: atan2(dx, dz), rp: -atan2(dy, hyp(dx, dz)), w: P.neckW || [0.4, 0.35, 0.25] }; });
      let fz = 0, hz = 0, nf = 0, nh = 0; for (const f of r.feet) { if (f.L.hind) { hz += f.home[1]; nh++; } else { fz += f.home[1]; nf++; } } st.span = abs(fz / (nf || 1) - hz / (nh || 1)) || 1; st.ropes = BM.ropes ? BM.ropes(r) : []; if (P.init) P.init(r);
    },
    place(r) { const st = r.st; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; st.v = 0; for (const f of r.feet) { const w = C.home(r, f, 0); f.x = w[0]; f.z = w[1]; f.y = r.gy(f.x, f.z); f.sw = false; } },
    home(r, f, ahead) { const c = cos(r.yaw), s = sin(r.yaw), hx = f.home[0] * r.s, hz = f.home[1] * r.s + (ahead || 0); return [r.x + c * hx + s * hz, r.z - s * hx + c * hz]; },
    react(r, part, dx, dz, pow) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c, k = pow * (P.reactK || 1); st.pitV = (st.pitV || 0) - lz * 1.6 * k; st.rolV = (st.rolV || 0) - lx * 1.8 * k; st.shV = (st.shV || 0) + 2.2 * k; if (part === 'head' || part === 'torso') for (const h of st.heads) { h.pV = (h.pV || 0) - 3 * k; h.yV = (h.yV || 0) + (Math.random() - 0.5) * 6 * k; h.jt = 0.5; } },
    pose(r, dt, speedIn) {
      const d = r.def, b = d.bi, st = r.st, s = r.s, J = d.J; if (r.first) C.place(r);
      // 速度、轉彎
      const idt = 1 / Math.max(dt, 1e-3), vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt, jump = hyp(r.x - st.lx, r.z - st.lz) > 4; st.lx = r.x; st.lz = r.z; if (jump) C.place(r);
      const yr = clamp(angd(r.yaw - st.lyaw) * idt, -4, 4); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 5); const sp = jump ? 0 : min(hyp(vx, vz), 25); st.v += (sp - st.v) * min(1, dt * 6); st.vx = jump ? 0 : vx; st.vz = jump ? 0 : vz; const v = st.v;
      const A = r.act, air = st.air || 0; let gk = v < P.gait[0] ? 'walk' : v < P.gait[1] ? 'trot' : 'gallop'; const GT = P[gk], f = GT.f(v) * (P.fk || 1), duty = GT.duty;
      // 有沒有腳離家太遠（要不要動腳）
      let far = 0; for (const ft of r.feet) { if (ft.sw) { far = 1; continue; } const w = C.home(r, ft, 0); far = Math.max(far, hyp(ft.x - w[0], ft.z - w[1]) / s); }
      const moving = v > 0.12 || far > (P.settle || 0.12) || abs(st.yr) > 0.3; if (moving && !air) st.ph += f * dt * (v > 0.12 ? 1 : 0.8);
      const swT = (1 - duty) / f, stT = duty / f, c = cos(r.yaw), sn = sin(r.yaw), fwx = sn, fwz = c;
      for (const ft of r.feet) {
        /* 抬腳由步法的相位決定（每隻腳輪到了才抬）；一旦抬起來就照自己的時間跨完，換步法時不會半空中瞬移 */
        const q = frac(st.ph - GT.off[ft.L.n]); if (q < duty) ft.armed = true;
        if (!ft.sw && !air && moving && q >= duty && ft.armed) { ft.sw = true; ft.armed = false; ft.u = 0; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; ft.T = swT; }
        if (ft.sw) { ft.u += dt / Math.max(0.08, Math.min(ft.T, swT * 1.3)); const u = Math.min(1, ft.u);
          const rem = (1 - u) * swT, pyaw = r.yaw + st.yr * rem * 0.8, pc = cos(pyaw), ps = sin(pyaw), hx = ft.home[0] * s, hz = ft.home[1] * s + v * stT * 0.5 * (P.reach || 1), bx = r.x + vx * rem, bz = r.z + vz * rem, tx = bx + pc * hx + ps * hz, tz = bz - ps * hx + pc * hz;
          if (u >= 1) { ft.sw = false; ft.x = tx; ft.z = tz; ft.y = r.gy(tx, tz); ft.s = 0; r.landed.push(ft); }
          else { const e = smooth(0, 1, u), lh = GT.lift * s * (P.liftK || 1) * sin(PI * Math.min(1, u * 1.1)); ft.x = lerp(ft.fx, tx, e); ft.z = lerp(ft.fz, tz, e); ft.y = lerp(ft.fy, r.gy(tx, tz), e) + lh; ft.s = u; }
        } else if (air) { const w = C.home(r, ft, 0); ft.x = w[0]; ft.z = w[1]; ft.y = r.y + air; }
        // 被推太遠：直接補一步
        if (!ft.sw && !air) { const w = C.home(r, ft, 0), e = hyp(ft.x - w[0], ft.z - w[1]); if (e > (P.maxStride || 1.4) * s) { ft.sw = true; ft.armed = false; ft.u = 0; ft.T = swT * 0.8; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; } }
      }
      r.ph = st.ph; r.gait = gk;
      // 身體高度、前後傾（地形＋步法）、轉彎內傾、被打的晃動
      let fy = 0, hy = 0, nf = 0, nh = 0; for (const ft of r.feet) { const g = ft.sw ? r.gy(ft.x, ft.z) : ft.y; if (ft.L.hind) { hy += g; nh++; } else { fy += g; nf++; } } fy /= nf || 1; hy /= nh || 1; const gy0 = r.gy(r.x, r.z), terr = atan2(fy - hy, st.span * s);
      st.pit = spr(st, 'pit', 0, 30, 7, dt); st.rol = spr(st, 'rol', 0, 30, 7, dt); st.sh = spr(st, 'sh', 0, 40, 9, dt);
      const g2 = gk === 'gallop' ? 1 : 0, cyc = st.ph * 2 * PI, bob = (GT.bob * s) * (gk === 'walk' ? cos(cyc * 2) : gk === 'trot' ? cos(cyc * 2) : cos(cyc)) * smooth(0.1, 1, v), flex = (GT.flex || 0) * sin(cyc) * smooth(2, 6, v);
      let pit = -terr + st.pit + g2 * 0.05 * sin(cyc + 0.4) + (P.runPit || 0) * smooth(P.gait[1], P.gait[1] + 4, v), rol = -st.yr * v * 0.012 * (P.leanK || 1) + st.rol, yawB = r.yaw, lift = bob - st.sh * 0.05 * s + air, crouch = 0, fwd = 0, piv = P.pivot, rear = 0;
      st.breath = (st.breath || 0) + dt * (r.alert ? 1.6 : 0.9);
      const X = { pit, rol, lift, crouch, fwd, rear, flex, spineYaw: clamp(st.yr * 0.11, -0.25, 0.25), headT: null, jaw: null, legs: null, tailUp: r.alert ? 0.25 : 0, v, gk, cyc, dt };
      if (A && P.act) P.act(r, A, X); if (st.dizzy) { X.rol += sin(st.breath * 3) * 0.12; X.pit += sin(st.breath * 2.1) * 0.06; }
      X.lift -= X.crouch * s; r.y = gy0; const by = gy0 + X.lift, sy = d.meta.bodyY ? 0 : 0;
      // 身體轉換：繞著 pivot（站好時的座標）前後、左右轉
      eul(F1, 0, yawB, X.pit - X.rear, X.rol); const pvx = piv[0] * s, pvy = piv[1] * s, pvz = piv[2] * s; st.F = F1; const cB = cos(yawB), sB = sin(yawB), ofx = sB * X.fwd * s, ofz = cB * X.fwd * s;
      const wpt = (x, y, z, o) => { const lx = x * s - pvx, ly = y * s - pvy, lz = z * s - pvz, q = F1; o[0] = r.x + ofx + q[0] * lx + q[1] * ly + q[2] * lz + (sB * pvz + cB * pvx); o[1] = by + q[3] * lx + q[4] * ly + q[5] * lz + pvy; o[2] = r.z + ofz + q[6] * lx + q[7] * ly + q[8] * lz + (cB * pvz - sB * pvx); return o; };
      const root = b[P.root], spine = P.spine.map(n => b[n]);
      const chain = {};
      // 腳
      for (const ft of r.feet) {
        const ch = ft.ch, start = ft.cl >= 0 ? ft.cl : ch[0];
        chain[start] = () => {
          const L = ft.L, hind = L.hind; if (ft.cl >= 0) { // 肩胛骨跟著腳前後擺
            const sh = r.p, cl = ft.cl; r.rot(cl, 0, 0, 0); r.fk(cl); r.inheritRaw(ch[0]); const ax = sh[ch[0] * 3], ay = sh[ch[0] * 3 + 1], az = sh[ch[0] * 3 + 2], lz2 = (ft.x - ax) * sin(r.yaw) + (ft.z - az) * cos(r.yaw), a = atan2(lz2, Math.max(0.2, ay - ft.y)); r.rot(cl, 0, -a * 0.38, 0); r.fk(cl); r.done[cl] = 1; }
          r.inheritRaw(ch[0]);
          // 掌（蹄）的關節要到的位置、腳踝（腕）的位置
          const u = ft.sw ? ft.s : 0, bend = sin(PI * u) * (hind ? (P.hockBend || 0.9) : (P.wristBend || 1.2)), lgy = ft.y + ft.h0 * s, cY = cos(r.yaw), sY = sin(r.yaw);
          let ox = ft.hko[0] * s, oy = ft.hko[1] * s, oz = ft.hko[2] * s; if (bend) { const cb = cos(bend * (hind ? -1 : 1)), sb = sin(bend * (hind ? -1 : 1)), ny = oy * cb - oz * sb, nz = oy * sb + oz * cb; oy = ny; oz = nz; } // 抬腳時腳掌往後收
          if (X.legs && X.legs[L.n]) { const q = X.legs[L.n]; ox += q[3] || 0; } const wx = cY * ox + sY * oz, wz = -sY * ox + cY * oz;
          let tx = ft.x, ty = lgy, tz = ft.z; if (X.legs && X.legs[L.n]) { const q = X.legs[L.n], w = q[4] === undefined ? 1 : q[4]; const lt = wpt(q[0], q[1], q[2], V3); tx = lerp(tx, lt[0], w); ty = lerp(ty, lt[1], w); tz = lerp(tz, lt[2], w); }
          const pole = hind ? 1 : -1, px = sY * pole, pz = cY * pole;
          r.ik2(ch[0], ch[1], ch[2], tx + wx, ty + oy, tz + wz, px, -0.15, pz); r.aimAt(ch[2], ch[3], tx, ty, tz); r.inheritRaw(ch[3]);
          // 腳趾（蹄）平貼地面，抬起來時往下垂
          const ta = ft.tip, toe = ch[3]; if (ta) { const dn = (ft.sw ? sin(PI * u) * 0.6 : 0) + (X.legs && X.legs[L.n] ? 0.5 : 0); const tl = d.bl[toe] * s, ex = tx + sY * tl * cos(dn), ey = ty - tl * sin(dn) - ft.h0 * s * 0.4, ez = tz + cY * tl * cos(dn); r.aim(toe, ex, ey, ez); }
          for (const k of ch) r.done[k] = 1; if (ft.cl >= 0) r.done[ft.cl] = 1;
          // 腳底下以外的骨頭（如果還有子骨頭）
        };
      }
      // 脖子＋頭：看著目標（三顆頭各有各的動作）
      st.neck.forEach((N, hi) => { const ids = N.ids, H = st.heads[hi];
        chain[ids[0]] = () => {
          const head = ids[ids.length - 2], jaw = ids[ids.length - 1], n0 = ids[0]; r.inherit(n0); const base = r.wp(n0, [0, 0, 0]);
          let ty = 0, tp = 0; const T = (X.headT && X.headT[hi]) || r.look; H.nx += dt * (0.6 + hi * 0.13); if ((H.sn -= dt) <= 0) { H.sn = rnd(1.5, 5); H.dy = rnd(-0.5, 0.5); H.dp = rnd(-0.25, 0.4); }
          if (T) { const lx = T.x - base[0], ly = T.y - base[1], lz = T.z - base[2], c2 = cos(r.yaw), s2 = sin(r.yaw), bx = lx * c2 - lz * s2, bz = lx * s2 + lz * c2; ty = atan2(bx, bz) - N.ry + (P.headSpread ? P.headSpread[hi] * 0.4 * clamp((hyp(bx, bz) - 1.5) / 3, 0, 1) : 0); /* 三顆頭看同一個東西時往外散開（原本方向弄反了，兩邊的頭會插進中間那顆）；咬近的東西時才靠攏 */ tp = -atan2(ly, hyp(bx, bz)) - N.rp; ty = clamp(angd(ty), -1.1, 1.1); tp = clamp(tp, -0.9, 0.9); ty += sin(H.nx * 2.3) * 0.05; }
          else { ty = (H.dy || 0) + sin(H.nx) * 0.18 + (P.headSpread ? P.headSpread[hi] * 0.3 : 0); tp = (H.dp || 0) + sin(H.nx * 0.7) * 0.1; }
          if (X.headP && X.headP[hi]) { const q = X.headP[hi]; ty = lerp(ty, q[0], q[2] === undefined ? 1 : q[2]); tp = lerp(tp, q[1], q[2] === undefined ? 1 : q[2]); }
          const yv = spr(H, 'y', ty, P.neckK || 45, P.neckD || 9, dt), pv = spr(H, 'p', tp, P.neckK || 45, P.neckD || 9, dt), w = N.w; r.rot(n0, yv * w[0], pv * w[0], -yv * w[0] * 0.3); r.fk(n0); r.done[n0] = 1;
          for (let k = 1; k < ids.length - 1; k++) { const i = ids[k]; r.rot(i, yv * w[k], pv * w[k], -yv * w[k] * 0.2); r.fk(i); r.done[i] = 1; }
          const jt = X.jaw && X.jaw[hi] !== undefined ? X.jaw[hi] : (H.jt > 0 ? (H.jt -= dt, 0.5) : 0.05 + 0.04 * sin(st.breath * 2 + hi) + (r.alert ? 0.08 * (sin(H.nx * 5) > 0.7 ? 1 : 0) : 0)); const jv = spr(H, 'j', jt, 140, 16, dt); r.rot(jaw, 0, Math.max(-0.05, jv) * (P.jawMax || 0.9), 0); r.fk(jaw); r.done[jaw] = 1;
          const sub = d.kids[jaw]; for (const k of sub || []) { r.inherit(k); r.done[k] = 1; }
        };
      });
      // 尾巴：轉彎時往外甩、走路時左右擺、警戒時翹起來
      if (P.tail) { const ids = P.tail.map(n => b[n]); chain[ids[0]] = () => { const tl = st.tail; tl.y = spr(tl, 'y', -st.yr * 0.25 + sin(st.ph * 2 * PI) * 0.12 * smooth(0.2, 2, v), 20, 5, dt); tl.p = spr(tl, 'p', -X.tailUp - v * 0.02 + (X.tailP || 0), 18, 5, dt); ids.forEach((i, k) => { const w = 0.5 + k * 0.25, wv = sin(st.breath * 1.7 - k * 0.9) * 0.05; r.rot(i, tl.y * w + wv, tl.p * w * (k ? 0.6 : 1), 0); r.fk(i); r.done[i] = 1; }); }; }
      for (const T of st.ropes) chain[T.ids[0]] = () => BM.rope(r, T, dt); if (P.extra) P.extra(r, X, dt, chain, b);
      r.pass(i => { const w = wpt(J[i * 3], J[i * 3 + 1], J[i * 3 + 2], [0, 0, 0]); eul(E9, 0, 0, 0, 0); for (let q = 0; q < 9; q++) r.R[i * 9 + q] = F1[q]; r.p[i * 3] = w[0]; r.p[i * 3 + 1] = w[1]; r.p[i * 3 + 2] = w[2]; const sp2 = spine; sp2.forEach((k, j) => { r.loc[k * 3] = X.spineYaw * (j + 1) / sp2.length * 0.8; r.loc[k * 3 + 1] = (X.flex * (j === 0 ? -1 : 0.5)) + (X.spinePit ? X.spinePit[j] : 0); r.loc[k * 3 + 2] = 0; }); }, chain);
      // 呼吸：胸口一脹一縮
      const ch2 = b[P.chest]; if (ch2 !== undefined) r.sc[ch2] = 1 + sin(st.breath * (P.breath || 2)) * 0.012 * (1 + (X.inhale || 0) * 4); if (P.late) P.late(r, X, dt, b);
    }
  };
  return C;
};

/* ---------- 地獄三頭犬的動作 ---------- */
function houndAct(r, A, X) {
  const u = A.u, st = r.st, T = r.look, s = r.s, sd = A.side || 1;
  if (A.k === 'bite') { // 壓低 → 撲咬（三顆頭輪流咬下去）→ 收回
    const w = smooth(0, 0.28, u) * (1 - smooth(0.3, 0.42, u)), go = smooth(0.28, 0.42, u) * (1 - smooth(0.62, 1, u)); X.crouch += w * 0.12 - go * 0.03; X.fwd += go * 0.5 - w * 0.12; X.pit += go * 0.12 - w * 0.05;
    X.jaw = [0, 1, 2].map(i => { const at = 0.44 + i * 0.06; return u < at - 0.18 ? smooth(0.05, at - 0.18, u) * 0.7 : u < at ? 1 : u < at + 0.05 ? 0 : 0.15; }); X.headP = [0, 1, 2].map(i => [0, u < 0.3 ? -0.35 : 0.25, w * 0.8]); X.headT = [T, T, T];
  } else if (A.k === 'breath') { // 吸氣（中間那顆抬頭、胸口鼓起）→ 往前噴火 → 收回
    const inh = smooth(0, 0.25, u) * (1 - smooth(0.28, 0.34, u)), fire = smooth(0.28, 0.34, u) * (1 - smooth(0.86, 0.98, u)); X.inhale = inh * 2; X.crouch += fire * 0.06; X.fwd += fire * 0.12 - inh * 0.08;
    X.headP = [[0, -0.6, inh], [0.55, -0.25, fire * 0.8], [-0.55, -0.25, fire * 0.8]]; X.jaw = [fire ? 1.05 : 0.05, 0.25 + fire * 0.3, 0.25 + fire * 0.3]; X.headT = [T, null, null]; st.fire = fire;
  } else if (A.k === 'howl' || A.k === 'roar') { // 坐下去、三顆頭朝天吼
    const k = smooth(0, 0.2, u) * (1 - smooth(0.85, 1, u)), op = smooth(0.2, 0.35, u) * (1 - smooth(0.8, 0.95, u)); X.pit -= k * 0.3; X.crouch += k * 0.08; X.headP = [[0, -1.0, k], [0.4, -0.85, k], [-0.4, -0.85, k]]; X.jaw = [op * 0.95, op * 0.85, op * 0.85]; X.inhale = op; X.headT = [null, null, null]; X.tailUp = 0.5 * k;
  } else if (A.k === 'pounce') { // 蹲低 → 跳起來前腳往前伸 → 落地緩衝（身體的高度由 beasts.js 給 st.air）
    const g = smooth(0, 0.22, u) * (1 - smooth(0.25, 0.3, u)), fl = u > 0.25 && u < 0.82 ? (u - 0.25) / 0.57 : -1, ld = smooth(0.8, 0.86, u) * (1 - smooth(0.9, 1, u)); X.crouch += g * 0.3 + ld * 0.22; X.pit += g * 0.12;
    if (fl >= 0) { X.pit += lerp(-0.35, 0.3, fl); X.legs = { LF: [0.3, 0.75, 0.95, 0, 0.9], RF: [-0.3, 0.75, 0.95, 0, 0.9], LH: [0.26, 0.55, -1.3, 0, 0.8], RH: [-0.26, 0.55, -1.3, 0, 0.8] }; X.headT = [T, T, T]; X.jaw = [0.9, 0.8, 0.8]; }
  } else if (A.k === 'stagger') { const k = sin(PI * u); X.fwd -= k * 0.25 * (A.back || 1); X.rol += sd * 0.18 * k; X.headP = [[0, -0.45, k], [0.3, -0.4, k], [-0.3, -0.4, k]]; X.jaw = [0.5 * k, 0.6 * k, 0.6 * k]; }
  else if (A.k === 'maul') { // 低頭撕咬地上的獵物
    const t = A.t; X.crouch += 0.18; X.pit += 0.22; X.headP = [[sin(t * 5) * 0.25, 0.85 + sin(t * 9) * 0.08, 1], [0.35 + sin(t * 6 + 1) * 0.2, 0.7, 1], [-0.35 + sin(t * 5.5 + 2) * 0.2, 0.75, 1]]; X.jaw = [0.5 + 0.5 * sin(t * 11), 0.5 + 0.5 * sin(t * 9 + 1), 0.5 + 0.5 * sin(t * 10 + 2)]; X.headT = [null, null, null];
  } else if (A.k === 'growl') { X.crouch += 0.06; X.pit += 0.05; X.jaw = [0.35, 0.4, 0.4]; X.tailUp = -0.2; }
  else { st.dizzy = true; }
}
BM.CTL.hound = BM.quad({
  root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: [0, 1.25, -0.2],
  legs: [{ n: 'LH', hind: 1, ch: ['thighL', 'calfL', 'footL', 'toeL'] }, { n: 'RH', hind: 1, ch: ['thighR', 'calfR', 'footR', 'toeR'] }, { n: 'LF', clav: 'clavL', ch: ['armL', 'foreL', 'handL', 'gripL'] }, { n: 'RF', clav: 'clavR', ch: ['armR', 'foreR', 'handR', 'gripR'] }],
  necks: [['neckC0', 'neckC1', 'headC', 'jawC'], ['neckL0', 'neckL1', 'headL', 'jawL'], ['neckR0', 'neckR1', 'headR', 'jawR']], neckW: [0.38, 0.34, 0.28], headSpread: [0, 0.55, -0.55], tail: ['tail0', 'tail1', 'tail2', 'tail3'],
  gait: [2.4, 5.6], walk: { f: v => 0.9 + 0.45 * v, duty: 0.66, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.11, bob: 0.012 }, trot: { f: v => 1.55 + 0.16 * v, duty: 0.48, off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, lift: 0.17, bob: 0.035 }, gallop: { f: v => 1.95 + 0.075 * v, duty: 0.34, off: { LH: 0, RH: 0.1, LF: 0.48, RF: 0.58 }, lift: 0.26, bob: 0.07, flex: 0.14 },
  hockBend: 1.0, wristBend: 1.4, jawMax: 0.85, maxStride: 1.5, runPit: 0.04, act: houndAct
});

/* ---------- 惡靈戰馬的動作 ---------- */
function steedAct(r, A, X) {
  const u = A.u, st = r.st, T = r.look, sd = A.side || 1;
  if (A.k === 'rear') { // 人立起來、前腳在空中亂踢，再重重踏下去（踏地那一下由 beasts.js 算震波）
    const up = smooth(0.05, 0.35, u) * (1 - smooth(0.62, 0.74, u)), hit = smooth(0.7, 0.75, u) * (1 - smooth(0.8, 1, u)), t = A.t; X.rear += up * 0.95; X.crouch += up * 0.05 + hit * 0.12; X.fwd -= up * 0.25;
    if (up > 0.05) { const pw = sin(t * 9), pw2 = sin(t * 9 + 2.2); X.legs = { LF: [0.3, 1.25 + pw * 0.25, 0.95 + pw * 0.15, 0, up], RF: [-0.3, 1.25 + pw2 * 0.25, 0.95 + pw2 * 0.15, 0, up] }; }
    X.headP = [[sin(A.t * 3) * 0.3, -0.7, up]]; X.jaw = [0.2 + up * 0.7 + hit * 0.5]; X.tailP = -up * 0.5;
  } else if (A.k === 'kick') { // 頭低下去、後腳往後上方踢
    const k = smooth(0.15, 0.4, u) * (1 - smooth(0.55, 0.85, u)); X.pit += k * 0.22; X.crouch += k * 0.06; X.fwd += k * 0.1;
    X.legs = { LH: [0.3, 0.75 + k * 0.6, -1.2 - k * 1.0, 0, k], RH: [-0.3, 0.75 + k * 0.6, -1.2 - k * 1.0, 0, k] }; X.headP = [[0, 0.5, k]]; X.jaw = [0.3 * k]; X.tailP = -k * 0.4;
  } else if (A.k === 'snap') { // 伸長脖子咬
    const go = smooth(0.2, 0.45, u) * (1 - smooth(0.55, 1, u)); X.fwd += go * 0.3; X.pit += go * 0.08; X.headT = [T]; X.jaw = [u < 0.4 ? smooth(0.05, 0.38, u) : u < 0.5 ? 0 : 0.1];
  } else if (A.k === 'scream' || A.k === 'roar' || A.k === 'howl') { // 甩頭長嘶
    const k = smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)); X.rear += k * 0.2; X.headP = [[sin(A.t * 6) * 0.35 * k, -0.9, k]]; X.jaw = [0.9 * k]; X.inhale = k;
  } else if (A.k === 'stagger') { const k = sin(PI * u); X.fwd -= k * 0.3 * (A.back || 1); X.rol += sd * 0.15 * k; X.headP = [[sd * 0.4, -0.5, k]]; X.jaw = [0.6 * k]; }
  else if (A.k === 'charge') { X.headP = [[0, 0.45, 1]]; X.jaw = [0.25]; X.tailP = -0.3; } // 低頭衝
  else if (A.k === 'trample') { const t = A.t; X.crouch += 0.05; X.pit += 0.12; X.headP = [[sin(t * 4) * 0.2, 0.7, 1]]; X.legs = { LF: [0.3, 0.25 + Math.max(0, sin(t * 8)) * 0.45, 0.85, 0, 1], RF: [-0.3, 0.25 + Math.max(0, sin(t * 8 + PI)) * 0.45, 0.85, 0, 1] }; }
  else { st.dizzy = true; }
}
BM.CTL.steed = BM.quad({
  root: 'pelvis', spine: ['spine', 'spine1', 'spine2'], chest: 'spine1', pivot: [0, 1.0, -1.05],
  legs: [{ n: 'LH', hind: 1, ch: ['thighL', 'calfL', 'footL', 'toeL'] }, { n: 'RH', hind: 1, ch: ['thighR', 'calfR', 'footR', 'toeR'] }, { n: 'LF', clav: 'clavL', ch: ['armL', 'foreL', 'handL', 'gripL'] }, { n: 'RF', clav: 'clavR', ch: ['armR', 'foreR', 'handR', 'gripR'] }],
  necks: [['neck0', 'neck1', 'neck2', 'head', 'jaw']], neckW: [0.3, 0.28, 0.24, 0.18], tail: ['tail0', 'tail1', 'tail2', 'tail3'],
  gait: [2.6, 6.5], walk: { f: v => 0.72 + 0.32 * v, duty: 0.64, off: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, lift: 0.16, bob: 0.02 }, trot: { f: v => 1.25 + 0.12 * v, duty: 0.47, off: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 }, lift: 0.26, bob: 0.05 }, gallop: { f: v => 1.55 + 0.05 * v, duty: 0.33, off: { LH: 0, RH: 0.12, LF: 0.5, RF: 0.62 }, lift: 0.38, bob: 0.11, flex: 0.1 },
  hockBend: 1.25, wristBend: 1.7, jawMax: 0.55, maxStride: 2.2, runPit: 0.03, leanK: 0.8, neckK: 30, neckD: 7, reactK: 0.6, act: steedAct
});

/* ---------- 超大觸手殭屍：兩隻腳慢慢走（每一步都很重）、十條觸手各自扭動，攻擊時伸過去、捲住、拉回肚子的嘴 ---------- */
const TQ = new Float64Array(64 * 3);
BM.CTL.titan = {
  init(r) {
    const d = r.def, b = d.bi, st = r.st, J = d.J; st.v = 0; st.yr = 0; st.ph = 0; st.maw = 0; st.jaw = 0.15; st.t = Math.random() * 9; st.lean = 0;
    r.feet = ['L', 'R'].map((sd, i) => ({ sd: i ? -1 : 1, th: b['thigh' + sd], ca: b['calf' + sd], ft: b['foot' + sd], to: b['toe' + sd], x: 0, y: 0, z: 0, sw: false, u: 0, home: [J[b['foot' + sd] * 3], J[b['foot' + sd] * 3 + 2]], ah: J[b['foot' + sd] * 3 + 1], toeO: [J[b['toe' + sd] * 3] - J[b['foot' + sd] * 3], J[b['toe' + sd] * 3 + 1] - J[b['foot' + sd] * 3 + 1], J[b['toe' + sd] * 3 + 2] - J[b['foot' + sd] * 3 + 2]], armed: true }));
    st.tent = (d.meta.tents || []).map((t, k) => { const ids = []; for (let i = 0; i < t.k; i++) ids.push(b[t.n + '_' + i]); const n = ids.length, P = new Float64Array((n + 1) * 3), O = new Float64Array((n + 1) * 3), L = new Float64Array(n); for (let i = 0; i < n; i++) L[i] = d.bl[ids[i]]; return { k, nm: t.n, n, ids, P, O, L, r: t.r, belly: t.belly, goal: null, w: 0, ww: 0, stiff: 0, ph: Math.random() * 9, ph2: Math.random() * 9, hp: 1, limp: 0, init: false, hold: null }; });
  },
  place(r) { const st = r.st; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; for (const f of r.feet) { const c = cos(r.yaw), s = sin(r.yaw), hx = f.home[0] * r.s, hz = f.home[1] * r.s; f.x = r.x + c * hx + s * hz; f.z = r.z - s * hx + c * hz; f.y = r.gy(f.x, f.z); f.sw = false; } for (const t of st.tent) t.init = false; },
  die(r, o) { const st = r.st, fx = sin(r.yaw), fz = cos(r.yaw), vx = (o && o.vx) || 0, vz = (o && o.vz) || 0, f = vx * fx + vz * fz; st.dead = true; st.deadT = 0; st.landed = false; st.fallD = f > 0.15 ? 1 : -1; st.fallS = Math.random() < 0.5 ? -1 : 1; },
  react(r, part, dx, dz, pow) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c; st.pitV = (st.pitV || 0) - lz * 0.5 * pow; st.rolV = (st.rolV || 0) - lx * 0.5 * pow; if (part === 'head') st.hdV = (st.hdV || 0) - 2 * pow; st.mawV = (st.mawV || 0) + 0.8 * pow; },
  pose(r, dt, speedIn) {
    const d = r.def, b = d.bi, st = r.st, s = r.s, J = d.J; if (r.first) this.place(r); st.t += dt; const DD = st.dead ? (st.deadT += dt) : 0, fallE = st.dead ? smooth(0, 1, DD / 2.3) : 0, fall = st.dead ? Math.pow(sat(DD / 2.3), 2.2) : 0; if (st.dead && fall >= 1 && !st.landed) { st.landed = true; if (r.rag) r.rag.hit = 4; } if (st.dead && DD > 8) r.frozen = true;
    const idt = 1 / Math.max(dt, 1e-3), vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt, jump = hyp(r.x - st.lx, r.z - st.lz) > 6; st.lx = r.x; st.lz = r.z; if (jump) this.place(r); const yr = clamp(angd(r.yaw - st.lyaw) * idt, -3, 3); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 4); const sp = jump ? 0 : min(hyp(vx, vz), 8); st.v += (sp - st.v) * min(1, dt * 4); st.vx = vx; st.vz = vz; const v = st.v;
    // 步伐：一步大約 2.5 公尺，兩腳輪流；重心移到踩地的那隻腳
    const f = (0.3 + 0.16 * v) * (st.fk || 1), duty = 0.62, swT = (1 - duty) / f, stT = duty / f; let far = 0; for (const ft of r.feet) { if (ft.sw) { far = 1; continue; } const c = cos(r.yaw), sn = sin(r.yaw), hx = ft.home[0] * s, hz = ft.home[1] * s; far = Math.max(far, hyp(ft.x - (r.x + c * hx + sn * hz), ft.z - (r.z - sn * hx + c * hz)) / s); }
    const moving = !st.dead && (v > 0.1 || far > 0.25 || abs(st.yr) > 0.15); if (moving) st.ph += f * dt; r.ph = st.ph;
    r.feet.forEach((ft, i) => { const q = frac(st.ph - i * 0.5); if (q < duty) ft.armed = true; if (!ft.sw && moving && q >= duty && ft.armed) { ft.sw = true; ft.armed = false; ft.u = 0; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; }
      if (ft.sw) { ft.u += dt / swT; const u = min(1, ft.u), rem = (1 - u) * swT, py = r.yaw + st.yr * rem, pc = cos(py), ps = sin(py), hx = ft.home[0] * s, hz = ft.home[1] * s + v * stT * 0.5, tx = r.x + vx * rem + pc * hx + ps * hz, tz = r.z + vz * rem - ps * hx + pc * hz; if (u >= 1) { ft.sw = false; ft.x = tx; ft.z = tz; ft.y = r.gy(tx, tz); r.landed.push(ft); r.stepped = i + 1; } else { const e = smooth(0, 1, u); ft.x = lerp(ft.fx, tx, e); ft.z = lerp(ft.fz, tz, e); ft.y = lerp(ft.fy, r.gy(tx, tz), e) + 0.55 * s * sin(PI * u); ft.s = u; } } });
    const A = r.act, X = { lean: 0.08 * smooth(0, 1.5, v), crouch: 0, maw: 0.05 + 0.85 * (st.mawX || 0), jaw: 0.15 + 0.06 * sin(st.t * 1.3), headT: r.look, armL: null, armR: null, tentSpread: 0, fwd: 0, rol: 0, pit: 0 };
    if (A && this.act && !st.dead) this.act(r, A, X); if (st.dead) { X.maw = 0.55 * fallE; X.jaw = 0.5 * fallE; X.lean = 0; X.headP = [0.5 * fallE * st.fallS, -0.3 * fallE]; } if (st.dizzy) { X.rol += sin(st.t * 2.4) * 0.06; X.pit += sin(st.t * 1.7) * 0.04; }
    // 身體：左右擺（重心）、上下（一步一沉）、前傾
    const sw = sin(st.ph * 2 * PI) * smooth(0.05, 0.8, v), bob = -abs(cos(st.ph * 2 * PI)) * 0.12 * s * smooth(0.05, 0.8, v) + 0.06 * s * smooth(0.05, 0.8, v); st.pit = spr(st, 'pit', 0, 8, 3, dt); st.rol = spr(st, 'rol', 0, 8, 3, dt);
    const gy0 = r.gy(r.x, r.z); r.y = gy0; const by = gy0 + bob - X.crouch * s, swayX = sw * 0.16 * s, pit = X.lean + st.pit + X.pit, rol = sw * 0.035 + st.rol + X.rol - st.yr * v * 0.01;
    const fd = st.fallD || -1, tilt = fall * 1.5 * fd; eul(F1, 0, r.yaw, st.dead ? tilt : pit, st.dead ? 0.12 * fallE * st.fallS : rol); const c = cos(r.yaw), sn = sin(r.yaw), ox = c * swayX + sn * X.fwd * s, oz = -sn * swayX + c * X.fwd * s, piv = 3.6 * s, pz0 = (fd < 0 ? -1.05 : 1.55) * s;
    const wpt = st.dead ? (x, y, z, o) => { const lx = x * s, ly = y * s, lz = z * s - pz0; o[0] = r.x + sn * pz0 + F1[0] * lx + F1[1] * ly + F1[2] * lz; o[1] = gy0 + F1[3] * lx + F1[4] * ly + F1[5] * lz; o[2] = r.z + c * pz0 + F1[6] * lx + F1[7] * ly + F1[8] * lz; return o; } : (x, y, z, o) => { const lx = x * s, ly = y * s - piv, lz = z * s; o[0] = r.x + ox + F1[0] * lx + F1[1] * ly + F1[2] * lz; o[1] = by + piv + F1[3] * lx + F1[4] * ly + F1[5] * lz; o[2] = r.z + oz + F1[6] * lx + F1[7] * ly + F1[8] * lz; return o; };
    st.maw = spr(st, 'maw', X.maw, 30, 9, dt); st.jaw = spr(st, 'jaw', X.jaw, 40, 9, dt); st.hd = spr(st, 'hd', 0, 20, 6, dt);
    const chain = {};
    // 腳
    for (const ft of r.feet) chain[ft.th] = () => { if (st.dead) { const q = fallE; r.rot(ft.th, ft.sd * 0.15 * q, -0.75 * q * (fd < 0 ? 1 : -0.3), ft.sd * 0.22 * q); r.fk(ft.th); r.rot(ft.ca, 0, (fd < 0 ? 1.25 : 0.6) * q, 0); r.fk(ft.ca); r.rot(ft.ft, 0, -0.35 * q, 0); r.fk(ft.ft); r.rot(ft.to, 0, 0.2 * q, 0); r.fk(ft.to); r.done[ft.th] = r.done[ft.ca] = r.done[ft.ft] = r.done[ft.to] = 1; return; } r.inheritRaw(ft.th); const u = ft.sw ? ft.s : 0, ay = ft.y + ft.ah * s, px = sin(r.yaw), pz = cos(r.yaw); r.ik2(ft.th, ft.ca, ft.ft, ft.x, ay, ft.z, px, 0, pz); const tp = u ? sin(PI * u) * 0.5 - (u > 0.7 ? (u - 0.7) * 1.2 : 0) : 0, to = ft.toeO, tl = hyp(to[1], to[2]) * s, ex = ft.x + sin(r.yaw) * cos(tp) * tl + cos(r.yaw) * to[0] * s, ez = ft.z + cos(r.yaw) * cos(tp) * tl - sin(r.yaw) * to[0] * s, ey = ay - (ft.ah - 0.1) * s - sin(tp) * tl * 0.6; r.aimAt(ft.ft, ft.to, ex, ey, ez); r.inheritRaw(ft.to); r.aim(ft.to, ft.to === undefined ? 0 : ex + sin(r.yaw) * 0.4 * s, ey - 0.02 * s, ez + cos(r.yaw) * 0.4 * s); r.done[ft.th] = r.done[ft.ca] = r.done[ft.ft] = r.done[ft.to] = 1; };
    // 手臂：沒事時跟著步伐前後擺；攻擊時伸到 X.armL／armR（世界座標）
    for (const sd of ['L', 'R']) { const cl = b['clav' + sd], ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd], gp = b['grip' + sd], k = sd === 'L' ? 1 : -1; chain[cl] = () => { if (st.dead) { const q = fallE; r.rot(cl, 0, 0, 0); r.fk(cl); r.rot(ar, k * 0.3 * q, -0.5 * q * fd, k * 0.9 * q); r.fk(ar); r.rot(fo, 0, -0.5 * q, 0); r.fk(fo); r.rot(ha, 0, 0.3 * q, 0); r.fk(ha); r.rot(gp, 0, 0.5, 0); r.fk(gp); r.done[cl] = r.done[ar] = r.done[fo] = r.done[ha] = r.done[gp] = 1; return; } r.rot(cl, 0, 0, k * 0.05 * sw); r.fk(cl); const T = X['arm' + sd];
      if (T) { r.inheritRaw(ar); r.ik2(ar, fo, ha, T.x, T.y, T.z, -sin(r.yaw) * 0.6 + cos(r.yaw) * k * 0.5, -0.4, -cos(r.yaw) * 0.6 - sin(r.yaw) * k * 0.5); } else { r.rot(ar, 0, -sw * k * 0.22 * smooth(0.05, 1, v), 0.05 * k); r.fk(ar); r.rot(fo, 0, -0.25 - 0.1 * sin(st.t * 0.8 + k), 0); r.fk(fo); }
      r.rot(ha, 0, 0.15, 0); r.fk(ha); r.rot(gp, 0, 0.25 + (T ? 0.6 : 0.1 * sin(st.t + k)), 0); r.fk(gp); r.done[cl] = r.done[ar] = r.done[fo] = r.done[ha] = r.done[gp] = 1; }; }
    // 頭：看著目標；下巴脫臼一直半開
    chain[b.neck] = () => { const ne = b.neck, he = b.head, ja = b.jaw; r.inherit(ne); let ty = 0, tp = 0.1; const T = X.headT; if (T) { const lx = T.x - r.p[ne * 3], ly = T.y - r.p[ne * 3 + 1], lz = T.z - r.p[ne * 3 + 2], bx = lx * c - lz * sn, bz = lx * sn + lz * c; ty = clamp(atan2(bx, bz), -1, 1); tp = clamp(-atan2(ly, hyp(bx, bz)) - 0.1, -0.6, 0.8); } if (X.headP) { ty = X.headP[0]; tp = X.headP[1]; } st.hy = spr(st, 'hy', ty, 12, 5, dt); st.hp = spr(st, 'hp', tp, 12, 5, dt); r.rot(ne, st.hy * 0.4, st.hp * 0.4 + st.hd * 0.3, 0); r.fk(ne); r.rot(he, st.hy * 0.6, st.hp * 0.6, sin(st.t * 0.6) * 0.06); r.fk(he); r.rot(ja, 0.05 * sin(st.t * 0.9), st.jaw, 0.04); r.fk(ja); r.done[ne] = r.done[he] = r.done[ja] = 1; };
    // 肚子的嘴：兩邊的肚皮往外翻
    for (const sd of ['L', 'R']) { const m = b['maw' + sd]; chain[m] = () => { const k = sd === 'L' ? 1 : -1, o = st.maw; r.rot(m, k * o * 0.95, -o * 0.08, -k * o * 0.25); r.fk(m); r.done[m] = 1; }; }
    // 觸手
    st.tent.forEach((T, ti) => { if (st.dead) { T.goal = null; T.limp = min(1, T.limp + dt * 1.5); } chain[T.ids[0]] = () => this.tent(r, T, ti, dt, X, wpt); });
    r.pass(i => { const w = wpt(J[i * 3], J[i * 3 + 1], J[i * 3 + 2], [0, 0, 0]); for (let q = 0; q < 9; q++) r.R[i * 9 + q] = F1[q]; r.p[i * 3] = w[0]; r.p[i * 3 + 1] = w[1]; r.p[i * 3 + 2] = w[2]; r.loc[b.spine * 3 + 1] = X.lean * 0.3; r.loc[b.spine1 * 3 + 1] = -X.lean * 0.2; r.loc[b.spine1 * 3] = -sw * 0.04; r.loc[b.spine2 * 3] = sw * 0.05; r.loc[b.spine2 * 3 + 1] = X.lean * 0.4 + (X.chest || 0); }, chain);
    r.sc[b.spine1] = 1 + sin(st.t * 1.1) * 0.012 + st.maw * 0.02;
  },
  /* 一條觸手：點鏈（像繩子）＋目標形狀。沒事時在空中慢慢扭；goal 有東西時伸過去（w 越大越直接） */
  tent(r, T, ti, dt, X, wpt) {
    const s = r.s, n = T.n, P = T.P, O = T.O, L = T.L, ids = T.ids, st = r.st, root = ids[0]; r.inherit(root); const rx = r.p[root * 3], ry = r.p[root * 3 + 1], rz = r.p[root * 3 + 2];
    // 站好時的方向（跟著身體轉）
    const R = r.R, rr = root * 9, d0 = r.def.d0, k3 = root * 3; let dx = R[rr] * d0[k3] + R[rr + 1] * d0[k3 + 1] + R[rr + 2] * d0[k3 + 2], dy = R[rr + 3] * d0[k3] + R[rr + 4] * d0[k3 + 1] + R[rr + 5] * d0[k3 + 2], dz = R[rr + 6] * d0[k3] + R[rr + 7] * d0[k3 + 1] + R[rr + 8] * d0[k3 + 2];
    if (!T.init) { T.init = true; let x = rx, y = ry, z = rz; for (let i = 0; i <= n; i++) { if (i) { x += dx * L[i - 1] * s; y += dy * L[i - 1] * s; z += dz * L[i - 1] * s; } P[i * 3] = O[i * 3] = x; P[i * 3 + 1] = O[i * 3 + 1] = y; P[i * 3 + 2] = O[i * 3 + 2] = z; } }
    // 目標形狀：背上的往上拱起來再往外甩、尖端在空中畫圈；肚子的垂下來在地上扭
    const t = st.t, sp = X.tentSpread || 0, lim = T.limp, c = cos(r.yaw), sn = sin(r.yaw), up = T.belly ? -0.35 : 0.9 - lim * 1.4, Q = TQ; let x = rx, y = ry, z = rz, hx = dx, hy = dy, hz = dz;
    { const l = hyp(hx, hz) || 1; hx /= l; hz /= l; } let a = 0, e = T.belly ? -0.2 : 0.55 + sp * 0.3;
    for (let i = 0; i <= n; i++) { Q[i * 3] = x; Q[i * 3 + 1] = y; Q[i * 3 + 2] = z; if (i === n) break; const k = i / n, ya = sin(t * 0.55 + T.ph + i * 0.55) * (0.22 + k * 0.25) + sp * 0.15 * (k < 0.5 ? 1 : -0.5), pa = (T.belly ? 0.18 : -0.24 + k * (0.55 - sp * 0.4)) * (1 - lim) + sin(t * 0.43 + T.ph2 + i * 0.7) * (0.12 + k * 0.2) + lim * 0.35; a += ya; e -= pa; const ce = cos(e), l = L[i] * s, ax = hx * cos(a) + hz * sin(a), az = -hx * sin(a) + hz * cos(a); x += ax * ce * l; y += sin(e) * l + (i === 0 ? up * 0 : 0); z += az * ce * l; const g = r.gy(x, z) + T.r * s * 0.5; if (y < g) y = g; }
    // 伸向目標：用 FABRIK 從目前的形狀算一條碰得到目標的曲線
    T.ww = lerp(T.ww, T.goal ? T.w : 0, min(1, dt * (T.goal ? 8 : 3))); if (T.goal && T.ww > 0.01) { const B = FB; for (let i = 0; i <= n * 3 + 2; i++) B[i] = P[i]; fabrik(B, L, n, s, rx, ry, rz, T.goal.x, T.goal.y, T.goal.z); for (let i = 0; i <= n; i++) for (let k2 = 0; k2 < 3; k2++) Q[i * 3 + k2] = lerp(Q[i * 3 + k2], B[i * 3 + k2], T.ww * (0.7 + 0.3 * i / n)); }
    // 點鏈：慣性＋往目標形狀拉＋長度固定＋不穿地
    const h = Math.min(dt, 1 / 30), kk = (T.goal ? 10 + T.stiff * 30 : 3.5) * (1 - lim * 0.85), g = (2 + lim * 9) * h * h;
    for (let i = 1; i <= n; i++) { const q = i * 3, px = P[q], py = P[q + 1], pz = P[q + 2]; P[q] += (px - O[q]) * 0.9; P[q + 1] += (py - O[q + 1]) * 0.9 - g; P[q + 2] += (pz - O[q + 2]) * 0.9; O[q] = px; O[q + 1] = py; O[q + 2] = pz; const w = Math.min(1, kk * h * (1.6 - i / n * 0.8)); P[q] += (Q[q] - P[q]) * w; P[q + 1] += (Q[q + 1] - P[q + 1]) * w; P[q + 2] += (Q[q + 2] - P[q + 2]) * w; }
    P[0] = rx; P[1] = ry; P[2] = rz; for (let it = 0, itN = T.goal ? 8 : 4; it < itN; it++) { for (let i = 0; i < n; i++) { const a2 = i * 3, b2 = a2 + 3, ex = P[b2] - P[a2], ey = P[b2 + 1] - P[a2 + 1], ez = P[b2 + 2] - P[a2 + 2], dl = hyp(ex, ey, ez) || 1e-6, f2 = (dl - L[i] * s) / dl; if (i === 0) { P[b2] -= ex * f2; P[b2 + 1] -= ey * f2; P[b2 + 2] -= ez * f2; } else { P[a2] += ex * f2 * 0.5; P[a2 + 1] += ey * f2 * 0.5; P[a2 + 2] += ez * f2 * 0.5; P[b2] -= ex * f2 * 0.5; P[b2 + 1] -= ey * f2 * 0.5; P[b2 + 2] -= ez * f2 * 0.5; } } for (let i = 1; i <= n; i++) { const q = i * 3, gg = r.gy(P[q], P[q + 2]) + T.r * s * (1 - i / n * 0.75) * 0.8; if (P[q + 1] < gg) { P[q + 1] = gg; O[q] = lerp(O[q], P[q], 0.3); O[q + 2] = lerp(O[q + 2], P[q + 2], 0.3); } } }
    // 骨頭照點的位置轉
    for (let i = 0; i < n; i++) { const id = ids[i]; if (i) { const pi = ids[i - 1]; for (let q = 0; q < 9; q++) R[id * 9 + q] = R[pi * 9 + q]; r.p[id * 3] = P[i * 3]; r.p[id * 3 + 1] = P[i * 3 + 1]; r.p[id * 3 + 2] = P[i * 3 + 2]; } r.aim(id, P[i * 3 + 3], P[i * 3 + 4], P[i * 3 + 5]); r.done[id] = 1; }
  },
  act(r, A, X) {
    const u = A.u, st = r.st;
    if (A.k === 'roar' || A.k === 'howl') { const k = smooth(0, 0.25, u) * (1 - smooth(0.8, 1, u)); X.maw = 0.95 * k; X.jaw = 0.15 + 0.6 * k; X.headP = [sin(A.t * 2) * 0.2, -0.55 * k]; X.tentSpread = k; X.chest = -0.15 * k; X.crouch = -0.1 * k; }
    else if (A.k === 'eat') { const t = A.t; X.maw = 0.75 + 0.25 * sin(t * 4); X.lean += 0.25; X.headP = [0, 0.6]; X.jaw = 0.3 + 0.2 * sin(t * 5); }
    else if (A.k === 'stomp') { const k = smooth(0.1, 0.45, u) * (1 - smooth(0.5, 0.58, u)); X.crouch += smooth(0.5, 0.58, u) * (1 - smooth(0.7, 1, u)) * 0.35; X.lean += 0.12 * k; const f = r.feet[A.side > 0 ? 0 : 1]; if (k > 0 && !f.sw) f.y = r.gy(f.x, f.z) + k * 1.6 * r.s; else if (!f.sw) f.y = r.gy(f.x, f.z); X.maw = 0.3 * k; }
    else if (A.k === 'swipe') { const sd = A.side || 1, k = smooth(0.1, 0.4, u) * (1 - smooth(0.6, 1, u)), sw = smooth(0.35, 0.6, u), c = cos(r.yaw), s = sin(r.yaw), a = lerp(1.3, -0.9, sw) * sd, R0 = 4.2 * r.s; X['arm' + (sd > 0 ? 'L' : 'R')] = k > 0.02 ? { x: r.x + (s * cos(a) + c * sin(a)) * R0, y: r.y + lerp(5.5, 2.2, sw) * r.s, z: r.z + (c * cos(a) - s * sin(a)) * R0 } : null; X.lean += 0.2 * k; X.rol = -sd * 0.08 * k; }
    else if (A.k === 'stagger') { const k = sin(PI * u); X.lean -= 0.18 * k; X.rol = (A.side || 1) * 0.07 * k; X.maw = 0.5 * k; X.tentSpread = -0.5 * k; }
    else if (A.k === 'reach') { X.lean += 0.15; X.maw = 0.4; }
    else st.dizzy = true;
  }
};
const FB = new Float64Array(64 * 3);
function fabrik(B, L, n, s, rx, ry, rz, tx, ty, tz) { // 鏈條伸向 t（根部固定）；夠不到就盡量伸直
  let tot = 0; for (let i = 0; i < n; i++) tot += L[i] * s; const dd = hyp(tx - rx, ty - ry, tz - rz); if (dd > tot * 0.995) { const k = tot * 0.995 / dd; tx = rx + (tx - rx) * k; ty = ry + (ty - ry) * k; tz = rz + (tz - rz) * k; }
  for (let it = 0; it < 4; it++) { B[n * 3] = tx; B[n * 3 + 1] = ty; B[n * 3 + 2] = tz; for (let i = n - 1; i >= 0; i--) { const a = i * 3, b2 = a + 3, ex = B[a] - B[b2], ey = B[a + 1] - B[b2 + 1], ez = B[a + 2] - B[b2 + 2], l = hyp(ex, ey, ez) || 1e-6, k = L[i] * s / l; B[a] = B[b2] + ex * k; B[a + 1] = B[b2 + 1] + ey * k; B[a + 2] = B[b2 + 2] + ez * k; }
    B[0] = rx; B[1] = ry; B[2] = rz; for (let i = 0; i < n; i++) { const a = i * 3, b2 = a + 3, ex = B[b2] - B[a], ey = B[b2 + 1] - B[a + 1], ez = B[b2 + 2] - B[a + 2], l = hyp(ex, ey, ez) || 1e-6, k = L[i] * s / l; B[b2] = B[a] + ex * k; B[b2 + 1] = B[a + 1] + ey * k; B[b2 + 2] = B[a + 2] + ez * k; } }
}
BM.fabrik = fabrik;

/* ---------- 樓梯怪：wake 0＝完全是樓梯（每根骨頭剛好在站好時的位置）、1＝醒著。中間是變身：發抖→眼睛長出來→扶手抬起→腳伸出來把整座樓梯撐高→下巴掉開 ---------- */
const SF = new Float64Array(9), SV = [0, 0, 0], SL = {};
BM.CTL.stair = {
  init(r) {
    const d = r.def, b = d.bi, st = r.st, J = d.J; st.wake = 0; st.goal = 0; st.t = rnd(0, 9); st.v = 0; st.yr = 0; st.ph = 0; st.h = 0;
    st.legs = []; for (const sd of ['L', 'R']) for (let k = 0; k < 3; k++) { const s = sd === 'L' ? 1 : -1, fe = b['fem' + sd + k], tb = b['tib' + sd + k], z0 = J[fe * 3 + 2]; st.legs.push({ sd: s, k, cx: b['coxa' + sd + k], fe, tb, grp: (k + (s > 0 ? 0 : 1)) % 2, x: 0, y: 0, z: 0, sw: false, u: 0, armed: true, home: [s * 1.22, z0 * 1.12 + (k === 0 ? 0.22 : k === 2 ? -0.2 : 0)], fold: [s * 0.45, 0.1, z0 + (k === 2 ? 1.08 : -1.08)], pole: k === 2 ? 1 : -1, l2: d.bl[tb] }); }
    r.feet = st.legs; st.arms = ['L', 'R'].map(sd => ({ sd: sd === 'L' ? 1 : -1, cl: b['clav' + sd], ar: b['arm' + sd], fo: b['fore' + sd], ha: b['hand' + sd], T: null, w: 0 }));
    st.eyes = []; for (const sd of ['L', 'R']) for (let k = 1; k <= 3; k++) st.eyes.push(b['eye' + sd + k]); st.seg = ['spine1', 'head', 'jaw', 'spine', 'pelvis'].map(k => b[k]);
  },
  place(r) { const st = r.st; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; for (const f of st.legs) this.footHome(r, f, f); for (const f of st.legs) f.sw = false; },
  footHome(r, f, o) { const c = cos(r.yaw), s = sin(r.yaw); o.x = r.x + c * f.home[0] + s * f.home[1]; o.z = r.z - s * f.home[0] + c * f.home[1]; o.y = r.gy(o.x, o.z); return o; },
  react(r, part, dx, dz, pow) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c; st.pitV = (st.pitV || 0) - lz * 1.2 * pow; st.rolV = (st.rolV || 0) - lx * 1.4 * pow; st.jawV = (st.jawV || 0) + 2 * pow; st.flinch = 1; },
  pose(r, dt, spd) {
    const d = r.def, b = d.bi, st = r.st, J = d.J, R = r.R; if (r.first) this.place(r); st.t += dt;
    // 變身進度：醒來快（約 2.4 秒）、睡回去慢一點（約 3.2 秒）
    st.wake = st.goal > st.wake ? min(st.goal, st.wake + dt / 2.4) : max(st.goal, st.wake - dt / 3.2); const k = st.wake;
    if (k <= 0 && st.goal <= 0 && !r.act && !st.flinch && !r.first) { if ((st.asleep = (st.asleep || 0) + 1) > 3 && hyp(r.x - st.lx, r.z - st.lz) < 1e-4 && r.yaw === st.lyaw) return false; } else st.asleep = 0; // 完全是樓梯：姿勢不會變，不用再算
    const trem = smooth(0, 0.12, k) * (1 - smooth(0.55, 0.75, k)), eyes = smooth(0.06, 0.3, k), armK = smooth(0.15, 0.45, k), rise = smooth(0.3, 0.78, k), legK = smooth(0.24, 0.66, k), jawK = smooth(0.62, 0.92, k); st.armK = armK; st.legK = legK; st.rise = rise; st.eyeK = eyes;
    const idt = 1 / Math.max(dt, 1e-3), vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt, jump = hyp(r.x - st.lx, r.z - st.lz) > 4; st.lx = r.x; st.lz = r.z; if (jump) this.place(r); const yr = clamp(angd(r.yaw - st.lyaw) * idt, -4, 4); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 6); const sp = jump ? 0 : min(hyp(vx, vz), 9); st.v += (sp - st.v) * min(1, dt * 6); const v = st.v;
    const A = r.act, X = { pit: 0, rol: 0, fwd: 0, h: 0, jaw: 0, arm: [null, null], look: r.look, spread: 0 }; if (A && k > 0.9) this.act(r, A, X);
    // 腳：三隻一組輪流（左前、右中、左後一組）；醒著才走
    const f = 1.5 + 0.38 * v, duty = 0.5, swT = (1 - duty) / f, stT = duty / f; let far = 0; const c = cos(r.yaw), sn = sin(r.yaw);
    if (legK >= 0.999) { for (const ft of st.legs) if (!ft.sw) { const hx = r.x + c * ft.home[0] + sn * ft.home[1], hz = r.z - sn * ft.home[0] + c * ft.home[1]; far = max(far, hyp(ft.x - hx, ft.z - hz)); } const moving = v > 0.08 || far > 0.3 || abs(st.yr) > 0.2; if (moving) st.ph += f * dt; r.ph = st.ph;
      for (const ft of st.legs) { const q = frac(st.ph - ft.grp * 0.5); if (q < duty) ft.armed = true; if (!ft.sw && moving && q >= duty && ft.armed) { ft.sw = true; ft.armed = false; ft.u = 0; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; }
        if (ft.sw) { ft.u += dt / swT; const u = min(1, ft.u), rem = (1 - u) * swT, py = r.yaw + st.yr * rem, pc = cos(py), ps = sin(py), hz2 = ft.home[1] + v * stT * 0.5, tx = r.x + vx * rem + pc * ft.home[0] + ps * hz2, tz = r.z + vz * rem - ps * ft.home[0] + pc * hz2; if (u >= 1) { ft.sw = false; ft.x = tx; ft.z = tz; ft.y = r.gy(tx, tz); r.landed.push(ft); r.stepped = 1; } else { const e = smooth(0, 1, u); ft.x = lerp(ft.fx, tx, e); ft.z = lerp(ft.fz, tz, e); ft.y = lerp(ft.fy, r.gy(tx, tz), e) + 0.28 * sin(PI * u); } } } }
    else for (const ft of st.legs) { this.footHome(r, ft, ft); ft.sw = false; }
    // 身體
    st.pit = spr(st, 'pit', 0, 30, 7, dt); st.rol = spr(st, 'rol', 0, 30, 7, dt); st.jw = spr(st, 'jaw', 0, 40, 8, dt); st.flinch = max(0, (st.flinch || 0) - dt * 3);
    const bob = legK >= 0.999 ? -abs(sin(st.ph * 2 * PI)) * 0.04 * smooth(0.05, 1, v) : 0, h = 0.52 * rise + bob + X.h + (k > 0.9 ? sin(st.t * 1.6) * 0.015 : 0); st.h = h;
    const pit = (X.pit + st.pit * k + (k > 0.9 ? -0.03 * smooth(0, 4, v) : 0)) * rise, rol = (X.rol + st.rol * k - st.yr * 0.04 * smooth(0, 3, v)) * rise;
    eul(SF, 0, r.yaw, pit, rol); const gy = r.gy(r.x, r.z) - 0; r.y = gy;
    const root = b.pelvis, jx = J[root * 3], jy = J[root * 3 + 1], jz = J[root * 3 + 2], fw = X.fwd;
    r.loc.fill(0); const tr = trem * 0.022, ns = i => sin(st.t * 37 + i * 2.1) * sin(st.t * 23 + i * 1.3);
    for (let i = 0; i < st.seg.length; i++) { const sg = st.seg[i]; if (sg === b.jaw) continue; r.loc[sg * 3] = ns(i) * tr * 0.4; r.loc[sg * 3 + 1] = ns(i + 5) * tr + (k > 0.9 ? sin(st.t * 1.6 + i) * 0.006 : 0); r.loc[sg * 3 + 2] = ns(i + 9) * tr * 0.6; }
    r.loc[b.head * 3 + 1] += X.headP || 0; r.loc[b.jaw * 3 + 1] = (jawK * 0.55 + X.jaw + st.jw * 0.1) * (k > 0.02 ? 1 : 0); // 下巴：第一階往前倒
    const RX = r.x + c * jx + sn * jz + sin(r.yaw) * fw, RY = gy + h + jy, RZ = r.z - sn * jx + c * jz + cos(r.yaw) * fw, LW = (lx, ly, lz, o) => { const x = lx - jx, y = ly - jy, z = lz - jz; o.x = RX + SF[0] * x + SF[1] * y + SF[2] * z; o.y = RY + SF[3] * x + SF[4] * y + SF[5] * z; o.z = RZ + SF[6] * x + SF[7] * y + SF[8] * z; return o; }; st.LW = LW;
    const chain = {};
    for (const ft of st.legs) chain[ft.fe] = () => { r.inheritRaw(ft.fe); const a = ft.fe * 3, P = r.p, s = r.s, l1 = d.bl[ft.fe] * s, l2 = ft.l2 * s;
      // 收起來：腳尖、膝蓋都在樓梯裡面；伸出來：腳踩在地上、膝蓋往上往外
      const fl = ft.fold, w0 = SV; const fx = r.x + c * fl[0] + sn * fl[2], fz = r.z - sn * fl[0] + c * fl[2]; let tx = lerp(fx, ft.x, legK), ty = lerp(gy + fl[1] + st.h * 0.95, ft.y + 0.01, legK), tz = lerp(fz, ft.z, legK);
      const ox = lerp(-c * ft.sd * 0.9, c * ft.sd * 0.55, legK), oy = lerp(-0.15, 1, legK), oz = lerp(sn * ft.sd * 0.9, -sn * ft.sd * 0.55, legK); // 收起來：腳幾乎伸直、平躺在踏階底下，膝蓋往內彎（不會從踏板穿出來）
      let dx = tx - P[a], dy = ty - P[a + 1], dz = tz - P[a + 2], dd = hyp(dx, dy, dz); if (dd < 1e-5) return; dx /= dd; dy /= dd; dz /= dd; dd = clamp(dd, abs(l1 - l2) * 1.03 + 1e-3, (l1 + l2) * 0.999);
      let kk = ox * dx + oy * dy + oz * dz, mx = ox - dx * kk, my = oy - dy * kk, mz = oz - dz * kk; const ml = hyp(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml; const ca = clamp((l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd), -1, 1), sa = sqrt(1 - ca * ca);
      r.aimAt(ft.fe, ft.tb, P[a] + dx * l1 * ca + mx * l1 * sa, P[a + 1] + dy * l1 * ca + my * l1 * sa, P[a + 2] + dz * l1 * ca + mz * l1 * sa); r.inheritRaw(ft.tb); r.aim(ft.tb, P[a] + dx * dd, P[a + 1] + dy * dd, P[a + 2] + dz * dd); r.done[ft.fe] = r.done[ft.tb] = 1; };
    // 扶手（手臂）：躺在樓梯兩邊＝站好時的樣子；抬起來像螳螂一樣舉在前面；攻擊時伸到目標
    st.arms.forEach((am, i) => { chain[am.ar] = () => { r.inheritRaw(am.ar); const T = X.arm[i], s = am.sd, P = r.p;
      const bx = J[am.ha * 3], by = J[am.ha * 3 + 1], bz = J[am.ha * 3 + 2], ix = s * 0.95, iy = 2.25 + sin(st.t * 1.3 + i) * 0.06, iz = 0.75 + sin(st.t * 0.9 + i * 2) * 0.08, lx = lerp(bx, ix, armK), ly = lerp(by, iy, armK), lz = lerp(bz, iz, armK);
      LW(lx, ly, lz, SL); let tx = SL.x, ty = SL.y, tz = SL.z;
      if (T) { am.w = min(1, am.w + dt * 10); } else am.w = max(0, am.w - dt * 4); if (am.w > 0 && am.Tl) { tx = lerp(tx, am.Tl.x, am.w); ty = lerp(ty, am.Tl.y, am.w); tz = lerp(tz, am.Tl.z, am.w); } if (T) am.Tl = T;
      const px = SF[1] * 1 + SF[0] * s * 0.6 * armK, py = SF[4] * 1 + SF[3] * s * 0.6 * armK, pz = SF[7] * 1 + SF[6] * s * 0.6 * armK; r.ik2(am.ar, am.fo, am.ha, tx, ty, tz, px, py, pz);
      if (armK > 0.001) { const hx = P[am.ha * 3], hy = P[am.ha * 3 + 1], hz = P[am.ha * 3 + 2], hl = d.bl[am.ha], ax = lerp(hx, hx + sin(r.yaw) * 0.55 + c * s * 0.1, armK), ay = hy - hl, az = lerp(hz, hz + c * 0.55 - sn * s * 0.1, armK); if (am.w > 0 && am.Tl && am.Tl.aim) r.aim(am.ha, lerp(ax, am.Tl.aim.x, am.w), lerp(ay, am.Tl.aim.y, am.w), lerp(az, am.Tl.aim.z, am.w)); else r.aim(am.ha, ax, ay, az, armK); }
      r.done[am.ar] = r.done[am.fo] = r.done[am.ha] = 1; }; });
    // 眼睛：從豎板裡長出來、看著目標、被打會縮一下
    for (const e of st.eyes) chain[e] = () => { r.inherit(e); const L = X.look; if (L && eyes > 0.3) r.aim(e, L.x, L.y, L.z, 0.85); r.sc[e] = max(0.001, eyes * (1 - st.flinch * 0.35) * (1 + (k > 0.9 ? 0.04 * sin(st.t * 3 + e) : 0))); r.done[e] = 1; };
    r.pass(i => { for (let q = 0; q < 9; q++) R[i * 9 + q] = SF[q]; r.p[i * 3] = RX; r.p[i * 3 + 1] = RY; r.p[i * 3 + 2] = RZ; }, chain);
  },
  act(r, A, X) {
    const u = A.u, sd = A.side || 1, i = sd > 0 ? 0 : 1, T = A.tgt;
    if (A.k === 'stab' && T) { const wind = smooth(0.0, 0.35, u) * (1 - smooth(0.35, 0.45, u)), hit = smooth(0.38, 0.48, u) * (1 - smooth(0.62, 0.95, u)), k2 = max(wind, hit); X.pit = 0.28 * hit - 0.12 * wind; X.fwd = 0.45 * hit; X.h = 0.1 * hit; X.rol = -sd * 0.1 * k2;
      if (k2 > 0.01) { const am = r.st.arms[i], P = r.p, sx = P[am.ar * 3], sy = P[am.ar * 3 + 1], sz = P[am.ar * 3 + 2], ty = T.y + 0.15, dx = T.x - sx, dy = ty - sy, dz = T.z - sz, dl = hyp(dx, dy, dz) || 1, hl = r.def.bl[am.ha] * 0.95, wx = r.x + sin(r.yaw) * 0.4 + cos(r.yaw) * sd * 1.1, wz = r.z + cos(r.yaw) * 0.4 - sin(r.yaw) * sd * 1.1; X.arm[i] = { x: lerp(wx, T.x - dx / dl * hl, hit), y: lerp(r.y + 3.4, ty - dy / dl * hl, hit), z: lerp(wz, T.z - dz / dl * hl, hit), aim: { x: lerp(wx + sin(r.yaw), T.x + dx / dl * 0.3, hit), y: lerp(r.y + 3.2, ty + dy / dl * 0.3, hit), z: lerp(wz + cos(r.yaw), T.z + dz / dl * 0.3, hit) } }; } }
    else if (A.k === 'bite') { const go = smooth(0.15, 0.45, u) * (1 - smooth(0.55, 0.95, u)); X.fwd = go * 0.6; X.pit = go * 0.22; X.h = -go * 0.18; X.jaw = u < 0.45 ? smooth(0.05, 0.4, u) * 0.6 : u < 0.52 ? -0.5 : 0; }
    else if (A.k === 'roar') { const k2 = smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)); X.pit = -0.3 * k2; X.h = 0.12 * k2; X.jaw = 0.5 * k2 + 0.08 * sin(A.t * 40) * k2; X.arm[0] = k2 > 0.05 ? { x: r.x + cos(r.yaw) * 1.6 + sin(r.yaw) * 0.5, y: r.y + 3.1, z: r.z - sin(r.yaw) * 1.6 + cos(r.yaw) * 0.5 } : null; X.arm[1] = k2 > 0.05 ? { x: r.x - cos(r.yaw) * 1.6 + sin(r.yaw) * 0.5, y: r.y + 3.1, z: r.z + sin(r.yaw) * 1.6 + cos(r.yaw) * 0.5 } : null; }
    else if (A.k === 'eat' && T) { const t = A.t; X.pit = 0.2; X.h = -0.15; X.jaw = 0.35 + 0.3 * sin(t * 9); const m = { x: r.x + sin(r.yaw) * 1.15, y: r.y + 0.55, z: r.z + cos(r.yaw) * 1.15 }; X.arm[0] = { x: m.x + cos(r.yaw) * 0.3, y: m.y + 0.9, z: m.z - sin(r.yaw) * 0.3, aim: T }; X.arm[1] = { x: m.x - cos(r.yaw) * 0.3, y: m.y + 0.9, z: m.z + sin(r.yaw) * 0.3, aim: T }; }
    else if (A.k === 'stagger') { const k2 = sin(PI * u); X.pit = -0.15 * k2 * (A.back || 1); X.rol = sd * 0.12 * k2; X.jaw = 0.3 * k2; }
  }
};

/* ---------- 畫在場景裡的一隻 ---------- */
const bone = (inst, i) => { const o = new THREE.Object3D(); o.matrixAutoUpdate = false; o.updateWorldMatrix = function () { const R = inst.rig.R, p = inst.rig.p, r = i * 9; this.matrixWorld.set(R[r], R[r + 1], R[r + 2], p[i * 3], R[r + 3], R[r + 4], R[r + 5], p[i * 3 + 1], R[r + 6], R[r + 7], R[r + 8], p[i * 3 + 2], 0, 0, 0, 1); }; return o; };
BM.make = function (def, v) {
  v = v || {}; const inst = { def, v, rig: new Rig(def, { scale: v.scale, gy: v.gy }), bones: {}, av: { name: 'beast_' + def.id }, inner: null, root: null }, g = inst.grp = new THREE.Group(), m = inst.mat = BM.material(def, v), mesh = inst.mesh = new THREE.SkinnedMesh(def.geo, m), BO = def.bones.map((n, i) => inst.bones[n] = bone(inst, i)), sk = new THREE.Skeleton(BO, BO.map(() => new THREE.Matrix4()));
  inst.root = inst.inner = g; sk.computeBoneTexture(); inst.dirty = true; sk.update = function () { if (inst.dirty) { inst.dirty = false; if (this.boneTexture) this.boneTexture.needsUpdate = true; } };
  mesh.bindMode = 'attached'; mesh.skeleton = sk; mesh.bindMatrix.copy(def.bind); mesh.bindMatrixInverse.identity(); mesh.updateMatrixWorld = function (f) { THREE.Mesh.prototype.updateMatrixWorld.call(this, f); }; mesh.castShadow = true; mesh.receiveShadow = false; g.add(mesh); inst.sk = sk; ground(inst); return inst;
};
/* 腳底下：接觸的地方變暗（不然像浮在地上，手機沒有影子也看得出站在地上）；三頭犬的岩漿裂縫、戰馬的鬼火晚上會照亮腳邊的地面 */
let GT = null, PG = null;
function gtex() {
  if (GT) return GT; GT = {}; PG = new THREE.PlaneGeometry(1, 1); PG.rotateX(-Math.PI / 2);
  const mk = fn => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext && c.getContext('2d'); if (x && x.createRadialGradient) fn(x); const t = new THREE.CanvasTexture(c); return t; };
  GT.round = mk(x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.7)'); g.addColorStop(0.75, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  GT.box = mk(x => { for (let i = 0; i < 12; i++) { const m = 3 + i * 1.6; x.fillStyle = 'rgba(255,255,255,0.13)'; x.fillRect(m, m, 64 - 2 * m, 64 - 2 * m); } }); // 方的（樓梯）：一圈一圈疊出柔和的邊
  return GT;
}
const GLOW = { hound: [0xff5a18, 0.55], steed: [0x40e0ff, 0.4] }, SHK = { stair: [0.62, 0.22, 'box'], hound: [0.5, 0.45, 'round'], steed: [0.5, 0.5, 'round'], titan: [0.55, 0.9, 'round'] };
function ground(inst) {
  if (BM.REG[inst.def.id] && BM.blobs) { if (typeof document !== 'undefined') BM.blobs(inst, BM.REG[inst.def.id], gtex()); return; }
  const id = inst.def.id, k = SHK[id]; if (!k || typeof document === 'undefined') return; const T = gtex();
  const sm = new THREE.MeshBasicMaterial({ color: 0x000000, map: T[k[2]], transparent: true, opacity: k[0], depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), sh = new THREE.Mesh(PG, sm); sh.renderOrder = 2; sh.matrixAutoUpdate = true; inst.grp.add(sh);
  let gl = null; if (GLOW[id]) { const gm = new THREE.MeshBasicMaterial({ color: GLOW[id][0], map: T.round, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); gl = new THREE.Mesh(PG, gm); gl.renderOrder = 3; inst.grp.add(gl); }
  const lim = Math.max(1.2, (inst.def.H || 2) * 0.45);
  inst.post = function (x, z) {
    const r = this.rig, p = r.p, nb = this.def.nb, yaw = r.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw), gy = this.v.gy ? this.v.gy(x, z) : r.y; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, lo = 1e9;
    for (let i = 0; i < nb; i++) { const h = p[i * 3 + 1] - gy; if (h > lim) continue; const dx = p[i * 3] - x, dz = p[i * 3 + 2] - z, lx = dx * fz - dz * fx, lz = dx * fx + dz * fz; if (lx < a0) a0 = lx; if (lx > a1) a1 = lx; if (lz < b0) b0 = lz; if (lz > b1) b1 = lz; if (h < lo) lo = h; }
    if (a0 > a1) { sh.visible = false; if (gl) gl.visible = false; return; }
    const m = k[1], cx = (a0 + a1) / 2, cz = (b0 + b1) / 2, w = a1 - a0 + m * 2, l = b1 - b0 + m * 2, wx = x + cx * fz + cz * fx, wz = z - cx * fx + cz * fz, gy2 = this.v.gy ? this.v.gy(wx, wz) : gy;
    sh.visible = true; sh.position.set(wx - x, gy2 + 0.03 - r.y, wz - z); sh.rotation.y = yaw; sh.scale.set(w, 1, l); sm.opacity = k[0] * Math.max(0.35, 1 - Math.max(0, lo) / 1.6);
    if (gl) { const nt = 1 - (G.dayF === undefined ? 1 : G.dayF), s = Math.max(w, l) * 1.7; gl.visible = nt > 0.05; gl.position.copy(sh.position); gl.position.y += 0.01; gl.scale.set(s, 1, s); gl.material.opacity = GLOW[id][1] * nt * (this.glowK === undefined ? 1 : this.glowK); }
  };
  inst.freeX = () => { sm.dispose(); if (gl) gl.material.dispose(); };
}
BM.sync = UM.sync; BM.free = UM.free; BM.gtex = gtex;
})();
