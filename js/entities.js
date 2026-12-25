'use strict';
/* 特效、人物、NPC、車輛、交通 AI、警察、掉落物 */
(function () {
const W = G.world;
const E = G.ent = { N_CIV: 170, N_TRAFFIC: 55, polT: 0, tickT: 0, respawnQ: [] }; // 路上的行人（電腦版）；手機版在 touch.js 壓低
if (G.people) G.people.MAX = 30; // 人多了：近處用真人模型的人數上限也加一點（手機版 touch.js 改成 8）
const FX = G.fx = {};
let scene;

/* ================= 特效 ================= */
FX.init = function (sc) {
  scene = sc;
  const g = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  FX.mats = {
    spark: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
    blood: new THREE.MeshBasicMaterial({ color: 0x9c1010 }),
    smoke: new THREE.MeshBasicMaterial({ color: 0x3c3c3c, transparent: true, opacity: 0.5, depthWrite: false }),
    fire: new THREE.MeshBasicMaterial({ color: 0xff7a1a }),
  };
  FX.pool = []; FX.pi = 0;
  for (let i = 0; i < 200; i++) { const m = new THREE.Mesh(g, FX.mats.spark); m.visible = false; scene.add(m); FX.pool.push({ m, life: 0, vx: 0, vy: 0, vz: 0, kind: 'spark' }); }
  FX.tr = []; FX.ti = 0;
  for (let i = 0; i < 24; i++) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    const l = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xfff2b0 })); l.visible = false; l.frustumCulled = false; scene.add(l);
    FX.tr.push({ l, life: 0 });
  }
  FX.booms = []; FX.markers = [];
  FX.boomGeo = new THREE.SphereGeometry(1, 12, 8);
};
FX.part = function (x, y, z, kind, n, spd) {
  for (let i = 0; i < n; i++) {
    const p = FX.pool[FX.pi = (FX.pi + 1) % FX.pool.length];
    const up = kind === 'smoke' || kind === 'fire';
    p.kind = kind; p.m.material = FX.mats[kind]; p.m.visible = true; p.m.position.set(x, y, z);
    p.m.scale.setScalar(kind === 'smoke' ? U.rand(2.5, 5) : kind === 'fire' ? U.rand(1.5, 3.5) : 1);
    p.vx = U.rand(-1, 1) * spd; p.vz = U.rand(-1, 1) * spd; p.vy = up ? U.rand(1, 2.6) : U.rand(0.2, 1) * spd;
    p.life = kind === 'smoke' ? U.rand(0.8, 1.6) : U.rand(0.25, 0.6);
  }
};
FX.tracer = function (ax, ay, az, bx, by, bz) {
  const t = FX.tr[FX.ti = (FX.ti + 1) % FX.tr.length], a = t.l.geometry.attributes.position;
  a.setXYZ(0, ax, ay, az); a.setXYZ(1, bx, by, bz); a.needsUpdate = true; t.l.visible = true; t.life = 0.07;
};
FX.explosion = function (x, z) {
  const m = new THREE.Mesh(FX.boomGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, depthWrite: false }));
  m.position.set(x, 1.2, z); scene.add(m);
  const l = new THREE.PointLight(0xffa040, 3, 60); l.position.set(x, 4, z); scene.add(l);
  FX.booms.push({ m, l, t: 0 });
  FX.part(x, 1.2, z, 'fire', 26, 7); FX.part(x, 1.5, z, 'smoke', 16, 3); FX.part(x, 1, z, 'spark', 20, 9);
  Sfx.boom(Sfx.vol(x, z) * 1.6 + 0.1);
  const p = G.player; G.shake = Math.max(G.shake, 1.2 / (1 + U.dist(x, z, p.x, p.z) / 12));
};
FX.marker = function (x, z, color, r, beam) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.3, r > 2 ? 80 : 28, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.y = 0.75; g.add(ring);
  if (beam !== false) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 70, 8, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    b.position.y = 35; g.add(b);
  }
  g.position.set(x, 0, z); scene.add(g); FX.markers.push(g);
  return g;
};
FX.unmark = function (g) {
  if (!g) return; scene.remove(g);
  const i = FX.markers.indexOf(g); if (i >= 0) FX.markers.splice(i, 1);
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
};
FX.update = function (dt) {
  for (const p of FX.pool) {
    if (p.life <= 0) continue;
    p.life -= dt; const m = p.m;
    m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt;
    if (p.kind === 'spark' || p.kind === 'blood') { p.vy -= 12 * dt; if (m.position.y < 0.05) { m.position.y = 0.05; p.vx = p.vz = 0; } }
    else m.scale.multiplyScalar(1 + dt * 0.8);
    if (p.life <= 0) m.visible = false;
  }
  for (const t of FX.tr) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.l.visible = false; }
  for (let i = FX.booms.length - 1; i >= 0; i--) {
    const b = FX.booms[i]; b.t += dt; const k = b.t / 0.5;
    b.m.scale.setScalar(1 + k * 9); b.m.material.opacity = Math.max(0, 0.9 * (1 - k)); b.l.intensity = Math.max(0, 3 * (1 - k));
    if (k >= 1) { scene.remove(b.m); scene.remove(b.l); b.m.material.dispose(); FX.booms.splice(i, 1); }
  }
  const s = 1 + Math.sin(G.t * 4) * 0.06;
  for (const g of FX.markers) { g.children[0].scale.set(s, 1, s); g.children[0].rotation.y += dt; }
};

/* ================= 人物模型（實作在 models.js） ================= */
const MD = G.models;
const geoCache = new Map();
function cGeo(key, build) { let g = geoCache.get(key); if (!g) { const b = new Batch(); build(b); g = b.geo(); geoCache.set(key, g); } return g; }
const SKIN = [0xf1c9a5, 0xe6b98a, 0xd9a574, 0xc68642];
E.SHIRTS = MD.SHIRTS;
E.randLook = MD.randLook;
E.makeHuman = MD.makeHuman;
E.relook = MD.relook;
E.setHeld = MD.setHeld;
E.pose = MD.pose;

/* ================= NPC ================= */
const PERSONAS = [
  { id: 'abei', look: () => ({ female: false, old: true, hairStyle: U.pick(['bald', 'bald', 'short', 'buzz']), hair: 0xb8b8b8, top: U.pick(['tank', 'tee']), shirt: U.pick([0xf2f2f2, 0xd8d8d8, 0x8fa8c0]), bottom: 'shorts', shoes: 'slipper', bag: null, hat: null, mask: false, glasses: Math.random() < 0.3 ? 'clear' : null }), names: ['林阿伯', '陳阿伯', '黃伯伯'], hair: 0xcccccc, react: 'flee', lines: ['少年欸，呷飽未？', '今仔日天氣袂䆀，適合去老街溪散步。', '這附近以前攏是田啦，現在都蓋大樓了。', '欸，騎車要戴安全帽捏！'], nice: '好啦好啦，有閒來泡茶。', mean: '夭壽喔！現在的年輕人！' },
  { id: 'ayi', look: () => ({ female: true, old: Math.random() < 0.5, hairStyle: U.pick(['short', 'bun', 'perm', 'perm']), top: 'tee', bottom: U.pick(['pants', 'skirt']), bag: null, logo: null }), names: ['王阿姨', '美玉姨', '秀琴姨'], react: 'flee', lines: ['夜市那間雞排要排很久，但是真的好吃。', '弟弟你有沒有女朋友？阿姨幫你介紹。', '最近菜價又漲了，日子難過喔。', '仁海宮的媽祖很靈，有空去拜拜。'], nice: '乖～路上小心喔。', mean: '你這囝仔怎麼這樣講話！' },
  { id: 'student', look: () => ({ top: U.pick(['tee', 'long']), bag: 'backpack', bottom: U.pick(['pants', 'shorts']), shoes: 'sneaker', hairStyle: undefined, hat: null }), names: ['小安', '阿哲', '宜庭', '柏翰'], react: 'flee', lines: ['等等還要去補習班，好累。', '中壢夜市的地瓜球你吃過沒？', '期中考爆了啦……', '欸你知道哪裡有賣好喝的珍奶嗎？'], nice: '哈哈好喔，掰掰！', mean: '蛤？你有事嗎？' },
  { id: 'office', look: () => { const c = U.pick([0x1c2230, 0x2a2a2e, 0x3a3f4a]); return { top: 'suit', shirt: c, pants: c, inner: U.pick([0xc0392b, 0x2980b9, 0x1c1c1e]), shoes: 'leather', bag: null, hat: null, logo: null }; }, names: ['張先生', '李小姐', '吳經理'], react: 'flee', lines: ['加班加到懷疑人生。', '火車又誤點了，我要遲到了。', '中壢的房價越來越誇張。', '不好意思，我趕時間。'], nice: '謝謝，你也加油。', mean: '神經病……我要報警了喔。' },
  { id: 'tough', look: () => ({ female: false, top: U.pick(['tank', 'tee', 'jacket']), shirt: 0x151515, inner: 0xb5451d, pants: U.pick([0x1c1c1e, 0x2c3e50]), chain: Math.random() < 0.6, glasses: Math.random() < 0.4 ? 'sun' : null, hairStyle: U.pick(['buzz', 'short', 'spiky']), face: U.pick([4, 4, 5]), carry: null, bag: null, mask: false, logo: null, shoes: U.pick(['slipper', 'sneaker']) }), names: ['阿猴仔', '大頭', '黑仔', '小胖'], shirt: 0x151515, react: 'fight', lines: ['看三小？', '欸，你哪裡混的？', '這條街是我們豹哥在顧的啦。', '要不要買檳榔？算你便宜。'], nice: '算你識相。', mean: '你是在大聲什麼啦！' },
  { id: 'tourist', look: () => ({ bag: 'backpack', hat: 'cap', hatColor: U.pick([0xffffff, 0xc0392b, 0x2980b9]), top: 'tee', bottom: 'shorts', shoes: 'sneaker', glasses: Math.random() < 0.4 ? 'sun' : null }), names: ['觀光客', '背包客'], react: 'flee', lines: ['請問中壢車站怎麼走？', '聽說這裡的客家菜很有名。', '我在找機場捷運……好像走錯了。', '這裡的招牌好多好熱鬧！'], nice: '謝謝你！你人真好！', mean: '好、好可怕……' },
  { id: 'delivery', look: () => ({ carry: null, top: 'vest', inner: 0xe91e63, bag: 'delivery', bagColor: 0xe91e63, hat: 'cap', hatColor: 0xe91e63, bottom: 'pants', shoes: 'sneaker', mask: Math.random() < 0.5 }), names: ['外送小哥', '外送員阿凱'], shirt: 0xe91e63, react: 'flee', lines: ['借過借過，餐點要涼了！', '這單送完就下班。', '樓下管理員又不讓我上去。'], nice: '感恩啦！記得五星好評喔。', mean: '我沒時間跟你吵！' },
  { id: 'ama', look: () => ({ female: true, old: true, hairStyle: U.pick(['bun', 'perm']), hair: 0xd8d8d8, top: 'long', shirt: U.pick([0x8e2a6a, 0x2a6a8e, 0x6a8e2a, 0xb5651d]), bottom: 'pants', shoes: 'slipper', hat: Math.random() < 0.35 ? 'conical' : null, bag: null, logo: null, scale: 0.88 }), names: ['阿嬤', '林陳阿嬤'], hair: 0xdddddd, react: 'flee', lines: ['阿弟仔，幫阿嬤看一下這個手機怎麼用。', '我孫子在台北上班，很少回來。', '呷飽未？來來來，阿嬤這裡有橘子。'], nice: '真乖，阿嬤惜惜。', mean: '夭壽死囝仔！' },
];
const COP_PERSONA = { id: 'cop', react: 'cop', lines: ['先生，有什麼需要幫忙的嗎？', '最近這一帶不太平靜，晚上小心一點。', '騎車記得戴安全帽，不然我要開單了。'], nice: '好，注意安全。', mean: '講話客氣一點！跟我回分局一趟！' };
E.PERSONAS = PERSONAS;

/* 行人走路的位置：沿著某段路、在右側或左側的人行道上 */
function walkOff(e) { const r = W.roads[e.ri]; return r.sw ? r.w / 2 + 1.3 : Math.max(1, r.w / 2 - 0.45); }
function walkPt(n) { const w = n.pw; return W.edgePt(w.e, w.s, w.side * walkOff(w.e) * (w.fwd ? 1 : -1)); }
/* 把人放到玩家附近某條路的人行道上（far：至少離玩家多遠） */
function placeLane(n, far, c) { // c：{ x, z, r } 放在這個地點附近（熱鬧的地方多放人），還是離玩家至少 far
  const p = G.player;
  for (let t = 0; t < 30; t++) {
    const a = Math.random() * Math.PI * 2, d = c ? Math.sqrt(Math.random()) * c.r : (far || 0) + Math.random() * (190 - (far || 0) * 0.7), x = (c || p).x + Math.cos(a) * d, z = (c || p).z + Math.sin(a) * d;
    const ne = W.nearestEdge(x, z, 50, e => !e.mw); if (!ne) continue; // 行人不走國道
    n.pw = { e: ne.e, s: ne.s, fwd: Math.random() < 0.5, side: Math.random() < 0.5 ? 1 : -1 };
    const q = walkPt(n); if (W.hitsSolid(q.x, q.z, 0.4)) { n.pw.side = -n.pw.side; const q2 = walkPt(n); if (W.hitsSolid(q2.x, q2.z, 0.4)) continue; }
    const q3 = walkPt(n); if ((t < 29 || c) && far && U.dist(q3.x, q3.z, p.x, p.z) < far) continue;
    n.x = q3.x; n.z = q3.z; n.yaw = Math.atan2(q3.dx * (n.pw.fwd ? 1 : -1), q3.dz * (n.pw.fwd ? 1 : -1));
    return true;
  }
  n.pw = null; return false;
}
/* 走到這段路的盡頭：選下一段（多半直走，偶爾轉彎、回頭） */
function nextWalk(n) {
  const w = n.pw, J = W.junctions[w.fwd ? w.e.b : w.e.a], opts = (J.e || []).map(id => W.edges[id]).filter(o => o !== w.e && !o.mw);
  if (!opts.length || Math.random() < 0.05) { w.fwd = !w.fwd; return; }
  const o = U.pick(opts); w.fwd = o.a === (w.fwd ? w.e.b : w.e.a); w.e = o; w.s = w.fwd ? 0 : o.len;
}
E.spawnNPC = function (o) {
  const n = Object.assign({
    type: 'civ', name: '路人', x: 0, z: 0, y: 0.12, yaw: 0, hp: 100, state: 'walk',
    speed: U.rand(1.2, 1.8), phase: U.rand(6), cd: U.rand(0.4, 1), vx: 0, vz: 0, vy: 0, air: false,
    atkT: 0, pause: 0, weapon: null, axis: 'z', lane: 0, dir: 1, deadT: 0, losT: 0, sees: false,
    hitT: 0, mood: 0, aw: {}, sayT: 0, say: '', awT: Math.random() * 0.3, nearT: 0,
  }, o);
  const look = n.look || E.randLook();
  n.look = look; n.maxhp = n.hp; n.h = E.makeHuman(look);
  if (n.umb === undefined) n.umb = n.type === 'civ' && !n.weapon && Math.random() < 0.62; // 下雨時會不會撐傘
  if (n.weapon) E.setHeld(n.h, n.weapon);
  n.h.g.position.set(n.x, n.y, n.z); n.h.g.rotation.y = n.yaw;
  scene.add(n.h.g); G.npcs.push(n);
  return n;
};
E.removeNPC = function (n) { scene.remove(n.h.g); MD.freeHuman(n.h); const i = G.npcs.indexOf(n); if (i >= 0) G.npcs.splice(i, 1); n.removed = true; };
/* 個性：膽小、熱血、愛看熱鬧、親切、暴躁、淡定。同一件事每種人反應不一樣 */
const TRAITS = { abei: ['grumpy', 'friendly', 'nosy', 'chill'], ayi: ['friendly', 'nosy', 'nosy', 'timid'], student: ['timid', 'nosy', 'chill', 'friendly'], office: ['timid', 'grumpy', 'chill'], tough: ['brave', 'grumpy', 'brave', 'chill'], tourist: ['friendly', 'timid', 'nosy'], delivery: ['chill', 'grumpy', 'brave'], ama: ['friendly', 'nosy', 'timid'] };
const SAY = {
  bump: { timid: ['啊、對不起對不起！', '嚇我一跳……'], grumpy: ['欸！走路不看路喔！', '撞三小啦！'], brave: ['欸，小心一點。', '你是沒長眼睛喔？'], friendly: ['哎唷，沒事吧？', '小心一點啦～'], nosy: ['哎唷喂！', '你趕時間喔？'], chill: ['喔。', '沒事沒事。'] },
  stare: { timid: ['你…你要幹嘛？', '我、我身上沒錢喔。'], grumpy: ['看三小？', '有事嗎？一直站我旁邊。'], brave: ['有事？', '想怎樣直接講。'], friendly: ['你好啊，需要幫忙嗎？', '嗨～在找路嗎？'], nosy: ['欸你哪裡人？', '你也是來逛的喔？'], chill: ['嗯？', '……'] },
  armed: { timid: ['他、他手上有東西！', '不要過來！'], grumpy: ['拿那個想嚇誰？', '神經病喔。'], brave: ['把東西收起來喔。', '你敢動手試試看。'], friendly: ['年輕人，不要衝動啦。', '有話好好講嘛。'], nosy: ['哇，他拿那個要幹嘛？', '欸欸欸快看。'], chill: ['……我什麼都沒看到。', '跟我沒關係。'] },
  gun: ['有槍！！', '快跑啊！', '救命！他有槍！', '不要開槍！'],
  sprint: ['跑那麼快趕投胎喔。', '欸！借過也不講一聲。', '後面有鬼在追喔？', '年輕人體力真好。'],
  car: ['開車不長眼喔！！', '夭壽喔！會不會開車！', '人行道是給你開的嗎！', '差點被你撞死！'],
  horn: ['按什麼按啦！', '吵死了！', '好啦好啦我走！'],
  fight: { timid: ['不要打了啦……', '好可怕！'], grumpy: ['要打去別的地方打！'], brave: ['住手！欺負人算什麼！', '欸！你夠了喔！'], friendly: ['不要打架啦！', '快叫警察！'], nosy: ['打起來了打起來了！', '快拍快拍，上傳爆料公社！'], chill: ['嘖嘖，又在打架。'] },
  body: ['有人倒在地上！！', '快叫救護車！', '天啊……死人了？', '我不敢看……'],
  wanted: ['就是他！警察在找的人！', '那個人是通緝犯！', '警察先生！他在這裡！'],
  hi: ['嗨！又是你～', '欸，剛剛那個年輕人。', '今天也辛苦了喔。'],
  avoid: ['……離我遠一點。', '又是你？別過來。', '我不想跟你講話。'],
  swing: ['發什麼神經？', '你在跟空氣打架喔？', '這人怪怪的……'],
  dance: ['哇，他在路邊跳舞欸！', '跳得不錯喔！', '這個人好嗨……', '欸欸快拍下來！', '是在練街舞嗎？'],
  ouch: ['啊！', '好痛！', '救命啊！', '你幹嘛打我！'],
  welcome: ['歡迎光臨～', '裡面請，慢慢看。', '人客來坐喔！'],
  tres: ['你誰啊？怎麼跑進我家！', '欸欸欸！出去出去！', '夭壽！有人闖進來！'],
  tres2: ['再不走我報警了！', '我已經在打 110 了！'],
};
const CHAT = [['晚餐吃什麼？', '夜市那攤雞排啦。'], ['你昨天有看那齣嗎？', '有啊，結局超扯。'], ['最近菜價漲好多。', '對啊，薪水都沒漲。'], ['等一下要不要去喝飲料？', '好啊，我要半糖少冰。'], ['聽說站前又要蓋大樓。', '房價只會更貴啦。'], ['我老闆今天又發神經。', '辭職啦，哈哈。'], ['你機車停哪？', '就騎樓那邊啊。'], ['下雨天最討厭了。', '還好我有帶傘。'], ['那家新開的拉麵好吃嗎？', '普通啦，排隊排半小時。'], ['週末要不要去石門水庫？', '好啊，吃活魚。'], ['欸你有沒有零錢？', '沒有，我都用手機付。'], ['最近治安好像不太好。', '晚上少出門啦。'], ['我媽叫我去相親。', '哈哈哈那你要去嗎？'], ['捷運到底什麼時候通車？', '問了十年了啦。'], ['這個月電費嚇死人。', '冷氣不要開整天啊。'], ['我阿嬤說這附近以前都是田。', '現在連停車位都找不到。']];
const tl = (n, k) => { const s = SAY[k]; return U.pick(Array.isArray(s) ? s : (s[n.trait] || s.chill)); };
E.say = function (n, text, sec) { n.say = text; n.sayT = G.t + (sec || 2.6); };
const cdOK = (n, k, sec) => { if (G.t - (n.aw[k] === undefined ? -99 : n.aw[k]) < sec) return false; n.aw[k] = G.t; return true; };
function mkCiv(o) {
  const ps = U.pick(PERSONAS), look = E.randLook();
  if (ps.look) { const ov = ps.look(); for (const k in ov) if (ov[k] !== undefined) look[k] = ov[k]; }
  return E.spawnNPC(Object.assign({ type: 'civ', persona: ps, name: U.pick(ps.names), look, trait: U.pick(TRAITS[ps.id] || ['chill']) }, o));
}
/* 生成路人：約三成結伴同行（兩三個人並肩走、邊走邊聊），一成多是站在路邊圍一圈聊天的 */
E.spawnCiv = function (far, at) {
  const n = mkCiv(); if (!placeLane(n, far, at) && at) { E.removeNPC(n); return null; } n.y = W.groundY(n.x, n.z); if (at) n.hot = at.id;
  const r = Math.random();
  if (r < 0.32) {
    const k = r < 0.1 ? 2 : 1; n.group = true; n.gabT = U.rand(2, 8); n.speed = Math.min(n.speed, 1.5);
    for (let i = 1; i <= k; i++) mkCiv({ leader: n, state: 'follow', slot: i, x: n.x + U.rand(-0.6, 0.6), z: n.z + U.rand(-0.6, 0.6), yaw: n.yaw, y: n.y });
  } else if (r < 0.45) {
    if (n.pw) { const w = n.pw, q = W.edgePt(w.e, w.s, w.side * (walkOff(w.e) + 0.9) * (w.fwd ? 1 : -1)); if (!W.hitsSolid(q.x, q.z, 1.2)) { n.x = q.x; n.z = q.z; } }
    const c = { x: n.x, z: n.z }, T = U.rand(25, 70), k = Math.random() < 0.35 ? 3 : 2;
    for (let i = 0; i < k; i++) {
      const m = i === 0 ? n : mkCiv({ leader: n, slot: i }), a = i / k * TAU + 0.5;
      m.state = 'chat'; m.circle = c; m.chatT = T; m.gabT = U.rand(1, 7); m.x = c.x + Math.cos(a) * 0.72; m.z = c.z + Math.sin(a) * 0.72; W.collide(m, 0.3); m.y = n.y; m.yaw = Math.atan2(c.x - m.x, c.z - m.z);
    }
  }
  return n;
};
/* 目擊者報警：先跑開一段距離，再拿出手機打 110；電話講完之前被打倒、被嚇到舉手，就報不成 */
const CALL1 = ['喂？110 嗎？', '喂，警察局嗎？我要報案！', '喂喂？警察先生嗎？'];
const CALLK = { hit: ['這裡有人在打人！', '有人在街上打架！'], kill: ['有人被打死了！', '快來！有人倒在地上不動了！'], gun: ['有人開槍！好多聲！', '這裡有人在開槍啦！'], rob: ['有人在搶劫！', '我被搶了！'], car: ['有人在搶車！', '我的車被搶了！'],
  boom: ['有車子爆炸了！', '剛剛很大一聲爆炸！'], trespass: ['有陌生人闖進我家！'], body: ['這裡有人倒在地上，好像死了！'], carhit: ['有人開車撞人！', '有車子撞到人了！'], steal: ['有人在偷東西！'] };
