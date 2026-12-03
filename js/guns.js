'use strict';
/* 新槍的 3D 模型與握法（第一人稱、第三人稱、黑市展示、地上撿的都用同一個模型）。
   座標跟 fpview.js 的舊槍一樣：原點在握把頂端（虎口），槍口朝 -z，上方 +y，單位公尺。
   握把的位置、角度刻意跟舊槍相同（手槍類＝手槍、長槍＝衝鋒槍、雙管＝霰彈槍），右手握法可以共用，手指會自動貼合。
   全部是原創外形（一般槍型的特徵），沒有任何真實廠牌的標誌或刻字。 */
(function () {
const FPV = G.fpv; if (!FPV || !FPV.extra) return;
const V3 = THREE.Vector3;

/* ---------- 材質與小工具 ---------- */
function kit(L) {
  const g = new THREE.Group(), slide = new THREE.Group(); g.add(slide);
  const S = o => new THREE.MeshStandardMaterial(o);
  const mt = {
    metal: S({ color: 0x3b3e44, metalness: 0.7, roughness: 0.33, bumpMap: L.bumpTex, bumpScale: 0.00006 }),
    steel: S({ color: 0x8b8e93, metalness: 0.88, roughness: 0.26 }),
    stain: S({ color: 0xb2b6bb, metalness: 0.9, roughness: 0.3, bumpMap: L.bumpTex, bumpScale: 0.00004 }),      // 不鏽鋼（左輪、重型手槍滑套）
    blued: S({ color: 0x2a2d33, metalness: 0.8, roughness: 0.27 }),                                                // 烤藍槍管
    park: S({ color: 0x2e3034, metalness: 0.35, roughness: 0.62, bumpMap: L.stippleTex, bumpScale: 0.00022 }),     // 磷化黑（步槍機匣）
    poly: S({ color: 0x2a2b2f, metalness: 0.05, roughness: 0.68, bumpMap: L.stippleTex, bumpScale: 0.0004 }),
    polyS: S({ color: 0x2c2d31, metalness: 0.05, roughness: 0.9, bumpMap: L.stippleTex, bumpScale: 0.0014 }),       // 握把止滑顆粒
    dark: S({ color: 0x0b0b0c, metalness: 0.2, roughness: 0.6 }),
    wood: S({ map: L.woodTex, roughness: 0.45, metalness: 0, bumpMap: L.woodTex, bumpScale: 0.00015 }),
    woodC: S({ map: L.woodTex, color: 0xa8a8a8, roughness: 0.75, metalness: 0, bumpMap: L.checkTex, bumpScale: 0.0007 }),
    brass: S({ color: 0xd2a948, metalness: 0.9, roughness: 0.22 }),
    copper: S({ color: 0xb8733a, metalness: 0.9, roughness: 0.3 }),
    red: S({ color: 0xb3241e, roughness: 0.45 }),
    tan: S({ color: 0x8a7656, metalness: 0.05, roughness: 0.78, bumpMap: L.stippleTex, bumpScale: 0.0005 }),      // 沙色聚合物
    tanS: S({ color: 0x86724f, metalness: 0.05, roughness: 0.92, bumpMap: L.stippleTex, bumpScale: 0.0014 }),
    olive: S({ color: 0x4b5236, metalness: 0.08, roughness: 0.72, bumpMap: L.stippleTex, bumpScale: 0.0005 }),
    green: S({ color: 0x39432f, metalness: 0.12, roughness: 0.6, bumpMap: L.stippleTex, bumpScale: 0.0003 }),      // 狙擊槍槍托
    tube: S({ color: 0x4e5a3c, metalness: 0.3, roughness: 0.55, bumpMap: L.bumpTex, bumpScale: 0.0001 }),          // 火箭筒的軍綠烤漆
    warh: S({ color: 0x59663f, metalness: 0.25, roughness: 0.48 }),
    rubber: S({ color: 0x161617, metalness: 0, roughness: 0.95 }),
    lens: S({ color: 0x1d3346, metalness: 0.3, roughness: 0.04, emissive: 0x08121c, transparent: true, opacity: 0.55, depthWrite: false }),
    lensD: S({ color: 0x1a2a3a, metalness: 0.5, roughness: 0.05, emissive: 0x050a10 }),
    yel: S({ color: 0xc9a21e, roughness: 0.5 }),
    dot: new THREE.MeshBasicMaterial({ color: 0xf4f0d8 }),
    rdot: new THREE.MeshBasicMaterial({ color: 0xff2a20 }),
  };
  const M = (geo, m, x, y, z, p) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); (p || g).add(o); return o; };
  const B = (w, h, d, m, x, y, z, p, r) => M(r ? L.roundedBox(w, h, d, r, 3) : new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
  const cone = (a, b, ra, rb, m, p, sg, open) => { const A = new V3(...a), C = new V3(...b), Ln = A.distanceTo(C), o = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, Ln, sg || 12, 1, !!open), m); o.position.copy(A).add(C).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new V3(0, 1, 0), C.clone().sub(A).normalize()); (p || g).add(o); return o; };
  const rod = (a, b, r, m, p, sg) => cone(a, b, r, r, m, p, sg);
  const ring = (x, y, z, r, t, m, p, sg) => { const o = M(new THREE.TorusGeometry(r, t, 6, sg || 20), m, x, y, z, p); return o; }; // 圓環（繞 z 軸）
  const disc = (x, y, z, r, m, p, sg) => { const o = M(new THREE.CircleGeometry(r, sg || 16), m, x, y, z, p); return o; };       // 面向 +z 的圓片
  const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };
  /* 側面輪廓（z, y）擠出成厚度 w 的零件，邊緣倒角；holes 是挖空的洞 */
  const prof = (pts, w, bev, m, p, holes) => {
    const sh = shapeOf(pts); if (holes) for (const h of holes) sh.holes.push(shapeOf(h));
    const d = Math.max(0.0004, w - 2 * bev), geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * 0.8, bevelOffset: -bev * 0.8, bevelSegments: 2, curveSegments: 4 });
    geo.rotateY(-Math.PI / 2); geo.translate(d / 2, 0, 0);
    const o = new THREE.Mesh(geo, m); (p || g).add(o); return o;
  };
  /* 繞 z 軸的車床件：pts = [[半徑, z], ...]（從後往前） */
  const lathe = (pts, m, x, y, p, sg) => { const geo = new THREE.LatheGeometry(pts.slice().reverse().map(q => new THREE.Vector2(q[0], q[1])), sg || 20); geo.rotateX(Math.PI / 2); const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, 0); (p || g).add(o); return o; }; // 車床的 y → 槍的 z（點要由小到大，面才朝外）
  const info = { g, slide, sightY: 0.05, muzzle: new V3(0, 0.03, -0.2), adsZ: -0.3 };
  return { g, slide, mt, M, B, cone, rod, ring, disc, prof, lathe, info };
}
// 長槍共用：跟衝鋒槍同一個握把＋扳機護弓＋扳機（右手握法共用）
const TG = [[-0.004, -0.0095], [-0.004, -0.0315], [-0.052, -0.0315], [-0.056, -0.027], [-0.056, -0.0095]], TGH = [[-0.008, -0.012], [-0.008, -0.027], [-0.0505, -0.027], [-0.0525, -0.0245], [-0.0525, -0.012]];
function longGrip(k, gm, gd) {
  const { g, M, B, prof, rod, mt } = k, grip = new THREE.Group(); grip.position.set(0, 0, 0.012); grip.rotation.x = -0.32; g.add(grip);
  B(0.03, 0.1, 0.045, gm || mt.polyS, 0, -0.05, 0.006, grip, 0.006); B(0.032, 0.006, 0.048, mt.dark, 0, -0.101, 0.006, grip, 0.002);
  for (let i = 0; i < 3; i++) { const fg = M(new THREE.SphereGeometry(0.004, 10, 6), gm || mt.poly, 0, -0.026 - i * 0.022, -0.0165, grip); fg.scale.set(3.7, 1, 1); }
  B(0.026, 0.012, 0.012, gm || mt.poly, 0, -0.004, 0.03, grip, 0.003);                                           // 虎口上方的護板
  prof(TG, 0.0075, 0.0012, gd || mt.metal, g, [TGH]);
  rod([0, -0.008, -0.021], [0, -0.0165, -0.0245], 0.0022, mt.dark); rod([0, -0.0165, -0.0245], [0, -0.0232, -0.0228], 0.0022, mt.dark);
  return grip;
}
// 手槍類共用：跟手槍同一個握把（虎口護板、指槽）、方形扳機護弓、扳機
function pistolGrip(k, gm, frameM, wood) {
  const { g, M, B, prof, rod, mt } = k, grip = new THREE.Group(); grip.position.set(0, 0.002, -0.008); grip.rotation.x = -0.3; g.add(grip);
  if (wood) { B(0.031, 0.104, 0.046, mt.woodC, 0, -0.051, 0.009, grip, 0.012); B(0.0315, 0.02, 0.046, mt.wood, 0, -0.098, 0.009, grip, 0.01); M(new THREE.CylinderGeometry(0.0045, 0.0045, 0.033, 14), mt.steel, 0, -0.05, 0.01, grip).rotation.z = Math.PI / 2; }
  else { B(0.0295, 0.104, 0.047, gm || mt.polyS, 0, -0.052, 0.008, grip, 0.006); B(0.031, 0.008, 0.05, mt.dark, 0, -0.106, 0.009, grip, 0.002); B(0.026, 0.0035, 0.044, mt.poly, 0, -0.1105, 0.009, grip, 0.0012);
    for (let i = 0; i < 3; i++) { const fg = M(new THREE.SphereGeometry(0.004, 10, 6), gm || mt.poly, 0, -0.024 - i * 0.022, -0.016, grip); fg.scale.set(3.6, 1, 1); } }
  B(0.022, 0.008, 0.018, frameM || mt.poly, 0, -0.003, 0.034, grip, 0.003);
  prof([[-0.012, 0.0005], [-0.012, -0.0245], [-0.0705, -0.0245], [-0.0752, -0.0195], [-0.0752, 0.0005]], 0.0078, 0.0012, frameM || mt.poly, g, [[[-0.0168, -0.0015], [-0.0168, -0.0198], [-0.0668, -0.0198], [-0.0705, -0.0162], [-0.0705, -0.0015]]]);
  rod([0, 0.0005, -0.0345], [0, -0.009, -0.0378], 0.0023, mt.dark); rod([0, -0.009, -0.0378], [0, -0.0168, -0.0362], 0.0023, mt.dark); B(0.0012, 0.012, 0.0012, mt.steel, 0, -0.008, -0.0385);
  return grip;
}
const slots = (k, n, x0, y, z0, step, m, p, w, h, d) => { for (let i = 0; i < n; i++) k.B(w || 0.0232, h || 0.0036, d || 0.0062, m || k.mt.park, x0 || 0, y, z0 - i * step, p, 0.0006); }; // 皮卡汀尼導軌的一節一節
const serr = (k, n, x, y, z0, step, h, p) => { for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.B(0.0009, h, 0.0011, k.mt.dark, s * x, y, z0 - i * step, p); };          // 防滑鋸齒
const anim = {}; // 每把槍的動畫狀態（第一人稱）

