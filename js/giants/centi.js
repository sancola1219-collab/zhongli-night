'use strict';
/* 千手蜈蚣（centi）：十八公尺長，背上長滿從路面掀起來的人孔蓋、水溝蓋、柏油塊、鐵板，底下是一對一對拉長的人手（走路的 44 隻、背上和旁邊亂抓的 26 隻）。
   長身體的走法、立起來、倒下都在 chain.js；這裡只寫牠自己的招式、手掌怎麼貼著地、死掉怎麼扭。
   招式：rear 立起前半身五公尺多，頭先、身體跟著砸下來　bite 大顎夾住人　shake 夾著的人舉起來甩　coil 圍住 → 收緊 → 擠壓 → 鬆開　sting 身體彎過來，尾巴兩根鉤子從旁邊舉高、往下刺
   弱點：第 2～5 節的肚子從頭裂到尾，裡面三團發暗紅光的囊（會慢慢一縮一脹）；立起來時整排露出來。背上的殼會把子彈彈開。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.chain) return; const { smooth, lerp, sat, clamp, angd } = BM.u, sin = Math.sin, cos = Math.cos, hyp = Math.hypot, atan2 = Math.atan2, PI = Math.PI;
const UP = 6.6, LEN = 17; // 立起來的那一段有多長、全長
const CO = { t1: 0.47, t2: 0.71, t3: 0.87, R0: 2.95, R1: 1.85, v: 5.4 }; // 繞圈四段的分界（圍住／收緊／擠壓／鬆開）、圍住時和收緊後的半徑、頭跑多快
const DROP = u => smooth(0.5, 0.59, u); // 立起來以後砸下去的進度（頭到地）

/* ---------- 頭怎麼走（遊戲和看模型的工具共用；o 有 x、z、yaw） ---------- */
const turn = (o, x, z, rate, dt) => { const a = clamp(angd(atan2(x - o.x, z - o.z) - o.yaw), -rate * dt, rate * dt); o.yaw += a; return a; };
/* 整圈往中間收（或放開）：身體現在壓著的那一段路，慢慢變成半徑 rr 的圓 */
function gather(r, c0, rr, k) {
  const c = r.st.c, X = c.px, Z = c.pz, S = c.ps, n = X.length, e = c.sh - S[n - 1]; for (let i = 0; i < n; i++) { const dx = X[i] - c0.x, dz = Z[i] - c0.z, d = hyp(dx, dz) || 1e-6, f = 1 + (rr - d) / d * k * smooth(rr + 4.5, rr + 1.6, d); X[i] = c0.x + dx * f; Z[i] = c0.z + dz * f; }
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + hyp(X[i] - X[i - 1], Z[i] - Z[i - 1]); c.sh = S[n - 1] + e; const q = Math.max(0, n - 3), x = X[n - 1] - X[q], z = Z[n - 1] - Z[q], l = hyp(x, z) || 1; c.tx = x / l; c.tz = z / l;
}
const MOVE = {
  /* 立起來：前三成一邊抬頭一邊往前爬，讓目標落在砸得到的地方；接著後半身釘住，前半身轉向對準；鎖定以後就不再轉 */
  rear(r, o, u, dt, aim) {
    if (u < 0.3) { let v = 0; if (aim) { turn(o, aim.x, aim.z, 1.5, dt); const d = hyp(aim.x - o.x, aim.z - o.z); v = clamp((d - 1) * 2.2, 0, 4.7) * smooth(0, 0.12, u) * (1 - smooth(0.24, 0.3, u)) * Math.max(0, cos(angd(atan2(aim.x - o.x, aim.z - o.z) - o.yaw))); } o.x += sin(o.yaw) * v * dt; o.z += cos(o.yaw) * v * dt; return v; }
    if (u > 0.93) { BM.chainPin(r, 0); return 0; } BM.chainPin(r, UP); const p = r.st.c.pin; let dy = 0; if (aim && u < 0.47 && p) dy = clamp(angd(atan2(aim.x - p.x, aim.z - p.z) - atan2(o.x - p.x, o.z - p.z)), -1.1 * dt, 1.1 * dt); r.x = o.x; r.z = o.z; const q = BM.chainAim(r, UP, dy, Math.min(1, dt * 4)); o.x = q.x; o.z = q.z; o.yaw += dy + clamp(angd(q.a - o.yaw - dy), -1.5 * dt, 1.5 * dt); return 0;
  },
  /* 咬：一邊抬頭一邊往前爬，咬下去的時候嘴巴剛好到 */
  bite(o, u, dur, dt, aim) { if (!aim || u > 0.53) return 0; const dx = aim.x - o.x, dz = aim.z - o.z, d = hyp(dx, dz) - 0.95, v = clamp(d / Math.max(0.12, (0.53 - u) * dur) * 1.1, 0, 5.4) * smooth(0.02, 0.14, u) * Math.max(0, cos(angd(atan2(dx, dz) - o.yaw))); o.x += sin(o.yaw) * v * dt; o.z += cos(o.yaw) * v * dt; return v; },
  /* 繞圈：先跑一整圈把目標圍住（每一節都走頭走過的路）→ 尾巴不動、頭繼續往前鑽，整圈往中間收、疊成兩層 → 一下一下擠 → 放開、頭往外走 */
  coil(r, o, u, dt, a) {
    const c = a.c, d0 = a.r0 || (a.r0 = clamp(hyp(o.x - c.x, o.z - c.z), 3.2, 6.5)), pu = u > CO.t2 && u < CO.t3 ? Math.pow(sin(PI * 3 * (u - CO.t2) / (CO.t3 - CO.t2)), 2) : 0; a.pu = pu;
    if (u < CO.t1) return BM.chainRing(o, c, lerp(d0, CO.R0, smooth(0.04, 0.3, u)), a.dir, lerp(3.4, CO.v, smooth(0, 0.12, u)), dt);
    if (u < CO.t3) { const w = smooth(CO.t1, CO.t2, u), rr = lerp(CO.R0, CO.R1, w) - 0.2 * pu; gather(r, c, rr, 1 - Math.exp(-dt * 9)); return BM.chainRing(o, c, rr, a.dir, u < CO.t2 ? lerp(4.4, 2.6, w) : 2.6 * (1 - smooth(CO.t2, CO.t2 + 0.03, u)) + 0.08, dt); }
    const w = smooth(CO.t3, 1, u); gather(r, c, lerp(CO.R1, 2.7, w), 1 - Math.exp(-dt * 7)); return BM.chainRing(o, c, lerp(CO.R1, 4.6, w), a.dir, lerp(0.6, 3.6, w), dt);
  }
};
/* 尾巴的根部（離頭 LEN−TD 公尺）看過去，目標在哪個方向：＋＝尾巴要往左彎多少 */
const TD = 6.4, tailTo = (r, x, z) => { const q = BM.chainAt(r, LEN - TD, {}), e = BM.chainAt(r, LEN - TD + 1.2, {}), c = r.st.c, h = c.h[Math.min(c.N - 1, q.i + 1)]; return { a: angd(atan2(x - q.x, z - q.z) - (h + PI)), d: hyp(x - q.x, z - q.z), q, e }; };

