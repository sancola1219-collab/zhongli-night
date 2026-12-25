/* 龍潭大池：組裝 → 算光 → 存檔。圖集跟老街共用（assets/oldstreet/atlas.webp）
   node tools/pond/main.js [--fast] [--only bridge,nine…] [--shot 機位檔.json] */
const C = require('../oldstreet/common'), F = require('./frame'), path = require('path'), fs = require('fs'), arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const PARTS = ['bridge', 'nine', 'west', 'temple', 'shore'];
(async () => {
  const { K, A, AT } = C.make(177), H = require('../oldstreet/parts')(K, A, AT), only = arg('only') ? String(arg('only')).split(',') : PARTS, t0 = Date.now(); K.mat('conc'); require('../oldstreet/trees')(K, A, AT); K.street = { from: [[80, 0]], box: [-22, -16, 172, 16] }; K.floorBox = { max: 2.5 };
  for (const p of PARTS) if (only.includes(p) && fs.existsSync(path.join(__dirname, p + '.js'))) { const a = K.count(); K.keep(() => require('./' + p)(K, A, AT, H)); const b = K.count(); console.log(p + '：三角形 ' + (b.t - a.t) + '、小物件 ' + (b.inst - a.inst)); }
  if (arg('soft')) fs.rmSync(path.join(C.M.TMP, 'light-pond.bin'), { force: true }); /* 預覽要用到擋光的資料，暫存裡沒有 */
  const name = 'ltpond', fast = !!arg('fast'), S = fast ? 1024 : 2048, { r, B } = await C.save(K, name, { W: S, H: S, r1: fast ? 5 : 14, r2: fast ? 10 : 48, k: fast ? 0.5 : 1, ry: F.RY, cache: 'light-pond' });
  const pl = require('../bake/plan')(K, name, { root: C.ROOT, low: false, houses: false, hs: only.includes('temple') ? [[17, [[238.8,5.3],[196.6,21.5],[205.9,45.8],[248.1,29.6]]] /* 只有大殿：拜亭走得進去 */, [8, [[175.8, 7.6], [194.5, 50.9], [184.8, 55.1], [166.8, 11.2]]]] : [], grow: 0, clear: only.includes('shore') ? [require('./shore').ISLE] : [] }); console.log('平面圖：' + JSON.stringify({ bytes: pl.bytes, houses: pl.houses, doors: pl.doors })); await C.M.toWebp([{ png: name + '.png', out: 'assets/' + name + '/light.webp', q: 0.9 }]);
  console.log('組裝到存檔 ' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒；檔案 ' + Math.round(r.bytes / 1024) + ' KB'); const so = arg('soft'); if (so) await require('../bake/soft').soft(K, B, Object.assign({ ry: F.RY }, JSON.parse(fs.readFileSync(so, 'utf8')))); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
