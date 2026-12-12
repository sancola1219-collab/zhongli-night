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
    name: '韋辰', seed: 0.4, s: 17.3, trait: 'friendly',
    // 身體：本來就壯的 Male_Adult_01（短袖＋短褲，上衣染黑）再變胖；臉：亞洲臉 Male_Adult_09 照照片變形；頭髮：hair() 的自然捲
    rb: { body: 'Male_Adult_01', face: 'Male_Adult_09', cut: 'Male_Adult_09', hair: 0x231710, skin: 0xc48a68, shirt: 0x232325, pants: null },
    fix: [{ k: 'even', x: 5, y: 201, w: 213, h: 146, flat: 0.6 }, { k: 'even', x: 582, y: 201, w: 213, h: 146, flat: 0.6 }, { k: 'even', x: 18, y: 496, w: 170, h: 166, flat: 0.35 }, { k: 'even', x: 612, y: 496, w: 170, h: 166, flat: 0.35 }, // 腿、手臂
      { k: 'cloth', x: 0, y: 0, w: 244, h: 199, c: 0x34353b }, { k: 'cloth', x: 556, y: 0, w: 244, h: 199, c: 0x34353b }, // 短褲
      { k: 'cap', x: 256, y: 16, w: 290, h: 672, c: 0x232325, max: 48, not: [350, 335, 450, 420] }, { k: 'cap', x: 0, y: 350, w: 248, h: 136, c: 0x232325, max: 48 }, { k: 'cap', x: 552, y: 350, w: 248, h: 136, c: 0x232325, max: 48 }], // 上衣邊邊的白線
    tex: 'assets/realnpc/weichen_face.jpg', bib: 0x1c1c1e, fat: 1, cheek: 1.07, face: 'weichen', lid: [0.3, 0.05], hair: { style: 'curl', n: 1150, c0: [0.020, 0.013, 0.009], c1: [0.115, 0.060, 0.033] },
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
    name: '三元', seed: 1.3, s: 15.6, trait: 'friendly', author: true,
    // 身體：黑 T（胸口有圖案）＋牛仔褲的 Male_Adult_09，上衣染深灰；臉：Male_Adult_09 照照片變形；hair() 的短刺頭；細框長方形眼鏡；左耳耳夾式耳機
    rb: { body: 'Male_Adult_09', face: 'Male_Adult_09', cut: 'Male_Adult_09', hair: 0x141210, skin: 0xca9472, shirt: 0x505156, pants: 0x26364f },
    fix: [{ k: 'copy', x: 345, y: 425, w: 130, h: 118, sx: 345, sy: 190, fy: 1, f: 14 }, { k: 'copy', x: 425, y: 615, w: 88, h: 58, sx: 290, sy: 615, fx: 1, f: 9 }, // 胸前卡通印花、衣角小字
      { k: 'copy', x: 60, y: 580, w: 58, h: 92, sx: 682, sy: 580, fx: 1, f: 10 }], // 手臂刺青
    tex: 'assets/realnpc/sanyuan_face.jpg', face: 'sanyuan', lid: [-0.02, 0.03], cheek: 0.94, glasses: true, earbud: true, hair: { style: 'spike', n: 760, c0: [0.016, 0.014, 0.014], c1: [0.11, 0.098, 0.09] },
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
  chengrong: {
    name: '成蓉', seed: 0.8, across: 27.3, trait: 'friendly', female: true,
    // 身體：長袖、長褲的 Female_Adult_09，上衣染淺灰；臉：亞洲臉 Female_Adult_03 照照片變形；長直髮＋空氣瀏海（longHair），髮根偏黑
    rb: { body: 'Female_Adult_09', face: 'Female_Adult_03', cut: 'Male_Adult_09', hair: 0x6b4a33, skin: 0xd8a08c, shirt: 0x9a9893, pants: 0x1d1d22 },
    tex: 'assets/realnpc/chengrong_face.jpg', face: 'chengrong', cheek: 1.08, shape: { chin: 1.0, jaw: 0.1 }, lid: [-0.06, -0.03], collar: { color: 0xa3a19c }, smoothN: { z0: 98, z1: 154, y1: 4, x: 26, r: 3 },
    fix: [{ k: 'copy', x: 318, y: 340, w: 164, h: 205, sx: 318, sy: 20, f: 12 }, { k: 'copy', x: 318, y: 545, w: 164, h: 215, sx: 318, sy: 15, fy: 1, f: 12 }, /* 外套開口裡的白襯衫、胸口 → 毛衣 */
      { k: 'copy', x: 236, y: 48, w: 74, h: 178, sx: 320, sy: 30, f: 8, nd: 1 }, { k: 'copy', x: 491, y: 48, w: 74, h: 178, sx: 410, sy: 30, f: 8, nd: 1 }, { k: 'copy', x: 285, y: 700, w: 230, h: 85, sx: 300, sy: 100, f: 8 }, { k: 'copy', x: 225, y: 712, w: 70, h: 62, sx: 320, sy: 150, f: 6 }, { k: 'copy', x: 505, y: 712, w: 70, h: 62, sx: 420, sy: 150, f: 6 }], /* 外套的 V 字翻領、下擺 → 毛衣 */
    hair: { style: 'long', n: 700, bangs: 120, gloss: 0.2, part: 0, endX: -32, vol: 0.35, w: 2.4, root: [0.13, 0.09, 0.064], c0: [0.16, 0.105, 0.072], c1: [0.25, 0.175, 0.125], rootLen: 0.7 },
    look: { female: true, top: 'long', shirt: 0x9a9893, pants: 0x1d1d22, bottom: 'pants', hair: 0x6b4a33, hairStyle: 'long', skin: 0xe8c3ad, build: 0.92, scale: 0.98, face: 1, shoes: 'sneaker', shoe: 0xe8e8e8 },
    lines: ['欸你好～我們在等韋辰，他說要帶我們去吃好料的。', '中壢夜市的地瓜球我可以一次吃一大包，真的會停不下來。', '今天有點涼耶，還好有穿高領。', '你也是來醫院附近辦事喔？這邊車位很難找齁。', '我剛剛去超商買熱奶茶，半糖剛剛好。'],
    hi: '哈囉～你好呀！今天過得還好嗎？',
    topics: [
      { text: '聊吃的', lines: [['最近很愛一間豆花，加芋圓跟花生，冬天吃熱的超幸福。'], ['手搖我都點半糖，全糖太甜了啦。'], ['夜市的蚵仔煎要趁熱吃，冷掉就不好吃了。']] },
      { text: '問她在等誰', lines: [['在等韋辰啊，他說醫院附近有一間滷肉飯很讚。', '王芳也在，等一下我們一起去。']] },
      { text: '推薦中壢好玩的地方', lines: [['可以去老街溪走走，晚上燈亮起來很漂亮。'], ['想熱鬧一點就去夜市，人很多，包包要顧好喔。']] },
    ],
    mean: '欸，你這樣講話很沒禮貌耶。', ouch: ['哎唷！很痛耶！', '你幹嘛啦！', '不要這樣啦！'], back: ['……剛剛是怎樣，嚇死我了。', '還好沒事，繼續等韋辰好了。'],
  },
  wangfang: {
    name: '王芳', seed: 2.1, across: 33.4, trait: 'friendly', female: true,
    // 身體：襯衫、牛仔褲的 Female_Adult_01，襯衫染白；臉：Female_Adult_03 照照片變形；黑色長髮（longHair）、草莓髮夾、細金項鍊
    rb: { body: 'Female_Adult_01', face: 'Female_Adult_03', cut: 'Male_Adult_09', hair: 0x16110f, skin: 0xd6a08c, shirt: 0xf1efea, pants: null },
    tex: 'assets/realnpc/wangfang_face.jpg', face: 'wangfang', shape: { chin: 0.8, jaw: -0.1, lips: 0.18, bridge: 0.2, tilt: 0.12 }, lid: [0.16, 0.03], clip: { dir: [0.85, 0.05, -0.52], along: [0.25, -0.35, 1], lift: 1.5, size: 1.15 }, hair: { style: 'long', n: 680, part: 1.2, endX: -33, vol: 0.6, w: 2.4, wisp: 3, sweep: 16, c0: [0.022, 0.018, 0.016], c1: [0.075, 0.058, 0.05] },
    look: { female: true, top: 'tee', shirt: 0xf1efea, pants: 0x3b4f6e, bottom: 'pants', hair: 0x16110f, hairStyle: 'long', skin: 0xe6bfa8, build: 0.92, scale: 0.98, face: 2, shoes: 'sneaker', shoe: 0xe8e8e8 },
    lines: ['嗯？你找我喔？', '這個草莓髮夾是在夜市買的，很可愛吧。', '我在等朋友啦，他們每次都說快到了，其實才剛出門。', '下午這邊太陽好大，站一下就好熱。', '你有在玩手機遊戲嗎？我最近一直抽卡，錢包好痛。'],
    hi: '嗨～你好。',
    topics: [
      { text: '問草莓髮夾', lines: [['夜市那攤飾品很多，我挑了好久才選這個。', '藍白格子配草莓，有沒有很夏天？']] },
      { text: '聊天氣', lines: [['中壢的風好大，頭髮每次都被吹亂。'], ['下雨天我就不想出門，只想在家追劇。']] },
      { text: '問她跟韋辰熟不熟', lines: [['韋辰喔，超會找吃的，跟著他就對了。', '三元的話……他一講到遊戲就停不下來。']] },
    ],
    mean: '……你是在兇什麼啦。', ouch: ['欸！會痛啦！', '你很過分耶！', '不要這樣！'], back: ['……我剛剛是暈倒了嗎？', '頭有點暈，我先站一下。'],
  },
};

