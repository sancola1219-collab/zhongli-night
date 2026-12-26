'use strict';
/* 畫面品質：材質、光源、漸層天空（太陽、月亮、星星、雲）、環境反射、日夜色調 */
(function () {
const GX = G.gfx = {};
let renderer, scene, camera, sun, hemi, plight, dome, sunSp, glowSp, moonSp, stars, clouds, pm, envRT = null, envScene, envDome, envSun;
let lastEnv = -9, skyT = 0;
const C = h => new THREE.Color(h);
const Z_DAY = C(0x2f74cc), H_DAY = C(0xb4d6f0), Z_NIGHT = C(0x03050c), H_NIGHT = C(0x1a2138), Z_DUSK = C(0x3d3f86), H_DUSK = C(0xff8442), Z_RAIN = C(0x565f69), H_RAIN = C(0x8d969e);
const ZEN = C(0), HOR = C(0), T1 = C(0), WHITE = C(0xffffff), WARM = C(0xffb46e), MOONC = C(0x93a9ff), GROUND = C(0x4a4640);

/* 車輛用的 PBR 材質：頂點自帶粗糙度／金屬度／自發光，一個材質就能同時表現烤漆、玻璃、輪胎、車燈 */
function makeMaterials() {
  G.mat.vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  // 人物：頂點色 × 臉部貼圖圖集（臉以外的部位都取樣圖集裡的純白區）
  G.mat.human = new THREE.MeshLambertMaterial({ vertexColors: true, map: G.models.faceTex() });
  // 車窗：半透明、會反射天空
  G.mat.glass = new THREE.MeshStandardMaterial({ color: 0x27313b, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 2, side: THREE.DoubleSide });
  G.uGlow = { value: 0.2 };
  const pbr = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  pbr.onBeforeCompile = sh => {
    sh.uniforms.uGlow = G.uGlow;
    sh.vertexShader = 'attribute vec3 pbr;\nvarying vec3 vPbr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvPbr = pbr;');
    sh.fragmentShader = 'varying vec3 vPbr;\nuniform float uGlow;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= vPbr.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= vPbr.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * vPbr.z * uGlow;');
  };
  G.mat.pbr = pbr;
}
function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const s of stops) g.addColorStop(s[0], s[1]);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}
function sprite(tex, size, additive) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false, transparent: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  s.scale.set(size, size, 1); s.renderOrder = -8; scene.add(s); return s;
}
function paintDome(mesh, darkBelow) {
  const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, r = mesh.geometry.parameters.radius;
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / r;
    if (h >= 0) T1.copy(HOR).lerp(ZEN, Math.pow(h, 0.42));
    else T1.copy(HOR).lerp(GROUND, Math.min(1, -h * (darkBelow ? 6 : 2.5)));
    col.setXYZ(i, T1.r, T1.g, T1.b);
  }
  col.needsUpdate = true;
}
function makeDome(radius, seg) {
  const g = new THREE.SphereGeometry(radius, seg, seg / 2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}
/* 影子的開關。以前是直接把太陽的 castShadow 關掉，畫面上每一種材質都要重新編譯，電腦會整個停住約 3 秒。
   現在第一次開了以後就一直留著，關的時候只是不再畫影子、材質也不去查影子（半徑設成負的，getShadow 馬上回傳 1）。
   還沒畫過任何一格時（開場、手機、省電）才真的關掉。 */
{ const k = 'shadowmap_pars_fragment', a = 'float shadow = 1.0;\n\t\tshadowCoord.xyz /= shadowCoord.w;'; if (THREE.ShaderChunk[k].includes(a)) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(a, () => 'if ( shadowRadius < 0.0 ) return 1.0;\n\t\t' + a); else GX.noFast = true; }
GX.shadowOn = () => !!(sun && sun.castShadow && sun.shadow.radius >= 0);
GX.setShadow = function (on) {
  if (!sun) return; if (on) { sun.castShadow = true; sun.shadow.radius = 1; renderer.shadowMap.needsUpdate = true; }
  else if (!sun.castShadow || !G.frameN || GX.noFast) sun.castShadow = false; else sun.shadow.radius = -1;
};
GX.init = function (r, sc, cam) {
  renderer = r; scene = sc; camera = cam;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  makeMaterials();
  scene.fog = new THREE.Fog(0xb4d6f0, 140, 460);
  hemi = new THREE.HemisphereLight(0xffffff, 0x5a554c, 1); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true;
  const s = sun.shadow.camera; s.left = -85; s.right = 85; s.top = 85; s.bottom = -85; s.near = 1; s.far = 500;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.45;
  scene.add(sun); scene.add(sun.target);
  plight = new THREE.PointLight(0xffd9a0, 0, 34); scene.add(plight);
  GX.sun = sun;
  // 天空球
  dome = makeDome(720, 32); dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  // 太陽、光暈、月亮
  sunSp = sprite(radialTex([[0, 'rgba(255,255,245,1)'], [0.32, 'rgba(255,250,225,1)'], [0.4, 'rgba(255,240,200,0.35)'], [1, 'rgba(255,230,180,0)']]), 110, false);
  glowSp = sprite(radialTex([[0, 'rgba(255,225,170,0.55)'], [0.4, 'rgba(255,200,140,0.16)'], [1, 'rgba(255,190,120,0)']]), 520, true);
  moonSp = sprite(radialTex([[0, 'rgba(240,244,255,1)'], [0.42, 'rgba(225,232,250,1)'], [0.5, 'rgba(200,215,255,0.25)'], [1, 'rgba(180,200,255,0)']]), 70, false);
  // 星星
  const sp = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) { const a = Math.random() * TAU, e = Math.acos(Math.random() * 0.96), R = 690; sp[i * 3] = Math.sin(e) * Math.cos(a) * R; sp[i * 3 + 1] = Math.cos(e) * R; sp[i * 3 + 2] = Math.sin(e) * Math.sin(a) * R; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false, toneMapped: false }));
  stars.frustumCulled = false; stars.renderOrder = -9; scene.add(stars);
  // 雲：離線算好的六朵（tools/sky/clouds.js），貼在天空的一圈，面向中間
  {
    const pos = [], uv = [], idx = [], R = 640, NC = 17;
    for (let k = 0; k < NC; k++) {
      const low = k % 3 === 0, a = (k + U.rand(-0.32, 0.32)) / NC * TAU, el = low ? U.rand(0.13, 0.2) : U.rand(0.26, 0.72), w = (low ? U.rand(190, 300) : U.rand(270, 430)), h = w * 0.45, c = k * 5 % 6, fl = Math.random() < 0.5 ? 1 : 0;
      const n = [Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)], r = [-Math.sin(a), 0, Math.cos(a)], u = [-Math.sin(el) * Math.cos(a), Math.cos(el), -Math.sin(el) * Math.sin(a)], u0 = c % 2 / 2, v1 = 1 - Math.floor(c / 2) / 3, o = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let q = 0; q < 3; q++) pos.push(n[q] * R + r[q] * x * w / 2 + u[q] * y * h / 2); uv.push(u0 + ((x > 0) !== !!fl ? 0.497 : 0.003), v1 - (y > 0 ? 0.004 : 0.329)); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const tx = new THREE.TextureLoader().load('assets/sky/clouds.webp', () => { clouds.visible = true; }); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 2;
    clouds = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })); clouds.visible = false;
  }
  clouds.frustumCulled = false; clouds.renderOrder = -7; scene.add(clouds);
  // 環境反射用的小場景
  pm = new THREE.PMREMGenerator(renderer);
  envScene = new THREE.Scene(); envDome = makeDome(60, 24); envScene.add(envDome);
  envSun = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); envScene.add(envSun);
};
/* 依時間（G.clock）與雨量更新天空、光線、霧、反射 */
let stSun = false;
GX.update = function (dt, P) {
  const sa = (G.clock - 6) / 12 * Math.PI, el = Math.sin(sa), ce = Math.cos(sa);
  const dayF = G.dayF = U.clamp(el * 2.5 + 0.25, 0, 1), rn = G.rain || 0, lit = dayF * (1 - rn * (G.weather && /storm|typhoon/.test(G.weather.type) ? 0.68 : 0.5)), nt = 1 - dayF;
  const dusk = (dayF > 0.02 && dayF < 0.85) ? 1 - Math.abs(dayF - 0.42) / 0.43 : 0;
  ZEN.copy(Z_NIGHT).lerp(Z_DAY, dayF).lerp(Z_DUSK, dusk * 0.4); HOR.copy(H_NIGHT).lerp(H_DAY, dayF).lerp(H_DUSK, dusk * 0.8);
  const rk = rn * 0.9 * (0.25 + 0.75 * dayF); ZEN.lerp(Z_RAIN, rk); HOR.lerp(H_RAIN, rk);
  scene.fog.color.copy(HOR); const ty = G.weather && G.weather.type === 'typhoon' ? rn : G.weather && G.weather.type === 'storm' ? rn * 0.5 : 0; scene.fog.near = U.lerp(140, 50, rn) - ty * 25; scene.fog.far = U.lerp(460, 240, rn) - ty * 110; // 颱風、大雷雨視線更差
  // 光
  sun.color.copy(WHITE).lerp(WARM, dusk * 0.75); if (dayF < 0.04) sun.color.copy(MOONC);
  sun.intensity = Math.max(0.16, lit * 1.9);
  hemi.color.copy(ZEN).lerp(WHITE, 0.55); hemi.groundColor.copy(GROUND).lerp(HOR, 0.25);
  hemi.intensity = 0.3 + lit * 0.58;
  const lx = ce * 90, ly = Math.max(0.25, Math.abs(el)) * 150, lz = 70;
  /* 窄街上：影子只算前方這一段（範圍和貼圖都縮一半，影子邊緣一樣細，時間省很多）；中心對齊貼圖的格子，轉頭時影子邊才不會跳 */
  let cx = P.x, cy = 0, cz = P.z; const st = !!(window.KITP && KITP.onStreet && GX.shadowOn() && KITP.onStreet(P.x, P.z, stSun ? 8 : 0)); if (st !== stSun || (sun.shadow.mapSize.x >= 2048) === st) { stSun = st; const c = sun.shadow.camera, r = st ? 45 : 85, m = (G.quality >= 3 ? 4096 : 2048) / (st ? 2 : 1); c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); sun.shadow.normalBias = 0.45; if (sun.shadow.mapSize.x !== m) { sun.shadow.mapSize.set(m, m); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } renderer.shadowMap.needsUpdate = true; } }
  if (st) { const yaw = G.cam ? G.cam.yaw : 0; cx += Math.sin(yaw) * 26; cz += Math.cos(yaw) * 26; const e = 90 / sun.shadow.mapSize.x, l = Math.hypot(lx, ly, lz), dx = lx / l, dy = ly / l, dz = lz / l, h = Math.hypot(dx, dz), rx = dz / h, rz = -dx / h, ux = -dx * dy / h, uy = h, uz = -dz * dy / h, a = cx * rx + cz * rz, b = cx * ux + cz * uz, sa2 = Math.round(a / e) * e - a, sb = Math.round(b / e) * e - b; cx += rx * sa2 + ux * sb; cy += uy * sb; cz += rz * sa2 + uz * sb; }
  sun.position.set(cx + lx, cy + ly, cz + lz); sun.target.position.set(cx, cy, cz); sun.target.updateMatrixWorld();
  plight.intensity = nt * 1.5; plight.position.set(P.x, P.y + 5, P.z);
  G.uGlow.value = 0.25 + nt * 2.6;
  G.mat.pbr.envMapIntensity = 0.35 + 0.75 * lit; G.mat.glass.envMapIntensity = 0.6 + 1.6 * lit;
  G.models.setNight(nt);
  renderer.toneMappingExposure = 1.0 + nt * 0.18;
  G.world.setDay(dayF);
  // 天空物件跟著鏡頭
  const cp = camera.position;
  dome.position.copy(cp); stars.position.copy(cp); clouds.position.copy(cp); clouds.rotation.y += dt * (0.0015 + (G.wind ? G.wind.s * 0.0004 : 0));
  const dl = Math.hypot(ce * 90, el * 150, 70), dx = ce * 90 / dl, dy = el * 150 / dl, dz = 70 / dl;
  sunSp.position.set(cp.x + dx * 660, cp.y + dy * 660, cp.z + dz * 660); glowSp.position.copy(sunSp.position);
  const sv = U.clamp((dy + 0.08) * 6, 0, 1) * (1 - rn * 0.9);
  sunSp.material.opacity = sv; glowSp.material.opacity = sv * (0.6 + dusk * 0.4); sunSp.visible = glowSp.visible = sv > 0.01;
  glowSp.material.color.copy(WHITE).lerp(WARM, dusk);
  moonSp.position.set(cp.x - dx * 600, cp.y + Math.max(0.25, -dy + 0.35) * 600, cp.z - dz * 600);
  moonSp.material.opacity = nt * (1 - rn); moonSp.visible = nt > 0.05;
  stars.material.opacity = Math.max(0, nt - 0.3) * 1.4 * (1 - rn);
  clouds.material.color.copy(WHITE).lerp(WARM, dusk * 0.75).multiplyScalar(0.035 + 1.55 * Math.pow(lit, 1.3)); clouds.material.opacity = 0.95 - nt * 0.45;
  skyT -= dt;
  if (skyT <= 0) { skyT = 0.5; paintDome(dome, false); }
  // 環境反射：天色變化夠大才重算
  const key = dayF * 10 + rn * 3 + dusk * 4;
  if (Math.abs(key - lastEnv) > 1.2) {
    lastEnv = key; paintDome(envDome, true);
    envSun.position.set(dx * 50, Math.max(dy, 0.05) * 50, dz * 50); envSun.material.color.setRGB(30 * lit + 0.6, 28 * lit + 0.6, 24 * lit + 0.7); envSun.visible = lit > 0.02;
    const rt = pm.fromScene(envScene, 0.03);
    scene.environment = rt.texture; if (envRT) envRT.dispose(); envRT = rt;
  }
};
})();
