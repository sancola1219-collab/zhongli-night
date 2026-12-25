'use strict';
/* 飛屍（flyer）：人的大小、一群 3～6 隻的飛行屍體。骨架動作用 js/giants/wings.js、飛行用 js/giants/sky.js。
   三種樣子（同一個模型，把不要的零件收起來）：0 上班族（領帶）、1 工地（安全帽、反光背心）、2 長頭髮。
   招式：swoop 俯衝用腳爪抓一下就飛走、latch 撲到人身上咬（掙脫、打牠就飛開）、shriek 停在空中尖叫（叫附近的殭屍過來，對準的那一塊地會被震到）。
   一群裡同時最多兩隻在出招（sky.js 的 mates）。弱點：胸口那顆發紅的心臟、頭。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.wings) return; const { smooth, lerp, sat } = BM.u, sin = Math.sin, cos = Math.cos, PI = Math.PI, max = Math.max, min = Math.min;
const hump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
const LOOKS = [['hat', 'vest', 'wig', 'hair_0', 'hair_1'], ['tie_0', 'tie_1', 'wig', 'hair_0', 'hair_1'], ['hat', 'vest', 'tie_0', 'tie_1']]; // 每一種樣子要收起來的零件
const FR = {}; for (const c of 'ABC') for (const e of 'LR') { FR['fing' + c + e + '0'] = 0.05; FR['fing' + c + e + '1'] = 0.08; FR['fing' + c + e + '2'] = 0.16; } // 躺在地上時指骨離地多高
/* 咬一口的節奏：慢慢往後仰、快速咬下去 */
const chomp = t => { const q = (t / 0.55) % 1; return q < 0.55 ? smooth(0, 0.55, q) : 1 - smooth(0.55, 0.72, q); };
const act = (r, A, X) => {
  const u = A.u, a = A.aim, s = r.s, yc = cos(r.yaw), ys = sin(r.yaw);
  const claws = (w, y, side, back, up) => { if (a) for (const [k, K] of [['legL', 1], ['legR', -1]]) X[k] = { x: a.x + yc * side * K * s, y: (a.y || r.gy(a.x, a.z)) + y, z: a.z - ys * side * K * s, w, back, up }; };
  if (A.k === 'swoop' || A.k === 'latch') { // 往上一挺 → 收翅膀衝下來 → 快到的時候身體立起來、兩隻腳往前伸、爪子張開 → 碰到時爪子合起來頓一下 → 翅膀往下一拍，拉高
    const L = A.k === 'latch', up = hump(0.02, 0.13, 0.18, 0.3, u), open = smooth(0.2, 0.38, u), grip = smooth(0.592, 0.618, u), out = smooth(0.74, 0.9, u), rear = hump(0.44, 0.555, L ? 0.62 : 0.665, L ? 0.72 : 0.82, u), hold = hump(0.5, 0.57, L ? 0.6 : 0.665, L ? 0.68 : 0.76, u);
    X.pit -= 0.3 * up + (L ? 0.62 : 0.92) * rear; X.up += 0.3 * up + (L ? 0.45 : 0.6) * hump(0.46, 0.56, 0.62, 0.68, u) - 0.62 * hump(0.655, 0.72, 0.745, 0.86, u); X.fold += 0.12 * up - 0.04 * rear; X.lift += 0.08 * up + (L ? 0.2 : 0.74) * rear; X.fwd -= (L ? 0.3 : 0.42) * rear; X.jaw = max(X.jaw, 0.8 * hump(0.05, 0.14, 0.26, 0.4, u), (L ? 1 : 0.8) * hump(0.42, 0.54, 0.66, 0.8, u)); X.curl += 0.16 * up + (L ? 0.1 : 0.25) * rear;
    X.legP -= 0.45 * up + 0.75 * rear; X.talon = lerp(lerp(lerp(X.talon, -1, open), 1.1, grip), -0.12, out); X.headP = [0, L ? 0.35 : 0.6, 0.8 * hump(0.45, 0.56, 0.66, 0.8, u)]; X.rol += (A.side || 1) * 0.35 * hump(0.72, 0.8, 0.84, 0.96, u) * (L ? 0 : 1);
    const tr = L ? 0 : smooth(0.62, 0.74, u); claws(hold, (L ? 1.0 : 1.3) + 0.5 * tr, 0.17, 0.2, 0.2); if (hold > 0 && tr > 0) for (const k of ['legL', 'legR']) if (X[k]) { X[k].x += ys * tr * 0.7; X[k].z += yc * tr * 0.7; } r.st.wrap = 0;
  } else if (A.k === 'bite') { // 掛在人身上：頭歪到一邊咬脖子旁邊，兩腳扣住腰，翅膀往前包住人（腳和翅膀的位置在下面的 hug）
    const on = smooth(0, 0.07, u) * (1 - smooth(0.9, 1, u)), c = chomp(A.t), dn = 1 - c, sd = A.side || 1; X.pit += on * (0.3 - 0.2 * c); X.curl += on * (0.4 - 0.3 * c); X.lift -= on * (0.5 - 0.06 * c); X.side += on * sd * 0.14; X.rol -= on * sd * (0.2 + 0.05 * sin(A.t * 4.4)); X.jaw = max(X.jaw, on * (0.12 + 0.88 * c)); X.headP = [sd * (-0.62 + 0.3 * c + 0.1 * dn * sin(A.t * 17)) * on, 0.42 - 0.6 * c, on]; X.fwd -= on * (0.03 + 0.09 * c);
    X.talon = lerp(X.talon, 1, on); X.legP -= 0.75 * on; X.shake += 0.3 * on * dn; r.st.wrap = on; if (a) { const w = r.st.wq || (r.st.wq = {}); w.x = a.x; w.y = a.y === undefined ? r.gy(a.x, a.z) : a.y; w.z = a.z; w.t = A.t; w.sd = sd; }
  } else if (A.k === 'shriek') { // 先用翅膀把自己包起來、縮成一團發抖，再猛然張開、頭往前伸尖叫
    const wrap = smooth(0.02, 0.24, u) * (1 - smooth(0.36, 0.42, u)), out = smooth(0.37, 0.43, u) * (1 - smooth(0.78, 0.96, u)), hit = hump(0.37, 0.42, 0.44, 0.6, u);
    X.strW = max(wrap, out) * 0.9; X.str = lerp(-0.7, 0.55, out); X.up += -0.75 * wrap + 0.22 * out + 0.2 * hit; X.fold += 0.5 * wrap; X.pit += 0.12 * wrap + 0.3 * out - 0.35 * hit; X.curl += 0.7 * wrap - 0.3 * out; X.legP -= 0.9 * wrap - 0.35 * out; X.talon = lerp(X.talon, 0.95, max(wrap, out * 0.4));
    X.headP = [0.12 * sin(A.t * 9) * out, lerp(0.85 * wrap, -0.12, out), max(wrap, out)]; X.jaw = max(X.jaw * (1 - wrap), 1.15 * out); X.shake += 0.7 * wrap * smooth(0.15, 0.34, u) + 0.9 * out; X.lift += -0.12 * wrap + 0.22 * hit; X.fwd += 0.2 * out;
  } else if (A.k === 'peel') { X.pit -= 0.4 * hump(0, 0.15, 0.4, 1, u); X.legP -= 0.5 * (1 - u); X.jaw = max(X.jaw, 0.8 * (1 - u)); X.talon = lerp(X.talon, -0.8, 1 - u); X.up += 0.15 * (1 - u); }
};
/* ---------- 被打死的那一下：全身一抽、頭往後甩、一邊翅膀先軟掉，翻著掉下來 ---------- */
const hitDie = r => { const D = r.st.D, S = D.side; D.rx *= 1.25; D.rz *= 1.25; D.rr = S * 2.9; D.kick = 1; };
function deadKick(r, dt, b) {
  const st = r.st, D = st.D, T = st.dT; if (st.gT >= 0 || T > 1.4) return; const R = r.R, up = [R[1], R[4], R[7]], bk = [-R[2], -R[5], -R[8]], add = (n, x, y, z, k) => { const i = b[n]; if (i === undefined) return; const e = i * 3; D.d[e] += x * k * dt; D.d[e + 1] += y * k * dt; D.d[e + 2] += z * k * dt; }, j = hump(0, 0.05, 0.14, 0.42, T), q = j * (0.7 + 0.3 * sin(T * 46));
  for (const n of ['neck', 'neck1', 'head']) add(n, bk[0] * 1.2 - up[0] * 0.3, bk[1] * 1.2 + 0.2, bk[2] * 1.2 - up[2] * 0.3, 17 * q); add('jaw', -up[0], -up[1], -up[2], 12 * q);
  const lim = D.bad ? 'R' : 'L', ok = D.bad ? 'L' : 'R', sg = D.bad ? -1 : 1, soft = smooth(0.06, 0.3, T) * (1 - smooth(0.9, 1.4, T)); // lim：中彈那一邊的翅膀
  for (const [n, k] of [['arm', 15], ['fore', 17], ['hand', 13], ['fingA', 11], ['fingB', 12], ['fingC', 12]]) for (const m of n.length > 4 ? ['0', '1', '2'] : ['']) add(n + lim + m, -R[0] * sg * 0.25, -1.1, -R[6] * sg * 0.25, k * soft);
  for (const [n, k] of [['arm', 9], ['fore', 10], ['hand', 8]]) add(n + ok, bk[0] * 0.4, 1, bk[2] * 0.4, k * q); for (const e of 'LR') { add('thigh' + e, -bk[0], -bk[1] + 0.3, -bk[2], 11 * q); add('calf' + e, bk[0], 0.3, bk[2], 12 * q); }
}
/* ---------- 抱住人：翅膀從兩邊繞到背後、爪子扣在腰上（bite 的時候用；整條手腳算完以後再慢慢混過去） ---------- */
const HR = new Float64Array(65 * 9), qa = [0, 0, 0, 1], qb = [0, 0, 0, 1];
const toQ = (R, o, q) => { const a = R[o], e = R[o + 4], i = R[o + 8], t = a + e + i; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q[3] = s / 4; q[0] = (R[o + 7] - R[o + 5]) / s; q[1] = (R[o + 2] - R[o + 6]) / s; q[2] = (R[o + 3] - R[o + 1]) / s; } else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q[3] = (R[o + 7] - R[o + 5]) / s; q[0] = s / 4; q[1] = (R[o + 1] + R[o + 3]) / s; q[2] = (R[o + 2] + R[o + 6]) / s; } else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q[3] = (R[o + 2] - R[o + 6]) / s; q[0] = (R[o + 1] + R[o + 3]) / s; q[1] = s / 4; q[2] = (R[o + 5] + R[o + 7]) / s; } else { const s = Math.sqrt(1 + i - a - e) * 2; q[3] = (R[o + 3] - R[o + 1]) / s; q[0] = (R[o + 2] + R[o + 6]) / s; q[1] = (R[o + 5] + R[o + 7]) / s; q[2] = s / 4; } return q; };
const mixR = (R, o, A, oa, w) => { toQ(A, oa, qa); toQ(R, o, qb); const d = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3], s = d < 0 ? -1 : 1; let x = lerp(qa[0], qb[0] * s, w), y = lerp(qa[1], qb[1] * s, w), z = lerp(qa[2], qb[2] * s, w), k = lerp(qa[3], qb[3] * s, w); const l = Math.hypot(x, y, z, k) || 1; x /= l; y /= l; z /= l; k /= l; R[o] = 1 - 2 * (y * y + z * z); R[o + 1] = 2 * (x * y - z * k); R[o + 2] = 2 * (x * z + y * k); R[o + 3] = 2 * (x * y + z * k); R[o + 4] = 1 - 2 * (x * x + z * z); R[o + 5] = 2 * (y * z - x * k); R[o + 6] = 2 * (x * z - y * k); R[o + 7] = 2 * (y * z + x * k); R[o + 8] = 1 - 2 * (x * x + y * y); };
function hug(r, X, dt, b) {
  const st = r.st, on = r.act && r.act.k === 'bite' ? st.wrap || 0 : 0; st.hg = (st.hg || 0) + (on - (st.hg || 0)) * (1 - Math.exp(-dt * (on > (st.hg || 0) ? 11 : 9))); const w = smooth(0, 1, st.hg), Q = st.wq; if (w < 0.004 || !Q) return;
  const R = r.R, s = r.s, c = cos(r.yaw), sn = sin(r.yaw), T = r.alt * 0 + st.t, wx = (l, f) => Q.x + (c * l + sn * f) * s, wz = (l, f) => Q.z + (-sn * l + c * f) * s, wy = y => Q.y + y * s, sq = 0.5 + 0.5 * sin(T * 5.2);
  const run = (ids, f) => { for (const i of ids) for (let q = 0; q < 9; q++) HR[i * 9 + q] = R[i * 9 + q]; f(); for (const i of ids) { mixR(R, i * 9, HR, i * 9, w); r.fk(i); } };
  const dir = (i, l, y, f) => { r.inheritRaw(i); r.aim(i, r.p[i * 3] + c * l + sn * f, r.p[i * 3 + 1] + y, r.p[i * 3 + 2] - sn * l + c * f); };
  for (const [e, k] of [['L', 1], ['R', -1]]) {
    const ar = b['arm' + e], fo = b['fore' + e], ha = b['hand' + e], F = c0 => [0, 1, 2].map(j => b['fing' + c0 + e + j]), A3 = F('A'), B3 = F('B'), C3 = F('C');
    run([ar, fo, ha, ...A3, ...B3, ...C3], () => { r.inheritRaw(ar); r.ik2(ar, fo, ha, wx(k * (0.35 - 0.02 * sq), 0.2), wy(1.5 + 0.03 * sq), wz(k * (0.35 - 0.02 * sq), 0.2), c * k + sn * -0.45, 0.25, -sn * k + c * -0.45); dir(ha, -k * 0.3, -0.75, 0.35);
      const z = 0.05 * sin(T * 3.1 + k); [[A3, [-0.62, -0.62, 0.36], [-0.72, -0.68, -0.02], [-0.45, -0.86, -0.22]], [B3, [-0.2, -0.94, 0.3], [-0.42, -0.9, 0.02], [-0.42, -0.86, -0.2]], [C3, [0.3, -0.94, 0.05], [0.12, -0.98, -0.12], [-0.05, -0.95, -0.25]]].forEach(([I, ...V], h) => I.forEach((i, j) => dir(i, k * (V[j][0] + (h === 2 ? 0 : z)), V[j][1], V[j][2]))); });
    const th = b['thigh' + e], ca = b['calf' + e], ft = b['foot' + e], to = b['toe' + e], tt = b['toet' + e], hl = b['hal' + e];
    run([th, ca, ft, to, tt, hl], () => { r.inheritRaw(th); r.ik2(th, ca, ft, wx(k * 0.3, -0.13), wy(1.0), wz(k * 0.3, -0.13), c * k + sn * 0.1, 0.35, -sn * k + c * 0.1); r.aimAt(ft, to, wx(k * 0.235, 0.0), wy(0.93), wz(k * 0.235, 0.0)); dir(to, -k * 0.25, -0.1, 0.95); dir(tt, -k * 0.95, -0.15, 0.35); dir(hl, -k * 0.75, -0.35, -0.5); });
  }
  const O = {}; for (const m of st.mem) { const o = m.i * 9, q = m.i * 3, J = r.def.J, V = [J[q], J[q + 1], J[q + 2]]; let x = 0, y = 0, z = 0; for (let i = 0; i < 9; i++) R[o + i] = 0; for (const [i, g] of m.src) { r.at(i, V, O); x += O.x * g; y += O.y * g; z += O.z * g; for (let v = 0; v < 9; v++) R[o + v] += R[i * 9 + v] * g; } /* 翼膜繃在人的外面，不可以陷進人裡 */ let lx = x - Q.x, lz = z - Q.z; const h = Math.hypot(lx, lz) || 1, mn = 0.36 * s; if (h < mn && w > 0) { const g = lerp(1, mn / h, w); lx *= g; lz *= g; } r.p[q] = Q.x + lx; r.p[q + 1] = y; r.p[q + 2] = Q.z + lz; }
}
/* 碰到人的那一下頓一頓（慢 0.05，之後再追上） */
let swoop0; const lag = k => k - 0.045 * hump(0.588, 0.65, 0.69, 0.94, k);
const D0 = BM.flyDemo({ v: 9, alt: 6, low: 0.75, up: 6.5, T: 3, D: 11, hovAlt: 4, dieAlt: 7, hang: { shriek: 2.4 } });
{ const s0 = D0.swoop.step; swoop0 = s0; D0.swoop.step = function (r, S, dt) { const u = S.u, p = S.person; S.u = lag(u); s0.call(this, r, S, dt); S.u = u; if (p && u > 0.6 && u < 0.72) p.z += 3.2 * dt * (1 - (u - 0.6) / 0.12); }; D0.die.setup = (f => function (r, S) { f.call(this, r, S); S.vy = -0.6; })(D0.die.setup); }
/* 看動作的工具用：撲上去、咬、飛開 */
D0.latch = Object.assign({}, D0.swoop, { dur: 4.6, step(r, S, dt) { const T = 3, k = S.t / T; if (k < 0.6) { S.u = k; r.act && (r.act.u = k); swoop0(r, S, dt); if (r.act) { r.act.t = S.t; r.act.dur = T; } S.yv = r.alt; return; } const f = r.fly, w = S.t - T * 0.6, b = 2.0; f.dive = 0; f.fold = lerp(f.fold, 0, 0.2); f.hover = lerp(f.hover, 1, 0.2); f.pitch *= 0.85; f.v = f.vy = 0; if (!S.b) { S.b = 1; r.play('bite', b); } if (w < b) { S.z += (S.z0 + 11 - 0.46 - S.z) * min(1, dt * 14); r.alt += (0.3 - r.alt) * min(1, dt * 9); f.flap = 0.6; } else { if (S.b === 1) { S.b = 2; r.play('peel', 0.8); } S.z -= 3.2 * dt; r.alt += 3.6 * dt; f.vy = 3.6; f.flap = 1; } if (r.act) r.act.aim = { x: S.tgt.x, y: 0, z: S.z0 + 11 }; } });
/* 心臟外面的紅光：小小一片貼在胸口的洞裡；只有從前面看得到（從旁邊、後面看會淡掉），白天幾乎沒有 */
const HO = {}, haloTex = (k, u, v) => { const m = Math.hypot(u * 2 - 1, v * 2 - 1), a = m >= 1 ? 0 : Math.pow(1 - m, 1.8); return [a, a, a]; };
const halos = (r, L) => { const e = r.st.emK === undefined ? 1 : r.st.emK, nt = 1 - (G.dayF === undefined ? 1 : G.dayF), o = r.at('spine2', [0.004, 1.436, 0.105], HO), q = r.def.bi.spine2 * 9; if (e > 0.15) L.push({ k: 0, x: o.x, y: o.y, z: o.z, s: 0.17 * r.s, c: 0xff3418, o: min(0.5, (0.03 + 0.36 * nt) * e), f: [r.R[q + 2], r.R[q + 5], r.R[q + 8]] }); return L; };
BM.reg('flyer', { fly: 1, halos, haloTex,
  ctl: BM.wings({ cy: 1.32, low: 0.55, hovP: 0.26, cruP: 1.16, gliP: 1.32, f0: 1.35, f1: 2.15, ampC: 0.62, ampH: 0.8, bob: 0.12, camber: 0.1, flut: 0.05, sail: 0.35, fan: { A: -0.95, B: -0.3, C: 0.3 }, legH: [-0.42, 0.7, -0.2], legC: [0.3, -0.35, 0.4], legOut: 0.06, toeO: -0.5, toeC: 0.8, neckK: 60, neckD: 13, jawO: 0.42, lieP: 0.125, lieS: 0.14, tum: [2.3, 2.6], reactK: 1.2, act, late: hug, die: hitDie,
    crash: { bounce: 0.52, slide: 3, body: 0.1, tilt: 0.34, lev: [3.4, 0.5], lag: 1.7, dir: { armL: [0.92, -0.3], armR: [0.92, -0.3], foreL: [0.82, 0.55], foreR: [0.82, 0.55], neck: [0.12, 0.95, 1], neck1: [0.3, 0.92, 1], head: [0.42, 0.9, 1], footL: [0.25, -0.95], footR: [0.25, -0.95], toeL: [0.12, -1], toeR: [0.12, -1], toetL: [0.1, -1], toetR: [0.1, -1], halL: [0.5, 0.7], halR: [0.5, 0.7] }, rad: { spine: 0.1, spine1: 0.105, spine2: 0.11, neck: 0.075, neck1: 0.1, head: 0.135, toeL: 0.045, toeR: 0.045, toetL: 0.055, toetR: 0.055, halL: 0.03, halR: 0.03, armL: 0.07, armR: 0.07, foreL: 0.09, foreR: 0.09, handL: 0.13, handR: 0.13, thighL: 0.1, thighR: 0.1, calfL: 0.05, calfR: 0.05, footL: 0.035, footR: 0.035, ...FR } },
    lateDead(r, dt, b) { deadKick(r, dt, b); const st = r.st, g = st.gT, D = st.D; st.emK = 0.12 + ((st.emK === undefined ? 1 : st.emK) - 0.12) * Math.exp(-dt * 0.8); if (r.emU) r.emU.value = st.emK; if (!(g > 0.9 && g < 2.6)) return; const q = max(0, sin((g - 0.9) * 7.4)) * (1 - smooth(1.6, 2.6, g)) * dt; for (const [n, k] of [['fingBL0', 3.2], ['fingCL0', 2.4], ['handR', 1.6], ['calfR', 2.6], ['head', 1.4]]) { const i = b[n]; if (i !== undefined) D.d[i * 3 + 1] += k * q; } }, // 躺平後抽兩三下才不動
    init(r) { const v = r.st.vr = Math.random() * 3 | 0; for (const n of LOOKS[v]) { const i = r.def.bi[n]; if (i !== undefined) r.sc[i] = 0.0001; } r.s *= 0.99 + Math.random() * 0.1; r.st.tk = Math.random() * 9; },
    idle(r, X, dt) { const st = r.st, t = X.t + st.tk; if (!r.act) { X.jaw += 0.12 * max(0, sin(t * 1.7)) * (r.alert ? 2 : 1); X.headT = r.look; X.legP += 0.1 * sin(t * 1.1); X.rol += 0.05 * sin(t * 0.8) * (1 - X.hov); X.lq = [0.12 * sin(t * 1.9), 0.12 * sin(t * 1.9 + 2.1)]; X.lk = [0.16 * sin(t * 1.9 - 0.9), 0.16 * sin(t * 1.9 + 1.2)]; X.shake += r.alert ? 0.15 : 0; } { const h = (st.hb = (st.hb || 0) + dt * (r.alert ? 1.35 : 0.95)) % 1, g = (a, w) => Math.exp(-(((h - a) / w) ** 2)); st.emK = 0.72 + 0.42 * (g(0.15, 0.1) + 0.6 * g(0.42, 0.12)); if (r.emU) r.emU.value = st.emK; } /* 心臟慢慢地跳 */ void dt; } }),
  sh: [['pelvis', 0.45, 0.4, [0, 1.0, 0]], ['spine2', 0.6, 0.5, [0, 1.45, 0]], ['memCL', 0.62, 0.36], ['memCR', 0.62, 0.36], ['memBL', 0.5, 0.28], ['memBR', 0.5, 0.28]],
  light: [['spine2', 0xb03020, 1.1, 0.3, [0, 1.43, 0.1]]],
  demo: D0 });

