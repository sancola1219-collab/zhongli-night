'use strict';
/* 自我測試第 37 段：地圖分區載入（js/region.js）。
   固定值是分區之前（整個中壢一次載入）的結果：地點、建築的位置和高度都要跟以前一模一樣。 */
G.tests.push({ n: 37, name: '地圖分區', run({ ok, fresh, clearAround, ST, p, E, W, A, T }) {
  const RG = MAPRG, M = window.ZHONGLI_MAP, F = M.first, near = (a, b, d) => Math.abs(a - b) < (d || 0.2);
  // 37-1 地點沒有跑掉
  { const OLD = { station: [0, 0, 2.5, -80.9], police: [-413.3, -39.3, -413.1, -39.2], hospital: [301.3, -1020.2, 287.5, -1040.9], sogo: [-253.7, -1040.6, -248.8, -1077.9], cycu: [1420.8, -512.5, 1413.4, -514.3], ncu: [-3187.9, -1372.5, -3162.9, -1301], market: [-1045.9, -794.1, -1094.9, -803.9], market2: [1449.4, -186.4, 1443.9, -193.3], temple: [168.2, -1017.7, 141.9, -1022.7], river: [-767.9, -305.9, -762.2, -336.3], gas: [-252, -309.4, -248.6, -317.3], cvs: [-36.4, 66.1, -39.7, 57.3], hardware: [1857.6, -151.4, 1865.3, -141.8], cloth: [-49, -105, -43.9, -93.7], garage: [395.9, 991.5, 395.5, 1019.9], betel: [160, -260, 154.8, -275.4], park: [23.2, -665.6, -37.9, -662.3], ware: [497.3, 1747.2, 495.6, 1735.9], home: [-89.5, 267.1, -92.3, 268.3] };
    const bad = Object.keys(OLD).filter(k => { const a = A[k], o = OLD[k]; return !a || !near(a.x, o[0]) || !near(a.z, o[1]) || !near(a.cx, o[2]) || !near(a.cz, o[3]); });
    ok('37 分區後，原本的 19 個地點都在原位', !bad.length, bad.join('、') || '全部一樣'); }
  // 37-2 建築的編號、位置、高度、外牆沒有變；數量也一樣
  { const OLD = { 0: [13.8, 1, '-13158_-1438_1128'], 10895: [8.11, 1, '326_-2037_1731'], 16198: [16.6, 6, '5008_-4659_2825'], 16199: [23.7, 5, '-10041_-4727_83'], 40000: [10.5, 0, '6133_2830_46'], 63400: [7.2, 5, '3401_-12202_96'] };
    const seen = new Set(); let gen = 0; const hit = {}, t0 = performance.now(), on0 = RG.open().length;
    RG.scan(C => { for (const b of C.blds) { if (b.i < 63401 && !seen.has(b.i)) { seen.add(b.i); if (b.g) gen++; } if (OLD[b.i]) hit[b.i] = [Math.round(b.h * 100) / 100, b.fac, W.bldKey(b)]; } });
    const bad = Object.keys(OLD).filter(k => JSON.stringify(OLD[k]) !== JSON.stringify(hit[k]));
    ok('37 中壢的建築 63,401 棟都在，高度、外牆、固定編號跟以前一樣', seen.size === 63401 && gen === 47202 && !bad.length && RG.open().length === on0, seen.size + ' 棟（補的 ' + gen + '）、整張看一遍 ' + Math.round(performance.now() - t0) + ' ms' + (bad.length ? '、不一樣：' + bad.join(',') + ' ' + JSON.stringify(hit) : '')); }
  // 37-3 記憶體裡只留附近的
  { fresh(); T.tp(ST.x, ST.z, ST.yaw); RG.trim(p.x, p.z, 1100, -1); const n = W.blds.length, k = RG.open().length; ok('37 平常只拆開附近的分區', n > 500 && n < 12000 && k < 40, k + ' 塊、' + n + ' 棟（全部 ' + (M.bldCount || 0) + ' 棟）'); }
  // 37-4 查遠的地方會自動拆開，走遠了會收掉，再查一次結果一樣
  { const q = [[-3187, -1372], [1420, -512], [3000, 1400], [-5500, -2300], [-1400, -4200], [500, 1740]], f = () => q.map(([x, z]) => { let s = ''; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) s += W.hitsSolid(x + i * 9, z + j * 9, 1) ? 1 : 0; const l = W.landAt(x, z); return s + (l ? l.t + '/' + l.n : '-') + W.density(Math.floor(x / 32), Math.floor(z / 32)); }).join();
    RG.trim(p.x, p.z, 1100, -1); const a = f(), n1 = RG.open().length; const cl = RG.trim(p.x, p.z, 1100, -1), n2 = RG.open().length, b = f(); RG.trim(p.x, p.z, 1100, -1);
    ok('37 查遠方的碰撞、土地：自動拆開、收掉後再查一樣', a === b && a.includes('1') && n1 > n2 && cl > 0, '拆開到 ' + n1 + ' 塊、收掉 ' + cl + ' 塊'); }
  // 37-5 開車高速穿過好幾塊：周圍的區塊、建築一直都在，撞得到
  { fresh(); const r = G.nav.find(A.station.cx, A.station.cz, A.ncu.cx, A.ncu.cz, true), pts = r.pts; T.tp(pts[0], pts[1], 0); let i = 0, x = pts[0], z = pts[1], lack = 0, chk = 0, hole = 0, cross = new Set(), sync0 = RG.stat.sync;
    for (let n = 0; n < 60 * 75 && i + 3 < pts.length; n++) { let go = 40 / 60; while (go > 0 && i + 3 < pts.length) { const dx = pts[i + 2] - x, dz = pts[i + 3] - z, l = Math.hypot(dx, dz); if (l > go) { x += dx / l * go; z += dz / l * go; go = 0; } else { go -= l; x = pts[i + 2]; z = pts[i + 3]; i += 2; } }
      p.x = x; p.z = z; p.vx = p.vz = 0; W.update(1 / 60); cross.add(Math.floor(x / RG.CH) + ',' + Math.floor(z / RG.CH));
      if (n % 60 === 30) { chk++; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!W.tiles.has(W.key(Math.floor(x / 256) + a, Math.floor(z / 256) + b))) lack++; if (!RG.has(x - 300, z - 300, x + 300, z + 300)) hole++; } }
    p.hp = 100; ok('37 時速 144 公里穿過 ' + cross.size + ' 塊分區：周圍的街景一直都在', chk > 30 && lack === 0 && hole === 0 && cross.size >= 6, '檢查 ' + chk + ' 次、缺 ' + lack + '、分區沒準備好 ' + hole + ' 次、當場拆 ' + (RG.stat.sync - sync0) + ' 塊'); }
  // 37-6 走到沒有蓋過的地方：房子擋得住人
  { fresh(); T.tp(A.cycu.cx, A.cycu.cz); const b = W.bldsNear(p.x, p.z, 200).find(q => q.t !== 6 && !q.m && q.a > 100 && W.geo.pip(q.cp, q.cx, q.cz)); ok('37 分區載入的房子有碰撞', !!b && W.hitsSolid(b.cx, b.cz, 0.5) && W.blocked(b.cx, b.cz, 0.5), b ? W.bldKey(b) : '找不到房子'); }
  // 37-7 行政區、地名、導航
  ok('37 中壢車站在中壢區', (W.districtAt(0, 0) || {}).name === '中壢區' && W.districts.length >= 1, W.districts.map(d => d.name).join('、'));
  { const N = G.nav.find, t0 = performance.now(), a = N(A.station.cx, A.station.cz, -3162, -1301, true), b = N(A.ware.cx, A.ware.cz, 2000, -6000, true), ms = (performance.now() - t0) / 2; ok('37 導航找得到遠的路線，而且很快', a && b && a.len > 3000 && a.len < 8000 && b.len > 7000 && ms < 120, a && b ? Math.round(a.len) + ' 公尺、' + Math.round(b.len) + ' 公尺、平均 ' + ms.toFixed(0) + ' ms' : '沒有路線'); }
  // 37-8 大地圖畫得出來（土地、建築要從壓縮資料拿）
  { const c = W.bigMap(), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data, set = new Set(); for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i] >> 3 << 10 | d[i + 1] >> 3 << 5 | d[i + 2] >> 3); const t = W.mapTile(0, -1).getContext('2d').getImageData(0, 0, 256, 256).data; let bl = 0; for (let i = 0; i < t.length; i += 4) if (t[i] === 0x55 && t[i + 1] === 0x5b && t[i + 2] === 0x64) bl++; ok('37 大地圖、小地圖畫得出土地和建築', set.size > 12 && bl > 4000, '大地圖 ' + set.size + ' 種顏色、車站旁建築 ' + bl + ' 點'); }
  ok('37 公廁、水龍頭的數量跟以前一樣', G.amen.stats.toilets >= 215 && G.amen.stats.faucets >= 540, JSON.stringify(G.amen.stats));
  // 37-9 五個行政區：地標都在自己的區裡、站得住，從中壢車站開車、走路都到得了也回得來
  if (W.districts.length > 1) {
    const DN = { neili: '內壢', pingzhen: '平鎮區', bade: '八德區', taoyuan: '桃園區', longtan: '龍潭區' }, S = A.station, bad = [], far = {};
    for (const id of W.moreSpots) { const a = A[id], d = (W.placeAt(a.x, a.z) || {}).name; if (d !== DN[a.d]) bad.push(a.name + '在' + d); if (W.waterBlock(a.cx, a.cz, 0.4) || W.hitsSolid(a.cx, a.cz, 0.3)) bad.push(a.name + '的路邊站不住');
      for (const dr of [true, false]) { const go = G.nav.find(S.cx, S.cz, a.cx, a.cz, dr), bk = G.nav.find(a.cx, a.cz, S.cx, S.cz, dr); if (!go || !bk) bad.push(a.name + (dr ? '開車' : '走路') + '到不了'); else if (dr) far[DN[a.d]] = Math.max(far[DN[a.d]] || 0, go.len); } }
    ok('37 內壢、桃園、八德、龍潭、平鎮的 ' + W.moreSpots.length + ' 個地標都在自己的區裡，從中壢車站開車、走路都到得了也回得來', W.moreSpots.length >= 40 && !bad.length, bad.slice(0, 6).join('、') || Object.keys(far).map(k => k + '最遠 ' + (far[k] / 1000).toFixed(1) + ' 公里').join('、'));
    // 37-10 每一區都真的蓋得出街景：附近有房子、有路，畫面上有區名
    { /* 另外四區的檔案是背景下載的：自我測試可能比下載快，還沒到的當場抓 */ for (const f of RG.files) if (f.st !== 2) try { const x = new XMLHttpRequest(); x.open('GET', f.url, false); x.send(); (0, eval)(x.responseText); } catch (e) {} const miss = RG.files.filter(f => f.st !== 2).map(f => f.id); const r = miss.length ? ['還沒下載完：' + miss.join('、')] : []; let good = true; for (const id of ['nlStation', 'pzOffice', 'bdOffice', 'tyStation', 'ltOffice']) { fresh(); const a = A[id]; T.tp(a.cx, a.cz, a.cyaw); G.sim(1.2); const n = W.bldsNear(p.x, p.z, 150).length, t = W.tiles.has(W.key(Math.floor(p.x / 256), Math.floor(p.z / 256))), d = (W.placeAt(p.x, p.z) || {}).name; if (n < 20 || !t || d !== DN[a.d]) good = false; r.push(d + ' ' + n + ' 棟'); } ok('37 到了每一區都有街景、房子', good, r.join('、')); }
    // 37-14 內壢：計程車、公車選單都有自己一頁，走進去上方顯示「內壢」
    { fresh(); T.tp(ST.x, ST.z, ST.yaw); G.sim(3); p.money = 5000; T.tap('KeyT'); const k = UI.M.items.findIndex(i => i.label.indexOf('去內壢') >= 0), one = UI.M.items.length <= 9; if (k >= 0) T.tap('Digit' + (k + 1)); const L = UI.M ? UI.M.items.map(i => i.label) : []; UI.closeAll(); const a = A.nlStation; UI.lastBanner = ''; T.tp(a.cx, a.cz, a.cyaw); G.sim(3.5); const bn = JSON.stringify(UI.lastBanner || ''); ok('37 內壢跟其他區同一級：計程車選單自己一頁，走進去上方顯示「內壢」', k >= 0 && one && ['內壢火車站', '元智大學', '內壢家樂福', '內壢菜市場'].every(n => L.some(l => l.indexOf(n) >= 0)) && bn.indexOf('內壢') >= 0, L.length + ' 項、提示 ' + bn); }
    // 37-15 國道 1、2、3 號和台 66 線都接上了，地圖上有匝道入口
    if (G.hwmap) { const H = G.hwmap.entries, K = { 1: '國道1號', 2: '國道2號', 3: '國道3號', 66: '台66線' }, c = k => H.filter(q => q.dirs.some(d => d.rt.key === k)).length; ok('37 國道 1、2、3 號和台 66 線都有匝道入口', Object.keys(K).every(k => c(k) >= 2) && H.every(q => q.ic && q.dir), Object.keys(K).map(k => K[k] + ' ' + c(k) + ' 個').join('、')); }
    // 37-17 橋：橋下的橋墩不會擋到橋面上的車（以前長一點的橋開到一半會撞到看不見的東西），游泳的人照樣被擋
    { const bad = []; let pier = 0; for (const [n, x, z] of [['中正橋', -806, -211], ['中興橋', -764, -346], ['環北橋', -638, -1455], ['民族路五段', -5049, -648], ['廣福路', 4107, -369], ['成功路', 554, 7084], ['永安橋', 5703, -3723]]) { W.ensure(x, z); const ne = W.nearestEdge(x, z, 15); if (!ne) { bad.push(n + '找不到路'); continue; } const r = W.roads[ne.e.ri]; for (const c of W.colliders) if (c.h < 0.05 && U.dist((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, x, z) < 30) pier++;
        let st = null; for (const dir of [1, -1]) for (const o of [r.w / 4, 0]) for (let s0 = -25; s0 <= 25 && st === null; s0 += 0.5) { const s = ne.s + s0; if (s < 0 || s > ne.e.len) continue; const c = W.edgePt(ne.e, s, 0), h = { x: c.x - c.dz * o * dir, z: c.z + c.dx * o * dir }, x1 = h.x, z1 = h.z; W.collide(h, 0.95); if (U.dist(h.x, h.z, x1, z1) > 0.3) st = s0; } if (st !== null) bad.push(n + '在橋上被擋住'); }
      ok('37 車子開得過橋（橋墩只擋游泳的人）', !bad.length && pier > 10, bad.join('、') || '7 座橋、橋墩 ' + pier + ' 塊'); }
    // 37-18 菜市場：白天營業、路旁有攤子而且不佔車道，買得到東西
    { const bad = [], o = [], c0 = G.clock; G.clock = 9; for (const [id, min] of [['bdMarket', 40], ['nlMarket', 2]]) { const a = A[id]; W.ensure(a.cx, a.cz); const L = W.shops.filter(s => s.stall === 'market' && U.dist(s.x, s.z, a.cx, a.cz) < 170), on = L.filter(s => W.hitsSolid(s.x, s.z, 0.2)).length; o.push(a.name + ' ' + L.length + ' 攤'); if (L.length < min) bad.push(a.name + '只有 ' + L.length + ' 攤'); if (on > L.length * 0.1) bad.push(a.name + '有 ' + on + ' 攤站不進去'); const sp = W.shops.find(s => s.id === 'dmarket' && s.name === a.name); if (!sp || !E.isOpen('dmarket')) bad.push(a.name + '白天沒有營業'); }
      const s = W.shops.find(q => q.stall === 'market' && /水果/.test(q.name)) || W.shops.find(q => q.stall === 'market'); if (s) { fresh(); p.money = 1000; p.food = 30; G.openShop(s); if (!UI.M || !UI.M.items.length) bad.push('攤子沒有選單'); else T.tap('Digit1'); if (!(p.money < 1000 && p.food > 30)) bad.push('跟攤子買不到東西'); UI.closeAll(); } G.clock = c0; ok('37 菜市場白天營業，路旁有攤子', !bad.length, bad.join('、') || o.join('、')); }
    // 37-11 龍潭大池：湖面是水、湖心的島是陸地，有橋走得過去
    { const a = A.ltPond, mid = W.wetAt(-1612, 10196) && W.waterBlock(-1612, 10196, 0.4), isl = !W.wetAt(-1535, 10068), u = W.waterUnitAt(-1612, 10196), w = G.nav.find(a.cx, a.cz, -1535, 10068, false); let wet = 0, deck = 0; if (w) for (let i = 2; i < w.pts.length - 2; i += 2) { const ax = w.pts[i - 2], az = w.pts[i - 1], L = Math.hypot(w.pts[i] - ax, w.pts[i + 1] - az), m = Math.max(1, Math.ceil(L)); for (let s = 0; s < m; s++) { const x = ax + (w.pts[i] - ax) * s / m, z = az + (w.pts[i + 1] - az) * s / m; if (W.wetAt(x, z)) { if (W.waterBlock(x, z, 0.3)) wet++; else deck++; } } }
      ok('37 龍潭大池：湖面是水、湖心的島是陸地，走橋過得去', mid && isl && u && u.kind === 'pond' && !!u.seam && w && deck > 20 && wet === 0, (w ? '走過去 ' + Math.round(w.len) + ' 公尺，其中橋 ' + deck + ' 公尺' : '沒有路') + (wet ? '，' + wet + ' 公尺會掉進水裡' : '')); }
    // 37-12 計程車、公車可以去別區（分頁的選單）
    { fresh(); p.money = 5000; T.tp(ST.x, ST.z, ST.yaw); G.sim(0.1); const pick = lb => { const k = UI.M ? UI.M.items.findIndex(i => i.label.indexOf(lb) >= 0) : -1; if (k < 0 || k > 8) return false; T.tap('Digit' + (k + 1)); return true; };
      T.tap('KeyT'); const n0 = UI.M ? UI.M.items.length : 0, a1 = pick('去桃園區'), a2 = pick('桃園車站'); G.sim(0.3); const d1 = (W.districtAt(p.x, p.z) || {}).name, m1 = p.money; UI.closeAll();
      const bs = W.busStops.find(b => Math.hypot(b.x - p.x, b.z - p.z) < 1500); T.tp(bs.x, bs.z); G.sim(0.1); T.tap('KeyE'); const b1 = pick('去龍潭區'), b2 = pick('龍潭大池'); G.sim(3.4); const d2 = (W.districtAt(p.x, p.z) || {}).name; UI.closeAll();
      ok('37 叫計程車到桃園車站、搭公車到龍潭大池', a1 && a2 && d1 === '桃園區' && m1 < 5000 && b1 && b2 && d2 === '龍潭區' && n0 <= 9, '計程車 $' + (5000 - m1) + ' 到' + d1 + '、公車到' + d2); }
    // 37-16 地標造型：站房、名牌石、龍潭大池的吊橋、景福宮正門朝廟埕，郊外空地是草地
    if (W.landmarks) { const LM = W.landmarks, bad = []; for (const id of ['tyStation', 'nlStation', 'tyTemple', 'ltPond', 'bdPond', 'ltDam', 'tyTiger']) W.ensure(A[id].cx, A[id].cz);
      for (const [id, n] of [['tyStation', '桃園車站'], ['nlStation', '內壢車站']]) { W.ensure(A[id].cx, A[id].cz); const b = W.bldsNear(A[id].x, A[id].z, 120).find(q => LM.isStation(q)); if (!b || LM.stationName(b) !== n || !W.signDebug().keys.some(k => k.endsWith(n))) bad.push(n + '沒有站房'); }
      for (const id of ['ltPond', 'bdPond', 'ltDam', 'tyTiger']) { const s = LM.stones[id]; if (!s || W.onRoad(s.x, s.z) || W.nearBld(s.x, s.z, 1.5)) bad.push(A[id].name + '的名牌石' + (s ? '擋到路或房子' : '沒放')); }
      const sus = LM.bridges.find(b => b.k === 'sus'); if (!sus || sus.L < 100 || !LM.bridges.some(b => b.k === 'moon')) bad.push('龍潭大池少了橋');
      W.ensure(A.tyTemple.cx, A.tyTemple.cz); const tb = W.bldsNear(A.tyTemple.x, A.tyTemple.z, 60).find(q => q.tf && W.name(q.n) === '景福宮'); let yd = 0; if (tb) for (; yd < 40 && !W.onRoad(tb.tf.x + tb.tf.nx * (yd + 1), tb.tf.z + tb.tf.nz * (yd + 1)) && !W.nearBld(tb.tf.x + tb.tf.nx * (yd + 1.5), tb.tf.z + tb.tf.nz * (yd + 1.5), 0.1); yd++); if (yd < 12) bad.push('景福宮正門前只有 ' + yd + ' 公尺');
      ok('37 桃園、內壢車站有站房和站名，公園有名牌石，龍潭大池有吊橋，景福宮正門朝廟埕', !bad.length, bad.join('、') || '廟埕深 ' + yd + ' 公尺、吊橋 ' + Math.round(sus.L) + ' 公尺、郊外草地 ' + (W.decoStat.lot_wild || 0) + ' 格'); }
    // 37-13 火車停桃園站；倒下送最近的醫院
    { const ty = G.train && G.train.stations.find(s => s.id === 'taoyuan'); ok('37 火車開到桃園車站，班次夠多', !!ty && ty.tracks.length === 2 && G.train.trains.length >= 4, ty ? ty.name + '站 ' + ty.tracks.length + ' 個方向、全線 ' + G.train.trains.length + ' 列車' : '沒有桃園站');
      const h = id => W.nearestSpot(['hospital', 'pzHosp', 'tyHosp', 'ltHosp'], A[id].cx, A[id].cz); ok('37 倒下時送到最近的醫院', h('station') !== 'tyHosp' && h('tyStation') === 'tyHosp' && h('ltPond') === 'ltHosp', ['station', 'tyStation', 'bdOffice', 'ltPond'].map(k => A[k].name + '→' + A[h(k)].name).join('、')); }
  }
  T.tp(ST.x, ST.z, ST.yaw); fresh();
} });
