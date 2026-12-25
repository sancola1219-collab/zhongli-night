'use strict';
/* 背包與身上的武器（gear.js）
   主角背後一個戰術背包：背板照這個人背部的形狀做（量骨架上的身體網格，連跑步時手臂、屁股會擺到哪裡都一起量），
   肩帶、胸扣、腰帶是「蒙皮」在同一副骨架上（照最近的身體頂點綁骨頭，跟著肩膀、胸口一起動，不會穿進身體）。
   身上每一把沒拿在手上的武器都看得到：長槍、火箭筒、球棒、刀用織帶綁在背包外面（照實際形狀一層層疊，不會互相穿插），手槍插在腰帶的槍套裡。
   拿出來的那把從身上消失（槍套空著），收起來回到原位。路上拿武器的 NPC（警察、幫派、黑市老K）也一樣：沒拿出來的槍插在腰間、長槍斜背在背上。
   第一人稱、狙擊鏡、開車時整個人藏起來（背包武器也一起）；躺、坐在地上、坐椅子、倒地時背包放在旁邊。
   座標：T＝上背骨頭（Bip01_Spine2）、P＝骨盆骨頭（Bip01_Pelvis），都轉成「站好時跟人同方向」：+x 左、+y 上、+z 前，公尺。 */
(function () {
const PP = G.people, FPV = G.fpv; if (!PP || !FPV || !FPV.gunModel) return;
if (G.gear && G.gear.dispose) G.gear.dispose(); // 開發時重新載入：先把舊的拿掉
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, M4 = THREE.Matrix4;
const GR = G.gear = { on: true, M: {}, rigs: new Set() };
const PL = () => G.player;
const lite = () => !!(G.touch && G.touch.on);

/* ---------- 材質 ---------- */
let MAT = null;
function weaveTex() { // 尼龍布（Cordura）的織紋：細的經緯線＋1 公分的防撕格（法線貼圖，一張 4 公分）
  const N = 256, H = new Float32Array(N * N), c = document.createElement('canvas'); c.width = c.height = N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = x % 8, cy = y % 8, warp = ((x >> 3) + (y >> 3)) & 1; // 兩上兩下的籃織
    const tx = Math.sin(Math.PI * (cx + 0.5) / 8), ty = Math.sin(Math.PI * (cy + 0.5) / 8);
    let h = warp ? tx * 0.8 + ty * 0.2 : ty * 0.8 + tx * 0.2;
    if (x % 32 < 2 || y % 32 < 2) h += 0.35; // 防撕格（5 公釐一格，很淡）
    H[y * N + x] = h + (Math.sin(x * 0.37 + y * 0.11) * Math.sin(y * 0.29 - x * 0.07)) * 0.08;
  }
  const x = c.getContext('2d'), im = x.createImageData(N, N), d = im.data, s = 2.2;
  for (let y = 0; y < N; y++) for (let x2 = 0; x2 < N; x2++) {
    const hx = H[y * N + (x2 + 1) % N] - H[y * N + (x2 + N - 1) % N], hy = H[((y + 1) % N) * N + x2] - H[((y + N - 1) % N) * N + x2];
    let nx = -hx * s, ny = hy * s, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (y * N + x2) * 4; d[k] = (nx * 0.5 + 0.5) * 255; d[k + 1] = (ny * 0.5 + 0.5) * 255; d[k + 2] = (nz * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
function mats() {
  if (MAT) return MAT;
  const base = G.mat.pbr, fab = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, normalMap: weaveTex(), normalScale: new THREE.Vector2(0.42, 0.42) });
  fab.onBeforeCompile = function (s, r) { base.onBeforeCompile.call(this, s, r); if (!G.blades || !G.blades.NT) return; s.uniforms.uNt = G.blades.NT; s.fragmentShader = 'uniform float uNt;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rm = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0); totalEmissiveRadiance += vec3(0.16, 0.22, 0.36) * (rm * rm * rm * uNt); }'); }; fab.customProgramCacheKey = () => 'gearRim'; /* 晚上輪廓有一圈淡月光 */ // 頂點自帶粗糙度／金屬度（跟車子、警察裝備同一套）
  MAT = { fab, hard: base, gun: base };
  return MAT;
}

/* ---------- 武器模型：第一人稱那把槍（幾十到上百個零件）烘成一個網格（頂點色＋粗糙度金屬度），身上掛十幾把也只是十幾次繪製 ---------- */
const BAKE = {}, TAVG = new Map();
function avgTex(t) {
  if (!t || !t.image) return [1, 1, 1]; if (TAVG.has(t)) return TAVG.get(t);
  let r = [1, 1, 1];
  try { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(t.image, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let a = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { a += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; r = [srgb2lin(a / n / 255), srgb2lin(g / n / 255), srgb2lin(b / n / 255)]; } catch (e) { /* 讀不到就用白色 */ }
  TAVG.set(t, r); return r;
}
function matInfo(m) {
  const c = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
  if (m.map) { const a = avgTex(m.map); c[0] *= a[0]; c[1] *= a[1]; c[2] *= a[2]; }
  let pb = m.isMeshStandardMaterial ? [Math.max(0.05, m.roughness), m.metalness, 0] : m.isMeshBasicMaterial ? [0.6, 0, 0] : [0.85, 0, 0];
  if (m.transparent && m.opacity < 0.9) { c[0] *= 0.35; c[1] *= 0.4; c[2] *= 0.5; pb = [0.08, 0.6, 0]; } // 瞄準鏡的鏡片
  return { c, pb };
}
/* 每種武器的「前方」（槍口、刀尖）和「上方」在模型座標裡的方向；側面＝前×上 */
const WAX = { bat: { f: [0, 1, 0], u: [0, 0, 1] }, machete: { f: [0, 1, 0], u: [0, 0, 1] }, knife: { f: [0, 1, 0], u: [1, 0, 0] } };
const GUNAX = { f: [0, 0, -1], u: [0, 1, 0] };
function bake(id) {
  if (BAKE[id]) return BAKE[id];
  const info = FPV.gunModel(id), g = info.g; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1); g.updateMatrixWorld(true);
  const skip = new Set(); if (info.flash) info.flash.traverse(o => skip.add(o));
  const pos = [], nor = [], col = [], pbr = [], idx = [], v = new V3(), n = new V3(), nm = new THREE.Matrix3();
  g.traverse(o => {
    if (!o.isMesh || skip.has(o)) return; for (let q = o; q; q = q.parent) if (!q.visible) return;
    const m0 = o.material, ms = [].concat(m0); if (ms[0].blending === THREE.AdditiveBlending) return;
    const geo = o.geometry, pa = geo.attributes.position; if (!pa) return; let na = geo.attributes.normal; if (!na) { geo.computeVertexNormals(); na = geo.attributes.normal; }
    const ci = ms.map(matInfo), vm = new Uint8Array(pa.count), ix = geo.index ? geo.index.array : null;
    if (Array.isArray(m0) && geo.groups.length) for (const gr of geo.groups) for (let k = gr.start; k < gr.start + gr.count; k++) vm[ix ? ix[k] : k] = gr.materialIndex;
    nm.getNormalMatrix(o.matrixWorld); const b0 = pos.length / 3, flip = o.matrixWorld.determinant() < 0;
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); const c = ci[vm[i]] || ci[0]; col.push(c.c[0], c.c[1], c.c[2]); pbr.push(c.pb[0], c.pb[1], c.pb[2]); }
    const nT = ix ? ix.length : pa.count; for (let k = 0; k + 2 < nT; k += 3) { const a = ix ? ix[k] : k, b = ix ? ix[k + 1] : k + 1, c = ix ? ix[k + 2] : k + 2; if (flip) idx.push(b0 + a, b0 + c, b0 + b); else idx.push(b0 + a, b0 + b, b0 + c); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('pbr', new THREE.Float32BufferAttribute(pbr, 3)); geo.setIndex(idx);
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const ax = WAX[id] || GUNAX, f = new V3(...ax.f), u = new V3(...ax.u), s = new V3().crossVectors(f, u);
  const bb = geo.boundingBox, P = geo.attributes.position.array; let fmin = 1e9, fmax = -1e9; for (let i = 0; i < P.length; i += 3) { const d = P[i] * f.x + P[i + 1] * f.y + P[i + 2] * f.z; if (d < fmin) fmin = d; if (d > fmax) fmax = d; }
  return (BAKE[id] = { id, geo, f, u, s, bb, fmin, fmax, len: fmax - fmin, nv: pos.length / 3 });
}
GR.bake = bake;

/* ---------- 量身體：骨頭在站好時的位置方向、背部表面、跑步時手臂和屁股會擺到哪裡 ---------- */
const CAT = n => /UpperArm|Forearm|Hand|Finger/.test(n) ? 1 : /Thigh|Calf|Foot|Toe/.test(n) ? 2 : /Head|Neck|Masseter|Caninus|lip|Eye|Jaw|Brow|Lid|Nose|Teeth|Tongue/i.test(n) ? 3 : 0;
const ENV = { X0: -0.4, Y0: -0.95, C: 0.02, NX: 41, NY: 76 };
const VX = { X0: -0.42, Y0: -1.0, Z0: -0.42, C: 0.02, NX: 42, NY: 78, NZ: 42 }; // 3D 格子（T、P 兩套）：每格記錄哪幾類身體曾經到過（位元） // T 座標的格子（2 公分一格）：每格記錄身體最往後的 z（四類：身體、手臂、腿、頭）
const JOINTS = ['Bip01_Spine2', 'Bip01_Spine1', 'Bip01_Spine', 'Bip01_Pelvis', 'Bip01_Neck', 'Bip01_Head', 'Bip01_L_UpperArm', 'Bip01_R_UpperArm', 'Bip01_L_Thigh', 'Bip01_R_Thigh'];
function* measureGen(av, full) {
  const cl = THREE.SkeletonUtils.clone(av.fbx), root = new THREE.Group(); cl.scale.setScalar(av.sc); cl.rotation.y = av.flip ? Math.PI : 0; root.add(cl);
  const mx = new THREE.AnimationMixer(cl), meshes = []; cl.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  let body = meshes[0]; for (const m of meshes) if (m.geometry.attributes.position.count > body.geometry.attributes.position.count) body = m;
  const bi = meshes.indexOf(body), sk = body.skeleton, bones = sk.bones, nb = bones.length, geo = body.geometry, pa = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, nv = pa.count;
  const bcat = bones.map(b => CAT(b.name)), step = Math.max(1, Math.floor(nv / (full ? 9000 : 5000)));
  const sel = []; for (let i = 0; i < nv; i += step) sel.push(i);
  const NS = sel.length, SI = new Uint16Array(NS * 4), SW = new Float32Array(NS * 4), BP = new Float32Array(NS * 3), cat = new Uint8Array(NS), v = new V3(), bm = body.bindMatrix;
  for (let k = 0; k < NS; k++) { const i = sel[k]; v.fromBufferAttribute(pa, i).applyMatrix4(bm); BP[k * 3] = v.x; BP[k * 3 + 1] = v.y; BP[k * 3 + 2] = v.z;
    const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)]; let best = 0; for (let q = 0; q < 4; q++) { SI[k * 4 + q] = is[q]; SW[k * 4 + q] = ws[q]; if (ws[q] > ws[best]) best = q; } cat[k] = bcat[is[best]] || 0; }
  const MB = new Float32Array(nb * 16), tmp = new M4();
  const poseMats = () => { root.updateMatrixWorld(true); for (let b = 0; b < nb; b++) { tmp.multiplyMatrices(bones[b].matrixWorld, sk.boneInverses[b]); MB.set(tmp.elements, b * 16); } };
  const skin = (k, out, o) => { const x = BP[k * 3], y = BP[k * 3 + 1], z = BP[k * 3 + 2]; let X = 0, Y = 0, Z = 0;
    for (let q = 0; q < 4; q++) { const w = SW[k * 4 + q]; if (!w) continue; const e = SI[k * 4 + q] * 16; X += w * (MB[e] * x + MB[e + 4] * y + MB[e + 8] * z + MB[e + 12]); Y += w * (MB[e + 1] * x + MB[e + 5] * y + MB[e + 9] * z + MB[e + 13]); Z += w * (MB[e + 2] * x + MB[e + 6] * y + MB[e + 10] * z + MB[e + 14]); }
    out[o] = X; out[o + 1] = Y; out[o + 2] = Z; };
  // 站好（idle 第一格）：骨頭參考、每個頂點的位置
  mx.clipAction(PP.clips.idle).play(); mx.setTime(0.01); poseMats();
  const J = {}, refQ = {}, BN = {}; for (let b = 0; b < nb; b++) BN[bones[b].name] = b;
  const ws = new V3();
  for (const b of bones) { const p = b.getWorldPosition(new V3()), q = b.getWorldQuaternion(new Q4()); b.getWorldScale(ws); J[b.name] = { p, q, s: ws.x }; }
  const IP = new Float32Array(NS * 3); for (let k = 0; k < NS; k++) skin(k, IP, k * 3);
  const MBidle = MB.slice();
  // 全部頂點（不抽樣）站好時的位置（T 座標）：做肩帶、腰帶時找最近的身體頂點、算身體表面
  const NV = nv, FP = new Float32Array(NV * 3), FC = new Uint8Array(NV), FSI = new Uint16Array(NV * 4), FSW = new Float32Array(NV * 4), s2p0 = J.Bip01_Spine2.p;
  for (let i = 0; i < NV; i++) { if (i % 4000 === 3999) yield; const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); v.set(x, y, z).applyMatrix4(bm); let X = 0, Y = 0, Z = 0, best = 0, bw = -1;
    const is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], wq = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    for (let q = 0; q < 4; q++) { const w = wq[q]; FSI[i * 4 + q] = is[q]; FSW[i * 4 + q] = w; if (w > bw) { bw = w; best = is[q]; } if (!w) continue; const e = is[q] * 16; X += w * (MB[e] * v.x + MB[e + 4] * v.y + MB[e + 8] * v.z + MB[e + 12]); Y += w * (MB[e + 1] * v.x + MB[e + 5] * v.y + MB[e + 9] * v.z + MB[e + 13]); Z += w * (MB[e + 2] * v.x + MB[e + 6] * v.y + MB[e + 10] * v.z + MB[e + 14]); }
    FP[i * 3] = X - s2p0.x; FP[i * 3 + 1] = Y - s2p0.y; FP[i * 3 + 2] = Z - s2p0.z; FC[i] = bcat[best] || 0; }
  yield;
  const s2 = J.Bip01_Spine2, pel = J.Bip01_Pelvis;
  const env = [0, 1, 2, 3].map(() => new Float32Array(ENV.NX * ENV.NY).fill(9)), Wp = new Float32Array(3), qT = new Q4(), pT = new V3(), refT = s2.q.clone(), qP = new Q4(), pP = new V3(), refP = pel.q.clone();
  const VT = new Uint8Array(VX.NX * VX.NY * VX.NZ), VP = new Uint8Array(VX.NX * VX.NY * VX.NZ), vv = new V3();
  const vox = (G2, x, y, z, bit) => { const a = Math.floor((x - VX.X0) / VX.C), b = Math.floor((y - VX.Y0) / VX.C), c = Math.floor((z - VX.Z0) / VX.C); if (a < 0 || b < 0 || c < 0 || a >= VX.NX || b >= VX.NY || c >= VX.NZ) return; G2[(b * VX.NZ + c) * VX.NX + a] |= bit; };
  const TP = [];
  const sample = wt => { // 這一格姿勢：每個頂點換到 T 座標，記進格子
    const b = bones[BN.Bip01_Spine2]; b.getWorldPosition(pT); b.getWorldQuaternion(qT).multiply(refT.clone().invert()).invert(); const bp = bones[BN.Bip01_Pelvis]; bp.getWorldPosition(pP); bp.getWorldQuaternion(qP).multiply(refP.clone().invert()).invert(); { const q = qP.clone().multiply(qT.clone().invert()); TP.push({ q, p: pT.clone().sub(pP).applyQuaternion(qP), w: wt || 1 }); } // T → P
    const e = qT, ix = e.x, iy = e.y, iz = e.z, iw = e.w;
    for (let k = 0; k < NS; k++) { skin(k, Wp, 0); const x = Wp[0] - pT.x, y = Wp[1] - pT.y, z = Wp[2] - pT.z;
      const tx = iw * x + iy * z - iz * y, ty = iw * y + iz * x - ix * z, tz = iw * z + ix * y - iy * x, tw = -ix * x - iy * y - iz * z; // 四元數旋轉
      const rx = tx * iw + tw * -ix + ty * -iz - tz * -iy, ry = ty * iw + tw * -iy + tz * -ix - tx * -iz, rz = tz * iw + tw * -iz + tx * -iy - ty * -ix;
      const gx = Math.round((rx - ENV.X0) / ENV.C), gy = Math.round((ry - ENV.Y0) / ENV.C); const bit = 1 << cat[k]; vox(VT, rx, ry, rz, bit); vv.set(Wp[0] - pP.x, Wp[1] - pP.y, Wp[2] - pP.z).applyQuaternion(qP); vox(VP, vv.x, vv.y, vv.z, bit); if (gx < 0 || gy < 0 || gx >= ENV.NX || gy >= ENV.NY) continue;
      const E = env[cat[k]], c = gy * ENV.NX + gx; if (rz < E[c]) E[c] = rz; }
  };
  sample(); yield;
  if (full) {
    const clips = [[av.female ? 'walkF' : 'walk', 6], ['run', 6], ['run2', 6], ['crouch', 3], ['idle2', 3]];
    for (const [ck, n] of clips) { const clip = PP.clips[ck]; if (!clip) continue; mx.stopAllAction(); const a = mx.clipAction(clip); a.reset(); a.play();
      for (let f = 0; f < n; f++) { mx.setTime(0.001 + f / n * clip.duration * 0.999); poseMats(); sample(/run|crouch/.test(ck) ? 0.45 : 1); yield; } }
  }
  mx.stopAllAction(); mx.uncacheRoot(cl);
  // 換成 T 座標（站好時）：關節
  const T = p => new V3(p.x - s2.p.x, p.y - s2.p.y, p.z - s2.p.z), jT = {}; for (const n of JOINTS) if (J[n]) jT[n] = T(J[n].p);
  const M = { key: av.name, av, full, J, BN, jT, env, VT, VP, NV, FP, FC, FSI, FSW, bcat, NS, IP, SI, SW, cat, MBidle, bindMatrix: body.bindMatrix.clone(), bodyIndex: bi, nb, TP, s2p: s2.p.clone(), pelP: pel.p.clone() };
  M.shY = (jT.Bip01_L_UpperArm.y + jT.Bip01_R_UpperArm.y) / 2; M.pelY = jT.Bip01_Pelvis.y; M.headY = jT.Bip01_Head.y; M.neckY = jT.Bip01_Neck.y;
  return M;
}
GR.measure = function (av, full) { const gen = getM(av, full); let r; while (!(r = gen.next()).done); return r.value; }; // 測試用：一次量完
/* 在格子裡查：(x,y) 附近 r 格內某幾類身體最往後的 z */
function envAt(M, cats, x, y, r) {
  const gx = Math.round((x - ENV.X0) / ENV.C), gy = Math.round((y - ENV.Y0) / ENV.C); let m = 9; r = r === undefined ? 1 : r;
  for (let dy = -r; dy <= r; dy++) { const yy = gy + dy; if (yy < 0 || yy >= ENV.NY) continue; for (let dx = -r; dx <= r; dx++) { const xx = gx + dx; if (xx < 0 || xx >= ENV.NX) continue; for (const c of cats) { const z = M.env[c][yy * ENV.NX + xx]; if (z < m) m = z; } } }
  return m;
}
GR.envAt = envAt;

/* ---------- 小工具：把一條路徑掃成帶子（織帶、肩帶）---------- */
/* path：點的陣列（V3）；nrm(i)：第 i 點往外的方向；w 寬、t 厚、r 圓角；cb(i,j) 顏色 */
function sweepBand(b, path, nrms, w, t, color, tile, o) {
  o = o || {}; const n = path.length, rows = [], uvs = [], prof = [];
  const NP = o.sq ? (lite() ? 12 : 20) : o.round ? 10 : lite() ? 4 : 8, ex = o.sq ? 2 / o.sq : 1, pw2 = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
  // 斷面（寬 w、厚 t，兩邊圓的）：沿著寬度方向 s∈[-1,1]，背面在 0、正面在 t
  for (let k = 0; k <= NP; k++) { const a = k / NP * Math.PI * 2; prof.push([pw2(Math.cos(a), ex) * 0.5 * w, (pw2(Math.sin(a), ex) * 0.5 + 0.5) * t]); }
  let L = 0; const T = new V3(), B = new V3(), N = new V3();
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(n - 1, i + 1)]; T.subVectors(c, a).normalize(); N.copy(nrms[i]); N.sub(T.clone().multiplyScalar(N.dot(T))).normalize(); B.crossVectors(T, N).normalize();
    if (i) L += path[i].distanceTo(path[i - 1]);
    const r = []; for (const q of prof) { const ss = Math.sign(q[0]) * Math.pow(Math.abs(q[0]) / (0.5 * w), 6) * 0.5 * w, xx = Math.abs(q[0]) > 0.5 * w * 0.98 ? q[0] : q[0]; r.push([path[i].x + B.x * xx + N.x * q[1], path[i].y + B.y * xx + N.y * q[1], path[i].z + B.z * xx + N.z * q[1]]); }
    rows.push(r); uvs.push(L);
  }
  b.surf(rows, { color, wrap: true, flip: !!o.flip, uv: (i, j) => [j / NP * (w + t) * 2 / tile, uvs[i] / tile] });
}
GR._sweep = sweepBand;

