'use strict';
/* 任務系統、任務人物、街頭隨機事件 */
(function () {
const W = G.world, E = G.ent, FX = G.fx;
const MS = G.missions = { defs: [], givers: [], active: null, done: {}, idx: -1, timer: -1, ctx: null, marker: null, target: null, evT: 70, ev: null };

const GIVERS = [
  { id: 'chen', name: '運將老陳', at: () => W.spot('station', 14, 0), icon: '運', idle: '最近生意普普，改天再來找我。', look: { shirt: 0xffffff, top: 'vest', inner: 0xf1c40f, pants: 0x2c3e50, skin: 0xe0ac69, hair: 0x6a6a6a, hairStyle: 'short', hat: 'cap', hatColor: 0x2a2a2e, shoes: 'leather', glasses: 'clear', build: 1.08 } },
  { id: 'zhu', name: '阿珠姨', at: () => W.spot('market', -8, 4), icon: '雞', idle: '今天訂單都送完了，謝謝你喔少年欸！', look: { female: true, shirt: 0xe84393, top: 'apron', inner: 0xfff3d6, pants: 0x2c3e50, skin: 0xf1c9a5, hair: 0x2b1b10, hairStyle: 'bun', shoes: 'slipper', build: 1.1, scale: 0.94 } },
  { id: 'bao', name: '豹哥', at: () => W.spot('betel'), icon: '豹', idle: '現在沒事。有事我會找你。', look: { shirt: 0x17171a, top: 'jacket', inner: 0xb5451d, pants: 0x121214, skin: 0xc68642, hair: 0x141414, hairStyle: 'buzz', glasses: 'sun', chain: true, shoes: 'leather', build: 1.14, scale: 1.04 } },
  { id: 'yi', name: '黑手阿義', at: () => W.spot('garage', 0, 3), icon: '義', idle: '最近沒有「特別」的單，要修車自己開進來。', look: { shirt: 0x34495e, top: 'long', pants: 0x34495e, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', hat: 'cap', hatColor: 0xc0392b, shoes: 'leather' } },
  { id: 'ma', name: '飆仔小馬', at: () => W.spot('river', 6, 0), icon: '飆', idle: '想再比一場隨時來。', look: { shirt: 0x9b59b6, top: 'jacket', inner: 0x141414, pants: 0x1a1a1c, skin: 0xf1c9a5, hair: 0xd9b24a, hairStyle: 'short', shoes: 'sneaker', shoe: 0xf1c40f, scale: 0.98 } },
];
const THUG = () => ({ shirt: 0x151515, top: U.pick(['tank', 'tee', 'jacket']), inner: 0x8e2a2a, pants: U.pick([0x222226, 0x2c3e50]), skin: U.pick([0xe0ac69, 0xc68642]), hair: 0x141414, hairStyle: U.pick(['buzz', 'short']), chain: Math.random() < 0.5, glasses: Math.random() < 0.4 ? 'sun' : null, shoes: U.pick(['sneaker', 'slipper']), build: U.rand(1, 1.15) });
const GUARD = () => ({ shirt: 0x5d6d7e, top: 'long', pants: 0x1a1a1c, skin: 0xe0ac69, hair: 0x141414, hat: 'pcap', hatColor: 0x2a2a2e, shoes: 'leather', build: 1.1 });
function enemy(c, x, z, o) {
  const n = E.spawnNPC(Object.assign({ type: 'gang', state: 'idle', x, z, mission: true, name: '小弟', hp: 110, look: THUG() }, o));
  c.ents.push(n); return n;
}
const alive = c => c.targets.filter(n => n.hp > 0).length;

/* 任務地點都在真實中壢的地標旁（W.anchors）；座標要等地圖建好才知道，所以用函式延後計算 */
const road = id => () => W.spotRoad(id);                       // 車道邊（開車停靠）
const curb = (id, dx, dz) => () => W.spot(id, dx, dz);        // 人行道／騎樓前
const nm = id => { const a = W.anchors[id]; return a ? (a.label || a.name) : id; };
const legTime = (a, b, sp, extra) => Math.round(U.dist(a.x, a.z, b.x, b.z) * 1.45 / sp + (extra || 15)); // 沿路距離約直線的 1.45 倍
/* 計程車載客：兩個步驟（接客、送達）。時間依真實路程計算 */
function fare(from, to) {
  return [
    { t: 'goto', at: road(from), r: 8, own: true, stop: true, text: () => '開計程車到【' + nm(from) + '】載客',
      enter(c) { const q = W.spot(from); c.pass = E.spawnNPC({ type: 'civ', state: 'idle', x: q.x, z: q.z, mission: true, name: '乘客' }); c.ents.push(c.pass); },
      exit(c) { if (c.pass && !c.pass.removed) E.removeNPC(c.pass); UI.sub('乘客：司機大哥，到' + nm(to) + '，麻煩快一點！', 3); } },
    { t: 'goto', at: road(to), r: 8, own: true, stop: true, time: () => legTime(W.spotRoad(from), W.spotRoad(to), 11, 25), text: () => '把乘客載到【' + nm(to) + '】',
      exit() { G.player.money += 150; UI.sub('乘客：謝謝，不用找了！（小費 +$150）', 3); Sfx.cash(); } },
  ];
}
/* 飆車路線：繞中壢市中心一圈，檢查點放在真實的大馬路路口（以車站北邊的市中心為圓心取 8 個方向，找最近的主要道路路口） */
let CPS = null;
function racePoints() {
  if (CPS) return CPS; CPS = [];
  const st = W.anchors.station || { x: 0, z: 0 }, J = W.junctions;
  for (let k = 0; k < 8; k++) {
    const a = -Math.PI / 2 + k * Math.PI / 4, tx = st.x + Math.cos(a) * 1000, tz = st.z + Math.sin(a) * 820 - 300;
    let best = null, bd = 1e18;
    for (const q of J) { if (q.maxc > 5 || q.deg < 3 || !q.e) continue; const d = (q.x - tx) ** 2 + (q.z - tz) ** 2; if (d < bd) { bd = d; best = q; } }
    if (best && !CPS.some(p => U.dist(p[0], p[1], best.x, best.z) < 200)) CPS.push([best.x, best.z]);
  }
  const r = W.spot('river'); CPS.push([r.x, r.z]); // 回到起點（老街溪邊）
  return CPS;
}
function raceSteps() {
  const out = [{ t: 'custom', text: '找一台車（機車、汽車都行），然後準備出發', update() { return !!G.player.veh; } }];
  for (let i = 0; i < 9; i++) {
    out.push({ t: 'goto', at: () => { const P = racePoints(), q = P[Math.min(i, P.length - 1)]; return { x: q[0], z: q[1] }; }, r: 14, veh: true, skip: () => i >= racePoints().length,
      time: () => { const P = racePoints(), q = P[i], o = i ? P[i - 1] : [G.player.x, G.player.z]; return legTime({ x: o[0], z: o[1] }, { x: q[0], z: q[1] }, i === 0 ? 15 : 17, i === 0 ? 12 : 4); },
      add: i > 0, text: () => '衝過檢查點 ' + (i + 1) + ' / ' + racePoints().length });
  }
  return out;
}

MS.defs = [
  { id: 'm3', giver: 'chen', name: '排班運將', reward: 1200, repeat: true,
    intro: ['肖年欸，會開車嗎？', '我腰閃到，今天沒辦法跑車。你幫我跑三趟，車資算你的。', '記得：客人上下車要把車停好，開太慢客人會生氣喔！'],
    steps: [
      { t: 'do', fn(c) { const q = W.spotRoad('station'); c.veh = E.spawnVehicle('taxi', q.x, q.z, q.yaw, { fuel: 1 }); c.veh.mission = true; c.vehs.push(c.veh); c.needVeh = true; } },
      { t: 'getin', text: '坐上老陳的計程車（按 F）' },
    ].concat(
      fare('hospital', 'sogo'),
      fare('temple', 'cycu'),
      fare('market', 'station')
    ) },
  { id: 'm1', giver: 'zhu', name: '雞排快遞', reward: 800, repeat: true,
    intro: ['少年欸！你來得正好啦！', '外送小弟今天請假，我這邊三份雞排訂單沒人送。', '機車借你騎，送慢了客人會給一星負評喔！快去快去！'],
    steps: [
      { t: 'do', fn(c) { const q = W.spot('market', -3, 6); c.veh = E.spawnVehicle('scooter', q.x, q.z, q.yaw, { color: 0xe91e63, fuel: 1, box: 0xff8fb1 }); c.veh.mission = true; c.vehs.push(c.veh); } },
      { t: 'getin', text: '騎上阿珠姨的粉紅外送機車（按 F）' },
      { t: 'goto', at: curb('police'), r: 8, time: () => legTime(W.spot('market'), W.spot('police'), 12, 20), text: () => '把雞排送到【' + nm('police') + '】門口（值班警察訂的）' },
      { t: 'goto', at: curb('hospital'), r: 8, time: () => legTime(W.spot('police'), W.spot('hospital'), 12, 10), add: true, text: () => '下一單：送到【' + nm('hospital') + '】門口' },
      { t: 'goto', at: curb('station'), r: 8, time: () => legTime(W.spot('hospital'), W.spot('station'), 12, 10), add: true, text: '最後一單：送到【中壢車站】前' },
    ] },
  { id: 'm2', giver: 'bao', name: '討債公司', reward: 1500,
    intro: ['你就是新來的？看起來還算有擋頭。', '有個叫阿猴的，欠我二十萬三個月沒還，整天躲在中正公園裡喝酒。', '去「提醒」他一下。對方有三個人，空手去會被打爆——夜市旁邊有根球棒，五金行也有賣。'],
    steps: [
      { t: 'goto', at: () => freeSpot(W.anchors.park), r: 22, text: () => '前往【' + nm('park') + '】找阿猴',
        enter(c) { const q = freeSpot(W.anchors.park); c.boss = enemy(c, q.x, q.z + 1.5, { name: '阿猴', hp: 170, yaw: Math.PI, noDrop: true }); c.targets = [c.boss, enemy(c, q.x - 3.5, q.z - 1, { weapon: 'bat' }), enemy(c, q.x + 3.5, q.z - 1.5, {})]; } },
      { t: 'kill', text: c => '教訓阿猴和他的小弟（剩 ' + alive(c) + ' 人）',
        enter(c) { UI.sub('阿猴：蛤？豹哥的人？兄弟們，給他死！', 3.5); for (const n of c.targets) if (n.hp > 0) { n.state = 'fight'; n.cd = U.rand(0.5, 1.2); } } },
      { t: 'pickup', text: '撿起阿猴掉出來的欠款',
        enter(c) { const q = { x: c.boss.x + 0.6, z: c.boss.z + 0.6 }; W.collide(q, 0.7); c.pk = E.spawnPickup('money', q.x, q.z, { amount: 0 }); c.pks.push(c.pk); } },
      { t: 'goto', at: () => giverPos('bao'), r: 3.5, text: '把錢帶回去給【阿豹檳榔】的豹哥' },
    ] },
  { id: 'm4', giver: 'yi', name: '借車一用', reward: 2500, need: 1, lockMsg: '我不跟菜鳥合作。先去幫別人跑個腿，證明你靠得住。',
    intro: ['噓——小聲一點。', 'SOGO 百貨旁邊停了一台紅色跑車，車主是個欠我修車錢不還的小開。', '把它「借」回來我的車廠。那邊保全很兇，警報一響條子馬上到。別把車撞爛了！'],
    steps: [
      { t: 'goto', at: road('sogo'), r: 26, text: '前往【中壢 SOGO 百貨】旁邊',
        enter(c) {
          const q = W.spotRoad('sogo'), s = W.spot('sogo');
          c.veh = E.spawnVehicle('sports', q.x, q.z, q.yaw, { color: 0xc0182a, fuel: 1 }); c.veh.mission = true; c.vehs.push(c.veh); c.needVeh = true;
          c.targets = [enemy(c, s.x + Math.sin(s.yaw) * 4, s.z + Math.cos(s.yaw) * 4, { name: '保全', weapon: 'bat', hp: 120, look: GUARD() }), enemy(c, s.x - Math.sin(s.yaw) * 5, s.z - Math.cos(s.yaw) * 5, { name: '保全', weapon: 'bat', hp: 120, look: GUARD() })];
        } },
      { t: 'getin', text: '偷走紅色跑車（小心保全）',
        enter(c) { UI.sub('保全：喂！那台車不是你的吧！', 3); for (const n of c.targets) if (n.hp > 0) n.state = 'fight'; },
        exit(c) { G.crime(6, c.veh.x, c.veh.z, { alarm: true }); UI.sub('警報器響了！警察馬上就到！', 3); } },
      { t: 'custom', text: '甩掉警察！跑出搜索圈、躲起來，或是去烤漆', update() { return G.player.wanted === 0; } },
      { t: 'goto', at: road('garage'), r: 11, own: true, stop: true, text: '把跑車開進【阿義修車廠】' },
    ],
    rewardFn(c) { return Math.round(1000 + 1500 * Math.max(0, c.veh.hp) / c.veh.spec.hp); } },
  { id: 'm5', giver: 'ma', name: '深夜飆仔', reward: 2000, repeat: true,
    intro: ['欸，聽說你最近在中壢很紅喔？', '敢不敢跟我的紀錄比一場？繞市區一圈，時間內跑完，兩千塊就是你的。', '騎什麼車隨便你。旁邊那排機車……咳，自己「借」一台啦。'],
    steps: raceSteps() },
  { id: 'm6', giver: 'bao', name: '鐵皮屋風雲', reward: 8000, req: ['m2', 'm4'], lockMsg: '大的還輪不到你。先把討債的事辦好，再去幫阿義跑一趟。',
    intro: ['幹得不錯，我果然沒看錯人。', '城外鐵皮倉庫那群「鱷魚幫」最近一直踩我的線，還砸了我兩個檳榔攤。', '這把傢伙你拿去。把他們全部清掉，中壢以後就是我們說了算。'],
    steps: [
      { t: 'do', fn() { const p = G.player; p.weapons.pistol = true; p.ammo.pistol += 72; G.setWeapon('pistol'); UI.sub('豹哥給了你一把手槍（72 發）', 3); } },
      { t: 'goto', at: curb('ware'), r: 18, text: '前往【鐵皮倉庫區】',
        enter(c) {
          const a = W.spot('ware'), fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), sx = fz, sz = -fx; // 沿路方向與往路外的方向
          const mk = (u, v, o) => { const q = { x: a.x + fx * u + sx * v, z: a.z + fz * u + sz * v }; const f = freeSpot(q, 12); return enemy(c, f.x, f.z, Object.assign({ name: '鱷魚幫', hp: 100 }, o)); };
          c.targets = [
            mk(-18, 8, { weapon: 'pistol' }), mk(-10, 14, { weapon: 'bat' }), mk(4, 10, { weapon: 'pistol' }), mk(12, 16, { weapon: 'bat' }),
            mk(20, 9, { weapon: 'pistol' }), mk(-24, 18, { weapon: 'bat' }), mk(28, 20, { weapon: 'pistol' }),
            mk(0, 24, { name: '鱷魚', weapon: 'smg', hp: 260 }),
          ];
        } },
      { t: 'kill', text: c => '清掉鱷魚幫（剩 ' + alive(c) + ' 人）',
        enter(c) { UI.sub('鱷魚幫：有人闖進來了！幹掉他！', 3); for (const n of c.targets) if (n.hp > 0) { n.state = 'fight'; n.cd = U.rand(0.6, 1.6); } } },
      { t: 'goto', at: () => giverPos('bao'), r: 3.5, text: '回去找【阿豹檳榔】的豹哥領賞' },
    ],
    after(first) { if (first) setTimeout(() => UI.banner('中壢之夜', '主線完成！整座城市任你闖蕩', '#ffe14d', 6), 5000); } },
];

/* 附近沒有被建築擋住、可以站人的位置 */
function freeSpot(a, rMax) {
  if (!a) return { x: 0, z: 0 };
  if (!W.hitsSolid(a.x, a.z, 0.8)) return { x: a.x, z: a.z };
  for (let r = 2; r < (rMax || 40); r += 2) for (let k = 0; k < 12; k++) { const x = a.x + Math.cos(k / 12 * TAU) * r, z = a.z + Math.sin(k / 12 * TAU) * r; if (!W.hitsSolid(x, z, 0.8)) return { x, z }; }
  return { x: a.cx !== undefined ? a.cx : a.x, z: a.cz !== undefined ? a.cz : a.z };
}
const giverPos = id => { const g = GIVERS.find(q => q.id === id); return { x: g.x, z: g.z }; };
MS.freeSpot = freeSpot;
function avail(m) {
  return (!MS.done[m.id] || m.repeat) && (!m.req || m.req.every(r => MS.done[r])) && (!m.need || Object.keys(MS.done).length >= m.need);
}
MS.avail = avail;
MS.init = function () {
  for (const g of GIVERS) {
    const q = g.at(); g.x = q.x; g.z = q.z; g.yaw = (q.yaw || 0) + Math.PI / 2;
    g.npc = E.spawnNPC({ type: 'giver', state: 'idle', name: g.name, x: g.x, z: g.z, yaw: g.yaw, look: g.look, hp: 9999, mission: true, keep: true });
    MS.givers.push(g);
  }
};
MS.hasJob = function (g) { return !MS.active && MS.defs.some(m => m.giver === g.id && avail(m)); };
MS.talk = function (g) {
  if (MS.active) {
    UI.dialog({ name: g.name, lines: [MS.active.giver === g.id ? '事情辦完了沒？快去啦！' : '你手上不是還有事？先辦完再來找我。'] });
    return;
  }
  const list = MS.defs.filter(m => m.giver === g.id && avail(m));
  const def = list.find(m => !MS.done[m.id]) || list[0];
  if (!def) {
    const locked = MS.defs.find(m => m.giver === g.id && !MS.done[m.id]);
    UI.dialog({ name: g.name, lines: [locked ? (locked.lockMsg || '你還太嫩了，先去闖出點名堂再來。') : g.idle] });
    return;
  }
  UI.dialog({
    name: g.name, lines: def.intro.concat(['（任務：' + def.name + '　報酬 $' + def.reward + '）']),
    choices: [{ text: '接下任務', fn: () => MS.start(def) }, { text: '下次再說' }],
  });
};

function setTarget(x, z, r, color) { clearTarget(); MS.marker = FX.marker(x, z, color || 0xffe14d, r); MS.target = { x, z }; }
function clearTarget() { if (MS.marker) { FX.unmark(MS.marker); MS.marker = null; } MS.target = null; }
function next() {
  const def = MS.active, c = MS.ctx;
  const prev = def.steps[MS.idx]; if (prev && prev.exit) prev.exit(c);
  clearTarget();
  MS.idx++;
  if (MS.idx >= def.steps.length) return pass();
  const s = def.steps[MS.idx];
  if (s.skip && s.skip(c)) return next();
  if (s.at) { const q = s.at(c); s.x = q.x; s.z = q.z; }
  const tm = typeof s.time === 'function' ? s.time(c) : s.time;
  if (tm) MS.timer = (s.add ? Math.max(0, MS.timer) : 0) + tm; else if (!s.keep) MS.timer = -1;
  if (s.enter) s.enter(c);
  if (s.t === 'do') { s.fn(c); return next(); }
  if (s.t === 'goto') setTarget(s.x, s.z, s.r);
  else if (s.t === 'getin' && c.veh) setTarget(c.veh.x, c.veh.z, 2.5, 0x5ab0ff);
  else if (s.t === 'pickup' && c.pk) setTarget(c.pk.x, c.pk.z, 1.5, 0x4dff88);
}
MS.start = function (def) {
  if (MS.active) return;
  MS.active = def; MS.ctx = { ents: [], vehs: [], pks: [], targets: [] }; MS.idx = -1; MS.timer = -1;
  UI.banner(def.name, '任務開始', '#ffe14d', 3); Sfx.pickup();
  next();
};
function cleanup() {
  const c = MS.ctx, p = G.player; clearTarget();
  for (const n of c.ents) {
    if (n.removed) continue;
    n.mission = false;
    if (n.hp <= 0) continue;
    if (n.type === 'gang') { n.temp = true; n.state = 'flee'; n.fleeT = 12; n.fx = p.x; n.fz = p.z; }
    else E.removeNPC(n);
  }
  for (const v of c.vehs) if (!v.removed) { v.mission = false; v.cleanup = true; }
  for (const pk of c.pks) if (!pk.removed) E.removePickup(pk);
  MS.timer = -1;
}
MS.fail = function (reason, silent) {
  if (!MS.active) return;
  cleanup(); MS.active = null; MS.ctx = null;
  if (silent) UI.sub('任務失敗：' + reason, 4); else { UI.banner('任務失敗', reason + '（回去找委託人可以重來）', '#ff4d4d', 4); Sfx.fail(); }
  UI.objective(''); UI.timer(-1);
};
function pass() {
  const def = MS.active, c = MS.ctx, reward = def.rewardFn ? def.rewardFn(c) : def.reward, first = !MS.done[def.id];
  G.player.money += reward; MS.done[def.id] = (MS.done[def.id] || 0) + 1;
  cleanup(); MS.active = null; MS.ctx = null;
  UI.banner('任務完成', def.name + '　+$' + reward, '#4dff88', 4.5); Sfx.win();
  UI.objective(''); UI.timer(-1);
  if (G.save) G.save();
  if (def.after) def.after(first);
}
MS.update = function (dt) {
  for (const g of MS.givers) { // 有工作的人腳下亮黃圈
    const has = MS.hasJob(g);
    if (has && !g.marker) g.marker = FX.marker(g.x, g.z, 0xffe14d, 1.0, true);
    else if (!has && g.marker) { FX.unmark(g.marker); g.marker = null; }
  }
  updateEvents(dt);
  const def = MS.active;
  if (!def) return;
  const c = MS.ctx, s = def.steps[MS.idx], p = G.player;
  if (MS.timer >= 0) { MS.timer -= dt; if (MS.timer <= 0) { MS.fail('時間到了！'); return; } }
  UI.timer(MS.timer);
  if (c.needVeh && c.veh && c.veh.dead) { MS.fail('車子毀了！'); return; }
  let text = typeof s.text === 'function' ? s.text(c) : s.text;
  let done = false;
  switch (s.t) {
    case 'goto':
      if (s.own && p.veh !== c.veh) text = '回到任務車輛上（地圖上的藍點）';
      else if (U.dist(p.x, p.z, s.x, s.z) < s.r && (!s.veh || p.veh) && (!s.stop || !p.veh || Math.abs(p.veh.speed) < 3)) done = true;
      else if (s.veh && !p.veh) text = '你需要一台車！';
      break;
    case 'getin':
      done = p.veh === c.veh;
      if (MS.marker && c.veh) { MS.marker.position.set(c.veh.x, 0, c.veh.z); MS.target = { x: c.veh.x, z: c.veh.z }; }
      break;
    case 'kill': done = c.targets.every(n => n.hp <= 0); break;
    case 'pickup': done = !!c.pk.taken; break;
    case 'custom': done = s.update(c, dt) === true; break;
  }
  UI.objective(text);
  if (done) { Sfx.pickup(); next(); }
};
/* 小地圖光點 */
MS.blips = function () {
  const out = [];
  if (MS.active) {
    const c = MS.ctx;
    if (MS.target) out.push({ x: MS.target.x, z: MS.target.z, color: '#ffe14d', r: 6, edge: true, pulse: true });
    if (c.veh && !c.veh.removed && G.player.veh !== c.veh) out.push({ x: c.veh.x, z: c.veh.z, color: '#5ab0ff', r: 5, edge: true });
    for (const n of c.targets) if (n.hp > 0 && !n.removed) out.push({ x: n.x, z: n.z, color: '#ff4d4d', r: 4, edge: false });
  }
  if (MS.ev && !MS.ev.thief.removed) out.push({ x: MS.ev.thief.x, z: MS.ev.thief.z, color: '#ff4d4d', r: 5, edge: true, pulse: true });
  return out;
};

/* ---------- 街頭隨機事件：有人被搶，要不要見義勇為由你決定 ---------- */
function endEvent() {
  const ev = MS.ev; MS.ev = null; if (!ev) return;
  const th = ev.thief;
  if (!th.removed) { th.mission = false; th.temp = true; }
}
function updateEvents(dt) {
  const p = G.player;
  if (MS.ev) {
    const ev = MS.ev, th = ev.thief, vi = ev.victim; ev.t += dt;
    if (th.removed) { endEvent(); return; }
    if (th.hp < 45) {
      const r = U.randi(200, 500);
      UI.banner('見義勇為', '搶匪被你制伏了　+$' + r, '#4dff88', 3.5);
      UI.sub((vi.removed ? '路人' : vi.name) + '：謝謝你！這點心意請你收下！', 4);
      p.money += r; Sfx.win();
      if (th.hp > 0) { th.state = 'hands'; th.handT = 4; }
      endEvent(); return;
    }
    if (ev.t > 45 || U.dist(th.x, th.z, p.x, p.z) > 150) { UI.sub('搶匪跑掉了……', 2.5); endEvent(); }
    return;
  }
  if (MS.active || p.dead || p.wanted > 0 || G.busy) return;
  MS.evT -= dt; if (MS.evT > 0) return;
  MS.evT = U.rand(90, 170);
  const cands = G.npcs.filter(n => {
    if (n.type !== 'civ' || n.temp || n.mission || n.hp <= 0 || n.state !== 'walk') return false;
    const d = U.dist(n.x, n.z, p.x, p.z); return d > 16 && d < 45;
  });
  if (!cands.length) { MS.evT = 15; return; }
  const vi = U.pick(cands);
  const th = E.spawnNPC({ type: 'gang', name: '搶匪', x: vi.x + 0.9, z: vi.z + 0.9, state: 'flee', fleeT: 45, fx: vi.x, fz: vi.z, fast: 6.3, mission: true, look: { shirt: 0x222226, top: 'long', pants: 0x33363b, skin: 0xe0ac69, hair: 0x141414, hat: 'cap', hatColor: 0x111111, mask: true, shoes: 'sneaker', shoe: 0x222222 } });
  W.collide(th, 0.35);
  vi.pause = 9;
  UI.sub(vi.name + '：搶劫啊！！誰來幫我抓住他！（地圖上的紅點）', 5);
  MS.ev = { thief: th, victim: vi, t: 0 };
}
MS.triggerEvent = function () { MS.evT = 0; };
})();
