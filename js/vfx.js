'use strict';
/* 特效：流血與爆炸（細膩、真實，也顧效能）
   - GPU 粒子：所有火光、火星一次畫完（加亮），所有煙、塵、血滴、血霧一次畫完（由遠到近排序）。上千顆也只有兩次繪製。
   - 貼花：血跡、血泊、牆上車上的血漬、身上的傷口、焦痕、衝擊波圈，全部一次畫完（同一張圖集）。
   - 流血：順著子彈方向噴出大小不一的血滴，落地留下血跡；後面有牆、車就濺上血漬；傷口貼在打中的部位、跟著骨頭動；
     受傷的人邊走邊滴血；倒地的人身下的血泊慢慢擴大、過一陣子淡掉。遠處、人多時自動減量。
   - 爆炸分層：閃光 → 火球膨脹翻滾 → 每團火燒完變成黑煙往上竄；地面衝擊波（一圈塵土往外推）、四散的碎片（有的著火、落地繼續燒）、拉長的火星、
     地面焦痕、附近被照亮、畫面震動。車子爆炸車殼燒黑、火持續燒一段時間；油罐車、大車爆炸比較大。
   遊戲原本的方塊火星、方塊血、方塊煙火（FX.part）也都換成這裡的粒子。 */
(function () {
const W = G.world, E = G.ent, FX = G.fx; if (!W || !E || !FX) return;
const VF = G.vfx = { stats: { boom: 0, bleed: 0, burn: 0, spawned: 0, peak: 0 }, lit: 1, boomLog: [] };
const P = () => G.player, V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M1 = new THREE.Matrix4(), ZP = new THREE.Vector3(0, 0, 1), CO = new THREE.Color();
/* 地面真正的高度：W.groundY 在馬路上回傳 0，可是路面畫在 0.045～0.07、標線再高 0.013，血跡、焦痕要放在路面上面才看得到 */
const surfY = (x, z) => { const g = W.groundY(x, z); return g < 0.05 ? (W.onRoad(x, z) ? 0.088 : 0.072) : g; };
const lin = hex => { CO.setHex(hex); return [CO.r, CO.g, CO.b]; };

/* ================= 圖集 ================= */
function cell(x, t, fn) { x.save(); x.translate((t % 4) * 128, Math.floor(t / 4) * 128); x.beginPath(); x.rect(0, 0, 128, 128); x.clip(); fn(x); x.restore(); }
function blob(x, px, py, r, c0, c1) { const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
function mask(x, t, k) { const ox = (t % 4) * 128, oy = Math.floor(t / 4) * 128, im = x.getImageData(ox, oy, 128, 128), d = im.data; for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const r = Math.hypot(i - 64, j - 64) / 64, q = (j * 128 + i) * 4; d[q + 3] *= Math.max(0, 1 - Math.pow(r, k || 2)); } x.putImageData(im, ox, oy); }
function particleAtlas() { // 灰階（顏色由每顆粒子給）：0-3 火、4-7 煙、8 閃光、9 光點、10 血滴、11 血霧
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  for (let k = 0; k < 4; k++) cell(x, k, x => { blob(x, 64, 64, 60, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'); for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 40, rr = 6 + Math.random() * 18; blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rr, 'rgba(255,255,255,' + (0.25 + Math.random() * 0.45).toFixed(2) + ')', 'rgba(255,255,255,0)'); } });
  for (let k = 0; k < 4; k++) { cell(x, 4 + k, x => { for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 34, rr = 9 + Math.random() * 15, v = 150 + Math.random() * 105 | 0, d = v * 0.5 | 0; const px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, g = x.createRadialGradient(px - rr * 0.3, py - rr * 0.35, 0, px, py, rr); g.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',.55)'); g.addColorStop(0.7, 'rgba(' + d + ',' + d + ',' + d + ',.32)'); g.addColorStop(1, 'rgba(' + d + ',' + d + ',' + d + ',0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, 7); x.fill(); } }); mask(x, 4 + k, 2); }
  cell(x, 8, x => { blob(x, 64, 64, 64, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'); x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28 + Math.random() * 0.2; x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2 + Math.random() * 3; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * (40 + Math.random() * 24), 64 + Math.sin(a) * (40 + Math.random() * 24)); x.stroke(); } });
  cell(x, 9, x => { blob(x, 64, 64, 62, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'); blob(x, 64, 64, 18, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.4)'); });
  cell(x, 10, x => { blob(x, 64, 66, 46, 'rgba(255,255,255,1)', 'rgba(200,200,200,0.9)'); x.fillStyle = 'rgba(0,0,0,0)'; blob(x, 52, 52, 12, 'rgba(255,255,255,.9)', 'rgba(255,255,255,0)'); }); mask(x, 10, 6);
  cell(x, 11, x => { for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = Math.random() * 26; blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 18 + Math.random() * 20, 'rgba(255,255,255,.4)', 'rgba(255,255,255,0)'); } });
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function decalAtlas() { // 有顏色：0-3 血跡、4-5 血泊、6-7 噴濺血漬、8 傷口、9-10 焦痕、11 衝擊波圈
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  const R = (a, b) => a + Math.random() * (b - a), red = (k, a) => 'rgba(' + (88 + k * 40 | 0) + ',' + (4 + k * 6 | 0) + ',' + (6 + k * 5 | 0) + ',' + a + ')';
  for (let k = 0; k < 4; k++) cell(x, k, x => { // 血跡：中間一攤，四周大小不一的血點、往外甩的細痕
    for (let i = 0; i < 9; i++) blob(x, 64 + R(-10, 10), 64 + R(-10, 10), R(12, 26), red(R(0.1, 0.5), 0.95), red(0.3, 0.0));
    for (let i = 0; i < 26; i++) { const a = R(0, 6.28), r = R(18, 58), s = R(1.5, 6); blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s, red(R(0.2, 0.6), 0.95), red(0.3, 0.0)); }
    for (let i = 0; i < 6; i++) { const a = R(0, 6.28), r0 = R(14, 24), r1 = R(34, 56); x.strokeStyle = red(0.3, 0.7); x.lineWidth = R(1.5, 4); x.lineCap = 'round'; x.beginPath(); x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); x.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1); x.stroke(); } });
  for (let k = 0; k < 2; k++) cell(x, 4 + k, x => { // 血泊：不規則的一大攤，中間比較深、邊緣有一點光澤
    for (let i = 0; i < 14; i++) { const a = R(0, 6.28), r = R(0, 26); blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, R(22, 34), red(R(0.05, 0.25), 0.97), red(0.2, 0.0)); }
    blob(x, 64, 64, 30, 'rgba(40,0,2,.6)', 'rgba(40,0,2,0)'); for (let i = 0; i < 3; i++) blob(x, R(44, 70), R(44, 70), R(6, 12), 'rgba(255,210,210,.18)', 'rgba(255,210,210,0)'); });
  for (let k = 0; k < 2; k++) cell(x, 6 + k, x => { // 噴濺（打在牆上、車上）：一邊集中、往外拉長的血點、往下流的血痕
    blob(x, 34, 64, 16, red(0.3, 0.9), red(0.3, 0)); for (let i = 0; i < 38; i++) { const a = R(-0.7, 0.7), r = R(8, 88), s = R(1.2, 5.5) * (1 - r / 120); x.save(); x.translate(34 + Math.cos(a) * r, 64 + Math.sin(a) * r); x.rotate(a); x.scale(1 + r / 30, 1); blob(x, 0, 0, s, red(R(0.2, 0.5), 0.95), red(0.3, 0)); x.restore(); }
    for (let i = 0; i < 5; i++) { const px = R(24, 70); x.strokeStyle = red(0.25, 0.8); x.lineWidth = R(1.5, 3.2); x.lineCap = 'round'; x.beginPath(); x.moveTo(px, R(56, 72)); x.lineTo(px + R(-2, 2), R(90, 124)); x.stroke(); blob(x, px, R(100, 122), 3, red(0.25, 0.9), red(0.25, 0)); } });
  cell(x, 8, x => { blob(x, 64, 64, 44, red(0.25, 0.85), red(0.25, 0)); blob(x, 64, 64, 22, 'rgba(50,0,4,.95)', 'rgba(70,2,6,0)'); blob(x, 64, 64, 8, 'rgba(20,0,0,1)', 'rgba(20,0,0,0)'); for (let i = 0; i < 10; i++) { const a = R(0, 6.28); blob(x, 64 + Math.cos(a) * R(26, 44), 64 + Math.sin(a) * R(26, 44), R(2, 5), red(0.3, 0.9), red(0.3, 0)); } });
  for (let k = 0; k < 2; k++) cell(x, 9 + k, x => { // 焦痕：外緣不規則、往外越來越淡的煤灰，加上被吹出去的灰和碎屑（不是一顆星星）
    const p1 = R(0, 6.28), p2 = R(0, 6.28), p3 = R(0, 6.28), rad = a => 36 + 7 * Math.sin(a * 2 + p1) + 5 * Math.sin(a * 5 + p2) + 3 * Math.sin(a * 9 + p3), at = (a, r, s, al) => blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s, 'rgba(14,12,10,' + al + ')', 'rgba(18,15,12,0)');
    for (let i = 0; i < 70; i++) { const a = R(0, 6.28), f = Math.sqrt(Math.random()); at(a, rad(a) * f * 0.82, R(9, 20) * (1.15 - f * 0.55), 0.34 - f * 0.2); }
    for (let i = 0; i < 64; i++) { const a = R(0, 6.28), r0 = rad(a) * R(0.55, 0.9), n = 5 + (Math.random() * 5 | 0), w = R(2.5, 6); for (let j = 0; j < n; j++) { const r = r0 + j * R(2.2, 3.4); if (r > 60) break; at(a + R(-0.03, 0.03), r, w * (1 - j / n * 0.6), 0.15 * (1 - j / n)); } }
    for (let i = 0; i < 90; i++) { const a = R(0, 6.28), r = R(6, 60); at(a, r, R(0.7, 1.9), R(0.25, 0.7) * (1 - r / 80)); }
    for (let i = 0; i < 26; i++) { const a = R(0, 6.28), r = R(0, 26); blob(x, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, R(1.5, 6), 'rgba(96,90,82,' + R(0.08, 0.26).toFixed(2) + ')', 'rgba(96,90,82,0)'); } });
  cell(x, 11, x => { const g = x.createRadialGradient(64, 64, 30, 64, 64, 63); g.addColorStop(0, 'rgba(255,240,220,0)'); g.addColorStop(0.7, 'rgba(255,240,220,.65)'); g.addColorStop(0.85, 'rgba(255,240,220,.4)'); g.addColorStop(1, 'rgba(255,240,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}

/* ================= GPU 粒子 ================= */
const PVS = 'attribute vec3 aPos; attribute float aSz; attribute float aRot; attribute vec4 aCol; attribute float aTile; attribute float aSt;\nvarying vec2 vUv; varying vec4 vCol;\n#include <fog_pars_vertex>\nvoid main() {\n  float c = cos(aRot), s = sin(aRot); vec2 q = vec2(position.x * aSz, position.y * aSz * aSt);\n  vec4 mvPosition = modelViewMatrix * vec4(aPos, 1.0); mvPosition.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);\n  gl_Position = projectionMatrix * mvPosition;\n  float tx = mod(aTile, 4.0), ty = floor(aTile / 4.0); vUv = (vec2(tx, 3.0 - ty) + (position.xy * 0.98 + 0.5)) / 4.0; vCol = aCol;\n  #include <fog_vertex>\n}';
const PFS = 'uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;\n#include <fog_pars_fragment>\nvoid main() {\n  vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vCol.rgb, t.a * vCol.a); if (gl_FragColor.a < 0.003) discard;\n  #include <tonemapping_fragment>\n  #include <encodings_fragment>\n  #include <fog_fragment>\n}';
let PA = null, DA = null, SYS = null, DEC = null, DEB = null, LIGHTS = null;
function psys(max, add) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
  const S = { pos: at('aPos', 3), sz: at('aSz', 1), rot: at('aRot', 1), col: at('aCol', 4), tile: at('aTile', 1), st: at('aSt', 1) }; g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]), vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !add });
  m.uniforms.map.value = PA; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = add ? 9 : 8; mesh.userData.lootFx = true; G.scene.add(mesh);
  return { g, S, mesh, max, list: [], add };
}
function init() {
  if (SYS || !G.scene) return !!SYS;
  PA = particleAtlas(); DA = decalAtlas();
  SYS = { a: psys(1100, false), b: psys(800, true) };
  // 貼花：一個 InstancedMesh（平面，正面 +z）
  const dg = new THREE.PlaneGeometry(1, 1), N = DMAX, at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); dg.setAttribute(n, a); return a; };
  const aT = at('aTile', 1), aA = at('aAlpha', 1), aC = at('aTint', 3);
  const dm = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, lit: { value: 1 } }]), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true,
    vertexShader: 'attribute float aTile; attribute float aAlpha; attribute vec3 aTint; varying vec2 vUv; varying float vA; varying vec3 vT;\n#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; float tx = mod(aTile, 4.0), ty = floor(aTile / 4.0); vUv = (vec2(tx, 3.0 - ty) + (uv * 0.98 + 0.01)) / 4.0; vA = aAlpha; vT = aTint;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform sampler2D map; uniform float lit; varying vec2 vUv; varying float vA; varying vec3 vT;\n#include <fog_pars_fragment>\nvoid main() { vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vT * lit, t.a * vA); if (gl_FragColor.a < 0.01) discard;\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n#include <fog_fragment>\n}' });
  dm.uniforms.map.value = DA;
  const dmesh = new THREE.InstancedMesh(dg, dm, N); dmesh.frustumCulled = false; dmesh.renderOrder = 2; dmesh.userData.lootFx = true; M1.makeScale(0, 0, 0); for (let i = 0; i < N; i++) dmesh.setMatrixAt(i, M1); G.scene.add(dmesh);
  DEC = { mesh: dmesh, aT, aA, aC, list: new Array(N).fill(null), next: { ground: 0, wall: 0, wound: 0 } };
  // 碎片：不規則的石塊、水泥塊（揉亂的二十面體）、扭曲的金屬片
  const rock = new THREE.IcosahedronGeometry(0.11, 1), rp = rock.attributes.position; for (let i = 0; i < rp.count; i++) { const k = 0.7 + Math.random() * 0.55; rp.setXYZ(i, rp.getX(i) * k * 1.2, rp.getY(i) * k * 0.8, rp.getZ(i) * k); } rock.computeVertexNormals();
  const sh = new THREE.PlaneGeometry(0.28, 0.16, 4, 2), sp = sh.attributes.position; for (let i = 0; i < sp.count; i++) { const x0 = sp.getX(i), y0 = sp.getY(i); sp.setZ(i, Math.sin(x0 * 12) * 0.03 + y0 * y0 * 1.5 + (Math.random() - 0.5) * 0.015); } sh.computeVertexNormals();
  const mk = (geo, n, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.userData.lootFx = true; /* 室內也要畫（loot.js） */ m.castShadow = false; M1.makeScale(0, 0, 0); for (let i = 0; i < n; i++) { m.setMatrixAt(i, M1); m.setColorAt(i, CO.setHex(0x444444)); } m.count = n; G.scene.add(m); return m; };
  DEB = { rock: mk(rock, 70, new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.05 })), shard: mk(sh, 50, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.6, side: THREE.DoubleSide })), list: [], ri: 0, si: 0 };
  // 兩盞一直在場景裡的點光源（爆炸、燃燒）；不要臨時新增光源，會讓所有材質重新編譯而卡一下
  LIGHTS = [0, 1].map(() => { const l = new THREE.PointLight(0xffa04a, 0, 50, 1.6); l.position.set(0, -999, 0); G.scene.add(l); return { l, t: 0, I: 0, dur: 1 }; });
  return true;
}
VF.init = init;
/* 一顆粒子。o：x y z vx vy vz、life、delay、s0→s1 大小、a0→a1 透明度、c0→c1→c2 顏色（色碼）、tile、drag、grav（往下）、buoy（往上）、vr 旋轉、stretch（火星拉長）、ground（碰地）、land（碰地時呼叫）、die（燒完時呼叫）、unlit */
const DEF = { t: 0, delay: 0, vx: 0, vy: 0, vz: 0, drag: 1.2, grav: 0, buoy: 0, s0: 1, s1: 2, a0: 1, a1: 0, vr: 0, fadeIn: 0, tile: 4, stretch: 0, ground: false, land: null, die: null, unlit: false, mid: 0.45 };
function puff(kind, o) {
  if (!init()) return null;
  const add = kind === 'fire' || kind === 'flare' || kind === 'spark' || kind === 'ember' || kind === 'glow', sys = add ? SYS.b : SYS.a;
  if (sys.list.length >= sys.max) return null;
  if (VF.stats.spawned > VF.budget && !o.must) return null; VF.stats.spawned++;
  const p = Object.assign({}, DEF, o); p.add = add; p.k = kind;
  if (o.tile === undefined) p.tile = kind === 'fire' ? (Math.random() * 4 | 0) : kind === 'flare' ? 8 : (kind === 'spark' || kind === 'ember' || kind === 'glow') ? 9 : kind === 'blood' ? 10 : kind === 'mist' ? 11 : 4 + (Math.random() * 4 | 0);
  p.C0 = lin(o.c0 === undefined ? 0xffffff : o.c0); p.C1 = lin(o.c1 === undefined ? (o.c0 === undefined ? 0xffffff : o.c0) : o.c1); p.C2 = o.c2 === undefined ? p.C1 : lin(o.c2);
  p.rot = o.rot === undefined ? Math.random() * 6.28 : o.rot; if (p.ground && p.gy === undefined) p.gy = surfY(p.x, p.z) + 0.02;
  if (kind === 'smoke' || kind === 'dust' || kind === 'blood' || kind === 'mist') p.lit = true;
  if (p.lit && (kind === 'blood' || kind === 'mist') && G.loot && G.loot.inside && G.loot.inside()) { const k = kind === 'mist' ? 0.5 : 0.32; p.s0 *= k; p.s1 *= k; if (kind === 'mist') { p.a0 *= 0.45; p.life *= 0.8; } else { p.stretch = 0.16; if (p.C0[0] < 0.2) p.C0 = p.C1 = p.C2 = lin(0x8c0c0e); } if (p.ground) p.gy = G.loot.floorY(p.x, p.z, p.y) + 0.02; } // 屋子裡離得近：血滴小一點、拉長，不要一顆一顆的大圓球
  sys.list.push(p); return p;
}
VF.puff = puff;
const CR = new THREE.Vector3(), CU = new THREE.Vector3(), CF = new THREE.Vector3();
function stepSys(sys, dt) {
  const L = sys.list; let w = 0;
  for (let i = 0; i < L.length; i++) {
    const p = L[i];
    if (p.delay > 0) { p.delay -= dt; L[w++] = p; continue; }
    p.t += dt; if (p.t >= p.life) { if (p.die) p.die(p); continue; }
    const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr; p.vy += (p.buoy - p.grav) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
    if (p.ground && p.y <= p.gy) { p.y = p.gy; if (p.bounce && p.vy < -1.5) { p.vy *= -p.bounce; p.vx *= 0.6; p.vz *= 0.6; p.bounce *= 0.5; } else { if (p.land) p.land(p); if (!p.stay) continue; p.vx = p.vy = p.vz = 0; p.ground = false; } }
    L[w++] = p;
  }
  L.length = w;
  if (!sys.add && L.length > 1) { const c = G.camera.position; for (const p of L) p.dd = (p.x - c.x) * CF.x + (p.y - c.y) * CF.y + (p.z - c.z) * CF.z; L.sort((a, b) => b.dd - a.dd); } // 煙由遠到近畫
  const S = sys.S, pos = S.pos.array, sz = S.sz.array, rot = S.rot.array, col = S.col.array, tile = S.tile.array, st = S.st.array; let n = 0;
  for (const p of L) {
    if (p.delay > 0) continue;
    const u = p.t / p.life, e = 1 - Math.pow(1 - u, 2.2), C = u < p.mid ? p.C0 : p.C1, D = u < p.mid ? p.C1 : p.C2, k = u < p.mid ? u / p.mid : (u - p.mid) / (1 - p.mid), lt = p.lit && !p.unlit ? VF.lit : 1;
    pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z; sz[n] = p.s0 + (p.s1 - p.s0) * e; tile[n] = p.tile;
    col[n * 4] = (C[0] + (D[0] - C[0]) * k) * lt; col[n * 4 + 1] = (C[1] + (D[1] - C[1]) * k) * lt; col[n * 4 + 2] = (C[2] + (D[2] - C[2]) * k) * lt;
    const fi = p.fadeIn > 0 ? Math.min(1, u / p.fadeIn) : 1; col[n * 4 + 3] = Math.max(0, p.a0 + (p.a1 - p.a0) * u) * fi;
    if (p.stretch) { const sx = p.vx * CR.x + p.vy * CR.y + p.vz * CR.z, sy = p.vx * CU.x + p.vy * CU.y + p.vz * CU.z, sv = Math.hypot(sx, sy); rot[n] = Math.atan2(sy, sx) - Math.PI / 2; st[n] = 1 + Math.min(9, sv * p.stretch); }
    else { rot[n] = p.rot; st[n] = 1; }
    n++;
  }
  sys.g.instanceCount = n;
  for (const k in S) { S[k].needsUpdate = true; S[k].updateRange.offset = 0; S[k].updateRange.count = n * S[k].itemSize; }
  return n;
}

