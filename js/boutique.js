'use strict';
/* 服飾店：店裡細緻的擺設（掛著衣服的吊衣桿、圓形衣架、模特兒、試衣間、立鏡、折好的衣服、鞋牆、帽子展示桌、櫃台）、
   試穿與購買（款式、上衣／褲子／鞋子顏色、帽子、眼鏡），買過的放在衣櫃裡可以隨時換回來。
   cityb.js 的 furnish() 遇到服飾店呼叫 G.boutique.furnish(ctx)；跟店員買東西的選單包住 G.roomMenu；試穿時的鏡頭由 main.js 的 updateCamera 問 G.boutique.cam()。 */
(function () {
const BQ = G.boutique = {};
const V3 = THREE.Vector3;

/* ===================== 幾何：做好的 THREE 幾何體倒進 cityb 的 Batch（頂點色＋粗糙度、金屬度） ===================== */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(1, 1, 1), _p = new V3(), _ax = new V3(0, 1, 0);
const mat4 = (x, y, z, yaw, rx, rz, sc) => { _q.setFromEuler(new THREE.Euler(rx || 0, yaw || 0, rz || 0, 'YXZ')); _p.set(x, y, z); return new THREE.Matrix4().compose(_p, _q, sc ? new V3(sc, sc, sc) : _s); };
function pour(bt, geo, m, col, pbr) {
  bt.pbr(pbr ? pbr[0] : 0.85, pbr ? pbr[1] || 0 : 0, pbr ? pbr[2] || 0 : 0);
  let g = geo; if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color ? g.attributes.color.array : null, e = m.elements, nm = _n3.getNormalMatrix(m).elements, base = Batch.rgb(col);
  const vp = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], vn = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; // 重複用的暫存（Batch 會把數字抄走）
  for (let i = 0, n = P.length / 3; i < n; i += 3) {
    for (let k = 0; k < 3; k++) {
      const j = (i + k) * 3, x = P[j], y = P[j + 1], z = P[j + 2], a = N[j], b = N[j + 1], d = N[j + 2], p = vp[k], q = vn[k];
      p[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = nm[0] * a + nm[3] * b + nm[6] * d, ny = nm[1] * a + nm[4] * b + nm[7] * d, nz = nm[2] * a + nm[5] * b + nm[8] * d, l = Math.hypot(nx, ny, nz) || 1; q[0] = nx / l; q[1] = ny / l; q[2] = nz / l;
    }
    let cc = base; if (C) { const k = (C[i * 3] + C[i * 3 + 3] + C[i * 3 + 6]) / 3; if (k !== 1) cc = [base[0] * k, base[1] * k, base[2] * k]; }
    bt.tri(vp[0], vp[1], vp[2], vn[0], vn[1], vn[2], cc);
  }
  if (g !== geo) g.dispose();
}
const _n3 = new THREE.Matrix3();
/* 參數曲面（帶亮度頂點色） */
function grid(nu, nv, fn, col) {
  const pos = [], cl = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv); pos.push(p[0], p[1], p[2]); const c = col ? col(i / nu, j / nv) : 1; cl.push(c, c, c); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const tube = (pts, r, seg, closed, rs) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], p[1], p[2])), !!closed), seg || 16, r, rs || 6, !!closed);
