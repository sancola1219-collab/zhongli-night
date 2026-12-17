'use strict';
/* 快艇的水花（boat.js 用）：
   1. 尾流：螺旋槳攪出來的白色泡沫帶（會慢慢散成網狀再消失）＋ 往兩邊擴散的 V 字形波浪（有浪頭、浪谷）。
   2. 側噴水：高速時船頭兩側往外翻的水片，轉彎時外側比較大；船身水線有一圈泡沫。
   3. 水珠：一顆顆往飛行方向拉長的水滴（所有快艇共用，一次畫完）。
   4. 水柱：子彈打到水是細細一道，導彈是好幾公尺高的大水柱（一次畫完）。
   全部在晚上會變暗，跟著霧淡出。 */
(function () {
const W = G.world, FX = G.fx; if (!W || !W.ready || !W.wUnits) return;
const BF = G.boatFx = { wakes: [], stats: { col: 0, drops: 0 } };
const mob = () => !!(G.touch && G.touch.on), TAU = Math.PI * 2, cl = U.clamp, lp = U.lerp, sm = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const FOG = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog), LIT = BF.LIT = { value: 1 }, TIME = { value: 0 };
const TAIL = '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n#include <fog_fragment>\n';

/* ================= 貼圖：泡沫（網狀）、水絲 ================= */
function pix(n, fn, rep) { const d = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (j * n + i) * 4, c = fn(i / n, j / n); d[q] = cl(c[0], 0, 1) * 255; d[q + 1] = cl(c[1], 0, 1) * 255; d[q + 2] = cl(c[2] || 0, 0, 1) * 255; d[q + 3] = 255; } const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
const h2 = (i, j, s) => { const q = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); };
function worley(x, y, n, s) { const gx = x * n, gy = y * n, ix = Math.floor(gx), iy = Math.floor(gy); let f1 = 9, f2 = 9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const cx = ix + a, cy = iy + b, wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n, dx = cx + h2(wx, wy, s) - gx, dy = cy + h2(wx, wy, s + 5) - gy, d = Math.sqrt(dx * dx + dy * dy); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; } return [f1, f2 - f1]; }
function vnoise(x, y, n, s) { const gx = x * n, gy = y * n, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), H = (a, b) => h2(((a % n) + n) % n, ((b % n) + n) % n, s); return lp(lp(H(ix, iy), H(ix + 1, iy), u), lp(H(ix, iy + 1), H(ix + 1, iy + 1), u), v); }
let foamT = null, jetT = null;
const foamTex = () => foamT || (foamT = pix(256, (x, y) => { // R：泡沫密度場（邊界亮、洞是暗的），G：大塊的濃淡
  const wx = x + (vnoise(x, y, 6, 3) - 0.5) * 0.06, wy = y + (vnoise(x, y, 6, 8) - 0.5) * 0.06, a = worley(wx, wy, 9, 1), b = worley(wx, wy, 21, 2), c = vnoise(x, y, 64, 4);
  const lace = Math.max(1 - sm(0, 0.26, a[1]), (1 - sm(0, 0.3, b[1])) * 0.72); return [lace * 0.72 + c * 0.2 + vnoise(x, y, 12, 6) * 0.16, vnoise(x, y, 5, 9) * 0.6 + vnoise(x, y, 14, 11) * 0.4]; }));
const jetTex = () => jetT || (jetT = pix(128, (x, y) => { // 往 v 方向拉長的水絲和水珠
  const a = vnoise(x, y * 0.999, 32, 1) * 0.55 + vnoise(x, y, 14, 2) * 0.45, s = Math.pow(vnoise(x, (y * 0.25) % 1, 40, 5), 1.6), d = worley(x, y, 18, 3)[0]; return [a * 0.45 + s * 0.65 + (1 - sm(0.05, 0.4, d)) * 0.25, d]; }));