/* ================= 貼花 ================= */
const DMAX = 360, RANGE = { ground: [0, 200], wall: [200, 280], wound: [280, 360] }, DT = { splat: [0, 1, 2, 3], pool: [4, 5], spatter: [6, 7], wound: [8], scorch: [9, 10], ring: [11] };
/* kind：splat 血跡、pool 血泊、spatter 噴濺、wound 傷口、scorch 焦痕、ring 衝擊波圈；o：size、grow（長大到多大）、gt（長大要幾秒）、life、fade、alpha、n（法線）、rot、veh（黏在車上）、bone（黏在骨頭上） */
function decal(kind, x, y, z, o) {
  if (!init()) return null; o = o || {};
  const pool = kind === 'wound' ? 'wound' : (o.n && Math.abs(o.n.y) < 0.7) || o.veh ? 'wall' : 'ground', R = RANGE[pool], s = R[0] + (DEC.next[pool]++ % (R[1] - R[0]));
  const tiles = DT[kind], d = { s, kind, x, y, z, nx: o.n ? o.n.x : 0, ny: o.n ? o.n.y : 1, nz: o.n ? o.n.z : 0, rot: o.rot === undefined ? Math.random() * 6.28 : o.rot, size: o.size || 0.3, size1: o.grow || o.size || 0.3, gt: o.gt || 0, t: 0,
    life: o.life || 70, fade: o.fade || 10, a0: o.alpha === undefined ? 0.92 : o.alpha, tile: o.tile !== undefined ? o.tile : tiles[Math.random() * tiles.length | 0], tint: o.tint || [1, 1, 1], veh: o.veh || null, bone: o.bone || null, h: o.h || null, dyn: true, lx: o.lx, ly: o.ly, lz: o.lz, lnx: o.lnx, lny: o.lny, lnz: o.lnz, ring: o.ringT || 0 };
  if (pool === 'ground' && !o.keepY) d.y = surfY(x, z) + 0.012 + (s % 7) * 0.002; // 疊在一起的不要閃爍
  DEC.list[s] = d; DEC.aT.array[s] = d.tile; DEC.aC.array[s * 3] = d.tint[0]; DEC.aC.array[s * 3 + 1] = d.tint[1]; DEC.aC.array[s * 3 + 2] = d.tint[2]; DEC.aT.needsUpdate = DEC.aC.needsUpdate = true;
  return d;
}
VF.decal = decal;
const NV = new THREE.Vector3(), PV = new THREE.Vector3();
function stepDecals(dt) {
  if (!DEC) return; const mesh = DEC.mesh, aA = DEC.aA.array; let mat = false, alp = false;
  for (let i = 0; i < DMAX; i++) {
    const d = DEC.list[i]; if (!d) continue;
    d.t += dt; let a = d.a0, size = d.size;
    if (d.gt > 0) size = d.size + (d.size1 - d.size) * Math.min(1, 1 - Math.pow(1 - Math.min(1, d.t / d.gt), 2));
    if (d.ring) { const u = d.t / d.ring; size = d.size + (d.size1 - d.size) * (1 - Math.pow(1 - Math.min(1, u), 2)); a = d.a0 * Math.max(0, 1 - u); if (u >= 1) { kill(i); mat = true; continue; } }
    if (d.t > d.life) { a = d.a0 * Math.max(0, 1 - (d.t - d.life) / d.fade); if (a <= 0) { kill(i); mat = true; continue; } }
    if (d.h && (d.h.removed || (d.h.n && d.h.n.removed))) { kill(i); mat = true; continue; }
    d.cur = size; if (Math.abs(aA[i] - a) > 1e-3) { aA[i] = a; alp = true; }
    // 位置：地上、牆上不動；黏在車上、骨頭上的每格跟著算
    if (d.veh) { const v = d.veh; if (v.removed) { kill(i); mat = true; continue; } const c = Math.cos(v.yaw), sn = Math.sin(v.yaw), gy = v.g.position.y; d.x = v.x + d.lx * c + d.lz * sn; d.z = v.z - d.lx * sn + d.lz * c; d.y = gy + d.ly; d.nx = d.lnx * c + d.lnz * sn; d.nz = -d.lnx * sn + d.lnz * c; d.ny = d.lny; d.dyn = true; }
    if (d.bone) { const inst = d.h && d.h.sk; if (!inst || !d.h.g.visible || inst !== d.inst) { if (aA[i] !== 0) { aA[i] = 0; alp = true; } continue; } d.bone.updateWorldMatrix(true, false); PV.set(d.lx, d.ly, d.lz).applyMatrix4(d.bone.matrixWorld); NV.set(d.lnx, d.lny, d.lnz).transformDirection(d.bone.matrixWorld); d.x = PV.x; d.y = PV.y; d.z = PV.z; d.nx = NV.x; d.ny = NV.y; d.nz = NV.z; d.dyn = true; }
    if (d.dyn || d.gt > 0 || d.ring) {
      NV.set(d.nx, d.ny, d.nz).normalize(); Q1.setFromUnitVectors(ZP, NV); Q2.setFromAxisAngle(NV, d.rot); Q1.premultiply(Q2);
      M1.compose(PV.set(d.x + NV.x * 0.004, d.y + NV.y * 0.004, d.z + NV.z * 0.004), Q1, V1.set(size, size, size)); mesh.setMatrixAt(i, M1); mat = true;
      d.dyn = !!(d.veh || d.bone); if (d.gt > 0 && d.t > d.gt) { d.size = d.size1; d.gt = 0; }
    }
  }
  if (mat) mesh.instanceMatrix.needsUpdate = true; if (alp) DEC.aA.needsUpdate = true;
}
function kill(i) { DEC.list[i] = null; DEC.aA.array[i] = 0; M1.makeScale(0, 0, 0); DEC.mesh.setMatrixAt(i, M1); DEC.aA.needsUpdate = true; }
VF.wipe = f => { if (DEC) for (let i = 0; i < DMAX; i++) if (DEC.list[i] && !DEC.list[i].bone && f(DEC.list[i])) kill(i); if (SYS) for (const s of [SYS.a, SYS.b]) for (const p of s.list) if ((p.k === 'blood' || p.k === 'mist') && f(p)) { p.land = null; p.ground = false; p.life = 0; } }; // 離開屋子：把屋子裡的血跡收掉，還在空中的血滴也收掉（不然會掉在下一次進屋的棉被上）
VF.decalList = kind => DEC ? DEC.list.filter(d => d && (!kind || d.kind === kind)) : [];
VF.decalCount = kind => DEC ? DEC.list.filter(d => d && (!kind || d.kind === kind)).length : 0;