/* ================= 手槍類 ================= */
// 衝鋒手槍：可以全自動的手槍。加長滑套、槍口補償器、加長彈匣、沙色槍身、選擇鈕
FPV.extra.mpistol = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, M, info } = k;
  prof([[0.022, 0.0168], [0.022, 0.0447], [0.0192, 0.0472], [-0.168, 0.0472], [-0.1765, 0.0398], [-0.1765, 0.0168]], 0.0256, 0.0018, mt.metal, slide);
  serr(k, 9, 0.0129, 0.0318, 0.0185, 0.0024, 0.021, slide); serr(k, 6, 0.0129, 0.0335, -0.14, 0.0024, 0.015, slide);
  for (let i = 0; i < 3; i++) B(0.012, 0.0016, 0.016, mt.dark, 0, 0.0475, -0.075 - i * 0.024, slide);             // 滑套上面減重開孔
  B(0.0016, 0.0105, 0.035, mt.dark, 0.0124, 0.041, -0.05, slide); B(0.0118, 0.0062, 0.033, mt.steel, 0.0045, 0.0456, -0.05, slide);
  B(0.0034, 0.006, 0.0044, mt.dark, 0, 0.0498, -0.166, slide); B(0.0016, 0.0016, 0.0006, mt.dot, 0, 0.0508, -0.1636, slide);
  B(0.0186, 0.0032, 0.0062, mt.dark, 0, 0.0486, 0.0143, slide); for (const s of [-1, 1]) { B(0.0065, 0.0042, 0.0062, mt.dark, s * 0.006, 0.0518, 0.0143, slide); B(0.0015, 0.0015, 0.0006, mt.dot, s * 0.0062, 0.052, 0.0176, slide); }
  // 槍身（沙色）、導軌、補償器（固定在槍管上，不跟滑套動）
  prof([[0.013, -0.0035], [0.013, 0.0168], [-0.164, 0.0168], [-0.164, 0.0045], [-0.152, -0.0015], [-0.074, -0.0035]], 0.0236, 0.0016, mt.tan);
  slots(k, 4, 0, -0.0012, -0.1, 0.0095, mt.dark, g, 0.0238, 0.0013, 0.0042);
  rod([0, 0.034, -0.176], [0, 0.034, -0.18], 0.0062, mt.steel, g, 14);
  B(0.0236, 0.026, 0.03, mt.metal, 0, 0.034, -0.195, g, 0.003); for (let i = 0; i < 3; i++) B(0.012, 0.0022, 0.0042, mt.dark, 0, 0.0472, -0.186 - i * 0.008);
  rod([0, 0.034, -0.2101], [0, 0.034, -0.2106], 0.0042, mt.dark, g, 12);
  { const sel = B(0.0022, 0.0042, 0.016, mt.red, -0.0126, 0.0115, -0.004, g, 0.0008); sel.rotation.x = 0.5; B(0.0006, 0.0012, 0.0012, mt.dot, -0.0137, 0.0125, -0.012); } // 單發／連發選擇鈕
  B(0.0022, 0.0042, 0.019, mt.dark, -0.0128, 0.0128, -0.031); B(0.0018, 0.0032, 0.008, mt.dark, 0.0126, 0.0085, -0.052);
  const grip = pistolGrip(k, mt.tanS, mt.tan);
  B(0.024, 0.06, 0.038, mt.dark, 0, -0.138, 0.008, grip, 0.003); B(0.028, 0.009, 0.043, mt.poly, 0, -0.17, 0.008, grip, 0.002); // 加長彈匣（突出握把下面）
  for (const s of [-1, 1]) B(0.0008, 0.044, 0.003, mt.metal, s * 0.0121, -0.138, 0.018, grip);
  Object.assign(info, { sightY: 0.052, adsZ: -0.435, hip: [0.11, -0.112, -0.42], slideK: 0.02 }); info.muzzle.set(0, 0.034, -0.212);
  return info;
};
// 左輪手槍（.357）：不鏽鋼槍身、六發轉輪（有溝槽、彈巢）、全長護套槍管、擊錘、木頭握把
FPV.extra.revolver = function (L) {
  const k = kit(L), { g, mt, B, rod, prof, M, ring, info } = k, S = mt.stain;
  prof([[0.017, -0.006], [0.017, 0.028], [0.009, 0.047], [-0.016, 0.0535], [-0.016, -0.006]], 0.03, 0.002, S);  // 後框（擋住轉輪後面）
  B(0.022, 0.0075, 0.062, S, 0, 0.0505, -0.047, g, 0.002);                                                      // 上框
  B(0.022, 0.011, 0.062, S, 0, -0.0003, -0.047, g, 0.002);                                                      // 下框（轉輪座）
  prof([[-0.076, -0.006], [-0.076, 0.0545], [-0.093, 0.0545], [-0.093, 0.03], [-0.086, 0.014], [-0.086, -0.006]], 0.026, 0.002, S); // 前框
  for (const s of [-1, 1]) B(0.0042, 0.004, 0.006, S, s * 0.0035, 0.0565, -0.02); B(0.0028, 0.0016, 0.004, mt.dark, 0, 0.0555, -0.02); // 照門（缺口）
  B(0.0024, 0.006, 0.014, mt.steel, -0.0158, 0.032, -0.006, g, 0.0008); // 轉輪卡榫
  // 轉輪
  const cyl = new THREE.Group(); cyl.position.set(0, 0.0262, -0.047); g.add(cyl); info.cyl = cyl;
  { const body = M(new THREE.CylinderGeometry(0.0195, 0.0195, 0.054, 30), S, 0, 0, 0, cyl); body.rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6, f = B(0.0042, 0.0018, 0.034, mt.blued, Math.cos(a) * 0.0186, Math.sin(a) * 0.0186, 0, cyl, 0.0008); f.rotation.z = a + Math.PI / 2; // 溝槽
      const b = Math.PI * 2 * i / 6, ch = M(new THREE.CylinderGeometry(0.0047, 0.0047, 0.002, 14), mt.dark, Math.cos(b) * 0.0118, Math.sin(b) * 0.0118, -0.0272, cyl); ch.rotation.x = Math.PI / 2; // 彈巢（前面看得到）
      const hb = M(new THREE.CylinderGeometry(0.0052, 0.0052, 0.002, 14), mt.brass, Math.cos(b) * 0.0118, Math.sin(b) * 0.0118, 0.0272, cyl); hb.rotation.x = Math.PI / 2; }
    ring(0, 0, -0.0272, 0.0195, 0.0009, S, cyl, 30); ring(0, 0, 0.0272, 0.0195, 0.0009, S, cyl, 30); }
  rod([0, 0.0262, -0.0745], [0, 0.0262, -0.078], 0.0035, mt.steel, g, 10);                                     // 中心軸
  // 槍管：上面通風條、下面全長護套（退殼桿包在裡面）、準星（紅色嵌片）
  rod([0, 0.038, -0.093], [0, 0.038, -0.198], 0.0094, S, g, 20); B(0.0165, 0.0165, 0.105, S, 0, 0.0235, -0.1455, g, 0.003);
  B(0.009, 0.0055, 0.105, S, 0, 0.0478, -0.1455, g, 0.0015); for (let i = 0; i < 6; i++) B(0.0092, 0.0012, 0.006, mt.dark, 0, 0.0502, -0.1 - i * 0.016);
  rod([0, 0.0225, -0.193], [0, 0.0225, -0.1985], 0.0028, mt.dark, g, 10);
  prof([[-0.178, 0.0505], [-0.188, 0.059], [-0.194, 0.059], [-0.194, 0.0505]], 0.0035, 0.0006, S); B(0.0036, 0.0045, 0.003, mt.red, 0, 0.0567, -0.1915);
  rod([0, 0.038, -0.1983], [0, 0.038, -0.1988], 0.0046, mt.dark, g, 14);
  // 擊錘（開槍時會倒下再扳起來）
  const ham = new THREE.Group(); ham.position.set(0, 0.044, 0.012); g.add(ham); info.ham = ham;
  { const sp = B(0.0072, 0.024, 0.0085, S, 0, 0.008, 0.004, ham, 0.0015); sp.rotation.x = 0.55; for (let i = 0; i < 4; i++) { const c = B(0.0074, 0.0007, 0.0012, mt.dark, 0, 0.012 + i * 0.0028, 0.011 + i * 0.0015, ham); c.rotation.x = 0.55; } }
  // 圓形扳機護弓、扳機
  prof([[-0.006, -0.004], [-0.006, -0.02], [-0.014, -0.03], [-0.032, -0.0335], [-0.05, -0.028], [-0.058, -0.015], [-0.058, -0.004]], 0.0075, 0.0011, S, g, [[[-0.0095, -0.0045], [-0.0095, -0.018], [-0.016, -0.026], [-0.032, -0.029], [-0.047, -0.024], [-0.054, -0.014], [-0.054, -0.0045]]]);
  rod([0, 0.0, -0.0345], [0, -0.009, -0.0378], 0.0026, S); rod([0, -0.009, -0.0378], [0, -0.0168, -0.0362], 0.0026, S);
  pistolGrip(k, null, S, true);
  Object.assign(info, { sightY: 0.0565, adsZ: -0.44, hip: [0.11, -0.112, -0.42], slideK: 0 }); info.muzzle.set(0, 0.038, -0.2);
  const st = anim.revolver = { rot: 0, want: 0, ham: 0 };
  info.onShot = () => { st.want += Math.PI / 3; st.ham = 1; };
  info.anim = dt => { st.rot += (st.want - st.rot) * Math.min(1, dt * 18); cyl.rotation.z = st.rot; st.ham = Math.max(0, st.ham - dt * 5); ham.rotation.x = st.ham > 0.6 ? 0.7 : -0.25 * (1 - st.ham); };
  return info;
};
// 重型手槍（.50）：大滑套（不鏽鋼）、黑色槍身、上方長導軌、加大退殼口、雙邊保險
FPV.extra.hpistol = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, info } = k, S = mt.stain;
  prof([[0.026, 0.019], [0.026, 0.0525], [0.022, 0.0565], [-0.18, 0.0565], [-0.1915, 0.046], [-0.1915, 0.019]], 0.031, 0.002, S, slide);
  serr(k, 8, 0.0156, 0.036, 0.022, 0.0028, 0.024, slide);
  B(0.012, 0.0042, 0.172, mt.dark, 0, 0.0585, -0.082, slide, 0.001); for (let i = 0; i < 16; i++) B(0.0124, 0.0012, 0.004, mt.blued, 0, 0.0605, 0.0 - i * 0.0105, slide); // 上方導軌
  B(0.0018, 0.013, 0.042, mt.dark, 0.0151, 0.043, -0.055, slide); B(0.0142, 0.008, 0.04, mt.steel, 0.0055, 0.0515, -0.055, slide); B(0.0016, 0.005, 0.016, mt.steel, 0.0156, 0.046, -0.028, slide);
  B(0.004, 0.007, 0.005, mt.dark, 0, 0.0635, -0.183, slide); B(0.0018, 0.0018, 0.0006, mt.dot, 0, 0.0648, -0.1802, slide);
  B(0.022, 0.004, 0.007, mt.dark, 0, 0.0615, 0.019, slide); for (const s of [-1, 1]) B(0.0075, 0.005, 0.007, mt.dark, s * 0.0072, 0.0655, 0.019, slide);
  rod([0, 0.038, -0.1918], [0, 0.038, -0.1923], 0.0068, mt.dark, slide, 16);
  prof([[0.016, -0.004], [0.016, 0.019], [-0.178, 0.019], [-0.178, 0.0065], [-0.164, -0.002], [-0.08, -0.004]], 0.0292, 0.0018, mt.metal);
  slots(k, 4, 0, -0.0016, -0.104, 0.011, mt.dark, g, 0.0294, 0.0015, 0.005);
  for (const s of [-1, 1]) { const sf = B(0.0028, 0.0055, 0.014, mt.dark, s * 0.016, 0.0225, 0.009, g, 0.0009); sf.rotation.x = 0.3; } // 雙邊保險
  B(0.0026, 0.0045, 0.022, mt.dark, -0.0153, 0.0145, -0.035); B(0.0022, 0.0036, 0.009, mt.dark, 0.015, 0.009, -0.058);
  const grip = pistolGrip(k, mt.rubber, mt.metal);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) B(0.0012, 0.016, 0.03, mt.dark, s * 0.0153, -0.03 - i * 0.025, 0.01, grip, 0.0005); // 橡膠握片紋路
  Object.assign(info, { sightY: 0.0645, adsZ: -0.44, hip: [0.11, -0.115, -0.42], slideK: 0.034, flashS: 1.5 }); info.muzzle.set(0, 0.038, -0.195);
  return info;
};

