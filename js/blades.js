'use strict';
/* 日輪刀（blades.js）：六把有屬性的武士刀──模型、握法、腰間的刀鞘、擁有與存檔。
   刀的外形：刀身有弧度（鎬造：刃先、平地、鎬筋、鎬地、庵棟，切先有橫手線和圓弧的刃口），每把的刃紋不同（湾刃、丁子、三峰、亂刃、互目、直刃），
   刀身是屬性的顏色、刃口保留磨亮的銀白；鎺（金色、斜銼紋）、上下切羽、每把不同的透雕鍔、柄卷（兩股絲線交叉成菱形，交叉處隆起，菱形裡看得到白色鮫皮）、
   目貫、目釘、緣、頭（頭上有交叉的柄絲）；腰間的鞘（漆、鯉口、栗形、下緒、鐺）。
   刀名、招式、鍔的圖樣全部是原創，只參考「日式刀、屬性顏色」的感覺。
   座標跟開山刀一樣：原點在鍔的中心，刀身往 +y、刀刃朝 -z、柄往 -y，公尺。招式和劍氣在 bladefx.js，鑄刀師父的任務在 smith.js。 */
(function () {
const FPV = G.fpv; if (!FPV || !FPV.extra) return;
const V3 = THREE.Vector3, PI = Math.PI, TW = Math.PI * 2;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------- 六把刀 ---------- */
const LIST = [
  { id: 'nb_water', el: '水', name: '瀾青', color: 0x2f8ff0, deep: 0x0b3a86, glow: 0x6cc8ff, hamon: 'notare', ito: 0x1c2f5c, metal: 0x5d636c, tsubaC: 0x1f2833, rim: 0xc4c9d0, tsuba: 'wave', saya: 0x081730, sayaTint: ['rgba(20,48,92,.6)'], sayaPat: 'wave', sageo: 0x9fc4e6,
    forms: ['碎浪斬', '迴潮輪', '萬頃潮'], desc: '刀身像深海一樣青，刃紋是緩緩起伏的浪。出招像水，一刀接一刀不會斷。' },
  { id: 'nb_flame', el: '炎', name: '赫焰', color: 0xf0521a, deep: 0x7a1606, glow: 0xffa040, hamon: 'choji', ito: 0x7d1416, metal: 0xc8983a, tsubaC: 0x8a4a22, rim: 0xd9ac4c, tsuba: 'plume', saya: 0x1a0605, sayaTint: ['rgba(74,16,10,.6)'], sayaPat: 'ember', sageo: 0xd8a040,
    forms: ['焰昇斬', '炎爆落', '鳳翼焚空'], desc: '赤紅的刀身透著橙光，刃紋像一朵朵花苞。出手猛烈，帶著火。' },
  { id: 'nb_thunder', el: '雷', name: '鳴霆', color: 0xf0c020, deep: 0x7a5200, glow: 0xfff08a, hamon: 'sanbon', ito: 0x17171a, metal: 0x1d1d20, tsubaC: 0xa8822e, rim: 0x2a2620, tsuba: 'tomoe', saya: 0x0c0c0e, sayaTint: ['rgba(34,30,36,.55)'], sayaPat: 'flake', sageo: 0xe6c440,
    forms: ['閃步斬', '連環雷', '九天鼓'], desc: '金黃的刀身，刃紋是一組組尖尖的三座峰。快得像打雷，看到光的時候已經砍完了。' },
  { id: 'nb_wind', el: '風', name: '嵐翠', color: 0x38c47c, deep: 0x0c5a34, glow: 0x9cffcf, hamon: 'midare', ito: 0x1e4a34, metal: 0x667052, tsubaC: 0x3c5844, rim: 0xb89a54, tsuba: 'vane', saya: 0x0d2a1c, sayaTint: ['rgba(30,86,58,.55)'], sayaPat: 'gale', sageo: 0xe2ebe2,
    forms: ['十字裂風', '旋風捲', '千刃颯'], desc: '翠綠的刀身，刃紋亂中有序，像被風吹亂的草。刀風會把人和車捲起來。' },
  { id: 'nb_rock', el: '岩', name: '玄岩', color: 0xb5773e, deep: 0x4c2a10, glow: 0xffbf7a, hamon: 'gunome', ito: 0x4a2e1c, metal: 0x47413c, tsubaC: 0x37312d, rim: 0x5a524a, tsuba: 'mount', saya: 0x3a332e, sayaTint: ['rgba(0,0,0,0)'], sayaPat: 'stone', sageo: 0x7a2a1a,
    forms: ['裂地斬', '岩牙陣', '崩山墜'], desc: '赭褐色的厚重刀身，刃紋是一顆顆圓圓的連峰。一刀下去，地面都會裂開。' },
  { id: 'nb_mist', el: '霞', name: '朧霞', color: 0xd9d2ff, deep: 0x968cc8, bm: 0.72, glow: 0xf4f0ff, hamon: 'suguha', ito: 0xa49cc0, metal: 0xb2b2be, tsubaC: 0x9c9cab, rim: 0xe8e8f0, tsuba: 'moon', saya: 0x241d3a, sayaTint: ['rgba(84,70,128,.5)'], sayaPat: 'mist', sageo: 0xeeeaf6,
    forms: ['流霞三疊', '朧影', '霞月千斬'], desc: '淡紫白的刀身，筆直的刃紋，像清晨的霧，看不清刀從哪裡來。' },
];
const BL = G.blades = { list: LIST, byId: {}, ids: LIST.map(d => d.id), owned: {}, last: null, START: 'nb_water', STARTS: ['nb_water', 'nb_flame', 'nb_thunder'] }; /* 一出場身上就有三把不同屬性的刀：水「瀾青」（拿在手上）、炎「赫焰」、雷「鳴霆」；風、岩、霞三把找鑄刀師父解任務 */
for (const d of LIST) BL.byId[d.id] = d;

/* 武器表：近戰（第 1 類），跟開山刀放在一起；傷害、招式在 bladefx.js（劍氣跟飛彈一樣 520） */
for (const d of LIST) WEAPONS[d.id] = { name: '日輪刀・' + d.name, short: d.name, cat: 1, melee: true, blade: d, dmg: 60, range: 2.5, cd: 0.02, cleave: 3 };
WORDER.splice(WORDER.indexOf('machete') + 1, 0, ...BL.ids);

/* ---------- 尺寸 ---------- */
const KS = BL.KS = { y0: 0.0045, L: 0.72, sori: 0.07, w0: 0.0316, w1: 0.0222, t0: 0.0037, t1: 0.0026, ty: 0.885, ur: 0.7, hTop: -0.0165, hBot: -0.243, ax: 0.0125, az: 0.0157, P: 0.0252 };
const spineZ = t => KS.w0 / 2 + KS.sori * t * t - (t > KS.ty ? 0.003 * Math.pow((t - KS.ty) / (1 - KS.ty), 2) : 0);
function sec(t) { // 刀身這一段的斷面：棟的 z、刃到棟的寬、鎬的半厚
  let w, tr;
  if (t <= KS.ty) { const k = t / KS.ty; w = lerp(KS.w0, KS.w1, k); tr = lerp(KS.t0, KS.t1, k); }
  else { const s = (t - KS.ty) / (1 - KS.ty), c = Math.max(0.004, Math.sqrt(Math.max(0, 1 - s * s))); w = KS.w1 * c; tr = KS.t1 * Math.pow(c, 0.75); }
  return { y: KS.y0 + KS.L * t, zs: spineZ(t), w, tr };
}
/* 刀身上一點（t：0 鎺 → 1 刀尖；u：0 刃口 → 1 棟）在刀的座標裡（給刀光、劍氣的位置用） */
BL.at = function (t, u, out) { const s = sec(t); return (out || new V3()).set(0, s.y, s.zs - s.w * (1 - u)); };
BL.tipY = KS.y0 + KS.L;

/* ---------- 幾何小工具 ---------- */
function gridGeo(rows, uvs, flip) { // rows[i][j]=[x,y,z]：自動算平滑法線；flip 換三角形繞向（法線朝外）
  const nI = rows.length, nJ = rows[0].length, pos = new Float32Array(nI * nJ * 3), uv = new Float32Array(nI * nJ * 2), idx = [];
  for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++) { const k = i * nJ + j, p = rows[i][j]; pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2]; const q = uvs ? uvs[i][j] : [j / (nJ - 1), i / (nI - 1)]; uv[k * 2] = q[0]; uv[k * 2 + 1] = q[1]; }
  for (let i = 0; i < nI - 1; i++) for (let j = 0; j < nJ - 1; j++) { const a = i * nJ + j, b = a + 1, c = a + nJ, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function mergeGeos(list) { // 同一個材質的零件合成一個網格（少很多次繪製）
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni); let o = 0, oi = 0;
  for (const g0 of list) { const g = g0.index ? g0 : g0; if (!g.attributes.normal) g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, n = P.count;
    for (let i = 0; i < n; i++) { pos[(o + i) * 3] = P.getX(i); pos[(o + i) * 3 + 1] = P.getY(i); pos[(o + i) * 3 + 2] = P.getZ(i); nor[(o + i) * 3] = N.getX(i); nor[(o + i) * 3 + 1] = N.getY(i); nor[(o + i) * 3 + 2] = N.getZ(i); if (T) { uv[(o + i) * 2] = T.getX(i); uv[(o + i) * 2 + 1] = T.getY(i); } }
    if (g.index) { const I = g.index; for (let k = 0; k < I.count; k++) idx[oi + k] = I.getX(k) + o; oi += I.count; } else { for (let k = 0; k < n; k++) idx[oi + k] = o + k; oi += n; }
    o += n; g0.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
}
const xf = (g, m) => { g.applyMatrix4(m); return g; };
const M4 = () => new THREE.Matrix4();
function shapeOf(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; }
function pathOf(pts) { const s = new THREE.Path(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; }
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
function outline(rf, n) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TW; o.push(polar(rf(a), a)); } return o; }
function band(cf, wf, n, capA) { // 沿著中心線 cf(τ) 寬 wf(τ) 的一條（透雕的孔）；capA：起點加半圓
  const L = [], R = [], d = 1e-3;
  for (let i = 0; i <= n; i++) { const t = i / n, p = cf(t), q = cf(Math.min(1, t + d)), p0 = cf(Math.max(0, t - d)); let tx = q[0] - p0[0], ty = q[1] - p0[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const w = wf(t);
    L.push([p[0] - ty * w, p[1] + tx * w]); R.push([p[0] + ty * w, p[1] - tx * w]); }
  const out = L.concat(R.reverse());
  if (capA) { const p = cf(0), q = cf(d), w = wf(0); let tx = q[0] - p[0], ty = q[1] - p[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const a0 = Math.atan2(-tx, ty); for (let k = 1; k < 12; k++) { const a = a0 - k / 12 * PI; out.push([p[0] + Math.cos(a) * w, p[1] + Math.sin(a) * w]); } }
  return out;
}
/* 平面圖形（x,z）擠出成厚度 d、中心在 y=yc 的板子（鍔、切羽） */
function plate(shape, d, bev, yc) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0002, d - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * 0.9, bevelOffset: -bev * 0.9, bevelSegments: 2, curveSegments: 24 });
  g.rotateX(PI / 2); g.translate(0, yc + d / 2 - bev, 0); return g;
}

/* ---------- 貼圖 ---------- */
const TX = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function ctex(c, rep, srgb) { const t = new THREE.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
let SEED = 1; const rnd = () => { SEED = (SEED * 16807) % 2147483647; return SEED / 2147483647; };
function hamonFn(kind) {
  switch (kind) {
    case 'notare': return t => 0.24 + 0.075 * Math.sin(t * PI * 9 + 0.7) * (0.8 + 0.2 * Math.sin(t * 23));                                  // 湾刃：緩緩的大浪
    case 'choji': return t => { const f = (t * 13) % 1, b = Math.sin(f * PI); return 0.19 + 0.13 * Math.pow(b, 1.6) * (0.75 + 0.35 * Math.sin(f * PI * 2 + t * 9)) + 0.02 * Math.sin(t * 70); }; // 丁子：一朵朵花苞
    case 'sanbon': return t => { const f = (t * 7.5) % 1, k = Math.floor(f * 3), g = (f * 3) % 1, tri = 1 - Math.abs(g * 2 - 1); return 0.17 + (k === 1 ? 0.15 : 0.09) * Math.pow(tri, 1.25); }; // 三峰一組，中間最高
    case 'midare': return t => 0.23 + 0.055 * Math.sin(t * 41) + 0.045 * Math.sin(t * 97 + 1.3) + 0.03 * Math.sin(t * 173 + 2.1);     // 亂刃
    case 'gunome': return t => { const f = (t * 15) % 1; return 0.18 + 0.1 * Math.pow(Math.sin(f * PI), 0.55); };                     // 互目：圓圓的連峰
    default: return t => 0.2 + 0.006 * Math.sin(t * 60);                                                                               // 直刃
  }
}
const rgb = h => [(h >> 16 & 255), (h >> 8 & 255), (h & 255)];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/* 刀身貼圖：左半張是表（+x 面），右半張是裏（-x 面）。u＝刃口→棟，v＝鎺→刀尖。顏色、粗糙度（刃紋霧面、鎬地鏡面）、發光遮罩（屬性的光只在平地） */
function bladeTex(d) {
  if (TX[d.id]) return TX[d.id];
  const W = 256, H = 768, cc = canvas(W, H), cx = cc.getContext('2d'), im = cx.createImageData(W, H), D = im.data;
  const RW = 128, RH = 384, rc = canvas(RW, RH), rx = rc.getContext('2d'), rim = rx.createImageData(RW, RH), RD = rim.data;
  const EW = 64, EH = 256, ec = canvas(EW, EH), ex = ec.getContext('2d'), eim = ex.createImageData(EW, EH), ED = eim.data;
  const hb = hamonFn(d.hamon), el = rgb(d.color), dp = rgb(d.deep), gl = rgb(d.glow), steel = [150, 158, 168], dark = [72, 76, 82];
  SEED = 7 + d.id.length * 131 + d.name.charCodeAt(0);
  const grain = (u, t) => 0.5 + 0.25 * Math.sin(t * 610 + Math.sin(u * 17 + t * 75) * 3.2) + 0.25 * Math.sin(t * 1330 + u * 40 + Math.sin(t * 210) * 2); // 板目的木紋
  const look = (u, t, side) => { // 回傳 [r,g,b, 粗糙度, 發光]
    const h = 0.055 + hb(t) * 1.25 + (side ? 0.004 * Math.sin(t * 300) : 0), gr = grain(u, t), n = rnd();
    const ashi = Math.pow(Math.max(0, Math.sin(t * 190 + Math.sin(t * 37) * 2)), 18) * sat((u - 0.07) / Math.max(0.02, h - 0.07)); // 足：從刃紋往刃口的細線
    if (u < 0.03) return [228, 233, 239, 0.12, 0, 0.95];                                                    // 刃口：磨亮
    if (u < h - 0.024) { const f = 204 + (n - 0.5) * 20 + (n > 0.985 ? 34 : 0) - ashi * 24 + 12 * sat((u - 0.03) / 0.05); return [f * 0.985, f, f * 1.025, 0.4 + n * 0.08 + ashi * 0.1, 0.12, 0.38]; } // 刃紋裡：霧白、細細亮點（沸）、足
    if (u < h + 0.014) { const k = 1 - Math.abs((u - h + 0.005) / 0.019); const c = mix3([224, 231, 240], [250, 252, 255], sat(k)); return [c[0], c[1], c[2], 0.22, 0.6, 0.55]; } // 匂口：一條柔亮的線
    if (u < KS.ur) { const k = smooth(h, KS.ur, u), c = mix3([168, 174, 184], el, 0.16 + 0.64 * k), s = 0.83 + 0.22 * gr + (n - 0.5) * 0.05, hz = 1 + 0.13 * Math.exp(-Math.pow((u - h - 0.05) / 0.03, 2)); return [c[0] * s * hz, c[1] * s * hz, c[2] * s * hz, 0.19 + gr * 0.05, 0.3 + 0.65 * k, 0.72 + 0.2 * k]; } // 平地：刃紋上方是鋼色（一層映り），越往鎬筋屬性的顏色越濃，板目的木紋
    if (u < 0.93) { const c = mix3(dark, dp, 0.72), s = 0.9 + 0.1 * gr; return [c[0] * s, c[1] * s, c[2] * s, 0.11, 0.35, 0.95]; } // 鎬地：磨得很亮、顏色深
    const c = mix3(dark, dp, 0.35); return [c[0], c[1], c[2], 0.17, 0.1, 0.9];                               // 棟
  };
  for (let y = 0; y < H; y++) { const t = 1 - (y + 0.5) / H; for (let x = 0; x < W; x++) { const side = x >= 128, u = ((x % 128) + 0.5) / 128, c = look(u, t, side), k = (y * W + x) * 4; D[k] = Math.min(255, c[0]); D[k + 1] = Math.min(255, c[1]); D[k + 2] = Math.min(255, c[2]); D[k + 3] = 255; } }
  cx.putImageData(im, 0, 0);
  // 表面（+x）平地近鎺的地方刻刀名（直書，貼圖上下壓扁才會是正方形的字）
  cx.save(); cx.translate(66, H * (1 - 0.105)); cx.scale(1, 0.34); cx.font = 'bold 34px "Noto Serif TC","PMingLiU",serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  for (let i = 0; i < d.name.length; i++) { const yy = (i - (d.name.length - 1) / 2) * 38; cx.fillStyle = 'rgba(255,255,255,0.35)'; cx.fillText(d.name[i], 1.2, yy + 1.5); cx.fillStyle = 'rgba(10,12,18,0.85)'; cx.fillText(d.name[i], 0, yy); }
  cx.restore();
  for (let y = 0; y < RH; y++) { const t = 1 - (y + 0.5) / RH; for (let x = 0; x < RW; x++) { const u = ((x % 64) + 0.5) / 64, c = look(u, t, x >= 64), k = (y * RW + x) * 4, r = Math.round(sat(c[3]) * 255); RD[k] = r; RD[k + 1] = r; RD[k + 2] = Math.round(sat(c[5]) * 255); RD[k + 3] = 255; } } /* 綠＝粗糙度、藍＝金屬度 */
  rx.putImageData(rim, 0, 0);
  for (let y = 0; y < EH; y++) { const t = 1 - (y + 0.5) / EH; for (let x = 0; x < EW; x++) { const u = ((x % 32) + 0.5) / 32, c = look(u, t, x >= 32), k = (y * EW + x) * 4, e = sat(c[4]); ED[k] = gl[0] * e; ED[k + 1] = gl[1] * e; ED[k + 2] = gl[2] * e; ED[k + 3] = 255; } }
  ex.putImageData(eim, 0, 0);
  return (TX[d.id] = { map: ctex(cc, false, true), rough: ctex(rc), emis: ctex(ec, false, true) });
}
function sameTex() { // 鮫皮：象牙白、一顆顆小凸點
  if (TX.same) return TX.same;
  const c = canvas(128, 128), x = c.getContext('2d'); x.fillStyle = '#e6dfcb'; x.fillRect(0, 0, 128, 128); SEED = 99;
  for (let i = 0; i < 420; i++) { const px = rnd() * 128, py = rnd() * 128, r = 1.2 + rnd() * 2.6, g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 0, px, py, r);
    g.addColorStop(0, 'rgba(255,253,245,1)'); g.addColorStop(0.7, 'rgba(232,224,204,1)'); g.addColorStop(1, 'rgba(176,166,140,0.9)'); x.fillStyle = g; for (const ox of [0, -128, 128]) for (const oy of [0, -128, 128]) { x.beginPath(); x.arc(px + ox, py + oy, r, 0, TW); x.fill(); } }
  const t = ctex(c, true, true); t.repeat.set(3, 6); return (TX.same = t);
}
function itoTex() { // 柄絲：扁平的絲線，斜斜的織紋（灰階，顏色由材質給）
  if (TX.ito) return TX.ito;
  const N = 64, c = canvas(N, N), x = c.getContext('2d'), im = x.createImageData(N, N), D = im.data;
  for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) { const tw = Math.sin(((xx + y * 2) % 16) / 16 * TW) * 0.5 + 0.5, fine = Math.sin(xx / N * TW * 16) * 0.5 + 0.5, edge = Math.pow(Math.sin((xx + 0.5) / N * PI), 0.35);
    const v = (150 + 70 * tw + 25 * fine) * (0.55 + 0.45 * edge), k = (y * N + xx) * 4; D[k] = D[k + 1] = D[k + 2] = Math.min(255, v); D[k + 3] = 255; }
  x.putImageData(im, 0, 0); return (TX.ito = ctex(c, true, true));
}
function lineTex() { // 鎺的斜銼紋（凹凸貼圖）
  if (TX.line) return TX.line;
  const N = 64, c = canvas(N, N), x = c.getContext('2d'), im = x.createImageData(N, N), D = im.data;
  for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) { const v = 128 + 110 * Math.sin((xx + y) / N * TW * 10), k = (y * N + xx) * 4; D[k] = D[k + 1] = D[k + 2] = v; D[k + 3] = 255; }
  x.putImageData(im, 0, 0); const t = ctex(c, true); t.repeat.set(2, 1); return (TX.line = t);
}
/* 蒔繪（水、炎、雷三把的鞘）：用畫筆畫的，不是一格一格算的，近看線條是圓滑的。
   畫布橫的是繞鞘一圈（107 公釐）、直的是鞘的半截（360 公釐，兩截接得起來）；下面＝靠鞘口、上面＝靠鞘尾，單位都是公釐。 */
