'use strict';
/* 真人 NPC：韋辰、三元（照使用者給的兩張照片做的；三元是這個遊戲的作者）。
   - 模型：looks.js 組合的 Rocketbox 真人模型，臉型照照片的五官比例變形（morph），臉部貼圖換成照片投影過去的版本（assets/realnpc/*_face.jpg：
     照五官對齊到臉部 UV、看不到的半邊用對稱補、去掉大範圍明暗和眼鏡框、膚色跟身體一致、髮際線照照片畫），再加上各自的體型、頭髮（hair）、眼鏡、耳機。
   - 固定站在天晟醫院（W.anchors.hospital）急診門口旁邊的騎樓，避開急診入口和老K 地下槍店；白天晚上都在，不會被當成路人收掉。
   - 按 E 可以聊天（各自的台詞）；被打、被撞的反應照一般路人（跑開、倒地），跑開後自己走回原位，死了過一陣子在原位重新出現。 */
(function () {
const W = G.world, E = G.ent; if (!W || !W.ready || !E) return;
const RN = G.realnpc = { on: true, npc: {}, av: {}, home: null, err: null, built: 0, revived: 0, near: 220, far: 300 };
const PP = () => G.people, LK = () => G.looks;
const TAU2 = Math.PI * 2;

/* ---------- 兩個人的設定 ---------- */
const DEF = RN.DEF = {
  weichen: {
    name: '韋辰', seed: 0.4, s: 15.6, trait: 'friendly',
    // 身體：本來就壯的 Male_Adult_01（短袖＋短褲，上衣染黑）再變胖；臉：亞洲臉 Male_Adult_09 照照片變形；頭髮：hair() 的自然捲
    rb: { body: 'Male_Adult_01', face: 'Male_Adult_09', cut: 'Male_Adult_09', hair: 0x231710, skin: 0xc48a68, shirt: 0x232325, pants: null },
    fix: [{ k: 'even', x: 5, y: 201, w: 213, h: 146, flat: 0.6 }, { k: 'even', x: 582, y: 201, w: 213, h: 146, flat: 0.6 }, { k: 'even', x: 18, y: 496, w: 170, h: 166, flat: 0.35 }, { k: 'even', x: 612, y: 496, w: 170, h: 166, flat: 0.35 }, // 腿、手臂
      { k: 'cloth', x: 0, y: 0, w: 244, h: 199, c: 0x34353b }, { k: 'cloth', x: 556, y: 0, w: 244, h: 199, c: 0x34353b }, // 短褲
      { k: 'cap', x: 256, y: 16, w: 290, h: 672, c: 0x232325, max: 48, not: [350, 335, 450, 420] }, { k: 'cap', x: 0, y: 350, w: 248, h: 136, c: 0x232325, max: 48 }, { k: 'cap', x: 552, y: 350, w: 248, h: 136, c: 0x232325, max: 48 }], // 上衣邊邊的白線
    tex: 'assets/realnpc/weichen_face.jpg', fat: 1, cheek: 1.07, face: 'weichen', lid: [0.3, 0.05], hair: { style: 'curl', n: 1150, c0: [0.020, 0.013, 0.009], c1: [0.115, 0.060, 0.033] },
    look: { female: false, top: 'tee', shirt: 0x131313, pants: 0x2b2c30, bottom: 'shorts', hair: 0x231710, hairStyle: 'short', skin: 0xc68642, build: 1.14, scale: 0.99, face: 0, shoes: 'slipper', shoe: 0x222222 },
    lines: ['欸，你也來醫院喔？我陪三元來拿藥啦。', '這頭是自然捲，不是燙的，下雨天會更蓬。', '等一下要去夜市，大腸包小腸配珍奶，誰都不要擋我。', '減肥？有啦，從明天開始。', '三元說要把我做進遊戲，結果你看，我真的站在這邊了。'],
    hi: '嘿～兄弟，吃飽沒？沒吃的話我知道一間很讚的滷肉飯。',
    topics: [
      { text: '聊吃的', lines: [['中壢夜市那攤炸雞排，外皮酥到會唱歌。'], ['半夜餓的時候，超商的關東煮就是救贖。'], ['珍奶我只喝全糖，人生已經夠苦了。'], ['醫院對面那排小吃我都吃過了，下次帶你去。']] },
      { text: '問他跟三元的關係', lines: [['三元喔？我們認識很久了啦。', '他做遊戲做到半夜，我負責吃東西給他靈感。']] },
      { text: '「你很像遊戲裡的人耶」', lines: [['……我本來就在遊戲裡啊？', '等一下，這樣講好像怪怪的。']] },
    ],
    mean: '欸，講話不用這麼衝吧。', ouch: ['哎唷！肉很多還是會痛啦！', '不要打啦，我的珍奶灑了！', '幹嘛啦！'], back: ['……剛剛發生什麼事？', '頭好暈，我先站一下。'],
  },
  sanyuan: {
    name: '三元', seed: 1.3, s: 17.3, trait: 'friendly', author: true,
    // 身體：黑 T（胸口有圖案）＋牛仔褲的 Male_Adult_09，上衣染深灰；臉：Male_Adult_09 照照片變形；hair() 的短刺頭；細框長方形眼鏡；左耳耳夾式耳機
    rb: { body: 'Male_Adult_09', face: 'Male_Adult_09', cut: 'Male_Adult_09', hair: 0x141210, skin: 0xca9472, shirt: 0x505156, pants: 0x26364f },
    fix: [{ k: 'copy', x: 345, y: 425, w: 130, h: 118, sx: 345, sy: 190, fy: 1, f: 14 }, { k: 'copy', x: 425, y: 615, w: 88, h: 58, sx: 290, sy: 615, fx: 1, f: 9 }, // 胸前卡通印花、衣角小字
      { k: 'copy', x: 60, y: 580, w: 58, h: 92, sx: 682, sy: 580, fx: 1, f: 10 }], // 手臂刺青
    tex: 'assets/realnpc/sanyuan_face.jpg', face: 'sanyuan', lid: [0.15, 0.05], glasses: true, earbud: true, hair: { style: 'spike', n: 760, c0: [0.016, 0.014, 0.014], c1: [0.11, 0.098, 0.09] },
    look: { female: false, top: 'tee', shirt: 0x3b3c40, pants: 0x26364f, bottom: 'pants', hair: 0x141210, hairStyle: 'spiky', skin: 0xe6b98a, build: 1, scale: 1.01, face: 0, glasses: 'clear', logo: 0xd8d8d8, shoes: 'sneaker', shoe: 0x222222 },
    lines: ['嗨，我是三元，這個遊戲是我做的。玩得還順嗎？', '你現在看到的中壢，路是照真的地圖拉的喔，天晟醫院就在後面。', '耳機裡在放 lo-fi，寫程式的時候比較專心。', '要找老K 喔？他的店就在附近，我不能說太多，哈。'],
    hi: '嗨！謝謝你來玩。看到 bug 記得跟我說，我會修。',
    topics: [
      { text: '問遊戲的事', lines: [['路上車子會疊在一起那個 bug，我前幾天才修好，熬到三點。'], ['每個路人的臉都是拼起來的：身體、臉、髮型各拿一個人的，再重新上色。'], ['火車、高架橋、服飾店都是一點一點加上去的。你最喜歡哪個？'], ['我最喜歡半夜開車繞中壢，霓虹燈很漂亮。'], ['下一個版本想做什麼？先保密，你多來醫院這邊晃晃就知道了。']] },
      { text: '稱讚他很帥', lines: [['哈哈，被你發現了。', '……好啦，眼鏡加分而已。']] },
      { text: '問韋辰', lines: [['韋辰是我朋友，人超好。', '就是每次約都約在吃的地方，我的減肥計畫都被他毀了。']] },
    ],
    mean: '欸，做遊戲的人也是有脾氣的喔。', ouch: ['欸欸！我是做這個遊戲的人耶！', '打作者？下個版本把你的拳頭改成棉花！', '很痛耶！'], back: ['好險有存檔。', '……重新載入完成。'],
  },
};

/* ---------- 站的位置：急診門口沿著騎樓往老K 店的反方向走十幾公尺 ---------- */
function homes() {
  const h = W.anchors.hospital; if (!h) return null;
  const c = W.curbNear(h.x, h.z, 120, -0.8); if (!c || !c.road) return null;
  let tx = c.dx, tz = c.dz; const bm = G.blackmkt && G.blackmkt.rm; // 往離老K 店遠的那一邊
  if (bm && ((bm.x - h.cx) * tx + (bm.z - h.cz) * tz) > 0) { tx = -tx; tz = -tz; }
  const rx = c.road.x - h.cx, rz = c.road.z - h.cz, rl = Math.hypot(rx, rz) || 1, nx = rx / rl, nz = rz / rl; // 朝馬路的方向
  const out = {};
  for (const id in DEF) {
    const s = DEF[id].s; let p = W.safeCurb(h.cx + tx * s, h.cz + tz * s, 30, -1.6);
    for (let k = 0; k < 6 && W.hitsSolid(p.x, p.z, 0.45); k++) p = { x: p.x + nx * 0.4, z: p.z + nz * 0.4 };
    out[id] = { x: p.x, z: p.z, tx, tz, nx, nz };
  }
  const a = out.weichen, b = out.sanyuan; // 兩個人斜斜地面對面聊天，臉朝向馬路那一側（走過來的人看得到臉）
  for (const [m, o] of [[a, b], [b, a]]) { const dx = o.x - m.x, dz = o.z - m.z, l = Math.hypot(dx, dz) || 1, fx = nx * 0.95 + dx / l * 0.85, fz = nz * 0.95 + dz / l * 0.85; m.yaw = Math.atan2(fx, fz); }
  return out;
}
RN.homes = () => RN.home || (RN.home = homes());

/* ---------- 模型 ---------- */
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
function skinOf(av) { let sm = null; av.fbx.traverse(o => { if (o.isSkinnedMesh) sm = o; }); return sm; }
function boneIdx(sm, name) { return sm.skeleton.bones.findIndex(b => b.name === name); }
function headM(sm) { return new THREE.Matrix4().multiplyMatrices(sm.skeleton.boneInverses[boneIdx(sm, 'Bip01_Head')], sm.bindMatrix); } // 綁定姿勢 → 頭骨頭座標（+x 上、+y 前、+z 左，公分）
/* 臉部貼圖上某一點（1024 像素座標）在頭骨頭座標的位置 */
function uvPos(sm, M, px, py) {
  const g = sm.geometry, P = g.attributes.position.array, UV = g.attributes.uv.array, u = px / 1024, v = 1 - py / 1024;
  for (const gr of g.groups) { if (gr.materialIndex !== 1) continue; for (let t = gr.start / 3; t < (gr.start + gr.count) / 3; t++) {
    const a = t * 3, b = a + 1, c = a + 2, x1 = UV[a * 2], y1 = UV[a * 2 + 1], x2 = UV[b * 2], y2 = UV[b * 2 + 1], x3 = UV[c * 2], y3 = UV[c * 2 + 1], den = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3); if (Math.abs(den) < 1e-12) continue;
    const l1 = ((y2 - y3) * (u - x3) + (x3 - x2) * (v - y3)) / den, l2 = ((y3 - y1) * (u - x3) + (x1 - x3) * (v - y3)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
    if (Math.max(x1, x2, x3) <= 0.335 && Math.max(y1, y2, y3) <= 0.38) continue; // 眼睛、牙齒
    const o = new THREE.Vector3(); for (const [i, l] of [[a, l1], [b, l2], [c, l3]]) o.add(V.fromArray(P, i * 3).multiplyScalar(l)); return o.applyMatrix4(M);
  } }
  return null;
}
/* 頭在某個高度、某個前後位置的半寬（鏡腳、耳機要貼著頭外面） */
function halfW(pts, x, y, side) { let m = 0; for (let i = 0; i < pts.length; i += 3) { if (Math.abs(pts[i] - x) > 1.1 || Math.abs(pts[i + 1] - y) > 1.1 || pts[i + 2] * side <= 0) continue; m = Math.max(m, Math.abs(pts[i + 2])); } return m; }
function headPts(sm, M) { // 頭部網格（臉、頭皮、耳朵）在頭骨頭座標
  const g = sm.geometry, P = g.attributes.position.array, out = [];
  for (const gr of g.groups) { if (gr.materialIndex !== 1) continue; for (let i = gr.start; i < gr.start + gr.count; i += 2) { V.fromArray(P, i * 3).applyMatrix4(M); out.push(V.x, V.y, V.z); } }
  return out;
}
const tubeG = (pts, r, closed, seg) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, !!closed, 'catmullrom', 0.2), seg || (closed ? 72 : 28), r, 6, !!closed);
function mergeGeo(list) { // 只合併 position、normal（＋index）
  const pos = [], nor = [], idx = []; let o = 0;
  for (const g0 of list) { const g = g0.index ? g0 : g0; const p = g.attributes.position.array, n = g.attributes.normal.array; for (const v of p) pos.push(v); for (const v of n) nor.push(v); if (g.index) for (const k of g.index.array) idx.push(k + o); else for (let k = 0; k < p.length / 3; k++) idx.push(k + o); o += p.length / 3; g.dispose(); }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); m.setIndex(idx); return m;
}
/* ---------- 臉型：照片裡的五官比例 ----------
   照片用「旋轉＋等比縮放」對到頭模型上，對不準的地方就是這個人跟模型臉不一樣的地方（下顎多寬、眼睛多細、鼻子多長…），
   換成頭骨頭座標裡的位移、左右對稱，存成高斯 RBF（FM：[x,y,z, 權重x,y,z]，z 不是 0 的另一邊自動鏡像）。lid：上眼皮往下、下眼皮往上（公分）。 */