/* ---------- 站的位置：急診門口沿著騎樓往老K 店的反方向走十幾公尺（行道樹在 14 公尺左右，避開）：三元、韋辰面對面聊天，成蓉、王芳在馬路對面的人行道 ---------- */
function homes() {
  const h = W.anchors.hospital; if (!h) return null;
  const c = W.curbNear(h.x, h.z, 120, -0.8); if (!c || !c.road) return null;
  let tx = c.dx, tz = c.dz; const bm = G.blackmkt && G.blackmkt.rm; // 往離老K 店遠的那一邊
  if (bm && ((bm.x - h.cx) * tx + (bm.z - h.cz) * tz) > 0) { tx = -tx; tz = -tz; }
  const rx = c.road.x - h.cx, rz = c.road.z - h.cz, rl = Math.hypot(rx, rz) || 1, nx = rx / rl, nz = rz / rl; // 朝馬路的方向
  const out = {};
  for (const id in DEF) {
    if (DEF[id].across !== undefined) continue; // 對面人行道的另外算
    const s = DEF[id].s; let p = W.safeCurb(h.cx + tx * s, h.cz + tz * s, 30, -1.6);
    for (let k = 0; k < 6 && W.hitsSolid(p.x, p.z, 0.45); k++) p = { x: p.x + nx * 0.4, z: p.z + nz * 0.4 };
    out[id] = { x: p.x, z: p.z, tx, tz, nx, nz };
  }
  const a = out.weichen, b = out.sanyuan; // 兩個人斜斜地面對面聊天，臉朝向馬路那一側（走過來的人看得到臉）
  for (const [m, o] of [[a, b], [b, a]]) { const dx = o.x - m.x, dz = o.z - m.z, l = Math.hypot(dx, dz) || 1, fx = nx * 0.95 + dx / l * 0.85, fz = nz * 0.95 + dz / l * 0.85; m.yaw = Math.atan2(fx, fz); }
  /* 馬路對面的人行道：從韋辰那邊沿路走 across 公尺再橫過馬路，找到對面路緣，站在離路緣 1.2 公尺的人行道上。
     兩個女生中間隔一棵行道樹：對面沿路 30.4 公尺那棵（這段人行道約 3 公尺寬、靠牆沒有店門、沒有機車格，公車站牌在 21.7 公尺），兩人各離樹 3 公尺。
     更近的樹不用：往醫院反方向 14 公尺那棵要看區塊產生的先後才會長出來（隔壁店家的區塊還沒產生時，碰撞用的是原本整塊的輪廓，連騎樓一起算進去，樹就不種），19.4 公尺那棵緊貼公車站牌 */
  for (const id in DEF) {
    const A0 = DEF[id].across; if (A0 === undefined) continue; const bx = a.x + tx * A0, bz = a.z + tz * A0; let r0 = -1, r1 = -1;
    for (let d = 0; d < 45 && r1 < 0; d += 0.25) { const rd = W.onRoad(bx + nx * d, bz + nz * d); if (r0 < 0) { if (rd) r0 = d; } else if (!rd) r1 = d; }
    if (r1 < 0) { out[id] = { x: bx, z: bz, tx, tz, nx, nz }; continue; }
    const d = r1 + 1.2; out[id] = { x: bx + nx * d, z: bz + nz * d, tx, tz, nx: -nx, nz: -nz }; /* 只看路面（不看碰撞框：那邊的區塊還沒產生時算出來會差半公尺，原位就對不上） */
  }
  const c1 = out.chengrong, c2 = out.wangfang; // 兩個女生：臉朝馬路（看得到對面的韋辰、三元），稍微轉向對方
  if (c1 && c2) for (const [m, o] of [[c1, c2], [c2, c1]]) { const dx = o.x - m.x, dz = o.z - m.z, l = Math.hypot(dx, dz) || 1, fx = m.nx + dx / l * 0.45, fz = m.nz + dz / l * 0.45; m.yaw = Math.atan2(fx, fz); }
  return out;
}
RN.homes = () => RN.home || (RN.home = homes());

