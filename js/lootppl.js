'use strict';
/* 屋子裡的人：屋主（睡覺、看電視、走來走去）、被吵醒之後的反應、警察敲門進來。
   屋子裡的 NPC 有 lootN 記號：entities.js 的 updateNPC 看到就跳過，全部由這裡控制（用室內的格子找路、上下樓）。
   - 聲音：跑步最大聲、走路普通、蹲著走幾乎沒聲音；翻東西也有聲音。越近、在同一層、沒隔牆越容易吵醒
   - 看到小偷：大叫，然後看個性——躲去旁邊打 110、拿球棒追出來、往外跑去報警、嚇到蹲下
   - 打 110 要講好幾秒，講完之前走過去嚇他、打倒他，就報不成（跟街上的路人一樣）
   - 報警成立後用原本的通緝系統：警察從分局出發，到了門口先敲門，過一陣子才衝進來 */
(function () {
const E = G.ent, W = G.world, LT = G.loot, MD = G.models; if (!E || !LT || !LT.enter) return;
const ST = LT.ST, P = () => G.player, R0 = Math.random, rr = (a, b) => a + R0() * (b - a), pk = a => a[Math.floor(R0() * a.length)];
const PL = LT.ppl = { list: [], outs: [], later: [], stats: { woke: 0, called: 0, chase: 0, breach: 0 } };
let IN = null, siege = 0, knock = 0, breach = 0, pend = [], picks = null;

/* ================= 找路：室內的格子（0.15 公尺一格，值 2 是走得到的） ================= */
const uv = (n) => { const c = LT.toL(IN, n.x, n.z); n.lu = c[0]; n.lv = c[1]; n.lf = LT.floorOf(n.y); return n; };
const cellAt = (u, v, f, lim) => LT.near(IN, u, v, f, lim || 0.9);
function route(a, b) { // 格子 a → b：回傳 [[u,v,f]…]
  const N = IN.nav, g = N.g, nu = N.nu, n = N.n; if (a < 0 || b < 0) return null; if (a === b) return [LT.cellUV(IN, b)]; const from = new Int32Array(g.length).fill(-1), q = [a]; from[a] = a; let h = 0, ok = false;
  while (h < q.length) { const c = q[h++]; if (c === b) { ok = true; break; } const k = c % n, i = k % nu, t = x => { if (g[x] === 2 && from[x] < 0) { from[x] = c; q.push(x); } }; if (i > 0) t(c - 1); if (i < nu - 1) t(c + 1); if (k >= nu && !LT.shut(N, c - nu)) t(c - nu); if (k < n - nu && !LT.shut(N, c)) t(c + nu); const l = N.lk && N.lk.get(c); if (l !== undefined) t(l); }
  if (!ok) return null; const cs = []; for (let c = b; ; c = from[c]) { cs.push(c); if (c === a) break; } cs.reverse(); const out = []; let i = 0; while (i < cs.length - 1) { let j = Math.min(cs.length - 1, i + 46); while (j > i + 1 && !line(cs[i], cs[j])) j = i + 1 + ((j - i - 1) >> 1); out.push(LT.cellUV(IN, cs[j])); i = j; } return out;
}
function line(a, b) { const N = IN.nav, n = N.n, fa = Math.floor(a / n); if (fa !== Math.floor(b / n)) return false; const ka = a % n, kb = b % n, i0 = ka % N.nu, j0 = (ka - i0) / N.nu, i1 = kb % N.nu, j1 = (kb - i1) / N.nu, m = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)) * 2, B = N.bar && fa < N.bar.f ? N.bar : null; let pj = j0; for (let k = 1; k <= m; k++) { const i = Math.round(i0 + (i1 - i0) * k / m), j = Math.round(j0 + (j1 - j0) * k / m); if (k < m && N.g[fa * n + j * N.nu + i] !== 2) return false; if (B && j !== pj && Math.min(j, pj) === B.j && i >= B.i0 && i <= B.i1) return false; pj = j; } return true; }
PL.route = (u0, v0, f0, u1, v1, f1) => route(cellAt(u0, v0, f0, 1.2), cellAt(u1, v1, f1, 1.2));
/* 走去 (u,v,f)：回傳這一格的速度，到了回傳 0 */
function go(n, u, v, f, sp, dt) {
  n.pT = (n.pT || 0) - dt; const far = !n.goal || Math.hypot(n.goal[0] - u, n.goal[1] - v) > 0.5 || n.goal[2] !== f;
  if (!n.path || (far && n.pT <= 0)) { n.pT = 0.45 + R0() * 0.2; n.goal = [u, v, f]; n.path = route(cellAt(n.lu, n.lv, n.lf, 1.3), cellAt(u, v, f, 1.3)); n.pi = 0; if (!n.path) { n.lost = (n.lost || 0) + 1; if (n.lost === 3) { const k = cellAt(n.lu, n.lv, n.lf, 3); if (k >= 0) { const c = LT.cellUV(IN, k), w = LT.toW(IN, c[0], c[1]); n.x = w[0]; n.z = w[1]; uv(n); } } /* 卡在床或家具上：站到最近走得到的地方 */ return 0; } n.lost = 0; }
  while (n.pi < n.path.length && Math.hypot(n.path[n.pi][0] - n.lu, n.path[n.pi][1] - n.lv) < 0.16) n.pi++; if (n.pi >= n.path.length) return 0;
  const q = n.path[n.pi], du = q[0] - n.lu, dv = q[1] - n.lv, d = Math.hypot(du, dv), s = Math.min(sp * dt, d), w = LT.toW(IN, n.lu + du / d * s, n.lv + dv / d * s), yx = w[0] - n.x, yz = w[1] - n.z; n.x = w[0]; n.z = w[1]; if (Math.hypot(yx, yz) > 1e-5) n.yaw = U.angLerp(n.yaw, Math.atan2(yx, yz), Math.min(1, 9 * dt)); return sp;
}
const face = (n, x, z, dt, k) => { n.yaw = U.angLerp(n.yaw, Math.atan2(x - n.x, z - n.z), Math.min(1, (k || 8) * dt)); };
const rnd = f => { const N = IN.nav; for (let i = 0; i < 60; i++) { const c = (f === undefined ? Math.floor(R0() * IN.nf) : f) * N.n + Math.floor(R0() * N.n); if (N.g[c] === 2) return LT.cellUV(IN, c); } return null; };