const DIRN = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
E.dirName = (dx, dz) => DIRN[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
function callTick(n, dP, dt) {
  const r = n.report, inc = r.inc, s = n.state, p = G.player;
  if (inc.done) { n.report = null; if (s === 'call') { n.state = 'return'; n.rt = null; } return; }         // 別人已經報了
  if (s === 'hands' || (s === 'down' && r.started) || n.air) { E.cancelCall(n, r.started ? '（手機掉到地上）' : null); return; }
  if (s === 'fight' || s === 'down' || s === 'talk' || s === 'call') return;
  r.ft += dt; if (r.started) r.t += dt * 0.6;                                                                 // 邊跑邊講
  if (n.indoor) { n.state = 'call'; return; }                                                              // 店員躲在櫃台後面直接打
  if (s !== 'flee' && dP < 9) { n.state = 'flee'; n.fleeT = 3.5; n.fx = p.x; n.fz = p.z; return; }
  if ((dP > 11 || r.ft > 4.5) && dP > 4.5) n.state = 'call';
}
E.cancelCall = function (n, line) {
  const r = n.report; if (!r) return; n.report = null; r.inc.callers--;
  if (line) E.say(n, line, 2);
  if (r.started && r.inc.callers <= 0 && !r.inc.done && U.dist(n.x, n.z, G.player.x, G.player.z) < 40) UI.sub('目擊者沒能報警。', 2.2);
  if (n.state === 'call') { n.state = 'flee'; n.fleeT = 5; n.fx = G.player.x; n.fz = G.player.z; }
};
/* 一群人輪流講一句、另一個人接話 */
function gab(n, dP, dt) {
  n.gabT -= dt; if (n.gabT > 0) return;
  n.gabT = U.rand(6, 13); if (dP > 30) return;
  const mates = G.npcs.filter(m => m !== n && m.hp > 0 && (m.leader === n || (n.leader && (m === n.leader || m.leader === n.leader))) && (m.state === 'follow' || m.state === 'chat' || m.state === 'walk'));
  if (!mates.length) return;
  const o = U.pick(mates), pr = E.chatPair ? E.chatPair(n, o) : U.pick(CHAT); E.say(n, pr[0], 2.6); o.reply = { text: pr[1], t: G.t + 2.5 };
}
/* 察覺：路人會注意玩家在做什麼，並依個性反應 */
function aware(n, dP) {
  const p = G.player, pv = p.veh, ps = pv ? Math.abs(pv.speed) : p.speed, t = n.trait || 'chill';
  const face = (sec, st) => { if (n.state === 'follow' || n.state === 'chat') { n.lookT = G.t + sec; return; } n.prevS = n.state === 'react' ? n.prevS : n.state; n.state = st || 'react'; n.reactT = sec; };
  const flee = sec => { n.state = 'flee'; n.fleeT = sec; n.fx = p.x; n.fz = p.z; };
  if (n.reply && G.t > n.reply.t) { E.say(n, n.reply.text, 2.4); n.reply = null; }
  if (p.dead) return;
  if (n.room && n.room.type === 'home') { // 住戶：有人闖進家裡
    if (p.room === n.room) {
      n.tres = (n.tres || 0) + 0.3;
      if (cdOK(n, 'tres', 8)) { E.say(n, tl(n, n.tres > 5 ? 'tres2' : 'tres'), 3); face(3); }
      if (n.tres > 8 && cdOK(n, 'call', 40)) { if (t === 'brave' || t === 'grumpy') { n.state = 'fight'; n.aggr = true; E.say(n, '給我出去！！', 2.5); } else { if (!n.report) { G.crime(2, n.x, n.z, { kind: 'trespass', caller: n }); UI.sub('住戶拿起電話要報警了！', 3); } } }
    } else n.tres = Math.max(0, (n.tres || 0) - 0.1);
    return;
  }
  if (n.keeper) { if (p.room === n.room && cdOK(n, 'welcome', 25)) { E.say(n, tl(n, 'welcome'), 2.5); n.waveT = G.t + 1.2; } if (dP > 6) return; }
  if (dP < 16 && cdOK(n, 'scan', 2)) for (const b of G.npcs) { // 發現有人倒在地上（要真的看得到：隔著牆不算）
    if (b.hp > 0 || b.found || Math.abs(b.x - n.x) > 10 || Math.abs(b.z - n.z) > 10 || (!(b.room && b.room === n.room) && W.segHit(n.x, n.z, b.x, b.z))) continue;
    b.found = true; E.say(n, tl(n, 'body'), 3); n.wx = b.x; n.wz = b.z;
    if (t === 'timid') { n.state = 'flee'; n.fleeT = 6; n.fx = b.x; n.fz = b.z; } else { face(6, 'watch'); if (t !== 'chill' && U.dist(p.x, p.z, b.x, b.z) < 12) G.crime(0.5, b.x, b.z, { kind: 'body', caller: n }); }
    return;
  }
  if (dP < 16) { // 隔著牆看不到：玩家在屋裡、路人在外面或隔壁（反過來也一樣），就不會對玩家在做什麼起反應
    if (!(n.seeT > G.t)) { n.seeT = G.t + 0.5; n.seeP = (p.room && p.room === n.room) || !W.segHit(n.x, n.z, p.x, p.z); }
    if (!n.seeP) { n.nearT = 0; return; }
  }
  if (pv) { // 車子衝著人來（尤其開上人行道）
    if (dP < 7 && ps > 4) {
      const fx = Math.sin(pv.yaw) * Math.sign(pv.speed), fz = Math.cos(pv.yaw) * Math.sign(pv.speed), dx = n.x - pv.x, dz = n.z - pv.z;
      if ((dx * fx + dz * fz) / (dP || 1) > 0.75 && !W.onRoad(n.x, n.z) && cdOK(n, 'car', 4)) { E.say(n, tl(n, 'car'), 2.6); n.mood--; flee(2.2); }
    }
    return;
  }
  const armed = p.cur !== 'fist', gun = armed && !WEAPONS[p.cur].melee;
  if (p.wanted >= 2 && dP < 14 && p.seen !== false && cdOK(n, 'wanted', 20) && Math.random() < 0.5) { E.say(n, tl(n, 'wanted'), 3); if (t === 'brave') face(3); else if (t === 'nosy') face(4, 'watch'); else flee(6); return; }
  if (gun && dP < 9 && cdOK(n, 'gun', 12)) { E.say(n, tl(n, 'gun'), 2.2); if (n.indoor) n.cowerT = G.t + 5; else if (t === 'brave') face(3); else flee(7); return; }
  if (armed && !gun && dP < 5.5 && cdOK(n, 'armed', 14)) { E.say(n, tl(n, 'armed'), 2.8); if (t === 'timid') flee(5); else face(2.5, t === 'nosy' ? 'watch' : 'react'); return; }
  if (dP < 0.85 && ps > 0.5 && cdOK(n, 'bump', 3.5)) { // 被撞到
    E.say(n, tl(n, 'bump'), 2.4); n.hitT = 0.7; n.x += (n.x - p.x) / (dP || 1) * 0.25; n.z += (n.z - p.z) / (dP || 1) * 0.25; n.mood -= ps > 5 ? 1 : 0.4;
    if (t === 'grumpy' || t === 'brave') { face(2.2); if (n.mood <= -3 && n.persona && n.persona.react === 'fight') { n.state = 'fight'; n.aggr = true; E.say(n, '你是在找碴嗎！', 2.5); } } else n.lookT = G.t + 2;
    return;
  }
  if (dP < 2.4 && (p.clean === undefined ? 100 : p.clean) < 25 && cdOK(n, 'smell', 25)) { E.say(n, U.pick(['（捏鼻子）什麼味道……', '你多久沒洗澡了？', '好臭喔……', '哇，這味道……']), 2.6); n.lookT = G.t + 2; n.mood -= 0.3; if (t === 'timid' || t === 'friendly' || t === 'nosy') flee(2.5); return; }
  if (dP < 1.7 && ps < 0.5) { n.nearT += 0.3; if (n.nearT > 3.2 && cdOK(n, 'stare', 14)) { E.say(n, tl(n, 'stare'), 3); face(3); if (t === 'timid' && n.nearT > 8) flee(4); } } else n.nearT = Math.max(0, n.nearT - 0.3);
  if (ps > 6 && dP < 2.6 && cdOK(n, 'sprint', 18) && Math.random() < 0.4) { E.say(n, tl(n, 'sprint'), 2.6); n.lookT = G.t + 2; return; }
  if (dP < 5 && dP > 1.5 && n.mood >= 1 && cdOK(n, 'hi', 40)) { E.say(n, tl(n, 'hi'), 2.6); n.waveT = G.t + 1.6; n.lookT = G.t + 2.5; return; }                                 // 記得你對他好
  if (dP < 4 && n.mood <= -2 && cdOK(n, 'avoid', 30)) { E.say(n, tl(n, 'avoid'), 2.6); if (t === 'timid' || t === 'friendly' || t === 'nosy') flee(3); else n.lookT = G.t + 2.5; return; } // 也記得你對他壞
}
/* 玩家做了某件引人注意的事（對空揮拳、按喇叭…） */
E.notice = function (kind, x, z, r) {
  for (const n of G.npcs) {
    if (n.type !== 'civ' || n.hp <= 0 || n.air || n.mission) continue;
    if (Math.abs(n.x - x) > r || Math.abs(n.z - z) > r || W.segHit(n.x, n.z, x, z) || !cdOK(n, kind, 8)) continue; // 隔著牆看不到
    if (Math.random() < 0.6) { E.say(n, tl(n, kind), 2.5); n.lookT = G.t + 2.5; if (kind === 'swing' && n.trait === 'timid') { n.state = 'flee'; n.fleeT = 3; n.fx = x; n.fz = z; } }
  }
};
/* 店員、住戶、店裡的客人：玩家走近才生成，走遠就收掉 */
const KEEP = {
  grocery: { names: ['雜貨店老闆', '老闆娘'], lines: ['要買什麼自己拿，算你便宜。', '今天雞蛋又缺貨了。', '發票要不要？'], nice: '謝謝光臨，再來喔！', mean: '不買東西就出去啦！' },
  eatery: { names: ['麵店老闆', '小吃店阿姨'], lines: ['內用還是外帶？', '今天的滷肉滷得特別入味喔。', '加麵不加價啦。'], nice: '呷飽再來！', mean: '嫌東嫌西，不要吃啦！' },
  clothes: { names: ['服飾店店員'], lines: ['這件是新款，可以試穿喔。', '全館五折，買到賺到。', '你穿這個顏色一定好看。'], nice: '謝謝～歡迎再來。', mean: '不買不要亂摸好嗎。' },
  scooter: { names: ['機車行老闆', '黑手師傅'], lines: ['機油該換了喔。', '煞車皮磨到沒了才來？', '這台我看一下，等等。'], nice: '騎車小心啦。', mean: '嫌貴去別家修啦！' },
  pharmacy: { names: ['藥師'], lines: ['哪裡不舒服？', '這個一天三次，飯後吃。', '口罩買一送一。'], nice: '保重身體喔。', mean: '請你出去，不要影響其他客人。' },
  drinks: { names: ['飲料店店員'], lines: ['你好～今天想喝什麼？', '甜度冰塊？', '集點卡有帶嗎？'], nice: '謝謝～飲料請搖一搖。', mean: '後面還有客人，不點請讓一下。' },
  hotel: { names: ['旅館櫃台', '櫃台小姐', '老闆娘'], lines: ['休息還是住宿？', '熱水二十四小時都有。', '身分證借我登記一下。'], nice: '祝你好眠～', mean: '不住就別擋在櫃台前面。' },
  lottery: { names: ['彩券行老闆娘', '彩券行老闆'], lines: ['今天頭獎累積好幾億喔！', '刮刮樂新的一批剛到。', '要不要包牌？'], nice: '祝你中大獎！', mean: '不買就不要擋著。' },
  netcafe: { names: ['網咖櫃台', '網咖店員'], lines: ['開機嗎？一小時三十。', '包夜比較划算喔。', '泡麵要加蛋嗎？'], nice: '玩得開心～', mean: '不開機就出去啦。' },
  laundry: { names: ['洗衣店阿姨'], lines: ['投幣式的，自己洗喔。', '烘衣要另外算。', '下雨天大家都來烘衣服。'], nice: '衣服記得拿走喔。', mean: '這裡不是讓你閒晃的。' },
  cvs: { names: ['超商店員', '大夜班店員', '店長'], lines: ['歡迎光臨～', '需要袋子嗎？', '集點卡要不要？', '咖啡第二杯半價喔。'], nice: '謝謝光臨，歡迎再來～', mean: '不買東西不要一直站在這裡。' },
  breakfast: { names: ['早餐店阿姨', '老闆娘', '早餐店老闆'], lines: ['帥哥要吃什麼？', '蛋餅要加起司嗎？', '奶茶大杯中杯？', '美女早安～'], nice: '慢走喔～', mean: '後面還有人在排隊啦。' },
  lobby: { names: ['管理員', '保全伯伯', '管理員阿姨'], lines: ['你找哪一戶？', '包裹放這裡就好。', '訪客要登記喔。', '電梯在後面。'], nice: '慢走～', mean: '你不是住戶吧？不要亂晃。' },
  shop: { names: ['店員', '老闆', '老闆娘'], lines: ['歡迎參觀，有需要再叫我。', '這個是今天剛到的貨。', '可以算你便宜一點啦。'], nice: '謝謝光臨～', mean: '不買不要一直摸好嗎。' },
  temple: { names: ['廟公', '廟婆', '志工阿姨'], lines: ['心誠則靈，香一份三十。', '拜完記得把香插進香爐。', '要不要點個光明燈？保平安。', '籤詩看不懂可以問我。'], nice: '神明會保佑你的。', mean: '在神明面前要放尊重。' },
  black: { names: ['老K'], lines: ['要什麼自己看，看完別到處講。', '現金交易，不賒帳。', '條子問起來，你就說你走錯門。', '後面那箱是新貨，剛從港口運來的。'], nice: '東西收好，別說是我這裡出的。', mean: '不買就滾，這裡不是博物館。' }, // 醫院旁的黑市（blackmkt.js）
  home: { names: ['住戶', '屋主'], lines: ['你到底是誰？', '我家不是觀光景點！', '門沒關不代表可以進來好嗎。'], nice: '……好啦，沒事就快出去。', mean: '你再不走試試看！' },
};
for (const k in KEEP) { KEEP[k].id = k; KEEP[k].react = 'flee'; }
KEEP.black.react = 'fight'; // 黑市老闆不會逃：會拿霰彈槍跟你拚
/* 營業時間（24 小時制，[開, 關)，關門時間可以超過 24） */
E.HOURS = { stall: [7, 22], nstall: [17, 26], shop: [10, 22], cvs: [0, 24], breakfast: [5, 13], lobby: [0, 24], grocery: [7, 23], eatery: [6, 22], clothes: [11, 22], scooter: [9, 20], pharmacy: [8, 22], drinks: [9, 23], lottery: [9, 22], hotel: [0, 24], netcafe: [0, 24], laundry: [0, 24], home: [0, 24], food: [16, 25], dmarket: [6, 20], hardware: [8, 20], cloth: [11, 22], claw: [10, 26] };
E.isOpen = function (type, h) { const o = E.HOURS[type]; if (!o) return true; h = h === undefined ? G.clock : h; return (h >= o[0] && h < o[1]) || (h + 24 >= o[0] && h + 24 < o[1]); };
function roomTick() {
  const p = G.player;
  const OPEN = E.isOpen;
  for (const r of W.rooms) {
    if (r.mine) continue;                                                       // 你租的房間沒有別人
    const d = Math.abs(r.x - p.x) + Math.abs(r.z - p.z), open = OPEN(r.type);
    if (!open && r.npc && !r.npc.removed && p.room !== r && !r.npc.h.g.visible) { E.removeNPC(r.npc); r.npc = null; if (r.cust && !r.cust.removed) E.removeNPC(r.cust); r.cust = null; continue; } // 打烊回家了
    if (!open && !r.npc) continue;
    if (r.npc && (r.npc.removed || r.npc.hp <= 0 || (U.dist(r.npc.x, r.npc.z, r.x, r.z) > 9 && r.npc.state !== 'talk'))) { if (!r.npc.removed) { r.npc.indoor = false; r.npc.temp = true; r.npc.room = null; } r.npc = null; r.cd = G.t + 90; }
    if (d < 75 && !r.npc && G.t > (r.cd || 0)) {
      const ps = KEEP[r.type], look = E.randLook(); look.carry = null; look.bag = null; if (r.type === 'eatery' || r.type === 'drinks') { look.top = 'apron'; look.inner = U.pick([0xfff3d6, 0xe84393, 0x2e7d5a]); }
      r.npc = E.spawnNPC({ type: 'civ', persona: ps, name: r.type === 'home' ? U.pick(ps.names) : U.pick(ps.names), look, x: r.kx, z: r.kz, yaw: r.kyaw, homeYaw: r.kyaw, state: 'idle', indoor: true, keeper: r.type !== 'home', room: r, umb: false, trait: U.pick(r.type === 'home' ? ['timid', 'grumpy', 'brave', 'friendly'] : ['friendly', 'chill', 'grumpy', 'nosy']) });
      if (r.type !== 'home' && Math.random() < (E.isNight() ? 0.05 : 0.45)) { const c = mkCiv({ x: r.x + U.rand(-0.8, 0.8), z: r.z + U.rand(-0.8, 0.8), yaw: U.rand(0, 6), state: 'idle', indoor: true, room: r, umb: false, cust: true }); c.homeYaw = c.yaw; r.cust = c; }
    } else if (d > 105 && r.npc) { if (!r.npc.removed) E.removeNPC(r.npc); r.npc = null; if (r.cust && !r.cust.removed) E.removeNPC(r.cust); r.cust = null; }
  }
}
E.bubbles = function () { // 把路人講的話畫成頭上的對話泡泡
  const cam = G.camera; if (!cam || typeof document === 'undefined') return;
  let els = E._bub;
  if (!els) { const box = document.createElement('div'); box.id = 'bubbles'; document.body.appendChild(box); els = E._bub = []; for (let i = 0; i < 6; i++) { const d = document.createElement('div'); d.className = 'bubble ui'; d.style.display = 'none'; box.appendChild(d); els.push(d); } E._bv = new THREE.Vector3(); }
  let k = 0; const p = G.player, v = E._bv, W2 = window.innerWidth, H2 = window.innerHeight;
  if (!G.busy && !G.paused || G.simBubbles) for (const n of G.npcs) {
    if (k >= 6) break;
    if (!(n.sayT > G.t) || n.hp <= 0 || !n.h.g.visible) continue;
    const dx = n.x - p.x, dz = n.z - p.z; if (dx * dx + dz * dz > 700) continue;
    v.set(n.x, n.y + 2.02 * (n.h.look.scale || 1), n.z).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) continue;
    const el = els[k++]; if (el._t !== n.say) { el.textContent = n.say; el._t = n.say; }
    el.style.left = ((v.x + 1) / 2 * W2).toFixed(0) + 'px'; el.style.top = ((1 - v.y) / 2 * H2).toFixed(0) + 'px'; el.style.display = 'block';
  }
  for (; k < 6; k++) if (els[k].style.display !== 'none') els[k].style.display = 'none';
};
const COP_LOOK = () => ({ shirt: 0x1b2a4a, pants: 0x141c33, skin: U.pick(SKIN), hair: 0x141414, hairStyle: 'short', hat: 'pcap', hatColor: 0x1b2a4a, top: 'long', bottom: 'pants', shoes: 'leather', cop: true, female: Math.random() < 0.2 });
E.spawnPatrolCop = function (far) {
  const n = E.spawnNPC({ type: 'cop', persona: COP_PERSONA, name: '巡邏員警', weapon: 'pistol', hp: 110, look: COP_LOOK(), patrol: true });
  placeLane(n, far === undefined ? 0 : far); n.y = W.groundY(n.x, n.z);
  return n;
};
E.spawnCop = function (x, z, swat) {
  const look = swat ? { shirt: 0x15181c, pants: 0x15181c, skin: U.pick(SKIN), hair: 0x141414, hairStyle: 'buzz', hat: 'cap', hatColor: 0x15181c, top: 'vest', inner: 0x0c0c0c, glasses: 'sun', shoes: 'leather', cop: true, build: 1.1 } : COP_LOOK();
  return E.spawnNPC({ type: 'cop', persona: COP_PERSONA, name: swat ? '霹靂小組' : '員警', x, z, hp: swat ? 170 : 110, weapon: swat ? 'smg' : 'pistol', state: 'fight', temp: true, look, cd: U.rand(0.6, 1.2) });
};

