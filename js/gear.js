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
  fab.onBeforeCompile = base.onBeforeCompile; // 頂點自帶粗糙度／金屬度（跟車子、警察裝備同一套）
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
  const sample = () => { // 這一格姿勢：每個頂點換到 T 座標，記進格子
    const b = bones[BN.Bip01_Spine2]; b.getWorldPosition(pT); b.getWorldQuaternion(qT).multiply(refT.clone().invert()).invert(); const bp = bones[BN.Bip01_Pelvis]; bp.getWorldPosition(pP); bp.getWorldQuaternion(qP).multiply(refP.clone().invert()).invert();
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
      for (let f = 0; f < n; f++) { mx.setTime(0.001 + f / n * clip.duration * 0.999); poseMats(); sample(); yield; } }
  }
  mx.stopAllAction(); mx.uncacheRoot(cl);
  // 換成 T 座標（站好時）：關節
  const T = p => new V3(p.x - s2.p.x, p.y - s2.p.y, p.z - s2.p.z), jT = {}; for (const n of JOINTS) if (J[n]) jT[n] = T(J[n].p);
  const M = { key: av.name, av, full, J, BN, jT, env, VT, VP, NV, FP, FC, FSI, FSW, bcat, NS, IP, SI, SW, cat, MBidle, bindMatrix: body.bindMatrix.clone(), bodyIndex: bi, nb, s2p: s2.p.clone(), pelP: pel.p.clone() };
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
    req[i] = m < 9 ? m - 0.012 : NaN; }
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
  const acc = new Map();
  for (let i = 0; i < n; i++) {
    if (i % 250 === 249) yield;
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i); acc.clear();
    const r = o.rigid ? U.clamp(o.rigid(x, y, z), 0, 1) : 0;
    if (r < 1) { const nb = nearBody(M, x, y, z, 6, o.skipNear || [0, 1, 0, 0]); let tw = 0;
      for (const [q, d] of nb) { const iw = 1 / (Math.sqrt(d) + 0.006) ** 2; for (let t = 0; t < 4; t++) { const w = M.FSW[q * 4 + t]; if (!w) continue; const b = M.FSI[q * 4 + t]; if (drop[M.bcat[b] || 0]) continue; acc.set(b, (acc.get(b) || 0) + w * iw); tw += w * iw; } }
      if (tw > 0) for (const [b, w] of acc) acc.set(b, w / tw * (1 - r)); else acc.set(fb, 1 - r); }
    if (r > 0) acc.set(s2, (acc.get(s2) || 0) + r);
    const top = [...acc].sort((u, w) => w[1] - u[1]).slice(0, 4); let sum = 0; for (const t of top) sum += t[1];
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
    for (let i = 1; i <= NWb; i++) { const t = i / NWb, ps = U.lerp(ps0, ps1, t), y = U.lerp(start.y, Bp.y, sstep(0, 1, t)); let r = 0;
      for (let q = 0; q < M.NV; q += 1) { const c = M.FC[q]; if (c === 1) continue; const py = M.FP[q * 3 + 1]; if (Math.abs(py - y) > 0.018) continue; const px = M.FP[q * 3] * s, pz = M.FP[q * 3 + 2] - zc2; if (Math.abs(Math.atan2(px, pz) - ps) > 0.07) continue; r = Math.max(r, Math.hypot(px, pz)); }
      const p = new V3(s * Math.sin(ps) * (r + 0.003), y, zc2 + Math.cos(ps) * (r + 0.003));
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
const BACKORDER = ['rpg', 'machete', 'bat', 'sniper', 'dbarrel', 'lmg', 'shotgun', 'ashotgun', 'gl', 'smg', 'rifle', 'micro', 'knife', 'pdw']; // 試過三百多種順序，這個順序全帶的時候最薄、每把都看得到
const HOLSTER = { pistol: 1, revolver: 1, hpistol: 1, mpistol: 1 };
function cands(id, pp) { // 候選：x 參考點、y、ref（'mid' 中心、'top' 模型 f 最小的那端：槍托、握把）、a 前方和 +y 的夾角（往 +x＝角色左邊為正）、sd 哪一面朝外、w 偏好扣分
  const out = [], add = (x, y, ref, a, sd, w) => out.push({ x, y, ref, a, sd, w: w || 0, sheath: id === 'machete' || id === 'knife' }), yb = pp.yb;
  if (id === 'rpg') { for (const a of [0.3, 0.42, 0.54]) for (const x of [-0.04, 0, 0.04]) for (const sd of [1, -1]) add(x, -0.03, 'mid', a, sd, Math.abs(x) * 0.1); }
  else if (id === 'bat' || id === 'machete') { for (const x of [-0.2, -0.16, -0.12, -0.08, 0.08, 0.12, 0.16, 0.2, 0.24]) for (const dy of [0, -0.05]) add(x, (id === 'bat' ? 0.4 : 0.31) + dy, 'top', Math.PI + x * 1.1, 1, (id === 'bat' ? x > 0 : x < 0) ? 0.01 : 0); }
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
GR.solveBack = solveBack;
function* solveBack(M, pk, ids, order) {
  const H = bodyHeight(M), top = new Int16Array(HG.NX * HG.NY).fill(-1), list = []; yield;
  for (const g of [pk.fab, pk.hard]) { yield* rasterGeo(H, g); yield; }
  const base = outerZ(pk.pp, 0, (pk.pp.yb + pk.pp.yt) / 2); yield;
  for (const id of (order || BACKORDER).concat(ids.filter(q => BACKORDER.indexOf(q) < 0 && !HOLSTER[q]))) { if (ids.indexOf(id) < 0) continue; /* 以後新加的武器沒排到順序的放最後 */
    const bk = bake(id); yield; silhouette(bk); yield;
    let best = null; let t0 = performance.now();
    for (const c of cands(id, pk.pp)) { for (const b of PITCH) {
      const T = itemMat(bk, c, b), p = project(bk, T.R, 4); let dz = 9; for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q < 0) continue; const d = H[q] - 0.004 - p.Zh[i]; if (d < dz) dz = d; } if (dz > 2) dz = base;
      let sum = 0, mn = 9, far = 0; const cov = {}; let nc = 0;
      for (let i = 0; i < p.n; i++) { const z = p.Zl[i] + dz; sum += z; if (z < mn) mn = z; const ax = Math.abs(p.X[i]); if (p.X[i] < -0.31 || ax > 0.2 && p.Y[i] < M.shY) far++; const q = hIdx(p.X[i], p.Y[i]); if (q >= 0 && top[q] >= 0) { cov[top[q]] = (cov[top[q]] || 0) + 1; nc++; } }
      let cost = (base - sum / p.n) + 0.45 * (base - mn) + c.w + Math.abs(b) * 0.05 + far / p.n * 0.2;
      for (const k in cov) { const it = list[k], fr = cov[k] * 4 / it.cells, left = it.vis - fr; cost += fr * 0.16 + (left < 0.45 ? (0.45 - left) * 1.2 : 0); }
      if (!best || cost < best.cost) best = { cost, c, b, T, dz }; }
      if (performance.now() - t0 > 4) { yield; t0 = performance.now(); } }
    const R = best.T.R; R.elements[14] += best.dz; const p = project(bk, R, 1); // 用全部的格子再精確貼一次
    let fix = 9; for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q >= 0) fix = Math.min(fix, H[q] - 0.003 - p.Zh[i]); } if (fix < 1) { R.elements[14] += fix; for (let i = 0; i < p.n; i++) { p.Zl[i] += fix; p.Zh[i] += fix; } }
    const it = { id, bk, sil: bk.sil, slot: best.c, R, F: best.T.F, Uv: best.T.Uv, X: p.X, Y: p.Y, Zl: p.Zl, Zh: p.Zh, below: new Map(), vis: 1, cells: p.n }, n = list.length, hit = {};
    for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q >= 0 && !it.below.has(q)) it.below.set(q, H[q]); }
    for (let i = 0; i < p.n; i++) { const q = hIdx(p.X[i], p.Y[i]); if (q < 0) continue; if (top[q] >= 0 && top[q] !== n) { hit[top[q]] = (hit[top[q]] || 0) + 4; top[q] = n; } else top[q] = n; if (p.Zl[i] < H[q]) H[q] = p.Zl[i]; }
    for (const k in hit) list[k].vis -= hit[k] / list[k].cells;
    list.push(it); yield; }
  return { list, H };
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
  return (BASE[k] = { M, pk, sk, yh: bl.yh, col, av });
}
function* setOf(av, ids, col) {
  const k = av.name + SP + col + '|' + ids.join(','); if (SETS[k]) return SETS[k];
  const B = yield* baseOf(av, col), back = yield* buildBack(B.M, B.pk, ids, col), hol = {};
  for (const id of ids) if (HSLOT[id]) { bake(id); yield; hol[id] = holster(B.M, id, HSLOT[id], B.yh); yield; }
  const ks = Object.keys(SETS); if (ks.length > 8) dropSet(ks[0]);
  if (!B.H0) { B.H0 = bodyHeight(B.M); yield; for (const g of [B.pk.fab, B.pk.hard]) yield* rasterGeo(B.H0, g); yield; } return (SETS[k] = { B, back, hol, ids, k, sink: {} });
}
function dropSet(k) { const S = SETS[k]; delete SETS[k]; if (!S || pr && pr.S === S) return; for (const it of S.back.list) for (const q of ['fab', 'hard']) if (it.dress[q]) it.dress[q].dispose(); for (const id in S.hol) for (const q of ['fab', 'hard']) if (S.hol[id][q]) S.hol[id][q].dispose(); }
/* 換衣服會一直產生新的組合人物：丟掉已經不存在的 */
function prune() { const PA = PP.avs; for (const k in GR.M) { const n = k.split(SP)[0]; if (!PA[n]) delete GR.M[k]; } for (const k in BASE) { const n = k.split(SP)[0]; if (!PA[n]) { const b = BASE[k]; b.pk.fab.dispose(); b.pk.hard.dispose(); for (const q in b.sk) b.sk[q].g.dispose(); delete BASE[k]; } } for (const k in SETS) if (!PA[k.split(SP)[0]]) dropSet(k); for (const k in NSET) if (!PA[k.split(SP)[0]]) delete NSET[k]; BAD.clear(); /* 剛剛失敗的（模型還沒好）過一陣子再試 */ }

