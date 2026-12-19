// 把 Overpass 下載的 OpenStreetMap 資料，轉成遊戲用的精簡地圖（公尺座標，原點＝中壢火車站，x 往東、z 往南）
// 用法：node osm2game.js <osm資料夾> <輸出 .js> [--name 行政區名稱] [--origin 緯度,經度]
//   沒給 --name 就是中壢區。其他區一定要給 --origin（跟中壢同一個原點，數字在中壢地圖的 origin 欄位），再用 mergemap.js 接到中壢旁邊。
const fs = require('fs'), path = require('path');
const dir = process.argv[2], outFile = process.argv[3], opt = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; }, DNAME = opt('name'), ORG = (opt('origin') || '').split(',').map(Number);
const rd = k => { const f = path.join(dir, k + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).elements : []; };
const roadsE = rd('roads'), landE = rd('land'), bldE = rd('bld'), poiE = rd('poi');

/* ---------- 座標 ---------- */
let LAT0 = 24.9537, LON0 = 121.2257;
const st = poiE.find(e => e.tags && e.tags.railway === 'station' && /中壢/.test(e.tags.name || '') && !/環北|捷運/.test(e.tags.name || ''));
if (ORG.length === 2) { LAT0 = ORG[0]; LON0 = ORG[1]; } else if (st) { LAT0 = st.lat; LON0 = st.lon; }
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
const X = lon => Math.round((lon - LON0) * KX * 10) / 10, Z = lat => Math.round(-(lat - LAT0) * KZ * 10) / 10;
const ring = g => { const r = []; for (const q of g) { const x = X(q.lon), z = Z(q.lat); if (r.length >= 2 && r[r.length - 2] === x && r[r.length - 1] === z) continue; r.push(x, z); } return r; };
const names = [], nameIx = new Map();
const N = s => { if (!s) return -1; let i = nameIx.get(s); if (i === undefined) { i = names.length; names.push(s); nameIx.set(s, i); } return i; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

/* ---------- 道路 ---------- */
const RC = { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, unclassified: 6, residential: 7, living_street: 8, service: 9, pedestrian: 10, track: 11, footway: 12, path: 12, cycleway: 12, steps: 12, bridleway: 12 };
const RW = { 1: 23, 2: 18, 3: 16, 4: 13, 5: 10, 6: 7, 7: 6.5, 8: 5, 9: 4.5, 10: 6, 11: 3.5, 12: 2 };
const roads = [], rails = [], waterL = [], waterP = [], boundary = [];
const nodeUse = new Map();
for (const e of roadsE) {
  const t = e.tags || {};
  if (e.type === 'relation' && t.boundary === 'administrative' && (DNAME ? t.name === DNAME : e.id === 1526714)) { for (const m of e.members || []) if (m.type === 'way' && m.geometry && (m.role === 'outer' || !m.role)) boundary.push(ring(m.geometry)); continue; }
  if (e.type !== 'way' || !e.geometry) continue;
  if (t.highway) {
    const base = t.highway.replace(/_link$/, ''), c = RC[base]; if (!c) continue;
    if (t.area === 'yes') continue;
    if (t.tunnel === 'yes' || t.tunnel === 'building_passage') { if (c <= 9) {} else continue; }
    let w = RW[c]; const ow = t.oneway === 'yes' || t.oneway === '1' ? 1 : t.oneway === '-1' ? -1 : (t.junction === 'roundabout' ? 1 : 0);
    if (t.lanes && c <= 7) { const ln = parseInt(t.lanes, 10); if (ln > 0 && ln < 12) w = ln * 3.3 + (ow ? 1 : 2); }
    else if (ow && c <= 5) w = Math.max(6.5, w * 0.58);
    if (t.width && !isNaN(parseFloat(t.width))) w = Math.min(40, Math.max(2, parseFloat(t.width)));
    if (/_link$/.test(t.highway)) w = Math.min(w, 7.5);
    const r = { c, w: Math.round(w * 10) / 10, o: ow, n: N(t.name || t.ref || ''), p: ring(e.geometry), id: e.nodes };
    if (t.bridge && t.bridge !== 'no') r.b = 1;
    if (t.layer) r.l = parseInt(t.layer, 10) || 0;
    if (t.tunnel && t.tunnel !== 'no') r.tu = 1;
    if (/_link$/.test(t.highway)) r.k = 1;
    if (t.maxspeed) r.s = parseInt(t.maxspeed, 10) || 0;
    roads.push(r);
    for (const id of e.nodes) nodeUse.set(id, (nodeUse.get(id) || 0) + 1);
  } else if (t.railway) {
    if (!/^(rail|light_rail|subway|narrow_gauge)$/.test(t.railway)) continue;
    rails.push({ k: t.railway === 'rail' ? 0 : 1, p: ring(e.geometry), b: t.bridge && t.bridge !== 'no' ? 1 : 0, tu: t.tunnel && t.tunnel !== 'no' ? 1 : 0, n: N(t.name || '') });
  } else if (t.waterway) {
    const ww = { river: 22, canal: 9, stream: 6, drain: 3.5, ditch: 2.5 }[t.waterway]; if (!ww) continue;
    if (t.tunnel && t.tunnel !== 'no') continue;
    waterL.push({ w: t.width && !isNaN(parseFloat(t.width)) ? parseFloat(t.width) : ww, p: ring(e.geometry), n: N(t.name || '') });
  } else if (t.natural === 'water') {
    const g = e.geometry; if (g.length > 3) waterP.push({ p: ring(g), n: N(t.name || '') });
  }
}
// 區界、大水面、大片土地是好幾段 way 組成的，要接成封閉的環
/* 水面裡的島：把內圈接進外圈，變成一個「有縫」的多邊形（外圈走一圈 → 沿著縫到島上 → 繞島一圈 → 沿著同一條縫回來）。
   縫會來回各走一次，遊戲（js/city.js 的 u.seam）看到一來一回的邊就知道那裡不是岸。每次接最近的一座島，縫才不會穿過別的島 */
const areaP = p => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
const pipP = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const openRing = (p, s) => { p = p.slice(); if (closed(p)) p.length -= 2; if (areaP(p) * s < 0) { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); p = q; } return p; };
function withIslands(outer, inners) {
  const L = inners.filter(q => closed(q) && Math.abs(areaP(q)) >= 12 && pipP(outer, q[0], q[1])).map(q => openRing(q, -1)); if (!L.length) return outer; let o = openRing(outer, 1);
  while (L.length) {
    let bd = 1e18, bi = 0, bk = 0, bo = 0; L.forEach((q, k) => { for (let i = 0; i < q.length; i += 2) for (let j = 0; j < o.length; j += 2) { const d = (q[i] - o[j]) ** 2 + (q[i + 1] - o[j + 1]) ** 2; if (d > 0.01 && d < bd) { bd = d; bi = i; bk = k; bo = j; } } });
    const q = L.splice(bk, 1)[0]; o = [].concat(o.slice(0, bo + 2), q.slice(bi), q.slice(0, bi + 2), o.slice(bo)); islands++;
  }
  return o;
}
let islands = 0;
const closed = r => r.length >= 8 && Math.abs(r[0] - r[r.length - 2]) < 0.2 && Math.abs(r[1] - r[r.length - 1]) < 0.2;
function joinRings(segs) {
  const rings = [], same = (a, i, b, j) => Math.abs(a[i] - b[j]) < 0.2 && Math.abs(a[i + 1] - b[j + 1]) < 0.2;
  while (segs.length) {
    let cur = segs.shift().slice(), grown = true;
    while (grown && !(cur.length > 6 && same(cur, 0, cur, cur.length - 2))) {
      grown = false;
      for (let k = 0; k < segs.length; k++) {
        const g = segs[k], n = cur.length, m = g.length; let add = null;
        if (same(cur, n - 2, g, 0)) add = g.slice(2);
        else if (same(cur, n - 2, g, m - 2)) { add = []; for (let i = m - 4; i >= 0; i -= 2) add.push(g[i], g[i + 1]); }
        else if (same(cur, 0, g, m - 2)) { cur = g.slice(0, m - 2).concat(cur); segs.splice(k, 1); grown = true; break; }
        else if (same(cur, 0, g, 0)) { const rv = []; for (let i = m - 2; i >= 2; i -= 2) rv.push(g[i], g[i + 1]); cur = rv.concat(cur); segs.splice(k, 1); grown = true; break; }
        if (add) { cur = cur.concat(add); segs.splice(k, 1); grown = true; break; }
      }
    }
    rings.push(cur);
  }
  return rings;
}
{
  const rings = joinRings(boundary.splice(0));
  for (const r of rings) boundary.push(r);
  console.error('boundary rings:', rings.length, rings.map(r => r.length / 2));
}
// 路口：被兩條以上道路共用、或是道路端點的節點
const junc = new Map(); let jn = 0;
for (const r of roads) {
  const ids = r.id, j = [];
  for (let i = 0; i < ids.length; i++) if (i === 0 || i === ids.length - 1 || nodeUse.get(ids[i]) > 1) {
    let k = junc.get(ids[i]); if (k === undefined) { k = jn++; junc.set(ids[i], k); } j.push(i, k);
  }
  r.j = j; delete r.id;
}