/* ================= 衝鋒槍類 ================= */
// 微型衝鋒槍：方盒機匣、彈匣插在握把裡、上方拉柄、折疊鋼線槍托、短槍管（有螺紋）
FPV.extra.micro = function (L) {
  const k = kit(L), { g, mt, B, rod, prof, M, ring, info } = k, P = mt.park;
  prof([[0.036, 0.0], [0.036, 0.047], [0.031, 0.053], [-0.15, 0.053], [-0.156, 0.047], [-0.156, 0.0]], 0.036, 0.003, P); // 機匣
  B(0.006, 0.0022, 0.11, mt.dark, 0, 0.0535, -0.06); rod([0, 0.054, -0.03], [0, 0.064, -0.03], 0.0055, mt.metal, g, 14); M(new THREE.SphereGeometry(0.0062, 12, 8), mt.metal, 0, 0.0655, -0.03).scale.set(1, 0.6, 1); // 拉柄
  for (const s of [-1, 1]) B(0.003, 0.016, 0.012, P, s * 0.0085, 0.06, 0.024, g, 0.001); ring(0, 0.0655, 0.024, 0.0045, 0.0015, mt.dark); // 後照門（圓孔、護耳）
  for (const s of [-1, 1]) B(0.003, 0.014, 0.01, P, s * 0.008, 0.059, -0.145, g, 0.001); B(0.0022, 0.012, 0.0022, mt.dark, 0, 0.0595, -0.145);
  B(0.0016, 0.014, 0.034, mt.dark, 0.0181, 0.03, -0.05); B(0.0012, 0.01, 0.03, mt.steel, 0.0176, 0.03, -0.05);  // 退殼口
  for (const z of [0.02, -0.02, -0.1, -0.135]) for (const s of [-1, 1]) { const rv = M(new THREE.CylinderGeometry(0.0018, 0.0018, 0.001, 8), mt.steel, s * 0.0181, 0.008, z); rv.rotation.z = Math.PI / 2; } // 鉚釘
  { const sel = B(0.0022, 0.004, 0.014, mt.dark, -0.0185, 0.012, -0.0, g, 0.0008); sel.rotation.x = -0.4; }
  rod([0, 0.026, -0.156], [0, 0.026, -0.178], 0.0078, mt.steel, g, 14); for (let i = 0; i < 5; i++) ring(0, 0.026, -0.163 - i * 0.003, 0.0079, 0.0007, mt.dark, g, 14); // 槍管＋螺紋
  rod([0, 0.026, -0.1782], [0, 0.026, -0.1786], 0.0045, mt.dark, g, 12);
  { const lp = ring(0, -0.004, -0.15, 0.007, 0.0016, mt.metal); lp.rotation.y = Math.PI / 2; } // 前背帶環
  // 折疊鋼線槍托：兩根鋼條收在機匣兩側，托板折到槍管下
  for (const s of [-1, 1]) rod([s * 0.021, 0.012, 0.03], [s * 0.021, 0.012, -0.128], 0.0028, mt.metal, g, 8);
  B(0.048, 0.012, 0.006, mt.metal, 0, 0.006, -0.132, g, 0.002); B(0.05, 0.016, 0.004, mt.rubber, 0, 0.004, -0.136, g, 0.002);
  for (const s of [-1, 1]) M(new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 10), mt.dark, s * 0.0195, 0.012, 0.03).rotation.z = Math.PI / 2;
  const grip = pistolGrip(k, mt.polyS, P);
  B(0.022, 0.05, 0.03, mt.dark, 0, -0.135, 0.006, grip, 0.003); B(0.026, 0.008, 0.034, mt.poly, 0, -0.162, 0.006, grip, 0.002); // 彈匣從握把底下露出來
  Object.assign(info, { sightY: 0.0655, adsZ: -0.42, hip: [0.11, -0.118, -0.4], slideK: 0 }); info.muzzle.set(0, 0.026, -0.18);
  return info;
};
// 滅音衝鋒槍：沙色護木與槍托、一體式滅音管（一圈一圈的散熱環）、內紅點瞄具、直彈匣、伸縮槍托
FPV.extra.pdw = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, M, ring, disc, info } = k, P = mt.park;
  prof([[0.065, 0.008], [0.065, 0.05], [0.058, 0.056], [-0.12, 0.056], [-0.125, 0.05], [-0.125, 0.008]], 0.034, 0.0025, P, slide);
  B(0.019, 0.004, 0.18, P, 0, 0.058, -0.03); slots(k, 14, 0, 0.0618, 0.052, 0.0128, P, g, 0.021, 0.0034, 0.006);
  // 內紅點：底座、圓筒、鏡片、紅點
  B(0.02, 0.008, 0.034, mt.dark, 0, 0.066, -0.004, g, 0.002);
  { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.036, 24, 1, true), mt.metal); h.material = h.material.clone(); h.material.side = THREE.DoubleSide; h.rotation.x = Math.PI / 2; h.position.set(0, 0.0835, -0.004); g.add(h); }
  ring(0, 0.0835, 0.014, 0.0145, 0.0018, mt.dark, g, 24); ring(0, 0.0835, -0.022, 0.0145, 0.0018, mt.dark, g, 24);
  { const ln = disc(0, 0.0835, -0.012, 0.0136, mt.lens, g, 24); ln.renderOrder = 3; } M(new THREE.SphereGeometry(0.0009, 8, 6), mt.rdot, 0, 0.0835, -0.013);
  rod([0.0145, 0.0835, -0.004], [0.02, 0.0835, -0.004], 0.0038, mt.dark, g, 10);                                  // 亮度旋鈕
  B(0.03, 0.006, 0.012, mt.dark, 0, 0.052, 0.068, g, 0.0015);                                                     // 拉柄
  B(0.0016, 0.015, 0.036, mt.dark, 0.0172, 0.033, -0.04); B(0.0012, 0.011, 0.03, mt.steel, 0.0168, 0.033, -0.04);
  B(0.034, 0.024, 0.13, mt.tan, 0, -0.002, -0.015, g, 0.003); B(0.031, 0.022, 0.044, mt.tan, 0, -0.018, -0.07, g, 0.003); // 下機匣、彈匣井
  { const sel = B(0.0022, 0.004, 0.015, mt.red, -0.0177, 0.004, 0.012, g, 0.0008); sel.rotation.x = 0.6; }
  const mag = new THREE.Group(); mag.position.set(0, -0.022, -0.07); mag.rotation.x = -0.07; g.add(mag); info.mag = mag;
  B(0.024, 0.11, 0.032, mt.dark, 0, -0.055, 0, mag, 0.003); for (const s of [-1, 1]) B(0.0012, 0.09, 0.004, mt.poly, s * 0.0122, -0.055, 0.008, mag); B(0.028, 0.008, 0.036, mt.poly, 0, -0.112, 0, mag, 0.002);
  // 護木（沙色，側邊、底部有長孔）＋滅音管
  B(0.042, 0.042, 0.13, mt.tan, 0, 0.03, -0.188, g, 0.006);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) B(0.0016, 0.008, 0.02, mt.dark, s * 0.0211, 0.036, -0.145 - i * 0.03, g, 0.0008);
  for (let i = 0; i < 4; i++) B(0.012, 0.0016, 0.02, mt.dark, 0, 0.0089, -0.145 - i * 0.03, g, 0.0008);
  rod([0, 0.03, -0.25], [0, 0.03, -0.405], 0.019, P, g, 24);
  for (let i = 0; i < 9; i++) ring(0, 0.03, -0.262 - i * 0.016, 0.0192, 0.0016, mt.dark, g, 24);
  { const cap = M(new THREE.CylinderGeometry(0.019, 0.0175, 0.006, 24), P, 0, 0.03, -0.408); cap.rotation.x = Math.PI / 2; disc(0, 0.03, -0.4112, 0.0045, mt.dark, g, 14).rotation.y = Math.PI; }
  rod([0, 0.033, 0.065], [0, 0.033, 0.17], 0.013, P, g, 18);                                                     // 緩衝管
  prof([[0.12, 0.05], [0.21, 0.052], [0.215, -0.03], [0.2, -0.035], [0.17, 0.0], [0.12, 0.015]], 0.03, 0.003, mt.tan); B(0.032, 0.088, 0.008, mt.rubber, 0, 0.01, 0.217, g, 0.003);
  longGrip(k, mt.tanS);
  Object.assign(info, { sightY: 0.0835, adsZ: -0.27, hip: [0.1, -0.13, -0.31], flashS: 0.35, tpo: [0.08, -0.08, 0.2] }); info.muzzle.set(0, 0.03, -0.412);
  return info;
};