/* 臉型變形的資料（照片算出來的，見 morph） */
const FM = {"sanyuan":{"s":3.2,"p":[[11.12,7.87,4.89,-0.47,0.5,0],[10.97,8.6,1.87,0.09,0.35,0.23],[11.84,8.7,3.67,-0.88,-0.76,0.28],[10.65,8.86,3.55,0.51,-0.05,-0.13],[13.59,8.92,2.55,0.09,0.12,-0.19],[13.59,8.06,4.68,0.59,0.19,-0.06],[12.6,6.9,6.14,0.2,-0.15,-0.04],[7.26,9.96,2.19,-0.45,-0.3,0.02],[7,10.54,0.93,0.77,0.69,0.32],[4.14,9.77,2.65,-0.13,-0.01,-0.3],[8.31,11.98,0,-0.42,-1.04,0],[6.49,10.78,0,0.2,0.42,0],[5.15,11.26,0,-0.82,-0.7,0],[4.3,11.14,0,0.16,-0.95,0],[3.38,11.13,0,0.13,1.23,0],[7.8,8,6.03,0.12,-0.06,0.06],[5.66,7.54,6.07,0.03,0.05,0.18],[3.77,6.63,6.06,-0.11,-0.02,0.33],[1.95,7.32,5.13,-0.01,0.02,0.2],[0.84,9.73,3.06,-0.1,-0.12,0.65],[0.11,8.73,3.03,-0.24,0.04,-0.23],[6.5,-3,8.5,0,0,0],[11,-2,8.3,0,0,0],[3.5,-3,6.8,0,0,0],[17,2,4,0,0,0],[18,-4,3,0,0,0],[14,7,3,-0.12,-0.05,0.01],[10,-9,5,0,0,0],[-2,-2,5,0,0,0],[-3,3,2.5,0,0,0]]},"weichen":{"s":3.2,"p":[[11.12,7.87,4.89,-1.22,0.1,1.11],[10.97,8.6,1.87,-0.03,0.19,0.43],[11.84,8.7,3.67,-0.5,-0.02,-0.6],[10.65,8.86,3.55,0.74,-0.27,-0.15],[13.59,8.92,2.55,0.22,-0.02,0.04],[13.59,8.06,4.68,0.33,0.05,0.01],[12.6,6.9,6.14,0.38,-0.04,-0.39],[7.26,9.98,2.24,-0.53,0.1,-2.32],[7,10.58,0.95,0.92,-0.27,2.04],[4.14,9.82,2.79,0.25,0.62,-1.8],[8.31,12,0,-0.44,0.32,0],[6.49,10.83,0,-0.69,-0.18,0],[5.15,11.33,0,0.38,0.45,0],[4.3,11.23,0,0.3,0.04,0],[3.38,11.24,0,-0.91,-0.71,0],[9.02,8.2,5.87,0.66,0.03,-0.2],[7.8,8,6.12,-0.14,0.04,-0.03],[6.25,9.53,3.88,-0.08,-0.1,2.73],[4.42,9.28,4.36,-0.37,-0.28,0.44],[2.12,9.48,4.06,0.04,-0.09,0.51],[6.5,-3,8.5,0,0,0],[11,-2,8.3,0,0,0],[3.5,-3,6.8,0,0,0],[17,2,4,0,0,0],[18,-4,3,0,0,0],[14,7,3,-0.08,-0.02,-0.02],[10,-9,5,0,0,0],[-2,-2,5,0,0,0],[-3,3,2.5,0,0,0]]}};
const isEye = (UV, i) => { const t = (i / 3 | 0) * 3; return Math.max(UV[t * 2], UV[t * 2 + 2], UV[t * 2 + 4]) <= 0.335 && Math.max(UV[t * 2 + 1], UV[t * 2 + 3], UV[t * 2 + 5]) <= 0.38; }; // 眼珠、牙齒
function headEach(av, fn) { // 每個跟著頭的頂點：fn(頭骨頭座標, 權重, 第幾個)
  const sm = skinOf(av), g = sm.geometry, P = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = sm.skeleton.bones, hs = new Set(); bones[boneIdx(sm, 'Bip01_Head')].traverse(o => hs.add(bones.indexOf(o)));
  const M = headM(sm), Mi = M.clone().invert(), v = new THREE.Vector3();
  for (let i = 0; i < P.length / 3; i++) { let wf = 0; for (let k = 0; k < 4; k++) if (hs.has(si[i * 4 + k])) wf += sw[i * 4 + k]; if (wf < 0.02) continue; v.fromArray(P, i * 3).applyMatrix4(M); if (fn(v, wf, i) === false) continue; v.applyMatrix4(Mi); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  g.attributes.position.needsUpdate = true;
}
function morph(av, D) {
  if (D.face) {
    const c = []; for (const p of FM[D.face].p) { c.push(p); if (Math.abs(p[2]) > 0.15) c.push([p[0], p[1], -p[2], p[3], p[4], -p[5]]); }
    const k2 = 1 / (FM[D.face].s * FM[D.face].s);
    headEach(av, (v, wf) => { let dx = 0, dy = 0, dz = 0; for (const p of c) { const e = Math.exp(-((v.x - p[0]) ** 2 + (v.y - p[1]) ** 2 + (v.z - p[2]) ** 2) * k2); dx += p[3] * e; dy += p[4] * e; dz += p[5] * e; } v.x += dx * wf; v.y += dy * wf; v.z += dz * wf; });
  }
  if (D.lid) {
    const sm = skinOf(av), M = headM(sm), UV = sm.geometry.attributes.uv.array, up = uvPos(sm, M, 580, 277), lo = uvPos(sm, M, 583, 304); if (!up || !lo) return;
    const w = (v, p) => Math.exp(-(((v.x - p.x) / 0.7) ** 2) - ((Math.abs(v.z) - Math.abs(p.z)) / 1.5) ** 2 - ((v.y - p.y) / 1.6) ** 2);
    headEach(av, (v, wf, i) => { if (isEye(UV, i)) return false; const a = w(v, up) * D.lid[0], b = w(v, lo) * D.lid[1]; v.x += b - a; v.y += (a + b) * 0.35; });
  }
}
/* 三元的眼鏡（照片）：深色細金屬框、有點方的大鏡片，上緣粗、下緣細，內側下角斜切（讓出鼻子）；扁扁的鏡腳沿著頭側掛到耳朵上 */
function glasses(sm, M, pts) {
  const eR = uvPos(sm, M, 444, 289), eL = uvPos(sm, M, 582, 289); if (!eR || !eL) return null;
  const ex = (eR.x + eL.x) / 2, ey = Math.max(eR.y, eL.y) + 2.35, parts = [], lens = [];
  const OUT = [[1.15, 1.0], [1.5, 1.32], [2.6, 1.5], [4.2, 1.62], [5.7, 1.6], [6.5, 1.45], [6.72, 1.0], [6.66, -0.3], [6.4, -1.55], [5.95, -2.05], [4.9, -2.3], [3.6, -2.4], [2.6, -2.25], [1.95, -1.6], [1.45, -0.5], [1.15, 0.5]]; // 一片鏡片的外形 [往外, 往上]
  const bow = z => 0.05 * Math.max(0, Math.abs(z) - 1) ** 1.6, at = (z, x, s, f) => new THREE.Vector3(ex + x, ey - bow(z) + (f || 0) - x * 0.07, s * z);
  for (const s of [1, -1]) {
    const loop = OUT.map(p => at(p[0], p[1], s)); parts.push(tubeG(loop, 0.085, true, 120));
    parts.push(tubeG(OUT.slice(0, 7).map(p => at(p[0], p[1], s)), 0.15, false, 40)); // 上緣比較粗
    const top = ex + 1.2, hw0 = halfW(pts, top, ey - 2.6, s) || 7.4, tp = [at(6.6, 1.2, s)]; parts.push(new THREE.BoxGeometry(0.55, 0.5, 0.3).translate(top, ey - bow(6.8), s * 6.85)); // 鉸鏈
    for (let k = 0; k <= 5; k++) { const yy = ey - 1.3 - k * 1.75, x = top - k * 0.12, hw = Math.max(halfW(pts, x, yy, s), hw0 * 0.97) + 0.22; tp.push(new THREE.Vector3(x, yy, s * Math.max(hw, 6.95))); }
    const eb = uvPos(sm, M, s > 0 ? 790 : 234, 330); if (eb) { tp.push(new THREE.Vector3(eb.x + 0.3, eb.y - 0.6, s * (Math.abs(eb.z) - 0.5))); tp.push(new THREE.Vector3(eb.x - 1.6, eb.y - 1.6, s * (Math.abs(eb.z) - 1))); }
    const tg = tubeG(tp, 0.1, false, 44); parts.push(tg, tubeG(tp.map(p => p.clone().add(new THREE.Vector3(0.12, 0, 0))), 0.1, false, 44), tubeG(tp.map(p => p.clone().add(new THREE.Vector3(-0.12, 0, 0))), 0.1, false, 44)); // 鏡腳：扁的
    const sh = new THREE.Shape(new THREE.CatmullRomCurve3(OUT.map(p => new THREE.Vector3(p[0], p[1], 0)), true, 'catmullrom', 0.2).getPoints(60).map(p => new THREE.Vector2(p.x, p.y)));
    const lg = new THREE.ShapeGeometry(sh, 3), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) { const q = at(lp.getX(i), lp.getY(i), s); lp.setXYZ(i, q.x, q.y, q.z); } lg.computeVertexNormals(); lens.push(lg);
  }
  parts.push(tubeG([at(1.3, 1.1, 1), at(0.7, 1.22, 1, 0.12), at(0, 1.26, 1, 0.18), at(0.7, 1.22, -1, 0.12), at(1.3, 1.1, -1)], 0.14, false, 20)); // 鼻樑
  const g = new THREE.Group();
  const fm = new THREE.Mesh(mergeGeo(parts), new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.4, metalness: 0.3 })); fm.castShadow = true; g.add(fm);
  const lm = new THREE.Mesh(mergeGeo(lens), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide })); lm.renderOrder = 3; g.add(lm);
  return g;
}
/* 三元左耳的耳夾式無線耳機（照片）：灰色金屬耳塞在耳甲裡，一條彎彎的夾片從耳朵外面往後繞過耳廓邊緣，夾住耳朵 */
function earbud(sm, M) {
  const c = uvPos(sm, M, 765, 369); if (!c) return null;
  const g = new THREE.Group(), mm = new THREE.MeshStandardMaterial({ color: 0x85888d, roughness: 0.32, metalness: 0.65 }), md = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.5, metalness: 0.2 });
  const at = (dx, dy, dz) => new THREE.Vector3(c.x + dx, c.y + dy, c.z + dz);
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), mm); bud.scale.set(0.95, 1.15, 0.85); bud.position.copy(at(0.5, 0.25, 0.2)); g.add(bud);
  for (const q of [[0.75, 0.2, 0.7], [0.25, 0.0, 0.72]]) { const hole = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), md); hole.position.copy(at(...q)); g.add(hole); }
  const arc = new THREE.CatmullRomCurve3([at(0.5, 0.3, 0.3), at(0.5, -0.4, 1.0), at(0.35, -1.1, 1.75), at(0.15, -1.8, 2.0), at(0.0, -2.25, 1.55), at(-0.05, -2.2, 0.95), at(-0.05, -1.85, 0.6)], false, 'catmullrom', 0.5);
  const tg = new THREE.TubeGeometry(arc, 36, 0.3, 8, false), p = tg.attributes.position, q = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 9) / 36, k = t < 0.5 ? 1.15 - t * 0.7 : 0.8 + Math.max(0, t - 0.8) * 2, o = arc.getPointAt(Math.min(1, t)); q.fromBufferAttribute(p, i).sub(o).multiplyScalar(k).add(o); p.setXYZ(i, q.x, q.y, q.z); }
  tg.computeVertexNormals(); g.add(new THREE.Mesh(tg, mm));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), mm); cap.position.copy(at(-0.05, -1.85, 0.6)); g.add(cap);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