function moveTo(n, tx, tz, sp, dt) {
  const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return 0;
  const ux = dx / d, uz = dz / d;
  n.x += ux * sp * dt; n.z += uz * sp * dt;
  const hit = W.collide(n, 0.35);
  if (hit) { // 沿牆滑動，偶爾換邊避免卡死
    if (!n.side) n.side = Math.random() < 0.5 ? 1 : -1;
    if (Math.random() < dt * 0.4) n.side = -n.side;
    n.x += -hit.z * n.side * sp * dt * 0.9; n.z += hit.x * n.side * sp * dt * 0.9; W.collide(n, 0.35);
  }
  n.yaw = U.angLerp(n.yaw, Math.atan2(ux, uz), 10 * dt);
  return sp;
}
/* 追逐／前往某點：直線走得到就直走，被擋住就用 A* 繞路 */
function chase(n, tx, tz, sp, dt) {
  n.pT = (n.pT || 0) - dt;
  if (n.pT <= 0) {
    n.pT = 0.7 + Math.random() * 0.5;
    if (W.segHit(n.x, n.z, tx, tz, true)) { n.path = W.findPath(n.x, n.z, tx, tz, 5000); n.pi = 1; if (!n.path) n.pT = 2.2; } else n.path = null;
  }
  if (n.path) {
    while (n.pi < n.path.length - 1 && U.dist(n.x, n.z, n.path[n.pi][0], n.path[n.pi][1]) < 1.4) n.pi++;
    if (n.pi < n.path.length) return moveTo(n, n.path[n.pi][0], n.path[n.pi][1], sp, dt);
  }
  return moveTo(n, tx, tz, sp, dt);
}
function npcShoot(n, d) {
  const p = G.player, w = n.weapon, ng = E.NPCGUN && E.NPCGUN[w]; // 每把槍的射速、傷害（police.js）
  n.cd = ng ? U.rand(ng.cd[0], ng.cd[1]) : w === 'smg' ? U.rand(0.12, 0.3) : w === 'shotgun' ? U.rand(1.1, 1.8) : U.rand(0.7, 1.4);
  if (ng && ng.burst) { n.bn = (n.bn || 0) + 1; if (n.bn >= ng.burst + (n.h.seed > 3 ? 1 : 0)) { n.bn = 0; n.cd = U.rand(ng.pause[0], ng.pause[1]); } } // 點放：一串之後停一下
  else if (ng && ng.dbl) { if (!n.dbl && Math.random() < ng.dbl) { n.dbl = true; n.cd = 0.17; } else n.dbl = false; } // 手槍偶爾連開兩槍
  const ck = n.type === 'cop' && E.COPK; if (ck) n.cd *= ck.rof; /* 警察火力弱化（equip.js 的 E.COPK）：射得慢一點、準度低一點、傷害小一點 */
  Sfx.shot((WEAPONS[w] && WEAPONS[w].snd) || w, Sfx.vol(n.x, n.z));
  const ps = p.veh ? Math.abs(p.veh.speed) : p.speed;
  const chance = U.clamp(0.72 - d / 55 * (ng && ng.acc ? 1 - ng.acc * 2 : 1) - (ps > 5 ? 0.2 : 0) - (p.veh ? 0.1 : 0), 0.08, 0.7) * (ck ? ck.acc : 1);
  const mx = n.x + Math.sin(n.yaw) * 0.5, mz = n.z + Math.cos(n.yaw) * 0.5, my = n.y + 1.35;
  FX.part(mx, my, mz, 'spark', 2, 1.5);
  if (Math.random() < chance) {
    FX.tracer(mx, my, mz, p.x, p.y + 1.1, p.z);
    const dmg = (ng ? (ng.near && d < ng.near ? ng.dmgN : ng.dmg) : w === 'smg' ? 6 : w === 'shotgun' ? (d < 12 ? 20 : 8) : 9) * (ck ? ck.dmg : 1);
    if (p.veh) E.damageVeh(p.veh, dmg * 0.6, false);
    G.hurtPlayer(dmg, n);
  } else FX.tracer(mx, my, mz, p.x + U.rand(-1.6, 1.6), p.y + U.rand(0.2, 2.4), p.z + U.rand(-1.6, 1.6));
}
function updateNPC(n, dt) {
  if (n.lootN) return; // 在房子裡面的人（屋主、衝進去的警察）：由 lootppl.js 控制
  const p = G.player, h = n.h;
  if (G.undead && G.undead.drive(n, dt)) return; // 晚上的殭屍、大型怪物，以及正在對付牠們的警察、幫派、被抓住的人（undead.js）
  n.atkT = Math.max(0, n.atkT - dt); if (n.hitT > 0) n.hitT = Math.max(0, n.hitT - dt * 2.6);
  if (n.hitAt && G.t >= n.hitAt) { n.hitAt = 0; if (n.hp > 0 && !n.air && n.state !== 'down' && !p.dead && U.dist(n.x, n.z, p.x, p.z) < 2) { Sfx.punch(0.8); G.hurtPlayer(n.hitDmg || 5, n); } } // 出拳打到玩家：拳頭伸到最長的那一刻（玩家退開就打空）
  if (n.air) { // 被撞飛 / 炸飛
    n.x += n.vx * dt; n.z += n.vz * dt; n.y += n.vy * dt; n.vy -= 20 * dt; W.collide(n, 0.3);
    const gy = W.groundY(n.x, n.z);
    if (n.y <= gy && n.vy < 0) { n.y = gy; n.air = false; n.vx = n.vz = 0; if (n.hp > 0) { n.state = 'down'; n.downT = U.rand(1.5, 3); } }
    if (!n.rag) { E.pose(h, { dead: true }); n.rag = true; }
    h.g.rotation.set(-1.5, n.yaw, 0); h.g.position.set(n.x, n.y + 0.25, n.z);
    return;
  }
  if (n.hp <= 0) { n.deadT += dt; if (!n.rag) { E.pose(h, { dead: true }); n.rag = true; } h.g.rotation.set(-1.57, n.yaw, 0); h.g.position.set(n.x, n.y + 0.14, n.z); return; }
  n.rag = false;
  const dP = U.dist(n.x, n.z, p.x, p.z);
  if (n.inc && G.inc && G.inc.drive(n, dt, dP)) return; // 突發事件裡的人（吵架、小偷、昏倒…）：動作由 incidents.js 控制
  if (n.crew && G.gangs && G.gangs.drive(n, dt, dP)) return; // 街頭幫派的人（站堂口、火拼）：動作由 gangs.js 控制；被惹火時交回下面的打鬥 AI
  let sp = 0, aim = false, hands = false;
  if (n.report) callTick(n, dP, dt);
  if (n.type === 'civ' && !n.mission && dP < 26) { n.awT -= dt; if (n.awT <= 0) { n.awT = 0.3; const s0 = n.state; if (s0 === 'walk' || s0 === 'idle' || s0 === 'chat' || s0 === 'follow' || s0 === 'return' || s0 === 'watch' || s0 === 'react') aware(n, dP); } }
  switch (n.state) {
    case 'down':
      n.downT -= dt; E.pose(h, { dead: true }); h.g.rotation.set(-1.5, n.yaw, 0); h.g.position.set(n.x, n.y + 0.14, n.z);
      if (n.downT <= 0) {
        if (n.type === 'civ' && !n.aggr) { n.state = 'flee'; n.fleeT = U.rand(6, 10); n.fx = p.x; n.fz = p.z; } else n.state = 'fight';
      }
      return;
    case 'idle': if (n.homeYaw !== undefined && !(n.lookT > G.t)) n.yaw = U.angLerp(n.yaw, n.homeYaw, 2 * dt); else if (n.lookT > G.t) n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 5 * dt); break;
    case 'react': // 停下來面向玩家
      n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 7 * dt); n.reactT -= dt;
      if (n.reactT <= 0) n.state = n.prevS && n.prevS !== 'react' && n.prevS !== 'watch' ? n.prevS : 'walk';
      break;
    case 'watch': { // 保持距離圍觀（愛看熱鬧的會舉手機拍）
      const wx = n.wx === undefined ? p.x : n.wx, wz = n.wz === undefined ? p.z : n.wz, d = U.dist(n.x, n.z, wx, wz);
      n.yaw = U.angLerp(n.yaw, Math.atan2(wx - n.x, wz - n.z), 6 * dt);
      if (d < 5) sp = moveTo(n, n.x + (n.x - wx) / (d || 1) * 3, n.z + (n.z - wz) / (d || 1) * 3, 2.2, dt), n.yaw = Math.atan2(wx - n.x, wz - n.z);
      n.reactT -= dt; if (n.reactT <= 0) { n.state = 'return'; n.rt = null; n.wx = undefined; }
      break;
    }
    case 'follow': { // 跟著同伴並肩走
      const L = n.leader;
      if (!L || L.removed || L.hp <= 0) { n.leader = null; n.state = 'return'; n.rt = null; break; }
      if (L.state === 'flee' || L.state === 'fight' || L.air) { n.state = 'flee'; n.fleeT = 6; n.fx = L.fx === undefined ? p.x : L.fx; n.fz = L.fz === undefined ? p.z : L.fz; break; }
      if (L.state === 'chat') { n.state = 'chat'; n.circle = L.circle; n.chatT = L.chatT; break; }
      const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw), sd = n.slot === 1 ? (L.sideS || (L.sideS = Math.random() < 0.5 ? 1 : -1)) : -(L.sideS || 1), bk = n.slot === 1 ? 0.1 : 0.75, lat = n.slot === 1 ? 0.8 : 0.35;
      const tx = L.x - fz * sd * lat - fx * bk, tz = L.z + fx * sd * lat - fz * bk, dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
      if (d > 14) { const bx = L.x - fx * 0.8, bz = L.z - fz * 0.8; if (!W.hitsSolid(tx, tz, 0.35)) { n.x = tx; n.z = tz; } else if (!W.hitsSolid(bx, bz, 0.35)) { n.x = bx; n.z = bz; } else { n.x = L.x; n.z = L.z; } W.collide(n, 0.35); } // 落後太多：瞬移到旁邊，但不能瞬移進牆裡
      else if (d > 0.12) { sp = Math.min(d > 1.2 ? 2.6 : L.speed + 0.25, d * 4); n.x += dx / d * sp * dt; n.z += dz / d * sp * dt; W.collide(n, 0.35); n.yaw = U.angLerp(n.yaw, d > 0.5 ? Math.atan2(dx, dz) : L.yaw, 7 * dt); } // 並肩走也要撞牆，不能穿進房子
      else n.yaw = U.angLerp(n.yaw, (L.pause > 0 || L.state !== 'walk') ? Math.atan2(L.x - n.x, L.z - n.z) : L.yaw, 5 * dt);
      break;
    }
    case 'chat': { // 站著圍一圈聊天
      const c = n.circle || n; n.yaw = U.angLerp(n.yaw, n.lookT > G.t ? Math.atan2(p.x - n.x, p.z - n.z) : Math.atan2(c.x - n.x, c.z - n.z), 5 * dt);
      gab(n, dP, dt); n.chatT -= dt;
      if (n.chatT <= 0) { if (n.leader) n.state = 'follow'; else { n.state = 'return'; n.rt = null; n.group = true; n.gabT = 4; } }
      break;
    }
    case 'call': { // 講電話報警
      const r = n.report; if (!r) { n.state = 'return'; n.rt = null; break; }
      if (!n.indoor && dP < 4.5) { n.state = 'flee'; n.fleeT = 3; n.fx = p.x; n.fz = p.z; break; }
      n.yaw = U.angLerp(n.yaw, Math.atan2(r.inc.x - n.x, r.inc.z - n.z) + 1.9, 3 * dt);
      if (!r.started) { r.started = true; E.say(n, U.pick(CALL1), 2.4); n.feel = 'anxious'; }
      r.t += dt;
      if (r.t > r.need * 0.33 && !r.s2) { r.s2 = true; E.say(n, U.pick(CALLK[r.inc.kind] || CALLK.hit), 2.8); }
      if (r.t > r.need * 0.66 && !r.s3) { r.s3 = true; E.say(n, Math.random() < 0.5 ? '在' + W.areaName(r.inc.x, r.inc.z) + '這邊，你們快點來！' : '他往' + E.dirName(p.x - n.x, p.z - n.z) + '邊去了！', 2.8); }
      if (r.t >= r.need) { n.report = null; r.inc.callers--; G.report(r.inc, n); E.say(n, U.pick(['警察說馬上派人過來。', '好，我在這邊等。', '……他們說會盡快到。']), 2.4); n.wx = r.inc.x; n.wz = r.inc.z; n.reactT = 8; n.prevS = 'walk'; n.state = n.trait === 'nosy' || n.trait === 'brave' ? 'watch' : 'return'; n.rt = null; }
      break;
    }
    case 'talk':
      n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 8 * dt);
      if (!G.busy) n.state = n.prev || 'walk';
      break;
    case 'hands':
      hands = true; n.handT -= dt; n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 8 * dt);
      if (n.handT <= 0 || dP > 16) { n.state = 'flee'; n.fleeT = 8; n.fx = p.x; n.fz = p.z; }
      break;
    case 'walk': {
      if (n.group) gab(n, dP, dt);
      if (n.pause > 0) { n.pause -= dt; break; }
      if (!n.pw) { n.state = 'return'; n.rt = null; break; }
      const w = n.pw; sp = n.speed; w.s += (w.fwd ? 1 : -1) * sp * dt;
      if (w.s > w.e.len) { w.s = w.e.len; nextWalk(n); } else if (w.s < 0) { w.s = 0; nextWalk(n); }
      const q = W.edgePt(w.e, w.s + (w.fwd ? 1.2 : -1.2), w.side * walkOff(w.e) * (w.fwd ? 1 : -1));
      moveTo(n, q.x, q.z, sp, dt);
      if (U.dist(n.x, n.z, q.x, q.z) > 6) { n.state = 'return'; n.rt = null; }                                   // 被擋住走偏了
      if (Math.random() < dt * 0.02) n.pause = U.rand(2, 6);
      break;
    }
    case 'flee': {
      n.fleeT -= dt;
      const dx = n.x - n.fx, dz = n.z - n.fz, d = Math.hypot(dx, dz) || 1;
      sp = moveTo(n, n.x + dx / d * 10, n.z + dz / d * 10, n.fast || 5.2, dt);
      if (n.fleeT <= 0) { n.state = 'return'; n.rt = null; }
      break;
    }
    case 'return': { // 回到最近的人行道
      if (!n.rt) {
        const ne = W.nearestEdge(n.x, n.z, 80); n.rtT = 0;
        if (!ne) { n.rt = { x: n.x, z: n.z }; n.pw = null; }
        else { const side = ((n.x - ne.x) * -W.edgePt(ne.e, ne.s, 0).dz + (n.z - ne.z) * W.edgePt(ne.e, ne.s, 0).dx) >= 0 ? 1 : -1; n.pw = { e: ne.e, s: ne.s, fwd: true, side }; const q = walkPt(n); n.rt = { x: q.x, z: q.z }; }
      }
      if (U.dist(n.x, n.z, n.rt.x, n.rt.z) < 1.2) { if (n.pw) { n.pw.fwd = Math.random() < 0.5; n.pw.side = n.pw.fwd ? n.pw.side : -n.pw.side; } n.state = 'walk'; n.rt = null; break; }
      sp = chase(n, n.rt.x, n.rt.z, 1.7, dt);
      n.rtT += dt;
      if (n.rtT > 14) { if (dP > 60) { placeLane(n, 60); n.state = 'walk'; n.rt = null; } else { n.rt = null; } }
      break;
    }
    case 'fight': {
      const isCop = n.type === 'cop';
      if (p.dead || (isCop && p.wanted === 0)) { n.state = 'return'; n.rt = null; n.aggr = false; break; }
      if (n.hitT > 0) n.chaseAt = 0;
      if (isCop && n.chaseAt > G.t) { // 剛發現你：轉過來喊站住、用無線電回報，過幾秒才追（被打到就馬上還手）
        n.losT -= dt; if (n.losT <= 0) { n.losT = 0.3; n.sees = dP < 60 && !W.segHit(n.x, n.z, p.x, p.z); }
        n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 6 * dt); if (n.yellT === undefined || G.t - n.yellT > 12) { n.yellT = G.t; E.say(n, U.pick(['站住！不要動！', '前面那個，停下來！', '呼叫分局，這裡有狀況！', '喂！你在做什麼！']), 2.6); }
        break;
      }
      const rg = ((n.weapon && E.NPCGUN && E.NPCGUN[n.weapon] && E.NPCGUN[n.weapon].rng) || 34) * (isCop && E.COPK ? E.COPK.rng : 1); // 開火距離：步槍、狙擊槍比較遠（police.js）
      n.losT -= dt; if (n.losT <= 0) { n.losT = 0.3; n.sees = dP < Math.max(60, rg + 10) && !W.segHit(n.x, n.z, p.x, p.z); }
      let tx = p.x, tz = p.z, dT = dP;
      if (isCop && !n.sees) { // 沒看到人：往最後目擊地點搜索
        const ls = p.lastSeen || p;
        n.spT = (n.spT || 0) - dt;
        if (!n.sp || n.spT <= 0 || U.dist(n.x, n.z, n.sp.x, n.sp.z) < 2) { n.sp = { x: ls.x + U.rand(-18, 18), z: ls.z + U.rand(-18, 18) }; n.spT = 6; }
        tx = n.sp.x; tz = n.sp.z; dT = 99;
      }
      const wd = n.weapon ? WEAPONS[n.weapon] : null, gun = wd && !wd.melee;
      const arrest = isCop && p.wanted <= 1;
      if (n.type === 'civ' && n.hp < 30) { n.state = 'flee'; n.fleeT = 8; n.fx = p.x; n.fz = p.z; n.aggr = false; break; }
      if (gun && !arrest && n.sees && dP < rg) {
        aim = true; n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 10 * dt);
        n.cd -= dt; if (n.cd <= 0) npcShoot(n, dP);
        if (dP > 16) { const y = n.yaw; sp = chase(n, tx, tz, 2.4, dt); n.yaw = y; }
      } else if (dT > 1.5) {
        sp = chase(n, tx, tz, isCop ? 5.4 : n.type === 'gang' ? 4.9 : 4.5, dt);
      } else {
        n.yaw = U.angLerp(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), 10 * dt);
        if (arrest) { if (!p.veh || Math.abs(p.veh.speed) < 2.5) p.bustT += dt * 1.6; }
        else {
          n.cd -= dt;
          n.guardT = G.t + 1.4; // 徒手打架：雙拳護在下巴前（models.js fistPose）
          if (n.cd <= 0) { n.cd = U.rand(0.9, 1.5); n.atkKind = n.weapon === 'bat' || n.weapon === 'knife' ? 'swing' : U.pick(['jab', 'cross', 'hook', 'jab', 'cross', 'hookR', 'kick']); const A = MD.ATK[n.atkKind]; n.atkDur = A.dur; n.atkT = n.atkDur; n.hitAt = G.t + A.dur * A.hit; n.hitDmg = wd && wd.melee ? wd.dmg * 0.45 : U.rand(4, 8); if (Sfx.vol(n.x, n.z) > 0.2) Sfx.swing(); } // 拳頭伸到最長時才算打中（updateNPC 開頭）
        }
      }
      if (!isCop && dP > 90) { n.state = 'return'; n.rt = null; n.aggr = false; }
      break;
    }
  }
  n.y = W.groundY(n.x, n.z);
  n.phase += dt * sp * 2.3;
  const st = n.state, still = sp === 0, calm = st === 'walk' || st === 'idle' || st === 'chat' || st === 'follow' || st === 'return';
  const umb = n.umb && G.rain > 0.25 && sp < 3 && calm && st !== 'call';
  let look = 0; if (n.lookT > G.t || (calm && dP < 4.5 && !n.indoor) || st === 'talk') { look = Math.atan2(p.x - n.x, p.z - n.z) - n.yaw; while (look > Math.PI) look -= TAU; while (look < -Math.PI) look += TAU; if (Math.abs(look) > 1.9) look = 0; }
  E.pose(h, { phase: n.phase, spd: sp, amp: sp > 0 ? (sp > 3 ? 1 : 0.5) : 0, attack: n.atkT / (n.atkDur || 0.3), kind: (n.weapon === 'bat' || n.weapon === 'knife') ? 'swing' : (n.atkKind || 'cross'), guard: !n.weapon && n.guardT > G.t ? 1 : 0, aim, hands, umbrella: umb, hit: n.hitT, habit: st === 'idle' || st === 'chat' || st === 'watch' || st === 'react',
    talk: still && (n.sayT > G.t || st === 'talk'), phone: calm && !n.keeper && n.look && n.look.carry === 'phone' && (still || h.seed > 4) && !(n.sayT > G.t), film: st === 'watch' && n.trait === 'nosy', call: st === 'call' || (!!n.report && n.report.started && st === 'flee'), wave: n.waveT > G.t ? 1 : 0, cower: n.cowerT > G.t, look });
  { const yr = dt > 0 && n.lyaw !== undefined ? U.angDiff(n.lyaw, n.yaw) / dt : 0; n.lyaw = n.yaw; n.lean = U.lerp(n.lean || 0, sp > 2.5 && !aim ? U.clamp(-yr * sp * 0.05, -0.02 * sp, 0.02 * sp) : 0, Math.min(1, dt * 6)); } // 跑著轉彎（追人、逃跑）：整個人往彎內傾
  h.g.rotation.set(0, n.yaw, n.lean); h.g.position.set(n.x, n.y, n.z);
}
function killNPC(n, by) {
  n.hp = 0; n.deadT = 0; n.state = 'dead'; n.aggr = false;
  const amt = n.type === 'gang' ? U.randi(120, 400) : n.type === 'cop' ? U.randi(40, 120) : U.randi(20, 180);
  if (!n.noDrop) E.spawnPickup('money', n.x + U.rand(-0.6, 0.6), n.z + U.rand(-0.6, 0.6), { amount: amt, ttl: 45 });
  if (n.weapon && !WEAPONS[n.weapon].melee && Math.random() < 0.7)
    E.spawnPickup('weapon', n.x + U.rand(-0.8, 0.8), n.z + U.rand(-0.8, 0.8), { id: n.weapon, ammo: ({ smg: 40, shotgun: 8, pistol: 16 })[n.weapon] || WEAPONS[n.weapon].mag || 16, ttl: 60 }); // 特勤掉的步槍、機槍：一個彈匣
  E.setHeld(n.h, null);
  if (G.missions && G.missions.onKill) G.missions.onKill(n, by);
}
/* 傷害 NPC。by='player' 時會依目擊者決定是否被通緝 */
E.hurtNPC = function (n, dmg, by, kind, dirx, dirz) {
  const p = G.player;
  if (n.hp <= 0) return;
  if (n.type === 'giver') {
    if (by === 'player' && G.t - (n.sayT || -9) > 3) { n.sayT = G.t; UI.sub(n.name + '：欸欸欸！不要鬧啦！', 2); }
    return;
  }
  n.hp -= dmg; n.hitT = 1; n.mood = -5; n.leader = null; if (n.hp > 0 && by === 'player' && Math.random() < 0.7) E.say(n, tl(n, 'ouch'), 1.8);
  FX.part(n.x, n.y + 1.1, n.z, 'blood', kind === 'gun' ? 5 : 3, 2);
  if (kind !== 'car' && dirx !== undefined && !n.air) { n.x += dirx * 0.35; n.z += dirz * 0.35; }
  if (n.hp <= 0) killNPC(n, by);
  else if (!n.air) {
    if (n.type === 'civ') {
      const tough = n.persona && n.persona.react === 'fight';
      if (by === 'player' && (n.aggr || (tough && kind !== 'gun' && kind !== 'car'))) {
        n.state = 'fight'; n.aggr = true;
        if (tough && !n.weapon && Math.random() < 0.35) { n.weapon = 'knife'; E.setHeld(n.h, 'knife'); UI.sub(n.name + '：（掏出西瓜刀）你死定了！', 2); }
      } else { n.state = 'flee'; n.fleeT = U.rand(6, 10); n.fx = p.x; n.fz = p.z; }
    } else if (by === 'player') n.state = 'fight';
  }
  if (by === 'player') {
    const ck = n.hp <= 0 ? 'kill' : kind === 'gun' ? 'gun' : kind === 'car' ? 'carhit' : 'hit';
    if (n.type === 'civ') G.crime(n.hp <= 0 ? 4 : 1, n.x, n.z, { kind: ck, caller: n.hp > 0 ? n : null });
    else if (n.type === 'cop') G.crime(n.hp <= 0 ? 10 : 4, n.x, n.z, { alarm: true, kind: ck });
    E.panic(n.x, n.z, 16, n);
  }
};
/* 附近路人驚慌逃跑 */
E.panic = function (x, z, r, except, kind) {
  kind = kind || (r >= 30 ? 'gun' : 'hit');
  for (const n of G.npcs) {
    if (n === except || n.type !== 'civ' || n.hp <= 0 || n.air || n.mission || n.aggr) continue;
    const s = n.state; if (s !== 'walk' && s !== 'talk' && s !== 'return' && s !== 'idle' && s !== 'chat' && s !== 'follow' && s !== 'react' && s !== 'watch') continue;
    const d = U.dist(n.x, n.z, x, z); if (d >= r) continue;
    n.feel = 'anxious';
    const t = n.trait || 'timid', flee = () => { n.state = 'flee'; n.fleeT = U.rand(5, 9); n.fx = x; n.fz = z; };
    if (n.indoor) { if (kind !== 'gun' && W.roomAt(x, z) !== n.room) continue; n.cowerT = G.t + 6; if (cdOK(n, 'pan', 5)) E.say(n, kind === 'gun' ? tl(n, 'gun') : '不要打壞我的店啦！', 2.4); continue; }
    if (kind === 'gun') { if (cdOK(n, 'pan', 5) && Math.random() < 0.4) E.say(n, tl(n, 'gun'), 2); flee(); continue; }
    if (cdOK(n, 'pan', 5) && Math.random() < 0.7) E.say(n, tl(n, 'fight'), 2.6);
    if (t === 'nosy' || (t === 'chill' && d > 7)) { n.wx = x; n.wz = z; n.prevS = 'walk'; n.state = 'watch'; n.reactT = U.rand(6, 11); }   // 圍觀、拍照
    else if (t === 'brave' && d < 11 && Math.random() < 0.5) { n.state = 'fight'; n.aggr = true; n.cd = 0.6; }                                // 見義勇為
    else flee();
  }
};
function provoke(n) {
  const p = G.player; if (n.hp <= 0 || n.removed) return;
  if (n.persona.react === 'cop') { G.crime(1, n.x, n.z, { alarm: true }); n.state = 'fight'; return; }
  if (n.persona.react === 'fight') {
    n.state = 'fight'; n.aggr = true; n.cd = 0.4;
    for (const m of G.npcs) if (m !== n && m.type === 'civ' && m.hp > 0 && m.state === 'walk' && m.persona && m.persona.react === 'fight' && U.dist(m.x, m.z, n.x, n.z) < 18) { m.state = 'fight'; m.aggr = true; }
  } else { n.state = 'flee'; n.fleeT = 6; n.fx = p.x; n.fz = p.z; }
}
function robNPC(n) {
  if (n.hp <= 0 || n.removed) return;
  if (n.persona.react === 'cop') { UI.sub('員警：搶警察？你膽子不小！', 2.5); G.crime(5, n.x, n.z, { alarm: true }); n.state = 'fight'; return; }
  if (n.persona.react === 'fight' && Math.random() < 0.6) { // 受害者反抗
    n.weapon = 'knife'; E.setHeld(n.h, 'knife'); n.state = 'fight'; n.aggr = true; n.cd = 0.5;
    G.crime(2, n.x, n.z, { kind: 'rob' }); UI.sub(n.name + '：想搶我？你找死！', 2.5); return;
  }
  E.spawnPickup('money', n.x + Math.sin(n.yaw) * 0.9, n.z + Math.cos(n.yaw) * 0.9, { amount: U.randi(60, 420), ttl: 40 });
  n.state = 'hands'; n.handT = 2.5; n.robbed = true; n.feel = 'anxious';
  G.crime(3, n.x, n.z, { kind: 'rob', caller: n });
  UI.sub(n.name + '：不、不要傷害我！錢都給你！', 2.5);
}
E.robNPC = robNPC; E.provoke = provoke;
/* 用槍指著路人：對方舉手投降 */
E.intimidate = function (n) {
  if (n.type !== 'civ' || n.hp <= 0 || n.air || n.mission || n.aggr) return false;
  if (n.state !== 'walk' && n.state !== 'return' && n.state !== 'idle' && n.state !== 'chat' && n.state !== 'follow' && n.state !== 'react' && n.state !== 'watch') return false;
  n.state = 'hands'; n.handT = 3; n.mood = -5; n.feel = 'anxious';
  G.crime(1, n.x, n.z, { kind: 'gun', caller: n });
  if (G.t - (E.intT || -9) > 3) { E.intT = G.t; UI.sub(n.name + '：不要開槍！', 1.8); }
  return true;
};
E.talkTo = function (n) {
  const p = G.player, ps = n.persona; if (!ps) return;
  n.prev = n.state === 'talk' ? 'walk' : (n.state === 'react' || n.state === 'watch') ? 'walk' : n.state; n.state = 'talk';
  const armed = p.cur !== 'fist' && p.cur !== 'bat', t = n.trait || 'chill';
  const NICE = { timid: '喔…你好。', grumpy: '嗯，好啦好啦。', brave: '唷，你好。', friendly: '你好你好！吃飽沒？', nosy: '你好啊～你住附近嗎？', chill: '嗨。' };
  const PRAISE = { timid: '真、真的嗎？謝謝……', grumpy: '少來，無事獻殷勤。', brave: '哈，算你有眼光。', friendly: '哎唷，你嘴巴真甜！', nosy: '真的假的？你再多說一點！', chill: '喔，謝啦。' };
  const BEG = { timid: '我、我只有這些……（給你 $20）', grumpy: '有手有腳，自己去賺！', brave: '男子漢大丈夫，跟人伸手？', friendly: '來，這 $30 拿去買便當。', nosy: '你是怎麼了？被騙錢喔？', chill: '沒零錢。' };
  const choices = [
    { text: '打招呼', fn: () => { n.mood += 1; n.waveT = G.t + 1.5; UI.dialog({ name: n.name, lines: [n.mood >= 2 ? ps.nice : NICE[t]] }); } },
    { text: '閒聊', fn: () => { const pr = U.pick(CHAT); n.mood += 0.5; UI.dialog({ name: n.name, lines: [U.pick(ps.lines), '（你：' + pr[0] + '）', pr[1]] }); } },
    { text: '稱讚對方', fn: () => { n.mood += t === 'grumpy' ? 0 : 1.5; UI.dialog({ name: n.name, lines: [PRAISE[t]] }); } },
    { text: '借點錢', fn: () => { const give = t === 'timid' ? 20 : t === 'friendly' ? 30 : 0; if (give && !n.begged) { n.begged = true; p.money += give; Sfx.cash(); } else n.mood -= 0.5; UI.dialog({ name: n.name, lines: [n.begged && !give ? '剛剛不是給過了？' : BEG[t]] }); } },
    { text: '嗆聲', fn: () => { n.mood -= 3; UI.dialog({ name: n.name, lines: [ps.mean], onEnd: () => provoke(n) }); } },
  ];
  if (n.keeper && G.roomMenu) choices.unshift({ text: '買東西', fn: () => G.roomMenu(n.room, n) });
  if (armed) choices.push({ text: '搶劫（亮出' + WEAPONS[p.cur].name + '）', fn: () => robNPC(n) });
  choices.push({ text: '離開' });
  UI.dialog({ name: n.name + (n.mood <= -2 ? '（對你沒好感）' : n.mood >= 2 ? '（跟你很熟）' : ''), lines: [n.mood <= -2 ? U.pick(SAY.avoid) : U.pick(ps.lines)], choices });
};