/* ================= 霰彈槍類 ================= */
// 雙管霰彈槍：並排雙管、雕花機匣、上方開膛扳桿、木頭槍托與護木（格紋）
FPV.extra.dbarrel = function (L) {
  const k = kit(L), { g, mt, B, rod, prof, M, disc, info } = k, S = mt.stain;
  B(0.038, 0.05, 0.1, S, 0, 0.018, -0.012, g, 0.004);
  for (const s of [-1, 1]) { const x = s * 0.0192; B(0.0006, 0.0008, 0.08, mt.steel, x, 0.036, -0.012); B(0.0006, 0.0008, 0.08, mt.steel, x, 0.0, -0.012); for (let i = 0; i < 5; i++) { const sc = M(new THREE.TorusGeometry(0.0045, 0.0005, 4, 12, Math.PI * 1.4), mt.blued, x, 0.018, -0.045 + i * 0.016); sc.rotation.y = Math.PI / 2; sc.rotation.x = i * 0.9; } } // 雕花
  { const lv = B(0.008, 0.004, 0.03, S, 0.004, 0.0455, 0.03, g, 0.0012); lv.rotation.y = -0.35; } B(0.006, 0.003, 0.01, mt.steel, 0, 0.0455, 0.012); // 開膛扳桿、保險
  for (const s of [-1, 1]) { rod([s * 0.0108, 0.0302, -0.062], [s * 0.0108, 0.0302, -0.6], 0.0108, mt.blued, g, 20); disc(s * 0.0108, 0.0302, -0.6005, 0.0086, mt.dark, g, 16).rotation.y = Math.PI; }
  B(0.0075, 0.0028, 0.54, mt.blued, 0, 0.0425, -0.33); B(0.006, 0.004, 0.54, mt.blued, 0, 0.0185, -0.33);
  M(new THREE.SphereGeometry(0.0024, 10, 8), mt.brass, 0, 0.0458, -0.594);
  rod([-0.018, 0.0, -0.062], [0.018, 0.0, -0.062], 0.004, mt.steel, g, 12);
  B(0.04, 0.026, 0.22, mt.woodC, 0, 0.0095, -0.172, g, 0.009); B(0.008, 0.004, 0.018, mt.steel, 0, -0.0045, -0.27); // 護木＋卡榫
  // 槍托：握把往後接整支木頭槍托（第三人稱看得到），橡膠托底
  prof([[0.06, 0.04], [0.36, 0.028], [0.37, -0.092], [0.335, -0.096], [0.12, -0.036], [0.07, -0.02]], 0.04, 0.004, mt.wood); B(0.042, 0.128, 0.012, mt.rubber, 0, -0.032, 0.372, g, 0.004);
  prof([[0.022, -0.012], [0.022, -0.032], [-0.03, -0.032], [-0.036, -0.026], [-0.036, -0.012]], 0.0075, 0.0012, mt.blued, g, [[[0.018, -0.0145], [0.018, -0.0275], [-0.03, -0.0275], [-0.032, -0.025], [-0.032, -0.0145]]]);
  rod([0, -0.012, 0.004], [0, -0.019, 0.0], 0.0022, mt.steel); rod([0, -0.019, 0.0], [0, -0.0245, 0.0025], 0.0022, mt.steel);  // 後扳機
  rod([0, -0.012, -0.016], [0, -0.019, -0.02], 0.0022, mt.steel); rod([0, -0.019, -0.02], [0, -0.0245, -0.0175], 0.0022, mt.steel); // 前扳機
  const grip = new THREE.Group(); grip.position.set(0, -0.002, 0.04); grip.rotation.x = -0.45; g.add(grip);
  B(0.034, 0.11, 0.05, mt.wood, 0, -0.05, 0.012, grip, 0.009); for (const s of [-1, 1]) B(0.002, 0.06, 0.032, mt.woodC, s * 0.0167, -0.052, 0.012, grip, 0.0008);
  B(0.036, 0.008, 0.052, mt.dark, 0, -0.106, 0.012, grip, 0.003);
  Object.assign(info, { sightY: 0.048, adsZ: -0.2, hip: [0.11, -0.15, -0.23], flashS: 1.7, tpo: [0.08, -0.06, 0.13] }); info.muzzle.set(0.0108, 0.0302, -0.602);
  let side = 1; info.onShot = () => { side = -side; info.muzzle.x = 0.0108 * side; if (info.flash) info.flash.position.x = 0.0108 * side; }; // 左右管輪流
  return info;
};
// 半自動霰彈槍：戰術機匣、8 發彈匣、八角護木、槍口制退器、鬼環照門、鏤空固定槍托
FPV.extra.ashotgun = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, M, ring, disc, info } = k, P = mt.park;
  prof([[0.06, -0.008], [0.06, 0.045], [0.05, 0.054], [-0.15, 0.054], [-0.155, 0.048], [-0.155, -0.008]], 0.038, 0.003, P, slide);
  B(0.02, 0.004, 0.2, P, 0, 0.056, -0.05); slots(k, 15, 0, 0.0596, 0.046, 0.0128, P, g, 0.022, 0.0034, 0.006);
  for (const s of [-1, 1]) B(0.004, 0.02, 0.016, P, s * 0.011, 0.068, 0.03, g, 0.0012); ring(0, 0.075, 0.03, 0.0055, 0.0018, mt.dark); B(0.014, 0.006, 0.016, P, 0, 0.061, 0.03); // 鬼環照門
  B(0.0016, 0.02, 0.06, mt.dark, 0.0192, 0.026, -0.06); B(0.0012, 0.014, 0.05, mt.steel, 0.0188, 0.026, -0.06);
  rod([0.019, 0.022, -0.075], [0.034, 0.022, -0.075], 0.0035, mt.steel, g, 10); M(new THREE.CylinderGeometry(0.0062, 0.0062, 0.01, 12), mt.dark, 0.038, 0.022, -0.075).rotation.z = Math.PI / 2; // 拉柄
  const mag = new THREE.Group(); mag.position.set(0, -0.01, -0.088); mag.rotation.x = -0.05; g.add(mag); info.mag = mag;
  B(0.034, 0.12, 0.05, mt.dark, 0, -0.06, 0, mag, 0.004); for (let i = 0; i < 4; i++) B(0.035, 0.002, 0.044, mt.poly, 0, -0.03 - i * 0.022, 0, mag); B(0.038, 0.009, 0.054, mt.poly, 0, -0.124, 0, mag, 0.003);
  { const sh = M(new THREE.CylinderGeometry(0.0085, 0.0085, 0.04, 14), mt.red, 0, 0.003, -0.002, mag); sh.rotation.x = Math.PI / 2; M(new THREE.CylinderGeometry(0.0088, 0.0088, 0.008, 14), mt.brass, 0, 0.003, 0.02, mag).rotation.x = Math.PI / 2; } // 最上面那顆紅色霰彈（黃銅底）
  rod([0, 0.032, -0.155], [0, 0.032, -0.53], 0.0125, mt.blued, g, 18);
  B(0.05, 0.048, 0.22, P, 0, 0.03, -0.27, g, 0.008); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) B(0.0016, 0.01, 0.024, mt.dark, s * 0.0251, 0.03, -0.2 - i * 0.036, g, 0.0008);
  for (let i = 0; i < 5; i++) B(0.016, 0.0016, 0.024, mt.dark, 0, 0.0059, -0.2 - i * 0.036, g, 0.0008);
  B(0.028, 0.028, 0.044, P, 0, 0.032, -0.552, g, 0.004); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) B(0.0016, 0.012, 0.007, mt.dark, s * 0.0142, 0.032, -0.538 - i * 0.012); // 制退器
  disc(0, 0.032, -0.5745, 0.0105, mt.dark, g, 16).rotation.y = Math.PI;
  for (const s of [-1, 1]) B(0.003, 0.014, 0.01, P, s * 0.007, 0.052, -0.548, g, 0.001); B(0.0024, 0.012, 0.0024, mt.dark, 0, 0.051, -0.548); B(0.0016, 0.0016, 0.0006, mt.dot, 0, 0.056, -0.5428); // 準星
  prof([[0.06, 0.046], [0.3, 0.04], [0.3, -0.08], [0.27, -0.084], [0.1, -0.02], [0.06, -0.008]], 0.034, 0.003, P, g, [[[0.1, 0.028], [0.26, 0.025], [0.262, -0.05], [0.12, -0.008]]]);
  B(0.036, 0.13, 0.012, mt.rubber, 0, -0.02, 0.305, g, 0.004);
  longGrip(k);
  Object.assign(info, { sightY: 0.075, adsZ: -0.24, hip: [0.1, -0.14, -0.28], flashS: 1.4, tpo: [0.08, -0.07, 0.17] }); info.muzzle.set(0, 0.032, -0.575);
  return info;
};

