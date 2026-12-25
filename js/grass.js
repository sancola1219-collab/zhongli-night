'use strict';
/* 3D 草：公園、草地、運動場、街廓裡的草坪，玩家附近長出一根一根的草葉（遠處還是原本的草地貼圖）。
   草會隨風擺動，颱風時整片大幅倒伏；人、路人、車子經過的地方，草往外壓倒、壓扁，留下一個洞或一條路徑，過一陣子慢慢彈回來。
   做法：
   - 草地範圍：OSM 土地使用（5 草地、11 公園、12 運動場）＋街景空地的草坪格子（scenery.js 用 W.grassLot 登記）；扣掉道路、步道、人行道、建築、水、墊高的地面。
   - 每 8 公尺一個區塊，算好裡面每根草的位置（打亂順序），近的區塊全部畫、遠的只畫一部分；全部草葉是同一個 InstancedBufferGeometry，一次繪製。
   - 草葉的彎曲（自然彎度、風、踩踏）都在 vertex shader 裡算；踩踏是一張跟著玩家移動的 DataTexture（方向＋壓下去的程度），每格把人和車的位置印上去、慢慢淡掉。
   - 手機、畫面太卡時自動降級（範圍小、草少）。 */
(function () {
const W = G.world; if (!W.ready || !W.roads) return;
const GR = G.grass = { on: true, ready: false, n: 0, blocks: 0, prof: { upd: 0, gen: 0, genMax: 0, asm: 0 }, low: false };
const BS = 8, KEYB = (i, j) => (i + 4096) * 8192 + (j + 4096);
const GRASS_T = { 5: 1, 6: 1, 11: 1, 12: 1, 17: 1 };       // OSM 土地使用：草地、樹林、公園、運動場
const HT = { 5: [0.18, 0.36], 6: [0.12, 0.34], 11: [0.14, 0.3], 12: [0.12, 0.22], 17: [0.1, 0.2], wild: [0.16, 0.42], lot: [0.16, 0.35], shade: [0.12, 0.26] }; // 草高（公尺）
const pip = W.geo.pip, near = W.geo.near;
const mobile = () => !!(G.touch && G.touch.on);
/* 設定：R 畫草的半徑、NEAR 內圈（全密度）、dNear／dFar 每平方公尺幾根、cap 最多幾根 */
const CFG_HI = { R: 36, NEAR: 10, dNear: 56, dFar: 9, cap: 70000, budget: 1.6 };
const CFG_LO = { R: 24, NEAR: 7, dNear: 30, dFar: 6, cap: 26000, budget: 0.9 };
const cfg = () => (mobile() || GR.low) ? CFG_LO : CFG_HI;

/* ---------- 街景空地的草坪格子（scenery.js 登記，拆區塊時清掉） ---------- */
const lots = new Map(), lotsByTile = new Map(), blocks = new Map();
let dirty = true;
W.grassLot = function (T, x0, z0, kind) {
  const k = KEYB(Math.round(x0 / BS), Math.round(z0 / BS)); lots.set(k, kind === 'shade' || kind === 'wild' ? kind : 'lot');
  let a = lotsByTile.get(T); if (!a) lotsByTile.set(T, a = []); a.push(k); blocks.delete(k); dirty = true;
};
if (W.onUntile) W.onUntile.push(T => { const a = lotsByTile.get(T); if (!a) return; for (const k of a) { lots.delete(k); blocks.delete(k); } lotsByTile.delete(T); dirty = true; });

/* ---------- 草地遮罩：這一點能不能長草 ---------- */
function landPolys(x0, z0) { // 跟這個 8 m 區塊重疊的草地多邊形
  const out = [], a = W.landTile.get(W.key(Math.floor((x0 + 4) / W.TILE), Math.floor((z0 + 4) / W.TILE))) || [];
  for (const l of a) { if (!GRASS_T[l.t] && l.t !== 13) continue; const bb = l.bb; if (bb[0] > x0 + BS || bb[2] < x0 || bb[1] > z0 + BS || bb[3] < z0) continue; out.push(l); }
  return out;
}
function roadsNear(x, z, m) { // 附近的路段（所有道路、步道；高架和地下道不算）
  const out = [], seen = new Set();
  for (let i = Math.floor((x - m) / W.CELL); i <= Math.floor((x + m) / W.CELL); i++) for (let j = Math.floor((z - m) / W.CELL); j <= Math.floor((z + m) / W.CELL); j++) {
    const a = W.segGrid.get(W.key(i, j)); if (!a) continue;
    for (const v of a) { if (seen.has(v)) continue; seen.add(v); const r = W.roads[v >> 12]; if (r.elev || r.tu) continue; const k = v & 4095, p = r.p; if (near(x, z, p[2 * k], p[2 * k + 1], p[2 * k + 2], p[2 * k + 3])[3] < (r.w / 2 + m) ** 2) out.push([p[2 * k], p[2 * k + 1], p[2 * k + 2], p[2 * k + 3], r.w / 2 + 0.25]); }
  }
  return out;
}
const onRoadL = (segs, x, z) => { for (const s of segs) if (near(x, z, s[0], s[1], s[2], s[3])[3] < s[4] * s[4]) return true; return false; };
/* 產生一個區塊的草：回傳 { arr: Float32Array（x, z, 角度, 高度）×n，順序打亂 } 或 null（沒有草） */
let seedS = 1; const rnd = () => { seedS = (seedS * 1664525 + 1013904223) >>> 0; return seedS / 4294967296; };
function genBlock(bi, bj) {
  const x0 = bi * BS, z0 = bj * BS, k = KEYB(bi, bj), lot = lots.get(k), LP = lot ? [] : landPolys(x0, z0), polys = LP.filter(l => l.t !== 13), paved = LP.filter(l => l.t === 13); /* 公園裡的停車場是柏油，蓋在草地上面：不長草 */
  const kb = !!(window.KITP && KITP.lawn) && [[0, 0], [BS, 0], [BS, BS], [0, BS], [BS / 2, BS / 2]].some(d => W.kitAt(x0 + d[0], z0 + d[1])); /* 碰到細緻地標的區塊：一點一點問地標 */
  if (!lot && !polys.length && !kb) return null;
  const cx = x0 + BS / 2, cz = z0 + BS / 2, M = new Uint8Array(256), ht = new Float32Array(256); let any = 0;
  const segs = roadsNear(cx, cz, BS * 0.75), clearAll = !segs.length && !W.hitsSolid(cx, cz, BS * 0.72);
  const inside = (x, z) => { for (const l of paved) if (pip(l.p, x, z)) return null; for (const l of polys) if (pip(l.p, x, z)) return l; return null; };
  // 整塊都在草地多邊形裡、附近沒有路和障礙物 → 不用一點一點檢查
  const full = kb ? false : lot && lot !== 'wild' ? true : clearAll && (lot === 'wild' || [[0, 0], [BS, 0], [BS, BS], [0, BS], [BS / 2, BS / 2]].every(d => inside(x0 + d[0], z0 + d[1])));
  const L0 = lot ? null : inside(cx, cz) || polys[0];
  for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) {
    const x = x0 + (a + 0.5) * 0.5, z = z0 + (b + 0.5) * 0.5; let l = L0;
    if (!full) {
      const kl = W.kitAt(x, z); if (!lot && !kl) { l = inside(x, z); if (!l) continue; }
      if (kl ? !(kb && KITP.lawn(x, z)) : (segs.length && onRoadL(segs, x, z)) || W.groundY(x, z) > 0.07) continue; if ((!clearAll && W.hitsSolid(x, z, 0.12))) continue;
    }
    M[a * 16 + b] = 1; any++;
    const h = lot ? HT[lot] : HT[l ? l.t : 5]; ht[a * 16 + b] = h[0] + (h[1] - h[0]) * (0.5 + 0.5 * Math.sin(x * 0.37 + z * 0.23) * Math.sin(z * 0.31 - x * 0.17)); // 一塊一塊高低不同
  }
  if (!any) return null;
  seedS = (k * 2654435761) >>> 0;
  const per = CFG_HI.dNear * 0.25, n = Math.round(any * per), arr = new Float32Array(n * 4); let o = 0;
  for (let c = 0; c < 256 && o < n * 4; c++) {
    if (!M[c]) continue; const a = c >> 4, b = c & 15, cnt = Math.floor(per + rnd()), h = ht[c];
    for (let q = 0; q < cnt && o < n * 4; q++) { arr[o++] = x0 + (a + rnd()) * 0.5; arr[o++] = z0 + (b + rnd()) * 0.5; arr[o++] = rnd() * 6.2832; arr[o++] = h * (0.65 + rnd() * 0.55); }
  }
  const m = o / 4;
  for (let i = m - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); for (let t = 0; t < 4; t++) { const v = arr[i * 4 + t]; arr[i * 4 + t] = arr[j * 4 + t]; arr[j * 4 + t] = v; } } // 打亂：遠處只取前面一部分也是均勻的
  return { arr, n: m, x: cx, z: cz };
}

