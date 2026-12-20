'use strict';
/* 主角外觀自訂：臉型、髮型、髮色、膚色、上衣、褲子顏色（選角畫面挑，存在 P.look.rb）。
   做法：Microsoft Rocketbox 真人模型的頭部貼圖排版都一樣（臉、眼睛、牙齒在同樣的位置），頭髮是另外的半透明網格，
   所以可以把「角色本身的身體（衣服）」＋「另一個模型的頭（臉）」＋「另一個模型的頭髮」接到同一副骨架上：
   臉照頭骨頭的位置搬過去，頭髮再依兩顆頭的大小縮放貼合；顏色在貼圖上重新上色，保留原本的明暗、布紋。
   組好的模型登記在 G.people.avs（名字 LK:…），玩家的 h.avFix 指過去，第三人稱、第一人稱的手都直接用它。 */
(function () {
const LK = G.looks = { info: {}, cache: new Map(), req: 0, max: 2, prof: {} }; // max：最多留幾個組好的模型（每個有 3～5 張 1024 貼圖，手機記憶體有限）
const PP = () => G.people;

/* ---------- 選項：臉、髮型各取自一個真人模型；顏色 null＝原本的顏色 ---------- */
LK.FACES = {
  m: [{ av: 'Male_Adult_09', name: '圓臉・單眼皮' }, { av: 'Male_Adult_01', name: '娃娃臉' }, { av: 'Male_Adult_06', name: '瘦長臉' },
      { av: 'Business_Male_01', name: '方臉・濃眉' }, { av: 'Male_Adult_12', name: '寬臉・濃眉' }, { av: 'Male_Adult_03', name: '中年大叔' }],
  f: [{ av: 'Female_Adult_03', name: '圓臉' }, { av: 'Female_Adult_12', name: '鵝蛋臉' }, { av: 'Female_Adult_01', name: '瓜子臉' },
      { av: 'Female_Adult_09', name: '高顴骨' }, { av: 'Business_Female_01', name: '深邃大眼' }],
};
LK.CUTS = {
  m: [{ av: 'Male_Adult_01', name: '蓬鬆短髮', st: 'short' }, { av: 'Business_Male_01', name: '旁分油頭', st: 'side' }, { av: 'Male_Adult_06', name: '中長髮', st: 'side' },
      { av: 'Male_Adult_09', name: '綁馬尾', st: 'pony' }, { av: 'Male_Adult_12', name: '平頭', st: 'buzz' }],
  f: [{ av: 'Female_Adult_03', name: '及肩・側瀏海', st: 'long' }, { av: 'Female_Adult_12', name: '鮑伯頭', st: 'bob' }, { av: 'Female_Adult_01', name: '高馬尾', st: 'pony' },
      { av: 'Female_Adult_09', name: '低馬尾', st: 'pony' }, { av: 'Business_Female_01', name: '盤髮', st: 'bun' }],
};
LK.HAIR = [{ c: null, name: '原本' }, { c: 0x121212, name: '黑' }, { c: 0x3a2516, name: '深棕' }, { c: 0x70432a, name: '栗色' }, { c: 0xc9a467, name: '金' }, { c: 0x7a2230, name: '酒紅' }, { c: 0xb2b2b2, name: '灰白' }];
LK.SKIN = [{ c: null, name: '原本' }, { c: 0xd6a086, name: '白皙' }, { c: 0xc0866a, name: '自然' }, { c: 0xaa7050, name: '小麥' }, { c: 0x8c583c, name: '古銅' }, { c: 0x623e2a, name: '深色' }]; // 貼圖上的膚色值（不是畫面上的亮度）
LK.SHIRT = [{ c: null, name: '原本' }, { c: 0xf0f0f0, name: '白' }, { c: 0x1c1c1e, name: '黑' }, { c: 0x8a8f98, name: '灰' }, { c: 0xc0392b, name: '紅' }, { c: 0x2c4f8a, name: '藍' }, { c: 0x2e7d32, name: '綠' }, { c: 0xe8b923, name: '黃' }, { c: 0x7d3c98, name: '紫' }, { c: 0xf08fb0, name: '粉紅' }];
LK.PANTS = [{ c: null, name: '原本' }, { c: 0x1a1a1c, name: '黑' }, { c: 0x26364f, name: '深藍' }, { c: 0x5b7fa8, name: '淺藍' }, { c: 0x9c8a66, name: '卡其' }, { c: 0x6b6f75, name: '灰' }, { c: 0xe8e8e8, name: '白' }];
LK.donors = () => { const s = new Set(); for (const g of ['m', 'f']) for (const o of LK.FACES[g].concat(LK.CUTS[g])) s.add(o.av); return Array.from(s); };

/* ---------- 每個真人模型的分析（只做一次）：三角形分類、骨頭、頭的大小 ---------- */
function info(name) {
  if (LK.info[name]) return LK.info[name];
  const av = PP().avs[name]; if (!av) return null;
  let mesh = null; av.fbx.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const mats = [].concat(mesh.material);
  for (const m of mats) { const im = m.map && m.map.image; if (!im || !im.complete || !im.naturalWidth) return null; } // 貼圖還沒載完
  const kind = mats.map(m => /_head\.png/.test(m.map.image.src) ? 'head' : /_opacity\.png/.test(m.map.image.src) ? 'op' : 'body');
  const g = mesh.geometry, A = g.attributes, nt = A.position.count / 3, P = A.position.array, UV = A.uv.array, si = A.skinIndex.array, sw = A.skinWeight.array;
  const triMat = new Uint8Array(nt); for (const gr of g.groups) for (let t = gr.start / 3; t < (gr.start + gr.count) / 3; t++) triMat[t] = gr.materialIndex || 0;
  const bones = mesh.skeleton.bones, names = bones.map(b => b.name), idx = {}; names.forEach((n, i) => { idx[n] = i; });
  const head = idx.Bip01_Head, fset = new Set(); bones[head].traverse(o => fset.add(o)); const face = bones.map(b => fset.has(b)); // 頭和頭底下的臉部小骨頭
  const inv = mesh.skeleton.boneInverses, bind = inv.map(m => m.clone().invert());
  const dom = v => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return b; };
  const I = { name, av, mesh, mats, kind, triMat, names, idx, head, face, inv, bind, bindM: mesh.bindMatrix.clone(), bindInv: mesh.bindMatrixInverse.clone(),
    img: {}, tex: {}, cls: new Uint8Array(nt), rel: [] };
  // 臉部小骨頭在站姿動作裡相對於頭的位置（動作會把嘴唇闔上；換臉後臉部只跟著頭動，所以先把這個姿勢「烤」進去）
  { const mx = new THREE.AnimationMixer(av.fbx); if (PP().clips.idle) { mx.clipAction(PP().clips.idle).play(); mx.setTime(0.01); } av.fbx.updateMatrixWorld(true);
    const hw = bones[head].matrixWorld.clone().invert(); I.rel = bones.map((b, i) => face[i] ? new THREE.Matrix4().multiplyMatrices(hw, b.matrixWorld) : null);
    mx.stopAllAction(); mx.uncacheRoot(av.fbx); av.fbx.updateMatrixWorld(true); }
  mats.forEach((m, i) => { if (!I.img[kind[i]]) { I.img[kind[i]] = m.map.image; I.tex[kind[i]] = m.map; } });
  // 三角形分類：0 身體、1 頭（臉、頭皮、脖子）、2 眼睛牙齒、3 頭部貼圖上的頭髮塊（馬尾等）、4 半透明頭髮、5 睫毛
  const islands = (tris, byPos) => { // UV 島（或位置相連的塊）
    const par = [], f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }, ids = new Map();
    const vk = v => { const k = byPos ? Math.round(P[v * 3] * 20) + ',' + Math.round(P[v * 3 + 1] * 20) + ',' + Math.round(P[v * 3 + 2] * 20) : Math.round(UV[v * 2] * 4000) + ',' + Math.round(UV[v * 2 + 1] * 4000); let i = ids.get(k); if (i === undefined) { i = par.length; ids.set(k, i); par.push(i); } return i; };
    for (const t of tris) { const a = vk(t * 3), b = vk(t * 3 + 1), c = vk(t * 3 + 2); par[f(a)] = f(b); par[f(b)] = f(c); }
    const m = new Map(); for (const t of tris) { const r = f(vk(t * 3)); if (!m.has(r)) m.set(r, []); m.get(r).push(t); }
    return Array.from(m.values()).sort((a, b) => b.length - a.length);
  };
  const headT = [], opT = []; for (let t = 0; t < nt; t++) { const k = kind[triMat[t]]; if (k === 'head') headT.push(t); else if (k === 'op') opT.push(t); }
  const hi = islands(headT, false);
  hi.forEach((isl, n) => {
    let u1 = 0, v1 = 0; for (const t of isl) for (let k = 0; k < 3; k++) { const v = t * 3 + k; u1 = Math.max(u1, UV[v * 2]); v1 = Math.max(v1, UV[v * 2 + 1]); }
    const c = n === 0 ? 1 : (u1 <= 0.335 && v1 <= 0.38) ? 2 : 3;
    for (const t of isl) I.cls[t] = c;
  });
  // 胸口那片皮膚（頭部網格裡跟著胸、鎖骨的部分）：換臉時保留在底下，避免領口跟新脖子之間有縫
  // bib＝跟著胸、鎖骨的部分（B 用它墊在底下）；cut＝更下面的胸口（A 換到別人身上時拿掉，留一點脖子根部蓋住接縫）
  I.bib = []; I.cut = []; for (const t of headT) { if (I.cls[t] !== 1) continue; let mx = 0; for (let k = 0; k < 3; k++) { const v = t * 3 + k; let wf = 0; for (let j = 0; j < 4; j++) if (face[si[v * 4 + j]] || names[si[v * 4 + j]] === 'Bip01_Neck') wf += sw[v * 4 + j]; mx = Math.max(mx, wf); } if (mx <= 0.35) I.bib.push(t); if (mx <= 0.1) I.cut.push(t); }
  // 眼睛中心（找睫毛用）
  const eyes = []; for (const s of ['L', 'R']) { const bi = idx['Bip01_' + s + 'Eye']; let x = 0, y = 0, z = 0, n = 0; for (const t of headT) for (let k = 0; k < 3; k++) { const v = t * 3 + k; if (dom(v) === bi) { x += P[v * 3]; y += P[v * 3 + 1]; z += P[v * 3 + 2]; n++; } } if (n) eyes.push([x / n, y / n, z / n]); }
  I.eyeHL = eyes.map(e => new THREE.Vector3(e[0], e[1], e[2]).applyMatrix4(I.bindM).applyMatrix4(inv[head]).toArray()); // 眼睛在頭骨頭座標（配眼鏡用）
  for (const isl of islands(opT, true)) {
    let x = 0, y = 0, z = 0, n = 0, blink = 0; for (const t of isl) for (let k = 0; k < 3; k++) { const v = t * 3 + k; x += P[v * 3]; y += P[v * 3 + 1]; z += P[v * 3 + 2]; n++; if (/Blink/.test(names[dom(v)])) blink++; }
    x /= n; y /= n; z /= n; const near = eyes.some(e => Math.hypot(e[0] - x, e[1] - y, e[2] - z) < 2.6);
    for (const t of isl) I.cls[t] = (near || blink > n * 0.2) ? 5 : 4;
  }
  // 頭的大小（頭骨頭座標）：主要跟著頭的頭部頂點，取 2%～98% 的範圍
  const ax = [[], [], []], p = new THREE.Vector3();
  for (const t of headT) if (I.cls[t] === 1) for (let k = 0; k < 3; k++) {
    const v = t * 3 + k; let wh = 0; for (let j = 0; j < 4; j++) if (face[si[v * 4 + j]]) wh += sw[v * 4 + j];
    if (wh < 0.97) continue;
    p.fromArray(P, v * 3).applyMatrix4(I.bindM).applyMatrix4(inv[head]); ax[0].push(p.x); ax[1].push(p.y); ax[2].push(p.z);
  }
  I.cc = []; I.ce = [];
  for (const a of ax) { a.sort((x, y) => x - y); const lo = a[Math.floor(a.length * 0.02)], hi2 = a[Math.floor(a.length * 0.98)]; I.cc.push((lo + hi2) / 2); I.ce.push(hi2 - lo); }
  return (LK.info[name] = I);
}
/* 頭的表面：頭部網格（臉、頭皮、脖子）的頂點在頭骨頭座標的位置＋UV，和「UV → 位置」的對照圖。
   每個模型的頭部 UV 排版一樣，所以同一個 UV 在兩顆頭上就是同一個部位（髮際線、耳朵、後腦…） */
function surf(I) {
  if (I.sf) return I.sf;
  const a = I.mesh.geometry.attributes, P = a.position.array, U = a.uv.array, p = new THREE.Vector3(), m = new THREE.Matrix4().multiplyMatrices(I.inv[I.head], I.bindM);
  const W = 160, img = new Float32Array(W * W * 3), has = new Uint8Array(W * W), seen = new Set(), pos = [], uv = [];
  for (let t = 0; t < I.cls.length; t++) {
    if (I.cls[t] !== 1) continue;
    const q = [];
    for (let k = 0; k < 3; k++) {
      const v = t * 3 + k; p.fromArray(P, v * 3).applyMatrix4(m); q.push([p.x, p.y, p.z, U[v * 2] * W, (1 - U[v * 2 + 1]) * W]);
      const key = Math.round(p.x * 10) + ',' + Math.round(p.y * 10) + ',' + Math.round(p.z * 10); if (!seen.has(key)) { seen.add(key); pos.push(p.x, p.y, p.z); uv.push(U[v * 2], U[v * 2 + 1]); }
    }
    const [A0, B0, C0] = q, den = (B0[4] - C0[4]) * (A0[3] - C0[3]) + (C0[3] - B0[3]) * (A0[4] - C0[4]); if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(A0[3], B0[3], C0[3]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A0[3], B0[3], C0[3])));
    const y0 = Math.max(0, Math.floor(Math.min(A0[4], B0[4], C0[4]))), y1 = Math.min(W - 1, Math.ceil(Math.max(A0[4], B0[4], C0[4])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, l1 = ((B0[4] - C0[4]) * (X - C0[3]) + (C0[3] - B0[3]) * (Y - C0[4])) / den, l2 = ((C0[4] - A0[4]) * (X - C0[3]) + (A0[3] - C0[3]) * (Y - C0[4])) / den, l3 = 1 - l1 - l2;
      if (l1 < -0.05 || l2 < -0.05 || l3 < -0.05) continue;
      const j = y * W + x; for (let c = 0; c < 3; c++) img[j * 3 + c] = A0[c] * l1 + B0[c] * l2 + C0[c] * l3; has[j] = 1;
    }
  }
  return (I.sf = { pos: Float32Array.from(pos), uv: Float32Array.from(uv), n: pos.length / 3, img, has, W });
}
function sampleSurf(S, u, v, out) { // 找最近有資料的格子
  const W = S.W, cx = Math.min(W - 1, Math.max(0, Math.floor(u * W))), cy = Math.min(W - 1, Math.max(0, Math.floor((1 - v) * W)));
  for (let r = 0; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= W) continue;
    const j = y * W + x; if (S.has[j]) { out[0] = S.img[j * 3]; out[1] = S.img[j * 3 + 1]; out[2] = S.img[j * 3 + 2]; return true; }
  }
  return false;
}
/* C 的頭髮搬到 A 的頭上：每個頭髮頂點找 C 頭上最近的幾個點，看同一個 UV 在 A 頭上差多少，就跟著移多少（頭型不同也貼得住） */
function hairShift(C, A) {
  C.shift = C.shift || {}; if (C.shift[A.name]) return C.shift[A.name];
  const sc = surf(C), sa = surf(A), n = sc.n, d = new Float32Array(n * 3), ok = new Uint8Array(n), tmp = [0, 0, 0];
  for (let i = 0; i < n; i++) if (sampleSurf(sa, sc.uv[i * 2], sc.uv[i * 2 + 1], tmp)) { for (let c = 0; c < 3; c++) d[i * 3 + c] = tmp[c] - sc.pos[i * 3 + c]; ok[i] = 1; }
  const a = C.mesh.geometry.attributes, P = a.position.array, cnt = a.position.count, vd = new Float32Array(cnt * 3), m = new THREE.Matrix4().multiplyMatrices(C.inv[C.head], C.bindM), p = new THREE.Vector3();
  const memo = new Map(), K = 6, bd = new Float64Array(K), bi = new Int32Array(K);
  for (let t = 0; t < C.cls.length; t++) {
    if (C.cls[t] !== 3 && C.cls[t] !== 4) continue;
    for (let k = 0; k < 3; k++) {
      const v = t * 3 + k, key = P[v * 3].toFixed(2) + ',' + P[v * 3 + 1].toFixed(2) + ',' + P[v * 3 + 2].toFixed(2); let r = memo.get(key);
      if (!r) {
        p.fromArray(P, v * 3).applyMatrix4(m); bd.fill(1e18); bi.fill(-1);
        for (let i = 0; i < n; i++) {
          if (!ok[i]) continue; const dx = sc.pos[i * 3] - p.x, dy = sc.pos[i * 3 + 1] - p.y, dz = sc.pos[i * 3 + 2] - p.z, dd = dx * dx + dy * dy + dz * dz;
          if (dd >= bd[K - 1]) continue; let s = K - 1; while (s > 0 && bd[s - 1] > dd) { bd[s] = bd[s - 1]; bi[s] = bi[s - 1]; s--; } bd[s] = dd; bi[s] = i;
        }
        r = [0, 0, 0]; let ws = 0; for (let s = 0; s < K; s++) { if (bi[s] < 0) continue; const w = 1 / (Math.sqrt(bd[s]) + 0.5); ws += w; for (let c = 0; c < 3; c++) r[c] += d[bi[s] * 3 + c] * w; }
        if (ws > 0) for (let c = 0; c < 3; c++) r[c] /= ws; memo.set(key, r);
      }
      vd[v * 3] = r[0]; vd[v * 3 + 1] = r[1]; vd[v * 3 + 2] = r[2];
    }
  }
  return (C.shift[A.name] = vd);
}

/* ---------- 顏色工具 ---------- */
const rgb = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
let cv0 = null;
function pixels(img, w, h) {
  w = w || img.naturalWidth; h = h || img.naturalHeight;
  const c = cv0 || (cv0 = document.createElement('canvas')); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h);
}
/* 特徵：亮度的對數＋去掉亮度後的色度（陰影、皺褶不太影響） */
function feat(r, g, b, o) { const L = 0.299 * r + 0.587 * g + 0.114 * b, d = Math.max(L, 24); o[0] = (r - L) / d; o[1] = (b - L) / d; o[2] = Math.log(L + 8); return L; }
function stat(d, pick) { // pick(i) → 要不要算這個像素；回傳特徵平均、標準差、平均顏色、平均亮度
  const f = [0, 0, 0], s = [0, 0, 0], q = [0, 0, 0], c = [0, 0, 0]; let n = 0, L = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    if (!pick(j, i)) continue;
    L += feat(d[i], d[i + 1], d[i + 2], f); for (let k = 0; k < 3; k++) { s[k] += f[k]; q[k] += f[k] * f[k]; c[k] += d[i + k]; } n++;
  }
  if (!n) return null;
  const m = s.map(x => x / n), sd = q.map((x, k) => Math.sqrt(Math.max(0, x / n - m[k] * m[k])));
  return { m, sd, rgb: c.map(x => x / n), L: L / n, n };
}
const clamp8 = x => x < 0 ? 0 : x > 255 ? 255 : x;
function ll(f, S) { let e = 0; for (let k = 0; k < 3; k++) { const z = (f[k] - S.m[k]) / S.sd[k]; e += z * z * 0.5 + Math.log(S.sd[k]); } return -e; }
const floorSd = (S, a, b) => { if (S) { S.sd[0] = Math.max(S.sd[0], a); S.sd[1] = Math.max(S.sd[1], a); S.sd[2] = Math.max(S.sd[2], b); } return S; };

/* 頭部貼圖（共用排版）裡的固定區域（512×512，y 往下）：
   2＝眼睛、牙齒、嘴巴內部（不改）；1＝鼻子到下巴、喉嚨前面（一定用這張臉自己的）；3＝眉毛（新髮型有瀏海蓋過來才換）；0＝頭皮、耳朵、脖子兩側（可以換成別人的頭髮） */
let ZONE = null;
function zones() {
  if (ZONE) return ZONE; const W = 512; ZONE = new Uint8Array(W * W);
  const e = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  for (let j = 0; j < W * W; j++) {
    const x = (j % W + 0.5) / W, y = (Math.floor(j / W) + 0.5) / W;
    ZONE[j] = (x < 0.36 && y > 0.6) ? 2 : (e(x, y, 0.5, 0.43, 0.17, 0.12) || (x > 0.27 && x < 0.73 && y > 0.44)) ? 1 : (e(x, y, 0.43, 0.245, 0.075, 0.035) || e(x, y, 0.57, 0.245, 0.075, 0.035)) ? 3 : 0;
  }
  return ZONE;
}
/* 頭部貼圖：膚色、髮色的參考，和每個像素是頭髮的機率 */
function headStats(I) {
  if (I.hs) return I.hs;
  const D = pixels(I.img.head, 512, 512), d = D.data, W = 512, Z = zones();
  const skin = floorSd(stat(d, j => { const x = (j % W) / W, y = Math.floor(j / W) / W; return x > 0.44 && x < 0.56 && y > 0.3 && y < 0.37; }), 0.03, 0.08);
  let hair = null;
  if (I.img.op) { const O = pixels(I.img.op, 512, 256).data; hair = stat(O, (j, i) => O[i + 3] > 170); }
  if (!hair || hair.n < 200) hair = stat(d, j => { const x = (j % W) / W, y = Math.floor(j / W) / W; return ((x > 0.12 && x < 0.3) || (x > 0.7 && x < 0.88)) && y > 0.08 && y < 0.18; });
  floorSd(hair, 0.05, 0.15);
  const prob = new Uint8Array(W * W), f = [0, 0, 0];
  for (let j = 0, i = 0; j < W * W; j++, i += 4) {
    if (Z[j] === 2) { prob[j] = 255; continue; }
    feat(d[i], d[i + 1], d[i + 2], f); const r = ll(f, hair) - ll(f, skin);
    prob[j] = Math.round(250 / (1 + Math.exp(-r)));
  }
  // 稍微模糊，邊緣才不會一格一格
  const out = new Uint8Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x; if (prob[j] === 255) { out[j] = 255; continue; }
    let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= W || xx >= W) continue; const v = prob[yy * W + xx]; if (v === 255) continue; s += v; n++; }
    out[j] = n ? Math.round(s / n) : prob[j];
  }
  // 這個模型的頭部網格有用到的貼圖範圍（外面是黑底，不能拿來換）
  const cov = new Uint8Array(W * W);
  raster(I, W, t => I.cls[t] === 1 ? 1 : 0, cov);
  // 補洞：頭頂髮旋、髮線那些比較亮的頭髮常被當成皮膚。從臉中間、脖子沿著皮膚擴散，碰不到的「皮膚」其實是頭髮（耳朵除外）
  { const seen = new Uint8Array(W * W), st = [], isSk = j => cov[j] && out[j] !== 255 && out[j] < 140;
    const push = (x, y) => { const j = y * W + x; if (!seen[j] && isSk(j)) { seen[j] = 1; st.push(j); } };
    for (const [sx, sy] of [[0.5, 0.33], [0.42, 0.36], [0.58, 0.36], [0.5, 0.55], [0.5, 0.62]]) push(Math.floor(sx * W), Math.floor(sy * W));
    while (st.length) { const j = st.pop(), x = j % W, y = (j - x) / W; if (x > 0) push(x - 1, y); if (x < W - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < W - 1) push(x, y + 1); }
    const ear = (x, y) => ((x - 0.24) / 0.07) ** 2 + ((y - 0.38) / 0.08) ** 2 < 1 || ((x - 0.76) / 0.07) ** 2 + ((y - 0.38) / 0.08) ** 2 < 1;
    for (let j = 0; j < W * W; j++) if (isSk(j) && !seen[j] && Z[j] === 0 && !ear((j % W) / W, Math.floor(j / W) / W)) out[j] = 250; }
  // 頭皮上的頭髮＝從頭頂連過來的頭髮（瀏海、鬢角算；眉毛、鬍渣、項鍊不算）。脖子兩側要很確定才算（長髮才會畫到那裡）
  const sc = new Uint8Array(W * W);
  { const seen = new Uint8Array(W * W), st = [], isH = j => cov[j] && out[j] !== 255 && out[j] > 128 && (j < W * W * 0.45 || out[j] > 200);
    for (let j = 0; j < W * W * 0.14; j++) if (isH(j)) { seen[j] = 1; st.push(j); }
    const push = j => { if (!seen[j] && isH(j)) { seen[j] = 1; st.push(j); } };
    while (st.length) { const j = st.pop(), x = j % W; if (x > 0) push(j - 1); if (x < W - 1) push(j + 1); if (j >= W) push(j - W); if (j < W * W - W) push(j + W); }
    const R = 2; for (let j = 0; j < W * W; j++) { if (out[j] === 255) continue; const x = j % W, y = (j - x) / W; let m = 0; for (let dy = -R; dy <= R && !m; dy++) for (let dx = -R; dx <= R && !m; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < W && xx < W && seen[yy * W + xx]) m = 1; } sc[j] = m ? (y > W * 0.45 && out[j] <= 200 ? 0 : out[j]) : 0; } }
  // 換髮型時「這裡原本是頭髮、要換掉」的範圍：頭髮往外擴 4 格再柔化，原本髮線的邊才不會留下一圈細線
  const rep = new Uint8Array(W * W);
  { const hb = new Uint8Array(W * W); for (let j = 0; j < W * W; j++) hb[j] = sc[j] > 90 ? 1 : 0;
    const R = 4, tmp = new Uint8Array(W * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let m = 0; for (let dx = -R; dx <= R && !m; dx++) { const xx = x + dx; if (xx >= 0 && xx < W && hb[y * W + xx]) m = 1; } tmp[y * W + x] = m; }
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let m = 0; for (let dy = -R; dy <= R && !m; dy++) { const yy = y + dy; if (yy >= 0 && yy < W && tmp[yy * W + x]) m = 1; } hb[y * W + x] = m; }
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= W || xx >= W) continue; s += hb[yy * W + xx]; n++; } rep[y * W + x] = Math.round(250 * s / n); } }
  // 胸口那片的平均顏色（換臉時讓底下的胸口皮膚跟新的脖子同色）
  const bm = new Uint8Array(W * W), bs = new Set(I.bib); raster(I, W, t => bs.has(t) ? 1 : 0, bm);
  const bib = stat(d, j => bm[j] && prob[j] < 60) || skin;
  return (I.hs = { skin, hair, prob: out, cov, bib, bm, rep, sc, W });
}
/* 把三角形依 UV 畫進 W×W 的格子（val(t) 是這個三角形要寫的值，0 不畫） */
function raster(I, W, val, out) {
  const UV = I.mesh.geometry.attributes.uv.array;
  for (let t = 0; t < I.triMat.length; t++) {
    const L = val(t); if (!L) continue;
    const px = [0, 1, 2].map(k => [(UV[(t * 3 + k) * 2] % 1) * W, (1 - UV[(t * 3 + k) * 2 + 1] % 1) * W]);
    const x0 = Math.max(0, Math.floor(Math.min(px[0][0], px[1][0], px[2][0])) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(px[0][0], px[1][0], px[2][0])) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(px[0][1], px[1][1], px[2][1])) - 1), y1 = Math.min(W - 1, Math.ceil(Math.max(px[0][1], px[1][1], px[2][1])) + 1);
    const [a, b, cc] = px, den = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, l1 = ((b[1] - cc[1]) * (X - cc[0]) + (cc[0] - b[0]) * (Y - cc[1])) / den, l2 = ((cc[1] - a[1]) * (X - cc[0]) + (a[0] - cc[0]) * (Y - cc[1])) / den;
      if (l1 >= -0.03 && l2 >= -0.03 && 1 - l1 - l2 >= -0.03) out[y * W + x] = L; // 邊緣放寬一點，接縫才不會漏
    }
  }
}
/* 身體貼圖：先把三角形依主要骨頭畫進 UV 圖（手、手臂、軀幹、屁股、腿、腳），再依顏色分出皮膚、上衣、褲子 */
function bodyStats(I) {
  if (I.bs) return I.bs;
  const W = 512, lab = new Uint8Array(W * W), g = I.mesh.geometry.attributes, si = g.skinIndex.array, sw = g.skinWeight.array;
  const catOf = n => /Hand|Finger/.test(n) ? 1 : /UpperArm|Forearm/.test(n) ? 2 : /Spine|Neck|Clavicle|Head/.test(n) ? 3 : /Pelvis|^Bip01$/.test(n) ? 4 : /Thigh|Calf/.test(n) ? 5 : /Foot|Toe/.test(n) ? 6 : 0;
  const cat = I.names.map(catOf), dom = v => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return b; };
  raster(I, W, t => { if (I.kind[I.triMat[t]] !== 'body') return 0; const c = [0, 1, 2].map(k => cat[dom(t * 3 + k)]); return c[0] === c[1] || c[0] === c[2] ? c[0] : c[1] === c[2] ? c[1] : Math.max(c[0], c[1], c[2]); }, lab);
  const D = pixels(I.img.body, W, W), d = D.data, f = [0, 0, 0];
  // 手的顏色＝皮膚（去掉指縫裡的黑底、指甲這些離群的像素，算兩輪）
  let skin = stat(d, j => lab[j] === 1);
  for (let it = 0; it < 2 && skin; it++) { const S0 = skin; skin = stat(d, (j, i) => { if (lab[j] !== 1) return false; feat(d[i], d[i + 1], d[i + 2], f); return Math.abs(f[0] - S0.m[0]) < 2 * S0.sd[0] + 0.02 && Math.abs(f[1] - S0.m[1]) < 2 * S0.sd[1] + 0.02 && Math.abs(f[2] - S0.m[2]) < 2 * S0.sd[2] + 0.05; }) || S0; }
  floorSd(skin, 0.035, 0.1); skin.sd[2] = Math.min(skin.sd[2], 0.3);
  const isSkin = (i) => { feat(d[i], d[i + 1], d[i + 2], f); let e = 0; for (let k = 0; k < 3; k++) { const z = (f[k] - skin.m[k]) / (skin.sd[k] * 2.2); e += z * z; } return e; };
  const sk = new Float32Array(W * W); for (let j = 0, i = 0; j < W * W; j++, i += 4) sk[j] = (lab[j] >= 1 && lab[j] <= 5) ? Math.max(0, Math.min(1, (6 - isSkin(i)) / 4)) : 0; // 手的三角形也看顏色（袖口常常跟著手骨頭）
  // 衣服的主色：該區非皮膚像素裡最多的顏色（粗分 16 階）
  const main = (want) => {
    const hist = new Map(); for (let j = 0, i = 0; j < W * W; j++, i += 4) { if (!want(lab[j]) || sk[j] > 0.3) continue; const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4); hist.set(k, (hist.get(k) || 0) + 1); }
    let best = -1, bn = 0; hist.forEach((n, k) => { if (n > bn) { bn = n; best = k; } }); if (best < 0) return null;
    const near = (i) => Math.abs((d[i] >> 4) - (best >> 8)) <= 1 && Math.abs((d[i + 1] >> 4) - ((best >> 4) & 15)) <= 1 && Math.abs((d[i + 2] >> 4) - (best & 15)) <= 1;
    return floorSd(stat(d, (j, i) => want(lab[j]) && sk[j] <= 0.3 && near(i)), 0.06, 0.25);
  };
  const top = main(l => l === 3), bot = main(l => l === 5), shoe = main(l => l === 6); // 鞋子：腳上不是皮膚的那些
  const sim = (S, i, k, nd) => { if (!S) return 0; const Lp = feat(d[i], d[i + 1], d[i + 2], f);
    if (!nd && S.L < 50 && Lp < S.L * 2.2 + 10 && Math.abs(f[0]) < 0.35 && Math.abs(f[1]) < 0.35) return 1; // 深色衣服：暗的皺褶、縫線都算衣服（不然換色後會留一條條黑的）
    const a = (f[0] - S.m[0]) / (S.sd[0] * k + 0.08), b = (f[1] - S.m[1]) / (S.sd[1] * k + 0.08), c = (f[2] - S.m[2]) / (S.sd[2] * k + 0.9); /* 皺褶、縫線：同色系但比較暗或亮的也算 */ return Math.max(0, Math.min(1, 1.8 - Math.sqrt(a * a + b * b + c * c) * 0.6)); };
  const dst = (S, i) => { if (!S) return 1e9; feat(d[i], d[i + 1], d[i + 2], f); const a = (f[0] - S.m[0]) / (S.sd[0] * 2.2 + 0.08), b = (f[1] - S.m[1]) / (S.sd[1] * 2.2 + 0.08), c = (f[2] - S.m[2]) / (S.sd[2] * 2.2 + 0.9); return a * a + b * b + c * c + 1e-3; }; // 兩件都很像的時候：看比較接近哪一件（黑 T 配淺色牛仔褲）；還是分不出來（黑西裝配黑褲）才看位置，腿上的算褲子
  const lite = !!(top && bot && bot.L > top.L * 1.5 + 10); // 深色上衣配淺一點的褲子（阿傑：黑上衣、灰褲子）：腿上暗的皺褶不要當成上衣
  const mSkin = new Uint8Array(W * W), mTop = new Uint8Array(W * W), mBot = new Uint8Array(W * W), mShoe = new Uint8Array(W * W);
  const up = legsUp(I);
  for (let j = 0, i = 0; j < W * W; j++, i += 4) {
    const L = lab[j]; if (!L) continue;
    if (L === 6 && !(up && (j % W < W * 0.34 || j % W > W * 0.66) && j < W * W * 0.5)) { mShoe[j] = Math.round(sim(shoe, i, 2.2) * 255); continue; } // 男生貼圖腿那兩欄裡綁在腳上的是褲管下緣，不是鞋子（換褲子顏色時才不會留一圈原本的顏色）
    mSkin[j] = Math.round(sk[j] * 255); const rest = 1 - sk[j]; if (rest <= 0) continue;
    let t = sim(top, i, 2.2, L >= 4 && lite), b = L >= 4 ? sim(bot, i, 2.2) : 0; // 上衣下襬會蓋到屁股、大腿：跟哪件比較像就算哪件
    if (L >= 4) { const x = j % W, y = (j - x) / W, leg = (x < W * 0.34 || x > W * 0.66) && (up ? y < W * 0.5 : y > W * 0.47); if (up) { if (leg) t = 0; else b = 0; } /* 男生的貼圖：腿那兩欄只有褲子，中間只有上衣，直接看位置（黑西裝配黑褲用顏色比會一點一點亂跳） */ else if (Math.abs(t - b) < 0.2) { const e1 = dst(top, i), e2 = dst(bot, i); if (e1 > e2 * 1.7) t = 0; else if (e2 > e1 * 1.7) b = 0; else if (up ? leg : leg || L === 5) t = 0; else b = 0; } else if (t > b) b = 0; else t = 0; } // 顏色分不出來（黑外套配黑褲）：看在貼圖的哪裡（腿在左右兩欄：女生的在下半、男生的在上半）
    mTop[j] = Math.round(t * rest * 255); mBot[j] = Math.round(b * rest * 255);
  }
  return (I.bs = { W, lab, skin, top, bot, mSkin, mTop, mBot, mShoe, topL: top ? top.L : 60, botL: bot ? bot.L : 60, shoeL: shoe ? shoe.L : 60, skinL: skin.L });
}