/* ================= 誰在家 ================= */
const WHO = { home: [['屋主', 0, 1], ['屋主阿伯', 0, 2], ['女主人', 1, 1], ['屋主阿嬤', 1, 2], ['屋主的兒子', 0, 0], ['屋主的女兒', 1, 0], ['房客', 0, 0]], office: [['加班的職員', 0, 1], ['主管', 0, 1], ['行政小姐', 1, 0], ['會計', 1, 1]], factory: [['值班的師傅', 0, 1], ['廠長', 0, 2]], school: [['值班老師', 1, 1], ['工友伯伯', 0, 2], ['值班老師', 0, 1]], clinic: [['護理師', 1, 0], ['醫生', 0, 1], ['女醫生', 1, 1]], hotel: [['櫃台人員', 1, 0], ['旅館老闆', 0, 2]], bank: [['行員', 1, 1], ['保全', 0, 1]], church: [['牧師', 0, 2], ['教友阿姨', 1, 2]], police: [['值班員警', 0, 1], ['值班員警', 0, 0]], fire: [['值班的消防員', 0, 0]], temple: [['廟公', 0, 2], ['廟裡的阿嬤', 1, 2]], shop: [['老闆', 0, 1], ['老闆娘', 1, 1]], shed: [['倉庫管理員', 0, 1]], site: [['工頭', 0, 1], ['看守工地的大哥', 0, 1]] }; // 名稱、女生、年紀（0 年輕、1 中年、2 老）
/* 長相和身分要對得上：兒子不會是禿頭阿伯，在家不戴帽子和口罩、不背背包 */
function dress(w, kind, sl, R) {
  let L = null; for (let i = 0; i < 40; i++) { L = E.randLook(); if (!!L.female === !!w[1]) break; } L.female = !!w[1]; L.hat = L.bag = L.carry = null; L.mask = false; L.logo = null; if (L.glasses === 'sun') L.glasses = 'clear'; L.old = w[2] === 2; const pal = a => R.pk(a);
  if (w[2] === 2) { L.hair = pal([0x5e5c5a, 0x565452, 0x666462]); L.hairStyle = w[1] ? pal(['bun', 'perm', 'short']) : pal(['bald', 'short', 'buzz']); if (R() < 0.5) L.glasses = 'clear'; } else { L.hairStyle = w[1] ? pal(['long', 'bob', 'pony', 'bun']) : pal(['short', 'side', 'spiky', 'buzz']); L.face = w[1] ? pal([2, 2, 6]) : pal([0, 0, 7]); }
  if (w[2] !== 2) L.hair = pal([0x120f0e, 0x15110f, 0x1a1411]); /* 自然的黑髮、深棕髮（染紅髮時眼皮會跟著變粉紅） */
  if (kind === 'home') { L.top = w[2] === 2 && !w[1] ? pal(['tank', 'tee']) : 'tee'; L.shirt = pal([0x9ab0a8, 0xc8b8a0, 0x8a9ab8, 0xd8c8c8, 0x7a8a8e, 0xe0dccf]); L.bottom = sl ? 'pants' : pal(['shorts', 'pants']); L.pants = pal([0x5a6474, 0x6a6258, 0x3f4a5a]); L.shoes = 'slipper'; L.inner = undefined; L.shoe = pal([0x4a4238, 0x3a3f48, 0x5c5046, 0x6a6864]); /* 在家穿深色的室內鞋，不要大紅大藍 */ if (sl) { L.shirt = pal([0x8496ac, 0xa89a94, 0x8fa294, 0x9a95ad, 0xb0a68e]); L.shoe = pal([0x3c3630, 0x34383e, 0x4a3f36]); L.bottom = 'pants'; L.pants = pal([0x46546a, 0x5a4c46, 0x4e5258, 0x4c4660]); } /* 睡覺：整套同色的睡衣、深色室內鞋 */ }
  else if (kind === 'clinic') { L.top = w[0] === '護理師' ? 'long' : 'jacket'; L.shirt = w[0] === '護理師' ? 0xe8b8c4 : 0xf4f6f6; L.inner = 0x6f9ac0; L.bottom = 'pants'; L.pants = 0xe6eaec; } else if (kind === 'site') { L.top = 'vest'; L.inner = 0xf39c12; L.shirt = 0x4a5a6a; L.bottom = 'pants'; L.pants = 0x4a4438; L.hat = 'cap'; L.hatColor = 0xf1c40f; } else if (kind === 'factory' || kind === 'shed') { L.top = 'long'; L.shirt = pal([0x4a6a88, 0x6a7a6a, 0x55606a]); L.bottom = 'pants'; L.pants = 0x2e3540; } else if (kind === 'office') { L.top = w[0] === '主管' ? 'suit' : 'long'; if (L.top === 'suit') { L.shirt = L.pants = 0x2a2f3a; L.inner = 0xa02a2a; L.shoes = 'leather'; } else L.shirt = pal([0xf0f0ee, 0xcfdcea, 0xe6d8e0]); L.bottom = 'pants'; } else { L.top = pal(['tee', 'long']); L.bottom = 'pants'; }
  if (w[0] === '值班員警' || w[0] === '保全') { L.top = 'long'; L.bottom = 'pants'; L.shirt = 0x1b2a4a; L.pants = 0x141c33; L.shoes = 'leather'; L.inner = undefined; } else if (w[0] === '值班的消防員') { L.top = 'tee'; L.shirt = 0x1c2430; L.bottom = 'pants'; L.pants = 0x20242c; }
  return L;
}
/* 臉和身體的搭配：只用照片裡看過、脖子接得乾淨的組合（別的組合領口會露出一塊色塊，或頭髮有一撮沒染到） */
function fit(n, sl) { /* sl：在睡覺。在家裡的人穿沒有圖案的長袖衫、長褲；不戴眼鏡（眼鏡是照原本那張臉做的，換了臉會歪） */
  const LK = G.looks, sp = LK && LK.npcSpec ? LK.npcSpec(n.h) : null; if (!sp) return; const M = 'Male_Adult_', F = 'Female_Adult_', BM = 'Business_Male_01', BF = 'Business_Female_01', L = n.h.look, h = P().h, av = h && G.people && G.people.avs[h.avFix], mine = av && av.uses ? av.uses[1] : h && h.avFix; let fs;
  if (L.female) { if (sp.body === F + '03' && (L.old || mine === F + '03')) sp.body = F + '01'; fs = L.old ? [F + '09', BF] : sp.body === F + '03' ? [F + '03'] : [F + '03', F + '12', F + '03']; }
  else { if (L.old ? sp.body === M + '09' || sp.body === M + '06' : sp.body === M + '09' && mine === M + '09') sp.body = M + '01'; fs = L.old ? [M + '03'] : sp.body === BM ? [M + '09', BM] : [M + '09', M + '01']; }
  if (sl) sp.body = L.female ? F + '01' : M + '06'; sp.glass = null; if (sp.body === M + '01') sp.pants = 0xa08c60; /* 這個人穿短褲：褲子染深色會染到小腿上 */
  const ok = fs.filter(f => f !== mine), l = ok.length ? ok : fs; sp.face = sp.cut = L.female || L.old ? l[Math.floor((n.h.seed || 0) * 97.13) % l.length] : l[0]; /* 男生用像台灣人的那張臉；主角也用那張的時候才換別張 */ if (sp.face === M + '09') sp.cut = ({ side: BM })[L.hairStyle] || M + '01'; /* 那張臉自己的頭髮是馬尾，換成短髮 */
}
function odds(k, hr) { const nt = hr >= 22.5 || hr < 6.5, work = hr >= 8 && hr < 18; return k === 'home' ? (nt ? 0.72 : hr < 9 || hr >= 18 ? 0.6 : 0.34) : k === 'office' ? (work ? 0.6 : hr < 22 && hr >= 18 ? 0.3 : 0.05) : k === 'factory' ? (work ? 0.55 : 0.3) : k === 'school' ? (work ? 0.4 : 0.12) : k === 'clinic' ? (work ? 0.6 : 0.04) : k === 'temple' ? 0.45 : k === 'shop' ? (work ? 0.12 : 0.06) : k === 'shed' ? 0.1 : work ? 0.4 : 0.14; }
function spawn(IN, R) {
  const hr = G.clock, nt = hr >= 22.5 || hr < 6.5, k = IN.kind, w0 = R.pk(WHO[IN.use] || WHO[k] || WHO.home), nm = w0[0], ps = pk(E.PERSONAS.filter(q => !/^(office|delivery|eatery|drinks|cop)$/.test(q.id)));
  const beds = IN.beds.filter(b => !b.used && cellAt(b.eu, b.ev, b.f, 1.6) >= 0), seats = IN.seats.filter(s => !s.used && cellAt(s.u, s.v, s.f, 1.1) >= 0), sl = beds.length && (k === 'home' || k === 'site' || k === 'temple') && (nt ? R() < 0.9 : R() < 0.1);
  const look = dress(w0, k, sl, R), t = R(), n = E.spawnNPC({ type: 'civ', persona: ps, name: nm, look, x: P().x, z: P().z, y: IN.base, temp: true, keep: true, noDrop: true, umb: false, state: 'idle', trait: t < 0.36 ? 'timid' : t < 0.62 ? 'brave' : 'nosy', hp: 80 });
  fit(n, sl); n.lootN = true; n.ls = R.r(0.7, 1.4); n.wk = 0; n.st = 'idle'; n.tT = 0; n.bat = (n.trait === 'brave' ? 0.85 : 0.2) > R(); n.ph = 0;
  let c = null; if (sl) { const b = R.pk(beds); b.used = true; n.bed = b; n.st = 'sleep'; c = [b.u, b.v, b.f]; n.room = undefined; quilt(n, b); batDown(n, b); }
  else if (seats.length && R() < 0.5) { const s = R.pk(seats.filter(s => s.f > 0 || IN.nf < 2).concat(seats)); s.used = true; n.seat = s; n.st = 'sit'; c = [s.u, s.v, s.f]; }
  else { for (let i = 0; i < 30 && !c; i++) { const q = rnd(); if (q && (q[2] > 0 || Math.hypot(q[0] - IN.du, q[1]) > 3.2)) c = q; } if (!c) c = rnd() || [IN.du, 2, 0]; n.st = 'idle'; n.tT = R.r(2, 6); }
  const w = LT.toW(IN, c[0], c[1]); n.x = w[0]; n.z = w[1]; n.y = IN.base + c[2] * ST; uv(n); if (n.bed) n.lf = n.bed.f; n.yaw = R() * 6.28; put(n, 0, {}); PL.list.push(n); return n;
}
/* 有人睡的床：那床棉被鼓起來（LT.quiltGeo）；坐起來時褪到腰上，下床時掀到旁邊，之後就亂亂地留在床上 */
const bodyL = n => n.h && n.h.look && n.h.look.female ? 1.56 : 1.66;
function quilt(n, b) { const q = b.qt; if (!q || !q.mesh || !LT.quiltGeo) return; n.qm = q; q.up = q.off = 0; LT.quiltGeo(q, { body: bodyL(n) }); }
/* 身體現在在哪裡（床自己的座標）：骨盆、大腿、小腿、腳、上臂、前臂、手，一段切成幾顆球 */
const SEG = [['pelvis', 'spine', 0.13, 0.13, 3], ['legL', 'shinL', 0.1, 0.075, 5], ['legR', 'shinR', 0.1, 0.075, 5], ['shinL', 'Bip01_L_Foot', 0.075, 0.06, 5], ['shinR', 'Bip01_R_Foot', 0.075, 0.06, 5], ['Bip01_L_Foot', 'Bip01_L_Toe0', 0.066, 0.052, 4], ['Bip01_R_Foot', 'Bip01_R_Toe0', 0.066, 0.052, 4], ['armL', 'foreL', 0.07, 0.06, 4], ['armR', 'foreR', 0.07, 0.06, 4], ['foreL', 'Bip01_L_Hand', 0.062, 0.05, 4], ['foreR', 'Bip01_R_Hand', 0.062, 0.05, 4], ['Bip01_L_Hand', 'Bip01_L_Finger2', 0.048, 0.03, 3], ['Bip01_R_Hand', 'Bip01_R_Finger2', 0.048, 0.03, 3]];
function bodyPts(n, up) {
  const k = n.h.sk, q = n.qm; if (!k || !k.bones || !q) return null; const J = k.bedJ || (k.bedJ = {}), m = q.m, out = [], at = s => { let b = J[s]; if (b === undefined) b = J[s] = k.bones[s] || k.inner.getObjectByName(s) || null; if (!b) return null; b.getWorldPosition(_bq2); const c = LT.toL(IN, _bq2.x, _bq2.z), x = c[0] - m[3], y = _bq2.y - IN.base - m[7], z = -c[1] - m[11]; return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]; };
  const pv = at('pelvis'), big = 0.03 * (up || 0); for (const [a, b, r0, r1, c] of SEG) { if (up > 0.35 && /^(arm|fore|Bip01_[LR]_Hand)/.test(a)) continue; const A = at(a), B = at(b); if (!A || !B) continue; if (b === 'spine' && pv && B[1] > pv[1] + 0.07) { const k = 0.07 / (B[1] - pv[1]); for (let j = 0; j < 3; j++) B[j] = A[j] + (B[j] - A[j]) * k; } const toe = b.endsWith('Toe0') || b.endsWith('Finger2') ? 1.45 : 1; for (let i = 0; i < c; i++) { const t = i / (c - 1) * toe; out.push(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, r0 + (r1 - r0) * Math.min(1, t) + (a === 'pelvis' || a.startsWith('leg') ? big : a.startsWith('shin') ? big * 0.6 : 0)); } } return out;
}
function cover(n, up, off, side) { const q = n.qm; if (!q) return; const P2 = off < 0.97 ? bodyPts(n, up) : null; let same = Math.abs(q.up - up) < 0.004 && Math.abs(q.off - off) < 0.004 && !!P2 === !!q.pts; if (same && P2) for (let i = 0; i < P2.length; i++) if (Math.abs(P2[i] - q.pts[i]) > 0.007) { same = false; break; } if (same) return; q.up = up; q.off = off; q.pts = P2; LT.quiltGeo(q, { body: bodyL(n), up, off, side: side || 1, pts: P2, seat: q.seat }); }
PL.enter = function (q) {
  IN = q; q.pk = []; q.ppl = PL.list = []; siege = breach = 0; knock = 0; pend = []; picks = new Set(G.pickups); const R = LT.rng(q.key + '@' + G.day + '/' + Math.floor(G.clock / 4)); q.t0 = G.t; if (LT.noPpl || q.flag === 1) return; if (R() < (LT.ppOdds !== undefined ? LT.ppOdds : odds(q.kind, G.clock))) { spawn(q, R); if (q.kind === 'home' && q.beds.length > 1 && R() < 0.22) spawn(q, R); }
};
PL.reset = function () { pend = []; PL.later.length = 0; };
/* 出門：追到一半的屋主、警察跟出來；其他人收掉 */
PL.leave = function (q, o) {
  const p = P(), d = q.d; for (const n of PL.list.slice()) {
    batAway(n); if (n.removed) continue; n.lootN = false; n.keep = false; const out = !o.stay && n.hp > 0 && n.state !== 'down' && n.lf === 0 && ((n.cop && p.wanted > 0) || (n.st === 'chase' && Math.hypot(n.lu - q.du, n.lv) < 7));
    if (n.st === 'call' && n.hp > 0 && !o.stay) pend.push({ t: G.t + Math.max(0.6, n.need - n.ph), n: n.name, x: d.sx, z: d.sz });
    if (n.cop || out) { const s = (PL.outs.length % 3 - 1) * 0.8, f = d.f; n.x = d.sx + (f.tx || 0) * s; n.z = d.sz + (f.tz || 0) * s; n.y = W.groundY(n.x, n.z); n.state = p.wanted > 0 || !n.cop ? 'fight' : 'return'; n.rt = null; n.losT = 0; n.sees = false; if (!n.cop) { n.aggr = true; n.hold = G.t + 0.9; PL.outs.push({ n, t: G.t + 22, x: d.sx, z: d.sz }); } }
    else E.removeNPC(n);
  }
  for (const k of q.pk) { G.scene.remove(k.g); k.removed = true; } q.pk = []; IN = null; PL.list = [];
};