/* ================= 步槍、狙擊槍、機槍 ================= */
// 突擊步槍：平頂機匣＋全像瞄具、彈匣（略彎）、四面導軌護木（橄欖綠護蓋）、鳥籠消焰器、伸縮槍托
FPV.extra.rifle = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, M, ring, disc, info } = k, P = mt.park;
  prof([[0.065, 0.01], [0.065, 0.05], [0.06, 0.058], [-0.135, 0.058], [-0.14, 0.052], [-0.14, 0.01]], 0.032, 0.0025, P, slide);
  slots(k, 15, 0, 0.0612, 0.056, 0.0128, P, g, 0.021, 0.0034, 0.006); B(0.019, 0.003, 0.2, P, 0, 0.0585, -0.04);
  // 全像瞄具：底座、框、玻璃、紅色準心
  B(0.026, 0.01, 0.056, mt.dark, 0, 0.0655, -0.03, g, 0.002); B(0.03, 0.014, 0.05, P, 0, 0.073, -0.03, g, 0.003);
  for (const s of [-1, 1]) B(0.004, 0.032, 0.05, P, s * 0.0155, 0.094, -0.03, g, 0.0015); B(0.035, 0.005, 0.054, P, 0, 0.1115, -0.03, g, 0.0018);
  { const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.027, 0.03), mt.lens); gl.position.set(0, 0.095, -0.05); gl.renderOrder = 3; g.add(gl); }
  { const rt = new THREE.Mesh(new THREE.RingGeometry(0.0034, 0.0042, 20), mt.rdot); rt.position.set(0, 0.087, -0.051); g.add(rt); M(new THREE.SphereGeometry(0.0006, 6, 4), mt.rdot, 0, 0.087, -0.051); }
  rod([0.0175, 0.08, -0.012], [0.024, 0.08, -0.012], 0.004, mt.dark, g, 10); rod([0.0175, 0.08, -0.04], [0.023, 0.08, -0.04], 0.0032, mt.dark, g, 10);
  B(0.03, 0.006, 0.012, mt.dark, 0, 0.054, 0.068, g, 0.0015);                                                     // 拉柄
  B(0.0016, 0.016, 0.04, mt.dark, 0.0162, 0.035, -0.035); B(0.0012, 0.012, 0.034, mt.steel, 0.0158, 0.035, -0.035); M(new THREE.SphereGeometry(0.004, 10, 8), P, 0.0172, 0.046, 0.012); // 退殼口、防塵蓋、退殼導板
  rod([0.016, 0.042, 0.035], [0.022, 0.042, 0.035], 0.0042, P, g, 12);                                             // 輔助推進
  B(0.03, 0.024, 0.13, P, 0, -0.004, -0.02, g, 0.003); B(0.032, 0.03, 0.046, P, 0, -0.022, -0.072, g, 0.003);
  B(0.0024, 0.008, 0.012, mt.dark, -0.0165, 0.0, -0.05, g, 0.0008); rod([0.0155, -0.008, -0.058], [0.0185, -0.008, -0.058], 0.0035, mt.dark, g, 10); { const sl = B(0.0022, 0.004, 0.015, mt.dark, -0.016, 0.006, 0.01, g, 0.0008); sl.rotation.x = 0.4; }
  // 彈匣：一節一節略彎，側邊加強肋、底板
  const mag = new THREE.Group(); mag.position.set(0, -0.032, -0.072); g.add(mag); info.mag = mag;
  prof([[0.031, 0.002], [-0.031, 0.002], [-0.036, -0.04], [-0.044, -0.08], [-0.055, -0.118], [-0.06, -0.126], [-0.006, -0.131], [0.005, -0.09], [0.015, -0.05], [0.024, -0.02]], 0.023, 0.0022, mt.metal, mag); // 一整個略彎的彈匣
  for (let i = 0; i < 3; i++) { const rb = B(0.0236, 0.0024, 0.044, mt.blued, 0, -0.03 - i * 0.03, -0.006 - i * 0.008, mag, 0.0008); rb.rotation.x = -0.08 - i * 0.07; }                // 加強肋
  { const bp = prof([[-0.002, -0.128], [-0.062, -0.124], [-0.063, -0.135], [-0.003, -0.139]], 0.027, 0.0018, mt.poly, mag); }
  // 四面導軌護木＋護蓋
  B(0.046, 0.046, 0.23, P, 0, 0.032, -0.255, g, 0.004);
  for (const s of [-1, 1]) { B(0.003, 0.03, 0.2, mt.olive, s * 0.0245, 0.032, -0.255, g, 0.0012); for (let i = 0; i < 9; i++) B(0.0034, 0.028, 0.0035, mt.olive, s * 0.0245, 0.032, -0.168 - i * 0.022, g, 0.0008); }
  B(0.03, 0.003, 0.2, mt.olive, 0, 0.0075, -0.255, g, 0.0012); slots(k, 17, 0, 0.0568, -0.146, 0.0128, P, g, 0.019, 0.0032, 0.006);
  rod([0, 0.032, -0.37], [0, 0.032, -0.49], 0.0088, mt.blued, g, 16);
  B(0.016, 0.02, 0.02, P, 0, 0.036, -0.38, g, 0.002);                                                             // 導氣座
  for (const s of [-1, 1]) B(0.003, 0.014, 0.012, P, s * 0.007, 0.064, -0.358, g, 0.001); B(0.0024, 0.012, 0.0024, mt.dark, 0, 0.063, -0.358); // 折疊準星
  rod([0, 0.032, -0.49], [0, 0.032, -0.536], 0.0112, P, g, 16); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.6; B(0.0018, 0.0018, 0.03, mt.dark, Math.cos(a) * 0.011, 0.032 + Math.sin(a) * 0.011, -0.518); }
  disc(0, 0.032, -0.5365, 0.0062, mt.dark, g, 14).rotation.y = Math.PI;
  rod([0, 0.034, 0.065], [0, 0.034, 0.2], 0.0145, P, g, 18);
  prof([[0.13, 0.052], [0.25, 0.056], [0.262, -0.036], [0.24, -0.042], [0.2, -0.012], [0.13, 0.012]], 0.032, 0.003, P); B(0.034, 0.098, 0.012, mt.rubber, 0, 0.009, 0.264, g, 0.004);
  longGrip(k);
  Object.assign(info, { sightY: 0.087, adsZ: -0.24, hip: [0.1, -0.13, -0.3], flashS: 1.15, tpo: [0.08, -0.08, 0.19] }); info.muzzle.set(0, 0.032, -0.54);
  return info;
};
// 狙擊槍（栓動）：圓形機匣＋槍機拉柄、長瞄準鏡（調整鈕、鏡片）、加重有溝槽的槍管、制退器、綠色槍托（貼腮）、折疊腳架
FPV.extra.sniper = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, cone, prof, M, ring, disc, info } = k, P = mt.park;
  rod([0, 0.03, 0.065], [0, 0.03, -0.13], 0.0175, mt.blued, g, 24); B(0.03, 0.02, 0.2, mt.blued, 0, 0.018, -0.03, g, 0.003);
  slots(k, 14, 0, 0.0505, 0.058, 0.0128, P, g, 0.02, 0.0034, 0.006); B(0.018, 0.004, 0.19, P, 0, 0.047, -0.03);
  B(0.0016, 0.014, 0.05, mt.dark, 0.0175, 0.032, -0.025);
  // 槍機：拉柄（開槍後會自己拉一下退殼）
  const bolt = new THREE.Group(); bolt.position.set(0, 0.03, 0.04); g.add(bolt); info.bolt = bolt;
  rod([0, 0, 0.015], [0, 0, 0.055], 0.0145, mt.steel, bolt, 18); rod([0.012, 0, 0.0], [0.042, -0.016, 0.004], 0.0035, mt.steel, bolt, 10); M(new THREE.SphereGeometry(0.0085, 14, 10), mt.dark, 0.045, -0.019, 0.004, bolt);
  // 瞄準鏡：鏡環、鏡身、目鏡（橡膠眼罩）、物鏡、調整鈕
  for (const z of [0.012, -0.092]) { B(0.022, 0.014, 0.018, P, 0, 0.06, z, g, 0.002); ring(0, 0.088, z, 0.0185, 0.0032, P, g, 24); }
  rod([0, 0.088, 0.07], [0, 0.088, -0.18], 0.0165, P, g, 24);
  cone([0, 0.088, 0.07], [0, 0.088, 0.115], 0.0165, 0.021, P, g, 24); rod([0, 0.088, 0.115], [0, 0.088, 0.135], 0.022, mt.rubber, g, 24);
  { const ey = disc(0, 0.088, 0.1352, 0.017, mt.lensD, g, 24); }
  cone([0, 0.088, -0.18], [0, 0.088, -0.205], 0.0165, 0.025, P, g, 24); rod([0, 0.088, -0.205], [0, 0.088, -0.26], 0.0252, P, g, 26); ring(0, 0.088, -0.258, 0.0252, 0.0012, mt.dark, g, 26);
  disc(0, 0.088, -0.2603, 0.022, mt.lensD, g, 26).rotation.y = Math.PI;
  rod([0, 0.104, -0.04], [0, 0.124, -0.04], 0.0125, mt.dark, g, 20); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; B(0.0012, 0.016, 0.0012, P, Math.cos(a) * 0.0127, 0.116, -0.04 + Math.sin(a) * 0.0127); } // 上下調整鈕（有刻紋）
  rod([0.016, 0.088, -0.04], [0.034, 0.088, -0.04], 0.0115, mt.dark, g, 20); rod([-0.016, 0.088, -0.04], [-0.028, 0.088, -0.04], 0.01, mt.dark, g, 18);
  // 槍管（加重、溝槽）、制退器
  rod([0, 0.03, -0.13], [0, 0.03, -0.64], 0.0115, mt.blued, g, 20); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; B(0.0016, 0.0016, 0.3, mt.dark, Math.cos(a) * 0.0112, 0.03 + Math.sin(a) * 0.0112, -0.4); }
  B(0.032, 0.026, 0.05, P, 0, 0.03, -0.665, g, 0.004); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) B(0.0016, 0.014, 0.008, mt.dark, s * 0.0162, 0.03, -0.65 - i * 0.013);
  disc(0, 0.03, -0.6903, 0.0068, mt.dark, g, 14).rotation.y = Math.PI;
  // 槍托：機匣座、前托（M-LOK 長孔）、彈匣、貼腮板、托底
  B(0.04, 0.03, 0.2, mt.green, 0, 0.004, -0.03, g, 0.004); B(0.046, 0.04, 0.3, mt.green, 0, 0.004, -0.24, g, 0.008);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) B(0.0016, 0.008, 0.03, mt.dark, s * 0.0231, 0.008, -0.13 - i * 0.05, g, 0.0008);
  B(0.026, 0.06, 0.07, mt.dark, 0, -0.035, -0.075, g, 0.003); B(0.03, 0.008, 0.074, mt.poly, 0, -0.066, -0.075, g, 0.002); info.mag = null;
  prof([[0.07, 0.035], [0.33, 0.04], [0.34, -0.1], [0.31, -0.104], [0.14, -0.03], [0.07, -0.012]], 0.036, 0.004, mt.green, g, [[[0.14, 0.012], [0.27, 0.012], [0.28, -0.06], [0.16, -0.02]]]);
  B(0.03, 0.016, 0.12, mt.green, 0, 0.05, 0.2, g, 0.004); B(0.038, 0.144, 0.014, mt.rubber, 0, -0.03, 0.342, g, 0.005);
  // 折疊腳架（收在前托下面）
  B(0.03, 0.012, 0.03, mt.dark, 0, -0.021, -0.37, g, 0.002); for (const s of [-1, 1]) { rod([s * 0.011, -0.026, -0.375], [s * 0.011, -0.026, -0.52], 0.0045, P, g, 10); M(new THREE.SphereGeometry(0.0065, 10, 8), mt.rubber, s * 0.011, -0.026, -0.525); }
  longGrip(k, mt.rubber);
  Object.assign(info, { sightY: 0.088, adsZ: -0.16, hip: [0.13, -0.19, -0.24], flashS: 1.7, tpo: [0.08, -0.08, 0.2] }); info.muzzle.set(0, 0.03, -0.692);
  const st = anim.sniper = { t: 9 };
  info.onShot = () => { st.t = 0; };
  info.anim = dt => { st.t += dt; const u = U.clamp((st.t - 0.25) / 0.8, 0, 1), up = Math.sin(Math.min(1, u * 2.2) * Math.PI) > 0 ? Math.min(1, Math.sin(u * Math.PI) * 1.6) : 0; bolt.rotation.z = up * 1.0; bolt.position.z = 0.04 + Math.max(0, Math.sin(U.clamp((u - 0.2) / 0.6, 0, 1) * Math.PI)) * 0.055; }; // 拉槍機：抬起→後拉→推回→壓下
  return info;
};
// 輕機槍：方形機匣＋供彈蓋、彈鏈（看得到黃銅子彈）從左邊彈藥盒進去、提把、散熱罩、導氣管、折疊腳架、固定槍托
FPV.extra.lmg = function (L) {
  const k = kit(L), { g, slide, mt, B, rod, prof, M, ring, disc, info } = k, P = mt.park;
  prof([[0.07, -0.01], [0.07, 0.05], [0.06, 0.062], [-0.17, 0.062], [-0.175, 0.054], [-0.175, -0.01]], 0.046, 0.003, P, slide);
  prof([[0.042, 0.06], [0.042, 0.072], [-0.11, 0.072], [-0.12, 0.066], [-0.12, 0.06]], 0.044, 0.002, P); slots(k, 10, 0, 0.0755, 0.03, 0.0128, P, g, 0.02, 0.0034, 0.006);
  rod([-0.024, 0.066, 0.04], [0.024, 0.066, 0.04], 0.004, mt.steel, g, 10);                                       // 供彈蓋的轉軸
  B(0.018, 0.014, 0.014, P, 0, 0.081, 0.03, g, 0.002); ring(0, 0.091, 0.03, 0.0045, 0.0016, mt.dark);           // 照門
  rod([0.023, 0.03, -0.03], [0.04, 0.03, -0.03], 0.0038, mt.steel, g, 10); M(new THREE.CylinderGeometry(0.0068, 0.0068, 0.012, 12), mt.dark, 0.046, 0.03, -0.03).rotation.z = Math.PI / 2; // 拉柄
  B(0.03, 0.0016, 0.06, mt.dark, 0, -0.0108, -0.07);                                                              // 下方退殼口
  // 彈藥盒（橄欖綠帆布）＋彈鏈：黃銅子彈一顆一顆接著，從盒子爬進左邊的供彈口
  B(0.078, 0.09, 0.11, mt.olive, -0.012, -0.06, -0.075, g, 0.012); for (const z of [-0.05, -0.1]) B(0.08, 0.008, 0.006, mt.dark, -0.012, -0.03, z, g, 0.002); B(0.03, 0.03, 0.004, mt.dark, -0.012, -0.06, -0.131, g, 0.004);
  for (let i = 0; i < 7; i++) { const t = i / 6, x = -0.04 + t * 0.016, y = -0.016 + t * 0.06, cs = rod([x, y, -0.035], [x, y, -0.083], 0.0055, mt.brass, g, 10); const tip = M(new THREE.ConeGeometry(0.0045, 0.014, 10), mt.copper, x, y, -0.09); tip.rotation.x = -Math.PI / 2; B(0.011, 0.004, 0.012, mt.dark, x, y + 0.004, -0.06); }
  // 槍管、消焰器、導氣管、散熱罩、準星、提把
  rod([0, 0.035, -0.175], [0, 0.035, -0.6], 0.012, mt.blued, g, 18);
  rod([0, 0.035, -0.6], [0, 0.035, -0.642], 0.0135, P, g, 16); for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; B(0.002, 0.002, 0.03, mt.dark, Math.cos(a) * 0.0135, 0.035 + Math.sin(a) * 0.0135, -0.625); }
  disc(0, 0.035, -0.6425, 0.007, mt.dark, g, 14).rotation.y = Math.PI;
  rod([0, 0.012, -0.175], [0, 0.012, -0.45], 0.0078, P, g, 14); B(0.02, 0.036, 0.024, P, 0, 0.024, -0.46, g, 0.003);
  { const hs = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.2, 20, 1, true, -Math.PI * 0.55, Math.PI * 1.1), P); hs.material = P.clone(); hs.material.side = THREE.DoubleSide; hs.rotation.x = Math.PI / 2; hs.position.set(0, 0.035, -0.4); g.add(hs); }
  for (let i = 0; i < 6; i++) B(0.008, 0.002, 0.012, mt.dark, 0, 0.0527, -0.32 - i * 0.03);
  for (const s of [-1, 1]) B(0.003, 0.02, 0.012, P, s * 0.008, 0.06, -0.585, g, 0.001); B(0.0026, 0.02, 0.0026, mt.dark, 0, 0.058, -0.585);
  B(0.028, 0.012, 0.03, P, 0, 0.057, -0.24, g, 0.002); for (const z of [-0.215, -0.29]) rod([0, 0.06, z], [0, 0.092, z], 0.0045, P, g, 10); rod([0, 0.094, -0.21], [0, 0.094, -0.295], 0.0085, mt.polyS, g, 14); // 提把
  // 護木、腳架、槍托
  B(0.05, 0.04, 0.13, P, 0, 0.008, -0.24, g, 0.006); for (let i = 0; i < 6; i++) B(0.052, 0.003, 0.006, mt.dark, 0, 0.012, -0.19 - i * 0.02);
  B(0.03, 0.014, 0.028, mt.dark, 0, -0.016, -0.32, g, 0.002); for (const s of [-1, 1]) { rod([s * 0.012, -0.02, -0.33], [s * 0.012, -0.02, -0.49], 0.0048, P, g, 10); B(0.012, 0.01, 0.016, mt.rubber, s * 0.012, -0.02, -0.495, g, 0.002); }
  prof([[0.07, 0.05], [0.33, 0.04], [0.34, -0.09], [0.3, -0.095], [0.12, -0.03], [0.07, -0.01]], 0.04, 0.004, P); B(0.042, 0.136, 0.014, mt.rubber, 0, -0.025, 0.342, g, 0.005);
  { const lp = ring(0.0215, 0.0, 0.3, 0.008, 0.002, mt.metal); lp.rotation.y = Math.PI / 2; }
  longGrip(k);
  Object.assign(info, { sightY: 0.091, adsZ: -0.23, hip: [0.1, -0.15, -0.29], flashS: 1.4, tpo: [0.07, -0.1, 0.2] }); info.muzzle.set(0, 0.035, -0.645);
  return info;
};

