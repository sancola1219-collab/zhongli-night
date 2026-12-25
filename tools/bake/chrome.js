/* 離線工具用的瀏覽器（遊戲不會載入這個檔案）：排隊（和拍照工具同一條隊伍，整台電腦一次只開一個）→ 開一個看不見視窗的 Chrome → 開一個頁面 → 頁面自己做事、存檔 → 關掉。
   run({ page: '頁面（相對於專案資料夾）', q: {網址參數}, size: '1280x800', who, minmb, dirs: {別名: 資料夾} })
   頁面裡可以用：log(字)、await save('別名/檔名', Blob | ArrayBuffer | 'data:…' | 字串)、done()、fail(訊息)；讀檔用 fetch('/檔案') 或 fetch('/@別名/檔案') */
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms)), alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function run(o) {
  const Q = path.join(os.tmpdir(), 'zn-game-queue'); fs.mkdirSync(Q, { recursive: true });
  const ticket = path.join(Q, Date.now() + '-' + process.pid + '.json'); fs.writeFileSync(ticket, JSON.stringify({ pid: process.pid, who: o.who || 'bake', files: [o.page], at: new Date().toLocaleTimeString() }));
  let chrome = null, prof = null, srv = null, ws = null, over = false, res = null, rej = null; const fin = new Promise((r, n) => { res = r; rej = n; }); fin.catch(() => {});
  const clean = async () => {
    if (over) return; over = true; try { if (ws) ws.close(); } catch (e) { /* 已經關了 */ }
    if (chrome) { await new Promise(r => { const k = spawn('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' }); k.on('exit', r); k.on('error', r); }); }
    try { srv && srv.close(); srv && srv.closeAllConnections && srv.closeAllConnections(); } catch (e) { /* 沒開 */ } await sleep(700);
    try { fs.unlinkSync(ticket); } catch (e) { /* 沒有了 */ } try { if (prof) fs.rmSync(prof, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }); } catch (e) { /* 留著也沒關係 */ }
  };
  const sig = () => clean().then(() => process.exit(130)); process.on('SIGINT', sig); process.on('SIGTERM', sig);
  try {
    for (let told = '';;) { // 排隊
      const L = fs.readdirSync(Q).filter(f => f.endsWith('.json')).sort(); let first = null;
      for (const f of L) { let j = null; try { j = JSON.parse(fs.readFileSync(path.join(Q, f), 'utf8')); } catch (e) { continue; } if (!alive(j.pid)) { try { fs.unlinkSync(path.join(Q, f)); } catch (e) { /* 別人清了 */ } continue; } first = [f, j]; break; }
      if (!first || first[0] === path.basename(ticket)) { const mb = os.freemem() / 1048576; if (mb >= (o.minmb || 600)) break; if (told !== 'm') { told = 'm'; console.log('記憶體只剩 ' + Math.round(mb) + ' MB，等一下再開…'); } }
      else if (told !== first[0]) { told = first[0]; console.log('排隊中，前面是 ' + first[1].who); }
      await sleep(700);
    }
    const dirs = o.dirs || {}, real = p => { const m = /^\/?@([^/]+)\/(.*)$/.exec(p); const base = m ? dirs[m[1]] : ROOT; if (!base) return null; const f = path.normalize(path.join(base, m ? m[2] : p)); return f.startsWith(path.normalize(base)) ? f : null; };
    srv = http.createServer((q, r) => {
      const p = decodeURIComponent(q.url.split('?')[0]);
      if (q.method === 'PUT') { const f = real(p.replace(/^\/__save\//, '@')); if (!f) { r.writeHead(403); r.end(); return; } const b = []; q.on('data', d => b.push(d)); q.on('end', () => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat(b)); r.writeHead(200); r.end('ok'); }); return; }
      const f = real(p); if (!f) { r.writeHead(403); r.end(); return; } fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); });
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r)); const [w, h] = (o.size || '1280x800').split('x').map(Number);
    const url = 'http://127.0.0.1:' + srv.address().port + '/' + o.page + '?' + new URLSearchParams(o.q || {}).toString();
    prof = fs.mkdtempSync(path.join(os.tmpdir(), 'zn-prof-')); const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
    chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=' + w + ',' + h, 'about:blank'], { stdio: 'ignore' });
    let port = 0; for (let i = 0; i < 160 && !port; i++) { await sleep(150); try { port = +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* 還沒好 */ } } if (!port) throw new Error('Chrome 沒有啟動');
    const pg = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(p => p.type === 'page'); ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, n) => { ws.onopen = r; ws.onerror = n; });
    let id = 0; const wait = {}, send = (method, params) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
    ws.onclose = () => { if (!over) rej(new Error('Chrome 斷線')); };
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; return; }
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; rej(new Error('頁面錯誤：' + String((d.exception && d.exception.description) || d.text).slice(0, 1500))); }
      if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) console.log('console.' + m.params.type + '：' + m.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 1800));
      if (m.method === 'Runtime.bindingCalled') { const q = JSON.parse(m.params.payload); if (q.log !== undefined) console.log(q.log); if (q.done) res(q.v); if (q.fail) rej(new Error(q.fail)); } };
    await send('Runtime.enable'); await send('Page.enable'); await send('Runtime.addBinding', { name: '__node' }); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.log = s => __node(JSON.stringify({ log: String(s) })); window.done = v => __node(JSON.stringify({ done: 1, v })); window.fail = s => __node(JSON.stringify({ fail: String(s && s.stack || s) }));
      window.save = async (name, b) => { if (typeof b === 'string' && b.startsWith('data:')) b = await (await fetch(b)).blob(); const r = await fetch('/__save/' + name.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: b }); if (!r.ok) throw new Error('存檔失敗 ' + name); };
      window.addEventListener('unhandledrejection', e => fail(e.reason));` });
    await send('Page.navigate', { url }); const t = setTimeout(() => rej(new Error('逾時')), (o.timeout || 600) * 1000); const v = await fin; clearTimeout(t); await clean(); return v;
  } catch (e) { await clean(); throw e; }
}
module.exports = { run, ROOT };
