'use strict';
/* 不用開遊戲就能看怪物的模型和動作（畫圖在 viewgl.js，排隊在 slot.js）。全部在專案資料夾裡執行。

   一、模型單（8 格：前、後、左、右、上、斜前、頭部特寫、和 1.75 公尺的人站在一起），一張約 5～8 秒（別人正在烤模型時會到 20 秒）
     node tools/undead/view.js sheet titan --out 圖.jpg
     --night 晚上（月光＋路燈暖光，看得出哪裡會發光）　--clock 17 指定幾點　--rest 剛雕好攤開的樣子（不跑動作）
     --sun 180 把太陽轉到背後，看背光面（遊戲裡一半的時間看到的是這一面，不可以黑成一團）
     --view 斜前,左　只要這幾個角度（格子會變大）；也可以寫 角度,俯仰，例如 --view 35,10　或好幾個 --view "35,10;90,5"
     --zoom head　放大某根骨頭（或 --zoom 1.2,3.4,0.5 放大某一點）　--r 1.5 看多大範圍（公尺）
     --act swipe --t 0.6　擺成某一招第 0.6 秒的樣子再拍（可以配 --view、--zoom）　--prop 改看跟身體同一個檔的小東西（丟出去的招牌）
   二、動作連續格（預設 12 格，每格標時間），一張約 7～15 秒
     node tools/undead/view.js strip titan --act swipe --from 0 --to 1.4 --n 12 --out 圖.jpg
     node tools/undead/view.js strip titan --walk 1.7 --to 3 --out 圖.jpg　（走路；--turn 0.5 邊走邊轉，每秒幾弧度）
     --act 直接交給 rig.play(招式, 秒數, { side: 1 })；另外有 idle（站著）、die（倒下）、titan 的 grab／lash（觸手抓、抽）
     --dur 這一招幾秒（不寫：js/giants/<種類>.js 出招表裡的秒數 → 沒有就 2 秒）　--side -1 換另一邊　--loop 一直重複
     --look x,y,z 牠看著哪裡（預設正前方 8 公尺、高 1.2；--look none 不看）　--tgt x,y,z 攻擊瞄準的點（預設跟 look 一樣）
     --alt 8 飛在 8 公尺高　--person 在牠面前站一個人（距離照出招表；或 --person 1,5 指定左 1、前 5 公尺），眼睛和攻擊都對著他　--fixed 鏡頭不跟著牠走
     --view 左　換角度（預設斜前）　--size 720x540 --cols 3　--slope 8 站在 8 度的斜坡上　--st goal=1 直接改控制器的 st 裡的值
     地上的藍圈是每隻腳踩下去的位置：圈和腳對不上就是滑步。每格下面、還有螢幕上會印「腳滑多快、最低點多低」。
   三、數字與檢查：node tools/undead/view.js info titan　（三角形、檔案大小、骨頭、貼圖、少了哪些欄位、正反面有沒有做反）
   共用：--dir 資料夾　先從這裡找模型（烘到別的地方時用；沒有才用 assets/undead）　--emit 1.5,0.5,0.4 --glow 1.6,0.7,0.2 --fill 0.4 外觀數值
        （平常不用寫，會自己從 js/beasts.js、js/giants/<種類>.js 抓）　--scale 1.1　--seed 3 換一組亂數　--q 88 圖檔品質　--size 寬x高 每格大小

   js/giants/<種類>.js 想讓工具照特別的方式演某一招（例如要自己伸觸手、要飛撲），可以在 BM.reg 裡加
     demo: { 招式: { dur: 2.4, v: 0, setup(r, S) {…}, step(r, S, dt) {…} } }　（S：t 從出招起算幾秒、u 進度、x z yaw v turn 牠的位置和速度、tgt 目標、person 站在那裡的人）；
     demo 的 step 裡把 S.props 設成 [4×4 矩陣（直排 16 個數）, …]，連拍就會畫出丟出去的東西（檔案裡的 prop）；S.shades＝[{ x, z, w, l, yaw, o }, …] 是地上的影子；S.person 可以自己移動；
     show(r) {…} 拍模型單之前要先做的事（例如樓梯怪要先醒來）。 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const GL = require('./viewgl.js'), SLOT = require('./slot.js');
const { ROOT, clamp, lerp, smooth } = GL, PI = Math.PI, rad = d => d * PI / 180, hyp = Math.hypot, f2 = (x, n) => (Math.abs(x) < 0.5 * Math.pow(10, -(n === undefined ? 2 : n)) ? 0 : x).toFixed(n === undefined ? 2 : n), nums = s => String(s).split(/[,，x×]/).map(Number);
const T0 = Date.now(), sec = () => ((Date.now() - T0) / 1000).toFixed(1);

/* ---------- 參數 ---------- */
const FLAG = new Set(['night', 'rest', 'fixed', 'loop', 'prop', 'asleep', 'nogrid', 'quiet', 'raw']);
function args(a) { const o = { _: [] }; for (let i = 0; i < a.length; i++) { const s = a[i]; if (!s.startsWith('--')) { o._.push(s); continue; } const k = s.slice(2), n = a[i + 1]; if (FLAG.has(k) || n === undefined || n.startsWith('--')) o[k] = true; else { o[k] = n; i++; } } return o; }

/* ---------- 在 node 裡載入遊戲的動作程式 ---------- */
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SPEC = {}; // 各種類在 BS.add 登記的內容（外觀、出招表）
const any = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'prototype' ? t.prototype : any, apply: () => any, construct: () => any, set: () => true, has: () => true });
function game(o) {
  Math.random = rng(+(o.seed || 1)); if (global.G && global.G.beastMdl) return; global.self = global.window = global; global.G = { t: 0, tickN: 0, dayF: o.night ? 0 : 1, npcs: [], vehicles: [] }; global.THREE = require(path.join(ROOT, 'lib/three.min.js'));
  global.U = { clamp, lerp, angLerp: (a, b, t) => a + (((b - a) % (2 * PI) + 3 * PI) % (2 * PI) - PI) * clamp(t, 0, 1), angDiff: (a, b) => ((b - a) % (2 * PI) + 3 * PI) % (2 * PI) - PI, rand: (a, b) => a + Math.random() * (b - a), randi: (a, b) => a + (Math.random() * (b - a + 1) | 0), pick: a => a[Math.random() * a.length | 0] };
  const run = f => vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f }), J = f => path.join(ROOT, 'js', f); run(J('undeadmdl.js')); run(J('beastmdl.js')); if (fs.existsSync(J('giantmdl.js'))) run(J('giantmdl.js')); if (!G.beastMdl.REG) G.beastMdl.REG = {};
  const dir = J('giants'), id = o._[1], L = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.js')) : [], html = fs.existsSync(path.join(ROOT, 'index.html')) ? fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') : '', FIRST = ['chain.js', 'legs.js', 'wings.js', 'sky.js']; /* 載入順序照 index.html；大家共用的工廠檔一定最先，沒寫進 index.html 的排最後 */
  const ord = f => { const k = FIRST.indexOf(f), i = html.indexOf('src="js/giants/' + f); return k >= 0 ? k : i >= 0 ? 10 + i : 1e9; }; L.sort((a, b) => ord(a) - ord(b) || (a < b ? -1 : 1));
  for (const f of L) { const p = path.join(dir, f); try { run(p); } catch (e) { if (f === id + '.js' || FIRST.includes(f)) { console.log(`❌ js/giants/${f} 有錯，動作跑不起來：${e.stack.split('\n').slice(0, 4).join('\n   ')}`); } else if (!o.quiet) console.log(`（js/giants/${f} 目前有錯，先跳過：${e.message}）`); continue; }
    /* 再跑一次後半段（行為），只為了把 BS.add 登記的外觀、出招秒數抄下來 */
    const keep = ['beasts', 'world', 'ent', 'undead', 'fx', 'undeadSnd'].map(k => [k, G[k]]), reg = Object.assign({}, G.beastMdl.REG), ctl = Object.assign({}, G.beastMdl.CTL); try { if (!G.onTick) G.onTick = []; for (const [k] of keep) G[k] = any; G.beasts = new Proxy({ add: S => { if (S && S.id) SPEC[S.id] = S; return S; } }, { get: (t, k) => k in t ? t[k] : any }); run(p); } catch (e) { /* 後半段在這裡跑不動沒關係 */ } for (const [k, v] of keep) if (v === undefined) delete G[k]; else G[k] = v; Object.assign(G.beastMdl.REG, reg); Object.assign(G.beastMdl.CTL, ctl); }
}
/* 從 js/beasts.js、js/beastmdl.js 抄外觀的表（直接讀原始碼，遊戲改了這裡也跟著改） */
function table(file, name) { try { const s = fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), m = new RegExp('(?:const |, )' + name + ' = \\{').exec(s); if (!m) return {}; let i = m.index + m[0].length - 1, d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; } return vm.runInNewContext('(' + s.slice(i, j + 1) + ')'); } catch (e) { return {}; } }