/* ---------- 土地使用 ---------- */
const LT = { residential: 1, commercial: 2, retail: 2, industrial: 3, farmland: 4, farmyard: 4, orchard: 4, greenhouse_horticulture: 4, grass: 5, meadow: 5, village_green: 5, recreation_ground: 5, forest: 6, wood: 6, scrub: 6, cemetery: 7, military: 17, construction: 8, brownfield: 8, railway: 8, religious: 9, education: 10, park: 11, garden: 11, playground: 11, pitch: 12, sports_centre: 12, stadium: 12, track: 12, golf_course: 5, school: 10, university: 10, college: 10, kindergarten: 10, parking: 13, hospital: 14, place_of_worship: 9, marketplace: 2, water: 15, wetland: 5, flowerbed: 5, greenfield: 5, garages: 1, landfill: 8, grassland: 5, basin: 15, reservoir: 15, plaza: 16 };
const land = [];
const pushLand = (t, g, nm, id) => { if (!g || g.length < 4) return; const code = LT[t]; if (!code) return; const p = ring(g); if (p.length < 6) return; land.push({ t: code, p, n: N(nm || '') }); };
for (const e of landE) {
  const t = e.tags || {}; const kind = t.landuse || t.leisure || t.amenity || t.natural;
  if (!kind) continue;
  if (e.type === 'way' && e.geometry) { if (kind === 'water' || t.natural === 'water') { waterP.push({ p: ring(e.geometry), n: N(t.name || '') }); continue; } pushLand(kind, e.geometry, t.name, e.id); }
  else if (e.type === 'relation') for (let p of joinRings((e.members || []).filter(m => m.role === 'outer' && m.geometry).map(m => ring(m.geometry)))) { // 大水面、大片農地：岸線分成好幾段，接成一圈才用；接不起來的（超出下載範圍）不要硬畫
    if (!closed(p)) continue; if (kind === 'water' || t.natural === 'water') { p = withIslands(p, joinRings(e.members.filter(m => m.role === 'inner' && m.geometry).map(m => ring(m.geometry)))); waterP.push({ p, n: N(t.name || '') }); } else if (LT[kind]) land.push({ t: LT[kind], p, n: N(t.name || '') });
  }
}
for (const e of roadsE) { const t = e.tags || {}; if (e.type === 'way' && t.highway === 'pedestrian' && t.area === 'yes' && e.geometry) pushLand('plaza', e.geometry, t.name, e.id); }