/* ================= 車輛 ================= */
const VSPEC = {
  sedan:   { len: 4.5,  wid: 1.8,  max: 36, acc: 11, turn: 2.1,  hp: 100, r: 1.12, name: '轎車' },
  hatch:   { len: 4.0,  wid: 1.76, max: 34, acc: 11, turn: 2.25, hp: 95,  r: 1.08, name: '掀背車' },
  suv:     { len: 4.65, wid: 1.92, max: 35, acc: 10, turn: 2.0,  hp: 125, r: 1.18, name: '休旅車' },
  van:     { len: 4.7,  wid: 1.8,  max: 30, acc: 9,  turn: 1.95, hp: 120, r: 1.14, name: '廂型車' },
  taxi:    { len: 4.5,  wid: 1.8,  max: 36, acc: 11, turn: 2.1,  hp: 100, r: 1.12, name: '計程車' },
  police:  { len: 4.5,  wid: 1.8,  max: 43, acc: 15, turn: 2.2,  hp: 150, r: 1.12, name: '警車' },
  truck:   { len: 4.7,  wid: 1.72, max: 27, acc: 8,  turn: 1.9,  hp: 140, r: 1.1,  name: '小發財貨車' },
  sports:  { len: 4.4,  wid: 1.92, max: 54, acc: 19, turn: 2.3,  hp: 95,  r: 1.16, name: '跑車' },
  // 跑車（模型在 sportscars.js）：grip 越大越不會甩尾；肌肉車、改裝車比較會滑
  super:    { len: 4.6,  wid: 2.0,  max: 64, acc: 25, turn: 2.5,  hp: 95,  r: 1.2,  name: '雷鋒超跑',     sport: true, grip: 9 },
  gt:       { len: 4.76, wid: 1.94, max: 60, acc: 20, turn: 2.35, hp: 110, r: 1.17, name: '長征 GT',      sport: true, grip: 8 },
  roadster: { len: 4.0,  wid: 1.76, max: 52, acc: 17, turn: 2.75, hp: 85,  r: 1.06, name: '風箏敞篷跑車', sport: true, grip: 8.5 },
  muscle:   { len: 4.9,  wid: 1.96, max: 57, acc: 22, turn: 2.0,  hp: 120, r: 1.2,  name: '蠻牛肌肉車',   sport: true, grip: 5.2 },
  tuner:    { len: 4.44, wid: 1.94, max: 55, acc: 19, turn: 2.6,  hp: 100, r: 1.16, name: '疾風改裝車',   sport: true, grip: 5.8 },
  ev:       { len: 4.7,  wid: 1.98, max: 62, acc: 28, turn: 2.4,  hp: 100, r: 1.2,  name: '流光電動超跑', sport: true, grip: 9 },
  scooter: { len: 1.85, wid: 0.7,  max: 27, acc: 13, turn: 2.9,  hp: 55,  r: 0.55, name: '機車' },
  // 大型車：mass 碰撞時的重量、brk 煞車減速度、cam 開車時鏡頭距離（聯結車掛拖車時再拉遠）
  bus:     { len: 11.2, wid: 2.5,  max: 22, acc: 3.2, turn: 0.62, hp: 340, r: 1.25, name: '公車',   big: true, mass: 6, brk: 10, cam: 15,   camY: 3.2 },
  dump:    { len: 8.6,  wid: 2.5,  max: 21, acc: 3.0, turn: 0.66, hp: 380, r: 1.25, name: '砂石車', big: true, mass: 7, brk: 9,  cam: 13,   camY: 3.0 },
  tanker:  { len: 9.4,  wid: 2.5,  max: 21, acc: 3.0, turn: 0.62, hp: 360, r: 1.25, name: '油罐車', big: true, mass: 7, brk: 9,  cam: 13.5, camY: 3.0 },
  semi:    { len: 6.3,  wid: 2.5,  max: 20, acc: 2.6, turn: 0.7,  hp: 420, r: 1.25, name: '聯結車', big: true, mass: 6, brk: 9,  cam: 12,   camY: 3.4 },
  trailer: { len: 12.6, wid: 2.5,  max: 20, acc: 0,   turn: 0,    hp: 420, r: 1.25, name: '聯結車', big: true, mass: 8, brk: 9 },
};
/* 大車的前軸 fa、後軸 ra（雙軸取中間）、聯結車鞍座 hitch、拖車插銷 king、車門位置 door：跟 trucks.js 的模型一致 */
for (const k in VSPEC) { const B = MD.BIG && MD.BIG[k]; if (VSPEC[k].big && B) Object.assign(VSPEC[k], { fa: B.fa, ra: B.ra, hitch: B.hitch, king: B.king, door: B.door || 0 }); }
E.VSPEC = VSPEC; E.vidN = 0;
const CCOL = [0xe6e8ea, 0xa9adb3, 0x1c1c1e, 0x2b4c7e, 0x8b1e1e, 0x4a5a3a, 0xc9b28a, 0x5a6470, 0x3a2a22];
const SCOL = [0x8e2a24, 0x2c4f74, 0xd9dad6, 0xc4c6c4, 0x1c1c1e, 0x2a2c30, 0x34495e, 0x6d7074, 0x6f7f76, 0xb3a68c, 0x55242c]; // 台灣路邊常見的機車顏色（白、灰、黑、暗紅、暗藍為主，不要玩具色）
const LIGHT_GEO = () => E._lg || (E._lg = new THREE.BoxGeometry(0.44, 0.08, 0.26));
E.spawnVehicle = function (type, x, z, yaw, o) {
  o = o || {}; const spec = VSPEC[type], big = !!spec.big, bopt = {};
  const color = o.color !== undefined ? o.color : big ? MD.bigPaint(type, bopt) : spec.sport ? MD.sportPaint(type, bopt) : type === 'taxi' ? 0xf2c40f : type === 'police' ? 0xf4f4f4 : type === 'truck' ? 0x2a5fa8 : type === 'scooter' ? U.pick(SCOL) : type === 'sports' ? U.pick([0xc0182a, 0xf39c12, 0x1abc9c, 0xf4f4f4]) : U.pick(CCOL);
  const gopt = (big || spec.sport) ? Object.assign(bopt, o.gopt || {}) : { cargo: type === 'truck' ? U.randi(0, 3) : 0, box: o.box };
  const g = new THREE.Mesh(MD.vehGeo(type, color, gopt), G.mat.pbr); g.castShadow = true; g.rotation.order = 'YXZ';
  const v = {
    type, spec, x, z, y: W.groundY(x, z), yaw, vdir: yaw, speed: 0, steer: 0, hp: spec.hp,
    fuel: o.fuel !== undefined ? o.fuel : U.rand(0.45, 1), color, g, driver: null, ai: null,
    police: type === 'police', dead: false, burn: 0, inp: null, wreckT: 0, home: o.home || null, gopt, spin: 0, vid: ++E.vidN, // vid：先後順序（路口讓車、互卡時誰先走）
  };
  if (MD.vehInfo(type).glass) { const gl = new THREE.Mesh(MD.glassGeo(type), G.mat.glass); gl.renderOrder = 2; g.add(gl); v.glass = gl; }
  if (type === 'police') {
    const r = new THREE.Mesh(LIGHT_GEO(), new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false })), bl = new THREE.Mesh(LIGHT_GEO(), new THREE.MeshBasicMaterial({ color: 0x2a5cff, toneMapped: false }));
    const ry = MD.vehInfo(type).roof + 0.09; r.position.set(0.37, ry, -0.2); bl.position.set(-0.37, ry, -0.2); r.visible = bl.visible = false; g.add(r); g.add(bl); v.lights = [r, bl];
  }
  g.position.set(x, v.y, z); g.rotation.y = yaw; scene.add(g); G.vehicles.push(v);
  if (big) bigInit(v, o);
  return v;
};
E.removeVeh = function (v) {
  if (G.player.veh === v || (v.tow && G.player.veh === v.tow)) return false;
  if (v.rider) { MD.freeHuman(v.rider); v.rider = null; }
  scene.remove(v.g); const i = G.vehicles.indexOf(v); if (i >= 0) G.vehicles.splice(i, 1); v.removed = true;
  if (v.home && !v.noRespawn) E.respawnQ.push({ spot: v.home, type: v.homeType || v.type, t: G.t + 60 });
  if (v.trl && !v.trl.removed) { const t = v.trl; v.trl = null; t.tow = null; E.removeVeh(t); } // 聯結車：車頭、拖車一起收
  if (v.tow && !v.tow.removed) { const h = v.tow; v.tow = null; h.trl = null; E.removeVeh(h); }
  return true;
};
E.recolor = function (v, color) { v.color = color; v.lodCur = 0; v.g.geometry = MD.vehGeo(v.type, color, v.gopt); };
/* 駕駛座上的人：null=沒人、數字=路人、'c'=員警、'p色碼'=玩家 */
E.setDriver = function (v, kind) {
  v.drvCur = kind;
  if (kind === null || kind === undefined) { if (v.drv) v.drv.visible = false; return; }
  const geo = MD.driverGeo(v.type, kind);
  if (!v.drv) { v.drv = new THREE.Mesh(geo, G.mat.pbr); v.g.add(v.drv); } else v.drv.geometry = geo;
  v.drv.visible = true;
};
function addRider(v) {
  const look = E.randLook(); look.hat = null; look.helmetColor = U.pick([0x222222, 0xe8e8e8, 0xc0392b, 0x2980b9, 0xf1c40f, 0xff8fb1]);
  if (v.gopt.box !== undefined) { look.top = 'vest'; look.inner = v.gopt.box; look.bag = null; }
  const h = E.makeHuman(look); h.g.position.set(0, MD.SEAT.y, MD.SEAT.z); E.pose(h, { sit: true, helmet: true }); v.g.add(h.g); v.rider = h;
}
/* 駕駛被拉下車：多數人逃跑，少數人會反抗 */
E.ejectDriver = function (v) {
  const p = G.player; let look = null;
  if (v.rider) { look = v.rider.look; v.g.remove(v.rider.g); MD.freeHuman(v.rider); v.rider = null; }
  else if (typeof v.drvKind === 'number') { // 下車的人要跟駕駛座上看到的那個人長得一樣
    const d = MD.DRV[v.drvKind % 5];
    look = Object.assign(E.randLook(), { female: false, face: 0, shirt: d[0], hair: d[1], skin: MD.SKIN[v.drvKind % 4], hairStyle: 'short', top: 'tee', bottom: 'pants', hat: null, logo: null, mask: false, glasses: 'sun' });
  }
  v.drvKind = undefined;
  const ps = U.pick(PERSONAS);
  const side = v.spec.wid / 2 + 0.9, x = v.x + Math.cos(v.yaw) * side, z = v.z - Math.sin(v.yaw) * side;
  const n = E.spawnNPC({ type: 'civ', persona: ps, name: U.pick(ps.names), look: look || E.randLook(), x, z, temp: true, state: 'flee', fleeT: 10, fx: v.x, fz: v.z, trait: U.pick(TRAITS[ps.id] || ['chill']) });
  if (ps.react === 'fight' && Math.random() < 0.6) { n.state = 'fight'; n.aggr = true; UI.sub(n.name + '：敢搶我的車？給我下來！', 2.5); }
  else UI.sub('駕駛：' + U.pick(['搶劫啊！！', '我的車！！', '救命喔！有人搶車！']), 2.2);
  W.collide(n, 0.35);
  return n;
};

const ZERO = { thr: 0, st: 0, hb: false };
function staticCollide(v) {
  const s = v.spec, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
  const offs = v.type === 'scooter' ? [0] : s.big ? bigOffs(s) : [s.len * 0.28, -s.len * 0.28];
  let hn = null;
  for (const off of offs) {
    const q = { x: v.x + sn * off, z: v.z + cs * off }, n = v.hwRi >= 0 && v.y > 0.6 ? W.hwMove(q, s.r, v) : (W.collide(q, s.r) || W.hwMove(q, s.r, v)); // 在國道橋面上：不跟橋下的東西碰撞，只擋護欄
    if (n) { v.x = q.x - sn * off; v.z = q.z - cs * off; hn = n; }
  }
  if (hn) {
    const vx = Math.sin(v.vdir) * v.speed, vz = Math.cos(v.vdir) * v.speed, vn = vx * hn.x + vz * hn.z;
    if (vn < 0) {
      const imp = -vn, sp = Math.abs(v.speed);
      if (imp > 7) {
        E.damageVeh(v, (imp - 5) * (s.big ? 0.8 : 1.5), false);
        Sfx.crash(Sfx.vol(v.x, v.z) * Math.min(1, imp / 20));
        FX.part(v.x + sn * 2, 0.7, v.z + cs * 2, 'spark', 6, 4);
        if (v.driver === 'player') { G.shake = Math.max(G.shake, Math.min(1, imp / (s.big ? 14 : 25))); if (v.type === 'scooter' && imp > 14) G.hurtPlayer((imp - 10) * 1.5, null); }
      }
      v.speed *= Math.max(0, 1 - (imp / (sp + 0.01)) * 0.85);
    }
  }
  v.y = W.groundY(v.x, v.z, v.y); // 國道橋面：照目前的高度找站在哪一層
}
/* 玩家／追逐警車用的街機式物理（含甩尾、油量、雨天打滑） */
E.physDrive = function (v, thr, st, hb, dt) {
  const s = v.spec, big = !!s.big; // 大車：方向盤回得慢、加速慢、煞車距離長、倒車慢，而且是以後軸為中心轉（車頭甩出去）
  if (v.fuel <= 0 && thr > 0) thr = 0;
  const asst = !!(v.inp && v.inp.assist); // 玩家用手機搖桿開：抓地輔助
  v.steer = U.lerp(v.steer, st, Math.min(1, (big ? 3.2 : asst ? 6 : 8) * dt));
  const max = s.max * (v.hp < s.hp * 0.3 ? 0.6 : 1);
  if (thr > 0) { v.speed += (v.speed < 0 ? (big ? 12 : 28) : s.acc * Math.max(0, 1 - v.speed / max)) * dt * Math.min(1, thr); v.fuel = Math.max(0, v.fuel - dt * 0.0016 * (0.4 + Math.abs(v.speed) / s.max)); }
  else if (thr < 0) { if (v.speed > 0.5) v.speed -= (s.brk || 26) * dt * Math.max(0.35, Math.min(1, -thr)); else { v.speed -= s.acc * 0.5 * dt; const rv = big ? -4.5 : -9; if (v.speed < rv) v.speed = rv; } }
  else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (big ? 0.9 + Math.abs(v.speed) * 0.07 : 2 + Math.abs(v.speed) * 0.25) * dt);
  if (hb) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (big ? 8 : 16) * dt);
  const tr = s.turn / (1 + Math.abs(v.speed) / 22) * (hb ? 1.5 : 1);
  const piv = big && s.ra !== undefined, prx = piv ? v.x + Math.sin(v.yaw) * s.ra : 0, prz = piv ? v.z + Math.cos(v.yaw) * s.ra : 0;
  v.yaw -= v.steer * tr * U.clamp(v.speed / 5, -1, 1) * dt;
  if (piv) { v.x = prx - Math.sin(v.yaw) * s.ra; v.z = prz - Math.cos(v.yaw) * s.ra; }
  const wet = (G.rain || 0) > 0.3 ? 0.6 : 1;
  v.vdir = U.angLerp(v.vdir, v.yaw, (hb ? (big ? 2.6 : 1.8) : v.type === 'scooter' ? 12 : big ? 10 : (s.grip || 7)) * (asst && !hb ? 2.4 : 1) * (asst ? Math.max(wet, 0.85) : wet) * dt);
  v.x += Math.sin(v.vdir) * v.speed * dt; v.z += Math.cos(v.vdir) * v.speed * dt;
  staticCollide(v);
  if (piv) { v.rx = v.x + Math.sin(v.yaw) * s.ra; v.rz = v.z + Math.cos(v.yaw) * s.ra; v.fx = undefined; }
};
/* 沿著自己的路線往前 d 公尺（從車身中心算）的車道點：超過這段路就接到下一段（用下一段自己的車道位置） */
function routePt(v, ai, d, off) {
  const e = ai.e, s = ai.s + (ai.fwd ? d : -d), len = e.len;
  if (s >= 0 && s <= len) return W.edgePt(e, s, off * (ai.fwd ? 1 : -1));
  const n = ai.next; if (!n) return W.edgePt(e, U.clamp(s, 0, len), off * (ai.fwd ? 1 : -1));
  const over = Math.min(s > len ? s - len : -s, n.e.len);
  return W.edgePt(n.e, n.fwd ? over : n.e.len - over, (laneOff(v, n.e) + off - ai.off) * (n.fwd ? 1 : -1)); // 正在繞障礙物：下一段路也偏一樣多
}
/* 沿著自己接下來的路線（這段路、下一段路）距離 d 的地方：路中心點、行進方向 (fx,fz)、右手邊 (rx,rz)、那段路的車道位置 lo、路寬 w */
function routeFrame(v, ai, d) {
  let e = ai.e, fwd = ai.fwd, s = ai.s + (fwd ? d : -d), lo = ai.off;
  if (s < 0 || s > e.len) { const n = ai.next; if (n && n.e) { const over = Math.min(s > e.len ? s - e.len : -s, n.e.len); e = n.e; fwd = n.fwd; s = fwd ? over : e.len - over; lo = laneOff(v, e); } else s = U.clamp(s, 0, e.len); }
  const c = W.edgePt(e, s, 0), sg = fwd ? 1 : -1;
  return { x: c.x, z: c.z, rx: -c.dz * sg, rz: c.dx * sg, fx: c.dx * sg, fz: c.dz * sg, lo, w: e.w, d };
}
/* 點 (x,z) 投影到前方路線 PATH（車身中心 → 兩個車道點）：PJ.u 沿路線的距離、PJ.d 離路線多遠；在車身中心後面、超過路線終點回 false */
const PATH = [0, 0, 0, 0, 0, 0, 0], PJ = { u: 0, d: 0 };
function pathProj(P, x, z) {
  let ok = false;
  for (let k = 0; k < 2; k++) {
    const ax = P[2 * k], az = P[2 * k + 1], sx = P[2 * k + 2] - ax, sz = P[2 * k + 3] - az, l2 = sx * sx + sz * sz; if (l2 < 1e-6) continue;
    let t = ((x - ax) * sx + (z - az) * sz) / l2;
    if (k === 0 && t < 0) return false;
    if (k === 1 && t > 1 && !ok) return false;
    t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = ax + sx * t - x, qz = az + sz * t - z, d = Math.sqrt(qx * qx + qz * qz);
    if (!ok || d < PJ.d) { PJ.d = d; PJ.u = (k ? P[6] : 0) + t * Math.sqrt(l2); ok = true; }
  }
  return ok;
}
const ONE = [0], carEnds = s => s.cends || (s.cends = [-(s.len / 2 - s.wid / 2), 0, s.len / 2 - s.wid / 2]); // 車身沿中線取三點（頭、中、尾）
/* 人站在路面上才擋車（站在人行道邊、公車站牌下等車的人不算：公車靠站會貼著人行道） */
const onRoad = (v, ai, n, u) => { const F = routeFrame(v, ai, u); return Math.abs((n.x - F.x) * F.rx + (n.z - F.z) * F.rz) < F.w / 2 + 0.2; };
/* 前方擋路：沿著自己接下來要走的路線（含轉彎、下一段路）看，不是只看車頭正前方——轉彎時、路口裡橫過來的車也看得到 */
function blockedAhead(v) {
  const ai = v.ai, p = G.player, hl = v.spec.len / 2, reach = v.spec.big ? 6 + v.speed * 1.5 : 4 + v.speed * 0.9, Lp = hl + reach + 1;
  const off = ai.offNow !== undefined ? ai.offNow : ai.off, q1 = routePt(v, ai, Lp * 0.5, off), q2 = routePt(v, ai, Lp, off), P = PATH;
  P[0] = v.x; P[1] = v.z; P[2] = q1.x; P[3] = q1.z; P[4] = q2.x; P[5] = q2.z; P[6] = Math.hypot(q1.x - v.x, q1.z - v.z);
  blockedAhead.o = null; const R = Lp + 14, w0 = v.spec.wid / 2 + 0.25, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), ign = ai.ignT > G.t ? ai.ign : null; let best = null, bu = 1e9;
  for (const o of G.vehicles) {
    if (o === v || o === v.trl || o.spec.boat || Math.abs((o.y || 0) - (v.y || 0)) > 2.5 || (ign && (o === ign || o.tow === ign))) continue; // 高架上下兩層不算
    const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
    const ox = Math.sin(o.yaw), oz = Math.cos(o.yaw);
    if (ox * fx + oz * fz < -0.5 && o.ai && o.ai.dodge > 0) ai.hugT = G.t + 0.8; // 對向有車正在繞路邊停的車：靠右邊讓它過
    if (dx * fx + dz * fz < 0 && ox * fx + oz * fz > 0.5) continue; // 跟在後面的車不算
    const lat = w0 + o.spec.wid / 2, ends = o.spec.big ? bigOffs(o.spec) : carEnds(o.spec); /* 機車也取頭中尾（橫停在路邊的機車會凸進路面） */
    for (const k of ends) { if (!pathProj(P, o.x + ox * k, o.z + oz * k) || PJ.d >= lat || PJ.u < 0.2) continue; if (PJ.u - hl < reach + o.spec.wid / 2 && PJ.u < bu) { bu = PJ.u; best = o; } }
  }
  ai.blkO = null;
  if (best) {
    const o = best, own = o.tow || o, oa = own.ai; blockedAhead.o = o; ai.blkO = own;
    let cyc = false, mn = v.vid; if (oa && oa.mode !== 'free') { let c = own; for (let i = 0; i < 8 && c && c.ai; i++) { if (c.vid < mn) mn = c.vid; const b = c.ai.blkO; if (b === v) { cyc = true; break; } c = b; } }
    if (cyc && mn === v.vid) { if (!(ai.mut0 > 0)) ai.mut0 = G.t; if (G.t - ai.mut0 > 1) { ai.ign = own; ai.ignT = G.t + 2.5; ai.mut0 = 0; } } else ai.mut0 = 0; // 幾台車繞一圈互相擋住（A 等 B、B 等 C、C 等 A）超過 1 秒：裡面最早來的那台先走，其他繼續等
    if (oa && oa.bus && oa.bus.dwell > 0) return 'stop'; return (oa && oa.mode !== 'free') ? 'ai' : 'obst'; // 拖車算車頭的；停站的公車：後面的車會繞過去
  }
  if (!p.veh && !p.dead && Math.abs(p.y - (v.y || 0)) < 2.5 && Math.abs(p.x - v.x) < R && Math.abs(p.z - v.z) < R) {
    if (pathProj(P, p.x, p.z) && PJ.u > 0.2 && PJ.u < reach + 2.5 && PJ.d < v.spec.wid / 2 + 0.6 && onRoad(v, ai, p, PJ.u)) { blockedAhead.ped = p; return 'obst'; }
  }
  for (const n of G.npcs) {
    if (n.hp <= 0 || Math.abs((n.y || 0) - (v.y || 0)) > 2.5 || (n.und && !G.undead.brake(v, n))) continue; // 殭屍擋在路上：先煞車、繞開，等一下還不走就慢慢開過去（undead.js）
    const dx = n.x - v.x, dz = n.z - v.z; if (Math.abs(dx) > 20 || Math.abs(dz) > 20) continue;
    if (pathProj(P, n.x, n.z) && PJ.u > 0.2 && PJ.u < reach + 2 && PJ.d < v.spec.wid / 2 + 0.5 && onRoad(v, ai, n, PJ.u)) { blockedAhead.ped = n; return 'ped'; }
  }
  return null;
}
/* ===== 路口讓車 =====
   要開進三條路以上交會的路口前先「預約」：自己穿過路口的路線（進路口點 → 路口中心的車道點 → 出路口點）跟正在路口裡（已預約）的車、
   或在路口前等比較久的車的路線交叉，就在停止線前等；出口那段路塞住、整台車開不出去也不進去（不卡在路口中間）。車尾離開路口才放掉預約。 */
const ptSeg2 = (px, pz, ax, az, bx, bz) => { const sx = bx - ax, sz = bz - az, l2 = sx * sx + sz * sz; let t = l2 > 1e-9 ? ((px - ax) * sx + (pz - az) * sz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = ax + sx * t - px, qz = az + sz * t - pz; return qx * qx + qz * qz; };
function segSeg2(ax, az, bx, bz, cx, cz, dx, dz) {
  const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax), o3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), o4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0;
  return Math.min(ptSeg2(ax, az, cx, cz, dx, dz), ptSeg2(bx, bz, cx, cz, dx, dz), ptSeg2(cx, cz, ax, az, bx, bz), ptSeg2(dx, dz, ax, az, bx, bz));
}
function pathsHit(P, Q, tol) { const t2 = tol * tol; for (let i = 0; i + 3 < P.length; i += 2) for (let j = 0; j + 3 < Q.length; j += 2) if (segSeg2(P[i], P[i + 1], P[i + 2], P[i + 3], Q[j], Q[j + 1], Q[j + 2], Q[j + 3]) < t2) return true; return false; }
function jPath(v, ai, J, n) {
  const e = ai.e, sg = ai.fwd ? 1 : -1, off = ai.off * sg, back = J.r + v.spec.len / 2 + 1;
  const a = W.edgePt(e, ai.fwd ? Math.max(0, e.len - back) : Math.min(e.len, back), off), b = W.edgePt(e, ai.fwd ? e.len : 0, off);
  const o2 = laneOff(v, n.e) * (n.fwd ? 1 : -1), d2 = Math.min(n.e.len, J.r + v.spec.len / 2 + 1), c0 = W.edgePt(n.e, n.fwd ? 0 : n.e.len, o2), c = W.edgePt(n.e, n.fwd ? d2 : n.e.len - d2, o2);
  return [a.x, a.z, (b.x + c0.x) / 2, (b.z + c0.z) / 2, c.x, c.z];
}
/* 預約的路線：已經開到出口那段路的車，只算它現在車身佔的位置（路口很密時，它停在下一個路口的線前，不要還擋著上一個路口） */
const BODY = [0, 0, 0, 0];
function rsvPath(r) { const o = r.v, oa = o.ai; if (oa.e !== r.ex || oa.fwd !== r.exFwd) return r.p; const k = o.spec.len / 2 - o.spec.wid / 2 + (o.trl ? o.trl.spec.len : 0), fx = Math.sin(o.yaw), fz = Math.cos(o.yaw); BODY[0] = o.x - fx * k; BODY[1] = o.z - fz * k; BODY[2] = o.x + fx * (o.spec.len / 2 - o.spec.wid / 2); BODY[3] = o.z + fz * (o.spec.len / 2 - o.spec.wid / 2); return BODY; }
const jLive = r => !r.v.removed && r.v.ai && r.v.ai.mode !== 'free' && r.v.ai.rsv && r.v.ai.rsv.indexOf(r) >= 0;
function exitRoom(v, ai, J) { // 出口那段路在路口外面有沒有空間停整台車（路段從路口中心算起）；路夠寬時汽車不管機車（機車騎路邊）
  const n = ai.next, need = J.r + v.spec.len + (v.trl ? v.trl.spec.len : 0) + 1.5, skipSc = v.type !== 'scooter' && n.e.w >= 10;
  for (const o of G.vehicles) { const oa = o.ai; if (o === v || !oa || oa.e !== n.e || oa.fwd !== n.fwd || oa.mode === 'free' || (skipSc && o.type === 'scooter')) continue; const d = n.fwd ? oa.s : n.e.len - oa.s; if (d - o.spec.len / 2 < need && o.speed < 2.5) return false; }
  return true;
}
function dropRsv(ai, J) { const R = ai.rsv; if (R) for (let i = R.length - 1; i >= 0; i--) if (R[i].J === J) { const a = J.rs, k = a ? a.indexOf(R[i]) : -1; if (k >= 0) a.splice(k, 1); R.splice(i, 1); } }
function jYield(v, ai, J, rem, tgt, blk) {
  const R = ai.rsv || (ai.rsv = []), n = ai.next, ds = rem - (J.sig ? J.r + 4.4 : J.r + 2.5) - v.spec.len / 2;
  for (const r of R) if (r.J === J) { if (blk && ds > 0.5 && v.speed < 0.5) { dropRsv(ai, J); break; } return tgt; } // 已經預約了（還沒進路口就被前面擋住停下來：先放掉，不要讓別的方向的車白等）
  if (ds > 3 + v.speed * 0.5 + v.speed * v.speed / 14 || (blk && ds > 1)) return tgt; // 還遠、或前面還有車在排
  const path = jPath(v, ai, J, n), w = v.spec.wid;
  let full = false, ok = ds < -0.6 || (ai.police && G.player.wanted > 0) || (!!ai.jw && ai.jw.J === J && G.t - ai.jw.t0 > 12); // 已經壓過停止線（來不及停）、出勤的警車、等超過 12 秒（路口很密互相等）：直接進去（前面有車還是會停，不會撞上）
  if (!ok) {
    ok = true; const rs = J.rs || (J.rs = []), t0 = ai.jw && ai.jw.J === J ? ai.jw.t0 : G.t;
    for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (!jLive(r)) { rs.splice(i, 1); continue; } if (r.en === ai.e && r.enFwd === ai.fwd) continue; /* 同一條車道前後跟著走的車：跟車距離自己會管 */ if (pathsHit(path, rsvPath(r), (w + r.w) / 2 + 0.4)) { ok = false; break; } }
    const wq = J.wq; if (ok && wq) for (let i = wq.length - 1; i >= 0; i--) { const q = wq[i], qa = q.v.ai; if (q.v === v) continue; if (q.v.removed || !qa || qa.jw !== q) { wq.splice(i, 1); continue; } if (q.t0 < t0 - 0.01 && G.t - q.t0 > 2.5 && !q.full && G.t - q.tl < 0.3 && !(q.en === ai.e && q.enFwd === ai.fwd) && pathsHit(path, q.p, (w + q.w) / 2 + 0.4)) { ok = false; break; } } // 等比較久的車先走（不會一直插隊）
    if (ok && !exitRoom(v, ai, J)) { ok = false; full = true; }
  }
  if (ok) {
    const r = { v, J, p: path, w, en: ai.e, enFwd: ai.fwd, ex: n.e, exFwd: n.fwd, need: J.r + v.spec.len / 2 + (v.trl ? v.trl.spec.len : 0) + 1.5 };
    (J.rs || (J.rs = [])).push(r); R.push(r);
    if (ai.jw) { const k = J.wq ? J.wq.indexOf(ai.jw) : -1; if (k >= 0) J.wq.splice(k, 1); ai.jw = null; }
    return tgt;
  }
  if (!ai.jw || ai.jw.J !== J) { ai.jw = { v, J, p: path, w, en: ai.e, enFwd: ai.fwd, t0: G.t }; (J.wq || (J.wq = [])).push(ai.jw); } else ai.jw.p = path;
  ai.jw.full = full; ai.jw.tl = G.t; // 出口塞住在等的：別的方向的車不用讓它；tl：最後一次在線前要求（等紅燈、被前車擋住時就不算在排）
  ai.stuck = 0; ai.jWait = (ai.jWait || 0) + 1;
  return Math.min(tgt, ds < 0.8 ? 0 : Math.sqrt(2 * 6 * Math.max(0, ds - 0.5)));
}
function jRelease(v, ai) { // 車尾離開路口（或改走別條）就放掉預約
  const R = ai.rsv; if (!R || !R.length) return;
  for (let i = R.length - 1; i >= 0; i--) {
    const r = R[i]; let done;
    if (ai.e === r.ex && ai.fwd === r.exFwd) done = (ai.fwd ? ai.s : ai.e.len - ai.s) > r.need;
    else done = ai.e !== r.en;
    if (done) { R.splice(i, 1); const a = r.J.rs, k = a ? a.indexOf(r) : -1; if (k >= 0) a.splice(k, 1); }
  }
}
/* 車道座標：c＝路中心在自己這個位置的點，(rx,rz)＝行進方向的右手邊（跟 ai.off 同一個正負），(fx,fz)＝行進方向 */
function laneFrame(ai) { const c = W.edgePt(ai.e, ai.s, 0), sg = ai.fwd ? 1 : -1; return { x: c.x, z: c.z, rx: -c.dz * sg, rz: c.dx * sg, fx: c.dx * sg, fz: c.dz * sg }; }
const passed = (v, o) => (o.x - v.x) * Math.sin(v.yaw) + (o.z - v.z) * Math.cos(v.yaw) < -(o.spec.len / 2 + v.spec.len / 2 + 0.5);
/* 繞過擋路的東西（路邊停的車、壞掉的車、停站的公車、路人）：只往路中間偏需要的寬度。沿著自己接下來要走的路線（轉彎、下一段路也算）看繞過去的那條線：
   對向開過來的車（夠近）、旁邊或後面跟很近的同向車、橫過來的車、別的停著的車，有就先不繞（停著等）；車身會超出路面、碰到房子也不繞 */