/* ---------- 載入一隻 ---------- */
const HUMAN = 'worker';
async function load(id, o) {
  const dirs = [o.dir && path.resolve(String(o.dir)), path.join(ROOT, 'assets/undead')].filter(Boolean), dir = dirs.find(d => fs.existsSync(path.join(d, id + '.bin'))); if (!dir) throw new Error(`找不到 ${id}.bin（找過：${dirs.join('、')}）`); if (o.dir && dir !== dirs[0] && id !== HUMAN) console.log(`（${dirs[0]} 裡沒有 ${id}，改看正式的 assets/undead）`);
  const mesh = GL.readBin(path.join(dir, id + '.bin')), h = mesh.head, beast = !!h.meta, BM = G.beastMdl, UM = G.undeadMdl, p = s => path.join(dir, id + s + '.webp');
  const [col, nrm, em] = await Promise.all([GL.loadTex(p(''), true), GL.loadTex(p('_n'), false), beast ? GL.loadTex(p('_e'), false) : null]); if (!col) console.log(`⚠ 沒有 ${id}.webp，先用灰色畫`); const meta = h.meta || {}, S = SPEC[id] || {}, LK = table('beasts.js', 'LOOK')[id] || {}, FK = table('beasts.js', 'FILLK')[id];
  const look = beast ? { emit: S.emit || LK.emit || [1, 1, 1], glow: S.glow || LK.glow || [0, 0, 0], fillK: S.fillK !== undefined ? S.fillK : FK !== undefined ? FK : 0.35, spec: meta.spec === undefined ? 0x6a6660 : meta.spec, det: meta.det || null } : { skin: h.bones ? [1, 0.99, 0.98] : [0.95, 0.95, 0.95], cloth: h.bones ? null : [0.92, 0.92, 0.92], glow: id === 'brute' ? [2.4, 0.5, 0.25] : id === 'stilt' ? [1.5, 1.35, 0.35] : [0.5, 0.56, 0.5], fillK: 1 };
  if (id !== HUMAN) { if (o.emit) look.emit = nums(o.emit); if (o.glow) look.glow = nums(o.glow); if (o.fill) look.fillK = +o.fill; }
  let det = null; if (look.det && BM.detTex) { const i = (look.det[4] && BM.detStone ? BM.detStone() : BM.detTex()).image; det = GL.mips(new Uint8Array(i.data), i.width, i.height, false); }
  const def = beast ? BM.build(mesh.buf, null, null, null) : UM.build(mesh.buf, null, null), A = GL.actor(mesh, { col, nrm, em, det }, look, o.prop && id !== HUMAN ? mesh.prop : null), use = new Uint8Array(mesh.n); for (const i of A.tri) use[i] = 1; const U1 = []; for (let i = 0; i < mesh.n; i++) if (use[i]) U1.push(i);
  const dom = new Uint8Array(mesh.n); for (let i = 0; i < mesh.n; i++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (mesh.sw[i * 4 + k] > w) { w = mesh.sw[i * 4 + k]; b = mesh.si[i * 4 + k]; } dom[i] = b; } // 每個頂點主要跟著哪根骨頭
  return { id, beast, dir, mesh, meta, def, A, use: Uint32Array.from(U1), dom, look, S, reg: BM.REG[id] || {}, tex: { col, nrm, em }, ctl: beast ? BM.CTL[def.kind] : true };
}
const kidsOf = (m, i) => { const set = new Set([i]), par = m.def.par; if (par) for (let k = 0; k < m.def.nb; k++) if (set.has(par[k])) set.add(k); return set; };
/* 掛著的東西（繩子、觸手、尾巴）：不算進「腳有沒有踩在地上」 */
const loose = m => { if (m.loose) return m.loose; const L = m.loose = new Uint8Array(m.def.nb), N = [...(m.meta.ropes || []), ...(m.meta.tents || [])].map(t => t.n + '_'); m.def.bones.forEach((b, i) => { if (N.some(n => b.startsWith(n)) || /^(tail|tent|cable|rope|chain|hair|tongue)/i.test(b)) L[i] = 1; }); return L; };

