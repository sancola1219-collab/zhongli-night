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
const BX = G.bladefx = { D: 520, R: 7.5, st: null, qi: [], fx: [], pose: null, tpW: 0, readyT: 0, glow: 0.1, hinted: {}, stats: { qi: 0, hitN: 0, hitV: 0, forms: {}, moves: 0, area: 0 }, log: [] };
const dv = (yaw, pit) => { const y = yaw * DEG, p = pit * DEG; return new V3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)); };
const vol = (x, z) => Sfx.vol ? Sfx.vol(x, z) : 1;

/* ---------- 屬性的顏色、粒子 ---------- */
const STY = {
  /* c 外圍的濃色、k 白芯、n 墨色、sh 碎片的顏色（跟刀光不同色才跳得出來）、sz 碎片的長度和胖瘦、g 碎片往下掉多快 */
  '水': { c: 0x1e7cf0, k: 0xe6f8ff, n: 0x0a1a3c, m: 0.35, sh: [0xffffff, 0xbfe9ff, 0x7cc8ff, 0xffe7a8], sz: [0.15, 2.2], g: 5 }, '炎': { c: 0xff4a0a, k: 0xfff2b8, n: 0x2a0602, m: 0.55, sh: [0xffe070, 0xff8a20, 0xffffff, 0x3a0c06], sz: [0.15, 1.8], g: 0.4 }, '雷': { c: 0xffc410, k: 0xffffff, n: 0x2a1c02, m: 0.25, sh: [0xffffff, 0xffe35a, 0x9a86ff], sz: [0.36, 0.5], g: 1.5 },
  '風': { c: 0x2ee070, k: 0xf2fff2, n: 0x03240f, m: 1.0, sh: [0xe8ff9a, 0x7dffb0, 0x0f4a28, 0xffffff], sz: [0.26, 1.3], g: 0.8 }, '岩': { c: 0xd07a2c, k: 0xfff0cc, n: 0x1c1006, m: 0.45, sh: [0xffc46a, 0x77726a, 0x3b3a38, 0xffe6b0], sz: [0.18, 2.0], g: 9 }, '霞': { c: 0xa070ff, k: 0xffffff, n: 0x160a34, m: 0.95, sh: [0xffffff, 0xffd0ec, 0x9fe8ff, 0xc8a8ff], sz: [0.2, 1.8], g: 0.5 },
};
function puffs(el, x, y, z, k, o) { // 劍氣、招式經過的地方留下的粒子
  const V = VF(); if (!V || !V.puff) return; o = o || {}; k = k || 1; const n = Math.max(1, Math.round((o.n || 2) * k));
  for (let i = 0; i < n; i++) {
    const jx = x + rnd(-1, 1) * (o.r || 0.4), jy = y + rnd(-1, 1) * (o.ry || 0.3), jz = z + rnd(-1, 1) * (o.r || 0.4);
    if (el === '水') { if (Math.random() < 0.45) V.puff('mist', { x: jx, y: jy, z: jz, vx: rnd(-1, 1), vy: rnd(0.5, 2.5), vz: rnd(-1, 1), life: rnd(0.5, 0.9), s0: 0.25, s1: 1.1, a0: 0.55, a1: 0, c0: 0xe0f6ff, c1: 0x6fb8ff, grav: 3, drag: 1.4, unlit: true });
      if (Math.random() < 0.6) V.puff('glow', { x: jx, y: jy, z: jz, vx: rnd(-2, 2), vy: rnd(1, 4), vz: rnd(-2, 2), life: rnd(0.3, 0.6), s0: 0.12, s1: 0.04, a0: 0.9, a1: 0, c0: 0xbfe8ff, grav: 9, drag: 0.6 }); }
    else if (el === '炎') { V.puff('fire', { x: jx, y: jy, z: jz, vx: rnd(-0.6, 0.6), vy: rnd(0.8, 2.2), vz: rnd(-0.6, 0.6), life: rnd(0.35, 0.7), s0: 0.5, s1: 1.2, a0: 0.9, a1: 0, c0: 0xffe6a0, c1: 0xff6a18, c2: 0x5a1406, buoy: 2, drag: 1.2 });
      if (Math.random() < 0.7) V.puff('ember', { x: jx, y: jy, z: jz, vx: rnd(-3, 3), vy: rnd(1, 5), vz: rnd(-3, 3), life: rnd(0.5, 1.1), s0: 0.08, s1: 0.03, a0: 1, a1: 0, c0: 0xffd070, c1: 0xff5010, grav: 2, drag: 0.8, stretch: 0.6 }); }
    else if (el === '雷') { V.puff('spark', { x: jx, y: jy, z: jz, vx: rnd(-6, 6), vy: rnd(-2, 6), vz: rnd(-6, 6), life: rnd(0.12, 0.3), s0: 0.12, s1: 0.03, a0: 1, a1: 0, c0: 0xffffff, c1: 0xffe050, drag: 2, stretch: 1.2 });
      if (Math.random() < 0.4) V.puff('glow', { x: jx, y: jy, z: jz, life: 0.14, s0: 0.5, s1: 0.2, a0: 0.8, a1: 0, c0: 0xfff6b0 }); }
    else if (el === '風') { if (Math.random() < 0.4) V.puff('mist', { x: jx, y: jy, z: jz, vx: rnd(-2, 2), vy: rnd(0, 1.5), vz: rnd(-2, 2), life: rnd(0.4, 0.8), s0: 0.3, s1: 1.4, a0: 0.28, a1: 0, c0: 0xeafff2, c1: 0xbfeed6, drag: 1.6, unlit: true });
      if (Math.random() < 0.3) V.puff('glow', { x: jx, y: jy, z: jz, vx: rnd(-3, 3), vy: rnd(0, 2), vz: rnd(-3, 3), life: 0.4, s0: 0.1, s1: 0.03, a0: 0.8, a1: 0, c0: 0xb8ffd8, drag: 1 }); }
    else if (el === '岩') { V.puff('dust', { x: jx, y: jy, z: jz, vx: rnd(-1.5, 1.5), vy: rnd(0.4, 2), vz: rnd(-1.5, 1.5), life: rnd(0.5, 0.95), s0: 0.4, s1: 1.4, a0: 0.3, a1: 0, c0: 0xc8b490, c1: 0xa08a6c, drag: 1.5, unlit: true });
      if (Math.random() < 0.35) V.puff('ember', { x: jx, y: jy, z: jz, vx: rnd(-3, 3), vy: rnd(1, 4), vz: rnd(-3, 3), life: 0.4, s0: 0.07, s1: 0.03, a0: 1, a1: 0, c0: 0xffc080, grav: 6 }); }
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
const BRUSH_FS = 'uniform sampler2D tS; uniform sampler2D tI; uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; uniform float uA; uniform float uT; uniform float uD; uniform float uG; uniform float uR; uniform float uH; varying vec2 vUv;\n' +
  'void main(){ float mr = step(1.5, vUv.x), tt = vUv.x - 2.0 * mr, u = mix(tt, 1.0 - tt, mr), y = (vUv.y - 0.06) / 0.70, yc = clamp(y, 0.0, 1.0), A = clamp(uA, 0.0, 1.0), on = step(0.0, y) * step(y, 1.0);\n' +
  ' vec3 s = texture2D(tS, vec2(uR > 0.5 ? u * uR + uT * 0.10 : u, yc)).rgb; if (uR > 0.5) s = max(s, texture2D(tS, vec2(u * uR + 0.5 + uT * 0.16, yc)).rgb); s *= on;\n' +
  ' float ds = uR > 0.5 ? texture2D(tI, vec2(u * 1.3 + uH, yc * 0.9 + uH * 1.7)).r * 0.72 + yc * 0.28 : texture2D(tI, vec2(u * 1.3 + uH, yc * 0.9 + uH * 1.7)).r * 0.58 + yc * 0.2 + tt * 0.22, cut = smoothstep(uD - 0.1, uD + 0.08, ds), ic = smoothstep(uD * 0.8 - 0.1, uD * 0.8 + 0.1, ds);\n' +
  ' float rev = 1.0 - smoothstep(uG - 0.2, uG, tt), ends = uR > 0.5 ? 1.0 : sin(3.14159 * clamp(u, 0.0, 1.0)), hot = smoothstep(uG - 0.5, uG - 0.2, tt) * step(uG, 1.5); if (uR > 0.5) { float g = fract(u + uH), tl = (1.0 - g) * 0.72; rev = smoothstep(0.0, 0.14, g) * smoothstep(1.0, 0.94, g) * smoothstep(tl, tl + 0.16, yc + 0.1); hot = 0.0; }\n' +
  ' float body = s.g * cut * rev, core = max(s.r, s.g * hot * 0.75) * cut * cut * rev, ink = smoothstep(0.08, 0.72, s.b) * ic * rev, h = (vUv.y - 0.64) / 0.18, halo = exp(-h * h) * 0.42 * ends * rev * (1.0 - clamp(uD, 0.0, 1.0)) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);\n' +
  ' vec3 col = mix(uC * (0.4 + 0.28 * body + 0.5 * yc), uK * 1.1, clamp(core * 1.2, 0.0, 1.0)); float cov = clamp(body * 0.95, 0.0, 1.0) * A, ka = ink * 0.95 * (1.0 - core) * A;\n' +
  ' vec3 c = col * cov + uC * halo * A; c = c * (1.0 - ka) + uN * ka; gl_FragColor = vec4(c, cov + ka * (1.0 - cov)); }';
let BR0 = null;
function brushMat(el, o) {
  o = o || {}; const st = STY[el];
  if (!BR0) BR0 = new THREE.ShaderMaterial({ uniforms: { tS: { value: null }, tI: { value: null }, uC: { value: new THREE.Color() }, uK: { value: new THREE.Color() }, uN: { value: new THREE.Color() }, uA: { value: 1 }, uT: { value: 0 }, uD: { value: -0.1 }, uG: { value: 2 }, uR: { value: 0 }, uH: { value: 0 } }, vertexShader: VS, fragmentShader: BRUSH_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false });
  const m = BR0.clone(), u = m.uniforms; u.tS = TS; u.tI = TI; RAW(u.uC.value, o.c || st.c); RAW(u.uK.value, o.k || st.k); RAW(u.uN.value, o.n === undefined ? st.n : o.n); u.uR.value = o.rep || 0; u.uH.value = Math.random(); return m;
}
/* 一片刀光：前緣銳利、後面拖著刷破的筆毛。上下兩片張開一個角度，從哪個方向看都看得到刷痕，不會變成一條線。W＝刷痕的寬度 */
const EDGE = { /* [整體胖瘦, 大的起伏（低頻）, 邊緣的缺口（只影響最外圈）] */ '水': [1, s => 0.2 * Math.sin(s * 4 + 0.6), s => 0.3 * Math.sin(s * 9)], '炎': [1.05, s => 0.12 * Math.sin(s * 3), s => 0.75 * Math.abs(Math.sin(s * 5.2 + 0.4 + s * s * 1.5)) - 0.3], '風': [0.82, s => 0.26 * Math.sin(s * 2.6 - 0.5), s => 0.2 * Math.sin(s * 11)], '岩': [1.12, s => -0.1 + 0.16 * Math.sin(s * 3.1 + 2), s => 0.5 * (Math.abs(((s * 2.2 + 0.3) % 1 + 1) % 1 * 2 - 1)) - 0.25], '霞': [1, s => 0.34 * Math.sin(s * 4.2 + 1), () => 0], '雷': [0.95, () => 0, () => 0] };
function slashGeo(R, span, W, el) {
  const ed = EDGE[el], zig = el === '雷' ? s => (Math.abs(((s * 2.4 + 0.25) % 1 + 1) % 1 * 2 - 1) * 2 - 1) * W * 0.15 * (1 - s * s) : null;
  const key = 's' + (el || '') + R + '|' + span + '|' + W.toFixed(2); if (GEO[key]) return GEO[key]; const N = 56, J = 7, J1 = J + 1, half = span * DEG / 2, /* 寬的方向也要切細：只切一格的話，兩頭收尖的地方筆觸會變成鋸齒 */ Wt = W / 0.70, pos = [], uv = [], idx = [];
  for (const [b, mir] of [[30 * DEG, 0], [-22 * DEG, 1]]) { const b0 = pos.length / 3, cb = Math.cos(b), sb = Math.sin(b);
    for (let i = 0; i <= N; i++) { const s = i / N * 2 - 1, a = s * half, th = Math.pow(Math.max(0, 1 - s * s), 0.6) * (ed ? (1 + 0.5 * s) * 0.96 * ed[0] : 1), e1 = ed ? ed[1](s) : 0, e2 = ed ? ed[2](s) : 0, zz = zig ? zig(s) : 0; for (let j = 0; j <= J; j++) { let q = (j / J - 0.72) * Wt * th; if (ed && q < 0) { const w = 1 - j / J / 0.72; q *= 1 + e1 * w + e2 * w * w * w; } const r = R + zz + q * cb; pos.push(Math.sin(a) * r, -q * sb, Math.cos(a) * r - R); uv.push((mir ? 2 : 0) + i / N, j / J); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < J; j++) { const a = b0 + i * J1 + j; idx.push(a, a + J1, a + 1, a + 1, a + J1, a + J1 + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return (GEO[key] = g);
}
/* 刀光停在空中、再從後緣碎掉（劍氣飛走之後，揮過的地方還留著這一筆） */
function stayFx(geo, el, pos, quat, o) {
  const m = brushMat(el, o), me = new THREE.Mesh(geo, m), dl = o.delay || 0, dur = (o.dur || 0.5), hold = o.hold || 0.15; me.position.copy(pos); me.quaternion.copy(quat); me.scale.setScalar(o.sc || 1); me.frustumCulled = false; me.renderOrder = 10; me.visible = false;
  return addFx({ mesh: me, dur: dur + dl, up: (dt, k) => { const t = k * (dur + dl) - dl; if (t < 0) return; me.visible = true; m.uniforms.uG.value = 0.2 + t / 0.12; m.uniforms.uD.value = t < hold ? -0.1 : -0.1 + 1.3 * (t - hold) / (dur - hold); } });
}
/* 出招時四周暗下來（畫面上蓋一層很暗的顏色，畫在刀光前一步），刀光才跳得出來；晚上本來就暗，少蓋一點 */
const DM = { mesh: null, v: 0, tg: 0, hold: 0 };
function dim(a, hold, el) { const lit = VF() ? VF().lit : 1; a *= 0.45 + 0.55 * lit; if (DM.hold <= 0 || a > DM.tg) { DM.tg = a; DM.el = el; } DM.hold = Math.max(DM.hold, hold); }
function dimMesh() {
  if (DM.mesh) return DM.mesh; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 } }, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform vec3 uC; uniform float uA; varying vec2 vP; void main(){ gl_FragColor = vec4(uC, uA * clamp(0.62 + 0.62 * dot(vP * vec2(0.85, 0.9), vP * vec2(0.85, 0.9)), 0.0, 1.35)); }', transparent: true, depthWrite: false, depthTest: false, fog: false });
  DM.mesh = new THREE.Mesh(g, m); DM.mesh.frustumCulled = false; DM.mesh.renderOrder = 8; DM.mesh.name = 'bladeDim'; DM.mesh.visible = false; G.scene.add(DM.mesh); return DM.mesh;
}
function stepDim(dt) {
  DM.hold -= dt; const g = DM.hold > 0 ? DM.tg : 0; DM.v += (g - DM.v) * (1 - Math.exp(-dt * (g > DM.v ? 24 : 5.5))); if (DM.v < 0.006 && !g) { DM.v = 0; if (DM.mesh) DM.mesh.visible = false; return; }
  const q = dimMesh(), u = q.material.uniforms; RAW(u.uC.value, STY[DM.el] ? STY[DM.el].n : 0x05070c).multiplyScalar(0.45); u.uA.value = DM.v; q.visible = true;
}
/* 碎片：一片片彎彎的小薄片，噴出來很快、馬上慢下來，在空中飄一下才落 */
const SHD = { mesh: null, a: [], i: 0 }, _sc = new THREE.Color(), _sp = new THREE.Vector3(), _se = new THREE.Euler(), _sq = new THREE.Quaternion(), _sS = new THREE.Vector3(), _sM = new THREE.Matrix4();
function shardInit() {
  const n = SHD.n = G.touch && G.touch.on ? 90 : 220, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.02, 0, -0.34, 0.11, 0.05, -0.1, -0.1, 0.07, 0.16, 0.06, 0.05, 0.1, -0.045, 0.03, 0.5, 0.03, 0], 3)); g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]);
  const m = SHD.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false, fog: false }), n); m.name = 'bladeShards'; m.frustumCulled = false; m.renderOrder = 11; _sM.makeScale(0, 0, 0); for (let i = 0; i < n; i++) { m.setMatrixAt(i, _sM); m.setColorAt(i, _sc.setHex(0xffffff)); SHD.a.push(null); } m.visible = false; G.scene.add(m);
}
function shards(el, x, y, z, n, o) {
  if (!SHD.mesh) shardInit(); const st = STY[el]; o = o || {}; n = Math.round(n * (SHD.n < 100 ? 0.5 : 1)); const r = o.r || 0.3, pw = o.pow || 1;
  for (let k = 0; k < n; k++) { const i = SHD.i = (SHD.i + 1) % SHD.n, a = rnd(0, TW), e = rnd(-0.5, 1), s = rnd(2, 6.5) * pw, c = Math.sqrt(Math.max(0, 1 - e * e)), f = o.f, fs = f ? rnd(0.5, 5) * pw : 0;
    SHD.a[i] = { x: x + rnd(-r, r), y: y + rnd(-r, r), z: z + rnd(-r, r), vx: Math.cos(a) * c * s + (f ? f.x * fs : 0), vy: e * s + 1.2 * pw, vz: Math.sin(a) * c * s + (f ? f.z * fs : 0), t: 0, life: rnd(0.9, 2.0), g: st.g * 0.7, len: st.sz[0] * [0.7, 1.05, 1.5][(Math.random() * 3) | 0] * (o.sz || 1), wd: st.sz[1] * rnd(0.8, 1.3), rx: rnd(0, TW), ry: rnd(0, TW), rz: rnd(0, TW), w: rnd(-7, 7) };
    SHD.mesh.setColorAt(i, _sc.setHex(st.sh[(Math.random() * st.sh.length) | 0])); }
  SHD.mesh.instanceColor.needsUpdate = true; SHD.mesh.visible = true; SHD.live = 1;
}
function stepShards(dt) {
  if (!SHD.live) return; let any = 0; const M = SHD.mesh, dr = Math.exp(-4.6 * dt), cp = G.camera.position;
  for (let i = 0; i < SHD.n; i++) { const q = SHD.a[i]; if (!q) continue; q.t += dt; if (q.t >= q.life) { SHD.a[i] = null; M.setMatrixAt(i, _sM.makeScale(0, 0, 0)); continue; } any = 1;
    q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt * Math.min(1, q.t * 2); q.x += q.vx * dt + Math.sin(q.t * 5 + i) * 0.25 * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.w * dr * dt; q.rz += q.w * 0.6 * dt; const k = Math.min(1, q.t / 0.05) * (1 - smooth(0.6, 1, q.t / q.life)), L = q.len * k * smooth(0.5, 2.6, Math.hypot(q.x - cp.x, q.y - cp.y, q.z - cp.z)); /* 飛到眼前的碎片縮小，不會有一大片貼在畫面上 */
    M.setMatrixAt(i, _sM.compose(_sp.set(q.x, q.y, q.z), _sq.setFromEuler(_se.set(q.rx, q.ry, q.rz)), _sS.set(Math.max(1e-4, L), Math.max(1e-4, L * q.wd), Math.max(1e-4, L)))); }
  M.instanceMatrix.needsUpdate = true; if (!any) { SHD.live = 0; M.visible = false; }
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
const BOLT_FS = 'uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; uniform float uA; uniform float uD; uniform float uH; varying vec2 vUv;\n' + NOISE +
  'void main(){ float d = abs(vUv.y - 0.5) * 2.0, j = n2(vec2(vUv.x * 46.0 + uH * 31.0, uH * 17.0)) * 0.1, core = smoothstep(0.24 + j, 0.14 + j, d), body = smoothstep(0.43 + j, 0.37 + j, d), ink = smoothstep(0.56 + j, 0.5 + j, d) * (1.0 - body);\n' +
  ' float cut = smoothstep(uD - 0.06, uD + 0.06, n2(vec2(vUv.x * 13.0, uH * 23.0)) * 0.7 + (1.0 - d) * 0.3), a = clamp(max(body, ink * 0.8), 0.0, 1.0) * cut * uA; vec3 col = mix(mix(uC, uN, ink), uK, core); gl_FragColor = vec4(col * a + uC * (1.0 - d) * (1.0 - d) * 0.5 * uA * cut * (1.0 - a), a); }';
function boltGeo(pts, w, tip) { // 一道雷（折線）：面向鏡頭的一條光帶，寬 w 是亮的部分；tip＝尾端收尖
  const pos = [], uv = [], idx = [], n = pts.length, cam = G.camera ? G.camera.position : new V3(), W = w * 2.4, A = new V3(), B = new V3(), C = new V3(), D = new V3(), Q = new V3();
  for (let i = 0; i < n; i++) { const p = pts[i]; A.subVectors(p, pts[Math.max(0, i - 1)]); if (i === 0) A.subVectors(pts[1], p); B.subVectors(pts[Math.min(n - 1, i + 1)], p); if (i === n - 1) B.copy(A); A.normalize(); B.normalize(); C.subVectors(cam, p).normalize(); D.copy(A).add(B); if (D.lengthSq() < 0.01) D.copy(B); D.normalize(); Q.crossVectors(D, C); if (Q.lengthSq() < 1e-4) Q.set(1, 0, 0); Q.normalize();
    const t = i / (n - 1), k = (tip ? Math.max(0.04, 1 - t) : 1 - 0.35 * t) * (0.4 + 0.75 * Math.random()) * Math.min(1.25, 1 / Math.max(0.5, D.dot(B))) * Math.min(1, 0.06 + cam.distanceTo(p) / 11); /* 粗細不一才像閃電；靠近鏡頭就變細，不會擋住畫面 */ for (let j = 0; j <= 1; j++) { const s = (j - 0.5) * W * k; pos.push(p.x + Q.x * s, p.y + Q.y * s, p.z + Q.z * s); uv.push(t, j); } }
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function boltPts(a, b, lv, amp) { // 中點位移：越細越亂
  let pts = [a.clone(), b.clone()];
  for (let l = 0; l < lv; l++) { const out = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1], m = p.clone().add(q).multiplyScalar(0.5), d = p.distanceTo(q); m.x += rnd(-1, 1) * d * amp; m.y += rnd(-1, 1) * d * amp * 0.5; m.z += rnd(-1, 1) * d * amp; out.push(m, q); } pts = out; }
  return pts;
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
    if (SPK.base) { const rb = q.s * 2.8 * Math.min(1, r * 1.6); SPK.base.setMatrixAt(q.i, _sm.compose(_sv.set(q.x, q.y + 0.025, q.z), _bq.setFromAxisAngle(_sv2.set(0, 1, 0), q.i * 2.39), _ss.set(Math.max(0.001, rb), 1, Math.max(0.001, rb)))); }
    _sm.compose(_sv.set(q.x, q.y - 0.15 - (1 - r) * q.h * 0.3, q.z), q.q, _ss.set(q.s * Math.max(0.01, r), q.h * Math.max(0.01, r), q.s * Math.max(0.01, r))); SPK.mesh.setMatrixAt(q.i, _sm); }
  SPK.mesh.instanceMatrix.needsUpdate = true; if (SPK.base) SPK.base.instanceMatrix.needsUpdate = true;
}
const _bq = new THREE.Quaternion(), _sv2 = new THREE.Vector3();

