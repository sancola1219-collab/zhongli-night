/* 屋脊和脊上的東西：兩頭翹的正脊（兩面貼花）、雙龍搶珠、小寶塔；彩色的龍 */
const { lerp } = require('../bake/num'), PI = Math.PI;
module.exports = function (K, B) {
  const { spl, dragon, G, GD, CR, R, circ } = B, E = {};
  const DCS = E.DCS = [{ s: 0x3f7d5c, b: 0xe0cfa2, h: 0x4f9068, n: 0xd9c89a, m: [0xb5604c, 0xd8ab60, 0x86a07a], f: [0xc9a24a, 0xd3ab5c, 0xb96a52] }, { s: 0x3c6b92, b: 0xe2d2a8, h: 0x4a7fa6, n: 0xe0cf9e, m: [0xc0654c, 0xd8ab60, 0x7ea07f], f: [0xd0a548, 0xb8604a, 0x5a8f6c] }];
  const LEG = [[0.3, [0.02, -0.12], [-0.12, -0.3], 1], [0.7, [-0.18, -0.02], [-0.34, 0.06], 1]];
  /* 兩條龍往中間的火珠游；w 半寬、s 大小 */
  E.pair = (y, z, w, s, o) => { o = o || {}; for (const g of [1, -1]) K.keep(() => { K.move(o.x || 0, y, z); if (g < 0) K.sc(-1, 1, 1); K.sc(s, s, s); const q = w / s; dragon(K, spl([[q - 0.2, 0.7, 0], [q * 0.86, 0.95, 0.08], [q * 0.68, 0.28, 0.05], [q * 0.5, 0.55, 0], [q * 0.34, 0.95, 0.04], [q * 0.2, 1.2, 0.03]], 4), { r: 0.17, face: -1, hs: 0.5, tilt: 0.05, c: DCS[o.c || 0], sk: 'tScA', fin: () => -PI / 2, legs: LEG }); });
    if (o.tower) { const x = o.x || 0; for (let i = 0; i < 3; i++) { const r = (0.42 - i * 0.1) * s, y0 = y + i * 0.42 * s; G([0xb8553a, 0xc9a24a, 0x4f8f6a][i]); K.lathe(x, y0, z, [[r * 0.72, 0], [r * 0.72, 0.26 * s], [r * 1.3, 0.28 * s], [r * 0.7, 0.42 * s]], 6, { ang: 20 }); } G(GD); K.lathe(x, y + 1.26 * s, z, [[0.12 * s, 0], [0.15 * s, 0.1 * s], [0.05 * s, 0.24 * s], [0.02 * s, 0.6 * s], [0, 0.66 * s]], 8); }
    else { const x = o.x || 0; G(0xd2622f); K.ball(x, y + 1.0 * s, z, 0.2 * s, 0.2 * s, 0.2 * s, 12, 8); G(GD); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; K.rod([x + Math.cos(a) * 0.2 * s, y + 1.0 * s + Math.sin(a) * 0.2 * s, z], [x + Math.cos(a) * 0.44 * s, y + 1.0 * s + Math.sin(a) * 0.44 * s, z], 0.045 * s, 4, { r2: 0.005 }); } } };
  /* 正脊：w 半寬、h 高、up 兩頭翹多高；沿著 x */
  E.ridge = (y, z, w, h, up, o) => { o = o || {}; const x0 = o.x || 0, yr = x => y + h + up * Math.pow(Math.abs(x) / w, 3), n = Math.max(8, Math.round(w * 2)), Q = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(-w - 0.3, w + 0.3, i / n); return [x0 + x, yr(x), z]; }), t = o.t || 0.15; K.set({ cls: 'base', occ: true }); G(CR); K.sweep([[-t, -h - 0.15], [t, -h - 0.15], [t, 0], [-t, 0]], Q, { ang: 30, up: [0, 1, 0] }); G(0xa8583a); for (const v of [0, -h * 0.98]) K.sweep([[-t - 0.06, v], [t + 0.06, v], [t + 0.06, v + 0.1], [-t - 0.06, v + 0.1]], Q, { ang: 30, up: [0, 1, 0] });
    const m = Math.max(3, Math.round(2 * w / 0.55)); for (const s of o.one ? [1] : [1, -1]) for (let i = 0; i < m; i++) { const x = lerp(-w, w, (i + 0.5) / m); K.put(o.fig && i % 4 === 2 && s > 0 ? 'tmas' + i % 2 : 'tflo' + (i + (s > 0 ? 0 : 2)) % 4, x0 + x, yr(x) - h * 0.5, z + s * (t + 0.03), s > 0 ? 0 : PI, { s: o.fs || 1.2 }); }
    for (const g of [1, -1]) { K.put('tphx', x0 + g * (w + 0.25), yr(w) + 0.25, z, g * PI / 2, { s: 0.7 }); } return yr; };
  return E;
};