/* ---------- 重新上色（都用查表，一張 1024 貼圖幾十毫秒） ---------- */
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texOf(c) { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; t.needsUpdate = true; return t; }
const LUM = (r, g, b) => (r * 77 + g * 150 + b * 29) >> 8;
/* 原始貼圖像素（最近用過的留著，重組時不用每次重新讀） */
const SRC = new Map();
function srcPix(img) {
  let s = SRC.get(img); if (s) { SRC.delete(img); SRC.set(img, s); return s; }
  const D = pixels(img); s = { w: D.width, h: D.height, d: D.data }; SRC.set(img, s);
  if (SRC.size > 6) SRC.delete(SRC.keys().next().value);
  return s;
}
function outOf(s, data) { const cv = canvasOf(s.w, s.h); cv.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(data, s.w, s.h), 0, 0); return texOf(cv); }
/* 頭髮換色：保留明暗（依跟平均亮度的比例），色相換成目標 */
function hairLUT(T, Lref) { const t = new Uint8ClampedArray(768); for (let L = 0; L < 256; L++) { const k = Math.pow((L + 6) / (Lref + 6), 0.78); t[L * 3] = T[0] * k; t[L * 3 + 1] = T[1] * k; t[L * 3 + 2] = T[2] * k; } return t; }
/* 衣服換色：深色衣服的雜訊比較大，明暗壓一點 */
function clothLUT(T, Lref) { const t = new Uint8ClampedArray(768), p = Lref < 50 ? 0.55 : 0.85; for (let L = 0; L < 256; L++) { const k = Math.pow((L + 8) / (Lref + 8), p); t[L * 3] = T[0] * k; t[L * 3 + 1] = T[1] * k; t[L * 3 + 2] = T[2] * k; } return t; }
/* 膚色：每個顏色通道乘上增益（保留嘴唇、陰影的相對深淺） */
function gainLUT(g) { const t = new Uint8ClampedArray(768); for (let v = 0; v < 256; v++) { t[v] = v * g[0]; t[256 + v] = v * g[1]; t[512 + v] = v * g[2]; } return t; }
const colIdx = (sw, W) => { const xs = new Int32Array(W), k = sw / W; for (let x = 0; x < W; x++) xs[x] = Math.floor(x * k); return xs; };
/* 身體：皮膚乘上增益、上衣褲子換色；ex：{ tp 上衣花樣, bp 褲子花樣, tights 光腿換成褲襪的顏色 }（服飾店的衣服） */
function bodyTex(B, gain, shirt, pants, clean, shoe, ex) {
  if (shoe === undefined) shoe = null; ex = ex || {};
  const skc = ex.bare && ex.skc != null ? rgb(ex.skc) : null, tp = ex.tp && PAT[ex.tp.p] ? ex.tp : null, bp = ex.bp && PAT[ex.bp.p] && !ex.bare ? ex.bp : null, tg = ex.tights != null ? ex.tights : null, bare = !!ex.bare, nk = ex.neck && NECK[ex.neck] ? ex.neck : null;
  if (!gain && shirt === null && pants === null && shoe === null && !tp && !bp && tg === null && !bare && !nk) return B.tex.body;
  const S = bodyStats(B), s = srcPix(B.img.body), a = s.d, d = new Uint8ClampedArray(a), xs = colIdx(S.W, s.w), ky = S.W / s.h;
  const G0 = gain ? gainLUT(gain) : null, C1 = shirt !== null && !tp ? clothLUT(rgb(shirt), S.topL) : null, C2 = pants !== null && !bp ? clothLUT(rgb(pants), S.botL) : null, C3 = shoe !== null ? clothLUT(rgb(shoe), S.shoeL) : null;
  const PT = tp ? patPaint(B, tp, shirt !== null ? rgb(shirt) : (S.top ? S.top.rgb : [136, 136, 136]), S.topL) : null, PB = bp ? patPaint(B, bp, pants !== null ? rgb(pants) : (S.bot ? S.bot.rgb : [60, 60, 60]), S.botL) : null;
  const TG = tg !== null ? rgb(tg) : null, o3 = [0, 0, 0];
  for (let y = 0, i = 0; y < s.h; y++) { const row = Math.floor(y * ky) * S.W; for (let x = 0; x < s.w; x++, i += 4) {
    const j = row + xs[x], lb = S.lab[j], mbare = bare && lb >= 4 ? S.mBot[j] : 0, ms = G0 ? S.mSkin[j] : 0, mt = C1 || PT ? S.mTop[j] : 0, mb = (C2 || PB) && !mbare ? S.mBot[j] : 0, mf = C3 ? S.mShoe[j] : 0, mg = TG && lb === 5 ? Math.min(255, S.mSkin[j] + mbare) : 0; if (!(ms | mt | mb | mf | mg | mbare)) continue;
    let r = a[i], g = a[i + 1], b = a[i + 2];
    if (clean && S.lab[j] === 3 && ms > 128) { const L = LUM(r, g, b); if (L < S.skinL * 0.7 || L > S.skinL * 1.4) { r = S.skin.rgb[0] | 0; g = S.skin.rgb[1] | 0; b = S.skin.rgb[2] | 0; } } // 換臉時胸口的項鍊抹掉（會被新脖子蓋掉一半）
    let R = r, Gg = g, Bb = b;
    if (ms) { const w = ms / 255; R += (G0[r] - R) * w; Gg += (G0[256 + g] - Gg) * w; Bb += (G0[512 + b] - Bb) * w; }
    if (mt) { const w = mt / 255; if (PT) { PT(j, LUM(r, g, b), o3); R += (o3[0] - R) * w; Gg += (o3[1] - Gg) * w; Bb += (o3[2] - Bb) * w; } else { const L = LUM(r, g, b) * 3; R += (C1[L] - R) * w; Gg += (C1[L + 1] - Gg) * w; Bb += (C1[L + 2] - Bb) * w; } }
    if (mb) { const w = mb / 255; if (PB) { PB(j, LUM(r, g, b), o3); R += (o3[0] - R) * w; Gg += (o3[1] - Gg) * w; Bb += (o3[2] - Bb) * w; } else { const L = LUM(r, g, b) * 3; R += (C2[L] - R) * w; Gg += (C2[L + 1] - Gg) * w; Bb += (C2[L + 2] - Bb) * w; } }
    if (mf) { const w = mf / 255, L = LUM(r, g, b) * 3; R += (C3[L] - R) * w; Gg += (C3[L + 1] - Gg) * w; Bb += (C3[L + 2] - Bb) * w; }
    if (mbare) { const w = mbare / 255, k = 0.93 + 0.07 * Math.min(1.6, LUM(r, g, b) / (S.botL + 1)), sg = lb === 4 && skc ? skc : G0 ? [G0[S.skin.rgb[0] | 0], G0[256 + (S.skin.rgb[1] | 0)], G0[512 + (S.skin.rgb[2] | 0)]] : S.skin.rgb; /* 屁股那塊（裙子裡面）用裙子的顏色：萬一從外套開口露出來也像裙子 */ R += (sg[0] * k - R) * w; Gg += (sg[1] * k - Gg) * w; Bb += (sg[2] * k - Bb) * w; r = R; g = Gg; b = Bb; } // 裙子裡的短褲變成光腿（低對比，看不出口袋）
    if (mg) { const w = mg / 255 * 0.9, k = Math.pow((LUM(r, g, b) + 10) / (S.skinL + 10), 0.8) * (0.86 + 0.14 * w); R += (TG[0] * k - R) * w; Gg += (TG[1] * k - Gg) * w; Bb += (TG[2] * k - Bb) * w; } // 褲襪：保留腿的明暗
    d[i] = R; d[i + 1] = Gg; d[i + 2] = Bb;
  } }
  if (nk) neckPaint(B, S, a, d, s.w, s.h, nk, G0, shirt !== null ? rgb(shirt) : (S.top ? S.top.rgb : [136, 136, 136]), !!(tp && tp.p === 'knit')); // 低胸、深V
  return outOf(s, d);
}

/* ===================== 低胸、深V：上衣前面的領口往下開（畫成皮膚），領口邊加蕾絲／羅紋／門襟，乳溝和布邊一點陰影 ===================== */
const NECK = LK.NECK = { // E(s)：新領口在胸前弧長 s（公分，0＝正中間）的高度（綁定姿勢的公分；女生骨架一樣，胸部最高點約 127～128）
  sw: { name: '低胸', E: s => { const a = Math.abs(s); return a < 7.2 ? 122.5 + 6.8 * Math.pow(Math.sin(Math.PI / 2 * a / 7.2), 0.75) : 129.3 + (a - 7.2) * 0.8; } }, // 甜心領：中間往下凹、兩邊包著胸部上緣
  v: { name: '深V', E: s => 118.5 + Math.abs(s) * 1.45 },
  u: { name: '低圓領', E: s => { const a = Math.min(1, Math.abs(s) / 11); return 123.5 + 11 * a * a; } },
};
const NTRIM = { Female_Adult_03: 'lace', Female_Adult_01: 'placket' }; // 領口邊：背心是蕾絲（針織花樣的是羅紋）、襯衫是門襟
/* 原本上衣前面領口的高度（每 0.5 公分一格，s＝-20～20） */
function neckLine(I) {
  if (I.nk0) return I.nk0;
  const S = bodyStats(I), pm = patMap(I), W = S.W, N = new Float32Array(81).fill(-1);
  for (let j = 0; j < W * W; j++) { if (S.lab[j] !== 3 || S.mTop[j] < 128) continue; const s = pm[j * 2], y = pm[j * 2 + 1]; if (Math.abs(s) > 20 || y < 105 || y > 150) continue; const b = Math.round((s + 20) * 2); if (y > N[b]) N[b] = y; }
  for (let b = 0; b < 81; b++) if (N[b] < 0) for (let e = 1; e < 81; e++) { const v = b - e >= 0 && N[b - e] > 0 ? N[b - e] : b + e < 81 && N[b + e] > 0 ? N[b + e] : -1; if (v > 0) { N[b] = v; break; } } // 沒量到的格子補旁邊的
  const M = Float32Array.from(N); for (let b = 0; b < 81; b++) { const w = []; for (let e = -3; e <= 3; e++) w.push(N[Math.max(0, Math.min(80, b + e))]); w.sort((x, z) => x - z); M[b] = w[3]; } // 中位數：抹掉零星的雜點
  return (I.nk0 = M);
}
function neckPaint(B, S, a, d, w, h, nk, G0, topC, knit) {
  const pm = patMap(B), N0 = neckLine(B), E = NECK[nk].E, W = S.W, tr = knit ? 'rib' : NTRIM[B.name] || 'bind', tw = tr === 'rib' ? 1.3 : tr === 'lace' ? 0.7 : tr === 'placket' ? 0.9 : 0.55, kx = W / w, ky = W / h;
  const s0 = headStats(B).bib.rgb, skin = G0 ? [G0[s0[0] | 0], G0[256 + (s0[1] | 0)], G0[512 + (s0[2] | 0)]] : s0, lace = topC.map(v => Math.min(255, v * 0.85 + 30)); // 蕾絲：同色、亮一點（黑背心配黑蕾絲）
  const n0 = s => { const f = Math.max(0, Math.min(79.999, (s + 20) * 2)), b = Math.floor(f), t = f - b; return N0[b] * (1 - t) + N0[b + 1] * t; };
  let bb = B.nkBox; if (!bb) { bb = [W, W, -1, -1]; for (let j = 0; j < W * W; j++) { if (S.lab[j] !== 3) continue; const s = pm[j * 2], y = pm[j * 2 + 1]; if (Math.abs(s) > 18 || y < 112 || y > 146) continue; const x = j % W, yy = (j - x) / W; if (x < bb[0]) bb[0] = x; if (yy < bb[1]) bb[1] = yy; if (x > bb[2]) bb[2] = x; if (yy > bb[3]) bb[3] = yy; } B.nkBox = bb; } // 胸前那一塊在貼圖的哪裡
  if (bb[2] < 0) return;
  const ya = Math.max(0, Math.floor((bb[1] - 1) / ky)), yb = Math.min(h, Math.ceil((bb[3] + 2) / ky)), xa = Math.max(0, Math.floor((bb[0] - 1) / kx)), xb = Math.min(w, Math.ceil((bb[2] + 2) / kx));
  for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
    const fx = (x + 0.5) * kx - 0.5, fy = (y + 0.5) * ky - 0.5, jn = Math.min(W - 1, Math.max(0, Math.round(fy))) * W + Math.min(W - 1, Math.max(0, Math.round(fx)));
    if (S.lab[jn] !== 3) continue;
    let ss = pm[jn * 2], yy = pm[jn * 2 + 1]; { const x0 = Math.floor(fx), y0 = Math.floor(fy), j0 = y0 * W + x0; // 布料座標用四格內插（邊緣才不會一格一格的）
      if (x0 >= 0 && y0 >= 0 && x0 + 1 < W && y0 + 1 < W && S.lab[j0] === 3 && S.lab[j0 + 1] === 3 && S.lab[j0 + W] === 3 && S.lab[j0 + W + 1] === 3) {
        const q = [j0, j0 + 1, j0 + W, j0 + W + 1], sv = q.map(k => pm[k * 2]), yv = q.map(k => pm[k * 2 + 1]);
        if (Math.max(...sv) - Math.min(...sv) < 1.5 && Math.max(...yv) - Math.min(...yv) < 1.5) { const tx = fx - x0, ty = fy - y0; ss = (sv[0] * (1 - tx) + sv[1] * tx) * (1 - ty) + (sv[2] * (1 - tx) + sv[3] * tx) * ty; yy = (yv[0] * (1 - tx) + yv[1] * tx) * (1 - ty) + (yv[2] * (1 - tx) + yv[3] * tx) * ty; } } }
    if (Math.abs(ss) > 18) continue; const e0 = E(ss), g = n0(ss) - e0; if (g < 0.2) continue;
    const fade = Math.min(1, (g - 0.2) / 1.2), e = tr === 'lace' ? e0 + 0.1 * Math.abs(Math.sin(ss * Math.PI / 1.3)) : e0, nT = n0(ss); // 蕾絲的邊是一個個淺淺的小波浪
    if (yy < e - tw - 0.3 || yy > nT + 1.2) continue; const above = yy > nT ? 1 - S.mSkin[jn] / 255 : 1; if (above <= 0.02) continue; // 原本領口上面：本來就是皮膚的不動，原本的蕾絲邊（不是上衣的顏色）一起蓋掉
    const i = (y * w + x) * 4, L = LUM(a[i], a[i + 1], a[i + 2]), sh = 1 + (Math.max(0.85, Math.min(1.1, (L + 8) / (S.topL + 8))) - 1) * 0.35; // 布的皺褶留一點點明暗就好（皮膚上不要有布紋）
    let R = d[i], Gg = d[i + 1], Bb = d[i + 2];
    if (yy < e + 0.1) { const t = Math.max(0, (e - yy) / tw); if (t < 1) { // 領口邊（布那一側）
      if (tr === 'lace') { const m = (t < 0.75 ? 0.75 : (1 - t) * 3) * fade, k = 0.92 + 0.08 * Math.cos(t * 3); R += (lace[0] * k - R) * m; Gg += (lace[1] * k - Gg) * m; Bb += (lace[2] * k - Bb) * m; if (Math.abs(t - 0.82) < 0.08) { const q = 1 - 0.25 * fade; R *= q; Gg *= q; Bb *= q; } } // 包邊：同色亮一點的一條滾邊，下緣一道車縫線（蕾絲的小洞在這個解析度只會變成雜點）
      else { let k = 1; if (tr === 'rib') { const al = ss * 0.57 + yy * 0.82 * (ss < 0 ? -1 : 1); k = (0.9 + 0.13 * (0.5 + 0.5 * Math.sin(al * 17.4))) * (t > 0.86 ? 0.82 : 1); } // 針織羅紋：跟領口垂直的一條條
        else if (tr === 'placket') k = t < 0.12 ? 0.74 : Math.abs(t - 0.62) < 0.08 && fr((ss * 0.6 + yy) / 0.45) < 0.65 ? 0.8 : 1; // 襯衫門襟：布邊＋一道車線
        else k = t < 0.18 ? 0.8 : 1;
        k = 1 + (k - 1) * fade; R *= k; Gg *= k; Bb *= k; } } }
    const bare = Math.max(0, Math.min(1, (yy - e) / 0.18 + 0.5)) * above; // 領口兩邊接回原本的地方：照新舊領口誰低自然收掉（顏色不要半透明混成灰色）
    if (bare > 0) { const u = Math.max(0, yy - e), cl = Math.exp(-ss * ss / 0.36) * Math.min(1, u / 1.4) * Math.max(0, Math.min(1, (130.5 - yy) / 2.5)), es = 0.24 * Math.exp(-u / 0.32), ib = 0.1 * Math.exp(-((Math.abs(ss) - 2) * (Math.abs(ss) - 2)) / 2) * Math.min(1, u / 2) * Math.max(0, Math.min(1, (131 - yy) / 3)), dv = 0.05 * Math.max(0, Math.min(1, (128.5 - yy) / 6));
      const k = sh * (1 - 0.34 * cl - es - ib - dv); R += (skin[0] * k - R) * bare; Gg += (skin[1] * k - Gg) * bare; Bb += (skin[2] * k - Bb) * bare; } // 乳溝、胸部內側一點陰影，布邊在皮膚上的影子
    d[i] = R; d[i + 1] = Gg; d[i + 2] = Bb;
  }
}
/* ===================== 服飾店的衣服：布料花樣、下半身換別人的腿、程序產生的裙子 ===================== */
/* 花樣：輸入布料上的座標（公分；s＝繞著身體或手腳的弧長、y＝沿著身體往上），輸出 [第二色比例, 第三色比例, 明暗] */
const fr = x => x - Math.floor(x), AA = 0.2, stp = (dd, r) => Math.max(0, Math.min(1, (r - dd) / AA + 0.5)); // dd < r → 1（邊緣柔一點）
const dm = (x, P) => Math.abs(fr(x / P + 0.5) - 0.5) * P; // 到最近的 P 倍數的距離
const hh2 = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u0 = x - xi, v0 = y - yi, u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0), a = hh2(xi, yi), b = hh2(xi + 1, yi), c = hh2(xi, yi + 1), d = hh2(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const PAT = LK.PAT = {
  stripe: (s, y, o) => { o[0] = stp(dm(y, 2.4), 0.55); o[1] = 0; o[2] = 1; }, // 細橫條紋
  wide: (s, y, o) => { o[0] = stp(dm(y, 8), 2); o[1] = 0; o[2] = 1; }, // 寬條紋
  pin: (s, y, o) => { o[0] = stp(dm(s, 1.8), 0.16); o[1] = 0; o[2] = 1; }, // 細直條紋
  check: (s, y, o) => { o[0] = (stp(dm(y, 2.4), 0.6) + stp(dm(s, 2.4), 0.6)) / 2; o[1] = 0; o[2] = 1; }, // 小格子（重疊的地方最深）
  plaid: (s, y, o) => { // 格紋（像真的蘇格蘭格子布）：直的紗、橫的紗各自有寬帶、細線，交叉的地方兩色各半（兩條寬帶交叉才是全深色），細細的斜紋
    const band = v => Math.max(stp(dm(v, 10), 2.4), stp(Math.abs(dm(v + 5, 10) - 1.7), 0.17)), line = v => stp(dm(v + 5, 10), 0.2);
    const ls = line(s), ly = line(y); o[1] = (ls + ly) / 2; o[0] = Math.min(1 - o[1], (band(s) * (1 - ls) + band(y) * (1 - ly)) / 2); o[2] = fr((s + y) / 0.34) < 0.5 ? 1.025 : 0.975; },
  dot: (s, y, o) => { const cy = Math.round(y / 3), ss = s + (cy & 1) * 1.5, cx = Math.round(ss / 3); o[0] = stp(Math.hypot(ss - cx * 3, y - cy * 3), 0.62); o[1] = 0; o[2] = 1; }, // 點點
  floral: (s, y, o) => { // 碎花：五瓣小花（花心第三色）＋小一點的花
    o[0] = 0; o[1] = 0; o[2] = 1;
    for (const [P, R0, k] of [[4.6, 1.15, 0], [4.6, 0.7, 1]]) { const xx = s + k * 2.3, yy = y + k * 2.3, ci = Math.floor(xx / P), cj = Math.floor(yy / P), jx = (hh2(ci, cj + k * 99) - 0.5) * 1.4, jy = (hh2(ci + 17, cj) - 0.5) * 1.4;
      const dx = xx - (ci + 0.5) * P - jx, dy = yy - (cj + 0.5) * P - jy, dd = Math.hypot(dx, dy), ph = Math.atan2(dy, dx) + hh2(ci, cj) * 6.28, rr = R0 * (0.5 + 0.5 * Math.abs(Math.cos(2.5 * ph)));
      const c = stp(dd, R0 * 0.28), pe = stp(dd, rr); if (c > o[1]) o[1] = c; o[0] = Math.max(o[0], Math.min(1 - o[1], pe)); }
  },
  knit: (s, y, o) => { o[0] = 0; o[1] = 0; o[2] = 0.9 + 0.1 * (0.5 + 0.5 * Math.sin(s / 0.62 * 6.283)) + (vn(s * 3, y * 3) - 0.5) * 0.04; }, // 針織：直的羅紋
  camo: (s, y, o) => { const n1 = vn(s / 7, y / 7) * 0.65 + vn(s / 3, y / 3) * 0.35, n2 = vn(s / 6 + 31, y / 6 + 17) * 0.7 + vn(s / 2.5 + 5, y / 2.5) * 0.3; o[0] = stp(-n1, -0.56); o[1] = Math.min(1 - o[0], stp(-n2, -0.6)); o[2] = 1; }, // 迷彩
  leopard: (s, y, o) => { const P = 4.2, ci = Math.floor(s / P), cj = Math.floor(y / P), dx = s - (ci + 0.5) * P - (hh2(ci, cj) - 0.5) * 1.6, dy = y - (cj + 0.5) * P - (hh2(ci + 9, cj) - 0.5) * 1.6, dd = Math.hypot(dx, dy * 1.25) * (0.85 + 0.3 * vn(s * 1.3, y * 1.3)), ph = Math.atan2(dy, dx);
    o[0] = stp(Math.abs(dd - 1.05), 0.26) * (Math.cos(ph * 3 + ci) > -0.55 ? 1 : 0); o[1] = Math.min(1 - o[0], stp(dd, 0.75) * 0.8); o[2] = 1; }, // 豹紋
  track: (s, y, o) => { const d = Math.abs(Math.abs(s) - 11); o[0] = stp(Math.abs(d - 0.75), 0.32); o[1] = 0; o[2] = 1; }, // 運動褲：褲管外側兩條直線
  denim: (s, y, o) => { o[0] = 0; o[1] = 0; o[2] = 0.93 + 0.08 * (fr((s + y) / 0.32) < 0.5 ? 1 : 0) + (vn(s * 2, y * 0.6) - 0.5) * 0.12; }, // 牛仔布：斜紋＋刷色
};
LK.PATNAME = { stripe: '條紋', wide: '寬條紋', pin: '細直條紋', check: '格子', plaid: '格紋', dot: '點點', floral: '碎花', knit: '針織', camo: '迷彩', leopard: '豹紋', denim: '牛仔', track: '運動條' };
/* 身體貼圖每一格對應布料座標（s, y）：軀幹繞身體中軸、手臂繞手臂、腿繞腿（條紋在袖子、褲管上才會是一圈一圈的） */
function patMap(I) {
  if (I.pm) return I.pm;
  const S = bodyStats(I), W = S.W, pm = new Float32Array(W * W * 2), UV = I.mesh.geometry.attributes.uv.array, Pp = I.mesh.geometry.attributes.position.array, v = new THREE.Vector3();
  const bp = n => new THREE.Vector3().setFromMatrixPosition(I.bind[I.idx[n]]);
  const arm = ['L', 'R'].map(sd => { const a = bp('Bip01_' + sd + '_UpperArm'), h = bp('Bip01_' + sd + '_Hand'), dir = h.clone().sub(a).normalize(), up = new V3(0, 0, 1).cross(dir).normalize(), fw = dir.clone().cross(up); return { a, dir, up, fw }; });
  const leg = ['L', 'R'].map(sd => { const t = bp('Bip01_' + sd + '_Thigh'), c = bp('Bip01_' + sd + '_Calf'); return { x: (t.x + c.x) / 2, z: (t.z + c.z) / 2 }; });
  const cz = bp('Bip01_Spine').z, q = new V3();
  const P3 = [new V3(), new V3(), new V3()];
  for (let t = 0; t < I.triMat.length; t++) {
    if (I.kind[I.triMat[t]] !== 'body') continue;
    for (let k = 0; k < 3; k++) P3[k].fromArray(Pp, (t * 3 + k) * 3).applyMatrix4(I.bindM);
    const px = [0, 1, 2].map(k => [(UV[(t * 3 + k) * 2] % 1) * W, (1 - UV[(t * 3 + k) * 2 + 1] % 1) * W]);
    const x0 = Math.max(0, Math.floor(Math.min(px[0][0], px[1][0], px[2][0])) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(px[0][0], px[1][0], px[2][0])) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(px[0][1], px[1][1], px[2][1])) - 1), y1 = Math.min(W - 1, Math.ceil(Math.max(px[0][1], px[1][1], px[2][1])) + 1);
    const [a, b, cc] = px, den = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, l1 = ((b[1] - cc[1]) * (X - cc[0]) + (cc[0] - b[0]) * (Y - cc[1])) / den, l2 = ((cc[1] - a[1]) * (X - cc[0]) + (a[0] - cc[0]) * (Y - cc[1])) / den, l3 = 1 - l1 - l2;
      if (l1 < -0.03 || l2 < -0.03 || l3 < -0.03) continue;
      v.set(0, 0, 0).addScaledVector(P3[0], l1).addScaledVector(P3[1], l2).addScaledVector(P3[2], l3);
      const j = y * W + x, L = S.lab[j]; let ss, yy;
      if (L === 1 || L === 2) { const A = arm[v.x >= 0 ? 0 : 1]; q.copy(v).sub(A.a); yy = -q.dot(A.dir); ss = Math.atan2(q.dot(A.up), q.dot(A.fw)) * 5; } // 手臂：沿著手臂的距離、繞手臂的弧長
      else if (L === 5 || L === 6) { const G2 = leg[v.x >= 0 ? 0 : 1]; yy = v.y; ss = Math.atan2(v.x - G2.x, v.z - G2.z) * 7; }
      else { yy = v.y; ss = Math.atan2(v.x, v.z - cz) * 15; }
      pm[j * 2] = ss; pm[j * 2 + 1] = yy;
    }
  }
  return (I.pm = pm);
}
/* 花樣上色：底色＋第二色＋第三色，再乘上原本貼圖的明暗（皺褶、縫線保留） */
function patPaint(I, pat, base, Lref) {
  const pm = patMap(I), f = PAT[pat.p], c2 = rgb(pat.c2 != null ? pat.c2 : 0xf4f4f0), c3 = rgb(pat.c3 != null ? pat.c3 : 0xe8c040), pw = Lref < 50 ? 0.55 : 0.85, KL = new Float32Array(256), o = [0, 0, 1];
  for (let L = 0; L < 256; L++) KL[L] = Math.pow((L + 8) / (Lref + 8), pw);
  return (j, L, out) => { f(pm[j * 2], pm[j * 2 + 1], o); const k = KL[L] * o[2], k1 = 1 - o[0] - o[1]; out[0] = (base[0] * k1 + c2[0] * o[0] + c3[0] * o[1]) * k; out[1] = (base[1] * k1 + c2[1] * o[0] + c3[1] * o[1]) * k; out[2] = (base[2] * k1 + c2[2] * o[0] + c3[2] * o[1]) * k; };
}
/* 三角形在身體的哪裡（主要骨頭）：1 手、2 手臂、3 軀幹、4 屁股、5 腿、6 腳 */
function triCat(I) {
  if (I.tcat) return I.tcat;
  const g = I.mesh.geometry.attributes, si = g.skinIndex.array, sw = g.skinWeight.array, nt = I.triMat.length, out = new Uint8Array(nt);
  const cat = I.names.map(n => /Hand|Finger/.test(n) ? 1 : /UpperArm|Forearm/.test(n) ? 2 : /Spine|Neck|Clavicle|Head/.test(n) ? 3 : /Pelvis|^Bip01$/.test(n) ? 4 : /Thigh|Calf/.test(n) ? 5 : /Foot|Toe/.test(n) ? 6 : 0);
  const dom = v => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return b; };
  for (let t = 0; t < nt; t++) { const c0 = cat[dom(t * 3)], c1 = cat[dom(t * 3 + 1)], c2 = cat[dom(t * 3 + 2)]; out[t] = c0 === c1 || c0 === c2 ? c0 : c1 === c2 ? c1 : Math.max(c0, c1, c2); }
  return (I.tcat = out);
}
/* 這個三角形是上衣（看貼圖遮罩）、它的中心高度（綁定姿勢，公分） */
function triTop(I, t) { const S = bodyStats(I), UV = I.mesh.geometry.attributes.uv.array; let u = 0, w = 0; for (let k = 0; k < 3; k++) { u += UV[(t * 3 + k) * 2] % 1; w += UV[(t * 3 + k) * 2 + 1] % 1; } const j = Math.min(S.W - 1, Math.floor((1 - w / 3) * S.W)) * S.W + Math.min(S.W - 1, Math.floor(u / 3 * S.W)); return S.mTop[j] > S.mBot[j] && S.mTop[j] > 40; }
/* 下半身的衣服（褲子、短褲、腿）：Rocketbox 的身體貼圖，腿在左右兩欄——女生的在下半（左下、右下），男生的在上半（左上、右上；下半是袖子），中間一欄是上衣
   （深色的上衣跟褲子用顏色分不出來，用位置） */