/* ================= 重武器 ================= */
// 火箭筒：軍綠發射管（木頭隔熱護套、鋼箍）、後方喇叭口、光學瞄具（左側）、機械照門與準星、前面露出的火箭彈頭（發射後不見，裝填後回來）
FPV.extra.rpg = function (L) {
  const k = kit(L), { g, mt, B, rod, cone, prof, M, ring, disc, lathe, info } = k, Y = 0.075;
  rod([0, Y, 0.42], [0, Y, -0.43], 0.04, mt.tube, g, 30); disc(0, Y, -0.4302, 0.034, mt.dark, g, 24).rotation.y = Math.PI; ring(0, Y, -0.428, 0.04, 0.0022, mt.tube, g, 30);
  { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0475, 0.0475, 0.26, 30, 1, true), mt.wood); w.material = mt.wood.clone(); w.material.side = THREE.DoubleSide; w.rotation.x = Math.PI / 2; w.position.set(0, Y, -0.03); g.add(w); }
  for (const z of [-0.16, 0.1]) ring(0, Y, z, 0.0482, 0.0032, mt.steel, g, 30);
  cone([0, Y, 0.42], [0, Y, 0.5], 0.04, 0.046, mt.tube, g, 30, true); cone([0, Y, 0.5], [0, Y, 0.58], 0.046, 0.06, mt.tube, g, 30, true); ring(0, Y, 0.58, 0.06, 0.0035, mt.tube, g, 30);
  disc(0, Y, 0.5, 0.044, mt.dark, g, 24);                                                                         // 後面看進去黑黑的
  // 握把座、扳機握把（跟衝鋒槍同位置）、前握把
  B(0.03, 0.042, 0.08, mt.tube, 0, 0.024, -0.012, g, 0.004); longGrip(k, mt.wood, mt.tube);
  B(0.026, 0.03, 0.05, mt.tube, 0, 0.03, -0.17, g, 0.003); { const fg = new THREE.Group(); fg.position.set(0, 0.016, -0.175); fg.rotation.x = -0.2; g.add(fg); B(0.026, 0.09, 0.036, mt.wood, 0, -0.045, 0, fg, 0.008); }
  // 光學瞄具（左邊）：支架、鏡身、橡膠眼罩、鏡片
  B(0.012, 0.02, 0.05, mt.dark, -0.045, 0.09, 0.03, g, 0.002); B(0.028, 0.052, 0.11, mt.dark, -0.064, 0.112, 0.03, g, 0.005);
  rod([-0.064, 0.122, 0.085], [-0.064, 0.122, 0.12], 0.012, mt.rubber, g, 16); disc(-0.064, 0.122, 0.1202, 0.009, mt.lensD, g, 16); disc(-0.064, 0.122, -0.0255, 0.01, mt.lensD, g, 16).rotation.y = Math.PI;
  rod([-0.05, 0.1, 0.04], [-0.05, 0.1, 0.06], 0.005, mt.dark, g, 10);
  // 機械瞄具：照門（缺口）、準星
  B(0.026, 0.012, 0.014, mt.tube, 0, Y + 0.044, 0.0, g, 0.002); for (const s of [-1, 1]) B(0.008, 0.014, 0.006, mt.tube, s * 0.008, Y + 0.056, 0.0, g, 0.001);
  B(0.016, 0.012, 0.012, mt.tube, 0, Y + 0.044, -0.28, g, 0.002); B(0.0028, 0.016, 0.0028, mt.dark, 0, Y + 0.056, -0.28);
  { const lp = ring(0.042, Y, 0.25, 0.008, 0.002, mt.metal); lp.rotation.y = Math.PI / 2; const lp2 = ring(0.042, Y, -0.3, 0.008, 0.002, mt.metal); lp2.rotation.y = Math.PI / 2; } // 背帶環
  // 火箭彈：推進段（細）＋彈頭（車床外形：漸寬、圓筒、尖頭、引信）
  const round = new THREE.Group(); g.add(round); info.round = info.mag = round;
  rod([0, Y, -0.42], [0, Y, -0.52], 0.031, mt.green, round, 20);
  lathe([[0.031, -0.52], [0.046, -0.6], [0.046, -0.66], [0.034, -0.72], [0.018, -0.79], [0.008, -0.81], [0.0001, -0.812]], mt.warh, 0, Y, round, 26);
  ring(0, Y, -0.62, 0.0462, 0.0018, mt.yel, round, 26); rod([0, Y, -0.81], [0, Y, -0.84], 0.0048, mt.steel, round, 10);
  Object.assign(info, { sightY: Y + 0.058, adsZ: -0.3, hip: [0.2, -0.2, -0.16], hipYaw: 0.02, flashS: 2.4, tpo: [0.02, 0.0, 0.14] }); info.muzzle.set(0, Y, -0.45); info.backblast = new V3(0, Y, 0.6);
  return info;
};
// 榴彈發射器（六發轉輪）：大轉輪（六個彈巢）、上下框、粗槍管、大型內紅點、伸縮鋼管槍托
FPV.extra.gl = function (L) {
  const k = kit(L), { g, mt, B, rod, cone, prof, M, ring, disc, info } = k, P = mt.park, BY = 0.089;
  B(0.04, 0.056, 0.07, P, 0, 0.018, -0.005, g, 0.004);
  B(0.03, 0.012, 0.2, P, 0, 0.122, -0.11, g, 0.003); slots(k, 13, 0, 0.1305, -0.02, 0.0128, P, g, 0.02, 0.0034, 0.006);
  B(0.03, 0.012, 0.2, P, 0, -0.03, -0.12, g, 0.003); B(0.026, 0.15, 0.014, P, 0, 0.046, -0.215, g, 0.003);       // 下框、前框
  // 轉輪：六個彈巢（前面看得到黑黑的洞）、外圈加強肋
  const drum = new THREE.Group(); drum.position.set(0, 0.045, -0.125); g.add(drum); info.cyl = drum;
  { const b = M(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 36), mt.olive, 0, 0, 0, drum); b.rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 2, ch = disc(Math.cos(a) * 0.044, Math.sin(a) * 0.044, -0.0752, 0.021, mt.dark, drum, 18); ch.rotation.y = Math.PI;
      const rb = B(0.006, 0.004, 0.15, mt.olive, Math.cos(a + Math.PI / 6) * 0.07, Math.sin(a + Math.PI / 6) * 0.07, 0, drum, 0.0015); rb.rotation.z = a + Math.PI / 6 + Math.PI / 2; }
    ring(0, 0, -0.075, 0.07, 0.003, P, drum, 36); ring(0, 0, 0.075, 0.07, 0.003, P, drum, 36); rod([0, 0, -0.075], [0, 0, -0.085], 0.012, mt.steel, drum, 16); }
  // 槍管（40mm）、槍口
  rod([0, BY, -0.215], [0, BY, -0.44], 0.026, P, g, 28); disc(0, BY, -0.4402, 0.0205, mt.dark, g, 22).rotation.y = Math.PI; ring(0, BY, -0.438, 0.026, 0.0028, P, g, 28);
  for (let i = 0; i < 4; i++) ring(0, BY, -0.26 - i * 0.04, 0.0262, 0.0015, mt.dark, g, 28);
  for (const s of [-1, 1]) B(0.006, 0.08, 0.02, P, s * 0.018, BY - 0.0, -0.25, g, 0.002);
  // 大型內紅點：底座、框、鏡片、紅點
  B(0.03, 0.012, 0.05, mt.dark, 0, 0.134, -0.06, g, 0.002); for (const s of [-1, 1]) B(0.005, 0.042, 0.05, P, s * 0.019, 0.158, -0.06, g, 0.002); B(0.043, 0.006, 0.054, P, 0, 0.181, -0.06, g, 0.002);
  { const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.033, 0.036), mt.lens); gl.position.set(0, 0.158, -0.08); gl.renderOrder = 3; g.add(gl); M(new THREE.SphereGeometry(0.0011, 8, 6), mt.rdot, 0, 0.155, -0.081); }
  // 伸縮槍托（兩根鋼管＋托板）
  for (const s of [-1, 1]) rod([s * 0.011, 0.03, 0.03], [s * 0.011, 0.03, 0.27], 0.0058, P, g, 12);
  B(0.042, 0.1, 0.014, mt.rubber, 0, 0.0, 0.275, g, 0.005); B(0.03, 0.014, 0.06, P, 0, 0.065, 0.24, g, 0.004);
  longGrip(k);
  Object.assign(info, { sightY: 0.155, adsZ: -0.28, hip: [0.14, -0.22, -0.34], flashS: 1.5, tpo: [0.08, -0.12, 0.2] }); info.muzzle.set(0, BY, -0.445);
  const st = anim.gl = { rot: 0, want: 0 };
  info.onShot = () => { st.want += Math.PI / 3; };
  info.anim = dt => { st.rot += (st.want - st.rot) * Math.min(1, dt * 10); drum.rotation.z = st.rot; };
  return info;
};