/* ---------- 傷害 ---------- */
function npcR(n) { return n.und && n.und.big ? Math.max(1.3, n.und.rad || 0) : 0.45; } /* 觸手巨怪比其他大型怪物粗 */
function npcH(n) { const u = n.und; return u && u.big ? Math.max(1.7, u.beast && u.def && u.def.H && u.rig ? u.def.H * (u.rig.s || 1) / 2 : 0) : 0.95; } /* 身高的一半 */
const spare = o => !!(G.prey && G.prey.spare && G.prey.spare(o)); // 正在打怪物：無關的路人、員警、車子不會被掃到（prey.js）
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
const herd = (f, dx, dz, pow) => { if (G.horde && G.horde.list.length) G.horde.cut(f, dx, dz, pow); };
/* 範圍傷害：照導彈的算法（距離衰減 0.22＋0.78k、牆後面擋住、人飛起來、車爆炸翻起來），不傷到自己 */
function area(x, y, z, R, o) {
  o = o || {}; const D = o.D || BX.D; let hn = 0, hv = 0; BX.stats.area++;
  herd(a => Math.hypot(a.x - x, a.z - z) < R && Math.abs(a.y + 1 - y) < R && !W.segHit(x, z, a.x, a.z), 0, 0, 8);
  for (const n of G.npcs.slice()) {
    if (n.hp <= 0 || n.removed || (o.hits && o.hits.has(n)) || spare(n)) continue;
    const dx = n.x - x, dz = n.z - z, dy = (n.y + 1) - y, d = Math.max(0, Math.hypot(dx, dy * 0.8, dz) - (n.und && n.und.big ? 1 : 0)); if (d > R) continue;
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
const _lq2 = new V3(), _lq = new Q4(), _lx = new V3(1, 0, 0);
function launch(o) {
  const p = P(), d = o.d, st = STY[d.el], yaw = (o.yaw !== undefined ? o.yaw : S.yaw) + (o.yawOff || 0) * DEG, f = new V3(Math.sin(yaw), 0, Math.cos(yaw));
  const nW = (o.n || new V3(0, 1, 0)).clone().applyAxisAngle(new V3(0, 1, 0), S.yaw); let l = new V3().crossVectors(nW, f); if (l.lengthSq() < 0.05) l.set(f.z, 0, -f.x); l.normalize(); if (o.roll) l.applyAxisAngle(f, o.roll * DEG);
  const u = new V3().crossVectors(f, l).normalize(), R = o.R || 2.2, span = o.span || 130, w = o.w || 0.38, h = o.h || w * 0.55;
  const side = !!o.yawOff, vw = o.vw || (0.75 + w * 1.5) * (side ? 0.72 : 1), big = !!(S.mv && S.mv.def.form), geo = slashGeo(R, span, vw, FPV.active() ? null : d.el), mesh = new THREE.Mesh(geo, brushMat(d.el, o)); mesh.frustumCulled = false; mesh.renderOrder = 10; void h; void st;
  mesh.quaternion.setFromRotationMatrix(_m4.makeBasis(l, u, f)); if (!FPV.active()) mesh.quaternion.multiply(_lq.setFromAxisAngle(_lx, (u.y < 0 ? 1 : -1) * 27 * DEG));
  const y0 = (o.y !== undefined ? o.y : 1.05), pos = new V3(p.x, p.y + y0, p.z).addScaledVector(f, o.fwd !== undefined ? o.fwd : 0.9);
  if (o.lat) pos.addScaledVector(new V3(f.z, 0, -f.x), o.lat);
  let low = 0.1; for (let i = 0; i <= 12; i++) { const s = i / 6 - 1, a = s * span * DEG / 2, r = R - 0.55 * vw * Math.pow(Math.max(0, 1 - s * s), 0.6); for (const rr of [R, r]) low = Math.max(low, 0.12 - _lq2.set(Math.sin(a) * rr, 0, Math.cos(a) * rr - R).applyQuaternion(mesh.quaternion).y); } /* 斜著砍的時候下端比中心低多少：插進地裡會被切成兩個尖角，所以畫的時候抬起來，打到誰不變 */
  const q = { low, y0, mesh, pos, f, l, u, R, span, w, h, d, el: d.el, speed: o.speed || 30, range: o.range || 32, dist: 0, hits: new Set(), dmg: o.dmg || BX.D, life: 0, onHit: o.onHit, onEnd: o.onEnd, trail: o.trail !== false, grow: o.grow || 0.25, tag: o.tag || '', delay: o.delay || 0, ox: p.x, oz: p.z };
  mesh.position.copy(pos); G.scene.add(mesh); keep(mesh.material); BX.qi.push(q); BX.stats.qi++; BX.lastQi = q; q.side = side;
  if (!side) { stayFx(geo, d.el, pos.clone().addScaledVector(f, FPV.active() ? 1.3 : 0.1).setY(pos.y + Math.max(0, low * (big ? 1.15 : 1) - y0)), mesh.quaternion, { c: o.c, k: o.k, sc: big ? 1.15 : 1, dur: big ? 0.7 : 0.48, hold: big ? 0.2 : 0.13, delay: o.delay || 0 }); dim(big ? 0.56 : 0.34, big ? 0.36 : 0.16, d.el); } /* 揮過的地方留下一筆，四周暗一下 */
  for (let i = 0, k = side ? 4 : big ? 20 : 12; i < k; i++) { const s = rnd(-1, 1) * R * 0.8; shards(d.el, pos.x + l.x * s, pos.y + l.y * s, pos.z + l.z * s, 1, { f, r: 0.25 }); }
  return q;
}
BX.launch = launch;
function stepQi(dt) {
  for (let i = BX.qi.length - 1; i >= 0; i--) {
    const q = BX.qi[i]; if (q.delay > 0) { q.delay -= dt; q.mesh.visible = false; continue; } q.mesh.visible = true;
    q.life += dt; const step = q.speed * dt, sc = 1 + q.grow * sat(q.dist / q.range), Lc = q.R * Math.sin(q.span * DEG / 2) * sc;
    let end = false, wallAt = -1;
    { const wd = W.rayHit(q.pos.x, q.pos.y, q.pos.z, q.f.x, 0, q.f.z, step + 0.25, true); if (wd < step + 0.25) { wallAt = wd; end = true; } } // 撞牆
    const mv = wallAt >= 0 ? Math.max(0, wallAt - 0.1) : step, x0 = q.pos.x, z0 = q.pos.z; q.pos.addScaledVector(q.f, mv); q.dist += mv;
    const side = _l.set(q.f.z, 0, -q.f.x), latK = Math.abs(q.l.dot(side)), upK = Math.abs(q.l.y);
    herd(a => { const dx = a.x - q.pos.x, dz = a.z - q.pos.z, al = dx * q.f.x + dz * q.f.z; return al < 0.6 && al > -(mv + 0.7) && Math.abs(dx * side.x + dz * side.z) < Lc * latK + q.w * 0.5 + 0.55 && Math.abs(a.y + 1 - q.pos.y) < Lc * upK + q.h * 0.5 + 1.3; }, q.f.x, q.f.z);
    for (const n of G.npcs) { // 掃過這一段的人
      if (n.hp <= 0 || n.removed || q.hits.has(n)) continue; const dx = n.x - q.pos.x, dz = n.z - q.pos.z; if (dx * dx + dz * dz > (Lc + 3) * (Lc + 3) + step * step * 4) continue;
      const along = dx * q.f.x + dz * q.f.z, lat = dx * side.x + dz * side.z, rN = npcR(n), cd = q.R * (1 - Math.cos(q.span * DEG / 2)) * sc * Math.min(1, (lat * lat) / (Lc * Lc + 1e-6));
      if (along > 0.6 || along < -(mv + 0.6 + cd)) continue;
      if (Math.abs(lat) > Lc * latK + q.w * 0.5 + rN + 0.2) continue;
      const dy = (n.y + npcH(n)) - q.pos.y; if (Math.abs(dy) > Lc * upK + q.h * 0.5 + npcH(n) + 0.35) continue;
      q.hits.add(n); hurtN(n, q.dmg, q.f.x, q.f.z, { el: q.el, toss: 0.8 }); puffs(q.el, n.x, n.y + 1.1, n.z, 2.5, { n: 3 }); shards(q.el, n.x, n.y + 1.2, n.z, 7, { f: q.f }); Sfx.noise(0.1, 0.4 * vol(n.x, n.z), 3200, 'highpass');
      if (q.onHit) q.onHit(q, n);
    }
    for (const v of G.vehicles) {
      if (v.dead || v.removed || q.hits.has(v)) continue; const dx = v.x - q.pos.x, dz = v.z - q.pos.z, rV = v.spec.r * 0.75;
      const along = dx * q.f.x + dz * q.f.z, lat = dx * side.x + dz * side.z; if (along > rV + 0.4 || along < -(mv + rV + 0.6)) continue;
      if (Math.abs(lat) > Lc * latK + q.w * 0.5 + rV) continue; if (q.pos.y - v.y > 3.4 || q.pos.y - v.y < -1.2) continue;
      q.hits.add(v); hurtV(v, q.dmg, x0, z0, { k: 0.8 }); if (q.onHit) q.onHit(q, null, v);
    }
    const k = q.dist / q.range, qu = q.mesh.material.uniforms; q.mesh.position.copy(q.pos); q.mesh.position.y += Math.max(0, q.low * sc - q.y0); q.mesh.scale.setScalar(sc); qu.uA.value = sat(q.life / 0.04); qu.uG.value = 0.2 + q.life / 0.12; qu.uT.value = q.life * 1.5; qu.uD.value = k < 0.5 ? -0.1 : -0.1 + 1.3 * (k - 0.5) / 0.5; if (!q.side) glowUnder(q, sat(q.life / 0.05) * (1 - smooth(0.6, 1, k))); /* 飛到一半開始從後緣碎掉 */
    if (q.trail && Math.random() < 0.9) { const s = (Math.random() * 2 - 1) * Lc; puffs(q.el, q.pos.x + side.x * s * latK, q.pos.y + q.l.y * s, q.pos.z + side.z * s * latK, 0.6, { n: 1, r: 0.2, ry: 0.15 }); }
    if (q.el === '雷' && Math.random() < 0.35) bolt(new V3(q.pos.x + rnd(-1, 1) * Lc * latK, q.pos.y + rnd(-0.5, 0.5), q.pos.z + rnd(-1, 1) * Lc * latK), new V3(q.pos.x + rnd(-1.2, 1.2), q.pos.y + rnd(-0.8, 0.8), q.pos.z + rnd(-1.2, 1.2)), { w: 0.05, dur: 0.08, lv: 3, amp: 0.4 });
    if (end) { puffs(q.el, q.pos.x, q.pos.y, q.pos.z, 4, { n: 4, r: 0.6 }); shards(q.el, q.pos.x - q.f.x * 0.3, q.pos.y, q.pos.z - q.f.z * 0.3, 10, { r: 0.7 }); const V = VF(); if (V && V.decal && wallAt >= 0) V.decal('scorch', q.pos.x + q.f.x * 0.12, q.pos.y, q.pos.z + q.f.z * 0.12, { size: 0.9, life: 30, alpha: 0.5, n: new V3(-q.f.x, 0, -q.f.z) }); }
    if (end || q.dist >= q.range) { if (q.onEnd) q.onEnd(q, wallAt >= 0); glowOff(q); BX.qi.splice(i, 1); if (end) { const me = q.mesh, ud = qu.uD.value; addFx({ mesh: me, dur: 0.22, up: (d2, kk) => { qu.uD.value = ud + (1.2 - ud) * kk; } }); } else { G.scene.remove(q.mesh); q.mesh.material.dispose(); } } /* 撞到牆：碎開，不是瞬間不見 */
  }
}

/* ---------- 其他特效 ---------- */
function bolt(a, b, o) { // 一道閃電
  o = o || {}; const pts = boltPts(a, b, o.lv || 5, o.amp || 0.28), g = boltGeo(pts, o.w || 0.16), m = boltMat(o), mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 11;
  mesh.traverse(q => { q.ownGeo = true; });
  if (o.branch) for (let i = 0; i < o.branch; i++) { const s = pts[Math.floor(rnd(0.2, 0.8) * pts.length)], e = s.clone().add(new V3(rnd(-1, 1), rnd(-1.5, -0.3), rnd(-1, 1)).multiplyScalar(a.distanceTo(b) * 0.18)), bg = new THREE.Mesh(boltGeo(boltPts(s, e, 3, 0.3), (o.w || 0.16) * 0.6, true), m); bg.ownGeo = true; mesh.add(bg); }
  const dur = o.dur || 0.22;
  return addFx({ mesh, dur, up: (dt, k) => { m.uniforms.uA.value = Math.random() < 0.18 ? 0.55 : 1; m.uniforms.uD.value = k < 0.45 ? -0.1 : -0.1 + 1.2 * (k - 0.45) / 0.55; } }); /* 先亮著，再一段一段斷掉 */
}
function boltMat(o) { const st = STY['雷'], m = new THREE.ShaderMaterial({ uniforms: { uC: { value: RAW(new THREE.Color(), o.c || st.c) }, uK: { value: RAW(new THREE.Color(), o.k || 0xffffff) }, uN: { value: RAW(new THREE.Color(), st.n) }, uA: { value: 1 }, uD: { value: -0.1 }, uH: { value: Math.random() } }, vertexShader: VS, fragmentShader: BOLT_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false }); return m; }
function ring(x, y, z, o) { // 擴散的圓環（水環、衝擊波、霧）
  const wr = Math.min(0.95, ((o.wr || 0.22) * 1.5 + 0.03) / 0.70), m = brushMat(o.el || (S.mv ? S.mv.d.el : '水'), { c: o.c, k: o.k, rep: Math.max(2, Math.min(9, Math.round(1.3 / wr) + 1)) }), mesh = new THREE.Mesh(ringGeo(+wr.toFixed(2)), m); mesh.position.set(x, y, z); mesh.frustumCulled = false; mesh.renderOrder = 9;
  if (o.tilt) mesh.rotation.x = o.tilt;
  return addFx({ mesh, dur: o.dur || 0.6, up: (dt, k) => { const r = lerp(o.r0 || 0.5, o.r1 || 8, easeOut(k)); mesh.scale.set(r, 1, r); m.uniforms.uA.value = Math.min(1, (o.a || 1) * 1.25) * sat(k * 10); m.uniforms.uD.value = k < 0.42 ? -0.1 : -0.1 + 1.3 * (k - 0.42) / 0.58; m.uniforms.uT.value += dt * 2; if (r < 9 && Math.random() < 0.7) { const a = rnd(0, TW); shards(o.el || (S.mv ? S.mv.d.el : '水'), x + Math.cos(a) * r, y + 0.3, z + Math.sin(a) * r, 1, { r: 0.2, pow: 0.7 }); } if (o.up) o.up(r, k); } });
}
function banner(d, form, name) { // 招式名（像書法的大字），出現一下就淡掉
  let el = document.getElementById('bladeBan');
  if (!el) { el = document.createElement('div'); el.id = 'bladeBan'; el.innerHTML = '<div class="b1"></div><div class="b2"></div>'; document.body.appendChild(el);
    const st = document.createElement('style'); st.textContent = '#bladeBan{position:fixed;left:50%;top:27%;transform:translate(-50%,-50%) scale(.9);pointer-events:none;z-index:40;text-align:center;opacity:0;transition:opacity .22s,transform .4s;font-family:"Noto Serif TC","Source Han Serif TC","PMingLiU","MingLiU",serif;color:#fff;white-space:nowrap}#bladeBan.on{opacity:1;transform:translate(-50%,-50%) scale(1)}#bladeBan .b1{font-size:clamp(13px,2.6vw,22px);letter-spacing:.4em;opacity:.9;margin-bottom:.2em}#bladeBan .b2{font-size:clamp(30px,8.5vw,78px);font-weight:900;letter-spacing:.18em;line-height:1.1}@media (max-height:520px){#bladeBan .b1{font-size:14px}#bladeBan .b2{font-size:44px}}';
    document.head.appendChild(st); }
  const c = '#' + (STY[d.el].c).toString(16).padStart(6, '0'), FN = ['一式', '二式', '三式'];
  el.querySelector('.b1').textContent = d.name + '・' + FN[form - 1]; el.querySelector('.b2').textContent = name;
  el.style.textShadow = '0 0 6px ' + c + ', 0 0 18px ' + c + ', 0 0 34px ' + c + ', 2px 2px 0 #000'; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), form === 3 ? 1700 : 1150);
  BX.banner = { text: name, form, t: G.t };
  placeBan();
}
/* 手機的字幕在畫面上方：招式名排在字幕下面，不會疊在一起（字幕晚出現也會跟著讓開） */
function placeBan() { const el = document.getElementById('bladeBan'); if (!el || !el.classList.contains('on')) return; let y = innerHeight * 0.27;
  if (document.body.classList.contains('touch')) { const sb = document.getElementById('sub'), h = el.offsetHeight; if (sb && UI.subT > 0) { const r = sb.getBoundingClientRect(); if (r.height > 4) y = Math.max(y, r.bottom + 8 + h / 2); } }
  if (G.undead && G.undead.barOn) { const ub = document.getElementById('undbar'), r = ub && ub.getBoundingClientRect(); if (r && r.height > 4) y = Math.max(y, r.bottom + 8 + el.offsetHeight / 2); } /* 大型怪物的名字和血條也讓開 */
  if (UI.banT > 0) { const ub = document.getElementById('banner'), r = ub && ub.getBoundingClientRect(), h = el.offsetHeight / 2; if (r && r.height > 4 && r.bottom > y - h && r.top < y + h) y = r.bottom + 8 + h; } /* 「○○倒下了」那種大標題也讓開 */
  el.style.top = Math.round(y) + 'px';
}
function pips(n, d) { // 連段的小菱形（畫面下方中間），讓人知道再按幾下會放招
  let el = document.getElementById('bladePip');
  if (!el) { el = document.createElement('div'); el.id = 'bladePip'; el.style.cssText = 'position:fixed;left:50%;bottom:max(21%,calc(var(--eqh,0px) + 112px));transform:translateX(-50%);pointer-events:none;z-index:39;display:flex;gap:7px;transition:opacity .3s;opacity:0'; for (let i = 0; i < 5; i++) { const s = document.createElement('i'); s.style.cssText = 'display:block;width:11px;height:11px;transform:rotate(45deg);border:1.5px solid rgba(255,255,255,.85);box-shadow:0 0 4px #000'; el.appendChild(s); } document.body.appendChild(el); }
  const c = '#' + STY[d.el].c.toString(16).padStart(6, '0'); [...el.children].forEach((s, i) => { s.style.background = i < n ? c : 'rgba(0,0,0,.35)'; s.style.width = s.style.height = i >= 2 ? '13px' : '11px'; });
  el.style.opacity = n > 0 ? 1 : 0; clearTimeout(el._t); if (n > 0) el._t = setTimeout(() => { el.style.opacity = 0; }, 1300);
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
   pose：H＝兩手中間（相對於兩肩中點，角色座標）、D＝刀尖方向、Ed＝刀刃方向、身體：tw 扭轉（+左）、lean 前傾、side 側傾、low 下蹲、lunge 弓步、air 空中縮腿 */
function mkPose(H, D, Ed, b) { const p = { H: H.clone ? H.clone() : new V3(...H), D: D.clone().normalize(), Ed: Ed.clone(), tw: 0, lean: 0.06, side: 0, low: 0.05, lunge: 0.6, air: 0, look: 0 }; Object.assign(p, b || {}); orth(p); return p; }
function orth(p) { p.Ed.addScaledVector(p.D, -p.Ed.dot(p.D)); if (p.Ed.lengthSq() < 1e-6) p.Ed.set(0, -1, 0).addScaledVector(p.D, -p.D.y); p.Ed.normalize(); return p; }
const READY_D = dv(0, 31);
function ready() { return mkPose([-0.03, -0.37, 0.34], READY_D, new V3(0, -Math.cos(31 * DEG), Math.sin(31 * DEG)), { tw: 0.0, lean: 0.07, low: 0.06, lunge: 0.65 }); }
function blendPose(a, b, k) {
  const o = { H: a.H.clone().lerp(b.H, k), D: a.D.clone().lerp(b.D, k), Ed: a.Ed.clone().lerp(b.Ed, k) }; if (o.D.lengthSq() < 1e-6) o.D.copy(b.D); o.D.normalize();
  for (const f of ['tw', 'lean', 'side', 'low', 'lunge', 'air', 'look']) o[f] = lerp(a[f] || 0, b[f] || 0, k); return orth(o);
}
/* 一刀：刀尖方向在 D0→D1 的平面上轉過去，兩手在胸前的圓上跟著走 */
function arc(o) {
  const A0 = o.D0.clone().normalize(), B0 = o.D1.clone().normalize(); let n = new V3().crossVectors(A0, B0); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize();
  return Object.assign({ rH: 0.32, C: new V3(0, -0.17, 0.13), tw0: 0, tw1: 0, lean0: 0.04, lean1: 0.18, low: 0.07, lunge: 0.9, side: 0 }, o, { A: A0, B: B0, ang: A0.angleTo(B0), n });
}
function arcAt(s, th) {
  const D = s.A.clone().applyAxisAngle(s.n, th * s.ang), Ed = new V3().crossVectors(s.n, D), k = sat(th);
  const H = (s.C.clone ? s.C.clone() : new V3(...s.C)).addScaledVector(D, s.rH);
  return mkPose(H, D, Ed, { tw: lerp(s.tw0, s.tw1, k), lean: lerp(s.lean0, s.lean1, k), low: s.low * (0.5 + 0.5 * Math.sin(k * PI)) + (s.lowEnd || 0) * k, lunge: s.lunge * (0.4 + 0.6 * k), side: s.side * Math.sin(k * PI) });
}
/* 一段：wind 這段先從上一個姿勢擺到起手，接著很快揮過去，最後收在終點（微微過頭再回來） */
function segPose(sg, k, prev) {
  if (sg.hold) { const tgt = typeof sg.hold === 'function' ? sg.hold(k) : sg.hold; return sg.snap ? tgt : blendPose(prev, tgt, easeOut(sat(k / (sg.wind || 0.3)))); }
  const s = sg.arc, w = sg.wind === undefined ? 0.45 : sg.wind, sp = sg.strike || 0.42;
  if (k < w) return blendPose(prev, arcAt(s, 0), easeOut(k / w));
  const kk = (k - w) / (1 - w); if (kk < sp) return arcAt(s, quad(kk / sp));
  return arcAt(s, 1 + 0.05 * Math.sin(sat((kk - sp) / (1 - sp)) * PI));
}
function segEndPose(sg, prev) { return segPose(sg, 1, prev); }
const segHit = (sg, f) => sg.u0 + (sg.u1 - sg.u0) * ((sg.wind === undefined ? 0.45 : sg.wind) + (1 - (sg.wind === undefined ? 0.45 : sg.wind)) * (sg.strike || 0.42) * (f === undefined ? 0.5 : f)); // 這一刀揮到一半（劍氣放出去）的時間
function evalMove(m, u) {
  const segs = m.def.segs; if (!segs || !segs.length) return m.from;
  if (!m.ends) { m.ends = []; let prev = m.from; for (const sg of segs) { prev = segEndPose(sg, prev); m.ends.push(prev); } }
  let prev = m.from;
  for (let i = 0; i < segs.length; i++) { const sg = segs[i]; if (u <= sg.u1 || i === segs.length - 1) { if (u < sg.u0) return prev; return segPose(sg, sat((u - sg.u0) / (sg.u1 - sg.u0)), prev); } prev = m.ends[i]; }
  return prev;
}

/* ---------- 招式 ---------- */
const S = BX.st = { mv: null, chain: 0, lastEnd: -9, queued: false, yaw: 0, rec: 0, recFrom: null, id: null, from: null };
const fwd = () => new V3(Math.sin(S.yaw), 0, Math.cos(S.yaw));
const H0 = (x, y, z) => new V3(x, y, z);
function qiOf(m, sg, o) { return Object.assign({ d: m.d, n: sg && sg.arc ? sg.arc.n : new V3(0, 1, 0) }, o); }
/* 基本兩刀（每把刀都一樣的動作，劍氣是自己屬性的） */
function basic(d) {
  const s1 = { u0: 0, u1: 0.64, wind: 0.46, arc: arc({ D0: dv(-118, 50), D1: dv(40, -42), tw0: -0.65, tw1: 0.5, lean0: 0.02, lean1: 0.2, low: 0.08, lunge: 0.9 }) };
  const s2 = { u0: 0, u1: 0.64, wind: 0.42, arc: arc({ D0: dv(108, 6), D1: dv(-102, -6), tw0: 0.65, tw1: -0.62, C: H0(0, -0.22, 0.14), rH: 0.34, lean1: 0.14, lunge: 0.75 }) };
  return [
    { name: '斜斬', dur: 0.44, cancel: 0.56, segs: [s1], ev: [{ u: segHit(s1), fn: m => { launch(qiOf(m, s1, { R: 2.0, span: 120, w: 0.34 })); SND.qi(d.el, 0.7); } }] },
    { name: '橫斬', dur: 0.44, cancel: 0.56, segs: [s2], ev: [{ u: segHit(s2), fn: m => { launch(qiOf(m, s2, { R: 2.2, span: 125, w: 0.34, y: 1.0 })); SND.qi(d.el, 0.7); } }] },
  ];
}
const MOVES = {};
function movesOf(d) {
  if (MOVES[d.id]) return MOVES[d.id]; const B = basic(d); let F = [];
  const el = d.el, st = STY[el];
  if (el === '水') {
    const a1 = { u0: 0, u1: 0.66, wind: 0.45, arc: arc({ D0: dv(-125, 8), D1: dv(118, -4), rH: 0.38, C: H0(0, -0.24, 0.15), tw0: -0.85, tw1: 0.75, low: 0.16, lunge: 1.1, lean1: 0.25 }) };
    const side = mkPose([-0.36, -0.26, 0.16], dv(-88, -4), new V3(0, 0, 1), { tw: 0.05, low: 0.2, lunge: 0.45, lean: 0.1 });
    const a3 = { u0: 0, u1: 0.68, wind: 0.6, strike: 0.36, arc: arc({ D0: dv(180, 72), D1: dv(0, -38), rH: 0.34, C: H0(0, -0.1, 0.1), tw0: 0, tw1: 0.05, lean0: -0.12, lean1: 0.36, low: 0.22, lunge: 1.25 }) };
    F = [
      { name: '碎浪斬', form: 1, dur: 0.66, cancel: 0.62, lock: true, segs: [a1], ev: [{ u: segHit(a1), fn: m => { launch(qiOf(m, a1, { R: 3.6, span: 150, w: 0.6, h: 0.42, speed: 28, range: 34, y: 1.0 })); SND.qi(el, 1, true); splash(fwd(), 2.4); } }] },
      { name: '迴潮輪', form: 2, dur: 0.95, cancel: 0.8, lock: true, spin: { u0: 0.2, u1: 0.72, turns: 1 }, segs: [{ u0: 0, u1: 1, hold: side, wind: 0.2 }], ev: [{ u: 0.22, fn: m => waterRing(m) }] },
      { name: '萬頃潮', form: 3, dur: 1.1, cancel: 0.9, lock: true, segs: [a3], ev: [{ u: 0.08, fn: m => gather(m, 0.5) }, { u: segHit(a3, 0.7), fn: m => tidalWave(m) }] },
    ];
  } else if (el === '炎') {
    const a1 = { u0: 0, u1: 0.64, wind: 0.45, arc: arc({ D0: dv(-150, -48), D1: dv(15, 72), rH: 0.33, C: H0(0, -0.2, 0.12), tw0: -0.7, tw1: 0.35, lean0: 0.25, lean1: -0.06, low: 0.12, lunge: 0.95 }) };
    const a3 = { u0: 0, u1: 0.6, wind: 0.5, arc: arc({ D0: dv(-135, 30), D1: dv(112, 42), rH: 0.36, C: H0(0, -0.18, 0.14), tw0: -0.8, tw1: 0.6, low: 0.14, lunge: 1.1, lean1: 0.05 }) };
    F = [
      { name: '焰昇斬', form: 1, dur: 0.64, cancel: 0.6, lock: true, segs: [a1], ev: [{ u: segHit(a1), fn: m => { const q = launch(qiOf(m, a1, { R: 2.8, span: 140, w: 0.55, h: 0.4, speed: 26, range: 30, y: 1.25 })); q.fireTrail = 0; SND.qi(el, 1, true); } }] },
      { name: '炎爆落', form: 2, dur: 1.6, cancel: 0.95, lock: true, leap: { at: 0.14, vy: 8.0, drift: 4.5, raise: dv(176, 70), slam: dv(0, -58), onLand: m => flameSlam(m) }, segs: null, ev: [] },
      { name: '鳳翼焚空', form: 3, dur: 1.2, cancel: 0.9, lock: true, segs: [a3, { u0: 0.6, u1: 1, hold: mkPose([0.06, 0.16, 0.2], dv(30, 64), new V3(0, 0, 1), { tw: 0.45, lean: -0.05, low: 0.08 }), wind: 0.35 }], ev: [{ u: 0.06, fn: m => gather(m, 0.45) }, { u: segHit(a3), fn: m => phoenix(m) }] },
    ];
  } else if (el === '雷') {
    const waki = mkPose([-0.26, -0.44, 0.02], dv(-160, -22), new V3(0.15, -0.3, 1), { tw: -0.6, low: 0.34, lunge: 1.05, lean: 0.2 });
    const a1 = { u0: 0.28, u1: 0.5, wind: 0.05, strike: 0.6, arc: arc({ D0: dv(-160, -22), D1: dv(80, 2), rH: 0.36, C: H0(0, -0.24, 0.16), tw0: -0.6, tw1: 0.6, low: 0.3, lunge: 1.2, lean1: 0.3 }) };
    const a2 = { u0: 0, u1: 0.64, wind: 0.46, arc: arc({ D0: dv(120, 48), D1: dv(-45, -40), tw0: 0.6, tw1: -0.5, lean1: 0.2 }) };
    const up = mkPose([0, 0.3, 0.1], dv(0, 88), new V3(0, 0, 1), { tw: 0, lean: -0.15, low: 0.04, lunge: 0.5, look: 0 });
    const a3 = { u0: 0.84, u1: 1, wind: 0.05, strike: 0.55, arc: arc({ D0: dv(0, 86), D1: dv(0, -30), rH: 0.34, C: H0(0, -0.14, 0.12), lean0: -0.1, lean1: 0.3, low: 0.15, lunge: 1.1 }) };
    F = [
      { name: '閃步斬', form: 1, dur: 0.92, cancel: 0.75, lock: true, segs: [{ u0: 0, u1: 0.28, hold: waki, wind: 0.6 }, a1], ev: [{ u: 0.28, fn: m => dash(m, 12) }] },
      { name: '連環雷', form: 2, dur: 0.66, cancel: 0.62, lock: true, segs: [a2], ev: [{ u: segHit(a2), fn: m => { launch(qiOf(m, a2, { R: 2.6, span: 135, w: 0.45, speed: 34, range: 32, onHit: chainLightning })); SND.qi(el, 1, true); } }] },
      { name: '九天鼓', form: 3, dur: 1.5, cancel: 0.95, lock: true, segs: [{ u0: 0, u1: 0.84, hold: k => { const p = mkPose(up.H, up.D, up.Ed, up); p.H.x += Math.sin(k * 80) * 0.004; return p; }, wind: 0.14 }, a3], ev: [0, 1, 2, 3, 4, 5, 6].map(i => ({ u: 0.26 + i * 0.075, fn: m => skyStrike(m, i) })).concat([{ u: 0.12, fn: m => { flash(P().x, P().y + 3, P().z, 3, 20, 0.4); bolt(new V3(P().x, P().y + 30, P().z), new V3(P().x + fwd().x * 0.3, P().y + 2.3, P().z + fwd().z * 0.3), { w: 0.22, dur: 0.3, branch: 3 }); SND.crack(0.7); } }]) },
    ];
  } else if (el === '風') {
    const a = { u0: 0, u1: 0.36, wind: 0.45, arc: arc({ D0: dv(-118, 52), D1: dv(42, -40), tw0: -0.6, tw1: 0.45, lean1: 0.2 }) };
    const b = { u0: 0.36, u1: 0.72, wind: 0.4, arc: arc({ D0: dv(118, 52), D1: dv(-42, -40), tw0: 0.6, tw1: -0.45, lean1: 0.2 }) };
    const tw = { u0: 0, u1: 0.62, wind: 0.38, arc: arc({ D0: dv(120, -45), D1: dv(-60, 70), rH: 0.34, tw0: 0.5, tw1: -0.4, low: 0.18, lean0: 0.3, lean1: -0.05 }) };
    const fl = [[-110, 40, 50, -30], [100, 30, -60, -20], [-100, -10, 100, 5], [110, 45, -50, -40], [-120, 55, 40, -45]].map((q, i) => ({ u0: 0.04 + i * 0.165, u1: 0.04 + (i + 1) * 0.165, wind: 0.32, strike: 0.5, arc: arc({ D0: dv(q[0], q[1]), D1: dv(q[2], q[3]), tw0: q[0] < 0 ? -0.5 : 0.5, tw1: q[0] < 0 ? 0.4 : -0.4, lean1: 0.15, lunge: 0.9 }) }));
    F = [
      { name: '十字裂風', form: 1, dur: 0.74, cancel: 0.7, lock: true, segs: [a, b], ev: [{ u: segHit(a), fn: m => { launch(qiOf(m, a, { R: 2.7, span: 130, w: 0.42, speed: 26, range: 34, tag: 'x1' })); SND.qi(el, 0.9); } }, { u: segHit(b), fn: m => { launch(qiOf(m, b, { R: 2.7, span: 130, w: 0.42, speed: 40, range: 34, tag: 'x2' })); SND.qi(el, 1, true); } }] },
      { name: '旋風捲', form: 2, dur: 0.95, cancel: 0.85, lock: true, spin: { u0: 0.12, u1: 0.6, turns: 1 }, segs: [tw], ev: [{ u: 0.55, fn: m => tornado(m) }] },
      { name: '千刃颯', form: 3, dur: 1.25, cancel: 0.95, lock: true, segs: fl, ev: fl.map((sg, i) => ({ u: segHit(sg), fn: m => { for (const o of (i < 4 ? [-32, 0, 32] : [-40, -20, 0, 20, 40])) launch(qiOf(m, sg, { R: (i < 4 ? [1.3, 1.7, 2.1] : [1.9, 2.4, 3.0])[(Math.random() * 3) | 0], span: [90, 115, 140][(Math.random() * 3) | 0], roll: rnd(-14, 14), w: 0.28, speed: 36, range: 28, yawOff: o + rnd(-6, 6), y: 1.0 + rnd(-0.2, 0.25) })); SND.qi(el, 0.8, i === 4); } })) },
    ];
  } else if (el === '岩') {
    const a1 = { u0: 0, u1: 0.62, wind: 0.55, arc: arc({ D0: dv(178, 70), D1: dv(0, -72), rH: 0.32, C: H0(0, -0.12, 0.12), lean0: -0.1, lean1: 0.48, low: 0.3, lowEnd: 0.1, lunge: 1.3 }) };
    const raise = mkPose([0, 0.22, 0.12], dv(0, 80), new V3(0, 0, 1), { lean: -0.1, low: 0.05, lunge: 0.6 });
    const a2 = { u0: 0.3, u1: 0.55, wind: 0.1, strike: 0.6, arc: arc({ D0: dv(0, 72), D1: dv(0, -86), rH: 0.3, C: H0(0, -0.32, 0.26), lean0: -0.05, lean1: 0.55, low: 0.4, lowEnd: 0.25, lunge: 1.0 }) };
    F = [
      { name: '裂地斬', form: 1, dur: 0.9, cancel: 0.8, lock: true, segs: [a1], ev: [{ u: segHit(a1, 0.9), fn: m => quakeLine(m) }] },
      { name: '岩牙陣', form: 2, dur: 1.05, cancel: 0.9, lock: true, segs: [{ u0: 0, u1: 0.3, hold: raise, wind: 0.7 }, a2], ev: [{ u: segHit(a2, 0.95), fn: m => spikeRing(m) }] },
      { name: '崩山墜', form: 3, dur: 1.8, cancel: 0.95, lock: true, leap: { at: 0.12, vy: 9.4, drift: 5.5, raise: dv(178, 74), slam: dv(0, -70), onLand: m => crater(m) }, segs: null, ev: [{ u: 0.04, fn: m => gather(m, 0.4) }] },
    ];
  } else {
    const t1 = { u0: 0.02, u1: 0.3, wind: 0.35, strike: 0.5, arc: arc({ D0: dv(-110, 10), D1: dv(100, -5), tw0: -0.6, tw1: 0.55, C: H0(0, -0.22, 0.14), rH: 0.34 }) };
    const t2 = { u0: 0.3, u1: 0.56, wind: 0.3, strike: 0.5, arc: arc({ D0: dv(100, -40), D1: dv(-80, 45), tw0: 0.55, tw1: -0.45, lean0: 0.2, lean1: 0 }) };
    const t3 = { u0: 0.56, u1: 0.84, wind: 0.3, strike: 0.5, arc: arc({ D0: dv(-100, 50), D1: dv(60, -40), tw0: -0.5, tw1: 0.45, lean1: 0.22 }) };
    const sl = { u0: 0.3, u1: 0.62, wind: 0.15, strike: 0.5, arc: arc({ D0: dv(-115, 20), D1: dv(100, -15), tw0: -0.7, tw1: 0.6, rH: 0.36, C: H0(0, -0.22, 0.15), low: 0.2, lunge: 1.2 }) };
    const sei = mkPose([0, -0.28, 0.36], dv(0, 62), new V3(0, -0.4, 1), { lean: 0.02, low: 0.1, lunge: 0.7 });
    const fl = [[-80, 30, 70, -20], [70, -25, -75, 35], [-90, -5, 85, 10], [85, 40, -60, -30]].map((q, i) => ({ u0: 0.16 + i * 0.14, u1: 0.16 + (i + 1) * 0.14, wind: 0.3, strike: 0.5, arc: arc({ D0: dv(q[0], q[1]), D1: dv(q[2], q[3]), tw0: q[0] < 0 ? -0.4 : 0.4, tw1: q[0] < 0 ? 0.35 : -0.35, lean1: 0.12 }) }));
    const fin = { u0: 0.72, u1: 0.96, wind: 0.25, strike: 0.5, arc: arc({ D0: dv(-150, -40), D1: dv(20, 76), rH: 0.34, tw0: -0.6, tw1: 0.3, low: 0.15, lean0: 0.25, lean1: -0.1 }) };
    F = [
      { name: '流霞三疊', form: 1, dur: 0.86, cancel: 0.8, lock: true, segs: [t1, t2, t3], ev: [t1, t2, t3].map(sg => ({ u: segHit(sg), fn: m => { launch(qiOf(m, sg, { R: 2.5, span: 130, w: 0.24, h: 0.2, speed: 33, range: 32 })); SND.qi(el, 0.8); } })) },
      { name: '朧影', form: 2, dur: 1.0, cancel: 0.85, lock: true, segs: [{ u0: 0, u1: 0.3, hold: sei, wind: 0.5 }, sl], ev: [{ u: 0.1, fn: m => vanish(m) }, { u: segHit(sl), fn: m => shadowCut(m) }] },
      { name: '霞月千斬', form: 3, dur: 1.75, cancel: 0.95, lock: true, segs: [{ u0: 0, u1: 0.16, hold: sei, wind: 0.6 }].concat(fl, [fin]), ev: [{ u: 0.1, fn: m => mistDome(m) }, { u: segHit(fin), fn: m => moonRise(m) }].concat(fl.map(sg => ({ u: segHit(sg), fn: m => SND.swing(0.8) }))) },
    ];
  }
  return (MOVES[d.id] = B.concat(F));
}
BX.moves = id => movesOf(BL.byId[id]);

/* ---------- 各招式的特效與傷害 ---------- */
function at(dx, dy, dz) { const p = P(), f = fwd(); return new V3(p.x + f.x * dz + f.z * dx, p.y + dy, p.z + f.z * dz - f.x * dx); }
function splash(f, n) { const p = P(); for (let i = 0; i < 10 * n; i++) puffs('水', p.x + f.x * rnd(0.5, 2.5), p.y + rnd(0.3, 1.5), p.z + f.z * rnd(0.5, 2.5), 0.5, { n: 1, r: 1 }); }
function gather(m, dur) { // 大招前：屬性的粒子往刀身聚過來
  const d = m.d, el = d.el; addFx({ dur, up: () => { const p = P(); for (let i = 0; i < 3; i++) { const a = rnd(0, TW), r = rnd(1.2, 2.4), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = p.y + rnd(0.4, 2.2); const V = VF(); if (V && V.puff) V.puff(el === '炎' ? 'flare' : 'glow', { x, y, z, vx: (p.x - x) * 2.2, vy: (p.y + 1.6 - y) * 2.2, vz: (p.z - z) * 2.2, life: 0.45, s0: el === '炎' ? 0.3 : 0.14, s1: 0.04, a0: 0.9, a1: 0, c0: STY[el].k, c1: STY[el].c, drag: 0.2 }); } } });
}
function waterRing(m) { // 迴潮輪：轉一圈，水環往外擴散，環經過的人才算打到
  const p = P(), hits = new Set(), R = 9, cx = p.x, cz = p.z, cy = p.y;
  SND.qi('水', 1, true); BX.stats.forms[m.def.name] = (BX.stats.forms[m.def.name] || 0) + 0;
  { const uni = { uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }, mat = shaderMat(RINGW_FS, VS, uni, false), mesh = new THREE.Mesh(ringWallGeo(), mat); mat.side = THREE.DoubleSide; mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.position.set(cx, cy - 0.05, cz);
    addFx({ mesh, dur: 0.78, up: (dt, k) => { const r = lerp(0.8, R, easeOut(sat(k / 0.8))), h = 1.35 * easeOut(sat(k / 0.18)) * (1 - 0.75 * smooth(0.35, 1, k)); mesh.scale.set(r, Math.max(0.03, h), r); uni.uA.value = 0.9 * sat(k / 0.05) * (1 - smooth(0.7, 1, k)); uni.uT.value += dt; uni.uL.value = 0.45 + 0.55 * (G.vfx ? G.vfx.lit : 1); } }); }
  ring(cx, cy + 0.9, cz, { c: 0x2a80e8, k: 0xd8f4ff, r0: 0.8, r1: R, dur: 0.62, wr: 0.07, a: 0.55, m: 0.5, up: (r, k) => {
    herd(a => { const d = Math.hypot(a.x - cx, a.z - cz); return d < r && d < R && !W.segHit(cx, cz, a.x, a.z); }, 0, 0, 5);
    for (const n of G.npcs) { if (n.hp <= 0 || hits.has(n) || n.removed) continue; const d = Math.hypot(n.x - cx, n.z - cz); if (d > r || d > R) continue; hits.add(n); if (W.segHit(cx, cz, n.x, n.z)) continue; hurtN(n, BX.D * (0.22 + 0.78 * (1 - d / R)), n.x - cx, n.z - cz, { el: '水', toss: 0.9, lift: 3 }); puffs('水', n.x, n.y + 1, n.z, 2, { n: 3 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const d = Math.max(0, Math.hypot(v.x - cx, v.z - cz) - v.spec.r * 0.8); if (d > r || d > R) continue; hits.add(v); hurtV(v, BX.D * (0.22 + 0.78 * (1 - d / R)), cx, cz, { k: 0.7 }); }
    for (let i = 0; i < 8; i++) { const a = rnd(0, TW); puffs('水', cx + Math.cos(a) * r * 1.08, cy + 0.6 + rnd(0, 0.6), cz + Math.sin(a) * r * 1.08, 1.2, { n: 1, r: 0.25 }); } } }); /* 水牆頂端被甩出去的水花 */
  ring(cx, cy + 0.08, cz, { c: 0x1d6fd8, k: 0xbfe8ff, r0: 0.5, r1: R * 0.85, dur: 0.8, wr: 0.3, a: 0.6, m: 0.6 });
  E.panic(cx, cz, 40, null, 'gun');
}
function tidalWave(m) { // 萬頃潮：一道浪牆往前推 40 公尺，經過的人和車都被捲起來
  const f = fwd(), p = P(), Wd = 10, Hh = 4.6, hits = new Set(), uni = { uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }, mat = shaderMat(WALL_FS, VS, uni, false), mesh = new THREE.Mesh(wallGeo(Wd * 1.12, Hh), mat); mat.uniforms.tS = TS; mat.side = THREE.DoubleSide; mat.depthWrite = true; const flip = Math.random() < 0.5 ? -1 : 1, mesh2 = new THREE.Mesh(mesh.geometry, mat); mesh2.scale.set(-0.62, 0.56, 0.6); mesh2.position.set(-2.1, 0, -1.5); mesh2.frustumCulled = false; mesh2.renderOrder = 10; mesh.add(mesh2); const sh = new THREE.Mesh(new THREE.PlaneGeometry(Wd * 1.25, 5.5), new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, vertexShader: VS, fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ vec2 p = (vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.02, 0.07, uA * 0.6 * smoothstep(1.0, 0.25, length(p))); }', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); sh.rotation.x = -PI / 2; sh.position.set(0, 0.14, -1.2); sh.renderOrder = 8.5; sh.frustumCulled = false; sh.ownGeo = true; mesh.add(sh); let lt = 0; /* 後面再跟一道小一點、往另一邊捲的浪 */
  mesh.frustumCulled = false; mesh.renderOrder = 9; const pos = new V3(p.x, p.y, p.z).addScaledVector(f, 2.6); mesh.rotation.y = S.yaw; mesh.position.copy(pos);
  const spd = 19, life = 2.2; dim(0.5, 1.3, '水'); SND.qi('水', 1.2, true); shake(0.35); flash(pos.x, pos.y + 2, pos.z, 2.2, 18, 0.5);
  addFx({ mesh, dur: life, up: (dt, k) => {
    pos.addScaledVector(f, spd * dt); const gy = gyAt(pos.x, pos.z, p.y + 2); mesh.position.set(pos.x, Math.min(gy, p.y + 1) - 0.1, pos.z); const rise = easeOut(sat(k / 0.14)) * (1 - smooth(0.82, 1, k)); mesh.scale.set(flip, Math.max(0.02, rise), 1);
    uni.uA.value = 0.92 * sat(k / 0.06) * (1 - smooth(0.85, 1, k)); uni.uT.value += dt; uni.uL.value = 0.45 + 0.55 * (G.vfx ? G.vfx.lit : 1); sh.material.uniforms.uA.value = uni.uA.value; if ((lt -= dt) < 0) { lt = 0.12; flash(pos.x, pos.y + 2, pos.z, 1.6, 15, 0.3); }
    const side = new V3(f.z, 0, -f.x);
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1 && al > -1.6 && Math.abs(dx * side.x + dz * side.z) < Wd / 2 + 0.3; }, f.x, f.z, 9);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > 1.0 || al < -1.6 || Math.abs(lt) > Wd / 2 + 0.3) continue; hits.add(n); hurtN(n, BX.D, f.x, f.z, { el: '水', toss: 1.6, lift: 5 }); puffs('水', n.x, n.y + 1.2, n.z, 2, { n: 4 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > v.spec.r || al < -v.spec.r - 1.5 || Math.abs(lt) > Wd / 2 + v.spec.r * 0.6) continue; hits.add(v); hurtV(v, BX.D, pos.x - f.x * 4, pos.z - f.z * 4, { k: 1 }); }
    for (let i = 0; i < 3; i++) { const s = rnd(-0.52, 0.52) * Wd; puffs('水', pos.x + side.x * s - f.x * (1.9 - Math.abs(s) * 0.2), gy + rnd(0.1, 0.5), pos.z + side.z * s - f.z * (1.9 - Math.abs(s) * 0.2), 1.0, { n: 1, r: 0.35 }); } /* 浪腳下的水花 */
    for (let i = 0; i < 4; i++) { const s = rnd(-0.5, 0.5) * Wd, x = pos.x + side.x * s, z = pos.z + side.z * s; puffs('水', x + f.x * 0.8, mesh.position.y + Hh * rise * rnd(0.75, 1.05), z + f.z * 0.8, 0.7, { n: 1, r: 0.3 }); }
    if (W.rayHit(pos.x, p.y + 1.5, pos.z, f.x, 0, f.z, 1.2, true) < 1.2) { for (let i = 0; i < 20; i++) puffs('水', pos.x + side.x * rnd(-5, 5), p.y + rnd(0.5, 4), pos.z + side.z * rnd(-5, 5), 0.7, { n: 1 }); return false; } // 撞到建築物：浪碎開
  } });
  E.panic(pos.x, pos.z, 60, null, 'gun'); G.crime && G.crime(6, pos.x, pos.z, { loud: true, kind: 'boom' });
}
function flameSlam(m) { // 炎爆落：落地那一刻炸開（跟飛彈同一套爆炸，火焰環往外推）
  const p = P(), f = fwd(), x = p.x + f.x * 1.2, z = p.z + f.z * 1.2, y = p.y + 0.4;
  if (A() && A().blast) A().blast(x, y, z, BX.R, BX.D, 'player', { noPlayer: true, kind: 'blade' }); else area(x, y, z, BX.R, { el: '炎' });
  BX.stats.area++; ring(x, p.y + 0.15, z, { c: 0xff5a10, k: 0xfff0a0, r0: 0.6, r1: 8, dur: 0.55, wr: 0.28, a: 1.3, m: 0.6 }); ring(x, p.y + 0.22, z, { c: 0xff8020, k: 0xffffff, r0: 0.4, r1: 5.5, dur: 0.35, wr: 0.4, a: 1, m: 0.4 });
  const V = VF(); if (V && V.flame) for (let i = 0; i < 6; i++) { const a = i / 6 * TW + rnd(-0.3, 0.3), r = rnd(2, 5); V.flame(x + Math.cos(a) * r, gyAt(x + Math.cos(a) * r, z + Math.sin(a) * r), z + Math.sin(a) * r, rnd(1.6, 2.6), rnd(0.6, 1.1)).thin = true; }
  for (let i = 0; i < 26; i++) { const a = rnd(0, TW), r = rnd(0.5, 6); puffs('炎', x + Math.cos(a) * r, p.y + rnd(0.2, 2), z + Math.sin(a) * r, 0.5, { n: 1, r: 0.2 }); }
  shake(0.7); SND.slam(1);
}
function phoenix(m) { // 鳳翼焚空：一隻火鳥（兩片翅膀＋身體）往前飛，燒穿路上所有人和車，飛到底或撞牆炸開
  const p = P(), f = fwd(), side = new V3(f.z, 0, -f.x), g = new THREE.Group(), mats = [], hits = new Set();
  const mk = (R, span, w, h, c, k, rot, x, y, z) => { const mm = brushMat('炎', { c, k }), me = new THREE.Mesh(slashGeo(R, span, 0.5 + w * 1.6), mm); void h; me.rotation.set(rot[0], rot[1], rot[2]); me.position.set(x, y, z); me.renderOrder = 10; g.add(me); mats.push(mm); return me; };
  const wl = new THREE.Group(), wr = new THREE.Group(); wl.position.set(0.35, 0.5, -0.2); wr.position.set(-0.35, 0.5, -0.2); g.add(wl, wr);
  /* 一邊翅膀五根羽毛，從肩膀往外散開，越後面越短、越往下垂；再加頭、脖子和三條尾羽 */
  for (let i = 0; i < 5; i++) for (const sd of [1, -1]) { const L = 2.5 - i * 0.3, me = mk(L, 96, 0.42 - i * 0.035, 0.4, [0xff6a18, 0xff5210, 0xf03c0a, 0xd82c08, 0xb82008][i], [0xfffbe0, 0xfff0b8, 0xffd880, 0xffb850, 0xff9038][i], [0, 0, 0], 0, 0, 0), an = 0.62 - i * 0.3; me.position.set(sd * Math.cos(an) * L * 0.72, Math.sin(an) * L * 0.72 + 0.1, -i * 0.28); me.rotation.set(0, sd * i * 0.14, sd * an); g.remove(me); (sd > 0 ? wl : wr).add(me); }
  mk(1.5, 80, 0.42, 0.6, 0xff8020, 0xffffff, [PI / 2, 0, 0], 0, 0.4, 0.4); const up = (R, sp, w, c, k, b, x, y, z) => mk(R, sp, w, 0, c, k, [-PI / 2, b, 0], x, y, z); up(0.95, 112, 0.1, 0xff7a18, 0xffffff, -PI / 2, -0.22, 1.5, 0.2); up(0.5, 92, 0.02, 0xff9020, 0xffffff, 0.45, 0.42, 2.36, 0.25); for (let i = 0; i < 3; i++) up(0.9, 52, -0.16, [0xffb030, 0xff6a18, 0xe03808][i], 0xfff0b8, -0.35 - i * 0.42, -0.2 - i * 0.1, 2.62 - i * 0.2, 0.2); const tail = new THREE.Group(); g.add(tail); for (const t of [up(2.7, 62, 0.1, 0xff5210, 0xffe8a0, PI / 2, 0.15, -1.35, -0.7), up(1.9, 88, 0.06, 0xe83a08, 0xffd080, PI * 0.72, 1.0, -0.95, -0.6), up(1.9, 88, 0.06, 0xe83a08, 0xffd080, -PI * 0.72, -1.0, -0.95, -0.6)]) tail.add(t);
  const pos = new V3(p.x, p.y + 1.6, p.z).addScaledVector(f, 2); g.position.copy(pos); g.rotation.y = S.yaw; g.traverse(o => { o.frustumCulled = false; });
  dim(0.55, 1.1, '炎'); SND.qi('炎', 1.3, true); shake(0.4); flash(pos.x, pos.y, pos.z, 3, 22, 0.6); let ended = false;
  const boomAt = (bx, by, bz) => { if (ended) return; ended = true; if (A() && A().blast) A().blast(bx, by, bz, BX.R, BX.D, 'player', { noPlayer: true, kind: 'blade' }); shake(0.6); SND.slam(0.9); };
  addFx({ mesh: g, dur: 1.9, up: (dt, k) => {
    const step = 24 * dt; if (W.rayHit(pos.x, pos.y, pos.z, f.x, 0, f.z, step + 0.5, true) < step + 0.5) { boomAt(pos.x, pos.y, pos.z); return false; }
    pos.addScaledVector(f, step); g.position.copy(pos); const fl = Math.sin(k * 30) * 0.22; wl.rotation.z = 0.12 + fl * 1.6; wr.rotation.z = -0.12 - fl * 1.6; tail.rotation.z = Math.sin(k * 22) * 0.12; g.position.y += 0.75 - fl * 0.5; const a = sat(k / 0.08); for (const mm of mats) { mm.uniforms.uA.value = a; mm.uniforms.uG.value = 0.3 + k * 12; mm.uniforms.uD.value = k < 0.8 ? -0.1 + 0.28 * Math.abs(Math.sin(k * 40 + mm.uniforms.uH.value * 9)) : -0.1 + 1.3 * (k - 0.8) / 0.2; } if (Math.random() < 0.8) shards('炎', pos.x + side.x * rnd(-3, 3), pos.y, pos.z + side.z * rnd(-3, 3), 1, { r: 0.5, pow: 0.8 });
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1.5 && al > -2.5 && Math.abs(dx * side.x + dz * side.z) < 4.2 && Math.abs(a.y + 1 - pos.y) < 3; }, f.x, f.z, 8);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > 1.5 || al < -2.5 || Math.abs(lt) > 4.2 || n.y + 1 - pos.y > 3 || n.y + 1 - pos.y < -3) continue; hits.add(n); hurtN(n, BX.D, f.x, f.z, { el: '炎', toss: 1.2, lift: 4 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > v.spec.r + 1 || al < -v.spec.r - 2 || Math.abs(lt) > 4.2 + v.spec.r * 0.5) continue; hits.add(v); hurtV(v, BX.D, pos.x - f.x * 3, pos.z - f.z * 3, { k: 1 }); }
    for (let i = 0; i < 4; i++) puffs('炎', pos.x + side.x * rnd(-3, 3) - f.x * rnd(0, 2), pos.y + rnd(-0.5, 1.2), pos.z + side.z * rnd(-3, 3) - f.z * rnd(0, 2), 0.6, { n: 1, r: 0.2 });
    if (k > 0.97) boomAt(pos.x, pos.y - 0.6, pos.z);
  } });
  E.panic(pos.x, pos.z, 60, null, 'gun');
}
function dash(m, L) { // 閃步斬：一瞬間衝出去 12 公尺，路線上 1.6 公尺內的都被砍
  const p = P(), f = fwd(), wd = W.rayHit(p.x, p.y + 1, p.z, f.x, 0, f.z, L + 0.6, true), d = Math.max(0, Math.min(L, wd - 0.6)), x0 = p.x, z0 = p.z, x1 = x0 + f.x * d, z1 = z0 + f.z * d;
  m.dash = { x0, z0, x1, z1, t: 0, dur: 0.1 }; SND.crack(0.8); flash(x0, p.y + 1, z0, 2.5, 18, 0.35);
  const side = new V3(f.z, 0, -f.x);
  herd(a => { const dx = a.x - x0, dz = a.z - z0, al = dx * f.x + dz * f.z; return al > -0.5 && al < d + 1.2 && Math.abs(dx * side.x + dz * side.z) < 1.9 && Math.abs(a.y - p.y) < 2.5; }, f.x, f.z);
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed) continue; const dx = n.x - x0, dz = n.z - z0, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al < -0.5 || al > d + 1.2 || Math.abs(lt) > 1.6 + npcR(n)) continue; if (Math.abs(n.y - p.y) > 2.5) continue; hurtN(n, BX.D, side.x * Math.sign(lt || 1), side.z * Math.sign(lt || 1), { el: '雷', toss: 0.9, lift: 2.5 }); puffs('雷', n.x, n.y + 1.1, n.z, 2, { n: 4 }); }
  for (const v of G.vehicles) { if (v.dead) continue; const dx = v.x - x0, dz = v.z - z0, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al < -v.spec.r || al > d + v.spec.r || Math.abs(lt) > 1.6 + v.spec.r * 0.7) continue; hurtV(v, BX.D, x0, z0, { k: 0.8 }); }
  for (let i = 0; i < 3; i++) bolt(new V3(x0, p.y + rnd(0.5, 1.6), z0), new V3(x1, p.y + rnd(0.5, 1.6), z1), { w: 0.24, dur: 0.42, lv: 4, amp: 0.11, branch: 3 });
  { const qd = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, new V3(0, 1, 0), f)), ro = new Q4(), ahead = FPV.active() ? 1.6 : 0.5; dim(0.5, 0.75, '雷');
    stayFx(slashGeo(3.6, 130, 0.9), '雷', new V3(x1, p.y + 1.15, z1).addScaledVector(f, ahead), qd.clone().multiply(ro.setFromAxisAngle(new V3(0, 0, 1), -0.3)), { delay: 0.06, dur: 0.62, hold: 0.26 });
    stayFx(slashGeo(2.7, 120, 0.5), '雷', new V3(x1, p.y + 1.25, z1).addScaledVector(f, ahead + 0.5), qd.clone().multiply(ro.setFromAxisAngle(new V3(0, 0, 1), 0.42)), { delay: 0.13, dur: 0.55, hold: 0.2 });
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
  const p = P(), f = fwd(); m.used = m.used || new Set(); let tgt = null, bd = 28; if (G.horde && G.horde.list.length) G.horde.foe({ x: p.x + f.x * 13, z: p.z + f.z * 13 }, 13, true);
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed || m.used.has(n) || n.type === 'giver' || spare(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > bd || (dx * f.x + dz * f.z) < -2) continue; const hostile = n.und || n.type === 'cop' || n.gang || n.aggr || n.state === 'fight'; const sc = d - (hostile ? 12 : 0); if (!tgt || sc < tgt.sc) tgt = { n, sc }; }
  let x, z; if (tgt) { m.used.add(tgt.n); x = tgt.n.x; z = tgt.n.z; } else { let vb = null; for (const v of G.vehicles) { if (v.dead || m.used.has(v) || spare(v)) continue; const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz); if (d < 24 && dx * f.x + dz * f.z > 0 && (!vb || d < vb.d)) vb = { v, d }; } if (vb) { m.used.add(vb.v); x = vb.v.x; z = vb.v.z; } else { const a = S.yaw + rnd(-0.6, 0.6), r = rnd(6, 20); x = p.x + Math.sin(a) * r; z = p.z + Math.cos(a) * r; } }
  const gy = gyAt(x, z, p.y + 2); bolt(new V3(x + rnd(-3, 3), gy + 45, z + rnd(-3, 3)), new V3(x, gy + 0.05, z), { w: 0.66, dur: 0.42, lv: 5, amp: 0.25, branch: 6 }); flash(x, gy + 4, z, 4, 30, 0.35);
  ring(x, gy + 0.1, z, { c: 0xffd21a, k: 0xffffff, r0: 0.3, r1: 4.5, dur: 0.4, wr: 0.3, a: 1.2, m: 0.2 }); const V = VF(); if (V && V.decal) V.decal('scorch', x, gy, z, { size: 2.4, life: 40, alpha: 0.75 });
  for (let k = 0; k < 10; k++) puffs('雷', x, gy + 0.3, z, 0.6, { n: 1, r: 0.6 }); area(x, gy + 0.8, z, 4.2, { el: '雷', toss: 0.7, lift: 4 }); SND.crack(0.9 * vol(x, z) + 0.3); shake(0.3);
}
function tornado(m) { // 旋風捲：前面 5 公尺生出龍捲風，慢慢往前走，把人和車捲上天
  const f = fwd(), p = P(), pos = new V3(p.x, p.y, p.z).addScaledVector(f, 5), g = new THREE.Group(), mats = [], hits = new Set();
  const st = STY['風'], uni = { uC: { value: RAW(new THREE.Color(), st.c) }, uK: { value: RAW(new THREE.Color(), st.k) }, uN: { value: RAW(new THREE.Color(), st.n) }, uA: { value: 0 }, uD: { value: -0.1 }, uT: { value: rnd(0, 5) } }, me = new THREE.Mesh(twistGeo(), shaderMat(TWIST_FS, TWIST_VS, uni, false)); me.frustumCulled = false; me.renderOrder = 10; g.add(me); mats.push(uni); dim(0.5, 1.6, '風');
  g.position.copy(pos); SND.qi('風', 1.3, true); E.panic(pos.x, pos.z, 50, null, 'gun');
  addFx({ mesh: g, dur: 2.6, up: (dt, k) => {
    pos.addScaledVector(f, 4 * dt); g.position.set(pos.x, gyAt(pos.x, pos.z, p.y + 1), pos.z); uni.uA.value = sat(k / 0.06); uni.uT.value += dt; uni.uD.value = k < 0.72 ? -0.1 : -0.1 + 1.3 * (k - 0.72) / 0.28; me.scale.set(0.5 + 0.5 * easeOut(sat(k / 0.16)), easeOut(sat(k / 0.14)), 0.5 + 0.5 * easeOut(sat(k / 0.16))); if (Math.random() < 0.8) { const an = rnd(0, TW), y = rnd(0.3, 7), r = 0.6 + y * 0.42; shards('風', pos.x + Math.cos(an) * r, g.position.y + y, pos.z + Math.sin(an) * r, 1, { f: { x: -Math.sin(an) * 1.5, z: Math.cos(an) * 1.5 }, r: 0.2 }); }
    herd(a => Math.hypot(pos.x - a.x, pos.z - a.z) < 5, f.z, -f.x, 8);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || spare(n)) continue; const dx = pos.x - n.x, dz = pos.z - n.z, d = Math.hypot(dx, dz); if (d > 5) continue;
      if (!hits.has(n)) { hits.add(n); if (n.type !== 'giver' && !(n.und && n.und.big)) { n.vx = dx / (d + 0.1) * 3 + f.z * 6; n.vz = dz / (d + 0.1) * 3 - f.x * 6; n.vy = 9; n.air = true; n.y += 0.1; } E.hurtNPC(n, BX.D, 'player', 'blade', -dx / (d + 0.1), -dz / (d + 0.1)); BX.stats.hitN++; BX.lastHit = { n, dmg: BX.D, raw: BX.D, t: G.t, und: !!n.und, el: '風' }; } }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const d = Math.max(0, Math.hypot(pos.x - v.x, pos.z - v.z) - v.spec.r * 0.6); if (d > 4.5 || spare(v)) continue; hits.add(v); hurtV(v, BX.D, pos.x, pos.z, { k: 1 }); if (!v.dead && A() && A().toss && !(v.spec.armor > 1) && !v.spec.big) A().toss(v, pos.x - f.x, pos.z - f.z, 0.9); }
    for (let i = 0; i < 4; i++) { const an = rnd(0, TW), r = rnd(0.5, 3.5), y = rnd(0, 8); const V = VF(); if (V && V.puff) V.puff(i ? 'mist' : 'dust', { x: pos.x + Math.cos(an) * r, y: g.position.y + y, z: pos.z + Math.sin(an) * r, vx: -Math.sin(an) * 8, vy: 3, vz: Math.cos(an) * 8, life: 0.5, s0: 0.4, s1: 1.4, a0: i ? 0.3 : 0.45, a1: 0, c0: i ? 0xeafff2 : 0xb0a080, drag: 1, unlit: true }); }
  } });
}
function quakeLine(m) { // 裂地斬：一條裂縫往前跑 22 公尺，岩石尖刺一根根冒出來，經過的人被頂上天
  const f = fwd(), p = P(), side = new V3(f.z, 0, -f.x), pos = new V3(p.x, p.y, p.z).addScaledVector(f, 1.4), hits = new Set(); let dist = 0, next = 0, flip = 1;
  SND.slam(0.8); shake(0.45); flash(pos.x, p.y + 0.5, pos.z, 2, 14, 0.4); ring(pos.x, p.y + 0.1, pos.z, { c: 0xc88040, k: 0xfff0d0, r0: 0.3, r1: 3, dur: 0.35, wr: 0.4, a: 0.9 });
  addFx({ dur: 1.0, up: (dt) => {
    const step = 24 * dt; if (dist > 22) return false; if (W.rayHit(pos.x, p.y + 0.6, pos.z, f.x, 0, f.z, step + 0.4, true) < step + 0.4) { for (let i = 0; i < 4; i++) spike(pos.x + rnd(-0.8, 0.8), pos.z + rnd(-0.8, 0.8), rnd(1.2, 2.2), rnd(0.6, 1), 0, 1.4); return false; }
    pos.addScaledVector(f, step); dist += step;
    while (next <= dist) { const s = flip * rnd(0.2, 1.0); flip = -flip; spike(pos.x + side.x * s, pos.z + side.z * s, rnd(1.3, 2.6) * (1 - next / 40), rnd(0.65, 1.1), 0, 1.5); puffs('岩', pos.x, gyAt(pos.x, pos.z) + 0.3, pos.z, 0.8, { n: 1, r: 0.4 }); next += 1.3; }
    herd(a => { const dx = a.x - pos.x, dz = a.z - pos.z, al = dx * f.x + dz * f.z; return al < 1 && al > -step - 1 && Math.abs(dx * side.x + dz * side.z) < 2.5; }, f.x, f.z, 6);
    for (const n of G.npcs) { if (n.hp <= 0 || n.removed || hits.has(n)) continue; const dx = n.x - pos.x, dz = n.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > 1 || al < -step - 1 || Math.abs(lt) > 2.2 + npcR(n)) continue; hits.add(n); hurtN(n, BX.D, f.x * 0.3, f.z * 0.3, { el: '岩', toss: 1, lift: 7 }); }
    for (const v of G.vehicles) { if (v.dead || hits.has(v)) continue; const dx = v.x - pos.x, dz = v.z - pos.z, al = dx * f.x + dz * f.z, lt = dx * side.x + dz * side.z; if (al > v.spec.r || al < -v.spec.r - step || Math.abs(lt) > 2.2 + v.spec.r * 0.6) continue; hits.add(v); hurtV(v, BX.D, v.x - f.x * 0.5, v.z - f.z * 0.5, { k: 0.9 }); }
  } });
  E.panic(pos.x, pos.z, 45, null, 'gun');
}
function spikeRing(m) { // 岩牙陣：刀插進地面，一圈一圈的岩牙往外冒
  const p = P(), f = fwd(), cx = p.x + f.x * 0.7, cz = p.z + f.z * 0.7;
  SND.slam(0.9); shake(0.5); flash(cx, p.y + 0.4, cz, 2.2, 14, 0.45);
  [2.2, 3.6, 5.0, 6.4].forEach((r, i) => { const n = Math.round(r * 3.2); for (let k = 0; k < n; k++) { const a = k / n * TW + rnd(-0.12, 0.12) + i; spike(cx + Math.cos(a) * r, cz + Math.sin(a) * r, rnd(1.4, 2.6) * (1 - i * 0.12), rnd(0.6, 1.0), i * 0.07, 1.6 - i * 0.1); } });
  for (let i = 0; i < 24; i++) { const a = rnd(0, TW), r = rnd(1, 6.5); puffs('岩', cx + Math.cos(a) * r, p.y + 0.3, cz + Math.sin(a) * r, 0.6, { n: 1, r: 0.3 }); }
  ring(cx, p.y + 0.1, cz, { c: 0xc88040, k: 0xfff0d0, r0: 0.5, r1: 7.5, dur: 0.45, wr: 0.25, a: 1 });
  area(cx, p.y + 0.8, cz, 7.5, { el: '岩', toss: 0.9, lift: 6 });
}
function crater(m) { // 崩山墜：從空中砸下來，地面炸出大坑，一圈大岩石，所有東西被震飛
  const p = P(), cx = p.x, cz = p.z, gy = gyAt(cx, cz, p.y + 1);
  SND.slam(1.2); setTimeout(() => SND.slam(0.6), 120); shake(1.0); flash(cx, gy + 1, cz, 4, 26, 0.6);
  [3.2, 5.2, 7.4, 9.2].forEach((r, i) => { const n = Math.round(r * 2.6); for (let k = 0; k < n; k++) { const a = k / n * TW + rnd(-0.15, 0.15); spike(cx + Math.cos(a) * r, cz + Math.sin(a) * r, rnd(1.8, 3.4) * (1 - i * 0.15), rnd(0.9, 1.5) * (1 - i * 0.1), i * 0.05, 2.0); } });
  const V = VF(); if (V) { if (V.debris) for (let i = 0; i < 18; i++) V.debris(cx + rnd(-1.5, 1.5), gy + 0.5, cz + rnd(-1.5, 1.5), 1.3, false, 'rock'); if (V.decal) { V.decal('scorch', cx, gy, cz, { size: 7, life: 60, alpha: 0.7 }); V.decal('ring', cx, gy, cz, { size: 9, life: 40, alpha: 0.5 }); } }
  for (let i = 0; i < 40; i++) { const a = rnd(0, TW), r = rnd(0.5, 9); puffs('岩', cx + Math.cos(a) * r, gy + rnd(0.2, 1.5), cz + Math.sin(a) * r, 0.6, { n: 1, r: 0.3 }); }
  ring(cx, gy + 0.12, cz, { c: 0xd08040, k: 0xfff0d0, r0: 0.6, r1: 11, dur: 0.6, wr: 0.22, a: 1.2 }); ring(cx, gy + 0.17, cz, { c: 0xa07050, k: 0xffe8c8, r0: 0.4, r1: 7, dur: 0.45, wr: 0.45, a: 0.7 });
  area(cx, gy + 0.8, cz, 10, { el: '岩', toss: 1.2, lift: 7 });
}
function flameLand(m) { flameSlam(m); }
function vanish(m) { // 朧影：化成霧消失，出現在最近的敵人背後
  const p = P(), f = fwd(); let tgt = null, bd = 16;
  for (const n of G.npcs) { if (n.hp <= 0 || n.removed || n.type === 'giver' || n.realNpc || spare(n)) continue; const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d > bd || d < 1) continue; if ((dx * f.x + dz * f.z) / d < 0.2) continue; if (W.segHit(p.x, p.z, n.x, n.z)) continue; bd = d; tgt = n; }
  for (let i = 0; i < 14; i++) puffs('霞', p.x, p.y + rnd(0.2, 1.8), p.z, 0.8, { n: 1, r: 0.5 });
  let x, z; if (tgt) { const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz); x = tgt.x + dx / d * 1.3; z = tgt.z + dz / d * 1.3; S.yaw = Math.atan2(-dx, -dz); }
  else { const wd = W.rayHit(p.x, p.y + 1, p.z, f.x, 0, f.z, 9, true), d = Math.max(0, Math.min(8, wd - 0.6)); x = p.x + f.x * d; z = p.z + f.z * d; }
  if (W.rayHit(p.x, p.y + 1, p.z, x - p.x, 0, z - p.z, 1, true) < 1) { const d = Math.hypot(x - p.x, z - p.z); x = p.x + (x - p.x) * 0.5; z = p.z + (z - p.z) * 0.5; void d; }
  m.tele = { x0: p.x, z0: p.z, x1: x, z1: z, tgt }; m.hide = 0.16; SND.qi('霞', 0.9);
  for (let i = 0; i < 10; i++) { const t = i / 9; puffs('霞', lerp(p.x, x, t), p.y + rnd(0.3, 1.6), lerp(p.z, z, t), 0.5, { n: 1, r: 0.3 }); }
}
function shadowCut(m) {
  const p = P(), f = fwd(), cx = p.x + f.x * 1.2, cz = p.z + f.z * 1.2, hits = new Set();
  if (m.tele && m.tele.tgt && m.tele.tgt.hp > 0) { const n = m.tele.tgt; hits.add(n); hurtN(n, BX.D, n.x - p.x, n.z - p.z, { el: '霞', toss: 1 }); }
  for (const n of G.npcs) { if (hits.has(n) || n.hp <= 0 || n.removed) continue; if (Math.hypot(n.x - cx, n.z - cz) > 2.8 + npcR(n)) continue; hits.add(n); hurtN(n, BX.D, n.x - p.x, n.z - p.z, { el: '霞', toss: 1 }); }
  for (const v of G.vehicles) { if (v.dead) continue; if (Math.max(0, Math.hypot(v.x - cx, v.z - cz) - v.spec.r * 0.7) > 2.8) continue; hurtV(v, BX.D, p.x, p.z, { k: 0.8 }); }
  launch({ d: m.d, n: m.def.segs[1].arc.n, R: 2.3, span: 140, w: 0.26, h: 0.22, speed: 30, range: 22 }); SND.qi('霞', 1, true);
  for (let i = 0; i < 12; i++) puffs('霞', cx, p.y + rnd(0.3, 1.8), cz, 0.6, { n: 1, r: 1.2 });
}
function mistDome(m) { // 霞月千斬：霧的圓頂罩住周圍，裡面一道道刀光，最後升起一彎月
  const p = P(), cx = p.x, cz = p.z, gy = p.y, R = 8.5, uni = { uC: { value: new THREE.Color(0x8c7de0) }, uA: { value: 0 }, uT: { value: 0 } }, mat = shaderMat(DOME_FS, DOME_VS, uni, false), mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16, 0, TW, 0, PI / 2), mat);
  mesh.ownGeo = true; mesh.position.set(cx, gy, cz); mesh.frustumCulled = false; mesh.renderOrder = 9; let acc = 0; const hits = new Set();
  dim(0.55, 1.2, '霞'); SND.qi('霞', 1.2, true); E.panic(cx, cz, 50, null, 'gun');
  addFx({ mesh, dur: 1.6, up: (dt, k) => { const r = R * easeOut(sat(k / 0.18)); mesh.scale.set(r, r * 0.62, r); uni.uA.value = sat(k / 0.1) * (1 - smooth(0.8, 1, k)) * 0.42; uni.uT.value += dt;
    for (let i = 0; i < 2; i++) puffs('霞', cx + rnd(-r, r) * 0.7, gy + rnd(0.2, 3), cz + rnd(-r, r) * 0.7, 0.5, { n: 1, r: 0.3 });
    acc += dt; while (acc > 0.05 && k < 0.78) { acc -= 0.065; const a = rnd(0, TW), rr = rnd(0, r * 0.7), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, y = gy + rnd(0.4, 2.6), mm = brushMat('霞'), me = new THREE.Mesh(slashGeo(1.7, 120, 0.8, '霞'), mm), s0 = rnd(0.9, 1.7);
      me.position.set(x, y, z); me.rotation.set(rnd(0, TW), rnd(0, TW), rnd(0, TW)); me.frustumCulled = false; me.renderOrder = 10; addFx({ mesh: me, dur: 0.34, up: (d2, kk) => { mm.uniforms.uG.value = 0.3 + kk * 5; mm.uniforms.uD.value = kk < 0.35 ? -0.1 : -0.1 + 1.3 * (kk - 0.35) / 0.65; me.scale.setScalar(s0 * (0.85 + kk * 0.3)); } }); if (Math.random() < 0.5) shards('霞', x, y, z, 2, { r: 0.3, pow: 0.7 }); if (Math.random() < 0.3) SND.swing(0.25); }
    if (k > 0.76 && !m.domeHit) { m.domeHit = true; area(cx, gy + 1, cz, R, { el: '霞', toss: 0.8, lift: 3.5, hits }); }
  } });
}
function moonRise(m) {
  const p = P(), f = fwd(), mm = brushMat('霞', { c: 0xb090ff }), me = new THREE.Mesh(slashGeo(4.2, 150, 2.6), mm), pos = new V3(p.x, p.y + 3, p.z).addScaledVector(f, 3);
  me.position.copy(pos); me.quaternion.setFromRotationMatrix(_m4.makeBasis(new V3(0, 1, 0), f.clone(), new V3(f.z, 0, -f.x))); /* 月牙立在前方、正對著玩家 */ me.frustumCulled = false; me.renderOrder = 10;
  flash(pos.x, pos.y, pos.z, 2.5, 24, 0.7); SND.qi('霞', 1.4, true); shake(0.3);
  addFx({ mesh: me, dur: 1.3, up: (dt, k) => { me.position.y = pos.y + k * 2.5; mm.uniforms.uG.value = 0.3 + k * 7; mm.uniforms.uD.value = k < 0.4 ? -0.1 : -0.1 + 1.3 * (k - 0.4) / 0.6; } }); shards('霞', pos.x, pos.y, pos.z, 24, { r: 2 }); dim(0.5, 0.5, '霞');
}

