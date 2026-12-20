'use strict';
THREE.ColorManagement.legacyMode = false; // 色碼視為 sRGB，內部以線性空間運算
try { const q = +localStorage.getItem('zn_quality'); if (q >= 2) THREE.Texture.DEFAULT_ANISOTROPY = q >= 3 ? 8 : 4; } catch (e) { /* 讀不到設定就用預設 */ } /* 畫質高、最高：地面、牆面斜著看也清楚（main.js 的 G.setQuality） */
/* 桃園風雲：中壢之夜 — 核心工具（全域狀態、數學、幾何合批、輸入、音效） */

const G = {
  t: 0, paused: true, started: false, busy: false,
  npcs: [], vehicles: [], pickups: [],
  clock: 17, shake: 0, mat: {},
  /* 給後來加的系統用的接點（各寫各的檔案，不用一直改 main.js、ui.js）：
     onTick：每格 fn(dt)；interacts：按 E 的互動 fn() → { label, act } 或 null；
     mapMarks：地圖標示 fn(ctx, toPx, { mini, S, sc, pulse, mark(x, z, 顏色, 半徑, 字, 出界時貼在邊上) })；
     saveExt[名字] = { get() → 要存的東西（undefined 就不存）, set(v) 讀檔／開新遊戲時呼叫，沒有資料時 v 是 undefined }；
     tests：自我測試段落 { n, name, run(c) }，寫在 js/tests/ 底下 */
  onTick: [], interacts: [], mapMarks: [], saveExt: {}, tests: [],
};

const U = {
  rand(a, b) { if (a === undefined) return Math.random(); return b === undefined ? Math.random() * a : a + Math.random() * (b - a); },
  randi(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
  pick(a) { return a[Math.floor(Math.random() * a.length)]; },
  clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
  lerp(a, b, t) { return a + (b - a) * t; },
  dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); },
  angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; },
  angLerp(a, b, t) { return a + U.angDiff(a, b) * U.clamp(t, 0, 1); },
};

/* 武器表
   cat 分類（數字鍵 1～8 選分類）；mag 彈匣、rl 換彈秒數、rec 後座力（鏡頭上抬）、kz 第一人稱後座、snd 槍聲、ammo 彈藥種類、price/apack/aprice 黑市價格與一盒子彈；
   quiet 滅音（目擊範圍小）、scope 狙擊鏡、proj 會飛的彈體（rocket 火箭、grenade 榴彈）、blastR/blastD 爆炸半徑與中心傷害；long 雙手長槍、heavy 扛在肩上。槍的模型、彈道、爆炸在 guns.js */