/* ---------- 手掌：踩著的時候平貼在地上、方向也不變；抬起來的時候手指往下垂；身體離地時跟著前臂亂抓 ---------- */
const HA = new Float64Array(9), HC = new Float64Array(9), HO = {}, HT = [0, 0, 0];
const flat = (o, yaw, rol) => { const c = cos(yaw), s = sin(yaw), a = cos(rol), b = sin(rol); o[0] = c * a; o[1] = -c * b; o[2] = s; o[3] = b; o[4] = a; o[5] = 0; o[6] = -s * a; o[7] = s * b; o[8] = c; }; // Ry(yaw)·Rz(rol)
const roll3 = (o, R, i, rol) => { const a = cos(rol), b = sin(rol); for (let k = 0; k < 9; k += 3) { const x = R[i + k], y = R[i + k + 1]; o[k] = x * a + y * b; o[k + 1] = -x * b + y * a; o[k + 2] = R[i + k + 2]; } }; // R·Rz(rol)
const blend = (o, A, B, w) => { for (let k = 0; k < 9; k++) o[k] = A[k] + (B[k] - A[k]) * w; let l = hyp(o[0], o[3], o[6]) || 1; o[0] /= l; o[3] /= l; o[6] /= l; const d = o[0] * o[1] + o[3] * o[4] + o[6] * o[7]; o[1] -= o[0] * d; o[4] -= o[3] * d; o[7] -= o[6] * d; l = hyp(o[1], o[4], o[7]) || 1; o[1] /= l; o[4] /= l; o[7] /= l; o[2] = o[3] * o[7] - o[6] * o[4]; o[5] = o[6] * o[1] - o[0] * o[7]; o[8] = o[0] * o[4] - o[3] * o[1]; };
function hands(r, X, b) {
  const st = r.st, c = st.c, R = r.R; for (const f of r.feet) {
    const h = f.hb === undefined ? f.hb = b['hand' + (f.sd > 0 ? 'L' : 'R') + f.k] : f.hb; if (h === undefined) continue; r.inheritRaw(h); const i = h * 9, H = c.h[f.sg]; let w, rol = 0; if (f.hy === undefined) f.hy = H;
    if (X.dead) { w = f.cu || 0; } else { if (f.sw && !f.air) { f.hy += angd(H - f.hy) * smooth(0.1, 0.8, f.s); rol = -f.sd * Math.min(0.75 * sin(PI * Math.pow(f.s, 0.8)), Math.asin(clamp((f.y - r.gy(f.x, f.z)) / (0.5 * r.s), 0, 1))); } else if (f.air) f.hy = H; w = Math.max(smooth(0.15, 0.8, f.bw), f.hw || 0); }
    flat(HA, f.hy, rol); if (w > 0) { roll3(HC, R, f.f * 9, -f.sd * (0.95 + 0.25 * sin(st.t * 3.1 + f.rp * 4) * (X.dead ? 0.2 : 1))); blend(HO.m || (HO.m = new Float64Array(9)), HA, HC, w); for (let k = 0; k < 9; k++) R[i + k] = HO.m[k]; const nm = (f.sd > 0 ? 'L' : 'R') + f.k, tw = r.def.meta.tw; for (let n = 0; n < 2; n++) { const t = n ? tw && tw[nm] && tw[nm][1] : r.def.meta.tip['hand' + nm]; if (!t) continue; const q = r.at(h, t, HO), g = r.gy(q.x, q.z) + 0.05; if (q.y < g) { const u = sat((g - q.y) / 0.22); for (let k = 0; k < 9; k++) HC[k] = R[i + k]; blend(HO.m, HC, HA, u); for (let k = 0; k < 9; k++) R[i + k] = HO.m[k]; } } } else for (let k = 0; k < 9; k++) R[i + k] = HA[k];
    if (X.dead) { const nm = (f.sd > 0 ? 'L' : 'R') + f.k, tw = r.def.meta.tw[nm]; let up = r.gy(r.p[h * 3], r.p[h * 3 + 2]) + 0.09 - r.p[h * 3 + 1]; for (const t of [r.def.meta.tip['hand' + nm], tw[1]]) { const q = r.at(h, t, HO); up = Math.max(up, r.gy(q.x, q.z) + 0.05 - q.y); } if (up > 0) r.p[h * 3 + 1] += up; }
    r.done[h] = 1;
  }
}
/* 背上和旁邊亂抓的手：各自慢慢搖、忽然抓一下；死了就往後倒、貼在身上 */
function grabbers(r, X, b) {
  const st = r.st, R = r.R; for (let n = 0; ; n++) { const i = b['bk' + n]; if (i === undefined) break; const o = r.def.par[i] * 9, J = r.def.J, sd = J[i * 3] > 0 ? 1 : -1, side = n > 9, t = st.t * (1.3 + 0.12 * (n % 4)) + n * 2.4, g = smooth(0.55, 0.95, sin(t * 0.7 + n)) * (r.alert || r.act ? 1 : 0.5); r.rot(i, 0.32 * sin(t) + 0.35 * g * sin(t * 4), 0.26 * sin(t * 1.3 + 1) - 0.35 * g, 0.28 * cos(t * 0.9) * sd); r.fk(i); if (X.dead) { const w = smooth(0.2, 1.5, st.deadT - 0.15 * n % 1.1), x = sd * (side ? 0.55 : 0.45), y = side ? -0.35 : 0.1, z = -1; r.aim(i, r.p[i * 3] + R[o] * x + R[o + 1] * y + R[o + 2] * z, r.p[i * 3 + 1] + R[o + 3] * x + R[o + 4] * y + R[o + 5] * z, r.p[i * 3 + 2] + R[o + 6] * x + R[o + 7] * y + R[o + 8] * z, w); const t = r.at(i, r.def.meta.tip['bk' + n], HO), g = r.gy(t.x, t.z) + 0.12; if (t.y < g) r.aim(i, t.x, Math.max(g, r.p[i * 3 + 1] - 0.1) + (g - t.y) * 0.4, t.z); } r.done[i] = 1; }
}
/* 每根骨頭身上最突出的幾個點（從網格算一次、記在模型上）：死掉的手用這些點貼地，手肘才不會埋進地裡 */
const DIRS = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRS.push([x, y, z]);
function ends(d) {
  if (d.ends) return d.ends; const E = d.ends = {}, A = d.A; if (!A || !A.pos || !A.si) return E; const P = A.pos, k = d.half / 32767, w = {}; d.bones.forEach((n, i) => { if (/^(bk|arm|fore|hand)/.test(n)) w[i] = DIRS.map(() => [-1e9, -1]); });
  for (let v = 0, n = P.length / 4; v < n; v++) { let m = 0; for (let j = 1; j < 4; j++) if (A.sw[v * 4 + j] > A.sw[v * 4 + m]) m = j; const e = w[A.si[v * 4 + m]]; if (e) for (let j = 0; j < 26; j++) { const D = DIRS[j], t = P[v * 4] * D[0] + P[v * 4 + 1] * D[1] + P[v * 4 + 2] * D[2]; if (t > e[j][0]) { e[j][0] = t; e[j][1] = v; } } }
  for (const i in w) E[i] = [...new Set(w[i].map(e => e[1]))].filter(v => v >= 0).map(v => [P[v * 4] * k + d.c[0], P[v * 4 + 1] * k + d.c[1], P[v * 4 + 2] * k + d.c[2]]); return E;
}
const sunk = (r, i) => { let e = 0; for (const p of ends(r.def)[i] || []) { const q = r.at(i, p, HO); e = Math.max(e, r.gy(q.x, q.z) + 0.015 - q.y); } return e; };
function onGround(r, b) { for (const f of r.feet) { let e = Math.max(sunk(r, f.a), sunk(r, f.f)); if (e > 0) { r.p[f.a * 3 + 1] += e; r.p[f.f * 3 + 1] += e; if (f.hb !== undefined) r.p[f.hb * 3 + 1] += e; } if (f.hb !== undefined && (e = sunk(r, f.hb)) > 0) r.p[f.hb * 3 + 1] += e; } for (let n = 0; b['bk' + n] !== undefined; n++) { const i = b['bk' + n], e = sunk(r, i); if (e > 0) r.p[i * 3 + 1] += e; } }
/* ---------- 死掉：從頭開始一節一節扭、甩、翻過去，手慢慢往肚子縮 ---------- */
function writhe(r, dt) { // 每一節被拉向一條 S 形的線（越後面越晚），一邊拉一邊左右甩，最後停在那裡
  const st = r.st, c = st.c, D = st.deadT, n = c.N + 2, V = c.V, VO = c.VO, B = c.wb, s = c.ws; if (D > 4.2 || !V || !B) return;
  for (let i = 0; i < n; i++) { const t = D - (0.12 + Math.max(0, i - 1) * CTL.P.limp); if (t < 0) continue; const q = i * 3, k = (1 - Math.exp(-dt * 3.4)) * smooth(0, 0.35, t) * (1 - smooth(2.2, 3.2, t)), a = B.a[i] + 0.55 * Math.exp(-t * 1.1) * sin(t * 7.5 - i * 0.9) * s, tx = B.x[i] + B.nx[i] * a, tz = B.z[i] + B.nz[i] * a, dx = (tx - V[q]) * k, dz = (tz - V[q + 2]) * k; V[q] += dx; VO[q] += dx; V[q + 2] += dz; VO[q + 2] += dz; if (i > 2 && t > 0.5 && t < 2.6) { const up = Math.max(0, sin(t * 6.2 - i * 0.55 * s) - 0.86) * 1.1 * Math.exp(-(t - 0.5) * 0.9); if (V[q + 1] - r.gy(V[q], V[q + 2]) < c.VR[i] + 0.25) VO[q + 1] -= up * dt; } }
}
function limpHands(r, X) { // 手往肚子縮起來、抽幾下
  const st = r.st, c = st.c, D = st.deadT, s = r.s, R = r.R; for (const f of r.feet) {
    const w = smooth(0.7, 3.2, D - f.t0 - (f.rp % 1) * 0.7), a = f.a * 3, o = c.ids[f.sg] * 9; f.cu = w; if (w <= 0) continue; const tw = Math.exp(-(D - f.t0) * 0.32) * Math.max(0, sin(D * 9 + f.rp * 5) - 0.72) * 0.9, lx = f.sd * (0.62 + 0.3 * sin(f.rp * 3) + tw), ly = -0.62 + 0.25 * sin(f.rp * 7) + tw * 0.5, lz = 0.35 * sin(f.rp * 5), px = r.p[a], py = r.p[a + 1], pz = r.p[a + 2], e = r.at(f.f, f.tp, HO), ex = e.x, ey = e.y, ez = e.z;
    let tx = lerp(ex, px + (R[o] * lx + R[o + 1] * ly + R[o + 2] * lz) * s, w), ty = lerp(ey, py + (R[o + 3] * lx + R[o + 4] * ly + R[o + 5] * lz) * s, w), tz = lerp(ez, pz + (R[o + 6] * lx + R[o + 7] * ly + R[o + 8] * lz) * s, w); ty = Math.max(ty, r.gy(tx, tz) + 0.14 * s); r.inheritRaw(f.a); const k = f.sd * 0.9, m = R[o + 1] * 0.55, m2 = R[o + 4] * 0.55, m3 = R[o + 7] * 0.55; CTL.ik(r, f, tx, ty, tz, R[o] * k + m, Math.max(0.15, R[o + 3] * k + m2), R[o + 6] * k + m3);
    const q = f.f * 3, tq = r.def.meta.tw[(f.sd > 0 ? 'L' : 'R') + f.k], e2 = r.at(f.a, tq[0], HO), g = r.gy(r.p[q], r.p[q + 2]) + 0.1 * s; if (r.p[q + 1] < g || e2.y < g || py - g < 0.5) CTL.ik(r, f, tx, Math.max(ty, g + 0.12), tz, R[o] * k * 0.35, 1.6, R[o + 6] * k * 0.35);
  }
}
/* 手去抓東西：慢慢伸過去、慢慢放開（不會一瞬間跳到別的地方） */
const ease = (r, X, fn) => (t, px, py, pz) => { const q = fn(t, px, py, pz), w = q ? q.w : 0, k = X.dt; if (q) { if (!(t.hw > 0.01)) { t.hx = q.x; t.hu = q.y; t.hz = q.z; } else { const m = 1 - Math.exp(-k * 12); t.hx += (q.x - t.hx) * m; t.hu += (q.y - t.hu) * m; t.hz += (q.z - t.hz) * m; } } t.hw = (t.hw || 0) + clamp(w - (t.hw || 0), -k * 3.5, k * 3.5); return t.hw > 0.01 && t.hx !== undefined ? { x: t.hx, y: t.hu, z: t.hz, w: smooth(0, 1, t.hw) } : null; };
const CTL = BM.chain({
  neck: 3.4, wave: [0.72, 7.4, 3.4], rise: [3, 0.1], headLen: 1.25, headLim: [0.8, 0.6], wmax: 0.85, deadH: 0.78, headR: 1.32, limp: 0.15, deadRoll: 0.34, minBend: 0.74, tailLen: 1.4, reactK: 0.8, over: 0.86,
  gait: { f: v => 0.55 + 0.5 * v, duty: 0.6, lift: 0.34, off: 0.115, side: 0.5, far: 1.05, home: [0, 0], settle: 0.35, ankle: 0.12, air: [1.15, -0.3, 0.6], pole: [0.35, 1, 0.05], deadY: 0.12 },
  init(r) { const st = r.st; st.md = 0.12; st.mdV = 0; st.hk = 0; st.emK = 1; },
  act(r, A, X, dt) {
    const u = A.u, st = r.st, s = r.s; X.hump = null;
    if (A.k === 'rear') { // 慢慢立起來 → 停一下、整排手張開 → 頭先掉、身體跟著砸下去 → 彈一下 → 趴著 → 撐起來
      const up = smooth(0.03, 0.34, u), go = DROP(u), w = up * (1 - go), sw = sin(st.t * 1.9) * 0.05 * w, pull = smooth(0.4, 0.49, u) * (1 - go) * 0.18, rb = u > 0.605 && u < 0.74 ? sin(PI * (u - 0.605) / 0.135) : 0, dv = smooth(0.5, 0.545, u) * (1 - smooth(0.565, 0.6, u)); // dv：頭帶頭往下栽、背拱起來；rb：砸到地以後彈一下
      X.D = UP; X.el = (t, m) => { const g = smooth(0.5 + 0.03 * (1 - t), 0.575 + 0.025 * (1 - t), u), q = up * (1 - g); return q * ((1.6 + pull) * smooth(0, 0.2, t) - (1.42 + pull) * smooth(0.6, 1.02, t)) - up * dv * (1.25 * smooth(0.35, 0.95, t) - 0.35 * smooth(0, 0.3, t)) + rb * (0.34 * smooth(0.05, 0.3, t) - 0.62 * smooth(0.5, 0.9, t)) + 0.02; }; X.hd = t => sw * t; const f = u > 0.5 && u < 0.7; X.K = f ? 330 : 36; X.Dm = f ? 27 : 10; X.press = 0.5 * smooth(0.592, 0.612, u) * (1 - smooth(0.63, 0.8, u)); X.spread = w; X.wave = 1 - w; st.mw = Math.max(0.1, 0.95 * w); X.HK = f ? 220 : 60; if (u > 0.5 && u < 0.74) X.headP = [0, 0.55 * dv - 0.28 * go * (1 - smooth(0.6, 0.74, u)), 0.1 * rb, 1];
    } else if (A.k === 'bite') { // 縮頸、張開大顎 → 往前一夾
      const up = smooth(0.03, 0.36, u) * (1 - smooth(0.74, 1, u)), go = smooth(0.47, 0.545, u) * (1 - smooth(0.66, 0.86, u)), f = u > 0.46 && u < 0.7; X.D = 5; X.el = t => up * (1.1 * smooth(0, 0.3, t) - 1.35 * smooth(0.52, 1, t)); X.K = f ? 240 : 60; X.Dm = f ? 24 : 12; st.mw = up * (1 - smooth(0.54, 0.575, u)); st.mk = f ? 900 : 90; X.headP = [0, 0, 0.35 * up * (1 - go) * (A.side || 1), 0.4 * up * (1 - go)]; if (A.aim) { X.headT = { x: A.aim.x, y: A.aim.y + 1, z: A.aim.z }; X.reach = { x: A.aim.x, y: A.aim.y + 0.95 * s, z: A.aim.z, w: go, soft: 0.2 }; }
    } else if (A.k === 'shake') { // 夾著人舉到三公尺多高，左右甩，最後低頭甩出去
      const up = smooth(0, 0.22, u) * (1 - smooth(0.8, 0.98, u)), k = smooth(0.2, 0.3, u) * (1 - smooth(0.74, 0.84, u)), fl = smooth(0.8, 0.86, u) * (1 - smooth(0.9, 1, u)); X.D = 5.4; X.el = t => up * (1.3 * smooth(0, 0.28, t) - 1.25 * smooth(0.55, 1, t)) + fl * 0.3 * t; X.hd = t => (k * 0.62 * sin(A.t * 10.5) * t + fl * 0.8 * (A.side || 1)) * smooth(0, 0.6, t); X.K = 130; X.Dm = 15; st.mw = 0.16 + 0.06 * k * sin(A.t * 21); st.mk = 300; X.spread = 0.6 * up; X.headP = [k * 0.5 * sin(A.t * 10.5 + 0.8), 0.15 * up, k * 0.4 * sin(A.t * 10.5), 1]; X.HK = 260;
    } else if (A.k === 'coil') { // 圍住 → 收緊（疊起來的那一段抬高、壓在下面那一圈上）→ 一下一下擠、裡面那排手往中間抓 → 鬆開
      const q = smooth(CO.t1 + 0.06, CO.t2, u) * (1 - smooth(CO.t3, CO.t3 + 0.07, u)), c = A.c || (r.act.c), pu = u > CO.t2 && u < CO.t3 ? Math.pow(sin(PI * 3 * (u - CO.t2) / (CO.t3 - CO.t2)), 2) : 0; X.wave = 0; st.fk = 1.15; X.D = 2.6 + 1.6 * q; X.el = t => 0.12 * sin(PI * t) * (1 - q) + q * (0.42 * smooth(0, 0.4, t) - 0.62 * smooth(0.5, 1, t) - 0.1 * pu * t); st.mw = 0.3 + 0.55 * q - 0.35 * pu; st.pu = pu; X.K = 60; X.Dm = 13;
      if (c) { const dir = r.act.dir || 1; X.roll = j => dir * (0.12 * q + 0.2 * pu) * (j > 1 ? 1 : 0.4); X.headT = { x: c.x, y: r.y + 1.2, z: c.z }; } // 肚子往裡面壓
      X.hand = ease(r, X, (t, px, py, pz) => { const lf = st.c.lf[t.sg], H = st.c.h[t.sg], cH = cos(H), sH = sin(H); if (c && q > 0) { const dx = c.x - px, dz = c.z - pz, l = hyp(dx, dz) || 1; if ((dx * cH - dz * sH) * t.sd > 0 && l < 4.6) { const b = 0.5 + 0.5 * sin(st.t * 5 + t.rp * 5), k = Math.min(l - 0.32, 1.45 + 0.3 * b + 0.25 * pu); return { x: px + dx / l * k, y: r.y + 0.5 + 0.75 * b * (1 - 0.4 * pu) + 0.25 * (t.k % 3), z: pz + dz / l * k, w: q }; } } const w = smooth(0.35, 0.8, lf); if (w > 0) { return { x: px + cH * t.sd * 0.75, y: py - 0.75, z: pz - sH * t.sd * 0.75, w }; } return null; }); // 疊在上面的那幾節：手抓著下面那一圈
    } else if (A.k === 'sting') { // 尾巴往旁邊彎過去、舉高、鉤子朝下對準 → 停 → 往下刺 → 拔出來
      const up = smooth(0.03, 0.36, u) * (1 - smooth(0.76, 0.98, u)), go = smooth(0.5, 0.57, u) * (1 - smooth(0.66, 0.8, u)), a = A.aim, f = u > 0.49 && u < 0.66, T = a ? tailTo(r, a.x, a.z) : { a: 0 }, yw = clamp(T.a, -1.8, 1.8); if (st.yw === undefined || u < 0.05) st.yw = yw; st.yw += clamp(yw - st.yw, -3 * dt, 3 * dt);
      X.TD = TD; X.tel = t => up * (1.12 * smooth(0, 0.3, t) - 0.9 * smooth(0.42, 0.75, t) - 0.75 * smooth(0.72, 1, t) + 0.12 * smooth(0.38, 0.49, u) * (1 - go) * t); X.thd = t => up * st.yw * smooth(-0.05, 0.62, t); X.TK = f ? 220 : 34; X.TDm = f ? 22 : 9; st.hw = up * (1 - go) * -0.5 - 0.2 * go; if (a) X.treach = { x: a.x, y: a.y + 0.45, z: a.z, w: go, soft: 0.25 }; st.mw = 0.5 * up; if (a) X.headT = { x: a.x, y: a.y + 1.2, z: a.z };
    }
  },
  idle(r, X) { // 走路：身體左右擺、一節一節上下起伏，頭低著左右找
    const st = r.st, a = st.t * 0.9, wk = X.wk; st.mw = 0.12 + 0.1 * smooth(0.6, 1, sin(a)) + (r.alert ? 0.12 + 0.14 * smooth(0.5, 1, sin(st.t * 2.3)) : 0); st.mk = 90; st.hw = 0.12 * sin(st.t * 0.8); st.pu = 0; st.fk = 1; if (!r.act || r.act.k !== 'coil') { let any = false; for (const f of r.feet) if (f.hw > 0.01) any = true; if (any) X.hand = ease(r, X, () => null); }
    st.hp2 = (st.hp2 || 0) + X.dt * (1.1 + 1.5 * X.v); const p = st.hp2; X.hump = d => (0.03 + 0.12 * wk) * (1 + sin(p - d * 0.95)) * smooth(0.5, 3, d); X.roll = j => 0.075 * wk * sin(p * 0.5 - j * 0.9); if (!r.act) X.headP = [0.5 * sin(st.t * 1.25) + 0.12 * sin(st.t * 3.1), 0.14 + 0.16 * sin(st.t * 1.9), 0.24 * sin(st.t * 0.9 + 1), r.look ? 0.35 : 0.8];
  },
  die(r) { // 頭先往上一甩再砸下來；中間有一段翻過去
    const st = r.st, c = st.c, N = c.N, sd = c.ws = Math.random() < 0.5 ? -1 : 1, m = 5 + Math.random() * 2; for (let j = 0; j < N; j++) { const a = smooth(m - 2.4, m - 0.2, j) * (1 - smooth(m + 1.6, m + 4, j)); c.rt[j] = sd * (2.35 * a + (0.28 + 0.3 * sin(j * 0.9)) * (1 - a)); if (j >= 1 && j <= 4) c.VR[j + 1] = Math.max(c.VR[j + 1], c.w[j] * 1.02); } { const V = c.V, n = N + 2, F = () => new Float64Array(n), B = c.wb = { x: F(), z: F(), nx: F(), nz: F(), a: F() }, mid = 6, ph = Math.random() * 0.8; for (let i = 0; i < n; i++) { const j = clamp(i - 1, 0, N - 1), l = hyp(c.f[j * 3], c.f[j * 3 + 2]) || 1, e = Math.min(1, i / 3), q = i * 3; B.x[i] = V[q] + (V[mid * 3] - V[q]) * 0.13; B.z[i] = V[q + 2] + (V[mid * 3 + 2] - V[q + 2]) * 0.13; B.nx[i] = c.f[j * 3 + 2] / l; B.nz[i] = -c.f[j * 3] / l; B.a[i] = sd * (0.5 + 1.15 * e) * sin(i * 0.8 + ph); } }
    for (let j = 0; j <= N; j++) for (const m of [j - 1, j]) if (m >= 0 && m < N) { const a = c.rt[m]; c.VR[j + 1] = Math.max(c.VR[j + 1], c.w[j] * (0.8 + 0.52 * Math.abs(sin(a)) + 0.25 * Math.max(0, -cos(a)))); } // 側躺、翻過來的那幾節，殼比較寬，要墊高一點
    c.VR[1] = Math.max(c.VR[1], 0.5 * r.s); for (const T of st.ropes) { T.g = 0.9; } for (const f of r.feet) { f.cu = 0; f.hw = 0; }
  },
  bones(r, X, dt, b) { // 大顎左右開合、尾鉤上下、手掌
    const st = r.st, n = Math.ceil(dt / 0.013) || 1, w = X.dead ? 0.5 * X.dead + 0.35 * Math.exp(-st.deadT * 1.4) * sin(st.deadT * 11) : st.mw; for (let i = 0; i < n; i++) { BM.spr(st, 'md', w, st.mk || 90, Math.sqrt(st.mk || 90) * 1.3, dt / n); BM.spr(st, 'hk', X.dead ? -0.12 * X.dead : st.hw || 0, 70, 11, dt / n); }
    if (X.dead) { writhe(r, dt); for (const T of st.ropes) T.stiff = 0.5 * (1 - smooth(0, 1.1, st.deadT)); limpHands(r, X); const D = st.deadT; st.emK = 0.12 + 0.88 * (1 - smooth(0.6, 5, D)) * (1 + 0.25 * sin(D * 5) * (1 - smooth(1, 3, D))); } else { const k = 0.5 + 0.5 * sin(st.t * 2.1), A = r.act, hot = A && A.k === 'rear' ? smooth(0.1, 0.34, A.u) * (1 - smooth(0.58, 0.72, A.u)) : 0; st.emK = 0.72 + 0.36 * k * k + 0.5 * hot; }
    if (r.emU) r.emU.value = st.emK; for (let i = 1; i <= 4; i++) r.sc[b['s' + i]] = 1;
    for (const [k, sd] of [['mandL', 1], ['mandR', -1]]) { const i = b[k]; let p = 0.1 * st.md; r.rot(i, sd * st.md * 0.62, p, 0); r.fk(i); if (X.dead || r.p[i * 3 + 1] < r.y + 1.1) for (let q = 0; q < 3; q++) { const t = r.at(i, r.def.meta.tip[k], HO), g = r.gy(t.x, t.z) + 0.1 * r.s - t.y; if (g <= 0) break; p -= Math.min(0.5, g / (1.05 * r.s) + 0.02); r.rot(i, sd * st.md * 0.62, p, 0); } r.done[i] = 1; }
    r.rot(b.hook, 0, st.hk * 0.7, 0); r.fk(b.hook); { let p = st.hk * 0.7; for (let q = 0; q < 3; q++) { const t = r.at(b.hook, r.def.meta.tip.hook, HO), g = r.gy(t.x, t.z) + 0.06 - t.y; if (g <= 0) break; p += Math.min(0.4, g / 1.5 + 0.01); r.rot(b.hook, 0, p, 0); } } r.done[b.hook] = 1; hands(r, X, b); grabbers(r, X, b); if (X.dead) onGround(r, b);
  }
});