/* ---------- 讓牠動起來 ---------- */
const DUR = { hound: { howl: 2.4, bite: 0.95, pounce: 1.15, breath: 2.1, maul: 2, stagger: 0.7 }, steed: { scream: 1.8, kick: 1.1, rear: 2, snap: 0.85, charge: 9, stagger: 0.7 }, titan: { roar: 3.6, stomp: 1.6, swipe: 1.4, eat: 3, reach: 2, stagger: 1.2, grab: 7.4, lash: 2.6 }, stair: { stab: 1.1, bite: 0.9, roar: 2.4, eat: 2.5, stagger: 0.7, wake: 2.6 } };
const F = (r, d, l) => ({ x: r.x + Math.sin(r.yaw) * d + Math.cos(r.yaw) * (l || 0), z: r.z + Math.cos(r.yaw) * d - Math.sin(r.yaw) * (l || 0) });
/* 這四種在 js/beasts.js 裡另外帶動的招式（跳起來的高度、觸手伸到哪裡） */
const DEMO = {
  hound: { pounce: { step(r, S) { const fl = (S.u - 0.25) / 0.57, on = fl > 0 && fl < 1; r.st.air = on ? Math.sin(PI * fl) * 1.25 : 0; S.v = on ? 5.2 / (0.57 * S.dur) : 0; } } },
  steed: { charge: { v: 11 } },
  titan: {
    grab: { play: 'reach', person: true, setup(r, S) { S.T = r.st.tent.find(t => !t.belly) || r.st.tent[0]; S.k = 'reach'; S.kt = 0; }, step(r, S, dt) { const T = S.T, m = r.mouth('spine1', {}), tip = { x: T.P[T.n * 3], y: T.P[T.n * 3 + 1], z: T.P[T.n * 3 + 2] }, p = S.person; T.w = 1; S.kt += dt; const nx = k => { S.k = k; S.kt = 0; };
      if (S.k === 'reach') { T.goal = { x: p.x, y: p.y + 0.9, z: p.z }; T.stiff = 0.7; if (hyp(tip.x - p.x, tip.y - p.y - 0.9, tip.z - p.z) < 1.5 || S.kt > 2.8) { nx('lift'); S.held = true; } } else if (S.k === 'lift') { const q = F(r, 3, 3); T.goal = { x: q.x, y: r.y + 6.5, z: q.z }; T.stiff = 0.5; if (S.kt > 1.2) nx('feed'); } else if (S.k === 'feed') { const q = F({ x: m.x, z: m.z, yaw: r.yaw }, 1.4); T.goal = { x: q.x, y: m.y, z: q.z }; T.stiff = 0.7; r.st.mawX = Math.min(1, (r.st.mawX || 0) + dt * 2); if (hyp(tip.x - q.x, tip.y - m.y, tip.z - q.z) < 1 || S.kt > 2.6) nx('eat'); } else if (S.k === 'eat') { const q = F({ x: m.x, z: m.z, yaw: r.yaw }, 0.5); T.goal = { x: q.x, y: m.y, z: q.z }; T.stiff = 1; r.st.mawX = 1; if (S.kt > 1.3) { nx('back'); S.gone = true; } } else { T.goal = null; r.st.mawX = Math.max(0, (r.st.mawX || 0) - dt * 2); } if (S.held && !S.gone) { p.x = tip.x; p.y = tip.y - 0.9; p.z = tip.z; } } },
    lash: { play: null, setup(r, S) { S.T = r.st.tent.find(t => !t.belly) || r.st.tent[0]; }, step(r, S) { const T = S.T, g = S.tgt; T.w = 1; if (S.t < 0.7) { const q = F(r, 4); T.goal = { x: q.x, y: r.y + 6.5, z: q.z }; T.stiff = 0.4; } else if (S.t < 1.3) { T.goal = { x: g.x, y: r.y + 0.4, z: g.z }; T.stiff = 1; } else T.goal = null; } }
  },
  stair: { wake: { play: null, sleep: true, step(r) { r.st.goal = 1; } } }
};
const SHOW = { stair: r => { r.st.goal = 1; } }; // 樓梯怪平常要先醒來
function stage(m, o) { // 準備好一隻、讓牠先站穩（或走穩）
  const sl = Math.tan(rad(+(o.slope || 0))), gy = sl ? (x, z) => z * sl : () => 0, BM = G.beastMdl, UM = G.undeadMdl; let r = null, note = '';
  if (!m.beast) { r = new UM.Rig(m.def, { scale: +(o.scale || 1), gy }); if (o.mode && o.mode !== true) r.setMode(o.mode, 0); } else if (!m.ctl) note = `沒有動作程式（BM.CTL.${m.def.kind}），先用攤開站好的樣子`; else r = new BM.Rig(m.def, { scale: +(o.scale || 1), gy });
  const S = { m, r, note, gy, t: -1e9, u: 0, x: 0, z: 0, yaw: 0, v: +(o.walk === true ? 1 : o.walk || 0), turn: +(o.turn || 0), tgt: null, person: null, M: new Float64Array(m.def.nb * 16), dt: 1 / 60 }; if (!r) { for (let i = 0; i < m.def.nb; i++) S.M[i * 16] = S.M[i * 16 + 5] = S.M[i * 16 + 10] = S.M[i * 16 + 15] = 1; return S; }
  if (o.alt !== undefined) r.alt = +o.alt; if (m.reg.sh && !m.meta.sh) m.meta.sh = m.reg.sh; r.place(0, 0, 0); r.wall = null; if (o.st && o.st !== true) for (const q of String(o.st).split(/[;；,]/)) { const [k, v] = q.split('='); r.st = r.st || {}; r.st[k] = +v; }
  return S;
}
function aimAt(S, o) { // 眼睛看哪裡、瞄準哪裡：跟著身體走（永遠在正前方）
  const r = S.r, a = o.person && (S.m.S.attacks || []).find(q => q && q.k === o.act), ps = o.person && o.person !== true ? nums(o.person) : a && a.max ? [0, clamp(((a.min || 0) + a.max) / 2, 2, 14)] : null, L = o.look === 'none' ? null : o.look && o.look !== true ? nums(o.look) : ps ? [ps[0], 1.2, ps[1]] : [0, 1.2, 8], g = o.tgt && o.tgt !== true ? nums(o.tgt) : L || [0, 1.2, 8], W = v => { const q = F(r, v[2], v[0]); return { x: q.x, y: r.gy(q.x, q.z) + v[1], z: q.z }; }; return { look: L && W(L), tgt: W(g) };
}
function tick(S, o, dt) {
  const r = S.r; G.t += dt; G.tickN++; if (!r) return; const dead = r.mode === 'rag'; if (!dead) { S.yaw += S.turn * dt; S.x += Math.sin(S.yaw) * S.v * dt; S.z += Math.cos(S.yaw) * S.v * dt; r.x = S.x; r.z = S.z; r.yaw = S.yaw; if (r.alt !== undefined) r.y = r.gy(r.x, r.z); if (!S.lock) { const q = aimAt(S, o); r.look = q.look; S.tgt = q.tgt; } r.alert = 1; }
  r.step(dt, dead ? 0 : S.v);
}
const bake = S => { if (S.r) S.r.skin(S.M, 0, 0, 0); return S.M; };
/* 招式名稱 → 怎麼演 */
function actOf(m, o) { const k = o.act && o.act !== true ? String(o.act) : null; if (!k) return null; const D = Object.assign({}, ((m.reg.demo || {})[k]) || (DEMO[m.id] || {})[k] || {}), a = (m.S.attacks || []).find(q => q && q.k === k); let d = o.dur ? +o.dur : D.dur || (a && typeof a.dur === 'number' ? a.dur : 0) || (DUR[m.id] || {})[k] || (/^(die|dead|down)$/.test(k) ? 4 : 2); return { k, D, dur: d, known: !!(a || (DUR[m.id] || {})[k] || (m.reg.demo || {})[k]) }; }
function begin(S, A, o) { // 出招的那一刻
  const r = S.r, { k, D } = A; S.t = 0; S.u = 0; S.dur = A.dur; S.lock = true; if (D.v !== undefined) S.v = D.v;
  if (/^(die|dead|down)$/.test(k)) { const c = Math.cos(r.yaw), s = Math.sin(r.yaw), f = +(o.side || -1); r.ragdoll({ vx: s * f * 1.2, vy: 0.3, vz: c * f * 1.2, buckle: 0.6, high: 0.3 }); } else if (k !== 'idle' && D.play !== null) { const aim = r.aimT = { x: S.tgt.x, y: r.gy(S.tgt.x, S.tgt.z), z: S.tgt.z }; r.play(D.play || k, A.dur, { side: +(o.side || 1), back: 1, hi: 0, tgt: S.tgt, aim, loop: !!o.loop || k === 'maul' || k === 'charge' }); } if (D.setup) D.setup(r, S);
}
/* 站在牠前面的人（攻擊的目標） */
function man(S, o) { const r = S.r, q = S.tgt; S.person = { x: q.x, y: r.gy(q.x, q.z), z: q.z, yaw: r.yaw + PI }; }
/* 從頭跑到 t1，每一步呼叫 on(S)。先讓牠站穩／走穩，時間 0 才出招 */
function play(m, o, t0, t1, on) {
  const S = stage(m, o), A = actOf(m, o); if (!S.r) { S.t = t0; on(S); return S; } const dt = S.dt, show = m.reg.show || (!(o.asleep || (A && A.D.sleep)) && SHOW[m.id]); if (show) show(S.r); const lead = Math.max(show ? 3.4 : 2.6, -t0); S.z = -S.v * lead; S.r.place(0, S.z, 0); let t = -lead, begun = !A; if (!S.v && !S.turn) { S.x = S.z = 0; S.r.place(0, 0, 0); }
  while (t < t1 - 1e-6) { if (!S.person && S.tgt && t > Math.min(t0, 0) - dt * 3 && (o.person || (A && A.D.person))) man(S, o); if (!begun && t > -dt / 2) { S.t0 = t; begin(S, A, o); begun = true; } if (begun && A) { S.t = t - S.t0; S.u = S.t / A.dur; if (A.D.step) A.D.step(S.r, S, dt); if (!A.D.step && S.lock && S.u > 1 && !/^(die|dead|down)$/.test(A.k)) S.lock = false; } t += dt; tick(S, o, dt); S.time = t; if (t >= t0 - dt * 1.5) on(S); }
  return S;
}