const extr = (shape, depth, bev, cs) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: cs || 3 }); g.translate(0, 0, -depth / 2); return g; };
function rrShape(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
const mirrorPts = half => half.concat(half.slice().reverse().map(p => [-p[0], p[1]]));
function outline(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return s; }
/* ---------- 範本（只做一次） ---------- */
const TPL = {};
function flat(g) { if (!g || !g.isBufferGeometry) { if (g && typeof g === 'object') for (const k in g) g[k] = flat(g[k]); return g; } const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.normal) n.computeVertexNormals(); if (n !== g) g.dispose(); return n; }
function tpl(k, mk) { return TPL[k] || (TPL[k] = flat(mk())); } // 範本先轉成不共用頂點的形式，倒進 Batch 時不用每次轉
/* 衣服輪廓（正面，衣架鉤子在原點，往下是 -y），擠出一點厚度、邊緣圓的 */
const CLOTH = {
  tee: () => outline(mirrorPts([[0, -0.07], [0.07, -0.035], [0.2, -0.075], [0.31, -0.17], [0.26, -0.25], [0.19, -0.2], [0.2, -0.66], [0.06, -0.675]])),
  long: () => outline(mirrorPts([[0, -0.07], [0.07, -0.035], [0.2, -0.075], [0.26, -0.15], [0.29, -0.62], [0.22, -0.635], [0.2, -0.3], [0.2, -0.68], [0.06, -0.69]])),
  tank: () => outline(mirrorPts([[0, -0.12], [0.06, -0.1], [0.08, -0.03], [0.11, -0.03], [0.13, -0.16], [0.18, -0.24], [0.19, -0.62], [0.05, -0.63]])),
  dress: () => outline(mirrorPts([[0, -0.1], [0.06, -0.08], [0.08, -0.03], [0.11, -0.03], [0.13, -0.17], [0.16, -0.24], [0.14, -0.42], [0.32, -0.95], [0.08, -0.97]])),
  pants: () => outline(mirrorPts([[0, -0.05], [0.18, -0.05], [0.2, -0.22], [0.2, -0.95], [0.06, -0.95], [0.02, -0.3]])),
  jacket: () => outline(mirrorPts([[0, -0.15], [0.05, -0.04], [0.21, -0.075], [0.27, -0.15], [0.3, -0.64], [0.23, -0.655], [0.21, -0.3], [0.22, -0.72], [0.04, -0.73]])),
};
function clothGeo(kind) { return tpl('c_' + kind, () => extr(CLOTH[kind](), 0.03, 0, 1)); }
function hangerGeo() { // 黑色衣架：拱起的肩桿＋鉤子
  return tpl('hanger', () => { const bar = tube([[-0.2, -0.065, 0], [-0.1, -0.035, 0], [0, -0.022, 0], [0.1, -0.035, 0], [0.2, -0.065, 0]], 0.007, 6, false, 3);
    const hook = tube([[0, -0.022, 0], [0, 0.02, 0], [0.012, 0.045, 0], [0.032, 0.05, 0], [0.04, 0.035, 0], [0.034, 0.018, 0]], 0.0035, 6, false, 3); return { bar, hook }; });
}
function mannequinGeo() { // 模特兒：車床旋轉的身體（橢圓斷面）、頭、手臂、腿、支架
  return tpl('mq', () => {
    const prof = [[0.001, 0.78], [0.12, 0.8], [0.165, 0.9], [0.17, 0.98], [0.135, 1.08], [0.13, 1.14], [0.15, 1.22], [0.17, 1.3], [0.175, 1.36], [0.16, 1.42], [0.1, 1.46], [0.05, 1.48], [0.045, 1.53], [0.001, 1.54]].map(p => new THREE.Vector2(p[0], p[1]));
    const torso = new THREE.LatheGeometry(prof, 22); torso.scale(1, 1, 0.66);
    const head = new THREE.SphereGeometry(1, 16, 11); head.scale(0.085, 0.112, 0.097); head.translate(0, 1.64, 0.008);
    const arm = s => tube([[s * 0.165, 1.41, 0], [s * 0.21, 1.33, -0.01], [s * 0.235, 1.16, 0.0], [s * 0.245, 1.02, 0.04], [s * 0.25, 0.88, 0.05]], 0.034, 12, false, 8);
    const leg = s => tube([[s * 0.085, 0.86, 0], [s * 0.09, 0.62, 0.01], [s * 0.088, 0.4, -0.01], [s * 0.09, 0.12, 0], [s * 0.09, 0.05, 0.05]], 0.058, 12, false, 9);
    const legT = s => { const g = leg(s), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 0.62 + 0.38 * Math.min(1, Math.max(0, (y - 0.1) / 0.7)); const cx = s * 0.088; p.setX(i, cx + (p.getX(i) - cx) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
    return { torso, head, armL: arm(1), armR: arm(-1), legL: legT(1), legR: legT(-1), rod: new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8).translate(0, 0.21, -0.06), base: new THREE.CylinderGeometry(0.2, 0.22, 0.025, 28).translate(0, 0.012, -0.03) };
  });
}
function shoeGeo() { // 一隻球鞋：側面輪廓擠出（鞋身）＋白色鞋底
  return tpl('shoe', () => {
    const up = outline([[-0.13, 0.025], [0.125, 0.025], [0.135, 0.05], [0.1, 0.075], [0.03, 0.09], [-0.04, 0.1], [-0.1, 0.11], [-0.135, 0.09]]);
    const body = extr(up, 0.075, 0.008, 2); body.rotateY(Math.PI / 2);
    const so = outline([[-0.135, 0], [0.13, 0], [0.142, 0.02], [0.13, 0.032], [-0.135, 0.032], [-0.145, 0.015]]); const sole = extr(so, 0.088, 0, 2); sole.rotateY(Math.PI / 2);
    return { body, sole };
  });
}
function foldGeo() { return tpl('fold', () => { const g = extr(rrShape(0.3, 0.24, 0.03), 0.042, 0.008, 2); g.rotateX(Math.PI / 2); return g; }); } // 折好的衣服（一件）
function capGeoS() { // 展示用的棒球帽（簡化的頭型）
  return tpl('capS', () => {
    const dome = new THREE.SphereGeometry(0.095, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.78, 1.08);
    const br = new THREE.Shape(); br.moveTo(-0.085, 0); br.quadraticCurveTo(0, 0.17, 0.085, 0); br.quadraticCurveTo(0, 0.05, -0.085, 0); const brim = extr(br, 0.008, 0.003, 8); brim.rotateX(-Math.PI / 2); brim.translate(0, 0.002, 0.07);
    return { dome, brim };
  });
}
function curtainGeo(w, h) { return tpl('cur_' + w.toFixed(2) + '_' + h.toFixed(2), () => grid(36, 6, (u, v) => [-w / 2 + w * u, h * v, 0.035 * Math.sin(u * Math.PI * 2 * w / 0.16) + 0.01 * Math.sin(v * 9)], (u) => 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * w / 0.16)))); }
function frameGeo(w, h, r) { return tpl('fr_' + w + '_' + h, () => { const pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pts.push([Math.sign(c) * Math.pow(Math.abs(c), 0.18) * w / 2, Math.sign(s) * Math.pow(Math.abs(s), 0.18) * h / 2, 0]); } return tube(pts, r, 48, true, 5); }); }
function bagGeo() { return tpl('bag', () => { const body = extr(rrShape(0.26, 0.32, 0.01), 0.1, 0.004, 3); body.translate(0, 0.16, 0); const h = tube([[-0.06, 0.32, 0], [-0.05, 0.4, 0], [0, 0.43, 0], [0.05, 0.4, 0], [0.06, 0.32, 0]], 0.004, 12, false, 4); return { body, h }; }); }

