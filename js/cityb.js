'use strict';
/* 真實中壢（畫面）：以 256 公尺為一塊，只在玩家附近產生道路、人行道、標線、建築（騎樓、店面、可進入的店）、招牌、路燈、行道樹、紅綠燈、河川、鐵路；遠的卸載。 */
(function () {
const W = G.world, RG = window.MAPRG; if (!W.ready) return;
const TL = G.texLib, TILE = W.TILE, key = W.key, R = W.roads, J = W.junctions, hash = W.hash, G2 = W.geo, SW = W.SW;
let LOAD_R = 520, DROP_R = 700; const UP = [0, 1, 0], DN = [0, -1, 0], H2 = Math.PI / 2;
W.setRange = (load, drop) => { LOAD_R = load; DROP_R = drop; }; // 手機版載入範圍小一點
const S = { asphalt: 0, pavers: 1, stone: 2, grass: 3, concrete: 4, field: 5, soil: 6, white: 7, gravel: 8, dark: 9, forest: 10 };
const SHOP = { grocery: 8, shutter: 9, eatery: 10, clothes: 11, scooter: 12, pharmacy: 13, half: 14, drinks: 15 };
const WALLC = [0xd9d6cc, 0xcbb894, 0xc9a59a, 0x9aa79b, 0xa9b4bd, 0x9b6f58, 0x56646f, 0x8a9096];
// 水：水面顏色（小地圖、大地圖的水色 W.WATER_MAP 是照遊戲裡白天看到的水面取的）、護岸水泥、河床、欄杆顏色
const WCOL = { river: 0x49695e, canal: 0x45645b, drain: 0x525e4c, pond: 0x3d6461 }, WALLK = { river: 0xaba89e, canal: 0xb2afa5, drain: 0xa7a49a, pond: 0x9a8f7a }, BEDK = { river: 0x8a8474, canal: 0x7c7262, drain: 0x766a5a, pond: 0x5f5646 }, RAILK = [0x4f7d62, 0x8d979e, 0x3f6e8c, 0xd5d5cf];
let wLast = null; // 上一段欄杆的終點（接著畫的時候不要重複立柱子）
let scene = null;
const MAT = W.mat = {};
const rgb = Batch.rgb;

/* ---------- 貼圖圖集 ---------- */
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function speck(x, w, h, amp) { const id = x.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; } x.putImageData(id, 0, 0); }
function paint(fn) { const c = cnv(512, 512), x = c.getContext('2d'); fn(x); return c; }
function groundAtlas() {
  const c = cnv(2048, 2048), x = c.getContext('2d');
  const put = (slot, src) => { x.drawImage(src, 0, 0, src.width, src.height, (slot % 4) * 512, Math.floor(slot / 4) * 512, 512, 512); };
  const tex = k => { const t = TL.groundTex(k), im = t.image; t.dispose(); return im; };
  put(0, tex('asphalt')); put(1, tex('pavers')); put(2, tex('stone')); put(3, tex('grass'));
  put(4, paint(x => { // 水泥地：每塊板子顏色略有差異、伸縮縫、細小的口香糖黑點與裂紋（不用大圓斑，避免重複時看起來像花紋）
    x.fillStyle = '#9a978f'; x.fillRect(0, 0, 512, 512);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const v = (Math.random() - 0.5) * 14 | 0; x.fillStyle = 'rgba(' + (v > 0 ? '255,255,250,' + (v / 180) : '30,28,24,' + (-v / 150)) + ')'; x.fillRect(a * 128, b * 128, 128, 128); }
    speck(x, 512, 512, 20);
    for (let i = 0; i < 260; i++) { const g = Math.random() < 0.5 ? 'rgba(40,38,34,.35)' : 'rgba(230,228,220,.25)'; x.fillStyle = g; x.fillRect(Math.random() * 512, Math.random() * 512, 1.5 + Math.random() * 2, 1.5 + Math.random() * 2); }
    for (let i = 0; i < 26; i++) { x.fillStyle = 'rgba(30,30,30,.45)'; x.beginPath(); x.ellipse(Math.random() * 512, Math.random() * 512, 1.5 + Math.random() * 2.5, 1.2 + Math.random() * 2, Math.random() * 3, 0, 7); x.fill(); } // 口香糖
    x.strokeStyle = 'rgba(40,38,34,.35)'; x.lineWidth = 1; for (let i = 0; i < 5; i++) { x.beginPath(); let px = Math.random() * 512, py = Math.random() * 512; x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (Math.random() - 0.5) * 50; py += (Math.random() - 0.5) * 50; x.lineTo(px, py); } x.stroke(); } // 裂紋
    x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 2.5; for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1; for (let i = 2; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
  }));
  put(5, paint(x => { x.fillStyle = '#5f8a3a'; x.fillRect(0, 0, 512, 512); for (let r = 0; r < 512; r += 16) { x.fillStyle = r % 32 ? 'rgba(40,70,25,.35)' : 'rgba(150,180,90,.25)'; x.fillRect(0, r, 512, 7); } speck(x, 512, 512, 30); for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(120,170,70,.6)' : 'rgba(60,100,40,.6)'; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 4); } }));
  put(6, paint(x => { x.fillStyle = '#7a6550'; x.fillRect(0, 0, 512, 512); speck(x, 512, 512, 40); for (let i = 0; i < 300; i++) { x.fillStyle = 'rgba(60,48,36,.4)'; x.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); } }));
  x.fillStyle = '#ffffff'; x.fillRect(3 * 512, 512, 512, 512);
  put(8, paint(x => { x.fillStyle = '#6e6a64'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { const g = 70 + Math.random() * 90 | 0; x.fillStyle = 'rgb(' + g + ',' + (g - 4) + ',' + (g - 10) + ')'; x.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); } }));
  put(9, paint(x => { x.fillStyle = '#34353a'; x.fillRect(0, 0, 512, 512); speck(x, 512, 512, 26); }));
  put(10, paint(x => { x.fillStyle = '#3d5a2c'; x.fillRect(0, 0, 512, 512); speck(x, 512, 512, 40); for (let i = 0; i < 600; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(90,70,40,.45)' : 'rgba(40,70,30,.5)'; x.fillRect(Math.random() * 512, Math.random() * 512, 4, 3); } }));
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
}
function buildingAtlas(lit) {
  const c = cnv(2048, 2048), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 2048);
  const put = (slot, src, sx, sy, sw, sh, dim) => { x.globalAlpha = dim || 1; x.drawImage(src, sx || 0, sy || 0, sw || src.width, sh || src.height, (slot % 4) * 512, Math.floor(slot / 4) * 512, 512, 512); x.globalAlpha = 1; };
  const FD = [['#d9d6cc', '#3b4a5a'], ['#cbb894', '#3f4c55'], ['#c9a59a', '#40484f'], ['#9aa79b', '#34424c'], ['#a9b4bd', '#2f4257'], ['#9b6f58', '#3a4650'], ['#56646f', '#22313f']];
  W.FACDEF = FD; for (let i = 0; i < 7; i++) { const t = TL.facadeTex(FD[i][0], FD[i][1], lit, i); put(i, t.image); t.dispose(); }
  if (!lit) put(7, paint(x => { x.fillStyle = '#8a9096'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 512; i += 16) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(i, 0, 3, 512); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(i + 3, 0, 2, 512); } x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 250, 512, 6); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(80,60,40,.12)'; x.fillRect(Math.random() * 512, Math.random() * 512, 3, 40 + Math.random() * 120); } }));
  const st = TL.shopTex(), im = st.image; st.dispose();
  for (let k = 0; k < 8; k++) put(8 + k, im, k * 256, 0, 256, 256, lit ? (k === 1 || k === 6 ? 0.15 : 0.9) : 1);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
}
const ATLAS_FN = 'varying float vSlot;\nvec2 atlasUv(vec2 uv, vec2 m) { float sl = floor(vSlot + 0.5); vec2 cell = vec2(mod(sl, 4.0), 3.0 - floor(sl / 4.0)) * 0.25; return cell + clamp(0.006 + fract(uv) * 0.988, m, 1.0 - m) * 0.25; }\nvoid atlasG(vec2 uv, out vec2 gx, out vec2 gy, out vec2 m) { gx = dFdx(uv); gy = dFdy(uv); vec2 e = abs(gx) + abs(gy); float k = min(1.0, 0.5 / max(max(e.x, e.y), 1e-6)); gx *= k * 0.25; gy *= k * 0.25; m = 0.006 + e * k * 0.5; }\n'; // 一個像素蓋到的範圍（e）越大，取樣越往格子中間縮：不然遠處縮圖會混到隔壁格的顏色，草地上每 6 公尺出現一條白線
W.uWet = { value: 0 }; W.uWetSky = { value: new THREE.Color(0x9aa4ae) }; // 地面濕的程度（weather.js 控制）
function atlasMat(map, emap) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  if (emap) { m.emissiveMap = emap; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0; }
  m.onBeforeCompile = sh => {
    sh.uniforms.uWet = W.uWet; sh.uniforms.uWetSky = W.uWetSky; // 下雨：地面變暗、斜看時反射天空（濕柏油路）
    sh.fragmentShader = 'uniform float uWet;\nuniform vec3 uWetSky;\n' + sh.fragmentShader.replace('#include <output_fragment>', '\tfloat wf = uWet * ' + (emap ? '0.3' : '1.0') + ';\n\tfloat fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);\n\toutgoingLight = outgoingLight * (1.0 - 0.36 * wf) + uWetSky * fr * 0.55 * wf;\n#include <output_fragment>');
    sh.vertexShader = 'attribute vec3 pbr;\nvarying float vSlot;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSlot = pbr.x;');
    sh.fragmentShader = ATLAS_FN + sh.fragmentShader
      .replace('#include <map_fragment>', 'vec2 agx, agy, agm; atlasG(vUv, agx, agy, agm);\n#ifdef USE_MAP\n\tvec4 sampledDiffuseColor = textureGrad(map, atlasUv(vUv, agm), agx, agy);\n\tdiffuseColor *= sampledDiffuseColor;\n#endif')
      .replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\n\tvec4 emissiveColor = textureGrad(emissiveMap, atlasUv(vUv, agm), agx, agy);\n\ttotalEmissiveRadiance *= emissiveColor.rgb;\n#endif');
  };
  m.customProgramCacheKey = () => 'atlas' + (emap ? 'E' : '');
  return m;
}
/* 招牌圖集（4096×2560）：上面 512 格橫招牌（256×64），下面 128 格直招牌（64×256），同樣文字共用一格 */
const SGW = 4096, SGH = 2560, NH = 512, NV = 128;
const signC = cnv(SGW, SGH), signX = signC.getContext('2d'), signs = new Map(), freeH = [], freeV = [];
for (let i = NH - 1; i >= 0; i--) freeH.push(i); for (let i = NV - 1; i >= 0; i--) freeV.push(i);
let signDirty = false, signMiss = 0; const signPend = [];
/* 把新加的招牌送到顯示卡：只更新那一小格（整張 4096×2560 重傳會卡），全部送完再重算一次縮圖 */
function signFlush() {
  if (!signDirty) return; signDirty = false;
  const tex = MAT.signTex, rd = G.renderer, pr = rd && rd.properties.get(tex);
  if (!pr || !pr.__webglTexture || !rd.copyTextureToTexture) { tex.needsUpdate = true; signPend.length = 0; return; }
  const V = new THREE.Vector2();
  for (let i = 0; i < signPend.length; i++) {
    const q = signPend[i], src = new THREE.CanvasTexture(q.im); src.flipY = tex.flipY;
    tex.generateMipmaps = i === signPend.length - 1; // 最後一張送完才重算縮圖
    V.set(q.x, SGH - q.y - q.h); rd.copyTextureToTexture(V, src, tex); src.dispose();
  }
  tex.generateMipmaps = true; signPend.length = 0;
}
W.seats = []; // 可以坐的位置（店外塑膠椅、攤販旁、店裡的椅子）：{x, z, yaw 面向桌子, tx, tz 桌子中心, tyRel 桌面離地高度, tile}
W.sfSide = new Map(); // 房子編號 → 一樓是鐵捲門、店面貼圖的那一面
W.shopStat = { room: 0, closed: 0, flat: 0 }; // 建過的區塊裡：能進去的店、拉下鐵捲門的店面、只有貼圖進不去的真實店家
W.signStats = () => ({ usedH: NH - freeH.length, usedV: NV - freeV.length, miss: signMiss });
W.signDebug = () => ({ tex: MAT.signTex, canvas: signC, keys: [...signs.keys()], map: signs });
function signCell(text, vert, style) {
  const k = (vert ? 'v' : 'h') + (style || '') + text; let s = signs.get(k);
  if (s) { s.n++; return s; }
  const pool = vert ? freeV : freeH; if (!pool.length) { signMiss++; return null; }
  const id = pool.pop(), t = TL.signTex(text, vert, style), im = t.image; t.dispose();
  let x, y, w, h; if (vert) { w = 64; h = 256; x = (id % 64) * 64; y = 2048 + Math.floor(id / 64) * 256; } else { w = 256; h = 64; x = (id % 16) * 256; y = Math.floor(id / 16) * 64; }
  signX.clearRect(x, y, w, h); signX.drawImage(im, x, y, w, h); signDirty = true; signPend.push({ x, y, w, h, im });
  s = { k, id, vert, n: 1, u0: (x + 1) / SGW, u1: (x + w - 1) / SGW, v0: 1 - (y + h - 1) / SGH, v1: 1 - (y + 1) / SGH }; signs.set(k, s); return s;
}
function signFree(s) { if (--s.n > 0) return; signs.delete(s.k); (s.vert ? freeV : freeH).push(s.id); }

/* 水面的波紋法線貼圖：幾組整數波長的正弦波疊起來（可以無縫重複） */
function waterNormals() {
  const N = 256, c = cnv(N, N), x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data, h = new Float32Array(N * N), wv = [];
  for (let k = 0; k < 16; k++) { let kx = 0, kz = 0; while (!kx && !kz) { kx = Math.round((Math.random() - 0.5) * 14); kz = Math.round((Math.random() - 0.5) * 14); } wv.push([kx, kz, 1 / Math.hypot(kx, kz), Math.random() * TAU]); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let v = 0; for (const w of wv) v += w[2] * Math.sin(TAU * (w[0] * i + w[1] * j) / N + w[3]); h[j * N + i] = v; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = h[j * N + (i + 1) % N] - h[j * N + (i + N - 1) % N], dz = h[((j + 1) % N) * N + i] - h[((j + N - 1) % N) * N + i], s = 2.2, l = Math.hypot(dx * s, dz * s, 1), o = 4 * (j * N + i);
    d[o] = (-dx * s / l * 0.5 + 0.5) * 255; d[o + 1] = (-dz * s / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
  }
  x.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function makeMats() {
  const ga = groundAtlas(); MAT.ground = atlasMat(ga);
  const ba = buildingAtlas(false), be = buildingAtlas(true); MAT.bld = atlasMat(ba, be);
  MAT.vc = G.mat.vc;
  MAT.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  W.uSig = { value: new THREE.Vector2(2, 0) };
  MAT.glow.onBeforeCompile = sh => {
    sh.uniforms.uSig = W.uSig;
    sh.vertexShader = 'attribute vec3 pbr;\nvarying vec3 vSig;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSig = pbr;');
    sh.fragmentShader = 'varying vec3 vSig;\nuniform vec2 uSig;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tif (vSig.x > 0.5) { float st = vSig.x < 1.5 ? uSig.x : uSig.y; if (abs(st - vSig.y) > 0.5) diffuseColor.rgb *= 0.07; }');
  };
  MAT.glow.customProgramCacheKey = () => 'glowsig';
  const st = new THREE.CanvasTexture(signC); st.encoding = THREE.sRGBEncoding; st.anisotropy = 4; MAT.signTex = st;
  MAT.sign = new THREE.MeshBasicMaterial({ map: st, toneMapped: false, transparent: false });
  // 水面：會反射天空、有細小波紋（法線貼圖慢慢移動），顏色由頂點色決定（河、圳、排水溝、埤塘不一樣）
  // 靜水（埤塘）和流水（河、圳、溝）：兩層波紋法線貼圖在著色器裡移動。流水的貼圖座標是「往下游的距離、離中心線的距離」，所以波紋順著河道往下游流
  const wn = waterNormals();
  MAT.water = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.05, transparent: true, opacity: 0.93, normalMap: wn, normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: 1 });
  MAT.waterF = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, transparent: true, opacity: 0.93, normalMap: wn, normalScale: new THREE.Vector2(0.42, 0.42), envMapIntensity: 1 });
  W.uWT = { value: 0 };
  for (const [m, flow] of [[MAT.water, false], [MAT.waterF, true]]) {
    m.onBeforeCompile = sh => {
      sh.uniforms.uWT = W.uWT;
      sh.fragmentShader = 'uniform float uWT;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps).replace('vec3 mapN = texture2D( normalMap, vUv ).xyz * 2.0 - 1.0;', flow
        ? 'vec3 mapN = texture2D( normalMap, vUv + vec2( -uWT * 0.15, 0.0 ) ).xyz + texture2D( normalMap, vUv * vec2( 0.6, 1.45 ) + vec2( -uWT * 0.11, 0.37 ) ).xyz * 0.8 - 0.9;' // 兩層都往 +u（下游）走，速度不同
        : 'vec3 mapN = texture2D( normalMap, vUv + vec2( uWT * 0.012, uWT * 0.007 ) ).xyz + texture2D( normalMap, vUv * 1.37 + vec2( -uWT * 0.009, uWT * 0.011 ) ).xyz - 1.0;'); // 靜水：兩層往不同方向慢慢飄
    };
    m.customProgramCacheKey = () => flow ? 'waterF' : 'waterS';
  }
  // 水上的地面挖掉：先畫水域的形狀到模板緩衝（看不見），之後畫的一般地面在那裡不畫，就看得到凹下去的河道
  MAT.mask = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilFail: THREE.ReplaceStencilOp });
  MAT.groundS = atlasMat(ga); Object.assign(MAT.groundS, { stencilWrite: true, stencilWriteMask: 0, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp });
  MAT.glass = new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const pc = cnv(128, 128), px = pc.getContext('2d'), gr = px.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.55)'); gr.addColorStop(0.65, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); px.fillStyle = gr; px.fillRect(0, 0, 128, 128);
  const pt = new THREE.CanvasTexture(pc); pt.encoding = THREE.sRGBEncoding;
  MAT.pool = new THREE.MeshBasicMaterial({ map: pt, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
  W.facMats = [MAT.bld]; W.glowMat = MAT.glow; W.shopMat = MAT.bld; W.poolMat = MAT.pool; W.waterMat = MAT.water; W.waterFMat = MAT.waterF;
}

/* ---------- 幾何小工具 ---------- */
function tri3(b, a, c, d, col, uvS) { const cr = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]); if (cr < 0) { const t = c; c = d; d = t; } const uv = q => [q[0] / uvS, -q[2] / uvS]; b.tri(a, c, d, UP, UP, UP, col, uv(a), uv(c), uv(d)); }
function quadFlat(b, P, y, slot, col, uvS) {
  b.pbr(slot, 0, 0); const cc = rgb(col);
  let A = [P[0], y, P[1]], Bq = [P[2], y, P[3]], C = [P[4], y, P[5]], D = [P[6], y, P[7]];
  const cr = (Bq[2] - A[2]) * (C[0] - A[0]) - (Bq[0] - A[0]) * (C[2] - A[2]); if (cr < 0) { const t = Bq; Bq = D; D = t; }
  const uv = q => [q[0] / uvS, -q[2] / uvS]; b.quadUV(A, Bq, C, D, UP, UP, UP, UP, cc, uv(A), uv(Bq), uv(C), uv(D));
}
/* 沿線段 a→b、在右側偏移 o0..o1 之間的帶狀平面 */
function band(b, ax, az, bx, bz, o0, o1, y, slot, col, uvS) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.02) return; const rx = -dz / L, rz = dx / L;
  quadFlat(b, [ax + rx * o0, az + rz * o0, bx + rx * o0, bz + rz * o0, bx + rx * o1, bz + rz * o1, ax + rx * o1, az + rz * o1], y, slot, col, uvS);
}
function disc(b, x, z, r, y, slot, col, uvS, seg) { seg = seg || 10; b.pbr(slot, 0, 0); const cc = rgb(col); for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2; tri3(b, [x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], cc, uvS); } }
function polyFlat(b, p, y, slot, col, uvS) {
  if (p.length < 6) return; const pts = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], p[i + 1]));
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { return; }
  b.pbr(slot, 0, 0); const cc = rgb(col);
  for (const t of tris) { const a = pts[t[0]], c = pts[t[1]], d = pts[t[2]]; tri3(b, [a.x, y, a.y], [c.x, y, c.y], [d.x, y, d.y], cc, uvS); }
}
/* 牆面：a→b 的外側（逆時針多邊形的外法線＝(dz,-dx)），u 以公尺計 */
function wallQ(b, ax, az, bx, bz, y0, y1, slot, col, u0, uS, vS, out) {
  const L = Math.hypot(bx - ax, bz - az); if (L < 0.02 || y1 <= y0) return;
  const nx = (bz - az) / L * (out || 1), nz = -(bx - ax) / L * (out || 1), n = [nx, 0, nz]; b.pbr(slot, 0, 0); const cc = rgb(col);
  const ua = u0 / uS, ub = (u0 + L) / uS, va = y0 / vS, vb = y1 / vS;
  if ((out || 1) > 0) b.quadUV([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], n, n, n, n, cc, [ua, va], [ub, va], [ub, vb], [ua, vb]);
  else b.quadUV([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], n, n, n, n, cc, [ua, va], [ub, va], [ub, vb], [ua, vb]);
}
/* 把多邊形第 k 條邊往內推 d 公尺 */
function moveEdge(p, k, d) {
  const n = p.length / 2, q = p.slice(), a = k, c = (k + 1) % n, dx = p[2 * c] - p[2 * a], dz = p[2 * c + 1] - p[2 * a + 1], L = Math.hypot(dx, dz), ix = -dz / L * d, iz = dx / L * d;
  q[2 * a] += ix; q[2 * a + 1] += iz; q[2 * c] += ix; q[2 * c + 1] += iz; return q;
}
/* 從邊 k 的中點往內量到對面的深度 */
function depthOf(p, k) {
  const n = p.length / 2, a = k, c = (k + 1) % n, mx = (p[2 * a] + p[2 * c]) / 2, mz = (p[2 * a + 1] + p[2 * c + 1]) / 2, dx = p[2 * c] - p[2 * a], dz = p[2 * c + 1] - p[2 * a + 1], L = Math.hypot(dx, dz);
  const ix = -dz / L, iz = dx / L, ex = mx + ix * 200, ez = mz + iz * 200; let best = 200;
  for (let i = 0; i < n; i++) { if (i === k) continue; const j = (i + 1) % n, t = G2.segX(mx + ix * 0.05, mz + iz * 0.05, ex, ez, p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]); if (t >= 0) best = Math.min(best, t * 200); }
  return best;
}
/* 旋轉座標系：沿著店面 u（從外面看由左到右）、往外 o */
function frame(ax, az, bx, bz) { // 牆 a→b（逆時針），外面看起來 b 在左、a 在右
  const L = Math.hypot(ax - bx, az - bz), tx = (ax - bx) / L, tz = (az - bz) / L, nx = -tz, nz = tx;
  return { L, tx, tz, nx, nz, ry: Math.atan2(-tz, tx), yaw: Math.atan2(nx, nz), P: (u, o) => [bx + tx * u + nx * o, bz + tz * u + nz * o] };
}

/* ---------- 區塊 ---------- */
const tiles = W.tiles = new Map(), queue = [];
W.onTile = []; W.onUntile = []; W.prof = {};
function roadY(r) { return r.c <= 3 ? 0.07 : r.c === 4 ? 0.065 : r.c === 5 ? 0.06 : r.c <= 7 ? 0.055 : r.c <= 9 ? 0.05 : 0.045; }
function cutsOf(r) { if (r.cuts) return r.cuts; const c = []; for (let k = 0; k < r.j.length; k += 2) { const q = J[r.j[k + 1]]; if (q.deg >= 3) c.push(r.len[r.j[k]], q.r + 1.5); } return (r.cuts = c); }
const cutAt = (c, s, pad) => { for (let k = 0; k < c.length; k += 2) if (Math.abs(s - c[k]) < c[k + 1] + (pad || 0)) return true; return false; };
/* 把一段 [s0,s1] 依截斷區切成可畫的小段 */
function spans(c, s0, s1, pad) { const out = []; let a = s0; const step = 0.5; let on = !cutAt(c, s0, pad), st = s0; for (let s = s0 + step; s <= s1 + 1e-6; s += step) { const v = !cutAt(c, Math.min(s, s1), pad); if (v !== on) { if (on) out.push(st, s); on = v; st = s; } } if (on) out.push(st, s1); return out; }

