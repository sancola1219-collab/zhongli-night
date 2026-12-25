'use strict';
/* 細緻地標（一）：擺在地圖的哪裡、佔多大一塊地。
   模型是離線做好的（tools/oldstreet 之類），資料在 assets/<名字>/：plan.js（開場就要：範圍、房子輪廓、門）、scene.bin、atlas.webp、light.webp（走近才下載，js/kitplace.js）。
   這個檔案排在 assets/map/base.js 後面、city.js 前面：路要先改好，路網才會照新的位置建。
   KITP.at(x, z)：這一點在不在細緻地標裡（樹、路燈、圍牆、攤子、路邊停車都不放進來）。 */
(function () {
const RG = window.MAPRG, M = window.ZHONGLI_MAP;
/* 每個地標：pos、ry＝擺的位置和轉的角度；roads(M, 工具)＝要改的路；spots＝任務和店家的定位點 */
const PLACE = {
  oldstreet: {
    name: '三坑老街', pos: [2194.35, 0.065, 12113.37], ry: 0.8692, id0: 9000000,
    /* 要改的路。座標是地標自己的 (s, q)：第一個、最後一個點用來找是哪條路；p 是新的走法（null＝那一點不動）；j 是路口在第幾個點 */
    roads: [
      { nm: '三坑老街', a: [-104.04, 10.49], b: [84.69, -0.29], w: 3.4, kit: 1, p: [null, [-98, 9.6], [-90, 10], [-80, 11], [-66, 12.4], [-48, 14.1], [-36, 15.2], [-28, 15], [-20, 13.4], [-14, 11.6], [-8, 7.9], [-3.5, 4.4], [0, 1], [3, -1.6], [7, -2.35], [30, -2.7], [46, -2.8], [60, -2.7], [72, -2.7], [87.3, -2.65]], j: [0, 19] }, // 街道真正的彎法（量街景得來）；kit：路面是地標自己的，不畫柏油
      { nm: '三坑老街', a: [84.69, -0.29], b: [89.72, -31.89], p: [[87.3, -2.65], [88.3, -9], [89, -20], [89.6, -36.2]], j: [0, 3] },
      { nm: '永福路255巷', a: [84.69, -0.29], ins: [[88.9, 3], [88.9, 13]], drop: 2 }, // 從大樓旁邊走，不穿過房子
    ],
    joints: [[84.69, -0.29, 87.3, -2.65], [89.72, -31.89, 89.6, -36.2]], // 路口搬家：從哪裡搬到哪裡，接在那裡的路都跟著動
    spots: { ltOld: [24.6, -2.6, 24.6, -4.15] }, // 地標中心、老街小吃站的地方（地標自己的座標）
    pool: { y: -0.215, b: [[-78, 8.6], [-71.65, 8.56], [-69.94, 8.58], [-69.4, 8.68], [-69.27, 8.86], [-68.9, 8.83], [-68.55, 8.64], [-68.1, 8.7], [-67.75, 8.52], [-66.7, 8.38], [-65.7, 8.28], [-65.35, 8.42], [-65.05, 8.78]], f: [[-78, 8.97], [-73.5, 9.04], [-71.31, 9.12], [-69.86, 9.42], [-69.38, 9.51], [-68.95, 9.55], [-68.52, 9.62], [-67.75, 9.75], [-67.33, 9.79], [-66.65, 9.87], [-65.95, 9.88], [-65.55, 9.74], [-65.05, 8.82]] }, // 洗衣池的水面：後緣、前緣
    street: [-24, -14, 95, 9], start: [9.5, -2.55, Math.PI / 2], // 新遊戲從這裡出發，面向永福宮
    people: { oDe: [90.4, -6.6, -Math.PI / 2, '永福宮前'], oChen: [-17.5, 9.4, 0, '老街街口'], oZhu: [25, -0.7, Math.PI, '老街中間'], oBike: [22.6, -1.3, Math.PI / 2, '老街中間'], oTaxi: [-24, 12.3, Math.PI / 2, '老街街口'], oTemple: [86.5, -1.2, -Math.PI / 2, '永福宮'] }, // 接任務的人和任務地點：位置、朝哪邊、名字
  },
  ltpond: {
    name: '龍潭大池', pos: [-1742, 0.065, 10152], ry: 0.50298, id0: 9001000, atlas: '../oldstreet/atlas.webp', // 跟老街共用一張圖
    roads: [{ nm: '光雕吊橋', a: [-10.4, -0.7], b: [169.8, 0.2], w: 2.4, kit: 1 }, { nm: '九曲橋', a: [267.5, -164.2], b: [244.5, -30.9], w: 2.7, kit: 1 }], // 橋面、欄杆、橋墩都是模型自己的
    street: [-22, -16, 172, 16],
    lawn: { p: [[265.9, 25.7], [244.5, -30.9], [239.8, -41], [236.6, -47.9], [213.7, -39.3], [203.8, -41.1], [194.3, -38], [188.8, -28.7], [163.6, -16.3], [155.8, -22.4], [142.7, -19.8], [138.5, -11.8], [139.3, -1], [140.4, 8.3], [153.5, 10], [161.6, 8.5], [176.4, 43.3], [194.1, 61.3]], // 島上的草地：遊戲的立體草長在這裡（shore.js 的 ISLE）
      no: [[[236, -28.3], [205.3, -15.7], [182.6, -5.6], [186.8, 15.6], [194.6, 15.4], [204.8, 45], [249, 29], [240.4, 6], [244.1, -6.8]], [[166.8, 11.2], [175.8, 7.6], [194.5, 50.9], [184.8, 55.1]]],
      ln: [[2.6, [[138, 0], [173, 0], [178.6, -1.6], [184.2, -3.6]]], [1.9, [[244.3, -31.4], [241.6, -24.4], [238.4, -17.6]]], [2.7, [[240.2, -9.2], [245.6, 3.4], [251.8, 16.1], [258.2, 21.6], [266.2, 25.9]]]] },
  },
  jingfu: {
    name: '桃園景福宮', pos: [8546.9, 0.065, -4609.3], ry: 0.5097, id0: 9002000, atlas: '../oldstreet/atlas.webp', paths: 1, // paths：地圖上原本畫在廟埕裡的步道不用畫
    roads: [ // 廟埕兩邊的單行道：窄一點、順一點，跟人行道的邊對齊
      { nm: '中正路', a: [16.2, 49.7], b: [16.1, -37.5], w: 5.6, p: [null, [17.4, 40], [18.1, 30], [18.3, 6], [17.6, -25], [16.1, -37.5]], at: [[16.2, 49.7, 0], [18.3, 6, 3], [16.1, -37.5, 5]] },
      { nm: '中正路', a: [-19.8, -32.7], b: [-14.7, 51.3], w: 5.6, p: [null, [-18.9, -8.7], [-18.1, 3.2], [-17.9, 5.7], [-17.4, 38], [-15.1, 46.3], [-14.7, 51.3]], at: [[-19.8, -32.7, 0], [-18.1, 3.2, 2], [-17.9, 5.7, 3], [-15.1, 46.3, 5], [-14.7, 51.3, 6]] },
    ],
    spots: { tyTemple: [0, 9.5, 0, 12] },
    street: [-20, -34, 20, 52],
  },
  tystation: {
    name: '桃園車站', pos: [8873.45, 0.065, -3936.54], ry: -2.8463, id0: 9003000, paths: 1,
    roads: [ // 站前的單行圈：從站房前面過去、繞過圓環、從百貨前面出來（tools/station/frame.js 算的）
      { nm: null, a: [81.7, 62.5], b: [48.3, 124.7], w: 6.4, kit: 1, p: [null,[78,61.7],[77,59.7],[76,56.9],[75,54],[74,51.1],[72.9,48.1],[71.6,45],[70,41.8],[68,38.5],[65.8,35.6],[63.2,33.1],[60.2,30.9],[57,29.2],[53.7,28],[50.1,27.2],[46,26.6],[41.6,26.3],[36.6,26.3],[30,26.3],[0,26.3],[-17,26.3],[-20.7,26.7],[-23.6,27.3],[-26,28.6],[-28.3,30.8],[-30.2,33.6],[-31,36.4],[-30.2,39.2],[-28.3,42],[-26,44.2],[-23.6,45.5],[-20.7,46.2],[-17,46.6],[-12.3,46.8],[-6.8,46.7],[0,46.6],[28,46.8],[34.4,47.2],[39.5,47.9],[44,49],[48.1,50.6],[51.5,52.6],[54.5,55],[57.1,57.7],[59.2,60.7],[61,64],[62.6,67.2],[64,70.7],[65,76.2],[65.8,85.8],[66.2,97.4],[66.3,106.3],[63.8,111.8],[58.6,117.1],[53.7,121.2],[48.3,124.7]], at: [[81.7,62.5,0],[78,61.7,1],[66.3,106.3,52],[48.3,124.7,56]] },
    ],
    spots: { tyStation: [0, 6, 2, 18.75] },
    train: { id: 'taoyuan', at: [13.75, 13.1], y: 0.515 }, // 售票機擺在雨遮下面
    street: [-44, 0, 92, 58],
  },
};
const KITP = window.KITP = { list: [], place: PLACE };
const pip = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
/* 照上面的表改路。路口在每條路上都是同一個點，所以搬路口要把接在那裡的路一起改 */
function reroute(K, o) {
  const at = (r, end) => { const n = r.p.length; return K.local(r.p[end ? n - 2 : 0], r.p[end ? n - 1 : 1]); }, same = (q, c) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 1.5, near = M.roads.filter(r => { for (let i = 0; i < r.p.length; i += 2) if (r.p[i] > K.bb[0] - 60 && r.p[i] < K.bb[2] + 60 && r.p[i + 1] > K.bb[1] - 60 && r.p[i + 1] < K.bb[3] + 60) return true; return false; }), jt = (o.joints || []).map(q => { for (const r of near) for (let k = 0; k < r.j.length; k += 2) { const v = r.j[k], c = K.local(r.p[2 * v], r.p[2 * v + 1]); if (same(c, q)) return [r.j[k + 1], K.world(q[2], q[3])]; } return null; });
  K.roads = []; for (const e of o.roads || []) {
    const r = near.find(q => (e.nm ? q.n >= 0 && M.names[q.n] === e.nm : q.n < 0) && same(at(q), e.a) && (!e.b || same(at(q, 1), e.b))); if (!r) { console.warn('找不到要改的路 ' + e.nm); continue; } K.roads.push(r); if (e.w) r.w = e.w; if (e.kit) r.kit = 1;
    if (e.p) { const p = []; e.p.forEach(c => p.push(...(c ? K.world(c[0], c[1]) : [r.p[0], r.p[1]]))); const j = []; for (let k = 0; k < r.j.length; k += 2) { if (e.at) { const q = K.local(r.p[2 * r.j[k]], r.p[2 * r.j[k] + 1]); let b = e.at[0]; for (const t of e.at) if (Math.hypot(t[0] - q[0], t[1] - q[1]) < Math.hypot(b[0] - q[0], b[1] - q[1])) b = t; j.push(b[2], r.j[k + 1]); p[2 * b[2]] = r.p[2 * r.j[k]]; p[2 * b[2] + 1] = r.p[2 * r.j[k] + 1]; /* 路口照原本的點，一公分都不差 */ } else j.push(k ? e.j[1] : e.j[0], r.j[k + 1]); } r.p = p; r.j = j; }
    else if (e.ins) { const q = Array.from(r.p), add = []; for (const c of e.ins) add.push(...K.world(c[0], c[1])); q.splice(2, (e.drop - 1) * 2, ...add); const d = e.ins.length - (e.drop - 1); r.p = q; r.j = r.j.map((v, k) => k % 2 || v === 0 ? v : v + d); }
  }
  if (o.paths) for (const r of M.roads) if (r.c >= 10 && !r.b) { let n = 0; for (let i = 0; i < r.p.length; i += 2) if (K.at(r.p[i], r.p[i + 1])) n++; if (n * 2 >= r.p.length / 2) r.kit = 1; }
  for (const q of jt) if (q) for (const r of M.roads) for (let k = 0; k < r.j.length; k += 2) if (r.j[k + 1] === q[0]) { r.p = Array.from(r.p); r.p[2 * r.j[k]] = q[1][0]; r.p[2 * r.j[k] + 1] = q[1][1]; }
}
KITP.setHide = (name, s) => { const o = PLACE[name]; if (!o) return; o.hide = new Set(); for (const g of s.split(' ')) { const [k, l] = g.split('='); for (const c of l.split('.')) o.hide.add(c + ':' + k); } };
KITP.plan = function (name, d) { // assets/<名字>/plan.js 呼叫
  const o = PLACE[name]; if (!o || !M) return; const c = Math.cos(o.ry), s = Math.sin(o.ry), px = o.pos[0], pz = o.pos[2], F = d.foot;
  const G = new Uint8Array(F.w * F.h); { let k = 0, v = 0; for (const q of F.s.split(' ')) { const n = parseInt(q, 36); if (v) G.fill(1, k, k + n); k += n; v ^= 1; } }
  const K = { name, label: o.name, o, d, ry: o.ry, pos: o.pos, local: (x, z) => { x -= px; z -= pz; return [x * c - z * s, x * s + z * c]; }, world: (x, z) => [x * c + z * s + px, -x * s + z * c + pz] };
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = K.world(F.x0 + a * F.w * F.d, F.z0 + b * F.h * F.d); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } K.bb = [x0, z0, x1, z1];
  K.at = (x, z) => { if (x < x0 || x > x1 || z < z0 || z > z1) return false; const q = K.local(x, z), i = Math.floor((q[0] - F.x0) / F.d), j = Math.floor((q[1] - F.z0) / F.d); return i >= 0 && j >= 0 && i < F.w && j < F.h && G[j * F.w + i] === 1; };
  K.houses = d.houses.map((h, k) => { const p = []; for (let i = 0; i < h[1].length; i += 2) p.push(...K.world(h[1][i], h[1][i + 1])); let a = 0; const bb = [1e9, 1e9, -1e9, -1e9]; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { a += p[j] * p[i + 1] - p[i] * p[j + 1]; bb[0] = Math.min(bb[0], p[i]); bb[2] = Math.max(bb[2], p[i]); bb[1] = Math.min(bb[1], p[i + 1]); bb[3] = Math.max(bb[3], p[i + 1]); }
    if (a < 0) { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); p.length = 0; p.push(...q); } // 統一成逆時針
    return { i: o.id0 + k, bb, make: () => ({ p, t: 3, a: Math.round(Math.abs(a) / 2), h: h[0], n: -1, m: 1, g: 1, f: 0, bb: bb.slice(), cx: 0, cz: 0, fac: 0, cp: null, stT: 1, ft: { t: 'kit', k: -1, A: 0, D: 0 }, kit: { K, k } }) }; }); // m：碰撞用模型自己的；stT：樓梯怪不要選這裡
  KITP.list.push(K);
  reroute(K, o);
  if (o.spots && M.spots) for (const q of M.spots) { const t = o.spots[q[0]]; if (!t) continue; const a = K.world(t[0], t[1]), b = K.world(t[2], t[3]); q[1] = a[0]; q[2] = a[1]; q[3] = b[0]; q[4] = b[1]; }
};
KITP.get = (x, z) => { for (const K of KITP.list) if (K.at(x, z)) return K; return null; };
/* 地標裡會長草的地方（PLACE 的 lawn：外框、挖掉的地、步道） */
const pipL = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }, dLine = (P, x, z) => { let m = 1e9; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return m; };
KITP.lawn = (x, z) => { for (const K of KITP.list) { const L = K.o.lawn; if (!L || !K.at(x, z)) continue; const q = K.local(x, z), a = q[0], b = q[1]; return pipL(L.p, a, b) && dLine(L.p, a, b) > 0.6 && !L.no.some(p => pipL(p, a, b)) && !L.ln.some(l => dLine(l[1], a, b) < l[0]); } return false; };
KITP.at = (x, z) => { for (const K of KITP.list) if (K.at(x, z)) return true; return false; };
/* 分區拆開的時候：壓到地標的舊房子不要（region.js 呼叫） */
RG.drop = b => { for (const K of KITP.list) { const B = K.bb, q = b.bb; if (q[2] < B[0] || q[0] > B[2] || q[3] < B[1] || q[1] > B[3]) continue; const p = b.p, n = p.length;
  for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, L = Math.max(1, Math.ceil(Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) / 1.5)); for (let k = 0; k < L; k++) if (K.at(p[i] + (p[j] - p[i]) * k / L, p[i + 1] + (p[j + 1] - p[i + 1]) * k / L)) return true; }
  for (let x = q[0] + 1; x < q[2]; x += 2) for (let z = q[1] + 1; z < q[3]; z += 2) if (pip(p, x, z) && K.at(x, z)) return true; } return false; };
/* 分區拆開的時候：地標自己的房子放進去（只有輪廓，地圖、門、怪物用） */
RG.extra = C => { const out = []; for (const K of KITP.list) for (const h of K.houses) if (h.bb[2] >= C.x0 && h.bb[0] < C.x1 && h.bb[3] >= C.z0 && h.bb[1] < C.z1) out.push(h); return out; };
})();