/* ---------- 連段的狀態機 ---------- */
/* 被殭屍、觸手抓住時，攻擊鍵是掙扎（undead.js），不揮刀：不然掙扎和揮刀兩個姿勢會打架 */
function held() { return !!(G.undead && G.undead.hold); }
BX.press = function () {
  const p = P(), wd = WEAPONS[p.cur]; if (!wd || !wd.blade || held()) return;
  if (S.mv) { if (S.mv.t > 0.04) S.queued = true; return; }
  start(G.t - S.lastEnd < 0.8 ? S.chain : 0);
};
function start(i) {
  const p = P(), d = WEAPONS[p.cur].blade, list = movesOf(d), def = list[i];
  const from = curPose();
  S.id = p.cur; S.yaw = G.cam ? G.cam.yaw : p.yaw; if (G.prey && G.prey.blade) S.yaw = G.prey.blade(S.yaw); /* 附近有怪物：先砍牠（prey.js） */ p.yaw = S.yaw; S.queued = false; S.lx = p.x; S.lz = p.z; S.rec = 0;
  const m = S.mv = { def, d, i, t: 0, dur: def.dur, fired: new Set(), from, ends: null };
  p.atkT = def.dur; p.atkDur = def.dur; p.atkKind = 'blade'; p.lastAtk = G.t;
  if (def.form) { dim(0.3 + 0.07 * def.form, def.dur * 0.7, d.el); banner(d, def.form, def.name); BX.stats.forms[def.name] = (BX.stats.forms[def.name] || 0) + 1; E.panic(p.x, p.z, 30, null, 'gun'); }
  else E.panic(p.x, p.z, 12);
  BX.stats.moves++; BX.log.push({ t: G.t, i, name: def.name, id: d.id }); if (BX.log.length > 40) BX.log.shift();
  SND.swing(1, !!def.form); pips(i + 1, d);
  if (def.leap) m.leap = { state: 0 };
  return m;
}
BX.start = start;
function cancel() { if (!S.mv) return; S.recFrom = curPose(); S.rec = 0.25; S.mv = null; S.chain = 0; S.queued = false; const p = P(); p.atkT = 0; if (BX.hidden) { BX.hidden = false; showBody(true); } }
BX.cancel = cancel;
function showBody(on) { const p = P(), inst = p.h && p.h.sk; if (inst && inst.root) inst.root.visible = on; }
function stepMove(dt) {
  const m = S.mv, p = P(), def = m.def; m.t += dt;
  // 跳起來砸地（炎爆落、崩山墜）：起跳 → 空中 → 落地那一刻砸下去，時間照實際落地
  if (def.leap) { const L = def.leap, lp = m.leap;
    if (lp.state === 0 && m.t >= L.at * def.dur) { lp.state = 1; lp.t0 = m.t; p.vy = L.vy; p.jumpT = 0; const f = fwd(), wd = W.rayHit(p.x, p.y + 1, p.z, f.x, 0, f.z, L.drift + 0.6, true); lp.dx = f.x * Math.max(0, Math.min(L.drift, wd - 0.6)); lp.dz = f.z * Math.max(0, Math.min(L.drift, wd - 0.6)); lp.x0 = p.x; lp.z0 = p.z; SND.swing(0.8, true); dim(0.5, 1.05, m.d.el); ring(p.x, p.y + 0.08, p.z, { r0: 0.4, r1: 3.4, dur: 0.45, wr: 0.34, a: 1 }); { const el = m.d.el, f2 = fwd(), sd = new V3(f2.z, 0, -f2.x), qv = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 1, 0), sd.clone().negate(), f2)); stayFx(slashGeo(3.4, 100, 0.9, el), el, new V3(p.x, p.y + 2.5, p.z).addScaledVector(sd, 0.75), qv, { dur: 0.7, hold: 0.28 }); shards(el, p.x, p.y + 0.5, p.z, 14, { r: 1.2, pow: 1.1 }); } }
    if (lp.state === 1) { const air = m.t - lp.t0, T = 2 * L.vy / 17; p.x = lp.x0 + lp.dx * sat(air / T); p.z = lp.z0 + lp.dz * sat(air / T); S.lx = p.x; S.lz = p.z;
      lp.sw = (lp.sw || 0) - dt; if (lp.sw <= 0) { lp.sw = 0.1; lp.sn = (lp.sn || 0) + 1; const el = m.d.el, up = p.vy > 0, qa = new Q4().setFromEuler(new THREE.Euler(up ? -0.42 : 0.5, S.yaw + lp.sn * 2.3, (lp.sn % 2 ? 0.3 : -0.3), 'YXZ')); stayFx(slashGeo(up ? 1.5 : 2.1, 170, up ? 0.6 : 0.8, el), el, new V3(p.x, p.y + (up ? 0.5 : 1.7), p.z), qa, { dur: 0.46, hold: 0.14 }); shards(el, p.x, p.y + 0.4, p.z, 4, { r: 1.1, pow: 0.6 }); }
      if (m.d.el === '炎' && Math.random() < 0.5) puffs('炎', p.x, p.y + 0.3, p.z, 0.5, { n: 1, r: 0.3 });
      if ((air > 0.25 && p.jumpT === undefined && p.vy <= 0) || air > T + 0.6) { lp.state = 2; lp.t1 = m.t; m.dur = m.t + 0.62; p.atkDur = m.dur; L.onLand(m); } }
  }
  const u = Math.min(1, m.t / m.dur);
  for (let k = 0; k < (def.ev || []).length; k++) { const e = def.ev[k]; if (!m.fired.has(k) && u >= e.u) { m.fired.add(k); try { e.fn(m); } catch (er) { report(er); } } }
  // 衝刺、瞬移：位置跟著走（撞牆的位置在出招時算好了）
  if (m.dash) { const q = m.dash; q.t += dt; const k = sat(q.t / q.dur); p.x = lerp(q.x0, q.x1, k); p.z = lerp(q.z0, q.z1, k); S.lx = p.x; S.lz = p.z; if (k >= 1) { m.dash = null; W.collide(p, 0.4); S.lx = p.x; S.lz = p.z; } }
  if (m.tele) { if (m.hide > 0) { m.hide -= dt; if (!BX.hidden) { BX.hidden = true; showBody(false); } if (m.hide <= 0) { p.x = m.tele.x1; p.z = m.tele.z1; W.collide(p, 0.4); S.lx = p.x; S.lz = p.z; BX.hidden = false; showBody(true); for (let i = 0; i < 10; i++) puffs('霞', p.x, p.y + rnd(0.2, 1.8), p.z, 0.8, { n: 1, r: 0.5 }); } } }
  if (def.lock && !(def.leap && m.leap.state === 1)) { p.x = S.lx; p.z = S.lz; p.vx = p.vz = 0; }
  const spin = def.spin ? def.spin.turns * TW * smooth(def.spin.u0, def.spin.u1, u) : 0; p.yaw = S.yaw + spin; m.spinA = spin;
  p.atkT = Math.max(0.001, m.dur - m.t); p.atkDur = m.dur;
  const can = S.queued && u >= def.cancel && !(def.leap && m.leap.state < 2);
  if (can || m.t >= m.dur) {
    const end = curPose(); S.lastEnd = G.t; S.mv = null; S.recFrom = end; S.rec = 0.3; /* 下一招從這一招的收尾姿勢接過去 */
    if (can && m.i < 4) { S.chain = m.i + 1; start(S.chain); }
    else { S.chain = m.i >= 4 ? 0 : m.i + 1; p.atkT = 0; if (can && m.i >= 4) { S.chain = 0; start(0); } }
  }
}
function curPose() {
  const m = S.mv;
  if (m) { if (m.def.leap) return leapPose(m); return evalMove(m, Math.min(1, m.t / m.dur)); }
  if (S.rec > 0 && S.recFrom) return blendPose(S.recFrom, ready(), easeOut(1 - S.rec / 0.3));
  const r = ready(), br = Math.sin(G.t * 1.6) * 0.008; r.H.y += br; r.D.applyAxisAngle(new V3(1, 0, 0), -br * 0.6); return orth(r);
}
BX.curPose = curPose;
function leapPose(m) { // 跳躍招式：舉刀 → 空中舉在頭上（縮腿）→ 落地砸下去
  const L = m.def.leap, lp = m.leap, raise = mkPose([0, 0.16, 0.06], L.raise, new V3(0, 0.3, 1), { lean: -0.12, low: 0.18, lunge: 0.6 });
  if (lp.state === 0) { const k = sat(m.t / Math.max(0.05, L.at * m.def.dur)); const pr = mkPose(raise.H, raise.D, raise.Ed, Object.assign({}, raise, { low: 0.3 })); return blendPose(m.from, pr, easeOut(k)); }
  if (lp.state === 1) { const r = mkPose(raise.H, raise.D, raise.Ed, Object.assign({}, raise, { air: 1, low: 0 })); return r; }
  const s = m.ss || (m.ss = arc({ D0: L.raise, D1: L.slam, rH: 0.33, C: H0(0, -0.14, 0.12), lean0: -0.1, lean1: 0.5, low: 0.35, lowEnd: 0.2, lunge: 1.2 }));
  const k = sat((m.t - lp.t1) / 0.13); return arcAt(s, quad(k));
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
  const a = (0.05 + 0.5 * night) * (0.65 + 0.35 * Math.min(1.6, BX.glow)) * (1 - sat((hgt - 0.6) / 1.6) * 0.6);
  o.visible = a > 0.01; o.position.set(_gv.x, gy + 0.03, _gv.z); const sc = 3.2 + hgt * 0.8 + BX.glow * 0.8; o.scale.set(sc, sc, 1); o.material.uniforms.uC.value.copy(am.uniforms.uC.value); o.material.uniforms.uA.value = a;
}
/* ---------- 每格（在人物更新之前：連段、劍氣、範圍招式都在這裡結算） ---------- */
function warmUp() { const u = () => ({ uC: { value: new THREE.Color() }, uA: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } }); keep(glowMat(0xffffff, 0xffffff)); keep(shaderMat(WAVE_FS, VS, u(), false)); keep(Object.assign(shaderMat(WALL_FS, VS, u(), false), { side: THREE.DoubleSide })); keep(Object.assign(shaderMat(RINGW_FS, VS, u(), false), { side: THREE.DoubleSide })); keep(Object.assign(shaderMat(TORN2_FS, TORN_VS, u(), false), { side: THREE.DoubleSide })); keep(shaderMat(DOME_FS, DOME_VS, u(), false)); keep(brushMat('水')); keep(boltMat({})); dimMesh(); keep(DM.mesh.material); if (!SHD.mesh) shardInit(); keep(shaderMat(TWIST_FS, TWIST_VS, Object.assign(u(), { uK: { value: new THREE.Color() }, uN: { value: new THREE.Color() }, uD: { value: 0 } }), false)); loadBrush(); }
function preTick(dt) {
  const p = P(); if (!p) return; const wd = WEAPONS[p.cur], blade = wd && wd.blade;
  if (S.mv && (!blade || p.cur !== S.id || p.veh || p.dead || p.downT > 0 || G.busy || p.skip || held())) cancel();
  if (blade && !BX.warm) { BX.warm = 1; try { warmUp(); } catch (e) { report(e); } } /* 第一次拿刀：先把特效的畫面程式準備好，第一刀才不會頓 */
  if (S.mv) stepMove(dt); else if (S.rec > 0) S.rec -= dt;
  if (blade && !BX.hinted[p.cur] && !G.busy) { BX.hinted[p.cur] = 1; { const tc = G.touch && G.touch.on; UI.sub('每一刀都有劍氣；' + (tc ? '連點攻擊鈕' : '連按攻擊鍵') + '，第 3、4、5 下放招式', 5); /* 一行放得完：兩行會疊到上面的「[E] …」提示 */ } }
  const still = (p.speed || 0) < 0.8 && !p.veh;
  BX.readyT = blade && still ? BX.readyT + dt : 0;
  const two = !!blade && (!!S.mv || S.rec > 0 || BX.readyT > 0.22);
  BX.tpW += ((two ? 1 : 0) - BX.tpW) * (1 - Math.exp(-dt * (two ? 16 : 7)));
  BX.pose = blade ? curPose() : null; BX.u = S.mv ? Math.min(1, S.mv.t / S.mv.dur) : 0;
  stepQi(dt); stepFx(dt); stepSpikes(dt); stepDim(dt); stepShards(dt);
  // 刀身發光：平常微微亮，基本斬亮一點，招式最亮（第一、第三人稱同一個材質）
  const m = S.mv, tg = !blade ? 0.1 : m ? (m.def.form ? 0.9 + 0.6 * Math.sin(m.t * 18) * 0.5 + (m.def.form === 3 ? 0.5 : 0) : 0.45) : 0.12;
  BX.glow += (tg - BX.glow) * (1 - Math.exp(-dt * 9));
  try { groundGlow(p, blade); } catch (e) { report(e); } if (blade) { const mt = BL.mat(p.cur); if (mt) mt.blade.emissiveIntensity = BX.glow; const am = BL.auraMat && BL.auraMat(p.cur); if (am) { am.uniforms.uT.value = G.t; am.uniforms.uI.value = 0.5 + 0.75 * Math.min(1.4, BX.glow); } } /* 刀刃上的劍氣：平常微微燒、揮刀變旺、放招最旺 */
}
BX.preTick = preTick;
{ const baseUpd = E.update; E.update = function (dt) { try { preTick(dt); } catch (e) { report(e); } return baseUpd.apply(this, arguments); }; }

