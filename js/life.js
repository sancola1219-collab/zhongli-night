'use strict';
/* 日常生活：日期與時間、飽足／精神／清潔、睡覺（旅館、租屋、網咖、報紙打地鋪）、洗澡、洗衣、打工、彩券、拜拜、公車、雨傘 */
(function () {
const L = G.life = {};
const P = () => G.player;
const WD = '日一二三四五六';

/* ---------- 日期與時間 ---------- */
G.day = 0; // 從開始玩那天算起的第幾天
L.today0 = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
G.date0 = L.today0();
L.date = (day) => new Date(G.date0 + (day === undefined ? G.day : day) * 86400000);
L.dateStr = (day) => { const d = L.date(day); return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日（' + WD[d.getUTCDay()] + '）'; };
L.tod = (h) => { h = h === undefined ? G.clock : h; return h < 5 ? '深夜' : h < 8 ? '清晨' : h < 11 ? '早上' : h < 13 ? '中午' : h < 17 ? '下午' : h < 19 ? '傍晚' : h < 23 ? '晚上' : '深夜'; };
L.hhmm = (h) => { h = h === undefined ? G.clock : h; const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };
L.weekend = () => { const w = L.date().getUTCDay(); return w === 0 || w === 6; };
/* 時間往前走 h 小時（跨過午夜就換日） */
L.advance = function (h) {
  G.clock += h;
  while (G.clock >= 24) { G.clock -= 24; G.day++; L.newDay(); }
};
L.newDay = function () {
  const p = P();
  if (p.rentUntil !== undefined && p.rentUntil >= 0 && G.day === p.rentUntil) UI.sub('房東：租約到今天喔，要續租記得來找我。', 4);
};
L.hoursUntil = (target) => { let d = target - G.clock; if (d <= 0.25) d += 24; return d; };

/* ---------- 身體需求 ---------- */
L.init = function () {
  const p = P();
  if (p.food === undefined) p.food = 75;
  if (p.energy === undefined) p.energy = 80;
  if (p.clean === undefined) p.clean = 85;
  p.items = p.items || { paper: 0, umb: false };
  if (p.rentUntil === undefined) p.rentUntil = -1;
};
L.consume = function (o) {
  const p = P();
  if (o.hp) p.hp = Math.min(100, p.hp + o.hp);
  if (o.food) p.food = Math.min(100, p.food + o.food);
  if (o.energy) p.energy = Math.min(100, Math.max(0, p.energy + o.energy));
  if (o.clean) p.clean = Math.min(100, Math.max(0, p.clean + o.clean));
  Sfx.pickup();
};
const warnT = {};
const warn = (k, text, sec) => { if (G.t - (warnT[k] || -999) < sec) return; warnT[k] = G.t; UI.sub(text, 4); };
L.update = function (dt) {
  if (G.amen) G.amen.update(dt); L.burnTick(dt);
  L.prayTick(dt);
  const p = P(); if (p.dead || p.skip) return;
  const gh = dt / 30, run = !p.veh && p.speed > 5;                                   // 遊戲時間（小時）
  p.food = Math.max(0, p.food - gh * (4.5 + (run ? 3 : 0)));
  p.energy = Math.max(0, p.energy - gh * (4 + (run ? 2.5 : 0)) * (p.wet > 0.5 ? 1.3 : 1));
  p.clean = Math.max(0, p.clean - gh * (2 + (run ? 2.5 : 0) + (p.atkT > 0 ? 6 : 0)));
  // 下雨：有傘就撐傘，沒傘就淋濕
  const outside = !p.veh && !p.room;
  p.umbOn = G.rain > 0.25 && outside && p.items.umb && WEAPONS[p.cur].melee && !(p.atkT > 0) && p.speed < 6;
  if (G.rain > 0.25 && outside && !p.umbOn) { p.wet = Math.min(1, (p.wet || 0) + dt * 0.03); p.clean = Math.max(0, p.clean - gh * 3); if (p.wet > 0.6 && !p.items.umb) warn('wet', '全身都淋濕了……便利商店有賣雨傘。', 120); }
  else p.wet = Math.max(0, (p.wet || 0) - dt * 0.01);
  if (p.food <= 0) { p.hp = Math.max(Math.min(p.hp, 6), p.hp - dt * 0.6); warn('starve', '餓到頭暈眼花，再不吃東西會倒下！', 40); }
  else if (p.food < 25) warn('food', '肚子好餓……去夜市、小吃店或便利商店吃點東西吧。', 90);
  if (p.energy < 20 && p.energy > 0) warn('sleep', '好睏……按 [Z] 就能直接躺在地上睡（鋪報紙比較乾淨），或去旅館、網咖睡。', 90);
  if (p.clean < 25) { const t = G.amen && G.amen.nearest('toilet', p.x, p.z); warn('clean', '身上有味道了，路人會躲你。公園廁所、路邊水龍頭可以沖洗' + (t ? '（最近的公廁約 ' + Math.round(t.d / 10) * 10 + ' 公尺）' : '') + '，旅館、租屋處有熱水澡。', 150); }
  if (p.energy <= 0 && !G.busy) { if (p.veh) G.exitVehicle(true); L.sleep('passout', 5, true); }
  if (G.waypoint && U.dist(p.x, p.z, G.waypoint.x, G.waypoint.z) < 7) { UI.sub(G.waypoint.msg || '到了：' + G.waypoint.name, G.waypoint.msg ? 6 : 2.5); G.waypoint = null; } // msg：國道入口（hwmap.js）
  if (L.paper && U.dist(p.x, p.z, L.paper.position.x, L.paper.position.z) > 60) L.paper.visible = false; // 地上的報紙被清掉了
};

/* ---------- 時間快轉（睡覺、打工、洗澡）：畫面變黑、時間往前、再亮回來 ---------- */
L.skip = function (o) { const p = P(), lay = o.kind === 'street' || o.kind === 'passout'; p.skip = Object.assign({ t: 0, applied: false, pre: lay ? (o.kind === 'passout' ? 1.6 : 2.4) : 0, post: lay ? 2.4 : 0 }, o); UI.closeAll(); G.busy = true; if (!p.skip.pre) UI.fade(1, 1.4); }; // 在地上睡：先慢慢蹲下、坐下、躺好才變暗，醒來再慢慢起來
L.tick = function (dt) { // main.js 每格呼叫；回傳 true 表示玩家正在快轉中
  const p = P(), s = p.skip; if (!s) return false;
  s.t += dt; G.busy = true;
  const te = s.t - (s.pre || 0); if (s.pre && !s.dark && s.t >= s.pre - 0.5) { s.dark = true; UI.fade(1, 1.4); } // 快躺好時才開始變暗
  if (!s.applied && te >= 1.0) {
    s.applied = true;
    const before = L.dateStr() + ' ' + L.hhmm();
    L.advance(s.hours);
    if (s.apply) s.apply();
    p.hp = Math.min(100, p.hp); p.food = Math.max(0, Math.min(100, p.food)); p.energy = Math.max(0, Math.min(100, p.energy)); p.clean = Math.max(0, Math.min(100, p.clean));
    UI.banner(s.title || '時間過去了', L.dateStr() + ' ' + L.tod() + ' ' + L.hhmm() + (s.note ? '　' + s.note : ''), '#ffe14d', 3.2);
    if (s.msg) UI.sub(s.msg, 5);
    G.lastSkip = { from: before, to: L.dateStr() + ' ' + L.hhmm(), kind: s.kind };
    if (G.save) G.save();
  }
  if (s.applied && te >= 1.7 && !s.faded) { s.faded = true; UI.fade(0, 1.0); }
  if (te >= 2.8 + (s.post || 0)) { p.skip = null; G.busy = false; if (L.paper && s.kind !== 'street') {} }
  return true;
};
const canRest = (kind) => {
  const p = P();
  if (p.wanted > 0) return '警察在找你，現在怎麼睡得著。';
  if (p.veh) return '先下車。';
  if (kind !== 'nap' && p.energy > 88) return '你現在一點都不睏。';
  return null;
};
/* 睡覺：kind = hotel 旅館／home 租屋處／netcafe 網咖包夜／street 路邊（floor=true 是直接躺地板，沒鋪報紙）／passout 累到昏倒 */
L.sleep = function (kind, hours, forced, floor) {
  const p = P();
  const why = forced ? null : canRest(kind); if (why) { UI.sub(why, 2.5); return false; }
  const rate = floor ? 9 : ({ hotel: 14, home: 14, netcafe: 9, street: 10, passout: 9 }[kind] || 10);
  const msg = [];
  L.skip({ hours, kind, title: kind === 'passout' ? '你累到昏倒了' : '一覺醒來', apply: () => {
    p.energy += hours * rate; p.food -= hours * 2; p.hp += hours * 6;
    if (kind === 'hotel' || kind === 'home') { p.clean = 100; p.wet = 0; msg.push('洗了個熱水澡，精神飽滿。'); }
    if (kind === 'netcafe') { p.clean -= 10; msg.push('在網咖的椅子上睡得腰痠背痛。'); }
    if (kind === 'street' || kind === 'passout') {
      p.clean -= floor ? 20 : 12;
      if (Math.random() < (kind === 'passout' ? 0.55 : 0.3) && p.money > 0) { const lost = Math.ceil(p.money * U.rand(0.25, 0.6)); p.money -= lost; msg.push('醒來發現口袋被摸走了 $' + lost + '！（存在 ATM 的錢不會被偷）'); }
      else if (Math.random() < 0.2) msg.push('巡邏員警把你搖醒：「先生，這裡不能睡覺喔。」');
      else msg.push(kind === 'passout' ? '你在路邊昏睡了好幾個小時。' : floor ? U.pick(['直接躺在地上睡了一覺，醒來全身痠痛，衣服也髒了。', '地板硬邦邦的，翻來覆去還是睡著了。身上沾了不少灰。']) : '在報紙上睡了一覺，有點腰痠。');
    }
  }, msg: '' });
  p.skip.note = '';
  Object.defineProperty(p.skip, 'msg', { get: () => msg.join(' ') });
  if (kind === 'street' || kind === 'passout') L.showPaper(kind === 'street' && !floor);
  return true;
};
/* 打工：時間快轉 hours 小時，拿到工資，但會累、會餓、會流汗 */
L.work = function (job) {
  const p = P();
  if (p.wanted > 0) { UI.sub('老闆：你被通緝了吧？我這裡不能用你。', 3); return false; }
  if (p.energy < job.hours * 7 + 5) { UI.sub('你太累了，先去睡一覺再來上班。', 3); return false; }
  if (p.food < 10) { UI.sub('餓著肚子沒辦法工作，先去吃點東西。', 3); return false; }
  L.skip({ hours: job.hours, kind: 'work', title: job.name + '下班了', note: '+$' + job.pay, apply: () => {
    p.money += job.pay; p.energy -= job.hours * 7; p.food -= job.hours * 4; p.clean -= job.hours * 3;
  }, msg: U.pick(job.msgs || ['今天辛苦了。']) });
  return true;
};
L.shower = function (price, place) {
  const p = P();
  L.skip({ hours: 0.5, kind: 'shower', title: '洗好澡了', apply: () => { p.clean = 100; p.wet = 0; p.energy = Math.min(100, p.energy + 5); }, msg: place ? '在' + place + '洗了個熱水澡。' : '洗了個熱水澡。' });
};
/* ---------- 拜拜：站到神桌前，拿香拜三拜，把香插進香爐 ---------- */
const PRAY_DUR = 7.4;
L.pray = function () {
  const p = P(), rm = p.room && p.room.type === 'temple' ? p.room : null, pr = rm && rm.pray;
  if (pr) { p.x = pr.x; p.z = pr.z; p.yaw = pr.yaw; if (G.cam) G.cam.yaw = pr.yaw; }
  p.pray = { t: 0, pr, step: 0, placed: false }; G.busy = true;
  UI.sub('跟廟公買了一份香，在燭火上點著，雙手拿好……', 2.4);
};
const PRAY_LINES = [[0.9, '一拜：感謝神明保佑。'], [2.1, '二拜：祈求平安順利。'], [3.3, '三拜：許下心願。'], [4.6, '走上前，把香插進香爐。'], [5.9, '雙手合十，再拜一下。']];
L.prayTick = function (dt) {
  const p = P(), q = p.pray; if (!q) return;
  q.t += dt; G.busy = true; p.speed = 0;
  while (q.step < PRAY_LINES.length && q.t >= PRAY_LINES[q.step][0]) UI.sub(PRAY_LINES[q.step++][1], 1.6);
  if (!q.placed && q.t >= 5.15) { q.placed = true; if (q.pr) L.placeIncense(q.pr); }
  if (q.t >= PRAY_DUR) { p.pray = null; G.busy = false; p.luckDay = G.day; p.energy = Math.min(100, p.energy + 3); UI.sub('誠心拜完了。今天運氣會比較好（刮刮樂比較容易中）。', 4); }
};
L.prayT = () => { const q = P().pray; return q ? q.t : 0; };
/* 香爐裡插著的香（點著的紅點、慢慢冒煙），三分鐘後燒完 */
let incenseGeo = null, incenseMat = null, tipMat = null;
L.burning = [];
L.placeIncense = function (pr) {
  if (!incenseGeo) { incenseGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.3, 5); incenseMat = new THREE.MeshLambertMaterial({ color: 0x8a3a1a }); tipMat = new THREE.MeshBasicMaterial({ color: 0xff5a1e }); }
  const g = new THREE.Group(); g.position.set(pr.bx, pr.by, pr.bz);
  for (let k = 0; k < 3; k++) { const st = new THREE.Mesh(incenseGeo, incenseMat), tip = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), tipMat); const ox = (k - 1) * 0.03; st.position.set(ox, 0.15, (k % 2) * 0.02); st.rotation.z = (k - 1) * 0.05; tip.position.set(ox + (k - 1) * 0.007, 0.3, (k % 2) * 0.02); g.add(st); g.add(tip); }
  G.scene.add(g); L.burning.push({ g, t: 180 });
};
L.burnTick = function (dt) { for (let i = L.burning.length - 1; i >= 0; i--) { const b = L.burning[i]; b.t -= dt; if (b.t <= 0) { G.scene.remove(b.g); L.burning.splice(i, 1); } } };
/* 地上的報紙（打地鋪用） */
L.showPaper = function (on) {
  const p = P();
  if (!L.paper) {
    const b = new Batch();
    for (let k = 0; k < 5; k++) b.box(U.rand(-0.35, 0.35), 0.008 + k * 0.002, -0.6 + k * 0.32, 0.62, 0.004, 0.44, { color: U.pick([0xe9e5da, 0xdedad0, 0xf0ece2]), ry: U.rand(-0.3, 0.3) });
    L.paper = b.mesh(G.mat.vc); G.scene.add(L.paper);
  }
  L.paper.visible = !!on; L.paper.position.set(p.x, p.y + 0.01, p.z); L.paper.rotation.y = p.yaw;
};
/* [Z] 睡覺：在租屋處就睡床；其他地方直接躺地板睡（有報紙就鋪著，比較不會弄髒） */
L.trySleep = function () {
  const p = P();
  if (p.room && p.room.mine && p.rentUntil > G.day) return L.sleep('home', Math.min(9, L.hoursUntil(8)));
  if (p.room && p.room.type === 'hotel') { UI.sub('到櫃台登記入住才能睡喔。', 2.5); return false; }
  if (p.room && p.room.type === 'home') { UI.sub('屋主：喂！這是我家耶，要睡回你自己家睡啦。', 3); return false; }
  if (p.room && p.room.type !== 'lobby') { UI.sub('店員：先生，店裡不能睡覺啦！要睡去外面睡。', 3); return false; }
  const why = canRest('street'); if (why) { UI.sub(why, 2.5); return false; }
  const h = Math.min(8, Math.max(3, L.hoursUntil(7)));
  if (p.items.paper) { p.items.paper--; return L.sleep('street', h); }
  return L.sleep('street', h, false, true);
};

