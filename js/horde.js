'use strict';
/* 一大群殭屍（horde.js，G.horde）。使用者要的是：「怪物數量新增10倍」。
   同時最多：電腦 720 隻、省電畫質 360、手機 240（以前是 72／36／24）。每一隻都用最細的模型會動不了，所以分兩層：
   - 離玩家最近的幾十隻：照舊是 undead.js 的完整殭屍（會撲、抓、咬、倒下、斷腿，每一步即時算）。
   - 其他的是「群體」：同一批模型的精簡版（assets/undead/crowd.bin，tools/undead/crowd.js 做的），同一種一次畫完。
     走路、追人、發呆、爬、倒下的動作，用完整殭屍的同一套骨架先錄好（每一種六種走法），所以姿勢一樣、腳也不會滑。
     走近了就換成完整的那一種，走遠了再換回來：顏色、血、身高、走到哪一步都接得上。
   - 群體一樣會走、會聽聲音、會追玩家和路人、會被槍打、被車撞、被炸飛、天亮化成灰；韋辰、三元、成蓉、王芳附近一樣走不進去。
   - 手機沒有影子：每一隻腳底下都貼一塊柔和的暗影。 */
(function () {
const W = G.world, E = G.ent, UD = G.undead, UM = G.undeadMdl, BM = G.beastMdl; if (!W || !E || !UD || !UM || !UD._) return;
const X = UD._, P = () => G.player, R = U.rand, pick = U.pick, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, PI = Math.PI, min = Math.min, max = Math.max, abs = Math.abs, atan2 = Math.atan2, clamp = U.clamp, sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const phone = () => !!(G.touch && G.touch.on), low = () => phone() || G.quality === 0;
const HD = G.horde = { on: true, list: [], kinds: {}, lod: null, fail: false, ms: 0, drawMs: 0, seq: 0, shown: 0, stats: { spawn: 0, up: 0, down: 0, kill: 0, blast: 0, car: 0, shot: 0, eat: 0 } };
const L = HD.list;
/* 同時最多幾隻完整的（近的） */
HD.cap = () => phone() ? 12 : G.quality === 0 ? 18 : G.quality === 2 ? 40 : G.quality === 3 ? 52 : 28; /* 完整的一隻每格要算 0.09 毫秒、群體的一隻 0.002：量過，28 隻剛好圍滿身邊 8 公尺 */
HD.ready = () => HD.on && !HD.fail && !!HD.lod && Object.keys(HD.kinds).some(k => HD.kinds[k].ok);
HD.count = () => { let c = 0; for (const a of L) if (a.hp > 0) c++; return c; };
const full = () => { let c = 0; for (const n of UD.list) if (!n.und.big && n.hp > 0) c++; return c; };

/* ================= 精簡模型 ================= */
HD.load = function () {
  if (HD.p) return HD.p;
  return HD.p = fetch('assets/undead/crowd.bin?v=1').then(r => { if (!r.ok) throw new Error('crowd ' + r.status); return r.arrayBuffer(); }).then(HD.parse).catch(e => { HD.fail = true; console.warn('怪物群的模型載入失敗，改用原本的數量', e); });
};
HD.parse = function (buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = {};
  for (const id in head.kinds) { o[id] = {}; for (const k in head.kinds[id]) { const [s, l] = head.kinds[id][k]; o[id][k] = new Uint16Array(buf.slice(4 + n + s * 2, 4 + n + (s + l) * 2)); } }
  return HD.lod = o;
};
/* 完整的那幾隻（和大型怪物）走遠一點：換成三角形少的那份，貼圖、骨架、材質都不變 */
HD.geoM = function (def) {
  if (def.geoM !== undefined) return def.geoM; const q = def.A && def.A.low ? { m: def.A.low } /* 載入時磨圓的大型怪物：遠的用沒磨圓的那份 */ : HD.lod && HD.lod[def.id]; if (!q || !q.m) return null;
  const g = new THREE.BufferGeometry(); for (const k in def.geo.attributes) g.setAttribute(k, def.geo.attributes[k]); g.setIndex(new THREE.BufferAttribute(q.m, 1)); g.boundingSphere = def.geo.boundingSphere; g.boundingBox = def.geo.boundingBox; return def.geoM = g;
};
const NEARD = { titan: 46, stair: 15, hound: 24, steed: 26, brute: 26, stilt: 26 };
HD.detail = function (n, u, d) { // undead.js 每格問一次
  const ms = u.inst.mesh, def = u.def; if (u.rig.noLegs || ms.geometry === def.geoC) return; const lim = (NEARD[u.id] || (def.A && def.A.low ? (phone() ? 30 : low() ? 24 : 18) /* 電腦 18 公尺、省電 15.6、手機 12.6：同一個距離並排看不出差別 */ : 15)) * (phone() ? 0.42 : low() ? 0.65 : 1), far = d > (u.lodF ? lim * 0.92 : lim); if (far === !!u.lodF) return;
  if (far) { const g = HD.geoM(def); if (!g) return; u.lodF = true; ms.geometry = g; } else { u.lodF = false; ms.geometry = def.geo; }
};

/* ================= 先把動作錄下來（每一種殭屍一張動作圖） ================= */
const NF = 24, TW = 256, CL = { walk: 0, alert: 6, idle: 12, crawl: 14, fall: 15 }, NC = 18, FALLT = 1.5;
/* 固定的亂數：每一種的六種走法每次都一樣 */
const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
HD.gaits = {};
const gaitsOf = id => HD.gaits[id] || (HD.gaits[id] = (() => { const r = rng(UM.KINDS.indexOf(id) * 7919 + 17), g = []; for (let i = 0; i < 6; i++) g.push(UM.gait(r)); return g; })());
HD.gait = id => UM.KINDS.includes(id) ? pick(gaitsOf(id)) : null;
const FALL = [{ vx: 0, vy: 0.7, vz: -2.7, high: 0.5, spin: 0.5 }, { vx: 0, vy: 0.2, vz: 1.8, buckle: 0.7, high: 0.1, spin: -0.6 }, { vx: 2.2, vy: 0.9, vz: -0.6, high: 0.35, spin: 1.4 }]; // 往後、往前跪倒、往旁邊
function clipInto(K, c) { // 錄第 c 段：24 格，存成「每根骨頭的 3×4 矩陣」
  const def = K.def, nb = def.nb, M = new Float32Array(nb * 16), out = [], cap = r => { const o = new Float32Array(nb * 12); r.skin(M, cap.x, 0, cap.z); for (let b = 0; b < nb; b++) for (let q = 0; q < 3; q++) for (let k = 0; k < 4; k++) o[b * 12 + q * 4 + k] = M[b * 16 + k * 4 + q]; out.push(o); };
  const walk = c < CL.idle, idle = c >= CL.idle && c < CL.crawl, crawl = c === CL.crawl, g = K.gaits[walk ? c % 6 : idle ? (c - CL.idle) * 2 : crawl ? 0 : (c - CL.fall) * 2], r = new UM.Rig(def, { scale: 1, gait: g, gy: () => 0 }); r.place(0, 0, 0); r.twT = 1e9; r.t = 3; r.breath = 0; r.ph = 0;
  const run = (v, dt, al) => { r.alert = al; if (al) r.look = { x: 0, y: 1.5, z: r.z + 6 }; r.twT = 1e9; r.z += v * dt; r.step(dt, v); cap.x = r.x; cap.z = r.z; };
  const loop = (n, ov) => { for (let i = 0; i < ov; i++) { const a = out[n + i], b = out[i], w = i / ov; for (let j = 0; j < b.length; j++) b[j] = a[j] + (b[j] - a[j]) * w; } out.length = n; }; // 頭尾接起來看不出來
  if (walk || crawl) { const v = crawl ? 0.4 : c >= CL.alert ? 1 : 0.75; if (crawl) { r.setMode('crawl', 0); r.phH = 0; } const C = crawl ? 0.62 : g.step * 2, sub = 4, dt = C / v / NF / sub; K.C[c] = C; for (let i = 0; i < NF * sub * 2; i++) run(v, dt, c >= CL.alert && !crawl ? 1 : 0); for (let i = 0; i < NF + 5; i++) { cap(r); for (let j = 0; j < sub; j++) run(v, dt, c >= CL.alert && !crawl ? 1 : 0); } loop(NF, 5); }
  else if (idle) { for (let i = 0; i < 60; i++) run(0, 1 / 30, 0); for (let i = 0; i < NF + 8; i++) { cap(r); for (let j = 0; j < 4; j++) run(0, 1 / 24, 0); } loop(NF, 8); }
  else { const v = 0.7; for (let i = 0; i < 60; i++) run(v, 1 / 60, 0); const x = r.x, z = r.z, a0 = r.z; void a0; cap(r); r.ragdoll(Object.assign({}, FALL[c - CL.fall])); for (let i = 1; i < NF; i++) { for (let j = 0; j < 4; j++) r.step(FALLT / (NF - 1) / 4, 0); cap.x = x; cap.z = z; cap(r); } }
  const D = K.data; out.forEach((o, f) => { D.set(o, ((c * NF + f) * nb * 3) * 4); });
}
/* 貼圖縮小成 64×64，給最遠的那一級當「點的顏色」 */
function texAvg(map) { try { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(map.image, 0, 0, 128, 128); const d = x.getImageData(0, 0, 128, 128).data; return (u, v) => { const cx = clamp(Math.round(u * 128 - 0.5), 0, 127), cy = clamp(Math.round(v * 128 - 0.5), 0, 127); let r = 0, g = 0, b = 0, w = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (clamp(cy + j, 0, 127) * 128 + clamp(cx + i, 0, 127)) * 4, a = d[q + 3] + 1; r += d[q] * a; g += d[q + 1] * a; b += d[q + 2] * a; w += a; } const li = s => Math.pow(s / w / 255, 2.2); return [li(r), li(g), li(b)]; }; } catch (e) { return () => [0.25, 0.25, 0.22]; } }
function geo(K, idx, cap, far) { // 從完整模型拿出用到的點
  const A = K.def.A, d = K.def, mp = new Map(), V = [], I = new Uint16Array(idx.length); for (let i = 0; i < idx.length; i++) { let k = mp.get(idx[i]); if (k === undefined) { k = V.length; mp.set(idx[i], k); V.push(idx[i]); } I[i] = k; }
  const n = V.length, po = new Float32Array(n * 3), no = new Float32Array(n * 3), uv = new Float32Array(n * 2), sk = new Float32Array(n * 4), co = new Float32Array(n * 4), tx = far ? texAvg(d.map) : null, fl = d.map && d.map.flipY === false;
  V.forEach((s, i) => {
    for (let k = 0; k < 3; k++) { po[i * 3 + k] = A.pos[s * 4 + k] / 32767 * d.half + d.c[k]; no[i * 3 + k] = A.nor[s * 4 + k] / (A.nor instanceof Int8Array ? 127 : 32767); }
    const us = A.uv instanceof Uint16Array ? 65535 : A.uv instanceof Int16Array ? 32767 : 255; uv[i * 2] = A.uv[s * 2] / us; uv[i * 2 + 1] = A.uv[s * 2 + 1] / us;
    const o = [0, 1, 2, 3].sort((a, b) => A.sw[s * 4 + b] - A.sw[s * 4 + a]), w0 = A.sw[s * 4 + o[0]], w1 = A.sw[s * 4 + o[1]], t = w0 + w1 || 1; sk[i * 4] = A.si[s * 4 + o[0]]; sk[i * 4 + 1] = A.si[s * 4 + o[1]]; sk[i * 4 + 2] = w0 / t; sk[i * 4 + 3] = w1 / t;
    const cs = 255, q = tx ? tx(uv[i * 2], fl ? uv[i * 2 + 1] : 1 - uv[i * 2 + 1]) : [1, 1, 1]; for (let k = 0; k < 3; k++) co[i * 4 + k] = A.col[s * 4 + k] / cs * q[k]; co[i * 4 + 3] = A.col[s * 4 + 3] / cs;
  });
  const g = new THREE.InstancedBufferGeometry(), B = THREE.BufferAttribute; g.setAttribute('position', new B(po, 3)); g.setAttribute('normal', new B(no, 3)); g.setAttribute('uv', new B(uv, 2)); g.setAttribute('aSk', new B(sk, 4)); g.setAttribute('color', new B(co, 4)); g.setIndex(new B(I, 1));
  for (const k of ['iA', 'iB', 'iC', 'iD']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g;
}
const NOISE = 'float uh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float un(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(uh(i), uh(i + vec2(1.0, 0.0)), f.x), mix(uh(i + vec2(0.0, 1.0)), uh(i + vec2(1.0, 1.0)), f.x), f.y); }';
function material(K, far) { // 和完整殭屍同一套顏色：膚色、衣服、血、晚上補光
  const m = new THREE.MeshLambertMaterial({ map: far ? null : K.def.map, vertexColors: true, alphaTest: far ? 0 : 0.42, side: THREE.DoubleSide }), u = { uBT: { value: K.tex }, uFill: UM.fill, uFar: UM.far, uLift: UM.lift };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = `uniform highp sampler2D uBT; attribute vec4 aSk, iA, iB, iC, iD; varying vec4 vC, vD;${far ? ' varying vec2 vUvH;' : ''}
vec4 hT(float f, float b, int r) { int i = (int(f + 0.5) * ${K.def.nb} + int(b + 0.5)) * 3 + r; return texelFetch(uBT, ivec2(i % ${TW}, i / ${TW}), 0); }
vec4 hR(int r) { return mix(hT(iB.y, aSk.x, r) * aSk.z + hT(iB.y, aSk.y, r) * aSk.w, hT(iB.z, aSk.x, r) * aSk.z + hT(iB.z, aSk.y, r) * aSk.w, iB.w); }
` + s.vertexShader.replace('#include <beginnormal_vertex>', () => 'vec4 h0 = hR(0), h1 = hR(1), h2 = hR(2); float hc = cos(iA.w), hs = sin(iA.w); vec3 hn = vec3(dot(h0.xyz, normal), dot(h1.xyz, normal), dot(h2.xyz, normal)), objectNormal = vec3(hc * hn.x + hs * hn.z, hn.y, hc * hn.z - hs * hn.x);')
      .replace('#include <begin_vertex>', () => `vec4 hp4 = vec4(position, 1.0); vec3 hp = vec3(dot(h0, hp4), dot(h1, hp4), dot(h2, hp4)) * iB.x, transformed = vec3(hc * hp.x + hs * hp.z, hp.y, hc * hp.z - hs * hp.x) + iA.xyz; vC = iC; vD = iD;${far ? ' vUvH = uv;' : ''}`);
    s.fragmentShader = `uniform vec3 uFill; uniform float uFar, uLift; varying vec4 vC, vD;${far ? ' varying vec2 vUvH;' : ''}\n` + NOISE + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', () => `vec2 hu = ${far ? 'vUvH' : 'vUv'}; float uEm = vColor.a; diffuseColor.rgb *= vColor.rgb * (hu.x > 0.5 ? vD.rgb : vC.rgb);
  { float bl = 0.26 + 0.24 * fract(vD.w * 3.7), n1 = un(hu * vec2(38.0, 19.0) + vec2(mod(vD.w * 17.3, 31.0), mod(vD.w * 7.7, 29.0))) * 0.6 + un(hu * vec2(96.0, 48.0) + vec2(mod(vD.w * 7.7, 29.0), mod(vD.w * 17.3, 31.0))) * 0.4; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.006, 0.006), smoothstep(1.0 - bl, 1.12 - bl, n1) * 0.85); }
  if (uLift < 1.0) { float l0 = max(0.002, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))); diffuseColor.rgb *= min(2.4, pow(l0, uLift - 1.0)); }
  if (vC.w > 0.0) { float g = un(hu * vec2(120.0, 60.0)) * 0.7 + un(hu * vec2(300.0, 150.0)) * 0.3; if (g < vC.w) discard; diffuseColor.rgb *= smoothstep(vC.w, vC.w + 0.22, g) * 0.9 + 0.1; }`)
      .replace('#include <emissivemap_fragment>', () => `totalEmissiveRadiance += diffuseColor.rgb * vec3(0.5, 0.56, 0.5) * uEm;
  { float nv = abs(dot(normalize(vViewPosition), normal)), rim = 1.0 - nv, fk = 1.0 + uFar * smoothstep(8.0, 30.0, length(vViewPosition)); totalEmissiveRadiance += diffuseColor.rgb * uFill * fk * (0.25 + 0.75 * nv * nv + 0.6 * rim * rim); }`);
  };
  m.customProgramCacheKey = () => 'horde' + (far ? 'F' : 'N') + K.def.nb; return m;
}
HD.prep = function (id) { // 開始準備一種（完整模型要先載入好）；每次呼叫 bake 做一小段
  if (HD.kinds[id]) return HD.kinds[id]; const def = UM.defs[id] && UM.defs[id].def; if (!def || !HD.lod || !HD.lod[id] || !HD.lod[id].a) return null;
  const tx = NC * NF * def.nb * 3, th = Math.ceil(tx / TW); return HD.kinds[id] = { id, def, gaits: gaitsOf(id), C: [], data: new Float32Array(TW * th * 4), th, c: 0, ok: false };
};
HD.bake = function (K) {
  if (K.ok) return true; if (K.c < NC) { clipInto(K, K.c++); return false; }
  if (!K.tex) { const t = K.tex = new THREE.DataTexture(K.data, TW, K.th, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return false; }
  const cap = phone() ? [70, 200] : [190, 420]; K.m = ['a', 'b'].map((k, i) => { const q = new THREE.Mesh(geo(K, HD.lod[K.id][k], cap[i], !!i), material(K, !!i)); q.frustumCulled = false; q.matrixAutoUpdate = false; q.visible = false; q.castShadow = q.receiveShadow = false; q.name = 'horde_' + K.id + k; G.scene.add(q); return q; }); K.cap = cap;
  return K.ok = true;
};
HD.flush = function (ids) { for (const id of ids || UM.KINDS) { const K = HD.prep(id); if (K) while (!HD.bake(K)); } return HD.ready(); }; // 測試用：一次做完
let bakeT = 0;
function bakeTick() { // 一格只做一小段，不會頓一下
  const q = UD.night; if (!HD.p) HD.load(); if (!HD.lod) return; if (bakeT-- > 0) return; for (const id of (q && q.kinds) || []) { if (!UM.ready(id)) continue; const K = HD.prep(id); if (K && !K.ok) { HD.bake(K); bakeT = low() ? 3 : 1; return; } }
}

/* ================= 一隻群體殭屍 ================= */
const SAFEW = X.SAFE.walk, ANIM = { walk: 0, dead: 1, lie: 2 };
/* 一大群裡同一種會有很多隻：衣服換十三種顏色（都是穿舊、洗過的顏色）、膚色八種，再加深淺、身高、血跡，站在一起才不會像複製的 */
const CLOTH = [[1, 1, 1], [1.14, 0.96, 0.78], [0.5, 0.62, 0.92], [0.46, 0.48, 0.5], [0.66, 0.84, 0.6], [1.02, 0.56, 0.5], [1.22, 1.2, 1.12], [0.76, 0.64, 0.92], [0.56, 0.86, 0.9], [1.14, 0.98, 0.56], [0.94, 0.66, 0.78], [0.74, 0.6, 0.48], [0.62, 0.72, 0.8]], SKIN = [[1, 1, 1], [0.92, 1.04, 0.94], [0.86, 0.96, 1.1], [1.14, 1.04, 0.78], [0.7, 0.74, 0.68], [1.1, 0.92, 0.88], [0.8, 0.94, 0.78], [0.94, 0.86, 0.98]];
const cyc1 = {}, turn = (k, A) => { let q = cyc1[k]; if (!q || !q.length) { q = cyc1[k] = A.slice(); for (let i = q.length - 1; i > 0; i--) { const j = U.randi(0, i), t = q[i]; q[i] = q[j]; q[j] = t; } } return q.pop(); }; /* 輪流拿，全部用過一輪才重複：同一種站在一起時顏色不會一樣 */
function body(id, v) { v = v || {}; const s = turn('s' + id, SKIN), b = R(0.82, 1.08), c = turn('c' + id, CLOTH), d = R(0.78, 1.12); return { scale: R(0.94, 1.05), skin: s.map(x => x * b), cloth: c.map(x => x * d), seed: Math.random() * 100 }; }
HD.add = function (id, x, z, yaw, o) {
  const K = HD.kinds[id]; if (!K || !K.ok) return null; o = o || {}; const b = o.b || body(id);
  const a = { id, K, x, z, y: X.surf(x, z), yaw: yaw === undefined ? R(0, 6.283) : yaw, b, g: o.g === undefined ? U.randi(0, 5) : o.g, ph: o.ph === undefined ? Math.random() : o.ph, sp: o.sp || R(0.6, 1.15) * (id === 'old' ? 0.85 : id === 'girl' ? 1.1 : 1), hp: o.hp || Math.round(R(62, 118) * (id === 'fat' ? 1.5 : id === 'worker' ? 1.15 : id === 'old' ? 0.8 : 1)), st: o.lie ? ANIM.lie : ANIM.walk, cr: !!o.crawl, lieT: o.lie || 0, f: o.f === undefined ? 2 : o.f, goal: null, wan: null, al: 0, idle: 0, think: R(0, 0.8), c0: -1, c1: -1, tr: 0, v: 0, gone: o.pop ? 0 : 0.95, gv: -1.3, t: 0, dP: 1e3, stuck: 0, vx: 0, vz: 0, vy: 0, h: 0, i: HD.seq++ };
  if (a.cr) a.sp *= 0.42; a.lx = a.x; a.lz = a.z; L.push(a); if (!o.keep) { HD.stats.spawn++; UD.stats.spawn++; } return a;
};
const drop = a => { const i = L.indexOf(a); if (i >= 0) { L[i] = L[L.length - 1]; L.pop(); } a.removed = true; };
HD.remove = drop;
HD.clear = function () { L.length = 0; for (const k in HD.kinds) { const K = HD.kinds[k]; if (K.m) for (const m of K.m) { m.geometry.instanceCount = 0; m.visible = false; } } if (blob) blob.count = 0; };

/* ---------- 換成完整的／換回群體 ---------- */
HD.up = function (a, why) {
  if (a.removed || a.hp <= 0) return null; const b = a.b, K = a.K, g = K.gaits[a.g], lie = a.st === ANIM.lie;
  const n = UD.make(a.id, a.x, a.z, a.yaw, { v: { scale: b.scale, skin: b.skin, cloth: b.cloth, seed: b.seed, gait: g }, crawl: a.cr ? 'legs' : 0, lie: lie ? R(8, 30) : 0 }); if (!n) return null; UD.stats.spawn--; drop(a); HD.stats.up++;
  const u = n.und, r = u.rig; n.hp = a.hp; n.hpMax = max(n.hpMax, a.hp); u.sp = a.cr ? a.sp / 0.62 : a.sp; u.horde = a.g; u.keepT = G.t + (why === 'shot' ? 8 : 1.5); if (a.goal) u.seen = { x: a.goal.x, z: a.goal.z, t: G.t, heard: !a.goal.sure }; else if (a.wan) u.wander = { x: a.wan.x, z: a.wan.z, t: 12 }; u.senseT = why ? 0 : R(0, 0.3); if (a.leave) u.leave = true;
  if (!lie && !a.cr && a.v > 0.05) { const C = K.C[a.g] * b.scale, v = max(0.3, a.v), N = 7, dt = C / v / N, s = sin(a.yaw), c = cos(a.yaw); r.place(a.x - s * C, a.z - c * C, a.yaw); r.ph = a.ph; for (let i = 0; i < N; i++) { r.x += s * C / N; r.z += c * C / N; r.alert = a.al > G.t ? 1 : 0; for (let q = 0; q < 2; q++) r.step(dt / 2, v); } r.x = a.x; r.z = a.z; r.ph = a.ph; u.lx = a.x; u.lz = a.z; u.ms = v; } // 先在後面走一步，腳的位置就接得上
  if (a.gone > 0.02) { u.popK = a.gone; } UM.sync(u.inst); return n;
};
const okDown = (n, u) => n.hp > 0 && !u.big && u.st === 'wander' && !u.atk && !u.still && !u.push && (u.rig.mode === 'stand' || u.rig.mode === 'crawl') && !u.rig.noLegs && !u.rig.act && u.burnT === undefined && !(u.keepT > G.t) && !(G.t - (u.dmgT || -99) < 14) && !(u.upT < 1 && u.upK) && !(G.prey && G.prey.t === n) && !n.air && HD.kinds[u.id] && HD.kinds[u.id].ok;
HD.down = function (n) {
  const u = n.und, K = HD.kinds[u.id], v = u.inst.v, gi = max(0, K.gaits.indexOf(u.rig.g)), cr = u.rig.mode === 'crawl';
  const a = HD.add(u.id, n.x, n.z, n.yaw, { b: { scale: v.scale, skin: v.skin, cloth: v.cloth, seed: v.seed }, g: gi, ph: u.rig.ph, sp: cr ? u.sp * 0.62 : u.sp, hp: n.hp, crawl: cr, pop: true, keep: true }); if (!a) return null; if (cr) a.sp = u.sp * 0.62; a.v = abs(u.ms || 0); a.al = u.tgt || (u.seen && !u.seen.heard) ? G.t + 3 : 0; if (u.seen) a.goal = { x: u.seen.x, z: u.seen.z, t: G.t + 12 }; a.leave = u.leave; a.lv = u.leave; HD.stats.down++; UD.remove(n); return a;
};
let swT = 0;
function swap(dt) { // 最近的換成完整的、走遠的換回群體
  if ((swT -= dt) > 0) return; swT = 0.12; const p = P(), cap = HD.cap(), rin = low() ? 22 : 34, rout = rin + 8; let c = full();
  const A = [], F = []; for (const a of L) if (a.hp > 0 && a.dP < rin + 8) A.push(a); for (const n of UD.list) { const u = n.und; if (u.big || !okDown(n, u)) continue; F.push(n); } A.sort((a, b) => a.dP - b.dP); F.sort((a, b) => b.und.dP - a.und.dP);
  let k = p.veh && abs(p.veh.speed) > 6 ? 6 : 3, fi = 0; while (k > 0 && fi < F.length && F[fi].und.dP > rout) { HD.down(F[fi++]); c--; k--; }
  k = p.veh && abs(p.veh.speed) > 6 ? 6 : 3; for (const a of A) { if (k <= 0) break; if (a.st === ANIM.lie && a.dP > 12) continue; if (c < cap) { if (a.dP > rin) break; HD.up(a); c++; k--; } else if (fi < F.length && F[fi].und.dP > a.dP + 4) { HD.down(F[fi++]); HD.up(a); k--; } else break; }
}
/* 別的地方需要牠是完整的（被瞄準、被打到、撲到人）：一定換 */
const must = (a, why) => HD.up(a, why || 'shot');

/* ================= 走路、找目標 ================= */
const CS = 1.4, HN = 2048, hd = new Int32Array(HN), nx = [], hk = (i, j) => ((i * 73856093) ^ (j * 19349663)) & (HN - 1); let GL = [], gT = 0;
function grid() { hd.fill(-1); GL = L.filter(a => a.hp > 0); for (const n of UD.list) if (n.hp > 0 && n.und.st !== 'down') GL.push(n); for (let i = 0; i < GL.length; i++) { const a = GL[i], k = hk(Math.floor(a.x / CS), Math.floor(a.z / CS)); nx[i] = hd[k]; hd[k] = i; } }
let VL = [], vT = 0, ri = 0, cyc = 0; HD.pf = [0, 0, 0, 0, 0]; /* 每一段花的時間：準備、走路、碰撞、車子和找人、換裝 */
const badAt = (x, z) => UD.nearReal(x, z, SAFEW) || !!UD.roomAt(x, z);
function settle(a) { // 撞牆、車子、彼此：輪流算，一隻大約每 0.15 秒一次
  const ox = a.lx, oz = a.lz, hit = W.collide(a, 0.3); if (badAt(a.x, a.z) || W.groundY(a.x, a.z) > 0.6) { if (badAt(ox, oz)) { const c = W.curbNear(a.x, a.z, 40, 0); a.goal = { x: c.x, z: c.z, t: G.t + 4 }; a.lx = a.x; a.lz = a.z; return; } /* 已經在裡面了：自己走出來 */ a.x = ox; a.z = oz; a.wan = null; a.goal = null; a.yaw += PI * R(0.7, 1.3); a.stuck = 0; return; }
  for (const v of VL) { const dx = v.x - a.x, dz = v.z - a.z; if (dx > 8 || dx < -8 || dz > 8 || dz < -8 || (v.y || 0) > 2) continue; if (abs(v.speed) < 3) E.pushOut(a, 0.3, v); }
  const ci = Math.floor(a.x / CS), cj = Math.floor(a.z / CS); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let q = hd[hk(i, j)]; q >= 0; q = nx[q]) { const b = GL[q]; if (b === a) continue; const dx = a.x - b.x, dz = a.z - b.z, rr = 0.62 + (b.und && b.und.big ? b.und.rad : 0), d2 = dx * dx + dz * dz; if (d2 > rr * rr || d2 < 1e-6) continue; const d = Math.sqrt(d2), k = (rr - d) / d * 0.35; a.x += dx * k; a.z += dz * k; }
  if (a.dP < 9 && UD.offCam) UD.offCam(a, a, 0.15); /* 不站在鏡頭前面擋畫面 */
  if (badAt(a.x, a.z)) { a.x = ox; a.z = oz; } /* 不會被同伴擠進店裡 */
  a.y = X.surf(a.x, a.z); const mv = hyp(a.x - ox, a.z - oz); if (hit && mv < 0.04 && a.v > 0.1) { if (++a.stuck > 4) { a.stuck = 0; a.goal = null; a.wan = { x: a.x + R(-9, 9), z: a.z + R(-9, 9), t: G.t + R(3, 6) }; } } else a.stuck = max(0, a.stuck - 1); a.lx = a.x; a.lz = a.z;
}
const wantP = p => !p.dead && !p.room && !p.skip && !G.busy && !p.swim && p.y < 4.5 && !UD.nearReal(p.x, p.z, SAFEW + 1);
function think(a, p, canP) {
  a.think = R(0.5, 1) * (a.dP > 70 ? 1.8 : 1); const d = a.dP;
  if (a.st === ANIM.lie) { if (d < 5 && !p.dead) must(a, 'wake'); return; }
  if (a.leave) { a.goal = null; a.wan = { x: a.x * 2 - p.x, z: a.z * 2 - p.z, t: G.t + 9 }; return; }
  if (canP && d < (p.crouch ? 10 : p.veh ? 34 : 28) && (d < 4 || !W.segHit(a.x, a.z, p.x, p.z))) { a.goal = { x: p.x, z: p.z, t: G.t + 6, sure: true }; a.al = G.t + 2.2; return; } // 看到玩家
  let h = null, hdm = 1e9; for (const q of UD.noises) { if (G.t - q.t > 4) continue; const e = hyp(q.x - a.x, q.z - a.z); if (e < q.r && e < hdm) { hdm = e; h = q; } } if (h) { const e = min(9, 1 + hdm * 0.2); a.goal = { x: h.x + R(-e, e), z: h.z + R(-e, e), t: G.t + R(14, 26) }; a.al = G.t + R(2, 5); a.idle = 0; return; } // 聽到聲音
  if (a.goal && (a.goal.t < G.t || hyp(a.goal.x - a.x, a.goal.z - a.z) < 1.5)) { a.goal = null; a.idle = R(0.5, 2.5); }
  if (!a.goal && a.idle <= 0 && (!a.wan || a.wan.t < G.t || hyp(a.wan.x - a.x, a.wan.z - a.z) < 1.5)) { // 沿著街慢慢晃；有些會慢慢往玩家這邊飄
    if (Math.random() < 0.3 && !a.cr) a.idle = R(1.5, 6); const drift = canP && Math.random() < (HD.hz ? 0.8 : 0.48), an = drift ? atan2(p.x - a.x, p.z - a.z) + R(-0.7, 0.7) : a.yaw + R(-1.1, 1.1), q = R(9, 22), c = W.curbNear(a.x + sin(an) * q, a.z + cos(an) * q, 26, R(-1.5, 2.2)); a.wan = { x: c.x, z: c.z, t: G.t + R(12, 26) };
  }
}
/* 每一格：每一隻都往前走一點、換動作 */
function move(dt, p) {
  const canP = wantP(p); for (let i = L.length - 1; i >= 0; i--) {
    const a = L[i], dx = a.x - p.x, dz = a.z - p.z; a.dP = Math.sqrt(dx * dx + dz * dz); a.t += dt;
    if (a.gv && a.hp > 0) { a.gone += a.gv * dt; if (a.gone <= 0) { a.gone = 0; a.gv = 0; } }
    if (a.hp <= 0) { if (a.h > 0 || a.vy > 0) { a.vy -= 11 * dt; a.h = max(0, a.h + a.vy * dt); } const k = Math.exp(-dt * (a.h > 0 ? 0.6 : 5)); if (a.vx || a.vz) { const ox = a.x, oz = a.z; a.x += a.vx * dt; a.z += a.vz * dt; a.vx *= k; a.vz *= k; if (W.collide(a, 0.25)) { a.vx *= 0.3; a.vz *= 0.3; } if (UD.roomAt(a.x, a.z)) { a.x = ox; a.z = oz; a.vx = a.vz = 0; } a.y = X.surf(a.x, a.z); if (abs(a.vx) + abs(a.vz) < 0.05) a.vx = a.vz = 0; }
      if (a.pool && a.t > 1.5) { a.pool = false; const V = G.vfx; if (V && V.decal && a.dP < 60) V.decal('pool', a.x, 0, a.z, { size: 0.1, grow: R(0.5, 0.8), gt: 8, life: 40, tint: [0.34, 0.36, 0.4] }); }
      if (a.t > a.wait) { a.gone += dt / 2.4; if (a.gone >= 1) drop(a); } continue; }
    if (a.burnT !== undefined && (a.burnT -= dt) <= 0) { kill(a, R(-1, 1), R(-1, 1), 0.2, null, 1.2); continue; }
    if ((a.think -= dt) <= 0) { think(a, p, canP); if (a.removed) continue; }
    if (a.st === ANIM.lie) continue; a.idle = max(0, a.idle - dt); const g = a.burnT !== undefined ? null : a.goal || (a.idle > 0 ? null : a.wan); let v = 0;
    if (g) { const w = U.angDiff(a.yaw, atan2(g.x - a.x, g.z - a.z)), tr = (a.cr ? 1.1 : 1.9) * dt; a.yaw += clamp(w, -tr, tr); v = a.sp * (a.al > G.t ? 1.12 : 0.85) * max(0.15, cos(min(1.45, abs(w)))); if (a.goal && a.goal.sure && a.dP < 4.2) v = 0; /* 外圈等著 */ }
    a.v += (v - a.v) * min(1, dt * 6); if (a.v > 0.02) { a.x += sin(a.yaw) * a.v * dt; a.z += cos(a.yaw) * a.v * dt; const C = a.K.C[a.cr ? CL.crawl : a.g] * a.b.scale; a.ph += a.v * dt / C; if (a.ph >= 1) a.ph -= 1; } else a.ph = (a.ph + dt / 4) % 1;
    const cl = a.cr ? CL.crawl : a.v < 0.12 ? CL.idle + (a.g & 1) : (a.al > G.t ? CL.alert : CL.walk) + a.g; if (cl !== a.c1) { a.c0 = a.c1; a.c1 = cl; a.tr = a.c0 < 0 ? 0 : 1; } if (a.tr > 0) a.tr = max(0, a.tr - dt / 0.4);
  }
}
/* 倒下：轉到被打的方向，挑一種倒法 */
function kill(a, dx, dz, pow, by, wait, gun) {
  if (a.hp <= 0) return; a.hp = 0; a.t = 0; a.st = ANIM.dead; a.tr = 0; a.burnT = undefined; const d = hyp(dx, dz) || 1; dx /= d; dz /= d; const an = atan2(dx, dz), rel = abs(U.angDiff(a.yaw, an)); if (rel > 1.9) { a.f = 0; a.yaw = an + PI + R(-0.3, 0.3); } else if (rel < 1.1) { a.f = 1; a.yaw = an + R(-0.3, 0.3); } else { a.f = 2; a.yaw = an - PI / 2 + R(-0.3, 0.3); }
  a.vx = dx * pow; a.vz = dz * pow; a.vy = pow > 2.5 ? min(6, 1 + pow * 0.45) : 0; a.h = a.vy ? 0.01 : 0; a.gone = 0; a.gv = 0; a.wait = wait === undefined ? (L.length > 300 ? 8 : 13) : wait; a.pool = wait === undefined; HD.stats.kill++;
  if (a.dP < 55 && wait === undefined) { if (HD.bl === undefined || G.t - HD.bl > 0.05) { HD.bl = G.t; X.bleed({}, a.x, a.y + 1.1, a.z, dx, dz, 45, false); } X.snd('die', a, { v: 0.4 }); }
  if (by === 'player') { UD.kills++; UD.stats.kills++; if (G.pickups.length < 34) X.drop(a); }
}
HD.kill = kill;

/* ================= 被打：槍、爆炸、車 ================= */
{ const f0 = E.fireRay; E.fireRay = function (ox, oy, oz, dx, dy, dz, range, minT) {
  const h = f0.apply(this, arguments); if (!L.length) return h; let bt = h.t, b = null; const hz = hyp(dx, dz);
  for (const a of L) { if (a.hp <= 0) continue; const ex = a.x - ox, ez = a.z - oz, s = a.b.scale, lo = a.st === ANIM.lie || a.cr; if (hz > 0.05) { const t = (ex * dx + ez * dz) / hz; if (t < -1 || t > bt * hz + 1.2 || abs(ex * dz - ez * dx) / hz > (lo ? 1.1 : 0.55)) continue; } else if (ex * ex + ez * ez > 1.5) continue; const c = cos(a.yaw), q = sin(a.yaw), t = lo ? UM.rayCap(ox, oy, oz, dx, dy, dz, a.x - q * 0.7, a.y + 0.2, a.z - c * 0.7, a.x + q * 0.7, a.y + 0.25, a.z + c * 0.7, 0.24 * s) : UM.rayCap(ox, oy, oz, dx, dy, dz, a.x, a.y + 0.25, a.z, a.x + q * 0.06, a.y + 1.62 * s, a.z + c * 0.06, 0.23 * s); if (t > (minT || 0) && t < bt) { bt = t; b = a; } }
  if (!b) return h; const s = b.b.scale, y = oy + dy * bt - b.y, n = must(b); if (!n) return h; const q = n.und.rig.ray(ox, oy, oz, dx, dy, dz, bt + 1.2), part = q ? q.part : y > 1.4 * s ? 'head' : y > 0.75 * s ? 'torso' : 'legL', t = q ? q.t : bt; HD.stats.shot++;
  n.und.hit = { part, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t }; n.und.hitTick = G.tickN; return { t, npc: n, head: part === 'head', part };
}; }
/* 爆炸：最近的十幾隻換成完整的（照原本的算法炸飛），其他的直接倒下 */
HD.blast = function (x, z, RR, D, byP) {
  if (!L.length) return 0; const C = []; for (const a of L) { if (a.hp <= 0) continue; const d = hyp(a.x - x, a.z - z); if (d < RR && (d < RR * 0.35 || !W.segHit(x, z, a.x, a.z))) C.push([d, a]); } C.sort((p, q) => p[0] - q[0]);
  const room = max(0, min(low() ? 5 : 12, HD.cap() + 10 - full())); C.forEach(([d, a], i) => { if (i < room) { must(a); return; } const k = 1 - d / RR; if (D * (0.22 + 0.78 * k) > a.hp || k > 0.35) kill(a, a.x - x, a.z - z, 3 + 9 * k, byP ? 'player' : null); else { a.hp -= D * 0.3; a.al = G.t + 4; } HD.stats.blast++; }); return C.length;
};
{ const A = G.arms; if (A && A.blast) { const b0 = A.blast; A.blast = function (x, y, z, RR, D, owner) { if (y < 8) HD.blast(x, z, RR, D, owner === 'player'); return b0.apply(this, arguments); }; } }
/* 車子爆炸：entities.js 的 explode 自己會叫 HD.blast */
/* 日輪刀的劍氣、招式（bladefx.js）掃到的：f(隻) 回傳掃到沒有。先換成完整的（會飛出去、流血），太多隻的時候其餘的直接砍倒 */
HD.cut = function (f, dx, dz, pow) { let k = 0; for (let i = L.length - 1; i >= 0; i--) { const a = L[i]; if (!a || a.hp <= 0 || !f(a)) continue; k++; if (full() < HD.cap() + 12) must(a); else kill(a, dx + R(-0.4, 0.4), dz + R(-0.4, 0.4), pow || 7, 'player'); } return k; };
/* 車子：撞進一大群裡。玩家附近的換成完整的，讓原本的撞人算法處理；遠處的直接撞倒 */
function cars() {
  for (const v of VL) { const sp = abs(v.speed || 0); if (sp < 3 || (v.y || 0) > 2 || v.spec.boat || v.spec.heli && v.y > 1) continue; const fx = sin(v.yaw), fz = cos(v.yaw), hl = v.spec.len / 2 + 0.35, hw = v.spec.wid / 2 + 0.35, me = v === P().veh, ah = me ? hl + sp * 0.12 : hl, R0 = (ah + 1) ** 2 + 4;
    for (let i = L.length - 1; i >= 0; i--) { const a = L[i]; if (!a || a.hp <= 0) continue; const dx = a.x - v.x, dz = a.z - v.z; if (dx * dx + dz * dz > R0) continue; const lz = dx * fx + dz * fz, lx = dx * fz - dz * fx; if (lz > ah || lz < -hl || abs(lx) > hw) continue;
      if (me || (a.dP < 40 && full() < HD.cap() + 8)) { must(a, 'car'); continue; } kill(a, fx + fz * Math.sign(lx) * 0.5, fz - fx * Math.sign(lx) * 0.5, min(9, sp * 0.6), v.driver === 'player' ? 'player' : null); v.speed *= 0.94; HD.stats.car++; if (a.dP < 70) Sfx.punch(Sfx.vol(a.x, a.z)); } }
}
/* 路人、警察、幫派：看得到遠處的群體；群體會追他們，碰到了就換成完整的去咬 */
HD.foe = function (o, r, arm) { let b = null, bd = r; for (const a of L) { if (a.hp <= 0 || a.st === ANIM.lie) continue; const dx = a.x - o.x, dz = a.z - o.z; if (dx > bd || dx < -bd || dz > bd || dz < -bd) continue; const d = hyp(dx, dz); if (d < bd) { bd = d; b = a; } } if (!b) return null; return arm && full() < HD.cap() + 8 ? must(b) : arm ? null : b; };
let hT = 0;
function hunt(dt) {
  if ((hT -= dt) > 0) return; hT = 0.3; const p = P(); for (const o of G.npcs) { if (o.und || o.hp <= 0 || o.indoor || o.type === 'giver' || o.mission || hyp(o.x - p.x, o.z - p.z) > 120 || X.isReal(o)) continue; let n = 0; for (const a of L) { if (a.hp <= 0 || a.st === ANIM.lie || a.leave) continue; const dx = o.x - a.x, dz = o.z - a.z, d2 = dx * dx + dz * dz; if (d2 > 150) continue; if (d2 < 5 && full() < HD.cap() + 8) { const m = must(a, 'eat'); if (m) { m.und.tgt = o; m.und.seen = { x: o.x, z: o.z, t: G.t }; HD.stats.eat++; } break; } a.goal = { x: o.x, z: o.z, t: G.t + 4 }; a.al = G.t + 2; if (++n > 7) break; } }
}

/* ================= 出沒：晚上一小群一小群走出來（undead.js 的 director 呼叫） ================= */
HD.range = () => phone() ? [18, 64, 98] : low() ? [23, 86, 118] : [24, 100, 134]; /* 近一點、密一點：站在街上就看得到一大群 */
const kindOf = (ids, x, z) => { const C = {}; for (const a of L) C[a.id] = (C[a.id] || 0) + (hyp(a.x - x, a.z - z) < 12 ? 6 : 1); for (const n of UD.list) if (!n.und.big && n.hp > 0) C[n.und.id] = (C[n.und.id] || 0) + (n.und.dP < 14 ? 5 : 1); let b = ids[0], m = 1e9; for (const k of ids) { const v = (C[k] || 0) + Math.random() * 3; if (v < m) { m = v; b = k; } } return b; }; // 哪一種最少就出哪一種：十種平均，旁邊不會站著一樣的
HD.spawn = function (hz) { // 一次一小群，同一個角落出來
  const p = P(), Z = HD.range(), ids = ((UD.night && UD.night.kinds) || UM.KINDS).filter(k => HD.kinds[k] && HD.kinds[k].ok); if (!ids.length) return 0; const fast = p.veh && abs(p.veh.speed) > 6, s = UD.spot(fast ? 55 : Z[0], hz && !fast ? Z[1] * 0.8 : Z[1], 0.5); if (!s) return 0;
  const N = U.randi(3, 8), an = R(0, 6.283), gl = hz || Math.random() < 0.55 ? { x: p.x + R(-12, 12), z: p.z + R(-12, 12) } : null; let k = 0;
  for (let i = 0; i < N * 2 && k < N; i++) { const a = R(0, 6.283), d = i ? R(0.7, 5) : 0, q = { x: s.x + cos(a) * d, z: s.z + sin(a) * d }; W.collide(q, 0.35); if (hyp(q.x - s.x, q.z - s.z) > 7 || W.hitsSolid(q.x, q.z, 0.3) || UD.roomAt(q.x, q.z) || W.groundY(q.x, q.z) > 0.6 || UD.nearReal(q.x, q.z, X.SAFE.spawn)) continue; const e = hyp(q.x - p.x, q.z - p.z); if (e < Math.max(13.5, Z[0] * 0.7) || (e < 56 && !X.hid(q.x, q.z, 0))) continue;
    const c = Math.random(), b = HD.add(kindOf(ids, q.x, q.z), q.x, q.z, an + R(-0.9, 0.9), c < 0.07 ? { crawl: true } : c < 0.13 ? { lie: 1 } : null); if (!b) break; k++; if (gl && b.st === ANIM.walk) b.goal = { x: gl.x + R(-5, 5), z: gl.z + R(-5, 5), t: G.t + R(20, 45) }; }
  return k;
};
let spT = 0;
HD.direct = function (dt, hz, target) { // 數量不夠就補
  HD.hz = hz; const p = P(), Z = HD.range(); for (let i = L.length - 1; i >= 0; i--) if (L[i].dP > Z[2] || (L[i].hp <= 0 && L[i].dP > 90)) drop(L[i]); if ((spT -= dt) > 0 || (p.y > 6 && !p.veh)) return; const c = UD.count(), kr = (UD.night && UD.night.kinds || UM.KINDS).length, ks = Object.keys(HD.kinds).filter(k => HD.kinds[k].ok).length; if (ks < kr) target = min(target * ks / kr, 4 * ks * ks); if (c >= target) { spT = 0.4; return; } /* 模型是一種一種載入的：先不要讓前兩種站滿街 */ const lack = target - c, fast = p.veh && abs(p.veh.speed) > 6; spT = hz || fast || lack > 200 ? 0.08 : 0.22; HD.spawn(hz);
};
HD.leave = function () { let k = 0; for (let i = L.length - 1; i >= 0; i--) { const a = L[i]; if (a.lv === undefined) a.lv = a.leave = Math.random() < 0.8; if (a.leave && k < 3 && a.dP > 26 && (a.dP > 80 || X.hid(a.x, a.z, a.y))) { drop(a); k++; } } };
HD.dawn = function () { for (let i = L.length - 1; i >= 0; i--) { const a = L[i]; if (a.hp <= 0) continue; if (a.dP > 70 || X.hid(a.x, a.z, a.y)) drop(a); else a.burnT = R(0.3, 9); } };

/* ================= 畫 ================= */
const FR = new THREE.Frustum(), PM = new THREE.Matrix4(), SP = new THREE.Sphere(new THREE.Vector3(), 2.4) /* 留一點邊：轉頭轉得很快時，畫面邊緣的不會突然冒出來 */; let blob = null, BM4 = null;
function blobs() { // 腳底下柔和的暗影：一張貼圖，全部一次畫完
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); if (x && x.createRadialGradient) { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.78)'); g.addColorStop(0.4, 'rgba(0,0,0,0.5)'); g.addColorStop(0.75, 'rgba(0,0,0,0.13)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-PI / 2); blob = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), phone() ? 140 : 320); blob.frustumCulled = false; blob.renderOrder = 2; blob.count = 0; blob.name = 'horde_blob'; blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(blob); BM4 = blob.instanceMatrix.array;
}
function put(B, i, x, y, z, yaw, w, l) { const o = i * 16, c = cos(yaw), s = sin(yaw); B[o] = c * w; B[o + 1] = 0; B[o + 2] = -s * w; B[o + 3] = 0; B[o + 4] = 0; B[o + 5] = 1; B[o + 6] = 0; B[o + 7] = 0; B[o + 8] = s * l; B[o + 9] = 0; B[o + 10] = c * l; B[o + 11] = 0; B[o + 12] = x; B[o + 13] = y + 0.015; B[o + 14] = z; B[o + 15] = 1; }
/* 一隻現在是動作圖的第幾格 */
function frames(a, o) {
  if (a.hp <= 0 || a.st === ANIM.lie) { const b = (CL.fall + a.f) * NF, q = a.st === ANIM.lie ? NF - 1 : min(NF - 1, a.t / FALLT * NF), f = Math.floor(q); o[0] = b + f; o[1] = b + min(NF - 1, f + 1); o[2] = q - f; return; }
  const q = a.ph * NF, f = Math.floor(q) % NF; if (a.tr > 0) { const w = 1 - a.tr; o[0] = a.c0 * NF + f; o[1] = a.c1 * NF + f; o[2] = w * w * (3 - 2 * w); return; } const b = max(0, a.c1) * NF; o[0] = b + f; o[1] = b + (f + 1) % NF; o[2] = q - Math.floor(q);
}
const FO = [0, 0, 0];
HD.draw = function () {
  const c = G.camera; if (!c) return; if (!blob) blobs(); const p = c.position, near = phone() ? 15 : low() ? 30 : G.quality >= 2 ? 52 : 42, farD = phone() ? 125 : 175; c.updateMatrixWorld(); PM.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse.copy(c.matrixWorld).invert()); FR.setFromProjectionMatrix(PM);
  for (const k in HD.kinds) HD.kinds[k].n = [0, 0]; let nb = 0, shown = 0; const bmax = blob.instanceMatrix.count, bd = low() ? 34 : 58;
  for (const a of L) {
    const dx = a.x - p.x, dz = a.z - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d > farD) continue; SP.center.set(a.x, a.y + 0.9, a.z); if (!FR.intersectsSphere(SP)) continue; const K = a.K; let q = d < near ? 0 : 1; if (!q && K.n[0] >= K.cap[0]) q = 1; const i = K.n[q]; if (i >= K.cap[q]) continue; K.n[q]++; shown++;
    const t = K.m[q].geometry.attributes, A = t.iA.array, B = t.iB.array, C = t.iC.array, D = t.iD.array, o = i * 4, b = a.b; frames(a, FO); A[o] = a.x; A[o + 1] = a.y + a.h; A[o + 2] = a.z; A[o + 3] = a.yaw; B[o] = b.scale; B[o + 1] = FO[0]; B[o + 2] = FO[1]; B[o + 3] = FO[2]; C[o] = b.skin[0]; C[o + 1] = b.skin[1]; C[o + 2] = b.skin[2]; C[o + 3] = max(0, a.gone); D[o] = b.cloth[0]; D[o + 1] = b.cloth[1]; D[o + 2] = b.cloth[2]; D[o + 3] = b.seed;
    if (d < bd && nb < bmax && a.gone < 0.5 && a.h < 0.3) { const ly = a.hp <= 0 ? sat(a.t) : a.st === ANIM.lie || a.cr ? 1 : 0; put(BM4, nb++, a.x, a.y, a.z, a.yaw, 1.05 + ly * 0.25, 1.15 + ly * 1.1); }
  }
  for (const n of UD.list) { const u = n.und; if (u.big || nb >= bmax || u.gone > 0.5 || !(u.dP < bd) || !u.see) continue; const ly = u.rig.mode === 'rag' || u.st === 'play' || u.rig.mode === 'crawl' || u.st === 'down' ? 1 : 0, r = u.rig.p; put(BM4, nb++, ly ? (r[0] + r[15]) / 2 : n.x, n.y, ly ? (r[2] + r[17]) / 2 : n.z, ly ? atan2(r[15] - r[0], r[17] - r[2]) : n.yaw, 1.05 + ly * 0.2, 1.15 + ly * 0.9); }
  for (const k in HD.kinds) { const K = HD.kinds[k]; if (!K.m) continue; for (let q = 0; q < 2; q++) { const m = K.m[q], n = K.n[q], g = m.geometry; m.visible = n > 0; g.instanceCount = n; if (n) for (const s of ['iA', 'iB', 'iC', 'iD']) { const t = g.attributes[s]; t.updateRange.offset = 0; t.updateRange.count = n * 4; t.needsUpdate = true; } } }
  blob.count = nb; blob.visible = nb > 0; if (nb) { blob.instanceMatrix.updateRange.offset = 0; blob.instanceMatrix.updateRange.count = nb * 16; blob.instanceMatrix.needsUpdate = true; } HD.shown = shown;
};

/* ================= 每格 ================= */
let sT = 0;
HD.tick = function (dt) {
  if (!UD.on || !UD.want || G.started === false) { if (L.length) HD.clear(); return; } if (UD.night || (X.dark() && !UD.manual)) bakeTick(); if (!HD.p && G.clock > 19.2 && G.clock < 20) HD.load();
  if (!L.length) { if (blob && (blob.count || UD.list.length)) HD.draw(); return; }
  const t0 = performance.now(), p = P(); if ((vT -= dt) <= 0) { vT = 0.25; VL = G.vehicles.filter(v => !v.removed && !v.dead && abs(v.x - p.x) < 170 && abs(v.z - p.z) < 170); } if ((gT -= dt) <= 0) { gT = 0.09; grid(); }
  const F = HD.pf, tm = performance.now.bind(performance); let t = t0, t2 = tm(); F[0] += (t2 - t - F[0]) * 0.05; t = t2; move(dt, p); t2 = tm(); F[1] += (t2 - t - F[1]) * 0.05; t = t2;
  let c = low() ? 22 : 36, vis = L.length; while (c > 0 && vis-- > 0 && L.length) { if (++ri >= L.length) { ri = 0; cyc++; } const a = L[ri]; if (a.hp <= 0 || a.st !== ANIM.walk || (a.v < 0.02 && a.dP > 40) || (a.dP > 45 && (cyc + a.i) % 3)) continue; settle(a); c--; } /* 近的常檢查，45 公尺外的三輪一次 */
  t2 = tm(); F[2] += (t2 - t - F[2]) * 0.05; t = t2; cars(); hunt(dt); t2 = tm(); F[3] += (t2 - t - F[3]) * 0.05; t = t2; if (!UD.manual || HD.swapOn) swap(dt); t2 = tm(); F[4] += (t2 - t - F[4]) * 0.05;
  if ((sT -= dt) <= 0) { sT = R(0.35, 0.9); const C = L.filter(a => a.hp > 0 && a.dP < 42 && a.st === ANIM.walk); if (C.length) { const a = pick(C), f = a.id === 'office_f' || a.id === 'girl' || a.id === 'aunt'; X.snd(f ? 'groanf' : pick(['groan1', 'groan2', 'groan3', 'breath']), a, { v: 0.3, r: R(0.85, 1.1), far: 38 }); } }
  const t1 = performance.now(); HD.draw(); HD.drawMs += (performance.now() - t1 - HD.drawMs) * 0.05; HD.ms += (performance.now() - t0 - HD.ms) * 0.05;
};
G.onTick.push(HD.tick);
G.mapMarks.push((c, toPx, o) => { if (!o.mini || !L.length) return; for (const a of L) if (a.hp > 0 && a.st === ANIM.walk && a.dP < 32) o.mark(a.x, a.z, '#8fb35a', 2.6, null, false); });
HD._ = { must, full, okDown, settle, think, swap, frames, CL, NF, ANIM, gaitsOf, clipInto, grid, hunt, cars };
})();