/* ===================== 店面擺設 ===================== */
const PAL = [0xc0392b, 0x2c4f8a, 0xf0f0f0, 0x1c1c1e, 0xe8b923, 0x2e7d32, 0xf08fb0, 0x8a8f98, 0x7d3c98, 0x9c8a66, 0x26364f, 0xe67e22, 0x5b7fa8, 0x6b2a2a];
BQ.furnish = function (c) {
  const { f, u0, u1, ib, i0, uc, rnd } = c, W2 = u1 - u0, D = i0 - ib;
  const fit = W2 >= 3.4 ? { ua: u0 + 0.12, ub: u0 + 1.22 } : null; // 試衣間在左後角
  const cA = fit ? fit.ub + 0.25 : u0 + 0.6, cB = Math.min(u1 - 0.3, cA + 1.5); // 櫃台在後面
  const spot = [Math.min(u1 - 0.9, Math.max(u0 + 0.9, (cA + cB) / 2)), ib + 1.95]; // 試穿站的位置（櫃台前面）
  const kp = [(cA + cB) / 2, ib + 0.45];
  if (!c.coll) return kp; // 建區塊時只要知道店員站哪裡
  const det = c.det, glow = c.glow, rm = c.coll, P = (u, o) => f.P(u, o);
  det.setM(null); glow.setM(null);
  const eu = (() => { const a = P(0, 0), b = P(1, 0); return [b[0] - a[0], b[1] - a[1]]; })(), eo = (() => { const a = P(0, 0), b = P(0, 1); return [b[0] - a[0], b[1] - a[1]]; })();
  const yawTo = d => Math.atan2(d[0], d[1]), yF = yawTo(eo), yB = yawTo([-eo[0], -eo[1]]), yL = yawTo([-eu[0], -eu[1]]), yR = yawTo(eu); // 面向門口、後牆、左牆、右牆
  const M = (u, y, o, yaw, rx, rz, s) => { const p = P(u, o); return mat4(p[0], y, p[1], yaw, rx, rz, s); };
  const coll = (ua, oa, ub, ob, h) => { const a = P(ua, oa), b = P(ub, oa), d = P(ub, ob), e = P(ua, ob); G.world.addPoly([a[0], a[1], e[0], e[1], d[0], d[1], b[0], b[1]], h, rm); };
  const R = s => rnd(300 + s), pk = s => PAL[Math.floor(R(s) * PAL.length) % PAL.length];
  const CHROME = [0.22, 0.9], WOOD = [0.6, 0], FAB = [0.92, 0], PLAS = [0.45, 0];
  // ---- 地毯、天花板軌道燈 ----
  { const g = tpl('rug', () => extr(rrShape(1.6, 2.4, 0.25), 0.012, 0.004, 6)); const gi = tpl('rugIn', () => extr(rrShape(1.35, 2.15, 0.2), 0.014, 0.003, 6)); const mo = (ib + i0) / 2 + 0.6;
    pour(det, g, M(uc, 0.14, mo, yF, -Math.PI / 2), 0x6a2a3a, FAB); pour(det, gi, M(uc, 0.146, mo, yF, -Math.PI / 2), 0xd8c8b0, FAB);
    for (const tu of [uc - W2 * 0.22, uc + W2 * 0.22]) { const tr = tpl('track', () => new THREE.BoxGeometry(0.04, 0.03, 1)); pour(det, tr, new THREE.Matrix4().multiplyMatrices(M(tu, 3.37, (ib + i0) / 2, yF), new THREE.Matrix4().makeScale(1, 1, D - 1.2)), 0x2a2a2c, PLAS);
      for (let o = ib + 1.0; o < i0 - 0.8; o += 1.3) { const sp = tpl('spot', () => { const g = new THREE.CylinderGeometry(0.045, 0.035, 0.12, 14); g.rotateX(0.5); return g; }); pour(det, sp, M(tu, 3.3, o, yF), 0x1c1c1e, PLAS); const lens = tpl('lens', () => { const g = new THREE.CircleGeometry(0.03, 12); g.rotateX(Math.PI / 2 + 0.5); return g; }); pour(glow, lens, M(tu, 3.25, o + 0.03, yF), 0xfff2d0, [0.5, 0, 1]); } }
  }
  // ---- 後面的櫃台：圓角木檯面、收銀機、刷卡機、購物袋 ----
  { const w = cB - cA, cu = (cA + cB) / 2, co = ib + 1.0;
    const body = tpl('cbody_' + w.toFixed(2), () => extr(rrShape(w, 0.5, 0.06), 0.9, 0.01, 4)); pour(det, body, M(cu, 0.6, co, yF, Math.PI / 2), 0xf2efe8, WOOD);
    const top = tpl('ctop_' + w.toFixed(2), () => extr(rrShape(w + 0.08, 0.58, 0.08), 0.04, 0.012, 6)); pour(det, top, M(cu, 1.07, co, yF, Math.PI / 2), 0x8a5a34, WOOD);
    const band = tpl('cband_' + w.toFixed(2), () => new THREE.BoxGeometry(w - 0.1, 0.06, 0.012)); pour(glow, band, M(cu, 0.95, co + 0.256, yF), 0xffd9a0, [0.5, 0, 0.8]);
    const reg = tpl('reg', () => extr(rrShape(0.32, 0.12, 0.02), 0.26, 0.008, 4)); pour(det, reg, M(cB - 0.35, 1.15, co, yF, Math.PI / 2), 0x2a2a2c, PLAS);
    const scr = tpl('scr', () => extr(rrShape(0.26, 0.18, 0.015), 0.02, 0.004, 4)); pour(det, scr, M(cB - 0.35, 1.32, co - 0.04, yB, -0.25), 0x1a1a1a, PLAS); pour(glow, tpl('scrG', () => new THREE.PlaneGeometry(0.22, 0.14)), M(cB - 0.35, 1.32, co - 0.026, yB, -0.25), 0x8fd0ff, [0.4, 0, 0.9]);
    const bg = bagGeo(); for (let k = 0; k < 3; k++) { const m = M(cA + 0.25 + k * 0.08, 1.09, co + 0.02 * k, yF + 0.2 * k); pour(det, bg.body, m, [0xd8c098, 0xf4f0e8, 0x1c1c1e][k], FAB); pour(det, bg.h, m, 0x3a2a1a, FAB); }
    coll(cA - 0.05, co - 0.3, cB + 0.05, co + 0.3, 1.1);
    // 後牆上的店招（發光燈箱）＋兩幅時裝海報
    pour(glow, tpl('signb', () => extr(rrShape(1.4, 0.32, 0.05), 0.04, 0.01, 4)), M(cu, 2.55, ib + 0.13, yF), 0xfff3e0, [0.5, 0, 0.7]);
    for (let k = 0; k < 4; k++) pour(det, tpl('signl', () => new THREE.BoxGeometry(0.18, 0.05, 0.01)), M(cu - 0.45 + k * 0.3, 2.55, ib + 0.17, yF), [0x2a2a2c, 0xc0392b, 0x2a2a2c, 0xc0392b][k], PLAS);
  }
  // ---- 試衣間（左後角）：金屬框、木隔板、波浪布簾、凳子、掛鉤、小鏡子 ----
  if (fit) {
    const ua = fit.ua, ub = fit.ub, oa = ib + 0.12, ob = ib + 1.35, wu = ub - ua, cu = (ua + ub) / 2;
    const post = tpl('post', () => new THREE.BoxGeometry(0.05, 2.3, 0.05).translate(0, 1.15, 0));
    for (const [u, o] of [[ua, ob], [ub, ob], [ub, oa]]) pour(det, post, M(u, 0.14, o, yF), 0x2a2a2c, CHROME);
    pour(det, tpl('panelS', () => new THREE.BoxGeometry(0.03, 2.1, 1.2)), M(ub, 1.25, (oa + ob) / 2, yF), 0xe8dcc8, WOOD);
    pour(det, tpl('rail_' + wu.toFixed(2), () => { const g = new THREE.CylinderGeometry(0.012, 0.012, wu, 8); g.rotateZ(Math.PI / 2); return g; }), M(cu, 2.38, ob, yF), 0x9aa0a6, CHROME);
    pour(det, curtainGeo(wu * 0.62, 1.95), M(ua + wu * 0.31 + 0.02, 0.38, ob, yF), 0x6a1e2a, FAB); // 布簾拉開一半
    pour(det, curtainGeo(wu * 0.25, 1.95), M(ub - wu * 0.14, 0.38, ob, yF), 0x6a1e2a, FAB);
    pour(det, tpl('stool', () => new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20).translate(0, 0.45, 0)), M(cu, 0.14, oa + 0.4, yF), 0xc9a27a, WOOD);
    pour(det, tpl('stoolL', () => new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8).translate(0, 0.225, 0)), M(cu, 0.14, oa + 0.4, yF), 0x3a3a3c, CHROME);
    pour(det, frameGeo(0.42, 1.2, 0.018), M(cu, 1.35, oa + 0.02, yF), 0x2a2a2c, CHROME); pour(det, tpl('mirS', () => new THREE.PlaneGeometry(0.4, 1.18)), M(cu, 1.35, oa + 0.03, yF), 0xd8e4ec, [0.05, 0.95]);
    pour(glow, tpl('fitSign', () => extr(rrShape(0.5, 0.14, 0.03), 0.02, 0.005, 4)), M(cu, 2.5, ob + 0.02, yF), 0xfff0c0, [0.5, 0, 0.8]);
    coll(ub - 0.04, oa, ub + 0.04, ob, 2.2); coll(ua, ob - 0.03, ua + wu * 0.66, ob + 0.03, 2.2);
  }
  // ---- 立鏡（試穿站旁邊，斜斜對著人） ----
  { const mu = Math.min(u1 - 0.35, spot[0] + 0.95), mo = spot[1] - 0.35, yaw = yawTo([(P(spot[0], spot[1])[0] - P(mu, mo)[0]), (P(spot[0], spot[1])[1] - P(mu, mo)[1])]);
    pour(det, frameGeo(0.58, 1.68, 0.03), M(mu, 1.0, mo, yaw), 0xc8a050, [0.3, 0.8]); pour(det, tpl('mirB', () => new THREE.PlaneGeometry(0.56, 1.66)), M(mu, 1.0, mo, yaw, 0, 0).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.012)), 0xdce8f0, [0.04, 0.95]);
    for (const s of [-1, 1]) pour(det, tpl('mirLeg', () => new THREE.CylinderGeometry(0.015, 0.02, 0.32, 8).translate(0, 0.16, 0)), M(mu, 0.14, mo, yaw).multiply(new THREE.Matrix4().makeTranslation(s * 0.22, 0, -0.12)), 0xc8a050, [0.3, 0.8]);
    coll(mu - 0.3, mo - 0.2, mu + 0.3, mo + 0.2, 1.8);
  }
  // ---- 兩側牆：左邊吊衣桿（掛衣服）＋上層折好的衣服；右邊鞋牆＋褲子、洋裝吊桿 ----
  const oS = ib + (fit ? 1.6 : 1.2), oE = i0 - 1.0;
  if (oE - oS > 1.0) {
    const H = hangerGeo(), bar = (u, oa, ob, y, kinds, s0, wallSide) => { // 沿牆的吊衣桿，衣服面向走道側面
      const L = ob - oa; pour(det, tpl('bar_' + L.toFixed(2), () => { const g = new THREE.CylinderGeometry(0.014, 0.014, L, 10); g.rotateX(Math.PI / 2); return g; }), M(u, y, (oa + ob) / 2, yF), 0xc8ccd0, CHROME);
      for (const o of [oa + 0.05, ob - 0.05]) pour(det, tpl('brk', () => new THREE.BoxGeometry(0.035, 0.035, 0.3).translate(0, 0, 0.15)), M(u, y, o, wallSide), 0x9aa0a6, CHROME);
      let k = 0; for (let o = oa + 0.14; o < ob - 0.1; o += 0.1 + R(s0 + k) * 0.05, k++) {
        const kind = kinds[Math.floor(R(s0 + k * 3) * kinds.length) % kinds.length], m = M(u, y + 0.035, o, yF + (R(s0 + k * 7) - 0.5) * 0.12); /* 衣服的面跟吊桿垂直 */
        pour(det, H.bar, m, 0x1c1c1e, PLAS); pour(det, H.hook, m, 0xc8ccd0, CHROME); pour(det, clothGeo(kind), m, pk(s0 + k * 5), FAB);
      }
    };
    const uL = u0 + 0.42, uR = u1 - 0.42;
    bar(uL, oS, oE, 1.62, ['tee', 'tee', 'long', 'jacket'], 11, yL); coll(u0 + 0.1, oS, u0 + 0.66, oE, 1.7);
    // 左牆上層：木層板＋一疊疊折好的衣服
    pour(det, tpl('shelfL_' + (oE - oS).toFixed(2), () => extr(rrShape(0.34, oE - oS, 0.02), 0.03, 0.006, 3)), M(u0 + 0.28, 2.02, (oS + oE) / 2, yF, Math.PI / 2), 0x8a5a34, WOOD);
    for (let o = oS + 0.25, k = 0; o < oE - 0.2; o += 0.42, k++) { const n = 2 + Math.floor(R(k + 40) * 4); for (let q = 0; q < n; q++) pour(det, foldGeo(), M(u0 + 0.28, 2.06 + q * 0.045, o, yR + (R(q + k) - 0.5) * 0.06), pk(k * 7 + q), FAB); }
    // 右牆：下半部斜的鞋架（一雙雙球鞋），上半部掛褲子、洋裝
    const sg = shoeGeo(); for (let lv = 0; lv < 2; lv++) {
      const y = 0.4 + lv * 0.4; pour(det, tpl('shoeSh_' + (oE - oS).toFixed(2), () => extr(rrShape(0.32, oE - oS, 0.015), 0.02, 0.005, 3)), M(u1 - 0.28, y, (oS + oE) / 2, yF, Math.PI / 2 - 0.25), 0xe8e2d8, WOOD);
      for (let o = oS + 0.2, k = 0; o < oE - 0.15; o += 0.44, k++) { const col = pk(lv * 13 + k * 3 + 2); for (const s of [-0.055, 0.055]) { const m = M(u1 - 0.28, y + 0.03, o + s, yR, -0.25); /* 鞋尖朝走道 */ pour(det, sg.body, m, col, FAB); pour(det, sg.sole, m, 0xf4f4f0, PLAS); } }
    }
    bar(uR, oS, oE, 1.95, ['pants', 'pants', 'dress', 'tank'], 61, yR); coll(u1 - 0.66, oS, u1 - 0.1, oE, 1.9);
  }
  // ---- 中間：圓形衣架（掛一圈上衣）＋帽子展示桌 ----
  const mid = (oS + oE) / 2, rs = (Math.cos(yF) * eu[0] - Math.sin(yF) * eu[1]) > 0 ? 1 : -1; // rs：試穿時人的右手邊是 +u 還是 -u（鏡頭會偏到那邊，中間的東西放另一邊）
  if (W2 >= 4.0 && oE - oS > 1.6) {
    const ru = uc - rs * 0.9, ro = mid - 0.45, H = hangerGeo();
    pour(det, tpl('ring', () => { const g = new THREE.TorusGeometry(0.42, 0.013, 8, 48); g.rotateX(Math.PI / 2); return g; }), M(ru, 1.32, ro, 0), 0xc8ccd0, CHROME);
    pour(det, tpl('pole', () => new THREE.CylinderGeometry(0.02, 0.02, 1.18, 10).translate(0, 0.59, 0)), M(ru, 0.14, ro, 0), 0xc8ccd0, CHROME);
    for (let k = 0; k < 4; k++) pour(det, tpl('spoke', () => { const g = new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6); g.rotateZ(Math.PI / 2); g.translate(0.21, 0, 0); return g; }), M(ru, 1.32, ro, k * Math.PI / 2), 0xc8ccd0, CHROME);
    pour(det, tpl('rbase', () => new THREE.CylinderGeometry(0.26, 0.28, 0.03, 24).translate(0, 0.015, 0)), M(ru, 0.14, ro, 0), 0x2a2a2c, CHROME);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, p = P(ru, ro), q = [p[0] + Math.cos(a) * 0.42, p[1] + Math.sin(a) * 0.42], m = mat4(q[0], 1.355, q[1], -a); pour(det, H.bar, m, 0x1c1c1e, PLAS); pour(det, H.hook, m, 0xc8ccd0, CHROME); pour(det, clothGeo(k % 3 ? 'tee' : 'long'), m, pk(90 + k), FAB); }
    coll(ru - 0.6, ro - 0.6, ru + 0.6, ro + 0.6, 1.5);
    // 帽子展示桌：圓桌、三個帽架（頭型）戴著帽子、兩疊毛帽
    const tu = uc - rs * 0.85, to = Math.min(i0 - 1.6, mid + 1.05), cg = capGeoS();
    pour(det, tpl('htTop', () => new THREE.CylinderGeometry(0.42, 0.42, 0.04, 32).translate(0, 0.78, 0)), M(tu, 0.14, to, 0), 0xe8e2d8, WOOD);
    pour(det, tpl('htLeg', () => new THREE.CylinderGeometry(0.05, 0.08, 0.76, 12).translate(0, 0.38, 0)), M(tu, 0.14, to, 0), 0x3a3a3c, CHROME);
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, p = P(tu, to), x = p[0] + Math.cos(a) * 0.24, z = p[1] + Math.sin(a) * 0.24, yaw = -a + Math.PI / 2;
      pour(det, tpl('hstand', () => new THREE.CylinderGeometry(0.008, 0.012, 0.25, 8).translate(0, 0.125, 0)), mat4(x, 0.94, z, 0), 0xc8ccd0, CHROME);
      pour(det, tpl('hhead', () => { const g = new THREE.SphereGeometry(0.085, 16, 12); g.scale(0.95, 1.2, 1.05); return g; }), mat4(x, 1.27, z, yaw), 0xf0ebe2, PLAS);
      const m = mat4(x, 1.33, z, yaw); pour(det, cg.dome, m, pk(120 + k), FAB); pour(det, cg.brim, m, pk(120 + k), FAB); }
    coll(tu - 0.45, to - 0.45, tu + 0.45, to + 0.45, 0.9);
  }
  // ---- 門口兩側：模特兒（穿整套衣服）面向街上 ----
  { const mq = mannequinGeo(), outfits = [[0xc0392b, 0x26364f, 0], [0xf0f0f0, 0x1c1c1e, 1], [0x2e7d32, 0x9c8a66, 0], [0xf08fb0, 0xf0f0f0, 1]];
    for (const [k, mu] of [[0, u0 + 0.55], [1, u1 - 0.55]]) {
      const mo = i0 - 0.62, o = outfits[Math.floor(R(150 + k) * 4) % 4], m = M(mu, 0.14, mo, yF), skin = 0xf3eee6;
      pour(det, mq.torso, m, o[0], FAB); pour(det, mq.head, m, skin, [0.35, 0]); pour(det, mq.armL, m, o[2] ? o[0] : skin, o[2] ? FAB : [0.35, 0]); pour(det, mq.armR, m, o[2] ? o[0] : skin, o[2] ? FAB : [0.35, 0]);
      pour(det, mq.legL, m, o[1], FAB); pour(det, mq.legR, m, o[1], FAB); pour(det, mq.rod, m, 0xc8ccd0, CHROME); pour(det, mq.base, m, 0x2a2a2c, CHROME);
      coll(mu - 0.22, mo - 0.22, mu + 0.22, mo + 0.22, 1.8);
    }
  }
  // ---- 角落盆栽 ----
  { const p = [u1 - 0.32, ib + 0.35]; pour(det, tpl('pot', () => new THREE.CylinderGeometry(0.17, 0.13, 0.36, 18).translate(0, 0.18, 0)), M(p[0], 0.14, p[1], 0), 0xf2efe8, PLAS);
    for (let k = 0; k < 9; k++) { const a = k * 0.7, l = tpl('leaf', () => { const g = new THREE.SphereGeometry(0.12, 10, 6); g.scale(0.35, 1.6, 0.12); g.translate(0, 0.19, 0); return g; }); pour(det, l, M(p[0], 0.5, p[1], a, 0.35 + (k % 3) * 0.12), 0x2e7d32 + (k % 2) * 0x0a1000, FAB); } }
  rm.bq = { spot: P(spot[0], spot[1]), face: yF, cam: P(spot[0], Math.min(i0 - 0.5, spot[1] + 2.4)), camN: P(spot[0], Math.min(i0 - 0.6, spot[1] + 1.25)) }; // 試穿：人站的位置、面向門口；鏡頭在前面
  return kp;
};

