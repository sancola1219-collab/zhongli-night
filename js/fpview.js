'use strict';
/* 第一人稱視角（按 V 切換）：鏡頭在眼睛的位置，看得到自己拿槍的手；右鍵瞄準會把準星對到畫面正中間並放大視野，開槍有後座力。
   手：手掌（有掌墊、指節、手背肌腱）、每根手指三節可以彎（指甲、指尖），大拇指三節；皮膚有細紋理；袖子依角色衣服（短袖就露出手臂）。
   槍：第一人稱專用的細模型（滑套鋸齒、準星照門白點、退殼口、扳機、扳機護弓、彈匣底板），開槍時滑套後退、槍口有火光。
   手和槍另外用一個小場景畫在最上層（相機的近裁切面很近），才不會穿進牆壁、也不會被路面擋住。 */
(function () {
const FPV = G.fpv = { on: false, extra: {} }; // extra[id]：guns.js 加的槍（模型做法跟下面 gunModel 一樣）
let vmScene, vmCam, hemi, sun, fill, root, rig = null, curKey = '', kick = 0, ads = 0, flashT = 0, lastVis = null;
const P = () => G.player;
FPV.active = () => FPV.on && !P().veh && !P().dead && !P().skip && !P().roofTp && !P().pray;
FPV.toggle = function () {
  const v = P().veh, ck = G.cockpit && G.cockpit.can(v); if (v && !ck && !v.spec.boat) { UI.sub(v.spec.heli ? '直升機只有第三人稱。' : '這台車只有第三人稱。', 1.6); return; } // 戰車、直升機沒有駕駛座視角
  FPV.on = !FPV.on; if (ck) { G.cam.yaw = v.yaw; G.cam.pitch = FPV.on ? 0.1 : 0.28; G.cam.idle = 2; UI.sub(FPV.on ? (G.touch && G.touch.on ? '駕駛座視角（按「第三人稱」切回來）。滑動畫面可以左右看。' : '駕駛座視角（按 V 切回來）。移動滑鼠可以左右看。') : '第三人稱視角', 2.2); return; }
  if (v) return; // 快艇：自己會切（boat.js）
  const tc = G.touch && G.touch.on;
  UI.sub(FPV.on ? (tc ? '第一人稱視角（再按上方「第三人稱」切回來）。按「瞄準」放大、「開槍」射擊。' : '第一人稱視角（再按 V 切回第三人稱）。右鍵瞄準、左鍵開槍。') : '第三人稱視角', 2.5);
  if (!FPV.on && G.camera) { G.camera.fov = 62; G.camera.updateProjectionMatrix(); }
};
function init() {
  vmScene = new THREE.Scene(); vmCam = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
  hemi = new THREE.HemisphereLight(0xffffff, 0x5a5648, 0.85); vmScene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff4e6, 1.0); sun.position.set(0.5, 1, 0.25); vmScene.add(sun);
  fill = new THREE.DirectionalLight(0xdfe8ff, 0.35); fill.position.set(-0.6, 0.2, 1); vmScene.add(fill); // 從鏡頭方向補光，手指的立體感才看得出來
  root = new THREE.Group(); vmScene.add(root);
}

/* ---------- 幾何與材質小工具 ---------- */
function roundedBox(w, h, d, r, seg) { // 圓角方塊：先切細，再把角落的點推成圓弧
  const g = new THREE.BoxGeometry(w, h, d, seg || 4, seg || 4, seg || 4), p = g.attributes.position, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const cx = U.clamp(v.x, -hx, hx), cy = U.clamp(v.y, -hy, hy), cz = U.clamp(v.z, -hz, hz);
    const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz, l = Math.hypot(dx, dy, dz) || 1; p.setXYZ(i, cx + dx / l * r, cy + dy / l * r, cz + dz / l * r);
  }
  g.computeVertexNormals(); return g;
}
function seg(r0, r1, len, n) { const g = new THREE.CylinderGeometry(r1, r0, len, n || 14, 1, true); g.rotateX(-Math.PI / 2); g.translate(0, 0, -len / 2); return g; } // 從 z=0 往 -z 長 len，前細後粗
let bumpTex = null, stippleTex = null;
function noiseTex(n, fine) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 128 + (Math.random() - 0.5) * (fine ? 90 : 50); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  if (!fine) for (let k = 0; k < 40; k++) { x.strokeStyle = 'rgba(90,90,90,.25)'; x.lineWidth = 1; x.beginPath(); const y = Math.random() * n; x.moveTo(0, y); x.bezierCurveTo(n * 0.3, y + 6, n * 0.6, y - 6, n, y + 3); x.stroke(); } // 皮膚上淡淡的紋路
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(fine ? 6 : 3, fine ? 6 : 3); return t;
}
const shade = (c, k) => G.models.shade(c, k);

/* ---------- 手 ----------
   本地座標：手腕在原點，手掌往 -z 長到指根（-0.088），掌心朝 -y，手背朝 +y，大拇指在 -x 那一側（右手）。左手用 scale.x=-1 鏡像。
   每根手指三個關節（Group），rotation.x 負的是往掌心彎；pose() 一次設定全部彎曲角度。 */
const FING = [ // [指根 x, 指根 z, 半徑, 三節長度]
  [-0.0265, -0.086, 0.0095, [0.040, 0.024, 0.020]],
  [-0.0087, -0.090, 0.0098, [0.044, 0.028, 0.021]],
  [0.0090, -0.087, 0.0091, [0.041, 0.026, 0.020]],
  [0.0262, -0.079, 0.0079, [0.032, 0.019, 0.017]],
];
function makeHand(skin, sleeveColor, sleeve) {
  if (!bumpTex) { bumpTex = noiseTex(256, false); stippleTex = noiseTex(128, true); }
  const skM = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.52, metalness: 0, bumpMap: bumpTex, bumpScale: 0.00035 });
  const padM = new THREE.MeshStandardMaterial({ color: shade(skin, 1.08), roughness: 0.6, metalness: 0, bumpMap: bumpTex, bumpScale: 0.0004 });
  const nailM = new THREE.MeshStandardMaterial({ color: shade(0xf3d2c8, 1), roughness: 0.25, metalness: 0 });
  const g = new THREE.Group(), M = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); return o; };
  // 手掌：前寬後窄的圓角塊，掌心有掌墊
  const pg = roundedBox(0.084, 0.026, 0.094, 0.0105, 6), pp = pg.attributes.position;
  for (let i = 0; i < pp.count; i++) { const z = pp.getZ(i), t = U.clamp((-z + 0.047) / 0.094, 0, 1); pp.setX(i, pp.getX(i) * (0.82 + 0.18 * t)); pp.setY(i, pp.getY(i) * (1.12 - 0.12 * t) + 0.002 * Math.cos(pp.getX(i) * 40)); }
  pg.computeVertexNormals(); g.add(M(pg, skM, 0, 0, -0.047));
  const th = M(new THREE.SphereGeometry(0.02, 16, 12), padM, -0.021, -0.011, -0.028); th.scale.set(1, 0.62, 1.35); g.add(th);   // 大拇指根的掌墊
  const hy = M(new THREE.SphereGeometry(0.016, 14, 10), padM, 0.026, -0.010, -0.042); hy.scale.set(0.9, 0.55, 1.7); g.add(hy);   // 小指側的掌墊
  for (const f of FING) { const k = M(new THREE.SphereGeometry(f[2] * 0.92, 12, 8), skM, f[0], 0.009, f[1] + 0.004); k.scale.set(1, 0.7, 1); g.add(k); // 指節的骨頭突起
    const tg = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0026, 0.07, 6), skM); tg.position.set(f[0] * 0.6, 0.0125, -0.045); tg.rotation.set(Math.PI / 2, 0, -f[0] * 2.2); g.add(tg); } // 手背的肌腱
  // 四根手指
  const fingers = [];
  for (const f of FING) {
    const r = f[2], L = f[3], j0 = new THREE.Group(); j0.position.set(f[0], -0.002, f[1]); g.add(j0);
    let parent = j0, rr = r; const js = [j0];
    for (let s = 0; s < 3; s++) {
      const r1 = s === 2 ? rr * 0.86 : rr * 0.9, sg = M(seg(rr, r1, L[s]), skM); sg.scale.set(1.07, 0.92, 1); parent.add(sg);
      const jb = M(new THREE.SphereGeometry(rr, 14, 10), skM); jb.scale.set(1.07, 0.92, 1); parent.add(jb);   // 關節
      if (s < 2) { const n = new THREE.Group(); n.position.set(0, 0, -L[s]); parent.add(n); js.push(n); parent = n; rr = r1; }
      else { // 指尖＋指甲
        const tip = M(new THREE.SphereGeometry(r1, 14, 10), skM, 0, -0.0006, -L[s]); tip.scale.set(1.05, 0.85, 1.05); parent.add(tip);
        const nl = M(new THREE.SphereGeometry(r1 * 0.82, 12, 8), nailM, 0, r1 * 0.62, -L[s] * 0.66); nl.scale.set(0.95, 0.28, 1.25); parent.add(nl);
      }
    }
    fingers.push(js);
  }
  // 大拇指：從手掌側面長出來，兩節加指甲
  const tb = new THREE.Group(); tb.position.set(-0.03, -0.006, -0.02); g.add(tb);
  const t0 = new THREE.Group(); tb.add(t0); t0.add(M(seg(0.013, 0.0115, 0.042), skM)); t0.add(M(new THREE.SphereGeometry(0.0128, 14, 10), skM));
  const t1 = new THREE.Group(); t1.position.z = -0.042; t0.add(t1); t1.add(M(seg(0.0115, 0.0105, 0.032), skM)); t1.add(M(new THREE.SphereGeometry(0.0115, 14, 10), skM));
  const t2 = new THREE.Group(); t2.position.z = -0.032; t1.add(t2); t2.add(M(seg(0.0105, 0.0092, 0.024), skM)); t2.add(M(new THREE.SphereGeometry(0.0105, 14, 10), skM));
  { const tip = M(new THREE.SphereGeometry(0.0092, 14, 10), skM, 0, 0, -0.024); tip.scale.set(1.05, 0.85, 1.05); t2.add(tip); const nl = M(new THREE.SphereGeometry(0.0078, 12, 8), nailM, 0, 0.0058, -0.017); nl.scale.set(1, 0.28, 1.25); t2.add(nl); }
  // 前臂（往 +z 往後），手腕扁一點；袖子
  const fore = new THREE.Group(); g.add(fore);
  const arm = M(seg(0.039, 0.027, 0.3, 18), skM, 0, 0, 0.3); arm.scale.set(1.25, 0.86, 1); fore.add(arm);
  const ulna = M(new THREE.SphereGeometry(0.0075, 10, 8), skM, 0.029, 0.004, 0.012); fore.add(ulna); // 手腕外側的骨頭
  if (sleeve) {
    const sm = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.92, metalness: 0, bumpMap: stippleTex, bumpScale: 0.0008 });
    const sl = M(seg(0.058, 0.049, 0.34, 20), sm, 0, 0.002, 0.42); sl.scale.set(1.18, 0.95, 1); fore.add(sl);
    const cuff = M(new THREE.TorusGeometry(0.049, 0.007, 8, 22), sm, 0, 0.002, 0.08); cuff.scale.set(1.18, 0.95, 1); fore.add(cuff);
    for (const z of [0.15, 0.23]) { const fold = M(new THREE.TorusGeometry(0.052, 0.0045, 6, 20), sm, 0, 0.002, z); fold.scale.set(1.18, 0.95, 1); fold.rotation.x = (z - 0.19) * 3; fore.add(fold); } // 布料皺褶
  }
  const thumb = [tb, t0, t1, t2];
  return {
    g, fore, fingers, thumb,
    /* f:四根手指各三個彎曲角度；t: 大拇指 [擺向, 外翻, 根部彎, 中間彎, 指尖彎]；sp: 手指張開 */
    pose(o) {
      o.f.forEach((a, i) => { const js = fingers[i]; js[0].rotation.set(-a[0], (i - 1.5) * -(o.sp || 0.04), 0); js[1].rotation.x = -a[1]; js[2].rotation.x = -a[2]; });
      const t = o.t; tb.rotation.set(0, t[0], t[1]); t0.rotation.x = -t[2]; t1.rotation.x = -t[3]; t2.rotation.x = -t[4];
      if (o.w) fore.rotation.set(o.w[0], o.w[1], o.w[2] || 0);
    },
  };
}

