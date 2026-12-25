'use strict';
/* 巨型怪物共用的動作零件（giantmdl.js，接在 beastmdl.js 後面）。每一種怪物自己的檔案在 js/giants/<種類>.js。
   - BM.ropes／BM.rope：掛在身上的繩子（電線、鐵鍊、布條、燈籠串）：會甩、會垂、碰到地面不穿過去。
   - BM.blobs：腳底和身體底下的柔和暗影（每隻腳一塊，抬腳就變淡），晚上會發光的部位照亮地面。
   - BM.giant(P)：兩隻腳的巨人。腳踩定了就不滑、重心跟著換腳、手可以伸到世界上的任何一點（會從原本的姿勢慢慢移過去）、整隻直直倒下去。
   座標：+x 是牠的左手邊、+y 往上、+z 往前。 */
(function () {
const BM = G.beastMdl; if (!BM) return;
const { clamp, lerp, sat, smooth, angd, frac } = BM.u, { eul } = BM.m, spr = BM.spr;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, atan2 = Math.atan2;
const F1 = new Float64Array(9);

/* ---------- 繩子 ---------- */
/* meta.ropes＝[{ n: 'cable0', k: 5, r: 0.05, stiff: 0, wind: 0.3, g: 1 }]；骨頭叫 cable0_0 … cable0_4，最後一根要在 meta.tip 寫尖端。
   stiff 0＝完全軟的（電線、鐵鍊），0.3＝有點彈性（破布、軟角），1＝幾乎不動 */
BM.ropes = function (r) {
  const d = r.def, b = d.bi; return (d.meta.ropes || []).map(t => { const ids = []; for (let i = 0; i < t.k; i++) ids.push(b[t.n + '_' + i]); const n = ids.length, L = new Float64Array(n); for (let i = 0; i < n; i++) L[i] = d.bl[ids[i]]; return { nm: t.n, n, ids, L, r: t.r || 0.05, stiff: t.stiff || 0, wind: t.wind === undefined ? 0.3 : t.wind, g: t.g === undefined ? 1 : t.g, ph: Math.random() * 9, t: 0, h: 0, P: new Float64Array((n + 1) * 3), O: new Float64Array((n + 1) * 3), Q: new Float64Array((n + 1) * 3), init: false }; });
};
BM.rope = function (r, T, dt) {
  const s = r.s, n = T.n, P = T.P, O = T.O, Q = T.Q, L = T.L, ids = T.ids, R = r.R, J = r.def.J, d0 = r.def.d0, root = ids[0], m = root * 9, k0 = root * 3; r.inherit(root); T.t += dt;
  const px = r.p[k0], py = r.p[k0 + 1], pz = r.p[k0 + 2], jx = J[k0], jy = J[k0 + 1], jz = J[k0 + 2];
  for (let i = 0; i <= n; i++) { const e = ids[min(i, n - 1)] * 3; let x = J[e] - jx, y = J[e + 1] - jy, z = J[e + 2] - jz; if (i === n) { x += d0[e] * L[n - 1]; y += d0[e + 1] * L[n - 1]; z += d0[e + 2] * L[n - 1]; } x *= s; y *= s; z *= s; const q = i * 3; Q[q] = px + R[m] * x + R[m + 1] * y + R[m + 2] * z; Q[q + 1] = py + R[m + 3] * x + R[m + 4] * y + R[m + 5] * z; Q[q + 2] = pz + R[m + 6] * x + R[m + 7] * y + R[m + 8] * z; }
  if (!T.init || hyp(P[0] - px, P[1] - py, P[2] - pz) > 6) { T.init = true; P.set(Q); O.set(Q); T.h = 0; }
  const N = max(1, min(4, Math.ceil(dt * 45))), h = dt / N, x0 = P[0], y0 = P[1], z0 = P[2]; let tot = 0; for (let i = 0; i < n; i++) tot += L[i] * s;
  if (h > 1e-5) for (let a = 1; a <= N; a++) {
    const vk = T.h ? min(1.6, h / T.h) * 0.985 : 0; T.h = h; const g = 9.8 * T.g * h * h, w = T.wind * h * h * 5, t = T.t;
    for (let i = 1; i <= n; i++) { const q = i * 3, vx = (P[q] - O[q]) * vk, vy = (P[q + 1] - O[q + 1]) * vk, vz = (P[q + 2] - O[q + 2]) * vk; O[q] = P[q]; O[q + 1] = P[q + 1]; O[q + 2] = P[q + 2]; P[q] += vx + sin(t * 1.3 + T.ph + i * 0.6) * w; P[q + 1] += vy - g; P[q + 2] += vz + sin(t * 1.1 + T.ph * 2 + i * 0.5) * w; if (T.stiff) { const k = min(1, T.stiff * h * 40 * (1.3 - i / n * 0.6)); P[q] += (Q[q] - P[q]) * k; P[q + 1] += (Q[q + 1] - P[q + 1]) * k; P[q + 2] += (Q[q + 2] - P[q + 2]) * k; } }
    const f = a / N; P[0] = lerp(x0, px, f); P[1] = lerp(y0, py, f); P[2] = lerp(z0, pz, f); O[0] = P[0]; O[1] = P[1]; O[2] = P[2];
    for (let it = 0; it < 5; it++) for (let i = 0; i < n; i++) { const a2 = i * 3, b2 = a2 + 3, ex = P[b2] - P[a2], ey = P[b2 + 1] - P[a2 + 1], ez = P[b2 + 2] - P[a2 + 2], dl = hyp(ex, ey, ez) || 1e-6, f2 = (dl - L[i] * s) / dl, wa = i ? 0.5 : 0, wb = 1 - wa; P[a2] += ex * f2 * wa; P[a2 + 1] += ey * f2 * wa; P[a2 + 2] += ez * f2 * wa; P[b2] -= ex * f2 * wb; P[b2 + 1] -= ey * f2 * wb; P[b2 + 2] -= ez * f2 * wb; }
    if (py - tot < r.y + 1.2) for (let i = 1; i <= n; i++) { const q = i * 3, gg = r.gy(P[q], P[q + 2]) + (T.ra ? T.ra[i] : T.r) * s; if (P[q + 1] < gg) { P[q + 1] = gg; O[q] = lerp(O[q], P[q], 0.4); O[q + 1] = gg; O[q + 2] = lerp(O[q + 2], P[q + 2], 0.4); } }
  }
  for (let i = 0; i < n; i++) { const id = ids[i]; if (i) { const pi = ids[i - 1]; for (let q = 0; q < 9; q++) R[id * 9 + q] = R[pi * 9 + q]; r.p[id * 3] = P[i * 3]; r.p[id * 3 + 1] = P[i * 3 + 1]; r.p[id * 3 + 2] = P[i * 3 + 2]; } r.aim(id, P[i * 3 + 3], P[i * 3 + 4], P[i * 3 + 5]); r.done[id] = 1; }
};

/* ---------- 腳底、身體底下的暗影（一次畫完）；晚上發光的部位照亮地面 ---------- */
/* sh＝[[骨頭, 半徑（公尺）, 濃度 0～1, 站好時的點（可不寫）], …]；light＝[[骨頭, 顏色, 半徑, 強度, 站好時的點], …]；fly：會飛的，離地越高越淡越大 */
BM.blobs = function (inst, reg, T) {
  const d = inst.def, SH = d.meta.sh || reg.sh || [], LI = reg.light || [], mk = (n, add) => {
    if (!n) return null; const g = new THREE.BufferGeometry(), p = new Float32Array(n * 12), u = new Float32Array(n * 8), c = new Float32Array(n * 16), ix = []; for (let i = 0; i < n; i++) { u.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); const o = i * 4; ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); g.setIndex(ix); g.attributes.position.usage = g.attributes.color.usage = THREE.DynamicDrawUsage;
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, map: T.round, transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: add ? -3 : -2, polygonOffsetUnits: add ? -6 : -4 }); if (add) m.blending = THREE.AdditiveBlending; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = add ? 3 : 2; inst.grp.add(o); return { o, g, m, p, c, n };
  }, A = mk(SH.length, false), B = mk(LI.length, true), Q = {}, col = LI.map(l => new THREE.Color(l[1]));
  const put = (M, i, x, y, z, rad, r, g, b, a) => { const o = i * 12, k = i * 16; M.p[o] = x - rad; M.p[o + 1] = y; M.p[o + 2] = z - rad; M.p[o + 3] = x + rad; M.p[o + 4] = y; M.p[o + 5] = z - rad; M.p[o + 6] = x - rad; M.p[o + 7] = y; M.p[o + 8] = z + rad; M.p[o + 9] = x + rad; M.p[o + 10] = y; M.p[o + 11] = z + rad; for (let q = 0; q < 4; q++) { M.c[k + q * 4] = r; M.c[k + q * 4 + 1] = g; M.c[k + q * 4 + 2] = b; M.c[k + q * 4 + 3] = a; } };
  inst.post = function (x, z) {
    const r = this.rig, gy = this.v.gy || (() => r.y), s = r.s, y0 = r.y, gone = 1 - (this.mat.userData.u.uGone.value || 0);
    if (A) { for (let i = 0; i < A.n; i++) { const q = SH[i], w = q[3] ? r.at(q[0], q[3], Q) : r.pt(q[0], Q), g = gy(w.x, w.z), h = max(0, w.y - g), R0 = q[1] * s, f = reg.fly ? 1 / (1 + h * 0.09) : Math.pow(1 - sat((h - (q[4] || 0) * s) / (1.1 + R0 * 1.5)), 1.4); put(A, i, w.x - x, g + 0.03 + i * 0.0006 - y0, w.z - z, R0 * (1 + (reg.fly ? h * 0.03 : h * 0.12)), 0, 0, 0, q[2] * f * gone); } A.g.attributes.position.needsUpdate = A.g.attributes.color.needsUpdate = true; }
    if (B) { const nt = 1 - (G.dayF === undefined ? 1 : G.dayF), gk = this.glowK === undefined ? 1 : this.glowK; B.o.visible = nt > 0.05 && gk > 0.01; if (B.o.visible) { for (let i = 0; i < B.n; i++) { const q = LI[i], w = q[4] ? r.at(q[0], q[4], Q) : r.pt(q[0], Q), g = gy(w.x, w.z), h = max(0, w.y - g), R0 = q[2] * s, c = col[i]; put(B, i, w.x - x, g + 0.045 + i * 0.0006 - y0, w.z - z, R0 * (1 + h * 0.05), c.r, c.g, c.b, q[3] * nt * gk * gone / (1 + (h / R0) * (h / R0))); } B.g.attributes.position.needsUpdate = B.g.attributes.color.needsUpdate = true; } }
  };
  inst.freeX = () => { for (const M of [A, B]) if (M) { M.m.dispose(); M.g.dispose(); } };
};