/* ---------- 背包：照背部形狀做的背板、圓角的包身、圓頂、底部補強布、前面的小口袋、拉鍊、織帶（MOLLE）、側邊壓縮帶、側袋、提把、布章 ---------- */
const PACKC = [0x4b5338, 0x26272a, 0x7d6a4f, 0x2d3547, 0x3d4a3c, 0x56595c]; // 橄欖綠、黑、狼棕、深藍、遊騎兵綠、狼灰
const sm = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function packParams(M) {
  const yt = M.shY + 0.03, yb = M.pelY + 0.095, H = yt - yb;
  const hw = y => U.lerp(0.132, 0.118, Math.pow(U.clamp((y - yb) / H, 0, 1), 1.4));
  const D = y => { const t = U.clamp((y - yb) / H, 0, 1); return 0.128 + 0.05 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.05)), 0.7) - 0.012 * t; };
  // 背板：每一列取「這一列寬度內身體最往後的地方（跑步時也算）」再留 1.2 公分；頭的部分多留 3 公分（抬頭時後腦勺往後）
  const NR = Math.ceil(H / 0.02) + 1, req = new Float32Array(NR);
  for (let i = 0; i < NR; i++) { const y = yb + i * 0.02, w = hw(y) + 0.01; let m = 9;
    for (let x = -w; x <= w + 1e-6; x += 0.02) { m = Math.min(m, envAt(M, [0, 2], x, y, 1), envAt(M, [3], x, y, 1) - (y > M.neckY - 0.06 ? 0.015 : 0.006)); }
    req[i] = m < 9 ? m + 0.002 : NaN; /* 背墊是軟的：貼著衣服，不留縫 */ }
  for (let i = 0; i < NR; i++) if (isNaN(req[i])) { let a = i, b = i; while (a > 0 && isNaN(req[a])) a--; while (b < NR - 1 && isNaN(req[b])) b++; req[i] = Math.min(isNaN(req[a]) ? 9 : req[a], isNaN(req[b]) ? 9 : req[b]); if (req[i] > 1) req[i] = -0.12; }
  const zfr = new Float32Array(NR); for (let i = 0; i < NR; i++) { let m = 9; for (let k = -2; k <= 2; k++) { const q = U.clamp(i + k, 0, NR - 1); m = Math.min(m, req[q]); } zfr[i] = m; } // 保守地抹平
  const zf = y => { const f = U.clamp((y - yb) / 0.02, 0, NR - 1), i = Math.floor(f), k = Math.min(NR - 1, i + 1), t = f - i; return zfr[i] * (1 - t) + zfr[k] * t; };
  return { yt, yb, H, hw, D, zf, Rb: 0.035, Rt: 0.055, rf: 0.022, rb: 0.05, bul: 0.012 };
}
/* 斷面：圓角長方形（前面＝靠背那面，後面＝外面，外面中間微微鼓起）。dl＝往內縮（做圓底、圓頂用）。固定點數，每列的角落對得齊 */
const SEG = [4, 4, 6, 5, 6]; // 前面直線、前角、側面、後角、後面直線（半邊）
const NL = 2 * SEG.reduce((a, b) => a + b, 0); // 一圈 50 點
function loopPts(pp, y, dl) {
  const hw = pp.hw(y), zf = pp.zf(y), D = pp.D(y), x1 = Math.max(0.004, hw - dl), zF = zf - dl, zB = zf - D + dl, rF = Math.max(0.002, Math.min(pp.rf - dl * 0.5, x1 - 0.001)), rB = Math.max(0.002, Math.min(pp.rb - dl * 0.5, x1 - 0.001, (zF - zB) / 2 - rF * 0.5));
  const half = [], bul = pp.bul * (1 - dl / 0.06);
  for (let i = 0; i < SEG[0]; i++) { const x = (x1 - rF) * i / SEG[0]; half.push([x, zF]); }
  for (let i = 0; i < SEG[1]; i++) { const a = Math.PI / 2 * (1 - i / SEG[1]); half.push([x1 - rF + Math.cos(a) * rF, zF - rF + Math.sin(a) * rF]); }
  for (let i = 0; i < SEG[2]; i++) { const z = (zF - rF) + ((zB + rB) - (zF - rF)) * i / SEG[2]; half.push([x1, z]); }
  for (let i = 0; i < SEG[3]; i++) { const a = -Math.PI / 2 * i / SEG[3]; half.push([x1 - rB + Math.cos(a) * rB, zB + rB + Math.sin(a) * rB]); }
  for (let i = 0; i < SEG[4]; i++) { const x = (x1 - rB) * (1 - i / SEG[4]), t = x / Math.max(1e-4, x1); half.push([x, zB - bul * (1 - t * t)]); }
  // 左半（前中心 → 後中心前一點）＋後中心＋右半（鏡射，後 → 前）＋回到前中心（surf 的 wrap 要頭尾同一點）
  const fin = []; for (const p of half) fin.push([p[0], y, p[1]]); fin.push([0, y, zB - bul]);
  for (let i = half.length - 1; i >= 1; i--) fin.push([-half[i][0], y, half[i][1]]); fin.push([0, y, zF]);
  return fin;
}
function packRows(pp) { // 由下往上每一列（底部圓角 → 直的包身 → 圓頂）
  const rows = [], meta = [];
  const dmax = y => Math.min(pp.hw(y), pp.D(y) / 2) - 0.004;
  const yb = pp.yb, yt = pp.yt, Rb = pp.Rb, Rt = pp.Rt;
  for (const f of [1, 0.6]) { const y = yb; rows.push(loopPts(pp, y, U.lerp(Rb, dmax(y), f))); meta.push({ y, cap: 1 }); }
  for (let k = 0; k <= 5; k++) { const t = k / 5 * Math.PI / 2, y = yb + Rb * (1 - Math.cos(t)); rows.push(loopPts(pp, y, Rb * (1 - Math.sin(t)))); meta.push({ y, cap: k < 3 ? 1 : 0 }); }
  const y0 = yb + Rb, y1 = yt - Rt, nW = Math.max(3, Math.round((y1 - y0) / 0.025));
  for (let k = 1; k < nW; k++) { const y = y0 + (y1 - y0) * k / nW; rows.push(loopPts(pp, y, 0)); meta.push({ y, cap: 0 }); }
  for (let k = 0; k <= 7; k++) { const t = Math.PI / 2 * (1 - k / 7), y = yt - Rt * (1 - Math.cos(t)); rows.push(loopPts(pp, y, Rt * (1 - Math.sin(t)))); meta.push({ y, cap: 2 }); }
  for (const f of [0.5, 1]) { rows.push(loopPts(pp, yt, U.lerp(Rt, dmax(yt), f))); meta.push({ y: yt, cap: 2 }); }
  return { rows, meta };
}
/* 背包外面（後面）的表面 z：在包身範圍內，給疊武器、放口袋用 */
function outerZ(pp, x, y) { const hw = pp.hw(y), x1 = hw, rB = pp.rb, zB = pp.zf(y) - pp.D(y); if (Math.abs(x) > x1 - rB) { const dx = Math.abs(x) - (x1 - rB), a = Math.asin(U.clamp(dx / rB, 0, 1)); return zB + rB - Math.cos(a) * rB; } const t = x / x1; return zB - pp.bul * (1 - t * t); }
function buildPack(M, colHex) {
  const pp = packParams(M), { rows, meta } = packRows(pp), fab = new Batch(), hard = new Batch(), TILE = 0.04;
  const C = colHex, Cdk = shade(colHex, 0.62), Cweb = shade(colHex, 0.8), MESH = 0x2a2c2e;
  // 包身
  const per = rows.map(r => { const a = [0]; for (let j = 1; j < r.length; j++) a.push(a[j - 1] + Math.hypot(r[j][0] - r[j - 1][0], r[j][2] - r[j - 1][2])); return a; });
  const vv = [0]; for (let i = 1; i < rows.length; i++) { const a = rows[i][NL / 4 | 0], b = rows[i - 1][NL / 4 | 0]; vv.push(vv[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
  const frontJ = j => { const L = SEG[0] + SEG[1]; return j < L || j > NL - L; }; // 靠背那面（透氣網布）
  fab.pbr(0.92, 0, 0);
  fab.surf(rows, { wrap: true, flip: true, color: (i, j) => frontJ(j) && meta[i].cap === 0 ? MESH : meta[i].cap === 1 || meta[i].y < pp.yb + 0.05 ? Cdk : C, uv: (i, j) => [per[i][j] / TILE, vv[i] / TILE] });
  const pk = { pp, rows, meta };
  // 前面（外面）的小口袋：鼓起來的布、四周滾邊、上緣拉鍊
  const pw = pp.hw(pp.yb + 0.1) - pp.rb - 0.005, ya = pp.yb + 0.03, yb2 = pp.yb + 0.03 + Math.min(0.16, pp.H * 0.36), NI = 9, NJ = 12, pr = [];
  const bump = (x, y) => 0.024 * Math.pow(sm(0, 0.025, pw - Math.abs(x)), 0.8) * sm(0, 0.02, y - ya) * sm(0, 0.03, yb2 - y) + 0.0015;
  for (let i = 0; i <= NI; i++) { const y = ya + (yb2 - ya) * i / NI, r = []; for (let j = 0; j <= NJ; j++) { const x = -pw + 2 * pw * j / NJ; r.push([x, y, outerZ(pp, x, y) - bump(x, y)]); } pr.push(r); }
  fab.surf(pr, { color: C, uv: (i, j) => [(-pw + 2 * pw * j / NJ) / TILE, (ya + (yb2 - ya) * i / NI) / TILE] });
  const edge = []; for (let k = 0; k <= 40; k++) { const u = k / 40, per2 = 2 * (2 * pw + (yb2 - ya)); let d = u * per2, x, y; if (d < 2 * pw) { x = -pw + d; y = ya; } else if ((d -= 2 * pw) < yb2 - ya) { x = pw; y = ya + d; } else if ((d -= yb2 - ya) < 2 * pw) { x = pw - d; y = yb2; } else { d -= 2 * pw; x = -pw; y = yb2 - d; } edge.push([x, y, outerZ(pp, x, y) - 0.002]); }
  for (let k = 0; k < edge.length - 1; k++) fab.tube(edge[k], edge[k + 1], 0.0032, 0.0032, 5, { color: Cdk, round: false });
  zipper(fab, hard, Array.from({ length: 21 }, (_, k) => { const x = -pw + 0.02 + (2 * pw - 0.04) * k / 20, y = yb2 - 0.022; return new V3(x, y, outerZ(pp, x, y) - bump(x, y) - 0.0015); }), () => new V3(0, 0, -1), Cdk, [k => k === 4]);
  // MOLLE 織帶：口袋上面三排，每 3.8 公分一道車縫（bartack）
  const mx1 = pp.hw(yb2 + 0.05) - pp.rb + 0.005;
  for (let r = 0; r < 3; r++) { const y = yb2 + 0.036 + r * 0.038; if (y + 0.0125 > pp.yt - pp.Rt) break; const band = []; for (let i = 0; i <= 1; i++) { const yy = y + (i - 0.5) * 0.025, rr = []; for (let j = 0; j <= 14; j++) { const x = -mx1 + 2 * mx1 * j / 14; rr.push([x, yy, outerZ(pp, x, yy) - 0.0022]); } band.push(rr); }
    fab.pbr(0.85, 0, 0); fab.surf(band, { color: Cweb, uv: (i, j) => [(-mx1 + 2 * mx1 * j / 14) / 0.012, i * 2] });
    for (let x = -mx1 + 0.004; x <= mx1 - 0.002; x += 0.038) fab.box(x, y, outerZ(pp, x, y) - 0.0032, 0.004, 0.024, 0.0016, { color: Cdk }); }
  // 布章（上面）：圓角布、滾邊、繡一座山和太陽
  { const y = Math.min(pp.yt - pp.Rt - 0.03, yb2 + 0.036 + 3 * 0.038 + 0.03), z = outerZ(pp, 0, y) - 0.0025;
    if (y > yb2 + 0.12) { fab.pbr(0.9, 0, 0); fab.box(0, y, z, 0.07, 0.045, 0.0035, { color: shade(colHex, 0.75) }); const bd = []; for (let k = 0; k <= 24; k++) { const a = k / 24 * TAU; bd.push([Math.cos(a) * 0.035 * Math.min(1, 1.25 / Math.max(Math.abs(Math.cos(a)) * 1.25, Math.abs(Math.sin(a)) * 1.95)), y + Math.sin(a) * 0.0225 * Math.min(1, 1.25 / Math.max(Math.abs(Math.cos(a)) * 1.25, Math.abs(Math.sin(a)) * 1.95)), z - 0.0018]); }
      for (let k = 0; k < 24; k++) fab.tube(bd[k], bd[k + 1], 0.0015, 0.0015, 4, { color: 0xc9b98a, round: false });
      const th = 0xd8cfae; fab.tri([-0.022, y - 0.012, z - 0.002], [0.002, y + 0.012, z - 0.002], [0.026, y - 0.012, z - 0.002], [0, 0, -1], [0, 0, -1], [0, 0, -1], Batch.rgb(th)); fab.tri([-0.008, y - 0.012, z - 0.0024], [0.008, y + 0.004, z - 0.0024], [0.022, y - 0.012, z - 0.0024], [0, 0, -1], [0, 0, -1], [0, 0, -1], Batch.rgb(shade(colHex, 0.5)));
      fab.ell(0.017, y + 0.009, z - 0.0022, 0.005, 0.005, 0.0008, { color: 0xe0a04a, w: 10, h: 4 }); } }
  // 主拉鍊：沿著外面兩邊的圓角往上、跨過圓頂
  { const jL = SEG[0] + SEG[1] + SEG[2] + 2, jR = NL - jL, path = [], nrm = [];
    const wallRows = rows.map((r, i) => i).filter(i => meta[i].y > pp.yb + 0.07 && meta[i].cap === 0);
    const capRow = rows.findIndex((r, i) => meta[i].cap === 2 && i > 0 && meta[i - 1].cap === 2) + 2;
    const add = (p, n) => { path.push(new V3(p[0], p[1], p[2]).addScaledVector(n, 0.0025)); nrm.push(n); };
    const nOf = (i, j) => { const r = rows[i], a = r[(j + 1) % NL], b = r[(j + NL - 1) % NL], t = new V3(a[0] - b[0], 0, a[2] - b[2]).normalize(); const n = new V3(t.z, 0, -t.x); if (meta[i].cap === 2) n.y += 0.6; return n.normalize(); };
    for (const i of wallRows) add(rows[i][jL], nOf(i, jL));
    const cr = Math.min(rows.length - 2, Math.max(0, capRow)); for (let j = jL; j <= jR; j++) add(rows[cr][j], new V3(0, 1, 0).add(nOf(cr, j).multiplyScalar(0.3)).normalize());
    for (const i of wallRows.slice().reverse()) add(rows[i][jR], nOf(i, jR));
    zipper(fab, hard, path, k => nrm[k], Cdk, [k => k === Math.round(path.length / 2) - 2, k => k === Math.round(path.length / 2) + 2]);
  }
  // 側邊：壓縮帶（兩條）＋插扣、網布側袋（鬆緊帶口）
  for (const s of [-1, 1]) {
    for (const yy of [pp.yb + 0.2, pp.yb + Math.min(0.36, pp.H - 0.08)]) { const zf = pp.zf(yy), zb = zf - pp.D(yy), x = s * (pp.hw(yy) + 0.0022), band = [];
      for (let i = 0; i <= 1; i++) { const r = []; for (let j = 0; j <= 6; j++) { const z = zf - 0.03 + (zb + 0.03 - (zf - 0.03)) * j / 6; r.push([x, yy + (i - 0.5) * 0.02, z]); } band.push(r); }
      fab.pbr(0.85, 0, 0); fab.surf(band, { color: Cweb, flip: s > 0, uv: (i, j) => [j * 0.5, i] });
      hard.pbr(0.55, 0, 0); hard.box(x + s * 0.003, yy, zb + 0.045, 0.006, 0.028, 0.034, { color: 0x141414 }); hard.box(x + s * 0.006, yy, zb + 0.045, 0.002, 0.02, 0.004, { color: 0x0e0e0e }); }
    const ya2 = pp.yb + 0.012, yc = pp.yb + 0.15, sp = [];
    for (let i = 0; i <= 24; i++) { const y = ya2 + (yc - ya2) * i / 24, r = [], zf = pp.zf(y) - 0.03, zb = pp.zf(y) - pp.D(y) + 0.035; for (let j = 0; j <= 16; j++) { const z = zf + (zb - zf) * j / 16, bul = 0.017 * Math.sin(Math.PI * j / 16) * Math.pow(Math.sin(Math.PI * Math.min(1, (y - ya2) / (yc - ya2) * 0.55 + 0.2)), 0.6); r.push([s * (pp.hw(y) + 0.0015 + bul), y, z]); } sp.push(r); }
    fab.pbr(0.7, 0, 0); fab.surf(sp, { color: (i, j) => ((i + j) & 1) ? 0x1c1e20 : 0x222427, flip: s > 0, uv: (i, j) => [j * 0.6, i * 0.6] });
    const top = sp[sp.length - 1]; for (let j = 0; j < top.length - 1; j++) fab.tube(top[j], top[j + 1], 0.003, 0.003, 5, { color: 0x111111, round: false });
  }
  // 提把：頂上靠背的地方一圈織帶
  { const y = pp.yt, z = pp.zf(y) - 0.04, path = [], nrm = []; for (let k = 0; k <= 10; k++) { const t = k / 10, x = -0.04 + 0.08 * t; path.push(new V3(x, y + 0.004 + Math.sin(Math.PI * t) * 0.03, z)); nrm.push(new V3(-Math.cos(Math.PI * t) * 0.6, Math.sin(Math.PI * t), 0).normalize()); }
    sweepBand(fab, path, nrm, 0.022, 0.003, Cweb, 0.012); }
  pk.fab = fab.geo(); pk.hard = hard.geo();
  return pk;
}
function shade(hex, k) { const r = (hex >> 16 & 255) * k, g = (hex >> 8 & 255) * k, b = (hex & 255) * k; return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b); }
/* 拉鍊：布條＋一顆顆鍊齒（左右交錯）＋拉頭和拉片（stops：哪幾個點放拉頭） */
function zipper(fab, hard, path, nrmFn, tapeC, stops) {
  const n = path.length; if (n < 2) return;
  const nr = []; for (let k = 0; k < n; k++) nr.push(nrmFn(k));
  sweepBand(fab, path.map((p, k) => p.clone().addScaledVector(nr[k], -0.0016)), nr, 0.014, 0.0012, tapeC, 0.012);
  let L = 0; const seg = []; for (let k = 1; k < n; k++) { const d = path[k].distanceTo(path[k - 1]); seg.push(d); L += d; }
  hard.pbr(0.42, 0.65, 0); let side = 1;
  const at = s => { let k = 0, d = s; while (k < seg.length - 1 && d > seg[k]) { d -= seg[k]; k++; } const t = seg[k] ? d / seg[k] : 0; return { p: path[k].clone().lerp(path[k + 1], t), n: nr[k].clone().lerp(nr[k + 1], t).normalize(), t: path[k + 1].clone().sub(path[k]).normalize() }; };
  for (let s = 0.002; s < L - 0.002; s += lite() ? 0.0126 : 0.0042) { const q = at(s), b = new V3().crossVectors(q.t, q.n).normalize(), c = q.p.clone().addScaledVector(b, side * 0.0012).addScaledVector(q.n, 0.0008); side = -side;
    hard.setM(new M4().makeBasis(b, q.n, q.t).setPosition(c)); hard.box(0, 0, 0, 0.0042, 0.0018, 0.0026, { color: 0x2a2b2d }); }
  hard.setM(null);
  for (const f of (stops || [])) for (let k = 0; k < n; k++) if (f(k)) { const q = { p: path[k], n: nr[k], t: path[Math.min(n - 1, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize() }, b = new V3().crossVectors(q.t, q.n).normalize();
    hard.setM(new M4().makeBasis(b, q.n, q.t).setPosition(q.p.clone().addScaledVector(q.n, 0.003))); hard.pbr(0.35, 0.8, 0); hard.box(0, 0, 0, 0.011, 0.005, 0.02, { color: 0x3a3c40 }); hard.box(0, 0.003, 0.003, 0.006, 0.003, 0.012, { color: 0x505357 });
    hard.pbr(0.6, 0, 0); hard.box(0, 0.002, -0.022, 0.009, 0.0022, 0.026, { color: 0x151515 }); hard.tube([0, 0.002, -0.034], [0, -0.004, -0.06], 0.0022, 0.0022, 5, { color: 0x8a6d3b }); hard.setM(null); }
}
GR.mats = mats; GR.buildPack = buildPack; GR.packParams = packParams;

/* ---------- 肩帶、胸扣、下方織帶、腰帶：做在 T 座標，再「蒙皮」到身體那副骨架（每個頂點照附近的身體頂點綁骨頭） ---------- */
function bodyHash(M) { // 3 公分格子：找最近的身體頂點
  if (M.HB) return M.HB; const C = 0.03, map = new Map(), P = M.FP;
  for (let i = 0; i < M.NV; i++) { const k = hk(Math.floor(P[i * 3] / C), Math.floor(P[i * 3 + 1] / C), Math.floor(P[i * 3 + 2] / C)); let a = map.get(k); if (!a) map.set(k, a = []); a.push(i); }
  return (M.HB = { C, map });
}
const hk = (a, b, c) => ((a + 512) * 1024 + (b + 512)) * 1024 + (c + 512);
function nearBody(M, x, y, z, k, skip) { // 最近的 k 個身體頂點（skip：不要哪幾類）
  const H = bodyHash(M), C = H.C, P = M.FP, a = Math.floor(x / C), b = Math.floor(y / C), c = Math.floor(z / C), best = [];
  for (let r = 1; r <= 3 && best.length < k; r++) { best.length = 0;
    for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) for (let l = c - r; l <= c + r; l++) { const arr = H.map.get(hk(i, j, l)); if (!arr) continue;
      for (const q of arr) { if (skip && skip[M.FC[q]]) continue; const d = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2; if (best.length < k) { best.push([q, d]); best.sort((u, v) => u[1] - v[1]); } else if (d < best[k - 1][1]) { best[k - 1] = [q, d]; best.sort((u, v) => u[1] - v[1]); } } } }
  return best;
}
/* T 座標的幾何 → 蒙皮網格的幾何（綁骨頭＋換到骨架的綁定座標）。o.drop：不要綁哪幾類骨頭（手臂、腿）；o.rigid(x,y,z)：0～1，越大越跟上背骨頭硬綁（接背包的地方） */
function skinGeo(geo, M, o) { const g = skinGen(geo, M, o); let r; while (!(r = g.next()).done); return r.value; }
function* skinGen(geo, M, o) {
  o = o || {}; const P = geo.attributes.position, N = geo.attributes.normal, n = P.count, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  const MB = M.MBidle, s2 = M.BN.Bip01_Spine2, fb = o.fallback !== undefined ? o.fallback : s2, drop = o.drop || [0, 1, 1, 0], A = new M4(), L = new Float32Array(16), bmE = M.bindMatrix.elements, v = new V3(), nn = new V3(), m3 = new THREE.Matrix3();
  const up = {}; for (const s of ['L', 'R']) { const c = M.BN['Bip01_' + s + '_Clavicle'], u = M.BN['Bip01_' + s + '_UpperArm']; if (c !== undefined) { up[c] = c; if (u !== undefined) up[u] = c; } } /* 上臂的份算到鎖骨：肩膀抬起來，帶子跟著抬 */
  const seen = new Map(), uid = new Int32Array(n), US = []; /* 同一個位置的頂點只算一次 */
  for (let i = 0; i < n; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ky = Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000); let u = seen.get(ky); if (u === undefined) { u = US.length; seen.set(ky, u); US.push({ x, y, z, w: null, r: o.rigid ? U.clamp(o.rigid(x, y, z), 0, 1) : 0 }); } uid[i] = u; }
  for (let i = 0; i < US.length; i++) { if (i % 200 === 199) yield; const q0 = US[i], acc = q0.w = new Map(); let tw = 0;
    for (const [q, d] of nearBody(M, q0.x, q0.y, q0.z, 10, o.skipNear || [0, 1, 0, 0])) { const iw = 1 / (Math.sqrt(d) + 0.012) ** 2; for (let t = 0; t < 4; t++) { const w = M.FSW[q * 4 + t]; if (!w) continue; let b = M.FSI[q * 4 + t]; if (drop[M.bcat[b] || 0]) { if (up[b] === undefined || o.noClav) continue; b = up[b]; } acc.set(b, (acc.get(b) || 0) + w * iw); tw += w * iw; } }
    if (tw > 0) for (const [b, w] of acc) acc.set(b, w / tw); else acc.set(fb, 1); }
  /* 抹平：每一點和 4.5 公分內的點平均（隔著身體的另一面不會算到） */
  { const C = 0.045, H = new Map(), kk = (a, b, c) => (a + 60) * 1e6 + (b + 60) * 1e3 + c + 60; for (let i = 0; i < US.length; i++) { const u = US[i], k = kk(Math.floor(u.x / C), Math.floor(u.y / C), Math.floor(u.z / C)); let a = H.get(k); if (!a) H.set(k, a = { n: 0, x: 0, y: 0, z: 0, w: new Map() }); a.n++; a.x += u.x; a.y += u.y; a.z += u.z; for (const [b, w] of u.w) a.w.set(b, (a.w.get(b) || 0) + w); }
    for (const a of H.values()) { a.x /= a.n; a.y /= a.n; a.z /= a.n; for (const [b, w] of a.w) a.w.set(b, w / a.n); }
    for (let i = 0; i < US.length; i++) { if (i % 400 === 399) yield; const u = US[i], cx = Math.floor(u.x / C), cy = Math.floor(u.y / C), cz = Math.floor(u.z / C), acc = new Map(); let tw = 0; for (let a = cx - 2; a <= cx + 2; a++) for (let b = cy - 2; b <= cy + 2; b++) for (let c = cz - 2; c <= cz + 2; c++) { const q = H.get(kk(a, b, c)); if (!q) continue; const d2 = (q.x - u.x) ** 2 + (q.y - u.y) ** 2 + (q.z - u.z) ** 2, k = Math.max(0, 1 - d2 / 0.0072) ** 2; if (!k) continue; tw += k; for (const [bb, w] of q.w) acc.set(bb, (acc.get(bb) || 0) + w * k); } if (tw > 0) { for (const [b, w] of acc) acc.set(b, w / tw); u.w2 = acc; } else u.w2 = u.w; }
    for (const u of US) { const m = new Map(); for (const [b, w] of u.w2) m.set(b, w * (1 - u.r)); if (u.r > 0) m.set(s2, (m.get(s2) || 0) + u.r); u.top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4); } }
  for (let i = 0; i < n; i++) {
    if (i % 250 === 249) yield;
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), top = US[uid[i]].top; let sum = 0; for (const t of top) sum += t[1];
    L.fill(0); for (let t = 0; t < 4; t++) { const e = top[t]; SI[i * 4 + t] = e ? e[0] : 0; const w = e ? e[1] / sum : 0; SW[i * 4 + t] = w; if (!w) continue; for (let c = 0; c < 16; c++) L[c] += w * MB[e[0] * 16 + c]; }
    A.fromArray(L).multiply(M.bindMatrix); // 綁定座標 → 角色座標（站好時）
    v.set(x + M.s2p.x, y + M.s2p.y, z + M.s2p.z); nn.fromBufferAttribute(N, i);
    m3.setFromMatrix4(A).transpose(); nn.applyMatrix3(m3).normalize(); A.invert(); v.applyMatrix4(A);
    P.setXYZ(i, v.x, v.y, v.z); N.setXYZ(i, nn.x, nn.y, nn.z);
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo.computeBoundingSphere(); return geo;
}
function liveBody(inst, M) { const a = []; inst.inner.traverse(o => { if (o.isSkinnedMesh) a.push(o); }); return a[M.bodyIndex] || a[0]; }
function skinnedMesh(inst, M, geo, mat) { const body = liveBody(inst, M); if (!body) return null; const sm = new THREE.SkinnedMesh(geo, mat); sm.bind(body.skeleton, body.bindMatrix); sm.frustumCulled = false; sm.name = 'gear:skin'; body.parent.add(sm); sm.position.copy(body.position); sm.quaternion.copy(body.quaternion); sm.scale.copy(body.scale); return sm; }
GR.skinGeo = skinGeo; GR.skinnedMesh = skinnedMesh;

/* 在一片「切片」裡，從中心點往各角度看身體最外面在哪（肩帶繞過肩膀、織帶繞過身體側面用） */
function polarProfile(M, test, cy, cz, th0, th1, dth, axisH) {
  const n = Math.round((th1 - th0) / dth) + 1, R = new Float32Array(n), P = M.FP;
  if (!axisH) { const Q = []; for (let i = 0; i < M.NV; i++) { if (M.FC[i] === 1) continue; const a = P[i * 3 + 1] - cy, b = P[i * 3 + 2] - cz; if (!test(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], Math.atan2(b, a))) continue; Q.push([a, b]); }
    if (Q.length > 8) { Q.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), half = A => { const h = []; for (const p of A) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }, H = half(Q).concat(half(Q.slice().reverse()));
      for (let k = 0; k < n; k++) { const th = th0 + k * dth, ca = Math.cos(th), cb = Math.sin(th); let r = 0; for (let i = 0; i < H.length; i++) { const p = H[i], q = H[(i + 1) % H.length], ex = q[0] - p[0], ey = q[1] - p[1], D = ca * ey - cb * ex; if (Math.abs(D) < 1e-9) continue; const t = (p[0] * ey - p[1] * ex) / D, u = (p[0] * cb - p[1] * ca) / D; if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) r = Math.max(r, t); } R[k] = r; }
      let ok = true; for (let k = 0; k < n; k++) if (!R[k]) ok = false; if (ok) { let O = R.slice(); for (let it = 0; it < 3; it++) { const C = O.slice(); for (let k = 1; k < n - 1; k++) O[k] = Math.max(R[k], (C[k - 1] + 2 * C[k] + C[k + 1]) / 4); } for (let k = 0; k < n; k++) O[k] += 0.002; return O; } } R.fill(0); }
  for (let i = 0; i < M.NV; i++) { const c = M.FC[i]; if (c === 1) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let a, b; if (axisH) { a = z - cz; b = x; } else { a = y - cy; b = z - cz; } // 垂直切片：角度從上方量（往前為正）；水平切片：從前方量（往左為正）
    const th = Math.atan2(b, a), r = Math.hypot(a, b); if (!test(x, y, z, th)) continue; const k = Math.round((th - th0) / dth); for (let q = k - 1; q <= k + 1; q++) if (q >= 0 && q < n && r > R[q]) R[q] = r; }
  for (let k = 0; k < n; k++) if (!R[k]) { let a = k, b = k; while (a > 0 && !R[a]) a--; while (b < n - 1 && !R[b]) b++; R[k] = R[a] && R[b] ? (R[a] + R[b]) / 2 : R[a] || R[b]; }
  const S = R.slice(); for (let k = 0; k < n; k++) { let m = 0; for (let q = -2; q <= 2; q++) m = Math.max(m, R[U.clamp(k + q, 0, n - 1)]); S[k] = m; } // 往外取大，免得陷進去
  let O = S.slice(); const sm3 = A2 => { const B = A2.slice(); for (let k = 0; k < n; k++) { let a = 0, w = 0; for (let q = -3; q <= 3; q++) { const kk = U.clamp(k + q, 0, n - 1), ww = 4 - Math.abs(q); a += A2[kk] * ww; w += ww; } B[k] = a / w; } return B; };
  for (let it = 0; it < 8; it++) { for (let k = 0; k < n; k++) O[k] = Math.max(O[k], S[k]); O = sm3(O); } // 平滑的外包線（不會一顆一顆鼓起來）
  let dm = 0; for (let k = 0; k < n; k++) dm = Math.max(dm, S[k] - O[k]); for (let k = 0; k < n; k++) O[k] += Math.min(dm, 0.004);
  return O;
}
const sstep = (a, b, x) => sm(a, b, x);
function strapsGeo(M, pp, col) { const g = strapsGen(M, pp, col); let r; while (!(r = g.next()).done); return r.value; }
function* strapsGen(M, pp, col) {
  const fab = new Batch(), hard = new Batch(), Cs = shade(col, 0.9), Cbind = shade(col, 0.55), Cweb = shade(col, 0.8), Cbk = 0x161616, out = { fab, hard, ends: [] };
  const W = 0.054, TH = 0.0095, th0 = -2.25, th1 = 2.5, dth = 0.035;
  // 肩膀的中心（垂直切片的圓心）：肩膀高度下面一點、前後中間
  let zb = 9, zfr = -9; for (let i = 0; i < M.NV; i++) { const x = Math.abs(M.FP[i * 3]), y = M.FP[i * 3 + 1], z = M.FP[i * 3 + 2]; if (M.FC[i] !== 0 || Math.abs(x - 0.09) > 0.03 || y < M.shY - 0.09 || y > M.shY - 0.02) continue; zb = Math.min(zb, z); zfr = Math.max(zfr, z); }
  const cy = M.shY - 0.035, cz = (zb + zfr) / 2;
  const xsOf = th => 0.098 + 0.016 * sstep(0.5, 2.3, th);
  for (const s of [1, -1]) {
    yield; const R = polarProfile(M, (x, y, z, th) => y < M.neckY + 0.005 && Math.abs(x - s * xsOf(th)) < W / 2 + 0.002, cy, cz, th0, th1, dth, false);
    const Q = []; for (let k = 0; k < R.length; k++) { const th = th0 + k * dth, r = R[k] + 0.0035; Q.push({ th, p: new V3(s * xsOf(th), cy + Math.cos(th) * r, cz + Math.sin(th) * r), n: new V3(0, Math.cos(th), Math.sin(th)) }); }
    const ya = pp.yt - 0.055, A = new V3(s * 0.07, ya, pp.zf(ya) - 0.014);
    let kT = -1, best = -9; for (let k = 0; k < Q.length; k++) { if (Q[k].th > 0.7 || Q[k].p.z <= A.z + 0.01) continue; const ph = Math.atan2(Q[k].p.y - A.y, Q[k].p.z - A.z); if (ph > best) { best = ph; kT = k; } }
    if (kT < 0) kT = 0;
    const path = [], nrm = [], d = Q[kT].p.clone().sub(A), nl = new V3(0, d.z, -d.y).normalize(), segN = Math.max(2, Math.ceil(d.length() / 0.015));
    for (let i = 0; i < segN; i++) { const t = i / segN; path.push(A.clone().lerp(Q[kT].p, t)); nrm.push(nl.clone().lerp(Q[kT].n, sstep(0.6, 1, t)).normalize()); }
    for (let k = kT; k < Q.length; k++) { path.push(Q[k].p); nrm.push(Q[k].n); }
    // 加厚的肩帶（中間厚、兩端薄一點）＋兩邊滾邊
    sweepBand(fab, path, nrm, W, TH, Cs, 0.02, { sq: 5 });
    const edgeL = [], edgeR = []; for (let i = 0; i < path.length; i++) { const T2 = path[Math.min(path.length - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize(), B = new V3().crossVectors(T2, nrm[i]).normalize(); edgeL.push(path[i].clone().addScaledVector(B, W / 2 - 0.001).addScaledVector(nrm[i], TH * 0.5)); edgeR.push(path[i].clone().addScaledVector(B, -W / 2 + 0.001).addScaledVector(nrm[i], TH * 0.5)); }
    const es = lite() ? 2 : 1; for (const e of [edgeL, edgeR]) for (let i = 0; i < e.length - 1; i += es) fab.tube(e[i].toArray(), e[Math.min(e.length - 1, i + es)].toArray(), 0.0026, 0.0026, lite() ? 3 : 5, { color: Cbind, round: false });
    // 前面那段：一條織帶（可以掛東西），每 2.5 公分車一道
    const fr = []; const frN = []; for (let k = 0; k < path.length; k++) if (path[k].y < M.shY + 0.02 && path[k].z > cz + 0.03) { fr.push(path[k].clone().addScaledVector(nrm[k], TH)); frN.push(nrm[k]); }
    if (fr.length > 3) { sweepBand(fab, fr, frN, 0.022, 0.0016, Cweb, 0.012); for (let k = 1; k < fr.length - 1; k += lite() ? 4 : 2) { const T2 = fr[k + 1].clone().sub(fr[k - 1]).normalize(), B = new V3().crossVectors(T2, frN[k]).normalize(); fab.setM(new M4().makeBasis(B, frN[k], T2).setPosition(fr[k].clone().addScaledVector(frN[k], 0.0017))); fab.box(0, 0, 0, 0.022, 0.001, 0.003, { color: Cbind }); fab.setM(null); } }
    yield; // 肩帶下端：梯形扣＋往下、往後繞到背包底角的織帶
    const E = path[path.length - 1], En = nrm[nrm.length - 1], Et = E.clone().sub(path[path.length - 3]).normalize(), EB = new V3().crossVectors(Et, En).normalize();
    hard.pbr(0.5, 0, 0); hard.setM(new M4().makeBasis(EB, En, Et).setPosition(E.clone().addScaledVector(Et, 0.012).addScaledVector(En, 0.004))); hard.box(0, 0, 0, 0.034, 0.005, 0.022, { color: Cbk }); hard.box(0, 0.003, -0.004, 0.026, 0.003, 0.004, { color: 0x222222 }); hard.box(0, 0.003, 0.006, 0.026, 0.003, 0.004, { color: 0x222222 }); hard.setM(null);
    const yB = pp.yb + 0.04, Bp = new V3(s * (pp.hw(yB) - 0.006), yB, pp.zf(yB) - 0.035), zc2 = 0.0;
    const start = E.clone().addScaledVector(Et, 0.024), ps0 = Math.atan2(Math.abs(start.x), start.z - zc2), ps1 = Math.atan2(Math.abs(Bp.x), Bp.z - zc2);
    const NWb = 28, wp = [start.clone()], wn = [En.clone()];
    const RR = new Float32Array(NWb + 1); for (let i = 0; i <= NWb; i++) { const t = i / NWb, ps = U.lerp(ps0, ps1, t), y = U.lerp(start.y, Bp.y, sstep(0, 1, t)); let r = 0;
      for (let q = 0; q < M.NV; q += 1) { const c = M.FC[q]; if (c === 1) continue; const py = M.FP[q * 3 + 1]; if (Math.abs(py - y) > 0.018) continue; const px = M.FP[q * 3] * s, pz = M.FP[q * 3 + 2] - zc2; if (Math.abs(Math.atan2(px, pz) - ps) > 0.07) continue; r = Math.max(r, Math.hypot(px, pz)); } RR[i] = r; }
    /* 有些角度附近剛好沒有衣服的頂點：用兩邊的補起來（以前當成 0，織帶會鑽進身體，只露出一小塊一小塊） */
    for (let i = 0; i <= NWb; i++) if (!RR[i]) { let a = i, b = i; while (a > 0 && !RR[a]) a--; while (b < NWb && !RR[b]) b++; RR[i] = RR[a] && RR[b] ? U.lerp(RR[a], RR[b], (i - a) / Math.max(1, b - a)) : RR[a] || RR[b]; }
    { const Q2 = RR.slice(); for (let i = 0; i <= NWb; i++) RR[i] = Math.max(Q2[Math.max(0, i - 1)], Q2[i], Q2[Math.min(NWb, i + 1)]); const Q3 = RR.slice(); for (let i = 1; i < NWb; i++) RR[i] = Math.max(Q2[i], (Q3[i - 1] + 2 * Q3[i] + Q3[i + 1]) / 4); }
    for (let i = 1; i <= NWb; i++) { const t = i / NWb, ps = U.lerp(ps0, ps1, t), y = U.lerp(start.y, Bp.y, sstep(0, 1, t)), rr = RR[i] + 0.003 + 0.007 * sstep(0, 0.22, t); const p = new V3(s * Math.sin(ps) * rr, y, zc2 + Math.cos(ps) * rr);
      if (p.z < pp.zf(y) + 0.004) { wp.push(Bp.clone()); wn.push(new V3(s, 0, 0)); break; }
      wp.push(p); wn.push(new V3(s * Math.sin(ps), 0, Math.cos(ps))); }
    if (wp.length > 1 && wp[wp.length - 1] !== Bp && wp[wp.length - 1].distanceTo(Bp) > 0.01) { wp.push(Bp.clone()); wn.push(new V3(s, 0, 0)); }
    sweepBand(fab, wp, wn, 0.025, 0.0022, Cweb, 0.012);
    const tailE = []; for (let i = 0; i < 6; i++) tailE.push(start.clone().addScaledVector(Et, 0.004 + i * 0.012).addScaledVector(En, 0.003)); sweepBand(fab, tailE, tailE.map(() => En), 0.025, 0.002, Cweb, 0.012); // 拉緊後多出來的尾巴
    out.ends.push({ s, path, nrm, E, En });
  }
  // 胸扣：肩帶前面中段，兩條肩帶之間一條橫的織帶＋插扣
  { const ys = M.shY - 0.095, pts = [];
    const ends = out.ends.map(e => { let b = null, bd = 9; for (let k = 0; k < e.path.length; k++) { const p = e.path[k]; if (p.z < cz) continue; const d = Math.abs(p.y - ys); if (d < bd) { bd = d; b = k; } } return e.path[b].clone().addScaledVector(e.nrm[b], TH + 0.002); });
    const xL = ends[0].x, xR = ends[1].x, NJ = 16; const zs = [];
    for (let j = 0; j <= NJ; j++) { const x = U.lerp(xR, xL, j / NJ); let z = -9; for (let q = 0; q < M.NV; q++) { if (M.FC[q] === 1) continue; if (Math.abs(M.FP[q * 3 + 1] - ys) > 0.014 || Math.abs(M.FP[q * 3] - x) > 0.012) continue; z = Math.max(z, M.FP[q * 3 + 2]); } zs.push(z); }
    const zl = j => U.lerp(ends[1].z, ends[0].z, j / NJ); // 拉直：取身體和兩端連線較外面的
    const sp = [], sn = []; for (let j = 0; j <= NJ; j++) { const x = U.lerp(xR, xL, j / NJ); sp.push(new V3(x, ys, Math.max(zs[j] + 0.004, zl(j) - 0.004 * Math.sin(Math.PI * j / NJ)))); sn.push(new V3(0, 0, 1)); }
    sweepBand(fab, sp, sn, 0.019, 0.002, Cweb, 0.012);
    const mid = sp[NJ / 2]; hard.pbr(0.45, 0, 0); hard.box(mid.x, ys, mid.z + 0.006, 0.05, 0.026, 0.009, { color: Cbk }); hard.box(mid.x - 0.008, ys, mid.z + 0.0115, 0.022, 0.018, 0.002, { color: 0x262626 }); hard.box(mid.x + 0.016, ys + 0.009, mid.z + 0.011, 0.012, 0.004, 0.003, { color: 0x262626 }); hard.box(mid.x + 0.016, ys - 0.009, mid.z + 0.011, 0.012, 0.004, 0.003, { color: 0x262626 });
    hard.pbr(0.4, 0, 0); hard.box(mid.x + 0.03, ys + 0.004, mid.z + 0.0085, 0.006, 0.005, 0.005, { color: 0x8c1c1c }); // 胸扣上的求生哨
    out.sternum = { ys, sp };
  }
  return out;
}
/* 腰帶：背包底下一圈織帶（槍套掛在上面），前面大插扣 */
function beltGeo(M, pp, col) {
  const fab = new Batch(), hard = new Batch(), Cweb = shade(col, 0.72), yh = pp.yb - 0.008, N = 64, path = [], nrm = [], R = [];
  const zc = (M.jT.Bip01_Pelvis.z || 0) - 0.01;
  const prof = polarProfile(M, (x, y) => Math.abs(y - yh) < 0.022, 0, zc, -Math.PI - 0.1, Math.PI + 0.1, 2 * Math.PI / N, true);
  for (let k = 0; k <= N; k++) { const ps = -Math.PI + k * 2 * Math.PI / N, kk = Math.round((ps + Math.PI + 0.1) / (2 * Math.PI / N)), r = prof[U.clamp(kk, 0, prof.length - 1)] + 0.0035; R.push(r); path.push(new V3(Math.sin(ps) * r, yh, zc + Math.cos(ps) * r)); nrm.push(new V3(Math.sin(ps), 0, Math.cos(ps))); }
  sweepBand(fab, path.slice(0, N + 1), nrm.slice(0, N + 1), 0.038, 0.0032, Cweb, 0.012);
  const f = path[N / 2]; // 前面（ps=0）
  hard.pbr(0.45, 0, 0); hard.box(f.x, yh, f.z + 0.008, 0.07, 0.044, 0.01, { color: 0x151515 }); hard.box(f.x - 0.012, yh, f.z + 0.0135, 0.03, 0.03, 0.002, { color: 0x202020 }); for (const dy of [-0.014, 0.014]) hard.box(f.x + 0.024, yh + dy, f.z + 0.013, 0.016, 0.005, 0.003, { color: 0x262626 });
  fab.pbr(0.85, 0, 0); fab.box(f.x - 0.06, yh - 0.004, f.z + 0.007, 0.05, 0.03, 0.0025, { color: shade(col, 0.6) }); // 收尾的鬆緊環
  return { fab, hard, yh, path, R, zc, N };
}
GR.strapsGeo = strapsGeo; GR.beltGeo = beltGeo;

/* ---------- 背上的武器：側面深度圖 → 一層層疊（不互相穿插、不碰到身體和手臂擺動的範圍） ---------- */
/* 武器的「側面深度圖」：f-u 平面 5 公釐一格，記錄這一格 s 的最小、最大（武器側面貼著背包放） */
function silhouette(bk) {
  if (bk.sil) return bk.sil;
  const P = bk.geo.attributes.position.array, I = bk.geo.index.array, f = bk.f, u = bk.u, s = bk.s, C = 0.005, n = P.length / 3;
  const F = new Float32Array(n), Uu = new Float32Array(n), S = new Float32Array(n); let u0 = 9, u1 = -9;
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; F[i] = x * f.x + y * f.y + z * f.z; Uu[i] = x * u.x + y * u.y + z * u.z; S[i] = x * s.x + y * s.y + z * s.z; if (Uu[i] < u0) u0 = Uu[i]; if (Uu[i] > u1) u1 = Uu[i]; }
  const f0 = bk.fmin, NF = Math.ceil((bk.fmax - f0) / C) + 2, NU = Math.ceil((u1 - u0) / C) + 2, lo = new Float32Array(NF * NU).fill(9), hi = new Float32Array(NF * NU).fill(-9);
  const put = (a, b, sv) => { if (a < 0 || b < 0 || a >= NF || b >= NU) return; const c = b * NF + a; if (sv < lo[c]) lo[c] = sv; if (sv > hi[c]) hi[c] = sv; };
  for (let i = 0; i < n; i++) put(Math.round((F[i] - f0) / C), Math.round((Uu[i] - u0) / C), S[i]);
  for (let k = 0; k < I.length; k += 3) { const a = I[k], b = I[k + 1], c = I[k + 2];
    const ax = (F[a] - f0) / C, ay = (Uu[a] - u0) / C, bx = (F[b] - f0) / C, by = (Uu[b] - u0) / C, cx = (F[c] - f0) / C, cy = (Uu[c] - u0) / C;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(NF - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(NU - 1, Math.ceil(Math.max(ay, by, cy)));
    if ((x1 - x0) * (y1 - y0) <= 1) continue; const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) continue;
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const l1 = ((by - cy) * (xx - cx) + (cx - bx) * (yy - cy)) / d, l2 = ((cy - ay) * (xx - cx) + (ax - cx) * (yy - cy)) / d, l3 = 1 - l1 - l2; if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue; put(xx, yy, l1 * S[a] + l2 * S[b] + l3 * S[c]); } }
  const cf = [], cu = [], cl = [], ch = []; for (let b = 0; b < NU; b++) for (let a = 0; a < NF; a++) { const c = b * NF + a; if (hi[c] < lo[c]) continue; cf.push(f0 + a * C); cu.push(u0 + b * C); cl.push(lo[c]); ch.push(hi[c]); }
  return (bk.sil = { C, f0, u0, u1, NF, NU, lo, hi, cf: Float32Array.from(cf), cu: Float32Array.from(cu), cl: Float32Array.from(cl), ch: Float32Array.from(ch) });
}
GR.silhouette = silhouette;
/* ---------- 背上的武器：自動排位置 ----------
   每把武器有一串候選位置（像扇子一樣往外張開的直放、斜放、橫放），照大小一把一把試：
   由高度圖算出「剛好貼著下面那層」要離背包多遠（也可以前後稍微傾斜去貼），挑最貼、又不會把前面放好的武器蓋住的位置。 */