/* ---------- 第一人稱的武器：原點在握把頂端（虎口的位置），槍管朝 -z，上方 +y ---------- */
let woodTex = null, checkTex = null;
function woodTexture() { // 木紋：底色漸層＋彎曲的年輪線＋細孔
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#6a3d1d'); gr.addColorStop(0.5, '#80502a'); gr.addColorStop(1, '#613819'); x.fillStyle = gr; x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 80; i++) { x.strokeStyle = 'rgba(' + (35 + Math.random() * 30 | 0) + ',' + (18 + Math.random() * 14 | 0) + ',8,' + (0.2 + Math.random() * 0.35).toFixed(2) + ')'; x.lineWidth = 0.5 + Math.random() * 2.4; x.beginPath(); let px = Math.random() * 256; x.moveTo(px, 0); for (let y = 0; y <= 512; y += 16) { px += Math.sin(y * 0.018 + i) * 1.5 + (Math.random() - 0.5) * 1.1; x.lineTo(px, y); } x.stroke(); }
  for (let i = 0; i < 700; i++) { x.fillStyle = 'rgba(25,12,4,0.22)'; x.fillRect(Math.random() * 256, Math.random() * 512, 1, 2 + Math.random() * 4); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function checkerTexture() { // 握把的菱形格紋（當凹凸貼圖）
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#909090'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#2a2a2a'; x.lineWidth = 1.6; for (let k = -128; k < 256; k += 8) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 128, 128); x.stroke(); x.beginPath(); x.moveTo(k, 128); x.lineTo(k + 128, 0); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function gunLib() { // 給 guns.js 用的同一套材質貼圖與小工具
  if (!bumpTex) { bumpTex = noiseTex(256, false); stippleTex = noiseTex(128, true); }
  if (!woodTex) { woodTex = woodTexture(); checkTex = checkerTexture(); }
  return { roundedBox, seg, bumpTex, stippleTex, woodTex, checkTex, V3 };
}
function gunModel(id) {
  if (!bumpTex) { bumpTex = noiseTex(256, false); stippleTex = noiseTex(128, true); }
  if (!woodTex) { woodTex = woodTexture(); checkTex = checkerTexture(); }
  if (FPV.extra[id]) return addFlash(FPV.extra[id](gunLib(), id));
  const g = new THREE.Group(), slide = new THREE.Group(); g.add(slide);
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b3e44, metalness: 0.7, roughness: 0.33, bumpMap: bumpTex, bumpScale: 0.00006 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b8e93, metalness: 0.88, roughness: 0.26 });           // 槍管、槍機的亮面金屬
  const blued = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.8, roughness: 0.27 });            // 散彈槍的烤藍
  const poly = new THREE.MeshStandardMaterial({ color: 0x2a2b2f, metalness: 0.05, roughness: 0.68, bumpMap: stippleTex, bumpScale: 0.0004 });
  const polyS = new THREE.MeshStandardMaterial({ color: 0x2c2d31, metalness: 0.05, roughness: 0.9, bumpMap: stippleTex, bumpScale: 0.0014 }); // 握把止滑顆粒
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, metalness: 0.2, roughness: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.45, metalness: 0, bumpMap: woodTex, bumpScale: 0.00015 });
  const woodC = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xa8a8a8, roughness: 0.75, metalness: 0, bumpMap: checkTex, bumpScale: 0.0007 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd2a948, metalness: 0.9, roughness: 0.22 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb3241e, roughness: 0.45 });
  const dot = new THREE.MeshBasicMaterial({ color: 0xf4f0d8 });
  const M = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); (parent || g).add(o); return o; };
  const B = (w, h, d, m, x, y, z, parent, r) => M(r ? roundedBox(w, h, d, r, 3) : new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  const rod = (a, b, r, m, parent, seg) => { const A = new V3(...a), C = new V3(...b), L = A.distanceTo(C), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg || 10), m); o.position.copy(A).add(C).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new V3(0, 1, 0), C.clone().sub(A).normalize()); (parent || g).add(o); return o; };
  const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };
  /* 側面輪廓（z, y 座標）擠出成厚度 w 的零件，邊緣倒角；holes 是挖空的洞（例如扳機護弓） */
  const prof = (pts, w, bev, m, parent, holes) => {
    const sh = shapeOf(pts); if (holes) for (const h of holes) sh.holes.push(shapeOf(h));
    const d = Math.max(0.0004, w - 2 * bev), geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * 0.8, bevelOffset: -bev * 0.8, bevelSegments: 2, curveSegments: 4 });
    geo.rotateY(-Math.PI / 2); geo.translate(d / 2, 0, 0);
    const o = new THREE.Mesh(geo, m); (parent || g).add(o); return o;
  };
  const info = { g, slide, sightY: 0.05, muzzle: new V3(0, 0.03, -0.2), adsZ: -0.3 };
  if (id === 'pistol') {
    // 滑套：前端上緣倒斜角；後段、前段都有防滑鋸齒；右邊退殼口看得到槍管後端
    prof([[0.022, 0.0168], [0.022, 0.0447], [0.0192, 0.0472], [-0.156, 0.0472], [-0.1648, 0.0398], [-0.1648, 0.0168]], 0.0256, 0.0018, metal, slide);
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) B(0.0009, 0.021, 0.0011, dark, s * 0.0129, 0.0318, 0.0185 - k * 0.0024, slide);
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) B(0.0009, 0.015, 0.001, dark, s * 0.0129, 0.0335, -0.128 - k * 0.0024, slide);
    B(0.0016, 0.0105, 0.035, dark, 0.0124, 0.041, -0.05, slide); B(0.0118, 0.0062, 0.033, steel, 0.0045, 0.0456, -0.05, slide); // 退殼口、槍管後端
    B(0.0014, 0.0042, 0.013, steel, 0.0129, 0.0392, -0.027, slide);                                                   // 抽殼鉤
    B(0.0163, 0.021, 0.0012, poly, 0, 0.0315, 0.0226, slide);                                                         // 滑套後蓋板
    B(0.0034, 0.006, 0.0044, dark, 0, 0.0498, -0.1545, slide); B(0.0016, 0.0016, 0.0006, dot, 0, 0.0508, -0.1521, slide); // 準星＋白點
    B(0.0186, 0.0032, 0.0062, dark, 0, 0.0486, 0.0143, slide); for (const s of [-1, 1]) { B(0.0065, 0.0042, 0.0062, dark, s * 0.006, 0.0518, 0.0143, slide); B(0.0015, 0.0015, 0.0006, dot, s * 0.0062, 0.052, 0.0176, slide); } // 照門（中間缺口）
    rod([0, 0.034, -0.1649], [0, 0.034, -0.1656], 0.0049, steel, slide, 16); rod([0, 0.034, -0.1655], [0, 0.034, -0.166], 0.003, dark, slide, 12); // 槍口
    // 槍身：下方有戰術滑軌；方形扳機護弓（中間挖空）；彎的扳機（中間有保險片）
    prof([[0.013, -0.0035], [0.013, 0.0168], [-0.1525, 0.0168], [-0.1525, 0.0045], [-0.141, -0.0015], [-0.074, -0.0035]], 0.0236, 0.0016, poly);
    for (let k = 0; k < 3; k++) B(0.0238, 0.0013, 0.0042, dark, 0, -0.0012, -0.1 - k * 0.0095);
    prof([[-0.012, 0.0005], [-0.012, -0.0245], [-0.0705, -0.0245], [-0.0752, -0.0195], [-0.0752, 0.0005]], 0.0078, 0.0012, poly, g, [[[-0.0168, -0.0015], [-0.0168, -0.0198], [-0.0668, -0.0198], [-0.0705, -0.0162], [-0.0705, -0.0015]]]);
    for (let k = 0; k < 4; k++) B(0.0082, 0.0014, 0.001, dark, 0, -0.008 - k * 0.003, -0.0753);                    // 護弓前面的止滑紋
    rod([0, 0.0005, -0.0345], [0, -0.009, -0.0378], 0.0023, dark); rod([0, -0.009, -0.0378], [0, -0.0168, -0.0362], 0.0023, dark); B(0.0012, 0.012, 0.0012, steel, 0, -0.008, -0.0385); // 扳機＋保險片
    B(0.0022, 0.0042, 0.019, dark, -0.0128, 0.0128, -0.031); B(0.0018, 0.0032, 0.008, dark, -0.0126, 0.0085, -0.052); B(0.0018, 0.0032, 0.008, dark, 0.0126, 0.0085, -0.052); // 滑套卡榫、分解桿
    // 握把：止滑顆粒、前緣指槽、上方的虎口護板、彈匣卡榫、彈匣底板
    const grip = new THREE.Group(); grip.position.set(0, 0.002, -0.008); grip.rotation.x = -0.3; g.add(grip);
    B(0.0295, 0.104, 0.047, polyS, 0, -0.052, 0.008, grip, 0.006); B(0.031, 0.008, 0.05, dark, 0, -0.106, 0.009, grip, 0.002); B(0.026, 0.0035, 0.044, poly, 0, -0.1105, 0.009, grip, 0.0012);
    for (let k = 0; k < 3; k++) { const fg = M(new THREE.SphereGeometry(0.004, 10, 6), poly, 0, -0.024 - k * 0.022, -0.016, grip); fg.scale.set(3.6, 1, 1); }
    B(0.022, 0.008, 0.018, poly, 0, -0.003, 0.034, grip, 0.003); B(0.004, 0.007, 0.008, dark, -0.0155, -0.012, -0.011, grip, 0.001);
    info.sightY = 0.052; info.muzzle.set(0, 0.034, -0.17); info.adsZ = -0.435; info.hip = [0.11, -0.112, -0.42];
  } else if (id === 'smg') {
    // 上機匣（倒角輪廓）＋上方長導軌；後照門（圓孔）、前準星（護耳）
    prof([[0.062, 0.0085], [0.062, 0.05], [0.0555, 0.0565], [-0.15, 0.0565], [-0.155, 0.051], [-0.155, 0.0085]], 0.04, 0.003, metal, slide);
    B(0.0215, 0.0042, 0.27, metal, 0, 0.0585, -0.085); for (let k = 0; k < 20; k++) B(0.0232, 0.0036, 0.0062, metal, 0, 0.0622, 0.042 - k * 0.0132, g, 0.0006); // 導軌
    B(0.024, 0.008, 0.02, metal, 0, 0.066, 0.042, g, 0.002); M(new THREE.TorusGeometry(0.0058, 0.0021, 8, 18), dark, 0, 0.0775, 0.042); for (const s of [-1, 1]) B(0.003, 0.019, 0.017, metal, s * 0.0098, 0.0745, 0.042, g, 0.001); // 後照門
    B(0.02, 0.01, 0.018, metal, 0, 0.067, -0.212, g, 0.002); B(0.0025, 0.012, 0.0026, dark, 0, 0.0715, -0.212); for (const s of [-1, 1]) B(0.003, 0.017, 0.013, metal, s * 0.0092, 0.0745, -0.212, g, 0.001); // 前準星＋護耳
    // 右邊退殼口（看得到亮亮的槍機）、左邊拉柄槽＋拉柄
    B(0.0016, 0.0165, 0.037, dark, 0.0201, 0.035, -0.045); B(0.0012, 0.012, 0.03, steel, 0.0194, 0.035, -0.045);
    B(0.0016, 0.0062, 0.095, dark, -0.0201, 0.045, -0.072); rod([-0.02, 0.045, -0.115], [-0.033, 0.045, -0.115], 0.0042, metal, g, 10); M(new THREE.SphereGeometry(0.0055, 10, 8), metal, -0.034, 0.045, -0.115);
    // 下機匣、彈匣井、選擇鈕、彈匣卡榫
    B(0.036, 0.022, 0.14, metal, 0, -0.001, -0.02, g, 0.003); B(0.034, 0.012, 0.046, metal, 0, -0.012, -0.07, g, 0.003);
    rod([-0.0185, 0.006, 0.022], [-0.021, 0.006, 0.022], 0.004, dark, g, 12); { const lv = B(0.0018, 0.0036, 0.016, red, -0.021, 0.006, 0.016); lv.rotation.x = 0.4; }
    rod([0.018, -0.004, -0.05], [0.021, -0.004, -0.05], 0.0035, dark, g, 10);
    // 護木：通風孔、側邊安裝孔、底下止滑紋
    B(0.046, 0.046, 0.15, poly, 0, 0.02, -0.19, g, 0.007);
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { B(0.0016, 0.008, 0.02, dark, s * 0.0231, 0.03, -0.135 - k * 0.026, g, 0.0008); B(0.0016, 0.006, 0.012, dark, s * 0.0231, 0.008, -0.14 - k * 0.026, g, 0.0008); }
    for (let k = 0; k < 9; k++) B(0.03, 0.0012, 0.004, dark, 0, -0.0035, -0.13 - k * 0.014);
    // 槍管、消焰器（有開槽）
    rod([0, 0.026, -0.265], [0, 0.026, -0.3], 0.0075, steel, g, 14); rod([0, 0.026, -0.3], [0, 0.026, -0.336], 0.0105, metal, g, 16);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; B(0.0018, 0.0018, 0.022, dark, Math.cos(a) * 0.0103, 0.026 + Math.sin(a) * 0.0103, -0.322); }
    rod([0, 0.026, -0.3361], [0, 0.026, -0.337], 0.0062, dark, g, 12);
    // 彎彈匣：一節一節往前彎，兩側有加強肋，底板
    const mag = new THREE.Group(); mag.position.set(0, -0.016, -0.07); g.add(mag);
    for (let k = 0; k < 5; k++) { const sg = new THREE.Group(); sg.position.set(0, -k * 0.026, -k * 0.0065); sg.rotation.x = -k * 0.065; mag.add(sg); B(0.026, 0.028, 0.034, dark, 0, -0.012, 0, sg, 0.003); for (const s of [-1, 1]) B(0.0015, 0.024, 0.004, dark, s * 0.0135, -0.012, 0.008, sg); }
    B(0.03, 0.007, 0.04, metal, 0, -0.136, -0.04, mag, 0.002);
    // 握把（止滑）＋指槽、扳機護弓（中空）、扳機
    const grip = new THREE.Group(); grip.position.set(0, 0, 0.012); grip.rotation.x = -0.32; g.add(grip);
    B(0.03, 0.1, 0.045, polyS, 0, -0.05, 0.006, grip, 0.006); B(0.032, 0.006, 0.048, dark, 0, -0.101, 0.006, grip, 0.002); for (let k = 0; k < 3; k++) { const fg = M(new THREE.SphereGeometry(0.004, 10, 6), poly, 0, -0.026 - k * 0.022, -0.0165, grip); fg.scale.set(3.7, 1, 1); }
    prof([[-0.004, -0.0095], [-0.004, -0.0315], [-0.052, -0.0315], [-0.056, -0.027], [-0.056, -0.0095]], 0.0075, 0.0012, metal, g, [[[-0.008, -0.012], [-0.008, -0.027], [-0.0505, -0.027], [-0.0525, -0.0245], [-0.0525, -0.012]]]);
    rod([0, -0.008, -0.021], [0, -0.0165, -0.0245], 0.0022, dark); rod([0, -0.0165, -0.0245], [0, -0.0232, -0.0228], 0.0022, dark);
    // 收起來的槍托（緩衝管＋後板＋背帶環）
    rod([0, 0.03, 0.062], [0, 0.03, 0.118], 0.0125, metal, g, 16); B(0.03, 0.05, 0.008, poly, 0, 0.026, 0.118, g, 0.003); { const lp = M(new THREE.TorusGeometry(0.008, 0.002, 6, 14), metal, 0.017, 0.03, 0.09); lp.rotation.y = Math.PI / 2; }
    info.sightY = 0.0775; info.muzzle.set(0, 0.026, -0.34); info.adsZ = -0.27; info.hip = [0.1, -0.13, -0.31];
  } else if (id === 'shotgun') {
    // 機匣（烤藍、倒角輪廓）：右邊退殼口、下面裝填口、左側雕花框線
    prof([[0.04, -0.012], [0.04, 0.028], [0.022, 0.0515], [-0.165, 0.0515], [-0.17, 0.0465], [-0.17, -0.012]], 0.036, 0.0028, blued, slide);
    B(0.0016, 0.024, 0.062, dark, 0.0181, 0.03, -0.085); B(0.0012, 0.018, 0.05, steel, 0.0175, 0.03, -0.085);
    B(0.022, 0.0016, 0.072, dark, 0, -0.0121, -0.1); B(0.016, 0.0012, 0.05, steel, 0, -0.0115, -0.1);
    { const L = -0.0182; B(0.0006, 0.0008, 0.15, steel, L, 0.044, -0.075); B(0.0006, 0.0008, 0.15, steel, L, -0.006, -0.075); B(0.0006, 0.05, 0.0008, steel, L, 0.019, -0.15); B(0.0006, 0.042, 0.0008, steel, L, 0.015, 0.0); }
    // 槍管＋通風槍管肋＋準星珠
    rod([0, 0.038, -0.17], [0, 0.038, -0.68], 0.0108, blued, g, 18); rod([0, 0.038, -0.6795], [0, 0.038, -0.681], 0.0082, dark, g, 14);
    B(0.0085, 0.0028, 0.49, blued, 0, 0.0525, -0.425); for (let k = 0; k < 12; k++) B(0.0045, 0.0045, 0.006, blued, 0, 0.049, -0.19 - k * 0.04);
    M(new THREE.SphereGeometry(0.0026, 10, 8), brass, 0, 0.0565, -0.665); M(new THREE.SphereGeometry(0.0017, 8, 6), dot, 0, 0.0555, -0.42);
    // 彈倉管＋管帽（有紋）＋槍管箍
    rod([0, 0.012, -0.17], [0, 0.012, -0.6], 0.0095, blued, g, 16); rod([0, 0.012, -0.6], [0, 0.012, -0.632], 0.0112, blued, g, 16);
    for (let k = 0; k < 6; k++) rod([0, 0.012, -0.603 - k * 0.0048], [0, 0.012, -0.6052 - k * 0.0048], 0.0116, dark, g, 16);
    rod([0, 0.012, -0.582], [0, 0.012, -0.592], 0.0118, blued, g, 16); rod([0, 0.038, -0.582], [0, 0.038, -0.592], 0.0124, blued, g, 16); B(0.008, 0.026, 0.01, blued, 0, 0.025, -0.587);
    // 泵動護木（木頭、一圈一圈的握溝）＋連桿（跟著護木前後動）
    const pump = new THREE.Group(); pump.position.set(0, 0.012, -0.36); g.add(pump); info.pump = pump;
    { const pc = rod([0, 0, 0.085], [0, 0, -0.085], 0.0192, wood, pump, 20); pc.scale.set(1.08, 1, 0.94); } // 圓柱形護木（左右寬一點）
    for (let k = 0; k < 10; k++) { const rg = M(new THREE.TorusGeometry(0.0193, 0.0014, 6, 24), dark, 0, 0, -0.072 + k * 0.016, pump); rg.scale.set(1.08, 0.94, 1); } // 一圈一圈的握溝
    for (const z of [0.085, -0.085]) { const cp = rod([0, 0, z], [0, 0, z + (z > 0 ? 0.004 : -0.004)], 0.0182, dark, pump, 20); cp.scale.set(1.08, 1, 0.94); }
    for (const s of [-1, 1]) rod([s * 0.0165, -0.004, 0.085], [s * 0.0165, -0.004, 0.19], 0.0018, steel, pump, 8);
    // 握把（木頭、格紋、黑色底蓋、背帶環）＋扳機護弓、扳機、橫推保險（紅圈）、槍機釋放桿
    const grip = new THREE.Group(); grip.position.set(0, -0.002, 0.04); grip.rotation.x = -0.45; g.add(grip);
    B(0.034, 0.11, 0.05, wood, 0, -0.05, 0.012, grip, 0.009); for (const s of [-1, 1]) B(0.002, 0.06, 0.032, woodC, s * 0.0167, -0.052, 0.012, grip, 0.0008);
    B(0.036, 0.008, 0.052, dark, 0, -0.106, 0.012, grip, 0.003); M(new THREE.TorusGeometry(0.0065, 0.0018, 6, 12), steel, 0, -0.114, 0.022, grip);
    prof([[0.022, -0.012], [0.022, -0.032], [-0.03, -0.032], [-0.036, -0.026], [-0.036, -0.012]], 0.0075, 0.0012, blued, g, [[[0.018, -0.0145], [0.018, -0.0275], [-0.03, -0.0275], [-0.032, -0.025], [-0.032, -0.0145]]]);
    rod([0, -0.012, 0.002], [0, -0.019, -0.002], 0.0022, steel); rod([0, -0.019, -0.002], [0, -0.0245, 0.0005], 0.0022, steel);
    rod([-0.0195, -0.007, 0.014], [0.0195, -0.007, 0.014], 0.0038, dark, g, 12); rod([-0.0195, -0.007, 0.014], [-0.0185, -0.007, 0.014], 0.0041, red, g, 12);
    B(0.0018, 0.0035, 0.014, steel, -0.0186, -0.006, -0.014);
    info.sightY = 0.0565; info.muzzle.set(0, 0.038, -0.682); info.adsZ = -0.2; info.hip = [0.11, -0.15, -0.23];
  } else if (id === 'bat') {
    const wood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xfff0dc, roughness: 0.42, metalness: 0 });
    const bt = M(new THREE.CylinderGeometry(0.034, 0.016, 0.84, 18), wood, 0, 0.42, 0); M(new THREE.SphereGeometry(0.034, 16, 10), wood, 0, 0.84, 0); M(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 16), new THREE.MeshStandardMaterial({ color: 0x5a3a1b, roughness: 0.6 }), 0, -0.004, 0);
    for (let k = 0; k < 6; k++) { const t = M(new THREE.CylinderGeometry(0.0172, 0.0172, 0.018, 14), new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 }), 0, 0.03 + k * 0.02, 0); }
  } else if (id === 'knife') {
    B(0.022, 0.11, 0.028, new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.7 }), 0, -0.055, 0, g, 0.008); B(0.034, 0.008, 0.04, metal, 0, 0.004, 0, g, 0.002);
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.26, 0); sh.quadraticCurveTo(0.3, 0.004, 0.32, 0.03); sh.quadraticCurveTo(0.2, 0.05, 0, 0.05); sh.lineTo(0, 0);
    const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: 0xd0d5da, metalness: 0.9, roughness: 0.18 }));
    bl.rotation.set(0, 0, Math.PI / 2); bl.scale.set(0.62, 0.8, 1); bl.position.set(0.02, 0.008, -0.004); g.add(bl); // 刀刃約 20 公分
  }
  if (id === 'bat' || id === 'knife') return info;
  return addFlash(info);
}
// 槍口火光（開槍時亮一下）
function addFlash(info) {
  if (!info.muzzle) return info;
  const fc = document.createElement('canvas'); fc.width = fc.height = 64; const fx = fc.getContext('2d'), gr = fx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.3, 'rgba(255,200,90,.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)'); fx.fillStyle = gr; fx.fillRect(0, 0, 64, 64);
  const fm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flash = new THREE.Group(); flash.position.copy(info.muzzle); info.g.add(flash);
  for (let k = 0; k < 3; k++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.09 * (info.flashS || 1), 0.09 * (info.flashS || 1)), fm); q.rotation.set(k === 0 ? 0 : Math.PI / 2, k === 2 ? Math.PI / 2 : 0, k * 0.7); flash.add(q); }
  flash.visible = false; info.flash = flash;
  return info;
}