/* ---------- 選單 ---------- */
const lucky = () => P().luckDay === G.day;
const scratch = (price, table) => () => {
  const p = P(), r = Math.random() * (lucky() ? 0.8 : 1); let won = 0, acc = 0;
  for (const t of table) { acc += t[0]; if (r < acc) { won = t[1]; break; } }
  if (won) { p.money += won; Sfx.win(); UI.sub(won >= price * 10 ? '刮中大獎 $' + won + '！！老闆娘尖叫了！' : '刮中了 $' + won + '！', 3.5); }
  else { Sfx.click(); UI.sub(U.pick(['銘謝惠顧。', '差一個號碼……', '槓龜了。', '再來一張？']), 2.5); }
};
const FORTUNE = [
  ['上上籤', '時來運轉，貴人在旁。做事順利，財運亨通。'], ['上籤', '雲開見月，守得雲開。凡事耐心，終有好消息。'], ['中籤', '平平順順，不宜冒進。小心開車，多做好事。'],
  ['中籤', '有得有失，量力而為。錢財守住，不要借人。'], ['下籤', '時運未到，宜靜不宜動。最近少惹事，遠離是非。'], ['上籤', '春風得意，喜事臨門。出門在外，自有人相助。'],
];
/* 醫院旁邊的黑市（blackmkt.js 把店面改裝成「老K 地下槍店」）：分類 → 每一把槍（沒有就買槍、有了就買子彈） */
const GUN_DESC = { pistol: '標準 9mm，準、便宜', mpistol: '可以全自動連發，近距離掃射', revolver: '六發轉輪，一槍很痛', hpistol: '.50 大口徑，後座力超大', smg: '射速快、好控制', micro: '射速最快，但比較不準', pdw: '有滅音管，開槍不容易被聽到',
  shotgun: '泵動式，近距離一槍倒', dbarrel: '雙管連發兩槍，最猛的霰彈槍', ashotgun: '半自動 8 發彈匣，連續轟', rifle: '全自動、射程遠、30 發彈匣', sniper: '狙擊鏡放大，一槍 140', lmg: '100 發彈鏈，壓制火力', rpg: '火箭彈會飛、爆炸、炸翻車子', gl: '六發榴彈，拋物線、範圍爆炸' };
