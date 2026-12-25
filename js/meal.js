'use strict';
/* 吃東西看得到：
   - 買了吃的、喝的，會拿在左手（珍奶有吸管和珍珠、麵有湯和筷子、雞排裝在紙袋、香腸插在竹籤上……）。
   - 按 G（手機：吃東西按鈕）邊走邊吃：手拿到嘴邊一口一口吃，吃完東西就沒了。
   - 靠近桌椅按 E 坐下來吃：食物放到桌上，右手拿筷子（或湯匙）夾到嘴邊，碗裡的東西越吃越少；沒買東西也可以坐著休息。
   桌椅：小吃店、早餐店、飲料店門口和攤販旁邊的塑膠桌椅，還有店裡的桌子（cityb.js 產生，登記在 W.seats）。 */
(function () {
const ML = G.meal = { carry: null };
const P = () => G.player;
/* 依名稱決定拿在手上的樣子（先比對食物，最後才比對飲料，套餐以主食為準） */
const KINDS = [
  [/滷肉飯|肉燥飯|魯肉飯|白飯|味噌湯|貢丸湯|蚵仔湯|酸辣湯|玉米濃湯/, 'bowl'],
  [/蛋餅|蘿蔔糕|蚵仔煎|臭豆腐|水餃|鍋貼|小菜|滷味|牛排|鹽水雞|一盤|茶葉蛋|小點|小炒/, 'plate'],
  [/麵|湯|粄條|火鍋|豆花|冰|鴨血|排骨|關東煮/, 'bowl'],
  [/便當|飯|丼|燒臘|套餐/, 'bento'],
  [/雞排|鹽酥雞|甜不辣|薯條|炸/, 'bag'],
  [/香腸|串|烤肉|大腸/, 'skewer'],
  [/飯糰|三明治|吐司|漢堡|可頌|麵包|包子|饅頭|刈包|蔥油餅|車輪餅|潤餅/, 'wrap'],
  [/啤酒/, 'can'],
  [/奶茶|珍珠|紅茶|綠茶|冬瓜|檸檬|四季春|豆漿|奶|咖啡|拿鐵|可樂|飲料|果汁|汽水|礦泉水|運動飲料|水$/, 'cup'],
];
ML.kindOf = name => { for (const [re, k] of KINDS) if (re.test(name)) return k; return 'plate'; };
const DRINK = { cup: 1, can: 1 };

/* ---------- 食物模型（大小都照真實比例，單位公尺；原點在手握的位置或碗底中心） ---------- */
const mat = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0 }, o || {}));
const M = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); parent.add(o); return o; };
const PROTO = {}, CH = {};
function lathe(pts, seg) { return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 20); }
function build(kind, name) {
  const g = new THREE.Group(); g.userData.kind = kind; let food = null;
  if (kind === 'cup') { // 手搖飲：透明杯、封膜、粗吸管、杯底的珍珠、杯身的貼紙
    const tea = /珍珠|奶茶|奶|拿鐵/.test(name) ? 0xc9a27a : /紅茶|四季春|綠茶|冬瓜|檸檬/.test(name) ? 0xc8862a : /咖啡/.test(name) ? 0x4a2a14 : /可樂|汽水/.test(name) ? 0x3a1a0a : /豆漿/.test(name) ? 0xf0e6cc : 0xd8c8a0;
    M(lathe([[0, 0], [0.032, 0], [0.042, 0.15], [0.043, 0.152], [0, 0.152]]), mat(0xffffff, { transparent: true, opacity: 0.35, roughness: 0.1 }), 0, -0.07, 0, g);
    food = M(lathe([[0, 0.002], [0.031, 0.002], [0.04, 0.13], [0, 0.13]]), mat(tea, { roughness: 0.3 }), 0, -0.07, 0, g);
    if (/珍珠/.test(name)) for (let k = 0; k < 14; k++) M(new THREE.SphereGeometry(0.0055, 6, 4), mat(0x1a0e08, { roughness: 0.2 }), Math.cos(k * 2.3) * 0.02 * (k % 3) / 2, -0.063 + Math.floor(k / 5) * 0.009, Math.sin(k * 2.3) * 0.02 * (k % 3) / 2, g);
    M(new THREE.CylinderGeometry(0.0435, 0.0435, 0.002, 20), mat(0xe8f4ff, { transparent: true, opacity: 0.7 }), 0, 0.083, 0, g);
    M(new THREE.CylinderGeometry(0.0425, 0.039, 0.045, 20, 1, true), mat(0xffffff, { side: THREE.DoubleSide }), 0, 0.0, 0, g).material.color.setHex([0xd84a3a, 0x2a8a5a, 0x3a6ab8, 0xe8b830][name.length % 4]);
    const st = M(new THREE.CylinderGeometry(0.0055, 0.0055, 0.22, 8), mat([0xe84a6a, 0x3a9ad8, 0x2ab86a][name.length % 3], { roughness: 0.3 }), 0.012, 0.11, 0, g); st.rotation.z = -0.12;
  } else if (kind === 'can') {
    M(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 18), mat(0x2a7a3a, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0, g); M(new THREE.CylinderGeometry(0.03, 0.033, 0.008, 18), mat(0xc8ccd0, { metalness: 0.9, roughness: 0.2 }), 0, 0.064, 0, g);
    M(new THREE.CylinderGeometry(0.0335, 0.0335, 0.04, 18, 1, true), mat(0xf0e8d0), 0, 0.01, 0, g);
  } else if (kind === 'bowl') { // 碗：湯、麵條、肉片、蔥花，筷子靠在碗邊
    const soup = /豆花/.test(name) ? 0xf2e6c8 : /冰/.test(name) ? 0xffe08a : /牛肉|麻辣|鴨血|排骨/.test(name) ? 0x8a3a14 : 0xc89a5a;
    M(lathe([[0, 0], [0.04, 0], [0.042, 0.005], [0.075, 0.06], [0.078, 0.065], [0.072, 0.064], [0.038, 0.009], [0, 0.009]], 24), mat(/冰|豆花/.test(name) ? 0xf4f4f4 : 0xf2efe6, { roughness: 0.25 }), 0, 0, 0, g);
    food = new THREE.Group(); food.position.y = 0.05; g.add(food);
    M(new THREE.CylinderGeometry(0.068, 0.068, 0.004, 24), mat(soup, { roughness: 0.15 }), 0, 0, 0, food);
    if (/麵|粄條/.test(name)) for (let k = 0; k < 10; k++) { const t = M(new THREE.TorusGeometry(0.02 + (k % 3) * 0.008, 0.0028, 4, 14, Math.PI * 1.2), mat(/粄條|米/.test(name) ? 0xf4f0e6 : 0xe8c878, { roughness: 0.4 }), Math.cos(k * 1.7) * 0.025, 0.004, Math.sin(k * 1.7) * 0.025, food); t.rotation.set(Math.PI / 2, 0, k); }
    if (/飯/.test(name)) { M(new THREE.SphereGeometry(0.06, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfbfbf6, { roughness: 0.8 }), 0, -0.012, 0, food).scale.y = 0.55; M(new THREE.CylinderGeometry(0.04, 0.05, 0.01, 12), mat(0x5a2a10, { roughness: 0.4 }), 0, 0.018, 0, food); }
    if (/冰/.test(name)) { M(new THREE.SphereGeometry(0.07, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfff6e0, { roughness: 0.9 }), 0, -0.004, 0, food); for (let k = 0; k < 8; k++) M(new THREE.BoxGeometry(0.018, 0.018, 0.018), mat(0xffa21a, { roughness: 0.3 }), Math.cos(k) * 0.035, 0.03 + (k % 2) * 0.012, Math.sin(k) * 0.035, food); }
    for (let k = 0; k < 3 && /牛肉|排骨|麵|貢丸/.test(name); k++) M(/貢丸/.test(name) ? new THREE.SphereGeometry(0.014, 8, 6) : new THREE.BoxGeometry(0.035, 0.008, 0.025), mat(0x6a3018, { roughness: 0.5 }), Math.cos(k * 2.1) * 0.03, 0.008, Math.sin(k * 2.1) * 0.03, food);
    for (let k = 0; k < 12; k++) M(new THREE.BoxGeometry(0.005, 0.002, 0.005), mat(0x3a9a3a), Math.cos(k * 2.6) * 0.045 * (k % 4) / 3, 0.006, Math.sin(k * 2.6) * 0.045 * (k % 4) / 3, food);
  } else if (kind === 'plate') { // 盤子：主食一塊、醬汁
    M(lathe([[0, 0], [0.08, 0], [0.095, 0.012], [0.098, 0.016], [0, 0.006]], 24), mat(0xf6f4ee, { roughness: 0.2 }), 0, 0, 0, g);
    food = new THREE.Group(); food.position.y = 0.012; g.add(food);
    const col = /臭豆腐/.test(name) ? 0xc8862a : /蚵仔煎/.test(name) ? 0xd8c890 : /蛋餅/.test(name) ? 0xf0d878 : /蘿蔔糕/.test(name) ? 0xe8e0c8 : /牛排/.test(name) ? 0x5a2a14 : /餃|鍋貼/.test(name) ? 0xf0e8d0 : 0xb87a3a;
    if (/餃|鍋貼|臭豆腐/.test(name)) for (let k = 0; k < 6; k++) { const d = M(new THREE.SphereGeometry(0.02, 10, 6), mat(col, { roughness: 0.5 }), Math.cos(k * 1.05) * 0.045, 0.008, Math.sin(k * 1.05) * 0.045, food); d.scale.set(1.4, 0.6, 0.9); d.rotation.y = k; }
    else { const s = M(new THREE.CylinderGeometry(0.06, 0.065, 0.016, 20), mat(col, { roughness: 0.5 }), 0, 0.008, 0, food); s.scale.set(1, 1, 0.75); }
    M(new THREE.CylinderGeometry(0.03, 0.03, 0.002, 14), mat(/蚵仔煎/.test(name) ? 0xd8503a : 0x7a3a1a, { roughness: 0.1 }), 0.03, 0.019, 0.01, food);
  } else if (kind === 'bento') { // 便當：紙盒、白飯、主菜、滷蛋、青菜、醃蘿蔔
    M(new THREE.BoxGeometry(0.2, 0.045, 0.15), mat(0xc8a87a, { roughness: 0.9 }), 0, 0.0225, 0, g); M(new THREE.BoxGeometry(0.19, 0.002, 0.14), mat(0x8a6a4a), 0, 0.046, 0, g);
    food = new THREE.Group(); food.position.y = 0.045; g.add(food);
    M(new THREE.BoxGeometry(0.11, 0.012, 0.13), mat(0xfbfbf6, { roughness: 0.85 }), -0.04, 0.004, 0, food); M(new THREE.BoxGeometry(0.08, 0.014, 0.06), mat(0x8a4a1a, { roughness: 0.5 }), 0.05, 0.008, -0.03, food);
    M(new THREE.SphereGeometry(0.018, 10, 8), mat(0x8a5a2a), 0.06, 0.012, 0.035, food).scale.set(1, 0.8, 1.3); M(new THREE.BoxGeometry(0.04, 0.008, 0.03), mat(0x3a8a3a), 0.02, 0.006, 0.04, food); M(new THREE.BoxGeometry(0.02, 0.006, 0.02), mat(0xf0d030), -0.06, 0.012, 0.04, food);
  } else if (kind === 'bag') { // 紙袋裡的雞排，竹籤
    M(new THREE.BoxGeometry(0.11, 0.17, 0.035), mat(0xf2ece0, { roughness: 0.95 }), 0, 0, 0, g); M(new THREE.BoxGeometry(0.112, 0.03, 0.036), mat(0xd84a2a), 0, -0.04, 0, g);
    food = M(new THREE.BoxGeometry(0.1, 0.09, 0.02), mat(0xc8862a, { roughness: 0.9 }), 0, 0.11, 0, g); M(new THREE.CylinderGeometry(0.002, 0.002, 0.12, 4), mat(0xd8c090), 0.03, 0.14, 0.01, g);
  } else if (kind === 'skewer') { // 竹籤上的烤香腸（有烤痕）
    M(new THREE.CylinderGeometry(0.002, 0.002, 0.2, 4), mat(0xd8c090), 0, 0.02, 0, g);
    food = M(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.014, 0.1, 4, 10) : new THREE.CylinderGeometry(0.014, 0.014, 0.12, 10), mat(0x9a2a1a, { roughness: 0.35 }), 0, 0.12, 0, g);
    for (let k = 0; k < 3; k++) M(new THREE.TorusGeometry(0.0145, 0.0015, 4, 12), mat(0x3a1008), 0, 0.09 + k * 0.03, 0, g).rotation.x = Math.PI / 2;
  } else { // wrap：飯糰、三明治、漢堡用紙包著一半
    M(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 14), mat(0xf4f0e8, { roughness: 0.9 }), 0, -0.02, 0, g);
    food = M(new THREE.SphereGeometry(0.036, 14, 10), mat(/漢堡/.test(name) ? 0xc8862a : /三明治|吐司/.test(name) ? 0xf0dca8 : 0xf6f6f0, { roughness: 0.8 }), 0, 0.03, 0, g); food.scale.set(1, 1.1, 0.9);
  }
  g.userData.food = food; g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function chopsticks() { if (!CH.g) { const g = new THREE.Group(), m = mat(0xc8a070, { roughness: 0.6 }); for (const s of [-1, 1]) { const c = M(new THREE.CylinderGeometry(0.0022, 0.0035, 0.22, 6), m, s * 0.006, 0, 0, g); c.rotation.z = s * 0.04; } CH.g = g; } return CH.g.clone(); }
