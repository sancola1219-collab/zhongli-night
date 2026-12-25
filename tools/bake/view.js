/* 預覽：require('./view')({ name, cams, size, out }) → 每個機位存一張 jpg。或 node tools/bake/view.js 設定.json */
const fs = require('fs'), path = require('path'), { run, ROOT } = require('./chrome'), { TMP } = require('./mats');
async function view(o) { fs.mkdirSync(o.out, { recursive: true }); fs.writeFileSync(path.join(TMP, 'view.json'), JSON.stringify(o)); await run({ page: 'tools/bake/view.html', size: (o.size || [1280, 800]).join('x'), who: '老街預覽', dirs: { tmp: TMP, out: o.out, root: ROOT }, minmb: 350, timeout: 180 }); try { fs.unlinkSync(path.join(TMP, 'todo.json')); } catch (e) { /* 沒有要轉的 */ } }
module.exports = view; if (require.main === module) view(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))).catch(e => { console.error(e); process.exit(1); });
