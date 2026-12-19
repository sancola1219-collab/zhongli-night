'use strict';
/* 服飾店：店裡細緻的擺設（掛著衣服的吊衣桿、圓形衣架、模特兒、試衣間、立鏡、折好的衣服、鞋牆、帽子展示桌、櫃台）、
   試穿與購買（整套、單件上衣、褲子／裙子、鞋子、帽子、眼鏡），買過的放在衣櫃裡可以隨時換回來。
   單件上衣換的是上半身的衣服本身（背心換襯衫、帽T、西裝外套…），褲裙換的是下半身（長褲換短褲、裙子），可以跟現在穿的任何一件搭。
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
  skirt: () => outline(mirrorPts([[0, -0.07], [0.15, -0.07], [0.165, -0.11], [0.28, -0.55], [0.0, -0.565]])),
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
function mqSkirt(k) { // 模特兒穿的裙子（車床旋轉，前後扁一點）
  const H = { mini: [0.205, 0.76], micro: [0.2, 0.82], micropl: [0.225, 0.83], pleat: [0.235, 0.68], pencil: [0.172, 0.6], midi: [0.275, 0.46], maxi: [0.265, 0.2] }[k] || [0.205, 0.76];
  return tpl('mqsk_' + k, () => { const g = new THREE.LatheGeometry([[H[0], H[1]], [0.18, 0.97], [0.146, 1.09], [0.13, 1.1]].map(p => new THREE.Vector2(p[0], p[1])), 26); g.scale(1, 1, 0.72); return g; });
}
const LONGSL = { Female_Adult_09: 1, Female_Adult_12: 1, Business_Female_01: 1, Male_Adult_03: 1, Business_Male_01: 1, Male_Adult_06: 1, Male_Adult_12: 1, Delivery_Male_01: 1 }; // 長袖的款式（模特兒手臂也是布）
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
  const det = c.det, glow = c.glow, rm = c.coll, P = (u, o) => f.P(u, o), KD = KIND[BQ.kindOf(rm)]; // KD：店的種類（女裝、男裝、潮牌…）決定顏色、掛的衣服、模特兒穿什麼
  det.setM(null); glow.setM(null);
  const eu = (() => { const a = P(0, 0), b = P(1, 0); return [b[0] - a[0], b[1] - a[1]]; })(), eo = (() => { const a = P(0, 0), b = P(0, 1); return [b[0] - a[0], b[1] - a[1]]; })();
  const yawTo = d => Math.atan2(d[0], d[1]), yF = yawTo(eo), yB = yawTo([-eo[0], -eo[1]]), yL = yawTo([-eu[0], -eu[1]]), yR = yawTo(eu); // 面向門口、後牆、左牆、右牆
  const M = (u, y, o, yaw, rx, rz, s) => { const p = P(u, o); return mat4(p[0], y, p[1], yaw, rx, rz, s); };
  const coll = (ua, oa, ub, ob, h) => { const a = P(ua, oa), b = P(ub, oa), d = P(ub, ob), e = P(ua, ob); G.world.addPoly([a[0], a[1], e[0], e[1], d[0], d[1], b[0], b[1]], h, rm); };
  const R = s => rnd(300 + s), pk = s => KD.pal[Math.floor(R(s) * KD.pal.length) % KD.pal.length];
  const CHROME = [0.22, 0.9], WOOD = [0.6, 0], FAB = [0.92, 0], PLAS = [0.45, 0];
  // ---- 地毯、天花板軌道燈 ----
  { const g = tpl('rug', () => extr(rrShape(1.6, 2.4, 0.25), 0.012, 0.004, 6)); const gi = tpl('rugIn', () => extr(rrShape(1.35, 2.15, 0.2), 0.014, 0.003, 6)); const mo = (ib + i0) / 2 + 0.6;
    pour(det, g, M(uc, 0.14, mo, yF, -Math.PI / 2), KD.rug[0], FAB); pour(det, gi, M(uc, 0.146, mo, yF, -Math.PI / 2), KD.rug[1], FAB);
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
    pour(glow, tpl('signb', () => extr(rrShape(1.4, 0.32, 0.05), 0.04, 0.01, 4)), M(cu, 2.55, ib + 0.13, yF), KD.sign, [0.5, 0, 0.7]);
    for (let k = 0; k < 4; k++) pour(det, tpl('signl', () => new THREE.BoxGeometry(0.18, 0.05, 0.01)), M(cu - 0.45 + k * 0.3, 2.55, ib + 0.17, yF), KD.bars[k % 2], PLAS);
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
    bar(uL, oS, oE, 1.62, KD.racks, 11, yL); coll(u0 + 0.1, oS, u0 + 0.66, oE, 1.7);
    // 左牆上層：木層板＋一疊疊折好的衣服
    pour(det, tpl('shelfL_' + (oE - oS).toFixed(2), () => extr(rrShape(0.34, oE - oS, 0.02), 0.03, 0.006, 3)), M(u0 + 0.28, 2.02, (oS + oE) / 2, yF, Math.PI / 2), 0x8a5a34, WOOD);
    for (let o = oS + 0.25, k = 0; o < oE - 0.2; o += 0.42, k++) { const n = 2 + Math.floor(R(k + 40) * 4); for (let q = 0; q < n; q++) pour(det, foldGeo(), M(u0 + 0.28, 2.06 + q * 0.045, o, yR + (R(q + k) - 0.5) * 0.06), pk(k * 7 + q), FAB); }
    // 右牆：下半部斜的鞋架（一雙雙球鞋），上半部掛褲子、洋裝
    const sg = shoeGeo(); for (let lv = 0; lv < 2; lv++) {
      const y = 0.4 + lv * 0.4; pour(det, tpl('shoeSh_' + (oE - oS).toFixed(2), () => extr(rrShape(0.32, oE - oS, 0.015), 0.02, 0.005, 3)), M(u1 - 0.28, y, (oS + oE) / 2, yF, Math.PI / 2 - 0.25), 0xe8e2d8, WOOD);
      for (let o = oS + 0.2, k = 0; o < oE - 0.15; o += 0.44, k++) { const col = pk(lv * 13 + k * 3 + 2); for (const s of [-0.055, 0.055]) { const m = M(u1 - 0.28, y + 0.03, o + s, yR, -0.25); /* 鞋尖朝走道 */ pour(det, sg.body, m, col, FAB); pour(det, sg.sole, m, 0xf4f4f0, PLAS); } }
    }
    bar(uR, oS, oE, 1.95, KD.racks2, 61, yR); coll(u1 - 0.66, oS, u1 - 0.1, oE, 1.9);
  }
  // ---- 中間：圓形衣架（掛一圈上衣）＋帽子展示桌 ----
  const mid = (oS + oE) / 2, rs = (Math.cos(yF) * eu[0] - Math.sin(yF) * eu[1]) > 0 ? 1 : -1; // rs：試穿時人的右手邊是 +u 還是 -u（鏡頭會偏到那邊，中間的東西放另一邊）
  if (W2 >= 4.0 && oE - oS > 1.6) {
    const ru = uc - rs * 0.9, ro = mid - 0.45, H = hangerGeo();
    pour(det, tpl('ring', () => { const g = new THREE.TorusGeometry(0.42, 0.013, 8, 48); g.rotateX(Math.PI / 2); return g; }), M(ru, 1.32, ro, 0), 0xc8ccd0, CHROME);
    pour(det, tpl('pole', () => new THREE.CylinderGeometry(0.02, 0.02, 1.18, 10).translate(0, 0.59, 0)), M(ru, 0.14, ro, 0), 0xc8ccd0, CHROME);
    for (let k = 0; k < 4; k++) pour(det, tpl('spoke', () => { const g = new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6); g.rotateZ(Math.PI / 2); g.translate(0.21, 0, 0); return g; }), M(ru, 1.32, ro, k * Math.PI / 2), 0xc8ccd0, CHROME);
    pour(det, tpl('rbase', () => new THREE.CylinderGeometry(0.26, 0.28, 0.03, 24).translate(0, 0.015, 0)), M(ru, 0.14, ro, 0), 0x2a2a2c, CHROME);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, p = P(ru, ro), q = [p[0] + Math.cos(a) * 0.42, p[1] + Math.sin(a) * 0.42], m = mat4(q[0], 1.355, q[1], -a); pour(det, H.bar, m, 0x1c1c1e, PLAS); pour(det, H.hook, m, 0xc8ccd0, CHROME); pour(det, clothGeo(KD.racks[k % KD.racks.length]), m, pk(90 + k), FAB); }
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
  // ---- 門口兩側：模特兒穿這家店賣的整套衣服（洋裝、裙子也看得出來）面向街上 ----
  { const mq = mannequinGeo(), skin = 0xf3eee6, SKN = [0.35, 0], gs = KD.g === '*' ? ['f', 'm'] : [KD.g, KD.g];
    for (const [k, mu] of [[0, u0 + 0.55], [1, u1 - 0.55]]) {
      const mo = i0 - 0.62, m = M(mu, 0.14, mo, yF), cat = BQ.cat(rm, gs[k]).filter(x => x.rb.shirt != null), it = cat.length ? cat[Math.floor(R(150 + k) * cat.length) % cat.length] : null;
      const rb = it ? it.rb : { body: 'Male_Adult_09', shirt: pk(150 + k), pants: pk(160 + k) }, cs = BQ.colsOf(rb), sl = !!LONGSL[rb.body], sk = rb.sk, bare = sk && rb.tights == null, legC = sk ? (rb.tights != null ? rb.tights : skin) : cs[1];
      pour(det, mq.torso, m, cs[0], FAB); pour(det, mq.head, m, skin, SKN); pour(det, mq.armL, m, sl ? cs[0] : skin, sl ? FAB : SKN); pour(det, mq.armR, m, sl ? cs[0] : skin, sl ? FAB : SKN);
      pour(det, mq.legL, m, legC, bare ? SKN : FAB); pour(det, mq.legR, m, legC, bare ? SKN : FAB); if (sk) pour(det, mqSkirt(sk.k), m, sk.c, FAB);
      pour(det, mq.rod, m, 0xc8ccd0, CHROME); pour(det, mq.base, m, 0x2a2a2c, CHROME);
      coll(mu - 0.22, mo - 0.22, mu + 0.22, mo + 0.22, 1.8);
    }
  }
  // ---- 每種店自己的小東西：平價的紅色特價布條、運動用品的球籃、西服／男裝的領帶架、女裝的花瓶、潮牌的霓虹燈條 ----
  { const kd = BQ.kindOf(rm), cu = (cA + cB) / 2, co = ib + 1.0;
    if (kd === 'budget') for (const du of [-0.22, 0.22]) { pour(glow, tpl('saleB', () => extr(rrShape(0.95, 0.34, 0.03), 0.02, 0.006, 4)), M(uc + du * W2, 2.95, i0 - 0.45, yF), 0xff3b30, [0.5, 0, 0.9]); for (let q = 0; q < 4; q++) pour(det, tpl('saleL', () => new THREE.BoxGeometry(0.13, 0.17, 0.01)), M(uc + du * W2 - 0.3 + q * 0.2, 2.95, i0 - 0.43, yF), 0xfff2c0, PLAS); }
    if (kd === 'sport' && cB + 0.75 < u1 - 0.1) { const bu = cB + 0.42, bo = ib + 1.35; pour(det, tpl('bin', () => new THREE.CylinderGeometry(0.28, 0.24, 0.5, 18, 1, true).translate(0, 0.25, 0)), M(bu, 0.14, bo, 0), 0x3a3a3c, CHROME);
      for (let q = 0; q < 6; q++) { const a = q * 1.05, r = q < 5 ? 0.13 : 0; pour(det, tpl('ball', () => new THREE.SphereGeometry(0.12, 14, 10)), M(bu + Math.cos(a) * r, 0.62 + (q === 5 ? 0.12 : 0), bo + Math.sin(a) * r, a), [0xe67e22, 0xf0f0f0, 0xe67e22, 0x2c4f8a, 0xf0f0f0, 0xe67e22][q], FAB); }
      coll(bu - 0.3, bo - 0.3, bu + 0.3, bo + 0.3, 0.8); }
    if (kd === 'formal' || kd === 'men') { pour(det, tpl('tieSt', () => new THREE.BoxGeometry(0.5, 0.02, 0.12)), M(cA + 0.55, 1.4, co, yF), 0x3a2a22, WOOD); pour(det, tpl('tieP', () => new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6).translate(0, -0.15, 0)), M(cA + 0.55, 1.4, co, yF), 0x9aa0a6, CHROME);
      for (let q = 0; q < 6; q++) pour(det, tpl('tie', () => { const g = extr(outline([[0, 0], [0.025, -0.02], [0.02, -0.26], [0, -0.3], [-0.02, -0.26], [-0.025, -0.02]]), 0.006, 0, 1); return g; }), M(cA + 0.33 + q * 0.085, 1.39, co, yF), [0x8e1a1a, 0x26364f, 0x6b2a2a, 0x2e5d3a, 0x3a3d44, 0xc8a050][q], FAB); }
    if (kd === 'women' || kd === 'dress') { pour(det, tpl('vase', () => new THREE.CylinderGeometry(0.05, 0.07, 0.2, 14).translate(0, 0.1, 0)), M(cA + 0.45, 1.09, co, 0), 0xf4f0e8, [0.2, 0]);
      for (let q = 0; q < 7; q++) { const a = q * 0.9; pour(det, tpl('stem', () => new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4).translate(0, 0.11, 0)), M(cA + 0.45, 1.27, co, a, 0.25), 0x2e7d32, FAB); pour(det, tpl('bloom', () => new THREE.SphereGeometry(0.035, 10, 8)), M(cA + 0.45 + Math.cos(a) * 0.05, 1.5, co + Math.sin(a) * 0.05, a), [0xf08fb0, 0xffffff, 0xd0506a][q % 3], FAB); } }
    if (kd === 'street') pour(glow, tpl('neon_' + W2.toFixed(2), () => new THREE.BoxGeometry(W2 - 0.6, 0.04, 0.03)), M(uc, 3.05, ib + 0.14, yF), KD.sign, [0.5, 0, 1]);
  }
  // ---- 角落盆栽 ----
  { const p = [u1 - 0.32, ib + 0.35]; pour(det, tpl('pot', () => new THREE.CylinderGeometry(0.17, 0.13, 0.36, 18).translate(0, 0.18, 0)), M(p[0], 0.14, p[1], 0), 0xf2efe8, PLAS);
    for (let k = 0; k < 9; k++) { const a = k * 0.7, l = tpl('leaf', () => { const g = new THREE.SphereGeometry(0.12, 10, 6); g.scale(0.35, 1.6, 0.12); g.translate(0, 0.19, 0); return g; }); pour(det, l, M(p[0], 0.5, p[1], a, 0.35 + (k % 3) * 0.12), 0x2e7d32 + (k % 2) * 0x0a1000, FAB); } }
  rm.bq = { spot: P(spot[0], spot[1]), face: yF, cam: P(spot[0], Math.min(i0 - 0.5, spot[1] + 2.4)), camN: P(spot[0], Math.min(i0 - 0.6, spot[1] + 1.25)) }; // 試穿：人站的位置、面向門口；鏡頭在前面
  return kp;
};

