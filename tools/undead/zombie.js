/* 產生器：一般殭屍。用法：node tools/undead/zombie.js [代號…]   → assets/undead/<代號>.bin、.webp（顏色＋破洞）、_n.webp（法線＋亮度） */
const L = require('./lib.js'), M = require('./mesh.js'), T = require('./paint.js');
const { rng, noise, fbm, ridge, clamp, sat, lerp, smooth, BVH, vertexAO } = L, { W, H, tile, BI, BONES, PAR, Out, frame, tube, strip, box } = M, { add, sub, dot, cross, norm, len, mix } = M.v, { s1, s3, LUM, mixc, mulc, deadSkin, rawFlesh, boneCol, blood, splat, rho } = T;

/* ---------- 十種人 ----------
   tears＝破洞（布破掉，底下露出爛皮）；cut＝褲管、袖子從哪裡以下爛掉；ribs＝胸側大傷口（露肋骨）；gash＝皮膚上的裂傷；cheek＝爛臉露牙（1 左 -1 右） */
const SPEC = {
  office_m: { donor: 'Business_Male_01', seed: 11, tone: 'ash', hair: [46, 38, 32], top: [74, 78, 90], bot: [62, 64, 74], rot: 0.5, bib: 0.42, ribs: { at: [0.1, 1.17, 0.1], dir: [0.5, 0.05, 1], r: 0.115 }, cheek: 1, cut: { calfR: 0.5, foreL: 0.35 }, tears: [['thighL', 0.55, [0.2, 0, 1], 0.085, 0.045], ['armR', 0.55, [-1, 0, 0.5], 0.06, 0.035], ['calfL', 0.25, [0, 0, 1], 0.06, 0.04]], gash: [['head', [0.03, 0.135, 0.09], [0.4, 0.5, 1], 0.022, 0.007]], hands: [0.9, 0.4] },
  office_f: { donor: 'Business_Female_01', seed: 23, tone: 'grey', hair: [34, 28, 26], top: [96, 92, 104], bot: [70, 68, 76], rot: 0.35, bib: 0.5, cheek: -1, stumpArm: 'L', cut: { calfL: 0.62, calfR: 0.3 }, tears: [['spine', [-0.02, 1.02, 0.1], [-0.3, 0, 1], 0.07, 0.05], ['thighR', 0.5, [-0.3, 0, 1], 0.1, 0.045], ['armR', 0.5, [-1, 0, 0.3], 0.06, 0.035], ['spine2', [0.05, 1.22, -0.1], [0.2, 0, -1], 0.09, 0.05]], gash: [['neck', [0.04, 0.03, 0.02], [1, 0, 0.6], 0.035, 0.016]], hands: [0.2, 0.9] },
  rider: { donor: 'Delivery_Male_01', seed: 37, tone: 'yellow', hair: [40, 34, 30], top: [146, 82, 46], bot: [58, 66, 84], rot: 0.55, bib: 0.3, pat: 'rider', ribs: { at: [-0.12, 1.1, 0.08], dir: [-0.9, 0.05, 0.7], r: 0.1 }, scalp: 0, cut: { calfL: 0.4, foreR: 0.45 }, tears: [['thighR', 0.35, [-0.5, 0, 1], 0.1, 0.05], ['calfR', 0.15, [0, 0, 1], 0.065, 0.05], ['armL', 0.6, [1, 0, 0.4], 0.07, 0.04], ['thighL', 0.75, [0.6, 0, 1], 0.06, 0.035]], gash: [['head', [-0.045, 0.1, 0.075], [-0.8, 0.2, 1], 0.03, 0.012]], hands: [0.5, 0.8], prop: 'crate' },
  patient: { donor: 'Male_Adult_09', seed: 41, tone: 'blue', hair: [42, 36, 32], top: [146, 160, 166], bot: [146, 160, 166], shoe: [150, 146, 136], rot: 0.45, bib: 0.34, pat: 'stripe', bandage: 1, cut: { foreR: 0.2 }, tears: [['spine1', [0.05, 1.12, 0.1], [0.3, 0, 1], 0.085, 0.06], ['thighL', 0.65, [0.1, 0, 1], 0.07, 0.04], ['calfR', 0.45, [-0.4, 0, 1], 0.07, 0.04], ['spine2', [-0.06, 1.28, -0.12], [-0.2, 0, -1], 0.08, 0.05]], gash: [['foreL', 0.45, [0.6, 0.4, 1], 0.07, 0.014], ['neck', [-0.04, 0.02, 0.02], [-1, 0, 0.5], 0.03, 0.014]], hands: [0.35, 0.6], gaunt: 1.35, prop: 'tube' },
  worker: { donor: 'Male_Adult_06', seed: 53, tone: 'green', hair: [48, 40, 34], top: [106, 112, 118], bot: [92, 88, 74], rot: 0.6, bib: 0.36, pat: 'vest', cheek: -1, cut: { calfL: 0.35, calfR: 0.6 }, tears: [['thighL', 0.45, [0.4, 0, 1], 0.08, 0.05], ['thighR', 0.8, [0, 0, 1], 0.06, 0.045], ['spine', [0.1, 1.04, 0.06], [1, 0, 0.5], 0.07, 0.05]], gash: [['foreR', 0.4, [-0.6, 0.4, 1], 0.06, 0.016], ['foreL', 0.6, [0.6, 0.5, 1], 0.045, 0.013]], hands: [0.7, 0.7], dust: 1, prop: 'hat' },
  fat: { donor: 'Male_Adult_01', seed: 67, tone: 'pale', hair: [52, 40, 30], top: [126, 122, 110], bot: [92, 88, 76], rot: 0.5, bib: 0.5, fat: 1, gaunt: 0, veins: 1.25, belly: { at: [0.02, 1.0, 0.2], dir: [0.1, -0.1, 1], l: 0.14, w: 0.17 }, tears: [['spine2', [-0.1, 1.27, 0.08], [-0.6, 0, 1], 0.07, 0.05], ['thighR', 0.4, [-0.4, 0, 1], 0.07, 0.04], ['spine1', [0.1, 1.15, -0.12], [0.4, 0, -1], 0.1, 0.05]], gash: [['calfL', 0.35, [0.5, 0, 1], 0.08, 0.022], ['foreR', 0.35, [-0.7, 0.4, 1], 0.06, 0.018], ['calfR', 0.6, [-0.6, 0, 0.8], 0.05, 0.016]], hands: [0.8, 0.5] },
  girl: { donor: 'Female_Adult_03', seed: 71, tone: 'pale', hair: [30, 25, 24], top: [118, 74, 82], bot: [58, 56, 62], rot: 0.4, bib: 0.55, strands: 1, cut: { calfR: 0.45, calfL: 0.7 }, tears: [['spine', [-0.06, 1.0, 0.1], [-0.5, 0, 1], 0.07, 0.05], ['thighL', 0.5, [0.3, 0, 1], 0.09, 0.04], ['thighR', 0.75, [-0.2, 0, 1], 0.06, 0.035]], gash: [['armL', 0.5, [1, 0.2, 0.5], 0.06, 0.018], ['foreR', 0.4, [-0.6, 0.4, 1], 0.07, 0.015], ['spine2', [0.07, 1.3, 0.08], [0.5, 0.4, 1], 0.05, 0.014]], hands: [0.9, 0.9] },
  aunt: { donor: 'Female_Adult_09', seed: 83, tone: 'yellow', hair: [74, 66, 60], top: [100, 86, 72], bot: [60, 58, 56], rot: 0.65, bib: 0.38, ribs: { at: [-0.08, 1.12, -0.09], dir: [-0.5, 0, -1], r: 0.1 }, cheek: 1, cut: { calfL: 0.5, foreR: 0.3 }, tears: [['armL', 0.5, [1, 0, 0.4], 0.07, 0.035], ['thighR', 0.55, [-0.3, 0, 1], 0.08, 0.04], ['spine', [0.06, 1.0, 0.1], [0.4, 0, 1], 0.06, 0.045]], gash: [['neck', [0, 0.02, 0.05], [0.2, 0, 1], 0.03, 0.012]], hands: [0.5, 0.75] },
  old: { donor: 'Male_Adult_03', seed: 97, tone: 'grey', hair: [150, 146, 138], top: [88, 84, 74], bot: [64, 62, 62], rot: 0.75, bib: 0.3, gaunt: 1.5, cheekd: 1.5, tears: [['spine1', [-0.07, 1.16, 0.1], [-0.4, 0, 1], 0.09, 0.055], ['thighL', 0.7, [0, 0, 1], 0.07, 0.045], ['armR', 0.45, [-1, 0, 0.4], 0.065, 0.035]], cut: { calfR: 0.55, foreL: 0.4 }, gash: [['head', [0.0, 0.15, 0.085], [0, 0.6, 1], 0.03, 0.02]], bald: 1, hands: [0.3, 0.5] },
  jacket: { donor: 'Male_Adult_12', seed: 103, tone: 'ash', hair: [30, 26, 24], top: [72, 84, 104], bot: [104, 112, 120], rot: 0.55, bib: 0.46, ribs: { at: [0.1, 1.1, 0.08], dir: [0.8, 0, 0.8], r: 0.1 }, cheek: -1, cut: { calfL: 0.55, foreR: 0.4 }, tears: [['thighR', 0.5, [-0.3, 0, 1], 0.085, 0.045], ['armL', 0.55, [1, 0, 0.5], 0.065, 0.04], ['spine2', [-0.08, 1.28, -0.1], [-0.3, 0, -1], 0.09, 0.05], ['calfR', 0.3, [0, 0, 1], 0.06, 0.04]], gash: [['head', [0.05, 0.05, 0.07], [1, 0, 0.7], 0.028, 0.012]], hands: [0.6, 0.6] },
};
const wTorso = q => { let s = 0; for (const [b, w] of q.w) if (b <= 3 || b === 17 || b === 21) s += w; return s; };
const child = { thighL: 'calfL', thighR: 'calfR', calfL: 'footL', calfR: 'footR', armL: 'foreL', armR: 'foreR', foreL: 'handL', foreR: 'handR' };
const segT = (c, p) => { const ab = sub(c.B, c.A); return dot(sub(p, c.A), ab) / dot(ab, ab); };