/* ---------- 第三人稱：身體（扭轉、前傾、跨步）跟著刀 ---------- */
const BPV = new Array(22).fill(0); let bpOn = false;
function bodyOn() { const p = P(), wd = WEAPONS[p.cur]; return !!(wd && wd.blade && BX.pose && BX.tpW > 0.02 && !p.veh && !p.dead && !p.swim); }
{ const basePose = E.pose;
  E.pose = function (h, o) {
    const p = P(), me = p && h === p.h && o && !o.dead && !o.sit && !p.sit && !p.act && !p.vault && !p.climb && !p.pray && !p.skip && bodyOn();
    if (me) { o = Object.assign({}, o, { attack: 0.5, kind: 'blade', guard: 0 }); if (S.mv && S.mv.def.lock) { o.amp = 0; o.spd = 0; } }
    const r = basePose.call(this, h, o);
    if (me) { try { bodyOverride(h); } catch (e) { report(e); } } else if (p && h === p.h) bpOn = false;
    return r;
  }; }
function bodyOverride(h) {
  const b = BX.pose, pv = h.pv, w = BX.tpW; if (!pv) return;
  if (!bpOn) { for (let i = 0; i < 22; i++) BPV[i] = pv[i]; bpOn = true; }
  const T = pv.slice(), l = b.lunge, low = b.low;
  T[0] = b.lean; T[1] = b.tw; T[2] = b.side; T[3] = -low * 0.55;
  T[12] = 0.16 + 0.24 * l; T[13] = -0.28 - 0.34 * l; T[14] = 0.24 + 0.18 * l + low * 1.3; T[15] = 0.16 + 0.32 * l + low * 1.5; T[16] = 0.08; T[17] = -0.08; T[18] = 0.03 * l;
  if (b.air > 0) { T[12] = lerp(T[12], -0.95, b.air); T[13] = lerp(T[13], -1.15, b.air); T[14] = lerp(T[14], 1.55, b.air); T[15] = lerp(T[15], 1.35, b.air); }
  T[19] = -b.tw * 0.85 + (b.look || 0); T[20] = 0.04 - b.lean * 0.5; T[21] = -b.side * 0.5;
  const k = S.mv ? 0.55 : 0.3;
  for (const i of [0, 1, 2, 3, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]) { BPV[i] += (T[i] - BPV[i]) * k; pv[i] = lerp(pv[i], BPV[i], w); }
  h.pvx = [b.tw * 0.5 * w, 0, 0, 0, 0]; h.fikOn = false;
}