/* 這一格（32 公尺）的地面是不是市區的水泥地：有房子，或附近有房子又有路。只有路沒有房子的地方（郊外的路口、交流道旁）是草地 */
W.urbCell = function (ci, cj) {
  if (W.density(ci, cj) >= 1 || Math.hypot(ci * 32 + 16, cj * 32 + 16) < 350) return true; let d = 0, rd = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { d += W.density(ci + a, cj + b); const sg = W.segGrid.get(key(ci + a, cj + b)); if (sg) for (const v of sg) if (R[v >> 12].c <= 9) rd++; }
  return d >= 2 && rd >= 3 || d >= 1 && rd >= 8;
};
/* 產生一個區塊。寫成 generator：遊戲進行中每個畫面只做幾毫秒（W.stepBuild），走路開車都不會卡；開場、傳送時一次做完 */
function buildTile(tx, tz) { const g = buildTileGen(tx, tz, {}); let r, t1 = performance.now(); while (!(r = g.next()).done) { if (W.prof.on) t1 = profStep(r, t1); } return r.value; }
/* 測試用（W.prof.on = true 才記）：每一步最久花多少毫秒（W.prof.max）、總共花多少（W.prof.sum） */
function profStep(r, t1) { const t2 = performance.now(), k = r.done ? 'done' : String(r.value).replace(/^b\d+$/, 'b'), d = t2 - t1, P = W.prof; P.max = P.max || {}; P.sum = P.sum || {}; if (!(P.max[k] >= d)) P.max[k] = d; P.sum[k] = (P.sum[k] || 0) + d; return t2; }
function* buildTileGen(tx, tz, hold) {
  const X0 = tx * TILE, Z0 = tz * TILE, X1 = X0 + TILE, Z1 = Z0 + TILE, K = key(tx, tz);
  const T = { tx, tz, k: K, meshes: [], rooms: [], shops: [], seats: [], signs: [], parkCars: [], parkScooters: [], x: X0 + TILE / 2, z: Z0 + TILE / 2 }; hold.T = T;
  const gnd = new Batch(), bl = new Batch(), vc = new Batch(), det = new Batch(), glow = new Batch(), pool = new Batch(), wat = new Batch(), gls = new Batch(), sg = new Batch();
  const base = new Batch(), msk = new Batch(), wfl = new Batch(); // base：一般地面（水上的部分會被挖掉）；msk：水域的形狀（模板）；wfl：會流動的水面
  glow.pbr(0, 0, 0);
  const inT = (x, z) => x >= X0 && x < X1 && z >= Z0 && z < Z1;
  const thin = (x, z, r, h) => W.addCollider(x - r, z - r, x + r, z + r, h, true, T);
  const MC = { T, K, X0, Z0, X1, Z1, base, quadFlat, S, vc, det, glow, thin, frame, wallQ, polyFlat, GLOWB: (...a) => GLOWB(...a), POOL: (...a) => POOL(...a), tree: (...a) => tree(...a), sign: (text, x, y, z, nx, nz, w, h, style) => { const cell = signCell(text, false, style); if (cell) { T.signs.push(cell); signQuad(x, y, z, nx, nz, w, h, cell); } } }; // 給 landmarks.js 用的工具
  const GLOWB = (x, y, z, w, h, d, color, ry) => { glow.pbr(0, 0, 0); glow.box(x, y, z, w, h, d, { color, bottom: true, ry }); };
  const POOL = (x, z, r, y, color) => { pool.plane(x - r, z - r, x + r, z + r, y, color); };

  const LS = { 1: [S.concrete, 0xf2f0ea, 8], 2: [S.concrete, 0xffffff, 8], 3: [S.concrete, 0xd8d8d8, 8], 4: [S.field, 0xffffff, 12], 5: [S.grass, 0xffffff, 6], 6: [S.forest, 0xffffff, 8], 7: [S.gravel, 0xd0d0d0, 4], 8: [S.soil, 0xffffff, 6], 9: [S.stone, 0xffffff, 4], 10: [S.concrete, 0xe8e4dc, 8], 11: [S.grass, 0xffffff, 6], 12: [S.grass, 0xe8ffe0, 6], 13: [S.dark, 0xffffff, 6], 14: [S.concrete, 0xeeeeee, 8], 16: [S.stone, 0xffffff, 4], 17: [S.grass, 0xf0f2e2, 6] }; // 17：軍營（草地、稀疏的樹，外圍是 scenery.js 的高牆）
  /* 地面：每 32 公尺一格。附近有建築（市區）是水泥地，其他是草地；整格都在同一塊農田、草地、樹林裡，底下就鋪一樣的（不然拼接縫會透出一條一條白線） */
  for (let i = X0; i < X1; i += 32) for (let j = Z0; j < Z1; j += 32) {
    const same = (W.landTile.get(K) || []).find(l => { const ls = LS[l.t], bb = l.bb; return ls && ls[0] !== S.concrete && bb[0] <= i && bb[1] <= j && bb[2] >= i + 32 && bb[3] >= j + 32 && G2.pip(l.p, i + 16, j + 16) && G2.pip(l.p, i + 0.1, j + 0.1) && G2.pip(l.p, i + 31.9, j + 0.1) && G2.pip(l.p, i + 31.9, j + 31.9) && G2.pip(l.p, i + 0.1, j + 31.9); });
    if (same) { const ls = LS[same.t]; quadFlat(base, [i, j, i + 32, j, i + 32, j + 32, i, j + 32], 0, ls[0], ls[1], ls[2]); continue; }
    const urb = W.urbCell(Math.floor(i / 32), Math.floor(j / 32)), slot = urb ? S.concrete : S.grass;
    quadFlat(base, [i, j, i + 32, j, i + 32, j + 32, i, j + 32], 0, slot, slot === S.grass ? 0xd8e0c8 : 0xffffff, slot === S.grass ? 6 : 8);
  }
  yield 'ground';
  /* 土地使用 */
  for (const l of W.landTile.get(K) || []) {
    const ls = LS[l.t]; if (!ls) continue; const p = G2.clip(l.p, X0, Z0, X1, Z1); if (p.length < 6) continue;
    polyFlat(base, p, l.t === 13 ? 0.025 : 0.02, ls[0], ls[1], ls[2]);
    if (l.t === 6 || l.t === 11 || l.t === 17) { // 樹林、公園、營區裡種樹
      const nm = l.n >= 0 ? W.name(l.n) : '', ar = Math.abs(G2.area(p)); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let q = 0; q < p.length; q += 2) { x0 = Math.min(x0, p[q]); x1 = Math.max(x1, p[q]); z0 = Math.min(z0, p[q + 1]); z1 = Math.max(z1, p[q + 1]); }
      const onPath = (x, z) => { for (const v of W.segGrid.get(W.key(Math.floor(x / 32), Math.floor(z / 32))) || []) { const rd = R[v >> 12], i = v & 4095, q = rd.p; if (G2.near(x, z, q[2 * i], q[2 * i + 1], q[2 * i + 2], q[2 * i + 3])[3] < (rd.w / 2 + 0.7) ** 2) return true; } return false; }; // 步道、小路也不能長樹
      const clear = (x, z, r) => G2.pip(p, x, z) && !W.roadPush(x, z, r) && !onPath(x, z) && !W.hitsSolid(x, z, r + 0.3) && !(W.waterBlock && W.waterBlock(x, z, 1.4)) && !(W.dockPath && W.dockPath(x, z, 1)); /* dockPath：快艇碼頭的走道（boatdock.js） */
      if (l.t === 6 || /^虎頭山/.test(nm)) { // 樹林：一格 11 公尺一棵，留一些空隙；用三角形比較少的樹
        let wt = performance.now(); for (let a = Math.ceil(x0 / 11); a * 11 < x1 + 8; a++) for (let b = Math.ceil(z0 / 11); b * 11 < z1 + 8; b++) { const x = a * 11 + (hash(a, b * 3 + 1) - 0.5) * 8, z = b * 11 + (hash(b, a * 3 + 2) - 0.5) * 8, h = hash(a * 5 + 1, b * 7 + 3); if (x < X0 || x >= X0 + TILE || z < Z0 || z >= Z0 + TILE || h < 0.1 || !clear(x, z, 1.2)) continue; woodTree(x, z, 0.85 + h * 0.75, a * 3 + b, h < 0.34); if (performance.now() - wt > 3) { yield 'land'; wt = performance.now(); } }
      } else { // 公園、營區：在這塊地的範圍裡找位置（大草坪只種幾棵）
        const n = Math.min(80, Math.floor(ar / (l.t === 17 ? 480 : /草坪|草原/.test(nm) ? 1600 : 360))), tries = Math.min(400, Math.ceil(n * Math.max(1, (x1 - x0) * (z1 - z0) / Math.max(1, ar)))); let got = 0;
        for (let q = 0; q < tries && got < n; q++) { const x = x0 + hash(l.n * 31 + q, tx * 7 + tz) * (x1 - x0), z = z0 + hash(q * 17 + 5, tz * 13 + tx) * (z1 - z0); if (!clear(x, z, 1)) continue; tree(x, z, 0.8 + hash(q, 9) * 0.5); got++; }
      }
    }
  }
  if (window.KITP) for (const kp of KITP.list) for (const q of kp.d.low || []) { const c = kp.world((q[0] + q[2]) / 2, (q[1] + q[3]) / 2); if (!inT(c[0], c[1])) continue; quadFlat(msk, [...kp.world(q[0], q[1]), ...kp.world(q[2], q[1]), ...kp.world(q[2], q[3]), ...kp.world(q[0], q[3])], 0, 0, 0xffffff, 8); } // 細緻地標裡比地面低的水池、水溝：地板挖洞
  yield 'land';
  /* 水：河道、圳溝、埤塘挖到地面以下，河岸牆、河床、水面、護欄；路跨過水的地方是橋 */
  yield* waterTile();
  /* 鐵路 */
  for (const rl of W.railTile.get(K) || []) {
    if (rl.tu) continue; const elevR = rl.b && rl.L > 150, p = rl.p, y = elevR ? 6.5 : 0.06; // 短的鐵路橋（過溪）和地面同高，長的高架橋才架高
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], mx = (ax + bx) / 2, mz = (az + bz) / 2; if (!inT(mx, mz)) continue;
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; const dx = (bx - ax) / L, dz = (bz - az) / L, rx = -dz, rz = dx;
      if (elevR) { vc.box(mx, y - 0.5, mz, 5, 1, L + 0.1, { color: 0x9a9890, ry: Math.atan2(dx, dz) }); if (i % 6 === 0) vc.box(ax, (y - 1) / 2, az, 1.4, y - 1, 1.4, { color: 0x8a8880 }); }
      else band(gnd, ax, az, bx, bz, -2.2, 2.2, y, S.gravel, 0xffffff, 3);
      for (const s of [-0.54, 0.54]) vc.box(mx + rx * s, y + 0.1, mz + rz * s, 0.08, 0.14, L + 0.02, { color: 0x6a6e74, ry: Math.atan2(dx, dz) });
      for (let q = 0.3; q < L; q += 0.7) det.box(ax + dx * q, y + 0.03, az + dz * q, 0.22, 0.08, 2.0, { color: 0x5a4a3a, ry: Math.atan2(dx, dz) + H2 });
    }
  }
  yield 'water';
  /* 道路 */
  let hwT0 = performance.now(); // 道路（尤其國道的橋面、護欄、橋墩）比較花時間：每做 4 ms 就讓出一次（交流道那幾格才不會卡一下）
  for (const v of W.segTile.get(K) || []) {
    if (performance.now() - hwT0 > 4) { yield 'roads'; hwT0 = performance.now(); }
    const r = R[v >> 12], i = v & 4095, p = r.p, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
    if (r.tu || r.kit) continue; // kit：路面是細緻地標自己的（kitdata.js）
    if (r.elev) { hwSeg(r, v >> 12, i); continue; } // 國道（整個是高架層）：橋面、引道、護欄、車道線、橋墩、路燈（hwSeg）
    const y = roadY(r), slot = r.c === 10 ? S.pavers : r.c === 11 ? S.soil : r.c === 12 ? S.concrete : S.asphalt, hw = r.w / 2;
    band(r.c >= 10 ? base : gnd, ax, az, bx, bz, -hw, hw, y, slot, r.c === 12 ? 0xd8d4cc : 0xffffff, r.c >= 10 ? 4 : 8); // 步道、小路放在會被挖掉的地面（沿著河的步道不會浮在水上）
    if (r.c > 9) continue;
    const s0 = r.len[i], s1 = r.len[i + 1], cuts = cutsOf(r), L = s1 - s0; if (L < 0.05) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L, P = (s, o) => [ax + dx * (s - s0) - dz * o, az + dz * (s - s0) + dx * o];
    const mark = (o0, o1, col, dash) => { const sp = spans(cuts, s0, s1, 0.5); for (let k = 0; k < sp.length; k += 2) { let a = sp[k], b2 = sp[k + 1]; if (dash) { for (let s = Math.ceil(a / dash[1]) * dash[1]; s < b2; s += dash[1]) { const e = Math.min(b2, s + dash[0]), A = P(s, 0), Bq = P(e, 0); band(gnd, A[0], A[1], Bq[0], Bq[1], o0, o1, y + 0.012, S.white, col, 1); } } else { const A = P(a, 0), Bq = P(b2, 0); band(gnd, A[0], A[1], Bq[0], Bq[1], o0, o1, y + 0.012, S.white, col, 1); } } };
    if (!r.o && r.w >= 8.5) { mark(-0.22, -0.1, 0xd8b227); mark(0.1, 0.22, 0xd8b227); }               // 雙黃線
    if (r.w >= 12.5) { const lo = r.o ? r.w / 4 : r.w / 4; for (const o of (r.o ? [0] : [-lo, lo])) mark(o - 0.07, o + 0.07, 0xdddddd, [3.5, 8]); }  // 車道虛線
    if (r.c <= 5) { mark(hw - 0.45, hw - 0.3, 0xdddddd); mark(-hw + 0.3, -hw + 0.45, 0xdddddd); }       // 路邊白線
    if (r.sw) for (const sd of r.swSides) { // 人行道與路緣
      const sp = spans(r.swCut, s0, s1, 0);
      for (let k = 0; k < sp.length; k += 2) {
        const A = P(sp[k], 0), Bq = P(sp[k + 1], 0), o0 = sd > 0 ? hw : -hw - SW, o1 = sd > 0 ? hw + SW : -hw;
        band(gnd, A[0], A[1], Bq[0], Bq[1], o0, o1, 0.12, S.pavers, 0xffffff, 3);
        const cx0 = A[0] - dz * hw * sd, cz0 = A[1] + dx * hw * sd, cx1 = Bq[0] - dz * hw * sd, cz1 = Bq[1] + dx * hw * sd;
        wallQ(gnd, cx0, cz0, cx1, cz1, y, 0.12, S.concrete, 0xbab6ae, 0, 2, 2, sd > 0 ? 1 : -1);
        if (r.c <= 4 && sd !== 0) { // 行道樹
          for (let s = Math.ceil(sp[k] / 11) * 11 + 5; s < sp[k + 1] - 2; s += 11) { if (s < s0 || s >= s1) continue; const q0 = P(s, sd * (hw + SW - 0.75)), q = W.offRoad(q0[0], q0[1], 0.3); if (!q || W.hitsSolid(q[0], q[1], 0.9)) continue; if (!tree(q[0], q[1], 0.75 + hash(Math.round(s), r.n) * 0.35)) continue; /* 沒種樹就不留土坑 */ gnd.pbr(S.soil, 0, 0); quadFlat(gnd, [q[0] - 0.55, q[1] - 0.55, q[0] + 0.55, q[1] - 0.55, q[0] + 0.55, q[1] + 0.55, q[0] - 0.55, q[1] + 0.55], 0.125, S.soil, 0x8a7a66, 2); }
        }
      }
    }
    // 路燈：每 32 公尺一盞，左右交錯
    if (r.c <= 6 && r.w >= 6) for (let s = Math.ceil(s0 / 32) * 32 + 16; s < s1; s += 32) {
      if (cutAt(cuts, s, 2)) continue; const sd = (Math.floor(s / 32) + r.n) % 2 ? 1 : -1, off = hw + (r.sw ? 0.5 : 0.4), q = P(s, sd * off);
      const lq = W.offRoad(q[0], q[1], 0.2); if (!lq || W.hitsSolid(lq[0], lq[1], 0.5)) continue; lamp(lq[0], lq[1], -sd * -dz, -sd * dx, Math.min(2.6, hw - 0.5)); // 路燈不能立在車道上
    }
    // 電線桿與電線（巷弄）
    if (r.c >= 6 && r.c <= 8 && r.w < 9) for (let s = Math.ceil(s0 / 34) * 34 + 7; s < s1; s += 34) {
      if (cutAt(cuts, s, 1)) continue; const q0 = P(s, hw + 0.45), q = W.offRoad(q0[0], q0[1], 0.25); if (!q || W.hitsSolid(q[0], q[1], 0.4)) continue; upole(q[0], q[1], dx, dz); // 碰到別條路的車道就往路邊推
      if (s + 34 <= r.len[r.len.length - 1]) { const e = W.edgeAt(v >> 12, s + 34); const n2 = r.len.length; let k2 = i; while (k2 < n2 - 2 && r.len[k2 + 1] < s + 34) k2++; const qx = p[2 * k2] + (p[2 * k2 + 2] - p[2 * k2]) * ((s + 34 - r.len[k2]) / ((r.len[k2 + 1] - r.len[k2]) || 1)), qz = p[2 * k2 + 1] + (p[2 * k2 + 3] - p[2 * k2 + 1]) * ((s + 34 - r.len[k2]) / ((r.len[k2 + 1] - r.len[k2]) || 1)); const d2x = p[2 * k2 + 2] - p[2 * k2], d2z = p[2 * k2 + 3] - p[2 * k2 + 1], l2 = Math.hypot(d2x, d2z) || 1, nq = W.offRoad(qx - d2z / l2 * (hw + 0.45), qz + d2x / l2 * (hw + 0.45), 0.25); if (nq) wires(q[0], q[1], nq[0], nq[1], dx, dz); }
    }
    // 路邊停車
    if ((r.c === 6 || r.c === 7) && r.w >= 6 && !r.o) for (let s = Math.ceil(s0 / 23) * 23 + 4; s < s1 - 3; s += 23) { if (cutAt(cuts, s, 6) || hash(Math.round(s), r.n + 77) > 0.3) continue; const q = P(s, hw - 1.1); if (W.inMarket(q[0], q[1])) continue; /* 夜市街上不停車 */ T.parkCars.push({ x: q[0], z: q[1], yaw: Math.atan2(dx, dz) }); }
    if (r.c <= 5 && r.w >= 12) for (let s = Math.ceil(s0 / 29) * 29 + 9; s < s1 - 3; s += 29) { if (cutAt(cuts, s, 8) || hash(Math.round(s), r.n + 31) > 0.18) continue; const sd = r.o ? 1 : (hash(Math.round(s), 3) < 0.5 ? 1 : -1), q = P(s, sd * (hw - 1.3)); if (W.inMarket(q[0], q[1])) continue; T.parkCars.push({ x: q[0], z: q[1], yaw: Math.atan2(dx * sd, dz * sd) }); }
  }
  if (W.hw && W.hw.signs) for (const g of W.hw.signs) yield* hwSign(g); // 國道的綠色指示牌（一張字貼圖做一步：畫字比較慢，一次做完整格的牌子會卡一下）
  yield 'roads';
  /* 道路接縫：每個轉折點補一個圓 */
  for (const v of W.vtxTile.get(K) || []) { const r = R[v >> 12]; if (r.tu || r.elev || r.kit) continue; const i = v & 4095; disc(r.c >= 10 ? base : gnd, r.p[2 * i], r.p[2 * i + 1], r.w / 2, roadY(r) - 0.002, r.c === 10 ? S.pavers : r.c === 11 ? S.soil : r.c === 12 ? S.concrete : S.asphalt, r.c === 12 ? 0xd8d4cc : 0xffffff, 8, r.w > 9 ? 14 : 10); }
  yield 'joins';
  /* 路口：斑馬線、停止線、紅綠燈 */
  for (const q of junctionsIn(X0, Z0, X1, Z1)) {
    if (q.deg < 3) continue;
    for (let k = 0; k < q.ends.length; k += 2) {
      const r = R[q.ends[k]], vi = q.ends[k + 1]; if (r.c > 8 || r.elev || r.tu) continue;
      const n = r.p.length / 2;
      for (const dir of [1, -1]) {
        const vj = vi + dir; if (vj < 0 || vj >= n) continue;
        const ax = r.p[2 * vi], az = r.p[2 * vi + 1], L = Math.hypot(r.p[2 * vj] - ax, r.p[2 * vj + 1] - az); if (L < q.r + 3) continue;
        { // 這條路往這個方向，30 公尺內就是同一個大路口的另一個節點（雙向分隔道路常見）→ 中間這段不畫斑馬線、燈桿
          let nj = -1, nv = -1; for (let t = 0; t < r.j.length; t += 2) { const v2 = r.j[t]; if (dir > 0 ? (v2 > vi && (nv < 0 || v2 < nv)) : (v2 < vi && (nv < 0 || v2 > nv))) { nv = v2; nj = r.j[t + 1]; } }
          if (nj >= 0) { const q2 = J[nj]; if (q2.sig && q.sig && Math.abs(r.len[nv] - r.len[vi]) < Math.max(16, q.r + q2.r + 5)) continue; }
        }
        const dx = (r.p[2 * vj] - ax) / L, dz = (r.p[2 * vj + 1] - az) / L, rx = -dz, rz = dx, hw = r.w / 2, d0 = q.r + 1.2, y = roadY(r) + 0.013;
        if (q.sig || q.maxc <= 5) for (let o = -hw + 0.5; o < hw - 0.4; o += 1.1) { const cx = ax + dx * (d0 + 1.5) + rx * o, cz = az + dz * (d0 + 1.5) + rz * o; band(gnd, cx - dx * 1.5, cz - dz * 1.5, cx + dx * 1.5, cz + dz * 1.5, -0.27, 0.27, y, S.white, 0xe6e6e6, 1); }
        if (q.sig) {
          const sx = ax + dx * (d0 + 3.6), sz = az + dz * (d0 + 3.6); band(gnd, sx, sz, sx + dx * 0.4, sz + dz * 0.4, r.o ? -hw + 0.2 : -hw + 0.2, r.o ? hw - 0.2 : -0.1, y, S.white, 0xe6e6e6, 1);
          { const sp2 = W.offRoad(ax + dx * (d0 + 0.6) + rx * -(hw + 0.6) * (r.o === -1 ? -1 : 1), az + dz * (d0 + 0.6) + rz * -(hw + 0.6) * (r.o === -1 ? -1 : 1), 0.2); if (sp2) signalPole(q, sp2[0], sp2[1], dx, dz, hw, r); } // 號誌桿碰到橫向道路的車道：推到路邊
        }
      }
    }
  }
  yield 'junc';
  /* 公車站 */
  for (const bs of W.busStops) { if (!inT(bs.x, bs.z)) continue; busStop(bs); }
  yield 'bus';
  /* 建築 */
  for (const b of W.bTile.get(K) || []) { building(b); yield 'b' + b.i; }
  yield 'bld';
  /* 小吃攤：沒有對到店面的真實餐廳、飲料店，在旁邊的人行道擺攤（外帶窗口）；夜市的街上整排都是攤子。
     便利商店不擺攤（車站、大樓裡面的超商會變成路邊的小攤子，很奇怪）；鐵軌旁邊不擺；後來加的幾區只擺在有人行道或店面旁邊的地方，不擺在荒地、草地上；連鎖的漢堡、披薩、咖啡店沒有對到店面就不擺（不會變成小攤子） */
  for (const q of W.poiTile.get(K) || []) {
    if (q.used || q.area || !/^(food|drink|foodshop)$/.test(q.c) || W.kitAt(q.x, q.z)) continue;
    const c = W.curbNear(q.x, q.z, 45, -1.3); if (c.road && (railNear(c.x, c.z, 14) || (q.more && ((q.br && !(q.c === 'drink' && /茶/.test(q.name))) || !stallSpot(c))))) continue; if (!c.road || U.dist(c.x, c.z, q.x, q.z) > 45 || W.hitsSolid(c.x, c.z, 1.1) || T.shops.some(o => U.dist(o.x, o.z, c.x, c.z) < 3.5)) continue;
    q.used = T; stall(c.x, c.z, c.yaw, c.dx, c.dz, c.side, q.name, q.c);
  }
  for (const l of W.landTile.get(K) || []) {
    if (l.t !== 2 || !/夜市/.test(W.name(l.n))) continue;
    for (const v of W.segTile.get(K) || []) {
      const r = R[v >> 12], i = v & 4095; if (r.c > 9 || r.elev) continue;
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 6) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let t = 3; t < L - 3; t += 3.4) {
        const mx = ax + dx * t, mz = az + dz * t; if (!G2.pip(l.p, mx, mz)) continue;
        for (const sd of [1, -1]) {
          const off = Math.max(1.2, r.w / 2 - 1.0), x = mx - dz * off * sd, z = mz + dx * off * sd;
          if (W.hitsSolid(x, z, 0.9) || T.shops.some(o => U.dist(o.x, o.z, x, z) < 2.6) || hash(Math.round(t * 3) + i * 7, sd + 5) < 0.18) continue;
          stall(x, z, Math.atan2(dx, dz), dx, dz, sd, NM_FOOD[Math.floor(hash(Math.round(x), Math.round(z)) * NM_FOOD.length)], 'night', true);
        }
      }
    }
  }
  /* 菜市場、黃昏市場（後來加的幾區）：一排一排的攤子擺在路旁、不佔車道（車子照樣過），賣菜、水果、魚、肉、熟食、花 */
  for (const l of W.landTile.get(K) || []) {
    const nm = l.t === 2 ? W.name(l.n) || '' : ''; if (!/市場/.test(nm) || /夜市|跳蚤|大樓/.test(nm)) continue; const cc = G2.centroid(l.p), pl = W.placeAt && W.placeAt(cc[0], cc[1]); if (!pl || pl.id === 'zhongli') continue;
    const keep = Math.min(1, 3300 / Math.max(1, Math.abs(G2.area(l.p)))); // 很大的市場只有幾段路有擺攤，整個市場大約五、六十攤
    for (const v of W.segTile.get(K) || []) {
      const r = R[v >> 12], i = v & 4095; if (r.c < 6 || r.c > 10 || r.elev || r.tu) continue;
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 3) continue; const dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let t = 2 + hash(i, r.n + 9); t < L - 1.5; t += 2.7) for (const sd of [1, -1]) {
        if (hash(Math.floor((r.len[i] + t) / 30) + r.n * 7, sd + 11) > keep || hash(Math.round(t * 3) + i * 7, sd + 23) < 0.14) continue;
        const off = r.w / 2 + 0.85, x = ax + dx * t - dz * off * sd, z = az + dz * t + dx * off * sd; if (!G2.pip(l.p, x - dz * 2 * sd, z + dx * 2 * sd) || W.roadPush(x, z, 0.45) || W.hitsSolid(x, z, 0.72) || T.shops.some(o => U.dist(o.x, o.z, x, z) < 1.7)) continue;
        marketStall(x, z, dz * sd, -dx * sd);
      }
    }
  }
  yield 'stall';
  if (W.decorate) yield* W.decorate({ T, K, X0, Z0, X1, Z1, base, vc, det, thin, quadFlat, S, hash, tree }); // 街景：圍牆、空地草地、路邊物件（scenery.js）
  if (W.landmarks) yield* W.landmarks.deco(MC); // 名牌石、龍潭大池的吊橋、三坑老街（landmarks.js）
  /* 停在路邊的機車（騎樓前） */
  yield 'x';
  /* --- 輸出 Mesh --- */
  const add = (b, mat, cast, recv, det2) => { if (!b.p.length) return; const m = b.mesh(mat); b.p = []; b.n = []; b.uv = []; b.c = []; b.pb = []; b.i = []; /* 組裝用的原始陣列用完就丟：這一塊留下來的函式會一直抓著它們，以前每塊白佔約 26 MB */ m.castShadow = !!cast; m.receiveShadow = !!recv; m.matrixAutoUpdate = false; m.updateMatrix(); if (det2) m.userData.det = true; m.userData.tk = K + ':' + Object.keys(MAT).find(k => MAT[k] === mat) + (det2 ? 'd' : ''); /* 老街用：在街上看不到的塊不畫（kitplace.js） */ scene.add(m); T.meshes.push(m); return m; };
  add(base, MAT.groundS, false, true); const mm = add(msk, MAT.mask); if (mm) mm.renderOrder = -5; // 模板要比地面先畫
  add(gnd, MAT.ground, false, true); yield 'm-gnd'; add(bl, MAT.bld, true, true); yield 'm-bl'; add(vc, MAT.vc, true, true); yield 'm-vc'; add(det, MAT.vc, false, true, true); yield 'm-det';
  add(glow, MAT.glow); const pm = add(pool, MAT.pool); if (pm) { pm.renderOrder = 1; pm.userData.pool = true; pm.visible = MAT.pool.opacity > 0.01; }
  add(wat, MAT.water, false, true); add(wfl, MAT.waterF, false, true); const gm = add(gls, MAT.glass); if (gm) gm.renderOrder = 2; add(sg, MAT.sign);
  signFlush();
  yield 'mesh';
  for (const r of T.rooms) W.rooms.push(r); for (const s of T.shops) W.shops.push(s); for (const s of T.seats) W.seats.push(s);
  tiles.set(K, T);
  for (const fn of W.onTile) fn(T);
  return T;

  /* ===== 水：河道、圳溝、埤塘（地面以下）、河岸、護欄、橋 ===== */
  function* waterTile() {
    if (W.noWater) return; // 測試用：比較有沒有河道時的建造時間
    let n = 0;
    for (const u of W.wTileL.get(K) || []) { lineUnit(u); if (++n % 3 === 0) yield 'w-line'; }
    yield 'w-lines';
    for (const u of W.wTileP.get(K) || []) yield* polyUnit(u);
    for (const c of W.wTileC.get(K) || []) { bridge(c); yield 'w-br'; }
    for (const st of W.wTileS.get(K) || []) { stairs(st); yield 'w-st'; }
    for (const L of W.wTileD.get(K) || []) ladder(L);
  }
  /* 牆面朝向 (nx,nz)：自己決定頂點順序 */
  function face(b, ax, az, bx, bz, y0, y1, nx, nz, slot, col, uS, u0) { wallQ(b, ax, az, bx, bz, y0, y1, slot, col, u0 || 0, uS, uS, ((bz - az) * nx - (bx - ax) * nz) >= 0 ? 1 : -1); }
  /* 朝下的帶狀面（橋面下緣） */
  function bandDown(b, ax, az, bx, bz, o0, o1, y, slot, col, uvS) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.02) return; const rx = -dz / L, rz = dx / L;
    let A = [ax + rx * o0, y, az + rz * o0], B = [bx + rx * o0, y, bz + rz * o0], C = [bx + rx * o1, y, bz + rz * o1], D = [ax + rx * o1, y, az + rz * o1];
    if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0) { const t = B; B = D; D = t; }
    const uv = q => [q[0] / uvS, -q[2] / uvS]; b.pbr(slot, 0, 0); b.quadUV(A, B, C, D, DN, DN, DN, DN, rgb(col), uv(A), uv(B), uv(C), uv(D));
  }
  /* 任意四邊形（斜坡）：法線往上 */
  function quad3(b, A, B, C, D, slot, col, uvS) {
    let ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    if (uz * vx - ux * vz < 0) { const t = B; B = D; D = t; ux = B[0] - A[0]; uy = B[1] - A[1]; uz = B[2] - A[2]; vx = D[0] - A[0]; vy = D[1] - A[1]; vz = D[2] - A[2]; }
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, N = [nx / l, ny / l, nz / l];
    const uv = q => [q[0] / uvS, -q[2] / uvS]; b.pbr(slot, 0, 0); b.quadUV(A, B, C, D, N, N, N, N, rgb(col), uv(A), uv(B), uv(C), uv(D));
  }
  /* 一段岸邊 a→b（(nx,nz) 指向岸上）：哪幾段是真的岸（外面是陸地，要做護岸牆），哪幾段要做壓頂和欄杆（不在橋上） */
  function bankIv(u, ax, az, bx, bz, nx, nz) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.2)), wall = [], rail = []; let w0 = -1, r0 = -1;
    for (let i = 0; i <= n; i++) {
      let wOK = false, rOK = false;
      if (i < n) { const t = (i + 0.5) / n, x = ax + (bx - ax) * t + nx * 0.3, z = az + (bz - az) * t + nz * 0.3; wOK = !W.wetOther(x, z, u); rOK = wOK && !W.inCorr(x, z, 0.3) && !W.stairGap(x, z) && !W.ladderGap(x, z) && !(u.kind === 'pond' && W.kitAt(x + nx * 0.9, z + nz * 0.9)) /* 細緻地標的岸邊用它自己的欄杆 */; }
      if (wOK && w0 < 0) w0 = i; else if (!wOK && w0 >= 0) { wall.push(w0 / n, i / n); w0 = -1; }
      if (rOK && r0 < 0) r0 = i; else if (!rOK && r0 >= 0) { rail.push(r0 / n, i / n); r0 = -1; }
    }
    return [wall, rail, L];
  }
  /* 垂直護岸：水面下長青苔、水線一圈水痕、上面是水泥 */
  function bankWall(u, x0, z0, x1, z1, nx, nz, u0) {
    const wy = u.wy, by = u.by;
    face(gnd, x0, z0, x1, z1, by, wy - 0.05, -nx, -nz, S.concrete, 0x5e6552, 3, u0);
    face(gnd, x0, z0, x1, z1, wy - 0.05, wy + 0.3, -nx, -nz, S.concrete, 0x7a7a68, 3, u0);
    face(gnd, x0, z0, x1, z1, wy + 0.3, 0.055, -nx, -nz, S.concrete, WALLK[u.kind], 3, u0);
  }
  /* 岸上的壓頂與欄杆（河、圳：矮牆＋金屬欄杆；排水溝：水泥矮牆；埤塘：綠色鐵網圍籬） */
  function bankTop(u, x0, z0, x1, z1, nx, nz) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
    const ry = Math.atan2(x1 - x0, z1 - z0), k = u.kind, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, tx = (x1 - x0) / L, tz = (z1 - z0) / L;
    const cont = wLast && Math.abs(wLast[0] - x0) < 0.02 && Math.abs(wLast[1] - z0) < 0.02; wLast = [x1, z1];
    const posts = (sp, fn) => { const m = Math.max(1, Math.round(L / sp)); for (let i = cont ? 1 : 0; i <= m; i++) { const s = L * i / m; fn(x0 + tx * s, z0 + tz * s); } };
    if (k === 'drain') { vc.box(mx + nx * 0.1, 0.22, mz + nz * 0.1, 0.2, 0.44, L + 0.03, { color: 0xb3b0a6, ry }); return; }
    quadFlat(gnd, [x0, z0, x1, z1, x1 + nx * 0.42, z1 + nz * 0.42, x0 + nx * 0.42, z0 + nz * 0.42], 0.05, S.concrete, 0xc6c2b8, 3); // 壓頂
    const ox = nx * 0.2, oz = nz * 0.2;
    if (k === 'pond') {
      const fc = 0x2f5a3c; posts(2.4, (x, z) => vc.box(x + ox, 0.62, z + oz, 0.06, 1.16, 0.06, { color: fc }));
      vc.box(mx + ox, 1.17, mz + oz, 0.05, 0.05, L, { color: fc, ry }); vc.box(mx + ox, 0.14, mz + oz, 0.04, 0.04, L, { color: fc, ry });
      for (const y of [0.42, 0.68, 0.93]) det.box(mx + ox, y, mz + oz, 0.016, 0.016, L, { color: 0x3d6648, ry }); // 鐵絲（看得穿）
      return;
    }
    const rc = RAILK[Math.floor(hash(u.f.id === undefined ? (u.n + 7) : u.f.id, 41) * 4)];
    vc.box(mx + ox, 0.2, mz + oz, 0.24, 0.32, L + 0.02, { color: 0xbab6ac, ry });                       // 矮牆
    posts(2.0, (x, z) => vc.box(x + ox, 0.72, z + oz, 0.07, 0.72, 0.07, { color: rc }));               // 欄杆柱
    vc.box(mx + ox, 1.08, mz + oz, 0.07, 0.05, L, { color: rc, ry }); vc.box(mx + ox, 0.74, mz + oz, 0.04, 0.04, L, { color: rc, ry });
  }
  /* 流水的水面：貼圖座標 u＝往下游的距離／7、v＝離中心線的距離／3.5（波紋順著河道拉長，往下游流） */
  function flowQuad(q, uv, y, col) {
    let A = [q[0], y, q[1]], B = [q[2], y, q[3]], C = [q[4], y, q[5]], D = [q[6], y, q[7]], ua = [uv[0] / 7, uv[1] / 3.5], ub = [uv[2] / 7, uv[3] / 3.5], uc = [uv[4] / 7, uv[5] / 3.5], ud = [uv[6] / 7, uv[7] / 3.5];
    if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) < 0) { let t = B; B = D; D = t; t = ub; ub = ud; ud = t; }
    wfl.pbr(0, 0, 0); wfl.quadUV(A, B, C, D, UP, UP, UP, UP, rgb(col), ua, ub, uc, ud);
  }
  /* OSM 畫成面的河道：每個頂點用流過它的水道算水流座標；算不出來就當靜水（回傳 false） */
  function flowPoly(u, p) {
    const pts = [], uvs = [];
    for (let i = 0; i < p.length; i += 2) { const f = W.flowUV(u, p[i], p[i + 1]); if (!f) return false; pts.push(new THREE.Vector2(p[i], p[i + 1])); uvs.push([f[0] / 7, f[1] / 3.5]); }
    let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { return false; }
    const cc = rgb(WCOL[u.kind]); wfl.pbr(0, 0, 0);
    for (const t of tris) {
      let a = t[0], b = t[1], c = t[2]; const A = pts[a], B = pts[b], C = pts[c]; if ((B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) < 0) { const x = b; b = c; c = x; }
      wfl.tri([pts[a].x, u.wy, pts[a].y], [pts[b].x, u.wy, pts[b].y], [pts[c].x, u.wy, pts[c].y], UP, UP, UP, cc, uvs[a], uvs[b], uvs[c]);
    }
    return true;
  }
  /* 親水階梯：沿著護岸一階一階往下到水邊，最下面幾階在水裡。靠水那一側和牆上都有不鏽鋼扶手，踏面前緣有黃色止滑條，岸上護欄留開口、立「小心水深」的牌子 */
  function stairs(st) {
    const at = (a, o) => [st.x0 + st.tx * a + st.nx * o, st.z0 + st.tz * a + st.nz * o], ry = Math.atan2(st.tx, st.tz), by = st.by, WD = st.WD, RC = 0xb3babe;
    const rect = (a0, a1, o0, o1) => { const A = at(a0, o0), B = at(a1, o0), C = at(a1, o1), D = at(a0, o1); return [A[0], A[1], B[0], B[1], C[0], C[1], D[0], D[1]]; };
    const wall = (a0, o0, a1, o1, y0, y1, nx, nz, col) => { const A = at(a0, o0), B = at(a1, o1); face(gnd, A[0], A[1], B[0], B[1], y0, y1, nx, nz, S.concrete, col, 2); };
    quadFlat(gnd, rect(0, st.LT, 0, WD), st.y0, S.concrete, 0xc2beb4, 2);                     // 上面的平台
    wall(0, WD, st.LT, WD, by, st.y0, st.nx, st.nz, 0xa9a59b); wall(0, 0, 0, WD, by, st.y0, -st.tx, -st.tz, 0xa9a59b);
    let prev = st.y0, aEnd = st.LT;
    for (let k = 0; k < st.n; k++) {
      const a0 = st.LT + k * st.TR, a1 = a0 + st.TR, y = st.y0 - (k + 1) * st.rise;
      quadFlat(gnd, rect(a0, a1, 0, WD), y, S.concrete, k % 2 ? 0xbdb9af : 0xc4c0b6, 2);     // 踏面
      wall(a0, 0, a0, WD, y, prev, st.tx, st.tz, 0xaeaaa0);                                     // 豎板
      wall(a0, WD, a1, WD, by, y, st.nx, st.nz, 0xa29e94);                                      // 靠水的側面
      if (y > st.wy - 0.05) { const m = at(a0 + 0.045, WD / 2); det.box(m[0], y + 0.007, m[1], WD - 0.12, 0.014, 0.07, { color: 0xd9b23a, ry }); aEnd = a1; } // 黃色止滑條
      prev = y;
    }
    wall(st.L, 0, st.L, WD, by, prev, st.tx, st.tz, 0xa29e94);                                  // 最下面一階的端面
    const yAt = a => W.stairY(st, a);
    // 靠水那一側的扶手：平台到水面，柱子大約 1.2 公尺一支，扶手跟著樓梯斜下去
    const tops = []; for (let a = 0.08, m = Math.max(2, Math.round((aEnd - 0.08) / 1.2)), i = 0; i <= m; i++) { const aa = 0.08 + (aEnd - 0.08) * i / m, q = at(aa, WD - 0.07), y = yAt(Math.min(aa, st.L - 0.01)); vc.tube([q[0], y, q[1]], [q[0], y + 0.95, q[1]], 0.024, 0.024, 6, { color: RC, round: false }); tops.push([q[0], y + 0.95, q[1]]); }
    for (let i = 0; i + 1 < tops.length; i++) { vc.tube(tops[i], tops[i + 1], 0.026, 0.026, 6, { color: RC, round: false }); const a = tops[i], b = tops[i + 1]; vc.tube([a[0], a[1] - 0.45, a[2]], [b[0], b[1] - 0.45, b[2]], 0.016, 0.016, 5, { color: RC, round: false }); }
    { const p0 = at(0.08, 0.1), p1 = at(0.08, WD - 0.07); vc.tube([p0[0], st.y0, p0[1]], [p0[0], st.y0 + 0.95, p0[1]], 0.024, 0.024, 6, { color: RC, round: false }); vc.tube([p0[0], st.y0 + 0.95, p0[1]], [p1[0], st.y0 + 0.95, p1[1]], 0.026, 0.026, 6, { color: RC, round: false }); vc.tube([p0[0], st.y0 + 0.5, p0[1]], [p1[0], st.y0 + 0.5, p1[1]], 0.016, 0.016, 5, { color: RC, round: false }); } // 平台上游那一端
    // 牆上的扶手（支架固定在護岸上）
    let last = null; for (let a = st.LT; a <= aEnd + 1e-6; a += 1.5) { const q = at(a, 0.09), w = at(a, 0.01), y = yAt(Math.min(a + 0.01, st.L - 0.01)) + 0.88; det.box((q[0] + w[0]) / 2, y - 0.04, (q[1] + w[1]) / 2, 0.025, 0.08, 0.1, { color: RC, ry: ry + H2 }); if (last) vc.tube(last, [q[0], y, q[1]], 0.022, 0.022, 6, { color: RC, round: false }); last = [q[0], y, q[1]]; }
    // 岸上的警告牌
    const sp = at(-0.35, -0.55); vc.tube([sp[0], 0.02, sp[1]], [sp[0], 1.55, sp[1]], 0.03, 0.03, 6, { color: 0x8d969c, round: false });
    const cell = signCell('小心水深　階梯濕滑', false, 'warn'); if (cell) { T.signs.push(cell); signQuad(sp[0] - st.nx * 0.035, 1.35, sp[1] - st.nz * 0.035, -st.nx, -st.nz, 0.9, 0.24, cell); signQuad(sp[0] + st.nx * 0.035, 1.35, sp[1] + st.nz * 0.035, st.nx, st.nz, 0.9, 0.24, cell); }
    thin(sp[0], sp[1], 0.06, 1.6);
  }
  /* 鋼筋爬梯：護岸上一階一階的 U 形踏桿（黃色），最上面兩支扶手彎過壓頂、插到岸上，岸上欄杆在這裡留開口 */
  function ladder(L) {
    const at = (a, o) => [L.x0 + L.tx * a + L.nx * o, L.z0 + L.tz * a + L.nz * o], YC = 0xd2a92a, GC = 0x8d969c, T6 = { color: YC, round: false }, G5 = { color: GC, round: false };
    for (let y = L.wy - 0.75; y <= -0.17; y += 0.3) {
      const w0 = at(-0.22, -0.01), w1 = at(0.22, -0.01), a0 = at(-0.22, 0.16), a1 = at(0.22, 0.16);
      vc.tube([w0[0], y, w0[1]], [a0[0], y, a0[1]], 0.017, 0.017, 5, G5); vc.tube([a0[0], y, a0[1]], [a1[0], y, a1[1]], 0.019, 0.019, 6, T6); vc.tube([a1[0], y, a1[1]], [w1[0], y, w1[1]], 0.017, 0.017, 5, G5);
    }
    for (const s of [-0.29, 0.29]) {
      const p0 = at(s, 0.16), p1 = at(s, -0.42), p2 = at(s, -0.01);
      vc.tube([p0[0], -0.62, p0[1]], [p0[0], 0.92, p0[1]], 0.022, 0.022, 6, T6); vc.tube([p0[0], 0.92, p0[1]], [p1[0], 0.92, p1[1]], 0.022, 0.022, 6, T6); vc.tube([p1[0], 0.92, p1[1]], [p1[0], 0.03, p1[1]], 0.022, 0.022, 6, T6);
      vc.tube([p2[0], -0.62, p2[1]], [p0[0], -0.62, p0[1]], 0.016, 0.016, 5, G5); // 扶手下端固定在牆上
    }
  }
  /* 線狀水道的一段 */
  function lineUnit(u) {
    const pcs = u.pcs || [u.p], puv = u.pcs ? u.puv : [u.uv];
    for (let k = 0; k < pcs.length; k++) { const q = pcs[k]; quadFlat(msk, q, 0, 0, 0xffffff, 8); quadFlat(gnd, q, u.by, u.kind === 'river' ? S.gravel : S.soil, BEDK[u.kind], 3); flowQuad(q, puv[k], u.wy, WCOL[u.kind]); }
    const q = u.p;
    wLast = null;
    for (let k = 0; k < 4; k++) {
      const e = u.e[k]; if (e !== 'b' && e !== 'w') continue;
      const ax = q[2 * k], az = q[2 * k + 1], bx = q[(2 * k + 2) % 8], bz = q[(2 * k + 3) % 8], L0 = Math.hypot(bx - ax, bz - az); if (L0 < 0.02) continue;
      const nx = (bz - az) / L0, nz = -(bx - ax) / L0, iv = bankIv(u, ax, az, bx, bz, nx, nz), wall = iv[0], rail = iv[1], L = iv[2], P = t => [ax + (bx - ax) * t, az + (bz - az) * t];
      for (let i = 0; i < wall.length; i += 2) { const A = P(wall[i]), B = P(wall[i + 1]); bankWall(u, A[0], A[1], B[0], B[1], nx, nz, wall[i] * L); }
      for (let i = 0; i < rail.length; i += 2) { const A = P(rail[i]), B = P(rail[i + 1]); bankTop(u, A[0], A[1], B[0], B[1], nx, nz); }
      if (e === 'w' && wall.length) { // 涵洞口：擋土牆上一個黑黑的出水口
        const cw = Math.min(u.f.w * 0.6, 3), ch = Math.min((0.05 - u.by) * 0.62, 1.7), cx = (ax + bx) / 2 - nx * 0.04, cz = (az + bz) / 2 - nz * 0.04;
        vc.box(cx, u.by + 0.12 + ch / 2, cz, cw, ch, 0.04, { color: 0x121416, ry: Math.atan2(nx, nz) });
        vc.box(cx - nx * 0.02, u.by + 0.12 + ch + 0.08, cz - nz * 0.02, cw + 0.4, 0.16, 0.08, { color: 0x9c998f, ry: Math.atan2(nx, nz) });
      }
    }
    // 大一點的河：河床上有幾顆石頭、護岸上有排水口
    if (u.kind !== 'drain') {
      const L = Math.hypot(u.bx - u.ax, u.bz - u.az), dx = (u.bx - u.ax) / (L || 1), dz = (u.bz - u.az) / (L || 1), hw = u.f.hw;
      for (let s = 7 + hash(u.id, 3) * 9; s < L - 2; s += 13 + hash(Math.round(s), u.id) * 10) {
        const side = hash(Math.round(s * 3), u.id + 5) < 0.5 ? 1 : -1, off = side * hw * (0.55 + hash(Math.round(s), 9) * 0.3), x = u.ax + dx * s - dz * off, z = u.az + dz * s + dx * off;
        if (W.waterUnitAt(x, z) !== u) continue;
        const r0 = 0.35 + hash(Math.round(s), 2) * 0.5; det.ell(x, u.by + r0 * 0.35, z, r0, r0 * 0.55, r0 * 0.8, { color: 0x7d786c, color2: 0x5c5a4f, w: 6, h: 4 });
        if (u.kind === 'river' && hash(Math.round(s), 13) < 0.4) { // 排水口
          const wx = u.ax + dx * s - dz * side * (hw - 0.03), wz = u.az + dz * s + dx * side * (hw - 0.03);
          if (W.waterUnitAt(wx - dz * side * 0.3, wz + dx * side * 0.3) === u) vc.box(wx, u.wy + 0.75, wz, 0.55, 0.55, 0.06, { color: 0x1a1c1d, ry: Math.atan2(dx, dz) + H2 });
        }
      }
    }
  }
  /* 面狀水域（埤塘、OSM 畫成面的河道） */
  function* polyUnit(u) {
    const p = G2.clip(u.p, X0, Z0, X1, Z1);
    if (p.length >= 6) { polyFlat(msk, p, 0, 0, 0xffffff, 8); polyFlat(gnd, p, u.by, S.soil, BEDK[u.kind], 4); if (u.kind === 'pond' || !flowPoly(u, p)) polyFlat(wat, p, u.wy, 0, WCOL[u.kind], 6); }
    yield 'w-poly';
    const q = u.p, m = q.length / 2, I = u.inr; wLast = null; let len = 0;
    for (let k = 0; k < m; k++) {
      if (len > 120) { len = 0; yield 'w-bank'; } // 長的岸邊分幾次做
      const a = 2 * k, b = (a + 2) % q.length, ax = q[a], az = q[a + 1], bx = q[b], bz = q[b + 1]; if (u.seam && u.seam.has(k)) { wLast = null; continue; } // 接到島上的縫：不是岸
      if (!inT((ax + bx) / 2, (az + bz) / 2)) { wLast = null; continue; }
      const L0 = Math.hypot(bx - ax, bz - az); if (L0 < 0.02) continue; const nx = (bz - az) / L0, nz = -(bx - ax) / L0; len += L0;
      const iv = bankIv(u, ax, az, bx, bz, nx, nz), wall = iv[0], rail = iv[1], L = iv[2], P = t => [ax + (bx - ax) * t, az + (bz - az) * t];
      for (let i = 0; i < wall.length; i += 2) {
        const t0 = wall[i], t1 = wall[i + 1], A = P(t0), B = P(t1);
        if (I) { const l = (s, e, t) => s + (e - s) * t; quad3(gnd, [A[0], 0.03, A[1]], [B[0], 0.03, B[1]], [l(I[a], I[b], t1), u.by, l(I[a + 1], I[b + 1], t1)], [l(I[a], I[b], t0), u.by, l(I[a + 1], I[b + 1], t0)], S.grass, 0xaab890, 3); } // 埤塘：長草的斜坡
        else bankWall(u, A[0], A[1], B[0], B[1], nx, nz, t0 * L);
      }
      for (let i = 0; i < rail.length; i += 2) { const A = P(rail[i]), B = P(rail[i + 1]); bankTop(u, A[0], A[1], B[0], B[1], nx, nz); }
    }
  }
  /* 橋：橋面就是原本的路面（車道畫在不會被挖掉的那一層），這裡補上橋版、護欄、橋頭柱、橋墩 */
  function bridge(c) {
    if (c.r && c.r.kit) return; // 細緻地標的橋：整座都是模型（kitplace.js）
    const hc = c.hc, ry = Math.atan2(c.dx, c.dz), P = (s, o) => [c.ax + c.dx * s - c.dz * o, c.az + c.dz * s + c.dx * o];
    const s0 = Math.max(0, c.s0 - 0.6), s1 = Math.min(c.L, c.s1 + 0.6), A = P(s0, 0), B = P(s1, 0), foot = c.k === 'foot', rail = c.k === 'rail';
    bandDown(gnd, A[0], A[1], B[0], B[1], -hc - 0.34, hc + 0.34, -0.85, S.concrete, 0x8d8a82, 3);                 // 橋面下緣
    if (foot) band(gnd, A[0], A[1], B[0], B[1], -c.w / 2 - 0.3, c.w / 2 + 0.3, 0.07, S.concrete, 0xcac6bc, 2);    // 人行橋的橋面
    else if (rail) { band(gnd, A[0], A[1], B[0], B[1], -hc, -2.2, 0.07, S.concrete, 0xbdb9b0, 2); band(gnd, A[0], A[1], B[0], B[1], 2.2, hc, 0.07, S.concrete, 0xbdb9b0, 2); }
    else { const hw = c.w / 2; band(gnd, A[0], A[1], B[0], B[1], -hc - 0.02, -hw, 0.1, S.concrete, 0xc8c4ba, 2); band(gnd, A[0], A[1], B[0], B[1], hw, hc + 0.02, 0.1, S.concrete, 0xc8c4ba, 2); } // 橋邊的水泥護緣
    const style = hash(c.id, 17) < 0.5 ? 0 : 1, mc = [0x5e6b74, 0x3f6e5a, 0x8d4a3c, 0x9aa2a8][Math.floor(hash(c.id, 23) * 4)];
    for (const sd of [1, -1]) {
      const runs = []; let r0 = -1, last = -1;
      for (let s = Math.max(0, c.s0 - 3); s <= Math.min(c.L, c.s1 + 3) + 1e-6; s += 0.5) {
        const q = P(s, sd * (hc + 0.16)), ok = W.wetAt(q[0], q[1]) && !W.inCorr(q[0], q[1], 0.05, c);
        if (ok) { if (r0 < 0) r0 = s; last = s; } else if (r0 >= 0 && s - last > 1.6) { runs.push(r0, last); r0 = -1; }
      }
      if (r0 >= 0) runs.push(r0, last);
      for (let k = 0; k < runs.length; k += 2) {
        const a = Math.max(0, runs[k] - 0.9), b = Math.min(c.L, runs[k + 1] + 0.9), L = b - a; if (L < 0.5) continue;
        const pa = P(a, sd * (hc + 0.16)), pb = P(b, sd * (hc + 0.16)), mx = (pa[0] + pb[0]) / 2, mz = (pa[1] + pb[1]) / 2, ox = -c.dz * sd, oz = c.dx * sd;
        const fa = P(a, sd * (hc + 0.33)), fb = P(b, sd * (hc + 0.33)); face(gnd, fa[0], fa[1], fb[0], fb[1], -0.85, 0.06, ox, oz, S.concrete, 0xb4b0a6, 2); // 橋版外側
        const each = (sp, fn) => { const m = Math.max(1, Math.round(L / sp)); for (let i = 0; i <= m; i++) { const q = P(a + L * i / m, sd * (hc + 0.16)); fn(q[0], q[1], i, m); } };
        if (rail) { vc.box(mx, 0.6, mz, 0.34, 1.2, L, { color: 0xa9a59b, ry }); vc.box(mx, 1.23, mz, 0.4, 0.06, L, { color: 0xc4c0b6, ry }); continue; } // 鐵路橋：整面水泥護牆
        if (foot) { // 人行橋：細欄杆
          vc.box(mx, 0.08, mz, 0.2, 0.16, L, { color: 0xb9b5ab, ry }); vc.box(mx, 1.05, mz, 0.06, 0.05, L, { color: mc, ry }); vc.box(mx, 0.6, mz, 0.04, 0.04, L, { color: mc, ry });
          each(1.6, (x, z) => vc.box(x, 0.58, z, 0.06, 0.95, 0.06, { color: mc }));
        } else if (style === 0) { // 水泥矮牆＋金屬欄杆
          vc.box(mx, 0.3, mz, 0.32, 0.6, L, { color: 0xbdb9ae, ry }); vc.box(mx, 0.62, mz, 0.38, 0.05, L, { color: 0xd3cfc5, ry });
          vc.box(mx, 1.12, mz, 0.08, 0.06, L, { color: mc, ry });
          each(1.8, (x, z) => vc.box(x, 0.88, z, 0.1, 0.5, 0.1, { color: mc }));
          const nb = Math.max(2, Math.round(L / 0.24)); for (let i = 1; i < nb; i++) { const q = P(a + L * i / nb, sd * (hc + 0.16)); det.box(q[0], 0.87, q[1], 0.028, 0.46, 0.028, { color: mc }); }
        } else { // 整面水泥護欄，內側有一格一格的凹板
          vc.box(mx, 0.53, mz, 0.3, 1.06, L, { color: 0xbab6ab, ry }); vc.box(mx, 1.09, mz, 0.38, 0.07, L, { color: 0xd0ccc2, ry });
          each(2.2, (x, z, i, m) => { if (i === m) return; const q = P(a + L * (i + 0.5) / m, sd * (hc + 0.005)); det.box(q[0], 0.56, q[1], 0.01, 0.62, Math.min(1.6, L / m - 0.4), { color: 0xa29e94, ry }); });
        }
        // 橋頭柱（上面有小燈、直式名牌刻河川名稱）
        for (const s of [a, b]) {
          const q = P(s, sd * (hc + 0.2)); if (W.inCorr(q[0], q[1], 0.1, c) || W.wetAt(q[0], q[1])) continue;
          vc.box(q[0], 0.7, q[1], 0.58, 1.4, 0.58, { color: 0xcdc8bb, ry }); vc.box(q[0], 1.45, q[1], 0.72, 0.1, 0.72, { color: 0xb3aea2, ry }); vc.box(q[0], 1.56, q[1], 0.42, 0.12, 0.42, { color: 0xb3aea2, ry });
          GLOWB(q[0], 1.72, q[1], 0.2, 0.2, 0.2, 0xffe6b0); thin(q[0], q[1], 0.32, 1.5);
          const bn = c.r && /橋$/.test(W.name(c.r.n)) ? W.name(c.r.n) : '', wn = c.wn >= 0 ? W.name(c.wn).replace(/\s*\(.*\)$/, '') : ''; // 橋頭一邊刻橋名（OSM 的橋名）、另一邊刻河川名
          if (!foot && (bn || wn)) { const nm = ((s === a && bn) || wn || bn).slice(0, 6), cell = signCell(nm, true, 'plaque'); if (cell) { T.signs.push(cell); signQuad(q[0] - ox * 0.295, 0.8, q[1] - oz * 0.295, -ox, -oz, 0.24, Math.min(1.0, 0.2 * nm.length + 0.2), cell); } }
        }
      }
    }
    // 橋墩：跨距長的橋，在水裡立橋墩（順著水流方向）
    const span = c.s1 - c.s0;
    if (span > 14) {
      const n = Math.max(1, Math.round(span / 12) - 1);
      for (let k = 1; k <= n; k++) {
        const s = c.s0 + span * k / (n + 1), q = P(s, 0), u = W.waterUnitAt(q[0], q[1]); if (!u) continue;
        let fx = -c.dz, fz = c.dx; if (u.t === 1) { const l = Math.hypot(u.bx - u.ax, u.bz - u.az) || 1; fx = (u.bx - u.ax) / l; fz = (u.bz - u.az) / l; }
        const sn = Math.abs(c.dx * fz - c.dz * fx), Lp = Math.min(2 * (hc + 0.3) / Math.max(0.35, sn), 3 * (hc + 0.3)), h = -0.85 - u.by, yc = (u.by - 0.85) / 2;
        vc.box(q[0], yc, q[1], 0.9, h, Lp, { color: 0x9c988e, ry: Math.atan2(fx, fz) });
        for (const e of [-1, 1]) vc.cyl(q[0] + fx * e * Lp / 2, yc, q[1] + fz * e * Lp / 2, 0.45, 0.45, h, 10, { color: 0x9c988e });
        for (let e = -Lp / 2; e <= Lp / 2 + 0.01; e += 0.8) { const px = q[0] + fx * e, pz = q[1] + fz * e; W.addCollider(px - 0.45, pz - 0.45, px + 0.45, pz + 0.45, 0.01, false, T); } // 橋墩：游泳時會擋住（高度設很低，不影響岸上）
      }
    }
  }

  /* ===== 街道家具 ===== */
  /* 一個小吃攤：不鏽鋼推車、遮雨棚、招牌、燈泡、鍋子、托盤、板凳。人站在攤子靠馬路那一側點餐 */
  /* ===== 國道：高架橋面、引道（擋土牆）、紐澤西護欄、車道線、橋墩、路燈、綠色指示牌 ===== */
  // 斜接的法線（往右、已乘上斜接倍數）：路的頭尾接著另一條國道時，跟那條的第一段平均，接縫不會裂開
  function hwNrm(r, ri, i) {
    const p = r.p, n = p.length / 2, sg = (q, k) => { const x = q[2 * k + 2] - q[2 * k], z = q[2 * k + 3] - q[2 * k + 1], l = Math.hypot(x, z) || 1; return [-z / l, x / l]; };
    let a, b;
    if (i > 0 && i < n - 1) { a = sg(p, i - 1); b = sg(p, i); }
    else {
      b = sg(p, i === 0 ? 0 : n - 2); a = b; const x = p[2 * i], z = p[2 * i + 1];
      for (const oi of r.hwN) { const o = R[oi], q = o.p, m = q.length / 2; let c = null;
        if (i === n - 1 && Math.abs(q[0] - x) < 0.3 && Math.abs(q[1] - z) < 0.3) c = sg(q, 0); else if (i === 0 && Math.abs(q[2 * m - 2] - x) < 0.3 && Math.abs(q[2 * m - 1] - z) < 0.3) c = sg(q, m - 2);
        if (c && c[0] * b[0] + c[1] * b[1] > 0.9) { a = c; break; } }
    }
    const mx = a[0] + b[0], mz = a[1] + b[1], ml = Math.hypot(mx, mz) || 1, c = Math.max(0.6, (mx * b[0] + mz * b[1]) / ml); return [mx / ml / c, mz / ml / c];
  }
  // 任意四邊形，正面朝 (ox,oy,oz) 那一側；pr：gnd 是圖集格子、vc 是粗糙度
  function qOut(b, A, B, C, D, ox, oy, oz, pr, col, uS, tx, tz) {
    let ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * ox + ny * oy + nz * oz < 0) { const t = B; B = D; D = t; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1, N = [nx / l, ny / l, nz / l], uv = q => [(q[0] * (tx || 0) + q[2] * (tz || 0)) / (uS || 4), q[1] / (uS || 4)];
    b.pbr(pr, 0, 0); b.quadUV(A, B, C, D, N, N, N, N, rgb(col), uv(A), uv(B), uv(C), uv(D));
  }
  // (x,z) 在接著的另一條國道路面上（分流、匯流的重疊處）：那裡不立護欄
  function hwInOther(r, ri, x, z, h) {
    const a = W.segGrid.get(key(Math.floor(x / W.CELL), Math.floor(z / W.CELL))); if (!a) return false;
    for (const v of a) { const oi = v >> 12; if (oi === ri || !r.hwN.has(oi)) continue; const o = R[oi], k = v & 4095, q = G2.near(x, z, o.p[2 * k], o.p[2 * k + 1], o.p[2 * k + 2], o.p[2 * k + 3]); if (q[3] > (o.w / 2 - 0.05) ** 2) continue; if (Math.abs(o.h[k] + (o.h[k + 1] - o.h[k]) * q[2] - h) < 1) return true; }
    return false;
  }
  function hwSeg(r, ri, i) {
    const p = r.p, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) return;
    const h0 = r.h[i], h1 = r.h[i + 1], hw = r.w / 2, dx = (bx - ax) / L, dz = (bz - az) / L, s0 = r.len[i], s1 = r.len[i + 1];
    const yo = r.k ? 0.03 : 0.012 * (ri % 3), nA = hwNrm(r, ri, i), nB = hwNrm(r, ri, i + 1); // 匝道路面比主線高一點點：分流處重疊的地方不會閃
    const at = (t, o, y) => [ax + (bx - ax) * t + (nA[0] + (nB[0] - nA[0]) * t) * o, y, az + (bz - az) * t + (nA[1] + (nB[1] - nA[1]) * t) * o];
    const flat = h0 < 0.12 && h1 < 0.12, t0 = flat ? 0.075 + yo : h0 + 0.08 + yo, t1 = flat ? 0.075 + yo : h1 + 0.08 + yo, ty = t => t0 + (t1 - t0) * t;
    quad3(gnd, at(0, -hw, t0), at(1, -hw, t1), at(1, hw, t1), at(0, hw, t0), S.asphalt, r.k ? 0xf2f2f2 : 0xe6e6e6, 8);
    if (flat) disc(gnd, ax, az, hw, t0 - 0.002, S.asphalt, 0xf2f2f2, 8, 12);
    // 車道線：左邊（中央分隔那邊）黃實線、右邊白實線、車道之間白虛線（4 m 線、6 m 空）
    const ln = Math.max(1, Math.round((r.w - 1) / 3.3)), lw = (r.w - 1) / ln, mk = (o0, o1, a, b2, col) => { const A0 = (a - s0) / L, B0 = (b2 - s0) / L; quad3(gnd, at(A0, o0, ty(A0) + 0.012), at(B0, o0, ty(B0) + 0.012), at(B0, o1, ty(B0) + 0.012), at(A0, o1, ty(A0) + 0.012), S.white, col, 1); };
    mk(-hw + 0.45, -hw + 0.6, s0, s1, r.k ? 0xdddddd : 0xd8b227); mk(hw - 0.6, hw - 0.45, s0, s1, 0xdddddd);
    for (let k = 1; k < ln; k++) { const o = -hw + 0.5 + k * lw; for (let s = Math.floor(s0 / 10) * 10; s < s1; s += 10) { const a = Math.max(s0, s), b2 = Math.min(s1, s + 4); if (b2 > a + 0.05) mk(o - 0.075, o + 0.075, a, b2, 0xdddddd); } }
    if (flat) return;
    // 兩側：低的地方是實心擋土牆一路到地面（底下鑽不過去），高的地方是 1.1 m 厚的橋面板，下面有橋墩
    const OPEN = 4.6, b0 = h0 < OPEN ? 0 : h0 - 1.1, b1 = h1 < OPEN ? 0 : h1 - 1.1, solid = h0 < OPEN || h1 < OPEN;
    for (const sd of [-1, 1]) { const o = sd * hw, n = [nA[0] * sd, 0, nA[1] * sd]; qOut(solid ? gnd : vc, at(0, o, b0), at(1, o, b1), at(1, o, t1), at(0, o, t0), n[0], 0, n[2], solid ? S.concrete : 0.9, solid ? 0xc9c4b8 : 0xb3afa6, 4, dx, dz); }
    if (!solid || h0 >= OPEN || h1 >= OPEN) {
      if (h0 >= OPEN && h1 >= OPEN) { // 橋面板下面：箱型梁
        const gw = hw * 0.62, gd = 0.9; qOut(vc, at(0, -hw, b0), at(1, -hw, b1), at(1, -gw, b1), at(0, -gw, b0), 0, -1, 0, 0.9, 0x9f9b92); qOut(vc, at(0, gw, b0), at(1, gw, b1), at(1, hw, b1), at(0, hw, b0), 0, -1, 0, 0.9, 0x9f9b92);
        qOut(vc, at(0, -gw, b0 - gd), at(1, -gw, b1 - gd), at(1, gw, b1 - gd), at(0, gw, b0 - gd), 0, -1, 0, 0.9, 0x96928a);
        for (const sd of [-1, 1]) qOut(vc, at(0, sd * gw, b0 - gd), at(1, sd * gw, b1 - gd), at(1, sd * gw * 0.9, b1), at(0, sd * gw * 0.9, b0), nA[0] * sd, 0, nA[1] * sd, 0.9, 0xa7a39a);
      }
      else { const k = h1 >= OPEN ? 1 : 0, bb = k ? b1 : b0, ox = k ? dx : -dx, oz = k ? dz : -dz; qOut(gnd, at(k, -hw, 0), at(k, hw, 0), at(k, hw, bb), at(k, -hw, bb), ox, 0, oz, S.concrete, 0xc9c4b8, 4, -dz, dx); } // 擋土牆的盡頭（後面是空的橋下）
    }
    // 紐澤西護欄：每 4 m 檢查一次，分流、匯流重疊的地方不立
    if (Math.max(h0, h1) >= 0.6) for (const sd of [-1, 1]) {
      const n4 = Math.max(1, Math.round(L / 4)), ok = []; for (let k = 0; k < n4; k++) { const t = (k + 0.5) / n4, q = at(t, sd * (hw - 0.3), 0); ok.push(!hwInOther(r, ri, q[0], q[2], h0 + (h1 - h0) * t)); }
      for (let k = 0; k < n4;) { if (!ok[k]) { k++; continue; } let e = k; while (e < n4 && ok[e]) e++; const A0 = k / n4, B0 = e / n4, o = sd * hw, nx = nA[0] * sd, nz = nA[1] * sd, prof = [[0.55, 0], [0.3, 0.25], [0.17, 1.05], [0, 1.05]];
        for (let m = 0; m < 3; m++) { const pa = prof[m], pb = prof[m + 1]; qOut(vc, at(A0, o - sd * pa[0], ty(A0) + pa[1]), at(B0, o - sd * pa[0], ty(B0) + pa[1]), at(B0, o - sd * pb[0], ty(B0) + pb[1]), at(A0, o - sd * pb[0], ty(A0) + pb[1]), -nx, m === 2 ? 4 : 0.6, -nz, 0.92, m === 2 ? 0xd2cfc8 : 0xc6c2ba); }
        qOut(vc, at(A0, o, ty(A0) - 0.05), at(B0, o, ty(B0) - 0.05), at(B0, o, ty(B0) + 1.05), at(A0, o, ty(A0) + 1.05), nx, 0, nz, 0.92, 0xbdb9b0);
        k = e; }
    }
    // 橋墩：每 30 m 一座（高的地方），避開底下的道路、河、建築
    for (let s = Math.ceil(s0 / 30) * 30; s < s1; s += 30) {
      const t = (s - s0) / L, h = h0 + (h1 - h0) * t; if (h < OPEN + 0.4) continue; let pt = null;
      for (const sh of [0, 7, -7, 13, -13]) { const tt = t + sh / L; if (tt < 0 || tt > 1) continue; const q = at(tt, 0, 0); if (W.onRoad(q[0], q[2]) || W.wetAt(q[0], q[2]) || W.hitsSolid(q[0], q[2], 1.3) || W.onRail && W.onRail(q[0], q[2])) continue; pt = [q[0], q[2], h0 + (h1 - h0) * tt]; break; }
      if (!pt) continue; const ry = Math.atan2(dx, dz), top = pt[2] - 1.1 - (h0 >= OPEN && h1 >= OPEN ? 0.9 : 0), wide = r.w >= 9;
      vc.box(pt[0], (top - 1.0) / 2, pt[1], wide ? 2.4 : 1.7, top - 1.0, 1.5, { color: 0xa6a299, ry }); // 柱身
      vc.box(pt[0], top - 0.5, pt[1], wide ? Math.min(r.w * 0.66, 9) : 2.6, 1.0, 1.7, { color: 0x9e9a91, ry }); // 帽梁
      det.box(pt[0], 0.15, pt[1], wide ? 3.0 : 2.2, 0.3, 2.0, { color: 0x8f8b83, ry });
      W.addCollider(pt[0] - (wide ? 1.2 : 0.85), pt[1] - (wide ? 1.2 : 0.85), pt[0] + (wide ? 1.2 : 0.85), pt[1] + (wide ? 1.2 : 0.85), top, false, T);
    }
    // 路燈：主線每 50 m 一盞立在左邊（中央分隔）護欄上、燈臂伸到車道上；匝道立在右邊
    for (let s = Math.ceil((s0 - 25) / 50) * 50 + 25; s < s1; s += 50) {
      if (s < s0) continue; const t = (s - s0) / L, sd = r.k ? 1 : -1, b = at(t, sd * (hw - 0.17), ty(t) + 1.05), arm = Math.min(4.6, hw - 0.6), ex = -nA[0] * sd, ez = -nA[1] * sd, y2 = ty(t) + 11;
      vc.tube(b, [b[0], y2, b[2]], 0.13, 0.08, 6, { color: 0x8a8d92, round: false }); vc.tube([b[0], y2 - 0.3, b[2]], [b[0] + ex * arm, y2 + 0.15, b[2] + ez * arm], 0.07, 0.05, 5, { color: 0x8a8d92, round: false });
      const hx = b[0] + ex * (arm + 0.35), hz = b[2] + ez * (arm + 0.35); vc.box(hx, y2 + 0.12, hz, 1.0, 0.16, 0.42, { color: 0x6a6d72, ry: Math.atan2(ex, ez) + H2 }); GLOWB(hx, y2 + 0.02, hz, 0.8, 0.06, 0.32, 0xfff1c4, Math.atan2(ex, ez) + H2);
      POOL(hx, hz, 10, ty(t) + 0.06, 0xffd9a0);
    }
  }
  // 綠色指示牌：門架（出口預告）、分流處的出口牌、路邊的方向／路線確認牌
  function* hwSign(g) {
    const r = R[g.ri], Lt = r.len; let i = 0; while (i < Lt.length - 2 && Lt[i + 1] < g.s) i++;
    const p = r.p, t = (g.s - Lt[i]) / ((Lt[i + 1] - Lt[i]) || 1), x = p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, z = p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t; if (!inT(x, z)) return;
    const L = Math.hypot(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]) || 1, dx = (p[2 * i + 2] - p[2 * i]) / L, dz = (p[2 * i + 3] - p[2 * i + 1]) / L, rx = -dz, rz = dx, hw = r.w / 2;
    const y = r.h[i] + (r.h[i + 1] - r.h[i]) * t + 0.08 + (r.k ? 0.03 : 0), c1 = signCell(g.t1, false, 'road'); if (c1) T.signs.push(c1); yield 'hw'; const c2 = signCell(g.t2, false, 'road'); if (c2) T.signs.push(c2); yield 'hw';
    const panel = (cx, cz, cy, w) => { // 兩行字的綠色牌子，面向來車；後面是綠色的背板
      if (c1) signQuad(cx, cy + w / 8, cz, -dx, -dz, w, w / 4, c1); if (c2) signQuad(cx, cy - w / 8, cz, -dx, -dz, w, w / 4, c2);
      vc.box(cx + dx * 0.08, cy, cz + dz * 0.08, w + 0.12, w / 2 + 0.12, 0.12, { color: 0x0b6b3f, ry: Math.atan2(dx, dz) });
    };
    if (g.kind === 'gantry') {
      const pw = Math.min(6.4, r.w - 1.2), off = Math.max(0, hw - 0.6 - pw / 2 - 0.4);
      for (const sd of [-1, 1]) { const px = x + rx * sd * (hw - 0.17), pz = z + rz * sd * (hw - 0.17); vc.tube([px, y + 1.05, pz], [px, y + 9.6, pz], 0.22, 0.2, 8, { color: 0x9aa0a6, round: false }); }
      for (const yy of [y + 9.3, y + 8.7]) vc.tube([x - rx * (hw - 0.17), yy, z - rz * (hw - 0.17)], [x + rx * (hw - 0.17), yy, z + rz * (hw - 0.17)], 0.1, 0.1, 6, { color: 0x9aa0a6, round: false });
      panel(x + rx * off, z + rz * off, y + 7.2, pw);
    } else if (g.kind === 'gore') {
      const px = x + rx * (hw - 0.17), pz = z + rz * (hw - 0.17); vc.tube([px, y + 1.05, pz], [px, y + 4.4, pz], 0.09, 0.08, 6, { color: 0x9aa0a6, round: false }); panel(px - dx * 0.12, pz - dz * 0.12, y + 3.6, 2.4);
    } else {
      const side = !r.h[i] && !r.h[i + 1] ? hw + 1.2 : hw - 0.17, qx = x + rx * side, qz = z + rz * side, by = side > hw ? 0.05 : y + 1.05;
      for (const o of [-1.2, 1.2]) vc.tube([qx + dx * 0.1 + rx * o, by, qz + dz * 0.1 + rz * o], [qx + dx * 0.1 + rx * o, y + 4.6, qz + dz * 0.1 + rz * o], 0.07, 0.07, 5, { color: 0x9aa0a6, round: false });
      panel(qx, qz, y + 3.7, 3.2);
    }
  }
  function stall(x, z, yaw, rdx, rdz, side, name, kind, night) {
    // 攤子背對建築、面向馬路（夜市的攤子面向街心）
    const ox = rdz * side, oz = -rdx * side;           // 從攤子往馬路的方向
    const fx = night ? -ox : ox, fz = night ? -oz : oz; // 攤子正面朝向
    const ry2 = Math.atan2(fx, fz), tx = fz, tz = -fx, P2 = (u, o) => [x + tx * u + fx * o, z + tz * u + fz * o];
    const col = [0xc0392b, 0x1e6fb8, 0xe67e22, 0x1e8f4e, 0xf1c40f, 0x8e44ad][Math.floor(hash(Math.round(x * 3), Math.round(z * 3)) * 6)];
    vc.box(x, 0.5, z, 1.7, 0.9, 0.85, { color: 0xc9ccd0, ry: ry2 }); vc.box(x, 0.97, z, 1.8, 0.05, 0.95, { color: 0xe8e8e4, ry: ry2 });
    for (const u of [-0.55, 0, 0.55]) { const p = P2(u, 0.47); vc.box(p[0], 0.5, p[1], 0.02, 0.8, 0.02, { color: 0x9a9ea4, ry: ry2 }); }
    for (const [u, o] of [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.55], [0.9, 0.55]]) { const p = P2(u, o); det.tube([p[0], 0.1, p[1]], [p[0], 2.3, p[1]], 0.03, 0.03, 4, { color: 0x5a5d62, round: false }); }
    vc.box(x + fx * 0.03, 2.33, z + fz * 0.03, 2.2, 0.06, 1.5, { color: col, ry: ry2 });
    for (let k = 0; k < 5; k++) { const p = P2(-0.88 + k * 0.44, 0.78); det.box(p[0], 2.22, p[1], 0.44, 0.18, 0.02, { color: k % 2 ? 0xffffff : col, ry: ry2 }); }
    const pt = P2(0, 0.2); det.cyl(pt[0] - tx * 0.45, 1.12, pt[1] - tz * 0.45, 0.22, 0.2, 0.26, 10, { color: 0x8a8f96 });
    for (let k = 0; k < 3; k++) { const p = P2(0.05 + k * 0.28, 0.15); det.box(p[0], 1.03, p[1], 0.24, 0.06, 0.3, { color: [0xd9a441, 0xb5651d, 0xe8d8a0][k], ry: ry2 }); }
    GLOWB(pt[0], 2.15, pt[1], 0.14, 0.14, 0.14, 0xffe2a0); POOL(x + fx * 1.5, z + fz * 1.5, 3.2, 0.16, 0xffd9a0);
    if (night) for (const u of [-0.5, 0.5]) { const p = P2(u, 1.3); det.cyl(p[0], 0.3, p[1], 0.17, 0.15, 0.46, 8, { color: 0xc0392b }); }
    const cell = signCell(/^[ -~]+$/.test(name) ? name.slice(0, 12) : name.slice(0, 7), false); if (cell) { T.signs.push(cell); const p = P2(0, 0.76); signQuad(p[0], 2.0, p[1], fx, fz, 1.6, 0.38, cell); }
    W.addCollider(x - 0.95, z - 0.95, x + 0.95, z + 0.95, 1.1, false, T);
    // W.addCollider 是軸對齊的，攤子轉向時用比較小的方框就好
    { const side2 = hash(Math.round(x * 7), Math.round(z * 7)) < 0.5 ? -1 : 1, tc = P2(side2 * 1.75, 1.0), s1 = P2(side2 * 1.75, 0.45), s2 = P2(side2 * 1.75, 1.55); // 攤子旁邊的桌椅
      if (![tc, s1, s2].some(q => W.onRoad(q[0], q[1]) || W.hitsSolid(q[0], q[1], 0.35))) {
        const gy = W.groundY(tc[0], tc[1]); vc.box(tc[0], gy + 0.735, tc[1], 0.6, 0.03, 0.6, { color: 0xe8e8e4, ry: ry2 }); for (const [du, dob] of [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]]) { const lp = P2(side2 * 1.75 + du, 1.0 + dob); det.cyl(lp[0], gy + 0.36, lp[1], 0.012, 0.012, 0.72, 5, { color: 0x9aa0a6 }); }
        W.addCollider(tc[0] - 0.28, tc[1] - 0.28, tc[0] + 0.28, tc[1] + 0.28, 0.8, false, T);
        for (const sp of [s1, s2]) { const scol = night ? 0xc0392b : 0x2a6ab8; det.cyl(sp[0], gy + 0.44, sp[1], 0.165, 0.15, 0.04, 12, { color: scol }); det.cyl(sp[0], gy + 0.22, sp[1], 0.13, 0.15, 0.42, 10, { color: G.models.shade(scol, 0.85) }); T.seats.push({ x: sp[0], z: sp[1], yaw: Math.atan2(tc[0] - sp[0], tc[1] - sp[1]), tx: tc[0], tz: tc[1], tyRel: 0.75, tile: T }); }
      } }
    const st = P2(0, 1.45);
    T.shops.push({ id: night ? 'nstall' : 'stall', name: name, x: st[0], z: st[1], r: 1.6, small: true, noMarker: true, stall: kind, night: !!night, icon: '食', color: '#ff7a3d', tile: T });
  }
  function marketStall(x, z, fx, fz) { // 菜市場的攤子：(fx,fz) 是攤子朝向（面向路）
    const ry = Math.atan2(fx, fz), tx = fz, tz = -fx, P = (u, o) => [x + tx * u + fx * o, z + tz * u + fz * o], H = k => hash(Math.round(x * 5) + k * 13, Math.round(z * 5) + k * 7), gy = W.groundY(x, z), k0 = MK_GOODS[Math.floor(H(1) * MK_GOODS.length)], [name, kind, cols] = k0;
    const cc = [0xd9534f, 0x2f7fc1, 0x3c9d5b, 0xe8a33d, 0xf2f2ee][Math.floor(H(2) * 5)], c2 = cc === 0xf2f2ee ? 0x2f7fc1 : 0xf6f4ee, H0 = 2.25 + H(3) * 0.2;
    vc.box(x, gy + 0.36, z, 1.8, 0.72, 0.8, { color: H(4) < 0.5 ? 0x8a6a48 : 0x5d7f9c, ry }); vc.box(x, gy + 0.75, z, 1.95, 0.06, 0.95, { color: kind === 'fish' ? 0xdfeaf0 : 0xc8a878, ry });
    if (kind === 'meat') { const a = P(-0.85, -0.1), b = P(0.85, -0.1); det.tube([a[0], gy + 1.75, a[1]], [b[0], gy + 1.75, b[1]], 0.02, 0.02, 4, { color: 0x9aa0a6, round: false }); for (let k = 0; k < 5; k++) { const q = P(-0.68 + k * 0.34, -0.1); det.box(q[0], gy + 1.5, q[1], 0.2, 0.42 + H(20 + k) * 0.12, 0.09, { color: cols[k % cols.length], ry }); } for (let k = 0; k < 4; k++) { const q = P(-0.6 + k * 0.4, 0.18); det.box(q[0], gy + 0.83, q[1], 0.32, 0.1, 0.3, { color: cols[(k + 1) % cols.length], ry }); } }
    else if (kind === 'flower') for (let k = 0; k < 6; k++) { const q = P(-0.75 + (k % 3) * 0.75, k < 3 ? -0.18 : 0.22), y = gy + 0.78; det.cyl(q[0], y + 0.13, q[1], 0.11, 0.14, 0.26, 6, { color: 0x4a5a66, caps: false }); det.ell(q[0], y + 0.42, q[1], 0.2, 0.18, 0.2, { color: cols[k % cols.length], w: 6, h: 4 }); }
    else if (kind === 'dry') for (let k = 0; k < 4; k++) { const q = P(-0.66 + k * 0.44, 0); det.cyl(q[0], gy + 0.86, q[1], 0.19, 0.17, 0.16, 8, { color: 0xb9bfc4 }); det.ell(q[0], gy + 0.94, q[1], 0.16, 0.06, 0.16, { color: cols[k % cols.length], w: 6, h: 3 }); }
    else for (let k = 0; k < 8; k++) { const q = P(-0.69 + (k % 4) * 0.46, k < 4 ? -0.2 : 0.22), y = gy + (k < 4 ? 0.9 : 0.8), col = cols[(k * 3 + Math.floor(H(5) * 4)) % cols.length]; det.box(q[0], y + 0.04, q[1], 0.43, 0.14, 0.38, { color: kind === 'fish' ? 0xf2f7fa : 0xa8824f, ry }); for (let m = 0; m < 2; m++) { const g = [q[0] + tx * (m - 0.5) * 0.2, q[1] + tz * (m - 0.5) * 0.2]; det.ell(g[0], y + 0.14, g[1], kind === 'fish' ? 0.08 : 0.12, kind === 'fish' ? 0.05 : 0.1, kind === 'fish' ? 0.18 : 0.15, { color: col, w: 5, h: 3 }); } }
    if (H(6) < 0.55) { // 大陽傘
      const q = P(0.2, -0.42); det.tube([q[0], gy, q[1]], [q[0], gy + H0 + 0.3, q[1]], 0.03, 0.03, 5, { color: 0xd8d8d4, round: false }); vc.cyl(q[0] + fx * 0.3, gy + H0 + 0.1, q[1] + fz * 0.3, 1.35, 0.06, 0.5, 8, { color: cc });
    } else { // 帆布棚：四根鐵管、斜斜的布，前緣一條滾邊
      for (const [u, o] of [[-0.95, -0.45], [0.95, -0.45], [-0.95, 0.5], [0.95, 0.5]]) { const q = P(u, o); det.tube([q[0], gy, q[1]], [q[0], gy + H0 - (o > 0 ? 0.12 : -0.08), q[1]], 0.022, 0.022, 4, { color: 0x8a8f96, round: false }); }
      vc.box(x + fx * 0.05, gy + H0, z + fz * 0.05, 2.1, 0.05, 1.5, { color: cc, ry, bottom: true }); const q = P(0, 0.8); det.box(q[0], gy + H0 - 0.09, q[1], 2.1, 0.16, 0.02, { color: c2, ry });
    }
    const bulb = P(-0.3, 0.05); GLOWB(bulb[0], gy + H0 - 0.3, bulb[1], 0.12, 0.14, 0.12, 0xffe2a0); if (H(7) < 0.5) POOL(x + fx * 0.9, z + fz * 0.9, 2.6, gy + 0.16, 0xffd9a0);
    if (H(8) < 0.6) { const c = signCell(name, false); if (c) { T.signs.push(c); const q = P(0, 0.49); det.box(q[0] - fx * 0.03, gy + 0.42, q[1] - fz * 0.03, 1.3, 0.34, 0.03, { color: 0xf4f0e4, ry }); signQuad(q[0], gy + 0.42, q[1], fx, fz, 1.2, 0.3, c); } }
    for (let k = 0; k < 2; k++) if (H(9 + k) < 0.55) { const q = P(k ? 0.7 : -0.7, -0.72); if (!W.hitsSolid(q[0], q[1], 0.1)) det.box(q[0], gy + 0.16, q[1], 0.5, 0.32, 0.36, { color: [0x2f7fc1, 0xc8a878, 0x3c9d5b][Math.floor(H(12 + k) * 3)], ry }); } // 後面疊的籃子、紙箱
    W.addCollider(x - 0.7, z - 0.7, x + 0.7, z + 0.7, 1.0, false, T);
    if (kind !== 'flower') { const st = P(0, 1.15); T.shops.push({ id: 'stall', name, x: st[0], z: st[1], r: 1.3, small: true, noMarker: true, stall: 'market', icon: '食', color: '#ff7a3d', tile: T }); }
  }
  function woodTree(x, z, s, sd, low) { // 樹林裡的樹：比較高、比較密，樹幹加兩團樹冠；low：旁邊再長一叢矮灌木
    if (underDeck(x, z)) return; const g = [0x2f6a2e, 0x3a7434, 0x47803a, 0x2c5f33, 0x568a3e][Math.floor(hash(sd, 3) * 5)], a = hash(sd, 7) * 6.28, ox = Math.cos(a), oz = Math.sin(a);
    vc.cyl(x, 0.1 + 1.8 * s, z, 0.2 * s, 0.12 * s, 3.6 * s, 5, { color: 0x54402f, caps: false });
    vc.ell(x, 0.1 + 4.5 * s, z, 2.1 * s, 1.7 * s, 2.1 * s, { color: g, color2: G.models.shade(g, 0.78), w: 6, h: 4 });
    vc.ell(x + ox * 0.8 * s, 0.1 + 5.9 * s, z + oz * 0.8 * s, 1.4 * s, 1.15 * s, 1.4 * s, { color: G.models.shade(g, 1.1), w: 5, h: 3 });
    if (low) det.ell(x - ox * 2.2, 0.4, z - oz * 2.2, 0.9, 0.6, 0.8, { color: G.models.shade(g, 1.15), w: 5, h: 3 });
    thin(x, z, 0.22 * s, 3);
  }
  function tree(x, z, s) {
    if (underDeck(x, z) || (W.landmarks && W.landmarks.noTree(x, z))) return false;
    const g = [0x3f7d35, 0x4a8a3c, 0x55963f, 0x47863a, 0x3a7440][Math.floor(hash(Math.round(x * 7), Math.round(z * 3)) * 5)];
    vc.cyl(x, 0.1 + 1.5 * s, z, 0.2 * s, 0.13 * s, 3 * s, 6, { color: 0x5b4030, caps: false });
    vc.ell(x, 0.1 + 4.3 * s, z, 1.55 * s, 1.25 * s, 1.55 * s, { color: g, color2: G.models.shade(g, 0.9), w: 7, h: 5 });
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + x, rr = 0.95 * s; vc.ell(x + Math.cos(a) * rr, 0.1 + (3.8 + k * 0.4) * s, z + Math.sin(a) * rr, 0.95 * s, 0.8 * s, 0.95 * s, { color: G.models.shade(g, 0.85 + k * 0.12), w: 6, h: 4 }); }
    thin(x, z, 0.22 * s, 3); return true;
  }
  function underDeck(x, z) { if (W.kitAt(x, z)) return true; /* 細緻地標裡不放樹、路燈、電線桿 */ const d = W.hwAt && W.hwAt(x, z, undefined, 2); return !!d && d.h > 0.3; } // 國道橋面底下
  function lamp(x, z, ax, az, arm) {
    if (underDeck(x, z)) return;
    vc.tube([x, 0.1, z], [x, 7.6, z], 0.1, 0.065, 6, { color: 0x5a5d62, round: false });
    vc.tube([x, 7.5, z], [x + ax * arm, 7.9, z + az * arm], 0.05, 0.04, 5, { color: 0x5a5d62, round: false });
    const hx = x + ax * (arm + 0.3), hz = z + az * (arm + 0.3);
    vc.box(hx, 7.92, hz, 0.8, 0.12, 0.32, { color: 0x6a6d72, ry: Math.atan2(ax, az) + H2 }); GLOWB(hx, 7.84, hz, 0.62, 0.05, 0.24, 0xfff1c4, Math.atan2(ax, az) + H2);
    POOL(hx, hz, 8, 0.15, 0xffd9a0); thin(x, z, 0.14, 7);
  }
  function upole(x, z, dx, dz) {
    if (underDeck(x, z)) return;
    det.tube([x, 0.05, z], [x, 9.2, z], 0.15, 0.1, 6, { color: 0x8a8a84, round: false });
    for (const y of [8.6, 7.8]) det.box(x, y, z, 1.9, 0.1, 0.1, { color: 0x5a5a56, ry: Math.atan2(dx, dz) + H2 });
    if (hash(Math.round(x), Math.round(z)) < 0.3) det.cyl(x - dz * 0.4, 6.6, z + dx * 0.4, 0.3, 0.3, 0.9, 8, { color: 0x7a7f86 });
    thin(x, z, 0.18, 9);
  }
  function wires(x0, z0, x1, z1, dx, dz) {
    if (W.kitAt(x0, z0) || W.kitAt(x1, z1)) return;
    for (const k of [-0.85, 0, 0.85]) { const ox = -dz * k, oz = dx * k, a = [x0 + ox, 8.75, z0 + oz], b2 = [x1 + ox, 8.75, z1 + oz], m = [(a[0] + b2[0]) / 2, 8.3, (a[2] + b2[2]) / 2]; det.tube(a, m, 0.016, 0.016, 3, { color: 0x151515, round: false }); det.tube(m, b2, 0.016, 0.016, 3, { color: 0x151515, round: false }); }
  }
  function signalPole(q, x, z, dx, dz, hw, r) {
    const rx = -dz, rz = dx, grp = W.lightGroup(q, dx, dz) === 'A' ? 1 : 2, inw = r.o === -1 ? -1 : 1;
    vc.tube([x, 0.1, z], [x, 6.4, z], 0.12, 0.09, 6, { color: 0x4a4d52, round: false });
    const ex = x + rx * inw * Math.min(hw + 0.4, 6.5), ez = z + rz * inw * Math.min(hw + 0.4, 6.5);
    vc.tube([x, 6.15, z], [ex, 6.3, ez], 0.07, 0.05, 5, { color: 0x4a4d52, round: false });
    const hx = x + rx * inw * Math.min(hw * 0.7, 5), hz = z + rz * inw * Math.min(hw * 0.7, 5), ry = Math.atan2(-rz, rx);
    vc.box(hx, 5.85, hz, 1.55, 0.52, 0.32, { color: 0x18181a, ry });
    [[0, -0.5, 0xff2a1a], [1, 0, 0xffc21a], [2, 0.5, 0x2aff6a]].forEach(c => { glow.pbr(grp, c[0], 0); glow.box(hx + rx * c[1] + dx * 0.17, 5.85, hz + rz * c[1] + dz * 0.17, 0.3, 0.3, 0.05, { color: c[2], ry, bottom: true }); });
    glow.pbr(0, 0, 0);
    thin(x, z, 0.16, 6);
    if (r.n >= 0) { const cell = signCell(W.name(r.n).replace(/[一二三四五六七八九十]+段.*$|\d+巷.*$/, ''), false, 'road'); if (cell) { T.signs.push(cell); signQuad(x + rx * inw * 1.4, 4.35, z + rz * inw * 1.4, -dx, -dz, 2.2, 0.5, cell); signQuad(x + rx * inw * 1.4, 4.35, z + rz * inw * 1.4, dx, dz, 2.2, 0.5, cell); } }
  }
  function busStop(bs) {
    { const o = W.offRoad(bs.x, bs.z, 0.3); if (!o) return; bs = Object.assign({}, bs, { x: o[0], z: o[1] }); } // 站牌不能立在車道上
    const n = W.nearestEdge(bs.x, bs.z, 25); let yaw = 0, nx = 1, nz = 0;
    if (n) { const pt = W.edgePt(n.e, n.s, 0); const sd = ((bs.x - pt.x) * -pt.dz + (bs.z - pt.z) * pt.dx) >= 0 ? 1 : -1; nx = -pt.dz * sd; nz = pt.dx * sd; yaw = Math.atan2(pt.dx, pt.dz); }
    det.tube([bs.x, 0.1, bs.z], [bs.x, 2.7, bs.z], 0.045, 0.045, 5, { color: 0x5a5d62, round: false });
    const cell = signCell('公車　' + (bs.name || '').slice(0, 8), false, 'road'); if (cell) { T.signs.push(cell); signQuad(bs.x + nx * 0.06, 2.45, bs.z + nz * 0.06, nx, nz, 1.3, 0.34, cell); signQuad(bs.x - nx * 0.06, 2.45, bs.z - nz * 0.06, -nx, -nz, 1.3, 0.34, cell); } // 牌子在柱子前面，柱子才不會穿過字
    const sx = bs.x + nx * 1.6, sz = bs.z + nz * 1.6;
    for (const s of [-1.6, 1.6]) for (const o of [-0.5, 0.5]) det.tube([sx + Math.sin(yaw) * s + nx * o, 0.1, sz + Math.cos(yaw) * s + nz * o], [sx + Math.sin(yaw) * s + nx * o, 2.5, sz + Math.cos(yaw) * s + nz * o], 0.04, 0.04, 4, { color: 0x5a5d62, round: false });
    det.box(sx, 2.56, sz, 1.5, 0.1, 3.6, { color: 0x2e7d5a, ry: yaw }); det.box(sx + nx * 0.3, 0.5, sz + nz * 0.3, 0.4, 0.06, 2.6, { color: 0x8a5a34, ry: yaw });
    thin(bs.x, bs.z, 0.12, 2.7);
  }
  /* 招牌：面向 (nx,nz) 的一塊板子，中心 (x,y,z)，寬 w、高 h */
  function signQuad(x, y, z, nx, nz, w, h, c) {
    const tx = nz, tz = -nx; // 從正面（法線那一側）看往右；a→b→c→d 是逆時針，正面朝外才看得到
    const a = [x - tx * w / 2, y - h / 2, z - tz * w / 2], b2 = [x + tx * w / 2, y - h / 2, z + tz * w / 2], cc = [x + tx * w / 2, y + h / 2, z + tz * w / 2], d = [x - tx * w / 2, y + h / 2, z - tz * w / 2], n = [nx, 0, nz];
    sg.quadUV(a, b2, cc, d, n, n, n, n, rgb(0xffffff), [c.u0, c.v0], [c.u1, c.v0], [c.u1, c.v1], [c.u0, c.v1]);
  }

  /* ===== 建築 ===== */
  function laneShop(b, rc) { if (b.i >= W.firstMore && W.landmarks && W.landmarks.oldTown(b.p[0], b.p[1])) return hash(b.i, 77) < 0.72; /* 三坑老街：大多是店 */ return b.i >= W.firstMore && !!W.downtown && W.downtown(b.p[0], b.p[1]) && hash(b.i >> 2, 77) < (rc === 6 ? 0.45 : 0.12); }
  function building(b) {
    if (b.kit) return; // 細緻地標的房子：模型在 kitplace.js
    const p = b.p, n = p.length / 2, h = b.h, fac = b.fac, wc = WALLC[fac];
    const named = b.n >= 0 ? W.name(b.n) : '', church = /教會|基督|天主|聖|禮拜|教堂/.test(named), temple = !church && (b.t === 7 || /宮|廟|寺|堂|宮$/.test(named) && !/學|紀念|活動|會館|教室|中正/.test(named) && b.a < 2500); // 教堂不要蓋成廟
    if (b.t === 6) { // 車棚、雨棚：柱子＋屋頂
      for (let i = 0; i < n; i++) vc.box(p[2 * i], 1.6, p[2 * i + 1], 0.18, 3.2, 0.18, { color: 0x7a7f86 });
      polyFlat(vc, p, 3.2, 0, 0x8a8f96, 4); return;
    }
    if (W.landmarks && W.landmarks.isStation(b)) { W.landmarks.station(b, MC); return; } // 火車站站房（landmarks.js）
    // 找正面：面向道路、夠長的那一條邊
    let front = -1, fr = null;
    if (!temple && b.t !== 13 && b.t !== 10 && h >= 3) {
      let best = 0;
      for (let k = 0; k < n; k++) {
        const c = (k + 1) % n, ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * c], bz = p[2 * c + 1], L = Math.hypot(bx - ax, bz - az); if (L < 4 || L <= best) continue;
        const nx = (bz - az) / L, nz = -(bx - ax) / L, mx = (ax + bx) / 2 + nx * 2.5, mz = (az + bz) / 2 + nz * 2.5;
        const ne = W.nearestEdge(mx, mz, 14); if (!ne) continue; const rd = R[ne.e.ri]; if (ne.d - rd.w / 2 > 7) continue;
        const ep = W.edgePt(ne.e, ne.s, 0); if (Math.abs(ep.dx * (bx - ax) / L + ep.dz * (bz - az) / L) < 0.75) continue;
        best = L; front = k; fr = { rc: rd.c, gap: ne.d - rd.w / 2 };
      }
    }
    // 騎樓＋店面（可以走進去）
    let arc = null;
    if (front >= 0 && b.t !== 5 && h >= 3 && b.a >= 25 && fr.rc <= 10 && !(b.g && (b.t === 1 || (fr.rc >= 6 && !laneShop(b, fr.rc))))) { // 補上的巷弄透天厝不做騎樓（一樓是鐵捲門車庫）；新的幾區市中心的巷子有一部分是店面
      const k = front, depth = depthOf(p, k), A = fr.gap < 2 && h >= 6.5 ? 2.6 : 0; let Dp = Math.min(7.5, depth - A - 1.6);
      const prv = (k + n - 1) % n, nxt = (k + 1) % n, lp = Math.hypot(p[2 * k] - p[2 * prv], p[2 * k + 1] - p[2 * prv + 1]), ln = Math.hypot(p[2 * ((nxt + 1) % n)] - p[2 * nxt], p[2 * ((nxt + 1) % n) + 1] - p[2 * nxt + 1]);
      Dp = Math.min(Dp, lp - A - 0.8, ln - A - 0.8); // 側牆太短就把店做淺一點
      if (Dp >= 3.4) arc = { k, A, D: Dp };
    }
    // 沒有騎樓：透天厝（約一半）一樓可以走進客廳；7 樓以上的大樓一樓是大廳
    let plain = null;
    if (!arc && front >= 0 && b.t !== 5 && b.t !== 13 && h >= 6 && b.a >= 35 && b.a < 3000 && fr.rc <= 8) {
      const k = front, depth = depthOf(p, k), tower = h >= 20, Dp = Math.min(tower ? 8 : 6.5, depth - 2.2);
      const prv = (k + n - 1) % n, nxt = (k + 1) % n, lp = Math.hypot(p[2 * k] - p[2 * prv], p[2 * k + 1] - p[2 * prv + 1]), ln = Math.hypot(p[2 * ((nxt + 1) % n)] - p[2 * nxt], p[2 * ((nxt + 1) % n) + 1] - p[2 * nxt + 1]);
      const Lf = Math.hypot(p[2 * nxt] - p[2 * k], p[2 * nxt + 1] - p[2 * k + 1]);
      if (Dp >= 4.2 && lp > Dp + 0.8 && ln > Dp + 0.8 && Lf >= 3.6 && (tower || hash(b.i, 61) < 0.55)) plain = { k, D: Dp, tower, L: Lf };
    }
    if (temple) b.tH = Math.min(h, 5.2);
    let hall = null;
    if (temple) { b.tq = templeFrame(b); hall = b.hall = templeHall(b, b.tq); if (hall) b.cp = moveEdge(p, hall.k, hall.D); }
    const top = temple ? b.tH : h, gp = arc ? moveEdge(p, arc.k, arc.A) : p;
    if (arc) b.cp = moveEdge(p, arc.k, arc.A + arc.D);
    if (plain) b.cp = moveEdge(p, plain.k, plain.D);
    b.ft = { k: front, t: temple ? 'temple' : arc ? 'arc' : plain ? 'plain' : front >= 0 ? 'flat' : 'none', A: arc ? arc.A : 0, D: arc ? arc.D : plain ? plain.D : 0, church, un: null }; // 門面怎麼蓋的：loot.js 找門口用（un：每一間是什麼店）
    // 外牆
    let u = 0;
    for (let k = 0; k < n; k++) {
      const c = (k + 1) % n, ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * c], bz = p[2 * c + 1], L = Math.hypot(bx - ax, bz - az);
      const slot = b.t === 5 ? 7 : fac, isF = k === front;
      if (arc) { wallQ(bl, ax, az, bx, bz, 3.6, top, slot, 0xffffff, u, 16, 12.8); if (k !== arc.k) wallQ(bl, gp[2 * k], gp[2 * k + 1], gp[2 * c], gp[2 * c + 1], 0, 3.6, slot, 0xffffff, u, 16, 12.8); }
      else if (isF && plain) { wallQ(bl, ax, az, bx, bz, 3.4, top, slot, 0xffffff, u, 16, 12.8); plainRoom(b, plain, ax, az, bx, bz); }
      else if (isF) { wallQ(bl, ax, az, bx, bz, 3.4, top, slot, 0xffffff, u, 16, 12.8); storefrontPlain(b, k, ax, az, bx, bz, L); }
      else if (temple && hall && k === hall.k) { // 正殿那道牆：中門開著，其他照樣是石基座＋紅牆
        const hf = hall.f, sg = (u0, u1, y0, y1, col) => { const A = hf.P(u0, 0), C = hf.P(u1, 0); wallQ(vc, A[0], A[1], C[0], C[1], y0, y1, 0, col, 0, 4, 4); };
        sg(0, hall.d0, 0, 0.7, 0xb8b0a0); sg(hall.d1, L, 0, 0.7, 0xb8b0a0); sg(0, hall.d0, 0.7, top, 0xa8321e); sg(hall.d1, L, 0.7, top, 0xa8321e); sg(hall.d0, hall.d1, 3.1, top, 0xa8321e);
        const RP = (u0, o0, u1, o1, hh) => { const q0 = hf.P(u0, o0), q1 = hf.P(u1, o0), q2 = hf.P(u1, o1), q3 = hf.P(u0, o1); W.addPoly([q0[0], q0[1], q3[0], q3[1], q2[0], q2[1], q1[0], q1[1]], hh, T); };
        RP(0, 0.02, hall.uA, -hall.D, 6); RP(hall.uB, 0.02, L, -hall.D, 6); RP(hall.uA, 0.06, hall.d0, -0.28, 6); RP(hall.d1, 0.06, hall.uB, -0.28, 6); // 正殿兩旁實心、門兩邊的牆
        room(hf, hall.uA, hall.uB, 0, hall.D, 'temple', named || '廟', b, true, { d0: hall.d0, d1: hall.d1 });
      }
      else if (temple) { wallQ(vc, ax, az, bx, bz, 0, 0.7, 0, 0xb8b0a0, 0, 4, 4); wallQ(vc, ax, az, bx, bz, 0.7, top, 0, 0xa8321e, 0, 4, 4); } // 廟：石基座＋紅牆
      else wallQ(bl, ax, az, bx, bz, 0, top, slot, 0xffffff, u, 16, 12.8);
      // 女兒牆
      if (!temple) { wallQ(vc, ax, az, bx, bz, top, top + 0.9, 0, wc, 0, 4, 4); wallQ(vc, ax, az, bx, bz, top, top + 0.9, 0, G.models.shade(wc, 0.8), 0, 4, 4, -1); }
      u += L;
    }
    if (temple) { templeRoof(b); return; }
    polyFlat(vc, p, top + 0.02, 0, [0x8a8a86, 0x9a968e, 0x7e7c78, 0xa8a49a, 0x5f7f62, 0x6a8a6c][Math.floor(hash(b.i, 5) * 6)], 4); // 屋頂地面（有的刷綠色防水漆）
    // 女兒牆頂
    for (let k = 0; k < n; k++) { const c = (k + 1) % n; vc.tube([p[2 * k], top + 0.92, p[2 * k + 1]], [p[2 * c], top + 0.92, p[2 * c + 1]], 0.12, 0.12, 4, { color: G.models.shade(wc, 0.9), round: false }); }
    roofStuff(b, top);
    if (arc) arcade(b, arc, gp);
    if (front >= 0 && b.t !== 5) facadeBits(b, front, top, arc ? 3.6 : 3.4);
  }
  /* ===== 廟：石基座、紅牆、門神彩繪門、龍柱、重簷歇山頂（橘瓦、燕尾脊、剪黏雙龍搶珠、翹角）、燈籠、天公爐、石獅、金爐 ===== */
  /* 廟的方向框架：長邊當正脊方向，離馬路最近的長邊當正面（templeRoof、正殿都用這個） */
  function templeFrame(b) {
    const p = b.p, n = p.length / 2; let best = 0, ang = 0;
    for (let k = 0; k < n; k++) { const c = (k + 1) % n, L = Math.hypot(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); if (L > best) { best = L; ang = Math.atan2(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); } }
    const box0 = a => { const ux = Math.sin(a), uz = Math.cos(a), vx = -uz, vz = ux; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < p.length; i += 2) { const s = (p[i] - b.cx) * ux + (p[i + 1] - b.cz) * uz, c = (p[i] - b.cx) * vx + (p[i + 1] - b.cz) * vz; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, c); b1 = Math.max(b1, c); } return { ux, uz, vx, vz, a0, a1, b0, b1 }; };
    let o = box0(ang);
    // 正面：四個邊裡面離馬路最近的那一邊；正脊要跟正面平行（正面在長邊）
    const near = b.i >= W.firstMore ? W.bldsNear(b.cx, b.cz, 70).filter(q => q !== b) : null, yard = (sx, sz) => { // 那一邊到馬路或別的房子之前有多深的空地（後來加的區才看：前面有大廟埕的廟，正門朝廟埕，不是朝最近的馬路）
      const l = Math.hypot(sx - b.cx, sz - b.cz) || 1, dx = (sx - b.cx) / l, dz = (sz - b.cz) / l; let k = 0; for (; k < 40; k++) { const x = sx + dx * k, z = sz + dz * k; if (W.onRoad(x, z) || near.some(q => x > q.bb[0] && x < q.bb[2] && z > q.bb[1] && z < q.bb[3] && G2.pip(q.p, x, z))) break; } return k; };
    const sideD = (sx, sz) => { if (near && yard(sx, sz) >= 12) { const l = W.landAt(sx, sz); if (l && (l.t === 9 || l.t === 16)) return -yard(sx, sz); } const ne = W.nearestEdge(sx, sz, 60); return ne ? ne.d : 99; };
    const mid = (a, c) => [b.cx + o.ux * a + o.vx * c, b.cz + o.uz * a + o.vz * c];
    const cand = [[0, o.b1, 'x', 1], [0, o.b0, 'x', -1], [o.a1, 0, 'z', 1], [o.a0, 0, 'z', -1]].map(q => { const m = mid(q[0] + (q[2] === 'z' ? q[3] * 3 : 0), q[1] + (q[2] === 'x' ? q[3] * 3 : 0)); return { q, d: sideD(m[0], m[1]) }; }).sort((x, y) => x.d - y.d);
    if (cand[0].q[2] === 'z') { ang += Math.PI / 2; o = box0(ang); }
    const Wd = o.b1 - o.b0, L = o.a1 - o.a0, cx = b.cx + o.ux * (o.a0 + o.a1) / 2 + o.vx * (o.b0 + o.b1) / 2, cz = b.cz + o.uz * (o.a0 + o.a1) / 2 + o.vz * (o.b0 + o.b1) / 2;
    // 本地座標：z 沿著正脊（長邊），x 從正面往後；正面在 x = fs*Wd/2
    const fwx = Math.cos(ang), fwz = -Math.sin(ang); // 本地 +x 的世界方向
    let fs = 1; { const t1 = sideD(cx + fwx * (Wd / 2 + 3), cz + fwz * (Wd / 2 + 3)), t2 = sideD(cx - fwx * (Wd / 2 + 3), cz - fwz * (Wd / 2 + 3)); fs = t1 <= t2 ? 1 : -1; }
    return { ang, o, Wd, L, cx, cz, fwx, fwz, fs };
  }
  /* 正殿：從正面那道牆的中門走進去，裡面深 D、寬約 6.4 公尺；牆太短、廟太淺就不做 */
  function templeHall(b, tq) {
    const p = b.p, n = p.length / 2, fx = tq.fwx * tq.fs, fz = tq.fwz * tq.fs, fcx = tq.cx + fx * tq.Wd / 2, fcz = tq.cz + fz * tq.Wd / 2;
    let best = null, bd = 1e9;
    for (let k = 0; k < n; k++) { const c = (k + 1) % n, f = frame(p[2 * k], p[2 * k + 1], p[2 * c], p[2 * c + 1]); if (f.nx * fx + f.nz * fz < 0.9 || f.L < 6.5) continue; const mx = (p[2 * k] + p[2 * c]) / 2, mz = (p[2 * k + 1] + p[2 * c + 1]) / 2, d = Math.hypot(mx - fcx, mz - fcz); if (d < bd) { bd = d; best = { k, f }; } }
    if (!best || bd > 8 || tq.Wd < 7) return null;
    const f = best.f, a = f.P(0, 0), uD = U.clamp((fcx - a[0]) * f.tx + (fcz - a[1]) * f.tz, 3.4, f.L - 3.4);
    return { k: best.k, f, uD, d0: uD - 1.3, d1: uD + 1.3, uA: Math.max(0.45, uD - 3.2), uB: Math.min(f.L - 0.45, uD + 3.2), D: Math.min(6.5, tq.Wd * 0.72) };
  }
  function templeRoof(b) {
    const { ang, o, Wd, L, cx, cz, fwx, fwz, fs } = b.tq || templeFrame(b);
    const Hw = b.tH, M0 = Batch.M(cx, 0, cz, 0, ang, 0);
    b.tf = { x: cx + fwx * fs * (Wd / 2), z: cz + fwz * fs * (Wd / 2), nx: fwx * fs, nz: fwz * fs }; // 廟的正面（給鏡頭、測試用）
    const rgbC = c => rgb(c), ORG = 0xd9731a, ORG2 = 0xb85a12, GRN = 0x2f9a6a, RED = 0xa8321e, GOLD = 0xd4af37;
    const face = (bt, A, B, C, D, col, both) => { // 四邊形（自動算法線，可以雙面）
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = D[0] - A[0], wy = D[1] - A[1], wz = D[2] - A[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (ny < 0) { const t0 = A; A = D; D = t0; const t1 = B; B = C; C = t1; nx = -nx; ny = -ny; nz = -nz; } // 有顏色的那面朝上
      const N = [nx, ny, nz], Nn = [-nx, -ny, -nz]; bt.quadN(A, B, C, D, N, N, N, N, rgbC(col)); if (both) bt.quadN(D, C, B, A, Nn, Nn, Nn, Nn, rgbC(both));
    };
    vc.setM(M0); det.setM(M0); glow.setM(M0);
    const hx = Wd / 2, hz = L / 2;
    // 牆面上的東西（正面）：龍柱、三川門（門神）、石雕窗、匾額
    const fx = fs * (hx + 0.02);
    for (let k = 0; k <= 5; k++) { const z = -hz + 0.6 + k * (L - 1.2) / 5; vc.cyl(fx, 2.3, z, 0.3, 0.28, 4.0, 10, { color: k === 0 || k === 5 ? RED : 0x8a8580 }); vc.cyl(fx, 4.35, z, 0.36, 0.3, 0.2, 10, { color: GOLD }); vc.cyl(fx, 0.35, z, 0.4, 0.4, 0.5, 8, { color: 0x9a948a });
      if (k > 0 && k < 5) for (let t = 0; t < 7; t++) det.ell(fx + fs * 0.26 * Math.cos(t * 1.3), 0.9 + t * 0.48, z + 0.26 * Math.sin(t * 1.3), 0.12, 0.12, 0.12, { color: [0x2f9a6a, 0xd4af37, 0x3a6ea8][t % 3], w: 6, h: 4 }); } // 龍柱上的盤龍
    const door = (z, w, h, main) => {
      vc.box(fx + fs * 0.04, h / 2 + 0.1, z, 0.08, h, w, { color: 0x6a2a1a });
      for (const s of [-1, 1]) { // 兩扇門各一個門神：臉、盔甲、彩帶
        const zz = z + s * w / 4; det.box(fx + fs * 0.09, h * 0.55, zz, 0.02, h * 0.62, w * 0.36, { color: 0x2a5fa8 }); det.box(fx + fs * 0.1, h * 0.78, zz, 0.02, h * 0.14, w * 0.16, { color: 0xe0b080 }); det.box(fx + fs * 0.1, h * 0.86, zz, 0.02, h * 0.06, w * 0.24, { color: 0x1a1a1a }); det.box(fx + fs * 0.1, h * 0.5, zz, 0.02, h * 0.18, w * 0.3, { color: GOLD }); det.box(fx + fs * 0.1, h * 0.36, zz, 0.02, h * 0.1, w * 0.34, { color: 0xc0392b });
        for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) det.cyl(fx + fs * 0.1, h * 0.25 + r * h * 0.17, zz + (c - 0.5) * w * 0.3, 0.025, 0.025, 0.02, 5, { color: GOLD });
      }
      vc.box(fx + fs * 0.06, h + 0.25, z, 0.12, 0.3, w + 0.3, { color: 0x3a2a1a });
      if (main) { vc.box(fx + fs * 0.08, h + 0.95, z, 0.1, 1.0, Math.min(3.2, w + 0.4), { color: GOLD }); vc.box(fx + fs * 0.1, h + 0.95, z, 0.08, 0.82, Math.min(3.0, w + 0.2), { color: 0x1a3a6a }); }
    };
    if (b.hall) { // 中門打開：兩扇門往裡面推開，看得到正殿
      for (const sd of [-1, 1]) { const a = 1.25, dx = -fs * Math.sin(a), dz = -sd * Math.cos(a), hz0 = sd * 1.3, cxl = fx + dx * 0.65, czl = hz0 + dz * 0.65, ry = Math.atan2(dx, dz);
        vc.box(cxl, 1.6, czl, 0.07, 3.0, 1.3, { color: 0x6a2a1a, ry }); det.box(cxl, 2.2, czl, 0.075, 0.9, 0.9, { color: 0x2a5fa8, ry }); det.box(cxl, 2.75, czl, 0.076, 0.2, 0.45, { color: 0xe0b080, ry }); }
      vc.box(fx + fs * 0.06, 3.25, 0, 0.12, 0.3, 2.9, { color: 0x3a2a1a }); vc.box(fx + fs * 0.08, 3.95, 0, 0.1, 1.0, 3.2, { color: GOLD }); vc.box(fx + fs * 0.1, 3.95, 0, 0.08, 0.82, 3.0, { color: 0x1a3a6a });
    } else door(0, Math.min(2.6, L * 0.2), 3.0, true);
    if (L > 9) { door(-L * 0.25, 1.6, 2.6, false); door(L * 0.25, 1.6, 2.6, false); }
    for (const s of [-1, 1]) if (L > 14) for (let r = 0; r < 4; r++) vc.box(fx + fs * 0.05, 1.4 + r * 0.45, s * L * 0.4, 0.06, 0.12, 1.6, { color: 0x8a8580 }); // 石雕窗
    // 斗拱：屋簷下一排彩繪木構件
    for (const s of [-1, 1]) for (let z = -hz + 0.4; z < hz - 0.2; z += 0.7) det.box(s * (hx + 0.25), Hw - 0.25, z, 0.5, 0.3, 0.35, { color: [0x2a5fa8, 0x2f9a6a, GOLD, 0xc0392b][Math.floor((z + hz) / 0.7) % 4] });
    for (const s of [-1, 1]) for (let x = -hx + 0.4; x < hx - 0.2; x += 0.7) det.box(x, Hw - 0.25, s * (hz + 0.25), 0.35, 0.3, 0.5, { color: [0x2a5fa8, 0x2f9a6a, GOLD, 0xc0392b][Math.floor((x + hx) / 0.7) % 4] });
    // 下簷：四面斜屋簷（雙面），四角翹起來
    const oh = 1.4, y0 = Hw, y1 = Hw + 1.25, ex = hx + oh, ez = hz + oh;
    face(vc, [ex, y0, -ez], [ex, y0, ez], [hx - 0.2, y1, hz - 0.2], [hx - 0.2, y1, -hz + 0.2], ORG, ORG2); face(vc, [-ex, y0, ez], [-ex, y0, -ez], [-hx + 0.2, y1, -hz + 0.2], [-hx + 0.2, y1, hz - 0.2], ORG, ORG2);
    face(vc, [-ex, y0, -ez], [ex, y0, -ez], [hx - 0.2, y1, -hz + 0.2], [-hx + 0.2, y1, -hz + 0.2], ORG, ORG2); face(vc, [ex, y0, ez], [-ex, y0, ez], [-hx + 0.2, y1, hz - 0.2], [hx - 0.2, y1, hz - 0.2], ORG, ORG2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) vc.tube([sx * ex, y0, sz * ez], [sx * (ex + 0.9), y0 + 0.9, sz * (ez + 0.9)], 0.22, 0.06, 6, { color: GRN });
    for (const s of [-1, 1]) for (let z = -ez + 0.5; z < ez - 0.3; z += 0.55) det.tube([s * (ex - 0.02), y0 + 0.06, z], [s * (hx - 0.1), y1 + 0.06, z * (hz - 0.2) / ez], 0.035, 0.035, 3, { color: ORG2, round: false }); // 瓦溝
    // 下簷裡面的平瓦頂
    vc.box(0, y1 - 0.05, 0, Math.max(0.5, (hx - 0.2) * 2), 0.1, Math.max(0.5, (hz - 0.2) * 2), { color: ORG2 });
    // 殿：小一圈的紅牆（彩繪帶），上面歇山頂、垂脊、翹角、正脊、燕尾、剪黏
    const hall = (zc, ix, iz, main) => {
      const y2 = y1 + (main ? 1.6 : 1.1);
      vc.box(0, (y1 + y2) / 2, zc, ix * 2, y2 - y1, iz * 2, { color: RED }); for (const s of [-1, 1]) det.box(s * (ix + 0.02), y2 - 0.35, zc, 0.04, 0.4, iz * 2 - 0.2, { color: 0x2a5fa8 });
      for (const s of [-1, 1]) for (let z = -iz + 0.4; z < iz - 0.2; z += 0.6) det.box(s * (ix + 0.2), y2 - 0.12, zc + z, 0.4, 0.22, 0.3, { color: [0x2a5fa8, 0x2f9a6a, GOLD, 0xc0392b][Math.floor((z + iz) / 0.6) % 4] });
      const ex2 = ix + 1.3, ez2 = iz + 1.3, rh = Math.min(main ? 4.2 : 3.0, Math.max(1.8, ix * 0.5)), yR = y2 + rh, rz = iz * 0.72;
      face(vc, [ex2, y2, zc - ez2], [ex2, y2, zc + ez2], [0, yR, zc + rz], [0, yR, zc - rz], ORG, ORG2); face(vc, [-ex2, y2, zc + ez2], [-ex2, y2, zc - ez2], [0, yR, zc - rz], [0, yR, zc + rz], ORG, ORG2);
      face(vc, [-ex2, y2, zc - ez2], [ex2, y2, zc - ez2], [0, yR, zc - rz], [0, yR, zc - rz], ORG, ORG2); face(vc, [ex2, y2, zc + ez2], [-ex2, y2, zc + ez2], [0, yR, zc + rz], [0, yR, zc + rz], ORG, ORG2);
      for (const s of [-1, 1]) for (let z = -ez2 + 0.5; z < ez2 - 0.3; z += 0.55) { const t = z / ez2; det.tube([s * (ex2 - 0.02), y2 + 0.06, zc + z], [0, yR + 0.04, zc + t * rz], 0.035, 0.035, 3, { color: ORG2, round: false }); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { vc.tube([0, yR, zc + sz * rz], [sx * ex2, y2 + 0.1, zc + sz * ez2], 0.14, 0.12, 5, { color: GRN }); vc.tube([sx * ex2, y2 + 0.1, zc + sz * ez2], [sx * (ex2 + 1.0), y2 + 1.2, zc + sz * (ez2 + 1.0)], 0.2, 0.05, 6, { color: GRN }); det.ell(sx * (ex2 + 0.5), y2 + 0.85, zc + sz * (ez2 + 0.5), 0.18, 0.25, 0.18, { color: GOLD, w: 6, h: 4 }); }
      vc.box(0, yR + 0.25, zc, 0.5, 0.55, rz * 2, { color: GRN }); vc.box(0, yR + 0.3, zc, 0.54, 0.12, rz * 2 + 0.05, { color: GOLD });
      for (const s of [-1, 1]) { vc.tube([0, yR + 0.25, zc + s * rz], [0, yR + 1.0, zc + s * (rz + 1.2)], 0.28, 0.16, 6, { color: GRN }); for (const f2 of [-1, 1]) vc.tube([0, yR + 1.0, zc + s * (rz + 1.2)], [f2 * 0.45, yR + 1.9, zc + s * (rz + 1.9)], 0.15, 0.04, 5, { color: GRN }); }
      if (!main) { for (let k = 0; k < 5; k++) det.box(0, yR + 0.65, zc + (k - 2) * rz * 0.35, 0.22, 0.3, 0.2, { color: [0xe74c3c, 0x2a5fa8, GOLD, 0x2f9a6a, 0xe74c3c][k] }); return; }
      vc.ell(0, yR + 1.15, zc, 0.35, 0.35, 0.35, { color: 0xe23a1a, w: 10, h: 7 }); for (let k = 0; k < 6; k++) det.tube([0, yR + 1.15, zc], [Math.cos(k) * 0.1, yR + 1.75 + (k % 2) * 0.2, zc + Math.sin(k) * 0.35], 0.05, 0.01, 4, { color: 0xffb21f });
      det.box(0, yR + 0.65, zc, 0.3, 0.35, 0.5, { color: GOLD });
      for (const s of [-1, 1]) {
        for (let k = 0; k < 12; k++) { const t = k / 11, z = s * (0.6 + t * (rz - 0.9)), y = yR + 0.75 + Math.sin(t * Math.PI * 2.2) * 0.28 + (1 - t) * 0.15, r = 0.17 - t * 0.07; vc.ell(0, y, zc + z, r, r, r * 1.4, { color: k % 3 === 0 ? 0x2f9a6a : k % 3 === 1 ? 0x3a8ac8 : GOLD, w: 7, h: 5 }); }
        vc.ell(0, yR + 1.0, zc + s * 0.55, 0.22, 0.2, 0.3, { color: 0x2f9a6a, w: 8, h: 6 }); for (const f2 of [-1, 1]) det.tube([f2 * 0.08, yR + 1.1, zc + s * 0.5], [f2 * 0.22, yR + 1.45, zc + s * 0.65], 0.03, 0.01, 3, { color: GOLD });
        for (let k = 0; k < 3; k++) det.box(0, yR + 0.75, zc + s * (rz - 0.3 - k * 0.35), 0.22, 0.4, 0.2, { color: [0xe74c3c, 0x2a5fa8, GOLD][k] });
      }
    };
    const mix = Math.min(hx - 1.1, 6.5), miz = Math.min(hz - 1.1, 10);
    if (mix > 1.5 && miz > 1.5) {
      hall(0, mix, miz, true);
      if (hz - 1.1 > miz + 7) for (const s of [-1, 1]) { const iz2 = Math.min(5, (hz - 1.1 - miz - 2) / 2); if (iz2 > 1.5) hall(s * (miz + 2.6 + iz2), Math.min(mix * 0.75, hx - 1.1), iz2, false); }
    }
    // 屋簷下的紅燈籠（夜裡會亮）
    glow.pbr(0, 0, 0);
    for (let k = 0; k < Math.max(3, Math.floor(L / 3)); k++) { const z = -hz + 1 + k * (L - 2) / Math.max(1, Math.floor(L / 3) - 1); det.tube([fs * (hx + 0.9), Hw - 0.05, z], [fs * (hx + 0.9), Hw - 0.55, z], 0.015, 0.015, 3, { color: 0x1a1a1a }); glow.ell(fs * (hx + 0.9), Hw - 0.85, z, 0.3, 0.38, 0.3, { color: 0xff3b1f, w: 8, h: 6 }); det.box(fs * (hx + 0.9), Hw - 0.42, z, 0.36, 0.08, 0.36, { color: GOLD }); }
    vc.setM(null); det.setM(null); glow.setM(null);
    // 匾額上的廟名
    if (b.n >= 0) { const cell = signCell(W.bname(b), false); if (cell) { T.signs.push(cell); const sx = cx + fwx * fs * (hx + 0.2), sz = cz + fwz * fs * (hx + 0.2); signQuad(sx, 3.95, sz, fwx * fs, fwz * fs, Math.min(3.0, L * 0.2 + 0.2), 0.75, cell); } }
    // 廟埕：天公爐、石獅、金爐（擋到路或房子就不放）
    const W2 = (xl, zl) => [cx + fwx * xl + o.ux * zl, cz + fwz * xl + o.uz * zl];
    const okAt = (q, r) => !W.onRoad(q[0], q[1]) && !W.hitsSolid(q[0], q[1], r);
    { const q = W2(fs * (hx + 4.5), 0); if (okAt(q, 1.4)) { // 天公爐
      vc.cyl(q[0], 0.3, q[1], 0.9, 0.9, 0.6, 8, { color: 0x8a8580 }); vc.cyl(q[0], 1.15, q[1], 0.75, 0.55, 0.9, 12, { color: 0x6a4a1a }); vc.cyl(q[0], 1.65, q[1], 0.8, 0.8, 0.12, 12, { color: GOLD });
      for (let k = 0; k < 4; k++) { const a = k * H2 + 0.78; vc.tube([q[0] + Math.cos(a) * 0.6, 1.7, q[1] + Math.sin(a) * 0.6], [q[0] + Math.cos(a) * 0.6, 2.9, q[1] + Math.sin(a) * 0.6], 0.05, 0.05, 4, { color: 0x6a4a1a, round: false }); }
      vc.cyl(q[0], 3.1, q[1], 1.0, 0.15, 0.6, 8, { color: ORG }); vc.ell(q[0], 3.45, q[1], 0.15, 0.2, 0.15, { color: GOLD, w: 6, h: 4 });
      for (let k = 0; k < 5; k++) det.tube([q[0] + (k - 2) * 0.12, 1.7, q[1]], [q[0] + (k - 2) * 0.12, 2.1, q[1] + 0.02], 0.012, 0.012, 3, { color: 0xc0392b }); // 插著的香
      W.addCollider(q[0] - 0.9, q[1] - 0.9, q[0] + 0.9, q[1] + 0.9, 3, false, T);
    } }
    for (const s of [-1, 1]) { const q = W2(fs * (hx + 1.3), s * Math.min(2.4, L * 0.22)); if (!okAt(q, 0.7)) continue; // 石獅
      vc.box(q[0], 0.45, q[1], 0.9, 0.9, 0.9, { color: 0x9a948a, ry: ang }); vc.ell(q[0], 1.25, q[1], 0.38, 0.45, 0.32, { color: 0x8a8580, w: 8, h: 6 }); vc.ell(q[0] + fwx * fs * 0.15, 1.8, q[1] + fwz * fs * 0.15, 0.3, 0.3, 0.3, { color: 0x8a8580, w: 8, h: 6 });
      for (let k = 0; k < 5; k++) det.ell(q[0] + fwx * fs * 0.05 + Math.cos(k * 1.25) * 0.24, 1.85 + Math.sin(k * 1.25) * 0.2, q[1] + Math.sin(k * 1.25) * 0.24, 0.1, 0.1, 0.1, { color: 0x7a756e, w: 5, h: 3 }); // 鬃毛捲
      det.ell(q[0] + fwx * fs * 0.38, 1.25, q[1] + fwz * fs * 0.38, 0.14, 0.14, 0.14, { color: 0x7a756e, w: 6, h: 4 }); W.addCollider(q[0] - 0.5, q[1] - 0.5, q[0] + 0.5, q[1] + 0.5, 2, false, T); }
    { const q = W2(fs * (hx + 2.5), (L / 2 + 0.2) * (hash(b.i, 71) < 0.5 ? 1 : -1) * 0.8); if (okAt(q, 1.0)) { // 金爐
      vc.box(q[0], 0.9, q[1], 1.4, 1.8, 1.4, { color: 0xb8402a, ry: ang }); vc.box(q[0], 2.0, q[1], 1.7, 0.3, 1.7, { color: ORG, ry: ang }); vc.cyl(q[0], 2.8, q[1], 0.35, 0.25, 1.4, 8, { color: 0xb8402a }); vc.cyl(q[0], 3.55, q[1], 0.6, 0.05, 0.4, 8, { color: ORG });
      det.box(q[0] + fwx * fs * 0.72, 0.8, q[1] + fwz * fs * 0.72, 0.05, 0.5, 0.6, { color: 0x1a1a1a, ry: ang }); POOL(q[0], q[1], 2.0, 0.16, 0xff8a40);
      W.addCollider(q[0] - 0.75, q[1] - 0.75, q[0] + 0.75, q[1] + 0.75, 3.5, false, T);
    } }
  }
  /* ===== 一般屋頂：樓梯間、鐵皮加蓋、水塔、太陽能熱水器、冷氣室外機、曬衣架、天線、盆栽；大樓有機房、避雷針與紅色航空燈 ===== */
  function roofStuff(b, top) {
    if (b.a < 30 || b.t === 6 || b.t === 13) return;
    const p = b.p, n = p.length / 2; let best = 0, ang = 0;
    for (let k = 0; k < n; k++) { const c = (k + 1) % n, L = Math.hypot(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); if (L > best) { best = L; ang = Math.atan2(p[2 * c] - p[2 * k], p[2 * c + 1] - p[2 * k + 1]); } }
    const ux = Math.sin(ang), uz = Math.cos(ang), vx = -uz, vz = ux; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { const s = (p[i] - b.cx) * ux + (p[i + 1] - b.cz) * uz, c = (p[i] - b.cx) * vx + (p[i + 1] - b.cz) * vz; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, c); b1 = Math.max(b1, c); }
    const RP = (a, c) => [b.cx + ux * a + vx * c, b.cz + uz * a + vz * c];
    const inside = (a, c, ha, hc) => { for (const q of [[a - ha, c - hc], [a + ha, c - hc], [a + ha, c + hc], [a - ha, c + hc]]) { const w = RP(q[0], q[1]); if (!G2.pip(p, w[0], w[1])) return false; } return true; };
    const BX = (bt, a, c, y, wa, h, wc, col) => { const w = RP(a, c); bt.box(w[0], y, w[1], wc, h, wa, { color: col, ry: ang }); };
    const y = top, rnd2 = s => hash(b.i, s), low = b.h < 20, A = a1 - a0, Bw = b1 - b0;
    // 樓梯間（一定有），門朝屋頂中間
    let sa = a1 - 1.5, sc = b0 + 1.5; if (!inside(sa, sc, 1.2, 1.4)) { sa = (a0 + a1) / 2; sc = (b0 + b1) / 2; }
    if (inside(sa, sc, 1.1, 1.3) && b.h >= 6) {
      BX(vc, sa, sc, y + 1.3, 2.2, 2.6, 2.6, 0xd2cdc2); BX(vc, sa, sc, y + 2.65, 2.5, 0.12, 2.9, 0x8a8a86);
      BX(det, sa - 1.12, sc, y + 1.1, 0.04, 2.0, 0.9, 0x5a5048); BX(det, sa - 1.25, sc, y + 2.15, 0.35, 0.06, 1.2, 0x8a8a86);
      // 水塔放在樓梯間上面
      const w = RP(sa, sc), blue = rnd2(41) < 0.45;
      if (blue) { vc.cyl(w[0], y + 3.3, w[1], 0.55, 0.55, 1.1, 8, { color: 0x2a6ac8 }); vc.cyl(w[0], y + 3.92, w[1], 0.2, 0.2, 0.14, 6, { color: 0x1a4a98 }); }
      else { vc.cyl(w[0], y + 3.35, w[1], 0.6, 0.6, 1.2, 8, { color: 0xc9cdd2, caps: false }); vc.ell(w[0], y + 3.95, w[1], 0.6, 0.18, 0.6, { color: 0xc9cdd2, t1: H2, w: 8, h: 2 }); det.tube([w[0] + 0.5, y + 2.8, w[1]], [w[0] + 0.5, y + 1.0, w[1]], 0.05, 0.05, 4, { color: 0x8a8a8a, round: false }); }
    }
    // 鐵皮加蓋（透天厝、公寓很常見）
    if (low && b.a < 900 && rnd2(42) < 0.55) {
      const len = A * (0.35 + rnd2(43) * 0.35), ca = a0 + 0.6 + len / 2, cw = Bw - 1.2;
      if (len > 3 && cw > 3 && inside(ca, (b0 + b1) / 2, len / 2, cw / 2)) {
        const cc = (b0 + b1) / 2, wallC = [0xd8dde2, 0xb8c4cc, 0xe8e2d2][Math.floor(rnd2(44) * 3)], roofC = [0x2a5fa8, 0x3f7a5a, 0x9a3a2a, 0x8a8f96, 0x2a8a8a][Math.floor(rnd2(45) * 5)];
        BX(vc, ca, cc, y + 1.35, len, 2.7, cw, wallC);
        const w = RP(ca, cc); vc.setM(Batch.M(w[0], y + 2.85, w[1], 0.06, ang, 0)); vc.box(0, 0, 0, cw + 0.6, 0.08, len + 0.5, { color: roofC }); vc.setM(null);
        for (let k = -cw / 2 + 0.3; k < cw / 2; k += 0.9) BX(det, ca, cc + k, y + 2.92, len + 0.5, 0.04, 0.08, G.models.shade(roofC, 0.8)); // 浪板的折痕
        for (let k = 0; k < Math.floor(len / 2.2); k++) { BX(det, ca - len / 2 + 1.1 + k * 2.2, b0 + 0.58, y + 1.6, 1.0, 0.9, 0.04, 0x2a3440); BX(det, ca - len / 2 + 1.1 + k * 2.2, b1 - 0.58, y + 1.6, 1.0, 0.9, 0.04, 0x2a3440); } // 窗
      }
    }
    // 太陽能熱水器
    if (low && rnd2(46) < 0.3) { const a = a0 + A * 0.75, c = b1 - 1.6; if (inside(a, c, 1.2, 1.0)) { const w = RP(a, c); det.setM(Batch.M(w[0], y + 0.9, w[1], -0.6, ang + H2, 0)); det.box(0, 0, 0, 2.0, 0.08, 1.4, { color: 0x1a2a4a }); det.box(0, 0.05, 0, 1.9, 0.02, 1.3, { color: 0x3a5a8a }); det.setM(null); det.tube([w[0] - vx * 0.9, y + 1.45, w[1] - vz * 0.9], [w[0] + vx * 0.9, y + 1.45, w[1] + vz * 0.9], 0.2, 0.2, 6, { color: 0xe8e8e8, round: false }); } }
    // 冷氣室外機
    for (let k = 0; k < Math.floor(rnd2(47) * 3); k++) { const a = a0 + 1 + rnd2(48 + k) * (A - 2), c = b0 + 0.8; if (!inside(a, c, 0.5, 0.4)) continue; BX(det, a, c, y + 0.45, 0.9, 0.7, 0.38, 0xdadad6); BX(det, a, c + 0.2, y + 0.45, 0.5, 0.5, 0.02, 0x3a3a3c); }
    // 曬衣架
    if (low && rnd2(52) < 0.3) { const a = (a0 + a1) / 2, c = b1 - 1.0; if (inside(a, c, 1.6, 0.3)) { const pa = RP(a - 1.5, c), pb = RP(a + 1.5, c); for (const q of [pa, pb]) det.tube([q[0], y, q[1]], [q[0], y + 1.8, q[1]], 0.03, 0.03, 4, { color: 0x9a9ea4, round: false }); det.tube([pa[0], y + 1.75, pa[1]], [pb[0], y + 1.75, pb[1]], 0.01, 0.01, 3, { color: 0x6a6d72, round: false }); for (let k = 0; k < 5; k++) BX(det, a - 1.2 + k * 0.6, c, y + 1.4, 0.45, 0.6, 0.02, [0xffffff, 0x2a5fa8, 0xe74c3c, 0xf1c40f, 0x4fae6a][(k + b.i) % 5]); } }
    // 天線、小耳朵
    if (rnd2(53) < 0.3) { const w = RP(a0 + 1, b0 + 1); if (G2.pip(p, w[0], w[1])) { det.tube([w[0], y, w[1]], [w[0], y + 3.2, w[1]], 0.03, 0.02, 4, { color: 0x8a8a8a, round: false }); for (let k = 0; k < 3; k++) BX(det, a0 + 1, b0 + 1, y + 2.4 + k * 0.3, 0.05, 0.03, 1.1 - k * 0.25, 0x8a8a8a); } }
    if (rnd2(54) < 0.12) { const w = RP(a1 - 1, b1 - 1); if (G2.pip(p, w[0], w[1])) det.ell(w[0], y + 0.9, w[1], 0.45, 0.45, 0.2, { color: 0xe8e8e8, w: 10, h: 4 }); }
    // 盆栽沿著女兒牆
    if (low && rnd2(55) < 0.25) for (let k = 0; k < 3; k++) { const a = a0 + 0.8 + k * 0.9, c = b0 + 0.45; if (!inside(a, c, 0.2, 0.2)) continue; const w = RP(a, c); det.cyl(w[0], y + 0.2, w[1], 0.18, 0.14, 0.36, 5, { color: 0x9b5a34, caps: false }); det.ell(w[0], y + 0.55, w[1], 0.26, 0.24, 0.26, { color: [0x3f8a3a, 0x57a04a, 0x2f7a3a][k % 3], w: 5, h: 3 }); }
    // 大樓：機房、避雷針、紅色航空燈
    if (!low) {
      const ca = (a0 + a1) / 2, cc = (b0 + b1) / 2;
      if (inside(ca, cc, 2.2, 2.6)) { BX(vc, ca, cc, y + 1.6, 4.4, 3.2, 5.2, 0xc8c4bc); BX(vc, ca, cc, y + 3.3, 4.8, 0.2, 5.6, 0x9a968e); const w = RP(ca, cc); vc.cyl(w[0], y + 4.2, w[1], 1.0, 1.0, 1.6, 10, { color: 0xb8bcc2 }); det.tube([w[0], y + 5, w[1]], [w[0], y + 8, w[1]], 0.04, 0.015, 4, { color: 0x6a6d72, round: false }); }
      for (const q of [[a0 + 0.4, b0 + 0.4], [a1 - 0.4, b1 - 0.4]]) { const w = RP(q[0], q[1]); if (G2.pip(p, w[0], w[1])) GLOWB(w[0], y + 1.25, w[1], 0.22, 0.22, 0.22, 0xff2a1a); }
    }
  }
  /* 立面細節：冷氣機、鐵窗、遮雨棚 */
  function facadeBits(b, k, top, yb) {
    const p = b.p, n = p.length / 2, c = (k + 1) % n, f = frame(p[2 * k], p[2 * k + 1], p[2 * c], p[2 * c + 1]);
    const floors = Math.min(7, Math.floor((top - yb) / 3.3)), bays = Math.floor(f.L / 4);
    for (let fl = 0; fl < floors; fl++) for (let q = 0; q < bays; q++) {
      const r = hash(b.i * 31 + fl * 7 + q, 4), y = yb + fl * 3.3, u = q * 4 + 2;
      if (r < 0.22) { const pt = f.P(u + 1.1, 0.22); det.box(pt[0], y + 0.75, pt[1], 0.8, 0.55, 0.36, { color: 0xdadad6, ry: f.ry, back: false }); }
      else if (r < 0.36) { for (let s = -1.4; s <= 1.4; s += 0.7) { const pt = f.P(u + s, 0.6); det.box(pt[0], y + 1.9, pt[1], 0.04, 1.7, 0.04, { color: 0x4a4a4c, ry: f.ry, top: false, back: false }); } const a = f.P(u, 0.32), m = f.P(u, 0.6); for (const h of [1.05, 2.75]) det.box(a[0], y + h, a[1], 3.0, 0.05, 0.6, { color: 0x4a4a4c, ry: f.ry, bottom: true, back: false }); const r0 = f.P(u + 1.42, 0.615), r1 = f.P(u - 1.42, 0.615); det.quad([r1[0], y + 1.88, r1[1]], [r0[0], y + 1.88, r0[1]], [r0[0], y + 1.92, r0[1]], [r1[0], y + 1.92, r1[1]], [f.nx, 0, f.nz], Batch.UV01, Batch.rgb(0x4a4a4c)); } // 鐵窗：直桿在外側，上下有框，不會像懸在半空的桿子
      else if (r < 0.44) { const a = f.P(u, 0.45); det.box(a[0], y + 2.85, a[1], 3.0, 0.05, 0.9, { color: [0x2e7d5a, 0x2a5fa8, 0xd8d8d8, 0xa83a2a][q % 4], ry: f.ry, bottom: true, back: false }); }
    }
  }
  /* 沒有騎樓、一樓可以進去的房子：大樓是大廳（寬的話兩旁留鐵捲門），透天厝是客廳 */
  function plainRoom(b, pl, ax, az, bx, bz) {
    const f = frame(ax, az, bx, bz), L = f.L;
    if (pl.tower) {
      const w = Math.min(L, 7.5), u0 = (L - w) / 2;
      room(f, u0, u0 + w, 0, pl.D, 'lobby', (b.n >= 0 ? W.bname(b) : '大樓') + '大廳', b, false);
      for (const [a, c] of [[0, u0], [u0 + w, L]]) if (c - a > 0.3) { const A2 = f.P(a, 0.03), B2 = f.P(c, 0.03), n2 = [f.nx, 0, f.nz]; bl.pbr(SHOP.shutter, 0, 0); bl.quadUV([A2[0], 0.02, A2[1]], [B2[0], 0.02, B2[1]], [B2[0], 3.4, B2[1]], [A2[0], 3.4, A2[1]], n2, n2, n2, n2, rgb(0xffffff), [0.004, 0.004], [0.996, 0.004], [0.996, 0.996], [0.004, 0.996]); const c0 = f.P(a, 0), c1 = f.P(c, 0), c2 = f.P(c, -pl.D), c3 = f.P(a, -pl.D); W.addPoly([c0[0], c0[1], c3[0], c3[1], c2[0], c2[1], c1[0], c1[1]], 3.6, T); }
      const sc = signCell(W.bname(b) || ['國宅', '華廈', '大廈', '社區'][Math.floor(hash(b.i, 62) * 4)], false); if (sc) { T.signs.push(sc); const cpt = f.P(L / 2, 0.06); signQuad(cpt[0], 3.7, cpt[1], f.nx, f.nz, Math.min(5, w - 0.6), 0.6, sc); }
    } else room(f, 0, L, 0, pl.D, 'home', '民宅', b, false);
    if (hash(b.i, 63) < 0.5) { const nS = 1 + Math.floor(hash(b.i, 64) * 3); for (let q = 0; q < nS; q++) { const pt = f.P(0.7 + q * 0.95, 0.9); if (q * 0.95 > L - 1.4) break; T.parkScooters.push({ x: pt[0], z: pt[1], yaw: f.yaw }); } }
  }
  /* 沒有騎樓的店面：一樓貼店面或鐵捲門，有真的店家就掛招牌 */
  function storefrontPlain(b, k, ax, az, bx, bz, L) {
    W.sfSide.set(b.i, k); // 這面牆一樓是鐵捲門、店面：樓梯怪不會靠在這裡（beasts.js）
    const f = frame(ax, az, bx, bz), pois = poisNear(b, f, L), nU = Math.max(1, Math.round(L / 5)), uw = L / nU;
    for (let j = 0; j < nU; j++) {
      const poi = pois[j], u0 = j * uw, u1 = u0 + uw, slot = poi ? (TYPE_SLOT[roomType(poi)] || SHOP.grocery) : (hash(b.i, j) < 0.6 ? SHOP.shutter : SHOP.half);
      const A = f.P(u0, 0.03), B2 = f.P(u1, 0.03), n2 = [f.nx, 0, f.nz]; bl.pbr(slot, 0, 0);
      bl.quadUV([A[0], 0.02, A[1]], [B2[0], 0.02, B2[1]], [B2[0], 3.4, B2[1]], [A[0], 3.4, A[1]], n2, n2, n2, n2, rgb(0xffffff), [0.004, 0.004], [0.996, 0.004], [0.996, 0.996], [0.004, 0.996]);
      if (poi) W.shopStat.flat++;
      if (poi) { const cell = signCell(poi.name, false); if (cell) { T.signs.push(cell); const c = f.P((u0 + u1) / 2, 0.3); signQuad(c[0], 4.0, c[1], f.nx, f.nz, Math.min(uw - 0.4, 6), 1.0, cell); vc.box(c[0], 4.0, c[1], Math.min(uw - 0.4, 6) + 0.1, 1.1, 0.5, { color: 0x2a2a2c, ry: f.ry }); }
        if (slot !== SHOP.shutter) { const c = f.P((u0 + u1) / 2, 1.5); POOL(c[0], c[1], 3, 0.16, 0xffe6b8); } }
    }
  }
  function poisNear(b, f, L, A) { // 這段店面附近的真實店家，依位置排進每一間
    const out = [], cand = [];
    for (let i = Math.floor((b.bb[0] - 14) / 32); i <= Math.floor((b.bb[2] + 14) / 32); i++) for (let j = Math.floor((b.bb[1] - 14) / 32); j <= Math.floor((b.bb[3] + 14) / 32); j++) for (const q of W.poiGrid.get(key(i, j)) || []) {
      if (q.area || q.used || /^(bus|parking|station|school|park|temple|leisure)$/.test(q.c)) continue;
      const dx = q.x - (f.P(0, 0)[0]), dz = q.z - (f.P(0, 0)[1]), u = dx * f.tx + dz * f.tz, o = dx * f.nx + dz * f.nz;
      if (u < -1 || u > L + 1 || o > 16 || o < -30) continue; if (!G2.pip(b.p, q.x, q.z) && o < 0) continue;
      cand.push({ q, u });
    }
    cand.sort((a, c) => a.u - c.u);
    const nU = Math.max(1, Math.round(L / (A === undefined ? 5 : 4.8))), uw = L / nU;
    for (const c of cand) { let j = Math.max(0, Math.min(nU - 1, Math.floor(c.u / uw))); for (let t = 0; t < nU && out[j]; t++) j = (j + 1) % nU; if (!out[j]) { out[j] = c.q; c.q.used = T; } }
    return out;
  }
  /* 騎樓：柱子、天花板、地板，後面一間一間的店（有的可以進去） */
  function arcade(b, arc, gp) {
    const p = b.p, n = p.length / 2, k = arc.k, c = (k + 1) % n, f = frame(p[2 * k], p[2 * k + 1], p[2 * c], p[2 * c + 1]), A = arc.A, D = arc.D, L = f.L, wc = WALLC[b.fac];
    if (A > 0) {
      const a0 = f.P(0, 0), a1 = f.P(L, 0), a2 = f.P(L, -A), a3 = f.P(0, -A), bandP = [a0[0], a0[1], a1[0], a1[1], a2[0], a2[1], a3[0], a3[1]];
      quadFlat(gnd, bandP, 0.13, S.stone, 0xf0ece4, 3); W.addRaised(bandP, 0.13, T);
      vc.pbr(0, 0, 0); const cl = rgb(0xe6e2d8), q0 = [a0[0], 3.55, a0[1]], q1 = [a1[0], 3.55, a1[1]], q2 = [a2[0], 3.55, a2[1]], q3 = [a3[0], 3.55, a3[1]]; vc.quadN(q0, q3, q2, q1, DN, DN, DN, DN, cl); vc.quadN(q0, q1, q2, q3, UP, UP, UP, UP, cl);
      // 騎樓前緣的樑（2 樓的地板邊）
      const m = f.P(L / 2, -0.15); vc.box(m[0], 3.5, m[1], L, 0.25, 0.3, { color: G.models.shade(wc, 0.9), ry: f.ry });
    }
    const nU = Math.max(1, Math.round(L / 4.8)), uw = L / nU, pois = poisNear(b, f, L, A), busy = fr2(b), tower = b.h >= 20;
    for (let j = 0; j <= nU; j++) { if (A <= 0) break; const pt = f.P(Math.min(L - 0.35, Math.max(0.35, j * uw)), -0.35); if (W.roadPush(pt[0], pt[1], 0)) continue; /* 騎樓柱正中心落在別條巷子的車道上：不立 */ vc.box(pt[0], 1.8, pt[1], 0.55, 3.5, 0.55, { color: wc, ry: f.ry, top: false }); det.box(pt[0], 0.3, pt[1], 0.63, 0.36, 0.63, { color: G.models.shade(wc, 0.68), ry: f.ry }); W.addCollider(pt[0] - 0.3, pt[1] - 0.3, pt[0] + 0.3, pt[1] + 0.3, 3.5, true, T); }
    // 店鋪後牆（核心建築的正面）與店鋪之間的隔間
    const cp = b.cp; const bk0 = [cp[2 * c], cp[2 * c + 1]], bk1 = [cp[2 * k], cp[2 * k + 1]];
    wallQ(vc, cp[2 * k], cp[2 * k + 1], cp[2 * c], cp[2 * c + 1], 0, 3.5, 0, 0xeae6dc, 0, 4, 4);
    for (let j = 0; j < nU; j++) {
      const u0 = j * uw, u1 = u0 + uw, poi = pois[j]; let type = poi ? roomType(poi) : null, sub = subOf(poi);
      const lobby = !poi && tower && j === Math.floor(nU / 2) && uw >= 3.4;
      if (lobby) type = 'lobby';
      if (!type) { const r = hash(b.i * 13 + j, 7); type = busy ? (r < 0.08 ? 'closed' : r < 0.15 ? 'home' : GEN[Math.floor(hash(b.i, j + 40) * GEN.length)]) : (r < 0.3 ? 'home' : r < 0.4 ? 'closed' : GEN[Math.floor(hash(b.i, j + 40) * GEN.length)]); if (type === 'shop') sub = GEN_SUB[Math.floor(hash(b.i, j + 77) * GEN_SUB.length)]; }
      if (!poi && G.boutique && G.boutique.unit) { const t2 = G.boutique.unit(type, b, j, busy); if (t2) { type = t2; sub = null; } } // 商圈（車站、SOGO、夜市、中原）多開幾間服飾店：boutique.js 決定
      const gname = type === 'eatery' ? GEN_EAT[Math.floor(hash(b.i, j + 5) * GEN_EAT.length)] : type === 'breakfast' ? GEN_BF[Math.floor(hash(b.i, j + 5) * GEN_BF.length)] : type === 'drinks' ? GEN_DR[Math.floor(hash(b.i, j + 5) * GEN_DR.length)] : type === 'shop' && sub ? SUBNAME[sub] : type === 'clothes' && G.boutique && G.boutique.gname ? G.boutique.gname(b, j) : GENNAME[type]; /* 服飾店：女裝、男裝、潮牌…各有店名 */
      const name = poi ? poi.name : type === 'home' ? '民宅' : type === 'lobby' ? (b.n >= 0 ? W.bname(b) : '大樓') + '大廳' : gname ? (window.BRANDS && W.newArea(b) ? window.BRANDS.sub(gname) : gname) : ''; // 新的幾區：自己編的店名也不用真實品牌
      (b.ft.un || (b.ft.un = [])).push(type === 'closed' || uw < 2.8 ? 'closed' : type);
      if (type === 'closed' || uw < 2.8) { closedUnit(f, u0, u1, A, D, j); if (type !== 'home') W.shopStat.closed++; }
      else { room(f, u0, u1, A, D, type, name, b, !!poi, sub); if (type !== 'home' && type !== 'lobby') W.shopStat.room++; }
      if (poi || (type !== 'closed' && type !== 'home' && type !== 'lobby' && gname)) { const cell = signCell(name, false); if (cell) { T.signs.push(cell); const cc = f.P((u0 + u1) / 2, 0.32); vc.box(cc[0], 4.15, cc[1], uw - 0.3, 1.12, 0.55, { color: 0x2a2a2c, ry: f.ry }); signQuad(cc[0] + f.nx * 0.28, 4.15, cc[1] + f.nz * 0.28, f.nx, f.nz, uw - 0.4, 1.02, cell); } }
      if (poi && /hotel|clinic|bar|netcafe|beauty|lottery/.test(poi.c) && b.h > 10) { const cell = signCell(poi.name.slice(0, 6), true); if (cell) { T.signs.push(cell); const cc = f.P(u0 + 0.5, 0.85); for (const s of [1, -1]) signQuad(cc[0], 7.8, cc[1], f.tx * s, f.tz * s, 0.9, Math.min(3.4, b.h - 6.5), cell); } }
      if (type !== 'closed' && A > 0) { const cc = f.P((u0 + u1) / 2, -A / 2); GLOWB(cc[0], 3.48, cc[1], 1.3, 0.05, 0.16, 0xfff3d8, f.ry); }
      if (A > 0 && hash(b.i * 7 + j, 33) < (busy ? 0.55 : 0.3)) { // 騎樓前停機車
        const nS = 1 + Math.floor(hash(b.i, j + 90) * 4); for (let q = 0; q < nS; q++) { const pt = f.P(u0 + 0.6 + q * 0.95, 0.9); if (q * 0.95 > uw - 1) break; T.parkScooters.push({ x: pt[0], z: pt[1], yaw: f.yaw }); }
      }
    }
  }
  function fr2(b) { return Math.hypot(b.cx, b.cz) < 1800 || W.density(Math.floor(b.cx / 32), Math.floor(b.cz / 32)) >= 6; }
  function closedUnit(f, u0, u1, A, D, j) {
    const a = f.P(u0, -A), b2 = f.P(u1, -A), n2 = [f.nx, 0, f.nz], slot = SHOP.shutter; void j; // 一律拉到底：上面有一扇可以撬開的小門（lootdoor.js）
    bl.pbr(slot, 0, 0); bl.quadUV([a[0], 0.13, a[1]], [b2[0], 0.13, b2[1]], [b2[0], 3.5, b2[1]], [a[0], 3.5, a[1]], n2, n2, n2, n2, rgb(0xffffff), [0.004, 0.004], [0.996, 0.004], [0.996, 0.996], [0.004, 0.996]);
    const c0 = f.P(u0, -A), c1 = f.P(u1, -A), c2 = f.P(u1, -A - D), c3 = f.P(u0, -A - D); W.addPoly([c0[0], c0[1], c3[0], c3[1], c2[0], c2[1], c1[0], c1[1]], 3.6, T);
  }
  /* 可以走進去的店（或民宅客廳）：從舊版城市搬來，改成任意方向 */
  function room(f, u0, u1, A, D, type, nm, b, real, sub) {
    const i0 = -A, ib = -A - D, uc = (u0 + u1) / 2, home = type === 'home', ry = f.ry, rnd = (s) => hash(Math.round(u0 * 10) + b.i * 7, s);
    const temple = type === 'temple', wall = home ? 0xe8e2d2 : temple ? 0xa83a26 : [0xf2efe6, 0xe6ecef, 0xf3e9d8, 0xdfe6dc][Math.floor(rnd(1) * 4)];
    const RB = (ua, oa, ub, ob, y, hh, color, opt, bt) => { const c = f.P((ua + ub) / 2, (oa + ob) / 2); (bt || det).box(c[0], y, c[1], Math.abs(ub - ua), hh, Math.abs(ob - oa), Object.assign({ color, ry }, opt)); };
    const RC = (ua, oa, ub, ob, hh) => { const a = f.P(ua, oa), c = f.P(ub, oa), d = f.P(ub, ob), e = f.P(ua, ob); W.addPoly([a[0], a[1], e[0], e[1], d[0], d[1], c[0], c[1]], hh, T); };
    const SOLID = (ua, oa, ub, ob, hh, color, opt) => { RB(ua, oa, ub, ob, 0.14 + hh / 2, hh, color, opt); RC(ua, oa, ub, ob, hh + 0.1); };
    const CYL = (u, o, y, r0, r1, hh, color) => { const g = f.P(u, o); det.cyl(g[0], y, g[1], r0, r1, hh, 8, { color }); };
    const fl0 = f.P(u0, ib), fl1 = f.P(u1, ib), fl2 = f.P(u1, i0), fl3 = f.P(u0, i0), floorP = [fl0[0], fl0[1], fl1[0], fl1[1], fl2[0], fl2[1], fl3[0], fl3[1]];
    quadFlat(gnd, floorP, 0.13, type === 'lobby' || temple ? S.stone : S.concrete, home ? 0xb08a5a : type === 'lobby' ? 0xf2eee6 : temple ? 0xc9bfae : [0xd8d4cc, 0xc9ccd0, 0xbfb8a8, 0xe0d8c8][Math.floor(rnd(2) * 4)], 2); W.addRaised(floorP, 0.13, T);
    RB(u0, ib, u1, i0, 3.42, 0.04, 0xf4f2ec, { top: false, sides: false, bottom: true });
    // 兩邊的隔間牆：只畫朝屋裡的那一面和前緣。整塊方塊的外側面會跟房子的外牆疊在一起（歪的房子還會凸出去），外牆就破一塊
    { const wc2 = rgb(wall), U = [f.tx, 0, f.tz], V = [-f.tx, 0, -f.tz], N = [f.nx, 0, f.nz], y0 = 0.12, y1 = 3.62, q4 = (a, c, nn) => det.quadN([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], nn, nn, nn, nn, wc2);
      q4(f.P(u0 + 0.1, i0), f.P(u0 + 0.1, ib), U); q4(f.P(u1 - 0.1, ib), f.P(u1 - 0.1, i0), V); q4(f.P(u0, i0), f.P(u0 + 0.1, i0), N); q4(f.P(u1 - 0.1, i0), f.P(u1, i0), N); }
    RC(u0 - 0.08, ib, u0 + 0.1, i0, 3.4); RC(u1 - 0.1, ib, u1 + 0.08, i0, 3.4);
    RB(u0 + 0.1, ib, u1 - 0.1, ib + 0.04, 1.77, 3.3, wall, { top: false }); RC(u0, ib - 0.1, u1, ib + 0.04, 3.4); // 後牆：屋子後面是實心的，從裡面看不到外面、外面也看不到裡面
    { const g = f.P(uc, ib + D / 2); GLOWB(g[0], 3.36, g[1], 1.4, 0.04, 0.2, 0xfff6e0, ry); }
    const dw = 0.8, fc = home ? 0x9a948a : 0x3a3d42;
    if (temple) { for (const q of [[u0 + 0.1, sub.d0], [sub.d1, u1 - 0.1]]) RB(q[0], i0 - 0.28, q[1], i0 - 0.02, 1.77, 3.3, 0xa83a26, { top: false }); RB(sub.d0, i0 - 0.28, sub.d1, i0 - 0.02, 3.26, 0.32, 0x6a2a1a, { bottom: true }); } // 正殿：裡面看到的前牆與門楣
    else for (const q of [[u0 + 0.1, uc - dw], [uc + dw, u1 - 0.1]]) {
      RC(q[0], i0 - 0.12, q[1], i0 + 0.06, 3.4);
      RB(q[0], i0 - 0.1, q[1], i0 + 0.04, home ? 0.64 : 0.39, home ? 1.0 : 0.5, home ? 0xd8d2c4 : 0x55585e);
      RB(q[0], i0 - 0.05, q[1], i0 - 0.01, home ? 1.84 : 1.59, home ? 1.4 : 1.9, 0xffffff, { top: false }, gls);
      if (home) RB(q[0], i0 - 0.1, q[1], i0 + 0.04, 3.08, 1.08, 0xd8d2c4, { bottom: true });
      RB(q[0], i0 - 0.08, q[0] + 0.07, i0 + 0.02, 1.59, 2.9, fc, { top: false }); RB(q[1] - 0.07, i0 - 0.08, q[1], i0 + 0.02, 1.59, 2.9, fc, { top: false });
    }
    if (temple) { /* 前面已經畫好 */ } else if (!home) RB(u0 + 0.1, i0 - 0.1, u1 - 0.1, i0 + 0.04, 3.08, 1.08, 0x2c2e33, { bottom: true }); else RB(uc - dw, i0 - 0.1, uc + dw, i0 + 0.04, 2.98, 1.28, 0xd8d2c4, { bottom: true }); // 上緣做到 3.62：跟二樓外牆（3.6）接起來，不會露出一條縫
    /* ===== 室內擺設：每種店都有自己的設備、商品、牆上的東西，不會空空的。
       擺設很多，所以玩家走到附近才真的擺出來（W.update 管理），走遠就收掉；建區塊時只先算店員站哪裡 ===== */
    const furnish = (det, glow, gls, coll) => {
    const RB = (ua, oa, ub, ob, y, hh, color, opt, bt) => { const c = f.P((ua + ub) / 2, (oa + ob) / 2); (bt || det).box(c[0], y, c[1], Math.abs(ub - ua), hh, Math.abs(ob - oa), Object.assign({ color, ry }, opt)); };
    const RC = (ua, oa, ub, ob, hh) => { if (!coll) return; const a = f.P(ua, oa), c = f.P(ub, oa), d = f.P(ub, ob), e = f.P(ua, ob); W.addPoly([a[0], a[1], e[0], e[1], d[0], d[1], c[0], c[1]], hh, coll); };
    const SOLID = (ua, oa, ub, ob, hh, color, opt) => { RB(ua, oa, ub, ob, 0.14 + hh / 2, hh, color, opt); RC(ua, oa, ub, ob, hh + 0.1); };
    const CYL = (u, o, y, r0, r1, hh, color) => { const g = f.P(u, o); det.cyl(g[0], y, g[1], r0, r1, hh, 8, { color }); };
    const R3 = s => rnd(s), pick = (arr, s) => arr[Math.floor(rnd(s) * arr.length) % arr.length];
    const COLS = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0xffffff, 0x9b59b6, 0x1abc9c, 0xd35400, 0x34495e];
    const pk = s => COLS[Math.floor(rnd(s) * COLS.length) % COLS.length];
    const W2 = u1 - u0, cc = [0x8a5a34, 0xc9ccd0, 0x6a4a2a, 0xe8e2d2][Math.floor(rnd(3) * 4)];
    // 商品：在一段架子上排一排小盒子（顏色、高度隨機）
    const goodsU = (ua, ub, o, y, s, dep) => { for (let u = ua + 0.06, k = 0; u < ub - 0.12; k++) { const w = 0.1 + rnd(s + k) * 0.14, h = 0.12 + rnd(s + k + 50) * 0.2; RB(u, o - (dep || 0.15), Math.min(ub - 0.04, u + w), o + (dep || 0.15), y + h / 2, h, pk(s + k * 3)); u += w + 0.025; } };
    const goodsO = (u, oa, ob, y, s, dep) => { for (let o = oa + 0.06, k = 0; o < ob - 0.12; k++) { const w = 0.1 + rnd(s + k) * 0.14, h = 0.12 + rnd(s + k + 50) * 0.2; RB(u - (dep || 0.15), o, u + (dep || 0.15), Math.min(ob - 0.04, o + w), y + h / 2, h, pk(s + k * 3)); o += w + 0.025; } };
    // 靠側牆的貨架（沿 o 方向），side=+1 表示架子從 uw 往 +u 長
    const shelfO = (uw, side, oa, ob, s, levels, col) => {
      const ua = side > 0 ? uw : uw - 0.45, ub = side > 0 ? uw + 0.45 : uw, um = (ua + ub) / 2; RC(ua, oa, ub, ob, 1.9);
      RB(side > 0 ? ua : ub - 0.04, oa, side > 0 ? ua + 0.04 : ub, ob, 1.04, 1.8, col || 0xd8d2c4, null, det);           // 背板
      for (const o of [oa, ob - 0.04]) RB(ua, o, ub, o + 0.04, 1.04, 1.8, col || 0xd8d2c4);                              // 側板
      (levels || [0.2, 0.62, 1.04, 1.46]).forEach((y, i) => { RB(ua, oa, ub, ob, y + 0.14, 0.03, 0xb8b2a4); goodsO(um, oa, ob, y + 0.16, s + i * 17, 0.17); });
    };
    // 靠後牆的貨架（沿 u 方向）
    const shelfU = (ua, ub, ob, s, levels, col) => {
      const oa = ob - 0.45, om = (oa + ob) / 2; RC(ua, oa, ub, ob, 1.9);
      RB(ua, ob - 0.04, ub, ob, 1.04, 1.8, col || 0xd8d2c4);
      (levels || [0.2, 0.62, 1.04, 1.46]).forEach((y, i) => { RB(ua, oa, ub, ob, y + 0.14, 0.03, 0xb8b2a4); goodsU(ua, ub, om, y + 0.16, s + i * 13, 0.17); });
    };
    // 冰箱（玻璃門、裡面發光、一排排飲料）靠後牆
    const fridge = (ua, ub, s) => {
      const oa = ib + 0.05, ob = ib + 0.75; SOLID(ua, oa, ub, ob, 2.0, 0xe8e8e8);
      RB(ua + 0.05, ob, ub - 0.05, ob + 0.02, 1.12, 1.7, 0xeaf6ff, null, glow);
      for (let y = 0.45; y < 1.9; y += 0.38) for (let u = ua + 0.12, k = 0; u < ub - 0.1; u += 0.13, k++) CYL(u, ob + 0.05, y + 0.12, 0.045, 0.045, 0.24, pk(s + k + Math.round(y * 10)));
      for (let u = ua + (ub - ua) / 3; u < ub - 0.1; u += (ub - ua) / 3) RB(u - 0.015, ob + 0.03, u + 0.015, ob + 0.06, 1.12, 1.75, 0x9a9ea4);
    };
    const table = (u, o, w, d, col, chairs, chairCol) => { SOLID(u - w / 2, o - d / 2, u + w / 2, o + d / 2, 0.74, col); if (chairs && !coll) for (const s of [-1, 1]) { const sp = f.P(u + s * (w / 2 + 0.32), o), tp = f.P(u, o); T.seats.push({ x: sp[0], z: sp[1], yaw: Math.atan2(tp[0] - sp[0], tp[1] - sp[1]), tx: tp[0], tz: tp[1], tyRel: 0.75, tile: T }); } if (chairs) for (const s of [-1, 1]) { CYL(u + s * (w / 2 + 0.32), o, 0.37, 0.18, 0.16, 0.46, chairCol || 0xc0392b); } };
    const bowlSet = (u, o) => { CYL(u - 0.15, o, 0.92, 0.1, 0.06, 0.08, 0xf2f2ee); CYL(u + 0.12, o - 0.08, 0.95, 0.035, 0.035, 0.14, 0xb3122a); CYL(u + 0.18, o + 0.04, 0.95, 0.035, 0.035, 0.14, 0x3a2a1a); RB(u + 0.02, o + 0.1, u + 0.12, o + 0.2, 0.92, 0.08, 0xd8c8a8); };
    const poster = (side, o, y, w, h, col) => { const uu = side < 0 ? u0 + 0.105 : u1 - 0.105; RB(uu - 0.01, o - w / 2, uu + 0.01, o + w / 2, y, h, col); };
    const backPanel = (ua, ub, y, h, col, lit) => RB(ua, ib + 0.02, ub, ib + 0.06, y, h, col, null, lit ? glow : det);
    const ceilFan = (u, o) => { CYL(u, o, 3.25, 0.03, 0.03, 0.3, 0x6a6d72); CYL(u, o, 3.08, 0.12, 0.12, 0.1, 0xe0ddd4); for (let k = 0; k < 3; k++) { const a = k * 2.094 + rnd(9); const p = f.P(u + Math.cos(a) * 0.45, o + Math.sin(a) * 0.45); det.box(p[0], 3.07, p[1], 0.75, 0.02, 0.13, { color: 0xd8d4c8, ry: ry + a }); } };
    const counterAt = (ua, ub, o, col, reg) => { SOLID(ua, o - 0.3, ub, o + 0.3, 0.95, col || cc); RB(ua - 0.02, o - 0.32, ub + 0.02, o + 0.32, 1.11, 0.04, 0xe0ddd4); if (reg) { RB(ub - 0.55, o - 0.15, ub - 0.2, o + 0.15, 1.2, 0.14, 0x2a2a2c); RB(ub - 0.5, o - 0.05, ub - 0.25, o + 0.08, 1.38, 0.22, 0x1a1a1c); RB(ub - 0.48, o + 0.02, ub - 0.27, o + 0.06, 1.4, 0.16, 0x6ab0ff, null, glow); } };
    // 每家店都有：腰牆磁磚、踢腳板、兩支日光燈、門口踏墊、滅火器、垃圾桶、牆上時鐘
    if (!home && type !== 'temple') {
      const tc = [0xd8dcd8, 0xe6dcc8, 0xc8d4dc, 0xe8d0c0][Math.floor(rnd(4) * 4)];
      RB(u0 + 0.1, ib + 0.05, u0 + 0.125, i0 - 0.15, 0.62, 0.96, tc); RB(u1 - 0.125, ib + 0.05, u1 - 0.1, i0 - 0.15, 0.62, 0.96, tc); RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.05, 0.62, 0.96, tc);
      for (const o of [ib + D * 0.3, ib + D * 0.72]) RB(uc - 0.62, o - 0.05, uc + 0.62, o + 0.05, 3.33, 0.05, 0xfffaf0, null, glow);
      RB(uc - 0.55, i0 - 0.75, uc + 0.55, i0 - 0.2, 0.145, 0.01, 0x7a2a2a);
      CYL(u1 - 0.3, i0 - 0.35, 0.42, 0.09, 0.09, 0.56, 0xd02a1a); CYL(u1 - 0.3, i0 - 0.35, 0.75, 0.03, 0.03, 0.1, 0x1a1a1a);
      CYL(u0 + 0.32, i0 - 0.4, 0.38, 0.17, 0.15, 0.5, 0x5a6a5a);
      { const c = f.P(uc + W2 * 0.3, ib + 0.04); det.box(c[0], 2.75, c[1], 0.34, 0.34, 0.04, { color: 0xf8f8f4, ry }); det.box(c[0], 2.75, c[1], 0.38, 0.38, 0.03, { color: 0x2a2a2c, ry }); }
    }
    let kp = [uc, ib + 0.75], kf = 0;
    const T2 = type, nmS = nm || '';
    if (T2 === 'cvs') { // 便利商店：品牌色帶、冰箱牆、三排貨架、櫃台＋咖啡機、雜誌架
      const brand = /日日超商/.test(nmS) ? [0x6a3f8f, 0xffb52e] : /小燈泡/.test(nmS) ? [0x14878c, 0xffdf7a] : /巷口/.test(nmS) ? [0xa8412f, 0xf3e9d2] : /夜貓子/.test(nmS) ? [0x22305c, 0xff9db5] : /全家|FamilyMart/i.test(nmS) ? [0x1e8f4e, 0x1e6fb8] : /萊爾富|Hi-Life/i.test(nmS) ? [0xc0392b, 0x1e6fb8] : /OK/i.test(nmS) ? [0xe67e22, 0xc0392b] : [0xe67e22, 0x1e8f4e];
      RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.06, 2.85, 0.18, brand[0]); RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.06, 2.65, 0.14, brand[1]);
      fridge(u0 + 0.15, u1 - 0.15, 3);
      counterAt(u0 + 0.15, uc + 0.2, i0 - 1.2, 0xf2f2ee, true); RB(u0 + 0.3, i0 - 1.3, u0 + 0.75, i0 - 1.0, 1.32, 0.42, 0x2a2a2c); RB(u0 + 0.36, i0 - 1.32, u0 + 0.7, i0 - 1.27, 1.26, 0.12, 0xe67e22, null, glow); // 咖啡機
      kp = [u0 + 0.9, i0 - 0.6]; kf = 0;
      for (const o of [ib + 1.5, ib + 2.6, ib + 3.7]) if (o < i0 - 2.0) { const ua = uc - 0.2, ub = u1 - 0.5; RC(ua, o - 0.3, ub, o + 0.3, 1.5); RB(ua, o - 0.3, ub, o + 0.3, 0.8, 1.3, 0xeeeeea); for (const s of [-1, 1]) [0.35, 0.75, 1.15].forEach((y, i) => goodsU(ua, ub, o + s * 0.38, y, 40 + i * 7 + (s > 0 ? 3 : 0), 0.08)); }
      shelfO(u1 - 0.1, -1, i0 - 1.8, i0 - 0.6, 77, [0.2, 0.6, 1.0]);
    } else if (T2 === 'grocery' || T2 === 'pharmacy' || T2 === 'shop' && /^(shop|books|hardware|optician)?$/.test(sub || '')) {
      const col = T2 === 'pharmacy' ? 0xf4f6f6 : sub === 'books' ? 0x8a6a4a : sub === 'hardware' ? 0x7a7f86 : 0xd8d2c4;
      counterAt(uc - 1.1, uc + 1.1, ib + 1.55, T2 === 'pharmacy' ? 0xf2f2ee : cc, true); kp = [uc, ib + 0.8];
      shelfU(u0 + 0.15, u1 - 0.15, ib + 0.5, 11, [0.3, 0.75, 1.2, 1.65], col);
      shelfO(u0 + 0.1, 1, ib + 2.3, i0 - 0.9, 21, null, col); shelfO(u1 - 0.1, -1, ib + 2.3, i0 - 0.9, 31, null, col);
      if (W2 > 4.4) { const ua = uc - 0.35, ub = uc + 0.35, oa = ib + 2.9, ob = i0 - 1.6; if (ob - oa > 1) { RC(ua, oa, ub, ob, 1.4); RB(ua, oa, ub, ob, 0.7, 1.12, col); for (const s of [-1, 1]) [0.35, 0.8].forEach((y, i) => goodsO(uc + s * 0.4, oa, ob, y, 51 + i * 9 + s, 0.07)); } }
      if (T2 === 'pharmacy') { backPanel(uc - 0.45, uc + 0.45, 2.55, 0.8, 0x1e8f4e, true); RB(u1 - 0.7, i0 - 1.6, u1 - 0.3, i0 - 1.2, 0.2, 0.08, 0x8a8f96); CYL(u1 - 0.5, i0 - 1.4, 0.75, 0.03, 0.03, 1.1, 0x8a8f96); } // 綠十字燈箱、體重計
      if (sub === 'optician') for (let k = 0; k < 6; k++) RB(u0 + 0.16, ib + 2.5 + k * 0.4, u0 + 0.2, ib + 2.8 + k * 0.4, 1.5, 0.08, 0x1a1a1c);
    } else if (T2 === 'eatery' || T2 === 'breakfast') { // 小吃店、早餐店：廚房／煎台、菜單板、冰箱、桌椅、桌上的碗筷調味料、吊扇、電視
      const bf = T2 === 'breakfast';
      if (bf) { // 早餐店的煎台在門口
        SOLID(u0 + 0.2, i0 - 1.25, uc - 0.1, i0 - 0.65, 0.9, 0xc9ccd0); RB(u0 + 0.25, i0 - 1.2, uc - 0.15, i0 - 0.7, 1.06, 0.02, 0x2a2a2c); for (let k = 0; k < 3; k++) RB(u0 + 0.4 + k * 0.35, i0 - 1.05, u0 + 0.62 + k * 0.35, i0 - 0.85, 1.09, 0.03, 0xe8c070);
        RB(uc + 0.1, i0 - 1.2, u1 - 0.3, i0 - 0.7, 1.0, 0.1, 0xf4ecd8); kp = [u0 + 1.0, i0 - 1.7];
      } else {
        SOLID(u0 + 0.15, ib + 0.15, u1 - 0.15, ib + 0.75, 0.9, 0xb8bcc2); RB(u0 + 0.15, ib + 0.12, u1 - 0.15, ib + 0.78, 1.06, 0.03, 0x9a9ea4);
        for (let q = 0; q < Math.floor(W2 / 1.2); q++) { CYL(u0 + 0.6 + q * 1.1, ib + 0.45, 1.2, 0.24, 0.22, 0.3, 0x8a8f96); if (q % 2) CYL(u0 + 0.6 + q * 1.1, ib + 0.45, 1.42, 0.25, 0.25, 0.14, 0xd8c8a8); } // 湯鍋、蒸籠
        RB(u0 + 0.3, ib + 0.05, u1 - 0.3, ib + 0.1, 1.9, 0.55, 0xa8a8a8); // 抽油煙罩
        kp = [uc, ib + 1.15];
      }
      backPanel(u0 + 0.4, u1 - 0.4, 2.55, 0.55, 0xffdf9a, true); for (let k = 0; k < 6; k++) backPanel(u0 + 0.55 + k * (W2 - 1.1) / 6, u0 + 0.75 + k * (W2 - 1.1) / 6, 2.55, 0.28, 0xb3122a);
      fridge(u1 - 0.95, u1 - 0.15, 5);
      const tW = 0.95; let n = 0;
      for (const to of [ib + 2.3, ib + 3.6, ib + 4.9]) if (to < i0 - (bf ? 1.9 : 1.0)) for (const tu of W2 > 4.2 ? [u0 + 1.15, u1 - 1.15] : [uc]) { table(tu, to, tW, 0.7, 0xe0d0b0, true, n % 2 ? 0x2a6fd0 : 0xc0392b); bowlSet(tu, to); n++; }
      ceilFan(uc, ib + D * 0.5); poster(-1, ib + 2.2, 2.2, 0.6, 0.8, 0xc0392b); poster(-1, ib + 3.2, 2.2, 0.6, 0.8, 0xf1c40f);
      { const p = f.P(u1 - 0.35, i0 - 1.2); det.box(p[0], 2.75, p[1], 0.06, 0.45, 0.75, { color: 0x111111, ry }); }                // 電視
    } else if (T2 === 'drinks') { // 手搖飲：前面點餐台、後面茶桶、封口機、杯子
      SOLID(u0 + 0.15, i0 - 1.25, u1 - 0.15, i0 - 0.7, 1.0, 0xe2a23a); RB(u0 + 0.15, i0 - 1.27, u1 - 0.15, i0 - 0.68, 1.16, 0.03, 0xf4f0e6);
      for (let k = 0; k < 3; k++) { RB(u0 + 0.35 + k * 0.5, i0 - 1.15, u0 + 0.7 + k * 0.5, i0 - 0.8, 1.35, 0.35, 0xc8ccd0); }   // 封口機
      for (let k = 0; k < 5; k++) CYL(u1 - 0.4 - k * 0.12, i0 - 0.95, 1.3 + k * 0.04, 0.045, 0.04, 0.12 + k * 0.08, 0xf4f4f0); // 杯子堆
      SOLID(u0 + 0.15, ib + 0.1, u1 - 0.15, ib + 0.7, 0.9, 0xc9ccd0); for (let k = 0; k < Math.floor(W2 / 0.6); k++) CYL(u0 + 0.45 + k * 0.55, ib + 0.4, 1.25, 0.22, 0.22, 0.6, k % 2 ? 0xc0c4ca : 0xb8b0a0); // 茶桶
      backPanel(u0 + 0.3, u1 - 0.3, 2.45, 0.85, 0xfff3d8, true); for (let k = 0; k < 8; k++) backPanel(u0 + 0.45 + (k % 4) * (W2 - 0.9) / 4, u0 + 0.75 + (k % 4) * (W2 - 0.9) / 4, 2.6 - Math.floor(k / 4) * 0.3, 0.06, 0x8a5a34);
      fridge(uc - 0.4, uc + 0.4, 9);
      kp = [uc, i0 - 1.8];
    } else if (T2 === 'clothes') { // 服飾：吊衣桿、模特兒、折好的衣服、全身鏡、試衣間
      if (G.boutique) kp = G.boutique.furnish({ f, u0, u1, ib, i0, uc, D, ry, det, glow, gls, coll, rnd }) || kp; else { // 細緻的擺設在 boutique.js（衣架、模特兒、試衣間、立鏡、鞋牆、帽子桌）
      counterAt(uc - 0.8, uc + 0.8, ib + 1.0, 0xf2f2ee, true); kp = [uc, ib + 0.45];
      for (const su of [u0 + 0.45, u1 - 0.45]) { RB(su - 0.03, ib + 2.0, su + 0.03, i0 - 0.9, 1.7, 0.05, 0x8a8f96); let q2 = 0; for (let q = ib + 2.2; q < i0 - 1.0; q += 0.3) RB(su - 0.24, q, su + 0.24, q + 0.07, 1.25, 0.82, [0xd94f4f, 0x4f7fd9, 0xe8e8e8, 0x33363b, 0xe6b422, 0x4fae6a, 0x9b59b6, 0xf5c6d0][(q2++ + j8(b)) % 8], { bottom: true }); RC(su - 0.25, ib + 2.0, su + 0.25, i0 - 0.9, 1.8); }
      for (const mu of [uc - 0.5, uc + 0.5]) { const o = i0 - 1.3; CYL(mu, o, 0.2, 0.18, 0.18, 0.08, 0x2a2a2c); CYL(mu, o, 0.62, 0.025, 0.025, 0.8, 0x8a8f96); CYL(mu, o, 1.25, 0.17, 0.2, 0.55, pk(61 + mu * 7)); CYL(mu, o, 1.65, 0.07, 0.09, 0.2, 0xe8d8c8); CYL(mu, o, 1.85, 0.1, 0.1, 0.2, 0xe8d8c8); RC(mu - 0.2, o - 0.2, mu + 0.2, o + 0.2, 1.9); }
      for (let k = 0; k < 4; k++) RB(uc - 0.6, ib + 1.7 + k * 0.001, uc + 0.6, ib + 1.95, 0.98 + k * 0.06, 0.05, pk(71 + k));
      RB(u1 - 0.14, ib + 0.3, u1 - 0.11, ib + 0.9, 1.1, 1.7, 0xdfeaf2, null, gls); // 鏡子
      }
    } else if (T2 === 'scooter') { // 機車行：店裡停兩台機車、工具牆、輪胎堆、機油、工作台、打氣機
      SOLID(u0 + 0.15, ib + 0.15, u0 + 0.75, ib + 2.2, 0.95, 0x6a6d72); for (let k = 0; k < 8; k++) RB(u0 + 0.18, ib + 0.3 + k * 0.24, u0 + 0.2, ib + 0.4 + k * 0.24, 1.6, 0.3, pk(81 + k)); // 工作台＋工具
      RB(u0 + 0.1, ib + 0.1, u0 + 0.13, ib + 2.3, 1.9, 1.0, 0x3a3835);
      for (let q = 0; q < 5; q++) CYL(u1 - 0.55, ib + 0.6 + (q % 2) * 0.05, 0.25 + q * 0.18, 0.3, 0.3, 0.16, 0x111113);
      for (let k = 0; k < 6; k++) CYL(u1 - 0.3 - (k % 3) * 0.16, ib + 1.5 + Math.floor(k / 3) * 0.16, 0.3, 0.06, 0.06, 0.24, [0xf1c40f, 0xc0392b, 0x2980b9][k % 3]);
      for (const [mu, mo, c] of [[uc - 0.4, ib + 3.0, pk(91)], [uc + 0.6, ib + 4.3, pk(92)]]) if (mo < i0 - 1.0) { // 機車
        const fw = f.P(mu, mo + 0.62), bw = f.P(mu, mo - 0.62); for (const w of [fw, bw]) det.box(w[0], 0.42, w[1], 0.1, 0.54, 0.54, { color: 0x111113, ry });
        RB(mu - 0.2, mo - 0.7, mu + 0.2, mo + 0.5, 0.7, 0.35, c); RB(mu - 0.18, mo - 0.6, mu + 0.18, mo + 0.05, 0.95, 0.12, 0x1a1a1c); RB(mu - 0.22, mo + 0.45, mu + 0.22, mo + 0.7, 1.05, 0.5, c); RC(mu - 0.3, mo - 0.9, mu + 0.3, mo + 0.9, 1.1);
      }
      counterAt(uc - 0.4, uc + 0.8, i0 - 1.4, cc, false); kp = [uc + 0.2, i0 - 2.0];
      CYL(u1 - 0.4, i0 - 0.6, 0.5, 0.2, 0.2, 0.7, 0xc0392b);
    } else if (T2 === 'hotel') { // 旅館大廳：櫃台、鑰匙牆、沙發、茶几、盆栽、樓梯口
      SOLID(uc - 1.3, ib + 1.0, uc + 1.3, ib + 1.55, 1.05, 0x5a3a24); RB(uc - 1.32, ib + 0.98, uc + 1.32, ib + 1.57, 1.22, 0.04, 0x3a2414);
      backPanel(uc - 1.0, uc + 1.0, 1.9, 0.8, 0x6a4a2a); for (let k = 0; k < 12; k++) backPanel(uc - 0.9 + (k % 6) * 0.32, uc - 0.8 + (k % 6) * 0.32, 1.75 + Math.floor(k / 6) * 0.3, 0.12, 0xd4af37);
      SOLID(u0 + 0.15, i0 - 2.4, u0 + 0.85, i0 - 0.9, 0.45, 0x2f4f6a); RB(u0 + 0.15, i0 - 2.4, u0 + 0.35, i0 - 0.9, 0.75, 0.6, 0x2f4f6a); SOLID(u0 + 1.05, i0 - 2.0, u0 + 1.6, i0 - 1.3, 0.42, 0x6a4a2a);
      CYL(u1 - 0.4, i0 - 0.9, 0.35, 0.2, 0.16, 0.45, 0x8a5a34); CYL(u1 - 0.4, i0 - 0.9, 0.95, 0.35, 0.1, 0.8, 0x2e7d32);
      RB(u1 - 0.9, ib + 0.1, u1 - 0.15, ib + 0.7, 1.6, 3.0, 0x4a3a2a); kp = [uc, ib + 0.55];
    } else if (T2 === 'lottery') { // 彩券行：頭獎看板、刮刮樂牆、投注機、讓人研究號碼的桌子
      counterAt(uc - 1.0, uc + 1.0, ib + 1.3, 0xc0392b, true); kp = [uc, ib + 0.65];
      backPanel(u0 + 0.2, u1 - 0.2, 2.3, 0.9, 0x1a1a1c); backPanel(u0 + 0.4, u1 - 0.4, 2.3, 0.7, 0xffd34d, true);
      for (let k = 0; k < 18; k++) RB(u0 + 0.105, ib + 1.9 + (k % 6) * 0.32, u0 + 0.12, ib + 2.15 + (k % 6) * 0.32, 1.2 + Math.floor(k / 6) * 0.35, 0.28, pk(101 + k));
      table(uc + 0.4, i0 - 1.8, 1.1, 0.6, 0xe8e2d2, true, 0x2a6fd0); RB(uc + 0.1, i0 - 1.9, uc + 0.3, i0 - 1.7, 0.92, 0.01, 0xffffff);
    } else if (T2 === 'netcafe') { // 網咖：一排排電腦、電競椅、櫃台的零食架、冰箱、霓虹燈條
      counterAt(uc - 0.9, uc + 0.9, i0 - 1.2, 0x1a1a1c, true); kp = [uc, i0 - 1.75]; RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.05, 2.9, 0.05, 0xb84dff, null, glow);
      for (const su of [u0 + 0.5, u1 - 0.5]) for (let q = ib + 0.6; q < i0 - 2.0; q += 1.1) {
        SOLID(su - 0.35, q - 0.3, su + 0.35, q + 0.3, 0.72, 0x2a2a2e); const s = su < uc ? -1 : 1;
        RB(su + s * 0.2, q - 0.25, su + s * 0.25, q + 0.25, 1.12, 0.32, 0x111111); RB(su + s * 0.18, q - 0.23, su + s * 0.2, q + 0.23, 1.12, 0.28, 0x6ab0ff, null, glow); RB(su - s * 0.05, q - 0.2, su + s * 0.1, q + 0.2, 0.88, 0.02, 0x1a1a1a);
        CYL(su - s * 0.55, q, 0.48, 0.24, 0.24, 0.12, 0x8e1a1a); RB(su - s * 0.78, q - 0.22, su - s * 0.72, q + 0.22, 0.9, 0.7, 0x8e1a1a);
      }
      fridge(uc + 0.2, uc + 1.0, 111);
    } else if (T2 === 'laundry') { // 自助洗衣：滾筒洗衣機（圓窗）、疊起來的烘衣機、長椅、洗衣精販賣機、摺衣桌
      for (let q = ib + 0.5; q < i0 - 1.2; q += 0.75) {
        SOLID(u0 + 0.15, q - 0.33, u0 + 0.8, q + 0.33, 0.9, 0xe8e8e8); RB(u0 + 0.8, q - 0.2, u0 + 0.83, q + 0.2, 0.6, 0.4, 0x3a6ea8); RB(u0 + 0.81, q - 0.24, u0 + 0.82, q + 0.24, 0.6, 0.48, 0xb8bcc2);
        SOLID(u1 - 0.8, q - 0.33, u1 - 0.15, q + 0.33, 1.7, 0xd8d8d8); for (const y of [0.55, 1.35]) RB(u1 - 0.83, q - 0.18, u1 - 0.8, q + 0.18, y, 0.36, 0x2a2a2c);
      }
      SOLID(uc - 0.6, i0 - 1.1, uc + 0.6, i0 - 0.7, 0.42, 0x8a5a34); SOLID(uc - 0.4, ib + 0.1, uc + 0.4, ib + 0.6, 1.7, 0x1e6fb8); RB(uc - 0.3, ib + 0.6, uc + 0.3, ib + 0.62, 1.2, 0.6, 0xdfeaf2, null, glow);
      table(uc, ib + 1.4, 1.2, 0.5, 0xe8e2d2, false);
    } else if (T2 === 'shop' && sub === 'phone') { // 通訊行：玻璃展示櫃、手機、海報、門號牌
      counterAt(uc - 1.0, uc + 1.0, ib + 1.2, 0xf2f2ee, true); kp = [uc, ib + 0.55];
      for (const su of [u0 + 0.45, u1 - 0.45]) { SOLID(su - 0.3, ib + 2.0, su + 0.3, i0 - 1.0, 0.95, 0xe8e8e8); RB(su - 0.28, ib + 2.0, su + 0.28, i0 - 1.0, 1.12, 0.02, 0xdfeaf2, null, gls); for (let o = ib + 2.2; o < i0 - 1.2; o += 0.35) RB(su - 0.06, o, su + 0.06, o + 0.2, 1.15, 0.02, 0x111111); }
      backPanel(u0 + 0.3, u1 - 0.3, 2.2, 1.0, 0x1e6fb8, true); poster(-1, ib + 1.5, 1.9, 0.8, 1.1, 0xe74c3c);
    } else if (T2 === 'shop' && sub === 'beauty') { // 美髮：理髮椅、鏡子、洗頭台、推車
      kp = [uc, ib + 2.0];
      for (let o = ib + 1.0, k = 0; o < i0 - 1.2; o += 1.3, k++) { RB(u0 + 0.12, o - 0.4, u0 + 0.14, o + 0.4, 1.5, 1.1, 0xdfeaf2, null, gls); RB(u0 + 0.15, o - 0.45, u0 + 0.4, o + 0.45, 0.85, 0.05, 0xf2f2ee); CYL(u0 + 0.95, o, 0.25, 0.25, 0.25, 0.1, 0x8a8f96); CYL(u0 + 0.95, o, 0.45, 0.05, 0.05, 0.3, 0x8a8f96); RB(u0 + 0.75, o - 0.28, u0 + 1.2, o + 0.28, 0.65, 0.12, 0x1a1a1c); RB(u0 + 1.12, o - 0.28, u0 + 1.2, o + 0.28, 0.95, 0.6, 0x1a1a1c); RC(u0 + 0.7, o - 0.3, u0 + 1.25, o + 0.3, 1.2); }
      SOLID(u1 - 0.8, ib + 0.3, u1 - 0.15, ib + 1.3, 0.85, 0xf2f2ee); CYL(u1 - 0.45, ib + 0.8, 0.95, 0.2, 0.12, 0.15, 0xffffff); RB(u1 - 0.6, ib + 1.6, u1 - 0.3, ib + 1.9, 0.6, 0.8, 0x7a7f86);
      for (let k = 0; k < 4; k++) CYL(u1 - 0.3, i0 - 1.5 - k * 0.15, 1.0, 0.04, 0.04, 0.2, pk(121 + k));
    } else if (T2 === 'shop' && (sub === 'clinic' || sub === 'bank' || sub === 'office')) { // 診所／銀行／辦公室：櫃台、等候椅、叫號機、海報、盆栽
      counterAt(u0 + 0.2, u1 - 0.2, ib + 1.4, sub === 'bank' ? 0x8a6a4a : 0xf2f2ee, true); kp = [uc, ib + 0.75];
      if (sub === 'bank') for (let k = 1; k < 3; k++) RB(u0 + k * W2 / 3 - 0.02, ib + 1.1, u0 + k * W2 / 3 + 0.02, ib + 1.7, 1.45, 0.7, 0xdfeaf2, null, gls);
      for (let o = ib + 2.6; o < i0 - 1.0; o += 0.9) for (let u = u0 + 0.5; u < uc - 0.3; u += 0.55) { RB(u - 0.22, o - 0.22, u + 0.22, o + 0.22, 0.45, 0.06, 0x2a6fd0); RB(u - 0.22, o + 0.18, u + 0.22, o + 0.22, 0.7, 0.5, 0x2a6fd0); }
      RB(u0 + 0.12, ib + 2.4, u0 + 0.14, i0 - 1.0, 0.4, 0.02, 0x8a8f96);
      backPanel(uc - 0.5, uc + 0.5, 2.4, 0.4, 0xff3030, true); poster(1, ib + 2.5, 1.7, 0.6, 0.8, 0x1e8f4e); poster(1, ib + 3.4, 1.7, 0.6, 0.8, 0x2a6fd0);
      CYL(u1 - 0.4, i0 - 0.9, 0.35, 0.2, 0.16, 0.45, 0x8a5a34); CYL(u1 - 0.4, i0 - 0.9, 0.95, 0.35, 0.1, 0.8, 0x2e7d32);
      if (sub === 'bank') { SOLID(u1 - 0.75, i0 - 2.0, u1 - 0.15, i0 - 1.4, 1.7, 0x1e6fb8); RB(u1 - 0.72, i0 - 1.95, u1 - 0.7, i0 - 1.45, 1.3, 0.3, 0x6ab0ff, null, glow); }
    } else if (T2 === 'shop' && sub === 'bar') { // 小酒館／KTV：吧台、高腳椅、酒櫃、霓虹燈
      SOLID(u0 + 0.2, ib + 1.2, u1 - 0.2, ib + 1.7, 1.05, 0x3a2414); kp = [uc, ib + 0.6];
      for (let u = u0 + 0.5; u < u1 - 0.3; u += 0.7) { CYL(u, ib + 2.1, 0.4, 0.05, 0.05, 0.7, 0x8a8f96); CYL(u, ib + 2.1, 0.78, 0.18, 0.18, 0.06, 0x8e1a1a); }
      for (let k = 0; k < 3; k++) { backPanel(u0 + 0.3, u1 - 0.3, 1.5 + k * 0.42, 0.03, 0x5a3a24); for (let u = u0 + 0.4; u < u1 - 0.4; u += 0.16) CYL(u, ib + 0.12, 1.65 + k * 0.42, 0.04, 0.03, 0.26, pk(131 + k * 20 + Math.round(u * 10))); }
      RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.05, 2.95, 0.05, 0xff3bd0, null, glow); table(uc, i0 - 1.6, 0.8, 0.8, 0x3a2414, true, 0x8e1a1a);
    } else if (home) { // 民宅客廳：沙發、茶几、電視櫃、神明桌、餐桌、冰箱、鞋櫃、停在客廳的機車、月曆
      SOLID(u0 + 0.15, ib + 1.4, u0 + 1.0, ib + 3.6, 0.42, 0x6a4a3a); RB(u0 + 0.15, ib + 1.4, u0 + 0.4, ib + 3.6, 0.72, 0.62, 0x5a3e30); for (const o of [ib + 1.9, ib + 3.1]) RB(u0 + 0.45, o - 0.25, u0 + 0.85, o + 0.25, 0.62, 0.12, 0xc9a66b);
      SOLID(u0 + 1.5, ib + 2.0, u0 + 2.2, ib + 3.0, 0.4, 0x8a6a4a); CYL(u0 + 1.75, ib + 2.3, 0.6, 0.05, 0.05, 0.12, 0xf2f2ee); RB(u0 + 1.9, ib + 2.6, u0 + 2.1, ib + 2.9, 0.56, 0.04, 0xc0392b);
      SOLID(u1 - 0.6, ib + 1.6, u1 - 0.15, ib + 3.4, 0.55, 0x4a3a2a); RB(u1 - 0.3, ib + 1.9, u1 - 0.24, ib + 3.1, 1.3, 0.7, 0x0c0c0e);
      SOLID(uc - 0.6, ib + 0.15, uc + 0.6, ib + 0.6, 1.1, 0x8e2a2a); RB(uc - 0.3, ib + 0.2, uc + 0.3, ib + 0.5, 1.5, 0.4, 0xd4af37); for (const s of [-1, 1]) { CYL(uc + s * 0.45, ib + 0.4, 1.45, 0.06, 0.06, 0.25, 0xff3b1f); CYL(uc + s * 0.45, ib + 0.4, 1.6, 0.09, 0.09, 0.08, 0xff3b1f); } // 神明桌＋紅燈
      backPanel(uc - 0.45, uc + 0.45, 2.3, 0.6, 0xd4af37);
      if (D > 5.5) { table(uc, ib + 4.4, 1.1, 0.7, 0x8a5a34, true, 0x6a4a2a); SOLID(u1 - 0.8, ib + 4.0, u1 - 0.15, ib + 4.7, 1.75, 0xe8e8e8); }
      SOLID(u0 + 0.15, i0 - 1.2, u0 + 0.5, i0 - 0.4, 1.0, 0x8a6a4a);                                                      // 鞋櫃
      if (rnd(141) < 0.6) { const mu = uc + 0.9, mo = i0 - 1.6, c = pk(142); RB(mu - 0.2, mo - 0.7, mu + 0.2, mo + 0.5, 0.7, 0.35, c); RB(mu - 0.18, mo - 0.6, mu + 0.18, mo + 0.05, 0.95, 0.12, 0x1a1a1c); for (const w of [f.P(mu, mo + 0.62), f.P(mu, mo - 0.62)]) det.box(w[0], 0.4, w[1], 0.1, 0.5, 0.5, { color: 0x111113, ry }); RC(mu - 0.3, mo - 0.9, mu + 0.3, mo + 0.9, 1.1); }
      poster(1, ib + 1.0, 1.8, 0.35, 0.5, 0xf4f0e6);                                                                          // 月曆
      kp = [u0 + 1.25, ib + 2.5]; kf = 1;
    } else if (T2 === 'lobby') { // 大樓大廳：管理員櫃台、監視器螢幕、整面信箱、兩部電梯、沙發、盆栽、公告欄
      SOLID(u0 + 0.2, i0 - 2.2, u0 + 0.8, i0 - 0.9, 1.05, 0x5a3a24); RB(u0 + 0.18, i0 - 2.22, u0 + 0.82, i0 - 0.88, 1.21, 0.04, 0x2a1a10);
      RB(u0 + 0.3, i0 - 2.0, u0 + 0.45, i0 - 1.6, 1.42, 0.3, 0x111111); RB(u0 + 0.45, i0 - 1.98, u0 + 0.47, i0 - 1.62, 1.42, 0.26, 0x6ab0ff, null, glow); kp = [u0 + 0.45, i0 - 1.55]; kf = 1;
      for (let k = 0; k < 24; k++) RB(u1 - 0.14, ib + 1.4 + (k % 8) * 0.3, u1 - 0.1, ib + 1.66 + (k % 8) * 0.3, 0.9 + Math.floor(k / 8) * 0.32, 0.26, k % 5 ? 0xb8bcc2 : 0x9aa0a6);
      for (const eu of [uc - 0.75, uc + 0.75]) { backPanel(eu - 0.55, eu + 0.55, 1.15, 2.3, 0x6a6d72); backPanel(eu - 0.45, eu + 0.45, 1.1, 2.1, 0xc9cdd2); backPanel(eu - 0.012, eu + 0.012, 1.1, 2.1, 0x7a7f86); backPanel(eu - 0.2, eu + 0.2, 2.45, 0.16, 0xff5a3a, true); }
      backPanel(uc - 0.06, uc + 0.06, 1.2, 0.18, 0xfff3d8, true);
      SOLID(uc - 0.9, i0 - 2.0, uc + 0.5, i0 - 1.4, 0.42, 0x6a4a3a); RB(uc - 0.9, i0 - 1.5, uc + 0.5, i0 - 1.4, 0.75, 0.6, 0x5a3e30); SOLID(uc - 0.6, i0 - 1.2, uc + 0.2, i0 - 0.8, 0.4, 0x2a2a2c);
      CYL(u1 - 0.45, i0 - 0.6, 0.35, 0.2, 0.16, 0.45, 0x8a5a34); CYL(u1 - 0.45, i0 - 0.6, 0.95, 0.35, 0.1, 0.8, 0x2e7d32);
      poster(-1, ib + 1.5, 1.7, 0.9, 0.7, 0x8a6a4a); for (let k = 0; k < 4; k++) poster(-1, ib + 1.2 + k * 0.22, 1.75, 0.16, 0.2, 0xf4f0e6);
    } else if (T2 === 'temple') { // 正殿：神龕裡的主神與兩旁陪祀、神桌（燭台、花、水果）、大香爐、拜墊、紅燈籠、龍柱、匾額、籤筒、功德箱、服務台
      const RED = 0xa8321e, GOLD = 0xd4af37, WOOD = 0x5a1e0e;
      RB(u0 + 0.1, ib + 0.02, u1 - 0.1, ib + 0.08, 1.7, 3.3, 0x8a2414);                                                        // 後牆深紅
      for (const s2 of [-1, 1]) for (let k = 0; k < 3; k++) { const oa = ib + 1.0 + k * 1.6; if (oa + 1.2 > i0 - 0.4) break; RB(s2 < 0 ? u0 + 0.1 : u1 - 0.115, oa, s2 < 0 ? u0 + 0.115 : u1 - 0.1, oa + 1.2, 1.9, 1.5, [0x2a5fa8, 0x2f7a4a, 0x8a5a1a][k]); } // 牆上彩繪
      // 神龕
      SOLID(uc - 1.2, ib + 0.08, uc + 1.2, ib + 0.85, 1.05, WOOD); RB(uc - 1.22, ib + 0.83, uc + 1.22, ib + 0.87, 0.6, 0.85, GOLD);
      RB(uc - 1.2, ib + 0.08, uc + 1.2, ib + 0.85, 2.35, 0.08, WOOD); RB(uc - 1.25, ib + 0.08, uc + 1.25, ib + 0.9, 3.05, 0.25, RED); RB(uc - 1.26, ib + 0.86, uc + 1.26, ib + 0.92, 3.05, 0.18, GOLD);
      for (const s2 of [-1, 1]) { RB(uc + s2 * 1.15 - 0.05, ib + 0.1, uc + s2 * 1.15 + 0.05, ib + 0.88, 2.2, 1.8, GOLD); RB(uc + s2 * 1.15 - 0.03, ib + 0.86, uc + s2 * 1.15 + 0.03, ib + 0.9, 2.2, 1.6, RED); }
      const statue = (u, sc, robe) => { // 坐著的神像：寶座、袍子、手、金色的臉、冠
        const p0 = f.P(u, ib + 0.45); det.box(p0[0], 1.05 + 0.25 * sc, p0[1], 0.62 * sc, 0.5 * sc, 0.5 * sc, { color: 0x3a1a0a, ry });
        det.ell(p0[0], 1.05 + 0.55 * sc, p0[1], 0.26 * sc, 0.36 * sc, 0.2 * sc, { color: robe, w: 10, h: 7 }); det.ell(p0[0], 1.05 + 0.3 * sc, p0[1], 0.3 * sc, 0.16 * sc, 0.26 * sc, { color: robe, w: 10, h: 6 });
        const pf = f.P(u, ib + 0.63); det.ell(pf[0], 1.05 + 0.48 * sc, pf[1], 0.12 * sc, 0.06 * sc, 0.06 * sc, { color: GOLD, w: 8, h: 5 });
        det.ell(p0[0], 1.05 + 0.98 * sc, p0[1], 0.12 * sc, 0.15 * sc, 0.12 * sc, { color: 0xe8b860, w: 10, h: 8 });
        det.cyl(p0[0], 1.05 + 1.17 * sc, p0[1], 0.13 * sc, 0.1 * sc, 0.12 * sc, 10, { color: GOLD }); det.ell(p0[0], 1.05 + 1.25 * sc, p0[1], 0.05 * sc, 0.05 * sc, 0.05 * sc, { color: 0xc0392b, w: 6, h: 4 });
        for (let k = 0; k < 5; k++) { const pr = f.P(u + (k - 2) * 0.05 * sc, ib + 0.62); det.cyl(pr[0], 1.05 + 1.08 * sc, pr[1], 0.006, 0.006, 0.12 * sc, 4, { color: 0xffd36b }); } // 冠上的珠簾
      };
      statue(uc, 1.0, 0xc0392b); statue(uc - 0.75, 0.7, 0x2f7a4a); statue(uc + 0.75, 0.7, 0x2a5fa8);
      { const g2 = f.P(uc, ib + 0.75); glow.ell(g2[0], 2.6, g2[1], 0.07, 0.07, 0.07, { color: 0xff6a3a }); }
      // 匾額
      RB(uc - 1.1, ib + 0.95, uc + 1.1, ib + 1.0, 3.25, 0.4, GOLD); RB(uc - 1.0, ib + 1.0, uc + 1.0, ib + 1.02, 3.25, 0.32, 0x1a3a6a);
      // 神桌：紅布、燭台、花瓶、水果、小香爐
      SOLID(uc - 1.3, ib + 1.05, uc + 1.3, ib + 1.75, 0.95, RED); RB(uc - 1.32, ib + 1.73, uc + 1.32, ib + 1.78, 0.6, 0.8, GOLD); RB(uc - 0.9, ib + 1.75, uc + 0.9, ib + 1.79, 0.6, 0.6, 0xc0392b);
      for (const s2 of [-1, 1]) {
        CYL(uc + s2 * 1.05, ib + 1.4, 1.15, 0.05, 0.07, 0.35, GOLD); CYL(uc + s2 * 1.05, ib + 1.4, 1.38, 0.025, 0.025, 0.12, 0xd02a1a); { const g2 = f.P(uc + s2 * 1.05, ib + 1.4); glow.ell(g2[0], 1.48, g2[1], 0.02, 0.04, 0.02, { color: 0xffc040 }); }
        CYL(uc + s2 * 0.7, ib + 1.3, 1.08, 0.06, 0.08, 0.22, 0xe8e8e0); for (let k = 0; k < 4; k++) { const pf = f.P(uc + s2 * 0.7 + (k - 1.5) * 0.04, ib + 1.3); det.ell(pf[0], 1.25 + (k % 2) * 0.05, pf[1], 0.05, 0.05, 0.05, { color: [0xffd24d, 0xe74c3c, 0xffffff, 0xf39c12][k], w: 6, h: 4 }); }
        CYL(uc + s2 * 0.35, ib + 1.45, 0.98, 0.14, 0.12, 0.04, 0xe8e8e0); for (let k = 0; k < 5; k++) { const pf = f.P(uc + s2 * 0.35 + (k - 2) * 0.05, ib + 1.45 + (k % 2) * 0.04); det.ell(pf[0], 1.04, pf[1], 0.045, 0.045, 0.045, { color: [0xe74c3c, 0xf1c40f, 0xe67e22, 0x2ecc71, 0xe74c3c][k], w: 6, h: 4 }); }
      }
      CYL(uc, ib + 1.4, 1.02, 0.12, 0.1, 0.14, GOLD);
      // 大香爐（雙耳、香灰、插著的香）放在神桌前
      SOLID(uc - 0.35, ib + 1.95, uc + 0.35, ib + 2.55, 0.7, WOOD); CYL(uc, ib + 2.25, 0.82, 0.3, 0.26, 0.26, 0x6a5a3a); CYL(uc, ib + 2.25, 0.96, 0.33, 0.33, 0.04, 0x8a7a4a); CYL(uc, ib + 2.25, 0.955, 0.27, 0.27, 0.02, 0x9a958a);
      for (const s2 of [-1, 1]) { const pe = f.P(uc + s2 * 0.34, ib + 2.25); det.box(pe[0], 1.0, pe[1], 0.06, 0.12, 0.04, { color: 0x6a5a3a, ry }); }
      for (let k = 0; k < 9; k++) { const pi = f.P(uc + (k % 3 - 1) * 0.09 + (k > 5 ? 0.04 : 0), ib + 2.2 + Math.floor(k / 3) * 0.06); det.cyl(pi[0], 1.1, pi[1], 0.004, 0.004, 0.28, 4, { color: 0x8a3a1a }); glow.ell(pi[0], 1.245, pi[1], 0.008, 0.012, 0.008, { color: 0xff5a20 }); }
      // 拜墊
      for (const s2 of [-1, 1]) CYL(uc + s2 * 0.55, ib + 3.2, 0.2, 0.22, 0.2, 0.12, 0xb3122a);
      // 紅燈籠
      for (let o = ib + 1.6; o < i0 - 0.6; o += 1.5) for (const s2 of [-1, 1]) { const pl = f.P(uc + s2 * 1.9, o); det.cyl(pl[0], 3.15, pl[1], 0.012, 0.012, 0.5, 4, { color: 0x2a1a0a }); glow.ell(pl[0], 2.7, pl[1], 0.2, 0.26, 0.2, { color: 0xd0201a }); det.cyl(pl[0], 2.96, pl[1], 0.09, 0.09, 0.05, 8, { color: GOLD }); det.cyl(pl[0], 2.44, pl[1], 0.09, 0.09, 0.05, 8, { color: GOLD }); }
      // 龍柱
      for (const s2 of [-1, 1]) { const uu = s2 < 0 ? u0 + 0.55 : u1 - 0.55; SOLID(uu - 0.18, i0 - 0.95, uu + 0.18, i0 - 0.6, 3.2, RED); CYL(uu, i0 - 0.78, 3.25, 0.24, 0.22, 0.12, GOLD); for (let t = 0; t < 8; t++) { const a2 = t * 1.2, pd = f.P(uu + Math.cos(a2) * 0.2, i0 - 0.78 + Math.sin(a2) * 0.2); det.ell(pd[0], 0.5 + t * 0.34, pd[1], 0.08, 0.08, 0.08, { color: [0x2f9a6a, GOLD, 0x3a6ea8][t % 3], w: 6, h: 4 }); } }
      // 籤筒桌、功德箱
      SOLID(u0 + 0.25, ib + 2.6, u0 + 0.85, ib + 3.3, 0.85, WOOD); CYL(u0 + 0.55, ib + 2.95, 1.05, 0.08, 0.08, 0.26, 0x8a5a2a); for (let k = 0; k < 12; k++) { const pk2 = f.P(u0 + 0.55 + Math.cos(k) * 0.04, ib + 2.95 + Math.sin(k) * 0.04); det.cyl(pk2[0], 1.28, pk2[1], 0.004, 0.004, 0.22, 3, { color: 0xc9a66b }); }
      SOLID(u0 + 0.3, i0 - 2.3, u0 + 0.8, i0 - 1.8, 0.75, RED); RB(u0 + 0.35, i0 - 1.79, u0 + 0.75, i0 - 1.77, 0.5, 0.3, GOLD);
      // 服務台（廟公在這裡賣香、點光明燈）
      SOLID(u1 - 1.4, i0 - 2.4, u1 - 0.3, i0 - 1.85, 0.95, WOOD); RB(u1 - 1.42, i0 - 2.42, u1 - 0.28, i0 - 1.83, 1.11, 0.04, 0x8a5a2a); for (let k = 0; k < 6; k++) CYL(u1 - 1.25 + k * 0.15, i0 - 2.1, 1.2, 0.02, 0.02, 0.14, 0xc0392b);
      kp = [u1 - 0.85, i0 - 2.8]; kf = 0;
    } else { // 其他店（保險起見）：一樣有櫃台和貨架
      counterAt(uc - 1.0, uc + 1.0, ib + 1.4, cc, true); kp = [uc, ib + 0.75]; shelfO(u0 + 0.1, 1, ib + 2.2, i0 - 0.9, 151); shelfO(u1 - 0.1, -1, ib + 2.2, i0 - 0.9, 161);
    }
    return { kp, kf };
    };
    const { kp, kf } = furnish(NULLB, NULLB, NULLB, null);
    if (!home) { const c = f.P(uc, 1.5); POOL(c[0], c[1], 3.2, 0.16, 0xffe6b8); }
    if (/^(eatery|breakfast|drinks)$/.test(type) && uc - u0 > 1.6) { // 店門口的桌椅：騎樓裡（有騎樓）或門口人行道上（沒有騎樓），沒位置就不擺
      const ut = u0 + 0.75, ot = A > 0 ? -A / 2 : 1.05, os = A > 0 ? [-A / 2 - 0.55, -A / 2 + 0.55] : [0.5, 1.6], tp = f.P(ut, ot), ok = A > 0 || (!W.onRoad(tp[0], tp[1]) && !W.hitsSolid(tp[0], tp[1], 0.9));
      if (ok) {
        const top = [0xe8e8e4, 0xd8d8d0, 0xc8ccd0][Math.floor(rnd(171) * 3)], sc = [0xd0302a, 0x2a6ab8, 0x2a9a5a, 0xe8b02a][Math.floor(rnd(172) * 4)], gy = A > 0 ? 0.13 : 0;
        vc.box(tp[0], gy + 0.735, tp[1], 0.62, 0.03, 0.62, { color: top, ry }); det.box(tp[0], gy + 0.715, tp[1], 0.6, 0.02, 0.6, { color: 0x8a8f96, ry });
        for (const [du, dob] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]) { const lp = f.P(ut + du, ot + dob); det.cyl(lp[0], gy + 0.36, lp[1], 0.012, 0.012, 0.72, 5, { color: 0x9aa0a6 }); }
        W.addCollider(tp[0] - 0.3, tp[1] - 0.3, tp[0] + 0.3, tp[1] + 0.3, 0.8, false, T);
        for (const o2 of os) { const sp = f.P(ut, o2); det.cyl(sp[0], gy + 0.44, sp[1], 0.165, 0.15, 0.04, 12, { color: sc }); det.cyl(sp[0], gy + 0.22, sp[1], 0.13, 0.15, 0.42, 10, { color: G.models.shade(sc, 0.85) });
          T.seats.push({ x: sp[0], z: sp[1], yaw: Math.atan2(tp[0] - sp[0], tp[1] - sp[1]), tx: tp[0], tz: tp[1], tyRel: 0.75, tile: T }); }
      }
    }
    const kq = f.P(kp[0], kp[1]), dq = f.P(uc, i0 + 0.6), ct = f.P(uc, ib + D * 0.5);
    const rm = { poly: [fl0[0], fl0[1], fl1[0], fl1[1], fl2[0], fl2[1], fl3[0], fl3[1]], x: ct[0], z: ct[1], type, sub: sub || null, name: nm, real, kx: kq[0], kz: kq[1], kyaw: f.yaw + (kf ? H2 : 0), dx: dq[0], dz: dq[1], tile: T };
    if (type === 'lobby') { const e = f.P(uc, ib + 0.9); rm.ex = e[0]; rm.ez = e[1]; rm.b = b; }
    if (temple) { const sp = f.P(uc, ib + 3.0), bp = f.P(uc, ib + 2.25); rm.pray = { x: sp[0], z: sp[1], yaw: Math.atan2(-f.nx, -f.nz), bx: bp[0], by: 1.0, bz: bp[1] }; }
    rm.furnish = () => { // 真的把擺設做出來（自己的 Mesh、自己的碰撞）
      const d = new Batch(), g = new Batch(), sgl = new Batch(); g.pbr(0, 0, 0); furnish(d, g, sgl, rm); rm.fm = [];
      for (const [bt, mat] of [[d, MAT.vc], [g, MAT.glow], [sgl, MAT.glass]]) { if (!bt.p.length) continue; const m = bt.mesh(mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); if (mat === MAT.glass) m.renderOrder = 2; scene.add(m); rm.fm.push(m); }
    };
    T.rooms.push(rm);
    if (/^(hotel|lottery|netcafe|laundry)$/.test(type)) T.shops.push({ id: type, name: nm, x: ct[0], z: ct[1], r: 1.8, small: true, noMarker: true, icon: { hotel: '宿', lottery: '彩', netcafe: '網', laundry: '洗' }[type], color: { hotel: '#ff9be0', lottery: '#ffd34d', netcafe: '#6ab0ff', laundry: '#8fe3ff' }[type], room: rm });
  }
  function j8(b) { return b.i % 8; }
}
// 沒有真實店家資料的店面，隨機開什麼店（吃的佔一半以上）
const GEN = ['eatery', 'eatery', 'eatery', 'breakfast', 'breakfast', 'drinks', 'drinks', 'grocery', 'shop', 'shop', 'scooter', 'clothes', 'laundry', 'netcafe'];
const GENNAME = { eatery: '小吃', breakfast: '早餐', drinks: '飲料', grocery: '雜貨', shop: '', scooter: '機車行', clothes: '服飾', laundry: '自助洗衣', netcafe: '網咖', home: '', lobby: '' };
const GEN_EAT = ['牛肉麵', '滷肉飯', '水餃', '客家粄條', '排骨飯', '鍋燒意麵', '自助餐', '便當', '麵線', '肉圓', '燒臘', '魯味', '熱炒', '炒飯', '豆花', '素食'], GEN_BF = ['早餐', '美而美', '晨間廚房', '蛋餅豆漿', '饅頭店'], GEN_DR = ['手搖飲', '茶飲', '果汁', '咖啡'];
const GEN_SUB = ['phone', 'beauty', 'books', 'clinic', 'optician', 'hardware', null, null];
const SUBNAME = { phone: '通訊行', beauty: '美髮', books: '書局', clinic: '診所', optician: '眼鏡', hardware: '五金', bank: '銀行', office: '事務所', bar: 'KTV' };
const TYPE_SLOT = { grocery: SHOP.grocery, cvs: SHOP.grocery, eatery: SHOP.eatery, breakfast: SHOP.eatery, clothes: SHOP.clothes, scooter: SHOP.scooter, pharmacy: SHOP.pharmacy, drinks: SHOP.drinks, hotel: SHOP.grocery, lottery: SHOP.grocery, netcafe: SHOP.eatery, laundry: SHOP.grocery, shop: SHOP.clothes };
/* 菜市場攤子：[招牌, 種類, 貨的顏色] */
const MK_GOODS = [['現採青菜', 'veg', [0x4f9a3c, 0x7ab648, 0x2f7a34, 0xa8c85a]], ['當季水果', 'fruit', [0xe8762c, 0xd8342f, 0xf2c230, 0x8ac04a]], ['高麗菜玉米', 'veg', [0xb8d88a, 0xf0cc4a, 0x9cc86a, 0xe8d070]], ['切盤水果', 'fruit', [0xe84a5a, 0xf2d040, 0xf08a30, 0x9ad05a]], ['現撈海產', 'fish', [0x8fa4b4, 0xb8c4cc, 0x6f8698, 0xe08a70]], ['溫體豬肉', 'meat', [0xd07a78, 0xb85450, 0xe0a09a]], ['土雞肉', 'meat', [0xe8c08a, 0xe0b078, 0xf0d0a0]], ['番茄紅蘿蔔', 'veg', [0xd83a2a, 0xe8762c, 0xc83028, 0xf09040]], ['手工水餃', 'dry', [0xf0e6d0, 0xe8dcc0]], ['滷味', 'dry', [0x7a4a2a, 0x8a5a30, 0x6a3a20]], ['古早味豆花', 'dry', [0xf6efdc, 0xe8d8a8]], ['客家粄條', 'dry', [0xf4f0e4, 0xc8b070]], ['鮮花', 'flower', [0xe84a7a, 0xf4d03f, 0xffffff, 0xe67e22, 0xc070d0, 0xd83a3a]]];
/* 這裡離鐵軌不到 m 公尺 */
function railNear(x, z, m) { for (let a = Math.floor((x - m) / TILE); a <= Math.floor((x + m) / TILE); a++) for (let b = Math.floor((z - m) / TILE); b <= Math.floor((z + m) / TILE); b++) for (const r of W.railTile.get(key(a, b)) || []) { if (r.tu) continue; const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) if (G2.near(x, z, p[i], p[i + 1], p[i + 2], p[i + 3])[3] < m * m) return true; } return false; }
/* 適合擺攤：那條路有人行道，或背後 7 公尺內就是房子；不在草地、田、樹林、工地、墓地上 */
function stallSpot(c) { const r = R[c.road.e.ri], l = W.landAt(c.x, c.z); if (r.c > 8 || (l && /^(4|5|6|7|9|12|13|17)$/.test(l.t))) return false; if (r.sw) return true; const s = c.side, nx = -c.dz * s, nz = c.dx * s; for (const d of [2.5, 5, 7]) if (W.hitsSolid(c.x + nx * d, c.z + nz * d, 0.5)) return true; return false; }
const NM_FOOD = ['大雞排', '蚵仔煎', '臭豆腐', '滷味', '地瓜球', '烤香腸', '大腸包小腸', '章魚燒', '刈包', '藥燉排骨', '蔥油餅', '豆花', '鹽水雞', '烤玉米', '木瓜牛奶', '麻辣鴨血', '東山鴨頭', '潤餅', '車輪餅', '炸魷魚', '珍珠奶茶', '客家粄條', '炭烤玉米', '牛排'];
const NULLB = { box() { return this; }, cyl() { return this; }, tube() { return this; }, ell() { return this; }, quadN() { return this; }, quadUV() { return this; }, pbr() { return this; }, setM() { return this; }, plane() { return this; }, tri() { return this; } };
function subOf(q) { return q ? ({ phone: 'phone', beauty: 'beauty', books: 'books', clinic: 'clinic', bank: 'bank', office: 'office', gov: 'office', post: 'office', optician: 'optician', bar: 'bar', hardware: 'hardware' }[q.c] || null) : null; }
function roomType(q) {
  switch (q.c) {
    case 'convenience': return 'cvs';
    case 'foodshop': case 'mall': return 'grocery';
    case 'food': return /早餐|早午餐|美而美|拉亞|麥味登|弘爺|呷尚寶|Q ?Burger|晨間|豆漿/i.test(q.name || '') ? 'breakfast' : 'eatery';
    case 'drink': return 'drinks'; case 'clothes': return 'clothes'; case 'vehicle': return 'scooter';
    case 'pharmacy': return 'pharmacy'; case 'hotel': return 'hotel'; case 'lottery': return 'lottery'; case 'netcafe': return 'netcafe'; case 'laundry': return 'laundry';
    default: return 'shop';
  }
}
W.roomType = roomType;
function junctionsIn(x0, z0, x1, z1) { const out = []; for (const v of W.vtxTile.get(key(Math.floor((x0 + 1) / TILE), Math.floor((z0 + 1) / TILE))) || []) { const r = R[v >> 12], i = v & 4095; for (let k = 0; k < r.j.length; k += 2) if (r.j[k] === i) { const q = J[r.j[k + 1]]; if (!q.done || q.done !== x0 + ',' + z0) { q.done = x0 + ',' + z0; out.push(q); } } } return out; }