const WEAPONS = {
  fist:     { name: '拳頭',       cat: 1, melee: true, dmg: 12, range: 1.8, cd: 0.36 },
  bat:      { name: '球棒',       cat: 1, melee: true, dmg: 34, range: 2.4, cd: 0.55, cleave: 2 },
  knife:    { name: '西瓜刀',     cat: 1, melee: true, dmg: 52, range: 2.1, cd: 0.45 },
  machete:  { name: '開山刀',     cat: 1, melee: true, dmg: 46, range: 2.35, cd: 0.5, cleave: 2, chop: true }, // 每個角色開局都有一把
  pistol:   { name: '手槍',       cat: 2, dmg: 34, cd: 0.26, range: 140, spread: 0.008, mag: 15, rl: 1.3, rec: 0.025, kz: 1, snd: 'pistol', ammo: '9mm 手槍彈', price: 3500, apack: 48, aprice: 500 },
  mpistol:  { name: '衝鋒手槍',   cat: 2, dmg: 15, cd: 0.06, range: 70, spread: 0.045, auto: true, mag: 20, rl: 1.4, rec: 0.014, kz: 0.55, snd: 'mpistol', ammo: '.380 ACP 彈', price: 4800, apack: 80, aprice: 650 },
  revolver: { name: '左輪手槍',   cat: 2, dmg: 58, cd: 0.55, range: 150, spread: 0.006, mag: 6, rl: 2.4, rec: 0.06, kz: 1.5, snd: 'revolver', ammo: '.357 麥格農彈', price: 5500, apack: 36, aprice: 750 },
  hpistol:  { name: '重型手槍',   cat: 2, dmg: 75, cd: 0.45, range: 170, spread: 0.01, mag: 7, rl: 1.8, rec: 0.085, kz: 1.8, snd: 'hpistol', ammo: '.50 AE 彈', price: 8500, apack: 28, aprice: 1100 },
  smg:      { name: '衝鋒槍',     cat: 3, dmg: 17, cd: 0.085, range: 110, spread: 0.028, auto: true, mag: 30, rl: 1.8, rec: 0.012, kz: 0.6, snd: 'smg', ammo: '10mm 衝鋒槍彈', price: 9000, apack: 120, aprice: 1200, long: true },
  micro:    { name: '微型衝鋒槍', cat: 3, dmg: 14, cd: 0.055, range: 80, spread: 0.04, auto: true, mag: 32, rl: 1.6, rec: 0.01, kz: 0.5, snd: 'micro', ammo: '.45 ACP 彈', price: 7500, apack: 128, aprice: 1100 },
  pdw:      { name: '滅音衝鋒槍', cat: 3, dmg: 20, cd: 0.075, range: 120, spread: 0.02, auto: true, mag: 30, rl: 2.0, rec: 0.009, kz: 0.45, snd: 'pdw', quiet: true, ammo: '.300 亞音速彈', price: 13500, apack: 120, aprice: 1700, long: true },
  shotgun:  { name: '霰彈槍',     cat: 4, dmg: 14, cd: 0.85, range: 45, spread: 0.07, pellets: 8, mag: 6, rl: 2.6, rec: 0.06, kz: 1.6, snd: 'shotgun', ammo: '12 號 00 鹿彈', price: 7000, apack: 24, aprice: 900, long: true },
  dbarrel:  { name: '雙管霰彈槍', cat: 4, dmg: 18, cd: 0.32, range: 38, spread: 0.085, pellets: 10, mag: 2, rl: 2.2, rec: 0.11, kz: 2.2, snd: 'dbarrel', ammo: '10 號霰彈', price: 6200, apack: 20, aprice: 700, long: true },
  ashotgun: { name: '半自動霰彈槍', cat: 4, dmg: 12, cd: 0.28, range: 50, spread: 0.065, pellets: 8, mag: 8, rl: 2.6, rec: 0.05, kz: 1.3, snd: 'ashotgun', ammo: '20 號霰彈', price: 16000, apack: 40, aprice: 1400, long: true },
  rifle:    { name: '突擊步槍',   cat: 5, dmg: 30, cd: 0.1, range: 200, spread: 0.012, auto: true, mag: 30, rl: 2.2, rec: 0.018, kz: 0.8, snd: 'rifle', ammo: '5.56mm 步槍彈', price: 19500, apack: 120, aprice: 1900, long: true },
  sniper:   { name: '狙擊槍',     cat: 6, dmg: 140, cd: 1.25, range: 450, spread: 0.0008, mag: 5, rl: 3.0, rec: 0.12, kz: 2.2, snd: 'sniper', scope: 9, ammo: '.338 狙擊彈', price: 28000, apack: 20, aprice: 2600, long: true },
  lmg:      { name: '輕機槍',     cat: 7, dmg: 26, cd: 0.075, range: 220, spread: 0.03, auto: true, mag: 100, rl: 4.5, rec: 0.02, kz: 0.7, snd: 'lmg', ammo: '7.62mm 彈鏈', price: 36000, apack: 200, aprice: 3800, long: true, heavy: true },
  rpg:      { name: '火箭筒',     cat: 8, dmg: 260, cd: 0.1, auto: true, noMag: true, range: 400, spread: 0.004, mag: 1, rl: 2.8, rec: 0.08, kz: 2, snd: 'rpg', proj: 'rocket', vel: 62, blastR: 7.5, blastD: 260, ammo: '火箭彈', price: 52000, apack: 3, aprice: 7500, long: true, heavy: true },
  gl:       { name: '榴彈發射器', cat: 8, dmg: 170, cd: 0.6, range: 300, spread: 0.006, mag: 6, rl: 3.5, rec: 0.05, kz: 1.6, snd: 'gl', proj: 'grenade', vel: 34, blastR: 5.5, blastD: 170, ammo: '40mm 榴彈', price: 42000, apack: 12, aprice: 5200, long: true },
};
const WORDER = ['fist', 'bat', 'knife', 'machete', 'pistol', 'mpistol', 'revolver', 'hpistol', 'smg', 'micro', 'pdw', 'shotgun', 'dbarrel', 'ashotgun', 'rifle', 'sniper', 'lmg', 'rpg', 'gl'];
const WCAT = ['', '近戰', '手槍', '衝鋒槍', '霰彈槍', '步槍', '狙擊槍', '機槍', '重武器']; // 數字鍵 1～8 的分類名稱