function lacquer(d) {
  const CW = 107, CH = 360, W = 128, H = 1024, c = canvas(W, H), x = c.getContext('2d'), hex = h => '#' + h.toString(16).padStart(6, '0'), rr = (a, b) => a + (b - a) * rnd();
  const tile = f => { for (const ox of [-CW, 0, CW]) for (const oy of [-CH, 0, CH]) { x.save(); x.scale(W / CW, H / CH); x.translate(ox, oy); f(); x.restore(); } };
  const line = (P, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); };
  const dust = (n, col, r0, r1, near) => { const L = []; for (let i = 0; i < n; i++) L.push([rr(0, CW), rr(0, CH), rr(r0, r1), rr(0.25, 0.95)]); if (near) for (const p of near) for (let i = 0; i < 5; i++) L.push([p[0] + rr(-7, 7) * rnd(), p[1] + rr(-7, 7) * rnd(), rr(r0, r1), rr(0.35, 1)]); tile(() => { x.fillStyle = col; for (const q of L) { x.globalAlpha = q[3]; x.beginPath(); x.arc(q[0], q[1], q[2], 0, 6.3); x.fill(); } x.globalAlpha = 1; }); };
  x.fillStyle = hex(d.saya); x.fillRect(0, 0, W, H); x.lineCap = x.lineJoin = 'round';
  { const L = []; for (let i = 0; i < 14; i++) L.push([rr(0, CW), rr(0, CH), rr(16, 40)]); tile(() => { for (const q of L) { const g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], q[2]); g.addColorStop(0, d.sayaTint[0]); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(q[0] - q[2], q[1] - q[2], q[2] * 2, q[2] * 2); } }); } // 底漆深淺不一
  if (d.sayaPat === 'wave') { // 順著鞘流的水紋，流到一半捲起浪頭
    const S = []; for (let k = 0; k < 4; k++) S.push({ x0: (k + 0.5) * CW / 4 + rr(-3, 3), a: rr(6, 10), b: rr(2, 4), p: rr(0, 6.3), q: rr(0, 6.3), r: rr(0, 6.3) });
    const px = (s, y) => s.x0 + s.a * Math.sin(y / CH * TW * 2 + s.p) + s.b * Math.sin(y / CH * TW * 5 + s.q);
    tile(() => { for (const s of S) for (const [o, w, col] of [[0, 1.5, 'rgba(70,118,176,.75)'], [-3.4, 0.8, 'rgba(150,188,220,.85)'], [3.2, 0.7, 'rgba(126,168,208,.7)'], [-6.4, 0.5, 'rgba(92,138,190,.6)'], [6.2, 0.45, 'rgba(92,138,190,.55)']]) { const P = []; for (let y = 0; y <= CH; y += 4) P.push([px(s, y) + o * (0.35 + 0.65 * Math.abs(Math.sin(y / CH * TW * 1.5 + s.r))), y]); line(P, w, col); } });
    const C = []; for (let i = 0; i < 7; i++) { const s = S[i % 4], y = (i + 0.5) * CH / 7 + rr(-8, 8); C.push([px(s, y), y, rr(6.5, 9.5), i % 2 ? 1 : -1, rr(0, 6.3), [0, 1, 2, 3, 4, 5].map(() => [rr(-1, 1), rr(-1, 1), rr(0.35, 0.85)])]); }
    tile(() => { for (const [cx, cy, R, sd, a0, foam] of C) { for (const [w, col, k] of [[2.6, 'rgba(12,30,60,.9)', 1], [1.15, 'rgba(206,226,242,.95)', 1], [0.6, 'rgba(150,188,220,.8)', 0.72]]) { const P = []; for (let i = 0; i <= 44; i++) { const f = i / 44, r = R * k * (1 - 0.86 * f), a = a0 + sd * f * 8.2; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } line(P, w, col); } x.fillStyle = 'rgba(222,236,246,.9)'; for (const q of foam) { x.beginPath(); x.arc(cx + q[0] * (R + 4), cy + q[1] * (R + 4), q[2], 0, 6.3); x.fill(); } } });
    dust(130, '#b9d2e8', 0.12, 0.28);
  } else if (d.sayaPat === 'ember') { // 暗紅漆，火舌從鞘尾往鞘口竄，描金邊，火星是金粉
    const F = []; for (let r = 0; r < 7; r++) for (let k = 0; k < 3; k++) F.push({ x: (k + (r % 2 ? 0.5 : 0) + rr(-0.14, 0.14)) * CW / 3, y: r * CH / 7 + rr(-9, 9), w: rr(7.5, 11.5), h: rr(50, 74), b: rr(-13, 13), in: rnd() < 0.7 });
    F.sort((a, b) => a.y - b.y);
    const path = (f, s) => { const w = f.w * s, h = f.h * (0.35 + 0.65 * s), b = f.b * s; x.beginPath(); x.moveTo(f.x - w, f.y); x.bezierCurveTo(f.x - w * 1.35, f.y + h * 0.3, f.x + b * 1.5 - w * 0.2, f.y + h * 0.48, f.x + b * 0.6, f.y + h); x.bezierCurveTo(f.x + b * 1.9 + w * 0.5, f.y + h * 0.62, f.x + w * 1.4, f.y + h * 0.36, f.x + w, f.y); };
    tile(() => { for (const f of F) { let g = x.createLinearGradient(0, f.y, 0, f.y + f.h); g.addColorStop(0, 'rgba(96,14,9,0)'); g.addColorStop(0.3, 'rgba(112,18,10,.9)'); g.addColorStop(0.75, 'rgba(146,34,14,.95)'); g.addColorStop(1, 'rgba(196,92,30,1)'); path(f, 1); x.fillStyle = g; x.fill();
      g = x.createLinearGradient(0, f.y, 0, f.y + f.h); g.addColorStop(0, 'rgba(206,150,62,0)'); g.addColorStop(0.28, 'rgba(206,150,62,.85)'); g.addColorStop(1, 'rgba(240,198,108,1)'); x.strokeStyle = g; x.lineWidth = 0.85; x.stroke(); if (f.in) { path(f, 0.52); x.lineWidth = 0.55; x.stroke(); } } });
    dust(210, '#d8a448', 0.14, 0.36);
  } else if (d.sayaPat === 'gale') { // 深綠漆，一束束氣流斜斜捲過去，竹葉被吹著走
    const G0 = [], F = []; for (let i = 0; i < 11; i++) G0.push({ x: rr(0, CW), y: i * CH / 11 + rr(-9, 9), w: rr(52, 92), h: rr(46, 84), a: rr(4, 10), p: rr(0, 6.3), c: rnd() < 0.5 });
    const at = (g, t) => [g.x + g.w * t, g.y + g.h * t + g.a * Math.sin(t * 4.4 + g.p)];
    tile(() => { for (const g of G0) for (const [o, w, col, t0, t1] of [[0, 1.3, 'rgba(120,186,146,.8)', 0, 1], [-3.2, 0.7, 'rgba(188,222,198,.8)', 0.1, 0.9], [3, 0.6, 'rgba(150,204,170,.7)', 0.16, 1], [-6, 0.45, 'rgba(110,170,136,.6)', 0.3, 0.84], [5.8, 0.4, 'rgba(110,170,136,.55)', 0.06, 0.66]]) { const L = []; for (let i = 0; i <= 30; i++) { const t = t0 + (t1 - t0) * i / 30, q = at(g, t); L.push([q[0], q[1] + o * Math.sin(Math.min(1, t * 1.4) * 1.6)]); }
      line(L, w, col); if (o === 0 && g.c) { const e = L[30], k = L[28], a0 = Math.atan2(e[1] - k[1], e[0] - k[0]), C = []; for (let i = 0; i <= 26; i++) { const f = i / 26, r = 5.6 * (1 - 0.82 * f), a = a0 - PI / 2 + 6.4 * f; C.push([e[0] - Math.sin(a0) * 5.6 + Math.cos(a) * r, e[1] + Math.cos(a0) * 5.6 + Math.sin(a) * r]); } line(C, 1, 'rgba(188,222,198,.85)'); } } });
    for (let i = 0; i < 34; i++) { const g = G0[i % G0.length], t = rr(0.05, 0.95), q = at(g, t); F.push([q[0] + rr(-8, 8), q[1] + rr(-10, 10), Math.atan2(g.h, g.w) + rr(-0.6, 0.6), rr(8, 15), rr(1.5, 2.6), ['#7fb48c', '#a4cfa8', '#5f9a74', '#c2a45c'][i % 4], rr(-2.5, 2.5)]); }
    tile(() => { for (const f of F) { x.save(); x.translate(f[0], f[1]); x.rotate(f[2]); x.beginPath(); x.moveTo(-f[3], 0); x.quadraticCurveTo(-f[3] * 0.2, -f[4] * 2 + f[6], f[3], f[6]); x.quadraticCurveTo(-f[3] * 0.1, f[4] * 1.7 + f[6], -f[3], 0); x.fillStyle = f[5]; x.fill(); x.strokeStyle = 'rgba(12,40,26,.7)'; x.lineWidth = 0.4; x.beginPath(); x.moveTo(-f[3], 0); x.quadraticCurveTo(0, f[6] * 0.6, f[3] * 0.92, f[6]); x.stroke(); x.restore(); } });
    dust(150, '#cfe6d2', 0.12, 0.28);
  } else if (d.sayaPat === 'stone') { // 石目塗：一塊塊磨過的石面，縫是深的，幾條縫用銅金補起來
    const NX = 6, NY = 17, ID = [], im = x.createImageData(W, H), D = im.data, B0 = rgb(d.saya); for (let i = 0; i < NX * NY; i++) ID.push([rr(0.12, 0.88), rr(0.12, 0.88), rnd(), rnd()]);
    for (let py = 0; py < H; py++) for (let qx = 0; qx < W; qx++) { const u = qx / W * NX, v = py / H * NY, iu = Math.floor(u), iv = Math.floor(v); let f1 = 9, f2 = 9, a = 0, c2 = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((iv + j + NY) % NY) * NX + (iu + i + NX) % NX, q = ID[k], dx = iu + i + q[0] - u, dy = (iv + j + q[1] - v) * 1.18, r = dx * dx + dy * dy; if (r < f1) { f2 = f1; c2 = a; f1 = r; a = k; } else if (r < f2) { f2 = r; c2 = k; } }
      const e = Math.sqrt(f2) - Math.sqrt(f1), q = ID[a], n = rnd(), gold = (a * 7 + c2 * 7 + a * c2) % 6 === 0, tilt = (u - iu - q[0]) * (q[3] - 0.5) + (v - iv - q[1]) * (q[2] - 0.5); let m = 0.72 + 0.5 * q[2] + tilt * 0.5 + (n - 0.5) * 0.2 + (n > 0.965 ? 0.35 : 0), C = B0; if (e < 0.11 && gold) { C = [206, 146, 74]; m = 0.75 + 0.4 * (1 - e / 0.11) + (n - 0.5) * 0.12; } else if (e < 0.08) m *= 0.36 + 0.5 * e / 0.08; else if (e < 0.14) m *= 1.16;
      const o = (py * W + qx) * 4; D[o] = Math.min(255, C[0] * m); D[o + 1] = Math.min(255, C[1] * m); D[o + 2] = Math.min(255, C[2] * m); D[o + 3] = 255; }
    x.putImageData(im, 0, 0);
  } else if (d.sayaPat === 'mist') { // 紫漆，一層層圓頭的霞雲順著鞘飄，銀色的細邊，中間藏著彎月
    const M = []; for (let i = 0; i < 46; i++) M.push([rr(0, CW), rr(0, CH), rr(34, 92), rr(3.4, 7.6), rr(0.12, 0.42), rnd() < 0.5 ? 1 : -1]); M.sort((p, q) => p[4] - q[4]);
    const cap = (X, Y, L, R) => { x.beginPath(); x.arc(X, Y + R, R, PI, 0); x.arc(X, Y + L - R, R, 0, PI); x.closePath(); };
    tile(() => { for (const [X, Y, L, R, al, s] of M) { const g = x.createLinearGradient(X - R * s, 0, X + R * s, 0); g.addColorStop(0, 'rgba(206,196,236,' + al + ')'); g.addColorStop(0.5, 'rgba(168,154,212,' + al * 0.55 + ')'); g.addColorStop(1, 'rgba(120,104,170,0)'); cap(X, Y, L, R); x.fillStyle = g; x.fill(); line([[X - R * s, Y + R], [X - R * s, Y + L - R]], 0.55, 'rgba(236,232,250,' + Math.min(0.95, al * 1.9) + ')'); x.beginPath(); x.arc(X, Y + R, R, s > 0 ? PI : 0, PI * 1.5, s < 0); x.stroke(); x.beginPath(); x.arc(X, Y + L - R, R, s > 0 ? PI : 0, PI * 0.5, s > 0); x.stroke(); } });
    const N = []; for (let i = 0; i < 6; i++) N.push([rr(0, CW), (i + 0.5) * CH / 6 + rr(-12, 12), rr(6, 8.5), rr(0, 6.3)]);
    tile(() => { for (const [X, Y, R, a] of N) { x.save(); x.translate(X, Y); x.rotate(a); x.beginPath(); x.arc(0, 0, R, 0.9, TW - 0.9); x.arc(R * 0.28, 0, R * 0.84, TW - 1.15, 1.15, true); x.closePath(); x.fillStyle = '#e9e6f4'; x.fill(); x.restore(); } });
    dust(260, '#dcd6ee', 0.12, 0.3);
  } else { // 黑漆，金色閃電一路劈下來，分岔，旁邊撒金粉
    const B = [], near = []; const bolt = (x0, y0, len, dir, w, st) => { const P = [[x0, y0]]; let a = x0, y = y0, s = rnd() < 0.5 ? 1 : -1; while (y < y0 + len) { const h = rr(st * 0.55, st * 1.5); a += s * rr(st * 0.25, st * 0.85) + dir * h; y += h; P.push([a, y]); if (rnd() < 0.82) s = -s; } B.push([P, w]); return P; };
    for (let k = 0; k < 3; k++) { const P = bolt(rr(8, 24) + k * CW / 3, k * CH / 3 + rr(-14, 14), rr(150, 205), rr(-0.1, 0.1), 1.9, 15); for (let i = 1; i < P.length - 1; i++) { near.push(P[i]); if (rnd() < 0.62) bolt(P[i][0], P[i][1], rr(16, 44), rr(0.35, 0.8) * (rnd() < 0.5 ? 1 : -1), 0.85, 8); } }
    tile(() => { for (const [P, w] of B) { line(P, w * 4.6, 'rgba(255,164,40,.08)'); line(P, w * 2.6, 'rgba(255,176,56,.17)'); } for (const [P, w] of B) for (let i = 1; i < P.length; i++) line([P[i - 1], P[i]], w * (1 - 0.72 * i / P.length), '#e6b64e'); for (const [P, w] of B) if (w > 1) line(P.slice(0, Math.ceil(P.length * 0.7)), 0.5, '#fff0c0'); });
    dust(420, '#c99c44', 0.12, 0.34, near);
  }
  return ctex(c, true, true);
}
function sayaTex(d) { // 鞘的漆：每把不同的花樣（水紋、火舌、閃電、風紋、石目、霧）
  const k = 'saya' + d.id; if (TX[k]) return TX[k]; SEED = 31 + d.name.charCodeAt(1); return (TX[k] = lacquer(d));
}