/* ================= 效能：距離越遠、同一格粒子越多，就越少 ================= */
VF.budget = 420;
function lod(x, z) { const c = G.camera ? G.camera.position : P(), d = Math.hypot(x - c.x, z - c.z); return d < 35 ? 1 : d < 80 ? 0.65 : d < 160 ? 0.38 : d < 300 ? 0.18 : 0.08; }
VF.lod = lod;

/* ================= 流血 ================= */
const BLOOD = [0x5a0306, 0x7a0a0c, 0x4a0204], BONES = ['head', 'spine', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'];
/* 被打中：h＝被打的人（NPC 的 n.h 或玩家的 P.h），at＝打中的位置，dir＝子彈（或拳頭）的方向，kind：gun 槍、melee 近戰、car 被撞／被炸 */
function bleed(who, at, dir, dmg, kind) {
  if (!init()) return; VF.stats.bleed++;
  const L = lod(at.x, at.z), gun = kind === 'gun', heavy = kind === 'car', dl = Math.hypot(dir.x, dir.y, dir.z) || 1, dx = dir.x / dl, dy = dir.y / dl, dz = dir.z / dl;
  const n = Math.round(U.clamp((gun ? 11 : heavy ? 14 : 6) + dmg * 0.22, 5, 30) * L), splat = L > 0.5 ? 0.5 : 0.2; let marks = 0;
  const LB = VF.lastBleed = { drops: n, fwd: 0, dx, dz, kind, wall: false, veh: false, wound: false, t: G.t }; /* 給自我測試看：血滴有幾顆往子彈方向噴、有沒有濺到牆上車上、有沒有傷口 */
  for (let i = 0; i < n; i++) { // 血滴：順著子彈方向噴出（出口傷），少數往回濺；大小不一，落地變成血跡
    const back = gun && Math.random() < 0.18, sp = (back ? U.rand(0.8, 2) : U.rand(1.6, gun ? 6.5 : 3.5)), sg = back ? -1 : 1, cone = gun ? 0.35 : 0.7;
    const vx = (dx * sg + U.rand(-cone, cone)) * sp, vy = (dy * sg + U.rand(-0.2, 0.6)) * sp + U.rand(0.3, 1.6), vz = (dz * sg + U.rand(-cone, cone)) * sp; if (vx * dx + vz * dz > 0) LB.fwd++;
    puff('blood', { x: at.x, y: at.y, z: at.z, vx, vy, vz, grav: 9.8, drag: 0.4, life: 2.5, s0: U.rand(0.025, 0.07), s1: U.rand(0.045, 0.1), a0: 0.97, a1: 0.92, c0: BLOOD[i % 3], ground: true,
      land: p => { if (marks < 8 && Math.random() < splat) { marks++; decal('splat', p.x, p.y, p.z, { size: U.rand(0.1, 0.3), life: U.rand(50, 80) }); } } });
  }
  for (let i = 0; i < (L > 0.5 ? 3 : 1); i++) puff('mist', { x: at.x, y: at.y, z: at.z, vx: dx * U.rand(0.6, 1.6) + U.rand(-0.3, 0.3), vy: U.rand(-0.1, 0.4), vz: dz * U.rand(0.6, 1.6) + U.rand(-0.3, 0.3), drag: 3, life: U.rand(0.4, 0.7), s0: 0.15, s1: U.rand(0.5, 0.85), a0: 0.7, a1: 0, c0: 0x8a1010, c1: 0x5a0606 }); // 血霧
  if (L > 0.4) { // 地上一灘（打中的位置正下方）
    decal('splat', at.x + dx * 0.4, 0, at.z + dz * 0.4, { size: U.rand(0.25, 0.45) * (heavy ? 1.6 : 1), life: 60 });
  }
  if (gun && L > 0.5) { // 子彈後面有牆或車：濺上血漬
    const ox = at.x + dx * 0.35, oy = at.y + dy * 0.35, oz = at.z + dz * 0.35, h = baseRay(ox, oy, oz, dx, dy, dz, 3.2, 0, null);
    if (h.t < 3.2 && !h.npc) { const hx = ox + dx * h.t, hy = oy + dy * h.t, hz = oz + dz * h.t, sz = U.rand(0.5, 0.9) * (1 - h.t / 6);
      if (h.veh) { splashVeh(h.veh, hx, hy, hz, dx, dz, sz); LB.veh = true; } else if (hy < surfY(hx, hz) + 0.15) decal('splat', hx, hy, hz, { size: sz * 0.8, life: 70 }); else { const q = { x: hx - dx * 0.06, z: hz - dz * 0.06 }, nrm = W.collide(q, 0.14); const nx = nrm ? nrm.x : -dx, nz = nrm ? nrm.z : -dz; decal('spatter', hx, hy, hz, { n: V1.set(nx, 0, nz).normalize().clone(), size: sz, life: 90, rot: Math.atan2(dy, Math.hypot(dx, dz)) * 0.5 + U.rand(-0.4, 0.4) }); LB.wall = true; } }
  }
  if (who && who.sk && L > 0.6) LB.wound = wound(who, at, dir); // 傷口
}
VF.bleed = bleed;
function splashVeh(v, x, y, z, dx, dz, size) { // 血漬黏在車身上（跟著車子走）
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), rx = x - v.x, rz = z - v.z, lx = rx * c - rz * s, lz = rx * s + rz * c, hw = v.spec.wid / 2, hl = v.spec.len / 2;
  let lnx = 0, lnz = 0, px = lx, pz = lz; if (hw - Math.abs(lx) < hl - Math.abs(lz)) { lnx = Math.sign(lx) || 1; px = lnx * (hw + 0.01); } else { lnz = Math.sign(lz) || 1; pz = lnz * (hl + 0.01); }
  decal('spatter', x, y, z, { veh: v, lx: px, ly: y - v.g.position.y, lz: pz, lnx, lny: 0, lnz, size, life: 120, rot: U.rand(-0.5, 0.5) });
}
const _bw = new THREE.Vector3(), _iv = new THREE.Matrix4();
function wound(h, at, dir) { // 傷口：貼在離打中位置最近的那根骨頭上，往外的方向
  const inst = h.sk; let best = null, bd = 1e9;
  for (const k of BONES) { const b = inst.bones[k]; if (!b) continue; b.getWorldPosition(_bw); const d = _bw.distanceToSquared(at); if (d < bd) { bd = d; best = b; } }
  if (!best || bd > 0.5) return; best.updateWorldMatrix(true, false); _iv.copy(best.matrixWorld).invert();
  best.getWorldPosition(_bw); const out = V2.set(at.x - _bw.x, at.y - _bw.y, at.z - _bw.z); if (out.lengthSq() < 1e-6) out.set(-dir.x, 0, -dir.z); out.normalize();
  const lp = V1.copy(at).addScaledVector(out, 0.012).applyMatrix4(_iv), ln = out.clone().transformDirection(_iv);
  h.wounds = (h.wounds || []).filter(w => DEC.list[w.s] === w); if (h.wounds.length >= 4) { const o = h.wounds.shift(); kill(o.s); }
  const d = decal('wound', at.x, at.y, at.z, { bone: best, h, lx: lp.x, ly: lp.y, lz: lp.z, lnx: ln.x, lny: ln.y, lnz: ln.z, size: U.rand(0.07, 0.13), life: 600, fade: 5, alpha: 0.95 }); d.inst = inst; h.wounds.push(d); return true;
}
/* 子彈打到哪裡（main.js 開槍用 E.fireRay）：記下最後一發的命中點和方向，流血才知道從哪裡噴、往哪裡噴 */
const baseRay = E.fireRay;
E.fireRay = function (ox, oy, oz, dx, dy, dz, range, minT, ign) {
  const h = baseRay.apply(this, arguments);
  if (h.npc) VF.lastHit = { n: h.npc, x: ox + dx * h.t, y: oy + dy * h.t, z: oz + dz * h.t, dx, dy, dz, tick: G.tickN, head: h.head };
  return h;
};
const baseHurt = E.hurtNPC;
E.hurtNPC = function (n, dmg, by, kind, dirx, dirz) {
  const was = n.hp;
  if (n.type === 'giver' || was <= -60) return baseHurt.apply(this, arguments);
  VF.noBlood = true; let r; try { r = baseHurt.apply(this, arguments); } finally { VF.noBlood = false; }
  if (n.hp < was) { // 真的受傷了才流血
    const lh = VF.lastHit, exact = lh && lh.n === n && lh.tick === G.tickN, k = kind === 'gun' ? 'gun' : kind === 'car' ? 'car' : 'melee';
    const at = exact ? V2.set(lh.x, lh.y, lh.z).clone() : new THREE.Vector3(n.x - (dirx || 0) * 0.2, n.y + (k === 'car' ? U.rand(0.4, 1.3) : 1.2), n.z - (dirz || 0) * 0.2);
    const dir = exact ? { x: lh.dx, y: lh.dy, z: lh.dz } : { x: dirx || U.rand(-1, 1), y: k === 'car' ? 0.5 : 0, z: dirz || U.rand(-1, 1) };
    bleed(n.h, at, dir, was - Math.max(0, n.hp) + (n.hp <= 0 ? 20 : 0), k);
    n.bleedT = Math.max(n.bleedT || 0, k === 'melee' ? 6 : 25); // 受傷之後邊走邊滴血
  }
  return r;
};
/* 玩家被打中也會流血（main.js 比這個檔案晚載入，第一次更新時才包） */
function wrapPlayer() {
  const b0 = G.hurtPlayer; if (!b0 || b0.vfx) return;
  const f = function (d, src) { const p = P(), hp = p.hp; const r = b0.call(this, d, src); if (p.hp < hp - 1 && !p.veh) { const sx = src && src.x !== undefined ? src.x : p.x + U.rand(-1, 1), sz = src && src.z !== undefined ? src.z : p.z + U.rand(-1, 1), dx = p.x - sx, dz = p.z - sz, l = Math.hypot(dx, dz) || 1; if (src && src.und && G.undead) { G.undead.bleedPlayer(src, dx / l, dz / l, hp - p.hp); p.bleedT = src.und.acid ? p.bleedT : 12; return r; } /* 被殭屍咬、抓（undead.js） */ bleed(p.h, new THREE.Vector3(p.x - dx / l * 0.15, p.y + U.rand(0.9, 1.45), p.z - dz / l * 0.15), { x: dx / l, y: 0.05, z: dz / l }, hp - p.hp, src ? 'gun' : 'car'); p.bleedT = 12; } return r; };
  Object.assign(f, b0); f.vfx = true; G.hurtPlayer = f;
}
/* 倒地的人身下的血泊、受傷的人邊走邊滴血 */
let slow = 0;
function stepBlood(dt) {
  slow -= dt; if (slow > 0) return; slow = 0.25;
  const c = G.camera ? G.camera.position : P(); let drips = 0;
  for (const n of G.npcs) {
    const d = Math.hypot(n.x - c.x, n.z - c.z); if (d > 90) continue;
    if (n.hp <= 0 && !n.air && !n.pooled && n.type !== 'giver') { n.pooled = true; const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw), sp = n.h && n.h.sk && n.h.g.visible && n.h.sk.bones.spine; let px = n.x - fx * 0.35, pz = n.z - fz * 0.35; if (sp) { sp.getWorldPosition(_bw); if (Math.hypot(_bw.x - n.x, _bw.z - n.z) < 1.5) { px = _bw.x; pz = _bw.z; } } decal('pool', px, 0, pz, { size: 0.25, grow: U.rand(1.1, 1.7), gt: U.rand(9, 14), life: 150, fade: 15, alpha: 0.95 }); }
    if (n.bleedT > 0 && n.hp > 0 && drips < 6 && d < 60) { n.bleedT -= 0.25; if (Math.random() < 0.55) { drips++; puff('blood', { x: n.x + U.rand(-0.15, 0.15), y: n.y + 0.8, z: n.z + U.rand(-0.15, 0.15), vy: -0.5, grav: 9.8, life: 1.5, s0: 0.02, s1: 0.03, a0: 0.9, a1: 0.9, c0: 0x5a0306, ground: true, land: p => decal('splat', p.x, p.y, p.z, { size: U.rand(0.05, 0.1), life: 45 }) }); } }
  }
  const p = P(); if (p.bleedT > 0 && !p.veh) { p.bleedT -= 0.25; if (p.speed > 0.5 && Math.random() < 0.5) decal('splat', p.x + U.rand(-0.1, 0.1), 0, p.z + U.rand(-0.1, 0.1), { size: U.rand(0.04, 0.09), life: 40 }); }
}