BM.reg('centi', {
  ctl: CTL,
  light: [['head', 0xffd27a, 2.2, 0.16], ['s1', 0xff3a1c, 2.1, 0.34, [0, 0.8, -2.1]], ['s2', 0xff3a1c, 2.1, 0.34, [0, 0.8, -3.5]], ['s3', 0xff3a1c, 2.1, 0.34, [0, 0.8, -4.95]], ['s4', 0xff3a1c, 2.1, 0.34, [0, 0.8, -6.4]]],
  demo: {
    rear: { dur: 3.4, v: 0, step(r, S, dt) { S.v = MOVE.rear(r, S, S.u, dt, S.tgt); const p = S.person; if (p && S.u > 0.6) { if (!S.kn) S.kn = { x: sin(S.yaw + 0.8) * 8.5, z: cos(S.yaw + 0.8) * 8.5, y: 4.2 }; const k = S.kn; p.x += k.x * dt; p.z += k.z * dt; p.y = Math.max(0, p.y + k.y * dt); k.y -= 9.8 * dt; if (p.y <= 0) { k.x *= 0.85; k.z *= 0.85; } } } },
    bite: { dur: 1.7, v: 0, step(r, S, dt) { S.v = MOVE.bite(S, S.u, 1.7, dt, S.tgt); } },
    shake: { dur: 2.6, v: 0, step(r, S, dt) { const p = S.person, m = r.mouth ? r.mouth('head', {}) : null; if (!p || !m) return; if (S.u < 0.83) { p.x = m.x + sin(r.yaw) * 0.3; p.z = m.z + cos(r.yaw) * 0.3; p.y = Math.max(0, m.y - 1); S.kn = null; } else { const k = S.kn || (S.kn = { x: sin(r.yaw + 0.7) * 9, z: cos(r.yaw + 0.7) * 9, y: 3 }); p.x += k.x * dt; p.z += k.z * dt; k.y -= 9.8 * dt; p.y = Math.max(0, p.y + k.y * dt); if (p.y <= 0) { k.x *= 0.85; k.z *= 0.85; } } } },
    coil: { dur: 7, v: 0, setup(r, S) { S.co = { c: { x: S.tgt ? S.tgt.x : S.x, z: S.tgt ? S.tgt.z : S.z + 4 }, dir: 1 }; }, step(r, S, dt) { if (r.act) { r.act.c = S.co.c; r.act.dir = S.co.dir; } S.v = MOVE.coil(r, S, S.u, dt, S.co); } },
    sting: { dur: 2.4, v: 0, setup(r, S) { const q = BM.chainAt(r, LEN - TD, {}), h = r.yaw + PI - 1.35, x = q.x + sin(h) * 4.9, z = q.z + cos(h) * 4.9; Object.assign(S.tgt, { x, z }); if (r.aimT) Object.assign(r.aimT, { x, z }); if (r.act && r.act.aim) Object.assign(r.act.aim, { x, z }); if (S.person) Object.assign(S.person, { x, z, yaw: h + PI }); } }
  }
});