function blackMenu(s) {
  const p = P(), A = G.arms, title = (s && s.name) || '老K 地下槍店';
  const done = () => { if (G.save) G.save(); };
  const buy = id => { const w = WEAPONS[id]; p.weapons[id] = true; p.ammo[id] = (p.ammo[id] | 0) + w.apack; if (A) { delete A.mag[id]; A.equip(id); } else G.setWeapon(id); Sfx.pickup(); UI.sub('買了' + w.name + '（附 ' + w.apack + ' 發' + w.ammo + '）。老K：「拿去，別說是我這裡出的。」', 3); done(); };
  const ammo = (id, quiet) => { const w = WEAPONS[id]; p.ammo[id] = (p.ammo[id] | 0) + w.apack; if (!quiet) { Sfx.pickup(); UI.sub(w.name + ' +' + w.apack + ' 發（' + w.ammo + '）', 1.8); done(); } };
  const item = id => { const w = WEAPONS[id]; if (p.weapons[id] && G.infAmmo) return { label: w.name + '（已經有了・子彈無限）', ok: () => false, why: '子彈無限，不用買子彈。' }; return p.weapons[id] ? { label: w.name + '　子彈 ×' + w.apack + '（' + w.ammo + '，身上 ' + (p.ammo[id] | 0) + ' 發）', price: w.aprice, fn: () => ammo(id) } : { label: w.name + '（' + GUN_DESC[id] + '；附 ' + w.apack + ' 發）', price: w.price, fn: () => buy(id) }; };
  const back = { label: '← 回上一頁', fn: () => UI.menu(blackMenu(s)) };
  const cat = (name, ids, note) => ({ label: name + '（' + ids.map(i => WEAPONS[i].name).join('、') + '）', fn: () => UI.menu({ title: title + '・' + name, note, items: () => ids.map(item).concat([back]) }) });
  const owned = () => WORDER.filter(w => p.weapons[w] && !WEAPONS[w].melee), all = () => owned().reduce((a, w) => a + WEAPONS[w].aprice, 0);
  return { title, note: '老K：不問來源、不問用途。現金交易，看完不要到處亂講。', items: () => [
    cat('手槍', ['pistol', 'mpistol', 'revolver', 'hpistol'], '老K：小傢伙好藏，出門帶一把比較安心。'),
    cat('衝鋒槍', ['smg', 'micro', 'pdw'], '老K：巷子裡近距離，這種最好用。滅音的那把比較貴，但開槍沒什麼人聽得到。'),
    cat('霰彈槍', ['shotgun', 'dbarrel', 'ashotgun'], '老K：近距離一槍解決，遠了就不準。'),
    cat('步槍、狙擊槍', ['rifle', 'sniper'], '老K：狙擊槍按右鍵用瞄準鏡，Q 換槍、R 換彈匣。'),
    cat('機槍、重武器', ['lmg', 'rpg', 'gl'], '老K：這些是戰爭用的東西……炸了東西條子一定來，自己看著辦。'),
    { label: '把身上每一把槍都補一盒子彈', price: G.infAmmo ? 0 : all(), ok: () => !G.infAmmo && owned().length > 0, why: () => G.infAmmo ? '子彈無限，不用補。' : '你身上一把槍都沒有。', fn: () => { for (const w of owned()) ammo(w, true); Sfx.pickup(); UI.sub('每把槍都補了一盒子彈。', 2); done(); } },
    { label: '防彈衣', price: 2500, ok: () => p.armor < 100, why: '你身上的防彈衣還是新的。', fn: () => { p.armor = 100; Sfx.pickup(); done(); } },
    { label: '問老K：最近有什麼門路？', fn: () => UI.sub('老K：' + U.pick(['聽說' + ((G.world.anchors.camp && G.world.anchors.camp.name) || '營區') + '裡停了一台戰車，鑰匙就插在上面……我什麼都沒說喔。', '火箭筒打車子，一發就翻。別在我店門口試。', '狙擊槍按右鍵用瞄準鏡，放大很多倍，遠的也打得到。', '條子追你的時候，換衣服、烤漆都比躲起來有用。']), 5) },
  ] };
}
L.menus = {
  black: blackMenu,
  hotel: (s) => ({ title: (s && s.name) || '旅館', note: '櫃台：休息還是住宿？熱水澡二十四小時都有。', items: [
    { label: '休息 3 小時（含洗澡）', price: 350, close: true, ok: () => P().wanted === 0, why: '櫃台：你是不是被通緝了？我們不敢讓你住。', fn: () => { if (!L.sleep('hotel', 3)) P().money += 350; } },
    { label: '住宿到早上 8 點（含洗澡、自動存檔）', price: 900, close: true, ok: () => P().wanted === 0, why: '櫃台：你是不是被通緝了？我們不敢讓你住。', fn: () => { if (!L.sleep('hotel', Math.max(3, L.hoursUntil(8)))) P().money += 900; } },
    { label: '只洗個澡', price: 150, close: true, fn: () => L.shower(150, '旅館') },
  ] }),
  home: (s) => {
    const p = P(), rented = p.rentUntil > G.day;
    if (!rented) return { title: '出租套房', note: '房東：一間小套房，有床有浴室。一次租七天。' + (p.rentUntil >= 0 ? '（你之前的租約已經到期了）' : ''), items: [
      { label: '租下來（7 天）', price: 2500, close: true, fn: () => { p.rentUntil = G.day + 7; UI.sub('租到了！到 ' + L.dateStr(p.rentUntil) + ' 為止，這裡就是你家。可以睡覺、洗澡、存檔。', 5); if (G.save) G.save(); } },
    ] };
    return { title: '你的租屋處', note: '租約到 ' + L.dateStr(p.rentUntil) + '。在家裡也可以直接按 [Z] 睡覺。', items: [
      { label: '睡到早上 8 點', close: true, fn: () => L.sleep('home', Math.max(2, L.hoursUntil(8))) },
      { label: '小睡 2 小時', close: true, fn: () => L.sleep('home', 2) },
      { label: '洗澡', close: true, fn: () => L.shower(0, '家裡') },
      { label: '續租 7 天', price: 2500, fn: () => { p.rentUntil += 7; UI.sub('續租到 ' + L.dateStr(p.rentUntil) + '。', 3); } },
      { label: '存檔', fn: () => { if (G.save) G.save(); UI.sub('已存檔。', 1.5); } },
    ] };
  },
  lottery: (s) => ({ title: (s && s.name) || '彩券行', note: () => '老闆娘：今天手氣怎麼樣？' + (lucky() ? '（今天有拜拜，運氣比較好）' : ''), items: [
    { label: '刮刮樂（小）', price: 100, fn: scratch(100, [[0.22, 100], [0.1, 200], [0.04, 500], [0.012, 2000], [0.002, 20000]]) },
    { label: '刮刮樂（大）', price: 500, fn: scratch(500, [[0.2, 500], [0.08, 1000], [0.03, 3000], [0.008, 10000], [0.0015, 200000]]) },
  ] }),
  temple: (s) => ({ title: (s && s.name && s.name.replace(/　上香$/, '')) || '廟', note: () => '廟公：心誠則靈。一份香三炷，三十元。' + (lucky() ? '（今天已經拜過了，再拜也可以）' : ''), items: [
    { label: '買香、上香拜拜（三炷香）', price: 30, close: true, ok: () => !P().veh && P().wanted === 0, why: () => P().wanted ? '廟公：你身上殺氣好重，先去自首吧。' : '先下車。', fn: () => L.pray() },
    { label: '點光明燈（保佑平安，今天運氣變好、體力回滿）', price: 600, fn: () => { const p = P(); p.luckDay = G.day; p.hp = 100; UI.sub('廟公幫你在光明燈牌位寫上名字：' + (p.pname || '信徒') + '，閤家平安。', 4); } },
    { label: '添香油錢', price: 200, fn: () => { P().luckDay = G.day; P().energy = Math.min(100, P().energy + 5); UI.sub('廟公：感謝感謝，媽祖會保佑你。', 3); } },
    { label: '抽籤', price: 20, close: true, fn: () => { const f = U.pick(FORTUNE); UI.dialog({ name: '仁海宮 籤詩', lines: ['（你擲了三個聖筊，抽到一支籤）', '【' + f[0] + '】' + f[1]] }); } },
    { label: '擲筊問事', fn: () => { const r = Math.random(); UI.sub(r < 0.5 ? '聖筊！神明說好。' : r < 0.75 ? '笑筊……神明在笑你，再想清楚一點。' : '陰筊。神明說不行。', 3); } },
  ] }),
  netcafe: (s) => ({ title: (s && s.name) || '網咖', note: '店員：一小時三十，包夜兩百五。', items: [
    { label: '打電動 2 小時', price: 60, close: true, fn: () => L.skip({ hours: 2, kind: 'game', title: '打完電動了', apply: () => { const p = P(); p.energy -= 8; p.food -= 6; p.clean -= 4; }, msg: U.pick(['連贏五場，爽！', '被隊友雷到不行……', '打到忘記時間了。']) }) },
    { label: '包夜睡到早上 8 點', price: 250, close: true, ok: () => P().wanted === 0, why: '店員：你被通緝了吧？', fn: () => { if (!L.sleep('netcafe', Math.max(3, L.hoursUntil(8)))) P().money += 250; } },
    { label: '泡麵加蛋（飽足 +30）', price: 45, ok: () => P().food < 97, why: '你吃不下了。', fn: () => L.consume({ food: 30, hp: 5 }) },
  ] }),
  toilet: (s) => ({ title: (s && s.name) || '公園廁所', note: '公共廁所，二十四小時開放、免費。外面有洗手台；無障礙廁所裡空間大、有水管，可以沖洗身體（冷水）。', items: [
    { label: '上廁所', close: true, fn: () => { Sfx.noise(0.9, 0.06, 900); UI.sub(U.pick(['上完廁所，舒服多了。', '公廁還算乾淨，有人剛打掃過。', '衛生紙用完了……還好你口袋有面紙。']), 3); } },
    { label: '洗手、洗臉（清潔 +15）', ok: () => P().clean < 100, why: '你現在很乾淨。', fn: () => { const p = P(); Sfx.noise(0.8, 0.07, 1500); p.clean = Math.min(100, p.clean + 15); p.energy = Math.min(100, p.energy + 2); UI.sub('用冷水洗了把臉，清醒多了。', 2.5); } },
    { label: '在無障礙廁所裡沖洗身體（清潔變成 90，約 20 分鐘）', close: true, ok: () => P().clean < 90 && P().wanted === 0, why: () => P().wanted ? '警察在找你，沒空洗澡。' : '你現在很乾淨。', fn: () => { Sfx.noise(1.4, 0.08, 1300); L.skip({ hours: 0.33, kind: 'wash', title: '沖洗好了', apply: () => { const p = P(); p.clean = Math.max(p.clean, 90); p.wet = 0; p.energy = Math.min(100, p.energy + 3); }, msg: U.pick(['用水管的冷水把全身沖了一遍，冷得發抖，但清爽多了。', '在廁所裡用冷水擦洗身體，換上乾淨的衣服，整個人舒服多了。']) }); } },
  ] }),
  faucet: (s) => ({ title: (s && s.name) || '水龍頭', note: '公用的水龍頭，冷水。可以沖一沖頭髮和手臉，但沒辦法洗得像洗澡一樣乾淨。', items: [
    { label: '沖洗頭髮、手臉和手臂（清潔 +35，最多到 80）', close: true, ok: () => P().clean < 80 && P().wanted === 0, why: () => P().wanted ? '警察在找你，沒空洗。' : '已經夠乾淨了，用水龍頭沖不會更乾淨。', fn: () => { Sfx.noise(1.2, 0.08, 1400); L.skip({ hours: 0.15, kind: 'wash', title: '沖洗好了', apply: () => { const p = P(); p.clean = Math.max(p.clean, Math.min(80, p.clean + 35)); p.wet = Math.max(p.wet || 0, 0.2); }, msg: U.pick(['把頭塞到水龍頭底下沖了一沖，清爽多了。', '用水龍頭的冷水洗了頭、洗了手臂，頭髮還在滴水。']) }); } },
    { label: '喝幾口水（精神 +3）', fn: () => { const p = P(); p.energy = Math.min(100, p.energy + 3); Sfx.noise(0.5, 0.05, 1200); UI.sub(U.pick(['咕嚕咕嚕……水有點溫溫的。', '喝了幾口自來水，解渴。']), 2.5); } },
  ] }),
  laundry: (s) => ({ title: (s && s.name) || '自助洗衣', note: '投幣式洗衣機、烘衣機。等衣服的時候會過一個小時。', items: [
    { label: '洗衣服＋烘衣服（清潔 +40）', price: 80, close: true, fn: () => L.skip({ hours: 1, kind: 'laundry', title: '衣服洗好了', apply: () => { const p = P(); p.clean = Math.min(100, p.clean + 40); p.wet = 0; }, msg: '換上乾淨的衣服，舒服多了。' }) },
  ] }),
  bus: () => G.world.destMenu({ title: '公車站', note: '一段票 $15。比計程車便宜，但要等車、坐比較久；會在目的地附近的真實站牌下車。', min: 150, list: busList().map(d => ({ n: d[0], x: d[1], z: d[2], d: d[4], q: d })), item: ({ q: d }) => ({
    label: d[0] + '（' + d[3] + '站下車）', price: 15, close: true, ok: () => P().wanted === 0, why: '被通緝的時候還是別搭公車了。',
    fn: () => { const p = P(), dist = U.dist(p.x, p.z, d[1], d[2]), h = U.rand(0.1, 0.25) + dist * 1.4 / 7 / 3600; L.skip({ hours: h, kind: 'bus', title: '公車到站了', apply: () => { G.placeAt(d[1], d[2], p.yaw); }, msg: '下車：' + d[3] + '站（' + d[0] + '附近）。' }); },
  }) }),
};
/* 公車目的地：各地標最近的真實公車站牌 */
let BUS = null;
function busList() {
  if (BUS) return BUS; BUS = []; const W = G.world;
  for (const id of ['station', 'market', 'hospital', 'temple', 'sogo', 'cycu', 'market2', 'ncu', 'park', 'river', 'police'].concat(W.moreSpots || [])) {
    const a = W.anchors[id]; if (!a || (a.d && !a.label)) continue; let best = null, bd = 1e18;
    for (const b of W.busStops) { const d = (b.x - a.x) ** 2 + (b.z - a.z) ** 2; if (d < bd) { bd = d; best = b; } }
    if (best && bd < 600 * 600) BUS.push([a.label || a.name, best.x, best.z, best.name, a.d || 'zhongli']);
  }
  return BUS;
}
/* 各種店可以打的工 */
L.JOBS = {
  grocery: { name: '雜貨店顧店', hours: 2, pay: 280, msgs: ['幫老闆搬了好幾箱飲料。', '下午沒什麼客人，還算輕鬆。'] },
  eatery: { name: '小吃店洗碗', hours: 2, pay: 260, msgs: ['洗了一百多個碗，手都泡皺了。', '老闆請你吃了一碗麵。'] },
  drinks: { name: '飲料店搖飲料', hours: 3, pay: 420, msgs: ['搖到手痠，客人一直點全糖。', '學會怎麼煮珍珠了。'] },
  cvs: { name: '便利商店值大夜班', hours: 4, pay: 640, msgs: ['半夜有醉漢來買啤酒……', '補貨補到天亮。'] },
  laundry: { name: '洗衣店幫忙摺衣服', hours: 2, pay: 240 },
};
L.jobItem = (type) => { const j = L.JOBS[type]; if (!j) return null; return { label: '打工：' + j.name + '（' + j.hours + ' 小時，$' + j.pay + '）', close: true, fn: () => L.work(j) }; };
})();