/* ================= 聲音 ================= */
/* 玩家在 (x,z,y) 發出多大的聲音 */
PL.noise = function (x, z, y, amt) {
  if (!IN) return; for (const n of PL.list) { if (n.hp <= 0 || n.cop || n.st === 'chase' || n.st === 'call' || n.st === 'cower') continue; const d = Math.hypot(n.x - x, n.z - z), df = Math.abs(n.y - y) > 1.6, wall = df || !LT.see(x, y + 1.1, z, n.x, n.y + 1.1, n.z), k = amt / (1 + (d / 2.4) ** 2) * (df ? 0.34 : wall ? 0.5 : 1); n.wk += k * 0.25 * n.ls * (n.st === 'sleep' ? 1 : 1.7) + (amt >= 9 ? 1.05 : 0); /* 槍聲、爆炸：整間房子都會醒 */ if (n.wk > 0.25) n.heard = [x, z, y, G.t]; }
};
PL.light = function (r) { for (const n of PL.list) if (r.on && n.st === 'sleep' && n.bed.room === r.id) n.wk += 0.45; };
PL.took = function () { };
/* 在屋子裡開槍：全家都醒，外面的人也聽得到 */
{ const s0 = Sfx.shot; Sfx.shot = function (k, v) { if (IN && !PL.mute && LT.inside()) { const p = P(), w = WEAPONS[p.cur]; if (v === 1 && !(w && w.quiet)) { PL.noise(p.x, p.z, p.y, 12); if (!(PL.shotT > G.t)) { PL.shotT = G.t + 6; if (R0() < 0.45) PL.later.push(() => IN && G.crime(1, IN.d.sx, IN.d.sz, { loud: true, kind: 'gun' })); } } } return s0.apply(this, arguments); }; }

