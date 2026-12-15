'use strict';
/* 第 33 段：任務人物的光環（marks.js）、地圖上的國道和匝道入口（hwmap.js） */
G.tests.push({ n: 33, name: '任務光環、地圖上的國道', run(c) {
  const { ok, fresh, p, W, MS, E, ST } = c, T = c.T, MK = G.marks, HM = G.hwmap, d0 = Object.assign({}, MS.done), NAV = G.nav, L = () => MK.layers;
  const kinds = k => MK.list.filter(q => q.kind === k), of = n => MK.list.find(q => q.n === n), inst = (nm, n) => { const l = L()[nm], a = l.A.iP.array; for (let i = 0; i < l.g.instanceCount; i++) if (Math.hypot(a[4 * i] - n.x, a[4 * i + 2] - n.z) < 0.06) return a[4 * i + 1]; return null; };
  const near = (a, b, e) => Math.abs(a - b) < (e || 0.3), nameTxt = h => h ? h.name : '點不到';
  try {
    /* ---- 光環 ---- */
    fresh(); G.clock = 15; MS.done = {}; const QG = MS.questGiver, ch = MS.givers.find(g => g.id === 'chen'); T.tp(QG.x + 3, QG.z, 0); G.sim(0.6);
    const a = of(QG.npc), b = of(ch.npc), rq = inst('ring', QG.npc), hq = inst('halo', QG.npc);
    ok('可以接任務的人有金黃色光環：腳下光圈、頭上光環和符號，車站的阿德、老陳都有', !!a && a.kind === MK.JOB && !!b && near(rq, QG.npc.y + 0.05, 0.02) && hq > QG.npc.y + 1.5 && hq < QG.npc.y + 2.4 && L().sprite.g.instanceCount > 4, '頭上光環離地 ' + (hq === null ? '?' : (hq - QG.npc.y).toFixed(2)) + ' m');
    ok('舊的淡黃色光柱拿掉了（不會兩套疊在一起）', MS.givers.every(g => !g.marker) && !G.fx.markers.some(m => MS.givers.some(g => U.dist(g.x, g.z, m.position.x, m.position.z) < 0.5)));
    T.tp(QG.x + 100, QG.z + 10, 0); G.sim(0.5); const far = of(QG.npc), bm = inst('beam', QG.npc);
    ok('100 公尺外：光柱、符號、距離都還在，被房子擋住也會淡淡地穿透顯示', !!far && far.d > 90 && bm !== null && MK.ghost.visible && MK.ghost.material.depthTest === false && inst('ring', QG.npc) === null, far ? MK.fmt(far.d) : '沒有');
    // 接任務以後：接任務的光環收掉，換成藍綠色的「要找的人」
    const QL = MS.quests; T.tp(QG.x + 3, QG.z, 0); MS.start(QL[0]); let x = MS.ctx; G.sim(0.5); const jobs = kinds(MK.JOB).length, s0 = MS.active.steps[MS.idx], hid = MS.marker && !MS.marker.children[1].visible;
    T.tp(s0.x, s0.z, 0); G.sim(0.4); const m1 = of(x.ama), ring0 = !(x.rings && x.rings.length);
    ok('接了任務：金黃光環收掉，要找的人是藍綠色（對話符號），原本的黃光柱和藍圈不會疊在她身上', jobs === 0 && hid && m1 && m1.kind === MK.FIND && m1.icon === 'talk' && m1.main && ring0, m1 ? m1.icon : '沒有標');
    T.tp(x.ama.x + 1.6, x.ama.z, 0); G.sim(0.4); const m2 = of(x.ama), ic = m2 && m2.icon; let off = 0; const A = x.ama; for (let i = 0; i < 12; i++) { p.x += 0.35; G.sim(0.25); const y = inst('ring', A); if (y === null || !near(y, A.y + 0.05, 0.02)) off++; }
    ok('護送中換成盾牌符號，人走動時光環緊跟在腳下', ic === 'escort' && off === 0 && A.state === 'follow', ic + '、跟丟 ' + off + ' 次');
    // 高架橋上、車上：高度要對
    const e7 = W.edges.find(e => e.mw === 1 && e.len > 400 && W.edgeY(e, 200) > 6), q7 = W.edgePt(e7, 200, 0), y7 = W.edgeY(e7, 200), s1 = { x: A.x, z: A.z, y: A.y }, p1 = { x: p.x, z: p.z, y: p.y }; p.x = q7.x + 4; p.z = q7.z; p.y = y7; A.x = q7.x; A.z = q7.z; A.y = y7; MK.tick(1 / 60); const yb = inst('ring', A), hb = inst('halo', A); A.veh = { x: q7.x + 2, z: q7.z, y: y7 + 0.4 }; MK.tick(1 / 60); const yv = inst('ring', A.veh); delete A.veh; Object.assign(A, s1); Object.assign(p, p1);
    ok('人在高架橋上、坐在車上，光環的高度和位置都對', near(yb, y7 + 0.05, 0.02) && hb > y7 + 1 && near(yv, y7 + 0.45, 0.02), '橋面 ' + y7.toFixed(1) + ' m、光圈 ' + (yb || 0).toFixed(2) + ' m');
    MS.fail('reset', true); G.sim(0.5); ok('任務結束：任務的光環全部消失，可接任務的光環回來', !of(A) && kinds(MK.FIND).length === 0 && kinds(MK.JOB).length > 0 && inst('ring', A) === null);
    // 敵人：紅色；倒下就消失
    MS.done = { q1: 1, q2: 1, q3: 1, q4: 1 }; G.god = true; MS.start(QL[4]); x = MS.ctx; const sg = MS.active.steps[MS.idx]; T.tp(sg.x, sg.z, 0); G.sim(0.4); for (const n of x.targets) n.state = 'idle'; const en = kinds(MK.ENEMY).length, n0 = x.targets[0], before = inst('ring', n0) !== null; E.hurtNPC(n0, 9999, null); G.sim(0.4);
    ok('要打的敵人是紅色，倒下的馬上消失、其他人的還在', en === 4 && before && !of(n0) && inst('ring', n0) === null && kinds(MK.ENEMY).length === 3, en + ' → ' + kinds(MK.ENEMY).length);
    MS.fail('reset', true); G.god = false; G.sim(0.4);
    // 回去找委託人領賞
    MS.done = {}; MS.start(QL[0]); x = MS.ctx; const st5 = { t: 'goto', at: () => ({ x: QG.x, z: QG.z }), r: 3.5, text: '測試' }, s5 = MS.active.steps, k5 = MS.idx; MS.target = { x: QG.x, z: QG.z }; MS.active = Object.assign({}, QL[0], { steps: s5.map((s, i) => i === k5 ? Object.assign({ x: QG.x, z: QG.z }, st5) : s) }); T.tp(QG.x + 12, QG.z, 0); G.sim(0.3); const rw = of(QG.npc);
    ok('「回去找委託人」：委託人身上是藍綠色的 $ 符號，原本的黃光柱收起來', !!rw && rw.kind === MK.FIND && rw.icon === 'reward' && MS.marker && !MS.marker.visible); MS.fail('reset', true); G.sim(0.4);
    // 數量上限、效能
    const ex = []; for (let i = 0; i < 40; i++) ex.push({ key: 'st33_' + i, x: p.x + 3 + i, z: p.z + 3, y: p.y, kind: MK.ENEMY, icon: 'enemy', main: true, n: null }); const fx = () => ex; MK.extra.push(fx); for (let i = 0; i < 60; i++) MK.tick(1 / 60); const t0 = performance.now(); for (let i = 0; i < 200; i++) MK.tick(1 / 60); const ms = (performance.now() - t0) / 200, nl = MK.list.length; MK.extra.splice(MK.extra.indexOf(fx), 1); for (let i = 0; i < 40; i++) MK.tick(1 / 60);
    ok('同時存在的光環有上限、每格很輕（不管幾個人都只多 6 次繪製）', nl <= MK.max && ms < 0.7 && MK.group.children.length === 6, nl + ' 個、' + ms.toFixed(3) + ' 毫秒');

    /* ---- 地圖上的人 ---- */
    MS.done = {}; T.tp(ST.x + 400, ST.z + 420, 0); G.sim(0.3); UI.drawMaps(); const MD = MK.miniDrawn || [];
    ok('小地圖：可接任務的人在範圍外時貼在邊緣、有方向', MD.filter(q => q.kind === MK.JOB && q.out).length >= 4 && MD.every(q => Math.hypot(q.X - 105, q.Y - 105) < 105), MD.map(q => q.name).join('、'));
    UI.toggleMap(true); UI.bv.cx = ST.x; UI.bv.cz = ST.z; UI.bv.s = 0.3; UI.drawMaps(); const BD = MK.bigDrawn || [], nm = BD.filter(q => q.label).map(q => q.q.n.name);
    ok('大地圖：可接任務的人有名字，靠在一起的會分開', nm.includes(QG.npc.name) && nm.includes(ch.npc.name) && BD.every((q, i) => BD.every((o, j) => j <= i || Math.hypot(q.X - o.X, q.Y - o.Y) > 16)), nm.join('、'));

    { const f = () => ({ key: 'st33_spot', x: ST.x + 60, z: ST.z, y: 0, h: 1, kind: MK.FIND, icon: 'talk', main: true, name: '測試地點' }); MK.extra.push(f); G.sim(0.4); UI.bv.cx = ST.x; UI.bv.cz = ST.z; UI.bv.s = 0.4; UI.drawMaps(); const a = (MK.bigDrawn || []).find(q => q.q.key === 'st33_spot'), h = a && MK.hit(a.X, a.Y, 1), bm = inst('beam', { x: ST.x + 60, z: ST.z }); MK.extra.splice(MK.extra.indexOf(f), 1); G.sim(0.4);
      ok('其他系統也能標一個地點（沒有人）：現場有光柱和符號，大地圖有名字、點得到', !!a && !!a.label && bm !== null && !!h && h.name === '測試地點' && near(h.x, ST.x + 60), a ? nameTxt(h) : '沒有標'); }

    /* ---- 國道 ---- */
    { UI.bv.cx = ST.x; UI.bv.cz = ST.z; UI.bv.s = 0.4; G.waypoint = null; UI.drawMaps(); const F = HM.bigInfo.far, S0 = UI.el.bigc.width, inM = F && F.X > 20 && F.Y > 20 && F.X < S0 - 20 && F.Y < S0 - 20; if (F) UI.pickMap(F.lab[0] + 6, F.lab[1] + 6, { x: ST.x, z: ST.z });
      ok('大地圖：畫面裡沒有國道入口時，邊上有箭頭牌子寫最近的入口和距離，點下去就導航', !!F && inM && HM.bigInfo.icons.length === 0 && !!G.waypoint && G.waypoint.hw === F.q, F ? F.q.full : '沒有牌子'); G.waypoint = null; }
    const ents = HM.entries, E0 = ents.find(q => /中壢交流道/.test(q.ic)); const names = new Set(ents.map(q => q.ic));
    ok('從路網算出每個匝道入口（中壢、中豐、內壢），都有北上或南下', ents.length >= 6 && ['中壢交流道', '中豐交流道', '內壢交流道'].every(k => names.has(k)) && ents.every(q => /北上|南下|東向|西向/.test(q.dir)), ents.map(q => q.ic.replace('交流道', '') + q.dir).join('、'));
    const px = (cv, X, Y) => [...cv.getContext('2d').getImageData(Math.round(X), Math.round(Y), 1, 1).data].slice(0, 3), orange = q => q[0] > 225 && q[1] > 110 && q[1] < 200 && q[2] < 90;
    const bc = UI.el.bigc, S = bc.width; const mx = -700, mz = -2200, ms2 = 0.17; UI.bv.cx = mx; UI.bv.cz = mz; UI.bv.s = ms2; UI.drawMaps(); const I = HM.bigInfo, sh = new Set(I.shields.map(q => q.name)), ics = I.ics.map(q => q.name);
    let hit = 0, tot = 0; for (const e of W.edges) if (e.mw === 1 && e.len > 200) for (let s = 50; s < e.len; s += 230) { const q = W.edgePt(e, s, 0), X = S / 2 + (q.x - mx) * ms2, Y = S / 2 + (q.z - mz) * ms2; if (X < 5 || Y < 5 || X > S - 5 || Y > S - 5) continue; tot++; if (orange(px(bc, X, Y))) hit++; }
    ok('大地圖：國道是橘色粗線（不是跟一般路一樣的顏色），有國道1號、五楊高架和交流道名稱', tot > 20 && hit / tot > 0.6 && sh.has('國道1號') && sh.has('五楊高架') && ['中壢交流道', '中豐交流道', '內壢交流道'].every(k => ics.includes(k)), '取樣 ' + tot + ' 點、橘色 ' + hit + '；' + [...sh].join('、') + '；' + ics.join('、'));
    const lg = document.getElementById('maplegend').getBoundingClientRect(), mr = bc.getBoundingClientRect(); ok('大地圖開著時有圖例，不會蓋到地圖、不會超出畫面', lg.width > 60 && lg.left >= -1 && lg.bottom <= innerHeight + 1 && (lg.right <= mr.left + 1 || lg.top >= mr.bottom - 1), Math.round(lg.left) + ',' + Math.round(lg.top) + ' ' + Math.round(lg.width) + '×' + Math.round(lg.height));
    const I0 = I.icons.find(q => q.qs.includes(E0)); G.waypoint = null; UI.pickMap(I0.X + 3, I0.Y - 2, { x: E0.x + 10, z: E0.z }); const wp = G.waypoint;
    ok('大地圖點匝道入口的圖示：直接設成導航點（對準入口）', !!wp && wp.hw === E0 && U.dist(wp.x, wp.z, E0.x, E0.z) < 0.1, wp && wp.name); UI.toggleMap(false);
    T.tp(ST.x, ST.z, 0); G.waypoint = null; G.sim(0.1); UI.drawMaps(); const ar = HM.miniInfo.arrow, nr = HM.nearest(p.x, p.z);
    ok('小地圖：附近沒有匝道入口時，邊緣有箭頭指向最近的入口和距離', !!ar && ar.id === nr.q.id && near(ar.d, nr.d, 1), ar ? nr.q.ic + ' ' + MK.dist(ar.d) : '沒有箭頭');
    T.tp(E0.jx, E0.jz, 0); G.sim(0.1); UI.drawMaps(); ok('小地圖：走到交流道旁看得到國道粗線和入口圖示，箭頭收起來', HM.miniInfo.lines > 0 && HM.miniInfo.icons > 0 && !HM.miniInfo.arrow, HM.miniInfo.lines + ' 條、' + HM.miniInfo.icons + ' 個入口');
    // 每一個入口：導航走得到（照單行道）、車子沿匝道上得去（用遊戲裡的橋面碰撞和高度一步一步走）
    const bad = []; for (const q of ents) {
      const r = NAV.find(ST.x, ST.z, q.x, q.z, true, true), last = r && r.steps[r.steps.length - 1]; if (!r || last.ri !== q.ri || r.steps.some(s => W.roads[s.ri].c <= 2 && s.ri !== q.ri)) { bad.push(q.full + '：平面道路到不了'); continue; }
      for (const d of q.dirs) { const tr = HM.track(d, 1, 120), o = { x: tr[0][0], z: tr[0][1], y: 0, hwRi: -1 }; let push = 0, jump = 0; for (const [tx, tz] of tr) { const v = { x: tx, z: tz }; W.hwMove(v, 1, o); push = Math.max(push, U.dist(v.x, v.z, tx, tz)); const y = W.groundY(v.x, v.z, o.y); jump = Math.max(jump, Math.abs(y - o.y)); o.y = y; const h = W.hwAt(v.x, v.z, o.y, 0); if (h) o.hwRi = h.ri; }
        if (o.y < 5 || push > 1.2 || jump > 1) bad.push(q.full + '→' + d.rt.name + d.dir + '：高 ' + o.y.toFixed(1) + '、擋 ' + push.toFixed(1) + '、落差 ' + jump.toFixed(2)); } }
    ok('每一個匝道入口：導航照單行道走得到，沿匝道開得上主線（中間沒有被擋住）', bad.length === 0, bad.join('；') || ents.length + ' 個入口');
    // 現場實際擺出來的東西（圍牆、樹、桿子、橋墩）：車子前後左右都不會碰到（匝道口曾經被空地的圍牆橫著擋住）
    const blk = []; let nChk = 0; for (const q of ents) for (const d of q.dirs) { const tr = HM.track(d, 2, 0); let lx = 1e9, lz = 1e9, y = 0; for (let i = 1; i < tr.length; i++) { const [tx, tz] = tr[i]; y = W.groundY(tx, tz, y); if (y > 0.6) continue; if (U.dist(tx, tz, lx, lz) > 90) { T.tp(tx, tz, 0); lx = tx; lz = tz; } const a = Math.atan2(tx - tr[i - 1][0], tz - tr[i - 1][1]); nChk++; for (const s of [-0.6, 0.6]) { const v = { x: tx + Math.cos(a) * s, z: tz - Math.sin(a) * s }, x0 = v.x, z0 = v.z; W.collide(v, 1); if (U.dist(v.x, v.z, x0, z0) > 0.05) { blk.push(q.ic + q.dir + ' ' + Math.round(tx) + ',' + Math.round(tz)); break; } } } }
    ok('每一條匝道貼著地面的那一段，現場沒有圍牆、樹、桿子擋住車子', nChk > 100 && blk.length === 0, '檢查 ' + nChk + ' 點' + (blk.length ? '、擋住 ' + blk.length + '：' + blk.slice(0, 5).join('；') : ''));
    // 真的開一台車上去（最短的那個入口）
    const drive = (v, tr, maxT) => { // 像人一樣開：時速 40 以內，對著前面 10 公尺左右的點轉方向盤
      let i = 0, t = 0; const K = Input.keys; while (i < tr.length && t < maxT && p.veh === v) { const w = tr[i], dx = w[0] - v.x, dz = w[1] - v.z; if (Math.hypot(dx, dz) < 9) { i++; continue; } const diff = U.angDiff(v.yaw, Math.atan2(dx, dz)), st = U.clamp(-diff * 2.5, -1, 1), lim = Math.abs(diff) > 0.35 ? 6 : 11; K.KeyW = v.speed < lim; K.KeyS = v.speed > lim + 2; K.KeyD = st > 0.12; K.KeyA = st < -0.12; G.tick(1 / 60); Input.endFrame(); t += 1 / 60; }
      K.KeyW = K.KeyS = K.KeyA = K.KeyD = false; return { reached: i >= tr.length, sec: +t.toFixed(1) }; };
    { const q = ents.slice().sort((a, b) => a.len - b.len)[0], d = q.dirs[0], tr = HM.track(d, 12, 150); fresh(); T.tp(q.jx, q.jz, 0); HM.go(q); const v = E.spawnVehicle('sedan', q.jx - Math.sin(q.yaw) * 4, q.jz - Math.cos(q.yaw) * 4, q.yaw, { fuel: 1 }); v.ai = null; p.x = v.x + 1.8; p.z = v.z; c.clearAround(v.x, v.z, 120); G.sim(0.1); if (!p.veh) T.tap('KeyF'); G.sim(0.2); const inV = p.veh === v; T.place(v, q.jx - Math.sin(q.yaw) * 3, q.jz - Math.cos(q.yaw) * 3, q.yaw);
      const r = drive(v, tr, 90); ok('實際開車：從【' + q.ic + ' ' + q.dir + '】入口開上國道主線，到入口時提示、導航點自動清掉', inV && r.reached && v.y > 5 && !G.waypoint, '車子離地 ' + v.y.toFixed(1) + ' m、' + r.sec + ' 秒'); G.exitVehicle(true); E.removeVeh(v); }
  } finally { if (UI.mapOpen) UI.toggleMap(false); if (MS.active) MS.fail('reset', true); G.god = false; G.waypoint = null; MS.done = d0; fresh(); T.tp(ST.x, ST.z, ST.yaw); }
} });