/* ---------- 腳底的暗影、晚上照在地上的光（照 js/giantmdl.js 的 BM.blobs、js/beastmdl.js 的 ground） ---------- */
function groundFx(S, night) {
  const m = S.m, r = S.r, blobs = [], glows = []; if (!r) return { blobs: [], glows }; const Q = {}, s = r.s, SH = m.meta.sh || m.reg.sh, LI = m.reg.light || m.meta.light || [], sat = x => clamp(x, 0, 1), hex = c => typeof c === 'number' ? [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255] : c;
  if (SH || m.reg.ctl) { for (const q of SH || []) { const w = q[3] ? r.at(q[0], q[3], Q) : r.pt(q[0], Q), h = Math.max(0, w.y - r.gy(w.x, w.z)), R0 = q[1] * s, f = m.reg.fly ? 1 / (1 + h * 0.09) : Math.pow(1 - sat((h - (q[4] || 0) * s) / (1.1 + R0 * 1.5)), 1.4), d = 2 * R0 * (1 + h * (m.reg.fly ? 0.03 : 0.12)); if (q[2] * f > 0.01) blobs.push({ x: w.x, z: w.z, w: d, l: d, yaw: 0, o: q[2] * f }); } const halos = m.reg.halos ? m.reg.halos(r, []) : null; if (night) for (const q of LI) { const w = q[4] ? r.at(q[0], q[4], Q) : r.pt(q[0], Q), h = Math.max(0, w.y - r.gy(w.x, w.z)), R0 = q[2] * s; glows.push({ x: w.x, z: w.z, s: 2 * R0 * (1 + h * 0.05), c: hex(q[1]), o: q[3] / (1 + (h / R0) * (h / R0)) }); } return { blobs, glows, halos }; }
  const k = table('beastmdl.js', 'SHK')[m.id] || (m.beast ? [0.5, 0.5, 'round'] : [0.5, 0.18, 'round']), g = table('beastmdl.js', 'GLOW')[m.id], p = r.p, lim = Math.max(m.beast ? 1.2 : 0.4, (m.def.H || 2) * (m.beast ? 0.45 : 0.2)), fx = Math.sin(r.yaw), fz = Math.cos(r.yaw); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, lo = 1e9; for (let i = 0; i < m.def.nb; i++) { const h = p[i * 3 + 1] - r.gy(r.x, r.z); if (h > lim) continue; const dx = p[i * 3] - r.x, dz = p[i * 3 + 2] - r.z, lx = dx * fz - dz * fx, lz = dx * fx + dz * fz; a0 = Math.min(a0, lx); a1 = Math.max(a1, lx); b0 = Math.min(b0, lz); b1 = Math.max(b1, lz); lo = Math.min(lo, h); }
  if (a0 > a1) return { blobs, glows }; const cx = (a0 + a1) / 2, cz = (b0 + b1) / 2, w = a1 - a0 + k[1] * 2, l = b1 - b0 + k[1] * 2, X = r.x + cx * fz + cz * fx, Z = r.z - cx * fx + cz * fz; blobs.push({ x: X, z: Z, w, l, yaw: r.yaw, o: k[0] * Math.max(0.35, 1 - Math.max(0, lo) / 1.6), box: k[2] === 'box' }); if (g && night) glows.push({ x: X, z: Z, s: Math.max(w, l) * 1.7, c: hex(g[0]), o: g[1] }); return { blobs, glows };
}

