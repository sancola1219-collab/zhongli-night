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
  const sim = (S, i, k) => { if (!S) return 0; const Lp = feat(d[i], d[i + 1], d[i + 2], f);
    if (S.L < 50 && Lp < S.L * 2.2 + 10 && Math.abs(f[0]) < 0.35 && Math.abs(f[1]) < 0.35) return 1; // 深色衣服：暗的皺褶、縫線都算衣服（不然換色後會留一條條黑的）
    const a = (f[0] - S.m[0]) / (S.sd[0] * k + 0.08), b = (f[1] - S.m[1]) / (S.sd[1] * k + 0.08), c = (f[2] - S.m[2]) / (S.sd[2] * k + 0.9); /* 皺褶、縫線：同色系但比較暗或亮的也算 */ return Math.max(0, Math.min(1, 1.8 - Math.sqrt(a * a + b * b + c * c) * 0.6)); };
  const mSkin = new Uint8Array(W * W), mTop = new Uint8Array(W * W), mBot = new Uint8Array(W * W), mShoe = new Uint8Array(W * W);
  for (let j = 0, i = 0; j < W * W; j++, i += 4) {
    const L = lab[j]; if (!L) continue;
    if (L === 6) { mShoe[j] = Math.round(sim(shoe, i, 2.2) * 255); continue; }
    mSkin[j] = Math.round(sk[j] * 255); const rest = 1 - sk[j]; if (rest <= 0) continue;
    let t = sim(top, i, 2.2), b = (L === 4 || L === 5) ? sim(bot, i, 2.2) : 0; // 上衣下襬會蓋到屁股、大腿：跟哪件比較像就算哪件
    if (L >= 4) { if (t > b) b = 0; else t = 0; }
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
function outOf(s, data) { const cv = canvasOf(s.w, s.h); cv.getContext('2d').putImageData(new ImageData(data, s.w, s.h), 0, 0); return texOf(cv); }
/* 頭髮換色：保留明暗（依跟平均亮度的比例），色相換成目標 */
function hairLUT(T, Lref) { const t = new Uint8ClampedArray(768); for (let L = 0; L < 256; L++) { const k = Math.pow((L + 6) / (Lref + 6), 0.78); t[L * 3] = T[0] * k; t[L * 3 + 1] = T[1] * k; t[L * 3 + 2] = T[2] * k; } return t; }
/* 衣服換色：深色衣服的雜訊比較大，明暗壓一點 */
function clothLUT(T, Lref) { const t = new Uint8ClampedArray(768), p = Lref < 50 ? 0.55 : 0.85; for (let L = 0; L < 256; L++) { const k = Math.pow((L + 8) / (Lref + 8), p); t[L * 3] = T[0] * k; t[L * 3 + 1] = T[1] * k; t[L * 3 + 2] = T[2] * k; } return t; }
/* 膚色：每個顏色通道乘上增益（保留嘴唇、陰影的相對深淺） */
function gainLUT(g) { const t = new Uint8ClampedArray(768); for (let v = 0; v < 256; v++) { t[v] = v * g[0]; t[256 + v] = v * g[1]; t[512 + v] = v * g[2]; } return t; }
const colIdx = (sw, W) => { const xs = new Int32Array(W), k = sw / W; for (let x = 0; x < W; x++) xs[x] = Math.floor(x * k); return xs; };
/* 身體：皮膚乘上增益、上衣褲子換色 */
function bodyTex(B, gain, shirt, pants, clean, shoe) {
  if (shoe === undefined) shoe = null;
  if (!gain && shirt === null && pants === null && shoe === null) return B.tex.body;
  const S = bodyStats(B), s = srcPix(B.img.body), a = s.d, d = new Uint8ClampedArray(a), xs = colIdx(S.W, s.w), ky = S.W / s.h;
  const G0 = gain ? gainLUT(gain) : null, C1 = shirt !== null ? clothLUT(rgb(shirt), S.topL) : null, C2 = pants !== null ? clothLUT(rgb(pants), S.botL) : null, C3 = shoe !== null ? clothLUT(rgb(shoe), S.shoeL) : null;
  for (let y = 0, i = 0; y < s.h; y++) { const row = Math.floor(y * ky) * S.W; for (let x = 0; x < s.w; x++, i += 4) {
    const j = row + xs[x], ms = G0 ? S.mSkin[j] : 0, mt = C1 ? S.mTop[j] : 0, mb = C2 ? S.mBot[j] : 0, mf = C3 ? S.mShoe[j] : 0; if (!(ms | mt | mb | mf)) continue;
    let r = a[i], g = a[i + 1], b = a[i + 2];
    if (clean && S.lab[j] === 3 && ms > 128) { const L = LUM(r, g, b); if (L < S.skinL * 0.7 || L > S.skinL * 1.4) { r = S.skin.rgb[0] | 0; g = S.skin.rgb[1] | 0; b = S.skin.rgb[2] | 0; } } // 換臉時胸口的項鍊抹掉（會被新脖子蓋掉一半）
    let R = r, Gg = g, Bb = b;
    if (ms) { const w = ms / 255; R += (G0[r] - R) * w; Gg += (G0[256 + g] - Gg) * w; Bb += (G0[512 + b] - Bb) * w; }
    if (mt) { const w = mt / 255, L = LUM(r, g, b) * 3; R += (C1[L] - R) * w; Gg += (C1[L + 1] - Gg) * w; Bb += (C1[L + 2] - Bb) * w; }
    if (mb) { const w = mb / 255, L = LUM(r, g, b) * 3; R += (C2[L] - R) * w; Gg += (C2[L + 1] - Gg) * w; Bb += (C2[L + 2] - Bb) * w; }
    if (mf) { const w = mf / 255, L = LUM(r, g, b) * 3; R += (C3[L] - R) * w; Gg += (C3[L + 1] - Gg) * w; Bb += (C3[L + 2] - Bb) * w; }
    d[i] = R; d[i + 1] = Gg; d[i + 2] = Bb;
  } }
  return outOf(s, d);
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
    const i = (y * sA.w + x) * 4, j = row + xs[x], pa = HA.prob[j]; out[o + 3] = 255; if (pa === 255) { out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; continue; } // 眼睛、牙齒：原樣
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

/* ---------- 網格：身體 B ＋ 臉 A ＋ 頭髮 C，全部接到 B 的骨架 ---------- */
function xfm(R, B) { // R 的每根骨頭 → (B 同名骨頭的綁定位置) × (R 的綁定反矩陣)；臉部小骨頭都當成頭
  const key = R.name + '>' + B.name; LK.xf = LK.xf || {}; if (LK.xf[key]) return LK.xf[key];
  const M = R.names.map((n, i) => {
    if (R.face[i]) return { j: B.head, m: new THREE.Matrix4().multiplyMatrices(B.bind[B.head], R.rel[i]).multiply(R.inv[i]) }; // 臉部：照站姿時相對於頭的位置，接到 B 的頭
    const j = B.idx[n] !== undefined ? B.idx[n] : B.head; return { j, m: new THREE.Matrix4().multiplyMatrices(B.bind[j], R.inv[i]) };
  });
  return (LK.xf[key] = M);
}
function buildGeo(B, A, C) {
  const of = (S, cls) => { const r = []; for (let t = 0; t < S.cls.length; t++) if (S.cls[t] === cls && (cls !== 0 || S.kind[S.triMat[t]] === 'body')) r.push(t); return r; };
  // [來源, 三角形, 材質（0 身體、1 臉、2 頭部貼圖的頭髮、3 半透明頭髮、4 睫毛、5 B 原本的胸口皮膚）, 貼合到誰的頭, 往內縮]
  // 換臉時：A 的胸口那片不要（會從 B 的衣服裡凸出來），改用 B 原本的胸口（往內縮一點，讓 A 的脖子蓋在上面）
  const aBib = A !== B ? new Set(A.cut) : null, aHead = of(A, 1).filter(t => !aBib || !aBib.has(t));
  const parts = [[B, of(B, 0), 0], [A, aHead, 1], [A, of(A, 2), 1], [C, of(C, 3), 2, A], [C, of(C, 4), 3, A], [A, of(A, 5), 4]];
  if (A !== B) parts.push([B, B.bib, 5, null, 0.08]);
  const lists = parts.map(x => x[1]);
  const nt = lists.reduce((s, l) => s + l.length, 0), N = nt * 3;
  const pos = new Float32Array(N * 3), nrm = new Float32Array(N * 3), uv = new Float32Array(N * 2), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), acc = new THREE.Vector3(), an = new THREE.Vector3(), q = new THREE.Vector3(), qn = new THREE.Vector3();
  const geo = new THREE.BufferGeometry(); let o = 0;
  // B 自己的脖子、胸口表面（B 的網格座標）：A 的脖子根部要貼上去，接縫才不會有縫或凸出衣領
  const bn = B.neckPts || (B.neckPts = (() => { const a = B.mesh.geometry.attributes, P = a.position.array, out = [], seen = new Set(); for (let t = 0; t < B.cls.length; t++) { if (B.cls[t] !== 1) continue; for (let k = 0; k < 3; k++) { const v = t * 3 + k, key = Math.round(P[v * 3] * 4) + ',' + Math.round(P[v * 3 + 1] * 4) + ',' + Math.round(P[v * 3 + 2] * 4); if (seen.has(key)) continue; seen.add(key); out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } } return Float32Array.from(out); })());
  const snap = (x, y, z, o) => { let b1 = 1e18, b2 = 1e18, i1 = 0, i2 = 0; for (let i = 0; i < bn.length; i += 3) { const dx = bn[i] - x, dy = bn[i + 1] - y, dz = bn[i + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < b1) { b2 = b1; i2 = i1; b1 = d; i1 = i; } else if (d < b2) { b2 = d; i2 = i; } } for (let c = 0; c < 3; c++) o[c] = (bn[i1 + c] + bn[i2 + c]) / 2; };
  const sp = [0, 0, 0];
  parts.forEach(([S, tris, mat, fitTo, push]) => {
    if (!tris.length) return;
    const start = o, a = S.mesh.geometry.attributes, P = a.position.array, Nn = a.normal.array, U = a.uv.array, SI = a.skinIndex.array, SW = a.skinWeight.array;
    const R = fitTo || S, M = S === B ? null : xfm(R, B);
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
        const X = M[ri]; q.copy(p).applyMatrix4(X.m); acc.addScaledVector(q, w); qn.copy(n).transformDirection(X.m); an.addScaledVector(qn, w);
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
    if (o > start) geo.addGroup(start, o - start, mat);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- 組一個模型（同樣的組合會重複用） ---------- */
LK.keyOf = rb => [rb.body, rb.face, rb.cut, rb.hair, rb.skin, rb.shirt, rb.pants].join('|') + (rb.shoe != null || rb.hat || rb.glass ? '|' + [rb.shoe, rb.hat, rb.hatC, rb.pom ? 1 : '', rb.glass].join('|') : '');
LK.ready = rb => [rb.body, rb.face, rb.cut].every(n => info(n));
LK.build = function (rb) {
  const key = LK.keyOf(rb); if (LK.cache.has(key)) { const e = LK.cache.get(key); LK.cache.delete(key); LK.cache.set(key, e); return e; } // 最近用過的放到最後
  const B = info(rb.body), A = info(rb.face), C = info(rb.cut); if (!B || !A || !C) return null;
  const t0 = performance.now(), nn = v => (v === undefined ? null : v);
  const hairC = nn(rb.hair), skinC = nn(rb.skin), HA = headStats(A), HB = headStats(B);
  const gain = skinC !== null ? rgb(skinC).map((t, k) => t / HB.skin.rgb[k]) : (A === B ? null : HA.skin.rgb.map((t, k) => t / HB.skin.rgb[k]));
  const made = [], P0 = LK.prof, tk = (k, t) => { const n = performance.now(); P0[k] = Math.round(n - t); return n; }; let tt = tk('stats', t0); const mk = t => { if (t && t.isCanvasTexture) made.push(t); return t; };
  const tBody = mk(bodyTex(B, gain, nn(rb.shirt), nn(rb.pants), false, nn(rb.shoe))); tt = tk('body', tt); const tFace = mk(faceTex(A, C, hairC, skinC)); tt = tk('face', tt);
  const tHairH = C.cls.indexOf(3) >= 0 ? mk(hairTex(C, 'head', hairC)) : tFace, tHairO = C.img.op ? mk(hairTex(C, 'op', hairC)) : null; tt = tk('hair', tt);
  const lam = (map, op) => new THREE.MeshLambertMaterial(op ? { map, alphaTest: 0.45, side: THREE.DoubleSide } : { map });
  const tBib = A !== B ? mk(gainTex(B, gain || [1, 1, 1])) : tFace; // 跟身體的皮膚同一個增益，坦克背心、V 領露出來的地方才不會一塊一塊
  const mats = [lam(tBody), lam(tFace), lam(tHairH), lam(tHairO || tHairH, true), lam(A.tex.op || tFace, true), lam(tBib)];
  tt = tk('bib', tt); const geo = buildGeo(B, A, C); tt = tk('geo', tt);
  const fbx = THREE.SkeletonUtils.clone(B.av.fbx); let sm = null; fbx.traverse(o => { if (o.isSkinnedMesh) sm = o; });
  sm.geometry = geo; sm.material = mats; sm.frustumCulled = false; sm.castShadow = true;
  const acc = (rb.hat || rb.glass) ? LK.accGroup(A, C, { hat: rb.hat, hatC: rb.hatC, pom: rb.pom, glass: rb.glass }) : null; // 帽子、眼鏡：掛在頭骨頭上（複製人物時一起複製）
  if (acc) fbx.getObjectByName('Bip01_Head').add(acc);
  const name = 'LK:' + key, b = B.av;
  const av = { name, fbx, sc: b.sc, flip: b.flip, ref: b.ref, female: b.female, headY: b.headY, rig: b.name, uses: [rb.body, rb.face, rb.cut], made, geo, mats, acc };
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
  return (B.bodyMask = maskTex(d, W, W));
}
function headMask(A) { // 臉（用自己的頭髮時）：頭皮上的頭髮＋眉毛算頭髮，其他算皮膚（眼睛牙齒不動）
  if (A.headMask) return A.headMask;
  const H = headStats(A), W = H.W, Z = zones(), d = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x, o = ((W - 1 - y) * W + x) * 4; if (H.prob[j] === 255) continue;
    const hw = Z[j] === 3 ? H.prob[j] / 250 : Z[j] === 0 ? H.sc[j] / 250 : 0; d[o] = Math.round((1 - hw) * 255); d[o + 3] = Math.round(hw * 255);
  }
  return (A.headMask = maskTex(d, W, W));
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
const gKey = sp => 'LKN:' + sp.body + '|' + sp.face + '|' + sp.cut;
/* 路人的這張臉＋頭髮貼圖（同一組臉＋頭髮共用；自己的頭髮就直接用原本的頭部貼圖） */
function npcFace(A, C) {
  if (A === C) return { tex: A.tex.head, mask: headMask(A), shared: true };
  const k = A.name + '|' + C.name; let e = NPC.faceTex.get(k); if (e) { e.t = G.t || 0; return e; }
  const r = faceTex(A, C, null, null, 2); e = { tex: r.tex, mask: r.mask, t: G.t || 0, key: k }; NPC.faceTex.set(k, e);
  return e;
}
/* people.js 的 PP.pick 會呼叫：回傳模型名稱；還沒組好就排隊、先回 null（暫時維持拼裝人物） */
LK.npcPick = function (h, hint) {
  if (!NPC.on || hint === 'cop' || hint === 'delivery' || hint === 'player') return undefined;
  const sp = LK.npcSpec(h), nm = gKey(sp);
  if (PP().avs[nm]) { NPC.wantT.set(nm, G.t || 0); return (h.av = nm); }
  NPC.ask.set(nm, G.t || 0); // 還在附近、還要這個組合（people.js 每格都會再問）
  if (!NPC.wait.has(nm)) { NPC.wait.add(nm); NPC.queue.push(sp); pump(); }
  return null;
};
let pumpT = 0;
function pump() { if (!pumpT) pumpT = setTimeout(work, 40); }
function work() { // 一次只做一件事（分析一個模型或組一個組合），之後休息一下，畫面才不會卡
  pumpT = 0; if (!NPC.queue.length) return;
  /* 開車經過、早就不在附近的人：10 秒沒人再要就不組了；還在附近的人先組（不照排隊順序，不然要等前面一堆用不到的） */
  const now = G.t || 0, pn = performance.now(), askOf = s => NPC.ask.get(gKey(s)) || 0;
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
  const geo = packGeo(buildGeo(B, A, C)), fc = npcFace(A, C);
  const fbx = THREE.SkeletonUtils.clone(B.av.fbx); let sm = null; fbx.traverse(o => { if (o.isSkinnedMesh) sm = o; });
  sm.geometry = geo; sm.frustumCulled = false; sm.castShadow = true;
  const b = B.av, av = { name: nm, fbx, sc: b.sc, flip: b.flip, ref: b.ref, female: b.female, headY: b.headY, rig: b.name, uses: [sp.body, sp.face, sp.cut], geo, npc: true, face: fc, B, A, C };
  av.npcMats = (h, inst) => npcMats(av, h, inst);
  sm.material = npcMats(av, null);
  PP().avs[nm] = av; PP().pool[nm] = []; NPC.wantT.set(nm, G.t || 0);
}
/* 這個路人的材質（每人一組 uniform，貼圖、遮罩都共用） */
function npcMats(av, h, inst) {
  if (inst) npcAcc(av, h, inst); // 帽子、眼鏡、口罩：每個人不同，掛在這個人物實體的頭骨頭上
  if (h && h.lkMats && h.lkMats.av === av) return h.lkMats.m;
  const sp = h ? LK.npcSpec(h) : null, B = av.B, A = av.A, C = av.C, HA = headStats(A), HB = headStats(B), HC = headStats(C), BS = bodyStats(B);
  const sk = sp ? rgb(sp.skin) : HA.skin.rgb, gB = v3(...sk.map((t, k) => t / HB.skin.rgb[k])), gA = v3(...sk.map((t, k) => t / HA.skin.rgb[k]));
  const hair = sp ? { hair: c01(sp.hair), hairK: v3(HC.hair.L / 255, 0.78, 1) } : {};
  const cl = sp ? { top: c01(sp.shirt), topK: clothK(BS.topL), bot: c01(sp.pants), botK: clothK(BS.botL) } : {};
  if (sp && sp.shoe !== null) { cl.hair = c01(sp.shoe); cl.hairK = clothK(BS.shoeL); } // 鞋子顏色（遮罩的 A）
  const m = [rcMat(B.tex.body, bodyMask(B), Object.assign({ gain: gB }, cl)), rcMat(av.face.tex, av.face.mask, Object.assign({ gain: gA }, hair)), rcMat(C.tex.head, M_HAIR, hair),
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