/* ---------- 用人物模型本身的手臂（真實的手形、指甲、皮膚貼圖和角色自己的袖子） ----------
   從角色的骨架模型只留下手臂的三角形，放進第一人稱的小場景：肩膀在眼睛下方，手腕用兩節 IK 拉到握把，
   手掌方向照每種武器的設定（GRIPS），手指用「不穿進槍、盡量貼住」自動算角度，所以每個角色手的大小不同也包得好。
   人物模型還沒載入時，先用上面拼出來的手。 */
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, ZAX = new V3(0, 0, 1);
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _q = new Q4(), _q2 = new Q4(), _m = new THREE.Matrix4();
const AV = FPV.av = { arms: null, name: '', fail: {}, off: [0, -0.07, -0.15], pole: [0.25, -1, 0.6], tone: 0.42 }; // 手肘往下彎：前臂從畫面下方幾乎垂直伸上來，袖子才不會擋住手
const DS = 1.45, vmf = () => U.lerp(0.82, 0.7, ads); // 手和槍用比較窄的視角畫、放遠一點（看起來一樣大，但手臂可以自然伸直）
const RAD = [0.0105, 0.0086, 0.0092, 0.0088, 0.0078]; // 大拇指～小指的粗細（男生的手，依手的大小縮放）
/* 每種武器的握法（武器座標）：K＝中指根的位置，z＝手腕→中指根的方向，x＝食指根→小指根的方向；
   trig＝食指指腹要放的位置（扳機），thumb＝大拇指指尖要放的位置，fist＝握拳 */