/* ---------- 角度的名字 ---------- */
const VIEW = { 前: [0, 4], 後: [180, 4], 左: [90, 4], 右: [-90, 4], 上: [90, 82], 斜前: [35, 10], 斜後: [145, 12], 左前: [55, 8], 右前: [-45, 8], 左後: [125, 10], 右後: [-140, 10], 低: [30, -4], front: [0, 4], back: [180, 4], left: [90, 4], right: [-90, 4], top: [90, 82] };
function views(s) { return String(s).split(/[;；]/).flatMap(q => /^\s*-?[\d.]+\s*[,，]\s*-?[\d.]+\s*$/.test(q) ? [q] : q.split(/[,，]/)).map(q => q.trim()).filter(Boolean).map(q => { const v = VIEW[q] || (/^-?[\d.]/.test(q) ? nums(q) : null); if (!v) throw new Error('不認得的角度：' + q + '（可以用 ' + Object.keys(VIEW).slice(0, 13).join('、') + '，或寫 角度,俯仰）'); return { n: VIEW[q] ? q : `${v[0]}°, ${v[1] || 0}°`, yaw: rad(v[0]), pit: rad(v[1] || 0) }; }); }
const HEADS = /^(head|headC|skull|face)$/i;
/* 特寫：某根骨頭（和它底下的）佔的範圍，或自己給的點 */
function focus(m, w, R) {
  const P = m.A.P, B = m.def.bones; if (typeof w === 'string' && /^-?[\d.]+[,，]/.test(w)) return { c: nums(w), r: +(R || 1.5), n: '特寫 ' + w }; let i = -1; if (w && w !== true) { i = B.indexOf(w); if (i < 0) throw new Error(`沒有骨頭「${w}」。有：${B.join(' ')}`); } else { const t = [m.meta.head, B.find(b => HEADS.test(b)), B.find(b => /^head/i.test(b)), m.meta.alias && m.meta.alias.head, B.find(b => /jaw|mouth|maw|eye|neck/i.test(b))].find(b => b && B.includes(b)); i = t ? B.indexOf(t) : 0; }
  const set = kidsOf(m, i), lo = loose(m), pts = []; for (const v of m.use) if (set.has(m.dom[v]) && !(lo[m.dom[v]] && m.dom[v] !== i)) pts.push([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]); if (pts.length < 8) { const o = m.S0.M, j = m.def.J, a = i * 16, x = j[i * 3], y = j[i * 3 + 1], z = j[i * 3 + 2], c = [o[a] * x + o[a + 4] * y + o[a + 8] * z + o[a + 12], o[a + 1] * x + o[a + 5] * y + o[a + 9] * z + o[a + 13], o[a + 2] * x + o[a + 6] * y + o[a + 10] * z + o[a + 14]]; return { c, r: +(R || m.def.H * 0.15 || 1), n: B[i] }; }
  const md = k => { const a = pts.map(p => p[k]).sort((x, y) => x - y); return (a[a.length * 0.02 | 0] + a[a.length * 0.98 | 0]) / 2; }, c = [md(0), md(1), md(2)], d = pts.map(p => hyp(p[0] - c[0], p[1] - c[1], p[2] - c[2])).sort((a, b) => a - b); return { c, r: +(R || d[d.length * 0.94 | 0] * 1.04), n: B[i] };
}
function closeCam(f, yaw, pit, fov, W, H) { const c = GL.camera([0, 0, 0], yaw, pit, fov), D = f.r / Math.sin(Math.atan(Math.tan(fov / 2) * Math.min(1, W / H))) * 1.0; c.eye = f.c.map((x, k) => x - c.f[k] * D); if (c.eye[1] < 0.12) c.eye[1] = 0.12; return c; }
const gather = (m, st) => { const P = m.A.P, U = m.use, o = new Float32Array(Math.ceil(U.length / st) * 3); let n = 0; for (let i = 0; i < U.length; i += st) { const q = U[i] * 3; o[n++] = P[q]; o[n++] = P[q + 1]; o[n++] = P[q + 2]; } return o.subarray(0, n); };
const box = p => { const b = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < b[k][0]) b[k][0] = v; if (v > b[k][1]) b[k][1] = v; } return b; };
const kb = n => Math.round(n / 1024), sizeOf = m => m.mesh.bytes + ['col', 'nrm', 'em'].reduce((s, k) => s + (m.tex[k] ? m.tex[k].bytes : 0), 0);
let HM = null; /* 1.75 公尺的人 */
async function human(o) { if (HM) return HM; HM = await load(HUMAN, Object.assign({}, o, { dir: null })); const r = new G.undeadMdl.Rig(HM.def, { scale: 1 }); r.g = Object.assign(G.undeadMdl.gait(), { drag: 0, lean: 0.04, side: 0, tilt: 0.05, neck: 0, twist: 0, armL: 'hang', armR: 'hang', jaw: 0, crook: 0 }); HM.r = r; return HM; }
function stand(x, y, z, yaw, tilt) { const r = HM.r, M = HM.M || (HM.M = new Float64Array(HM.def.nb * 16)); r.gy = () => y; r.place(x, z, yaw); r.look = null; for (let i = 0; i < 40; i++) r.step(1 / 30, 0); r.skin(M, 0, 0, 0); if (tilt) { /* 可不寫：S.person.tilt＝往後仰幾弧度（以腳為中心） */ const c = Math.cos(tilt), n = Math.sin(tilt), dx = Math.sin(yaw), dz = Math.cos(yaw); for (let i = 0; i < M.length; i += 4) { const w = i % 16 === 12 ? 1 : 0, X = M[i] - w * x, Y = M[i + 1] - w * y, Z = M[i + 2] - w * z, a = X * dx + Z * dz, k = a * c - Y * n - a; M[i] = X + dx * k + w * x; M[i + 1] = Y * c + a * n + w * y; M[i + 2] = Z + dz * k + w * z; } } GL.skin(HM.A, M); return HM; }

/* ================= 模型單 ================= */
async function sheet(id, o) {
  const m = await load(id, o), h = m.mesh.head, night = !!o.night, L0 = GL.light(o.clock ? +o.clock : night ? 23 : 10); G.dayF = L0.day; let S, pose = '站著';
  if (o.prop) { if (!m.mesh.prop) throw new Error(id + ' 的檔案裡沒有小東西（prop）'); S = { m, r: null, M: null, note: '' }; pose = '小東西'; }
  else if (o.rest) { S = stage(Object.assign({}, m, { ctl: null, beast: true }), o); S.r = null; pose = '攤開站好（沒有動作）'; } else { const t = o.act ? +(o.t || 0) : 0.02; S = play(m, o, t - 0.01, t, () => {}); if (o.act) pose = `${o.act} 第 ${f2(t)} 秒`; else if (S.note) pose = S.note; }
  if (S.r && S.r.st && S.r.st.glK !== undefined) { const q = S.r.st; m.A.look.glow = m.A.look.glow.map(x => x * q.glK); m.A.look.emit = m.A.look.emit.map(x => x * q.emK); if (q.nmK) m.A.look.nk = q.nmK; }
  m.S0 = S; if (S.M) GL.skin(m.A, bake(S)); const pts = gather(m, 3), B = box(pts), sz = B.map(b => b[1] - b[0]), H = Math.max(B[1][1], 0.5), wide = Math.max(sz[0], sz[2]);
  const custom = o.view || o.zoom, zf = o.zoom ? focus(m, o.zoom, o.r) : null; let C; if (o.prop && !custom) C = views('前,左,後,斜前'); else if (custom) C = views(o.view && o.view !== true ? o.view : '斜前').map(v => Object.assign(v, zf ? { f: zf, n: `${v.n}　${zf.n}` } : {})); else { C = views('前,後,左,右,上,斜前'); if (sz[2] < sz[0] * 1.25) C[4].yaw = 0; const f = focus(m, null); C.push({ n: `頭部特寫（${f.n}）`, yaw: rad(24), pit: rad(3), f }, { n: '和人比大小（1.75 公尺）', yaw: rad(32), pit: rad(1), man: true }); }
  const n = C.length, [w, hh] = o.size ? nums(o.size) : n === 1 ? [1200, 960] : n <= 4 ? [900, 720] : [480, 460], cols = o.cols ? +o.cols : n === 1 ? 1 : n <= 4 ? 2 : 4, bd = new GL.Board(cols, Math.ceil(n / cols), w, hh, 34), ss = +(o.ss || 2), gfx = groundFx(S, L0.day < 0.5), lampD = clamp(wide * 0.5 + 4, 6, 16);
  for (let i = 0; i < n; i++) {
    const v = C[i], fov = rad(v.man ? 42 : v.f ? 32 : 28), L = GL.turnLight(L0, v.yaw + rad(+(o.sun || 0))), actors = [m.A]; if (L.lamp) L.lamp.p = [Math.sin(v.yaw) * lampD + (v.f ? v.f.c[0] * 0.5 : 0), Math.max(5, v.f ? v.f.c[1] : 0), Math.cos(v.yaw) * lampD + (v.f ? v.f.c[2] * 0.5 : 0)]; const bl = gfx.blobs.slice(); let cam;
    if (v.man) { await human(o); const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw), dx = Math.sin(v.yaw), dz = Math.cos(v.yaw); let e = 0, q = -1e9; for (let k = 0; k < pts.length; k += 3) if (pts[k + 1] < 3.2) { e = Math.max(e, pts[k] * rx + pts[k + 2] * rz); q = Math.max(q, pts[k] * dx + pts[k + 2] * dz); } if (q < -1e8) q = 0; const px = rx * (e + 0.75) + dx * q * 0.35, pz = rz * (e + 0.75) + dz * q * 0.35; stand(px, 0, pz, v.yaw); actors.push(HM.A); bl.push({ x: px, z: pz, w: 0.9, l: 0.7, yaw: v.yaw, o: 0.5 }); const hp = gather(HM, 9), all = new Float32Array(pts.length + hp.length); all.set(pts); all.set(hp, pts.length); cam = GL.fit(all, v.yaw, v.pit, fov, w, hh, 0.07); if (cam.eye[1] < 1.6) cam.eye[1] = Math.min(1.6, cam.eye[1] + 0.8); } else if (v.f) cam = closeCam(v.f, v.yaw, v.pit, fov, w, hh); else cam = GL.fit(pts, v.yaw, v.pit, fov, w, hh, 0.06);
    if (m.reg.glowAt && S.r) m.A.look.glow = m.reg.glowAt(S.r)(cam.eye, L.sun, L.day);
    bd.put(i, GL.draw({ actors, L, pt: S.r && S.r.st ? S.r.st.pt : null, blobs: bl, glows: gfx.glows, halos: gfx.halos, haloTex: m.reg.haloTex, grid: !o.nogrid, ground: !o.prop, cx: (B[0][0] + B[0][1]) / 2, cz: (B[2][0] + B[2][1]) / 2, fog: Math.max(14, wide * 2.2) }, cam, w, hh, ss)); bd.label(i, v.n, i === 0 && !custom ? `地上細格 1 公尺、粗格 5 公尺` : null);
  }
  bd.text(10, 24, `${id}　${pose}　${L0.day > 0.5 ? '白天' : '晚上'}　三角形 ${m.A.nt}　骨頭 ${m.def.nb}　高 ${f2(B[1][1], 1)}　寬 ${f2(sz[0], 1)}　長 ${f2(sz[2], 1)} 公尺　檔案共 ${kb(sizeOf(m))} KB${o.dir ? '　' + path.basename(m.dir) : ''}`, 17, { b: 1 });
  const f = o.out && o.out !== true ? o.out : `${id}-模型單.jpg`, by = await bd.save(f, +(o.q || 88)); console.log(`${f}　${bd.W}×${bd.H}　${kb(by)} KB　${sec()} 秒${S.note ? '　' + S.note : ''}`);
}

