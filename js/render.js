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
  // 雲
  const cb = new Batch();
  for (let k = 0; k < 18; k++) {
    const a = Math.random() * TAU, R = U.rand(230, 620), cx = Math.cos(a) * R, cz = Math.sin(a) * R, cy = U.rand(150, 250), sc2 = U.rand(0.7, 1.5);
    for (let j = 0; j < 5; j++) cb.ell(cx + U.rand(-45, 45) * sc2, cy + U.rand(-6, 6), cz + U.rand(-30, 30) * sc2, U.rand(28, 55) * sc2, U.rand(9, 15) * sc2, U.rand(20, 38) * sc2, { color: 0xffffff, w: 8, h: 5 });
  }
  clouds = cb.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92, depthWrite: false, emissive: 0xffffff, emissiveIntensity: 0.25 }));
  clouds.frustumCulled = false; clouds.renderOrder = -7; scene.add(clouds);
  // 環境反射用的小場景
  pm = new THREE.PMREMGenerator(renderer);
  envScene = new THREE.Scene(); envDome = makeDome(60, 24); envScene.add(envDome);
  envSun = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); envScene.add(envSun);
};
/* 依時間（G.clock）與雨量更新天空、光線、霧、反射 */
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
  sun.position.set(P.x + lx, ly, P.z + lz); sun.target.position.set(P.x, 0, P.z); sun.target.updateMatrixWorld();
  plight.intensity = nt * 1.5; plight.position.set(P.x, P.y + 5, P.z);
  G.uGlow.value = 0.25 + nt * 2.6;
  G.mat.pbr.envMapIntensity = 0.35 + 0.75 * lit; G.mat.glass.envMapIntensity = 0.6 + 1.6 * lit;
  G.models.setNight(nt);
  renderer.toneMappingExposure = 1.0 + nt * 0.18;
  G.world.setDay(dayF);
  // 天空物件跟著鏡頭
  const cp = camera.position;
  dome.position.copy(cp); stars.position.copy(cp); clouds.position.set(cp.x, 0, cp.z); clouds.rotation.y += dt * (0.0015 + (G.wind ? G.wind.s * 0.0004 : 0));
  const dl = Math.hypot(ce * 90, el * 150, 70), dx = ce * 90 / dl, dy = el * 150 / dl, dz = 70 / dl;
  sunSp.position.set(cp.x + dx * 660, cp.y + dy * 660, cp.z + dz * 660); glowSp.position.copy(sunSp.position);
  const sv = U.clamp((dy + 0.08) * 6, 0, 1) * (1 - rn * 0.9);
  sunSp.material.opacity = sv; glowSp.material.opacity = sv * (0.6 + dusk * 0.4); sunSp.visible = glowSp.visible = sv > 0.01;
  glowSp.material.color.copy(WHITE).lerp(WARM, dusk);
  moonSp.position.set(cp.x - dx * 600, cp.y + Math.max(0.25, -dy + 0.35) * 600, cp.z - dz * 600);
  moonSp.material.opacity = nt * (1 - rn); moonSp.visible = nt > 0.05;
  stars.material.opacity = Math.max(0, nt - 0.3) * 1.4 * (1 - rn);
  clouds.material.color.copy(WHITE).lerp(WARM, dusk * 0.6).multiplyScalar(0.18 + 0.82 * lit); clouds.material.opacity = 0.75 + rn * 0.2;
  clouds.material.emissiveIntensity = 0.05 + 0.25 * lit;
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