/* ===================== 商品：款式（不同的真人身體＝不同的衣服）、上衣／褲子／鞋子顏色、帽子、眼鏡 ===================== */
const LK = () => G.looks;
BQ.OUTFITS = {
  m: [['Male_Adult_09', 'T 恤＋牛仔褲', 590], ['Male_Adult_01', '條紋 POLO 衫＋短褲', 790], ['Male_Adult_06', '長袖亨利衫＋牛仔褲', 690], ['Delivery_Male_01', '格子襯衫＋牛仔褲', 890],
      ['Male_Adult_12', '牛仔外套＋白 T', 1490], ['Male_Adult_03', '西裝外套＋襯衫', 1990], ['Business_Male_01', '整套西裝＋領帶', 3200]],
  f: [['Female_Adult_03', '細肩背心＋長褲', 590], ['Female_Adult_12', '連帽外套＋短褲', 990], ['Female_Adult_01', '襯衫＋牛仔褲', 790], ['Female_Adult_09', '針織開襟衫＋長褲', 1290], ['Business_Female_01', '套裝', 2800]],
};
const COLS = { 0xf0f0f0: '白', 0x1c1c1e: '黑', 0x8a8f98: '灰', 0xc0392b: '紅', 0x2c4f8a: '藍', 0x2e7d32: '綠', 0xe8b923: '黃', 0x7d3c98: '紫', 0xf08fb0: '粉紅', 0x6b2a2a: '酒紅', 0x9c8a66: '卡其', 0x26364f: '藏青', 0xe67e22: '橘', 0x5b7fa8: '淺藍', 0x6b6f75: '深灰', 0xe8e8e8: '米白', 0x2e5d3a: '墨綠', 0xf4f4f0: '白', 0x6b4a2a: '咖啡', 0xd8c098: '米色', 0x8e1a1a: '紅' };
const cn = c => COLS[c] || '';
BQ.SHIRT = [0xf0f0f0, 0x1c1c1e, 0x8a8f98, 0xc0392b, 0x6b2a2a, 0xe67e22, 0xe8b923, 0x2e7d32, 0x2c4f8a, 0x26364f, 0x7d3c98, 0xf08fb0, 0x9c8a66];
BQ.PANTS = [0x1a1a1c, 0x26364f, 0x5b7fa8, 0x9c8a66, 0x6b6f75, 0xe8e8e8, 0x6b2a2a, 0x2e5d3a];
BQ.SHOES = [0xf4f4f0, 0x1c1c1e, 0xc0392b, 0x2c4f8a, 0xe8b923, 0x6b4a2a, 0x8a8f98];
BQ.HATS = [['cap', '棒球帽', 350, [0x1c1c1e, 0xc0392b, 0x26364f, 0xf0f0f0, 0xd8c098]], ['beanie', '毛帽', 290, [0x1c1c1e, 0x6b6f75, 0x8e1a1a, 0xe8b923]], ['beaniep', '毛球毛帽', 340, [0x2c4f8a, 0xf08fb0, 0xf0f0f0]],
  ['bucket', '漁夫帽', 450, [0x9c8a66, 0x1c1c1e, 0x2e5d3a]], ['conical', '斗笠', 150, [0xd8b878]]];