/* ---------- 材質（每把刀一組，第一、第三人稱共用：招式時刀身發光兩邊一起亮） ---------- */
const MAT = {}; let SH = null;
function shared(L) {
  if (SH) return SH;
  const S = o => new THREE.MeshStandardMaterial(o);
  SH = { gold: S({ color: 0xd8b45c, metalness: 0.95, roughness: 0.24 }), habaki: S({ color: 0xc99a48, metalness: 0.95, roughness: 0.3, bumpMap: lineTex(), bumpScale: 0.00012 }),
    same: S({ color: 0xcdbf9f, map: sameTex(), bumpMap: sameTex(), bumpScale: 0.00025, roughness: 0.62, metalness: 0 }), mekugi: S({ color: 0x8a6a3e, roughness: 0.7, metalness: 0 }),
    horn: S({ color: 0x141214, roughness: 0.22, metalness: 0.1 }), seppa: S({ color: 0xd6b060, metalness: 0.95, roughness: 0.2 }) };
  return SH;
}
/* 晚上：鞘上的水紋、火舌、閃電微微發亮（只有花紋亮，底漆不亮），鞘和柄的輪廓有一點同色的邊光，背著也分得出是哪一把 */
const NT = BL.NT = { value: 0 };
function sayaGlow(d) {
  const k = 'sgl' + d.id; if (TX[k]) return TX[k]; const s = sayaTex(d).image, c = canvas(s.width, s.height), x = c.getContext('2d'); x.drawImage(s, 0, 0); const im = x.getImageData(0, 0, c.width, c.height), D = im.data;
  for (let i = 0; i < D.length; i += 4) { let m = Math.max(D[i], D[i + 1], D[i + 2]) / 255; m = Math.min(1, Math.max(0, (m - 0.36) / 0.5)); D[i] = D[i + 1] = D[i + 2] = 255 * m * m * (3 - 2 * m); } x.putImageData(im, 0, 0); return (TX[k] = ctex(c, true, true));
}
function rimLit(m, col, k) {
  const c = { value: new THREE.Color(col).multiplyScalar(k) };
  m.onBeforeCompile = s => { s.uniforms.uNt = NT; s.uniforms.uRc = c; s.fragmentShader = 'uniform float uNt; uniform vec3 uRc;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rm = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0); totalEmissiveRadiance += uRc * (rm * rm * rm * uNt); }'); };
  m.customProgramCacheKey = () => 'nbRim'; return m;
}
BL.night = function (n) { if (Math.abs(n - NT.value) < 0.004 && BL._nn) return; BL._nn = 1; NT.value = n; for (const id in MAT) MAT[id].saya.emissiveIntensity = 0.75 * n; };
function matsFor(d, L) {
  if (MAT[d.id]) return MAT[d.id];
  const tx = bladeTex(d), sh = shared(L), S = o => new THREE.MeshStandardMaterial(o);
  const m = {
    blade: S({ map: tx.map, roughnessMap: tx.rough, roughness: 1, metalnessMap: tx.rough, metalness: d.bm || 1, emissive: d.glow, emissiveMap: tx.emis, emissiveIntensity: 0.1, envMapIntensity: 1.25 }),
    tsuba: S({ color: d.tsubaC, metalness: 0.78, roughness: 0.44, bumpMap: L.stippleTex, bumpScale: 0.00022 }),
    rim: S({ color: d.rim, metalness: 0.9, roughness: 0.28 }),
    fit: S({ color: d.metal, metalness: 0.88, roughness: 0.32, bumpMap: L.stippleTex, bumpScale: 0.00008 }),
    ito: S({ map: itoTex(), color: d.ito, roughness: 0.78, metalness: 0, bumpMap: itoTex(), bumpScale: 0.0003 }),
    saya: new THREE.MeshPhysicalMaterial(d.sayaPat === 'stone' ? { map: sayaTex(d), roughness: 0.72, metalness: 0.05, clearcoat: 0.15, clearcoatRoughness: 0.5, bumpMap: sayaTex(d), bumpScale: 0.00035 } : { map: sayaTex(d), roughness: 0.46, metalness: 0.03, clearcoat: 0.3, clearcoatRoughness: 0.32 }),
    sageo: S({ map: itoTex(), color: d.sageo, roughness: 0.8, metalness: 0 }),
  };
  m.blade.userData.glow = true;
  m.saya.emissive = new THREE.Color(d.color); m.saya.emissiveMap = sayaGlow(d); m.saya.emissiveIntensity = 0.75 * NT.value; rimLit(m.saya, d.color, 0.42); rimLit(m.ito, d.color, 0.16); rimLit(m.tsuba, d.color, 0.16);
  return (MAT[d.id] = Object.assign(m, sh));
}
BL.mat = id => MAT[id] || null;

/* ---------- 刀身 ---------- */
function secPts(t) { // [x, y, z, u]：刃口 → 刃 → 平地（中間微微鼓起）→ 鎬筋 → 棟的肩 → 棟的頂
  const s = sec(t), E = s.zs - s.w, te = Math.min(0.00045, s.tr * 0.2), eb = Math.min(0.0011, s.w * 0.06);
  const zr = E + KS.ur * s.w, zm = Math.max(zr + s.w * 0.02, s.zs - Math.min(0.0033, s.w * 0.12)), tm = s.tr * 0.6;
  const zh = E + eb + (zr - E - eb) * 0.5, xh = (te + (s.tr - te) * 0.5) * 1.07, u = z => (z - E) / s.w;
  return [[0, s.y, E, 0], [te, s.y, E + eb, u(E + eb)], [xh, s.y, zh, u(zh)], [s.tr, s.y, zr, u(zr)], [tm, s.y, zm, u(zm)], [0, s.y, s.zs, 1]];
}
let BGEO = null;
function bladeGeo() {
  if (BGEO) return BGEO;
  const parts = [], FACES = [[0, 1], [1, 2, 3], [3, 4], [4, 5]]; // 刃、平地、鎬地、棟：各自算法線，交界是銳利的稜線
  for (const [ta, tb, n] of [[0, KS.ty, 60], [KS.ty, 1, 16]]) { // 切先另外一段：橫手線是一條折線
    const T = []; for (let i = 0; i <= n; i++) T.push(lerp(ta, tb, i / n));
    const S = T.map(secPts);
    for (const sd of [1, -1]) for (const f of FACES) {
      const rows = [], uvs = [];
      for (let i = 0; i < T.length; i++) { const P = S[i], r = [], q = []; for (const k of f) { r.push([P[k][0] * sd, P[k][1], P[k][2]]); q.push([sd > 0 ? P[k][3] * 0.5 : 0.5 + P[k][3] * 0.5, T[i]]); } rows.push(r); uvs.push(q); }
      parts.push(gridGeo(rows, uvs, sd > 0));
    }
  }
  return (BGEO = mergeGeos(parts));
}
/* ---------- 柄 ---------- */
const hm = y => 1 - 0.055 * Math.sin(sat((y - KS.hTop) / (KS.hBot - KS.hTop)) * PI); // 柄中間稍微細一點
function ringRows(prof, ax, az, n, uvV) { // prof: [[縮放, y], ...] 由上往下；橢圓斷面
  const rows = [], uvs = [];
  for (let i = 0; i < prof.length; i++) { const [k, y] = prof[i], r = [], q = []; for (let j = 0; j <= n; j++) { const a = j / n * TW; r.push([Math.cos(a) * ax * k, y, Math.sin(a) * az * k]); q.push([j / n, uvV ? uvV(y) : i / (prof.length - 1)]); } rows.push(r); uvs.push(q); }
  return gridGeo(rows, uvs, false);
}
let HGEO = null;
function hiltGeo() {
  if (HGEO) return HGEO;
  const G2 = {};
  // 鮫皮（柄的芯）
  { const prof = []; for (let i = 0; i <= 24; i++) { const y = lerp(KS.hTop - 0.0005, KS.hBot + 0.002, i / 24); prof.push([hm(y) * 1.045, y]); } G2.core = ringRows(prof, KS.ax, KS.az, 36, y => y / 0.05); }
  // 柄絲：兩股（A、B）反方向繞，交叉點在兩個側面的中線上，交叉處上面那股隆起；中間露出菱形的鮫皮
  { const Ns = (KS.hTop - KS.hBot) / KS.P, list = [], CW = 0.0052, CH = 0.00105, HC = 0.00112, NR = 8;
    const surf = (phi, y) => { const m = hm(y), ax = KS.ax * m, az = KS.az * m, c = Math.cos(phi), s = Math.sin(phi), p = new V3(ax * c, y, az * s), n = new V3(c / ax, 0, s / az).normalize(); return [p, n]; };
    for (const sg of [1, -1]) {
      const rows = [], uvs = [], NS = Math.ceil(Ns * 44), phiOf = s => sg > 0 ? PI / 2 + TW * s : -PI / 2 - TW * s; let arc = 0, prev = null;
      for (let i = 0; i <= NS; i++) {
        const s = i / NS * Ns, y = KS.hTop - s * KS.P, [p, n] = surf(phiOf(s), y), [p2] = surf(phiOf(s + 0.004), KS.hTop - (s + 0.004) * KS.P), T = p2.sub(p).normalize();
        let lift = 0; const kc = Math.round((s + 0.25) * 2), sc = kc / 2 - 0.25, bell = Math.exp(-Math.pow((s - sc) / 0.07, 2)), top = (kc % 2 === 0) === (sg > 0); lift = top ? 0.0017 * bell : -0.0002 * bell; // 交叉：上面那股鼓起來、下面那股壓扁
        const Nn = n.clone().sub(T.clone().multiplyScalar(n.dot(T))).normalize(), Bn = new V3().crossVectors(T, Nn), wk = (1 - 0.12 * bell) * (1 + 0.24 * Math.pow(Math.abs(Math.sin(phiOf(s))), 6)); /* 柄的前後兩條稜：柄絲寬一點、幾乎併在一起，側面看才是一根實心的柄，不像彈簧 */
        if (prev) arc += p.distanceTo(prev); prev = p.clone();
        const r = [], q = []; for (let j = 0; j <= NR; j++) { const a = j / NR * TW, h = HC + lift + CH * Math.sin(a); r.push([p.x + Nn.x * h + Bn.x * CW * wk * Math.cos(a), p.y + Nn.y * h + Bn.y * CW * wk * Math.cos(a), p.z + Nn.z * h + Bn.z * CW * wk * Math.cos(a)]); q.push([j / NR, arc / 0.012]); }
        rows.push(r); uvs.push(q);
      }
      list.push(gridGeo(rows, uvs, true));
    }
    // 頭上交叉的柄絲（X 形繞過頭的底部）
    for (const b of [-0.42, 0.42]) { const pts = []; for (let i = 0; i <= 18; i++) { const g = lerp(0.12, 0.88, i / 18) * PI, h = 0.0166 * Math.cos(g), y = -0.2452 - 0.0128 * Math.sin(g); pts.push(new V3(h * Math.cos(b), y, h * Math.sin(b) * (KS.az / KS.ax))); }
      const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0017, 6, false); tg.scale(1, 1, 1); list.push(tg); }
    G2.ito = mergeGeos(list);
  }
  // 緣（柄上端的金屬環）、頭（柄尾）
  G2.fuchi = mergeGeos([ringRows([[1.02, -0.0043], [1.0, -0.0049], [1.0, -0.0168], [0.985, -0.0176]], 0.0152, 0.0185, 40),
    xf(new THREE.TorusGeometry(1, 0.06, 6, 40), M4().makeRotationX(PI / 2).premultiply(M4().makeScale(0.0152, 0.0152, 0.0185)).premultiply(M4().makeTranslation(0, -0.0172, 0)))]);
  G2.kashira = ringRows([[0.99, -0.2398], [1.0, -0.2405], [1.0, -0.247], [0.97, -0.2502], [0.86, -0.2532], [0.62, -0.2553], [0.3, -0.2562], [0.02, -0.2564]], 0.0151, 0.0182, 40);
  // 目貫（金色小裝飾，在柄絲底下，菱形裡露出一點）
  { const list = []; for (const [sx, y, z] of [[1, -0.128, -0.003], [-1, -0.112, 0.003]]) { const m = hm(y), x0 = sx * KS.ax * m;
      for (const [dy, s, dz] of [[-0.011, 0.6, 0.002], [0, 1, 0], [0.011, 0.7, -0.002]]) { const g = new THREE.SphereGeometry(1, 12, 8); g.applyMatrix4(M4().makeScale(0.0018, 0.0062 * s, 0.0042 * s).premultiply(M4().makeTranslation(x0, y + dy, z + dz))); list.push(g); } }
    G2.menuki = mergeGeos(list); }
  // 目釘（竹）
  { const y = KS.hTop - 1.25 * KS.P, g = new THREE.CylinderGeometry(0.0026, 0.0026, 2 * KS.ax * hm(y) + 0.0016, 12); g.rotateZ(PI / 2); g.translate(0, y, 0); G2.mekugi = g; }
  // 切羽（上下兩片）
  { const e = []; for (let i = 0; i < 40; i++) e.push(polar(1, i / 40 * TW)); const sh = shapeOf(e.map(p => [p[0] * 0.0158, p[1] * 0.0218]));
    G2.seppa = mergeGeos([plate(sh, 0.0012, 0.0002, 0.0035), plate(sh, 0.0012, 0.0002, -0.0035)]); }
  // 鎺：包住刀根的金色套子，上緣斜的（棟側高、刃側低）
  { const rows = [], uvs = [], NJ = 28, NI = 8;
    for (let i = 0; i <= NI; i++) { const r = [], q = [], k = i / NI; for (let j = 0; j <= NJ; j++) { const a = j / NJ * TW, c = Math.cos(a), s = Math.sin(a), hx = lerp(0.0064, 0.0053, k), hz = lerp(0.0181, 0.0174, k);
        const x = hx * Math.sign(c) * Math.pow(Math.abs(c), 0.5), z = hz * Math.sign(s) * Math.pow(Math.abs(s), 0.5) + 0.0003, top = 0.0305 + (z + hz) / (2 * hz) * 0.0058, y = lerp(0.0043, top, k); r.push([x, y, z]); q.push([j / NJ * 3, y / 0.02]); }
      rows.push(r); uvs.push(q); }
    const cap = [], top = rows[NI]; for (let j = 0; j < NJ; j++) cap.push(top[j]);
    const cg = new THREE.BufferGeometry(), cp = [], ci = []; const c0 = [0, (0.0305 + 0.0363) / 2, 0.0003]; cp.push(...c0); for (const p of cap) cp.push(p[0] * 0.999, p[1], p[2] * 0.999);
    for (let j = 0; j < NJ; j++) ci.push(0, 1 + (j + 1) % NJ, 1 + j);
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(cp.length / 3 * 2).fill(0), 2)); cg.setIndex(ci); cg.computeVertexNormals();
    G2.habaki = mergeGeos([gridGeo(rows, uvs, true), cg]); }
  return (HGEO = G2);
}
/* ---------- 鍔（每把不同的透雕） ---------- */
const TGEO = {};
function tsubaGeo(kind) {
  if (TGEO[kind]) return TGEO[kind];
  let out, holes = [], rim = 0;
  if (kind === 'wave') { // 圓鍔＋三道捲起來的浪
    out = outline(() => 0.0385, 96); rim = 0.0385;
    for (let k = 0; k < 3; k++) { const a0 = k * TW / 3 + 0.35;
      holes.push(band(t => { const cu = smooth(0.62, 1, t); return polar(0.0298 + 0.0036 * Math.sin(t * PI) - 0.0075 * cu, a0 + 1.1 * t + 0.8 * cu); }, t => 0.0026 * Math.pow(Math.sin(PI * Math.min(1, t * 1.08 + 0.02)), 0.6) + 0.0004, 40)); }
  } else if (kind === 'plume') { // 木瓜形（四瓣）＋八道斜斜的羽毛
    out = outline(a => 0.0372 - 0.0046 * Math.pow(Math.abs(Math.sin(2 * a)), 8), 128);
    for (let k = 0; k < 4; k++) for (const o of [-0.36, 0.05]) { const a0 = k * PI / 2 + o; holes.push(band(t => polar(0.0242 + 0.0098 * t, a0 + 0.25 * t * t), t => 0.0021 * Math.pow(Math.sin(PI * t), 0.65) + 0.0003, 24)); }
  } else if (kind === 'tomoe') { // 圓鍔＋三個逗點（巴）
    out = outline(() => 0.0375, 96); rim = 0.0375;
    for (let k = 0; k < 3; k++) { const a0 = k * TW / 3 + 0.2; holes.push(band(t => polar(0.0288 - 0.0022 * t, a0 + 1.45 * t), t => 0.0052 * Math.pow(1 - t, 0.85) + 0.0002, 36, true)); }
  } else if (kind === 'vane') { // 三瓣的風車形＋三道旋渦的風
    out = outline(a => 0.0352 + 0.0028 * Math.cos(3 * a) - 0.0018 * Math.pow(Math.abs(Math.sin(1.5 * a)), 10), 144);
    for (let k = 0; k < 3; k++) { const a0 = k * TW / 3 - 0.35; holes.push(band(t => polar(0.0238 + 0.0092 * t, a0 + 0.75 * t - 0.2 * t * t), t => 0.0034 * Math.pow(Math.sin(PI * t), 0.55) * (1 - 0.35 * t) + 0.0003, 30)); }
    for (let k = 0; k < 3; k++) { const c = k * TW / 3 + PI / 3; holes.push(band(t => polar(0.0236 + 0.0038 * t, c - 0.25 + 0.5 * t), t => 0.0012 * Math.pow(Math.sin(PI * t), 0.7) + 0.0002, 16)); }
  } else if (kind === 'mount') { // 八角鐵鍔＋山形
    out = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TW + PI / 8, b = (i + 1) / 8 * TW + PI / 8; for (let k = 0; k < 6; k++) { const f = k / 6, p = polar(0.0395, a), q = polar(0.0395, b), rr = 1 - 0.035 * Math.sin(f * PI) * 0; out.push([lerp(p[0], q[0], f) * rr, lerp(p[1], q[1], f) * rr * 1.05]); } }
    const mtn = (ang, s) => { const ca = Math.cos(ang), sa = Math.sin(ang), P2 = (r, tg) => [ca * r - sa * tg, sa * r + ca * tg];
      return [[0.0245, -0.0112], [0.0300, -0.0075], [0.0346, -0.0035], [0.0318, 0.0002], [0.0332, 0.0032], [0.0296, 0.0068], [0.0245, 0.0105]].map(([r, tg]) => P2(0.0245 + (r - 0.0245) * s, tg * s)); };
    holes.push(mtn(0, 1), mtn(PI, 1), mtn(PI / 2, 0.85), mtn(-PI / 2, 0.85));
  } else { // 'moon'：圓鍔＋一彎新月＋三朵小雲
    out = outline(() => 0.0378, 96); rim = 0.0378;
    const c0 = polar(0.0292, 0.15); holes.push(band(t => { const a = -1.3 + 2.6 * t; return [c0[0] - Math.cos(a) * 0.0058, c0[1] + Math.sin(a) * 0.0058]; }, t => 0.0031 * Math.pow(Math.sin(PI * t), 0.8) + 0.0002, 32));
    for (const a of [PI - 0.75, PI, PI + 0.75]) { const cc = polar(0.0292, a); holes.push(band(t => { const r = 0.0042 * (1 - 0.55 * t), q = a + 2.6 * t * 1.6; return [cc[0] + Math.cos(q) * r, cc[1] + Math.sin(q) * r]; }, t => 0.0012 * (1 - 0.6 * t) + 0.0003, 24, true)); }
  }
  const sh = shapeOf(out); for (const h of holes) sh.holes.push(pathOf(h));
  const plateG = plate(sh, 0.0056, 0.0005, 0);
  let rimG = null; if (rim) { const s2 = shapeOf(outline(() => rim + 0.0002, 96)); s2.holes.push(pathOf(outline(() => rim - 0.0024, 96))); rimG = plate(s2, 0.0062, 0.0005, 0); }
  return (TGEO[kind] = { plate: plateG, rim: rimG });
}