const HG = { X0: -0.6, Y0: -0.95, C: 0.01, NX: 120, NY: 200 };
const hIdx = (x, y) => { const a = Math.floor((x - HG.X0) / HG.C), b = Math.floor((y - HG.Y0) / HG.C); return a < 0 || b < 0 || a >= HG.NX || b >= HG.NY ? -1 : b * HG.NX + a; };
function* rasterGeo(H, geo) { // 把一個網格（背包）畫進高度圖：每格取最小 z（最外面）
  const P = geo.attributes.position, I = geo.index ? geo.index.array : null, n = I ? I.length : P.count, v = [new V3(), new V3(), new V3()];
  for (let k = 0; k + 2 < n; k += 3) { if (k % 9000 === 8997) yield; for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(P, I ? I[k + q] : k + q);
    const x0 = Math.max(0, Math.floor((Math.min(v[0].x, v[1].x, v[2].x) - HG.X0) / HG.C)), x1 = Math.min(HG.NX - 1, Math.floor((Math.max(v[0].x, v[1].x, v[2].x) - HG.X0) / HG.C)), y0 = Math.max(0, Math.floor((Math.min(v[0].y, v[1].y, v[2].y) - HG.Y0) / HG.C)), y1 = Math.min(HG.NY - 1, Math.floor((Math.max(v[0].y, v[1].y, v[2].y) - HG.Y0) / HG.C));
    const z = Math.min(v[0].z, v[1].z, v[2].z); for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const c = yy * HG.NX + xx; if (z < H[c]) H[c] = z; } }
}
const BACKORD3 = ['bat', 'rpg', 'machete', 'gl', 'sniper', 'lmg', 'dbarrel', 'ashotgun', 'rifle', 'micro', 'smg', 'shotgun', 'pdw', 'knife']; /* 背後斜揹日輪刀時的順序：試過一千五百種，五個主角每把都露出三成五以上、也最薄 */
const BACKORDER = ['rpg', 'machete', 'bat', 'sniper', 'dbarrel', 'lmg', 'shotgun', 'ashotgun', 'gl', 'smg', 'rifle', 'micro', 'knife', 'pdw']; // 試過三百多種順序，這個順序全帶的時候最薄、每把都看得到
const HOLSTER = { pistol: 1, revolver: 1, hpistol: 1, mpistol: 1 };
function cands(id, pp, bl) { // 候選：x 參考點、y、ref（'mid' 中心、'top' 模型 f 最小的那端：槍托、握把）、a 前方和 +y 的夾角（往 +x＝角色左邊為正）、sd 哪一面朝外、w 偏好扣分
  const out = [], add = (x, y, ref, a, sd, w) => out.push({ x, y, ref, a, sd, w: w || 0, sheath: id === 'machete' || id === 'knife' }), yb = pp.yb;
  if (id === 'rpg') { if (!bl) for (const a of [0.3, 0.42, 0.54]) for (const x of [-0.04, 0, 0.04]) for (const sd of [1, -1]) add(x, -0.03, 'mid', a, sd, Math.abs(x) * 0.1); if (bl) for (const a of [-0.1, 0, 0.1, 0.2]) for (const x of [0.05, 0.075, 0.1, 0.125]) for (const y of [0.16, 0.22]) add(x, y, 'mid', a, 1); /* 背後有刀：火箭筒靠左邊、拿高一點，尾巴才不會壓到左腰那把 */ }
  else if (id === 'bat' || id === 'machete') { for (const x of [-0.2, -0.16, -0.12, -0.08, ...(id === 'bat' && bl ? [-0.02, 0.02, 0.05] : []), 0.08, 0.12, 0.16, 0.2, 0.24]) for (const dy of bl && id === 'bat' ? [0.1, 0.05] : [0, -0.05]) for (const da of bl ? [0, 0.14, -0.14] : [0]) add(x, (id === 'bat' ? 0.4 : 0.31) + dy, 'top', Math.PI + x * 1.1 + da, 1, (id === 'bat' ? x > 0 : x < 0) ? 0.01 : 0); }
  else if (id === 'knife') { for (const x of [-0.11, -0.07, 0.07, 0.11]) for (const y of [0.12, 0.05, -0.02]) add(x, y, 'top', Math.PI + x * 0.8, 1); }
  else if (id === 'smg' || id === 'micro') { for (const x of [-0.16, -0.12, -0.08, 0.08, 0.12, 0.16]) for (const y of [-0.22, -0.15, -0.08]) for (const sd of [1, -1]) add(x, y, 'mid', Math.PI + x * 1.1, sd); for (const y of [yb - 0.05, yb + 0.03, yb + 0.1, yb + 0.2]) for (const x of [-0.03, 0, 0.03]) for (const s of [1, -1]) add(x, y, 'mid', s * Math.PI / 2, -s, 0.012); }
  else { for (const x of [-0.17, -0.13, -0.09, -0.05, 0, 0.05, 0.09, 0.13, 0.17, 0.21]) for (const dy of [-0.1, -0.03]) for (const sd of [1, -1]) add(x, yb + dy, 'top', x * (x < 0 ? 1.2 : 1.7), sd, Math.abs(x) * 0.06); }
  return out;
}
const PITCH = [0, 0.06, -0.06, 0.12, -0.12];
function itemMat(bk, c, b) { // 武器模型座標 → T（z＝0；b：前後傾斜）
  const F = new V3(Math.sin(c.a) * Math.cos(b), Math.cos(c.a) * Math.cos(b), Math.sin(b)), Uv = new V3(Math.cos(c.a), -Math.sin(c.a), 0).multiplyScalar(c.sd), Sv = new V3().crossVectors(F, Uv);
  const R = new M4().makeBasis(F, Uv, Sv).multiply(new M4().makeBasis(bk.f, bk.u, bk.s).transpose()), sil = silhouette(bk);
  const rp = new V3().addScaledVector(bk.f, c.ref === 'top' ? bk.fmin : (bk.fmin + bk.fmax) / 2).addScaledVector(bk.u, (sil.u0 + sil.u1) / 2).applyMatrix4(R);
  R.setPosition(c.x - rp.x, c.y - rp.y, 0); return { R, F, Uv };
}
function project(bk, R, step) { // 每個側面格子 → T 座標的 x,y 和前後範圍（z）
  const sil = bk.sil, e = R.elements, N = sil.cf.length, n = Math.ceil(N / step), X = new Float32Array(n), Y = new Float32Array(n), Zl = new Float32Array(n), Zh = new Float32Array(n), f = bk.f, u = bk.u, s = bk.s;
  const fx = e[0] * f.x + e[4] * f.y + e[8] * f.z, fy = e[1] * f.x + e[5] * f.y + e[9] * f.z, fz = e[2] * f.x + e[6] * f.y + e[10] * f.z, ux = e[0] * u.x + e[4] * u.y + e[8] * u.z, uy = e[1] * u.x + e[5] * u.y + e[9] * u.z, uz = e[2] * u.x + e[6] * u.y + e[10] * u.z, sx = e[0] * s.x + e[4] * s.y + e[8] * s.z, sy = e[1] * s.x + e[5] * s.y + e[9] * s.z, sz = e[2] * s.x + e[6] * s.y + e[10] * s.z;
  let k = 0; for (let i = 0; i < N; i += step) { const a = sil.cf[i], b = sil.cu[i], m = (sil.cl[i] + sil.ch[i]) / 2; X[k] = fx * a + ux * b + sx * m + e[12]; Y[k] = fy * a + uy * b + sy * m + e[13]; const z0 = fz * a + uz * b + e[14], za = z0 + sz * sil.cl[i], zb = z0 + sz * sil.ch[i]; Zl[k] = za < zb ? za : zb; Zh[k] = za < zb ? zb : za; k++; }
  return { X, Y, Zl, Zh, n: k };
}
function bodyHeight(M, armPad) { // 高度圖一開始：身體（跑步時手臂、腿、頭會到的地方都算）
  const H = new Float32Array(HG.NX * HG.NY);
  for (let b = 0; b < HG.NY; b++) for (let a = 0; a < HG.NX; a++) { const x = HG.X0 + (a + 0.5) * HG.C, y = HG.Y0 + (b + 0.5) * HG.C, ax = Math.abs(x); let z = envAt(M, [0, 2], x, y, 1) - 0.014; z = Math.min(z, envAt(M, [3], x, y, 2) - 0.04);
    if (ax > 0.1) z = Math.min(z, envAt(M, [1], x, y, 1) - 0.025);
    if (M.full && ax > 0.16 && ax < 0.36 && y < M.shY && y > M.pelY - 0.14) z = Math.min(z, -0.05 - 0.31 * U.clamp((M.shY - y) / 0.5, 0, 1)); // 起跳前雙手往後甩
    H[b * HG.NX + a] = z; }
  return H;
}
const OCC = GR.occ = { lim: 0.45, w: 3 }; /* 露出不到幾成就扣分、扣多重 */
GR.solveBack = solveBack;
/* 斜揹在背後的那把日輪刀：最先放，直接貼著背包（右肩 → 左腰）；其他武器再往兩邊排，不壓在它上面 */
function bladeBack(M, H) {
  const BL = G.blades; if (!BL || !BL.KS) return null; const KS = BL.KS; let best = null; const Y = new V3(), Z = new V3(), X = new V3();
  for (const a of [0.26, 0.32, 0.38, 0.44]) for (const tx of [-0.23, -0.2, -0.17, -0.14, -0.11]) for (const ty of [0.02, 0.06, 0.1]) for (const b of [0, 0.05, -0.05, 0.1, -0.1, 0.16, -0.16]) {
    Y.set(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)); Z.set(-Math.cos(a), -Math.sin(a), 0); X.crossVectors(Y, Z).normalize(); const py0 = M.shY + ty; let dz = 9, far = 0, n = 0;
    for (let pass = 0; pass < 2; pass++) for (let y = -0.255; y <= 0.765; y += 0.02) { const g = Math.abs(y) < 0.012, w = g ? 0.04 : 0.0205, t = g ? 0.04 : 0.0145, z = y > 0 ? KS.sori * Math.pow((y - KS.y0) / KS.L, 2) : 0; for (const s of [-1, 0, 1]) { const q = hIdx(tx + Y.x * y + Z.x * (z + s * w), py0 + Y.y * y + Z.y * (z + s * w)), h = q >= 0 ? H[q] : 9, pz = Y.z * y; if (h > 1) continue; if (!pass) dz = Math.min(dz, h - 0.003 - t - pz); else if (y > 0) { far += h - (pz + dz); n++; } } }
    if (dz > 1) continue; far /= n || 1; const tipX = tx + Y.x * 0.765, cost = far - dz * 0.6 + Math.abs(tipX - 0.12) * 0.3 + Math.abs(ty - 0.06) * 0.2 + Math.abs(a - 0.36) * 0.1; if (!best || cost < best.cost) best = { cost, a, b, tx, py0, dz };
  }
  if (!best) return null; const { a, b, tx, py0, dz } = best; Y.set(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)); Z.set(-Math.cos(a), -Math.sin(a), 0); X.crossVectors(Y, Z).normalize(); best.q = new Q4().setFromRotationMatrix(new M4().makeBasis(X, Y, Z)); best.p = new V3(tx, py0, dz); best.cells = new Set();
  const v = new V3(); best.H0 = H.slice(); for (let y = -0.255; y <= 0.77; y += 0.006) { const g = Math.abs(y) < 0.012, w = g ? 0.04 : 0.0215, z = y > 0 ? KS.sori * Math.pow((y - KS.y0) / KS.L, 2) : 0; for (let s = -1; s <= 1.001; s += 0.25) { v.set(0, y, z + s * w).applyQuaternion(best.q).add(best.p); const q = hIdx(v.x, v.y); if (q < 0) continue; best.cells.add(q); const zz = v.z - (g ? 0.04 : 0.0155); if (zz < H[q]) H[q] = zz; } }
  return best;
}
function* solveBack(M, pk, ids, order) {
  const H = bodyHeight(M), top = new Int16Array(HG.NX * HG.NY).fill(-1), list = []; yield;
  for (const g of [pk.fab, pk.hard]) { yield* rasterGeo(H, g); yield; }
  const base = outerZ(pk.pp, 0, (pk.pp.yb + pk.pp.yt) / 2), bld = bladeBack(M, H); yield;
  for (const id of (order || (bld ? BACKORD3 : BACKORDER)).concat(ids.filter(q => BACKORDER.indexOf(q) < 0 && !HOLSTER[q]))) { if (ids.indexOf(id) < 0) continue; /* 以後新加的武器沒排到順序的放最後 */
    const bk = bake(id); yield; silhouette(bk); yield;
    let best = null; let t0 = performance.now();
    for (const c of cands(id, pk.pp, bld)) { for (const b of PITCH) {
      const T = itemMat(bk, c, b), p = project(bk, T.R, 4); let dz = 9; for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q < 0) continue; const d = H[q] - 0.004 - p.Zh[i]; if (d < dz) dz = d; } if (dz > 2) dz = base;
      let sum = 0, mn = 9, far = 0; const cov = {}; let nc = 0, nb = 0;
      for (let i = 0; i < p.n; i++) { const z = p.Zl[i] + dz; sum += z; if (z < mn) mn = z; const ax = Math.abs(p.X[i]); if (p.X[i] < -0.31 || ax > 0.2 && p.Y[i] < M.shY) far++; const q = hIdx(p.X[i], p.Y[i]); if (q >= 0 && top[q] >= 0) { cov[top[q]] = (cov[top[q]] || 0) + 1; nc++; } if (bld && q >= 0 && bld.cells.has(q)) nb++; }
      let cost = (base - sum / p.n) + 0.45 * (base - mn) + c.w + Math.abs(b) * 0.05 + far / p.n * 0.2 + (bld ? Math.min(1, nb * 0.25 / bld.cells.size) * 4 : 0);
      for (const k in cov) { const it = list[k], fr = cov[k] * 4 / it.cells, left = it.vis - fr; cost += fr * 0.16 + (left < OCC.lim ? (OCC.lim - left) * OCC.w : 0); }
      if (!best || cost < best.cost) best = { cost, c, b, T, dz }; }
      if (performance.now() - t0 > 4) { yield; t0 = performance.now(); } }
    const R = best.T.R; R.elements[14] += best.dz; const p = project(bk, R, 1); // 用全部的格子再精確貼一次
    let fix = 9; for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q >= 0) fix = Math.min(fix, H[q] - 0.003 - p.Zh[i]); } if (fix < 1) { R.elements[14] += fix; for (let i = 0; i < p.n; i++) { p.Zl[i] += fix; p.Zh[i] += fix; } }
    const it = { id, bk, sil: bk.sil, slot: best.c, R, F: best.T.F, Uv: best.T.Uv, X: p.X, Y: p.Y, Zl: p.Zl, Zh: p.Zh, below: new Map(), vis: 1, cells: p.n }, n = list.length, hit = {};
    for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q >= 0 && !it.below.has(q)) it.below.set(q, H[q]); }
    for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q < 0) continue; if (top[q] >= 0 && top[q] !== n) { hit[top[q]] = (hit[top[q]] || 0) + 4; top[q] = n; } else top[q] = n; if (p.Zl[i] < H[q]) H[q] = p.Zl[i]; }
    for (const k in hit) list[k].vis -= hit[k] / list[k].cells;
    list.push(it); yield; }
  return { list, H, blade: bld };
}
/* 綁帶：在武器某一段（f）繞一圈織帶，兩端塞進下面那層 */
function loopAt(fab, hard, it, fst, col) {
  const sil = it.sil, bk = it.bk, pts = []; // 這一段的 u 範圍、每個 u 最外面的 z
  for (let i = 0; i < sil.cf.length; i++) if (Math.abs(sil.cf[i] - fst) < sil.C * 0.6) pts.push(i);
  if (pts.length < 2) return; pts.sort((a, b) => sil.cu[a] - sil.cu[b]);
  const ua = sil.cu[pts[0]] - 0.004, ub = sil.cu[pts[pts.length - 1]] + 0.004, e = it.R.elements, NU = Math.max(4, Math.round((ub - ua) / 0.006));
  const at = (u) => { const bx = fst * bk.f.x + u * bk.u.x, by = fst * bk.f.y + u * bk.u.y, bz = fst * bk.f.z + u * bk.u.z; return new V3(e[0] * bx + e[4] * by + e[8] * bz + e[12], e[1] * bx + e[5] * by + e[9] * bz + e[13], 0); };
  const outerZ2 = u => { let z = 9; for (const i of pts) if (Math.abs(sil.cu[i] - u) < 0.008) z = Math.min(z, it.Zl[i]); return z; };
  let inner = -9; for (const i of pts) inner = Math.max(inner, it.Zh[i]); const belowZ = p => { const c = hIdx(p.x, p.y), b = c >= 0 && it.below.has(c) ? it.below.get(c) : 9; return b > inner + 0.06 ? inner + 0.004 : b; }; /* 下面那層太遠就繞回武器背面 */
  const path = [], nrm = [], Ud = it.Uv.clone();
  const pA = at(ua), pB = at(ub); pA.z = belowZ(pA) - 0.001; pB.z = belowZ(pB) - 0.001;
  path.push(pA.clone().addScaledVector(Ud, -0.004).setZ(pA.z + 0.006)); nrm.push(Ud.clone().negate());
  for (let k = 0; k <= NU; k++) { const u = ua + (ub - ua) * k / NU, p = at(u); let z = outerZ2(u); if (z > 8) continue; p.z = z - 0.0022; path.push(p); nrm.push(new V3(0, 0, -1)); }
  path.push(pB.clone().addScaledVector(Ud, 0.004).setZ(pB.z + 0.006)); nrm.push(Ud.clone());
  if (path.length < 4) return;
  sweepBand(fab, path, nrm, 0.022, 0.0022, col, 0.012);
  const mid = path[Math.floor(path.length / 2)], T2 = it.F.clone(); hard.pbr(0.5, 0, 0); hard.setM(new M4().makeBasis(Ud, new V3(0, 0, -1), T2).setPosition(mid.clone().setZ(mid.z - 0.004))); hard.box(0, 0, 0, 0.022, 0.006, 0.03, { color: 0x151515 }); hard.box(0, 0.0035, -0.006, 0.016, 0.002, 0.008, { color: 0x262626 }); hard.setM(null);
}
/* 刀鞘：沿著刀身外形包一層（黑色尼龍＋滾邊＋扣環） */
function sheathGeo(fab, it, fFrom, col) {
  const sil = it.sil, bk = it.bk, e = it.R.elements, rows = [];
  for (let f = fFrom; f <= bk.fmax + 0.012; f += 0.01) { let ua = 9, ub = -9, sl = 9, sh = -9; for (let i = 0; i < sil.cf.length; i++) { if (Math.abs(sil.cf[i] - Math.min(f, bk.fmax - 0.003)) > 0.008) continue; ua = Math.min(ua, sil.cu[i]); ub = Math.max(ub, sil.cu[i]); sl = Math.min(sl, sil.cl[i]); sh = Math.max(sh, sil.ch[i]); }
    if (ua > ub) continue; const t = f > bk.fmax ? 0.4 : 1, um = (ua + ub) / 2, hu = ((ub - ua) / 2 + 0.006) * t, sm2 = (sl + sh) / 2, hs = (sh - sl) / 2 + 0.004, r = [];
    for (let j = 0; j <= 16; j++) { const a = j / 16 * TAU, cu = Math.cos(a), sa = Math.sin(a), pu = um + Math.sign(cu) * Math.pow(Math.abs(cu), 0.4) * hu, ps = sm2 + Math.sign(sa) * Math.pow(Math.abs(sa), 0.4) * hs;
      const bx = f * bk.f.x + pu * bk.u.x + ps * bk.s.x, by = f * bk.f.y + pu * bk.u.y + ps * bk.s.y, bz = f * bk.f.z + pu * bk.u.z + ps * bk.s.z; r.push([e[0] * bx + e[4] * by + e[8] * bz + e[12], e[1] * bx + e[5] * by + e[9] * bz + e[13], e[2] * bx + e[6] * by + e[10] * bz + e[14]]); }
    rows.push(r); }
  if (rows.length < 2) return; fab.pbr(0.8, 0, 0); fab.surf(rows, { wrap: true, flip: true, color: col, uv: (i, j) => [j * 0.05 / 0.04, i * 0.01 / 0.04] });
  const r0 = rows[0]; for (let j = 0; j < r0.length - 1; j++) fab.tube(r0[j], r0[j + 1], 0.0028, 0.0028, 4, { color: shade(col, 1.6), round: false }); // 鞘口滾邊
}
GR.loopAt = loopAt; GR.sheathGeo = sheathGeo;