const LK = () => G.looks;
/* ===================== 服飾店的種類、店名（同一棟、同一格每次都一樣） ===================== */
const KIND = {
  women: { label: '女裝店', g: 'f', tags: null, rug: [0xb86a82, 0xf6e4ea], sign: 0xffe3ef, bars: [0xd0506a, 0x2a2a2c], pal: [0xf08fb0, 0xf4e4d0, 0xc8b0e0, 0x9cc8a8, 0xf0f0f0, 0xe8b923, 0x6b2a2a, 0x26364f, 0xd0506a, 0x9cc0e0], racks: ['dress', 'skirt', 'tee', 'tank', 'long'], racks2: ['dress', 'skirt', 'dress', 'pants'], hi: '店員：新款洋裝、裙子剛到，都可以試穿喔。' },
  dress: { label: '洋裝店', g: 'f', tags: ['dress', 'skirt'], rug: [0x8a6aa8, 0xf0e8f4], sign: 0xf4e8ff, bars: [0x8a4fb0, 0x2a2a2c], pal: [0xf4e4d0, 0xf08fb0, 0xc8b0e0, 0x9cc8a8, 0xe8b923, 0x26364f, 0x6b2a2a, 0xf0f0f0, 0x1c1c1e], racks: ['dress', 'dress', 'skirt'], racks2: ['dress', 'skirt', 'dress', 'skirt'], hi: '店員：洋裝、裙子都在這邊，長的短的都有。' },
  men: { label: '男裝店', g: 'm', tags: null, rug: [0x2a3446, 0xd8d4cc], sign: 0xe8f0ff, bars: [0x26364f, 0x8a8f98], pal: [0x26364f, 0x8a8f98, 0x1c1c1e, 0xf0f0f0, 0x9c8a66, 0x2e5d3a, 0x6b2a2a, 0x5b7fa8], racks: ['tee', 'long', 'jacket', 'pants'], racks2: ['pants', 'pants', 'jacket', 'long'], hi: '店員：帥哥，看看新到的襯衫、外套。' },
  street: { label: '潮牌店', g: '*', tags: ['street'], rug: [0x1c1c1e, 0xe8b923], sign: 0xe8ff60, bars: [0x1c1c1e, 0xe8b923], pal: [0x1c1c1e, 0x2e5d3a, 0xe8b923, 0xc0392b, 0xf0f0f0, 0x6b6f75, 0x9c8a66], racks: ['tee', 'jacket', 'long', 'pants'], racks2: ['pants', 'jacket', 'tee', 'skirt'], hi: '店員：這季迷彩、帽T 最紅，男女都有。' },
  budget: { label: '平價成衣', g: '*', tags: null, cheap: 0.6, rug: [0xc0392b, 0xf2eee6], sign: 0xfff0b0, bars: [0xc0392b, 0xe8b923], pal: [0xc0392b, 0x2c4f8a, 0xf0f0f0, 0x1c1c1e, 0xe8b923, 0x2e7d32, 0xf08fb0, 0x8a8f98, 0x7d3c98, 0x9c8a66, 0x26364f, 0xe67e22], racks: ['tee', 'long', 'pants', 'dress', 'tank'], racks2: ['pants', 'dress', 'skirt', 'tank'], hi: '店員：全館特價，便宜又好穿！' },
  sport: { label: '運動用品', g: '*', tags: ['sport'], rug: [0x2c4f8a, 0xe8eef6], sign: 0xd8f4ff, bars: [0x2c4f8a, 0xe67e22], pal: [0x2c4f8a, 0xe67e22, 0xc0392b, 0x1c1c1e, 0xf0f0f0, 0x2e7d32, 0xe8b923, 0xf08fb0], racks: ['tee', 'tank', 'jacket', 'pants'], racks2: ['pants', 'tank', 'tee', 'pants'], hi: '店員：運動服、球衣、緊身褲都有，要不要試試看？' },
  formal: { label: '西服店', g: '*', tags: ['suit', 'office'], rug: [0x3a2a22, 0xc8b89a], sign: 0xfff4dc, bars: [0x3a2a22, 0xc8a050], pal: [0x26364f, 0x3a3d44, 0x1c1c1e, 0x8a8f98, 0xf0f0f0, 0x9c8a66, 0x6b2a2a], racks: ['jacket', 'jacket', 'long', 'pants'], racks2: ['pants', 'jacket', 'pants', 'skirt'], hi: '店員：上班、面試、喝喜酒穿的都有，套裝、西裝可以試穿。' },
};
const SNAME = {
  women: ['小資女裝', '花漾女裝', '韓系女裝', '日系女裝', '甜心女孩', '輕熟女裝', '香草女裝', '微光選物'],
  dress: ['甜心洋裝', '碎花洋裝屋', '裙襬搖搖', '小洋裝專賣'],
  men: ['型男服飾', '男人幫', '帥哥衣舖', '紳士男裝'],
  street: ['潮流 STREET', '街頭潮牌', '叛逆潮流', '潮人選物'],
  budget: ['平價成衣', '大特價成衣', '實惠服飾', '家庭成衣'],
  sport: ['運動用品社', '健身運動館', '跑者運動'],
  formal: ['紳士西服', '西裝訂做', '正式服裝'],
};
const KW = [['women', 30], ['men', 17], ['street', 14], ['budget', 14], ['sport', 10], ['dress', 9], ['formal', 6]];
const NAMEK = {}; for (const k in SNAME) for (const n of SNAME[k]) NAMEK[n] = k;
const hh = (a, b, s) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 2654435761) ^ Math.imul(((b | 0) + s * 7919) | 0, 1597334677); h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const shash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
const wkind = r => { let t = 0; for (const [, w] of KW) t += w; r *= t; for (const [k, w] of KW) { if (r < w) return k; r -= w; } return 'women'; };
/* cityb.js 的店面：沒有真實店家的「服飾」取個有風格的店名；商圈（車站、SOGO、夜市、中原）多開幾間 */
BQ.gname = (b, j) => { const k = wkind(hh(b.i, j, 5)), L = SNAME[k]; return L[Math.floor(hh(b.i, j, 6) * L.length) % L.length]; };
const HOT = [['station', 430], ['sogo', 330], ['cloth', 230], ['market', 270], ['market2', 270], ['cycu', 300], ['tyStation', 320], ['tyMall', 300], ['tyNight', 230]];
const CONV = { eatery: 1, breakfast: 1, drinks: 1, grocery: 1, shop: 1, laundry: 1, netcafe: 1, scooter: 1 };
BQ.unit = function (type, b, j, busy) {
  if (!busy || !CONV[type] || !b || !G.world || !G.world.anchors) return null; const A = G.world.anchors;
  for (const [id, r] of HOT) { const a = A[id]; if (a && Math.hypot(b.cx - a.x, b.cz - a.z) < r) return hh(b.i, j, 3) < 0.13 ? 'clothes' : null; }
  return null;
};
BQ.kindOf = function (room) {
  if (!room) return 'women'; if (room.bqk) return room.bqk;
  const n = room.name || ''; let k = NAMEK[n];
  if (!k) k = /洋裝|dress/i.test(n) ? 'dress' : /女|淑|lady|girl|內衣|黛安芬|華歌爾|lingerie/i.test(n) ? 'women' : /西服|西裝|suit/i.test(n) ? 'formal' : /運動|sport|體育|球|跑/i.test(n) ? 'sport' : /男|紳士|\bmen\b/i.test(n) ? 'men' : /潮|street|街頭|古著/i.test(n) ? 'street' : /成衣|平價|特價|童裝|家庭|NET|UNIQLO|GU|H&M|ZARA|GAP/i.test(n) ? 'budget' : wkind(hh(Math.round(room.x || 0), Math.round(room.z || 0), 9));
  return (room.bqk = k);
};
BQ.KIND = KIND;
const genderOf = () => { const c = charOf(); return c && c.look.female ? 'f' : 'm'; };
BQ.forG = (room, g) => { const K = KIND[BQ.kindOf(room)]; return K.g === '*' || K.g === (g || genderOf()); };