/* ---------- 第三人稱：雙手握刀（右手 IK 到柄上、刀跟著右手、左手 IK 到柄尾） ---------- */
const _q1 = new Q4(), _q2 = new Q4(), _v1 = new V3(), _v2 = new V3(), _mat = new THREE.Matrix4(), _rk = [new Q4(), new Q4(), new Q4()];
function smOf(inst) { const RI = _mat.copy(inst.root.matrixWorld).invert(), a = inst.bones.armL.getWorldPosition(_v1).applyMatrix4(RI), b = inst.bones.armR.getWorldPosition(_v2).applyMatrix4(RI); return new V3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); }
function swordMatrix(pose, sm, out) { // 刀在角色座標的矩陣：+y＝刀尖、-z＝刀刃；兩手中間（柄 y=-0.125）放在 H
  const D = pose.D, Z = pose.Ed.clone().negate(), X = new V3().crossVectors(D, Z), H = sm.clone().add(pose.H); out.makeBasis(X, D, Z); out.setPosition(H.x + D.x * 0.125, H.y + D.y * 0.125, H.z + D.z * 0.125); return out;
}
BX.swordMatrix = swordMatrix;
function solveBlend(o, tg, pole, w) { const IK = FPV.ik; _rk[0].copy(o.up.quaternion); _rk[1].copy(o.fore.quaternion); _rk[2].copy(o.hand.quaternion); IK.solveArm(o, tg.wrist, tg.q, pole);
  if (w < 0.999) { o.up.quaternion.copy(_rk[0].slerp(o.up.quaternion, w)); o.fore.quaternion.copy(_rk[1].slerp(o.fore.quaternion, w)); o.hand.quaternion.copy(_rk[2].slerp(o.hand.quaternion, w)); o.up.updateMatrixWorld(true); } }