/* ---------- 整把刀（第一人稱、第三人稱、身上、裝備欄都用這一把） ---------- */
function bladeModel(L, d) {
  const g = new THREE.Group(), info = { g, slide: new THREE.Group(), sightY: 0, muzzle: null, adsZ: -0.3, hip: [0.16, -0.22, -0.42], blade: d };
  g.add(info.slide);
  const M = matsFor(d, L), H = hiltGeo(), T = tsubaGeo(d.tsuba), add = (geo, m, p) => { const o = new THREE.Mesh(geo, m); (p || g).add(o); return o; };
  const hilt = new THREE.Group(); g.add(hilt); info.hilt = hilt;
  info.bladeMesh = add(bladeGeo(), M.blade);
  add(H.habaki, M.habaki, hilt); add(H.seppa, M.seppa, hilt); add(T.plate, M.tsuba, hilt); if (T.rim) add(T.rim, M.rim, hilt);
  add(H.fuchi, M.fit, hilt); add(H.kashira, M.fit, hilt); add(H.core, M.same, hilt); add(H.ito, M.ito, hilt); add(H.menuki, M.gold, hilt); add(H.mekugi, M.mekugi, hilt);
  return info;
}
for (const d of LIST) FPV.extra[d.id] = L => bladeModel(L, d);
/* 雙手握：右手在鍔下面、左手在柄尾（跟球棒一樣兩手拳心相對，中指根在柄的兩側） */
for (const d of LIST) FPV.GRIPS[d.id] = { R: { K: [0.0278, -0.043, 0.0005], z: [0, 0, -1], x: [0, -1, 0], fist: 1 }, L: { K: [-0.0278, -0.207, 0.0005], z: [0, 0, -1], x: [0, -1, 0], fist: 1 } };
BL.model = id => FPV.gunModel(id);

/* ---------- 腰間的鞘（刃朝上插在左腰，柄往前上方伸出來；拿在手上時只剩空鞘） ---------- */
const SGEO = {};
function sayaGeo() {
  if (SGEO.body) return SGEO;
  const N = 26, rows = [], uvs = [], endRows = [], endUvs = [], te = 1.035, cz = t => KS.sori * t * t + 0.0012 * t;
  const ring = (t, k, yOff) => { const y = KS.y0 + KS.L * t + (yOff || 0), hx = lerp(0.0136, 0.0113, t) * k, hz = lerp(0.0198, 0.0163, t) * k, r = [], q = []; for (let j = 0; j <= N; j++) { const a = j / N * TW, c = Math.cos(a), s = Math.sin(a); r.push([hx * Math.sign(c) * Math.pow(Math.abs(c), 0.8), y, cz(t) + hz * Math.sign(s) * Math.pow(Math.abs(s), 0.8)]); q.push([j / N, t * 2]); } return [r, q]; };
  const tE = te - 0.045 / KS.L;
  for (let i = 0; i <= 40; i++) { const t = lerp(0.034, tE, i / 40), [r, q] = ring(t, 1); rows.push(r); uvs.push(q); }
  for (let i = 0; i <= 10; i++) { const f = i / 10, t = lerp(tE, te, f), k = f < 0.55 ? 1.03 : 1.03 * Math.sqrt(Math.max(0.0004, 1 - Math.pow((f - 0.55) / 0.45, 2))), [r, q] = ring(t, k); endRows.push(r); endUvs.push(q); } // 鐺：圓頭
  SGEO.body = gridGeo(rows, uvs, true); SGEO.end = gridGeo(endRows, endUvs, true);
  { const r2 = [], q2 = []; for (const [t, k] of [[0.0, 1.0], [0.002, 1.07], [0.03, 1.07], [0.034, 1.0]]) { const [r, q] = ring(t, k); r2.push(r); q2.push(q); } SGEO.koi = gridGeo(r2, q2, true); } // 鯉口（牛角）
  { const ys = KS.y0 + KS.L * 0.13, z0 = cz(0.13); const g = new THREE.SphereGeometry(1, 14, 10); g.applyMatrix4(M4().makeScale(0.0062, 0.0095, 0.0068).premultiply(M4().makeTranslation(-0.0135, ys, z0 + 0.004))); // 栗形（外側）
    const hole = new THREE.TorusGeometry(0.0034, 0.0013, 6, 14); hole.rotateY(PI / 2); hole.translate(-0.0193, ys, z0 + 0.004); SGEO.kuri = mergeGeos([g, hole]); }
  { // 下緒：在栗形穿過去，繞鞘四圈，在外側打一個結（垂在半空中的繩圈看起來像鐵絲）
    const ys = KS.y0 + KS.L * 0.13, list = [], CR = 0.0021, on = (a, y, up) => { const t = (y - KS.y0) / KS.L, hx = lerp(0.0136, 0.0113, t), hz = lerp(0.0198, 0.0163, t), c = Math.cos(a), s = Math.sin(a), n = new V3(c / hx, 0, s / hz).normalize(); return new V3(hx * Math.sign(c) * Math.pow(Math.abs(c), 0.8), y, cz(t) + hz * Math.sign(s) * Math.pow(Math.abs(s), 0.8)).addScaledVector(n, up); };
    const wrap = (y0, y1, rev) => { const pts = []; for (let i = 0; i <= 28; i++) { const f = i / 28; pts.push(on(PI / 2 + (rev ? -1 : 1) * f * TW, lerp(y0, y1, f), CR * 0.75)); } return pts; }, cord = (q, r, n) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), n || 26, r || CR, 5, false);
    for (const [a, b2, rv] of [[0.012, 0.02], [0.0166, 0.0246], [0.04, 0.032, true], [0.0446, 0.0366, true], [0.056, 0.064], [0.0606, 0.0686]]) list.push(cord(wrap(ys + a, ys + b2, rv)));
    /* 結：兩個環貼在鞘的外側，兩條尾巴往下 */
    const yk = ys + 0.064, tied = list.slice(); for (const s of [-1, 1]) { const lp = [], tl = []; for (let i = 0; i <= 16; i++) { const f = i / 16, a = Math.sin(f * PI); lp.push(on(PI + s * 0.98 * a, yk + 0.0085 * Math.sin(f * TW) + 0.014 * a, CR * (1.5 + 0.9 * a))); } for (let i = 0; i <= 12; i++) { const f = i / 12; tl.push(on(PI + s * (0.12 + 0.34 * Math.sin(f * 2.2)), yk + 0.062 * f, CR * 0.9)); } tied.push(cord(lp, CR * 0.9, 18), cord(tl, CR * 0.9, 8)); }
    { const k = new THREE.SphereGeometry(0.0052, 10, 8); k.scale(0.7, 1, 1.15); k.applyMatrix4(M4().makeTranslation(...on(PI, yk, CR * 0.9).toArray())); tied.push(k); }
    SGEO.sageo = mergeGeos(tied); }
  return SGEO;
}
/* 入鞘的刀：同材質的零件合成一塊（三把一起掛在身上，比以前掛一把只多畫十次） */
const SPART = {};
function sayaParts(d) {
  if (SPART[d.id]) return SPART[d.id]; const S = sayaGeo(), H = hiltGeo(), T = tsubaGeo(d.tsuba); FPV.gunModel(d.id);
  if (!SGEO.horn) SGEO.horn = mergeGeos([S.end, S.koi, S.kuri]); if (!H.fit) { H.fit = mergeGeos([H.fuchi, H.kashira]); H.gold = mergeGeos([H.seppa, H.menuki]); }
  return (SPART[d.id] = { S, H, T, M: MAT[d.id] });
}
function sayaModel(d) {
  const { S, H, T, M } = sayaParts(d), g = new THREE.Group(), hilt = new THREE.Group();
  const add = (geo, m, p, sh) => { const o = new THREE.Mesh(geo, m); o.castShadow = !!sh; p.add(o); return o; };
  add(S.body, M.saya, g, true); add(SGEO.horn, M.horn, g); add(S.sageo, M.sageo, g);
  add(T.plate, M.tsuba, hilt); if (T.rim) add(T.rim, M.rim, hilt); add(H.fit, M.fit, hilt); add(H.core, M.same, hilt); add(H.ito, M.ito, hilt, true); add(H.gold, M.gold, hilt);
  g.add(hilt); return { g, hilt }; // 收在鞘裡：只看得到柄和鍔；拔出來時 hilt 藏起來
}
BL.sayaModel = sayaModel;
/* 掛在牆上、刀架上的刀（入鞘，約 1200 面）：鞘是一條順著反り彎的管子，貼圖、柄絲、鐔的顏色跟細的那把一樣 */
const LITE = {};
BL.lite = function (id) {
  const d = BL.byId[id] || LIST[0]; let L = LITE[d.id];
  if (!L) { const st = sayaTex(d).clone(); st.needsUpdate = true; st.center.set(0.5, 0.5); st.rotation = Math.PI / 2; const it = itoTex().clone(); it.needsUpdate = true; it.repeat.set(2, 8);
    const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new V3(0, KS.y0 + 0.01 + (KS.L + 0.04) * t, KS.sori * t * t)); }
    L = LITE[d.id] = {
      saya: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.0165, 9, false), cap: new THREE.SphereGeometry(0.0168, 9, 6, 0, TW, 0, PI / 2),
      hilt: new THREE.CylinderGeometry(0.0135, 0.0148, 0.25, 10, 1), kas: new THREE.CylinderGeometry(0.0152, 0.0145, 0.018, 10), tsu: new THREE.CylinderGeometry(0.037, 0.037, 0.006, 18), hab: new THREE.CylinderGeometry(0.017, 0.017, 0.03, 10),
      mS: new THREE.MeshStandardMaterial({ map: st, roughness: 0.32, metalness: 0.08 }), mI: new THREE.MeshStandardMaterial({ map: it, color: d.ito, roughness: 0.8, metalness: 0, bumpMap: it, bumpScale: 0.0004 }),
      mT: new THREE.MeshStandardMaterial({ color: d.tsubaC, roughness: 0.45, metalness: 0.75 }), mF: new THREE.MeshStandardMaterial({ color: d.metal, roughness: 0.35, metalness: 0.85 }) }; }
  const g = new THREE.Group(), add = (geo, m, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(0, y || 0, z || 0); o.castShadow = true; g.add(o); return o; };
  add(L.saya, L.mS); const tip = add(L.cap, L.mS, KS.y0 + 0.01 + KS.L + 0.04, KS.sori); tip.rotation.x = -0.12;
  add(L.hilt, L.mI, -0.13, -0.002); add(L.kas, L.mF, -0.262, -0.002); add(L.tsu, L.mT, -0.002, 0); add(L.hab, L.mF, 0.012, 0);
  return g;
};

/* ---------- 刀刃上燒著的劍氣（每把刀自己的屬性：水在流、火在燒、雷在跳、風在捲、岩在熔、霞在飄） ----------
   兩片薄帶貼著刀：一片在刀的平面上（刃那一側燒得比棟那一側高），一片跟刀面垂直（從後面、第一人稱也看得到）。中間刀身那一段不蓋，鋼的顏色和刃紋還看得到。
   每把刀一個材質（第一、第三人稱、近拍共用），bladefx.js 每格更新時間和強度：平常微微燒、揮刀變旺、放招最旺。 */