function legsUp(I) {
  if (I.legUp !== undefined) return I.legUp; const tc = triCat(I), UV = I.mesh.geometry.attributes.uv.array; let s = 0, n = 0;
  for (let t = 0; t < tc.length; t++) { if (tc[t] !== 5 || I.triMat[t] !== 0) continue; let u = 0, w = 0; for (let k = 0; k < 3; k++) { u += UV[(t * 3 + k) * 2] % 1; w += UV[(t * 3 + k) * 2 + 1] % 1; } u /= 3; if (u < 0.34 || u > 0.66) { s += 1 - w / 3; n++; } }
  return (I.legUp = n > 0 && s / n < 0.5);
}
function legUV(I, t) { const UV = I.mesh.geometry.attributes.uv.array; let u = 0, w = 0; for (let k = 0; k < 3; k++) { u += UV[(t * 3 + k) * 2] % 1; w += UV[(t * 3 + k) * 2 + 1] % 1; } u /= 3; const y = 1 - w / 3; return (u < 0.34 || u > 0.66) && (legsUp(I) ? y < 0.5 : y > 0.47); }
const _cy = new THREE.Vector3();
function triY(I, t) { const P = I.mesh.geometry.attributes.position.array; let y = 0; for (let k = 0; k < 3; k++) y += _cy.fromArray(P, (t * 3 + k) * 3).applyMatrix4(I.bindM).y; return y / 3; }
/* 裙子的款式：腰的高度、裙襬高度（綁定姿勢的公分，女生的骨架都一樣）、往外張的斜率、跟著大腿動的程度、百褶的褶數 */
const SKIRT = LK.SKIRT = { // fold：裙襬波浪最深幾公分、nf：一圈幾個波浪（窄裙、百褶裙沒有）
  mini: { name: '短裙', top: 99.5, hem: 66, flare: 0.24, follow: 1, fold: 1.3, nf: 9 },
  micro: { name: '超短裙', top: 99.5, hem: 72.5, flare: 0.2, follow: 1, fold: 0.9, nf: 9 },
  pleat: { name: '百褶裙', top: 100, hem: 56, flare: 0.3, follow: 0.95, pleats: 26 },
  micropl: { name: '超短百褶裙', top: 99.5, hem: 73, flare: 0.3, follow: 0.95, pleats: 24 },
  pencil: { name: '窄裙', top: 101, hem: 51, flare: -0.02, follow: 1 },
  midi: { name: '傘裙', top: 100, hem: 36, flare: 0.3, follow: 0.85, fold: 3.2, nf: 11 },
  maxi: { name: '長裙', top: 100, hem: 11, flare: 0.15, follow: 0.7, fold: 3.4, nf: 12 },
};
const V3 = THREE.Vector3;
/* 裙子會動的部分：每一格在 CPU 上算（著色器版在 Intel 顯示卡上編譯會卡死整頁）。
   ‧中間那一片（兩腿之間的前片、後片）跟著「比較往外頂」的那條腿（前片跟往前的腿、後片跟往後的腿）；一般的骨架權重只能固定比例混兩條腿，走路時中間會被拉進腿裡
   ‧膝蓋以下的後片也跟一點小腿（跑步往後踢時把裙子往後頂）
   ‧最後把每個點推到大腿、小腿的膠囊外面（腿怎麼動都不會穿出來）
   做法：加一根虛擬骨頭（跟骨盆一起動），裙子的點綁在它身上，每格把算好的位置寫回網格（相對骨盆、綁定姿勢的座標） */
const _sm = new THREE.Matrix4(), _si = new THREE.Matrix4(), _sv = new THREE.Vector3();
class SkirtBone extends THREE.Bone {
  constructor() { super(); this.lk = null; this._b = null; this._k = new Float32Array(80); }
  copy(src, rec) { super.copy(src, rec); this.lk = src.lk; return this; }
  updateWorldMatrix() { this.updateMatrixWorld(); } // 不照自己的本地矩陣（世界矩陣是算出來的）
  updateMatrixWorld() {
    const L = this.lk; if (!L || !this.parent) { this.matrixWorld.identity(); return; }
    const b = this._b || (this._b = L.names.map(n => this.parent.getObjectByName(n))); if (b.some(x => !x)) { this.matrixWorld.identity(); return; }
    this.matrixWorld.multiplyMatrices(b[0].matrixWorld, L.inv[0]); // 跟骨盆一起動（綁定姿勢 → 現在）
    let same = L.last === this; const k = this._k; for (let j = 0; j < 5; j++) { const e = b[j].matrixWorld.elements; for (let q = 0; q < 16; q++) { const v = e[q]; if (k[j * 16 + q] !== v) { same = false; k[j * 16 + q] = v; } } }
    if (same || LK.skirtOff) return; L.last = this; const a = L.an ? this._a || (this._a = L.an.names.map(n => this.parent.getObjectByName(n))) : null; skirtDeform(L, b, this.matrixWorld, a && a.every(x => x) ? a : null);
  }
}
function skirtDeform(L, b, SP, ab) {
  const D = L.dyn, R = L.R, iS = _si.copy(SP).invert();
  const AH = ab ? D.AH : null, AW = D.AW, AL = ab ? L.an.AL : null, AM = ab ? L.an.M : null; if (ab) for (let j = 0; j < ab.length; j++) AM[j].multiplyMatrices(iS, _sm.multiplyMatrices(ab[j].matrixWorld, L.an.inv[j])); // 外套下襬用到的骨頭（相對骨盆）
  for (let j = 1; j < 5; j++) R[j].multiplyMatrices(iS, _sm.multiplyMatrices(b[j].matrixWorld, L.inv[j])); // 大腿、小腿相對骨盆（綁定姿勢的座標，公分）
  const e1 = R[1].elements, e2 = R[2].elements, e3 = R[3].elements, e4 = R[4].elements, LG = D.legs, jt = L.jt;
  const tf = (e, i, o) => { const x = LG[i * 4], y = LG[i * 4 + 1], z = LG[i * 4 + 2]; jt[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; jt[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; jt[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; };
  for (let k = 0; k < 6; k++) { tf(k < 3 ? e1 : e3, k, k * 3); tf(k < 3 ? e2 : e4, 6 + k, 18 + k * 3); } // 左腿 6 截、右腿 6 截（大腿跟大腿骨、小腿跟小腿骨）
  const U = D.U, DB = D.DB, DN = D.DN, DW = D.DW, CP = D.CP, P = L.P;
  const push = (o, a, c, ra, rb, nx, nz) => { // 點在腿的膠囊裡面：順著裙子往外的方向推出去（布蓋在腿上；往四面撐開的話小腿往後踢時裙襬會被撕成鋸齒）
    const ax = jt[a], ay = jt[a + 1], az = jt[a + 2], bx = jt[c] - ax, by = jt[c + 1] - ay, bz = jt[c + 2] - az, L2 = bx * bx + by * by + bz * bz;
    let u = ((P[o] - ax) * bx + (P[o + 1] - ay) * by + (P[o + 2] - az) * bz) / (L2 || 1); u = u < 0 ? 0 : u > 1 ? 1 : u;
    const cx = ax + bx * u, cy = ay + by * u, cz = az + bz * u, dx = P[o] - cx, dy = P[o + 1] - cy, dz = P[o + 2] - cz, l2 = dx * dx + dy * dy + dz * dz, r = ra + (rb - ra) * u;
    if (l2 >= r * r) return;
    const il = 1 / Math.sqrt(L2 || 1), qx = bx * il, qy = by * il, qz = bz * il, an = nx * qx + nz * qz, mx = nx - an * qx, my = -an * qy, mz = nz - an * qz, m2 = mx * mx + my * my + mz * mz; // 在跟腿垂直的平面上解：走多遠才出得去
    const ad = dx * qx + dy * qy + dz * qz, wx = dx - ad * qx, wy = dy - ad * qy, wz = dz - ad * qz, wm = wx * mx + wy * my + wz * mz, w2 = wx * wx + wy * wy + wz * wz;
    if (m2 > 0.05 && u > 0 && u < 1) { const sq = Math.sqrt(Math.max(0, wm * wm - m2 * (w2 - r * r))), t2 = (-wm + sq) / m2; if (t2 > 0) { P[o] += nx * t2; P[o + 2] += nz * t2; return; } }
    const l = Math.sqrt(l2); if (l > 1e-4) { const f = r / l; P[o] = cx + dx * f; P[o + 1] = cy + dy * f; P[o + 2] = cz + dz * f; } };
  for (let u = 0; u < U; u++) { const o = u * 3, x = DB[o], y = DB[o + 1], z = DB[o + 2];
    if (!CP[u]) { P[o] = x; P[o + 1] = y; P[o + 2] = z; continue; }
    const t = DW[u * 4], sm = DW[u * 4 + 1], cw = DW[u * 4 + 2], cc = DW[u * 4 + 3], c0 = 1 - cw;
    let lx = e1[0] * x + e1[4] * y + e1[8] * z + e1[12], ly = e1[1] * x + e1[5] * y + e1[9] * z + e1[13], lz = e1[2] * x + e1[6] * y + e1[10] * z + e1[14];
    let rx = e2[0] * x + e2[4] * y + e2[8] * z + e2[12], ry = e2[1] * x + e2[5] * y + e2[9] * z + e2[13], rz = e2[2] * x + e2[6] * y + e2[10] * z + e2[14];
    if (cw > 0) { lx = lx * c0 + (e3[0] * x + e3[4] * y + e3[8] * z + e3[12]) * cw; ly = ly * c0 + (e3[1] * x + e3[5] * y + e3[9] * z + e3[13]) * cw; lz = lz * c0 + (e3[2] * x + e3[6] * y + e3[10] * z + e3[14]) * cw;
      rx = rx * c0 + (e4[0] * x + e4[4] * y + e4[8] * z + e4[12]) * cw; ry = ry * c0 + (e4[1] * x + e4[5] * y + e4[9] * z + e4[13]) * cw; rz = rz * c0 + (e4[2] * x + e4[6] * y + e4[10] * z + e4[14]) * cw; }
    let sd = sm; if (cc > 0) { const d = (lx - rx) * DN[o] + (lz - rz) * DN[o + 2], q = Math.max(0, Math.min(1, d / 3 + 0.5)), pk = q * q * (3 - 2 * q); sd = sm + (pk - sm) * cc; } // 哪條腿把這一片往外頂得比較多就跟哪條
    P[o] = x + t * (lx * sd + rx * (1 - sd) - x); P[o + 1] = y + t * (ly * sd + ry * (1 - sd) - y); P[o + 2] = z + t * (lz * sd + rz * (1 - sd) - z);
    if (AH && AH[u] > 0) { const h = AH[u]; let ax = 0, ay = 0, az = 0; for (let c = 0; c < 4; c++) { const w = AW[u * 4 + c]; if (!w) continue; const e = AM[AL[u * 4 + c]].elements; ax += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); ay += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); az += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); } P[o] += h * (ax - P[o]); P[o + 1] += h * (ay - P[o + 1]); P[o + 2] += h * (az - P[o + 2]); } } // 剛從外套下襬出來的地方：跟著下襬動
  const NA1 = D.NA + 1, Q = L.Q, it = LK.sit != null ? LK.sit : 10; for (let r = 0; r < it; r++) { Q.set(P); for (let u = 0; u < U; u++) { if (!CP[u]) continue; const k = u % NA1, a = (k === 0 ? u + NA1 - 2 : u - 1) * 3, c = (k >= NA1 - 2 ? u - k + (k === NA1 - 2 ? 0 : 1) : u + 1) * 3, o = u * 3; for (let q = 0; q < 3; q++) P[o + q] = DB[o + q] + (Q[a + q] - DB[a + q] + 2 * (Q[o + q] - DB[o + q]) + Q[c + q] - DB[c + q]) / 4; } } // 左右抹平「移動量」（每一圈第 0 個和最後一個是同一點）：抹位置的話百褶的褶子、裙襬的波浪每格都被抹掉
  const SD = L.SD, SE = L.SE; SD.fill(0);
  const SB = L.SB; for (let g = 0; g < 2; g++) for (let k = 0; k < 5; k++) { const a = (g * 6 + k) * 3, rr = Math.max(LG[(g * 6 + k) * 4 + 3], LG[(g * 6 + k) * 4 + 7]), s6 = (g * 5 + k) * 6; for (let d = 0; d < 3; d++) { const p0 = jt[a + d], p1 = jt[a + 3 + d]; SB[s6 + d * 2] = (p0 < p1 ? p0 : p1) - rr; SB[s6 + d * 2 + 1] = (p0 > p1 ? p0 : p1) + rr; } } // 每一截腿的外框：點在框外就不用算
  for (let u = 0; u < U; u++) { if (!CP[u] || DW[u * 4] <= 0.05) continue; const o = u * 3, x0 = P[o], z0 = P[o + 2]; for (let g = 0; g < 2; g++) for (let k = 0; k < 5; k++) { const s6 = (g * 5 + k) * 6, px = P[o], py = P[o + 1], pz = P[o + 2]; if (px < SB[s6] || px > SB[s6 + 1] || py < SB[s6 + 2] || py > SB[s6 + 3] || pz < SB[s6 + 4] || pz > SB[s6 + 5]) continue; const a = g * 6 + k; push(o, a * 3, a * 3 + 3, LG[a * 4 + 3], LG[a * 4 + 7], DN[o], DN[o + 2]); } SD[u] = Math.max(0, (P[o] - x0) * DN[o] + (P[o + 2] - z0) * DN[o + 2]); }
  { const fo = 0.85, nd = LK.dil != null ? LK.dil : 8; SE.set(SD); for (let r = 0; r < nd; r++) { let any = false; for (let u = 0; u < U; u++) { if (!CP[u]) continue; const k = u % NA1, lf = k === 0 ? u + NA1 - 2 : u - 1, rt = k >= NA1 - 2 ? u - k + (k === NA1 - 2 ? 0 : 1) : u + 1; let m = Math.max(SE[lf], SE[rt]); if (u >= NA1) m = Math.max(m, SE[u - NA1]); if (u + NA1 < U) m = Math.max(m, SE[u + NA1]); m *= fo; if (m > SE[u]) { SE[u] = m; any = true; } } if (!any) break; } // 被腿頂出去的地方，旁邊的布也跟著被撐起來（不然裙襬會有一根根尖刺）
    for (let u = 0; u < U; u++) { const e = SE[u] - SD[u]; if (e > 0.01 && CP[u]) { const o = u * 3; P[o] += DN[o] * e; P[o + 2] += DN[o + 2] * e; } } }
  // 法線（百褶：一片一片平的；其他：平滑）→ 寫回網格（B 的網格座標）
  const idx = D.idx, nf = idx.length / 3, N = L.N, FN = L.FN; N.fill(0);
  for (let f = 0; f < nf; f++) { const A = idx[f * 3] * 3, B2 = idx[f * 3 + 1] * 3, C = idx[f * 3 + 2] * 3, cbx = P[C] - P[B2], cby = P[C + 1] - P[B2 + 1], cbz = P[C + 2] - P[B2 + 2], abx = P[A] - P[B2], aby = P[A + 1] - P[B2 + 1], abz = P[A + 2] - P[B2 + 2];
    const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx; FN[f * 3] = nx; FN[f * 3 + 1] = ny; FN[f * 3 + 2] = nz;
    if (!D.pleat) { N[A] += nx; N[A + 1] += ny; N[A + 2] += nz; N[B2] += nx; N[B2 + 1] += ny; N[B2 + 2] += nz; N[C] += nx; N[C + 1] += ny; N[C + 2] += nz; } }
  const ib = L.ib, pa = L.pos.array, na = L.nrm.array, o0 = D.o, TP = L.TP, TN = L.TN, nrmT = (S, q, T, t) => { const nx = S[q], ny = S[q + 1], nz = S[q + 2], mx = ib[0] * nx + ib[4] * ny + ib[8] * nz, my = ib[1] * nx + ib[5] * ny + ib[9] * nz, mz = ib[2] * nx + ib[6] * ny + ib[10] * nz, l = Math.sqrt(mx * mx + my * my + mz * mz) || 1; T[t] = mx / l; T[t + 1] = my / l; T[t + 2] = mz / l; };
  for (let u = 0; u < U; u++) { if (!CP[u]) continue; const o = u * 3, x = P[o], y = P[o + 1], z = P[o + 2]; TP[o] = ib[0] * x + ib[4] * y + ib[8] * z + ib[12]; TP[o + 1] = ib[1] * x + ib[5] * y + ib[9] * z + ib[13]; TP[o + 2] = ib[2] * x + ib[6] * y + ib[10] * z + ib[14]; if (!D.pleat) nrmT(N, o, TN, o); } // 每個格點換一次座標，再抄到三角形的頂點上
  if (D.pleat) for (let f = 0; f < nf; f++) nrmT(FN, f * 3, FN, f * 3);
  for (let k = 0; k < idx.length; k++) { const u = idx[k]; if (!CP[u]) continue; const o = u * 3, w = (o0 + k) * 3; pa[w] = TP[o]; pa[w + 1] = TP[o + 1]; pa[w + 2] = TP[o + 2]; const S = D.pleat ? FN : TN, q = D.pleat ? (k / 3 | 0) * 3 : o; na[w] = S[q]; na[w + 1] = S[q + 1]; na[w + 2] = S[q + 2]; }
  for (const at of [L.pos, L.nrm]) { at.updateRange.offset = o0 * 3; at.updateRange.count = idx.length * 3; at.needsUpdate = true; }
  LK.skirtN = (LK.skirtN || 0) + 1;
}
/* 組好模型後：加虛擬骨頭、接上要寫回的網格 */
function skirtRig(B, fbx, sm, geo) {
  const D = geo.userData.dyn; if (!D) return;
  const names = ['Bip01_Pelvis', 'Bip01_L_Thigh', 'Bip01_R_Thigh', 'Bip01_L_Calf', 'Bip01_R_Calf'], ix = names.map(n => B.idx[n]); if (ix.some(i => i === undefined)) return;
  const sk = sm.skeleton, vb = new SkirtBone(); vb.name = 'LK_Skirt'; fbx.add(vb);
  vb.lk = { dyn: D, names, inv: ix.map(i => sk.boneInverses[i].clone()), R: [0, 1, 2, 3, 4].map(() => new THREE.Matrix4()), jt: new Float32Array(36), P: new Float32Array(D.U * 3), Q: new Float32Array(D.U * 3), SD: new Float32Array(D.U), SE: new Float32Array(D.U), N: new Float32Array(D.U * 3), FN: new Float32Array(D.idx.length), TP: new Float32Array(D.U * 3), TN: new Float32Array(D.U * 3), SB: new Float32Array(60), ib: B.bindInv.elements, pos: geo.attributes.position, nrm: geo.attributes.normal, last: null };
  if (D.AH) { const ab = []; for (let u = 0; u < D.U; u++) if (D.AH[u] > 0) for (let c = 0; c < 4; c++) if (D.AW[u * 4 + c] > 0 && ab.indexOf(D.AI[u * 4 + c]) < 0) ab.push(D.AI[u * 4 + c]); // 外套下襬下面那一段用到的骨頭
    const AL = new Uint8Array(D.AI.length); for (let q = 0; q < AL.length; q++) AL[q] = Math.max(0, ab.indexOf(D.AI[q])); vb.lk.an = { names: ab.map(i => B.names[i]), inv: ab.map(i => sk.boneInverses[i].clone()), M: ab.map(() => new THREE.Matrix4()), AL }; }
  sm.bind(new THREE.Skeleton(sk.bones.concat([vb]), sk.boneInverses.concat([new THREE.Matrix4()])), sm.bindMatrix);
}
/* 裙子的布料貼圖：整圈攤開畫（u：從正前方往左繞一圈，v：從腰往下到裙襬），布料花樣之外畫上腰帶、縫線、車線、口袋、拉鍊、裙襬這些細節；
   另外做一張法線貼圖（縫線凹下去、車線和腰帶凸起來），近看才有布的立體感。T：{ P 腰圍, top 最上面的高度, Lc 長度, yH 裙襬高度, NP 百褶數 }（公分）；dress：洋裝（上下同一塊布，腰上只有一條接縫） */