/* ---------- 頭髮 ----------
   頭皮上（臉部貼圖畫了頭髮的那一塊，HL：貼圖上右半邊的髮際線 [離中線, 高]）先長一層蓬起來的底，上面再插滿髮絲：
   spike＝三元的短刺頭（頭頂、前面一撮撮尖尖往上翹，兩側和後腦推短）；curl＝韋辰的自然捲（一綹綹螺旋，頭頂蓬、兩側短）。 */
const HL = {
  sanyuan: [[0, 150], [48, 150], [75, 156], [118, 187], [148, 238], [168, 300], [180, 345], [186, 390], [203, 386], [210, 340], [226, 303], [253, 292], [284, 299], [302, 330], [316, 385], [340, 430], [390, 455], [512, 466]],
  weichen: [[0, 198], [24, 200], [75, 206], [118, 219], [139, 241], [157, 288], [168, 318], [171, 362], [190, 358], [204, 330], [226, 303], [253, 292], [284, 299], [302, 330], [316, 385], [340, 430], [390, 455], [512, 466]],
};
function hairAt(id, u, v) { // 貼圖上的點在不在頭髮裡：回傳離髮際線的距離（像素，正＝在頭髮裡面）
  const d = Math.abs(u - 512), L = HL[id]; let ins = false, m = 1e9; const n = L.length, pg = L.concat([[512, -200], [0, -200]]);
  for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { const a = pg[i], b = pg[j]; if ((a[1] > v) !== (b[1] > v) && d < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins; if (i > 0 && i < n) { const ex = b[0] - a[0], ey = b[1] - a[1], t = Math.max(0, Math.min(1, ((d - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey))); m = Math.min(m, Math.hypot(d - a[0] - ex * t, v - a[1] - ey * t)); } }
  return ins ? m : -m;
}
RN.hairAt = hairAt;
function hair(sm, M, id, o) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rj = s => (rnd() - 0.5) * s, sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const g = sm.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, UV = g.attributes.uv.array, NM = new THREE.Matrix3().getNormalMatrix(M), tri = []; let area = 0;
  for (const gr of g.groups) { if (gr.materialIndex !== 1) continue; for (let i = gr.start; i < gr.start + gr.count; i += 3) {
    if (isEye(UV, i)) continue; const cu = (UV[i * 2] + UV[i * 2 + 2] + UV[i * 2 + 4]) / 3 * 1024, cv = (1 - (UV[i * 2 + 1] + UV[i * 2 + 3] + UV[i * 2 + 5]) / 3) * 1024; if (cv > 520 || hairAt(id, cu, cv) < -25) continue;
    const t = { p: [], n: [], h: [], w: [], uv: [] }; for (let k = 0; k < 3; k++) { const j = i + k, u = UV[j * 2] * 1024, v = (1 - UV[j * 2 + 1]) * 1024; t.p.push(new THREE.Vector3().fromArray(P, j * 3).applyMatrix4(M)); t.n.push(new THREE.Vector3().fromArray(N, j * 3).applyMatrix3(NM).normalize()); t.uv.push([u, v]); t.h.push(hairAt(id, u, v)); }
    t.a = new THREE.Vector3().subVectors(t.p[1], t.p[0]).cross(new THREE.Vector3().subVectors(t.p[2], t.p[0])).length() / 2; area += t.a; t.s = area; tri.push(t);
  } }
  if (!tri.length) return null;
  const pos = [], nor = [], col = [], idx = [], push = (p, n, c) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c[0], c[1], c[2]); return pos.length / 3 - 1; };
  const mix = (a, b, t) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t), dir = new THREE.Vector3(), UP = new THREE.Vector3(1, 0, 0), FW = new THREE.Vector3(0, 1, 0);
  const pick = () => { const s = rnd() * area; let a = 0, b = tri.length - 1; while (a < b) { const m = (a + b) >> 1; if (tri[m].s < s) a = m + 1; else b = m; } const t = tri[a]; let x = rnd(), y = rnd(); if (x + y > 1) { x = 1 - x; y = 1 - y; } const z = 1 - x - y, p = t.p[0].clone().multiplyScalar(z).addScaledVector(t.p[1], x).addScaledVector(t.p[2], y), n = t.n[0].clone().multiplyScalar(z).addScaledVector(t.n[1], x).addScaledVector(t.n[2], y).normalize(); const u = t.uv[0][0] * z + t.uv[1][0] * x + t.uv[2][0] * y, v = t.uv[0][1] * z + t.uv[1][1] * x + t.uv[2][1] * y; return { p, n, h: hairAt(id, u, v) }; };
  /* 一根髮絲：沿著幾個點的扁帶子（根粗尖細），法線大致朝頭皮外（整片頭髮的光影才柔） */
  const ribbon = (pts, w, n, c0, c1, flat) => { let o0 = -1; const L = pts.length; for (let i = 0; i < L; i++) { const t = i / (L - 1), d = dir.subVectors(pts[Math.min(L - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(), sd = new THREE.Vector3().crossVectors(d, flat || n).normalize(), ww = w * (1 - t * t) * 0.5, c = mix(c0, c1, t); const nn = n.clone().addScaledVector(d, 0.35).normalize(); if (i === L - 1) { const a = push(pts[i], nn, c); idx.push(o0, o0 + 1, a); } else { const a = push(pts[i].clone().addScaledVector(sd, ww), nn, c); push(pts[i].clone().addScaledVector(sd, -ww), nn, c); if (o0 >= 0) idx.push(o0, o0 + 1, a + 1, o0, a + 1, a); o0 = a; } } };
  /* 底：把頭皮往外推一層，中間厚、髮際線貼著頭皮 */
  const thick = o.style === 'curl' ? p => 0.15 + 2.5 * sst(12.5, 18, p.x + Math.max(0, p.y) * 0.25) + 0.5 * sst(9, 14, p.x) : p => 0.08 + 1.0 * sst(15, 19.5, p.x + Math.max(0, p.y) * 0.2);
  for (const t of tri) { if (Math.max(...t.h) < 2 || Math.min(...t.h) < -14) continue; const v = t.p.map((p, k) => { const th = thick(p) * sst(0, o.style === 'curl' ? 34 : 26, t.h[k]) - (t.h[k] <= 0 ? 0.25 : 0), sh = 0.75 + 0.25 * Math.sin(p.x * 3.1 + p.z * 2.3) * Math.sin(p.y * 2.7); return push(p.clone().addScaledVector(t.n[k], th), t.n[k], o.c0.map(c => c * sh)); }); idx.push(v[0], v[1], v[2]); }
  if (o.style === 'spike') {
    for (let k = 0; k < o.n; k++) { // 一撮：幾根細刺往同一個尖聚
      const s = pick(); if (s.h < 3) continue; const top = sst(14.6, 17.2, s.p.x + Math.max(0, s.p.y) * 0.22), fr = sst(1, 6, s.p.y), bk = sst(2, 8, -s.p.y), edge = sst(0, 24, s.h);
      if (top < 0.1) { if (k % 2) continue; const d = new THREE.Vector3(-0.5, -0.45, 0).addScaledVector(s.n, 0.55).add(new THREE.Vector3(rj(0.4), rj(0.4), rj(0.4))).normalize(), L = 0.35 + rnd() * 0.4; ribbon([s.p.clone().addScaledVector(s.n, -0.05), s.p.clone().addScaledVector(d, L)], 0.16, s.n, o.c0, mix(o.c0, o.c1, 0.5)); continue; }
      const d = s.n.clone().multiplyScalar(0.85).addScaledVector(UP, 0.55 * top).addScaledVector(FW, 0.42 * fr - 0.15 * bk).add(new THREE.Vector3(rj(0.5), rj(0.55), rj(0.55))).normalize();
      const L = (1.0 + rnd() * 1.2) + top * (1.0 + rnd() * 1.5) * (1 - bk * 0.45) * (0.6 + 0.4 * edge), tip = s.p.clone().addScaledVector(s.n, thick(s.p) * edge).addScaledVector(d, L), tone = rnd(), m = 8 + Math.floor(rnd() * 5);
      const a1 = new THREE.Vector3().crossVectors(d, Math.abs(d.x) < 0.9 ? UP : FW).normalize(), a2 = new THREE.Vector3().crossVectors(d, a1);
      for (let q = 0; q < m; q++) { const an = rnd() * TAU2, r = 0.25 + rnd() * 0.55, b = s.p.clone().addScaledVector(a1, Math.cos(an) * r).addScaledVector(a2, Math.sin(an) * r).addScaledVector(s.n, thick(s.p) * edge * 0.7), e = tip.clone().add(new THREE.Vector3(rj(0.55), rj(0.55), rj(0.55))).addScaledVector(d, -rnd() * L * 0.35), md = b.clone().lerp(e, 0.5).addScaledVector(a1, Math.cos(an) * 0.12).addScaledVector(d, 0.1); ribbon([b, md, e], 0.15 + rnd() * 0.1, s.n, o.c0, mix(o.c0, o.c1, 0.2 + 0.8 * tone * rnd()), rnd() < 0.5 ? a1 : a2); }
    }
  } else {
    for (let k = 0; k < o.n; k++) { // 一綹捲髮：幾根髮絲並排，一起彎成勾勾、圈圈（大波浪），頭頂長、兩側短
      let s = pick(); if (k < o.n * 0.26) for (let q = 0; q < 25 && !(s.h > 1 && s.h < 46 && s.p.y > 0.5); q++) s = pick(); /* 額頭那一圈多插一些，不然正面看得到底下平平的那層 */ if (s.h < 1) continue; const top = sst(11.5, 16.5, s.p.x + Math.max(0, s.p.y) * 0.3), fr = sst(2, 7, s.p.y), edge = sst(0, 30, s.h); if (top < 0.25 && k % 3 === 0) continue;
      const hang = fr * (1 - sst(16, 44, s.h)), d = s.n.clone().multiplyScalar(0.9).add(new THREE.Vector3(0.3 * top - 0.3 * (1 - top) - 0.45 * hang, 0.35 * fr * top - 0.3 * (1 - top) + 0.35 * hang, 0)).add(new THREE.Vector3(rj(0.8), rj(0.8), rj(0.8))).normalize(); // hang：額頭邊緣的捲髮往前、往下垂一點，髮際線才不會一直線
      const ax0 = new THREE.Vector3(rj(1), rj(1), rj(1)), axis = ax0.addScaledVector(d, -ax0.dot(d)).normalize().addScaledVector(d, rj(0.5)).normalize(); // 彎曲的軸
      const L = 0.7 + rnd() * 0.6 + top * (2.0 + rnd() * 1.9) * (1 - 0.35 * hang), rot = (0.8 + top * (1.6 + rnd() * 2.2)), n0 = 3 + Math.round(top * 4), step = L / n0, tone = rnd() * (0.35 + 0.65 * top), m = top > 0.4 ? 5 : 3;
      const b = s.p.clone().addScaledVector(s.n, thick(s.p) * edge * (0.6 + 0.45 * rnd())), a1 = new THREE.Vector3().crossVectors(d, axis).normalize(), QX = new THREE.Quaternion(), path = [b.clone()], dd = d.clone();
      for (let q = 0; q < n0; q++) { const t = (q + 1) / n0; QX.setFromAxisAngle(axis, rot / n0 * (0.35 + 1.3 * t)); dd.applyQuaternion(QX); dd.x -= 0.05 * top; dd.normalize(); path.push(path[q].clone().addScaledVector(dd, step)); }
      for (let q = 0; q < m; q++) { const oa = new THREE.Vector3(rj(0.5), rj(0.5), rj(0.5)), ob = new THREE.Vector3(rj(0.45), rj(0.45), rj(0.45)), pts = path.map((p, i) => p.clone().addScaledVector(oa, 1 - i / n0 * 0.4).addScaledVector(ob, i / n0)); const tn = Math.min(1, Math.max(0, tone + rj(0.35))); ribbon(pts, 0.2 + rnd() * 0.16, s.n, mix(o.c0, o.c1, tn * 0.3), mix(o.c0, o.c1, 0.2 + 0.8 * tn), q % 2 ? s.n : a1); }
    }
  }
  const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G2.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); { const n1 = idx.length; for (let i = 0; i < n1; i += 3) idx.push(idx[i], idx[i + 2], idx[i + 1]); } G2.setIndex(idx); // 正反面各一份、法線一樣朝外（DoubleSide 會把背面的法線翻過去，一半的髮絲變黑）
  const m = new THREE.Mesh(G2, new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; m.userData.rnHair = idx.length / 3; return m;
}
/* 韋辰：身體變胖（肚子往前凸、腰、胸、背、上臂、大腿都粗一圈）、臉頰下巴寬一點 */
function fatten(av, D) {
  const sm = skinOf(av), g = sm.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = sm.skeleton.bones;
  const A = { Bip01_Pelvis: 2.2, Bip01_Spine: 4.2, Bip01_Spine1: 5.6, Bip01_Spine2: 3.6, Bip01_Neck: 1.2, Bip01_L_Clavicle: 0.8, Bip01_R_Clavicle: 0.8, Bip01_L_UpperArm: 1.4, Bip01_R_UpperArm: 1.4, Bip01_L_Forearm: 0.5, Bip01_R_Forearm: 0.5, Bip01_L_Thigh: 2.0, Bip01_R_Thigh: 2.0, Bip01_L_Calf: 0.6, Bip01_R_Calf: 0.6 };
  const amt = bones.map(b => (A[b.name] || 0) * (D.fat || 0)), bp = n => { const i = boneIdx(sm, n); V.setFromMatrixPosition(new THREE.Matrix4().copy(sm.skeleton.boneInverses[i]).invert()).applyMatrix4(new THREE.Matrix4().copy(sm.bindMatrix).invert()); return V.clone(); };
  const pel = bp('Bip01_Pelvis'), sp2 = bp('Bip01_Spine2'), hd = bp('Bip01_Head'), th = bp('Bip01_L_Thigh'), toe = bp('Bip01_L_Toe0'), foot = bp('Bip01_L_Foot');
  /* 綁定空間的軸：哪一軸往上、哪一軸往前（Rocketbox 是 z 上、-y 前，但用骨頭算比較保險） */
  const ax = v => { const c = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)]; return c.indexOf(Math.max(...c)); };
  const U = ax(V.copy(hd).sub(pel)), Sd = ax(V.copy(th).sub(pel)) === U ? (U + 1) % 3 : ax(V.copy(th).sub(pel)), F = 3 - U - Sd, fwd = Math.sign(toe.getComponent(F) - foot.getComponent(F)) || 1;
  const pU = pel.getComponent(U), sU = sp2.getComponent(U), yB = pU + (sU - pU) * 0.42, hB = (sU - pU) * 0.42; // 肚子最凸的高度
  const head = boneIdx(sm, 'Bip01_Head'), fset = new Set(); bones[head].traverse(o => fset.add(bones.indexOf(o)));
  const Mh = headM(sm), Mi = Mh.clone().invert(), cnt = P.length / 3;
  for (let i = 0; i < cnt; i++) {
    let a = 0, wf = 0; for (let k = 0; k < 4; k++) { const b = si[i * 4 + k], w = sw[i * 4 + k]; a += amt[b] * w; if (fset.has(b)) wf += w; }
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], y = P[i * 3 + U], nS = N[i * 3 + Sd], nF = N[i * 3 + F];
    if (wf > 0.5) { // 頭：臉頰、下巴往兩側、往前一點
      V.fromArray(P, i * 3).applyMatrix4(Mh);
      if (D.cheek && V.x < 9.5 && V.y > -4) { const k = Math.min(1, (9.5 - V.x) / 7) * Math.min(1, (V.y + 4) / 6); V.z *= 1 + (D.cheek - 1) * k; V.y += (D.cheek - 1) * 6 * k * Math.max(0, 1 - Math.abs(V.z) / 6) * 0.3; if (V.x < 3) V.x -= (D.cheek - 1) * 6 * k * 0.4; }
      V2.copy(V).applyMatrix4(Mi); P[i * 3] = V2.x; P[i * 3 + 1] = V2.y; P[i * 3 + 2] = V2.z; continue;
    }
    if (a <= 0) continue;
    const side = Math.abs(nS), front = Math.max(0, nF * fwd), torso = y > pU - hB * 0.6 && y < sU + 4;
    let d = a * (torso ? 1 - 0.45 * side : 1);
    if (torso) d += (D.fat || 0) * 7.5 * Math.pow(front, 1.4) * Math.exp(-Math.pow((y - yB) / (hB * 1.05), 2)); // 肚子
    const k = [1, 1, 1]; k[U] = 0.4; P[i * 3] += nx * d * k[0]; P[i * 3 + 1] += ny * d * k[1]; P[i * 3 + 2] += nz * d * k[2];
  }
  g.attributes.position.needsUpdate = true; g.computeBoundingSphere();
}
function loadTex(url) { return new Promise(res => { new THREE.TextureLoader().load(url + '?v=1', t => { t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; res(t); }, undefined, () => res(null)); }); }
/* 身體貼圖修一修：原本模型的衣服印花、手臂刺青、腿上的深色斑塊照片裡沒有，拿掉。座標是 800×800 的比例。
   copy：把 (sx,sy) 那一塊（fx/fy 左右、上下翻）羽化蓋到 (x,y,w,h)；even：皮膚上比平均暗很多的地方補成平均膚色；cloth：整塊布照明暗重新上色；cap：太亮的邊染成布的顏色 */
