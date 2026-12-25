/* 桃園車站和站前廣場：組裝 → 算光 → 存檔。圖集是自己的（assets/tystation/atlas.webp）
   node tools/station/main.js [--fast] [--only station,plaza,store] [--soft 機位檔.json]；圖集改了先跑 node tools/oldstreet/mkatlas.js --set station */
const C = require('../oldstreet/common'), F = require('./frame'), path = require('path'), fs = require('fs'), arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const PARTS = ['station', 'plaza', 'store'];
(async () => {
  const at = require('./atlas').AT, { K, A, AT } = C.make(263, { AT: at }); K.lodF = 1; const H = require('../oldstreet/parts')(K, A, AT), only = arg('only') ? String(arg('only')).split(',') : PARTS, t0 = Date.now(); K.mat('conc'); require('../oldstreet/trees')(K, A, AT); K.street = { from: [[0, 27]], box: [-46, 0, 94, 60] }; K.floorBox = { max: 2.5 };
  for (const p of PARTS) if (only.includes(p)) { const a = K.count(); K.keep(() => require('./' + p)(K, A, AT, H)); const b = K.count(); console.log(p + '：三角形 ' + (b.t - a.t) + '、小物件 ' + (b.inst - a.inst)); }
  if (arg('soft')) fs.rmSync(path.join(C.M.TMP, 'light-tystation.bin'), { force: true });
  const name = 'tystation', fast = !!arg('fast'), S = 2048, { r, B: LB } = await C.save(K, name, { W: S, H: S, r1: fast ? 5 : 14, r2: fast ? 10 : 48, k: fast ? 0.5 : 1, ry: F.RY, cache: 'light-tystation' });
  const pl = require('../bake/plan')(K, name, { root: C.ROOT, low: false, houses: false, hs: [[10, [[-44, 0.9], [-44, 11], [44, 11], [44, 0.9]]], [30, [[-53.5, 58.9], [-52, 104], [10.6, 104], [9.6, 56.9]]]], grow: 0, top: 6, clear: [[[-77, 7], [-44, 1], [92, 1], [92, 58], [80, 58], [61, 72], [62, 104], [-52, 104], [-54, 56], [-77, 46]]] }); console.log('平面圖：' + JSON.stringify({ bytes: pl.bytes, houses: pl.houses, doors: pl.doors })); await C.M.toWebp([{ png: name + '.png', out: 'assets/' + name + '/light.webp', q: 0.9 }]);
  console.log('組裝到存檔 ' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒；檔案 ' + Math.round(r.bytes / 1024) + ' KB'); const so = arg('soft'); if (so) await require('../bake/soft').soft(K, LB, Object.assign({ ry: F.RY }, JSON.parse(fs.readFileSync(so, 'utf8')))); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