let SKN = null; // 布紋雜訊表（共用）
function skirtTex(sk, T, dress) {
  const K = SKIRT[sk.k] || SKIRT.mini, P = T.P, W = Math.round(P * Math.min(10.5, 1024 / P)), PX = W / P, H = Math.max(64, Math.min(960, Math.round(T.Lc * PX))), PY = H / T.Lc, top = T.top; // 每公分 10 格左右（長裙的貼圖太大畫很久）
  const f = PAT[sk.p], c1 = rgb(sk.c), c2 = rgb(sk.c2 != null ? sk.c2 : 0xf4f4f0), c3 = rgb(sk.c3 != null ? sk.c3 : 0xe8c040), o = [0, 0, 1];
  const CB = new Float32Array(W * H * 3), HB = new Float32Array(W * H), SB = new Float32Array(W * H).fill(1), denim = sk.p === 'denim', NP = T.NP || 0;
  // 1) 布：花樣（前後正中間左右對稱，前面正中間沒有接縫）＋布紋、紗的粗細不勻（雜訊先做成表格查；碎花、豹紋、迷彩這種慢的花樣隔一格算、中間內插）
  const NZ = SKN || (SKN = (() => { const t = new Float32Array(2 * 65536); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { t[j * 256 + i] = vn(i / 1.3, j / 1.3); t[65536 + j * 256 + i] = vn(i / 16 + 11, j / 2.3); } return t; })());
  const slow = f && (sk.p === 'floral' || sk.p === 'leopard' || sk.p === 'camo'), GW = (W >> 1) + 2, GH = (H >> 1) + 2, GP = slow ? new Float32Array(GW * GH * 3) : null;
  if (slow) for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) { f(Math.abs((gx * 2 + 0.5) / PX - P / 2), top - (gy * 2 + 0.5) / PY, o); const q = (gy * GW + gx) * 3; GP[q] = o[0]; GP[q + 1] = o[1]; GP[q + 2] = o[2]; }
  for (let y = 0, i = 0; y < H; y++) { const yy = top - (y + 0.5) / PY, gy = y >> 1, ty = (y & 1) * 0.5; for (let x = 0; x < W; x++, i++) {
    const s = (x + 0.5) / PX, ps = Math.abs(s - P / 2);
    if (slow) { const gx = x >> 1, tx = (x & 1) * 0.5, q0 = (gy * GW + gx) * 3, q1 = q0 + GW * 3; for (let c = 0; c < 3; c++) o[c] = (GP[q0 + c] * (1 - tx) + GP[q0 + 3 + c] * tx) * (1 - ty) + (GP[q1 + c] * (1 - tx) + GP[q1 + 3 + c] * tx) * ty; } else if (f) f(ps, yy, o); else { o[0] = 0; o[1] = 0; o[2] = 1; }
    const wv = NZ[(y & 255) * 256 + (x & 255)], sl = NZ[65536 + (y & 255) * 256 + (x & 255)], k = o[2] * (0.965 + 0.05 * wv) * (0.985 + 0.03 * sl), k1 = 1 - o[0] - o[1];
    CB[i * 3] = (c1[0] * k1 + c2[0] * o[0] + c3[0] * o[1]) * k; CB[i * 3 + 1] = (c1[1] * k1 + c2[1] * o[0] + c3[1] * o[1]) * k; CB[i * 3 + 2] = (c1[2] * k1 + c2[2] * o[0] + c3[2] * o[1]) * k;
    HB[i] = (wv - 0.5) * 0.25 + (denim ? (o[2] - 0.97) * 2.5 : 0);
  } }
  // 2) 畫細節的小工具（座標都是公分：s＝從正前方往左的弧長，d＝從最上面往下）
  const wrap = x => ((x % W) + W) % W, Lm = LUM(c1[0], c1[1], c1[2]);
  const TH = denim ? [206, 142, 62] : Lm < 60 ? c1.map(v => Math.min(255, v * 1.35 + 14)) : c1.map(v => v * 0.78); // 車線的顏色：牛仔布用金黃色，其他用同色系深一點（深色布淺一點）
  const dot = (s, d, r, c, a, h, m, dome) => { // 一個圓點：c 顏色（a 不透明度）、h 高度（正：凸、負：凹）、m 壓暗多少、dome 圓頂（鈕扣、鉚釘）
    const cx = s * PX, cy = d * PY, rp = r * PX, R = rp + 1;
    for (let y = Math.max(0, Math.floor(cy - R)), y1 = Math.min(H - 1, Math.ceil(cy + R)); y <= y1; y++) for (let xi = Math.floor(cx - R), x1 = Math.ceil(cx + R); xi <= x1; xi++) {
      const dx = xi + 0.5 - cx, dy = y + 0.5 - cy, dist = Math.sqrt(dx * dx + dy * dy), cov = Math.min(1, rp - dist + 0.5); if (cov <= 0) continue;
      const i = y * W + wrap(xi), w = cov * a;
      if (c && w > 0) { CB[i * 3] += (c[0] - CB[i * 3]) * w; CB[i * 3 + 1] += (c[1] - CB[i * 3 + 1]) * w; CB[i * 3 + 2] += (c[2] - CB[i * 3 + 2]) * w; }
      if (m) { const q = 1 - m * cov; if (q < SB[i]) SB[i] = q; }
      if (h) { const hv = h * (dome ? Math.sqrt(Math.max(0, 1 - dist * dist / (rp * rp + 1e-6))) : cov); if (h > 0 ? hv > HB[i] : hv < HB[i]) HB[i] = hv; } } };
  const path = (pts, r, c, a, h, m, dash, off) => { // 沿著折線一路點過去；dash＝[實, 虛]（車線）；off＝往線的法線方向偏移
    let t = 0; off = off || 0;
    for (let q = 0; q + 1 < pts.length; q++) { const s0 = pts[q][0], d0 = pts[q][1], s1 = pts[q + 1][0], d1 = pts[q + 1][1], L = Math.hypot(s1 - s0, d1 - d0); if (L < 1e-6) continue;
      const nx = -(d1 - d0) / L, ny = (s1 - s0) / L, n = Math.max(1, Math.ceil(L / 0.05));
      for (let e = 0; e < n; e++) { const u = e / n; if (dash && (t + u * L) % (dash[0] + dash[1]) > dash[0]) continue; dot(s0 + (s1 - s0) * u + nx * off, d0 + (d1 - d0) * u + ny * off, r, c, a, h, m); }
      t += L; } };
  const stitch = (pts, off, col) => { path(pts, 0.075, null, 0, 0, 0.32, [0.34, 0.12], (off || 0) + 0.04); path(pts, 0.056, col || TH, 0.95, 0.75, 0, [0.34, 0.12], off || 0); }; // 車線：一針一針凸起來，旁邊一點陰影
  const seam = (pts, deep) => { path(pts, 0.13, null, 0, 0.35, 0, null, 0.24); path(pts, 0.13, null, 0, 0.35, 0, null, -0.24); path(pts, deep ? 0.11 : 0.08, null, 0, -0.9, deep ? 0.45 : 0.3); }; // 縫線：中間凹一條、兩邊布被擠得鼓一點
  const area = (s0, s1, d0, d1, fn) => { const y0 = Math.max(0, Math.floor(d0 * PY)), y1 = Math.min(H - 1, Math.ceil(d1 * PY)), xa = Math.floor(s0 * PX), xb = Math.ceil(s1 * PX);
    for (let y = y0; y <= y1; y++) { const d = (y + 0.5) / PY; for (let xi = xa; xi <= xb; xi++) { const x = wrap(xi); fn(y * W + x, (xi + 0.5) / PX, d, x, y); } } };
  const V = (s, d0, d1) => [[s, d0], [s, d1]], HL = (d, s0, s1) => [[s0, d], [s1, d]];
  const bz = (a, b, c, e, n) => { const r = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; r.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * e[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * e[1]]); } return r; };
  const lighten = (i, k) => { CB[i * 3] *= k; CB[i * 3 + 1] *= k; CB[i * 3 + 2] *= k; };
  const metal = denim ? [168, 118, 72] : [176, 178, 184], q4 = P / 4, P2 = P / 2, Dh = top - T.yH, dB = 3.6;
  const button = (s, d, r, col, holes) => { dot(s, d, r, col.map(v => v * 0.72), 1, 1.6, 0, true); dot(s, d, r * 0.8, col, 1, 0, 0); path(bz([s - r * 0.62, d], [s - r * 0.62, d - r * 0.85], [s + r * 0.62, d - r * 0.85], [s + r * 0.62, d], 8), 0.05, col.map(v => Math.min(255, v * 1.3 + 30)), 0.7); // 鈕扣：外圈暗、上緣反光
    if (holes) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) dot(s + a * r * 0.25, d + b * r * 0.25, r * 0.11, col.map(v => v * 0.35), 1, -0.8); };
  const zip = (s, d0, d1) => { path(V(s, d0, d1), 0.12, null, 0, -1.1, 0.42); area(s - 0.2, s + 0.2, d0 + 0.25, d0 + 1.45, (i, ss, d) => { const e = Math.min(1, (0.2 - Math.abs(ss - s)) * PX, (d - d0 - 0.25) * PY, (d0 + 1.45 - d) * PY); if (e <= 0) return; CB[i * 3] += (metal[0] - CB[i * 3]) * e; CB[i * 3 + 1] += (metal[1] - CB[i * 3 + 1]) * e; CB[i * 3 + 2] += (metal[2] - CB[i * 3 + 2]) * e; HB[i] = Math.max(HB[i], 1.3 * e); }); dot(s, d0 + 1.25, 0.09, metal.map(v => v * 0.4), 1, -0.6); }; // 隱形拉鍊＋拉片
  // 3) 腰帶（洋裝沒有，只有一條腰線）
  if (!dress) {
    area(0, P, 0, dB + 0.1, (i, s, d) => { const e = Math.max(0, Math.min(1, (d - 0.15) / 0.3, (dB - d) / 0.2 + 0.5)); HB[i] += 0.9 * e; if (d < 0.5) lighten(i, 1.06 - 0.12 * Math.max(0, d - 0.25)); }); // 上緣折過來，亮一點
    if (sk.k !== 'pencil' && sk.k !== 'maxi') { stitch(HL(0.55, 0, P)); stitch(HL(dB - 0.4, 0, P)); }
    if (sk.k === 'maxi') { for (const d of [0.95, 1.8, 2.65]) stitch(HL(d, 0, P), 0, c1.map(v => v * 0.7)); area(0, P, 0.2, dB, (i, s, d) => { const g = Math.sin(s * 10.5 + vn(s * 2, d * 3) * 3); HB[i] += 0.5 * g; lighten(i, 1 + 0.05 * g); }); } // 長裙：鬆緊帶（三道車線、皺皺的）
  }
  seam(HL(dB, 0, P), true); area(0, P, dB, dB + 1.6, (i, s, d) => { const q = 1 - 0.17 * Math.exp(-(d - dB) / 0.4); if (q < SB[i]) SB[i] = q; }); // 腰帶下緣的陰影
  // 4) 側邊接縫（百褶裙的藏在褶子裡）
  if (!NP && sk.k !== 'midi') for (const s of [q4, 3 * q4]) seam(V(s, dB, Dh));
  // 5) 各款式的細節
  if (denim) { // 牛仔：皮帶環、銅扣、門襟 J 形車線、前口袋、鉚釘、後育克、後口袋、刷色
    for (const s of [7.2, -7.2, q4 - 1.2, -(q4 - 1.2), P2 - 5.5, P2 + 5.5, P2]) { area(s - 0.55, s + 0.55, -0.05, dB + 0.5, (i, ss, d) => { const e = Math.min(1, (0.55 - Math.abs(((ss - s) % P + P * 1.5) % P - P2)) * PX * 0.5, (dB + 0.5 - d) * PY * 0.5); if (e <= 0) return; HB[i] = Math.max(HB[i], 1.5 * e); lighten(i, 1 + 0.05 * e); }); path(V(s - 0.56, 0, dB + 0.5), 0.05, null, 0, 0, 0.35); path(V(s + 0.56, 0, dB + 0.5), 0.05, null, 0, 0, 0.35); for (const d of [0.35, dB + 0.2]) path(HL(d, s - 0.45, s + 0.45), 0.08, TH, 1, 1.4); }
    button(0, dB / 2 + 0.05, 0.75, [178, 132, 86], false); dot(-0.22, dB / 2 - 0.2, 0.14, [240, 220, 190], 0.55);
    const fly = [[3, dB], [3, dB + 8]].concat(bz([3, dB + 8], [3, dB + 9.7], [1.7, dB + 10.7], [0.15, dB + 10.9], 12).slice(1)); stitch(fly); stitch(fly, -0.38); seam(V(0.15, dB, dB + 10.9));
    if (Dh > dB + 12) { seam(V(0, dB + 10.9, Dh)); stitch(V(0.35, dB + 10.9, Dh)); stitch(V(0.7, dB + 10.9, Dh)); }
    for (const sg of [1, -1]) { const pk = bz([sg * 7.2, dB], [sg * 7.7, dB + 4.6], [sg * (q4 - 5), dB + 6.2], [sg * (q4 - 0.7), dB + 6.4], 26); seam(pk); stitch(pk, 0.32 * sg); stitch(pk, 0.66 * sg);
      for (const [s, d] of [[sg * 7.25, dB + 0.45], [sg * (q4 - 0.95), dB + 6.15]]) { dot(s, d, 0.21, [150, 104, 64], 1, 1.3, 0, true); dot(s - 0.06, d - 0.06, 0.07, [235, 200, 160], 0.7); } }
    const yk = [[q4, dB + 3], [P2, dB + 6], [3 * q4, dB + 3]]; seam(yk); stitch(yk, 0.35); stitch(yk, 0.7);
    const pt = dB + 7, ph = Math.min(10.5, Dh - pt - 4.5), tip = ph + 2;
    if (ph > 5) for (const sg of [1, -1]) { const cx = P2 + sg * 7.6, w2 = 5.6, out = [[cx - w2, pt], [cx - w2, pt + ph], [cx, pt + tip], [cx + w2, pt + ph], [cx + w2, pt]];
      area(cx - w2, cx + w2, pt, pt + tip, (i, s, d) => { const ax = Math.abs(s - cx), lim = d < pt + ph ? w2 : w2 * (1 - (d - pt - ph) / 2); if (ax > lim) return; HB[i] += 0.45; lighten(i, 0.97); });
      path(out, 0.07, null, 0, -0.6, 0.38); const e1 = 0.28, e2 = 0.6; for (const e of [e1, e2]) stitch([[cx - w2 + e, pt + 1.3], [cx - w2 + e, pt + ph - e * 0.4], [cx, pt + tip - e * 1.15], [cx + w2 - e, pt + ph - e * 0.4], [cx + w2 - e, pt + 1.3]]);
      stitch(HL(pt + 0.95, cx - w2 + 0.15, cx + w2 - 0.15)); stitch(HL(pt + 1.3, cx - w2 + 0.15, cx + w2 - 0.15)); for (const s of [cx - w2 + 0.3, cx + w2 - 0.3]) path(V(s, pt + 0.1, pt + 0.9), 0.08, TH, 1, 1.3); }
    seam(V(P2, dB + 6, Dh)); stitch(V(P2 + 0.35, dB + 6, Dh)); stitch(V(P2 + 0.7, dB + 6, Dh));
    area(0, P, dB, Dh, (i, s, d) => { const sf = s > P2 ? s - P : s, sb = s - P2; lighten(i, 1 + 0.16 * Math.exp(-(sf * sf) / 50 - (d - dB - 8) * (d - dB - 8) / 40) + 0.1 * Math.exp(-(sb * sb) / 90 - (d - dB - 13) * (d - dB - 13) / 50) + 0.07 * Math.max(0, 1 - (Dh - d) / 3)); }); // 刷色：前面、屁股、裙襬淡一點
  } else if (NP) { // 百褶：每一褶上面車死一段、褶子裡面暗一點、腰帶側邊一顆扣子
    const pw = P / NP; for (let m = 0; m < NP; m++) stitch(V(m * pw + 0.2, dB, dB + 7));
    area(0, P, dB, Dh, (i, s, d) => { const dIn = Math.abs(fr(s / pw) - 0.5) * pw, dOut = Math.min(fr(s / pw), 1 - fr(s / pw)) * pw, op = Math.min(1, Math.max(0, (d - dB - 5) / (Dh - dB - 5))), q = 1 - 0.15 * Math.exp(-dIn * dIn / 0.3) * (0.35 + 0.65 * op); if (q < SB[i]) SB[i] = q; lighten(i, 1 + 0.04 * Math.exp(-dOut * dOut / 0.08)); HB[i] -= 0.35 * Math.exp(-dIn * dIn / 0.15); });
    if (!dress) button(q4, dB / 2 + 0.05, 0.5, c1.map(v => v * 0.8), true);
  } else if (sk.k === 'pencil') { // 窄裙：前後的褶子（尖的）、後中心拉鍊、後開衩
    for (const [s, len] of [[8.5, 9], [-8.5, 9], [P2 - 7.5, 12], [P2 + 7.5, 12]]) for (let e = 0; e <= 40; e++) { const u = e / 40, r = 0.11 * (1 - u) + 0.02; dot(s, dB + u * len, r, null, 0, -0.9 * (1 - u * 0.8), 0.35 * (1 - u)); }
    seam(V(P2, dB, Dh)); if (!dress) zip(P2, 0.2, 17); else zip(P2, 0, 12);
    const vt = Math.min(14, (Dh - dB) * 0.33); area(P2 - 0.6, P2 + 0.22, Dh - vt, Dh, (i, s, d) => { const g = Math.min(1, (d - Dh + vt) / 3), q = 1 - 0.3 * g * Math.max(0, Math.min(1, (P2 + 0.22 - s) / 0.6)); if (q < SB[i]) SB[i] = q; });
    path(V(P2 + 0.22, Dh - vt, Dh), 0.06, null, 0, -1, 0.6); stitch([[P2 + 0.22, Dh - vt], [P2 + 2.2, Dh - vt - 1.6]]); stitch(V(P2 + 2.2, Dh - vt - 1.6, Dh - 3.6));
    area(0, P, Dh - 3.7, Dh - 3.3, (i) => { HB[i] += 0.25; }); // 內折的裙襬（暗縫，看不到車線，只有一點厚度）
  } else if (sk.k === 'midi') { // 傘裙：六片布拼的（直的接縫）、左側隱形拉鍊、腰帶扣子
    for (let m = 0; m < 6; m++) seam(V(P * (1 + 2 * m) / 12, dB, Dh)); zip(q4, dB, dB + 18); if (!dress) button(q4, dB / 2 + 0.05, 0.5, c1.map(v => v * 0.75), true);
  } else if (sk.k === 'maxi') { // 長裙：兩層拼接、拼接下面抽皺
    for (const fr0 of [0.36, 0.68]) { const d0 = dB + (Dh - dB) * fr0; area(0, P, d0 - 0.6, d0 + 7, (i, s, d) => { if (d < d0) { const q = 1 - 0.12 * (1 - (d0 - d) / 0.6); if (q < SB[i]) SB[i] = q; return; } const e = Math.exp(-(d - d0) / 2.6), g = Math.sin(s * 4.3 + vn(s * 0.8, 3 + fr0) * 4); HB[i] += 0.9 * g * e; lighten(i, 1 + 0.07 * g * e); }); seam(HL(d0, 0, P), true); stitch(HL(d0 + 0.4, 0, P), 0, c1.map(v => v * 0.8)); }
    area(0, P, dB, dB + 6, (i, s, d) => { const e = Math.exp(-(d - dB) / 2.4), g = Math.sin(s * 3.1 + vn(s * 0.6, 9) * 4); HB[i] += 0.8 * g * e; lighten(i, 1 + 0.06 * g * e); });
  } else { // 短裙、超短裙：後中心拉鍊
    seam(V(P2, dB, Dh)); zip(P2, dress ? 0 : 0.2, dress ? 12 : 13);
  }
  // 6) 裙襬：牛仔超短裙是鬚邊，窄裙是暗縫，其他是內折＋車線
  if (denim && sk.k === 'micro') area(0, P, Dh - 1.1, Dh + 0.2, (i, s, d, x) => { const ln = 0.3 + 0.75 * hh2(x, 13), u = Dh - d; HB[i] += (hh2(x, 7) - 0.5) * 0.9 * Math.max(0, 1 - u / 1.1); if (u < ln && hh2(x >> 1, 5) > 0.3) { const w = 0.8 * (1 - Math.max(0, u) / ln); CB[i * 3] += (226 - CB[i * 3]) * w; CB[i * 3 + 1] += (222 - CB[i * 3 + 1]) * w; CB[i * 3 + 2] += (210 - CB[i * 3 + 2]) * w; } });
  else if (sk.k !== 'pencil') { const hw = sk.k === 'maxi' ? 0.9 : denim ? 1.6 : 2.1; area(0, P, Dh - hw - 0.3, Dh + 0.2, (i, s, d) => { HB[i] += 0.4 * Math.max(0, Math.min(1, (d - Dh + hw + 0.3) / 0.3)); }); if (denim) { stitch(HL(Dh - 1.05, 0, P)); stitch(HL(Dh - 1.4, 0, P)); } else stitch(HL(Dh - hw + 0.35, 0, P)); }
  area(0, P, Dh - 0.25, Dh + 0.3, (i, s, d) => { const q = 0.85 + 0.15 * Math.max(0, Math.min(1, (Dh - d) / 0.25)); if (q < SB[i]) SB[i] = q; }); // 裙襬邊緣
  // 7) 輸出：顏色貼圖＋法線貼圖（高度差算斜率）
  const cv = canvasOf(W, H), ctx = cv.getContext('2d'), im = ctx.createImageData(W, H), d = im.data, nc = canvasOf(W, H), nx = nc.getContext('2d'), ni = nx.createImageData(W, H), nd = ni.data, NS = 0.9;
  for (let y = 0, i = 0; y < H; y++) { const yu = Math.max(0, y - 1) * W, yd = Math.min(H - 1, y + 1) * W; for (let x = 0; x < W; x++, i++) {
    const q = SB[i]; d[i * 4] = CB[i * 3] * q; d[i * 4 + 1] = CB[i * 3 + 1] * q; d[i * 4 + 2] = CB[i * 3 + 2] * q; d[i * 4 + 3] = 255;
    const ax = -(HB[y * W + (x + 1) % W] - HB[y * W + (x + W - 1) % W]) * 0.5 * NS, ay = (HB[yd + x] - HB[yu + x]) * 0.5 * NS, il = 1 / Math.sqrt(ax * ax + ay * ay + 1);
    nd[i * 4] = (ax * il * 0.5 + 0.5) * 255; nd[i * 4 + 1] = (ay * il * 0.5 + 0.5) * 255; nd[i * 4 + 2] = (il * 0.5 + 0.5) * 255; nd[i * 4 + 3] = 255; } }
  ctx.putImageData(im, 0, 0); nx.putImageData(ni, 0, 0);
  const t = texOf(cv), nt = new THREE.CanvasTexture(nc); t.wrapS = nt.wrapS = THREE.RepeatWrapping; nt.anisotropy = 4; nt.needsUpdate = true;
  return { map: t, nmap: nt };
}
LK.skirtTex = skirtTex;
/* 裙子的網格（B 的網格座標，跟身體一樣綁在骨架上）：照下半身的外形（每個高度、每個方向往外量）做，大腿動的時候裙子跟著擺 */
function skirtGeo(B, pos, cnt, sk, posA, wA, wB, tuck) { // tuck：上衣塞進裙子 { cut 上衣剪到哪、ty 從哪開始往內收、tk 收多少 } // posA：外套的點；wA：外套頂點的骨頭權重（裙子在外套裡面的部分照外套動，才不會穿出來）
  const K = SKIRT[sk.k] || SKIRT.mini, bm = B.bindM, bi = B.bindInv, p = new V3(), NP = K.pleats || 0, NA = NP ? NP * 4 : K.fold ? 96 : 72;
  const yT = K.top, yH = K.hem, yC = 96, yK = Math.max(yH, 50); // yC：從這個高度往下，裙子慢慢跟著大腿擺（屁股那一圈也要跟一點，不然走路時後腿的屁股會凸出來）
  // 下半身的點（綁定座標）：三角形裡面也取點（只用頂點的話，大三角形那一帶會量不到，裙子凹進去）
  const a0 = new V3(), a1 = new V3(), a2 = new V3(), samp = (P, n0) => { const pts = [];
    for (let v = 0; v + 2 < n0; v += 3) { a0.fromArray(P, v * 3).applyMatrix4(bm); a1.fromArray(P, v * 3 + 3).applyMatrix4(bm); a2.fromArray(P, v * 3 + 6).applyMatrix4(bm);
      if (Math.max(a0.y, a1.y, a2.y) < yH - 4 || Math.min(a0.y, a1.y, a2.y) > yT + 4 || Math.min(Math.abs(a0.x), Math.abs(a1.x), Math.abs(a2.x)) > 28) continue; // 手垂下來的地方不算
      const n = Math.min(12, Math.ceil(Math.max(a0.distanceTo(a1), a1.distanceTo(a2), a2.distanceTo(a0)) / 1.2));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n, x = a0.x + (a1.x - a0.x) * u + (a2.x - a0.x) * w, y = a0.y + (a1.y - a0.y) * u + (a2.y - a0.y) * w, z = a0.z + (a1.z - a0.z) * u + (a2.z - a0.z) * w; if (y > yH - 4 && y < yT + 4 && Math.abs(x) < 28) pts.push(x, y, z); } }
    return pts; };
  const pts = samp(pos, cnt);
  let z0 = 1e9, z1 = -1e9; for (let i = 0; i < pts.length; i += 3) if (Math.abs(pts[i + 1] - 86) < 4) { z0 = Math.min(z0, pts[i + 2]); z1 = Math.max(z1, pts[i + 2]); }
  const cz = z0 < z1 ? (z0 + z1) / 2 : 0, DY = 1, NB = Math.ceil((yT + 4 - (yH - 4)) / DY), yb0 = yH - 4;
  const ca = new Float32Array(NA), sa = new Float32Array(NA); for (let k = 0; k < NA; k++) { const a = k / NA * Math.PI * 2; ca[k] = Math.sin(a); sa[k] = Math.cos(a); } // 角度 0＝正前方（+z），往 +x（左邊）轉
  const supOf = pts => { // 每個高度帶、每個方向：身體往外最遠到哪（支撐函數，兩腿之間會自動補平）
    const sup = new Float32Array(NB * NA), br = new Float32Array(NB * NA), bx = new Float32Array(NB * NA), bz = new Float32Array(NB * NA), TP = Math.PI * 2; // 先每個方向留最外面那一點，再用這些點算（點很多，不要每點掃一圈）
    for (let i = 0; i < pts.length; i += 3) { const b = Math.min(NB - 1, Math.max(0, Math.floor((pts[i + 1] - yb0) / DY))), dx = pts[i], dz = pts[i + 2] - cz, r2 = dx * dx + dz * dz, k = (Math.round((Math.atan2(dx, dz) / TP + 1) * NA) % NA), j = b * NA + k; if (r2 > br[j]) { br[j] = r2; bx[j] = dx; bz[j] = dz; } }
    for (let b = 0; b < NB; b++) for (let j = b * NA, e = j + NA; j < e; j++) { if (!(br[j] > 0)) continue; const x = bx[j], z = bz[j]; for (let k = 0; k < NA; k++) { const r = x * ca[k] + z * sa[k]; if (r > sup[b * NA + k]) sup[b * NA + k] = r; } }
    for (let b = 0; b < NB; b++) { if (sup[b * NA] > 0) continue; for (let d = 1; d < NB; d++) { const o2 = b + d < NB && sup[(b + d) * NA] > 0 ? b + d : b - d >= 0 && sup[(b - d) * NA] > 0 ? b - d : -1; if (o2 >= 0) { for (let k = 0; k < NA; k++) sup[b * NA + k] = sup[o2 * NA + k]; break; } } }
    const rp = new Float32Array(NB * NA); for (let b = 0; b < NB; b++) for (let k = 0; k < NA; k++) { let m0 = 1e9; for (let m = 0; m < NA; m++) { const c = ca[k] * ca[m] + sa[k] * sa[m]; if (c > 0.15) { const r = sup[b * NA + m] / c; if (r < m0) m0 = r; } } rp[b * NA + k] = m0; } // 支撐函數 → 每個方向的半徑（凸包的邊；直接拿來當半徑的話斜角會太大，變成方方的）
    return rp; };
  const sup = supOf(pts);
  let rJ = null, jV = null, jr = null, yJ = 1e9; if (posA) { const pj = samp(posA, posA.length / 3), TP = Math.PI * 2; rJ = new Float32Array(NB * NA); { const h = new Float32Array(120); for (let i = 1; i < pj.length; i += 3) { const y = pj[i]; if (y > 60 && y < 110) h[y | 0]++; } for (let y = 61; y < 110; y++) if (h[y] > 20) { yJ = y; break; } } // 外套下襬最低到哪（腳、腿上被誤認成外套的零星點不算） // 外套本身（只算外套的點）：每個高度帶、每個方向最外面在哪（沒有點＝那個方向沒有外套，例如開襟的前面）
    for (let i = 0; i < pj.length; i += 3) { const b = Math.floor((pj[i + 1] - yb0) / DY); if (b < 0 || b >= NB) continue; const dx = pj[i], dz = pj[i + 2] - cz, r = Math.sqrt(dx * dx + dz * dz), j = b * NA + (Math.round((Math.atan2(dx, dz) / TP + 1) * NA) % NA); if (r > rJ[j]) rJ[j] = r; }
    if (wA) { jV = new Int32Array(NB * NA).fill(-1); jr = new Float32Array(NB * NA); for (let q = 0; q < wA.v.length; q++) { a0.fromArray(posA, q * 3).applyMatrix4(bm); const b = Math.floor((a0.y - yb0) / DY); if (b < 0 || b >= NB) continue; const dx = a0.x, dz = a0.z - cz, r = dx * dx + dz * dz, j = b * NA + (Math.round((Math.atan2(dx, dz) / TP + 1) * NA) % NA); if (r > jr[j]) { jr[j] = r; jV[j] = q; } }
      const arm = B.names.map(n => /Arm|Hand|Finger|Clavicle|Neck|Head/.test(n)), isArm = o => { for (let c = 0; c < 4; c++) if (wA.sw[o * 4 + c] > 0.05 && arm[wA.si[o * 4 + c]]) return true; return false; }; // 手垂在旁邊的點不算
      if (wA.pv) for (let q = 0; q < wA.pv.length; q++) { if (isArm(wA.pv[q])) continue; a0.fromArray(pos, q * 3).applyMatrix4(bm); const b = Math.floor((a0.y - yb0) / DY); if (b < 0 || b >= NB) continue; const dx = a0.x, dz = a0.z - cz, r = dx * dx + dz * dz, j = b * NA + (Math.round((Math.atan2(dx, dz) / TP + 1) * NA) % NA); if (r > jr[j]) { jr[j] = r; jV[j] = -(q + 2); } } } // 外套沒量到的地方（例如開襟衫下半截被當成褲子）也照最外面那一層動
    const f2 = rJ.slice(); for (let b = 0; b < NB; b++) for (let k = 0; k < NA; k++) { const j = b * NA + k; if (f2[j] > 0) continue; const l = f2[b * NA + (k + NA - 1) % NA], r = f2[b * NA + (k + 1) % NA]; if (l > 0 && r > 0) rJ[j] = Math.max(l, r); } } // 單一格沒點到的補起來
  const rAt = (y, k, S) => { S = S || sup; const f = Math.max(0, Math.min(NB - 1.001, (y - yb0) / DY - 0.5)), b = Math.floor(f), t = f - b; return S[b * NA + k] * (1 - t) + S[Math.min(NB - 1, b + 1) * NA + k] * t; };
  // 每一圈的半徑：腰到臀照身體＋一點空隙；臀部以下往外張（窄裙稍微收）
  const ys = []; ys.push(yT + 0.8, yT - 2.6); for (let y = yT - 4; y > yH + 0.5; y -= y > 76 ? 1.6 : 2.6) ys.push(y); ys.push(yH); // 腰到臀密一點（外套下襬、臀部的線條比較順）
  const NR = ys.length, R = new Float32Array(NR * NA), hip = new Float32Array(NA); let yHip = 84;
  for (let k = 0; k < NA; k++) { let best = 0; for (let y = yT - 3; y > 74; y -= 1) { const r = rAt(y, k); if (r > best) best = r; } hip[k] = best; }
  for (let i = 0; i < NR; i++) { const y = ys[i]; for (let k = 0; k < NA; k++) {
    let r = rAt(y, k) + (y > yHip ? 0.9 : 1.3);
    if (y <= yHip) { const below = yHip - y, base = hip[k] + 1.3; r = Math.max(r, K.flare >= 0 ? base + below * K.flare : Math.max(rAt(y, k) + 1.0, base + below * K.flare)); }
    if (i === 0 || i === 1) r += 0.45; // 腰帶比裙身凸一點
    R[i * NA + k] = r;
  } }
  const push = y => tuck && y > tuck.cut ? tuck.tk * Math.max(0, Math.min(1, (tuck.ty - y) / 3)) : 0; // 上衣塞進裙子的那一截往內收了：腰帶也貼著收（不然從背後上面看，腰帶跟上衣中間有一圈黑縫）
  if (tuck) for (let i = 0; i < NR; i++) { const pu = push(ys[i]); if (pu > 0) for (let k = 0; k < NA; k++) R[i * NA + k] = Math.min(R[i * NA + k], rAt(ys[i], k) - pu + 0.7); }
  for (let i = 2; i < NR; i++) for (let k = 0; k < NA; k++) { const up = R[(i - 1) * NA + k] - (i === 2 ? 0.45 : 0) - 0.08 * (ys[i - 1] - ys[i]); if (R[i * NA + k] < up) R[i * NA + k] = up; } // 腰帶下面不往內縮（上衣比較寬時從腰帶直直垂下）
  for (let it = 0; it < 3; it++) for (let i = 0; i < NR; i++) { const row = R.slice(i * NA, i * NA + NA); for (let k = 0; k < NA; k++) R[i * NA + k] = Math.max(row[k], (row[(k + NA - 1) % NA] + row[k] * 2 + row[(k + 1) % NA]) / 4); } // 左右抹平（不往內縮）
  if (!NP && K.fold) { const nf = K.nf || 10, ph = [hh2(nf, 3) * 6.283, hh2(nf, 7) * 6.283, hh2(nf, 11) * 6.283], amp = new Float32Array(NA), st = sk.p === 'denim' ? 0.45 : 1; for (let k = 0; k < NA; k++) amp[k] = 0.7 + 0.6 * vn(k / NA * nf * 1.3, 4.5); /* 裙襬的波浪：從臀部往下越來越深，深淺、間距不太規則（牛仔布硬，波浪淺） */
    for (let i = 2; i < NR; i++) { const below = yHip + 3 - ys[i]; if (below <= 0) continue; const A = Math.min(K.fold, below * Math.max(0.12, K.flare) * 0.4) * st * Math.min(1, below / 10); for (let k = 0; k < NA; k++) { const th = k / NA * 6.2832, tw = th + 0.09 * Math.sin(3 * th + ph[2]), w = (0.75 * Math.sin(nf * tw + ph[0]) + 0.25 * Math.sin((2 * nf + 1) * tw + ph[1])) * amp[k], j = i * NA + k; R[j] = Math.max(rAt(ys[i], k) + 0.9, R[j] + A * w); } } }
  if (NP) for (let i = 2; i < NR; i++) { const a = Math.min(1, (yT - 3 - ys[i]) / (yT - 3 - yH)) * 0.075; for (let k = 0; k < NA; k++) { const ph = (k % 4) / 4, z = ph < 0.5 ? 1 - ph * 4 : -1 + (ph - 0.5) * 4; R[i * NA + k] *= 1 + a * z * 0.5 + a * 0.5; } } // 百褶：一褶一褶的鋸齒
  const CL = new Uint8Array(NR * NA); // 在外套裡面的那幾圈
  if (rJ) for (let i = 0; i < NR; i++) { const y = ys[i], b0 = Math.floor((y - yb0) / DY); for (let k = 0; k < NA; k++) { const rI = rAt(y, k), j = i * NA + k; for (let bb = b0 - 1; bb <= b0 + 1; bb++) { if (bb < 0 || bb >= NB) continue; const v = rJ[bb * NA + k], jm = LK.jm != null ? LK.jm : 1.5; if (v > 0) CL[j] = 1; if (v > 0 && v > rI - 1) { const lim = Math.max(v - jm, Math.min(v - 0.45, rI + 0.4)); if (R[j] > lim) R[j] = lim; } } } } /* CL：這一圈這個方向有外套蓋著 → 照外套的權重動，不每格算 */
  if (jr && LK.jrc) for (let i = 0; i < NR; i++) { const y = ys[i]; if (y < yJ - 0.5) continue; const b0 = Math.floor((y - yb0) / DY); for (let k = 0; k < NA; k++) { let o2 = 0; for (let bb = b0 - 1; bb <= b0 + 1; bb++) { if (bb < 0 || bb >= NB) continue; for (let dk = -1; dk <= 1; dk++) o2 = Math.max(o2, jr[bb * NA + (k + dk + NA) % NA]); } if (o2 > 0) { const lim = Math.sqrt(o2) - 0.45, j = i * NA + k; if (R[j] > lim) R[j] = lim; } } } // 外套下襬以上：裙子一律收在最外面那一層（外套、沒認出來的外套下半截）裡面 // 外套、開襟衫、帽T 蓋住的地方：裙子收在外套裡面（褲子跑出來也是在外套裡面，看不到）
  if (rJ) for (let i = 2; i < NR; i++) { const g = Math.max(0.23, Math.abs(K.flare) * 1.6) * (ys[i - 1] - ys[i]); for (let k = 0; k < NA; k++) { const j = i * NA + k, up = Math.max(R[j - NA] + g, CL[j] ? 0 : rAt(ys[i], k) + 0.9); if (R[j] > up) R[j] = up; } } // 從外套下襬出來以後慢慢張開（不要一層一層像蛋糕）
  // 骨頭與權重
  const hemIn = 2.2, NRT = NR + 2; // 多兩圈：最上面腰帶往內收（看不到裙子跟身體之間的縫）、裙襬往內折上去（從下面看有厚度）
  const iP = B.idx.Bip01_Pelvis, iL = B.idx.Bip01_L_Thigh, iR = B.idx.Bip01_R_Thigh, cL = B.idx.Bip01_L_Calf, cR = B.idx.Bip01_R_Calf, VB = B.names.length; // VB：虛擬骨頭（組好後加在骨架最後）
  // 腿：每條腿取 6 截（大腿 3、小腿 3）的中心和粗細（照綁定姿勢的點量；骨頭不在腿正中間，用骨頭當軸會把裙子推得太鼓）
  const jy = n => { const i = B.idx['Bip01_' + n]; return i === undefined ? null : p.setFromMatrixPosition(B.bind[i]).toArray(); }, legs = new Float32Array(48); // [腿][截] → x, y, z, 半徑
  for (let g = 0; g < 2; g++) { const sg = g ? -1 : 1, S = g ? 'R_' : 'L_', H = jy(S + 'Thigh'), Kn = jy(S + 'Calf'), An = jy(S + 'Foot'); if (!H || !Kn || !An) continue;
    const ys2 = [78, (78 + Kn[1]) / 2, Kn[1] + 4, Kn[1] - 4, (Kn[1] + An[1]) / 2, An[1] + 6], dflt = [8, 7, 6, 5.4, 4.8, 3.8];
    ys2.forEach((yy, k) => { const a = k < 3 ? H : Kn, c = k < 3 ? Kn : An, u = (yy - a[1]) / (c[1] - a[1] || 1), bx = a[0] + (c[0] - a[0]) * u, bz = a[2] + (c[2] - a[2]) * u; // 骨頭在這個高度的位置
      let sx = 0, sz = 0, n = 0; const near = []; for (let i = 0; i < pts.length; i += 3) { if (Math.abs(pts[i + 1] - yy) > 2.5 || pts[i] * sg < 0.5) continue; const dx = pts[i] - bx, dz = pts[i + 2] - bz; if (dx * dx + dz * dz > 144) continue; near.push(pts[i], pts[i + 2]); sx += pts[i]; sz += pts[i + 2]; n++; }
      const o = (g * 6 + k) * 4; legs[o + 1] = yy; if (n < 12) { legs[o] = bx; legs[o + 2] = bz; legs[o + 3] = dflt[k]; return; }
      const mx = sx / n, mz = sz / n, d = []; for (let i = 0; i < near.length; i += 2) d.push(Math.hypot(near[i] - mx, near[i + 1] - mz)); d.sort((x, y) => x - y);
      legs[o] = mx; legs[o + 2] = mz; legs[o + 3] = Math.min(dflt[k] + 2, d[Math.floor(d.length * 0.95)] + 0.5); }); }
  const DB = new Float32Array(NRT * (NA + 1) * 3), DN = new Float32Array(NRT * (NA + 1) * 3), DW = new Float32Array(NRT * (NA + 1) * 4), CP = new Uint8Array(NRT * (NA + 1)); // 每個點：綁定位置、往外的方向、[跟腿的比例、左右、小腿、中間程度]、要不要每格算
  const P2 = new Float32Array(NRT * (NA + 1) * 3), UVs = new Float32Array(NRT * (NA + 1) * 2), SI = new Uint16Array(NRT * (NA + 1) * 4), SW = new Float32Array(NRT * (NA + 1) * 4);
  let JT = null, JY = null, JN = 0; if (wA && posA) { JN = posA.length / 9 | 0; JT = new Float32Array(JN * 9); JY = new Float32Array(JN * 2); for (let q = 0; q < JN * 3; q++) { a0.fromArray(posA, q * 3).applyMatrix4(bm); JT[q * 3] = a0.x; JT[q * 3 + 1] = a0.y; JT[q * 3 + 2] = a0.z; } for (let t = 0; t < JN; t++) { const o = t * 9; JY[t * 2] = Math.min(JT[o + 1], JT[o + 4], JT[o + 7]); JY[t * 2 + 1] = Math.max(JT[o + 1], JT[o + 4], JT[o + 7]); } } // 外套的三角形（綁定姿勢）：裙子在外套裡面的點照「最近的外套表面那一點」的權重動
  const BC = [0, 0, 0], cpt = (px, py, pz, t) => { const o = t * 9, ax = JT[o], ay = JT[o + 1], az = JT[o + 2], abx = JT[o + 3] - ax, aby = JT[o + 4] - ay, abz = JT[o + 5] - az, acx = JT[o + 6] - ax, acy = JT[o + 7] - ay, acz = JT[o + 8] - az; // 點到三角形最近的點（重心座標放 BC，回傳距離平方）
    let u, v, w; const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else { const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else { const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); u = 1 - v; w = 0; } else { const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else { const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); u = 1 - w; v = 0; } else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - w; } else { const dn = 1 / (va + vb + vc); v = vb * dn; w = vc * dn; u = 1 - v - w; } } } } } }
    BC[0] = u; BC[1] = v; BC[2] = w; const qx = abx * v + acx * w - apx, qy = aby * v + acy * w - apy, qz = abz * v + acz * w - apz; return qx * qx + qy * qy + qz * qz; };
  const triW = (t, b0, b1, b2, I, W, o4) => { const acc = {}, bw = [b0, b1, b2]; for (let c3 = 0; c3 < 3; c3++) { const o = wA.v[t * 3 + c3]; for (let c = 0; c < 4; c++) { const w = wA.sw[o * 4 + c] * bw[c3]; if (w > 0) acc[wA.si[o * 4 + c]] = (acc[wA.si[o * 4 + c]] || 0) + w; } } // 三個頂點的骨頭權重按比例混，留最重的 4 根
    const top = Object.keys(acc).map(Number).sort((x, z) => acc[z] - acc[x]).slice(0, 4); let sum = 0; top.forEach(b => sum += acc[b]); for (let c = 0; c < 4; c++) { I[o4 + c] = c < top.length ? top[c] : 0; W[o4 + c] = c < top.length ? acc[top[c]] / sum : 0; } };
  const AI = new Uint16Array(NRT * (NA + 1) * 4), AW = new Float32Array(NRT * (NA + 1) * 4), AH = new Float32Array(NRT * (NA + 1)); let nAH = 0; // 外套下襬下面那一段：每格算的形狀再往「外套下襬怎麼動」拉（比例 AH），從下襬出來的地方不會穿過外套
  let perim = 0; { const i = 1; for (let k = 0; k < NA; k++) { const a = R[i * NA + k], b2 = R[i * NA + (k + 1) % NA]; perim += Math.hypot(a * ca[k] - b2 * ca[(k + 1) % NA], a * sa[k] - b2 * sa[(k + 1) % NA]); } }
  const tTop = yT + 1, tLc = tTop - yH + 0.3; // 貼圖：u＝從正前方往左繞一圈 0→1，v＝從腰（上面 1）往下到裙襬（0）
  for (let i = 0; i < NRT; i++) { const ii = Math.max(0, Math.min(i - 1, NR - 1)), y = i === 0 ? ys[0] - 0.4 : i <= NR ? ys[i - 1] : yH + hemIn, sh = i <= NR ? 1 : 0.985;
    for (let k = 0; k <= NA; k++) { const kk = k % NA, r = i === 0 ? Math.max(R[kk] - 2.5, rAt(ys[0], kk) - push(ys[0]) - 0.8) : R[ii * NA + kk] * sh, v = i * (NA + 1) + k;
      p.set(r * ca[kk], y, cz + r * sa[kk]); const q = p.clone().applyMatrix4(bi); P2[v * 3] = q.x; P2[v * 3 + 1] = q.y; P2[v * 3 + 2] = q.z;
      UVs[v * 2] = k / NA; UVs[v * 2 + 1] = 1 - (tTop - y) / tLc;
      const rq = Math.max(0, Math.min(1, (yC - y) / (LK.tr != null ? LK.tr : 8))), t = y >= yK ? Math.pow(Math.max(0, Math.min(1, (yC - y) / (yC - yK))), LK.tp || 0.45) * rq * rq * (3 - 2 * rq) * (yK > yH ? 1 : K.follow) : 1 - (1 - K.follow) * Math.min(1, (yK - y) / Math.max(1, yK - yH)), side = Math.max(0, Math.min(1, 0.5 + (r * ca[kk]) / ((LK.sd || 0.4) * Math.max(8, hip[kk])))), sm2 = side * side * (3 - 2 * side);
      const cw = y < yK + 5 && cL !== undefined ? Math.min(1, (yK + 5 - y) / 20) * Math.max(0, -sa[kk]) * (LK.cw != null ? LK.cw : 0.7) : 0; // 膝蓋以下的後片也跟小腿（跑步往後踢時把裙子往後頂）
      SI[v * 4] = VB; SW[v * 4] = 1; SI[v * 4 + 1] = SI[v * 4 + 2] = SI[v * 4 + 3] = 0; SW[v * 4 + 1] = SW[v * 4 + 2] = SW[v * 4 + 3] = 0; // 綁在虛擬骨頭上，形狀每格算
      DB[v * 3] = p.x; DB[v * 3 + 1] = p.y; DB[v * 3 + 2] = p.z; DN[v * 3] = ca[kk]; DN[v * 3 + 2] = sa[kk]; DW[v * 4] = t; DW[v * 4 + 1] = sm2; DW[v * 4 + 2] = cw; DW[v * 4 + 3] = 1 - Math.abs(2 * sm2 - 1); CP[v] = 1;
      if (wB && i <= 2 && !(jV && CL[ii * NA + kk])) { let bq = -1, bd = 1e9; for (let m = 0; m < wB.n; m++) { const dx = wB.b[m * 3] - p.x, dy = wB.b[m * 3 + 1] - p.y, dz = wB.b[m * 3 + 2] - p.z, d = dx * dx + dy * dy * 4 + dz * dz; if (d < bd) { bd = d; bq = m; } } // 腰帶照裡面上衣（腰）最近的頂點動：彎腰、跑步時腰帶跟上衣一起，不會開縫
        if (bq >= 0) { const o = wB.v[bq]; let sum = 0; for (let c = 0; c < 4; c++) { const bi = wB.si[o * 4 + c], w = LK.wbt || !/Thigh|Calf|Foot|Toe/.test(B.names[bi]) ? wB.sw[o * 4 + c] : 0; SI[v * 4 + c] = bi; SW[v * 4 + c] = w; sum += w; } if (sum > 0.05) { for (let c = 0; c < 4; c++) SW[v * 4 + c] /= sum; } else { SI[v * 4] = iP; SW[v * 4] = 1; for (let c = 1; c < 4; c++) { SI[v * 4 + c] = 0; SW[v * 4 + c] = 0; } } CP[v] = 0; } }
      if (JT && i <= NR && CL[ii * NA + kk] && !LK.noCL && !LK.noTri) { let bt = -1, bd = 1e9, b0 = 0, b1 = 0, b2 = 0; for (let t = 0; t < JN; t++) { if (JY[t * 2] > p.y + 5 || JY[t * 2 + 1] < p.y - 5) continue; const d = cpt(p.x, p.y, p.z, t); if (d < bd) { bd = d; bt = t; b0 = BC[0]; b1 = BC[1]; b2 = BC[2]; } }
        if (bt >= 0 && bd < 36) { triW(bt, b0, b1, b2, SI, SW, v * 4); CP[v] = 0; } } // 外套蓋住的地方：照外套表面最近那一點的權重（三個頂點按比例混），跟外套一起動
      if (jV && CP[v] && i <= NR && CL[ii * NA + kk] && !LK.noCL) { const b0 = Math.floor((y - yb0) / DY); let bq = -1, bd = 1e9; for (let bb = b0 - 5; bb <= b0 + 5; bb++) { if (bb < 0 || bb >= NB) continue; for (let dk = -4; dk <= 4; dk++) { const q = jV[bb * NA + (kk + dk + NA) % NA]; if (q === -1) continue; if (q >= 0) a1.fromArray(posA, q * 3); else a1.fromArray(pos, (-q - 2) * 3); a1.applyMatrix4(bm); const d = a1.distanceToSquared(p); if (d < bd) { bd = d; bq = q; } } } // 外套蓋住的高度：照最近、最外面那一層的頂點的權重動（跟外套一起動，不會穿出來）
        if (bq !== -1) { const o = bq >= 0 ? wA.v[bq] : wA.pv[-bq - 2]; for (let c = 0; c < 4; c++) { SI[v * 4 + c] = wA.si[o * 4 + c]; SW[v * 4 + c] = wA.sw[o * 4 + c]; } CP[v] = 0; } }
      if (JT && CP[v] && !LK.noAnc) { const LH = LK.ah || 12; let bt = -1, bd = 1e9, b0 = 0, b1 = 0, b2 = 0; for (let t = 0; t < JN; t++) { if (JY[t * 2] > p.y + LH || JY[t * 2 + 1] < p.y) continue; const d = cpt(p.x, p.y, p.z, t); if (d < bd) { bd = d; bt = t; b0 = BC[0]; b1 = BC[1]; b2 = BC[2]; } } // 只看上面的外套（下襬在這一點上面＝這一點剛從外套下面出來）；開襟前面旁邊的外套不算
        if (bt >= 0 && bd < LH * LH) { const o9 = bt * 9, dy = JT[o9 + 1] * b0 + JT[o9 + 4] * b1 + JT[o9 + 7] * b2 - p.y; if (dy > 0.5 * Math.sqrt(Math.max(0, bd - dy * dy))) { const s1 = 1 - Math.sqrt(bd) / LH; AH[v] = s1 * s1 * (3 - 2 * s1); triW(bt, b0, b1, b2, AI, AW, v * 4); nAH++; } } }
    } }
  const idx = []; for (let i = 0; i < NRT - 1; i++) for (let k = 0; k < NA; k++) { const a = i * (NA + 1) + k, b2 = a + 1, c = a + NA + 1, d = c + 1; if (i === NR) idx.push(a, b2, c, b2, d, c); else idx.push(a, c, b2, b2, c, d); } // 法線朝外；最後一段是往內折的裙襬
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P2, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4)); g.setIndex(idx);
  if (NP) { g = g.toNonIndexed(); g.computeVertexNormals(); } else { g.computeVertexNormals(); g = g.toNonIndexed(); } // 百褶要有稜角
  g.userData.dyn = { idx: Uint32Array.from(idx), U: NRT * (NA + 1), NA, DB, DN, DW, CP, legs, pleat: !!NP, o: 0, AH: nAH ? AH : null, AI, AW, cz, tex: { P: perim, top: tTop, Lc: tLc, yH, NP } };
  return g;
}
/* 頭：A 的臉＋C 的頭皮頭髮（同樣的 UV 排版，直接逐像素合成） */
function faceTex(A, C, hairC, skinC, st) { // st＝路人用：每 st 格取一格（貼圖縮小），並另外輸出頭髮／皮膚遮罩
  const HA = headStats(A), HC = headStats(C), same = A === C, Z = zones();
  const gA = skinC !== null ? rgb(skinC).map((t, k) => t / HA.skin.rgb[k]) : null, Tsk = skinC !== null ? rgb(skinC) : HA.skin.rgb, gC = Tsk.map((t, k) => t / HC.skin.rgb[k]);
  const T = hairC !== null ? rgb(hairC) : null;
  if (same && !gA && !T && !st) return A.tex.head;
  st = st || 1; const sA = srcPix(A.img.head), a = sA.d, c = same ? a : srcPix(C.img.head).d, ow = sA.w / st, oh = sA.h / st, out = new Uint8ClampedArray(ow * oh * 4), xs = colIdx(HA.W, sA.w), ky = HA.W / sA.h, mk = st > 1 ? new Uint8Array(ow * oh * 4) : null;
  const GA = gA ? gainLUT(gA) : null, GC = gainLUT(gC), HLa = T ? hairLUT(T, HA.hair.L) : null, HLc = T ? hairLUT(T, HC.hair.L) : null, HLx = hairLUT(T || HC.hair.rgb, HA.hair.L);
  const cs = HC.skin.rgb.map(v => v | 0), cL = LUM(cs[0], cs[1], cs[2]) * 0.62;
  for (let y = 0, o = 0; y < sA.h; y += st) { const row = Math.floor(y * ky) * HA.W, mr = mk ? (oh - 1 - y / st) * ow * 4 : 0; for (let x = 0; x < sA.w; x += st, o += 4) {
    const i = (y * sA.w + x) * 4, j = row + xs[x], pa = HA.prob[j]; out[o + 3] = 255; if (pa === 255) { out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; if (mk && neckZ(x / sA.w, y / sA.h)) mk[mr + x / st * 4] = 255; continue; } // 眼睛、牙齒：原樣
    const z = Z[j], r = a[i], g = a[i + 1], b = a[i + 2], hA = z === 3 ? pa / 250 : z === 0 ? HA.sc[j] / 250 : 0; // 換色的頭髮：頭皮上連起來的頭髮＋眉毛（臉中間的鬍渣、項鍊不動）
    let R = GA ? GA[r] : r, Gg = GA ? GA[256 + g] : g, Bb = GA ? GA[512 + b] : b; // A 自己的皮膚
    if (HLa && hA > 0.02) { const L = LUM(r, g, b) * 3; R += (HLa[L] - R) * hA; Gg += (HLa[L + 1] - Gg) * hA; Bb += (HLa[L + 2] - Bb) * hA; } // A 自己的頭髮、眉毛換色
    let hw = hA; // 最後這一格有多少是頭髮（路人的遮罩用）
    if (!same && z === 0 && y > sA.h * 0.42 && HA.sc[j] > 120) { // A 是長髮、頭髮畫到脖子上（頭部網格本身做成頭髮的形狀）：留著當頭髮，染成 C 的髮色，免得變成一片皮膚垂在脖子後面
      const w = HA.sc[j] / 250, L = LUM(r, g, b) * 3; R += (HLx[L] - R) * w; Gg += (HLx[L + 1] - Gg) * w; Bb += (HLx[L + 2] - Bb) * w; hw = Math.max(hw, w);
    } else if (!same && (z === 0 || z === 3) && HC.cov[j]) { // 頭皮、耳朵、脖子兩側：A 有頭髮的地方先換成 C 的皮膚，再畫上 C 頭皮上的頭髮（C 的貼圖沒畫到的地方不換）；眉毛那裡只有 C 的瀏海蓋過來才換
      const cr = c[i], cg = c[i + 1], cb = c[i + 2], hC = z === 3 ? Math.max(0, HC.sc[j] / 250 - 0.4) / 0.6 : HC.sc[j] / 250;
      { // 用 C 的皮膚蓋掉 A 頭皮上的頭髮（含 A 畫在額頭上的瀏海；脖子上的項鍊這種很暗的細線換成 C 的平均膚色）
        const hR = HA.rep[j] / 250; let sr = cr, sg = cg, sb = cb; if (y > sA.h * 0.42 && LUM(cr, cg, cb) < cL) { sr = cs[0]; sg = cs[1]; sb = cs[2]; }
        R += (GC[sr] - R) * hR; Gg += (GC[256 + sg] - Gg) * hR; Bb += (GC[512 + sb] - Bb) * hR; hw *= 1 - hR; }
      if (hC > 0.02) {
        hw += (1 - hw) * hC;
        if (HLc) { const L = LUM(cr, cg, cb) * 3; R += (HLc[L] - R) * hC; Gg += (HLc[L + 1] - Gg) * hC; Bb += (HLc[L + 2] - Bb) * hC; }
        else { R += (cr - R) * hC; Gg += (cg - Gg) * hC; Bb += (cb - Bb) * hC; }
      }
    } else if (!same && z === 0 && hA > 0.02) { // C 的貼圖這裡沒東西（頭頂接縫）：A 的頭髮直接染成 C 的髮色
      const L = LUM(r, g, b) * 3; R += (HLx[L] - R) * hA; Gg += (HLx[L + 1] - Gg) * hA; Bb += (HLx[L + 2] - Bb) * hA;
    }
    out[o] = R; out[o + 1] = Gg; out[o + 2] = Bb;
    if (mk) { const m = mr + x / st * 4; mk[m] = Math.round((1 - hw) * 255); mk[m + 3] = Math.round(hw * 255); }
  } }
  if (!mk) return outOf(sA, out);
  return { tex: outOf({ w: ow, h: oh }, out), mask: maskTex(mk, ow, oh) };
}
/* 整張乘上膚色增益（B 原本的胸口皮膚用）；胸口上的項鍊（比皮膚暗很多或亮很多的細線）抹掉，免得被新脖子蓋住一半變成斷掉的線 */
function gainTex(B, gain) {
  const H = headStats(B), s = srcPix(B.img.head), a = s.d, d = new Uint8ClampedArray(a), G0 = gainLUT(gain), xs = colIdx(H.W, s.w), ky = H.W / s.h, m = H.bib.rgb, mL = LUM(m[0], m[1], m[2]);
  const W = H.W, bm = new Uint8Array(W * W); for (let j = 0; j < W * W; j++) if (H.bm[j]) { const x = j % W, y = (j - x) / W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < W && xx < W) bm[yy * W + xx] = 1; } }
  for (let y = 0, i = 0; y < s.h; y++) { const row = Math.floor(y * ky) * H.W; for (let x = 0; x < s.w; x++, i += 4) {
    let r = a[i], g = a[i + 1], b = a[i + 2];
    if (bm[row + xs[x]] && row < H.W * H.W * 0.66) { const L = LUM(r, g, b); if (L < mL * 0.8) { const k = Math.max(0.88, L / mL); r = Math.min(255, m[0] * k) | 0; g = Math.min(255, m[1] * k) | 0; b = Math.min(255, m[2] * k) | 0; } } // 脖子根部附近的項鍊（會被新脖子蓋掉一半）抹掉
    d[i] = G0[r]; d[i + 1] = G0[256 + g]; d[i + 2] = G0[512 + b];
  } }
  return outOf(s, d);
}
/* 整張換成髮色（頭部貼圖上的馬尾塊、半透明頭髮） */
function hairTex(C, k, hairC) {
  if (hairC === null) return C.tex[k];
  const H = headStats(C), s = srcPix(C.img[k]), a = s.d, d = new Uint8ClampedArray(a), HL = hairLUT(rgb(hairC), H.hair.L);
  for (let i = 0; i < d.length; i += 4) { const L = LUM(a[i], a[i + 1], a[i + 2]) * 3; d[i] = HL[L]; d[i + 1] = HL[L + 1]; d[i + 2] = HL[L + 2]; }
  return outOf(s, d);
}