const PED_SPEC = { wid: 0.8, len: 0.8 }; // 路人當成 0.8 m 見方的障礙物
function dodgeShift(v, ai, blk, o) {
  const S0 = v.spec, hw = S0.wid / 2; let need = 3.2, uo = 3;
  if (o) {
    uo = Math.max(0, (o.x - v.x) * Math.sin(v.yaw) + (o.z - v.z) * Math.cos(v.yaw));
    const F = routeFrame(v, ai, uo), oOff = (o.x - F.x) * F.rx + (o.z - F.z) * F.rz, ca = Math.abs(Math.sin(o.yaw) * F.fx + Math.cos(o.yaw) * F.fz), ext = ca * o.spec.wid / 2 + Math.sqrt(Math.max(0, 1 - ca * ca)) * o.spec.len / 2;
    need = Math.max(0.6, F.lo - (oOff - ext - hw - 0.45)); // 離障礙物留 0.45 m（看前方的判斷是 0.25 m，留一點餘裕）
  }
  if (need > 4.2) return 0; // 要偏太多（擋在路中間）：不繞
  const pass = uo + (o ? o.spec.len / 2 : 1) + S0.len / 2 + 3, D = pass + 30, FS = [];
  for (let d = 0; d <= D; d += 6) { const F = routeFrame(v, ai, d), nOff = F.lo - need; if (d <= pass + 6 && (nOff - hw < -F.w / 2 + 0.1 || W.hitsSolid(F.x + F.rx * nOff, F.z + F.rz * nOff, Math.max(0.3, hw - 0.1)))) return 0; FS.push(F); } // 路太窄、會碰到房子
  const own = o ? (o.tow || o) : null;
  for (const q of G.vehicles) {
    if (q === v || q === v.trl || q === o || q.removed || q.spec.boat || (own && (q === own || q.tow === own)) || Math.abs((q.y || 0) - (v.y || 0)) > 2.5) continue;
    if (Math.abs(q.x - v.x) > D + 20 || Math.abs(q.z - v.z) > D + 20) continue;
    let F = FS[0], bd = 1e9; for (const f of FS) { const d2 = (q.x - f.x) * (q.x - f.x) + (q.z - f.z) * (q.z - f.z); if (d2 < bd) { bd = d2; F = f; } }
    const hd = Math.sin(q.yaw) * F.fx + Math.cos(q.yaw) * F.fz, ca = Math.abs(hd), ext = ca * q.spec.wid / 2 + Math.sqrt(Math.max(0, 1 - ca * ca)) * q.spec.len / 2;
    const qs = Math.abs(q.speed || 0), stq = qs < 0.3 && !(q.ai && q.ai.mode !== 'free');
    let lat = (q.x - F.x) * F.rx + (q.z - F.z) * F.rz, mg = stq ? 0.25 : 0.4;
    if (hd < -0.3 && qs > 0.5 && q.ai && q.ai.mode !== 'free' && q.ai.e && !q.ai.e.mw && !q.ai.e.o) { const h = -(F.w / 2 - 0.1 - q.spec.wid / 2); if (h < lat) { lat = h; mg = 0.25; } } // 對向開過來的車會靠右讓（hugT）
    if (Math.abs(lat - (F.lo - need)) > ext + hw + mg) continue; // 不在繞過去的那條線上
    const u = F.d + (q.x - F.x) * F.fx + (q.z - F.z) * F.fz, hl = (q.spec.len + S0.len) / 2;
    if (stq) { if (u > -hl && u < pass + hl) return 0; } // 那邊也停著車
    else if (hd < -0.3) { if (u > -hl && u < pass + 8 + qs * 3) return 0; } // 對向來車：繞完之前會碰到
    else if (hd > 0.3) { if (u > -(hl + 1 + qs * 0.5) && u < hl + 2) return 0; } // 同向：在旁邊、或後面近到煞不住（後面的車看到前面有車會煞車）
    else if (u > -(S0.len / 2 + 1) && u < pass + 10) return 0; // 橫過來的
  }
  return need;
}
/* 國道換車道前：目標車道前後有沒有車（後面快速接近的車也算） */
function laneFree(v, ai, nOff) {
  const F = laneFrame(ai);
  for (const q of G.vehicles) {
    if (q === v || q === v.trl || q.spec.boat || Math.abs((q.y || 0) - (v.y || 0)) > 2.5) continue;
    const dx = q.x - v.x, dz = q.z - v.z; if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue;
    if (Math.abs((q.x - F.x) * F.rx + (q.z - F.z) * F.rz - nOff) > 2.6) continue;
    const f = dx * F.fx + dz * F.fz, half = (q.spec.len + v.spec.len) / 2;
    if (f > -half - 6 - Math.max(0, q.speed - v.speed) * 2.5 && f < half + 4 + Math.max(0, v.speed - q.speed) * 1.5) return false;
  }
  return true;
}
/* 車身碰到房子、牆（窄巷、房子太靠路邊、路口轉角）：往沒碰到的那一邊偏一點，離開了再慢慢回到車道。
   只檢查玩家附近 110 公尺內的車、每台每 0.12 秒一次（遠處看不到，不花這個時間） */