/* ---------- 模型 ---------- */
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
function skinOf(av) { let sm = null; av.fbx.traverse(o => { if (o.isSkinnedMesh && !o.userData.rnHair) sm = o; }); return sm; }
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
const FM = {"sanyuan":{"s":3.2,"p":[[11.12,7.87,4.89,-0.47,0.5,0],[10.97,8.6,1.87,0.09,0.35,0.23],[11.84,8.7,3.67,-0.88,-0.76,0.28],[10.65,8.86,3.55,0.51,-0.05,-0.13],[13.59,8.92,2.55,0.09,0.12,-0.19],[13.59,8.06,4.68,0.59,0.19,-0.06],[12.6,6.9,6.14,0.2,-0.15,-0.04],[7.26,9.96,2.19,-0.45,-0.3,0.02],[7,10.54,0.93,0.77,0.69,0.32],[4.14,9.77,2.65,-0.13,-0.01,-0.3],[8.31,11.98,0,-0.42,-1.04,0],[6.49,10.78,0,0.2,0.42,0],[5.15,11.26,0,-0.82,-0.7,0],[4.3,11.14,0,0.16,-0.95,0],[3.38,11.13,0,0.13,1.23,0],[7.8,8,6.03,0.12,-0.06,0.06],[5.66,7.54,6.07,0.03,0.05,0.18],[3.77,6.63,6.06,-0.11,-0.02,0.33],[1.95,7.32,5.13,-0.01,0.02,0.2],[0.84,9.73,3.06,-0.1,-0.12,0.65],[0.11,8.73,3.03,-0.24,0.04,-0.23],[6.5,-3,8.5,0,0,0],[11,-2,8.3,0,0,0],[3.5,-3,6.8,0,0,0],[17,2,4,0,0,0],[18,-4,3,0,0,0],[14,7,3,-0.12,-0.05,0.01],[10,-9,5,0,0,0],[-2,-2,5,0,0,0],[-3,3,2.5,0,0,0]]},"weichen":{"s":3.2,"p":[[11.12,7.87,4.89,-1.22,0.1,1.11],[10.97,8.6,1.87,-0.03,0.19,0.43],[11.84,8.7,3.67,-0.5,-0.02,-0.6],[10.65,8.86,3.55,0.74,-0.27,-0.15],[13.59,8.92,2.55,0.22,-0.02,0.04],[13.59,8.06,4.68,0.33,0.05,0.01],[12.6,6.9,6.14,0.38,-0.04,-0.39],[7.26,9.98,2.24,-0.53,0.1,-2.32],[7,10.58,0.95,0.92,-0.27,2.04],[4.14,9.82,2.79,0.25,0.62,-1.8],[8.31,12,0,-0.44,0.32,0],[6.49,10.83,0,-0.69,-0.18,0],[5.15,11.33,0,0.38,0.45,0],[4.3,11.23,0,0.3,0.04,0],[3.38,11.24,0,-0.91,-0.71,0],[9.02,8.2,5.87,0.66,0.03,-0.2],[7.8,8,6.12,-0.14,0.04,-0.03],[6.25,9.53,3.88,-0.08,-0.1,2.73],[4.42,9.28,4.36,-0.37,-0.28,0.44],[2.12,9.48,4.06,0.04,-0.09,0.51],[6.5,-3,8.5,0,0,0],[11,-2,8.3,0,0,0],[3.5,-3,6.8,0,0,0],[17,2,4,0,0,0],[18,-4,3,0,0,0],[14,7,3,-0.08,-0.02,-0.02],[10,-9,5,0,0,0],[-2,-2,5,0,0,0],[-3,3,2.5,0,0,0]]},"chengrong":{"s":3.2,"p":[[10.17,7.85,4.53,0.03,0.12,1.03],[10.26,8.56,1.64,0.36,0.03,0.94],[10.94,8.57,3.27,-0.79,0.06,-0.8],[9.95,8.54,3.24,0.45,-0.12,-0.56],[12.48,9.12,1.99,0.23,-0.01,0],[12.54,8.29,3.81,0.28,-0.01,0.25],[11.54,7.27,5.2,0.19,-0.06,-0.36],[6.99,9.41,1.82,-1.74,0.02,-1.44],[6.82,10.23,0.79,0.1,-0.04,1.82],[4.12,9.34,2.56,0.64,0.02,-0.09],[8.01,11.46,0,-0.77,0.02,0],[6.32,10.53,0,1.75,0.05,0],[5.05,10.8,0,0.08,0.02,0.01],[4.28,10.53,0,0.73,0,0.01],[3.38,10.56,0,-1.64,-0.03,-0.04],[0.22,9.2,0,0.37,-0.14,-0.22],[3.27,0.64,7.45,0.45,0,-1.4],[3.68,5.63,4.91,-0.19,0,0.32],[1.99,5.58,4.2,0.24,0,-0.36],[0.92,7.83,2.57,-0.18,-0.01,0.15],[0.25,8.91,0.99,-0.08,0.04,-0.51],[0.24,9.36,0,0.48,0.07,0.49],[6.5,-3,8.5,-0.01,0,0.02],[11,-2,8.3,0,0,0],[3.5,-3,6.8,-0.1,0,0.32],[17,2,4,0.01,0,0],[18,-4,3,0,0,0],[14,7,3,-0.22,0.01,-0.01],[10,-9,5,0,0,0],[-2,-2,5,0,0,0.01],[-3,3,2.5,0,0,0.01]]},"wangfang":{"s":3.2,"p":[[10.17,7.85,4.53,-0.71,0.12,0.89],[10.26,8.56,1.64,0.08,0.07,0.3],[10.94,8.57,3.27,-1.07,0.12,-0.58],[9.95,8.54,3.24,1.07,-0.24,-0.02],[12.48,9.12,1.99,0.11,-0.02,0.04],[12.54,8.29,3.81,0.44,-0.02,0.08],[11.54,7.27,5.2,0.42,-0.04,-0.4],[6.99,9.41,1.82,-0.97,0.1,-0.92],[6.82,10.23,0.79,0.81,0.06,1.13],[4.12,9.34,2.56,-0.16,-0.01,-0.23],[8.01,11.46,0,-0.31,-0.21,0],[6.32,10.53,0,0.34,-0.11,0],[5.05,10.8,0,-0.53,0.06,0],[4.28,10.53,0,0.18,0.01,0],[3.38,10.56,0,0.1,-0.05,0],[0.22,9.2,0,0.71,-0.43,0],[6.66,3.99,6.46,0.1,0,-0.93],[3.21,0.84,7.98,0.21,0,-2.02],[0.19,2.12,7.51,1.35,0,-2.57],[0.76,2.34,4.06,0,0,0.5],[0.17,3.83,2.43,-0.07,-0.01,-0.11],[0.25,8.91,1.02,-0.39,0.22,0.14],[6.5,-3,8.5,0,0,0.04],[11,-2,8.3,0,0,0],[3.5,-3,6.8,-0.07,0,0.41],[17,2,4,0,0,0],[18,-4,3,0,0,0],[14,7,3,-0.18,0,0.05],[10,-9,5,0,0,0],[-2,-2,5,-0.08,0,0.13],[-3,3,2.5,-0.01,0,0.01]]}};
const isEye = (UV, i) => { const t = (i / 3 | 0) * 3; return Math.max(UV[t * 2], UV[t * 2 + 2], UV[t * 2 + 4]) <= 0.335 && Math.max(UV[t * 2 + 1], UV[t * 2 + 3], UV[t * 2 + 5]) <= 0.38; }; // 眼珠、牙齒
function headEach(av, fn) { // 每個跟著頭的頂點：fn(頭骨頭座標, 權重, 第幾個)
  const sm = skinOf(av), g = sm.geometry, P = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = sm.skeleton.bones, hs = new Set(); bones[boneIdx(sm, 'Bip01_Head')].traverse(o => hs.add(bones.indexOf(o)));
  const M = headM(sm), Mi = M.clone().invert(), v = new THREE.Vector3();
  for (let i = 0; i < P.length / 3; i++) { let wf = 0; for (let k = 0; k < 4; k++) if (hs.has(si[i * 4 + k])) wf += sw[i * 4 + k]; if (wf < 0.02) continue; v.fromArray(P, i * 3).applyMatrix4(M); if (fn(v, wf, i) === false) continue; v.applyMatrix4(Mi); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  g.attributes.position.needsUpdate = true;
}
function morph(av, D) {
  if (D.face && FM[D.face]) {
    const c = []; for (const p of FM[D.face].p) { c.push(p); if (Math.abs(p[2]) > 0.15) c.push([p[0], p[1], -p[2], p[3], p[4], -p[5]]); }
    const k2 = 1 / (FM[D.face].s * FM[D.face].s);
    headEach(av, (v, wf) => { let dx = 0, dy = 0, dz = 0; for (const p of c) { const e = Math.exp(-((v.x - p[0]) ** 2 + (v.y - p[1]) ** 2 + (v.z - p[2]) ** 2) * k2); dx += p[3] * e; dy += p[4] * e; dz += p[5] * e; } v.x += dx * wf; v.y += dy * wf; v.z += dz * wf; });
  }
  if (D.shape) { /* 照片疊在正面近照上比出來的臉型差：chin＝下巴往上收（公分）、jaw＝下半臉兩側加寬（＋圓臉）或收窄（－瓜子臉）、lips＝嘴唇上下變厚、bridge＝鼻樑往前、tilt＝眼尾往下（公分） */
    const S = D.shape, sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, UV = skinOf(av).geometry.attributes.uv.array;
    headEach(av, (v, wf, i) => { if (isEye(UV, i)) return false; const az = Math.abs(v.z), fr = sst(-3, 1.5, v.y);
      if (S.chin) v.x += S.chin * sst(5.2, 0.4, v.x) * sst(-4.5, -1, v.x) * fr * wf;
      if (S.jaw) v.z *= 1 + S.jaw * sst(-0.8, 2.2, v.x) * (1 - sst(4.5, 7.8, v.x)) * sst(1.2, 4.5, az) * sst(-5, 0, v.y) * wf;
      if (S.lips && az < 2.8 && v.y > 7.5 && v.x > 2.6 && v.x < 5.3) { const w = (1 - sst(1.6, 2.8, az)) * wf; v.x = v.x + (v.x - 3.95) * S.lips * w; v.y += S.lips * 0.5 * w * (1 - sst(0.5, 1.4, Math.abs(v.x - 3.95))); }
      if (S.bridge && az < 1.6 && v.x > 7 && v.x < 11) v.y += S.bridge * (1 - sst(0.6, 1.6, az)) * sst(7, 8.2, v.x) * (1 - sst(9.8, 11, v.x)) * wf;
      if (S.tilt && v.y > 6 && v.x > 8.6 && v.x < 12 && az > 1.5 && az < 6) v.x -= S.tilt * Math.max(0, (az - 3.2) / 2.3) * (1 - sst(4.8, 6, az)) * sst(8.6, 9.6, v.x) * (1 - sst(11, 12, v.x)) * wf; });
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
/* 三元的耳夾式無線耳機（照片）：灰色金屬耳塞在耳甲裡，一條彎彎的夾片從耳朵外面往後繞過耳廓邊緣，夾住耳朵。兩耳都戴（s＝1 左耳，-1 右耳鏡像） */
function earbud(sm, M, s) {
  s = s || 1; const c = uvPos(sm, M, s > 0 ? 765 : 259, 369); if (!c) return null;
  const g = new THREE.Group(), mm = new THREE.MeshStandardMaterial({ color: 0x85888d, roughness: 0.32, metalness: 0.65 }), md = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.5, metalness: 0.2 });
  const at = (dx, dy, dz) => new THREE.Vector3(c.x + dx, c.y + dy, c.z + s * dz);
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
  chengrong: [[0, 186], [30, 188], [70, 194], [105, 208], [130, 232], [148, 272], [158, 312], [163, 352], [182, 352], [204, 330], [226, 303], [253, 292], [284, 299], [302, 330], [316, 385], [340, 430], [390, 455], [512, 466]],
  wangfang: [[0, 186], [30, 188], [70, 194], [105, 208], [130, 232], [148, 272], [158, 312], [163, 352], [182, 352], [204, 330], [226, 303], [253, 292], [284, 299], [302, 330], [316, 385], [340, 430], [390, 455], [512, 466]],
  weichen: [[0, 198], [24, 200], [75, 206], [118, 219], [139, 241], [157, 288], [168, 318], [171, 362], [190, 358], [204, 330], [226, 303], [253, 292], [284, 299], [302, 330], [316, 385], [340, 430], [390, 455], [512, 466]],
};
function hairAt(id, u, v) { // 貼圖上的點在不在頭髮裡：回傳離髮際線的距離（像素，正＝在頭髮裡面）
  const d = Math.abs(u - 512), L = HL[id]; let ins = false, m = 1e9; const n = L.length, pg = L.concat([[512, -200], [0, -200]]);
  for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { const a = pg[i], b = pg[j]; if ((a[1] > v) !== (b[1] > v) && d < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins; if (i > 0 && i < n) { const ex = b[0] - a[0], ey = b[1] - a[1], t = Math.max(0, Math.min(1, ((d - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey))); m = Math.min(m, Math.hypot(d - a[0] - ex * t, v - a[1] - ey * t)); } }
  return ins ? m : -m;
}
RN.hairAt = hairAt;
RN._lh = (id, o) => { const av = RN.av[id], D = DEF[id]; if (!av) return null; if (av.rnHairM) { av.rnHairM.parent.remove(av.rnHairM); av.rnHairM.geometry.dispose(); } const sm = skinOf(av), lh = longHair(av, sm, headM(sm), D.face, Object.assign({ collar: !!D.collar }, D.hair, o), !!(G.touch && G.touch.on)); av.rnHairM = lh && lh.hm; return lh && lh.hm.userData.rnHair; }; // 自我測試用：重做長髮（量手機版的髮片數）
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
/* ---------- 長髮（成蓉、王芳） ----------
   一片片半透明的髮片（people.js 的頭髮材質：髮尾柔邊、髮絲高光），貼圖是程式畫的一根根髮絲（灰階，顏色用頂點色）。
   每片從頭皮長出來，照重力往下垂，碰到頭、脖子、肩膀、胸口就沿著表面滑開（頭：以頭中心為準的半徑圖；身體：每 1.5 公分一層的圓角方形）。
   髮片蒙皮在骨架上：頭皮附近跟著頭，越往下越跟著脖子、胸口，轉頭、走路時長髮不會穿進肩膀。 */
let HTEX = null;
function hairCardTex() { // 一根根的髮絲（灰階，顏色用頂點色）；髮片只取其中一窄條，邊緣自然是一根根的。u 0～0.62 密（主要長髮），0.62～1 稀（空氣瀏海、臉旁幾綹，看得到底下）
  if (HTEX) return HTEX;
  const W = 512, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.lineCap = 'round';
  for (const [n, u0, u1, w0, w1, a0] of [[2100, 3, W * 0.62 - 3, 0.8, 1.7, 0.55], [300, W * 0.62 + 4, W - 4, 0.55, 0.75, 0.7]]) {
    for (let k = 0; k < n; k++) {
      const u = u0 + rnd() * (u1 - u0);
      const len = H * (0.6 + rnd() * 0.4), y0 = -rnd() * 30, g = 140 + rnd() * 115, a = a0 + rnd() * (1 - a0), lw = w0 + rnd() * w1, wav = (rnd() - 0.5) * 7, ph = rnd() * 6.28;
      let px = u, py = y0; for (let s = 1; s <= 14; s++) { const t = s / 14, ny = y0 + (len - y0) * t, nx = u + Math.sin(ph + t * 3.5) * wav * t, ta = a * (t > 0.78 ? 0.25 + 0.75 * (1 - t) / 0.22 : 1); x.strokeStyle = 'rgba(' + (g | 0) + ',' + (g | 0) + ',' + (g | 0) + ',' + ta.toFixed(3) + ')'; x.lineWidth = lw * (t > 0.85 ? 0.6 : 1); x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); px = nx; py = ny; }
    }
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return (HTEX = t);
}
/* 頭、脖子、身體的「離表面多遠」（頭骨頭座標，公分；正＝在外面） */
function bodyField(sm, M) {
  const g = sm.geometry, P = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bones = sm.skeleton.bones;
  const arm = bones.map(b => /UpperArm|Forearm|Hand|Finger/.test(b.name)), head = new Set(); bones[boneIdx(sm, 'Bip01_Head')].traverse(o => head.add(bones.indexOf(o)));
  const mat = new Int8Array(P.length / 3).fill(-1); for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i++) mat[i] = gr.materialIndex;
  const hp = [], bp = [];
  for (let i = 0; i < P.length / 3; i++) { const m = mat[i]; if (m < 0 || m === 2 || m === 3 || m === 4) continue; let wa = 0, wh = 0; for (let k = 0; k < 4; k++) { const b = si[i * 4 + k], w = sw[i * 4 + k]; if (arm[b]) wa += w; if (head.has(b)) wh += w; } if (wa > 0.3) continue; V.fromArray(P, i * 3).applyMatrix4(M); (m === 1 && wh > 0.6 ? hp : bp).push(V.x, V.y, V.z); }
  let cx = 0, cy = 0, cz = 0, cn = 0; for (let i = 0; i < hp.length; i += 3) if (hp[i] > 2) { cx += hp[i]; cy += hp[i + 1]; cz += hp[i + 2]; cn++; } const c = new THREE.Vector3(cx / cn, cy / cn, 0);
  const NT = 40, NP = 80, R = new Float32Array(NT * NP);
  for (let i = 0; i < hp.length; i += 3) { const dx = hp[i] - c.x, dy = hp[i + 1] - c.y, dz = hp[i + 2] - c.z, r = Math.hypot(dx, dy, dz); if (r < 1e-3) continue; const ti = Math.min(NT - 1, Math.floor(Math.acos(Math.max(-1, Math.min(1, dx / r))) / Math.PI * NT)), pj = Math.floor((Math.atan2(dz, dy) + Math.PI) / TAU2 * NP) % NP; R[ti * NP + pj] = Math.max(R[ti * NP + pj], r); }
  for (let it = 0; it < 2; it++) { const R2 = R.slice(); for (let ti = 0; ti < NT; ti++) for (let pj = 0; pj < NP; pj++) { if (R[ti * NP + pj] > 0) continue; let m = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t2 = ti + a; if (t2 < 0 || t2 >= NT) continue; m = Math.max(m, R[t2 * NP + (pj + b + NP) % NP]); } R2[ti * NP + pj] = m; } R.set(R2); }
  { const R2 = R.slice(); for (let ti = 0; ti < NT; ti++) for (let pj = 0; pj < NP; pj++) { let m = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t2 = ti + a; if (t2 < 0 || t2 >= NT) continue; m = Math.max(m, R[t2 * NP + (pj + b + NP) % NP]); } R2[ti * NP + pj] = m; } R.set(R2); } // 保守一點：取旁邊最大的
  const sdHead = (x, y, z) => { const dx = x - c.x, dy = y - c.y, dz = z - c.z, r = Math.hypot(dx, dy, dz) || 1e-3, ft = Math.acos(Math.max(-1, Math.min(1, dx / r))) / Math.PI * NT - 0.5, fp = (Math.atan2(dz, dy) + Math.PI) / TAU2 * NP - 0.5, t0 = Math.max(0, Math.min(NT - 1, Math.floor(ft))), t1 = Math.min(NT - 1, t0 + 1), wt = Math.max(0, Math.min(1, ft - t0)), p0 = (Math.floor(fp) + NP) % NP, p1 = (p0 + 1) % NP, wp = fp - Math.floor(fp);
    if (!(R[t0 * NP + p0] && R[t0 * NP + p1] && R[t1 * NP + p0] && R[t1 * NP + p1])) return 1e3; // 頭底下（脖子那邊）沒有頭的資料：當作不是頭，不要補成一顆球
    return r - ((R[t0 * NP + p0] * (1 - wp) + R[t0 * NP + p1] * wp) * (1 - wt) + (R[t1 * NP + p0] * (1 - wp) + R[t1 * NP + p1] * wp) * wt); };
  let xTop = -1e9, xBot = 1e9; for (let i = 0; i < bp.length; i += 3) { xTop = Math.max(xTop, bp[i]); xBot = Math.min(xBot, bp[i]); } xBot = Math.max(xBot, -80);
  const ST = 1.5, NS = Math.max(2, Math.ceil((xTop - xBot) / ST)), SL = []; const bins = Array.from({ length: NS }, () => []);
  for (let i = 0; i < bp.length; i += 3) { const k = Math.round((xTop - bp[i]) / ST); for (const q of [k - 1, k, k + 1]) if (q >= 0 && q < NS) bins[q].push(bp[i + 1], bp[i + 2]); }
  for (let k = 0; k < NS; k++) { const b = bins[k]; if (b.length < 24) { SL.push(k ? SL[k - 1] : null); continue; } const ys = [], zs = []; for (let i = 0; i < b.length; i += 2) { ys.push(b[i]); zs.push(b[i + 1]); } ys.sort((p, q) => p - q); zs.sort((p, q) => p - q); const pc = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))], y0 = pc(ys, 0.01), y1 = pc(ys, 0.99), z0 = pc(zs, 0.01), z1 = pc(zs, 0.99); SL.push([(y0 + y1) / 2, (z0 + z1) / 2, (y1 - y0) / 2 + 0.3, (z1 - z0) / 2 + 0.3]); }
  for (let k = NS - 1; k >= 0; k--) if (!SL[k]) SL[k] = SL[k + 1] || [0, 0, 8, 8];
  const AX = SL.map((s, k) => { let y = 0, z = 0, n = 0; for (let j = Math.max(0, k - 4); j <= Math.min(NS - 1, k + 4); j++) { y += SL[j][0]; z += SL[j][1]; n++; } return [y / n, z / n]; }); // 身體中心線（平滑過）
  const sdBody = (x, y, z) => { if (x > xTop + 0.5) return 1e3; const f = Math.max(0, Math.min(NS - 1.001, (xTop - x) / ST)), k = Math.floor(f), w = f - k, A = SL[k], B = SL[Math.min(NS - 1, k + 1)], yc = A[0] + (B[0] - A[0]) * w, zc = A[1] + (B[1] - A[1]) * w, a = A[2] + (B[2] - A[2]) * w, b = A[3] + (B[3] - A[3]) * w;
    const u = Math.abs(y - yc) / a, v = Math.abs(z - zc) / b, q = 3.2, e = Math.pow(Math.pow(u, q) + Math.pow(v, q), 1 / q); return (e - 1) * Math.min(a, b) + Math.max(0, x - xTop); };
  const R0 = {}, sd = (x, y, z) => Math.min(sdHead(x, y, z), sdBody(x, y, z) - (R0.ext ? R0.ext(x) : 0)), axis = x => { const f = Math.max(0, Math.min(NS - 1.001, (xTop - x) / ST)), k = Math.floor(f), w = f - k, k2 = Math.min(NS - 1, k + 1); return [AX[k][0] + (AX[k2][0] - AX[k][0]) * w, AX[k][1] + (AX[k2][1] - AX[k][1]) * w]; };
  const grad = (p, out) => { const h = 0.3; return out.set(sd(p.x + h, p.y, p.z) - sd(p.x - h, p.y, p.z), sd(p.x, p.y + h, p.z) - sd(p.x, p.y - h, p.z), sd(p.x, p.y, p.z + h) - sd(p.x, p.y, p.z - h)).normalize(); };
  const slice = x => { const f = Math.max(0, Math.min(NS - 1.001, (xTop - x) / ST)), k = Math.floor(f), w = f - k, A = SL[k], B = SL[Math.min(NS - 1, k + 1)]; return [0, 1, 2, 3].map(i => A[i] + (B[i] - A[i]) * w); };
  return Object.assign(R0, { sd, sdHead, grad, c, xTop, axis, slice });
}
function* longHairGen(av, sm, M, id, o, phone) { // 分好幾格做（一格約 60 綹），靠近醫院組模型時不會頓一下
  let seed = 17 + id.length; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rj = s => (rnd() - 0.5) * s, sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const F = bodyField(sm, M), g = sm.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, UV = g.attributes.uv.array, NM = new THREE.Matrix3().getNormalMatrix(M), tri = []; let area = 0; yield;
  for (const gr of g.groups) { if (gr.materialIndex !== 1) continue; for (let i = gr.start; i < gr.start + gr.count; i += 3) {
    if (isEye(UV, i)) continue; const cu = (UV[i * 2] + UV[i * 2 + 2] + UV[i * 2 + 4]) / 3 * 1024, cv = (1 - (UV[i * 2 + 1] + UV[i * 2 + 3] + UV[i * 2 + 5]) / 3) * 1024, h = hairAt(id, cu, cv); if (cv > 520 || h < 1.5) continue;
    const t = { p: [], n: [], h }; for (let k = 0; k < 3; k++) { const j = i + k; t.p.push(new THREE.Vector3().fromArray(P, j * 3).applyMatrix4(M)); t.n.push(new THREE.Vector3().fromArray(N, j * 3).applyMatrix3(NM).normalize()); }
    t.a = new THREE.Vector3().subVectors(t.p[1], t.p[0]).cross(new THREE.Vector3().subVectors(t.p[2], t.p[0])).length() / 2; area += t.a; t.s = area; tri.push(t);
  } }
  if (!tri.length) return null;
  const pick = () => { const s = rnd() * area; let a = 0, b = tri.length - 1; while (a < b) { const m = (a + b) >> 1; if (tri[m].s < s) a = m + 1; else b = m; } const t = tri[a]; let x = rnd(), y = rnd(); if (x + y > 1) { x = 1 - x; y = 1 - y; } const z = 1 - x - y; return { p: t.p[0].clone().multiplyScalar(z).addScaledVector(t.p[1], x).addScaledVector(t.p[2], y), n: t.n[0].clone().multiplyScalar(z).addScaledVector(t.n[1], x).addScaledVector(t.n[2], y).normalize(), h: t.h }; };
  const bi = n => boneIdx(sm, n), iH = bi('Bip01_Head'), iN = bi('Bip01_Neck'), iS = bi('Bip01_Spine2') >= 0 ? bi('Bip01_Spine2') : bi('Bip01_Spine1');
  const bpos = i => new THREE.Vector3().applyMatrix4(new THREE.Matrix4().copy(sm.skeleton.boneInverses[i]).invert()).applyMatrix4(sm.skeleton.boneInverses[iH]);
  const xN = bpos(iN).x, xS = bpos(iS).x, ch = uvPos(sm, M, 511, 500), xC = ch ? ch.x : xN + 6, br = uvPos(sm, M, 476, 252), xB = br ? br.x : xC + 11;
  const V3 = THREE.Vector3, T0 = new V3(), Mi = M.clone().invert(), pos = [], nor = [], uvs = [], col = [], sI = [], sW = [], idx = [], GV = new V3(-1, 0, 0), NB = new V3();
  const tang = (v, n) => v.addScaledVector(n, -v.dot(n));
  const skinW = x => { if (x >= xC + 1) return [iH, 1, iN, 0]; if (x >= xN) { const t = (x - xN) / (xC + 1 - xN); return [iH, t, iN, 1 - t]; } if (x >= xS) { const t = (x - xS) / (xN - xS); return [iN, t, iS, 1 - t]; } return [iS, 1, iN, 0]; };
  /* 髮片的法線：頭上用「離頭中心」的方向，下巴以下用「離身體中心線」的水平方向（整片頭髮的光影連續，不會一段一段） */
  const nrm = (p, out) => { out.subVectors(p, F.c).normalize(); const ax = F.axis(p.x); NB.set(0, p.y - ax[0], p.z - ax[1]); const bl = NB.length(); if (bl > 1e-3) NB.multiplyScalar(1 / bl); else NB.set(0, 0, 1); const w = sst(xC - 3, xC + 5, p.x); return out.multiplyScalar(w).addScaledVector(NB, 1 - w).normalize(); };
  /* 一綹：沿著路徑的一片髮片（根部窄一點、髮尾收細） */
  const card = (pts, w, u0, u1, colAt) => {
    const L = pts.length; if (L < 3) return; let o0 = -1, acc = 0; const tot = pts.reduce((s, p, i) => s + (i ? p.distanceTo(pts[i - 1]) : 0), 0), d = new V3(), n = new V3(), s = new V3();
    for (let i = 0; i < L; i++) { if (i) acc += pts[i].distanceTo(pts[i - 1]); const t = acc / tot; d.subVectors(pts[Math.min(L - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); nrm(pts[i], n); n.addScaledVector(d, -n.dot(d)).normalize(); s.crossVectors(d, n).normalize();
      const ww = w * (0.6 + 0.4 * sst(0, 0.1, t)) * (1 - 0.4 * sst(0.7, 1, t)) * 0.5, c = colAt(acc, t), sw = skinW(pts[i].x);
      for (const sg of [1, -1]) { V.copy(pts[i]).addScaledVector(s, sg * ww).applyMatrix4(Mi); pos.push(V.x, V.y, V.z); V2.copy(n).transformDirection(Mi); nor.push(V2.x, V2.y, V2.z); uvs.push(sg > 0 ? u0 : u1, 1 - t); col.push(c[0], c[1], c[2]); sI.push(sw[0], sw[2], 0, 0); sW.push(sw[1], sw[3], 0, 0); }
      const a = pos.length / 3 - 2; if (o0 >= 0) idx.push(o0, a + 1, o0 + 1, o0, a, a + 1); o0 = a; } // 正面朝外（雙面材質的背面會把法線翻過去：反了的話頭頂朝上的髮片全部變黑）
  };
  /* 一根的路徑：頭頂那段照梳的方向（從分線往兩邊、稍微往後）貼著頭皮走，過了頭最寬的地方就照重力往下垂；碰到頭、脖子、肩膀、胸口就推回外面 off 公分 */
  if (o.collar) { const x0 = xN - 2.5, x1 = xC + 1.2; F.ext = x => x > x0 && x < x1 ? 1.4 : 0; } // 高領：頭髮從領子外面垂
  const faceW = o.faceW || 6.6, offAt = (off0, x) => off0 * (0.35 + 0.65 * sst(F.c.x + 6, F.c.x - 2, x)) * (1 + 0.6 * sst(xC, xC - 22, x)); // 頭頂貼著頭皮，越往下越蓬一點
  /* 一根的路徑分兩段：
     1. 貼著頭皮照梳的方向走（前半從分線往兩邊、額頭那段一定往旁邊、後腦往下），走到頭皮變陡（頭最寬的地方）為止；
     2. 從那裡直直往下垂：每個高度只往「水平」方向推開（頭的部分從頭中心往外、下巴以下往前或往後），讓它在頭、肩膀、胸口、背的外面；
        推開的量先往上做斜坡（碰到肩膀之前就慢慢往前移，不會一下子折過去），過了之後慢慢回來（直直垂，不往身體裡包）。 */
  const partZ = o.part || 0, yA = F.c.y + 7, yB = F.c.y - (o.crownB || 3.5), field = (q, out) => { const py = Math.max(yB, Math.min(yA, q.y)); out.set(-0.12 - 0.5 * sst(F.c.x + 2, F.c.x - 4, q.x), Math.min(0, q.y - py), q.z - partZ); if (Math.abs(out.z) < 0.05 && Math.abs(out.y) < 0.05) out.z = 0.05; if (q.y > F.c.y + 1 && Math.abs(q.z) < (o.faceW || 6.6) + 0.5 && q.x > xB - 5) out.x = 0.02; return out; }; // 額頭前面：只往兩邊梳（不往下蓋到臉上） // 主要長髮梳的方向：分線（前面）往兩邊、頭頂旋（後面）往外往下
  const snap = (q, off) => { for (let k = 0; k < 3; k++) { const s = F.sd(q.x, q.y, q.z); if (Math.abs(s - off) < 0.05) break; F.grad(q, T0); q.addScaledVector(T0, off - s); } return q; };
  const grow = (p0, comb, off0, ex, o2) => {
    const pts = [], p = snap(p0.clone(), offAt(off0, p0.x) * 0.15), d = new V3(), n = new V3(); let len = 0; // 髮根從頭皮裡長出來（前 3 公分慢慢浮到該有的高度），髮片的開頭藏在別的頭髮底下
    if (o2.back) { const q = p.clone(); for (let i = 0; i < o2.back; i++) { F.grad(q, n); (o2.field ? field(q, d) : d.copy(comb)).negate(); tang(d, n); if (d.lengthSq() < 1e-4) break; d.normalize(); const nq = q.clone().addScaledVector(d, 0.7); snap(nq, offAt(off0, nq.x) * 0.15); if (nq.x < q.x - 0.05 || F.sdHead(nq.x, nq.y, nq.z) > 1.5) break; q.copy(nq); if (Math.abs(q.z - partZ) < 0.25 && q.y > yB) break; } p.copy(q); } // 頭頂、前半：髮根退回分線（不然頭頂一撮撮的髮根冒出來，看起來亂）
    pts.push(p.clone());
    for (let i = 0; i < (o2.walk || 40); i++) { // 1. 頭皮上
      F.grad(p, n); const face = p.y > F.c.y + 1 && Math.abs(p.z) < faceW && p.x > xB - 4 && !o2.noFace && !o2.field; if (o2.field) field(p, d); else d.copy(face ? o2.faceComb || comb : comb); tang(d, n); if (d.lengthSq() < 1e-4) break; d.normalize();
      if (!face && (d.x < -0.8 || n.x < -0.15 || F.sdHead(p.x, p.y, p.z) > offAt(off0, p.x) + 1.2)) break; if (p.x < ex) return pts; // 離開頭了（到脖子、肩膀）就改成往下垂，不沿著肩膀走
      const t0 = p.clone().addScaledVector(d, o2.step || 1), pq = t0.clone(); snap(pq, offAt(off0, pq.x) * (0.15 + 0.85 * sst(0, o2.field ? 10 : 3, len + (o2.step || 1)))); /* 從分線梳過來的：頭頂貼著頭皮（平順），越往下越蓬 */ if (pq.distanceTo(t0) > 2) break; p.copy(pq); len += o2.step || 1; pts.push(p.clone()); // 吸到頭皮上跳太遠（頭底下沒有資料）就停，不要甩出一條
    }
    const x0 = p.x, y0 = p.y, z0 = p.z, st = o2.dstep || 1.2, N = Math.max(2, Math.ceil((x0 - ex) / st)), O = [], ZZ = []; // 2. 往下垂：每個高度要往水平方向推多少（向量）
    for (let i = 0; i <= N; i++) { const x = x0 - i * st, zz = z0 + Math.sign(z0 || 1) * (o2.fan || 0) * (x0 - x); ZZ.push(zz); let dy, dz;
      if (x > xC - 2 || !o2.fb) { dy = y0 - F.c.y; dz = zz; } else { dy = o2.fb; dz = Math.sign(zz || 1) * 0.12; } const l = Math.hypot(dy, dz) || 1; dy /= l; dz /= l;
      const off = offAt(off0, x); let need = 0; if (i && F.sd(x, y0, zz) < off) { let a = 0, b = 28; if (F.sd(x, y0 + dy * b, zz + dz * b) < off) need = b; else { for (let k = 0; k < 11; k++) { const m = (a + b) / 2; if (F.sd(x, y0 + dy * m, zz + dz * m) >= off) b = m; else a = m; } need = b; } }
      O.push([dy * need, dz * need]); }
    const ramp = (i, j, sl) => { const A = O[i], B = O[j], la = Math.hypot(A[0], A[1]), lb = Math.hypot(B[0], B[1]); if (lb - sl * st > la) { const k = (lb - sl * st) / lb; O[i] = [B[0] * k, B[1] * k]; } };
    for (let i = N - 1; i >= 1; i--) ramp(i, i + 1, 0.9); // 往上做斜坡：碰到肩膀之前就慢慢移過去
    for (let i = 2; i <= N; i++) ramp(i, i - 1, 0.12); // 過了以後慢慢回來
    const wv = rnd() * 6.28, wa = o2.wave || 0;
    for (let i = 1; i <= N; i++) { const t = Math.min(1, i / 3); pts.push(new V3(x0 - i * st, y0 + O[i][0] * t + Math.sin(wv + i * 0.35) * wa * 0.5, ZZ[i] + O[i][1] * t + Math.cos(wv + i * 0.3) * wa)); }
    return pts.filter((pp, i) => i % 2 === 0 || i === pts.length - 1 || pp.x > xC - 2); // 直直垂下來那段點少一半
  };
  const c0 = o.c0, c1 = o.c1, root = o.root || c0, nMain = phone ? Math.round(o.n * 0.55) : o.n, endX = o.endX, rl = o.rootLen || 4;
  for (let k = 0, got = 0; k < nMain * 4 && got < nMain; k++) { // 主要的長髮
    const s = pick(), dz = s.p.z - partZ, side = Math.sign(dz) || 1; if (Math.abs(dz) < 0.3 && s.n.x > 0.3 && s.p.y > F.c.y - 3) continue; /* 分線（前面到頭頂）露出一點頭皮 */ if (s.p.y > F.c.y + 2 && Math.abs(dz) < 1.6 && s.n.x < 0.7) continue; // 額頭正中間的髮際：往兩邊梳的方向是零，會皺成一團蓋在瀏海上
    const fw = sst(F.c.y - 4, F.c.y + 1, s.p.y), comb = new V3(-0.2 - 0.8 * (1 - fw), -0.35 * fw - 0.25 * (1 - fw), side * (fw + 0.12 * (1 - fw))).normalize(); // 前半往兩邊梳、後腦直接往下
    const layer = got++ % 3, off = 0.3 + layer * (o.vol || 0.35) + rnd() * 0.25, fb = s.p.y > F.c.y - (o.frontY === undefined ? 1 : o.frontY) ? 1 : -1, ex = endX + rj(6) + (fb > 0 ? 2 : -2);
    const pts = grow(s.p, comb, off, ex, { fb, faceComb: new V3(-0.15, -0.1, side), fan: o.fan || 0.03, wave: 0.25, field: true, back: s.n.x > 0.15 ? 40 : 0 });
    if (pts.some(q => q.y > F.c.y + 2.5 && ((q.x < xB - 4 && q.x > xC - 2 && Math.abs(q.z) < faceW - 0.5) || (q.x < xB + 2.2 && q.x >= xB - 4 && Math.abs(q.z) < 3.2)))) { got--; continue; } // 會垂到臉前面（擋住五官）、或皺在額頭中間（蓋住瀏海）的那綹不要
    const tone = 0.9 + rnd() * 0.16 - layer * 0.05, w = (o.w || 2.4) * (0.75 + rnd() * 0.5), u0 = rnd() * 0.36, u1 = u0 + 0.24 + rnd() * 0.02;
    card(pts, w, u0, u1, (cm, t) => { const r = sst(rl, rl + 5, cm); return [0, 1, 2].map(j => (root[j] + (c0[j] - root[j]) * r + (c1[j] - c0[j]) * sst(0.3, 1, t) * 0.8 * r) * tone); });
    if (got % 60 === 0) yield;
  }
  yield;
  const P1 = idx.length;
  if (o.bangs) { const nb = phone ? Math.round(o.bangs * 0.6) : o.bangs, NB2 = Math.ceil(nb / 2), bin = new Uint8Array(NB2 + 1); // 空氣瀏海：中分、細細一綹一綹（平均排滿額頭、看得到額頭），中間到眉毛、兩邊長到顴骨、往外撇
    for (let k = 0, got = 0; k < 30000 && got < nb; k++) {
      const s = pick(), dz = s.p.z - partZ, side = Math.sign(dz) || 1, ez = Math.abs(dz); if (s.h > 18 || s.h < 3 || s.p.y < F.c.y || ez < 0.4 || ez > faceW) continue;
      const bi2 = Math.floor((dz + faceW) / (2 * faceW) * NB2); if (bin[bi2] >= 2) continue; bin[bi2]++; got++;
      const ex = xB + 0.4 - sst(3, 6.4, ez) * 4.5 + rj(0.8), pts = grow(s.p, new V3(0, 1, side * 0.12), 0.35 + rnd() * 0.4, ex, { noFace: true, step: 0.6, dstep: 0.6, fan: 0.12 * Math.pow(ez / faceW, 2), wave: 0.05 });
      const u0 = 0.63 + rnd() * 0.26; card(pts, 1.0 + rnd() * 0.5, u0, u0 + 0.1, (cm, t) => { const r = 0.45 + 0.55 * sst(0.3, 1.8, cm); return [0, 1, 2].map(j => (root[j] + (c0[j] - root[j]) * r) + (c1[j] - c0[j]) * 0.6 * t); }); // 瀏海不要深色髮根（照片裡瀏海是淺棕色、透透的）
    } }
  if (o.sweep) for (let k = 0, got = 0; k < 20000 && got < (phone ? Math.round(o.sweep * 0.6) : o.sweep); k++) { // 側分的前髮（王芳）：從分線往右邊斜斜蓋過額頭上緣（在眉毛上面），到太陽穴再順著臉旁垂下來，額頭不會整片露出來
    const s = pick(), dz = s.p.z - partZ; if (s.h > 30 || s.h < 2 || s.p.y < F.c.y + 1 || dz > 1.2 || dz < -2.2) continue; got++;
    const pts = grow(s.p, new V3(-0.22, 0.25, -1), 0.45 + rnd() * 0.5, xC - 1 + rj(4), { noFace: true, step: 0.7, fan: 0.06, wave: 0.15, walk: 60 });
    if (pts.some(q => q.x < xB + 0.6 && q.y > F.c.y + 2.5 && Math.abs(q.z) < faceW - 0.8)) { got--; continue; } // 不能蓋到眉毛、眼睛
    const tone = 0.95 + rnd() * 0.12, u0 = rnd() * 0.36; card(pts, 1.3 + rnd() * 0.8, u0, u0 + 0.2, (cm, t) => c0.map((v, j) => (v + (c1[j] - v) * (0.25 + 0.5 * t)) * tone));
  }
  const P2 = idx.length;
  if (o.wisp) for (let k = 0, got = 0; k < 8000 && got < o.wisp * 2; k++) { // 垂在臉旁邊的幾綹（王芳）：從太陽穴往外、往下垂在臉頰外側，不擋眼睛
    const sd = got % 2 ? 1 : -1, s = pick(); if (s.h > 22 || s.p.y < F.c.y || s.p.z * sd < 5.0 || s.p.z * sd > 6.6) continue; got++;
    const pts = grow(s.p, new V3(-0.3, 0.45, sd * 0.85), 0.8 + rnd() * 0.5, xC - 2 + rj(5), { noFace: true, step: 0.8, fan: 0.12, wave: 0.2 });
    const u0 = rnd() * 0.36; card(pts, 0.6 + rnd() * 0.3, u0, u0 + 0.12, (cm, t) => c0.map((v, j) => v + (c1[j] - v) * (0.15 + 0.4 * t))); // 密的那一格、顏色跟旁邊頭髮一樣深（稀的那格在臉旁邊會變成一塊灰灰的）
  }
  const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G2.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G2.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); G2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  G2.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4)); G2.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4)); G2.setIndex(idx); G2.computeBoundingSphere();
  const mat = PP().hairMat(hairCardTex()); mat.vertexColors = true; { const ob = mat.onBeforeCompile, K = new THREE.Vector3(0.6, o.gloss || 0.26, 0.45); mat.onBeforeCompile = function (sh, r) { ob.call(this, sh, r); sh.uniforms.hairK = { value: K }; }; } // 髮絲高光強一點（有光澤）
  const hm = new THREE.SkinnedMesh(G2, mat); hm.name = 'RN_hair'; hm.userData.rnHair = idx.length / 3; hm.userData.parts = [P1, P2, idx.length]; hm.userData.dbg = { c: F.c.toArray().map(v => +v.toFixed(1)), xC, xN, xS, xB }; hm.frustumCulled = false; hm.castShadow = true; hm.bind(sm.skeleton, sm.bindMatrix);
  const par = sm.parent; par.add(hm); par.children.splice(par.children.indexOf(hm), 1); par.children.unshift(hm); // 放在最前面：別的程式「最後一個蒙皮網格＝身體」
  return { hm, F, xC, xN, xB, xS, M };
}
function longHair(...a) { const it = longHairGen(...a); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
/* ---------- 成蓉的高領毛衣：脖子上一圈針織領子 ----------
   照脖子的形狀（身體切片）做一圈羅紋針織筒：前面低（在下巴底下）、後面高，上面三分之一是反折的一圈比較厚，下緣張開插進肩膀的毛衣裡；
   蒙皮在脖子、胸口的骨頭上（轉頭、彎腰跟著動）。長髮從領子外面垂下來（longHair 的 o.collar 把領子算成身體的一部分）。 */
let KTEX = null;
function knitTex() {
  if (KTEX) return KTEX; const W = 128, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < W; i++) { const rib = Math.pow(0.5 + 0.5 * Math.cos(i / W * TAU2 * 8), 0.7); for (let j = 0; j < H; j += 2) { const st = 0.5 + 0.5 * Math.sin((j / 4 + (i % 16 < 8 ? 0 : 1)) * Math.PI), v = (185 + rib * 45 + st * 10 + (rnd() - 0.5) * 24) | 0; x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(i, j, 1, 2); } } // 羅紋（直條）＋一針一針的小起伏、混紡的雜色
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return (KTEX = t);
}
function turtleneck(sm, lh, o) {
  const F = lh.F, { xC, xN } = lh, sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, Mi = lh.M.clone().invert();
  const iN = boneIdx(sm, 'Bip01_Neck'), iS = boneIdx(sm, 'Bip01_Spine2') >= 0 ? boneIdx(sm, 'Bip01_Spine2') : boneIdx(sm, 'Bip01_Spine1'), xS = lh.xS;
  const NR = 22, NA = 56, x0 = xN - 2.5, xTf = xC - 2.2, xTb = xC + 1.2, q = 3.2, pos = [], uv = [], sI = [], sW = [], idx = [], P = new THREE.Vector3();
  for (let r = 0; r <= NR; r++) { const t = r / NR; for (let k = 0; k <= NA; k++) { const ph = k / NA * TAU2, cs = Math.cos(ph), sn = Math.sin(ph), xt = xTb + (xTf - xTb) * (0.5 + 0.5 * cs) ** 1.5, xb = x0 - 5 * (0.5 + 0.5 * cs) ** 1.5, x = xb + (xt - xb) * t; // 前面上緣低（下巴底下）、下緣也低（蓋到胸口）
    const sl = F.slice(Math.max(x, xN + 2.5)), wid = 1 + Math.max(0, xN + 2.5 - x) * 0.03, off = 0.5 + 0.6 * sst(0.52, 0.66, t) - 0.45 * sst(0.9, 1, t) + 1.1 * (1 - sst(0, 0.3, t)) + (o.loose || 0); // 反折那圈厚一點、上緣收圓、下緣張開
    const u = Math.sign(cs) * Math.abs(cs) ** (2 / q), v = Math.sign(sn) * Math.abs(sn) ** (2 / q); P.set(x, sl[0] + (sl[2] * wid + off) * u, sl[1] + (sl[3] * wid + off) * v);
    for (let it = 0; it < 6 && F.sdHead(P.x, P.y, P.z) < 0.35; it++) { P.y += cs * 0.3; P.z += sn * 0.3; } // 下巴、下顎底下：往外讓開
    V.copy(P).applyMatrix4(Mi); pos.push(V.x, V.y, V.z); uv.push(k / NA * 7, t * 2.2 + (t > 0.6 ? 0.5 : 0));
    const w = x >= xN ? 1 : Math.max(0, 1 - (xN - x) / (xN - xS)); sI.push(iN, iS, 0, 0); sW.push(w, 1 - w, 0, 0);
    if (r && k) { const a = r * (NA + 1) + k, b = a - 1, c = a - (NA + 1), d = c - 1; idx.push(d, c, a, d, a, b); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.SkinnedMesh(g, new THREE.MeshLambertMaterial({ map: knitTex(), color: o.color || 0xa09e99, side: THREE.DoubleSide })); m.name = 'RN_collar'; m.userData.rnHair = 1; m.castShadow = true; m.frustumCulled = false; m.bind(sm.skeleton, sm.bindMatrix);
  const par = sm.parent; par.add(m); par.children.splice(par.children.indexOf(m), 1); par.children.unshift(m); return m;
}
/* ---------- 王芳的草莓髮夾（照片）：藍白格子的長條彈簧夾，一端一顆紅草莓（黃色小籽、綠色蒂頭） ---------- */
function strawberryClip(lh, o) {
  const F = lh.F, d = new THREE.Vector3(...o.dir).normalize(), P = F.c.clone(); let k = 0; while (F.sdHead(P.x, P.y, P.z) < (o.lift || 1.5) && k++ < 200) P.addScaledVector(d, 0.1);
  const n = F.grad(P, new THREE.Vector3()), tb = new THREE.Vector3(...o.along); tb.addScaledVector(n, -tb.dot(n)).normalize(); const bn = new THREE.Vector3().crossVectors(n, tb).normalize();
  const g = new THREE.Group(), cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
  const gingham = cv(64, 16, (x, w, h) => { x.fillStyle = '#f4f6fa'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(52,96,190,0.55)'; for (let i = 0; i < w; i += 8) x.fillRect(i, 0, 4, h); for (let j = 0; j < h; j += 8) x.fillRect(0, j, w, 4); });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 1.2), new THREE.MeshStandardMaterial({ map: gingham, roughness: 0.55 })), R = new THREE.Matrix4().makeBasis(tb, n, bn);
  bar.quaternion.setFromRotationMatrix(R); bar.position.copy(P).addScaledVector(n, 0.12); g.add(bar);
  const berryT = cv(128, 128, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9e0d14'); gr.addColorStop(0.45, '#d8212b'); gr.addColorStop(1, '#e8414a'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    for (let j = 10; j < h - 6; j += 13) for (let i = ((j / 13) % 2) * 8; i < w; i += 16) { x.fillStyle = '#f2d56a'; x.beginPath(); x.ellipse(i, j, 1.6, 2.6, 0, 0, TAU2); x.fill(); x.fillStyle = 'rgba(90,0,0,0.35)'; x.beginPath(); x.ellipse(i, j + 2.5, 2.4, 1.2, 0, 0, TAU2); x.fill(); } }); // 一顆顆黃色小籽，下面一點小凹影
  const prof = [[0.02, -1.25], [0.35, -1.05], [0.66, -0.62], [0.86, -0.1], [0.92, 0.3], [0.8, 0.62], [0.48, 0.82], [0.02, 0.86]].map(p => new THREE.Vector2(p[0], p[1]));
  const berry = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), new THREE.MeshStandardMaterial({ map: berryT, roughness: 0.32 })), up = tb.clone().negate().addScaledVector(n, 0.35).normalize(); // 草莓尖朝外
  berry.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), up); berry.scale.setScalar(o.size || 1.15); berry.position.copy(P).addScaledVector(tb, -2.75).addScaledVector(n, 0.55); g.add(berry);
  const leafM = new THREE.MeshStandardMaterial({ color: 0x2f7a2c, roughness: 0.6 }), top = berry.position.clone().addScaledVector(up, -0.9 * (o.size || 1.15));
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU2, lf = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), leafM), dirL = new THREE.Vector3().addScaledVector(n, Math.cos(a)).addScaledVector(bn, Math.sin(a)).addScaledVector(up, 0.35).normalize();
    lf.scale.set(0.5, 0.08, 0.22); lf.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dirL); lf.position.copy(top).addScaledVector(dirL, 0.42); g.add(lf); } // 蒂頭：五片葉子
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.45, 6), leafM); stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up.clone().negate()); stem.position.copy(top).addScaledVector(up, -0.2); g.add(stem);
  g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g;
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
      if (D.round && V.x < 5 && V.y > -2) { const k2 = Math.min(1, (5 - V.x) / 6); V.x += D.round * k2 * 0.8; V.z *= 1 + D.round * 0.12 * k2 * Math.min(1, Math.abs(V.z) / 3); } // 下巴短一點、圓一點（成蓉的圓臉）
      if (D.cheek && V.x < 9.5 && V.y > -4) { const k = Math.min(1, (9.5 - V.x) / 7) * Math.min(1, (V.y + 4) / 6); V.z *= 1 + (D.cheek - 1) * k * (D.cheek < 1 ? Math.min(1, Math.max(0, Math.abs(V.z) - 4) / 2) : 1); if (D.cheek > 1) { V.y += (D.cheek - 1) * 6 * k * Math.max(0, 1 - Math.abs(V.z) / 6) * 0.3; if (V.x < 3) V.x -= (D.cheek - 1) * 6 * k * 0.4; } } // 小於 1＝下顎、臉頰往內收（嘴巴附近不動）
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
function loadTex(url) { return new Promise(res => { new THREE.TextureLoader().load(url + '?v=3', t => { t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; res(t); }, undefined, () => res(null)); }); }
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
      const df = o.nd ? [0, 0, 0] : ms.map((v, q) => (md[q] - v) / Math.max(1, nb)); // nd：不補色差（目的地邊緣是很暗的縫線時）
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
/* 把胸口一塊的法線抹平：外套翻領的邊在毛衣上會被照出一條條亮線（毛衣本來沒有翻領） */
function smoothNormals(g, o) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, nv = P.length / 3, R = o.r || 3, sel = [], H = new Map(), key = (a, b, c) => a + ',' + b + ',' + c;
  for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (z > o.z0 && z < o.z1 && y < o.y1 && Math.abs(x) < o.x) { sel.push(i); const k = key(Math.floor(x / R), Math.floor(y / R), Math.floor(z / R)); if (!H.has(k)) H.set(k, []); H.get(k).push(i); } }
  const B = N.slice();
  for (const i of sel) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / R), cy = Math.floor(y / R), cz = Math.floor(z / R); let a = 0, b = 0, c = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const L = H.get(key(cx + dx, cy + dy, cz + dz)); if (L) for (const j of L) { const d = Math.hypot(x - P[j * 3], y - P[j * 3 + 1], z - P[j * 3 + 2]); if (d < R) { const w = 1 - d / R; a += B[j * 3] * w; b += B[j * 3 + 1] * w; c += B[j * 3 + 2] * w; } } }
    const l = Math.hypot(a, b, c) || 1; N[i * 3] = a / l; N[i * 3 + 1] = b / l; N[i * 3 + 2] = c / l; }
  g.attributes.normal.needsUpdate = true;
}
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
  if (D.fix) { yield; fixBody(av, D.fix); } // 改貼圖另外一格
  if (D.smoothN) { yield; smoothNormals(av.geo, D.smoothN); }
  if (D.bib !== undefined && av.mats[5]) { av.mats[5].dispose(); av.mats[5] = new THREE.MeshLambertMaterial({ color: D.bib }); } // 原本 POLO 衫 V 領露出的胸口 → 跟上衣一樣黑（照片是圓領 T 恤）
  yield;
  if (D.glasses) { const gl = glasses(sm, M, pts); if (gl) acc.add(gl); }
  if (D.earbud) for (const s of [1, -1]) { const eb = earbud(sm, M, s); if (eb) acc.add(eb); } // 兩耳都有
  yield;
  const phone = !!(G.touch && G.touch.on);
  if (D.hair && D.hair.style === 'long') { const lh = yield* longHairGen(av, sm, M, D.face, Object.assign({ collar: !!D.collar }, D.hair), phone); if (lh) { av.rnHairM = lh.hm; av.rnExtra = [];
    if (D.collar) av.rnExtra.push(turtleneck(sm, lh, D.collar));
    if (D.clip) acc.add(strawberryClip(lh, D.clip)); } }
  else if (D.hair) { const hr = hair(sm, M, D.face, phone ? Object.assign({}, D.hair, { n: Math.round(D.hair.n * 0.5) }) : D.hair); if (hr) acc.add(hr); } // 手機：髮絲少一半
  if (acc.children.length) { av.fbx.getObjectByName('Bip01_Head').add(acc); av.rnAcc = acc; }
  if (faceTex) { av.mats[1].map = faceTex; av.mats[1].needsUpdate = true; av.made.push(faceTex); }
  const prev = RN.av[id] || pp.avs[av.name]; pp.avs[av.name] = av; pp.pool[av.name] = []; RN.av[id] = av; RN.built++;
  if (prev && prev !== av) { for (const n of Object.values(RN.npc)) if (n && n.h && n.h.avFix === prev.name && n.h.sk) pp.release(n.h); dropAv(prev); }
  return av;
}
RN.build = function (id, faceTex) { const it = steps(id, faceTex); let r = it.next(); while (!r.done) r = it.next(); const av = r.value || null; if (av && !faceTex) loadTex(DEF[id].tex).then(t => { if (t && RN.av[id] === av) { av.mats[1].map = t; av.mats[1].needsUpdate = true; av.made.push(t); } }); return av; }; // 一次組完（測試用）；臉部貼圖載好再補上
function dropAv(av) { for (const m of [av.rnHairM].concat(av.rnExtra || [])) if (m) { m.geometry.dispose(); m.material.dispose(); } av.geo.dispose(); for (const m of av.mats) m.dispose(); for (const t of av.made) t.dispose(); if (av.rnAcc) av.rnAcc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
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
function clearParking(hs) { /* 真人 NPC 站的地方附近不停車：機車格 1.6 公尺內、汽車格 4 公尺內（機車停在原位上、或路邊的車被撞上人行道，跑開以後就走不回去） */
  const P = E.parkSpots; if (!P) return;
  for (const s of P) {
    if (s.rnChk) continue; s.rnChk = true; const R0 = s.car ? 4 : 1.6;
    for (const id in DEF) { const h = hs[id]; if (Math.hypot(s.x - h.x, s.z - h.z) > R0) continue; s.gone = true; const v = s.v;
      if (v && !v.removed && G.player.veh !== v && !v.ai && !v.mission && !v.dead && v.home0 && Math.hypot(v.x - v.home0.x, v.z - v.home0.z) < 3) E.removeVeh(v); s.v = null; break; }
  }
}
RN.tick = function (dt) {
  if (!RN.on) { for (const id in RN.npc) { const n = RN.npc[id]; if (n && !n.removed) E.removeNPC(n); RN.npc[id] = null; } return; }
  const hs = RN.homes(); if (!hs) return; const p = G.player; clearParking(hs);
  if (Object.keys(DEF).some(id => !RN.av[id]) && Math.hypot(p.x - hs.weichen.x, p.z - hs.weichen.z) < 450) buildTick(dt); // 靠近醫院才組模型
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