/* ================= 行為 ================= */
const BS = G.beasts, UD = G.undead; if (!BS || !BS.add || !BS.sky) return; const { X, P, R, fwd, say, snd, VF, low, hitPlayer, area, hurtNpc } = BS.api, hyp = Math.hypot, atan2 = Math.atan2, US = G.undeadSnd;
const SKIN = [[1, 1, 1], [1.06, 0.96, 0.8], [0.84, 0.92, 1.0]]; let nextP = 0; // nextP：下一次可以撲玩家的時間（整群一起算）
const S0 = {}; if (US && US.gen) { const { vox, hiss, clicks, mix } = US.gen, F = [[[[0, 900], [0.3, 1500], [1, 1050]], 160, 1], [[[0, 2100], [0.3, 2900], [1, 2300]], 260, 0.8], [3900, 380, 0.5]], F2 = [[[[0, 520], [0.5, 800], [1, 560]], 110, 1], [[[0, 1500], [1, 1300]], 170, 0.6], [2800, 260, 0.35]];
  Object.assign(S0, {
    shriek: () => mix([vox(1.5, { f: [[0, 260], [0.18, 620], [0.5, 700], [0.8, 560], [1, 300]], F, n: 1.1, r: [[0, 0.5], [0.5, 0.85], [1, 1]], rf: 41, j: 0.09, e: [[0, 0], [0.08, 0.8], [0.3, 1], [0.75, 0.8], [1, 0]], d: 2.6, low: 0.9 }), 1], [vox(1.4, { f: [[0, 190], [0.3, 410], [1, 210]], F: F2, n: 0.8, r: 0.8, rf: 33, j: 0.1, e: [[0, 0], [0.2, 1], [1, 0]], d: 2 }), 0.6, 0.04], [hiss(1.3, { bp: [[0, 1800], [0.3, 4200], [1, 2400]], w: 900, e: [[0, 0], [0.2, 1], [1, 0]] }), 0.35, 0.05]),
    dive: () => mix([vox(0.85, { f: [[0, 520], [0.4, 640], [1, 380]], F, n: 0.9, r: 0.7, rf: 37, j: 0.07, e: [[0, 0], [0.12, 1], [0.6, 0.7], [1, 0]], d: 2, low: 0.6 }), 1], [hiss(0.9, { bp: [[0, 700], [0.6, 1700], [1, 900]], w: 700, e: [[0, 0], [0.6, 1], [1, 0]] }), 0.5]),
    bite: () => mix([clicks(0.32, 7, { lo: 500, hi: 1900, len: 0.011, at: t => 0.2 + t * 0.5 }), 1], [hiss(0.34, { bp: [[0, 900], [1, 420]], w: 420, e: [[0, 0], [0.25, 1], [1, 0]], grain: 2 }), 0.8], [vox(0.36, { f: [[0, 210], [1, 130]], F: F2, n: 0.8, r: 0.9, rf: 29, j: 0.08, e: [[0, 0], [0.2, 1], [1, 0]], d: 2 }), 0.6]),
    hurt: () => vox(0.55, { f: [[0, 420], [0.2, 610], [1, 260]], F, n: 0.9, r: 0.8, rf: 35, j: 0.1, e: [[0, 0.2], [0.08, 1], [1, 0]], d: 2.4, low: 0.7 }),
    groan: () => mix([clicks(1.0, 15, { lo: 700, hi: 1500, len: 0.006, at: t => 0.1 + t * 0.75 }), 0.7], [vox(1.2, { f: [[0, 150], [0.4, 230], [1, 120]], F: F2, n: 0.9, r: 0.9, rf: 23, j: 0.09, e: [[0, 0], [0.3, 0.9], [0.7, 0.7], [1, 0]], d: 1.8, low: 0.6 }), 1]) }); }