/* ================= 爆炸 ================= */
/* x y z 中心、R 威力半徑；o.kind：rocket／grenade／shell／car／tanker／big／scooter（車子的爆炸由 FX.explosion 自動判斷） */
function boom(x, y, z, R, o) {
  if (!init()) return; o = o || {}; VF.stats.boom++;
  const bl = o.kind === 'blade', sk = bl ? 0.38 : 1, s = R / 7, gy = W.groundY(x, z), low = y - gy < 3.5, Lod = lod(x, z) * (o.lite ? 0.45 : 1), N = k => Math.max(1, Math.round(k * Lod)), big = s > 1.4;
  VF.lastBoom = { x, y, z, R, big, low, kind: o.kind || null, t: G.t }; VF.boomLog.push(VF.lastBoom); if (VF.boomLog.length > 16) VF.boomLog.shift();
  // 1. 閃光：一瞬間的白光，附近被照亮
  puff('flare', { x, y: y + 0.4 * s, z, life: bl ? 0.1 : 0.16, s0: 4 * s, s1: (bl ? 7 : 18) * s, a0: bl ? 0.7 : 1, a1: 0, drag: 0, c0: 0xffffff, c1: 0xffd9a0, must: true });
  puff('flare', { x, y: y + 0.6 * s, z, life: bl ? 0.3 : 0.45, s0: (bl ? 3 : 6) * s, s1: (bl ? 6 : 11) * s, a0: bl ? 0.35 : 0.6, a1: 0, drag: 0, c0: 0xffc070, c1: 0xff6a20, must: true });
  light(x, y + 1.5 * s, z, (big ? 16 : 11) * Math.min(1.8, s), 26 + R * 4, big ? 1.2 : 0.7, 0);
  // 2. 火球：白 → 黃 → 橘 → 暗紅，往外膨脹、翻滾往上；每一團燒完都變成黑煙往上竄
  const nf = N(bl ? 12 : big ? 34 : 22);
  for (let i = 0; i < nf; i++) {
    const a = Math.random() * 6.28, up = Math.pow(Math.random(), 0.7), sp = U.rand(2.5, 9) * s, r0 = U.rand(0, 0.7) * s;
    puff('fire', { x: x + Math.cos(a) * r0, y: y + U.rand(0, 0.8) * s, z: z + Math.sin(a) * r0, vx: Math.cos(a) * sp * (1 - up * 0.55), vy: up * sp + U.rand(0.5, 2), vz: Math.sin(a) * sp * (1 - up * 0.55),
      drag: 2.6, buoy: U.rand(2, 5) * (big ? 1.4 : 1), life: U.rand(0.55, 1.15) * (big ? 1.35 : 1), s0: U.rand(1.0, 2.0) * s * (bl ? 0.7 : 1), s1: U.rand(3.2, 6.2) * s * (bl ? 0.62 : 1), a0: bl ? 0.8 : 0.95, a1: 0, c0: bl ? 0xffd070 : 0xfffbe8, c1: bl ? 0xff7a18 : 0xffa030, c2: 0x8a1c04, mid: 0.3, vr: U.rand(-2.5, 2.5), delay: i < 8 ? 0 : U.rand(0, 0.1),
      die: p => (!bl || i % 3 === 0) && puff('smoke', { x: p.x, y: p.y, z: p.z, vx: p.vx * 0.3, vy: U.rand(1.5, 3.5) * (big ? 1.4 : 1), vz: p.vz * 0.3, drag: 0.6, buoy: 0.6, life: U.rand(3.5, 7) * (big ? 1.3 : 1) * sk, s0: p.s1 * 0.75, s1: p.s1 * U.rand(1.6, 2.4), a0: 0.85, a1: 0, c0: 0x0e0c0a, c1: 0x3a3632, c2: 0x8a8682, mid: 0.35, vr: U.rand(-0.4, 0.4), fadeIn: 0.04 }) });
  }
  // 3. 煙柱：往上竄、慢慢散開變灰（大爆炸會頂成蕈狀雲）
  const ns = N(bl ? 4 : big ? 22 : 12);
  for (let i = 0; i < ns; i++) { const a = Math.random() * 6.28, r = U.rand(0, 1.2) * s, colm = i < ns * 0.5;
    puff('smoke', { x: x + Math.cos(a) * r, y: y + U.rand(0.5, 2) * s, z: z + Math.sin(a) * r, vx: Math.cos(a) * U.rand(0.3, 1.5) * s, vy: colm ? U.rand(4, 8) * (big ? 1.5 : 1) : U.rand(1, 3), vz: Math.sin(a) * U.rand(0.3, 1.5) * s, drag: colm ? 0.5 : 0.9, buoy: colm ? 0.8 : 0.2,
      life: U.rand(4, 8) * (big ? 1.4 : 1) * sk, s0: U.rand(2, 3.5) * s, s1: U.rand(8, 14) * s * (big ? 1.3 : 1), a0: 0.8, a1: 0, c0: 0x16130f, c1: 0x4a4540, c2: 0x9a958e, mid: 0.4, vr: U.rand(-0.35, 0.35), delay: U.rand(0.12, 0.6), fadeIn: 0.05 }); }
  // 4. 衝擊波：地面一圈塵土往外推、一圈淡淡的光環
  if (low) {
    const nd = N(big ? 26 : 18);
    for (let i = 0; i < nd; i++) { const a = i / nd * 6.28 + Math.random() * 0.3; puff('dust', { x: x + Math.cos(a) * 0.6 * s, y: gy + U.rand(0.2, 0.6), z: z + Math.sin(a) * 0.6 * s, vx: Math.cos(a) * U.rand(10, 15) * s, vy: U.rand(0.2, 1.2), vz: Math.sin(a) * U.rand(10, 15) * s, drag: 3.2, life: U.rand(1.4, 2.6), s0: 1.0 * s, s1: U.rand(3.5, 5.5) * s, a0: 0.55, a1: 0, c0: 0xa89a82, c1: 0xbdb3a2, vr: U.rand(-1, 1), delay: 0.02 }); }
    decal('ring', x, gy, z, { size: 0.8, grow: R * 2.8, ringT: 0.38, alpha: 0.6, tint: [1, 0.95, 0.85] });
    decal('scorch', x, gy, z, { size: R * U.rand(1.0, 1.3), life: 90, fade: 12, alpha: 0.92 });
    for (let i = 0; i < N(big ? 5 : 3); i++) { const a = Math.random() * 6.28, r = U.rand(0.5, R * 0.45); flame(x + Math.cos(a) * r, gy, z + Math.sin(a) * r, U.rand(4, 10) * (big ? 1.6 : 1) * sk, U.rand(0.5, 1.0) * Math.min(1.5, s)).thin = bl; } // 地上殘火
  }
  // 5. 碎片：不規則的石塊、扭曲的金屬片四散，有的著火，落地之後繼續燒
  const nb = N(big ? 22 : 14);
  for (let i = 0; i < nb; i++) debris(x, y + 0.3, z, s, Math.random() < 0.35, i % 3 === 0 ? 'shard' : 'rock', o.kind);
  // 6. 火星：又亮又快、拉長的火花；飄上去的餘燼
  const nk = N(big ? 60 : 40);
  for (let i = 0; i < nk; i++) { const a = Math.random() * 6.28, el = U.rand(-0.1, 1.2), sp = U.rand(8, 26) * Math.min(1.5, s); puff('spark', { x, y: y + 0.4, z, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.sin(a) * Math.cos(el) * sp, grav: 9.8, drag: 1.1, life: U.rand(0.4, 1.4), s0: U.rand(0.05, 0.11), s1: 0.03, a0: 1, a1: 0.2, c0: 0xfff3c0, c1: 0xffa040, c2: 0xc03000, stretch: 0.045, ground: true, bounce: 0.4 }); }
  for (let i = 0; i < N(big ? 30 : 16); i++) puff('ember', { x: x + U.rand(-1, 1) * s, y: y + U.rand(0.5, 2) * s, z: z + U.rand(-1, 1) * s, vx: U.rand(-2, 2), vy: U.rand(1.5, 5), vz: U.rand(-2, 2), drag: 0.8, buoy: 0.5, life: U.rand(1.5, 4), s0: U.rand(0.04, 0.09), s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff5010, vr: 0, delay: U.rand(0.1, 0.8) });
  // 7. 聲音、畫面震動
  const p = P(), dd = U.dist(x, z, p.x, p.z), vol = Sfx.vol(x, z);
  Sfx.boom(vol * (big ? 2.2 : 1.8) + 0.15); Sfx.noise(1.8, (vol + 0.05) * 0.3, 3500, 'highpass'); setTimeout(() => Sfx.noise(big ? 2.4 : 1.6, (vol * 0.5 + 0.08) * 0.5, 160), 120);
  G.shake = Math.max(G.shake, Math.min(2, (big ? 2 : 1.6) * s / (1 + dd / 14)));
}
VF.boom = boom; VF.light = (x, y, z, I, dist, dur) => init() && light(x, y, z, I, dist, dur, 0);
/* 燃燒的小火（地上殘火、落地的碎片、燒毀的車）：持續冒火、冒煙 */
const FLAMES = [];
function flame(x, y, z, dur, size, v) { FLAMES.push({ x, y, z, t: 0, dur, size, v: v || null, e: 0, sm: 0, lx: 0, lz: 0, ly: 0 }); if (FLAMES.length > 60) FLAMES.shift(); return FLAMES[FLAMES.length - 1]; }
VF.flame = flame; VF.flames = FLAMES; VF.light = (x, y, z, I, dist, dur, still) => { light(x, y, z, I, dist, dur, 0); LIGHTS[0].still = still; }; VF.debris = debris; /* 日輪刀的招式（bladefx.js）用 */
function stepFlames(dt) {
  let bestB = null, bd = 70;
  for (let i = FLAMES.length - 1; i >= 0; i--) {
    const f = FLAMES[i]; f.t += dt; if (f.t > f.dur || (f.v && f.v.removed)) { FLAMES.splice(i, 1); continue; }
    if (f.v) { const v = f.v, c = Math.cos(v.yaw), s = Math.sin(v.yaw); f.x = v.x + f.lx * c + f.lz * s; f.z = v.z - f.lx * s + f.lz * c; f.y = v.g.position.y + f.ly; }
    const k = Math.max(0.15, 1 - f.t / f.dur) * Math.min(1, f.t * 3 + 0.3), L = lod(f.x, f.z); if (L < 0.1) continue;
    const so = !!f.soft, fz = so ? 0.62 : 1; /* soft：怪物留在地上的火，火苗小、橘色、煙淡，不擋住怪物 */
    f.e -= dt * (so ? 40 : 26) * k * L * f.size; while (f.e < 0) { f.e += 1; puff('fire', { x: f.x + U.rand(-0.3, 0.3) * f.size, y: f.y + U.rand(0, 0.3), z: f.z + U.rand(-0.3, 0.3) * f.size, vx: U.rand(-0.4, 0.4), vy: U.rand(1.2, 2.8), vz: U.rand(-0.4, 0.4), drag: 1.2, buoy: 1.5, life: U.rand(0.35, 0.8), s0: U.rand(0.35, 0.7) * f.size * fz, s1: U.rand(0.9, 1.6) * f.size * (0.6 + k * 0.4) * fz, a0: so ? 0.42 : 0.85, a1: 0, c0: so ? 0xffb050 : 0xffe8b0, c1: so ? 0xf0641a : 0xff8a20, c2: 0x8a2006, mid: 0.35, vr: U.rand(-2, 2), stretch: so ? 0.55 : 0 }); }
    f.sm -= dt * (f.thin || so ? 1.5 : 6) * L * Math.max(0.5, f.size) * (0.4 + k); while (f.sm < 0) { f.sm += 1; puff('smoke', { x: f.x + U.rand(-0.3, 0.3), y: f.y + 0.8 * f.size, z: f.z + U.rand(-0.3, 0.3), vx: U.rand(-0.3, 0.3), vy: U.rand(1.5, 3), vz: U.rand(-0.3, 0.3), drag: 0.5, buoy: 0.4, life: U.rand(3, 6) * (f.thin || so ? 0.45 : 1), s0: 0.6 * f.size, s1: U.rand(2.5, 4.5) * f.size * fz, a0: so ? 0.16 : 0.7, a1: 0, c0: so ? 0x4c4742 : 0x15120f, c1: 0x5a5550, c2: 0x8a8682, mid: 0.4, vr: U.rand(-0.3, 0.3), fadeIn: 0.08 }); }
    if (f.v && Math.random() < dt * 4 * L) puff('ember', { x: f.x, y: f.y + 0.5, z: f.z, vx: U.rand(-1, 1), vy: U.rand(2, 4), vz: U.rand(-1, 1), drag: 0.6, buoy: 0.4, life: U.rand(1.2, 2.5), s0: 0.05, s1: 0.02, a0: 1, a1: 0, c0: 0xffc060, c1: 0xff4010 });
    const dc = G.camera ? Math.hypot(f.x - G.camera.position.x, f.z - G.camera.position.z) : 999; if (f.size > 0.8 && dc < bd) { bd = dc; bestB = f; }
  }
  // 燃燒的火光（最近的一堆大火）：一閃一閃的橘光
  const BL = LIGHTS && LIGHTS[1]; if (BL) { if (bestB) { const k = Math.max(0.2, 1 - bestB.t / bestB.dur); BL.l.position.set(bestB.x, bestB.y + 1.6, bestB.z); BL.l.intensity = (2.2 + Math.random() * 1.6) * k * Math.min(2, bestB.size); BL.l.distance = 22; BL.burn = true; } else if (BL.burn) { BL.burn = false; BL.l.intensity = 0; BL.l.position.y = -999; } }
}
function light(x, y, z, I, dist, dur, idx) { const L = LIGHTS[idx || 0]; if (idx === 1 && L.burn) return; L.l.position.set(x, y, z); L.l.distance = dist; L.I = I; L.t = dur; L.dur = dur; L.still = 0; L.l.intensity = I; }
function stepLights(dt) { const L = LIGHTS && LIGHTS[0]; if (!L || L.t <= 0) return; L.t -= dt; const u = Math.max(0, L.t / L.dur); L.l.intensity = L.I * u * u * (L.still ? 1 : 0.8 + Math.random() * 0.4); /* still（可不寫）：不要抖 */ if (L.t <= 0) { L.l.intensity = 0; L.l.position.y = -999; } }
/* 碎片 */
const _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _de = new THREE.Euler(), _ds = new THREE.Vector3(), _dp = new THREE.Vector3();
function debris(x, y, z, s, burning, type, kind) {
  const D = DEB, mesh = type === 'shard' ? D.shard : D.rock, n = mesh.count, i = type === 'shard' ? (D.si = (D.si + 1) % n) : (D.ri = (D.ri + 1) % n);
  D.list = D.list.filter(d => !(d.mesh === mesh && d.i === i));
  const a = Math.random() * 6.28, el = U.rand(0.2, 1.3), sp = U.rand(5, 14) * Math.min(1.5, s), car = kind === 'car' || kind === 'tanker' || kind === 'big';
  const d = { mesh, i, x, y, z, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + 2, vz: Math.sin(a) * Math.cos(el) * sp, rx: U.rand(0, 6), ry: U.rand(0, 6), rz: U.rand(0, 6), wx: U.rand(-10, 10), wy: U.rand(-8, 8), wz: U.rand(-10, 10), sc: U.rand(0.6, 1.6) * Math.min(1.4, s), t: 0, rest: false, burn: burning, tr: 0 };
  mesh.setColorAt(i, CO.setHex(type === 'shard' ? (car ? U.pick([0x2a2a2c, 0x5a5d62, 0x6a2a1a]) : 0x55575a) : U.pick([0x6a655c, 0x55504a, 0x3a3632, 0x7a756a]))); mesh.instanceColor.needsUpdate = true;
  D.list.push(d);
}
function stepDebris(dt) {
  if (!DEB) return; let ch = { rock: false, shard: false };
  for (let k = DEB.list.length - 1; k >= 0; k--) {
    const d = DEB.list[k]; d.t += dt;
    if (!d.rest) { d.vy -= 15 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      const gy = surfY(d.x, d.z) + 0.04 * d.sc; if (d.y < gy) { d.y = gy; if (d.vy < -3) { d.vy *= -0.32; d.vx *= 0.5; d.vz *= 0.5; d.wx *= 0.5; d.wz *= 0.5; } else { d.rest = true; if (d.burn) flame(d.x, gy, d.z, U.rand(3, 8), U.rand(0.25, 0.45)); } }
      if (d.burn) { d.tr -= dt; if (d.tr <= 0) { d.tr = 0.035; puff('fire', { x: d.x, y: d.y, z: d.z, vx: U.rand(-0.3, 0.3), vy: U.rand(0.3, 1), vz: U.rand(-0.3, 0.3), drag: 2, buoy: 1, life: U.rand(0.25, 0.5), s0: 0.25, s1: 0.5, a0: 0.9, a1: 0, c0: 0xffe0a0, c1: 0xff7020, c2: 0x6a1a04, mid: 0.35 }); if (Math.random() < 0.4) puff('smoke', { x: d.x, y: d.y, z: d.z, vy: 0.6, drag: 0.8, life: 1.6, s0: 0.25, s1: 1.1, a0: 0.5, a1: 0, c0: 0x221e1a, c1: 0x6a6560 }); } } }
    const fade = d.t > 10 ? Math.max(0, 1 - (d.t - 10) / 2) : 1; if (fade <= 0) { _dm.makeScale(0, 0, 0); d.mesh.setMatrixAt(d.i, _dm); DEB.list.splice(k, 1); ch[d.mesh === DEB.shard ? 'shard' : 'rock'] = true; continue; }
    if (!d.rest || d.t > 10 || !d.placed) { _dq.setFromEuler(_de.set(d.rx, d.ry, d.rz)); _dm.compose(_dp.set(d.x, d.y, d.z), _dq, _ds.setScalar(d.sc * fade)); d.mesh.setMatrixAt(d.i, _dm); ch[d.mesh === DEB.shard ? 'shard' : 'rock'] = true; d.placed = d.rest; }
  }
  if (ch.rock) DEB.rock.instanceMatrix.needsUpdate = true; if (ch.shard) DEB.shard.instanceMatrix.needsUpdate = true;
}