const AURA_VS = 'attribute float aW; varying vec2 vUv; varying float vW; void main(){ vUv = uv; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const AURA_FS = [
  'uniform vec3 uC; uniform vec3 uK; uniform float uT; uniform float uI; uniform float uM; uniform float uE; varying vec2 vUv; varying float vW;',
  'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * ns(p); p = p * 2.07 + 1.3; a *= 0.5; } return s; }',
  'void main(){',
  '  float y = vUv.y, x = vUv.x, w = vW, t = uT, f;',
  '  float reach = mix(uE, 1.0, step(0.5, x));',
  '  float len = smoothstep(0.0, 0.1, y) * (1.0 - 0.8 * smoothstep(0.84, 1.0, y));',
  '  if (uM < 0.5) { float fl = fb(vec2(x * 5.0 + sin(y * 9.0 - t * 2.0) * 0.6, y * 7.0 - t * 2.6)); f = fl * 0.8 + (0.5 + 0.5 * sin(y * 46.0 - t * 9.0 + fl * 5.0)) * 0.32; }',
  '  else if (uM < 1.5) { vec2 q = vec2(x * 4.0, y * 9.0 - t * 3.4); f = fb(q + vec2(fb(q * 1.4 + t), 0.0) * 0.9) * 1.08; }',
  '  else if (uM < 2.5) { float st = floor(t * 16.0), j = ns(vec2(y * 18.0, st)) - 0.5, j2 = ns(vec2(y * 41.0, st + 7.0)) - 0.5;',
  '    float ln = exp(-abs(w * 1.6 - 0.45 - j * 1.1 - j2 * 0.4) * 10.0) * step(0.3, hs(vec2(floor(y * 6.0), st))); f = fb(vec2(x * 6.0, y * 12.0 - t * 5.0)) * 0.62 + ln * 1.5; }',
  '  else if (uM < 3.5) { float s1 = fract(y * 7.0 + x * 2.2 - t * 2.2); f = fb(vec2(x * 3.0 + y * 6.0 - t * 3.0, y * 4.0)) * 0.75 + pow(s1, 6.0) * 0.55; }',
  '  else if (uM < 4.5) { float sp = step(0.94, hs(floor(vec2(x * 30.0, y * 60.0 - t * 9.0)))) * (1.0 - w); f = fb(vec2(x * 7.0, y * 10.0 - t * 0.9)) * 0.95 + sp; }',
  '  else { f = fb(vec2(x * 2.5 + t * 0.3, y * 4.0 - t * 0.7)) * 1.08; }',
  '  float sh = f * 1.3 - w * (1.1 / reach) + 0.18, a = smoothstep(0.0, 0.5, sh) * len, core = smoothstep(0.4, 1.0, sh) * (1.0 - w * 0.8);',
  '  float al = clamp(a * uI, 0.0, 1.0); gl_FragColor = vec4(mix(uC, uK, core) * al, al * 0.5);',
  '}'].join('\n');
const AURA = { nb_water: [0, 0x1f8cff, 0xd6f3ff, 0.5], nb_flame: [1, 0xff3a08, 0xffc23a, 0.55], nb_thunder: [2, 0xffb914, 0xfffbe2, 0.5], nb_wind: [3, 0x1fd47e, 0xe2fff0, 0.5], nb_rock: [4, 0xa8762e, 0xffe6b0, 0.45], nb_mist: [5, 0xa898ff, 0xffffff, 0.6] };
let AG = null;
function auraGeo() {
  if (AG) return AG;
  const P = [], UV = [], AW = [], IDX = [], N = 44, T1 = 1.16;
  const strip = (fn) => { const b = P.length / 3; for (let i = 0; i <= N; i++) { const t = 0.012 + (T1 - 0.012) * i / N, r = fn(t); for (const q of r) { P.push(q[0], q[1], q[2]); UV.push(q[3], t / T1); AW.push(q[4]); } }
    for (let i = 0; i < N; i++) { const a = b + i * 2; IDX.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } };
  const S = t => { const c = sec(Math.min(1, t)); if (t > 1) { c.y = KS.y0 + KS.L * t; c.w = 0; c.tr = 0; } return c; }, tap = t => 0.55 + 0.45 * (1 - smooth(0.82, T1, t));
  strip(t => { const c = S(t), e = c.zs - c.w; return [[0, c.y, e, 0.55, 0], [0, c.y, e - 0.078 * tap(t), 1, 1]]; });           // 刃那一側（在刀的平面上）
  strip(t => { const c = S(t); return [[0, c.y, c.zs, 0.45, 0], [0, c.y, c.zs + 0.042 * tap(t), 0, 1]]; });                      // 棟那一側
  for (const sg of [1, -1]) strip(t => { const c = S(t), z = c.zs - c.w * 0.5; return [[sg * c.tr, c.y, z, 0.55, 0], [sg * (c.tr + 0.05 * tap(t)), c.y, z, 1, 1]]; }); // 跟刀面垂直的兩邊
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(AW, 1)); g.setIndex(IDX); g.computeBoundingSphere();
  return (AG = g);
}
const AMAT = {};
BL.auraMat = id => { if (AMAT[id]) return AMAT[id]; const a = AURA[id]; if (!a) return null;
  return (AMAT[id] = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(a[1]) }, uK: { value: new THREE.Color(a[2]) }, uT: { value: 0 }, uI: { value: 0.6 }, uM: { value: a[0] }, uE: { value: a[3] } }, vertexShader: AURA_VS, fragmentShader: AURA_FS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, fog: false })); }; /* 顏色已經乘過透明度：背後暗掉一半再加上光，白天也看得出顏色 */
BL.aura = id => { const m = new THREE.Mesh(auraGeo(), BL.auraMat(id)); m.name = 'bladeAura'; m.renderOrder = 13; m.frustumCulled = false; m.userData.aura = true; return m; };
/* 拿在手上的刀加上劍氣（每格檢查一次；換刀時刀的模型會重做，所以要再加） */
BL.wearAura = (g, id) => { if (!g || !AURA[id]) return; for (const c of g.children) if (c.userData.aura) return; g.add(BL.aura(id)); };

BL.thumbObj = id => { const g = FPV.gunModel(id).g; g.traverse(o => { if (o.isMesh) o.geometry = o.geometry.clone(); }); return g; }; /* 裝備列的小圖：用真的材質畫（壓成單色會把刀身、柄捲變成咖啡色）；幾何複製一份，畫完可以丟掉 */
/* 身上帶三把刀：左腰、右腰、背包最外面斜揹一把。收刀時柄露在外面，拔刀時只剩空鞘。
   腰上兩把的位置由 gear.js 找（不碰到走、跑、蹲時的大腿、背包、火箭筒的尾巴、槍套），跟著骨盆動，用織帶環圈在腰帶上；
   坐下、躺下時跟背包一起放在旁邊的地上。擁有超過三把時，拿出來用的那一把換掉最久沒用的那一把。 */
const HIP = { cur: null, slots: [null, null, null], use: {}, n: 0, obj: null, objs: [null, null, null], inst: null, strap: null };
const _a = new V3(), _b = new V3(), _c = new V3(), _m = new THREE.Matrix4();
BL.hip = HIP;
BL.wearPts = () => { // 找位置用的取樣點：[x, y, z, 分量]×n（鞘一圈四點、柄兩點、鍔一圈）
  const L = []; for (let y = 0; y <= 0.766; y += 0.0255) { const t = (y - KS.y0) / KS.L, hx = lerp(0.0136, 0.0113, t), hz = lerp(0.0198, 0.0163, t), c = KS.sori * t * t; L.push(hx, y, c, 1, -hx, y, c, 1, 0, y, c + hz, 1, 0, y, c - hz, 1); }
  for (let y = -0.255; y <= -0.03; y += 0.045) L.push(0.0145, y, 0, 0.6, -0.0145, y, 0, 0.6); for (let k = 0; k < 8; k++) L.push(Math.cos(k * PI / 4) * 0.037, 0, Math.sin(k * PI / 4) * 0.037, 0.25); return L;
};
function wearSlots() {
  const p = G.player, own = BL.ids.filter(id => BL.owned[id] && p.weapons[id]), W = HIP.slots, cur = BL.last && own.indexOf(BL.last) >= 0 ? BL.last : null;
  for (let i = 0; i < 3; i++) if (W[i] && own.indexOf(W[i]) < 0) W[i] = null;
  const put = id => { if (W.indexOf(id) >= 0) return; let k = W.indexOf(null); if (k < 0) { k = 0; for (let i = 1; i < 3; i++) if ((HIP.use[W[i]] || 0) < (HIP.use[W[k]] || 0)) k = i; } W[k] = id; };
  for (const id of BL.STARTS.concat(own)) if (own.indexOf(id) >= 0 && W.indexOf(null) >= 0) put(id);
  if (cur) { if (HIP.lastUse !== cur) { HIP.lastUse = cur; HIP.use[cur] = ++HIP.n; } put(cur); }
}
/* 背後那一把：在背包的高度圖上試幾個斜度，挑最貼的 */
function backSpot(pr) {
  const f = G.gear.backBlade && G.gear.backBlade(pr.S); if (f) return f; /* 貼著背包、最裡面那一層（gear.js 排好了） */
  const GR = G.gear, dr = G.player.h && G.player.h.heldId || '', B = pr.S.bkSpot || (pr.S.bkSpot = {}), it0 = pr.S.back.list.find(q => q.id === dr), key = it0 && !it0.slot.sheath ? dr : ''; if (B[key]) return B[key];
  let best = null; const Y = new V3(), Z = new V3(), X = new V3();
  for (const a of [0.24, 0.32, 0.4]) for (const cx of [-0.1, -0.06, -0.02]) for (const cy of [-0.02, 0.04, 0.1]) for (const b of [0, 0.07, -0.07, 0.14, -0.14, 0.21]) {
    Y.set(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)); Z.set(-Math.cos(a), -Math.sin(a), 0); X.crossVectors(Y, Z).normalize(); let dz = 9; const pts = [];
    for (let y = -0.255; y <= 0.765; y += 0.02) { const w = Math.abs(y) < 0.012 ? 0.04 : 0.0205, z = y > 0 ? KS.sori * Math.pow((y - KS.y0) / KS.L, 2) : 0, t = Math.abs(y) < 0.012 ? 0.04 : 0.0145; for (const s of [-1, 0, 1]) { const px = cx + Y.x * (y - 0.25) + Z.x * (z + s * w), py = cy + Y.y * (y - 0.25) + Z.y * (z + s * w), pz = Y.z * (y - 0.25); const h = GR.outerAt(pr.S, key, px, py); pts.push(pz); if (h < 1) dz = Math.min(dz, h - 0.004 - t - pz); } }
    if (dz > 1) continue; let far = 0; for (const q of pts) far += -(q + dz); far /= pts.length; const tipX = cx + Y.x * 0.51, cost = far + Math.max(0, tipX - 0.12) * 1.5 + Math.abs(a - 0.32) * 0.1 + Math.abs(cy - 0.05) * 0.15; if (!best || cost < best.cost) best = { cost, a, b, cx, cy, dz };
  }
  if (!best) best = { a: 0.32, b: 0, cx: -0.06, cy: 0.04, dz: -0.3 };
  { const { a, b, cx, cy, dz } = best; Y.set(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)); Z.set(-Math.cos(a), -Math.sin(a), 0); X.crossVectors(Y, Z).normalize(); best.q = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(X, Y, Z)); best.p = new V3(cx - Y.x * 0.25, cy - Y.y * 0.25, dz - Y.z * 0.25); }
  best.strap = GR.bladeStrap(pr.S, key, best); return (B[key] = best);
}
function dropObj(i) { const o = HIP.objs[i]; if (o && o.g.parent) o.g.parent.remove(o.g); HIP.objs[i] = null; }
function hipTick() {
  const p = G.player, h = p && p.h, inst = h && h.sk, ok = inst && inst.bones && inst.bones.legL; wearSlots();
  if (HIP.inst !== inst) { for (let i = 0; i < 3; i++) dropObj(i); HIP.inst = inst; }
  HIP.cur = ok && BL.last && BL.owned[BL.last] && p.weapons[BL.last] ? BL.last : null;
  for (let i = 0; i < 3; i++) { const id = ok ? HIP.slots[i] : null; if (HIP.objs[i] && HIP.objs[i].id !== id) dropObj(i); if (id && !HIP.objs[i]) { const o = HIP.objs[i] = sayaModel(BL.byId[id]); o.id = id; o.g.name = 'saya:' + id; o.slot = i; } }
  HIP.obj = HIP.objs[HIP.slots.indexOf(HIP.cur)] || null; if (!ok) return;
  const GR = G.gear, pr = GR && GR.slide && GR.player && GR.player(), rig = pr && pr.inst === inst && pr.S.blade ? pr : null; let F = null;
  if (HIP.strap && (!rig || HIP.strap.parent !== rig.back || !HIP.objs[2])) { if (HIP.strap.parent) HIP.strap.parent.remove(HIP.strap); }
  for (let i = 0; i < 3; i++) { const o = HIP.objs[i]; if (!o) continue; o.hilt.visible = (DW.ok ? DW.out : p.cur) !== o.id;
    if (rig) { // 有背包：腰上兩把掛在骨盆、第三把揹在背包最外面；坐下、躺下、倒地：跟背包一起放在旁邊
      const par = i === 2 ? rig.back : rig.drop || rig.gH[i], q = i === 2 ? backSpot(rig) : rig.drop ? GR.layBlade(rig, i, o.hilt.visible) : rig.S.blade.hip[i];
      if (o.par !== par || o.spot !== q) { GR.slide(o.g, par, q.p, q.q, !o.spot); o.par = par; o.spot = q; } o.g.visible = true;
      if (i === 2) { if (!HIP.strap) { HIP.strap = new THREE.Mesh(q.strap, GR.fabMat()); HIP.strap.name = 'bladeStrap'; } HIP.strap.geometry = q.strap; if (HIP.strap.parent !== par) par.add(HIP.strap); } continue; }
    if (!F) { inst.root.updateWorldMatrix(true, false); _m.copy(inst.root.matrixWorld).invert(); const B = inst.bones, l = B.legL.getWorldPosition(_a).applyMatrix4(_m), r = B.legR.getWorldPosition(_b).applyMatrix4(_m), sp = B.spine.getWorldPosition(_c).applyMatrix4(_m), left = new V3().subVectors(l, r); left.y = 0; left.normalize();
      F = { left, fwd: new V3(-left.z, 0, left.x), up: new V3(0, 1, 0), sp: sp.clone(), mid: l.clone().add(r).multiplyScalar(0.5), show: !p.dead && p.act !== 'lie' }; F.h = sp.y - F.mid.y; }
    /* 背包還沒做好（剛開始那一兩秒、量身服裝時）：先照骨盆的左右擺 */
    const { left, fwd, up, mid, sp } = F; if (o.g.parent !== inst.root) inst.root.add(o.g); o.par = o.spot = null; const s = i === 1 ? -1 : 1, dir = new V3(), Z = new V3();
    if (i < 2) { dir.addScaledVector(fwd, -0.86).addScaledVector(up, -0.5).addScaledVector(left, s * 0.16).normalize(); Z.copy(up).addScaledVector(dir, -up.dot(dir)).normalize().negate(); o.g.position.copy(mid).addScaledVector(left, s * 0.19).addScaledVector(up, 0.11 + F.h * 0.15).addScaledVector(fwd, 0.075); }
    else { dir.addScaledVector(left, 0.3146).addScaledVector(up, -0.9492); Z.addScaledVector(left, -0.9492).addScaledVector(up, -0.3146); o.g.position.copy(sp).addScaledVector(up, 0.5).addScaledVector(fwd, -0.2).addScaledVector(left, -0.12); }
    o.g.quaternion.setFromRotationMatrix(_m.clone().makeBasis(new V3().crossVectors(dir, Z), dir, Z)); o.g.visible = F.show; }
}
BL.hipTick = hipTick;

/* ---------- 拔刀、收刀、換刀（第三人稱的主角）----------
   u 是時間軸：0～A 手伸去握住柄，A～B 順著鞘的弧線抽出來，B～1 刀尖離開鞘口、轉到架式；收刀倒著走，換刀先收再拔。
   還沒完全出鞘時，刀身和鞘在同一條弧線上（刀跟著鞘走，不會變長變短）：鞘自己先轉一點、鞘口對著手拉得到的方向，再往後退一截讓刀尖出得來（sayaMove）。
   左腰那把右手拔、左手扶鞘口；右腰那把左手拔、右手扶鞘口，出鞘後右手再接上去；背後那把從肩膀外側往右上抽。砍的時候四倍快，上車、游泳、第一人稱、舉槍就直接換好。 */
