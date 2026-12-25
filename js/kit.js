'use strict';
/* 細緻地標的載入和材質。模型、貼圖、暗部、夜燈都在電腦上先算好（tools/bake、tools/oldstreet 等），這裡只負責讀進來、合併、畫。
   KIT.open(資料夾名, {位置}) → 一個物件（.group 放進場景、.update(鏡頭位置) 每格叫一次、.solids／.thins／.seats／.marks 給遊戲用）。
   材質：27 種表面放在同一疊貼圖裡，整條街一塊一塊合併，畫的次數很少。 */
(function () {
const KIT = window.KIT = { on: true, uNight: { value: 0 }, uT: { value: 0 }, uWet: { value: 0 }, uSky: { value: new THREE.Color(0xb4d6f0) }, uLamp: { value: new THREE.Color(1.0, 0.66, 0.34) }, near: 38, propNear: 54, midNear: 72, farMat: 18, fine: 15, pre: 0, order: true, seen: true };
const V = '?v=1', NL = () => KIT.mats.length - 1;
/* ---------- 讀檔 ---------- */
async function inflate(url) { const r = await fetch(url); if (!r.ok) throw new Error('讀不到 ' + url); const b = new Uint8Array(await r.arrayBuffer()); if (window.DecompressionStream) { const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); } return fflate.inflateSync(b); }
async function pixels(url, flip) { const r = await fetch(url); if (!r.ok) throw new Error('讀不到 ' + url); const bm = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); return bm; }
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/* 共用的表面材質：assets/kit/mats.json ＋ mat0.webp…（每張 6 種，一列一種：顏色｜法線 x｜法線 y，每格四周多 8 點接邊） */
let texP = null; KIT.loadMats = function (small, bud) { bud = bud || (() => 5);
  return texP || (texP = (async () => {
    const J = KIT.mats = await (await fetch('assets/kit/mats.json' + V)).json(), n = J.length, S = small ? 256 : 512, S0 = 528, C = new Uint8Array(S * S * 4 * n), N = new Uint8Array(S * S * 2 * n), src = Array.from({ length: Math.ceil(n / 6) }, (_, f) => { const q = pixels('assets/kit/mat' + f + '.webp' + V); q.catch(() => {}); return q; }); let tw = performance.now(); // 幾張一起抓
    for (let f = 0; f * 6 < n; f++) { const bm = await src[f], k = Math.min(6, n - f * 6), c = cv(S * 3, S), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; for (let q = 0; q < k; q++) { for (let e = 0; e < 3; e++) x.drawImage(bm, e * S0 + 8, q * S0 + 8, 512, 512, e * S, 0, S, S); const d = x.getImageData(0, 0, S * 3, S).data, l = f * 6 + q; let o = l * S * S * 4, p = l * S * S * 2; for (let y = 0; y < S; y++) { let i = y * S * 3 * 4; for (let a = 0; a < S; a++, i += 4) { C[o++] = d[i]; C[o++] = d[i + 1]; C[o++] = d[i + 2]; C[o++] = 255; N[p++] = d[i + S * 4]; N[p++] = d[i + S * 8]; } } if (performance.now() - tw > bud()) { await new Promise(r => setTimeout(r, 0)); tw = performance.now(); } } bm.close && bm.close(); c.width = 1; }
    const mk = (D, fm, enc) => { const t = new THREE.DataArrayTexture(D, S, S, n); t.format = fm; t.type = THREE.UnsignedByteType; if (enc) t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = window.G && G.quality >= 2 ? 4 : 2; /* 高畫質才用 4（標準用 2 省一點） */ t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    KIT.uMC = { value: mk(C, THREE.RGBAFormat, true) }; KIT.uMN = { value: mk(N, THREE.RGFormat, false) }; KIT.uMP = { value: J.map(m => new THREE.Vector4(m.size[0], m.size[1], m.gl, m.bump === undefined ? 1 : m.bump)) }; return KIT;
  })());
};
/* ---------- 材質 ---------- */
const VERT = `invariant gl_Position; attribute vec4 aT; attribute vec2 aL; attribute vec4 aV; attribute vec4 aN; uniform float uT; varying vec2 vKu; flat varying float vKl; varying vec3 vKt; varying vec2 vKm; varying vec4 vKv;\n`;
const VB = `#include <begin_vertex>
	vKl = aT.w * 255.0; vKt = aT.rgb * aT.rgb * 4.0; vKm = aL; vKv = aV;
	if (aN.w != 0.0) { vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz; float sk = 1.0 / length(modelMatrix[0].xyz), ph = floor(wp0.x * 0.8) * 1.7 + floor(wp0.z * 0.8) * 2.3; transformed.x += aN.w * sk * 0.055 * (sin(uT * 1.35 + ph) + 0.45 * sin(uT * 3.1 + ph * 2.0)); transformed.z += aN.w * sk * 0.055 * (cos(uT * 1.12 + ph * 1.3) + 0.4 * sin(uT * 2.7 + ph)); }
`;
const HEAD = `uniform highp sampler2DArray uMC; uniform highp sampler2DArray uMN; uniform sampler2D uLM; uniform vec4 uMP[32]; uniform float uNight, uWet, uNL; uniform vec3 uSky, uLamp; varying vec2 vKu; flat varying float vKl; varying vec3 vKt; varying vec2 vKm; varying vec4 vKv;
vec3 kPert(vec3 eye, vec3 n, vec3 m, vec2 w, float fd) { vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 a = dFdx(w), b = dFdy(w); vec3 q1p = cross(q1, n), q0p = cross(n, q0); vec3 T = q1p * a.x + q0p * b.x, B = q1p * a.y + q0p * b.y; float d = max(dot(T, T), dot(B, B)), s = d == 0.0 ? 0.0 : fd * inversesqrt(d); return normalize(T * (m.x * s) + B * (m.y * s) + n * m.z); }
`;
const COL = `
	float kDi = length(vViewPosition); vec4 kP = uMP[int(vKl + 0.5)];
#ifdef KIT_AT
	vec2 kW = vUv * 15.0;
#else
	vec2 kW = vKu * kP.xy;
#endif
#ifdef KIT_FAR
	vec3 kNo = vec3(0.5); float kF = 0.0, kLo = 0.0;
#else
	vec3 kNo = texture(uMC, vec3(kW * vec2(0.137, 0.121), uNL)).rgb; float kF = smoothstep(9.0, 2.0, kDi), kLo = clamp(log2(kDi * 1.7), 0.0, 6.0);
#endif
#ifdef KIT_AT
	vec4 kC = texture2D(map, vUv); vec3 kA = kC.rgb / clamp(kC.a, 0.35, 1.0) * vKt;
	#ifdef KIT_LEAF
	{ vec2 q0 = dFdx(vUv) * 2048.0, q1 = dFdy(vUv) * 2048.0; kC.a *= 1.0 + 0.3 * max(0.0, 0.5 * log2(max(dot(q0, q0), dot(q1, q1)))); }
	#endif
	#ifdef KIT_STAIN
	kA = vKt * (0.85 + 0.3 * kNo.g); diffuseColor.a = kC.a * vKv.a * smoothstep(46.0, 34.0, kDi);
	#else
	diffuseColor.a *= kC.a;
	#endif
#else
	vec3 kA = texture(uMC, vec3(vKu, vKl)).rgb * vKt * (0.80 + 0.40 * kNo.b) * (0.90 + 0.20 * kNo.g);
	if (kF > 0.01) kA *= 1.0 + (textureLod(uMC, vec3(kW * 2.3, uNL), kLo).r - 0.5) * 0.5 * kF;
#endif
	vec3 kL = texture2D(uLM, vKm).rgb * vKv.rgb; float kS = pow(max(kL.r, 0.0), KIT_LIFT) * 1.10, kE = kL.g * kL.g * 6.0, kD = clamp(kL.b * (0.5 + kNo.g), 0.0, 1.0);
	kA = mix(kA, kA * 0.2 + vec3(0.014, 0.012, 0.009), kD * KIT_DIRT) * KIT_ALB;
	diffuseColor.rgb *= kA;
`;
const NRM = `
#if defined(KIT_LEAF)
	normal = normalize(vNormal);
#elif !defined(KIT_FAR)
	vec2 kn = vec2(0.0);
	#ifndef KIT_AT
	kn = (texture(uMN, vec3(vKu, vKl)).rg * 2.0 - 1.0) * kP.w;
	#endif
	if (kF > 0.01) kn += (textureLod(uMN, vec3(kW * 2.3, uNL), kLo).rg * 2.0 - 1.0) * 0.55 * kF;
	normal = kPert(-vViewPosition, normal, normalize(vec3(kn, sqrt(max(0.05, 1.0 - dot(kn, kn))))), kW, faceDirection);
#endif
	vec3 kUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float kUy = dot(normal, kUp), kWf = uWet * smoothstep(0.3, 0.75, kS) * mix(0.3, 1.0, clamp(kUy, 0.0, 1.0)); diffuseColor.rgb *= 1.0 - 0.38 * kWf;
`;
const LIT = `
	vec3 kWm = mix(vec3(1.38, 1.10, 0.90), vec3(1.0), smoothstep(0.25, 0.95, kS)) * (1.0 + vec3(0.95, 0.45, 0.22) * clamp(-kUy, 0.0, 1.0)); // 太陽照到的地磚把暖光反到屋簷底下和騎樓裡
	reflectedLight.indirectDiffuse *= kS * mix(vec3(2.60, 2.43, 2.22) * kWm, vec3(0.50), uNight); reflectedLight.directDiffuse *= smoothstep(0.02, 0.3, kS) * mix(1.0, 0.55, uNight);
	totalEmissiveRadiance += diffuseColor.rgb * uLamp * (kE * mix(1.3 * (1.0 - smoothstep(0.15, 0.6, kS)), 1.7, uNight)) + diffuseColor.rgb * vec3(0.19, 0.175, 0.155) * (1.0 - uNight) * (1.0 - smoothstep(0.0, 0.45, kS)) // 白天：騎樓裡的燈也開著，陰暗處不會全黑

#ifndef KIT_STAIN
	+ diffuseColor.rgb * vKv.a * (0.16 + 2.1 * uNight)
#endif
	;
#ifdef KIT_LEAF
	reflectedLight.directDiffuse *= 1.15;
#endif
`;
/* 算光（取代 three.js 原本的迴圈，結果一樣、省一點）：燈泡都沒亮就整段跳過；太陽照不到的背面、屋簷裡面不查影子 */
const LGT = () => THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', () => '#if 0').replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', () => '#if 0') + `
#if NUM_POINT_LIGHTS > 0
	{ vec3 ps = vec3(0.0); for (int i = 0; i < NUM_POINT_LIGHTS; i++) ps += pointLights[i].color; if (ps.r + ps.g + ps.b > 0.001) for (int i = 0; i < NUM_POINT_LIGHTS; i++) { PointLight pl = pointLights[i]; getPointLightInfo(pl, geometry, directLight); RE_Direct(directLight, geometry, material, reflectedLight); } }
#endif
#if NUM_DIR_LIGHTS > 0
	for (int i = 0; i < NUM_DIR_LIGHTS; i++) { DirectionalLight dl = directionalLights[i]; if (dot(normal, dl.direction) <= 0.0 || kS < 0.02) continue; getDirectionalLightInfo(dl, geometry, directLight);
	#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
		if (i == 0 && receiveShadow) { DirectionalLightShadow ds = directionalLightShadows[0]; directLight.color *= getShadow(directionalShadowMap[0], ds.shadowMapSize, ds.shadowBias, ds.shadowRadius, vDirectionalShadowCoord[0]); }
	#endif
		RE_Direct(directLight, geometry, material, reflectedLight); }
#endif
`;
const SPEC = `
#ifndef KIT_LEAF
	float kg = max(kP.z * (1.15 - kD) * (0.75 + 0.5 * kNo.g), kWf * 0.75); if (kg > 0.03) { vec3 vd = normalize(vViewPosition), r = reflect(-vd, normal); float fr = 0.05 + 0.75 * pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 4.0), up = dot(r, kUp); outgoingLight += mix(uSky * 0.16, uSky, smoothstep(-0.08, 0.3, up)) * fr * kg * min(1.0, kS * 1.1) * 0.9;
	#if NUM_DIR_LIGHTS > 0 && !defined(KIT_FAR)
	outgoingLight += reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.03)) * pow(max(dot(r, directionalLights[0].direction), 0.0), 24.0 + 90.0 * kg) * kg * 0.7;
	#endif
	outgoingLight += uLamp * (kE * uNight) * fr * kg * 0.9; }
