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
  { id: 'nb_water', el: '水', name: '瀾青', color: 0x2f8ff0, deep: 0x0b3a86, glow: 0x6cc8ff, hamon: 'notare', ito: 0x1c2f5c, metal: 0x5d636c, tsubaC: 0x1f2833, rim: 0xc4c9d0, tsuba: 'wave', saya: 0x0e2342, sayaPat: 'wave', sageo: 0x9fc4e6,
    forms: ['碎浪斬', '迴潮輪', '萬頃潮'], desc: '刀身像深海一樣青，刃紋是緩緩起伏的浪。出招像水，一刀接一刀不會斷。' },
  { id: 'nb_flame', el: '炎', name: '赫焰', color: 0xf0521a, deep: 0x7a1606, glow: 0xffa040, hamon: 'choji', ito: 0x7d1416, metal: 0xc8983a, tsubaC: 0x8a4a22, rim: 0xd9ac4c, tsuba: 'plume', saya: 0x2a0b08, sayaPat: 'ember', sageo: 0xd8a040,
    forms: ['焰昇斬', '炎爆落', '鳳翼焚空'], desc: '赤紅的刀身透著橙光，刃紋像一朵朵花苞。出手猛烈，帶著火。' },
  { id: 'nb_thunder', el: '雷', name: '鳴霆', color: 0xf0c020, deep: 0x7a5200, glow: 0xfff08a, hamon: 'sanbon', ito: 0x17171a, metal: 0x1d1d20, tsubaC: 0xa8822e, rim: 0x2a2620, tsuba: 'tomoe', saya: 0x0c0c0e, sayaPat: 'flake', sageo: 0xe6c440,
    forms: ['閃步斬', '連環雷', '九天鼓'], desc: '金黃的刀身，刃紋是一組組尖尖的三座峰。快得像打雷，看到光的時候已經砍完了。' },
  { id: 'nb_wind', el: '風', name: '嵐翠', color: 0x38c47c, deep: 0x0c5a34, glow: 0x9cffcf, hamon: 'midare', ito: 0x1e4a34, metal: 0x667052, tsubaC: 0x3c5844, rim: 0xb89a54, tsuba: 'vane', saya: 0x163a2a, sayaPat: 'streak', sageo: 0xe2ebe2,
    forms: ['十字裂風', '旋風捲', '千刃颯'], desc: '翠綠的刀身，刃紋亂中有序，像被風吹亂的草。刀風會把人和車捲起來。' },
  { id: 'nb_rock', el: '岩', name: '玄岩', color: 0xb5773e, deep: 0x4c2a10, glow: 0xffbf7a, hamon: 'gunome', ito: 0x4a2e1c, metal: 0x47413c, tsubaC: 0x37312d, rim: 0x5a524a, tsuba: 'mount', saya: 0x3a332e, sayaPat: 'stone', sageo: 0x7a2a1a,
    forms: ['裂地斬', '岩牙陣', '崩山墜'], desc: '赭褐色的厚重刀身，刃紋是一顆顆圓圓的連峰。一刀下去，地面都會裂開。' },
  { id: 'nb_mist', el: '霞', name: '朧霞', color: 0xd9d2ff, deep: 0x968cc8, bm: 0.72, glow: 0xf4f0ff, hamon: 'suguha', ito: 0xa49cc0, metal: 0xb2b2be, tsubaC: 0x9c9cab, rim: 0xe8e8f0, tsuba: 'moon', saya: 0x2a2242, sayaPat: 'mist', sageo: 0xeeeaf6,
    forms: ['流霞三疊', '朧影', '霞月千斬'], desc: '淡紫白的刀身，筆直的刃紋，像清晨的霧，看不清刀從哪裡來。' },
];
const BL = G.blades = { list: LIST, byId: {}, ids: LIST.map(d => d.id), owned: {}, last: null, START: 'nb_water' }; /* 一出場就帶著水之刀「瀾青」，其他五把要找鑄刀師父解任務 */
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
function sayaTex(d) { // 鞘的漆：每把不同的花樣（浪紋、火星、金粉、風紋、石目、霧）
  const k = 'saya' + d.id; if (TX[k]) return TX[k];
  const W = 64, H = 512, c = canvas(W, H), x = c.getContext('2d'), base = rgb(d.saya), im = x.createImageData(W, H), D = im.data; SEED = 31 + d.name.charCodeAt(1);
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const u = xx / W, v = y / H, n = rnd(); let c0 = base.slice(), m = 1;
    if (d.sayaPat === 'wave') { const w = Math.sin(v * 70 + Math.sin(u * TW * 2 + v * 9) * 1.6); m = 1 + (w > 0.92 ? 0.55 : w > 0.75 ? 0.18 : 0); }
    else if (d.sayaPat === 'ember') { m = 1 + (n > 0.992 - v * 0.012 ? 2.6 : 0); if (n > 0.992 - v * 0.012) c0 = [220, 90, 30]; }
    else if (d.sayaPat === 'flake') { if (n > 0.986) { c0 = [210, 170, 70]; m = 1 + rnd() * 0.5; } }
    else if (d.sayaPat === 'streak') { const s = Math.sin((u * 3 + v * 22) * TW * 0.5 + Math.sin(v * 31) * 1.4); m = 1 + (s > 0.85 ? 0.35 : 0); }
    else if (d.sayaPat === 'stone') { m = 0.82 + 0.36 * (0.5 + 0.5 * Math.sin(u * 80 + Math.sin(v * 140) * 2) * Math.sin(v * 190 + u * 30)) + (n - 0.5) * 0.25; }
    else if (d.sayaPat === 'mist') { m = 1 + 0.45 * Math.max(0, Math.sin(v * 13 + Math.sin(u * TW + v * 5) * 2)) * (0.6 + 0.4 * Math.sin(u * TW * 3)); }
    const q = (y * W + xx) * 4; D[q] = Math.min(255, c0[0] * m); D[q + 1] = Math.min(255, c0[1] * m); D[q + 2] = Math.min(255, c0[2] * m); D[q + 3] = 255; }
  x.putImageData(im, 0, 0); return (TX[k] = ctex(c, true, true));
}

