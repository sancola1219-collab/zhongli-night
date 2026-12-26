'use strict';
/* 天氣：晴天、午後雷陣雨（中雨）、大雷雨（閃電打雷）、颱風（強風豪雨）。
   - 雨絲：一條一條的細線，跟著風斜著落下；雨越大越密、越長。
   - 地上的水花、地面變濕變暗、遠處路面反光（cityb.js 地面材質的 uWet）。
   - 大雷雨、颱風：天空突然閃白、隔一兩秒才打雷。
   - 颱風：強風一陣一陣，雨幾乎是橫著飛，落葉、紙屑、塑膠袋被吹著跑，人被風推著走，風聲呼呼響，路上的人變少；會發颱風警報、宣布停班停課。
   G.raining／G.rain（0～1）照舊給其他程式用；G.weather.type 是現在的天氣，G.wind 是風（x、z，公尺／秒）。 */
(function () {
const WX = G.weather = { type: 'clear', level: 0, flash: 0, gust: 0 };
G.wind = { x: 0, z: 0, s: 0 };
const LEVEL = { clear: 0, rain: 0.55, storm: 0.85, typhoon: 1 };
const NR = 9000, NS = 500, ND = 160;   // 雨絲、水花、飛來飛去的雜物
let rain = null, splash = null, debris = null, flashL = null, scene = null, drops = null, spl = null, deb = null, thunderQ = [], windT = 0, tyAnn = 0, baseCiv = null;
/* ---------- 屋頂圖 ----------
   從很高的地方往正下方拍一張深度圖（鏡頭四周 44 公尺）：每一點「最高的東西」有多高。雨絲、水花、颱風吹的葉子在那個高度以下就不畫，
   所以騎樓、雨遮、店裡、車站大廳、高架橋底下都是乾的。只在下雨時拍，走了 4 公尺或過了 1.5 秒才重拍；正在開的車、走路的人不算屋頂。 */
const RFH = 44, RFU = 260, RFD = 30, RF = { on: { value: 0 }, map: { value: null }, mat: { value: new THREE.Matrix4() }, t: 0, x: 1e9, y: 0, z: 1e9, cl: new WeakMap(), n: 0, shots: 0 }; WX.roof = RF;
const RFGL = `uniform sampler2D tRoof; uniform mat4 uRoof; uniform float uRoofOn; varying vec3 vRf;
bool underRoof() {
	if ( uRoofOn < 0.5 ) return false;
	vec3 c = ( uRoof * vec4( vRf, 1.0 ) ).xyz * 0.5 + 0.5; vec2 e = vec2( ${(0.28 / (RFH * 2)).toFixed(6)}, 0.0 );
	if ( c.x < 0.01 || c.y < 0.01 || c.x > 0.99 || c.y > 0.99 ) return false;
	/* 前後左右四點上面都有東西才算屋頂：電線、路燈桿、招牌邊不算 */
	float d = max( max( texture2D( tRoof, c.xy + e.xy ).x, texture2D( tRoof, c.xy - e.xy ).x ), max( texture2D( tRoof, c.xy + e.yx ).x, texture2D( tRoof, c.xy - e.yx ).x ) );
	return d < c.z - ${(0.3 / (RFU + RFD)).toFixed(6)};
}
`;
function roofMat(m, inst) {
  m.onBeforeCompile = sh => {
    sh.uniforms.tRoof = RF.map; sh.uniforms.uRoof = RF.mat; sh.uniforms.uRoofOn = RF.on;
    sh.vertexShader = 'varying vec3 vRf;\n' + sh.vertexShader.replace('#include <begin_vertex>', () => '#include <begin_vertex>\n\tvRf = ( modelMatrix * ' + (inst ? 'instanceMatrix * ' : '') + 'vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = RFGL + sh.fragmentShader.replace('void main() {', () => 'void main() {\n\tif ( underRoof() ) discard;');
  }; return m;
}
function roofShot(dt) {
  const R = G.renderer, c = G.camera.position; RF.t -= dt; if (RF.t > 0 && Math.abs(c.x - RF.x) < 4 && Math.abs(c.z - RF.z) < 4 && Math.abs(c.y - RF.y) < 15) return;
  if (!RF.rt) {
    if (RF.no || !R || !R.capabilities || !R.capabilities.isWebGL2) { RF.no = true; return; }
    const n = G.touch && G.touch.on ? 384 : 512, rt = RF.rt = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); rt.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); RF.map.value = rt.depthTexture; RF.n = n;
    RF.dm = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false }); RF.sc = new THREE.Scene(); RF.sc.matrixWorldAutoUpdate = false;
    RF.cam = new THREE.OrthographicCamera(-RFH, RFH, RFH, -RFH, 1, RFU + RFD); RF.cam.up.set(0, 0, -1);
  }
  const g = RFH * 2 / RF.n; RF.t = 1.5; RF.x = c.x; RF.y = c.y; RF.z = c.z; RF.shots++;
  const L = [], put = o => {
    let k = RF.cl.get(o); const e = o.matrixWorld.elements; if (!k) { k = new THREE.Mesh(o.geometry, RF.dm); k.matrixAutoUpdate = false; k.matrixWorld = o.matrixWorld; RF.cl.set(o, k); } // 分身：不動到原來的東西
    const mv = o.matrixAutoUpdate && (k.lx !== e[12] || k.lz !== e[14]); k.lx = e[12]; k.lz = e[14]; if (mv) return; k.geometry = o.geometry; k.frustumCulled = o.frustumCulled; L.push(k);
  };
  for (const o of scene.children) { if (!o.visible) continue; if (o.isMesh) { if (o.castShadow && !o.isSkinnedMesh && !o.isInstancedMesh) put(o); } else if (o.isGroup && (!o.matrixAutoUpdate || /^kit-/.test(o.name))) for (const q of o.children) if (q.isMesh && q.castShadow && q.visible && !q.isInstancedMesh) put(q); }
  RF.sc.children = L; RF.cam.position.set(Math.round(c.x / g) * g, c.y + RFU, Math.round(c.z / g) * g); RF.cam.lookAt(RF.cam.position.x, c.y, RF.cam.position.z);
  const rt0 = R.getRenderTarget(), sm = R.shadowMap.needsUpdate; R.shadowMap.needsUpdate = false; R.setRenderTarget(RF.rt); R.render(RF.sc, RF.cam); R.setRenderTarget(rt0); R.shadowMap.needsUpdate = sm; RF.sc.children = [];
  RF.mat.value.multiplyMatrices(RF.cam.projectionMatrix, RF.cam.matrixWorldInverse); RF.on.value = 1;
}
function init() {
  scene = G.scene;
  // 雨絲：每滴兩個頂點（上端、下端）
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3));
  rain = new THREE.LineSegments(g, roofMat(new THREE.LineBasicMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0.45, depthWrite: false, fog: true })));
  rain.frustumCulled = false; rain.renderOrder = 5; scene.add(rain);
  drops = new Float32Array(NR * 4); for (let i = 0; i < NR; i++) seed(i, true);
  // 水花：地上的小白點，一閃就沒
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const x = sc.getContext('2d'); /* 往上濺開的水珠和底下淡淡的一圈，不畫完整的圈（以前遠看像一個哭臉） */ x.lineCap = 'round'; const sg0 = x.createRadialGradient(32, 46, 1, 32, 46, 15); sg0.addColorStop(0, 'rgba(235,242,255,0.5)'); sg0.addColorStop(1, 'rgba(235,242,255,0)'); x.save(); x.translate(0, 30); x.scale(1, 0.35); x.translate(0, 0); x.fillStyle = sg0; x.fillRect(0, 0, 64, 64); x.restore(); for (const [a, l, w] of [[-1.57, 22, 2.2], [-1.1, 17, 1.7], [-2.05, 18, 1.7], [-0.62, 12, 1.3], [-2.5, 12, 1.3], [-1.35, 13, 1.2], [-1.85, 11, 1.2]]) { const g = x.createLinearGradient(32, 47, 32 + Math.cos(a) * l, 47 + Math.sin(a) * l); g.addColorStop(0, 'rgba(235,242,255,0.15)'); g.addColorStop(1, 'rgba(240,246,255,0.95)'); x.strokeStyle = g; x.lineWidth = w; x.beginPath(); x.moveTo(32 + Math.cos(a) * 4, 47 + Math.sin(a) * 3); x.lineTo(32 + Math.cos(a) * l, 47 + Math.sin(a) * l); x.stroke(); x.fillStyle = 'rgba(245,249,255,0.95)'; x.beginPath(); x.arc(32 + Math.cos(a) * l, 47 + Math.sin(a) * l, w * 0.75, 0, 7); x.fill(); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3));
  splash = new THREE.Points(sg, roofMat(new THREE.PointsMaterial({ map: new THREE.CanvasTexture(sc), size: 0.2, transparent: true, opacity: 0.7, depthWrite: false }))); splash.frustumCulled = false; scene.add(splash);
  spl = new Float32Array(NS * 4); for (let i = 0; i < NS; i++) spl[i * 4 + 3] = Math.random() * 0.2;
  // 颱風吹的雜物：葉子、紙屑、塑膠袋
  debris = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 0.08), roofMat(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0xb8b8b8 }), true) /* 用 Basic：Lambert＋instanceColor 會讓同畫面的真人模型變全黑（three r149） */, ND); debris.frustumCulled = false; scene.add(debris);
  deb = []; const cols = [0x4a7a2a, 0x6a8a2a, 0x8a6a2a, 0xe8e4d8, 0xd8d0c0, 0xc8e0f0, 0x3a5a1a];
  for (let i = 0; i < ND; i++) { deb.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, r: Math.random() * 6, rs: U.rand(4, 14), life: 0 }); debris.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
  debris.instanceColor.needsUpdate = true; debris.visible = false;
  // 閃電：整個場景突然被照亮
  flashL = new THREE.HemisphereLight(0xe6eeff, 0x6a6a78, 0); scene.add(flashL);
}
function seed(i, any) { // 在鏡頭附近（上風處）重新放一滴雨
  const c = G.camera ? G.camera.position : { x: 0, y: 0, z: 0 }, R = 34, a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R;
  drops[i * 4] = c.x + Math.cos(a) * r - G.wind.x * 0.5; drops[i * 4 + 2] = c.z + Math.sin(a) * r - G.wind.z * 0.5;
  drops[i * 4 + 1] = any ? c.y - 6 + Math.random() * 30 : c.y + 18 + Math.random() * 8; drops[i * 4 + 3] = U.rand(14, 19);
}
/* 換天氣（外面也可以呼叫，例如測試：G.weather.set('typhoon')） */
WX.set = function (type) {
  WX.type = type; G.raining = type !== 'clear'; G.wT = type === 'clear' ? U.rand(240, 480) : type === 'typhoon' ? U.rand(260, 420) : U.rand(90, 160);
  if (type === 'rain') UI.sub('午後雷陣雨來了，路面變滑，小心駕駛。', 4);
  if (type === 'storm') UI.sub('雷雨越下越大，天空打著閃電……找個地方躲雨吧。', 4);
  if (type === 'typhoon') { UI.banner('颱風警報', '海上陸上颱風警報：強風豪雨，請減少外出、遠離招牌與路樹。', '#ff6a4a', 6); tyAnn = 18; }
  if (type === 'clear' && G.rain > 0.3) UI.sub('雨停了，地上還濕濕的。', 3);
};
/* 每格：main.js 的 updateWeather 呼叫 */
WX.update = function (dt) {
  if (!rain) init();
  if (G.wT === undefined) G.wT = U.rand(150, 300);
  G.wT -= dt;
  if (G.wT <= 0) { if (G.raining) WX.set('clear'); else { const r = Math.random(); WX.set(r < 0.58 ? 'rain' : r < 0.9 ? 'storm' : 'typhoon'); } }
  if (G.raining && WX.type === 'clear') WX.type = 'storm'; // 外面直接設 G.raining（測試）就當大雨
  G.rain = U.clamp(G.rain + (G.raining ? 1 : -1) * dt / 6, 0, 1);
  const lv = G.rain * (LEVEL[WX.type] || (G.raining ? 0.85 : 0.6)), ty = WX.type === 'typhoon' ? G.rain : 0; WX.level = lv;
  // 風：平常微風；颱風時 15～30 公尺／秒，一陣一陣
  windT += dt; WX.gust = ty * (0.55 + 0.45 * Math.sin(windT * 0.7) * Math.sin(windT * 0.23 + 1) + 0.25 * Math.max(0, Math.sin(windT * 2.3)));
  const dir = 0.8 + Math.sin(windT * 0.05) * 0.3, ws = 1.5 + lv * 3 + WX.gust * 26;
  G.wind.x = Math.cos(dir) * ws; G.wind.z = Math.sin(dir) * ws; G.wind.s = ws;
  const W = G.world;
  if (W && W.uWet) W.uWet.value = Math.max(W.uWet.value - dt * 0.004, Math.min(1, G.rain * 1.2)); // 雨停了地上慢慢乾
  if (W && W.uWetSky && scene.fog) W.uWetSky.value.copy(scene.fog.color);
  // 雨絲
  const on = lv > 0.02; rain.visible = splash.visible = on;
  if (on) {
    roofShot(dt);
    const cam = G.camera.position, pos = rain.geometry.attributes.position.array, n = Math.floor(NR * Math.min(1, lv)), wx = G.wind.x, wz = G.wind.z, len = 0.45 + lv * 0.5;
    for (let i = 0; i < n; i++) {
      const o = i * 4; let x = drops[o], y = drops[o + 1], z = drops[o + 2]; const v = drops[o + 3];
      x += wx * dt; z += wz * dt; y -= v * dt;
      if (y < cam.y - 8 || Math.abs(x - cam.x) > 40 || Math.abs(z - cam.z) > 40) { seed(i, false); x = drops[o]; y = drops[o + 1]; z = drops[o + 2]; }
      drops[o] = x; drops[o + 1] = y; drops[o + 2] = z;
      const k = len / v, p = i * 6; pos[p] = x; pos[p + 1] = y; pos[p + 2] = z; pos[p + 3] = x - wx * k; pos[p + 4] = y + len; pos[p + 5] = z - wz * k;
    }
    rain.geometry.setDrawRange(0, n * 2); rain.geometry.attributes.position.needsUpdate = true;
    rain.material.opacity = 0.25 + lv * 0.3; rain.material.color.setHex(G.dayF > 0.4 ? 0xb8c8d8 : 0x7a8aa0);
    // 水花（站在屋簷、騎樓下面一樣看得到附近的水花）
    const sp = splash.geometry.attributes.position.array, ns = Math.floor(NS * lv), gy = G.player.y + 0.03;
    for (let i = 0; i < ns; i++) { const o = i * 4; spl[o + 3] -= dt; if (spl[o + 3] <= 0) { const a = Math.random() * 6.283, r = 1 + Math.sqrt(Math.random()) * 16; spl[o] = cam.x + Math.cos(a) * r; spl[o + 2] = cam.z + Math.sin(a) * r; spl[o + 3] = U.rand(0.08, 0.2); } sp[i * 3] = spl[o]; sp[i * 3 + 1] = gy + (0.2 - spl[o + 3]) * 0.3; sp[i * 3 + 2] = spl[o + 2]; }
    splash.geometry.setDrawRange(0, ns); splash.geometry.attributes.position.needsUpdate = true; splash.material.opacity = 0.35 + lv * 0.4;
    // 雨聲（颱風時更大、更低沉）
    G.rsT = (G.rsT || 0) - dt; if (G.rsT <= 0) { G.rsT = 0.32; Sfx.noise(0.5, 0.035 + 0.06 * lv, ty > 0.3 ? 3200 : 5000, 'highpass'); }
  }
  // 閃電、打雷
  if ((WX.type === 'storm' || WX.type === 'typhoon') && G.rain > 0.5 && Math.random() < dt / (WX.type === 'typhoon' ? 9 : 13)) { WX.flash = 1; const far = U.rand(0.4, 2.5); thunderQ.push({ t: far, v: U.clamp(1.3 - far * 0.35, 0.3, 1) }); }
  WX.flash = Math.max(0, WX.flash - dt * 5); flashL.intensity = WX.flash > 0 ? (WX.flash > 0.6 || Math.random() < 0.5 ? 2.2 * WX.flash : 0.3) : 0;
  for (let i = thunderQ.length - 1; i >= 0; i--) { thunderQ[i].t -= dt; if (thunderQ[i].t <= 0) { Sfx.noise(2.6, 0.22 * thunderQ[i].v, 110, 'lowpass'); Sfx.noise(0.6, 0.12 * thunderQ[i].v, 400, 'lowpass'); G.shake = Math.max(G.shake, 0.08 * thunderQ[i].v); thunderQ.splice(i, 1); } }
  // 颱風：雜物亂飛、人被風推、風聲、路上的人變少、停班停課
  debris.visible = ty > 0.1;
  if (debris.visible) {
    const cam = G.camera.position, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), nd = Math.floor(ND * ty);
    for (let i = 0; i < ND; i++) {
      const d = deb[i]; if (i >= nd) { m.makeScale(0, 0, 0); debris.setMatrixAt(i, m); continue; }
      d.life -= dt; if (d.life <= 0 || Math.abs(d.x - cam.x) > 30 || Math.abs(d.z - cam.z) > 30) { const a = Math.random() * 6.283, r = 6 + Math.random() * 20; d.x = cam.x + Math.cos(a) * r - G.wind.x * 0.6; d.z = cam.z + Math.sin(a) * r - G.wind.z * 0.6; d.y = G.player.y + U.rand(0.1, 3.5); d.vy = 0; d.life = U.rand(2, 5); }
      d.vx += (G.wind.x * 0.8 - d.vx) * dt * 1.5; d.vz += (G.wind.z * 0.8 - d.vz) * dt * 1.5; d.vy += (Math.sin(G.t * 3 + i) * 3 - 1.5 - d.vy) * dt * 2;
      d.x += d.vx * dt; d.z += d.vz * dt; d.y = Math.max(G.player.y + 0.05, d.y + d.vy * dt); d.r += d.rs * dt;
      e.set(d.r, d.r * 0.7, d.r * 1.3); q.setFromEuler(e); m.compose(new THREE.Vector3(d.x, d.y, d.z), q, s); debris.setMatrixAt(i, m);
    }
    debris.instanceMatrix.needsUpdate = true;
    const p = G.player; if (!p.veh && !p.room && !p.sit && !p.dead && !G.busy) { const k = WX.gust * 0.55; p.x += G.wind.x / G.wind.s * k * dt * 2.2; p.z += G.wind.z / G.wind.s * k * dt * 2.2; } // 陣風推人
    G.wsT = (G.wsT || 0) - dt; if (G.wsT <= 0) { G.wsT = 0.5; Sfx.noise(0.9, 0.03 + 0.09 * WX.gust, 260 + WX.gust * 500, 'bandpass'); } // 風聲
    if (tyAnn > 0) { tyAnn -= dt; if (tyAnn <= 0) UI.banner('停班停課', '桃園市宣布：明天停止上班、上課。', '#ffd34d', 5); }
  }
  // 颱風天路上的人少一半
  const E = G.ent; if (E) { if (baseCiv === null) baseCiv = E.N_CIV; E.N_CIV = Math.round(baseCiv * (1 - 0.55 * ty)); }
};
})();