/* ---------- 掛在人身上 ---------- */
function clap(n, u, who) { // 俯衝到最低點：抓得到就掛上去
  const o = who === 'player' ? P() : who, d = hyp(o.x - n.x, o.z - n.z), F = fwd(n); if (d > 1.5 || Math.abs((o.y || 0) - X.surf(n.x, n.z)) > 1.6) return false;
  if (who === 'player') { if (G.t < nextP || !BS.canGrab(n, 'player')) { hitPlayer(n, 12, F.x, F.z, 3, '被飛屍抓了一把！'); return false; } nextP = G.t + 13; }
  const y0 = n.yaw, T0 = who === 'player' ? 2.6 : 2.1, g = BS.grab(n, who, { dur: T0, sq: 8, at: q => ({ x: q.sx + 0.07 * sin(G.t * 5.1), y: X.surf(q.sx, q.sz), z: q.sz + 0.07 * cos(G.t * 4.3) }), done(q) { if (!q.isP && q.who.hp > 0) { hurtNpc(n, q.who, 400, F.x, F.z); BS.stats.kills++; } BS.letGo(q, 0); off(n, u); }, escape() { off(n, u); }, lost() { off(n, u); } }); if (!g) return false;
  const p = X.tpos(who); u.lt = { g, t: 0, by: 0, yaw: y0, x: p.x, z: p.z }; const D = u.atk && u.atk.D; u.rig.play('bite', T0 + 0.4, { side: 1 }); u.atk = { k: 'bite', D, t: 0, t0: who }; if (u.rig.act) u.rig.act.aim = p; if (who === 'player') { G.hurtPlayer(6, n); G.shake = max(G.shake, 0.35); } snd('flyer_bite', n, { v: 0.9, must: who === 'player', far: 30 }); return true;
}
function off(n, u) { if (!u.lt) return; const L = u.lt; u.lt = null; u.atk = null; u.peel = 0.8; u.cd = R(5, 9); if (n.hp > 0) u.rig.play('peel', 0.8, { side: Math.random() < 0.5 ? 1 : -1 }); if (u.F) { u.F.v = 0; u.F.vy = 3; u.F.chk = 0; } void L; }
function ride(n, u, dt) {
  const f = u.rig.fly, F = u.F, r = u.rig, ez = k => 1 - Math.exp(-k * dt); f.dive = 0; f.fold += (0 - f.fold) * ez(8); f.hover += (1 - f.hover) * ez(9); f.pitch += (0 - f.pitch) * ez(8); f.bank += (0 - f.bank) * ez(8); f.v = 0; F.yr = 0; f.gy = X.surf(n.x, n.z);
  if (u.lt) {
    const L = u.lt, g = L.g; if (BS.grabs.indexOf(g) < 0) { off(n, u); return 0; } const o = g.isP ? P() : g.who, k = 0.46 * r.s; L.t += dt; r.alert = 1; if (r.act) r.act.aim = { x: o.x, y: o.y, z: o.z }; r.look = { x: o.x, y: (o.y || 0) + 1.55, z: o.z };
    n.x += (o.x - sin(n.yaw) * k - n.x) * ez(13); n.z += (o.z - cos(n.yaw) * k - n.z) * ez(13); const a0 = u.alt; u.alt = max(0.05, u.alt + (max(0, (o.y || 0) - X.surf(n.x, n.z)) + 0.3 - u.alt) * ez(9)); F.vy = f.vy = (u.alt - a0) / max(dt, 1e-3) * 0.3; f.flap += (0.6 - f.flap) * ez(6);
    if (L.t > (L.by + 0.72) * 0.55) { L.by++; snd('flyer_bite', n, { v: 0.75, r: R(0.9, 1.15), far: 26 }); if (u.see) X.bleed(n, o.x - sin(n.yaw) * 0.12, (o.y || 0) + 1.5, o.z - cos(n.yaw) * 0.12, -sin(n.yaw), -cos(n.yaw), 14, true); if (g.isP) G.shake = max(G.shake, 0.14); } return 0;
  }
  u.peel -= dt; const v = 3.4 * sat(u.peel / 0.5), nx = n.x - sin(n.yaw) * v * dt, nz = n.z - cos(n.yaw) * v * dt; if (!(BS.bldAt(nx, nz) > u.alt + 0.3)) { n.x = nx; n.z = nz; } F.vy = f.vy = 3.8; u.alt += F.vy * dt; f.flap += (1 - f.flap) * ez(8); return 0;
}
const HB = [];
function halo(u) { const T = typeof document !== 'undefined' && BM.gtex && BM.gtex(), g = u.inst && u.inst.grp; if (!T || !T.round || !g || !g.add || !THREE.Sprite) return; const m = u.hglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.round, color: 0xff3418, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.renderOrder = 4; m.visible = false; g.add(m); const f0 = u.inst.freeX; u.inst.freeX = () => { if (f0) f0(); g.remove(m); m.material.dispose(); u.hglow = null; }; }
G.onTick.push(() => { for (const n of BS.list()) { const u = n.und, m = u && u.id === 'flyer' && u.hglow; if (!m) continue; HB.length = 0; if (u.see !== false && u.dP < 60) halos(u.rig, HB); const h = HB[0], o = u.inst.grp.position; m.visible = !!h; if (!h) continue; m.position.set(h.x - o.x, h.y - o.y, h.z - o.z); m.scale.setScalar(h.s * 2); const cp = G.camera && G.camera.position; let f = 1; if (cp) { const x = cp.x - h.x, y = cp.y - h.y, z = cp.z - h.z; f = smooth(0.1, 0.8, (x * h.f[0] + y * h.f[1] + z * h.f[2]) / (Math.hypot(x, y, z) || 1)); } m.material.opacity = h.o * f; } });
const DV = { v: 11.5, low: 0.75, out: 15, up: 7, lift: 0.9, min: 6.5, max: 26, w: 0.8, dur: [2.3, 3.8], shade: 0.85, go: n => snd('flyer_dive', n, { v: 0.75, r: R(0.92, 1.12), far: 45 }) };
/* 同一群的不要一起衝、也不要疊在一起飛 */
const mate = (n, u, f) => !!u.flk && UD.list.some(m => m !== n && m.hp > 0 && m.und.flk === u.flk && f(m, m.und));
const dive = o => { const Q = BS.dive(o), w = Q.when, tk = Q.tick; if (o.lag) Q.tick = function (n, u, a, A, dt) { const k = A.u; A.u = lag(k); try { return tk.call(this, n, u, a, A, dt); } finally { A.u = k; } }; Q.when = function (n, u) { if (mate(n, u, (m, v) => v.lt || (v.atk && v.atk.D && v.atk.D.dive && v.rig.act && v.rig.act.t < 1.3))) return false; return w.apply(this, arguments); }; return Q; };
function apart(n, u, dt) {
  for (const m of UD.list) { if (m === n || m.hp <= 0 || !u.flk || m.und.flk !== u.flk) continue; let dx = n.x - m.x, dz = n.z - m.z, dy = u.alt - m.und.alt; const d = hyp(dx, dz, dy); if (d > 3.2) continue; const h = hyp(dx, dz) || 1e-3, k = (1 - d / 3.2) * 5 * dt; if (h < 0.05) { dx = n.id > m.id ? 1 : -1; dz = 0; } const nx = n.x + dx / h * k, nz = n.z + dz / h * k; if (!(BS.bldAt(nx, nz) > u.alt + 0.3)) { n.x = nx; n.z = nz; } if (u.alt > 2.5) u.alt += (dy < 0 || (dy === 0 && n.id < m.id) ? -0.6 : 0.6) * k; }
}