/* ===================== 一套套的衣服：款式（真人身體）＋腿＋裙子＋顏色＋花樣，每家店從這裡挑 20 套以上 ===================== */
const C = { white: 0xf0f0f0, black: 0x1c1c1e, grey: 0x8a8f98, dgrey: 0x55585e, red: 0xc0392b, wine: 0x6b2a2a, pink: 0xf08fb0, rose: 0xd0506a, cream: 0xf4e4d0, beige: 0xd8c098, khaki: 0x9c8a66, camel: 0xb08a5a, brown: 0x6b4a2a, navy: 0x26364f, blue: 0x2c4f8a, lblue: 0x5b7fa8, sky: 0x9cc0e0, mint: 0x9cc8a8, green: 0x2e7d32, dgreen: 0x2e5d3a, olive: 0x6b6b3a, yellow: 0xe8b923, orange: 0xe67e22, purple: 0x7d3c98, lav: 0xc8b0e0, denim: 0x2b3a55, ldenim: 0x6a88b0, gold: 0xc8a060, ivory: 0xe8e4dc };
const CN = { white: '白', black: '黑', grey: '灰', dgrey: '深灰', red: '紅', wine: '酒紅', pink: '粉紅', rose: '玫瑰', cream: '米白', beige: '米', khaki: '卡其', camel: '駝', brown: '咖啡', navy: '藏青', blue: '藍', lblue: '淺藍', sky: '天藍', mint: '薄荷綠', green: '綠', dgreen: '墨綠', olive: '橄欖綠', yellow: '黃', orange: '橘', purple: '紫', lav: '薰衣草', denim: '深藍', ldenim: '淺藍', gold: '金', ivory: '象牙白' };
const FA3 = 'Female_Adult_03', FA1 = 'Female_Adult_01', FA9 = 'Female_Adult_09', FA12 = 'Female_Adult_12', FB = 'Business_Female_01';
const MA9 = 'Male_Adult_09', MA1 = 'Male_Adult_01', MA6 = 'Male_Adult_06', MDL = 'Delivery_Male_01', MA12 = 'Male_Adult_12', MA3 = 'Male_Adult_03', MB = 'Business_Male_01';
const cv = k => k == null ? null : typeof k === 'number' ? k : C[k];
const SK = (k, c, p, c2, c3) => { const o = { k, c: cv(c) }; if (p) o.p = p; if (c2) o.c2 = cv(c2); if (c3) o.c3 = cv(c3); return o; }; // 裙子：款式、顏色、花樣
const PT = (p, c2, c3) => { const o = { p }; if (c2) o.c2 = cv(c2); if (c3) o.c3 = cv(c3); return o; }; // 上衣／褲子的花樣
const nm = k => CN[k] ? CN[k] + (CN[k].length === 1 ? '色' : '') : '';
const TPLS = [], TV = {}, VAR = BQ.VAR = {};
const O = (id, g, tags, price, vs, fn) => { const t = { id, g, tags, price, vs, n: vs.length }; TPLS.push(t); TV[id] = t; vs.forEach((v, i) => { const [name, rb] = fn(v), vid = id + ':' + i; for (const k in rb) if (rb[k] === undefined) delete rb[k]; VAR[vid] = { k: 'o', v: vid, t: id, g, tags, name, price, rb }; }); };
// ---- 女生：洋裝 ----
O('fcd', 'f', ['dress'], 690, ['red', 'black', 'white', 'pink', 'navy', 'yellow', 'mint'], c => [nm(c) + '細肩洋裝', { body: FA3, shirt: cv(c), sk: SK('mini', c) }]);
O('fld', 'f', ['dress', 'street'], 790, ['black', 'red', 'wine', 'white', 'navy', 'pink'], c => [nm(c) + '低胸超短洋裝', { body: FA3, shirt: cv(c), neck: 'sw', sk: SK('micro', c) }]);
O('flx', 'f', ['dress'], 990, ['black', 'wine', 'red', 'navy'], c => [nm(c) + '低胸長洋裝', { body: FA3, shirt: cv(c), neck: 'sw', sk: SK('maxi', c) }]);
O('fcm', 'f', ['dress'], 890, ['wine', 'black', 'navy', 'mint', 'lav'], c => [nm(c) + '細肩長洋裝', { body: FA3, shirt: cv(c), sk: SK('maxi', c) }]);
O('ffl', 'f', ['dress'], 990, [['cream', 'rose', 'yellow', 'midi', '米白'], ['navy', 'white', 'yellow', 'maxi', '藏青'], ['pink', 'white', 'yellow', 'mini', '粉紅'], ['black', 'rose', 'yellow', 'midi', '黑底'], ['yellow', 'white', 'orange', 'maxi', '黃色']],
  ([c, c2, c3, k, n]) => [n + '碎花' + (k === 'maxi' ? '長洋裝' : k === 'mini' ? '短洋裝' : '洋裝'), { body: FA3, shirt: cv(c), tp: PT('floral', c2, c3), sk: SK(k, c, 'floral', c2, c3) }]);
O('fdt', 'f', ['dress'], 890, [['navy', 'white'], ['red', 'white'], ['black', 'white'], ['white', 'black']], ([c, c2]) => [nm(c) + '點點洋裝', { body: FA3, shirt: cv(c), tp: PT('dot', c2), sk: SK('midi', c, 'dot', c2) }]);
O('fst', 'f', ['dress'], 790, [['white', 'navy', '藍白'], ['white', 'red', '紅白'], ['black', 'white', '黑白']], ([c, c2, n]) => [n + '條紋窄洋裝', { body: FA3, shirt: cv(c), tp: PT('stripe', c2), sk: SK('pencil', c, 'stripe', c2) }]);
O('fsd', 'f', ['dress', 'office'], 990, ['white', 'lblue', 'khaki', 'black', 'pink'], c => [nm(c) + '襯衫洋裝', { body: FA1, shirt: cv(c), sk: SK('midi', c) }]);
O('flp', 'f', ['dress', 'street'], 1090, [['gold', '金色'], ['grey', '灰色']], ([c, n]) => [n + '豹紋洋裝', { body: FA3, shirt: cv(c), tp: PT('leopard', 'black', 'brown'), sk: SK('pencil', c, 'leopard', 'black', 'brown') }]);
// ---- 女生：裙子（短裙、百褶裙、窄裙、傘裙、長裙） ----
O('fsc', 'f', ['skirt'], 890, [['navy', 'dgreen', 'yellow', '藍綠'], ['red', 'black', 'white', '紅黑'], ['grey', 'navy', 'white', '灰藍'], ['camel', 'brown', 'cream', '駝色'], ['dgreen', 'navy', 'red', '墨綠']],
  ([c, c2, c3, n]) => ['白襯衫＋' + n + '格紋百褶裙', { body: FA1, shirt: C.white, sk: SK('pleat', c, 'plaid', c2, c3) }]);
O('fcdm', 'f', ['skirt', 'street'], 690, ['white', 'black', 'pink', 'yellow', 'red'], c => [nm(c) + '背心＋牛仔短裙', { body: FA3, shirt: cv(c), sk: SK('mini', 'denim', 'denim') }]);
O('flmc', 'f', ['skirt', 'street'], 790, [['black', SK('micro', 'denim', 'denim'), '牛仔鬚邊超短裙'], ['red', SK('micro', 'black'), '黑色超短裙'], ['white', SK('micropl', 'black'), '黑色超短百褶裙'], ['pink', SK('micropl', 'white'), '白色超短百褶裙']], ([c, s, n]) => [nm(c) + '低胸背心＋' + n, { body: FA3, shirt: cv(c), neck: 'sw', sk: s }]);
O('fvkm', 'f', ['skirt', 'knit', 'street'], 1190, [['black', SK('micropl', 'red', 'plaid', 'black', 'white'), '紅黑格紋超短百褶裙'], ['cream', SK('micro', 'camel'), '駝色超短裙'], ['wine', SK('micro', 'black'), '黑色超短裙'], ['grey', SK('micropl', 'navy', 'plaid', 'dgreen', 'yellow'), '藍綠格紋超短百褶裙']], ([c, s, n]) => [nm(c) + '深V針織背心＋' + n, { body: FA3, shirt: cv(c), tp: PT('knit'), neck: 'v', sk: s }]);
O('fsvm', 'f', ['skirt', 'street', 'office'], 990, [['white', 'black'], ['black', 'wine'], ['sky', 'navy']], ([c, b]) => [nm(c) + '深V襯衫＋' + nm(b) + '超短裙', { body: FA1, shirt: cv(c), neck: 'v', sk: SK('micro', b) }]);
O('fcp', 'f', ['skirt'], 690, ['white', 'pink', 'lav', 'sky'], c => [nm(c) + '背心＋黑色百褶裙', { body: FA3, shirt: cv(c), sk: SK('pleat', 'black') }]);
O('fos', 'f', ['skirt', 'office'], 890, [['white', 'black'], ['sky', 'navy'], ['pink', 'grey'], ['cream', 'khaki'], ['white', 'navy', 'pin']],
  ([c, c2, p]) => [(p ? '細條紋' : nm(c)) + '襯衫＋' + nm(c2) + '窄裙', { body: FA1, shirt: cv(c), tp: p ? PT('pin', c2) : undefined, sk: SK('pencil', c2) }]);
O('fks', 'f', ['skirt', 'knit'], 1190, [['cream', 'wine', 'dot', 'white'], ['grey', 'black'], ['pink', 'white'], ['beige', 'navy', 'plaid', 'dgreen', 'yellow'], ['lav', 'dgrey', 'check', 'grey']],
  ([c, s, p, c2, c3]) => [nm(c) + '針織衫＋' + (p === 'dot' ? '點點' : p ? '格紋' : nm(s)) + '傘裙', { body: FA9, shirt: cv(c), tp: PT('knit'), sk: SK('midi', s, p, c2, c3) }]);