const GRIPS = {
  pistol: { R: { K: [0.0255, -0.0365, -0.021], z: [0.02, 0.32, -0.95], x: [0, -0.96, 0.29], trig: [0.001, -0.01, -0.044], thumb: [-0.02, 0.006, -0.02] },
            L: { K: [-0.035, -0.044, -0.028], z: [0.12, 0.35, -0.93], x: [0.05, -0.95, 0.3], thumb: [-0.024, -0.004, -0.062] } },
  smg: { R: { K: [0.0275, -0.036, -0.008], z: [0.02, 0.3, -0.95], x: [0, -0.95, 0.31], trig: [0.0, -0.01, -0.026], thumb: [-0.03, 0.03, -0.035] },
         L: { K: [0.022, -0.012, -0.16], z: [1, 0.15, -0.2], x: [0, 0, 1], thumb: [-0.027, 0.03, -0.2] } },
  shotgun: { R: { K: [0.03, -0.034, 0.014], z: [0.02, 0.25, -0.97], x: [0, -0.9, 0.43], trig: [0.0, -0.008, 0.002], thumb: [-0.026, 0.03, 0.0] },
             L: { K: [0.022, -0.019, -0.32], z: [1, 0.15, -0.1], x: [0, 0, 1], thumb: [-0.024, 0.03, -0.37] } },
  bat: { R: { K: [0.026, 0.11, -0.004], z: [0, 0, -1], x: [0, -1, 0], fist: 1 }, L: { K: [-0.026, 0.05, -0.004], z: [0, 0, -1], x: [0, -1, 0], fist: 1 } },
  knife: { R: { K: [0.024, -0.05, -0.006], z: [0, 0, -1], x: [0, -1, 0], thumb: [-0.012, -0.012, -0.02] } },
  // guns.js 會把新槍的握法加進來（FPV.GRIPS）
  fist: { R: { K: [0.13, -0.125, -0.4], z: [-0.1, 0.45, -0.88], x: [0.6, -0.7, -0.35], fist: 1 }, L: { K: [-0.13, -0.125, -0.4], z: [0.1, 0.45, -0.88], x: [-0.6, -0.7, -0.35], fist: 1 } },
};
FPV.GRIPS = GRIPS; FPV.gunModel = id => gunModel(id);
function armsFor(p) {
  const PP = G.people; if (!PP || !PP.ready || FPV.noArms) return null;
  const name = p.h && (p.h.av || p.h.avFix); if (!name || !PP.avs[name] || AV.fail[name]) return null;
  if (AV.arms && AV.name === name) return AV.arms;
  if (AV.arms) { vmScene.remove(AV.arms.body); AV.arms.sm.geometry.dispose(); AV.arms = null; }
  try { AV.arms = makeArms(PP.avs[name]); AV.name = name; AV.rig = PP.avs[name].rig || name; } catch (e) { console.warn('fp arms', e); AV.fail[name] = true; AV.arms = null; }
  return AV.arms;
}
function makeArms(av) {
  const inner = THREE.SkeletonUtils.clone(av.fbx); inner.scale.setScalar(av.sc); inner.rotation.y = av.flip ? Math.PI : 0;
  inner.traverse(o => { if (o.userData.lkAcc) o.visible = false; }); // 帽子、眼鏡在鏡頭前面，第一人稱手臂不要
  let mesh = null; inner.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  // 只留手臂：三個頂點主要都跟著手臂／手／手指骨頭的三角形
  const bn = mesh.skeleton.bones.map(b => b.name), keep = new Set(); bn.forEach((n, i) => { if (/_[RL]_(UpperArm|Forearm|Hand|Finger)/.test(n)) keep.add(i); });
  const g = mesh.geometry, A = g.attributes, I = g.index ? g.index.array : null, si = A.skinIndex.array, sw = A.skinWeight.array;
  const names = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].filter(n => A[n]), out = {}; names.forEach(n => out[n] = []);
  const dom = v => { let b = -1, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return b; };
  const total = I ? I.length : A.position.count, groups = g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }], ng = [];
  let kept = 0;
  for (const gr of groups) {
    const st = kept;
    for (let t = gr.start; t < gr.start + gr.count; t += 3) {
      const v0 = I ? I[t] : t, v1 = I ? I[t + 1] : t + 1, v2 = I ? I[t + 2] : t + 2;
      if (!keep.has(dom(v0)) || !keep.has(dom(v1)) || !keep.has(dom(v2))) continue; kept++;
      for (const v of [v0, v1, v2]) for (const n of names) { const a = A[n], s = a.itemSize; for (let c = 0; c < s; c++) out[n].push(a.array[v * s + c]); }
    }
    if (kept > st) ng.push({ start: st * 3, count: (kept - st) * 3, materialIndex: gr.materialIndex || 0 });
  }
  const geo = new THREE.BufferGeometry(); for (const n of names) geo.setAttribute(n, new THREE.BufferAttribute(new A[n].array.constructor(out[n]), A[n].itemSize, A[n].normalized));
  for (const x of ng) geo.addGroup(x.start, x.count, x.materialIndex);
  const mats = [].concat(mesh.material).map(m => { const s = new THREE.MeshStandardMaterial({ map: m.map || null, roughness: 0.72, metalness: 0, alphaTest: m.alphaTest || 0, side: m.side }); return s; });
  const sm = new THREE.SkinnedMesh(geo, mats); sm.bind(mesh.skeleton, mesh.bindMatrix); sm.frustumCulled = false;
  mesh.parent.add(sm); mesh.parent.remove(mesh);
  // 身體轉成面向 -z（鏡頭看的方向），眼睛放在原點
  const body = new THREE.Group(); body.rotation.y = Math.PI; body.add(inner); vmScene.add(body); body.updateMatrixWorld(true);
  const B = n => inner.getObjectByName('Bip01_' + n), W = b => b.getWorldPosition(new V3());
  const head = W(B('Head')); body.position.set(-head.x + AV.off[0], -head.y - 0.075 + AV.off[1], -head.z + 0.09 + AV.off[2]); body.updateMatrixWorld(true);
  const side = (S, sg) => {
    const o = { S, sg, up: B(S + '_UpperArm'), fore: B(S + '_Forearm'), hand: B(S + '_Hand'), f: [] };
    for (let i = 0; i < 5; i++) o.f.push([B(S + '_Finger' + i), B(S + '_Finger' + i + '1'), B(S + '_Finger' + i + '2')]);
    o.q0 = new Map(); for (const b of [o.up, o.fore, o.hand].concat(...o.f)) o.q0.set(b, b.quaternion.clone());
    o.a = W(o.up).distanceTo(W(o.fore)); o.b = W(o.fore).distanceTo(W(o.hand));
    const fr = frameOf(o); o.off = o.hand.getWorldQuaternion(new Q4()).invert().multiply(fr.q); // 手的方向框架相對於手骨頭
    const d = W(o.f[2][0]).sub(W(o.hand)); o.mcp = new V3(d.dot(fr.x), d.dot(fr.y), d.dot(fr.z)); o.scale = o.mcp.length() / 0.092;
    o.len = o.f.map(ch => [ch[1].position.length(), ch[2].position.length(), ch[2].position.length() * 0.9]); // 每節長度（骨頭自己的單位）
    o.wl = W(o.f[2][1]).distanceTo(W(o.f[2][0])) / o.len[2][0]; // 骨頭單位 → 公尺
    o.palm = fr.y.clone().multiplyScalar(sg);
    o.sign = o.f.map(ch => ch.map((b, k) => flexSign(o, b, o.len[o.f.indexOf(ch)][k])));
    return o;
  };
  const RS = side('R', 1), LS = side('L', -1); RS.sm = LS.sm = sm; return { body, inner, sm, R: RS, L: LS };
}
function frameOf(o) { // X＝食指根→小指根，Z＝手腕→中指根，Y＝Z×X
  const h = o.hand.getWorldPosition(new V3()), x = o.f[4][0].getWorldPosition(new V3()).sub(o.f[1][0].getWorldPosition(_a)).normalize(), z = o.f[2][0].getWorldPosition(new V3()).sub(h).normalize();
  x.sub(_a.copy(z).multiplyScalar(x.dot(z))).normalize(); const y = new V3().crossVectors(z, x);
  return { x, y, z, q: new Q4().setFromRotationMatrix(_m.makeBasis(x, y, z)) };
}
function flexSign(o, b, len) { // 繞骨頭的 Z 軸轉正的角度時，指尖是不是往掌心彎
  b.updateMatrixWorld(true); const p0 = b.localToWorld(new V3(len, 0, 0)), q = b.quaternion.clone();
  b.quaternion.multiply(_q.setFromAxisAngle(ZAX, 0.3)); b.updateMatrixWorld(true); const p1 = b.localToWorld(new V3(len, 0, 0));
  b.quaternion.copy(q); b.updateMatrixWorld(true); return p1.sub(p0).dot(o.palm) >= 0 ? 1 : -1;
}
function setWorldQ(b, q) { b.parent.getWorldQuaternion(_q2); b.quaternion.copy(_q2.invert().multiply(q)); b.updateMatrixWorld(true); }
function aimAt(b, child, target) { // 轉骨頭，讓它的下一節指向 target
  const bp = b.getWorldPosition(_a), cp = child.getWorldPosition(_b); _c.copy(cp).sub(bp).normalize(); _d.copy(target).sub(bp).normalize();
  const q = new Q4().setFromUnitVectors(_c, _d).multiply(b.getWorldQuaternion(new Q4())); setWorldQ(b, q);
}
/* 兩節 IK：肩膀→手肘→手腕；手肘往 pole 方向彎。最後把手掌轉到 qHand，前臂跟著扭一點，手腕才不會扭成麻花 */
/* 第三人稱：上臂先繞自己的軸轉到手肘能自然彎的方向（手肘只能往一個方向彎），手肘的皮才不會扭成一團 */
function hingeUp(o, wrist) {
  o.up.updateWorldMatrix(true, false); const E = o.fore.getWorldPosition(new V3()), ax = E.clone().sub(o.up.getWorldPosition(new V3())).normalize(), n = new V3().crossVectors(ax, wrist.clone().sub(E).normalize()), sn = n.length(); if (sn < 0.05) return; n.multiplyScalar(1 / sn);
  const q = o.up.getWorldQuaternion(new Q4()), h = new V3(0, 0, -1).applyQuaternion(q); h.addScaledVector(ax, -h.dot(ax)).normalize(); const r = Math.atan2(new V3().crossVectors(h, n).dot(ax), h.dot(n)), k = U.clamp((sn - 0.05) / 0.2, 0, 1); setWorldQ(o.up, new Q4().setFromAxisAngle(ax, r * k).multiply(q));
}
function solveArm(o, wrist, qHand, pole) {
  const S = o.up.getWorldPosition(new V3()), a = o.a, b = o.b, dv = wrist.clone().sub(S); let d = dv.length(); const u = dv.multiplyScalar(1 / d);
  d = U.clamp(d, Math.abs(a - b) + 0.01, (a + b) * 0.999);
  const pl = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize(), ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  aimAt(o.up, o.fore, S.clone().addScaledVector(u, a * ca).addScaledVector(pl, a * sa)); if (o.hinge) hingeUp(o, S.clone().addScaledVector(u, d)); aimAt(o.fore, o.hand, S.clone().addScaledVector(u, d));
  const qf = o.fore.getWorldQuaternion(new Q4()), E = qf.invert().multiply(qHand).multiply(o.q0.get(o.hand).clone().invert()), ax = o.hand.position.clone().normalize();
  const dp = E.x * ax.x + E.y * ax.y + E.z * ax.z, tw = new Q4(ax.x * dp, ax.y * dp, ax.z * dp, E.w);
  if (tw.lengthSq() > 1e-9) { tw.normalize(); if (o.twistK !== undefined) tw.slerp(new Q4(), 1 - o.twistK); o.fore.quaternion.multiply(tw); o.fore.updateMatrixWorld(true); } // twistK：前臂只扭一部分（第三人稱看得到手肘，扭太多袖子會變形）
  setWorldQ(o.hand, qHand);
}
function flex(o, i, k, ang) { const b = o.f[i][k]; b.quaternion.copy(o.q0.get(b)).multiply(_q.setFromAxisAngle(ZAX, ang * o.sign[i][k])); }
/* 這隻手在武器座標裡的目標：手腕位置、手骨頭的世界旋轉 */
function handTarget(o, spec, M) {
  const x = new V3(...spec.x).transformDirection(M), z = new V3(...spec.z).transformDirection(M);
  x.sub(_a.copy(z).multiplyScalar(x.dot(z))).normalize(); const y = new V3().crossVectors(z, x);
  const qf = new Q4().setFromRotationMatrix(_m.makeBasis(x, y, z)), K = new V3(...spec.K).applyMatrix4(M);
  const wrist = K.sub(x.multiplyScalar(o.mcp.x)).sub(y.multiplyScalar(o.mcp.y)).sub(z.multiplyScalar(o.mcp.z));
  return { wrist, q: qf.multiply(o.off.clone().invert()) };
}
/* ---- 手指自動貼合 ---- */
function obstacles(gi) { // 武器上每個零件的方塊（武器座標）
  const list = []; if (!gi) return list; gi.g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(gi.g.matrixWorld).invert();
  const walk = o => { if (o === gi.flash) return; if (o.isMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox; list.push({ mi: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).invert(), c: bb.getCenter(new V3()), h: bb.getSize(new V3()).multiplyScalar(0.5) }); } for (const c of o.children) walk(c); };
  walk(gi.g); return list;
}
const _t = new V3();
function sdist(list, p) {
  let best = 1e9;
  for (const b of list) {
    if (b.seg) { _t.copy(p).sub(b.a); const t = U.clamp(_t.dot(b.d) / b.l2, 0, 1); const dd = _t.sub(_b.copy(b.d).multiplyScalar(t)).length() - b.r; if (dd < best) best = dd; continue; }
    _t.copy(p).applyMatrix4(b.mi).sub(b.c); const qx = Math.abs(_t.x) - b.h.x, qy = Math.abs(_t.y) - b.h.y, qz = Math.abs(_t.z) - b.h.z;
    const o = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0); if (o < best) best = o;
  }
  return best;
}
function chainPts(o, i, inv) { const ch = o.f[i], L = o.len[i], pts = []; for (let k = 0; k < 3; k++) for (const t of [0.5, 1]) pts.push(ch[k].localToWorld(new V3(L[k] * t, 0, 0)).applyMatrix4(inv)); return pts; }
function descend(v, set, energy, lo, hi, it) {
  let e = energy(), step = 0.25;
  for (let k = 0; k < it && step > 0.006; k++) { let imp = false; for (let i = 0; i < v.length; i++) for (const s of [step, -step]) { const old = v[i]; v[i] = U.clamp(old + s, lo[i], hi[i]); set(v); const e2 = energy(); if (e2 < e - 1e-12) { e = e2; imp = true; } else { v[i] = old; set(v); } } if (!imp) step /= 2; }
  return e;
}
function fitHand(o, spec, obs, inv, seed) { // obs 會被改（握拳時加上自己的手指）；seed：從這組角度開始找（跟它差不多的握法）
  const res = { f: [], t: null }, sc = o.scale, pal = frameOf(o).y.multiplyScalar(o.sg); // 現在的掌心方向
  for (let i = 1; i < 5; i++) {
    const r = RAD[i] * sc, ch = o.f[i], set = v => { for (let k = 0; k < 3; k++) flex(o, i, k, v[k]); ch[0].updateMatrixWorld(true); };
    if (spec.fist) { set([1.45 + i * 0.03, 1.75, 1.1]); res.f.push([1.45 + i * 0.03, 1.75, 1.1]); continue; }
    let en;
    if (i === 1 && spec.trig) { const T = new V3(...spec.trig); en = () => { const ps = chainPts(o, i, inv); let e = 0; ps.forEach((q, k) => { const dd = sdist(obs, q) - r * (k > 3 ? 0.8 : 1); if (dd < 0) e += 400 * dd * dd; }); const pad = ch[2].localToWorld(new V3(o.len[i][2] * 0.55, 0, 0)).addScaledVector(pal, r * 0.5).applyMatrix4(inv); return e + 3 * pad.distanceToSquared(T); }; }
    else en = () => { const ps = chainPts(o, i, inv); let e = 0; ps.forEach((q, k) => { const dd = sdist(obs, q) - r * (k > 3 ? 0.88 : 1); e += dd < 0 ? 400 * dd * dd : (k < 1 ? 4 : 25) * dd * dd; }); return e; }; // 不穿模最重要，其次每節都要貼住
    let best = null, be = 1e9;
    for (const s0 of seed ? [seed.f[i - 1]] : [[0.7, 1.1, 0.6], [1.1, 1.3, 0.6], [0.4, 1.4, 0.9], [1.3, 0.8, 0.4]]) { const v = s0.slice(); set(v); const e = descend(v, set, en, [-0.3, -0.1, -0.1], [1.7, 1.9, 1.5], 400); if (e < be) { be = e; best = v; } }
    set(best); res.f.push(best);
  }
  // 大拇指：第一節三個方向都能轉，後兩節彎
  const th = o.f[0], tq = o.q0.get(th[0]), eu = new THREE.Euler(), tr = RAD[0] * sc;
  const tset = v => { th[0].quaternion.copy(tq).multiply(_q.setFromEuler(eu.set(v[0], v[1], v[2]))); flex(o, 0, 1, v[3]); flex(o, 0, 2, v[4]); th[0].updateMatrixWorld(true); };
  if (spec.fist || spec.thumb) {
    // 握拳：大拇指扣在食指、中指的中間那節上（自己的手指當障礙物）；拿武器：指尖放到 spec.thumb
    const own = spec.fist ? fingerCaps(o, inv).slice(3) : [];
    const T = spec.fist ? o.f[1][1].getWorldPosition(new V3()).add(o.f[2][1].getWorldPosition(new V3())).multiplyScalar(0.5).applyMatrix4(inv) : new V3(...spec.thumb);
    if (spec.fist) obs = obs.concat(own);
    const en = () => { const ps = chainPts(o, 0, inv); let e = 0; ps.forEach((q, k) => { const dd = sdist(obs, q) - tr; e += dd < 0 ? 400 * dd * dd : (k >= 2 ? 0.25 * dd * dd : 0); }); return e + 2 * ps[5].distanceToSquared(T); };
    let best = null, be = 1e9;
    for (const s0 of seed ? [seed.t] : [[0, 0, 0.3, 0.2, 0.2], [0.6, 0, -0.4, 0.3, 0.3], [-0.6, 0.4, 0.4, 0.1, 0.2]]) { const v = s0.slice(); tset(v); const e = descend(v, tset, en, [-2, -2, -2, -0.4, -0.4], [2, 2, 2, 1.3, 1.3], 500); if (e < be) { be = e; best = v; } }
    tset(best); res.t = best;
  }
  return res;
}
function fingerCaps(o, inv) { // 這隻手的手指當成另一隻手的障礙物（膠囊）
  const out = [], sc = o.scale;
  for (let i = 0; i < 5; i++) { const ps = [o.f[i][0].getWorldPosition(new V3()).applyMatrix4(inv)].concat(chainPts(o, i, inv).filter((q, k) => k % 2)); for (let k = 0; k < ps.length - 1; k++) { const d = ps[k + 1].clone().sub(ps[k]); out.push({ seg: 1, a: ps[k], d, l2: Math.max(1e-8, d.lengthSq()), r: RAD[i] * sc }); } }
  const w = o.hand.getWorldPosition(new V3()).applyMatrix4(inv), k = o.f[2][0].getWorldPosition(new V3()).applyMatrix4(inv), d = k.clone().sub(w); out.push({ seg: 1, a: w, d, l2: d.lengthSq(), r: 0.02 * sc }); // 手掌
  return out;
}
const FIT = {}; // 算好的手指角度（角色｜武器）
/* 握刀柄（spec.bar＝柄多粗）：柄當成一根圓柱，手指真的繞過去、大拇指扣在對面。刀柄斜斜穿過手心的兩種極端（TLO、THI）各算一次，中間的內插 */
const TLO = -0.36, THI = 0.15, _fe = new THREE.Euler();
function fitBar(o, spec) {
  const M = new THREE.Matrix4().compose(new V3(0.09 * o.sg, -0.1, -0.44), new Q4().setFromEuler(new THREE.Euler(-0.35, 0.1 * o.sg, 0.35 * o.sg)), new V3(1, 1, 1)), inv = M.clone().invert(), a = new V3(0, -0.262, 0), d = new V3(0, 0.262, 0);
  const one = (t, seed) => { const tg = handTarget(o, tiltGrip(spec, t), M); solveArm(o, tg.wrist, tg.q, _pv.set(0.35 * o.sg, -1, 0.1)); return o.sm && spec.wrap !== 0 ? fitMesh(o, spec, inv, seed) : fitHand(o, spec, [{ seg: 1, a, d, l2: d.lengthSq(), r: spec.bar }], inv, seed); };
  const m = one(0), lo = one(TLO / 2, m); return { f: m.f, t: m.t, b: [one(TLO, lo), one(THI, m)] };
}
/* 手指照真的皮膚（網格頂點）貼住刀柄：每一節最靠近柄的那塊肉剛好碰到柄，不陷進去、也不翹開。FV：每根手指每一節的頂點（在那節骨頭自己的座標裡） */
function fingerVerts(o) {
  if (o.fv) return o.fv; const sm = o.sm, g = sm.geometry.attributes, bs = sm.skeleton.bones, inv = sm.skeleton.boneInverses, seen = new Set(), out = [0, 1, 2, 3, 4].map(() => [[], [], []]), map = new Map(); o.f.forEach((ch, i) => ch.forEach((b, k) => map.set(bs.indexOf(b), [i, k])));
  for (let v = 0; v < g.position.count; v++) { let b = -1, w = -1; for (let k = 0; k < 4; k++) if (g.skinWeight.array[v * 4 + k] > w) { w = g.skinWeight.array[v * 4 + k]; b = g.skinIndex.array[v * 4 + k]; } const q = map.get(b); if (!q || w < 0.55) continue; const p = new V3().fromBufferAttribute(g.position, v), ky = p.x.toFixed(4) + ',' + p.y.toFixed(4) + ',' + p.z.toFixed(4); if (seen.has(ky)) continue; seen.add(ky); out[q[0]][q[1]].push(p.applyMatrix4(sm.bindMatrix).applyMatrix4(inv[b])); }
  return (o.fv = out);
}
function fitMesh(o, spec, inv, seed) {
  const FV = fingerVerts(o), r = spec.bar, res = { f: [], t: null }, m = new THREE.Matrix4(), q = new V3(), tip = new V3();
  /* 一節：最近的頂點離柄表面多少（負的＝陷進去）；柄只到柄尾為止 */
  const segD = (i, k) => { m.multiplyMatrices(inv, o.f[i][k].matrixWorld); let d = 9; for (const v of FV[i][k]) { q.copy(v).applyMatrix4(m); const y = q.y < -0.256 ? -0.256 - q.y : 0, e = Math.hypot(Math.hypot(q.x, q.z) - r > 0 ? Math.hypot(q.x, q.z) - r : 0, y) || Math.hypot(q.x, q.z) - r; if (e < d) { d = e; tip.copy(q); } } return d; };
  for (let i = 1; i < 5; i++) { const ch = o.f[i], set = v => { cv = v; for (let k = 0; k < 3; k++) flex(o, i, k, v[k]); ch[0].updateMatrixWorld(true); }; let cv = [0, 0, 0];
    const en = () => { let e = 0; for (let k = 0; k < 3; k++) { const d = segD(i, k); e += d < -0.001 ? 60 * (d + 0.001) * (d + 0.001) : (k ? 6 : 1) * d * d; } const pv = res.f[i - 2]; return e * 1e3 + 0.06 * (cv[2] - 0.7 * cv[1]) ** 2 + (pv ? 0.05 * ((cv[0] - pv[0]) ** 2 + (cv[1] - pv[1]) ** 2) : 0) - 0.05 * (cv[0] + cv[1] + cv[2]); };
    let best = null, be = 1e9; for (const s0 of [[0.9, 1.0, 0.7], [1.3, 1.3, 0.9], [0.5, 1.3, 1.0], [1.5, 0.9, 0.6]].concat(seed ? [seed.f[i - 1]] : [])) { const v = s0.slice(); set(v); const e = descend(v, set, en, [-0.2, 0, 0], [1.75, 1.9, 1.35], 300) + (seed ? 0.002 * (Math.abs(v[0] - seed.f[i - 1][0]) + Math.abs(v[1] - seed.f[i - 1][1])) : 0); if (e < be) { be = e; best = v; } } set(best); res.f.push(best); }
  /* 大拇指：從另一邊扣過來，壓在食指、中指的指尖旁邊 */
  const th = o.f[0]; let cur; const tq = o.q0.get(th[0]), eu = new THREE.Euler(), T = new V3(...spec.thumb), caps = fingerCaps(o, inv).slice(3, 9), tset = v => { cur = v; th[0].quaternion.copy(tq).multiply(_q.setFromEuler(eu.set(v[0], v[1], v[2]))); flex(o, 0, 1, v[3]); flex(o, 0, 2, v[4]); th[0].updateMatrixWorld(true); }, tr = RAD[0] * o.scale;
  const en = () => { let e = 0; for (let k = 0; k < 3; k++) { const d = segD(0, k); e += d < -0.001 ? 60 * (d + 0.001) * (d + 0.001) : (k > 1 ? 3 : k ? 1 : 0) * d * d; } const ps = chainPts(o, 0, inv); for (let k = 2; k < 6; k++) { const d = sdist(caps, ps[k]) - tr * 0.8; if (d < 0) e += 30 * d * d; } return (e + 2.5 * ps[5].distanceToSquared(T)) * 1e3 + 0.02 * cur.reduce((a, x) => a + x * x, 0); }; 
  let best = null, be = 1e9; for (const s0 of [[0, 0, 0.3, 0.2, 0.2], [0.6, 0, -0.4, 0.3, 0.3], [-0.6, 0.4, 0.4, 0.1, 0.2]].concat(seed ? [seed.t] : [])) { const v = s0.slice(); tset(v); const e = descend(v, tset, en, [-1.2, -1.2, -1.2, -0.2, -0.2], [1.2, 1.2, 1.2, 1.0, 1.1], 300) + (seed ? 0.002 * v.reduce((a, x, k) => a + Math.abs(x - seed.t[k]), 0) : 0); if (e < be) { be = e; best = v; } } tset(best); res.t = best; return res;
}
FPV.fitMesh = fitMesh;
function barFingers(o, b, tl) { // 照刀柄斜多少把手指彎好
  const w = U.clamp((tl - TLO) / (THI - TLO), 0, 1), A = b[0], B = b[1], L = (x, y) => x + (y - x) * w, th = o.f[0], t = A.t.map((x, k) => L(x, B.t[k]));
  for (let i = 1; i < 5; i++) for (let k = 0; k < 3; k++) flex(o, i, k, L(A.f[i - 1][k], B.f[i - 1][k]));
  th[0].quaternion.copy(o.q0.get(th[0])).multiply(_q.setFromEuler(_fe.set(t[0], t[1], t[2]))); flex(o, 0, 1, t[3]); flex(o, 0, 2, t[4]); o.hand.updateMatrixWorld(true);
}
function applyFit(o, spec, r) {
  for (let i = 1; i < 5; i++) { const v = r.f[i - 1]; if (v) for (let k = 0; k < 3; k++) flex(o, i, k, v[k]); }
  const th = o.f[0], v = r.t; if (v) { th[0].quaternion.copy(o.q0.get(th[0])).multiply(_q.setFromEuler(new THREE.Euler(v[0], v[1], v[2]))); flex(o, 0, 1, v[3]); flex(o, 0, 2, v[4]); }
  o.hand.updateMatrixWorld(true);
}
/* 第一人稱的拳：跟第三人稱同一條時間曲線（models.js 的 MD.punchPhase），拳頭的位置（K）、手腕→指根方向（z）、食指→小指方向（x）在鏡頭座標裡。
   直拳（刺拳、直拳）：從護架直線打到畫面正中央，伸直時拳心轉向下；勾拳、擺拳：手肘往外抬，拳頭從旁邊畫弧線掃到中間；另一隻手收回下巴前 */