/* ================= 屋主 ================= */
const SAY = { wake: ['嗯……？誰啊……', '什麼聲音……？', '（翻身）……誰？'], who: ['誰在那裡？！', '是誰？出來！', '有人嗎？我聽到了喔！'], none: ['奇怪……聽錯了嗎。', '大概是老鼠吧……', '應該沒事……回去睡好了。'], see: ['有小偷！！', '你是誰！你怎麼進來的！', '救命啊！有賊！', '喂！你在我家幹什麼！'], day: ['先生，這裡不能進來喔！', '你哪位？這裡不對外開放！', '欸？你怎麼進來的？'], bat: ['給我站住！看我打斷你的腿！', '敢偷到我頭上來！', '別跑！'], call: ['喂、110 嗎？我家有小偷……', '警察先生，有人闖進我家！', '快點來，他還在裡面……'], beg: ['不要打了！東西你都拿去！', '我、我什麼都沒看到……', '別過來，我不報警就是了……'], give: ['算你跑得快！', '不要再讓我看到你！'] };
const say = (n, k, s) => { E.say(n, pk(SAY[k]), s || 2.4); };
const scream = n => { const f = n.look.female, v = Sfx.vol(n.x, n.z); Sfx.tone(f ? 760 : 420, 0.34, 0.22 * v, 'sawtooth', f ? 980 : 520); setTimeout(() => Sfx.tone(f ? 900 : 480, 0.3, 0.18 * v, 'sawtooth', f ? 620 : 340), 260); };
const armed = () => { const p = P(), w = WEAPONS[p.cur]; return w && !w.melee ? 2 : p.cur !== 'fist' ? 1 : 0; };
/* 看得到玩家嗎 */
function sees(n) { const p = P(); if (p.dead) return false; const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz); if (Math.abs(p.y - n.y) > 1.9) return false; const r = LT.roomIn(...LT.toL(IN, p.x, p.z), LT.floorOf(p.y)), lit = (r && r.lv > 0.3) || (IN.br || 0) > 0.3 || LT.torch > 0.5, far = (p.crouch ? 5.5 : 10) * (lit ? 1 : 0.45); if (d > far) return false; const a = Math.abs(U.angDiff(n.yaw, Math.atan2(dx, dz))); if (d > 1.5 && a > (n.st === 'alert' || n.st === 'search' ? 1.35 : 1.1)) return false; return LT.see(n.x, n.y + 1.5, n.z, p.x, p.y + (p.crouch ? 0.8 : 1.3), p.z); }
function spotted(n) {
  const p = P(), g = armed(); if (n.spot) return; n.spot = true; n.sinceT = 0; PL.stats.woke++; n.wk = 1; const work = IN.kind !== 'home' && G.clock >= 8 && G.clock < 18; if (n.seat) n.seat = null;
  if (work && g < 2 && !IN.robbed && n.trait !== 'brave') { n.st = 'ask'; n.tT = 5.5; say(n, 'day', 3); return; } react(n, g); void p;
}
function react(n, g) {
  say(n, 'see', 2.6); scream(n); PL.noise(n.x, n.z, n.y, 3); if (g === 2 && R0() < 0.65) return cower(n, 12 + R0() * 10); const t = n.trait;
  if (t === 'brave' && g < 2) { n.st = 'grab'; n.tT = 1.1; return; } if (n.lf === 0 && R0() < 0.25) { n.st = 'run'; n.tT = 12; return; } n.st = 'hide'; n.tT = 0; n.path = null; hideSpot(n);
}
function hideSpot(n) { const p = P(); let b = null, bs = -1e9; for (let i = 0; i < 26; i++) { const c = rnd(i < 18 ? n.lf : undefined); if (!c) continue; const w = LT.toW(IN, c[0], c[1]), y = IN.base + c[2] * ST, d = Math.hypot(w[0] - p.x, w[1] - p.z) + (c[2] !== LT.floorOf(p.y) ? 3 : 0), far = Math.hypot(c[0] - n.lu, c[1] - n.lv), s = Math.min(d, 7) - far * 0.35 + (LT.see(p.x, p.y + 1.4, p.z, w[0], y + 1.2, w[1]) ? 0 : 3.5); if (s > bs) { bs = s; b = c; } } n.hd = b; }
function cower(n, sec) { n.st = 'cower'; n.tT = sec; n.ph = 0; n.path = null; say(n, 'beg', 3); if (n.weapon) { n.weapon = null; E.setHeld(n.h, null); } }
function called(n) { PL.stats.called++; PL.later.push(() => { if (!IN) return; G.report({ pts: 2, x: IN.d.sx, z: IN.d.sz, kind: 'burglary', veh: null, t: G.t, done: false }, n); IN.known = true; }); }
function drive(n, dt) {
  const p = P(), h = n.h, dx = p.x - n.x, dz = p.z - n.z, dP = Math.hypot(dx, dz) + (Math.abs(p.y - n.y) > 1.6 ? 8 : 0); let sp = 0; const o = {}; uv(n); n.tT -= dt; n.still = false;
  n.atkT = Math.max(0, n.atkT - dt); if (n.hitT > 0) n.hitT = Math.max(0, n.hitT - dt * 2.6);
  if (n.hitAt && G.t >= n.hitAt) { n.hitAt = 0; if (n.hp > 0 && n.state !== 'down' && !p.dead && dP < 1.75) { Sfx.punch(0.8); G.hurtPlayer(n.hitDmg || 6, n); } }
  if (n.report) { n.report.inc.callers--; n.report.inc.done = true; n.report = null; }
  if (n.air) { n.vx = n.vx || 0; n.x += n.vx * dt; n.z += (n.vz || 0) * dt; n.vy = (n.vy || 0) - 16 * dt; n.y += n.vy * dt; W.collide(n, 0.3); const gy = LT.floorY(n.x, n.z, n.y + 0.5); if (n.y <= gy && n.vy < 0) { n.y = gy; n.air = false; n.vx = n.vz = 0; if (n.hp > 0) { n.state = 'down'; n.downT = rr(1.6, 3); } } return body(n, 0.25); }
  if (n.hp <= 0) { if (!n.gone) { n.gone = true; n.deadT = 0; if (n.qm) unquilt(n); if (!n.cop && !PL.list.some(m => m !== n && m.hp > 0 && !m.cop)) LT.mark(IN, 1); } n.deadT = 0; n.y = LT.floorY(n.x, n.z, n.y + 0.3); n.still = true; return body(n, 0.14); }
  n.rag = false; if (n.hurt === undefined) n.hurt = n.hp; if (n.hp < n.hurt) { const was = n.st; n.hurt = n.hp; n.x += 0; W.collide(n, 0.28); if (n.qm) unquilt(n); n.bed = null; n.seat = null; n.spot = true; if (!n.cop) { if (n.hp < 38) cower(n, 40); else if (n.bat && was !== 'cower') { n.st = 'grab'; n.tT = 0.5; } else if (was !== 'chase') { if (R0() < 0.5) cower(n, 26); else { n.st = 'hide'; hideSpot(n); } } } }
  if (n.state === 'down') { n.downT -= dt; n.still = true; n.y = LT.floorY(n.x, n.z, n.y + 0.3); if (n.downT <= 0) { n.state = n.cop ? 'fight' : 'idle'; if (!n.cop && n.st !== 'cower') { if (n.bat && n.hp > 40) n.st = 'grab', n.tT = 0.4; else cower(n, 30); } } return body(n, 0.14); }
  if (n.cop) return cop(n, dt, dP, o);
  if (n.handT > 0 && n.state === 'hands') { n.state = 'idle'; if (n.st !== 'cower') cower(n, 14); } n.state = 'idle';
  /* 玩家走路的聲音 */
  const mv = p.speed > 0.4 ? (p.speed > 5 ? 2.2 : p.crouch ? 0.05 : 0.62) : 0; if (mv && n.st !== 'chase') { const wall = !LT.see(p.x, p.y + 1.1, p.z, n.x, n.y + 1.1, n.z); n.wk += mv * dt * n.ls / (1 + (dP / 2.4) ** 2) * (Math.abs(p.y - n.y) > 1.6 ? 0.5 : wall ? 0.5 : 1) * (n.st === 'sleep' ? 0.62 : 1); if (n.wk > 0.3 && !wall) n.heard = [p.x, p.z, p.y, G.t]; } n.wk = Math.max(0, n.wk - dt * 0.022);
  const look = ['idle', 'sit', 'wander', 'alert', 'search', 'back'].includes(n.st); if (look) { n.seeT = sees(n) ? (n.seeT || 0) + dt : 0; if (n.seeT > 0.35) spotted(n); }
  if (n.seat && n.st !== 'sit') { const s = n.seat, c = cellAt(s.u, s.v, s.f, 1.2); n.seat = null; n.y = IN.base + s.f * ST; if (c >= 0) { const q = LT.cellUV(IN, c), w = LT.toW(IN, q[0], q[1]); n.x = w[0]; n.z = w[1]; } uv(n); } /* 站起來：離開椅子 */
  switch (n.st) {
    case 'sleep': n.still = true; n.zT = (n.zT || 0) - dt; if (n.zT <= 0) { n.zT = 3.2; if (dP < 9) E.say(n, n.wk > 0.55 ? '嗯……' : 'Zzz……', 1.6); } if (n.wk > 1) { n.st = 'wake'; n.tT = 1.5; say(n, 'wake', 2); } return inBed(n, 0, dt);
    case 'wake': n.still = true; if (n.tT <= 0) { const b = n.bed, far = a => Math.hypot(a[0] - (b.u + b.eu) / 2, -a[2] - (b.v + b.ev) / 2); const s = [b.s1, b.s2].sort((a, c) => far(a) - far(c)).map(a => cellAt(a[0], -a[2], b.f, 0.5)).filter(c => c >= 0) /* 從靠自己這一邊下床；那邊靠牆才從另一邊 */, c = LT.cellUV(IN, s.length ? s[0] : cellAt(b.eu, b.ev, b.f, 2)), w = LT.toW(IN, c[0], c[1]); n.x = w[0]; n.z = w[1]; n.y = IN.base + b.f * ST; n.bed = null; n.wasBed = b; uv(n); const r = IN.rooms[b.room]; if (r && !r.on) LT.toggle(r); say(n, 'who', 2.4); n.st = 'edge'; n.eT = 0; n.ep = null; return offBed(n, dt); } return inBed(n, 1, dt);
    case 'edge': n.still = true; return offBed(n, dt);
    case 'sit': { const s = n.seat; n.still = true; if (n.wk > 1) { n.st = 'alert'; n.tT = 0.9; n.seat = null; say(n, 'who'); const c = LT.cellUV(IN, cellAt(s.u, s.v, s.f, 1.2)), w = LT.toW(IN, c[0], c[1]); n.x = w[0]; n.z = w[1]; break; } o.seat = 1; const w = LT.toW(IN, s.u, s.v); n.x = w[0]; n.z = w[1]; n.y = IN.base + s.f * ST; n.yaw = IN.d.f.ry + s.a; put(n, 0, o); return; }
    case 'idle': n.still = true; if (n.wk > 1) { n.st = 'alert'; n.tT = 0.9; say(n, 'who'); break; } if (n.tT <= 0) { const c = rnd(n.lf); n.to = c; n.path = null; n.st = 'wander'; n.tT = 14; } o.phone = R0 && n.look.carry === 'phone'; break;
    case 'wander': sp = n.to ? go(n, n.to[0], n.to[1], n.to[2], 1.15, dt) : 0; if (n.wk > 1) { n.st = 'alert'; n.tT = 0.9; n.path = null; say(n, 'who'); } else if (!sp || n.tT <= 0) { n.st = 'idle'; n.tT = rr(3, 8); n.path = null; } break;
    case 'alert': if (n.heard) face(n, n.heard[0], n.heard[1], dt, 5); if (n.tT <= 0) { n.st = 'search'; n.tT = 22; n.sn = 0; n.path = null; const a = n.heard, c = a ? LT.toL(IN, a[0], a[1]) : null; n.to = c ? [c[0], c[1], LT.floorOf(a[2])] : rnd(); } break;
    case 'search': sp = n.to ? go(n, n.to[0], n.to[1], n.to[2], 1.75, dt) : 0; if (n.heard && G.t - n.heard[3] < 0.5 && n.wk > 0.8) { const c = LT.toL(IN, n.heard[0], n.heard[1]); n.to = [c[0], c[1], LT.floorOf(n.heard[2])]; } if (!sp) { n.yaw += Math.sin(G.t * 1.3) * dt * 1.6; n.lkT = (n.lkT || 0) + dt; if (n.lkT > 1.8) { n.lkT = 0; const r = LT.roomIn(n.lu, n.lv, n.lf); if (r && !r.on && R0() < 0.6 && IN.kind === 'home') LT.toggle(r); n.sn++; n.to = rnd(R0() < 0.7 ? n.lf : undefined); n.path = null; } } if (n.tT <= 0 || n.sn > 4) { say(n, 'none'); n.wk = 0.15; n.st = 'idle'; n.tT = rr(4, 8); n.path = null; } break;
    case 'ask': face(n, p.x, p.z, dt); o.talk = true; if (armed() === 2 || IN.robbed) react(n, armed()); else if (n.tT <= 0) { if (dP < 12 && sees(n)) react(n, armed()); else { n.st = 'idle'; n.spot = false; n.tT = 4; } } break;
    case 'grab': { const B0 = n.batP; if (B0 && (n.gT || 0) < 0.5 && Math.hypot(B0.x - n.x, B0.z - n.z) < 1.5) face(n, B0.x, B0.z, dt, 14); else face(n, p.x, p.z, dt); } n.still = true; if (n.gT === undefined) { n.gT = 0; n.batK = 0; } n.gT += dt; o.flat = 1; if (n.gT < 0.62) o.rum = 2; if (n.gT > 0.4 && n.h.heldId !== 'bat') { n.weapon = 'bat'; E.setHeld(n.h, 'bat'); Sfx.noise(0.06, 0.12, 900); } if (n.batP && n.h.heldId === 'bat') { batAway(n); } if (n.tT > 0 && n.tT < 1.1 - n.gT) n.tT = 1.1 - n.gT; /* 彎腰從旁邊抓起球棒，再舉起來 */ if (n.tT <= 0) { n.gT = undefined; n.st = 'chase'; n.tT = 60; n.weapon = 'bat'; E.setHeld(n.h, 'bat'); n.path = null; n.cd = 0.3; PL.stats.chase++; say(n, 'bat', 2.6); } break;
    case 'chase': { if (n.h.heldId !== 'bat') { n.weapon = 'bat'; E.setHeld(n.h, 'bat'); } const c = LT.toL(IN, p.x, p.z); if (armed() === 2 && p.aimT > 0 && dP < 7 && R0() < dt * 0.5) { cower(n, 16); break; } if (dP > 1.25) sp = go(n, c[0], c[1], LT.floorOf(p.y), 3.5, dt); else { face(n, p.x, p.z, dt, 10); n.cd -= dt; if (n.cd <= 0 && !p.dead) { n.cd = rr(1.05, 1.6); n.atkKind = 'swing'; const A = MD.ATK.swing; n.atkDur = A.dur; n.atkT = A.dur; n.hitAt = G.t + A.dur * A.hit; n.hitDmg = rr(7, 12); Sfx.swing(); } } if (n.tT <= 0 || n.lost > 6) { n.st = 'hide'; hideSpot(n); n.path = null; } break; }
    case 'hide': sp = n.hd ? go(n, n.hd[0], n.hd[1], n.hd[2], 3.2, dt) : 0; if (!sp) { n.st = 'call'; n.ph = 0; n.need = rr(5.5, 8); say(n, 'call', 3.2); Sfx.tone(697, 0.08, 0.05, 'sine'); } break;
    case 'run': sp = go(n, IN.du, 0.5, 0, 3.6, dt); if (!sp) { PL.later.push(() => pend.push({ t: G.t + 5, n: n.name, x: W && IN ? IN.d.sx : p.x, z: IN ? IN.d.sz : p.z })); n.bye = true; Sfx.noise(0.12, 0.16, 800); UI.sub(n.name + '跑出去了，他要去報警！', 2.4); } break;
    case 'call': o.call = true; face(n, p.x, p.z, dt, 2); n.ph += dt; n.cT = (n.cT || 0) - dt; if (n.cT <= 0) { n.cT = 2.8; say(n, 'call', 2.4); } if (armed() && dP < 4 && sees(n) && R0() < dt * (armed() === 2 ? 1.6 : 0.5)) { cower(n, 24); UI.sub(n.name + '嚇得掛掉電話。', 1.8); break; } if (dP < 1.6 && !armed() && R0() < dt * 0.25) { n.st = 'hide'; hideSpot(n); n.path = null; break; } if (n.ph > n.need) { n.st = 'cower'; n.tT = 60; n.done = true; called(n); } break;
    case 'cower': o.cower = true; n.still = true; if (!n.done && n.tT <= 0 && n.hp > 25) { if (dP > 4.5 || !sees(n)) { n.st = 'hide'; hideSpot(n); n.path = null; } else n.tT = 3; } break;
  }
  if (n.weapon === 'bat' && n.h.heldId === 'bat') { if (n.st === 'grab' || n.st === 'chase') { n.batK = Math.min(1, (n.batK || 0) + dt * 2.6); o.batUp = n.batK; } else if (n.batK > 0) { n.batK = Math.max(0, n.batK - dt * 3); o.batUp = n.batK; } }
  if (n.st !== 'sleep' && !n.seat) { n.y = LT.floorY(n.x, n.z, n.y + 0.02); if (dP < 0.55 && dP > 0.01 && !p.dead) { n.x -= dx / dP * (0.55 - dP); n.z -= dz / dP * (0.55 - dP); W.collide(n, 0.25); } } put(n, sp, o, dt);
}
/* 警察進來以後：看得到就抓人（一顆星）或開槍，看不到就一間一間找 */
function cop(n, dt, dP, o) {
  const p = P(), w = n.weapon, g = E.NPCGUN && E.NPCGUN[w], ck = E.COPK || { dmg: 1, acc: 1, rof: 1 }; let sp = 0; n.state = 'fight'; if (p.wanted === 0 || p.dead) { sp = go(n, IN.du, 0.5, 0, 1.6, dt); n.sees = false; if (!sp) n.bye = true; n.y = LT.floorY(n.x, n.z, n.y + 0.02); return put(n, sp, o, dt); }
  n.losT -= dt; if (n.losT <= 0) { n.losT = 0.25; const dy = Math.abs(p.y - n.y); n.sees = dy < 1.9 && dP < 14 && LT.see(n.x, n.y + 1.5, n.z, p.x, p.y + (p.crouch ? 0.8 : 1.3), p.z); if (n.sees) { const c = LT.toL(IN, p.x, p.z); n.to = [c[0], c[1], LT.floorOf(p.y)]; IN.copSaw = G.t; } } const arrest = p.wanted <= 1;
  if (n.sees && arrest && dP < 1.5) { face(n, p.x, p.z, dt, 10); p.bustT += dt * 1.6; if (!(n.arT > G.t)) { n.arT = G.t + 4; E.say(n, pk(['不要動！手舉起來！', '趴下！你被捕了！']), 2); } }
  else if (n.sees && !arrest && w && !WEAPONS[w].melee && dP < 12) { o.aim = true; face(n, p.x, p.z, dt, 10); n.cd -= dt; if (n.cd <= 0) { n.cd = (g && g.cd ? rr(g.cd[0], g.cd[1]) : rr(0.8, 1.4)) * ck.rof * 1.25; PL.mute = true; Sfx.shot((WEAPONS[w] && WEAPONS[w].snd) || w, 0.8); PL.mute = false; const mx = n.x + Math.sin(n.yaw) * 0.5, mz = n.z + Math.cos(n.yaw) * 0.5, hit = R0() < 0.42 * ck.acc * (p.speed > 5 ? 0.6 : 1) * (p.crouch ? 0.8 : 1); G.fx.part(mx, n.y + 1.35, mz, 'spark', 2, 1.5); G.fx.tracer(mx, n.y + 1.35, mz, p.x + (hit ? 0 : rr(-0.8, 0.8)), p.y + rr(0.7, 1.5), p.z + (hit ? 0 : rr(-0.8, 0.8))); if (hit) G.hurtPlayer((g ? g.dmg : 9) * ck.dmg, n); } if (dP > 5) { const y = n.yaw, c = LT.toL(IN, p.x, p.z); sp = go(n, c[0], c[1], LT.floorOf(p.y), 1.7, dt); n.yaw = y; } }
  else { if (!n.to) n.to = rnd(0); sp = n.to ? go(n, n.to[0], n.to[1], n.to[2], n.sees ? 4.2 : 2.7, dt) : 0; if (!sp && !n.sees) { n.lkT = (n.lkT || 0) + dt; n.yaw += dt * 1.5; if (n.lkT > 1.1) { n.lkT = 0; n.path = null; n.to = rnd(R0() < 0.5 ? n.lf : undefined); if (R0() < 0.3) E.say(n, pk(['這間沒有，去下一間！', '警察！出來！', '樓上也找一下！']), 2); } } }
  n.y = LT.floorY(n.x, n.z, n.y + 0.02); if (dP < 0.6 && dP > 0.01) { n.x -= (p.x - n.x) / dP * (0.6 - dP); n.z -= (p.z - n.z) / dP * (0.6 - dP); W.collide(n, 0.25); } put(n, sp, o, dt);
}
/* 擺姿勢、放到位置上 */
function put(n, sp, o, dt) { const h = n.h; n.phase = (n.phase || 0) + (dt || 0) * sp * 2.3; const p = P(); let look = 0; if (n.spot && sp === 0 && !o.aim) { look = U.angDiff(n.yaw, Math.atan2(p.x - n.x, p.z - n.z)); if (Math.abs(look) > 1.9) look = 0; } if (sp === 0 && !o.seat && (n.st === 'grab' || n.st === 'chase' || n.atkT > 0)) { const c = Math.cos(n.yaw), s = Math.sin(n.yaw), F = n.ftA; if (!F || Math.hypot(F.x - n.x, F.z - n.z) > 0.22 || Math.abs(U.angDiff(F.yaw, n.yaw)) > 0.8) n.ftA = { x: n.x, z: n.z, yaw: n.yaw, p: [[n.x + s * 0.17 + c * 0.14, n.z + c * 0.17 - s * 0.14], [n.x - s * 0.16 - c * 0.14, n.z - c * 0.16 + s * 0.14]] }; o.plant = n.y; o.feet = n.ftA.p; o.feetYaw = n.ftA.yaw - 0.3; } else { n.ftA = null; if (n.st === 'cower') o.plant = n.y; } /* 揮棒、彎腰拿棒子：左腳前、右腳後，站穩不滑步 */ E.pose(h, Object.assign({ phase: n.phase, spd: sp, amp: sp > 0 ? (sp > 3 ? 1 : 0.5) : 0, attack: n.atkT / (n.atkDur || 0.3), kind: n.atkKind || 'swing', hit: n.hitT, habit: n.st === 'idle', talk: sp === 0 && n.sayT > G.t && !o.call && !o.cower && !o.seat, look }, o)); h.g.rotation.order = 'XYZ'; h.g.rotation.set(0, n.yaw, 0); h.g.position.set(n.x, n.y, n.z); h.g.visible = true; }
function body(n, up) { if (!n.rag) { E.pose(n.h, { dead: true }); n.rag = true; } n.h.g.rotation.order = 'XYZ'; n.h.g.rotation.set(-1.5, n.yaw, 0); n.h.g.position.set(n.x, n.y + up, n.z); n.h.g.visible = true; }
/* 躺在床上：頭在枕頭那邊；k＝1 正要坐起來 */
function inBed(n, k, dt) {
  const b = n.bed, ry = IN.d.f.ry, w0 = LT.toW(IN, b.u, b.v), w1 = LT.toW(IN, b.eu, b.ev), dx = w1[0] - w0[0], dz = w1[1] - w0[1], l = Math.hypot(dx, dz) || 1, yw = Math.atan2(dx, dz), y = IN.base + b.y; n.yaw = yw; n.sitA = U.lerp(n.sitA || 0, k ? 1 : 0, Math.min(1, dt * 3)); const a = 1.47 * (1 - n.sitA * 0.72), hp = 0.14, H = 0.9 + hp * Math.sin(a), fx = w0[0] + dx / l * H, fz = w0[1] + dz / l * H; /* 以屁股為支點：屁股離枕頭 0.9 公尺，頭剛好在枕頭上 */ n.x = w0[0] + dx / l * 0.9; n.z = w0[1] + dz / l * 0.9; n.y = IN.base + b.f * ST; void ry;
  const g = n.h.g; if (n.h.sk || (!k && n.sitA < 0.02)) { const up = k ? Math.max(0.001, n.sitA * n.sitA * (3 - 2 * n.sitA)) : 0; /* 睡著：用平躺的姿勢（頭側一邊、手放肚子上），腳在床尾，人陷進床墊一點，棉被蓋得住 */ const L = n.h.look && n.h.look.female ? 1.56 : 1.66, ux = dx / l, uz = dz / l; E.pose(n.h, { lie: true, sleep: true, bed: true, bedUp: up, habit: false }); g.rotation.order = 'YXZ'; g.rotation.set(-1.52, yw, 0); g.position.set(w0[0] + ux * L, y + 0.07, w0[1] + uz * L);
    const bn = n.h.sk && n.h.sk.bones; if (k && n.bp) { g.position.copy(n.bp); if (bn && bn.pelvis) { g.updateMatrixWorld(true); const P = bn.pelvis.getWorldPosition(_bp); g.position.y += Math.max(-0.04, Math.min(0.06, y + 0.06 - P.y)); } } else if (bn && bn.pelvis && bn.head) { /* 真人模型躺下時身體不一定在軸心上：量骨盆和頭真正在哪裡再推過去。骨盆和床墊差不多高（整個人陷進床墊），頭的中心離床頭那端 0.15、比床墊高 0.15（枕在枕頭上），身體對齊床的中線 */ g.updateMatrixWorld(true); const P = bn.pelvis.getWorldPosition(_bp), H = bn.head.getWorldPosition(_bh), hd = (H.x - w0[0]) * ux + (H.z - w0[1]) * uz, lat = (P.x - w0[0]) * uz - (P.z - w0[1]) * ux, sh = 0.15 - hd, dy = Math.max(y + 0.03 - P.y, y + 0.15 - H.y); g.position.x += ux * sh - uz * lat; g.position.z += uz * sh + ux * lat; g.position.y += dy; (n.bp = n.bp || new THREE.Vector3()).copy(g.position); } if (n.qm) { g.updateMatrixWorld(true); cover(n, up, 0, 1); }
    g.visible = !!(n.h.sk || G.t - IN.t0 > 4); return; }
  E.pose(n.h, k ? { sitf: 1, lieK: 1 - n.sitA, habit: false } : { sitf: 1, lieK: 1, sleep: true, habit: false }); g.rotation.order = 'YXZ'; g.rotation.set(-a, yw, 0); g.position.set(fx, y - 0.03 + hp - hp * Math.cos(a), fz); g.visible = !!(k || n.h.sk || G.t - IN.t0 > 4); /* 真人模型組好才顯示，棉被先鼓著 */
}
const _bq2 = new THREE.Vector3(), _bp = new THREE.Vector3(), _bh = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bk = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), s01 = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/* 下床：被子掀到旁邊、腿轉到床邊、兩腳踩到地上、坐一下，再往前傾站起來（不是一下子就站在地上） */
function offBed(n, dt) {
  const b = n.wasBed, q = b.qt, g = n.h.g, bn = n.h.sk && n.h.sk.bones, ey = IN.base + b.f * ST; n.eT += dt;
  if (!n.ep) {
    const w0 = LT.toW(IN, b.u, b.v), w1 = LT.toW(IN, b.eu, b.ev), l = Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) || 1, ux = (w1[0] - w0[0]) / l, uz = (w1[1] - w0[1]) / l, lx = n.x - w0[0], lz = n.z - w0[1], sd = lx * uz - lz * ux > 0 ? 1 : -1, ox = uz * sd, oz = -ux * sd, p0 = new THREE.Vector3(), cx0 = w0[0], cz0 = w0[1]; g.updateMatrixWorld(true); if (bn && bn.pelvis) bn.pelvis.getWorldPosition(p0); else p0.set(w0[0] + ux * 0.9, IN.base + b.y + 0.1, w0[1] + uz * 0.9);
    const a1 = LT.toW(IN, b.s1[0], -b.s1[2]), a2 = LT.toW(IN, b.s2[0], -b.s2[2]), o0 = LT.toL(IN, cx0, cz0), o1 = LT.toL(IN, cx0 + ox, cz0 + oz), side = (q ? q.m[0] * (o1[0] - o0[0]) - q.m[8] * (o1[1] - o0[1]) : (a1[0] - a2[0]) * ox + (a1[1] - a2[1]) * oz) > 0 ? 1 : -1, /* 從床的哪一邊下來：直接看床的方向 */ D = q ? q.hw - side * q.px : 0.5, al = Math.min(1.35, Math.max(0.8, lx * ux + lz * uz)), cx = w0[0] + ux * al, cz = w0[1] + uz * al, F = [cx + ox * (D + 0.3), cz + oz * (D + 0.3)], yw = Math.atan2(ox, oz), c = Math.cos(yw) * 0.11, s = Math.sin(yw) * 0.11;
    const sp1 = LT.toL(IN, cx + ox * (D - 0.15), cz + oz * (D - 0.15)), qm = q && q.m, sx0 = qm ? sp1[0] - qm[3] : 0, sz0 = qm ? -sp1[1] - qm[11] : 0; if (q) q.seat = qm ? [qm[0] * sx0 + qm[8] * sz0, qm[2] * sx0 + qm[10] * sz0] : null; /* 坐的地方在床上的哪裡：棉被要讓開 */
    n.ep = { th: -1.52, y0: Math.atan2(ux, uz), p0, p1: new THREE.Vector3(cx + ox * (D - 0.15), IN.base + b.y + 0.115, cz + oz * (D - 0.15)), yw, side, x: F[0] - ox * 0.03, z: F[1] - oz * 0.03, ft: [[F[0] + c, F[1] - s], [F[0] - c, F[1] + s]] };
  }
  const e = n.ep, t = n.eT, e1 = s01(0.05, 0.95, t), e2 = s01(1.25, 2.1, t); 
  const o = { seat: 1, edge: s01(0.2, 0.85, t), rise: e2, slow: e2 <= 0, habit: false }; if (t > 0.72) { o.plant = ey; o.feet = e.ft; o.feetYaw = e.yw; } E.pose(n.h, t < 2.1 ? o : { phase: n.phase || 0, habit: false, plant: ey, feet: e.ft, feetYaw: e.yw }); /* 上身從「躺平、腰彎起來」變成「坐直」：和姿勢用一樣的速度變，看起來一直是坐著的 */ e.th += (0 - e.th) * 0.07; if (t > 1.1) e.th = 0; g.rotation.order = 'YXZ'; g.rotation.set(e.th, e.y0 + U.angDiff(e.y0, e.yw) * e1, 0); g.position.set(0, 0, 0); g.updateMatrixWorld(true);
  if (bn && bn.pelvis) { bn.pelvis.getWorldPosition(_bp); _bp.y += n.h.sk.plD || 0; } else _bp.set(0, 0.9, 0); _bk.copy(e.p0).lerp(e.p1, e1); _bk.y += 0.06 * Math.sin(Math.PI * e1); _bk.sub(_bp); _bk.y += (ey - _bk.y) * e2; _bk.x += (e.x - _bk.x) * e2; _bk.z += (e.z - _bk.z) * e2; g.position.copy(_bk); g.visible = true; n.yaw = e.yw; n.y = ey; if (n.qm) { g.updateMatrixWorld(true); cover(n, 1, s01(0, 0.6, t), e.side); if (t > 0.62) unquilt(n); }
  if (t >= 2.15) { if (n.qm) unquilt(n); const k = LT.toL(IN, e.x, e.z); if (cellAt(k[0], k[1], b.f, 0.4) >= 0) { n.x = e.x; n.z = e.z; } g.rotation.order = 'XYZ'; n.ep = n.bp = null; n.st = 'alert'; n.tT = 1.1; }
}
/* 有球棒的屋主：球棒平常就放在床邊（起床那一側）的地上，握把朝著他，彎腰就撿得到；用屋子自己的燈光畫，跟地板一樣亮 */
let batG = null; function batGeo() { if (batG) return batG; const w = MD.weaponGeo('bat'), s = w.index ? w.toNonIndexed() : w, P0 = s.attributes.position, n = P0.count, g = new THREE.BufferGeometry(), D = new Float32Array(n * 3), U2 = new Float32Array(n * 2).fill(0.5); w.computeBoundingBox(); const c = w.boundingBox.getCenter(new THREE.Vector3()), up = w.boundingBox.max.y - w.boundingBox.min.y > w.boundingBox.max.z - w.boundingBox.min.z; g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(P0.array.slice(0, n * 3)), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(s.attributes.normal.array.slice(0, n * 3)), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(s.attributes.color.array.slice(0, n * 3)), 3)); g.setAttribute('uv', new THREE.BufferAttribute(U2, 2)); g.setAttribute('dat', new THREE.BufferAttribute(D, 3)); g.translate(-c.x, -c.y, -c.z); if (up) g.rotateX(Math.PI / 2); return (batG = g); }
function batDown(n, b) {
  if (!n.bat || !MD.weaponGeo || !LT.mat || !IN.fg || !IN.fg[b.f]) return; const far = a => Math.hypot(a[0] - (b.u + b.eu) / 2, -a[2] - (b.v + b.ev) / 2), s = [b.s1, b.s2].sort((a, c) => far(a) - far(c)).find(a => cellAt(a[0], -a[2], b.f, 0.5) >= 0); if (!s) return;
  const c = LT.cellUV(IN, cellAt(s[0], -s[2], b.f, 0.5)), l = Math.hypot(b.eu - b.u, b.ev - b.v) || 1, ux = (b.eu - b.u) / l, uv = (b.ev - b.v) / l, k = (c[0] - b.u) * ux + (c[1] - b.v) * uv, ox = c[0] - b.u - ux * k, ov = c[1] - b.v - uv * k, o = Math.hypot(ox, ov) || 1, g = batGeo().clone(), D = g.attributes.dat.array; for (let i = 0; i < D.length; i += 3) { D[i] = b.room || 0; D[i + 1] = 0.35; }
  const m = new THREE.Mesh(g, LT.mat('flat', true)); m.position.set(c[0] - ox / o * 0.1 + ux * 0.62, b.f * ST + 0.034, -(c[1] - ov / o * 0.1 + uv * 0.62)); m.rotation.y = Math.atan2(-ux, uv) + 0.16; m.frustumCulled = false; IN.fg[b.f].add(m); const w = LT.toW(IN, m.position.x, -m.position.z); n.batP = { m, x: w[0], z: w[1] };
}
function batAway(n) { const q = n.batP; if (q) { n.batP = null; q.m.visible = false; if (q.m.parent) q.m.parent.remove(q.m); q.m.geometry.dispose(); } }
function unquilt(n) { const q = n.qm; if (q) { cover(n, 1, 1, n.ep ? n.ep.side : 1); n.qm = null; } n.h.g.rotation.order = 'XYZ'; }
/* 走近屋主按 E：嚇他閉嘴；倒地的人可以搜身 */
PL.interact = function (u, v, f) {
  const p = P(); for (const n of PL.list) { if (n.cop || n.lf !== f || n.bye) continue; const d = Math.hypot(n.lu - u, n.lv - v); if (n.hp <= 0) { if (!n.robbed && d < 1.25) return { label: '搜' + n.name + '的身', act: () => { n.robbed = true; const m = U.randi(6, 60) * 10; p.money += m; Sfx.cash(); LT.toast.add('$' + m, '#6dff9a', 0); } }; continue; }
    if (d > 1.9 || !['ask', 'call', 'hide', 'grab'].includes(n.st) || (n.thT > G.t)) continue; return { label: '恐嚇' + n.name, act: () => { n.thT = G.t + 3; const g = armed(), ok = R0() < [0.4, 0.75, 0.97][g] * (n.trait === 'brave' ? 0.55 : 1); UI.sub(g ? '你：安靜！把電話放下！' : '你：閉嘴！不准叫！', 1.8); if (ok) cower(n, g === 2 ? 45 : 26); else { UI.sub(n.name + '：我才不怕你！', 1.8); if (n.bat) { n.st = 'grab'; n.tT = 0.6; } } } }; }
  return null;
};