/* 幾何合批：把大量幾何合成一個 Mesh（降低 draw call），並提供圓柱、橢球、管子、曲面等平滑外形 */
const TAU = Math.PI * 2;
function srgb2lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
class Batch {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.pb = []; this.i = []; this.m = null; this.R = 0.85; this.Mt = 0; this.Em = 0; }
  /* sRGB 色碼 → 線性色彩（渲染管線用線性空間計算光照） */
  static rgb(hex) {
    let a = Batch._c.get(hex);
    if (!a) { a = [srgb2lin((hex >> 16 & 255) / 255), srgb2lin((hex >> 8 & 255) / 255), srgb2lin((hex & 255) / 255)]; Batch._c.set(hex, a); }
    return a;
  }
  /* 變換矩陣（位置＋尤拉角），配合 setM 使用 */
  static M(tx, ty, tz, rx, ry, rz) {
    return new THREE.Matrix4().compose(new THREE.Vector3(tx, ty, tz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1));
  }
  setM(m) { this.m = m || null; return this; }
  /* 之後加入的頂點使用的材質參數：粗糙度、金屬度、自發光 */
  pbr(r, mt, e) { this.R = r; this.Mt = mt || 0; this.Em = e || 0; return this; }
  _v(P, N, u, v, col) {
    let px = P[0], py = P[1], pz = P[2], nx = N[0], ny = N[1], nz = N[2];
    if (this.m) {
      const e = this.m.elements, x = px, y = py, z = pz, a = nx, b = ny, c = nz;
      px = e[0] * x + e[4] * y + e[8] * z + e[12]; py = e[1] * x + e[5] * y + e[9] * z + e[13]; pz = e[2] * x + e[6] * y + e[10] * z + e[14];
      nx = e[0] * a + e[4] * b + e[8] * c; ny = e[1] * a + e[5] * b + e[9] * c; nz = e[2] * a + e[6] * b + e[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    this.p.push(px, py, pz); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(col[0], col[1], col[2]); this.pb.push(this.R, this.Mt, this.Em);
    return this.p.length / 3 - 1;
  }
  /* 固定貼圖座標：之後沒有指定 UV 的面都取樣同一個點（例如人物圖集裡的純白區域） */
  uvc(u, v) { if (u === undefined) { this.uc4 = null; this.ucp = null; } else { this.uc4 = [u, v, u, v]; this.ucp = [u, v]; } return this; }
  tri(a, b, c, na, nb, nc, col, ua, ub, uc) {
    const d = this.ucp || Batch.Z2; ua = ua || d; ub = ub || d; uc = uc || d;
    const k = this._v(a, na, ua[0], ua[1], col); this._v(b, nb, ub[0], ub[1], col); this._v(c, nc, uc[0], uc[1], col);
    this.i.push(k, k + 1, k + 2); return this;
  }
  /* 四個頂點各自指定 UV 的四邊形 */
  quadUV(a, b, c, d, na, nb, nc, nd, col, ua, ub, uc, ud) {
    const k = this._v(a, na, ua[0], ua[1], col); this._v(b, nb, ub[0], ub[1], col); this._v(c, nc, uc[0], uc[1], col); this._v(d, nd, ud[0], ud[1], col);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this;
  }
  quadN(a, b, c, d, na, nb, nc, nd, col, uv) {
    uv = uv || this.uc4 || Batch.UV01;
    const k = this._v(a, na, uv[0], uv[1], col); this._v(b, nb, uv[2], uv[1], col); this._v(c, nc, uv[2], uv[3], col); this._v(d, nd, uv[0], uv[3], col);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this;
  }
  quad(a, b, c, d, n, uv, col) { return this.quadN(a, b, c, d, n, n, n, n, col, uv); }
  /* 方塊。o: {color, ry, tw, th, uv, uvTop, sides, top, bottom} */
  box(cx, cy, cz, w, h, d, o) {
    o = o || {};
    const col = o.color !== undefined ? Batch.rgb(o.color) : Batch.WHITE;
    const hx = w / 2, hy = h / 2, hz = d / 2;
    const ry = o.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry);
    const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
    const N = (x, y, z) => [x * cs + z * sn, y, -x * sn + z * cs];
    const uw = o.tw ? w / o.tw : 1, ud = o.tw ? d / o.tw : 1, vh = o.th ? h / o.th : 1;
    const uvA = o.uv || this.uc4 || [0, 0, uw, vh], uvB = o.uv || this.uc4 || [0, 0, ud, vh];
    if (o.sides !== false) {
      this.quad(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), N(0, 0, 1), uvA, col);
      if (o.back !== false) this.quad(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), N(0, 0, -1), uvA, col); // back: false＝靠牆看不到的那一面不畫
      this.quad(P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), N(1, 0, 0), uvB, col);
      this.quad(P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), N(-1, 0, 0), uvB, col);
    }
    if (o.top !== false) this.quad(P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), [0, 1, 0], o.uvTop || this.uc4 || Batch.UV01, col);
    if (o.bottom) this.quad(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), [0, -1, 0], this.uc4 || Batch.UV01, col);
    return this;
  }
  /* 水平面。uvs 給定時代表貼圖每幾公尺重複一次（用世界座標當 UV） */
  plane(x0, z0, x1, z1, y, color, uvs) {
    const col = Batch.rgb(color === undefined ? 0xffffff : color);
    const uv = uvs ? [x0 / uvs, -z1 / uvs, x1 / uvs, -z0 / uvs] : (this.uc4 || Batch.UV01);
    return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], uv, col);
  }
  /* 圓柱／圓錐台，沿 Y 軸。r0=底半徑 r1=頂半徑。o: {color, caps, a0, a1} */
  cyl(x, y, z, r0, r1, h, seg, o) {
    o = o || {};
    const col = Batch.rgb(o.color === undefined ? 0xffffff : o.color), hy = h / 2, sl = (r0 - r1) / h, l = Math.hypot(1, sl);
    const a0 = o.a0 || 0, a1 = o.a1 === undefined ? TAU : o.a1;
    for (let i = 0; i < seg; i++) {
      const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg;
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      const n0 = [c0 / l, sl / l, s0 / l], n1 = [c1 / l, sl / l, s1 / l];
      this.quadN([x + c1 * r0, y - hy, z + s1 * r0], [x + c0 * r0, y - hy, z + s0 * r0], [x + c0 * r1, y + hy, z + s0 * r1], [x + c1 * r1, y + hy, z + s1 * r1], n1, n0, n0, n1, col);
      if (o.caps !== false) {
        if (r1 > 0.001) this.tri([x, y + hy, z], [x + c1 * r1, y + hy, z + s1 * r1], [x + c0 * r1, y + hy, z + s0 * r1], Batch.UP, Batch.UP, Batch.UP, col);
        if (r0 > 0.001) this.tri([x, y - hy, z], [x + c0 * r0, y - hy, z + s0 * r0], [x + c1 * r0, y - hy, z + s1 * r0], Batch.DN, Batch.DN, Batch.DN, col);
      }
    }
    return this;
  }
  /* 橢球。o: {color, w, h 分段數, t0,t1 緯度範圍(0=頂 π=底), p0,p1 經度範圍} */
  ell(x, y, z, rx, ry, rz, o) {
    o = o || {};
    const col0 = Batch.rgb(o.color === undefined ? 0xffffff : o.color), col2 = o.color2 === undefined ? null : Batch.rgb(o.color2), W = o.w || 10, H = o.h || 7;
    const t0 = o.t0 || 0, t1 = o.t1 === undefined ? Math.PI : o.t1, p0 = o.p0 || 0, p1 = o.p1 === undefined ? TAU : o.p1;
    const P = (t, p) => {
      const st = Math.sin(t), ux = st * Math.cos(p), uy = Math.cos(t), uz = st * Math.sin(p);
      let nx = ux / rx, ny = uy / ry, nz = uz / rz; const l = Math.hypot(nx, ny, nz) || 1;
      return [[x + ux * rx, y + uy * ry, z + uz * rz], [nx / l, ny / l, nz / l]];
    };
    for (let i = 0; i < H; i++) {
      const ta = t0 + (t1 - t0) * i / H, tb = t0 + (t1 - t0) * (i + 1) / H;
      for (let j = 0; j < W; j++) {
        const pa = p0 + (p1 - p0) * j / W, pb = p0 + (p1 - p0) * (j + 1) / W;
        const A = P(tb, pb), B = P(tb, pa), C = P(ta, pa), D = P(ta, pb), col = (col2 && (j & 1)) ? col2 : col0;
        if (ta < 1e-6) this.tri(A[0], B[0], C[0], A[1], B[1], C[1], col);
        else if (tb > Math.PI - 1e-6) this.tri(A[0], C[0], D[0], A[1], C[1], D[1], col);
        else this.quadN(A[0], B[0], C[0], D[0], A[1], B[1], C[1], D[1], col);
      }
    }
    return this;
  }
  /* 兩點之間的圓管（肢體、欄杆、管線）。預設兩端加球形收尾。o: {color, round, capA, capB} */
  tube(a, b, ra, rb, seg, o) {
    o = o || {};
    const col0 = Batch.rgb(o.color === undefined ? 0xffffff : o.color), col2 = o.color2 === undefined ? null : Batch.rgb(o.color2);
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const L = Math.hypot(dx, dy, dz) || 1e-6; dx /= L; dy /= L; dz /= L;
    let hx = 0, hy = 1, hz = 0; if (Math.abs(dy) > 0.95) { hx = 1; hy = 0; }
    let ux = hy * dz - hz * dy, uy = hz * dx - hx * dz, uz = hx * dy - hy * dx; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx;
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      const n0 = [ux * c0 + vx * s0, uy * c0 + vy * s0, uz * c0 + vz * s0], n1 = [ux * c1 + vx * s1, uy * c1 + vy * s1, uz * c1 + vz * s1];
      this.quadN([a[0] + n1[0] * ra, a[1] + n1[1] * ra, a[2] + n1[2] * ra], [a[0] + n0[0] * ra, a[1] + n0[1] * ra, a[2] + n0[2] * ra],
        [b[0] + n0[0] * rb, b[1] + n0[1] * rb, b[2] + n0[2] * rb], [b[0] + n1[0] * rb, b[1] + n1[1] * rb, b[2] + n1[2] * rb], n1, n0, n0, n1, (col2 && (i & 1)) ? col2 : col0);
    }
    if (o.round !== false) {
      const hs = Math.max(3, seg >> 1);
      if (o.capA !== false) this.ell(a[0], a[1], a[2], ra, ra, ra, { color: o.color, w: seg, h: hs });
      if (o.capB !== false) this.ell(b[0], b[1], b[2], rb, rb, rb, { color: o.color, w: seg, h: hs });
    }
    return this;
  }
  /* 曲面：rows[i][j]=[x,y,z]，自動算平滑法線。o: {color: 色碼或 (i,j)=>色碼(null=略過), pbrFn:(i,j)=>[r,m,e], wrap, flip} */
  surf(rows, o) {
    o = o || {};
    const nI = rows.length, nJ = rows[0].length, wrap = !!o.wrap, flip = !!o.flip, N = [];
    for (let i = 0; i < nI; i++) {
      const row = []; N.push(row);
      for (let j = 0; j < nJ; j++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(nI - 1, i + 1);
        let j0 = j - 1, j1 = j + 1;
        if (wrap) { if (j0 < 0) j0 = nJ - 2; if (j1 > nJ - 1) j1 = 1; } else { if (j0 < 0) j0 = 0; if (j1 > nJ - 1) j1 = nJ - 1; }
        const a = rows[i1][j], b = rows[i0][j], c = rows[i][j1], d = rows[i][j0];
        const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) { nx = 0; ny = 1; nz = 0; } else { nx /= l; ny /= l; nz /= l; }
        row.push(flip ? [-nx, -ny, -nz] : [nx, ny, nz]);
      }
    }
    const sr = this.R, sm = this.Mt, se = this.Em;
    for (let i = 0; i < nI - 1; i++) for (let j = 0; j < nJ - 1; j++) {
      const hex = typeof o.color === 'function' ? o.color(i, j) : o.color;
      if (hex === null) continue;
      if (o.pbrFn) { const q = o.pbrFn(i, j); this.R = q[0]; this.Mt = q[1]; this.Em = q[2] || 0; }
      const col = Batch.rgb(hex === undefined ? 0xffffff : hex);
      if (o.uv) { // 逐頂點 UV（臉部貼圖等）
        if (flip) this.quadUV(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j], N[i][j], N[i][j + 1], N[i + 1][j + 1], N[i + 1][j], col, o.uv(i, j), o.uv(i, j + 1), o.uv(i + 1, j + 1), o.uv(i + 1, j));
        else this.quadUV(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1], col, o.uv(i, j), o.uv(i + 1, j), o.uv(i + 1, j + 1), o.uv(i, j + 1));
      } else if (flip) this.quadN(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j], N[i][j], N[i][j + 1], N[i + 1][j + 1], N[i + 1][j], col);
      else this.quadN(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1], col);
    }
    this.R = sr; this.Mt = sm; this.Em = se;
    return this;
  }
  /* 圓盤／扇形。o: {color, axis:'x'|'y'|'z'（法線方向）, sign, a0, a1} */
  disc(x, y, z, r, seg, o) {
    o = o || {};
    const col = Batch.rgb(o.color === undefined ? 0xffffff : o.color), ax = o.axis || 'y', sg = o.sign || 1;
    const a0 = o.a0 || 0, a1 = o.a1 === undefined ? TAU : o.a1;
    const n = ax === 'x' ? [sg, 0, 0] : ax === 'z' ? [0, 0, sg] : [0, sg, 0];
    const pt = t => { const c = Math.cos(t) * r, s = Math.sin(t) * r; return ax === 'x' ? [x, y + s, z + c] : ax === 'z' ? [x + c, y + s, z] : [x + c, y, z + s]; };
    for (let i = 0; i < seg; i++) this.fan3([x, y, z], pt(a0 + (a1 - a0) * i / seg), pt(a0 + (a1 - a0) * (i + 1) / seg), n, col);
    return this;
  }
  /* 依指定法線方向自動決定繞向的三角形 */
  fan3(c, p0, p1, n, col) {
    const ex = p0[0] - c[0], ey = p0[1] - c[1], ez = p0[2] - c[2], fx = p1[0] - c[0], fy = p1[1] - c[1], fz = p1[2] - c[2];
    const d = (ey * fz - ez * fy) * n[0] + (ez * fx - ex * fz) * n[1] + (ex * fy - ey * fx) * n[2];
    return d > 0 ? this.tri(c, p0, p1, n, n, n, col) : this.tri(c, p1, p0, n, n, n, col);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.pb, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
  mesh(mat) { return new THREE.Mesh(this.geo(), mat); }
}
Batch._c = new Map(); Batch.Z2 = [0, 0]; Batch.UV01 = [0, 0, 1, 1]; Batch.WHITE = [1, 1, 1]; Batch.UP = [0, 1, 0]; Batch.DN = [0, -1, 0];