const _pv = new V3(), L3 = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
const bez = (A, C, B, t) => { const u = 1 - t; return [u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1], u * u * A[2] + 2 * u * t * C[2] + t * t * B[2]]; };
const palmDown = (z, sg) => { const Z = new V3(z[0], z[1], z[2]).normalize(), X = new V3(0, -sg, 0).cross(Z); return [X.x, X.y, X.z]; }; // 拳心朝下時的 x（X＝Y×Z，Y＝掌心×左右手）
const mixG = (A, B, t) => ({ K: L3(A.K, B.K, t), z: L3(A.z, B.z, t), x: L3(A.x, B.x, t) });
function fpFist(kind, ph) {
  const gR = GRIPS.fist.R, gL = GRIPS.fist.L, out = { R: { K: [0.125, -0.108, -0.39], z: gR.z, x: gR.x }, L: { K: [-0.125, -0.108, -0.39], z: gL.z, x: gL.x }, roll: 0, dip: 0 }; // 護架：雙拳在畫面下方兩側（比拿槍時高一點，看得到拳頭）
  if (!ph) return out;
  const S = ph.side, O = S === 'R' ? 'L' : 'R', sg = S === 'R' ? 1 : -1, g = out[S], e = ph.e, w = ph.w;
  let A, pole = null;
  if (kind === 'jab' || kind === 'cross') {
    const zp = [-0.08 * sg, 0.05, -1], load = { K: [g.K[0] + 0.01 * sg, g.K[1] - 0.012, g.K[2] + 0.035], z: g.z, x: g.x };
    A = mixG(load, { K: [kind === 'jab' ? -0.03 : 0.02, -0.07, -0.63], z: zp, x: palmDown(zp, sg) }, e); // 手臂整個伸直，從畫面下方斜斜打到中間
    out.roll = (kind === 'jab' ? 0.025 : 0.05) * sg * e * w; out.dip = 0.012 * e * w;
  } else {
    const big = kind === 'hookR', P0 = big ? [0.42 * sg, -0.04, -0.22] : [0.36 * sg, -0.09, -0.3], P1 = big ? [0.34 * sg, -0.04, -0.6] : [0.27 * sg, -0.07, -0.55], P2 = big ? [-0.1 * sg, -0.075, -0.46] : [-0.05 * sg, -0.06, -0.47];
    const z0 = big ? [-0.2 * sg, 0.35, -0.9] : [-0.25 * sg, 0.3, -0.92], z1 = [-0.85 * sg, big ? -0.05 : 0.04, -0.5];
    const K = e <= 1 ? bez(P0, P1, P2, e) : L3(P2, [P2[0] - 0.4 * sg, P2[1] - 0.06, P2[2] + 0.12], e - 1);
    A = { K, z: L3(z0, z1, Math.min(1, e)), x: L3(g.x, palmDown(z1, sg), Math.min(1, e)) };
    pole = L3([AV.pole[0] * sg, AV.pole[1], AV.pole[2]], [sg, 0.15, 0.35], w);
    out.roll = (big ? 0.07 : 0.04) * sg * Math.min(1, e) * w; out.dip = (big ? 0.025 : 0.01) * e * w;
  }
  out[S] = mixG(g, A, w); if (pole) out[S].pole = pole;
  const o = out[O]; out[O] = { K: [o.K[0] + 0.03 * sg * w, o.K[1] + 0.02 * w, o.K[2] + 0.05 * w], z: o.z, x: o.x }; // 另一隻手收到下巴前護著
  return out;
}
FPV.fpFist = fpFist;
/* 每格：依武器的位置把兩隻手臂擺好；第一次（換武器後）順便算手指 */
/* 日輪刀：手可以繞著刀柄轉一點（一樣握得住），每格挑手腕最不折的角度，手肘放在讓前臂最順的地方（不然揮刀時手腕會折成九十度，像骨折） */
function rotGrip(spec, phi) { if (!phi) return spec; const c = Math.cos(phi), s = Math.sin(phi), r = v => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; return Object.assign({}, spec, { K: r(spec.K), z: r(spec.z), x: r(spec.x) }); }
const _gS = new V3(), _gU = new V3();
/* 斜著握：手掌繞著掌心的方向轉一點（虎口貼近刀鍔、小指往柄尾收），手指一樣包得住刀柄 */
function tiltGrip(spec, a) { if (!a) return spec; const c = Math.cos(a), s = Math.sin(a), z = spec.z, x = spec.x; return Object.assign({}, spec, { z: [z[0] * c + x[0] * s, z[1] * c + x[1] * s, z[2] * c + x[2] * s], x: [x[0] * c - z[0] * s, x[1] * c - z[1] * s, x[2] * c - z[2] * s] }); }
/* 日輪刀（第一人稱的右手）：不是手去遷就刀，是拳頭照著前臂的方向自然握著、刀從拳頭裡伸出去，所以刀指到哪裡手腕都是順的。
   H＝兩手中間、D＝刀尖方向、sv＝手肘往外抬多少（弧度）。刀柄可以斜斜穿過手心（tl），還不夠的才折手腕（bend）。
   z＝拳頭朝的方向（垂直於刀，也就是最順的刀刃方向） */