function unfurnish(rm) { if (!rm.fm) return; for (const m of rm.fm) { scene.remove(m); m.geometry.dispose(); } rm.fm = null; W.removePolys(rm); }
W.unfurnish = unfurnish;
const freePois = T => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of W.poiTile.get(key(T.tx + a, T.tz + b)) || []) if (q.used === T) q.used = null; }; // 這一塊用掉的店家還回去（建築可能跨到隔壁塊）
function dropTile(T) {
  for (const rm of T.rooms) unfurnish(rm);
  for (const fn of W.onUntile) fn(T);
  for (const m of T.meshes) { scene.remove(m); m.geometry.dispose(); }
  for (const s of T.signs) signFree(s);
  W.removeColliders(T); W.removePolys(T);
  W.rooms = W.rooms.filter(r => r.tile !== T); W.shops = W.shops.filter(s => (!s.room || s.room.tile !== T) && s.tile !== T); W.seats = W.seats.filter(s => s.tile !== T);
  freePois(T);
  tiles.delete(T.k);
}

/* ---------- 主程式介面 ---------- */
W.build = function (sc) {
  scene = sc; makeMats();
  W.setupAnchors && W.setupAnchors();
  W.train = null;
};
let job = null; // 正在分批產生的區塊
function abortJob() { // 還沒做完就走遠了：把已經登記的碰撞、招牌收回來
  if (!job) return; const T = job.hold.T; job.gen.return(); job = null; if (!T) return;
  for (const sc of T.signs) signFree(sc); W.removeColliders(T); W.removePolys(T); freePois(T);
}
const tileDist = (tx, tz, x, z) => { const cx = Math.max(tx * TILE, Math.min(x, tx * TILE + TILE)), cz = Math.max(tz * TILE, Math.min(z, tz * TILE + TILE)); return Math.hypot(cx - x, cz - z); };
const HD = { x: 0, z: 0, t: 0, vx: 0, vz: 0 }; // 正在往哪裡移動（每秒公尺）：開快車時先蓋前面的，後面的晚點沒關係
W.loadAround = function (x, z, all) { // all=true：一次把附近全部產生（開場、傳送後）
  const r = Math.ceil(LOAD_R / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE), want = [];
  for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
    const d = tileDist(i, j, x, z), k = key(i, j);
    if (d < LOAD_R && !tiles.has(k) && !(job && job.k === k)) want.push([d, i, j]);
  }
  { const t = G.t || 0, dt = t - HD.t, dx = x - HD.x, dz = z - HD.z; if (dt > 0.05) { if (all || dt > 1 || Math.hypot(dx, dz) > 90 * dt) HD.vx = HD.vz = 0; else { HD.vx += (dx / dt - HD.vx) * 0.4; HD.vz += (dz / dt - HD.vz) * 0.4; } HD.x = x; HD.z = z; HD.t = t; }
    const v = Math.hypot(HD.vx, HD.vz); if (v > 8 && !all) { const k = Math.min(0.8, v / 35), ux = HD.vx / v * k, uz = HD.vz / v * k; for (const w of want) if (w[0] > 1) w[0] -= (w[1] * TILE + TILE / 2 - x) * ux + (w[2] * TILE + TILE / 2 - z) * uz; } }
  W.gap = want.length ? Math.min(...want.map(w => w[0])) : 1e9; // 還沒蓋好的街景，最近的離我多遠
  want.sort((a, b) => a[0] - b[0]);
  for (const t of tiles.values()) if (tileDist(t.tx, t.tz, x, z) > DROP_R) dropTile(t);
  if (job && tileDist(job.tx, job.tz, x, z) > DROP_R) abortJob();
  const area = (w, m) => [w[1] * TILE - m, w[2] * TILE - m, w[1] * TILE + TILE + m, w[2] * TILE + TILE + m]; // 這一塊和旁邊 m 公尺
  if (all) { if (job) { while (!job.gen.next().done); job = null; } for (const w of want) if (RG.fileOk(...area(w, 64))) buildTile(w[1], w[2]); return 0; } // 那一區的檔案還沒下載完就先不蓋，下載好會自動補上
  if (!job) { const w = want.find(q => RG.has(...area(q, 64))); if (w) { const hold = {}; job = { k: key(w[1], w[2]), tx: w[1], tz: w[2], hold, gen: buildTileGen(w[1], w[2], hold) }; } } // 只蓋分區資料已經拆開的（js/region.js 每格拆一點）
  return want.length;
};
/* 每個畫面花幾毫秒繼續做區塊 */
W.stepBuild = function (ms) {
  if (!job) return; const t0 = performance.now(); let t1 = t0;
  do {
    const r = job.gen.next(); t1 = W.prof.on ? profStep(r, t1) : performance.now();
    if (r.done) { job = null; return; }
  } while (t1 - t0 < ms);
};
W.ensure = function (x, z) { W.loadAround(x, z, true); };
W.setDay = function (dayF) {
  const n = 1 - dayF; MAT.bld.emissiveIntensity = n * 1.15; MAT.glow.color.setScalar(0.5 + n * 0.5);
  if (MAT.water) MAT.water.envMapIntensity = MAT.waterF.envMapIntensity = 0.32 * (0.3 + 0.7 * dayF); // 反射天空不要太亮，水才會是綠綠灰灰的溪水色
  const pn = Math.max(0, n - 0.3) / 0.7; MAT.pool.opacity = pn * 0.5;
  for (const t of tiles.values()) for (const m of t.meshes) if (m.userData.pool) m.visible = pn > 0.02;
};
let lt = 0, rt = 1, lastUp = 0; W.gap = 1e9;
W.update = function (dt) {
  const s = W.lightState('A'), s2 = W.lightState('B'), code = c => c === 'r' ? 0 : c === 'y' ? 1 : 2; W.uSig.value.set(code(s), code(s2));
  lt -= dt; const p = G.player;
  /* 每格給蓋街景的時間：平常 5 毫秒；開快車追不上（近處還有沒蓋好的）或電腦慢、每格很久的時候，照比例多給一點，不然遠處的房子會突然冒出來 */
  const t0 = performance.now(), real = Math.min(160, t0 - lastUp), ms = G.sim && G.simming ? 50 : W.gap < 420 ? Math.min(26, Math.max(W.gap < 300 ? 9 : 6, real * (W.gap < 300 ? 0.2 : 0.14))) : 5; lastUp = t0; RG.t = t0 / 1000;
  W.furnishTick(dt); if (p) RG.step(p.x, p.z, LOAD_R + 330, ms * 0.2); /* 分區資料比區塊早準備好：每格最多用 1/5 的時間 */
  W.stepBuild(Math.max(1, ms - (performance.now() - t0)));
  if (W.uWT) W.uWT.value = (G.t || 0) % 2000; // 水面波紋：河往下游流、埤塘慢慢飄
  if ((rt -= dt) <= 0 && p) { rt = 1; RG.trim(p.x, p.z, DROP_R + 400, 8, 2); RG.loadAll(); const wt = W.waiting; W.waiting = !RG.fileOk(p.x - 300, p.z - 300, p.x + 300, p.z + 300); if (wt && !W.waiting) W.ensure(p.x, p.z); /* 等到了：附近的街景一次蓋好 */ if (W.waiting && G.started) UI.sub('地圖下載中…（這一區的街景馬上出現）', 1.6); } // 走遠的分區丟掉；還沒下載的區在背景一個一個下載
  if (lt <= 0 && p) { lt = 0.12; W.loadAround(p.x, p.z, false); const c = G.camera ? G.camera.position : p; for (const t of tiles.values()) for (const m of t.meshes) if (m.userData.det) m.visible = Math.hypot(t.x - c.x, t.z - c.z) < 290; }
};
W.tileCount = () => tiles.size;
let ft = 0;
W.furnishTick = function (dt, force) {
  ft -= dt; if (ft > 0 && !force) return; ft = 0.2;
  const p = G.player, c = G.camera ? G.camera.position : p; let made = 0;
  for (const rm of W.rooms) {
    const d = Math.min(Math.hypot(rm.x - p.x, rm.z - p.z), Math.hypot(rm.x - c.x, rm.z - c.z));
    if (!rm.fm && d < 40 && (made < 2 || force)) { rm.furnish(); made++; }
    else if (rm.fm && d > 65) unfurnish(rm);
  }
};
})();
