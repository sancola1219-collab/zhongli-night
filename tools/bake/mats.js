/* 共用材質存檔：node tools/bake/mats.js [只算某幾種…] → assets/kit/mats.json、mat0.webp… */
const X = require('./tex'), png = require('./png'), fs = require('fs'), path = require('path'), os = require('os'), { run, ROOT } = require('./chrome'), S = X.S, B = 8, P = S + B * 2;
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
if (!isMainThread && workerData && workerData.tex) { for (const i of workerData.tex) parentPort.postMessage([i, X.render(X.list[i])]); }
const renderAll = async () => { const n = X.list.length, th = Math.min(9, n), out = []; await Promise.all(Array.from({ length: th }, (_, t) => new Promise((ok, no) => { const L = X.list.map((_, i) => i).filter(i => i % th === t), w = new Worker(__filename, { workerData: { tex: L } }); let k = 0; w.on('message', q => { out[q[0]] = q[1]; if (++k === L.length) ok(); }); w.on('error', no); }))); return out; };
const TMP = path.join(os.tmpdir(), 'zn-bake'); fs.mkdirSync(TMP, { recursive: true });
/* 電腦上有 sharp 就直接轉（快、不用開瀏覽器）；沒有才開瀏覽器轉 */
function findSharp() { for (const p of [process.env.SHARP, 'sharp', path.join(process.env.APPDATA || '', 'npm/node_modules/clawdbot/node_modules/sharp'), path.join(process.env.APPDATA || '', 'npm/node_modules/sharp')]) { if (!p) continue; try { return require(p); } catch (e) { /* 沒有就試下一個 */ } } return null; }
async function toWebp(list) { const sh = findSharp(); if (sh) { for (const q of list) { fs.mkdirSync(path.dirname(path.join(ROOT, q.out)), { recursive: true }); await sh(path.join(TMP, q.png)).webp({ quality: Math.round((q.q || 0.8) * 100), alphaQuality: 100, effort: 5 }).toFile(path.join(ROOT, q.out)); } return; } fs.writeFileSync(path.join(TMP, 'webp.json'), JSON.stringify(list)); await run({ page: 'tools/bake/webp.html', who: '材質轉檔', dirs: { tmp: TMP, root: ROOT }, minmb: 350 }); }
/* 等下次開瀏覽器再一起做的轉檔 */
function later(list, atlas) { const f = path.join(TMP, 'todo.json'); let t = { webp: [], atlas: false }; try { t = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* 沒有就新的 */ } for (const q of list || []) { t.webp = t.webp.filter(p => p.out !== q.out); t.webp.push(q); } if (atlas) t.atlas = true; fs.writeFileSync(f, JSON.stringify(t)); }
const AVG = path.join(ROOT, 'assets/kit/mats.json');
/* 給零件庫用：材質表加上平均顏色（算過一次就記在 mats.json） */
function table() { const J = JSON.parse(fs.readFileSync(AVG, 'utf8')); X.list.forEach((m, i) => { if (!J[i] || J[i].name !== m.name) throw new Error('材質表舊了，先跑 tools/bake/mats.js'); m.avg = m.noavg ? [1, 1, 1] : J[i].avg; }); return Object.assign({}, X.mats); }
module.exports = { toWebp, table, later, TMP, findSharp };
if (require.main === module && isMainThread) (async () => {
  const J = [], list = [], RD = await renderAll(); for (let f = 0; f * 6 < X.list.length; f++) { const L = X.list.slice(f * 6, f * 6 + 6), W = P * 3, H = P * 6, o = new Uint8Array(W * H * 3); L.forEach((m, k) => { const r = RD[f * 6 + k]; for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const j = X.md(y - B, S) * S + X.md(x - B, S), a = ((k * P + y) * W + x) * 3; for (let q = 0; q < 3; q++) { o[a + q] = r.rgb[j * 3 + q]; o[a + P * 3 + q] = r.nx[j]; o[a + P * 6 + q] = r.ny[j]; } } J.push({ name: m.name, size: m.size, gl: m.gl, avg: r.avg.map(v => +v.toFixed(4)), bump: m.bump }); }); png(path.join(TMP, 'mat' + f + '.png'), W, H, o, 3); list.push({ png: 'mat' + f + '.png', out: 'assets/kit/mat' + f + '.webp', q: 0.8 }); }
  fs.mkdirSync(path.join(ROOT, 'assets/kit'), { recursive: true }); fs.writeFileSync(AVG, JSON.stringify(J)); if (process.argv.includes('--later')) { later(list); console.log('材質 ' + J.length + ' 種，等下次預覽一起轉檔'); process.exit(0); } await toWebp(list); console.log('材質 ' + J.length + ' 種'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