BQ.GLASS = [['clear', '平光眼鏡', 690], ['sun', '太陽眼鏡', 890]];
const P0 = () => G.player;
function charOf() { return G.charOf ? G.charOf(P0().char) : null; }
function baseRb() { // 現在穿的（沒有自訂過就照角色原本的）
  const p = P0(), c = charOf(), rb = p.look && p.look.rb;
  return Object.assign({ body: c ? c.av : 'Male_Adult_09', face: c ? c.av : 'Male_Adult_09', cut: c ? c.av : 'Male_Adult_09', hair: null, skin: null, shirt: null, pants: null }, rb || {});
}
const ward = () => { const p = P0(), c = charOf(), w = (p.look && p.look.ward) || []; return new Set(w.concat(c ? ['b:' + c.av] : [])); }; // 衣櫃：買過的東西
/* 一件商品 → 套到外觀上（試穿、穿上都用） */
function wear(rb, it) {
  rb = Object.assign({}, rb);
  if (it.k === 'b') rb.body = it.v; else if (it.k === 's') rb.shirt = it.v; else if (it.k === 'p') rb.pants = it.v; else if (it.k === 'f') rb.shoe = it.v;
  else if (it.k === 'h') { if (it.v) { rb.hat = it.v === 'beaniep' ? 'beanie' : it.v; rb.pom = it.v === 'beaniep'; rb.hatC = it.c; } else { rb.hat = null; rb.pom = false; rb.hatC = null; } }
  else if (it.k === 'g') rb.glass = it.v || null;
  return rb;
}
const idOf = it => it.k + ':' + (it.v === null || it.v === undefined ? '' : it.v) + (it.k === 'h' && it.v ? ':' + it.c : '');
const isOn = (rb, it) => it.k === 'b' ? rb.body === it.v : it.k === 's' ? rb.shirt === it.v : it.k === 'p' ? rb.pants === it.v : it.k === 'f' ? (rb.shoe == null ? null : rb.shoe) === it.v
  : it.k === 'h' ? (it.v ? (rb.hat === (it.v === 'beaniep' ? 'beanie' : it.v) && !!rb.pom === (it.v === 'beaniep') && rb.hatC === it.c) : !rb.hat) : (rb.glass || null) === (it.v || null);