/* ================= 近戰：開山刀 =================
   原點在握柄頂端（虎口），握柄往 -y、刀身往 +y，刀刃朝 -z（往前劈）。刀身黑色塗層、開鋒的刃口磨亮、刀尖微微上翹；
   木頭握片（格紋）、三顆黃銅鉚釘、小護手、尾端掛繩孔。全長約 62 公分。 */
FPV.extra.machete = function (L) {
  const k = kit(L), { g, mt, B, rod, prof, M, ring, info } = k;
  const coat = new THREE.MeshStandardMaterial({ color: 0x1e1f21, metalness: 0.55, roughness: 0.48, bumpMap: L.bumpTex, bumpScale: 0.00005 }); // 刀身黑色塗層
  const edge = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.95, roughness: 0.16 });                                          // 磨亮的刃口
  // 刀身：刀背（z 正）直、刀腹（z 負）往前凸，刀尖收成斜尖
  const blade = [[0.009, -0.004], [0.011, 0.12], [0.012, 0.3], [0.009, 0.4], [0.002, 0.445], [-0.018, 0.468], [-0.036, 0.452], [-0.05, 0.4], [-0.054, 0.3], [-0.049, 0.18], [-0.04, 0.06], [-0.034, -0.004]];
  prof(blade, 0.0046, 0.0012, coat);
  prof([[-0.036, 0.02], [-0.043, 0.12], [-0.0505, 0.24], [-0.0525, 0.32], [-0.047, 0.41], [-0.034, 0.456], [-0.019, 0.468], [-0.021, 0.458], [-0.035, 0.444], [-0.044, 0.4], [-0.048, 0.32], [-0.046, 0.24], [-0.039, 0.12], [-0.032, 0.02]], 0.0058, 0.0014, edge); // 開鋒的刃口（亮）
  B(0.0049, 0.0035, 0.03, mt.steel, 0, 0.05, -0.012); // 刀根的凹口
  // 護手、握柄（木頭格紋握片＋中間的鋼芯）、鉚釘、尾端
  B(0.022, 0.009, 0.062, mt.blued, 0, -0.006, -0.012, g, 0.003);
  B(0.006, 0.134, 0.032, mt.blued, 0, -0.072, -0.012, g, 0.0015);
  for (const s of [-1, 1]) { const sc = B(0.0085, 0.13, 0.034, mt.woodC, s * 0.0068, -0.073, -0.012, g, 0.004); sc.scale.set(1, 1, 1); for (const y of [-0.03, -0.072, -0.114]) M(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0025, 14), mt.brass, s * 0.0112, y, -0.012).rotation.z = Math.PI / 2; }
  for (let i = 0; i < 4; i++) { const f = M(new THREE.SphereGeometry(0.0045, 10, 6), mt.woodC, 0, -0.035 - i * 0.025, -0.0285); f.scale.set(3.6, 1.2, 1); } // 指槽
  B(0.02, 0.016, 0.04, mt.blued, 0, -0.143, -0.01, g, 0.005); { const lp = ring(0, -0.147, 0.006, 0.0055, 0.0018, mt.steel); lp.rotation.y = Math.PI / 2; } // 尾端、掛繩孔
  info.muzzle = null; info.sightY = 0; info.hip = [0.17, -0.24, -0.4];
  return info;
};

