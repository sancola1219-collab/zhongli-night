'use strict';
/* 排隊：很吃電腦的工作（烘怪物模型）同時最多 3 個，其他的等到有空位再開始。
   指令（最簡單，不用改程式）：
     node tools/undead/slot.js run hound -- node tools/undead/beasts.js hound --fast --out 資料夾    （排到了才執行後面那一串，做完自動讓位；沒設 SHARP 會自動補上）
     node tools/undead/slot.js                                                                    （看現在誰在做、誰在等）
   程式裡：
     const free = await require('./slot').take('hound'); try { …烘模型… } finally { free(); }
     不能用 await 的地方：const free = require('./slot').takeSync('hound');
   - 先來的先做。每個位子是暫存資料夾裡的一個小檔案，裡面寫程式編號；程式結束、當掉、被關掉，位子都會自動空出來。
   - 忘了讓位也沒關係，程式結束時會自己放掉；佔著超過 40 分鐘的當成壞掉，讓給下一個。
   - 記憶體剩不到 700 MB 而且已經有別人在烤，就算還有空位也先等，免得整台電腦卡住（只有自己一個的時候照樣開始）。
     別人剛開始 5 秒內還沒吃滿記憶體，這時候要剩 1100 MB 以上才跟著開始。看圖（view 那一排）只吃 200 MB、幾秒就好：剩不到 350 MB 才等，最多等 20 秒，不會被一直在烤的人擋住。
   - take(名字, { pool: 'view', max: 4 }) 可以另外開一排（view.js 用這個限制同時畫圖的數量）。 */