/* ---------- 頭髮落在額頭、頭皮上的影子 ----------
   瀏海底下的額頭、髮際線、分線縫原本跟臉一樣亮，頭髮看起來就像一片貼在額頭上。
   作法：C 的頭髮（搬到 A 頭上的位置）每個三角形裡取點，權重＝面積×那裡頭髮貼圖的不透明度；
   A 頭部表面（共用 UV 的 80×80 格）每一格看「上方 0～2.5 公分內」有多少頭髮蓋著：離皮膚越近影子越深、越銳利，越遠越淡、越糊。
   算出來的影子乘到頭部貼圖上（皮膚的影子偏紅一點）；眼睛、牙齒那塊不動。 */
const OCC = new Map(), ON = 80;
const OCC_K = LK.occK = { dark: 0.55, hMax: 3, sg0: 0.45, sgH: 0.5, drop: 0.6, k: 2 }; // 影子最深壓暗幾成、頭髮離皮膚多遠以內才有影子（頭骨頭座標，約公分）、影子邊緣多糊、光從上面來影子往下移多少、濃度
function hairOcc(A, C) {
  const key = A.name + '|' + C.name; let O = OCC.get(key); if (O) return O;
  const t0 = performance.now(), S = surf(A), W = S.W, k = W / ON, N2 = ON * ON;
  // A 頭部表面每一格的位置、往外的法線
  const sp = new Float32Array(N2 * 3), sn = new Float32Array(N2 * 3), ok = new Uint8Array(N2), at = (x, y) => { x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(W - 1, y)); return S.has[y * W + x] ? y * W + x : -1; };
  const cx = A.cc[0], cy = A.cc[1], cz = A.cc[2];
  for (let Y = 0; Y < ON; Y++) for (let X = 0; X < ON; X++) {
    const x = Math.floor((X + 0.5) * k), y = Math.floor((Y + 0.5) * k), j = at(x, y); if (j < 0) continue;
    const l = at(x - 2, y), r = at(x + 2, y), u = at(x, y - 2), d = at(x, y + 2); if (l < 0 || r < 0 || u < 0 || d < 0) continue;
    const I3 = S.img, ax = I3[r * 3] - I3[l * 3], ay = I3[r * 3 + 1] - I3[l * 3 + 1], az = I3[r * 3 + 2] - I3[l * 3 + 2], bx = I3[d * 3] - I3[u * 3], by = I3[d * 3 + 1] - I3[u * 3 + 1], bz = I3[d * 3 + 2] - I3[u * 3 + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.hypot(nx, ny, nz); if (nl < 1e-6) continue;
    const o = Y * ON + X, px = I3[j * 3], py = I3[j * 3 + 1], pz = I3[j * 3 + 2]; nx /= nl; ny /= nl; nz /= nl;
    if (nx * (px - cx) + ny * (py - cy) + nz * (pz - cz) < 0) { nx = -nx; ny = -ny; nz = -nz; } // 朝外
    sp[o * 3] = px; sp[o * 3 + 1] = py; sp[o * 3 + 2] = pz; sn[o * 3] = nx; sn[o * 3 + 1] = ny; sn[o * 3 + 2] = nz; ok[o] = 1;
  }
  // 表面格子放進 3D 格網（每格 2 單位），之後每個頭髮取樣點只找附近的
  const CS = 2, G0 = [1e9, 1e9, 1e9], G1 = [-1e9, -1e9, -1e9];
  for (let o = 0; o < N2; o++) if (ok[o]) for (let c = 0; c < 3; c++) { G0[c] = Math.min(G0[c], sp[o * 3 + c]); G1[c] = Math.max(G1[c], sp[o * 3 + c]); }
  const gx = Math.ceil((G1[0] - G0[0]) / CS) + 1, gy = Math.ceil((G1[1] - G0[1]) / CS) + 1, gz = Math.ceil((G1[2] - G0[2]) / CS) + 1, cnt = new Int32Array(gx * gy * gz + 1);
  const cell = o => { const ix = Math.floor((sp[o * 3] - G0[0]) / CS), iy = Math.floor((sp[o * 3 + 1] - G0[1]) / CS), iz = Math.floor((sp[o * 3 + 2] - G0[2]) / CS); return (ix * gy + iy) * gz + iz; };
  for (let o = 0; o < N2; o++) if (ok[o]) cnt[cell(o) + 1]++;
  for (let i = 1; i < cnt.length; i++) cnt[i] += cnt[i - 1];
  const idx = new Int32Array(cnt[cnt.length - 1]), fill = cnt.slice(0, -1); for (let o = 0; o < N2; o++) if (ok[o]) idx[fill[cell(o)]++] = o;
  // C 的頭髮取樣點（半透明頭髮卡片＋畫在頭部貼圖上的頭髮塊），搬到 A 的頭上
  const g = C.mesh.geometry, P = g.attributes.position.array, UV = g.attributes.uv.array, m = new THREE.Matrix4().multiplyMatrices(C.inv[C.head], C.bindM), vd = A !== C ? hairShift(C, A) : null;
  const op = C.img.op ? srcPix(C.img.op) : null, q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], acc = new Float32Array(N2), HM = OCC_K.hMax;
  for (let t = 0; t < C.cls.length; t++) {
    const c = C.cls[t]; if (c !== 4 && c !== 3) continue;
    for (let j = 0; j < 3; j++) { const v = t * 3 + j; q[j].fromArray(P, v * 3).applyMatrix4(m); if (vd) { q[j].x += vd[v * 3]; q[j].y += vd[v * 3 + 1]; q[j].z += vd[v * 3 + 2]; } }
    const [a, b, d] = q, e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z, e2x = d.x - a.x, e2y = d.y - a.y, e2z = d.z - a.z;
    const area = 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x); if (area < 1e-5) continue;
    const e = Math.max(Math.hypot(e1x, e1y, e1z), Math.hypot(e2x, e2y, e2z), Math.hypot(d.x - b.x, d.y - b.y, d.z - b.z)), n = Math.min(10, Math.max(1, Math.ceil(e / 0.7))), wA = area / ((n + 1) * (n + 2) / 2);
    const u0 = UV[t * 6], v0 = UV[t * 6 + 1], u1 = UV[t * 6 + 2], v1 = UV[t * 6 + 3], u2 = UV[t * 6 + 4], v2 = UV[t * 6 + 5];
    for (let i1 = 0; i1 <= n; i1++) for (let i2 = 0; i1 + i2 <= n; i2++) {
      const s1 = i1 / n, s2 = i2 / n, s0 = 1 - s1 - s2; let w = wA;
      if (c === 4 && op) { const uu = ((u0 * s0 + u1 * s1 + u2 * s2) % 1 + 1) % 1, vv = ((v0 * s0 + v1 * s1 + v2 * s2) % 1 + 1) % 1; w *= op.d[(Math.min(op.h - 1, Math.floor((1 - vv) * op.h)) * op.w + Math.min(op.w - 1, Math.floor(uu * op.w))) * 4 + 3] / 255; }
      if (w < wA * 0.08) continue;
      const hx = a.x + e1x * s1 + e2x * s2, hy = a.y + e1y * s1 + e2y * s2, hz = a.z + e1z * s1 + e2z * s2;
      const RR = HM + 3 * (OCC_K.sg0 + OCC_K.sgH * HM) * 0.7, ix0 = Math.floor((hx - G0[0] - RR) / CS), ix1 = Math.floor((hx - G0[0] + RR) / CS), iy0 = Math.floor((hy - G0[1] - RR) / CS), iy1 = Math.floor((hy - G0[1] + RR) / CS), iz0 = Math.floor((hz - G0[2] - RR) / CS), iz1 = Math.floor((hz - G0[2] + RR) / CS);
      for (let ix = Math.max(0, ix0); ix <= Math.min(gx - 1, ix1); ix++) for (let iy = Math.max(0, iy0); iy <= Math.min(gy - 1, iy1); iy++) for (let iz = Math.max(0, iz0); iz <= Math.min(gz - 1, iz1); iz++) {
        const ci = (ix * gy + iy) * gz + iz;
        for (let s = cnt[ci]; s < cnt[ci + 1]; s++) {
          const o = idx[s]; let dx = hx - sp[o * 3]; const dy = hy - sp[o * 3 + 1], dz = hz - sp[o * 3 + 2], h = dx * sn[o * 3] + dy * sn[o * 3 + 1] + dz * sn[o * 3 + 2];
          if (h < -0.3 || h > HM) continue;
          dx -= OCC_K.drop * Math.max(0, h); // 光大多從上面來（頭骨頭座標 +x 往上）：影子落在頭髮下緣再往下一點
          const sg = OCC_K.sg0 + OCC_K.sgH * Math.max(0, h), r2 = dx * dx + dy * dy + dz * dz - h * h; if (r2 > 9 * sg * sg) continue;
          const fh = Math.min(1, (h + 0.3) / 0.5) * (h > HM - 0.8 ? (HM - h) / 0.8 : 1);
          acc[o] += w * fh * Math.exp(-r2 / (2 * sg * sg)) / (6.2832 * sg * sg);
        }
      }
    }
  }
  // 蓋住的比例 → 影子；再糊兩次（取樣點之間的空隙不要變成斑點）
  let sh = new Float32Array(N2); for (let o = 0; o < N2; o++) sh[o] = ok[o] ? 1 - Math.exp(-OCC_K.k * acc[o]) : 0;
  for (let it = 0; it < 2; it++) { const b2 = new Float32Array(N2); for (let Y = 0; Y < ON; Y++) for (let X = 0; X < ON; X++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = X + dx, yy = Y + dy; if (xx < 0 || yy < 0 || xx >= ON || yy >= ON || !ok[yy * ON + xx]) continue; s += sh[yy * ON + xx]; n++; } b2[Y * ON + X] = n ? s / n : 0; } sh = b2; }
  O = { sh, ms: Math.round(performance.now() - t0) }; OCC.set(key, O); if (OCC.size > 24) OCC.delete(OCC.keys().next().value);
  return O;
}
/* 影子乘到頭部貼圖（像素陣列，w×h，y 往下）上 */
function shadePix(d, w, h, O, HC) { // HC：頭髮來源的 headStats。畫在貼圖上的頭髮少壓暗：瀏海底下畫的頭髮本來就暗，再壓一半會變成一條黑帶（從下面看瀏海時會露出來）
  const sh = O.sh, Z = zones(), dk = OCC_K.dark, hs = HC ? HC.sc : null;
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) / h * ON - 0.5, y0 = Math.max(0, Math.min(ON - 1, Math.floor(fy))), y1 = Math.min(ON - 1, y0 + 1), ty = Math.max(0, Math.min(1, fy - y0)), zr = Math.floor((y + 0.5) / h * 512) * 512;
    for (let x = 0; x < w; x++) {
      const zj = zr + Math.floor((x + 0.5) / w * 512), zz = Z[zj]; if (zz === 2) continue; // 眼睛、牙齒
      const fx = (x + 0.5) / w * ON - 0.5, x0 = Math.max(0, Math.min(ON - 1, Math.floor(fx))), x1 = Math.min(ON - 1, x0 + 1), tx = Math.max(0, Math.min(1, fx - x0));
      const s = (sh[y0 * ON + x0] * (1 - tx) + sh[y0 * ON + x1] * tx) * (1 - ty) + (sh[y1 * ON + x0] * (1 - tx) + sh[y1 * ON + x1] * tx) * ty; if (s < 0.01) continue;
      const hr = hs && (zz === 0 || zz === 3) ? hs[zj] / 250 : 0, i = (y * w + x) * 4, k = s * dk * (1 - 0.75 * hr); d[i] *= 1 - k * 0.82; d[i + 1] *= 1 - k; d[i + 2] *= 1 - k * 1.05; // 皮膚的影子偏紅（透光）
    }
  }
}
function shadeTex(tex, A, C) { // 合成好的頭部貼圖（canvas）直接改
  const cv = tex && tex.image; if (!cv || !cv.getContext) return tex;
  const x = cv.getContext('2d', { willReadFrequently: true }), D = x.getImageData(0, 0, cv.width, cv.height); shadePix(D.data, cv.width, cv.height, hairOcc(A, C), headStats(C)); x.putImageData(D, 0, 0); tex.needsUpdate = true;
  return tex;
}
/* 原本的真人模型（玩家沒自訂、路人、警察）：自己的頭髮影子直接畫進共用的頭部貼圖（I.img.head 保留原圖，換臉、換髮型時從原圖重算） */
const SHADED = LK.shaded = new Set();
function ownShade(I) {
  const t = I.tex.head; if (!t || SHADED.has(I.name)) return; SHADED.add(I.name);
  const s = G.touch && G.touch.on ? 512 : I.img.head.naturalWidth, cv = canvasOf(s, s), x = cv.getContext('2d', { willReadFrequently: true });
  x.drawImage(I.img.head, 0, 0, s, s); const D = x.getImageData(0, 0, s, s); shadePix(D.data, s, s, hairOcc(I, I), headStats(I)); x.putImageData(D, 0, 0);
  t.dispose(); t.image = cv; t.needsUpdate = true; // 手機版的圖比原圖小：要先把顯示卡裡那張大的丟掉重開，不然小圖只會蓋掉左下角（眼睛全黑、脖子上出現耳朵和頭髮）
}
let shadeT = 0;
function shadeTick() { // 背景一個一個做（每個約幾十毫秒），模型陸續下載完也會補做
  shadeT = 0; const pp = PP(); if (!pp) { shadeT = setTimeout(shadeTick, 2000); return; }
  const pl = G.player; if (G.started && !G.paused && pl && pl.veh && Math.abs(pl.veh.speed || 0) > 3) { shadeT = setTimeout(shadeTick, 1000); return; } // 開車跑起來的時候先不做（每一步會佔幾十毫秒，高速時會頓一下）
  for (const n in pp.avs) {
    if (n.indexOf('LK') === 0 || SHADED.has(n)) continue;
    const I = info(n); if (!I || !I.img.head || !I.tex.head) continue;
    if (!OCC.has(n + '|' + n)) { try { hairOcc(I, I); } catch (e) { SHADED.add(n); LK.err = String(e && e.stack || e); } shadeT = setTimeout(shadeTick, 120); return; } // 分兩步：先算影子、下一次再畫進貼圖
    try { ownShade(I); } catch (e) { SHADED.add(n); LK.err = String(e && e.stack || e); }
    shadeT = setTimeout(shadeTick, 120); return;
  }
  shadeT = setTimeout(shadeTick, 2000);
}
LK.reshade = () => { OCC.clear(); SHADED.clear(); NPC.faceTex.clear(); LK.shadeTick(); }; // 調整用：影子重算
LK.hairOcc = hairOcc; LK.shadeTick = () => { if (!shadeT) shadeT = setTimeout(shadeTick, 50); };
LK.shadeTick();