function wallNudge(v, ai, dt) {
  if ((ai.wnT = (ai.wnT === undefined ? Math.random() * 0.12 : ai.wnT) - dt) > 0) return; ai.wnT = 0.12;
  const p = G.player; if (Math.abs(v.x - p.x) > 110 || Math.abs(v.z - p.z) > 110) { ai.nud = 0; return; }
  const s = v.spec, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = -fz, rz = fx, r = s.wid / 2 - 0.05, o = v.type === 'scooter' ? 0 : s.len / 2 - s.wid / 2;
  const hitAt = sh => W.hitsSolid(v.x + fx * o + rx * sh, v.z + fz * o + rz * sh, r) || (o > 0 && W.hitsSolid(v.x - fx * o + rx * sh, v.z - fz * o + rz * sh, r));
  const nud = ai.nud || 0;
  if (hitAt(0)) { const goL = !hitAt(-0.45) || hitAt(0.45); ai.nud = U.clamp(nud + (goL ? 0.3 : -0.3), -1.2, Math.max(0, ai.off) + 0.8); }
  else if (nud) { const back = Math.sign(nud) * Math.min(Math.abs(nud), 0.2); if (!hitAt(back + Math.sign(nud) * 0.15)) ai.nud = nud - back; }
}
/* 車流在路網上：ai = { e 路段, fwd 方向, s 從路段 a 端算起的距離, off 往右偏的車道位置 } */
const laneOff = (v, e) => { if (e.mw && e.w > 5 && e.o) { /* 雙向的匝道照一般道路靠右開（不然兩個方向的車道疊在一起） */ const ln = Math.max(1, Math.round((e.w - 1) / 3.3)), lw = (e.w - 1) / ln, k = v.spec.big ? ln - 1 : Math.floor((v.lane === undefined ? (v.lane = Math.random()) : v.lane) * ln); return -e.w / 2 + 0.5 + (k + 0.5) * lw; } /* 國道：分車道開，大車走外側車道 */ const sc = v.type === 'scooter'; if (e.o) return sc ? Math.max(0, e.w / 2 - 1) : 0; return sc ? Math.max(1.2, e.w / 2 - 0.9) : Math.max(1.4, Math.min(e.w / 4, 3.4)); };
const edgeDir = (e, fromJ) => { const r = W.roads[e.ri], p = r.p; let i = e.a === fromJ ? e.i0 : e.i1, j = e.a === fromJ ? e.i0 + 1 : e.i1 - 1; const dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
const allowed = (e, fwd) => !e.market && !(e.o === 1 && !fwd) && !(e.o === -1 && fwd); // 夜市路段是行人徒步區：車流不開進去
/* 在路段盡頭選下一段：多半直走或走大路；警車往目標方向 */
function chooseNext(v) {
  const ai = v.ai, jEnd = ai.fwd ? ai.e.b : ai.e.a, J = W.junctions[jEnd], inD = edgeDir(ai.e, jEnd);
  const din = [-inD[0], -inD[1]];
  let best = null, bs = -1e9;
  const tg = ai.police && G.player.wanted > 0 ? (ai.sees ? G.player : (G.player.lastSeen || G.player)) : ai.goal || null;
  for (const id of J.e || []) {
    const o = W.edges[id]; if (o === ai.e && (J.e || []).length > 1) continue;
    const fwd = o.a === jEnd; if (!allowed(o, fwd) || (o.mw && v.type === 'scooter')) continue; // 機車不能上國道
    const d = edgeDir(o, jEnd), straight = d[0] * din[0] + d[1] * din[1];
    let sc = straight * 1.6 + (10 - o.c) * 0.25 + Math.random() * 1.8; if (o.mw === 2 && !ai.e.mw) sc -= 1.2; // 平面道路的車不要每台都開上匝道
    if (v.spec.big) sc += straight * 1.5 - (bigRoad(v.type, o) ? 0 : 8); // 大車：少轉彎、不開進小路
    if (tg) { const tx = tg.x - J.x, tz = tg.z - J.z, tl = Math.hypot(tx, tz) || 1; sc = (d[0] * tx + d[1] * tz) / tl * 4 + Math.random() * 0.8; }
    if (sc > bs) { bs = sc; best = { e: o, fwd, turn: straight < 0.7, right: d[1] * din[0] - d[0] * din[1] > 0.3 }; }
  }
  ai.next = best || { e: ai.e, fwd: !ai.fwd, turn: true };
  return true;
}
/* 一般車流：沿車道行駛、路口轉彎減速、紅燈停、遇障礙煞車或繞過 */
function laneDrive(v, dt) {
  const ai = v.ai;
  if (!ai.next) { chooseNext(v); if (v.spec.big && ai.next.e === ai.e && !v.g.visible) { E.removeVeh(v); return; } } // 大車走到死路：沒人看到就收掉（不在原地迴轉）
  let tgt = ai.e.mw === 1 ? 19.5 + ai.cruise * 0.75 : ai.e.mw ? 11 + ai.cruise * 0.5 : ai.cruise * (ai.e.c <= 4 ? 1.15 : ai.e.c <= 5 ? 1 : ai.e.c <= 7 ? 0.72 : 0.5); // 國道主線 90～110 km/h、匝道 60 km/h 左右
  if (v.spec.big && ai.e.mw === 1) tgt = Math.min(tgt, 22 + ai.cruise * 0.15); // 國道上的大車：80～85 km/h
  jRelease(v, ai);
  const siren = ai.police && G.player.wanted > 0;
  let blk = blockedAhead(v);
  if (blk === 'ai' && ai.e.mw) { // 國道：不急煞，跟著前車的速度開；被慢車擋住就換到左邊（或右邊）的車道超車（那個車道要空著）
    const o = blockedAhead.o.tow || blockedAhead.o; tgt = Math.min(tgt, Math.max(0, o.speed * 0.95 - 0.4)); blk = null; ai.stuck = 0;
    ai.slowT = (ai.slowT || 0) + dt; ai.lcCd = (ai.lcCd || 0) - dt;
    if (ai.slowT > 1.2 && ai.lcCd <= 0 && !v.spec.big && ai.e.w > 5 && ai.e.o && o.speed < tgt + 3) {
      const ln = Math.max(1, Math.round((ai.e.w - 1) / 3.3)), k = Math.floor((v.lane === undefined ? 0.5 : v.lane) * ln), nk = k > 0 ? k - 1 : k + 1;
      if (ln > 1 && nk < ln) { const l0 = v.lane; v.lane = (nk + 0.5) / ln; const nOff = laneOff(v, ai.e); if (laneFree(v, ai, nOff)) { ai.lc = ai.lc === undefined ? ai.off : ai.lc; ai.off = nOff; ai.lcCd = 5; ai.slowT = 0; } else { v.lane = l0; ai.lcCd = 0.7; } }
    }
  } else ai.slowT = 0;
  if (blk) {
    tgt = 0; ai.stuck += dt; const bp = blockedAhead.o, bo = bp ? (bp.tow || bp) : null;
    if (ai.stuck > 1.5 && !ai.honked && blk === 'obst') { if (v.spec.big && Sfx.airHorn) Sfx.airHorn(Sfx.vol(v.x, v.z) * 0.8); else Sfx.horn(Sfx.vol(v.x, v.z) * 0.8); ai.honked = true; }
    const stat = blk === 'stop' || (!!bo && bo !== G.player.veh && bo.speed < 0.3 && !(bo.ai && bo.ai.mode !== 'free')); // 路邊停的、壞掉的車、停站的公車：不用等，馬上試著繞
    if (ai.dodge > 0 && blk === 'ai' && bo && Math.sin(bo.yaw) * Math.sin(v.yaw) + Math.cos(bo.yaw) * Math.cos(v.yaw) < -0.3) { if (!ai.dO || ai.dO.removed || (ai.dO.x - v.x) * Math.sin(v.yaw) + (ai.dO.z - v.z) * Math.cos(v.yaw) > (ai.dO.spec.len + v.spec.len) / 2 + 1) ai.dodge = 0; } // 繞的時候對向來車：還沒開到障礙物旁邊就退回自己的車道等（已經在旁邊就繼續偏著，不撞回障礙物）
    else if (!(ai.dodge > 0) && (blk !== 'ai' || siren) && ai.stuck > (siren ? 0.4 : stat ? 0.3 : 2.5) && (ai.dTry = (ai.dTry || 0) - dt) <= 0) { ai.dTry = 0.3; const pd = bp ? null : blockedAhead.ped, sh = dodgeShift(v, ai, blk, bp || (pd ? { x: pd.x, z: pd.z, yaw: 0, spec: PED_SPEC } : null)); if (sh > 0) { ai.dodge = 7; ai.dSh = sh; ai.dO = bo; } } // 停著的車、停站的公車、路人擋路：對向沒車才繞過去
    if (ai.dodge > 0 && (blk === 'ped' || bo === ai.dO)) tgt = 2; // 繞過去：慢慢從旁邊開過
    if (ai.stuck > 40 && Math.abs(v.x - G.player.x) + Math.abs(v.z - G.player.z) > 160 && !v.mission) { E.removeVeh(v); return; } // 遠處卡太久：收掉，換別的地方再生
  } else { ai.stuck = 0; ai.honked = false; }
  if (ai.dodge > 0 && Math.abs((ai.xsh || 0) + (ai.dSh || 0)) > 0.3) tgt = Math.min(tgt, 4); // 往旁邊偏還沒偏到位：先慢一點
  const rem = ai.fwd ? ai.e.len - ai.s : ai.s, J = W.junctions[ai.fwd ? ai.e.b : ai.e.a];
  if (ai.next.turn && rem < (v.spec.big ? 26 : 18)) tgt = Math.min(tgt, v.spec.big ? 2.8 + rem * 0.22 : 4.5 + rem * 0.35); // 大車轉彎更慢
  if (v.spec.big) tgt = bigHold(v, ai, J, rem, tgt, dt); // 前面路口的出口塞住就停在線前；公車靠站
  let red = false;
  if (J.sig && !siren) { // 紅綠燈
    const d = edgeDir(ai.e, ai.fwd ? ai.e.b : ai.e.a), lt = W.lightState(W.lightGroup(J, d[0], d[1])), ds = rem - (J.r + 4.4) - v.spec.len / 2;
    if (lt !== 'g' && ds > -1.2 && ds < 5 + v.speed * 1.3 && (lt === 'r' || ds > 5)) { tgt = 0; ai.stuck = 0; red = true; if (ai.rsv && ai.rsv.length) dropRsv(ai, J); if (ai.jw) { const k = ai.jw.J.wq ? ai.jw.J.wq.indexOf(ai.jw) : -1; if (k >= 0) ai.jw.J.wq.splice(k, 1); ai.jw = null; } } // 等紅燈：之前的路口預約、排隊都放掉（綠燈再重新排）
  }
  if (!red && J.gnd && (J.e || []).length >= 3 && ai.next.e) tgt = jYield(v, ai, J, rem, tgt, blk); // 路口讓車：跟路口裡的車、先到的車路線交叉就等
  if (G.train) tgt = G.train.laneStop(v, ai, rem, tgt); // 平交道：警報響、柵欄放下就停在柵欄前（train.js）
  v.speed += U.clamp(tgt - v.speed, -(v.spec.big ? 9 : 24) * dt, (v.spec.big ? 1.5 : 5) * dt); if (v.speed < 0) v.speed = 0; // 大車起步慢、煞車距離長
  ai.s += (ai.fwd ? 1 : -1) * v.speed * dt;
  if (ai.s > ai.e.len || ai.s < 0) { // 進入下一段
    const over = ai.s > ai.e.len ? ai.s - ai.e.len : -ai.s, n = ai.next;
    if (ai.e.mw && n.e.mw && ai.lc === undefined) ai.lc = ai.off; /* 國道之間：車道位置慢慢移過去 */
    ai.e = n.e; ai.fwd = n.fwd; ai.s = n.fwd ? Math.min(over, n.e.len) : Math.max(0, n.e.len - over); ai.next = null; if (!ai.dO) ai.dodge = 0; ai.off = laneOff(v, ai.e); ai.cameR = !!n.right;
  }
  let off = ai.off - (ai.nud || 0), xt = 0;
  if (ai.dodge > 0) { const o = ai.dO; ai.dodge -= dt; xt = -(ai.dSh || 3.2); if (o) { if (o.removed || passed(v, o) || Math.abs((o.x - v.x) * Math.cos(v.yaw) - (o.z - v.z) * Math.sin(v.yaw)) > 8 || U.dist(v.x, v.z, o.x, o.z) > 45) { ai.dodge = Math.min(ai.dodge, 0.6); if (ai.dodge <= 0) ai.dO = null; } else ai.dodge = Math.max(ai.dodge, 0.7); } } // 繞過去：只偏需要的寬度；還沒過障礙物就一直偏著（被前面擋住停在旁邊也不滑回去），過了才回車道
  else if (ai.hugT > G.t && !ai.e.mw && !ai.e.o && (v.speed > 0.5 || ai.xsh > 0.05)) xt = Math.max(0, ai.e.w / 2 - 0.1 - v.spec.wid / 2 - ai.off); // 對向有車在繞：靠右讓（窄巷兩台車才擦身過得去）
  { const xs = ai.xsh || 0, xr = (0.4 + 0.35 * v.speed) * dt; ai.xsh = xs + U.clamp(xt - xs, -xr, xr); } // 往旁邊偏有速度上限，不會一下子甩過去
  if (ai.lc !== undefined) { ai.lc += U.clamp(ai.off - ai.lc, -2.2 * dt, 2.2 * dt); if (!ai.e.mw || Math.abs(ai.off - ai.lc) < 0.05) ai.lc = undefined; else off += ai.lc - ai.off; } // 換車道：每秒橫移 2.2 m
  ai.offNow = off + xt; off += ai.xsh; if (!ai.e.mw && !(v.hwRi >= 0)) wallNudge(v, ai, dt); else ai.nud = 0; // 看前方用要去的位置，開車用現在偏到的位置
  if (v.spec.big) { v.hwRi = ai.e.mw ? ai.e.ri : -1; bigFollow(v, bigLanePt(v, ai, off - ai.off), Math.min(1, dt * 6), dt); return; } // 大車：前軸沿車道、後軸被拖著走
  const q = W.edgePt(ai.e, ai.s, off * (ai.fwd ? 1 : -1)), k = Math.min(1, dt * (v.speed > 8 ? 5 : 7));
  const ox = v.x, oz = v.z; v.x += (q.x - v.x) * k; v.z += (q.z - v.z) * k;
  const mx = v.x - ox, mz = v.z - oz; if (v.speed > 0.3 && mx * mx + mz * mz > 1e-5) v.yaw = U.angLerp(v.yaw, Math.atan2(mx, mz), Math.min(1, 9 * dt));
  v.vdir = v.yaw; if (ai.e.mw) { v.y = W.edgeY(ai.e, ai.s); v.hwRi = ai.e.ri; } else { v.y = W.groundY(v.x, v.z); v.hwRi = -1; } // 國道：照路段的橋面高度
}
/* 車身（沿中線的頭、中、尾三個圓）有沒有壓到房子、牆、水；thin：連路燈、電線桿、樹也算（停車位用） */
function thinHit(x, z, r) { const a = W.grid.get(W.key(Math.floor(x / W.CELL), Math.floor(z / W.CELL))); if (a) for (const c of a) { if (!c.thin) continue; const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) * (x - nx) + (z - nz) * (z - nz) < r * r) return true; } return false; }
function bodyClear(x, z, yaw, S, thin) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), r = Math.max(0.25, S.wid / 2 - 0.1), o = S.len / 2 - S.wid / 2;
  for (const k of o > 0.3 ? [-o, 0, o] : [0]) { const px = x + fx * k, pz = z + fz * k; if (W.hitsSolid(px, pz, r) || (thin && thinHit(px, pz, r))) return false; }
  return true;
}
E.bodyClear = bodyClear;
/* 停在店門口的機車：車身凸進最近那條路的汽車車道就往外挪，挪了會碰到牆就不放（回 false） */
function scFit(s) {
  const ne = W.nearestEdge(s.x, s.z, 12, e => !e.mw && !e.market); if (!ne) return true;
  const e = ne.e, c = W.edgePt(e, ne.s, 0), lat = Math.abs((s.x - c.x) * -c.dz + (s.z - c.z) * c.dx), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), S = VSPEC.scooter;
  const ca = Math.abs(fx * c.dx + fz * c.dz), ext = Math.sqrt(Math.max(0, 1 - ca * ca)) * S.len / 2 + ca * S.wid / 2, lane = e.o ? 0.9 : Math.max(1.4, Math.min(e.w / 4, 3.4)) + 0.9;
  const def = lane + 0.15 - (lat - ext); if (def <= 0) return true; if (def > 1.2) return false;
  const sd = Math.sign((s.x - c.x) * -c.dz + (s.z - c.z) * c.dx) || 1, x = s.x - c.dz * sd * def, z = s.z + c.dx * sd * def;
  if (!bodyClear(x, z, s.yaw, S, true)) return false; s.x = x; s.z = z; return true;
}
/* 在某段路上放一台會跑的車 */
function makeAIOn(type, e, fwd, s, extra) {
  if (e.mw && type === 'scooter') return null; // 機車不能上國道
  const S = VSPEC[type], hl = S.len / 2 + (type === 'semi' ? 13 : 0), ra = W.junctions[e.a].r + hl + 1, rb = W.junctions[e.b].r + hl + 1; // 不要生在路口裡（會擋到橫向的車）
  if (e.len < ra + rb) return null; s = U.clamp(s, ra, e.len - rb);
  const tmp = { type, spec: S }, off1 = laneOff(tmp, e), q = W.edgePt(e, s, off1 * (fwd ? 1 : -1));
  const cl = S.big ? (type === 'semi' ? 18 : 12) : 9; for (const o of G.vehicles) { const m = cl + Math.max(0, o.spec.len / 2 - 2.4); if (Math.abs(o.x - q.x) < m && Math.abs(o.z - q.z) < m) return null; } // 長的車（公車、拖車）中心離得遠也可能壓到
  const yaw = Math.atan2(q.dx * (fwd ? 1 : -1), q.dz * (fwd ? 1 : -1));
  if (!e.mw && !bodyClear(q.x, q.z, yaw, S)) return null; // 生成的位置不能壓到房子、牆
  const v = E.spawnVehicle(type, q.x, q.z, yaw, Object.assign({ fuel: U.rand(0.5, 1) }, extra || {}));
  if (tmp.lane !== undefined) v.lane = tmp.lane;
  v.ai = { e, fwd, s, off: 0, cruise: 11, next: null, stuck: 0, mode: 'lane' }; v.ai.off = laneOff(v, e);
  const q2 = W.edgePt(e, s, v.ai.off * (fwd ? 1 : -1)); v.x = q2.x; v.z = q2.z; v.y = W.edgeY(e, s); v.hwRi = e.mw ? e.ri : -1; v.g.position.set(v.x, v.y, v.z);
  if (e.mw) v.speed = e.mw === 1 ? (VSPEC[type].big ? 18 : 22) : 10; // 國道上生成的車：一出現就在跑
  if (v.spec.big) bigPlace(v);
  return v;
}
function randomEdgeNear(cx, cz, rMin, rMax, filter) {
  for (let t = 0; t < 25; t++) {
    const a = Math.random() * Math.PI * 2, d = rMin + Math.random() * (rMax - rMin), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const ne = W.nearestEdge(x, z, 40, filter, 'any'); if (!ne) continue; // 'any'：高架的國道也算
    if (U.dist(ne.x, ne.z, cx, cz) < rMin) continue;
    return ne;
  }
  return null;
}
E.spawnTraffic = function (far) {
  const p = G.player;
  const r = Math.random(); let type = r < 0.38 ? 'scooter' : r < 0.55 ? 'sedan' : r < 0.63 ? 'hatch' : r < 0.705 ? 'suv' : r < 0.76 ? 'van' : r < 0.84 ? 'taxi' : r < 0.885 ? 'truck' : r < 0.9 ? 'sports' : r < 0.93 ? 'bus' : r < 0.955 ? 'semi' : r < 0.978 ? 'dump' : 'tanker'; // 大型車約一成（公車常停站、待得久，比例少給一點）
  if (type === 'bus' && (G.clock < 5.5 || G.clock >= 23.5)) type = 'semi'; // 半夜沒有公車，跑夜車的聯結車比較多
  { const sg = W.anchors && W.anchors.sogo, nearSogo = !!sg && U.dist(p.x, p.z, sg.cx, sg.cz) < 450, night = G.clock >= 19 || G.clock < 5, nearHw = !!W.nearestEdge(p.x, p.z, 80, e => e.c <= 2, 'any'); /* 跑車：平常約一成，晚上、SOGO 附近、國道與高架附近多一點 */
    if (type === 'sports' || Math.random() < 0.075 * (night ? 1.3 : 1) * (nearSogo ? 1.5 : 1) * (nearHw ? 1.4 : 1)) type = Math.random() < 0.12 ? 'sports' : U.pick(MD.SPORTS || ['sports']); }
  let v = null;
  if (VSPEC[type].big) for (let t = 0; t < 4 && !v; t++) { // 大馬路上車多：多找幾個有空位的地方
    const ne = randomEdgeNear(p.x, p.z, far || 0, 230, e => bigRoad(type, e) && e.len > 30 && !e.market); if (!ne) break;
    let fwd = Math.random() < 0.5; if (!allowed(ne.e, fwd)) fwd = !fwd; v = makeAIOn(type, ne.e, fwd, ne.s);
  }
  if (!v) {
    if (VSPEC[type].big) type = 'sedan';
    for (let t = 0; t < (VSPEC[type].sport ? 4 : 1) && !v; t++) { /* 跑車多半在大馬路上；那裡車多，多找幾個有空位的地方 */
      const ne = (VSPEC[type].sport && t < 3 && randomEdgeNear(p.x, p.z, far || 0, 230, e => e.c <= 4 && e.len > 20 && !e.market)) || randomEdgeNear(p.x, p.z, far || 0, 230, e => e.c <= 7 && e.len > 12 && !e.market); if (!ne) return null;
      let fwd = Math.random() < 0.5; if (!allowed(ne.e, fwd)) fwd = !fwd;
      const box = (type === 'scooter' && Math.random() < 0.22) ? U.pick([0xe91e63, 0x2ecc71, 0xf39c12]) : undefined;
      v = makeAIOn(type, ne.e, fwd, ne.s, { box });
    }
    if (!v) return null;
  }
  v.ai.cruise = VSPEC[type].big ? U.rand(8, 10.5) : VSPEC[type].sport ? U.rand(12, 16) : U.rand(10, 14);
  if (type === 'scooter') addRider(v);
  return v;
};
function circlesOf(v) {
  if (v.type === 'scooter') return [{ x: v.x, z: v.z }];
  if (v.spec.big) { const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw); return bigOffs(v.spec).map(o => ({ x: v.x + sn * o, z: v.z + cs * o })); }
  const o = v.spec.len * 0.28, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
  return [{ x: v.x + sn * o, z: v.z + cs * o }, { x: v.x - sn * o, z: v.z - cs * o }];
}
const laneOf = v => { const o = v.tow || v; return !!(o.ai && o.ai.mode !== 'free'); };                          // 拖車跟著車頭算
const actOf = v => { const o = v.tow || v; return o.driver === 'player' || !!o.ai || Math.abs(v.speed) > 0.3; };
/* 兩個車身（有方向的長方形）重疊多深；沒重疊回 0 */
function obbPen(a, b) {
  const fa = Math.sin(a.yaw), ga = Math.cos(a.yaw), fb = Math.sin(b.yaw), gb = Math.cos(b.yaw), dx = b.x - a.x, dz = b.z - a.z, la = a.spec.len / 2, wa = a.spec.wid / 2, lb = b.spec.len / 2, wb = b.spec.wid / 2;
  let pen = 1e9;
  for (const [ax, az] of [[fa, ga], [ga, -fa], [fb, gb], [gb, -fb]]) {
    const R = la * Math.abs(fa * ax + ga * az) + wa * Math.abs(ga * ax - fa * az) + lb * Math.abs(fb * ax + gb * az) + wb * Math.abs(gb * ax - fb * az), p = R - Math.abs(dx * ax + dz * az);
    if (p <= 0) return 0; if (p < pen) pen = p;
  }
  return pen;
}
/* y 沿自己車頭的反方向退多少，才不會跟 o 重疊 */
function backOff(y, o) {
  const fa = Math.sin(y.yaw), ga = Math.cos(y.yaw), fb = Math.sin(o.yaw), gb = Math.cos(o.yaw), dx = o.x - y.x, dz = o.z - y.z, la = y.spec.len / 2, wa = y.spec.wid / 2, lb = o.spec.len / 2, wb = o.spec.wid / 2;
  let best = 1e9;
  for (const [ax, az] of [[fa, ga], [ga, -fa], [fb, gb], [gb, -fb]]) {
    const R = la * Math.abs(fa * ax + ga * az) + wa * Math.abs(ga * ax - fa * az) + lb * Math.abs(fb * ax + gb * az) + wb * Math.abs(gb * ax - fb * az), s0 = dx * ax + dz * az, k = fa * ax + ga * az;
    if (Math.abs(s0) >= R) return 0; if (Math.abs(k) < 0.05) continue;
    const t = s0 * k >= 0 ? (R - Math.abs(s0)) / Math.abs(k) : (R + Math.abs(s0)) / Math.abs(k); if (t < best) best = t;
  }
  return best;
}
const canBack = v => !v.tow && !!v.ai && v.ai.mode !== 'free' && !!v.ai.e;
/* 車流裡兩台車還是疊到了（讓車沒讓好、生成時剛好在一起）：比較在後面的那台沿著自己的車道退開，速度不超過前車 */
function laneSep(a, b) {
  if (obbPen(a, b) < 0.08) return;
  const dx = b.x - a.x, dz = b.z - a.z, ka = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw), kb = -(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw));
  let y = ka > kb ? a : b, o = y === a ? b : a;
  if (!canBack(y) && canBack(o)) { const t = y; y = o; o = t; }
  const own = y.tow || y; if (!canBack(y)) { own.speed = 0; return; }
  const t = backOff(y, o); if (t > 2.2) { own.speed = Math.min(own.speed, 0.5); return; }
  const fx = Math.sin(y.yaw), fz = Math.cos(y.yaw), m = t + 0.05, ai = y.ai, oo = o.tow || o;
  y.x -= fx * m; y.z -= fz * m; if (y.fx !== undefined) { y.fx -= fx * m; y.fz -= fz * m; } if (y.rx !== undefined) { y.rx -= fx * m; y.rz -= fz * m; }
  ai.s = U.clamp(ai.s - (ai.fwd ? m : -m), 0, ai.e.len);
  y.speed = Math.min(y.speed, Math.max(0, oo.speed * (Math.sin(oo.yaw) * fx + Math.cos(oo.yaw) * fz) - 0.3));
}
/* 整個車身推回房子、牆外（跟 staticCollide 一樣的圓，只修位置） */
function bodyFix(v) {
  if (v.tow || v.fallen) return; // 拖車由車頭帶；倒地的機車自己會擋
  const s = v.spec, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), offs = v.type === 'scooter' ? ONE : s.big ? bigOffs(s) : [s.len * 0.28, -s.len * 0.28];
  for (const off of offs) { const q = { x: v.x + sn * off, z: v.z + cs * off }; if (v.hwRi >= 0 && v.y > 0.6 ? W.hwMove(q, s.r, v) : (W.collide(q, s.r) || W.hwMove(q, s.r, v))) { v.x = q.x - sn * off; v.z = q.z - cs * off; } }
}
function vehCollisions() {
  const V = G.vehicles;
  for (let i = 0; i < V.length; i++) {
    const a = V[i], aLane = laneOf(a); if (a.spec.boat) continue; // 快艇在水上，自己算碰撞（boat.js）
    const aAct = actOf(a);
    for (let j = i + 1; j < V.length; j++) {
      const b = V[j]; if (b.spec.boat) continue; const ddx = b.x - a.x, ddz = b.z - a.z, lim = Math.max(7, (a.spec.len + b.spec.len) / 2 + 1);
      if (Math.abs(ddx) > lim || Math.abs(ddz) > lim || a.trl === b || b.trl === a) continue; // 車頭和自己的拖車不互撞
      if (Math.abs((a.y || 0) - (b.y || 0)) > 2.5) continue; // 高架上下兩層不互撞
      const bLane = laneOf(b);
      if (aLane && bLane) { laneSep(a, b); continue; } // 車流裡的兩台車：讓車沒讓好還是疊到，後面那台沿車道退開
      const bAct = actOf(b);
      if (!aAct && !bAct) continue;
      let best = 0, bn = null;
      for (const pa of circlesOf(a)) for (const pb of circlesOf(b)) {
        const dx = pb.x - pa.x, dz = pb.z - pa.z, d = Math.hypot(dx, dz), pen = a.spec.r + b.spec.r - d;
        if (pen > best && d > 1e-4) { best = pen; bn = { x: dx / d, z: dz / d }; }
      }
      if (!bn) continue;
      const mass = v => (v.dead ? 3 : 1) * (v.type === 'scooter' ? 0.25 : 1) * (laneOf(v) ? 2 : 1) * (v.spec.mass || 1); // 大車很重：撞上去像撞牆，它撞你會把你推走
      const ma = mass(a), mb = mass(b), sa = mb / (ma + mb), sb = ma / (ma + mb);
      a.x -= bn.x * best * sa; a.z -= bn.z * best * sa; b.x += bn.x * best * sb; b.z += bn.z * best * sb;
      const va = { x: Math.sin(a.vdir) * a.speed, z: Math.cos(a.vdir) * a.speed }, vb = { x: Math.sin(b.vdir) * b.speed, z: Math.cos(b.vdir) * b.speed };
      const rel = (va.x - vb.x) * bn.x + (va.z - vb.z) * bn.z;
      if (rel > 1) {
        const ka = ma >= mb * 2.5 ? 0.3 * sa : 0.45 * sa + 0.1 * Math.min(1, sa * 3), kb = mb >= ma * 2.5 ? 0.3 * sb : 0.45 * sb + 0.1 * Math.min(1, sb * 3); // 重很多的那台幾乎不減速
        if (va.x * bn.x + va.z * bn.z > 0 && !aLane) a.speed *= 1 - ka;
        if (vb.x * bn.x + vb.z * bn.z < 0 && !bLane) b.speed *= 1 - kb;
        if (rel > 5) { if (ma >= mb * 2.5) knockCar(b, bn.x, bn.z, rel * sb, a); else if (mb >= ma * 2.5) knockCar(a, -bn.x, -bn.z, rel * sa, b); } // 被大車撞：整台車被推出車道
        if (rel > 3) { // 機車被撞：立刻翻倒，騎士摔出去
          if (b.type === 'scooter' && (a.type !== 'scooter' || rel > 8)) E.knockScooter(b, bn.x, bn.z, rel, a.driver === 'player');
          if (a.type === 'scooter' && (b.type !== 'scooter' || rel > 8)) E.knockScooter(a, -bn.x, -bn.z, rel, b.driver === 'player');
        }
        if (rel > 7) {
          const byP = a.driver === 'player' || b.driver === 'player', dmg = (rel - 5) * 1.3;
          E.damageVeh(a, dmg * (a.type === 'scooter' ? 1.5 : 1) * U.clamp(Math.sqrt(mb / ma), 0.35, 2.2), (b.tow || b).driver === 'player'); // 輕的那台傷得重
          E.damageVeh(b, dmg * (b.type === 'scooter' ? 1.5 : 1) * U.clamp(Math.sqrt(ma / mb), 0.35, 2.2), (a.tow || a).driver === 'player');
          Sfx.crash(Sfx.vol(a.x, a.z) * Math.min(1, rel / 20));
          FX.part((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 'spark', 8, 4);
          if (byP) {
            G.shake = Math.max(G.shake, Math.min(1, rel / 25));
            const pv = a.driver === 'player' ? a : b;
          }
        }
      }
      if (!aLane) bodyFix(a); if (!bLane) bodyFix(b); // 被推開的車（停著的、撞爛的、玩家開的）：整個車身推回房子外面，不只車身中心
    }
  }
}
function pushOut(q, r, v) {
  if (v.spec.boat && Math.abs((q.y || 0) - v.y) > 1.2) return false; // 人在橋上、岸上，船在底下的水面：不擋
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = q.x - v.x, dz = q.z - v.z;
  let lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
  const hl = v.spec.len / 2 + r, hw = v.spec.wid / 2 + r;
  if (Math.abs(lz) >= hl || Math.abs(lx) >= hw) return false;
  if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = (lx >= 0 ? 1 : -1) * hw; else lz = (lz >= 0 ? 1 : -1) * hl;
  q.x = v.x + fx * lz - fz * lx; q.z = v.z + fz * lz + fx * lx;
  return true;
}
E.pushOut = pushOut;
/* 機車翻倒：車身往被撞的方向倒下滑行，騎士（路人或玩家）被甩出去 */
E.knockScooter = function (v, dx, dz, rel, byP) {
  if (v.dead || v.fallen) return;
  const rx = -Math.cos(v.yaw), rz = Math.sin(v.yaw);
  v.fallen = true; v.fallK = v.fallK || 0; v.fallSide = (dx * rx + dz * rz) >= 0 ? 1 : -1;
  const sl = Math.min(9, rel * 0.55); v.slx = dx * sl + Math.sin(v.yaw) * v.speed * 0.5; v.slz = dz * sl + Math.cos(v.yaw) * v.speed * 0.5; v.speed = 0; v.steer = 0;
  if (v.ai) { v.ai = null; v.derelict = true; v.cleanup = true; }
  if (v.rider) {
    const look = v.rider.look; v.g.remove(v.rider.g); MD.freeHuman(v.rider); v.rider = null;
    const ps = U.pick(PERSONAS), n = E.spawnNPC({ type: 'civ', persona: ps, name: '機車騎士', look, x: v.x, z: v.z, y: 0.6, temp: true, trait: U.pick(TRAITS[ps.id] || ['chill']), umb: false });
    n.vx = dx * (3 + rel * 0.45); n.vz = dz * (3 + rel * 0.45); n.vy = 3 + rel * 0.12; n.air = true; n.feel = 'annoyed';
    E.hurtNPC(n, 8 + rel * 2.2, byP ? 'player' : null, 'car');
  }
  if (v.driver === 'player' && G.throwPlayer) G.throwPlayer(dx, dz, rel);
  Sfx.crash(Sfx.vol(v.x, v.z)); FX.part(v.x, 0.5, v.z, 'spark', 10, 4);
};
/* 停著的車（停車格、等紅燈）：路人走到車身就被擋在車外，沿著車邊繞過去 */
function stillPush(v) {
  const R = v.spec.len / 2 + v.spec.wid / 2 + 0.6, r2 = R * R;
  for (const n of G.npcs) {
    if (n.air || n.hp <= 0 || n.indoor || (n.und && n.und.big) || (n.ia && n.ia.v === v) || Math.abs((n.y || 0) - v.y) > 2.5) continue; // 正要上這台車的人（突發事件的駕駛、員警）不推開
    const dx = n.x - v.x, dz = n.z - v.z; if (dx * dx + dz * dz > r2) continue;
    if (pushOut(n, 0.3, v)) W.collide(n, 0.3);
  }
}
function vehHitPeds(v) {
  const sp = Math.abs(v.speed), p = G.player, byP = v.driver === 'player';
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), hl = v.spec.len / 2 + 0.3, hw = v.spec.wid / 2 + 0.3;
  for (const n of G.npcs) {
    if (n.air || n.hp <= 0 || (n.und && n.und.big) || Math.abs((n.y || 0) - v.y) > 2.5) continue; // 大型怪物撞不飛（undead.js 自己算）
    const dx = n.x - v.x, dz = n.z - v.z; if (dx * dx + dz * dz > 14) continue;
    const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
    if (Math.abs(lz) > hl || Math.abs(lx) > hw) continue;
    if (sp > 3.5 && n.type !== 'giver') {
      const sd = lx >= 0 ? 1 : -1;
      n.vx = Math.sin(v.vdir) * v.speed * 0.8 - fz * sd * 1.5; n.vz = Math.cos(v.vdir) * v.speed * 0.8 + fx * sd * 1.5;
      n.vy = 3 + sp * 0.16; n.air = true; n.y += 0.05;
      E.hurtNPC(n, sp * 4.2, byP ? 'player' : null, 'car');
      v.speed *= 0.93; Sfx.punch(Sfx.vol(n.x, n.z) * 1.4);
      if (byP) G.shake = Math.max(G.shake, 0.3);
    } else pushOut(n, 0.3, v);
  }
  if (!p.veh && !p.dead && !byP && p.y < v.y + 0.6 && p.y > v.y - 2) { // 站在車頂上的人不會被這台車撞到
    const dx = p.x - v.x, dz = p.z - v.z;
    if (dx * dx + dz * dz < 14) {
      const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
      if (Math.abs(lz) < hl && Math.abs(lx) < hw) {
        if (sp > 4 && G.t - (p.hitT || -9) > 0.8) {
          p.hitT = G.t; G.hurtPlayer(sp * 2.6, null);
          p.x += Math.sin(v.vdir) * Math.sign(v.speed) * 1.5; p.z += Math.cos(v.vdir) * Math.sign(v.speed) * 1.5;
          Sfx.punch(1); G.shake = Math.max(G.shake, 0.6); v.speed *= 0.8;
        }
        pushOut(p, 0.4, v);
      }
    }
  }
}
E.damageVeh = function (v, d, byPlayer) {
  if (v.tow) { if (!v.tow.removed) E.damageVeh(v.tow, d * 0.6, byPlayer); return; } // 撞到拖車：算在車頭上
  if (v.dead) return;
  v.hp -= d; if (byPlayer) v.blame = true;
  if (v.hp <= 0 && v.burn <= 0) {
    v.burn = 4.5;
    if (v.ai) {
      if (v.ai.police) { const c = E.spawnCop(v.x + Math.cos(v.yaw) * 1.9, v.z - Math.sin(v.yaw) * 1.9, false); W.collide(c, 0.35); }
      else E.ejectDriver(v);
      v.ai = null;
    }
  }
};
function explode(v) {
  const p = G.player;
  v.dead = true; v.burn = 0; v.speed = 0; v.hp = 0; v.wreckT = 0; v.ai = null;
  if (v.rider) { v.g.remove(v.rider.g); MD.freeHuman(v.rider); v.rider = null; }
  v.lodCur = 0; v.g.geometry = MD.vehGeo(v.type, 0x232325, { wreck: true, cargo: v.gopt.cargo, box: v.gopt.box });
  if (v.glass) v.glass.visible = false; // 玻璃炸碎
  if (v.trl && !v.trl.dead) { const t = v.trl; t.dead = true; t.speed = 0; t.wreckT = 0; t.lodCur = 0; t.g.geometry = MD.vehGeo('trailer', 0x232325, { wreck: true }); }
  if (v.type === 'tanker') for (const o of [-2.6, 1.8]) FX.explosion(v.x + Math.sin(v.yaw) * o, v.z + Math.cos(v.yaw) * o); // 油罐車：整條罐子一起炸
  E.setDriver(v, null);
  if (v.lights) v.lights.forEach(l => { l.visible = false; });
  FX.explosion(v.x, v.z);
  // 機車油箱小，爆炸威力與範圍都比汽車小（不然一整排機車會連環爆）
  const sm = v.type === 'scooter', K = v.type === 'tanker' ? 1.8 : v.spec.big ? 1.25 : 1, R = (sm ? 5 : 9) * K, hd = sm ? 90 : 170 * K, pd = sm ? 60 : 110 * K, vd = sm ? 40 : 80 * K; // 油罐車爆炸範圍大很多
  if (G.horde) G.horde.blast(v.x, v.z, R, hd, !!v.blame); // 一大群殭屍（horde.js）
  if (p.veh === v) { G.exitVehicle(true); G.hurtPlayer(500, null); }
  else if (!p.dead) { const d = U.dist(v.x, v.z, p.x, p.z); if (d < R) G.hurtPlayer((1 - d / R) * pd, null); }
  for (const n of G.npcs.slice()) {
    if (n.hp <= 0) continue;
    const d = U.dist(v.x, v.z, n.x, n.z);
    if (d < R) {
      const k = 1 - d / R;
      if (n.type !== 'giver') { n.vx = (n.x - v.x) / (d + 0.1) * 9 * k; n.vz = (n.z - v.z) / (d + 0.1) * 9 * k; n.vy = 4 + 5 * k; n.air = true; }
      E.hurtNPC(n, k * hd, v.blame ? 'player' : null, 'car');
    }
  }
  for (const o of G.vehicles) { if (o === v || o.dead) continue; const d = U.dist(v.x, v.z, o.x, o.z); if (d < R - 1) E.damageVeh(o, (1 - d / (R - 1)) * vd, v.blame); }
  if (v.blame) G.crime(4, v.x, v.z, { loud: true, kind: 'boom' });
  E.panic(v.x, v.z, 40);
}
E.explode = explode;
function deployCops(v) {
  const swat = G.player.wanted >= 4, side = v.spec.wid / 2 + 0.9;
  for (const s of [-1, 1]) { const c = E.spawnCop(v.x + Math.cos(v.yaw) * s * side, v.z - Math.sin(v.yaw) * s * side, swat); W.collide(c, 0.35); }
  v.ai = null; v.derelict = true; v.flash = true;
}
/* 警車：先沿路網逼近，接近後離開車道直接衝撞／包抄，最後員警下車 */
function policeDrive(v, dt) {
  const p = G.player, ai = v.ai;
  if (p.wanted === 0 || p.dead) {
    if (ai.mode === 'free') { v.ai = null; v.derelict = true; } else { ai.cruise = 11; laneDrive(v, dt); }
    return;
  }
  const d = U.dist(v.x, v.z, p.x, p.z);
  ai.losT = (ai.losT || 0) - dt;
  if (ai.losT <= 0) { ai.losT = 0.3; ai.sees = d < 75 && !W.segHit(v.x, v.z, p.x, p.z); }
  const tg = ai.sees ? p : (p.lastSeen || p), dT = U.dist(v.x, v.z, tg.x, tg.z);
  if (ai.mode !== 'free') {
    ai.cruise = E.POL.cruise[p.wanted] || 21; laneDrive(v, dt);
    if (v.removed) return;
    ai.jamT = Math.abs(v.speed) < 1 && dT > 75 ? (ai.jamT || 0) + dt : 0; ai.enT = (ai.enT || 0) + dt; /* 塞住，或在附近的路上繞了四十幾秒還到不了 */ if (d > 75 && (ai.jamT > 12 || (ai.enT > 45 && dT > 75 && E.wave.redone < 3 && (d > 150 || unseen(v.x, v.y, v.z, 0.1))))) { E.wave.redone++; E.removeVeh(v); E.polT = Math.min(E.polT, 2); E.wave.redo++; return; } // 在很遠的地方塞車塞住了：改派另一台，從別條路過來
    if (dT < 42 && (ai.sees || dT < 20)) { ai.mode = 'free'; ai.stuckT = 0; ai.rev = 0; }
    else if (!ai.sees && dT < 75) { // 到了報案地點附近卻沒看到人：停車、下車徒步搜索
      ai.nearT = (ai.nearT || 0) + dt;
      if (ai.nearT > 3.5) deployCops(v);
    } else ai.nearT = 0;
    return;
  }
  if (d > 260) { E.removeVeh(v); return; }
  const onFoot = !p.veh;
  if (Math.abs(v.speed) < 9 && ((ai.sees && d < (onFoot ? 15 : 7) && (onFoot || Math.abs(p.veh.speed) < 3)) || (!ai.sees && dT < 10))) { deployCops(v); return; }
  let thr = 1;
  const diff = U.angDiff(v.yaw, Math.atan2(tg.x - v.x, tg.z - v.z));
  let st = U.clamp(-diff * 2.2, -1, 1);
  if (Math.abs(diff) > 1.3 && v.speed > 9) thr = -1;
  if (dT < 14 && v.speed > 8) thr = -1;
  if (ai.rev > 0) { ai.rev -= dt; thr = -1; st = -st; }
  else if (Math.abs(v.speed) < 1.2) { ai.stuckT += dt; if (ai.stuckT > 1.4) { ai.rev = 1.3; ai.stuckT = 0; } }
  else ai.stuckT = 0;
  E.physDrive(v, thr, st, false, dt);
}
/* 警察來得多快（照星數 0～5）：cruise 警車趕來的速度、gap 兩台警車隔幾秒、join 多遠以內的巡邏員警會加入。2026-12-20 使用者說警察來得太快、來不及跑，全部放慢 */
E.POL = { cruise: [11, 13, 14.5, 17, 20, 21], gap: [40, 40, 32, 22, 14, 10], join: [0, 24, 28, 38, 45, 45] };
function spawnPoliceCar() {
  // 警方只知道「最後目擊地點」：沒看到人的時候，增援是往那裡派，而不是憑空出現在玩家身邊
  const p = G.player, tg = p.seen ? p : (p.lastSeen || p);
  const rd = E.wave.redo > 0; // 前一台一直繞路到不了：換的這台從近一點、鏡頭看不到的路口過來
  for (let t = 0; t < (rd ? 14 : 6); t++) {
    const hot = p.wanted >= 3, ne = randomEdgeNear(tg.x, tg.z, rd ? 70 : hot ? 110 : 140, rd ? 115 : hot ? 190 : 230, e => e.c <= 7); if (!ne) continue; // 從比較遠的地方開過來（一兩顆星更遠）
    if (ne.e.mw && ((p.veh || p).y || 0) < 1.5 && W.edgeY(ne.e, ne.s) > 1) continue; /* 玩家在地面：警車不要派到高架的國道上 */
    if (U.dist(ne.x, ne.z, p.x, p.z) < (rd ? 68 : hot ? 90 : 115) || (rd && t < 11 && !unseen(ne.x, 0, ne.z, 0.1))) continue;
    const d0 = W.edgePt(ne.e, ne.s, 0); let fwd = (d0.dx * (tg.x - ne.x) + d0.dz * (tg.z - ne.z)) >= 0; if (!allowed(ne.e, fwd)) fwd = !fwd;
    const v = makeAIOn('police', ne.e, fwd, ne.s); if (!v) continue;
    v.ai.police = true; v.ai.cruise = 21;
    return v;
  }
  return null;
}
E.spawnPoliceCar = spawnPoliceCar;
function updateVehicle(v, dt) {
  if (v.spec.boat && G.boat) { G.boat.step(v, dt); return; } // 快艇：水上的開法、碰撞、沉船（boat.js）
  if (v.tow) { trailerIdle(v, dt); return; } // 拖車：位置由車頭帶著走（towTrailer）
  if (v.fallen) { // 倒在地上：滑行、磨出火花，慢慢停下來
    const k = Math.min(1, dt * 4); v.slx -= v.slx * k * 0.6; v.slz -= v.slz * k * 0.6;
    v.x += v.slx * dt; v.z += v.slz * dt; const q = { x: v.x, z: v.z }; if (W.collide(q, 0.45)) { v.x = q.x; v.z = q.z; v.slx *= -0.2; v.slz *= -0.2; }
    if (Math.hypot(v.slx, v.slz) > 1.5 && Math.random() < dt * 30) FX.part(v.x, 0.15, v.z, 'spark', 1, 1.5);
    v.fallK = Math.min(1, (v.fallK || 0) + dt * 5); v.y = W.groundY(v.x, v.z, v.y);
    v.g.rotation.y = v.yaw; v.g.rotation.z = v.fallSide * 1.42 * v.fallK; v.g.position.set(v.x, v.y + 0.2 * v.fallK, v.z);
    if (v.dead) { v.wreckT += dt; return; }
  }
  if (v.fallen) { if (v.burn > 0) { v.burn -= dt; if (v.burn <= 0) explode(v); } return; }
  if (v.dead) { v.wreckT += dt; if (Math.random() < dt * 3) FX.part(v.x, 1.4, v.z, 'smoke', 1, 0.5); return; }
  if (v.burn > 0) {
    v.burn -= dt;
    if (Math.random() < dt * 25) FX.part(v.x + Math.sin(v.yaw) * 1.2, 1.1, v.z + Math.cos(v.yaw) * 1.2, 'fire', 1, 0.8);
    if (Math.random() < dt * 10) FX.part(v.x, 1.6, v.z, 'smoke', 1, 0.6);
    if (v.burn <= 0) { explode(v); return; }
  } else if (v.hp < v.spec.hp * 0.35 && Math.random() < dt * 6) FX.part(v.x + Math.sin(v.yaw) * 1.4, 1.0, v.z + Math.cos(v.yaw) * 1.4, 'smoke', 1, 0.4);
  if (v.driver === 'player') { const i = v.inp || ZERO; E.physDrive(v, i.thr, i.st, i.hb, dt); }
  else if (v.ai) { if (v.ai.police) policeDrive(v, dt); else laneDrive(v, dt); }
  else if (Math.abs(v.speed) > 0.05) { if (v.slideT > 0) v.slideT -= dt; E.physDrive(v, 0, 0, !(v.slideT > 0), dt); } // 被大車撞開的車：先滑一下
  else v.speed = 0;
  if (v.removed) return;
  if (v.spec.big) bigHitPeds(v); else if (Math.abs(v.speed) > 0.4) vehHitPeds(v); else stillPush(v); // 大車很長：用整個車身判斷撞人、推人；停著的車也不能被人穿過去
  v.g.position.set(v.x, v.y, v.z); v.g.rotation.y = v.yaw;
  if (v.spec.big) bigTick(v, dt);
  if (v.type === 'scooter') v.g.rotation.z = v.steer * Math.min(1, Math.abs(v.speed) / 10) * 0.32;
}