/* 背上全部武器：疊好、每把兩道綁帶（挑細的地方綁，例如槍管、槍托），刀類套刀鞘 */
function narrowF(it, t0, t1) { const sil = it.sil, bk = it.bk, L = bk.len, ext = new Map(); for (let i = 0; i < sil.cf.length; i++) { const k = Math.round((sil.cf[i] - bk.fmin) / sil.C), e = ext.get(k) || [9, -9]; e[0] = Math.min(e[0], sil.cu[i]); e[1] = Math.max(e[1], sil.cu[i]); ext.set(k, e); }
  let best = null, bw = 9; for (const [k, e] of ext) { const f = bk.fmin + k * sil.C, t = (f - bk.fmin) / L; if (t < t0 || t > t1) continue; const w = e[1] - e[0] + Math.abs(t - (t0 + t1) / 2) * 0.12; if (w < bw) { bw = w; best = f; } } return best === null ? bk.fmin + L * (t0 + t1) / 2 : best; }
function dressItem(it, col, pp) { // 一把武器的綁帶（兩道）、刀鞘
  const fab = new Batch(), hard = new Batch(), bk = it.bk, Cweb = shade(col, 0.78);
  const e = it.R.elements, in0 = []; // 只綁在背後有背包的地方
  for (let t = 0.04; t <= 0.96; t += 0.01) { const f = bk.fmin + bk.len * t, um = (it.sil.u0 + it.sil.u1) / 2 * 0.3, bx = f * bk.f.x + um * bk.u.x, by = f * bk.f.y + um * bk.u.y, bz = f * bk.f.z + um * bk.u.z, x = e[0] * bx + e[4] * by + e[8] * bz + e[12], y = e[1] * bx + e[5] * by + e[9] * bz + e[13]; if (Math.abs(x) < 0.135 && y > pp.yb + 0.03 && y < pp.yt - 0.03) in0.push(t); }
  const t0 = in0.length ? in0[0] : 0.3, t1 = in0.length ? in0[in0.length - 1] : 0.7, w = t1 - t0;
  for (const [a, b] of w > 0.2 ? [[t0, t0 + w * 0.3], [t1 - w * 0.3, t1]] : [[t0, t1]]) loopAt(fab, hard, it, narrowF(it, a, b), Cweb);
  if (it.slot.sheath) sheathGeo(fab, it, 0.004, 0x1d1f21);
  return { fab: fab.p.length ? weld(fab.geo()) : null, hard: hard.p.length ? weld(hard.geo()) : null };
}
function* buildBack(M, pk, ids, col) { const r = yield* solveBack(M, pk, ids); for (const it of r.list) { it.dress = dressItem(it, col, pk.pp); yield; } return r; }
/* 把重複的頂點合併（Batch 每一面都有自己的四個點）：頂點少三四倍，蒙皮、上傳都快 */
function weld(g) {
  const A = ['position', 'normal', 'uv', 'color', 'pbr'].map(k => g.attributes[k]).filter(Boolean), Q = [1e5, 60, 400, 250, 100], n = A[0].count, map = new Map(), rm = new Uint32Array(n), keep = [];
  for (let i = 0; i < n; i++) { let h1 = 17, h2 = 91; for (let t = 0; t < A.length; t++) { const a = A[t], sz = a.itemSize, arr = a.array; for (let q = 0; q < sz; q++) { const w = Math.round(arr[i * sz + q] * Q[t]) | 0; h1 = Math.imul(h1 ^ w, 0x9E3779B1); h1 ^= h1 >>> 15; h2 = Math.imul(h2 + w | 0, 0x85EBCA77); h2 ^= h2 >>> 13; } } const k = (h1 >>> 0) * 1048576 + (h2 & 1048575); let j = map.get(k); if (j === undefined) { j = keep.length; map.set(k, j); keep.push(i); } rm[i] = j; }
  const o = new THREE.BufferGeometry(); for (const nm of ['position', 'normal', 'uv', 'color', 'pbr']) { const a = g.attributes[nm]; if (!a) continue; const sz = a.itemSize, d = new Float32Array(keep.length * sz); for (let i = 0; i < keep.length; i++) for (let q = 0; q < sz; q++) d[i * sz + q] = a.array[keep[i] * sz + q]; o.setAttribute(nm, new THREE.BufferAttribute(d, sz)); }
  const I = g.index.array, ix = []; for (let k = 0; k < I.length; k += 3) { const a = rm[I[k]], b = rm[I[k + 1]], c = rm[I[k + 2]]; if (a !== b && b !== c && a !== c) ix.push(a, b, c); } o.setIndex(ix); o.computeBoundingSphere(); g.dispose(); return o;
}
GR.weld = weld;
GR.buildBack = buildBack;