/* ---------- 建築 ---------- */
const BT = { house: 1, detached: 1, terrace: 1, residential: 2, apartments: 3, commercial: 4, retail: 4, office: 4, hotel: 4, industrial: 5, warehouse: 5, factory: 5, manufacture: 5, roof: 6, carport: 6, shed: 6, garage: 6, garages: 6, hut: 6, temple: 7, shrine: 7, church: 7, religious: 7, school: 8, university: 8, college: 8, kindergarten: 8, hospital: 9, train_station: 10, transportation: 10, public: 11, civic: 11, government: 11, yes: 0, construction: 12, greenhouse: 13, stadium: 11, sports_centre: 11, parking: 14 };
const bld = [];
let withH = 0, outside = 0;
const pipR = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const inDistrict = (x, z) => boundary.some(b => pipR(b, x, z)) || boundary.some(b => { for (let i = 0; i < b.length; i += 2) if (Math.abs(b[i] - x) < 150 && Math.abs(b[i + 1] - z) < 150) return true; return false; });
const addB = (t, g, id, p0) => {
  if (!p0 && (!g || g.length < 4)) return;
  const p = p0 || ring(g); if (p.length < 8) return;
  if (p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p.splice(p.length - 2, 2);
  if (p.length < 6) return;
  let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
  const area = Math.abs(a) / 2; if (area < 6) return;
  { let cx = 0, cz = 0; for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; } cx /= p.length / 2; cz /= p.length / 2; if (!inDistrict(cx, cz)) { outside++; return; } }
  const type = BT[t.building] !== undefined ? BT[t.building] : 0;
  let h = 0;
  if (t.height && !isNaN(parseFloat(t.height))) h = parseFloat(t.height);
  else if (t['building:levels'] && !isNaN(parseFloat(t['building:levels']))) h = parseFloat(t['building:levels']) * 3.2 + 0.6;
  if (h) withH++;
  const o = { p, t: type, a: Math.round(area) };
  if (h) o.h = Math.round(h * 10) / 10;
  if (t['building:min_level'] || t.min_height) o.m = 1;
  if (t.name) o.n = N(t.name);
  bld.push(o);
};
for (const e of bldE) {
  const t = e.tags || {};
  if (e.type === 'way' && e.geometry) addB(t, e.geometry, e.id);
  else if (e.type === 'relation') for (const p of joinRings((e.members || []).filter(m => m.role === 'outer' && m.geometry).map(m => ring(m.geometry)))) if (closed(p)) addB(Object.assign({}, t), null, e.id, p);
}