/* ================= 車子爆炸：大小依車種，車殼燒黑，火繼續燒一段時間 ================= */
const SIZE = { tanker: 2.1, bus: 1.4, dump: 1.35, semi: 1.35, trailer: 1.2, scooter: 0.55, sports: 1.1 };
const FIRES = { // 燒毀的車：哪幾個地方在燒（車身座標 x 左右、y 高、z 前後）
  car: [[0, 0.75, 1.3, 1.1], [0, 1.0, -0.2, 0.9], [0, 0.6, -1.6, 0.6]], scooter: [[0, 0.55, 0.1, 0.6]],
  tanker: [[0, 2.2, -3.2, 1.6], [0, 2.4, -1.2, 1.8], [0, 2.3, 0.9, 1.6], [0, 1.6, 3.3, 1.2]], big: [[0, 1.4, 2.5, 1.3], [0, 1.6, 0, 1.2], [0, 1.4, -2.5, 1.1]],
};
/* 燒毀的車殼：原本的材質加上平滑雜訊混出鏽褐、煤灰黑、灰白灰燼，金屬不反光、車燈不亮（所有燒毀的車共用一個） */
let CHM = null;
const CHN = 'float chH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
  'float chN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(chH(i), chH(i + vec3(1, 0, 0)), f.x), mix(chH(i + vec3(0, 1, 0)), chH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(chH(i + vec3(0, 0, 1)), chH(i + vec3(1, 0, 1)), f.x), mix(chH(i + vec3(0, 1, 1)), chH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }\n';