/* ---------- 腰間：手槍槍套（骨盆骨頭座標 P：T 座標減掉骨盆位置） ---------- */
/* ps：繞腰的角度（0 前、+ 往左）；drop：比腰帶低多少；tuck：沒有槍套、直接插在褲腰裡 */
const HSLOT = { pistol: { ps: -1.9, drop: 0 }, revolver: { ps: 1.9, drop: 0 }, hpistol: { ps: -2.72, drop: 0.1 }, mpistol: { ps: 2.72, drop: 0.1 } };
function waistDist(M, ps, yT, y1, w) { // 這個方向、這段高度，身體（含跑步時的大腿）最外面離腰中心多遠
  const n = new V3(Math.sin(ps), 0, Math.cos(ps)), t = new V3(Math.cos(ps), 0, -Math.sin(ps)), zc = M.jT.Bip01_Pelvis.z - 0.01, pe = M.jT.Bip01_Pelvis; let d = 0;
  for (let i = 0; i < M.NV; i++) { if (M.FC[i] === 1) continue; const y = M.FP[i * 3 + 1]; if (y < yT || y > y1) continue; const x = M.FP[i * 3], z = M.FP[i * 3 + 2] - zc; if (Math.abs(x * t.x + z * t.z) > w) continue; d = Math.max(d, x * n.x + z * n.z); }
  const d0 = d; if (M.full) for (let r = d0 + 0.04; r > d0; r -= 0.01) { let hit = 0; for (let y = yT; y < y1; y += 0.02) for (let q = -w; q <= w; q += 0.02) { const px = n.x * r + t.x * q - pe.x, pz = zc + n.z * r + t.z * q - pe.z, py = y - pe.y, a = Math.floor((px - VX.X0) / VX.C), b = Math.floor((py - VX.Y0) / VX.C), c = Math.floor((pz - VX.Z0) / VX.C); if (a >= 0 && b >= 0 && c >= 0 && a < VX.NX && b < VX.NY && c < VX.NZ && M.VP[(b * VX.NZ + c) * VX.NX + a] & 5) hit++; } if (hit > 2) { d = r; break; } }
  return { d, n, t, zc };
}
function holster(M, id, sl, yh) { // 回傳 P 座標：槍的矩陣、槍套幾何
  const bk = bake(id), sil = silhouette(bk), L = Math.max(0.1, bk.fmax), tuck = sl.tuck, W2 = waistDist(M, sl.ps, yh - sl.drop - (tuck ? 0.02 : L), yh + 0.03, tuck ? 0.03 : 0.035), n = W2.n, tf = W2.t.clone().multiplyScalar(W2.t.z >= 0 ? 1 : -1);
  if (sl.rev) tf.negate();
  const F = new V3(0, -1, 0).addScaledVector(tf, -(sl.cant || 0.12)).normalize(), Uv = tf.clone().addScaledVector(F, -tf.dot(F)).normalize(), Sv = new V3().crossVectors(F, Uv), dir = Sv.dot(n) > 0 ? 1 : -1;
  let sMin = 9, sMax = -9; for (let i = 0; i < sil.cf.length; i++) { if (sil.cf[i] < 0) continue; sMin = Math.min(sMin, sil.cl[i] * dir, sil.ch[i] * dir); sMax = Math.max(sMax, sil.cl[i] * dir, sil.ch[i] * dir); }
  const pe = M.jT.Bip01_Pelvis, off = tuck ? W2.d - (sMin + sMax) / 2 - 0.006 : W2.d + 0.0085 - sMin, R = new M4().makeBasis(F, Uv, Sv).multiply(new M4().makeBasis(bk.f, bk.u, bk.s).transpose());
  R.setPosition(n.x * off - pe.x, yh - sl.drop - pe.y + (tuck ? 0.0 : 0.005), W2.zc + n.z * off - pe.z);
  const it = { sil, bk, R }, fab = new Batch(), hard = new Batch(), res = { id, bk, R, n, c: new V3(n.x * (W2.d + 0.004) - pe.x, yh - sl.drop - 0.04 - pe.y, W2.zc + n.z * (W2.d + 0.004) - pe.z) }; // n 朝外的方向、c 貼著身體那面的中心
  if (!tuck) { const HC = 0x18191b; sheathGeo(hard, it, Math.min(0.045, L * 0.25), HC); // 槍套（硬殼）
    const c = new V3(n.x * (W2.d + 0.005), 0, W2.zc + n.z * (W2.d + 0.005)), bt = new V3(0, 1, 0).cross(n).normalize(), y0 = yh + 0.024, y1 = yh - sl.drop - 0.06;
    fab.setM(new M4().makeBasis(bt, new V3(0, 1, 0), n).setPosition(c.x - pe.x, (y0 + y1) / 2 - pe.y, c.z - pe.z)); fab.pbr(0.85, 0, 0); fab.box(0, 0, 0, 0.036, y0 - y1, 0.005, { color: 0x202224 }); fab.box(0, y0 - (y0 + y1) / 2 - 0.02, 0.005, 0.05, 0.046, 0.004, { color: 0x26292b }); fab.setM(null); // 背板、套在腰帶上的環
    hard.pbr(0.4, 0.3, 0); hard.setM(new M4().makeBasis(bt, new V3(0, 1, 0), n).setPosition(c.x + n.x * 0.004 - pe.x, yh - pe.y, c.z + n.z * 0.004 - pe.z)); hard.box(0, 0.012, 0.004, 0.01, 0.01, 0.003, { color: 0x3a3c3e }); hard.box(0, -0.012, 0.004, 0.01, 0.01, 0.003, { color: 0x3a3c3e }); hard.setM(null);
    res.fab = weld(fab.geo()); res.hard = weld(hard.geo()); }
  return res;
}
GR.holster = holster;

/* ---------- 日輪刀掛在身上的地方（blades.js 用） ----------
   左腰、右腰各一把，掛在骨盆座標 P（跟槍套一樣，跑步時跟著骨盆轉）。位置不是寫死的：
   走、跑、蹲的時候大腿、屁股會擺到多外面（從量身體的格子 M.VP 來），背包、背上每一把武器（火箭筒的尾巴垂在右腰後面）、槍套也先填進格子，
   再試幾千種「插在腰的哪裡、往下斜多少、往外張多少」，挑不碰到東西又最自然的。 */
const OB = { X0: -0.56, Y0: -1.1, Z0: -0.86, C: 0.02, NX: 56, NY: 90, NZ: 64 };
const oIdx = (x, y, z) => { const a = Math.floor((x - OB.X0) / OB.C), b = Math.floor((y - OB.Y0) / OB.C), c = Math.floor((z - OB.Z0) / OB.C); return a < 0 || b < 0 || c < 0 || a >= OB.NX || b >= OB.NY || c >= OB.NZ ? -1 : (b * OB.NZ + c) * OB.NX + a; };
/* 拿刀的架式：上半身比骨盆多轉的角度（往右、往左；實際量過 12～20 度），火箭筒的尾巴會跟著甩 */
const TWIST = GR.TWIST = [[0, 0, 0]];
const STANCE = { h: 0.499, arms: [[[-0.205, 0.27, 0.142], [-0.05, 0.25, 0.35], [-0.045, 0.17, 0.397]], [[0.19, 0.238, 0.054], [0, 0.168, 0.208], [0.005, 0.09, 0.254]]] }; // 手肘、手腕、指節（骨盆座標，公尺；h＝量的那個人肩膀比骨盆高多少）
function* hipObst(S) { // 背包、武器、槍套掃過的格子：值越大越不能放
  const M = S.B.M, pp = S.B.pk.pp, pe = M.jT.Bip01_Pelvis, N = OB.NX * OB.NY * OB.NZ, A = new Float32Array(N), v = new V3(), C = [], col = (x, y, z0, z1) => { for (let z = z0; ; z += 0.018) { const q = Math.min(z, z1); C.push(x, y, q); if (q >= z1) break; } };
  for (let y = pp.yb; y <= pp.yt; y += 0.018) { const hw = pp.hw(y), zf = pp.zf(y); for (let x = -hw; x <= hw; x += 0.018) { const z0 = zf - pp.D(y) - pp.bul; C.push(x, y, z0, x, y, (z0 + zf) / 2, x, y, zf); } } yield;
  for (const it of S.back.list) { for (let i = 0; i < it.X.length; i++) if (it.Y[i] < pe.y + 0.35) col(it.X[i], it.Y[i], it.Zl[i], it.Zh[i]); yield; }
  const TPs = (M.TP || []).slice(), e = new THREE.Euler(), q0 = TPs[0] || { q: new Q4(), p: new V3(-pe.x, -pe.y, -pe.z) }; if (M.full) for (const t of TWIST) { e.set(t[0], t[1], t[2], 'YXZ'); TPs.push({ q: new Q4().setFromEuler(e).multiply(q0.q), p: q0.p, w: 1 }); }
  const B = new Uint8Array(N), nz = OB.NX, ny = OB.NX * OB.NZ, nb = [1, -1, nz, -nz, ny, -ny]; for (const t of TPs) { const m = new M4().compose(t.p, t.q, new V3(1, 1, 1)), k = m.elements; B.fill(0); let last = -1;
    for (let i = 0; i < C.length; i += 3) { const x = C[i], y = C[i + 1], z = C[i + 2], c = oIdx(k[0] * x + k[4] * y + k[8] * z + k[12], k[1] * x + k[5] * y + k[9] * z + k[13], k[2] * x + k[6] * y + k[10] * z + k[14]); if (c < 0 || c === last || B[c]) continue; last = c; B[c] = 1; if (A[c] < 1.6 * t.w) A[c] = 1.6 * t.w; for (const d of nb) { const j = c + d; if (j >= 0 && j < N && A[j] < 0.9 * t.w) A[j] = 0.9 * t.w; } } yield; }
  { const k = (M.shY - pe.y) / STANCE.h, c = OB.C, n = 3; for (const L of STANCE.arms) for (let j = 0; j + 1 < L.length; j++) for (let t = 0; t < 1; t += 0.08) { const x = U.lerp(L[j][0], L[j + 1][0], t) * k, y = U.lerp(L[j][1], L[j + 1][1], t) * k, z = U.lerp(L[j][2], L[j + 1][2], t) * k; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let d = -n; d <= n; d++) { const r = Math.hypot(a, b, d) * c; if (r > 0.055) continue; const q = oIdx(x + a * c, y + b * c, z + d * c), e = r > 0.042 ? 0.45 : 0.9; if (q >= 0 && A[q] < e) A[q] = e; } } yield; }
  for (const id in S.hol) { const h = S.hol[id], sil = h.bk.sil, f = h.bk.f, u = h.bk.u, s = h.bk.s; for (let i = 0; i < sil.cf.length; i++) for (let k = sil.cl[i]; ; k += 0.012) { const q = Math.min(k, sil.ch[i]); v.set(0, 0, 0).addScaledVector(f, sil.cf[i]).addScaledVector(u, sil.cu[i]).addScaledVector(s, q).applyMatrix4(h.R); const c = oIdx(v.x, v.y, v.z); if (c >= 0) { A[c] = 1.6; for (const d of nb) if (c + d >= 0 && c + d < N) A[c + d] = Math.max(A[c + d], 0.9); } if (q >= sil.ch[i]) break; } yield; }
  return A;
}
function latOf(M, side) { // 身體（軀幹、腿；含走、跑、蹲）在每個 (y, z) 最外側到哪裡
  const L = new Float32Array(VX.NY * VX.NZ).fill(-9), O = new Float32Array(L.length); for (let b = 0; b < VX.NY; b++) for (let c = 0; c < VX.NZ; c++) for (let a = 0; a < VX.NX; a++) if (M.VP[(b * VX.NZ + c) * VX.NX + a] & 5) L[b * VX.NZ + c] = Math.max(L[b * VX.NZ + c], side * (VX.X0 + (a + 0.5) * VX.C) + 0.004);
  for (let b = 0; b < VX.NY; b++) for (let c = 0; c < VX.NZ; c++) { const i = b * VX.NZ + c; let m = L[i]; if (m < 0) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const p = b + y, q = c + z; if (p >= 0 && q >= 0 && p < VX.NY && q < VX.NZ) m = Math.max(m, L[p * VX.NZ + q]); } O[i] = m; } return O; // 空格用旁邊的補起來
}
const HW = GR.HIPW = { arm: 0.05 };
function* hipSearch(S, side, A, PT) {
  const M = S.B.M, pe = M.jT.Bip01_Pelvis, yh = S.B.yh, VP = M.VP, L = latOf(M, side), D = Math.PI / 180, X = new V3(), Y = new V3(), Z = new V3(); let best = null; yield;
  for (const a0 of [0.85, 1.0, 1.15, 1.3, 1.45]) { const ps = a0 * side, W2 = waistDist(M, ps, yh - 0.02, yh + 0.05, 0.03), k = Math.round((ps + Math.PI) / TAU * S.B.belt.N), R0 = Math.max(W2.d, S.B.belt.R[k] + 0.004) + 0.0165; yield;
    for (const el of [16, 20, 24, 28, 33, 38, 45, 52, 60]) for (const sp of [0, 6, 12, 16, 20, 24, 30]) {
      const ce = Math.cos(el * D), se = Math.sin(el * D); Y.set(side * Math.sin(sp * D) * ce, -se, -Math.cos(sp * D) * ce); Z.set(0, -1, 0).addScaledVector(Y, Y.y).normalize(); X.crossVectors(Y, Z); // 刃朝上
      for (const dy of [0.012, 0.035, 0.06]) for (const ex of [0, 0.012, 0.026, 0.042]) {
        const r = R0 + ex, px = W2.n.x * r - pe.x, py = yh + dy - pe.y, pz = W2.zc + W2.n.z * r - pe.z;
        let c = (el > 22 ? 3 : 0.5) * ((el - 22) / 10) ** 2 + 1.3 * ((sp - 16) / 8) ** 2 + 0.25 * ((a0 - 1.1) / 0.2) ** 2 + 0.5 * ex / 0.012 + 0.15 * ((dy - 0.035) / 0.025) ** 2, bo = 0, ge = 0, am = 0; if (best && c >= best.cost) continue;
        for (let i = 0; i < PT.length; i += 4) { const a = PT[i], b = PT[i + 1], d = PT[i + 2], w = PT[i + 3], x = px + X.x * a + Y.x * b + Z.x * d, y = py + X.y * a + Y.y * b + Z.y * d, z = pz + X.z * a + Y.z * b + Z.z * d;
          const vb = Math.floor((y - VX.Y0) / VX.C), vc = Math.floor((z - VX.Z0) / VX.C); if (vb >= 0 && vc >= 0 && vb < VX.NY && vc < VX.NZ) { const q = L[vb * VX.NZ + vc] - side * x; if (q > 0) { const e = Math.min(q, 0.05) / 0.02 * w; bo += e; c += e; } const va = Math.floor((x - VX.X0) / VX.C); if (va >= 0 && va < VX.NX && VP[(vb * VX.NZ + vc) * VX.NX + va] & 2) { c += HW.arm * w; am += w; } }
          const oi = oIdx(x, y, z); if (oi >= 0 && A[oi]) { const e = A[oi] * w; ge += e; c += e; }
          if (best && c >= best.cost) break; }
        if (!best || c < best.cost) best = { cost: c, body: bo, gear: ge, arm: am, ps: a0, el, sp, dy, ex, p: new V3(px, py, pz), q: new Q4().setFromRotationMatrix(new M4().makeBasis(X, Y, Z)) }; } } yield; }
  return best;
}
/* 腰帶上的織帶環：把鞘和腰帶圈在一起（不然刀像浮在腰旁邊） */
function bladeFrog(S, hip) {
  const fab = new Batch(), B = S.B, pe = B.M.jT.Bip01_Pelvis, yh = B.yh - pe.y, KS = G.blades.KS, bt = B.belt, col = shade(B.col, 0.62); fab.pbr(0.85, 0, 0);
  for (const sp of hip) { const C = new V3(), at = y => C.set(0, y, KS.sori * ((y - KS.y0) / KS.L) ** 2).applyQuaternion(sp.q).add(sp.p); let y0 = 0.03; while (y0 < 0.16 && at(y0).y > yh) y0 += 0.004; at(y0); sp.loop = y0;
    const cx = C.x + pe.x, cz = C.z + pe.z - bt.zc, ps = Math.atan2(cx, cz), n = new V3(Math.sin(ps), 0, Math.cos(ps)), rc = Math.hypot(cx, cz), Rb = bt.R[U.clamp(Math.round((ps + Math.PI) / TAU * bt.N), 0, bt.N)], thin = new V3(1, 0, 0).applyQuaternion(sp.q), an = Math.abs(thin.dot(n));
    const r0 = Rb - 0.003, r1 = rc + 0.0145 * an + 0.02 * Math.sqrt(1 - an * an) + 0.0015, hh = Math.max(0.0225, 0.0205 / Math.cos(sp.el * Math.PI / 180) + 0.0015), cy = C.y, rr = 0.008, P = [], NN = [];
    const pt = (r, y) => new V3(n.x * r - pe.x, y, bt.zc + n.z * r - pe.z), nn = (a, b) => new V3(n.x * a, b, n.z * a).normalize();
    for (const [r, y, a0] of [[r0 + rr, cy - hh + rr, 1], [r0 + rr, cy + hh - rr, 0.5], [r1 - rr, cy + hh - rr, 0], [r1 - rr, cy - hh + rr, -0.5]]) for (let k = 0; k <= 4; k++) { const a = (a0 + 0.5 - k / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a); P.push(pt(r + c * rr, y + s * rr)); NN.push(nn(c, s)); }
    P.push(P[0].clone()); NN.push(NN[0].clone()); sweepBand(fab, P, NN, 0.03, 0.0026, col, 0.012);
    fab.setM(new M4().makeBasis(new V3(0, 1, 0).cross(n).normalize(), new V3(0, 1, 0), n).setPosition(pt(r1 + 0.0035, cy + hh * 0.45))); fab.pbr(0.35, 0.8, 0); fab.box(0, 0, 0, 0.011, 0.011, 0.003, { color: 0x8c8a80 }); fab.setM(null); fab.pbr(0.85, 0, 0); } // 壓釦
  return weld(fab.geo());
}
function* bladeSpots(S) { const BL = G.blades; if (!BL || !BL.wearPts) return null; const PT = BL.wearPts(), A = yield* hipObst(S), l = yield* hipSearch(S, 1, A, PT), r = yield* hipSearch(S, -1, A, PT); yield; const lat = [latOf(S.B.M, 1)]; yield; lat.push(latOf(S.B.M, -1)); yield; return { hip: [l, r], frog: [bladeFrog(S, [l]), bladeFrog(S, [r])], lat }; }
GR.bladeSpots = bladeSpots;
/* 斜揹在背包最外面的那一把：兩道織帶繞過鞘、往下綁到背包（或背包外面的火箭筒） */
GR.backBlade = S => { const b = S.back.blade; if (b && !b.strap) b.strap = GR.bladeStrap(S, null, b); return b; };
GR.bladeStrap = function (S, drawn, sp) {
  const fab = new Batch(), KS = G.blades.KS, A = new V3(0, 0, 1).applyQuaternion(sp.q), O = new V3(1, 0, 0).applyQuaternion(sp.q); if (O.z > 0) O.negate();
  const at = y => { const t = (y - KS.y0) / KS.L; return { hx: U.lerp(0.0136, 0.0113, t) + 0.0012, hz: U.lerp(0.0198, 0.0163, t) + 0.0012, C: new V3(0, y, KS.sori * t * t + 0.0012 * t).applyQuaternion(sp.q).add(sp.p) }; };
  const foot = (q, s) => { const e = q.C.clone().addScaledVector(A, s * (q.hz + 0.001)), h = GR.outerAt(S, drawn, e.x + A.x * s * 0.006, e.y + A.y * s * 0.006, sp.H0); return [e, h > 1 ? 0.4 : Math.max(0.006, h - e.z + 0.004)]; };
  /* 綁在底下有東西靠著的地方（帶子越短越好）；下緒打結的那一段不綁 */
  const L = []; for (let y = 0.055; y <= 0.68; y += 0.0125) { if (y > 0.1 && y < 0.285) continue; const q = at(y); L.push([y, Math.max(foot(q, -1)[1], foot(q, 1)[1])]); }
  let ys = [0.3, 0.52], bc = 1e9; for (const a of L) for (const b of L) { if (b[0] - a[0] < 0.17) continue; const c = Math.max(a[1], b[1]) + 0.4 * (a[1] + b[1]) + 0.04 * Math.abs(a[0] - 0.3) - 0.02 * Math.min(0.3, b[0] - a[0]); if (c < bc) { bc = c; ys = [a[0], b[0]]; } } sp.tie = ys.map(y => [y, Math.max(foot(at(y), -1)[1], foot(at(y), 1)[1])]);
  for (const y of ys) { const { C, hx, hz } = at(y), P = [], NN = [], leg = s => { const [e, d] = foot({ C, hz }, s); e.z += Math.min(d, 0.085); return e; };
    P.push(leg(-1)); NN.push(A.clone().negate()); for (let k = 0; k <= 12; k++) { const a = Math.PI * (1 - k / 12), c = Math.cos(a), s = Math.sin(a); P.push(C.clone().addScaledVector(A, Math.sign(c) * Math.pow(Math.abs(c), 0.8) * hz).addScaledVector(O, Math.pow(s, 0.8) * hx)); NN.push(A.clone().multiplyScalar(c * hx).addScaledVector(O, s * hz).normalize()); } P.push(leg(1)); NN.push(A.clone());
    sweepBand(fab, P, NN, 0.024, 0.0022, shade(S.B.col, 0.7), 0.012); }
  return weld(fab.geo());
};
GR.fabMat = () => mats().fab;
/* 坐下、躺下、倒地時：腰上兩把解下來，並排平放在背包旁邊（人的另一邊）。i：第幾把、hilt：柄還在不在鞘上 */
GR.layBlade = function (r, i, hilt) {
  const D = r.drop.userData, k = i + (hilt ? 'h' : 's'); if (D[k]) return D[k]; const pp = r.S.B.pk.pp, s = D.side || 1, h0 = hilt ? 0.041 : 0.0145, tl = hilt ? 0.0346 : 0, yw = (i ? -0.05 : 0.03) * s;
  const Y = new V3(Math.sin(yw) * Math.cos(tl), -Math.cos(yw) * Math.cos(tl), Math.sin(tl)), Z = new V3(s, 0, 0).addScaledVector(Y, -s * Y.x).normalize(), X = new V3().crossVectors(Y, Z);
  return (D[k] = { p: new V3(s * (pp.hw(-0.1) + 0.12 + i * 0.1), 0.24 + i * 0.05, D.z1 + 0.005 - h0), q: new Q4().setFromRotationMatrix(new M4().makeBasis(X, Y, Z)) });
};
/* 換地方（背包放到地上、刀解下來、再背起來）：0.35 秒滑過去，不是一瞬間跳過去 */
const SLIDE = new Map(), ZERO = new V3(), IDEN = new Q4();
GR.slide = function (o, par, p1, q1, snap) {
  if (o.parent !== par) { let live = false; for (let q = o.parent; q; q = q.parent) if (q === G.scene) live = true;
    if (live && !snap) { o.updateWorldMatrix(true, false); par.updateWorldMatrix(true, false); const m = new M4().copy(par.matrixWorld).invert().multiply(o.matrixWorld); par.add(o); m.decompose(o.position, o.quaternion, new V3()); o.scale.set(1, 1, 1); } else { par.add(o); snap = true; } }
  if (snap || o.position.distanceTo(p1) > 2.6) { SLIDE.delete(o); o.position.copy(p1); o.quaternion.copy(q1); return; }
  SLIDE.set(o, { p0: o.position.clone(), q0: o.quaternion.clone(), p1, q1, t: 0 });
};
function slideTick(dt) { for (const [o, s] of SLIDE) { s.t = Math.min(1, s.t + (dt || 0) / 0.35); const e = s.t * s.t * (3 - 2 * s.t); o.position.lerpVectors(s.p0, s.p1, e); o.quaternion.copy(s.q0).slerp(s.q1, e); if (s.t >= 1) SLIDE.delete(o); } }

/* ---------- 掛在骨頭上：anchor 的座標＝站好時跟人同方向、原點在骨頭、公尺 ---------- */
function anchor(inst, M, bone) {
  const b = inst.inner.getObjectByName(bone), j = M.J[bone]; if (!b || !j) return null;
  const g = new THREE.Group(); g.name = 'gear:' + bone; g.quaternion.copy(j.q).invert(); g.scale.setScalar(1 / j.s); b.add(g); return g;
}
GR.anchor = anchor;