/* ---------- 網格：身體 B ＋ 臉 A ＋ 頭髮 C，全部接到 B 的骨架 ---------- */
function xfm(R, B) { // R 的每根骨頭 → (B 同名骨頭的綁定位置) × (R 的綁定反矩陣)；臉部小骨頭都當成頭
  const key = R.name + '>' + B.name; LK.xf = LK.xf || {}; if (LK.xf[key]) return LK.xf[key];
  const M = R.names.map((n, i) => {
    if (R.face[i]) return { j: B.head, m: new THREE.Matrix4().multiplyMatrices(B.bind[B.head], R.rel[i]).multiply(R.inv[i]) }; // 臉部：照站姿時相對於頭的位置，接到 B 的頭
    const j = B.idx[n] !== undefined ? B.idx[n] : B.head; return { j, m: new THREE.Matrix4().multiplyMatrices(B.bind[j], R.inv[i]) };
  });
  return (LK.xf[key] = M);
}
/* 路人換臉時，上下眼皮照樣跟著身體那副骨架的眼皮骨頭（睡著才閉得起來）；站著時的位置和原本算在頭上的完全一樣 */
function lidMap(R, B) {
  const key = R.name + '>' + B.name + '眼皮'; LK.xf = LK.xf || {}; if (LK.xf[key]) return LK.xf[key]; const M = {};
  R.names.forEach((n, i) => { const j = /EyeBlink(Top|Bottom)$/.test(n) ? B.idx[n] : undefined; if (j === undefined || !R.face[i] || !B.rel[j]) return; M[i] = { j, m: B.inv[j].clone().invert().multiply(B.rel[j].clone().invert()).multiply(R.rel[i]).multiply(R.inv[i]) }; });
  return (LK.xf[key] = M);
}
/* 換別人的褲子時：褲頭、屁股那一截常常比上衣寬（寬鬆短褲配合身西裝），會從上衣下襬一塊塊凸出來。
   量上衣（B 剩下的身體）每個方向、每個高度離身體中線多遠、下襬最低到哪裡；褲子在下襬以上的點收進上衣裡面（綁定姿勢的公分） */