const DW = BL.dw = { inst: null, held: null, ph: null, id: null, u: 0, out: null, mesh: null, ok: false, bt: 1, cap: 1, snap: null, phi: 0, phL: 0, eP: new V3(), eQ: new THREE.Quaternion(), n: 0 };
const DA = 0.3, DB = 0.62, DT = [0.5, 0.52, 0.58], DTI = [0.42, 0.44, 0.5];
const isBl = id => !!(id && WEAPONS[id] && WEAPONS[id].blade);
/* 每個位置（左腰、右腰、背後）：抽到底時手在哪裡（從右肩算）、甩的時候刀尖經過的方向、手肘往哪裡彎。+x＝左、+z＝前 */
/* d：抽出來的方向（角色座標，+x＝左、+z＝前）；mv：鞘掛著的地方移多少；sl：鞘最少往後退多少；lp：鞘繞著哪一點轉；via：轉刀時手經過哪裡（從兩肩中間算）；mid：刀尖經過的方向；pole：手肘往哪裡彎；tw：身體轉多少；cl：肩膀往前送（y）、往上抬（z） */
const DPOS = [{ d: [-0.66, 0.26, 0.7], mv: [0.02, 0.01, 0.04], sl: 0.1, lp: 0.09, via: [-0.42, -0.24, 0.5], mid: [0.8, 0.12, 0.62], pole: [-0.75, -0.6, -0.25], tw: 0.3, cl: [0.22, 0] }, { d: [0.66, 0.26, 0.7], mv: [-0.02, 0.01, 0.04], sl: 0.1, lp: 0.09, via: [0.3, -0.24, 0.5], mid: [-0.85, 0.12, 0.55], pole: [0.75, -0.6, -0.25], tw: -0.3, cl: [-0.22, 0] }, { d: [-0.62, 0.77, 0.12], mv: [-0.03, 0, 0], sl: 0.14, lp: 0.3, via: [-0.52, 0.22, 0.3], mid: [-0.3, 0.75, -0.6], pole: [-0.95, 0.3, 0.2], tw: -0.12, cl: [0, -0.3] }];
/* 手臂短的人（女生）搆不到那麼遠：鞘多轉一點、抽的方向改高一點。XE 是改多少（0～1），拔的時候照手差多遠慢慢加；手搆得到的人一直是 0 */
const DFAR = [{ d: [-0.66, 0.5, 0.58] }, { d: [0.66, 0.5, 0.58] }, { d: [-0.4, 0.9, 0.28], mv: [0.05, -0.1, 0] }], SCAP = [0.3, 0.3, 0.36], XE = [0, 0, 0], farV = (k, n, i) => { const a = DPOS[k][n][i], b = DFAR[k][n]; return b ? a + (b[i] - a) * XE[k] : a; };
const DTO = [[0.22, 0.3, 0.36], [0.24, 0.3, 0.38], [0.34, 0.32, 0.42]], DTN = [[0.3, 0.34], [0.3, 0.36], [0.32, 0.38]]; /* 拔：伸手、抽、轉；收：抽回去、對準鞘口（秒） */
const dwPull = v => v * v * (2.4 - 1.4 * v), dwTilt = u => smooth(DA * 0.35, lerp(DA, DB, 0.6), u) * (1 - smooth(DB + 0.07, 0.97, u)), dwBack = u => smooth(DA, DB, u) * (1 - smooth(DB + 0.05, 0.95, u));
const sgP = new V3(), sgQ = new THREE.Quaternion(), sW = [0, 0, 0], sL = [0, 0, 0], sN = [0, 0, 0], smA = new V3(), smB = new V3(), smC = new V3(), smD = new V3(), smQ = new THREE.Quaternion(), smR = new THREE.Quaternion(), smM = new THREE.Matrix4(), smN = new THREE.Matrix4(), smL = new THREE.Matrix4(), ONE = new V3(1, 1, 1);
/* 鞘跟著拔刀動：a 轉的程度、c 往後退的程度（0～1）。base＝平常掛著的樣子（腰上兩把 gear.js 每格算好的，背後那把固定） */
function sayaMove(r, k, a, c) {
  const o = HIP.objs[k], C = DPOS[k], root = r.inst.root; if (!o || !o.g.parent || r.drop) return; const rig = !!o.spot, g = rig && k < 2 ? r.gH[k] : o.g, st = k === 2 && HIP.strap && HIP.strap.parent === o.g.parent ? HIP.strap : null;
  if (rig) { if (a <= 0 && c <= 0) { if (o.mvd) { o.mvd = false; o.g.position.copy(o.spot.p); o.g.quaternion.copy(o.spot.q); if (st) { st.position.set(0, 0, 0); st.quaternion.identity(); } } return; } o.mvd = true; o.g.position.copy(o.spot.p); o.g.quaternion.copy(o.spot.q); } else if (a <= 0 && c <= 0) return;
  g.updateWorldMatrix(true, true); smM.copy(root.matrixWorld).invert().multiply(o.g.matrixWorld).decompose(smA, smQ, smB); const z = KS.sori * Math.pow((C.lp - KS.y0) / KS.L, 2);
  smC.set(0, C.lp, z).applyQuaternion(smQ).add(smA); smB.set(0, 1, 0).applyQuaternion(smQ); smD.set(-farV(k, 'd', 0), -farV(k, 'd', 1), -farV(k, 'd', 2)).normalize(); smR.setFromUnitVectors(smB, smD).multiply(smQ); smQ.slerp(smR, a); smC.x += farV(k, 'mv', 0) * a; smC.y += farV(k, 'mv', 1) * a; smC.z += farV(k, 'mv', 2) * a;
  smA.copy(smC).sub(smB.set(0, C.lp, z).applyQuaternion(smQ)); const sl = sN[k] * c; /* 掛的環留在原來的地方，鞘在環裡往後滑 */
  smN.copy(g.parent.matrixWorld).invert().multiply(root.matrixWorld).multiply(smM.compose(smA, smQ, ONE)); if (k < 2 && rig) smN.multiply(smL.compose(o.spot.p, o.spot.q, ONE).invert()); smN.decompose(g.position, g.quaternion, smB);
  if (st) { smM.compose(o.g.position, o.g.quaternion, ONE).multiply(smL.compose(o.spot.p, o.spot.q, ONE).invert()).decompose(st.position, st.quaternion, smB); }
  if (sl) o.g.position.addScaledVector(smB.set(0, 1, 0).applyQuaternion(o.g.quaternion), sl); g.updateWorldMatrix(false, true);
}
/* gear.js 每格最後（腰上的刀都擺好以後）再叫一次 */
BL.sayaFix = r => { if (DW.inst === r.inst) for (let k = 0; k < 3; k++) sayaMove(r, k, sW[k], sL[k]); };
/* 拔刀時身體跟著轉：拔的那邊肩膀往前送。DW.en 是程度，動作斷掉時自己慢慢回來 */
const dwAx = new V3();
function dwTurnB(inst, b, x, y, z, a) { if (!b || !a) return; inst.root.getWorldQuaternion(smQ); dwAx.set(x, y, z).applyQuaternion(smQ); b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(smR); dwAx.applyQuaternion(smR.invert()); smQ.setFromAxisAngle(dwAx, a); b.quaternion.premultiply(smQ); b.updateMatrixWorld(true); }
function dwBody(inst, dt) {
  const on = DW.ph && !DW.ra, u = DW.u, want = on ? smooth(0, DB * 0.85, u) * (1 - smooth(DB, 0.98, u)) : 0; if (on) DW.enk = DW.ek; DW.en = (DW.en || 0) + Math.max(-dt * 5, Math.min(dt * (on ? 16 : 5), want - (DW.en || 0))); const e = DW.en, C = DPOS[DW.enk || 0]; if (!(e > 0.002)) return; const B = inst.bones;
  { B.armL.getWorldPosition(smA); B.armR.getWorldPosition(smB); inst.root.getWorldQuaternion(smQ); smA.sub(smB).applyQuaternion(smQ.invert()); const a = Math.atan2(-smA.z, smA.x); dwTurnB(inst, B.spine, 0, 1, 0, (Math.max(-0.3, Math.min(0.3, a)) - a + C.tw) * e); } /* 站著東張西望時肩膀可能轉得很開：先轉回來 */ const cl = C === DPOS[1] ? B.clavL : B.clavR; dwTurnB(inst, cl, 0, 1, 0, C.cl[0] * e); dwTurnB(inst, cl, 0, 0, 1, C.cl[1] * e);
}
/* 抽出 s 公尺時刀在哪裡：鞘的弧線當成一個圓，刀繞著圓心退出來 */
const DRAD = KS.L * KS.L / (2 * KS.sori), dcA = new V3();
function bladeOut(P, q, M, Q, s) { const a = -s / DRAD; smQ.setFromAxisAngle(dcA.set(1, 0, 0), a); P.set(0, 0, -DRAD).applyQuaternion(smQ); P.y += KS.y0; P.z += DRAD; dcA.set(0, KS.y0, 0).applyQuaternion(smQ); P.sub(dcA); P.applyQuaternion(Q).add(M); return q.copy(Q).multiply(smQ); }
const SAYA_L = { K: [-0.0245, 0.066, 0.021], z: [0, 0, 1], x: [0, 1, 0] }, SAYA_R = { K: [0.0245, 0.066, 0.021], z: [0, 0, 1], x: [0, 1, 0] };
const dwA = new V3(), dwB = new V3(), dwC = new V3(), dwM = new V3(), dwP = new V3(), dwD = new V3(), dwL = new V3(), dwE = new V3(), dwS = new V3(1, 1, 1), dqS = new THREE.Quaternion(), dqR = new THREE.Quaternion(), dqX = new THREE.Quaternion(), dqE = new THREE.Quaternion(), dqN = new THREE.Quaternion(), dqL = new THREE.Quaternion(), dqO = new THREE.Quaternion(), dwI = new THREE.Matrix4(), dwT = new THREE.Matrix4(), dwK = new THREE.Matrix4(), YUP = new V3(0, 1, 0);
const armB = o => [o.up, o.fore, o.hand], sayaOf = id => HIP.objs.find(o => o && o.id === id && o.g.parent && o.par) || null;
function dwSnap(inst) { const IK = FPV.ik, r = IK.arm(inst, 'R'), l = IK.arm(inst, 'L'); const B = armB(r).concat(armB(l)); DW.snap = B.map((b, i) => DW.prev && DW.pinst === inst ? DW.prev[i].clone() : b.quaternion.clone()); DW.bt = 0; } /* 從上一格畫面上看到的手勢接過來 */
function dwRec(inst) { const IK = FPV.ik; if (!IK || !inst.bones.armL) return; const B = armB(IK.arm(inst, 'R')).concat(armB(IK.arm(inst, 'L'))); if (!DW.prev) DW.prev = B.map(b => b.quaternion.clone()); else B.forEach((b, i) => DW.prev[i].copy(b.quaternion)); DW.pinst = inst; }
function dwTurn() { if (!DW.lP) return; (DW.tP || (DW.tP = new V3())).copy(DW.lP); (DW.tQ || (DW.tQ = new THREE.Quaternion())).copy(DW.lQ); DW.tk = 0; }
function dwDrop(inst) { const m = DW.mesh; if (inst.tpGun) dwAura(inst.tpGun, true); if (m && m !== inst.tpGun && m.parent) m.parent.remove(m); DW.mesh = null; }
/* 手從背後的柄上放下來、伸上去：手腕走一條弧線，從肩膀旁邊過，手肘在外面（直接轉關節的話整隻手會往正後方平伸）。A、Z 是頭尾的關節角度 */
const dwW = [new V3(), new V3(), new V3(), new V3()], dqW = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
function dwMid(o, inst, k, A, Z, back) { const kp = back ? k * k : (1 - k) * (1 - k), pl = DPOS[2].pole; const B = armB(o), put = q => { B.forEach((b, i) => b.quaternion.copy(q[i])); o.up.updateMatrixWorld(true); }, cur = B.map(b => b.quaternion.clone()); inst.root.getWorldQuaternion(dqW[2]); const sh = o.up.getWorldPosition(dwW[3]);
  put(A); const a = o.hand.getWorldPosition(dwW[0]); o.hand.getWorldQuaternion(dqW[0]); put(Z); const z = o.hand.getWorldPosition(dwW[1]); o.hand.getWorldQuaternion(dqW[1]); const c = dwW[2].set(-0.6, 0.1, 0.06).applyQuaternion(dqW[2]).add(sh), n = 1 - k;
  a.multiplyScalar(n * n).addScaledVector(c, 2 * k * n).addScaledVector(z, k * k); put(cur); FPV.ik.solveArm(o, a, dqW[0].slerp(dqW[1], k), new V3(lerp(-0.9, pl[0], kp), lerp(-0.5, pl[1], kp), lerp(-0.3, pl[2], kp)).normalize().applyQuaternion(dqW[2])); const m = back ? smooth(0, 0.35, k) : smooth(0, 0.08, k) * (1 - smooth(0.6, 1, k));
  B.forEach((b, i) => { dqN.copy(cur[i]).slerp(b.quaternion, m); b.quaternion.copy(dqN); }); o.up.updateMatrixWorld(true); }