/* ================= 行為 ================= */
const BS = G.beasts, W = G.world, E = G.ent, FX = G.fx; if (!BS || !BS.add || !BS.api) return;
const { X, P, R, VF, low, walk, near, target, face, fwd, hitPlayer, area, hurtNpc, dust, say, snd } = BS.api, UD = G.undead, US = G.undeadSnd, V3 = {}, Q1 = {}, Q2 = {};
const mouth = (r, o) => r.mouth('head', o || {});
/* 整段身體砸下來：從頭到根部一整條，每個人、每台車只算一次 */
function slam(n, u) {
  const r = u.rig, seen = new Set(), V = VF(); let ph = false; Sfx.boom(Sfx.vol(n.x, n.z)); G.shake = Math.max(G.shake, 1.1 * sat(1 - u.dP / 40)); X.NOI(n.x, n.z, 45);
  for (const d of [-0.9, 1.1, 3.1, 5.1]) {
    const q = BM.chainAt(r, Math.max(0, d), V3), F = fwd(n), x = q.x + (d < 0 ? F.x * 1 : 0), z = q.z + (d < 0 ? F.z * 1 : 0); dust(x, z, 12, 5); if (V && V.decal && d !== 3.1) V.decal('scorch', x, 0, z, { size: 1.5, life: 40, alpha: 0.4 }); if (V && V.decal && d === 1.1) V.decal('ring', x, 0, z, { size: 0.6, grow: 5.5, ringT: 0.5, alpha: 0.45 });
    if (V && V.puff) for (let i = 0; i < (low() ? 3 : 7); i++) { const a = R(0, 6.28), v = R(2, 6); V.puff('dust', { x: x + cos(a), y: X.surf(x, z) + 0.15, z: z + sin(a), vx: cos(a) * v, vy: R(2, 7), vz: sin(a) * v, life: R(0.7, 1.3), s0: R(0.05, 0.13), s1: R(0.05, 0.13), a0: 1, a1: 0.9, c0: 0x4a4642, c1: 0x36322e, grav: 14, drag: 0.3, ground: true }); }
    area(n, x, z, 2.05, (o, e) => { if (seen.has(o)) return; seen.add(o); const l = hyp(o.x - x, o.z - z) || 1; X.fling(o, (o.x - x) / l, (o.z - z) / l, 4, 4.5, 90 - 25 * e, n); if (o.hp <= 0) BS.stats.kills++; }, e => { if (ph) return; ph = true; const p = P(), l = hyp(p.x - x, p.z - z) || 1; hitPlayer(n, 40 - 7 * e, (p.x - x) / l, (p.z - z) / l, 6, '被整段身體砸到了！'); }, (v, e) => { if (seen.has(v)) return; seen.add(v); const l = hyp(v.x - x, v.z - z) || 1; X.shoveCar(v, (v.x - x) / l, (v.z - z) / l, 5, 190 - 50 * e); Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 1, v.z, 'spark', 12, 6); });
  }
}
const SHAKE = { k: 'shake', dur: 2.6, cd: [1.8, 3], turn: [0, 0], lock: 0, end(n, u) { const g = BS.holding(n); if (g) BS.letGo(g, 5, sin(n.yaw), cos(n.yaw)); } }; // 夾住以後接著甩（不會單獨出）
/* 大顎夾到誰：玩家先，再來是路人，再來是車子 */
function nip(n, u, a) {
  const r = u.rig, m = mouth(r, V3), F = fwd(n), hx = m.x + F.x * 0.35, hz = m.z + F.z * 0.35, p = P(); snd('centi_clack', n, { v: 1, must: true, far: 50 }); let who = null, bd = 1.75;
  if (X.canHurt('player') && !p.veh && !p.room && p.y < m.y + 1 && hyp(p.x - hx, p.z - hz) < 1.4) who = 'player'; if (!who) X.near(hx, hz, 1.9, (o, d) => { if (!o.und && BS.canGrab(n, o) && d < bd) { bd = d; who = o; } });
  if (who && BS.canGrab(n, who)) { const h = who === 'player' ? 1.05 : 1; const g = BS.grab(n, who, { dur: 2.6 * 0.83, sq: 9, at: () => { const q = mouth(r, Q1); return { x: q.x + sin(n.yaw) * 0.3, y: q.y - h, z: q.z + cos(n.yaw) * 0.3 }; }, done: g => { if (g.isP) BS.eat(g, () => mouth(r, Q2), 14, '被大顎甩了出去！'); else { E.hurtNPC(g.who, 60, n, 'melee', F.x, F.z); BS.letGo(g, 11, F.x + R(-0.7, 0.7), F.z + R(-0.7, 0.7)); if (g.who.hp <= 0) BS.stats.kills++; } }, escape: () => { u.stunT = 1.1; } }); if (g) { BS.use(n, u, SHAKE); return; } }
  BS.poke(n, hx, hz, 1.4, 22, '被大顎夾到了！', { v: 3, h: 2.6 });
}
const canSting = (n, u, o) => { const T = tailTo(u.rig, o.x, o.z); return T.d > 2.4 && T.d < 6.6 && Math.abs(T.a) < 1.7 && !W.segHit(T.q.x, T.q.z, o.x, o.z); };
const S = BS.add({
  id: 'centi', name: '千手蜈蚣', cls: 'giant', hp: 6800, rad: 0.85, run: 4.3, walk: 1.7, turn: 1.15, scare: 60, drop: [2600, 5200], hold: 3.4, fall: [6, 1.4], stag: 460, rd: 110, dropR: 2.6, poolT: 1.6,
  warn: ['地上的路面動起來了', '千手蜈蚣：背上的鐵蓋打不穿，肚子裂開發紅光的地方才是弱點，牠立起來就會露出來'],
  s: { hurt: ['centi_hurt', 1, 0.8], die: ['centi_die', 1, 1], warn: ['centi_roar', 1, 0.8], groan: [['centi_moan', 1, 0.5], ['centi_clack', 0.9, 0.5]] },
  snd: {
    moan: () => { const g = US.gen; return g.mix([g.vox(2.6, { f: [[0, 96], [0.4, 130], [1, 88]], F: [[430, 90, 1], [900, 140, 0.6], [2300, 300, 0.2]], n: 0.8, r: 0.5, rf: 19, j: 0.05, e: [[0, 0], [0.25, 0.8], [0.7, 0.6], [1, 0]], d: 2, low: 0.6 }), 0.8], [g.vox(2.4, { f: [[0, 190], [0.5, 168], [1, 205]], F: [[520, 100, 1], [1150, 160, 0.6]], n: 0.9, r: 0.4, rf: 27, j: 0.08, e: [[0, 0], [0.4, 0.7], [1, 0]], d: 1.5 }), 0.45, 0.2], [g.vox(2.2, { f: [[0, 250], [0.3, 300], [1, 230]], F: [[640, 120, 1], [1500, 200, 0.5]], n: 1.1, r: 0.6, rf: 33, j: 0.1, e: [[0, 0], [0.5, 0.6], [1, 0]], d: 1.5 }), 0.3, 0.35]); }, // 好幾個人一起低聲呻吟
    hurt: () => { const g = US.gen; return g.mix([g.vox(1.1, { f: [[0, 300], [0.15, 520], [1, 210]], F: [[[[0, 800], [0.3, 1300], [1, 700]], 170, 1], [2500, 320, 0.6]], n: 1, r: 0.85, rf: 41, j: 0.12, e: [[0, 0], [0.06, 1], [0.6, 0.6], [1, 0]], d: 2.6, low: 0.6 }), 1], [g.vox(1, { f: [[0, 120], [0.2, 190], [1, 90]], F: [[480, 100, 1], [1000, 150, 0.6]], n: 1, r: 0.8, rf: 23, e: [[0, 0], [0.1, 1], [1, 0]], d: 2, low: 0.8 }), 0.6, 0.05], [g.clicks(0.9, 16, { lo: 700, hi: 2600, len: 0.006 }), 0.5]); },
    roar: () => { const g = US.gen; return g.mix([g.vox(2.4, { f: [[0, 150], [0.25, 420], [0.7, 560], [1, 180]], F: [[[[0, 500], [0.35, 1150], [1, 600]], 150, 1], [[[0, 1500], [0.4, 2300], [1, 1400]], 230, 0.8], [3400, 400, 0.4]], n: 1, r: 0.85, rf: 37, j: 0.1, e: [[0, 0], [0.2, 0.8], [0.6, 1], [1, 0]], d: 3, low: 0.8 }), 0.9], [g.vox(2.4, { f: [[0, 62], [0.4, 104], [1, 50]], F: [[260, 90, 1], [620, 130, 0.7]], n: 1.2, r: 0.95, rf: 21, e: [[0, 0], [0.25, 1], [1, 0]], d: 3, low: 1 }), 0.7], [g.clicks(2.2, 60, { lo: 400, hi: 1800, len: 0.006, at: t => t }), 0.45]); },
    clack: () => { const g = US.gen; return g.mix([g.clicks(0.34, 5, { lo: 900, hi: 2100, len: 0.006, at: t => t * t }), 1], [g.clicks(0.3, 3, { lo: 220, hi: 420, len: 0.02, at: t => t }), 0.8]); }, // 大顎合起來
    die: () => { const g = US.gen; return g.mix([g.vox(4, { f: [[0, 330], [0.2, 460], [0.6, 240], [1, 90]], F: [[[[0, 900], [0.3, 1200], [1, 480]], 170, 1], [2300, 300, 0.5]], n: 1, r: 0.9, rf: 29, j: 0.12, e: [[0, 0], [0.06, 1], [0.5, 0.7], [1, 0]], d: 3, low: 0.7 }), 0.9], [g.vox(3.8, { f: [[0, 90], [0.3, 120], [1, 38]], F: [[320, 100, 1], [760, 140, 0.6]], n: 1.2, r: 0.95, rf: 17, e: [[0, 0], [0.2, 1], [1, 0]], d: 3.5, low: 1 }), 0.8, 0.1], [g.clicks(3.4, 70, { lo: 300, hi: 1500, len: 0.008, at: t => t }), 0.5, 0.4]); }
  },
  pm: { head: 1.5, torso: 0.55, weak: 2.3, legL: 0.5, legR: 0.5 },
  onHit(n, u, part) { u.shell = false; if (part === 'weak' && !(u.rig.st.c.P[4] - u.rig.y > 2.1)) return 0.62; }, // 肚子朝下的時候不好打，立起來才是全傷
  hitFx(n, u, part, x, y, z, dx, dz, dmg, kind) { const c = u.rig.st.c, i = clamp(u.rig.hitI || 0, 0, c.N - 1), top = part === 'torso' && y > c.P[i * 3 + 1] + 0.12 * c.w[i]; if (top) { if (i % 3 === 0 || i % 3 === 2) BS.hitStone(n, x, y, z, dx, dz, 0x8d8a84, 0x55524e); else BS.hitMetal(n, x, y, z, dx, dz); BS.gush(n, x, y, z, dx, dz, Math.min(25, dmg * 0.3)); } else BS.gush(n, x, y, z, dx, dz, Math.min(part === 'weak' ? 90 : 60, dmg)); },
  noHole: part => part === 'torso', emit: [1.9, 0.62, 0.34],
  onMake(n, u) { u.rig.emU = u.inst.mat.userData.u.uEmK; }, // 肚子裡的光一縮一脹、死掉慢慢熄掉（動作那邊每一格寫）
  step(n, u, s, d, q) { // 很多隻手掌輪流拍在地上
    const V = VF(); if (d < 30 && V && V.puff && u.see && !low()) for (const f of u.rig.landed) V.puff('dust', { x: f.x, y: (f.y || 0) + 0.08, z: f.z, vx: R(-0.5, 0.5), vy: R(0.1, 0.35), vz: R(-0.5, 0.5), life: R(0.4, 0.7), s0: 0.1, s1: 0.4, a0: 0.22, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 1.5 });
    if ((u.stT || 0) > G.t || q < 0.02) return; u.stT = G.t + R(0.045, 0.085); Sfx.noise(0.03, 0.17 * q, R(420, 900)); Sfx.tone(R(84, 120), 0.05, 0.14 * q, 'sine', 55); if (d < 16) G.shake = Math.max(G.shake, 0.05);
  },
  attacks: [
    { k: 'rear', dur: 3.4, min: 2.5, max: 8, face: 0.8, w: 1.4, cd: [1.4, 2.6], own: [5, 9], first: [0.5, 2], los: true, turn: [0, 0], lock: 0.47, snd: ['centi_roar', 1, 0.9], tip: '牠立起來了！往旁邊跑，順便打牠肚子上發紅光的地方', start(n, u) { u.free = 1; }, tick: (n, u, a, A, dt) => { const v = MOVE.rear(u.rig, n, A.u, dt, a.aim); W.collide(n, 0.6); return v; }, hits: [[0.612, slam]], end(n, u) { u.free = 0; BM.chainPin(u.rig, 0); } },
    { k: 'bite', dur: 1.7, min: 0, max: 4.6, face: 0.9, w: 1.3, cd: [1.2, 2.2], own: [2.5, 5], turn: [0.34, 1.9], lock: 0.35, tip: '牠張開大顎要夾人，往旁邊閃', tick: (n, u, a, A, dt) => { const v = MOVE.bite(n, A.u, A.dur, dt, a.aim); if (v) W.collide(n, 0.7); return v; }, start(n, u) { snd('centi_moan', n, { v: 0.6, r: 1.4, far: 40 }); }, hits: [[0.555, nip]] },
    { k: 'coil', dur: 7, min: 2.5, max: 8, face: 2.6, w: 1, cd: [1.6, 3], own: [11, 17], first: [5, 9], los: true, veh: false, turn: [0, 0], lock: 0.1, tip: '牠在繞圈，圈子合起來之前快從缺口跑出去', snd: ['centi_moan', 0.8, 0.8],
      when(n, u, o) { let bad = 0; for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI; if (W.hitsSolid(o.x + sin(a) * 4.2, o.z + cos(a) * 4.2, 0.8)) bad++; } return bad < 2; },
      start(n, u, a, A) { u.free = 1; const o = a.aim || { x: n.x + sin(n.yaw) * 5, z: n.z + cos(n.yaw) * 5 }; a.c = A.c = { x: o.x, z: o.z }; const s = U.angDiff(n.yaw, atan2(o.x - n.x, o.z - n.z)); a.dir = A.dir = s > 0 ? 1 : -1; a.sq = 0; },
      tick(n, u, a, A, dt) { const t = a.t0, o = t && X.canHurt(t) ? X.tpos(t) : null; if (o && A.u < 0.1) { const k = Math.min(1, dt * 0.9); a.c.x += (o.x - a.c.x) * k; a.c.z += (o.z - a.c.z) * k; } const v = MOVE.coil(u.rig, n, A.u, dt, a); W.collide(n, 0.8); const pk = (A.u - CO.t2) / (CO.t3 - CO.t2) * 3; if (pk > a.sq + 0.45 && a.sq < 3) { a.sq++; /* 每擠一下扣一次 */ const p = P(); if (X.canHurt('player') && !p.veh && !p.room && hyp(p.x - a.c.x, p.z - a.c.z) < 1.75 && p.y - X.surf(p.x, p.z) < 1.4) hitPlayer(n, 9, 0, 0, 0, '被牠整圈纏住擠壓！'); X.near(a.c.x, a.c.z, 1.9, m => { if (!m.und && X.canHurt(m)) hurtNpc(n, m, 45, R(-1, 1), R(-1, 1)); }); Sfx.noise(0.18, 0.4 * Sfx.vol(n.x, n.z), 260); snd('centi_clack', n, { v: 0.5, r: 0.7, far: 40 }); G.shake = Math.max(G.shake, 0.3 * sat(1 - u.dP / 14)); } return v; },
      end(n, u) { u.free = 0; } },
    { k: 'sting', dur: 2.4, min: 0, max: 30, face: 9, w: 1.6, cd: [1, 2], own: [4, 7], first: [2, 5], turn: [0, 0], lock: 0.46, snd: ['centi_clack', 0.6, 0.9], tip: '尾巴的鉤子舉起來了，離開牠指著的地方', when: canSting,
      hits: [[0.565, (n, u, a) => { const o = a.aim; if (!o) return; const h0 = u.free; u.free = 1; const T = tailTo(u.rig, o.x, o.z), dx = (o.x - T.q.x) / (T.d || 1), dz = (o.z - T.q.z) / (T.d || 1); u.free = h0; Sfx.swing(); snd('spit', n, { v: 0.5, r: 0.5, far: 40 }); dust(o.x, o.z, 8, 3); const V = VF(); if (V && V.decal) V.decal('scorch', o.x, 0, o.z, { size: 0.7, life: 30, alpha: 0.4 }); G.shake = Math.max(G.shake, 0.4 * sat(1 - hyp(P().x - o.x, P().z - o.z) / 18)); area(n, o.x, o.z, 1.35, m => { X.fling(m, dx, dz, 3, 3, 95, n); if (m.hp <= 0) BS.stats.kills++; }, () => hitPlayer(n, 28, dx, dz, 4, '被尾巴的鉤子刺中！'), v => { E.damageVeh(v, 110, false); X.shoveCar(v, dx, dz, 3, 40); Sfx.crash(Sfx.vol(v.x, v.z) * 0.8); FX.part(v.x, 1, v.z, 'spark', 10, 5); }); }]] }
  ],
  /* 冷卻的時候不會呆站著：繞著目標爬，身體慢慢把路圍起來 */
  tick(n, u, dt) {
    if (u.stunT > 0 || u.atk || u.leave || (u.cd < 0.2 && u.only !== 'sting')) return; const t = target(n, u, dt); if (!t || t !== u.tgt) return; const o = X.tpos(t), d = hyp(o.x - n.x, o.z - n.z); if (d > 9 || (t === 'player' && P().veh) || (u.cd < 0.2 && canSting(n, u, o))) return;
    if (!u.cir) u.cir = Math.random() < 0.5 ? 1 : -1; if (u.bar > G.t || u.stuck > 0.35) { u.cir = -u.cir; u.stuck = 0; u.bar = 0; } const a = atan2(n.x - o.x, n.z - o.z) + u.cir * 0.75, R0 = 5.6; u.rig.alert = 1; u.rig.look = { x: o.x, y: o.y + 1.2, z: o.z }; return walk(n, u, o.x + sin(a) * R0, o.z + cos(a) * R0, 2.9, dt, 1.5);
  },
  fx(n, u, dt, q, V) { // 嘴角滴下來的口水；立起來的時候，背上掉下碎石和灰
    if ((u.drT = (u.drT || 0) - dt) <= 0) { u.drT = R(0.25, 0.7) / (q || 0.5); const m = mouth(u.rig, V3); V.puff('dust', { x: m.x + R(-0.25, 0.25), y: m.y - 0.25, z: m.z + R(-0.25, 0.25), vx: 0, vy: -0.4, vz: 0, life: 0.9, s0: 0.035, s1: 0.05, a0: 0.8, a1: 0.5, c0: 0x6a5a3a, c1: 0x5a4a2e, grav: 7 }); }
    const c = u.rig.st.c; if (u.atk && u.atk.k === 'rear' && c.ib > 1 && (u.duT = (u.duT || 0) - dt) <= 0) { u.duT = 0.045 / (q || 0.5); const i = (Math.random() * c.ib) | 0, a = i * 3; V.puff('dust', { x: c.P[a] + R(-0.7, 0.7), y: c.P[a + 1], z: c.P[a + 2] + R(-0.7, 0.7), vx: R(-0.3, 0.3), vy: -0.5, vz: R(-0.3, 0.3), life: R(0.6, 1.1), s0: 0.06, s1: 0.22, a0: 0.6, a1: 0, c0: 0x77716a, c1: 0x59544d, grav: 5 }); }
  }
}); if (BS.chain) BS.chain(S, { piv: 3.2, trample: 8, msg: '被牠的手踩過去了！' });
})();