const _s1 = new V3(), _s2 = new V3(), _s3 = new V3(), _s4 = new V3(), _s5 = new V3(), _s6 = new V3(), _s7 = new V3();
function swordArm(o, spec, H, D, sv, R, W) { /* W：第三人稱用（身體面向哪裡都可以）：p＝手肘垂向哪裡、b＝一開始往哪邊猜 */
  const cf = o.cf || (o.cf = o.hand.position.clone().normalize().applyQuaternion(o.q0.get(o.hand).clone().invert()).applyQuaternion(o.off.clone().invert())), K = spec.K, m = o.mcp, S = o.up.getWorldPosition(_s1), A = _s2.copy(H).addScaledVector(D, 0.125 + K[1]);
  R = R || {}; const z = R.z || (R.z = new V3()), wr = R.wr || (R.wr = new V3()), el = R.el || (R.el = new V3()), fa = R.fa || (R.fa = new V3()), pole = R.pole || (R.pole = new V3()), y = _s3, u = _s4, fd = _s5, e1 = _s6, e2 = _s7; let t = -0.2;
  fa.copy(A).sub(S); if (W) fa.add(W.b); else { fa.x -= 0.13 * o.sg; fa.y += 0.24; } fa.normalize(); z.copy(fa).addScaledVector(D, -fa.dot(D)); if (z.lengthSq() < 1e-4) z.set(0, 0, -1).addScaledVector(D, D.z); z.normalize();
  for (let it = 0; it < 6; it++) {
    const c = Math.cos(t), s = Math.sin(t); y.crossVectors(D, z); wr.copy(A).addScaledVector(y, -K[0] - m.y).addScaledVector(z, -K[2]).addScaledVector(D, c * m.x + s * m.z).addScaledVector(z, s * m.x - c * m.z);
    u.copy(wr).sub(S); let d = u.length(); u.multiplyScalar(1 / Math.max(1e-5, d)); d = U.clamp(d, Math.abs(o.a - o.b) + 0.01, (o.a + o.b) * 0.999); const ca = (o.a * o.a + d * d - o.b * o.b) / (2 * o.a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    if (W) pole.copy(W.p); else pole.set(0.35 * o.sg, -1, 0.1); pole.addScaledVector(u, -pole.dot(u)); if (pole.lengthSq() < 1e-5) pole.set(o.sg, 0, 0); pole.normalize(); if (sv) pole.applyAxisAngle(u, -sv * o.sg);
    el.copy(S).addScaledVector(u, o.a * ca).addScaledVector(pole, o.a * sa); fa.copy(wr).sub(el).normalize();
    e1.copy(fa).addScaledVector(D, -fa.dot(D)); if (e1.lengthSq() > 1e-4) { e1.normalize(); e2.crossVectors(D, e1); const al = Math.atan2(cf.y, cf.z * c - cf.x * s); z.copy(e1).multiplyScalar(Math.cos(al)).addScaledVector(e2, -Math.sin(al)); }
    t = U.clamp(Math.asin(U.clamp(-fa.dot(D), -1, 1)) - Math.atan2(cf.x, cf.z), TLO, THI);
  }
  { const c = Math.cos(t), s = Math.sin(t); y.crossVectors(D, z); fd.copy(D).multiplyScalar(-cf.x * c - cf.z * s).addScaledVector(z, cf.z * c - cf.x * s).addScaledVector(y, cf.y); } R.tl = t; R.bend = Math.acos(U.clamp(fd.dot(fa), -1, 1)); R.far = Math.max(0, wr.distanceTo(S) - (o.a + o.b) * 0.985); return R;
}
function bladeGrip(o, spec, M, rig, S) {
  const st = rig.bg || (rig.bg = {}), Sp = o.up.getWorldPosition(_gS), ax = o.hand.position.clone().normalize().applyQuaternion(o.q0.get(o.hand).clone().invert()); let best = null;
  const tryG = (phi, tl) => { const sp = tiltGrip(rotGrip(spec, phi), tl), tg = handTarget(o, sp, M), fd = ax.clone().applyQuaternion(tg.q);
    const dv = _gU.copy(tg.wrist).sub(Sp), d0 = Math.max(1e-4, dv.length()), u = dv.multiplyScalar(1 / d0).clone(), d = U.clamp(d0, Math.abs(o.a - o.b) + 0.01, (o.a + o.b) * 0.999);
    const ca = (o.a * o.a + d * d - o.b * o.b) / (2 * o.a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), ei = tg.wrist.clone().addScaledVector(fd, -o.b).sub(Sp), n = ei.sub(u.clone().multiplyScalar(ei.dot(u)));
    if (n.lengthSq() < 1e-8) n.set(o.sg, -1, 0); n.normalize();
    if (rig.tilt) { const dn = new V3(0.35 * o.sg, -1, 0.1); dn.addScaledVector(u, -dn.dot(u)); if (dn.lengthSq() > 1e-6) { const k = U.clamp((n.y + 0.55) / 0.85, 0, 1), wn = k * k * (3 - 2 * k) * 0.8; n.multiplyScalar(1 - wn).addScaledVector(dn.normalize(), wn); if (n.lengthSq() < 1e-6) n.copy(dn); n.normalize(); } } /* 日輪刀：手肘不要抬高（抬高的話前臂會從旁邊伸進來，整條擋在畫面上） */
    const el = Sp.clone().addScaledVector(u, o.a * ca).addScaledVector(n, o.a * sa), fa = tg.wrist.clone().sub(el).normalize(), bend = Math.acos(U.clamp(fa.dot(fd), -1, 1));
    const cost = bend + 0.8 * Math.max(0, n.y - 0.25) + 0.5 * Math.max(0, -n.x * o.sg - 0.15) + 0.12 * Math.abs(phi) + 0.1 * Math.abs(tl);
    if (!best || cost < best.cost) best = { cost, phi, tl, tg, pole: n.clone(), bend, fa, fd, sp }; };
  for (let k = -6; k <= 6; k++) tryG(U.clamp((st[S] || 0) + k * 0.16, -1.7, 1.7), 0);
  if (rig.tilt) for (let it = 0; it < 2; it++) { /* 手腕往旁邊折的部分，讓手掌斜著握吸收掉一些（連續變化，不會跳） */
    const z = _a.set(best.sp.z[0], best.sp.z[1], best.sp.z[2]).transformDirection(M).clone(), x = _b.set(best.sp.x[0], best.sp.x[1], best.sp.x[2]).transformDirection(M).clone(), y = new V3().crossVectors(z, x).normalize();
    const dev = Math.atan2(new V3().crossVectors(best.fd, best.fa).dot(y), best.fd.dot(best.fa)), t = U.clamp(best.tl + dev * 0.75, -rig.tilt, rig.tilt); if (Math.abs(t - best.tl) < 0.01) break; tryG(best.phi, t); }
  st[S] = best.phi; (rig.bend || (rig.bend = {}))[S] = best.bend * 180 / Math.PI; return best;
}
/* 左手離開刀柄：往下收到左腰（畫面外）；k＝1 握著、0 完全放開（看不到就不畫） */
const _lw = new V3(-0.3, -0.6, -0.14), _lp = new V3(-0.75, -0.35, 0.3);
/* 第一人稱另一隻手（扶著柄尾）：跟右手同一套，照自己的前臂自然握 */
function offHand(o, spec, M, rig, S) {
  if (!rig.sword) return bladeGrip(o, spec, M, rig, S);
  const D = _l1.set(0, 1, 0).transformDirection(M), H = _l2.setFromMatrixPosition(M).addScaledVector(D, -0.125), q = rig.swordL = swordArm(o, spec, H, D, rig.svL === undefined ? 0.15 : rig.svL, rig.swordL || {}), E = _l3.set(0, 0, -1).transformDirection(M), phi = -Math.atan2(_l4.crossVectors(q.z, E).dot(D), q.z.dot(E));
  (rig.bg || (rig.bg = {}))[S] = phi; (rig.bend || (rig.bend = {}))[S] = q.bend * 180 / Math.PI; return { tg: handTarget(o, tiltGrip(rotGrip(spec, phi), q.tl), M), pole: q.pole.clone(), bend: q.bend, phi, tl: q.tl };
}
const _l1 = new V3(), _l2 = new V3(), _l3 = new V3(), _l4 = new V3();
function freeHand(o, spec, M, rig, S) {
  const k = rig.lh, st = rig.bend || (rig.bend = {}); if (k < 0.02) { o.up.scale.setScalar(0.001); o.up.updateMatrixWorld(true); st[S] = 0; return; }
  const b = offHand(o, spec, M, rig, S), e = k * k * (3 - 2 * k), w = b.tg.wrist.clone().lerp(_lw, 1 - e); if (rig.fitL && rig.fitL.b) barFingers(o, rig.fitL.b, b.tl); w.y -= 0.06 * Math.sin(Math.PI * e); solveArm(o, w, b.tg.q, b.pole.clone().lerp(_lp, 1 - e).normalize());
  o.hand.quaternion.slerp(o.q0.get(o.hand), 1 - e); o.hand.updateMatrixWorld(true); st[S] = b.bend * 180 / Math.PI * e;
}
function poseArms(rig) {
  const A = rig.arms, M = rig.gun ? rig.gun.g.matrixWorld : root.matrixWorld, sp = rig.spec; if (!sp) { A.body.visible = false; return; }
  A.body.visible = true; A.body.updateMatrixWorld(true);
  for (const S of ['R', 'L']) {
    const o = A[S], spec = sp[S];
    if (!spec) { o.up.scale.setScalar(0.001); o.up.updateMatrixWorld(true); continue; } // 這隻手不用（例如拿刀）：縮起來藏好
    o.up.scale.setScalar(1);
    const ov = rig.punch && rig.punch[S], tg = handTarget(o, ov ? Object.assign({}, spec, ov) : spec, M); // 出拳：拳頭位置、方向換成 fpFist 算的
    if (!ov && WEAPONS[rig.id] && WEAPONS[rig.id].blade) { if (S === 'L' && rig.lh !== undefined && rig.lh < 0.995) { freeHand(o, spec, M, rig, S); continue; }
      const q = S === 'R' && rig.sword; if (q) { const tg = handTarget(o, tiltGrip(rotGrip(spec, q.phi), q.tl), M); solveArm(o, tg.wrist, tg.q, q.pole); (rig.bg || (rig.bg = {})).R = q.phi; (rig.bend || (rig.bend = {})).R = q.bend * 180 / Math.PI; if (rig.fitR && rig.fitR.b) barFingers(o, rig.fitR.b, q.tl); continue; } /* 右手：bladefx.js 已經用 swordArm 算好了 */
      const b = offHand(o, spec, M, rig, S); solveArm(o, b.tg.wrist, b.tg.q, b.pole); { const fb = rig['fit' + S]; if (fb && fb.b) barFingers(o, fb.b, b.tl); } continue; }
    solveArm(o, tg.wrist, tg.q, ov && ov.pole ? _pv.set(ov.pole[0], ov.pole[1], ov.pole[2]) : _pv.set(AV.pole[0] * o.sg, AV.pole[1], AV.pole[2]));
  }
  if (rig.fitted) return; rig.fitted = true;
  const ck = AV.rig + '|' + rig.id, c = FIT[ck]; // 自訂外觀只換臉和顏色，手是同一雙：手指角度照骨架（身體模型）記
  if (c) { for (const S of ['R', 'L']) if (c[S]) applyFit(A[S], sp[S], c[S]); rig.fitR = c.R; rig.fitL = c.L; return; }
  if (sp.R && sp.R.bar) { const ek = AV.rig + '|bar', e = FIT[ek] || (FIT[ek] = { R: fitBar(A.R, sp.R), L: fitBar(A.L, sp.L) }); FIT[ck] = e; rig.fitted = false; poseArms(rig); return; } // 刀柄：六把刀一樣粗，算一次就好；算完重新擺一次手
  const inv = new THREE.Matrix4().copy(M).invert(), obs = obstacles(rig.gun);
  if (sp.R) rig.fitR = fitHand(A.R, sp.R, obs, inv);
  if (sp.L) rig.fitL = fitHand(A.L, sp.L, sp.R && !sp.R.fist ? obs.concat(fingerCaps(A.R, inv)) : obs, inv);
  FIT[ck] = { R: rig.fitR, L: rig.fitL };
}

/* ---------- 每種武器的握法（手腕位置、方向、手指角度），都在武器的座標裡 ---------- */
const GRIP_R = { f: [[0.1, 0.85, 0.5], [0.55, 1.55, 1.05], [0.6, 1.6, 1.05], [0.68, 1.6, 1.0]], t: [0.35, -1.45, 0.25, 0.25, 0.2], sp: 0.03, w: [0.18, 0.12, 0] }; // 握把：食指放扳機旁，其他三指包住
const SUPPORT = { f: [[0.45, 1.25, 0.9], [0.55, 1.4, 0.95], [0.62, 1.45, 0.95], [0.7, 1.45, 0.9]], t: [0.45, -1.3, 0.2, 0.15, 0.1], sp: 0.02, w: [0.25, -0.1, 0] };
const FORE = { f: [[0.55, 0.9, 0.6], [0.6, 0.95, 0.6], [0.65, 1.0, 0.6], [0.7, 1.0, 0.55]], t: [0.2, -1.5, 0.15, 0.1, 0.05], sp: 0.05, w: [-0.2, 0.25, 0] };    // 托住護木
const FIST = { f: [[1.45, 1.75, 1.15], [1.5, 1.8, 1.15], [1.55, 1.8, 1.1], [1.6, 1.75, 1.05]], t: [0.9, -1.0, 0.35, 0.55, 0.45], sp: 0.0, w: [0.1, 0, 0] };
function place(h, pos, rot) { h.g.position.set(pos[0], pos[1], pos[2]); h.g.rotation.set(rot[0], rot[1], rot[2]); }
function build() {
  const p = P(), id = p.cur, L = p.look || {}, A = armsFor(p), key = id + '|' + (A ? 'av:' + AV.name : (L.skin || 0) + '|' + (L.shirt || 0) + '|' + (L.top || ''));
  if (key === curKey) return; curKey = key;
  while (root.children.length) root.remove(root.children[0]);
  if (AV.arms) AV.arms.body.visible = !!A;
  if (A) { rig = { id, arms: A, gun: id === 'fist' ? null : gunModel(id), spec: GRIPS[id], fitted: false }; if (rig.gun) root.add(rig.gun.g); return; } // 用人物模型的手臂
  const skin = L.skin || 0xe0ac69, sleeveC = L.shirt || 0x2b2f38, sleeve = !/^(tank|tee|vest)$/.test(L.top || 'tee');
  const R = makeHand(skin, sleeveC, sleeve), Lh = makeHand(skin, sleeveC, sleeve), mirror = new THREE.Group(); mirror.scale.x = -1; mirror.add(Lh.g);
  rig = { id, R, L: Lh, mirror, gun: null };
  if (id === 'fist') {
    R.pose(FIST); Lh.pose(FIST); root.add(R.g); root.add(mirror);
    return;
  }
  const info = gunModel(id); rig.gun = info; root.add(info.g); info.g.add(R.g); info.g.add(mirror);
  if (id === 'pistol') { R.pose(GRIP_R); place(R, [0.031, -0.043, 0.07], [-0.18, 0.06, -1.62]); Lh.pose(SUPPORT); place(Lh, [0.036, -0.064, 0.05], [-0.25, 0.22, -1.5]); }
  else if (id === 'smg') { R.pose(GRIP_R); place(R, [0.031, -0.044, 0.085], [-0.2, 0.06, -1.62]); Lh.pose(FORE); place(Lh, [0.05, -0.03, -0.14], [0.1, -0.15, 1.3]); }
  else if (id === 'shotgun') { R.pose(GRIP_R); place(R, [0.034, -0.05, 0.12], [-0.34, 0.06, -1.62]); Lh.pose(FORE); place(Lh, [0.048, -0.018, -0.3], [0.1, -0.12, 1.3]); }
  else if (id === 'bat') { R.pose(FIST); place(R, [0.03, 0.02, 0.06], [0, 0.1, -1.6]); Lh.pose(FIST); place(Lh, [0.03, 0.08, 0.06], [0, 0.1, -1.6]); }
  else if (id === 'knife') { R.pose(GRIP_R); place(R, [0.028, -0.04, 0.07], [-0.1, 0.06, -1.62]); mirror.visible = false; }
}
/* ---------- 第三人稱：槍真的握在手掌裡 ----------
   槍跟著真人模型的「手」骨頭走（不是前臂），位置用跟第一人稱一樣的握法（GRIPS）反推；
   手指用第一人稱算好的角度（玩家的角色），沒算過的人（警察、路人）用一般的握槍角度。 */
const TPA = {}, TPG = {}, GUNT = {}, EUL = new THREE.Euler();
const TPF = { // 沒有算過的手：食指放扳機、其他三指包住、大拇指扣在另一邊
  bar: { f: [[0.97, 0.64, 0.87], [0.92, 0.81, 0.89], [0.56, 0.74, 0.98], [-0.2, 0.99, 0.6]], t: [-0.17, -0.74, 0.12, -0.4, -0.4] }, // 握刀柄（沒算過的角色先用這個）
  gun: { f: [[0.3, 0.95, 0.55], [1.05, 1.35, 0.8], [1.1, 1.35, 0.8], [1.15, 1.3, 0.75]], t: [0, 0, 0.35, 0.3, 0.25] },
  fist: { f: [[1.48, 1.75, 1.1], [1.51, 1.75, 1.1], [1.54, 1.75, 1.1], [1.57, 1.75, 1.1]], t: [0, 0, 0.6, 0.7, 0.5] },
  support: { f: [[0.9, 1.2, 0.7], [0.95, 1.25, 0.75], [1.0, 1.25, 0.75], [1.05, 1.2, 0.7]], t: [0.3, -0.2, 0.2, 0.2, 0.15] }, // 扶槍的左手
};
function tpHandInfo(av) { // 這個真人模型右手的框架、中指根位置（公尺）、手指彎曲方向和原本角度
  const rk = av.rig || av.name; if (TPA[rk]) return TPA[rk];
  const fb = av.fbx; fb.updateMatrixWorld(true);
  const B = n => fb.getObjectByName('Bip01_R_' + n), o = { hand: B('Hand'), f: [] };
  for (let i = 0; i < 5; i++) o.f.push([B('Finger' + i), B('Finger' + i + '1'), B('Finger' + i + '2')]);
  const fr = frameOf(o); o.off = o.hand.getWorldQuaternion(new Q4()).invert().multiply(fr.q);
  const d = o.f[2][0].getWorldPosition(new V3()).sub(o.hand.getWorldPosition(new V3()));
  o.mcp = new V3(d.dot(fr.x), d.dot(fr.y), d.dot(fr.z)).multiplyScalar(av.sc); o.palm = fr.y.clone();
  o.sign = o.f.map(ch => ch.map((b, k) => flexSign(o, b, k < 2 ? ch[k + 1].position.length() : ch[2].position.length())));
  o.q0 = o.f.map(ch => ch.map(b => b.quaternion.clone())); o.names = o.f.map(ch => ch.map(b => b.name));
  return (TPA[rk] = o);
}
function tpGunInHand(av, id) { // 槍在手骨頭座標裡的位置與方向
  const key = (av.rig || av.name) + '|' + id; if (TPG[key]) return TPG[key];
  const spec = GRIPS[id] && GRIPS[id].R; if (!spec) return null;
  const hi = tpHandInfo(av), x = new V3(...spec.x).normalize(), z = new V3(...spec.z).normalize(); x.sub(z.clone().multiplyScalar(x.dot(z))).normalize(); const y = new V3().crossVectors(z, x);
  const qh = new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(hi.off.clone().invert());
  const wrist = new V3(...spec.K).sub(x.clone().multiplyScalar(hi.mcp.x)).sub(y.clone().multiplyScalar(hi.mcp.y)).sub(z.clone().multiplyScalar(hi.mcp.z));
  const Gh = new THREE.Matrix4().compose(wrist, qh, new V3(1, 1, 1)).invert(), p = new V3(), q = new Q4(), s = new V3(); Gh.decompose(p, q, s);
  return (TPG[key] = { p, q, qh });
}
function tpGunClone(id) {
  if (!GUNT[id]) GUNT[id] = gunModel(id);
  const g = GUNT[id].g.clone(true); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return g;
}
const _tq = new Q4(), _tq2 = new Q4(), _tv = new V3(), tpAsked = {};
/* 還沒開過第一人稱也要有精確的握法：把玩家的手臂暫時擺到這把武器上算手指角度，存進 FIT（第一、第三人稱共用） */
FPV.ensureFit = function () {
  const p = P(), id = p.cur; if (!GRIPS[id] || FPV.active()) return;
  if (!root) init();
  const A = armsFor(p); if (!A || FIT[AV.rig + '|' + id]) return;
  const gun = id === 'fist' ? null : gunModel(id), tmp = { id, arms: A, gun, spec: GRIPS[id], fitted: false };
  const op = root.position.clone(), or = root.rotation.clone();
  if (gun) { root.add(gun.g); root.position.set(...(gun.hip || [0.11, -0.112, -0.42])); root.rotation.set(0, 0.24, -0.08); } else { root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); }
  root.updateMatrixWorld(true); poseArms(tmp);
  if (gun) root.remove(gun.g); root.position.copy(op); root.rotation.copy(or); A.body.visible = false;
};
/* people.js 每格呼叫：拿著武器就把槍放進右手、手指彎好；aimW＞0 時把手轉到槍口朝前（瞄準） */
FPV.tpHold = function (h, inst, aimW) {
  const id = h.heldId, spec = id && GRIPS[id] && GRIPS[id].R, wd = (id && WEAPONS[id]) || {};
  if (!spec || !inst.bones.handR) { if (inst.tpGun) inst.tpGun.visible = false; return false; }
  if (wd.heavy && aimW < 0.6) aimW = 0.6; // 機槍、火箭筒：平常也是雙手抱著、扛在肩上
  if (inst.tpId !== id) { if (inst.tpGun) inst.root.remove(inst.tpGun); inst.tpGun = tpGunClone(id); inst.root.add(inst.tpGun); inst.tpId = id; }
  inst.tpGun.visible = true;
  const av = inst.av, hi = tpHandInfo(av), gp = tpGunInHand(av, id), rk = (av.rig || av.name) + '|' + id, fc = FIT[rk], fit = (fc && fc.R) || (spec.bar ? TPF.bar : spec.fist ? TPF.fist : TPF.gun);
  const b2 = id === 'bat' && h.po && h.po.batUp > 0.01 && !h.po.dead ? h.po.batUp : 0; /* 雙手舉球棒（屋主） */
  if (!fc && h === P().h && !FPV.active() && !tpAsked[rk]) { tpAsked[rk] = 1; setTimeout(() => FPV.ensureFit(), 0); } // 玩家：背景算一次精確的手指角度
  // 手指
  const bones = inst.tpF || (inst.tpF = hi.names.map(ch => ch.map(n => inst.inner.getObjectByName(n))));
  for (let i = 1; i < 5; i++) { const v = fit.f[i - 1]; if (v) for (let k = 0; k < 3; k++) bones[i][k].quaternion.copy(hi.q0[i][k]).multiply(_tq.setFromAxisAngle(ZAX, v[k] * hi.sign[i][k])); }
  const t = fit.t; if (t) { bones[0][0].quaternion.copy(hi.q0[0][0]).multiply(_tq.setFromEuler(EUL.set(t[0], t[1], t[2]))); for (let k = 1; k < 3; k++) bones[0][k].quaternion.copy(hi.q0[0][k]).multiply(_tq.setFromAxisAngle(ZAX, t[k + 2] * hi.sign[0][k])); }
  // 瞄準：手轉到讓槍口朝角色正前方（root 的 +z），槍身水平
  const hb = inst.bones.handR;
  if (wd.melee) { // 球棒、刀、開山刀：順著前臂的方向拿（站著時自然垂下，揮的時候跟著手臂揮）
    const rqi = inst.root.getWorldQuaternion(new Q4()).invert(), d = hb.getWorldPosition(new V3()).sub(inst.bones.foreR.getWorldPosition(new V3())).applyQuaternion(rqi).normalize();
    const want = new Q4().setFromUnitVectors(_tv.set(0, 1, 0), d).multiply(gp.qh);
    hb.parent.updateWorldMatrix(true, false); hb.parent.getWorldQuaternion(_tq2); hb.quaternion.copy(_tq2.invert().multiply(inst.root.getWorldQuaternion(new Q4())).multiply(want));
  } else if (aimW > 0.01) {
    const qGun = _tq.setFromAxisAngle(_tv.set(0, 1, 0), Math.PI), want = qGun.multiply(gp.qh); // 手在 root 座標裡該有的方向
    hb.parent.updateWorldMatrix(true, false); hb.parent.getWorldQuaternion(_tq2); const rq = inst.root.getWorldQuaternion(new Q4());
    const local = _tq2.invert().multiply(rq).multiply(want); hb.quaternion.slerp(local, Math.min(1, aimW));
  }
  const rootQ = inst.root.getWorldQuaternion(new Q4());
  if (aimW > 0.5 && wd.long) {
    // 長槍瞄準：槍抵在右肩前面、槍口朝前，右手用 IK 去握握把（左手在下面處理）；每把槍抵肩的位置不同（tpo）
    const oR = inst.tpR || (inst.tpR = tpArm(inst, 'R')), sh = inst.bones.armR.getWorldPosition(new V3()); inst.root.worldToLocal(sh);
    const to = (GUNT[id] && GUNT[id].tpo) || [0.08, -0.07, id === 'smg' ? 0.2 : 0.17];
    inst.tpGun.position.set(sh.x + to[0], sh.y + to[1], sh.z + to[2]); inst.tpGun.quaternion.setFromAxisAngle(_tv.set(0, 1, 0), Math.PI); inst.tpGun.updateMatrixWorld(true);
    const tR = handTarget(oR, spec, inst.tpGun.matrixWorld); solveArm(oR, tR.wrist, tR.q, new V3(-0.6, -1, -0.2).applyQuaternion(rootQ));
  } else {
    // 槍＝手骨頭（root 座標，不含縮放）× 槍在手裡的位置
    hb.updateWorldMatrix(true, true); const hp = hb.getWorldPosition(new V3()); inst.root.worldToLocal(hp);
    const hq = rootQ.clone().invert().multiply(hb.getWorldQuaternion(new Q4()));
    inst.tpGun.position.copy(gp.p).applyQuaternion(hq).add(hp); inst.tpGun.quaternion.copy(hq).multiply(gp.q);
  }
  if (b2) batHold(inst, b2, h.po.attack > 0 ? 1 - h.po.attack : 0, rootQ, spec);
  // 雙手武器瞄準時：左手也伸過來扶住（跟第一人稱同一套 IK 和握法）
  const sL = GRIPS[id].L;
  if (sL && aimW > 0.5) {
    const oL = inst.tpL || (inst.tpL = tpArm(inst, 'L')); inst.tpGun.updateMatrixWorld(true);
    const tg = handTarget(oL, sL, inst.tpGun.matrixWorld), pole = new V3(0.5, -1, -0.3).applyQuaternion(inst.root.getWorldQuaternion(new Q4()));
    solveArm(oL, tg.wrist, tg.q, pole);
    const fl = (fc && fc.L) || TPF.support;
    for (let i = 1; i < 5; i++) { const v = fl.f[i - 1]; if (v) for (let k = 0; k < 3; k++) flex(oL, i, k, v[k]); }
    if (fl.t) { oL.f[0][0].quaternion.copy(oL.q0.get(oL.f[0][0])).multiply(_tq.setFromEuler(EUL.set(fl.t[0], fl.t[1], fl.t[2]))); flex(oL, 0, 1, fl.t[3]); flex(oL, 0, 2, fl.t[4]); }
  }
  return true;
};
/* 雙手握球棒：平常舉在右肩上方準備；u（0～1）是揮擊：往後拉 → 從右邊掃到前面 → 甩到左邊 → 從面前收回來。
   每格 [時間, 兩手中間的位置（胸口座標：跟著肩膀轉，-x 是右手邊，高度從肩膀算）, 棒頭指的方向（角色座標）]，中間平滑接起來 */