/* 把外觀（真人模型的 rb）同步到遠處拼裝人物的欄位，然後換上 */
function putOn(rb, ward2, commit) { // commit：真的穿上（寫進 P.look、會存檔）；試穿只換模型，不改存檔用的外觀
  const p = P0(), c = charOf(), L = Object.assign({}, p.look);
  L.rb = rb; if (ward2) L.ward = ward2;
  L.shirt = rb.shirt != null ? rb.shirt : (c ? c.look.shirt : L.shirt); L.pants = rb.pants != null ? rb.pants : (c ? c.look.pants : L.pants); rb.ps = L.shirt; rb.pp = L.pants;
  if (rb.shoe != null) L.shoe = rb.shoe; L.hat = rb.hat === 'cap' ? 'cap' : rb.hat === 'conical' ? 'conical' : null; L.hatColor = rb.hatC || 0x222222; L.glasses = rb.glass || null;
  if (commit) p.look = L; G.ent.relook(p.h, L);
}
function catalog(tab) {
  const c = charOf(), g = c && c.look.female ? 'f' : 'm';
  if (tab === 'b') return BQ.OUTFITS[g].map(o => ({ k: 'b', v: o[0], name: o[1], price: o[2] }));
  if (tab === 's') return [{ k: 's', v: null, name: '原本的顏色', price: 0 }].concat(BQ.SHIRT.map(v => ({ k: 's', v, name: cn(v) + '色上衣', price: 250, col: v })));
  if (tab === 'p') return [{ k: 'p', v: null, name: '原本的顏色', price: 0 }].concat(BQ.PANTS.map(v => ({ k: 'p', v, name: cn(v) + '色褲子／裙子', price: 250, col: v })));
  if (tab === 'f') return [{ k: 'f', v: null, name: '原本的鞋子', price: 0 }].concat(BQ.SHOES.map(v => ({ k: 'f', v, name: cn(v) + '色球鞋', price: 390, col: v })));
  if (tab === 'h') { const out = [{ k: 'h', v: null, name: '不戴帽子', price: 0 }]; for (const h of BQ.HATS) for (const col of h[3]) out.push({ k: 'h', v: h[0], c: col, name: (h[0] === 'conical' ? '' : cn(col)) + h[1], price: h[2], col }); return out; }
  return [{ k: 'g', v: null, name: '不戴眼鏡', price: 0 }].concat(BQ.GLASS.map(o => ({ k: 'g', v: o[0], name: o[1], price: o[2] })));
}
const TABS = [['b', '款式'], ['s', '上衣'], ['p', '褲子'], ['f', '鞋子'], ['h', '帽子'], ['g', '眼鏡']];