/* ---------- 兩隻腳的巨人 ----------
   骨頭（固定名字）：pelvis spine spine1 spine2 neck head jaw、clav／arm／fore／hand／grip＋L／R、thigh／calf／foot／toe＋L／R；其他名字的骨頭（鐵片、棍子、招牌…）跟著父骨頭，要動就在 extra／late 裡動。
   P：hip 骨盆高度、f(v) 每秒幾個來回步、duty 一隻腳踩地的比例、lift 抬腳高度、sway 重心左右移、bob 上下沉、lean 走路前傾、hunch 平常駝背、
      arm 沒事時的手 { yaw, pit, out, el（手肘彎，負的往前）, swing, hand, grip }；armL／armR 可以各自不同、
      back 身體最後面的 z、front 身體最前面的 z（倒下後那一面貼地）、fallT 倒下要幾秒、fallSide、
      act(r, A, X) 每個招式的姿勢（A.k 招式名、A.u 進度 0～1、A.t 秒數）、idle(r, X, dt) 平常的小動作、init(r)、extra(r, X, dt, chain, b)、late(r, X, dt, b)
   X（act 裡改）：lean 前傾、crouch 蹲、fwd 往前移、side 往左移、lift 整隻離地、rol 往右歪、pit 前後、twist 扭腰（正的往左）、chest 挺胸（負的往後仰）、jaw、headP [左右, 上下]、headT 看哪裡、
      armL／armR { x, y, z（世界座標）, w 0～1, pole [x, y, z]（手肘朝哪邊，身體的左、上、前）}、handL／handR [yaw, pit, rol]、gripL／gripR 手指彎、footL／footR { x, y, z, w } */
