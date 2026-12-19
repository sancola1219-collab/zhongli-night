// 下載一個行政區的 OpenStreetMap 資料（道路鐵路水、建築、土地使用、店家，各一個 JSON 檔），給 osm2game.js 轉檔用
// 用法：node tools/osm_region.js <行政區名稱，例：龍潭區> <資料夾> [--dry]   （--dry：只寫出查詢內容，不下載）
// 資料很大（一區幾十 MB），放在專案外面的暫存資料夾就好，不要放進 repo。
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const IDS = { '桃園區': 2665196, '八德區': 2539146, '龍潭區': 3425979, '平鎮區': 3506753, '中壢區': 1526714 }; // OpenStreetMap 的行政區關係編號：直接用編號查，公開查詢站的負擔小很多
const [, , name, dir] = process.argv; if (!name || !dir) { console.error('用法見檔案開頭'); process.exit(1); }
if (!IDS[name]) { console.error('沒有 ' + name + ' 的編號，先到 openstreetmap.org 查好加進 IDS'); process.exit(1); }
const A = 'area(' + (3600000000 + IDS[name]) + ')->.a;', T = '';
const Q = {
  roads: '[out:json][timeout:120][maxsize:268435456];' + T + A + '(way["highway"](area.a);way["railway"](area.a);way["waterway"](area.a);way["natural"="water"](area.a);rel(' + IDS[name] + '););out body geom qt;',
  bld: '[out:json][timeout:180][maxsize:268435456];' + T + A + 'way["building"](area.a);out tags geom qt;rel["building"](area.a);out body geom qt;',
  land: '[out:json][timeout:120][maxsize:268435456];' + T + A + '(way["landuse"](area.a);way["leisure"](area.a);way["amenity"](area.a);way["natural"](area.a););out tags geom qt;(rel["landuse"](area.a);rel["leisure"](area.a);rel["natural"="water"](area.a););out body geom qt;',
  poi: '[out:json][timeout:60][maxsize:134217728];' + T + A + '(' + ['"shop"', '"amenity"', '"tourism"', '"office"', '"leisure"', '"craft"', '"healthcare"', '"highway"="bus_stop"', '"highway"="traffic_signals"', '"railway"="station"', '"historic"'].map(k => 'node[' + k + '](area.a);').join('') + ');out body qt;',
};
fs.mkdirSync(dir, { recursive: true });
for (const k in Q) {
  const q = path.join(dir, 'q_' + k + '.txt'), o = path.join(dir, k + '.json'); fs.writeFileSync(q, Q[k]);
  if (process.argv.includes('--dry')) { console.log(k + '：' + Q[k] + '\n'); continue; }
  if (fs.existsSync(o)) { console.log(k + ' 已經有了，略過'); continue; }
  console.log('下載 ' + name + ' ' + k); const r = spawnSync(process.execPath, [path.join(__dirname, 'osm_fetch.js'), o, q], { stdio: 'inherit' }); if (r.status) process.exit(r.status);
}