function fixBody(av, ops) {
  const t0 = av.mats[0].map, im = t0 && t0.image; if (!im || !im.width) return;
  const W0 = im.width, H0 = im.height, kx = W0 / 800, ky = H0 / 800, c = document.createElement('canvas'); c.width = W0; c.height = H0; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const lum = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  for (const o of ops) {
    const x0 = Math.round(o.x * kx), y0 = Math.round(o.y * ky), w = Math.round(o.w * kx), h = Math.round(o.h * ky), D0 = g.getImageData(x0, y0, w, h), d = D0.data, col = o.c === undefined ? null : [o.c >> 16 & 255, o.c >> 8 & 255, o.c & 255];
    if (o.k === 'copy') {
      const s = g.getImageData(Math.round(o.sx * kx), Math.round(o.sy * ky), w, h).data, F = Math.round((o.f || 10) * kx);
      let ms = [0, 0, 0], md = [0, 0, 0], nb = 0; // 邊緣一圈的平均色差補上去，接縫看不出來
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y), si = ((o.fy ? h - 1 - y : y) * w + (o.fx ? w - 1 - x : x)) * 4; if (e < F) { nb++; for (let q = 0; q < 3; q++) { ms[q] += s[si + q]; md[q] += d[(y * w + x) * 4 + q]; } } }
      const df = ms.map((v, q) => (md[q] - v) / Math.max(1, nb));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y), si = ((o.fy ? h - 1 - y : y) * w + (o.fx ? w - 1 - x : x)) * 4, i = (y * w + x) * 4, a = U.clamp(e / F, 0, 1); for (let q = 0; q < 3; q++) d[i + q] = U.lerp(d[i + q], U.clamp(s[si + q] + df[q], 0, 255), a); }
    } else if (o.k === 'even') { // 皮膚：先量中位亮度的平均色，暗斑換成旁邊的膚色
      const hs = []; for (let i = 0; i < d.length; i += 64) hs.push(lum(d, i)); hs.sort((a, b) => a - b); const med = hs[Math.floor(hs.length * 0.6)], m = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 16) { const l = lum(d, i); if (Math.abs(l - med) < med * 0.12) { n++; for (let q = 0; q < 3; q++) m[q] += d[i + q]; } } for (let q = 0; q < 3; q++) m[q] /= Math.max(1, n);
      const A = new Float32Array(w * h), T = new Float32Array(w * h), R = Math.max(2, Math.round(5 * kx)); for (let i = 0; i < w * h; i++) { const l = lum(d, i * 4), cr = d[i * 4] - d[i * 4 + 2], cm = m[0] - m[2]; A[i] = Math.max(U.clamp((0.94 - l / med) / 0.14, 0, 1), U.clamp((0.72 - cr / Math.max(1, cm)) / 0.2, 0, 1)); }
      const blur = (src, dst, sx, sy, lx, ly) => { for (let j = 0; j < ly; j++) { let s = 0; for (let k = -R; k <= R; k++) s += src[j * sy + U.clamp(k, 0, lx - 1) * sx]; for (let i = 0; i < lx; i++) { dst[j * sy + i * sx] = s / (2 * R + 1); s += src[j * sy + Math.min(lx - 1, i + R + 1) * sx] - src[j * sy + Math.max(0, i - R) * sx]; } } };
      blur(A, T, 1, w, w, h); const B = new Float32Array(w * h); blur(T, B, w, 1, h, w);
      for (let i = 0; i < w * h; i++) { const y = Math.floor(i / w), x = i % w, e = Math.min(y, h - 1 - y, x, w - 1 - x) / (4 * kx), a = U.clamp(Math.max(A[i], B[i] * 2.2, o.flat || 0), 0, 1) * U.clamp(e, 0, 1); if (a > 0) { const j = U.rand(-4, 4); for (let q = 0; q < 3; q++) d[i * 4 + q] = U.clamp(U.lerp(d[i * 4 + q], m[q] + j, a), 0, 255); } }
    } else if (o.k === 'cloth') {
      let s = 0; for (let i = 0; i < d.length; i += 4) s += lum(d, i); s /= d.length / 4; for (let i = 0; i < d.length; i += 4) { const l = U.clamp(1 + (lum(d, i) / s - 1) * (o.v || 0.7), 0.45, 1.5); for (let q = 0; q < 3; q++) d[i + q] = Math.min(255, col[q] * l); }
    } else if (o.k === 'cap') { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = (x0 + x) / kx, Y = (y0 + y) / ky; if (o.not && X > o.not[0] && X < o.not[2] && Y > o.not[1] && Y < o.not[3]) continue; const i = (y * w + x) * 4; const l = lum(d, i); if (l > (o.max || 60) || o.all) for (let q = 0; q < 3; q++) d[i + q] = col[q]; } }
    g.putImageData(D0, x0, y0);
  }
  const t = new THREE.CanvasTexture(c); t.encoding = t0.encoding; t.flipY = t0.flipY; t.wrapS = t0.wrapS; t.wrapT = t0.wrapT; t.anisotropy = t0.anisotropy || 4; t.generateMipmaps = t0.generateMipmaps; t.minFilter = t0.minFilter; t.needsUpdate = true;
  for (const m of av.mats) if (m.map === t0) { m.map = t; m.needsUpdate = true; } av.made.push(t);
}
/* 組一個人：looks.js 組好之後收歸自己（不放在 LK 的快取裡，免得玩家換衣服時被擠掉）。分好幾步，一步一格，走近醫院時才不會頓一大下 */
function* steps(id, faceTex) {
  const D = DEF[id], L = LK(), pp = PP(); if (!L || !pp || !pp.ready || !L.ready(D.rb)) return null;
  const key = L.keyOf(D.rb), old = L.cache.get(key), m0 = L.max; if (old) L.cache.delete(key);
  let av; L.max = L.cache.size + 1; try { av = L.build(D.rb); } finally { L.max = m0; }
  L.cache.delete(key); if (old) L.cache.set(key, old); if (!av) return null;
  if (pp.avs[av.name] === av) { delete pp.avs[av.name]; delete pp.pool[av.name]; }
  av.name = 'RN:' + id; av.real = id; av.baseFace = av.mats[1].map;
  yield;
  if (D.fat || D.cheek) fatten(av, D); if (!RN.noMorph) morph(av, D); av.geo.groups = av.geo.groups.filter(g => g.materialIndex !== 2 && g.materialIndex !== 3); // 模型原本的頭髮不要，用 hair() 長出來的
  const sm = skinOf(av), M = headM(sm), pts = headPts(sm, M), acc = new THREE.Group(); acc.userData.lkAcc = true;
  if (D.fix) fixBody(av, D.fix);
  yield;
  if (D.glasses) { const gl = glasses(sm, M, pts); if (gl) acc.add(gl); }
  if (D.earbud) { const eb = earbud(sm, M); if (eb) acc.add(eb); }
  yield;
  if (D.hair) { const hr = hair(sm, M, D.face, G.touch && G.touch.on ? Object.assign({}, D.hair, { n: Math.round(D.hair.n * 0.5) }) : D.hair); if (hr) acc.add(hr); } // 手機：髮絲少一半
  if (acc.children.length) { av.fbx.getObjectByName('Bip01_Head').add(acc); av.rnAcc = acc; }
  if (faceTex) { av.mats[1].map = faceTex; av.mats[1].needsUpdate = true; av.made.push(faceTex); }
  const prev = RN.av[id] || pp.avs[av.name]; pp.avs[av.name] = av; pp.pool[av.name] = []; RN.av[id] = av; RN.built++;
  if (prev && prev !== av) { for (const n of Object.values(RN.npc)) if (n && n.h && n.h.avFix === prev.name && n.h.sk) pp.release(n.h); dropAv(prev); }
  return av;
}
RN.build = function (id, faceTex) { const it = steps(id, faceTex); let r = it.next(); while (!r.done) r = it.next(); const av = r.value || null; if (av && !faceTex) loadTex(DEF[id].tex).then(t => { if (t && RN.av[id] === av) { av.mats[1].map = t; av.mats[1].needsUpdate = true; av.made.push(t); } }); return av; }; // 一次組完（測試用）；臉部貼圖載好再補上
function dropAv(av) { av.geo.dispose(); for (const m of av.mats) m.dispose(); for (const t of av.made) t.dispose(); if (av.rnAcc) av.rnAcc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
const want = {}; // 背景組模型：donor 下載、分析好、臉部貼圖下載好才組
let job = null;
function buildTick(dt) {
  if (job) { try { if (job.it.next().done) { want[job.id] = RN.av[job.id] ? 'done' : null; job = null; } } catch (e) { RN.err = String(e && e.stack || e); console.warn('realnpc', e); want[job.id] = 'err'; job = null; } return; }
  RN.bt = (RN.bt || 0) - dt; if (RN.bt > 0) return; RN.bt = 0.5;
  for (const id in DEF) {
    if (RN.av[id] || want[id]) continue;
    const L = LK(), pp = PP(); if (!L || !pp || !pp.ready || !L.ready(DEF[id].rb)) { if (L && L.warm) L.warm(); continue; }
    want[id] = 'busy'; loadTex(DEF[id].tex).then(t => { const q = () => { if (job) return setTimeout(q, 200); job = { id, it: steps(id, t) }; }; q(); });
    return; // 一次組一個
  }
}

/* ---------- 出現、站好、走回原位、復活 ---------- */
const PS = {}; for (const id in DEF) { const D = DEF[id]; PS[id] = { id: 'real', real: id, names: [D.name], lines: D.lines, nice: D.hi, mean: D.mean, react: 'flee' }; }
function spawn(id, hm) {
  const D = DEF[id], look = Object.assign(E.randLook(), D.look, { carry: null, bag: null, hat: null, mask: false, watch: false });
  const n = E.spawnNPC({ type: 'civ', persona: PS[id], name: D.name, look, x: hm.x, z: hm.z, yaw: hm.yaw, homeYaw: hm.yaw, state: 'idle', keep: true, umb: false, trait: D.trait, real: id, noDrop: true, speed: 1.3 });
  n.h.avFix = 'RN:' + id; n.h.seed = D.seed; n.y = W.groundY(n.x, n.z); n.hpSeen = n.hp; RN.npc[id] = n;
  return n;
}
const CALM = { walk: 1, return: 1, idle: 1, react: 1, follow: 1 };
function goHome(n, hm, dt) { // 跑開、被嚇走之後：遠的用尋路走回來，最後幾公尺跟著一個放在原位的「假領隊」走到剛好的位置，站好轉回原本的方向
  const d = Math.hypot(n.x - hm.x, n.z - hm.z);
  if (n.state === 'follow' && n.leader && n.leader.rnFake) { if (d < 0.16 || n.leader.t > 8) { n.leader = null; n.state = 'idle'; n.pw = null; } else n.leader.t += dt; return; }
  if (d > 2.2) { if (n.state !== 'return' || !n.rt || n.rt.x !== hm.x) { n.state = 'return'; n.rt = { x: hm.x, z: hm.z }; n.pw = null; } n.rtT = 0; return; }
  if (d < 0.16) { n.state = 'idle'; n.pw = null; n.rt = null; return; }
  const fx = Math.sin(hm.yaw), fz = Math.cos(hm.yaw), sd = 1, bk = 0.75, lat = 0.35; // follow 的第 2 個位置：L - 右側×lat×sd - 前方×bk
  n.leader = { rnFake: true, x: hm.x + fz * sd * lat + fx * bk, z: hm.z - fx * sd * lat + fz * bk, yaw: hm.yaw, state: 'walk', speed: 0.9, hp: 1, pause: 0, sideS: -1, t: 0 };
  n.slot = 2; n.state = 'follow'; n.rt = null; n.pw = null;
}
RN.tick = function (dt) {
  if (!RN.on) { for (const id in RN.npc) { const n = RN.npc[id]; if (n && !n.removed) E.removeNPC(n); RN.npc[id] = null; } return; }
  const hs = RN.homes(); if (!hs) return; const p = G.player;
  if ((!RN.av.weichen || !RN.av.sanyuan) && Math.hypot(p.x - hs.weichen.x, p.z - hs.weichen.z) < 450) buildTick(dt); // 靠近醫院才組模型
  for (const id in DEF) {
    const hm = hs[id], dP = Math.hypot(p.x - hm.x, p.z - hm.z); let n = RN.npc[id];
    if (n && (n.removed || G.npcs.indexOf(n) < 0)) n = RN.npc[id] = null;
    if (!n) { if (dP < RN.near && (dP > 30 || !RN.seen || RN.seen[id] === undefined || G.t - RN.seen[id] > 6)) { n = spawn(id, hm); (RN.seen || (RN.seen = {}))[id] = G.t; } continue; }
    if (dP > RN.far && Math.hypot(n.x - hm.x, n.z - hm.z) < 60) { E.removeNPC(n); RN.npc[id] = null; continue; } // 走遠了：收掉（回來時在原位重新出現）
    if (n.hp <= 0) { // 死了：屍體留一陣子，之後（玩家沒在看、或過很久）在原位重新出現
      const cp = G.camera.position, f = G.camera.getWorldDirection(V2), vx = hm.x - cp.x, vz = hm.z - cp.z, vis = dP < 45 && (vx * f.x + vz * f.z) > 0.5 * Math.hypot(vx, vz) * Math.hypot(f.x, f.z);
      if ((n.deadT > 20 && !vis) || n.deadT > 55) { E.removeNPC(n); const m = spawn(id, hm); m.revT = G.t; RN.revived++; if (dP < 40) E.say(m, U.pick(DEF[id].back), 3); }
      continue;
    }
    if (n.hp < n.hpSeen && !n.air) { if (G.t - (n.ouchT || -9) > 2.5) { n.ouchT = G.t; E.say(n, U.pick(DEF[id].ouch), 2.2); } } n.hpSeen = n.hp;
    if (n.state === 'walk' || n.state === 'return' || (n.state === 'follow' && (!n.leader || n.leader.rnFake))) goHome(n, hm, dt);
    else if (n.state === 'idle') { n.homeYaw = hm.yaw; const d = Math.hypot(n.x - hm.x, n.z - hm.z); if (d > 0.5) goHome(n, hm, dt); }
  }
};
{ const up0 = E.update; E.update = function (dt) { try { RN.tick(dt); } catch (e) { RN.err = String(e && e.stack || e); } return up0.apply(this, arguments); }; }

/* ---------- 聊天 ---------- */
RN.talk = function (n) {
  const D = DEF[n.real], ps = n.persona; n.prev = 'idle'; n.state = 'talk'; n.mood = Math.max(n.mood || 0, 0);
  const tl = t => { const l = U.pick(t.lines); return l; };
  const choices = [{ text: '打招呼', fn: () => { n.mood += 1; n.waveT = G.t + 1.5; UI.dialog({ name: D.name, lines: [D.hi] }); } }];
  for (const t of D.topics) choices.push({ text: t.text, fn: () => { n.mood += 0.5; UI.dialog({ name: D.name, lines: tl(t) }); } });
  choices.push({ text: '嗆聲', fn: () => { n.mood -= 3; UI.dialog({ name: D.name, lines: [D.mean], onEnd: () => E.provoke(n) }); } });
  choices.push({ text: '離開' });
  UI.dialog({ name: D.name + (D.author ? '（遊戲作者）' : ''), lines: [U.pick(ps.lines)], choices });
};
{ const t0 = E.talkTo; E.talkTo = function (n) { if (n && n.real && RN.on) return RN.talk(n); return t0.apply(this, arguments); }; }
RN.list = () => Object.values(RN.npc).filter(n => n && !n.removed);
})();