/* 輸入 */
const Input = {
  keys: {}, pressed: {}, mb: {}, mpressed: {}, mdx: 0, mdy: 0, wheel: 0, wheelD: 0,
  NAV: new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']),
  init(canvas) {
    this.canvas = canvas;
    addEventListener('keydown', e => {
      if (this.NAV.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true; this.pressed[e.code] = true;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === canvas) { this.mdx += e.movementX || 0; this.mdy += e.movementY || 0; }
    });
    addEventListener('mousedown', e => {
      if (e.target && e.target.closest && e.target.closest('.tc, .ui, #dialog, #menu, #timing, #bigmap, #overlay, #charsel, #slotsel, #bqsel, #wpick')) return; // 點介面按鈕（商店、試穿、對話）不算開槍
      if (e.target === canvas && !(G.touch && G.touch.on) && canvas.requestPointerLock && document.pointerLockElement !== canvas) return; // 滑鼠還沒鎖定：這一下是「點畫面把滑鼠抓回來」，不是出拳
      if (G.busy || performance.now() - (G.busyOff || -1e9) < 400) return; // 選單、試穿剛關掉的那一下點擊也不算（不然一按離開就打到旁邊的店員）
      this.mb[e.button] = true; this.mpressed[e.button] = true;
    });
    addEventListener('mouseup', e => { this.mb[e.button] = false; });
    addEventListener('wheel', e => { if (e.target && e.target.closest && e.target.closest('.tc, .ui, #dialog, #menu, #timing, #bigmap, #overlay, #charsel, #slotsel, #bqsel, #wpick')) return; this.wheel += Math.sign(e.deltaY); this.wheelD += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); }, { passive: true }); /* 滑在商店清單、選單、大地圖上是捲動那個介面，不是拉鏡頭 */
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('blur', () => { this.keys = {}; this.mb = {}; });
  },
  down(c) { return !!this.keys[c]; },
  hit(c) { return !!this.pressed[c]; },
  endFrame() { this.pressed = {}; this.mpressed = {}; this.mdx = 0; this.mdy = 0; this.wheel = 0; this.wheelD = 0; },
};

