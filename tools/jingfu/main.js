/* 桃園景福宮（大廟）：組裝 → 算光 → 存檔。圖集跟老街共用（assets/oldstreet/atlas.webp）
   node tools/jingfu/main.js [--fast] [--only temple,gates,plaza] [--shot 機位檔.json] [--soft 機位檔.json] */
const C = require('../oldstreet/common'), F = require('./frame'), path = require('path'), fs = require('fs'), arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const PARTS = ['temple', 'gates', 'plaza'];
(async () => {
  const { K, A, AT } = C.make(263); K.lodF = 1; const H = require('../oldstreet/parts')(K, A, AT), only = arg('only') ? String(arg('only')).split(',') : PARTS, t0 = Date.now(); K.mat('conc'); require('../oldstreet/trees')(K, A, AT); K.street = { from: [[0, 20]], box: [-20, -34, 20, 52] }; K.floorBox = { max: 2.5 };
  const B = require('../oldstreet/hall')(K, A, AT, 3391); for (const p of PARTS) if (only.includes(p)) { const a = K.count(); K.keep(() => require('./' + p)(K, A, AT, H, B)); const b = K.count(); console.log(p + '：三角形 ' + (b.t - a.t) + '、小物件 ' + (b.inst - a.inst)); }
  if (arg('soft')) fs.rmSync(path.join(C.M.TMP, 'light-jingfu.bin'), { force: true });
  const name = 'jingfu', fast = !!arg('fast'), S = 2048, { r, B: LB } = await C.save(K, name, { W: S, H: S, r1: fast ? 5 : 14, r2: fast ? 10 : 48, k: fast ? 0.5 : 1, ry: F.RY, cache: 'light-jingfu' });
  const pl = require('../bake/plan')(K, name, { root: C.ROOT, low: false, houses: false, hs: [[12, [[-12, -3.4], [12, -3.4], [12, -30], [-12, -30]]]], grow: 0, clear: [require('./plaza').BLOCK] }); console.log('平面圖：' + JSON.stringify({ bytes: pl.bytes, houses: pl.houses, doors: pl.doors })); await C.M.toWebp([{ png: name + '.png', out: 'assets/' + name + '/light.webp', q: 0.9 }]);
  console.log('組裝到存檔 ' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒；檔案 ' + Math.round(r.bytes / 1024) + ' KB'); const so = arg('soft'); if (so) await require('../bake/soft').soft(K, LB, Object.assign({ ry: F.RY }, JSON.parse(fs.readFileSync(so, 'utf8')))); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