function placeSword(inst, gp) { const hb = inst.bones.handR, rq = inst.root.getWorldQuaternion(_q1); hb.updateWorldMatrix(true, true); const hp = hb.getWorldPosition(_v1); inst.root.worldToLocal(hp); const hq = rq.clone().invert().multiply(hb.getWorldQuaternion(_q2)); inst.tpGun.position.copy(gp.p).applyQuaternion(hq).add(hp); inst.tpGun.quaternion.copy(hq).multiply(gp.q); }
const TRAIL_D = dv(-12, -52);
function holdBlade(h, inst, id) {
  const IK = FPV.ik; if (!IK || !inst.tpGun || !inst.bones.armL) return;
  const gp = IK.gunInHand(inst.av, id); if (!gp) return;
  inst.root.updateWorldMatrix(true, false); const RQ = inst.root.getWorldQuaternion(new Q4()), w = BX.tpW, hb = inst.bones.handR;
  // 一手拿（走路、跑步）：刀尖朝後下方，刀刃朝下
  if (w < 0.999) { const D = TRAIL_D.clone().normalize(), Ed = new V3(0, -1, 0).addScaledVector(D, D.y).normalize(), Z = Ed.clone().negate(), X = new V3().crossVectors(D, Z), qW = new Q4().setFromRotationMatrix(_mat.makeBasis(X, D, Z)), want = qW.multiply(gp.qh);
    hb.parent.updateWorldMatrix(true, false); hb.parent.getWorldQuaternion(_q2); hb.quaternion.copy(_q2.clone().invert().multiply(RQ).multiply(want)); hb.updateMatrixWorld(true); }
  if (w > 0.001 && BX.pose) {
    const oR = IK.arm(inst, 'R'), oL = IK.arm(inst, 'L'), sm = smOf(inst), M = swordMatrix(BX.pose, sm, new THREE.Matrix4()), Mw = new THREE.Matrix4().multiplyMatrices(inst.root.matrixWorld, M);
    const spec = FPV.GRIPS[id], tR = IK.handTarget(oR, spec.R, Mw); solveBlend(oR, tR, new V3(-0.55, -1, -0.1).normalize().applyQuaternion(RQ), w);
    placeSword(inst, gp); inst.tpGun.updateMatrixWorld(true);
    const tL = IK.handTarget(oL, spec.L, inst.tpGun.matrixWorld); solveBlend(oL, tL, new V3(0.55, -1, -0.1).normalize().applyQuaternion(RQ), w);
    if (w > 0.4) { const rk = (inst.av.rig || inst.av.name) + '|' + id, fc = IK.FIT[rk], fl = (fc && fc.L) || IK.TPF.fist; for (let i = 1; i < 5; i++) { const v = fl.f[i - 1]; if (v) for (let k = 0; k < 3; k++) IK.flex(oL, i, k, v[k]); } if (fl.t) { oL.f[0][0].quaternion.copy(oL.q0.get(oL.f[0][0])).multiply(_q1.setFromEuler(new THREE.Euler(fl.t[0], fl.t[1], fl.t[2]))); IK.flex(oL, 0, 1, fl.t[3]); IK.flex(oL, 0, 2, fl.t[4]); } }
  } else placeSword(inst, gp);
}
{ const baseHold = FPV.tpHold;
  FPV.tpHold = function (h, inst, aimW) {
    const r = baseHold.call(this, h, inst, aimW), id = h.heldId, p = P();
    if (r && id && WEAPONS[id] && WEAPONS[id].blade && p && h === p.h) { try { BL.wearAura(inst.tpGun, id); BX.tpBlade = inst.tpGun; holdBlade(h, inst, id); } catch (e) { report(e); } } /* 刀刃上燒著的劍氣（blades.js） */
    return r;
  }; }