ML.make = (name) => build(ML.kindOf(name), name);

/* ---------- 買到吃的：拿在手上（ui.js 的選單買完東西後呼叫） ---------- */
ML.bought = function (label, before) {
  const p = P(), name = label.replace(/（.*$/, '').replace(/^.*：/, '');
  if (p.food <= before.food + 0.5 && !(p.energy > before.energy + 0.5 && DRINK[ML.kindOf(name)])) return; // 不是吃的、喝的（藥、香油錢……）
  ML.drop(); ML.carry = { name, kind: ML.kindOf(name), prop: ML.make(name), left: 1 };
  G.scene.add(ML.carry.prop); ML.carry.prop.visible = false;
  UI.sub((DRINK[ML.carry.kind] ? '拿到' : '拿到熱騰騰的') + name + '。按 ' + (G.touch && G.touch.on ? '「吃」' : 'G') + ' 邊走邊吃，或找張桌子按 E 坐下來吃。', 3.5);
};
ML.drop = function () { const c = ML.carry; if (c && c.prop.parent) c.prop.parent.remove(c.prop); ML.carry = null; };

/* ---------- 桌椅 ---------- */
ML.nearSeat = function (x, z, maxD) { let best = null, bd = maxD * maxD; for (const s of G.world.seats || []) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd && !s.npc) { bd = d; best = s; } } return best; };
ML.sitDown = function (seat) {
  const p = P(); p.sit = { seat, t: 0, eat: 0 }; p.x = seat.x; p.z = seat.z; p.yaw = seat.yaw; p.speed = 0;
  const c = ML.carry;
  if (c) { // 食物放到桌上（座位前面）
    const fx = Math.sin(seat.yaw), fz = Math.cos(seat.yaw), d = Math.max(0.12, Math.hypot(seat.tx - seat.x, seat.tz - seat.z) - 0.25);
    c.table = { x: seat.x + fx * d, z: seat.z + fz * d, y: G.world.groundY(seat.tx, seat.tz) + (seat.tyRel || 0.75) }; c.eatT = 0; p.sit.eat = DRINK[c.kind] ? 6 : 9;
    if (!DRINK[c.kind] && c.kind !== 'skewer' && c.kind !== 'wrap' && c.kind !== 'bag') { c.sticks = chopsticks(); G.scene.add(c.sticks); }
    UI.sub('坐下來慢慢吃' + c.name + '。（按 E 或走路就會站起來）', 3);
  } else UI.sub('坐下來休息一下。（按 E 或走路就會站起來）', 2.5);
};
ML.standUp = function () { const p = P(), s = p.sit; if (!s) return; p.sit = null; const c = ML.carry; if (c && c.done) ML.drop(); if (c && c.sticks) { G.scene.remove(c.sticks); c.sticks = null; } if (c) c.table = null; };
/* 每格（main.js 在人物、路人都更新完之後呼叫） */
ML.update = function (dt) {
  const p = P(), c = ML.carry;
  if (p.sit) {
    const s = p.sit; s.t += dt; p.speed = 0; p.x = s.seat.x; p.z = s.seat.z; p.yaw = s.seat.yaw;
    if (p.energy < 100) p.energy = Math.min(100, p.energy + dt * 0.25);                                       // 坐著休息，精神慢慢回來
    if (c && !c.done) { c.eatT += dt; c.left = Math.max(0, 1 - c.eatT / s.eat); if (c.left <= 0) { c.done = true; p.energy = Math.min(100, p.energy + 3); UI.sub('吃完了，' + U.pick(['好飽。', '真好吃。', '這家下次還要來。', '滿足～']), 2.5); } }
  }
  if (p.eatWalk) { p.eatWalk.t += dt; if (c) c.left = Math.max(0, 1 - p.eatWalk.t / p.eatWalk.dur); if (p.eatWalk.t >= p.eatWalk.dur) { p.eatWalk = null; if (c) { UI.sub('吃完了。', 1.5); ML.drop(); } } }
  if (!c) return;
  const pr = c.prop, food = pr.userData.food; if (food) food.scale.y = Math.max(0.05, c.left); if (food && DRINK[c.kind]) food.scale.y = Math.max(0.03, c.left);
  // 在桌上
  if (c.table && p.sit) { pr.visible = true; pr.position.set(c.table.x, c.table.y, c.table.z); pr.rotation.set(0, p.yaw, 0); handProp(c.sticks, 'R', 0.06, true); return; }
  // 拿在左手（真人模型的手骨頭）
  pr.visible = !p.veh && ML.inHand() && !(G.fpv && G.fpv.active()); if (pr.visible) handProp(pr, 'L', DRINK[c.kind] ? 0.045 : 0.05, false);
};
/* 把東西放在手掌裡：用手骨頭和指根算出掌心位置與方向（食物直立，跟食指到小指的方向反著） */
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4();
function handProp(obj, S, off, stick) {
  if (!obj) return; const inst = G.people && G.people.active.get(P().h); if (!inst) { obj.visible = false; return; }
  const B = n => inst.inner.getObjectByName('Bip01_' + S + '_' + n), hb = B('Hand'), f1 = B('Finger1'), f2 = B('Finger2'), f4 = B('Finger4'); if (!hb || !f1 || !f4) { obj.visible = false; return; }
  inst.inner.updateMatrixWorld(true); const w = hb.getWorldPosition(_v), m2 = f2.getWorldPosition(_a), i1 = f1.getWorldPosition(_b), p4 = f4.getWorldPosition(_c);
  const z = m2.clone().sub(w).normalize(), x = p4.clone().sub(i1).normalize(), y = new THREE.Vector3().crossVectors(z, x).normalize(), palm = S === 'R' ? y : y.clone().negate();
  const pos = w.clone().lerp(m2, 0.75).addScaledVector(palm, off); obj.visible = true; obj.position.copy(pos);
  if (stick) { const up = x.clone().negate(); obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), z.clone().add(up.multiplyScalar(-0.4)).normalize()); return; } // 筷子：順著手指方向
  obj.rotation.set(0, P().yaw, 0); // 杯子、碗、盤子：保持水平端著（不會灑出來）
}
/* 按 G：邊走邊吃（或喝） */
/* 手上真的拿著食物嗎：拿日輪刀（或正在拔刀、收刀）的時候要用兩隻手，食物先收起來，刀收好再拿出來 */
ML.inHand = () => { const p = P(), w = WEAPONS[p.cur], d = G.blades && G.blades.dw; return !!ML.carry && !p.sit && !(w && w.blade) && !(d && (d.ph || d.held)); };
ML.eatWalk = function () { const p = P(), c = ML.carry; if (!c || p.sit || p.eatWalk || p.veh) return; if (WEAPONS[p.cur] && WEAPONS[p.cur].blade) G.setWeapon('fist'); /* 先把刀收起來再吃 */ p.eatWalk = { t: 0, dur: DRINK[c.kind] ? 4.5 : 6 }; UI.sub((DRINK[c.kind] ? '邊走邊喝' : '邊走邊吃') + c.name + '……', 2); };
/* 給姿勢用：0～1 的「手拿到嘴邊」程度 */
ML.bite = function () { const p = P(); const t = p.sit ? p.sit.t : p.eatWalk ? p.eatWalk.t : 0; return 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 1.6); };
})();