/* ================= 大型車：公車、砂石車、油罐車、聯結車 =================
   參考點仍是車身中心（ai.s 也是中心沿路的位置，紅綠燈、平交道的判斷跟一般車一樣）。
   轉彎：前軸對準車道上前方 fa 公尺的點，後軸被拖著走（所以有內輪差、轉彎半徑大），車身方向＝後軸指向前軸。
   聯結車的拖車是另一台「車」（type 'trailer'，t.tow＝車頭），插銷掛在車頭的鞍座上，每格跟著車頭重算位置與角度。 */
const bigRoad = (type, e) => type === 'bus' ? e.c <= 7 && e.w >= 6.4 : type === 'semi' ? (e.c <= 4 && e.w >= 8) || e.w >= 10 : (e.c <= 5 && e.w >= 7) || e.w >= 9; // 聯結車只走寬的大路
function bigOffs(s) { // 沿車身排一串圓（撞牆、撞車用）
  if (s.offs) return s.offs;
  const n = Math.max(2, Math.ceil((s.len - s.r * 2) / (s.r * 1.2)) + 1), a = s.len / 2 - s.r * 0.9, o = [];
  for (let k = 0; k < n; k++) o.push(-a + 2 * a * k / (n - 1));
  return (s.offs = o);
}
function bigInit(v, o) {
  v.parts = MD.bigDecor ? MD.bigDecor(v) : null; v.doorK = 0;
  if (v.type === 'semi' && !o.noTrailer) { const t = E.spawnVehicle('trailer', v.x, v.z, v.yaw, { fuel: 1 }); t.tow = v; v.trl = t; }
  bigPlace(v);
}
function bigPlace(v) { // 把前後軸、拖車擺直（剛生成、被傳送之後）
  const s = v.spec, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  if (s.ra !== undefined) { v.rx = v.x + fx * s.ra; v.rz = v.z + fz * s.ra; } v.fx = undefined;
  const t = v.trl; if (!t) return;
  const hx = v.x + fx * s.hitch, hz = v.z + fz * s.hitch, k = t.spec.king;
  t.yaw = t.vdir = v.yaw; t.x = hx - fx * k; t.z = hz - fz * k; t.rx = hx - fx * (k - t.spec.ra); t.rz = hz - fz * (k - t.spec.ra); t.px = t.x; t.pz = t.z;
  t.y = W.groundY(t.x, t.z, v.y); t.g.position.set(t.x, t.y, t.z); t.g.rotation.y = t.yaw;
}
/* 右轉要轉得開：進路口前先靠路中間，轉進去時車頭先切到內側車道（甚至壓過中線），後輪、拖車才不會壓上轉角的人行道。
   左轉的內側是路口中間，空間夠，不必。聯結車拖車長，靠得更多、距離更長 */
function bigOffAt(v, e, fromJ, toJ, right0, right1) {
  const base = laneOff(v, e), Rr = v.trl ? 24 : 16, wIn = right1 ? Math.max(0, 1 - toJ / Rr) : 0, wOut = right0 ? Math.max(0, 1 - fromJ / Rr) : 0;
  return base - Math.max(0, base - 0.2) * wIn - (base + (v.trl ? 1.5 : 0.8)) * wOut;
}
/* 前軸要對準的車道點：從車身中心沿路往前 fa 公尺（超過這段路就接到下一段） */
function bigLanePt(v, ai, dOff) {
  const s = ai.s + (ai.fwd ? v.spec.fa : -v.spec.fa), len = ai.e.len, n = ai.next, bus = ai.bus;
  if (s >= 0 && s <= len) {
    const from = ai.fwd ? s : len - s; let off = bigOffAt(v, ai.e, from, len - from, ai.cameR, n && n.right) + dOff;
    if (bus && bus.k > 0) off += (bus.off - off) * bus.k; // 公車進站：往路邊靠
    return W.edgePt(ai.e, s, off * (ai.fwd ? 1 : -1));
  }
  if (!n) return W.edgePt(ai.e, U.clamp(s, 0, len), (ai.off + dOff) * (ai.fwd ? 1 : -1));
  const over = Math.min(s > len ? s - len : -s, n.e.len), off = bigOffAt(v, n.e, over, n.e.len - over, n.right, false) + dOff;
  return W.edgePt(n.e, n.fwd ? over : n.e.len - over, off * (n.fwd ? 1 : -1));
}
/* 前軸往車道點靠過去，後軸被拖著走 */
function bigFollow(v, q, k, dt) {
  const s = v.spec, wb = s.fa - s.ra, fx0 = Math.sin(v.yaw), fz0 = Math.cos(v.yaw);
  if (v.fx === undefined || v.rx === undefined || Math.abs(Math.hypot(v.fx - v.rx, v.fz - v.rz) - wb) > 1.5 || Math.hypot(q.x - v.fx, q.z - v.fz) > 8) { v.fx = v.x + fx0 * s.fa; v.fz = v.z + fz0 * s.fa; v.rx = v.x + fx0 * s.ra; v.rz = v.z + fz0 * s.ra; }
  v.fx += (q.x - v.fx) * k; v.fz += (q.z - v.fz) * k;
  let dx = v.fx - v.rx, dz = v.fz - v.rz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  v.rx = v.fx - dx * wb; v.rz = v.fz - dz * wb;
  const yaw = Math.atan2(dx, dz), om = dt > 0 ? U.angDiff(v.yaw, yaw) / dt : 0;
  v.steer = U.lerp(v.steer, U.clamp(-Math.atan2(wb * om, Math.max(2, v.speed)) / 0.45, -1, 1), Math.min(1, 5 * dt)); // 前輪轉角（畫輪胎用）
  v.yaw = yaw; v.vdir = yaw; v.x = v.rx - dx * s.ra; v.z = v.rz - dz * s.ra; v.y = W.groundY(v.x, v.z, v.y);
}
/* 拖車：插銷掛在車頭鞍座上，拖車後軸被拉著走；折角有上限；玩家開的時候拖車也會被牆、柱子擋住 */
function towTrailer(h, dt) {
  const t = h.trl, s = h.spec, ts = t.spec, Lt = ts.king - ts.ra, hfx = Math.sin(h.yaw), hfz = Math.cos(h.yaw);
  const hx = h.x + hfx * s.hitch, hz = h.z + hfz * s.hitch;
  if (t.px !== undefined) { t.rx += t.x - t.px; t.rz += t.z - t.pz; } // 被別台車撞開：後軸跟著移
  let dx = hx - t.rx, dz = hz - t.rz; const L = Math.hypot(dx, dz);
  if (!(L > 0.5) || Math.abs(L - Lt) > 3) { bigPlace(h); return; } // 被傳送了：重新擺直
  dx /= L; dz /= L;
  let ang = U.angDiff(h.yaw, Math.atan2(dx, dz)); const lim = 1.35;
  if (Math.abs(ang) > lim) { ang = Math.sign(ang) * lim; dx = Math.sin(h.yaw + ang); dz = Math.cos(h.yaw + ang); }
  t.rx = hx - dx * Lt; t.rz = hz - dz * Lt;
  if (h.driver === 'player' || !h.ai) {
    let px = 0, pz = 0, hit = false;
    for (const o of bigOffs(ts)) { const q = { x: hx - dx * (ts.king - o), z: hz - dz * (ts.king - o) }, x0 = q.x, z0 = q.z; if (h.hwRi >= 0 && h.y > 0.6 ? W.hwMove(q, ts.r * 0.95, { y: h.y, hwRi: h.hwRi }) : W.collide(q, ts.r * 0.95)) { const w = U.clamp((ts.king - o) / Lt, 0, 1.3); px += (q.x - x0) * w; pz += (q.z - z0) * w; hit = true; } }
    if (hit) {
      t.rx += px; t.rz += pz; dx = hx - t.rx; dz = hz - t.rz; const L2 = Math.hypot(dx, dz) || 1; dx /= L2; dz /= L2; t.rx = hx - dx * Lt; t.rz = hz - dz * Lt;
      const sp = Math.abs(h.speed); if (sp > 6 && !(t.hitT > G.t)) { t.hitT = G.t + 0.5; E.damageVeh(h, (sp - 5) * 0.6, false); Sfx.crash(Sfx.vol(t.x, t.z) * 0.7); FX.part(t.x, 1, t.z, 'spark', 5, 3); if (h.driver === 'player') G.shake = Math.max(G.shake, 0.45); }
      h.speed *= 1 - Math.min(0.5, dt * 2.5);
    }
  }
  t.yaw = t.vdir = Math.atan2(dx, dz); t.x = hx - dx * ts.king; t.z = hz - dz * ts.king; t.y = W.groundY(t.x, t.z, h.y); t.speed = h.speed * Math.cos(ang); t.steer = 0;
  t.px = t.x; t.pz = t.z; t.blame = h.blame;
  t.g.position.set(t.x, t.y, t.z); t.g.rotation.y = t.yaw;
  bigHitPeds(t);
}
function trailerIdle(t, dt) {
  if (t.tow.removed) { t.tow = null; return; }
  if (t.dead) { t.wreckT += dt; if (Math.random() < dt * 2) FX.part(t.x, 2.5, t.z, 'smoke', 1, 0.5); }
}
/* 每格：拖車、公車車門與跪姿、停車時的洩氣聲 */
function bigTick(v, dt) {
  if (v.trl) { if (v.trl.removed) v.trl = null; else towTrailer(v, dt); }
  if (v.type === 'bus') { v.g.rotation.z = 0.02 * (v.doorK || 0); if (v.parts) MD.bigPose(v, v.g.visible && !v.lodCur && !v.dead); } // 停站時車身往路邊微微傾斜
  const sp = Math.abs(v.speed);
  if (sp > 4) v.brkArm = true; else if (sp < 0.2 && v.brkArm) { v.brkArm = false; if (Sfx.airBrake) Sfx.airBrake(Sfx.vol(v.x, v.z)); } // 煞車停住時「嘶——」
}
/* 大車撞人：整個車身都算；車頭撞到（或開很快）會把人撞飛，慢慢擦過只是推開。停著的大車也會擋住人 */
function bigHitPeds(v) {
  const sp = Math.abs(v.speed), p = G.player, own = v.tow || v, byP = own.driver === 'player';
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), hl = v.spec.len / 2 + 0.3, hw = v.spec.wid / 2 + 0.3, R2 = (hl + 1) * (hl + 1), dir = Math.sign(v.speed) || 1;
  for (const n of G.npcs) {
    if (n.air || n.hp <= 0 || n.indoor || (n.und && n.und.big) || Math.abs((n.y || 0) - v.y) > 2.5) continue;
    const dx = n.x - v.x, dz = n.z - v.z; if (dx * dx + dz * dz > R2) continue;
    const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx; if (Math.abs(lz) > hl || Math.abs(lx) > hw) continue;
    if (n.y > v.y + MD.carTop(v.type, lz) - 0.35) continue;
    const front = dir > 0 ? lz > hl - 1.6 : lz < -hl + 1.6;
    if (sp > 2.5 && n.type !== 'giver' && (front || sp > 6)) {
      const sd = lx >= 0 ? 1 : -1;
      n.vx = fx * dir * (sp * 1.05 + 2) - fz * sd * 2.2; n.vz = fz * dir * (sp * 1.05 + 2) + fx * sd * 2.2; n.vy = 3.5 + sp * 0.22; n.air = true; n.y += 0.05;
      E.hurtNPC(n, 25 + sp * 7, byP ? 'player' : null, 'car'); Sfx.punch(Sfx.vol(n.x, n.z) * 1.5); if (byP) G.shake = Math.max(G.shake, 0.3);
    } else pushOut(n, 0.3, v);
  }
  if (p.veh || p.dead || p.climb || byP || p.onVeh === v) return;
  const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > R2) return;
  const lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
  if (Math.abs(lz) >= hl || Math.abs(lx) >= hw || p.y >= v.y + MD.carTop(v.type, lz) - 0.35 || p.y < v.y - 2) return; // 站在車上的人、橋下的人不算
  const front = dir > 0 ? lz > hl - 1.6 : lz < -hl + 1.6;
  if (sp > 3 && (front || sp > 7) && G.t - (p.hitT || -9) > 0.8) { p.hitT = G.t; Sfx.punch(1); if (G.throwPlayer) G.throwPlayer(fx * dir, fz * dir, sp * 1.4); else G.hurtPlayer(sp * 4, null); }
  else if (pushOut(p, 0.4, v)) W.collide(p, 0.4);
}
/* 被大車撞到的汽車：離開車道被推出去，駕駛下車 */
function knockCar(c, nx, nz, sp, src) {
  if (c.type === 'scooter' || c.dead || c.tow || c.driver === 'player' || c.mission || c.spec.big || c.inc) return;
  if (c.ai) { if (c.ai.police) return; c.ai = null; c.cleanup = true; crashDriver(c, (src.tow || src).driver === 'player'); }
  c.vdir = Math.atan2(nx, nz); c.speed = Math.min(16, sp * 1.05 + 1.5); c.slideT = 0.7; c.yaw += (Math.random() - 0.5) * 0.5; // 先滑出去一小段才開始減速
}
function crashDriver(c, byP) {
  let look = null;
  if (typeof c.drvKind === 'number') { const d = MD.DRV[c.drvKind % 5]; look = Object.assign(E.randLook(), { female: false, face: 0, shirt: d[0], hair: d[1], skin: MD.SKIN[c.drvKind % 4], hairStyle: 'short', top: 'tee', bottom: 'pants', hat: null, logo: null, mask: false, glasses: 'sun' }); }
  c.drvKind = undefined;
  const ps = U.pick(PERSONAS), side = c.spec.wid / 2 + 0.9, x = c.x + Math.cos(c.yaw) * side, z = c.z - Math.sin(c.yaw) * side;
  const n = E.spawnNPC({ type: 'civ', persona: ps, name: '駕駛', look: look || E.randLook(), x, z, temp: true, state: 'flee', fleeT: 6, fx: c.x, fz: c.z, trait: U.pick(TRAITS[ps.id] || ['chill']) });
  W.collide(n, 0.35); E.say(n, U.pick(['我的車！！', '大車了不起喔！', '你怎麼開車的啦！', '夭壽喔，撞成這樣……']), 3);
  if (byP && ps.react === 'fight' && Math.random() < 0.5) { n.state = 'fight'; n.aggr = true; }
}
/* 路口：出口那段路上有停著的車、空間不夠整台車開過去，就停在停止線前，不要卡在路口中間 */
function exitClear(v, ai) {
  const n = ai.next, need = v.spec.len + (v.trl ? v.trl.spec.len : 0) + 3;
  for (const o of G.vehicles) { const oa = o.ai; if (o === v || !oa || oa.e !== n.e || oa.fwd !== n.fwd || o.type === 'scooter') continue; const d = n.fwd ? oa.s : n.e.len - oa.s; if (d < need && o.speed < 3) return false; }
  return true;
}
function bigHold(v, ai, J, rem, tgt, dt) {
  if ((J.e || []).length >= 3 && ai.next.e !== ai.e) {
    const ds = rem - (J.r + 4.4) - v.spec.len / 2;
    if (ds > -0.5 && ds < 6 + v.speed * 1.6 && !exitClear(v, ai)) { tgt = ds < 1.5 ? 0 : Math.min(tgt, ds * 0.6); ai.stuck = 0; ai.holdJ = true; } else ai.holdJ = false;
  }
  if (v.type === 'bus') tgt = busStop(v, ai, tgt, dt);
  return tgt;
}
/* 公車站牌：每個站牌對到最近的那段路、在路的哪一邊（右側行駛，順向時停右邊的站） */
let STOPS = null;
function stopsOn(e) {
  if (!STOPS) {
    STOPS = new Map();
    for (const b of W.busStops) {
      const ne = W.nearestEdge(b.x, b.z, 14, o => o.c <= 7); if (!ne) continue;
      const pt = W.edgePt(ne.e, ne.s, 0), side = ((b.x - pt.x) * -pt.dz + (b.z - pt.z) * pt.dx) >= 0 ? 1 : -1;
      let a = STOPS.get(ne.e.id); if (!a) STOPS.set(ne.e.id, a = []); a.push({ s: ne.s, side, b });
    }
  }
  return STOPS.get(e.id) || [];
}
E.busStopsOn = stopsOn;
/* 公車：看到前方站牌就減速、靠右、讓前門對準站牌停下；開門 6～9 秒讓人上下車，關門後再開回車道 */
function busStop(v, ai, tgt, dt) {
  const B = ai.bus || (ai.bus = { k: 0, dwell: 0, last: null, out: 0, off: 0 });
  if (B.dwell > 0) {
    B.dwell -= dt;
    if (B.dwell < 1.6 && B.door && (B.wait || 0) < 7 && G.npcs.some(n => n.boardBus === v && U.dist(n.x, n.z, B.door.x, B.door.z) < 12)) { B.dwell = 1.6; B.wait = (B.wait || 0) + dt; } // 還有人走過來要上車：門再等一下
    v.doorK = B.dwell > 1.4 ? Math.min(1, v.doorK + dt * 1.2) : Math.max(0, v.doorK - dt * 1.2);
    busPax(v, B, dt);
    if (B.dwell <= 0) { B.dwell = 0; B.out = 28; v.doorK = 0; for (const n of G.npcs) if (n.boardBus === v) n.boardBus = null; }
    return 0;
  }
  if (v.doorK > 0) v.doorK = Math.max(0, v.doorK - dt * 1.2);
  if (B.out > 0) { B.out -= v.speed * dt; B.k = Math.max(0, B.out / 28); } else B.k = 0;
  let best = null, bd = 1e9; const side = ai.fwd ? 1 : -1;
  for (const st of stopsOn(ai.e)) { if (st.side !== side || st.b === B.last) continue; const d = (ai.fwd ? st.s - ai.s : ai.s - st.s) - v.spec.door; if (d > -1.5 && d < bd) { bd = d; best = st; } }
  if (best && bd < 55) {
    B.off = Math.max(laneOff(v, ai.e), ai.e.w / 2 - 1.45); B.k = Math.max(B.k, U.clamp(1 - (bd - 4) / 30, 0, 1)); B.next = best;
    tgt = Math.min(tgt, Math.sqrt(2 * 1.0 * Math.max(0, bd)) + 0.25);
    if (bd < 0.8 && v.speed < 0.7) { B.dwell = U.rand(6, 9); B.wait = 0; B.last = best.b; B.k = 1; B.at = best; B.stops = (B.stops || 0) + 1; busArrive(v, B); }
  } else B.next = null;
  return tgt;
}
function busDoor(v, out) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); return { x: v.x + fx * v.spec.door - fz * (v.spec.wid / 2 + out), z: v.z + fz * v.spec.door + fx * (v.spec.wid / 2 + out), rx: -fz, rz: fx }; } // 前門（右側）
function busArrive(v, B) {
  B.alight = []; B.door = null; const p = G.player; if (U.dist(v.x, v.z, p.x, p.z) > 75) return; // 玩家附近才做上下車的人
  const door = B.door = busDoor(v, 0.45); let k = 0;
  for (const n of G.npcs) { // 上車：站牌附近在走路的人走到車門
    if (k >= 2) break;
    if (n.type !== 'civ' || n.state !== 'walk' || n.leader || n.group || n.mission || n.inc || n.indoor || n.temp || n.report || n.boardBus) continue;
    if (U.dist(n.x, n.z, door.x, door.z) > 14 || Math.random() < 0.35) continue;
    n.state = 'return'; n.rt = { x: door.x, z: door.z }; n.rtT = 0; n.boardBus = v; k++;
  }
  const m = U.randi(0, 2); for (let i = 0; i < m; i++) B.alight.push(1.3 + i * 1.4); // 下車：0～2 個人
}
function busPax(v, B, dt) {
  if (!B.door) return;
  if (B.alight.length && v.doorK > 0.85) { B.alight[0] -= dt; if (B.alight[0] <= 0) { B.alight.shift(); const d = busDoor(v, -0.35), n = mkCiv({ x: d.x, z: d.z, state: 'return', yaw: Math.atan2(d.rx, d.rz) }); n.y = W.groundY(n.x, n.z); n.rt = { x: d.x + d.rx * 3 + Math.sin(v.yaw) * U.rand(-3, 3), z: d.z + d.rz * 3 + Math.cos(v.yaw) * U.rand(-3, 3) }; n.rtT = 0; } }
  if (v.doorK > 0.6) { const gone = G.npcs.filter(n => n.boardBus === v && U.dist(n.x, n.z, B.door.x, B.door.z) < 1.4); for (const n of gone) E.removeNPC(n); B.boarded = (B.boarded || 0) + gone.length; }
}
/* 路邊停車位：大馬路（四線道以上）邊、前後有空間的少數車位停大貨車 */
function parkBig(s) {
  if (W.hash(Math.round(s.x * 7) + 13, Math.round(s.z * 7) - 5) > 0.1) return false;
  const ne = W.nearestEdge(s.x, s.z, 9); if (!ne || ne.e.c > 5 || ne.e.w < 12) return false;
  for (const o of PARK) if (o !== s && Math.abs(o.x - s.x) < 11 && Math.abs(o.z - s.z) < 11) return false;
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); for (const k of [-4, 4]) if (W.hitsSolid(s.x + fx * k, s.z + fz * k, 1.25)) return false;
  return U.pick(['dump', 'dump', 'tanker', 'semi']);
}
/* 上車按鍵 F 的距離：大車量到車身（駕駛座不必剛好在旁邊）；拖車上不了，要走到車頭 */
E.reachDist = function (v, x, z) {
  if (!v.spec.big) return U.dist(v.x, v.z, x, z) - (v.type === 'scooter' ? 0 : 0.8);
  if (v.tow) return 1e9;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = x - v.x, dz = z - v.z, lz = dx * fx + dz * fz, lx = -dx * fz + dz * fx;
  return Math.hypot(Math.max(0, Math.abs(lx) - v.spec.wid / 2), Math.max(0, Math.abs(lz) - v.spec.len / 2)) + 1.0;
};
E.bigPlace = bigPlace;

/* ================= 警察系統 ================= */
/* 2026-12-20 使用者說「警察只出現一次」：每次被通緝只來一批（wave）。n 已派幾台、t0 第一台出發的時間、over 這一批都沒了（不會再有人來，過幾秒通緝就解除） */
E.wave = { n: 0, t0: 0, redo: 0, redone: 0, over: 0 };
E.waveOpen = () => { const w = E.wave; return !w.over && (!w.n || w.redo > 0 || G.t - w.t0 < 26); };
E.clearWanted = function () { const p = G.player; p.wanted = 0; p.heat = 0; p.evadeT = 0; p.seen = false; p.lastSeen = null; E.dispatched = false; E.carSent = 0; E.wave = { n: 0, t0: 0, redo: 0, redone: 0, over: 0 }; };
E.clearPolice = function () {
  for (const n of G.npcs) if (n.report) { n.report = null; if (n.state === 'call') { n.state = 'return'; n.rt = null; } }
  for (const v of G.vehicles.slice()) if (v.police && (v.ai || v.derelict)) E.removeVeh(v);
  for (const n of G.npcs.slice()) if (n.type === 'cop' && n.temp) E.removeNPC(n);
};
E.updatePolice = function (dt) {
  const p = G.player;
  let seen = false, sirenD = 1e9, cars = 0, cops = 0, here = false; const L0 = p.lastSeen || p; // here：有警察已經到了最後看到你的地方
  for (const v of G.vehicles.slice()) {
    if (!v.police || v.dead) continue;
    const d = U.dist(v.x, v.z, p.x, p.z), act = !!(v.ai && v.ai.police && p.wanted > 0);
    if (act) { cars++; if (d < sirenD) sirenD = d; if (v.ai.sees) seen = true; if (U.dist(v.x, v.z, L0.x, L0.z) < 45) here = true; }
    if (v.lights) { const on = act || (v.flash && p.wanted > 0), ph = Math.floor(G.t * 6) % 2; v.lights[0].visible = on && ph === 0; v.lights[1].visible = on && ph === 1; }
    if (v.derelict && d > 130) E.removeVeh(v);
  }
  for (const n of G.npcs) if (n.type === 'cop' && n.hp > 0 && n.state === 'fight') { cops++; if (n.sees) seen = true; if (U.dist(n.x, n.z, L0.x, L0.z) < 45) here = true; }
  if (p.wanted > 0 && !p.dead) {
    const WV = E.wave; if (E.waveOpen()) for (const n of G.npcs) // 附近巡邏員警加入（只有這一批還在路上的時候）
      if (n.type === 'cop' && n.hp > 0 && !n.air && (n.state === 'walk' || n.state === 'return') && U.dist(n.x, n.z, p.x, p.z) < E.POL.join[p.wanted] && !W.segHit(n.x, n.z, p.x, p.z)) { n.state = 'fight'; n.losT = 0; n.chaseAt = G.t + U.rand(2.5, 4); }
    p.seen = seen;
    if (seen) { p.lastSeen = { x: p.x, z: p.z, t: G.t }; p.seenVeh = p.veh; p.evadeT = 0; }
    else if (here || (E.carSent && G.t - E.carSent > 100) || U.dist(p.x, p.z, (p.lastSeen || p).x, (p.lastSeen || p).z) > (E.dispatched ? 30 : E.searchRadius())) { // 警察到了才開始找人。還在路上的時候：站在現場不動不會自己沒事，跑出搜索圈才算在甩掉
      const ls = p.lastSeen || p, R = E.searchRadius();
      let rate = 1;
      const dl = U.dist(p.x, p.z, ls.x, ls.z);
      if (dl > R) rate = 2.2;                                 // 離開搜索圈
      else if (dl < 30) rate = 0.4;                           // 還待在案發現場附近：警察正往這裡趕，沒那麼容易沒事
      if (p.veh && p.veh !== p.seenVeh) rate *= 1.4;          // 換了一台車
      p.evadeT += dt * rate;
      if (p.evadeT > E.evadeNeed()) { E.clearWanted(); UI.sub('你甩掉警察了。', 3); }
    }
    E.polT -= dt;
    const quota = [0, 1, 1, 2, 2, 3][p.wanted]; // 這一批幾台車：照出發時的星數
    if (E.polT <= 0 && E.waveOpen() && (WV.n < quota || WV.redo > 0)) { E.polT = 5; if (spawnPoliceCar()) { E.dispatched = true; E.carSent = E.carSent || G.t; if (WV.redo > 0) WV.redo--; else { if (!WV.n) WV.t0 = G.t; WV.n++; } } }
    if (cops > 0) E.dispatched = true;
    /* 這一批都倒下或離開了：不會再有人來，十秒後通緝解除 */
    if (!WV.over && WV.n && !E.waveOpen() && cars + cops === 0 && !(G.copHeavy && G.copHeavy.units().some(v => v.copAI))) { WV.over = G.t; UI.sub('這一批警察都沒了，不會再有人來。', 3); }
    if (WV.over && cars + cops === 0 && !seen && G.t - WV.over > 10) E.clearWanted();
  } else p.seen = false;
  Sfx.siren(p.wanted > 0 && sirenD < 120, 1 / (1 + sirenD / 45));
};
E.searchRadius = function () { return 55 + G.player.wanted * 22; };
E.evadeNeed = function () { return 18 + 6 * G.player.wanted; };