/* ================= 1. 尾流 ================= */
const COLS = [ // 一排 13 個點：左浪（4）、泡沫帶（5）、右浪（4）
  { k: 'L', w: 1 }, { k: 'L', w: 0.62 }, { k: 'L', w: 0.3 }, { k: 'L', w: 0 }, { k: 'C', w: 1 }, { k: 'C', w: 0.5 }, { k: 'C', w: 0 }, { k: 'C', w: -0.5 }, { k: 'C', w: -1 }, { k: 'R', w: 0 }, { k: 'R', w: 0.3 }, { k: 'R', w: 0.62 }, { k: 'R', w: 1 }];
const NC = COLS.length; let wakeMat = null;
function wakeMaterial() {
  if (wakeMat) return wakeMat;
  wakeMat = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: foamTex() }, lit: LIT, uT: TIME }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 aF; varying vec2 vUv; varying vec3 vF;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vF = aF; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    // aF：x 泡沫量、y 浪的明暗（＋浪頭、－浪谷）、z 新舊（0 剛攪出來 → 1 快散了）
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT; varying vec2 vUv; varying vec3 vF;\n#include <fog_pars_fragment>\nvoid main() { vec4 a = texture2D(map, vUv * vec2(0.9, 0.42) + vec2(0.0, uT * 0.015)), b = texture2D(map, vUv * vec2(0.37, 0.19) + vec2(0.31, -uT * 0.01)); float f = a.r * 0.72 + b.r * 0.38 + (b.g - 0.5) * 0.3, th = 1.0 - clamp(vF.x, 0.0, 1.0) * 1.05;\n' +
      'float foam = smoothstep(th, th + mix(0.42, 0.2, vF.z), f) * smoothstep(0.0, 0.1, vF.x); float sh = clamp(vF.y, -1.0, 1.0) * (0.7 + 0.6 * b.g); vec3 wv = sh > 0.0 ? vec3(0.50, 0.62, 0.62) : vec3(0.03, 0.09, 0.09); float wa = abs(sh) * 0.5; vec3 fc = mix(vec3(0.97, 0.99, 1.0), vec3(0.74, 0.82, 0.82), vF.z) * (0.86 + 0.16 * a.r); float al = max(foam * mix(0.95, 0.6, vF.z), wa); if (al < 0.012) discard; gl_FragColor = vec4(mix(wv, fc, foam) * lit, al);' + TAIL + '}' });
  return wakeMat;
}
class Wake {
  constructor(v) {
    this.v = v; this.N = mob() ? 46 : 84; this.p = []; this.d = 0; this.life = mob() ? 4.2 : 6.2; const N = this.N, g = this.g = new THREE.BufferGeometry(), n = N * NC;
    const at = (nm, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nm, a); return a; }; this.aP = at('position', 3); this.aU = at('uv', 2); this.aF = at('aF', 3);
    const I = []; for (let i = 0; i < N - 1; i++) for (let j = 0; j < NC - 1; j++) { if (j === 3 || j === 8) continue; const a = i * NC + j, b = a + 1, c = a + NC, d = c + 1; I.push(a, c, b, b, c, d); } g.setIndex(I); this.per = I.length / (N - 1);
    this.m = new THREE.Mesh(g, wakeMaterial()); this.m.frustumCulled = false; this.m.renderOrder = 3; this.m.visible = false; G.scene.add(this.m); BF.wakes.push(this);
  }
  /* 每格：記下船尾的位置；k：這一刻攪水的力道 */
  add(dt, k) {
    const v = this.v, T = v.bt, s = Math.sin(v.yaw), c = Math.cos(v.yaw), x = v.x - s * 3.15, z = v.z - c * 3.15, sp = Math.hypot(T.vx, T.vz), L = this.p[this.p.length - 1], step = Math.max(0.34, sp * this.life / (this.N - 6));
    if (L && Math.hypot(x - L.x, z - L.z) > 12) { this.p.length = 0; return; } // 被叫到別的地方：尾流斷開
    if (!L || Math.hypot(x - L.x, z - L.z) > step) { if (L) this.d += Math.hypot(x - L.x, z - L.z); if (sp > 0.5 || k > 0.1) this.p.push({ x, z, lx: c, lz: -s, sp, k, t: 0, d: this.d, tl: T.yr * sp }); if (this.p.length > this.N - 1) this.p.shift(); }
  }
  tick(dt) {
    const P = this.p, v = this.v, T = v.bt, life = this.life; for (const q of P) q.t += dt; while (P.length && P[0].t > life) P.shift();
    if (P.length < 2 || v.removed) { this.m.visible = false; if (v.removed) this.dispose(); return; }
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), hx = v.x - s * 3.15, hz = v.z - c * 3.15, sp = Math.hypot(T.vx, T.vz), L = P[P.length - 1], live = !v.dead, wy = T.wy + 0.03;
    const pts = live ? P.concat([{ x: hx, z: hz, lx: c, lz: -s, sp, k: T.wk, t: 0, d: this.d + Math.hypot(hx - L.x, hz - L.z), tl: T.yr * sp }]) : P, aP = this.aP.array, aU = this.aU.array, aF = this.aF.array; let i = 0;
    for (const q of pts) {
      if (i >= this.N) break; const t = q.t, u = t / life, fd = 1 - sm(0.62, 1, u), pl = sm(5, 12, q.sp), hw = (0.5 + 0.95 * (1 - Math.exp(-t / 1.1)) + t * 0.13) * (0.7 + 0.4 * q.k), end = i === 0 ? 0 : 1;
      const arm = 0.75 + q.sp * 0.3 * 1.55 * (1 - Math.exp(-t / 1.55)), aw = 0.55 + t * 0.62, ka = sm(1.6, 6, q.sp) * Math.exp(-t / 2.6) * fd * end, ht = (0.07 + 0.11 * pl) * Math.exp(-t / 1.7) * ka;
      for (let j = 0; j < NC; j++) {
        const C = COLS[j], o = (i * NC + j), o3 = o * 3; let l, y, f, sh;
        if (C.k === 'C') { l = C.w * hw; const m = 1 - C.w * C.w; y = 0.16 * q.k * Math.exp(-t * 2.4) * m * (0.75 + 0.35 * Math.sin(q.d * 2.3 + t * 9)); f = q.k * (0.28 + 0.95 * Math.exp(-t / 1.5)) * (0.35 + 0.65 * Math.sqrt(m)) * fd * end * (j === 4 || j === 8 ? 0.15 : 1); sh = 0.16 * q.k * Math.exp(-t / 2) * m * fd; }
        else { const sg = C.k === 'L' ? 1 : -1, w = C.w, out = cl(1 + sg * q.tl * -0.025, 0.55, 1.5); l = sg * (arm * out - aw * (1 - w)); const cr = w === 0.62 ? 1 : w === 0.3 ? -0.8 : 0; y = cr > 0 ? ht : cr < 0 ? -ht * 0.2 : 0; f = w === 0.62 ? ka * (0.75 * Math.exp(-t / 1.1) + 0.12) * (0.5 + 0.5 * pl) : w === 0.3 ? ka * 0.4 * Math.exp(-t / 0.8) : 0; sh = cr * ka * 0.8; }
        aP[o3] = q.x + q.lx * l; aP[o3 + 1] = wy + y; aP[o3 + 2] = q.z + q.lz * l; aU[o * 2] = l * 0.5; aU[o * 2 + 1] = q.d; aF[o3] = f; aF[o3 + 1] = sh; aF[o3 + 2] = cl(t / 3.2, 0, 1);
      }
      i++;
    }
    this.n = i; this.g.setDrawRange(0, Math.max(0, i - 1) * this.per); this.aP.needsUpdate = this.aU.needsUpdate = this.aF.needsUpdate = true; this.m.visible = i > 1;
  }
  dispose() { G.scene.remove(this.m); this.g.dispose(); const i = BF.wakes.indexOf(this); if (i >= 0) BF.wakes.splice(i, 1); if (this.v.bt) this.v.bt.wake = null; }
}
BF.Wake = Wake;

