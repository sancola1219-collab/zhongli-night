'use strict';
/* 日輪刀的招式（bladefx.js）
   揮刀：每一刀都放出一道劍氣（弧形的光刃往前飛，打中人、車、殭屍、大型怪物），劍氣一道的威力跟玩家的導彈一樣（heli.js 導彈 D:520）。
   連按：第 1、2 下是基本的斜斬、橫斬；第 3 下放一式、第 4 下二式、第 5 下三式（大招），然後重新開始；停太久（0.8 秒）也重新開始。
   每把刀三個招式（動作、範圍、特效都不一樣），名字全部原創。
   動作：刀的位置用「兩手中間的點、刀尖方向、刀刃方向」描述（角色座標：+x 左、+y 上、+z 前），揮刀是在一個平面上轉一個角度；
   第三人稱：右手、左手用 IK 握住柄（fpview.js 的握法），身體扭轉、前傾、跨步跟著刀；第一人稱：同一條曲線換到鏡頭座標，畫面裡的手握著刀揮。
   打中的判定：劍氣每格往前掃，掃過的人、車才算（每道劍氣每個目標只算一次）；牆擋得住劍氣。範圍招式照導彈的距離衰減（0.22＋0.78k）。 */
(function () {
const BL = G.blades, FPV = G.fpv, E = G.ent, W = G.world; if (!BL || !FPV || !E || !W) return;
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, PI = Math.PI, TW = PI * 2, DEG = PI / 180;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = t => 1 - (1 - t) * (1 - t), quad = t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t), rnd = (a, b) => a + Math.random() * (b - a);
const P = () => G.player, VF = () => G.vfx, A = () => G.arms;
const BX = G.bladefx = { D0: 520, get D() { return this.D0 * (BL.mul ? BL.mul(bladeNow()) : 1); }, set D(v) { this.D0 = v; }, /* 重新淬火過的刀威力 1.3 倍（blades.js 的 BL.mul） */ R: 7.5, st: null, qi: [], fx: [], pose: null, tpW: 0, readyT: 0, glow: 0.1, hinted: {}, stats: { qi: 0, hitN: 0, hitV: 0, forms: {}, moves: 0, area: 0 }, log: [] };
const bladeNow = () => { const c = P() && P().cur, w = c && WEAPONS[c]; return w && w.blade ? c : S.id; };
const dv = (yaw, pit) => { const y = yaw * DEG, p = pit * DEG; return new V3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)); };
const vol = (x, z) => Sfx.vol ? Sfx.vol(x, z) : 1;

/* ---------- 屬性的顏色、粒子 ---------- */
const STY = {
  /* c 外圍的濃色、k 白芯、n 墨色、sh 碎片的顏色（跟刀光不同色才跳得出來）、sz 碎片的長度和胖瘦、g 碎片往下掉多快 */
  '水': { c: 0x1e7cf0, k: 0xe6f8ff, n: 0x0a1a3c, m: 0.35, sh: [0xd8f2ff, 0xa8deff, 0x6cc0ff, 0x2f86e8], sz: [0.1, 1.9], g: 5 }, '炎': { c: 0xff4a0a, k: 0xfff2b8, n: 0x2a0602, m: 0.55, sh: [0xffb45a, 0xff7a1c, 0xf04a10, 0x4a0e06], sz: [0.09, 1.7], g: 0.4 }, '雷': { c: 0xffc410, k: 0xffffff, n: 0x2a1c02, m: 0.25, sh: [0xfff6d0, 0xffd84a, 0xe8a820], sz: [0.24, 0.5], g: 1.5 },
  '風': { c: 0x2ee070, k: 0xf2fff2, n: 0x03240f, m: 1.0, sh: [0xe8ff9a, 0x7dffb0, 0x0f4a28, 0xffffff], sz: [0.26, 1.3], g: 0.8 }, '岩': { c: 0x776b5d, k: 0xc6bbaa, n: 0x1a1512, m: 0.45, sh: [0xa89a86, 0x77726a, 0x3b3a38, 0xcfc2ae], sz: [0.18, 2.0], g: 9 }, '霞': { c: 0xa070ff, k: 0xffffff, n: 0x160a34, m: 0.95, sh: [0xffffff, 0xffd0ec, 0x9fe8ff, 0xc8a8ff], sz: [0.2, 1.8], g: 0.5 },
};
function puffs(el, x, y, z, k, o) { // 劍氣、招式經過的地方留下的粒子
  const V = VF(); if (!V || !V.puff) return; o = o || {}; k = k || 1; const n = Math.max(1, Math.round((o.n || 2) * k)), cp = G.camera.position, nr = FPV.active() ? sat((Math.hypot(x - cp.x, y - cp.y, z - cp.z) - 0.6) / 3.4) : 1; /* 第一人稱：貼在眼前的水花、霧小一點、淡一點 */
  for (let i = 0; i < n; i++) {
    const jx = x + rnd(-1, 1) * (o.r || 0.4), jy = y + rnd(-1, 1) * (o.ry || 0.3), jz = z + rnd(-1, 1) * (o.r || 0.4);
    if (el === '水') { if (Math.random() < 0.45 * nr) V.puff('mist', { x: jx, y: jy, z: jz, vx: rnd(-1, 1), vy: rnd(0.5, 2.5), vz: rnd(-1, 1), life: rnd(0.5, 0.9), s0: 0.25, s1: 1.1, a0: 0.55, a1: 0, c0: 0xe0f6ff, c1: 0x6fb8ff, grav: 3, drag: 1.4, unlit: true });
      if (Math.random() < 0.6) V.puff('spark', { x: jx, y: jy, z: jz, vx: rnd(-2.4, 2.4), vy: rnd(1.5, 4.5), vz: rnd(-2.4, 2.4), life: rnd(0.25, 0.5), s0: 0.055 * (0.3 + 0.7 * nr), s1: 0.02, a0: 0.85, a1: 0, c0: 0xbfe8ff, c1: 0x5aa8f0, grav: 9, drag: 0.6, stretch: 1.3 }); } /* 甩出去的細水絲，不是一顆一顆的白點 */
    else if (el === '炎') { const F = o.f, a = rnd(0, TW), L = rnd(0.5, 1.0) * (o.s || 1); tongue(jx, jy, jz, Math.cos(a) * 0.35 - (F ? F.x * 1.3 : 0), F ? 0.5 - F.y * 1.3 : 1, Math.sin(a) * 0.35 - (F ? F.z * 1.3 : 0), L, L * rnd(0.2, 0.28), rnd(0.32, 0.6), { v: [rnd(-0.5, 0.5), rnd(0.8, 2), rnd(-0.5, 0.5)], heat: rnd(0.2, 0.7) });
      if (Math.random() < 0.7) V.puff('ember', { x: jx, y: jy, z: jz, vx: rnd(-3, 3), vy: rnd(1, 5), vz: rnd(-3, 3), life: rnd(0.5, 1.1), s0: 0.045, s1: 0.015, a0: 1, a1: 0, c0: 0xff9a3a, c1: 0xff4a10, grav: 2, drag: 0.8, stretch: 0.6 }); }
    else if (el === '雷') { V.puff('spark', { x: jx, y: jy, z: jz, vx: rnd(-6, 6), vy: rnd(-2, 6), vz: rnd(-6, 6), life: rnd(0.12, 0.3), s0: 0.12, s1: 0.03, a0: 1, a1: 0, c0: 0xffffff, c1: 0xffe050, drag: 2, stretch: 1.2 });
      if (Math.random() < 0.4) V.puff('glow', { x: jx, y: jy, z: jz, life: 0.14, s0: 0.5, s1: 0.2, a0: 0.8, a1: 0, c0: 0xfff6b0 }); }
    else if (el === '風') { if (Math.random() < 0.4) V.puff('mist', { x: jx, y: jy, z: jz, vx: rnd(-2, 2), vy: rnd(0, 1.5), vz: rnd(-2, 2), life: rnd(0.4, 0.8), s0: 0.3, s1: 1.4, a0: 0.28, a1: 0, c0: 0xeafff2, c1: 0xbfeed6, drag: 1.6, unlit: true });
      if (Math.random() < 0.3) V.puff('spark', { x: jx, y: jy, z: jz, vx: rnd(-4, 4), vy: rnd(0, 2), vz: rnd(-4, 4), life: 0.35, s0: 0.05, s1: 0.02, a0: 0.8, a1: 0, c0: 0xb8ffd8, c1: 0x40d890, drag: 1, stretch: 1.4 }); }
    else if (el === '岩') { V.puff('dust', { x: jx, y: jy, z: jz, vx: rnd(-1.5, 1.5), vy: rnd(0.4, 2), vz: rnd(-1.5, 1.5), life: rnd(0.5, 0.95), s0: 0.4, s1: 1.4, a0: 0.3, a1: 0, c0: 0xc8b490, c1: 0xa08a6c, drag: 1.5, unlit: true });
      if (Math.random() < 0.35) V.puff('ember', { x: jx, y: jy, z: jz, vx: rnd(-3, 3), vy: rnd(1, 4), vz: rnd(-3, 3), life: 0.4, s0: 0.07, s1: 0.03, a0: 1, a1: 0, c0: 0xc8b49a, grav: 6 }); }
    else { if (Math.random() < 0.5) V.puff('mist', { x: jx, y: jy, z: jz, vx: rnd(-0.8, 0.8), vy: rnd(0.1, 0.8), vz: rnd(-0.8, 0.8), life: rnd(0.6, 1.1), s0: 0.4, s1: 1.6, a0: 0.42, a1: 0, c0: 0xf0ecff, c1: 0xb0a4f0, drag: 1.2, unlit: true });
      if (Math.random() < 0.4) V.puff('glow', { x: jx, y: jy, z: jz, life: rnd(0.3, 0.6), s0: 0.14, s1: 0.04, a0: 0.8, a1: 0, c0: 0xe4dcff, vy: 0.6 }); }
  }
}

/* ---------- 共用的發光材質（劍氣、波紋、雷、刀光） ---------- */
const NOISE = 'float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }\n';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const GLOW_FS = 'uniform vec3 uC; uniform vec3 uK; uniform float uA; uniform float uT; uniform float uM; uniform float uTip; varying vec2 vUv;\n' + NOISE +
  'void main(){ float ac = abs(vUv.y - 0.5) * 2.0, al = vUv.x; float tip = mix(1.0, smoothstep(0.0, 0.18, al) * smoothstep(1.0, 0.82, al), uTip);\n' +
  ' float nz = n2(vec2(al * 10.0 - uT * 4.0, vUv.y * 3.0 + uT * 1.5)) * 0.6 + n2(vec2(al * 27.0 + uT * 6.0, vUv.y * 7.0 - uT)) * 0.4; float e = max(0.0, 1.0 - ac);\n' +
  ' float core = pow(e, 8.0), body = pow(e, 1.8) * (0.5 + 0.5 * nz), streak = smoothstep(0.6, 0.95, nz) * pow(e, 0.7) * uM;\n' +
  ' vec3 col = mix(uC, uK, clamp(core * 1.4 + streak * 0.3, 0.0, 1.0)); float a = clamp((body + core * 1.2 + streak * 0.7) * tip * uA, 0.0, 1.0); gl_FragColor = vec4(col * a, clamp((core * 1.3 + body * 0.4) * tip * uA, 0.0, 1.0)); }';
let GLOW0 = null;
function glowMat(c, k, o) {
  o = o || {};
  if (!GLOW0) GLOW0 = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uK: { value: new THREE.Color() }, uA: { value: 1 }, uT: { value: 0 }, uM: { value: 0.3 }, uTip: { value: 1 } }, vertexShader: VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false });
  const m = GLOW0.clone(); RAW(m.uniforms.uC.value, c); RAW(m.uniforms.uK.value, k); m.uniforms.uM.value = o.m === undefined ? 0.3 : o.m; m.uniforms.uTip.value = o.tip === undefined ? 1 : o.tip; m.uniforms.uA.value = 0;
  return m;
}
/* ---------- 筆觸（毛筆刷過去的刀光） ----------
   貼圖用 tools/blade/brush.js 先算好，第一次拿刀才載入。一片裡面同時有：白芯、濃色的筆毛、黑色墨線、外面一圈光暈；
   不是單純加亮，顏色自己蓋得住背景，所以大白天也看得清楚。散掉的時候從後緣一絲一絲碎開，不是整片一起變淡。 */
const RAW = (c, h) => c.setHex(h, THREE.LinearSRGBColorSpace); /* 這裡的畫面程式直接輸出螢幕顏色，色碼不用再轉換 */
const TS = { value: null }, TI = { value: null }; let brushOn = false;
function loadBrush() {
  if (brushOn) return; brushOn = true; const L = new THREE.TextureLoader(), one = (f, u, clampV) => L.load('assets/blades/' + f, t => { t.wrapS = THREE.RepeatWrapping; t.wrapT = clampV ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; u.value = t; }, undefined, () => report(new Error('筆觸貼圖載入失敗：' + f)));
  one('stroke.png', TS, true); one('ink.png', TI, false);
}
BX.brushReady = () => !!(TS.value && TI.value);
const ELN = { '水': 1, '炎': 2, '雷': 3, '風': 4, '岩': 5, '霞': 6 };
const BRUSH_FS = 'uniform float uE; uniform sampler2D tS; uniform sampler2D tI; uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; uniform float uA; uniform float uT; uniform float uD; uniform float uG; uniform float uR; uniform float uH; varying vec2 vUv;\n' +
  'void main(){ float mr = step(1.5, vUv.x), tt = vUv.x - 2.0 * mr, u = mix(tt, 1.0 - tt, mr), y = (vUv.y - 0.06) / 0.70, yc = clamp(y, 0.0, 1.0), A = clamp(uA, 0.0, 1.0), on = step(0.0, y) * step(y, 1.0);\n' +
  ' vec3 s = texture2D(tS, vec2(uR > 0.5 ? u * uR + uT * 0.10 : u, yc)).rgb; if (uR > 0.5) s = max(s, texture2D(tS, vec2(u * uR + 0.5 + uT * 0.16, yc)).rgb); s *= on;\n' +
  ' float ds = uR > 0.5 ? texture2D(tI, vec2(u * 1.3 + uH, yc * 0.9 + uH * 1.7)).r * 0.72 + yc * 0.28 : texture2D(tI, vec2(u * 1.3 + uH, yc * 0.9 + uH * 1.7)).r * 0.58 + yc * 0.2 + tt * 0.22, cut = smoothstep(uD - 0.1, uD + 0.08, ds), ic = smoothstep(uD * 0.8 - 0.1, uD * 0.8 + 0.1, ds);\n' +
  ' float rev = 1.0 - smoothstep(uG - 0.2, uG, tt), ends = uR > 0.5 ? 1.0 : sin(3.14159 * clamp(u, 0.0, 1.0)), hot = smoothstep(uG - 0.5, uG - 0.2, tt) * step(uG, 1.5); if (uR > 0.5) { float g = fract(u + uH), tl = (1.0 - g) * 0.72; rev = smoothstep(0.0, 0.14, g) * smoothstep(1.0, 0.94, g) * smoothstep(tl, tl + 0.16, yc + 0.1); hot = 0.0; }\n' +
  ' float body = s.g * cut * rev, core = max(s.r, s.g * hot * 0.75) * cut * cut * rev, ink = smoothstep(0.08, 0.72, s.b) * ic * rev, h = (vUv.y - 0.64) / 0.18, halo = exp(-h * h) * 0.42 * ends * rev * (1.0 - clamp(uD, 0.0, 1.0)) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);\n' +
  ' vec3 cE = uC; float al = 1.0, foam = 0.0; if (uE > 0.5) { float n1 = texture2D(tI, vec2(tt * 2.1 + uH, yc * 0.7 - uT * 0.35)).r, n2 = texture2D(tI, vec2(tt * 5.3 - uH, yc * 1.9 + uH)).g;\n' +
  '  if (uE < 1.5) { foam = smoothstep(0.50, 0.62, n1 * 0.6 + n2 * 0.4 + 0.30 * smoothstep(0.55, 0.95, yc)) * smoothstep(0.52, 0.80, yc); float w = 0.10 * sin(tt * 34.0 + n1 * 5.0) + 0.08 * n2; float e = smoothstep(0.86 + w, 0.90 + w, yc); foam = max(foam, e * step(0.42, n2)); al = 1.0 - e * (1.0 - step(0.42, n2)); }\n' + /* 水：前緣一朵一朵白色浪花 */
  '  else if (uE < 2.5) { float f1 = abs(fract(tt * 6.0 + n1 * 0.5 + 0.3 * yc) * 2.0 - 1.0), e = 0.58 + 0.42 * f1 * f1; al = 1.0 - smoothstep(e - 0.06, e + 0.02, yc); cE = mix(uC, vec3(1.0, 0.62, 0.10), smoothstep(0.25, 0.75, yc) * 0.7); }\n' + /* 火：前緣一條一條火舌 */
  '  else if (uE > 2.5 && uE < 3.5) { float e = 0.0, q0 = tt * 2.6 + uH * 9.0; for (int i = 0; i < 4; i++) { float fi = float(i), a1 = abs(fract(q0 * (1.0 + 0.31 * fi) + fi * 0.37) * 2.0 - 1.0), a2 = abs(fract(q0 * (2.7 + 0.6 * fi) + fi * 0.61) * 2.0 - 1.0), a3 = abs(fract(q0 * 7.9 + fi * 0.29) * 2.0 - 1.0), c = 0.86 - 0.17 * fi + (a1 - 0.5) * (0.10 + 0.05 * fi) + (a2 - 0.5) * 0.06 + (a3 - 0.5) * 0.024, d = abs(yc - c), w = (0.024 - 0.004 * fi) * (0.35 + 1.3 * n2);\n' +
  '    e = max(e, ((1.0 - smoothstep(w * 0.3, w, d)) * (1.0 - 0.16 * fi) + 0.34 * (1.0 - smoothstep(0.0, 0.10, d))) * smoothstep(0.44, 0.62, texture2D(tI, vec2(tt * (1.1 + 0.3 * fi) + fi * 0.31 + uH, fi * 0.23 + 0.1)).r + 0.34 - 0.13 * fi) * (1.0 - smoothstep(0.8, 0.98, tt))); }\n' +
  '   float tp = uR > 0.5 ? 1.0 : smoothstep(0.0, 0.34, tt), front = smoothstep(0.70, 0.84, yc) * (1.0 - smoothstep(0.93, 1.0, yc)), veil = (0.18 + 0.28 * n1) * smoothstep(0.02, 0.5, yc) * (1.0 - smoothstep(0.84, 0.99, yc + 0.12 * (n2 - 0.5))); al = clamp(veil + 0.42 * front + e, 0.0, 1.0) * tp; core = max(core * (0.34 + 0.4 * n1) * smoothstep(0.68, 0.80, yc), smoothstep(0.6, 1.0, e) * 0.9) * tp * on; ink *= 0.3; halo *= tp; cE = mix(uC, vec3(1.0, 0.86, 0.36), min(1.0, 0.5 * e)); body = max(body, e * cut * rev * on * 0.85); }\n' + /* 雷：中間半透明的薄光，裡面幾條鋸齒細電絲，尾巴收尖 */
  '  else if (uE > 3.5 && uE < 4.5) { float th = texture2D(tI, vec2(tt * 0.35 + uH, yc * 3.7 + uH * 3.0)).r; al = smoothstep(0.40, 0.52, th + 0.12 * yc); }\n' + /* 風：一絲一絲分開的細線 */
  '  else if (uE > 4.5 && uE < 5.5) { vec2 g = vec2(tt * 19.0 + n1 * 0.9, yc * 4.6 + n2 * 0.5), gi = floor(g); float d1 = 9.0, d2 = 9.0, r = 0.0; for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) { vec2 c = gi + vec2(float(i), float(j)), q = fract(sin(vec2(dot(c, vec2(12.9, 78.2)), dot(c, vec2(39.3, 11.1))) + uH * 6.0) * 43758.5), e = c + 0.1 + 0.8 * q - g; float d = dot(e, e); if (d < d1) { d2 = d1; d1 = d; r = fract(q.x * 7.3 + q.y * 3.1); } else if (d < d2) d2 = d; } float ck = sqrt(d2) - sqrt(d1), ed = 0.85 * smoothstep(0.58, 1.0, yc) + 0.7 * smoothstep(0.3, 0.0, yc); al = step(ed * 0.8, r) * mix(1.0, smoothstep(0.02, 0.12, ck), smoothstep(0.1, 0.5, ed)); cE = uC * (0.62 + 0.42 * r) * (0.75 + 0.5 * n2); core *= 0.22; ink = max(ink * 0.8, 0.75 * (1.0 - smoothstep(0.015, 0.075, ck)) * step(0.35, n1 + 0.3 * r)); }\n' + /* 岩： }\n' + /* 岩：一塊一塊碎石的邊、灰褐色 */
  '  else if (uE > 5.5) { al = (0.42 + 0.22 * sin(yc * 14.0 + n1 * 4.0)) * (0.7 + 0.5 * n1); core *= 0.5; ink *= 0.25; cE = mix(uC, vec3(0.95, 0.80, 1.0), 0.45 * yc); }\n' + /* 霞：半透明的薄片 */
  '  body *= al; core = max(uE > 2.5 && uE < 3.5 ? core : core * al, foam * cut * rev * on); ink *= al; }\n' +
  ' vec3 col = mix(cE * (0.4 + 0.28 * body + 0.5 * yc), uK * 1.1, clamp(core * 1.2, 0.0, 1.0)); float cov = clamp(body * 0.95, 0.0, 1.0) * A, ka = ink * 0.95 * (1.0 - core) * A;\n' +
  ' vec3 c = col * cov + uC * halo * A; c = c * (1.0 - ka) + uN * ka; gl_FragColor = vec4(c, cov + ka * (1.0 - cov)); }';
let BR0 = null;
function brushMat(el, o) {
  o = o || {}; const st = STY[el];
  if (!BR0) BR0 = new THREE.ShaderMaterial({ uniforms: { tS: { value: null }, tI: { value: null }, uC: { value: new THREE.Color() }, uK: { value: new THREE.Color() }, uN: { value: new THREE.Color() }, uA: { value: 1 }, uT: { value: 0 }, uD: { value: -0.1 }, uG: { value: 2 }, uR: { value: 0 }, uH: { value: 0 }, uE: { value: 0 } }, vertexShader: VS, fragmentShader: BRUSH_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false });
  const m = BR0.clone(), u = m.uniforms; u.tS = TS; u.tI = TI; RAW(u.uC.value, o.c || st.c); RAW(u.uK.value, o.k || st.k); RAW(u.uN.value, o.n === undefined ? st.n : o.n); u.uR.value = o.rep || 0; u.uH.value = Math.random(); u.uE.value = o.rep || o.plain ? 0 : ELN[el] || 0; return m;
}
function brushSet(m, el) { const st = STY[el], u = m.uniforms; RAW(u.uC.value, st.c); RAW(u.uK.value, st.k); RAW(u.uN.value, st.n); u.uE.value = ELN[el] || 0; }
/* 一片刀光：前緣銳利、後面拖著刷破的筆毛。上下兩片張開一個角度，從哪個方向看都看得到刷痕，不會變成一條線。W＝刷痕的寬度 */
const EDGE = { /* [整體胖瘦, 大的起伏（低頻）, 邊緣的缺口（只影響最外圈）] */ '水': [1, s => 0.2 * Math.sin(s * 4 + 0.6), s => 0.3 * Math.sin(s * 9)], '炎': [1.05, s => 0.12 * Math.sin(s * 3), s => 0.75 * Math.abs(Math.sin(s * 5.2 + 0.4 + s * s * 1.5)) - 0.3], '風': [0.82, s => 0.26 * Math.sin(s * 2.6 - 0.5), s => 0.2 * Math.sin(s * 11)], '岩': [1.12, s => -0.1 + 0.16 * Math.sin(s * 3.1 + 2), s => 0.5 * (Math.abs(((s * 2.2 + 0.3) % 1 + 1) % 1 * 2 - 1)) - 0.25], '霞': [1, s => 0.34 * Math.sin(s * 4.2 + 1), () => 0], '雷': [0.95, () => 0, () => 0] };
const ZGK = [[-1.6, 0.1], [-1.42, -0.5], [-1.2, 0.35], [-1, -0.15], [-0.86, 0.6], [-0.75, 0.05], [-0.5, 0.95], [-0.4, -0.35], [-0.3, 0.1], [-0.07, -0.95], [0.03, 0.15], [0.12, -0.1], [0.36, 1], [0.45, -0.2], [0.55, 0.12], [0.74, -0.8], [0.84, 0.2], [1, 0], [1.3, 0.5], [1.6, 0]];
const zigs = s => { let i = 0; while (i < ZGK.length - 2 && ZGK[i + 1][0] < s) i++; const a = ZGK[i], b = ZGK[i + 1]; return lerp(a[1], b[1], sat((s - a[0]) / (b[0] - a[0]))); };
function slashGeo(R, span, W, el) {
  const ed = EDGE[el], zig = el === '雷' ? s => zigs(s) * W * 0.09 * (1 - s * s) : null;
  const key = 's' + (el || '') + R + '|' + span + '|' + W.toFixed(2); if (GEO[key]) return GEO[key]; const N = 56, J = 7, J1 = J + 1, half = span * DEG / 2, /* 寬的方向也要切細：只切一格的話，兩頭收尖的地方筆觸會變成鋸齒 */ Wt = W / 0.70, pos = [], uv = [], idx = [];
  for (const [b, mir] of [[30 * DEG, 0], [-22 * DEG, 1]]) { const b0 = pos.length / 3, cb = Math.cos(b), sb = Math.sin(b);
    for (let i = 0; i <= N; i++) { const s = i / N * 2 - 1, a = s * half, th = Math.pow(Math.max(0, 1 - s * s), 0.6) * (ed ? (1 + 0.5 * s) * 0.96 * ed[0] : 1), e1 = ed ? ed[1](s) : 0, e2 = ed ? ed[2](s) : 0, zz = zig ? zig(s) : 0; for (let j = 0; j <= J; j++) { let q = (j / J - 0.72) * Wt * th; if (ed && q < 0) { const w = 1 - j / J / 0.72; q *= 1 + e1 * w + e2 * w * w * w; } const r = R + zz + q * cb; pos.push(Math.sin(a) * r, -q * sb, Math.cos(a) * r - R); uv.push((mir ? 2 : 0) + i / N, j / J); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < J; j++) { const a = b0 + i * J1 + j; idx.push(a, a + J1, a + 1, a + 1, a + J1, a + J1 + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return (GEO[key] = g);
}
/* 刀光停在空中、再從後緣碎掉（劍氣飛走之後，揮過的地方還留著這一筆） */
function stayFx(geo, el, pos, quat, o) {
  const m = brushMat(el, o), me = new THREE.Mesh(geo, m), dl = o.delay || 0, dur = (o.dur || 0.5), hold = o.hold || 0.15; me.position.copy(pos); me.quaternion.copy(quat); me.scale.setScalar(o.sc || 1); me.frustumCulled = false; me.renderOrder = 10; me.visible = false;
  return addFx({ mesh: me, dur: dur + dl, up: (dt, k) => { const t = k * (dur + dl) - dl; if (t < 0) return; me.visible = true; if (o.vel) me.position.copy(pos).addScaledVector(o.vel, (1 - Math.exp(-7 * t)) / 7); if (o.s0) me.scale.setScalar((o.sc || 1) * lerp(o.s0, 1, easeOut(sat(t / 0.13)))); m.uniforms.uG.value = 0.2 + t / 0.12; m.uniforms.uD.value = t < hold ? -0.1 : -0.1 + 1.3 * (t - hold) / (dur - hold); } });
}
/* 出招時四周暗下來（畫面上蓋一層很暗的顏色，畫在刀光前一步），刀光才跳得出來；晚上本來就暗，少蓋一點 */
const DM = { mesh: null, v: 0, tg: 0, hold: 0 };
function dim(a, hold, el) { const lit = VF() ? VF().lit : 1; a *= 0.8 + 0.2 * lit; if (DM.hold <= 0 || a > DM.tg) { DM.tg = a; DM.el = el; } DM.hold = Math.max(DM.hold, hold); }
function dimMesh() {
  if (DM.mesh) return DM.mesh; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 }, uP: { value: new THREE.Vector4(0, 0, 0, 1) }, uH: { value: 0.3 } }, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform vec3 uC; uniform float uA; uniform vec4 uP; uniform float uH; varying vec2 vP; void main(){ vec2 q = (vP - uP.xy) / uP.zw; float h = uP.z > 0.0 ? 1.0 - uH * smoothstep(1.25, 0.0, length(q)) : 1.0; gl_FragColor = vec4(uC, h * uA * clamp(0.62 + 0.62 * dot(vP * vec2(0.85, 0.9), vP * vec2(0.85, 0.9)), 0.0, 1.35)); }', transparent: true, depthWrite: false, depthTest: false, fog: false });
  DM.mesh = new THREE.Mesh(g, m); DM.mesh.frustumCulled = false; DM.mesh.renderOrder = 8; DM.mesh.name = 'bladeDim'; DM.mesh.visible = false; G.scene.add(DM.mesh); return DM.mesh;
}
const _dv = new V3();
function stepDim(dt) {
  DM.hold -= dt; const g = DM.hold > 0 ? DM.tg : 0; DM.v += (g - DM.v) * (1 - Math.exp(-dt * (g > DM.v ? 24 : 5.5))); if (DM.v < 0.006 && !g) { DM.v = 0; if (DM.mesh) DM.mesh.visible = false; return; }
  const q = dimMesh(), u = q.material.uniforms; RAW(u.uC.value, STY[DM.el] ? STY[DM.el].n : 0x05070c).multiplyScalar(0.45); u.uA.value = DM.v; q.visible = true; { const p = P(), c = G.camera, w = u.uP.value; w.z = 0; u.uH.value = lerp(0.72, 0.22, VF() ? sat(VF().lit) : 1); /* 白天只留一點點，不然背後會像有一圈光 */ if (p && c && !FPV.active()) { _dv.set(p.x, p.y + 1, p.z); const d = _dv.distanceTo(c.position); _dv.project(c); if (_dv.z < 1 && d > 0.5) { const hh = 1.35 / (d * Math.tan(c.fov * Math.PI / 360)); w.set(_dv.x, _dv.y, hh * 0.72 / c.aspect, hh); } } }
}
/* 碎片：一片片彎彎的小薄片，噴出來很快、馬上慢下來，在空中飄一下才落 */
const SHD = { mesh: null, a: [], i: 0 }, _sc = new THREE.Color(), _sp = new THREE.Vector3(), _se = new THREE.Euler(), _sq = new THREE.Quaternion(), _sS = new THREE.Vector3(), _sM = new THREE.Matrix4();
function shardInit() {
  const n = SHD.n = G.touch && G.touch.on ? 90 : 220, g = new THREE.BufferGeometry(); { /* 破掉的小薄片：中間實、邊緣參差不齊而且漸漸淡掉，不是一塊平的四邊形 */
    const X = [-0.5, -0.36, -0.27, -0.12, 0.02, 0.13, 0.3, 0.5, 0.33, 0.2, 0.07, -0.06, -0.2, -0.33], Y = [-0.03, 0.05, 0.03, 0.115, 0.06, 0.1, 0.035, 0.02, -0.03, -0.075, -0.035, -0.11, -0.05, -0.075], N = X.length, ps = [], cl = [], ix = [], bz = x => 0.09 * (1 - 4 * x * x);
    for (let i = 0; i < N; i++) { ps.push(X[i], Y[i], bz(X[i])); cl.push(1, 1, 1, i % 2 ? 0.1 : 0.3); } for (const x of [-0.24, 0.02, 0.24]) { ps.push(x, 0.005, bz(x) + 0.02); cl.push(1, 1, 1, 1); }
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = N + (X[i] < -0.11 ? 0 : X[i] < 0.14 ? 1 : 2), c = N + (X[j] < -0.11 ? 0 : X[j] < 0.14 ? 1 : 2); ix.push(i, a, j); if (a !== c) ix.push(j, a, c); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 4)); g.setIndex(ix); }
  const m = SHD.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }), n); m.name = 'bladeShards'; m.frustumCulled = false; m.renderOrder = 11; _sM.makeScale(0, 0, 0); for (let i = 0; i < n; i++) { m.setMatrixAt(i, _sM); m.setColorAt(i, _sc.setHex(0xffffff)); SHD.a.push(null); } m.visible = false; G.scene.add(m);
}
function shards(el, x, y, z, n, o) {
  if (!SHD.mesh) shardInit(); const st = STY[el]; o = o || {}; n = Math.round(n * (SHD.n < 100 ? 0.5 : 1)); const r = o.r || 0.3, pw = o.pow || 1;
  for (let k = 0; k < n; k++) { const i = SHD.i = (SHD.i + 1) % SHD.n, a = rnd(0, TW), e = rnd(-0.5, 1), s = rnd(2, 6.5) * pw, c = Math.sqrt(Math.max(0, 1 - e * e)), f = o.f, fs = f ? rnd(0.5, 5) * pw : 0;
    SHD.a[i] = { x: x + rnd(-r, r), y: y + rnd(-r, r), z: z + rnd(-r, r), vx: Math.cos(a) * c * s + (f ? f.x * fs : 0), vy: e * s + 1.2 * pw, vz: Math.sin(a) * c * s + (f ? f.z * fs : 0), t: 0, life: rnd(0.9, 2.0), g: st.g * 0.7, len: st.sz[0] * [0.7, 1.05, 1.5][(Math.random() * 3) | 0] * (o.sz || 1), wd: st.sz[1] * rnd(0.8, 1.3), rx: rnd(0, TW), ry: rnd(0, TW), rz: rnd(0, TW), w: rnd(-7, 7) };
    SHD.mesh.setColorAt(i, _sc.setHex(st.sh[(Math.random() * st.sh.length) | 0])); }
  SHD.mesh.instanceColor.needsUpdate = true; SHD.mesh.visible = true; SHD.live = 1;
}
function stepShards(dt) {
  if (!SHD.live) return; let any = 0; const M = SHD.mesh, dr = Math.exp(-4.6 * dt), cp = G.camera.position, pp = P(), tp3 = !FPV.active();
  for (let i = 0; i < SHD.n; i++) { const q = SHD.a[i]; if (!q) continue; q.t += dt; if (q.t >= q.life) { SHD.a[i] = null; M.setMatrixAt(i, _sM.makeScale(0, 0, 0)); continue; } any = 1;
    q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt * Math.min(1, q.t * 2); q.x += q.vx * dt + Math.sin(q.t * 5 + i) * 0.25 * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.w * dr * dt; q.rz += q.w * 0.6 * dt; const k = Math.min(1, q.t / 0.05) * (1 - smooth(0.6, 1, q.t / q.life)), L = q.len * k * smooth(0.5, 2.6, Math.hypot(q.x - cp.x, q.y - cp.y, q.z - cp.z)) * (tp3 && Math.abs(q.y - pp.y - 0.95) < 1.05 ? smooth(0.45, 1.15, Math.hypot(q.x - pp.x, q.z - pp.z)) : 1); /* 飄在主角身上的、飛到眼前的碎片縮小，不會有一大片貼在畫面上 */
    M.setMatrixAt(i, _sM.compose(_sp.set(q.x, q.y, q.z), _sq.setFromEuler(_se.set(q.rx, q.ry, q.rz)), _sS.set(Math.max(1e-4, L), Math.max(1e-4, L * q.wd), Math.max(1e-4, L)))); }
  M.instanceMatrix.needsUpdate = true; if (!any) { SHD.live = 0; M.visible = false; }
}
/* ---------- 火舌（火招和爆炸的火） ----------
   一片一片畫出來的火：黑墨的邊 → 深紅 → 橘 → 黃 → 根部最亮，尖端分岔、往上捲；燒完從尖端一絲一絲碎開，根部先淡掉。不是一團一團的光球。
   一個實例化的長條，每一片只在冒出來的那一刻寫一次資料，之後怎麼長、怎麼飄都在顯示卡上算。tone 1＝黑煙（同一種筆觸，墨灰色）。 */
const TG = { mesh: null, n: 0, i: 0, t: 0, end: 0, a: null, sm: [], fires: [] };
const TG_VS = 'attribute vec4 aP; attribute vec4 aV; attribute vec4 aD; attribute vec4 aW; attribute vec2 aU; uniform float uT; varying vec2 vUv; varying float vK; varying vec4 vW; varying float vA;\n' +
  'void main(){ float t = uT - aP.w, k = t / aV.w; vUv = vec2(uv.x * 2.0 - 1.0, uv.y); vK = k; vW = aW; vA = 0.0; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); return; }\n' +
  ' float g = 1.0 - pow(1.0 - min(1.0, k / 0.3), 3.0), len = aD.w * (0.28 + 0.72 * g), w = aW.x * (0.5 + 0.5 * g) * (1.0 - 0.2 * smoothstep(0.5, 1.0, k)), y = uv.y; vec3 up = vec3(0.0, 1.0, 0.0), cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);\n' +
  ' vec3 b = aP.xyz + aV.xyz * (1.0 - exp(-3.0 * t)) / 3.0, vd = normalize(cameraPosition - b); float sn = length(cross(aD.xyz, vd)), fl = (1.0 - smoothstep(0.15, 0.5, sn)) * 0.7, cv = aU.x * g * (0.6 + 0.8 * k);\n' + /* 正對著鏡頭的火舌會縮成一條縫：往畫面上方抬一點 */
  ' vec3 lt = cross(aD.xyz, up); float ll = length(lt); lt = ll > 0.05 ? lt / ll : rt; vec3 bd = up * cv + lt * len * (fract(aW.y * 7.0) - 0.5) * 1.15 * (0.5 + 0.8 * k); vec3 T = aD.xyz * len + cu * fl * len + bd * 2.0 * y, c = b + (aD.xyz + cu * fl) * len * y + bd * y * y, sd = cross(T, cameraPosition - c); float sl = length(sd); sd = sl > 1e-4 ? sd / sl : rt; float ds = distance(cameraPosition, c);\n' +
  ' vA = aU.y * smoothstep(1.0, 2.8, ds); gl_Position = projectionMatrix * viewMatrix * vec4(c + sd * vUv.x * w * min(1.0, 0.25 + ds / 3.2), 1.0); }'; /* 靠近鏡頭就變細、變淡，不會整片糊在畫面上 */
const TG_FS = 'uniform sampler2D tI; uniform float uL; varying vec2 vUv; varying float vK; varying vec4 vW; varying float vA;\n' +
  'float TI(float u, float v, float c){ vec3 q = texture2D(tI, vec2(u, v)).rgb; return c < 0.5 ? q.r : q.g; }\n' +
  'void main(){ if (vK < 0.0 || vK >= 1.0) discard; float s = vUv.x, y = vUv.y, k = vK, sd = vW.y, tone = vW.z, h = vW.w, al = vA, lit = uL;\n' +
  ' float h1 = fract(sd * 7.31), h2 = fract(sd * 13.7), sg = sd < 0.5 ? -1.0 : 1.0, cut = smoothstep(0.38, 1.0, k);\n' +
  ' float x = s - sin(y * 3.9 + sd * 6.28 - k * 3.0) * 0.30 * y - sin(y * 8.5 + sd * 19.0 - k * 5.0) * 0.07 * y;\n' +
  ' float st = TI(y * 0.42 + sd * 3.1 - k * 0.3, x * 0.9 + sd * 5.0, 0.0), pt = TI(y * 0.55 + sd * 2.3 - k * 0.55, x * 0.42 + sd * 1.7, 1.0);\n' +
  ' float t0 = y / 0.98, t1 = min(1.0, y / (0.46 + 0.26 * h1)), t2 = min(1.0, y / (0.62 + 0.22 * h2));\n' +
  ' float d0 = 0.92 * pow(t0 + 0.02, 0.5) * pow(max(0.0, 1.0 - t0), 0.95) - abs(x);\n' +
  ' float d1 = 0.60 * pow(t1 + 0.02, 0.5) * pow(max(0.0, 1.0 - t1), 0.8) - abs(x - sg * (0.12 + 0.62 * pow(y, 1.25))) - max(0.0, y - 0.46 - 0.26 * h1) * 4.0;\n' +
  ' float d2 = 0.50 * pow(t2 + 0.02, 0.5) * pow(max(0.0, 1.0 - t2), 0.8) - abs(x + sg * (0.10 + 0.46 * pow(y, 1.1))) - max(0.0, y - 0.62 - 0.22 * h2) * 4.0;\n' +
  ' float f = max(d0, max(d1, d2)) + (st - 0.5) * (0.05 + 0.12 * y);\n' +
  ' f -= cut * (0.06 + 0.62 * (1.0 - st)) * (0.55 + 0.75 * y);\n' +
  ' float n = f / 0.40 + h * 0.34 * (1.0 - smoothstep(0.0, 0.55, k)) - 0.09 * y - 0.12 * cut + (pt - 0.5) * 0.26 * smoothstep(0.02, 0.12, f);\n' +
  ' float z1 = smoothstep(0.04, 0.22, n), z2 = smoothstep(0.22, 0.48, n), z3 = smoothstep(0.44, 0.76, n), z4 = smoothstep(0.74, 1.05, n), ln = smoothstep(0.62, 0.95, st) * z1 * 0.35;\n' +
  ' float R = mix(mix(mix(mix(0.42 + 0.3 * cut, 0.78 + 0.18 * cut, z1), 0.98, z2), 1.0, z3), 1.0, z4), G = mix(mix(mix(mix(0.05 + 0.08 * cut, 0.11 + 0.16 * cut, z1), 0.34, z2), 0.70, z3), 0.95, z4), B = mix(mix(mix(mix(0.012, 0.02, z1), 0.03, z2), 0.12, z3), 0.62, z4);\n' +
  ' G += ln * 0.35 * z2; B += ln * 0.10 * z3;\n' +
  ' float v = 0.055 + 0.10 * z1 + 0.10 * z2 + 0.08 * z3; R = mix(R, v * 1.08 * lit, tone); G = mix(G, v * lit, tone); B = mix(B, v * 0.96 * lit, tone);\n' +
  ' float a = smoothstep(0.0, 0.24, f + (st - 0.5) * 0.10) * (0.42 + 0.58 * smoothstep(0.10, 0.55, n)) * smoothstep(0.0, 0.16 + 0.55 * cut, y + (st - 0.5) * 0.12) * (1.0 - 0.45 * smoothstep(0.55, 1.0, y)) * mix(0.9, 0.6, tone) * al;\n' +
  ' float gl = (1.0 - smoothstep(0.0, 0.16, -f)) * (1.0 - a) * 0.17 * (1.0 - cut) * (1.0 - tone) * smoothstep(0.0, 0.2, y) * smoothstep(1.0, 0.86, abs(s)) * smoothstep(1.0, 0.9, y) * al;\n' +
  ' R = R * a + gl; G = G * a + gl * 0.30; B = B * a + gl * 0.04;\n' +
  ' if (a + gl < 0.004) discard; gl_FragColor = vec4(R, G, B, a); }';
function tgInit() {
  if (TG.mesh) return; const N = TG.n = G.touch && G.touch.on ? 110 : 230, g = new THREE.InstancedBufferGeometry(), J = 8, pos = [], uv = [], idx = [];
  for (let j = 0; j <= J; j++) for (const x of [0, 1]) { pos.push(x - 0.5, j / J, 0); uv.push(x, j / J); } for (let j = 0; j < J; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); TG.a = {};
  for (const [k, c] of [['aP', 4], ['aV', 4], ['aD', 4], ['aW', 4], ['aU', 2]]) { const q = new THREE.InstancedBufferAttribute(new Float32Array(N * c), c); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); TG.a[k] = q; } for (let i = 0; i < N; i++) TG.a.aP.array[i * 4 + 3] = -99; g.instanceCount = N;
  const m = new THREE.ShaderMaterial({ uniforms: { tI: TI, uT: { value: 0 }, uL: { value: 1 } }, vertexShader: TG_VS, fragmentShader: TG_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.NormalBlending, side: THREE.DoubleSide, fog: false });
  TG.mesh = new THREE.Mesh(g, m); TG.mesh.name = 'bladeFlames'; TG.mesh.frustumCulled = false; TG.mesh.renderOrder = 10; TG.mesh.visible = false; G.scene.add(TG.mesh);
}
/* 一片火舌：根部 x y z、朝哪裡 dx dy dz、多長、多寬（半邊）、活多久（秒）；o：v 往哪飄、curl 尖端往上捲多少公尺、heat 0～1 一開始多亮、tone 1＝煙、a 透明度、delay */
function inFront(x, y, z, dx, dy, dz, len, w) { const C = G.camera, q = G.player; if (!C || !q || FPV.active()) return false; const cx = C.position.x - q.x, cy = C.position.y - q.y - 1, cz = C.position.z - q.z, L = Math.hypot(cx, cy, cz) || 1, l = Math.hypot(dx, dy, dz) || 1; if (L > 12) return false; for (let i = 0; i < 4; i++) { const k = len * (0.05 + i * 0.28) / l, X = x + dx * k - q.x, Y = y + dy * k - q.y - 1, Z = z + dz * k - q.z, al = (X * cx + Y * cy + Z * cz) / L; if (al < -0.1 || al > L) continue; if (Math.hypot(X - cx * al / L, (Y - cy * al / L) * 0.75, Z - cz * al / L) < (0.75 + w * 0.6) * (1 - 0.6 * al / L)) return true; } return false; }
function tongue(x, y, z, dx, dy, dz, len, w, life, o) {
  if (!FPV.active() && G.player) { const q = G.player, l = Math.hypot(dx, dy, dz) || 1, y0 = y - q.y; if (y0 > -0.6 && y0 < 2.6) for (const k of [0, 0.5, 1]) if (Math.hypot(x + dx / l * len * k - q.x, z + dz / l * len * k - q.z) < 0.95 + w * 0.5) return; if (inFront(x, y, z, dx, dy, dz, len, w)) return; } /* 第三人稱：主角身邊一公尺、鏡頭到主角中間都不放火 */
  if (!TG.mesh) tgInit(); o = o || {}; if (TG.t > TG.end) { TG.t = 0; TG.end = 0; for (let i = 0; i < TG.n; i++) TG.a.aP.array[i * 4 + 3] = -99; } /* 都燒完了：時鐘歸零，數字才不會越來越大 */
  const i = TG.i = (TG.i + 1) % TG.n, A = TG.a, l = Math.hypot(dx, dy, dz) || 1, v = o.v || [0, 0, 0], t0 = TG.t + (o.delay || 0);
  A.aP.array.set([x, y, z, t0], i * 4); A.aV.array.set([v[0], v[1], v[2], life], i * 4); A.aD.array.set([dx / l, dy / l, dz / l, len], i * 4); A.aW.array.set([w, Math.random(), o.tone || 0, o.heat === undefined ? 0.6 : o.heat], i * 4); A.aU.array.set([o.curl === undefined ? len * 0.25 : o.curl, o.a === undefined ? 1 : o.a], i * 2);
  for (const k in A) A[k].needsUpdate = true; TG.end = Math.max(TG.end, t0 + life); TG.mesh.visible = true; TG.cnt = (TG.cnt || 0) + 1;
}
BX.tongue = tongue; BX.TG = TG;
/* 地上燒著的一小簇火：每隔一下冒一片新的火舌，越燒越小 */
function groundFire(x, z, dur, size, y) { if (TG.fires.length > 14) TG.fires.shift(); TG.fires.push({ x, y: y === undefined ? gyAt(x, z) : y, z, t: 0, dur, s: size, nx: 0 }); }
function stepTongues(dt) {
  for (let i = TG.fires.length - 1; i >= 0; i--) { const q = TG.fires[i]; q.t += dt; if (q.t >= q.dur) { TG.fires.splice(i, 1); continue; } if ((q.nx -= dt) > 0) continue; q.nx = rnd(0.05, 0.1); const s = q.s * (1 - 0.65 * q.t / q.dur), a = rnd(0, TW), r = rnd(0, 0.28) * q.s; tongue(q.x + Math.cos(a) * r, q.y + 0.02, q.z + Math.sin(a) * r, rnd(-0.18, 0.18), 1, rnd(-0.18, 0.18), s * rnd(0.5, 1.45), s * rnd(0.24, 0.42), rnd(0.32, 0.6), { v: [0, 0.35, 0], curl: 0.1, heat: 0.5 }); }
  if (!TG.mesh || !TG.mesh.visible) return; TG.t += dt; const u = TG.mesh.material.uniforms; u.uT.value = TG.t; u.uL.value = 0.3 + 0.7 * (VF() ? VF().lit : 1); if (TG.t > TG.end && !TG.fires.length) TG.mesh.visible = false;
}
/* 炸開的火：地上一圈往外竄的火舌、中間一叢往上衝的、頂端幾片大的；接著碎火往上飄、墨色的煙從後面捲起來。
   half：只往鏡頭前面那半邊噴（第一人稱炸在眼前，火不會噴到臉上）；sky：在半空中，往四面八方炸 */
function fireBurst(x, y, z, k, o) {
  o = o || {}; const ya = o.ya || 0, H = o.half, sky = o.sky, lite = TG.n && TG.n < 150 || (G.touch && G.touch.on) ? 0.42 : 0.62, N = n => Math.max(3, Math.round(n * lite)), an = (i, n) => H ? ya + ((i + rnd(0.15, 0.85)) / n * 2 - 1) * 1.75 : (i + rnd(-0.32, 0.32)) / n * TW;
  const one = (a, e, r0, y0, len, w, life, sp, q) => { const c = Math.cos(e), s = Math.sin(e), sx = Math.sin(a), cx = Math.cos(a); tongue(x + sx * r0, y + y0, z + cx * r0, sx * c, s, cx * c, len * k, w * k, life, Object.assign({ v: [sx * c * sp * k, s * sp * k, cx * c * sp * k] }, q)); };
  { const V = VF(); for (let i = 0, n = N(7); i < n; i++) { const a = an(i, n), r = rnd(0.3, 1.6) * k; V.puff('smoke', { x: x + Math.sin(a) * r, y: y + rnd(0.8, 2.2) * k, z: z + Math.cos(a) * r, vx: Math.sin(a) * 0.8, vy: rnd(1.6, 3), vz: Math.cos(a) * 0.8, drag: 0.8, buoy: 0.5, life: rnd(1.1, 2), s0: 0.9 * k, s1: rnd(2.4, 3.8) * k, a0: 0.4, a1: 0, c0: 0x15120f, c1: 0x4a443e, delay: rnd(0.18, 0.42), fadeIn: 0.2 }); } }
  const lr = () => { const q = Math.random(); return 0.66 + 0.5 * q * q; }; /* 有長有短：多數短、幾片特別長 */
  if (sky) for (let i = 0, n = N(24); i < n; i++) { const e = Math.asin(1 - 2 * (i + 0.5) / n); one(i * 2.4 + rnd(-0.2, 0.2), e, 0.4 * k, 0, 3.4 * lr(), rnd(0.7, 1.1), rnd(0.45, 0.8), rnd(4, 7), { heat: rnd(0.5, 1), curl: rnd(0.3, 1.2) * k }); }
  else {
    for (let i = 0, n = N(13); i < n; i++) one(an(i, n), rnd(0.15, 0.5), rnd(0.5, 1.1) * k, 0.1, 2.5 * lr(), rnd(0.6, 0.95), rnd(0.42, 0.7), rnd(5, 8.5), { heat: rnd(0.4, 0.9), curl: rnd(1.0, 2.1) * k });
    for (let i = 0, n = N(11); i < n; i++) one(an(i, n), rnd(0.6, 1.1), rnd(0.2, 0.9) * k, 0.1, 3.3 * lr(), rnd(0.8, 1.3), rnd(0.5, 0.8), rnd(2.5, 5.5), { heat: rnd(0.6, 1), curl: rnd(0.5, 1.4) * k, delay: rnd(0, 0.07) });
    for (let i = 0, n = N(7); i < n; i++) one(an(i, n), rnd(1.15, 1.5), rnd(0, 0.7) * k, 0.05, 3.9 * lr(), rnd(1.0, 1.55), rnd(0.55, 0.95), rnd(1.5, 4), { heat: 1, curl: 0.2, delay: rnd(0, 0.1) });
    for (let i = 0, n = N(12); i < n; i++) one(an(i, n), rnd(1.2, 1.55), rnd(0.6, 2.6) * k, 0, rnd(0.9, 1.7), rnd(0.42, 0.7), rnd(0.4, 0.75), rnd(1, 3), { heat: rnd(0.5, 0.9), curl: 0.2, delay: rnd(0.02, 0.2) }); /* 根部一叢矮的，把空隙補滿 */
  }
  for (let i = 0, n = N(12); i < n; i++) one(an(i, n), rnd(0.7, 1.4), rnd(0.8, 3) * k, rnd(0.8, 2.8) * k, rnd(0.6, 1.2), rnd(0.16, 0.28), rnd(0.45, 0.8), rnd(3, 6), { heat: 0.4, delay: rnd(0.16, 0.42) }); /* 被扯下來的碎火 */
}
/* 刀光照在地上的顏色（貼地的柔光，最多同時 4 片） */
const GL = []; function glowUnder(q, a) {
  if (q.gl === undefined) { q.gl = null; for (let i = 0; i < 4; i++) { if (!GL[i]) { const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 } }, vertexShader: VS, fragmentShader: SPOT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false }), me = GL[i] = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); me.rotation.x = -PI / 2; me.renderOrder = 9; me.visible = false; G.scene.add(me); } if (!GL[i].visible) { q.gl = GL[i]; q.gl.visible = true; RAW(q.gl.material.uniforms.uC.value, STY[q.el].c); break; } } }
  if (!q.gl) return; const nt = 1 - sat(((VF() ? VF().lit : 1) - 0.22) / 0.78), w = q.R * 2.6 + 1.5; q.gl.position.set(q.pos.x, gyAt(q.pos.x, q.pos.z, q.pos.y) + 0.035, q.pos.z); q.gl.scale.set(w, w, 1); q.gl.material.uniforms.uA.value = a * (0.22 + 0.5 * nt);
}
function glowOff(q) { if (q.gl) { q.gl.visible = false; q.gl = undefined; } }
const WAVE_FS = 'uniform sampler2D tI; uniform float uA; uniform float uT; uniform float uL; varying vec2 vUv;\n' + NOISE +
  'void main(){ float y = vUv.y, x = vUv.x; vec3 deep = vec3(0.03, 0.2, 0.5), mid = vec3(0.14, 0.55, 1.0), foam = vec3(0.93, 0.98, 1.0);\n' +
  ' float n = n2(vec2(x * 14.0 - uT * 1.5, y * 6.0 - uT * 3.0)); vec3 pt = texture2D(tI, vec2(x * 2.2 + sin(y * 3.0) * 0.12, y * 1.1 - uT * 0.8)).rgb; float tn = clamp(pt.g * 0.6 + y * 0.5, 0.0, 1.0); vec3 col = mix(deep, mid, smoothstep(0.28, 0.36, tn)); col = mix(col, vec3(0.5, 0.82, 1.0), smoothstep(0.74, 0.8, tn));\n' +
  ' float lines = smoothstep(0.8, 1.0, sin((y * 17.0 - uT * 8.0) + sin(x * 23.0 + uT) * 1.3) * 0.5 + 0.5) * smoothstep(0.2, 0.9, y);\n' +
  ' float crest = smoothstep(0.76, 0.97, y + n * 0.12); col = mix(col, foam, clamp(lines * 0.35 + crest, 0.0, 1.0)); col = mix(col, vec3(0.02, 0.07, 0.2), pt.b * 0.85 * (1.0 - crest));\n' +
  ' float side = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x); float a = uA * side * (0.82 + 0.18 * crest) * smoothstep(1.04, 0.94, y + n * 0.05 + (1.0 - pt.r) * 0.09);\n' +
  ' gl_FragColor = vec4(col * uL, a); }';
/* 大浪的畫法：順著水流的筆觸、幾塊分明的深淺、浪頭的白沫用黑線勾邊，白沫的尖端一爪一爪往前伸 */
const WALL_FS = 'uniform sampler2D tI; uniform sampler2D tS; uniform float uA; uniform float uT; uniform float uL; varying vec2 vUv;\n' + NOISE +
  'void main(){ float x = vUv.x, y = vUv.y, s = x * 2.0 - 1.0; float n = n2(vec2(x * 9.0, y * 3.0 - uT * 2.2)), cl = n2(vec2(x * 34.0 + sin(y * 9.0) * 0.6, uT * 1.1)), cb = n2(vec2(x * 8.0 + 3.0, uT * 0.8)), lo = n2(vec2(x * 30.0 + uT * 2.0, y * 24.0 + uT * 5.0));\n' +
  ' float xs = x + 0.1 * y * y + sin(y * 4.0 + x * 5.0) * 0.012; vec3 pt = texture2D(tI, vec2(xs * 1.15, y * 0.8 - uT * 0.55)).rgb; vec3 st = texture2D(tS, vec2(y * 0.5 - uT * 0.5 + xs * 0.5, fract(xs * 5.0) * 0.9 + 0.05)).rgb;\n' +
  ' float tn = y * 0.95 + pt.g * 0.26 + (n - 0.5) * 0.2; vec3 col = mix(vec3(0.015, 0.07, 0.26), vec3(0.03, 0.22, 0.62), smoothstep(0.16, 0.22, tn)); col = mix(col, vec3(0.08, 0.44, 0.92), smoothstep(0.4, 0.46, tn)); col = mix(col, vec3(0.36, 0.74, 1.0), smoothstep(0.66, 0.71, tn));\n' +
  ' col = mix(col, vec3(0.84, 0.95, 1.0), st.r * 0.6 * smoothstep(0.08, 0.3, y)); col = mix(col, vec3(0.01, 0.03, 0.12), clamp(pt.b * 0.6 + st.b * 0.5, 0.0, 1.0) * smoothstep(0.02, 0.2, y));\n' +
  ' float cw = abs(fract(x * 13.0 + sin(x * 9.0) * 0.7 + uT * 0.12) * 2.0 - 1.0), tip = 0.99 - 0.3 * smoothstep(0.18, 1.0, cw) - cl * 0.06;\n' +
  ' float e = y - (0.63 - cb * 0.12 - 0.11 * pow(abs(sin(x * 29.0 + sin(x * 13.0))), 0.7) - cl * 0.03), fo = smoothstep(0.0, 0.016, e), ol = max(smoothstep(-0.03, -0.008, e) * (1.0 - fo), smoothstep(tip - 0.06, tip - 0.035, y)), ft = smoothstep(0.1, 0.05, y - lo * 0.07);\n' +
  ' vec3 fm = mix(vec3(0.98, 1.0, 1.0), vec3(0.6, 0.82, 0.98), smoothstep(0.52, 0.6, n2(vec2(x * 24.0, y * 9.0 - uT * 3.0)))); col = mix(col, fm, max(fo, ft)); col = mix(col, vec3(0.01, 0.05, 0.16), ol);\n' +
  ' float side = smoothstep(1.0, 0.9, abs(s) + (lo - 0.5) * 0.12), a = uA * smoothstep(tip, tip - 0.02, y) * side * 0.96 * smoothstep(0.0, 0.05, y - lo * 0.05 + 0.02); if (a < 0.06) discard;\n' +
  ' gl_FragColor = vec4(col * uL, a); }';
const TORN_VS = 'uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec3 p = position; float h = uv.y; p.x += sin(h * 5.0 + uT * 2.3) * 0.55 * h; p.z += cos(h * 4.2 + uT * 1.9) * 0.55 * h; vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }';
const TORN2_FS = 'uniform vec3 uC; uniform float uA; uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vV;\n' + NOISE +
  'void main(){ float x = vUv.x, y = vUv.y; float s = sin(x * 6.2832 * 2.0 + y * 14.0 - uT * 7.0) * 0.5 + 0.5; float n = n2(vec2(x * 10.0 + y * 6.0 - uT * 3.0, y * 7.0 - uT * 2.5)), m = n2(vec2(x * 23.0 - uT * 5.0, y * 15.0));\n' +
  ' float streak = smoothstep(0.55, 0.95, s * 0.7 + n * 0.5), fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);\n' +
  ' float a = uA * (0.05 + 0.5 * streak + 0.4 * fr * n) * smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.68, y + m * 0.12);\n' +
  ' gl_FragColor = vec4(mix(uC * 0.8, vec3(0.9, 1.0, 0.94), streak * 0.65), clamp(a, 0.0, 0.85)); }';
const DOME_VS = 'varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); vUv = uv; gl_Position = projectionMatrix * mv; }';
const DOME_FS = 'uniform sampler2D tI; uniform vec3 uC; uniform float uA; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec2 vUv;\n' + NOISE +
  'void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.0); float n = n2(vec2(vUv.x * 24.0 + uT * 0.7, vUv.y * 9.0 - uT * 1.6));\n' +
  ' vec3 pt = texture2D(tI, vec2(vUv.x * 3.0 + uT * 0.16, vUv.y * 3.4 + sin(vUv.x * 12.0 + uT) * 0.05)).rgb; float lw = smoothstep(0.75, 0.15, vUv.y), md = smoothstep(0.25, 1.0, pt.g * 0.8 + f * 0.4) * lw, ik = pt.b * (0.2 + 0.5 * f) * lw;\n' +
  ' vec3 col = mix(uC, vec3(0.95, 0.93, 1.0), clamp(pt.g * 0.8 + f * 0.3, 0.0, 1.0)); col = mix(col, vec3(0.09, 0.05, 0.2), ik); gl_FragColor = vec4(col, clamp(uA * (f * 0.5 + md * 0.8 + ik * 0.8 + n * 0.12 * lw) * smoothstep(0.0, 0.12, vUv.y), 0.0, 0.9)); }';
const RINGW_FS = WAVE_FS.split('float y = vUv.y, x = vUv.x;').join('float y = vUv.y, x = abs(fract(vUv.x) * 2.0 - 1.0);').split('float side = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);').join('float side = 1.0;');
function ringWallGeo() { // 圓筒狀的一圈水（半徑 1、高 1），越上面越往外捲，uv.x 繞一圈、uv.y 下→上
  if (GEO.rw) return GEO.rw; const N = 72, R = 6, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const a = i / N * TW; for (let j = 0; j <= R; j++) { const v = j / R, r = 1 + 0.16 * v * v - 0.03 * Math.sin(v * PI); pos.push(Math.cos(a) * r, v * (1 - 0.12 * v * v), Math.sin(a) * r); uv.push(i / N * 3, v); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + R + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return (GEO.rw = g);
}
function shaderMat(fs, vs, uni, add) { uni.tS = TS; uni.tI = TI; return new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs || VS, fragmentShader: fs, transparent: true, depthWrite: false, premultipliedAlpha: fs === TWIST_FS, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, fog: false }); }

/* ---------- 幾何 ---------- */
const GEO = {};
/* 劍氣的弧形：在 xz 平面上（往 +z 飛、弧的兩端往後彎），中間粗兩端尖；再加一條跟它垂直的光帶，從哪個角度看都有厚度 */
function crescentGeo(R, span, w, h) {
  const key = 'c' + R + '|' + span + '|' + w + '|' + h; if (GEO[key]) return GEO[key];
  const N = 40, half = span * DEG / 2, pos = [], uv = [], idx = [];
  const add = (fn) => { const b = pos.length / 3; for (let i = 0; i <= N; i++) { const s = i / N * 2 - 1, a = s * half, th = Math.pow(Math.max(0, 1 - s * s), 0.7); for (let j = 0; j <= 1; j++) { const p = fn(a, th, j); pos.push(p[0], p[1], p[2]); uv.push(i / N, j); } }
    for (let i = 0; i < N; i++) { const a = b + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } };
  add((a, th, j) => { const r = R + (j - 0.5) * w * th; return [Math.sin(a) * r, 0, Math.cos(a) * r - R]; });                         // 平面的弧
  add((a, th, j) => { const r = R - w * 0.08; return [Math.sin(a) * r, (j - 0.5) * h * th, Math.cos(a) * r - R]; });                  // 垂直的光帶
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
  return (GEO[key] = g);
}
function ringGeo(wr) { // 平的圓環（半徑 1，寬 wr），uv.y＝內→外
  const key = 'r' + wr; if (GEO[key]) return GEO[key]; const N = 72, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const a = i / N * TW; for (let j = 0; j <= 1; j++) { const r = 1 - wr + wr * j; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); uv.push(i / N, j); } }
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return (GEO[key] = g);
}
/* 龍捲風的弧線：34 筆，越高越寬越開；每一筆自己的轉速、起點、明暗（亮的、濃的、墨色的混在一起） */
function twistGeo() {
  if (GEO.tw) return GEO.tw; const S0 = 34, N = 16, pos = [], uv = [], ap = [], idx = [];
  for (let i = 0; i < S0; i++) { const t = Math.pow((i + 0.5) / S0, 0.9), y0 = 0.15 + t * 8.6, r0 = 0.45 + 3.5 * Math.pow(t, 1.2) * rnd(0.82, 1.12), len = rnd(1.7, 4.4), bw = (0.55 + 0.95 * t) * rnd(0.7, 1.25) / 0.70, rise = rnd(0.1, 0.8), sp = rnd(5, 11) * (1.25 - 0.5 * t), ph = rnd(0, TW), tone = i % 4 === 3 ? 2 : i % 3 === 0 ? 0 : 1, b = pos.length / 3;
    for (let k = 0; k <= N; k++) { const s = k / N, a = -s * len, th = Math.pow(Math.max(0, 1 - Math.pow(s * 2 - 1, 2)), 0.5); for (let j = 0; j <= 1; j++) { const q = (j - 0.6) * bw * th, r = r0 + q * 0.5; pos.push(Math.cos(a) * r, y0 - s * rise - q * 0.86, Math.sin(a) * r); uv.push(s, j); ap.push(sp, ph, tone); } }
    for (let k = 0; k < N; k++) { const a = b + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aP', new THREE.Float32BufferAttribute(ap, 3)); g.setIndex(idx); return (GEO.tw = g);
}
const TWIST_VS = 'attribute vec3 aP; uniform float uT; varying vec2 vUv; varying float vT; void main(){ vUv = uv; vT = aP.z; float a = uT * aP.x + aP.y, c = cos(a), s = sin(a); vec3 p = position; p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c); float h = p.y / 9.0; p.x += sin(h * 5.0 + uT * 2.3) * 0.5 * h; p.z += cos(h * 4.2 + uT * 1.9) * 0.5 * h; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }';
const TWIST_FS = 'uniform sampler2D tS; uniform sampler2D tI; uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; uniform float uA; uniform float uD; varying vec2 vUv; varying float vT;\n' +
  'void main(){ float y = (vUv.y - 0.06) / 0.70, yc = clamp(y, 0.0, 1.0); vec3 s = texture2D(tS, vec2(vUv.x, yc)).rgb * step(0.0, y) * step(y, 1.0); float ds = texture2D(tI, vec2(vUv.x * 1.3, yc * 0.9)).r * 0.72 + yc * 0.28, cut = smoothstep(uD - 0.1, uD + 0.08, ds), body = s.g * cut, core = s.r * cut, ik = s.b * cut;\n' +
  ' float br = 1.0 - clamp(vT, 0.0, 1.0), dk = clamp(vT - 1.0, 0.0, 1.0); vec3 col = mix(uC * (0.35 + 0.65 * yc), uK, clamp(core * 1.1 + br * 0.4 * yc, 0.0, 1.0)); col = mix(col, uN, max(dk * (1.0 - core * 0.35), ik * 0.85 * (1.0 - core)));\n' +
  ' float h = (vUv.y - 0.64) / 0.18, halo = exp(-h * h) * 0.25 * (1.0 - dk) * sin(3.14159 * vUv.x) * (1.0 - clamp(uD, 0.0, 1.0)) * smoothstep(1.0, 0.9, vUv.y), a = clamp(max(body, ik * 0.8), 0.0, 1.0) * uA * 0.94; gl_FragColor = vec4(col * a + uC * halo * uA, a); }';
/* 大浪：中間高兩邊低，後面是緩緩往上的浪背，頂端往前捲下來；浪頭高高低低，不是一條平線 */
function wallGeo(W, H) {
  const key = 'W' + W + '|' + H; if (GEO[key]) return GEO[key]; const NI = 72, NJ = 30, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NI; i++) { const s = i / NI * 2 - 1, ed = Math.pow(sat((1 - Math.abs(s)) / 0.22), 0.6), h = H * (0.2 + 0.8 * smooth(-0.95, 0.22, s)) * (1 - 0.66 * smooth(0.34, 0.86, s)) * (0.04 + 0.96 * ed) * (1 + 0.05 * Math.sin(s * 11 + 1)), wp = smooth(-0.75, 0.15, s) * (1 - 0.5 * smooth(0.5, 0.9, s)), bk = -s * s * 2.2, r = 0.27 * h * (0.35 + 0.65 * wp);
    for (let j = 0; j <= NJ; j++) { const v = j / NJ; let y, z, x = 0; if (v < 0.56) { const t = v / 0.56; y = 0.94 * h * Math.sin(t * PI / 2); z = -0.55 * h * Math.pow(1 - t, 1.3); x = 0.3 * h * wp * t * t; } else { const a = (v - 0.56) / 0.44 * PI * 0.92; y = 0.94 * h + r * (Math.cos(a) - 1) + r * 0.25 * Math.sin(a); z = r * 0.8 * Math.sin(a * 0.6); x = 0.3 * h * wp + r * 1.75 * wp * Math.sin(a * 0.62); } pos.push(s * W / 2 + x, y, z + bk); uv.push(i / NI, v); } }
  for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const a = i * (NJ + 1) + j, b = a + NJ + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return (GEO[key] = g);
}
function waveGeo(W, H) { // 浪牆：寬 W、高 H，頂端往前捲，兩側往後
  const key = 'w' + W + '|' + H; if (GEO[key]) return GEO[key]; const NI = 28, NJ = 12, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NI; i++) for (let j = 0; j <= NJ; j++) { const x = (i / NI - 0.5) * W, v = j / NJ, y = v * H, z = 0.32 * H * Math.sin(v * v * PI * 0.62) - Math.pow(x / (W / 2), 2) * 1.6 - (v > 0.85 ? (v - 0.85) * H * 0.4 : 0); pos.push(x, y, z); uv.push(i / NI, v); }
  for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const a = i * (NJ + 1) + j, b = a + NJ + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return (GEO[key] = g);
}
const BOLT_VS = 'varying vec2 vUv; varying float vN; void main(){ vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = smoothstep(2.4, 6.6, -v.z); gl_Position = projectionMatrix * v; }';
const BOLT_FS = 'varying float vN; uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; uniform float uA; uniform float uD; uniform float uH; varying vec2 vUv;\n' + NOISE +
  'void main(){ float d = abs(vUv.y - 0.5) * 2.0, j = n2(vec2(vUv.x * 46.0 + uH * 31.0, uH * 17.0)) * 0.1, px = 0.0;\n#if __VERSION__ >= 300\n px = min(0.5, fwidth(vUv.y) * 1.4);\n#endif\n float core = smoothstep(0.24 + j + px, 0.14 + j - px, d), body = smoothstep(0.43 + j + px * 1.2, 0.37 + j - px * 0.6, d), ink = smoothstep(0.56 + j, 0.5 + j, d) * (1.0 - body) * smoothstep(0.17, 0.07, px);\n' +
  ' float cut = smoothstep(uD - 0.06, uD + 0.06, n2(vec2(vUv.x * 13.0, uH * 23.0)) * 0.7 + (1.0 - d) * 0.3), a = clamp(max(body, ink * 0.8), 0.0, 1.0) * cut * uA; vec3 col = mix(mix(uC, uN, ink), uK, core); gl_FragColor = vec4(col * a + uC * (1.0 - d) * (1.0 - d) * 0.5 * uA * cut * (1.0 - a), a) * vN; }';
function boltGeo(L) { const pos = [], uv = [], idx = []; for (const o of L) boltAdd(pos, uv, idx, o.pts, o.w, o.tip, o.u0 || 0); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; }
function boltAdd(pos, uv, idx, pts, w, tip, u0) { const v0 = pos.length / 3, wk = Array.from({ length: Math.ceil(pts.length / 3) + 2 }, () => 0.4 + 0.85 * Math.random() * Math.random() + 0.15 * Math.random()); // 一道雷（折線）：面向鏡頭的一條光帶，寬 w 是亮的部分；tip＝尾端收尖
  const n = pts.length, cam = G.camera ? G.camera.position : new V3(), W = w * 2.4, A = new V3(), B = new V3(), C = new V3(), D = new V3(), Q = new V3();
  for (let i = 0; i < n; i++) { const p = pts[i]; A.subVectors(p, pts[Math.max(0, i - 1)]); if (i === 0) A.subVectors(pts[1], p); B.subVectors(pts[Math.min(n - 1, i + 1)], p); if (i === n - 1) B.copy(A); A.normalize(); B.normalize(); C.subVectors(cam, p).normalize(); D.copy(A).add(B); if (D.lengthSq() < 0.01) D.copy(B); D.normalize(); Q.crossVectors(D, C); if (Q.lengthSq() < 1e-4) Q.set(1, 0, 0); Q.normalize();
    const t = i / (n - 1), k = (tip === 2 ? Math.max(0.05, Math.min(1, t * 5, (1 - t) * 5)) : tip ? Math.max(0.04, 1 - t) : 1 - 0.5 * t) * lerp(wk[Math.floor(i / 3)], wk[Math.floor(i / 3) + 1], (i % 3) / 3) * Math.min(1.2, 1 / Math.max(0.6, D.dot(B))) * Math.min(1, 0.06 + cam.distanceTo(p) / 11); /* 粗細不一才像閃電；靠近鏡頭就變細，不會擋住畫面 */ for (let j = 0; j <= 1; j++) { const s = (j - 0.5) * W * k; pos.push(p.x + Q.x * s, p.y + Q.y * s, p.z + Q.z * s); uv.push(u0 + t * (1 - u0), j); } }
  for (let i = 0; i < n - 1; i++) { const a = v0 + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
}
const BAMP = [0.32, 0.5, 0.9, 1.25, 1.45, 1.45, 1.2], bk = () => (Math.random() < 0.5 ? -1 : 1) * (0.3 + 0.7 * Math.random());
function boltPts(a, b, lv, amp) { // 中點位移：越細越亂
  let pts = [a.clone(), b.clone()];
  for (let l = 0; l < lv; l++) { const out = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1], m = p.clone().add(q).multiplyScalar(0.5), d = p.distanceTo(q); const am = amp * (lv > 3 ? BAMP[Math.min(6, l)] : 1); m.x += bk() * d * am * 0.85; m.y += rnd(-1, 1) * d * am * 0.5; m.z += bk() * d * am * 0.85; out.push(m, q); } pts = out; }
  { const o = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]; o.push(p.clone().lerp(pts[i - 1], 0.16), p.clone().lerp(pts[i + 1], 0.16)); } o.push(pts[pts.length - 1]); return o; } /* 每個折角切掉一點點：寬的光帶在折角才不會變成一塊一塊 */
}

/* ---------- 特效清單（每格更新，時間到就收掉） ---------- */
/* 每種特效畫面程式留一個看不見的小三角形一直畫著：最後一道劍氣結束、材質丟掉時，程式才不會被刪掉，下一刀不用重新編譯（內建顯卡每次會頓一下） */
const KEEP = new Set(); let KG = null;
function keep(m) {
  if (!m || !m.isShaderMaterial) return; const k = m.vertexShader + "\u0000" + m.fragmentShader + "\u0000" + m.side + (m.fog ? 1 : 0); if (KEEP.has(k)) return; KEEP.add(k);
  if (!KG) { KG = new THREE.BufferGeometry(); KG.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)); KG.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2)); KG.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); }
  const o = new THREE.Mesh(KG, m.clone()); o.frustumCulled = false; o.renderOrder = -99; o.name = "bladeKeep"; G.scene.add(o); /* 三個點疊在一起，畫不出任何像素 */
}
function addFx(o) { o.t = 0; if (o.mesh) { if (!o.mesh.parent) G.scene.add(o.mesh); o.mesh.traverse(q => keep(q.material)); } BX.fx.push(o); return o; }
function killFx(o) { if (o.mesh) { if (o.mesh.parent) o.mesh.parent.remove(o.mesh); o.mesh.traverse(q => { if (q.material && q.material.dispose && q.material !== SPK.mat) q.material.dispose(); if (q.geometry && q.ownGeo) q.geometry.dispose(); }); } if (o.end) o.end(); }
function stepFx(dt) {
  for (let i = BX.fx.length - 1; i >= 0; i--) { const o = BX.fx[i]; o.t += dt; const k = o.t / o.dur; let done = k >= 1; try { if (o.up && o.up(dt, Math.min(1, k)) === false) done = true; } catch (e) { done = true; report(e); } if (done) { killFx(o); BX.fx.splice(i, 1); } }
}
const gyAt = (x, z, y) => { const g = W.groundY(x, z, y); return g < 0.05 ? (W.onRoad && W.onRoad(x, z) ? 0.088 : 0.072) : g; };
function flash(x, y, z, I, d, dur) { const V = VF(); if (V && V.light) V.light(x, y, z, I, d, dur); }
function shake(v) { G.shake = Math.max(G.shake || 0, v); }
function report(e) { if (!BX.err) { BX.err = e; console.warn('bladefx', e); } }

/* ---------- 地上冒出來的岩石尖刺（一個 InstancedMesh） ---------- */
const SPK = { mesh: null, mat: null, list: [], n: 160, next: 0 };
function spikeInit() {
  if (SPK.mesh) return; const g = rockGeo();
  SPK.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: rockTex(), bumpMap: rockTex(), bumpScale: 0.05, roughness: 1, metalness: 0, envMapIntensity: 0.35 });
  const m = SPK.mesh = new THREE.InstancedMesh(g, SPK.mat, SPK.n); m.name = 'bladeSpikes'; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; const Z = new THREE.Matrix4().makeScale(0, 0, 0), C = new THREE.Color();
  for (let i = 0; i < SPK.n; i++) { m.setMatrixAt(i, Z); m.setColorAt(i, C.setHex(0x7a6c5c)); } G.scene.add(m);
  /* 岩刺腳下：地面裂開、變暗的一圈（不然岩刺像插在柏油上、浮著） */
  const bc = document.createElement('canvas'); bc.width = bc.height = 128; const bx = bc.getContext('2d'), gr = bx.createRadialGradient(64, 64, 6, 64, 64, 62); gr.addColorStop(0, 'rgba(22,17,12,0.88)'); gr.addColorStop(0.5, 'rgba(30,24,18,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); bx.fillStyle = gr; bx.fillRect(0, 0, 128, 128);
  bx.strokeStyle = 'rgba(12,9,6,0.75)'; bx.lineWidth = 2; for (let k = 0; k < 8; k++) { let a = k / 8 * 6.283 + Math.random() * 0.5, px = 64, py = 64; bx.beginPath(); bx.moveTo(px, py); for (let j = 0; j < 5; j++) { a += (Math.random() - 0.5) * 0.9; px += Math.cos(a) * 11; py += Math.sin(a) * 11; bx.lineTo(px, py); } bx.stroke(); }
  const bt = new THREE.CanvasTexture(bc); bt.encoding = THREE.sRGBEncoding; const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
  const bm = SPK.base = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SPK.n); bm.frustumCulled = false; bm.renderOrder = 1;
  for (let i = 0; i < SPK.n; i++) bm.setMatrixAt(i, Z); G.scene.add(bm);
}
function rockGeo() { // 三塊石頭：主石、左右各一塊比較矮的；每塊七個面，一層一層內縮，頂端是斜的斷面
  let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, pos = [], uv = [], col = [];
  const put = (p, u, v) => { pos.push(p[0], p[1], p[2]); uv.push(u, v); const k = 0.42 + 0.58 * Math.min(1, Math.max(0, p[1]) / 0.35); col.push(k, k, k); };
  const stone = (cx, cz, H, r0, lx, lz, K) => { const ys = [-0.12, 0.1, 0.3, 0.52, 0.74, 0.9], rr = [1.08, 1, 0.86, 0.64, 0.4, 0.2], ring = [], off = []; for (let i = 0; i < K; i++) off.push([(i + (R() - 0.5) * 0.5) / K * TW, 0.8 + R() * 0.4]);
    ys.forEach((y, j) => { const row = []; for (let i = 0; i < K; i++) { const a = off[i][0] + j * 0.06, r = r0 * rr[j] * off[i][1] * (0.86 + R() * 0.28), yy = y * H + (j > 0 ? (R() - 0.5) * 0.09 * H : 0) + (j === 5 ? Math.cos(a) * 0.09 * H : 0); row.push([cx + lx * y * H + Math.cos(a) * r, yy, cz + lz * y * H + Math.sin(a) * r]); } ring.push(row); });
    for (let j = 0; j < 5; j++) for (let i = 0; i < K; i++) { const n = (i + 1) % K, a = ring[j][i], b = ring[j][n], c = ring[j + 1][i], d = ring[j + 1][n], u0 = i * 0.34, u1 = u0 + 0.34, v0 = ys[j], v1 = ys[j + 1]; put(a, u0, v0); put(c, u0, v1); put(b, u1, v0); put(b, u1, v0); put(c, u0, v1); put(d, u1, v1); }
    const t = ring[5], m = [0, 0, 0]; t.forEach(q => { for (let k = 0; k < 3; k++) m[k] += q[k] / K; }); m[1] += 0.05 * H; for (let i = 0; i < K; i++) { const n = (i + 1) % K; put(t[i], i * 0.1, 0.92); put(m, 0.35, 1); put(t[n], i * 0.1 + 0.1, 0.92); } };
  stone(0, 0, 1, 0.38, 0.1, -0.05, 7); stone(0.3, 0.14, 0.52, 0.25, 0.42, 0.15, 6); stone(-0.24, -0.2, 0.34, 0.24, -0.35, -0.3, 6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; }
function rockTex() { // 岩石：灰褐色的顆粒和斑點、幾條裂縫、底部沾了土（貼圖的 v＝0 在底）
  if (SPK.tex) return SPK.tex; const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N), D = im.data;
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, sn = (u, v) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = h(i, j), b = h(i + 1, j), cc = h(i, j + 1), d = h(i + 1, j + 1), fx = f * f * (3 - 2 * f), fy = g * g * (3 - 2 * g); return a + (b - a) * fx + (cc - a) * fy + (a - b - cc + d) * fx * fy; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N * 8, v = j / N * 20, n = sn(u, v) * 0.5 + sn(u * 2.3, v * 2.3) * 0.3 + sn(u * 5.1, v * 5.1) * 0.2, w1 = Math.abs(sn(u * 1.1 + sn(u * 1.7, v * 1.3) * 1.6 + 3, v * 0.75 + sn(u * 0.9 + 5, v) * 1.2) - 0.5), cr = Math.min(1, 0.32 + w1 * 13 + (sn(u * 0.6 + 9, v * 0.8) > 0.6 ? 1 : 0)) * (0.84 + 0.16 * Math.min(1, Math.abs(Math.sin(v * 1.9 + u * 0.5 + sn(u * 0.8, v) * 4)) * 5)), sp = h(i, j) > 0.985 ? 1.22 : 1, dirt = Math.min(1, (N - j) / N / 0.22);
    let r = (66 + 104 * n) * cr * sp, g = (65 + 100 * n) * cr * sp, b = (64 + 96 * n) * cr * sp; r = r * dirt + 70 * (1 - dirt); g = g * dirt + 56 * (1 - dirt); b = b * dirt + 40 * (1 - dirt); const k = (j * N + i) * 4; D[k] = Math.min(255, r); D[k + 1] = Math.min(255, g); D[k + 2] = Math.min(255, b); D[k + 3] = 255; }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return (SPK.tex = t);
}
function spike(x, z, h, s, delay, life) {
  spikeInit(); const i = SPK.next = (SPK.next + 1) % SPK.n; SPK.list = SPK.list.filter(q => q.i !== i);
  const q = { i, x, z, y: gyAt(x, z), h, s, t: -(delay || 0), life: life || 1.6, q: new Q4().setFromEuler(new THREE.Euler(rnd(-0.35, 0.35), rnd(0, TW), rnd(-0.35, 0.35))) };
  SPK.mesh.setColorAt(i, new THREE.Color().setHSL(0.08 + rnd(-0.03, 0.03), rnd(0.02, 0.09), rnd(0.4, 0.62))); SPK.mesh.instanceColor.needsUpdate = true; SPK.list.push(q); return q;
}
const _sm = new THREE.Matrix4(), _sv = new V3(), _ss = new V3();
function stepSpikes(dt) {
  if (!SPK.mesh) return; const any = SPK.list.length > 0; SPK.mesh.visible = any; if (SPK.base) SPK.base.visible = any; if (!any) return; /* 沒有岩刺時不畫 */
  for (let k = SPK.list.length - 1; k >= 0; k--) { const q = SPK.list[k]; q.t += dt; let r = 0; if (q.t > 0) r = q.t < 0.12 ? easeOut(q.t / 0.12) : q.t < q.life ? 1 : 1 - (q.t - q.life) / 0.5;
    if (q.t > q.life + 0.5) { SPK.mesh.setMatrixAt(q.i, _sm.makeScale(0, 0, 0)); if (SPK.base) SPK.base.setMatrixAt(q.i, _sm); SPK.list.splice(k, 1); continue; }
    if (SPK.base) { const rb = q.air ? 0 : q.s * 2.8 * Math.min(1, r * 1.6); SPK.base.setMatrixAt(q.i, _sm.compose(_sv.set(q.x, q.y + 0.025, q.z), _bq.setFromAxisAngle(_sv2.set(0, 1, 0), q.i * 2.39), _ss.set(Math.max(0.001, rb), 1, Math.max(0.001, rb)))); }
    _sm.compose(_sv.set(q.x, q.y - 0.15 - (1 - r) * q.h * 0.3, q.z), q.q, _ss.set(q.s * Math.max(0.01, r), q.h * Math.max(0.01, r), q.s * Math.max(0.01, r))); SPK.mesh.setMatrixAt(q.i, _sm); }
  SPK.mesh.instanceMatrix.needsUpdate = true; if (SPK.base) SPK.base.instanceMatrix.needsUpdate = true;
}
const _bq = new THREE.Quaternion(), _sv2 = new THREE.Vector3();

/* ---------- 傷害 ---------- */
function npcR(n) { return n.und && n.und.big ? Math.max(1.3, n.und.rad || 0) : 0.45; } /* 觸手巨怪比其他大型怪物粗 */
function npcH(n) { const u = n.und; return u && u.big ? Math.max(1.7, u.beast && u.def && u.def.H && u.rig ? u.def.H * (u.rig.s || 1) / 2 : 0) : 0.95; } /* 身高的一半 */
/* 飛著的怪物：主角離牠的中心至少這麼遠（身體半徑＋大約一把刀；第一人稱再遠一點，整個上半身才看得到） */
const skyGap = n => npcR(n) + (n.und && n.und.big ? (FPV.active() ? 3.4 : 2.1) : 1.1);
/* 第三人稱停在哪裡：從背後看人和怪物不可以疊在一起，所以繞到牠的斜前方（左右挑沒有牆的那一邊），再低一點（SKY_LOW） */
const por = () => !!(G.camera && G.camera.aspect < 1), skyLow = () => FPV.active() ? 0 : por() ? 2.6 : 2.1; /* 停在牠的翅膀下面一點：從背後看主角後面是天空和房子，不會整個人貼在黑黑的翅膀上 */
function besideSky(n) {
  const p = P(), g = skyGap(n), a0 = Math.atan2(p.x - n.x, p.z - n.z), y = n.y + Math.min(npcH(n), 2.4) - 1; if (FPV.active()) return { x: n.x + Math.sin(a0) * g, z: n.z + Math.cos(a0) * g };
  const A = por() ? 0.62 : 0.95, s0 = Math.sin(a0 - G.cam.yaw - Math.PI) > 0.05 ? 1 : -1; for (const a of [A * s0, -A * s0, 0]) { const x = n.x + Math.sin(a0 + a) * g, z = n.z + Math.cos(a0 + a) * g, dx = x - p.x, dy = y - p.y, dz = z - p.z, l = Math.hypot(dx, dy, dz) || 1; if (!a || W.rayHit(p.x, p.y + 1, p.z, dx / l, dy / l, dz / l, l + 0.6, true) >= l + 0.5) return { x, z }; }
}
/* 飛著的怪物被砍到：往後退一點（0.28 秒），不會站在原地讓人疊上去 */
const SHV = BX.shv = new Map();
function shove(n, dx, dz) { if (!n.und || !n.und.big || n.y - P().y < 1.2 && !(n.und.alt > 1)) return; const L = Math.hypot(dx, dz) || 1; SHV.set(n, { x: dx / L, z: dz / L, t: 0 }); }
function stepShove(dt) { for (const [n, q] of SHV) { q.t += dt; if (q.t > 0.28 || n.removed || n.hp <= 0) { SHV.delete(n); continue; } const s = 4.6 * (1 - q.t / 0.28) * dt; if (!W.segHit(n.x, n.z, n.x + q.x * 2, n.z + q.z * 2) || n.y > 14) { n.x += q.x * s; n.z += q.z * s; } } }
/* 人在半空中、跟怪物差不多高的時候，不可以疊進牠的身體：慢慢推開 */
function keepOff(p, dt) { for (const n of G.npcs) { if (n.hp <= 0 || n.removed || !n.und || !n.und.big || n.y - W.groundY(n.x, n.z, n.y) < 1.2) continue; const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz), g = skyGap(n) * 0.92; if (d >= g || p.y + 1.9 < n.y - 0.3 || p.y > n.y + npcH(n) * 2 + 1.5) continue; const l = d > 0.05 ? d : 1, ux = d > 0.05 ? dx / l : -Math.sin(S.yaw), uz = d > 0.05 ? dz / l : -Math.cos(S.yaw), s = Math.min(g - d, dt * 14); if (W.rayHit(p.x, p.y + 1, p.z, ux, 0, uz, s + 0.5, true) < s + 0.5) continue; p.x += ux * s; p.z += uz * s; S.lx = p.x; S.lz = p.z; const m = S.mv, lp = m && m.leap; if (lp && lp.x0 !== undefined) { lp.x0 += ux * s; lp.z0 += uz * s; } } }
const spare = o => !!o && (!!o.real || !!(G.prey && G.prey.spare && G.prey.spare(o))); // 三元、韋辰、成蓉、王芳：日輪刀永遠打不到。正在打怪物：無關的路人、員警、車子不會被掃到（prey.js）
function hurtN(n, dmg, dx, dz, o) { // 打一個人／殭屍／怪物（照遊戲本來的受傷流程：E.hurtNPC，殭屍會轉到 undead.js）
  o = o || {}; if (n.hp <= 0 || n.removed || spare(n)) return false;
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  if (n.type !== 'giver' && o.toss !== 0 && !(n.und && n.und.big)) { const t = o.toss || 1; n.vx = dx * 4.5 * t; n.vz = dz * 4.5 * t; n.vy = (o.lift || 2.4) * t; n.air = true; n.y += 0.05; }
  const hp0 = n.hp; E.hurtNPC(n, dmg, 'player', 'blade', dx, dz);
  if (n.hp < hp0) { BX.stats.hitN++; BX.lastHit = { n, dmg: hp0 - Math.max(0, n.hp), raw: dmg, t: G.t, und: !!n.und, big: !!(n.und && n.und.big), el: o.el }; return true; } return false;
}
function hurtV(v, dmg, sx, sz, o) {
  o = o || {}; if (v.dead || v.removed || spare(v)) return false; const arm = v.spec.armor || 1, own = v.tow || v, hp0 = v.hp;
  E.damageVeh(v, dmg * 1.15 / arm, true); BX.stats.hitV++; BX.lastVeh = { v, dmg: dmg * 1.15 / arm, t: G.t, hp0 };
  if (v.hp <= 0 && !v.dead && !v.tow && arm === 1) { E.explode(v); if (A() && A().toss) A().toss(v, sx, sz, o.k || 0.8); }
  else if (!own.ai && own.driver !== 'player' && !v.spec.big && arm === 1 && !v.dead) { v.vdir = Math.atan2(v.x - sx, v.z - sz); v.speed = 5 * (o.k || 0.7); v.slideT = 0.5; }
  const V = VF(); if (V && V.puff) for (let i = 0; i < 6; i++) V.puff('spark', { x: v.x + rnd(-0.8, 0.8), y: v.y + 1 + rnd(-0.3, 0.5), z: v.z + rnd(-0.8, 0.8), vx: rnd(-5, 5), vy: rnd(1, 6), vz: rnd(-5, 5), life: rnd(0.15, 0.35), s0: 0.1, s1: 0.03, a0: 1, a1: 0, c0: 0xfff0c0, c1: 0xff9030, stretch: 1, drag: 1.5 });
  return true;
}
/* 遠處那一大群殭屍（horde.js）不在 G.npcs 裡：先叫掃到的那幾隻出來 */
const indoor = () => !!(G.loot && G.loot.inside && G.loot.inside());
const herd = (f, dx, dz, pow) => { if (!indoor() && G.horde && G.horde.list.length) G.horde.cut(f, dx, dz, pow); };
/* 範圍傷害：照導彈的算法（距離衰減 0.22＋0.78k、牆後面擋住、人飛起來、車爆炸翻起來），不傷到自己 */
function area(x, y, z, R, o) {
  o = o || {}; const D = o.D || BX.D; let hn = 0, hv = 0; BX.stats.area++;
  herd(a => Math.hypot(a.x - x, a.z - z) < R && Math.abs(a.y + 1 - y) < R && !W.segHit(x, z, a.x, a.z), 0, 0, 8);
  for (const n of G.npcs.slice()) {
    if (n.hp <= 0 || n.removed || (o.hits && o.hits.has(n)) || spare(n)) continue;
    const dx = n.x - x, dz = n.z - z, big = n.und && n.und.big ? n.und : null, top = big ? Math.max(npcH(n) * 2, big.def && big.def.H || 0) * 0.9 : 0, dy = big ? Math.max(n.y, Math.min(n.y + top, y)) - y : (n.y + 1) - y, d = big ? Math.hypot(Math.max(0, Math.hypot(dx, dz) - Math.max(1, big.rad || 0)), dy * 0.8) : Math.hypot(dx, dy * 0.8, dz); if (d > R) continue; /* 很高的怪物：用離身體最近的高度算（跟 arms.js 的 A.blast 一樣） */
    if (d > R * 0.35 && W.segHit(x, z, n.x, n.z)) continue;
    const k = 1 - d / R, dd = Math.hypot(dx, dz) + 0.15;
    if (n.type !== 'giver' && o.toss !== 0 && !(n.und && n.und.big)) { const t = o.toss || 1; n.vx = (dx / dd * (3 + 8 * k) + (o.px || 0)) * t; n.vz = (dz / dd * (3 + 8 * k) + (o.pz || 0)) * t; n.vy = ((o.lift || 3) + 6 * k) * t; n.air = true; n.y += 0.05; }
    const hp0 = n.hp; E.hurtNPC(n, D * (0.22 + 0.78 * k), 'player', 'blade', dx / dd, dz / dd); if (o.hits) o.hits.add(n); if (n.hp < hp0) { hn++; BX.stats.hitN++; BX.lastHit = { n, dmg: hp0 - Math.max(0, n.hp), raw: D * (0.22 + 0.78 * k), t: G.t, und: !!n.und, big: !!(n.und && n.und.big), el: o.el }; }
  }
  for (const v of G.vehicles.slice()) {
    if (v.dead || v.removed || (o.hits && o.hits.has(v)) || spare(v)) continue;
    const d0 = Math.max(0, U.dist(v.x, v.z, x, z) - v.spec.r * 0.9), dyv = Math.max(0, y - (v.y + 2.2)), d = Math.hypot(d0, dyv); if (d > R + 1) continue;
    const k = 1 - d / (R + 1), arm = v.spec.armor || 1; if (o.hits) o.hits.add(v);
    E.damageVeh(v, D * 1.15 * (0.28 + 0.72 * k) / arm, true); hv++; BX.stats.hitV++; BX.lastVeh = { v, dmg: D * 1.15 * (0.28 + 0.72 * k) / arm, t: G.t };
    const own = v.tow || v;
    if (v.hp <= 0 && !v.dead && !v.tow && k > 0.25 && arm === 1) { E.explode(v); if (A() && A().toss) A().toss(v, x, z, k); }
    else if (!own.ai && own.driver !== 'player' && !v.spec.big && arm === 1 && !v.dead) { v.vdir = Math.atan2(v.x - x, v.z - z); v.speed = 6 * k; v.slideT = 0.5; }
  }
  G.crime && G.crime(6, x, z, { loud: true, kind: 'boom' });
  E.panic(x, z, 45, null, 'gun');
  return { npcs: hn, vehs: hv };
}
BX.area = area;

/* ---------- 劍氣（會飛的光刃） ---------- */
const _f = new V3(), _l = new V3(), _u = new V3(), _m4 = new THREE.Matrix4();
const _lq2 = new V3(), _lq = new Q4(), _lx = new V3(1, 0, 0), _lx3 = new V3();
const FPT = 62; /* 第一人稱的月牙立起來幾度 */
function launch(o) { // 往上瞄的時候（S.pit）整道劍氣朝天上飛
  const p = P(), d = o.d, st = STY[d.el], yaw = (o.yaw !== undefined ? o.yaw : S.yaw) + (o.yawOff || 0) * DEG, pit = o.pit !== undefined ? o.pit : S.pit || 0, cpt = Math.cos(pit), f = new V3(Math.sin(yaw) * cpt, Math.sin(pit), Math.cos(yaw) * cpt);
  const nW = (o.n || new V3(0, 1, 0)).clone().applyAxisAngle(_xa, -pit * (S.mv && S.mv.def.up ? 0.3 : 1)).applyAxisAngle(new V3(0, 1, 0), S.yaw); let l = new V3().crossVectors(nW, f); if (l.lengthSq() < 0.05) l.set(Math.cos(yaw), 0, -Math.sin(yaw)); l.normalize(); if (o.roll) l.applyAxisAngle(f, o.roll * DEG);
  const u = new V3().crossVectors(f, l).normalize(), R = o.R || 2.2, span = o.span || 130, w = o.w || 0.38, h = o.h || w * 0.55;
  const side = !!o.yawOff, vw = o.vw || (0.75 + w * 1.5) * (side ? 0.72 : 1), big = !!(S.mv && S.mv.def.form), fp = FPV.active(), geo = slashGeo(por() && !fp ? +(R * 0.7).toFixed(2) : R, span, por() ? vw * 0.62 : vw, fp ? null : d.el), mesh = new THREE.Mesh(geo, brushMat(d.el, o)); mesh.frustumCulled = false; mesh.renderOrder = 10; void h; void st;
  mesh.quaternion.setFromRotationMatrix(_m4.makeBasis(l, u, f)); const fpq = fp ? mesh.quaternion.clone() : null, fps = u.y < 0 ? 1 : -1; mesh.quaternion.multiply(_lq.setFromAxisAngle(_lx, fps * (fp ? FPT : 27) * DEG)); /* 第一人稱是從正後方看：平躺的弧只看得到一條邊，像一道光束，所以把月牙立起來面向鏡頭 */
  const y0 = (o.y !== undefined ? o.y : 1.05), pos = new V3(p.x, p.y + y0, p.z).addScaledVector(f, o.fwd !== undefined ? o.fwd : 0.9);
  if (o.lat) pos.addScaledVector(new V3(f.z, 0, -f.x), o.lat);
  let low = 0.1; for (let i = 0; i <= 12; i++) { const s = i / 6 - 1, a = s * span * DEG / 2, r = R - 0.55 * vw * Math.pow(Math.max(0, 1 - s * s), 0.6); for (const rr of [R, r]) low = Math.max(low, 0.12 - _lq2.set(Math.sin(a) * rr, 0, Math.cos(a) * rr - R).applyQuaternion(mesh.quaternion).y); } /* 斜著砍的時候下端比中心低多少：插進地裡會被切成兩個尖角，所以畫的時候抬起來，打到誰不變 */
  const q = { low, y0, mesh, pos, f, l, u, R, span, w, h, d, el: d.el, speed: o.speed || 30, range: o.range || 32, dist: 0, hits: new Set(), dmg: o.dmg || BX.D, life: 0, onHit: o.onHit, onEnd: o.onEnd, trail: o.trail !== false, fpq, fps, grow: o.grow || 0.25, tag: o.tag || '', delay: o.delay || 0, ox: p.x, oz: p.z };
  mesh.position.copy(pos); G.scene.add(mesh); keep(mesh.material); BX.qi.push(q); BX.stats.qi++; BX.lastQi = q; q.side = side;
  if (!side) { dim(big ? 0.56 : 0.34, big ? 0.36 : 0.16, d.el); } /* 四周暗一下。揮過的地方那一筆是刀自己拉出來的（下面的「刀光」） */
  for (let i = 0, k = side ? 4 : big ? 20 : 12; i < k; i++) { const s = rnd(-1, 1) * R * 0.8; shards(d.el, pos.x + l.x * s, pos.y + l.y * s, pos.z + l.z * s, 1, { f, r: 0.25 }); }
  return q;
}
BX.launch = launch;
function stepQi(dt) {
  for (let i = BX.qi.length - 1; i >= 0; i--) {
    const q = BX.qi[i]; if (q.delay > 0) { q.delay -= dt; q.mesh.visible = false; continue; } q.mesh.visible = true;
    q.life += dt; const step = q.speed * dt, sc = 1 + q.grow * sat(q.dist / q.range), Lc = q.R * Math.sin(q.span * DEG / 2) * sc;
    let end = false, wallAt = -1;
    { const wd = W.rayHit(q.pos.x, q.pos.y, q.pos.z, q.f.x, q.f.y, q.f.z, step + 0.25, true); if (wd < step + 0.25) { wallAt = wd; end = true; } } // 撞牆
    const mv = wallAt >= 0 ? Math.max(0, wallAt - 0.1) : step, x0 = q.pos.x, z0 = q.pos.z; q.pos.addScaledVector(q.f, mv); q.dist += mv;
    const fh = Math.max(0.05, Math.hypot(q.f.x, q.f.z)), side = _l.set(q.f.z / fh, 0, -q.f.x / fh), latK = Math.abs(q.l.dot(side)), upv = _u.crossVectors(q.f, side), upK = Math.abs(q.l.dot(upv)), sky = q.f.y > 0.12, al3 = (dx, dy, dz) => dx * q.f.x + dy * q.f.y + dz * q.f.z, up3 = (dx, dy, dz) => dx * upv.x + dy * upv.y + dz * upv.z; /* side 左右、upv 跟飛行方向垂直往上（平飛時就是正上方） */
    herd(a => { const dx = a.x - q.pos.x, dz = a.z - q.pos.z, dy = a.y + 1 - q.pos.y, al = al3(dx, dy, dz); return al < 0.6 && al > -(mv + 0.7) && Math.abs(dx * side.x + dz * side.z) < Lc * latK + q.w * 0.5 + 0.55 && Math.abs(up3(dx, dy, dz)) < Lc * upK + q.h * 0.5 + 1.3; }, q.f.x, q.f.z);
    for (const n of G.npcs) { // 掃過這一段的人
      if (n.hp <= 0 || n.removed || q.hits.has(n)) continue; const dx = n.x - q.pos.x, dz = n.z - q.pos.z, rN = npcR(n), hN = npcH(n), dy = (n.y + hN) - q.pos.y; if (dx * dx + dz * dz > (Lc + 3 + rN) * (Lc + 3 + rN) + step * step * 4) continue;
      const along = al3(dx, sky ? dy : 0, dz), lat = dx * side.x + dz * side.z, cd = q.R * (1 - Math.cos(q.span * DEG / 2)) * sc * Math.min(1, (lat * lat) / (Lc * Lc + 1e-6));
      const rA = sky ? Math.max(rN, hN * q.f.y) : 0; if (along > 0.6 + rA || along < -(mv + 0.6 + cd + rA)) continue; /* 往上飛：身體有高度，前後也要算 */
      if (Math.abs(lat) > Lc * latK + q.w * 0.5 + rN + 0.2) continue;
      if (Math.abs(up3(sky ? dx : 0, dy, sky ? dz : 0)) > Lc * upK + q.h * 0.5 + hN * Math.max(0.35, upv.y) + rN * (1 - upv.y) + 0.35) continue;
      q.hits.add(n); hurtN(n, q.dmg, q.f.x, q.f.z, { el: q.el, toss: 0.8 }); { const hy = n.und && n.und.big ? Math.max(n.y + 0.6, Math.min(n.y + hN * 1.8, q.pos.y)) : n.y + 1.1; puffs(q.el, n.x, hy, n.z, 2.5, { n: 3 }); shards(q.el, n.x, hy + 0.1, n.z, 7, { f: q.f }); } /* 大怪物：血和碎片出現在劍氣砍到的高度 */ Sfx.noise(0.1, 0.4 * vol(n.x, n.z), 3200, 'highpass');
      if (q.onHit) q.onHit(q, n);
    }
    for (const v of G.vehicles) {
      if (v.dead || v.removed || q.hits.has(v)) continue; const dx = v.x - q.pos.x, dz = v.z - q.pos.z, rV = v.spec.r * 0.75;
      const along = dx * q.f.x + dz * q.f.z, lat = dx * side.x + dz * side.z; if (along > rV + 0.4 || along < -(mv + rV + 0.6)) continue;
      if (Math.abs(lat) > Lc * latK + q.w * 0.5 + rV) continue; if (q.pos.y - v.y > 3.4 || q.pos.y - v.y < -1.2) continue;
      q.hits.add(v); hurtV(v, q.dmg, x0, z0, { k: 0.8 }); if (q.onHit) q.onHit(q, null, v);
    }
    const k = q.dist / q.range, qu = q.mesh.material.uniforms; q.mesh.position.copy(q.pos); q.mesh.position.y += Math.max(0, q.low * sc - q.y0) * (sky ? Math.max(0, 1 - q.dist / 3) : 1); const em = lerp(q.fpq ? 0.3 : 0.4, 1, easeOut(sat(q.life / (q.fpq ? 0.2 : 0.14)))); q.mesh.scale.setScalar(sc * em); /* 從刀的旁邊冒出來，一邊往前飛一邊張開 */ if (q.fpq) q.mesh.quaternion.copy(q.fpq).multiply(_lq.setFromAxisAngle(_lx, q.fps * lerp(46, FPT, easeOut(sat(q.life / 0.14))) * DEG)).normalize(), q.mesh.position.addScaledVector(q.f, 0.7 * Math.max(0, 1 - q.dist / 7)), q.mesh.position.y -= 0.3 * Math.max(0, 1 - q.dist / 6); qu.uA.value = sat(q.life / 0.07); qu.uG.value = 0.6 + q.life / 0.07; qu.uT.value = q.life * 1.5; qu.uD.value = k < 0.5 ? -0.1 : -0.1 + 1.3 * (k - 0.5) / 0.5; if (!q.side && !sky) glowUnder(q, sat(q.life / 0.05) * (1 - smooth(0.6, 1, k))); /* 飛到一半開始從後緣碎掉 */
    if (q.trail && Math.random() < 0.9) { const s = (Math.random() * 2 - 1) * Lc; puffs(q.el, q.pos.x + side.x * s * latK, q.pos.y + q.l.y * s, q.pos.z + side.z * s * latK, 0.6, { n: 1, r: 0.2, ry: 0.15, f: q.f }); }
    if (q.el === '雷' && Math.random() < 0.35) bolt(new V3(q.pos.x + rnd(-1, 1) * Lc * latK, q.pos.y + rnd(-0.5, 0.5), q.pos.z + rnd(-1, 1) * Lc * latK), new V3(q.pos.x + rnd(-1.2, 1.2), q.pos.y + rnd(-0.8, 0.8), q.pos.z + rnd(-1.2, 1.2)), { w: 0.05, dur: 0.08, lv: 3, amp: 0.4 });
    if (end) { puffs(q.el, q.pos.x, q.pos.y, q.pos.z, 4, { n: 4, r: 0.6 }); shards(q.el, q.pos.x - q.f.x * 0.3, q.pos.y, q.pos.z - q.f.z * 0.3, 10, { r: 0.7 }); const V = VF(); if (V && V.decal && wallAt >= 0) V.decal('scorch', q.pos.x + q.f.x * 0.12, q.pos.y, q.pos.z + q.f.z * 0.12, { size: 0.9, life: 30, alpha: 0.5, n: new V3(-q.f.x, 0, -q.f.z) }); }
    if (end || q.dist >= q.range) { if (q.onEnd) q.onEnd(q, wallAt >= 0); glowOff(q); BX.qi.splice(i, 1); if (end) { const me = q.mesh, ud = qu.uD.value; addFx({ mesh: me, dur: 0.22, up: (d2, kk) => { qu.uD.value = ud + (1.2 - ud) * kk; } }); } else { G.scene.remove(q.mesh); q.mesh.material.dispose(); } } /* 撞到牆：碎開，不是瞬間不見 */
  }
}

/* ---------- 其他特效 ---------- */
function bolt(a, b, o) { // 一道閃電
  o = o || {}; const w = o.w || 0.16, big = w > 0.3, len = a.distanceTo(b), pts = boltPts(a, b, (o.lv || 5) + (big ? 2 : 0), o.amp || 0.28), L = [{ pts, w: w * (big ? 0.5 : 1), tip: o.tip }], m = boltMat(o), n = pts.length;
  if (big) for (let i = 0; i < 2; i++) L.push({ pts: boltPts(a, b, 6, (o.amp || 0.28) * 1.2), w: w * 0.13, tip: 2 }); /* 粗的雷：旁邊再纏兩條細的 */
  for (let i = 0; i < (o.branch || 0); i++) { const f = big ? 0.25 + 0.65 * (i + Math.random()) / o.branch : rnd(0.15, 0.8), si = Math.min(n - 2, Math.floor(f * n)), s = pts[si], dr = pts[Math.min(n - 1, si + 7)].clone().sub(pts[Math.max(0, si - 7)]).normalize(), sd = new V3(bk(), rnd(-0.25, 0.25), bk()), l = len * rnd(0.1, 0.24) * (big ? 1 : 1.2), e = s.clone().addScaledVector(dr, l).addScaledVector(sd, l * 0.62), q = boltPts(s, e, 4, 0.24); L.push({ pts: q, w: w * (big ? 0.2 : 0.55), tip: 1, u0: f * 0.6 }); /* 分岔：順著雷往前、往旁邊岔開，越走越細 */
    if (big && i % 2 === 0) { const s2 = q[Math.floor(q.length * 0.45)]; L.push({ pts: boltPts(s2, s2.clone().addScaledVector(dr, l * 0.4).addScaledVector(sd, -l * 0.25), 3, 0.25), w: w * 0.1, tip: 1, u0: f * 0.6 }); } }
  const mesh = new THREE.Mesh(boltGeo(L), m); mesh.ownGeo = true; mesh.frustumCulled = false; mesh.renderOrder = 11;
  const dur = o.dur || 0.22;
  return addFx({ mesh, dur, up: (dt, k) => { m.uniforms.uA.value = Math.random() < 0.18 ? 0.55 : 1; m.uniforms.uD.value = k < 0.45 ? -0.1 : -0.1 + 1.2 * (k - 0.45) / 0.55; } }); /* 先亮著，再一段一段斷掉 */
}
function boltMat(o) { const st = STY['雷'], m = new THREE.ShaderMaterial({ uniforms: { uC: { value: RAW(new THREE.Color(), o.c || st.c) }, uK: { value: RAW(new THREE.Color(), o.k || 0xffffff) }, uN: { value: RAW(new THREE.Color(), st.n) }, uA: { value: 1 }, uD: { value: -0.1 }, uH: { value: Math.random() } }, vertexShader: BOLT_VS, fragmentShader: BOLT_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false }); return m; }
function ring(x, y, z, o) { // 擴散的圓環（水環、衝擊波、霧）
  const wr = Math.min(0.95, ((o.wr || 0.22) * 1.5 + 0.03) / 0.70), m = brushMat(o.el || (S.mv ? S.mv.d.el : '水'), { c: o.c, k: o.k, rep: Math.max(2, Math.min(9, Math.round(1.3 / wr) + 1)) }), mesh = new THREE.Mesh(ringGeo(+wr.toFixed(2)), m); mesh.position.set(x, y, z); mesh.frustumCulled = false; mesh.renderOrder = 9;
  if (o.tilt) mesh.rotation.x = o.tilt;
  return addFx({ mesh, dur: o.dur || 0.6, up: (dt, k) => { const r = lerp(o.r0 || 0.5, o.r1 || 8, easeOut(k)); mesh.scale.set(r, 1, r); m.uniforms.uA.value = Math.min(1, (o.a || 1) * 1.25) * sat(k * 10); m.uniforms.uD.value = k < 0.42 ? -0.1 : -0.1 + 1.3 * (k - 0.42) / 0.58; m.uniforms.uT.value += dt * 2; if (r < 9 && Math.random() < 0.7) { const a = rnd(0, TW); shards(o.el || (S.mv ? S.mv.d.el : '水'), x + Math.cos(a) * r, y + 0.3, z + Math.sin(a) * r, 1, { r: 0.2, pow: 0.7 }); } if (o.up) o.up(r, k); } });
}
function banner(d, form, name) { // 招式名（像書法的大字），出現一下就淡掉
  let el = document.getElementById('bladeBan');
  if (!el) { el = document.createElement('div'); el.id = 'bladeBan'; el.innerHTML = '<div class="b1"></div><div class="b2"></div>'; document.body.appendChild(el);
    const st = document.createElement('style'); st.textContent = '#bladeBan{position:fixed;left:50%;top:27%;transform:translate(-50%,-50%) scale(.9);pointer-events:none;z-index:40;text-align:center;opacity:0;transition:opacity .22s,transform .4s;font-family:"Noto Serif TC","Source Han Serif TC","PMingLiU","MingLiU",serif;color:#fff;white-space:nowrap}#bladeBan.on{opacity:1;transform:translate(-50%,-50%) scale(1)}#bladeBan .b1{font-size:clamp(13px,2.6vw,22px);letter-spacing:.4em;opacity:.9;margin-bottom:.2em}#bladeBan .b2{font-size:clamp(30px,8.5vw,78px);font-weight:900;letter-spacing:.18em;line-height:1.1}@media (max-height:520px){#bladeBan .b1{font-size:14px}#bladeBan .b2{font-size:44px}}#bladeBan.lk{left:max(14px,env(safe-area-inset-left));transform:translate(-14px,-50%) scale(1);text-align:left}#bladeBan.lk.on{transform:translate(0,-50%) scale(1)}#bladeBan.lk .b1{font-size:12px;letter-spacing:.2em}#bladeBan.lk .b2{font-size:clamp(24px,3.4vw,44px);letter-spacing:.1em}';
    document.head.appendChild(st); }
  const c = '#' + (STY[d.el].c).toString(16).padStart(6, '0'), FN = ['一式', '二式', '三式'];
  el.querySelector('.b1').textContent = d.name + '・' + FN[form - 1]; el.querySelector('.b2').textContent = name;
  el.style.textShadow = '0 0 6px ' + c + ', 0 0 18px ' + c + ', 0 0 34px ' + c + ', 2px 2px 0 #000'; el._lk = false; el.style.display = ''; el.classList.remove('lk'); el.style.left = ''; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), form === 3 ? 1700 : 1150);
  BX.banner = { text: name, form, t: G.t };
  placeBan();
}
/* 手機的字幕在畫面上方：招式名排在字幕下面，不會疊在一起（字幕晚出現也會跟著讓開） */
function placeBan() { const el = document.getElementById('bladeBan'); if (!el || !el.classList.contains('on')) return; { const tc = document.body.classList.contains('touch'), lk = tc || !!(S.mv && S.mv.def.up) || skyUp() || !!(G.cam && G.cam.pitch < -0.22); if (lk && !el._lk) { el._lk = true; el.classList.add('lk'); } if (el._lk) { el.style.left = tc ? '' : '9vw'; let yy = innerHeight * (tc && innerHeight > innerWidth ? 0.64 : 0.6); const eb = tc && document.getElementById('eqbar'), er = eb && eb.getBoundingClientRect(); if (er && er.height > 4) yy = Math.max(yy, er.bottom + 6 + el.offsetHeight / 2); /* 手機橫：排在裝備格下面，不壓在格子上 */ el.style.top = Math.round(yy) + 'px'; return; } } /* 抬頭看天上、用手機的時候：名字放左邊、小一點，不蓋住怪物和人 */ let y = innerHeight * 0.27;
  if (document.body.classList.contains('touch')) { const sb = document.getElementById('sub'), h = el.offsetHeight; if (sb && UI.subT > 0) { const r = sb.getBoundingClientRect(); if (r.height > 4) y = Math.max(y, r.bottom + 8 + h / 2); } }
  if (G.undead && G.undead.barOn) { const ub = document.getElementById('undbar'), r = ub && ub.getBoundingClientRect(); if (r && r.height > 4) y = Math.max(y, r.bottom + 8 + el.offsetHeight / 2); } /* 大型怪物的名字和血條也讓開 */
  if (UI.banT > 0) { const ub = document.getElementById('banner'), r = ub && ub.getBoundingClientRect(), h = el.offsetHeight / 2; if (r && r.height > 4 && r.bottom > y - h && r.top < y + h) y = r.bottom + 8 + h; } /* 「○○倒下了」那種大標題也讓開 */
  el.style.top = Math.round(y) + 'px';
}
function pips(n, d) { // 連段的小菱形（畫面下方中間），讓人知道再按幾下會放招
  let el = document.getElementById('bladePip');
  if (!el) { el = document.createElement('div'); el.id = 'bladePip'; el.style.cssText = 'padding:7px 10px;border-radius:14px;background:rgba(8,10,14,.62);box-shadow:0 0 0 1px rgba(255,255,255,.14);position:fixed;left:50%;bottom:max(21%,calc(var(--eqh,0px) + 112px));transform:translateX(-50%);pointer-events:none;z-index:39;display:flex;gap:7px;transition:opacity .3s;opacity:0'; for (let i = 0; i < 5; i++) { const s = document.createElement('i'); s.style.cssText = 'display:block;width:11px;height:11px;transform:rotate(45deg);border:1.5px solid rgba(255,255,255,.85);box-shadow:0 0 4px #000'; el.appendChild(s); } document.body.appendChild(el); }
  const c = '#' + STY[d.el].c.toString(16).padStart(6, '0'); [...el.children].forEach((s, i) => { s.style.background = i < n ? c : 'rgba(0,0,0,.35)'; s.style.width = s.style.height = i >= 2 ? '13px' : '11px'; });
  if (!el._on) el._lk = false; placePip(); el.style.opacity = n > 0 ? 1 : 0; clearTimeout(el._t); el._on = n > 0; if (n > 0) el._t = setTimeout(() => { el.style.opacity = 0; el._on = false; }, 1300);
}
const TALK = { q: null, t: 0, last: null, cur: null }; /* 打鬥的時候「這一帶是誰的地盤」這種閒話先收著，停手兩秒再講；手機直的本來會壓在怪物頭上 */
G.onTick.push(function () { const p = P(); if (!p) return; const dt = S.dt || 1 / 60; if (TALK.cur !== p.cur) { TALK.cur = p.cur; for (const id of ['bladeBan', 'bladePip']) { const el = document.getElementById(id); if (!el) continue; if (id === 'bladeBan') { el.classList.remove('on'); el.style.display = 'none'; } else { el.style.opacity = 0; el._on = false; } } }
  if (!TALK.hook && UI.sub) { const o = UI.sub; TALK.hook = 1; UI.sub = function (t, d) { if (TALK.t > 0 && typeof t === 'string' && /^(這一帶是【|（遠處傳來叫囂）|火拼不了了之|【[^】]+】和【[^】]+】火拼|【[^】]+】打贏了)/.test(t)) { TALK.q = [t, d]; return; } return o.apply(this, arguments); }; }
  TALK.t = S.mv ? 2.2 : Math.max(0, TALK.t - dt); if (TALK.t > 0 && UI.subT > 0.2 && /^這一帶是【/.test(UI.lastSub || '')) { TALK.q = [UI.lastSub, 4]; UI.lastSub = ''; UI.subT = 0.2; } if (!TALK.t && TALK.q && UI.subT <= 0) { const q = TALK.q; TALK.q = null; UI.sub(q[0], q[1]); } });
let pipF = 0; G.onTick.push(function () { const el = document.getElementById('bladePip'); if (el && el._on && ++pipF % 5 === 0) placePip(); });
function placePip() { const el = document.getElementById('bladePip'); if (!el) return;
  if (!document.body.classList.contains('touch')) { if (FPV.active() || skyUp() || (G.cam && G.cam.pitch < -0.22)) el._lk = true; el.style.right = ''; if (el._lk) { el.style.left = '9vw'; el.style.transform = 'none'; el.style.bottom = 'auto'; el.style.top = Math.round(innerHeight * 0.6 + 44) + 'px'; } else { el.style.left = '50%'; el.style.top = ''; el.style.transform = 'translateX(-50%)'; el.style.bottom = 'max(21%,calc(var(--eqh,0px) + 112px))'; } return; }
  el.style.top = '';
  { const tc = document.body.classList.contains('touch'), fb = tc && document.getElementById('tcFire'), q = fb && fb.getBoundingClientRect(); if (tc && !(q && q.width > 4)) { el.style.left = 'auto'; el.style.transform = 'none'; el.style.right = '34vmin'; el.style.bottom = '26vmin'; } else if (q && q.width > 4) { el.style.left = 'auto'; el.style.transform = 'translateY(50%)'; el.style.right = Math.round(innerWidth - q.left + 12) + 'px'; el.style.bottom = Math.round(innerHeight - (q.top + q.height * 0.62)) + 'px'; } else if (el.style.right) { el.style.left = '50%'; el.style.right = ''; el.style.transform = 'translateX(-50%)'; el.style.bottom = 'max(21%,calc(var(--eqh,0px) + 112px))'; } } /* 手機：放在「揮」按鈕旁邊 */
}
const SND = {
  swing(v, big) { Sfx.noise(big ? 0.32 : 0.2, (big ? 0.42 : 0.3) * v, 1600, 'bandpass'); Sfx.noise(0.13, 0.14 * v, 5200, 'highpass'); },
  qi(el, v, big) { const b = big ? 1.6 : 1;
    if (el === '水') { Sfx.noise(0.5 * b, 0.3 * v, 900); Sfx.tone(420, 0.25, 0.07 * v, 'sine', 160); }
    else if (el === '炎') { Sfx.noise(0.6 * b, 0.42 * v, 600); Sfx.tone(95, 0.4, 0.13 * v, 'sawtooth', 48); }
    else if (el === '雷') { Sfx.noise(0.1, 0.7 * v, 6000, 'highpass'); Sfx.noise(0.7 * b, 0.4 * v, 220); Sfx.tone(62, 0.5, 0.25 * v, 'sine', 30); }
    else if (el === '風') { Sfx.noise(0.6 * b, 0.32 * v, 1300, 'bandpass'); setTimeout(() => Sfx.noise(0.4 * b, 0.2 * v, 2200, 'bandpass'), 90); }
    else if (el === '岩') { Sfx.noise(0.45 * b, 0.6 * v, 260); Sfx.tone(55, 0.45, 0.35 * v, 'sine', 28); }
    else { Sfx.tone(880, 0.6, 0.05 * v, 'sine', 1320); Sfx.tone(1320, 0.5, 0.035 * v, 'triangle', 990); Sfx.noise(0.4 * b, 0.14 * v, 3000, 'bandpass'); } },
  crack(v) { Sfx.noise(0.08, 0.9 * v, 7000, 'highpass'); Sfx.noise(1.2, 0.6 * v, 160); Sfx.tone(48, 0.9, 0.35 * v, 'sine', 24); },
  slam(v) { Sfx.boom(v); Sfx.noise(0.5, 0.5 * v, 180); },
};
BX.snd = SND;

/* ---------- 刀的姿勢 ----------
   pose：H＝兩手中間（相對於兩肩中點，角色座標）、D＝刀尖方向、Ed＝刀刃方向、身體：tw 肩膀扭轉（+左）、hip 胯轉多少、lean 前傾、side 側傾（+右）、low 下蹲、lunge 弓步、air 空中縮腿、
   sh 哪一邊的肩膀往前送（+右、−左）、sw 出刀的程度（0 架式～1 出刀，第一人稱靠這個決定手在哪裡）、two 第一人稱兩隻手都握著（出刀時只有右手，左手收到腰邊） */
const PF = ['tw', 'hip', 'lean', 'side', 'low', 'lunge', 'leg', 'legL', 'kick', 'air', 'look', 'sh', 'sw', 'two'];
function mkPose(H, D, Ed, b) { const p = { H: H.clone ? H.clone() : new V3(...H), D: D.clone().normalize(), Ed: Ed.clone(), tw: 0, hip: undefined, lean: 0.06, side: 0, low: 0.05, lunge: 0.6, air: 0, look: 0, sh: 0, sw: 1, two: 0 }; Object.assign(p, b || {}); if (p.hip === undefined) p.hip = p.tw * 0.5; return orth(p); }
function orth(p) { p.Ed.addScaledVector(p.D, -p.Ed.dot(p.D)); if (p.Ed.lengthSq() < 1e-6) p.Ed.set(0, -1, 0).addScaledVector(p.D, -p.D.y); p.Ed.normalize(); return p; }
const READY_D = dv(0, 31);
const READY_T = dv(-44, 25), READY_ET = new V3(0, -1, 0); /* 第三人稱：刀往右前方斜出去，從背後看得到整把刀 */
function ready() { if (!(FPV.active && FPV.active())) return mkPose([-0.09, -0.36, 0.33], READY_T, READY_ET, { tw: -0.12, lean: 0.07, low: 0.08, lunge: 0.65, sw: 0, two: 1 }); return mkPose([-0.03, -0.37, 0.34], READY_D, new V3(0, -Math.cos(31 * DEG), Math.sin(31 * DEG)), { tw: 0.0, lean: 0.07, low: 0.08, lunge: 0.65, sw: 0, two: 1 }); }
/* 兩個姿勢中間。刀尖差很多的時候（例如左下收刀 → 右後舉刀）從頭上、前面繞過去，刀刃一路慢慢轉：直接內插的話中間會有一格整把刀突然翻過去 */
const _VIA = new V3(0, 0.8, 0.6), _cq = new Q4(), carry = (e, d0, d1) => e.applyQuaternion(_cq.setFromUnitVectors(d0, d1));
function blendPose(a, b, k) {
  const w = 1.4 * smooth(0.1, -0.8, a.D.dot(b.D)), at = q => { const d = a.D.clone().lerp(b.D, q); if (w > 0) d.addScaledVector(_VIA, w * 2 * q * (1 - q)); if (d.lengthSq() < 1e-6) d.copy(_VIA); return d.normalize(); };
  const D = at(k), M = at(0.5), eM = carry(a.Ed.clone(), a.D, M), eB = carry(eM.clone(), M, b.D), ph = Math.atan2(new V3().crossVectors(eB, b.Ed).dot(b.D), eB.dot(b.Ed)), Ed = (k < 0.5 ? carry(a.Ed.clone(), a.D, D) : carry(eM, M, D)).applyAxisAngle(D, ph * k);
  const o = { H: a.H.clone().lerp(b.H, k), D, Ed };
  for (const f of PF) o[f] = lerp(a[f] || 0, b[f] || 0, k); return orth(o);
}
/* 一刀：刀尖在一個平面上從 D0 轉到 D1（Dm＝中間要經過的方向：這樣才能從肩膀後面一路砍到另一側，轉超過半圈）；
   兩手跟著刀的方向在胸前走，C→C1；0 是舉刀（身體往後拉、站高），1 是砍到底（胯和肩膀轉過去、身體壓低往前） */
const vec = v => v.clone ? v.clone() : new V3(...v), X3 = (a, b) => new V3().crossVectors(a, b);
function arc(o) {
  const A0 = o.D0.clone().normalize(), B0 = o.D1.clone().normalize(); let n, A = A0, B = B0, ang;
  if (o.Dm) { const M = o.Dm.clone().normalize(); n = X3(A0, M).add(X3(M, B0)); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize(); const on = v => v.clone().addScaledVector(n, -v.dot(n)).normalize(); A = on(A0); B = on(B0); ang = Math.atan2(X3(A, B).dot(n), A.dot(B)); if (ang < 0) ang += TW; }
  else { n = X3(A0, B0); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize(); ang = A0.angleTo(B0); }
  const C0 = vec(o.C || [0, -0.15, 0.12]), C1 = o.C1 ? vec(o.C1) : C0.clone(), sd = o.D0.x < -0.25 ? 1 : o.D0.x > 0.25 ? -1 : 0; /* 從右邊砍過來 1、從左邊 −1、直直往下 0 */
  return Object.assign({ rH: 0.4, tw0: -0.95 * sd, tw1: 0.9 * sd, lean0: -0.08, lean1: 0.28, side0: 0.09 * sd, side1: -0.15 * sd, low0: 0.02, low: 0.24, lowEnd: 0, lunge: 1, sh: sd, ov: 1 }, o, { A, B, ang, n, C0, C1, sd });
}
/* th：刀走到哪裡（0～1，可以過頭）；kb 肩膀、kh 胯走到哪裡（身體先轉、刀後到） */
function arcAt(s, th, kb, kh) {
  const D = s.A.clone().applyAxisAngle(s.n, th * s.ang), Ed = X3(s.n, D), k = sat(th); if (kb === undefined) kb = th; if (kh === undefined) kh = kb; const e = sat(kb), b = lerp(e, kb, 0.6);
  const H = s.C0.clone().lerp(s.C1, k); H.x += D.x * s.rH; H.y += D.y * s.rH * 0.85; H.z += D.z * s.rH * (D.z < 0 ? 0.3 : 1); /* 刀在身後時手不會跟到背後 */
  return mkPose(H, D, Ed, { tw: lerp(s.tw0, s.tw1, b), hip: lerp(s.tw0, s.tw1, lerp(sat(kh), kh, 0.5)) * 0.55, lean: lerp(s.lean0, s.lean1, e), side: lerp(s.side0, s.side1, e), low: lerp(s.low0, s.low, smooth(0.05, 0.75, kb)) + s.lowEnd * k, lunge: s.lunge * (0.4 + 0.6 * e), sh: s.sh * smooth(0.1, 0.9, kb) });
}
/* 揮刀的快慢：慢慢起、中間最快，砍過去以後越來越慢地跟完（手不會一到底就停住） */
const sweep = x => 1 - Math.pow(1 - Math.pow(sat(x), 1.6), 5), OV = 1.214, swAt = y => Math.pow(1 - Math.pow(1 - sat(y), 0.2), 0.625); /* swAt：sweep 倒過來算 */
/* 一段：wind 這段先從上一個姿勢拉到起手（再往後多拉一點點），接著很快揮過去，過頭以後慢慢收 */
function segPose(sg, k, prev) {
  if (sg.hold) { const tgt = typeof sg.hold === 'function' ? sg.hold(k) : sg.hold; return sg.snap ? tgt : blendPose(prev, tgt, easeOut(sat(k / (sg.wind || 0.3)))); }
  const s = sg.arc, w = sg.wind === undefined ? 0.45 : sg.wind, sp = sg.strike || 0.42, T = sg.T || 0.4, at = d => { const x = ((k + d / T) - w) / (1 - w); return x <= 0 ? -0.05 : -0.05 + OV * sweep(x * 0.5 / sp); };
  const cap = v => s.ov ? v : Math.min(1, v), kb = cap(at(0.022)), kh = cap(at(0.045));
  if (k < w) return blendPose(prev, arcAt(s, -0.05, kb, kh), easeOut(k / w));
  let th = at(0); if (!s.ov && th >= 1) { const q = ((k - w) / (1 - w) - sp) / 0.35; th = 1 - 0.035 * Math.sin(sat(q) * PI); } /* 砍進地裡：停住、微微彈一下 */
  return arcAt(s, th, kb, kh);
}
function segEndPose(sg, prev) { return segPose(sg, 1, prev); }
const HIT = 0.76; /* 劍氣在刀揮到這裡的時候才離開刀 */
const segHit = (sg, f) => { const w = sg.wind === undefined ? 0.45 : sg.wind, kk = swAt(((f === undefined ? HIT : f) + 0.05) / OV) * (sg.strike || 0.42) / 0.5; return sg.u0 + (sg.u1 - sg.u0) * (w + (1 - w) * Math.min(1, kk)); }; // 這一刀揮到一半（劍氣放出去）的時間
function evalMove(m, u) {
  const segs = m.def.segs; if (!segs || !segs.length) return m.from;
  if (!m.ends) { m.ends = []; let prev = m.from; for (const sg of segs) { prev = segEndPose(sg, prev); m.ends.push(prev); } }
  let prev = m.from;
  for (let i = 0; i < segs.length; i++) { const sg = segs[i]; if (u <= sg.u1 || i === segs.length - 1) { if (u < sg.u0) return prev; return segPose(sg, sat((u - sg.u0) / (sg.u1 - sg.u0)), prev); } prev = m.ends[i]; }
  return prev;
}

/* ---------- 招式 ---------- */
const S = BX.st = { mv: null, chain: 0, lastEnd: -9, queued: false, yaw: 0, pit: 0, pitW: 0, pitF: 0, tg: null, dt: 1 / 60, rec: 0, recFrom: null, id: null, from: null };
const fwd = () => new V3(Math.sin(S.yaw), 0, Math.cos(S.yaw));
const boltTop = (x, y, z, h) => { const k = S.pit > 0.3 ? (Math.random() < 0.5 ? -1 : 1) * rnd(16, 26) : FPV.active() ? rnd(-7, 7) : rnd(-3, 3); return new V3(x + Math.cos(S.yaw) * k + rnd(-2, 2), y + (S.pit > 0.3 ? h * 0.7 : h), z - Math.sin(S.yaw) * k + rnd(-2, 2)); }; /* 雷從哪裡打下來 */
const H0 = (x, y, z) => new V3(x, y, z);
function qiOf(m, sg, o) { return Object.assign({ d: m.d, n: sg && sg.arc ? sg.arc.n : new V3(0, 1, 0) }, o); }
/* 基本兩刀（每把刀都一樣的動作，劍氣是自己屬性的）：
   斜斬＝刀舉到右肩後面，右腳跨出去，轉胯、轉肩，一路砍到左腰後面；橫斬＝接著從左後方回來，左腳跨出去，掃到右後方 */
function basic(d) {
  const s1 = { u0: 0, u1: 0.94, wind: 0.3, adv: 0.42, arc: arc({ D0: dv(-138, 56), Dm: dv(-22, 14), D1: dv(84, -34), C: [-0.07, -0.1, 0.11], C1: [0.08, -0.2, 0.14], tw0: -1.0, tw1: 0.95, lean0: -0.1, lean1: 0.3 }) };
  const s2 = { u0: 0, u1: 0.94, wind: 0.26, adv: 0.42, arc: arc({ D0: dv(130, 14), Dm: dv(4, 2), D1: dv(-114, -10), C: [0.08, -0.19, 0.1], C1: [-0.08, -0.23, 0.12], tw0: 1.05, tw1: -0.95, lean0: 0.08, lean1: 0.2, low0: 0.1, low: 0.28 }) };
  return [
    { name: '斜斬', dur: 0.54, cancel: 0.6, segs: [s1], ev: [{ u: segHit(s1), fn: m => { launch(qiOf(m, s1, { R: 2.0, span: 120, w: 0.34 })); SND.qi(d.el, 0.7); } }] },
    { name: '橫斬', dur: 0.54, cancel: 0.6, segs: [s2], ev: [{ u: segHit(s2), fn: m => { launch(qiOf(m, s2, { R: 2.2, span: 125, w: 0.34, y: 1.0 })); SND.qi(d.el, 0.7); } }] },
  ];
}
/* 往上砍（鏡頭抬高、或瞄準天上的怪物時，第 1、2 下換成這兩刀）：蹲低把刀拖在後面，從下面撩到頭頂上，身體跟著伸直 */
function basicUp(d) {
  const s1 = { u0: 0, u1: 0.94, wind: 0.34, adv: 0.3, fpUp: 1, arc: arc({ D0: dv(-146, -40), Dm: dv(-34, 6), D1: dv(36, 72), C: [-0.08, -0.3, 0.08], C1: [0.03, -0.02, 0.12], tw0: -1.0, tw1: 0.55, lean0: 0.34, lean1: -0.2, side0: 0.1, side1: 0.08, low0: 0.36, low: -0.05 }) };
  const s2 = { u0: 0, u1: 0.94, wind: 0.34, adv: 0.3, fpUp: -1, arc: arc({ D0: dv(140, -36), Dm: dv(28, 6), D1: dv(-46, 72), C: [0.08, -0.28, 0.08], C1: [-0.04, -0.02, 0.12], tw0: 1.0, tw1: -0.6, lean0: 0.32, lean1: -0.2, side0: -0.1, side1: -0.08, low0: 0.34, low: -0.05 }) };
  return [
    { name: '撩天斬', up: 1, dur: 0.58, cancel: 0.6, segs: [s1], ev: [{ u: segHit(s1), fn: m => { launch(qiOf(m, s1, { R: 2.2, span: 125, w: 0.36, y: 1.4, range: 46 })); SND.qi(d.el, 0.75); } }] },
    { name: '回撩斬', up: 1, dur: 0.58, cancel: 0.6, segs: [s2], ev: [{ u: segHit(s2), fn: m => { launch(qiOf(m, s2, { R: 2.2, span: 125, w: 0.36, y: 1.4, range: 46 })); SND.qi(d.el, 0.75); } }] },
  ];
}
const MOVES = {}, UPS = {};
const upsOf = d => UPS[d.id] || (UPS[d.id] = fitSegs(basicUp(d)));
/* 每一段記下實際幾秒、哪隻腳跨出去（刀從右邊來跨右腳，從左邊來跨左腳） */
function fitSegs(L) { for (const mv of L) for (const sg of mv.segs || []) { sg.T = (sg.u1 - sg.u0) * mv.dur; if (sg.arc) { if (sg.adv === undefined) sg.adv = 0.3; if (sg.lead === undefined) sg.lead = sg.arc.sd < 0 ? 0 : 1; } } return L; }
const A3 = (a, b, c, o) => arc(Object.assign({ D0: dv(a[0], a[1]), Dm: dv(b[0], b[1]), D1: dv(c[0], c[1]) }, o));
function movesOf(d) {
  if (MOVES[d.id]) return MOVES[d.id]; const B = basic(d); let F = [];
  const el = d.el, st = STY[el];
  if (el === '水') {
    const a1 = { u0: 0, u1: 0.92, wind: 0.36, adv: 0.7, arc: A3([-138, 14], [0, 0], [126, -8], { rH: 0.44, C: [-0.07, -0.19, 0.11], C1: [0.09, -0.25, 0.13], tw0: -1.15, tw1: 1.1, low: 0.38, lunge: 1.2, lean0: 0, lean1: 0.26 }) };
    const side = mkPose([-0.4, -0.25, 0.12], dv(-92, -6), new V3(0, 0, 1), { tw: 0.1, low: 0.32, lunge: 0.5, lean: 0.12 });
    const a3 = { u0: 0, u1: 0.9, wind: 0.5, strike: 0.36, adv: 0.75, arc: A3([-126, 48], [-26, 54], [68, -36], { rH: 0.42, C: [-0.04, -0.08, 0.08], C1: [0.05, -0.2, 0.18], tw0: -0.6, tw1: 0.5, lean0: -0.24, lean1: 0.46, low0: -0.05, low: 0.4, lunge: 1.25 }) };
    F = [
      { name: '碎浪斬', form: 1, dur: 0.76, cancel: 0.64, lock: true, segs: [a1], ev: [{ u: segHit(a1), fn: m => { launch(qiOf(m, a1, { R: 3.6, span: 150, w: 0.6, h: 0.42, speed: 28, range: 34, y: 1.0 })); SND.qi(el, 1, true); splash(fwd(), 2.4); } }] },
      { name: '迴潮輪', form: 2, dur: 0.95, cancel: 0.8, lock: true, spin: { u0: 0.2, u1: 0.72, turns: 1 }, segs: [{ u0: 0, u1: 1, hold: side, wind: 0.2 }], ev: [{ u: 0.22, fn: m => waterRing(m) }] },
      { name: '萬頃潮', form: 3, dur: 1.1, cancel: 0.9, lock: true, segs: [a3], ev: [{ u: 0.08, fn: m => gather(m, 0.5) }, { u: segHit(a3, 0.7), fn: m => tidalWave(m) }] },
    ];
  } else if (el === '炎') {
    const a1 = { u0: 0, u1: 0.92, wind: 0.36, adv: 0.6, fpUp: 1, arc: A3([-146, -46], [-36, 2], [24, 76], { C: [-0.08, -0.3, 0.09], C1: [0.02, -0.03, 0.13], tw0: -1.05, tw1: 0.6, lean0: 0.36, lean1: -0.18, side0: 0.12, side1: 0.06, low0: 0.4, low: -0.05, lunge: 1.1 }) };
    const a3 = { u0: 0, u1: 0.64, wind: 0.46, adv: 0.6, arc: A3([-142, 26], [-6, 6], [116, 40], { rH: 0.42, C: [-0.07, -0.16, 0.12], C1: [0.07, -0.14, 0.14], tw0: -1.1, tw1: 1.0, low: 0.26, lunge: 1.15, lean0: 0.04, lean1: 0.06 }) };
    F = [
      { name: '焰昇斬', form: 1, dur: 0.74, cancel: 0.62, lock: true, segs: [a1], ev: [{ u: segHit(a1), fn: m => { const q = launch(qiOf(m, a1, { R: 2.8, span: 140, w: 0.55, h: 0.4, speed: 26, range: 30, y: 1.25 })); q.fireTrail = 0; SND.qi(el, 1, true); } }] },
      { name: '炎爆落', form: 2, dur: 1.45, cancel: 0.95, lock: true, leap: { at: 0.14, vy: 8.2, drift: 4.5, raise: dv(176, 70), slam: dv(58, -50), onLand: m => flameSlam(m) }, segs: null, ev: [] },
      { name: '鳳翼焚空', form: 3, dur: 1.2, cancel: 0.9, lock: true, segs: [a3, { u0: 0.64, u1: 1, hold: mkPose([0.08, 0.17, 0.18], dv(34, 64), new V3(0, 0, 1), { tw: 0.6, lean: -0.1, low: 0.06, lunge: 0.9 }), wind: 0.5 }], ev: [{ u: 0.06, fn: m => gather(m, 0.45) }, { u: segHit(a3), fn: m => phoenix(m) }] },
    ];
  } else if (el === '雷') {
    const waki = mkPose([-0.3, -0.42, 0.0], dv(-158, -20), new V3(0.15, -0.3, 1), { tw: -0.95, low: 0.5, lunge: 1.2, lean: 0.34, side: 0.1 });
    const a1 = { u0: 0.28, u1: 0.74, wind: 0.04, strike: 0.3, adv: 0, arc: A3([-158, -20], [-30, -6], [100, 8], { rH: 0.42, C: [-0.1, -0.24, 0.12], C1: [0.08, -0.22, 0.15], tw0: -0.95, tw1: 1.05, low0: 0.5, low: 0.42, lunge: 1.25, lean0: 0.34, lean1: 0.3 }) };
    const a2 = { u0: 0, u1: 0.92, wind: 0.36, adv: 0.5, arc: A3([136, 52], [24, 14], [-78, -36], { C: [0.07, -0.1, 0.11], C1: [-0.08, -0.2, 0.14], lean1: 0.3 }) };
    const up = mkPose([0, 0.3, 0.1], dv(0, 88), new V3(0, 0, 1), { tw: 0, lean: -0.16, low: -0.03, lunge: 0.6, look: 0, two: 1 });
    const a3 = { u0: 0.8, u1: 1, wind: 0.05, strike: 0.4, adv: 0.3, arc: arc({ D0: dv(-82, 58), Dm: dv(-16, 52), D1: dv(66, -34), rH: 0.42, C: [-0.03, -0.1, 0.1], C1: [0.05, -0.2, 0.18], tw0: -0.5, tw1: 0.5, lean0: -0.14, lean1: 0.4, low: 0.3, lunge: 1.1 }) };
    F = [
      { name: '閃步斬', form: 1, dur: 0.96, cancel: 0.75, lock: true, segs: [{ u0: 0, u1: 0.28, hold: waki, wind: 0.6 }, a1], ev: [{ u: 0.28, fn: m => dash(m, 12) }] },
      { name: '連環雷', form: 2, dur: 0.74, cancel: 0.64, lock: true, segs: [a2], ev: [{ u: segHit(a2), fn: m => { launch(qiOf(m, a2, { R: 2.6, span: 135, w: 0.45, speed: 34, range: 32, onHit: chainLightning })); SND.qi(el, 1, true); } }] },
      { name: '九天鼓', form: 3, dur: 1.5, cancel: 0.95, lock: true, segs: [{ u0: 0, u1: 0.8, hold: k => { const e = smooth(0.2, 0.36, k) * (1 - smooth(0.88, 1, k)), a = TW * 2.25 * (k - 0.2) / 0.8, c = Math.cos(a) * e, s = Math.sin(a) * e, p = mkPose(up.H, up.D, up.Ed, up); p.H = up.H.clone().add(new V3(0.075 * s, -0.03 * e, 0.05 * c)); p.D = up.D.clone().applyAxisAngle(new V3(1, 0, 0), 0.42 * c).applyAxisAngle(new V3(0, 0, 1), -0.46 * s); p.Ed = up.Ed.clone(); orth(p); p.tw = (up.tw || 0) + 0.3 * s; p.side = (up.side || 0) + 0.08 * s; return p; }, wind: 0.16 }, a3], ev: [0, 1, 2, 3, 4, 5, 6].map(i => ({ u: 0.26 + i * 0.075, fn: m => skyStrike(m, i) })).concat([{ u: 0.12, fn: m => { flash(P().x, P().y + 3, P().z, 3, 20, 0.4); bolt(new V3(P().x, P().y + 30, P().z), new V3(P().x + fwd().x * 0.3, P().y + 2.3, P().z + fwd().z * 0.3), { w: 0.22, dur: 0.3, lv: 7, branch: 3 }); SND.crack(0.7); } }]) },
    ];
  } else if (el === '風') {
    const a = { u0: 0, u1: 0.44, wind: 0.36, adv: 0.35, arc: A3([-136, 54], [-20, 14], [76, -36], { C: [-0.07, -0.1, 0.11], C1: [0.08, -0.2, 0.14], lean1: 0.28 }) };
    const b = { u0: 0.44, u1: 1, wind: 0.24, adv: 0.35, arc: A3([134, 54], [20, 14], [-78, -36], { C: [0.07, -0.1, 0.11], C1: [-0.08, -0.2, 0.14], lean1: 0.28 }) };
    const tw = { u0: 0, u1: 0.9, wind: 0.3, adv: 0, arc: A3([128, -44], [34, 2], [-54, 70], { C: [0.08, -0.28, 0.1], C1: [-0.03, -0.04, 0.13], tw0: 0.95, tw1: -0.6, low0: 0.4, low: -0.04, lean0: 0.36, lean1: -0.12 }) };
    const fl = [[[-136, 50], [-14, 12], [80, -30]], [[126, 6], [0, 2], [-112, -6]], [[-140, -30], [-26, 6], [58, 48]], [[134, 50], [16, 12], [-80, -32]], [[-142, 58], [-20, 16], [92, -36]]].map((q, i) => ({ u0: 0.02 + i * 0.165, u1: i < 4 ? 0.02 + (i + 1) * 0.165 : 1, wind: i < 4 ? 0.3 : 0.26, strike: i < 4 ? 0.5 : 0.36, adv: 0.26, arc: A3(q[0], q[1], q[2], { tw0: (q[0][0] < 0 ? -1 : 1) * 0.8, tw1: (q[0][0] < 0 ? 1 : -1) * 0.75, lean1: 0.22, low: 0.26 }) }));
    F = [
      { name: '十字裂風', form: 1, dur: 0.9, cancel: 0.74, lock: true, segs: [a, b], ev: [{ u: segHit(a), fn: m => { launch(qiOf(m, a, { R: 2.7, span: 130, w: 0.42, speed: 26, range: 34, tag: 'x1' })); SND.qi(el, 0.9); } }, { u: segHit(b), fn: m => { launch(qiOf(m, b, { R: 2.7, span: 130, w: 0.42, speed: 40, range: 34, tag: 'x2' })); SND.qi(el, 1, true); } }] },
      { name: '旋風捲', form: 2, dur: 0.95, cancel: 0.85, lock: true, spin: { u0: 0.12, u1: 0.6, turns: 1 }, segs: [tw], ev: [{ u: 0.55, fn: m => tornado(m) }] },
      { name: '千刃颯', form: 3, dur: 1.5, cancel: 0.92, lock: true, segs: fl, ev: fl.map((sg, i) => ({ u: segHit(sg), fn: m => { for (const o of (i < 4 ? [-32, 0, 32] : [-40, -20, 0, 20, 40])) launch(qiOf(m, sg, { R: (i < 4 ? [1.3, 1.7, 2.1] : [1.9, 2.4, 3.0])[(Math.random() * 3) | 0], span: [90, 115, 140][(Math.random() * 3) | 0], roll: rnd(-14, 14), w: 0.28, speed: 36, range: 28, yawOff: o + rnd(-6, 6), y: 1.0 + rnd(-0.2, 0.25) })); SND.qi(el, 0.8, i === 4); } })) },
    ];
  } else if (el === '岩') {
    const a1 = { u0: 0, u1: 0.8, wind: 0.5, strike: 0.36, adv: 0.6, arc: A3([-126, 46], [-26, 54], [58, -48], { ov: 0, rH: 0.4, C: [-0.04, -0.08, 0.08], C1: [0.04, -0.24, 0.22], tw0: -0.65, tw1: 0.45, lean0: -0.26, lean1: 0.6, low0: -0.05, low: 0.5, lunge: 1.3 }) };
    const raise = mkPose([0, 0.24, 0.12], dv(0, 80), new V3(0, 0, 1), { lean: -0.14, low: -0.03, lunge: 0.8, two: 1 });
    const a2 = { u0: 0.3, u1: 0.62, wind: 0.1, strike: 0.5, adv: 0.2, arc: arc({ ov: 0, D0: dv(-84, 48), Dm: dv(-16, 44), D1: dv(52, -70), rH: 0.34, C: [-0.03, -0.08, 0.12], C1: [0.02, -0.14, 0.3], tw0: -0.45, tw1: 0.35, lean0: -0.1, lean1: 0.6, low: 0.52, lowEnd: 0.1, lunge: 1.2 }) };
    F = [
      { name: '裂地斬', form: 1, dur: 0.96, cancel: 0.8, lock: true, segs: [a1], ev: [{ u: segHit(a1, 0.95), fn: m => quakeLine(m) }] },
      { name: '岩牙陣', form: 2, dur: 1.05, cancel: 0.9, lock: true, segs: [{ u0: 0, u1: 0.3, hold: raise, wind: 0.7 }, a2], ev: [{ u: segHit(a2, 0.97), fn: m => spikeRing(m) }] },
      { name: '崩山墜', form: 3, dur: 1.6, cancel: 0.95, lock: true, leap: { at: 0.12, vy: 8.4, drift: 5.5, raise: dv(178, 74), slam: dv(56, -52), onLand: m => crater(m) }, segs: null, ev: [{ u: 0.04, fn: m => gather(m, 0.4) }] },
    ];
  } else {
    const t1 = { u0: 0, u1: 0.3, wind: 0.34, strike: 0.46, adv: 0.3, arc: A3([-134, 14], [-2, 2], [112, -8], { C: [-0.06, -0.18, 0.12], C1: [0.07, -0.22, 0.13], low: 0.28, lean0: 0 }) };
    const t2 = { u0: 0.3, u1: 0.58, wind: 0.26, strike: 0.46, adv: 0.3, arc: A3([136, -34], [22, 4], [-58, 48], { C: [0.07, -0.26, 0.1], C1: [-0.05, -0.08, 0.13], low0: 0.34, low: 0.02, lean0: 0.3, lean1: -0.06 }) };
    const t3 = { u0: 0.58, u1: 1, wind: 0.24, adv: 0.3, arc: A3([-138, 54], [-18, 14], [84, -34], { C: [-0.07, -0.1, 0.11], C1: [0.08, -0.2, 0.14], lean1: 0.3 }) };
    const sl = { u0: 0.3, u1: 0.8, wind: 0.14, strike: 0.36, adv: 0, arc: A3([-134, 20], [-6, 3], [110, -14], { rH: 0.42, C: [-0.07, -0.18, 0.12], C1: [0.08, -0.23, 0.14], tw0: -1.05, tw1: 1.0, low: 0.34, lunge: 1.2 }) };
    const sei = mkPose([0, -0.27, 0.34], dv(0, 62), new V3(0, -0.4, 1), { lean: 0.02, low: 0.14, lunge: 0.7, two: 1 });
    const fl = [[[-128, 34], [-8, 8], [92, -24]], [[126, -26], [12, 4], [-84, 40]], [[-134, -6], [0, 2], [100, 10]], [[130, 46], [14, 10], [-76, -32]]].map((q, i) => ({ u0: 0.16 + i * 0.14, u1: 0.16 + (i + 1) * 0.14, wind: 0.28, strike: 0.5, adv: 0.12, arc: A3(q[0], q[1], q[2], { tw0: (q[0][0] < 0 ? -1 : 1) * 0.8, tw1: (q[0][0] < 0 ? 1 : -1) * 0.75, lean1: 0.18, low: 0.24 }) }));
    const fin = { u0: 0.72, u1: 1, wind: 0.24, strike: 0.44, adv: 0.35, fpUp: 1, arc: A3([-148, -42], [-38, 2], [20, 78], { C: [-0.08, -0.3, 0.09], C1: [0.02, -0.02, 0.13], tw0: -1.0, tw1: 0.5, low0: 0.4, low: -0.05, lean0: 0.36, lean1: -0.2 }) };
    F = [
      { name: '流霞三疊', form: 1, dur: 0.98, cancel: 0.8, lock: true, segs: [t1, t2, t3], ev: [t1, t2, t3].map(sg => ({ u: segHit(sg), fn: m => { launch(qiOf(m, sg, { R: 2.5, span: 130, w: 0.24, h: 0.2, speed: 33, range: 32 })); SND.qi(el, 0.8); } })) },
      { name: '朧影', form: 2, dur: 1.0, cancel: 0.85, lock: true, segs: [{ u0: 0, u1: 0.3, hold: sei, wind: 0.5 }, sl], ev: [{ u: 0.1, fn: m => vanish(m) }, { u: segHit(sl), fn: m => shadowCut(m) }] },
      { name: '霞月千斬', form: 3, dur: 1.75, cancel: 0.95, lock: true, segs: [{ u0: 0, u1: 0.16, hold: sei, wind: 0.6 }].concat(fl, [fin]), ev: [{ u: 0.1, fn: m => mistDome(m) }, { u: segHit(fin), fn: m => moonRise(m) }].concat(fl.map(sg => ({ u: segHit(sg), fn: m => SND.swing(0.8) }))) },
    ];
  }
  void st; return (MOVES[d.id] = fitSegs(B.concat(F)));
}
BX.moves = id => movesOf(BL.byId[id]);

/* ---------- 招式往天上打（抬頭看、或瞄準的怪物在天上） ---------- */
const skyUp = () => S.pit > 0.3, over = (n, h) => n.y - P().y > h, tgFly = () => { const n = S.tg; return n && !n.removed && n.hp > 0 && n.y - P().y > 1.2 ? n : null; };
/* 天上的目標點：瞄準的怪物；沒有的話往看的方向 R 公尺 */
function skyPt(R) { const p = P(), n = tgFly(), c = Math.cos(S.pit); return n ? new V3(n.x, n.y + Math.min(npcH(n), 2.4), n.z) : (d => new V3(p.x + Math.sin(S.yaw) * c * d, p.y + 1.3 + Math.sin(S.pit) * d, p.z + Math.cos(S.yaw) * c * d))(Math.max(0.8, Math.min(R, W.rayHit(p.x, p.y + 1.3, p.z, Math.sin(S.yaw) * c, Math.sin(S.pit), Math.cos(S.yaw) * c, R + 0.6, true) - 0.6))); } /* 前面有牆：停在牆的這一邊 */
/* 一根直的柱子裡（半徑 R、高度 y0～y1）的人和怪物都被打到一次 */
function skyHit(x, z, R, y0, y1, el, hits) { let c = 0; for (const n of G.npcs.slice()) { if (n.hp <= 0 || n.removed || (hits && hits.has(n)) || n.type === 'giver' || spare(n)) continue; if (n.y > y1 || n.y + npcH(n) * 2 < y0) continue; const dx = n.x - x, dz = n.z - z, d = Math.hypot(dx, dz); if (d > R + npcR(n)) continue; if (!n.und && (n.y - P().y > 2.5 || W.segHit(P().x, P().z, n.x, n.z))) continue; /* 牆後面、樓上的人打不到 */ if (hits) hits.add(n); if (hurtN(n, BX.D, dx || 0.1, dz, { el, toss: 0.8, lift: 3 })) c++; } return c; }
/* 水柱、風柱：從地面捲到天上，碰到的都被打到 */
function column(el, x, z, H, R, dur) {
  const st = STY[el], gy = gyAt(x, z, P().y + 2), uni = { uC: { value: RAW(new THREE.Color(), st.c) }, uK: { value: RAW(new THREE.Color(), st.k) }, uN: { value: RAW(new THREE.Color(), st.n) }, uA: { value: 0 }, uD: { value: -0.1 }, uT: { value: rnd(0, 5) } }, me = new THREE.Mesh(twistGeo(), shaderMat(TWIST_FS, TWIST_VS, uni, false)), hits = new Set(); me.frustumCulled = false; me.renderOrder = 10; me.position.set(x, gy, z);
  addFx({ mesh: me, dur, up: (dt, k) => { const g = easeOut(sat(k / 0.3)), r = R / 3.4 * (0.4 + 0.6 * g); uni.uT.value += dt; uni.uA.value = sat(k / 0.06); uni.uD.value = k < 0.68 ? -0.1 : -0.1 + 1.3 * (k - 0.68) / 0.32; me.scale.set(r, Math.max(0.04, H / 8.8 * g), r); skyHit(x, z, R, gy, gy + H * g, el, hits);
    for (let i = 0; i < 4; i++) { const a = rnd(0, TW), y = rnd(0, 1), q = (0.25 + 0.75 * y) * R * 0.9; puffs(el, x + Math.cos(a) * q, gy + y * H * g, z + Math.sin(a) * q, 1.1, { n: 1, r: 0.3 }); } if (Math.random() < 0.7) { const a = rnd(0, TW); shards(el, x + Math.cos(a) * R * 0.6, gy + rnd(0.2, 1) * H * g, z + Math.sin(a) * R * 0.6, 1, { f: { x: -Math.sin(a) * 1.5, z: Math.cos(a) * 1.5 }, r: 0.2 }); } } });
}
/* 岩柱：三層岩石一層疊一層往天上衝（分層才不會把岩石的紋路拉長），頂到飛在上面的怪物 */
function pillar(q, delay) {
  const gy = gyAt(q.x, q.z, P().y + 2), H = Math.max(6, Math.min(20, q.y - gy + 1.6)), hits = new Set(); let t = -(delay || 0), up = false;
  addFx({ dur: (delay || 0) + 1.0, up: dt => { t += dt; if (t < 0) return; if (!up) { up = true; SND.slam(0.9); shake(0.55); flash(q.x, gy + 1.5, q.z, 2.4, 16, 0.4); ring(q.x, gy + 0.1, q.z, { c: 0x9a8468, k: 0xfff0d0, r0: 0.5, r1: 5, dur: 0.4, wr: 0.3, a: 0.9 });
      for (const [N, r, y0, h, s, dl] of [[7, 1.7, 0, 0.44, 2.3, 0], [4, 0.75, 0.28, 0.42, 1.9, 0.07], [2, 0.3, 0.6, 0.44, 1.35, 0.13]]) for (let i = 0; i < N; i++) { const a = i / N * TW + rnd(-0.3, 0.3), k = spike(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r, H * h * rnd(0.85, 1.1), s * rnd(0.85, 1.1), dl, 1.7 - dl); k.y += H * y0; k.q.setFromEuler(new THREE.Euler(Math.sin(a) * 0.1, rnd(0, TW), -Math.cos(a) * 0.1)); if (y0) k.air = true; }
      const V = VF(); if (V && V.debris) for (let i = 0; i < 8; i++) V.debris(q.x + rnd(-1.5, 1.5), gy + rnd(0.5, H * 0.6), q.z + rnd(-1.5, 1.5), 0.5, false, 'rock'); for (let i = 0; i < 16; i++) puffs('岩', q.x + rnd(-2, 2), gy + rnd(0, H * 0.8), q.z + rnd(-2, 2), 0.7, { n: 1, r: 0.4 }); }
    skyHit(q.x, q.z, 2.9, gy, gy + H * sat(t / 0.18), '岩', hits); } });
}
/* 往天上打飛著的怪物：兩排岩石從牠左右兩邊的地上斜斜夾上去（主角到牠中間的路空著，也不從牠的身體穿過去） */
function fangs(q, n, delay) {
  const f = fwd(), sx = f.z, sz = -f.x, r = (n ? npcR(n) : 1) + 2.6, gy = gyAt(q.x, q.z, P().y + 2), H = Math.max(4, Math.min(18, (n ? n.y + npcH(n) : q.y) - gy)), hits = new Set(); let t = -(delay || 0), up = false;
  addFx({ dur: (delay || 0) + 1.0, up: dt => { t += dt; if (t < 0) return; if (!up) { up = true; SND.slam(0.9); shake(0.5); flash(q.x, gy + 1.5, q.z, 2, 16, 0.4);
      for (const sd of [1, -1]) { const bx = q.x + sx * sd * r + f.x * 1.4, bz = q.z + sz * sd * r + f.z * 1.4, lean = sd * -(r - (n ? npcR(n) : 0.4) - 0.5); ring(bx, gy + 0.1, bz, { c: 0x9a8468, k: 0xf0e6d4, r0: 0.4, r1: 3, dur: 0.4, wr: 0.25, a: 0.6 });
        for (const [N, rr, y0, h, s, dl] of [[5, 1.15, 0, 0.46, 1.7, 0], [3, 0.55, 0.3, 0.42, 1.4, 0.06], [1, 0, 0.6, 0.42, 1.05, 0.12]]) for (let i = 0; i < N; i++) { const a = i / N * TW + rnd(-0.3, 0.3), ln = lean * y0, k = spike(bx + sx * ln + Math.cos(a) * rr, bz + sz * ln + Math.sin(a) * rr, H * h * rnd(0.85, 1.1), s * rnd(0.85, 1.1), dl, 1.5 - dl); k.y += H * y0; k.q.setFromUnitVectors(_lx3.set(0, 1, 0), new V3(sx * lean + Math.cos(a) * 0.5, H, sz * lean + Math.sin(a) * 0.5).normalize()).multiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), rnd(0, TW))); if (y0) k.air = true; }
        for (let i = 0; i < 10; i++) puffs('岩', bx + rnd(-1.5, 1.5), gy + rnd(0, H * 0.6), bz + rnd(-1.5, 1.5), 0.7, { n: 1, r: 0.4 }); }
      const V = VF(); if (V && V.debris) for (let i = 0; i < 6; i++) V.debris(q.x + rnd(-2.5, 2.5), gy + rnd(0.5, H * 0.6), q.z + rnd(-2.5, 2.5), 0.4, false, 'rock'); }
    if (skyHit(q.x, q.z, (n ? npcR(n) : 0) + 2.2, gy, gy + H * sat(t / 0.18) + 2, '岩', hits) && n) shove(n, f.x, f.z); } });
}
/* 主角站的地方、往前跳過去的路上不可以冒岩石 */
const rockOk = (x, z, s) => { const p = P(), f = fwd(), dx = x - p.x, dz = z - p.z, al = dx * f.x + dz * f.z, lt = Math.abs(dx * f.z - dz * f.x); if (Math.hypot(dx, dz) < 2 + s * 0.6) return false; return !(skyUp() && al > -1 && lt < 1.5 + s * 0.6); };
/* 跳上天空、在最高點往目標砸過去的那一下（炎爆落、崩山墜） */
function airBurst(m, q) {
  const p = P(), el = m.d.el, c = new V3(p.x, p.y + 1.3, p.z), to = q.clone().sub(c), L = to.length(), t = L > 9 ? c.clone().addScaledVector(to, 9 / L) : q; SND.slam(0.8); shake(0.6);
  if (el === '炎') { bladeBlast(t.x, t.y, t.z); BX.stats.area++; } else { area(t.x, t.y, t.z, 6.5, { el, toss: 1, lift: 0 }); const V = VF(); if (V && V.debris && !(FPV.active() && L < 5)) for (let i = 0; i < 14; i++) V.debris(t.x + rnd(-1.5, 1.5), t.y + rnd(-1, 1), t.z + rnd(-1.5, 1.5), 0.6, false, 'rock'); }
  { const n = tgFly(); if (n) shove(n, n.x - p.x, n.z - p.z); } const f = to.normalize(), sd = new V3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), un = new V3().crossVectors(f, sd).normalize();
  if (FPV.active()) { const C = G.camera, cf = C.getWorldDirection(new V3()), cr = new V3(1, 0, 0).applyQuaternion(C.quaternion), cu = new V3(0, 1, 0).applyQuaternion(C.quaternion), l = cr.multiplyScalar(0.62).addScaledVector(cu, 0.78).normalize(), u = new V3().crossVectors(cf, l).normalize(); stayFx(slashGeo(2.9, 140, 0.9, el), el, C.position.clone().addScaledVector(cf, 7), new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(l, u, cf)).multiply(new Q4().setFromAxisAngle(_lx, (u.y < 0 ? 1 : -1) * FPT * DEG)), { dur: 0.44, hold: 0.1 }); }
  else stayFx(slashGeo(3.4, 150, 1.0, el), el, c.clone().addScaledVector(f, 1.6), new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(un, sd.clone().negate(), f)), { dur: 0.42, hold: 0.1, s0: 0.4, vel: f.clone().multiplyScalar(Math.max(3, Math.min(L, 9) * 6)) }); for (let i = 0; i < 14; i++) puffs(el, t.x + rnd(-2, 2), t.y + rnd(-2, 2), t.z + rnd(-2, 2), 0.7, { n: 1, r: 0.4 }); shards(el, t.x, t.y, t.z, 16, { r: 1.5, pow: 1.2 });
}

/* ---------- 各招式的特效與傷害 ---------- */
function at(dx, dy, dz) { const p = P(), f = fwd(); return new V3(p.x + f.x * dz + f.z * dx, p.y + dy, p.z + f.z * dz - f.x * dx); }
function splash(f, n) { const p = P(); for (let i = 0; i < 10 * n; i++) puffs('水', p.x + f.x * rnd(0.5, 2.5), p.y + rnd(0.3, 1.5), p.z + f.z * rnd(0.5, 2.5), 0.5, { n: 1, r: 1 }); }
function gather(m, dur) { // 大招前：屬性的粒子往刀身聚過來
  const d = m.d, el = d.el; addFx({ dur, up: () => { const p = P(); for (let i = 0; i < 3; i++) { const a = rnd(0, TW), r = rnd(1.2, 2.4), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = p.y + rnd(0.4, 2.2); const V = VF(); if (V && V.puff) V.puff('spark', { x, y, z, vx: (p.x - x) * 2.2, vy: (p.y + 1.6 - y) * 2.2, vz: (p.z - z) * 2.2, life: 0.42, s0: 0.05, s1: 0.02, a0: 0.9, a1: 0, c0: STY[el].k, c1: STY[el].c, drag: 0.2, stretch: 1.5 }); if (el === '炎' && i === 0) tongue(x, y, z, p.x - x, p.y + 1.9 - y, p.z - z, rnd(0.6, 1), rnd(0.12, 0.18), 0.4, { v: [(p.x - x) * 1.6, (p.y + 1.6 - y) * 1.6, (p.z - z) * 1.6], heat: 0.5, curl: 0.15 }); } } }); /* 細長的火花往刀身聚過來 */
}
function waterRing(m) { // 迴潮輪：轉一圈，水環往外擴散，環經過的人才算打到
  const p = P(), hits = new Set(), R = 9, cx = p.x, cz = p.z, cy = p.y;
  SND.qi('水', 1, true); BX.stats.forms[m.def.name] = (BX.stats.forms[m.def.name] || 0) + 0; if (skyUp()) { const q = skyPt(9); column('水', q.x, q.z, Math.max(6, Math.min(24, q.y - cy + 3)), 3.8, 1.5); } /* 天上有目標：再捲起一根水柱衝上去 */
  { const uni = { uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }, mat = shaderMat(RINGW_FS, VS, uni, false), mesh = new THREE.Mesh(ringWallGeo(), mat); mat.side = THREE.DoubleSide; mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.position.set(cx, cy - 0.05, cz);
    addFx({ mesh, dur: 0.78, up: (dt, k) => { const r = lerp(0.8, R, easeOut(sat(k / 0.8))), h = 1.35 * easeOut(sat(k / 0.18)) * (1 - 0.75 * smooth(0.35, 1, k)); mesh.scale.set(r, Math.max(0.03, h), r); uni.uA.value = 0.9 * sat(k / 0.05) * (1 - smooth(0.7, 1, k)); uni.uT.value += dt; uni.uL.value = 0.45 + 0.55 * (G.vfx ? G.vfx.lit : 1); } }); }
  ring(cx, cy + 0.9, cz, { c: 0x2a80e8, k: 0xd8f4ff, r0: 0.8, r1: R, dur: 0.62, wr: 0.07, a: 0.55, m: 0.5, up: (r, k) => {
    herd(a => { const d = Math.hypot(a.x - cx, a.z - cz); return d < r && d < R && !W.segHit(cx, cz, a.x, a.z); }, 0, 0, 5);
    for (const n of G.npcs) { if (n.hp <= 0 || hits.has(n) || n.removed || over(n, 2.6)) continue; const d = Math.hypot(n.x - cx, n.z - cz); if (d > r || d > R) continue; hits.add(n); if (W.segHit(cx, cz, n.x, n.z)) continue; hurtN(n, BX.D * (0.22 + 0.78 * (1 - d / R)), n.x - cx, n.z - cz, { el: '水', toss: 0.9, lift: 3 }); puffs('水', n.x, n.y + 1, n.z, 2, { n: 3 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const d = Math.max(0, Math.hypot(v.x - cx, v.z - cz) - v.spec.r * 0.8); if (d > r || d > R) continue; hits.add(v); hurtV(v, BX.D * (0.22 + 0.78 * (1 - d / R)), cx, cz, { k: 0.7 }); }
    for (let i = 0; i < 8; i++) { const a = rnd(0, TW); puffs('水', cx + Math.cos(a) * r * 1.08, cy + 0.6 + rnd(0, 0.6), cz + Math.sin(a) * r * 1.08, 1.2, { n: 1, r: 0.25 }); } } }); /* 水牆頂端被甩出去的水花 */
  ring(cx, cy + 0.08, cz, { c: 0x1d6fd8, k: 0xbfe8ff, r0: 0.5, r1: R * 0.85, dur: 0.8, wr: 0.3, a: 0.6, m: 0.6 });
  E.panic(cx, cz, 40, null, 'gun');
}
function tidalWave(m) { // 萬頃潮：一道浪牆往前推 40 公尺，經過的人和車都被捲起來
  const f = fwd(), p = P(), Wd = 10, Hh = 4.6, hits = new Set(), uni = { uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }, mat = shaderMat(WALL_FS, VS, uni, false), mesh = new THREE.Mesh(wallGeo(Wd * 1.12, Hh), mat); mat.uniforms.tS = TS; mat.side = THREE.DoubleSide; mat.depthWrite = true; const flip = Math.random() < 0.5 ? -1 : 1, mesh2 = new THREE.Mesh(mesh.geometry, mat); mesh2.scale.set(-0.62, 0.56, 0.6); mesh2.position.set(-2.1, 0, -1.5); mesh2.frustumCulled = false; mesh2.renderOrder = 10; mesh.add(mesh2); const sh = new THREE.Mesh(new THREE.PlaneGeometry(Wd * 1.25, 5.5), new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, vertexShader: VS, fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ vec2 p = (vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.02, 0.07, uA * 0.6 * smoothstep(1.0, 0.25, length(p))); }', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); sh.rotation.x = -PI / 2; sh.position.set(0, 0.14, -1.2); sh.renderOrder = 8.5; sh.frustumCulled = false; sh.ownGeo = true; mesh.add(sh); let lt = 0; /* 後面再跟一道小一點、往另一邊捲的浪 */
  mesh.frustumCulled = false; mesh.renderOrder = 9; const pos = new V3(p.x, p.y, p.z).addScaledVector(f, 2.6); mesh.rotation.y = S.yaw; const pit = skyUp() ? Math.min(S.pit, 1.15) : 0, cW = Math.cos(pit), sW = Math.sin(pit); if (pit) { mesh.rotation.order = 'YXZ'; mesh.rotation.x = -pit; sh.visible = false; pos.y += 0.4; } mesh.position.copy(pos);
  const spd = 19, life = 2.2; dim(0.5, 1.3, '水'); SND.qi('水', 1.2, true); shake(0.35); flash(pos.x, pos.y + 2, pos.z, 2.2, 18, 0.5);
  addFx({ mesh, dur: life, up: (dt, k) => {
    pos.addScaledVector(f, spd * dt * cW); if (pit) pos.y += spd * dt * sW; const gy = pit ? pos.y : gyAt(pos.x, pos.z, p.y + 2); mesh.position.set(pos.x, pit ? pos.y : Math.min(gy, p.y + 1) - 0.1, pos.z); const rise = easeOut(sat(k / 0.14)) * (1 - smooth(0.82, 1, k)); mesh.scale.set(flip, Math.max(0.02, rise), 1);
    uni.uA.value = 0.92 * sat(k / 0.06) * (1 - smooth(0.85, 1, k)); uni.uT.value += dt; uni.uL.value = 0.45 + 0.55 * (G.vfx ? G.vfx.lit : 1); sh.material.uniforms.uA.value = uni.uA.value; if ((lt -= dt) < 0) { lt = 0.12; flash(pos.x, pos.y + 2, pos.z, 1.6, 15, 0.3); }
    const side = new V3(f.z, 0, -f.x);
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1 && al > -1.6 && Math.abs(dx * side.x + dz * side.z) < Wd / 2 + 0.3 && (!pit || pos.y - a.y < 4); }, f.x, f.z, 9);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, hy = n.y + npcH(n) - pos.y, a0 = dx * f.x + dz * f.z, al = pit ? a0 * cW + hy * sW : a0, lt = dx * side.x + dz * side.z, rn = n.und && n.und.big ? npcR(n) : 0; if (al > 1.0 + rn || al < -1.6 - rn || Math.abs(lt) > Wd / 2 + 0.3 + rn) continue; if (pit ? Math.abs(hy * cW - a0 * sW - Hh / 2) > Hh / 2 + 1.2 + npcH(n) : over(n, Hh)) continue; hits.add(n); hurtN(n, BX.D, f.x, f.z, { el: '水', toss: 1.6, lift: 5 }); puffs('水', n.x, n.y + 1.2, n.z, 2, { n: 4 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > v.spec.r || al < -v.spec.r - 1.5 || Math.abs(lt) > Wd / 2 + v.spec.r * 0.6 || pit && pos.y - v.y > 4) continue; hits.add(v); hurtV(v, BX.D, pos.x - f.x * 4, pos.z - f.z * 4, { k: 1 }); }
    for (let i = 0; i < 3; i++) { const s = rnd(-0.52, 0.52) * Wd; puffs('水', pos.x + side.x * s - f.x * (1.9 - Math.abs(s) * 0.2), gy + rnd(0.1, 0.5), pos.z + side.z * s - f.z * (1.9 - Math.abs(s) * 0.2), 1.0, { n: 1, r: 0.35 }); } /* 浪腳下的水花 */
    for (let i = 0; i < 4; i++) { const s = rnd(-0.5, 0.5) * Wd, x = pos.x + side.x * s, z = pos.z + side.z * s; puffs('水', x + f.x * 0.8, mesh.position.y + Hh * rise * rnd(0.75, 1.05), z + f.z * 0.8, 0.7, { n: 1, r: 0.3 }); }
    if (W.rayHit(pos.x, (pit ? pos.y : p.y) + 1.5, pos.z, f.x * cW, sW, f.z * cW, 1.2, true) < 1.2) { for (let i = 0; i < 20; i++) puffs('水', pos.x + side.x * rnd(-5, 5), p.y + rnd(0.5, 4), pos.z + side.z * rnd(-5, 5), 0.7, { n: 1 }); return false; } // 撞到建築物：浪碎開
  } });
  E.panic(pos.x, pos.z, 60, null, 'gun'); G.crime && G.crime(6, pos.x, pos.z, { loud: true, kind: 'boom' });
}
/* 招式的爆炸（跟飛彈同一套）。第一人稱炸在眼前的時候：傷害一樣，畫面換一種畫法——火往前、往兩邊、往上噴，白光小一點，碎石不會飛到臉上 */
function bladeBlast(x, y, z) {
  const c = G.camera.position, V = VF(), p = P(), near = FPV.active() && Math.hypot(x - c.x, y - c.y, z - c.z) <= 8.5, wet = W.waterUnitAt && W.waterUnitAt(x, z);
  if (near || !A() || !A().blast) { const n = BX.stats.area; area(x, y, z, BX.R, { el: '炎', lift: 4 }); if (near) BX.stats.area = n; }
  else { const b0 = V && V.boom; if (b0 && !wet) V.boom = () => { V.stats.boom++; V.lastBoom = { x, y, z, R: BX.R, kind: 'blade', t: G.t }; }; try { A().blast(x, y, z, BX.R, BX.D, 'player', { noPlayer: true, kind: 'blade', skip: spare }); } finally { if (b0) V.boom = b0; } if (wet) return; } /* 傷害照飛彈那一套，畫面換成畫出來的火舌（炸在水面上時照舊是水花） */
  if (near) nearBoom(x, y, z); else farBoom(x, y, z);
}
function boomSound(x, z, v0) { const v = Sfx.vol ? Sfx.vol(x, z) : 1; Sfx.boom(v * 1.8 + 0.15); Sfx.noise(1.6, (v + 0.05) * 0.3, 3500, 'highpass'); void v0; }
const sparksOut = (x, y, z, n, sp, dir, grd) => { const V = VF(); for (let i = 0; i < n; i++) { const a = rnd(0, TW), e = rnd(-0.1, 1.3), s = rnd(0.35, 1) * sp, v = dir ? dir(rnd(-1.7, 1.7), rnd(0.1, 1.35), s) : { vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.sin(a) * Math.cos(e) * s }; V.puff('spark', Object.assign(v, { x, y: y + 0.4, z, grav: 9.8, drag: 1.1, life: rnd(0.4, 1.2), s0: rnd(0.045, 0.085), s1: 0.02, a0: 1, a1: 0.2, c0: 0xffe09a, c1: 0xff9030, c2: 0xb02800, stretch: 0.12, ground: grd, bounce: 0.4 })); } };
function farBoom(x, y, z) {
  const V = VF(), p = P(); if (!V || !V.puff) return; const gy = gyAt(x, z, y), low = y - gy < 3, dd = Math.hypot(x - p.x, z - p.z), far = dd > 90 ? 0.6 : 1; void far;
  V.light(x, y + 1.5, z, 4.5, 26, 0.5); V.puff('flare', { x, y: y + 0.6, z, life: 0.12, s0: 2, s1: 4.2, a0: 0.5, a1: 0, c0: 0xffd890, c1: 0xff8a30, drag: 0, must: true }); /* 光只有一小下、暖色的，不是整片白 */
  fireBurst(x, low ? gy : y, z, 1, { sky: !low }); sparksOut(x, y, z, 34, 20, null, low);
  for (let i = 0; i < 14; i++) V.puff('ember', { x: x + rnd(-1.5, 1.5), y: y + rnd(0.5, 2.5), z: z + rnd(-1.5, 1.5), vx: rnd(-2, 2), vy: rnd(1.5, 4.5), vz: rnd(-2, 2), drag: 0.8, buoy: 0.5, life: rnd(1, 2.4), s0: rnd(0.04, 0.07), s1: 0.015, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff5010, stretch: 0.5, delay: rnd(0.1, 0.5) });
  if (V.debris) for (let i = 0; i < 9; i++) V.debris(x, y + 0.3, z, 0.45, false, 'rock');
  if (low) { for (let i = 0; i < 12; i++) { const a = i / 12 * TW + rnd(-0.2, 0.2), s = rnd(8, 12); V.puff('dust', { x: x + Math.cos(a) * 0.8, y: gy + rnd(0.15, 0.4), z: z + Math.sin(a) * 0.8, vx: Math.cos(a) * s, vy: rnd(0.2, 0.9), vz: Math.sin(a) * s, drag: 3.2, life: rnd(0.9, 1.5), s0: 0.6, s1: rnd(2, 3.2), a0: 0.34, a1: 0, c0: 0xa89a82, c1: 0xbdb3a2 }); }
    V.decal('scorch', x, gy, z, { size: BX.R * 1.1, life: 90, fade: 12, alpha: 0.9 }); for (let i = 0; i < 4; i++) { const a = i / 4 * TW + rnd(-0.5, 0.5), r = rnd(1.2, 3.4), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(gyAt(X, Z, y) - gy) < 0.5) groundFire(X, Z, rnd(1.4, 2.4), rnd(0.55, 0.95), gyAt(X, Z, y)); } }
  boomSound(x, z); G.shake = Math.max(G.shake || 0, Math.min(1.6, 1.6 / (1 + dd / 14)));
}
function nearBoom(x, y, z) {
  const V = VF(), c = G.camera.position, p = P(); if (!V || !V.puff) return; const sky = y - p.y > 2.5; let dx = x - c.x, dy = sky ? y - c.y : 0, dz = z - c.z, L = Math.hypot(dx, dy, dz); if (L < 0.4) { const f = fwd(); dx = f.x; dy = 0; dz = f.z; L = 1; } dx /= L; dy /= L; dz /= L;
  const wd = W.rayHit(c.x, c.y, c.z, dx, dy, dz, 6, true), R = Math.max(2, Math.min(Math.max(L, 5), wd - 0.5)), k = Math.min(0.85, R / 5.6), X = c.x + dx * R, Z = c.z + dz * R, gy = sky ? c.y + dy * R - 0.6 : gyAt(X, Z, p.y + 1), ya = Math.atan2(dx, dz);
  const dir = (a, e, s) => ({ vx: Math.sin(ya + a) * Math.cos(e) * s, vy: Math.sin(e) * s, vz: Math.cos(ya + a) * Math.cos(e) * s }); /* a：離正前方多少；只往前面那半邊噴 */
  V.light(X, gy + 1.6, Z, 4, 22, 0.5); V.puff('flare', { x: X, y: gy + 0.8, z: Z, life: 0.12, s0: 1.2 * k, s1: 2.4 * k, a0: 0.42, a1: 0, c0: 0xffd890, c1: 0xff8a30, drag: 0, must: true });
  fireBurst(X, gy, Z, k, { ya, half: true, sky }); sparksOut(X, gy, Z, 34, 18, dir, !sky);
  if (!sky) { for (let i = 0; i < 9; i++) { const a = rnd(-1.5, 1.5), v = dir(a, 0.05, rnd(7, 10) * k); V.puff('dust', Object.assign(v, { x: X + rnd(-0.4, 0.4), y: gy + rnd(0.12, 0.35), z: Z + rnd(-0.4, 0.4), drag: 3, life: rnd(0.7, 1.2), s0: 0.45 * k, s1: 2.2 * k, a0: 0.3, a1: 0, c0: 0xa89a82, c1: 0xbdb3a2 })); }
    for (let i = 0; i < 4; i++) { const a = ya + rnd(-1.5, 1.5), r = rnd(0.8, 3.2) * k, gx = X + Math.sin(a) * r, gz = Z + Math.cos(a) * r; groundFire(gx, gz, rnd(1.4, 2.2), rnd(0.5, 0.85), gyAt(gx, gz, p.y + 1)); }
    if (V.decal) V.decal('scorch', X, gy, Z, { size: BX.R * 0.8, life: 90, fade: 12, alpha: 0.85 }); }
  boomSound(X, Z); shake(1.0);
}
function flameSlam(m) { // 炎爆落：落地那一刻炸開（跟飛彈同一套爆炸，火焰環往外推）
  const p = P(), f = fwd(), fp = FPV.active(), x = p.x + f.x * 1.2, z = p.z + f.z * 1.2, y = p.y + 0.4; bladeBlast(x, y, z);
  BX.stats.area++;
  if (fp) { slashWall(m, 3.3); const wd = W.rayHit(p.x, p.y + 0.8, p.z, f.x, 0, f.z, 6, true), L = Math.max(1.4, Math.min(4.4, wd - 0.6)); ring(p.x + f.x * L, p.y + 0.14, p.z + f.z * L, { c: 0xff5a10, k: 0xfff0a0, r0: 1, r1: 6.5, dur: 0.5, wr: 0.12, a: 0.5, m: 0.6 }); shake(0.7); SND.slam(1); return; }
  ring(x, p.y + 0.15, z, { c: 0xff5a10, k: 0xfff0a0, r0: 1.2, r1: 8, dur: 0.5, wr: 0.12, a: 0.5, m: 0.6 }); /* 地上只有細細一圈往外推，看得到柏油 */
  for (let i = 0; i < 9; i++) { const a = i / 9 * TW + rnd(-0.25, 0.25), r = rnd(3.4, 4.6), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, g = gyAt(X, Z, p.y + 1); if (Math.abs(g - p.y) > 0.7 || Math.hypot(X - G.camera.position.x, Z - G.camera.position.z) < 3.6) continue; tongue(X, g + 0.05, Z, Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7, rnd(1.2, 2), rnd(0.32, 0.46), rnd(0.4, 0.6), { v: [Math.cos(a) * 5, 0.5, Math.sin(a) * 5], curl: 0.5, heat: 0.5, delay: rnd(0.1, 0.2) }); if (i % 3 === 0) groundFire(X, Z, rnd(1.4, 2.2), rnd(0.5, 0.8), g); } /* 火環外緣跟著竄起來的一圈火 */
  slashWall(m, 1.9); shake(0.7); SND.slam(1);
}
/* 劈到地上的那一刀：正前方直直一道月牙（兩頭都收尖，離鏡頭夠遠，看得到整道） */
function slashWall(m, L) { const p = P(), f = fwd(), el = m.d.el, sd = new V3(f.z, 0, -f.x), wd = W.rayHit(p.x, p.y + 1.2, p.z, f.x, 0, f.z, L + 1, true), d = Math.max(0.9, Math.min(L, wd - 0.6)), un = new V3(0, 1, 0), q = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(un, sd.clone().negate(), f)); if (FPV.active()) q.multiply(_lq.setFromAxisAngle(_lx, 58 * DEG)); else q.premultiply(_lq.setFromAxisAngle(f, 34 * DEG)).multiply(_lq.setFromAxisAngle(_lx, 40 * DEG)); /* 正後方看才不會變成一根光柱 */ stayFx(slashGeo(2.9, 128, 1.0, FPV.active() ? null : el), el, new V3(p.x + f.x * (d + 0.9), p.y + 2.45, p.z + f.z * (d + 0.9)), q, { dur: 0.5, hold: 0.12, s0: 0.45, vel: f.clone().multiplyScalar(Math.max(2, 7 * Math.min(1, wd / 6))), delay: 0.05 }); shards(el, p.x + f.x * (d + 0.6), p.y + 1.4, p.z + f.z * (d + 0.6), 12, { f, r: 0.8, pow: 1.1 }); }
function phoenix(m) { // 鳳翼焚空：一隻火鳥（兩片翅膀＋身體）往前飛，燒穿路上所有人和車，飛到底或撞牆炸開
  const p = P(), pit = skyUp() ? Math.min(S.pit, 1.3) : 0, cW = Math.cos(pit), sW = Math.sin(pit), f0 = fwd(), f = new V3(f0.x * cW, sW, f0.z * cW), side = new V3(f0.z, 0, -f0.x), upv = new V3().crossVectors(f, side), g = new THREE.Group(), mats = [], hits = new Set();
  const mk = (R, span, w, h, c, k, rot, x, y, z) => { const mm = brushMat('炎', { c, k, plain: true }), me = new THREE.Mesh(slashGeo(R, span, 0.5 + w * 1.6), mm); void h; me.rotation.set(rot[0], rot[1], rot[2]); me.position.set(x, y, z); me.renderOrder = 10; g.add(me); mats.push(mm); return me; };
  const wl = new THREE.Group(), wr = new THREE.Group(); wl.position.set(0.35, 0.5, -0.2); wr.position.set(-0.35, 0.5, -0.2); g.add(wl, wr);
  /* 一邊翅膀五根羽毛，從肩膀往外散開，越後面越短、越往下垂；再加頭、脖子和三條尾羽 */
  for (let i = 0; i < 5; i++) for (const sd of [1, -1]) { const L = 2.5 - i * 0.3, me = mk(L, 96, 0.42 - i * 0.035, 0.4, [0xff6a18, 0xff5210, 0xf03c0a, 0xd82c08, 0xb82008][i], [0xfffbe0, 0xfff0b8, 0xffd880, 0xffb850, 0xff9038][i], [0, 0, 0], 0, 0, 0), an = 0.62 - i * 0.3; me.position.set(sd * Math.cos(an) * L * 0.72, Math.sin(an) * L * 0.72 + 0.1, -i * 0.28); me.rotation.set(0, sd * i * 0.14, sd * an); g.remove(me); (sd > 0 ? wl : wr).add(me); }
  mk(1.5, 80, 0.42, 0.6, 0xff8020, 0xffffff, [PI / 2, 0, 0], 0, 0.4, 0.4); const up = (R, sp, w, c, k, b, x, y, z) => mk(R, sp, w, 0, c, k, [-PI / 2, b, 0], x, y, z); up(0.95, 112, 0.1, 0xff7a18, 0xffffff, -PI / 2, -0.22, 1.5, 0.2); up(0.5, 92, 0.02, 0xff9020, 0xffffff, 0.45, 0.42, 2.36, 0.25); for (let i = 0; i < 3; i++) up(0.9, 52, -0.16, [0xffb030, 0xff6a18, 0xe03808][i], 0xfff0b8, -0.35 - i * 0.42, -0.2 - i * 0.1, 2.62 - i * 0.2, 0.2); const tail = new THREE.Group(); g.add(tail); for (const t of [up(2.7, 62, 0.1, 0xff5210, 0xffe8a0, PI / 2, 0.15, -1.35, -0.7), up(1.9, 88, 0.06, 0xe83a08, 0xffd080, PI * 0.72, 1.0, -0.95, -0.6), up(1.9, 88, 0.06, 0xe83a08, 0xffd080, -PI * 0.72, -1.0, -0.95, -0.6)]) tail.add(t);
  const pos = new V3(p.x, p.y + 1.6, p.z).addScaledVector(f, 2); g.position.copy(pos); g.rotation.order = 'YXZ'; g.rotation.set(-pit, S.yaw, 0); g.traverse(o => { o.frustumCulled = false; });
  const nose = FPV.active() ? Math.max(0, Math.min(4.5, W.rayHit(pos.x, pos.y, pos.z, f.x, f.y, f.z, 6, true) - 1.5)) : 0; let gone = 0; g.position.addScaledVector(f, nose); /* 第一人稱：火鳥從前面一點的地方冒出來，不要整隻貼在眼前（打人的位置不變） */
  dim(0.55, 1.1, '炎'); SND.qi('炎', 1.3, true); shake(0.4); flash(pos.x, pos.y, pos.z, 3, 22, 0.6); let ended = false, tf = 0;
  const boomAt = (bx, by, bz) => { if (ended) return; ended = true; bladeBlast(bx, by, bz); shake(0.6); SND.slam(0.9); };
  addFx({ mesh: g, dur: 1.9, up: (dt, k) => {
    const step = 24 * dt; if (W.rayHit(pos.x, pos.y, pos.z, f.x, f.y, f.z, step + 0.5, true) < step + 0.5) { boomAt(pos.x, pos.y, pos.z); return false; }
    pos.addScaledVector(f, step); gone += step; g.position.copy(pos).addScaledVector(f, nose * Math.max(0, 1 - gone / 10)); const fl = Math.sin(k * 30) * 0.22; wl.rotation.z = 0.12 + fl * 1.6; wr.rotation.z = -0.12 - fl * 1.6; tail.rotation.z = Math.sin(k * 22) * 0.12; g.position.y += 0.75 - fl * 0.5; const a = sat(k / 0.08); for (const mm of mats) { mm.uniforms.uA.value = a; mm.uniforms.uG.value = 0.3 + k * 12; mm.uniforms.uD.value = k < 0.8 ? -0.1 + 0.28 * Math.abs(Math.sin(k * 40 + mm.uniforms.uH.value * 9)) : -0.1 + 1.3 * (k - 0.8) / 0.2; } if (Math.random() < 0.8) shards('炎', pos.x + side.x * rnd(-3, 3), pos.y, pos.z + side.z * rnd(-3, 3), 1, { r: 0.5, pow: 0.8 });
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1.5 && al > -2.5 && Math.abs(dx * side.x + dz * side.z) < 4.2 && Math.abs(a.y + 1 - pos.y) < 3; }, f.x, f.z, 8);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, hy = n.y + npcH(n) - pos.y, rn = n.und && n.und.big ? npcR(n) : 0, al = dx * f.x + hy * f.y + dz * f.z, lt = dx * side.x + dz * side.z; if (al > 1.5 + rn || al < -2.5 - rn || Math.abs(lt) > 4.2 + rn || Math.abs(dx * upv.x + hy * upv.y + dz * upv.z) > 2 + npcH(n)) continue; hits.add(n); hurtN(n, BX.D, f.x, f.z, { el: '炎', toss: 1.2, lift: 4 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f0.x + dz * f0.z, lt = dx * side.x + dz * side.z; if (pos.y - v.y > 4.5) continue; if (al > v.spec.r + 1 || al < -v.spec.r - 2 || Math.abs(lt) > 4.2 + v.spec.r * 0.5) continue; hits.add(v); hurtV(v, BX.D, pos.x - f.x * 3, pos.z - f.z * 3, { k: 1 }); }
    for (tf += dt; tf > 0.022; tf -= 0.022) { if (nose && gone < 5) continue; const s = rnd(-1, 1), w = s * 3.1, b = rnd(0.2, 1.6), L = rnd(1.1, 2) * (1 - 0.35 * Math.abs(s)); tongue(pos.x + side.x * w - f.x * b, pos.y + 0.7 + Math.abs(s) * 0.9 - f.y * b, pos.z + side.z * w - f.z * b, -f.x + rnd(-0.15, 0.15), -f.y + rnd(-0.1, 0.35), -f.z + rnd(-0.15, 0.15), L, L * rnd(0.2, 0.27), rnd(0.35, 0.6), { v: [f.x * 7, f.y * 7 + 0.6, f.z * 7], curl: 0.35, heat: rnd(0.3, 0.8) }); if (Math.random() < 0.4) sparksOut(pos.x + side.x * w, pos.y + 0.4, pos.z + side.z * w, 1, 5, null, false); } /* 翅膀和身體後面拖著的火舌 */
    if (k > 0.97) boomAt(pos.x, pos.y - 0.6, pos.z);
  } });
  E.panic(pos.x, pos.z, 60, null, 'gun');
}
function dashUp(m) { // 閃步斬往天上：一瞬間閃到飛著的怪物旁邊，砍完再落下來
  const p = P(), q = skyPt(11), c = new V3(p.x, p.y + 1, p.z), to = q.clone().sub(c), L0 = to.length() || 1; to.multiplyScalar(1 / L0); const n0 = tgFly(); if (n0) { const h = Math.hypot(q.x - p.x, q.z - p.z) || 1, g = skyGap(n0), hx = h > 0.3 ? (q.x - p.x) / h : Math.sin(S.yaw), hz = h > 0.3 ? (q.z - p.z) / h : Math.cos(S.yaw); to.set(q.x - hx * g - c.x, q.y - (FPV.active() ? 0.9 : 0.3 + skyLow()) - c.y, q.z - hz * g - c.z); if (!FPV.active()) { const b = besideSky(n0); to.x = b.x - c.x; to.z = b.z - c.z; } } /* 停在牠面前、身體外面 */ else to.multiplyScalar(L0); const Le = to.length() || 1; to.multiplyScalar(1 / Le); const wd = W.rayHit(c.x, c.y, c.z, to.x, to.y, to.z, Le + 0.6, true), d = Math.max(1, Math.min(Le, 18, wd - 0.8)), e = c.clone().addScaledVector(to, d);
  m.dash = { x0: p.x, z0: p.z, x1: e.x, z1: e.z, y0: p.y, y1: Math.max(p.y, e.y - 1), t: 0, dur: 0.12 }; S.pit *= 0.35; if (n0) S.yaw = Math.atan2(n0.x - e.x, n0.z - e.z); SND.crack(0.9); flash(e.x, e.y, e.z, 2.5, 18, 0.35); const hits = new Set();
  for (const n of G.npcs.slice()) { if (n.hp <= 0 || n.removed || hits.has(n) || n.type === 'giver' || spare(n)) continue; const v = new V3(n.x - c.x, n.y + npcH(n) - c.y, n.z - c.z), al = sat(v.dot(to) / (d + 1.5)) * (d + 1.5), g = Math.hypot(v.x - to.x * al, Math.max(0, Math.abs(v.y - to.y * al) - npcH(n)), v.z - to.z * al); if (g > (n === n0 ? skyGap(n) + 4 : 2 + npcR(n))) continue; shove(n, v.x, v.z); hits.add(n); hurtN(n, BX.D, to.x, to.z, { el: '雷', toss: 0.9, lift: 1 }); puffs('雷', n.x, n.y + npcH(n), n.z, 2, { n: 4 }); }
  if (n0 && !hits.has(n0)) m.aft = () => { const a = P(), h = Math.hypot(n0.x - a.x, n0.z - a.z); launch({ d: m.d, yaw: Math.atan2(n0.x - a.x, n0.z - a.z), pit: Math.atan2(n0.y + npcH(n0) - a.y - 1.05, Math.max(0.5, h)), R: 2.4, span: 130, w: 0.3, h: 0.22, speed: 40, range: 40 }); }; /* 怪物太遠，閃過去還砍不到：改放一道劍氣追過去 */
  { const fpA = FPV.active(), sR = new V3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), a0 = c.clone().addScaledVector(to, fpA ? 0 : d * 0.3); for (let i = 0; i < 3; i++) { const o = fpA ? 0 : [-1.1, 1.1, 0][i]; bolt(a0.clone().addScaledVector(sR, o + rnd(-0.2, 0.2)).add(new V3(0, rnd(-0.4, 0.3), 0)), e.clone().addScaledVector(sR, o * 0.8).addScaledVector(to, fpA ? 0 : 1.2).add(new V3(0, rnd(-0.4, 0.4), 0)), { w: fpA ? 0.2 : 0.13, dur: 0.38, lv: 5, amp: 0.13, branch: 3 }); } } /* 第三人稱：電光走主角兩邊、從前面開始，不擋在鏡頭和人中間 */
  const sd = new V3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), un = new V3().crossVectors(to, sd).normalize(), qd = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sd, un, to)), ro = new Q4(); dim(0.5, 0.75, '雷');
  if (!FPV.active()) stayFx(slashGeo(2.6, 120, 0.5), '雷', e.clone().addScaledVector(to, 2.2), qd.clone().multiply(ro.setFromAxisAngle(new V3(0, 0, 1), 0.45)), { delay: 0.13, dur: 0.42, hold: 0.1 });
  shards('雷', e.x, e.y, e.z, 12, { r: 1.2, pow: 1.3 }); for (let i = 0; i < 14; i++) { const t = i / 13; puffs('雷', lerp(c.x, e.x, t), lerp(c.y, e.y, t), lerp(c.z, e.z, t), 0.6, { n: 1, r: 0.3 }); } E.panic(p.x, p.z, 40, null, 'gun');
}
function dash(m, L) { if (skyUp()) return dashUp(m); // 閃步斬：一瞬間衝出去 12 公尺，路線上 1.6 公尺內的都被砍
  const p = P(), f = fwd(), wd = W.rayHit(p.x, p.y + 1, p.z, f.x, 0, f.z, L + 0.6, true), d = Math.max(0, Math.min(L, wd - 0.6)), x0 = p.x, z0 = p.z, x1 = x0 + f.x * d, z1 = z0 + f.z * d;
  m.dash = { x0, z0, x1, z1, t: 0, dur: 0.1 }; SND.crack(0.8); flash(x0, p.y + 1, z0, 2.5, 18, 0.35);
  const side = new V3(f.z, 0, -f.x);
  herd(a => { const dx = a.x - x0, dz = a.z - z0, al = dx * f.x + dz * f.z; return al > -0.5 && al < d + 1.2 && Math.abs(dx * side.x + dz * side.z) < 1.9 && Math.abs(a.y - p.y) < 2.5; }, f.x, f.z);
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed) continue; const dx = n.x - x0, dz = n.z - z0, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al < -0.5 || al > d + 1.2 || Math.abs(lt) > 1.6 + npcR(n)) continue; if (Math.abs(n.y - p.y) > 2.5) continue; hurtN(n, BX.D, side.x * Math.sign(lt || 1), side.z * Math.sign(lt || 1), { el: '雷', toss: 0.9, lift: 2.5 }); puffs('雷', n.x, n.y + 1.1, n.z, 2, { n: 4 }); }
  for (const v of G.vehicles) { if (v.dead) continue; const dx = v.x - x0, dz = v.z - z0, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al < -v.spec.r || al > d + v.spec.r || Math.abs(lt) > 1.6 + v.spec.r * 0.7) continue; hurtV(v, BX.D, x0, z0, { k: 0.8 }); }
  for (let i = 0; i < 4; i++) bolt(new V3(x0 + rnd(-0.3, 0.3), p.y + rnd(0.4, 1.6), z0 + rnd(-0.3, 0.3)), new V3(x1, p.y + rnd(0.5, 1.6), z1), { w: i ? 0.075 : 0.13, dur: 0.34, lv: 6, amp: 0.15, branch: 4, tip: 2 }); /* 閃過去留下的電：細、折、兩頭收尖，不是一根一根的光管 */
  { const qd = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, new V3(0, 1, 0), f)), ro = new Q4(), fpA = FPV.active(), ahead = fpA ? 5.2 : 0.5, k6 = fpA ? 0.8 : 1; dim(0.5, 0.75, '雷');
    stayFx(slashGeo(3.6 * k6 * (por() ? 0.62 : 1), 130, por() ? 0.55 : 0.8), '雷', new V3(x1, p.y + 1.25, z1).addScaledVector(f, ahead), qd.clone().multiply(ro.setFromAxisAngle(new V3(0, 0, 1), -0.3)).multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), fpA ? -0.7 : -0.6)), { delay: 0.06, dur: 0.46, hold: 0.12 });
    stayFx(slashGeo(2.7 * k6 * (por() ? 0.62 : 1), 120, por() ? 0.34 : 0.45), '雷', new V3(x1, p.y + 1.35, z1).addScaledVector(f, ahead + 0.5), qd.clone().multiply(ro.setFromAxisAngle(new V3(0, 0, 1), 0.42)).multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), fpA ? -0.7 : -0.6)), { delay: 0.13, dur: 0.42, hold: 0.1 });
    shards('雷', x1 + f.x * 1.5, p.y + 1.2, z1 + f.z * 1.5, 10, { r: 1.2, pow: 1.3 }); }
  for (let i = 0; i < 16; i++) { const t = i / 15; puffs('雷', lerp(x0, x1, t), p.y + rnd(0.3, 1.8), lerp(z0, z1, t), 0.6, { n: 1, r: 0.3 }); }
  E.panic(x1, z1, 40, null, 'gun');
}
function chainLightning(q, n0, v0) { // 連環雷：打中第一個之後，雷往附近 12 公尺內的人、車跳，最多再跳 4 個
  if (q.chained) return; q.chained = true; let last = n0 || v0, hops = 0; const hit = new Set([last]);
  const lp = o => new V3(o.x, (o.y || 0) + 1.1, o.z);
  const hop = () => { if (hops >= 4) return; let best = null, bd = 12; if (G.horde && G.horde.list.length) G.horde.foe(last, 12, true);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hit.has(n) || q.hits.has(n) || n.type === 'giver' || spare(n)) continue; const d = Math.hypot(n.x - last.x, n.z - last.z); if (d < bd && !W.segHit(last.x, last.z, n.x, n.z)) { bd = d; best = n; } }
    if (!best) for (const v of G.vehicles) { if (v.dead || hit.has(v) || q.hits.has(v) || spare(v)) continue; const d = Math.hypot(v.x - last.x, v.z - last.z); if (d < bd) { bd = d; best = v; } }
    if (!best) return; hit.add(best); q.hits.add(best); hops++; bolt(lp(last), lp(best), { w: 0.26, dur: 0.36, lv: 4, amp: 0.22, branch: 2 }); SND.crack(0.4 * vol(best.x, best.z));
    if (best.spec) hurtV(best, BX.D, last.x, last.z, { k: 0.6 }); else hurtN(best, BX.D, best.x - last.x, best.z - last.z, { el: '雷', toss: 0.6 });
    puffs('雷', best.x, (best.y || 0) + 1.1, best.z, 2, { n: 3 }); last = best; BX.stats.chain = (BX.stats.chain || 0) + 1; setTimeout(hop, 70); };
  setTimeout(hop, 60);
}
function skyStrike(m, i) { // 九天鼓：七道雷從天上打下來，先打前面的敵人，沒有就打前方
  const p = P(), f = fwd(); m.used = m.used || new Set(); let tgt = null, bd = 28; if (!indoor() && G.horde && G.horde.list.length) G.horde.foe({ x: p.x + f.x * 13, z: p.z + f.z * 13 }, 13, true);
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed || m.used.has(n) || n.type === 'giver' || spare(n) || !n.und && over(n, 2.5)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > bd || (dx * f.x + dz * f.z) < -2) continue; const hostile = n.und || n.type === 'cop' || n.gang || n.aggr || n.state === 'fight'; const sc = d - (hostile ? 12 : 0); if (!tgt || sc < tgt.sc) tgt = { n, sc }; }
  let rk = 1; { const fl = tgFly() || m.flyT; if (fl && !fl.removed && fl.hp > 0 && over(fl, 1.5) && (S.pit > 0.3 || m.flyT)) { rk = m.flyT ? 0.5 : 1; m.flyT = fl; tgt = { n: fl, sc: -99 }; } } /* 往上瞄著飛的怪物：七道雷全部劈在牠身上，不劈路邊 */
  if (tgt && (tgt.n.und || m.flyT) && over(tgt.n, 1.5)) { const n = tgt.n, rr = Math.min(1.3, npcR(n)) * 0.7, y = n.y + npcH(n) * rnd(0.8, 1.2); m.used.add(n); bolt(boltTop(n.x, y, n.z, 34), new V3(n.x, y, n.z), { w: 0.66, dur: 0.42, lv: 5, amp: 0.25, branch: 5 }); bolt(new V3(n.x, y, n.z), new V3(n.x + rnd(-1.5, 1.5), gyAt(n.x, n.z, p.y + 2), n.z + rnd(-1.5, 1.5)), { w: 0.24, dur: 0.34, lv: 4, amp: 0.3, branch: 2 }); flash(n.x, y, n.z, 4, 30, 0.35); for (let k = 0; k < 8; k++) puffs('雷', n.x, y, n.z, 0.7, { n: 1, r: 0.8 }); shards('雷', n.x, y, n.z, 10, { r: 0.8, pow: 1.2 }); const hs = new Set([n]); void rr; hurtN(n, BX.D * rk, n.x - p.x, n.z - p.z, { el: '雷', toss: 0.7, lift: 2 }); area(n.x, y, n.z, 5, { el: '雷', toss: 0.7, lift: 2, hits: hs }); SND.crack(0.9 * vol(n.x, n.z) + 0.3); shake(0.3); return; } /* 飛在天上的 */
  let x, z; if (tgt) { m.used.add(tgt.n); x = tgt.n.x; z = tgt.n.z; } else { let vb = null; for (const v of G.vehicles) { if (v.dead || m.used.has(v) || spare(v)) continue; const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz); if (d < 24 && dx * f.x + dz * f.z > 0 && (!vb || d < vb.d)) vb = { v, d }; } if (vb) { m.used.add(vb.v); x = vb.v.x; z = vb.v.z; } else { const a = S.yaw + rnd(-0.6, 0.6), r = rnd(6, 20); x = p.x + Math.sin(a) * r; z = p.z + Math.cos(a) * r; } }
  const gy = gyAt(x, z, p.y + 2); bolt(boltTop(x, gy, z, 45), new V3(x, gy + 0.05, z), { w: 0.66, dur: 0.42, lv: 5, amp: 0.25, branch: 6 }); flash(x, gy + 4, z, 4, 30, 0.35);
  ring(x, gy + 0.1, z, { c: 0xffd21a, k: 0xffffff, r0: 0.3, r1: 4.5, dur: 0.4, wr: 0.3, a: 1.2, m: 0.2 }); const V = VF(); if (V && V.decal) V.decal('scorch', x, gy, z, { size: 2.4, life: 40, alpha: 0.75 });
  for (let k = 0; k < 10; k++) puffs('雷', x, gy + 0.3, z, 0.6, { n: 1, r: 0.6 }); area(x, gy + 0.8, z, 4.2, { el: '雷', toss: 0.7, lift: 4 }); SND.crack(0.9 * vol(x, z) + 0.3); shake(0.3);
}
function tornado(m) { // 旋風捲：前面 5 公尺生出龍捲風，慢慢往前走，把人和車捲上天
  const f = fwd(), p = P(), pos = new V3(p.x, p.y, p.z).addScaledVector(f, 5), g = new THREE.Group(), mats = [], hits = new Set(); let hf = 1; if (skyUp()) { const q = skyPt(10); pos.set(q.x, p.y, q.z).addScaledVector(f, -2); hf = Math.max(1.2, Math.min(2.6, (q.y - p.y + 3.5) / 8.6)); } /* 天上有目標：捲得更高，把牠捲進去 */
  const st = STY['風'], uni = { uC: { value: RAW(new THREE.Color(), st.c) }, uK: { value: RAW(new THREE.Color(), st.k) }, uN: { value: RAW(new THREE.Color(), st.n) }, uA: { value: 0 }, uD: { value: -0.1 }, uT: { value: rnd(0, 5) } }, me = new THREE.Mesh(twistGeo(), shaderMat(TWIST_FS, TWIST_VS, uni, false)); me.frustumCulled = false; me.renderOrder = 10; g.add(me); mats.push(uni); dim(0.5, 1.6, '風');
  g.position.copy(pos); SND.qi('風', 1.3, true); E.panic(pos.x, pos.z, 50, null, 'gun');
  addFx({ mesh: g, dur: 2.6, up: (dt, k) => {
    pos.addScaledVector(f, 4 * dt); g.position.set(pos.x, gyAt(pos.x, pos.z, p.y + 1), pos.z); uni.uA.value = sat(k / 0.06); uni.uT.value += dt; uni.uD.value = k < 0.72 ? -0.1 : -0.1 + 1.3 * (k - 0.72) / 0.28; me.scale.set(0.5 + 0.5 * easeOut(sat(k / 0.16)), hf * easeOut(sat(k / 0.14)), 0.5 + 0.5 * easeOut(sat(k / 0.16))); if (Math.random() < 0.8) { const an = rnd(0, TW), y = rnd(0.3, 7), r = 0.6 + y * 0.42; shards('風', pos.x + Math.cos(an) * r, g.position.y + y, pos.z + Math.sin(an) * r, 1, { f: { x: -Math.sin(an) * 1.5, z: Math.cos(an) * 1.5 }, r: 0.2 }); }
    herd(a => Math.hypot(pos.x - a.x, pos.z - a.z) < 5, f.z, -f.x, 8);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || spare(n) || over(n, 8.8 * hf)) continue; const dx = pos.x - n.x, dz = pos.z - n.z, d = Math.hypot(dx, dz) - (n.und && n.und.big ? npcR(n) : 0); if (d > 5) continue;
      if (!hits.has(n)) { hits.add(n); if (n.type !== 'giver' && !(n.und && n.und.big)) { n.vx = dx / (d + 0.1) * 3 + f.z * 6; n.vz = dz / (d + 0.1) * 3 - f.x * 6; n.vy = 9; n.air = true; n.y += 0.1; } E.hurtNPC(n, BX.D, 'player', 'blade', -dx / (d + 0.1), -dz / (d + 0.1)); BX.stats.hitN++; BX.lastHit = { n, dmg: BX.D, raw: BX.D, t: G.t, und: !!n.und, el: '風' }; } }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const d = Math.max(0, Math.hypot(pos.x - v.x, pos.z - v.z) - v.spec.r * 0.6); if (d > 4.5 || spare(v)) continue; hits.add(v); hurtV(v, BX.D, pos.x, pos.z, { k: 1 }); if (!v.dead && A() && A().toss && !(v.spec.armor > 1) && !v.spec.big) A().toss(v, pos.x - f.x, pos.z - f.z, 0.9); }
    for (let i = 0; i < 4; i++) { const an = rnd(0, TW), r = rnd(0.5, 3.5), y = rnd(0, 8); const V = VF(); if (V && V.puff) V.puff(i ? 'mist' : 'dust', { x: pos.x + Math.cos(an) * r, y: g.position.y + y, z: pos.z + Math.sin(an) * r, vx: -Math.sin(an) * 8, vy: 3, vz: Math.cos(an) * 8, life: 0.5, s0: 0.4, s1: 1.4, a0: i ? 0.3 : 0.45, a1: 0, c0: i ? 0xeafff2 : 0xb0a080, drag: 1, unlit: true }); }
  } });
}
function quakeLine(m) { // 裂地斬：一條裂縫往前跑 22 公尺，岩石尖刺一根根冒出來，經過的人被頂上天
  const f = fwd(), p = P(), side = new V3(f.z, 0, -f.x), pos = new V3(p.x, p.y, p.z).addScaledVector(f, 1.9), hits = new Set(), skyL = skyUp(); let dist = 0, next = 0, flip = 1;
  if (skyUp()) fangs(skyPt(10), tgFly(), 0.16); /* 天上有目標：岩石從兩邊往上夾 */
  SND.slam(0.8); shake(0.45); flash(pos.x, p.y + 0.5, pos.z, 2, 14, 0.4); ring(pos.x, p.y + 0.1, pos.z, { c: 0x9a8468, k: 0xfff0d0, r0: 0.3, r1: 3, dur: 0.35, wr: 0.4, a: 0.9 });
  addFx({ dur: 1.0, up: (dt) => {
    const step = 24 * dt; if (dist > 22) return false; if (W.rayHit(pos.x, p.y + 0.6, pos.z, f.x, 0, f.z, step + 0.4, true) < step + 0.4) { for (let i = 0; i < 4; i++) spike(pos.x + rnd(-0.8, 0.8), pos.z + rnd(-0.8, 0.8), rnd(1.2, 2.2), rnd(0.6, 1), 0, 1.4); return false; }
    pos.addScaledVector(f, step); dist += step;
    while (next <= dist) { const s = flip * (skyL ? rnd(1.8, 2.8) : rnd(0.2, 1.0)); flip = -flip; if (next < 0.6) { next += 0.6; continue; } spike(pos.x + side.x * s, pos.z + side.z * s, rnd(1.3, 2.6) * (1 - next / 40), rnd(0.65, 1.1), 0, 1.5); puffs('岩', pos.x, gyAt(pos.x, pos.z) + 0.3, pos.z, 0.8, { n: 1, r: 0.4 }); next += 1.3; }
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1 && al > -step - 1 && Math.abs(dx * side.x + dz * side.z) < 2.5; }, f.x, f.z, 6);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > 1 || al < -step - 1 || Math.abs(lt) > 2.2 + npcR(n) || over(n, 2.8)) continue; hits.add(n); hurtN(n, BX.D, f.x * 0.3, f.z * 0.3, { el: '岩', toss: 1, lift: 7 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > v.spec.r || al < -v.spec.r - step || Math.abs(lt) > 2.2 + v.spec.r * 0.6) continue; hits.add(v); hurtV(v, BX.D, v.x - f.x * 0.5, v.z - f.z * 0.5, { k: 0.9 }); }
  } });
  E.panic(pos.x, pos.z, 45, null, 'gun');
}
/* 冒出來的岩石不可以擋在鏡頭和人物中間：靠鏡頭那一側的矮很多（第一人稱不用管） */
const camLow = (x, z) => { const C = G.camera, p = P(); if (FPV.active() || !C) return 1; const cx = C.position.x - p.x, cz = C.position.z - p.z, L = Math.hypot(cx, cz) || 1, dx = x - p.x, dz = z - p.z, al = (dx * cx + dz * cz) / L; return al > 0 && al < L + 2.5 ? lerp(0.28, 1, smooth(0.9, 2.8, Math.abs(dx * cz - dz * cx) / L)) : 1; };
function spikeRing(m) { // 岩牙陣：刀插進地面，一圈一圈的岩牙往外冒
  const p = P(), f = fwd(), cx = p.x + f.x * 0.4, cz = p.z + f.z * 0.4;
  if (skyUp()) { const q = skyPt(8), n = tgFly(); fangs(q, n, 0.1); } /* 天上有目標：岩石從兩邊往上夾 */
  SND.slam(0.9); shake(0.5); flash(cx, p.y + 0.4, cz, 2.2, 14, 0.45);
  [2.9, 4.1, 5.4, 6.7].forEach((r, i) => { const n = Math.round(r * 3.2); for (let k = 0; k < n; k++) { const a = k / n * TW + rnd(-0.12, 0.12) + i; const sx = cx + Math.cos(a) * r, sz = cz + Math.sin(a) * r, lo = camLow(sx, sz); if (!rockOk(sx, sz, 0.9)) continue; spike(sx, sz, rnd(1.2, 2.3) * (1 - i * 0.1) * lo, rnd(0.6, 1.0) * lerp(0.6, 1, lo), i * 0.07, 1.6 - i * 0.1); } });
  for (let i = 0; i < 24; i++) { const a = rnd(0, TW), r = rnd(1, 6.5); puffs('岩', cx + Math.cos(a) * r, p.y + 0.3, cz + Math.sin(a) * r, 0.6, { n: 1, r: 0.3 }); }
  ring(cx, p.y + 0.1, cz, { c: 0x9a8468, k: 0xfff0d0, r0: 0.5, r1: 7.5, dur: 0.45, wr: 0.25, a: 1 });
  area(cx, p.y + 0.8, cz, 7.5, { el: '岩', toss: 0.9, lift: 6 });
}
function crater(m) { // 崩山墜：從空中砸下來，地面炸出大坑，一圈大岩石，所有東西被震飛
  const p = P(), cx = p.x, cz = p.z, gy = gyAt(cx, cz, p.y + 1);
  SND.slam(1.2); setTimeout(() => SND.slam(0.6), 120); shake(1.0); flash(cx, gy + 1, cz, 4, 26, 0.6);
  [3.2, 5.2, 7.4, 9.2].forEach((r, i) => { const n = Math.round(r * 2.6); for (let k = 0; k < n; k++) { const a = k / n * TW + rnd(-0.15, 0.15); const sx = cx + Math.cos(a) * r, sz = cz + Math.sin(a) * r, lo = camLow(sx, sz); if (!rockOk(sx, sz, 1.2)) continue; spike(sx, sz, rnd(1.6, 2.9) * (1 - i * 0.15) * lo, rnd(0.9, 1.5) * (1 - i * 0.1) * lerp(0.6, 1, lo), i * 0.05, 2.0); } });
  const V = VF(); if (V) { if (V.debris) { const fp = FPV.active(), f = fwd(), o = fp ? 6 : 0; for (let i = 0; i < (fp ? 9 : 18); i++) V.debris(cx + f.x * o + rnd(-1.5, 1.5), gy + 0.5, cz + f.z * o + rnd(-1.5, 1.5), fp ? 0.4 : 0.55, false, 'rock'); } if (V.decal) { V.decal('scorch', cx, gy, cz, { size: 7, life: 60, alpha: 0.7 }); V.decal('ring', cx, gy, cz, { size: 9, life: 40, alpha: 0.5 }); } }
  for (let i = 0; i < 40; i++) { const a = rnd(0, TW), r = rnd(0.5, 9); puffs('岩', cx + Math.cos(a) * r, gy + rnd(0.2, 1.5), cz + Math.sin(a) * r, 0.6, { n: 1, r: 0.3 }); }
  ring(cx, gy + 0.12, cz, { c: 0xa08a70, k: 0xf0e6d4, r0: 0.6, r1: 11, dur: 0.6, wr: 0.22, a: 1.2 }); ring(cx, gy + 0.17, cz, { c: 0x857666, k: 0xffe8c8, r0: 0.4, r1: 7, dur: 0.45, wr: 0.45, a: 0.7 });
  slashWall(m, FPV.active() ? 3.3 : 1.9); area(cx, gy + 0.8, cz, 10, { el: '岩', toss: 1.2, lift: 7 });
}
/* 打天上的怪物：砸完人掉下來，最後那一下炸在怪物身上（不是地上）；地上只有落地的一圈灰 */
function softLand(m) { const p = P(), el = m.d.el, n = m.leap.fly, gy = gyAt(p.x, p.z, p.y + 1); ring(p.x, gy + 0.1, p.z, { r0: 0.4, r1: 2.6, dur: 0.32, wr: 0.16, a: 0.4, c: 0x9a8a74, k: 0xe8dcc4 }); for (let i = 0; i < 6; i++) puffs(el === '炎' ? '岩' : el, p.x + rnd(-0.8, 0.8), gy + 0.2, p.z + rnd(-0.8, 0.8), 0.5, { n: 1, r: 0.3 }); SND.slam(0.45); shake(0.2); if (n && !n.removed && n.hp > 0) skyFinish(m, n); }
function skyFinish(m, n) { const el = m.d.el, x = n.x, y = n.y + npcH(n), z = n.z, r = Math.min(1.6, npcR(n)); SND.slam(1); shake(0.6);
  if (el === '炎') { bladeBlast(x, y, z); BX.stats.area++; for (let i = 0; i < 8; i++) { const a = i / 8 * TW; tongue(x + Math.cos(a) * r, y - 0.4, z + Math.sin(a) * r, Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6, rnd(1.6, 2.6), rnd(0.4, 0.6), rnd(0.4, 0.6), { v: [Math.cos(a) * 3, 3, Math.sin(a) * 3], curl: 0.4, heat: 0.6, delay: rnd(0, 0.12) }); } }
  else { flash(x, y, z, 3, 22, 0.45); area(x, y, z, 5.5, { el, toss: 1, lift: 0 }); const V = VF(); if (V && V.debris) for (let i = 0; i < 16; i++) { const a = rnd(0, TW); V.debris(x + Math.cos(a) * r, y + rnd(-0.6, 1.2), z + Math.sin(a) * r, 0.55, false, 'rock'); } for (let i = 0; i < 18; i++) puffs('岩', x + rnd(-2, 2), y + rnd(-1, 1.6), z + rnd(-2, 2), 0.8, { n: 1, r: 0.4 }); }
  shards(el, x, y, z, 18, { r: 1.4, pow: 1.4 }); }
function flameLand(m) { flameSlam(m); }
function vanish(m) { // 朧影：化成霧消失，出現在最近的敵人背後
  const p = P(), f = fwd(); let tgt = null, bd = 16;
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed || n.type === 'giver' || spare(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > bd || d < 1) continue; if ((dx * f.x + dz * f.z) / d < 0.2) continue; if (W.segHit(p.x, p.z, n.x, n.z) || over(n, 2.5)) continue; bd = d; tgt = n; }
  const fl = tgFly(); if (fl) { const c = new V3(p.x, p.y + 1.2, p.z), to = new V3(fl.x, fl.y + npcH(fl), fl.z).sub(c), L = to.length() || 1; to.multiplyScalar(1 / L); if (L < 26 && W.rayHit(c.x, c.y, c.z, to.x, to.y, to.z, L, true) > L - 1.5) { const h = Math.hypot(to.x, to.z) || 1, r = skyGap(fl); for (let i = 0; i < 14; i++) puffs('霞', p.x, p.y + rnd(0.2, 1.8), p.z, 0.8, { n: 1, r: 0.5 }); m.tele = { x0: p.x, z0: p.z, x1: fl.x - to.x / h * r, z1: fl.z - to.z / h * r, ...(b => ({ x1: b.x, z1: b.z }))(besideSky(fl)), y1: Math.max(p.y, FPV.active() ? fl.y + npcH(fl) - 1.6 - Math.tan(Math.max(0, Math.min(0.9, -G.cam.pitch))) * r : fl.y + Math.min(npcH(fl), 2.2) - 1.1 - skyLow()), tgt: fl }; S.yaw = Math.atan2(fl.x - m.tele.x1, fl.z - m.tele.z1); S.pit = 0; m.hide = 0.16; SND.qi('霞', 0.9); for (let i = 0; i < 12; i++) puffs('霞', lerp(p.x, fl.x, i / 11), lerp(p.y + 1, fl.y + 1, i / 11), lerp(p.z, fl.z, i / 11), 0.5, { n: 1, r: 0.3 }); return; } } /* 天上的怪物：直接出現在牠面前（出現在背後的話，鏡頭會卡進牠的身體，看不到主角） */
  for (let i = 0; i < 14; i++) puffs('霞', p.x, p.y + rnd(0.2, 1.8), p.z, 0.8, { n: 1, r: 0.5 });
  let x, z; if (tgt) { const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz); x = tgt.x + dx / d * 1.3; z = tgt.z + dz / d * 1.3; S.yaw = Math.atan2(-dx, -dz); }
  else { const wd = W.rayHit(p.x, p.y + 1, p.z, f.x, 0, f.z, 9, true), d = Math.max(0, Math.min(8, wd - 0.6)); x = p.x + f.x * d; z = p.z + f.z * d; }
  if (W.rayHit(p.x, p.y + 1, p.z, x - p.x, 0, z - p.z, 1, true) < 1) { const d = Math.hypot(x - p.x, z - p.z); x = p.x + (x - p.x) * 0.5; z = p.z + (z - p.z) * 0.5; void d; }
  m.tele = { x0: p.x, z0: p.z, x1: x, z1: z, tgt }; m.hide = 0.16; SND.qi('霞', 0.9);
  for (let i = 0; i < 10; i++) { const t = i / 9; puffs('霞', lerp(p.x, x, t), p.y + rnd(0.3, 1.6), lerp(p.z, z, t), 0.5, { n: 1, r: 0.3 }); }
}
function shadowCut(m) {
  const p = P(), f = fwd(), cx = p.x + f.x * 1.2, cz = p.z + f.z * 1.2, hits = new Set();
  if (m.tele && m.tele.tgt && m.tele.tgt.hp > 0) { const n = m.tele.tgt; hits.add(n); hurtN(n, BX.D, n.x - p.x, n.z - p.z, { el: '霞', toss: 1 }); shove(n, n.x - p.x, n.z - p.z); }
  for (const n of G.npcs) { if (hits.has(n) || n.hp <= 0 || n.removed) continue; if (Math.hypot(n.x - cx, n.z - cz) > 2.8 + npcR(n) || Math.abs(n.y + npcH(n) - p.y - 1) > npcH(n) + 2.2) continue; hits.add(n); hurtN(n, BX.D, n.x - p.x, n.z - p.z, { el: '霞', toss: 1 }); }
  for (const v of G.vehicles) { if (v.dead) continue; if (Math.max(0, Math.hypot(v.x - cx, v.z - cz) - v.spec.r * 0.7) > 2.8) continue; hurtV(v, BX.D, p.x, p.z, { k: 0.8 }); }
  launch({ d: m.d, n: m.def.segs[1].arc.n, R: 2.3, span: 140, w: 0.26, h: 0.22, speed: 30, range: 22 }); SND.qi('霞', 1, true);
  for (let i = 0; i < 12; i++) puffs('霞', cx, p.y + rnd(0.3, 1.8), cz, 0.6, { n: 1, r: 1.2 });
}
function mistDome(m) { // 霞月千斬：霧的圓頂罩住周圍，裡面一道道刀光，最後升起一彎月
  const p = P(), cx = p.x, cz = p.z, gy = p.y, R = 8.5, uni = { uC: { value: new THREE.Color(0x8c7de0) }, uA: { value: 0 }, uT: { value: 0 } }, mat = shaderMat(DOME_FS, DOME_VS, uni, false), mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16, 0, TW, 0, PI / 2), mat);
  mesh.ownGeo = true; mesh.position.set(cx, gy, cz); mesh.frustumCulled = false; mesh.renderOrder = 9; let acc = 0; const hits = m.domeHits = new Set();
  const tall = skyUp(); dim(0.55, 1.2, '霞'); SND.qi('霞', 1.2, true); E.panic(cx, cz, 50, null, 'gun');
  addFx({ mesh, dur: 1.6, up: (dt, k) => { const r = R * easeOut(sat(k / 0.18)); mesh.scale.set(r, r * (tall ? 1.55 : 0.62), r); uni.uA.value = sat(k / 0.1) * (1 - smooth(0.8, 1, k)) * 0.42; uni.uT.value += dt;
    for (let i = 0; i < 2; i++) puffs('霞', cx + rnd(-r, r) * 0.7, gy + rnd(0.2, 3), cz + rnd(-r, r) * 0.7, 0.5, { n: 1, r: 0.3 });
    acc += dt; while (acc > 0.05 && k < 0.78) { acc -= 0.065; const fpA = FPV.active(), ca = Math.atan2(cz - G.camera.position.z, cx - G.camera.position.x), a = fpA ? rnd(0, TW) : ca + rnd(-1.75, 1.75), rr = fpA ? rnd(4.4, 8) : rnd(Math.min(2.2, r * 0.5), Math.max(2.4, r * 0.8)), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, s0 = fpA ? rnd(0.7, 1.15) : rnd(0.85, 1.45), y = gy + rnd(fpA ? 0.4 : s0 * 1.5, tall ? 10 : 3.2), mm = brushMat('霞'), me = new THREE.Mesh(slashGeo(1.7, 120, 0.8, '霞'), mm); /* 離地夠高，不會被地面切成平的 */
      me.position.set(x, y, z); me.rotation.set(rnd(0, TW), rnd(0, TW), rnd(0, TW)); me.frustumCulled = false; me.renderOrder = 10; addFx({ mesh: me, dur: 0.34, up: (d2, kk) => { mm.uniforms.uG.value = 0.3 + kk * 5; mm.uniforms.uD.value = kk < 0.35 ? -0.1 : -0.1 + 1.3 * (kk - 0.35) / 0.65; me.scale.setScalar(s0 * (0.85 + kk * 0.3)); } }); if (Math.random() < 0.5) shards('霞', x, y, z, 2, { r: 0.3, pow: 0.7 }); if (Math.random() < 0.3) SND.swing(0.25); }
    if (k > 0.76 && !m.domeHit) { m.domeHit = true; if (tall) skyHit(cx, cz, R, gy, gy + 13, '霞', hits); area(cx, gy + 1, cz, R, { el: '霞', toss: 0.8, lift: 3.5, hits }); }
  } });
}
function moonRise(m) {
  if (skyUp()) { const q = launch({ d: m.d, n: new V3(0.8, 0.6, 0), c: 0xb090ff, R: 3.8, span: 150, w: 0.7, h: 0.6, speed: 26, range: 36, y: 1.8 }); if (m.domeHits) q.hits = m.domeHits; SND.qi('霞', 1.4, true); shake(0.3); shards('霞', q.pos.x, q.pos.y, q.pos.z, 24, { r: 2 }); return; } /* 往天上放：升起的彎月真的飛出去砍 */
  const p = P(), f = fwd(), mm = brushMat('霞', { c: 0xb090ff }), fpA = FPV.active(), me = new THREE.Mesh(slashGeo(fpA ? 3.4 : 3.9, 150, 2.2), mm), pos = new V3(p.x, p.y + 2.4, p.z).addScaledVector(f, fpA ? 7.5 : 4.2);
  me.position.copy(pos); me.quaternion.setFromRotationMatrix(_m4.makeBasis(new V3(0, 1, 0), f.clone(), new V3(f.z, 0, -f.x))); /* 月牙立在前方、正對著玩家 */ me.frustumCulled = false; me.renderOrder = 10;
  flash(pos.x, pos.y, pos.z, 2.5, 24, 0.7); SND.qi('霞', 1.4, true); shake(0.3);
  const q0 = me.quaternion.clone(); addFx({ mesh: me, dur: 0.95, up: (dt, k) => { const e = 1 - (1 - k) * (1 - k); me.position.copy(pos).addScaledVector(f, e * 5); me.position.y = pos.y + e * 2.8; me.quaternion.copy(q0).multiply(_lq.setFromAxisAngle(new V3(0, 1, 0), 0.3 - 0.6 * e)); mm.uniforms.uG.value = 0.3 + k * 7; mm.uniforms.uD.value = k < 0.25 ? -0.1 : -0.1 + 1.3 * (k - 0.25) / 0.75; } }); shards('霞', pos.x, pos.y, pos.z, 24, { r: 2 }); dim(0.5, 0.5, '霞');
}

/* ---------- 連段的狀態機 ---------- */
/* 被殭屍、觸手抓住時，攻擊鍵是掙扎（undead.js），不揮刀：不然掙扎和揮刀兩個姿勢會打架 */
function held() { return !!(G.undead && G.undead.hold); }
BX.press = function () {
  const p = P(), wd = WEAPONS[p.cur]; if (!wd || !wd.blade || held()) return;
  if (S.mv) { if (S.mv.t > 0.04) S.queued = true; return; }
  start(G.t - S.lastEnd < 0.8 ? S.chain : 0);
};
/* 往上瞄多少（弧度）：瞄準的怪物在天上就對準牠；沒有的話看鏡頭抬多高 */
function aimPit(n) {
  const p = P(), a = -(G.cam ? G.cam.pitch : 0), fp = FPV.active(); if (n && n.und) { const h = Math.hypot(n.x - p.x, n.z - p.z), fly = n.y - p.y > 1.2; if (fly) return Math.max(-0.1, Math.min(1.4, Math.atan2(n.y + npcH(n) - (p.y + 1.2), h))); if (a > 0.1 && npcH(n) > 1.8) return Math.min(1.25, Math.max(0, Math.min(a * (fp ? 1 : 1.5), Math.atan2(npcH(n) * 1.85 - 1.2, Math.max(1, h))))); } /* 很高的怪物：抬高鏡頭就砍牠的上半身，不會從頭頂飛過去 */
  return a > 0.1 ? Math.min(1.3, fp ? a * smooth(0.06, 0.24, a) : (a - 0.1) * 1.7) : 0;
}
BX.aimPit = aimPit;
const _xa = new V3(1, 0, 0), _za = new V3(0, 0, 1);
/* 整套動作往上抬 a：刀、手跟著轉上去，身體往後仰、頭抬起來 */
function tilt(p, a) { if (!(Math.abs(a) > 0.004)) return p; const o = Object.assign({}, p, { D: p.D.clone().applyAxisAngle(_xa, -a), Ed: p.Ed.clone().applyAxisAngle(_xa, -a), H: p.H.clone().applyAxisAngle(_xa, -a * 0.7) }); o.lean = p.lean - a * 0.42; o.low = p.low * (1 - 0.3 * Math.min(1, a)); o.up = a; { const k = smooth(0.02, 0.16, o.H.y) * smooth(0, 0.2, a), z = Math.max(0, 0.05 - o.H.z) * k; o.H.z += z; o.H.y += z * 0.6; } return o; } /* 往上砍、手舉高的時候：手留在頭的前上方，不會退到後腦勺 */
function overFly() { const p = P(); let b = null, bs = 15; for (const n of G.npcs) { if (!n.und || n.hp <= 0 || n.removed) continue; const dy = n.y - p.y, d = Math.hypot(n.x - p.x, n.z - p.z); if (dy < 2 || dy > 15 || d > 8) continue; const q = d + dy * 0.5; if (q < bs) { bs = q; b = n; } } return b && W.rayHit(p.x, p.y + 1.5, p.z, b.x - p.x, b.y - p.y, b.z - p.z, 1, true) >= 1 ? b : null; }
function start(i) {
  const p = P(), d = WEAPONS[p.cur].blade, from = curPose();
  S.id = p.cur; S.yaw = G.cam ? G.cam.yaw : p.yaw; S.tg = null; if (G.prey && G.prey.blade) { S.yaw = G.prey.blade(S.yaw); S.tg = G.prey.bladeN || null; } /* 附近有怪物：先砍牠（prey.js） */ if (indoor() && S.tg && !S.tg.lootN) { S.tg = null; S.yaw = G.cam ? G.cam.yaw : p.yaw; } if (!S.tg && !indoor() && G.cam && G.cam.pitch < -0.3) S.tg = overFly(); /* 抬頭砍：頭頂上飛著的也算 */ S.pit = indoor() ? 0 : aimPit(S.tg); /* 屋子裡：不瞄外面的怪物，也不往天上跳 */ p.yaw = S.yaw; S.queued = false; S.lx = p.x; S.lz = p.z; S.rec = 0;
  const def = i < 2 && S.pit > 0.3 ? upsOf(d)[i] : movesOf(d)[i]; /* 往上瞄：第 1、2 下換成往上撩的兩刀 */
  const m = S.mv = { def, d, i, t: 0, dur: def.dur, fired: new Set(), from, ends: null, stp: [] };
  p.atkT = def.dur; p.atkDur = def.dur; p.atkKind = 'blade'; p.lastAtk = G.t;
  if (def.form) { dim(0.3 + 0.07 * def.form, def.dur * 0.7, d.el); banner(d, def.form, def.name); BX.stats.forms[def.name] = (BX.stats.forms[def.name] || 0) + 1; E.panic(p.x, p.z, 30, null, 'gun'); }
  else E.panic(p.x, p.z, 12);
  BX.stats.moves++; BX.log.push({ t: G.t, i, name: def.name, id: d.id }); if (BX.log.length > 40) BX.log.shift();
  SND.swing(1, !!def.form); pips(i + 1, d);
  if (def.leap) m.leap = { state: 0 };
  return m;
}
BX.start = start;
function cancel() { if (!S.mv) return; S.recFrom = curPose(); S.rec = 0.25; S.recT = 0.3; S.mv = null; S.chain = 0; S.queued = false; const p = P(); p.atkT = 0; if (BX.hidden) { BX.hidden = false; showBody(true); } }
BX.cancel = cancel;
function showBody(on) { const p = P(), inst = p.h && p.h.sk; if (inst && inst.root) inst.root.visible = on; }
/* 人移動以後：在屋頂上就停在女兒牆裡面，不會被推到樓外；在路上照平常撞牆、撞護欄 */
const roofIn = (b, x, z, m) => { if (!W.geo.pip(b.p, x, z)) return false; const q = b.p; for (let i = 0, n = q.length, j = n - 2; i < n; j = i, i += 2) if (W.geo.near(x, z, q[j], q[j + 1], q[i], q[i + 1])[3] < m * m) return false; return true; };
function hold(p) { if (!p.roof && !(W.hwFoot && W.hwFoot(p, 0.4))) W.collide(p, 0.4); }
function roofKeep(p, ox, oz) { const b = p.roof && p.roof.b; if (!b || roofIn(b, p.x, p.z, 0.5) || !roofIn(b, ox, oz, 0.46)) return; let a = 0, c = 1; for (let i = 0; i < 9; i++) { const k = (a + c) / 2; if (roofIn(b, lerp(ox, p.x, k), lerp(oz, p.z, k), 0.5)) a = k; else c = k; } p.x = lerp(ox, p.x, a); p.z = lerp(oz, p.z, a); S.lx = p.x; S.lz = p.z; }
const AIRK = 1 / 17 + 1 / 25; /* 跳起來到落地幾秒＝往上的速度 × 這個（往下掉的時候重力加倍） */
function stepMove(dt) { const p = P(), ox = p.x, oz = p.z; stepMove0(dt); if (p.roof) roofKeep(p, ox, oz); }
function stepMove0(dt) {
  const m = S.mv, p = P(), def = m.def; m.t += dt;
  // 跳起來砸地（炎爆落、崩山墜）：起跳 → 空中 → 落地那一刻砸下去，時間照實際落地
  if (def.leap) { const L = def.leap, lp = m.leap;
    if (lp.state === 0 && m.t >= L.at * def.dur) { lp.state = 1; lp.t0 = m.t; lp.sky = skyUp() ? skyPt(9) : null; lp.vy = lp.sky ? Math.sqrt(34 * Math.max(2.4, Math.min(9, lp.sky.y - p.y - (tgFly() && !FPV.active() ? 1.8 : 0.8) - skyLow()))) : indoor() ? Math.min(6.2, L.vy) /* 屋子裡只跳一點點，不會撞穿天花板 */ : L.vy; const nf = lp.sky && tgFly(), dr = lp.sky ? Math.max(-3, Math.min(8, Math.hypot(lp.sky.x - p.x, lp.sky.z - p.z) - (nf ? skyGap(nf) : 1.8))) : L.drift; m.dur = Math.max(m.dur, m.t + lp.vy * AIRK + 0.8); p.atkDur = m.dur; p.vy = lp.vy; p.jumpT = 0; const f = fwd(), sg = dr < 0 ? -1 : 1, wd = W.rayHit(p.x, p.y + 1, p.z, f.x * sg, 0, f.z * sg, Math.abs(dr) + 0.6, true), mvd = sg * Math.max(0, Math.min(Math.abs(dr), wd - 0.6)); lp.dx = f.x * mvd; lp.dz = f.z * mvd; if (nf && !FPV.active()) { const b = besideSky(nf), bx = b.x - p.x, bz = b.z - p.z, bl = Math.hypot(bx, bz) || 1, k = Math.min(bl, 9, Math.max(0, W.rayHit(p.x, p.y + 1, p.z, bx / bl, 0, bz / bl, bl + 0.6, true) - 0.6)); lp.dx = bx / bl * k; lp.dz = bz / bl * k; } lp.x0 = p.x; lp.z0 = p.z; SND.swing(0.8, true); dim(0.5, 1.05, m.d.el); ring(p.x, p.y + 0.08, p.z, { r0: 0.4, r1: 3.0, dur: 0.4, wr: 0.2, a: 0.55 }); shards(m.d.el, p.x, p.y + 0.5, p.z, 14, { r: 1.2, pow: 1.1 }); }
    if (lp.state === 1) { const air = m.t - lp.t0, T = lp.vy * AIRK; if (p.vy < 0) p.vy -= 20 * dt; if (lp.sky && lp.hitT === undefined && air >= T * 0.49) lp.hitT = m.t; if (lp.hitT !== undefined && !lp.hit && m.t - lp.hitT >= 0.085) { lp.hit = true; const n = tgFly(); lp.fly = n; airBurst(m, n ? new V3(n.x, n.y + Math.min(npcH(n), 2.4), n.z) : lp.sky); } lp.spin = air < T * 0.33 ? TW * smooth(0.0, 0.33, air / T) : 0; /* 往上衝的時候整個人轉一圈，刀跟著繞一圈 */ const ak = lp.sky && !FPV.active() ? easeOut(sat(air / (T * 0.62))) : sat(air / T); /* 對空：衝上去的時候就先繞到旁邊 */ p.x = lp.x0 + lp.dx * ak; p.z = lp.z0 + lp.dz * ak; S.lx = p.x; S.lz = p.z; { const n = tgFly(); if (n) S.yaw = U.angLerp(S.yaw, Math.atan2(n.x - p.x, n.z - p.z), Math.min(1, dt * 12)); } /* 臉一直朝著怪物 */
      lp.sw = (lp.sw || 0) - dt; if (lp.sw <= 0) { lp.sw = 0.1; const el = m.d.el; if (lp.spin) shards(el, p.x, p.y + 0.4, p.z, 4, { r: 1.1, pow: 0.6 }); }
      if (m.d.el === '炎' && Math.random() < 0.5) puffs('炎', p.x, p.y + 0.3, p.z, 0.5, { n: 1, r: 0.3 });
      if ((air > 0.25 && p.jumpT === undefined && p.vy <= 0) || air > T + 0.6) { lp.state = 2; lp.spin = 0; lp.t1 = m.t; m.dur = m.t + 0.62; p.atkDur = m.dur; if (lp.sky && lp.fly) softLand(m); else L.onLand(m); } }
  }
  for (let k = 0; def.segs && k < def.segs.length; k++) { const sg = def.segs[k]; if (!sg.arc || m.stp[k]) continue; const t0 = (sg.u0 + (sg.u1 - sg.u0) * (sg.wind === undefined ? 0.45 : sg.wind) * 0.3) * m.dur; if (m.t >= t0) { m.stp[k] = 1; if (!def.spin) stepIn(m, sg, segHit(sg, 0.4) * m.dur - m.t, segHit(sg, 0.97) * m.dur - m.t); } } /* 跨步：前腳在刀砍到之前踩穩 */
  if (m.mo) { const q = m.mo; q.t += dt; const k = smooth(0, 1, q.t / q.dur), a = q.adv * (k - q.k); q.k = k; if (a > 0) { p.x += q.fx * a; p.z += q.fz * a; hold(p); S.lx = p.x; S.lz = p.z; } if (k >= 1) m.mo = null; }
  if (p.jumpT !== undefined || p.vy > 0.5) { keepOff(p, dt); const n = tgFly(); if (n && G.prey) G.prey.turn = { n, t: 0.5, sky: !FPV.active(), air: true, up: Math.min(npcH(n), 2.4) }; } /* 跳起來、閃上去：視線跟著怪物，不會變成看著空空的天空 */
  const u = Math.min(1, m.t / m.dur);
  for (let k = 0; k < (def.ev || []).length; k++) { const e = def.ev[k]; if (!m.fired.has(k) && u >= e.u) { m.fired.add(k); try { e.fn(m); } catch (er) { report(er); } } }
  // 衝刺、瞬移：位置跟著走（撞牆的位置在出招時算好了）
  if (m.dash) { const q = m.dash; q.t += dt; const k = sat(q.t / q.dur); p.x = lerp(q.x0, q.x1, k); p.z = lerp(q.z0, q.z1, k); if (q.y1 !== undefined) { p.y = lerp(q.y0, q.y1, k); p.vy = k >= 1 ? 1.6 : 0; p.jumpT = 0; } S.lx = p.x; S.lz = p.z; if (k >= 1) { m.dash = null; hold(p); S.lx = p.x; S.lz = p.z; if (m.aft) { const a = m.aft; m.aft = null; a(); } } }
  if (m.tele) { if (m.hide > 0) { m.hide -= dt; if (!BX.hidden) { BX.hidden = true; showBody(false); } if (m.hide <= 0) { p.x = m.tele.x1; p.z = m.tele.z1; if (m.tele.y1 !== undefined) { p.y = m.tele.y1; p.vy = 2.6; p.jumpT = 0; } hold(p); S.lx = p.x; S.lz = p.z; BX.hidden = false; showBody(true); for (let i = 0; i < 10; i++) puffs('霞', p.x, p.y + rnd(0.2, 1.8), p.z, 0.8, { n: 1, r: 0.5 }); } } }
  if (def.lock && !(def.leap && m.leap.state === 1)) { p.x = S.lx; p.z = S.lz; p.vx = p.vz = 0; }
  const spin = def.spin ? def.spin.turns * TW * smooth(def.spin.u0, def.spin.u1, u) : def.leap && m.leap.spin || 0; p.yaw = S.yaw + spin; m.spinA = spin;
  p.atkT = Math.max(0.001, m.dur - m.t); p.atkDur = m.dur;
  const can = S.queued && u >= def.cancel && !(def.leap && m.leap.state < 2);
  if (can || m.t >= m.dur) {
    const end = curPose(); S.lastEnd = G.t; S.mv = null; S.recFrom = end; S.rec = S.recT = FPV.active && FPV.active() ? 0.3 : 0.5; /* 下一招從這一招的收尾姿勢接過去 */
    if (can && m.i < 4) { S.chain = m.i + 1; start(S.chain); }
    else { S.chain = m.i >= 4 ? 0 : m.i + 1; p.atkT = 0; if (can && m.i >= 4) { S.chain = 0; start(0); } }
  }
}
function curPose() {
  const m = S.mv;
  if (m) { if (m.def.leap) return leapPose(m); return evalMove(m, Math.min(1, m.t / m.dur)); }
  if (S.rec > 0 && S.recFrom) return blendPose(S.recFrom, ready(), S.recT > 0.4 ? smooth(0, 1, 1 - S.rec / S.recT) : easeOut(1 - S.rec / 0.3)); /* 第三人稱收刀慢一點，刀劃一道弧回到架式，不要一格翻半圈 */
  const r = ready(), br = Math.sin(G.t * 1.6) * 0.008; r.H.y += br; r.D.applyAxisAngle(new V3(1, 0, 0), -br * 0.6); return orth(r);
}
BX.curPose = curPose;
function leapPose(m) { // 跳躍招式：舉刀 → 空中舉在頭上（縮腿）往後拉 → 開始往下劈 → 落地砸下去
  const L = m.def.leap, lp = m.leap, raise = mkPose([0, 0.16, 0.06], L.raise, new V3(0, 0.3, 1), { lean: -0.12, low: 0.18, lunge: 0.6, two: 1 }), T = (lp.vy || L.vy) * AIRK;
  const sideAt = k => mkPose([-0.36, -0.3 + 0.12 * k, 0.12], dv(-98, lerp(-24, 24, k)), new V3(0, 0.12, 1), { tw: -0.35, lean: 0.16 - 0.14 * k, side: 0.12, low: 0.34 * (1 - k), lunge: 0.7, air: 0.85 * smooth(0, 0.5, k), two: 0 }); /* 刀橫在右邊，整個人轉過去的時候刀繞一圈，越轉越高 */
  if (lp.state === 0) { const k = sat(m.t / Math.max(0.05, L.at * m.def.dur)); return blendPose(m.from, sideAt(0), easeOut(k)); }
  if (lp.state === 1) { const q = sat((m.t - lp.t0) / T); if (q < 0.29) return (lp.last = sideAt(q / 0.29)); const e = smooth(0, 0.6, q), bk = smooth(0.1, 0.7, q), dn = smooth(0.72, 1.05, q), a = 0.5 * (1 - e) + 0.5 * dn, r = mkPose([Math.sin(q * 9) * 0.012, 0.16 + 0.07 * e - 0.05 * dn, 0.06 - 0.05 * bk + 0.07 * dn], L.raise.clone().applyAxisAngle(_xa, a).applyAxisAngle(_xa, -0.22 * bk * (1 - dn)), raise.Ed, Object.assign({}, raise, { air: 1 - 0.35 * dn, low: 0, lean: -0.12 - 0.16 * bk + 0.3 * dn })); r.lq = q;
    if (!FPV.active()) { /* 從背後看：收腿、刀往背後拉到底、身體後仰 → 最高點翻過來 → 頭朝前俯衝、刀舉到最高、兩腳一前一後拖在後面。每一格都在變 */
      const A = L.air || (L.air = [[0.29, sideAt(1)], [0.50, mkPose([-0.1, 0.17, 0.0], dv(-164, 10), new V3(0, 0.6, 0.6), { lean: -0.5, tw: -0.5, side: 0.2, low: 0.2, air: 1.05, two: 1, leg: 0, kick: 1.25 })], [0.74, mkPose([-0.16, 0.22, 0.02], dv(-112, 52), new V3(0, 0.3, 1), { lean: 0.12, tw: -0.95, side: -0.16, low: 0.05, air: 1.0, two: 1, leg: 0, legL: 0.8, kick: 0.25 })], [1.02, mkPose([-0.02, 0.29, 0.14], dv(-40, 84), new V3(0, 0, 1), { lean: 0.6, tw: -0.15, side: -0.1, low: 0, air: 0.5, two: 1, leg: 1.25, kick: 0.1 })]]);
      let i = 0; while (i < A.length - 2 && q > A[i + 1][0]) i++; const k = sat((q - A[i][0]) / (A[i + 1][0] - A[i][0])); let o = blendPose(A[i][1], A[i + 1][1], lerp(k, smooth(0, 1, k), 0.4)); o.lq = q;
      if (lp.hitT !== undefined) { const t = m.t - lp.hitT; if (!lp.pre) lp.pre = o; const HP = L.hitP || (L.hitP = mkPose([0.06, -0.04, 0.36], dv(48, 4), new V3(0.8, -0.5, 0), { lean: 0.34, tw: 0.7, side: -0.1, air: 0.35, leg: 0.8, two: 0.4 })); if (t < 0.16) o = blendPose(lp.pre, HP, smooth(0, 0.15, t)); else { const e = sat((q - lp.q1) / Math.max(0.12, 1 - lp.q1)); o = blendPose(HP, L.fall || (L.fall = mkPose([-0.04, 0.2, 0.2], dv(-66, 66), new V3(0, 0, 1), { lean: 0.3, tw: -0.3, low: 0.1, air: 0.55, two: 1, leg: 0.9 })), lerp(e, smooth(0, 1, e), 0.5)); } if (t < 0.16) lp.q1 = q; o.lq = q; o.stk = smooth(0, 0.15, t) * (1 - smooth(0.24, 0.5, t)); } /* 在空中往怪物砍下去的那一刀，砍完身體順勢轉過去、落地前再把刀舉回來 */
      return (lp.last = o); }
    if (lp.hitT !== undefined) { const t = m.t - lp.hitT, s = smooth(0, 0.15, t) * (1 - smooth(0.24, 0.5, t)); if (s > 0.001) { r.D.applyAxisAngle(_xa, 1.85 * s).applyAxisAngle(_za, -0.95 * s); r.Ed.applyAxisAngle(_xa, 1.85 * s).applyAxisAngle(_za, -0.95 * s); r.H.y -= 0.26 * s; r.H.z += 0.2 * s; r.lean += 0.34 * s; r.tw = (r.tw || 0) - 0.35 * s; r.two = (r.two || 0) * (1 - s); r.stk = s; } } /* 在空中砍到怪物的那一刀 */
    if (q < 0.41) { const o = blendPose(sideAt(1), r, smooth(0.29, 0.41, q)); o.lq = q; return (lp.last = o); } lp.last = r; return r; }
  const la = lp.last, s = m.ss || (m.ss = arc({ ov: 0, D0: la ? la.D : L.raise, Dm: dv(-14, 50), D1: L.slam, rH: 0.4, C: H0(-0.03, -0.08, 0.1), C1: H0(0.04, -0.2, 0.22), tw0: -0.35, tw1: 0.45, lean0: -0.16, lean1: 0.62, low0: 0, low: 0.62, lunge: 1.3 }));
  const t = m.t - lp.t1, k = sat(t / 0.13), a = arcAt(s, quad(k)); if (la && t < 0.08) { const j = smooth(0, 0.08, t); a.H.lerpVectors(la.H, a.H, j); a.lean = lerp(la.lean, a.lean, j); a.air = lerp(la.air, a.air, j); } a.two = 1 - smooth(0.02, 0.17, t); a.lq = 1; if (t > 0.13) { const e = smooth(0.13, 0.62, t); a.low = lerp(a.low, 0.36, e); a.lean = lerp(a.lean, 0.4, e); } /* 砸到地上整個人蹲到最低，再慢慢撐起來 */ return a;
}

/* 刀刃上的劍氣照在地上的光（一片貼地的柔光，不用真的燈：這台電腦畫不動很多盞燈） */
const SPOT_FS = 'uniform vec3 uC; uniform float uA; varying vec2 vUv; void main(){ vec2 d = vUv - 0.5; float r = length(d) * 2.0, a = pow(max(0.0, 1.0 - r), 1.8) * (0.85 + 0.15 * sin(atan(d.y, d.x) * 5.0 + r * 9.0)); gl_FragColor = vec4(uC, a * uA); }';
const _gv = new V3();
function groundGlow(p, blade) {
  let o = BX.spot; const am = blade && BL.auraMat ? BL.auraMat(p.cur) : null, on = !!am && !p.veh && !p.dead && !p.swim && !G.busy;
  if (!o) { if (!on) return; const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 } }, vertexShader: VS, fragmentShader: SPOT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
    o = BX.spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); o.rotation.x = -Math.PI / 2; o.renderOrder = 3; o.name = 'bladeSpot'; G.scene.add(o); }
  if (!on) { o.visible = false; return; }
  const tb = BX.tpBlade; if (!FPV.active() && tb && tb.parent && tb.visible) { tb.updateWorldMatrix(true, false); tb.localToWorld(BL.at(0.55, 0.5, _gv)); } else _gv.set(p.x + Math.sin(p.yaw) * 0.7, p.y + 1, p.z + Math.cos(p.yaw) * 0.7);
  const gy = gyAt(_gv.x, _gv.z, p.y + 0.5), hgt = Math.max(0, _gv.y - gy), night = 1 - sat(((G.vfx ? G.vfx.lit : 1) - 0.22) / 0.78);
  const a = (0.04 + 0.36 * night) * (0.65 + 0.35 * Math.min(1.6, BX.glow)) * (1 - sat((hgt - 0.6) / 1.6) * 0.6);
  o.visible = a > 0.01; o.position.set(_gv.x, gy + 0.03, _gv.z); const sc = 1.25 + hgt * 0.45 + BX.glow * 1.1; o.scale.set(sc, sc, 1); o.material.uniforms.uC.value.copy(am.uniforms.uC.value); o.material.uniforms.uA.value = a;
}
/* ---------- 每格（在人物更新之前：連段、劍氣、範圍招式都在這裡結算） ---------- */
function warmUp() { const u = () => ({ uC: { value: new THREE.Color() }, uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }); keep(glowMat(0xffffff, 0xffffff)); keep(shaderMat(WAVE_FS, VS, u(), false)); keep(Object.assign(shaderMat(WALL_FS, VS, u(), false), { side: THREE.DoubleSide })); keep(Object.assign(shaderMat(RINGW_FS, VS, u(), false), { side: THREE.DoubleSide })); keep(Object.assign(shaderMat(TORN2_FS, TORN_VS, u(), false), { side: THREE.DoubleSide })); keep(shaderMat(DOME_FS, DOME_VS, u(), false)); keep(brushMat('水')); keep(boltMat({})); dimMesh(); keep(DM.mesh.material); if (!SHD.mesh) shardInit(); tgInit(); keep(TG.mesh.material); keep(shaderMat(TWIST_FS, TWIST_VS, Object.assign(u(), { uK: { value: new THREE.Color() }, uN: { value: new THREE.Color() }, uD: { value: 0 } }), false)); loadBrush(); }
/* 重新淬火過的刀：刀身附近一直有細細的光點往上飄 */
function temperGlow(p, dt) { const V = VF(), tb = BX.tpBlade; if (!V || !V.puff || FPV.active() || p.veh || !tb || !tb.parent || !tb.visible || Math.random() > dt * 14) return; const st = STY[WEAPONS[p.cur].blade.el]; tb.updateWorldMatrix(true, false); tb.localToWorld(BL.at(rnd(0.15, 0.98), rnd(0.2, 0.8), _gv)); V.puff('ember', { x: _gv.x, y: _gv.y, z: _gv.z, vx: rnd(-0.25, 0.25), vy: rnd(0.3, 0.9), vz: rnd(-0.25, 0.25), life: rnd(0.5, 0.95), s0: 0.045, s1: 0.015, a0: 0.95, a1: 0, c0: st.k, c1: st.c, drag: 0.9 }); }
const CO = BX.co = { e: 0, D: new V3(), H: new V3(), on: false }, CO_B = new V3(0, 0.55, -1).normalize();
/* 出招中間停著蓄力、收尾停住的時候：刀和手慢慢往後上方拉，第一人稱看起來才不是定住的 */
function coil(c, dt) { if (!c || !dt) return c; const v = CO.on ? (CO.D.angleTo(c.D) + CO.H.distanceTo(c.H) * 1.5) / dt : 9; CO.D.copy(c.D); CO.H.copy(c.H); CO.on = !!S.mv; CO.e += ((S.mv && v < 0.7 ? 1 : 0) - CO.e) * (1 - Math.exp(-dt * (S.mv && v < 0.7 ? 1.7 : 11))); if (CO.e < 0.004) return c;
  const r = Object.assign({}, c, { H: c.H.clone(), D: c.D.clone(), Ed: c.Ed.clone() }), x = new V3().crossVectors(r.D, CO_B); r.H.y += 0.03 * CO.e; r.H.z -= 0.045 * CO.e; if (x.lengthSq() > 0.01) { x.normalize(); r.D.applyAxisAngle(x, 0.2 * CO.e); r.Ed.applyAxisAngle(x, 0.2 * CO.e); } return orth(r); }
function preTick(dt) {
  const p = P(); if (!p) return; const wd = WEAPONS[p.cur], blade = wd && wd.blade; S.dt = dt;
  if (S.mv && (!blade || p.cur !== S.id || p.veh || p.dead || p.downT > 0 || G.busy || p.skip || held())) cancel();
  if (blade && !BX.warm) { BX.warm = 1; try { warmUp(); } catch (e) { report(e); } } /* 第一次拿刀：先把特效的畫面程式準備好，第一刀才不會頓 */
  if (S.mv) stepMove(dt); else if (S.rec > 0) S.rec -= dt;
  if (S.mv && BX.hintOn && UI.lastSub === BX.hintOn && UI.subT > 0.25) UI.subT = 0.25; /* 開始砍了：提示就收掉 */
  if (blade && !BX.hinted[p.cur] && !G.busy && !S.mv && !skyUp()) { BX.hinted[p.cur] = 1; { const tc = G.touch && G.touch.on; UI.sub(BX.hintOn = '每一刀都有劍氣；' + (tc ? '連點攻擊鈕' : '連按攻擊鍵') + '，第 3、4、5 下放招式', 3.5); /* 一行放得完：兩行會疊到上面的「[E] …」提示 */ } }
  const still = (p.speed || 0) < 0.8 && !p.veh;
  BX.readyT = blade && still ? BX.readyT + dt : 0;
  const shea = BX.shea = !blade && still && BX.tpW > 0.004 && !!BL.dw && (BL.dw.ph === 'in' || !!BL.dw.held) && !(FPV.active && FPV.active()), /* 刀正在收回鞘裡：架式慢慢站直，不要一格就變回去 */ two = shea || !!blade && (!!S.mv || S.rec > 0 || BX.readyT > 0.22);
  BX.tpW += ((two ? 1 : 0) - BX.tpW) * (1 - Math.exp(-dt * (two ? 16 : 7)));
  { const cu = Math.max(0, -(G.cam ? G.cam.pitch : 0)), mv = S.mv; S.pitW += ((mv ? S.pit * (mv.def.up ? 0.3 : 0.72) : 0) - S.pitW) * (1 - Math.exp(-dt * 14)); S.pitF += ((mv ? Math.max(-0.2, Math.min(0.6, S.pit - cu)) * 0.6 : 0) - S.pitF) * (1 - Math.exp(-dt * 14)); }
  const cp = blade || shea ? coil(curPose(), dt) : null; BX.pose = cp ? tilt(cp, S.pitW) : null; BX.poseFp = cp ? tilt(cp, S.pitF) : null; try { feet(dt); } catch (e) { report(e); } BX.u = S.mv ? Math.min(1, S.mv.t / S.mv.dur) : 0;
  if (!S.mv && blade && p.jumpT !== undefined && !p.veh) keepOff(p, dt); stepShove(dt); stepQi(dt); stepFx(dt); stepSpikes(dt); stepDim(dt); stepShards(dt); stepTongues(dt);
  // 刀身發光：平常微微亮，基本斬亮一點，招式最亮（第一、第三人稱同一個材質）
  const m = S.mv, tg = !blade ? 0.1 : m ? (m.def.form ? 0.9 + 0.6 * Math.sin(m.t * 18) * 0.5 + (m.def.form === 3 ? 0.5 : 0) : 0.45) : p.cur === 'nb_rock' ? 0.12 + 0.5 * (1 - sat(((G.vfx ? G.vfx.lit : 1) - 0.22) / 0.78)) : 0.12; /* 玄岩的刀身是深灰的：晚上亮一點才看得到 */
  BX.glow += (tg - BX.glow) * (1 - Math.exp(-dt * 9));
  try { groundGlow(p, blade); } catch (e) { report(e); } if (blade) { const mt = BL.mat(p.cur); if (mt) mt.blade.emissiveIntensity = BX.glow; const am = BL.auraMat && BL.auraMat(p.cur); if (am) { am.uniforms.uT.value = G.t; const tm = BL.tempered && BL.tempered(p.cur), ue = am.uniforms.uE; if (am.e0 === undefined) am.e0 = ue.value; ue.value = am.e0 * (tm ? 1.3 : 1); am.uniforms.uI.value = (0.5 + 0.75 * Math.min(1.4, BX.glow)) * (tm ? 1.5 : 1); if (tm) temperGlow(p, dt); } } /* 刀刃上的劍氣：平常微微燒、揮刀變旺、放招最旺 */
}
BX.preTick = preTick;
{ const baseUpd = E.update; E.update = function (dt) { if (BX.preDone) BX.preDone = false; /* 在屋子裡：loot.js 已經用屋裡的位置算過了 */ else try { preTick(dt); } catch (e) { report(e); } return baseUpd.apply(this, arguments); };
  BX.preIn = dt => { try { preTick(dt); } catch (e) { report(e); } BX.preDone = true; }; }

/* ---------- 腳步：兩腳踩在地上，出刀時真的跨出去一步（第三人稱；people.js 的 plant 照這裡給的位置踩） ---------- */
const FT = BX.ft = { on: false, f: [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, up: 0, pit: 0, go: false, t: 0, dur: 1, wait: 0, lift: 0, x0: 0, z0: 0, y0: 0, p0: 0, x1: 0, z1: 0, y1: 0, p1: 0 })) };
/* 0 左腳、1 右腳：[往左幾公尺, 往前幾公尺, 腳尖往左轉多少, 腳跟抬多少] */
const STN = { ready: [[0.13, -0.22, 0.55, 0.1], [-0.1, 0.24, -0.06, 0]], front: [[0.12, 0.42, 0.04, 0], [-0.12, 0.42, -0.04, 0]], back: [[0.16, -0.3, 0.75, 0.5], [-0.16, -0.3, -0.75, 0.5]], wide: [[0.26, -0.28, 0.6, 0.25], [-0.24, 0.36, -0.12, 0]], spin: [[0.06, -0.02, 0.2, 0.55], [-0.12, 0.34, -0.35, 0.35]] };
function ftAt(q, x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw); return [x + s * q[1] + c * q[0], z + c * q[1] - s * q[0], yaw + q[2]]; }
function ftMove(i, q, x, z, yaw, dur, lift, wait) { const f = FT.f[i], a = ftAt(q, x, z, yaw); f.x1 = a[0]; f.z1 = a[1]; f.y1 = f.yaw + U.angDiff(f.yaw, a[2]); f.p1 = q[3]; f.t = 0; f.dur = Math.max(0.06, dur); f.lift = lift; f.wait = wait || 0; f.go = true; f.fresh = true; }
function ftSet(q2, x, z, yaw) { for (const i of [0, 1]) { const f = FT.f[i], a = ftAt(q2[i], x, z, yaw); f.x = a[0]; f.z = a[1]; f.yaw = a[2]; f.pit = q2[i][3]; f.up = 0; f.go = false; } }
/* 現在能不能真的往前走（屋頂、屋子裡、車頂上只在原地換腳） */
const roomy = p => !p.roof && !p.onVeh && !(G.loot && G.loot.inside && G.loot.inside()) && !p.room;
function stepIn(m, sg, tl, tr) { // 跨一步：前腳先出去，身體跟著往前，後腳留在原地撐著（太遠才跟上）
  const p = P(), f = fwd(), nx = f.z, nz = -f.x; let adv = sg.adv || 0; if ((p.speed || 0) >= 0.8 && !m.def.lock) return;
  if (adv > 0) { if (FPV.active()) adv *= 0.7; if (!roomy(p)) adv = 0; else { const wd = W.rayHit(p.x, p.y + 0.7, p.z, f.x, 0, f.z, adv + 0.6, true); adv = Math.max(0, Math.min(adv, wd - 0.55)); if (adv > 0 && Math.abs(W.groundY(p.x + f.x * (adv + 0.3), p.z + f.z * (adv + 0.3), p.y + 0.4) - p.y) > 0.3) adv = 0; /* 前面是階梯、河岸、月台邊：不往前踩 */
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed) continue; const dx = n.x - p.x, dz = n.z - p.z, al = dx * f.x + dz * f.z, r = npcR(n); if (al < 0 || al > adv + 1.2 + r || Math.abs(dx * nx + dz * nz) > 0.7 + r) continue; adv = Math.min(adv, Math.max(0, al - 0.95 - r)); } } } /* 不會撞進敵人身體裡 */
  if (adv > 0.02) m.mo = { t: 0, dur: Math.max(0.08, tr), adv, k: 0, fx: f.x, fz: f.z };
  const x1 = p.x + f.x * adv, z1 = p.z + f.z * adv, L = sg.lead === 0 ? 0 : 1, o = 1 - L, g = FT.f[o], off = (g.x - x1) * f.x + (g.z - z1) * f.z, bk = STN.back[o].slice(); bk[1] = Math.max(-0.5, Math.min(-0.12, off));
  ftMove(L, STN.front[L], x1, z1, S.yaw, Math.max(0.1, tl), 0.1); ftMove(o, bk, x1, z1, S.yaw, 0.18, Math.abs(off - bk[1]) > 0.12 ? 0.05 : 0.0, tl * 0.55);
}
function feet(dt) {
  const p = P(), m = S.mv, still = (p.speed || 0) < 0.8 || !!(m && m.def.lock), air = m && m.def.leap && m.leap.state === 1;
  const want = !!BX.pose && BX.tpW > 0.2 && still && !air && !p.veh && !p.dead && !p.swim && p.jumpT === undefined && !(p.jumpPrep > 0) && !p.sit && !p.act && !p.vault && !p.climb && !p.crouch && !p.skip;
  if (!want) { FT.on = false; return; }
  if (!FT.on) { FT.on = true; ftSet(m && m.def.leap ? STN.wide : STN.ready, p.x, p.z, p.yaw); }
  if (m && (m.dash || m.tele && m.hide > 0)) ftSet([STN.back[0], STN.front[1]], p.x, p.z, p.yaw); /* 閃步：弓步滑過去 */
  else if (m && m.def.spin && m.t / m.dur > m.def.spin.u0 * 0.6 && m.t / m.dur < m.def.spin.u1) { const q = ftAt(STN.spin[1], p.x, p.z, p.yaw), g = FT.f[1], h = FT.f[0], a = ftAt(STN.spin[0], p.x, p.z, p.yaw), k = 1 - Math.exp(-dt * 26); g.go = h.go = false; g.x += (q[0] - g.x) * k; g.z += (q[1] - g.z) * k; g.yaw = q[2]; g.up += (0.03 - g.up) * k; g.pit += (0.35 - g.pit) * k; h.x += (a[0] - h.x) * k; h.z += (a[1] - h.z) * k; h.yaw = a[2]; h.up *= 1 - k; h.pit += (0.55 - h.pit) * k; } /* 轉圈：左腳當軸心、右腳畫一圈 */
  else if (!m && S.rec < 0.18 && !FT.f[0].go && !FT.f[1].go) { let w = -1, we = 0; for (const i of [0, 1]) { const f = FT.f[i], a = ftAt(STN.ready[i], p.x, p.z, p.yaw), e = Math.hypot(a[0] - f.x, a[1] - f.z) + 0.3 * Math.max(0, Math.abs(U.angDiff(f.yaw, a[2])) - 0.35); if (e > we) { we = e; w = i; } } if (we > 0.14) ftMove(w, STN.ready[w], p.x, p.z, p.yaw, 0.2 + 0.08 * Math.min(1, we), 0.05 + 0.05 * Math.min(1, we)); } /* 收刀：一隻腳一隻腳收回架式 */
  if (FT.f.some(f => Math.hypot(f.x - p.x, f.z - p.z) > 1.3)) ftSet(STN.ready, p.x, p.z, p.yaw); /* 瞬間移到別的地方：腳直接跟過去（不然身體會被舊的腳印拉進地面） */
  for (const f of FT.f) { if (!f.go) { f.up *= Math.exp(-dt * 20); continue; } if (f.wait > 0) { f.wait -= dt; continue; } if (f.fresh) { f.fresh = false; f.x0 = f.x; f.z0 = f.z; f.y0 = f.yaw; f.p0 = f.pit; } f.t += dt; const k = sat(f.t / f.dur), e = k * k * (3 - 2 * k); f.x = lerp(f.x0, f.x1, e); f.z = lerp(f.z0, f.z1, e); f.yaw = lerp(f.y0, f.y1, e); f.up = f.lift * Math.sin(PI * Math.pow(k, 0.8)); f.pit = lerp(f.p0, f.p1, e) + (f.lift > 0.04 ? 0.5 * Math.sin(PI * k) * (1 - k) : 0); if (k >= 1) { f.go = false; f.up = 0; if (f.lift > 0.07 && !FPV.active()) { const V = VF(); if (V && V.puff) for (let i = 0; i < 3; i++) V.puff('dust', { x: f.x + rnd(-0.1, 0.1), y: p.y + 0.06, z: f.z + rnd(-0.1, 0.1), vx: rnd(-0.5, 0.5), vy: rnd(0.1, 0.4), vz: rnd(-0.5, 0.5), life: rnd(0.3, 0.5), s0: 0.12, s1: 0.4, a0: 0.22, a1: 0, c0: 0xb0a48e, c1: 0x9a8e78, drag: 2, unlit: true }); } } }
}

/* ---------- 第三人稱：身體（轉胯、扭腰、前傾、跨步）跟著刀 ---------- */
const BPV = new Array(22).fill(0), BPX = [0, 0, 0]; let bpOn = false;
function bodyOn() { const p = P(), wd = WEAPONS[p.cur]; return !!(wd && (wd.blade || BX.shea) && BX.pose && BX.tpW > 0.02 && !p.veh && !p.dead && !p.swim); }
{ const basePose = E.pose;
  E.pose = function (h, o) {
    const p = P(), me = p && h === p.h && o && !o.dead && !o.sit && !p.sit && !p.act && !p.vault && !p.climb && !p.pray && !p.skip && bodyOn();
    if (me) { const dw = BL.dw; o = Object.assign({}, o, dw && dw.ph && !dw.ra ? { guard: 0 } : { attack: 0.5, kind: 'blade', guard: 0 }); /* 拔刀、收刀：架式是慢慢加上去的，底下不要墊一個揮刀的姿勢（一格就轉身、蹲下） */ if (S.mv && S.mv.def.lock) { o.amp = 0; o.spd = 0; }
      if (FT.on) { const L = FT.f[0], R = FT.f[1]; o.amp = 0; o.spd = 0; o.plant = p.y; o.feet = [[L.x, L.z], [R.x, R.z]]; o.feetYaw = p.yaw; o.feetUp = [L.up, R.up]; o.feetPit = [L.pit, R.pit]; o.feetToe = [U.angDiff(p.yaw, L.yaw), U.angDiff(p.yaw, R.yaw)]; } }
    const r = basePose.call(this, h, o);
    if (me) { try { bodyOverride(h); } catch (e) { report(e); } } else if (p && h === p.h) bpOn = false;
    return r;
  }; }
function bodyOverride(h) {
  const b = BX.pose, pv = h.pv, w = BX.tpW; if (!pv) return; const run = !FT.on && (P().speed || 0) > 0.8, tk = run ? 0.75 : 1; /* 邊跑邊砍：腳照跑步的動作，上半身少轉一點 */
  if (!bpOn) { for (let i = 0; i < 22; i++) BPV[i] = pv[i]; BPX[0] = BPX[1] = BPX[2] = 0; bpOn = true; }
  const T = pv.slice(), l = b.lunge, low = b.low, up = b.up || 0, airk = Math.max(b.air || 0, P().jumpT > 0.05 && P().y > W.groundY(P().x, P().z, P().y) + 0.5 ? 0.45 : 0);
  T[0] = b.lean * (run ? 0.7 : 1); T[1] = b.tw * tk; T[2] = b.side; T[3] = -low * 0.55;
  T[12] = 0.16 + 0.24 * l; T[13] = -0.28 - 0.34 * l; T[14] = 0.24 + 0.18 * l + low * 1.3; T[15] = 0.16 + 0.32 * l + low * 1.5; T[16] = 0.08; T[17] = -0.08; T[18] = 0.03 * l;
  if (airk > 0) { T[12] = lerp(T[12], -0.95, airk); T[13] = lerp(T[13], -1.15, airk); T[14] = lerp(T[14], 1.55, airk); T[15] = lerp(T[15], 1.35, airk); if (b.leg) { T[13] += 1.3 * b.leg; T[15] += 0.25 * b.leg; } if (b.legL) { T[12] += 1.15 * b.legL; T[14] += 0.45 * b.legL; } if (b.kick) { const c = b.kick; T[12] += 0.95 * c; T[14] += 0.55 * c; T[13] += 1.2 * c; T[15] += 0.75 * c; T[16] += 0.2 * Math.abs(c); T[17] -= 0.2 * Math.abs(c); } /* 腳跟往後踢到屁股、膝蓋打開：從背後才看得出來在收腿 */ }
  T[19] = -b.tw * tk * 0.78 + (b.look || 0); T[20] = 0.04 - b.lean * 0.55 - up * 0.45; T[21] = -b.side * 0.7; /* 頭一直看著前面（往上砍時抬頭） */
  const k = 1 - Math.exp(-(S.dt || 1 / 60) * (S.mv ? 46 : 16));
  for (const i of [0, 1, 2, 3, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]) { BPV[i] += (T[i] - BPV[i]) * k; pv[i] = lerp(pv[i], BPV[i], w); }
  BPX[0] += (b.hip * tk - BPX[0]) * k; BPX[1] += (Math.max(0, -b.sh) - BPX[1]) * k; BPX[2] += (Math.max(0, b.sh) - BPX[2]) * k;
  h.pvx = [BPX[0] * w, 0, 0, BPX[1] * w, BPX[2] * w]; h.fikOn = false;
}

/* ---------- 第三人稱：雙手握刀（右手 IK 到柄上、刀跟著右手、左手 IK 到柄尾） ---------- */
const _q1 = new Q4(), _q2 = new Q4(), _v1 = new V3(), _v2 = new V3(), _mat = new THREE.Matrix4(), _rk = [new Q4(), new Q4(), new Q4()];
function smOf(inst) { const RI = _mat.copy(inst.root.matrixWorld).invert(), a = inst.bones.armL.getWorldPosition(_v1).applyMatrix4(RI), b = inst.bones.armR.getWorldPosition(_v2).applyMatrix4(RI); return new V3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); }
function swordMatrix(pose, sm, out) { // 刀在角色座標的矩陣：+y＝刀尖、-z＝刀刃；兩手中間（柄 y=-0.125）放在 H
  const D = pose.D, Z = pose.Ed.clone().negate(), X = new V3().crossVectors(D, Z), H = sm.clone().add(pose.H); out.makeBasis(X, D, Z); out.setPosition(H.x + D.x * 0.125, H.y + D.y * 0.125, H.z + D.z * 0.125); return out;
}
BX.swordMatrix = swordMatrix;
function solveBlend(o, tg, pole, w) { const IK = FPV.ik; o.hinge = true; _rk[0].copy(o.up.quaternion); _rk[1].copy(o.fore.quaternion); _rk[2].copy(o.hand.quaternion); IK.solveArm(o, tg.wrist, tg.q, pole); o.hinge = false;
  if (w < 0.999) { o.up.quaternion.copy(_rk[0].slerp(o.up.quaternion, w)); o.fore.quaternion.copy(_rk[1].slerp(o.fore.quaternion, w)); o.hand.quaternion.copy(_rk[2].slerp(o.hand.quaternion, w)); o.up.updateMatrixWorld(true); } }
function placeSword(inst, gp) { const hb = inst.bones.handR, rq = inst.root.getWorldQuaternion(_q1); hb.updateWorldMatrix(true, true); const hp = hb.getWorldPosition(_v1); inst.root.worldToLocal(hp); const hq = rq.clone().invert().multiply(hb.getWorldQuaternion(_q2)); inst.tpGun.position.copy(gp.p).applyQuaternion(hq).add(hp); inst.tpGun.quaternion.copy(hq).multiply(gp.q); }
/* 赫焰刀身上的火：貼著刀刃的一排小火舌往刀尖竄，畫法跟大的火舌一樣（墨邊、深紅、橘、黃），縫隙看得到後面；不是一大片紅光 */
const FLB_VS = 'attribute float aW; varying vec2 vUv; varying float vW; varying float vS; void main(){ vUv = uv; vW = aW; vS = position.x > 0.0004 ? 1.0 : position.x < -0.0004 ? -1.0 : 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FLB_FS = 'uniform sampler2D tI; uniform float uT; uniform float uI; uniform float uE; varying vec2 vUv; varying float vW; varying float vS;\n' +
  'float hs(float p){ return fract(sin(p * 127.1) * 43758.5453); }\n' +
  'float lick(float y, float w, float n, float sp, float sd){ float q = y * n - uT * sp - w * 1.35, i = floor(q), p = q - i, r = hs(i + sd), a = 0.10 + 0.62 * r * r; return a * pow(p, 1.1) * pow(max(0.0, 1.0 - p), 0.42) * 1.9 - w; }\n' + /* 往刀尖斜斜竄出去的一條，前面收尖、後面拖長 */
  'void main(){ float y = vUv.y, x = vUv.x, w = vW, S = abs(vS), rc = mix(mix(0.45, 1.0, step(0.5, x)), 0.55, S), I = clamp(uI, 0.4, 1.7), sd = (x < 0.5 ? 31.0 : 7.0) + vS * 17.0; vec3 tx = texture2D(tI, vec2(y * 1.5 - uT * 0.6 - w * 0.25, w * 0.55 + sd * 0.37)).rgb;\n' +
  ' float hgt = (0.5 + 0.42 * I) * rc * (0.9 + 0.35 * uE), ww = w / hgt; ww += sin(y * 21.0 - uT * 7.0 + sd) * 0.035; float f = max(lick(y, ww, 3.6, 1.25, sd), max(lick(y + 0.09, ww, 5.7, 2.0, sd + 40.0) * 0.85, lick(y + 0.03, ww, 8.3, 2.9, sd + 80.0) * 0.6)); f = max(f, 0.05 - ww) + (tx.r - 0.5) * 0.10 * smoothstep(0.0, 0.3, ww);\n' +
  ' float n = f / 0.40 + (tx.g - 0.5) * 0.22, z1 = smoothstep(0.02, 0.10, n), z2 = smoothstep(0.17, 0.25, n), z3 = smoothstep(0.42, 0.5, n), z4 = smoothstep(0.78, 0.9, n);\n' +
  ' vec3 c = mix(mix(mix(mix(vec3(0.30, 0.03, 0.015), vec3(0.74, 0.09, 0.02), z1), vec3(0.98, 0.36, 0.04), z2), vec3(1.0, 0.70, 0.16), z3), vec3(1.0, 0.94, 0.62), z4);\n' +
  ' float a = smoothstep(0.0, 0.045, f) * smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.93, 1.0, y)) * (0.6 + 0.2 * min(1.0, I)) * (1.0 - 0.35 * S); gl_FragColor = vec4(c * a, a); }';
const FLB = {};
function wear(g, id) { // 拿在手上的刀加上屬性的劍氣；赫焰換成畫出來的小火舌，玄岩的火星改成圓的（近看本來是一格一格的方塊）
  if (!g || !BL.wearAura) return; if (id === 'nb_rock' && !FLB.rk) { const a = BL.auraMat(id), b = BL.mat(id); if (a && b) { FLB.rk = 1; a.uniforms.uC.value.setHex(0x6a5c4c); a.uniforms.uK.value.setHex(0xd6c8b2); b.blade.emissive.setHex(0x8c7c68); } } /* 玄岩：刀身的光是灰褐色，不是火的橘色 */ BL.wearAura(g, id); const el = WEAPONS[id] && WEAPONS[id].blade && WEAPONS[id].blade.el; if (el !== '炎' && el !== '岩') return; const am = BL.auraMat && BL.auraMat(id); if (!am) return; let m = FLB[id];
  if (!m) { m = FLB[id] = am.clone(); if (el === '炎') { m.vertexShader = FLB_VS; m.fragmentShader = FLB_FS; loadBrush(); } else m.fragmentShader = am.fragmentShader.replace('float sp = step(0.94, hs(floor(vec2(x * 30.0, y * 60.0 - t * 9.0)))) * (1.0 - w);', () => 'vec2 sq = vec2(x * 30.0, y * 60.0 - t * 9.0), sc = fract(sq) - 0.5; float sp = step(0.93, hs(floor(sq))) * smoothstep(0.42, 0.1, length(sc)) * 1.4 * (1.0 - w);'); m.uniforms = Object.assign({}, am.uniforms, { tI: TI }); m.needsUpdate = true; }
  for (const c of g.children) if (c.userData.aura && c.material !== m) c.material = m;
}
/* 第三人稱的兩隻手：拳頭照著各自前臂的方向握，刀從拳頭裡伸出去；手肘挑手腕最順的位置（慢慢移，不跳）。
   手腕還是太彎（超過 WT）就把刀尖轉開一點，搆不到就把刀拉近一點。刀刃盡量轉到招式要的方向（手繞著刀柄最多轉 66°） */
const TG3 = BX.tpG = { R: { sv: 0.3, phi: 0, tl: 0, pole: null }, L: { sv: 0.3, phi: 0, tl: 0, pole: null }, a: 0, t: -9 }, WT = 40 * DEG, SVS = [-0.6, -0.2, 0.2, 0.6, 1.0, 1.4, 1.8, 2.2], TWK = BX.twk = { a: 1.2, k: 0.55, f: 0.5, f0: 1.4 };
/* 身體的樣子：骨盆到脖子一根軸、每個高度一個橢圓（量五個主角的身體得來）。手肘、前臂、手掌跑進去多深、要往哪裡推出來 */
const BD = { P: new V3(), A: new V3(), T: new V3(), S: new V3(), F: new V3(), H: new V3(), R: new V3(), L: 1, k: 1, on: false, push: new V3() }, _bp = new V3(), _br = new V3(), _bf = new V3(), _bo = new V3(), _bqq = new V3(), _bs = new V3(), ARM_R = [[0.12, 0.046], [0.3, 0.046], [0.5, 0.042], [0.7, 0.036], [0.88, 0.032], [1, 0.034], [1.22, 0.034]];
function bodySet(inst, RQ) { const o = inst._bd || (inst._bd = ['Pelvis', 'Neck', 'R_Thigh', 'L_Thigh', 'R_UpperArm', 'L_UpperArm'].map(n => inst.inner.getObjectByName('Bip01_' + n))); BD.on = o.every(Boolean); if (!BD.on) return; o[0].getWorldPosition(BD.P); o[1].getWorldPosition(BD.A).sub(BD.P); BD.L = BD.A.length() || 1; BD.A.divideScalar(BD.L);
  o[2].getWorldPosition(BD.T).sub(o[3].getWorldPosition(_bp)); BD.T.addScaledVector(BD.A, -BD.T.dot(BD.A)).normalize(); o[4].getWorldPosition(BD.S).sub(o[5].getWorldPosition(_bp)); BD.k = Math.max(0.78, Math.min(1.1, BD.S.length() / 0.39)); BD.S.addScaledVector(BD.A, -BD.S.dot(BD.A)).normalize(); BD.F.set(0, 0, 1).applyQuaternion(RQ); const hd = inst._hd || (inst._hd = inst.inner.getObjectByName('Bip01_Head')); if (hd) { hd.getWorldPosition(BD.H); BD.H.y += 0.05; BD.H.addScaledVector(BD.F, -0.005); BD.R.set(1, 0, 0).applyQuaternion(RQ); } else BD.H.set(0, -99, 0); }
/* 頭：一個橢圓球。高舉過頭的時候刀柄、手、前臂不可以從頭或脖子裡面過去，往額頭前上方讓開 */
function headPen(q, r, out) { _bp.copy(q).sub(BD.H); const x = _bp.dot(BD.R), y = _bp.y, z = _bp.dot(BD.F), a = 0.1 + r, b = 0.175 + r, c = 0.13 + r, e = Math.hypot(x / a, y / b, z / c); if (e >= 1) return 0; const l = Math.max(0.02, Math.hypot(x, y, z)), d = Math.min(0.2, l / Math.max(e, 0.12) * (1 - e));
  if (out) { out.set(0, y / (b * b) + 0.75 / b, 0).addScaledVector(BD.R, x / (a * a)).addScaledVector(BD.F, z / (c * c) + 0.75 / c); out.normalize(); } return d; }
/* 這個手肘位置，前臂要扭幾度（弧度）手掌才握得到刀柄；人的前臂大約只能扭 90 度 */
const _t1 = new V3(), _t2 = new V3(), _t3 = new V3(), _t4 = new V3(), _t5 = new V3();
function armTwist(o, spec, r, D) { const k = o.tk || (o.tk = new V3(0, 0, -1).applyQuaternion(o.q0.get(o.hand).clone().invert()).applyQuaternion(o.off.clone().invert())); const c = Math.cos(r.tl), s = Math.sin(r.tl), Z = _t1.copy(r.z).negate(), X = _t2.crossVectors(D, Z);
  const m = (v, out) => out.set(0, 0, 0).addScaledVector(X, v[0]).addScaledVector(D, v[1]).addScaledVector(Z, v[2]), x0 = m(spec.x, _t3), z0 = m(spec.z, _t4), xw = _t5.copy(x0).multiplyScalar(c).addScaledVector(z0, -s), zw = z0.multiplyScalar(c).addScaledVector(x0, s); xw.addScaledVector(zw, -xw.dot(zw)).normalize(); const yw = _t2.crossVectors(zw, xw), h = _t1.copy(xw).multiplyScalar(k.x).addScaledVector(yw, k.y).addScaledVector(zw, k.z);
  o.up.getWorldPosition(_t3).sub(r.el).negate(); const n = _t3.cross(r.fa); if (n.lengthSq() < 1e-5) return 0; n.normalize(); h.addScaledVector(r.fa, -h.dot(r.fa)); return Math.atan2(_t4.crossVectors(n, h).dot(r.fa), n.dot(h)); }
BX.armTwist = armTwist;
/* 兩隻前臂交叉的時候不可以互相穿過去：左前臂離右前臂不到 7.5 公分的量 */
function crossPen(a, r) { let m = 0; _t1.copy(r.wr).sub(r.el); const L2 = _t1.lengthSq() || 1; for (let t = 0.2; t < 1.05; t += 0.2) { _t2.copy(a.el).lerp(a.wr, t).sub(r.el); const u = sat(_t2.dot(_t1) / L2), d = _t2.addScaledVector(_t1, -u).length(); if (0.075 - d > m) m = 0.075 - d; } return m; }
BX.crossPen = crossPen;
function hiltPen(H, D, out) { let m = 0; for (const [y, r] of HILT_R) { const d = headPen(_bqq.copy(H).addScaledVector(D, y), r, out ? _bs : null); if (d > m) { m = d; if (out) out.copy(_bs); } } return m; }
const HILT_R = [[-0.125, 0.03], [-0.085, 0.052], [0, 0.03], [0.075, 0.052], [0.13, 0.035], [0.22, 0.012], [0.34, 0.012], [0.46, 0.012]]; BX.headPen = headPen; BX.hiltPen = hiltPen;
function bodyPen(q, r, out) { _bp.copy(q).sub(BD.P); const h = _bp.dot(BD.A) / BD.L; if (h < -0.24 || h > 0.9) return 0; const u = sat(h); _br.copy(BD.T).lerp(BD.S, u).addScaledVector(BD.A, 0).normalize(); _bf.crossVectors(BD.A, _br); const a = lerp(0.172, 0.158 * BD.k, sat(h * 2.4)) + r, c = 0.126 + r, x = _bp.dot(_br), z = _bp.dot(_bf) - 0.013, e = Math.hypot(x / a, z / c); if (e >= 1) return 0;
  const f = smooth(-0.24, -0.1, h) * (1 - smooth(0.76, 0.9, h)), l = Math.hypot(x, z), d = (l > 0.02 ? l / e * (1 - e) : c) * f; if (out) { _bo.copy(_br).multiplyScalar(x / (a * a)).addScaledVector(_bf, z / (c * c)); if (z > -0.05) _bo.addScaledVector(_bf, 0.6 / c); out.copy(_bo.normalize()); } return d; }
/* 整條前臂（手肘到拳頭）跑進身體的量；mx＝最深的那一點 */
function armPen(r, D, out) { let s = 0, m = 0; for (const [t, rr] of ARM_R) { _bqq.copy(r.el).lerp(r.wr, t); const d = Math.max(bodyPen(_bqq, rr, out ? _bs : null), 0) || headPen(_bqq, rr, out ? _bs : null); if (d > 0) { s += d; if (d > m) { m = d; if (out) out.copy(_bs); } } } ARMP.s = s / 7; return m; }
const ARMP = { s: 0 }; BX.body = BD; BX.armPen = armPen; BX.ARMP = ARMP;
/* 拳頭朝的方向離刀刃的方向幾弧度：0＝虎口順著刀背（正常的握法），超過 90 度＝手掌翻到下面托著。edgeOf：右手能轉到的刀刃方向 */
const _go = new V3(), _eR = new V3(), gripOff = (z, Ed, D) => { _go.copy(Ed).addScaledVector(D, -Ed.dot(D)); const l = _go.length(); return l < 1e-3 ? 0 : Math.acos(Math.max(-1, Math.min(1, z.dot(_go) / l))); };
function edgeOf(z, Ed, D, out) { _go.copy(Ed).addScaledVector(D, -Ed.dot(D)); const a = Math.max(-EL, Math.min(EL, Math.atan2(_bs.crossVectors(z, _go).dot(D), z.dot(_go)))); return out.copy(z).applyAxisAngle(D, a); }
function tpGrip(oR, oL, spec, H, D, Ed, RQ, dt, inst) {
  const ik = FPV.ik, near = G.t - TG3.t < 0.3 && G.t >= TG3.t; TG3.t = G.t; const up = BX.pose ? smooth(-0.02, 0.15, BX.pose.H.y) : 0, px = lerp(0.5, 0.85, up), py = lerp(-1, -0.2, up), pz = lerp(-0.25, 0.6, up); /* 手舉過肩膀：手肘朝前外側，不會翻到背後 */ const W = { R: { p: new V3(-px, py, pz).applyQuaternion(RQ), b: new V3(0.13, 0.24, 0).applyQuaternion(RQ) }, L: { p: new V3(px, py, pz).applyQuaternion(RQ), b: new V3(-0.13, 0.24, 0).applyQuaternion(RQ) } };
  const run = (S, sv) => ik.swordArm(S === 'R' ? oR : oL, spec[S], H, D, sv, TG3[S].r || (TG3[S].r = {}), W[S]);
  if (inst) bodySet(inst, RQ); else BD.on = false; if (!near) BD.push.set(0, 0, 0);
  for (let it = 0; it < 4; it++) { let ok = true; for (const S of ['R', 'L']) { const r = run(S, TG3[S].sv); if (r.far > 1e-3) { (S === 'R' ? oR : oL).up.getWorldPosition(_ga); H.addScaledVector(_gb.copy(r.wr).sub(_ga).normalize(), -r.far - 0.002); ok = false; } } if (ok) break; } /* 先拉回手搆得到的地方，再挑手肘的位置 */
  const H0 = _H0.copy(H); H.add(BD.push);
  const shL = oL.up.getWorldPosition(_ga).y; for (const S of ['R', 'L']) { const g = TG3[S]; let bs = 1e9, bv = g.sv; for (const sv of SVS) { const r = run(S, sv), c = Math.max(0, r.bend - 0.35) + 0.1 * Math.abs(sv - 0.3) + (near ? 0.12 * Math.abs(sv - g.sv) : 0) + 6 * r.far + TWK.k * Math.max(0, Math.abs(armTwist(S === 'R' ? oR : oL, spec[S], r, D)) - TWK.a) + (S === 'L' ? TWK.f * Math.max(0, gripOff(r.z, _eR, D) - TWK.f0) : 0) + (BD.on ? 16 * armPen(r, D) + 12 * ARMP.s : 0) + (S === 'L' ? 14 * crossPen(r, TG3.R.r) + (1 - up) * 9 * Math.max(0, r.el.y - shL + 0.22) : 0); /* 左手肘不要抬到肩膀那麼高 */ if (c < bs) { bs = c; bv = sv; } } const mv = 13 * dt; g.sv = near ? g.sv + Math.max(-mv, Math.min(mv, (bv - g.sv) * (1 - Math.exp(-dt * 28)))) : bv; if (S === 'R') edgeOf(run(S, g.sv).z, Ed, D, _eR); }
  if (BD.on) { H.copy(H0); for (let it = 0; it < 9; it++) { let ok = true; { const m = hiltPen(H, D, _pO); if (m > 0.004) { H.addScaledVector(_pO, Math.min(0.07, m * 0.8)); ok = false; } } for (const S of ['R', 'L']) { const m = armPen(run(S, TG3[S].sv), D, _pO); if (m > 0.004) { H.addScaledVector(_pO, Math.min(0.09, m * 0.85)); ok = false; } } if (ok) break; } H.sub(H0); if (H.length() > 0.3) H.setLength(0.3); if (near) BD.push.lerp(H, 1 - Math.exp(-dt * (H.lengthSq() > BD.push.lengthSq() ? 80 : 16))); else BD.push.copy(H); H.copy(H0).add(BD.push); } /* 前臂會穿過肚子的時候，兩隻手連刀一起往外推（慢慢推，不會跳） */
  _dc0.copy(D); for (let it = 0; it < 4; it++) { let ok = true; for (const S of ['R', 'L']) { const o = S === 'R' ? oR : oL, r = run(S, TG3[S].sv); if (r.far > 1e-3) { o.up.getWorldPosition(_ga); H.addScaledVector(_gb.copy(r.wr).sub(_ga).normalize(), -r.far - 0.002); ok = false; }
      if (r.bend > WT) { const b = Math.asin(Math.max(-1, Math.min(1, -r.fa.dot(D)))), k = (b < ik.TLO - 0.2 ? 1 : b > ik.THI + 0.2 ? -1 : 0) * -(r.bend - WT) * (S === 'R' ? 0.8 : 0.45); if (Math.abs(k) > 0.004) { _ga.crossVectors(r.fa, D); if (_ga.lengthSq() > 1e-6) { D.applyAxisAngle(_ga.normalize(), Math.max(-0.2, Math.min(0.2, -k))).normalize(); ok = false; } } } } if (ok) break; }
  { _dc.setFromUnitVectors(_dc0, D); const c = TG3.dc || (TG3.dc = new Q4()); if (near) c.rotateTowards(_dc, 5 * DEG * Math.min(3, dt * 60)); else c.copy(_dc); if (c.angleTo(_dc) > 0.002) D.copy(_dc0).applyQuaternion(c).normalize(); } /* 手腕彎太多時刀會偏過去一點：慢慢偏，不要一格跳過去 */
  const R = run('R', TG3.R.sv), Lr = run('L', TG3.L.sv); Ed.addScaledVector(D, -Ed.dot(D)); if (Ed.lengthSq() < 1e-6) Ed.copy(R.z); Ed.normalize(); let a = Math.atan2(_ga.crossVectors(R.z, Ed).dot(D), R.z.dot(Ed)); const mx = 20 * DEG * Math.min(3, dt * 60); if (near) a += TW * Math.round((TG3.a - a) / TW); a = Math.max(-EL, Math.min(EL, a)); a = TG3.a = near ? TG3.a + Math.max(-mx, Math.min(mx, a - TG3.a)) : a;
  Ed.copy(R.z).applyAxisAngle(D, a); TG3.R.phi = -a; TG3.R.tl = R.tl; TG3.R.bend = R.bend; TG3.R.pole = R.pole.clone(); TG3.L.phi = -Math.atan2(_ga.crossVectors(Lr.z, Ed).dot(D), Lr.z.dot(Ed)); TG3.L.tl = Lr.tl; TG3.L.bend = Lr.bend; TG3.L.pole = Lr.pole.clone(); return TG3;
}
const SK = { n: null, t: -9 }; BX.skyCam = () => { const n = SK.n; if (S.tg && S.mv && S.tg.hp > 0 && !S.tg.removed && (S.tg.y - W.groundY(S.tg.x, S.tg.z, S.tg.y) > 1.6)) { SK.n = S.tg; SK.t = G.t; } if (!n || n.removed || n.hp <= 0 || G.t - SK.t > 2 || G.t < SK.t || P().veh) return null; return { n, top: n.y + npcH(n) * 2, r: npcR(n) }; }; /* 給鏡頭用：正在打天上的誰（打完再看兩秒） */
const _dc0 = new V3(), _dc = new Q4(), _H0 = new V3(), _pO = new V3(), TRAIL_D = dv(-42, -44), TRW = new V3(-0.27, -0.42, 0.15), CR = { w: 0, t: -1 }, _cw = new V3(), _cs = new V3();
/* 一手提刀走路：手往外往前移，和右腰那把的柄隔開；手只留一點點擺動 */
function carryArm(inst, RQ, qH, w) { const p = P(), IK = FPV.ik, on = (p.speed || 0) > 0.8 && !S.mv && !p.crouch && p.jumpT === undefined && !p.swim && !p.climb && !p.vault && !(BL.dw && BL.dw.ph && !BL.dw.ra) ? 1 : 0; if (CR.t !== G.t) { CR.t = G.t; CR.w += (on - CR.w) * (1 - Math.exp(-(S.dt || 1 / 60) * 9)); } const k = CR.w * (1 - w); if (k < 0.01) return;
  const o = IK.arm(inst, 'R'), sh = o.up.getWorldPosition(_cs), wr = o.hand.getWorldPosition(_cw), B = [o.up, o.fore, o.hand], q0 = B.map(b => b.quaternion.clone()), L = (o.a + o.b) / 0.53; wr.sub(sh); const t = new V3(TRW.x * L, TRW.y * L, TRW.z * L).applyQuaternion(RQ).lerp(wr, 0.22).add(sh); o.hinge = true; IK.solveArm(o, t, qH, new V3(-0.75, -0.25, -0.75).normalize().applyQuaternion(RQ)); o.hinge = false; if (k < 0.99) { B.forEach((b, i) => b.quaternion.copy(q0[i].slerp(b.quaternion, k))); o.up.updateMatrixWorld(true); } }
function holdBlade(h, inst, id) {
  const IK = FPV.ik; if (!IK || !inst.tpGun || !inst.bones.armL) return;
  const gp = IK.gunInHand(inst.av, id); if (!gp) return;
  inst.root.updateWorldMatrix(true, false); const RQ = inst.root.getWorldQuaternion(new Q4()), w = BX.tpW, hb = inst.bones.handR;
  // 一手拿（走路、跑步）：刀尖朝後下方，刀刃朝下
  if (w < 0.999) { const D = TRAIL_D.clone().normalize(), Ed = new V3(0, -1, 0).addScaledVector(D, D.y).normalize(), Z = Ed.clone().negate(), X = new V3().crossVectors(D, Z), qW = new Q4().setFromRotationMatrix(_mat.makeBasis(X, D, Z)), want = qW.multiply(gp.qh); carryArm(inst, RQ, RQ.clone().multiply(want), w);
    hb.parent.updateWorldMatrix(true, false); hb.parent.getWorldQuaternion(_q2); hb.quaternion.copy(_q2.clone().invert().multiply(RQ).multiply(want)); hb.updateMatrixWorld(true); }
  if (w > 0.001 && BX.pose) {
    const oR = IK.arm(inst, 'R'), oL = IK.arm(inst, 'L'), sm = smOf(inst), RM = inst.root.matrixWorld, spec = FPV.GRIPS[id], S0 = BX.pose, H = sm.clone().add(S0.H).applyMatrix4(RM), D = S0.D.clone().applyQuaternion(RQ).normalize(), Ed = S0.Ed.clone().applyQuaternion(RQ);
    const g = tpGrip(oR, oL, spec, H, D, Ed, RQ, S.dt || 1 / 60, inst), Mw = new THREE.Matrix4().makeBasis(new V3().crossVectors(D, _v1.copy(Ed).negate()), D, _v2.copy(Ed).negate()); Mw.setPosition(H.x + D.x * 0.125, H.y + D.y * 0.125, H.z + D.z * 0.125);
    const tR = IK.handTarget(oR, IK.tiltGrip(IK.rotGrip(spec.R, g.R.phi), g.R.tl), Mw); solveBlend(oR, tR, g.R.pole, w);
    placeSword(inst, gp); { const Ml = _mat.copy(RM).invert().multiply(Mw); Ml.decompose(_v1, _q1, _v2); const k = w > 0.985 ? 1 : w * w; inst.tpGun.position.lerp(_v1, k); inst.tpGun.quaternion.slerp(_q1, k); } inst.tpGun.updateMatrixWorld(true);
    const tL = IK.handTarget(oL, IK.tiltGrip(IK.rotGrip(spec.L, g.L.phi), g.L.tl), inst.tpGun.matrixWorld); solveBlend(oL, tL, g.L.pole, w);
    if (w > 0.4) { const fc = IK.FIT[(inst.av.rig || inst.av.name) + '|' + id]; if (fc && fc.R && fc.R.b) { IK.barFingers(oR, fc.R.b, g.R.tl); IK.barFingers(oL, fc.L.b, g.L.tl); } else for (const o of [oR, oL]) { const fl = IK.TPF.bar; for (let i = 1; i < 5; i++) for (let k = 0; k < 3; k++) IK.flex(o, i, k, fl.f[i - 1][k]); } } /* 手指繞著刀柄包住 */
  } else placeSword(inst, gp);
}
{ const baseHold = FPV.tpHold;
  FPV.tpHold = function (h, inst, aimW) {
    const r = baseHold.call(this, h, inst, aimW), id = h.heldId, p = P();
    if (r && id && WEAPONS[id] && WEAPONS[id].blade && p && h === p.h) { try { wear(inst.tpGun, id); BX.tpBlade = inst.tpGun; holdBlade(h, inst, id); } catch (e) { report(e); } } /* 刀刃上燒著的劍氣（blades.js） */
    return r;
  }; }

const TK = { k: 0, t: -1 }, _kP = new V3(), _kC = new V3(), _kQ = new Q4(), _kE = new THREE.Euler();
if (BL.drawTick) { const base = BL.drawTick; BL.drawTick = function (dt, r) { const o = base.apply(this, arguments); try { tuck(r, dt || 0); } catch (e) { report(e); } return o; }; }
function tuck(r, dt) { if (!r || !r.gH || !r.hs) return; const p = P(), wd = WEAPONS[p.cur], on = wd && wd.blade && S.mv && !p.veh && !(BL.dw && BL.dw.ph); if (TK.t !== G.t) { TK.t = G.t; TK.k += ((on ? 1 : wd && wd.blade && BX.tpW > 0.4 && !p.veh && !(BL.dw && BL.dw.ph && !BL.dw.ra) ? 0.6 : 0) - TK.k) * (1 - Math.exp(-dt * (on ? 14 : 5))); } if (TK.k < 0.004) return;
  for (const i of [0, 1]) { const g = r.gH[i], C = r.hs[i] && r.hs[i].C, s = i ? -1 : 1; if (!C || !g) continue; _kQ.setFromEuler(_kE.set(0.16 * TK.k, 0.3 * s * TK.k, 0)); _kC.copy(C); g.position.sub(_kC).applyQuaternion(_kQ).add(_kC); g.position.z -= 0.13 * TK.k; g.position.x += 0.012 * s * TK.k; g.quaternion.premultiply(_kQ); } }
BX.tuck = TK;
/* ---------- 刀光 ----------
   每一格記下刀真正在哪裡（第三人稱記相對於主角的位置，第一人稱記在手的小場景裡），中間用圓弧補滿，刷成一條筆觸：
   最前面永遠貼著刀身，後面慢慢往外張開、從起刀的地方開始碎掉。刀開始砍就出現，刀停下來就不再長。 */
const RBN = 46, RBJ = 6, RBB = [Math.tan(32 * DEG), Math.tan(-24 * DEG)], RIBS = BX.ribs = [];
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/* 這一刻是不是正在砍（舉刀、收刀的時候沒有刀光） */
function inCut(m, u) { for (const sg of m.def.segs || []) if (sg.arc && u >= sg.u0 && u <= sg.u1) { const w = sg.wind === undefined ? 0.45 : sg.wind; return smooth(w - 0.02, w + 0.08, (u - sg.u0) / (sg.u1 - sg.u0)); } return m.def.spin && u > m.def.spin.u0 && u < m.def.spin.u1 ? 1 : 0; }
/* 現在在砍的是哪一刀：k 名字（換一刀就換一條刀光）、tot 大概會轉多少、big 招式 */
function cutKey(m) {
  if (!m) return null; const big = !!m.def.form, u = Math.min(1, m.t / m.dur);
  if (m.def.leap) { const lp = m.leap; if (lp.state === 1 && lp.spin > 0.05) return { k: 'sp', tot: TW * 0.98, big, ring: true }; if (lp.state === 1 && lp.hitT !== undefined && m.t - lp.hitT < 0.19) return { k: 'hit', tot: 2.1, big }; if (lp.state === 2 && m.t - lp.t1 < 0.2) return { k: 'slam', tot: 2.5, big }; return null; }
  if (m.def.spin && u > m.def.spin.u0 && u < m.def.spin.u1) return { k: 'spin', tot: TW, big, ring: true };
  for (let i = 0; i < (m.def.segs || []).length; i++) { const sg = m.def.segs[i]; if (sg.arc && u >= sg.u0 && u <= sg.u1 && inCut(m, u) > 0.05) return { k: 'c' + i, tot: sg.arc.ang * (sg.arc.ov ? 1.12 : 1), big }; } return null;
}
function mkRib(fp) {
  const J1 = RBJ + 1, n = RBN * J1 * 2, g = new THREE.BufferGeometry(), idx = []; for (let l = 0; l < 2; l++) for (let i = 0; i < RBN - 1; i++) for (let j = 0; j < RBJ; j++) { const a = l * RBN * J1 + i * J1 + j; idx.push(a, a + J1, a + 1, a + 1, a + J1, a + J1 + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, brushMat('水')); mesh.name = fp ? 'bladeRibFp' : 'bladeRib'; mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false; const r = { mesh, fp, raw: [], live: false, cut: false, t: 0, t1: 0 }; RIBS.push(r); return r;
}
function ribStart(fp, el, ck, scene) {
  let r = RIBS.find(q => q.fp === fp && !q.live) || (RIBS.filter(q => q.fp === fp).length < 5 ? mkRib(fp) : RIBS.filter(q => q.fp === fp).sort((a, b) => b.t1 - a.t1)[0]); if (r.mesh.parent !== scene) scene.add(r.mesh);
  brushSet(r.mesh.material, el); r.raw.length = 0; r.ax = null; r.es = 0; Object.assign(r, { live: true, cut: true, t: 0, t1: 0, el, key: ck.k, mv: S.mv, tot: ck.tot, big: ck.big, ring: !!ck.ring }); r.mesh.material.uniforms.uH.value = Math.random(); return r;
}
/* G0＝鍔的位置、Dr＝刀尖方向（都在 scene 的座標；第三人稱是相對於主角）；ox oy oz 主角在哪裡 */
function ribStep(fp, scene, el, G0, Dr, dt, ox, oy, oz) {
  const ck = cutKey(S.mv); let cur = RIBS.find(q => q.fp === fp && q.cut);
  if (cur && (!ck || cur.key !== ck.k || cur.mv !== S.mv || cur.slow)) { cur.cut = false; cur = null; }
  if (!cur && ck && !(ck.k === (RIBS.lastK || {})[fp ? 'f' : 't'] && S.mv === (RIBS.lastM || {})[fp ? 'f' : 't'])) { cur = ribStart(fp, el, ck, scene); (RIBS.lastK || (RIBS.lastK = {}))[fp ? 'f' : 't'] = ck.k; (RIBS.lastM || (RIBS.lastM = {}))[fp ? 'f' : 't'] = S.mv; }
  for (const r of RIBS) { if (r.fp !== fp || !r.live) continue; r.t += dt;
    if (r === cur) { const L = r.raw, a = L.length ? L[L.length - 1] : null, an = a ? a.D.angleTo(Dr) : 0; if (a && an < 0.004) { a.G.copy(G0); a.D.copy(Dr); a.t = r.t; } else { L.push({ G: G0.clone(), D: Dr.clone(), t: r.t, w: (a ? a.w + an : 0) }); if (!r.ring && an > 0.03) { _rQ.crossVectors(a.D, Dr).normalize(); if (r.ax && r.ax.dot(_rQ) < 0.72 && L[L.length - 1].w - L[0].w < r.tot * 0.5) L.splice(0, L.length - 2); (r.ax || (r.ax = new V3())).copy(_rQ); } } if (L.length > 90) L.shift(); r.slow = !r.ring && L.length > 3 && L[L.length - 1].w > r.tot * 0.62 && an / Math.max(1e-3, dt) < (fp ? 2.5 : 5); r.ox = ox; r.oy = oy; r.oz = oz; r.t1 = 0; } else r.t1 += dt;
    const fade = fp ? (r.big ? 0.16 : 0.12) : r.big ? 0.34 : 0.2, m = r.mesh.material.uniforms; if (r.t1 > fade || r.raw.length < 2 && !r.cut) { r.live = r.cut = false; r.mesh.visible = false; continue; }
    if (r.raw.length < 2 || L_(r) < 0.05) { r.mesh.visible = false; continue; } m.uD.value = r.t1 <= 0 ? -0.1 : -0.1 + 1.3 * Math.pow(r.t1 / fade, 0.85); m.uA.value = (fp ? 0.92 : 1) * sat(r.t / 0.03); m.uT.value = r.t; r.mesh.position.set(r.ox, r.oy, r.oz); ribGeo(r); r.mesh.visible = !(fp ? !FPV.active() : FPV.active()); }
}
const L_ = r => r.raw[r.raw.length - 1].w - r.raw[0].w, _rG = new V3(), _rD = new V3(), _rN = new V3(), _rP = new V3(), _rQ = new V3(), _b1 = new V3(), _b2 = new V3(), _b3 = new V3(), _b4 = new V3(), _bA = new V3();
/* 每個取樣點的轉軸＝前後兩段的平均（轉得多的那段算得重），刀光轉彎的地方才會是圓的、不是折線 */
function ribAx(raw) { const K = raw.length; for (let i = 0; i < K; i++) { const q = raw[i], a = q.A || (q.A = new V3()); a.set(0, 0, 0); if (i) a.add(_bA.crossVectors(raw[i - 1].D, q.D)); if (i < K - 1) a.add(_bA.crossVectors(q.D, raw[i + 1].D)); a.addScaledVector(q.D, -a.dot(q.D)); if (a.lengthSq() < 1e-8) { if (i) a.copy(raw[i - 1].A); else a.set(0, 0, 0); } else a.normalize(); if (i && a.dot(raw[i - 1].A) < -0.2) a.negate(), q.flip = true; else q.flip = false; } }
const sph = (o, a, b, t) => { const c = Math.min(1, Math.max(-1, a.dot(b))), g = Math.acos(c); if (g < 1e-3) return o.copy(a).lerp(b, t).normalize(); const s = Math.sin(g), x = Math.sin((1 - t) * g) / s, y = Math.sin(t * g) / s; return o.set(a.x * x + b.x * y, a.y * x + b.y * y, a.z * x + b.z * y); };
const EO = { s: 1 }; function edgeOn(r) { if (r.fp || r.ring || !r.ax || !G.camera) return 0; const C = G.camera.position; _bA.set(r.ox - C.x, r.oy + 1.2 - C.y, r.oz - C.z).normalize(); const d = _bA.dot(r.ax); if (!r.es) r.es = d > 0 ? -1 : 1; EO.s = r.es; return 1 - smooth(0.3, 0.7, Math.abs(d)); }
function ribGeo(r) {
  const raw = r.raw, K = raw.length, w0 = raw[0].w, all = raw[K - 1].w - w0, P0 = r.mesh.geometry.attributes.position, U0 = r.mesh.geometry.attributes.uv, pos = P0.array, uv = U0.array, J1 = RBJ + 1, tip = BL.tipY, tot = Math.max(r.tot, all), fp = r.fp, eo = edgeOn(r), _ax = ribAx(raw), el = r.el, E = (fp ? (r.big ? 0.15 : 0.1) : (r.big ? 1.0 : 0.52)) * (por() ? 0.66 : 1) * (el === '雷' ? 0.86 : 1), ed = EDGE[el]; let j = 0;
  for (let i = 0; i < RBN; i++) { const k = i / (RBN - 1), w = w0 + all * k; while (j < K - 2 && raw[j + 1].w < w) j++; const b = raw[j], c = raw[j + 1], a = raw[Math.max(0, j - 1)], d = raw[Math.min(K - 1, j + 2)], t = sat((w - b.w) / Math.max(1e-5, c.w - b.w));
    const an = b.D.angleTo(c.D); _rN.copy(b.A).lerp(c.A, t); if (_rN.lengthSq() > 1e-6) _rN.normalize(); _b1.copy(b.D).applyAxisAngle(b.A, (b.flip ? -an : an) / 3); _b2.copy(c.D).applyAxisAngle(c.A, (c.flip ? an : -an) / 3); if (b.A.lengthSq() < 0.5 || c.A.lengthSq() < 0.5 || an < 0.01) sph(_rD, b.D, c.D, t); else { sph(_b3, b.D, _b1, t); sph(_b4, _b1, _b2, t); sph(_b1, _b2, c.D, t); sph(_b2, _b3, _b4, t); sph(_b3, _b4, _b1, t); sph(_rD, _b2, _b3, t); } _rG.set(cr(a.G.x, b.G.x, c.G.x, d.G.x, t), cr(a.G.y, b.G.y, c.G.y, d.G.y, t), cr(a.G.z, b.G.z, c.G.z, d.G.z, t));
    const u = Math.min(1, all * k / tot), age = r.t - lerp(b.t, c.t, t), gw = 1 - Math.exp(-age * (r.big ? 10 : 13)), ta = r.ring ? 0.55 + 0.45 * sat(k * 3) : Math.pow(sat(k * 1.9 + 0.02), 0.6), er = 1 - smooth(fp ? 0.03 : r.big ? 0.14 : 0.1, fp ? 0.15 : r.big ? 0.42 : 0.3, age), s = u * 2 - 1, ex = E * gw * ta * (1 + 0.3 * ed[1](s) + 0.55 * ed[2](s)), zz = el === '雷' ? zigs(s) * (fp ? 0.03 : r.big ? 0.16 : 0.11) * gw * ta : 0;
    const s1 = tip + 0.02 + ex + zz, s0 = lerp(0.1, tip * (fp ? 0.62 : 0.42), gw), si = s1 - (s1 - s0) * (el === '雷' ? ta * (r.ring ? 1 : Math.pow(sat(k * 2.6 + 0.03), 0.8)) : lerp(1, ta, gw)) * er; /* er：先刷的地方先收細，尾巴追著刀 */
    for (let l = 0; l < 2; l++) for (let q = 0; q <= RBJ; q++) { const v = q / RBJ, x = si + (s1 - si) * v / 0.76, o = Math.max(0, x - tip * 0.75), lat = lerp(RBB[l], EO.s * (l ? 0.5 : 0.95), eo) * o * gw * (r.ring ? 0.6 : 1); _rP.copy(_rG).addScaledVector(_rD, x).addScaledVector(_rN, lat); const n = (l * RBN + i) * J1 + q; pos[n * 3] = _rP.x; pos[n * 3 + 1] = _rP.y; pos[n * 3 + 2] = _rP.z; uv[n * 2] = (l ? 2 : 0) + u; uv[n * 2 + 1] = v; } }
  r.mesh.material.uniforms.uG.value = Math.min(1, all / tot) + 0.21; P0.needsUpdate = true; U0.needsUpdate = true;
}
const _tG = new V3(), _tD = new V3(), _tQ = new Q4();
G.onTick.push(function () { // 第三人稱的刀光（角色位置這一格已經定了）
  const p = P(), wd = WEAPONS[p.cur], inst = p.h && p.h.sk, on = wd && wd.blade && !FPV.active() && inst && inst.tpGun && !p.veh; if (!on) { for (const r of RIBS) if (!r.fp && r.live) { r.live = r.cut = false; r.mesh.visible = false; } return; }
  try { inst.tpGun.updateWorldMatrix(true, false); _tG.setFromMatrixPosition(inst.tpGun.matrixWorld); _tD.set(0, 1, 0).transformDirection(inst.tpGun.matrixWorld); _tG.x -= p.x; _tG.y -= p.y; _tG.z -= p.z; ribStep(false, G.scene, wd.blade.el, _tG, _tD, S.dt || 1 / 60, p.x, p.y, p.z); } catch (e) { report(e); }
});

/* ---------- 第一人稱：畫面裡的手握刀 ----------
   架式（sw＝0）：兩手在畫面右下，刀尖往左上斜斜指向前方。
   出刀（sw＝1）：同一條揮刀曲線換到鏡頭座標，右手帶著刀從畫面一邊掃到另一邊，左手放開、收到腰邊（兩隻手都握著的話，左前臂會整條橫在畫面下方、手腕也會折）。
   右手要放哪裡、刀要微調多少，查事先找好的表（BX.fpT：刀的幾十個方向，每個方向最自然的握法），中間的方向平滑內插，所以不會跳。
   舉刀過頭、等著往下劈的時候（two＝1）左手握回來。 */
const toCam = v => { v.x = -v.x; v.z = -v.z; return v; };
const FPM = BX.fpm = { c0: new V3(0, -0.17, 0.13), s: new V3(0.74, 0.8, 0.5), h: new V3(0.15, -0.17, -0.46), d1: new V3(-0.36, 0.76, -0.54), e1: new V3(0.92, 0.3, -0.2), near: 0.36 };
const READY_H = new V3(-0.03, -0.37, 0.34), READY_E = new V3(0, -Math.cos(31 * DEG), Math.sin(31 * DEG)); let FPQ = new Q4(), FPC = new V3(), FPROLL = 0;
const fpLin = v => { toCam(v); v.x *= FPM.s.x; v.y *= FPM.s.y; v.z *= FPM.s.z; return v.applyQuaternion(FPQ); };
const fpPt = v => fpLin(v.clone().sub(FPM.c0)).add(FPC), fpDir = v => fpLin(v.clone()).normalize(), fpEdge = (e, d) => { e.addScaledVector(d, -e.dot(d)).normalize(); return e.applyAxisAngle(d, FPROLL); };
const fpInit = BX.fpInit = () => { FPQ.identity(); const d0 = fpDir(READY_D.clone()), d1 = FPM.d1.clone().normalize(); FPQ.setFromUnitVectors(d0, d1);
  const e0 = fpDir(READY_E.clone()), want = FPM.e1.clone(); want.addScaledVector(d1, -want.dot(d1)).normalize(); e0.addScaledVector(d1, -e0.dot(d1)).normalize();
  FPROLL = Math.atan2(new V3().crossVectors(e0, want).dot(d1), e0.dot(want)); FPC.set(0, 0, 0); const r = fpPt(READY_H); FPC.copy(FPM.h).sub(r); };
fpInit();
/* 刀身任何一點離鏡頭太近就整把往前推（揮到身後、轉身的招式也不會整片蓋住畫面） */
const fpKeep = (H, D) => { let dm = 9; for (let k = 0.12; k <= 0.86; k += 0.06) { const x = H.x + D.x * k, y = H.y + D.y * k, z = H.z + D.z * k; dm = Math.min(dm, Math.sqrt(x * x + y * y + z * z)); } let dh = 9; for (let k = -0.14; k <= 0.14; k += 0.035) { const x = H.x + D.x * k, y = H.y + D.y * k, z = H.z + D.z * k; dh = Math.min(dh, Math.sqrt(x * x + y * y + z * z)); } /* 兩隻手和柄頭也不可以貼到鏡頭上 */
  const need = Math.max(FPM.near - dm, 0.43 - dh); if (need > 0) H.z -= need; return H; };
const both = rig => !(rig && rig.lh < 0.5); /* 左手現在有沒有握著 */
/* 第一人稱：揮完刀還要看得到刀身——刀的方向往左右最多約 41°、往下最多約 18°（舉過頭的不管），握刀的手不掉出畫面下緣 */
const fpAim = D => { const el = Math.asin(Math.max(-1, Math.min(1, D.y))), az = Math.atan2(D.x, -D.z), w = Math.max(0, Math.min(1, (1.05 - el) / 0.5)), A = 0.72;
  const a2 = az * (1 - w) + A * Math.tanh(az / A) * w, e2 = el < -0.17 ? -0.17 - 0.14 * Math.tanh((-0.17 - el) / 0.14) : el, c = Math.cos(e2);
  return new V3(Math.sin(a2) * c, Math.sin(e2), -Math.cos(a2) * c); };
const fpHand = (H, cam) => { const z = -H.z; if (!cam || z < 0.2) return H; const t = Math.tan(cam.fov * Math.PI / 360), a = cam.aspect || 1.6;
  H.y = Math.max(H.y, -0.8 * z * t); H.x = Math.max(-0.7 * z * t * a, Math.min(0.62 * z * t * a, H.x)); return H; };
BX.fpAim = fpAim; BX.fpHand = fpHand;
/* 握刀柄：手指繞著柄包住（bar＝柄多粗），大拇指扣在對面；右手靠近鍔、左手在柄尾。蓋掉 blades.js 裡固定握拳的舊握法（那個柄會浮在手的前面） */
for (const id of BL.ids || []) FPV.GRIPS[id] = { R: { K: [0.031, -0.049, -0.016], z: [0, 0, -1], x: [0, -1, 0], bar: 0.0163, thumb: [-0.0225, -0.056, 0.008] }, L: { K: [-0.031, -0.207, -0.016], z: [0, 0, -1], x: [0, -1, 0], bar: 0.0163, thumb: [0.0225, -0.214, 0.008] } };
const FPW = { a: 0 }; BX.fpW = FPW;
/* 出刀時刀尖的方向（鏡頭座標：x 右、y 上、z 往後）。真的照身體的方向畫，揮完刀時刀尖會正對畫面深處、只看得到柄頭，所以換成看得清楚的方向：
   往後的部分換成斜斜往前；往下劈的時候偏左一點；揮完刀刀身斜斜朝左上；刀舉到身體後面時豎起來；往右邊的時候也往上翹一點（不然刀身整支跑出畫面）。two：兩手舉著刀的時候不偏左 */
const fpSw = BX.fpSw = (D0, two) => { const D = toCam(D0.clone()), a = -D.z; let f = 0.5 * (a + 0.42 + Math.sqrt((a - 0.42) * (a - 0.42) + 0.05)), x = D.x, y = D.y; x -= 0.7 * (1 - (two || 0)) * smooth(0, 0.5, a) * smooth(0.4, -0.35, y) * (1 - smooth(0.2, 0.75, Math.abs(x)));
  y = 0.5 * (y + 0.2 + Math.sqrt((y - 0.2) * (y - 0.2) + 0.06)); y += 0.5 * smooth(0.1, -0.75, a) * (1 - smooth(0.35, 0.85, y)) * lerp(0.1, 1, smooth(-0.35, 0.3, D.y)); if (x > 0.42) { y += 0.3 * (x - 0.42) * (1 - smooth(0.4, 0.9, y)); x = 0.42 + (x - 0.42) * 0.6; } else if (x < -0.65) x = -0.65 + (x + 0.65) * 0.6; const r = Math.hypot(x, y); if (r < 0.55) y += (0.55 - r) * 0.9; f *= 1 - 0.22 * smooth(0.35, 0.8, Math.abs(x)); return D.set(x, y, -f).normalize(); };
/* 刀的方向每格最多轉多少：一招接一招時方向會一下子差很遠，刀要真的「轉過去」，不可以閃到另一邊；砍下去的那幾格放寬，才跟得上 */
const FPL = { d: new V3(0, 1, 0), e: new V3(0, 0, -1), t: -9, ax: new V3(1, 0, 0), th: 0 }, _fp0 = new V3(), _fq1 = new Q4(), _fq2 = new Q4();
const cutting = BX.cutting = m => !!m && (m.def.leap ? m.leap.state === 2 || m.leap.spin > 0 || m.leap.state === 1 && m.leap.hitT !== undefined && m.t - m.leap.hitT < 0.2 : inCut(m, Math.min(1, m.t / m.dur)) > 0.05);
/* 往上撩的刀（第一人稱）：先把刀尖壓到畫面下緣，再由下往上劃過準心，手臂跟著往上伸 */
const FPU = { w: 0, th: 0, sd: 1, H: new V3(), t: -9 }, fpUpDir = (th, sd) => { const el = lerp(-25, 66, th) * DEG, az = sd * lerp(por() ? 26 : 54, -20, th) * DEG - 4 * DEG, c = Math.cos(el); return new V3(Math.sin(az) * c, Math.sin(el), -Math.cos(az) * c); };
const fpUpAt = dt => { const m = S.mv; let sg = null; if (m) { const u = Math.min(1, m.t / m.dur); sg = (m.def.segs || []).find(q => q.fpUp && u >= q.u0 && u <= q.u1 + 0.07); if (sg) { const k = sat((u - sg.u0) / (sg.u1 - sg.u0)), w = sg.wind, x = (k - w) / (1 - w); if (!m.fpD0 || m.fpS !== sg) { m.fpS = sg; m.fpD0 = FPL.d.clone(); FPU.w0 = FPU.w; } FPU.sd = sg.fpUp; FPU.th = x <= 0 ? 0 : sat(-0.05 + OV * sweep(x * 0.5 / (sg.strike || 0.42))); const d0 = fpUpDir(FPU.th, FPU.sd), q = easeOut(sat(k / (w * 0.85))); FPU.w = Math.max(FPU.w0, smooth(0, 0.8, k / w)); if (q < 1) { const a = m.fpD0.angleTo(d0); _fq2.identity().slerp(_fq1.setFromUnitVectors(m.fpD0, d0), q); d0.copy(m.fpD0).applyQuaternion(_fq2); void a; } FPU.H.set(FPU.sd > 0 ? lerp(0.07, 0.11, FPU.th) : lerp(0.13, 0.12, FPU.th), lerp(-0.215, 0.0, smooth(0, 1, FPU.th)), lerp(-0.47, -0.5, FPU.th)); return d0; } }
  FPU.w *= Math.exp(-dt * 7); if (FPU.w < 0.004) FPU.w = 0; return null; };
const fpIn = (pose, dt) => { const up = fpUpAt(dt); const near = G.t >= FPL.t && G.t - FPL.t <= 0.25, back = near && !S.mv && (pose.sw || 0) < 0.999, d = up || (back ? FPL.d.clone() : fpSw(pose.D)), e = back ? FPL.e.clone() : toCam(pose.Ed.clone()); /* back：收刀，直接從最後的方向回到架式，不照身體繞一圈 */
  if (!near) { FPL.d.copy(d); FPL.th = 0; } _fp0.copy(FPL.d);
  if (!near) FPL.d.copy(d); else { const a = FPL.d.angleTo(d), mx = (cutting(S.mv) ? 38 : 13) * DEG * Math.min(3, dt * 60); if (a > mx) FPL.d.applyQuaternion(_fq2.identity().slerp(_fq1.setFromUnitVectors(FPL.d, d), mx / a)).normalize(); else FPL.d.copy(d); }
  { const st = _fp0.angleTo(FPL.d), k = Math.min(3, dt * 60); if (st > 9 * DEG * k) FPL.ax.crossVectors(_fp0, FPL.d).normalize(); const still = S.mv && st < 1.2 * DEG * k && !(S.mv.def.leap && S.mv.leap.state < 2); FPL.th += ((still ? 9 * DEG : 0) - FPL.th) * Math.min(1, dt * (still ? 4.5 : back ? 6 : 14)); } /* 砍完停住的時候，刀順著剛剛的方向再慢慢帶過去一點，不會整隻手定格 */
  FPL.t = G.t; d.copy(FPL.d); if (FPL.th > 1e-4) d.applyAxisAngle(FPL.ax, FPL.th); e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() < 1e-6) e.set(1, 0, 0).addScaledVector(d, -d.x); e.normalize(); FPL.e.copy(e); return BX.fpIn = { d, e, up: FPU.w }; };
/* 握法表：每列 [刀尖方向 3, 手的位置要挪多少 3, 刀尖要微調多少 3, 手肘往外抬多少]（鏡頭座標）。只看刀尖方向，中間的方向平滑內插，所以不會跳；是把六把刀每一招真的演一遍、讓手腕、手臂、刀身在畫面上都好看找出來的 */
BX.fpT = /*FPT*/[
  [-0.838,0.274,-0.472,0.103,0.011,-0.09,-0.444,0.286,0.483,0.656],
  [0.856,0.427,-0.292,-0.13,0.003,-0.119,-0.149,0.099,-0.234,-0.31],
  [0,0.967,-0.255,-0.009,-0.056,0.003,0.054,-0.158,-0.143,0.625],
  [0,0.473,-0.881,-0.032,-0.172,0.089,0.172,0.469,0.471,1.1],
  [0.545,0.314,-0.777,-0.036,-0.039,-0.055,-0.057,0.299,-0.005,-0.223],
  [-0.566,0.745,-0.352,0.131,-0.185,-0.122,-0.347,0.462,-0.291,1.1],
  [-0.444,0.21,-0.871,0.023,-0.08,-0.025,0.317,0.071,0.197,1.1],
  [0.515,0.764,-0.39,0.049,0.015,-0.096,0.097,0.085,-0.187,-0.086],
  [-0.365,0.627,-0.688,-0.015,-0.127,-0.179,0.311,0.183,0.227,1.1],
  [0.203,0.736,-0.645,-0.014,-0.023,-0.081,-0.125,-0.188,0.059,0.973],
  [-0.228,0.856,-0.464,-0.061,-0.146,-0.07,-0.015,0.148,-0.332,1.1],
  [-0.621,0.424,-0.659,0.034,-0.027,-0.129,0.023,0.043,0.692,1.1],
  [0.452,0.604,-0.656,-0.06,0.012,-0.054,0.183,0.055,-0.034,-0.12],
  [0.31,0.382,-0.871,-0.02,-0.009,0.012,-0.082,-0.014,-0.154,0.692],
  [-0.737,0.554,-0.388,0.114,-0.044,-0.053,-0.2,0.011,0.065,0.896],
  [0.657,0.555,-0.51,-0.028,-0.011,-0.051,0.167,0.112,-0.056,-0.081],
  [-0.296,0.408,-0.864,0.023,-0.044,0.005,0.582,0.246,0.221,1.1],
  [0.154,0.879,-0.451,-0.002,-0.015,-0.068,-0.013,-0.116,0.146,0.767],
  [-0.714,0.203,-0.67,0.109,-0.029,-0.101,0.025,-0.025,0.176,1.09]]/*FPT*/;
const FPKD = 9, _exA = new V3(1, 0, 0), fpH0 = BX.fpH0 = d => new V3(0.075 + 0.25 * d.x, -0.225 + 0.15 * Math.max(0, d.y), -0.455 + 0.04 * Math.abs(d.x)); /* 手跟著刀尖左右、上下移動 */
const fpTab = BX.fpTab = d => { const T = BX.fpT, H = fpH0(d), D = d.clone(); let w = 0, hx = 0, hy = 0, hz = 0, dx = 0, dy = 0, dz = 0, sv = 0;
  for (const q of T) { const k = Math.exp(FPKD * (d.x * q[0] + d.y * q[1] + d.z * q[2] - 1)); w += k; hx += k * q[3]; hy += k * q[4]; hz += k * q[5]; dx += k * q[6]; dy += k * q[7]; dz += k * q[8]; sv += k * q[9]; }
  if (w > 0) { w = 1 / w; H.x += hx * w; H.y += hy * w; H.z += hz * w; D.x += dx * w; D.y += dy * w; D.z += dz * w; D.normalize(); sv *= w; } return { H, D, sv }; };
/* 兩手舉著刀（跳到空中、舉刀引雷、把刀豎在面前）：刀豎在畫面中間偏右，手跟著姿勢的高度上下；lq 是空中的進度：先舉高 → 往後拉 → 開始往下劈，一直在動 */
const fpTwo = pose => { const d = fpSw(pose.D, 1), e = toCam(pose.Ed.clone()), H = new V3(0.035 + 0.05 * d.x, Math.max(-0.235, Math.min(-0.135, -0.235 + 0.26 * (pose.H.y + 0.3))), -0.45), q = pose.lq; e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() < 1e-6) e.set(0, 0, -1).addScaledVector(d, d.z); e.normalize();
  if (q !== undefined) { const up = smooth(0, 0.3, q), bk = smooth(0.16, 0.7, q), dn = smooth(0.84, 1, q), b2 = smooth(0.58, 0.86, q) * (1 - dn), a = 0.12 * up + 0.4 * bk + 0.34 * b2 - 0.85 * dn, r = 0.3 * bk * (1 - dn) + 0.16 * b2 + 0.05 * Math.sin(q * 15) * bk; H.x -= 0.055 * b2; H.y += 0.055 * b2 + 0.008 * Math.sin(q * 19); H.z -= 0.05 * b2; H.x += 0.035 * bk - 0.02 * dn; H.y += 0.05 * up + 0.035 * bk - 0.15 * dn; H.z += 0.03 * up + 0.045 * bk - 0.08 * dn; d.applyAxisAngle(_exA, a); e.applyAxisAngle(_exA, a); const zA = new V3(0, 0, 1); d.applyAxisAngle(zA, -r); e.applyAxisAngle(zA, -r); }
  return { H, D: d, E: e }; };
/* 角色座標的姿勢 → 鏡頭座標的 {H 兩手中間, D 刀尖, Ed 想要的刀刃方向, sv 手肘往外抬} */
const FPS = BX.fpStand = { H: new V3(0.127, -0.186, -0.492), D: new V3(-0.112, 0.84, -0.531).normalize(), E: new V3(-0.328, -0.535, -0.778), sv: 1.26 }; /* 架式：右手靠近鍔、左手在柄尾，兩手手腕都是順的 */
const fpCon = BX.fpCon = (pose, cam, pre) => { const w0 = pose.sw === undefined ? 1 : pose.sw, w = w0 * w0 * (3 - 2 * w0), H = fpHand(FPS.H.clone(), cam), D = FPS.D.clone(), Ed = FPS.E.clone(); let sv = FPS.sv; H.y += (w < 0.02 ? (pose.H.y - READY_H.y) * 0.8 : 0);
  if (w > 0.001) { const q = fpTab(pre.d), h = q.H, d1 = q.D, e1 = pre.e.clone(), t2 = smooth(0.15, 0.85, pose.two || 0); sv = lerp(sv, lerp(q.sv, 0.6, t2), w);
    if (t2 > 0.001) { const u = fpTwo(pose); h.lerp(u.H, t2); d1.lerp(u.D, t2).normalize(); e1.lerp(u.E, t2); }
    if (pre.up) { const k = pre.up, e2 = X3(new V3(1, 0, 0), pre.d).negate(); h.lerp(FPU.H, k); d1.lerp(pre.d, k).normalize(); e1.lerp(e2.lengthSq() > 1e-4 ? e2.normalize() : e1, k); sv = lerp(sv, 0.5, k); } /* 往上撩 */
    if (cam && cam.aspect < 1.25) h.x = (h.x - 0.03) * Math.max(0.35, cam.aspect / 1.25) + 0.03; /* 手機直拿：畫面窄，手靠中間一點 */
    if (cam && cam.aspect < 1) { d1.x *= 0.62; d1.normalize(); } /* 直拿：畫面窄，刀往左右少斜一點，整把留在畫面裡 */ H.lerp(h, w); D.lerp(d1, w); if (D.lengthSq() < 1e-4) D.copy(d1); D.normalize(); Ed.lerp(e1, w); }
  Ed.addScaledVector(D, -Ed.dot(D)); if (Ed.lengthSq() < 1e-6) Ed.set(1, 0, 0).addScaledVector(D, -D.x); Ed.normalize(); return { H, D, Ed, sv }; };
/* 刀怎麼從手裡伸出去：先算手臂最自然的擺法（拳頭照著前臂的方向），刀刃再盡量轉到招式要的方向（最多轉 EL，轉不到就算了，畫面上看不出來）；
   手腕還是太彎（超過約 44°）的方向，把刀尖轉開一點點。每一步都是連續的，所以不會跳 */
const EL = 66 * DEG, WB = 44 * DEG, _ga = new V3(), _gb = new V3();
const fpGrip = (rig, H, D, Ed, sv, dt) => { const ik = FPV.ik, A = rig && rig.arms, sp = rig && rig.spec && rig.spec.R; if (!ik || !ik.swordArm || !A || !A.R || !A.R.a || !sp || !sp.K) { if (rig) rig.sword = null; return; }
  const o = A.R; let R = null; for (let it = 0; it < 3; it++) { R = rig.sword = ik.swordArm(o, sp, H, D, sv, rig.sword || {}); let ok = true; if (R.far > 1e-4) { o.up.getWorldPosition(_ga); H.addScaledVector(_gb.copy(R.wr).sub(_ga).normalize(), -R.far - 0.002); ok = false; }
    const b = Math.asin(Math.max(-1, Math.min(1, -R.fa.dot(D)))), k = b < ik.TLO - WB ? ik.TLO - WB - b : b > ik.THI + WB ? ik.THI + WB - b : 0; if (Math.abs(k) > 0.003) { _ga.crossVectors(R.fa, D); if (_ga.lengthSq() > 1e-6) { D.applyAxisAngle(_ga.normalize(), k).normalize(); ok = false; } } if (ok) break; }
  let a = Math.atan2(_ga.crossVectors(R.z, Ed).dot(D), R.z.dot(Ed)); const a0 = FPW.a || 0, mx = 13 * DEG * Math.min(3, dt * 60); a += TW * Math.round((a0 - a) / TW); a = Math.max(-EL, Math.min(EL, a)); a = FPW.a = a0 + Math.max(-mx, Math.min(mx, a - a0));
  Ed.copy(R.z).applyAxisAngle(D, a); R.phi = -a; };
const LSV = [-0.7, -0.3, 0.15, 0.6, 1.1, 1.6], _lsR = {};
function leftHand(rig, H, D, dt) { const ik = FPV.ik, o = rig.arms && rig.arms.L, sp = rig.spec && rig.spec.L; let lt = rig.lt === undefined ? 1 : rig.lt; const was = rig.lh === undefined ? 1 : rig.lh;
  if (lt > 1) { lt = 1; if (o && o.a && sp && sp.K && ik && ik.swordArm) { const s0 = rig.svL === undefined ? 0.15 : rig.svL; let bc = 1e9, bs = s0, bb = 0, bf = 0; for (const sv of LSV) { const r = ik.swordArm(o, sp, H, D, sv, _lsR), c = r.bend + 6 * r.far + 0.12 * Math.abs(sv - s0) + 0.05 * Math.abs(sv - 0.15); if (c < bc) { bc = c; bs = sv; bb = r.bend; bf = r.far; } } rig.svL = s0 + Math.max(-9 * dt, Math.min(9 * dt, bs - s0)); rig.lHold = rig.lHold === false ? bb < 38 * DEG && bf < 0.015 : bb < 50 * DEG && bf < 0.035; lt = rig.lHold ? 1 : 0; } }
  rig.lh = lt < was ? Math.max(lt, was - dt * 4) : Math.min(lt, was + dt * 4.5); }
const _spY = new V3(0, 1, 0);
FPV.bladeVM = function (root, rig, dt, bx, by) {
  const p = P(), wd = WEAPONS[p.cur]; if (!wd || !wd.blade) return; const vm = FPV.vm ? FPV.vm() : null, pose0 = BX.poseFp || curPose(), sp0 = S.mv && (S.mv.def.leap || S.mv.def.spin && !(S.mv.def.segs || []).some(q => q.arc)) ? S.mv.spinA || 0 : 0, pose = sp0 ? Object.assign({}, pose0, { D: pose0.D.clone().applyAxisAngle(_spY, sp0), Ed: pose0.Ed.clone().applyAxisAngle(_spY, sp0) }) : pose0, cam = vm && vm.cam; if (rig && rig.gun) wear(rig.gun.g, p.cur); if (rig) { rig.tilt = 0.28; const lt = !pose ? 1 : pose.lq !== undefined ? smooth(0.3, 0.42, pose.lq) * (1 - smooth(0.93, 0.99, pose.lq)) * (1 - smooth(0, 0.3, pose.stk || 0)) : 2; rig.lt = lt; } /* 左手：放開很快、握回來慢一點 */
  const pre = fpIn(pose, dt), q = fpCon(pose, cam, pre), D = q.D, H = fpKeep(q.H, D), Ed = q.Ed; try { fpGrip(rig, H, D, Ed, q.sv, dt); } catch (e) { report(e); if (rig) rig.sword = null; } if (rig) leftHand(rig, H, D, dt); BX.fpNow = { H, D, k: 0 };
  { const Z = Ed.clone().negate(), X = new V3().crossVectors(D, Z); root.quaternion.setFromRotationMatrix(_mat.makeBasis(X, D, Z)); root.position.set(H.x + D.x * 0.125 + bx, H.y + D.y * 0.125 + by, H.z + D.z * 0.125); }
  if (vm && vm.scene) { try { ribStep(true, vm.scene, wd.blade.el, root.position, _tD.set(0, 1, 0).applyQuaternion(root.quaternion), dt, 0, 0, 0); } catch (e) { report(e); } }
};
G.onTick.push(function () { if (!FPV.active()) for (const r of RIBS) if (r.fp && r.live) { r.live = r.cut = false; r.mesh.visible = false; } if (BX.banner) placeBan(); /* 招式名還亮著就一直讓開字幕（招式名的淡出用的是真實時間） */ });

const BLT = { l: null, c0: null, I: 0, on: false, col: new THREE.Color(), g: 0 }, _bl = new V3();
function bladeLight(dt) {
  const p = P(), wd = p && WEAPONS[p.cur], b = wd && wd.blade && !p.veh && !p.dead, night = 1 - sat(((G.vfx ? G.vfx.lit : 1) - 0.22) / 0.78), m = S.mv, want = b && m ? (0.35 + 0.65 * night) * (m.def.form ? 1 : 0.7) : b ? (FPV.active() ? 0.62 : 0.34) * night : 0; if (BL.night) BL.night(night); BLT.g += (want - BLT.g) * (1 - Math.exp(-dt * (want > BLT.g ? 16 : 6)));
  if (b) RAW(BLT.col, STY[wd.blade.el].c).lerp(_wc, FPV.active() ? 0.25 : m ? 0.16 : 0.5); FPV.bladeLit = b ? { c: BLT.col, k: BLT.g } : null;
  if (!BLT.l && G.scene) { G.scene.traverse(o => { if (!BLT.l && o.isPointLight && o.distance === 50 && o.position.y < -900) BLT.l = o; }); if (BLT.l) BLT.c0 = BLT.l.color.clone(); } const l = BLT.l; if (!l) return;
  const mine = l.intensity === 0 || BLT.on && Math.abs(l.intensity - BLT.I) < 1e-6; if (b && m) l.color.copy(BLT.col); else if (!BLT.on || BLT.g < 0.02) l.color.copy(BLT.c0);
  if (!mine) { BLT.on = false; return; } if (BLT.g < 0.02 || FPV.active()) { if (BLT.on) { l.intensity = 0; l.position.y = -999; BLT.on = false; l.color.copy(BLT.c0); } return; }
  const tb = p.h && p.h.sk && p.h.sk.tpGun; if (tb) { _bl.set(0, 0.45, 0).applyMatrix4(tb.matrixWorld); if (Math.hypot(_bl.x - p.x, _bl.z - p.z) > 3) _bl.set(p.x, p.y + 1.3, p.z); } else _bl.set(p.x, p.y + 1.3, p.z); const c = G.camera, dx = c.position.x - p.x, dz = c.position.z - p.z, q = Math.hypot(dx, dz) || 1; /* 往鏡頭這邊靠一點：看得到的那一面才照得到 */
  l.color.copy(BLT.col); l.position.set(_bl.x + dx / q * 0.7, _bl.y + 0.25, _bl.z + dz / q * 0.7); l.distance = m ? 6 : 2.7; BLT.I = l.intensity = 2.8 * BLT.g; bodyRim(p); BLT.on = true;
}
const _wc = new THREE.Color(1, 1, 1);
/* 晚上人的輪廓有一圈淡淡的月光（只有主角自己的衣服和皮膚，路人共用的材質不動） */
const BRC = { value: new THREE.Color(0x7f93b8).multiplyScalar(0.75) };
function bodyRim(p) {
  const sk = p.h && p.h.sk; if (!sk || !BL.NT) return; const me = sk.mesh; if (!me || !me.material || me.material === sk._rimM) return;
  const f = m => { if (!m || m.type !== 'MeshLambertMaterial' || m.transparent || m.alphaTest > 0 || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return m; const c = m.clone(); c.userData = Object.assign({}, m.userData); c.onBeforeCompile = s => { s.uniforms.uNt = BL.NT; s.uniforms.uRc = BRC; s.fragmentShader = 'uniform float uNt; uniform vec3 uRc;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rm = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0); totalEmissiveRadiance += uRc * (rm * rm * rm * uNt); }'); }; c.customProgramCacheKey = () => 'bodyRim'; return c; };
  me.material = sk._rimM = Array.isArray(me.material) ? me.material.map(f) : f(me.material);
}
G.onTick.push(function () { try { bladeLight(S.dt || 1 / 60); } catch (e) { report(e); } });

/* 自我測試、拍照用 */
BX.state = () => ({ mv: S.mv ? { name: S.mv.def.name, i: S.mv.i, t: S.mv.t, dur: S.mv.dur, form: S.mv.def.form || 0 } : null, chain: S.chain, qi: BX.qi.length, fx: BX.fx.length, tpW: BX.tpW });
BX.clear = function () { for (const q of BX.qi) { glowOff(q); G.scene.remove(q.mesh); q.mesh.material.dispose(); } DM.hold = 0; DM.v = 0; if (DM.mesh) DM.mesh.visible = false; for (let i = 0; i < SHD.a.length; i++) if (SHD.a[i]) SHD.a[i].life = 0; for (const q of SPK.list) q.t = 1e3; BX.qi.length = 0; for (const r of RIBS) { r.live = r.cut = false; r.mesh.visible = false; } TG.fires.length = 0; TG.t = TG.end + 1; if (TG.mesh) TG.mesh.visible = false; for (const o of BX.fx) killFx(o); BX.fx.length = 0; S.mv = null; S.chain = 0; S.rec = 0; S.lastEnd = -9; if (BX.hidden) { BX.hidden = false; showBody(true); } };
})();
