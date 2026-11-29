// 本機伺服器：雙擊「啟動遊戲.bat」會執行這個檔案，並自動用瀏覽器打開遊戲。
// 真人模型要透過伺服器才載得到，所以請用啟動檔開，不要直接雙擊 index.html。
const http = require('http'), fs = require('fs'), path = require('path'), { exec } = require('child_process');
const ROOT = __dirname, OPEN = process.argv.includes('--open');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});
let port = +process.env.PORT || 8123, tries = 0;
server.on('error', e => { // 這個連接埠被別的程式用了：換下一個
  if (e.code === 'EADDRINUSE' && tries++ < 20) { port++; server.listen(port); } else { console.error(e.message); process.exit(1); }
});
server.on('listening', () => {
  const url = 'http://localhost:' + port;
  console.log('Game is running at ' + url);
  console.log('Keep this window open while playing. Close it to stop.');
  if (OPEN) exec('start "" "' + url + '"');
});
server.listen(port);