/* ================= 動作連續格 ================= */
async function strip(id, o) {
  const m = await load(id, o), A = actOf(m, o), night = !!o.night, L0 = GL.light(o.clock ? +o.clock : night ? 23 : 10); G.dayF = L0.day; const t0 = o.from === undefined ? 0 : +o.from, t1 = o.to === undefined ? (A ? A.dur : 2.4) : +o.to, n = +(o.n || 12), T = Array.from({ length: n }, (q, i) => n < 2 ? t0 : t0 + (t1 - t0) * i / (n - 1)); if (A && !A.known && !A.D.step && !/^(die|dead|down|idle)$/.test(A.k) && !o.dur) console.log(`（出招表裡沒有「${A.k}」的秒數，先用 ${A.dur} 秒；可以加 --dur）`);
  const K = [], nv = m.mesh.n, P = m.A.P, pv = new Float32Array(nv * 3), lo = loose(m), U = m.use, bn = m.def.bones, met = { sum: 0, n: 0, mx: 0, mxT: 0, mxB: '', low: 0, lowT: 0, lowB: '', fl: 0, st: 0 }; let have = false, next = 0, win = { s: 0, n: 0, low: 1e9 }, lastLow = 0;
  const S = play(m, o, t0, t1, S => {
    const r = S.r, t = S.time === undefined ? t0 : S.time, dt = S.dt; bake(S); GL.skin(m.A, S.M, true); let c = 0, low = 1e9, lb = 0; const sp = [], ft = r && r.feet, held = !ft || !ft.length || !ft.some(f => typeof f.sw === 'boolean') || ft.some(f => !f.sw && f.was === false); if (ft) for (const f of ft) f.was = f.sw; const lim = 0.02 * Math.max(1, m.def.H / 3); /* 只算貼著地、而且沒有在往上抬或往下放的部分 */
    for (let k = 0; k < U.length; k++) { const i = U[k], q = i * 3; if (lo[m.dom[i]]) continue; const y = P[q + 1] - S.gy(P[q], P[q + 2]); if (y < low) { low = y; lb = m.dom[i]; } if (have && y < lim && pv[q + 1] < lim && Math.abs(y - pv[q + 1]) < 0.25 * dt) { let vx = P[q] - pv[q], vz = P[q + 2] - pv[q + 2]; if (m.S.crawl) { const b = m.dom[i] * 16, fx = S.M[b + 8], fz = S.M[b + 10], fl = hyp(fx, fz) || 1, al = (vx * fx + vz * fz) / fl; vx -= fx / fl * al; vz -= fz / fl * al; } /* 沒有腳、用肚子爬的（出招表寫 crawl: 1）：順著身體往前滑是對的，只量往旁邊滑多少 */ sp.push(hyp(vx, vz) / dt); c++; } pv[q] = P[q]; pv[q + 2] = P[q + 2]; pv[q + 1] = y; }
    const dead = r && r.mode === 'rag'; if (have && t > t0) { if (c && !dead && held) { sp.sort((a, b) => a - b); const a = sp[c >> 1]; met.sum += a; met.n++; if (a > met.mx) { met.mx = a; met.mxT = t; met.mxB = bn[lb]; } win.s += a; win.n++; } if (low < met.low) { met.low = low; met.lowT = t; met.lowB = bn[lb]; } met.st++; lastLow = low; if (low > 0.08 * Math.max(1, m.def.H / 6)) met.fl++; if (low < win.low) win.low = low; } have = true;
    while (next < n && t >= T[next] - dt * 0.51) { const g = groundFx(S, L0.day < 0.5), feet = ((r && r.feet) || []).filter(f => f && typeof f.x === 'number' && !f.sw && !dead && !(r.alt > 0)).map(f => ({ x: f.x, z: f.z, r: 0.18 * Math.max(1, m.def.H / 3.2), c: [0.03, 0.5, 0.85], o: 0.85 })); K.push({ t: T[next], M: Float64Array.from(S.M), x: r && dead ? r.p[0] : S.x, z: r && dead ? r.p[2] : S.z, v: S.v, u: S.u, act: r && r.act ? r.act.k : null, g, feet, man: S.person && !S.gone ? Object.assign({}, S.person) : null, props: S.props ? S.props.filter(q => q).map(q => Float64Array.from(q)) : null, shades: S.shades ? S.shades.filter(q => q).map(q => Object.assign({}, q)) : null, men: S.men ? S.men.map(q => Object.assign({}, q)) : null, sl: win.n ? win.s / win.n : 0, low: win.low > 1e8 ? low : win.low, gait: r && r.gait, em: r && r.st ? r.st.emK : undefined, gk: r && r.st ? r.st.glK : undefined, nk: r && r.st ? r.st.nmK : undefined, pt: r && r.st && r.st.pt ? Object.assign({}, r.st.pt) : null, ga: m.reg.glowAt && r ? m.reg.glowAt(r) : null /* 背光時翅膀透光：給 glowAt(r) 回傳一個記住當時姿勢的函式 */ }); win = { s: 0, n: 0, low: 1e9 }; next++; }
  }); const last = K[K.length - 1]; while (last && K.length < n && S.r) K.push(last);
  if (!K.length) throw new Error('沒有跑出任何一格');
  // 鏡頭：每一格都用同一個大小，跟著牠走
  const V = views(o.view && o.view !== true ? o.view : A ? '40,9' : '62,7')[0], [w, h] = o.size ? nums(o.size) : [560, 420], cols = Math.min(+(o.cols || 4), n), all = [], fixed = !!o.fixed; if (K.some(k => k.man)) await human(o);
  for (const k of K) { GL.skin(m.A, k.M, true); const g = gather(m, 11), ox = fixed ? 0 : k.x, oz = fixed ? 0 : k.z; for (let i = 0; i < g.length; i += 3) all.push(g[i] - ox, g[i + 1], g[i + 2] - oz); if (k.man) all.push(k.man.x - ox, 1.8, k.man.z - oz, k.man.x - ox, 0, k.man.z - oz); }
  const zoom = o.zoom ? (() => { GL.skin(m.A, K[0].M, true); m.S0 = { M: K[0].M }; return focus(m, o.zoom, o.r); })() : null, cam0 = zoom ? closeCam({ c: [zoom.c[0] - K[0].x, zoom.c[1], zoom.c[2] - K[0].z], r: zoom.r }, V.yaw, V.pit, rad(30), w, h) : GL.fit(all, V.yaw, V.pit, rad(34), w, h, 0.05), B = box(all), wide = Math.max(B[0][1] - B[0][0], B[2][1] - B[2][0]), L1 = GL.turnLight(L0, V.yaw + rad(+(o.sun || 0))), lampD = clamp(wide * 0.5 + 4, 6, 16);
  const bd = new GL.Board(cols, Math.ceil(n / cols), w, h, 34), ss = +(o.ss || 2);
  for (let i = 0; i < K.length && i < n; i++) {
    const k = K[i], ox = fixed ? 0 : k.x, oz = fixed ? 0 : k.z; GL.skin(m.A, k.M); if (k.em !== undefined) { m.emit0 = m.emit0 || m.A.look.emit; m.A.look.emit = m.emit0.map(x => x * k.em); } if (k.gk !== undefined) { m.glow0 = m.glow0 || m.A.look.glow; m.A.look.glow = m.glow0.map(x => x * k.gk); } if (k.nk !== undefined) m.A.look.nk = k.nk; /* st.glK＝頂點上的光幾倍、st.nmK＝凹凸幾倍（沒寫就不動） */ /* 動作裡寫了 st.emK（例如倒下後爐火慢慢熄掉）就照著變暗 */ const actors = [m.A], bl = k.g.blobs.slice(); if (k.man) { stand(k.man.x, k.man.y, k.man.z, k.man.yaw, k.man.tilt); actors.push(HM.A); if (k.man.y < 0.5) bl.push({ x: k.man.x, z: k.man.z, w: 0.9, l: 0.7, yaw: 0, o: 0.5 }); } if (k.men && k.men.length) { await human(o); const keep = HM.A, LL = HM.LA || (HM.LA = []); k.men.forEach((q, j) => { HM.A = LL[j] || (LL[j] = GL.actor(HM.mesh, HM.tex, keep.look)); stand(q.x, q.y, q.z, q.yaw, q.tilt); actors.push(HM.A); }); HM.A = keep; } /* 可不寫：S.men＝場上另外站著的人 [{ x, y, z, yaw, tilt }] */ if (k.shades) for (const q of k.shades) bl.push(q); if (k.props && m.mesh.prop) k.props.forEach((q, j) => { const L2 = m.PA || (m.PA = []), a = L2[j] || (L2[j] = GL.actor(m.mesh, m.tex, m.A.look, m.mesh.prop)), M = m.PM || (m.PM = new Float64Array(m.def.nb * 16)); M.set(q, 0); GL.skin(a, M); actors.push(a); }); const L = Object.assign({}, L1); if (L.lamp) L.lamp = Object.assign({}, L.lamp, { p: [ox + Math.sin(V.yaw) * lampD, 5, oz + Math.cos(V.yaw) * lampD] });
    const cam = Object.assign({}, cam0, { eye: [cam0.eye[0] + ox, cam0.eye[1], cam0.eye[2] + oz] }); if (m.reg.glowAt && k.ga) m.A.look.glow = k.ga(cam.eye, L.sun, L.day); bd.put(i, GL.draw({ actors, L, pt: k.pt, blobs: bl, glows: k.g.glows, halos: k.g.halos, haloTex: m.reg.haloTex, marks: k.feet, grid: !o.nogrid, ground: !o.slope, cx: ox, cz: oz, fog: Math.max(14, wide * 2.4) }, cam, w, h, ss));
    bd.label(i, `${f2(k.t)} 秒`, `${k.act ? k.act + ' ' + Math.round(k.u * 100) + '%　' : ''}${k.v ? '速度 ' + f2(k.v, 1) + (k.gait ? '（' + k.gait + '）' : '') + '　' : ''}${m.S.crawl ? '側滑' : '腳滑'} ${f2(k.sl)}　最低 ${f2(k.low)}`);
  }
  const nm = A ? A.k + (A.k === 'idle' ? '' : ` ${A.dur} 秒`) : S.v ? `走 ${S.v} 公尺／秒` : '站著', av = met.n ? met.sum / met.n : 0, warn = []; if (av > (m.S.crawl ? 0.4 : 0.12)) warn.push(m.S.crawl ? '肚子往旁邊滑' : '腳有滑'); if (met.low < -0.12 * Math.max(1, m.def.H / 6)) warn.push('穿到地底下'); if (A && /^(die|dead|down)$/.test(A.k) && lastLow > 0.3 && !loose(m).some(x => x)) warn.push(`倒下後還浮在 ${f2(lastLow)} 公尺高`); if (!A && met.st && met.fl / met.st > 0.25 && !(+o.alt > 0) && !m.reg.fly) warn.push('走路時整隻離地');
  bd.text(10, 24, `${id}　${nm}　${V.n}　${m.S.crawl ? '肚子往旁邊滑：' : '腳滑'}平均 ${f2(av)}、最快 ${f2(met.mx)} 公尺／秒　最低點 ${f2(met.low)} 公尺${warn.length ? '　⚠ ' + warn.join('、') : ''}${S.note ? '　' + S.note : ''}`, 17, { b: 1, c: warn.length ? '#ffd36b' : '#fff' });
  const f = o.out && o.out !== true ? o.out : `${id}-${A ? A.k : 'walk'}.jpg`, by = await bd.save(f, +(o.q || 86)); console.log(`${f}　${bd.W}×${bd.H}　${kb(by)} KB　${sec()} 秒${S.note ? '　' + S.note : ''}`);
  console.log(`  腳滑：平均 ${f2(av)}、最快 ${f2(met.mx)} 公尺／秒（${f2(met.mxT)} 秒，${met.mxB || '—'}）　最低點 ${f2(met.low)} 公尺（${f2(met.lowT)} 秒，${met.lowB || '—'}）　整隻離地的時間 ${met.st ? Math.round(met.fl / met.st * 100) : 0}%（跳、飛是正常的）${warn.length ? '　⚠ ' + warn.join('、') : ''}`);
}