function tuckLegs(B, bBody, pos, s0, s1) {
  const tc = triCat(B), NA = 36, H0 = 55, NH = 40, R = new Float32Array(NA * NH).fill(1e9), hem = new Float32Array(NA).fill(1e9), p = new THREE.Vector3();
  let z0 = 1e9, z1 = -1e9; const pts = [];
  for (let n = 0; n < bBody.length; n++) { const c = tc[bBody[n]]; if (c < 3 || c > 5) continue; for (let k = 0; k < 3; k++) { p.fromArray(pos, (n * 3 + k) * 3).applyMatrix4(B.bindM); if (p.y < H0 || p.y > H0 + NH * 2) continue; pts.push(p.x, p.y, p.z); if (p.y > 88 && p.y < 108) { z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } } }
  if (!pts.length || z0 > z1) return; const cz = (z0 + z1) / 2, ab = (x, z) => ((Math.floor((Math.atan2(x, z - cz) / (Math.PI * 2) + 1) * NA) % NA) + NA) % NA;
  for (let i = 0; i < pts.length; i += 3) { const x = pts[i], y = pts[i + 1], z = pts[i + 2], a = ab(x, z), h = Math.min(NH - 1, Math.floor((y - H0) / 2)), r = Math.hypot(x, z - cz); if (r < R[a * NH + h]) R[a * NH + h] = r; if (y < hem[a]) hem[a] = y; }
  const lim = (a, y) => { const h = Math.max(0, Math.min(NH - 1, Math.floor((y - H0) / 2))); for (let d = 0; d < NH; d++) for (const hh of [h - d, h + d]) for (const aa of [a, (a + 1) % NA, (a + NA - 1) % NA]) if (hh >= 0 && hh < NH && R[aa * NH + hh] < 1e8) return R[aa * NH + hh]; return 1e9; };
  for (let v = s0; v < s1; v++) {
    p.fromArray(pos, v * 3).applyMatrix4(B.bindM); const a = ab(p.x, p.z), hm = Math.min(hem[a], hem[(a + 1) % NA], hem[(a + NA - 1) % NA]); if (hm > 1e8 || p.y < hm - 3) continue;
    const r = Math.hypot(p.x, p.z - cz), L = lim(a, p.y) - 1.2; if (!(r > L) || L <= 0) continue; /* 留 1.2 公分：上衣的大三角形面在兩個頂點中間會往內凹 */
    const t = Math.min(1, (p.y - hm + 3) / 4), k = (r + (L - r) * t * t * (3 - 2 * t)) / r; // 下襬附近慢慢收，不要一刀切
    p.set(p.x * k, p.y, cz + (p.z - cz) * k).applyMatrix4(B.bindInv); pos[v * 3] = p.x; pos[v * 3 + 1] = p.y; pos[v * 3 + 2] = p.z;
  }
}
/* 換別人的腿時要換掉的三角形：腳、貼圖上在腿那兩欄的屁股和腿；男生的模型還有靴筒、褲管下緣（貼圖在下面鞋子旁邊，不是上衣的顏色） */
const legTri = (I, tc, t) => { const c = tc[t]; return c === 6 || ((c === 4 || c === 5) && (legUV(I, t) || (legsUp(I) && !triTop(I, t)))); };
function buildGeo(B, A, C, opt) {
  opt = opt || {}; // opt：{ Lg 腿換成這個模型的, sk 裙子, cutY 上衣在這個高度以下剪掉（塞進裙子裡） }
  const of = (S, cls) => { const r = []; for (let t = 0; t < S.cls.length; t++) if (S.cls[t] === cls && (cls !== 0 || S.kind[S.triMat[t]] === 'body')) r.push(t); return r; };
  // [來源, 三角形, 材質（0 身體、1 臉、2 頭部貼圖的頭髮、3 半透明頭髮、4 睫毛、5 B 原本的胸口皮膚）, 貼合到誰的頭, 往內縮]
  // 換臉時：A 的胸口那片不要（會從 B 的衣服裡凸出來），改用 B 原本的胸口（往內縮一點，讓 A 的脖子蓋在上面）
  const aBib = A !== B ? new Set(A.cut) : null, aHead = of(A, 1).filter(t => !aBib || !aBib.has(t));
  const Lg = opt.Lg && opt.Lg !== B ? opt.Lg : null, cutY = opt.cutY || 0; let bBody = of(B, 0);
  const over = opt.sk && !cutY, skip = []; // over：外套、開襟衫、帽T 不剪，蓋在裙子外面（裙子照裡面的褲子量）
  if (Lg || cutY) { const tc = triCat(B); bBody = bBody.filter(t => { const c = tc[t]; if (Lg && legTri(B, tc, t)) return false; if (cutY && c >= 3 && triTop(B, t) && triY(B, t) < cutY) return false; return true; }); } // 腿（褲子、鞋子）換別人的；上衣下襬塞進裙子
  const parts = [[B, bBody, 0], [A, aHead, 1], [A, of(A, 2), 1], [C, of(C, 3), 2, A], [C, of(C, 4), 3, A], [A, of(A, 5), 4]];
  if (A !== B) parts.push([B, B.bib, 5, null, 0.08]);
  if (Lg) { const tc = triCat(Lg); parts.push([Lg, of(Lg, 0).filter(t => legTri(Lg, tc, t)), 6]); } // 別人的腿（光腿、短褲、牛仔褲…），骨架一樣
  const lists = parts.map(x => x[1]);
  const nt = lists.reduce((s, l) => s + l.length, 0), N = nt * 3;
  const pos = new Float32Array(N * 3), nrm = new Float32Array(N * 3), uv = new Float32Array(N * 2), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), acc = new THREE.Vector3(), an = new THREE.Vector3(), q = new THREE.Vector3(), qn = new THREE.Vector3();
  const geo = new THREE.BufferGeometry(); let o = 0;
  // B 自己的脖子、胸口表面（B 的網格座標）：A 的脖子根部要貼上去，接縫才不會有縫或凸出衣領
  const bn = B.neckPts || (B.neckPts = (() => { const a = B.mesh.geometry.attributes, P = a.position.array, out = [], seen = new Set(); for (let t = 0; t < B.cls.length; t++) { if (B.cls[t] !== 1) continue; for (let k = 0; k < 3; k++) { const v = t * 3 + k, key = Math.round(P[v * 3] * 4) + ',' + Math.round(P[v * 3 + 1] * 4) + ',' + Math.round(P[v * 3 + 2] * 4); if (seen.has(key)) continue; seen.add(key); out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } } return Float32Array.from(out); })());
  const snap = (x, y, z, o) => { let b1 = 1e18, b2 = 1e18, i1 = 0, i2 = 0; for (let i = 0; i < bn.length; i += 3) { const dx = bn[i] - x, dy = bn[i + 1] - y, dz = bn[i + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < b1) { b2 = b1; i2 = i1; b1 = d; i1 = i; } else if (d < b2) { b2 = d; i2 = i; } } for (let c = 0; c < 3; c++) o[c] = (bn[i1 + c] + bn[i2 + c]) / 2; };
  const sp = [0, 0, 0], low = []; let lgR = null;
  parts.forEach(([S, tris, mat, fitTo, push]) => {
    if (!tris.length) return;
    const start = o, a = S.mesh.geometry.attributes, P = a.position.array, Nn = a.normal.array, U = a.uv.array, SI = a.skinIndex.array, SW = a.skinWeight.array;
    const R = fitTo || S, M = S === B ? null : xfm(R, B), lid = opt.lid && M && S === A ? lidMap(A, B) : null;
    let fit = null;
    if (fitTo && fitTo !== S) { // C 的頭髮 → A 的頭：在頭骨頭座標裡照兩顆頭表面的差移過去（hairShift）
      const mIn = new THREE.Matrix4().multiplyMatrices(S.inv[S.head], S.bindM), mOut = A.bind[A.head];
      const nIn = new THREE.Matrix3().setFromMatrix4(mIn), nOut = new THREE.Matrix3().setFromMatrix4(mOut);
      fit = { mIn, mOut, nIn, nOut, vd: hairShift(S, fitTo) };
    }
    const bRot = new THREE.Matrix3().setFromMatrix4(S.bindM), bInv = B.bindInv, bInvR = new THREE.Matrix3().setFromMatrix4(bInv);
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = t * 3 + k;
      uv[o * 2] = U[v * 2]; uv[o * 2 + 1] = U[v * 2 + 1];
      if (!M) { // B 自己的身體：原樣（胸口皮膚往內縮一點，讓新的脖子蓋在上面）
        for (let c = 0; c < 3; c++) { pos[o * 3 + c] = P[v * 3 + c] - (push ? Nn[v * 3 + c] * push : 0); nrm[o * 3 + c] = Nn[v * 3 + c]; }
        for (let c = 0; c < 4; c++) { si[o * 4 + c] = SI[v * 4 + c]; sw[o * 4 + c] = SW[v * 4 + c]; }
        o++; continue;
      }
      p.fromArray(P, v * 3); n.fromArray(Nn, v * 3);
      if (fit) {
        p.applyMatrix4(fit.mIn); p.x += fit.vd[v * 3]; p.y += fit.vd[v * 3 + 1]; p.z += fit.vd[v * 3 + 2]; p.applyMatrix4(fit.mOut);
        n.applyMatrix3(fit.nIn).applyMatrix3(fit.nOut);
      } else { p.applyMatrix4(S.bindM); n.applyMatrix3(bRot); }
      acc.set(0, 0, 0); an.set(0, 0, 0);
      for (let c = 0; c < 4; c++) {
        const w = SW[v * 4 + c]; if (!(w > 0)) { si[o * 4 + c] = 0; sw[o * 4 + c] = 0; continue; }
        let ri = SI[v * 4 + c]; if (R !== S) { const nm = S.face[ri] ? 'Bip01_Head' : S.names[ri]; ri = R.idx[nm] !== undefined ? R.idx[nm] : R.head; }
        const X = lid && lid[ri] || M[ri]; q.copy(p).applyMatrix4(X.m); acc.addScaledVector(q, w); qn.copy(n).transformDirection(X.m); an.addScaledVector(qn, w);
        si[o * 4 + c] = X.j; sw[o * 4 + c] = w;
      }
      acc.applyMatrix4(bInv); an.applyMatrix3(bInvR).normalize();
      if (S === A && A !== B && mat === 1) { // A 的脖子根部（幾乎不跟著頭、脖子的頂點）慢慢貼到 B 的脖子表面上
        let wn = 0; for (let c = 0; c < 4; c++) { const bi = SI[v * 4 + c]; if (S.face[bi] || S.names[bi] === 'Bip01_Neck') wn += SW[v * 4 + c]; }
        const t = Math.min(1, Math.max(0, (0.7 - wn) / 0.55)); if (t > 0) { snap(acc.x, acc.y, acc.z, sp); acc.x += (sp[0] - acc.x) * t; acc.y += (sp[1] - acc.y) * t; acc.z += (sp[2] - acc.z) * t; }
      }
      pos[o * 3] = acc.x; pos[o * 3 + 1] = acc.y; pos[o * 3 + 2] = acc.z; nrm[o * 3] = an.x; nrm[o * 3 + 1] = an.y; nrm[o * 3 + 2] = an.z;
      o++;
    }
    if (o > start) { geo.addGroup(start, o - start, mat); if (mat === 0 || mat === 6) low.push([start, o, over && S === B && mat === 0 ? tris : null]); if (mat === 6) lgR = [start, o]; }
  });
  if (lgR && !opt.sk) tuckLegs(B, bBody, pos, lgR[0], lgR[1]);
  let aP = pos, aN = nrm, aU = uv, aI = si, aW = sw;
  if (opt.sk) { // 裙子：照下半身（身體、腿）的外形做，接在後面當第 7 個材質
    const lp = [], la = over ? [] : null, lv = over ? [] : null, lpv = over ? [] : null, tc = over ? triCat(B) : null;
    for (const [s0, s1, tl] of low) for (let v = s0; v < s1; v++) { if (tl && v % 3 === s0 % 3) { const t = tl[(v - s0) / 3]; if (tc[t] >= 3 && (!legUV(B, t) || triTop(B, t))) { for (let q = v; q < v + 3; q++) { la.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]); lv.push(q); } v += 2; continue; } } lp.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); if (lpv) lpv.push(v); }
    const wb = [], wv = [], yT0 = (SKIRT[opt.sk.k] || SKIRT.mini).top; for (const [s0, s1] of low) for (let v = s0; v < s1; v++) { p.fromArray(pos, v * 3).applyMatrix4(B.bindM); if (Math.abs(p.y - yT0) < 4) { wb.push(p.x, p.y, p.z); wv.push(v); } }
    const tkI = cutY && !LK.noTuck ? { cut: cutY, ty: yT0 + (LK.ty != null ? LK.ty : 2.5), tk: LK.tk != null ? LK.tk : 2.5 } : null;
    const sg = skirtGeo(B, lp, lp.length / 3, opt.sk, la, lv ? { v: lv, pv: lpv, si, sw } : null, wv.length ? { b: wb, v: wv, n: wv.length, si, sw } : null, tkI), A2 = sg.attributes, n2 = A2.position.count, T = o + n2, cat = (X, Y, k) => { const r = new X.constructor(T * k); r.set(X.subarray(0, o * k)); r.set(Y, o * k); return r; };
    if (cutY && !LK.noTuck) { const tcB = triCat(B), ty = yT0 + (LK.ty != null ? LK.ty : 2.5), czS = sg.userData.dyn.cz || 0, tk = LK.tk != null ? LK.tk : 2.5; for (let n = 0; n < bBody.length; n++) { const t = bBody[n]; if (tcB[t] < 3 || !triTop(B, t)) continue; for (let k = 0; k < 3; k++) { const v = n * 3 + k; p.fromArray(pos, v * 3).applyMatrix4(B.bindM); const f = Math.min(1, (ty - p.y) / 3); if (f <= 0) continue; const dx = -p.x, dz = czS - p.z, l = Math.hypot(dx, dz) || 1, d = tk * f; q.set(p.x + dx / l * d, p.y, p.z + dz / l * d).applyMatrix4(B.bindInv); pos[v * 3] = q.x; pos[v * 3 + 1] = q.y; pos[v * 3 + 2] = q.z; } } } // 上衣塞進裙子的那一截往內收（裙子照原本的上衣量好了；背後下襬的大三角形不會從裙頭露出來）
    aP = cat(pos, A2.position.array, 3); aN = cat(nrm, A2.normal.array, 3); aU = cat(uv, A2.uv.array, 2); aI = cat(si, A2.skinIndex.array, 4); aW = cat(sw, A2.skinWeight.array, 4); geo.addGroup(o, n2, 7); geo.userData.dyn = Object.assign(sg.userData.dyn, { o }); sg.dispose();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(aP, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(aN, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(aU, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(aI, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(aW, 4));
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- 組一個模型（同樣的組合會重複用） ---------- */
LK.keyOf = rb => [rb.body, rb.face, rb.cut, rb.hair, rb.skin, rb.shirt, rb.pants].join('|') + (rb.shoe != null || rb.hat || rb.glass ? '|' + [rb.shoe, rb.hat, rb.hatC, rb.pom ? 1 : '', rb.glass].join('|') : '')
  + (rb.legs || rb.sk || rb.tp || rb.bp || rb.tights != null || rb.neck ? '|' + JSON.stringify([rb.legs || 0, rb.sk || 0, rb.tp || 0, rb.bp || 0, rb.tights == null ? 0 : rb.tights, rb.tuck == null ? 0 : rb.tuck ? 1 : 2, rb.neck || 0]) : ''); // 服飾店的衣服：腿、裙子、花樣、褲襪、領口
const SKLEG = { Female_Adult_03: 1, Female_Adult_09: 1 }, SKOVER = { Business_Female_01: 1, Female_Adult_09: 1, Female_Adult_12: 1 }; // SKOVER：上衣是外套類，不塞進裙子
LK.tuckOf = rb => rb.tuck != null ? !!rb.tuck : !SKOVER[rb.body];
// 窄管黑褲＋平底鞋：穿裙子時把褲子換成光腿或褲襪
LK.legsOf = rb => rb.legs || (rb.sk && SKIRT[rb.sk.k] && !SKLEG[rb.body] ? 'Female_Adult_03' : null);
LK.ready = rb => [rb.body, rb.face, rb.cut].concat(LK.legsOf(rb) ? [LK.legsOf(rb)] : []).every(n => info(n));
LK.build = function (rb) {
  const key = LK.keyOf(rb); if (LK.cache.has(key)) { const e = LK.cache.get(key); LK.cache.delete(key); LK.cache.set(key, e); return e; } // 最近用過的放到最後
  const B = info(rb.body), A = info(rb.face), C = info(rb.cut); if (!B || !A || !C) return null;
  const lgN = LK.legsOf(rb), Lg0 = lgN ? info(lgN) : null; if (lgN && !Lg0) return null; const Lg = Lg0 && Lg0 !== B ? Lg0 : null, sk = rb.sk && SKIRT[rb.sk.k] ? rb.sk : null;
  const t0 = performance.now(), nn = v => (v === undefined ? null : v);
  const hairC = nn(rb.hair), skinC = nn(rb.skin), HA = headStats(A), HB = headStats(B);
  const gain = skinC !== null ? rgb(skinC).map((t, k) => t / HB.skin.rgb[k]) : (A === B ? null : HA.skin.rgb.map((t, k) => t / HB.skin.rgb[k]));
  const made = [], P0 = LK.prof, tk = (k, t) => { const n = performance.now(); P0[k] = Math.round(n - t); return n; }; let tt = tk('stats', t0); const mk = t => { if (t && t.isCanvasTexture) made.push(t); return t; };
  const tBody = mk(bodyTex(B, gain, nn(rb.shirt), nn(rb.pants), false, nn(rb.shoe), { tp: rb.tp || null, bp: Lg ? null : rb.bp || null, tights: Lg ? null : nn(rb.tights), bare: !Lg && !!sk, skc: sk ? sk.c : null, neck: rb.neck || null })); tt = tk('body', tt);
  let tLegs = null; if (Lg) { const HL = headStats(Lg), tgt = skinC !== null ? rgb(skinC) : HA.skin.rgb; tLegs = mk(bodyTex(Lg, tgt.map((t, k) => t / HL.skin.rgb[k]), null, nn(rb.pants), false, nn(rb.shoe), { bp: rb.bp || null, tights: nn(rb.tights), bare: !!sk, skc: sk ? sk.c : null })); } // 別人的腿：膚色跟臉一樣
  let tFace = faceTex(A, C, hairC, skinC); if (tFace && tFace.isCanvasTexture) shadeTex(tFace, A, C); mk(tFace); tt = tk('face', tt); // 頭髮落在額頭上的影子（沒換色時用的是原本的貼圖，已經畫好了）
  const tHairH = C.cls.indexOf(3) >= 0 ? mk(hairTex(C, 'head', hairC)) : tFace, tHairO = C.img.op ? mk(hairTex(C, 'op', hairC)) : null; tt = tk('hair', tt);
  const lam = (map, op) => op ? PP().hairMat(map) : new THREE.MeshLambertMaterial({ map }); // 半透明頭髮、睫毛：people.js 的頭髮材質（髮尾柔邊、髮絲高光）
  const tBib = A !== B ? mk(gainTex(B, gain || [1, 1, 1])) : tFace; // 跟身體的皮膚同一個增益，坦克背心、V 領露出來的地方才不會一塊一塊
  const mats = [lam(tBody), lam(tFace), lam(tHairH), lam(tHairO || tHairH, true), lam(A.tex.op || tFace, true), lam(tBib), lam(tLegs || tBody), lam(tBody)];
  tt = tk('bib', tt); const geo = buildGeo(B, A, C, { Lg, sk, cutY: sk && LK.tuckOf(rb) ? SKIRT[sk.k].top - 1.5 : 0 }); tt = tk('geo', tt);
  if (sk && geo.userData.dyn && geo.userData.dyn.tex) { const dressy = rb.shirt != null && rb.shirt === sk.c && (rb.tp ? rb.tp.p : null) === (sk.p || null), st = skirtTex(sk, geo.userData.dyn.tex, dressy); mk(st.map); mk(st.nmap); mats[7] = new THREE.MeshLambertMaterial({ map: st.map, normalMap: st.nmap, side: THREE.DoubleSide }); tt = tk('dress', tt); } // 裙子的布：照做好的裙子量（腰圍、長度）整圈畫；上下同色同花樣當成洋裝（腰上沒有腰帶）
  const fbx = THREE.SkeletonUtils.clone(B.av.fbx); let sm = null; fbx.traverse(o => { if (o.isSkinnedMesh) sm = o; });
  sm.geometry = geo; sm.material = mats; sm.frustumCulled = false; sm.castShadow = true;
  if (sk) skirtRig(B, fbx, sm, geo); // 裙子：每格照腿算形狀
  const acc = (rb.hat || rb.glass) ? LK.accGroup(A, C, { hat: rb.hat, hatC: rb.hatC, pom: rb.pom, glass: rb.glass }) : null; // 帽子、眼鏡：掛在頭骨頭上（複製人物時一起複製）
  if (acc) fbx.getObjectByName('Bip01_Head').add(acc);
  const name = 'LK:' + key, b = B.av;
  const av = { name, fbx, sc: b.sc, flip: b.flip, ref: b.ref, female: b.female, headY: b.headY, rig: b.name, uses: [rb.body, rb.face, rb.cut].concat(lgN ? [lgN] : []), made, geo, mats, acc };
  PP().avs[name] = av; PP().pool[name] = [];
  LK.cache.set(key, av); LK.ms = Math.round(performance.now() - t0);
  // 舊的組合太多就丟掉（正在用的不丟）
  const using = G.player && G.player.h ? G.player.h.avFix : '';
  for (const [k0, e0] of Array.from(LK.cache)) { if (LK.cache.size <= LK.max) break; if (e0 === av || e0.name === using) continue; LK.cache.delete(k0); LK.drop(e0); }
  return av;
};
LK.drop = function (e) {
  const pp = PP(); delete pp.avs[e.name]; delete pp.pool[e.name];
  e.geo.dispose(); for (const m of e.mats) m.dispose(); for (const t of e.made) t.dispose(); if (e.acc) e.acc.traverse(o => { if (o.material) o.material.dispose(); });
};

/* ---------- 套到玩家身上：E.relook 之後呼叫（存檔、讀檔、換衣服都會經過） ---------- */
LK.apply = function (h, L) {
  const req = ++LK.req; let rb = L && L.rb;
  // 服飾店換上衣、褲子顏色：真人模型也跟著換
  const c = G.charOf && G.player ? G.charOf(G.player.char) : null;
  if (c && L) {
    const ps = rb && rb.ps !== undefined ? rb.ps : c.look.shirt, pp = rb && rb.pp !== undefined ? rb.pp : c.look.pants;
    if (L.shirt !== ps || L.pants !== pp) {
      rb = L.rb = Object.assign({ body: c.av, face: c.av, cut: c.av, hair: null, skin: null, shirt: null, pants: null, ps, pp }, rb || {});
      if (L.shirt !== ps) { rb.shirt = L.shirt; rb.ps = L.shirt; }
      if (L.pants !== pp) { rb.pants = L.pants; rb.pp = L.pants; }
    }
  }
  if (!rb) { const cur = PP() && PP().avs[h.avFix]; if (cur && cur.rig) { h.avFix = cur.rig; PP().release(h); h.av = null; } return; }
  const go = () => {
    if (req !== LK.req) return; // 已經有更新的要求
    if (!PP() || !LK.ready(rb)) { setTimeout(go, 400); return; }
    let av = null; try { av = LK.build(rb); } catch (e) { console.warn('looks', e); LK.err = String(e && e.stack || e); }
    if (!av) { h.avFix = rb.body; return; }
    if (h.avFix !== av.name) { h.avFix = av.name; PP().release(h); h.av = null; }
  };
  setTimeout(go, 0);
};
LK.pending = () => LK.req; // 測試用
/* 包住 E.relook：只處理玩家 */
const E = G.ent; if (E && E.relook) { const rl = E.relook; E.relook = function (h, L) { rl(h, L); if (G.player && h === G.player.h) LK.apply(h, L); }; }
/* 選角畫面打開時：在背景一個一個先把臉、髮型、角色身體分析好（每次只做一件，不會卡），點選項時才快 */
LK.warm = function () {
  if (LK.warmT) return;
  const step = () => {
    LK.warmT = 0; if (!PP()) return;
    const bodies = new Set(G.CHARS ? G.CHARS.map(c => c.av) : []), all = LK.donors().concat(Array.from(bodies));
    for (const n of all) {
      if (!LK.info[n]) { if (info(n)) { LK.warmT = setTimeout(step, 30); return; } continue; }
      const I = LK.info[n];
      if (!I.hs) { headStats(I); LK.warmT = setTimeout(step, 30); return; }
      if (bodies.has(n) && !I.bs) { bodyStats(I); LK.warmT = setTimeout(step, 30); return; }
    }
    if (all.some(n => !LK.info[n])) LK.warmT = setTimeout(step, 800); // 還有模型沒載完
  };
  LK.warmT = setTimeout(step, 50);
};
/* 可選角色、臉、髮型的模型先載入 */
LK.preload = function (first) { const pp = PP(); if (!pp) return; const s = new Set(first || pp.first || []); for (const n of LK.donors()) s.add(n); pp.first = Array.from(s); };

/* ===================== 配件：帽子、眼鏡、口罩（接在頭骨頭上，跟著頭動） =====================
   頭骨頭座標：+x 往上、+y 往前（臉那一面）、z 左右（+z 是左眼），單位約公分。
   先把這張臉（和頭髮）的表面在「繞著頭的垂直軸」上量出每個高度、每個方向的半徑（radMap），
   帽子照這個外形再往外一點做，所以不管哪張臉、哪種髮型，帽子都剛好套在頭髮外面，不會被頭髮刺穿。 */
const ACC = LK.acc = { geo: new Map(), maps: new Map() };
const NX = 60, X0 = -3, DXS = 0.5, NPH = 48;
function hlPts(S, clsSet, shiftTo) { // S 的某幾類三角形頂點，換到頭骨頭座標（頭髮可以先搬到另一顆頭上）
  const a = S.mesh.geometry.attributes, P = a.position.array, m = new THREE.Matrix4().multiplyMatrices(S.inv[S.head], S.bindM), p = new THREE.Vector3(), out = [];
  const vd = shiftTo && shiftTo !== S ? hairShift(S, shiftTo) : null;
  for (let t = 0; t < S.cls.length; t++) { if (!clsSet[S.cls[t]]) continue; for (let k = 0; k < 3; k++) { const v = t * 3 + k; p.fromArray(P, v * 3).applyMatrix4(m); if (vd) { p.x += vd[v * 3]; p.y += vd[v * 3 + 1]; p.z += vd[v * 3 + 2]; } out.push(p.x, p.y, p.z); } }
  return out;
}
function radMap(A, C, hair) {
  const key = A.name + '|' + (hair ? C.name : '-'); let M = ACC.maps.get(key); if (M) return M;
  const yc = A.cc[1], R = new Float32Array(NX * NPH), pts = hlPts(A, { 1: 1 }).concat(hair ? hlPts(C, { 3: 1, 4: 1 }, A) : []);
  const put = (x, y, z) => { y -= yc; const ix = Math.round((x - X0) / DXS); if (ix < 0 || ix >= NX) return; const ph = Math.atan2(z, y), ip = ((Math.round(ph / (Math.PI * 2) * NPH) % NPH) + NPH) % NPH, r = Math.hypot(y, z), j = ix * NPH + ip; if (r > R[j]) R[j] = r; };
  for (let i = 0; i < pts.length; i += 9) { // 每個三角形裡面也取點（網格很稀，只看頂點會量得太小）
    const ax = pts[i], ay = pts[i + 1], az = pts[i + 2], bx = pts[i + 3], by = pts[i + 4], bz = pts[i + 5], cx = pts[i + 6], cy = pts[i + 7], cz = pts[i + 8];
    const e = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz)), n = Math.min(24, Math.max(1, Math.ceil(e / 0.35)));
    for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const u = a / n, v = b / n, w = 1 - u - v; put(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v); }
  }
  // 空格：用左右的格子補；再沿角度方向平滑
  for (let ix = 0; ix < NX; ix++) for (let pass = 0; pass < 3; pass++) for (let ip = 0; ip < NPH; ip++) { const j = ix * NPH + ip; if (R[j]) continue; const a = R[ix * NPH + (ip + 1) % NPH], b = R[ix * NPH + (ip + NPH - 1) % NPH]; if (a || b) R[j] = Math.max(a, b) * 0.98; }
  const S = new Float32Array(R.length); for (let ix = 0; ix < NX; ix++) for (let ip = 0; ip < NPH; ip++) { let s = 0, w = 0; for (let d = -2; d <= 2; d++) { const v = R[ix * NPH + (ip + d + NPH) % NPH]; if (!v) continue; const k = 3 - Math.abs(d); s += v * k; w += k; } S[ix * NPH + ip] = w ? s / w : 0; }
  let top = 0; for (let ix = NX - 1; ix >= 0 && !top; ix--) for (let ip = 0; ip < NPH; ip++) if (S[ix * NPH + ip] > 0.5) { top = X0 + ix * DXS; break; }
  M = { R: S, yc, top }; ACC.maps.set(key, M); return M;
}
/* 外包絡：x 高度、ph 方向上，這一層到往上 up 公分之內最寬的半徑（帽子邊不會切到下面凸出來的頭髮） */
function env(M, x, ph, up) {
  const ip = ((Math.round(ph / (Math.PI * 2) * NPH) % NPH) + NPH) % NPH, i0 = Math.max(0, Math.round((x - X0) / DXS)), i1 = Math.min(NX - 1, Math.round((x + (up || 1.5) - X0) / DXS)); let r = 0;
  for (let ix = i0; ix <= i1; ix++) r = Math.max(r, M.R[ix * NPH + ip], M.R[ix * NPH + (ip + 1) % NPH] * 0.97, M.R[ix * NPH + (ip + NPH - 1) % NPH] * 0.97);
  return r;
}
/* 參數曲面 → 幾何（帶頂點色），fn(u,v) 回傳 [x,y,z]，col(u,v) 回傳亮度 */
function surfGeo(nu, nv, fn, col, wrapU) {
  const pos = [], cl = [], idx = [], cu = wrapU ? nu : nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < cu; i++) { const u = i / nu, v = j / nv, p = fn(u, v), c = col ? col(u, v) : 1; pos.push(p[0], p[1], p[2]); cl.push(c, c, c); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * cu + i, b = j * cu + (wrapU ? (i + 1) % nu : i + 1), c = a + cu, d = b + cu; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function mergeG(list) { // 幾個幾何合成一個（都有 position、color、index）
  const pos = [], cl = [], idx = []; let o = 0;
  for (const g of list) { const p = g.attributes.position.array, c = g.attributes.color ? g.attributes.color.array : null, n = p.length / 3; for (let i = 0; i < p.length; i++) pos.push(p[i]); for (let i = 0; i < n * 3; i++) cl.push(c ? c[i] : 1); const ix = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i); for (const k of ix) idx.push(k + o); o += n; g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const hp = (M, x, ph, r) => [x, M.yc + Math.cos(ph) * r, Math.sin(ph) * r]; // 頭的柱座標 → 頭骨頭座標
const sm01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* 棒球帽：六片帽頂（縫線）、頂釦、彎的帽簷（下面深一點） */
function capGeo(M) {
  const xb = ph => 14.6 - 1.7 * (1 - Math.cos(ph)) / 2, xt = M.top + 0.7, rb = ph => env(M, xb(ph), ph, 2) + 0.45;
  const crown = surfGeo(96, 22, (u, v) => {
    const ph = u * Math.PI * 2 - Math.PI, x0 = xb(ph), x = x0 + (xt - x0) * Math.sin(v * Math.PI / 2), r0 = rb(ph), dome = r0 * Math.sqrt(Math.max(0, 1 - v * v)) * (1 + 0.04 * Math.cos(ph));
    return hp(M, x, ph, v >= 1 ? 0 : Math.max(env(M, x, ph, 1) + 0.45, dome * 0.96));
  }, (u, v) => { const ph = u * Math.PI * 2 - Math.PI; let s = 1; for (let k = 0; k < 6; k++) { let d = Math.abs(ph - (k * Math.PI / 3 - Math.PI + Math.PI / 6)); d = Math.min(d, Math.PI * 2 - d); if (d < 0.035) s = 0.72; } return v < 0.08 ? 0.86 : s; }, true);
  const L = ph => 7.4 * Math.pow(Math.max(0, Math.cos(ph * 0.92)), 0.55);
  const brimP = (u, v, dy) => { const ph = (u - 0.5) * 2.5, r = rb(ph) - 0.15 + L(ph) * v, x = xb(ph) - 0.12 - 0.75 * v * v - 0.9 * Math.pow(Math.abs(ph) / 1.25, 2) * v + dy; return hp(M, x, ph, r); };
  const top = surfGeo(30, 8, (u, v) => brimP(u, v, 0.18), null), bot = surfGeo(30, 8, (u, v) => brimP(1 - u, v, -0.16), () => 0.55);
  const rim = surfGeo(30, 1, (u, v) => brimP(u, 1, v ? -0.16 : 0.18), () => 0.8);
  const btn = surfGeo(12, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI / 2; return [xt + 0.35 * Math.cos(b) - 0.1, M.yc + Math.cos(a) * 0.65 * Math.sin(b), Math.sin(a) * 0.65 * Math.sin(b)]; }, null, true);
  return mergeG([crown, top, bot, rim, btn]);
}
/* 毛帽：蓋到耳朵、直的針織紋路、反折的帽沿（橫紋），一半的人有毛球 */
function beanieGeo(M, pom) {
  const xb = ph => 10.6 + 2.5 * Math.pow(Math.max(0, Math.cos(ph)), 1.5), xt = M.top + 0.9, rb = ph => env(M, xb(ph), ph, 2) + 0.65;
  const body = surfGeo(120, 24, (u, v) => {
    const ph = u * Math.PI * 2 - Math.PI, x0 = xb(ph), x = x0 + (xt - x0) * Math.sin(v * Math.PI / 2), r0 = rb(ph), dome = r0 * Math.sqrt(Math.max(0, 1 - v * v));
    const rib = 0.13 * Math.abs(Math.sin(ph * 34)) * (1 - v), cuff = x < x0 + 3.3 ? 0.55 : 0;
    return hp(M, x, ph, v >= 1 ? 0 : Math.max(env(M, x, ph, 1.2) + 0.65, dome * 0.95) + rib + cuff);
  }, (u, v) => { const ph = u * Math.PI * 2 - Math.PI; return 0.86 + 0.14 * Math.abs(Math.sin(ph * 34)); }, true);
  const parts = [body];
  if (pom) parts.push(surfGeo(14, 10, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, r = 2.1 + 0.25 * Math.sin(a * 7) * Math.sin(b * 5); return [xt + 1.6 + r * Math.cos(b), M.yc + Math.cos(a) * r * Math.sin(b), Math.sin(a) * r * Math.sin(b)]; }, () => 0.95, true));
  return mergeG(parts);
}
/* 漁夫帽：平一點的帽頂、整圈往下斜的帽簷、幾圈車縫線 */
function bucketGeo(M) {
  const xb = ph => 14.1 - 1.1 * (1 - Math.cos(ph)) / 2, xt = M.top + 1.0, rb = ph => env(M, xb(ph), ph, 2) + 0.6;
  const crown = surfGeo(80, 16, (u, v) => { const ph = u * Math.PI * 2 - Math.PI, x0 = xb(ph), x = x0 + (xt - x0) * Math.min(1, v * 1.25), r0 = rb(ph), r = v < 0.8 ? Math.max(env(M, x, ph, 1) + 0.6, r0 * (1 - 0.12 * v)) : r0 * 0.9 * (1 - (v - 0.8) / 0.2); return hp(M, x, ph, Math.max(0, r)); },
    (u, v) => (Math.abs(v - 0.3) < 0.03 || Math.abs(v - 0.55) < 0.03) ? 0.8 : 1, true);
  const brim = (dy, flip) => surfGeo(80, 6, (u, v) => { const ph = (flip ? 1 - u : u) * Math.PI * 2 - Math.PI, r = rb(ph) - 0.1 + 5.2 * v, x = xb(ph) - 2.3 * v + dy; return hp(M, x, ph, r); }, (u, v) => flip ? 0.7 : (Math.abs(v - 0.33) < 0.05 || Math.abs(v - 0.66) < 0.05 ? 0.8 : 1), true);
  return mergeG([crown, brim(0.15, false), brim(-0.15, true)]);
}
/* 斗笠：竹編的扁圓錐（放射狀的編紋）、內圈頭箍 */
function conicalGeo(M) {
  const xb = M.top - 1.6, R = 18, H = 7.5;
  const top = surfGeo(64, 10, (u, v) => { const ph = u * Math.PI * 2 - Math.PI, r = R * v; return hp(M, xb + H * (1 - v) + 0.15 * Math.sin(ph * 64) * v, ph, r); }, (u, v) => 0.85 + 0.15 * Math.abs(Math.sin(u * Math.PI * 64)) - (Math.abs(v - 0.5) < 0.02 ? 0.2 : 0), true);
  const und = surfGeo(64, 6, (u, v) => { const ph = (1 - u) * Math.PI * 2 - Math.PI, r = R * v; return hp(M, xb + H * (1 - v) - 0.3, ph, r); }, () => 0.7, true);
  const band = surfGeo(40, 2, (u, v) => { const ph = u * Math.PI * 2 - Math.PI; return hp(M, xb - 0.2 + 1.8 * v, ph, env(M, xb - 1, ph, 2) + 0.4); }, () => 0.6, true);
  return mergeG([top, und, band]);
}
/* 眼鏡：兩個圓角方形鏡框（管子）、鼻樑、往後勾到耳朵的鏡腳；鏡片另外一個材質 */
function glassesGeo(A, M, sun) {
  const e = A.eyeHL || [[11.3, 8.2, 3.3], [11.3, 8.2, -3.3]], ex = (e[0][0] + e[1][0]) / 2, ey = Math.max(e[0][1], e[1][1]) + 2.1, w = sun ? 2.45 : 2.25, h = sun ? 1.75 : 1.55, tr = sun ? 0.2 : 0.14;
  const hw = env(M, ex, Math.PI / 2, 0.5) + 0.35; // 太陽穴的寬度
  const rr = (cz, k) => { const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sx = Math.sign(c) * Math.pow(Math.abs(c), 0.55), sy = Math.sign(s) * Math.pow(Math.abs(s), 0.55); const z = cz + sx * w * k, x = ex - 0.15 + sy * h; pts.push(new THREE.Vector3(x, ey - 0.12 * Math.pow((Math.abs(z) - 1.2) / 3, 2), z)); } return pts; };
  const tube = (pts, r, closed) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), closed ? 60 : 24, r, 6, closed); const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const parts = [], lens = [];
  for (const s of [1, -1]) {
    const cz = s * 3.35; parts.push(tube(rr(cz, 1), tr, true));
    const o = new THREE.Vector3(ex + h * 0.55, ey - 0.15, s * (3.35 + w)); // 鏡腳：從外上角往後
    parts.push(tube([o, new THREE.Vector3(ex + h * 0.6, ey - 1.2, s * (hw - 0.1)), new THREE.Vector3(ex + 0.4, ey - 5, s * hw), new THREE.Vector3(ex - 0.2, -0.5, s * (hw - 0.2)), new THREE.Vector3(ex - 1.6, -2.2, s * (hw - 0.6))], tr * 0.8, false));
    const sh = new THREE.Shape(), P = rr(cz, 0.96); sh.moveTo(P[0].z, P[0].x); for (const q of P) sh.lineTo(q.z, q.x);
    const lg = new THREE.ShapeGeometry(sh, 2), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) { const z = lp.getX(i), x = lp.getY(i); lp.setXYZ(i, x, ey - 0.1 - 0.12 * Math.pow((Math.abs(z) - 1.2) / 3, 2), z); } lg.computeVertexNormals(); lens.push(lg);
  }
  parts.push(tube([new THREE.Vector3(ex + h * 0.45, ey, 3.35 - w), new THREE.Vector3(ex + h * 0.75, ey + 0.35, 0), new THREE.Vector3(ex + h * 0.45, ey, -(3.35 - w))], tr * 0.9, false)); // 鼻樑
  const lg = new THREE.BufferGeometry(), lp = [], li = []; let o = 0; for (const g of lens) { const p = g.attributes.position.array; for (const v of p) lp.push(v); for (const k of g.index.array) li.push(k + o); o += p.length / 3; g.dispose(); }
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); lg.computeVertexNormals();
  return { frame: mergeG(parts), lens: lg };
}
/* 口罩：照臉的形狀包住鼻子到下巴，橫的褶子，兩條耳繩 */
function maskGeo(A, M) {
  const e = A.eyeHL || [[11.3, 8.2, 3.3]], top = e[0][0] - 1.35; let bot = 3.5;
  { const r9 = env(M, 9, 0, 0.5); for (let x = 9; x > 0; x -= 0.5) if (env(M, x, 0, 0.5) < r9 * 0.72) { bot = x + 0.6; break; } }
  const span = 1.5, face = surfGeo(40, 16, (u, v) => { const ph = (u - 0.5) * 2 * span, x = bot + (top - bot) * v, r = env(M, x - 1, ph, 2.2) + 0.45 + 0.13 * Math.sin((x - bot) * 4.2) * Math.cos(ph); return hp(M, x, ph, r); }, (u, v) => 0.9 + 0.1 * Math.sin(((v * (top - bot))) * 4.2), false);
  const back = surfGeo(40, 16, (u, v) => { const ph = (0.5 - u) * 2 * span, x = bot + (top - bot) * v, r = env(M, x - 1, ph, 2.2) + 0.38; return hp(M, x, ph, r); }, () => 0.85, false);
  const hw = env(M, 10.5, Math.PI / 2, 0.5);
  const loop = (s, x0) => { const p0 = hp(M, x0, s * span, env(M, x0 - 1, s * span, 2.2) + 0.42), pts = [new THREE.Vector3(...p0), new THREE.Vector3(x0 + 0.6, M.yc - 1, s * (hw + 0.15)), new THREE.Vector3(10.8, M.yc - 3.2, s * (hw + 0.25)), new THREE.Vector3(9.6, M.yc - 4.2, s * (hw - 0.4))]; const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.12, 5, false); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.95), 3)); return g; };
  return mergeG([face, back, loop(1, top - 0.6), loop(-1, top - 0.6), loop(1, bot + 0.8), loop(-1, bot + 0.8)]);
}
function accGeo(A, C, kind) {
  const key = A.name + '|' + C.name + '|' + kind; let g = ACC.geo.get(key); if (g) return g;
  const M = radMap(A, C, true), MH = radMap(A, C, false);
  g = kind === 'cap' ? capGeo(M) : kind === 'beanie' ? beanieGeo(M, false) : kind === 'beaniep' ? beanieGeo(M, true) : kind === 'bucket' ? bucketGeo(M) : kind === 'conical' ? conicalGeo(M) : kind === 'mask' ? maskGeo(A, MH) : kind === 'sun' || kind === 'clear' ? glassesGeo(A, MH, kind === 'sun') : null;
  ACC.geo.set(key, g); return g;
}
const fabric = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0, vertexColors: true });
/* 這組配件做成一個 Group（座標就是頭骨頭座標），掛到頭骨頭底下 */
LK.accGroup = function (A, C, sp) {
  const g = new THREE.Group(); g.userData.lkAcc = true; const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.userData.lkAcc = true; g.add(m); };
  if (sp.hat) { const k = sp.hat === 'beanie' && sp.pom ? 'beaniep' : sp.hat, geo = accGeo(A, C, k); if (geo) add(geo, k === 'conical' ? new THREE.MeshStandardMaterial({ color: 0xd8b878, roughness: 0.95, vertexColors: true }) : fabric(sp.hatC || 0x222222)); }
  if (sp.glass) { const r = accGeo(A, C, sp.glass); if (r) { add(r.frame, new THREE.MeshStandardMaterial({ color: sp.glassC || (sp.glass === 'sun' ? 0x111111 : 0x2a1a12), roughness: 0.35, metalness: 0.4, vertexColors: true })); const lm = new THREE.MeshStandardMaterial({ color: sp.glass === 'sun' ? 0x101418 : 0xddeeff, roughness: 0.05, metalness: 0.6, transparent: true, opacity: sp.glass === 'sun' ? 0.85 : 0.18, depthWrite: false, side: THREE.DoubleSide }); const m = new THREE.Mesh(r.lens, lm); m.userData.lkAcc = true; m.renderOrder = 3; g.add(m); } }
  if (sp.mask) { const geo = accGeo(A, C, 'mask'); if (geo) add(geo, fabric(sp.maskC || 0x9ad0e6)); }
  return g.children.length ? g : null;
};