/* ---------- 材質（每把刀一組，第一、第三人稱共用：招式時刀身發光兩邊一起亮） ---------- */
const MAT = {}; let SH = null;
function shared(L) {
  if (SH) return SH;
  const S = o => new THREE.MeshStandardMaterial(o);
  SH = { gold: S({ color: 0xd8b45c, metalness: 0.95, roughness: 0.24 }), habaki: S({ color: 0xc99a48, metalness: 0.95, roughness: 0.3, bumpMap: lineTex(), bumpScale: 0.00012 }),
    same: S({ map: sameTex(), bumpMap: sameTex(), bumpScale: 0.00025, roughness: 0.62, metalness: 0 }), mekugi: S({ color: 0x8a6a3e, roughness: 0.7, metalness: 0 }),
    horn: S({ color: 0x141214, roughness: 0.22, metalness: 0.1 }), seppa: S({ color: 0xd6b060, metalness: 0.95, roughness: 0.2 }) };
  return SH;
}
function matsFor(d, L) {
  if (MAT[d.id]) return MAT[d.id];
  const tx = bladeTex(d), sh = shared(L), S = o => new THREE.MeshStandardMaterial(o);
  const m = {
    blade: S({ map: tx.map, roughnessMap: tx.rough, roughness: 1, metalnessMap: tx.rough, metalness: d.bm || 1, emissive: d.glow, emissiveMap: tx.emis, emissiveIntensity: 0.1, envMapIntensity: 1.25 }),
    tsuba: S({ color: d.tsubaC, metalness: 0.78, roughness: 0.44, bumpMap: L.stippleTex, bumpScale: 0.00022 }),
    rim: S({ color: d.rim, metalness: 0.9, roughness: 0.28 }),
    fit: S({ color: d.metal, metalness: 0.88, roughness: 0.32, bumpMap: L.stippleTex, bumpScale: 0.00008 }),
    ito: S({ map: itoTex(), color: d.ito, roughness: 0.78, metalness: 0, bumpMap: itoTex(), bumpScale: 0.0003 }),
    saya: new THREE.MeshPhysicalMaterial({ map: sayaTex(d), roughness: 0.34, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.07 }),
    sageo: S({ map: itoTex(), color: d.sageo, roughness: 0.8, metalness: 0 }),
  };
  m.blade.userData.glow = true;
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
  { const prof = []; for (let i = 0; i <= 24; i++) { const y = lerp(KS.hTop - 0.0005, KS.hBot + 0.002, i / 24); prof.push([hm(y), y]); } G2.core = ringRows(prof, KS.ax, KS.az, 36, y => y / 0.05); }
  // 柄絲：兩股（A、B）反方向繞，交叉點在兩個側面的中線上，交叉處上面那股隆起；中間露出菱形的鮫皮
  { const Ns = (KS.hTop - KS.hBot) / KS.P, list = [], CW = 0.0052, CH = 0.00105, HC = 0.00112, NR = 8;
    const surf = (phi, y) => { const m = hm(y), ax = KS.ax * m, az = KS.az * m, c = Math.cos(phi), s = Math.sin(phi), p = new V3(ax * c, y, az * s), n = new V3(c / ax, 0, s / az).normalize(); return [p, n]; };
    for (const sg of [1, -1]) {
      const rows = [], uvs = [], NS = Math.ceil(Ns * 44), phiOf = s => sg > 0 ? PI / 2 + TW * s : -PI / 2 - TW * s; let arc = 0, prev = null;
      for (let i = 0; i <= NS; i++) {
        const s = i / NS * Ns, y = KS.hTop - s * KS.P, [p, n] = surf(phiOf(s), y), [p2] = surf(phiOf(s + 0.004), KS.hTop - (s + 0.004) * KS.P), T = p2.sub(p).normalize();
        let lift = 0; const kc = Math.round((s + 0.25) * 2), sc = kc / 2 - 0.25, bell = Math.exp(-Math.pow((s - sc) / 0.07, 2)), top = (kc % 2 === 0) === (sg > 0); lift = top ? 0.0017 * bell : -0.0002 * bell; // 交叉：上面那股鼓起來、下面那股壓扁
        const Nn = n.clone().sub(T.clone().multiplyScalar(n.dot(T))).normalize(), Bn = new V3().crossVectors(T, Nn), wk = 1 - 0.12 * bell;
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
  { // 下緒：在栗形穿過去，繞鞘兩圈，尾巴往棟那邊垂下來繞成一個環
    const ys = KS.y0 + KS.L * 0.13, list = [], wrap = (y0, y1, rev) => { const pts = []; for (let i = 0; i <= 24; i++) { const f = i / 24, a = (rev ? -1 : 1) * f * TW, t = (lerp(y0, y1, f) - KS.y0) / KS.L, hx = lerp(0.0136, 0.0113, t) + 0.0012, hz = lerp(0.0198, 0.0163, t) + 0.0012; pts.push(new V3(-Math.cos(a) * hx, lerp(y0, y1, f), cz(t) + Math.sin(a) * hz)); } return pts; };
    list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrap(ys + 0.012, ys + 0.034)), 40, 0.0019, 5, false));
    list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrap(ys + 0.04, ys + 0.06, true)), 40, 0.0019, 5, false));
    const z0 = cz(0.18), loop = []; for (let i = 0; i <= 26; i++) { const f = i / 26, a = f * TW; loop.push(new V3(-0.004 + 0.003 * Math.sin(a), ys + 0.07 + 0.05 * f + 0.02 * Math.sin(a), z0 + 0.02 + 0.06 * Math.sin(f * PI) + 0.012 * (1 - Math.cos(a)))); }
    list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop), 40, 0.0019, 5, false));
    SGEO.sageo = mergeGeos(list); }
  return SGEO;
}
function sayaModel(d) {
  const info = FPV.gunModel(d.id), M = MAT[d.id], S = sayaGeo(), g = new THREE.Group();
  const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  add(S.body, M.saya); add(S.end, M.horn); add(S.koi, M.horn); add(S.kuri, M.horn); add(S.sageo, M.sageo);
  const hilt = info.hilt; info.g.remove(hilt); hilt.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(hilt); // 收在鞘裡：只看得到柄和鍔
  return { g, hilt };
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
/* 每格把鞘放到主角的左腰：跟著骨盆（兩條大腿根的中點、左右方向），收刀時柄露在外面，拔刀時空鞘 */
const HIP = { cur: null, obj: null, inst: null };
const _a = new V3(), _b = new V3(), _c = new V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
BL.hip = HIP;
function hipTick() {
  const p = G.player, h = p && p.h, inst = h && h.sk, show = BL.last && BL.owned[BL.last] && p.weapons[BL.last];
  const want = show && inst && inst.bones && inst.bones.legL ? BL.last : null;
  if (!want || HIP.inst !== inst || HIP.cur !== want) { if (HIP.obj && HIP.obj.g.parent) HIP.obj.g.parent.remove(HIP.obj.g); HIP.obj = null; HIP.cur = null; HIP.inst = null; }
  if (!want) return;
  if (!HIP.obj) { HIP.obj = sayaModel(BL.byId[want]); HIP.cur = want; HIP.inst = inst; inst.root.add(HIP.obj.g); }
  const o = HIP.obj, B = inst.bones; inst.root.updateWorldMatrix(true, false); _m.copy(inst.root.matrixWorld).invert();
  const l = B.legL.getWorldPosition(_a).applyMatrix4(_m), r = B.legR.getWorldPosition(_b).applyMatrix4(_m), sp = B.spine.getWorldPosition(_c).applyMatrix4(_m);
  const left = new V3().subVectors(l, r); left.y = 0; left.normalize(); const fwd = new V3(-left.z, 0, left.x); // 骨盆的左、前（+x 左、+z 前）
  const mid = l.clone().add(r).multiplyScalar(0.5), up = new V3(0, 1, 0), hipH = sp.y - mid.y;
  const mouth = mid.clone().addScaledVector(left, 0.165).addScaledVector(up, 0.11 + hipH * 0.15).addScaledVector(fwd, 0.075); // 鯉口：左腰前面一點、腰帶的高度
  const dir = new V3().addScaledVector(fwd, -0.88).addScaledVector(up, -0.44).addScaledVector(left, 0.12).normalize();     // 鞘往後下方斜
  const edge = up.clone().addScaledVector(dir, -up.dot(dir)).normalize();                                                   // 刃朝上
  const Y = dir, Z = edge.clone().negate(), X = new V3().crossVectors(Y, Z);
  o.g.quaternion.setFromRotationMatrix(_m.makeBasis(X, Y, Z)); o.g.position.copy(mouth);
  o.hilt.visible = p.cur !== want; o.g.visible = !p.veh && !p.dead && !(p.act === 'lie');
}
BL.hipTick = hipTick;

/* ---------- 擁有、存檔（只能靠鑄刀師父的任務拿；被抓去關也不會沒收） ---------- */
BL.give = function (id, quiet) {
  if (!BL.byId[id]) return false; const p = G.player, first = !BL.owned[id];
  BL.owned[id] = true; p.weapons[id] = true; if (!BL.last) BL.last = id;
  return first;
};
BL.has = id => !!BL.owned[id];
BL.owned[BL.START] = true; BL.last = BL.START; BL.startEquip = true; /* 新遊戲：第一格就拿在手上 */
BL.count = () => BL.ids.filter(id => BL.owned[id]).length;
G.saveExt.blades = {
  get: () => ({ owned: BL.ids.filter(id => BL.owned[id]), last: BL.last }),
  set: s => { BL.owned = {}; BL.last = null; BL.owned[BL.START] = true; G.player.weapons[BL.START] = true; if (!s) { BL.last = BL.START; BL.startEquip = true; return; } for (const id of s.owned || []) if (BL.byId[id]) { BL.owned[id] = true; G.player.weapons[id] = true; } BL.last = s.last && BL.owned[s.last] ? s.last : (s.owned || []).find(id => BL.owned[id]) || null; }
};
G.onTick.push(function () {
  const p = G.player; if (!p) return;
  for (const id of BL.ids) { if (BL.owned[id] && !p.weapons[id]) p.weapons[id] = true; else if (!BL.owned[id] && p.weapons[id] && !BL.allowTest) delete p.weapons[id]; } // 被沒收、讀舊檔：補回來；沒解任務的刀不能拿
  if (BL.startEquip && G.started && !G.paused && p.h && !p.veh && !p.dead && !window.T) { BL.startEquip = false; /* 自我測試（有 T）時不動手上的武器 */ if (p.weapons[BL.START] && p.cur === 'fist') G.setWeapon(BL.START); } /* 一出場刀就在手上 */
  if (WEAPONS[p.cur] && WEAPONS[p.cur].blade) { if (!p.weapons[p.cur]) G.setWeapon('fist'); else BL.last = p.cur; } /* 手上這把被拿走了（換新遊戲、讀舊檔）：換回空手 */
  try { hipTick(); } catch (e) { if (!BL.err) { BL.err = e; console.warn('blades hip', e); } }
});
})();
