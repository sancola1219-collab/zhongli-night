'use strict';
/* 快艇的水花（boat.js 用）：
   1. 尾流：螺旋槳攪出來的白浪（一團團，慢慢散成一塊塊，底下的水混了氣泡變成淡青色）＋ 往兩邊擴散的 V 字形波浪（有浪頭、浪谷）。
   2. 側噴水：高速時船身兩側往外翻的水片（低的一層往外鋪、高的一層往上揚），轉彎時外側比較大；船身水線有一圈泡沫。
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
const foamTex = () => foamT || (foamT = pix(mob() ? 128 : 256, (x, y) => { // R：泡沫密度（雲狀的團塊，中間有被拉扯開的洞）、G：大塊的濃淡、B：細泡泡
  const wx = x + (vnoise(x, y, 4, 3) - 0.5) * 0.22 + (vnoise(x, y, 13, 13) - 0.5) * 0.07, wy = y + (vnoise(x, y, 4, 8) - 0.5) * 0.22 + (vnoise(x, y, 13, 18) - 0.5) * 0.07, fb = vnoise(wx, wy, 6, 21) * 0.42 + vnoise(wx, wy, 13, 22) * 0.28 + vnoise(x, y, 31, 23) * 0.18 + vnoise(x, y, 67, 24) * 0.12;
  const hole = sm(0.12, 0.55, worley(wx, wy, 7, 1)[0]) * 0.6 + sm(0.15, 0.6, worley(wx, wy, 16, 2)[0]) * 0.4; return [(fb - 0.22) * 0.69 + hole * 0.42, (vnoise(x, y, 3, 9) * 0.5 + vnoise(x, y, 7, 11) * 0.32 + vnoise(x, y, 17, 12) * 0.18 - 0.2) * 1.6, (1 - sm(0.12, 0.55, worley(x, y, 46, 7)[0])) * 0.6 + (mob() ? 0.16 : (1 - sm(0.1, 0.6, worley(x, y, 90, 9)[0])) * 0.4)]; }));
const jetTex = () => jetT || (jetT = pix(128, (x, y) => { // 往 v 方向拉長的水絲和水珠
  const a = vnoise(x, y * 0.999, 32, 1) * 0.55 + vnoise(x, y, 14, 2) * 0.45, s = Math.pow(vnoise(x, (y * 0.25) % 1, 40, 5), 1.6), d = worley(x, y, 18, 3)[0]; return [a * 0.45 + s * 0.65 + (1 - sm(0.05, 0.4, d)) * 0.25, d]; }));

/* ================= 1. 尾流 ================= */
const COLS = [ // 一排 15 個點：左浪（4）、泡沫帶（7，邊上多兩個點，邊緣才淡得開，不會一條直線切齊）、右浪（4）
  { k: 'L', w: 1 }, { k: 'L', w: 0.62 }, { k: 'L', w: 0.3 }, { k: 'L', w: 0 }, { k: 'C', w: 1 }, { k: 'C', w: 0.72 }, { k: 'C', w: 0.4 }, { k: 'C', w: 0 }, { k: 'C', w: -0.4 }, { k: 'C', w: -0.72 }, { k: 'C', w: -1 }, { k: 'R', w: 0 }, { k: 'R', w: 0.3 }, { k: 'R', w: 0.62 }, { k: 'R', w: 1 }];