/* ---------- 刀光（揮刀時刀身掃過的光帶；第三人稱在世界裡，第一人稱在手的小場景裡） ---------- */
const TRAIL_FS = 'uniform sampler2D tS; uniform vec3 uC; uniform vec3 uK; uniform vec3 uN; varying float vA; varying vec2 vUv; void main(){ vec3 s = texture2D(tS, vec2(0.12 + vUv.x * 0.76, 0.1 + vUv.y * 0.87)).rgb; float cut = smoothstep(0.0, 0.55, vA + s.g * 0.5 - 0.35), y = vUv.y, body = s.g * cut, core = max(s.r, smoothstep(0.9, 1.0, y) * 0.8) * cut, ik = s.b * 0.8 * cut * (1.0 - core); vec3 col = mix(uC * (0.4 + 0.6 * y), uK, clamp(core * 1.1, 0.0, 1.0)); col = mix(col, uN, ik); float a = clamp(max(body * (0.25 + 0.75 * y), ik), 0.0, 1.0) * clamp(vA * 2.2, 0.0, 1.0); gl_FragColor = vec4(col * a + uC * y * y * vA * 0.25, a); }';
const TRAIL_VS = 'attribute float aA; varying float vA; varying vec2 vUv; void main(){ vA = aA; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
function mkTrail(N) {
  const pos = new Float32Array(N * 6), al = new Float32Array(N * 2), uv = new Float32Array(N * 4), idx = [];
  for (let i = 0; i < N; i++) { uv[i * 4] = i / (N - 1); uv[i * 4 + 1] = 0; uv[i * 4 + 2] = i / (N - 1); uv[i * 4 + 3] = 1; }
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: { tS: TS, uC: { value: new THREE.Color() }, uK: { value: new THREE.Color() }, uN: { value: new THREE.Color() } }, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false; return { mesh, N, pos, al };
}
const TR = { tp: null, fp: null };
function trailSamples(map) { // 最近 0.11 秒刀身的位置（照招式曲線算，不受畫面更新快慢影響）
  const m = S.mv; if (!m || m.def.leap && m.leap.state === 1) return null; const N = 20, out = [], span = 0.15 / m.dur, u = Math.min(1, m.t / m.dur);
  for (let i = 0; i < N; i++) { const uu = Math.max(0, u - span * i / (N - 1)), pz = m.def.leap ? curPose() : evalMove(m, uu), pz2 = m.def.leap ? pz : evalMove(m, Math.max(0, uu - 0.01)), sp = pz.D.angleTo(pz2.D) / (0.01 * m.dur);
    const spin = m.def.spin ? m.def.spin.turns * TW * smooth(m.def.spin.u0, m.def.spin.u1, uu) - (m.spinA || 0) : 0;
    out.push({ pose: pz, a: Math.pow(1 - i / (N - 1), 1.4) * sat((sp - 3) / 9), spin }); }
  return smoothTrail(out, TRN);
}
/* 揮得最快的那一小段取樣太稀，弧線會變成折線：照「轉了多少角度」重新平均分點，中間的點沿著圓弧補 */
const TRN = 52, _tq = new Q4(), _tI = new Q4();
function smoothTrail(src, M) {
  const L = [0], K = src.length; for (let i = 1; i < K; i++) L.push(L[i - 1] + src[i].pose.D.angleTo(src[i - 1].pose.D) + Math.abs(src[i].spin - src[i - 1].spin) + 0.012); const all = L[K - 1], out = []; let j = 0;
  for (let i = 0; i < M; i++) { const w = all * i / (M - 1); while (j < K - 2 && L[j + 1] < w) j++; const A = src[j], B = src[j + 1], t = sat((w - L[j]) / Math.max(1e-5, L[j + 1] - L[j])); _tq.setFromUnitVectors(_tA.copy(A.pose.D).normalize(), _tB.copy(B.pose.D).normalize()); _tI.identity().slerp(_tq, t);
    out.push({ pose: { H: A.pose.H.clone().lerp(B.pose.H, t), D: A.pose.D.clone().applyQuaternion(_tI) }, a: lerp(A.a, B.a, t), spin: lerp(A.spin, B.spin, t) }); }
  return out;
}
const _tA = new V3(), _tB = new V3();
const _pa = new V3(), _pb = new V3();
function drawTrail(T, sm, toWorld, d, mapFn, noSpin) {
  const smp = trailSamples(); if (!smp || BX.qi.some(q => q.life < 0.25)) { T.mesh.visible = false; return; }
  const st = STY[d.el]; RAW(T.mesh.material.uniforms.uC.value, st.c); RAW(T.mesh.material.uniforms.uK.value, st.k); RAW(T.mesh.material.uniforms.uN.value, st.n); let any = 0;
  for (let i = 0; i < T.N; i++) { const s = smp[Math.min(i, smp.length - 1)], pz = s.pose, H = mapFn(sm.clone().add(pz.H)), D = mapFn(pz.D.clone(), true);
    _pa.copy(H).addScaledVector(D, 0.125 + 0.05); _pb.copy(H).addScaledVector(D, 0.125 + BL.tipY + 0.02);
    if (s.spin && !noSpin) { _pa.applyAxisAngle(new V3(0, 1, 0), s.spin); _pb.applyAxisAngle(new V3(0, 1, 0), s.spin); }
    toWorld(_pa); toWorld(_pb); T.pos.set([_pa.x, _pa.y, _pa.z, _pb.x, _pb.y, _pb.z], i * 6); T.al[i * 2] = T.al[i * 2 + 1] = s.a * 0.95; any += s.a; }
  T.mesh.geometry.attributes.position.needsUpdate = true; T.mesh.geometry.attributes.aA.needsUpdate = true; T.mesh.visible = any > 0.05;
}
G.onTick.push(function () { // 第三人稱的刀光（角色位置這一格已經定了）
  const p = P(); if (!TR.tp) { TR.tp = mkTrail(TRN); G.scene.add(TR.tp.mesh); }
  const wd = WEAPONS[p.cur], inst = p.h && p.h.sk; if (!wd || !wd.blade || !S.mv || FPV.active() || !inst || !inst.bones.armL || p.veh) { TR.tp.mesh.visible = false; return; }
  inst.root.updateWorldMatrix(true, false); const RM = inst.root.matrixWorld.clone(), sm = smOf(inst);
  try { drawTrail(TR.tp, sm, v => v.applyMatrix4(RM), wd.blade, v => v); } catch (e) { report(e); }
});