/* ---------- 店家與地標 ---------- */
const PC = {}; // 類別代碼
const cat = t => {
  if (t.railway === 'station') return 'station';
  if (t.highway === 'bus_stop') return 'bus';
  if (t.highway === 'traffic_signals') return 'signal';
  const a = t.amenity, s = t.shop, tu = t.tourism;
  if (a === 'police') return 'police'; if (a === 'hospital') return 'hospital'; if (a === 'clinic' || a === 'doctors' || a === 'dentist' || t.healthcare) return 'clinic';
  if (a === 'pharmacy' || s === 'chemist') return 'pharmacy'; if (a === 'fuel') return 'fuel'; if (a === 'bank' || a === 'atm') return 'bank';
  if (a === 'place_of_worship') return 'temple'; if (a === 'school' || a === 'university' || a === 'college' || a === 'kindergarten') return 'school';
  if (a === 'restaurant' || a === 'fast_food' || a === 'food_court') return 'food'; if (a === 'cafe' || a === 'ice_cream' || s === 'tea' || s === 'beverages' || s === 'coffee') return 'drink';
  if (a === 'bar' || a === 'pub' || a === 'nightclub' || a === 'karaoke_box') return 'bar';
  if (a === 'parking' || a === 'parking_entrance' || a === 'bicycle_parking' || a === 'motorcycle_parking') return 'parking';
  if (a === 'post_office') return 'post'; if (a === 'fire_station') return 'fire'; if (a === 'townhall' || t.office === 'government') return 'gov';
  if (a === 'marketplace') return 'market'; if (a === 'internet_cafe') return 'netcafe'; if (a === 'cinema' || a === 'theatre') return 'cinema';
  if (tu === 'hotel' || tu === 'motel' || tu === 'guest_house' || tu === 'hostel') return 'hotel';
  if (s === 'convenience') return 'convenience'; if (s === 'supermarket' || s === 'department_store' || s === 'mall' || s === 'wholesale') return 'mall';
  if (s === 'bakery' || s === 'confectionery' || s === 'butcher' || s === 'greengrocer' || s === 'seafood' || s === 'deli' || s === 'food') return 'foodshop';
  if (s === 'clothes' || s === 'shoes' || s === 'boutique' || s === 'fashion' || s === 'bag' || s === 'jewelry') return 'clothes';
  if (s === 'motorcycle' || s === 'car' || s === 'car_repair' || s === 'car_parts' || s === 'tyres' || s === 'bicycle' || a === 'car_wash') return 'vehicle';
  if (s === 'mobile_phone' || s === 'electronics' || s === 'computer') return 'phone';
  if (s === 'hairdresser' || s === 'beauty' || s === 'massage') return 'beauty';
  if (s === 'laundry' || s === 'dry_cleaning') return 'laundry'; if (s === 'lottery') return 'lottery';
  if (s === 'hardware' || s === 'doityourself' || s === 'trade') return 'hardware'; if (s === 'optician') return 'optician';
  if (s === 'books' || s === 'stationery') return 'books'; if (t.leisure === 'park') return 'park'; if (t.leisure) return 'leisure';
  if (t.office) return 'office'; if (s) return 'shop'; if (a === 'toilets' || a === 'bench' || a === 'waste_basket' || a === 'drinking_water' || a === 'vending_machine' || a === 'recycling') return null;
  if (a) return 'amenity'; if (tu) return 'tourism'; if (t.historic) return 'historic'; if (t.craft) return 'shop';
  return null;
};
const pois = [], signals = [], buses = [];
for (const e of poiE) {
  if (e.type !== 'node') continue; const t = e.tags || {}; const c = cat(t); if (!c) continue;
  const x = X(e.lon), z = Z(e.lat);
  if (c === 'signal') { signals.push(x, z); continue; }
  const nm = t.name || t.brand || t['name:zh'] || '';
  if (c === 'bus') { buses.push({ x, z, n: N(nm) }); continue; }
  if (!nm && c !== 'fuel' && c !== 'convenience') continue;
  PC[c] = (PC[c] || 0) + 1;
  pois.push({ x, z, c, n: N(nm || (c === 'fuel' ? '加油站' : '便利商店')) });
}
// 有名字的區域建築（車站、廟、學校、醫院）也算地標
for (const e of bldE) { const t = e.tags || {}; if (!t.name || !e.bounds) continue; const c = cat(t) || (t.building === 'temple' ? 'temple' : t.building === 'train_station' ? 'station' : 'bldg'); if (c === 'parking') continue; pois.push({ x: X((e.bounds.minlon + e.bounds.maxlon) / 2), z: Z((e.bounds.minlat + e.bounds.maxlat) / 2), c, n: N(t.name), area: 2 }); }
for (const e of landE) { const t = e.tags || {}; if (!t.name || !e.bounds) continue; const c = cat(t); if (!c || c === 'parking') continue; pois.push({ x: X((e.bounds.minlon + e.bounds.maxlon) / 2), z: Z((e.bounds.minlat + e.bounds.maxlat) / 2), c, n: N(t.name), area: 1 }); }