/* ---------- 背景工作：量身體 → 做背包 → 烘武器 → 排位置，一格只做幾毫秒 ---------- */
const JOBS = [], SP = '@@'; // 組合人物的名字裡有 |，快取的鍵用別的字元隔開
function job(key, gen) { let j = JOBS.find(q => q.key === key); if (!j) { j = { key, gen }; JOBS.push(j); } return j; }
function runJobs(budget) {
  if (!JOBS.length) return; const t0 = performance.now(), LK = G.looks, so = LK && LK.skirtOff; if (LK) LK.skirtOff = true; // 量身體時裙子的布料模擬先停
  try { while (JOBS.length && performance.now() - t0 < budget) { const j = JOBS[0]; let r; const t1 = GR.log && performance.now(); try { r = j.gen.next(); if (GR.log) { j.n = (j.n || 0) + 1; GR.log.push([Math.round(performance.now() - t1), j.key.slice(-24), j.n]); } } catch (e) { GR.err = e; console.warn('gear', j.key, e); JOBS.shift(); BAD.add(j.key); continue; } if (r.done) JOBS.shift(); } }
  finally { if (LK) LK.skirtOff = so; }
}
const BAD = new Set();
GR.flush = () => { let n = 0; while (JOBS.length && n++ < 4000) runJobs(1000); }; // 自我測試：一次做完
function* getM(av, full) { const k = av.name + (full ? SP + 'F' : SP + 'L'), have = GR.M[k] || (full ? null : GR.M[av.name + SP + 'F']); if (have) return have; return (GR.M[k] = yield* measureGen(av, full)); }
const BASE = {}, SETS = {};
/* 這個人的背包、肩帶、腰帶（跟帶什麼武器無關） */
function* baseOf(av, col) {
  const k = av.name + SP + col; if (BASE[k]) return BASE[k];
  const M = yield* getM(av, true), pk = buildPack(M, col); yield; pk.fab = weld(pk.fab); yield; pk.hard = weld(pk.hard); yield;
  const st = yield* strapsGen(M, pk.pp, col); yield; const bl = beltGeo(M, pk.pp, col); yield;
  const rig = (x, y, z) => y > pk.pp.yt + 0.02 ? 0 : (pk.pp.zf(y) + 0.02 - z) / 0.03, pel = { fallback: M.BN.Bip01_Pelvis }, sk = {};
  for (const [nm, b, o, mk] of [['sf', st.fab, { rigid: rig }, 'fab'], ['sh', st.hard, { rigid: rig }, 'hard'], ['bf', bl.fab, pel, 'fab'], ['bh', bl.hard, pel, 'hard']]) { const g = weld(b.geo()); yield; yield* skinGen(g, M, o); sk[nm] = { g, mk }; yield; }
  return (BASE[k] = { M, pk, sk, yh: bl.yh, belt: { R: bl.R, zc: bl.zc, N: bl.N }, col, av });
}
function* setOf(av, ids, col) {
  const k = av.name + SP + col + '|' + ids.join(','); if (SETS[k]) return SETS[k];
  const B = yield* baseOf(av, col), back = yield* buildBack(B.M, B.pk, ids, col), hol = {};
  for (const id of ids) if (HSLOT[id]) { bake(id); yield; hol[id] = holster(B.M, id, HSLOT[id], B.yh); yield; }
  const ks = Object.keys(SETS); if (ks.length > 8) dropSet(ks[0]);
  if (!B.H0) { B.H0 = bodyHeight(B.M); yield; for (const g of [B.pk.fab, B.pk.hard]) yield* rasterGeo(B.H0, g); yield; } const S = { B, back, hol, ids, k, sink: {} }; S.blade = yield* bladeSpots(S); yield; if (back.blade) { const s = sashGeo(B.M, B.pk, back.blade); yield; if (s) { const pp = B.pk.pp; yield* skinGen(s, B.M, { rigid: (x, y, z) => y > pp.yt + 0.004 ? U.clamp((pp.zf(pp.yt - 0.05) + 0.02 - z) / 0.05, 0, 1) : (pp.zf(U.clamp(y, pp.yb, pp.yt)) + 0.025 - z) / 0.04 }); S.sash = s; } yield; } armThick(B.M, 'L'); yield; armThick(B.M, 'R'); yield; return (SETS[k] = S);
}
function dropSet(k) { const S = SETS[k]; delete SETS[k]; if (!S || pr && pr.S === S) return; for (const it of S.back.list) for (const q of ['fab', 'hard']) if (it.dress[q]) it.dress[q].dispose(); for (const id in S.hol) for (const q of ['fab', 'hard']) if (S.hol[id][q]) S.hol[id][q].dispose(); if (S.blade) S.blade.frog.forEach(f => f.dispose()); if (S.sash) S.sash.dispose(); }
/* 換衣服會一直產生新的組合人物：丟掉已經不存在的 */
function prune() { const PA = PP.avs; for (const k in GR.M) { const n = k.split(SP)[0]; if (!PA[n]) delete GR.M[k]; } for (const k in BASE) { const n = k.split(SP)[0]; if (!PA[n]) { const b = BASE[k]; b.pk.fab.dispose(); b.pk.hard.dispose(); for (const q in b.sk) b.sk[q].g.dispose(); delete BASE[k]; } } for (const k in SETS) if (!PA[k.split(SP)[0]]) dropSet(k); for (const k in NSET) if (!PA[k.split(SP)[0]]) delete NSET[k]; BAD.clear(); /* 剛剛失敗的（模型還沒好）過一陣子再試 */ }

/* ---------- 主角 ---------- */
const COLS = { jie: 0, mei: 5, xiong: 2, hao: 1, wen: 3 };
GR.colOf = () => { const id = PL().char; return PACKC[COLS[id] || 0]; };
GR.ids = () => WORDER.filter(w => w !== 'fist' && PL().weapons[w] && !WEAPONS[w].blade); /* 日輪刀插在自己的刀鞘裡：左腰、右腰、背後（blades.js） */
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = !lite(); o.receiveShadow = false; return o; };
/* 腰上掛了刀：站、走、跑的時候手臂往外張一點，手和袖子才不會穿過刀柄、刀鞘。
   照這個人手臂的粗細、刀的位置，每一格算要張多少（在動作捕捉之後、拿武器的手定位之前加上去） */
const ARMJ = ['Forearm', 'Hand', 'Finger2', 'Finger22'], ARMT = [1 / 6, 0.5, 5 / 6], AK = 0.5, AN = Math.sqrt(1 + AK * AK);
function armThick(M, side) { // 前臂、手掌、手指：往身體那一側有多厚（含袖子），站好的時候量
  const k = 'aT' + side; if (M[k]) return M[k]; const s = side === 'L' ? 1 : -1, P = ARMJ.map(n => { const j = M.J['Bip01_' + side + '_' + n]; return j && j.p.clone().sub(M.s2p); }), out = [];
  for (let q = 0; q < 3; q++) { const a = P[q], b = P[q + 1], r = [0.018, 0.018, 0.018]; out.push(r); if (!a || !b) continue; const d = b.clone().sub(a), L = d.length() || 1; d.multiplyScalar(1 / L);
    for (let i = 0; i < M.NV; i++) { if (M.FC[i] !== 1) continue; const x = M.FP[i * 3] - a.x, y = M.FP[i * 3 + 1] - a.y, z = M.FP[i * 3 + 2] - a.z, t = x * d.x + y * d.y + z * d.z; if (t < 0 || t > L) continue; const ex = x - d.x * t; if (Math.hypot(ex, y - d.y * t, z - d.z * t) > 0.11) continue; const c = Math.min(2, Math.floor(t / L * 3)); if (-s * ex > r[c]) r[c] = -s * ex; } }
  return (M[k] = out);
}
const AO = { M: new M4(), P: [new V3(), new V3(), new V3(), new V3()], S: new V3(), I: new M4(), U: new V3(), Q: new Q4(), R: new Q4(), W: new Q4() };
const ARMR = [0.036, 0.034, 0.024];
function armNeed(r, side, lt) { // 手臂現在這個姿勢，要再往外張多少才不會碰到這一邊的刀
  const A = r.arm[side], i = side === 'L' ? 0 : 1, s = i ? -1 : 1, H = G.blades && G.blades.hip, o = H && H.objs && H.objs[i]; if (!o || o.par !== r.gH[i] || !o.g.visible || r.drop) return 0; let need = 0;
  A.j[3].updateWorldMatrix(true, false); for (let k = 0; k < 4; k++) AO.P[k].setFromMatrixPosition(A.j[k].matrixWorld).applyMatrix4(AO.I); AO.S.setFromMatrixPosition(A.up.matrixWorld).applyMatrix4(AO.I);
  const p = r.S.blade.hip[i].p, Y = A.Y, m2 = Y.y * Y.y + Y.z * Y.z, y0 = o.hilt.visible ? -0.255 : 0;
  for (let q = 0; q < 3; q++) for (let c = 0; c < 3; c++) { const a = AO.P[q], b = AO.P[q + 1], t = ARMT[c], ax = a.x + (b.x - a.x) * t, ay = a.y + (b.y - a.y) * t, az = a.z + (b.z - a.z) * t, u = U.clamp(((ay - p.y) * Y.y + (az - p.z) * Y.z) / m2, y0, 0.765), d = Math.hypot(ay - p.y - Y.y * u, az - p.z - Y.z * u) / 0.066; if (d >= 1) continue; // 從側面看沒有疊到
    const xs = s * (p.x + Y.x * u), e = xs + ((Math.abs(u) < 0.02 ? 0.034 : 0.0145) + Math.max(A.T[q][c], lt ? ARMR[q] : 0) + 0.012) * Math.sqrt(1 - d * d) - s * ax; if (e <= 0 || s * ax < xs - (az > 0.1 ? 0.055 : 0.09)) continue; /* 手在肚子前面（刀的裡面）：不推 */
    need = Math.max(need, e / Math.max(0.12, (AK * (az - AO.S.z) - (ay - AO.S.y)) / AN)); }
  return Math.min(0.42, need);
}
function armOut(r, dt, late) { // late：蹲、跳、落地這些用程式擺的姿勢，手臂是動作捕捉之後才擺的，要在擺好以後再讓一次
  const inst = r.inst, st = late ? inst.armOut2 || (inst.armOut2 = { L: 0, R: 0 }) : inst.armOut || (inst.armOut = { L: 0, R: 0 }), k = 1 - Math.exp(-22 * (dt || 0)), o = late ? late.po || {} : null, wk = late && late.heldId && WEAPONS[late.heldId] && WEAPONS[late.heldId].blade && !(o.attack > 0) && !(G.bladefx && G.bladefx.tpW > 0.02), pr = late ? wk ? 1 : inst.wU || 0 : 0; /* wk：一手拿刀走路、跑步，手腕是最後才轉的 */
  if (late && pr < 0.02 && st.L < 0.003 && st.R < 0.003) return;
  for (const side of ['L', 'R']) { const A = r.arm[side], i = side === 'L' ? 0 : 1, s = i ? -1 : 1; if (r.drop) { st[side] = 0; continue; } r.gH[i].updateWorldMatrix(true, false); AO.I.copy(r.gH[i].matrixWorld).invert(); const turn = a => { r.gP.getWorldQuaternion(AO.Q); AO.U.set(0, AK / AN, 1 / AN).applyQuaternion(AO.Q); AO.R.setFromAxisAngle(AO.U, s * a); A.up.parent.getWorldQuaternion(AO.W); A.up.quaternion.premultiply(AO.W).premultiply(AO.R).premultiply(AO.W.invert()); };
    const W0 = late && late.heldId && WEAPONS[late.heldId], free = !late || pr > 0.02 && !(o.attack > 0 && !(W0 && W0.melee && !W0.blade)) && !(o.batUp > 0.01) && !(W0 && W0.heavy) && !o.aim && !o.hands && !(o.ledge && r.boat) && !(o.swim >= 0) && !(o.climb > 0) && !o.carry, G1 = late && !i ? 0 : late && W0 && late.heldId !== 'fist' && inst.tpGun && inst.tpGun.visible ? inst.tpGun : null, HB = G1 && inst.bones.handR, need = free ? armNeed(r, side, late) : 0; if (late) (r.free || (r.free = [false, false]))[i] = free; st[side] += (need - st[side]) * (need > st[side] ? k : 1 - Math.exp(-(late && !(free && pr > 0.5) ? 7 : 0.5) * (dt || 0))); if (st[side] < 0.003) continue; if (HB) { HB.updateWorldMatrix(true, false); AO.M.copy(HB.matrixWorld).invert(); } turn(st[side]);
    for (let n = 0; n < 2; n++) { const m = free ? armNeed(r, side, late) : 0; if (m < 0.012) break; const a = Math.min(m, (late ? 9 : 3) * (dt || 0), 0.45 - st[side]); if (a <= 0) break; st[side] += a; turn(a); }
    if (HB) { HB.updateWorldMatrix(true, false); G1.updateWorldMatrix(true, false); const m = new M4().multiplyMatrices(HB.matrixWorld, AO.M).multiply(G1.matrixWorld); m.premultiply(new M4().copy(G1.parent.matrixWorld).invert()); m.decompose(G1.position, G1.quaternion, G1.scale); } } // 手上的東西跟著手走
}
/* 接在這個人的動作捕捉後面。每一格都先還原成動作捕捉的角度：動作捕捉的角度沒變時 three.js 不會重寫骨頭，
   疊上去的轉胯、轉頭會一格一格越加越多（揮刀時骨盆突然轉一百多度，腰上的刀跟著甩到前面） */
function armHook(r) {
  const mx = r.inst.mixer; if (!mx || !r.S.blade) return; r.arm = {}; for (const side of ['L', 'R']) { const j = ARMJ.map(n => r.inst.inner.getObjectByName('Bip01_' + side + '_' + n)), up = r.inst.inner.getObjectByName('Bip01_' + side + '_UpperArm'); if (!up || j.some(b => !b)) { r.arm = null; return; } r.arm[side] = { up, j, T: armThick(r.M, side), Y: new V3(0, 1, 0).applyQuaternion(r.S.blade.hip[side === 'L' ? 0 : 1].q) }; }
  const BS = new Set(); for (const k in r.inst.bones) { const b = r.inst.bones[k]; if (b && b.isBone) BS.add(b); } for (const n of ['L_Foot', 'R_Foot', 'L_UpperArm', 'R_UpperArm']) { const b = r.inst.inner.getObjectByName('Bip01_' + n); if (b) BS.add(b); } const BL2 = [...BS], Q0 = BL2.map(b => b.quaternion.clone());
  let has = false; mx.update = function (dt) { if (has) for (let i = 0; i < BL2.length; i++) BL2[i].quaternion.copy(Q0[i]); THREE.AnimationMixer.prototype.update.call(this, dt); for (let i = 0; i < BL2.length; i++) Q0[i].copy(BL2[i].quaternion); has = true; try { armOut(r, dt); } catch (e) { if (!GR.err) { GR.err = e; console.warn('gear arm', e); } } return this; };
}
function attachSet(inst, S) {
  const M = S.B.M, mt = mats(), r = { inst, S, objs: [], items: {}, hol: {}, M };
  const gT = anchor(inst, M, 'Bip01_Spine2'), gP = anchor(inst, M, 'Bip01_Pelvis'); if (!gT || !gP) return null; r.objs.push(gT, gP); r.gT = gT; r.gP = gP;
  if (S.blade) { r.gH = [0, 1].map(i => { const h = new THREE.Group(), f = mesh(S.blade.frog[i], mt.fab); h.name = 'gear:hip' + i; f.name = 'gear:frog'; f.castShadow = false; h.add(f); gP.add(h); return h; }); }
  r.back = new THREE.Group(); r.back.name = 'gear:back'; gT.add(r.back); r.pack = new THREE.Group(); r.pack.add(mesh(S.B.pk.fab, mt.fab), mesh(S.B.pk.hard, mt.hard)); r.back.add(r.pack);
  r.skins = {}; for (const k in S.B.sk) { const q = S.B.sk[k], m = skinnedMesh(inst, M, q.g, mt[q.mk]); if (!m) continue; m.castShadow = !lite() && q.mk === 'fab'; r.skins[k] = m; r.objs.push(m); }
  if (S.sash) { const m = skinnedMesh(inst, M, S.sash, mt.fab); if (m) { m.name = 'gear:sash'; m.castShadow = !lite(); r.sash = m; r.objs.push(m); } }
  for (const it of S.back.list) { const g = new THREE.Group(), w = mesh(it.bk.geo, mt.gun); g.name = 'gear:' + it.id; w.matrixAutoUpdate = false; w.matrix.copy(it.R); g.add(w); if (it.dress.fab) { const d = mesh(it.dress.fab, mt.fab); d.castShadow = false; g.add(d); } if (it.dress.hard) { const d = mesh(it.dress.hard, mt.hard); d.castShadow = false; g.add(d); } r.back.add(g); r.items[it.id] = { g, gun: w, it }; }
  for (const id in S.hol) { const h = S.hol[id], g = new THREE.Group(), w = mesh(h.bk.geo, mt.gun); g.name = 'gear:' + id; w.matrixAutoUpdate = false; w.matrix.copy(h.R); g.add(w); if (h.fab) g.add(mesh(h.fab, mt.fab)); if (h.hard) g.add(mesh(h.hard, mt.hard)); gP.add(g); r.hol[id] = { g, gun: w, h, home: gP }; }
  GR.rigs.add(r); armHook(r); return r;
}
/* 腰上兩把刀會讓：手、前臂、背後火箭筒的尾巴、背包的底角碰過來時，刀以腰帶上的織帶環為軸被推開（環有一點點鬆，也會跟著移），東西走了再慢慢擺回去。
   推的時候不可以壓進大腿、屁股（用量身體時記下的最外側）。背後的東西從哪一邊碰到，看站好的時候刀在它的哪一邊：上半身轉得很快、整支穿過去也推得回來 */