#endif
`;
KIT.material = function (o) { // o: { lm 光照貼圖, map 招牌圖集（有就是招牌／樹葉）, leaf, dirt }
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); if (o.map) { m.map = o.map; m.alphaTest = o.leaf ? 0.4 : 0.5; } if (o.stain) { m.alphaTest = 0; m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -2; } if (o.leaf) m.side = THREE.DoubleSide; m.defines = Object.assign({ KIT_LIFT: '1.28', KIT_ALB: (o.leaf ? 0.52 : 0.6).toFixed(2), KIT_DIRT: (o.dirt === undefined ? 0.8 : o.dirt).toFixed(2) }, o.map ? { KIT_AT: 1 } : {}, o.leaf ? { KIT_LEAF: 1 } : {}, o.stain ? { KIT_STAIN: 1 } : {}, o.far ? { KIT_FAR: 1 } : {});
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uMC: KIT.uMC, uMN: KIT.uMN, uMP: { value: KIT.uMP.value.concat(Array.from({ length: 32 - KIT.uMP.value.length }, () => new THREE.Vector4(1, 1, 0, 1))) }, uNL: { value: NL() }, uLM: { value: o.lm }, uNight: KIT.uNight, uT: KIT.uT, uWet: KIT.uWet, uSky: KIT.uSky, uLamp: KIT.uLamp });
    s.vertexShader = VERT + s.vertexShader.replace('#include <begin_vertex>', () => VB + '\tvKu = uv;\n');
    s.fragmentShader = (o.far ? '#undef SHADOWMAP_TYPE_PCF\n' : '') + HEAD + s.fragmentShader.replace('#include <map_fragment>', () => COL).replace('#include <normal_fragment_maps>', () => NRM).replace('#include <lights_fragment_begin>', LGT).replace('#include <aomap_fragment>', () => LIT).replace('#include <output_fragment>', () => SPEC + '\n#include <output_fragment>'); };
  m.customProgramCacheKey = () => 'kit' + (o.map ? 'a' : '') + (o.leaf ? 'l' : '') + (o.stain ? 'd' : '') + (o.far ? 'f' : ''); return m;
};
/* ---------- 解開 .bin ---------- */
async function decode(u8, bud) { // 分小步拆，走近時才不會卡一下（bud()：一口做幾毫秒，玩家就站在旁邊等的時候大口一點）
  let tw = performance.now(); const soft = async () => { if (performance.now() - tw > bud()) { step('拆檔', tw); await rest(); tw = performance.now(); } }, each = async (L, f) => { const o = []; for (const q of L) { o.push(f(q)); await soft(); } return o; };
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'KIT1') throw new Error('檔案不對'); const dv = new DataView(u8.buffer, u8.byteOffset), jl = dv.getUint32(4, true), J = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl))), D = u8.subarray(8 + jl);
  const i16 = (at, n, c, A) => { const o = new A(n * c); for (let k = 0; k < c; k++) { let p = 0, a = at + k * n * 2, b = a + n; for (let i = 0, j = k; i < n; i++, j += c) { const z = D[a + i] | D[b + i] << 8, d = (z >>> 1) ^ -(z & 1); p = (p + d) & 65535; o[j] = p; } } return o; }, i8 = (at, n, c, A) => { const o = new A(n * c); for (let k = 0; k < c; k++) { let p = 0, a = at + k * n; for (let i = 0, j = k; i < n; i++, j += c) { p = (p + D[a + i]) & 255; o[j] = p; } } return o; }, idx = (at, n) => { const o = new Uint32Array(n); let hw = 0; for (let i = 0; i < n; i++) { const v = hw - (D[at + i] | D[at + n + i] << 8); o[i] = v; if (v === hw) hw++; } return o; };
  const part = p => ({ k: p.k, n: p.n, s: p.s === undefined ? p.i : p.s, ps: p.ps, us: p.us, c: p.c, b: p.b, P: i16(p.o[0], p.n, 3, Int16Array), N: i8(p.o[1], p.n, 4, Int8Array), U: i16(p.o[2], p.n, 2, Int16Array), T: i8(p.o[3], p.n, 4, Uint8Array), M: i16(p.o[4], p.n, 2, Uint16Array), V: i8(p.o[5], p.n, 4, Uint8Array), I: idx(p.o[6], p.i) });
  J.parts = await each(J.parts, part); J.defs = await each(J.defs, d => ({ name: d.name, parts: d.parts.map(part) })); J.E = i8(J.oE, J.ninst, 8, Uint8Array); J.S = J.oS === undefined ? null : i8(J.oS, J.ninst, 1, Uint8Array); if (J.zone) J.zone.Z = i8(J.zone.o, J.zone.w * J.zone.h, 1, Uint8Array); J.F = new Float32Array(i16(J.oF, J.ninst, 24, Uint16Array).buffer); if (J.floor) J.floor.H = i8(J.floor.o, J.floor.w * J.floor.h, 1, Uint8Array); if (J.cast && J.cast.i) J.cast = { ps: J.cast.ps, c: J.cast.c, P: i16(J.cast.o[0], J.cast.n, 3, Int16Array), I: idx(J.cast.o[1], J.cast.i) }; else J.cast = null; return J;
}
/* 先只畫深度：房子和地面疊在一起時，被擋住的點就不用再算顏色（算顏色才是最花時間的） */
const preMat = () => { const m = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); m.onBeforeCompile = s => { s.vertexShader = 'invariant gl_Position;\n' + s.vertexShader; }; m.customProgramCacheKey = () => 'kitpre'; return m; };
/* 一塊街道＋一類：固定的模型＋重複的小物件合併成一個網格 */
const CL = ['base', 'det', 'leaf', 'prop', 'sign', 'signb', 'stain', 'mid', 'fine', 'far', 'farmid'];
function merge(J, ch, cl, mat) {
  const st = J.parts.filter(p => p.k === ch + ':' + cl), L = []; for (const p of st) L.push([p, null]);
  for (let i = 0; i < J.ninst; i++) { if (J.E[i * 8 + 1] !== ch) continue; const to = J.E[i * 8 + 2]; for (const p of J.defs[J.E[i * 8]].parts) { let c = +p.k.split(':')[1]; if (c === 3) c = to; else if (c === 4 && to === 0) c = 5; if (c === cl) L.push([p, i]); } } if (!L.length) return null;
  let nv = 0, ni = 0, ns = 0, um = 1e-6; const sees = (p, i) => i === null ? p.s : !J.S || J.S[i] ? p.I.length : 0; /* 地上看得到的面排前面，走在街上只畫那一段 */ for (const [p, i] of L) { nv += p.n; ni += p.I.length; ns += sees(p, i); um = Math.max(um, p.us * 32767); }
  const W = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Int16Array(nv * 2), T = new Uint8Array(nv * 4), M = new Uint16Array(nv * 2), A = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), wm = [Math.round(2 / J.lm[0] * 65535), Math.round((J.lm[1] - 2) / J.lm[1] * 65535)]; let v = 0, q = 0, hd = ns; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const [p, i] of L) {
    const uk = p.us * 32767 / um; const q0 = q, h0 = hd, sn = sees(p, i); for (let a = 0, j = p.I.length; a < j; a++) { if (a < sn) I[q++] = p.I[a] + v; else I[hd++] = p.I[a] + v; }
    if (i === null) { for (let a = 0; a < p.n; a++) { const o = v + a; W[o * 3] = p.P[a * 3] * p.ps + p.c[0]; W[o * 3 + 1] = p.P[a * 3 + 1] * p.ps + p.c[1]; W[o * 3 + 2] = p.P[a * 3 + 2] * p.ps + p.c[2]; U[o * 2] = p.U[a * 2] * uk; U[o * 2 + 1] = p.U[a * 2 + 1] * uk; } N.set(p.N, v * 4); T.set(p.T, v * 4); M.set(p.M, v * 2); A.set(p.V, v * 4); }
    else { const m = J.F.subarray(i * 12, i * 12 + 12), e = J.E.subarray(i * 8, i * 8 + 8), sk = e[3] / 255, lp = e[4], t0 = e[5] / 127.5, t1 = e[6] / 127.5, t2 = e[7] / 127.5, det = Math.sign(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8])), sc = 1 / (m[0] * m[0] + m[4] * m[4] + m[8] * m[8]), sy = 1 / (m[1] * m[1] + m[5] * m[5] + m[9] * m[9]), sz = 1 / (m[2] * m[2] + m[6] * m[6] + m[10] * m[10]);
      for (let a = 0; a < p.n; a++) { const o = v + a, x = p.P[a * 3] * p.ps, y = p.P[a * 3 + 1] * p.ps, z = p.P[a * 3 + 2] * p.ps; W[o * 3] = m[0] * x + m[1] * y + m[2] * z + m[3]; W[o * 3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; W[o * 3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; const nx = p.N[a * 4] * sc, ny = p.N[a * 4 + 1] * sy, nz = p.N[a * 4 + 2] * sz; let X = m[0] * nx + m[1] * ny + m[2] * nz, Y = m[4] * nx + m[5] * ny + m[6] * nz, Z = m[8] * nx + m[9] * ny + m[10] * nz; const l = 127 / (Math.hypot(X, Y, Z) || 1); N[o * 4] = X * l; N[o * 4 + 1] = Y * l; N[o * 4 + 2] = Z * l; N[o * 4 + 3] = p.N[a * 4 + 3];
        U[o * 2] = p.U[a * 2] * uk; U[o * 2 + 1] = p.U[a * 2 + 1] * uk; T[o * 4] = Math.min(255, p.T[a * 4] * t0); T[o * 4 + 1] = Math.min(255, p.T[a * 4 + 1] * t1); T[o * 4 + 2] = Math.min(255, p.T[a * 4 + 2] * t2); T[o * 4 + 3] = p.T[a * 4 + 3]; M[o * 2] = wm[0]; M[o * 2 + 1] = wm[1]; A[o * 4] = Math.min(255, p.V[a * 4] * sk); A[o * 4 + 1] = Math.max(p.V[a * 4 + 1], lp); A[o * 4 + 2] = p.V[a * 4 + 2]; A[o * 4 + 3] = p.V[a * 4 + 3]; }
      if (det < 0) for (const [f0, f1] of [[q0, q], [h0, hd]]) for (let a = f0; a < f1; a += 3) { const t = I[a]; I[a] = I[a + 1]; I[a + 1] = t; } }
    v += p.n;
  }
  for (let a = 0; a < nv; a++) for (let k = 0; k < 3; k++) { const w = W[a * 3 + k]; if (w < bb[k]) bb[k] = w; if (w > bb[3 + k]) bb[3 + k] = w; } const c = [0, 1, 2].map(k => (bb[k] + bb[3 + k]) / 2), e = Math.max(...[0, 1, 2].map(k => (bb[3 + k] - bb[k]) / 2)) || 1, P = new Int16Array(nv * 4), f = 32767 / e; for (let a = 0; a < nv; a++) for (let k = 0; k < 3; k++) P[a * 4 + k] = Math.round((W[a * 3 + k] - c[k]) * f);
  const g = new THREE.BufferGeometry(), at = (A2, n) => new THREE.BufferAttribute(A2, n, true), an = at(N, 4); g.setAttribute('position', at(P, 4)); g.setAttribute('normal', an); g.setAttribute('aN', an); { const Uf = new Float32Array(nv * 2), k = um / 32767; for (let a = 0; a < nv * 2; a++) Uf[a] = U[a] * k; g.setAttribute('uv', new THREE.BufferAttribute(Uf, 2)); } g.setAttribute('aT', at(T, 4)); g.setAttribute('aL', at(M, 2)); g.setAttribute('aV', at(A, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); const h = [0, 1, 2].map(k => (bb[3 + k] - bb[k]) / 2 / e); g.boundingBox = new THREE.Box3(new THREE.Vector3(-h[0], -h[1], -h[2]), new THREE.Vector3(h[0], h[1], h[2])); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(...h));
  for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; }); g.index.onUpload(function () { this.count0 = this.count; this.array = null; });
  const me = new THREE.Mesh(g, mat); me.position.set(c[0], c[1], c[2]); me.scale.setScalar(e); me.userData = { cl, ch, bb, ni, ns, tris: ni / 3, verts: nv }; me.castShadow = false; me.receiveShadow = true; me.name = 'kit-' + ch + '-' + CL[cl]; return me;
}
/* 影子外殼：整個地標只有這一份投影子（幾千個三角形），畫面上完全不畫 */
function castMesh(q) {
  const n = q.P.length / 3, P = new Int16Array(n * 4); for (let i = 0; i < n; i++) { P[i * 4] = q.P[i * 3]; P[i * 4 + 1] = q.P[i * 3 + 1]; P[i * 4 + 2] = q.P[i * 3 + 2]; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 4, true)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? q.I : new Uint16Array(q.I), 1)); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.74);
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.shadowSide = THREE.DoubleSide; const me = new THREE.Mesh(g, m); me.position.set(q.c[0], q.c[1], q.c[2]); me.scale.setScalar(q.ps * 32767); me.castShadow = true; me.name = 'kit-cast'; me.onBeforeRender = () => { g.drawRange.count = 0; }; me.onAfterRender = () => { g.drawRange.count = Infinity; }; return me;
}
/* ---------- 光暈（燈籠、路燈）：一次畫完，永遠面向鏡頭 ---------- */
function halos(L) {
  const n = L.length, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); const P = new Float32Array(n * 4), C = new Float32Array(n * 3), c = new THREE.Color(); L.forEach((h, i) => { P.set([h[0], h[1], h[2], h[3]], i * 4); c.set(h[4]).multiplyScalar(h[5]); C.set([c.r, c.g, c.b], i * 3); }); g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 3)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ uniforms: { uNight: KIT.uNight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 aP; attribute vec3 aC; varying vec2 q; varying vec3 c; void main() { vec4 m = modelViewMatrix * vec4(aP.xyz, 1.0); float d = length(m.xyz); q = position.xy * 2.0; c = aC * smoothstep(420.0, 120.0, d); m.xyz += normalize(-m.xyz) * min(0.35, d * 0.3); m.xy += position.xy * aP.w * max(1.0, d / 110.0); gl_Position = projectionMatrix * m; }', fragmentShader: 'uniform float uNight; varying vec2 q; varying vec3 c; void main() { float r = length(q), a = max(0.0, 1.0 - r); a = a * a * (0.35 + 0.65 * a * a); gl_FragColor = vec4(c * a * uNight, 1.0); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.name = 'kit-halo'; return o;
}
/* ---------- 打開一個地標 ---------- */
/* 記每一步花多少毫秒（KIT.stat）：最長的一步就是走近時會不會卡一下 */
const step = (k, t) => { const d = performance.now() - t, T = KIT.stat; T.sum[k] = (T.sum[k] || 0) + d; if (!(T.max[k] > d)) T.max[k] = d; return performance.now(); }; KIT.stat = { sum: {}, max: {} };
const rest = () => new Promise(r => setTimeout(r, 0));
KIT.open = async function (name, o) {
  o = o || {}; const base = 'assets/' + name + '/', small = !!o.small; const bud = () => +(o.hurry && o.hurry()) || 5, px = f => { const q = pixels(f[0] === '/' ? f : base + f + V); q.catch(() => {}); return q; }, pL = px(o.light || 'light.webp'), pA = o.atlas === null ? null : px(o.atlas || 'atlas.webp'); /* 三個檔一起抓，不要等模型拆完才抓圖 */ const [, bin] = await Promise.all([KIT.loadMats(small, bud), inflate(base + 'scene.bin' + V)]), J = await decode(bin, bud); const tx = async (q, enc) => { const bm = await q, t = new THREE.CanvasTexture(bm); t.flipY = false; t.encoding = enc ? THREE.sRGBEncoding : THREE.LinearEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = small ? 2 : 4; t.needsUpdate = true; return t; };
  const lm = await tx(pL, false), at = J.atlas ? await tx(pA, true) : null; lm.anisotropy = 1; const M = {}; for (const f of [false, true]) { const q = f ? 'f' : ''; M['a' + q] = KIT.material({ lm, far: f }); if (at) { M['s' + q] = KIT.material({ lm, map: at, dirt: 0.35, far: f }); M['l' + q] = KIT.material({ lm, map: at, leaf: true, dirt: 0.3, far: f }); } } if (at) M.d = KIT.material({ lm, map: at, stain: true, dirt: 0 });
  const G = new THREE.Group(); G.name = 'kit-' + name; const S = { name, J, group: G, meshes: [], solids: J.solids, thins: J.thins, seats: J.seats, marks: J.marks, info: J.info, lm, at, M }; if (o.pos) G.position.set(o.pos[0], o.pos[1], o.pos[2]); G.rotation.y = o.ry || 0; const rc = Math.cos(G.rotation.y), rs = Math.sin(G.rotation.y); S.local = (x, z) => { x -= G.position.x; z -= G.position.z; return [x * rc - z * rs, x * rs + z * rc]; }; S.world = (x, z) => [x * rc + z * rs + G.position.x, -x * rs + z * rc + G.position.z];
  const FL = J.floor; S.floorAt = FL ? (x, z) => { const q = S.local(x, z), i = Math.floor((q[0] - FL.x0) / FL.d), j = Math.floor((q[1] - FL.z0) / FL.d); if (i < 0 || j < 0 || i >= FL.w || j >= FL.h) return null; const v = FL.H[j * FL.w + i]; return v ? G.position.y + (v - 1) / 100 : null; } : () => null;
  let tm = performance.now(); for (const ch in J.chunks) { for (let cl = 0; cl < 11; cl++) { const t1 = performance.now(), m = merge(J, +ch, cl, cl === 6 ? M.d : cl === 2 ? M.l : cl > 6 ? M.a : cl > 3 ? M.s : M.a); if (m) { G.add(m); S.meshes.push(m); if (KIT.pre && (cl === 0 || cl === 8 || cl === 9)) { const d = new THREE.Mesh(m.geometry, M.pre || (M.pre = preMat())); d.position.copy(m.position); d.scale.copy(m.scale); d.renderOrder = -20; d.receiveShadow = d.castShadow = false; d.name = 'kit-pre'; m.userData.pre = d; G.add(d); } } step('合併', t1); if (performance.now() - tm > (bud() > 5 ? bud() : 1.5)) { await rest(); tm = performance.now(); } } } if (J.cast) { S.cast = castMesh(J.cast); G.add(S.cast); delete J.cast; } if (J.halos.length) { S.halo = halos(J.halos); G.add(S.halo); }
  delete J.parts; delete J.defs; delete J.F; delete J.E; G.updateMatrixWorld(true); G.traverse(q => { q.matrixAutoUpdate = false; });
  /* 鏡頭是不是在街上（站得到的格子或隔壁一格，而且不高）：是的話，地上看不到的面就不用畫 */
  const ZN = J.zone, onSt = (x, y, z) => { if (!ZN || !KIT.seen) return false; const i = Math.floor(x - ZN.x0), j = Math.floor(z - ZN.z0); let v = 1e9; /* 周圍一格都要在範圍裡：貼著邊的位置沒有量過，全部畫，才不會破洞 */ for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = i + a, Y = j + b; if (X < 0 || Y < 0 || X >= ZN.w || Y >= ZN.h || !ZN.Z[Y * ZN.w + X]) return false; v = Math.min(v, ZN.Z[Y * ZN.w + X]); } return y < (v - 1) / 100 + ZN.top - 0.2; }; let low = null;
  S.update = (x, y, z) => { const lc = S.local(x, z), px = lc[0], py = y - G.position.y, pz = lc[1], zf = S.zoom || 1; const nl = onSt(px, py, pz); if (nl !== low) { low = S.low = nl; for (const m of S.meshes) m.geometry.setDrawRange(0, nl ? m.userData.ns : m.userData.ni); } for (const m of S.meshes) { const u = m.userData, b = u.bb, d = Math.hypot(Math.max(b[0] - px, 0, px - b[3]), Math.max(b[1] - py, 0, py - b[4]), Math.max(b[2] - pz, 0, pz - b[5])), k = u.cl === 2 ? 'l' : u.cl > 3 && u.cl < 7 ? 's' : 'a'; if (u.cl !== 6) m.renderOrder = KIT.order ? (u.cl === 2 ? -8.9 : -19 + Math.min(10, d / 8)) : 0; /* 由近到遠畫，而且比別的街區早：被擋住的點不用算顏色 */ if (u.cl === 6) { m.visible = d < 46 * zf; continue; } m.material = d < KIT.farMat * zf ? M[k] : M[k + 'f']; m.visible = u.cl > 7 ? (u.cl === 8 ? d < KIT.fine * zf : d >= KIT.fine * zf && (u.cl === 9 || d < KIT.midNear * zf)) : u.cl === 0 || u.cl === 5 || d < (u.cl === 3 ? KIT.propNear : u.cl === 2 ? 170 : u.cl === 7 ? KIT.midNear : KIT.near) * zf; } if (S.halo) S.halo.visible = KIT.uNight.value > 0.02; for (const m of S.meshes) if (m.userData.pre) m.userData.pre.visible = m.visible && (KIT.pre === 2 || (KIT.pre && m.userData.cl === 0)); };
  S.dispose = () => { for (const m of S.meshes) m.geometry.dispose(); if (S.cast) { S.cast.geometry.dispose(); S.cast.material.dispose(); } if (S.halo) { S.halo.geometry.dispose(); S.halo.material.dispose(); } for (const k in M) if (M[k]) M[k].dispose(); lm.dispose(); if (at) at.dispose(); if (G.parent) G.parent.remove(G); }; return S;
};
})();