/* ================= 2. 側噴水＋水線泡沫（掛在船上） ================= */
let sprayGeo = null, lineGeo = null;
function buildSpray() { // u：沿船身往後 0…1、w：從船邊往外 0…1、s：左右
  const g = new THREE.BufferGeometry(), NU = mob() ? 18 : 30, NW = mob() ? 6 : 10, P = [], I = []; for (const s of [1, -1]) { const b = P.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NW; j++) P.push(i / NU, j / NW, s); for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const a = b + i * (NW + 1) + j, c = a + NW + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
BF.spray = function () {
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: jetTex() }, lit: LIT, uT: TIME, kL: { value: 0 }, kR: { value: 0 }, uP: { value: 0 }, uS: { value: 0 } }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    vertexShader: 'uniform float kL, kR, uP, uT, uS; varying vec3 vQ; varying float vK;\n#include <fog_pars_vertex>\nfloat hb(float z) { float t = clamp((z + 3.1) / 6.88, 0.0, 1.0); return 1.0 * (1.0 - pow(t, 4.6)) * (0.9 + 0.1 * smoothstep(0.0, 0.3, t)); }\n' +
      'void main() { float u = position.x, w = position.y, s = position.z, k = s > 0.0 ? kL : kR, zr = mix(2.2, 0.55, uP), z0 = mix(zr, -3.0, u), x0 = hb(z0) * 0.93; float wob = sin(u * 17.0 + uT * 23.0 + s * 2.0) * 0.5 + sin(u * 41.0 - uT * 31.0) * 0.5;\n' +
      'float reach = k * (0.35 + 1.55 * sqrt(u)) * (1.0 + 0.16 * wob), hgt = k * mix(0.62, 0.3, u) * (1.0 + 0.22 * wob); vec3 q = vec3(s * (x0 + reach * w), 0.02 + hgt * 4.0 * w * (1.0 - w * 0.93) * 0.62, z0 - w * (0.35 + 1.15 * k) * (0.5 + u)); vQ = vec3(u, w, s); vK = k; vec4 mvPosition = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT, uS; varying vec3 vQ; varying float vK;\n#include <fog_pars_fragment>\nvoid main() { float n = texture2D(map, vec2(vQ.x * 2.6 + vQ.z * 0.3 - uT * 0.9 * uS, vQ.y * 0.8 - uT * 1.5)).r, n2 = texture2D(map, vec2(vQ.x * 5.2 - uT * 1.7 * uS, vQ.y * 1.6 - uT * 2.3)).r; float e = smoothstep(0.0, 0.07, vQ.x) * (1.0 - smoothstep(0.72, 1.0, vQ.x)), th = mix(0.22, 0.78, pow(vQ.y, 0.8)); float a = smoothstep(th, th + 0.3, n * 0.65 + n2 * 0.5) * e * min(1.0, vK * 1.7) * (1.0 - vQ.y * 0.55); if (a < 0.015) discard; gl_FragColor = vec4(mix(vec3(0.80, 0.88, 0.89), vec3(1.0), n) * lit, a * 0.92);' + TAIL + '}' });
  const r = new THREE.Mesh(sprayGeo || (sprayGeo = buildSpray()), m); r.frustumCulled = false; r.renderOrder = 4; r.visible = false; return r;
};
let lineMat = null;
BF.line = function () { // 船身水線外的一圈細泡沫（停著也有）
  const BM = G.boatMdl; if (!lineGeo) { const P = [], A = [], I = [], n = 40, half = t => BM.beam(t) * (0.9 - 0.16 * t) + 0.0; for (let i = 0; i <= n * 2; i++) { const s = i <= n ? 1 : -1, t = i <= n ? i / n : 2 - i / n, z = BM.zOf(t) * (t > 0.9 ? 0.985 : 1), x = half(Math.min(1, t)) * s, o = 0.14 + 0.05 * Math.sin(i * 1.7); P.push(x * 0.94, 0, z, x + s * o * (t > 0.96 ? 0.3 : 1), 0, z + (t > 0.94 ? o * 0.5 : 0)); A.push(i * 0.22, 0, i * 0.22, 1); if (i < n * 2) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(A, 2)); lineGeo.setIndex(I); }
  lineMat = lineMat || new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: foamTex() }, lit: LIT, uT: TIME }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT; varying vec2 vUv;\n#include <fog_pars_fragment>\nvoid main() { float f = texture2D(map, vec2(vUv.x * 0.45, vUv.y * 0.12 + sin(uT * 0.7) * 0.02)).r, e = 1.0 - vUv.y; float a = smoothstep(0.42, 0.8, f * 0.8 + e * 0.45) * smoothstep(0.0, 0.35, e) * 0.6; if (a < 0.015) discard; gl_FragColor = vec4(vec3(0.86, 0.92, 0.92) * lit, a);' + TAIL + '}' });
  const m = new THREE.Mesh(lineGeo, lineMat); m.renderOrder = 3; return m;
};

