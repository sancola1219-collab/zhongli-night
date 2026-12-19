// 向 Overpass（OpenStreetMap）查詢，輪流試幾個鏡像站，失敗就等一下再試
// 用法：node osm_fetch.js <輸出檔> <查詢檔>
const fs = require('fs'), https = require('https');
const out = process.argv[2], query = fs.readFileSync(process.argv[3], 'utf8');
const HOSTS = (process.env.OSM_HOSTS || 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter').split(','), TRY = +process.env.OSM_TRY || 4; // 其他站壞掉的時候可以只留一個（環境變數 OSM_HOSTS）
function post(url) {
  return new Promise((ok, no) => {
    const body = 'data=' + encodeURIComponent(query), u = new URL(url);
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: 'POST', timeout: 400000, headers: { 'User-Agent': 'generic-map-client', 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, r => {
      const ch = []; r.on('data', d => ch.push(d)); r.on('end', () => { const b = Buffer.concat(ch); if (r.statusCode !== 200) return no(new Error(r.statusCode + ' ' + b.slice(0, 120))); ok(b); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', no); req.write(body); req.end();
  });
}
(async () => {
  let wait = +process.env.OSM_WAIT || 20; // 公開的查詢站：失敗就多等一會，不要連續一直問
  for (let round = 0; round < TRY; round++) for (const h of HOSTS) {
    try {
      const t0 = Date.now(); const b = await post(h);
      if (b.slice(0, 1).toString() !== '{') throw new Error('not json: ' + b.toString().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 400));
      const js = JSON.parse(b); if (!js.elements || js.elements.length < 5) throw new Error('empty result'); fs.writeFileSync(out, b);
      console.log('OK', h, (b.length / 1048576).toFixed(2) + ' MB', ((Date.now() - t0) / 1000).toFixed(0) + ' s'); return;
    } catch (e) { console.log('fail', h, String(e.message).replace(/\s+/g, ' ').slice(0, 400)); await new Promise(r => setTimeout(r, wait * 1000)); wait = Math.min(180, wait * 1.5); }
  }
  console.log('GAVE UP'); process.exit(1);
})();