const BATK = [[0, [-0.1, -0.13, 0.33], [-0.4, 0.88, -0.24]], [0.24, [-0.1, -0.07, 0.29], [-0.35, 0.72, -0.6]], [0.36, [-0.05, -0.2, 0.38], [-0.95, 0.12, 0.28]], [0.42, [0, -0.24, 0.41], [-0.15, -0.02, 1]], [0.5, [0.02, -0.2, 0.4], [0.85, 0.05, 0.5]], [0.64, [0.06, -0.09, 0.35], [0.6, 0.5, -0.62]], [0.82, [-0.02, -0.15, 0.4], [0.1, 0.95, 0.25]], [1, [-0.1, -0.13, 0.33], [-0.4, 0.88, -0.24]]];
const _bA = new V3(), _bB = new V3(), _bq = new Q4(), _bk = [new Q4(), new Q4(), new Q4(), new Q4(), new Q4(), new Q4()], _bL = new V3(), _bR = new V3();
function batHold(inst, w, u, rootQ, spec) {
  let i = 0; while (i < BATK.length - 2 && u > BATK[i + 1][0]) i++; const a = BATK[i], b = BATK[i + 1], t = (u - a[0]) / (b[0] - a[0]), k = t * t * (3 - 2 * t), hs = (inst.av.headY || 1.6) / 1.6; inst.bones.armL.getWorldPosition(_bL); inst.root.worldToLocal(_bL); inst.bones.armR.getWorldPosition(_bR); inst.root.worldToLocal(_bR); const ty = Math.atan2(_bR.z - _bL.z, _bL.x - _bR.x), cy = Math.cos(ty), sy = Math.sin(ty), mx = (a[1][0] + (b[1][0] - a[1][0]) * k) * hs, mz = (a[1][2] + (b[1][2] - a[1][2]) * k) * hs; /* 肩膀轉了多少，手就跟著轉 */
  _bA.set((_bL.x + _bR.x) / 2 + mx * cy + mz * sy, (_bL.y + _bR.y) / 2 + (a[1][1] + (b[1][1] - a[1][1]) * k) * hs, (_bL.z + _bR.z) / 2 - mx * sy + mz * cy); _bB.set(a[2][0] + (b[2][0] - a[2][0]) * k, a[2][1] + (b[2][1] - a[2][1]) * k, a[2][2] + (b[2][2] - a[2][2]) * k).normalize();
  if (w < 1) { const s = w * w * (3 - 2 * w); _bA.lerp(_tv.set(-0.24, 0.86 * hs, 0.2), 1 - s); _bB.lerp(_tv.set(-0.25, -0.5, 0.8), 1 - s).normalize(); } /* 剛拿起來：從下面舉上去 */
  _bq.setFromUnitVectors(_tv.set(0, 1, 0), _bB).multiply(_tq.setFromAxisAngle(_tv.set(0, 1, 0), Math.PI)); inst.tpGun.quaternion.copy(_bq); inst.tpGun.position.copy(_bA).addScaledVector(_bB, -0.08); inst.tpGun.updateMatrixWorld(true);
  const oR = inst.tpR || (inst.tpR = tpArm(inst, 'R')), oL = inst.tpL || (inst.tpL = tpArm(inst, 'L')), part = w < 0.99, all = [oR.up, oR.fore, oR.hand, oL.up, oL.fore, oL.hand]; if (part) all.forEach((q, j) => _bk[j].copy(q.quaternion));
  const tR = handTarget(oR, spec, inst.tpGun.matrixWorld); solveArm(oR, tR.wrist, tR.q, new V3(-cy - 0.1 * sy, -0.75, sy - 0.1 * cy).applyQuaternion(rootQ)); const tL = handTarget(oL, GRIPS.bat.L, inst.tpGun.matrixWorld); solveArm(oL, tL.wrist, tL.q, new V3(cy + 0.1 * sy, -0.75, -sy + 0.1 * cy).applyQuaternion(rootQ));
  if (part) { const s = Math.min(1, w * 2.2); all.forEach((q, j) => q.quaternion.copy(_bk[j].slerp(q.quaternion, s))); oR.up.updateMatrixWorld(true); oL.up.updateMatrixWorld(true); } FPV.tpFist(inst, 'L', 1, true); FPV.tpFist(inst, 'R', 1, true);
}
/* 第三人稱：握拳（護架、出拳用），k＝0～1 跟原本的手勢混合；手腕也打直（不然揮拳時手掌是軟的往下垂） */
FPV.tpFist = function (inst, S, k, keepWrist) {
  if (!(k > 0.01)) return;
  const o = inst['tp' + S] || (inst['tp' + S] = tpArm(inst, S)), fl = TPF.fist, put = (b, q) => { if (k >= 0.99) b.quaternion.copy(q); else b.quaternion.slerp(q, k); };
  if (!keepWrist) put(o.hand, o.q0.get(o.hand)); // keepWrist：手的方向已經由 tpReach 擺好
  for (let i = 1; i < 5; i++) for (let j = 0; j < 3; j++) { const b = o.f[i][j]; put(b, _tq.copy(o.q0.get(b)).multiply(_tq2.setFromAxisAngle(ZAX, fl.f[i - 1][j] * o.sign[i][j]))); }
  const th = o.f[0], t = fl.t; put(th[0], _tq.copy(o.q0.get(th[0])).multiply(_tq2.setFromEuler(EUL.set(t[0], t[1], t[2]))));
  for (let j = 1; j < 3; j++) put(th[j], _tq.copy(o.q0.get(th[j])).multiply(_tq2.setFromAxisAngle(ZAX, t[j + 2] * o.sign[0][j])));
};
/* 第三人稱：一隻手臂用兩節 IK 把拳頭（中指根）送到 sp.K、手轉到 sp.z／sp.x（角色座標），手肘往 sp.pole 彎；w＜1 時跟原本的姿勢混合 */
const _rq = new Q4(), _rp = new V3(), _rk = [new Q4(), new Q4(), new Q4()];
FPV.tpReach = function (inst, S, sp, w) {
  if (!(w > 0.01) || !sp || !sp.K) return;
  const o = inst['tp' + S] || (inst['tp' + S] = tpArm(inst, S)); inst.root.updateWorldMatrix(true, false); inst.root.getWorldQuaternion(_rq);
  const part = w < 0.99; if (part) { _rk[0].copy(o.up.quaternion); _rk[1].copy(o.fore.quaternion); _rk[2].copy(o.hand.quaternion); }
  const tg = handTarget(o, sp, inst.root.matrixWorld); solveArm(o, tg.wrist, tg.q, _rp.set(sp.pole[0], sp.pole[1], sp.pole[2]).applyQuaternion(_rq));
  if (part) { o.up.quaternion.copy(_rk[0].slerp(o.up.quaternion, w)); o.fore.quaternion.copy(_rk[1].slerp(o.fore.quaternion, w)); o.hand.quaternion.copy(_rk[2].slerp(o.hand.quaternion, w)); o.up.updateMatrixWorld(true); }
};
/* 第三人稱：把一隻手的手指握起來（拿杯子、拿筷子用） */
FPV.tpCurl = function (inst, S, chop) {
  const o = inst['tp' + S] || (inst['tp' + S] = tpArm(inst, S)), fl = chop ? { f: [[0.5, 0.6, 0.3], [0.7, 0.8, 0.4], [1.2, 1.4, 0.9], [1.3, 1.4, 0.9]], t: [0.2, 0, 0.3, 0.3, 0.2] } : TPF.support;
  for (let i = 1; i < 5; i++) for (let k = 0; k < 3; k++) flex(o, i, k, fl.f[i - 1][k]);
  o.f[0][0].quaternion.copy(o.q0.get(o.f[0][0])).multiply(_tq.setFromEuler(EUL.set(fl.t[0], fl.t[1], fl.t[2]))); flex(o, 0, 1, fl.t[3]); flex(o, 0, 2, fl.t[4]);
};
/* 真人模型（第三人稱）的一隻手臂，整理成跟第一人稱手臂一樣的資料，才能共用 IK、手指彎曲 */
function tpArm(inst, S) {
  const fb = inst.av.fbx, T = n => fb.getObjectByName('Bip01_' + S + '_' + n), I = n => inst.inner.getObjectByName('Bip01_' + S + '_' + n), sc = inst.av.sc;
  const o = { S, sg: S === 'R' ? 1 : -1, up: I('UpperArm'), fore: I('Forearm'), hand: I('Hand'), f: [], q0: new Map(), twistK: 0.5 }, tf = [];
  for (let i = 0; i < 5; i++) { o.f.push([I('Finger' + i), I('Finger' + i + '1'), I('Finger' + i + '2')]); tf.push([T('Finger' + i), T('Finger' + i + '1'), T('Finger' + i + '2')]); }
  const pairs = [[o.up, T('UpperArm')], [o.fore, T('Forearm')], [o.hand, T('Hand')]]; for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) pairs.push([o.f[i][k], tf[i][k]]);
  for (const [b, t] of pairs) o.q0.set(b, t.quaternion.clone());
  fb.updateMatrixWorld(true); const W = b => b.getWorldPosition(new V3());
  o.a = W(T('UpperArm')).distanceTo(W(T('Forearm'))) * sc; o.b = W(T('Forearm')).distanceTo(W(T('Hand'))) * sc;
  const to = { hand: T('Hand'), f: tf }, fr = frameOf(to); o.off = T('Hand').getWorldQuaternion(new Q4()).invert().multiply(fr.q);
  const d = W(tf[2][0]).sub(W(T('Hand'))); o.mcp = new V3(d.dot(fr.x), d.dot(fr.y), d.dot(fr.z)).multiplyScalar(sc);
  to.palm = fr.y.clone().multiplyScalar(o.sg); o.sign = tf.map(ch => ch.map((b, k) => flexSign(to, b, k < 2 ? ch[k + 1].position.length() : ch[2].position.length())));
  return o;
}
FPV.kick = function () { kick = 1; flashT = 0.055; };
FPV.dbg = { rig: () => rig, place, poses: { GRIP_R, SUPPORT, FORE, FIST }, GRIPS, AV, rebuild: () => { curKey = ''; for (const k in FIT) delete FIT[k]; }, reArms: () => { if (AV.arms) { vmScene.remove(AV.arms.body); AV.arms = null; } curKey = ''; } }; // 調整握法用
/* 日輪刀（bladefx.js）要用的：手臂 IK、手指、第一人稱的小場景 */
FPV.ik = { handTarget, solveArm, rotGrip, tiltGrip, bladeGrip, swordArm, fitBar, barFingers, TLO, THI, arm: (inst, S) => inst['tp' + S] || (inst['tp' + S] = tpArm(inst, S)), gunInHand: tpGunInHand, handInfo: tpHandInfo, flex, FIT, TPF };
FPV.vm = () => ({ scene: vmScene, root, cam: vmCam, rig, AV });
/* 檢查用：從旁邊看手和槍（FPV.inspect('side' | 'top' | 'front' | null)） */
FPV.inspect = function (mode) { FPV.view = mode || null; };
FPV.update = function (dt) {
  const act = FPV.active(), p = P();
  if (act !== lastVis) { lastVis = act; if (p.h) p.h.g.visible = !act && (!p.veh || p.veh.type === 'scooter' || !!p.veh.spec.boat || !!(G.cockpit && G.cockpit.active())); } // 上了車（第一人稱因此關掉）時不可以把身體叫出來：以前人會站在原地、車自己開走
  if (!act) return;
  if (!root) init(); build();
  const w = WEAPONS[p.cur], gun = !w.melee, aim = gun && Input.mb[2] && !G.busy, kz = w.kz || 1, rk = G.arms ? G.arms.reloadK() : 0; // kz：每把槍後座力不同；rk：換彈匣中
  ads = U.lerp(ads, aim && !rk ? 1 : 0, Math.min(1, dt * 12)); kick = Math.max(0, kick - dt * 7); flashT -= dt;
  const bob = p.speed > 0.5 ? Math.min(1, p.speed / 7) : 0, ph = p.phase || 0, br = Math.sin(G.t * 1.7) * 0.0025; // 走路晃動、呼吸
  const bx = Math.sin(ph) * 0.01 * bob * (1 - ads * 0.85), by = -Math.abs(Math.cos(ph)) * 0.012 * bob * (1 - ads * 0.85) + br * (1 - ads * 0.7);
  if (rig && rig.gun && gun) {
    const gi = rig.gun, hip = gi.hip || [0.11, -0.112, -0.42], sight = [0, -gi.sightY, gi.adsZ];
    root.position.set(U.lerp(hip[0], sight[0], ads) + bx - rk * 0.03, U.lerp(hip[1], sight[1], ads) + by - rk * 0.09, U.lerp(hip[2], sight[2], ads) + kick * 0.07 * Math.min(1.6, kz) + rk * 0.05);
    root.rotation.set(kick * 0.1 * kz + rk * 0.55, U.lerp(gi.hipYaw !== undefined ? gi.hipYaw : FPV.hipYaw === undefined ? 0.24 : FPV.hipYaw, 0, ads) + rk * 0.25, U.lerp(-0.08, 0, ads) + rk * 0.7);
    gi.slide.position.z = kick * (gi.slideK !== undefined ? gi.slideK : p.cur === 'pistol' ? 0.028 : 0.006); // 滑套後退
    if (gi.anim) gi.anim(dt, kick, rk);                                                 // 左輪轉輪、拉槍機、彈匣拔出來（guns.js）
    if (gi.pump) gi.pump.position.z = -0.36 + Math.max(0, Math.sin(Math.min(1, (1 - kick) * 1.4) * Math.PI)) * (kick > 0.02 ? 0.07 : 0); // 散彈槍拉一下
    if (gi.flash) { gi.flash.visible = flashT > 0; if (flashT > 0) gi.flash.rotation.z = Math.random() * 3; }
  } else if (p.cur === 'fist') {
    const ph = p.atkT > 0 && G.models.punchPhase ? G.models.punchPhase(p.atkKind, 1 - p.atkT / (p.atkDur || 0.4)) : null, pf = fpFist(p.atkKind, ph); // 拳頭（左右輪流）：跟第三人稱同一條曲線
    root.position.set(bx, by - pf.dip, 0); root.rotation.set(0, 0, pf.roll);                              // 出拳時畫面裡的手跟著身體轉一點、壓一點
    if (rig.arms) rig.punch = pf;
    else { const s = ph ? ph.e * ph.w : 0, right = !ph || ph.side === 'R'; // 還沒載入人物模型時的簡易手
      place(rig.R, [0.13 - (right ? s * 0.1 : 0), -0.135 + (right ? s * 0.06 : 0), -0.3 - (right ? s * 0.28 : 0)], [0.25 + (right ? s * 0.3 : 0), 0.1, -1.25]);
      rig.mirror.position.set(0, 0, 0); place(rig.L, [0.13 - (!right ? s * 0.1 : 0), -0.135 + (!right ? s * 0.06 : 0), -0.3 - (!right ? s * 0.28 : 0)], [0.25 + (!right ? s * 0.3 : 0), 0.1, -1.25]); }
  } else if (rig && rig.gun && w.blade && FPV.bladeVM) { FPV.bladeVM(root, rig, dt, bx, by); // 日輪刀：雙手握刀，跟第三人稱同一條揮刀曲線（bladefx.js）
  } else if (rig && rig.gun) { // 球棒、刀：揮的時候由右上往左下
    const t = p.atkT > 0 ? 1 - p.atkT / (p.atkDur || 0.7) : 0, s = Math.sin(Math.min(1, t * 1.3) * Math.PI);
    if (p.cur === 'bat') { root.position.set(0.13 - s * 0.4 + bx, -0.25 + s * 0.08 + by, -0.42 - s * 0.16); root.rotation.set(-0.35 - s * 1.0, 0.15 + s * 0.5, -0.45 + s * 1.1); }
    else if (w.chop) { // 開山刀：先往右上舉起來，再由右上往左下劈下去，然後收回
      const u = p.atkT > 0 ? 1 - p.atkT / (p.atkDur || 0.6) : 0, sm = (a, b) => { const x = U.clamp((u - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, up = sm(0, 0.28) * (1 - sm(0.3, 0.5)), dn = sm(0.3, 0.52) * (1 - sm(0.62, 1));
      root.position.set(0.2 + up * 0.04 - dn * 0.32 + bx, -0.17 + up * 0.1 - dn * 0.16 + by, -0.38 + up * 0.04 - dn * 0.14);
      root.rotation.set(-0.85 + up * 1.35 - dn * 0.95, 0.1 + dn * 0.55, -0.5 + up * 0.1 + dn * 1.15);
    }
    else { root.position.set(0.15 - s * 0.25 + bx, -0.15 + by, -0.4 - s * 0.28); root.rotation.set(0.15 - s * 0.6, 0.05 + s * 0.4, -0.1 + s * 0.6); }
  }
  if (rig && rig.arms) { root.updateMatrixWorld(true); poseArms(rig); }
  const day = G.loot && G.loot.inside && G.loot.inside() ? Math.min(0.85, G.loot.cur().br * 0.8 + G.loot.torch * 0.25) - 0.28 : G.dayF === undefined ? 1 : G.dayF; hemi.intensity = 0.32 + 0.55 * day; sun.intensity = 0.3 + 0.75 * day; fill.intensity = 0.25 + 0.15 * day; { const b = FPV.bladeLit, k = b ? b.k : 0; fill.color.setHex(0xdfe8ff); if (k > 0.01) { fill.color.lerp(b.c, Math.min(0.85, k)); fill.intensity += 0.55 * k; } } /* 揮刀的時候刀的顏色照到手上 */
  if (rig && rig.arms) { const k = U.lerp(0.62, AV.tone, U.clamp(day, 0, 1)); for (const m of [].concat(rig.arms.sm.material)) m.color.setScalar(k); } // 手前面的燈比街上亮，不壓暗的話皮膚會白得像蠟（跟第三人稱同一個地方量過，一樣亮）
  if (G.scene && G.scene.environment) vmScene.environment = G.scene.environment;
};
/* 在主畫面畫完之後，清掉深度再畫手和槍 */
FPV.portrait = a => { const w = G.player && WEAPONS[G.player.cur]; return a < 1 && !!(w && w.blade); };
FPV.render = function (renderer, camera) {
  if (!FPV.active() || !root || FPV.hideVM) return; // 狙擊鏡瞄準時看不到手和槍
  const ac = renderer.autoClear; renderer.autoClear = false;
  if (FPV.view) { // 檢查用的視角：背景清成灰色，從旁邊、上面或正面看
    const c = root.getWorldPosition(new THREE.Vector3()), V = { side: [0.55, 0.05, 0.05], top: [0.02, 0.5, 0.05], front: [0.05, 0.05, -0.6], low: [0.35, -0.3, -0.15] }[FPV.view] || [0.5, 0.1, 0.1];
    vmCam.fov = 30; vmCam.aspect = camera.aspect; vmCam.position.set(c.x + V[0], c.y + V[1], c.z + V[2]); vmCam.lookAt(c.x, c.y - 0.02, c.z - 0.06);
    if (typeof FPV.view === 'object') { const o = FPV.view; vmCam.fov = o.fov || 40; vmCam.position.set(...o.pos); vmCam.lookAt(...o.look); } // 自訂位置（檢查整條手臂）
    vmCam.updateProjectionMatrix();
    const oc = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(); renderer.setClearColor(0x6a7078, 1); renderer.clear(); renderer.render(vmScene, vmCam); renderer.setClearColor(oc, oa); vmCam.position.set(0, 0, 0); vmCam.rotation.set(0, 0, 0);
  } else {
    const por = FPV.portrait(camera.aspect); vmCam.fov = camera.fov * vmf() * (por ? 1.32 : 1); vmCam.aspect = camera.aspect; if (por) vmCam.setViewOffset(100, 100, 14, 6, 100, 100); else if (vmCam.view && vmCam.view.enabled) vmCam.clearViewOffset(); /* 手機直拿日輪刀：手小一點、往左上移，避開右下角的按鈕，整把刀都在畫面裡 */ vmCam.updateProjectionMatrix(); renderer.clearDepth(); renderer.render(vmScene, vmCam);
  }
  renderer.autoClear = ac;
};
})();