const NC = COLS.length; let wakeMat = null;
function wakeMaterial() {
  if (wakeMat) return wakeMat;
  wakeMat = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: foamTex() }, lit: LIT, uT: TIME }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aF; varying vec2 vUv; varying vec4 vF;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vF = aF; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    // aF：x 泡沫量、y 浪的明暗（＋浪頭、－浪谷）、z 新舊（0 剛攪出來 → 1 快散了）、w 水裡的氣泡（淡青色）
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT; varying vec2 vUv; varying vec4 vF;\n#include <fog_pars_fragment>\nvoid main() { vec3 a = texture2D(map, vUv * vec2(0.62, 0.2) + vec2(0.0, uT * 0.012)).rgb, b = texture2D(map, vUv * vec2(1.5, 0.62) + vec2(0.2, -uT * 0.02)).rgb, c = texture2D(map, vUv * vec2(0.29, 0.083) + vec2(0.37, 0.0)).rgb; float D = clamp(vF.x, 0.0, 1.1), f = a.r * 0.46 + b.r * 0.34 + c.g * 0.3 + (b.b - 0.4) * 0.1, th = mix(1.0, 0.12, pow(D, 0.75));\n' +
      'float foam = smoothstep(th, th + mix(0.34, 0.2, vF.z), f) * smoothstep(0.02, 0.34, D) * 0.96, milk = smoothstep(0.0, 1.0, clamp(vF.w, 0.0, 1.0)) * (0.45 + 0.55 * c.g) * 0.7, sh = clamp(vF.y, -1.0, 1.0), wa = abs(sh) * (0.35 + 0.3 * c.g); vec3 wv = sh > 0.0 ? vec3(0.46, 0.60, 0.60) : vec3(0.03, 0.10, 0.10), fc = vec3(0.97, 0.99, 1.0) * (0.72 + 0.32 * b.r + 0.1 * (b.b - 0.4)); float al = 1.0 - (1.0 - foam) * (1.0 - milk) * (1.0 - wa); if (al < 0.012) discard; gl_FragColor = vec4((fc * foam + (1.0 - foam) * (vec3(0.40, 0.62, 0.61) * milk + (1.0 - milk) * wv * wa)) / al * lit, al);' + TAIL + '}' });
  return wakeMat;
}
class Wake {
  constructor(v) {
    this.v = v; this.N = mob() ? 46 : 84; this.p = []; this.d = 0; this.life = mob() ? 4.2 : 6.2; const N = this.N, g = this.g = new THREE.BufferGeometry(), n = N * NC;
    const at = (nm, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nm, a); return a; }; this.aP = at('position', 3); this.aU = at('uv', 2); this.aF = at('aF', 4);
    const I = []; for (let i = 0; i < N - 1; i++) for (let j = 0; j < NC - 1; j++) { if (COLS[j].k !== COLS[j + 1].k) continue; const a = i * NC + j, b = a + 1, c = a + NC, d = c + 1; I.push(a, c, b, b, c, d); } g.setIndex(I); this.per = I.length / (N - 1);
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
      if (i >= this.N) break; const t = q.t, u = t / life, fd = 1 - sm(0.62, 1, u), pl = sm(5, 12, q.sp), hw = (0.62 + 1.05 * (1 - Math.exp(-t / 1.2)) + t * 0.16) * (0.7 + 0.4 * q.k), kk = Math.pow(Math.max(0, q.k), 0.62), end = i === 0 ? 0 : 1;
      const arm = 0.75 + q.sp * 0.3 * 1.55 * (1 - Math.exp(-t / 1.55)), aw = 0.55 + t * 0.62, ka = sm(1.6, 6, q.sp) * Math.exp(-t / 2.6) * fd * end, ht = (0.07 + 0.11 * pl) * Math.exp(-t / 1.7) * ka;
      for (let j = 0; j < NC; j++) {
        const C = COLS[j], o = (i * NC + j), o3 = o * 3, o4 = o * 4; let l, y, f, sh, mk = 0;
        if (C.k === 'C') { l = C.w * hw; const m = 1 - C.w * C.w, e = sm(1, 0.4, Math.abs(C.w)); /* 邊緣慢慢淡掉 */ y = 0.16 * q.k * Math.exp(-t * 2.4) * m * (0.75 + 0.35 * Math.sin(q.d * 2.3 + t * 9)); f = kk * (0.16 + Math.exp(-t / 1.7)) * e * fd * end; sh = 0.1 * kk * Math.exp(-t / 2) * m * fd; mk = kk * (0.25 + 0.75 * Math.exp(-t / 2.6)) * e * e * fd * end; }
        else { const sg = C.k === 'L' ? 1 : -1, w = C.w, out = cl(1 + sg * q.tl * -0.025, 0.55, 1.5); l = sg * (arm * out - aw * (1 - w)); const cr = w === 0.62 ? 1 : w === 0.3 ? -0.8 : 0; y = cr > 0 ? ht : cr < 0 ? -ht * 0.2 : 0; f = w === 0.62 ? ka * (0.8 * Math.exp(-t / 1.2) + 0.1) * (0.45 + 0.55 * pl) : w === 0.3 ? ka * 0.3 * Math.exp(-t / 0.8) : 0; sh = cr * ka * (cr < 0 ? 0.5 * cl(1 - Math.abs(q.tl) * 0.06, 0.15, 1) : 0.8); } /* 浪谷暗帶：轉彎時內側會疊好幾層，越急越淡 */
        aP[o3] = q.x + q.lx * l; aP[o3 + 1] = wy + y; aP[o3 + 2] = q.z + q.lz * l; aU[o * 2] = l * 0.5; aU[o * 2 + 1] = q.d; aF[o4] = f; aF[o4 + 1] = sh; aF[o4 + 2] = cl(t / 3.2, 0, 1); aF[o4 + 3] = mk;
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
function buildSpray() { // u：沿船身往後 0…1、w：從船邊往外 0…1、s：左右（±1 低的一層往外鋪、±2 高的一層往上揚）
  const g = new THREE.BufferGeometry(), NU = mob() ? 18 : 30, NW = mob() ? 6 : 10, P = [], I = []; for (const s of [1, -1, 2, -2]) { const b = P.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NW; j++) P.push(i / NU, j / NW, s); for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const a = b + i * (NW + 1) + j, c = a + NW + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
BF.spray = function () {
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: jetTex() }, lit: LIT, uT: TIME, kL: { value: 0 }, kR: { value: 0 }, uP: { value: 0 }, uS: { value: 0 } }), transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    vertexShader: 'uniform float kL, kR, uP, uT, uS; varying vec3 vQ; varying float vK;\n#include <fog_pars_vertex>\nfloat hb(float z) { float t = clamp((z + 3.1) / 6.88, 0.0, 1.0); return 1.0 * (1.0 - pow(t, 4.6)) * (0.9 + 0.1 * smoothstep(0.0, 0.3, t)); }\n' +
      'void main() { float u = position.x, w = position.y, s = sign(position.z), hi = step(1.5, abs(position.z)), k = s > 0.0 ? kL : kR, zr = mix(2.3, 1.1, uP) - hi * 0.15, z0 = mix(zr, -3.05, u), x0 = hb(z0) * 0.93; float wob = sin(u * 17.0 + uT * 23.0 + position.z * 2.0) * 0.5 + sin(u * 41.0 - uT * 31.0 + hi * 2.0) * 0.5;\n' +
      'float reach = k * mix(0.45 + 1.9 * sqrt(u), 0.3 + 1.15 * sqrt(u), hi) * (1.0 + 0.14 * wob), hgt = k * mix(mix(0.5, 0.3, u), mix(1.05, 0.66, u), hi) * smoothstep(-0.05, 0.5, u) * (1.0 + 0.2 * wob); vec3 q = vec3(s * (x0 + reach * w), 0.02 + hgt * 4.0 * w * (1.0 - w * 0.96), z0 - w * (0.35 + 1.3 * k) * (0.5 + u)); vQ = vec3(u, w, position.z); vK = k; vec4 mvPosition = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT, uS; varying vec3 vQ; varying float vK;\n#include <fog_pars_fragment>\nvoid main() { float n = texture2D(map, vec2(vQ.x * 2.6 + vQ.z * 0.3 - uT * 0.9 * uS, vQ.y * 0.8 - uT * 1.5)).r, n2 = texture2D(map, vec2(vQ.x * 5.2 - uT * 1.7 * uS, vQ.y * 1.6 - uT * 2.3)).r; float hi = step(1.5, abs(vQ.z)), e = smoothstep(0.0, 0.22 + 0.12 * n, vQ.x) * (1.0 - smoothstep(0.68, 1.0, vQ.x)), kk = min(1.0, vK * 1.9), th = mix(mix(-0.05, 0.06, hi), 0.78, pow(vQ.y, mix(1.7, 1.35, hi))) + (1.0 - kk) * 0.2; float f = n * 0.62 + n2 * 0.5, a = smoothstep(th, th + 0.24, f) * e * kk * (1.0 - vQ.y * vQ.y * 0.45) * mix(1.0, 0.85, hi); if (a < 0.015) discard; gl_FragColor = vec4(mix(vec3(0.66, 0.77, 0.79), vec3(1.0), smoothstep(0.25, 0.75, f)) * lit, a * 0.95);' + TAIL + '}' });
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
      'void main() { float a = position.x * 6.2831853, h = position.y, L = position.z, t = iB.x, k = iA.w, jag = n1(position.x * 6.2831853); float up = 4.0 * (t * 0.92 + 0.04) * (1.0 - (t * 0.92 + 0.04)), H, r; if (L < 0.5) { H = k * 1.45 * up * (1.0 + 0.2 * jag); r = k * (0.11 + 0.1 * t + 0.16 * pow(h, 2.2) * (0.5 + t * 1.6) + 0.05 * jag * h); } else if (L < 1.5) { float t2 = min(1.0, t * 1.25), u2 = 4.0 * (t2 * 0.9 + 0.06) * (1.0 - (t2 * 0.9 + 0.06)); H = k * 0.72 * u2 * (1.0 + 0.4 * jag); r = k * (0.2 + 0.34 * t2 + h * h * (0.2 + 0.75 * t2) + 0.06 * jag * h); } else { float t3 = min(1.0, t * 1.5); H = k * 0.24 * 4.0 * t3 * (1.0 - t3 * 0.98) * (1.0 + 0.5 * jag); r = k * (0.3 + 0.42 * t3 + h * 0.3 * t3 + 0.03 * jag); }\n' +
      'vec3 q = iA.xyz + vec3(cos(a) * r, h * H, sin(a) * r); vQ = vec4(position.x, h, t, L); vL = k; vec4 mvPosition = viewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit; varying vec4 vQ; varying float vL;\n#include <fog_pars_fragment>\nvoid main() { float n = texture2D(map, vec2(vQ.x * 3.0 + vQ.w * 0.37, vQ.y * 0.9 * min(2.0, 0.7 + vL * 0.2) - vQ.z * 1.3)).r, n2 = texture2D(map, vec2(vQ.x * 6.0, vQ.y * 2.0 - vQ.z * 2.0 + vQ.w * 0.2)).r; float th = mix(0.12, 0.85, pow(vQ.y, 1.25)) + vQ.z * vQ.z * 0.5; float a = smoothstep(th, th + 0.28, n * 0.62 + n2 * 0.52) * (1.0 - smoothstep(0.7, 1.0, vQ.z)) * smoothstep(1.0, 0.82, vQ.y) * (vQ.w < 0.5 ? 1.0 : smoothstep(0.0, 0.16, vQ.y)) * (vQ.w < 1.5 ? 1.0 : 1.0 - smoothstep(0.3, 0.62, vQ.z)); if (a < 0.015) discard; gl_FragColor = vec4(mix(vec3(0.70, 0.80, 0.81), vec3(1.0), clamp(n * 0.8 + vQ.y * 0.35, 0.0, 1.0)) * lit, a * 0.95);' + TAIL + '}' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; G.scene.add(mesh); CO = { g, iA, iB, mesh, L: [] }; return true;
}
/* 白色的水霧團：一半用柔的白團，一半用有明暗的煙團（煙的貼圖是深灰色的，顏色調亮才會是白的） */
BF.white = function (o, k) { if (!G.vfx) return null; const soft = Math.random() < 0.55; if (soft) { o.tile = Math.random() * 4 | 0; o.a0 *= 0.8; } const p = G.vfx.puff('smoke', o); if (p && !soft) for (const c of new Set([p.C0, p.C1, p.C2])) for (let i = 0; i < 3; i++) c[i] *= k || 3.4; return p; };
/* 水柱：k＝高度（公尺）的大概（0.8 子彈 ～ 10 導彈） */
BF.column = function (x, z, wy, k, o) {
  if (!initCols()) return null; o = o || {}; const far = G.camera ? Math.hypot(x - G.camera.position.x, z - G.camera.position.z) : 0, dens = (mob() ? 0.5 : 1) * (far < 40 ? 1 : far < 110 ? 0.6 : 0.3), big = k > 2.5;
  if (CO.L.length >= NCOL) CO.L.shift(); const q = { x, z, y: wy, k, t: 0, life: 0.62 + Math.sqrt(k) * 0.52, r: Math.random() }; CO.L.push(q); BF.stats.col++; BF.lastCol = q;
  const n = Math.round((big ? 60 + k * 13 : 9 + k * 10) * dens), g = 9.8, v0 = Math.sqrt(2 * g * k * 1.25);
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, jet = Math.random() < 0.55, vy = v0 * (jet ? U.rand(0.55, 1.12) : U.rand(0.35, 0.75)), vh = jet ? U.rand(0.02, 0.2) * v0 : U.rand(0.2, 0.55) * v0, r = k * U.rand(0.02, 0.14); BF.drop(x + Math.cos(a) * r, wy + 0.05, z + Math.sin(a) * r, Math.cos(a) * vh + (o.vx || 0), vy, Math.sin(a) * vh + (o.vz || 0), big ? U.rand(0.03, 0.11) : U.rand(0.012, 0.032), wy, 0.85); }
  const S = G.swim; if (S && S.ring) { if (big) { S.ring(x, z, wy, k * 1.15, 0.95, true, 3.4); S.ring(x, z, wy, k * 2.4, 0.85, false, 2.6); setTimeout(() => S.ring(x, z, wy, k * 1.7, 0.6, false, 2.4), 260); } else if (!(BF.rT > G.t) || BF.rT - G.t > 1) { BF.rT = G.t + 0.07; S.ring(x, z, wy, 0.75 + k * 0.6, 0.6, false, 1.0); } }
  if (big && G.vfx) {
    const c0 = 0xf4f8f8, c1 = 0xe2ebeb, nj = Math.round((20 + k * 3.6) * dens); // 噴上去再塌下來的白色水團：中間一根又高又密，旁邊一圈往外翻
    for (let i = 0; i < nj; i++) { const h = (i + Math.random()) / nj, a = Math.random() * TAU, vy = v0 * (0.3 + 0.72 * h) * U.rand(0.92, 1.06), tf = 2 * vy / g, vh = U.rand(0.1, 1) * (1.5 - h) * Math.sqrt(k) * 0.42; BF.white({ x: x + Math.cos(a) * k * 0.05, y: wy + 0.1, z: z + Math.sin(a) * k * 0.05, vx: Math.cos(a) * vh, vy, vz: Math.sin(a) * vh, drag: 0.12, grav: g, life: tf * U.rand(0.86, 1), s0: k * 0.08, s1: k * U.rand(0.26, 0.42) * (1.15 - h * 0.45), a0: 0.95, a1: 0.05, c0, c1, vr: U.rand(-1.6, 1.6), fadeIn: 0.03, delay: U.rand(0, 0.1) }); }
    const nr = Math.round((14 + k * 2) * dens); for (let i = 0; i < nr; i++) { const a = i / nr * TAU + U.rand(-0.15, 0.15), vy = v0 * U.rand(0.28, 0.55), vh = v0 * U.rand(0.16, 0.36); BF.white({ x: x + Math.cos(a) * k * 0.09, y: wy + 0.1, z: z + Math.sin(a) * k * 0.09, vx: Math.cos(a) * vh, vy, vz: Math.sin(a) * vh, drag: 0.25, grav: g, life: 2 * vy / g * U.rand(0.9, 1.05), s0: k * 0.06, s1: k * U.rand(0.2, 0.3), a0: 0.85, a1: 0.05, c0, c1, vr: U.rand(-1.6, 1.6), fadeIn: 0.04 }); }
    BF.patch(x, z, wy, k * 0.45, 5 + k * 0.5);
  }
  if (big && G.vfx) for (let i = 0; i < Math.round((10 + k * 2) * dens); i++) { const a = Math.random() * TAU, h = Math.random(); G.vfx.puff('mist', { x: x + Math.cos(a) * k * 0.12, y: wy + 0.4 + h * k * 0.5, z: z + Math.sin(a) * k * 0.12, vx: Math.cos(a) * U.rand(0.6, 2.4), vy: U.rand(0.5, 2.6) * Math.sqrt(k) * h, vz: Math.sin(a) * U.rand(0.6, 2.4), grav: 1.6, drag: 1.1, life: U.rand(1.3, 2.6), s0: k * 0.16, s1: k * U.rand(0.42, 0.75), a0: 0.42, a1: 0, c0: 0xeaf1f1, c1: 0xdfe8e8, fadeIn: 0.1, vr: U.rand(-0.5, 0.5), delay: U.rand(0, 0.35) }); }
  const vol = Sfx.vol(x, z); if (big) { Sfx.noise(1.5, 0.75 * vol + 0.05, 520, 'lowpass'); Sfx.noise(2.0, 0.4 * vol, 1900, 'highpass'); setTimeout(() => Sfx.noise(1.3, 0.3 * vol, 1400, 'lowpass'), 700); } else if (!(BF.sT > G.t) || BF.sT - G.t > 1) { BF.sT = G.t + 0.06; Sfx.noise(0.16, 0.2 * vol, 1500, 'lowpass'); }
  return q;
};
/* 水上的爆炸：閃光、一小團火球、很高的白色水柱（沒有焦痕、塵土、石塊）；船炸掉才有黑煙和往外噴的火 */
BF.boom = function (x, y, z, wy, R, o) {
  const VF = G.vfx, s = R / 7, boat = o.kind === 'car' || o.kind === 'tanker' || o.kind === 'big', far = G.camera ? Math.hypot(x - G.camera.position.x, z - G.camera.position.z) : 0, L = (mob() ? 0.5 : 1) * (far < 60 ? 1 : far < 150 ? 0.6 : 0.3), N = n => Math.max(1, Math.round(n * L)), big = s > 1.4; y = Math.max(wy + 0.3, y);
  VF.stats.boom++; VF.lastBoom = { x, y, z, R, big, low: true, kind: o.kind || null, t: G.t, water: true }; VF.boomLog.push(VF.lastBoom); if (VF.boomLog.length > 16) VF.boomLog.shift();
  VF.puff('flare', { x, y: y + 0.4 * s, z, life: 0.14, s0: 3 * s, s1: 13 * s, a0: 1, a1: 0, drag: 0, c0: 0xffffff, c1: 0xffe2b8, must: true }); VF.puff('flare', { x, y: y + 0.5 * s, z, life: 0.34, s0: 4 * s, s1: 8 * s, a0: 0.55, a1: 0, drag: 0, c0: 0xffc070, c1: 0xff6a20, must: true }); if (VF.light) VF.light(x, y + 1.5 * s, z, 10 * Math.min(1.8, s), 24 + R * 4, 0.6);
  for (let i = 0; i < N(boat ? 20 : 9); i++) { const a = Math.random() * TAU, up = Math.random(), sp = U.rand(2, 6) * s; VF.puff('fire', { x, y: y + U.rand(0, 0.5), z, vx: Math.cos(a) * sp * (1 - up * 0.5), vy: up * sp + 1.5, vz: Math.sin(a) * sp * (1 - up * 0.5), drag: 2.8, buoy: 2.5, life: boat ? U.rand(0.5, 1.05) : U.rand(0.22, 0.45), s0: U.rand(0.8, 1.5) * s, s1: U.rand(2.2, boat ? 4.6 : 3.4) * s, a0: 0.95, a1: 0, c0: 0xfffbe8, c1: 0xffa030, c2: 0x8a1c04, mid: 0.3, vr: U.rand(-2.5, 2.5) }); }
  if (boat) for (let i = 0; i < N(16); i++) { const a = Math.random() * TAU, r = U.rand(0, 1) * s; VF.puff('smoke', { x: x + Math.cos(a) * r, y: y + U.rand(0.4, 1.6), z: z + Math.sin(a) * r, vx: Math.cos(a) * U.rand(0.3, 1.4), vy: U.rand(2.5, 6), vz: Math.sin(a) * U.rand(0.3, 1.4), drag: 0.6, buoy: 0.5, life: U.rand(3, 6), s0: U.rand(1.2, 2.2) * s, s1: U.rand(4.5, 8) * s, a0: 0.75, a1: 0, c0: 0x191512, c1: 0x504a44, c2: 0x9a958e, mid: 0.4, vr: U.rand(-0.4, 0.4), delay: U.rand(0.1, 0.5), fadeIn: 0.05 }); }
  for (let i = 0; i < N(boat ? 44 : 22); i++) { const a = Math.random() * TAU, el = U.rand(0, 1.2), sp = U.rand(7, 22); VF.puff('spark', { x, y: y + 0.3, z, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.sin(a) * Math.cos(el) * sp, grav: 9.8, drag: 1.1, life: U.rand(0.3, 1), s0: U.rand(0.05, 0.1), s1: 0.03, a0: 1, a1: 0.1, c0: 0xfff3c0, c1: 0xffa040, c2: 0xc03000, stretch: 0.045, ground: true, gy: wy }); } // 火星掉進水裡就熄掉
  BF.column(x, z, wy, cl(R * (boat ? 0.9 : 1.45), 3.4, 12));
  const p = G.player, dd = U.dist(x, z, p.x, p.z), vol = Sfx.vol(x, z); Sfx.boom(vol * (boat ? 1.8 : 1.4) + 0.12); Sfx.noise(1.6, (vol + 0.05) * 0.5, 380, 'lowpass'); G.shake = Math.max(G.shake, Math.min(2, (big ? 2 : 1.5) * s / (1 + dd / 14)));
};
/* 爆炸、沉船之後浮在水面上的一大片白沫：慢慢散開、破掉 */
let PT = null;
BF.patch = function (x, z, wy, r, life) {
  if (!G.scene) return null; if (!PT) { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); PT = []; for (let i = 0; i < (mob() ? 3 : 6); i++) { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: Object.assign(FOG(), { map: { value: foamTex() }, lit: LIT, uT: TIME, uK: { value: 0 }, uR: { value: 1 }, uO: { value: new THREE.Vector2() } }), transparent: true, depthWrite: false, fog: true, vertexShader: 'varying vec2 vC;\n#include <fog_pars_vertex>\nvoid main() { vC = position.xz; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit, uT, uK, uR; uniform vec2 uO; varying vec2 vC;\n#include <fog_pars_fragment>\nvoid main() { vec2 p = vC * uR; vec3 a = texture2D(map, p * 0.3 + uO).rgb, b = texture2D(map, p * 0.75 - uO).rgb, c = texture2D(map, p * 0.11 + uO.yx).rgb; float r = length(vC) * (0.72 + 0.5 * c.r), m = 1.0 - smoothstep(0.1, 1.0, r), D = m * (0.95 - 0.95 * uK) * (0.55 + 0.75 * c.g), f = a.r * 0.46 + b.r * 0.34 + c.g * 0.3 + (b.b - 0.4) * 0.1, th = mix(1.0, 0.12, pow(max(0.0, D), 0.75)), foam = smoothstep(th, th + 0.26, f) * smoothstep(0.01, 0.16, D) * 0.95, milk = m * (1.0 - uK) * (0.5 + 0.5 * c.g) * 0.7, al = 1.0 - (1.0 - foam) * (1.0 - milk); if (al < 0.012) discard; gl_FragColor = vec4(mix(vec3(0.40, 0.62, 0.61), vec3(0.97, 0.99, 1.0) * (0.72 + 0.32 * b.r), foam / al) * lit, al);' + TAIL + '}' })); m.visible = false; m.renderOrder = 3; m.frustumCulled = false; G.scene.add(m); PT.push({ m, t: 9, life: 1, r: 1 }); } }
  let q = PT[0]; for (const p of PT) if (p.t / p.life > q.t / q.life) q = p; q.t = 0; q.life = life; q.r = r; q.m.position.set(x, wy + 0.04, z); q.m.material.uniforms.uO.value.set(Math.random(), Math.random()); q.m.visible = true; return q;
};
function tickPatch(dt) { if (PT) for (const q of PT) { if (!q.m.visible) continue; q.t += dt; const u = q.t / q.life; if (u >= 1) { q.m.visible = false; continue; } const r = q.r * (0.45 + 1.15 * (1 - Math.exp(-q.t * 1.1))) + q.t * 0.12; q.m.scale.set(r, 1, r); q.m.material.uniforms.uR.value = r; q.m.material.uniforms.uK.value = u; } }
BF.patches = () => PT ? PT.filter(q => q.m.visible) : [];
function tickCols(dt) {
  if (!CO) return; const L = CO.L, A = CO.iA.array, B = CO.iB.array; let w = 0;
  for (let i = 0; i < L.length; i++) { const q = L[i]; q.t += dt; if (q.t >= q.life) continue; A[w * 4] = q.x; A[w * 4 + 1] = q.y; A[w * 4 + 2] = q.z; A[w * 4 + 3] = q.k; B[w * 3] = q.t / q.life; B[w * 3 + 1] = q.r; B[w * 3 + 2] = 0; L[w++] = q; }
  L.length = w; CO.g.instanceCount = w; CO.mesh.visible = w > 0; if (w) CO.iA.needsUpdate = CO.iB.needsUpdate = true;
}
BF.cols = () => CO ? CO.L : []; BF.drops = () => DR ? DR.L : [];
/* 從船身某一點噴出水珠（船的座標） */
BF.tick = function (dt) { TIME.value = (TIME.value + dt) % 1000; LIT.value = 0.2 + 0.8 * (G.dayF === undefined ? 1 : G.dayF); for (const w of BF.wakes.slice()) w.tick(dt); tickDrops(dt); tickCols(dt); tickPatch(dt); };
})();