/* ================= 掉落物 ================= */
const HALO = { money: 0x4dff88, health: 0xff5a5a, armor: 0x5ab0ff, weapon: 0xffd24d, quest: 0xc77dff }; // quest：闖關任務要找的東西（quests.js）
E.spawnPickup = function (kind, x, z, o) {
  const pk = Object.assign({ kind, x, z, t: U.rand(6), hidden: 0, taken: false }, o || {});
  let geo;
  const PF = G.pickupFx, fine = kind === 'money' || kind === 'health'; // 鈔票、急救包的模型和地上的光圈在 pickup.js
  if (kind === 'armor') geo = cGeo('pk_armor', b => { b.box(0, 0, 0, 0.5, 0.6, 0.24, { color: 0x2a5fa8, bottom: true }); b.box(0, 0.1, 0, 0.3, 0.2, 0.26, { color: 0x1b3f78, bottom: true }); });
  else if (pk.geo) geo = pk.geo; // 任務物品：自己帶模型
  else if (!fine) geo = MD.weaponGeo(pk.id);
  const g = new THREE.Group(), m = fine ? PF.model(kind, pk.amount) : new THREE.Mesh(geo, G.mat.vc);
  if (kind === 'weapon') { m.scale.setScalar(1.5); m.position.set(0, 0.95, 0); }
  g.add(m);
  const halo = PF.glow(HALO[kind]); g.add(halo); pk.halo = halo; pk.gy = PF.surf(x, z); /* 路面、人行道的表面比地面高一點，光圈要放在上面 */
  pk.by = pk.gy + (PF.LIFT[kind] || 0.9); halo.position.y = pk.gy + 0.012 - pk.by; g.position.set(x, pk.by, z); scene.add(g); pk.g = g; G.pickups.push(pk);
  return pk;
};
E.removePickup = function (pk) { scene.remove(pk.g); const i = G.pickups.indexOf(pk); if (i >= 0) G.pickups.splice(i, 1); pk.removed = true; };
function updatePickups(dt) {
  const p = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const pk = G.pickups[i];
    if (pk.hidden > 0) { pk.hidden -= dt; if (pk.hidden <= 0) pk.g.visible = true; continue; }
    pk.t += dt; pk.g.rotation.y = pk.t * 1.1; pk.g.position.y = pk.by + Math.sin(pk.t * 2) * 0.05; if (pk.halo) pk.halo.position.y = pk.gy + 0.012 - pk.g.position.y; // 光圈一直貼在地上
    if (pk.ttl !== undefined) { pk.ttl -= dt; if (pk.ttl <= 0) { E.removePickup(pk); continue; } }
    if (p.veh || p.dead || U.dist(pk.x, pk.z, p.x, p.z) > 1.4) continue;
    if (pk.kind === 'money') { if (pk.amount > 0) { p.money += pk.amount; UI.sub('+$' + pk.amount, 1.5); } Sfx.cash(); }
    else if (pk.kind === 'health') { if (p.hp >= 100) continue; p.hp = Math.min(100, p.hp + 50); UI.sub('生命恢復', 1.5); Sfx.pickup(); }
    else if (pk.kind === 'armor') { if (p.armor >= 100) continue; p.armor = 100; UI.sub('穿上防彈衣', 1.5); Sfx.pickup(); }
    else if (pk.kind === 'quest') { UI.sub('找到了：' + (pk.label || '東西'), 2.2); Sfx.pickup(); }
    else {
      const first = !p.weapons[pk.id]; p.weapons[pk.id] = true;
      if (pk.ammo && p.ammo[pk.id] !== undefined) p.ammo[pk.id] += pk.ammo;
      UI.sub('取得 ' + WEAPONS[pk.id].name + (pk.ammo ? '（+' + pk.ammo + ' 發）' : ''), 2); Sfx.pickup();
      if (first && p.cur === 'fist') G.setWeapon(pk.id);
    }
    pk.taken = true;
    if (pk.respawn) { pk.hidden = pk.respawn; pk.g.visible = false; } else E.removePickup(pk);
  }
}

/* ================= 人口與車流管理 ================= */
const PARKT = ['sedan', 'sedan', 'hatch', 'hatch', 'suv', 'van', 'truck', 'sedan', 'hatch', 'taxi'];
/* 路邊停車：區塊產生時只登記停車位，玩家走近（汽車 170 公尺、機車 100 公尺內）才真的放車，走遠了沒被動過的車再收掉 */
const PARK = E.parkSpots = [];
W.onTile.push(T => {
  for (const s of T.parkCars) PARK.push({ x: s.x, z: s.z, yaw: s.yaw, car: true, T, v: null });
  for (const s of T.parkScooters) PARK.push({ x: s.x, z: s.z, yaw: s.yaw, car: false, T, v: null });
});
const untouched = v => !v.removed && G.player.veh !== v && !v.ai && !v.mission && !v.dead && U.dist(v.x, v.z, v.home0.x, v.home0.z) < 3;
W.onUntile.push(T => { // 區塊卸載：沒被動過的停車一起收掉；店裡的人也收掉
  for (let i = PARK.length - 1; i >= 0; i--) { const s = PARK[i]; if (s.T !== T) continue; if (s.v && untouched(s.v)) E.removeVeh(s.v); PARK.splice(i, 1); }
  for (const r of T.rooms) { if (r.npc && !r.npc.removed) E.removeNPC(r.npc); if (r.cust && !r.cust.removed) E.removeNPC(r.cust); r.npc = r.cust = null; }
});
/* 兩台車的車身（轉過的長方形）有沒有疊到：老街的車位是一格一格手排的，只看有沒有真的壓到 */
function boxHit(s, sp, o) {
  const c = [[s.x, s.z, s.yaw, sp.len / 2, sp.wid / 2], [o.x, o.z, o.yaw, o.spec.len / 2, o.spec.wid / 2]], dx = o.x - s.x, dz = o.z - s.z;
  for (const a of c) for (const q of [0, Math.PI / 2]) { const ux = Math.sin(a[2] + q), uz = Math.cos(a[2] + q); let r = 0; for (const b of c) r += Math.abs(Math.sin(b[2]) * ux + Math.cos(b[2]) * uz) * b[3] + Math.abs(Math.cos(b[2]) * ux - Math.sin(b[2]) * uz) * b[4]; if (Math.abs(dx * ux + dz * uz) > r) return false; }
  return true;
}
function parkTick(max) {
  const p = G.player; let made = 0; max = max || 6; // 平常每次最多放 6 台（一次放太多會卡）
  for (const s of PARK) {
    const d = Math.abs(s.x - p.x) + Math.abs(s.z - p.z), R = s.car ? 210 : 125;
    if (s.v) {
      if (s.v.removed || !untouched(s.v)) { s.v = null; s.gone = true; continue; } // 被開走、撞爛的就不再補
      if (d > R + 60 && !s.v.g.visible) { E.removeVeh(s.v); s.v = null; }
    } else if (!s.gone && d < R && made < max) {
      if (s.car && s.big === undefined) s.big = parkBig(s); // 少數夠寬的大馬路邊停的是大貨車
      if (s.ok === undefined) s.ok = bodyClear(s.x, s.z, s.yaw, s.big ? VSPEC[s.big] : s.car ? VSPEC.van : VSPEC.scooter, true) && (s.car || scFit(s)); // 停車位不能壓到房子、牆、路燈、樹；店門口的機車不能凸進車道（沒有人行道的窄路：往外挪，挪不了就不放）
      if (!s.ok) { s.gone = true; continue; }
      const cl = s.big ? 7 : s.car ? 4 : 0.8;
      if (G.vehicles.some(o => { if (s.near && o.nearPk) return boxHit(s, s.car ? VSPEC[s.big || 'van'] : VSPEC.scooter, o); const m = cl + Math.max(0, o.spec.len / 2 - 2.4); return Math.abs(o.x - s.x) < m && Math.abs(o.z - s.z) < m; })) continue; // 長的車中心離得遠也可能壓到
      const v = E.spawnVehicle(s.big || (s.car ? PARKT[Math.floor(W.hash(Math.round(s.x * 3), Math.round(s.z * 3)) * PARKT.length)] : 'scooter'), s.x, s.z, s.yaw, { noTrailer: true });
      v.home0 = { x: v.x, z: v.z }; v.parked = true; v.nearPk = !!s.near; /* 老街彎，看不到那麼遠：近一點才畫 */ s.v = v; made++;
    }
  }
}
E.parkTick = parkTick;
function populateLocal() {
  for (let k = 0; k < 15; k++) parkTick(40);
  const [pk, tk] = startPop(G.player); for (let i = 0; i < E.N_TRAFFIC * tk; i++) E.spawnTraffic(0);
  for (let i = 0; i < E.N_CIV * pk; i++) E.spawnCiv(0);
  for (let i = 0; i < (pk < 1 ? 1 : 9); i++) E.spawnPatrolCop(0);
}
/* 傳送（讀檔、坐車、重生）之後：把原地的路人、車流收掉，在新位置附近重新安排 */
/* 老街：附近沒幾條路，人和車會全部擠在街上，所以放少一點 */
const OLDK = [0.32, 0.5], oldSt = p => !!(window.KITP && KITP.at && KITP.at(p.x, p.z)), startPop = p => (E.isNight() ? E.popK() : [1, 1]).map((v, k) => v * (oldSt(p) ? OLDK[k] : 1));
E.repopulate = function () {
  const p = G.player;
  for (const n of G.npcs.slice()) if (!n.mission && !n.keep && !n.indoor && !n.room && U.dist(n.x, n.z, p.x, p.z) > 150) E.removeNPC(n);
  for (const v of G.vehicles.slice()) if (v !== p.veh && !v.mission && !v.keep && (v.ai ? !v.ai.police : true) && U.dist(v.x, v.z, p.x, p.z) > 150) E.removeVeh(v);
  for (const s of PARK) if (s.v && s.v.removed) s.v = null;
  let civ = 0, tr = 0; for (const n of G.npcs) if (n.type === 'civ' && !n.indoor) civ++; for (const v of G.vehicles) if (v.ai && !v.ai.police) tr++;
  for (let k = 0; k < 15; k++) parkTick(40);
  const [pk, tk] = startPop(G.player); for (let i = tr; i < E.N_TRAFFIC * tk; i++) E.spawnTraffic(0);
  for (let i = civ; i < E.N_CIV * pk; i++) E.spawnCiv(0);
};
E.populate = function () {
  populateLocal();
  if (W.placePickups) W.placePickups();
  for (const s of (W.policePark || [])) { const v = E.spawnVehicle('police', s.x, s.z, s.yaw); v.keep = true; } // 分局門口的警車
  for (const s of W.shops) if (!s.noMarker) s.marker = FX.marker(s.x, s.z, new THREE.Color(s.color).getHex(), s.veh ? 3.4 : 1.1, false);
};
/* 熱鬧的地方人特別多：車站前、SOGO、夜市（晚上）、廟口。玩家在附近時，在那一帶多放幾群人（一樣走人行道、結伴、圍著聊天）；手機版 N_CIV 少，跟著按比例少 */
/* 2026-12-20 使用者要的：晚上（8 點到早上 5 點，怪物出沒的時間）街上的人只剩白天的十分之一：路人、熱鬧地點、開車的、巡邏員警都算 */
E.NIGHTK = 0.1; E.isNight = h => { h = h === undefined ? G.clock : h; return h >= 20 || h < 5; };
E.popK = () => { const h = G.clock; return E.isNight(h) ? [E.NIGHTK, E.NIGHTK] : [h < 7 ? 0.55 : h < 10 ? 0.85 : h < 17 ? 0.8 : 1, h < 7 ? 0.65 : 1]; };
const HOT = [{ id: 'station', n: 34, h: [6, 24.5], r: 75 }, { id: 'sogo', n: 22, h: [10, 23], r: 60 }, { id: 'market', n: 28, h: [16.5, 25.5], r: 60 }, { id: 'market2', n: 18, h: [16.5, 25.5], r: 55 }, { id: 'temple', n: 14, h: [6, 21.5], r: 45 },
  { id: 'nlStation', n: 24, h: [6, 24.5], r: 65 }, { id: 'tyStation', n: 32, h: [6, 24.5], r: 75 }, { id: 'tyMall', n: 20, h: [10, 23], r: 60 }, { id: 'tyNight', n: 26, h: [16.5, 25.5], r: 60 }, { id: 'tyTemple', n: 14, h: [6, 21.5], r: 45 }, { id: 'bdMarket', n: 16, h: [6, 19], r: 50 }, { id: 'pzMarket', n: 14, h: [6, 19], r: 50 }, { id: 'ltPond', n: 14, h: [6, 22], r: 60 }, { id: 'ltOld', n: 12, h: [7, 20], r: 42 }]; // 後來加的行政區
E.HOT = HOT; E.hotOn = true;
function hotTick(popF) {
  if (!E.hotOn || E.N_CIV <= 0) return; const p = G.player, A = W.anchors, h = G.clock, k0 = E.N_CIV / 170;
  for (const s of HOT) {
    const a = A[s.id]; if (!a) continue; const x = a.cx !== undefined ? a.cx : a.x, z = a.cz !== undefined ? a.cz : a.z;
    const open = (h >= s.h[0] && h < s.h[1]) || (h + 24 >= s.h[0] && h + 24 < s.h[1]);
    const want = open && U.dist(x, z, p.x, p.z) < 260 ? Math.round(s.n * k0 * (E.isNight() ? E.NIGHTK : Math.max(popF, 0.5))) : 0;
    let have = 0; for (const n of G.npcs) if (n.hp > 0 && (n.hot === s.id || (n.leader && n.leader.hot === s.id))) have++;
    if (E.isNight() && have > want) for (const n of G.npcs) if (n.hot === s.id) n.hot = null; // 晚上收攤了：這些人也跟著回家
    for (let k = 0; k < 2 && have < want; k++) { const n = E.spawnCiv(48, { x, z, r: s.r, id: s.id }); if (!n) break; have++; for (const m of G.npcs) if (m.leader === n) have++; }
  }
}
E.hotTick = hotTick;
/* 天黑了：大家趕著回家。鏡頭看不到的直接收掉，看得到的用跑的離開，跑出視線才收。車子也一樣，慢慢開走 */
const HOMEW = ['天黑了，快回家！', '不要再逛了，快走！', '晚上外面不安全啦！', '快點，門要鎖了！'];
const unseen = (x, y, z, r) => { const c = G.camera; if (!c) return true; const q = GHV.set(x, (y || 0) + 1, z).project(c); if (q.z > 1 || Math.abs(q.x) > 1.06 + (r || 0)) return true; return W.segHit(c.position.x, c.position.z, x, z); }, GHV = new THREE.Vector3();
function goHome(nc, nt) {
  const p = G.player; let rm = 0, run = 0;
  if (nc > 0) for (const n of G.npcs.slice()) {
    if (nc <= 0 || rm >= 14) break; if (n.removed || n.type !== 'civ' || n.temp || n.indoor || n.mission || n.leader || n.report || n.inc || n.real || n.air || n.keep || n.hp <= 0) continue; const d = U.dist(n.x, n.z, p.x, p.z);
    if (d > 16 && (d > 185 || unseen(n.x, n.y, n.z))) { for (const f of G.npcs.slice()) if (f.leader === n) { E.removeNPC(f); nc--; } E.removeNPC(n); nc--; rm++; }
    else if (run < 5 && !(n.homeT > G.t) && (n.state === 'walk' || n.state === 'chat' || n.state === 'idle' || n.state === 'return')) { n.homeT = G.t + 14; run++; n.state = 'flee'; n.fleeT = U.rand(9, 13); n.fast = U.rand(2.6, 3.8); n.fx = p.x + U.rand(-6, 6); n.fz = p.z + U.rand(-6, 6); for (const f of G.npcs) if (f.leader === n) { f.state = 'flee'; f.fleeT = n.fleeT; f.fast = n.fast; f.fx = n.fx; f.fz = n.fz; } if (Math.random() < 0.25 && d < 24) E.say(n, U.pick(HOMEW), 2.4); }
  }
  if (nt > 0) { let k = 0; for (const v of G.vehicles.slice()) { if (k >= Math.min(4, nt)) break; if (!v.ai || v.ai.police || v.mission || v.keep || v.unit || v === p.veh) continue; const d = U.dist(v.x, v.z, p.x, p.z); if (d < 45 || (d < 170 && !unseen(v.x, v.y, v.z, 0.1))) continue; E.removeVeh(v); k++; } }
}
function spawnerTick() {
  const p = G.player;
  let civ = 0, traffic = 0, patrol = 0;
  for (const n of G.npcs.slice()) {
    const d = U.dist(n.x, n.z, p.x, p.z);
    if (n.hp <= 0) { if (n.deadT > 25 && !n.keep) E.removeNPC(n); continue; }
    if (n.temp && !n.mission) {
      const calm = n.state === 'walk' || n.state === 'return';
      if ((calm && d > 70) || d > 130) { E.removeNPC(n); continue; }
    }
    if (!n.mission && !n.indoor && !n.keep && d > 240 && !n.h.g.visible) { for (const f of G.npcs.slice()) if (f.leader === n) E.removeNPC(f); E.removeNPC(n); continue; } // 離玩家太遠的人收掉
    if (n.mission) continue;
    if (n.type === 'civ' && !n.temp && !n.indoor && !n.hot && !(n.leader && n.leader.hot)) civ++; // 熱鬧地點多放的人另外算（hotTick）
    if (n.type === 'cop' && n.patrol) patrol++;
  }
  for (const v of G.vehicles.slice()) {
    if (v.dead) { if (v.wreckT > 45 && !v.mission) E.removeVeh(v); continue; }
    if (v.cleanup && p.veh !== v && U.dist(v.x, v.z, p.x, p.z) > 110) { E.removeVeh(v); continue; }
    if (v.ai && !v.ai.police && U.dist(v.x, v.z, p.x, p.z) > 280 && !v.g.visible) { E.removeVeh(v); continue; }
    if (v.ai && !v.ai.police) traffic++;
  }
  // 深夜街上人車少、傍晚最熱鬧；多出來的人在看不到的地方慢慢散去
  const night = E.isNight(), [popF, trF] = E.popK();
  const oS = oldSt(p), cT = Math.round(E.N_CIV * popF * (oS ? OLDK[0] : 1)), tT = Math.round(E.N_TRAFFIC * trF * (oS ? OLDK[1] : 1));
  for (let k = 0; k < 3 && civ < cT; k++) { E.spawnCiv(70); civ += 2; }
  for (let k = 0; k < 3 && traffic < tT; k++) { E.spawnTraffic(85); traffic++; }
  hotTick(popF);
  if (night) { goHome(civ - cT, traffic - tT); if (patrol > 1) for (const n of G.npcs.slice()) if (patrol > 1 && n.type === 'cop' && n.patrol && !n.temp && n.hp > 0 && (n.state === 'walk' || n.state === 'return') && U.dist(n.x, n.z, p.x, p.z) > 16 && (U.dist(n.x, n.z, p.x, p.z) > 185 || unseen(n.x, n.y, n.z))) { E.removeNPC(n); patrol--; } } // 巡邏員警晚上也只留一個
  else if (civ > cT + 8) { let rm = 0; for (const n of G.npcs.slice()) { if (rm >= 4) break; if (n.type !== 'civ' || n.temp || n.indoor || n.mission || n.leader || n.report || n.state !== 'walk' || n.h.g.visible) continue; if (U.dist(n.x, n.z, p.x, p.z) < 60) continue; for (const f of G.npcs.slice()) if (f.leader === n) E.removeNPC(f); E.removeNPC(n); rm++; } }
  if (!night && traffic > tT + 4) { let rm = 0; for (const v of G.vehicles.slice()) { if (rm >= 2) break; if (!v.ai || v.ai.police || v.g.visible || U.dist(v.x, v.z, p.x, p.z) < 90) continue; E.removeVeh(v); rm++; } }
  roomTick();
  if (patrol < (night ? 1 : oS ? 3 : 9)) E.spawnPatrolCop(90);
  E.respawnQ.length = 0;
  for (let i = E.respawnQ.length - 1; i >= 0; i--) {
    const q = E.respawnQ[i]; if (G.t < q.t) continue;
    if (U.dist(q.spot.x, q.spot.z, p.x, p.z) < 90) continue;
    if (G.vehicles.some(o => Math.abs(o.x - q.spot.x) < 4 && Math.abs(o.z - q.spot.z) < 4)) continue;
    const v = E.spawnVehicle(q.type, q.spot.x, q.spot.z, q.spot.yaw); v.home = q.spot; v.homeType = q.type;
    E.respawnQ.splice(i, 1);
  }
}
E.update = function (dt) {
  const V = G.vehicles; for (let i = V.length - 1; i >= 0; i--) if (V[i]) updateVehicle(V[i], dt);
  vehCollisions();
  const N = G.npcs, pl = G.player, fr = E.lodFr = ((E.lodFr || 0) + 1) & 3;
  for (let i = N.length - 1; i >= 0; i--) {
    const n = N[i]; if (!n) continue;
    /* 50 公尺外沒畫真人模型（畫成合併的簡化人形或根本沒畫）、只是在走路、站著、聊天的路人：隔一格更新一次，150 公尺外每四格一次，時間累積起來補上（人多了也不拖慢） */
    let k = 0; if (!E.lodOff && n.type === 'civ' && !n.h.g.visible && n.hp > 0 && !n.air && !n.mission && !n.inc && !n.crew && !n.report && (n.state === 'walk' || n.state === 'follow' || n.state === 'idle' || n.state === 'chat')) { const d2 = (n.x - pl.x) * (n.x - pl.x) + (n.z - pl.z) * (n.z - pl.z); k = d2 > 22500 ? 4 : d2 > 2500 ? 2 : 0; }
    if (k || n.lodDt) { n.lodDt = (n.lodDt || 0) + dt; if (k && (i + fr) % k) continue; const d = n.lodDt; n.lodDt = 0; updateNPC(n, d); continue; }
    updateNPC(n, dt);
  }
  updatePickups(dt);
  E.updatePolice(dt);
  E.tickT -= dt; if (E.tickT <= 0) { E.tickT = 1; spawnerTick(); }
  E.parkT = (E.parkT || 0) - dt; if (E.parkT <= 0) { E.parkT = 0.2; parkTick(2); } // 路邊停車慢慢放，不要一次放一堆
  // 距離裁切
  const p = G.player, R2 = 185 * 185;
  const HI2 = 28 * 28, LO2 = 34 * 34, pk = 'p' + p.look.shirt, PP = G.people;
  for (const n of N) {
    if (n.und) continue; // 殭屍自己決定畫不畫（undead.js）
    const dx = n.x - p.x, dz = n.z - p.z, d2 = dx * dx + dz * dz; let vis = d2 < 19600 && !(n.indoor && d2 > 3600);
    // 50 公尺外、站著或走著的人改畫成合併的簡化人形（不佔繪製次數）
    if (vis && (n.farOn ? d2 > 2025 : d2 > 2700) && n.hp > 0 && !n.air && n.state !== 'down' && !n.indoor) { n.farOn = true; if (MD.farAdd(n.x, n.y, n.z, n.yaw, n.h.look)) vis = false; } else n.farOn = false;
    n.h.g.visible = vis;
    if (vis && PP) PP.want(n.h, d2, n.type === 'cop' ? 'cop' : n.persona ? (n.persona.id === 'office' ? 'office' : n.persona.id === 'delivery' ? 'delivery' : (n.persona.id === 'eatery' || n.persona.id === 'drinks') ? 'cook' : null) : null);
    if (vis) { MD.setLOD(n.h, d2 < HI2 ? 1 : d2 > LO2 ? 0 : n.h.lod); const sh = d2 < 1100; if (n.h.shOn !== sh) { n.h.shOn = sh; n.h.g.traverse(o => { if (o.isMesh) o.castShadow = sh; }); } } // 靠近才換成高精細模型；33 公尺外不投影
  }
  for (const v of V) {
    const dx = v.x - p.x, dz = v.z - p.z, d2 = dx * dx + dz * dz, vis = d2 < (((v.tow || v).ai || (v.tow || v).driver) ? 25600 : v.type === 'scooter' ? (v.nearPk ? 3025 : 8100) : v.nearPk ? 6400 : 14400); v.g.visible = vis; // 停著的車近一點才畫
    if (v.rider) { const rv = vis && d2 < 12100; v.rider.g.visible = rv; if (rv && PP) PP.want(v.rider, d2 + 200, null); if (rv) { MD.setLOD(v.rider, d2 < HI2 ? 1 : d2 > LO2 ? 0 : v.rider.lod); const sh = d2 < 1100; if (v.rider.shOn !== sh) { v.rider.shOn = sh; v.rider.g.traverse(o => { if (o.isMesh) o.castShadow = sh; }); } } }
    if (vis && !v.dead) { // 遠處換簡化車殼、收起玻璃與駕駛、不投影
      const lod = (v.lodCur ? d2 > 2500 : d2 > 3600) ? 1 : 0;
      if (lod !== v.lodCur) { v.lodCur = lod; v.g.geometry = MD.vehGeo(v.type, v.color, Object.assign({}, v.gopt, { lod })); if (v.glass) v.glass.visible = !lod; v.g.castShadow = !lod; }
      if (v.drv) v.drv.visible = !lod && v.drvCur !== null && v.drvCur !== undefined;
    }
    if (v.type !== 'scooter') {
      let want = null;
      if (!v.dead) { if (v.ai) { if (v.drvKind === undefined) v.drvKind = v.ai.police ? 'c' : U.randi(0, 4); want = v.drvKind; } else if (v.driver === 'player') want = pk; }
      if (want !== v.drvCur) E.setDriver(v, want);
    }
  }
  if (PP) { if (p.h.g.visible) PP.want(p.h, 0, 'player'); PP.update(dt); }
  MD.farFlush(); MD.updateWheels(dt);
};
/* 射線打人／車。回傳 {t, npc, head, veh} */
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const mx = ox - cx, my = oy - cy, mz = oz - cz, b = mx * dx + my * dy + mz * dz, c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c; if (disc < 0) return -1;
  return -b - Math.sqrt(disc);
}
E.fireRay = function (ox, oy, oz, dx, dy, dz, range, minT, ignoreVeh) {
  const m0 = minT > 0 ? Math.min(minT, range) : 0; /* 第三人稱的射線從鏡頭出發：鏡頭到主角這一段的樹幹、長椅、欄杆不算（鏡頭會停在細樹幹裡，以前子彈一出去就打在主角背後的樹上） */
  let hit = { t: m0 + W.rayHit(ox + dx * m0, oy + dy * m0, oz + dz * m0, dx, dy, dz, range - m0, false) };
  for (const n of G.npcs) {
    if (n.hp <= 0 || n.und || E.rayUnd) continue; // 殭屍照身體每一段判定（undead.js 包在外面）；rayUnd：瞄著怪物時擋在中間的路人不算（prey.js）
    const ex = n.x - ox, ez = n.z - oz; if (ex * dx + ez * dz < -2) continue;
    for (let k = 0; k < 3; k++) {
      const t = raySphere(ox, oy, oz, dx, dy, dz, n.x, n.y + (k === 0 ? 0.5 : k === 1 ? 1.05 : 1.55), n.z, k === 2 ? 0.24 : 0.45);
      if (t > minT && t < hit.t) hit = { t, npc: n, head: k === 2 };
    }
  }
  for (const v of G.vehicles) {
    if (v === ignoreVeh) continue;
    for (const c of circlesOf(v)) {
      const t = raySphere(ox, oy, oz, dx, dy, dz, c.x, v.y + 0.8, c.z, v.spec.r + 0.2);
      if (t > minT && t < hit.t) hit = { t, veh: v };
    }
  }
  return hit;
};
})();