const AXL = [];
BM.giant = function (P) {
  P = Object.assign({ hip: 3.6, f: v => 0.3 + 0.16 * v, duty: 0.62, lift: 0.55, sway: 0.16, bob: 0.12, lean: 0.08, leanV: 1.5, hunch: 0, vmax: 9, fallT: 2.3, back: -1.05, front: 1.55, headK: 12, headD: 5, neckP: [-0.6, 0.8], neckY: 1, breath: 1.1, reactK: 1, kneeOut: 0, stride: 1, settle: 0.25 }, P);
  const A0 = Object.assign({ yaw: 0, pit: 0, out: 0.05, el: -0.25, swing: 0.22, hand: 0.15, grip: 0.25, sh: 0.05 }, P.arm), ARM = { L: Object.assign({}, A0, P.armL), R: Object.assign({}, A0, P.armR) };
  const C = {
    P,
    init(r) {
      const d = r.def, b = d.bi, st = r.st, J = d.J; Object.assign(st, { v: 0, yr: 0, ph: Math.random(), jaw: 0.1, t: Math.random() * 9, aw: { L: 0, R: 0 }, at: { L: { x: 0, y: 0, z: 0 }, R: { x: 0, y: 0, z: 0 } } });
      r.feet = ['L', 'R'].map((sd, i) => { const f = b['foot' + sd] * 3, t = b['toe' + sd] * 3; return { sd: i ? -1 : 1, nm: sd, th: b['thigh' + sd], ca: b['calf' + sd], ft: b['foot' + sd], to: b['toe' + sd], x: 0, y: 0, z: 0, sw: false, u: 0, s: 0, home: [J[f], J[f + 2]], ah: J[f + 1], toeO: [J[t] - J[f], J[t + 1] - J[f + 1], J[t + 2] - J[f + 2]], armed: true }; });
      st.ropes = BM.ropes(r); st.tent = []; if (d.meta.tents) { const c = {}; BM.CTL.titan.init.call(BM.CTL.titan, Object.assign(Object.create(r), { st: c })); st.tent = c.tent; } if (P.init) P.init(r);
    },
    place(r) { const st = r.st; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; for (const f of r.feet) { const c = cos(r.yaw), s = sin(r.yaw), hx = f.home[0] * r.s, hz = f.home[1] * r.s; f.x = r.x + c * hx + s * hz; f.z = r.z - s * hx + c * hz; f.y = r.gy(f.x, f.z); f.sw = false; f.yw = r.yaw; } for (const t of st.ropes) t.init = false; for (const t of st.tent) t.init = false; },
    die(r, o) { const st = r.st, fx = sin(r.yaw), fz = cos(r.yaw), vx = (o && o.vx) || 0, vz = (o && o.vz) || 0, f = vx * fx + vz * fz; st.dead = true; st.deadT = 0; st.landed = false; st.fallD = P.fallSide || (f > 0.15 ? 1 : -1); st.fallS = Math.random() < 0.5 ? -1 : 1; },
    react(r, part, dx, dz, pow) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c, k = pow * P.reactK; st.pitV = (st.pitV || 0) - lz * 0.5 * k; st.rolV = (st.rolV || 0) - lx * 0.5 * k; if (part === 'head') st.hdV = (st.hdV || 0) - 2 * k; if (part === 'legL' || part === 'legR') st.kneV = (st.kneV || 0) + 0.9 * k; st.jawV = (st.jawV || 0) + 0.8 * k; if (P.react) P.react(r, part, dx, dz, pow); },
    pose(r, dt) {
      const d = r.def, b = d.bi, st = r.st, s = r.s, J = d.J; if (r.first) C.place(r); st.t += dt;
      const DD = st.dead ? (st.deadT += dt) : 0, fallE = st.dead ? smooth(0, 1, DD / P.fallT) : 0, fall = st.dead ? Math.pow(sat(DD / P.fallT), 2.2) : 0; if (st.dead && fall >= 1 && !st.landed) { st.landed = true; if (r.rag) r.rag.hit = 4; } if (st.dead && DD > P.fallT + 6) r.frozen = true;
      const idt = 1 / max(dt, 1e-3), vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt, jump = hyp(r.x - st.lx, r.z - st.lz) > 6; st.lx = r.x; st.lz = r.z; if (jump) C.place(r); const yr = clamp(angd(r.yaw - st.lyaw) * idt, -3, 3); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 4); const sp = jump ? 0 : min(hyp(vx, vz), P.vmax); st.v += (sp - st.v) * min(1, dt * 4); st.vx = jump ? 0 : vx; st.vz = jump ? 0 : vz; const v = st.v;
      // 步伐：兩腳輪流，踩定了就不動；輪到自己、而且離家夠遠才抬
      const f = P.f(v) * (st.fk || 1), duty = P.duty, swT = (1 - duty) / f, stT = duty / f, c = cos(r.yaw), sn = sin(r.yaw); let far = 0; for (const ft of r.feet) { if (ft.sw) { far = 1; continue; } const hx = ft.home[0] * s, hz = ft.home[1] * s; far = max(far, hyp(ft.x - (r.x + c * hx + sn * hz), ft.z - (r.z - sn * hx + c * hz)) / s); }
      const moving = !st.dead && (v > 0.1 || far > P.settle || abs(st.yr) > 0.15); if (moving) st.ph += f * dt; r.ph = st.ph;
      r.feet.forEach((ft, i) => { const q = frac(st.ph - i * 0.5); if (q < duty) ft.armed = true; if (!ft.sw && moving && q >= duty && ft.armed && !ft.hold) { ft.sw = true; ft.armed = false; ft.u = 0; ft.fx = ft.x; ft.fy = ft.y; ft.fz = ft.z; ft.fw = ft.yw; }
        if (ft.sw) { ft.u += dt / swT; const u = min(1, ft.u), rem = (1 - u) * swT, py = r.yaw + st.yr * rem, pc = cos(py), ps = sin(py), hx = ft.home[0] * s, hz = ft.home[1] * s + v * stT * 0.5 * P.stride, tx = r.x + st.vx * rem + pc * hx + ps * hz, tz = r.z + st.vz * rem - ps * hx + pc * hz; ft.yw = ft.fw === undefined ? py : ft.fw + angd(py - ft.fw) * smooth(0, 0.85, u); if (u >= 1) { ft.sw = false; ft.s = 0; ft.x = tx; ft.z = tz; ft.y = r.gy(tx, tz); r.landed.push(ft); r.stepped = i + 1; } else { const e = smooth(0, 1, u); ft.x = lerp(ft.fx, tx, e); ft.z = lerp(ft.fz, tz, e); ft.y = lerp(ft.fy, r.gy(tx, tz), e) + P.lift * s * sin(PI * u); ft.s = u; } } });
      const A = r.act, X = { lean: P.lean * smooth(0, P.leanV, v) + P.hunch, crouch: 0, jaw: 0.08 + 0.05 * sin(st.t * 1.3), headT: r.look, headP: null, armL: null, armR: null, handL: null, handR: null, gripL: null, gripR: null, footL: null, footR: null, tentSpread: 0, fwd: 0, side: 0, lift: 0, rol: 0, pit: 0, twist: 0, chest: 0, maw: 0.05, v, dt };
      if (P.idle && !st.dead) P.idle(r, X, dt); if (A && P.act && !st.dead) P.act(r, A, X); if (st.dead) { X.jaw = 0.5 * fallE; X.lean = 0; X.headP = [0.5 * fallE * st.fallS, -0.3 * fallE]; X.armL = X.armR = X.footL = X.footR = null; if (P.dead) P.dead(r, X, fallE, DD); } else if (st.dizzy || (A && A.k === 'dizzy')) { X.rol += sin(st.t * 2.4) * 0.06; X.pit += sin(st.t * 1.7) * 0.04; }
      // 身體：重心移到踩地的那隻腳、一步一沉、前傾
      const wk = smooth(0.05, 0.8, v), sw = sin(st.ph * 2 * PI) * wk, bob = (-abs(cos(st.ph * 2 * PI)) * P.bob + P.bob * 0.5) * s * wk; st.pit = spr(st, 'pit', 0, 8, 3, dt); st.rol = spr(st, 'rol', 0, 8, 3, dt); st.kne = spr(st, 'kne', 0, 14, 5, dt);
      const gy0 = r.gy(r.x, r.z); r.y = gy0; const by = gy0 + bob + X.lift * s - (X.crouch + max(0, st.kne) * 0.12 * P.hip) * s, pit = X.lean + st.pit + X.pit, rol = sw * 0.035 + st.rol + X.rol - st.yr * v * 0.01, bn = st.landed ? Math.exp(-(DD - P.fallT) * 5) * sin((DD - P.fallT) * 13) * 0.05 : 0;
      const fd = st.fallD || -1, tilt = (fall * 1.5 - bn) * fd; eul(F1, 0, r.yaw, st.dead ? tilt : pit, st.dead ? 0.1 * fallE * st.fallS : rol); const swx = sw * P.sway * s + X.side * s, ox = c * swx + sn * X.fwd * s, oz = -sn * swx + c * X.fwd * s, piv = P.hip * s, pz0 = (fd < 0 ? P.back : P.front) * s;
      const wpt = st.dead ? (x, y, z, o) => { const lx = x * s, ly = y * s, lz = z * s - pz0; o[0] = r.x + sn * pz0 + F1[0] * lx + F1[1] * ly + F1[2] * lz; o[1] = gy0 + F1[3] * lx + F1[4] * ly + F1[5] * lz; o[2] = r.z + c * pz0 + F1[6] * lx + F1[7] * ly + F1[8] * lz; return o; } : (x, y, z, o) => { const lx = x * s, ly = y * s - piv, lz = z * s; o[0] = r.x + ox + F1[0] * lx + F1[1] * ly + F1[2] * lz; o[1] = by + piv + F1[3] * lx + F1[4] * ly + F1[5] * lz; o[2] = r.z + oz + F1[6] * lx + F1[7] * ly + F1[8] * lz; return o; };
      st.jaw = spr(st, 'jaw', X.jaw, 40, 9, dt); st.hd = spr(st, 'hd', 0, 20, 6, dt); X.wpt = wpt; X.sw = sw; X.wk = wk; X.dead = st.dead ? fallE : 0;
      const chain = {}, done = (...L) => { for (const i of L) if (i !== undefined) r.done[i] = 1; };
      // 腳
      for (const ft of r.feet) chain[ft.th] = () => {
        if (st.dead) { const q = fallE; r.rot(ft.th, ft.sd * 0.15 * q, -0.75 * q * (fd < 0 ? 1 : -0.3), ft.sd * 0.22 * q); r.fk(ft.th); r.rot(ft.ca, 0, (fd < 0 ? 1.25 : 0.6) * q, 0); r.fk(ft.ca); r.rot(ft.ft, 0, -0.35 * q, 0); r.fk(ft.ft); r.rot(ft.to, 0, 0.2 * q, 0); r.fk(ft.to); done(ft.th, ft.ca, ft.ft, ft.to); return; }
        r.inheritRaw(ft.th); const FT = X['foot' + ft.nm]; let fx = ft.x, fy = ft.y, fz = ft.z, fa = clamp(angd((ft.yw === undefined ? r.yaw : ft.yw) - r.yaw), -0.7, 0.7); /* 踩定的腳朝原來的方向，最多跟身體差 40 度 */ if (FT) { const w = FT.w === undefined ? 1 : FT.w; fa *= 1 - w; fx = lerp(fx, FT.x, w); fy = lerp(fy, FT.y, w); fz = lerp(fz, FT.z, w); }
        const u = ft.sw ? ft.s : 0, ay = fy + ft.ah * s, kx = ft.sd * P.kneeOut, sF = sin(r.yaw + fa), cF = cos(r.yaw + fa), sK = sin(r.yaw + fa * 0.5), cK = cos(r.yaw + fa * 0.5); r.ik2(ft.th, ft.ca, ft.ft, fx, ay, fz, sK + cK * kx, 0, cK - sK * kx); const tp = u ? sin(PI * u) * 0.5 - (u > 0.7 ? (u - 0.7) * 1.2 : 0) : 0, to = ft.toeO, tl = hyp(to[1], to[2]) * s, ex = fx + sF * cos(tp) * tl + cF * to[0] * s, ez = fz + cF * cos(tp) * tl - sF * to[0] * s, ey = ay + to[1] * s - sin(tp) * tl * 0.6; r.aimAt(ft.ft, ft.to, ex, ey, ez); r.inheritRaw(ft.to); r.aim(ft.to, ex + sF * 0.4 * s, ey - 0.02 * s, ez + cF * 0.4 * s); done(ft.th, ft.ca, ft.ft, ft.to);
      };
      // 手：平常跟著步伐擺；X.armL／armR 有東西時從原本的姿勢移過去（w 0～1），放開時慢慢回來
      for (const sd of ['L', 'R']) { const cl = b['clav' + sd], ar = b['arm' + sd], fo = b['fore' + sd], ha = b['hand' + sd], gp = b['grip' + sd], k = sd === 'L' ? 1 : -1, g = ARM[sd]; if (ar === undefined) continue; chain[cl === undefined ? ar : cl] = () => {
        if (st.dead) { const q = fallE; if (cl !== undefined) { r.rot(cl, 0, 0, 0); r.fk(cl); } r.rot(ar, k * 0.3 * q, lerp(g.pit, -0.5 * fd, q), k * lerp(g.out, 0.9, q)); r.fk(ar); r.rot(fo, 0, lerp(g.el, -0.5, q), 0); r.fk(fo); if (ha !== undefined) { r.rot(ha, 0, 0.3 * q, 0); r.fk(ha); } if (gp !== undefined) { r.rot(gp, 0, 0.5, 0); r.fk(gp); } done(cl, ar, fo, ha, gp); return; }
        if (cl !== undefined) { r.rot(cl, 0, 0, k * g.sh * sw); r.fk(cl); } const T = X['arm' + sd], a = st.at[sd], want = T ? (T.w === undefined ? 1 : T.w) : 0; st.aw[sd] += clamp(want - st.aw[sd], -dt * 3.5, dt * 7); if (T) { a.x = T.x; a.y = T.y; a.z = T.z; a.pole = T.pole || null; } const w = smooth(0, 1, st.aw[sd]);
        r.rot(ar, k * g.yaw, g.pit - sw * k * g.swing, k * g.out); r.fk(ar); r.rot(fo, 0, g.el - g.swing * 0.4 * max(0, sw * k) - 0.05 * sin(st.t * 0.8 + k), 0); r.fk(fo); r.inheritRaw(ha);
        if (w > 0.002) { const p = r.p, H = ha * 3, S = ar * 3, E = fo * 3, hx = p[H], hy = p[H + 1], hz = p[H + 2]; let ex = p[E] - (p[S] + hx) / 2, ey = p[E + 1] - (p[S + 1] + hy) / 2, ez = p[E + 2] - (p[S + 2] + hz) / 2; const el = hyp(ex, ey, ez) || 1, q = a.pole || [k * 0.5, -0.4, -0.6], qx = c * q[0] + sn * q[2], qz = -sn * q[0] + c * q[2]; ex = lerp(ex / el, qx, w); ey = lerp(ey / el, q[1], w); ez = lerp(ez / el, qz, w); r.rot(ar, 0, 0, 0); r.fk(ar); r.ik2(ar, fo, ha, lerp(hx, a.x, w), lerp(hy, a.y, w), lerp(hz, a.z, w), ex, ey, ez); }
        const hq = X['hand' + sd]; if (ha !== undefined) { r.rot(ha, hq ? hq[0] : 0, hq ? hq[1] : g.hand, hq ? hq[2] : 0); r.fk(ha); } if (gp !== undefined) { const gq = X['grip' + sd]; r.rot(gp, 0, gq === null || gq === undefined ? g.grip + w * 0.35 + 0.06 * sin(st.t + k) : gq, 0); r.fk(gp); } done(cl, ar, fo, ha, gp); }; }
      // 頭：看著目標
      if (b.neck !== undefined) chain[b.neck] = () => { const ne = b.neck, he = b.head, ja = b.jaw; r.inherit(ne); let ty = 0, tp = 0.1; const T = X.headT; if (T) { const lx = T.x - r.p[ne * 3], ly = T.y - r.p[ne * 3 + 1], lz = T.z - r.p[ne * 3 + 2], bx = lx * c - lz * sn, bz = lx * sn + lz * c; ty = clamp(atan2(bx, bz), -P.neckY, P.neckY); tp = clamp(-atan2(ly, hyp(bx, bz)) - 0.1, P.neckP[0], P.neckP[1]); } if (X.headP) { const w = X.headP[2] === undefined ? 1 : X.headP[2]; ty = lerp(ty, X.headP[0], w); tp = lerp(tp, X.headP[1], w); } st.hy = spr(st, 'hy', ty, P.headK, P.headD, dt); st.hp = spr(st, 'hp', tp, P.headK, P.headD, dt); const pc = X.lean + (X.chest || 0); /* 身體前傾時頭往回抬，眼睛還是看著前面 */ r.rot(ne, st.hy * 0.4, st.hp * 0.4 + st.hd * 0.3 - pc * 0.35, 0); r.fk(ne); r.rot(he, st.hy * 0.6, st.hp * 0.6 - pc * 0.25, sin(st.t * 0.6) * 0.05); r.fk(he); done(ne, he); if (ja !== undefined) { r.rot(ja, 0.03 * sin(st.t * 0.9), st.jaw, 0); r.fk(ja); done(ja); } };
      for (const T of st.ropes) chain[T.ids[0]] = () => BM.rope(r, T, dt);
      st.tent.forEach((T, ti) => { if (st.dead) { T.goal = null; T.limp = min(1, T.limp + dt * 1.5); } chain[T.ids[0]] = () => BM.CTL.titan.tent(r, T, ti, dt, X, wpt); });
      r.loc.fill(0); if (P.extra) P.extra(r, X, dt, chain, b);
      r.pass(i => { const w = wpt(J[i * 3], J[i * 3 + 1], J[i * 3 + 2], AXL); for (let q = 0; q < 9; q++) r.R[i * 9 + q] = F1[q]; r.p[i * 3] = w[0]; r.p[i * 3 + 1] = w[1]; r.p[i * 3 + 2] = w[2]; const l = r.loc, a1 = b.spine * 3, a2 = b.spine1 * 3, a3 = b.spine2 * 3; l[a1 + 1] += X.lean * 0.3; l[a2 + 1] += -X.lean * 0.15 + X.chest * 0.4; l[a3 + 1] += X.lean * 0.35 + X.chest * 0.6; l[a1] += X.twist * 0.25; l[a2] += -sw * 0.04 + X.twist * 0.35; l[a3] += sw * 0.05 + X.twist * 0.4; }, chain);
      if (b.spine1 !== undefined) r.sc[b.spine1] = 1 + sin(st.t * P.breath) * 0.012; if (P.late) P.late(r, X, dt, b);
    }
  };
  return C;
};
/* ---------- 整隻倒下（四隻腳、很多腳、身體很長的用） ----------
   從死掉那一刻的姿勢開始，先軟腳往下沉，再往旁邊倒，躺在地上不會穿過去。
   o：T 倒下幾秒、w 身體半寬（躺平後中心離地多高）、A 轉幾弧度（預設 1.45；0＝不翻，只是整隻垮下來）、side 固定往哪一邊、sink 先往下沉多少（公尺）、
      limp(骨頭名字, 骨頭編號) → [yaw, pit, rol]（軟掉時每根骨頭另外彎多少，左右要自己分）、rad(骨頭編號) 每根骨頭多粗（預設照 meta.caps）、late(r, k, dt) */