/* ---------- 踩踏貼圖：跟著玩家移動，記錄被壓倒的方向和程度 ---------- */
const TN = 128, TC = 0.375, TS = TN * TC;   // 128×128 格、每格 37.5 公分，涵蓋 48 公尺
const tdata = new Uint8Array(TN * TN * 4); for (let i = 0; i < TN * TN; i++) { tdata[i * 4] = 128; tdata[i * 4 + 1] = 128; }
let tx0 = 0, tz0 = 0, tActive = 0, tChanged = true, decT = 0;
function recenter(x, z) {
  const nx = Math.round((x - TS / 2) / TC) * TC, nz = Math.round((z - TS / 2) / TC) * TC, di = Math.round((nx - tx0) / TC), dj = Math.round((nz - tz0) / TC);
  if (!di && !dj) return; const old = tdata.slice();
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
    const si = i + di, sj = j + dj, o = (j * TN + i) * 4;
    if (si >= 0 && sj >= 0 && si < TN && sj < TN) { const s = (sj * TN + si) * 4; tdata[o] = old[s]; tdata[o + 1] = old[s + 1]; tdata[o + 2] = old[s + 2]; } else { tdata[o] = 128; tdata[o + 1] = 128; tdata[o + 2] = 0; }
  }
  tx0 = nx; tz0 = nz; tChanged = true;
}
/* 在 (x,z) 印一個半徑 r 的踩踏：草往外倒（dx,dz 是移動方向，可以不給） */
function stamp(x, z, r, k) {
  const i0 = Math.max(0, Math.floor((x - r - tx0) / TC)), i1 = Math.min(TN - 1, Math.floor((x + r - tx0) / TC)), j0 = Math.max(0, Math.floor((z - r - tz0) / TC)), j1 = Math.min(TN - 1, Math.floor((z + r - tz0) / TC));
  if (i0 > i1 || j0 > j1) return;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = tx0 + (i + 0.5) * TC - x, pz = tz0 + (j + 0.5) * TC - z, d = Math.sqrt(px * px + pz * pz); if (d > r) continue;
    const a = Math.round(255 * k * Math.min(1, 1.25 - 0.5 * d / r)), o = (j * TN + i) * 4;
    if (a > tdata[o + 2]) { if (tdata[o + 2] === 0) tActive++; tdata[o + 2] = a; if (d > 0.04) { tdata[o] = Math.round(128 + 127 * px / d); tdata[o + 1] = Math.round(128 + 127 * pz / d); } tChanged = true; }
  }
}
GR.stamp = stamp;
GR.trampleAt = (x, z) => { const i = Math.floor((x - tx0) / TC), j = Math.floor((z - tz0) / TC); if (i < 0 || j < 0 || i >= TN || j >= TN) return 0; return tdata[(j * TN + i) * 4 + 2] / 255; };
function decay(dt) { // 慢慢彈回來（大約 15 秒）
  if (!tActive) return; const d = Math.max(1, Math.round(255 * dt / 15)); let act = 0;
  for (let o = 2; o < tdata.length; o += 4) { const v = tdata[o]; if (!v) continue; const n = v > d ? v - d : 0; tdata[o] = n; if (n) act++; }
  tActive = act; tChanged = true;
}
function stampAll() {
  const p = G.player, inT = (x, z) => x > tx0 && z > tz0 && x < tx0 + TS && z < tz0 + TS && !!blocks.get(KEYB(Math.floor(x / BS), Math.floor(z / BS))); /* 只在有草的地方留下痕跡 */
  if (p && !p.dead && !p.veh && p.y < 0.6 && inT(p.x, p.z) && !p.room) stamp(p.x, p.z, p.downT > 0 || p.act === 'lie' ? 0.8 : 0.42, 1);
  for (const n of G.npcs) { if (n.indoor || n.y > 0.6 || !inT(n.x, n.z)) continue; stamp(n.x, n.z, n.hp <= 0 || n.state === 'down' ? 0.75 : 0.36, 0.95); }
  for (const v of G.vehicles) {
    if (!inT(v.x, v.z) || v.y > 0.6) continue; const s = v.spec, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
    if (v.type === 'scooter') { for (const e of [0.62, -0.62]) stamp(v.x + fx * e, v.z + fz * e, 0.22, 1); continue; }
    const hl = s.len * 0.33, hw = s.wid * 0.42; for (const e of [hl, -hl]) for (const w of [hw, -hw]) stamp(v.x + fx * e + rx * w, v.z + fz * e + rz * w, 0.34, 1); // 四個輪子壓出兩條車轍
  }
}