/* ================= 每一格 ================= */
PL.tick = function (dt) {
  if (!IN) return; const p = P(); for (const n of PL.list.slice()) { if (n.removed) { PL.list.splice(PL.list.indexOf(n), 1); continue; } drive(n, dt); if (n.bye) { n.lootN = false; PL.list.splice(PL.list.indexOf(n), 1); if (n.cop) { n.x = IN.d.sx; n.z = IN.d.sz; n.y = W.groundY(n.x, n.z); n.state = 'return'; n.rt = null; n.keep = false; n.cop = undefined; } else E.removeNPC(n); } }
  IN.ppl = PL.list; if (LT.act() && LT.act().kind === 'search') IN.robbed = IN.robbed || PL.list.some(n => !n.cop && n.hp > 0 && n.spot && sees(n));
  // 掉在屋子裡的東西（警察的槍、鈔票）：走過去就撿
  for (const k of G.pickups.slice()) { if (picks.has(k)) continue; if (!LT.in3(k.x, IN.base + 0.9, k.z)) { picks.add(k); continue; } G.pickups.splice(G.pickups.indexOf(k), 1); const q = LT.toL(IN, k.x, k.z), c = cellAt(q[0], q[1], LT.floorOf(p.y), 2); k.ly = p.y; if (c >= 0) { const u = LT.cellUV(IN, c), w = LT.toW(IN, u[0], u[1]); k.x = w[0]; k.z = w[1]; k.ly = IN.base + u[2] * ST; } IN.pk.push(k); }
  for (const k of IN.pk.slice()) { k.t += dt; k.g.rotation.y = k.t * 1.6; k.g.position.set(k.x, k.ly + 0.75 + Math.sin(k.t * 2.2) * 0.08, k.z); if (p.dead || Math.hypot(k.x - p.x, k.z - p.z) > 0.95 || Math.abs(k.ly - p.y) > 1.2) continue; if (k.kind === 'money') { p.money += k.amount || 0; Sfx.cash(); LT.toast.add('$' + (k.amount || 0), '#6dff9a', 0); } else if (k.kind === 'weapon' && WEAPONS[k.id]) { const had = p.weapons[k.id]; p.weapons[k.id] = true; if (k.ammo && p.ammo[k.id] !== undefined) p.ammo[k.id] += k.ammo; LT.toast.add(WEAPONS[k.id].name + (had ? '的子彈' : '！'), '#ffd24d', 0); Sfx.pickup(); } G.scene.remove(k.g); k.removed = k.taken = true; IN.pk.splice(IN.pk.indexOf(k), 1); }
  police(dt);
};
function police(dt) {
  const p = P(), d = IN.d; if (p.wanted <= 0 || p.dead) { siege = 0; breach = 0; return; } const ls = p.lastSeen, known = IN.known || IN.seenIn || (ls && Math.hypot(ls.x - d.sx, ls.z - d.sz) < 16 && G.t - IN.t0 < 400), out = G.npcs.filter(n => n.type === 'cop' && !n.lootN && n.hp > 0 && !n.air && n.state === 'fight' && Math.hypot(n.x - d.sx, n.z - d.sz) < 17); if (!known || !out.length) { if (siege > 0 && !out.length) siege = Math.max(0, siege - dt * 0.5); return; }
  siege += dt; knock -= dt; const ins = PL.list.filter(n => n.cop && n.hp > 0).length, max = p.wanted <= 1 ? 1 : p.wanted <= 3 ? 2 : 3;
  if (!breach && siege > 0.6 && knock <= 0) { knock = 3.4; for (let i = 0; i < 3; i++) setTimeout(() => Sfx.noise(0.07, 0.4, 260, 'lowpass'), i * 170); UI.sub(siege < 4 ? '門外：「警察！開門！」' : pk(['門外：「再不出來我們就進去了！」', '門外：「裡面的人出來！」']), 2.4); PL.noise(d.x, d.z, d.y, 2.2); }
  if (siege > (p.wanted >= 3 ? 7 : 11) && ins < max) { breach -= dt; if (breach <= 0) { breach = 1.4; const n = out.sort((a, b) => Math.hypot(a.x - d.sx, a.z - d.sz) - Math.hypot(b.x - d.sx, b.z - d.sz))[0]; bring(n); } }
}
/* 一個警察進屋 */
function bring(n) { const w = LT.toW(IN, IN.entry.u, 0.45); if (!PL.stats.b0 || PL.stats.b0 !== IN) { PL.stats.b0 = IN; PL.stats.breach++; Sfx.crash(0.6); if (IN.front) { IN.front.want = 1; IN.front.sp = 5; } UI.sub('警察衝進來了！', 2); } n.lootN = true; n.cop = true; n.x = w[0]; n.z = w[1]; n.y = IN.base; n.st = 'cop'; n.path = null; n.losT = 0; n.sees = false; n.hurt = n.hp; n.cd = rr(0.5, 1); const c = LT.toL(IN, P().x, P().z); n.to = IN.copSaw || R0() < 0.5 ? [c[0], c[1], LT.floorOf(P().y)] : null; uv(n); PL.list.push(n); }
PL.bring = bring;
/* 不在屋子裡也要算的：跑掉以後屋主還是打完電話、追出來的屋主放棄了就收掉 */
G.onTick.push(dt => {
  while (PL.later.length) PL.later.shift()();
  for (let i = pend.length - 1; i >= 0; i--) if (G.t > pend[i].t) { const q = pend.splice(i, 1)[0]; if (!P().dead) { G.report({ pts: 2, x: q.x, z: q.z, kind: 'burglary', veh: null, t: G.t, done: false }, { name: q.n }); if (IN) IN.known = true; } }
  for (let i = PL.outs.length - 1; i >= 0; i--) { const q = PL.outs[i], n = q.n, p = P(); if (n.removed) { PL.outs.splice(i, 1); continue; } if (n.hp > 0 && (G.t > q.t || U.dist(n.x, n.z, q.x, q.z) > 34) && n.state === 'fight') { E.say(n, pk(SAY.give), 2.4); n.state = 'return'; n.aggr = false; n.weapon = null; E.setHeld(n.h, null); q.gone = G.t + 8; } if ((q.gone && G.t > q.gone && U.dist(n.x, n.z, p.x, p.z) > 12) || (n.hp <= 0 && n.deadT > 20)) { E.removeNPC(n); PL.outs.splice(i, 1); } } void dt;
});
})();
