'use strict';
/* 真實地點：從 OpenStreetMap 的店家與地標裡找出遊戲要用的地方（車站、分局、醫院、百貨、大學、夜市、老街溪…），
   商店、任務人物、任務目的地、補給品、重生點都放在這些真實位置旁邊的路邊或騎樓。 */
(function () {
const W = G.world; if (!W.ready) return;
const A = W.anchors;
const M = window.ZHONGLI_MAP, F = M.first; // F：中壢的道路、店家、站牌排在最前面，各有幾筆。下面這些地點只在中壢找，地圖變大也不會跑到別區
const near0 = (test) => W.findPoi(test, 0, 0, F.pois);
const byName = (re, cat) => near0(q => (!cat || q.c === cat) && re.test(q.name));
// 公車站牌常以地標命名（例如「中壢分局」「太平洋SOGO」），找不到店家資料時用站牌位置
const bus = re => { let best = null, bd = 1e18; for (let i = 0; i < F.buses; i++) { const b = W.busStops[i]; if (!re.test(b.name)) continue; const d = b.x * b.x + b.z * b.z; if (d < bd) { bd = d; best = { x: b.x, z: b.z, name: b.name }; } } return best; };
/* 找某點旁邊可以站的路邊（人行道或騎樓前） */
/* 路邊可以站人的點：沒有人行道、房子貼著馬路蓋的地方，就往路面內縮，直到不會卡在牆裡 */
W.safeCurb = function (x, z, maxD, inset) {
  let c = W.curbNear(x, z, maxD, inset);
  for (let k = 1; k <= 8 && c.road && W.hitsSolid(c.x, c.z, 0.65); k++) c = W.curbNear(x, z, maxD, inset + k * 0.7);
  return c;
};
function curb(x, z, inset) { const c = W.safeCurb(x, z, 120, inset === undefined ? -0.8 : inset); return { x: c.x, z: c.z, yaw: c.yaw, side: c.side, dx: c.dx, dz: c.dz }; }
function set(id, p, label, r) { if (!p) return null; const c = curb(p.x, p.z); A[id] = { id, x: p.x, z: p.z, cx: c.x, cz: c.z, cyaw: c.yaw, label, r: r || 45, name: p.name || label }; return A[id]; }
W.anchor = id => A[id];
W.setupAnchors = function () {
  const st = byName(/^中壢$|中壢車站|中壢火車站$/, 'station') || { x: 0, z: 0, name: '中壢車站' };
  set('station', st, '中壢車站', 130);
  { const c = W.safeCurb(st.x, st.z - 55, 90, -0.8); if (c.road) { A.station.cx = c.x; A.station.cz = c.z; A.station.cyaw = c.yaw; } } // 前站（中和路那一側）
  set('police', byName(/中壢分局/, 'police') || bus(/^中壢分局/) || byName(/^中壢派出所$/) || near0(q => q.c === 'police'), '中壢分局', 45);
  const hosp = byName(/天晟醫院/) || near0(q => q.c === 'hospital') || near0(q => q.c === 'clinic');
  set('hospital', hosp, hosp ? hosp.name : '醫院', 55);
  set('sogo', byName(/SOGO/i) || bus(/SOGO/i) || bus(/太平洋百貨/), '中壢 SOGO 百貨', 70);
  set('cycu', byName(/^中原大學$/) || byName(/中原大學/), '中原大學', 160);
  set('ncu', byName(/^(國立)?中央大學$/, 'school') || byName(/^中央大學郵局$/) || bus(/^中央大學/), '中央大學', 220);
  set('market', byName(/中壢觀光夜市/, 'market') || byName(/中壢觀光夜市/) || byName(/夜市/, 'market'), '中壢觀光夜市', 80);
  set('market2', byName(/中原夜市/, 'market') || bus(/中原夜市/) || byName(/夜市/, 'market'), '中原夜市', 90);
  set('temple', byName(/仁海宮/) || near0(q => q.c === 'temple'), null, 40);
  if (A.temple) A.temple.label = A.temple.name;
  // 老街溪：河道上離車站最近的一點
  let riv = null, rd = 1e18; for (const w of M.waterL) { if (!/老街溪/.test(W.name(w.n))) continue; for (let i = 0; i < w.p.length; i += 2) { const d = w.p[i] ** 2 + w.p[i + 1] ** 2; if (d < rd) { rd = d; riv = { x: w.p[i], z: w.p[i + 1], name: '老街溪' }; } } }
  set('river', riv || { x: -640, z: -540, name: '老街溪' }, '老街溪', 60);
  set('gas', near0(q => q.c === 'fuel'), null, 25); if (A.gas) A.gas.label = null;
  set('cvs', near0(q => q.c === 'convenience' && Math.hypot(q.x, q.z) > 60), null, 10); if (A.cvs) A.cvs.label = null;
  set('hardware', byName(/五金/) || near0(q => q.c === 'hardware') || near0(q => q.c === 'shop'), null, 10); if (A.hardware) A.hardware.label = null;
  set('cloth', near0(q => q.c === 'clothes' && Math.hypot(q.x, q.z) > 80), null, 10); if (A.cloth) A.cloth.label = null;
  // 阿義修車廠是虛構的店，放在工業區的路邊（不佔用真實店家的名字）
  let gar = null; for (const l of M.landB) if (l.t === 3) { const c = W.geo.centroid(l.p), d = Math.hypot(c[0], c[1]); if (d > 450 && d < 1600 && (!gar || d < gar.d)) gar = { x: c[0], z: c[1], d, name: '阿義修車廠' }; }
  set('garage', gar || { x: 620, z: 380, name: '阿義修車廠' }, null, 15); if (A.garage) A.garage.label = null;
  { const b = byName(/檳榔/); set('betel', b && Math.hypot(b.x, b.z) < 900 ? b : { x: 160, z: -260, name: '檳榔攤' }, null, 10); } if (A.betel) A.betel.label = null;
  set('park', byName(/^中正公園$/, 'park') || byName(/中正公園/) || near0(q => q.c === 'park'), null, 70); if (A.park) A.park.label = A.park.name;
  // 鐵皮倉庫：離市中心遠一點、靠路的工業地
  let ware = null; for (const l of M.landB) if (l.t === 3) { const c = W.geo.centroid(l.p), d = Math.hypot(c[0], c[1]); if (d > 1800 && d < 4000 && (!ware || d < ware.d)) ware = { x: c[0], z: c[1], d, name: '鐵皮倉庫區' }; }
  set('ware', ware || { x: -1500, z: -1100, name: '鐵皮倉庫區' }, '鐵皮倉庫區', 60);
  set('home', residentialNear(st.x, st.z), null, 6); if (A.home) A.home.label = null;
  // ---- 商店（固定、全域）----
  const S = (id, a, name, icon, color, o) => { if (!a) return; a.icon = true; /* 大地圖：名字寫在圖示下面 */ const c = o && o.veh ? { x: a.cx, z: a.cz } : { x: a.cx, z: a.cz }; W.shops.push(Object.assign({ id, name, x: c.x, z: c.z, r: 2.6, icon, color }, o || {})); };
  S('black', A.ware, '黑市阿龍', '黑', '#b84dff');
  S('hospital', A.hospital, A.hospital ? A.hospital.name + ' 急診' : '急診', '醫', '#ff5a5a', { r: 3 });
  S('cvs', A.cvs, A.cvs ? A.cvs.name : '便利商店', '超', '#39d98a');
  S('gas', A.gas, A.gas ? A.gas.name || '加油站' : '加油站', '油', '#ffb347', { r: 8, veh: true });
  S('hoop', A.park, (A.park ? A.park.name : '公園') + ' 籃球場', '球', '#ff9f40');
  S('food', A.market, '中壢觀光夜市', '食', '#ff7a3d', { r: 3 });
  S('food', A.market2, A.market2 ? A.market2.name : '夜市', '食', '#ff7a3d', { r: 3 });
  if (A.market) W.shops.push({ id: 'claw', name: '夾娃娃機店', x: A.market.cx + 6 * Math.sin(A.market.cyaw), z: A.market.cz + 6 * Math.cos(A.market.cyaw), r: 2.4, icon: '夾', color: '#ff8fd0' });
  S('hardware', A.hardware, A.hardware ? A.hardware.name : '五金行', '五', '#c8a46a');
  S('garage', A.garage, '阿義修車廠', '修', '#5ab0ff', { r: 11, veh: true });
  S('cloth', A.cloth, A.cloth ? A.cloth.name : '服飾店', '衣', '#ff8fd0');
  S('temple', A.temple, (A.temple ? A.temple.name : '廟') + '　上香', '廟', '#ff9f40', { r: 3 });
  S('home', A.home, '出租套房', '家', '#7dd3ff', { r: 2.4, noMarker: true });
  moreSpots(S); oldTown();
  // 分局門口停兩台警車
  if (A.police) for (let k = 0; k < 2; k++) W.policePark.push({ x: A.police.cx + Math.sin(A.police.cyaw) * (k * 6 - 3), z: A.police.cz + Math.cos(A.police.cyaw) * (k * 6 - 3), yaw: A.police.cyaw });
};
/* ---------- 後來加的行政區的地標 ----------
   [代號, 行政區, 地圖上的名字, 找法（店家地標、公車站牌的名字，依序試）, 半徑, 商店代號]。都只用來逛、搭車、看病、加油、上香、吃東西，任務不放在這些真實地點。
   量販店、百貨、遊樂園的名字是原創的（找法那一欄是地圖資料裡的原名，打包時才用得到）。
   路邊位置要查建築碰撞，所以打包地圖時就算好放在骨幹（M.spots），開場不用等那幾區下載完。 */
const MORE = [
  ['nlStation', 'neili', '內壢火車站', [/^內壢火車站$/, /^內壢$/], 90], ['nlYzu', 'neili', '元智大學', [/^元智大學$/], 200], ['nlCarre', 'neili', '內壢滿載量販', [/^內壢家樂福$/, /^家樂福/], 70], ['nlMarket', 'neili', '內壢菜市場', [/^內壢菜市場$/], 60, 'dmarket'], ['nlCulture', 'neili', '內壢文化公園', [/^內壢文化公園$/], 90],
  ['nlTemple', 'neili', '內壢復興宮', [/^內壢復興宮$/, /^復興宮$/], 40, 'temple'], ['nlPark', 'neili', '內壢自強公園', [/^內壢自強公園$/], 80], ['nlHigh', 'neili', '內壢高中', [/^內壢高中$/], 100], ['nlJunior', 'neili', '內壢國中', [/^內壢國中$/], 90], ['nlGas', 'neili', null, 'fuel', 25, 'gas'],
  ['tyStation', 'taoyuan', '桃園車站', [/^(臺鐵|台鐵)?桃園(火車站|車站)?$/], 130], ['tyGov', 'taoyuan', '桃園市政府', [/^桃園市政府$/], 80], ['tyTemple', 'taoyuan', '桃園景福宮（大廟）', [/^(桃園)?景福宮/], 40, 'temple'], ['tyNight', 'taoyuan', '桃園觀光夜市', [/^桃園觀光夜市/, /^觀光夜市$/], 80, 'food'],
  ['tyMall', 'taoyuan', '中正路商圈', [/^統領(百貨|廣場|購物)/], 70], ['tyArt', 'taoyuan', '中正藝文特區', [/^中正藝文特區$/, /^桃園展演中心/], 130], ['tyHosp', 'taoyuan', '桃園醫院', [/^(衛生福利部|衛福部)桃園醫院$/, /^桃園醫院$/], 80, 'hospital'], ['tyTiger', 'taoyuan', '虎頭山公園', [{ stop: /^虎頭山公園$/ }, /^虎頭山公園$/], 140], ['tyGas', 'taoyuan', null, 'fuel', 25, 'gas'],
  ['bdOffice', 'bade', '八德區公所', [/^八德區公所/], 50], ['bdTemple', 'bade', '八德三元宮', [/^(八德)?三元宮/], 40, 'temple'], ['bdMarket', 'bade', '大湳市場', [/^大湳市場$/], 70, 'dmarket'], ['bdPond', 'bade', '八德埤塘生態公園', [/^八德埤塘/], 150], ['bdMall', 'bade', '新廣場商場', [/^廣豐新天地/, /^國賓影城/], 70], ['bdArmy', 'bade', '國防大學', [/^國防大學/], 150], ['bdGas', 'bade', null, 'fuel', 25, 'gas'],
  ['ltPond', 'longtan', '龍潭大池', [/^龍潭大池$/, /^龍潭大池/, /^龍潭觀光大池/], 220], ['ltOffice', 'longtan', '龍潭區公所', [/^龍潭區公所$/], 50], ['ltTemple', 'longtan', '龍潭龍元宮', [/^(龍潭)?龍元宮/], 40, 'temple'], ['ltOld', 'longtan', '三坑老街', [/^三坑老街$/, /^三坑$/], 80, 'dmarket'], ['ltHakka', 'longtan', '客家文化館', [/客家文化館$/, /^桃園市客家/], 80], ['ltFun', 'longtan', '迷你台灣樂園', [/^小人國(主題樂園)?$/, /^小人國/], 150], ['ltDam', 'longtan', '石門大草坪', [/^石門大草坪/, /石門大草原/, /^石門水庫服務中心/], 130], ['ltHosp', 'longtan', '國軍桃園總醫院', [/^國軍桃園總醫院$/], 90, 'hospital'], ['ltGas', 'longtan', null, 'fuel', 25, 'gas'],
  ['pzOffice', 'pingzhen', '平鎮區公所', [/^平鎮區公所/], 50], ['pzPolice', 'pingzhen', '平鎮分局', [/平鎮分局/], 45], ['pzPark', 'pingzhen', '新勢公園', [/^新勢公園$/, /新勢公園/], 90], ['pzMarket', 'pingzhen', '和平市場', [/^和平市場$/], 60, 'dmarket'], ['pzTemple', 'pingzhen', '平鎮褒忠祠', [/褒忠(祠|亭)/, /義民廟/], 50, 'temple'], ['pzYunnan', 'pingzhen', '雲南文化公園', [/^雲南文化公園/], 80], ['pzHosp', 'pingzhen', '聯新醫院', [/^聯新(國際)?醫院$/], 70, 'hospital'], ['pzGas', 'pingzhen', null, 'fuel', 25, 'gas'],
];
/* 三坑老街附近的任務地點（2026-12-25 使用者決定：大地圖留著，出生點和主要任務搬到老街）。
   [代號, 名字, 地圖上要不要寫, 半徑, x, z, 路邊 x, 路邊 z, 朝向]：路邊位置先在遊戲裡用 W.safeCurb 算好，開場不用拆那幾塊地圖。空地兩處是虛構的打鬥地點，不放在真實的店家和住家。 */
const OLDTOWN = [
  ['oPolice', '石門派出所', 1, 40, 1524, 12231, 1518.35, 12240.88, 1.0511], ['oSchool', '三坑國小', 1, 90, 2291, 12897, 2282.87, 12908.58, -2.1828], ['oPark', '三坑自然生態公園', 1, 130, 3065, 12757, 3150.42, 12809.79, 2.588],
  ['oCvs', null, 0, 12, 1876, 11494, 1893.54, 11504.09, -0.522], ['oCanal', '石門大圳邊', 0, 40, 2440, 11800, 2463.55, 11835.8, 2.1527], ['oShed', '田邊空地', 0, 40, 2850, 12300, 2848.09, 12388.83, 1.5493], ['oYard', '溪邊空地', 0, 50, 2664, 13001, 2732.78, 13025.13, -1.2296],
];
function oldTown() {
  const K = window.KITP && KITP.list.find(k => k.name === 'oldstreet'); if (!K || !A.ltOld) return;
  for (const [id, nm, show, r, x, z, cx, cz, cyaw] of OLDTOWN) { let n = nm; if (!n) { const q = W.findPoi(o => o.c === 'convenience', x, z); n = q ? q.name || '便利商店' : '便利商店'; } A[id] = { id, d: 'longtan', x, z, cx, cz, cyaw, label: show ? n : null, r, name: n }; }
  const o = K.o; for (const id in o.people) { const q = o.people[id], w = K.world(q[0], q[1]); A[id] = { id, d: 'longtan', x: w[0], z: w[1], cx: w[0], cz: w[1], cyaw: q[2] + K.ry, face: true, label: null, r: 8, name: q[3] }; }
  for (const s of W.shops) if (s.id === 'dmarket' && U.dist(s.x, s.z, A.ltOld.cx, A.ltOld.cz) < 3) { s.noMarker = true; s.mini = true; } // 老街小吃在街中間：不放地上的光圈（會擋住街景），小地圖和 [E] 提示照舊
  { const w = K.world(o.start[0], o.start[1]); W.startAt = [w[0], w[1], o.start[2] + K.ry]; }
}
W.moreSpots = [];
/* 內壢不是行政區（在中壢區裡面），但大家都當成一個地方：跟各區同一級，選單自己一頁、大地圖有大字、走進去顯示名字。範圍是照車站、元智、內定、自強一帶大略圈的 */
const ZONES = [{ id: 'neili', name: '內壢', in: 'zhongli', c: [3150, -2300, 1], rings: [[1900, -3900, 2600, -4600, 5600, -4600, 5600, -900, 2700, -900, 2050, -1350]] }];
W.places = []; { const z = ZONES.filter(q => W.districts.length > 1 && W.districts.some(d => d.id === q.in)); for (const d of W.districts) { W.places.push(d); for (const q of z) if (q.in === d.id) W.places.push(q); } }
/* 這裡是哪裡（行政區，或區裡面另外叫得出名字的地方，例如內壢） */
W.placeAt = (x, z) => { const d = W.districtAt(x, z); if (d) for (const q of W.places) if (q.in === d.id && q.rings.some(r => W.geo.pip(r, x, z))) return q; return d; };
/* 內壢的店有一部分是原本中壢的資料：現在算新加的一區，真實連鎖品牌一樣換成原創店名（brands.js） */
if (window.BRANDS && M.first && W.places.some(q => q.id === 'neili')) {
  const nl = q => q.x > 1900 && q.x < 5600 && q.z > -4600 && q.z < -900 && (W.placeAt(q.x, q.z) || {}).id === 'neili';
  for (let i = 0; i < M.first.pois && i < M.pois.length; i++) { const q = M.pois[i]; if (!q.name || !nl(q)) continue; const n0 = q.name; q.name = window.BRANDS.shop(n0, q.c); q.br = q.name !== n0; }
  for (let i = 0; i < M.first.buses && i < W.busStops.length; i++) { const b = W.busStops[i]; if (nl(b)) b.name = window.BRANDS.sub(b.name); }
}
W.findSpots = function () { // 打包地圖時呼叫（tools/packmap.js）：回傳 [代號, x, z, 路邊 x, 路邊 z, 朝向, 原名]
  const out = [], miss = [], P = M.pois, r2 = v => Math.round(v * 100) / 100;
  for (const [id, d, label, how] of MORE) {
    const D = W.places.find(q => q.id === d); if (!D) continue; const c = D.c || [0, 0], inD = q => (W.placeAt(q.x, q.z) || {}).id === d; let best = null;
    const near = (n0, list, ok, nm) => { let bd = 1e18; for (let i = n0; i < list.length; i++) { const q = list[i]; if (!ok(q)) continue; const e = (q.x - c[0]) ** 2 + (q.z - c[1]) ** 2 - (q.area ? 1e9 : 0); if (e < bd && inD(q)) { bd = e; best = { x: q.x, z: q.z, n: nm(q) }; } } return best; }; // 有畫出範圍的（area）優先：位置比站牌準
    if (how === 'fuel') near(0, P, q => q.c === 'fuel', q => q.name || W.name(q.n)); else for (const h of how) { const re = h.stop || h; if ((!h.stop && near(0, P, q => re.test(q.name || W.name(q.n)), q => q.name || W.name(q.n))) || near(0, W.busStops, q => re.test(q.name), q => q.name)) break; } /* { stop }：只找公車站牌（形狀彎彎的大公園，中心點會落在公園外面） */
    if (!best) { miss.push(id + ' ' + (label || how)); continue; } const k = curb(best.x, best.z); out.push([id, r2(best.x), r2(best.z), r2(k.x), r2(k.z), Math.round(k.yaw * 1e4) / 1e4, best.n]);
  }
  W.spotsMiss = miss; return out;
};
function moreSpots(S) {
  W.moreSpots.length = 0; const got = new Map((M.spots || []).map(q => [q[0], q])), ICON = { temple: ['廟', '#ff9f40', { r: 3 }], food: ['食', '#ff7a3d', { r: 3 }], dmarket: ['食', '#ff7a3d', { r: 3 }], hospital: ['醫', '#ff5a5a', { r: 3 }], gas: ['油', '#ffb347', { r: 8, veh: true }] };
  for (const [id, d, label, , r, shop] of MORE) {
    const q = got.get(id); if (!q) continue; A[id] = { id, d, x: q[1], z: q[2], cx: q[3], cz: q[4], cyaw: q[5], label: label || null, r, name: label || (window.BRANDS ? window.BRANDS.shop(q[6], 'fuel') : q[6]) }; W.moreSpots.push(id);
    if (shop) S(shop, A[id], shop === 'temple' ? label + '　上香' : shop === 'hospital' ? label + ' 急診' : A[id].name || '加油站', ICON[shop][0], ICON[shop][1], ICON[shop][2]);
  }
}
/* 新的幾區的市中心（車站、大廟、市場、區公所旁邊）：巷子裡也有店面（cityb.js） */
const DOWN = [['tyStation', 650], ['tyTemple', 600], ['tyMall', 450], ['nlStation', 450], ['nlMarket', 400], ['bdMarket', 450], ['bdOffice', 450], ['ltOffice', 400], ['ltTemple', 450], ['pzPolice', 300]];
W.downtown = (x, z) => DOWN.some(([id, r]) => { const a = A[id]; return a && (a.x - x) ** 2 + (a.z - z) ** 2 < r * r; });
/* 一群同類地點裡離 (x,z) 最近的代號（例：倒下時送到最近的醫院） */
W.nearestSpot = function (ids, x, z) { let b = ids[0], bd = 1e18; for (const id of ids) { const a = A[id]; if (!a) continue; const e = (a.cx - x) ** 2 + (a.cz - z) ** 2; if (e < bd) { bd = e; b = id; } } return b; };
/* 大地圖：縮得很小的時候只留每區最重要的地標，加上大大的區名；放大一點才把其他地標、公廁標出來 */
const TOP = ['station', 'tyStation', 'ltPond', 'bdOffice', 'pzOffice'];
W.labelOk = (id, a, sc) => sc >= 0.075 || TOP.includes(id);
/* 大大的區名放哪裡：避開可接任務的人、國道入口的圖示（大地圖上會往旁邊錯開，所以每個人留寬一點），也不要互相疊在一起；挪也只挪到自己那一區裡面（不然「中壢區」會跑到平鎮） */
const LBOFF = []; for (let dy = -14; dy <= 14; dy++) for (let dx = -6; dx <= 6; dx++) LBOFF.push([dx * 0.25, dy * 10]); LBOFF.sort((a, b) => Math.hypot(a[0] * 60, a[1]) - Math.hypot(b[0] * 60, b[1]));
W.placeLabels = (toPx, o) => { const sc = o.sc, fk = o.k || 1, kk = fk > 1 ? 1.4 : 1; /* kk：手機上字放大 */ if (o.places) return o.places; /* 這一次畫圖已經排好了 */ if (sc >= 0.16 || W.districts.length < 2) return []; const MS = G.missions, gv = !MS || MS.active ? [] : MS.givers.map(g => toPx(g.x, g.z)), hit = (R, L) => L.some(o => o[0] < R[0] + R[2] && o[0] + o[2] > R[0] && o[1] < R[1] + R[3] && o[1] + o[3] > R[1]), busy = (o.occ || []).concat(o.far && G.marks ? G.marks.jobBoxes(gv, fk) : gv.map(q => [q[0] - 44 * fk, q[1] - 40 * fk, 88 * fk, 80 * fk])).concat(((G.hwmap || {}).entries || []).map(e => toPx(e.x, e.z)).map(q => [q[0] - 14 * kk, q[1] - 14 * kk, 28 * kk, 28 * kk])) /* 國道入口的綠色圖示也避開 */.concat(['station', 'nlStation', 'tyStation'].filter(k => A[k]).map(k => toPx(A[k].cx, A[k].cz)).map(q => [q[0] - 10 * fk, q[1] - 10 * fk, 20 * fk, 20 * fk])) /* 車站的圖示也避開 */, out = [], k0 = toPx(1000, 0)[0] - toPx(0, 0)[0] > 0 ? (toPx(1000, 0)[0] - toPx(0, 0)[0]) / 1000 : 1; /* k0：每公尺幾個像素（大地圖北朝上，沒有旋轉） */
  for (const d of W.places) { const q = toPx(d.c[0], d.c[1] + (d.in ? -700 : 900)), w = (d.name.length * 23 + 8) * kk, h = 28 * kk; let R = null; for (const F of [[-0.5, 0, 0.5], [-0.25, 0, 0.25], [0]]) { /* 先找整個名字都在自己那一區裡的位置，放不下才放寬 */ if (R) break; for (const [fx, dy0] of LBOFF) { const dy = dy0 * kk * 0.8, dx = fx * w, T = [q[0] + dx - w / 2, q[1] + dy - h / 2, w, h]; if (T[0] > 2 && T[1] > 2 && T[0] + w < o.S - 2 && T[1] + h < o.S - 2 && !hit(T, busy) && !hit(T, out.map(o => o.box)) && F.every(f => W.placeAt(d.c[0] + (dx + f * w) / k0, d.c[1] + (d.in ? -700 : 900) + dy / k0) === d)) { R = T; break; } } } if (!R) for (const [fx, dy0] of LBOFF) { const dx = fx * w, dy = dy0 * kk * 0.5, T = [q[0] + dx - w / 2, q[1] + dy - h / 2, w, h]; if (Math.hypot(dx, dy) < 70 * kk && T[0] > 2 && T[1] > 2 && T[0] + w < o.S - 2 && T[1] + h < o.S - 2 && !hit(T, busy) && !hit(T, out.map(o => o.box))) { R = T; break; } } /* 自己那一區太小（縮到最小時的內壢）：放在旁邊一點點，也不要壓到圖示 */ if (!R) R = [q[0] - w / 2, q[1] - h / 2, w, h]; if (R[0] < 0 || R[1] < 0 || R[0] + w > o.S || R[1] + h > o.S) continue; /* 會被地圖邊緣切掉的就不寫 */ out.push({ d, x: R[0] + w / 2, y: R[1] + h / 2, box: R, f: 22 * kk }); } o.places = out;
  return out; };
W.placeBoxes = (toPx, o) => W.placeLabels(toPx, o).map(q => q.box); /* 大大的區名佔的地方：其他的字要避開（ui.js） */
G.mapMarks.push((c, toPx, o) => {
  if (o.mini || o.sc >= 0.16 || W.districts.length < 2) return; c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  for (const { d, x, y, f } of W.placeLabels(toPx, o)) { c.font = '900 ' + f + 'px ' + W.FONT; c.lineWidth = f * 0.23; c.strokeStyle = 'rgba(16,20,26,.85)'; c.strokeText(d.name, x, y); c.fillStyle = '#ffe9a8'; c.fillText(d.name, x, y); } c.restore();
});
/* 目的地選單（計程車、公車）：鍵盤只能選 1～9，所以先列目前這一區的前幾個，其他放在下一頁，別區各自一頁。
   o：{ title, note, list: [{ n 名稱, x, z, d 行政區代號 }], item(目的地) → 選單項目 } */
W.destMenu = function (o) {
  const p = G.player, L = o.list.filter(q => Math.hypot(q.x - p.x, q.z - p.z) > (o.min || 60)), DS = W.places.filter(d => L.some(q => q.d === d.id)), N = 7, of = id => L.filter(q => q.d === id), here = (W.placeAt(p.x, p.z) || W.places[0]).id;
  if (DS.length < 2) return { title: o.title, note: o.note, items: L.map(o.item) };
  const page = (d, k) => { const a = of(d.id), it = a.slice(k * N, k * N + N).map(o.item); if (a.length > (k + 1) * N) it.push({ label: '下一頁 →', fn: () => UI.menu(page(d, k + 1)) }); it.push({ label: '← 回上一頁', fn: () => UI.menu(k ? page(d, k - 1) : main()) }); return { title: o.title + '・' + d.name, note: o.note, items: it }; };
  const main = () => { const a = of(here), d0 = DS.find(d => d.id === here), top = Math.max(1, 8 - DS.filter(d => d.id !== here).length), it = a.slice(0, top).map(o.item); if (a.length > top) it.push({ label: d0.name + '的其他地點（' + (a.length - top) + ' 個）→', fn: () => UI.menu(page(d0, 0)) }); for (const d of DS) if (d.id !== here) it.push({ label: '去' + d.name + '（' + of(d.id).length + ' 個地點）→', fn: () => UI.menu(page(d, 0)) }); return { title: o.title, note: o.note, items: it }; };
  return main();
};
function residentialNear(x, z) { let best = null, bd = 1e18; for (let k = 0; k < F.roads; k++) { const r = W.roads[k]; if (r.c !== 7 || r.n < 0) continue; const i = Math.floor(r.p.length / 4) * 2, d = (r.p[i] - x) ** 2 + (r.p[i + 1] - z) ** 2; if (d > 250 * 250 && d < bd) { bd = d; best = { x: r.p[i], z: r.p[i + 1], name: W.name(r.n) }; } } return best; }
/* 跨進另一個行政區：畫面上方顯示區名。在區界上來回走不會一直跳（要在新的區裡待 1.5 秒） */
const D_EN = { '中壢區': 'Zhongli District', '桃園區': 'Taoyuan District', '八德區': 'Bade District', '平鎮區': 'Pingzhen District', '龍潭區': 'Longtan District', '內壢': 'Neili' };
let dT = 0, dNow = null, dNew = null, dWait = 0;
G.onTick.push(dt => {
  if ((dT -= dt) > 0 || !G.started) return; dT = 0.5; const p = G.player, d = W.placeAt(p.x, p.z); if (!d) return;
  if (!dNow) { dNow = d; return; } if (d === dNow) { dNew = null; return; }
  if (dNew !== d) { dNew = d; dWait = 0; } else if ((dWait += 0.5) >= 1.5) { dNow = d; dNew = null; G.district = d; if (!(G.missions && G.missions.active && UI.banT > 0)) UI.banner(d.name, '進入' + d.name + '　' + (D_EN[d.name] || ''), '#ffe9a8', 3); }
});
/* 補給品：武器、血包、防彈衣、錢放在真實地點旁邊 */
W.placePickups = function () {
  const E = G.ent, at = (a, dx, dz) => { if (!a) return null; const c = W.safeCurb(a.cx + dx, a.cz + dz, 80, -1); return c; };
  const put = (a, dx, dz, kind, o) => { const c = at(a, dx, dz); if (c) E.spawnPickup(kind, c.x, c.z, o); };
  put(A.market, 25, 10, 'weapon', { id: 'bat', respawn: 120 });
  put(A.temple, -30, 20, 'weapon', { id: 'pistol', ammo: 24, respawn: 240 });
  put(A.ware, 20, -15, 'weapon', { id: 'shotgun', ammo: 8, respawn: 300 });
  put(A.river, 10, 30, 'weapon', { id: 'knife', respawn: 180 });
  put(A.ncu, 0, 30, 'armor', { respawn: 240 });
  put(A.hospital, 8, 0, 'health', { respawn: 90 });
  put(A.station, 40, 20, 'health', { respawn: 90 });
  put(A.cycu, -20, 10, 'health', { respawn: 90 });
  put(A.river, -30, -40, 'money', { amount: 500, respawn: 300 });
  put(A.sogo, 30, 0, 'money', { amount: 300, respawn: 300 });
  put(A.park, 0, -20, 'money', { amount: 250, respawn: 300 });
};
/* 一個地點的「路邊」（車可以開到的位置） */
W.spot = function (id, dx, dz) { const a = A[id]; if (!a) return { x: 0, z: 0, yaw: 0 }; if (!dx && !dz) return { x: a.cx, z: a.cz, yaw: a.cyaw, face: a.face }; const c = W.safeCurb(a.cx + (dx || 0), a.cz + (dz || 0), 80, -1); return { x: c.x, z: c.z, yaw: c.yaw }; };
W.spotRoad = function (id, side) { const a = A[id]; if (!a) return { x: 0, z: 0, yaw: 0 }; const c = W.curbNear(a.cx, a.cz, 80, 1.4); return { x: c.x, z: c.z, yaw: c.yaw }; }; // 車道上（停車用）
})();