/* ===================== 試穿面板 ===================== */
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function css() {
  if ($('bqcss')) return; const s = document.createElement('style'); s.id = 'bqcss';
  s.textContent = '#bqsel{position:fixed;pointer-events:auto;display:none;z-index:9;right:3vw;top:50%;transform:translateY(-50%);width:min(440px,92vw);max-height:92vh;overflow-y:auto;background:rgba(10,12,18,.9);border:1px solid rgba(255,225,77,.45);border-radius:14px;padding:14px 18px;color:#fff;font-family:inherit;text-shadow:none}'
    + '#bqsel button{font-family:inherit;cursor:pointer;color:#fff;background:rgba(20,24,34,.85);border:1px solid rgba(255,255,255,.35);border-radius:10px;padding:7px 12px;font-size:16px;font-weight:800}#bqsel button:hover{border-color:#ffe14d}'
    + '.bq-h{font-size:21px;font-weight:900;color:#ffe14d;margin-bottom:6px;display:flex;justify-content:space-between;align-items:baseline}.bq-h span{font-size:17px;color:#7dff9b}'
    + '.bq-tabs{display:flex;gap:5px;margin:4px 0 10px}#bqsel .bq-tab{flex:1;padding:6px 2px;font-size:15px}#bqsel .bq-tab.on{border-color:#ffe14d;background:rgba(110,80,10,.85);color:#ffe14d}'
    + '.bq-list{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}#bqsel .bq-it{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 8px;font-size:14px;font-weight:700;min-height:44px}#bqsel .bq-it.on{border-color:#ffe14d;box-shadow:0 0 0 2px #ffe14d inset}#bqsel .bq-it.wear{background:rgba(30,90,50,.85)}'
    + '.bq-sw{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.5)}.bq-it small{display:block;font-size:12px;font-weight:400;opacity:.85}.bq-it small b{color:#7dff9b;font-weight:700}'
    + '.bq-msg{min-height:1.3em;font-size:14px;color:#9fe0ff;margin:8px 0 2px}.bq-foot{display:flex;gap:8px;margin-top:8px;position:sticky;bottom:-14px;padding:8px 0 4px;background:rgba(10,12,18,.96)}#bqsel .bq-buy{flex:2;background:rgba(30,120,60,.9);border-color:#7dff9b}#bqsel .bq-buy.no{background:rgba(70,70,70,.8);border-color:rgba(255,255,255,.3)}#bqsel .bq-out{flex:1}#bqsel .bq-zoom{flex:1}'
    + '@media (max-width:760px),(max-height:520px){#bqsel{top:auto;bottom:1vh;right:2vw;left:2vw;width:auto;transform:none;max-height:50vh;padding:10px 12px;touch-action:pan-y}#bqsel .bq-it{min-height:48px}.bq-h{font-size:17px}}'
    + '@media (max-height:520px){#bqsel{left:auto;width:min(420px,52vw);top:1vh;bottom:1vh;max-height:none}}';
  document.head.appendChild(s);
}
BQ.on = false; BQ.tab = 'b'; BQ.zoom = 0;
BQ.open = function (room) {
  if (!G.ent.isOpen('clothes')) { UI.sub(room.name + '已經打烊了（11:00～22:00）。', 2.5); return; }
  if (BQ.on) return; css(); let el = $('bqsel'); if (!el) { el = document.createElement('div'); el.id = 'bqsel'; el.className = 'ui'; document.body.appendChild(el); el.addEventListener('keydown', e => e.stopPropagation()); }
  const p = P0(); BQ.on = true; BQ.room = room; BQ.worn = baseRb(); BQ.try = Object.assign({}, BQ.worn); BQ.sel = null; BQ.msg = '店員：都可以試穿喔，喜歡再買。';
  BQ.fp = G.fpv && G.fpv.on; if (BQ.fp) G.fpv.on = false; // 試穿時看第三人稱
  const s = room.bq; if (s) { p.x = s.spot[0]; p.z = s.spot[1]; p.yaw = s.face; } p.speed = 0; p.vy = 0;
  BQ.seed = p.h.seed; p.h.seed = 0.5; // 站好面對鏡頭（不要播「東張西望」的站姿，那個會轉身）
  G.hadLock = false; if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock(); // 放開滑鼠才能點選項（不要觸發暫停）
  G.busy = true; BQ.render();
};
BQ.close = function () {
  const p = P0(); if (!BQ.on) return;
  if (LK().keyOf(BQ.try) !== LK().keyOf(BQ.worn)) putOn(BQ.worn, null, true); // 沒買的脫掉，換回原本的
  BQ.on = false; const el = $('bqsel'); if (el) el.style.display = 'none'; if (BQ.seed !== undefined) p.h.seed = BQ.seed;
  if (BQ.fp && G.fpv) G.fpv.on = true; G.busy = !!(UI.D || UI.M || UI.T); p.speed = 0;
  UI.sub('（點一下畫面就能繼續走動）', 2);
};
function tryOn(it) { BQ.sel = it; BQ.try = wear(BQ.try, it); putOn(BQ.try); BQ.msg = '試穿中：' + it.name + '…'; BQ.render(); }
function buy() {
  const it = BQ.sel, p = P0(); if (!it) return;
  const w = ward(), id = idOf(it), own = it.price === 0 || w.has(id);
  if (!own) { if (p.money < it.price) { BQ.msg = '錢不夠（還差 $' + (it.price - p.money) + '）。'; BQ.render(); return; } p.money -= it.price; w.add(id); if (typeof Sfx !== 'undefined' && Sfx.tone) Sfx.tone(880, 0.08, 0.15, 'sine'); }
  // 現在試穿的整套都算穿上（之前試穿、但還沒買的東西退回原本的）
  let rb = BQ.worn; rb = wear(rb, it); for (const t of TABS) { const cur = catalog(t[0]).find(x => isOn(BQ.try, x)); if (cur && (cur.price === 0 || w.has(idOf(cur)))) rb = wear(rb, cur); }
  BQ.worn = rb; BQ.try = Object.assign({}, rb); putOn(rb, Array.from(w), true); G.save && G.save();
  BQ.msg = (own ? '換上了：' : '買了：') + it.name + (own ? '' : '（-$' + it.price + '）') + '，已經存檔。'; BQ.render();
}
BQ.render = function () {
  const el = $('bqsel'); if (!el || !BQ.on) return;
  const p = P0(), w = ward(), list = catalog(BQ.tab);
  let h = '<div class="bq-h">' + esc(BQ.room.name || '服飾店') + '<span>$' + p.money + '</span></div>';
  h += '<div class="bq-tabs">' + TABS.map(t => '<button class="bq-tab' + (BQ.tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div class="bq-list">';
  list.forEach((it, i) => {
    const own = it.price === 0 || w.has(idOf(it)), worn = isOn(BQ.worn, it), on = BQ.sel && idOf(BQ.sel) === idOf(it);
    h += '<button class="bq-it' + (on ? ' on' : '') + (worn ? ' wear' : '') + '" data-i="' + i + '">' + (it.col !== undefined ? '<i class="bq-sw" style="background:#' + it.col.toString(16).padStart(6, '0') + '"></i>' : '') + '<span>' + esc(it.name) + '<small>' + (worn ? '穿著中' : own ? (it.price ? '<b>衣櫃裡有</b>' : '免費') : '$' + it.price) + '</small></span></button>';
  });
  h += '</div><div class="bq-msg">' + esc(BQ.msg || '') + '</div>';
  const it = BQ.sel, own = it && (it.price === 0 || w.has(idOf(it))), worn = it && isOn(BQ.worn, it);
  h += '<div class="bq-foot"><button class="bq-zoom">' + (BQ.zoom ? '看全身' : '近看') + '</button><button class="bq-buy' + (!it || worn || (!own && p.money < it.price) ? ' no' : '') + '">' + (!it ? '先點一件試穿' : worn ? '已經穿著了' : own ? '穿上' : '購買並穿上 $' + it.price) + '</button><button class="bq-out">離開</button></div>';
  const sc = el.scrollTop; el.innerHTML = h; el.style.display = 'block'; el.scrollTop = sc;
  el.querySelectorAll('.bq-tab').forEach(b => b.onclick = () => { BQ.tab = b.dataset.t; BQ.zoom = BQ.tab === 'h' || BQ.tab === 'g' ? 1 : BQ.tab === 'f' ? 0 : BQ.zoom; BQ.render(); });
  el.querySelectorAll('.bq-it').forEach(b => b.onclick = () => tryOn(list[+b.dataset.i]));
  el.querySelector('.bq-zoom').onclick = () => { BQ.zoom = BQ.zoom ? 0 : 1; BQ.render(); };
  el.querySelector('.bq-buy').onclick = () => { if (BQ.sel && !isOn(BQ.worn, BQ.sel)) buy(); };
  el.querySelector('.bq-out').onclick = () => BQ.close();
};
/* 每一格：鏡頭對著試穿的人（main.js 的 updateCamera 問這裡）；人站在試穿的位置、面向鏡頭 */
BQ.zf = 0;
BQ.cam = function (camera, dt) {
  if (!BQ.on) return false;
  const p = P0(), s = BQ.room.bq; G.busy = true; p.speed = 0;
  if (s) { p.x = s.spot[0]; p.z = s.spot[1]; p.yaw = s.face; }
  if (Input.hit('Escape')) { BQ.close(); return false; }
  if (BQ.msg && /試穿中/.test(BQ.msg) && p.h && p.h.sk && p.h.avFix === p.h.sk.av.name && p.h.avFix.indexOf('LK:') === 0) { BQ.msg = '試穿中：' + (BQ.sel ? BQ.sel.name : '') + '（' + (BQ.sel && (BQ.sel.price === 0 || ward().has(idOf(BQ.sel))) ? '衣櫃裡有，可以直接穿上' : '$' + (BQ.sel ? BQ.sel.price : 0)) + '）'; BQ.render(); }
  BQ.zf += ((BQ.zoom ? 1 : 0) - BQ.zf) * Math.min(1, dt * 5); const z = BQ.zf;
  const land = window.innerWidth > window.innerHeight * 1.1, hy = p.h && p.h.sk ? p.h.sk.av.headY : 1.5;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = fz, rz = -fx, dist = U.lerp(2.3, 1.05, z), off = land ? U.lerp(0.62, 0.32, z) : 0;
  const ly = U.lerp(land ? 1.0 : 0.55, land ? hy + 0.05 : hy - 0.2, z);
  camera.position.set(p.x + fx * dist + rx * off, p.y + U.lerp(1.5, hy + 0.1, z), p.z + fz * dist + rz * off);
  camera.lookAt(p.x + rx * off, p.y + ly, p.z + rz * off);
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  return true;
};
/* 跟店員買東西：服飾店改開試穿面板（G.roomMenu 在 main.js，載入順序比這個檔案晚，所以等它出現再包） */
(function hook() {
  if (!G.roomMenu) { setTimeout(hook, 200); return; } if (G.roomMenu.__bq) return;
  const rm0 = G.roomMenu; G.roomMenu = function (room, n) { if (room && room.type === 'clothes' && room.bq) return BQ.open(room, n); return rm0.apply(this, arguments); }; G.roomMenu.__bq = true;
})();
})();