/* ---------- 主角 ---------- */
const COLS = { jie: 0, mei: 5, xiong: 2, hao: 1, wen: 3 };
GR.colOf = () => { const id = PL().char; return PACKC[COLS[id] || 0]; };
GR.ids = () => WORDER.filter(w => w !== 'fist' && PL().weapons[w] && !WEAPONS[w].blade); /* 日輪刀插在左腰的刀鞘裡（blades.js） */
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = !lite(); o.receiveShadow = false; return o; };
function attachSet(inst, S) {
  const M = S.B.M, mt = mats(), r = { inst, S, objs: [], items: {}, hol: {}, M };
  const gT = anchor(inst, M, 'Bip01_Spine2'), gP = anchor(inst, M, 'Bip01_Pelvis'); if (!gT || !gP) return null; r.objs.push(gT, gP); r.gT = gT;
  r.back = new THREE.Group(); r.back.name = 'gear:back'; gT.add(r.back); r.pack = new THREE.Group(); r.pack.add(mesh(S.B.pk.fab, mt.fab), mesh(S.B.pk.hard, mt.hard)); r.back.add(r.pack);
  r.skins = {}; for (const k in S.B.sk) { const q = S.B.sk[k], m = skinnedMesh(inst, M, q.g, mt[q.mk]); if (!m) continue; m.castShadow = !lite() && q.mk === 'fab'; r.skins[k] = m; r.objs.push(m); }
  for (const it of S.back.list) { const g = new THREE.Group(), w = mesh(it.bk.geo, mt.gun); g.name = 'gear:' + it.id; w.matrixAutoUpdate = false; w.matrix.copy(it.R); g.add(w); if (it.dress.fab) { const d = mesh(it.dress.fab, mt.fab); d.castShadow = false; g.add(d); } if (it.dress.hard) { const d = mesh(it.dress.hard, mt.hard); d.castShadow = false; g.add(d); } r.back.add(g); r.items[it.id] = { g, gun: w, it }; }
  for (const id in S.hol) { const h = S.hol[id], g = new THREE.Group(), w = mesh(h.bk.geo, mt.gun); g.name = 'gear:' + id; w.matrixAutoUpdate = false; w.matrix.copy(h.R); g.add(w); if (h.fab) g.add(mesh(h.fab, mt.fab)); if (h.hard) g.add(mesh(h.hard, mt.hard)); gP.add(g); r.hol[id] = { g, gun: w, h, home: gP }; }
  GR.rigs.add(r); return r;
}
function unrig(r) { if (r.drop && r.drop.parent) r.drop.parent.remove(r.drop); for (const o of r.objs) if (o.parent) o.parent.remove(o); GR.rigs.delete(r); }
GR.dispose = function () { for (const r of Array.from(GR.rigs)) unrig(r); for (const h of Array.from(NR.keys())) npcUnrig(h); if (PP.update.__base) PP.update = PP.update.__base; };
/* 手上那把抽走以後，疊在它外面的武器往背包貼回去（不會懸在半空中） */
function sinkOf(S, drawn) {
  const c = S.sink[drawn || '']; if (c) return c; const o = S.sink[drawn || ''] = {}, d = S.back.list.find(q => q.id === drawn); if (!d || d.slot.sheath) return o;
  const H = S.B.H0.slice(); for (const it of S.back.list) { if (it === d) continue; const N = it.X.length; let dz = 9; for (let i = 0; i < N; i++) { const q = hIdx(it.X[i], it.Y[i]); if (q >= 0) dz = Math.min(dz, H[q] - 0.003 - it.Zh[i]); } dz = dz > 1 || dz < 0 ? 0 : dz; o[it.id] = dz; for (let i = 0; i < N; i++) { const q = hIdx(it.X[i], it.Y[i]); if (q >= 0 && it.Zl[i] + dz < H[q]) H[q] = it.Zl[i] + dz; } }
  return o;
}
GR.sinkOf = sinkOf;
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
  let y = P.y; try { const gy = W.groundY(best.x, best.z); if (Math.abs(gy - P.y) < 1.3) y = gy; } catch (e) { /* 用人站的高度 */ }
  return { x: best.x, y, z: best.z, yaw: f };
}
function setDrop(r, on) {
  if (!!r.drop === on) return;
  if (on) { const s = dropSpot(PL()), g = r.drop = new THREE.Group(), M = r.M, pp = r.S.B.pk.pp; let z1 = -9; for (let y = pp.yb; y <= pp.yt; y += 0.02) z1 = Math.max(z1, pp.zf(y)); g.name = 'gear:drop'; g.rotation.order = 'YXZ'; g.rotation.set(Math.PI / 2, s.yaw, 0); g.position.set(s.x, s.y + z1 + 0.005, s.z); G.scene.add(g); g.add(r.back);
    let q = 0; for (const id in r.hol) { const h = r.hol[id]; if (!(HSLOT[id].drop > 0)) continue; /* 掛在後腰的槍套也解下來，平放在背包旁邊（不然會壓在身體底下、插進地上） */ const bt = new V3(0, 1, 0).cross(h.h.n).normalize(), m = new M4().makeBasis(new V3(-1, 0, 0), new V3(0, 1, 0), new V3(0, 0, -1)).multiply(new M4().makeBasis(bt, new V3(0, 1, 0), h.h.n).transpose()); m.multiply(new M4().makeTranslation(-h.h.c.x, -h.h.c.y, -h.h.c.z)); m.premultiply(new M4().makeTranslation((q++ ? -1 : 1) * (pp.hw(-0.1) + 0.13), -0.2, z1 + 0.003)); m.decompose(h.g.position, h.g.quaternion, h.g.scale); g.add(h.g); } }
  else { for (const id in r.hol) { const h = r.hol[id]; if (h.g.parent !== h.home) { h.home.add(h.g); h.g.position.set(0, 0, 0); h.g.quaternion.identity(); h.g.scale.set(1, 1, 1); } } r.gT.add(r.back); G.scene.remove(r.drop); r.drop = null; }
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
  if (!pr || pr.S.k !== key) { const S = SETS[key]; if (S) { if (pr) unrig(pr); pr = attachSet(inst, S); } else if (!BAD.has(key)) { for (let i = JOBS.length - 1; i >= 0; i--) if (JOBS[i].pl && JOBS[i].key !== key) JOBS.splice(i, 1); /* 武器又變了：舊的排法不用做了 */ job(key, setOf(inst.av, ids, col)).pl = true; } }
  if (!pr) return;
  showItems(pr, h.heldId || null, dt);
  const o = h.po || {}; setDrop(pr, downState(o) && !P.veh);
  if (pr.drop) pr.drop.visible = !(P.skip && !/street|passout/.test(P.skip.kind)) && !(G.fpv && G.fpv.hideVM);
}