BS.add({
  id: 'flyer', name: '飛屍', cls: 'flock', small: true, hp: 105, rad: 0.45, run: 9, walk: 6, turn: 2, scare: 26, drop: [120, 320], dropR: 0.9, rd: 40, stag: 42, stagCd: 2.6, stagD: 0.8, poolT: 0.4, glow: [0.02, 0.02, 0.03], emit: [1.5, 0.4, 0.24], fillK: 0.2,
  warn: ['頭上有一群東西在叫……', '「飛屍」成群飛來了！衝下來之前地上會先有影子，往旁邊閃。牠們血很少，用槍打或等牠撲下來再砍'],
  s: { hurt: ['flyer_hurt', 1, 0.6], die: ['flyer_hurt', 0.72, 0.8], warn: ['flyer_shriek', 0.9, 0.1], groan: [['flyer_groan', 1, 0.5], ['flyer_groan', 1.2, 0.45], ['flyer_groan', 0.85, 0.5]] }, snd: S0, step: BS.flap(0.22),
  pm: { head: 1.6, torso: 1, weak: 2.2, armL: 0.7, armR: 0.7, legL: 0.7, legR: 0.7 }, car: 1.2,
  fly: BS.sky({ span: 2.25, v: 8.5, vmax: 14, turn: 2, alt: [4.8, 7.6], high: [13, 21], climb: 5, sink: 7, low: 1.1, orbit: 11, clr: 1.3, glide: 0.34, app: 17 }),
  attacks: [
    { k: 'swoop', ...dive(Object.assign({ lag: 1 }, DV)), cd: [8, 13], own: [5, 9], w: 2, hits: [[0.6, (n, u, a) => { const F = fwd(n), tg = a.t0 && a.t0 !== 'player' ? a.t0 : null; if (BS.poke(n, n.x + F.x * 0.35, n.z + F.z * 0.35, 1.25, 12, '被飛屍的爪子抓傷了！', { npc: 3, v: 4, h: 3.2, car: false }) || (tg && tg.hp <= 0)) snd('flyer_bite', n, { v: 0.7, r: 1.2, far: 30 }); else Sfx.noise(0.12, 0.14 * Sfx.vol(n.x, n.z), 900); }]], tip: '飛屍衝下來了！看地上的影子，往旁邊閃' },
    { k: 'latch', ...dive(Object.assign({}, DV, { v: 10.5, low: 0.32, max: 22, shade: 1 })), cd: [8, 13], own: [9, 15], first: [2, 5], w: 1.2, veh: false, hits: [[0.6, (n, u, a) => { const t = a.t0; if (t && X.canHurt(t) && !(t === 'player' && P().veh)) clap(n, u, t); }]], tip: '牠要撲到你身上咬！往旁邊閃，被抓住就一直按攻擊掙脫' },
    { k: 'shriek', dur: 2.4, at: [4, 17], alt: 5, face: 0.9, cd: [2, 4], own: [18, 30], first: [4, 10], w: 0.8, lock: 0.2, when: u0 => !(u0.und.flk && UD.list.some(m => m !== u0 && m.hp > 0 && m.und.flk === u0.und.flk && m.und.skT > G.t)), start(n, u) { u.skT = G.t + 16; snd('flyer_groan', n, { v: 0.9, r: 1.35, far: 40 }); }, hits: [[0.42, (n, u) => { snd('flyer_shriek', n, { v: 1, r: R(0.94, 1.08), must: true, far: 90 }); call(n, u); }], [0.5, (n, u, a) => blast(n, u, a.aim)]], tip: '飛屍在尖叫，附近的殭屍會被引過來！' }
  ],
  onMake(n, u) { const q = u.inst && u.inst.mat && u.inst.mat.userData.u; halo(u); if (q && q.uEmK) u.rig.emU = q.uEmK; const c = SKIN[u.rig.st.vr || 0], k = R(0.9, 1.06); if (q && q.uSkin) q.uSkin.value.set(c[0] * k, c[1] * k, c[2] * k); if (q && q.uBlood) q.uBlood.value.z = R(0, 0.16); u.pit0 = 0; },
  tick(n, u, dt) { if (u.stunT > 0 && u.lt) { const g = u.lt.g; BS.letGo(g, 0); off(n, u); } if (u.lt || u.peel > 0) return ride(n, u, dt); if (!u.atk) apart(n, u, dt); },
  onHit(n, u, part, dmg) { if (u.lt && dmg >= 18) { const g = u.lt.g; if (g.isP && UD.hold && UD.hold.n === n) say('把牠打開了！', 1.4); BS.letGo(g, 0); off(n, u); } return 1; },
  onDie(n, u) { u.lt = null; u.peel = 0; if (u.F) u.F.vy = min(u.F.vy || 0, -0.6); },
  onLand(n) { const V = VF(); if (V && V.decal) V.decal('pool', n.x, 0, n.z, { size: 0.7, life: 40, alpha: 0.7 }); },
  fx(n, u, dt, q, V) { if (u.dP < 32 && Math.random() < dt * 1.6 * q) { const o = u.rig.mouth('head', O1); V.puff('blood', { x: o.x, y: o.y, z: o.z, vx: 0, vy: -0.2, vz: 0, life: 1.2, s0: 0.03, s1: 0.04, a0: 0.9, a1: 0.7, c0: 0x4a0f0c, c1: 0x2c0807, grav: 9, ground: true, unlit: true }); } }
});
const O1 = {};
/* 尖叫：附近的殭屍往目標那邊跑，同一群的提早衝 */
function call(n, u) { const t = u.tgt, o = t && X.canHurt(t) ? X.tpos(t) : n; X.NOI(o.x, o.z, 70); let c = 0; for (const m of UD.list) { if (m === n || m.hp <= 0) continue; const q = m.und; if (q.flk && q.flk === u.flk) { q.cd = min(q.cd, R(0.6, 1.6)); continue; } if (q.beast || c >= 12 || hyp(m.x - n.x, m.z - n.z) > 60) continue; q.seen = { x: o.x + R(-3, 3), z: o.z + R(-3, 3), t: G.t, heard: true }; c++; } BS.stats.call = (BS.stats.call || 0) + c; }
function blast(n, u, a) {
  if (!a) return; const V = VF(), m = u.rig.mouth('head', {}), y = X.surf(a.x, a.z), dx = a.x - m.x, dy = y + 0.6 - m.y, dz = a.z - m.z, l = hyp(dx, dy, dz) || 1, RR = 2.5; if (V && V.puff && u.see !== false) { for (let i = 0; i < (low() ? 5 : 12); i++) { const s = R(8, 15); V.puff('dust', { x: m.x + dx / l * 0.3, y: m.y + dy / l * 0.3, z: m.z + dz / l * 0.3, vx: dx / l * s + R(-0.8, 0.8), vy: dy / l * s + R(-0.8, 0.8), vz: dz / l * s + R(-0.8, 0.8), life: R(0.35, 0.6), s0: 0.08, s1: 0.9, a0: 0.16, a1: 0, c0: 0xa8a49c, c1: 0x8a867e, drag: 0.6 }); } for (let i = 0; i < (low() ? 6 : 14); i++) { const b = R(0, 2 * PI), s = R(2, 4.5); V.puff('dust', { x: a.x + sin(b) * 0.5, y: y + 0.12, z: a.z + cos(b) * 0.5, vx: sin(b) * s, vy: R(0.1, 0.6), vz: cos(b) * s, life: R(0.5, 0.9), s0: 0.15, s1: 0.8, a0: 0.3, a1: 0, c0: 0x8a8378, c1: 0x6a645c, drag: 2 }); } if (V.decal) V.decal('ring', a.x, 0, a.z, { size: 0.4, grow: RR, ringT: 0.4, alpha: 0.35 }); }
  area(n, a.x, a.z, RR, (o, d) => { hurtNpc(n, o, 12, (o.x - a.x) / (d || 1), (o.z - a.z) / (d || 1)); X.flee(o, n); }, d => { const p = P(); G.shake = max(G.shake, 0.5); hitPlayer(n, 8, (p.x - a.x) / (d || 1), (p.z - a.z) / (d || 1), 2.5, '尖叫聲震得你頭昏！'); }, null);
}
})();
