'use strict';
/* 真實地點：從 OpenStreetMap 的店家與地標裡找出遊戲要用的地方（車站、分局、醫院、百貨、大學、夜市、老街溪…），
   商店、任務人物、任務目的地、補給品、重生點都放在這些真實位置旁邊的路邊或騎樓。 */
(function () {
const W = G.world; if (!W.ready) return;
const A = W.anchors;
const near0 = (test) => W.findPoi(test, 0, 0);
const byName = (re, cat) => near0(q => (!cat || q.c === cat) && re.test(q.name));
// 公車站牌常以地標命名（例如「中壢分局」「太平洋SOGO」），找不到店家資料時用站牌位置
const bus = re => { let best = null, bd = 1e18; for (const b of W.busStops) if (re.test(b.name)) { const d = b.x * b.x + b.z * b.z; if (d < bd) { bd = d; best = { x: b.x, z: b.z, name: b.name }; } } return best; };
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
  let riv = null, rd = 1e18; for (const w of (window.ZHONGLI_MAP.waterL || [])) { if (!/老街溪/.test(W.name(w.n))) continue; for (let i = 0; i < w.p.length; i += 2) { const d = w.p[i] ** 2 + w.p[i + 1] ** 2; if (d < rd) { rd = d; riv = { x: w.p[i], z: w.p[i + 1], name: '老街溪' }; } } }
  set('river', riv || { x: -640, z: -540, name: '老街溪' }, '老街溪', 60);
  set('gas', near0(q => q.c === 'fuel'), null, 25); if (A.gas) A.gas.label = null;
  set('cvs', near0(q => q.c === 'convenience' && Math.hypot(q.x, q.z) > 60), null, 10); if (A.cvs) A.cvs.label = null;
  set('hardware', byName(/五金/) || near0(q => q.c === 'hardware') || near0(q => q.c === 'shop'), null, 10); if (A.hardware) A.hardware.label = null;
  set('cloth', near0(q => q.c === 'clothes' && Math.hypot(q.x, q.z) > 80), null, 10); if (A.cloth) A.cloth.label = null;
  // 阿義修車廠是虛構的店，放在工業區的路邊（不佔用真實店家的名字）
  let gar = null; for (const l of (window.ZHONGLI_MAP.land || [])) if (l.t === 3) { const c = W.geo.centroid(l.p), d = Math.hypot(c[0], c[1]); if (d > 450 && d < 1600 && (!gar || d < gar.d)) gar = { x: c[0], z: c[1], d, name: '阿義修車廠' }; }
  set('garage', gar || { x: 620, z: 380, name: '阿義修車廠' }, null, 15); if (A.garage) A.garage.label = null;
  { const b = byName(/檳榔/); set('betel', b && Math.hypot(b.x, b.z) < 900 ? b : { x: 160, z: -260, name: '檳榔攤' }, null, 10); } if (A.betel) A.betel.label = null;
  set('park', byName(/^中正公園$/, 'park') || byName(/中正公園/) || near0(q => q.c === 'park'), null, 70); if (A.park) A.park.label = A.park.name;
  // 鐵皮倉庫：離市中心遠一點、靠路的工業地
  let ware = null; for (const l of (window.ZHONGLI_MAP.land || [])) if (l.t === 3) { const c = W.geo.centroid(l.p), d = Math.hypot(c[0], c[1]); if (d > 1800 && d < 4000 && (!ware || d < ware.d)) ware = { x: c[0], z: c[1], d, name: '鐵皮倉庫區' }; }
  set('ware', ware || { x: -1500, z: -1100, name: '鐵皮倉庫區' }, '鐵皮倉庫區', 60);
  set('home', residentialNear(st.x, st.z), null, 6); if (A.home) A.home.label = null;
  // ---- 商店（固定、全域）----
  const S = (id, a, name, icon, color, o) => { if (!a) return; const c = o && o.veh ? { x: a.cx, z: a.cz } : { x: a.cx, z: a.cz }; W.shops.push(Object.assign({ id, name, x: c.x, z: c.z, r: 2.6, icon, color }, o || {})); };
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
  // 分局門口停兩台警車
  if (A.police) for (let k = 0; k < 2; k++) W.policePark.push({ x: A.police.cx + Math.sin(A.police.cyaw) * (k * 6 - 3), z: A.police.cz + Math.cos(A.police.cyaw) * (k * 6 - 3), yaw: A.police.cyaw });
};
function residentialNear(x, z) { let best = null, bd = 1e18; for (const r of W.roads) { if (r.c !== 7 || r.n < 0) continue; const i = Math.floor(r.p.length / 4) * 2, d = (r.p[i] - x) ** 2 + (r.p[i + 1] - z) ** 2; if (d > 250 * 250 && d < bd) { bd = d; best = { x: r.p[i], z: r.p[i + 1], name: W.name(r.n) }; } } return best; }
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
W.spot = function (id, dx, dz) { const a = A[id]; if (!a) return { x: 0, z: 0, yaw: 0 }; if (!dx && !dz) return { x: a.cx, z: a.cz, yaw: a.cyaw }; const c = W.safeCurb(a.cx + (dx || 0), a.cz + (dz || 0), 80, -1); return { x: c.x, z: c.z, yaw: c.yaw }; };
W.spotRoad = function (id, side) { const a = A[id]; if (!a) return { x: 0, z: 0, yaw: 0 }; const c = W.curbNear(a.cx, a.cz, 80, 1.4); return { x: c.x, z: c.z, yaw: c.yaw }; }; // 車道上（停車用）
})();