/* 握柄（扶鞘）的方向繞著柄轉幾度，手腕最順 */
function dwPhi(o, spec, M, pole) { const IK = FPV.ik, B = armB(o), q0 = B.map(b => b.quaternion.clone()), h0 = o.q0.get(o.hand); let best = 0, bc = 9; for (let i = -9; i <= 9; i++) { const f = i * PI / 9, t = IK.handTarget(o, IK.rotGrip(spec, f), M); IK.solveArm(o, t.wrist, t.q, pole); const c = 2 * Math.acos(Math.min(1, Math.abs(o.hand.quaternion.dot(h0)))) + Math.abs(f) * 0.12; if (c < bc) { bc = c; best = f; } B.forEach((b, k) => b.quaternion.copy(q0[k])); o.up.updateMatrixWorld(true); } return best; }
function dwFing(o, id, S, inst) { const IK = FPV.ik, fc = IK.FIT[(inst.av.rig || inst.av.name) + '|' + id], fl = (fc && fc[S]) || IK.TPF.bar; for (let i = 1; i < 5; i++) { const v = fl.f[i - 1]; if (v) for (let k = 0; k < 3; k++) IK.flex(o, i, k, v[k]); } if (fl.t) { o.f[0][0].quaternion.copy(o.q0.get(o.f[0][0])).multiply(dqN.setFromEuler(new THREE.Euler(fl.t[0], fl.t[1], fl.t[2]))); IK.flex(o, 0, 1, fl.t[3]); IK.flex(o, 0, 2, fl.t[4]); } }
function dwSound(k) { const s = typeof Sfx !== 'undefined' ? Sfx : null; if (!s || !s.ctx) return; try { if (k) { s.noise(0.17, 0.09, 5200, 'bandpass'); s.tone(2900, 0.16, 0.018, 'sine', 3600); } else { s.noise(0.05, 0.1, 1500); s.tone(420, 0.03, 0.06, 'square'); } } catch (e) { /* 沒有聲音也沒關係 */ } }
function dwCan(p, r) { const h = p.h, o = h.po || {}; return !!(FPV.ik && r.inst.bones.armL && r.inst.bones.handR) && !r.drop && !p.veh && !p.dead && !p.swim && !p.act && !p.sit && !p.vault && !p.climb && !p.ledge && !p.pray && !p.skip && !(p.downT > 0) && !(FPV.active && FPV.active()) && !o.hands && !(o.climb > 0) && !(o.swim >= 0) && (isBl(p.cur) || !(p.aimT > 0) && !o.aim && !(o.attack > 0 && o.kind !== 'blade')); }
function dwBegin(ph, id, inst, p) {
  const o = sayaOf(id), k = o ? o.slot : -1; if (!o) return false; DW.ph = ph; DW.id = id; DW.tw0 = null; DW.ra = false; DW.gk = -1; DW.u = ph === 'out' ? 0 : 1; DW.fresh = true; if (ph === 'in') DW.cap = 1; DW.ek = k; dwSnap(inst); return k >= 0;
}
/* 走路停下來：把刀從腳邊舉到架式。起點是上一格畫面上的刀和手肘，刀尖從前面走弧線上來 */
const RAMID = [-0.2, -0.08, 0.97];
function dwRaise(inst, id, mv) {
  if (DW.mesh !== inst.tpGun || !sayaOf(id) || !mv && (!DW.gP || DW.gI !== inst || (G.player.speed || 0) > 0.8 || G.player.crouch)) return; const o = FPV.ik.arm(inst, 'R'), B = armB(o), cur = B.map(b => b.quaternion.clone());
  B.forEach((b, i) => b.quaternion.copy(DW.snap[i])); o.up.updateMatrixWorld(true); const sh = o.up.getWorldPosition(new V3()), el = o.fore.getWorldPosition(new V3()).sub(sh), ax = o.hand.getWorldPosition(new V3()).sub(sh).normalize(); B.forEach((b, i) => b.quaternion.copy(cur[i])); o.up.updateMatrixWorld(true);
  el.addScaledVector(ax, -el.dot(ax)); if (el.length() < 0.015) return; el.normalize().applyQuaternion(inst.root.getWorldQuaternion(new THREE.Quaternion()).invert());
  DW.ph = 'out'; DW.id = id; DW.ra = true; DW.dn = false; DW.rm = !!mv; DW.gk = -1; DW.u = DB; DW.tw0 = null; DW.fresh = true; DW.tk = 1; DW.phi = DW.phL = 0; DW.pid = id + 'out'; DW.raP = DW.eP.clone(); DW.raQ = DW.eQ.clone(); DW.raE = el; DW.la = null;
}
/* 開始走：把刀從架式（或舉到一半的地方）放回腳邊。終點是平常走路提刀的樣子（DW.wP，還沒走過就用預設的） */
function dwLower(inst, id, P, Q) {
  if (!P || !DW.prev || DW.pinst !== inst || DW.mesh !== inst.tpGun || !sayaOf(id)) return; dwSnap(inst); const g = DW.gP, gi = DW.gI; DW.gP = DW.gP || P.clone(); DW.gI = inst; const sp = G.player.speed, cr = G.player.crouch, eP = DW.eP.clone(), eQ = DW.eQ.clone(); DW.eP.copy(P); DW.eQ.copy(Q); G.player.speed = 0; G.player.crouch = false;
  DW.ph = null; dwRaise(inst, id); G.player.speed = sp; G.player.crouch = cr; DW.eP.copy(eP); DW.eQ.copy(eQ); DW.gP = g; DW.gI = gi; if (DW.ph === 'out') DW.dn = true;
}
/* 擺出架式的那一刻：把兩隻腳的起點換成現在真的踩的地方，之後由 bladefx.js 的腳步一隻一隻跨過去 */
const stR = new THREE.Quaternion(), stF = new V3(), stP = new V3(); let stOn = false, stT = 1;
function stanceIn(inst, dt) {
  const p = G.player, X = G.bladefx, FT = X && X.ft, S = X && X.st, mv = S && S.mv; if (!FT || !S) return; const R = inst.av && inst.av.ref, J = inst.ftJ || (inst.ftJ = ['L', 'R'].map(s => inst.inner.getObjectByName('Bip01_' + s + '_Foot')));
  if (!DW.ph && isBl(p.cur) && !mv && DW.ok) { if (X.tpW < 0.03) stT = 0; else stT += dt; if (stT < 0.3 && (p.speed || 0) < 0.8) X.tpW = Math.min(X.tpW, Math.max(0.03, smooth(0, 0.3, stT))); } else stT = 1; /* 走路停下來、雙手架起來：從慢到快，不要一格就甩上來 */
  const on = FT.on && X.tpW > 0.02 && isBl(p.cur) && !(FPV.active && FPV.active()); if (!on) { stOn = false; return; } if (stOn) return; stOn = true; if (mv || !R || !R.footL || !J[0] || !J[1]) return;
  const y0 = p.y + (inst.rl || 0) + (inst.av.ankH || 0.085); for (const i of [0, 1]) { const f = FT.f[i]; J[i].getWorldPosition(stP); J[i].getWorldQuaternion(stR); stF.set(0, 0, 1).applyQuaternion(stR.multiply(dqX.copy(i ? R.footR : R.footL).invert())); f.x = stP.x; f.z = stP.z; f.yaw = p.yaw + Math.max(-0.7, Math.min(0.7, U.angDiff(p.yaw, Math.atan2(stF.x, stF.z)))); f.pit = Math.max(0, Math.min(0.9, Math.asin(Math.max(-1, Math.min(1, -stF.y))))); f.up = Math.max(0, stP.y - y0 - Math.sin(f.pit) * 0.125); f.go = false; }
  inst.wP = 1;
}
BL.drawTick = function (dt, r) { drawTick(dt, r); try { stanceIn(r.inst, dt); } catch (e) { if (!BL.err) { BL.err = e; console.warn('blades stance', e); } } if (DW.ph) { DW.lz = 0.3; DW.lm = DW.ra ? 5.5 : 11; } if (DW.lz > 0) { const ov = DW.ph && DW.ra && dwOver(r.inst); DW.lz -= dt; if (ov) DW.lov = 0.3; else if (DW.lov > 0) DW.lov -= dt; if (DW.lov > 0) DW.lm = 16; dwLimit(r.inst, dt); if (DW.lov > 0 && DW.ph && DW.ra) DW.lm = 5.5; } dwRec(r.inst); };
/* 舉刀、放刀的時候左手要從大腿旁邊移到身體前面（或反過來）：抬高從腰上那把刀的柄頭上面繞過去，不要直接穿過刀柄。DW.la：這一段開始時手腕、手肘在哪裡（角色座標） */
const ovC = [0.29, -0.06, 0.46], ovA = new V3(), ovB = new V3(), ovM = new V3(), ovE = new V3();
function dwOver(inst) {
  const S = G.bladefx && G.bladefx.st; if (!FPV.ik || !inst.bones.armL || !DW.snap || !DW.ok || S && S.mv) return false; const o = FPV.ik.arm(inst, 'L'), B = armB(o), RQ = inst.root.getWorldQuaternion(new THREE.Quaternion()), RI = RQ.clone().invert();
  const look = () => { const sh = o.up.getWorldPosition(new V3()), h = o.hand.getWorldPosition(new V3()), ax = h.clone().sub(sh).normalize(), e = o.fore.getWorldPosition(new V3()).sub(sh); e.addScaledVector(ax, -e.dot(ax)); if (e.length() < 0.01) e.set(0, -1, 0); return { p: inst.root.worldToLocal(h), e: e.normalize().applyQuaternion(RI), q: RI.clone().multiply(o.hand.getWorldQuaternion(new THREE.Quaternion())), sh }; };
  if (!DW.la) { const c = B.map(b => b.quaternion.clone()); B.forEach((b, i) => b.quaternion.copy(DW.snap[i + 3])); o.up.updateMatrixWorld(true); DW.la = look(); B.forEach((b, i) => b.quaternion.copy(c[i])); o.up.updateMatrixWorld(true); }
  const A = DW.la, Z = look(), w = smooth(0, 0.82, (DW.u - DB) / (1 - DB)), k = smooth(0.06, 0.24, Math.abs(A.p.x - Z.p.x)), sh = inst.root.worldToLocal(Z.sh); if (DW.dn) { const c = 1 - smooth(0.66, 1, (DW.u - DB) / (1 - DB)); Z.p.x = lerp(Z.p.x, Math.max(Z.p.x, sh.x + 0.08), c); Z.p.y = lerp(Z.p.y, Math.min(Z.p.y, sh.y - 0.36), c); Z.p.z = lerp(Z.p.z, Math.min(Z.p.z, sh.z + 0.3), c); Z.e.lerp(ovB.set(0.55, -0.3, -0.7), c).normalize(); } /* 開始走：動作混到一半時左手會甩到臉前面，終點先壓在腰旁邊 */ ovM.addVectors(A.p, Z.p).multiplyScalar(0.5).lerp(ovC2.set(sh.x + ovC[0] - (DW.dn ? 0.25 : 0.17), sh.y + ovC[1] + (DW.dn ? 0.05 : 0), sh.z + ovC[2]), k);
  const n = 1 - w; ovA.copy(A.p).multiplyScalar(n * n).addScaledVector(ovM, 2 * n * w).addScaledVector(Z.p, w * w); if (DW.dn && k > 0) { /* 開始走：先往前往上越過柄頭，再往外放下來 */ ovB.copy(A.p).multiplyScalar(n * n * n).addScaledVector(ovC2.set(A.p.x - 0.04, sh.y + 0.1, sh.z + 0.46), 3 * n * n * w).addScaledVector(ovC2.set(sh.x + 0.02, sh.y - 0.04, sh.z + 0.46), 3 * n * w * w).addScaledVector(Z.p, w * w * w); ovA.lerp(ovB, k); } ovE.copy(A.e).lerp(Z.e, w).addScaledVector(ovB.set(0.8, DW.dn ? 0.35 : 0.1, -0.3), 2 * n * w * k).normalize().applyQuaternion(RQ); const q = RQ.clone().multiply(A.q.clone().slerp(Z.q, w)); FPV.ik.solveArm(o, inst.root.localToWorld(ovA), q, ovE); o.up.updateMatrixWorld(true); return true;
}
const ovC2 = new V3();
/* 剛拔出來，左手去接柄：一格最多轉這麼多，不會一下子跳到柄上 */
function dwLimit(inst, dt) { const st = G.bladefx; if (!DW.prev || DW.pinst !== inst || !(dt > 0) || !FPV.ik || !inst.bones.armL || st && st.st && st.st.mv && DW.lm !== 5.5 || !DW.ok) return; const mv = st && st.st && st.st.mv, o = FPV.ik.arm(inst, 'L'), mx = (mv ? 15 : DW.lm === 5.5 && !DW.ph ? 5.5 + (0.3 - DW.lz) * 70 : DW.lm || 11) * dt; armB(o).forEach((b, i) => { const q = DW.prev[i + 3], a = q.angleTo(b.quaternion); if (a > mx) { dqN.copy(q).slerp(b.quaternion, mx / a); b.quaternion.copy(dqN); } }); o.up.updateMatrixWorld(true); }
/* 刀尖從 E 的方向、經過外側 mid、甩到 L 的方向（走圓弧）；刀身繞著自己的軸要多轉的角度平均分在路上，方向選好就不換 */
const swE = new V3(), swM = new V3(), swL = new V3(), swA = new V3(), swB = new V3(), sqM = new THREE.Quaternion(), sqB = new THREE.Quaternion(), sqR = new THREE.Quaternion();
function arc(o, a, b, t) { const h = Math.acos(Math.max(-1, Math.min(1, a.dot(b)))), s = Math.sin(h); if (s < 1e-3) return o.copy(a).lerp(b, t).normalize(); const u = Math.sin((1 - t) * h) / s, v = Math.sin(t * h) / s; return o.set(a.x * u + b.x * v, a.y * u + b.y * v, a.z * u + b.z * v).normalize(); }
function swingQ(q, E, L, mid, w) {
  swE.set(0, 1, 0).applyQuaternion(E); swL.set(0, 1, 0).applyQuaternion(L); swM.set(mid[0], mid[1], mid[2]).normalize(); sqM.setFromUnitVectors(swE, swM).multiply(E); /* 轉到外側時的樣子 */
  sqB.setFromUnitVectors(swM, swL).multiply(sqM); sqR.copy(sqB).invert().multiply(L); let tw = 2 * Math.atan2(sqR.y, sqR.w); const ref = DW.tw0 === null || DW.tw0 === undefined ? 0 : DW.tw0; while (tw - ref > PI) tw -= 2 * PI; while (tw - ref < -PI) tw += 2 * PI; DW.tw0 = tw;
  arc(swA, swE, swM, w); arc(swB, swM, swL, w); const d = arc(swE, swA.clone(), swB, w); sqR.setFromAxisAngle(swA.set(0, 1, 0), tw * smooth(0, 1, w)); return q.setFromUnitVectors(swM, d).multiply(sqM).multiply(sqR);
}
function drawTick(dt, r) {
  const p = G.player, inst = r.inst, tgt = isBl(p.cur) ? p.cur : null, st = G.bladefx, mv = st && st.st && st.st.mv; DW.ok = true;
  if (DW.inst !== inst || !dwCan(p, r)) { for (let i = 0; i < 3; i++) { if ((sW[i] || sL[i]) && DW.inst === inst) { sW[i] = sL[i] = 0; sayaMove(r, i, 0, 0); } sW[i] = sL[i] = 0; } DW.en = 0; if (DW.inst === inst) dwDrop(inst); else XE[0] = XE[1] = XE[2] = 0; DW.inst = inst; DW.ph = null; DW.ra = false; DW.held = DW.out = tgt; DW.bt = 1; dwKeep(inst, tgt); return; }
  dwBody(inst, dt || 0); for (let i = 0; i < 3; i++) if (!DW.ph || DW.ra || DW.ek !== i) { sW[i] = Math.max(0, sW[i] - dt * 6); sL[i] = Math.max(0, sL[i] - dt * 6); sayaMove(r, i, sW[i] * sW[i] * (3 - 2 * sW[i]), sL[i]); }
  if (DW.ph === 'in' && mv) { dwDrop(inst); DW.ph = null; DW.held = DW.out = null; }
  if (DW.ph === 'out' && tgt !== DW.id) { if (DW.ra) { DW.ra = false; DW.pid = null; DW.ph = null; DW.held = DW.id; DW.eP.copy(DW.lP); DW.eQ.copy(DW.lQ); } else if (DW.u > DA) { DW.ph = 'in'; dwSnap(inst); dwTurn(); } else { DW.ph = null; DW.held = null; dwSnap(inst); } }
  else if (DW.ph === 'in' && tgt === DW.id) { dwDrop(inst); DW.ph = 'out'; dwSnap(inst); dwTurn(); }
  if (!DW.ph && DW.held !== tgt) { if (tgt) BL.last = tgt; hipTick(); if (!(DW.held ? DW.mesh && dwBegin('in', DW.held, inst, p) : tgt && dwBegin('out', tgt, inst, p))) { dwDrop(inst); DW.held = DW.out = tgt; } }
  const IK = FPV.ik, oR = IK.arm(inst, 'R'), oL = IK.arm(inst, 'L'), B = armB(oR).concat(armB(oL));
  { const tw = !!st && st.tpW > 0.02; if (tw && !DW.tw && !DW.ph && tgt && !mv && DW.prev && DW.pinst === inst) { dwSnap(inst); dwRaise(inst, tgt); } else if (tw && !DW.tw && !DW.ph && mv && tgt && DW.prev && DW.pinst === inst) { dwSnap(inst); dwRaise(inst, tgt, true); } else if (mv && DW.ph && DW.ra && (DW.dn || !DW.rm) && DW.id === tgt) { dwSnap(inst); DW.eP.copy(DW.lP); DW.eQ.copy(DW.lQ); dwRaise(inst, tgt, true); } DW.tw = tw; const dn = !!st && !mv && tgt && (p.speed || 0) > 0.8; if (dn && !DW.ph && st.tpW > 0.3 && st.tpW < (DW.tl || 0) - 0.01 && inst.tpId === tgt) dwLower(inst, tgt, DW.eP, DW.eQ); else if (dn && DW.ph && DW.ra && !DW.dn && DW.id === tgt) dwLower(inst, tgt, DW.lP, DW.lQ); DW.tl = st ? st.tpW : 0; } /* 走路停下來、開始雙手架刀 */
  /* 從上一段的手勢慢慢接過來 */
  if (DW.bt < 1 && DW.snap) { DW.bt = Math.min(1, DW.bt + dt / (DW.bs ? 0.34 : 0.17) * (mv ? 3 : 1)); const k = smooth(0, 1, DW.bt), Z = B.map(b => b.quaternion.clone()); B.forEach((b, i) => { dqN.copy(DW.snap[i]).slerp(b.quaternion, k); b.quaternion.copy(dqN); }); oR.up.updateMatrixWorld(true); oL.up.updateMatrixWorld(true); if (DW.bs) dwMid(oR, inst, k, DW.snap, Z); } else DW.bs = false;
  if (!DW.ph) { if (DW.bt < 1 && DW.held && inst.tpGun) dwHand(inst, DW.held); dwKeep(inst, tgt); DW.cap = 1; return; }
  const o = sayaOf(DW.id); if (!o) { dwDrop(inst); DW.ph = null; DW.held = DW.out = tgt; dwKeep(inst, tgt); return; }
  const out = DW.ph === 'out', k = o.slot, C = DPOS[k]; if (!DW.fresh) DW.u += dt * (out ? (mv ? (DW.ra ? 1.7 : 4) : DW.ra ? (DW.dn ? 0.55 : 0.48) : 0) / DT[k] : 0); if (!DW.fresh && !DW.ra) DW.u += dt * (mv ? 3 : 1) * (out ? (DW.u < DA ? DA / DTO[k][0] * (DW.bs && k !== 2 ? (DW.bt < 0.6 ? 0 : 0.8) : 1) : DW.u < DB ? (DB - DA) / DTO[k][1] : (1 - DB) / DTO[k][2]) : DW.u > DB ? -(1 - DB) / DTN[k][1] : -(DB - DA) / DTN[k][0]); /* 剛從背後放下來：等一下再伸手 */ DW.fresh = false;
  if (st && !mv) { DW.cap = DW.ra && DW.dn ? 1 - smooth(0, 0.85, (DW.u - DB) / (1 - DB)) : DW.ra ? (out && DW.u > DB ? smooth(DB, DB + 0.3, DW.u) : 0) : out ? smooth(lerp(DA, DB, 0.35), 0.98, DW.u) : Math.min(DW.cap, smooth(lerp(DA, DB, 0.35), 0.98, DW.u)); /* 抽到一半腳就開始跨、身體開始蹲低，不要等刀出來才一下子變架式 */ st.tpW = Math.min(st.tpW, DW.cap); }
  if (out && DW.u >= 1) { const dn = DW.ra && DW.dn; if (DW.ra) DW.pid = null; DW.ra = false; DW.ph = null; DW.held = DW.out = DW.id; if (inst.tpGun) { inst.tpGun.visible = true; dwAura(inst.tpGun, true); } if (dn) { dwSnap(inst); B.forEach((b, i) => b.quaternion.copy(DW.snap[i])); oR.up.updateMatrixWorld(true); oL.up.updateMatrixWorld(true); dwHand(inst, DW.held); } dwKeep(inst, tgt); return; }
  const fin = !out && DW.u <= DA; if (fin) DW.u = DA + 1e-4; const u = DW.u;
  /* 刀的位置（角色座標） */
  inst.root.updateWorldMatrix(true, false); dwI.copy(inst.root.matrixWorld).invert(); inst.root.getWorldQuaternion(dqR); const v = sat((u - DA) / (DB - DA)), shD = (k === 1 ? oL : oR).up.getWorldPosition(new V3()).applyMatrix4(dwI), spec = FPV.GRIPS[DW.id];
  if (!DW.ra) { /* 先算鞘：轉到底的樣子（dfM、dfQ），順便算手搆得到要退多少 */
    const oD = k === 1 ? oL : oR, sD = k === 1 ? GMID : spec.R; const g0 = o.spot && k < 2 ? r.gH[k] : null, back = () => { if (g0) { g0.position.copy(sgP); g0.quaternion.copy(sgQ); } }; if (g0) { sgP.copy(g0.position); sgQ.copy(g0.quaternion); } /* 一格要擺三次，每次都從平常掛著的樣子算起；不退回去會越移越多，刀就不在鞘裡 */ sN[k] = 0; sayaMove(r, k, 1, 0); o.g.updateWorldMatrix(true, false); dwT.multiplyMatrices(dwI, o.g.matrixWorld).decompose(dfM, dfQ, dwB); const ax1 = dwA.set(0, 1, 0).applyQuaternion(dfQ).clone();
    bladeOut(dwP, dqN2, dfM, dfQ, SOUT); if (DW.pid !== DW.id + DW.ph) { DW.pid = DW.id + DW.ph; const pl = new V3(...C.pole).normalize().applyQuaternion(dqR); bladeOut(dwB, dqX, dfM, dfQ, SOUT * 0.5); dwT.compose(dwB, dqX, dwS).premultiply(inst.root.matrixWorld); DW.phi = dwPhi(oD, sD, dwT, pl); dwT.compose(dfM, dfQ, dwS).premultiply(inst.root.matrixWorld); DW.phL = k === 0 ? dwPhi(oL, SAYA_L, dwT, PLL.clone().applyQuaternion(dqR)) : k === 1 ? dwPhi(oR, SAYA_R, dwT, PLR.clone().applyQuaternion(dqR)) : 0; }
    dwK.compose(dwP, dqN2, dwS).premultiply(inst.root.matrixWorld); const wr = IK.handTarget(oD, IK.rotGrip(sD, DW.phi), dwK).wrist.applyMatrix4(dwI).sub(shD), R = (oD.a + oD.b) * 0.975, bq = wr.dot(ax1), cq = wr.lengthSq() - R * R, dq = bq * bq - cq; sN[k] = dq > 0 ? -bq - Math.sqrt(dq) : -bq; if (cq < 0) sN[k] = C.sl; if (u < DB + 0.02 || !out) { const far = Math.max(sN[k] - SCAP[k] + 0.02, dq > 0 ? 0 : 0.1); if (far > 0 && u > 0.04) XE[k] = Math.min(1, XE[k] + dt * Math.min(5, far * 60)); } sN[k] = Math.max(C.sl, Math.min(SCAP[k], sN[k]));
    sW[k] = Math.max(dwTilt(u), sW[k] - dt * 6); sL[k] = Math.max(dwBack(u), sL[k] - dt * 6); back(); sayaMove(r, k, 1, 1); o.g.updateWorldMatrix(true, false); dwT.multiplyMatrices(dwI, o.g.matrixWorld).decompose(dfM, dfQ, dwB); back(); sayaMove(r, k, sW[k], sL[k]); }
  o.g.updateWorldMatrix(true, false); dwT.multiplyMatrices(dwI, o.g.matrixWorld).decompose(dwM, dqS, dwB); const ax = dwA.set(0, 1, 0).applyQuaternion(dqS); // 鞘口、鞘的方向（往鞘尾）
  const w0 = sat((u - DB) / (1 - DB)); if (out) { DW.mesh = inst.tpGun; dwL.copy(inst.tpGun.position); dqL.copy(inst.tpGun.quaternion); if (DW.ra && DW.dn) { const h = DW.wP && DW.wI === inst; dwL.copy(h ? DW.wP : WP0); dqL.copy(h ? DW.wQ : WQ0); } else { const gc = DW.gP && DW.gI === inst && !mv && (p.speed || 0) < 0.8 ? 1 : 0; DW.gk = !(DW.gk >= 0) ? gc : DW.gk + Math.max(-dt * 7, Math.min(dt * 7, gc - DW.gk)); if (DW.gP && DW.gk > 0 && w0 > 0) { const e = (1 - smooth(0.55, 1, w0)) * DW.gk; dwL.lerp(DW.gP, e); dqL.slerp(DW.gQ, e); } } } else { dwL.copy(DW.eP); dqL.copy(DW.eQ); }
  const w = DW.ra ? Math.max(1e-4, smooth(0, 1, w0)) : smooth(0, 1, w0), via = dwC.copy(oR.up.getWorldPosition(dwE)).add(oL.up.getWorldPosition(dwE)).multiplyScalar(0.5).applyMatrix4(dwI).add(dwE.set(C.via[0], C.via[1], C.via[2]));
  const pos = (P, q) => { if (DW.ra) { swingQ(q, DW.raQ, dqL, RAMID, w); P.copy(DW.raP).lerp(dwL, w); const j = Math.sin(PI * w); P.z += 0.08 * j; P.x -= 0.05 * j; P.y += 0.07 * j; } else if (w <= 0) bladeOut(P, q, dwM, dqS, SOUT * dwPull(v)); else { bladeOut(dwB, dqE, dfM, dfQ, SOUT); swingQ(q, dqE, dqL, C.mid, w); const n = 1 - w; P.copy(dwB).multiplyScalar(n * n).addScaledVector(via, 2 * n * w).addScaledVector(dwL, w * w); } };
  pos(dwP, dqN2); if (DW.tk < 1) { DW.tk = Math.min(1, DW.tk + dt / 0.16); const kk = smooth(0, 1, DW.tk); dwP.lerpVectors(DW.tP, dwP, kk); dqO.copy(DW.tQ).slerp(dqN2, kk); dqN2.copy(dqO); }
  dwK.compose(dwP, dqN2, dwS).premultiply(inst.root.matrixWorld);
  const Lh = k === 1 && !DW.ra; /* 右腰那把：左手拔 */ const pole = new V3(lerp(C.pole[0], -0.55, w), lerp(C.pole[1], -1, w), lerp(C.pole[2], -0.1, w)).normalize().applyQuaternion(dqR); if (Lh) pole.set(lerp(0.75, 0.55, w), -1, -0.15).normalize().applyQuaternion(dqR); if (DW.ra) pole.copy(DW.raE).lerp(DW.dn ? dwB.set(-0.5, -0.35, -0.8).normalize() : dwB.set(-0.55, -1, -0.1).normalize(), smooth(0, 0.7, w)).normalize().applyQuaternion(dqR);
  const base = B.map(b => b.quaternion.clone()), blend = (i0, wt) => { for (let i = i0; i < i0 + 3; i++) { dqO.copy(base[i]).slerp(B[i].quaternion, wt); B[i].quaternion.copy(dqO); } (i0 ? oL : oR).up.updateMatrixWorld(true); }; let Zr; const wR = out && !(DW.ra && DW.dn) ? smooth(0, DA * 0.95, u) * (1 - smooth(0.84, 1, u)) : 1, oD = Lh ? oL : oR, sD = Lh ? Object.assign({}, GMID, { K: [GMID.K[0], lerp(GMID.K[1], spec.L.K[1], smooth(0.3, 0.85, w0)), GMID.K[2]] }) : spec.R, t = IK.handTarget(oD, IK.rotGrip(sD, DW.phi * (1 - smooth(DB, 0.92, u))), dwK);
  IK.solveArm(oD, t.wrist, t.q, pole);
  if (w > 0) { const e = oD.hand.getWorldPosition(dwE).sub(t.wrist); if (!DW.ra) e.multiplyScalar(smooth(0, 0.3, w0)); /* 慢慢跟上，不要一出鞘就跳到手上 */ if (e.length() > 0.004) { dqO.copy(dqR).invert(); dwP.add(e.applyQuaternion(dqO)); dwK.compose(dwP, dqN2, dwS).premultiply(inst.root.matrixWorld); } } // 手搆不到那麼遠：刀跟著手
  if (wR < 0.999) { const i0 = Lh ? 3 : 0; Zr = B.slice(i0, i0 + 3).map(b => b.quaternion.clone()); blend(i0, wR); if (k === 2 && out && u < DA) dwMid(oR, inst, wR, base, Zr, true); }
  if (!out || u > DA * 0.6) dwFing(oD, DW.id, Lh ? 'L' : 'R', inst);
  if (k < 2 && !DW.ra) { /* 另一隻手扶著鞘口；右腰那把出鞘之後右手接到柄上 */
    const oS = Lh ? oR : oL, S = Lh ? SAYA_R : SAYA_L, i0 = Lh ? 0 : 3, wl = smooth(0, DA, u) * (1 - smooth(DB + 0.02, DB + (Lh ? 0.2 : 0.24), u)), wh = Lh ? smooth(DB + 0.08, DB + 0.26, u) * (out ? 1 - smooth(0.9, 1, u) : 1) : 0;
    if (wl > 0.002) { dwT.compose(dwM, dqS, dwS).premultiply(inst.root.matrixWorld); const q = IK.handTarget(oS, IK.rotGrip(S, DW.phL), dwT); IK.solveArm(oS, q.wrist, q.q, (Lh ? PLR : PLL).clone().applyQuaternion(dqR)); blend(i0, wl); if (wl > 0.5) dwFing(oS, DW.id, Lh ? 'R' : 'L', inst); }
    if (wh > 0.002) { const z0 = B.slice(0, 3).map(b => b.quaternion.clone()), q = IK.handTarget(oR, spec.R, dwK); IK.solveArm(oR, q.wrist, q.q, new V3(-0.55, -1, -0.1).normalize().applyQuaternion(dqR)); for (let i = 0; i < 3; i++) { dqO.copy(z0[i]).slerp(B[i].quaternion, wh); B[i].quaternion.copy(dqO); } oR.up.updateMatrixWorld(true); if (wh > 0.5) dwFing(oR, DW.id, 'R', inst); } }
  const free = u > DA; if (free && !DW.out && out) dwSound(1); DW.out = free ? DW.id : null; DW.held = free ? DW.id : null;
  const m = DW.mesh; if (!out && m && m !== inst.tpGun) { if (m.parent !== inst.root) inst.root.add(m); if (inst.tpGun) inst.tpGun.visible = false; }
  if (m) { m.visible = free; if (free) { m.position.copy(dwP); m.quaternion.copy(dqN2); (DW.lP || (DW.lP = new V3())).copy(dwP); (DW.lQ || (DW.lQ = new THREE.Quaternion())).copy(dqN2); m.updateMatrixWorld(true); } dwAura(m, DW.ra ? 1 : smooth(0.08, 0.7, w)); /* 還在鞘裡：刀身上的劍氣先不亮，出鞘以後才燒起來 */ if (fin) m.visible = false; }
  if (fin) { dwSound(0); dwDrop(inst); DW.ph = null; DW.held = DW.out = null; dwRec(inst); dwSnap(inst); DW.bs = k === 2; if (inst.tpGun) inst.tpGun.visible = false; }
};
const dfM = new V3(), dfQ = new THREE.Quaternion(), SOUT = BL.tipY + 0.014, GMID = { K: [-0.0278, -0.125, 0.0005], z: [0, 0, -1], x: [0, -1, 0], fist: 1 }, PLL = new V3(0.55, -0.35, -0.75).normalize(), PLR = new V3(-0.55, -0.35, -0.75).normalize();
const dqN2 = new THREE.Quaternion(), WP0 = new V3(-0.405, 0.96, -0.128), WQ0 = new THREE.Quaternion(-0.111, 0.336, 0.93, 0.101); /* 還沒走過路時，提刀的大概位置 */
function dwAura(g, k) { k = +k; for (const c of g.children) if (c.userData.aura) { c.visible = k > 0.02; const s = c.visible ? 0.25 + 0.75 * k : 1; c.scale.set(s, 1, s); } }
function dwHand(inst, id) { const gp = FPV.ik.gunInHand(inst.av, id), hb = inst.bones.handR; if (!gp) return; hb.updateWorldMatrix(true, false); inst.root.getWorldQuaternion(dqR); const hp = hb.getWorldPosition(dwE); inst.root.worldToLocal(hp); dqO.copy(dqR).invert().multiply(hb.getWorldQuaternion(dqN)); inst.tpGun.position.copy(gp.p).applyQuaternion(dqO).add(hp); inst.tpGun.quaternion.copy(dqO).multiply(gp.q); }
function dwKeep(inst, tgt) { if (tgt && inst.tpGun && inst.tpId === tgt) { DW.mesh = inst.tpGun; DW.eP.copy(inst.tpGun.position); DW.eQ.copy(inst.tpGun.quaternion); const X = G.bladefx, S = X && X.st; if (X && X.tpW > 0.97 && S && !S.mv && !(S.rec > 0) && (G.player.speed || 0) < 0.8 && !G.player.crouch) { (DW.gP || (DW.gP = new V3())).copy(DW.eP); (DW.gQ || (DW.gQ = new THREE.Quaternion())).copy(DW.eQ); DW.gI = inst; } /* 記住站穩時的架式 */ if (X && X.tpW < 0.012 && S && !S.mv && (G.player.speed || 0) > 0.8 && !G.player.crouch) { (DW.wP || (DW.wP = new V3())).copy(DW.eP); (DW.wQ || (DW.wQ = new THREE.Quaternion())).copy(DW.eQ); DW.wI = inst; } /* 走路提刀的樣子 */ } else if (!DW.ph && !tgt) DW.mesh = null; }