const HY = [-0.255, -0.17, -0.085, 0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.765], HR = [0.016, 0.016, 0.016, 0.024, 0.0175, 0.0175, 0.017, 0.017, 0.0165, 0.0165, 0.016, 0.016, 0.0155];
const HANDS = [['Forearm', 'Hand', 0.044, 0.034], ['Hand', 'Finger2', 0.032, 0.034], ['Finger2', 'Finger22', 0.024, 0.018], ['Finger0', 'Finger02', 0.02, 0.016], ['Finger4', 'Finger42', 0.02, 0.015]];
const HS = { I: new M4(), T: new M4(), J: new M4(), ct2: new V3(), P: HY.map(() => new V3()), W: new V3(), X: new V3(), q: new Q4(), n0: new V3(), c0: new V3(), t: new V3(), e: new V3(), cs: new V3(), ct: new V3(), ds: new V3(), dt: new V3(), ax: new V3(), tg: new V3(), I0: 0.012, max: 0.72 };
function hipTail(S) { // 背後垂到腰附近的東西：每一件一條中心線（T 座標：x、y、z、半徑），直的地方併成一段
  const pe = S.B.M.jT.Bip01_Pelvis, pp = S.B.pk.pp, out = [], C = 0.032;
  for (const it of S.back.list) { const m = new Map(); for (let i = 0; i < it.X.length; i++) { if (it.Y[i] > pe.y + 0.36) continue; const k = Math.floor(it.Y[i] / C); let e = m.get(k); if (!e) m.set(k, e = [9, -9, 9, -9]); e[0] = Math.min(e[0], it.X[i]); e[1] = Math.max(e[1], it.X[i]); e[2] = Math.min(e[2], it.Zl[i]); e[3] = Math.max(e[3], it.Zh[i]); }
    const ks = Array.from(m.keys()).sort((a, b) => b - a), A = ks.map(k => { const e = m.get(k), w = e[1] - e[0], d = e[3] - e[2]; return [(e[0] + e[1]) / 2, (k + 0.5) * C, (e[2] + e[3]) / 2, Math.max(0.014, Math.min(w, d) / 2), w, d]; }); if (!A.length) continue;
    const L = []; let a = 0; L.push(A[0]); for (let b = 2; b <= A.length; b++) { let ok = b < A.length; if (ok) for (let c = a + 1; c < b; c++) { const t = (c - a) / (b - a), p = A[a], q = A[b], r = A[c]; if (Math.hypot(p[0] + (q[0] - p[0]) * t - r[0], p[2] + (q[2] - p[2]) * t - r[2]) > 0.008 || Math.abs(p[3] + (q[3] - p[3]) * t - r[3]) > 0.007) { ok = false; break; } } if (!ok) { a = b - 1; if (a) L.push(A[a]); } }
    out.push({ id: it.id, sheath: !!it.slot.sheath, L: L.map(q => q.slice(0, 4)) }); }
  const y = pp.yb + 0.055, hw = pp.hw(y) - 0.045, z0 = pp.zf(y) - 0.045, z1 = pp.zf(y) - pp.D(y) + 0.045; for (const s of [1, -1]) out.push({ id: null, L: [[s * hw, y, z0, 0.05], [s * hw, y, z1, 0.05]] }); // 背包底下兩個角
  return out;
}
function segseg(p1, q1, p2, q2, F) { // 兩條線段最近的兩個點：F.cs、F.ct；回傳在障礙那條線的哪裡（0～1）
  const dx = q1.x - p1.x, dy = q1.y - p1.y, dz = q1.z - p1.z, ex = q2.x - p2.x, ey = q2.y - p2.y, ez = q2.z - p2.z, rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z, a = dx * dx + dy * dy + dz * dz, e = ex * ex + ey * ey + ez * ez, f = ex * rx + ey * ry + ez * rz; let s = 0, t = 0;
  if (e < 1e-10) { s = U.clamp(-(dx * rx + dy * ry + dz * rz) / a, 0, 1); } else { const c = dx * rx + dy * ry + dz * rz, b = dx * ex + dy * ey + dz * ez, den = a * e - b * b; s = den > 1e-12 ? U.clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = U.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = U.clamp((b - c) / a, 0, 1); } }
  F.cs.set(p1.x + dx * s, p1.y + dy * s, p1.z + dz * s); F.ct.set(p2.x + ex * t, p2.y + ey * t, p2.z + ez * t); F.s = s; F.tt = t; return F.cs.distanceTo(F.ct);
}
/* 刀（PT 裡的折線）和一條中心線最近的地方：F.b＝最近距離、F.R＝兩邊半徑相加、F.n＝推刀的方向；sg：背後的東西站好時在哪一邊（0＝照現在的方向推） */
function hipHit(PT, j0, L, sg, F, out) {
  let bd = 1e9, js = 0, ks = 0, s = 0, t = 0; const cs = HS.ds, ct = HS.dt;
  for (let k = 0; k + 1 < L.length; k++) for (let j = j0; j + 1 < PT.length; j++) { const d = segseg(PT[j], PT[j + 1], L[k], L[k + 1], F); if (d < bd) { bd = d; js = j; ks = k; s = F.s; t = F.tt; cs.copy(F.cs); ct.copy(F.ct); } }
  F.R = HR[js] + (HR[js + 1] - HR[js]) * s + L[ks].r + (L[ks + 1].r - L[ks].r) * t; F.c0.copy(cs); F.ct2.copy(ct); F.n0.subVectors(cs, ct); const end = ks === 0 && t < 0.02 || ks === L.length - 2 && t > 0.98 || js === j0 && s < 0.02 || js === PT.length - 2 && s > 0.98;
  if (sg && !end) { F.t.subVectors(PT[js + 1], PT[js]); F.e.subVectors(L[ks + 1], L[ks]); F.t.cross(F.e); const l = F.t.length(); if (l > 1e-5) { F.t.multiplyScalar(sg / l); const sd = F.n0.dot(F.t); F.n0.copy(F.t); return F.R - sd; } }
  if (bd > 1e-4) F.n0.multiplyScalar(1 / bd); else F.n0.copy(out); return F.R - bd;
}
/* 用程式擺的姿勢（蹲、跳、落地、揮砍）大腿會抬很高、上身會彎：大腿和腰側各量一條中心線，也會把刀推開 */
function limbLines(M) {
  if (M.limb) return M.limb; const out = { leg: [], side: [] }, s2 = M.s2p, pe = M.jT.Bip01_Pelvis;
  for (const s of [1, -1]) { const S = s > 0 ? 'L' : 'R', A = M.J['Bip01_' + S + '_Thigh'], B = M.J['Bip01_' + S + '_Calf'];
    if (A && B) { const a = A.p.clone().sub(s2), d = B.p.clone().sub(A.p), L = d.length() || 1, R = [[], [], []]; d.multiplyScalar(1 / L); for (let i = 0; i < M.NV; i++) { if (M.FC[i] !== 2) continue; const x = M.FP[i * 3] - a.x, y = M.FP[i * 3 + 1] - a.y, z = M.FP[i * 3 + 2] - a.z, t = (x * d.x + y * d.y + z * d.z) / L; if (t < 0.05 || t > 1) continue; const ex = x - d.x * t * L, ey = y - d.y * t * L, ez = z - d.z * t * L, q = Math.hypot(ex, ey, ez); if (s * ex > q * 0.5 && q < 0.16) R[Math.min(2, Math.floor(t * 3))].push(q); }
      const m = R.map(q => q.length ? q.sort((u, v) => u - v)[Math.floor(q.length * 0.8)] : 0.06); out.leg.push({ S, r: [m[0], (m[0] + m[1]) / 2, m[2]] }); } else out.leg.push(null);
    const P = []; for (const y of [pe.y + 0.13, pe.y + 0.24, pe.y + 0.36]) { let hw = 0, z0 = 9, z1 = -9; for (let i = 0; i < M.NV; i++) { if (M.FC[i] !== 0 || Math.abs(M.FP[i * 3 + 1] - y) > 0.02) continue; hw = Math.max(hw, s * M.FP[i * 3]); z0 = Math.min(z0, M.FP[i * 3 + 2]); z1 = Math.max(z1, M.FP[i * 3 + 2]); } if (hw < 0.05) continue; const r = Math.min(0.075, hw * 0.55, (z1 - z0) * 0.42); P.push([s * (hw - r), y, (z0 + z1) / 2, r]); } out.side.push(P.length > 1 ? P : null); }
  return (M.limb = out);
}
/* 刀柄往後收，最多收到多少才不會壓進這個人的肚子、腰（每個人胖瘦不一樣，量一次就好） */
const TKX = [0.62, 0.3]; /* 揮刀時鞘尾往上抬：空鞘和砍下去的刀才不會疊成一條線 */
function tuckMax(h, s, L) {
  if (h.tm !== undefined) return h.tm; if (!L) return (h.tm = 0.4); const v = new V3(), e = new THREE.Euler(), q = new Q4(), lat = p => { const b = Math.floor((p.y - VX.Y0) / VX.C), c = Math.floor((p.z - VX.Z0) / VX.C); return b < 0 || c < 0 || b >= VX.NY || c >= VX.NZ ? -9 : L[b * VX.NZ + c] - s * p.x; }; let best = 0;
  for (let k = 0.1; k < 0.65; k += 0.1) { q.setFromEuler(e.set(0.16 * k, 0.3 * s * k, 0)); let ok = true; for (let a = 0; a < 11 && ok; a++) { const j = Math.min(3, a / 10 * 3), i = Math.min(2, Math.floor(j)); v.lerpVectors(h.R[i], h.R[i + 1], j - i); const p0 = lat(v); v.sub(h.C).applyQuaternion(q).add(h.C); v.x += 0.012 * s * k; v.z -= 0.13 * k; if (lat(v) + 0.018 > Math.max(0.002, p0 + 0.018)) ok = false; } if (!ok) break; best = k; }
  return (h.tm = best);
}
function hipSolve(r, dt, ph) { // ph 1：只算身體和背後的東西（手臂再照這個位置讓開）；0：連手一起算
  if (!r.gH) return; const BL = G.blades, H = BL && BL.hip, S = r.S, sb = S.blade, pe = r.M.jT.Bip01_Pelvis, V4 = q => { const v = new V3(q[0], q[1], q[2]); v.r = q[3]; return v; }; if (!H || !H.objs) return;
  if (!S.tail) S.tail = hipTail(S);
  if (!r.hs) { const KS = BL.KS, T0 = r.M.TP && r.M.TP[0], sgn = (R, L) => { let bd = 1e9, sg = 0; for (let k = 0; k + 1 < L.length; k++) for (let j = 0; j + 1 < R.length; j++) { const d = segseg(R[j], R[j + 1], L[k], L[k + 1], HS); if (d < bd) { bd = d; const c = HS.t.subVectors(R[j + 1], R[j]).cross(HS.e.subVectors(L[k + 1], L[k])); sg = c.dot(HS.cs.sub(HS.ct)) < 0 ? -1 : 1; } } return sg; };
    r.tail = S.tail.map(t => ({ t, A: t.L.map(V4), P: t.L.map(V4), sg: [1, 1] })); r.hs = sb.hip.map((sp, i) => { const at = y => { const t = y > 0 ? (y - KS.y0) / KS.L : 0; return new V3(0, y, KS.sori * t * t).applyQuaternion(sp.q).add(sp.p); }, o = { R: HY.map(at), C: at(sp.loop === undefined ? 0.09 : sp.loop), w: new V3(), x: new V3(), out: new V3(), dx: 0 }; o.out.set(o.C.x, 0, o.C.z - (S.B.belt.zc - pe.z)).normalize(); o.bx = new THREE.Box3().setFromPoints(o.R).expandByScalar(0.16);
      for (const q of r.tail) q.sg[i] = sgn(o.R, q.A.map(v => { const w = v.clone(); return T0 ? w.applyQuaternion(T0.q).add(T0.p) : w.sub(pe); })); return o; });
    r.hands = []; for (const s of ['L', 'R']) for (const [a, b, ra, rb] of HANDS) { const A = r.inst.inner.getObjectByName('Bip01_' + s + '_' + a), B = r.inst.inner.getObjectByName('Bip01_' + s + '_' + b); if (A && B) r.hands.push({ i: s === 'L' ? 0 : 1, A, B, P: [V4([0, 0, 0, ra]), V4([0, 0, 0, rb])], N: [V4([0, 0, 0, ra * 0.8]), V4([0, 0, 0, rb * 0.8])], O: [new V3(9, 9, 9), new V3(9, 9, 9)], fast: false }); } const lb = limbLines(r.M); r.legs = lb.leg.map(l => l && { A: r.inst.inner.getObjectByName('Bip01_' + l.S + '_Thigh'), B: r.inst.inner.getObjectByName('Bip01_' + l.S + '_Calf'), F: r.inst.inner.getObjectByName('Bip01_' + l.S + '_Foot'), P: l.r.concat(l.r[2] * 0.82).map(q => V4([0, 0, 0, q])) }); for (const l of r.legs) if (l && !l.F) l.P.length = 3; r.b3 = { P: [3, 6, 9, 12].map(k => { const v = V4([0, 0, 0, HR[k] + 0.004]); v.k = HY[k]; return v; }), on: false }; r.side = lb.side.map(P => P && { A: P.map(V4), P: P.map(V4) }); r.uarm = ['L', 'R'].map(s => r.inst.inner.getObjectByName('Bip01_' + s + '_UpperArm')); }
  if (!r.drop) { r.gP.updateWorldMatrix(true, false); HS.I.copy(r.gP.matrixWorld).invert(); for (const u of r.uarm) if (u) u.updateWorldMatrix(true, true); for (const h of r.hands) { h.P[0].setFromMatrixPosition(h.A.matrixWorld).applyMatrix4(HS.I); h.P[1].setFromMatrixPosition(h.B.matrixWorld).applyMatrix4(HS.I);
      if (!ph && r.lateN !== r.lateP) h.O[0].copy(h.P[0]), h.O[1].copy(h.P[1]); if (!ph) { h.fast = false; for (const k of [0, 1]) { const v = h.N[k], w = h.O[k], d = v.subVectors(h.P[k], w).length(); w.copy(h.P[k]); const m = d > 0.012 && d < 0.2 ? BL.dw && (BL.dw.ra || BL.dw.lz > 0) ? 5 : 3 : 0; if (m) h.fast = true; v.multiplyScalar(m).add(h.P[k]); } } }
    r.gT.updateWorldMatrix(true, false); HS.T.multiplyMatrices(HS.I, r.gT.matrixWorld); { const o = H.objs[2]; r.b3.on = !!(o && o.g.visible && o.g.parent); if (r.b3.on) { o.g.updateWorldMatrix(true, false); const KS = BL.KS; for (const v of r.b3.P) { const t = (v.k - KS.y0) / KS.L; v.set(0, v.k, v.k > 0 ? KS.sori * t * t : 0).applyMatrix4(o.g.matrixWorld).applyMatrix4(HS.I); } } } /* 揹在背後的第三把 */
    const wL = r.inst.wL || 0, wU = r.inst.wU || 0; r.legOn = wL > 0.25; r.sideOn = wU > 0.25 || r.hs[0].w.length() > 0.12 || r.hs[1].w.length() > 0.12; if (r.legOn) for (const l of r.legs) if (l) { l.A.updateWorldMatrix(true, true); l.P[0].setFromMatrixPosition(l.A.matrixWorld).applyMatrix4(HS.I); l.P[2].setFromMatrixPosition(l.B.matrixWorld).applyMatrix4(HS.I); l.P[1].lerpVectors(l.P[0], l.P[2], 0.5); if (l.F) l.P[3].setFromMatrixPosition(l.F.matrixWorld).applyMatrix4(HS.I); } if (r.sideOn) for (const l of r.side) if (l) l.P.forEach((v, k) => v.copy(l.A[k]).applyMatrix4(HS.T)); for (const q of r.tail) { const it = q.t.id && r.items[q.t.id]; q.on = !q.t.id || !!it && (it.gun.visible || q.t.sheath); if (q.on) for (let k = 0; k < q.A.length; k++) { q.P[k].copy(q.A[k]); if (it) q.P[k].z += it.g.position.z; q.P[k].applyMatrix4(HS.T); } } }
  if (!ph) r.lateP = r.lateN; if (ph) { const P = PL(), sp = P.veh || P.swim || P.act ? 0 : U.clamp(((P.speed || 0) - 0.6) / 1.6, 0, 1); r.rw = (r.rw || 0) + (sp - (r.rw || 0)) * (1 - Math.exp(-(dt || 0) * 6)); }
  const N = HY.length, PT = HS.P, W = HS.W, X = HS.X, q = HS.q, ret = Math.exp(-7 * (dt || 0)), n = HS.nb || (HS.nb = new V3()), c = HS.cb || (HS.cb = new V3());
  for (const i of [0, 1]) { const o = H.objs[i], h = r.hs[i], g = r.gH[i], s = i ? -1 : 1, L = sb.lat && sb.lat[i], sv = ph ? h.b || (h.b = { w: new V3(), x: new V3() }) : h; W.copy(sv.w).multiplyScalar(ret); X.copy(sv.x).multiplyScalar(ret); if (W.lengthSq() < 1e-6) W.set(0, 0, 0); if (X.lengthSq() < 1e-8) X.set(0, 0, 0);
    /* 揮刀時腰上的刀往後收（bladefx.js 的 tuck）：當成起點，再照這個位置讓開火箭筒、背包、手 */
    const tk = G.bladefx && G.bladefx.tuck && G.bladefx.tuck.k > 0.004 && !r.drop ? G.bladefx.tuck.k * tuckMax(h, s, L) : 0; let RR = h.R, CC = h.C, bx = h.bx; const rn = r.drop || ph === 2 ? 0 : (r.rw || 0) * 0.3; /* 走路、跑步：鞘尾抬高，不會插到往後踢的小腿和鞋子 */ const tkx = !r.drop && G.bladefx && G.bladefx.tuck ? G.bladefx.tuck.k * TKX[i] : 0, tkr = tk || rn > 0.002 || tkx > 0.004; if (tkr) { const t = h.tk || (h.tk = { R: h.R.map(() => new V3()), C: new V3(), q: new Q4(), e: new THREE.Euler(), o: new V3(), bx: new THREE.Box3() }); t.q.setFromEuler(t.e.set(tkx + rn, 0.3 * s * tk + 0.3 * s * rn, 0)); t.C.set(h.C.x + 0.012 * s * tk, h.C.y, h.C.z - 0.13 * tk); t.R.forEach((v, j) => v.subVectors(h.R[j], h.C).applyQuaternion(t.q).add(t.C)); t.o.copy(h.C).negate().applyQuaternion(t.q).add(t.C); t.bx.setFromPoints(t.R).expandByScalar(0.16); RR = t.R; CC = t.C; bx = t.bx; }
    if (o && o.par === g && !r.drop) { const j0 = o.hilt.visible ? 0 : 3, take = p => { if (p > dp) { dp = p; n.copy(HS.n0); c.copy(HS.c0); } }, far = P => { const b = bx; let a = 0, d = 0, e = 0, f = 0, k = 0, l = 0; for (const v of P) { if (v.x < b.min.x) a++; if (v.x > b.max.x) d++; if (v.y < b.min.y) e++; if (v.y > b.max.y) f++; if (v.z < b.min.z) k++; if (v.z > b.max.z) l++; } const m = P.length; return a === m || d === m || e === m || f === m || k === m || l === m; }, drawing = !!(BL.dw && (BL.dw.ph && !BL.dw.ra || BL.dw.bt < 1 && !BL.dw.ra)), rs = !!(BL.dw && (BL.dw.ra || !BL.dw.ph && BL.dw.lz > 0)), HL = ph || drawing ? [] : r.hands.filter(k => !far(k.P)), TL = r.tail.filter(k => k.on && !far(k.P)), BL3 = []; if (r.legOn && r.legs[i] && !far(r.legs[i].P)) BL3.push(r.legs[i].P); if (r.sideOn && r.side[i] && !far(r.side[i].P)) BL3.push(r.side[i].P); let dp = 0;
      for (let it = 0; it < 10; it++) { const an = W.length(); if (an > 1e-6) q.setFromAxisAngle(HS.e.copy(W).multiplyScalar(1 / an), an); else q.identity(); for (let j = j0; j < N; j++) PT[j].subVectors(RR[j], CC).applyQuaternion(q).add(CC).add(X);
        dp = 0.001; for (const k of BL3) take(hipHit(PT, j0, k, 0, HS, h.out) + 0.003); for (const k of HL) { const p = hipHit(PT, j0, k.P, 0, HS, h.out) + 0.006; if (!rs && r.free && r.free[k.i] && k.i === i && HS.n0.dot(h.out) < -0.45) continue; /* 手在刀的外面、手臂可以讓：讓手臂往外，刀不動 */ take(p); } if (!ph && !drawing && it < 7) for (const k of r.hands) if (k.fast && !far(k.N)) { if (!rs && r.free && r.free[k.i] && k.i === i) continue; take(hipHit(PT, j0, k.N, 0, HS, h.out)); } /* 手甩得很快：提早兩格開始讓 */ if (it < 6) for (const k of TL) { const p = hipHit(PT, j0, k.P, k.sg[i], HS, h.out) + 0.006; if (p < 0.16) take(p); } if (it < 6 && r.b3.on && r.sideOn && !far(r.b3.P)) take(hipHit(PT, j0, r.b3.P, 0, HS, h.out) + 0.006); /* 讓不開的時候身體和手優先，背後的東西自己再讓 */
        if (dp > 0.001) { const k = n.dot(h.out); if (k < 0) { n.addScaledVector(h.out, -k); HS.ax.subVectors(PT[N - 1], PT[3]).normalize(); n.addScaledVector(HS.ax, -n.dot(HS.ax)); const l = n.length(); if (l > 0.3) { n.multiplyScalar(1 / l); HS.tg.crossVectors(HS.ax, h.out); if (l < 0.75 && c.y > CC.y && n.y > 0) n.negate(); /* 柄被夾在手和肚子中間：往下讓，不要往上頂到肋骨 */ h.sd = Math.sign(n.dot(HS.tg)) || 1; } else n.crossVectors(HS.ax, h.out).normalize().multiplyScalar(h.sd || (h.sd = 1)); } } // 不往身體裡面推：改成往上、往下、往前後讓
        if (L) for (let j = 3; j < N; j++) { const a = PT[j], b0 = RR[j], lat = v => { const vb = Math.floor((v.y - VX.Y0) / VX.C), vc = Math.floor((v.z - VX.Z0) / VX.C); return vb < 0 || vc < 0 || vb >= VX.NY || vc >= VX.NZ ? -9 : L[vb * VX.NZ + vc] - s * v.x; }, p = lat(a) + HR[j] - Math.max(0, lat(b0) + HR[j]); if (p > dp && p < 0.12) { dp = p; c.copy(a); n.set(s, 0, 0); } }
        if (dp <= 0.001) break; HS.t.subVectors(c, CC).cross(n); const f = dp / (1 + HS.t.lengthSq() / HS.I0); W.addScaledVector(HS.t, f / HS.I0); X.addScaledVector(n, f); if (W.length() > HS.max) W.setLength(HS.max); const xm = r.sideOn && !r.hold ? 0.1 : r.hold ? 0.07 : 0.03; if (X.length() > xm) X.setLength(xm); } }
    /* 一格最多轉、滑這麼多：被手撞到也是很快地擺開，不是一格就跳過去 */
    HS.t.copy(W).sub(sv.w); let sl = HS.t.length(), sm = 15 * (dt || 0); if (sl > sm && sm > 0) W.copy(sv.w).addScaledVector(HS.t, sm / sl); HS.t.copy(X).sub(sv.x); sl = HS.t.length(); sm = 1.8 * (dt || 0); if (sl > sm && sm > 0) X.copy(sv.x).addScaledVector(HS.t, sm / sl);
    sv.w.copy(W); sv.x.copy(X); const an = W.length(); if (an > 1e-5) g.quaternion.setFromAxisAngle(HS.e.copy(W).multiplyScalar(1 / an), an); else g.quaternion.identity(); if (tkr) { g.position.subVectors(h.tk.o, CC).applyQuaternion(g.quaternion).add(CC).add(X); q.copy(g.quaternion); } else g.position.copy(h.C).applyQuaternion(g.quaternion).negate().add(h.C).add(X);
    if (!ph) for (const k of r.tail) { const it = k.t.id && r.items[k.t.id]; if (!it || k.t.sheath) continue; if (!i) k.want = 0; if (!k.on || !(o && o.par === g) || r.drop) continue; for (let j = 0; j < N; j++) PT[j].subVectors(RR[j], CC).applyQuaternion(g.quaternion).add(CC).add(X); const p = hipHit(PT, o.hilt.visible ? 0 : 3, k.P, k.sg[i], HS, h.out) + 0.004; if (p > 0.004 && p < 0.16) { HS.t.copy(HS.ct2).applyMatrix4(HS.J.copy(HS.T).invert()); const dx = -HS.e.copy(HS.n0).transformDirection(HS.J).x, lv = Math.max(0.2, k.A[0].y + 0.25 - HS.t.y); if (Math.abs(dx) > 0.2) k.want += p / dx / lv; } }
    if (tkr) g.quaternion.multiply(h.tk.q); }
  if (!ph) for (const k of r.tail) { const it = k.t.id && r.items[k.t.id]; if (!it || k.t.sheath) continue; k.a = (k.a || 0) + (U.clamp(k.want || 0, -0.2, 0.2) - (k.a || 0)) * (1 - Math.exp(-(k.want ? 25 : 6) * (dt || 0))); if (Math.abs(k.a) < 1e-4) k.a = 0; const c = Math.cos(k.a), q = Math.sin(k.a), px = k.A[0].x, py = k.A[0].y + 0.25; it.g.rotation.z = k.a; it.g.position.x = px - (px * c - py * q); it.g.position.y = py - (px * q + py * c); }
}
GR.hipTail = hipTail;
function unrig(r) { if (r.arm && r.inst.mixer) { delete r.inst.mixer.update; r.arm = null; } if (r.drop && r.drop.parent) r.drop.parent.remove(r.drop); for (const o of r.objs) if (o.parent) o.parent.remove(o); GR.rigs.delete(r); }
GR.dispose = function () { for (const r of Array.from(GR.rigs)) unrig(r); for (const h of Array.from(NR.keys())) npcUnrig(h); if (PP.update.__base) PP.update = PP.update.__base; };
/* 手上那把抽走以後，疊在它外面的武器往背包貼回去（不會懸在半空中） */
function sinkOf(S, drawn) {
  const c = S.sink[drawn || '']; if (c) return c; const o = S.sink[drawn || ''] = {}, d = S.back.list.find(q => q.id === drawn); if (!d || d.slot.sheath) return o;
  const H = S.B.H0.slice(); for (const it of S.back.list) { if (it === d) continue; const N = it.X.length; let dz = 9; for (let i = 0; i < N; i++) { const q = hIdx(it.X[i], it.Y[i]); if (q >= 0) dz = Math.min(dz, H[q] - 0.003 - it.Zh[i]); } dz = dz > 1 || dz < 0 ? 0 : dz; o[it.id] = dz; for (let i = 0; i < N; i++) { const q = hIdx(it.X[i], it.Y[i]); if (q >= 0 && it.Zl[i] + dz < H[q]) H[q] = it.Zl[i] + dz; } }
  return o;
}
GR.sinkOf = sinkOf;
/* 背包和背包外面的武器「最外面那一層」在哪裡（T 座標的 z；沒有東西的地方回傳 9）：斜揹在最外面的刀（blades.js）用。drawn：現在拿在手上的那一把 */
GR.outerAt = function (S, drawn, x, y, H0) {
  if (H0) { const q = hIdx(x, y); return q < 0 ? 9 : H0[q]; }
  const O = S.outer || (S.outer = {}), k = drawn || ''; let H = O[k];
  if (!H) { const it0 = S.back.list.find(q => q.id === k), sk = sinkOf(S, it0 ? k : ''); H = S.B.H0.slice(); for (const it of S.back.list) { if (it === it0 && !it.slot.sheath) continue; const dz = sk[it.id] || 0; for (let i = 0; i < it.X.length; i++) { const q = hIdx(it.X[i], it.Y[i]); if (q >= 0 && it.Zl[i] + dz < H[q]) H[q] = it.Zl[i] + dz; } } O[k] = H; }
  const q = hIdx(x, y); return q < 0 ? 9 : H[q];
};
/* 收起來的武器（刀鞘留著）：手上那把從身上消失 */
function showItems(r, drawn, dt) {
  const sk = sinkOf(r.S, drawn), k = r.shown ? Math.min(1, (dt || 0) * 9) : 1; r.shown = 1;
  for (const id in r.items) { const q = r.items[id], on = id !== drawn; q.gun.visible = on; q.g.position.z += ((sk[id] || 0) - q.g.position.z) * k; if (!q.it.slot.sheath) for (const c of q.g.children) if (c !== q.gun) c.visible = on; }
  for (const id in r.hol) r.hol[id].gun.visible = id !== drawn;
}
/* 背包放在旁邊（躺、坐、倒地）：平放在地上，武器朝上 */
const downState = o => !!(o.lie || o.sitf || o.seat || o.dead);
function dropSpot(P) {
  const W = G.world, f = P.yaw, opts = [[0.85, 0], [-0.85, 0], [0.7, -0.6], [-0.7, -0.6], [0, -0.95]]; let best = null;
  for (const [sx, sz] of opts) { const x = P.x + Math.cos(f) * sx + Math.sin(f) * sz, z = P.z - Math.sin(f) * sx + Math.cos(f) * sz, q = { x, z, y: P.y }; let d = 0; try { if (W.collide) { W.collide(q, 0.3); d = Math.hypot(q.x - x, q.z - z); } } catch (e) { d = 0; } if (!best || d < best.d - 0.02) best = { x: q.x, z: q.z, d }; if (d < 0.02) break; }
  let y = P.y; try { let gy = W.groundY(best.x, best.z, P.y); if (gy < 0.05 && !P.room) gy = W.onRoad && W.onRoad(best.x, best.z) ? 0.088 : 0.072; if (Math.abs(gy - P.y) < 1.3) y = gy; } catch (e) { /* 用人站的高度 */ }
  return { x: best.x, y, z: best.z, yaw: f };
}
function setDrop(r, on) {
  if (!!r.drop === on) return;
  if (on) { const s = dropSpot(PL()), g = r.drop = new THREE.Group(), M = r.M, pp = r.S.B.pk.pp; let z1 = -9; for (let y = pp.yb; y <= pp.yt; y += 0.02) z1 = Math.max(z1, pp.zf(y)); g.name = 'gear:drop'; g.rotation.order = 'YXZ'; g.rotation.set(Math.PI / 2, s.yaw, 0); g.position.set(s.x, s.y + z1 + 0.005, s.z); G.scene.add(g); { const p = PL(); g.userData = { z1, side: (s.x - p.x) * Math.cos(s.yaw) - (s.z - p.z) * Math.sin(s.yaw) < -0.1 ? -1 : 1 }; } GR.slide(r.back, g, ZERO, IDEN);
    let q = 0; for (const id in r.hol) { const h = r.hol[id]; if (!(HSLOT[id].drop > 0)) continue; /* 掛在後腰的槍套也解下來，平放在背包旁邊（不然會壓在身體底下、插進地上） */ const bt = new V3(0, 1, 0).cross(h.h.n).normalize(), m = new M4().makeBasis(new V3(-1, 0, 0), new V3(0, 1, 0), new V3(0, 0, -1)).multiply(new M4().makeBasis(bt, new V3(0, 1, 0), h.h.n).transpose()); m.multiply(new M4().makeTranslation(-h.h.c.x, -h.h.c.y, -h.h.c.z)); m.premultiply(new M4().makeTranslation((q++ ? -1 : 1) * (pp.hw(-0.1) + 0.13), -0.2, z1 + 0.003)); m.decompose(h.g.position, h.g.quaternion, h.g.scale); g.add(h.g); } }
  else { for (const id in r.hol) { const h = r.hol[id]; if (h.g.parent !== h.home) { h.home.add(h.g); h.g.position.set(0, 0, 0); h.g.quaternion.identity(); h.g.scale.set(1, 1, 1); } } GR.slide(r.back, r.gT, ZERO, IDEN); const d = r.drop; r.drop = null; if (r === pr && G.blades && G.blades.hipTick) try { G.blades.hipTick(); } catch (e) { G.blades.err = G.blades.err || e; } /* 地上的刀先拿回腰上，再收掉 */ G.scene.remove(d); }
  if (r.skins.sf) r.skins.sf.visible = r.skins.sh.visible = !on;
}
/* 檢查穿模（自我測試）：現在這個姿勢，身體有幾個頂點跑進背包、武器裡面 */
GR.clip = function (step) {
  if (!pr) return null; const inst = pr.inst, M = pr.M, body = liveBody(inst, M); inst.root.updateMatrixWorld(true); body.skeleton.update(); const inv = new M4().copy(pr.gT.matrixWorld).invert(), v = new V3(), pp = pr.S.B.pk.pp, res = { n: 0, pack: 0, items: {}, cats: [0, 0, 0, 0] };
  const maps = []; for (const id in pr.items) { const q = pr.items[id]; if (!q.gun.visible) continue; const m = new Map(), it = q.it; for (let i = 0; i < it.X.length; i++) { const c = hIdx(it.X[i], it.Y[i]); if (c < 0) continue; const e = m.get(c), za = it.Zl[i] + q.g.position.z, zb = it.Zh[i] + q.g.position.z; if (!e) m.set(c, [za, zb]); else { if (za < e[0]) e[0] = za; if (zb > e[1]) e[1] = zb; } } maps.push([id, m]); }
  for (let i = 0; i < M.NV; i += step || 3) { v.fromBufferAttribute(body.geometry.attributes.position, i); body.boneTransform(i, v); v.applyMatrix4(body.matrixWorld).applyMatrix4(inv); res.n++; let hit = false;
    if (v.y > pp.yb + 0.03 && v.y < pp.yt - 0.05 && Math.abs(v.x) < pp.hw(v.y) - 0.012) { const z = pp.zf(v.y); if (v.z < z - 0.01 && v.z > z - pp.D(v.y) + 0.03) { res.pack++; hit = true; } }
    const c = hIdx(v.x, v.y); if (c >= 0) for (const [id, m] of maps) { const e = m.get(c); if (e && v.z > e[0] + 0.006 && v.z < e[1] - 0.006) { res.items[id] = (res.items[id] || 0) + 1; hit = true; } }
    if (hit) res.cats[M.FC[i]]++; }
  return res;
};
let pr = null, pruneT = 0;
GR.player = () => pr;
function tickPlayer(dt) {
  const P = PL(), h = P && P.h; if (!h) return;
  const inst = h.sk, ids = GR.ids(), show = GR.on && G.started && !G.selCam && !(G.boutique && G.boutique.on);
  if (pr && pr.inst !== inst) { unrig(pr); pr = null; }
  if (!inst || !show) { if (pr) { unrig(pr); pr = null; } return; }
  const col = GR.colOf(), key = inst.av.name + SP + col + '|' + ids.join(',');
  if (!pr || pr.S.k !== key) { const S = SETS[key]; if (S) { if (pr) unrig(pr); pr = attachSet(inst, S); if (G.blades && G.blades.hipTick) try { G.blades.hipTick(); } catch (e) { G.blades.err = G.blades.err || e; } /* 刀鞘馬上掛到新的骨架上，不會閃一下 */ } else if (!BAD.has(key)) { for (let i = JOBS.length - 1; i >= 0; i--) if (JOBS[i].pl && JOBS[i].key !== key) JOBS.splice(i, 1); /* 武器又變了：舊的排法不用做了 */ job(key, setOf(inst.av, ids, col)).pl = true; } }
  if (!pr) return;
  { const dw = G.blades && G.blades.dw, hi = h.heldId || null; showItems(pr, dw && dw.ph === 'in' && hi && !WEAPONS[hi].blade ? null : hi, dt); } /* 刀還在收：下一把槍先留在背上 */
  const o = h.po || {}; pr.hold = !!o.ledge; pr.boat = !!(P.ledge && P.ledge.boat); if (pr.arm && ((inst.wU || 0) > 0.02 || h.heldId && WEAPONS[h.heldId] && WEAPONS[h.heldId].blade || inst.armOut2 && (inst.armOut2.L || inst.armOut2.R))) { hipSolve(pr, dt, 1); armOut(pr, dt, h); } else pr.free = null; /* 兩手抓著欄杆、梯子：手讓不開，刀沿著腰帶多滑一點 */ const DW = G.blades && G.blades.dw, isL = () => !!(DW && (DW.ra || !DW.ph && DW.lz > 0)); let late = isL(); /* 走路停下來舉刀、開始走放刀：手是 drawTick 最後才擺的，腰上的刀要照那個手再讓 */ if (!late) { pr.lateN = false; if (pr.hs) for (const q of pr.hs) { (q.w0 || (q.w0 = new V3())).copy(q.w); (q.x0 || (q.x0 = new V3())).copy(q.x); } hipSolve(pr, dt); if (pr.gH) for (const g of pr.gH) { (g.p0 || (g.p0 = new V3())).copy(g.position); (g.q0 || (g.q0 = new Q4())).copy(g.quaternion); } } setDrop(pr, downState(o) && !P.veh); if (G.blades && G.blades.drawTick) try { G.blades.drawTick(dt || 0, pr); } catch (e) { if (!G.blades.err) { G.blades.err = e; console.warn('blades draw', e); } } /* 拔刀、收刀（blades.js） */ if (!late && isL()) { late = true; if (pr.hs) for (const q of pr.hs) if (q.w0) { q.w.copy(q.w0); q.x.copy(q.x0); } } /* 這一格才開始舉（放）：上面是照還沒接上的手算的，退回來照真的手再算 */ pr.lateN = late; if (late) hipSolve(pr, dt); else if (pr.gH) for (const g of pr.gH) { g.position.copy(g.p0); g.quaternion.copy(g.q0); } /* 往後收已經算在 hipSolve 裡，不要再加一次 */ if (G.blades && G.blades.sayaFix) try { G.blades.sayaFix(pr); } catch (e) { G.blades.err = G.blades.err || e; } /* 拔刀、收刀時鞘自己也在轉 */
  if (pr.sash) { const q = G.blades && G.blades.hip, o = q && q.objs[2]; pr.sash.visible = !!(o && o.g.visible && o.par === pr.back) && !pr.drop; }
  if (pr.drop) pr.drop.visible = !(P.skip && !/street|passout/.test(P.skip.kind)) && !(G.fpv && G.fpv.hideVM);
}