/* ---------- 輸出 ---------- */
let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9;
for (const b of boundary) for (let i = 0; i < b.length; i += 2) { minx = Math.min(minx, b[i]); maxx = Math.max(maxx, b[i]); minz = Math.min(minz, b[i + 1]); maxz = Math.max(maxz, b[i + 1]); }
const data = { v: 1, origin: { lat: LAT0, lon: LON0 }, bounds: [minx, minz, maxx, maxz], boundary, names, roads, rails, waterL, waterP, land, bld, pois, buses, signals, junctions: jn,
  credit: '地圖資料 © OpenStreetMap contributors（ODbL）' };
const js = '/* 地圖資料：© OpenStreetMap contributors，依 ODbL 授權使用。由 osm2game.js 轉換。 */\nwindow.ZHONGLI_MAP = ' + JSON.stringify(data) + ';\n';
fs.writeFileSync(outFile, js);
console.log(JSON.stringify({ station: st ? st.tags.name : 'default', origin: [LAT0, LON0], bounds: data.bounds.map(Math.round), roads: roads.length, byClass: roads.reduce((a, r) => { a[r.c] = (a[r.c] || 0) + 1; return a; }, {}), rails: rails.length, waterL: waterL.length, waterP: waterP.length, land: land.length, bld: bld.length, bldWithHeight: withH, bldOutside: outside, pois: pois.length, poiCats: PC, buses: buses.length, signals: signals.length / 2, junctions: jn, names: names.length, MB: (js.length / 1048576).toFixed(1) }));