/* ================= 握法（武器座標） =================
   手槍類共用手槍的握法、長槍共用衝鋒槍的右手；左手托在各自的護木／槍管下面（K＝中指根、thumb＝拇指尖） */
const GR = FPV.GRIPS, cp = o => JSON.parse(JSON.stringify(o));
const sup = (hw, yb, yt, z, round) => ({ K: [hw, yb - (round ? 0.012 : 0.009), z], z: [1, 0.15, -0.2], x: [0, 0, 1], thumb: [-(hw + 0.004), yt - (round ? 0.002 : 0.013), z - 0.04] });
for (const id of ['mpistol', 'revolver', 'hpistol', 'micro']) GR[id] = cp(GR.pistol);
GR.pdw = { R: cp(GR.smg.R), L: sup(0.021, 0.009, 0.051, -0.19) };
GR.dbarrel = { R: cp(GR.shotgun.R), L: sup(0.02, -0.0035, 0.0225, -0.2, true) };
GR.ashotgun = { R: cp(GR.smg.R), L: sup(0.025, 0.006, 0.054, -0.27) };
GR.rifle = { R: cp(GR.smg.R), L: sup(0.023, 0.009, 0.055, -0.25) };
GR.sniper = { R: cp(GR.smg.R), L: sup(0.023, -0.016, 0.024, -0.3) };
GR.lmg = { R: cp(GR.smg.R), L: sup(0.025, -0.012, 0.028, -0.25) };
GR.rpg = { R: cp(GR.smg.R), L: { K: [-0.0275, -0.022, -0.193], z: [-0.02, 0.3, -0.95], x: [0, -0.96, 0.25], thumb: [0.024, 0.006, -0.19] } }; // 左手握前握把（掌心朝右，從左邊包住）
GR.gl = { R: cp(GR.smg.R), L: sup(0.026, 0.063, 0.115, -0.31, true) };
GR.machete = { R: { K: [0.025, -0.06, -0.004], z: [0, 0, -1], x: [0, -1, 0], thumb: [-0.012, -0.014, -0.034] } }; // 單手握刀柄
G.gunsLoaded = true;
})();