/* ---------- 路人（警察、幫派、拿刀棍的）：沒拿在手上的武器掛在腰間或斜背在背上 ---------- */
/* 揹鳴霆的斜揹帶：從鞘的上端越過背包、右肩，斜過胸前到左腰，再從背包底下繞回鞘尾。皮帶兩邊車線、胸前一個銅扣 */
function sashGeo(M, pk, b) {
  const pp = pk.pp, KS = G.blades.KS, at = y => new V3(0, y, y > 0 ? KS.sori * Math.pow((y - KS.y0) / KS.L, 2) : 0).applyQuaternion(b.q).add(b.p), P0 = slingGeo(M, 0.016, -1, true), n = P0.path.length - 1, Q = []; for (let i = 0; i < n; i++) Q.push({ p: P0.path[i], n: P0.nrm[i] });
  const zc = q => q.p.z > Math.min(-0.03, pp.zf(U.clamp(q.p.y, pp.yb, pp.yt)) + 0.035); let k0 = -1; for (let i = 0; i < n; i++) if (zc(Q[i]) && !zc(Q[(i + n - 1) % n])) k0 = i; if (k0 < 0) return null; let run = []; for (let i = 0; i < n && zc(Q[(k0 + i) % n]); i++) run.push(Q[(k0 + i) % n]); if (run.length < 8) return null; if (run[0].p.y < run[run.length - 1].p.y) run.reverse();
  /* 加厚的背包肩帶從下面過：皮帶要壓在它外面 */
  for (const q of run) { const over = Math.max(0, 1 - Math.abs(Math.abs(q.p.x) - 0.105) / 0.05); if (q.p.z > 0 && q.p.y > M.shY - 0.24 || q.p.y > M.shY - 0.03) q.p = q.p.clone().addScaledVector(q.n, 0.013 * Math.min(1, over * 1.6)); else q.p = q.p.clone(); }
  { const yF = pp.yb - 0.036; for (const q of run) if (q.p.y < yF + 0.03) { const d = yF + 0.03 - q.p.y; q.p.y = yF + 0.03 - 0.03 * (1 - Math.exp(-d / 0.03)); } let lo = 0; for (let i = 0; i < run.length; i++) if (run[i].p.y < run[lo].p.y) lo = i; let e = lo; while (e + 1 < run.length && run[e + 1].p.y < run[lo].p.y + 0.012) e++; run = run.slice(0, Math.max(e + 1, 8)); } /* 腰帶下緣就停住，後面不要再往上折回去 */
  const T = at(0.045), B = at(0.655), a0 = run[0], a1 = run[run.length - 1], yTop = pp.yt + 0.012, head = [{ p: T.clone().add(new V3(0.004, 0.018, -0.004)), n: new V3(0, 0.35, -0.94) }, { p: new V3(U.lerp(T.x, a0.p.x, 0.25), Math.max(yTop - 0.002, T.y + 0.02), pp.zf(pp.yt - 0.05) - pp.D(pp.yt - 0.05) * 0.8), n: new V3(0, 0.95, -0.3) }, { p: new V3(U.lerp(T.x, a0.p.x, 0.6), yTop + 0.004, pp.zf(pp.yt - 0.05) - 0.045), n: new V3(0, 1, 0) }];
  const tail = [{ p: new V3(Math.max(a1.p.x, pp.hw(pp.yb) + 0.012), Math.min(a1.p.y, pp.yb - 0.004), pp.zf(pp.yb) - 0.02), n: new V3(0.9, -0.4, -0.1) }, { p: new V3(U.lerp(a1.p.x, B.x, 0.45), pp.yb - 0.016, pp.zf(pp.yb) - pp.D(pp.yb) * 0.6), n: new V3(0.3, -0.95, 0) }, { p: B.clone().add(new V3(0.006, 0, 0.004)), n: new V3(0.4, -0.6, -0.6) }];
  const all = head.concat(run, tail), cv = new THREE.CatmullRomCurve3(all.map(q => q.p), false, 'centripetal'), N = lite() ? 60 : 110, path = [], nrm = [], cum = [0]; for (let i = 1; i < all.length; i++) cum.push(cum[i - 1] + Math.pow(all[i].p.distanceTo(all[i - 1].p), 0.5));
  for (let i = 0; i <= N; i++) { const t = i / N * (all.length - 1), k = Math.min(all.length - 2, Math.floor(t)), p = cv.getPoint(t / (all.length - 1)); path.push(p); nrm.push(all[k].n.clone().lerp(all[k + 1].n, t - k).normalize()); }
  { const up = [], D = new V3(), S = new V3(); for (let i = 0; i <= N; i++) { up.push(0); const p = path[i]; if (p.z < pp.zf(U.clamp(p.y, pp.yb, pp.yt)) - 0.01) continue; D.copy(path[Math.min(N, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize(); S.crossVectors(D, nrm[i]).normalize(); let h = 0; for (let v = 0; v < M.NV; v++) { const x = M.FP[v * 3] - p.x, y = M.FP[v * 3 + 1] - p.y, z = M.FP[v * 3 + 2] - p.z; if (x * x + y * y + z * z > 0.0016 || M.FC[v] === 1 && p.y < M.shY - 0.12) continue; if (Math.abs(x * D.x + y * D.y + z * D.z) > 0.024 || Math.abs(x * S.x + y * S.y + z * S.z) > 0.026) continue; h = Math.max(h, x * nrm[i].x + y * nrm[i].y + z * nrm[i].z + 0.004); } up[i] = Math.min(0.026, h); }
    let a = up.map((h, i) => Math.max(h, up[Math.max(0, i - 1)], up[Math.min(N, i + 1)], up[Math.max(0, i - 2)], up[Math.min(N, i + 2)])); for (let k = 0; k < 3; k++) a = a.map((h, i) => (a[Math.max(0, i - 1)] + 2 * h + a[Math.min(N, i + 1)]) / 4); for (let i = 0; i <= N; i++) path[i].addScaledVector(nrm[i], a[i]); }
  const f = new Batch(), C = 0x5a3c22; f.pbr(0.62, 0, 0); sweepBand(f, path, nrm, 0.034, 0.0036, C, 0.02, { sq: 5 });
  for (const e of [0.0128, -0.0128]) { const a = [], es = 1; for (let i = 0; i <= N; i += es) { const T2 = path[Math.min(N, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize(), S2 = new V3().crossVectors(T2, nrm[i]).normalize(); a.push(path[i].clone().addScaledVector(S2, e).addScaledVector(nrm[i], 0.0038)); } for (let i = 0; i + 1 < a.length; i += 2) f.tube(a[i].toArray(), a[i + 1].toArray(), 0.0009, 0.0009, 3, { color: 0xc9a56a, round: false }); } /* 車線 */
  { let k = 0, bd = 9; for (let i = 0; i <= N; i++) { const d = Math.abs(path[i].y - (M.shY - 0.21)) + (path[i].z < 0 ? 9 : 0); if (d < bd) { bd = d; k = i; } } const T2 = path[Math.min(N, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize(), S2 = new V3().crossVectors(T2, nrm[k]).normalize(), m = new M4().makeBasis(S2, nrm[k], T2).setPosition(path[k].clone().addScaledVector(nrm[k], 0.0062)); f.setM(m); f.pbr(0.32, 0.85, 0); const u = 0.021, w = 0.015; for (const [a, c] of [[[-u, 0, -w], [u, 0, -w]], [[u, 0, -w], [u, 0, w]], [[u, 0, w], [-u, 0, w]], [[-u, 0, w], [-u, 0, -w]], [[0, 0.0012, -w], [0, 0.0012, w]]]) f.tube(a, c, 0.0021, 0.0021, 7, { color: 0xb08a48, round: true }); f.pbr(0.6, 0, 0); f.setM(null); }
  for (const y of [0.045, 0.655]) { const t = (y - KS.y0) / KS.L, hx = U.lerp(0.0136, 0.0113, t) + 0.002, hz = U.lerp(0.0198, 0.0163, t) + 0.002, c = at(y), X = new V3(1, 0, 0).applyQuaternion(b.q), Z = new V3(0, 0, 1).applyQuaternion(b.q), P = [], NN = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * TAU, ca = Math.cos(a), sa = Math.sin(a); P.push(c.clone().addScaledVector(X, ca * hx).addScaledVector(Z, sa * hz)); NN.push(new V3().addScaledVector(X, ca * hz).addScaledVector(Z, sa * hx).normalize()); } sweepBand(f, P, NN, 0.03, 0.003, C, 0.02); } /* 套在鞘上的兩個皮環 */
  return weld(f.geo());
}
function slingGeo(M, pad, sg, raw) { // 斜背帶：左肩 → 右腰（sg=-1 反過來）拉緊繞一圈（切面的凸包，就像真的帶子繃緊的樣子），蒙皮
  const ph = 0.5 * (sg || 1), d = new V3(Math.sin(ph), Math.cos(ph), 0), e = new V3(Math.cos(ph), -Math.sin(ph), 0), off = new V3(0.11 * (sg || 1), M.shY + 0.05, 0).dot(e), P2 = [];
  for (let i = 0; i < M.NV; i++) { const c = M.FC[i], x = M.FP[i * 3], y = M.FP[i * 3 + 1], z = M.FP[i * 3 + 2]; if (c === 1 || c === 3 && y > M.neckY - 0.02 || y < M.pelY - 0.02 || Math.abs(x * e.x + y * e.y - off) > 0.016) continue; const v = pad && y < M.shY - 0.02 && Math.abs(z) > 0.05 ? Math.sign(z) * pad * Math.min(1, (Math.abs(z) - 0.05) / 0.05) : 0; P2.push([x * d.x + y * d.y, z + v]); }
  P2.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), lo = [], up = [];
  for (const p of P2) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (let i = P2.length - 1; i >= 0; i--) { const p = P2[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } const hull = lo.slice(0, -1).concat(up.slice(0, -1)), h = hull.length;
  let tot = 0; const cum = [0]; for (let i = 0; i < h; i++) { const p = hull[i], q = hull[(i + 1) % h]; tot += Math.hypot(q[0] - p[0], q[1] - p[1]); cum.push(tot); }
  const N = 64, pts = []; let k = 0; for (let i = 0; i < N; i++) { const t = i / N * tot; while (cum[k + 1] < t) k++; const f = (t - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]), p = hull[k], q = hull[(k + 1) % h]; pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
  for (let it = 0; it < 2; it++) { const c = pts.map(p => p.slice()); for (let i = 0; i < N; i++) for (const j of [0, 1]) pts[i][j] = (c[(i + N - 1) % N][j] + 2 * c[i][j] + c[(i + 1) % N][j]) / 4; }
  const path = [], nrm = []; for (let i = 0; i <= N; i++) { const p = pts[i % N], p0 = pts[(i + N - 1) % N], p1 = pts[(i + 1) % N], nx = p1[1] - p0[1], nz = -(p1[0] - p0[0]), l = Math.hypot(nx, nz) || 1, na = nx / l, nb = nz / l, n = new V3(d.x * na, d.y * na, nb); path.push(new V3(e.x * off + d.x * p[0], e.y * off + d.y * p[0], p[1]).addScaledVector(n, 0.013)); nrm.push(n); }
  if (raw) return { path, nrm }; const b = new Batch(); sweepBand(b, path, nrm, 0.034, 0.003, 0x1c1e20, 0.012); return weld(b.geo());
}
const NSET = {};
const isMelee = id => WEAPONS[id] && WEAPONS[id].melee;
function* npcSet(av, id, v) { // v：c 警察（右腰槍套）、g 一般人（插在褲腰）；back 後面墊多厚（防彈背心）
  const k = av.name + SP + id + '|' + v, M = yield* getM(av, false), bk = bake(id); yield; silhouette(bk); yield; const r = { k, id, bk };
  if (HOLSTER[id] || id === 'knife') { const cop = v[0] === 'c', sl = cop ? { ps: -1.72, drop: 0.01 } : id === 'knife' ? { ps: -2.0, drop: -0.01 } : { ps: 2.75, drop: 0.0, tuck: true, cant: 0.25 }, yh = M.pelY + (cop ? 0.06 : 0.055); r.hol = holster(M, id, sl, yh); r.bone = 'Bip01_Pelvis'; }
  else { const pad = v === 'cv' ? 0.06 : v === 'ch' ? 0.035 : 0, H = bodyHeight(M), mel = isMelee(id); yield;
    const c = mel ? { x: -0.085, y: id === 'bat' ? 0.27 : 0.19, ref: 'top', a: Math.PI - 0.34, sd: 1, sheath: id === 'machete' } : { x: 0.0, y: -0.08, ref: 'mid', a: 0.62, sd: 1 }; let best = null;
    for (const pt of [0, 0.09, -0.09, 0.18, -0.18]) { const T = itemMat(bk, c, pt), p = project(bk, T.R, 1); let dz = 9, sum = 0; for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q >= 0) dz = Math.min(dz, H[q] + 0.01 - p.Zh[i]); sum += p.Zl[i]; } if (dz > 1) dz = -0.16; dz -= pad; const sc = -(sum / p.n + dz); if (!best || sc < best.sc) best = { sc, T, p, dz }; } // 前後傾斜一點，最貼背的那個角度
    const T = best.T, p = best.p, dz = best.dz; T.R.elements[14] += dz; for (let i = 0; i < p.n; i++) { p.Zl[i] += dz; p.Zh[i] += dz; }
    r.R = T.R; r.bone = 'Bip01_Spine2'; yield; const it = { sil: bk.sil, bk, R: T.R, F: T.F, Uv: T.Uv, Zl: p.Zl, Zh: p.Zh, below: new Map() }, f = new Batch(), hd = new Batch();
    if (c.sheath) sheathGeo(f, it, 0.004, 0x1d1f21); r.sheath = f.p.length ? weld(f.geo()) : null; const lp = new Batch(); for (const t of mel ? [0.3, 0.62] : [0.3, 0.66]) loopAt(lp, hd, it, narrowF(it, t - 0.06, t + 0.06), 0x1c1e20); r.loops = lp.p.length ? weld(lp.geo()) : null; yield; // 扣在背帶上的兩道織帶
    const sg = slingGeo(M, pad, mel ? -1 : 1); yield; yield* skinGen(sg, M, {}); r.sling = sg; }
  r.M = M; const ks = Object.keys(NSET); if (ks.length > 60) delete NSET[ks[0]]; return (NSET[k] = r);
}
const NR = new Map(); // h → 掛件
GR.npcRigs = NR;
function npcUnrig(h) { const r = NR.get(h); if (!r) return; for (const q of r.parts) for (const o of q.objs) if (o.parent) o.parent.remove(o); NR.delete(h); }
function npcAttach(inst, set) { const mt = mats(), g = anchor(inst, set.M, set.bone), q = { id: set.id, objs: [], gun: null }; if (!g) return null; q.objs.push(g); const ms = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  q.gun = ms(set.bk.geo, mt.gun); q.gun.matrixAutoUpdate = false; q.gun.matrix.copy(set.hol ? set.hol.R : set.R);
  if (set.hol && set.hol.fab) { ms(set.hol.fab, mt.fab); ms(set.hol.hard, mt.hard); } if (set.sheath) ms(set.sheath, mt.fab); if (set.loops) q.loops = ms(set.loops, mt.fab);
  if (set.sling && !lite()) { const s = skinnedMesh(inst, set.M, set.sling, mt.fab); if (s) q.objs.push(s); } return q; }
/* 這個人身上該有哪些武器 */
function npcWeapons(n) {
  if (n.lootN && n.type !== 'cop') return []; /* 在家裡的屋主：球棒是臨時抓的，身上不背帶子 */
  const out = [], cop = n.type === 'cop', id = n.weapon || (cop && n.gear && n.gear.L && n.gear.L.weapon) || n.gw;
  const v = cop ? (n.gear && n.gear.vest ? 'cv' : n.gear && n.gear.hiviz ? 'ch' : 'c') : 'g';
  if (id && id !== 'fist' && WEAPONS[id]) out.push([id, v]); if (cop && id !== 'pistol') out.push(['pistol', v]);
  return out;
}
function copCalm(n) { return n.type === 'cop' && n.state !== 'fight' && !n.aggr && !(PL().wanted > 0) && !n.tgt; }
let npcT = 0;
function tickNPC(dt) {
  const L = G.npcs || [], p = PL(), R2 = lite() ? 18 * 18 : 45 * 45, max = lite() ? 5 : 24, see = new Set();
  // 警察沒事的時候槍收在槍套（長槍背著），要動手才拿出來
  for (const n of L) { if (n.holst) { if (!(n.hp > 0) || !copCalm(n)) { n.holst = false; if (n.hp > 0 && n.weapon && !n.removed) G.ent.setHeld(n.h, n.weapon); } } else if (n.hp > 0 && n.weapon && n.h && n.h.heldId === n.weapon && NR.has(n.h) && copCalm(n) && !(n.gear && n.gear.shield)) { n.holst = true; G.ent.setHeld(n.h, null); } }
  let c = 0;
  for (const n of L) { const h = n.h, inst = h && h.sk; if (!inst || n.removed || (n.x - p.x) ** 2 + (n.z - p.z) ** 2 > R2) continue; const ws = npcWeapons(n); if (!ws.length) continue; if (c >= max) break; c++; see.add(h);
    let key = inst.av.name, ok = true; for (const w of ws) key += '|' + w[0] + w[1]; let r = NR.get(h);
    if (r && (r.inst !== inst || r.key !== key)) { npcUnrig(h); r = null; }
    if (!r) { const sets = []; for (const [id, v] of ws) { const k = inst.av.name + SP + id + '|' + v, s = NSET[k]; if (s) sets.push(s); else { ok = false; if (!BAD.has('n' + k) && JOBS.length < 6) job('n' + k, npcSet(inst.av, id, v)); break; } }
      if (!ok) continue; r = { inst, key, parts: sets.map(s => npcAttach(inst, s)).filter(Boolean) }; NR.set(h, r); }
    for (const q of r.parts) { q.gun.visible = h.heldId !== q.id; if (q.loops) q.loops.visible = q.gun.visible; } }
  for (const h of Array.from(NR.keys())) if (!see.has(h) || h.sk !== NR.get(h).inst) npcUnrig(h);
}

/* ---------- 每格 ---------- */
const baseUpdate = PP.update.__base || PP.update;
PP.update = function (dt) { baseUpdate.call(this, dt); try { tick(dt); } catch (e) { if (!GR.err) { GR.err = e; console.warn('gear', e); } } };
PP.update.__base = baseUpdate;
GR.tick = tick;
function tick(dt) {
  if (!PP.ready) return;
  tickPlayer(dt); slideTick(dt); if (++npcT % (lite() ? 5 : 3) === 0) tickNPC(dt); /* 路人不用每格檢查 */
  if (JOBS.length) runJobs(lite() ? 4 : 6);
  if ((pruneT += dt) > 20) { pruneT = 0; prune(); }
}
G.backpack = { label: '背著' }; // 裝備欄（equip.js）會看
})();