/* ---------- 擁有、存檔（一出場就有三把，另外三把靠鑄刀師父的任務拿；被抓去關也不會沒收） ---------- */
/* 鑄刀師父把炎、雷兩把重新淬火之後，威力多三成、刀上的火和電更旺 */
BL.TEMPER = { nb_flame: 'sm2', nb_thunder: 'sm3' };
BL.tempered = id => !!(BL.TEMPER[id] && G.missions && G.missions.done && G.missions.done[BL.TEMPER[id]]);
BL.mul = id => BL.tempered(id) ? 1.3 : 1;
BL.giveStarts = () => { const p = G.player; for (const id of BL.STARTS) { BL.owned[id] = true; if (p) p.weapons[id] = true; } };
BL.give = function (id, quiet) {
  if (!BL.byId[id]) return false; const p = G.player, first = !BL.owned[id];
  BL.owned[id] = true; p.weapons[id] = true; if (!BL.last) BL.last = id;
  return first;
};
BL.has = id => !!BL.owned[id];
for (const id of BL.STARTS) BL.owned[id] = true; BL.last = BL.START; BL.startEquip = true; /* 新遊戲：第一把就拿在手上，另外兩把在身上 */
BL.count = () => BL.ids.filter(id => BL.owned[id]).length;
G.saveExt.blades = {
  get: () => ({ owned: BL.ids.filter(id => BL.owned[id]), last: BL.last }),
  set: s => { BL.owned = {}; BL.last = null; HIP.slots = [null, null, null]; HIP.use = {}; HIP.lastUse = null; BL.giveStarts(); /* 舊的存檔也補上這三把 */ if (!s) { BL.last = BL.START; BL.startEquip = true; return; } for (const id of s.owned || []) if (BL.byId[id]) { BL.owned[id] = true; G.player.weapons[id] = true; } BL.last = s.last && BL.owned[s.last] ? s.last : (s.owned || []).find(id => BL.owned[id]) || BL.START; BL.startEquip = true; /* 讀進來：手上拿的是上次用的那一把 */ }
};
G.onTick.push(function () {
  const p = G.player; if (!p) return;
  for (const id of BL.ids) { if (BL.owned[id] && !p.weapons[id]) p.weapons[id] = true; else if (!BL.owned[id] && p.weapons[id] && !BL.allowTest) delete p.weapons[id]; } // 被沒收、讀舊檔：補回來；沒解任務的刀不能拿
  if (BL.startEquip && G.started && !G.paused && p.h && !p.veh && !p.dead && !window.T) { BL.startEquip = false; /* 自我測試（有 T）時不動手上的武器 */ const id = BL.last && p.weapons[BL.last] ? BL.last : BL.START; if (p.weapons[id] && p.cur === 'fist') G.setWeapon(id); } /* 一出場刀就在手上 */
  if (WEAPONS[p.cur] && WEAPONS[p.cur].blade) { if (!p.weapons[p.cur]) G.setWeapon('fist'); else BL.last = p.cur; } /* 手上這把被拿走了（換新遊戲、讀舊檔）：換回空手 */
  try { hipTick(); } catch (e) { if (!BL.err) { BL.err = e; console.warn('blades hip', e); } }
  if (!DW.ok) { if (DW.inst) dwDrop(DW.inst); DW.inst = null; DW.ph = null; } DW.ok = false; /* 這一格背包、骨架還沒準備好：下次直接從現在手上的開始 */
});
})();