O('fkm', 'f', ['skirt', 'knit'], 1290, [['cream', 'navy', 'white', 'yellow'], ['beige', 'cream', 'rose', 'green'], ['white', 'black', 'rose', 'yellow']], ([c, s, c2, c3]) => [nm(c) + '針織衫＋碎花長裙', { body: FA9, shirt: cv(c), tp: PT('knit'), sk: SK('maxi', s, 'floral', c2, c3) }]);
O('fhs', 'f', ['skirt', 'street'], 990, [['grey', SK('mini', 'denim', 'denim'), null, '牛仔短裙'], ['pink', SK('pleat', 'black'), 'black', '黑百褶裙＋褲襪'], ['black', SK('pleat', 'red', 'plaid', 'black', 'white'), null, '紅格紋百褶裙'], ['white', SK('pleat', 'grey'), null, '灰色百褶裙'], ['mint', SK('mini', 'white'), null, '白色短裙']],
  ([c, s, tg, n]) => [nm(c) + '帽T＋' + n, { body: FA12, shirt: cv(c), sk: s, tights: tg ? cv(tg) : undefined }]);
O('fss', 'f', ['suit', 'office'], 2600, [['grey', 'black'], ['navy', 'black'], ['black', 'black'], ['ivory', null], ['wine', null], ['khaki', null]], ([c, tg]) => [nm(c) + '窄裙套裝', { body: FB, shirt: cv(c), sk: SK('pencil', c), tights: tg ? cv(tg) : undefined }]);
O('flm', 'f', ['skirt', 'street'], 790, ['black', 'white'], c => [nm(c) + '背心＋豹紋短裙', { body: FA3, shirt: cv(c), sk: SK('mini', 'gold', 'leopard', 'black', 'brown') }]);
O('fcam', 'f', ['skirt', 'street'], 790, ['black', 'white', 'khaki', 'olive'], c => [nm(c) + '背心＋迷彩短裙', { body: FA3, shirt: cv(c), sk: SK('mini', 'olive', 'camo', 'khaki', 'brown') }]);
O('fdm', 'f', ['skirt'], 990, [['red', '紅格子'], ['navy', '藍格子'], ['black', '黑格子']], ([c, n]) => [n + '襯衫＋牛仔長裙', { body: FA1, shirt: C.white, tp: PT('check', c), sk: SK('maxi', 'ldenim', 'denim') }]);
// ---- 女生：褲裝（牛仔褲、長褲、短褲、套裝） ----
O('fcj', 'f', ['pants'], 790, [['white', null], ['black', 'ldenim'], ['red', null], ['pink', 'denim'], ['mint', null], ['yellow', 'denim']], ([c, j]) => [nm(c) + '背心＋' + (j === 'ldenim' ? '淺色' : j ? '深色' : '') + '牛仔褲', { body: FA3, legs: FA1, shirt: cv(c), pants: cv(j) }]);
O('fsj', 'f', ['pants', 'shirt'], 790, [['white', null, null, '白'], ['sky', 'pin', 'white', '細條紋'], ['white', 'check', 'red', '紅格子'], ['cream', 'floral', 'rose', '碎花'], ['navy', 'dot', 'white', '點點']],
  ([c, p, c2, n]) => [n + '襯衫＋牛仔褲', { body: FA1, shirt: cv(c), tp: p ? PT(p, c2, 'yellow') : undefined }]);
O('fsp', 'f', ['pants', 'office'], 890, [['white', 'black'], ['sky', 'khaki'], ['pink', 'white'], ['lav', 'navy']], ([c, b]) => [nm(c) + '襯衫＋' + nm(b) + '長褲', { body: FA1, legs: FA3, shirt: cv(c), pants: cv(b) }]);
O('fkp', 'f', ['pants', 'knit'], 1190, [['cream', 'black'], ['grey', 'khaki'], ['pink', 'jeans'], ['navy', 'white']], ([c, b]) => [nm(c) + '針織衫＋' + (b === 'jeans' ? '牛仔褲' : nm(b) + '長褲'), { body: FA9, legs: b === 'jeans' ? FA1 : undefined, shirt: cv(c), tp: PT('knit'), pants: b === 'jeans' ? null : cv(b) }]);
O('fhsh', 'f', ['pants', 'street'], 890, [['black', null], ['grey', 'black'], ['pink', 'white'], ['olive', 'khaki', 'camo'], ['navy', 'ldenim']],
  ([c, b, p]) => [(p ? '迷彩' : nm(c)) + '帽T＋' + (b ? nm(b) : '牛仔') + '短褲', { body: FA12, shirt: cv(c), tp: p ? PT('camo', 'khaki', 'brown') : undefined, pants: cv(b) }]);