/* ---------- 第一人稱：畫面裡的雙手握刀（同一條曲線，換到鏡頭座標；手的位置稍微抬高，才看得到刀） ---------- */
const toCam = (v, dir) => { v.x = -v.x; v.z = -v.z; return v; };
/* 第一人稱：架式時兩手在畫面右下（鏡頭座標，公尺），刀尖往左上斜斜指向前方、刀面轉一點朝向自己；揮刀的弧線整組跟著轉，手的移動縮小一點 */
/* 第一人稱：第三人稱的揮刀姿勢（以胸口為中心）搬到鏡頭前。前後壓扁（刀不會穿過鏡頭）、左右上下縮小一點，架式時兩手在畫面右下、刀尖往左上斜斜指向前方，刀面轉一點朝向自己 */
const FPM = BX.fpm = { c0: new V3(0, -0.17, 0.13), s: new V3(0.74, 0.8, 0.5), h: new V3(0.15, -0.17, -0.46), d1: new V3(-0.36, 0.76, -0.54), e1: new V3(0.92, 0.3, -0.2), near: 0.36, kh: 0.45, kd: 0.85 }; /* kh、kd：第一人稱手的移動只用 45%、刀的方向用 85%（手腕帶刀，手不會整隻伸到鏡頭前） */
const READY_H = new V3(-0.03, -0.37, 0.34); let FPQ = new Q4(), FPC = new V3(), FPROLL = 0;
const fpLin = v => { toCam(v); v.x *= FPM.s.x; v.y *= FPM.s.y; v.z *= FPM.s.z; return v.applyQuaternion(FPQ); };
const fpPt = v => fpLin(v.clone().sub(FPM.c0)).add(FPC), fpDir = v => fpLin(v.clone()).normalize(), fpEdge = (e, d) => { e.addScaledVector(d, -e.dot(d)).normalize(); return e.applyAxisAngle(d, FPROLL); };
const fpInit = BX.fpInit = () => { FPQ.identity(); const d0 = fpDir(READY_D.clone()), d1 = FPM.d1.clone().normalize(); FPQ.setFromUnitVectors(d0, d1);
  const e0 = fpDir(new V3(0, -Math.cos(31 * DEG), Math.sin(31 * DEG))), want = FPM.e1.clone(); want.addScaledVector(d1, -want.dot(d1)).normalize(); e0.addScaledVector(d1, -e0.dot(d1)).normalize();
  FPROLL = Math.atan2(new V3().crossVectors(e0, want).dot(d1), e0.dot(want)); FPC.set(0, 0, 0); const r = fpPt(READY_H); FPC.copy(FPM.h).sub(r); };
fpInit();
/* 刀身任何一點離鏡頭太近就整把往前推（揮到身後、轉身的招式也不會整片蓋住畫面） */
const fpKeep = (H, D) => { let dm = 9; for (let k = 0.12; k <= 0.86; k += 0.06) { const x = H.x + D.x * k, y = H.y + D.y * k, z = H.z + D.z * k; dm = Math.min(dm, Math.sqrt(x * x + y * y + z * z)); } let dh = 9; for (let k = -0.14; k <= 0.14; k += 0.035) { const x = H.x + D.x * k, y = H.y + D.y * k, z = H.z + D.z * k; dh = Math.min(dh, Math.sqrt(x * x + y * y + z * z)); } /* 兩隻手和柄頭也不可以貼到鏡頭上 */
  const need = Math.max(FPM.near - dm, 0.43 - dh); if (need > 0) H.z -= need; return H; };
/* 兩隻手都要搆得到：握的位置離肩膀超過手臂長度，就把整把刀往肩膀拉回來（不然手會脫離刀柄） */
const _sR = new V3(), _sL = new V3(), _gp = new V3();
const fpReach = (H, D, rig) => { const A = rig && rig.arms; if (!A || !A.R || !A.L || !A.R.up || !A.R.a) return H; A.R.up.getWorldPosition(_sR); A.L.up.getWorldPosition(_sL);
  for (let it = 0; it < 4; it++) for (const [sh, o, k] of [[_sR, A.R, 0.082], [_sL, A.L, -0.082]]) { const rc = (o.a + o.b) * 0.97 - 0.07; _gp.copy(H).addScaledVector(D, k).sub(sh); const d = _gp.length(); if (d > rc) H.addScaledVector(_gp, -(d - rc) / d); }
  return H; };
/* 第一人稱：揮完刀還要看得到刀身——刀的方向往左右最多約 41°、往下最多約 18°（舉過頭的不管），握刀的手不掉出畫面下緣 */
const fpAim = D => { const el = Math.asin(Math.max(-1, Math.min(1, D.y))), az = Math.atan2(D.x, -D.z), w = Math.max(0, Math.min(1, (1.05 - el) / 0.5)), A = 0.72;
  const a2 = az * (1 - w) + A * Math.tanh(az / A) * w, e2 = el < -0.17 ? -0.17 - 0.14 * Math.tanh((-0.17 - el) / 0.14) : el, c = Math.cos(e2);
  return new V3(Math.sin(a2) * c, Math.sin(e2), -Math.cos(a2) * c); };
const fpHand = (H, cam) => { const z = -H.z; if (!cam || z < 0.2) return H; const t = Math.tan(cam.fov * Math.PI / 360), a = cam.aspect || 1.6;
  H.y = Math.max(H.y, -0.8 * z * t); H.x = Math.max(-0.7 * z * t * a, Math.min(0.62 * z * t * a, H.x)); return H; };
BX.fpAim = fpAim; BX.fpHand = fpHand;
/* 手腕最多彎約 38°：招式要的刀角度會讓手腕折斷的話，刀繞著那隻手的手腕轉回來一點（刀讓手，不是手讓刀） */
const WLIM = 38 * DEG, _wq = new THREE.Quaternion(), _wa = new V3(), _wT = new THREE.Quaternion(), _wP = new V3(), _wB = new V3(), _wBq = new THREE.Quaternion(), _wk = new V3(), _wd = new V3(), _wS = new V3();
const _wI = new THREE.Quaternion();
/* 刀繞著刀柄中間轉；轉完兩隻手還要搆得到（整把往肩膀拉回來）；刀尖不可以轉向鏡頭；每格慢慢跟上，不會一下子甩過去 */
const fpWrist = (root, rig, F) => { const ik = FPV.ik, A = rig && rig.arms; F.on = false; if (!ik || !ik.bladeGrip || !A || !rig.spec || !rig.gun || !A.R || !A.R.up || !rig.spec.R || !rig.spec.L) return F;
  const sp = rig.spec; _wB.copy(root.position); _wBq.copy(root.quaternion); _wT.identity();
  root.updateMatrixWorld(true); const M0 = rig.gun.g.matrixWorld; _wP.set((sp.R.K[0] + sp.L.K[0]) / 2, (sp.R.K[1] + sp.L.K[1]) / 2, (sp.R.K[2] + sp.L.K[2]) / 2).applyMatrix4(M0); /* 刀柄中間 */
  for (let it = 0; it < 4; it++) { root.updateMatrixWorld(true); const M = rig.gun.g.matrixWorld; let w = null;
    for (const S of ['R', 'L']) { const b = ik.bladeGrip(A[S], sp[S], M, rig, S); if (b.bend > WLIM && (!w || b.bend > w.bend)) w = b; }
    if (!w) break; _wa.crossVectors(w.fd, w.fa); if (_wa.lengthSq() < 1e-8) break; _wq.setFromAxisAngle(_wa.normalize(), Math.min(0.45, w.bend - WLIM * 0.85));
    root.position.sub(_wP).applyQuaternion(_wq).add(_wP); root.quaternion.premultiply(_wq); _wT.premultiply(_wq); }
  const ang = q => 2 * Math.acos(Math.min(1, Math.abs(q.w))); const need = ang(_wT); if (need > 90 * DEG) _wT.slerp(_wI, 1 - 90 * DEG / need); /* 最多轉 90° */
  F.cur = F.cur || new THREE.Quaternion(); if (ang(_wT) > ang(F.cur) - 0.02) F.cur.copy(_wT); else F.cur.slerp(_wT, 0.55); /* 要多轉時馬上跟上（不然招式一開始手腕會折），轉回來時慢慢放 */
  _wd.set(0, 1, 0).applyQuaternion(_wBq); const dz0 = _wd.z, dl0 = Math.hypot(_wd.x, _wd.y); let cut = 0;
  for (let k = 0; k < 8; k++) { _wd.set(0, 1, 0).applyQuaternion(_wq.copy(F.cur).multiply(_wBq)); if (_wd.z <= Math.max(dz0 + 0.08, 0.15) && Math.hypot(_wd.x, _wd.y) >= Math.min(dl0, 0.5) * 0.85) break; F.cur.slerp(_wI, 0.12); cut++; } /* 刀尖不轉向鏡頭、刀身不轉成正對畫面深處；一次退一點點，退到剛好就停（一次退太多，手腕又會彎回去） */ F.dbg = { need: need / DEG, cur: ang(F.cur) / DEG, cut }; /* 刀尖不轉向鏡頭 */
  root.position.copy(_wB).sub(_wP).applyQuaternion(F.cur).add(_wP); root.quaternion.copy(_wBq).premultiply(F.cur);
  for (let it = 0; it < 3; it++) { root.updateMatrixWorld(true); const M = rig.gun.g.matrixWorld; let moved = false;
    for (const S of ['R', 'L']) { const o = A[S], b = ik.bladeGrip(o, sp[S], M, rig, S); o.up.getWorldPosition(_wS); _wk.copy(b.tg.wrist).sub(_wS); const d = _wk.length(), rc = (o.a + o.b) * 0.99; if (d > rc) { root.position.addScaledVector(_wk, -(d - rc) / d); moved = true; } }
    if (!moved) break; } /* 兩隻手都搆得到刀柄 */
  F.q.copy(F.cur); F.p.copy(_wP); F.dp = (F.dp || new V3()).copy(_wB).sub(_wP).applyQuaternion(F.q).add(_wP).negate().add(root.position); F.on = true; return F; };
const FPW = { q: new THREE.Quaternion(), p: new V3(), on: false }; BX.fpW = FPW;
BX.fpBend = 52; /* 第一人稱手腕彎超過這個角度（度）就把手收回來一點 */
FPV.bladeVM = function (root, rig, dt, bx, by) {
  const p = P(), wd = WEAPONS[p.cur]; if (!wd || !wd.blade) return; const vm = FPV.vm ? FPV.vm() : null; const pose = BX.pose || curPose(); if (rig && rig.gun && BL.wearAura) BL.wearAura(rig.gun.g, p.cur);
  const r0 = ready(), pz = { H: r0.H.clone().lerp(pose.H, FPM.kh), D: r0.D.clone().lerp(pose.D, FPM.kd), Ed: r0.Ed.clone().lerp(pose.Ed, FPM.kd) }; if (pz.D.lengthSq() < 1e-4) pz.D.copy(pose.D); pz.D.normalize(); /* 轉圈的招式：第一人稱的鏡頭不跟著轉，刀也不繞到身後 */
  const put1 = () => { const D = fpAim(fpDir(pz.D)), H = fpKeep(fpReach(fpKeep(fpHand(fpPt(pz.H), vm && vm.cam), D), D, rig), D), Ed = fpEdge(fpDir(pz.Ed), D), Z = Ed.clone().negate(), X = new V3().crossVectors(D, Z);
    root.quaternion.setFromRotationMatrix(_mat.makeBasis(X, D, Z)); root.position.set(H.x + D.x * 0.125 + bx, H.y + D.y * 0.125 + by, H.z + D.z * 0.125);
    try { fpWrist(root, rig, FPW); } catch (e) { report(e); FPW.on = false; } const b = rig && rig.bend; return b ? Math.max(b.R || 0, b.L || 0) : 0; };
  /* 刀讓了手腕還是太彎（上一招收尾的手伸得太側邊）：整隻手往平常握刀的姿勢收一點，彎到剛好就停；放開時慢慢回去，不會跳一下 */
  const pull = k => { pz.H.lerpVectors(H0, r0.H, k); pz.D.lerpVectors(D0, r0.D, k); if (pz.D.lengthSq() < 1e-4) pz.D.copy(D0); pz.D.normalize(); pz.Ed.lerpVectors(E0, r0.Ed, k); }, H0 = pz.H.clone(), D0 = pz.D.clone(), E0 = pz.Ed.clone();
  FPW.k = Math.max(0, (FPW.k || 0) - dt * 6); pull(FPW.k); let bd = put1(), k1 = FPW.k, b1 = bd; /* 收最少：從少試到多，一夠就停；怎麼收都太彎時用最不彎的那個（收太多前臂會擋在鏡頭前面） */
  for (let n = 0; n < 9 && bd > BX.fpBend && (S.mv || S.rec > 0) && FPW.k < 0.8; n++) { FPW.k = Math.min(0.8, FPW.k + 0.04 + n * 0.015); pull(FPW.k); bd = put1(); if (bd < b1) { b1 = bd; k1 = FPW.k; } } if (k1 !== FPW.k) { FPW.k = k1; pull(k1); put1(); } if (FPW.dbg) FPW.dbg.k = FPW.k;
  if (vm && vm.scene) { if (!TR.fp) { TR.fp = mkTrail(TRN); } if (TR.fp.mesh.parent !== vm.scene) vm.scene.add(TR.fp.mesh);
    try { const rH = r0.H, rD = r0.D; const fw = (v, dir) => FPW.on ? (dir ? v.applyQuaternion(FPW.q) : v.sub(FPW.p).applyQuaternion(FPW.q).add(FPW.p).add(FPW.dp)) : v; drawTrail(TR.fp, new V3(), v => v, wd.blade, (v, dir) => dir ? fw(fpAim(fpDir(rD.clone().lerp(v, FPM.kd * (1 - FPW.k)).normalize())), true) : fw(fpHand(fpPt(rH.clone().lerp(v, FPM.kh * (1 - FPW.k))), vm.cam)), true); } catch (e) { report(e); } } /* 刀光跟第一人稱的刀走同一條（縮小過的）路線 */
};
G.onTick.push(function () { if (TR.fp && (!FPV.active() || !S.mv)) TR.fp.mesh.visible = false; if (BX.banner) placeBan(); /* 招式名還亮著就一直讓開字幕（招式名的淡出用的是真實時間） */ });

/* 自我測試、拍照用 */
BX.state = () => ({ mv: S.mv ? { name: S.mv.def.name, i: S.mv.i, t: S.mv.t, dur: S.mv.dur, form: S.mv.def.form || 0 } : null, chain: S.chain, qi: BX.qi.length, fx: BX.fx.length, tpW: BX.tpW });
BX.clear = function () { for (const q of BX.qi) { glowOff(q); G.scene.remove(q.mesh); q.mesh.material.dispose(); } DM.hold = 0; DM.v = 0; if (DM.mesh) DM.mesh.visible = false; for (let i = 0; i < SHD.a.length; i++) if (SHD.a[i]) SHD.a[i].life = 0; BX.qi.length = 0; for (const o of BX.fx) killFx(o); BX.fx.length = 0; S.mv = null; S.chain = 0; S.rec = 0; S.lastEnd = -9; if (BX.hidden) { BX.hidden = false; showBody(true); } };
})();