/* ===================== 路人：近處的真人模型也隨機配臉、髮型、髮色、膚色、衣服顏色 =====================
   每個路人照自己原本（遠處拼裝人物）的外觀推出一組：身體（衣服款式）＋臉＋髮型，所以遠近看起來是同一個人、而且外觀固定。
   網格依「身體｜臉｜髮型」組合快取共用；顏色不另外做貼圖，用著色器照遮罩換色（每個人只是一組 uniform），記憶體不會隨人數增加。 */
const NPC = LK.npc = { on: true, queue: [], wantT: new Map(), ask: new Map(), faceTex: new Map(), max: 36, faceMax: 14, built: 0, dropped: 0, ms: 0, wait: new Set() };
if (G.touch && G.touch.on) { NPC.max = 12; NPC.faceMax = 6; NPC.lite = true; } // 手機：畫面上最多 8 個真人模型，快取小一點；頭髮用那張臉自己的（只換顏色），省掉最花時間的兩步
/* 遮罩貼圖（R 皮膚、G 上衣、B 褲子、A 頭髮；DataTexture 不上下翻轉，所以資料是由下往上存） */
function maskTex(data, w, h) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  if (w > 1) t.onUpdate = () => { if (!NPC.keep) t.image = { data: null, width: w, height: h }; }; // 傳到顯示卡之後，記憶體裡的那份就不用留了
  return t;
}
const ONE = (r, g, b, a) => maskTex(new Uint8Array([r, g, b, a]), 1, 1);
let M_SKIN = null, M_HAIR = null, M_NONE = null;
function consts() { if (!M_SKIN) { M_SKIN = ONE(255, 0, 0, 0); M_HAIR = ONE(0, 0, 0, 255); M_NONE = ONE(0, 0, 0, 0); } }
function bodyMask(B) { // 身體：皮膚、上衣、褲子（bodyStats 的遮罩）
  if (B.bodyMask) return B.bodyMask;
  const S = bodyStats(B), W = S.W, d = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const j = y * W + x, o = ((W - 1 - y) * W + x) * 4; d[o] = S.mSkin[j]; d[o + 1] = S.mTop[j]; d[o + 2] = S.mBot[j]; d[o + 3] = S.mShoe[j]; } // A＝鞋子（身體材質的「頭髮」顏色欄位拿來換鞋子）
  if (B.name === 'Male_Adult_06') { // 這件紅上衣的暗摺、袖口跟皮膚顏色很像，會被當成皮膚（換成別的顏色後留下一塊塊紅的）：很紅的一律算上衣
    const q = pixels(B.img.body, W, W).data; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const j = y * W + x, i = j * 4, o = ((W - 1 - y) * W + x) * 4; if (S.lab[j] < 1 || S.lab[j] > 4 || q[i] < 22) continue; const k = Math.min(1, Math.max(0, (q[i] / (Math.max(q[i + 1], q[i + 2]) + 4) - 1.75) / 0.5)); if (k > 0) { d[o] = Math.round(d[o] * (1 - k)); d[o + 1] = Math.max(d[o + 1], Math.round(255 * k)); } }
  }
  return (B.bodyMask = maskTex(d, W, W));
}
/* 眼睛、牙齒那一塊（zones 的 2）裡面其實還有一角是脖子左邊：路人染膚色時也要染，不然脖子上會有一塊四方形顏色不一樣（x、y 從左上角量，0～1） */
const neckZ = (x, y) => x >= 0.132 && x < 0.36 && y > 0.6 && y < 0.785;
function headMask(A, dyed) { // 臉（用自己的頭髮時）：頭皮上的頭髮＋眉毛算頭髮，其他算皮膚（眼睛牙齒不動）。dyed：染淺色頭髮的人眉毛、眼窩留原本的深色（不然眼睛周圍一起變黃）
  const mk = dyed ? 'headMaskD' : 'headMask'; if (A[mk]) return A[mk];
  const H = headStats(A), W = H.W, Z = zones(), d = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x, o = ((W - 1 - y) * W + x) * 4; if (H.prob[j] === 255) { if (neckZ(x / W, y / W)) d[o] = 255; continue; }
    const hw = Z[j] === 3 ? (dyed ? 0.12 : 1) * H.prob[j] / 250 : Z[j] === 0 ? H.sc[j] / 250 : 0; d[o] = Math.round((1 - hw) * 255); d[o + 3] = Math.round(hw * 255);
  }
  return (A[mk] = maskTex(d, W, W));
}
/* 換色著色器：在 map 取樣之後，照遮罩把顏色換掉（算法跟玩家用的查表一樣，在 sRGB 空間算） */
const RC_DECL = 'uniform sampler2D lkMask; uniform vec3 lkGain, lkTop, lkTopK, lkBot, lkBotK, lkHair, lkHairK;\n';
const RC_BODY = `
  { vec4 lkm = texture2D(lkMask, vUv); vec3 cs = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.4545)); float lkL = dot(cs, vec3(0.299, 0.587, 0.114));
    vec3 o = mix(cs, cs * lkGain, lkm.r);
    if (lkTopK.z > 0.5) o = mix(o, lkTop * pow((lkL + 0.031) / (lkTopK.x + 0.031), lkTopK.y), lkm.g);
    if (lkBotK.z > 0.5) o = mix(o, lkBot * pow((lkL + 0.031) / (lkBotK.x + 0.031), lkBotK.y), lkm.b);
    if (lkHairK.z > 0.5) o = mix(o, lkHair * pow((lkL + 0.0235) / (lkHairK.x + 0.0235), 0.78), lkm.a);
    diffuseColor.rgb = pow(clamp(o, 0.0, 1.0), vec3(2.2)); }
`;
const v3 = (a, b, c) => new THREE.Vector3(a, b, c), c01 = c => v3(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
function rcMat(map, mask, u, op) {
  const m = new THREE.MeshLambertMaterial(op ? { map, alphaTest: 0.45, side: THREE.DoubleSide } : { map });
  const U = { lkMask: { value: mask }, lkGain: { value: u.gain || v3(1, 1, 1) }, lkTop: { value: u.top || v3(0, 0, 0) }, lkTopK: { value: u.topK || v3(0.2, 0.85, 0) },
    lkBot: { value: u.bot || v3(0, 0, 0) }, lkBotK: { value: u.botK || v3(0.2, 0.85, 0) }, lkHair: { value: u.hair || v3(0, 0, 0) }, lkHairK: { value: u.hairK || v3(0.2, 0.78, 0) } };
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + RC_DECL).replace('#include <map_fragment>', '#include <map_fragment>\n' + RC_BODY); };
  m.customProgramCacheKey = () => 'lk-recolor-1';
  if (op) PP().hairify(m); // 頭髮：髮尾柔邊、髮絲高光（換色之後才算）
  return m;
}
const clothK = Lref => v3(Lref / 255, Lref < 50 ? 0.55 : 0.85, 1);
/* 路人外觀 → 真人模型組合 */
const NB = { // 身體（衣服款式）：依上衣種類
  m: { tee: ['Male_Adult_09', 'Male_Adult_01'], tank: ['Male_Adult_09'], vest: ['Male_Adult_01', 'Male_Adult_09'], long: ['Male_Adult_06', 'Male_Adult_06', 'Male_Adult_01'], jacket: ['Male_Adult_12', 'Male_Adult_03'], hoodie: ['Male_Adult_12', 'Male_Adult_06'], suit: ['Business_Male_01'], apron: ['Male_Adult_09', 'Male_Adult_01'], old: ['Male_Adult_03', 'Male_Adult_01', 'Male_Adult_06'] },
  f: { tee: ['Female_Adult_01', 'Female_Adult_03', 'Female_Adult_12'], tank: ['Female_Adult_03'], vest: ['Female_Adult_09', 'Female_Adult_01'], long: ['Female_Adult_01', 'Female_Adult_09'], jacket: ['Female_Adult_09', 'Female_Adult_12'], hoodie: ['Female_Adult_12'], suit: ['Business_Female_01'], apron: ['Female_Adult_01', 'Female_Adult_09'], old: ['Female_Adult_09', 'Female_Adult_01'] },
};
const NF = { // 臉：[模型, 權重]（亞洲面孔多一點）
  m: [['Male_Adult_09', 4], ['Male_Adult_01', 2], ['Male_Adult_06', 2], ['Business_Male_01', 2], ['Male_Adult_12', 1]],
  f: [['Female_Adult_03', 3], ['Female_Adult_12', 3], ['Female_Adult_01', 2], ['Female_Adult_09', 2], ['Business_Female_01', 1]],
};
const NC = { // 拼裝人物的髮型 → 真人模型的頭髮
  short: ['Male_Adult_01', 'Female_Adult_12'], side: ['Business_Male_01', 'Female_Adult_12'], spiky: ['Male_Adult_06', 'Female_Adult_12'], buzz: ['Male_Adult_12', 'Female_Adult_12'], bald: ['Male_Adult_12', 'Female_Adult_12'],
  long: ['Male_Adult_09', 'Female_Adult_03'], bob: ['Male_Adult_01', 'Female_Adult_12'], pony: ['Male_Adult_09', 'Female_Adult_01'], bun: ['Male_Adult_09', 'Business_Female_01'], perm: ['Male_Adult_06', 'Female_Adult_09'],
};
const OKP = { // 換頭髮看起來自然的「臉＋頭髮」組合（其他就用那張臉自己的頭髮，只換顏色）
  Male_Adult_01: ['Business_Male_01', 'Male_Adult_09', 'Male_Adult_06', 'Male_Adult_12'], Male_Adult_12: ['Male_Adult_01', 'Business_Male_01', 'Male_Adult_09', 'Male_Adult_06'],
  Male_Adult_09: ['Male_Adult_01', 'Business_Male_01', 'Male_Adult_12'], Male_Adult_06: ['Male_Adult_01', 'Male_Adult_09', 'Male_Adult_12'], Business_Male_01: ['Male_Adult_01', 'Male_Adult_06', 'Male_Adult_12'],
  Female_Adult_12: ['Female_Adult_01', 'Female_Adult_03', 'Female_Adult_09', 'Business_Female_01'], Female_Adult_01: ['Female_Adult_12', 'Female_Adult_09', 'Business_Female_01'],
  Female_Adult_09: ['Female_Adult_12', 'Business_Female_01', 'Female_Adult_01'], Business_Female_01: ['Female_Adult_03', 'Female_Adult_09', 'Female_Adult_12'], Female_Adult_03: [], Male_Adult_03: [],
};
const NSK = [0xd2a084, 0xc79474, 0xb88160, 0x9a6545]; // 拼裝人物四種膚色在真人貼圖上對應的顏色
const hashS = (s, k) => { let x = Math.floor(s * 1e6) ^ (k * 0x9e3779b1); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const pickW = (list, r) => { let t = 0; for (const e of list) t += e[1]; let a = r * t; for (const e of list) { a -= e[1]; if (a < 0) return e[0]; } return list[list.length - 1][0]; };
LK.npcSpec = function (h) {
  if (h.lkSpec !== undefined) return h.lkSpec;
  const L = h.look || {}, g = L.female ? 'f' : 'm', s = h.seed || 0, r = k => hashS(s, k);
  const bodies = (L.old && L.top !== 'suit' ? NB[g].old : NB[g][L.top]) || NB[g].tee, body = bodies[Math.floor(r(1) * bodies.length)];
  const pf = G.player && G.player.h && PP() && PP().avs[G.player.h.avFix], mine = pf && pf.uses ? pf.uses[1] : (G.player && G.player.h ? G.player.h.avFix : null);
  let face = L.old && !L.female ? 'Male_Adult_03' : pickW(NF[g], r(2)); if (face === mine) face = pickW(NF[g], r(3)); // 不要跟主角同一張臉
  const want = (NC[L.hairStyle] || NC.short)[g === 'f' ? 1 : 0];
  const cut = !NPC.lite && (want === face || (OKP[face] || []).indexOf(want) >= 0) ? want : face;
  const tone = L.tone !== undefined ? L.tone : 1;
  return (h.lkSpec = { body, face, cut, hair: L.hair !== undefined ? L.hair : 0x141414, skin: NSK[Math.max(0, Math.min(3, tone))], shirt: L.top === 'apron' ? (L.inner || L.shirt) : L.shirt, pants: L.pants, g, shoe: L.shoe !== undefined ? L.shoe : null,
    hat: /^(cap|beanie|bucket|conical)$/.test(L.hat || '') ? L.hat : null, hatC: L.hatColor, pom: r(5) < 0.5, glass: L.glasses || null, mask: !!L.mask, maskC: [0x9ad0e6, 0xf4f4f4, 0x1c1c1e, 0xf0b8c8, 0x9ad0e6][Math.floor(r(6) * 5)] }); // 帽子、眼鏡、口罩跟遠處的拼裝人物一樣
};
const gKey = LK.npcKey = sp => 'LKN:' + sp.body + '|' + sp.face + '|' + sp.cut;
/* 路人的這張臉＋頭髮貼圖（同一組臉＋頭髮共用；自己的頭髮就直接用原本的頭部貼圖） */
function npcFace(A, C) {
  if (A === C) return { tex: A.tex.head, mask: headMask(A), shared: true };
  const k = A.name + '|' + C.name; let e = NPC.faceTex.get(k); if (e) { e.t = G.t || 0; return e; }
  const r = faceTex(A, C, null, null, 2); shadeTex(r.tex, A, C); e = { tex: r.tex, mask: r.mask, t: G.t || 0, key: k }; NPC.faceTex.set(k, e); // 頭髮落在額頭上的影子
  return e;
}
/* people.js 的 PP.pick 會呼叫：回傳模型名稱；還沒組好就排隊、先回 null（暫時維持拼裝人物） */
LK.npcPick = function (h, hint) {
  if (!NPC.on || hint === 'cop' || hint === 'delivery' || hint === 'player') return undefined;
  const sp = LK.npcSpec(h), nm = gKey(sp);
  if (PP().avs[nm]) { NPC.wantT.set(nm, G.t || 0); return (h.av = nm); }
  NPC.ask.set(nm, G.t || 0); // 還在附近、還要這個組合（people.js 每格都會再問）
  if (sp.vip) for (const s of NPC.queue) if (gKey(s) === nm) s.vip = sp.vip; // 任務人物（cast.js）：插到最前面
  if (!NPC.wait.has(nm)) { NPC.wait.add(nm); NPC.queue.push(sp); pump(); }
  return null;
};
let pumpT = 0;
function pump() { if (!pumpT) pumpT = setTimeout(work, 40); }
function work() { // 一次只做一件事（分析一個模型或組一個組合），之後休息一下，畫面才不會卡
  pumpT = 0; if (!NPC.queue.length) return;
  /* 開車經過、早就不在附近的人：10 秒沒人再要就不組了；還在附近的人先組（不照排隊順序，不然要等前面一堆用不到的） */
  const now = G.t || 0, pn = performance.now(), askOf = s => (NPC.ask.get(gKey(s)) || 0) + (s.vip || 0);
  for (let i = NPC.queue.length - 1; i >= 0; i--) { const k = gKey(NPC.queue[i]); if (now - (NPC.ask.get(k) || 0) > 10) { NPC.queue.splice(i, 1); NPC.wait.delete(k); NPC.ask.delete(k); NPC.dropped++; } }
  if (!NPC.queue.length) { SRC.clear(); return; }
  let bi = -1; for (let i = 0; i < NPC.queue.length; i++) { const s = NPC.queue[i]; if (s.retry > pn) continue; if (bi < 0 || askOf(s) > askOf(NPC.queue[bi])) bi = i; }
  if (bi < 0) { pumpT = setTimeout(work, 400); return; } // 要用的模型都還沒下載好
  if (bi) NPC.queue.unshift(NPC.queue.splice(bi, 1)[0]);
  const sp = NPC.queue[0], names = [sp.body, sp.face, sp.cut];
  for (const n of names) { // 還沒分析過的模型：先做分析這一步
    if (!LK.info[n]) { if (!info(n)) { sp.retry = pn + 400; pumpT = setTimeout(work, 40); return; } pumpT = setTimeout(work, 40); return; } // 還沒下載好：先做別的，等一下再試
    const I = LK.info[n]; if (!I.hs) { headStats(I); pumpT = setTimeout(work, 40); return; }
    if (n === sp.body && !I.bs) { bodyStats(I); pumpT = setTimeout(work, 40); return; }
  }
  const A = LK.info[sp.face], C = LK.info[sp.cut], t0 = performance.now(), step = k => { NPC.ms = Math.max(NPC.ms, performance.now() - t0); NPC.step = k; pumpT = setTimeout(work, 40); };
  if (A !== C && !(C.shift && C.shift[A.name])) { try { hairShift(C, A); } catch (e) { LK.err = String(e && e.stack || e); } return step('shift'); } // 分幾步做：頭髮貼到新頭上
  if (A !== C && !OCC.has(A.name + '|' + C.name)) { try { hairOcc(A, C); } catch (e) { LK.err = String(e && e.stack || e); } return step('occ'); } // 頭髮的影子（下一步畫進臉的貼圖）
  if (A !== C && !NPC.faceTex.has(A.name + '|' + C.name)) { try { npcFace(A, C); } catch (e) { LK.err = String(e && e.stack || e); } return step('face'); } // 臉＋頭髮的貼圖
  NPC.queue.shift(); const nm = gKey(sp); NPC.wait.delete(nm); NPC.ask.delete(nm);
  if (!PP().avs[nm]) { try { buildNpc(sp); } catch (e) { console.warn('npc look', e); LK.err = String(e && e.stack || e); } NPC.built++; } // 網格
  NPC.ms = Math.max(NPC.ms, performance.now() - t0);
  if (NPC.queue.length) pumpT = setTimeout(work, 60); else SRC.clear(); // 都做完了：原始貼圖的像素不用留著
  gc();
}
/* 路人的網格壓小一點：骨頭權重、編號用 8 位元，法線用 8 位元（每個頂點 56 → 31 位元組） */
function packGeo(g) {
  const n = g.attributes.position.count, sw = g.attributes.skinWeight.array, si = g.attributes.skinIndex.array, nr = g.attributes.normal.array;
  const w8 = new Uint8Array(n * 4), i8 = new Uint8Array(n * 4), n8 = new Int8Array(n * 3);
  for (let v = 0; v < n; v++) {
    let s = 0, big = 0; for (let k = 0; k < 4; k++) { const w = Math.round(sw[v * 4 + k] * 255); w8[v * 4 + k] = w; s += w; if (w > w8[v * 4 + big]) big = k; i8[v * 4 + k] = si[v * 4 + k]; }
    w8[v * 4 + big] += 255 - s; // 加起來剛好 255
    for (let k = 0; k < 3; k++) n8[v * 3 + k] = Math.round(nr[v * 3 + k] * 127);
  }
  g.setAttribute('skinWeight', new THREE.BufferAttribute(w8, 4, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(i8, 4)); g.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
  return g;
}
function buildNpc(sp) {
  consts();
  const B = LK.info[sp.body], A = LK.info[sp.face], C = LK.info[sp.cut], nm = gKey(sp);
  const geo = packGeo(buildGeo(B, A, C, { lid: true })), fc = npcFace(A, C);
  const fbx = THREE.SkeletonUtils.clone(B.av.fbx); let sm = null; fbx.traverse(o => { if (o.isSkinnedMesh) sm = o; });
  sm.geometry = geo; sm.frustumCulled = false; sm.castShadow = true;
  const b = B.av, av = { name: nm, fbx, sc: b.sc, flip: b.flip, ref: b.ref, female: b.female, headY: b.headY, rig: b.name, uses: [sp.body, sp.face, sp.cut], geo, npc: true, face: fc, B, A, C };
  av.npcMats = (h, inst) => npcMats(av, h, inst);
  sm.material = npcMats(av, null);
  PP().avs[nm] = av; PP().pool[nm] = []; NPC.wantT.set(nm, G.t || 0);
}
/* 一次做完（不分步驟，會卡一下；自我測試用）：原始模型還沒下載好就回傳 null */
LK.npcBuild = function (sp) {
  const nm = gKey(sp); if (PP().avs[nm]) return nm; for (const n of [sp.body, sp.face, sp.cut]) { const I = info(n); if (!I) return null; headStats(I); }
  const B = LK.info[sp.body], A = LK.info[sp.face], C = LK.info[sp.cut]; bodyStats(B); if (A !== C) { hairShift(C, A); hairOcc(A, C); npcFace(A, C); }
  buildNpc(sp); NPC.built++; NPC.wait.delete(nm); NPC.ask.delete(nm); const i = NPC.queue.findIndex(s => gKey(s) === nm); if (i >= 0) NPC.queue.splice(i, 1); return nm;
};
/* 這個路人的材質（每人一組 uniform，貼圖、遮罩都共用） */
const lumOf = c => ((c >> 16 & 255) * 0.299 + (c >> 8 & 255) * 0.587 + (c & 255) * 0.114) / 255;
function npcMats(av, h, inst) {
  if (inst) { npcAcc(av, h, inst); if (G.cast) G.cast.wear(av, h, inst); } // 帽子、眼鏡、口罩：每個人不同，掛在這個人物實體的頭骨頭上；任務人物的圍裙、名牌（cast.js）
  if (h && h.lkMats && h.lkMats.av === av) return h.lkMats.m;
  const sp = h ? LK.npcSpec(h) : null, B = av.B, A = av.A, C = av.C, HA = headStats(A), HB = headStats(B), HC = headStats(C), BS = bodyStats(B);
  const sk = sp ? rgb(sp.skin) : HA.skin.rgb, gB = v3(...sk.map((t, k) => t / HB.skin.rgb[k])), gA = v3(...sk.map((t, k) => t / HA.skin.rgb[k]));
  const hair = sp ? { hair: c01(sp.hair), hairK: v3(HC.hair.L / 255, 0.78, 1) } : {};
  const cl = sp ? { top: c01(sp.shirt), topK: clothK(BS.topL), bot: c01(sp.pants), botK: clothK(BS.botL) } : {};
  if (sp && sp.shoe !== null) { cl.hair = c01(sp.shoe); cl.hairK = clothK(BS.shoeL); } // 鞋子顏色（遮罩的 A）
  const m = [rcMat(B.tex.body, bodyMask(B), Object.assign({ gain: gB }, cl)), rcMat(av.face.tex, sp && av.face.shared && lumOf(sp.hair) > 0.42 ? headMask(A, true) : av.face.mask, Object.assign({ gain: gA }, hair)), rcMat(C.tex.head, M_HAIR, hair),
    rcMat(C.tex.op || C.tex.head, M_HAIR, hair, true), rcMat(A.tex.op || A.tex.head, M_NONE, {}, true), rcMat(B.tex.head, M_SKIN, { gain: gB })];
  if (h) h.lkMats = { av, m };
  return m;
}
function npcAcc(av, h, inst) {
  if (inst.lkAccG) { inst.lkAccG.parent && inst.lkAccG.parent.remove(inst.lkAccG); inst.lkAccG.traverse(o => { if (o.material) o.material.dispose(); }); inst.lkAccG = null; }
  const sp = h ? LK.npcSpec(h) : null; if (!sp || !(sp.hat || sp.glass || sp.mask) || !inst.bones.head) return;
  const g = LK.accGroup(av.A, av.C, sp); if (g) { inst.bones.head.add(g); inst.lkAccG = g; }
}
/* 太久沒人用的組合丟掉（還在畫面上的不丟）；臉的合成貼圖沒有組合在用就丟 */
let gcT = 0;
function gc() {
  const pp = PP(), now = G.t || 0; if (now - gcT < 3) return; gcT = now;
  const using = new Set(); pp.active.forEach(inst => using.add(inst.av.name));
  const list = Object.keys(pp.avs).filter(n => n.indexOf('LKN:') === 0);
  if (list.length > NPC.max) {
    list.sort((a, b) => (NPC.wantT.get(a) || 0) - (NPC.wantT.get(b) || 0));
    for (const n of list) { if (Object.keys(pp.avs).filter(x => x.indexOf('LKN:') === 0).length <= NPC.max) break; if (using.has(n) || now - (NPC.wantT.get(n) || 0) < 8) continue; const av = pp.avs[n]; delete pp.avs[n]; delete pp.pool[n]; av.geo.dispose(); NPC.wantT.delete(n); }
  }
  if (NPC.faceTex.size > NPC.faceMax) {
    const used = new Set(); for (const n in pp.avs) { const av = pp.avs[n]; if (av.npc && av.face && !av.face.shared) used.add(av.face.key); }
    for (const [k, e] of Array.from(NPC.faceTex)) { if (NPC.faceTex.size <= NPC.faceMax) break; if (used.has(k)) continue; NPC.faceTex.delete(k); e.tex.dispose(); e.mask.dispose(); }
  }
}
/* 遠處的拼裝路人：髮色多幾種（有些人染成棕色、栗色、酒紅；長輩的灰白頭髮由 entities.js 的阿伯、阿嬤設定） */
{ const base = MD0().randLook; if (base) { const f = function () { const L = base.apply(this, arguments); if (Math.random() < 0.2) L.hair = U.pick([0x5a3420, 0x70432a, 0x8a5a2b, 0x5a1e2a, 0x9a7a4a]); if (!L.hat && Math.random() < 0.1) { L.hat = U.pick(['beanie', 'bucket']); L.hatColor = U.pick([0x1c1c1e, 0x2c4f8a, 0x9c8a66, 0x8e1a1a, 0x6b6f75, 0x2e5d3a]); } return L; }; /* 近處真人模型才看得到毛帽、漁夫帽 */ MD0().randLook = f; if (G.ent) G.ent.randLook = f; } }
function MD0() { return G.models || {}; }
})();