function build(id) {
  const S = Object.assign({}, SPEC[id]), d = L.donor(S.donor), X = M.extract(d, S), R = rng(S.seed * 7 + 1); S.s = S.seed * 0.37; const { J, F } = X;
  M.skinProb(d, X); M.morph(X, Object.assign({ cheek: S.cheekd }, S, { cheek: S.cheekd })); M.normals(X);
  const PP = new Float32Array(X.verts.length * 3); X.verts.forEach((q, i) => PP.set(q.p, i * 3));
  const outT = []; X.tris.forEach((t, i) => { if (t[3] !== 4) outT.push(i); }); X.out = outT;
  const OI = new Uint32Array(outT.length * 3); outT.forEach((t, i) => { for (let k = 0; k < 3; k++) OI[i * 3 + k] = X.tris[t][k]; }); const bvh = new BVH(PP, OI);
  /* ---------- 傷口定位 ---------- */
  const locate = (b, t, dir) => { let at, al = [0, 1, 0]; if (typeof t === 'number') { at = mix(J[b], J[child[b]], t); al = norm(sub(J[b], J[child[b]])); } else at = b === 'head' || b === 'neck' ? add(J[b], t, 1) : t; return frame(X, bvh, at, dir, al); };
  const tears = (S.tears || []).map(([b, t, dir, l, w], i) => Object.assign(locate(b, t, dir), { l, w, s: S.seed + i * 3.1, rag: 1, deep: /arm|fore/.test(b) ? 0.045 : 0.07 }));
  const gash = (S.gash || []).map(([b, t, dir, l, w], i) => Object.assign(locate(b, t, dir), { l, w, s: S.seed + i * 5.3, rag: 0.9, deep: 0.04 }));
  for (const g of gash) { const q = R.r(-0.7, 0.7), a = norm(add(g.a.map(x => x * Math.cos(q)), g.b, Math.sin(q))); g.b = norm(cross(a, g.n)); g.a = a; }
  if (S.belly) tears.push(Object.assign(frame(X, bvh, S.belly.at, S.belly.dir), { l: S.belly.l, w: S.belly.w, s: 3, rag: 0.8, deep: 0.16, belly: 1 }));
  const ribs = S.ribs ? Object.assign(frame(X, bvh, S.ribs.at, S.ribs.dir), { l: S.ribs.r * 1.12, w: S.ribs.r, s: S.seed, rag: 0.9, deep: 0.11, r: S.ribs.r }) : null; if (ribs) tears.push(ribs);
  const cheek = S.cheek ? Object.assign(frame(X, bvh, [F.mcL[0] * S.cheek * 1.25, F.mouth[1] + 0.001, F.mouth[2] - 0.016], [S.cheek * 0.8, 0, 0.75]), { l: 0.0125, w: 0.021, s: S.seed, rag: 0.75, deep: 0.025 }) : null;
  const scalp = S.bald || (S.scalp !== 0 && R() < 0.7) ? Object.assign(frame(X, bvh, add(J.head, [R.r(-0.05, 0.05), 0.16, 0.02], 1), [R.r(-0.7, 0.7), 1, R.r(-0.2, 0.7)], [0, 0, 1]), { l: 0.034, w: 0.026, s: S.seed + 2, rag: 1, deep: 0.04 }) : null;
  const cuts = Object.entries(S.cut || {}).map(([b, t]) => ({ b, t, A: J[b], B: J[child[b]], bone: BI[b] }));
  const reg = new Map(); for (const t of X.tris) { const m = new Float32Array(25); for (let k = 0; k < 3; k++) for (const [b, w] of X.verts[t[k]].w) m[b] += w; let b = 0; for (let i = 1; i < 25; i++) if (m[i] > m[b]) b = i; reg.set(t, b); }
  /* ---------- 血：嘴巴流下來的、傷口周圍的、手上的、噴到的 ---------- */
  const wounds = tears.concat(gash), my = F.mouth[1];
  // 一滴一滴往下流的血：每條的起點、粗細、長度都不一樣，會歪、越往下越細、尾端一顆血珠
  const mkDrips = (n, hw, len1, sd) => { const r = rng(sd), l = []; for (let i = 0; i < n; i++) l.push({ x: (r() + r() - 1) * hw, w: r.r(0.0012, 0.0034), l: len1 * Math.pow(r(), 1.5) + 0.02, y: r.r(-0.01, 0.02), k: r.r(0.45, 1), s: r() * 50 }); return l; };
  const dripAt = (l, h, dy) => { let b = 0; for (const q of l) { const d = dy - q.y; if (d < 0 || d > q.l + 0.006) continue; const x = q.x + noise(d * 13, q.s, 1) * 0.011 + noise(d * 50, q.s, 4) * 0.0018, t = d / q.l, w = q.w * (1.15 - 0.55 * t) * (1 + 0.35 * noise(d * 70, q.s, 2)), e = Math.abs(h - x); if (e < 0.012) b = Math.max(b, smooth(w * 1.25, w * 0.55, e) * q.k * (d < q.l ? 1 : 0), smooth(w * 1.9, w * 1.1, Math.hypot(e, d - q.l)) * q.k); } return b; };
  const mouthD = mkDrips(13, 0.05, S.bib * 0.85, S.seed + 400), eyeR = rng(S.seed * 13 + 5), eyeD = [0, 1].map(i => { const q = eyeR(), l = mkDrips(q < 0.3 ? 0 : q < 0.62 ? 1 : q < 0.85 ? 2 : 4, 0.013, eyeR.r(0.035, 0.085), S.seed * 5 + i); for (const d2 of l) d2.w *= 0.72; return l; }); // 眼睛流下來的血：每個人不一樣，有的沒有、有的一條、有的一大片
  wounds.forEach((t, i) => { t.drips = mkDrips(4 + Math.round(t.w * 90), t.w * 0.85, 0.3, S.seed * 3 + i); });
  const bloodAt = (p, n, rg) => {
    let b = 0; const [x, y, z] = p;
    if (n[2] > -0.35 && z > J.neck[2] - 0.02) {
      const dy = my - y, wg = noise(y * 14 + S.s, 1.3, 2) * 0.012, dx = Math.abs(x - wg * sat(dy * 8)), w = lerp(0.02, 0.085, sat(dy / 0.34)), c = smooth(1.25, 0.3, dx / w) * smooth(-0.014, 0.008, dy) * smooth(S.bib, S.bib * 0.35, dy);
      if (c > 0) b = Math.max(b, c * (0.5 + 1.25 * fbm(x * 26, y * 11, z * 26 + S.s, 4)));
      if (dy > 0) b = Math.max(b, dripAt(mouthD, x, dy) * 0.9);
    }
    for (const t of wounds) {
      const r = rho(t, p, n); if (r < 2.2) b = Math.max(b, smooth(1.7, 0.95, r - clamp((t.c[1] - y) / (t.l * 2.4), -0.3, 0.45) + fbm(x * 15, y * 15, z * 15 + t.s, 3) * 0.75) * (0.68 + 0.9 * fbm(x * 24, y * 24, z * 24 + S.s, 4)));
      const dv = sub(p, t.c), dy = -dv[1]; if (dy > 0 && dy < 0.34 && Math.abs(dot(dv, t.n)) < 0.1 && dot(n, t.n) > 0) { const h = dot(dv, norm(cross([0, 1, 0], t.n))); if (Math.abs(h) < t.w * 1.15) b = Math.max(b, dripAt(t.drips, h, dy) * 0.85); }
    }
    const hb = rg >= BI.foreL && rg <= BI.gripL ? 'L' : rg >= BI.foreR && rg <= BI.gripR ? 'R' : 0;
    if (hb) { const am = S.hands[hb === 'L' ? 0 : 1], t = segT({ A: J['fore' + hb], B: J['hand' + hb] }, p), e = 1.05 - am * 0.75; b = Math.max(b, smooth(e - 0.12, e + 0.16, t + fbm(x * 18, y * 18, z * 18 + S.s, 4) * 0.75) * (0.3 + am * 0.35 + 1.1 * fbm(x * 34, y * 34, z * 34 + S.s, 4))); }
    const mk = smooth(-0.05, 0.3, fbm(x * 4.2 + S.s, y * 4.2, z * 4.2, 2)); if (mk > 0.05) b = Math.max(b, splat(p, 26, S.s, 0.16) * mk * 0.85, splat(p, 70, S.s + 3, 0.2) * mk * 0.85, splat(p, 150, S.s + 5, 0.3) * mk * 0.75);
    return b;
  };
  /* 布破掉：回傳 1＝這裡是洞。邊緣留一絲一絲的線頭 */
  const isFoot = rg => rg === BI.footL || rg === BI.footR || rg === BI.toeL || rg === BI.toeR, legUV = (u, v) => (u < 0.34 || u > 0.66) && (d.female ? 1 - v > 0.47 : 1 - v < 0.5); // 貼圖上褲管那兩欄（綁在腳骨頭上的褲管下緣也算褲子）
  const inHole = (o, p, n, rg) => {
    for (const t of tears) { const r = rho(t, p, n); if (r > 1.35) continue; const dv = sub(p, t.c), th = smooth(0.12, 0.45, noise(dot(dv, t.b) * 330, dot(dv, t.a) * 26, t.s)); if (r < 1 - 0.3 * th) return 1; if (r < 1.22) { const e = smooth(1.22, 1.0, r); mixc(o, o.r * 1.25 + 14, o.g * 1.2 + 12, o.b * 1.15 + 10, e * 0.3 * (0.5 + th)); o.h += e * 0.0008; } }
    for (const c of cuts) { if (rg !== c.bone && PAR[rg] !== c.bone) continue; const t = segT(c, p), q = norm(sub(p, add(c.A, sub(c.B, c.A), t))), an = Math.atan2(q[0], q[2]), e = c.t + 0.17 * fbm(Math.sin(an) * 2.1 + S.s, Math.cos(an) * 2.1, c.bone, 2) + 0.05 * noise(an * 9, t * 2, S.s) + 0.035 * Math.abs(noise(an * 38, t * 4, S.s)); if (t > e) return 1; if (t > e - 0.05) { o.h += 0.0006; mixc(o, o.r * 1.2 + 14, o.g * 1.15 + 12, o.b * 1.1 + 10, 0.25); } }
    return 0;
  };
  const tx = new T.Tex(), px = [0, 0, 0, 0], B = d.B, HS = d.H, hairL = Math.max(18, HS.hair ? HS.hair.L : 40);
  function gauze(o, p, q, k) { const g = Math.sin(p[0] * 1500) * Math.sin(p[1] * 1500 + p[2] * 900) * 0.5, l = smooth(0.4, 0.5, Math.abs(((q * 90) % 1 + 1) % 1 - 0.5)), f = fbm(p[0] * 20, p[1] * 20, p[2] * 20, 3); mixc(o, (192 + g * 14) * (1 - l * 0.4), (184 + g * 14) * (1 - l * 0.42), (158 + g * 14) * (1 - l * 0.45), k); mixc(o, 136, 112, 74, k * smooth(0.0, 0.45, f) * 0.6); o.h = lerp(o.h, 0.0016 + g * 0.0002 - l * 0.0012, k); o.gl = lerp(o.gl, 0.06, k); }
  function wound(o, p, r) { const e = smooth(1.5, 1.05, r), i = smooth(1.06, 0.9, r); mixc(o, 112, 40, 44, e * 0.75); o.h += e * (1 - i) * 0.0012; if (i > 0) { const q = { r: 0, g: 0, b: 0, h: 0, gl: 0 }; rawFlesh(q, p[0], p[1], p[2], 0.8); const dk = 1 - 0.45 * smooth(0.8, 0.1, r); o.r = lerp(o.r, q.r * dk, i); o.g = lerp(o.g, q.g * dk, i); o.b = lerp(o.b, q.b * dk, i); o.h = lerp(o.h, q.h - 0.0028 * smooth(1, 0.4, r), i); o.gl = lerp(o.gl, 0.8, i); } }
  function grime(o, p, n, k) { const f = fbm(p[0] * 6 + S.s, p[1] * 6, p[2] * 6, 4), low = smooth(0.55, 0.05, p[1]), a = sat((smooth(-0.1, 0.45, f) * 0.5 + low * 0.5 * (0.6 + f)) * k * (S.dust ? 0.8 : 1)); mixc(o, o.r * 0.42 + 20, o.g * 0.4 + 16, o.b * 0.36 + 11, a); if (S.dust) { const du = smooth(0, 0.5, fbm(p[0] * 9, p[1] * 9 + 3, p[2] * 9, 3)) * sat(n[1] * 0.6 + 0.6); mixc(o, 150, 146, 136, du * 0.42); o.gl *= 1 - du * 0.6; } }
  /* ---------- 頭 ---------- */
  const hairCol = (o, L0, p) => { const k = Math.pow((L0 + 8) / (hairL + 8), 0.95), cl = fbm(p[0] * 40, p[1] * 14, p[2] * 40 + S.s, 3); o.r = S.hair[0] * k; o.g = S.hair[1] * k; o.b = S.hair[2] * k; mulc(o, 1 + cl * 0.35); mixc(o, 66, 58, 44, smooth(0.1, 0.5, fbm(p[0] * 13, p[1] * 13, p[2] * 13 + S.s, 3)) * 0.35); o.h = (k - 1) * 0.0012; o.gl = 0.22 + smooth(0, 0.5, cl) * 0.3; };
  const headT = X.tris.filter(t => t[3] >= 1 && t[3] <= 3);
  tx.tris('head', X, headT, (p, n, u, v, o, t) => {
    s3(d.im.head, u, v, px); const L0 = LUM(px[0], px[1], px[2]);
    if (t[3] === 2) {
      const du = (u - 0.2635) / 0.0205, dv = (v - 0.0665) / 0.0205, r = Math.hypot(du, dv);
      if (u > 0.195 && v < 0.16) { // 眼球：混濁發白、佈滿血絲
        o.r = 178; o.g = 170; o.b = 146; const an = Math.atan2(dv, du), vn = smooth(0.82, 0.98, ridge(Math.cos(an) * 5 + fbm(u * 60, v * 60, 1, 2) * 1.2, Math.sin(an) * 5, r * 0.6)) * smooth(0.9, 1.9, r); mixc(o, 138, 40, 34, vn * 0.9); mixc(o, 120, 62, 48, smooth(1.2, 2.6, r) * 0.75);
        if (r < 1.08) { mixc(o, 156, 172, 174, smooth(1.08, 0.85, r)); mixc(o, 92, 106, 112, smooth(0.72, 0.92, r) * smooth(1.08, 0.95, r) * 0.75); mixc(o, 126, 142, 148, smooth(0.5, 0.25, r) * 0.6); mixc(o, 222, 228, 220, smooth(0.1, 0.5, fbm(u * 170, v * 170, S.s, 2)) * 0.5); }
        mixc(o, 54, 20, 18, smooth(3.0, 4.2, r) * 0.8); o.gl = 0.95; return;
      }
      const te = smooth(95, 150, L0) * smooth(60, 20, Math.abs(px[0] - px[1])); rawFlesh(o, p[0] * 1.2, p[1] * 1.2, p[2] * 1.2, 0.5); mulc(o, 0.25 + L0 / 150); if (te > 0) { mixc(o, 176, 154, 104, te); mixc(o, 70, 34, 20, te * smooth(0.0, 0.4, fbm(p[0] * 160, p[1] * 160, p[2] * 160, 2)) * 0.8); } o.gl = 0.75; return;
    }
    if (t[3] === 3) { hairCol(o, L0, p); return; }
    const hp = s1(HS.sc, 512, u, v) / 255, bn = fbm(p[0] * 17 + 4, p[1] * 17, p[2] * 17 + S.s, 3), bald = S.bald ? smooth(-0.05, 0.12, bn) : smooth(0.22, 0.34, bn), hh = hp * (1 - bald * 0.9), det = L0 / HS.skin.L;
    const ed = Math.min(len(sub(p, F.eyeL)), len(sub(p, F.eyeR))), md = len(sub(p, F.mouth));
    deadSkin(o, p, hp > 0.4 ? lerp(det, 0.95, bald) : det, S, 0, 1);
    { const a = Math.exp(-Math.pow(ed / 0.0235, 2)); mixc(o, 44, 26, 32, sat(a * 1.35) * 0.86); if (ed < 0.016) mixc(o, 96, 30, 28, smooth(0.016, 0.0118, ed) * 0.55); } // 眼窩發黑、眼眶紅
    { const lip = Math.exp(-Math.pow((p[0] - F.mouth[0]) / 0.021, 2) - Math.pow((p[1] - F.mouth[1]) / 0.0085, 2)) * (n[2] > 0 ? 1 : 0); mixc(o, 58, 38, 46, lip * 0.8); const cr = smooth(0.2, 0.6, noise(p[0] * 520, p[1] * 60, 3)) * lip; mixc(o, 30, 10, 10, cr * 0.8); o.h -= cr * 0.0005; mixc(o, 70, 46, 50, Math.exp(-Math.pow(len(sub(p, F.nose)) / 0.011, 2)) * 0.4); }
    { const w = smooth(0.06, 0.0, Math.abs(noise(p[0] * 26, p[1] * 11 + S.s, p[2] * 26))) * smooth(0.1, 0.35, fbm(p[0] * 9, p[1] * 9, p[2] * 9 + S.s, 2)); mixc(o, 88, 26, 24, w * 0.75); o.h -= w * 0.0007; } // 抓痕
    if (hh > 0.02) { const q = { r: 0, g: 0, b: 0, h: 0, gl: 0 }; hairCol(q, L0, p); const w = sat(hh * 1.15); o.r = lerp(o.r, q.r, w); o.g = lerp(o.g, q.g, w); o.b = lerp(o.b, q.b, w); o.h = lerp(o.h, q.h, w); o.gl = lerp(o.gl, q.gl, w); }
    if (bald > 0.05 && hp > 0.3) { const sore = smooth(0.1, 0.35, fbm(p[0] * 48, p[1] * 48, p[2] * 48 + S.s, 3)) * bald; mixc(o, 104, 34, 30, sore * 0.7); o.h -= sore * 0.0006; }
    for (const g of gash) { const r = rho(g, p, n); if (r < 1.5) wound(o, p, r); }
    if (scalp) { const r = rho(scalp, p, n); if (r < 1.5) { wound(o, p, r); if (r < 0.62) { const q = { r: 0, g: 0, b: 0, h: 0, gl: 0 }; boneCol(q, p[0] * 1.5, p[1] * 1.5, p[2] * 1.5); const k = smooth(0.62, 0.5, r); o.r = lerp(o.r, q.r, k); o.g = lerp(o.g, q.g, k); o.b = lerp(o.b, q.b, k); o.gl = 0.45; } } }
    let bl = bloodAt(p, n, reg.get(t)); bl = Math.max(bl, smooth(0.036, 0.013, md + fbm(p[0] * 60, p[1] * 60, p[2] * 60, 3) * 0.02) * 0.85 * (n[2] > -0.1 ? 1 : 0));
    if (cheek) { const r = rho(cheek, p, n); if (r < 1) { o.a = 0; o.r = 60; o.g = 14; o.b = 12; return; } if (r < 1.7) wound(o, p, 0.2 + (r - 1) * 1.4); bl = Math.max(bl, smooth(2.6, 1.3, r) * 0.8); }
    if (ed < 0.02 && n[2] > 0) bl = 0; else if (n[2] > 0) [F.eyeL, F.eyeR].forEach((e, i) => { const dy = e[1] - 0.008 - p[1], dx = p[0] - e[0]; if (dy < -0.012 || dy > 0.1 || Math.abs(dx) > 0.024 || !eyeD[i].length) return; bl = Math.max(bl, dripAt(eyeD[i], dx, dy) * 0.85, eyeD[i].length > 1 ? smooth(0.017, 0.004, Math.hypot(dx, dy * 0.8)) * (0.25 + 0.9 * fbm(p[0] * 110, p[1] * 70, S.s, 3)) : 0); }); // 眼睛流下來的黑血
    if (S.bandage) { const pl = p[1] - (F.eyeL[1] + 0.034) - (p[0] - 0.01) * 0.42 - (p[2] - F.eyeL[2]) * 0.1, w = 0.024 + noise(p[0] * 12, p[2] * 12, 5) * 0.004; if (Math.abs(pl) < w) { gauze(o, p, pl, smooth(w, w - 0.002, Math.abs(pl))); bl = Math.max(bl * 0.5, smooth(0.034, 0.012, len(sub(p, add(F.eyeL, [0.004, 0.035, 0.004], 1))) + noise(p[0] * 90, p[1] * 90, p[2] * 90) * 0.004)); } }
    blood(o, bl, 0); grime(o, p, n, 0.5);
  });
  /* ---------- 衣服花樣 ---------- */
  function pattern(o, p, n, isTop, rg, k) {
    const torso = rg <= BI.spine2 || rg === BI.clavL || rg === BI.clavR, sh = Math.abs(p[0]);
    if (S.pat === 'stripe') {
      let c; if (rg >= BI.thighL) { const a = J[rg >= BI.thighR ? 'thighR' : 'thighL']; c = Math.atan2(p[0] - a[0], p[2] - a[2]) * 0.075; } else if (rg >= BI.armL && rg <= BI.gripR && rg !== BI.clavR) { const s = rg >= BI.clavR ? 'R' : 'L', A = J['arm' + s], ab = norm(sub(J['hand' + s], A)), q = sub(p, A), w = sub(q, ab.map(x => x * dot(q, ab))); c = Math.atan2(w[2], dot(w, norm(cross(ab, [0, 0, 1])))) * 0.05; } else c = Math.abs(n[0]) > 0.75 ? p[2] : p[0];
      const s = ((c / 0.028) % 1 + 1) % 1, b = smooth(0.12, 0.18, s) * smooth(0.46, 0.4, s); mixc(o, 74 * k, 98 * k, 132 * k, b * 0.85);
    }
    if (S.pat === 'vest' && isTop && torso) {
      const open = p[2] > 0 && sh < 0.016 + noise(p[1] * 8, 1, 1) * 0.006, neck = p[1] > J.neck[1] - 0.075 && sh < 0.085 + (p[1] - J.neck[1]) * 0.1;
      if (!open && !neck && sh < 0.205) { mixc(o, 158 * k, 164 * k, 46 * k, 0.96); const y = p[1], bd = Math.abs(y - (J.spine1[1] - 0.03)) < 0.026 || Math.abs(y - (J.spine1[1] + 0.1)) < 0.026 || (Math.abs(sh - 0.115) < 0.024 && y > J.spine1[1] + 0.1); if (bd) { const hx = 0.94 + 0.06 * Math.sin(p[0] * 900) * Math.sin(p[1] * 900); mixc(o, 190 * k * hx, 194 * k * hx, 196 * k * hx, 0.96); o.gl = 0.5; mixc(o, 96, 96, 84, smooth(-0.1, 0.4, fbm(p[0] * 30, p[1] * 30, p[2] * 30, 3)) * 0.6); } if (p[2] > 0 && Math.abs(sh - 0.03) < 0.005) mixc(o, 60, 62, 50, 0.7); o.h += 0.0012; }
    }
    if (S.pat === 'rider' && isTop && torso) { const y = p[1] - J.spine1[1]; if (Math.abs(y - 0.07) < 0.02) { mixc(o, 196 * k, 196 * k, 190 * k, 0.95); o.gl = 0.5; } if (y > 0.125) mixc(o, 48 * k, 50 * k, 56 * k, 0.95); if (p[2] > 0 && sh < 0.004) { mixc(o, 120, 116, 104, 0.9); o.h += 0.0006; } }
  }
  /* ---------- 身體 ---------- */
  const tL = Math.max(14, B.topL), bL = Math.max(14, B.botL);
  tx.tris('body', X, X.tris.filter(t => t[3] === 0), (p, n, u, v, o, t) => {
    s3(d.im.body, u, v, px); const L0 = LUM(px[0], px[1], px[2]), rg = reg.get(t), sk = smooth(0.35, 0.65, s1(B.mSkin, 512, u, v) / 255), tp = s1(B.mTop, 512, u, v) / 255, bt = s1(B.mBot, 512, u, v) / 255, foot = isFoot(rg) && !legUV(u, v);
    const cl = { r: px[0], g: px[1], b: px[2], a: 1, h: 0, gl: 0.07 }; let k = L0 / 120; const av = (px[0] + px[1] + px[2]) / 3; mixc(cl, av, av, av, 0.45); mulc(cl, 0.74); // 襯衫、領帶、皮帶：保留原色、褪色
    const isTop = tp >= bt; if (Math.max(tp, bt) > 0.05 && !foot) { const C = isTop ? S.top : S.bot, l0 = isTop ? tL : bL; k = clamp(Math.pow((L0 + 10) / (l0 + 10), l0 < 50 ? 0.7 : 0.95), 0.3, 1.45); const w = Math.max(tp, bt); mixc(cl, C[0] * k, C[1] * k, C[2] * k, w); if (w > 0.4) pattern(cl, p, n, isTop, rg, clamp(k, 0.5, 1.15)); }
    else if (foot && S.shoe) { const q = clamp(L0 / B.shoeL, 0.5, 1.25); mixc(cl, S.shoe[0] * q, S.shoe[1] * q, S.shoe[2] * q, 0.9); }
    cl.h += clamp(k - 1, -0.7, 0.6) * 0.0022 + noise(p[0] * 420, p[1] * 420, p[2] * 420) * 0.00014; mulc(cl, 0.96 + fbm(p[0] * 14, p[1] * 14, p[2] * 14 + S.s, 4) * 0.34); mixc(cl, 116, 104, 80, smooth(0.05, 0.42, fbm(p[0] * 10 + 7, p[1] * 10, p[2] * 10 + S.s, 4)) * 0.3); if (foot) cl.gl = 0.2;
    if (sk > 0.02) {
      const tipB = rg === BI.gripL || rg === BI.handL ? 'gripL' : rg === BI.gripR || rg === BI.handR ? 'gripR' : null, fin = rg === BI.gripL || rg === BI.gripR, dd = tipB ? len(sub(p, J[tipB])) : 1, ext = fin ? smooth(-0.01, 0.06, dd) * 0.9 + 0.1 : tipB ? smooth(0.06, 0.0, dd) * 0.15 : 0;
      deadSkin(o, p, L0 / B.skin.L, S, ext, 0); if (fin && L0 > B.skin.L * 1.12) { mixc(o, 70, 60, 46, 0.6); o.gl = 0.5; }
      if (sk < 0.98) { o.r = lerp(cl.r, o.r, sk); o.g = lerp(cl.g, o.g, sk); o.b = lerp(cl.b, o.b, sk); o.h = lerp(cl.h + 0.001, o.h, sk); o.gl = lerp(cl.gl, o.gl, sk); }
    } else { o.r = cl.r; o.g = cl.g; o.b = cl.b; o.h = cl.h; o.gl = cl.gl; }
    const cloth = sk < 0.5; if (S.bandage && rg === BI.foreL) { const q = segT({ A: J.foreL, B: J.handL }, p); if (q > 0.62 && q < 0.95) gauze(o, p, q * 0.25 + Math.atan2(n[0], n[2]) * 0.004, smooth(0.62, 0.64, q) * smooth(0.95, 0.93, q)); }
    if ((cloth || (S.belly && sk < 0.9)) && !foot && inHole(o, p, n, rg)) { o.a = 0; o.r = 46; o.g = 22; o.b = 18; return; }
    if (!cloth) { for (const g of gash) { const r = rho(g, p, n); if (r < 1.5) wound(o, p, r); } for (const t2 of tears) { const r = rho(t2, p, n); if (r < 1.5) wound(o, p, r); } }
    grime(o, p, n, cloth ? 1.25 : 0.6); blood(o, bloodAt(p, n, rg), cloth);
  });
  /* ---------- 頭髮（半透明那張） ---------- */
  if (d.im.opacity) {
    let hl = 0, hn = 0; const D = d.im.opacity.d; for (let i = 0; i < D.length; i += 64) if (D[i + 3] > 170) { hl += LUM(D[i], D[i + 1], D[i + 2]); hn++; } hl = Math.max(16, hl / (hn || 1));
    tx.rect('hair', 0.0008, (u, v, o) => { let a = 0, l = 0; for (let j = 0; j < 4; j++) { s3(d.im.opacity, u, v + (j - 1.5) / 1024, px); a += px[3] / 4; l += LUM(px[0], px[1], px[2]) * px[3] / 4; } l = a > 4 ? l * 255 / a / 255 : hl; const k = Math.pow((l + 8) / (hl + 8), 1.1), q = fbm(u * 40, v * 6, S.s, 3); o.r = S.hair[0] * k * (1 + q * 0.4); o.g = S.hair[1] * k * (1 + q * 0.4); o.b = S.hair[2] * k * (1 + q * 0.4); mixc(o, 60, 22, 16, smooth(0.2, 0.5, fbm(u * 9, v * 5, S.s + 2, 3)) * 0.55); o.a = sat(a / 255 * 1.15 - smooth(0.15, 0.5, fbm(u * 70, v * 7, S.s + 5, 2)) * 0.55); o.gl = 0.3; o.h = (k - 1) * 0.0004; });
  }
  /* ---------- 通用小塊：爛肉、骨頭、牙齒、布條、粗糙面、布底下的皮 ---------- */
  tx.rect('flesh', 0.0011, (u, v, o) => { rawFlesh(o, u * 0.3 + S.s, v * 0.22, 0.3, 0.6); mulc(o, 0.82); });
  tx.rect('bone', 0.0006, (u, v, o) => boneCol(o, u * 0.1 + S.s, v * 0.1, 0.2));
  tx.rect('teeth', 0.0003, (u, v, o) => { if (v > 0.5) { rawFlesh(o, u * 0.12, v * 0.1, S.s, 0.9); mixc(o, 116, 40, 40, 0.5); o.gl = 0.85; return; } const q = v / 0.5, f = fbm(u * 14 + S.s, q * 5, 1, 3); o.r = 186 + f * 40; o.g = 166 + f * 40; o.b = 116 + f * 34; mixc(o, 66, 36, 18, smooth(0.5, 0.95, q) * 0.85); mixc(o, 80, 48, 24, smooth(0.15, 0.5, f) * 0.6); mixc(o, 90, 16, 12, smooth(0.1, 0.4, fbm(u * 8, q * 3, S.s + 4, 2)) * 0.6); o.gl = 0.7; });
  tx.rect('strip', 0.0012, (u, v, o) => { const th = noise(u * 130, v * 5, S.s), wv = noise(u * 230, v * 110, 2), f = fbm(u * 9, v * 6, S.s, 3), g = 205 * (1 + th * 0.12 + wv * 0.1 + f * 0.25); o.r = g; o.g = g * 0.985; o.b = g * 0.95; mixc(o, 82, 60, 44, smooth(0.0, 0.5, f) * 0.5); mixc(o, 62, 14, 10, smooth(0.12, 0.4, fbm(u * 7, v * 4, S.s + 9, 3)) * 0.8); const ed = v + 0.1 - 0.35 * Math.abs(fbm(u * 11, 0.3, S.s, 2)) - 0.3 * Math.max(0, noise(u * 75, 0.5, S.s)) * smooth(0.55, 0, v); o.a = ed > 0.06 && noise(u * 30, v * 9, S.s + 1) < 0.52 ? 1 : 0; o.h = th * 0.0004; });
  tx.rect('grime', 0.0015, (u, v, o) => { const f = fbm(u * 8, v * 5, S.s, 4), sc = smooth(0.975, 0.998, ridge(u * 5 + f * 0.4, v * 26, S.s)) * smooth(0.1, 0.4, fbm(u * 6 + 2, v * 4, S.s + 6, 2)), g = 214 * (1 + f * 0.14); o.r = g; o.g = g * 0.98; o.b = g * 0.94; mixc(o, 92, 78, 60, smooth(0.0, 0.5, f) * 0.6); mixc(o, 96, 90, 80, sc * 0.55); blood(o, Math.max(splat([u * 0.3, v * 0.2, 1], 34, S.s, 0.36), smooth(0.2, 0.42, fbm(u * 5 + 3, v * 3, S.s, 3)) * 0.8), 1); o.gl = 0.28 - f * 0.1; o.h = -sc * 0.0005; });
  const S2 = Object.assign({}, S, { rot: (S.rot || 0) + 0.5, veins: 1.3 });
  tx.rect('skin', 0.0011, (u, v, o) => { const p = [u * 0.26 + S.s, v * 0.2, 0.1]; deadSkin(o, p, 0.82 + 0.2 * fbm(u * 9, v * 7, 1, 2), S2, 0, 0); const r = Math.hypot((u - 0.5) / 0.21, (v - 0.5) / 0.25) + fbm(u * 7, v * 6, S.s, 3) * 0.5; if (r < 1.5) wound(o, [p[0] * 0.7, p[1] * 0.7, p[2]], r); blood(o, Math.max(smooth(2.1, 1.15, r) * 0.8, smooth(0.1, 0.4, fbm(u * 6 + 8, v * 4, S.s, 3)) * 0.7), 0); });
  if (ribs) tx.rect('torso', ribs.r * 2.7 / 256, (u, v, o) => { const x = (u - 0.5) * 2.7 * ribs.r, y = (v - 0.5) * 2.7 * ribs.r, p = [x + S.s, y, 0.4]; deadSkin(o, p, 0.9, S2, 0, 0); const r = Math.hypot(x / (ribs.r * 0.8), y / (ribs.r * 0.86)) + (fbm(x * 34, y * 34, S.s, 3) * 0.45 + noise(x * 120, y * 120, S.s) * 0.1); if (r < 0.92) { o.a = 0; o.r = 50; o.g = 12; o.b = 10; return; } wound(o, p, r < 1.1 ? 0.6 : r * 0.92); blood(o, smooth(1.75, 1.15, r) * 0.95, 0); });
  if (S.belly) tx.rect('torso', 0.0018, (u, v, o) => { const x = (u - 0.5) * 0.46, y = (v - 0.5) * 0.46, p = [x + S.s, y, 0.4]; deadSkin(o, p, 1.02, Object.assign({}, S, { veins: 1.9, rot: 0.35 }), 0, 0); const q = x * 0.8 + y * 0.6, h = y * 0.8 - x * 0.6 + Math.sin(q * 22) * 0.008, r = Math.hypot(q / 0.1, h / (0.015 + 0.006 * noise(q * 30, 1, S.s))) + fbm(x * 60, y * 60, S.s, 3) * 0.45; if (r < 1.5) wound(o, [p[0] * 0.8, p[1] * 0.8, 0.4], r); const st = Math.abs(((q * 46) % 1 + 1) % 1 - 0.5); if (Math.abs(q) < 0.085 && Math.abs(h) < 0.026 && st < 0.07) { mixc(o, 24, 20, 18, 0.9); o.h += 0.001; } blood(o, Math.max(smooth(2.6, 1.1, r) * 0.75, smooth(0.1, 0.42, fbm(x * 20, y * 14, S.s, 4)) * 0.6, dripAt(mouthD, x + 0.02, 0.03 - y) * 0.8), 0); }); // 撐開的肚皮：青筋、縫過又裂開的傷口
  const tex = tx.finish();

  /* ---------- 網格 ---------- */
  const O = new Out(), map = new Int32Array(X.verts.length).fill(-1), uvOf = q => { const r = q.c === 0 ? M.RECT.body : q.c === 4 ? M.RECT.hair : M.RECT.head; return [(r[0] + q.uv[0] * r[2]) / W, 1 - (r[1] + (1 - q.uv[1]) * r[3]) / H]; };
  const cutY = { L: J.calfL[1] + 0.13, R: J.calfR[1] + 0.03 }, aS = S.stumpArm, armT = 0.42;
  const groupOf = (c, rg) => rg >= BI.thighL && c[1] + noise(c[0] * 60, 1, c[2] * 60) * 0.02 < cutY[rg >= BI.thighR ? 'R' : 'L'] ? 'legs' : 'core';
  const ctr = t => [0, 1, 2].map(k => (X.verts[t[0]].p[k] + X.verts[t[1]].p[k] + X.verts[t[2]].p[k]) / 3), gone = (c, rg) => aS && rg >= BI['fore' + aS] && rg <= BI['grip' + aS] && segT({ A: J['fore' + aS], B: J['hand' + aS] }, c) + noise(c[0] * 70, c[1] * 70, c[2] * 70) * 0.07 > armT;
  for (const t of X.tris) { const c = ctr(t), rg = reg.get(t); if (gone(c, rg)) continue; const id = [0, 1, 2].map(k => { const q = X.verts[t[k]]; if (map[t[k]] < 0) { map[t[k]] = O.v(q.p, q.n, uvOf(q), [1, 1, 1], q.w, 0); if (q.c === 2 && q.uv[0] > 0.195 && q.uv[1] < 0.16) O.glow[map[t[k]]] = 255; /* 眼球：遊戲裡會微微反光 */ } return map[t[k]]; }); O.t(t[3] === 0 ? groupOf(c, rg) : 'core', id[0], id[1], id[2]); }
  /* 破洞底下墊的那層皮：抄一份身體表面往裡縮 */
  const lining = (sel, dep, uvf, col, cls, pf) => { const m = new Map(); for (const t of X.tris) { if (t[3] !== (cls || 0)) continue; const c = ctr(t), rg = reg.get(t); if (gone(c, rg) || !sel(t, c, rg)) continue; const id = [0, 1, 2].map(k => { const q = X.verts[t[k]]; if (!m.has(q.wi)) { const dd = typeof dep === 'function' ? dep(q) : dep; m.set(q.wi, O.v(pf ? pf(q) : add(q.p, q.n, -dd), q.n, uvf(q), typeof col === 'function' ? col(q, dd) : col, q.w, 5)); } return m.get(q.wi); }); O.t(cls ? 'core' : groupOf(c, rg), id[0], id[1], id[2]); } };
  const near = (t, p, e) => { for (let k = 0; k < 3; k++) if (rho(t, X.verts[p[k]].p, X.verts[p[k]].n, 1) < (e || 1.55)) return true; return rho(t, ctr(p), null, 1) < (e || 1.55); };
  for (const t of tears) { if (t === ribs) continue; const e = 1.6, flip = R() < 0.5 ? 1 : -1, uvf = q => { const dv = sub(q.p, t.c); return tile(t.belly ? 'torso' : 'skin', 0.5 + flip * dot(dv, t.b) / (2 * e * Math.max(t.w, t.l * 0.7)), 0.5 + dot(dv, t.a) / (2 * e * t.l)); }; lining(q => near(t, q), t.belly ? 0.006 : 0.0105, uvf, t.belly ? [0.95, 0.95, 0.95] : [0.82, 0.8, 0.8]); }
  for (const c of cuts) { const uvf = q => { const t = segT(c, q.p), a = sub(q.p, add(c.A, sub(c.B, c.A), t)); return tile('skin', Math.abs(Math.atan2(a[0], a[2])) / Math.PI, 1 - clamp((t - c.t + 0.35) / (1.45 - c.t), 0, 1)); }; lining((t, p, rg) => (rg === c.bone || (rg === c.bone + 1 && (!isFoot(rg) || legUV(X.verts[t[0]].uv[0], X.verts[t[0]].uv[1])))) && segT(c, p) > c.t - 0.3 && segT(c, p) < 1.16 && s1(B.mSkin, 512, X.verts[t[0]].uv[0], X.verts[t[0]].uv[1]) < 130, /calf/.test(c.b) ? 0.0125 : 0.009, uvf, [0.86, 0.85, 0.85], 0, /calf/.test(c.b) ? q => { const t = segT(c, q.p), A = add(c.A, sub(c.B, c.A), t), dv = sub(q.p, A), r0 = len(dv), bk = sat(-dv[2] / (r0 || 1)), pr = t < 0.3 ? lerp(0.053, 0.05, t / 0.3) : lerp(0.05, 0.031, smooth(0.3, 0.86, t)) + 0.006 * smooth(0.88, 1.02, t), r = Math.min(r0 - 0.008, pr + bk * 0.016 * Math.sin(Math.PI * clamp(t / 0.75, 0, 1))); return add(A, dv, r / (r0 || 1)); } : null); }
  if (ribs) {
    const e = 1.35, uvf = k => q => { const dv = sub(q.p, ribs.c); return tile(k, 0.5 + dot(dv, ribs.b) / (2 * e * ribs.r), 0.5 + dot(dv, ribs.a) / (2 * e * ribs.r)); }, nr = t => near(ribs, t, 1.5);
    lining(nr, 0.007, uvf('torso'), [0.92, 0.9, 0.9]); lining(nr, q => 0.012 + 0.042 * smooth(0.95, 0.35, rho(ribs, q.p, null, 1)), uvf('flesh'), (q, dd) => { const k = clamp(0.95 - dd * 13, 0.28, 0.9); return [k, k * 0.9, k * 0.9]; });
    const up = ribs.a, tw = ribs.b, rr = ribs.r; // 肋骨：沿著身體表面裡面一點彎過去，有幾根斷掉
    for (let i = 0; i < 6; i++) {
      const y0 = (i - 2.5) * rr * 0.33, pts = [], rad = [], brk = R() < 0.34 ? R.r(0.35, 0.6) : 1, ws = [];
      for (let j = 0; j <= 8; j++) { const s = (-1 + 2 * brk * j / 8) * rr * 0.98, o = add(add(add(ribs.c, tw, s), up, y0 - s * 0.28 - s * s * 1.2), ribs.n, 0.25), h = bvh.ray(o[0], o[1], o[2], -ribs.n[0], -ribs.n[1], -ribs.n[2], 0.5); if (!h) continue; const t = X.tris[X.out[h.tri]], nn = norm([0, 1, 2].map(k => X.verts[t[0]].n[k] + X.verts[t[1]].n[k] + X.verts[t[2]].n[k])); pts.push(add(add(o, ribs.n, -h.t), nn, -0.0125)); rad.push(0.0056 * (1 + 0.12 * Math.sin(i * 3 + j))); ws.push(X.verts[t[0]].w); }
      if (pts.length >= 4) tube(O, 'core', pts, rad, 7, 'bone', [0.95, 0.93, 0.9], k => ws[k], { flat: 1.45, up: ribs.n, us: 1, vs: 0.5, v0: R() * 0.5, rough: 0.25, tip: brk < 1 ? 1.8 : 0.4 });
    }
  }
  /* 爛臉：補一圈牙齦和牙齒、後面墊一層爛肉 */
  if (cheek) {
    const sg = Math.sign(cheek.n[0]), mz = F.mouth[2] - 0.012;
    for (const lo of [0, 1]) {
      const ws = [[lo ? BI.jaw : BI.head, 1]], y = F.mouth[1] + (lo ? -0.0085 : 0.0085), g0 = []; for (let i = 0; i <= 10; i++) { const a = lerp(-0.15, 1.75, i / 10) * sg; g0.push([Math.sin(a) * 0.0215, y + (lo ? -0.0035 : 0.0035), mz - 0.033 + Math.cos(a) * 0.034]); } tube(O, 'core', g0, g0.map(() => 0.0056), 6, 'teeth', [0.85, 0.7, 0.7], ws, { v0: 0.55, vs: 0.4 });
      for (let i = 0; i < 9; i++) { if (R() < 0.14) continue; const a = lerp(-0.08, 1.6, i / 8) * sg, c = [Math.sin(a) * 0.0232, y, mz - 0.033 + Math.cos(a) * 0.0357], h = (i > 1 && i < 4 ? 0.0105 : 0.0085) * R.r(0.8, 1.15), tl = R.r(-0.0012, 0.0012), dr = lo ? 1 : -1; tube(O, 'core', [c, add(c, [tl * 0.5, dr * h * 0.5, 0], 1), add(c, [tl, dr * h, 0], 1)], [0.0031, 0.0034, 0.0024], 6, 'teeth', [1, 0.97, 0.92], ws, { v0: 0.02, vs: 0.4, u0: i / 10, us: 0.08, tip: 0.5, up: [0, 0, 1] }); }
    }
    lining(t => near(cheek, t, 1.9), q => 0.003 + 0.016 * smooth(1.7, 0.6, rho(cheek, q.p, null, 1)), q => { const dv = sub(q.p, cheek.c); return tile('flesh', 0.5 + dot(dv, cheek.b) / 0.12, 0.5 + dot(dv, cheek.a) / 0.12); }, [0.42, 0.3, 0.3], 1);
  }
  /* 斷面：爬行的那種（兩條腿）、斷掉的前臂 */
  const stump = (g, bone, A, B2, t, rad) => {
    const ax = norm(sub(B2, A)), c = mix(A, B2, t), ws = [[bone, 1]], from = O.kind.length, n = 14, s1a = norm(cross(ax, [0.3, 0.1, 1])), s2a = cross(ax, s1a), rings = [];
    for (let k = 0; k < 3; k++) { const row = []; for (let i = 0; i < n; i++) { const f = i / n * Math.PI * 2, rr = rad * [1.02, 0.86, 0.45][k] * (1 + 0.14 * noise(Math.cos(f) * 2, Math.sin(f) * 2, k + S.s)), z = [-0.03, 0.012, 0.02][k] + 0.014 * noise(Math.cos(f) * 3, Math.sin(f) * 3, k * 3 + S.s); row.push(O.v(add(add(add(c, s1a, Math.cos(f) * rr), s2a, Math.sin(f) * rr), ax, z), ax, tile('flesh', 0.5 + Math.cos(f) * rr * 6, 0.5 + Math.sin(f) * rr * 6), [0.95, 0.85, 0.85], ws, 6)); } rings.push(row); }
    const m = O.v(add(c, ax, 0.012), ax, tile('flesh', 0.5, 0.5), [0.7, 0.6, 0.6], ws, 6), P = i => O.p.slice(i * 3, i * 3 + 3), face = (a, b, e) => { const nn = cross(sub(P(b), P(a)), sub(P(e), P(a))); if (dot(nn, sub(P(a), add(c, ax, -0.05))) < 0) O.t(g, a, e, b); else O.t(g, a, b, e); };
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; face(rings[k][i], rings[k][j], rings[k + 1][i]); face(rings[k][j], rings[k + 1][j], rings[k + 1][i]); } for (let i = 0; i < n; i++) face(rings[2][i], rings[2][(i + 1) % n], m); O.smoothN(from);
    const bl = rad * R.r(0.7, 1.1), j = add(c, s1a, rad * 0.12), arm = /arm|fore/.test(BONES[bone]); tube(O, g, [add(j, ax, -0.02), add(j, ax, bl * 0.4), add(add(j, ax, bl * 0.8), s2a, 0.002), add(add(j, ax, bl), s1a, 0.006)], [rad * 0.24, rad * 0.22, rad * 0.24, rad * 0.1], 8, 'bone', [0.95, 0.9, 0.85], ws, { rough: 0.5, tip: 1.6, vs: 0.6 });
    for (let i = 0; i < 7; i++) { const f = i / 7 * Math.PI * 2 + R(), sd = add(s1a.map(x => -x * Math.sin(f)), s2a, Math.cos(f)), o = add(s1a.map(x => x * Math.cos(f)), s2a, Math.sin(f)); strip(O, g, add(add(c, o, rad * 0.98), ax, -0.02), ax, sd, o, rad * R.r(0.5, 0.95), R.r(0.05, 0.13), (i % 3 ? (arm ? S.top : S.bot) : [120, 40, 34]).map(x => Math.pow(x / 225, 2.2)), ws, R); }
    for (let i = 0; i < 3; i++) { const f = R() * 6.28, q = add(add(c, s1a, Math.cos(f) * rad * 0.4), s2a, Math.sin(f) * rad * 0.4), pts = []; for (let k = 0; k < 5; k++) pts.push(add(add(q, ax, k * 0.018), [noise(k, i, 1), 0, noise(k, i, 5)], 0.005 * k)); tube(O, g, pts, [0.006, 0.005, 0.005, 0.004, 0.002], 5, 'flesh', [0.9, 0.7, 0.7], ws, { us: 0.3, vs: 0.2, u0: R() * 0.6, v0: R() * 0.7 }); }
  };
  const radAt = (A, B2, t) => { const c = mix(A, B2, t), ax = norm(sub(B2, A)), a = norm(cross(ax, [0.3, 0.1, 1])), q = cross(ax, a); let s = 0, n = 0; for (let i = 0; i < 12; i++) { const f = i / 12 * Math.PI * 2, dr = add(a.map(x => x * Math.cos(f)), q, Math.sin(f)), h = bvh.ray(c[0], c[1], c[2], dr[0], dr[1], dr[2], 0.25); if (h) { s += h.t; n++; } } return n ? s / n : 0.06; };
  for (const s of ['L', 'R']) { const A = J['thigh' + s], B2 = J['calf' + s], t = (A[1] - cutY[s]) / (A[1] - B2[1]); stump('stump', BI['thigh' + s], A, B2, t, radAt(A, B2, t) * 0.96); }
  if (aS) stump('core', BI['fore' + aS], J['fore' + aS], J['hand' + aS], armT, radAt(J['fore' + aS], J['hand' + aS], armT) * 0.95);
  /* 破布條：袖口、褲管、衣襬 */
  const lin = x => Math.pow(clamp(x, 0, 1), 2.2), ccol = b => (b >= BI.thighL ? S.bot : S.top).map((x, i) => lin(x / 225) * (S.pat === 'vest' && b <= BI.spine2 ? [1.5, 1.6, 0.3][i] : 1));
  for (const c of cuts) { const ax = norm(sub(c.B, c.A)), sa = norm(cross(ax, [0.2, 0.1, 1])), sb = cross(ax, sa), n = /calf/.test(c.b) ? 6 : 4; for (let i = 0; i < n; i++) { const f = i / n * Math.PI * 2 + R() * 0.8, t = c.t + R.r(-0.1, 0.06), p0 = mix(c.A, c.B, t), dr = norm(add(sa.map(x => x * Math.cos(f)), sb, Math.sin(f))), h = bvh.ray(p0[0], p0[1], p0[2], dr[0], dr[1], dr[2], 0.25); if (!h) continue; const p = add(p0, dr, h.t); strip(O, groupOf(p, c.bone), p, ax, norm(cross(ax, dr)), dr, R.r(0.03, 0.06), R.r(0.06, 0.15), ccol(c.bone), [[c.bone, 1]], R); } }
  const hemV = X.verts.filter(q => q.c === 0 && q.sk < 0.4 && wTorso(q) > 0.3 && s1(B.mTop, 512, q.uv[0], q.uv[1]) > 140), hemY = hemV.length ? hemV.reduce((m, q) => Math.min(m, q.p[1]), 9) : J.spine[1];
  if (!S.belly) for (let i = 0; i < 9; i++) { const y = hemY + R.r(0.004, 0.03), f = i / 9 * Math.PI * 2 + R() * 0.6, dr = [Math.sin(f), 0, Math.cos(f)], h = bvh.ray(0, y, 0, dr[0], 0, dr[2], 0.4); if (!h) continue; const q = X.verts[X.tris[X.out[h.tri]][0]]; if (q.sk > 0.5) continue; strip(O, 'core', [dr[0] * h.t, y, dr[2] * h.t], [0, -1, 0], norm(cross([0, -1, 0], dr)), dr, R.r(0.03, 0.07), R.r(0.05, 0.11), ccol(0), q.w, R); }
  /* 亂髮：幾綹黏在一起、垂到臉前面 */
  if (d.im.opacity) { const n = S.strands ? 42 : 9; for (let i = 0; i < n; i++) {
    const f = S.strands ? R.r(-1, 1) * 1.2 : (i % 2 ? 1 : -1) * R.r(S.bandage ? 1.5 : 0.85, 2.5), dr = [Math.sin(f), 0, Math.cos(f)], sd = [Math.cos(f), 0, -Math.sin(f)], c = add(J.head, [0, 0.125, 0.02], 1), o = add(add(c, dr, 0.3), [0, 1, 0], 0.16), dd = norm(sub(c, o)), h = bvh.ray(o[0], o[1], o[2], dd[0], dd[1], dd[2], 0.6); if (!h) continue; const p0 = add(o, dd, h.t), L1 = S.strands ? R.r(0.14, 0.27) : R.r(0.04, 0.09), w = S.strands ? R.r(0.0013, 0.0042) : R.r(0.0009, 0.0024), from = O.kind.length, u0 = R.r(0.02, 0.9), hc = S.hair.map(x => Math.pow(x / 190, 2.2)); const rows = [];
    for (let k = 0; k <= 5; k++) { const t = k / 5, y = p0[1] - L1 * t * (0.35 + 0.65 * t), q0 = add([c[0], y, c[2] - 0.02], sd, 0.01 * Math.sin(t * 4 + i)), hh = bvh.ray(q0[0] + dr[0] * 0.4, q0[1], q0[2] + dr[2] * 0.4, -dr[0], 0, -dr[2], 0.39), rr = hh ? 0.4 - hh.t + 0.005 : len(sub(p0, [c[0], p0[1], c[2] - 0.02])) * (1 - t * 0.1), q = add(q0, dr, Math.max(rr, 0.07)), ww = w * (k ? 1.15 - t * 1.1 : 0.2); rows.push([O.v(add(q, sd, -ww), dr, tile('strip', u0, 1 - t * 0.62), hc, [[BI.head, 1]], 7), O.v(add(q, sd, ww), dr, tile('strip', u0 + 0.07, 1 - t * 0.62), hc, [[BI.head, 1]], 7)]); }
    for (let k = 0; k < 5; k++) { O.t('core', rows[k][0], rows[k + 1][0], rows[k][1]); O.t('core', rows[k][1], rows[k + 1][0], rows[k + 1][1]); } O.smoothN(from); } }
  /* 道具：外送箱、安全帽、點滴管 */
  const MM = (p, rx, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(p[0], p[1], p[2]);
  if (S.prop === 'crate') {
    const ws = [[BI.spine2, 0.7], [BI.spine1, 0.3]], c1 = [0.42, 0.14, 0.03], dk = [0.06, 0.06, 0.07]; box(O, 'core', MM([0.015, J.spine2[1] - 0.06, -0.335], 0.06, 0.05, 0.1), 0.4, 0.42, 0.36, 0.022, (f, i) => f[1] > 0.5 ? dk : i > 0.75 ? [0.05, 0.05, 0.06] : c1, ws, [0.02, 0.05, 0.9, 0.9], 4); box(O, 'core', MM([0.02, J.spine2[1] + 0.2, -0.4], -0.62, 0.05, 0.14), 0.41, 0.035, 0.37, 0.012, dk, ws, [0.1, 0.1, 0.7, 0.7], 2);
    for (const s of [1, -1]) { const pts = []; for (let i = 0; i <= 9; i++) { const a = lerp(-0.5, 3.5, i / 9), y = J.spine2[1] + 0.02 + Math.sin(a) * 0.17, zz = Math.cos(a) > -0.15 ? 1 : -1, h = bvh.ray(s * 0.115, y, 0.5 * zz, 0, 0, -zz, 0.8); pts.push([s * 0.115, y, h ? (0.5 - h.t) * zz + 0.006 * zz : -0.1]); } tube(O, 'core', pts, pts.map(() => 0.008), 6, 'grime', [0.03, 0.03, 0.035], ws, { flat: 3, up: [0, 0, 1], us: 0.9, vs: 0.1 }); }
  }
  if (S.prop === 'hat') {
    const from = O.kind.length, c = add(J.head, [0.004, 0.121, 0.008], 1), q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.2, 0.1, 0.17)), rows = [], v = new THREE.Vector3(), n = 22, put = (x, y, z, uu, vv, k) => { v.set(x, y, z).applyMatrix4(q); return O.v(add(c, v.toArray(), 1), [0, 1, 0], tile('grime', uu, vv), [0.72 * k, 0.46 * k, 0.03 * k], [[BI.head, 1]], 4); };
    for (let i = 0; i <= 7; i++) { const a = i / 7 * Math.PI / 2, row = []; for (let j = 0; j <= n; j++) { const f = (j / n + 0.5) * Math.PI * 2, rr = Math.cos(a), ru = Math.abs(Math.sin(f)) < 0.2 && i > 1 ? 0.005 : 0; row.push(put(Math.sin(f) * (0.11 + ru) * rr, Math.sin(a) * 0.118 + ru, Math.cos(f) * 0.131 * rr, j / n, i / 7, 1)); } rows.push(row); }
    const brim = [], under = []; for (let j = 0; j <= n; j++) { const f = (j / n + 0.5) * Math.PI * 2, e = 0.016 + 0.034 * smooth(0.3, 1, Math.cos(f)); brim.push(put(Math.sin(f) * (0.11 + e), -0.008, Math.cos(f) * (0.131 + e), j / n, 0.02, 0.95)); under.push(put(Math.sin(f) * 0.1, -0.012, Math.cos(f) * 0.12, j / n, 0.1, 0.4)); }
    for (let i = 0; i < 7; i++) for (let j = 0; j < n; j++) { O.t('core', rows[i][j], rows[i][j + 1], rows[i + 1][j]); O.t('core', rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]); } for (let j = 0; j < n; j++) { O.t('core', brim[j], brim[j + 1], rows[0][j]); O.t('core', brim[j + 1], rows[0][j + 1], rows[0][j]); O.t('core', under[j], under[j + 1], brim[j]); O.t('core', under[j + 1], brim[j + 1], brim[j]); } O.smoothN(from);
  }
  if (S.prop === 'tube') { const q = locate('foreL', 0.3, [0.5, 0.5, 1]), pts = []; for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push(add(add(q.c, q.n, 0.004 + Math.sin(t * 2.6) * 0.05), [noise(t * 3, 1, 2) * 0.05, -t * 0.42, 0], 1)); } tube(O, 'core', pts, pts.map(() => 0.0028), 5, 'grime', [0.5, 0.52, 0.48], [[BI.foreL, 1]], { us: 0.9, vs: 0.1 }); }
  /* 環境遮蔽 → 頂點色 */
  { const P = Float32Array.from(O.p), N = Float32Array.from(O.n), solid = []; for (const g of ['legs', 'core']) for (let t = 0, G = O.g[g]; t < G.length; t += 3) if (![5, 3, 7].includes(O.kind[G[t]])) solid.push(G[t], G[t + 1], G[t + 2]); const ao = vertexAO(P, N, new BVH(P, Uint32Array.from(solid)), 48, 0.22, 3); for (let i = 0; i < O.kind.length; i++) { const k = O.kind[i]; if (k === 5) continue; const a = k === 2 || k === 6 ? lerp(0.6, 1, ao[i]) : clamp(0.28 + ao[i] * 0.86, 0.25, 1); for (let q = 0; q < 3; q++) O.c[i * 3 + q] *= a; } }
  return { id, S, O, tex, J, F };
}
/* 壓縮成遊戲用的檔案：位置 16 位元、法線 8 位元、權重 8 位元 */
function pack(O, f, head) {
  const n = O.kind.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; if (n > 65535) throw new Error('頂點太多 ' + n); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], O.p[i * 3 + k]); hi[k] = Math.max(hi[k], O.p[i * 3 + k]); }
  const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), col = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 4 + k] = clamp(Math.round((O.p[i * 3 + k] - lo[k]) / (hi[k] - lo[k]) * 65534 - 32767), -32767, 32767); nor[i * 4 + k] = Math.round(clamp(O.n[i * 3 + k], -1, 1) * 127); col[i * 4 + k] = clamp(Math.round(O.c[i * 3 + k] * 255), 0, 255); } col[i * 4 + 3] = O.glow[i] || 0; uv[i * 2] = clamp(Math.round(O.uv[i * 2] * 65535), 0, 65535); uv[i * 2 + 1] = clamp(Math.round(O.uv[i * 2 + 1] * 65535), 0, 65535); let s = 0, mx = 0; for (let k = 0; k < 4; k++) { si[i * 4 + k] = O.si[i * 4 + k]; const w = Math.round(O.sw[i * 4 + k] * 255); sw[i * 4 + k] = w; s += w; if (w > sw[i * 4 + mx]) mx = k; } sw[i * 4 + mx] += 255 - s; }
  const idx = Uint16Array.from([].concat(...['legs', 'core', 'stump', 'prop'].map(g => Array.from(O.g[g] || [])))), r5 = a => a.map(x => +x.toFixed(5)); return L.writeBin(f, Object.assign({ lo: r5(lo), hi: r5(hi), legs: O.g.legs.length, core: O.g.core.length, stump: O.g.stump.length }, O.g.prop && O.g.prop.length ? { prop: O.g.prop.length } : {}, head), { pos, nor, uv, col, si, sw, idx });
}
async function save(Z) {
  const { O, J, F, id } = Z, dir = L.path.join(L.ROOT, 'assets/undead'), r5 = a => a.map(x => +x.toFixed(5)), jj = {}; for (const k in J) jj[k] = r5(J[k]);
  const b = pack(O, L.path.join(dir, id + '.bin'), { id, J: jj, eye: [r5(F.eyeL), r5(F.eyeR)], mouth: r5(F.mouth) }), c = await L.webp(L.path.join(dir, id + '.webp'), W, H, Z.tex.col, { alpha: true, q: 88 }), m = await L.webp(L.path.join(dir, id + '_n.webp'), Z.tex.W2, Z.tex.H2, Z.tex.nrm, { q: 84 });
  console.log(id, '頂點', O.kind.length, '三角', (O.g.legs.length + O.g.core.length) / 3, '斷腿面', O.g.stump.length / 3, '｜網格', b >> 10, 'K 顏色', c >> 10, 'K 法線', m >> 10, 'K');
}
module.exports = { SPEC, build, save, pack };
if (require.main === module) (async () => { const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SPEC); for (const id of ids) await save(build(id)); })();