/* ---------- 草葉模型與 shader ---------- */
let mesh = null, geo = null, gi = null, mat = null, tex = null, cap = 0, trail = null;
const U = { uDbg: { value: 0 }, uT: { value: 0 }, uWind: { value: new THREE.Vector3(0, 0, 0) }, uTr: { value: null }, uTrR: { value: new THREE.Vector4(0, 0, 1 / TS, 1) }, uCam: { value: new THREE.Vector3() }, uRad: { value: new THREE.Vector2(30, 42) } };
function bladeGeo(n) {
  const g = new THREE.InstancedBufferGeometry(), Y = [0, 0.26, 0.5, 0.72, 0.88], WD = [1, 0.92, 0.74, 0.5, 0.26], pos = [], col = [], idx = [];
  for (let k = 0; k < Y.length; k++) { for (const s of [-0.5, 0.5]) { pos.push(s * WD[k], Y[k], 0); const c = 0.42 + 0.58 * Math.pow(Y[k], 0.8); col.push(c, c, c); } }
  pos.push(0, 1, 0); col.push(1, 1, 1);
  for (let k = 0; k + 1 < Y.length; k++) { const a = k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const t = Y.length * 2 - 2; idx.push(t, t + 1, Y.length * 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  g.setIndex(idx);
  gi = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); gi.setUsage(THREE.DynamicDrawUsage); g.setAttribute('gi', gi);
  g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}
const VS_HEAD = `attribute vec4 gi;
uniform float uT; uniform float uDbg; uniform vec3 uWind; uniform sampler2D uTr; uniform vec4 uTrR; uniform vec3 uCam; uniform vec2 uRad;
float gh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
/* 在 main() 最前面（顏色那一段之前）就把整根草的位置、顏色、法線算好 */
const VS_BEND = `
  vec3 gPos; vec3 gTint; vec3 gNorm;
  {
    float r1 = gh(gi.xy), r2 = gh(gi.xy + 7.13), r3 = gh(gi.xy * 1.7 + 3.1);
    float dc = distance(gi.xy, uCam.xz), fade = 1.0 - smoothstep(uRad.x, uRad.y, dc);
    float h = position.y, len = gi.w * (0.25 + 0.75 * fade);
    float wid = 0.019 * (0.65 + r2 * 0.8) * (1.0 + smoothstep(8.0, uRad.y, dc) * 2.6) * fade;
    float ws = uWind.z; vec2 wd = ws > 0.05 ? uWind.xy / ws : vec2(0.7071, 0.7071);
    float wave = sin(uT * (1.1 + ws * 0.045) - dot(gi.xy, wd) * 0.42 + r1 * 0.9) * 0.5 + 0.5;
    float wave2 = sin(uT * 0.37 - dot(gi.xy, wd) * 0.11) * 0.5 + 0.5;
    float flutter = sin(uT * (3.6 + ws * 0.22) + r3 * 6.2832);
    float wa = min(ws * 0.03, 1.2) * (0.35 + 0.45 * wave + 0.2 * wave2) + (0.04 + min(ws * 0.01, 0.22)) * flutter;
    vec2 tuv = (gi.xy - uTrR.xy) * uTrR.z;
    vec4 tr = (tuv.x > 0.002 && tuv.y > 0.002 && tuv.x < 0.998 && tuv.y < 0.998) ? texture2D(uTr, tuv) : vec4(0.5, 0.5, 0.0, 0.0);
    float ta = tr.b * uTrR.w; vec2 td = tr.rg * 2.0 - 1.0; float tl = length(td); td = tl > 0.05 ? td / tl : wd;
    vec2 face = vec2(cos(gi.z), sin(gi.z)), fn = vec2(-face.y, face.x);
    vec2 B = fn * (0.18 + r3 * 0.55) * (1.0 - ta) + wd * wa * (1.0 - ta * 0.9) + td * ta * 1.42;
    float ang = length(B); vec2 bd = ang > 0.0001 ? B / ang : wd;
    float a = ang * (0.2 + 0.8 * h * h);
    float L = len * (1.0 - ta * 0.45);
    vec2 sd = face * position.x * wid;
    gPos = vec3(gi.x + sd.x + bd.x * sin(a) * h * L, 0.03 + cos(a) * h * L, gi.y + sd.y + bd.y * sin(a) * h * L);
    // 顏色：深淺一片一片、少數枯黃，被壓扁的稍微暗一點
    float pch = sin(gi.x * 0.21 + gi.y * 0.07) * sin(gi.y * 0.17 - gi.x * 0.11) * 0.5 + 0.5;
    vec3 dark = vec3(0.05, 0.17, 0.028), mid = vec3(0.11, 0.29, 0.045), lite = vec3(0.21, 0.42, 0.07), dry = vec3(0.38, 0.31, 0.11);
    gTint = mix(mix(dark, mid, smoothstep(0.0, 0.6, r1 * 0.6 + pch * 0.5)), lite, smoothstep(0.55, 1.0, r1 * 0.5 + pch * 0.6));
    float dryK = step(0.86, r2 + (1.0 - pch) * 0.08); gTint = mix(gTint, dry * (0.8 + r3 * 0.4), dryK);
    gTint = mix(gTint, vec3(0.13, 0.2, 0.05), ta * 0.45) * (1.0 - ta * 0.3); /* 被壓扁的草：暗一點、偏黃綠，看得出踩過的痕跡 */
    gTint = mix(gTint, vec3(1.0, 0.0, 0.0), uDbg * ta);
    vec3 fN = vec3(fn.x, 0.0, fn.y);
    gNorm = normalize(fN * 0.35 + vec3(bd.x * 0.25, 1.0, bd.y * 0.25));
  }
`;
function makeMat() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal = normal * faceDirection;', '')); /* 草葉很薄：背面也用正面的法線打光，不會一半黑掉 */
    sh.vertexShader = VS_HEAD + sh.vertexShader
      .replace('#include <color_vertex>', VS_BEND + '#include <color_vertex>\n\tvColor.xyz *= gTint;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tobjectNormal = gNorm;')
      .replace('#include <begin_vertex>', 'vec3 transformed = gPos;');
  };
  m.customProgramCacheKey = () => 'grass3d';
  return m;
}
function init() {
  if (!G.scene) return false;
  cap = Math.max(CFG_HI.cap, CFG_LO.cap);
  geo = bladeGeo(cap); mat = makeMat();
  tex = new THREE.DataTexture(tdata, TN, TN, THREE.RGBAFormat, THREE.UnsignedByteType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; U.uTr.value = tex;
  mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false;
  mesh.onBeforeRender = (r, s, cam) => { U.uCam.value.copy(cam.position); };
  G.scene.add(mesh); GR.mesh = mesh; GR.ready = true;
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, TS, 0, 0, TS, 0, TS, 0, 0, TS], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const m = new THREE.MeshBasicMaterial({ color: 0x1b2208, transparent: true, opacity: 0.5, alphaMap: tex, depthWrite: false });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D( alphaMap, vUv ).b;'); }; m.customProgramCacheKey = () => 'grassTrail';
    trail = new THREE.Mesh(g, m); trail.frustumCulled = false; trail.renderOrder = 1; G.scene.add(trail); GR.trail = trail; } /* 被踩過的地面變暗（草被壓倒的洞、車轍） */
  return true;
}

/* ---------- 每格：產生附近缺的區塊、組合要畫的草、印踩踏 ---------- */
let asmT = 0, lastB = '', want = [];
function assemble() {
  const t0 = performance.now(), C = cfg(), p = G.player, R = C.R, bi0 = Math.floor((p.x - R) / BS), bi1 = Math.floor((p.x + R) / BS), bj0 = Math.floor((p.z - R) / BS), bj1 = Math.floor((p.z + R) / BS);
  const A = gi.array, lim = Math.min(cap, C.cap); let o = 0, nb = 0; want = [];
  const list = [];
  for (let i = bi0; i <= bi1; i++) for (let j = bj0; j <= bj1; j++) {
    const cx = (i + 0.5) * BS, cz = (j + 0.5) * BS, d = Math.hypot(cx - p.x, cz - p.z); if (d > R + 5.7) continue;
    const k = KEYB(i, j); if (!blocks.has(k)) { want.push([d, i, j, k]); continue; }
    const b = blocks.get(k); if (b) list.push([d, b]);
  }
  list.sort((u, v) => u[0] - v[0]); want.sort((u, v) => u[0] - v[0]);
  for (const [d, b] of list) {
    const n = d < C.NEAR ? b.n : Math.max(1, Math.floor(b.n * C.dFar / CFG_HI.dNear) * (d < C.NEAR + 8 ? 2 : 1)); // 內圈全部、外圈抽一部分
    const m = Math.min(n, (lim * 4 - o) / 4); if (m <= 0) break;
    A.set(b.arr.subarray(0, m * 4), o); o += m * 4; nb++;
  }
  geo.instanceCount = o / 4; gi.needsUpdate = true; if (gi.updateRange) { gi.updateRange.offset = 0; gi.updateRange.count = o; }
  GR.n = o / 4; GR.blocks = nb; U.uRad.value.set(R * 0.72, R);
  GR.prof.asm = performance.now() - t0; dirty = false;
}
function generate(budget) {
  if (!want.length) return 0; const t0 = performance.now(); let made = 0;
  while (want.length && performance.now() - t0 < budget) { const [, i, j, k] = want.shift(); if (blocks.has(k)) continue; const t1 = performance.now(); blocks.set(k, genBlock(i, j)); const dt = performance.now() - t1; GR.prof.genMax = Math.max(GR.prof.genMax, dt); made++; }
  GR.prof.gen = performance.now() - t0;
  if (blocks.size > 4000) { const p = G.player; for (const [k, b] of blocks) if (!b || Math.hypot(b.x - p.x, b.z - p.z) > 300) blocks.delete(k); } // 走遠的區塊丟掉
  return made;
}
GR.update = function (dt) {
  if (!GR.ready && !init()) return;
  const t0 = performance.now(), p = G.player, C = cfg();
  mesh.visible = GR.on; if (trail) trail.visible = GR.on && tActive > 0;
  if (!GR.on) return;
  // 畫面太卡（平均 30fps 以下）就降級
  if (!GR.low && (G.avgDt || 0) > 0.036 && (G.qT || 0) > 4) GR.low = true;
  U.uT.value = G.t; const wd = G.wind || { x: 0, z: 0, s: 0 }; U.uWind.value.set(wd.x, wd.z, wd.s);
  const bk = Math.floor(p.x / BS) + ',' + Math.floor(p.z / BS) + (GR.low || mobile() ? 'L' : 'H');
  asmT -= dt; if (bk !== lastB || (dirty && asmT <= 0) || asmT < -1) { lastB = bk; asmT = 0.25; assemble(); }
  if (generate(C.budget)) dirty = true;
  // 踩踏
  if (Math.abs(p.x - (tx0 + TS / 2)) > 3 || Math.abs(p.z - (tz0 + TS / 2)) > 3) recenter(p.x, p.z);
  stampAll(); decT += dt; if (decT > 0.1) { decay(decT); decT = 0; }
  U.uTrR.value.set(tx0, tz0, 1 / TS, 1); trail.position.set(tx0, 0.045, tz0); trail.visible = tActive > 0;
  if (tChanged) { tex.needsUpdate = true; tChanged = false; }
  const ms = performance.now() - t0; GR.prof.upd = GR.prof.upd * 0.9 + ms * 0.1; GR.prof.last = ms;
};
/* 測試用：把附近的區塊一次產生完 */
GR.flush = function () { if (!GR.ready && !init()) return; lastB = ''; assemble(); let k = 0; while (want.length && k++ < 400) generate(50); assemble(); };
GR.clearTrample = function () { for (let i = 0; i < TN * TN; i++) { tdata[i * 4] = 128; tdata[i * 4 + 1] = 128; tdata[i * 4 + 2] = 0; } tActive = 0; tChanged = true; };
GR.blockAt = (x, z) => blocks.get(KEYB(Math.floor(x / BS), Math.floor(z / BS)));
GR.lots = lots; GR.U = U;
/* 每格更新：接在 W.update 後面（不用改 main.js） */
{ const wu = W.update; W.update = function (dt) { wu.call(this, dt); try { GR.update(dt); } catch (e) { if (!GR.err) { GR.err = e; console.warn('grass', e); } } }; }
})();