O('fcsh', 'f', ['pants', 'street'], 690, ['white', 'black', 'yellow', 'red', 'mint'], c => [nm(c) + '背心＋牛仔短褲', { body: FA3, legs: FA12, shirt: cv(c) }]);
O('fspt', 'f', ['suit', 'office'], 2600, ['grey', 'navy', 'black', 'beige', 'wine'], c => [nm(c) + '褲裝套裝', { body: FB, shirt: cv(c), pants: cv(c) }]);
O('fcbp', 'f', ['pants'], 590, [['white', 'black'], ['red', 'white'], ['lav', 'grey'], ['black', 'khaki']], ([c, b]) => [nm(c) + '背心＋' + nm(b) + '長褲', { body: FA3, shirt: cv(c), pants: cv(b) }]);
// ---- 女生：運動服 ----
O('ftr', 'f', ['sport'], 1290, ['navy', 'black', 'red', 'grey', 'pink', 'green'], c => [nm(c) + '運動外套＋運動褲', { body: FA12, legs: FA3, shirt: cv(c), pants: cv(c), bp: PT('track', 'white') }]);
O('ftl', 'f', ['sport'], 790, ['pink', 'mint', 'yellow', 'purple', 'orange', 'white'], c => [nm(c) + '運動背心＋緊身褲', { body: FA3, shirt: cv(c), pants: C.black }]);
O('fts', 'f', ['sport'], 690, [['pink', 'black'], ['sky', 'navy'], ['yellow', 'black'], ['white', 'red']], ([c, b]) => [nm(c) + '運動背心＋' + nm(b) + '運動短褲', { body: FA3, legs: FA12, shirt: cv(c), pants: cv(b) }]);
O('fhl', 'f', ['sport', 'street'], 990, ['grey', 'black', 'pink', 'lav', 'mint'], c => [nm(c) + '帽T＋緊身褲', { body: FA12, legs: FA3, shirt: cv(c), pants: C.black }]);
// ---- 男生 ----
O('mtj', 'm', ['casual', 'street'], 590, [['white', null], ['black', 'denim'], ['grey', null], ['red', 'denim'], ['navy', 'ldenim'], ['yellow', null], ['green', 'denim'], ['orange', 'ldenim']], ([c, j]) => [nm(c) + 'T恤＋' + (j === 'ldenim' ? '淺色' : '') + '牛仔褲', { body: MA9, shirt: cv(c), pants: cv(j) }]);
O('mtp', 'm', ['casual'], 590, [['white', 'khaki'], ['black', 'black'], ['navy', 'grey'], ['grey', 'black']], ([c, b]) => [nm(c) + 'T恤＋' + nm(b) + '長褲', { body: MA9, shirt: cv(c), pants: cv(b) }]);
O('mst', 'm', ['casual'], 690, [['white', 'navy', 'khaki', '藍白'], ['white', 'red', null, '紅白'], ['white', 'black', 'black', '黑白']], ([c, c2, b, n]) => [n + '條紋T恤＋' + (b ? nm(b) + '長褲' : '牛仔褲'), { body: MA9, shirt: cv(c), tp: PT('stripe', c2), pants: cv(b) }]);
O('mct', 'm', ['street'], 790, [['olive', 'khaki', 'brown', 'black', '綠'], ['grey', 'dgrey', 'white', 'khaki', '灰'], ['beige', 'camel', 'brown', null, '沙漠']], ([c, c2, c3, b, n]) => [n + '迷彩T恤＋' + (b ? nm(b) + '長褲' : '牛仔褲'), { body: MA9, shirt: cv(c), tp: PT('camo', c2, c3), pants: cv(b) }]);
O('mpo', 'm', ['casual', 'sport'], 790, [[null, null], ['white', 'khaki'], ['navy', 'white'], ['red', 'navy'], ['green', 'khaki'], ['yellow', 'navy']], ([c, b]) => [(c ? nm(c) : '條紋') + 'POLO衫＋' + (b ? nm(b) : '') + '短褲', { body: MA1, shirt: cv(c), pants: cv(b) }]);
O('mjy', 'm', ['sport'], 890, [['navy', 'white', 'white'], ['red', 'black', 'black'], ['green', 'white', 'white'], ['yellow', 'navy', 'navy'], ['orange', 'white', 'black']], ([c, c2, b]) => [nm(c) + '球衣＋' + nm(b) + '短褲', { body: MA1, shirt: cv(c), tp: PT('wide', c2), pants: cv(b) }]);
O('mhe', 'm', ['casual'], 690, [null, 'dgreen', 'wine', 'grey', 'navy'], c => [(c ? nm(c) : '') + '亨利衫＋牛仔褲', { body: MA6, shirt: cv(c) }]);
O('mch', 'm', ['casual', 'street'], 890, [[null, null], ['red', 'black'], ['blue', 'khaki'], ['green', null]], ([c, b]) => [(c ? nm(c) : '') + '格子襯衫＋' + (b ? nm(b) + '長褲' : '牛仔褲'), { body: MDL, shirt: cv(c), pants: cv(b) }]);
O('mpl', 'm', ['street'], 990, [['red', 'black', 'white', '紅黑'], ['navy', 'dgreen', 'yellow', '藍綠'], ['grey', 'black', 'red', '灰']], ([c, c2, c3, n]) => [n + '格紋襯衫＋牛仔褲', { body: MDL, shirt: cv(c), tp: PT('plaid', c2, c3) }]);
O('mdj', 'm', ['street'], 1490, [[null, null], ['black', 'black'], ['khaki', null], ['dgreen', 'khaki'], ['wine', 'black']], ([c, b]) => [(c ? nm(c) + '外套' : '牛仔外套') + '＋白T' + (b ? '＋' + nm(b) + '長褲' : ''), { body: MA12, shirt: cv(c), pants: cv(b) }]);
O('mcj', 'm', ['street'], 1590, [['olive', 'khaki', 'brown', '綠'], ['grey', 'dgrey', 'white', '灰']], ([c, c2, c3, n]) => [n + '迷彩外套＋白T', { body: MA12, shirt: cv(c), tp: PT('camo', c2, c3) }]);
O('mbl', 'm', ['office', 'suit'], 1990, [[null, null], ['navy', 'khaki'], ['grey', 'black'], ['beige', 'navy'], ['black', 'grey'], ['wine', 'black']], ([c, b]) => [(c ? nm(c) : '') + '西裝外套＋' + (b ? nm(b) + '長褲' : '襯衫'), { body: MA3, shirt: cv(c), pants: cv(b) }]);
O('mcb', 'm', ['office', 'suit'], 2290, [['grey', 'check', 'dgrey', '灰格'], ['camel', 'check', 'brown', '咖啡格'], ['navy', 'plaid', 'dgreen', '藍綠格']], ([c, p, c2, n]) => [n + '紋西裝外套', { body: MA3, shirt: cv(c), tp: PT(p, c2, 'wine') }]);
O('msu', 'm', ['suit', 'office'], 3200, [null, 'grey', 'navy', 'black', 'beige', 'dgrey'], c => [(c ? nm(c) + '整套西裝' : '整套西裝＋領帶'), { body: MB, shirt: cv(c), pants: cv(c) }]);
O('mps', 'm', ['suit', 'office'], 3600, [['navy', 'grey'], ['dgrey', 'white'], ['black', 'grey']], ([c, c2]) => [nm(c) + '細條紋西裝', { body: MB, shirt: cv(c), pants: cv(c), tp: PT('pin', c2), bp: PT('pin', c2) }]);
O('mtr', 'm', ['sport', 'street'], 990, ['navy', 'black', 'red', 'grey', 'green', 'blue'], c => [nm(c) + '運動T＋運動褲', { body: MA9, shirt: cv(c), pants: cv(c), bp: PT('track', 'white') }]);
O('mht', 'm', ['sport'], 890, [['grey', 'black'], ['navy', 'navy'], ['white', 'grey'], ['black', 'black']], ([c, b]) => [nm(c) + '長袖運動衫＋運動褲', { body: MA6, shirt: cv(c), pants: cv(b), bp: PT('track', 'white') }]);
O('mos', 'm', ['office'], 1090, ['white', 'sky', 'pink', 'grey'], c => [nm(c) + '細格襯衫＋西裝褲', { body: MDL, shirt: cv(c), pants: C.dgrey }]);
BQ.TPLS = TPLS;
/* 這家店賣哪些（店的種類＋位置決定，每家都不一樣；同一家每次都一樣） */
const CAT = {};
BQ.cat = function (room, g) {
  g = g || genderOf(); const kind = BQ.kindOf(room), K = KIND[kind], seed = Math.round((room.x || 0) * 7 + (room.z || 0) * 13), key = kind + g + seed;
  if (CAT[key]) return CAT[key];
  if (K.g !== '*' && K.g !== g) return (CAT[key] = []);
  const ts = TPLS.filter(t => t.g === g && (!K.tags || t.tags.some(x => K.tags.indexOf(x) >= 0))).map((t, i) => [hh(seed, i, 21), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const total = ts.reduce((s, t) => s + t.n, 0), n = Math.min(total, 20 + Math.floor(hh(seed, 1, 22) * 7)), used = new Set(), out = [];
  for (let q = 0; out.length < n && q < 4000; q++) { const t = ts[q % ts.length], v0 = Math.floor(hh(seed, q, 23) * t.n); // 一輪一輪地從每個款式挑一個顏色（款式盡量多樣）
    for (let d = 0; d < t.n; d++) { const id = t.id + ':' + ((v0 + d) % t.n); if (!used.has(id)) { used.add(id); out.push(VAR[id]); break; } } }
  const f = K.cheap || 1, items = out.map(v => Object.assign({}, v, { price: Math.max(190, Math.round(v.price * f * (0.88 + 0.24 * hh(seed, shash(v.v), 24)) / 100) * 100 - 10) }));
  items.sort((a, b) => TPLS.indexOf(TV[a.t]) - TPLS.indexOf(TV[b.t]) || a.v.localeCompare(b.v)); // 同一類的排在一起
  return (CAT[key] = items);
};
/* ===================== 單件：上衣、褲子／裙子（跟現在穿的任何一件搭；換的是衣服本身，不是只換顏色） =====================
   上衣＝換上半身的真人模型（背心、襯衫、針織衫、帽T、西裝外套…）＋顏色＋花樣；褲裙＝換腿（牛仔褲、長褲、短褲、西裝褲、運動褲）或改穿裙子。 */
const TU = BQ.TU = {}, STPL = BQ.STPL = [];
const S = (k, id, g, tags, price, vs, fn) => { const t = { k, id, g, tags, price, n: vs.length }; STPL.push(t); vs.forEach((v, i) => { const [name, rb] = fn(v), vid = id + ':' + i; for (const q in rb) if (rb[q] === undefined) delete rb[q]; TU[k + ':' + vid] = { k, v: vid, t: id, g, tags, name, price, rb }; }); };
const TOP = (...a) => S('t', ...a), BOT = (...a) => S('u', ...a);
// ---- 女生上衣 ----
TOP('ftk', 'f', ['casual', 'street', 'sport', 'dress', 'skirt'], 290, [null, 'white', 'black', 'red', 'pink', 'mint', 'yellow', 'sky', 'lav', 'navy'], c => [c ? nm(c) + '細肩背心' : '紫色綁帶背心', { body: FA3, shirt: cv(c) }]);
TOP('ftkp', 'f', ['casual', 'street', 'dress', 'skirt'], 390, [['white', 'stripe', 'navy', null, '藍白條紋'], ['cream', 'floral', 'rose', 'yellow', '碎花'], ['navy', 'dot', 'white', null, '點點'], ['gold', 'leopard', 'black', 'brown', '豹紋']], ([c, p, c2, c3, n]) => [n + '細肩背心', { body: FA3, shirt: cv(c), tp: PT(p, c2, c3) }]);
TOP('ftkl', 'f', ['casual', 'street', 'dress', 'skirt'], 390, ['black', 'red', 'white', 'wine', 'pink', 'navy', 'gold'], c => [nm(c) + '低胸細肩背心', { body: FA3, shirt: cv(c), neck: 'sw' }]);
TOP('ftku', 'f', ['casual', 'street', 'sport'], 350, ['white', 'black', 'grey', 'mint', 'lav'], c => [nm(c) + '低圓領背心', { body: FA3, shirt: cv(c), neck: 'u' }]);
TOP('fsh', 'f', ['office', 'shirt', 'casual', 'skirt'], 490, [null, 'white', 'sky', 'lblue', 'khaki', 'black', 'lav'], c => [c ? nm(c) + '襯衫' : '粉紅短袖襯衫', { body: FA1, shirt: cv(c) }]);
TOP('fshp', 'f', ['office', 'shirt', 'casual', 'skirt', 'street'], 590, [['sky', 'pin', 'navy', '細條紋'], ['white', 'check', 'red', '紅格子'], ['cream', 'floral', 'rose', '碎花'], ['navy', 'dot', 'white', '點點']], ([c, p, c2, n]) => [n + '襯衫', { body: FA1, shirt: cv(c), tp: PT(p, c2, 'yellow') }]);
TOP('fshv', 'f', ['shirt', 'street', 'skirt'], 590, ['white', 'black', 'wine', 'sky', 'pink'], c => [nm(c) + '深V襯衫', { body: FA1, shirt: cv(c), neck: 'v' }]);
TOP('fkn', 'f', ['knit', 'office', 'skirt', 'casual'], 790, [null, 'cream', 'grey', 'pink', 'navy', 'beige', 'lav'], c => [c ? nm(c) + '針織開襟衫' : '咖啡色針織開襟衫', c ? { body: FA9, shirt: cv(c), tp: PT('knit') } : { body: FA9 }]);
TOP('fknv', 'f', ['knit', 'skirt', 'street'], 890, ['black', 'cream', 'wine', 'grey', 'pink'], c => [nm(c) + '深V針織背心', { body: FA3, shirt: cv(c), tp: PT('knit'), neck: 'v' }]);
TOP('fho', 'f', ['street', 'sport', 'casual'], 690, [null, 'grey', 'pink', 'lav', 'mint', 'white', 'navy', 'red'], c => [c ? nm(c) + '帽T' : '黑色螢光綠帽T', { body: FA12, shirt: cv(c) }]);
TOP('fhoc', 'f', ['street'], 790, [['olive', 'khaki', 'brown', '綠'], ['grey', 'dgrey', 'white', '灰']], ([c, c2, c3, n]) => [n + '迷彩帽T', { body: FA12, shirt: cv(c), tp: PT('camo', c2, c3) }]);
TOP('fbz', 'f', ['suit', 'office'], 1690, [null, 'grey', 'navy', 'ivory', 'wine', 'khaki'], c => [c ? nm(c) + '西裝外套' : '黑色西裝外套', { body: FB, shirt: cv(c) }]);
// ---- 女生褲子 ----
BOT('fjn', 'f', ['casual', 'street', 'pants'], 690, [null, 'denim', 'black'], c => [c === 'denim' ? '深藍牛仔褲' : c ? '黑色牛仔褲' : '淺色牛仔褲', { legs: FA1, pants: cv(c) }]);
BOT('fsl', 'f', ['casual', 'office', 'sport', 'pants'], 590, [null, 'white', 'khaki', 'navy', 'grey', 'wine', 'beige'], c => [(c ? nm(c) : '黑色') + '合身長褲', { legs: FA3, pants: cv(c) }]);
BOT('fst', 'f', ['office', 'knit', 'casual', 'pants'], 790, [null, 'khaki', 'grey', 'navy', 'camel'], c => [(c ? nm(c) : '黑色') + '直筒長褲', { legs: FA9, pants: cv(c) }]);
BOT('fwd', 'f', ['suit', 'office'], 1290, [null, 'grey', 'navy', 'beige', 'ivory'], c => [(c ? nm(c) : '黑色') + '西裝寬褲', { legs: FB, pants: cv(c) }]);
BOT('fsr', 'f', ['street', 'sport', 'casual', 'pants'], 590, [null, 'black', 'khaki', 'white', 'pink'], c => [c ? nm(c) + '反摺短褲' : '牛仔反摺短褲', { legs: FA12, pants: cv(c) }]);
BOT('ftp', 'f', ['sport', 'street'], 690, ['navy', 'black', 'red', 'grey', 'pink'], c => [nm(c) + '運動褲', { legs: FA3, pants: cv(c), bp: PT('track', 'white') }]);
// ---- 女生裙子 ----
BOT('fmn', 'f', ['skirt', 'street', 'dress'], 490, ['black', 'white', 'red', 'pink', 'navy', 'camel'], c => [nm(c) + '短裙', { sk: SK('mini', c) }]);
BOT('fmnp', 'f', ['skirt', 'street'], 590, [['denim', 'denim', null, null, '牛仔短裙'], ['gold', 'leopard', 'black', 'brown', '豹紋短裙'], ['olive', 'camo', 'khaki', 'brown', '迷彩短裙']], ([c, p, c2, c3, n]) => [n, { sk: SK('mini', c, p, c2, c3) }]);
BOT('fmc', 'f', ['skirt', 'street', 'dress'], 490, ['black', 'white', 'red', 'pink', 'camel', 'wine'], c => [nm(c) + '超短裙', { sk: SK('micro', c) }]);
BOT('fmcp', 'f', ['skirt', 'street'], 590, [['denim', 'denim', null, null, '牛仔鬚邊超短裙'], ['gold', 'leopard', 'black', 'brown', '豹紋超短裙'], ['red', 'plaid', 'black', 'white', '紅黑格紋超短裙']], ([c, p, c2, c3, n]) => [n, { sk: SK('micro', c, p, c2, c3) }]);
BOT('fmct', 'f', ['skirt', 'street'], 690, [['black', 'black', '黑色'], ['wine', 'black', '酒紅'], ['grey', 'black', '灰色']], ([c, t, n]) => [n + '超短裙＋黑褲襪', { sk: SK('micro', c), tights: cv(t) }]);
BOT('fpl', 'f', ['skirt', 'street', 'sport'], 690, ['black', 'grey', 'navy', 'white'], c => [nm(c) + '百褶裙', { sk: SK('pleat', c) }]);
BOT('fplp', 'f', ['skirt', 'street'], 790, [['navy', 'dgreen', 'yellow', '藍綠'], ['red', 'black', 'white', '紅黑'], ['camel', 'brown', 'cream', '駝色']], ([c, c2, c3, n]) => [n + '格紋百褶裙', { sk: SK('pleat', c, 'plaid', c2, c3) }]);
BOT('fplt', 'f', ['skirt', 'street'], 890, [['black', '黑百褶裙'], ['grey', '灰百褶裙']], ([c, n]) => [n + '＋黑褲襪', { sk: SK('pleat', c), tights: C.black }]);
BOT('fmpl', 'f', ['skirt', 'street', 'sport'], 590, ['black', 'white', 'pink', 'navy', 'grey'], c => [nm(c) + '超短百褶裙', { sk: SK('micropl', c) }]);
BOT('fmplp', 'f', ['skirt', 'street'], 690, [['navy', 'dgreen', 'yellow', '藍綠'], ['red', 'black', 'white', '紅黑'], ['grey', 'navy', 'white', '灰藍']], ([c, c2, c3, n]) => [n + '格紋超短百褶裙', { sk: SK('micropl', c, 'plaid', c2, c3) }]);
BOT('fpc', 'f', ['skirt', 'office', 'suit'], 690, ['black', 'grey', 'navy', 'khaki', 'wine'], c => [nm(c) + '窄裙', { sk: SK('pencil', c) }]);
BOT('fpct', 'f', ['office', 'suit'], 790, [['black', 'black'], ['grey', 'black'], ['navy', 'dgrey']], ([c, t]) => [nm(c) + '窄裙＋褲襪', { sk: SK('pencil', c), tights: cv(t) }]);
BOT('fmd', 'f', ['skirt', 'dress', 'knit'], 790, ['khaki', 'navy', 'rose', 'cream', 'black'], c => [nm(c) + '傘裙', { sk: SK('midi', c) }]);
BOT('fmdp', 'f', ['skirt', 'dress', 'knit'], 890, [['wine', 'dot', 'white', null, '酒紅點點'], ['navy', 'plaid', 'dgreen', 'yellow', '藍綠格紋'], ['dgrey', 'check', 'grey', null, '灰格子']], ([c, p, c2, c3, n]) => [n + '傘裙', { sk: SK('midi', c, p, c2, c3) }]);
BOT('fmx', 'f', ['skirt', 'dress'], 890, ['black', 'navy', 'wine', 'mint', 'cream'], c => [nm(c) + '長裙', { sk: SK('maxi', c) }]);
BOT('fmxp', 'f', ['skirt', 'dress', 'knit'], 990, [['navy', 'floral', 'white', 'yellow', '藏青碎花'], ['cream', 'floral', 'rose', 'green', '米白碎花'], ['ldenim', 'denim', null, null, '牛仔']], ([c, p, c2, c3, n]) => [n + '長裙', { sk: SK('maxi', c, p, c2, c3) }]);
// ---- 男生上衣 ----
TOP('mte', 'm', ['casual', 'street', 'sport'], 290, [null, 'white', 'black', 'grey', 'red', 'yellow', 'green', 'orange'], c => [c ? nm(c) + 'T恤' : '藏青印花T恤', { body: MA9, shirt: cv(c) }]);
TOP('mtep', 'm', ['casual', 'street'], 390, [['white', 'stripe', 'navy', null, '藍白條紋'], ['white', 'stripe', 'red', null, '紅白條紋'], ['olive', 'camo', 'khaki', 'brown', '綠迷彩'], ['grey', 'camo', 'dgrey', 'white', '灰迷彩']], ([c, p, c2, c3, n]) => [n + 'T恤', { body: MA9, shirt: cv(c), tp: PT(p, c2, c3) }]);
TOP('mpo', 'm', ['casual', 'sport'], 590, [null, 'white', 'navy', 'red', 'green', 'yellow'], c => [c ? nm(c) + 'POLO衫' : '條紋POLO衫', { body: MA1, shirt: cv(c) }]);
TOP('mjy', 'm', ['sport'], 690, [['navy', 'white'], ['red', 'black'], ['green', 'white'], ['yellow', 'navy']], ([c, c2]) => [nm(c) + '球衣', { body: MA1, shirt: cv(c), tp: PT('wide', c2) }]);
TOP('mhe', 'm', ['casual', 'sport'], 590, [null, 'dgreen', 'wine', 'grey', 'navy', 'black'], c => [c ? nm(c) + '亨利衫' : '紅色亨利衫', { body: MA6, shirt: cv(c) }]);
TOP('mch', 'm', ['casual', 'street'], 690, [null, 'blue', 'green', 'black'], c => [(c ? CN[c] : '紅') + '格子襯衫', { body: MDL, shirt: cv(c) }]);
TOP('mchp', 'm', ['street', 'casual'], 790, [['red', 'black', 'white', '紅黑'], ['navy', 'dgreen', 'yellow', '藍綠'], ['grey', 'black', 'red', '灰']], ([c, c2, c3, n]) => [n + '格紋襯衫', { body: MDL, shirt: cv(c), tp: PT('plaid', c2, c3) }]);
TOP('mos', 'm', ['office'], 790, ['white', 'sky', 'pink', 'grey'], c => [nm(c) + '細格襯衫', { body: MDL, shirt: cv(c) }]);
TOP('mjk', 'm', ['street'], 1290, [null, 'black', 'khaki', 'dgreen', 'wine'], c => [c ? nm(c) + '外套＋白T' : '牛仔外套＋白T', { body: MA12, shirt: cv(c) }]);
TOP('mjkc', 'm', ['street'], 1390, [['olive', 'khaki', 'brown', '綠'], ['grey', 'dgrey', 'white', '灰']], ([c, c2, c3, n]) => [n + '迷彩外套＋白T', { body: MA12, shirt: cv(c), tp: PT('camo', c2, c3) }]);
TOP('mbz', 'm', ['office', 'suit'], 1590, [null, 'navy', 'grey', 'beige', 'black', 'wine'], c => [c ? nm(c) + '西裝外套' : '格紋西裝外套', { body: MA3, shirt: cv(c) }]);
TOP('msu', 'm', ['suit', 'office'], 1990, [null, 'grey', 'navy', 'beige', 'dgrey'], c => [c ? nm(c) + '西裝外套＋領帶' : '黑西裝外套＋紅領帶', { body: MB, shirt: cv(c) }]);
// ---- 男生褲子 ----
BOT('mjn', 'm', ['casual', 'street'], 590, [null, 'denim', 'black'], c => [c === 'denim' ? '深藍牛仔褲' : c ? '黑色牛仔褲' : '淺色牛仔褲', { legs: MA9, pants: cv(c) }]);
BOT('mjd', 'm', ['casual', 'street'], 690, [null], () => ['深色直筒牛仔褲', { legs: MA6 }]);
BOT('mjr', 'm', ['street'], 890, [null], () => ['反摺牛仔褲＋工作靴', { legs: MDL }]);
BOT('mcn', 'm', ['casual', 'office'], 590, ['khaki', 'black', 'grey', 'navy', 'beige'], c => [nm(c) + '休閒長褲', { legs: MA9, pants: cv(c) }]);
BOT('msr', 'm', ['casual', 'sport', 'street'], 490, [null, 'white', 'navy', 'black', 'grey'], c => [(c ? nm(c) : '卡其') + '短褲', { legs: MA1, pants: cv(c) }]);
BOT('msp', 'm', ['suit', 'office'], 990, [null, 'grey', 'navy', 'beige', 'dgrey'], c => [(c ? nm(c) : '黑色') + '西裝褲', { legs: MB, pants: cv(c) }]);
BOT('mtp', 'm', ['sport', 'street'], 590, ['navy', 'black', 'red', 'grey'], c => [nm(c) + '運動褲', { legs: MA9, pants: cv(c), bp: PT('track', 'white') }]);
/* 這家店賣哪些單件（跟整套一樣：店的種類決定賣哪類，每個款式至少挑一個顏色，同一家每次都一樣） */
const SCAT = {};
BQ.sepCat = function (room, g, k) {
  g = g || genderOf(); const kind = BQ.kindOf(room), K = KIND[kind], seed = Math.round((room.x || 0) * 7 + (room.z || 0) * 13), key = k + kind + g + seed, s0 = k === 't' ? 31 : 41;
  if (SCAT[key]) return SCAT[key];
  if (K.g !== '*' && K.g !== g) return (SCAT[key] = []);
  const ts = STPL.filter(t => t.k === k && t.g === g && (!K.tags || t.tags.some(x => K.tags.indexOf(x) >= 0))).map((t, i) => [hh(seed, i, s0), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  if (!ts.length) return (SCAT[key] = []);
  const total = ts.reduce((n, t) => n + t.n, 0), n = Math.min(total, Math.max(ts.length, 16 + Math.floor(hh(seed, 1, s0 + 1) * 9))), used = new Set(), out = [];
  for (let q = 0; out.length < n && q < 4000; q++) { const t = ts[q % ts.length], v0 = Math.floor(hh(seed, q, s0 + 2) * t.n);
    for (let d = 0; d < t.n; d++) { const id = k + ':' + t.id + ':' + ((v0 + d) % t.n); if (!used.has(id)) { used.add(id); out.push(TU[id]); break; } } }
  const f = K.cheap || 1, items = out.map(v => Object.assign({}, v, { price: Math.max(190, Math.round(v.price * f * (0.88 + 0.24 * hh(seed, shash(v.v), s0 + 3)) / 100) * 100 - 10) }));
  items.sort((a, b) => STPL.findIndex(t => t.k === k && t.id === a.t) - STPL.findIndex(t => t.k === k && t.id === b.t) || a.v.localeCompare(b.v));
  return (SCAT[key] = items);
};
/* 衣服樣本的顏色（清單上的小圓點、店裡模特兒）：沒換色的用原本模型的顏色 */
const hex3 = a => (Math.round(a[0]) << 16) | (Math.round(a[1]) << 8) | Math.round(a[2]);
const stOf = n => { const I = LK() && LK().info && LK().info[n]; return I && I.bs ? I.bs : null; };
BQ.colsOf = function (rb) {
  const s = stOf(rb.body), lg = LK() && LK().legsOf ? LK().legsOf(rb) : rb.legs, sl = stOf(lg || rb.body);
  const top = rb.shirt != null ? rb.shirt : s && s.top ? hex3(s.top.rgb) : 0x888888;
  const bot = rb.sk ? rb.sk.c : rb.pants != null ? rb.pants : sl && sl.bot ? hex3(sl.bot.rgb) : 0x555555;
  return [top, bot];
};
/* 舊版的款式（只有換身體）：衣櫃裡買過的還是可以穿 */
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
const GK = ['legs', 'sk', 'tp', 'bp', 'tights', 'tuck', 'oid', 'neck']; // 整套衣服的欄位（換一套時先清掉）
/* 上半身、下半身各是什麼（比對用）：上衣＝身體模型＋顏色＋花樣；下半身＝裙子（＋褲襪）或是腿的模型＋顏色＋花樣 */
const n0 = x => x == null ? null : x, cl = o => JSON.parse(JSON.stringify(o));
const ptN = t => t ? [t.p, n0(t.c2), n0(t.c3)] : null, skN = k => k ? [k.k, n0(k.c), k.p || null, n0(k.c2), n0(k.c3)] : null;
const topOf = rb => JSON.stringify([rb.body, n0(rb.shirt), ptN(rb.tp), rb.neck || null]); // 領口（低胸、深V）也算上衣的一部分
const botOf = rb => JSON.stringify(rb.sk ? ['sk', skN(rb.sk), n0(rb.tights)] : ['lg', rb.legs || rb.body, n0(rb.pants), ptN(rb.bp), n0(rb.tights)]);
BQ.topOf = topOf; BQ.botOf = botOf;
function setTop(rb, src) { // 只換上衣：下半身照舊（原本的褲子是身體模型自己的腿 → 先記成「別人的腿」，換了身體也還在）
  if (!rb.sk && !rb.legs) rb.legs = rb.body;
  rb.body = src.body; rb.shirt = n0(src.shirt); if (src.tp) rb.tp = cl(src.tp); else delete rb.tp; if (src.neck) rb.neck = src.neck; else delete rb.neck;
  delete rb.tuck; delete rb.oid; if (rb.legs === rb.body) delete rb.legs;
}
function setBot(rb, src) { // 只換褲子／裙子：上衣照舊
  for (const k of ['legs', 'sk', 'bp', 'tights', 'tuck', 'oid']) delete rb[k]; rb.pants = null;
  if (src.sk) rb.sk = cl(src.sk); else { rb.legs = src.legs || src.body; rb.pants = n0(src.pants); if (src.bp) rb.bp = cl(src.bp); }
  if (src.tights != null) rb.tights = src.tights; if (rb.legs === rb.body) delete rb.legs;
}
function wear(rb, it) {
  rb = Object.assign({}, rb);
  if (it.k === 'o') { for (const k of GK) delete rb[k]; rb.shirt = null; rb.pants = null; Object.assign(rb, JSON.parse(JSON.stringify(it.rb))); rb.oid = it.v; }
  else if (it.k === 'b') { for (const k of GK) delete rb[k]; rb.body = it.v; rb.shirt = null; rb.pants = null; }
  else if (it.k === 't') setTop(rb, it.rb);
  else if (it.k === 'u') setBot(rb, it.rb);
  else if (it.k === 'f') rb.shoe = it.v;
  else if (it.k === 'h') { if (it.v) { rb.hat = it.v === 'beaniep' ? 'beanie' : it.v; rb.pom = it.v === 'beaniep'; rb.hatC = it.c; } else { rb.hat = null; rb.pom = false; rb.hatC = null; } }
  else if (it.k === 'g') rb.glass = it.v || null;
  return rb;
}
const idOf = it => it.k + ':' + (it.v === null || it.v === undefined ? '' : it.v) + (it.k === 'h' && it.v ? ':' + it.c : '');
const isOn = (rb, it) => it.k === 'o' ? rb.oid === it.v : it.k === 'b' ? !rb.oid && topOf(rb) === topOf({ body: it.v }) && botOf(rb) === botOf({ body: it.v })
  : it.k === 't' ? topOf(rb) === topOf(it.rb) : it.k === 'u' ? botOf(rb) === botOf(it.rb)
  : it.k === 'f' ? (rb.shoe == null ? null : rb.shoe) === it.v
  : it.k === 'h' ? (it.v ? (rb.hat === (it.v === 'beaniep' ? 'beanie' : it.v) && !!rb.pom === (it.v === 'beaniep') && rb.hatC === it.c) : !rb.hat) : (rb.glass || null) === (it.v || null);
BQ.isOn = isOn; BQ.wear = wear;
/* 把外觀（真人模型的 rb）同步到遠處拼裝人物的欄位，然後換上 */
const SHORTS = { Female_Adult_12: 1, Male_Adult_01: 1 }; // 腿是短褲的模型
function putOn(rb, ward2, commit) { // commit：真的穿上（寫進 P.look、會存檔）；試穿只換模型，不改存檔用的外觀
  const p = P0(), c = charOf(), L = Object.assign({}, p.look);
  L.rb = rb; if (ward2) L.ward = ward2;
  L.shirt = rb.shirt != null ? rb.shirt : (c ? c.look.shirt : L.shirt); L.pants = rb.sk ? rb.sk.c : rb.pants != null ? rb.pants : (c ? c.look.pants : L.pants); rb.ps = L.shirt; rb.pp = L.pants;
  L.bottom = rb.sk ? 'skirt' : SHORTS[rb.legs || rb.body] ? 'shorts' : 'pants'; // 遠處的拼裝人物也穿裙子、短褲
  if (rb.shoe != null) L.shoe = rb.shoe; L.hat = rb.hat === 'cap' ? 'cap' : rb.hat === 'conical' ? 'conical' : null; L.hatColor = rb.hatC || 0x222222; L.glasses = rb.glass || null;
  if (commit) p.look = L; G.ent.relook(p.h, L);
}
function catalog(tab) {
  const c = charOf(), g = c && c.look.female ? 'f' : 'm';
  if (tab === 'b') return BQ.room ? BQ.cat(BQ.room, g) : [];
  if (tab === 'w') { // 衣櫃：角色原本的衣服＋買過的整套
    const w = ward(), out = c ? [{ k: 'b', v: c.av, name: '原本的衣服', price: 0 }] : [];
    for (const id of w) { if (id.indexOf('o:') === 0 && VAR[id.slice(2)] && VAR[id.slice(2)].g === g) out.push(VAR[id.slice(2)]); else if (id.indexOf('b:') === 0 && (!c || id.slice(2) !== c.av)) { const o = BQ.OUTFITS[g].find(q => q[0] === id.slice(2)); if (o) out.push({ k: 'b', v: o[0], name: o[1], price: o[2] }); } }
    for (const id of w) if (TU[id] && TU[id].g === g && TU[id].k === 't') out.push(TU[id]); // 買過的單件：上衣、褲裙
    for (const id of w) if (TU[id] && TU[id].g === g && TU[id].k === 'u') out.push(TU[id]);
    return out;
  }
  if (tab === 's' || tab === 'p') { // 單件：第一個是角色原本的那件（免費換回來）
    const k = tab === 's' ? 't' : 'u', av = c ? c.av : 'Male_Adult_09', o = k === 't' ? { k, v: 'orig', name: '原本的上衣', price: 0, rb: { body: av, shirt: null } } : { k, v: 'orig', name: '原本的' + (SHORTS[av] ? '短褲' : '褲子'), price: 0, rb: { legs: av, pants: null } };
    return [o].concat(BQ.room ? BQ.sepCat(BQ.room, g, k) : []);
  }
  if (tab === 'f') return [{ k: 'f', v: null, name: '原本的鞋子', price: 0 }].concat(BQ.SHOES.map(v => ({ k: 'f', v, name: cn(v) + '色鞋子', price: 390, col: v })));
  if (tab === 'h') { const out = [{ k: 'h', v: null, name: '不戴帽子', price: 0 }]; for (const h of BQ.HATS) for (const col of h[3]) out.push({ k: 'h', v: h[0], c: col, name: (h[0] === 'conical' ? '' : cn(col)) + h[1], price: h[2], col }); return out; }
  return [{ k: 'g', v: null, name: '不戴眼鏡', price: 0 }].concat(BQ.GLASS.map(o => ({ k: 'g', v: o[0], name: o[1], price: o[2] })));
}
BQ.catalog = catalog;
const TABS = [['b', '整套'], ['s', '上衣'], ['p', '褲裙'], ['w', '衣櫃'], ['f', '鞋子'], ['h', '帽子'], ['g', '眼鏡']];

/* ===================== 試穿面板 ===================== */
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function css() {
  if ($('bqcss')) return; const s = document.createElement('style'); s.id = 'bqcss';
  s.textContent = '#bqsel{position:fixed;pointer-events:auto;display:none;z-index:9;right:3vw;top:50%;transform:translateY(-50%);width:min(440px,92vw);max-height:92vh;overflow-y:auto;background:rgba(10,12,18,.9);border:1px solid rgba(255,225,77,.45);border-radius:14px;padding:14px 18px;color:#fff;font-family:inherit;text-shadow:none}'
    + '#bqsel button{font-family:inherit;cursor:pointer;color:#fff;background:rgba(20,24,34,.85);border:1px solid rgba(255,255,255,.35);border-radius:10px;padding:7px 12px;font-size:16px;font-weight:800}#bqsel button:hover{border-color:#ffe14d}'
    + '.bq-h{font-size:21px;font-weight:900;color:#ffe14d;margin-bottom:6px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}.bq-h span{font-size:17px;color:#7dff9b}.bq-h em{flex:1;font-style:normal;font-size:14px;font-weight:700;color:#ffb3d0}.bq-note{grid-column:1/-1;font-size:14px;line-height:1.5;color:#ffd9a0;background:rgba(80,50,10,.5);border-radius:8px;padding:8px 10px}'
    + '.bq-tabs{display:flex;gap:5px;margin:4px 0 10px}#bqsel .bq-tab{flex:1;padding:6px 1px;font-size:14px;min-width:0}#bqsel .bq-tab.on{border-color:#ffe14d;background:rgba(110,80,10,.85);color:#ffe14d}'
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
  const p = P0(), K = KIND[BQ.kindOf(room)]; BQ.on = true; BQ.room = room; BQ.worn = baseRb(); BQ.try = Object.assign({}, BQ.worn); BQ.sel = null; BQ.loading = false; BQ.tab = 'b';
  BQ.msg = BQ.forG(room) ? K.hi : '店員：我們是' + K.label + '，' + (genderOf() === 'f' ? '女生' : '男生') + '的衣服要到別家喔（帽子、眼鏡、鞋子可以看看）。';
  BQ.fp = G.fpv && G.fpv.on; if (BQ.fp) G.fpv.on = false; // 試穿時看第三人稱
  const s = room.bq; if (s) { p.x = s.spot[0]; p.z = s.spot[1]; p.yaw = s.face; } p.speed = 0; p.vy = 0;
  BQ.seed = p.h.seed; p.h.seed = 0.5; // 站好面對鏡頭（不要播「東張西望」的站姿，那個會轉身）
  G.hadLock = false; if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock(); // 放開滑鼠才能點選項（不要觸發暫停）
  G.busy = true; BQ.render();
};
BQ.close = function () {
  const p = P0(); if (!BQ.on) return;
  if (LK().keyOf(BQ.try) !== LK().keyOf(BQ.worn)) putOn(BQ.worn, null, true); // 沒買的脫掉，換回原本的
  BQ.on = false; const el = $('bqsel'); if (el) el.style.display = 'none'; for (const n of BQ.hid) if (n.h && n.h.g) n.h.g.visible = true; BQ.hid.clear(); if (BQ.seed !== undefined) p.h.seed = BQ.seed;
  if (BQ.fp && G.fpv) G.fpv.on = true; G.busy = !!(UI.D || UI.M || UI.T); p.speed = 0;
  UI.sub('（點一下畫面就能繼續走動）', 2);
};
function tryOn(it) { BQ.sel = it; BQ.try = wear(BQ.try, it); putOn(BQ.try); BQ.msg = '試穿中：' + it.name + '…'; BQ.loading = true; BQ.render(); }
/* 這件上衣／下半身是不是已經有了：角色原本的、衣櫃裡買過的單件、整套裡的那一件都算 */
function owns(w, k, sig) {
  const f = k === 't' ? topOf : botOf, c = charOf(); if (c && f({ body: c.av }) === sig) return true;
  for (const id of w) { const rb = id.indexOf('o:') === 0 && VAR[id.slice(2)] ? VAR[id.slice(2)].rb : TU[id] && TU[id].k === k ? TU[id].rb : id.indexOf('b:') === 0 ? { body: id.slice(2) } : null; if (rb && f(rb) === sig) return true; }
  return false;
}
function buy() {
  const it = BQ.sel, p = P0(); if (!it) return;
  const w = ward(), id = idOf(it), own = it.price === 0 || w.has(id);
  if (!own) { if (p.money < it.price) { BQ.msg = '錢不夠（還差 $' + (it.price - p.money) + '）。'; BQ.render(); return; } p.money -= it.price; w.add(id); if (typeof Sfx !== 'undefined' && Sfx.tone) Sfx.tone(880, 0.08, 0.15, 'sine'); }
  // 現在試穿的：上衣、褲裙、鞋子、帽子、眼鏡各自看——已經有的（買過、角色原本的）就穿上，還沒買的退回原本穿的
  const T = BQ.try; let rb = Object.assign({}, BQ.worn);
  if (topOf(T) !== topOf(rb) && owns(w, 't', topOf(T))) setTop(rb, T);
  if (botOf(T) !== botOf(rb) && owns(w, 'u', botOf(T))) setBot(rb, T);
  for (const t of TABS) if ('fhg'.indexOf(t[0]) >= 0) { const cur = catalog(t[0]).find(x => isOn(T, x)); if (cur && (cur.price === 0 || w.has(idOf(cur)))) rb = wear(rb, cur); }
  rb = wear(rb, it);
  if (rb.oid && VAR[rb.oid] && (topOf(VAR[rb.oid].rb) !== topOf(rb) || botOf(VAR[rb.oid].rb) !== botOf(rb))) delete rb.oid; // 已經不是那一整套了
  if (!rb.oid) for (const i2 of w) { const o = i2.indexOf('o:') === 0 && VAR[i2.slice(2)]; if (o && topOf(o.rb) === topOf(rb) && botOf(o.rb) === botOf(rb)) { rb.oid = o.v; break; } } // 剛好搭成買過的一整套
  BQ.worn = rb; BQ.try = Object.assign({}, rb); putOn(rb, Array.from(w), true); G.save && G.save();
  BQ.msg = (own ? '換上了：' : '買了：') + it.name + (own ? '' : '（-$' + it.price + '）') + '，已經存檔。'; BQ.render();
}
const hx = c => '#' + (c >>> 0).toString(16).padStart(6, '0');
function swOf(it) { // 單件的小圓點：主色（沒換色的用模型原本的顏色），有花樣的半邊是花樣的顏色
  const r = it.rb, pt = r.sk ? (r.sk.p ? r.sk : null) : it.k === 't' ? r.tp : r.bp;
  const c1 = it.k === 't' ? (r.shirt != null ? r.shirt : BQ.colsOf({ body: r.body })[0]) : r.sk ? r.sk.c : r.pants != null ? r.pants : BQ.colsOf({ body: r.legs })[1];
  const c2 = r.tights != null ? r.tights : pt && pt.c2 != null ? pt.c2 : null;
  return '<i class="bq-sw" style="background:' + (c2 != null ? 'linear-gradient(135deg,' + hx(c1) + ' 55%,' + hx(c2) + ' 55%)' : hx(c1)) + '"></i>';
}
BQ.render = function () {
  const el = $('bqsel'); if (!el || !BQ.on) return;
  const p = P0(), w = ward(), list = catalog(BQ.tab);
  const K = KIND[BQ.kindOf(BQ.room)]; let h = '<div class="bq-h">' + esc(BQ.room.name || '服飾店') + '<em>' + esc(K.label) + (BQ.tab === 'b' && list.length ? '・' + list.length + ' 套' : '') + '</em><span>$' + p.money + '</span></div>';
  h += '<div class="bq-tabs">' + TABS.map(t => '<button class="bq-tab' + (BQ.tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div class="bq-list">';
  if (BQ.tab === 'b' && !list.length) h += '<div class="bq-note">這家是' + esc(K.label) + '，沒有賣' + (genderOf() === 'f' ? '女生' : '男生') + '穿的整套衣服。可以到別家服飾店看看，或在這裡買帽子、眼鏡、鞋子。</div>';
  if ((BQ.tab === 's' || BQ.tab === 'p') && list.length <= 1) h += '<div class="bq-note">這家是' + esc(K.label) + '，沒有賣' + (genderOf() === 'f' ? '女生' : '男生') + '穿的' + (BQ.tab === 's' ? '上衣' : '褲子、裙子') + '。可以換回原本的，或到別家服飾店看看。</div>';
  if (BQ.tab === 'w' && list.length <= 1) h += '<div class="bq-note">衣櫃裡只有原本的衣服。買過的整套衣服會放在這裡，到哪一家服飾店都能免費換穿。</div>';
  list.forEach((it, i) => {
    const own = it.price === 0 || w.has(idOf(it)), worn = isOn(BQ.worn, it), on = BQ.sel && idOf(BQ.sel) === idOf(it);
    h += '<button class="bq-it' + (on ? ' on' : '') + (worn ? ' wear' : '') + '" data-i="' + i + '">' + (it.k === 'o' ? (cs => '<i class="bq-sw" style="background:linear-gradient(#' + cs[0].toString(16).padStart(6, '0') + ' 50%,#' + cs[1].toString(16).padStart(6, '0') + ' 50%)"></i>')(BQ.colsOf(it.rb)) : it.k === 't' || it.k === 'u' ? swOf(it) : it.col !== undefined ? '<i class="bq-sw" style="background:#' + it.col.toString(16).padStart(6, '0') + '"></i>' : '') + '<span>' + esc(it.name) + '<small>' + (worn ? '穿著中' : own ? (it.price ? '<b>衣櫃裡有</b>' : '免費') : '$' + it.price) + '</small></span></button>';
  });
  h += '</div><div class="bq-msg">' + esc(BQ.msg || '') + '</div>';
  const it = BQ.sel, own = it && (it.price === 0 || w.has(idOf(it))), worn = it && isOn(BQ.worn, it);
  h += '<div class="bq-foot"><button class="bq-zoom">' + (BQ.zoom ? '看全身' : '近看') + '</button><button class="bq-buy' + (!it || worn || (!own && p.money < it.price) ? ' no' : '') + '">' + (!it ? '先點一件試穿' : worn ? '已經穿著了' : own ? '穿上' : '購買並穿上 $' + it.price) + '</button><button class="bq-out">離開</button></div>';
  const sc = el.scrollTop; el.innerHTML = h; el.style.display = 'block'; el.scrollTop = sc;
  el.querySelectorAll('.bq-tab').forEach(b => b.onclick = () => { BQ.tab = b.dataset.t; BQ.zoom = BQ.tab === 'h' || BQ.tab === 'g' ? 1 : BQ.tab === 'f' || BQ.tab === 'p' ? 0 : BQ.zoom; BQ.render(); });
  el.querySelectorAll('.bq-it').forEach(b => b.onclick = () => tryOn(list[+b.dataset.i]));
  el.querySelector('.bq-zoom').onclick = () => { BQ.zoom = BQ.zoom ? 0 : 1; BQ.render(); };
  el.querySelector('.bq-buy').onclick = () => { if (BQ.sel && !isOn(BQ.worn, BQ.sel)) buy(); };
  el.querySelector('.bq-out').onclick = () => BQ.close();
};
/* 每一格：鏡頭對著試穿的人（main.js 的 updateCamera 問這裡）；人站在試穿的位置、面向鏡頭 */
BQ.zf = 0; BQ.hid = new Set();
BQ.cam = function (camera, dt) {
  if (!BQ.on) return false;
  const p = P0(), s = BQ.room.bq; G.busy = true; p.speed = 0;
  if (s) { p.x = s.spot[0]; p.z = s.spot[1]; p.yaw = s.face; }
  if (Input.hit('Escape')) { BQ.close(); return false; }
  if (BQ.loading && p.h && p.h.sk && p.h.avFix === p.h.sk.av.name && (p.h.avFix === 'LK:' + LK().keyOf(BQ.try) || p.h.avFix.indexOf('LK:') !== 0 && !LK().keyOf(BQ.try).indexOf(p.h.avFix))) { /* 試穿的衣服換好了：只換一次提示文字（不要整個面板重畫——每格重畫的話，滑鼠按下和放開落在不同的按鈕上，電腦上怎麼點都沒反應） */
    BQ.loading = false; BQ.msg = '試穿中：' + (BQ.sel ? BQ.sel.name : '') + '（' + (BQ.sel && (BQ.sel.price === 0 || ward().has(idOf(BQ.sel))) ? '衣櫃裡有，可以直接穿上' : '$' + (BQ.sel ? BQ.sel.price : 0)) + '）'; const me = document.querySelector('#bqsel .bq-msg'); if (me) me.textContent = BQ.msg; else BQ.render(); }
  BQ.zf += ((BQ.zoom ? 1 : 0) - BQ.zf) * Math.min(1, dt * 5); const z = BQ.zf;
  const land = window.innerWidth > window.innerHeight * 1.1, hy = p.h && p.h.sk ? p.h.sk.av.headY : 1.5;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = fz, rz = -fx, dist = U.lerp(2.3, 1.05, z), off = land ? U.lerp(0.62, 0.32, z) : 0;
  const ly = U.lerp(land ? 1.0 : 0.55, land ? hy + 0.05 : hy - 0.2, z);
  camera.position.set(p.x + fx * dist + rx * off, p.y + U.lerp(1.5, hy + 0.1, z), p.z + fz * dist + rz * off);
  camera.lookAt(p.x + rx * off, p.y + ly, p.z + rz * off);
  { const cx = camera.position.x, cz = camera.position.z, ex = cx - p.x, ez = cz - p.z, L2 = ex * ex + ez * ez || 1; // 擋在鏡頭跟試穿的人中間的客人先藏起來（關掉面板再出現）
    for (const n of G.npcs) { if (!n.h || !n.h.g) continue; const t = Math.max(0, Math.min(1, ((n.x - p.x) * ex + (n.z - p.z) * ez) / L2)), d = Math.hypot(n.x - p.x - ex * t, n.z - p.z - ez * t), hide = d < 0.75 && t > 0.12;
      if (hide) { n.h.g.visible = false; BQ.hid.add(n); } else if (BQ.hid.has(n)) { n.h.g.visible = true; BQ.hid.delete(n); } } }
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  return true;
};
/* 跟店員買東西：服飾店改開試穿面板（G.roomMenu 在 main.js，載入順序比這個檔案晚，所以等它出現再包） */
(function hook() {
  if (!G.roomMenu) { setTimeout(hook, 200); return; } if (G.roomMenu.__bq) return;
  const rm0 = G.roomMenu; G.roomMenu = function (room, n) { if (room && room.type === 'clothes' && room.bq) return BQ.open(room, n); return rm0.apply(this, arguments); }; G.roomMenu.__bq = true;
})();
})();