const CHC = '#include <color_fragment>\n\t{ float n = chN(vLp * 1.7) * 0.62 + chN(vLp * 4.6) * 0.26 + chN(vLp * 12.0) * 0.12;\n' +
  '\tvec3 soot = vec3(0.018, 0.016, 0.015), rust = mix(vec3(0.11, 0.045, 0.018), vec3(0.22, 0.095, 0.04), chN(vLp * 6.0));\n' +
  '\tvec3 c = mix(soot, rust, smoothstep(0.48, 0.78, n)); c = mix(c, vec3(0.2, 0.19, 0.18), smoothstep(0.6, 0.92, chN(vLp * 3.2 + 7.0)) * 0.4);\n' +
  '\tdiffuseColor.rgb = mix(c, diffuseColor.rgb * 0.35, 0.12); }';
function charMat() {
  if (CHM) return CHM; const base = G.mat.pbr, m = base.clone(); m.color = new THREE.Color(1, 1, 1);
  m.onBeforeCompile = sh => {
    base.onBeforeCompile(sh);
    sh.vertexShader = 'varying vec3 vLp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLp = position;');
    sh.fragmentShader = 'varying vec3 vLp;\n' + CHN + sh.fragmentShader
      .replace('#include <color_fragment>', CHC)
      .replace('metalnessFactor *= vPbr.y;', 'metalnessFactor *= vPbr.y * 0.12;\n\troughnessFactor = max(roughnessFactor, 0.82);')
      .replace('totalEmissiveRadiance += diffuseColor.rgb * vPbr.z * uGlow;', '');
  };
  m.envMapIntensity = 0.3; /* 燒焦的表面幾乎不反射天空 */ m.customProgramCacheKey = () => 'vfx-char'; CHM = m; return m;
}
FX.explosion = function (x, z) { // entities.js 的 explode() 呼叫（原本是一顆橘色球＋臨時光源）
  let v = null, bd = 7; for (const q of G.vehicles) { if (!q.dead || (q.wreckT || 0) > 0.05) continue; const d = U.dist(q.x, q.z, x, z); if (d < bd) { bd = d; v = q; } }
  const type = v ? v.type : null, s = (type && SIZE[type]) || 1, again = v && v.vfxBoomT !== undefined && G.t - v.vfxBoomT < 0.3;
  boom(x, (v ? v.y : W.groundY(x, z)) + 0.9 * Math.min(1.5, s), z, 7 * (again ? Math.min(1.3, s * 0.6) : s), { kind: type === 'tanker' ? 'tanker' : v && v.spec.big ? 'big' : 'car' });
  if (v && !again) { v.vfxBoomT = G.t; VF.stats.burn++;
    const spots = FIRES[type === 'tanker' ? 'tanker' : type === 'scooter' ? 'scooter' : v.spec.big ? 'big' : 'car'], dur = type === 'tanker' ? 55 : type === 'scooter' ? 18 : v.spec.big ? 40 : 32;
    for (const q of spots) { const f = flame(v.x, v.y, v.z, dur * U.rand(0.8, 1.1), q[3], v); f.lx = q[0]; f.ly = q[1]; f.lz = q[2] * (v.spec.len / 4.5 > 1.5 ? 1 : v.spec.len / 4.5); }
    v.charred = true; if (v.g && v.g.material === G.mat.pbr) v.g.material = charMat(); /* 車殼燒成鏽褐、煤灰、灰燼 */
  }
};
/* 遊戲原本的 FX.part（方塊）全部換成粒子 */
const basePart = FX.part;
FX.part = function (x, y, z, kind, n, spd) {
  if (!init()) return basePart.apply(this, arguments);
  const L = lod(x, z), m = Math.max(1, Math.round(n * (L < 1 ? Math.max(0.3, L) : 1)));
  if (kind === 'smoke') for (let i = 0; i < m; i++) puff('smoke', { x: x + U.rand(-0.3, 0.3), y, z: z + U.rand(-0.3, 0.3), vx: U.rand(-1, 1) * spd * 0.5, vy: U.rand(0.8, 2.0), vz: U.rand(-1, 1) * spd * 0.5, drag: 0.8, buoy: 0.2, life: U.rand(1.6, 3), s0: U.rand(0.5, 0.9), s1: U.rand(2.0, 3.6), a0: 0.55, a1: 0, c0: 0x2a2724, c1: 0x5a5652, c2: 0x8a8682, vr: U.rand(-0.5, 0.5), fadeIn: 0.08 });
  else if (kind === 'fire') for (let i = 0; i < m; i++) puff('fire', { x: x + U.rand(-0.25, 0.25), y, z: z + U.rand(-0.25, 0.25), vx: U.rand(-1, 1) * spd * 0.4, vy: U.rand(1, 2.6), vz: U.rand(-1, 1) * spd * 0.4, drag: 1.5, buoy: 1, life: U.rand(0.3, 0.6), s0: U.rand(0.5, 0.8), s1: U.rand(1.2, 1.8), a0: 0.85, a1: 0, c0: 0xffe8b0, c1: 0xff8a20, c2: 0x8a2006, mid: 0.35, vr: U.rand(-2, 2) });
  else if (kind === 'spark') for (let i = 0; i < m; i++) { const a = Math.random() * 6.28, el = U.rand(-0.2, 1.1), sp = U.rand(0.6, 1.4) * spd * 2.2; puff('spark', { x, y, z, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.sin(a) * Math.cos(el) * sp, grav: 9.8, drag: 1.5, life: U.rand(0.2, 0.55), s0: U.rand(0.03, 0.06), s1: 0.015, a0: 1, a1: 0.3, c0: 0xfff6d0, c1: 0xffb050, c2: 0xd04000, stretch: 0.05, ground: true, bounce: 0.35 }); }
  else if (kind === 'blood') { if (VF.noBlood) return; for (let i = 0; i < m; i++) puff('blood', { x, y, z, vx: U.rand(-1, 1) * spd, vy: U.rand(0.5, 2), vz: U.rand(-1, 1) * spd, grav: 9.8, drag: 0.4, life: 2, s0: U.rand(0.02, 0.05), s1: 0.05, a0: 0.95, a1: 0.9, c0: 0x5a0306, ground: true, land: p => { if (Math.random() < 0.3) decal('splat', p.x, p.y, p.z, { size: U.rand(0.06, 0.16) }); } }); }
  else return basePart.apply(this, arguments);
};