BM.topple = function (ctl, o) {
  o = Object.assign({ T: 1.8, w: 1.2, A: 1.45, sink: 0.4 }, o); const pose0 = ctl.pose, M1 = new Float64Array(9), M2 = new Float64Array(9), M3 = new Float64Array(9), { mul, axang } = BM.m;
  ctl.die = function (r, v) {
    const st = r.st, d = r.def, nb = r.nb, c = cos(r.yaw), s = sin(r.yaw), vx = (v && v.vx) || 0, vz = (v && v.vz) || 0, side = o.side || ((vx * c - vz * s) >= 0 ? 1 : -1); st.dead = true; st.deadT = 0; st.landed = false; const D = st.fall = { p: Float64Array.from(r.p), L: new Float64Array(nb * 9), O: new Float64Array(nb * 3), E: new Float64Array(nb * 3), side, c, s, y0: 0, rd: d.fallR };
    if (!D.rd) { const Q = D.rd = d.fallR = new Float64Array(nb).fill(0.12); for (const q of d.meta.caps || []) { const a = d.bi[q[0]], b2 = d.bi[q[1]]; if (a !== undefined) Q[a] = max(Q[a], q[2] * 0.85); if (b2 !== undefined) Q[b2] = max(Q[b2], q[2] * 0.75); } if (o.rad) for (let i = 0; i < nb; i++) { const q = o.rad(i, d.bones[i]); if (q !== undefined) Q[i] = q; } }
    for (let i = 0; i < nb; i++) { const q = d.par[i], R = r.R; if (q >= 0) { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) D.L[i * 9 + a * 3 + b] = R[q * 9 + a] * R[i * 9 + b] + R[q * 9 + 3 + a] * R[i * 9 + 3 + b] + R[q * 9 + 6 + a] * R[i * 9 + 6 + b]; const x = r.p[i * 3] - r.p[q * 3], y = r.p[i * 3 + 1] - r.p[q * 3 + 1], z = r.p[i * 3 + 2] - r.p[q * 3 + 2]; for (let a = 0; a < 3; a++) D.O[i * 3 + a] = R[q * 9 + a] * x + R[q * 9 + 3 + a] * y + R[q * 9 + 6 + a] * z; } else for (let a = 0; a < 9; a++) D.L[i * 9 + a] = R[i * 9 + a]; const e = o.limp && o.limp(d.bones[i], i, side); if (e) { D.E[i * 3] = e[0]; D.E[i * 3 + 1] = e[1]; D.E[i * 3 + 2] = e[2]; } }
  };
  ctl.pose = function (r, dt, sp) {
    const st = r.st; if (!st.dead) return pose0.call(this, r, dt, sp); const D = st.fall, d = r.def, nb = r.nb, DD = st.deadT += dt, T = o.T, kn = smooth(0, 1, DD / (T * 0.55)), t1 = sat((DD - T * 0.2) / (T * 0.8)), fa = t1 * t1 * (1.6 - 0.6 * t1); if (t1 >= 1 && !st.landed) { st.landed = true; if (r.rag) r.rag.hit = 4; } const bn = st.landed ? Math.exp(-(DD - T) * 6) * sin((DD - T) * 16) * 0.035 : 0, a = o.A * (fa - bn) * D.side;
    axang(M1, 0, D.s, 0, D.c, -a); // 往左邊倒＝繞著前進方向轉
    const rx = D.p[0], ry = D.p[1], rz = D.p[2], g0 = r.gy(rx, rz), px = rx + D.c * D.side * o.w * r.s, pz = rz - D.s * D.side * o.w * r.s, k0 = o.A ? 1 : 0, dx = rx - px, dy = ry - g0 - o.sink * kn * r.s, dz = rz - pz, P1 = r.p, R1 = r.R;
    P1[0] = px + M1[0] * dx + M1[1] * dy + M1[2] * dz; P1[1] = g0 + M1[3] * dx + M1[4] * dy + M1[5] * dz; P1[2] = pz + M1[6] * dx + M1[7] * dy + M1[8] * dz; if (!k0) { P1[0] = rx; P1[1] = max(g0 + o.w * r.s, ry - (ry - g0 - o.w * r.s) * fa); P1[2] = rz; }
    let low = 0; for (let i = 0; i < nb; i++) { const q = d.par[i]; if (q < 0) { mul(R1, i * 9, M1, 0, D.L, i * 9); if (i) { for (let b = 0; b < 3; b++) P1[i * 3 + b] = P1[b]; } } else { mul(M2, 0, R1, q * 9, D.L, i * 9); const E = D.E, z = i * 3; if (E[z] || E[z + 1] || E[z + 2]) { eul(M3, 0, E[z] * kn, E[z + 1] * kn, E[z + 2] * kn); mul(R1, i * 9, M2, 0, M3, 0); } else for (let b = 0; b < 9; b++) R1[i * 9 + b] = M2[b]; const m = q * 9, ox = D.O[z], oy = D.O[z + 1], oz = D.O[z + 2]; P1[z] = P1[q * 3] + R1[m] * ox + R1[m + 1] * oy + R1[m + 2] * oz; P1[z + 1] = P1[q * 3 + 1] + R1[m + 3] * ox + R1[m + 4] * oy + R1[m + 5] * oz; P1[z + 2] = P1[q * 3 + 2] + R1[m + 6] * ox + R1[m + 7] * oy + R1[m + 8] * oz; const g = r.gy(P1[z], P1[z + 2]) + D.rd[i] * r.s * 0.8; if (P1[z + 1] < g) P1[z + 1] = g; } }
    void low; for (const T2 of st.ropes || []) BM.rope(r, T2, dt); if (o.late) o.late(r, fa, dt); if (DD > T + 6) r.frozen = true; return true;
  };
  return ctl;
};
/* 給 late 用：把一根骨頭（和它底下全部的骨頭）重新接好 */
BM.redo = function (r, i, fn) { const par = r.def.par, nb = r.nb, hit = new Uint8Array(nb); hit[i] = 1; if (fn) fn(i); for (let k = i + 1; k < nb; k++) if (par[k] >= 0 && hit[par[k]]) { hit[k] = 1; r.inherit(k); } };
/* 身體座標（左, 上, 前）→ 世界座標 */
BM.local = (r, x, y, z) => { const c = cos(r.yaw), s = sin(r.yaw), k = r.s; return { x: r.x + (c * x + s * z) * k, y: r.y + y * k, z: r.z + (-s * x + c * z) * k }; };
})();