/* ---------- 路人（警察、幫派、拿刀棍的）：沒拿在手上的武器掛在腰間或斜背在背上 ---------- */
function slingGeo(M, pad, sg) { // 斜背帶：左肩 → 右腰（sg=-1 反過來）拉緊繞一圈（切面的凸包，就像真的帶子繃緊的樣子），蒙皮
  const ph = 0.5 * (sg || 1), d = new V3(Math.sin(ph), Math.cos(ph), 0), e = new V3(Math.cos(ph), -Math.sin(ph), 0), off = new V3(0.11 * (sg || 1), M.shY + 0.05, 0).dot(e), P2 = [];
  for (let i = 0; i < M.NV; i++) { const c = M.FC[i], x = M.FP[i * 3], y = M.FP[i * 3 + 1], z = M.FP[i * 3 + 2]; if (c === 1 || c === 3 && y > M.neckY - 0.02 || y < M.pelY - 0.02 || Math.abs(x * e.x + y * e.y - off) > 0.016) continue; const v = pad && y < M.shY - 0.02 && Math.abs(z) > 0.05 ? Math.sign(z) * pad * Math.min(1, (Math.abs(z) - 0.05) / 0.05) : 0; P2.push([x * d.x + y * d.y, z + v]); }
  P2.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), lo = [], up = [];
  for (const p of P2) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (let i = P2.length - 1; i >= 0; i--) { const p = P2[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } const hull = lo.slice(0, -1).concat(up.slice(0, -1)), h = hull.length;
  let tot = 0; const cum = [0]; for (let i = 0; i < h; i++) { const p = hull[i], q = hull[(i + 1) % h]; tot += Math.hypot(q[0] - p[0], q[1] - p[1]); cum.push(tot); }
  const N = 64, pts = []; let k = 0; for (let i = 0; i < N; i++) { const t = i / N * tot; while (cum[k + 1] < t) k++; const f = (t - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]), p = hull[k], q = hull[(k + 1) % h]; pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
  for (let it = 0; it < 2; it++) { const c = pts.map(p => p.slice()); for (let i = 0; i < N; i++) for (const j of [0, 1]) pts[i][j] = (c[(i + N - 1) % N][j] + 2 * c[i][j] + c[(i + 1) % N][j]) / 4; }
  const path = [], nrm = []; for (let i = 0; i <= N; i++) { const p = pts[i % N], p0 = pts[(i + N - 1) % N], p1 = pts[(i + 1) % N], nx = p1[1] - p0[1], nz = -(p1[0] - p0[0]), l = Math.hypot(nx, nz) || 1, na = nx / l, nb = nz / l, n = new V3(d.x * na, d.y * na, nb); path.push(new V3(e.x * off + d.x * p[0], e.y * off + d.y * p[0], p[1]).addScaledVector(n, 0.013)); nrm.push(n); }
  const b = new Batch(); sweepBand(b, path, nrm, 0.034, 0.003, 0x1c1e20, 0.012); return weld(b.geo());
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
  tickPlayer(dt); if (++npcT % (lite() ? 5 : 3) === 0) tickNPC(dt); /* 路人不用每格檢查 */
  if (JOBS.length) runJobs(lite() ? 4 : 6);
  if ((pruneT += dt) > 20) { pruneT = 0; prune(); }
}
G.backpack = { label: '背著' }; // 裝備欄（equip.js）會看
})();