/* ================= 每格更新 ================= */
const baseU = FX.update;
FX.update = function (dt) {
  baseU.call(this, dt);
  if (!init()) return; wrapPlayer();
  const cam = G.camera; cam.updateMatrixWorld(); const e = cam.matrixWorld.elements; CR.set(e[0], e[1], e[2]); CU.set(e[4], e[5], e[6]); CF.set(-e[8], -e[9], -e[10]);
  VF.lit = G.loot && G.loot.inside && G.loot.inside() ? Math.max(0.3, Math.min(1, (G.loot.cur().br || 0) + G.loot.torch * 0.5)) : 0.22 + 0.78 * (G.dayF === undefined ? 1 : G.dayF); if (DEC) DEC.mesh.material.uniforms.lit.value = 0.35 + 0.65 * VF.lit;
  stepFlames(dt); stepBlood(dt);
  const na = stepSys(SYS.a, dt), nb = stepSys(SYS.b, dt); VF.stats.live = na + nb; VF.stats.peak = Math.max(VF.stats.peak, na + nb); VF.stats.spawned = 0;
  stepDecals(dt); stepDebris(dt); stepLights(dt);
};
VF.lights = () => LIGHTS ? LIGHTS.map(L => L.l.intensity) : [];
VF.kinds = () => { const o = {}; if (SYS) for (const q of [SYS.a, SYS.b]) for (const p of q.list) o[p.k] = (o[p.k] || 0) + 1; return o; };
VF.count = () => SYS ? { alpha: SYS.a.list.length, add: SYS.b.list.length, decals: VF.decalCount(), debris: DEB.list.length, flames: FLAMES.length } : null;
})();