/* ================= 3. 水珠 ================= */
let DR = null;
function initDrops() {
  if (DR || !G.scene) return !!DR; const N = mob() ? 420 : 1100, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }, iP = at('iP', 4), iV = at('iV', 4); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { lit: LIT }), transparent: true, depthWrite: false, fog: true,
    vertexShader: 'attribute vec4 iP; attribute vec4 iV; varying vec2 vC; varying float vA;\n#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = viewMatrix * vec4(iP.xyz, 1.0); vec3 vv = mat3(viewMatrix) * iV.xyz; float sp = length(vv.xy); vec2 d = sp > 0.05 ? vv.xy / sp : vec2(0.0, 1.0), q = vec2(-d.y, d.x); float ln = iP.w * (1.0 + min(5.0, sp * 0.22)); mvPosition.xy += q * position.x * iP.w + d * position.y * ln; vC = position.xy; vA = iV.w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform float lit; varying vec2 vC; varying float vA;\n#include <fog_pars_fragment>\nvoid main() { float r = dot(vC, vC); if (r > 1.0) discard; float a = (1.0 - r) * vA, c = smoothstep(0.75, 0.0, r); gl_FragColor = vec4(mix(vec3(0.66, 0.78, 0.80), vec3(1.0), c) * lit, min(1.0, a * 1.35));' + TAIL + '}' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; G.scene.add(mesh); DR = { N, g, iP, iV, mesh, L: [] }; return true;
}
/* 一顆水珠：wy 掉回這個高度就消失（大顆的會點出小漣漪） */
BF.drop = function (x, y, z, vx, vy, vz, size, wy, a) { if (!DR && !initDrops()) return; const L = DR.L; if (L.length >= DR.N) L.shift(); L.push({ x, y, z, vx, vy, vz, s: size, wy, a: a || 0.8, t: 0 }); BF.stats.drops++; };
function tickDrops(dt) {
  if (!DR) return; const L = DR.L, A = DR.iP.array, B = DR.iV.array; let w = 0; const dr = Math.exp(-dt * 0.55);
  for (let i = 0; i < L.length; i++) { const q = L[i]; q.t += dt; q.vy -= 9.8 * dt; q.vx *= dr; q.vz *= dr; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < q.wy || q.t > 4) continue; A[w * 4] = q.x; A[w * 4 + 1] = q.y; A[w * 4 + 2] = q.z; A[w * 4 + 3] = q.s; B[w * 4] = q.vx; B[w * 4 + 1] = q.vy; B[w * 4 + 2] = q.vz; B[w * 4 + 3] = q.a * Math.min(1, q.t * 14); L[w++] = q; }
  L.length = w; DR.g.instanceCount = w; DR.mesh.visible = w > 0; if (w) { DR.iP.needsUpdate = DR.iV.needsUpdate = true; DR.iP.updateRange.count = DR.iV.updateRange.count = w * 4; }
}