/* 音效：全部用 WebAudio 即時合成，不需要任何音檔 */
const Sfx = {
  ctx: null,
  init() {
    if (this.ctx) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      const c = this.ctx = new C();
      this.out = c.createGain(); this.out.gain.value = 0.45; this.out.connect(c.destination);
      const b = this.nb = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // 引擎聲
      this.eo = c.createOscillator(); this.eo.type = 'sawtooth';
      this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 400;
      this.eg = c.createGain(); this.eg.gain.value = 0;
      this.eo.connect(this.ef); this.ef.connect(this.eg); this.eg.connect(this.out); this.eo.start();
      // 警笛
      this.so = c.createOscillator(); this.so.type = 'square';
      const sf = c.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 1500;
      this.sg = c.createGain(); this.sg.gain.value = 0;
      this.so.connect(sf); sf.connect(this.sg); this.sg.connect(this.out); this.so.start();
    } catch (e) { this.ctx = null; }
  },
  noise(dur, vol, freq, type) {
    const c = this.ctx; if (!c || !(vol > 0.005)) return;
    const s = c.createBufferSource(); s.buffer = this.nb;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq || 1200;
    const g = c.createGain(); const t = c.currentTime;
    g.gain.setValueAtTime(Math.min(1, vol), t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },
  tone(f1, dur, vol, type, f2) {
    const c = this.ctx; if (!c || !(vol > 0.005)) return;
    const o = c.createOscillator(); o.type = type || 'square';
    const g = c.createGain(); const t = c.currentTime;
    o.frequency.setValueAtTime(f1, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(Math.min(1, vol), t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  },
  /* 依距離衰減的音量 */
  vol(x, z) { const p = G.player; if (!p) return 0; const d = Math.hypot(x - p.x, z - p.z); return 1 / (1 + d * d / 500); },
  shot(k, v) { v = v === undefined ? 1 : v; this.noise(k === 'shotgun' ? 0.35 : 0.16, 0.9 * v, k === 'shotgun' ? 900 : 2200); this.tone(k === 'smg' ? 220 : 160, 0.08, 0.25 * v, 'square', 60); },
  punch(v) { v = v === undefined ? 1 : v; this.noise(0.09, 0.6 * v, 500); this.tone(110, 0.08, 0.3 * v, 'sine', 50); },
  swing() { this.noise(0.12, 0.18, 2500, 'bandpass'); },
  crash(v) { v = v === undefined ? 1 : v; this.noise(0.3, 0.8 * v, 700); this.tone(90, 0.2, 0.3 * v, 'sawtooth', 40); },
  boom(v) { v = v === undefined ? 1 : v; this.noise(1.1, 1 * v, 300); this.tone(70, 0.7, 0.6 * v, 'sine', 25); },
  pickup() { this.tone(660, 0.08, 0.2, 'square'); setTimeout(() => this.tone(990, 0.12, 0.2, 'square'), 80); },
  cash() { this.tone(1200, 0.06, 0.15, 'square'); setTimeout(() => this.tone(1600, 0.1, 0.15, 'square'), 70); },
  click() { this.tone(300, 0.04, 0.15, 'square'); },
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 0.22, 'triangle'), i * 130)); },
  fail() { [392, 330, 262].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 0.2, 'sawtooth'), i * 200)); },
  horn(v) { v = v === undefined ? 1 : v; this.tone(440, 0.35, 0.22 * v, 'square'); this.tone(554, 0.35, 0.18 * v, 'square'); },
  engine(on, ratio, scooter) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.eg.gain.setTargetAtTime(on ? 0.085 : 0, t, 0.08);
    if (on) {
      this.eo.frequency.setTargetAtTime((scooter ? 90 : 55) + ratio * (scooter ? 220 : 150), t, 0.06);
      this.ef.frequency.setTargetAtTime(300 + ratio * 900, t, 0.06);
    }
  },
  siren(on, v) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.sg.gain.setTargetAtTime(on ? 0.05 * v : 0, t, 0.1);
    if (on) this.so.frequency.setTargetAtTime((Math.floor(G.t * 1.6) % 2) ? 680 : 900, t, 0.05);
  },
};