/* ================= 數字與檢查 ================= */
async function info(id, o) {
  const m = await load(id, o), h = m.mesh.head, me = m.mesh, B = m.def.bones, bad = [], tip = [], T = m.A.tri, P = me.pos, N = me.nor; const nn = b => m.def.bi[b] !== undefined;
  let inv = 0, flat = 0; for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, g = GL.cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]), l = hyp(...g); if (l < 1e-9) { flat++; continue; } if (g[0] * (N[a] + N[b] + N[c]) + g[1] * (N[a + 1] + N[b + 1] + N[c + 1]) + g[2] * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) inv++; }
  const b0 = box(Float32Array.from(Array.from(m.use).flatMap(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]))), sz = b0.map(b => b[1] - b[0]), tx = k => { const t = m.tex[k]; return t ? `${t.w}×${t.h} ${kb(t.bytes)} KB` : '沒有'; }, tot = sizeOf(m);
  console.log(`${id}（${m.dir}）`); console.log(`  三角形 ${m.A.nt}${me.stump ? `（另外斷面 ${me.stump}）` : ''}${me.prop ? `（另外小東西 ${me.prop.length / 3}）` : ''}　頂點 ${me.n}　骨頭 ${m.def.nb}`); console.log(`  站好時：寬 ${f2(sz[0])}　高 ${f2(b0[1][1])}（最低 ${f2(b0[1][0])}）　長 ${f2(sz[2])} 公尺（後 ${f2(b0[2][0])}～前 ${f2(b0[2][1])}）`); console.log(`  檔案：網格 ${kb(me.bytes)} KB　顏色 ${tx('col')}　法線 ${tx('nrm')}　發光 ${tx('em')}　合計 ${kb(tot)} KB`);
  if (!m.beast) { console.log('  （殭屍類，用 js/undeadmdl.js 的骨架）'); return; }
  console.log(`  外觀：emit ${m.look.emit.join(',')}　glow ${m.look.glow.join(',')}　fillK ${m.look.fillK}${m.look.det ? '　細紋 ' + m.look.det.map(x => f2(x)).join(',') : ''}　控制器 ${m.def.kind}${m.ctl ? '' : '（還沒有）'}`); console.log(`  meta：${Object.keys(m.meta).map(k => { const v = m.meta[k]; return k + (Array.isArray(v) ? `[${v.length}]` : v && typeof v === 'object' ? `{${Object.keys(v).length}}` : '=' + v); }).join('　')}`);
  const par = m.def.par, kids = m.def.kids, wt = new Float64Array(m.def.nb); for (const i of m.use) for (let k = 0; k < 4; k++) wt[me.si[i * 4 + k]] += me.sw[i * 4 + k]; let zero = 0; for (const i of m.use) if (me.sw[i * 4] + me.sw[i * 4 + 1] + me.sw[i * 4 + 2] + me.sw[i * 4 + 3] < 200) zero++;
  if (inv / m.A.nt > 0.02) bad.push(`正反面做反的三角形 ${inv} 片（${f2(inv / m.A.nt * 100, 1)}%）：遊戲裡會變暗`); if (flat > 20) bad.push(`面積是 0 的三角形 ${flat} 片`); if (zero) bad.push(`${zero} 個頂點沒有跟著任何骨頭`); if (!m.tex.em) bad.push('沒有 _e.webp：遊戲會載入失敗（四個檔都要有）'); if (!m.tex.nrm) bad.push('沒有 _n.webp'); if (m.def.nb > 256) bad.push('骨頭超過 256 根'); par.forEach((p, i) => { if (p >= i) bad.push(`骨頭 ${B[i]} 排在它的父骨頭前面`); }); if (B.length !== new Set(B).size) bad.push('有兩根骨頭同名');
  if (b0[1][0] < -0.15) bad.push(`站好時有東西在地底下 ${f2(-b0[1][0])} 公尺`); const st = m.def.tips || [], noTip = B.filter((b, i) => !kids[i].length && !(m.meta.tip || {})[b]); if (noTip.length) tip.push(`最末端的骨頭沒寫 meta.tip：${noTip.join(' ')}`); const al = m.meta.alias || {}, ok = b => nn(b) || (al[b] && nn(al[b])); for (const [b, w] of [['pelvis', '瞄準'], ['spine', '瞄準'], ['spine1', '瞄準、倒下的血'], ['head', '瞄準、看目標']]) if (!ok(b)) bad.push(`沒有「${b}」（${w}用），要在 meta.alias 指定`); for (const b of ['foreL', 'foreR', 'calfL']) if (!ok(b)) tip.push(`沒有「${b}」也沒有 alias：打到手腳時血會噴在 ${B[0]}`);
  const caps = m.meta.caps || []; if (!caps.length) bad.push('沒有 meta.caps：子彈、刀打不到牠'); for (const q of caps) { if (!nn(q[0]) || !nn(q[1])) bad.push(`caps 用到不存在的骨頭 ${q[0]}、${q[1]}`); if (!/^(head|torso|weak|tent|arm[LR]|leg[LR])$/.test(q[4])) tip.push(`caps 的部位「${q[4]}」不是常用的名字`); } if (caps.length && !caps.some(q => q[4] === 'head')) tip.push('caps 沒有 head'); for (const [k, L] of [['sh', m.meta.sh || m.reg.sh], ['light', m.reg.light]]) for (const q of L || []) if (!ok(q[0])) bad.push(`${k} 用到不存在的骨頭 ${q[0]}`); if (m.reg.ctl && !(m.meta.sh || m.reg.sh)) bad.push('沒有 sh：腳底下沒有暗影，會像浮在地上'); for (const t of [...(m.meta.ropes || []), ...(m.meta.tents || [])]) for (let i = 0; i < t.k; i++) if (!nn(t.n + '_' + i)) { bad.push(`${t.n} 少了骨頭 ${t.n}_${i}`); break; } for (const k in m.meta.mouths || {}) if (!nn(k)) bad.push(`mouths 用到不存在的骨頭 ${k}`);
  if (!m.meta.H) tip.push('沒有 meta.H（身高）'); if (!m.meta.R) tip.push('沒有 meta.R（多大範圍內才檢查有沒有打中，預設身高 ×1.15）'); else { const R = Math.max(...b0.map(b => Math.max(Math.abs(b[0]), Math.abs(b[1])))); if (m.meta.R < R * 0.9) bad.push(`meta.R ${m.meta.R} 比身體最遠的地方（${f2(R)}）小：邊緣打不到、會突然消失`); } const useless = B.filter((b, i) => !wt[i]); if (useless.length) tip.push(`沒有帶動任何地方的骨頭：${useless.join(' ')}`); if (tot > 420 * 1024 && !['hound', 'steed', 'titan', 'stair'].includes(id)) tip.push(`合計 ${kb(tot)} KB，超過一種 420 KB 的額度`); if (me.n > 65535) bad.push('頂點超過 65535');
  for (const b of bad) console.log('  ❌ ' + b); for (const b of tip) console.log('  ⚠ ' + b); if (!bad.length && !tip.length) console.log('  ✔ 沒有發現問題'); void st;
  if (o.raw) console.log(B.map((b, i) => `${i} ${b} ← ${par[i] < 0 ? '—' : B[par[i]]}　[${Array.from(m.def.J.subarray(i * 3, i * 3 + 3)).map(x => f2(x)).join(', ')}]`).join('\n'));
}
module.exports = { game, load, play, stage, views, focus, sheet, strip, info, SPEC };

if (require.main === module) (async () => {
  const o = args(process.argv.slice(2)), [cmd, id] = o._, C = { sheet, strip, info }; if (!C[cmd] || !id) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^'use strict';\s*\/\* ?/, '')); process.exit(cmd ? 2 : 0); }
  const free = await SLOT.take(`${cmd} ${id}`, { pool: 'view', max: 4 }); try { game(o); await C[cmd](id, o); if (o.mem) console.log('  記憶體', Math.round(process.memoryUsage().rss / 1048576), 'MB'); } finally { free(); }
})().catch(e => { console.error('❌ ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n')); process.exitCode = 1; });