/* ================= 4. 水柱 ================= */
let CO = null; const NCOL = 34;
function initCols() {
  if (CO || !G.scene) return !!CO; const g = new THREE.InstancedBufferGeometry(), P = [], I = [], SEG = mob() ? 14 : 22, RW = 9; // 兩層：x 角度 0…1、y 高度 0…1、z 層（0 中間的水柱、1 外面翻開的水冠、2 第二圈）
  for (let k = 0; k < 3; k++) { const b = P.length / 3; for (let i = 0; i <= SEG; i++) for (let j = 0; j <= RW; j++) P.push(i / SEG, j / RW, k); for (let i = 0; i < SEG; i++) for (let j = 0; j < RW; j++) { const a = b + i * (RW + 1) + j, c = a + RW + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const iA = new THREE.InstancedBufferAttribute(new Float32Array(NCOL * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(NCOL * 3), 3); iA.setUsage(THREE.DynamicDrawUsage); iB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: jetTex() }, lit: LIT }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    // iA：x y z 大小 k；iB：時間 0…1、亂數、類型
    vertexShader: 'attribute vec4 iA; attribute vec3 iB; varying vec4 vQ; varying float vL;\n#include <fog_pars_vertex>\nfloat n1(float a) { return sin(a * 3.0 + iB.y * 9.0) * 0.5 + sin(a * 7.0 - iB.y * 23.0) * 0.32 + sin(a * 13.0 + iB.y * 41.0) * 0.18; }\n' +
      'void main() { float a = position.x * 6.2831853, h = position.y, L = position.z, t = iB.x, k = iA.w, jag = n1(position.x * 6.2831853); float up = 4.0 * (t * 0.92 + 0.04) * (1.0 - (t * 0.92 + 0.04)), H, r; if (L < 0.5) { H = k * 1.45 * up * (1.0 + 0.2 * jag); r = k * (0.11 + 0.1 * t + 0.16 * pow(h, 2.2) * (0.5 + t * 1.6) + 0.05 * jag * h); } else if (L < 1.5) { float t2 = min(1.0, t * 1.25), u2 = 4.0 * (t2 * 0.9 + 0.06) * (1.0 - (t2 * 0.9 + 0.06)); H = k * 0.72 * u2 * (1.0 + 0.4 * jag); r = k * (0.2 + 0.34 * t2 + h * h * (0.2 + 0.75 * t2) + 0.06 * jag * h); } else { float t3 = min(1.0, t * 1.5); H = k * 0.3 * 4.0 * t3 * (1.0 - t3 * 0.98) * (1.0 + 0.5 * jag); r = k * (0.34 + 0.85 * t3 + h * 0.4 * t3); }\n' +
      'vec3 q = iA.xyz + vec3(cos(a) * r, h * H, sin(a) * r); vQ = vec4(position.x, h, t, L); vL = k; vec4 mvPosition = viewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit; varying vec4 vQ; varying float vL;\n#include <fog_pars_fragment>\nvoid main() { float n = texture2D(map, vec2(vQ.x * 3.0 + vQ.w * 0.37, vQ.y * 0.9 * min(2.0, 0.7 + vL * 0.2) - vQ.z * 1.3)).r, n2 = texture2D(map, vec2(vQ.x * 6.0, vQ.y * 2.0 - vQ.z * 2.0 + vQ.w * 0.2)).r; float th = mix(0.12, 0.85, pow(vQ.y, 1.25)) + vQ.z * vQ.z * 0.5; float a = smoothstep(th, th + 0.28, n * 0.62 + n2 * 0.52) * (1.0 - smoothstep(0.7, 1.0, vQ.z)) * smoothstep(1.0, 0.82, vQ.y); if (a < 0.015) discard; gl_FragColor = vec4(mix(vec3(0.70, 0.80, 0.81), vec3(1.0), clamp(n * 0.8 + vQ.y * 0.35, 0.0, 1.0)) * lit, a * 0.95);' + TAIL + '}' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; G.scene.add(mesh); CO = { g, iA, iB, mesh, L: [] }; return true;
}
/* 水柱：k＝高度（公尺）的大概（0.8 子彈 ～ 7 導彈） */
BF.column = function (x, z, wy, k, o) {
  if (!initCols()) return null; o = o || {}; const far = G.camera ? Math.hypot(x - G.camera.position.x, z - G.camera.position.z) : 0, dens = (mob() ? 0.5 : 1) * (far < 40 ? 1 : far < 110 ? 0.6 : 0.3), big = k > 2.5;
  if (CO.L.length >= NCOL) CO.L.shift(); const q = { x, z, y: wy, k, t: 0, life: 0.62 + Math.sqrt(k) * 0.52, r: Math.random() }; CO.L.push(q); BF.stats.col++; BF.lastCol = q;
  const n = Math.round((big ? 60 + k * 13 : 9 + k * 10) * dens), g = 9.8, v0 = Math.sqrt(2 * g * k * 1.25);
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, jet = Math.random() < 0.55, vy = v0 * (jet ? U.rand(0.55, 1.12) : U.rand(0.35, 0.75)), vh = jet ? U.rand(0.02, 0.2) * v0 : U.rand(0.2, 0.55) * v0, r = k * U.rand(0.02, 0.14); BF.drop(x + Math.cos(a) * r, wy + 0.05, z + Math.sin(a) * r, Math.cos(a) * vh + (o.vx || 0), vy, Math.sin(a) * vh + (o.vz || 0), big ? U.rand(0.025, 0.085) : U.rand(0.012, 0.032), wy, 0.85); }
  const S = G.swim; if (S && S.ring) { if (big) { S.ring(x, z, wy, k * 1.15, 0.95, true, 3.4); S.ring(x, z, wy, k * 2.4, 0.85, false, 2.6); setTimeout(() => S.ring(x, z, wy, k * 1.7, 0.6, false, 2.4), 260); } else if (!(BF.rT > G.t) || BF.rT - G.t > 1) { BF.rT = G.t + 0.07; S.ring(x, z, wy, 0.75 + k * 0.6, 0.6, false, 1.0); } }
  if (big && G.vfx) for (let i = 0; i < Math.round((10 + k * 2) * dens); i++) { const a = Math.random() * TAU, h = Math.random(); G.vfx.puff('mist', { x: x + Math.cos(a) * k * 0.12, y: wy + 0.4 + h * k * 0.5, z: z + Math.sin(a) * k * 0.12, vx: Math.cos(a) * U.rand(0.6, 2.4), vy: U.rand(0.5, 2.6) * Math.sqrt(k) * h, vz: Math.sin(a) * U.rand(0.6, 2.4), grav: 1.6, drag: 1.1, life: U.rand(1.3, 2.6), s0: k * 0.16, s1: k * U.rand(0.42, 0.75), a0: 0.42, a1: 0, c0: 0xeaf1f1, c1: 0xdfe8e8, fadeIn: 0.1, vr: U.rand(-0.5, 0.5), delay: U.rand(0, 0.35) }); }
  const vol = Sfx.vol(x, z); if (big) { Sfx.noise(1.5, 0.75 * vol + 0.05, 520, 'lowpass'); Sfx.noise(2.0, 0.4 * vol, 1900, 'highpass'); setTimeout(() => Sfx.noise(1.3, 0.3 * vol, 1400, 'lowpass'), 700); } else if (!(BF.sT > G.t) || BF.sT - G.t > 1) { BF.sT = G.t + 0.06; Sfx.noise(0.16, 0.2 * vol, 1500, 'lowpass'); }
  return q;
};
function tickCols(dt) {
  if (!CO) return; const L = CO.L, A = CO.iA.array, B = CO.iB.array; let w = 0;
  for (let i = 0; i < L.length; i++) { const q = L[i]; q.t += dt; if (q.t >= q.life) continue; A[w * 4] = q.x; A[w * 4 + 1] = q.y; A[w * 4 + 2] = q.z; A[w * 4 + 3] = q.k; B[w * 3] = q.t / q.life; B[w * 3 + 1] = q.r; B[w * 3 + 2] = 0; L[w++] = q; }
  L.length = w; CO.g.instanceCount = w; CO.mesh.visible = w > 0; if (w) CO.iA.needsUpdate = CO.iB.needsUpdate = true;
}
BF.cols = () => CO ? CO.L : []; BF.drops = () => DR ? DR.L : [];
/* 從船身某一點噴出水珠（船的座標） */
BF.tick = function (dt) { TIME.value = (TIME.value + dt) % 1000; LIT.value = 0.2 + 0.8 * (G.dayF === undefined ? 1 : G.dayF); for (const w of BF.wakes.slice()) w.tick(dt); tickDrops(dt); tickCols(dt); };
})();