const fs = require('fs'), os = require('os'), path = require('path');
const DIR = path.join(os.tmpdir(), 'zn-bake-slots'), OLD = 40 * 60e3, MAX = 3, LOWMEM = 700 * 1048576, mine = new Set(); let hooked = false, seq = 0;
const alive = p => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } }; // EPERM：程式在，只是不是我們的
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }, del = f => { try { fs.unlinkSync(f); return true; } catch (e) { return false; } };
const ageOf = f => { try { return Date.now() - fs.statSync(f).mtimeMs; } catch (e) { return 0; } };
/* 壞掉的位子：寫的程式都不在了、佔太久、或檔案寫到一半就斷了（給 3 秒寫完） */
const dead = (f, d) => d ? !(d.pids || []).some(alive) || Date.now() - d.t > OLD : ageOf(f) > 3000;
/* 清掉壞掉的位子：同一時間只有一個程式可以清，清之前再確認一次，不會誤刪別人剛拿到的 */
function clean(f) { const k = path.join(DIR, 'clean.lock'); let fd; try { fd = fs.openSync(k, 'wx'); } catch (e) { if (ageOf(k) > 5000) del(k); return; } try { if (fs.existsSync(f) && dead(f, read(f))) del(f); } finally { fs.closeSync(fd); del(k); } }
function hook() { if (hooked) return; hooked = true; const all = () => { for (const f of mine) del(f); mine.clear(); }; process.on('exit', all); for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) { try { process.on(s, () => { all(); process.exit(130); }); } catch (e) { /* 這個系統沒有這種訊號 */ } } }
function setup(name, o) { fs.mkdirSync(DIR, { recursive: true }); hook(); o = Object.assign({ pool: 'bake', max: MAX }, o || {}); const t = Date.now(), tk = path.join(DIR, `${o.pool}-wait-${t}-${process.pid}-${++seq}.q`); fs.writeFileSync(tk, JSON.stringify({ pids: [process.pid], name, t })); mine.add(tk); return { o, name, tk, t }; }
/* 試一次：輪到自己而且有空位就拿下，回傳「讓位」的函式；還沒輪到回傳 null */
function attempt(q) {
  const { o, name, tk } = q, me = path.basename(tk), slot = i => path.join(DIR, `${o.pool}-${i}.lock`), W = o.pool + '-wait-', key = f => f.slice(W.length, -2).split('-').map(Number); let free = 0; for (let i = 0; i < o.max; i++) { const f = slot(i); if (fs.existsSync(f) && dead(f, read(f))) clean(f); if (!fs.existsSync(f)) free++; }
  if (!free) return null; q.mem = false; const bk = list('bake').busy, fm = os.freemem(), view = o.pool !== 'bake'; if (bk.length && (view ? fm < LOWMEM / 2 && Date.now() - q.t < 20000 : fm < LOWMEM || (fm < LOWMEM + 400 * 1048576 && bk.some(b => Date.now() - b.t < 5000)))) { q.mem = true; return null; } let before = 0; const b = key(me); for (const f of fs.readdirSync(DIR)) if (f.startsWith(W) && f !== me) { const p = path.join(DIR, f), d = read(p); if (d ? !d.pids.some(alive) : ageOf(p) > 3000) { del(p); continue; } const a = key(f); if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) before++; }
  if (before >= free) return null;
  for (let i = 0; i < o.max; i++) { const f = slot(i), d = { pids: [process.pid], name, t: Date.now() }; let fd; try { fd = fs.openSync(f, 'wx'); } catch (e) { continue; } fs.writeSync(fd, JSON.stringify(d)); fs.closeSync(fd); mine.add(f); del(tk); mine.delete(tk); const rel = () => { if (mine.delete(f)) del(f); }; rel.add = pid => { d.pids.push(pid); fs.writeFileSync(f, JSON.stringify(d)); }; rel.slot = i; return rel; }
  return null;
}
const say = (q, w) => { if (!q.o.quiet && !q.said && w > 1500) { q.said = true; console.log(`［排隊］${q.name}：${q.mem ? `記憶體只剩 ${os.freemem() / 1048576 | 0} MB，等別人做完再開始…` : '前面還有人在做，等空位…'}（在做：${list(q.o.pool).busy.map(b => b.name).join('、') || list('bake').busy.map(b => b.name).join('、')}）`); } }, done = (q, t0) => { if (q.said) console.log(`［排隊］${q.name}：輪到了，等了 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`); };
async function take(name, o) { const q = setup(name, o), t0 = Date.now(); for (;;) { const r = attempt(q); if (r) { done(q, t0); return r; } say(q, Date.now() - t0); await new Promise(k => setTimeout(k, 250 + Math.random() * 250)); } }
function takeSync(name, o) { const q = setup(name, o), t0 = Date.now(), s = new Int32Array(new SharedArrayBuffer(4)); for (;;) { const r = attempt(q); if (r) { done(q, t0); return r; } say(q, Date.now() - t0); Atomics.wait(s, 0, 0, 250 + Math.random() * 250); } }
function list(pool) { pool = pool || 'bake'; const R = { busy: [], wait: [] }; if (!fs.existsSync(DIR)) return R; for (const f of fs.readdirSync(DIR)) { if (!f.startsWith(pool + '-')) continue; const p = path.join(DIR, f), d = read(p); if (!d || !d.pids.some(alive)) continue; (f.includes('-wait-') ? R.wait : R.busy).push(Object.assign({ sec: Math.round((Date.now() - d.t) / 1000) }, d)); } R.busy.sort((a, b) => a.t - b.t); R.wait.sort((a, b) => a.t - b.t); return R; }
/* 沒設環境變數 SHARP 的話，自己找一下再交給烘模型的程式（不然會烤到最後要存圖才失敗） */
function sharpEnv() { if (process.env.SHARP) return {}; for (const t of ['clawdbot/node_modules/sharp', 'sharp']) { const p = path.join(process.env.APPDATA || '', 'npm/node_modules', t); if (fs.existsSync(p)) return { SHARP: p }; } return {}; }
module.exports = { take, takeSync, list, DIR, MAX };

if (require.main === module) (async () => {
  const a = process.argv.slice(2);
  if (a[0] === 'run') { const i = a.indexOf('--'); if (i < 2 || !a[i + 1]) { console.log('用法：node tools/undead/slot.js run 名字 -- 指令…'); process.exit(2); } const free = await take(a.slice(1, i).join(' ')), c = require('child_process').spawn(a[i + 1] === 'node' ? process.execPath : a[i + 1], a.slice(i + 2), { stdio: 'inherit', env: Object.assign({}, process.env, sharpEnv()) }); if (c.pid) free.add(c.pid); c.on('error', e => { console.error('執行不起來：' + e.message); process.exit(1); }); c.on('exit', code => { free(); process.exit(code === null ? 1 : code); }); return; }
  for (const [pool, nm, mx] of [['bake', '烘模型', MAX], ['view', '畫圖', 4]]) { const L = list(pool); console.log(`${nm}：在做 ${L.busy.length}／${mx}${L.busy.length ? '（' + L.busy.map(b => `${b.name} ${b.sec} 秒`).join('、') + '）' : ''}，在等 ${L.wait.length}${L.wait.length ? '（' + L.wait.map(b => b.name).join('、') + '）' : ''}`); } console.log(`記憶體還剩 ${os.freemem() / 1048576 | 0} MB`);
})();
