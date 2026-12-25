'use strict';
/* 一鍵自我檢查：在瀏覽器主控台輸入 SelfTest() ，會快轉跑過主要玩法並回報每一項是否通過。
   地點都用真實中壢的地標（W.anchors）。會用第 9 格存檔測試，不會動到玩家的 1～3 格。 */
window.SelfTest = function (opt) { // SelfTest({ only: [33, 34] })：只跑 js/tests/ 裡登記的那幾段（不跑 0～32 段）；SelfTest({ from: 33 })：33 段以後
  TestKit();
  const p = G.player, E = G.ent, W = G.world, MS = G.missions, A = W.anchors, out = [];
  const ok = (name, cond, info) => out.push((cond ? '✔ ' : '✘ ') + name + (info !== undefined ? '  [' + info + ']' : ''));
  const fresh = () => { UI.closeAll(); if (MS.active) MS.fail('reset', true); if (p.dead) G.sim(5); if (p.veh) G.exitVehicle(true); T.reset(); G.setWeapon('fist'); G.god = false; G.waypoint = null; if (G.inc) G.inc.clear(); };
  const civ = react => G.npcs.find(n => n.type === 'civ' && n.state === 'walk' && n.persona && !n.temp && !n.group && !n.leader && !n.indoor && !G.npcs.some(m => m !== n && Math.hypot(m.x - n.x, m.z - n.z) < 3) && (!react || n.persona.react === react));
  const clearAround = (x, z, r, keep) => { for (const q of G.npcs.slice()) if (q !== keep && !q.mission && !q.keep && U.dist(q.x, q.z, x, z) < r) E.removeNPC(q); for (const v of G.vehicles.slice()) if (v.ai && !v.mission && U.dist(v.x, v.z, x, z) < r) E.removeVeh(v); };
  const ST = W.spot('station'), SG = A.sogo;
  const slot0 = G.slot, ia0 = G.infAmmo; G.infAmmo = false; if (G.copHeavy) G.copHeavy.on = false; if (G.undead) G.undead.on = false; /* 晚上的殭屍只在第 36 段測 */ /* 五星時警方的戰車、直升機只在第 32 段測 */ /* 其他項目測的是原本要買子彈的規則；子彈無限另外測 */ G.slot = 9; if (G.inc) { G.inc.off = true; G.inc.clear(); } // 測試時不要隨機發生路上的突發事件
  try {
  const only = opt && (opt.only || (opt.from ? G.tests.filter(q => q.n >= opt.from).map(q => q.n) : null));
  MS.done = {}; p.money = 5000; p.bank = 0; p.weapons = { fist: true }; p.ammo = { pistol: 0, smg: 0, shotgun: 0 }; G.raining = false; G.rain = 0; G.wT = 9999; p.runMul = 1;

  if (!only) {
  // 0. 真實中壢地圖
  const need = ['station', 'police', 'hospital', 'sogo', 'market', 'temple', 'cycu', 'ncu', 'park', 'river'];
  ok('地標都找到了（車站、分局、醫院、SOGO、夜市、仁海宮、中原、中央…）', need.every(k => A[k]), need.filter(k => !A[k]).join(',') || need.map(k => A[k].name).slice(0, 5).join('、'));
  fresh(); T.tp(ST.x, ST.z, ST.yaw); ok('車站前的地名', W.areaName(p.x, p.z) === '中壢車站', W.areaName(p.x, p.z));
  T.tp(A.ncu.cx, A.ncu.cz); const nearB = W.bldsNear(p.x, p.z, 300).filter(b => Math.abs(b.cx - p.x) < 300 && Math.abs(b.cz - p.z) < 300).length;
  ok('走到 3 公里外（中央大學）區塊會自動產生', W.tileCount() >= 9 && nearB > 20, W.tileCount() + ' 區塊、附近 ' + nearB + ' 棟建築');
  ok('路名查得到', /路|街|大學/.test(W.areaName(p.x, p.z)), W.areaName(p.x, p.z));
  { // OpenStreetMap 沒畫到的街區有補上房子，而且沒有蓋在車道上
    const gen = [], gs = new Set(); MAPRG.scan(C => { for (const b of C.blds) if (b.g && !gs.has(b.i)) { gs.add(b.i); gen.push({ i: b.i, cx: b.cx, cz: b.cz, p: b.p }); } }); gen.sort((x, y) => x.i - y.i); let bad = 0; /* 建築是分區載入的：一塊一塊看過整張地圖 */ for (let i = 0; i < gen.length; i += 7) { const b = gen[i]; if (W.onRoad(b.cx, b.cz) || W.onRoad((b.p[0] + b.cx) / 2, (b.p[1] + b.cz) / 2)) bad++; }
    ok('空街區補上建築、沒有壓到車道', gen.length > 30000 && bad === 0, gen.length + ' 棟，抽查 ' + Math.ceil(gen.length / 7) + ' 棟、壓到路 ' + bad);
  }

  // 1. 移動
  fresh(); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 25); const fx = Math.sin(ST.yaw), fz = Math.cos(ST.yaw);
  T.hold('KeyW', 0.1); const sp1 = p.speed; T.hold('KeyW', 0.5); /* 起步有加速：0.1 秒還沒到全速，0.6 秒後穩定 */ let a = { x: p.x, z: p.z }; T.hold('KeyW', 1); ok('走路 4.3 m/s', Math.abs(U.dist(a.x, a.z, p.x, p.z) - 4.3) < 0.25, U.dist(a.x, a.z, p.x, p.z).toFixed(2));
  { a = { x: p.x, z: p.z }; G.sim(0.1); const sp2 = p.speed; G.sim(0.5); const slide = U.dist(a.x, a.z, p.x, p.z); ok('起步、停下有加減速（不是一按全速、一放就定住）', sp1 > 0.4 && sp1 < 2.5 && sp2 > 0.3 && sp2 < 3.5 && p.speed < 0.01 && slide > 0.2 && slide < 1.2, '起步 0.1 秒 ' + sp1.toFixed(2) + ' m/s、放開 0.1 秒 ' + sp2.toFixed(2) + ' m/s、滑行 ' + slide.toFixed(2) + ' m'); }
  T.tp(ST.x, ST.z, ST.yaw); T.hold(['KeyW', 'ShiftLeft'], 0.6); a = { x: p.x, z: p.z }; T.hold(['KeyW', 'ShiftLeft'], 1); ok('奔跑 7.6 m/s', Math.abs(U.dist(a.x, a.z, p.x, p.z) - 7.6) < 0.35, U.dist(a.x, a.z, p.x, p.z).toFixed(2));
  { // 往一棟真實建築的牆跑過去
    let b = null, bd = 1e9; for (const q of W.bldsNear(ST.x, ST.z, 400)) { if (q.t === 6 || q.m || q.a < 150) continue; const d = U.dist(q.cx, q.cz, ST.x, ST.z); if (d < bd) { bd = d; b = q; } }
    const c = b.cp; let best = null;
    for (let i = 0; i < c.length; i += 2) { const j = (i + 2) % c.length, ex = c[j] - c[i], ez = c[j + 1] - c[i + 1], L = Math.hypot(ex, ez); if (L < 6) continue; let nx = ez / L, nz = -ex / L; const mx = (c[i] + c[j]) / 2, mz = (c[i + 1] + c[j + 1]) / 2; if (W.geo.pip(c, mx + nx * 0.5, mz + nz * 0.5)) { nx = -nx; nz = -nz; } if (!W.hitsSolid(mx + nx * 3, mz + nz * 3, 0.5)) { best = { mx, mz, nx, nz }; break; } }
    if (best) { T.tp(best.mx + best.nx * 3, best.mz + best.nz * 3, Math.atan2(-best.nx, -best.nz)); clearAround(p.x, p.z, 8); T.hold(['KeyW', 'ShiftLeft'], 2); let dmin = 1e9; for (let i = 0; i < c.length; i += 2) { const j = (i + 2) % c.length; dmin = Math.min(dmin, Math.sqrt(W.geo.near(p.x, p.z, c[i], c[i + 1], c[j], c[j + 1])[3])); }
      ok('真實建築的牆會擋住人', !W.geo.pip(c, p.x, p.z) && dmin < 0.7 && U.dist(p.x, p.z, best.mx, best.mz) < 3, '離牆 ' + dmin.toFixed(2) + ' m'); }
    else ok('真實建築的牆會擋住人', false, '找不到測試用的牆');
  }
  T.tp(ST.x, ST.z); T.tap('Space'); let my = 0; for (let i = 0; i < 50; i++) { G.sim(1 / 60); my = Math.max(my, p.y); } ok('跳躍', my > 0.8 && p.y < 0.3, my.toFixed(2));

  // 2. NPC 交談
  fresh(); T.tp(ST.x, ST.z); G.sim(2); let n = civ('flee'); n.pause = 60; T.tp(n.x + 1.2, n.z); G.sim(0.1);
  T.tap('KeyE'); for (let k = 0; k < 5 && !UI.D; k++) { fresh(); T.tp(ST.x, ST.z); G.sim(2); n = civ('flee') || n; n.pause = 60; T.tp(n.x + 1.2, n.z); G.sim(0.1); T.tap('KeyE'); } /* 剛好旁邊有別的互動（店、站牌）就換一個路人，不然整套測試會在這裡中斷 */
  ok('E 開啟對話', G.busy && n.state === 'talk', UI.el.dname.textContent);
  const pickC = txt => 'Digit' + (UI.D.o.choices.findIndex(c => c.text.indexOf(txt) === 0) + 1);
  const toEnd = () => { while (UI.D && UI.D.i < UI.D.o.lines.length - 1) T.tap('KeyE'); };
  const hasLines = UI.D && UI.D.o.lines.length >= 1; toEnd(); T.tap(pickC('離開')); ok('選「離開」結束對話', hasLines && !G.busy);
  G.sim(0.1); T.tap('KeyE'); for (let k = 0; k < 6 && !(UI.D && UI.D.o.choices); k++) { fresh(); if (k) { T.tp(ST.x, ST.z); G.sim(2); n = civ('flee') || n; } n.pause = 60; T.tp(n.x + 1.2, n.z); G.sim(0.1); T.tap('KeyE'); } /* 路人剛好走開、旁邊有別的互動：再試一次，不要整套中斷 */ toEnd(); T.tap(pickC('嗆聲')); T.tap('Digit1'); T.tap('KeyE'); G.sim(0.1); ok('嗆聲後路人逃跑或翻臉', n.state === 'flee' || n.state === 'fight', n.state);

  // 3. 打人與目擊者
  fresh(); n = civ('flee'); n.pause = 60; T.tp(n.x, n.z + 1.2, Math.PI); for (const q of G.npcs.slice()) if (q.type === 'cop' && U.dist(q.x, q.z, n.x, n.z) < 70) E.removeNPC(q); // 附近不要有員警（員警親眼看到會直接通緝，另外測）
  G.cam.yaw = Math.atan2(n.x - p.x, n.z - p.z); let h = n.hp; T.click(); G.sim(0.3); /* 拳頭伸到最長才打中（約 0.15 秒後） */
  ok('拳頭命中', n.hp < h, Math.round(h - n.hp)); ok('打人當下還沒有通緝（要等人報警）', p.wanted === 0 && !!n.report);
  let tc = 0; for (; tc < 40 && p.wanted === 0; tc += 0.5) G.sim(0.5);
  ok('目擊者打完 110 → 被通緝', p.wanted === 1, tc + ' 秒'); ok('警察不會馬上到', !E.dispatched && E.polT > 10, '約 ' + Math.round(E.polT) + ' 秒後出發');
  const Q = W.spot('home'); // 安靜的住宅區巷口
  fresh(); E.clearWanted(); T.tp(Q.x, Q.z, 0); n = civ('flee'); clearAround(Q.x, Q.z, 70, n); n.state = 'idle'; n.x = Q.x; n.z = Q.z + 1.4; G.cam.yaw = 0; p.yaw = 0; p.atkCd = 0; T.click(); G.sim(0.2);
  const had = !!n.report; n.state = 'hands'; n.handT = 3; G.sim(20);
  ok('報警前被阻止 → 不會被通緝', had && !n.report && p.wanted === 0);
  fresh(); T.tp(Q.x, Q.z, 0); n = civ('flee'); clearAround(Q.x, Q.z, 70, n); n.state = 'idle'; n.x = Q.x; n.z = Q.z + 1.4; n.hp = 5; G.cam.yaw = 0; p.yaw = 0; p.atkCd = 0; const m0 = p.money; T.click(); G.sim(0.4);
  ok('沒有目擊者 → 不被通緝', n.hp <= 0 && p.wanted === 0);
  for (const q of G.pickups.slice()) if (q.kind === 'money' && q.ttl !== undefined && Math.hypot(q.x - n.x, q.z - n.z) < 3) { T.tp(q.x, q.z); G.sim(0.2); }
  ok('屍體掉錢可撿', p.money > m0, p.money - m0);

  // 4. 武器（補給放在夜市、仁海宮旁邊）
  fresh(); const pkOf = id => G.pickups.find(q => q.kind === 'weapon' && q.id === id && q.hidden <= 0);
  let pk = pkOf('bat'); T.tp(pk.x, pk.z); G.sim(0.3); ok('在觀光夜市旁撿到球棒', !!p.weapons.bat && p.cur === 'bat');
  pk = pkOf('pistol'); T.tp(pk.x, pk.z); G.sim(0.3); ok('在仁海宮旁撿到手槍', !!p.weapons.pistol && p.ammo.pistol === 24);
  const shootSetup = () => { G.setWeapon('pistol'); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 30); n = mkTarget(); G.sim(0.3); };
  const mkTarget = () => { const q = E.spawnNPC({ type: 'civ', state: 'idle', name: '測試路人', x: p.x + Math.sin(ST.yaw) * 10, z: p.z + Math.cos(ST.yaw) * 10, temp: true }); q.y = W.groundY(q.x, q.z); return q; };
  shootSetup(); T.aimAt(n, 1.0); G.sim(0.05); T.aimAt(n, 1.0); h = n.hp; p.atkCd = 0; T.click();
  ok('手槍命中身體 34', Math.round(h - n.hp) === 34, Math.round(h - n.hp)); ok('子彈減少', p.ammo.pistol === 23); E.removeNPC(n);
  fresh(); shootSetup(); T.aimAt(n, 1.55); G.sim(0.05); T.aimAt(n, 1.55); h = n.hp; p.atkCd = 0; T.click();
  ok('爆頭 2.5 倍', Math.round(h - n.hp) === 85, Math.round(h - n.hp)); E.removeNPC(n);

  // 5. 車輛：找一段又長又直的真實大馬路
  fresh(); let road = null;
  for (const e of W.edges) { if (e.c > 4 || e.len < 260 || e.o) continue; const a0 = W.edgePt(e, 0, 0), a1 = W.edgePt(e, e.len, 0); if (U.dist(a0.x, a0.z, a1.x, a1.z) > e.len * 0.985 && U.dist(a0.x, a0.z, ST.x, ST.z) < 2500) { road = e; break; } }
  const r0 = W.edgePt(road, 20, 0), ryaw = Math.atan2(r0.dx, r0.dz); W.ensure(r0.x, r0.z); clearAround(r0.x, r0.z, 320);
  const car = E.spawnVehicle('sedan', r0.x, r0.z, ryaw, { fuel: 1 }); T.tp(r0.x + Math.cos(ryaw) * 2.4, r0.z - Math.sin(ryaw) * 2.4); T.tap('KeyF'); ok('F 上車', p.veh === car, W.name(W.roads[road.ri].n));
  T.hold('KeyW', 4); ok('加速', car.speed > 20, Math.round(car.speed * 3.6) + ' km/h'); const y0 = car.yaw; T.hold(['KeyW', 'KeyD'], 0.5); ok('右轉', U.angDiff(y0, car.yaw) < -0.2 || car.yaw < y0 - 0.2, (car.yaw - y0).toFixed(2));
  T.hold('Space', 3); ok('手煞車停住', Math.abs(car.speed) < 0.1); car.fuel = 0.0002; T.hold('KeyW', 2); ok('沒油不能開', car.fuel === 0 && car.speed < 1);
  const gs = W.shops.find(q => q.id === 'gas'); T.place(car, gs.x, gs.z, 0); W.ensure(gs.x, gs.z); T.tap('KeyE'); T.tap('Digit1'); T.tap('KeyQ'); ok('加油站（' + gs.name + '）加滿', car.fuel === 1);
  T.tap('KeyF'); ok('F 下車', !p.veh && !W.blocked(p.x, p.z, 0.38)); E.removeVeh(car);
  fresh(); T.tp(ST.x, ST.z); G.sim(2); const av = G.vehicles.find(v => v.ai && !v.ai.police && v.type !== 'scooter' && v.driver !== false); T.tp(av.x + Math.cos(av.yaw) * 2.2, av.z - Math.sin(av.yaw) * 2.2); const near8 = () => G.npcs.filter(n => n.hp > 0 && U.dist(n.x, n.z, av.x, av.z) < 8).length, nn = near8(); T.tap('KeyF');
  ok('搶車：駕駛被拉下車', p.veh === av && near8() >= nn + 1, '旁邊的人 ' + nn + ' → ' + near8()); G.exitVehicle(true);

  // 6. 導航：沿真實道路
  fresh(); T.tp(ST.x, ST.z, ST.yaw); G.waypoint = { x: SG.cx, z: SG.cz, name: 'SOGO' }; G.sim(0.3);
  const rt = G.nav.route, straight = U.dist(p.x, p.z, SG.cx, SG.cz);
  ok('導航算出沿道路的路線', !!rt && rt.len < straight * 2.2 && rt.len > straight, rt ? Math.round(rt.len) + ' m（直線 ' + Math.round(straight) + ' m）' : '無');
  G.sim(0.1); ok('上方顯示轉彎提示、地上有方向箭頭', /公尺|公里/.test(UI.el.gps.textContent) && G.nav.arrow.visible, UI.el.gps.textContent.replace(/\s+/g, ' ').slice(0, 40));
  { // 真的照著路線把車開過去（鍵盤式自動駕駛），證明路線開得過去
    const car2 = E.spawnVehicle('sedan', p.x, p.z, ST.yaw, { fuel: 1 }); T.tp(p.x + 3, p.z); clearAround(p.x, p.z, 400); T.place(car2, ST.x, ST.z, ST.yaw); G.player.x = car2.x + 2.4; G.player.z = car2.z; T.tap('KeyF');
    const NT = E.N_TRAFFIC, NC = E.N_CIV; E.N_TRAFFIC = 0; E.N_CIV = 0; clearAround(p.x, p.z, 2000); G.god = true;
    G.sim(0.2); const pts = G.nav.route.pts, wps = []; let acc = 0; for (let i = 2; i < pts.length; i += 2) { acc += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); if (acc > 9 || i === pts.length - 2) { wps.push([pts[i], pts[i + 1], i === pts.length - 2 ? 8 : 5]); acc = 0; } }
    const dr = T.drive(car2, wps, 260); ok('照導航路線開車到 SOGO', dr.reached && U.dist(car2.x, car2.z, SG.cx, SG.cz) < 25, dr.sec + ' 秒、剩 ' + Math.round(U.dist(car2.x, car2.z, SG.cx, SG.cz)) + ' m');
    G.sim(0.3); ok('到了之後導航點自動清除', !G.waypoint);
    G.exitVehicle(true); E.removeVeh(car2); E.N_TRAFFIC = NT; E.N_CIV = NC; T.tp(ST.x, ST.z); E.repopulate();
  }

  // 7. 警察
  let t = 0; for (let k = 0; k < 3 && !p.dead; k++) { fresh(); T.tp(ST.x, ST.z, Math.PI); G.crime(1, p.x, p.z, { alarm: true }); for (t = 0; t < 320 && !p.dead && p.wanted; t += 0.25) G.sim(0.25); } /* 警察 45～90 秒才出發、一次只來一批（2026-12-20）：偶爾會找不到人，最多試三次 */
  ok('一顆星站著不動 → 被逮捕', p.deadKind === 'busted' && p.dead, t + 's'); G.sim(5); ok('在中壢分局重生、槍被沒收', W.areaName(p.x, p.z) === '中壢分局' && !p.weapons.pistol && p.wanted === 0, W.areaName(p.x, p.z));
  fresh(); T.tp(ST.x, ST.z, Math.PI); p.heat = 12; G.crime(1, p.x, p.z, { alarm: true }); for (t = 0; t < 320 && !p.dead; t += 0.25) G.sim(0.25);
  ok('三顆星站著不動 → 被擊斃', p.deadKind === 'wasted' && p.dead, t + 's'); G.sim(5); ok('在' + A.hospital.label + '重生', W.areaName(p.x, p.z) === A.hospital.label && p.hp === 100, W.areaName(p.x, p.z));
  fresh(); T.tp(ST.x, ST.z); p.heat = 4; G.crime(1, p.x, p.z, { alarm: true }); E.polT = 999; E.dispatched = true; G.god = true;
  T.tp(Q.x, Q.z); for (t = 0; t < 40 && p.wanted > 0; t++) G.sim(1);
  ok('逃離搜索圈且沒被看到 → 甩掉通緝', p.wanted === 0, t + 's'); E.polT = 0;
  fresh(); T.tp(Q.x, Q.z); p.heat = 4; G.crime(1, p.x, p.z, { alarm: true }); E.polT = 999; E.dispatched = true; G.sim(20);
  ok('待在案發現場 20 秒還沒解除通緝', p.wanted === 2, '搜索計時 ' + p.evadeT.toFixed(0) + '/' + E.evadeNeed()); E.polT = 0;

  // 8. 任務（目的地都在真實地點）
  const giver = id => MS.givers.find(g => g.id === id);
  const runTo = (v, k) => { for (let i = 0; i < (k || 14) && MS.active && MS.target; i++) { const tg = MS.target; T.place(v, tg.x, tg.z, 0); G.sim(0.3); } };
  fresh(); p.money = 0; let g = giver('chen'); T.startM(g.x, g.z); let c = MS.ctx; let v = c.veh; T.tp(v.x + Math.cos(v.yaw) * 2.4, v.z - Math.sin(v.yaw) * 2.4); T.tap('KeyF'); G.sim(0.1);
  const inOld = q => window.KITP && KITP.at(q.x, q.z) && U.dist(q.x, q.z, W.startAt[0], W.startAt[1]) < 110;
  ok('運將老陳在三坑老街的街口', inOld(g), Math.round(U.dist(g.x, g.z, W.startAt[0], W.startAt[1])) + ' m');
  runTo(v); ok('任務：排班運將（石門大草坪→客家文化館→派出所→國小→生態公園→老街）', MS.done.m3 === 1 && p.money === 1650, '$' + p.money); G.exitVehicle(true);
  fresh(); g = giver('zhu'); T.startM(g.x, g.z); c = MS.ctx; v = c.veh; T.tp(v.x + 1.4, v.z); T.tap('KeyF'); G.sim(0.1);
  ok('阿珠姨在三坑老街上', inOld(g), Math.round(U.dist(g.x, g.z, W.startAt[0], W.startAt[1])) + ' m');
  const arrowOn = G.nav.arrow.visible && !!G.nav.route; runTo(v); ok('任務：雞排快遞（接任務後有導航箭頭）', MS.done.m1 === 1 && arrowOn); G.exitVehicle(true);
  fresh(); p.weapons.bat = true; G.setWeapon('bat'); g = giver('bao'); T.startM(g.x, g.z); c = MS.ctx; T.tp(MS.target.x, MS.target.z, 0); G.sim(0.3); G.god = true; T.brawl(c.targets, 120); G.sim(0.3);
  ok('任務：討債（中正公園，球棒打贏三人）', c.targets.every(q => q.hp <= 0), 'HP ' + Math.round(p.hp));
  if (c.pk) { T.tp(c.pk.x, c.pk.z); G.sim(0.3); T.tp(g.x, g.z); G.sim(0.3); } ok('任務：討債完成', MS.done.m2 === 1);
  const noCops = () => { E.clearPolice(); for (const q of G.npcs.slice()) if (q.type === 'cop' && U.dist(q.x, q.z, p.x, p.z) < 100) E.removeNPC(q); p.seen = false; E.polT = 999; };
  fresh(); p.money = 3000; G.god = true; g = giver('yi'); T.startM(g.x, g.z); c = MS.ctx; v = c.veh; T.tp(MS.target.x, MS.target.z); T.tp(v.x + Math.cos(v.yaw) * 2.4, v.z - Math.sin(v.yaw) * 2.4); T.tap('KeyF'); G.sim(0.1); ok('在 SOGO 旁偷跑車觸發警報', p.veh === v && p.wanted === 2, p.wanted + ' 星');
  const ga = W.shops.find(q => q.id === 'garage'); T.place(v, ga.x, ga.z, 0); W.ensure(ga.x, ga.z); noCops(); G.sim(0.2); T.tap('KeyE'); T.tap('Digit2'); T.tap('KeyQ'); G.sim(0.3); runTo(v, 3);
  ok('任務：借車一用（阿義修車廠烤漆甩警察）', MS.done.m4 === 1, p.wanted + ' 星'); G.exitVehicle(true); E.polT = 0;
  fresh(); G.god = true; g = giver('ma'); T.startM(g.x, g.z); v = E.spawnVehicle('scooter', g.x + 3, g.z, 0, { fuel: 1 }); T.tp(v.x - 1.3, v.z); T.tap('KeyF'); G.sim(0.1);
  const cps = []; for (let i = 0; i < 12 && MS.active && MS.target; i++) { cps.push(W.areaName(MS.target.x, MS.target.z)); T.place(v, MS.target.x, MS.target.z, 0); G.sim(0.2); }
  ok('任務：深夜飆仔（檢查點在真實大馬路路口）', MS.done.m5 === 1, cps.slice(0, 4).join('→') + '…'); G.exitVehicle(true); E.removeVeh(v);
  fresh(); g = giver('bao'); T.startM(g.x, g.z); ok('最終任務解鎖並發槍', !!(MS.active && MS.active.id === 'm6' && p.weapons.pistol && p.ammo.pistol >= 72));
  c = MS.ctx;
  if (c) {
    T.tp(MS.target.x, MS.target.z, Math.PI); G.sim(0.3); ok('鐵皮倉庫區八名敵人開始攻擊', c.targets.length === 8 && c.targets.every(q => q.state === 'fight'));
    G.god = true; for (const q of c.targets) E.hurtNPC(q, 999, 'player', 'gun'); G.sim(0.3); T.tp(g.x, g.z); G.sim(0.3);
  }
  ok('任務：鐵皮屋風雲', MS.done.m6 === 1);

  // 9. 商店
  fresh(); G.clock = 18; p.money = 40000; const shop = id => W.shops.find(q => q.id === id), open = id => { const q = shop(id); UI.closeAll(); T.tp(q.x, q.z); W.ensure(q.x, q.z); G.sim(0.1); T.tap('KeyE'); return !!UI.M; };
  p.hp = 30; p.food = 30; ok('中壢觀光夜市小吃', open('food')); T.tap('Digit1'); ok('吃雞排回血又變飽', p.hp === 70 && Math.abs(p.food - 65) < 0.5, 'HP ' + p.hp + ' 飽足 ' + p.food);
  open('hardware'); T.tap('Digit2'); ok('五金行（' + shop('hardware').name + '）買西瓜刀', !!p.weapons.knife);
  open('black'); T.tap('Digit2'); T.tap('Digit7'); ok('黑市買衝鋒槍與防彈衣', !!p.weapons.smg && p.armor === 100);
  open('hospital'); T.tap('Digit1'); ok(A.hospital.name + '急診回滿血', p.hp === 100);
  open('cvs'); const ix = lb => 'Digit' + (UI.M.items.findIndex(i => i.label.indexOf(lb) === 0) + 1); const cash = p.money; T.tap(ix('ATM：把現金')); ok('ATM 存款', p.money === 0 && p.bank === cash); T.tap(ix('ATM：提領')); ok('ATM 提款', p.money === 1000);
  open('cloth'); const sh = p.look.shirt; T.tap('Digit1'); ok('換衣服', p.look.shirt !== sh);
  open('claw'); T.tap('Digit1'); while (!(UI.T.x >= 0.47 && UI.T.x <= 0.55)) { G.tick(1 / 60); Input.endFrame(); } const mm = p.money; T.tap('KeyE'); ok('夾娃娃機', p.money === mm + 250);
  UI.closeAll(); p.money = 2000; T.tp(A.hospital.cx, A.hospital.cz); T.tap('KeyT'); const tl = UI.M && UI.M.items[0] ? UI.M.items[0].label : ''; const m1 = p.money; T.tap('Digit1'); G.sim(0.2);
  ok('叫計程車到車站（跳表計費）', W.areaName(p.x, p.z) === '中壢車站' && m1 - p.money >= 85, tl + '　$' + (m1 - p.money));

  // 10. 世界
  fresh(); G.god = true; T.tp(ST.x, ST.z); let off = 0, tot = 0; for (let k = 0; k < 60; k++) { G.sim(1); for (const q of G.vehicles) if (q.ai && !q.ai.police) { tot++; if (!W.onRoad(q.x, q.z)) off++; } }
  ok('車流 60 秒都在真實道路上', off / Math.max(1, tot) < 0.01 && G.vehicles.filter(q => q.ai).length >= 20, G.vehicles.filter(q => q.ai).length + ' 台，離開路面 ' + off + '/' + tot + ' 次');
  ok('路人數量維持', G.npcs.filter(q => q.type === 'civ').length >= 50, G.npcs.filter(q => q.type === 'civ').length);
  G.clock = 12; G.sim(0.1); const dDay = G.dayF; G.clock = 0; G.sim(0.1); ok('日夜變化', dDay === 1 && G.dayF === 0 && W.facMats[0].emissiveIntensity > 0.8);
  G.raining = true; G.sim(7); ok('下雨', G.rain === 1); G.raining = false; G.sim(7);
  const d0 = G.day; G.clock = 23.95; G.sim(4); ok('過午夜換日', G.day === d0 + 1 && G.clock < 1, G.life.dateStr());

  // 11. 日常生活
  fresh(); G.god = false; p.money = 5000; p.food = 50; G.sim(30); ok('肚子會餓', p.food < 48 && p.food > 44, p.food.toFixed(1));
  G.clock = 22; p.energy = 30; p.items.paper = 1; T.tp(Q.x, Q.z); const dd = G.day; T.tap('KeyZ'); G.sim(8); /* 路邊睡：慢慢躺下 2.4 秒＋睡 2.8 秒＋慢慢起來 2.4 秒 */
  ok('鋪報紙在路邊睡到隔天', p.energy > 60 && p.items.paper === 0 && G.day === dd + 1 && G.clock >= 5.9 && G.clock < 8, G.life.dateStr() + ' ' + G.life.hhmm() + ' 精神 ' + Math.round(p.energy));
  G.clock = 22; p.energy = 30; p.clean = 60; p.items.paper = 0; T.tp(Q.x, Q.z); const df = G.day; T.tap('KeyZ'); G.sim(8);
  ok('沒有報紙也能直接睡地板（會變髒）', p.energy > 60 && G.day === df + 1 && p.clean < 45, G.life.hhmm() + ' 精神 ' + Math.round(p.energy) + ' 清潔 ' + Math.round(p.clean));
  { const tl = G.amen.nearest('toilet', ST.x, ST.z), ts = W.shops.find(q => q.amen === tl.it); p.clean = 20; UI.closeAll(); T.tp(ts.x, ts.z); G.sim(0.1); T.tap('KeyE'); const tm = !!UI.M && /公廁/.test(UI.M.o.title); T.tap('Digit3'); G.sim(3.2);
    ok('公園廁所可以沖洗身體', tm && p.clean > 88 && G.amen.stats.toilets > 150, ts.name + ' 清潔 ' + Math.round(p.clean) + '，全區 ' + G.amen.stats.toilets + ' 間公廁');
    const fs = W.shops.filter(q => q.id === 'faucet' && /路邊/.test(q.name)).sort((a, b) => U.dist(a.x, a.z, ST.x, ST.z) - U.dist(b.x, b.z, ST.x, ST.z))[0]; p.clean = 30; UI.closeAll(); T.tp(fs.x, fs.z); G.sim(0.1); T.tap('KeyE'); const fm = !!UI.M && /水龍頭/.test(UI.M.o.title); T.tap('Digit1'); G.sim(3.2);
    ok('路邊水龍頭可以沖洗', fm && p.clean > 60 && p.clean <= 80 && G.amen.stats.faucets > 300, Math.round(p.clean) + '，全區 ' + G.amen.stats.faucets + ' 支水龍頭'); }
  T.tp(ST.x, ST.z); let ho = W.shops.find(q => q.id === 'hotel');
  if (!ho) { const hp = W.pois.filter(q => q.c === 'hotel').sort((x, y) => U.dist(x.x, x.z, ST.x, ST.z) - U.dist(y.x, y.z, ST.x, ST.z))[0]; if (hp) { T.tp(hp.x, hp.z); ho = W.shops.find(q => q.id === 'hotel'); } }
  p.energy = 40; p.clean = 20; G.clock = 21; UI.closeAll(); let hm = false; if (ho) { T.tp(ho.x, ho.z); G.sim(0.1); T.tap('KeyE'); hm = !!UI.M; T.tap('Digit2'); G.sim(3.2); }
  ok('旅館住一晚：精神、清潔全滿，早上 8 點', hm && p.energy > 99 && p.clean > 99 && Math.abs(G.clock - 8) < 0.2, ho ? ho.name + ' ' + G.life.hhmm() : '找不到旅館');
  let bs = null, bd2 = 1e18; for (const b of W.busStops) { const d = U.dist(b.x, b.z, A.hospital.x, A.hospital.z); if (d < bd2) { bd2 = d; bs = b; } }
  UI.closeAll(); T.tp(bs.x, bs.z); G.sim(0.1); T.tap('KeyE'); const bm = UI.M && UI.M.o.title === '公車站'; T.tap('Digit1'); G.sim(3.2);
  ok('從' + bs.name + '站搭公車到車站', bm && W.areaName(p.x, p.z) === '中壢車站', W.areaName(p.x, p.z));
  // 機車被汽車撞 → 翻倒、騎士摔出去（在測試用的直路上）
  fresh(); G.god = true; const r1 = W.edgePt(road, 60, 0); W.ensure(r1.x, r1.z); clearAround(r1.x, r1.z, 120);
  const sc = E.spawnVehicle('scooter', r1.x + Math.sin(ryaw) * 12, r1.z + Math.cos(ryaw) * 12, ryaw, { fuel: 1 });
  const look = E.randLook(); look.helmetColor = 0xffffff; const rh = E.makeHuman(look); rh.g.position.set(0, 0.03, -0.2); sc.g.add(rh.g); sc.rider = rh;
  const cr = E.spawnVehicle('sedan', r1.x, r1.z, ryaw, { fuel: 1 }); T.tp(cr.x + Math.cos(ryaw) * 2.4, cr.z - Math.sin(ryaw) * 2.4); T.tap('KeyF'); const nn0 = G.npcs.length; T.hold('KeyW', 1.8); G.sim(0.3);
  const rider = G.npcs.find(q => q.name === '機車騎士' && U.dist(q.x, q.z, sc.x, sc.z) < 15); ok('機車被汽車撞到立刻翻倒、騎士摔出去', !!sc.fallen && !sc.rider && !!rider, 'fallen=' + !!sc.fallen + (rider ? '，騎士 HP ' + Math.round(rider.hp) : '')); G.exitVehicle(true); E.removeVeh(cr); E.removeVeh(sc);
  // 路人對話是隨機組出來的，熟了會叫你的名字
  fresh(); T.tp(ST.x, ST.z); G.sim(1); let tn = civ(); for (let k = 0; k < 10 && !tn; k++) { G.sim(1); tn = civ(); } /* 剛傳送過來附近常常還沒有路人：等人走過來再測（不然整個測試會中斷） */ const seen = new Set(); for (let k = 0; k < 30; k++) seen.add(G.talk.topic(tn)); T.tp(tn.x + 1.2, tn.z); G.sim(0.1); E.talkTo(tn);
  ok('路人對話隨機、顯示個性與心情', seen.size >= 8 && UI.D && /・/.test(UI.el.dname.textContent), seen.size + ' 種話題　' + UI.el.dname.textContent); UI.closeAll();

  // 13. 這一版新增：死後恢復、紅綠燈、吃的店、店內擺設、民宅、大樓頂樓、廟、第一人稱
  fresh(); T.tp(ST.x, ST.z); p.food = 8; p.energy = 5; p.clean = 3; G.die('wasted'); G.sim(5);
  ok('掛掉後所有狀態恢復', p.hp === 100 && p.food > 99 && p.energy > 99 && p.clean > 99 && !p.dead, '飽足 ' + Math.round(p.food) + ' 精神 ' + Math.round(p.energy) + ' 清潔 ' + Math.round(p.clean));
  { const need = W.junctions.filter(q => q.arms >= 3 && q.gnd), lit = need.filter(q => q.sig).length; ok('每個路口都有紅綠燈（國道上的分流匯流點不算）', lit === need.length && need.length > 1500, lit + ' / ' + need.length + ' 個路口'); }
  fresh(); T.tp(ST.x, ST.z); G.sim(0.5);
  { const FR = { eatery: 1, breakfast: 1, drinks: 1, grocery: 1, cvs: 1 }, near = (x, z) => U.dist(x, z, ST.x, ST.z) < 500;
    const rooms = W.rooms.filter(r => FR[r.type] && near(r.x, r.z)).length, stalls = W.shops.filter(s => s.stall && near(s.x, s.z)).length;
    ok('車站附近 500 公尺內吃的地方夠多', rooms + stalls >= 150, '店面 ' + rooms + '、攤子 ' + stalls);
    const sl = W.shops.filter(s => s.id === 'stall' && s.stall !== 'convenience' && near(s.x, s.z))[0]; G.clock = 12; p.food = 20; p.money = 2000; UI.closeAll(); T.tp(sl.x, sl.z); G.sim(0.1); T.tap('KeyE'); const mn = !!UI.M; T.tap('Digit1');
    ok('小吃攤買得到東西吃', mn && p.food > 20, sl.name + '　飽足 ' + Math.round(p.food)); UI.closeAll(); }
  { T.tp(A.market.cx, A.market.cz); G.sim(0.3); const ns = W.shops.filter(s => s.id === 'nstall' && U.dist(s.x, s.z, A.market.x, A.market.z) < 250).length; ok('中壢觀光夜市整排攤子', ns >= 10, ns + ' 攤'); }
  fresh(); T.tp(ST.x, ST.z); G.sim(0.2);
  { const byT = {}; for (const r of W.rooms) if (U.dist(r.x, r.z, ST.x, ST.z) < 500) byT[r.type] = (byT[r.type] || 0) + 1;
    ok('能進去的民宅變多、大樓有大廳', (byT.home || 0) >= 150 && (byT.lobby || 0) >= 20, '民宅 ' + byT.home + '、大廳 ' + byT.lobby);
    const kinds = ['eatery', 'breakfast', 'drinks', 'cvs', 'grocery', 'clothes', 'scooter', 'netcafe', 'laundry', 'home', 'lobby', 'shop'], verts = [];
    for (const k of kinds) { const r = W.rooms.find(q => q.type === k && !q.fm); if (!r) { verts.push(k + ':無'); continue; } r.furnish(); let v = 0; for (const m of r.fm) v += m.geometry.attributes.position.count; verts.push(k + ':' + v); W.unfurnish(r); }
    ok('每種店裡面都有擺設（不是空的）', verts.every(s => /:\d+$/.test(s) && +s.split(':')[1] > 300), verts.join(' '));
    const hm = W.rooms.find(q => q.type === 'home' && U.dist(q.x, q.z, ST.x, ST.z) < 300); T.tp(hm.dx, hm.dz); const tx = hm.x - p.x, tz = hm.z - p.z; G.cam.yaw = Math.atan2(tx, tz); T.hold('KeyW', 1.2);
    ok('走得進民宅客廳', p.room && p.room.type === 'home', p.room ? p.room.name : W.areaName(p.x, p.z));
    const lb = W.rooms.find(q => q.type === 'lobby' && q.b && q.b.h > 20); T.tp(lb.ex, lb.ez); G.sim(0.1); const lab = UI._c._p || ''; T.tap('KeyE'); G.sim(0.2);
    const up = !!p.roof && Math.abs(p.y - lb.b.h) < 0.2; T.hold(['KeyW', 'ShiftLeft'], 4); const stay = !!p.roof && W.geo.pip(lb.b.p, p.x, p.z) && Math.abs(p.y - lb.b.h) < 0.2;
    p.x = p.roof.dx + 1.8; p.z = p.roof.dz; G.sim(0.1); T.tap('KeyE'); G.sim(0.2);
    ok('大樓搭電梯上頂樓、在頂樓走不會掉下去、再搭下來', /頂樓/.test(lab) && up && stay && !p.roof && p.room && p.room.type === 'lobby', lab.replace('[E] ', '') + '　頂樓 ' + lb.b.h.toFixed(1) + ' m'); }
  { const tb = W.bldsNear(A.temple.x, A.temple.z, 300).find(b => b.n >= 0 && W.name(b.n) === '仁海宮'); T.tp(A.temple.cx, A.temple.cz); ok('仁海宮蓋成廟（紅牆、燕尾脊、匾額）', !!tb.tf && tb.tH > 4 && W.signDebug().keys.includes('h仁海宮')); }
  fresh(); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 30); p.weapons.pistol = true; p.ammo.pistol = 30; G.setWeapon('pistol'); T.tap('KeyV');
  { const fpOn = G.fpv.active() && !p.h.g.visible && Math.abs(G.camera.position.y - p.y - 1.6) < 0.2;
    const fx = Math.sin(ST.yaw), fz = Math.cos(ST.yaw), tgt = E.spawnNPC({ type: 'civ', state: 'idle', name: '靶', x: p.x + fx * 10, z: p.z + fz * 10, temp: true }); tgt.y = W.groundY(tgt.x, tgt.z);
    const aim = hh => { const d = U.dist(tgt.x, tgt.z, p.x, p.z); G.cam.yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z); G.cam.pitch = Math.atan2(p.y + 1.6 - (tgt.y + hh), d - 0.12); };
    const shot = hh => { for (let i = 0; i < 3; i++) { aim(hh); G.tick(1 / 60); Input.endFrame(); } aim(hh); const h0 = tgt.hp; p.atkCd = 0; T.click(); return Math.round(h0 - tgt.hp); };
    const body = shot(1.1); tgt.hp = 100; const head = shot(1.6); E.removeNPC(tgt);
    ok('第一人稱（V）：鏡頭在眼睛、拿槍打身體 34／爆頭 85', fpOn && body === 34 && head === 85, '身體 ' + body + '、爆頭 ' + head);
    T.tap('KeyV'); ok('再按 V 回到第三人稱', !G.fpv.active() && p.h.g.visible); }

  // 13. 路上的突發事件（路人吵架、擦撞、搶包包、昏倒、醉漢）
  fresh(); G.clock = 15; G.rain = 0; G.raining = false; T.tp(ST.x, ST.z, ST.yaw); G.sim(0.3);
  { const I = G.inc, K = Input.keys, nearTo = (n, o, k) => T.tp(n.x + (n.x - o.x) * k, n.z + (n.z - o.z) * k), openDlg = () => { UI.el.dchoices.textContent = ''; T.tap('KeyE'); for (let i = 0; i < 4 && !UI.el.dchoices.textContent; i++) T.tap('KeyE'); };
    // 吵架：兩個人面對面吵、頭上有對話、小地圖有「!」，越吵越兇
    const q = I.start('quarrel', { min: 10, max: 25, any: true }), h0 = q ? q.heat : 0; G.sim(4);
    ok('路人吵架：兩個人面對面吵、有對話泡泡、小地圖有「!」、越吵越兇', !!q && q.a.ia.k === 'argue' && q.b.ia.k === 'argue' && q.n0 >= 1 && q.heat > h0 && I.blips().some(b => b.ch === '!'), q ? q.R[0] + '　火氣 ' + h0.toFixed(0) + '→' + q.heat.toFixed(0) : '沒有產生');
    // 走過去按 E 勸架：好言相勸 → 有謝禮、兩個人各自走開
    nearTo(q.a, q.b, 1.3); G.sim(0.1); const lab = UI._c._p || ''; q.heat = 0; const m0 = p.money; openDlg(); const chs = UI.el.dchoices.textContent; T.tap('Digit1'); G.sim(7);
    ok('按 E 勸架：有對話選項，勸成功有謝禮、兩個人各自走開', /勸架/.test(lab) && /好言相勸/.test(chs) && q.result === 'ok' && p.money > m0 && q.closing && (!q.a.inc || q.a.ia.k === 'leave'), lab.replace('[E] ', '') + '　+$' + (p.money - m0));
    // 沒人管：吵到推擠、打起來，有人被打倒受傷，路人報警、警車出動
    I.clear(); const f = I.start('quarrel', { min: 10, max: 25, any: true }); f.heat = 100; G.sim(0.2); const fought = f.ph === 'fight';
    for (let i = 0; i < 60 && f.ph === 'fight'; i++) G.sim(0.5); G.sim(8);
    ok('沒人勸就打起來：有人被打倒受傷、警車出動', fought && f.ph === 'hurt' && !!f.victim && f.victim.hp < 50 && !!f.cop && f.result === 'bad', '受傷：' + (f.victim ? f.victim.name + ' 生命 ' + Math.round(f.victim.hp) : '—') + '　警車：' + (f.cop ? '出動' : '沒來'));
    // 搶包包：追上去按 E 撲倒搶匪 → 撿回包包 → 還給失主（見義勇為不會被通緝）
    I.clear(); const s = I.start('snatch', { min: 25, max: 40, any: true }); let k = 0; while (s.st !== 'run' && k++ < 900) G.sim(1 / 30);
    const th = s.th; G.sim(0.5); T.tp(th.x - Math.sin(th.yaw) * 1.1, th.z - Math.cos(th.yaw) * 1.1); const lab2 = UI._c._p || ''; T.tap('KeyE'); const caught = s.st === 'caught'; G.sim(0.3);
    const bp = s.bag.position; T.tp(bp.x + 0.2, bp.z); G.sim(0.3); const got = s.st === 'back', V = s.v; T.tp(V.x + 1.2, V.z + 0.3); G.sim(0.2); const m1 = p.money; UI.el.dchoices.textContent = ''; T.tap('KeyE'); T.tap('Digit1'); G.sim(0.5);
    ok('搶包包：追上去撲倒搶匪、撿回包包還給失主，有獎勵也不會被通緝', /撲倒搶匪/.test(lab2) && caught && got && s.result === 'ok' && p.money > m1 && p.wanted === 0, '+$' + (p.money - m1) + '　通緝 ' + p.wanted);
    // 有人昏倒：看症狀急救（低血糖給甜的）就會醒過來
    I.clear(); const fa = I.start('faint', { min: 12, max: 25, any: true }); fa.cause = 'sugar'; const fv = fa.v; T.tp(fv.x + Math.cos(fv.yaw) * 1.5, fv.z - Math.sin(fv.yaw) * 1.5); G.sim(0.2); const lab3 = UI._c._p || '';
    UI.el.dchoices.textContent = ''; T.tap('KeyE'); const desc = UI.el.dtext.textContent; T.tap('Digit2'); G.sim(8);
    ok('有人昏倒：看症狀急救（低血糖給甜的）就會醒過來', /查看昏倒/.test(lab3) && /糖/.test(desc) && fa.result === 'ok' && !fv.ilie, fa.who + '：' + desc.slice(1, 20) + '…');
    // 擦撞：兩台車追撞閃雙黃燈、駕駛下車吵；勸好之後回車上開走
    I.clear(); let c = null; for (let i = 0; i < 4 && !c; i++) c = I.start('crash', { min: 15, max: 60, any: true });
    if (c) { const set = c.cars.length === 2 && c.cars.every(v => v.haz && v.haz.length === 4) && c.a.ia.k === 'argue'; nearTo(c.a, c.b, 1.3); G.sim(0.1); c.heat = 0; openDlg(); T.tap('Digit1'); G.sim(18);
      ok('擦撞車禍：兩台車追撞閃雙黃燈，勸好之後駕駛回車上開走', set && c.result === 'ok' && !!c.carA.ai && !!c.carB.ai, c.carA.spec.name + '被' + c.carB.spec.name + '追撞'); }
    else ok('擦撞車禍：兩台車追撞閃雙黃燈，勸好之後駕駛回車上開走', false, '找不到地點');
    // 醉漢：直接架走他會打起來，打到他認輸不算犯罪
    I.clear(); const MK = A.market; T.tp(MK.cx, MK.cz); G.clock = 21; G.sim(0.3); let dr = null; for (let i = 0; i < 6 && !dr; i++) dr = I.start('drunk', { min: 8, max: 25, any: true });
    const D = dr.d; T.tp(D.x + 1.4, D.z + 0.4); G.sim(0.1); UI.el.dchoices.textContent = ''; T.tap('KeyE'); T.tap('Digit5'); G.sim(0.8);
    let tt = 0; while (tt < 15 && D.ia && D.ia.k === 'brawl') { const dd = U.dist(D.x, D.z, p.x, p.z); G.cam.yaw = Math.atan2(D.x - p.x, D.z - p.z); K.KeyW = dd > 1.1; if (dd < 1.5 && p.atkCd <= 0) Input.mpressed[0] = true; G.tick(1 / 60); Input.endFrame(); tt += 1 / 60; } K.KeyW = false; G.sim(1.5);
    ok('醉漢鬧事：跟他打起來，打到他認輸不算犯罪', dr.result === 'ok' && !!D.ia && (D.ia.k === 'hands' || D.ia.k === 'leave') && p.wanted === 0, (dr.vend ? '找攤販麻煩' : '纏著路人') + '　醉漢生命 ' + Math.round(D.hp) + '、通緝 ' + p.wanted);
    I.clear(); G.clock = 15; }

  // 14. 火車（縱貫線通勤電聯車、停站、平交道、買票搭車、撞擊）
  if (G.train) { const TR = G.train, TL = 80; fresh(); G.clock = 14; G.rain = 0; G.raining = false;
    try {
    const P0 = TR.paths[0], P1 = TR.paths[1], zl = TR.stations.find(s => s.id === 'zhongli'), nl = TR.stations.find(s => s.id === 'neili'), gx = TR.xings.filter(x => x.gear && !x.foot);
    ok('火車：縱貫線接成往東、往西兩條軌道，中壢、內壢站有月台，路口有平交道', TR.ready && P0.s1 - P0.s0 > 6000 && P1.s1 - P1.s0 > 6000 && !!zl && !!nl && TR.plats.length >= 3 && gx.length >= 12, '往東 ' + ((P0.s1 - P0.s0) / 1000).toFixed(2) + ' km、往西 ' + ((P1.s1 - P1.s0) / 1000).toFixed(2) + ' km、月台 ' + TR.plats.length + ' 座、有柵欄的平交道 ' + gx.length + ' 處');
    // 沿著鐵軌開、車廂各自轉彎、進站減速停在月台、開月台那邊的門、停幾十秒再出站
    for (const q of TR.trains.slice(2)) { q.mode = 'off'; q.t = 1e9; } // 其他列車先停駛，免得剛好開過來
    const t = TR.trains[0], t1 = TR.trains[1], stp = zl.tracks.find(q => q.P === P0); T.tp(zl.front.x, zl.front.z); clearAround(p.x, p.z, 30); t1.pid = 1; t1.mode = 'run'; t1.s = P1.s0 - 20; t1.v = 0; t1.ns = 0;
    t.pid = 0; t.mode = 'run'; t.v = 0; t.s = stp.stop - 1100; t.ns = P0.stops.findIndex(q => q.s > t.s - 1); t.brake = 0; t.door = 0;
    const s0 = t.s; G.sim(25); const moved = t.s - s0; let off = 0; for (const c of t.cars) off = Math.max(off, TR.proj(P0, c.x, c.z, c.sc - 60, c.sc + 60).dist);
    const yaws = t.cars.map(c => c.yaw);
    ok('火車沿著鐵軌開（從停止加速到時速 60 公里以上），每節車廂各自沿著軌道轉向', moved > 200 && off < 0.6 && t.v > 16.5, '25 秒開了 ' + moved.toFixed(0) + ' m、時速 ' + (t.v * 3.6).toFixed(0) + ' km、車廂中心離軌道最多 ' + off.toFixed(2) + ' m');
    const vs = []; let k = 0; while (t.mode !== 'dwell' && k++ < 3000) { G.sim(0.1); if (stp.stop - t.s < 250) vs.push(t.v); }
    const gap = Math.abs(t.s - stp.stop); G.sim(5); const door = t.door, side = t.doorSide; let dw = 5; while (t.mode === 'dwell' && dw < 90) { G.sim(0.5); dw += 0.5; } G.sim(12);
    ok('進站減速、停在月台正中間、開月台那一側的門，停幾十秒後關門出站加速', vs.length > 10 && vs[0] > vs[vs.length - 1] + 8 && gap < 0.3 && door > 0.95 && side === stp.plat.sgn && dw > 25 && dw < 45 && t.v > 6, '進站 ' + (vs[0] * 3.6).toFixed(0) + '→0 km/h、停車誤差 ' + gap.toFixed(2) + ' m、停 ' + dw + ' 秒、出站 12 秒後 ' + (t.v * 3.6).toFixed(0) + ' km/h');
    // 平交道：紅燈閃、響鈴、柵欄放下，車子停在柵欄前；火車整列過了柵欄升起、車子才開過去
    const X = TR.xings.find(x => x.name === '中山東路一段' && x.gear) || gx[0], h = X.hits.find(q => q.pi === 0);
    T.tp(X.x + 22, X.z + 22); clearAround(X.x, X.z, 90);
    const e = W.edges.find(q => q.ri === X.ri && q.rx && q.rx.some(r => r.xg === X)), rq = e.rx.find(r => r.xg === X);
    t.mode = 'run'; t.s = h.ps - 430; t.v = 20; t.ns = P0.stops.findIndex(q => q.s > t.s - 1);
    const sS = Math.max(0, rq.a - 40), qp = W.edgePt(e, sS, 2.5), car = E.spawnVehicle('sedan', qp.x, qp.z, Math.atan2(qp.dx, qp.dz)); car.ai = { e, fwd: true, s: sS, off: 2.5, cruise: 11, next: null, stuck: 0, mode: 'lane' };
    const b0 = TR.bellN || 0; let lit = 0, down = false, mx = -99, k2 = 0;
    while (t.s - TL < h.ps + 8 && k2++ < 900) { G.sim(0.1); if (X.lamp >= 0) lit++; if (X.boom > 0.99) down = true; if (car.ai && car.ai.e === e) mx = Math.max(mx, car.ai.s + car.spec.len / 2 - rq.a); }
    const wasStopped = car.speed < 0.2; G.sim(12); const went = !car.ai || car.ai.e !== e || car.ai.s > rq.b + 1;
    ok('平交道：火車接近就閃紅燈、響鈴、柵欄放下，車子停在柵欄前，火車過了柵欄升起才開過去', lit > 30 && down && (TR.bellN || 0) > b0 && mx < 0 && wasStopped && went && X.boom < 0.05, X.name + '　紅燈 ' + (lit / 10).toFixed(0) + ' 秒、離柵欄 ' + (-mx).toFixed(1) + ' m');
    // 路人走到平交道前也會停下來等
    t.mode = 'run'; t.s = h.ps - 430; t.v = 20; G.sim(0.3);
    const ped = E.spawnNPC({ type: 'civ', persona: E.PERSONAS[0], name: '路人', x: X.x, z: X.z, temp: true, state: 'walk' }); ped.pw = { e, s: rq.a - 5, fwd: true, side: 1 }; { const w0 = W.edgePt(e, rq.a - 5, W.roads[e.ri].w / 2 + 1); ped.x = w0.x; ped.z = w0.z; } ped.pause = 0;
    G.sim(6); const pedS = ped.pw ? ped.pw.s : 99;
    ok('路人走到平交道前會停下來等火車', X.closed && ped.pw && pedS < rq.a + 0.3 && pedS > rq.a - 4, '離柵欄 ' + (rq.a - pedS).toFixed(1) + ' m');
    E.removeNPC(ped); let k5 = 0; while (t.s - TL < h.ps + 8 && k5++ < 900) G.sim(0.1);
    // 買票搭車：中壢站前按 E 買票 → 月台 → 坐著等車 → 車門開了按 E 上車 → 鏡頭跟著火車 → 快轉 → 內壢下車 → 出站
    fresh(); T.tp(zl.front.x, zl.front.z); clearAround(p.x, p.z, 10); G.sim(0.2); p.money = 500;
    const lab = UI._c._p || ''; T.tap('KeyE'); const menu = !!UI.M; T.tap('Digit1'); G.sim(0.3);
    const plat = TR.platAt(p.x, p.z), onPlat = !!plat && Math.abs(p.y - 1.15) < 0.05 && !!p.ticket && p.ticket.to === nl, paid = 500 - p.money;
    const lab2 = UI._c._p || ''; T.tap('KeyE'); let k3 = 0; while (p.skip && k3++ < 600) G.sim(0.05); G.sim(0.3);
    const lab3 = UI._c._p || ''; T.tap('KeyE'); G.sim(0.3); const rode = !!TR.riding; for (let q = 0; q < 90 && TR.riding && TR.riding.t.mode === 'dwell'; q++) G.sim(0.5); G.sim(10);
    const R = TR.riding, camD = R ? U.dist(G.camera.position.x, G.camera.position.z, R.car.x, R.car.z) : 99, inCar = R ? U.dist(p.x, p.z, R.car.x, R.car.z) < 10 : false, moving = R ? R.t.v > 5 : false;
    T.tap('Space'); let k4 = 0; while (p.skip && k4++ < 600) G.sim(0.05); G.sim(0.5);
    const pl2 = TR.platAt(p.x, p.z), arrived = !TR.riding && !!pl2 && pl2.st === nl && Math.abs(p.y - 1.15) < 0.05;
    ok('中壢站前按 E 買票（$15）進站、坐著等車、車門開了按 E 上車、鏡頭跟著火車', /買車票/.test(lab) && menu && onPlat && paid === 15 && /坐著等車/.test(lab2) && /上車/.test(lab3) && rode && inCar && moving && camD < 25, lab.replace('[E] ', '') + ' → ' + lab3.replace('[E] ', '') + '　鏡頭離車廂 ' + camD.toFixed(1) + ' m');
    ok('搭到下一站（內壢）自動下車在月台上', arrived, pl2 ? pl2.st.name + '月台' : W.areaName(p.x, p.z));
    if (pl2) { T.tp(pl2.exit[0], pl2.exit[1]); G.sim(0.1); const lab5 = UI._c._p || ''; T.tap('KeyE'); G.sim(0.3); ok('月台上按 E 出站到車站前', /出站/.test(lab5) && U.dist(p.x, p.z, nl.front.x, nl.front.z) < 3, lab5.replace('[E] ', '')); }
    // 被通緝時不能買票
    fresh(); T.tp(nl.front.x, nl.front.z); G.sim(0.1); p.wanted = 2; T.tap('KeyE'); T.tap('Digit1'); G.sim(0.2); const refused = !p.ticket && !TR.platAt(p.x, p.z) && /通緝|警察/.test(UI.lastSub || ''); UI.closeAll(); E.clearWanted(); E.clearPolice();
    ok('被通緝時站務員不讓你進站', refused, UI.lastSub);
    // 撞擊：卡在軌道上的車、站在軌道上的人
    fresh(); const X2 = TR.xings.find(x => x.name === '精忠街' && x.gear) || X, h2 = X2.hits.find(q => q.pi === 0); T.tp(X2.x + 30, X2.z + 30); clearAround(X2.x, X2.z, 60);
    t.pid = 0; t.mode = 'run'; t.s = h2.ps - 300; t.v = 0; t.ns = P0.stops.findIndex(q => q.s > t.s - 1); G.sim(0.1); const tq = TR.at(P0, h2.ps), vic = E.spawnVehicle('sedan', tq.x, tq.z, Math.atan2(-tq.dz, tq.dx)); vic.speed = 0;
    t.s = h2.ps - 45; t.v = 20; t.mode = 'run'; let k6 = 0; while (t.mode !== 'hold' && k6++ < 200) G.sim(0.1); const vh = vic.hp, hold = t.mode === 'hold';
    t.mode = 'run'; t.s = h2.ps - 300; t.v = 0; G.sim(0.1); const nq = TR.at(P0, h2.ps - 100), man = E.spawnNPC({ type: 'civ', state: 'idle', name: '路人', x: nq.x, z: nq.z, temp: true }); man.pause = 99;
    t.s = h2.ps - 140; t.v = 20; t.mode = 'run'; let k7 = 0; while (man.hp > 0 && k7++ < 200) G.sim(0.1);
    ok('火車撞到卡在軌道上的車、人：會緊急煞車鳴笛，撞上去車子毀損、人被撞死，火車停下來處理', hold && vh < 30 && man.hp <= 0, '車輛剩 ' + Math.round(vh) + ' 血、路人 ' + (man.hp <= 0 ? '死亡' : '沒事'));
    // 效能：平交道設備、電車線每次建造的時間，火車每格更新的時間
    T.tp(X.x + 20, X.z + 20); t.pid = 0; t.mode = 'run'; t.s = h.ps - 100; t.v = 18; G.sim(1); const u0 = performance.now(); for (let i = 0; i < 60; i++) TR.update(1 / 60); const upd = (performance.now() - u0) / 60;
    const gm = TR.pct(TR.prof.gearL, 0.5), g9 = TR.pct(TR.prof.gearL, 0.9), cm = TR.pct(TR.prof.catL, 0.5), c9 = TR.pct(TR.prof.catL, 0.9);
    ok('效能：平交道設備、電車線每次建造都很快（一般不到 3 ms），火車每格更新不到 1.5 ms', gm < 3 && g9 < 8 && cm < 3 && c9 < 8 && upd < 1.5, '平交道 ' + gm.toFixed(1) + '／' + g9.toFixed(1) + ' ms、電車線 ' + cm.toFixed(1) + '／' + c9.toFixed(1) + ' ms（中位數／九成）、建了 ' + (TR.prof.gearL || []).length + '＋' + (TR.prof.catL || []).length + ' 次、每格 ' + upd.toFixed(2) + ' ms');
    } finally { TR.riding = null; p.ticket = null; for (const q of TR.trains.slice(2)) q.t = 5; for (const t of TR.trains) if (t.mode === 'hold') { t.mode = 'run'; t.holdT = 0; } }
  }

  // 16. 大型車：公車、砂石車、油罐車、聯結車
  { const MD = G.models, NT = E.N_TRAFFIC, NC = E.N_CIV;
    const aiOn = (type, e, fwd, s, cruise) => { const off = Math.max(1.4, Math.min(e.w / 4, 3.4)), q = W.edgePt(e, s, off * (fwd ? 1 : -1)), v = E.spawnVehicle(type, q.x, q.z, Math.atan2(q.dx * (fwd ? 1 : -1), q.dz * (fwd ? 1 : -1)), { fuel: 1 }); v.ai = { e, fwd, s, off, cruise: cruise || 9, next: null, stuck: 0, mode: 'lane' }; E.bigPlace(v); return v; };
    try {
    // 車流裡大約一成是大車
    fresh(); G.clock = 15; T.tp(ST.x, ST.z, ST.yaw); let nAll = 0, nBig = 0; const kinds = {};
    for (let k = 0; k < 6; k++) { G.sim(5); for (const v of G.vehicles) if (v.ai && !v.ai.police) { nAll++; if (v.spec.big) { nBig++; kinds[v.spec.name] = 1; } } }
    ok('車流裡大約一成是大型車（公車、砂石車、油罐車、聯結車）', nBig / nAll > 0.04 && nBig / nAll < 0.22, Math.round(nBig / nAll * 100) + '%（' + Object.keys(kinds).join('、') + '）');
    // 模型：近看細緻、遠處簡化；聯結車自動掛拖車
    const vc = {}; let lodOK = true; for (const t of ['bus', 'dump', 'tanker', 'semi', 'trailer']) { const o = {}, c = MD.bigPaint(t, o), hi = MD.vehGeo(t, c, o).attributes.position.count, lo = MD.vehGeo(t, c, Object.assign({ lod: 1 }, o)).attributes.position.count; vc[t] = hi; if (lo > hi * 0.4) lodOK = false; }
    const sv = E.spawnVehicle('semi', ST.x, ST.z, 0, { fuel: 1 }), hooked = !!sv.trl && sv.trl.tow === sv; E.removeVeh(sv);
    ok('大車模型細緻（遠處換簡化版），聯結車自動掛上貨櫃拖車', vc.bus > 30000 && vc.dump > 12000 && vc.tanker > 12000 && vc.semi > 12000 && vc.trailer > 8000 && lodOK && hooked && sv.trl === null, Object.keys(vc).map(k => k + ' ' + Math.round(vc[k] / 1000) + 'k').join('、') + ' 頂點');
    // 聯結車在真實路口右轉：拖車跟著折、轉完拉直，插銷一直掛在鞍座上
    let pick = null;
    for (const e of W.edges) { if (e.c > 5 || e.w < 8.5 || e.o || e.len < 70) continue; const J = W.junctions[e.b]; if (!J.e || J.e.length < 3 || U.dist(J.x, J.z, ST.x, ST.z) > 3500) continue; const a = W.edgePt(e, e.len - 1, 0);
      for (const id of J.e) { const o = W.edges[id]; if (o === e || o.c > 5 || o.w < 8.5 || o.len < 50) continue; const fwd = o.a === e.b; if ((o.o === 1 && !fwd) || (o.o === -1 && fwd)) continue; const p0 = W.edgePt(o, fwd ? 2 : o.len - 2, 0), dx = p0.dx * (fwd ? 1 : -1), dz = p0.dz * (fwd ? 1 : -1); if (dz * a.dx - dx * a.dz > 0.7 && Math.abs(dx * a.dx + dz * a.dz) < 0.6) { pick = { e, o, fwd, J }; break; } }
      if (pick) break; }
    if (pick) {
      const J = pick.J, sig0 = J.sig; fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; T.tp(J.x + 40, J.z - 60); clearAround(J.x, J.z, 200); J.sig = false;
      const v = aiOn('semi', pick.e, true, pick.e.len - 50); let amax = 0, gap = 0;
      for (let t = 0; t < 20; t += 0.25) { if (v.ai.e === pick.e) v.ai.next = { e: pick.o, fwd: pick.fwd, turn: true, right: true }; G.sim(0.25); amax = Math.max(amax, Math.abs(U.angDiff(v.yaw, v.trl.yaw))); const hx = v.x + Math.sin(v.yaw) * v.spec.hitch, hz = v.z + Math.cos(v.yaw) * v.spec.hitch, t2 = v.trl, kx = t2.x + Math.sin(t2.yaw) * t2.spec.king, kz = t2.z + Math.cos(t2.yaw) * t2.spec.king; gap = Math.max(gap, U.dist(hx, hz, kx, kz)); }
      const aEnd = Math.abs(U.angDiff(v.yaw, v.trl.yaw)); J.sig = sig0;
      ok('聯結車在路口右轉：拖車跟著折過去、轉完拉直，一直掛在車頭上', v.ai.e === pick.o && amax > 0.4 && aEnd < 0.12 && gap < 0.05, '最大折角 ' + Math.round(amax * 57.3) + '°、轉完 ' + Math.round(aEnd * 57.3) + '°');
      // 前面路口的出口被停住的車擋住：大車停在停止線前，不開進去卡住路口；車子開走後才走
      E.removeVeh(v); clearAround(J.x, J.z, 200); J.sig = false;
      const blk = aiOn('sedan', pick.o, pick.fwd, pick.fwd ? 6 : pick.o.len - 6, 0.01), dv = aiOn('dump', pick.e, true, pick.e.len - 45); dv.ai.next = { e: pick.o, fwd: pick.fwd, turn: true, right: true }; G.sim(14);
      const ds = (pick.e.len - dv.ai.s) - (J.r + 4.4) - dv.spec.len / 2, waited = dv.ai.e === pick.e && ds > -0.6 && dv.speed < 0.5;
      E.removeVeh(blk); for (let t = 0; t < 30 && dv.ai.e === pick.e; t++) { dv.ai.next = { e: pick.o, fwd: pick.fwd, turn: true, right: true }; G.sim(0.5); }
      ok('前面路口出口塞住時，大車停在停止線前不開進路口，路通了才走', waited && dv.ai.e === pick.o, '停在線前 ' + ds.toFixed(1) + ' m');
      E.removeVeh(dv); J.sig = sig0;
    } else { ok('聯結車在路口右轉：拖車跟著折過去、轉完拉直，一直掛在車頭上', false, '找不到測試路口'); ok('前面路口出口塞住時，大車停在停止線前不開進路口，路通了才走', false, '找不到測試路口'); }
    // 公車沿路開，到站牌前靠右停、前門對準站牌、開門讓人上下車、關門再開走
    let bp = null; for (const e of W.edges) { if (e.c > 5 || e.w < 8 || e.len < 120 || e.o) continue; for (const st of E.busStopsOn(e)) if (st.side === 1 && st.s > 70 && st.s < e.len - 15 && U.dist(st.b.x, st.b.z, ST.x, ST.z) < 2500) { bp = { e, st }; break; } if (bp) break; }
    if (bp) {
      fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; const sp = W.edgePt(bp.e, bp.st.s, 0); T.tp(bp.st.b.x + sp.dx * 25 - sp.dz * 3, bp.st.b.z + sp.dz * 25 + sp.dx * 3); clearAround(sp.x, sp.z, 150);
      const bus = aiOn('bus', bp.e, true, bp.st.s - 60, 10); let dmax = 0, lat = 0, door = 1e9, tStop = -1, tGo = -1;
      for (let t = 0; t < 45 && tGo < 0; t += 0.25) { G.sim(0.25); const B = bus.ai.bus || {}; if (B.dwell > 0 && tStop < 0) tStop = t; if (tStop >= 0 && !(B.dwell > 0) && bus.speed > 2 && !bus.doorK) tGo = t; if ((bus.doorK || 0) > dmax) { dmax = bus.doorK; const q = W.edgePt(bp.e, bus.ai.s, 0); lat = (bus.x - q.x) * -q.dz + (bus.z - q.z) * q.dx; door = Math.abs(bus.ai.s + bus.spec.door - bp.st.s); } }
      const B = bus.ai.bus || {}; ok('公車沿路開到站牌（' + bp.st.b.name + '）：靠右停、前門對準站牌、開門再關門開走', B.stops >= 1 && dmax > 0.9 && lat > bus.ai.off + 0.3 && door < 1.5 && tGo > 0, '靠右 ' + lat.toFixed(1) + ' m、前門離站牌 ' + door.toFixed(1) + ' m、' + tStop + ' 秒到站、' + tGo + ' 秒開走');
      E.removeVeh(bus);
    } else ok('公車沿路開到站牌：靠右停、前門對準站牌、開門再關門開走', false, '找不到測試站牌');
    // 玩家開大車：起步慢、煞車距離長、轉彎半徑大、鏡頭拉遠
    let road = null; for (const e of W.edges) { if (e.c > 4 || e.len < 260 || e.o) continue; const a0 = W.edgePt(e, 0, 0), a1 = W.edgePt(e, e.len, 0); if (U.dist(a0.x, a0.z, a1.x, a1.z) > e.len * 0.985 && U.dist(a0.x, a0.z, ST.x, ST.z) < 2500 && !W.roads[e.ri].elev && (() => { const h = s => { const q = W.edgePt(e, s, 0); return Math.atan2(q.dx, q.dz); }; return Math.abs(U.angDiff(h(90), h(165))) < 0.03; })()) { road = e; break; } } /* 下面用到的 90～165 公尺那段要直：地圖擴大後金陵路接上平鎮的巷子、被切短，挑到的那段有點彎，砂石車只擦到轎車側面 */
    const feel = type => {
      fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; const q = W.edgePt(road, 30, 0), yaw = Math.atan2(q.dx, q.dz); T.tp(q.x, q.z); clearAround(q.x, q.z, 300); // 從路中間出發、往左轉，量迴轉半徑時才不會撞到路邊
      const v = E.spawnVehicle(type, q.x, q.z, yaw, { fuel: 1 }); T.place(v, q.x, q.z, yaw); if (v.spec.big) E.bigPlace(v); p.x = v.x + Math.cos(yaw) * 2.4; p.z = v.z - Math.sin(yaw) * 2.4; T.tap('KeyF'); const inV = p.veh === v; G.god = true;
      let t = 0; Input.keys.KeyW = true; while (v.speed < 13.9 && t < 30) { G.sim(1 / 30); t += 1 / 30; } Input.keys.KeyW = false; const t50 = t, cam = G.cam.dist;
      const x0 = v.x, z0 = v.z; Input.keys.KeyS = true; t = 0; while (v.speed > 0.3 && t < 15) { G.sim(1 / 30); t += 1 / 30; } Input.keys.KeyS = false; const brk = U.dist(x0, z0, v.x, v.z);
      Input.keys.KeyW = true; t = 0; while (v.speed < 3.3 && t < 8) { G.sim(1 / 30); t += 1 / 30; } Input.keys.KeyW = false; Input.keys.KeyA = true; G.sim(1.2); const pts = []; for (let i = 0; i < 12; i++) { G.sim(0.25); if (v.speed < 3) { Input.keys.KeyW = true; G.sim(0.1); Input.keys.KeyW = false; } pts.push([v.x, v.z]); } Input.keys.KeyA = false;
      const A2 = pts[0], B2 = pts[5], C2 = pts[10], area = Math.abs((B2[0] - A2[0]) * (C2[1] - A2[1]) - (C2[0] - A2[0]) * (B2[1] - A2[1])) / 2, R = U.dist(B2[0], B2[1], C2[0], C2[1]) * U.dist(A2[0], A2[1], C2[0], C2[1]) * U.dist(A2[0], A2[1], B2[0], B2[1]) / (4 * area);
      G.exitVehicle(true); const out2 = { inV, t50, brk, R, cam, trl: v.trl ? Math.abs(U.angDiff(v.yaw, v.trl.yaw)) : 0, exitOK: !W.blocked(p.x, p.z, 0.38) }; E.removeVeh(v); return out2;
    };
    const fc = feel('sedan'), fs = feel('semi'), fb = feel('bus');
    ok('玩家可以開大車（F），起步慢、煞車距離長、轉彎半徑大，聯結車的拖車跟著轉、鏡頭拉遠', fs.inV && fb.inV && fs.exitOK && fs.t50 > fc.t50 * 3 && fs.brk > fc.brk * 2 && fs.R > fc.R * 2.2 && fb.t50 > fc.t50 * 3 && fs.trl > 0.2 && fs.cam > 15,
      '0→50 公里：轎車 ' + fc.t50.toFixed(1) + ' 秒、聯結車 ' + fs.t50.toFixed(1) + '、公車 ' + fb.t50.toFixed(1) + '；煞停 ' + fc.brk.toFixed(1) + '／' + fs.brk.toFixed(1) + ' m；迴轉半徑 ' + fc.R.toFixed(1) + '／' + fs.R.toFixed(1) + ' m');
    // 撞擊有份量：轎車撞停著的公車會被擋死；砂石車撞車流裡的轎車會把它推出車道、駕駛下車
    fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; { const q0 = W.edgePt(road, 100, 0); T.tp(q0.x, q0.z); clearAround(q0.x, q0.z, 300); } G.god = true;
    const off = Math.max(1.4, Math.min(road.w / 4, 3.4)), bus2 = aiOn('bus', road, true, 140, 0.01); G.sim(0.2);
    let q = W.edgePt(road, 100, off), yaw = Math.atan2(q.dx, q.dz); const car = E.spawnVehicle('sedan', q.x, q.z, yaw, { fuel: 1 }); T.place(car, q.x, q.z, yaw); p.x = car.x + Math.cos(yaw) * 2.4; p.z = car.z - Math.sin(yaw) * 2.4; T.tap('KeyF');
    const bx = bus2.x, bz = bus2.z, ch0 = car.hp; Input.keys.KeyW = true; let t = 0, v0 = 0; while (t < 8 && U.dist(car.x, car.z, bus2.x, bus2.z) > 8.4) { v0 = car.speed; G.sim(1 / 30); t += 1 / 30; } Input.keys.KeyW = false; G.sim(0.3);
    const carStop = car.speed < v0 * 0.3, busMove = U.dist(bx, bz, bus2.x, bus2.z), carDmg = ch0 - car.hp; G.exitVehicle(true); E.removeVeh(car); E.removeVeh(bus2);
    const vic = aiOn('sedan', road, true, 150, 0.01); G.sim(0.2); q = W.edgePt(road, 95, off); const tr = E.spawnVehicle('dump', q.x, q.z, yaw, { fuel: 1 }); T.place(tr, q.x, q.z, yaw); E.bigPlace(tr); p.x = tr.x + Math.cos(yaw) * 2.4; p.z = tr.z - Math.sin(yaw) * 2.4; T.tap('KeyF');
    const n0 = G.npcs.length; Input.keys.KeyW = true; t = 0; let s0 = 0; while (t < 20 && U.dist(tr.x, tr.z, vic.x, vic.z) > 7) { s0 = tr.speed; G.sim(1 / 30); t += 1 / 30; } G.sim(0.3); const s1 = tr.speed; Input.keys.KeyW = false; G.sim(1);
    ok('撞擊有份量：轎車撞上公車被擋死、公車幾乎不動；砂石車撞開車流裡的轎車、駕駛下車，砂石車幾乎不減速', carStop && busMove < 0.3 && carDmg > 20 && !vic.ai && s1 > s0 * 0.7 && G.npcs.length > n0,
      '轎車受損 ' + Math.round(carDmg) + '、公車移動 ' + busMove.toFixed(2) + ' m；砂石車 ' + Math.round(s0 * 3.6) + '→' + Math.round(s1 * 3.6) + ' 公里');
    G.exitVehicle(true); E.removeVeh(tr); E.removeVeh(vic);
    // 大車撞到路人：撞飛、重傷
    const bus3 = aiOn('bus', road, true, 60, 9); G.sim(2); const fq = W.edgePt(road, bus3.ai.s + 22, off), man = E.spawnNPC({ type: 'civ', state: 'idle', name: '路人', x: fq.x, z: fq.z, temp: true }); man.pause = 99; const mh = man.hp;
    bus3.ai.cruise = 9; for (let i = 0; i < 40 && !man.air && man.hp === mh; i++) { bus3.speed = Math.max(bus3.speed, 8); G.sim(0.1); }
    ok('大車撞到路人會把人撞飛', man.hp < mh - 40, '路人剩 ' + Math.max(0, Math.round(man.hp)) + ' 血'); E.removeVeh(bus3);
    // 爬上大車車頂（站的高度用 MD.carTop）
    if (MD.carTopBase) {
      fresh(); const q2 = W.edgePt(road, 120, 3.2), y2 = Math.atan2(q2.dx, q2.dz), res = [];
      for (const type of ['bus', 'dump', 'tanker']) { const v = E.spawnVehicle(type, q2.x, q2.z, y2, { fuel: 1 }); T.place(v, q2.x, q2.z, y2); E.bigPlace(v); const lx = Math.cos(y2), lz = -Math.sin(y2), sd = v.spec.wid / 2 + 0.55; T.tp(v.x + lx * sd, v.z + lz * sd); p.yaw = G.cam.yaw = Math.atan2(-lx, -lz); G.sim(0.1); T.tap('Space'); G.sim(1.4); res.push(p.onVeh === v && Math.abs(p.y - v.y - MD.carTop(type, 0)) < 0.05 ? v.spec.name + ' ' + (p.y - v.y).toFixed(2) + ' m' : v.spec.name + ' ✘'); p.onVeh = null; T.tp(q2.x + 30, q2.z); E.removeVeh(v); }
      ok('爬得上大車的車頂（公車冷氣機、砂石車斗裡的砂、油罐車走道）', res.every(r => r.indexOf('✘') < 0), res.join('、'));
    } else ok('爬上大車車頂（主程式還沒有爬車頂的功能，略過）', true);
    // 效能：6 台大車在旁邊跑，每格多花的時間
    fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; { const q0 = W.edgePt(road, 100, 0); T.tp(q0.x, q0.z); clearAround(q0.x, q0.z, 300); }
    const tick = n => { const a = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); E.update(1 / 60); a.push(performance.now() - t0); } a.sort((x, y) => x - y); return a[a.length >> 1]; };
    const base = tick(90); const bigs = ['bus', 'semi', 'dump', 'tanker', 'bus', 'dump'].map((ty, i) => aiOn(ty, road, i % 2 === 0, 60 + i * 30, 9)); G.sim(0.5); const withBig = tick(90); bigs.forEach(v => E.removeVeh(v));
    ok('效能：6 台大車在旁邊開，車流更新每格多不到 1 ms', withBig - base < 1, '每格 ' + base.toFixed(2) + ' → ' + withBig.toFixed(2) + ' ms');
    } finally { E.N_TRAFFIC = NT; E.N_CIV = NC; Input.keys.KeyW = Input.keys.KeyS = Input.keys.KeyD = Input.keys.KeyA = false; G.god = false; if (p.veh) G.exitVehicle(true); T.tp(ST.x, ST.z); E.repopulate(); }
  }

  // 21. 3D 草（公園長出草葉、人和車踩過壓下去、慢慢彈回來、颱風大幅擺動、手機降級、效能）
  if (G.grass) { const GR = G.grass; fresh(); G.clock = 14; G.rain = 0; G.raining = false; if (G.weather) G.weather.set('clear');
    try {
    T.tp(A.park.x, A.park.z); clearAround(p.x, p.z, 30); GR.flush(); G.sim(0.3);
    { const arr = GR.mesh.geometry.attributes.gi.array, n = GR.n, st = Math.max(1, Math.floor(n / 400)); let road = 0, solid = 0, cnt = 0; for (let i = 0; i < n; i += st) { const x = arr[i * 4], z = arr[i * 4 + 1]; cnt++; if (W.onRoad(x, z)) road++; if (W.hitsSolid(x, z, 0.05)) solid++; }
      ok('3D 草：公園裡長出一根一根的草（只在玩家附近），不會長在馬路、房子、水裡', n > 5000 && road === 0 && solid <= Math.ceil(cnt * 0.01), A.park.name + ' ' + n + ' 根、' + GR.blocks + ' 個區塊、抽查 ' + cnt + ' 根壓到路 ' + road + '、在障礙物裡 ' + solid); }
    // 人走過去：草被壓倒留下一條路徑，旁邊的草沒事，過一陣子慢慢彈回來
    GR.clearTrample(); const pts = []; G.cam.yaw = 0.6; for (let i = 0; i < 6; i++) { T.hold('KeyW', 0.25); pts.push([p.x, p.z]); }
    let tr0 = 0, side = 0; for (const q of pts) { tr0 = Math.max(tr0, GR.trampleAt(q[0], q[1])); side = Math.max(side, GR.trampleAt(q[0] + Math.cos(0.6) * 3, q[1] - Math.sin(0.6) * 3)); }
    G.sim(20); let tr1 = 0; for (const q of pts) tr1 = Math.max(tr1, GR.trampleAt(q[0], q[1]));
    ok('人走過去草會往外倒、壓出一條路徑，旁邊的草沒事，過一陣子慢慢彈回來', tr0 > 0.6 && side < 0.05 && tr1 < tr0 * 0.4, '剛走過 ' + tr0.toFixed(2) + '、旁邊 3 m ' + side.toFixed(2) + '、20 秒後 ' + tr1.toFixed(2));
    // 路人站著、車子開過去也會壓出痕跡（車子是兩條車轍）
    GR.clearTrample(); const gx = p.x, gz = p.z, man = E.spawnNPC({ type: 'civ', state: 'idle', name: '路人', x: gx + 2, z: gz + 2, temp: true }); man.pause = 99; G.sim(0.3); const tm = GR.trampleAt(man.x, man.z); E.removeNPC(man);
    const cy = 1.0, car = E.spawnVehicle('sedan', gx - 6, gz - 4, cy); for (let i = 0; i < 60; i++) { car.x += Math.sin(cy) * 0.15; car.z += Math.cos(cy) * 0.15; car.speed = 0; G.tick(1 / 60); Input.endFrame(); }
    const bx = car.x - Math.sin(cy) * 4, bz = car.z - Math.cos(cy) * 4, rx = Math.cos(cy), rz = -Math.sin(cy), w = car.spec.wid * 0.42, tL = GR.trampleAt(bx + rx * w, bz + rz * w), tR = GR.trampleAt(bx - rx * w, bz - rz * w), tC = GR.trampleAt(bx, bz); E.removeVeh(car);
    ok('路人站的地方、車子開過的兩條車轍，草都會被壓下去', tm > 0.5 && tL > 0.5 && tR > 0.5 && tC < 0.3, '路人 ' + tm.toFixed(2) + '、車轍 ' + tL.toFixed(2) + '／' + tR.toFixed(2) + '、兩輪中間 ' + tC.toFixed(2));
    // 風：平常微風，颱風時草大幅擺動（shader 讀 G.wind）
    let w0 = 0; for (let i = 0; i < 8; i++) { G.sim(0.25); w0 = Math.max(w0, GR.U.uWind.value.z); }
    G.weather.set('typhoon'); let w1 = 0; for (let i = 0; i < 24; i++) { G.sim(0.25); w1 = Math.max(w1, GR.U.uWind.value.z); } G.weather.set('clear'); G.sim(0.5);
    ok('草會隨風擺動，颱風時風速大、草大幅倒伏', w0 > 0.5 && w0 < 8 && w1 > 14, '平常 ' + w0.toFixed(1) + ' m/s、颱風 ' + w1.toFixed(1) + ' m/s');
    // 手機版降級：範圍小、草少
    const lw0 = GR.low; GR.low = false; GR.flush(); const nHi = GR.n, tc0 = G.touch.on; G.touch.on = true; GR.flush(); const nLo = GR.n; G.touch.on = tc0; GR.low = lw0; GR.flush(); /* 電腦這邊先關掉「太卡自動降級」再量（測試跑久了或視窗在背景時每格很慢，會先被降級成手機的數量） */
    ok('手機版自動降級（範圍小、草少）', nLo > 500 && nLo < nHi * 0.6, '電腦 ' + nHi + ' 根 → 手機 ' + nLo + ' 根');
    // 效能：每格更新、產生一個區塊、組合的時間
    T.tp(A.park.x + 40, A.park.z + 30); GR.prof.genMax = 0; let um = 0; for (let i = 0; i < 120; i++) { const t0 = performance.now(); GR.update(1 / 60); um = Math.max(um, performance.now() - t0); }
    ok('效能：草每格更新、產生新區塊都很快', GR.prof.upd < 1.5 && GR.prof.genMax < 8 && GR.prof.asm < 4, '每格平均 ' + GR.prof.upd.toFixed(2) + ' ms、最久 ' + um.toFixed(1) + ' ms、一個區塊最久 ' + GR.prof.genMax.toFixed(1) + ' ms、組合 ' + GR.prof.asm.toFixed(1) + ' ms');
    } finally { if (G.weather) G.weather.set('clear'); GR.clearTrample(); }
  }

  // 20. 跑車：雷鋒超跑、長征 GT、風箏敞篷、蠻牛肌肉車、疾風改裝車、流光電動超跑
  { const MD = G.models, NT = E.N_TRAFFIC, NC = E.N_CIV, SP = MD.SPORTS || [];
    try {
    // 模型：近看細緻、遠處簡化，每種輪框不一樣
    const vc = {}, styles = {}; let lodOK = true; for (const t of SP) { const o = {}, c = MD.sportPaint(t, o), hi = MD.vehGeo(t, c, o).attributes.position.count, lo = MD.vehGeo(t, c, Object.assign({ lod: 1 }, o)).attributes.position.count; vc[t] = hi; if (lo > hi * 0.7) lodOK = false; styles[MD.sportRim(t)] = 1; }
    ok('六種原創跑車都有細緻模型（遠處換簡化版），輪框各不相同', SP.length >= 6 && SP.every(t => vc[t] > 6000) && lodOK && Object.keys(styles).length >= 6, SP.map(t => MD.sportName(t) + ' ' + Math.round(vc[t] / 1000) + 'k').join('、') + ' 頂點');
    // 車流裡有跑車：在清空的路上連續產生 600 台車來算比例（只看路上那幾十台太少，運氣差時會差很多），再確認路上真的看得到
    const draws = (x, z, hour) => { fresh(); E.N_TRAFFIC = 0; T.tp(x, z); G.clock = hour; for (const v of G.vehicles.slice()) if (v.ai && !v.ai.police && !v.keep && !v.mission) E.removeVeh(v); let n = 0, s = 0; const ks = {}; for (let k = 0; k < 600; k++) { const v = E.spawnTraffic(0); if (!v) continue; n++; if (v.spec.sport || v.type === 'sports') { s++; ks[v.spec.name] = 1; } E.removeVeh(v); } return { r: s / Math.max(1, n), n, ks: Object.keys(ks) }; };
    const day = draws(ST.x, ST.z, 14), sg = draws(SG.cx, SG.cz, 22);
    E.N_TRAFFIC = NT; T.tp(ST.x, ST.z); G.clock = 14; E.repopulate(); let seen = 0, tot = 0; for (let k = 0; k < 4; k++) { G.sim(5); G.clock = 14; for (const v of G.vehicles) if (v.ai && !v.ai.police) { tot++; if (v.spec.sport || v.type === 'sports') seen++; } }
    ok('車流裡大約一成是跑車，晚上 SOGO 附近更多', day.r > 0.05 && day.r < 0.16 && sg.r > day.r && sg.r < 0.3 && seen > 0, '新產生的車：白天車站 ' + (day.r * 100).toFixed(1) + '%（' + day.n + ' 台）、晚上 SOGO ' + (sg.r * 100).toFixed(1) + '%（' + sg.ks.join('、') + '）；車站路上實際 ' + Math.round(seen / Math.max(1, tot) * 100) + '%');
    // 開起來不一樣：加速、極速、轉彎
    let road = null; for (const e of W.edges) { if (e.c > 4 || e.len < 260 || e.o) continue; const a0 = W.edgePt(e, 0, 0), a1 = W.edgePt(e, e.len, 0); if (U.dist(a0.x, a0.z, a1.x, a1.z) > e.len * 0.985 && U.dist(a0.x, a0.z, ST.x, ST.z) < 2500) { road = e; break; } }
    const drive = (type, analog) => {
      fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; const q = W.edgePt(road, 20, 0), yaw = Math.atan2(q.dx, q.dz); T.tp(q.x, q.z); clearAround(q.x, q.z, 300); G.god = true;
      const v = E.spawnVehicle(type, q.x, q.z, yaw, { fuel: 1 }); T.place(v, q.x, q.z, yaw); p.x = v.x + Math.cos(yaw) * 2.4; p.z = v.z - Math.sin(yaw) * 2.4; T.tap('KeyF'); const inV = p.veh === v;
      let t = 0; Input.keys.KeyW = true; while (v.speed < 27.8 && t < 20) { G.sim(1 / 30); t += 1 / 30; } const t100 = t; let vmax = v.speed; for (let i = 0; i < 60; i++) { G.sim(1 / 30); vmax = Math.max(vmax, v.speed); } Input.keys.KeyW = false;
      Input.keys.KeyS = true; t = 0; while (v.speed > 19.4 && t < 10) { G.sim(1 / 30); t += 1 / 30; } Input.keys.KeyS = false; let slip = 0;
      if (analog) Input.axis = { x: 0.8, y: -0.3, on: true }; else Input.keys.KeyD = true; for (let i = 0; i < 30; i++) { G.sim(1 / 30); slip = Math.max(slip, Math.abs(U.angDiff(v.yaw, v.vdir))); } Input.keys.KeyD = false; Input.axis = { x: 0, y: 0, on: false };
      G.exitVehicle(true); E.removeVeh(v); return { inV, t100, vmax, slip };
    };
    const base = drive('sedan'), dv = {}; for (const t of SP) dv[t] = drive(t);
    const t100s = SP.map(t => dv[t].t100.toFixed(1)), distinct = new Set(t100s).size;
    ok('玩家開跑車：每種的加速、極速都比一般車強而且各不相同（F 上車）', SP.every(t => dv[t].inV && dv[t].t100 < base.t100 * 0.6 && dv[t].vmax > base.vmax * 1.15) && distinct >= 4,
      '0→100 公里：轎車 ' + base.t100.toFixed(1) + ' 秒；' + SP.map(t => MD.sportName(t).slice(0, 2) + ' ' + dv[t].t100.toFixed(1)).join('、'));
    const m1 = drive('muscle', true), s1 = drive('super', true);
    ok('手機搖桿開跑車也好控制（抓地輔助）；鍵盤開肌肉車比超跑容易甩尾', m1.slip < 0.07 && s1.slip < 0.07 && dv.muscle.slip > dv.super.slip, '搖桿側滑 ' + (m1.slip * 57.3).toFixed(1) + '°／' + (s1.slip * 57.3).toFixed(1) + '°；鍵盤 肌肉車 ' + (dv.muscle.slip * 57.3).toFixed(1) + '°、超跑 ' + (dv.super.slip * 57.3).toFixed(1) + '°');
    // 可以搶路上的跑車；引擎聲換成那台車的音色
    fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; { const q = W.edgePt(road, 120, 0); T.tp(q.x, q.z); clearAround(q.x, q.z, 200); }
    const off = Math.max(1.4, Math.min(road.w / 4, 3.4)), q2 = W.edgePt(road, 130, off), av = E.spawnVehicle('tuner', q2.x, q2.z, Math.atan2(q2.dx, q2.dz), { fuel: 1 }); av.ai = { e: road, fwd: true, s: 130, off, cruise: 0.01, next: null, stuck: 0, mode: 'lane' }; G.sim(0.3);
    const n0 = G.npcs.length; T.tp(av.x + Math.cos(av.yaw) * 2.3, av.z - Math.sin(av.yaw) * 2.3); G.sim(0.1); const pr = UI._c._p || ''; T.tap('KeyF'); const stolen = p.veh === av && G.npcs.length > n0;
    let wave = '（沒有音效裝置，略過）'; try { Sfx.init(); if (Sfx.ctx && Sfx.eo) { Sfx.engine(true, 0.5, false); const w1 = Sfx.eo.type; G.exitVehicle(true); Sfx.engine(false, 0); wave = w1 + '→' + Sfx.eo.type; } } catch (e2) { wave = '（' + e2.message + '）'; }
    ok('可以搶路上的跑車，引擎聲換成那台車的音色', /搶疾風/.test(pr) && stolen && (wave[0] === '（' || wave === 'square→sawtooth'), pr.replace('[F] ', '') + '　音色 ' + wave);
    if (p.veh) G.exitVehicle(true); E.removeVeh(av);
    } finally { E.N_TRAFFIC = NT; E.N_CIV = NC; Input.keys.KeyW = Input.keys.KeyS = Input.keys.KeyD = false; Input.axis = { x: 0, y: 0, on: false }; G.god = false; if (p.veh) G.exitVehicle(true); G.clock = 15; T.tp(ST.x, ST.z); E.repopulate(); }
  }

  // 12. 角色與存檔（第 9 格）
  fresh(); const keep = { char: p.char, pname: p.pname, look: p.look };
  const ch = G.CHARS[2]; G.newGame(ch, '測試員', 9); TestKit(); const s9 = G.readSlot(9);
  ok('選角色開新遊戲', p.char === ch.id && p.pname === '測試員' && p.armor === 100 && p.money === ch.money && W.areaName(p.x, p.z) === '三坑老街', ch.name + '・' + p.pname);
  ok('新遊戲寫入存檔格', !!s9 && s9.pname === '測試員' && s9.meta.area === '三坑老街');
  T.tp(SG.cx, SG.cz); p.money = 7777; G.save(); T.tp(ST.x, ST.z); p.money = 1;
  G.loadSlot(9); TestKit();
  ok('讀檔：位置、錢、角色、名字都還原', U.dist(p.x, p.z, SG.cx, SG.cz) < 2 && p.money === 7777 && p.char === ch.id && p.pname === '測試員', W.areaName(p.x, p.z) + ' $' + p.money);
  G.deleteSlot(9); ok('刪除存檔格', !G.readSlot(9));
  G.slot = slot0; if (keep.char && G.charOf(keep.char)) G.applyChar(G.charOf(keep.char)); p.pname = keep.pname; if (keep.look) { p.look = keep.look; E.relook(p.h, p.look); }
  // 15. 爬車頂、寺廟拜拜、店家能進去、店外桌椅坐下用餐、颱風
  { fresh(); G.clock = 12; T.tp(ST.x, ST.z, 0); G.sim(0.2); let spot = null; for (let r = 6; r < 40 && !spot; r += 3) for (let a = 0; a < 6.28 && !spot; a += 0.5) { const x = ST.x + Math.cos(a) * r, z = ST.z + Math.sin(a) * r; if (!W.hitsSolid(x, z, 4) && !W.onRoad(x, z)) spot = [x, z]; }
    if (spot) T.tp(spot[0], spot[1], 0); clearAround(p.x, p.z, 15); for (const v of G.vehicles.slice()) if (v !== p.veh && U.dist(v.x, v.z, p.x, p.z) < 15) E.removeVeh(v); G.sim(0.2);
    const car = E.spawnVehicle('sedan', p.x + Math.sin(p.yaw) * 1.55, p.z + Math.cos(p.yaw) * 1.55, p.yaw + Math.PI / 2, { fuel: 1 }); car.ai = null; car.speed = 0; G.sim(0.1);
    p.yaw = Math.atan2(car.x - p.x, car.z - p.z); T.tap('Space'); G.sim(1.2); const onTop = p.onVeh === car && p.y - car.y > 1.3, h = p.y - car.y;
    const c0 = [car.x, car.z]; for (let i = 0; i < 90; i++) { car.speed = 4; G.sim(1 / 60); } const rode = p.onVeh === car && U.dist(car.x, car.z, c0[0], c0[1]) > 3 && U.dist(p.x, p.z, car.x, car.z) < 2.4;
    ok('面向車子按跳會爬上車頂，車子開動時人站在車頂跟著走', onTop && rode, '車頂高 ' + h.toFixed(2) + ' m');
    car.speed = 0; p.onVeh = null; E.removeVeh(car); }
  { fresh(); T.tp(A.temple.cx || A.temple.x, A.temple.cz || A.temple.z, 0); W.ensure(p.x, p.z); G.sim(0.3); const rm = W.rooms.filter(r => r.type === 'temple' && r.pray).sort((a, c) => U.dist(a.x, a.z, p.x, p.z) - U.dist(c.x, c.z, p.x, p.z))[0];
    let ok2 = false, info = '找不到正殿';
    if (rm) { p.money = 500; p.luckDay = -1; T.tp(rm.pray.x, rm.pray.z, rm.pray.yaw); G.sim(0.2); const pr = UI._c._p || ''; T.tap('KeyE'); const mn = !!UI.M; T.tap('Digit1'); const st = !!p.pray; G.sim(8); ok2 = /拜拜/.test(pr) && mn && st && !p.pray && p.luckDay === G.day && p.money === 470 && G.life.burning.length > 0; info = rm.name + ' $' + p.money; }
    ok('走進廟的正殿，買香拿著拜三拜、插進香爐，今天運氣變好', ok2, info); UI.closeAll(); }
  { const S = W.shopStat, pct = S.room / Math.max(1, S.room + S.closed + S.flat); ok('八成以上的店家可以走進去', pct >= 0.8, Math.round(pct * 100) + '%（能進去 ' + S.room + '、鐵捲門 ' + S.closed + '、只有招牌 ' + S.flat + '）'); }
  { fresh(); G.clock = 12; T.tp(ST.x, ST.z, 0); G.sim(0.2); let best = null, bd = 1e9;
    for (const r of W.rooms.filter(r => /eatery|breakfast/.test(r.type))) { const se = W.seats.find(q => !W.roomAt(q.x, q.z) && U.dist(q.x, q.z, r.x, r.z) < 7); if (!se) continue; const d = U.dist(r.x, r.z, p.x, p.z); if (d < bd) { bd = d; best = { r, se }; } }
    let ok3 = false, info = '附近找不到門口有桌椅的小吃店';
    if (best) { p.money = 2000; p.food = 40; UI.closeAll(); T.tp(best.r.x, best.r.z, 0); G.sim(0.1); T.tap('KeyE'); T.tap('Digit1'); UI.closeAll(); const c = G.meal.carry, nm = c && c.name;
      T.tp(best.se.x + Math.sin(best.se.yaw + Math.PI) * 0.5, best.se.z + Math.cos(best.se.yaw + Math.PI) * 0.5, best.se.yaw); G.sim(0.1); const pr = UI._c._p || ''; T.tap('KeyE'); const sat = !!p.sit, onTable = c && c.table && c.prop.visible; G.sim(11);
      const done = c && c.done; T.tap('KeyE'); G.sim(0.1); ok3 = !!nm && /坐下來吃/.test(pr) && sat && onTable && done && !p.sit && !G.meal.carry; info = (nm || '沒買到') + '　' + best.r.name; }
    ok('買了吃的拿在手上，到店門口的桌椅按 E 坐下，食物放到桌上吃完再站起來', ok3, info); G.meal.drop(); }
  { fresh(); G.weather.set('typhoon'); let wmax = 0; for (let i = 0; i < 32; i++) { G.sim(0.25); wmax = Math.max(wmax, G.wind.s); } const ty = G.weather.type === 'typhoon' && G.rain > 0.95 && wmax > 8; G.weather.set('clear'); G.sim(8); const clr = G.rain < 0.1 && G.wind.s < 6;
    ok('颱風：強風豪雨、雨停之後風也停', ty && clr, '颱風風速最高約 ' + Math.round(wmax) + ' m/s，雨停後 ' + Math.round(G.wind.s) + ' m/s'); G.raining = false; G.rain = 0; G.wT = 9999; }
  // 18. 人物不穿過房子和停著的車、隔著牆看不到、路燈電線桿不在車道上、夜市不進車、街景（圍牆草地樹）、翻牆蹲下坐地躺下跳舞
  { fresh(); G.clock = 18; T.tp(ST.x, ST.z, 0); G.sim(8); let n = 0, inV = 0, inB = 0;
    for (let k = 0; k < 60; k++) { G.sim(0.1); for (const q of G.npcs) { if (q.hp <= 0 || q.air || q.indoor || q.removed || U.dist(q.x, q.z, p.x, p.z) > 110) continue; n++; if (W.hitsSolid(q.x, q.z, 0.12)) inB++;
      for (const v of G.vehicles) { const dx = q.x - v.x, dz = q.z - v.z; if (dx * dx + dz * dz > 120) continue; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); if (Math.abs(dx * fx + dz * fz) < v.spec.len / 2 - 0.15 && Math.abs(-dx * fz + dz * fx) < v.spec.wid / 2 - 0.15) { inV++; break; } } } }
    ok('路人不會穿進房子、也不會穿過停著的車（並肩走、等紅燈時也一樣）', n > 500 && inB <= 2 && inV <= 2, n + ' 次取樣：穿進房子 ' + inB + '、在車身裡 ' + inV); }
  { let bad = 0, all = 0; for (const c of W.colliders) { if (!c.thin) continue; all++; if (W.onRoad((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)) bad++; }
    ok('路燈、電線桿、號誌桿、騎樓柱、站牌、樹都不會立在車道上', all > 200 && bad === 0, all + ' 根裡有 ' + bad + ' 根在車道上'); }
  { fresh(); G.clock = 13; let ok2 = false, info = '找不到門口看得進去的民宅', tried = 0;
    const rms = W.rooms.filter(r => r.type === 'home' && r.dx !== undefined).sort((a, c) => U.dist(a.x, a.z, ST.x, ST.z) - U.dist(c.x, c.z, ST.x, ST.z)).slice(0, 8);
    const mk = (x, z) => { const q = E.spawnNPC({ type: 'civ', persona: E.PERSONAS[2], name: '測試路人', x, z, state: 'idle', trait: 'timid' }); q.pause = 99; q.aw = {}; q.seeT = 0; return q; };
    for (const rm of rms) { // 門口外面要真的看得到屋裡（門前沒有東西擋住），側邊、後面要隔著牆
      T.tp(rm.x, rm.z, 0); W.ensure(p.x, p.z); G.sim(0.3); if (p.room !== rm) continue;
      const fx = rm.dx - rm.x, fz = rm.dz - rm.z, fl = Math.hypot(fx, fz) || 1, nx = fx / fl, nz = fz / fl, ax = rm.dx + nx * 2.5, az = rm.dz + nz * 2.5, bx = p.x - nz * 3.2, bz = p.z + nx * 3.2, cx = p.x - nx * 4, cz = p.z - nz * 4;
      if (W.segHit(ax, az, p.x, p.z) || W.hitsSolid(ax, az, 0.3) || !W.segHit(bx, bz, p.x, p.z) || !W.segHit(cx, cz, p.x, p.z)) continue; tried++;
      for (const q of G.npcs.slice()) if (q.type !== 'cop' && !q.keeper && U.dist(q.x, q.z, p.x, p.z) < 25) E.removeNPC(q); // 附近其他路人先請走，免得互相干擾
      p.weapons.pistol = true; p.ammo.pistol = 20; G.setWeapon('pistol'); const A = mk(ax, az), B = mk(bx, bz), C = mk(cx, cz); G.sim(2.5);
      ok2 = A.aw.gun !== undefined && B.aw.gun === undefined && C.aw.gun === undefined; info = rm.name + '：門口看得到：' + (A.aw.gun !== undefined) + '，隔著側牆：' + (B.aw.gun !== undefined) + '，隔著後牆：' + (C.aw.gun !== undefined);
      for (const q of [A, B, C]) E.removeNPC(q); G.setWeapon('fist'); break; }
    ok('房子之間有隔間：在屋裡拿槍，隔壁、屋後的路人看不到；從門口看得到的才會嚇跑', ok2, info); }
  { const ed = W.edges.filter(e => e.market); let ok3 = ed.length > 0, info = ed.length + ' 段夜市路';
    if (ok3) { fresh(); G.clock = 20; const q = W.edgePt(ed[0], ed[0].len / 2, 0); T.tp(q.x + 3, q.z + 3, 0); G.sim(1); let on = 0, near = 0; const st = W.colliders.filter(c => !c.thin && c.h === 1.1 && U.dist((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, p.x, p.z) < 200);
      for (let k = 0; k < 60; k++) { G.sim(0.5); for (const v of G.vehicles) { if (!v.ai || v.dead || U.dist(v.x, v.z, p.x, p.z) > 200) continue; if (v.ai.e && v.ai.e.market) on++; for (const c of st) if (U.dist((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, v.x, v.z) < v.spec.wid / 2 + 0.5) { near++; break; } } }
      ok3 = on === 0 && near === 0; info += '，30 秒內車子開進夜市 ' + on + ' 次、卡到攤子 ' + near + ' 次，攤子 ' + st.length + ' 個'; }
    ok('夜市是行人徒步區：車子不會開進去卡在攤子裡', ok3, info); }
  { const S = W.decoStat || {}, wl = Math.round((S.wall_school || 0) + (S.wall_lot || 0) + (S.wall_site || 0) + (S.wall_factory || 0) + (S.wall_temple || 0) + (S.wall_hospital || 0) + (S.wall_rail || 0)), lots = (S.lot_grass || 0) + (S.lot_shade || 0) + (S.lot_lot || 0) + (S.lot_farm || 0) + (S.lot_pots || 0), props = (S.hydrant || 0) + (S.bins || 0) + (S.powerBox || 0) + (S.planter || 0) + (S.bollards || 0) + (S.works || 0);
    ok('街景：學校、工地、廟、空地有圍牆，空地有草地、樹、菜園，路邊有消防栓、垃圾桶、變電箱、花台', wl > 1000 && lots > 200 && props > 100 && (S.tree || 0) > 50, '圍牆 ' + wl + ' m、空地 ' + lots + ' 格、路邊物件 ' + props + ' 個、樹 ' + (S.tree || 0) + ' 棵'); }
  { fresh(); G.clock = 13; T.tp(ST.x, ST.z, 0); G.sim(0.3); let spot = null; for (let r = 6; r < 60 && !spot; r += 3) for (let a = 0; a < 6.28 && !spot; a += 0.4) { const x = ST.x + Math.cos(a) * r, z = ST.z + Math.sin(a) * r; if (!W.blocked(x, z, 3) && !W.onRoad(x, z)) spot = [x, z]; }
    T.tp(spot[0], spot[1], 0); G.sim(0.2); T.tap('KeyC'); const x0 = p.x, z0 = p.z; T.hold('KeyW', 1.0); const cd = Math.hypot(p.x - x0, p.z - z0), crouchOK = p.crouch && cd > 1.5 && cd < 2.4 && p.h.pv[3] < -0.3; T.tap('KeyC'); G.sim(0.2);
    G.startAct('sitf'); G.sim(0.8); const sitOK = p.act === 'sitf' && p.h.pv[3] < -0.6; T.hold('KeyW', 0.1); const sitStop = !p.act;
    G.startAct('lie'); G.sim(0.8); const lieOK = p.act === 'lie' && p.h.g.rotation.x < -1.4; T.tap('KeyE'); G.sim(0.1); const lieStop = !p.act && Math.abs(p.h.g.rotation.x) < 0.01;
    G.startAct('dance', 0); G.sim(0.5); const a1 = p.h.pv[4]; G.sim(0.2); const danceOK = p.act === 'dance' && Math.abs(p.h.pv[4] - a1) > 0.02; G.stopAct(); G.sim(0.1);
    ok('蹲下（C）走得慢、身體壓低；動作選單（X）：坐在地上、躺下、跳舞，走路或按 E 就起來', crouchOK && sitOK && sitStop && lieOK && lieStop && danceOK, '蹲走 1 秒 ' + cd.toFixed(1) + ' m'); }
  { fresh(); G.clock = 13; const walls = []; W.eachPoly(ST.x - 300, ST.z - 300, ST.x + 300, ST.z + 300, (poly, h, o) => { if (o && o.p && Math.abs(h - 1.7) < 0.01 && poly.length === 8) walls.push(poly); }); let res = null;
    for (const w of walls.slice(0, 80)) { const ax = (w[0] + w[6]) / 2, az = (w[1] + w[7]) / 2, bx = (w[2] + w[4]) / 2, bz = (w[3] + w[5]) / 2, L = Math.hypot(bx - ax, bz - az); if (L < 2.5) continue; const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (const sd of [1, -1]) { const sx = mx + nx * sd * 0.75, sz = mz + nz * sd * 0.75; if (W.blocked(sx, sz, 0.4)) continue; const yw = Math.atan2(-nx * sd, -nz * sd); T.tp(sx, sz, yw); p.yaw = yw; G.cam.yaw = yw; G.sim(0.1); T.tap('Space'); const v0 = !!p.vault; G.sim(1.4); if (v0) { res = { side: ((p.x - mx) * nx + (p.z - mz) * nz) * sd, y: p.y - W.groundY(p.x, p.z), stuck: W.blocked(p.x, p.z, 0.38) }; break; } }
      if (res) break; }
    ok('面對矮牆（1.6 m 圍牆）按跳會翻過去，落在牆的另一邊', !!res && res.side < -0.3 && Math.abs(res.y) < 0.05 && !res.stuck, res ? '翻過去後在另一邊 ' + (-res.side).toFixed(2) + ' m' : '附近 ' + walls.length + ' 段圍牆都翻不過去'); }
  { fresh(); G.clock = 13; const over = (cx, cz, h) => { const walls = []; W.eachPoly(cx - 260, cz - 260, cx + 260, cz + 260, (poly, hh, o) => { if (o && o.p && Math.abs(hh - h) < 0.01 && poly.length === 8) walls.push(poly); });
      for (const w of walls.slice(0, 60)) { const ax = (w[0] + w[6]) / 2, az = (w[1] + w[7]) / 2, bx = (w[2] + w[4]) / 2, bz = (w[3] + w[5]) / 2, L = Math.hypot(bx - ax, bz - az); if (L < 0.5) continue; const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (const sd of [1, -1]) { const sx = mx + nx * sd * 0.8, sz = mz + nz * sd * 0.8; T.tp(sx, sz, 0); G.sim(0.1); if (W.blocked(sx, sz, 0.4)) continue; const yw = Math.atan2(-nx * sd, -nz * sd); p.yaw = yw; G.cam.yaw = yw; G.sim(0.05); T.tap('Space'); if (!p.vault) continue;
          const k = p.vault.kind; let peak = p.y; while (p.vault) { G.sim(1 / 30); peak = Math.max(peak, p.y); } G.sim(0.5); return { k, side: ((p.x - mx) * nx + (p.z - mz) * nz) * sd, ground: Math.abs(p.y - W.groundY(p.x, p.z)) < 0.05, stuck: W.blocked(p.x, p.z, 0.38), peak: peak - W.groundY(p.x, p.z) }; } }
      return null; };
    T.tp(ST.x, ST.z, 0); G.sim(0.3); const r1 = over(ST.x, ST.z, 1.0), r2 = over(ST.x, ST.z, 1.7); const A2 = W.anchors.ware; let r3 = null; if (A2) { T.tp(A2.cx, A2.cz, 0); G.sim(0.3); r3 = over(A2.cx, A2.cz, 2.7); }
    const good = r => r && r.side < -0.3 && r.ground && !r.stuck;
    ok('翻牆、爬牆分三種：1 m 的垃圾桶單手撐住側翻過去、1.7 m 的圍牆雙手撐上去跨過、2.7 m 的工廠高牆跳起來抓牆頭爬上去再跳下', good(r1) && r1.k === 1 && good(r2) && r2.k === 2 && good(r3) && r3.k === 3 && r3.peak > 2.6,
      [r1, r2, r3].map(r => r ? '種類 ' + r.k + '、最高 ' + r.peak.toFixed(1) + ' m、落在另一邊 ' + (-r.side).toFixed(2) + ' m' : '找不到').join('；')); }
  { fresh(); G.clock = 15; const tg = W.spot('hospital'); T.tp(ST.x, ST.z, 0); G.sim(0.3); G.waypoint = { x: tg.x, z: tg.z, name: '測試' }; let worst = 1;
    for (const yw of [0, 1.57, 3.14, -1.57]) { p.yaw = yw; G.cam.yaw = yw; G.sim(0.4); const A = G.nav.arrow, r = G.nav.route; if (!A || !r) { worst = -9; break; } const m = A.children[1], pos = m.geometry.attributes.position; let bz = -1e9, bv = null; for (let q = 0; q < pos.count; q++) if (pos.getZ(q) > bz) { bz = pos.getZ(q); bv = new THREE.Vector3(pos.getX(q), pos.getY(q), pos.getZ(q)); }
      A.updateMatrixWorld(true); const tip = m.localToWorld(bv), c = new THREE.Vector3(); A.getWorldPosition(c); const pts = r.pts; let bi = 0, bd = 1e18; for (let q = 0; q < pts.length; q += 2) { const d = (pts[q] - p.x) ** 2 + (pts[q + 1] - p.z) ** 2; if (d < bd) { bd = d; bi = q; } } let k = bi, acc = 0; while (k + 3 < pts.length && acc < 15) { acc += Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]); k += 2; }
      const tx = tip.x - c.x, tz = tip.z - c.z, rx = pts[k] - p.x, rz = pts[k + 1] - p.z; worst = Math.min(worst, (tx * rx + tz * rz) / (Math.hypot(tx, tz) * Math.hypot(rx, rz) || 1)); }
    G.waypoint = null; ok('導航：地上的黃色箭頭指向黃色路線要走的方向（不是相反）', worst > 0.8, '箭頭和路線同方向的程度（1 是完全同方向）最差 ' + worst.toFixed(2)); }
  { fresh(); G.clock = 15; let spot = null; for (let r = 6; r < 60 && !spot; r += 3) for (let a = 0; a < 6.28 && !spot; a += 0.4) { const x = ST.x + Math.cos(a) * r, z = ST.z + Math.sin(a) * r; if (!W.blocked(x, z, 3) && !W.onRoad(x, z)) spot = [x, z]; }
    T.tp(spot[0], spot[1], 0.6); G.sim(0.5); p.items.paper = 0; p.energy = 15; G.life.trySleep(); const kind = p.skip && p.skip.kind;
    while (p.skip && p.skip.t < 1.3) G.sim(1 / 30); const sat = p.h.g.visible && p.h.pv[3] < -0.55 && Math.abs(p.h.g.rotation.x) < 0.2 && UI.fadeA < 0.3;
    while (p.skip && p.skip.t < 3.3) G.sim(1 / 30); const flat = (p.sleepA || 0) > 1.3; let k5 = 0; while (p.skip && k5++ < 400) G.sim(0.05); G.sim(0.6);
    const up = !p.skip && !G.busy && Math.abs(p.h.g.rotation.x) < 0.05 && p.h.pv[3] > -0.2;
    ok('睡在地上：先慢慢蹲下、坐下、往後躺平，躺好才變暗；醒來再慢慢坐起來、站起來（不是直接倒地）', kind === 'street' && sat && flat && up, '坐下時畫面還亮 ' + sat + '、躺平 ' + flat + '、起來 ' + up); }
  { fresh(); G.clock = 12; G.raining = false; G.rain = 0; let best = null; for (const e of W.edges) { if (e.c > 4 || e.len < 260 || e.market || e.mw) continue; /* 國道是高架，不能從地面開上去 */ const a = W.edgePt(e, 20, 0), b = W.edgePt(e, e.len - 20, 0); if (Math.hypot(b.x - a.x, b.z - a.z) / (e.len - 40) > 0.995 && (!best || e.len > best.len)) best = e; }
    const KK = Input.keys, ang = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }, q0 = W.edgePt(best, 30, 0), yaw = Math.atan2(q0.dx, q0.dz);
    const stick = (x, y) => { KK.KeyW = y < -0.32; KK.KeyS = y > 0.32; KK.KeyA = x < -0.32; KK.KeyD = x > 0.32; Input.axis = { x, y, on: true }; };
    const drive = (kmh) => { if (p.veh) G.exitVehicle(true); T.tp(q0.x, q0.z, 0); G.sim(0.2); for (const o of G.vehicles.slice()) if (U.dist(o.x, o.z, q0.x, q0.z) < 400) E.removeVeh(o); const v = E.spawnVehicle('sedan', q0.x, q0.z, yaw, { fuel: 1 }); v.ai = null; T.tp(v.x + Math.cos(yaw) * 2.2, v.z - Math.sin(yaw) * 2.2, yaw); G.sim(0.1); T.tap('KeyF'); G.sim(0.1); v.speed = kmh / 3.6; v.vdir = v.yaw; return v; };
    let v = drive(78), slip = 0; const sx = v.x, sz = v.z, st = (sec, x, y) => { for (let t = 0; t < sec; t += 1 / 30) { stick(x, y); G.sim(1 / 30); slip = Math.max(slip, Math.abs(ang(v.vdir, v.yaw))); } };
    st(1.2, 0.45, -0.85); st(1.2, -0.45, -0.85); st(1.0, 0.05, -0.85); const off = Math.abs(-(v.x - sx) * q0.dz + (v.z - sz) * q0.dx), herr = Math.abs(ang(v.yaw, yaw)) * 57.3, inCar = p.veh === v; G.exitVehicle(true); E.removeVeh(v);
    v = drive(30); const y0 = v.yaw; let t90 = 9; for (let t = 0; t < 2.5; t += 1 / 30) { stick(0.95, -0.35); G.sim(1 / 30); if (t90 === 9 && Math.abs(ang(v.yaw, y0)) > Math.PI / 2) t90 = t; }
    stick(0, 0); Input.axis = null; KK.KeyW = KK.KeyS = KK.KeyA = KK.KeyD = false; G.exitVehicle(true); E.removeVeh(v);
    ok('手機搖桿開車：推多少轉多少、高速換車道不會打滑飄移，路口推到底轉得過去', inCar && slip * 57.3 < 2 && herr < 5 && off > 2 && off < 9 && t90 < 2.2, '時速 78 換車道：橫移 ' + off.toFixed(1) + ' m、車頭偏 ' + herr.toFixed(1) + '°、側滑最大 ' + (slip * 57.3).toFixed(1) + '°；時速 30 轉 90° 要 ' + t90.toFixed(1) + ' 秒'); }
  // 19. 闖關任務（永福宮前的任務仲介阿德，十關：護送、搜尋、載人、打倒…）
  { fresh(); const QL = MS.quests || [], QG = MS.questGiver; const d0 = { ...MS.done }; for (const d of QL) delete MS.done[d.id]; let info = '', ok1 = false;
    if (QG && QL.length === 10) { T.tp(QG.x + 1.4, QG.z, 0); G.sim(0.2); const pr = UI._c._p || ''; T.tap('KeyE'); const m = UI.M, items = m ? m.items.map(it => it.label) : []; const note = m ? String(m.o.note) : ''; UI.closeAll();
      ok1 = /阿德/.test(pr) && items.length === 1 && /第 1 關/.test(items[0]) && (note.match(/🔒/g) || []).length === 9; info = items.join('、'); }
    ok('闖關任務：永福宮前找任務仲介阿德，看板列出十關，一開始只能挑第 1 關', ok1, info);
    const run = (k) => { UI.closeAll(); if (MS.active) MS.fail('reset', true); T.reset(); MS.start(QL[k]); if (QL[k].start) QL[k].start(MS.ctx); return MS.ctx; }, stepTo = () => { const s = MS.active.steps[MS.idx]; T.tp(s.x, s.z, 0); G.sim(0.4); };
    // 第 1 關：找到阿嬤、陪她走回家
    let c = run(0), m0 = p.money; stepTo(); T.tp(c.ama.x + 1.6, c.ama.z, 0); G.sim(0.4); const met = MS.idx === 2 && c.ama.state === 'follow'; const dd = c.dest;
    T.tp(dd.x + 1.2, dd.z, 0); G.sim(2.0); ok('第 1 關（幫助）：找到迷路的阿嬤，她會跟著你走，陪她走到家門口就過關', met && !!MS.done.q1 && p.money - m0 === 600 && MS.avail(QL[1]), '過關 ' + !!MS.done.q1 + '、獎金 $' + (p.money - m0));
    // 第 2 關：搜尋（遠處看不到、提示會變），找到再還給失主
    c = run(1); stepTo(); T.tp(c.owner.x + 1.6, c.owner.z, 0); G.sim(0.4); const pk = c.find, ring = !!(c.rings && c.rings.length); T.tp(pk.x + 40, pk.z, 0); G.sim(0.3); const far = String(UI._c.objective || ''), hidFar = !pk.g.visible;
    T.tp(pk.x + 5, pk.z, 0); G.sim(0.3); const near = String(UI._c.objective || ''), seen = pk.g.visible; T.tp(pk.x, pk.z, 0); G.sim(0.3); const got = pk.taken; T.tp(c.owner.x + 1.6, c.owner.z, 0); G.sim(0.5);
    ok('第 2 關（找東西）：只給紫色範圍，遠處看不到東西、越近提示越明確，找到皮夾還給失主', ring && hidFar && seen && /還很遠|有點近/.test(far) && /很近|就在附近/.test(near) && got && !!MS.done.q2, far.replace(/.*（/, '（') + ' → ' + near.replace(/.*（/, '（'));
    // 第 4 關：載人送醫
    c = run(3); stepTo(); const sk = c.sick, lying = sk.state === 'down', v = E.spawnVehicle('sedan', sk.x + 3, sk.z, 0, { fuel: 1 }); v.ai = null; c.vehs.push(v); T.tp(v.x + 2.2, v.z, 0); G.sim(0.1); T.tap('KeyF'); G.sim(0.1);
    v.x = sk.x + 2.5; v.z = sk.z; v.speed = 0; G.sim(0.4); const boarded = !!c.aboard && sk.removed; const hs = MS.active && MS.active.steps[MS.idx]; const timed = MS.timer > 20; if (hs) { v.x = hs.x; v.z = hs.z; v.speed = 0; G.sim(0.5); }
    const thanks = G.npcs.some(n => !n.removed && n.name === '中暑的大叔' && U.dist(n.x, n.z, p.x, p.z) < 8); if (p.veh) G.exitVehicle(true);
    ok('第 4 關（幫助）：開車停到昏倒的大叔旁邊他會上車，限時內送到國軍桃園總醫院就過關', lying && boarded && timed && !!MS.done.q4 && thanks, '倒在地上 ' + lying + '、上車 ' + boarded + '、限時 ' + timed);
    // 護送的人死了：任務失敗
    c = run(0); stepTo(); T.tp(c.ama.x + 1.6, c.ama.z, 0); G.sim(0.4); E.hurtNPC(c.ama, 9999, null); G.sim(0.3); const failed = !MS.active;
    ok('護送的人死了，關卡就失敗（回去找阿德可以重來）', failed, failed ? '失敗了' : '還在進行');
    // 第 10 關：敵人散開站，不會生在玩家身上；鱷魚王 700 血
    c = run(9); G.god = true; stepTo(); const minD = Math.min(...c.targets.map(n => U.dist(n.x, n.z, p.x, p.z))), king = c.king; for (const n of c.targets) n.state = 'idle';
    ok('第 10 關（打倒）：鱷魚王和 7 個拿長槍的手下散開在溪邊空地，阿德先給步槍和防彈衣', c.targets.length === 8 && minD > 2.5 && king.hp === 700 && p.armor === 100 && p.weapons.rifle, '最近的敵人 ' + minD.toFixed(1) + ' m');
    if (MS.active) MS.fail('reset', true); G.god = false; for (const d of QL) delete MS.done[d.id]; Object.assign(MS.done, d0); }
  { fresh(); G.clock = 15; T.tp(ST.x, ST.z, 0); W.ensure(p.x, p.z); G.sim(0.3); /* 店面只有附近的區塊才有，先到車站 */ const sh = W.rooms.filter(r => r.type === 'clothes' && (!G.boutique || !G.boutique.forG || G.boutique.forG(r))).sort((a, b) => U.dist(a.x, a.z, ST.x, ST.z) - U.dist(b.x, b.z, ST.x, ST.z))[0]; // 服飾店：擺設、試穿、購買、存進外觀
    if (sh && G.boutique) { T.tp(sh.x, sh.z, 0); W.ensure(p.x, p.z); G.sim(0.3); if (!sh.fm) sh.furnish(); const v = sh.fm ? sh.fm.reduce((s, m) => s + m.geometry.attributes.position.count, 0) : 0;
      const look0 = p.look, slot = G.slot; G.slot = 0; p.money = 5000; G.roomMenu(sh); const opened = G.boutique.on; G.boutique.tab = 'b'; G.boutique.render();
      const its = document.querySelectorAll('#bqsel .bq-it'); if (its.length) its[its.length - 1].click(); const tried = p.look === look0 && !!G.boutique.sel; // 試穿不會改到存檔用的外觀
      const price = G.boutique.sel ? G.boutique.sel.price : 0; const b = document.querySelector('#bqsel .bq-buy'); if (b) b.click(); const rb = p.look.rb || {}, paid = p.money === 5000 - price && price > 0;
      G.boutique.close(); const closed = !G.boutique.on && !G.busy; G.slot = slot;
      ok('服飾店：走進去有吊衣桿、模特兒、試衣間等擺設，試穿看得到、買了才穿上、扣錢、記在外觀和衣櫃裡', opened && tried && paid && closed && G.boutique.isOn(rb, G.boutique.sel) && (p.look.ward || []).length > 0 && v > 20000, '擺設 ' + v + ' 個頂點，買了 ' + (G.boutique.sel ? G.boutique.sel.name : '?') + ' $' + price);
      p.look = look0; E.relook(p.h, p.look); } else ok('服飾店：走進去、試穿、購買', false, '找不到服飾店'); }
  { fresh(); G.clock = 15; T.tp(ST.x, ST.z, 0); W.ensure(p.x, p.z); G.sim(0.3); const BQ = G.boutique, LKm = G.looks, sh = W.rooms.filter(r => r.type === 'clothes' && BQ && BQ.forG && BQ.forG(r)).sort((a, b) => U.dist(a.x, a.z, ST.x, ST.z) - U.dist(b.x, b.z, ST.x, ST.z))[0]; /* 電腦上點服飾店：試穿的衣服換好以後面板不會每格重畫（重畫的話滑鼠按下、放開落在不同的按鈕上，點什麼都沒反應） */
    if (sh && BQ && LKm) { T.tp(sh.x, sh.z, 0); W.ensure(p.x, p.z); G.sim(0.3); if (!sh.fm) sh.furnish(); const look0 = p.look; G.roomMenu(sh); BQ.tab = 'p'; BQ.render();
      const cat = BQ.catalog('p'), ix = cat.findIndex(it => it.price > 0 && !it.rb.sk && LKm.ready(BQ.wear(Object.assign({}, BQ.try), it))), its = document.querySelectorAll('#bqsel .bq-it'); if (ix >= 0 && its[ix]) its[ix].click();
      const av = ix >= 0 ? LKm.build(BQ.try) : null; if (av) { p.h.avFix = av.name; G.people.release(p.h); p.h.av = null; } /* 照 LK.apply 的做法先同步換好（測試是同步跑的，等不到 setTimeout） */
      G.sim(0.5); const loaded = !!(p.h.sk && p.h.sk.av.name === 'LK:' + LKm.keyOf(BQ.try)), msgOk = /\$|衣櫃/.test(BQ.msg || '') && !BQ.loading;
      let n = 0; const r0 = BQ.render; BQ.render = function () { n++; return r0.apply(this, arguments); }; const btn = document.querySelector('#bqsel .bq-out'); G.sim(1); BQ.render = r0;
      const kept = !!(btn && btn.isConnected); BQ.close(); p.look = look0; E.relook(p.h, p.look);
      ok('服飾店（電腦）：試穿換好以後面板不會一直重畫，按鈕按下到放開都還在，點得到', loaded && msgOk && n === 0 && kept && !BQ.on, (cat[ix] ? cat[ix].name : '找不到能試穿的') + '、換好 ' + loaded + '、提示 ' + (BQ.msg || '').slice(0, 24) + '、一秒內重畫 ' + n + ' 次、按鈕還在 ' + kept); } else ok('服飾店（電腦）：試穿後點得到', false, '找不到服飾店'); }
  { fresh(); G.clock = 15; T.tp(ST.x, ST.z, 0); W.ensure(p.x, p.z); G.sim(0.3); const BQ = G.boutique; // 服飾店很多間、每家至少 20 套、女裝多樣、裙子跟著腿動
    if (BQ && BQ.cat) { const all = W.rooms.filter(r => r.type === 'clothes'), near = all.filter(r => U.dist(r.x, r.z, ST.x, ST.z) < 250), kinds = new Set(near.map(r => BQ.kindOf(r)));
      let few = 0, nc = 0; const sig = new Set(), fi = new Map(); for (const r of all) for (const g of ['f', 'm']) { if (!BQ.forG(r, g)) continue; const c = BQ.cat(r, g); nc++; if (c.length < 20) few++; sig.add(g + c.map(i => i.name).join('|')); if (g === 'f') for (const i of c) fi.set(i.name, i); }
      const fl = [...fi.values()], skK = new Set(fl.filter(i => i.rb && i.rb.sk).map(i => i.rb.sk.k)), pats = new Set(fl.map(i => i.rb && ((i.rb.tp && i.rb.tp.p) || (i.rb.sk && i.rb.sk.p))).filter(Boolean)), wsh = near.find(r => !BQ.forG(r, 'm')), noM = !!wsh && BQ.cat(wsh, 'm').length === 0;
      ok('服飾店很多間：車站附近 ' + near.length + ' 間、' + kinds.size + ' 種店（女裝、洋裝、男裝、潮牌、西服、運動、平價），每家能穿的款式都至少 20 套、各家不一樣，女裝店不賣男裝', near.length >= 8 && kinds.size >= 5 && few === 0 && sig.size >= nc * 0.8 && noM, '全城 ' + all.length + ' 間、' + nc + ' 份型錄（' + sig.size + ' 種不同），少於 20 套的 ' + few + ' 份');
      ok('女裝多樣：洋裝、短裙、中長裙、長裙、窄裙、百褶裙，碎花、點點、條紋、豹紋、牛仔、格子…', fl.length >= 60 && skK.size >= 5 && pats.size >= 6, fl.length + ' 套、裙子 ' + [...skK].join('/') + '、花樣 ' + pats.size + ' 種');
      const it = fl.find(i => i.rb && i.rb.sk && i.rb.sk.k === 'maxi'); let res = '找不到長裙', good = false;
      if (it) { const a = G.looks.build(Object.assign({ face: it.rb.body, cut: it.rb.body }, it.rb)); if (!a) res = '組不出來（模型還沒載完）'; else {
        let m = null, bone = null; a.fbx.traverse(o => { if (o.isSkinnedMesh && o.geometry.userData.dyn) m = o; if (o.name === 'LK_Skirt') bone = o; }); const grp = m ? new Set(m.geometry.groups.map(g2 => g2.materialIndex)) : new Set();
        const o = THREE.SkeletonUtils.clone(a.fbx), mx = new THREE.AnimationMixer(o); mx.clipAction(G.people.clips.run).play(); const D = m ? m.geometry.userData.dyn : null, P2 = m ? m.geometry.attributes.position.array : null, k0 = D ? (D.o + D.idx.length) * 3 - 30 : 0, snap = () => P2 ? Array.from(P2.subarray(k0, k0 + 30)) : [];
        const n0 = G.looks.skirtN || 0; mx.update(0.1); o.updateMatrixWorld(true); const s1 = snap(); mx.update(0.25); o.updateMatrixWorld(true); const s2 = snap(); let mv = 0; for (let q = 0; q < s1.length; q++) mv = Math.max(mv, Math.abs(s1[q] - s2[q]));
        good = !!bone && grp.has(7) && (G.looks.skirtN || 0) - n0 >= 2 && mv > 0.5; res = it.name + '：' + (bone ? '有' : '沒有') + '裙子骨頭、跑步時裙襬動了 ' + mv.toFixed(1) + ' 公分'; } }
      ok('試穿長裙：裙子是另外做的布，跑步時跟著腿擺動（不是黏在腿上的褲管）', good, res); }
    else ok('服飾店很多間', false, '沒有 boutique.js'); }
  { const BQ = G.boutique, LKx = G.looks; // 服飾店的單件：上衣、褲裙換的是衣服本身（長褲能換成裙子），換上衣時下半身照舊、換褲裙時上衣照舊
    if (BQ && BQ.sepCat && LKx) {
      const shops = W.rooms.filter(r => r.type === 'clothes'), wsh = shops.find(r => BQ.kindOf(r) === 'women'), msh = shops.find(r => BQ.kindOf(r) === 'men');
      const ft = wsh ? BQ.sepCat(wsh, 'f', 't') : [], fu = wsh ? BQ.sepCat(wsh, 'f', 'u') : [], mt = msh ? BQ.sepCat(msh, 'm', 't') : [], mu = msh ? BQ.sepCat(msh, 'm', 'u') : [];
      const bodies = new Set(ft.map(q => q.rb.body)), skirts = fu.filter(q => q.rb.sk).length, legs = new Set(fu.filter(q => !q.rb.sk).map(q => q.rb.legs)), mbodies = new Set(mt.map(q => q.rb.body)), mlegs = new Set(mu.map(q => q.rb.legs));
      ok('服飾店的上衣、褲裙是一件件不同的衣服（不是只換顏色）：背心、襯衫、針織衫、帽T、西裝外套；牛仔褲、長褲、短褲、西裝褲、各種裙子', bodies.size >= 4 && skirts >= 4 && legs.size >= 3 && mbodies.size >= 4 && mlegs.size >= 3,
        '女裝店上衣 ' + ft.length + ' 件（' + bodies.size + ' 種）、褲裙 ' + fu.length + ' 件（裙子 ' + skirts + '、褲子 ' + legs.size + ' 種）；男裝店上衣 ' + mbodies.size + ' 種、褲子 ' + mlegs.size + ' 種');
      const TUv = Object.values(BQ.TU), W0 = { body: 'Female_Adult_03', face: 'Female_Adult_03', cut: 'Female_Adult_03' }, sk = fu.find(q => q.rb.sk) || TUv.find(q => q.rb.sk), jean = TUv.find(q => q.k === 'u' && q.rb.legs === 'Female_Adult_01'), bz = TUv.find(q => q.k === 't' && q.rb.body === 'Business_Female_01');
      const r1 = BQ.wear(W0, sk), r2 = BQ.wear(r1, bz), r3 = BQ.wear(r2, jean);
      const seq = !!r1.sk && r1.body === W0.body && r2.body === bz.rb.body && !!r2.sk && !r3.sk && r3.legs === 'Female_Adult_01' && r3.body === bz.rb.body && BQ.isOn(r3, bz) && BQ.isOn(r3, jean) && !BQ.isOn(r3, sk);
      const grp = rb => { const a = LKx.build(Object.assign({}, rb)); if (!a) return null; let m = null; a.fbx.traverse(o => { if (o.isSkinnedMesh && (!m || o.geometry.groups.length > m.geometry.groups.length)) m = o; }); return m ? new Set(m.geometry.groups.map(x => x.materialIndex)) : null; };
      const gs = grp(r1), gm = grp(BQ.wear(BQ.wear({ body: 'Male_Adult_09', face: 'Male_Adult_09', cut: 'Male_Adult_09' }, BQ.TU['t:msu:1']), BQ.TU['u:msr:0']));
      ok('換穿單件：小雯的長褲換成裙子 → 換西裝外套（裙子還在）→ 換牛仔褲（外套還在）；男生西裝外套配短褲，腿換成短褲那個模型的', seq && !!gs && gs.has(7) && !!gm && gm.has(6),
        (seq ? '順序對' : '順序錯') + '、裙子' + (gs ? (gs.has(7) ? '有' : '沒有') + '裙子的布' : '組不出來（模型還沒載完）') + '、西裝配短褲' + (gm ? (gm.has(6) ? '換了腿' : '沒換腿') : '組不出來'));
    } else ok('服飾店的單件', false, '沒有 sepCat'); }
  { const BQ = G.boutique, LKx = G.looks; // 低胸、深V上衣、超短裙；裙子的布有腰帶、車線（法線貼圖），百褶裙走路時褶子還在
    if (BQ && LKx && LKx.NECK && LKx.SKIRT.micro) {
      const TUv = Object.values(BQ.TU), lc = TUv.filter(q => q.k === 't' && q.rb.neck), mc = TUv.filter(q => q.k === 'u' && q.rb.sk && /^micro/.test(q.rb.sk.k)), W0 = { body: 'Female_Adult_03', face: 'Female_Adult_03', cut: 'Female_Adult_03' };
      const lo = lc.find(q => q.rb.neck === 'sw'), cam = TUv.find(q => q.k === 't' && q.rb.body === 'Female_Adult_03' && !q.rb.neck && !q.rb.tp), r1 = lo && mc[0] ? BQ.wear(BQ.wear(W0, lo), mc[0]) : W0, r2 = cam ? BQ.wear(r1, cam) : r1;
      const seq = r1.neck === 'sw' && !!r1.sk && /^micro/.test(r1.sk.k) && !r2.neck && !!r2.sk && BQ.isOn(r1, lo) && !BQ.isOn(r2, lo);
      const a1 = LKx.build(Object.assign({}, r1)), a0 = LKx.build(Object.assign({}, r1, { neck: null })); let res = '組不出來（模型還沒載完）', good = false;
      if (a1 && a0) { const px = a => { const im = a.mats[0].map.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
        const d1 = px(a1), d0 = px(a0); let n = 0; for (let i = 0; i < d1.length; i += 4) if (Math.abs(d1[i] - d0[i]) + Math.abs(d1[i + 1] - d0[i + 1]) + Math.abs(d1[i + 2] - d0[i + 2]) > 60) n++;
        const D = a1.geo.userData.dyn, m7 = a1.mats[7], hem = D && D.tex ? D.tex.yH : 99;
        const pl = LKx.build(Object.assign({}, W0, { sk: { k: 'micropl', c: 0x26364f } })); let zz = 0;
        if (pl) { const o = THREE.SkeletonUtils.clone(pl.fbx), mx = new THREE.AnimationMixer(o); mx.clipAction(G.people.clips.walk).play(); mx.update(0.35); o.updateMatrixWorld(true); let vb = null; o.traverse(q => { if (q.name === 'LK_Skirt') vb = q; });
          if (vb && vb.lk) { const L = vb.lk, NA = L.dyn.NA, cz = L.dyn.cz, i = Math.floor(L.dyn.U / (NA + 1)) - 4, r = k => { const u = (i * (NA + 1) + ((k % NA) + NA) % NA) * 3; return Math.hypot(L.P[u], L.P[u + 2] - cz); }; for (let k = 0; k < NA; k++) zz += Math.abs(r(k) - (r(k - 1) + r(k + 1)) / 2) / NA; } }
        good = n > 2500 && n < 60000 && hem <= 74 && !!(m7 && m7.normalMap && m7.map && m7.map.image.width >= 600) && zz > 0.15;
        res = '低胸比同一件一般領口多露 ' + n + ' 個像素、超短裙下襬 ' + hem.toFixed(1) + ' 公分高、裙子' + (m7 && m7.normalMap ? '有' : '沒有') + '法線貼圖、百褶走路時褶深 ' + zz.toFixed(2) + ' 公分'; }
      ok('低胸背心、深V、超短裙、超短百褶裙：換上衣時領口跟著換、裙子留著；低胸真的露出胸口；裙子有腰帶車線的立體貼圖，百褶裙走路褶子不會被抹平', seq && good && lc.length >= 10 && mc.length >= 10, (seq ? '順序對' : '順序錯') + '、' + res + '（低胸上衣 ' + lc.length + ' 件、超短裙 ' + mc.length + ' 件）');
    } else ok('低胸、超短裙', false, '沒有 LK.NECK / micro'); }
  { fresh(); if (G.fpv.on) T.tap('KeyV'); T.tp(ST.x, ST.z, ST.yaw); W.ensure(p.x, p.z); G.sim(0.3); /* 鏡頭拉近拉遠：滑鼠滾輪、手機雙指；最近再往前滾進第一人稱；滾輪不再換武器；在選單、大地圖上滾不算；旁邊的車會擋鏡頭 */
    const cv = G.renderer.domElement, w0 = G.cam.want, wh = (n, el) => { for (let i = 0; i < Math.abs(n); i++) { (el || cv).dispatchEvent(new WheelEvent('wheel', { deltaY: n < 0 ? -100 : 100, bubbles: true })); G.sim(0.05); } };
    G.cam.want = 5; G.cam.yaw = p.yaw; G.cam.pitch = 0.24; G.sim(1); const d5 = G.cam.cur; p.weapons.pistol = true; G.setWeapon('fist'); const wpn0 = p.cur;
    wh(-12); G.sim(1.2); const dMin = G.cam.cur, hd = new THREE.Vector3(p.x, p.y + 1.6, p.z).project(G.camera), sameW = p.cur === wpn0;
    wh(-2); G.sim(0.3); const fpIn = G.fpv.on; wh(1); G.sim(0.5); const fpOut = !G.fpv.on && G.cam.cur < 1.2; wh(4); G.sim(1); const back = G.cam.want;
    wh(-3, document.getElementById('bigmap')); G.sim(0.2); const ui = G.cam.want === back;
    G.cam.want = 5; G.cam.yaw = p.yaw + Math.PI; G.cam.pitch = -0.3; const car = E.spawnVehicle('sedan', p.x + Math.sin(p.yaw) * 3, p.z + Math.cos(p.yaw) * 3, p.yaw, { fuel: 1 }); G.sim(1.5); const byCar = G.cam.cur; E.removeVeh(car);
    const tch = G.touch && G.touch.on; G.cam.want = w0; G.cam.pitch = 0.24; G.sim(0.3);
    ok('鏡頭拉近拉遠：滾輪拉到最近 0.85 公尺（人在左邊、從右肩後面看），再往前滾進第一人稱、往後滾回來；滾輪不換武器、在大地圖上滾不算；旁邊的車會擋住鏡頭', Math.abs(d5 - 5) < 0.3 && dMin < 0.95 && hd.x < -0.05 && Math.abs(hd.y) < 0.6 && sameW && fpIn && fpOut && back > 1.5 && ui && byCar < 1.2, '預設 ' + d5.toFixed(2) + ' 公尺 → 最近 ' + dMin.toFixed(2) + '（頭在畫面 x ' + hd.x.toFixed(2) + '）、第一人稱 ' + fpIn + '／回來 ' + fpOut + '、武器沒換 ' + sameW + '、大地圖上不算 ' + ui + '、車前 ' + byCar.toFixed(2) + ' 公尺' + (tch ? '（手機）' : '')); }
  { fresh(); /* 畫質（暫停選單）：省電／標準／高／最高——解析度倍數、陰影、記住設定；高畫質卡的時候不會被自動降回去 */
    const R = G.renderer, q0 = G.quality, sunL = G.scene.children.find(o => o.isDirectionalLight && o.shadow && o.shadow.mapSize.x >= 1024), res = [];
    for (const q of [0, 1, 2, 3]) { G.setQuality(q, true); res.push({ pr: R.getPixelRatio(), sh: !!(sunL && sunL.castShadow), ms: sunL ? sunL.shadow.mapSize.x : 0, ls: localStorage.getItem('zn_quality') }); }
    G.setQuality(3, true); for (let i = 0; i < 400; i++) G.autoQuality(0.06); const keep = R.getPixelRatio() === res[3].pr && !!(sunL && sunL.castShadow); /* 每格 0.06 秒（很卡）跑 24 秒：最高畫質不會被自動降低 */
    G.setQuality(1, true); const sh1 = !!(sunL && sunL.castShadow); for (let i = 0; i < 400; i++) G.autoQuality(0.06); const auto1 = !sh1 || !sunL.castShadow; /* 標準：照舊，卡的時候自動關陰影 */
    G.title.showPause(); const qb = Array.from(document.querySelectorAll('#overlay button')).find(b => /畫質/.test(b.textContent)), qc = G.quality; if (qb) qb.click(); const clicked = G.quality === (qc + 1) % 4 && /畫質：/.test(qb ? qb.textContent : '') && qb.textContent.indexOf(G.QN[G.quality]) >= 0; /* 按一下換下一級，按鈕上的字跟著變 */ G.setQuality(q0, true); UI.el.overlay.style.display = 'none'; G.paused = true;
    const okPr = res[0].pr < res[1].pr && res[1].pr < res[2].pr && res[2].pr < res[3].pr, okSh = !res[0].sh && res[2].sh && res[3].sh && res[3].ms === 4096 && res[2].ms === 2048, okLs = res.every((r, i) => r.ls === String(i));
    ok('畫質選項（暫停選單）：省電、標準、高、最高的解析度一級比一級高，高以上一直開陰影、最高陰影更精細，會記住；最高畫質卡的時候不會被自動降回去', okPr && okSh && okLs && keep && auto1 && !!qb && clicked, res.map((r, i) => G.QN[i] + ' ' + r.pr.toFixed(2) + ' 倍' + (r.sh ? '、陰影 ' + r.ms : '')).join('；') + '；卡的時候還是最高 ' + keep + '、標準照舊自動降 ' + auto1 + '、暫停選單按鈕 ' + (!!qb && clicked)); }
  { fresh(); /* 子彈無限（玩家要求）：按住衝鋒槍一直打、換好幾次彈匣，火箭筒連打，子彈都不會少；畫面備用子彈顯示 ∞；槍店不用再買子彈 */
    const AR = G.arms, w0 = Object.assign({}, p.weapons), a0 = Object.assign({}, p.ammo), sp0 = AR.spent; let nS = 0, nR = 0, filled = false, hud = '', boxOff = false, left = '';
    try {
      G.infAmmo = true; G.god = true; p.weapons.smg = true; p.ammo.smg = 3; p.weapons.rpg = true; p.ammo.rpg = 0; AR.mag = {}; AR.rl = null; G.sim(0.05); filled = p.ammo.smg >= 9999 && p.ammo.rpg >= 9999;
      AR.spent = function (id) { if (id === 'smg') nS++; if (id === 'rpg') nR++; return sp0.apply(this, arguments); };
      const calmS = s => { for (let t = 0; t < s; t += 0.5) { G.sim(0.5); E.clearWanted(); E.clearPolice(); } }; /* 一直開槍會被通緝、被抓（被抓會沒收槍），這裡只測子彈，所以每半秒清掉通緝 */
      clearAround(p.x, p.z, 40); G.setWeapon('smg'); G.sim(0.3); Input.mb[0] = true; calmS(12); Input.mb[0] = false; for (let k = 0; k < 40 && AR.rl; k++) G.sim(0.1); hud = AR.hud(); /* 換彈匣中顯示「換彈匣…」，等換好再看 */ /* 按住 12 秒：30 發的彈匣要換兩三次 */
      G.setWeapon('rpg'); G.sim(0.3); for (let i = 0; i < 5; i++) { p.atkCd = 0; T.click(); calmS(3.5); } /* 火箭筒一發換一次，連打 5 發 */
      left = p.ammo.smg + '／' + p.ammo.rpg; const bm = G.life.menus.black({ name: '測試' }), box = bm.items().find(i => /補一盒/.test(i.label)); boxOff = !!box && !box.ok();
    } finally { Input.mb[0] = false; AR.spent = sp0; G.infAmmo = false; for (const k in p.weapons) if (!w0[k]) delete p.weapons[k]; Object.assign(p.weapons, w0); Object.assign(p.ammo, a0); AR.mag = {}; AR.rl = null; G.god = false; fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
    ok('子彈無限：衝鋒槍按住一直打、換好幾次彈匣，火箭筒連打 5 發，子彈都不會少；畫面上備用子彈顯示 ∞；槍店不用再買子彈', filled && nS >= 60 && nR >= 5 && /^9999/.test(left) && /∞/.test(hud) && boxOff,
      '衝鋒槍打了 ' + nS + ' 發、火箭 ' + nR + ' 發，剩 ' + left + '；畫面「' + hud + '」；補子彈選項關掉 ' + boxOff); }
  { // 點商店、對話的選項不會出拳；選單剛關掉的那一下點擊也不算（不然點「離開」就打到旁邊的店員、被抓）
    const el = document.createElement('div'); el.className = 'ui'; document.body.appendChild(el); const busy0 = G.busy, off0 = G.busyOff; G.busy = false;
    const md = t => { Input.mpressed[0] = false; t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); const r = !!Input.mpressed[0]; Input.mpressed[0] = false; Input.mb[0] = false; return r; };
    const onUi = md(el); G.busyOff = performance.now(); const justAfter = md(document.body); G.busyOff = performance.now() - 1000; const later = md(document.body); G.busy = busy0; G.busyOff = off0; el.remove();
    ok('點商店、對話的選項不會打到路人；選單剛關掉的那一下點擊也不算出拳', !onUi && !justAfter && later, '點選項 ' + (onUi ? '出拳了' : '沒出拳') + '、剛關選單 ' + (justAfter ? '出拳了' : '沒出拳') + '、過一秒再點 ' + (later ? '出拳' : '沒反應'));
  }
  { fresh(); if (G.fpv.on) T.tap('KeyV'); const res = []; // 洗澡、洗衣服、打電動、上班這些快轉，畫面暗下來時會把人藏起來；結束後第三人稱要看得到自己（以前要切一次第一人稱才會出現）
    for (const k of ['shower', 'laundry', 'game']) { G.life.skip({ hours: 0.5, kind: k, title: 't' }); let n = 0; while (p.skip && n < 900) { G.tick(1 / 60); Input.endFrame(); n++; } G.sim(0.2); res.push(k + (p.h.g.visible ? ' 看得到' : ' 不見了')); }
    T.tap('KeyV'); G.sim(0.1); const fpHid = G.fpv.active() && !p.h.g.visible; T.tap('KeyV'); G.sim(0.1);
    ok('洗澡、洗衣服、打電動快轉完，第三人稱看得到自己（第一人稱照樣藏起來）', res.every(r => /看得到/.test(r)) && fpHid && p.h.g.visible, res.join('、') + (fpHid ? '' : '、第一人稱沒藏'));
  }
  fresh(); G.clock = 17; T.tp(ST.x, ST.z, ST.yaw);
  // 17. 黑市（醫院旁）、新槍械、火箭爆炸、戰車、開山刀、警察升級裝備
  { const AR = G.arms, TK = G.tank, PO = G.police, guns = WORDER.filter(w => !WEAPONS[w].melee);
    const zone = (id) => { fresh(); E.clearWanted(); E.clearPolice(); const S = W.spot(id); T.tp(S.x, S.z, S.yaw); clearAround(p.x, p.z, 70); for (const v of G.vehicles.slice()) if (v !== p.veh && !v.keep && U.dist(v.x, v.z, p.x, p.z) < 70) E.removeVeh(v); G.sim(0.1); return { fx: Math.sin(S.yaw), fz: Math.cos(S.yaw), yaw: S.yaw }; };
    const arm = id => { p.weapons[id] = true; p.ammo[id] = 300; delete AR.mag[id]; AR.rl = null; AR.kickP = 0; AR.bloomN = 0; G.setWeapon(id); p.atkCd = 0; }; // 上一把槍的後座力歸零
    // 槍械：數量、模型細節、握法
    let det = 0, bad = []; for (const id of guns) { let n = 0; try { G.fpv.gunModel(id).g.traverse(o => { if (o.isMesh) n++; }); } catch (e) { n = -1; } if (n < 40 || !G.fpv.GRIPS[id] || !G.fpv.GRIPS[id].R) bad.push(id + ':' + n); else det++; }
    ok('槍械 15 把（新增 12 把），每把都是細緻模型（40 個零件以上）、有第一／第三人稱握法', guns.length >= 15 && !bad.length, det + ' 把' + (bad.length ? '，有問題：' + bad.join(' ') : ''));
    const uniq = k => new Set(guns.map(w => String(WEAPONS[w][k]))).size;
    ok('每把槍的槍聲、彈藥種類都不一樣，射速、傷害、射程、彈匣、後座力各有高低', uniq('snd') === guns.length && uniq('ammo') === guns.length && uniq('cd') >= 12 && uniq('dmg') >= 12 && uniq('range') >= 10 && uniq('mag') >= 9 && uniq('rec') >= 10, '射速 ' + uniq('cd') + ' 種、傷害 ' + uniq('dmg') + ' 種、彈匣 ' + uniq('mag') + ' 種');
    // 開槍：傷害、子彈、彈匣打完自動換彈匣
    let a = zone('park'), res = [];
    for (const id of ['revolver', 'rifle', 'sniper', 'lmg']) { const n = E.spawnNPC({ type: 'civ', name: '靶', x: p.x + a.fx * 8, z: p.z + a.fz * 8, state: 'idle', hp: 9999 }); n.noDrop = true; G.sim(0.05); arm(id); let dmg = 0, used = 0; for (let k = 0; k < 3 && !dmg; k++) { T.aimAt(n, 1.1); G.sim(0.3); T.aimAt(n, 1.1); AR.kickP = 0; AR.bloomN = 0; p.atkCd = 0; const h0 = n.hp, a0 = p.ammo[id]; Input.mb[0] = true; T.click(); Input.mb[0] = false; dmg = Math.round(h0 - n.hp); used += a0 - p.ammo[id]; } res.push(id + ' ' + dmg + (used >= 1 ? '' : '（子彈沒扣）')); E.removeNPC(n); } // 最多開三槍（有散布），記第一發打中的傷害
    ok('新槍命中傷害不同（左輪 58、步槍 30、狙擊槍 140、機槍 26），子彈會扣', res.join('、') === 'revolver 58、rifle 30、sniper 140、lmg 26', res.join('、'));
    arm('dbarrel'); AR.mag.dbarrel = 2; T.click(); G.sim(0.4); T.click(); G.sim(0.4); const rl = !!AR.rl, m0 = AR.mag.dbarrel; G.sim(2.4);
    ok('雙管霰彈槍兩發打完自動換彈匣（換好又是 2 發）', rl && m0 === 0 && AR.mag.dbarrel === 2 && p.ammo.dbarrel === 298, '換彈匣中 ' + rl + '，換好 ' + AR.mag.dbarrel + ' 發');
    // 換武器：數字鍵選分類、同一鍵輪換、9 換回上一把、Q 輪換
    for (const w of WORDER) p.weapons[w] = true; G.setWeapon('rifle'); UI.closeAll(); T.tap('Digit2'); const c1 = p.cur; T.tap('Digit2'); const c2 = p.cur; T.tap('Digit9'); const c3 = p.cur; T.tap('Digit8'); const c4 = p.cur; T.tap('KeyQ'); const c5 = p.cur;
    ok('換武器：2 拿手槍、再按 2 換下一把、9 換回上一把、8 拿重武器、Q 輪換', WEAPONS[c1].cat === 2 && WEAPONS[c2].cat === 2 && c2 !== c1 && c3 === c1 && WEAPONS[c4].cat === 8 && c5 !== c4, [c1, c2, c3, c4, c5].map(w => WEAPONS[w].name).join('→'));
    arm('sniper'); Input.mb[2] = true; G.sim(0.6); const sc = AR.scoped(), fov = G.camera.fov; Input.mb[2] = false; G.sim(0.4);
    ok('狙擊槍右鍵開瞄準鏡（視角放大到 9 度左右）', sc && fov < 14, '視角 ' + fov.toFixed(1) + ' 度');
    // 火箭：彈體會飛、爆炸、炸翻車子、炸飛路人、被通緝
    a = zone('park'); const car = E.spawnVehicle('sedan', p.x + a.fx * 24, p.z + a.fz * 24, a.yaw + 1.2), vic = E.spawnNPC({ type: 'civ', name: '路人', x: car.x + a.fz * 3, z: car.z - a.fx * 3, state: 'idle' }); for (const s of [-1, 1]) E.spawnNPC({ type: 'civ', name: '目擊者', x: p.x + a.fx * 10 + a.fz * 12 * s, z: p.z + a.fz * 10 - a.fx * 12 * s, state: 'idle' }); G.sim(0.2); // 旁邊有兩個目擊者
    arm('rpg'); T.aimAt({ x: car.x, y: car.y, z: car.z }, 0.7); G.sim(0.05); T.aimAt({ x: car.x, y: car.y, z: car.z }, 0.7); T.click(); const fly = AR.pj.length === 1 && AR.pj[0].kind === 'rocket';
    let t = 0; while (AR.pj.length && t < 3) { G.sim(1 / 30); t += 1 / 30; } const lb = AR.lastBoom, near = lb && U.dist(lb.x, lb.z, car.x, car.z) < 4; G.sim(0.3);
    ok('火箭筒：火箭會飛、打到車子爆炸，車被炸翻燒毀、旁邊的路人被炸飛', fly && near && car.dead && !!car.toss && (vic.hp <= 0 || vic.air || vic.state === 'down'), '飛了 ' + t.toFixed(2) + ' 秒，車 ' + (car.dead ? '毀' : car.hp) + '，路人 ' + Math.round(vic.hp));
    G.sim(12); ok('爆炸被看到會被通緝', p.wanted > 0 || (G.lastCrime && G.lastCrime.kind === 'boom' && G.lastCrime.seen), '星數 ' + p.wanted);
    a = zone('park'); const van = E.spawnVehicle('van', p.x + a.fx * 28, p.z + a.fz * 28, a.yaw); G.sim(0.2); arm('gl'); T.aimAt({ x: van.x, y: van.y, z: van.z }, 3.5); G.sim(0.05); T.aimAt({ x: van.x, y: van.y, z: van.z }, 3.5); T.click();
    const gy0 = AR.pj[0] ? AR.pj[0].y : 0; let gmax = gy0; t = 0; while (AR.pj.length && t < 4) { gmax = Math.max(gmax, AR.pj[0].y); G.sim(1 / 30); t += 1 / 30; }
    ok('榴彈發射器：榴彈走拋物線，落地爆炸有範圍傷害', gmax > gy0 + 0.05 && AR.lastBoom && AR.lastBoom.kind === 'grenade' && van.hp < van.spec.hp * 0.5, '最高多飛 ' + (gmax - gy0).toFixed(2) + ' m，廂型車剩 ' + Math.round(Math.max(0, van.hp)));
    // 黑市
    fresh(); E.clearWanted(); T.tp(A.hospital.cx, A.hospital.cz); G.sim(1); const bm = G.blackmkt.rm;
    ok('醫院旁有一間黑市（老K 地下槍店）', !!bm && U.dist(bm.x, bm.z, A.hospital.x, A.hospital.z) < 100, bm ? bm.name + '，離' + A.hospital.name + ' ' + Math.round(U.dist(bm.x, bm.z, A.hospital.x, A.hospital.z)) + ' m' : '沒找到');
    if (bm) { const f = G.blackmkt.f, sp = f.P(f.W / 2, 2.6); T.tp(sp[0], sp[1], Math.atan2(-f.nx, -f.nz)); G.sim(1.2); W.furnishTick(1, true); const pr = UI._c._p || '', kp = bm.npc;
      delete p.weapons.pistol; delete p.weapons.rifle; p.money = 100000; T.tap('KeyE'); const cats = UI.M ? UI.M.items.length : 0; T.tap('Digit4'); const sub = UI.M && UI.M.o.title; const m1 = p.money; T.tap('Digit1'); const bought = !!p.weapons.rifle && m1 - p.money === WEAPONS.rifle.price; const am = p.ammo.rifle; T.tap('Digit1'); const amOk = p.ammo.rifle === am + WEAPONS.rifle.apack; UI.closeAll();
      ok('走進黑市：老K 在櫃台、店裡有擺槍；按 E 買步槍（附子彈）、再買一盒子彈', /老K/.test(pr) && !!kp && kp.name === '老K' && !!bm.fm && cats >= 7 && /步槍/.test(sub || '') && bought && amOk, '分類 ' + cats + ' 項、' + (sub || '') + '，買槍 ' + bought + '、買子彈 ' + amOk); }
    // 戰車
    fresh(); E.clearWanted(); const cp = W.anchors.camp, atSpot = () => TK.list.find(v => !v.dead && U.dist(v.x, v.z, TK.spot.x, TK.spot.z) < 6); for (const v of TK.list.slice()) if (v.driver !== 'player' && !atSpot()) E.removeVeh(v); // 之前開走的戰車收掉，營區會補一台
    T.tp(cp.cx, cp.cz); G.sim(1.5); if (!atSpot()) G.sim(5.5); const tk = atSpot();
    ok('戰車停在' + (cp ? cp.name : '營區') + '的戰車停放區（有履帶板、負重輪、砲塔、主砲）', !!tk && tk.tk.links.length === 2 && tk.tk.wheels.length >= 20 && !!tk.tk.tur && !!tk.tk.gun, tk ? '履帶板 ' + tk.tk.links[0].n + ' 片／邊' : '沒有戰車');
    if (tk) { for (const v of G.vehicles.slice()) if (v !== tk && U.dist(v.x, v.z, tk.x, tk.z) < 40) E.removeVeh(v); T.tp(tk.x + Math.cos(tk.yaw) * 3, tk.z - Math.sin(tk.yaw) * 3); G.sim(0.1); T.tap('KeyF'); G.sim(0.3); const inT = p.veh === tk, wn = p.wanted; E.clearWanted(); E.clearPolice(); // 確認被通緝之後先撤掉，免得測試中被警察逮捕
      const x0 = tk.x, z0 = tk.z; T.hold('KeyW', 3); const sp3 = tk.speed, dd = U.dist(x0, z0, tk.x, tk.z); T.hold('KeyS', 2.5); G.sim(1.5); tk.speed = 0;
      const y0 = tk.yaw, x1 = tk.x, z1 = tk.z; T.hold('KeyA', 2); G.sim(0.3); const dy = Math.abs(U.angDiff(y0, tk.yaw)), mv = U.dist(x1, z1, tk.x, tk.z);
      ok('上戰車（被通緝）、很重慢慢加速、可以原地轉向', inT && wn >= 2 && sp3 > 3 && sp3 < 9 && dy > 0.8 && mv < 2.5, '3 秒 ' + dd.toFixed(1) + ' m（' + (sp3 * 3.6).toFixed(0) + ' km/h），原地轉 ' + dy.toFixed(2) + ' rad、移動 ' + mv.toFixed(1) + ' m');
      { const S = W.spot('park'); W.ensure(S.x, S.z); T.place(tk, S.x, S.z, S.yaw); clearAround(S.x, S.z, 70); for (const v of G.vehicles.slice()) if (v !== tk && U.dist(v.x, v.z, S.x, S.z) < 70) E.removeVeh(v); G.sim(0.2); } // 到空曠的地方試砲（營區的沙包、燈柱會擋砲彈）
      const ang = tk.yaw + 0.6, tc = E.spawnVehicle('suv', tk.x + Math.sin(ang) * 40, tk.z + Math.cos(ang) * 40, ang); G.sim(0.1);
      for (let i = 0; i < 240; i++) { const c = G.camera.position; G.cam.yaw = Math.atan2(tc.x - c.x, tc.z - c.z); G.cam.pitch = Math.atan2(c.y - (tc.y + 0.9), Math.hypot(tc.x - c.x, tc.z - c.z)); G.cam.idle = 0; G.tick(1 / 60); Input.endFrame(); }
      tk.tk.tur.updateMatrixWorld(true); const gp = new THREE.Vector3(0, 0.42, 1.42).applyMatrix4(tk.tk.tur.matrixWorld), want = U.angDiff(tk.yaw, Math.atan2(tc.x - gp.x, tc.z - gp.z)), tyOk = Math.abs(U.angDiff(tk.tk.ty, want)) < 0.08 && p.veh === tk; Input.mb[0] = true; G.tick(1 / 60); Input.endFrame(); Input.mb[0] = false; const shell = AR.pj.some(q => q.kind === 'shell'), lb0 = AR.lastBoom; t = 0; while (AR.pj.length && t < 3) { G.sim(1 / 30); t += 1 / 30; }
      ok('砲塔跟著鏡頭轉、左鍵開砲：砲彈飛出去打爆 40 公尺外的車', tyOk && shell && tc.dead, '砲塔 ' + U.angDiff(0, tk.tk.ty).toFixed(2) + '／目標 ' + want.toFixed(2) + ' rad，車 ' + (tc.dead ? '毀' : Math.round(tc.hp)) + (p.veh === tk ? '' : '，人不在車上') + (shell ? '' : '，沒開砲') + (AR.lastBoom && AR.lastBoom !== lb0 ? '，落點離車 ' + U.dist(AR.lastBoom.x, AR.lastBoom.z, tc.x, tc.z).toFixed(1) + ' m' : ''));
      G.sim(4); const fx = Math.sin(tk.yaw), fz = Math.cos(tk.yaw), cc = E.spawnVehicle('sedan', tk.x + fx * 11, tk.z + fz * 11, tk.yaw + 1.57); G.sim(0.1); T.hold('KeyW', 6);
      ok('戰車開過車子會把車壓扁', !!cc.crushed && cc.g.scale.y < 0.6 && ((tk.x - cc.x) * fx + (tk.z - cc.z) * fz) > 0, '車高剩 ' + Math.round(cc.g.scale.y * 100) + '%');
      G.exitVehicle(true); E.clearWanted(); E.clearPolice(); }
    // 開山刀
    { const allM = G.CHARS.every(c => (c.weapons || []).includes('machete')); a = zone('park'); for (const w of WORDER) p.weapons[w] = true; G.setWeapon('machete'); const n = E.spawnNPC({ type: 'civ', name: '靶', x: p.x + a.fx * 1.4, z: p.z + a.fz * 1.4, state: 'idle', hp: 999 }); n.noDrop = true; G.sim(0.05);
      G.cam.yaw = p.yaw = Math.atan2(n.x - p.x, n.z - p.z); const h0 = n.hp; p.atkCd = 0; T.click(); G.sim(0.4); const dmg = Math.round(h0 - n.hp); E.removeNPC(n); let mm = 0; G.fpv.gunModel('machete').g.traverse(o => { if (o.isMesh) mm++; });
      ok('每個角色開局都有開山刀（細緻模型、握在手上），揮砍有傷害', allM && dmg >= 30 && mm >= 15 && !!G.fpv.GRIPS.machete, G.CHARS.length + ' 個角色、砍一刀 ' + dmg + '、零件 ' + mm); }
    // 警察依星數升級
    { a = zone('park'); const out = []; const at = (lv, swat) => { p.wanted = lv; const n = E.spawnCop(p.x + a.fx * 8, p.z + a.fz * 8, swat); out.push(n); return n; };
      const c1 = at(1, false), c3 = at(3, false), c5 = at(5, true); p.wanted = 0;
      const lo = c1.weapon === 'pistol' && !c1.gear.L.vest, mid = c3.gear.L.vest === 'tac' && ['smg', 'shotgun', 'pistol'].includes(c3.weapon), hi = c5.gear.L.vest === 'swat' && c5.gear.L.helmet === 'swat' && (WEAPONS[c5.weapon].long || c5.gear.L.shield);
      const sh = E.spawnCop(p.x + a.fx * 6, p.z + a.fz * 6, false); PO.outfit(sh, { weapon: 'pistol', vest: 'swat', helmet: 'swat', shield: 'swat', hp: 999 }); sh.state = 'idle'; sh.yaw = a.yaw + Math.PI; let h1 = sh.hp; E.hurtNPC(sh, 30, 'player', 'gun', a.fx, a.fz); const blocked = h1 - sh.hp < 5;
      G.sim(0.5); const vis = c5.gear.vest.visible && c5.gear.helmet.visible;
      ok('警察依通緝星數升級：1 星手槍、3 星戰術背心＋衝鋒槍／霰彈槍、5 星特勤防彈背心頭盔＋步槍等；盾牌擋得住正面子彈', lo && mid && hi && blocked && vis, c1.weapon + '／' + c3.weapon + '+' + c3.gear.L.vest + '／' + c5.name + ' ' + c5.weapon);
      for (const n of out.concat([sh])) E.removeNPC(n); E.clearWanted(); E.clearPolice(); }
    fresh(); for (const w of ['mpistol', 'revolver', 'hpistol', 'micro', 'pdw', 'dbarrel', 'ashotgun', 'rifle', 'sniper', 'lmg', 'rpg', 'gl', 'machete']) delete p.weapons[w]; G.clock = 17; T.tp(ST.x, ST.z, ST.yaw); }
  // 20. 河：流水、翻欄杆跳河、游泳、親水階梯上下岸、爬梯、排水溝爬上岸（每一段都要有動作）
  if (G.swim && W.wStairs) {
    fresh(); p.food = Math.max(p.food, 60); /* 前面的測試跑久了會餓到 0、一直扣血，跟游泳無關 */ const SW = G.swim, K2 = Input.keys, keys = new Set(), step = () => { G.tick(1 / 60); Input.endFrame(); const o = p.h.po || {}; if (o.ledge) { keys.add(o.ledge.a); keys.add(o.ledge.b); } if (o.stair) keys.add('stair'); if (o.surf > 0) keys.add('surf'); if (o.swim > 0.5) keys.add('stroke'); };
    const walkTo = (g, lim, until) => { let t = 0; for (; t < lim && U.dist(g[0], g[1], p.x, p.z) > 0.35 && !(until && until()); t += 1 / 60) { G.cam.yaw = Math.atan2(g[0] - p.x, g[1] - p.z); K2.KeyW = true; step(); } K2.KeyW = false; return t; };
    const runFor = (sec, until) => { let t = 0; for (; t < sec && !(until && until()); t += 1 / 60) step(); return t; };
    let st = null, bd = 1e9; for (const s of W.wStairs) { const d = Math.hypot(s.cx, s.cz); if (s.kind === 'river' && d < bd) { bd = d; st = s; } }
    const wt0 = W.uWT.value; G.sim(0.5); const nf = W.wUnits.filter(u => u.t === 1 && u.uv).length;
    ok('河水會流動（流水的波紋順著河道往下游走）', !!W.waterFMat && W.uWT.value > wt0 && nf > 1000, nf + ' 段水道有水流方向');
    const at = (a, o) => [st.x0 + st.tx * a + st.nx * o, st.z0 + st.tz * a + st.nz * o], bk = at(st.L + 6, -0.6);
    T.tp(bk[0], bk[1], Math.atan2(st.nx, st.nz)); clearAround(bk[0], bk[1], 30); p.yaw = G.cam.yaw = Math.atan2(st.nx, st.nz);
    const sp0 = SW.splashes || 0; keys.clear(); T.tap('Space'); let tt = runFor(3, () => !!p.swim); runFor(1.5);
    const seq = ['grab', 'over', 'pencil', 'enter', 'surf'].filter(k => keys.has(k));
    ok('河岸按跳翻過欄杆跳進河：撐欄杆、甩腿、空中併腳、手舉高入水、水花、浮上來，深的地方只露出頭', !!p.swim && p.swim.deep && (SW.splashes || 0) > sp0 && seq.length === 5 && Math.abs(p.y - (p.swim.wy - 1.45)) < 0.12, tt.toFixed(1) + ' 秒落水、動作：' + seq.join('→'));
    const hp0 = p.hp, a0 = { x: p.x, z: p.z }; G.cam.yaw = Math.atan2(-st.tx, -st.tz); K2.KeyW = true; keys.clear(); runFor(1); K2.KeyW = false; const d1 = U.dist(a0.x, a0.z, p.x, p.z); G.sim(6);
    ok('游泳比走路慢（手划水、腳踢水）、待在水裡不會淹死', !!p.swim && d1 > 1.0 && d1 < 2.7 && p.hp >= hp0 && keys.has('stroke'), d1.toFixed(2) + ' m/秒（含水流）、血 ' + Math.round(p.hp));
    tt = walkTo(at(st.L - 0.6, st.WD * 0.6), 20, () => !p.swim); const onSt = !p.swim && !!W.stairAt(p.x, p.z);
    keys.clear(); walkTo(at(0.8, 0.75), 10); const land = at(0.8, -2.5); walkTo(land, 6);
    ok('游到親水階梯站上去，腳一階一階踩著走上岸', onSt && !p.swim && Math.abs(p.y) < 0.15 && U.dist(land[0], land[1], p.x, p.z) < 0.6 && keys.has('stair'), tt.toFixed(1) + ' 秒游到階梯、上岸高度 ' + p.y.toFixed(2));
    walkTo(at(0.8, 0.75), 6); walkTo(at(st.L + 3, 0.75), 8, () => !!p.swim); G.sim(1);
    ok('從岸上走下階梯，可以直接走進水裡游', !!p.swim && p.swim.deep, p.swim ? '在水裡' : '沒有下水');
    // 爬梯：從水裡抓住踏桿，手腳交替爬上岸；岸上站在爬梯口按跳爬下去
    let ld = null; bd = 1e9; for (const L of W.wLadders) { const d = Math.hypot(L.x0, L.z0); if (L.kind === 'river' && d < bd) { bd = d; ld = L; } }
    if (ld) {
      fresh(); const top = [ld.x0 - ld.nx * 1.0, ld.z0 - ld.nz * 1.0]; T.tp(top[0], top[1], Math.atan2(ld.nx, ld.nz)); clearAround(top[0], top[1], 20); p.yaw = G.cam.yaw = Math.atan2(ld.nx, ld.nz);
      keys.clear(); T.tap('Space'); runFor(12, () => !!p.swim); runFor(0.5); const downOK = !!p.swim && keys.has('ladder') && keys.has('knee');
      const ys = []; keys.clear(); T.tap('Space'); for (let t = 0; t < 12 && (p.ledge || p.swim); t += 0.25) { runFor(0.25); ys.push(p.y); }
      const up = ys.length > 4 && ys.some((y, i) => i && y > ys[i - 1] + 0.05);
      ok('護岸上的鋼筋爬梯：岸上按跳爬下去，從水裡雙手雙腳交替一階一階爬上岸', downOK && up && !p.swim && !p.ledge && Math.abs(p.y) < 0.2 && !W.waterUnitAt(p.x, p.z) && keys.has('ladder'), (downOK ? '爬下去 OK' : '沒爬下去') + '、上岸高度 ' + p.y.toFixed(2) + '、全區 ' + W.wLadders.length + ' 座');
    } else ok('護岸上的鋼筋爬梯', false, '找不到爬梯');
    // 排水溝：淺，走在溝底；靠著矮牆按跳，手撐岸邊、跨上去
    let dr = null; for (const u of W.wUnits) { if (u.kind !== 'drain' || u.t !== 1 || Math.hypot(u.ax, u.az) > 1500) continue; const q = u.p, L = Math.hypot(q[2] - q[0], q[3] - q[1]); if (L < 8) continue; const nx = (q[3] - q[1]) / L, nz = -(q[2] - q[0]) / L, mx = (q[0] + q[2]) / 2, mz = (q[1] + q[3]) / 2; if (W.hitsSolid(mx + nx * 0.8, mz + nz * 0.8, 0.5) || W.hitsSolid(mx + nx * 1.6, mz + nz * 1.6, 0.5) || W.inCorr(mx, mz, 6) || W.wetOther(mx + nx * 0.4, mz + nz * 0.4, u)) continue; dr = { u, mx, mz, nx, nz }; break; }
    if (dr) {
      fresh(); T.tp(dr.mx + dr.nx * 0.6, dr.mz + dr.nz * 0.6, Math.atan2(-dr.nx, -dr.nz)); clearAround(dr.mx, dr.mz, 20); p.yaw = G.cam.yaw = Math.atan2(-dr.nx, -dr.nz);
      T.tap('Space'); runFor(3, () => !!p.swim); G.sim(0.3); const wade = !!p.swim && !p.swim.deep && Math.abs(p.y - dr.u.by) < 0.05;
      p.yaw = G.cam.yaw = Math.atan2(dr.nx, dr.nz); K2.KeyW = true; runFor(0.6); K2.KeyW = false; keys.clear(); T.tap('Space'); runFor(5, () => !p.ledge && !p.swim); runFor(0.2);
      const seq = ['hang', 'push', 'knee', 'step'].filter(k => keys.has(k));
      ok('排水溝很淺走在溝底；靠著矮牆按跳：手撐岸邊、撐起來、一腳跨上去、跨過矮牆', wade && !p.swim && Math.abs(p.y) < 0.15 && !W.waterUnitAt(p.x, p.z) && seq.length === 4, (wade ? '溝底 ' + dr.u.by + ' m' : '沒走進溝裡') + '、動作：' + seq.join('→') + '、上岸高度 ' + p.y.toFixed(2));
    } else ok('排水溝很淺走在溝底，靠著矮牆按跳爬上岸', false, '找不到測試用的排水溝');
    fresh(); T.tp(ST.x, ST.z, ST.yaw);
  }
  // 22. 高架道路、國道：橋面高度、開上匝道、護欄擋住、橋下照常通行、國道車流、翻過護欄摔下去、導航走國道
  if (W.hw && W.hw.mw) { const HW = W.hw, R = W.roads, NT = E.N_TRAFFIC, NC = E.N_CIV, K3 = Input.keys;
    const dTo = (ri, x, z) => { const q = R[ri].p; let b = 1e9; for (let i = 0; i + 3 < q.length; i += 2) { const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], L = dx * dx + dz * dz || 1, t = U.clamp(((x - q[i]) * dx + (z - q[i + 1]) * dz) / L, 0, 1); b = Math.min(b, Math.hypot(q[i] + dx * t - x, q[i + 1] + dz * t - z)); } return b; };
    const follow = (v, wps, maxT, vmax) => { let i = 0, t = 0, drop = 0, py = v.y; while (i < wps.length && t < maxT && p.veh === v) { const w = wps[i], dx = w[0] - v.x, dz = w[1] - v.z; if (Math.hypot(dx, dz) < 7) { i++; continue; } const df = U.angDiff(v.yaw, Math.atan2(dx, dz)), st = U.clamp(-df * 2.5, -1, 1); K3.KeyW = v.speed < vmax; K3.KeyS = v.speed > vmax + 3; K3.KeyD = st > 0.12; K3.KeyA = st < -0.12; G.tick(1 / 60); Input.endFrame(); t += 1 / 60; drop = Math.max(drop, py - v.y); py = v.y; } K3.KeyW = K3.KeyS = K3.KeyA = K3.KeyD = false; return { reached: i >= wps.length, drop }; };
    try {
    const gant = HW.signs.filter(g => g.kind === 'gantry').length, mwE = W.edges.filter(e => e.mw).length;
    let sigMw = 0; for (const q of W.junctions) if (q && q.sig && (q.e || []).length && q.e.every(id => W.edges[id].mw)) sigMw++;
    ok('國道整個做成高架：跨越處都夠高、有綠色指示牌和門架、國道上的分流匯流點沒有紅綠燈', HW.conflicts === 0 && HW.xs > 50 && HW.signs.length > 30 && gant >= 4 && mwE > 80 && sigMw === 0, '跨越 ' + HW.xs + ' 處、指示牌 ' + HW.signs.length + '（門架 ' + gant + '）、國道路段 ' + mwE + '、國道上的紅綠燈 ' + sigMw);
    /* 從地面爬上主線的入口匝道（離車站 5 km 內） */
    let ramp = -1, main = -1; for (const ri of HW.mw) { const r = R[ri], n = r.h.length; if (!r.k || r.o !== 1 || r.h[0] > 0.05 || r.h[n - 1] < 6.5 || n < 8 || U.dist(r.p[0], r.p[1], ST.x, ST.z) > 5000) continue; for (const o of r.hwN) { const m = R[o]; if (!m.k && Math.hypot(m.p[0] - r.p[2 * n - 2], m.p[1] - r.p[2 * n - 1]) < 1 && m.p.length >= 12) { ramp = ri; main = o; break; } } if (ramp >= 0) break; }
    if (ramp >= 0) {
      const r = R[ramp], m = R[main], n = r.h.length, wps = []; for (let i = 2; i < n; i++) wps.push([r.p[2 * i], r.p[2 * i + 1]]); for (let i = 2; i < Math.min(m.p.length / 2, 9); i++) wps.push([m.p[2 * i], m.p[2 * i + 1]]);
      fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; G.god = true; const yaw = Math.atan2(r.p[4] - r.p[2], r.p[5] - r.p[3]); T.tp(r.p[2], r.p[3]); clearAround(r.p[2], r.p[3], 400);
      const car = E.spawnVehicle('sedan', r.p[2], r.p[3], yaw, { fuel: 1 }); T.place(car, r.p[2], r.p[3], yaw); p.x = car.x + Math.cos(yaw) * 2.4; p.z = car.z - Math.sin(yaw) * 2.4; T.tap('KeyF');
      const y0 = car.y, fr = follow(car, wps, 60, 14), mh = m.h[Math.min(m.h.length - 1, 8)];
      ok('開車從平面道路開上匝道、一路爬到國道主線的橋面上', p.veh === car && fr.reached && y0 < 0.3 && Math.abs(car.y - mh) < 0.4 && car.hwRi >= 0 && R[car.hwRi].c <= 2 && fr.drop < 0.15, '起點 ' + y0.toFixed(2) + ' m → ' + car.y.toFixed(2) + ' m（' + (R[car.hwRi] && !R[car.hwRi].k ? '主線' : '匝道') + '），每格最多往下 ' + fr.drop.toFixed(2) + ' m');
      /* 護欄：主線中間斜斜撞過去、一直踩油門 */
      const i0 = 3, cx = m.p[2 * i0], cz = m.p[2 * i0 + 1], dy0 = Math.atan2(m.p[2 * i0 + 2] - cx, m.p[2 * i0 + 3] - cz); let worst = -99, minY = 99, rode = true;
      for (const side of [0.8, -0.8]) { T.place(car, cx, cz, dy0 + side); car.y = m.h[i0]; car.hwRi = main; car.speed = 28; car.hp = 100; for (let t = 0; t < 240; t++) { K3.KeyW = true; K3.KeyD = side > 0; K3.KeyA = side < 0; G.tick(1 / 60); Input.endFrame(); const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw); for (const o of [1.26, -1.26]) worst = Math.max(worst, dTo(main, car.x + fx * o, car.z + fz * o) - m.w / 2); minY = Math.min(minY, car.y); } K3.KeyW = K3.KeyD = K3.KeyA = false; if (car.hwRi < 0 || p.veh !== car) rode = false; }
      ok('時速 100 斜撞國道護欄、一直踩油門也衝不出去，車還在橋面上', rode && worst < -0.3 && minY > m.h[i0] - 0.2, '車身離橋面邊緣最近 ' + (-worst).toFixed(2) + ' m、最低 ' + minY.toFixed(2) + ' m');
      /* 在橋面上下車、走到護欄邊、翻過去摔下來 */
      T.place(car, cx, cz, dy0); car.y = m.h[i0]; car.hwRi = main; car.speed = 0; G.sim(0.3); T.tap('KeyF'); G.sim(0.5); const outY = p.y, onDeck = !p.veh && Math.abs(p.y - m.h[i0]) < 0.3 && p.hwRi >= 0; E.removeVeh(car); p.x = cx; p.z = cz; G.sim(0.1); /* 車移走、站回橋面中間再走向護欄 */
      G.god = false; p.hp = 100; p.armor = 0; const sideOK = sg => { const a = dy0 + sg * Math.PI / 2; return !W.hwAt(cx + Math.sin(a) * (m.w / 2 + 2.5), cz + Math.cos(a) * (m.w / 2 + 2.5), m.h[i0] + 0.5); }, ny = dy0 + (sideOK(1) ? 1 : -1) * Math.PI / 2; /* 翻向外側（不是另一個方向的橋面那邊） */ p.yaw = G.cam.yaw = ny; let wd = -99, wy = 99; for (let t = 0; t < 360; t++) { K3.KeyW = true; G.tick(1 / 60); Input.endFrame(); wd = Math.max(wd, dTo(main, p.x, p.z) - m.w / 2); wy = Math.min(wy, p.y); } K3.KeyW = false;
      const hp0 = p.hp; T.tap('Space'); G.sim(3); const fell = p.y < 0.5 && dTo(main, p.x, p.z) > m.w / 2 && p.hp < hp0 - 15 && !p.dead;
      ok('在橋面上下車、走路被護欄擋住；翻過護欄會掉到地面摔傷', onDeck && wd < -0.2 && wy > m.h[i0] - 0.2 && fell, '下車高度 ' + outY.toFixed(2) + ' m、走到離邊緣 ' + (-wd).toFixed(2) + ' m、翻過去落地 ' + p.y.toFixed(2) + ' m、血 ' + Math.round(hp0) + '→' + Math.round(p.hp));
      G.god = true; if (p.veh) G.exitVehicle(true);
    } else ok('開車從平面道路開上國道', false, '找不到入口匝道');
    /* 橋下的平面道路照常通行：沿著街道從國道底下開過去 */
    let ux = null; 
    for (const ri of HW.mw) { const r = R[ri]; if (r.k) continue; for (let i = 0; i < r.h.length && !ux; i++) { if (r.h[i] < 5 || U.dist(r.p[2 * i], r.p[2 * i + 1], ST.x, ST.z) > 5000) continue; const ne = W.nearestEdge(r.p[2 * i], r.p[2 * i + 1], 3, e => !e.mw && e.c <= 6 && !e.o && e.len > 80); if (ne && ne.s > 30 && ne.s < ne.e.len - 30) ux = { e: ne.e, s: ne.s, h: r.h[i] }; } if (ux) break; }
    if (ux) {
      fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; G.god = true; const off = Math.max(1.4, Math.min(ux.e.w / 4, 3.4)), qa = W.edgePt(ux.e, ux.s - 25, off), qb = W.edgePt(ux.e, ux.s + 25, off), qm = W.edgePt(ux.e, ux.s, off), qc = W.edgePt(ux.e, ux.s, 0), yaw = Math.atan2(qa.dx, qa.dz);
      T.tp(qa.x, qa.z); clearAround(qa.x, qa.z, 120); const car = E.spawnVehicle('sedan', qa.x, qa.z, yaw, { fuel: 1 }); T.place(car, qa.x, qa.z, yaw); p.x = car.x + Math.cos(yaw) * 2.4; p.z = car.z - Math.sin(yaw) * 2.4; T.tap('KeyF');
      let maxY = 0; const fr = follow(car, [[qm.x, qm.z], [qb.x, qb.z]], 25, 9); maxY = Math.max(maxY, car.y);
      const gyU = W.groundY(qc.x, qc.z), gyU0 = W.groundY(qc.x, qc.z, 0), gyD = W.groundY(qc.x, qc.z, ux.h);
      ok('國道底下的平面道路照常通行（橋面不會擋到橋下的車）', p.veh === car && fr.reached && car.y < 1 && fr.drop < 0.5 && gyU < 1 && gyU0 < 1 && Math.abs(gyD - ux.h) < 0.6, W.name(W.roads[ux.e.ri].n) + '：橋面 ' + ux.h.toFixed(1) + ' m、橋下地面 ' + gyU.toFixed(2) + ' m、開過去車高 ' + car.y.toFixed(2) + ' m');
      G.exitVehicle(true); E.removeVeh(car);
    } else ok('國道底下的平面道路照常通行', false, '找不到從國道底下穿過的街道');
    /* 國道車流：比平面道路快、分車道、機車不上國道；用路段的橋面高度 */
    if (ramp >= 0) {
      fresh(); E.N_TRAFFIC = NT; E.N_CIV = NC; G.god = true; const m = R[main]; T.tp(m.p[6] + 12, m.p[7] + 12); E.repopulate(); G.sim(12); const sp = [], spB = []; let sc = 0, badY = 0;
      for (let k = 0; k < 6; k++) { G.sim(3); for (const v of G.vehicles) { if (!v.ai || !v.ai.e || !v.ai.e.mw) continue; if (v.type === 'scooter') sc++; if (!v.spec.big && Math.abs(v.y - W.edgeY(v.ai.e, v.ai.s)) > 0.3) badY++; if (v.ai.e.mw === 1) (v.spec.big ? spB : sp).push(v.speed * 3.6); } }
      sp.sort((a, b) => a - b); spB.sort((a, b) => a - b); const med = sp[sp.length >> 1] || 0, medB = spB[spB.length >> 1] || 0;
      ok('國道上有車流：小車 90～110 公里、大車慢一點，機車不上國道，車子都在橋面上', sp.length > 20 && med > 85 && med < 120 && (!spB.length || medB < med) && sc === 0 && badY === 0, '小車中位數 ' + Math.round(med) + ' 公里（' + sp.length + ' 筆）、大車 ' + Math.round(medB) + ' 公里、國道上的機車 ' + sc);
      /* 導航：開車走國道、走路不走國道主線 */
      const a = { x: R[ramp].p[0], z: R[ramp].p[1] }; let far = null, fd = 0; for (const ri of HW.mw) { const r2 = R[ri]; if (r2.k) continue; for (const ri2 of r2.hwN) { const k2 = R[ri2]; if (!k2.k || k2.h[k2.h.length - 1] > 0.05) continue; const ex = k2.p[k2.p.length - 2], ez = k2.p[k2.p.length - 1], d = U.dist(ex, ez, a.x, a.z); if (d > fd && d < 9000) { fd = d; far = { x: ex, z: ez }; } } }
      const rd = far && G.nav.find(a.x, a.z, far.x, far.z, true), rw = far && G.nav.find(a.x, a.z, far.x, far.z, false);
      const mwD = rd ? new Set(rd.steps.map(s => s.ri).filter(ri => R[ri].c <= 2 && !R[ri].k)).size : 0, mwW = rw ? rw.steps.filter(s => R[s.ri].c <= 2 && !R[s.ri].k).length : -1;
      ok('導航：開車會走國道，走路不走國道', mwD >= 2 && mwW === 0, '直線 ' + Math.round(fd) + ' m：開車路線經過國道主線 ' + mwD + ' 段、走路 ' + mwW + ' 段');
    }
    /* 效能：國道那幾格產生區塊時，國道那一步不會卡太久。電腦很忙時任何一步都可能被拖慢幾百毫秒，所以取三個交流道附近地點的中位數，跟同一批的其他步驟比 */
    { const res = []; let tt = 0, fwS = 0;
      for (const [x, z] of [[1300, -4000], [-1064, -1778], [-2078, -983], [1327, -4137], [662, -3423]]) { if (res.length >= 3) break; W.prof = { on: true }; const t0 = performance.now(); W.ensure(x, z); const d = performance.now() - t0, P = W.prof.max || {}, S = W.prof.sum || {}; W.prof = {}; if (!Object.keys(P).length) continue;
        res.push([Math.max(P.roads || 0, P.hw || 0), Math.max(0, ...Object.keys(P).filter(k => k !== 'roads' && k !== 'hw').map(k => P[k]))]); tt += d; fwS += (S.roads || 0) + (S.hw || 0); }
      const med = i => { const a = res.map(q => q[i]).sort((a, b) => a - b); return a[a.length >> 1]; }, mx = res.length ? med(0) : 0, other = res.length ? med(1) : 0, share = fwS / Math.max(1, tt);
      ok('效能：國道交流道附近產生區塊時，國道那一步不比原本最慢的步驟慢，占建區塊時間不到兩成', !res.length || ((mx < 60 || mx <= other) && share < 0.2), res.length ? res.length + ' 個地點的中位數：道路／國道單步最久 ' + mx.toFixed(1) + ' ms、其他步驟最久 ' + other.toFixed(1) + ' ms；道路加國道占 ' + Math.round(share * 100) + '%（整批 ' + Math.round(tt) + ' ms）' : '（區塊已經建好，略過）'); }
    } finally { E.N_TRAFFIC = NT; E.N_CIV = NC; K3.KeyW = K3.KeyS = K3.KeyA = K3.KeyD = false; G.god = false; if (p.veh) G.exitVehicle(true); T.tp(ST.x, ST.z); E.repopulate(); }
  }
  // 25. §25 幫派、路人、警察、開局武器：開局帶衝鋒槍和火箭筒；路上人更多（熱鬧地點多一群人，遠處的人隔格更新）；警察新制服、大盤帽、點放、雷射；街頭幫派（堂口、盯人警告、圍攻、叫人、火拼、保護費、入會）
  if (G.gangs && G.police) {
    const GK = G.gangs, tick = () => { G.tick(1 / 60); Input.endFrame(); }, keep25 = { char: p.char, pname: p.pname, look: p.look }, clk0 = G.clock;
    const calm = () => { E.clearWanted(); E.clearPolice(); for (const n of G.npcs) n.report = null; G.lastCrime = null; };
    const sa = A.station, sx0 = sa.cx !== undefined ? sa.cx : sa.x, sz0 = sa.cz !== undefined ? sa.cz : sa.z;
    GK.off = false; GK.clear(); /* 自我檢查的其他段落把幫派關掉（gangs.js 的 wrapST）；這一段自己打開 */
    try {
      { /* 開局武器 */
        const allC = G.CHARS.every(c => c.weapons.indexOf('smg') >= 0 && c.weapons.indexOf('rpg') >= 0 && c.ammo && c.ammo.smg >= 200 && c.ammo.rpg >= 5);
        fresh(); G.newGame(G.CHARS[3] || G.CHARS[0], '測試員', 9); TestKit(); GK.off = false;
        const has = !!(p.weapons.smg && p.weapons.rpg) && p.ammo.smg === 240 && p.ammo.rpg === 10;
        T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 90); G.god = true;
        T.tap('Digit3'); const k3 = p.cur; G.sim(0.5); const a0 = p.ammo.smg; Input.mb[0] = true; G.sim(0.8); Input.mb[0] = false; const shot = a0 - p.ammo.smg;
        T.tap('Digit8'); const k8 = p.cur; G.sim(0.9); const r0 = p.ammo.rpg; T.click(); G.sim(0.1); const rk = r0 - p.ammo.rpg; G.sim(3);
        ok('開局就帶衝鋒槍（240 發）和火箭筒（10 發），按 3、按 8 拿出來都打得出去', allC && has && k3 === 'smg' && k8 === 'rpg' && shot >= 5 && rk === 1, '衝鋒槍（' + k3 + '）打了 ' + shot + ' 發、火箭筒（' + k8 + '）打了 ' + rk + ' 發');
        G.deleteSlot(9); G.slot = slot0; if (keep25.char && G.charOf(keep25.char)) G.applyChar(G.charOf(keep25.char)); p.pname = keep25.pname; if (keep25.look) { p.look = keep25.look; E.relook(p.h, p.look); }
        fresh(); calm();
      }
      { /* 路人：熱鬧地點多一群人；遠處的人隔格更新 */
        G.clock = 17; T.tp(ST.x, ST.z, ST.yaw); for (const n of G.npcs.slice()) if (n.hot || (n.leader && n.leader.hot)) E.removeNPC(n); /* 上面火箭筒爆炸嚇跑的先收掉，重新放 */
        for (let i = 0; i < 25; i++) E.hotTick(1);
        const hs = G.npcs.filter(n => n.hp > 0 && (n.hot === 'station' || (n.leader && n.leader.hot === 'station')));
        const want = Math.round(34 * E.N_CIV / 170), inside = hs.filter(n => W.hitsSolid(n.x, n.z, 0.15)).length, far = hs.filter(n => U.dist(n.x, n.z, sx0, sz0) > 130).length, desk = !(G.touch && G.touch.on);
        const side = hs.filter(n => { const ne = W.nearestEdge(n.x, n.z, 25); return !ne || ne.d > W.roads[ne.e.ri].w / 2 - 1.2; }).length; /* 人行道上，或是沒有人行道的路沿著路邊走（跟一般路人一樣） */
        ok('路上人更多：電腦版 170 人（手機 55）；車站前、SOGO、夜市（晚上）、廟口熱鬧的時段再多一群人，沿著人行道、路邊走', (desk ? E.N_CIV >= 170 && G.people.MAX >= 30 : E.N_CIV <= 60) && E.HOT.length >= 5 && hs.length >= want * 0.8 && side >= hs.length * 0.85 && inside === 0 && far === 0,
          'N_CIV ' + E.N_CIV + '，車站前多了 ' + hs.length + ' 人（要 ' + want + '），沿路邊、人行道 ' + side + '，在房子裡 ' + inside + '，跑太遠 ' + far);
        const wk = G.npcs.filter(n => n.type === 'civ' && n.state === 'walk' && !n.leader && n.hp > 0 && !n.h.g.visible && U.dist(n.x, n.z, p.x, p.z) > 60 && U.dist(n.x, n.z, p.x, p.z) < 140).slice(0, 16);
        /* 分級開、關每半秒交替（等紅燈、停下來聊天兩邊都碰得到），比走的距離；開的時候數被跳過更新的格數 */
        const last = wk.map(n => [n.x, n.z]); let dOn = 0, dOff = 0, skip = 0, fr = 0;
        for (let w = 0; w < 8; w++) { const on = w % 2 === 0; E.lodOff = !on; for (let i = 0; i < 30; i++) { tick(); wk.forEach((n, j) => { const s = Math.hypot(n.x - last[j][0], n.z - last[j][1]); last[j] = [n.x, n.z]; if (on) { dOn += s; fr++; if (n.lodDt > 0) skip++; } else dOff += s; }); } }
        E.lodOff = false;
        ok('遠處（50 公尺外沒畫真人模型）的路人隔格更新，人多了也不拖慢，走路速度不變', wk.length >= 5 && skip > fr * 0.2 && dOn > dOff * 0.75 && dOn < dOff * 1.33,
          wk.length + ' 人：跳過更新 ' + Math.round(skip / Math.max(1, fr) * 100) + '% 的格數，走的距離 分級 ' + dOn.toFixed(1) + ' m／每格更新 ' + dOff.toFixed(1) + ' m');
      }
      { /* 警察 */
        fresh(); calm(); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 60); const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), hold = (n, x, z) => { n.x = x; n.z = z; n.vx = n.vz = 0; };
        p.wanted = 1; const pc = E.spawnCop(p.x + fx * 6, p.z + fz * 6, false); p.wanted = 0; const px0 = pc.x, pz0 = pc.z;
        for (let i = 0; i < 30 && !(pc.h.sk && !pc.lkWant); i++) { hold(pc, px0, pz0); pc.state = 'idle'; G.sim(0.1); }
        hold(pc, px0, pz0); pc.state = 'idle'; G.sim(0.1); const g = pc.gear || {}, sp = pc.h.lkSpec || {}; let capOn = null;
        if (pc.h.sk && g.cap && pc.h.sk.bones.head) capOn = g.cap.visible && g.cap.position.distanceTo(pc.h.sk.bones.head.getWorldPosition(new THREE.Vector3())) < 0.3;
        ok('巡邏員警：深藍新式制服、每人不同的臉、大盤帽戴在頭上、警徽密錄器、勤務腰帶、兩邊臂章', pc.weapon === 'pistol' && !!(g.cap && g.kit && g.belt && g.patch && g.patchR) && sp.body === 'Police_Male_01' && sp.shirt === 0x1f2b47 && capOn !== false,
          (pc.h.sk ? '帽子' + (capOn ? '戴在頭上' : '沒戴好') : '模型還沒載入') + '；' + Object.keys(g).filter(k => k !== 'L' && g[k]).join('、'));
        E.removeNPC(pc); p.wanted = 5; let sw = null;
        for (let t = 0; t < 8 && !sw; t++) { const n = E.spawnCop(p.x + fx * 9, p.z + fz * 9, true); if (n.gear && n.gear.laser && !n.gear.shield) sw = n; else E.removeNPC(n); }
        let shots = [], las = 0;
        if (sw) {
          if (sw.weapon !== 'rifle') { sw.weapon = 'rifle'; E.setHeld(sw.h, 'rifle'); }
          const sx = sw.x, sz = sw.z; let pb = sw.bn || 0; p.wanted = 4; G.god = true;
          for (let i = 0; i < 330; i++) { hold(sw, sx, sz); sw.state = 'fight'; sw.aggr = true; p.hp = 100; p.downT = 0; p.bustT = 0; tick(); const b = sw.bn || 0; if (b !== pb) { shots.push(G.t); pb = b; } if (sw.gear && sw.gear.laser && sw.gear.laser.visible) las++; }
          E.removeNPC(sw);
        }
        const gaps = shots.slice(1).map((t, i) => t - shots[i]), longG = gaps.filter(q => q > 0.35).length, shortG = gaps.filter(q => q < 0.2).length, NG = E.NPCGUN;
        ok('霹靂小組：步槍三發一串點放、停一下再打，雷射瞄準光束；步槍、狙擊槍離遠一點就開火，手槍會連開兩槍', !!sw && shots.length >= 6 && longG >= 2 && shortG >= longG && las > 30 && NG.rifle.burst === 3 && NG.rifle.rng >= 50 && NG.sniper.rng >= 90 && NG.pistol.dbl > 0,
          shots.length + ' 發、停頓 ' + longG + ' 次、雷射亮 ' + las + ' 格');
        p.wanted = 0; G.god = false; calm();
      }
      { /* 街頭幫派 */
        fresh(); calm(); G.clock = 16; GK.clear(); GK.rep = {}; GK.job = null; GK.seen = {};
        const S = GK.sites(), GS = GK.GANGS, REAL = ['竹聯', '四海', '天道', '松聯', '牛埔', '北聯', '飛鷹', '三環', '芳明', '新義安', '和勝和', '山口組', '14K'];
        const named = GS.length >= 4 && GS.every(g => g.name && g.css && g.boss && g.weapons.filter(Boolean).length && g.turf.length && !REAL.some(r => g.name.indexOf(r) >= 0 || g.boss.indexOf(r) >= 0));
        const sitesOK = S.length >= 6 && GS.every(g => S.some(s => s.gid === g.id)) && S.every(s => !W.onRoad(s.x, s.z) && !W.hitsSolid(s.x, s.z, 0.5) && U.dist(s.x, s.z, sx0, sz0) >= 44);
        const sL = S.find(s => s.gid === 'li' && s.turf === 'station') || S[0], dx = ST.x - sL.x, dz = ST.z - sL.z, dl = Math.hypot(dx, dz) || 1;
        T.tp(sL.x + dx / dl * 100, sL.z + dz / dl * 100, Math.atan2(dx, dz)); GK.tickT = 0; G.sim(1.2); const auto = GK.crews.length;
        ok('四個虛構的幫派（赤鯉會、黑鴉堂、青蛇社、金蟾會）各有顏色、地盤、老大、武器；堂口在人行道或巷口，走近了自己會有人', named && sitesOK && auto >= 1, GS.map(g => g.name).join('、') + '；堂口 ' + S.length + ' 個，自己出現 ' + auto + ' 群');
        GK.clear();
        /* 一群人：外型 */
        const near = m => { const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw); T.tp(m.x + fx * 1.3, m.z + fz * 1.3, m.yaw + Math.PI); };
        T.tp(sL.x + Math.sin(sL.yaw) * 12, sL.z + Math.cos(sL.yaw) * 12, sL.yaw + Math.PI); const c = GK.spawnCrew(sL, { k: 5 }), L = c.list; for (let i = 0; i < 12; i++) G.sim(0.25);
        const names = L.map(m => m.name), loaded = L.filter(m => m.h.sk), dressed = loaded.filter(m => m.dressed).length;
        ok('幫派成員：老大加五個小弟、名字不重複、花襯衫刺青金項鍊（每個人不同的臉）、傢伙先藏著', L.length === 6 && L.filter(m => m.boss).length === 1 && L[0].name === c.g.boss && new Set(names).size === 6 && L.every(m => m.type === 'gang' && m.keep && !m.weapon && m.h.lkSpec) && L.some(m => m.tat) && L.some(m => m.pat) && (!loaded.length || dressed >= loaded.length - 1),
          names.join('、') + '；模型 ' + loaded.length + ' 個，換上花襯衫刺青 ' + dressed + ' 個');
        const blip = MS.blips().some(b => b.ch === c.g.ch && U.dist(b.x, b.z, sL.x, sL.z) < 1);
        /* 說話：繳保護費、說想加入 */
        const m1 = L.find(m => !m.boss) || L[0]; near(m1); p.money = 5000; const it = GK.interact(); if (it) it.act(); const opts = UI.el.dchoices.children.length; G.sim(0.05); T.tap('Digit1'); G.sim(0.1);
        const paid = 5000 - p.money, fr = (GK.rep[c.g.id] || 0) - G.t; for (let i = 0; i < 28; i++) G.sim(0.25); const friendOK = c.mode === 'hang' && c.warn === 0;
        UI.closeAll(); GK.rep = {}; near(m1); const it2 = GK.interact(); if (it2) it2.act(); G.sim(0.05); T.tap('Digit2'); G.sim(0.1); const job = GK.job;
        const sR = job && S.find(s => job.rivals.indexOf(s.gid) >= 0), cR = sR && GK.spawnCrew(sR, { k: 4, car: false }), mny = p.money;
        if (cR) for (const m of cR.list.slice(0, 3)) E.hurtNPC(m, 999, 'player', 'pistol', 1, 0);
        const joined = !!cR && !GK.job && GK.rep[c.g.id] > 1e11 && p.money - mny === 1200; if (cR) GK.removeCrew(cR); calm();
        ok('跟幫派的人說話：繳保護費（之後站旁邊盯著看也不會被找麻煩）、說想加入（收拾三個敵對幫派的人就變自己人，+$1200）；小地圖看得到堂口', !!it && opts === 4 && paid === c.g.fee && fr > 800 && friendOK && !!job && joined && blip,
          '繳了 $' + paid + '，' + (friendOK ? '盯著看沒事' : '被警告了') + '，' + (joined ? '入會成功' : '入會沒成功') + (blip ? '' : '，小地圖沒有堂口'));
        /* 站太近一直盯著看 → 警告 → 亮傢伙 → 圍上來 */
        UI.closeAll(); GK.rep = {}; GK.job = null; c.warn = 0; c.stare = 0; c.warnT = 0; near(m1); const w = []; let shown = false;
        for (let i = 0; i < 44 && c.mode !== 'hostile'; i++) { G.sim(0.25); w.push(c.warn); if (L.some(m => m.hp > 0 && m.weapon && WEAPONS[m.weapon].melee)) shown = true; }
        const fighting = L.filter(m => m.hp > 0 && m.state === 'fight').length, armed = L.filter(m => m.hp > 0 && m.gw && m.weapon === m.gw).length, melee0 = L.some(m => m.gw && WEAPONS[m.gw].melee);
        ok('站太近一直盯著看：先警告、再亮出刀棍，第三次就整群拿傢伙圍上來', c.mode === 'hostile' && w.indexOf(1) >= 0 && w.indexOf(2) >= 0 && (shown || !melee0) && fighting >= L.length - 1 && armed >= L.filter(m => m.gw).length - 1,
          '警告 ' + Math.max(0, ...w) + ' 次，' + fighting + ' 人圍上來，' + armed + ' 人拿傢伙');
        /* 動手、叫人 */
        const n0 = L.length, newD = []; let dmg = 0;
        for (let i = 0; i < 16 * 60 && L.length < n0 + 2; i++) { const h0 = p.hp, len = L.length; tick(); if (p.hp < h0) dmg += h0 - p.hp; if (p.hp < 45) p.hp = 100; if (p.dead) break; if (L.length > len) for (const m of L.slice(len)) newD.push(U.dist(m.x, m.z, p.x, p.z)); }
        ok('惹火了會真的動手（刀棍、開槍），過幾秒叫來三四個援兵，從看不到的遠處跑過來', !p.dead && dmg > 10 && L.length >= n0 + 2 && newD.length >= 2 && Math.min(...newD) > 28,
          '被打掉 ' + Math.round(dmg) + ' 血，援兵 ' + (L.length - n0) + ' 人，出現在 ' + newD.map(d => d.toFixed(0)).join('/') + ' m 外');
        if (p.dead) G.sim(5);
        T.tp(sL.x + dx / dl * 150, sL.z + dz / dl * 150); G.sim(1.5);
        ok('跑遠了就算了：回堂口、傢伙收起來', c.mode === 'hang' && L.every(m => !(m.hp > 0) || m.state === 'down' || !m.weapon), c.mode);
        GK.clear(); calm();
        /* 火拼 */
        const sY = S.find(s => s.gid === 'ya' && s.turf === 'gas') || S.find(s => s.gid !== 'li'); fresh(); G.clock = 16;
        T.tp(sY.x + Math.sin(sY.yaw) * 18, sY.z + Math.cos(sY.yaw) * 18, sY.yaw + Math.PI); G.god = true;
        const cY = GK.spawnCrew(sY, { k: 5, car: false }); G.sim(1); const war = GK.startWar(cY, cY.g.rivals[0]), at = war ? war.a.list.slice() : [], startD = at.map(m => U.dist(m.x, m.z, sY.x, sY.z));
        let fightAt = -1, endAt = -1;
        for (let i = 0; i < 480 && war && endAt < 0; i++) { p.hp = 100; G.sim(0.25); if (fightAt < 0 && war.phase === 'fight') fightAt = i / 4; if (war.phase === 'end') endAt = i / 4; }
        const all = war ? war.a.list.concat(war.d.list) : [], hurt = all.filter(m => !(m.hp > 0) || m.hp < 60).length;
        ok('幫派火拼：敵對幫派四到六個人帶傢伙從遠處殺過來，兩邊打起來（刀棍、開槍），打完有輸贏；剛打完的堂口一陣子不會再被打', !!war && at.length >= 4 && at.length <= 6 && Math.min(...startD) > 40 && fightAt >= 0 && endAt >= 0 && hurt >= 2 && cY.warCool > G.t + 150,
          war ? '【' + war.a.g.name + '】' + at.length + ' 人從 ' + Math.min(...startD).toFixed(0) + ' m 外過來，' + fightAt + ' 秒打起來、' + endAt + ' 秒結束，' + (war.win ? '【' + war.win.g.name + '】贏' : '沒分輸贏') + '，倒下或重傷 ' + hurt + ' 人' : '火拼沒開始');
      }
    } finally {
      GK.clear(); GK.off = true; G.god = false; p.wanted = 0; calm(); G.clock = clk0; G.slot = slot0; fresh(); T.tp(ST.x, ST.z, ST.yaw);
      if (G.vfx && G.vfx.decalList) { for (const d of G.vfx.decalList()) d.t = d.life + d.fade + 1; tick(); } /* 火拼噴的血、檳榔汁把地上的貼花（200 格輪流用）佔滿了：收掉，下一段量新血跡才準 */
    }
  }
  // 23. 流血與爆炸：血滴順著子彈噴、地上血跡、牆上血漬、傷口、倒地血泊慢慢變大；火箭打車分層爆炸、車殼燒黑繼續燒、油罐車炸得更大、很多爆炸同時也不卡
  if (G.vfx) {
    const VF = G.vfx, AR = G.arms, tick = () => { G.tick(1 / 60); Input.endFrame(); };
    const zone = () => { fresh(); E.clearWanted(); E.clearPolice(); const S = W.spot('park'); T.tp(S.x, S.z, S.yaw); clearAround(p.x, p.z, 70); for (const v of G.vehicles.slice()) if (v !== p.veh && !v.keep && U.dist(v.x, v.z, p.x, p.z) < 70) E.removeVeh(v); G.sim(0.1); return { fx: Math.sin(S.yaw), fz: Math.cos(S.yaw), yaw: S.yaw }; };
    const arm = id => { p.weapons[id] = true; p.ammo[id] = 100; if (AR) { delete AR.mag[id]; AR.rl = null; AR.kickP = 0; AR.bloomN = 0; } G.setWeapon(id); p.atkCd = 0; };
    fresh(); E.clearWanted(); E.clearPolice(); G.clock = 12;
    let wl = null; for (const b of W.bldsNear(ST.x, ST.z, 300)) { if (b.t === 6 || b.a < 200 || U.dist(b.cx, b.cz, ST.x, ST.z) > 260) continue; const c = b.cp || b.p; for (let i = 0; i < c.length && !wl; i += 2) { const j = (i + 2) % c.length, ex = c[j] - c[i], ez = c[j + 1] - c[i + 1], L = Math.hypot(ex, ez); if (L < 8) continue; const nx = ez / L, nz = -ex / L, mx = (c[i] + c[j]) / 2, mz = (c[i + 1] + c[j + 1]) / 2; if (W.geo.pip(b.p, mx + nx * 0.5, mz + nz * 0.5)) continue; let free = true; for (let k = 1; k <= 10; k++) if (W.hitsSolid(mx + nx * k, mz + nz * k, 0.4)) free = false; if (free) wl = { mx, mz, nx, nz }; } if (wl) break; }
    if (wl) { /* 靶子站在牆前 1.4 m，玩家在 9 m 外朝牆開槍 */
      const X = wl.mx + wl.nx * 1.4, Z = wl.mz + wl.nz * 1.4; T.tp(X + wl.nx * 8, Z + wl.nz * 8, Math.atan2(-wl.nx, -wl.nz)); clearAround(X, Z, 30);
      const n = E.spawnNPC({ type: 'civ', name: '靶', x: X, z: Z, state: 'idle', hp: 400 }); n.noDrop = true; n.h.avFix = 'Male_Adult_01';
      const hold = () => { n.x = X; n.z = Z; n.state = 'idle'; n.yaw = Math.atan2(wl.nx, wl.nz); n.vx = n.vz = 0; };
      for (let i = 0; i < 60; i++) { hold(); tick(); }
      arm('pistol'); const sp0 = VF.decalCount('splat'), wa0 = VF.decalCount('spatter'), bl0 = VF.stats.bleed; let fwd = 0, drops = 0, wall = false, wnd = false, fly = 0;
      for (const hh of [1.25, 1.5, 0.95]) { hold(); T.aimAt(n, hh); G.sim(0.05); hold(); T.aimAt(n, hh); p.atkCd = 0; if (AR) AR.kickP = 0; T.click(); hold(); tick(); const lb = VF.lastBleed; if (lb && G.t - lb.t < 0.3) { fwd += lb.fwd; drops += lb.drops; wall = wall || lb.wall; wnd = wnd || !!lb.wound; } fly = Math.max(fly, VF.kinds().blood || 0); for (let i = 0; i < 40; i++) { hold(); tick(); } }
      const spl = VF.decalCount('splat') - sp0, wa = VF.decalCount('spatter') - wa0, wn = (n.h.wounds || []).length, sk = !!(n.h && n.h.sk); /* 人物模型是背景載入的，還沒載完就沒有骨架可以貼傷口（同步跑的測試等不到） */
      ok('中槍流血：血滴順著子彈方向噴出、落地留下血跡，後面的牆濺上血漬，傷口貼在打中的部位', VF.stats.bleed - bl0 >= 3 && drops >= 15 && fwd / drops > 0.7 && fly >= 8 && spl >= 4 && wall && wa >= 1 && (!sk || (wnd && wn >= 2)), (VF.stats.bleed - bl0) + ' 槍、血滴 ' + drops + ' 顆（' + Math.round(fwd / Math.max(1, drops) * 100) + '% 往前噴）、地上血跡 ' + spl + '、牆上血漬 ' + wa + '、傷口 ' + (sk ? wn : '（人物模型還沒載完，不檢查）'));
      const old = new Set(VF.decalList('pool')); E.hurtNPC(n, 999, 'player', 'gun', -wl.nx, -wl.nz); G.sim(2.5); const pl = VF.decalList('pool').find(d => !old.has(d) && U.dist(d.x, d.z, n.x, n.z) < 1.6), s1 = pl ? pl.cur : 0; G.sim(10); const s2 = pl ? pl.cur : 0;
      ok('倒地的人身下流出一灘血，慢慢擴大（血跡在路面上看得到）', n.hp <= 0 && !!pl && s2 > s1 * 1.8 && s2 > 0.9 && pl.y > 0.08, pl ? '2.5 秒 ' + s1.toFixed(2) + ' m → 12.5 秒 ' + s2.toFixed(2) + ' m，高度 ' + pl.y.toFixed(3) : '沒有血泊');
      E.removeNPC(n);
    } else ok('中槍流血（找不到測試用的牆）', false);
    // 火箭打車
    let a = zone(); const car = E.spawnVehicle('sedan', p.x + a.fx * 24, p.z + a.fz * 24, a.yaw + 1.2); G.sim(0.2); arm('rpg');
    const sc0 = VF.decalCount('scorch'), b0 = VF.stats.boom; T.aimAt({ x: car.x, y: car.y, z: car.z }, 0.7); G.sim(0.05); T.aimAt({ x: car.x, y: car.y, z: car.z }, 0.7); T.click();
    let t = 0; while (AR && AR.pj.length && t < 3) { tick(); t += 1 / 60; } tick();
    const k1 = VF.kinds(), li = Math.max(0, ...VF.lights()), c1 = VF.count(), ring = VF.decalCount('ring'); G.sim(1.5); const k2 = VF.kinds();
    ok('火箭打到車子分層爆炸：閃光照亮四周、火球、地面塵土衝擊波、碎片、拉長的火星、焦痕，火球燒完變黑煙往上竄（沒有方塊）', car.dead && VF.stats.boom - b0 >= 1 && (k1.flare || 0) >= 2 && (k1.fire || 0) >= 15 && (k1.dust || 0) >= 10 && (k1.spark || 0) >= 20 && c1.debris >= 8 && li > 3 && ring >= 1 && VF.decalCount('scorch') > sc0 && (k2.smoke || 0) > (k2.fire || 0) && G.fx.pool.every(q => !q.m.visible),
      '火 ' + (k1.fire || 0) + '、閃光 ' + (k1.flare || 0) + '、塵土 ' + (k1.dust || 0) + '、火星 ' + (k1.spark || 0) + '、碎片 ' + c1.debris + '、光 ' + li.toFixed(1) + '；1.5 秒後煙 ' + (k2.smoke || 0) + ' 火 ' + (k2.fire || 0));
    G.sim(8.5); const fl = VF.flames.filter(f => f.v === car), k3 = VF.kinds();
    ok('車子炸完車殼燒黑、繼續燒（10 秒後車上還有 3 處冒火冒煙）', car.charred && fl.length >= 3 && fl.every(f => U.dist(f.x, f.z, car.x, car.z) < 4) && (k3.fire || 0) > 5 && (k3.smoke || 0) > 5, '車上的火 ' + fl.length + ' 處、火 ' + (k3.fire || 0) + '、煙 ' + (k3.smoke || 0));
    // 油罐車比轎車炸得大、燒得久
    a = zone(); const sd = E.spawnVehicle('sedan', p.x + a.fx * 30 + a.fz * 10, p.z + a.fz * 30 - a.fx * 10, a.yaw), tk = E.spawnVehicle('tanker', p.x + a.fx * 34 - a.fz * 12, p.z + a.fz * 34 + a.fx * 12, a.yaw); G.sim(0.2);
    VF.boomLog.length = 0; E.explode(sd); tick(); const Rs = Math.max(0, ...VF.boomLog.map(b => b.R)); VF.boomLog.length = 0; E.explode(tk); tick(); const Rt = Math.max(0, ...VF.boomLog.map(b => b.R)), nt = VF.boomLog.length;
    const ft = VF.flames.filter(f => f.v === tk), fs = VF.flames.filter(f => f.v === sd);
    ok('油罐車爆炸比轎車大（整條罐子連環炸）、燒的地方多、燒得久', sd.dead && tk.dead && Rt > Rs * 1.8 && nt >= 3 && ft.length > fs.length && Math.min(...ft.map(f => f.dur)) > 40, '爆炸半徑 轎車 ' + Rs.toFixed(1) + ' m／油罐車 ' + Rt.toFixed(1) + ' m（' + nt + ' 次），起火 ' + fs.length + '／' + ft.length + ' 處');
    // 很多爆炸同時：粒子有上限、遠的減量，不會卡
    a = zone(); G.sim(2); const tm = n0 => { const r = []; for (let i = 0; i < n0; i++) { const t0 = performance.now(); tick(); T.render(); r.push(performance.now() - t0); } return r; }, avg = r => r.reduce((s, v) => s + v, 0) / r.length, med = r => r.slice().sort((x, y) => x - y)[r.length >> 1];
    const base = tm(30), live0 = VF.stats.live; VF.stats.peak = 0;
    for (let i = 0; i < 10; i++) { const x = p.x + a.fx * (16 + (i % 5) * 7) + a.fz * ((i / 5 | 0) * 14 - 7), z = p.z + a.fz * (16 + (i % 5) * 7) - a.fx * ((i / 5 | 0) * 14 - 7); VF.boom(x, W.groundY(x, z) + 0.8, z, 7, { kind: 'rocket' }); }
    const c10 = VF.count(), first = c10.alpha + c10.add - live0, hot = tm(120), cap = 1900;
    const nearN = (() => { const q = VF.count(); VF.boom(p.x + a.fx * 20, 1, p.z + a.fz * 20, 7, { kind: 'rocket' }); const r = VF.count(); return r.alpha + r.add - q.alpha - q.add; })(); tick();
    const farN = (() => { const q = VF.count(); VF.boom(p.x + a.fx * 220, 1, p.z + a.fz * 220, 7, { kind: 'rocket' }); const r = VF.count(); return r.alpha + r.add - q.alpha - q.add; })();
    ok('10 個爆炸同時：一格最多加 ' + VF.budget + ' 顆粒子、總數有上限、遠處的爆炸粒子少很多，畫面不卡', first <= VF.budget + 40 && VF.stats.peak <= cap && farN < nearN * 0.4 && med(hot) - med(base) < 8,
      '第一格加 ' + first + ' 顆、最多同時 ' + VF.stats.peak + ' 顆；每格中位數 ' + med(base).toFixed(1) + ' → ' + med(hot).toFixed(1) + ' ms（平均 ' + avg(base).toFixed(1) + ' → ' + avg(hot).toFixed(1) + '）；近 ' + nearN + '／遠 ' + farN + ' 顆');
    fresh(); E.clearWanted(); E.clearPolice(); for (const w of ['rpg']) delete p.weapons[w]; G.clock = 17; T.tp(ST.x, ST.z, ST.yaw);
  }
  // 24. 徒手出拳：雙拳護在下巴前，左刺拳→右直拳→左勾拳→右擺拳左右交替，拳頭伸到最長那一刻才打中，手指握成拳頭，第一人稱拳頭往前打，路人打架也用同一套拳
  {
    const tick = () => { G.tick(1 / 60); Input.endFrame(); }, V3 = THREE.Vector3, ATK = G.models.ATK, Q = W.spot('home');
    const setup = () => { fresh(); E.clearWanted(); E.clearPolice(); if (G.fpv.on) T.tap('KeyV'); T.tp(Q.x, Q.z, 0); clearAround(Q.x, Q.z, 40); G.setWeapon('fist'); G.cam.yaw = p.yaw = 0; p.lastAtk = -9; p.combo = 0; p.atkCd = 0; G.sim(0.2); };
    setup(); for (let i = 0; i < 50 && !p.h.sk; i++) G.sim(0.1);
    const sk = p.h.sk, inv = new THREE.Matrix4(), bp = nm => { sk.inner.updateMatrixWorld(true); inv.copy(sk.root.matrixWorld).invert(); const b = sk.inner.getObjectByName(nm); return b ? b.getWorldPosition(new V3()).applyMatrix4(inv) : new V3(); };
    const kn = S => bp('Bip01_' + S + '_Finger2'), curl = S => bp('Bip01_' + S + '_Finger22').distanceTo(bp('Bip01_' + S + '_Hand'));
    if (!sk) ok('徒手出拳（主角的人物模型沒載入）', false);
    else {
      G.sim(0.5); const open = curl('L'), res = [];
      for (let c = 0; c < 4; c++) { /* 每一拳：記下拳頭軌跡，打中那一格的位置 */
        p.atkCd = 0; const t0 = G.t; T.click(); const k = p.atkKind, A = ATK[k] || { dur: 0, hit: 0 }, S = k === 'jab' || k === 'hook' ? 'L' : 'R', O = S === 'L' ? 'R' : 'L', gz = kn(S).z;
        let zMax = -9, side = 0, hit = null, n0 = 0;
        while ((p.atkT > 0 || p.pendHit) && n0++ < 90) { const had = !!p.pendHit; tick(); const f = kn(S); zMax = Math.max(zMax, f.z); side = Math.max(side, Math.abs(f.x)); if (had && !p.pendHit) hit = { t: G.t - t0, f, o: kn(O), c: curl(S) }; }
        const straight = k === 'jab' || k === 'cross';
        const good = !!hit && Math.abs(hit.t - A.dur * A.hit) < 0.04 && hit.t > 0.12 && hit.o.y > 1.3 && (straight ? hit.f.z > zMax - 0.03 && hit.f.z > gz + 0.3 : side > 0.25 && Math.abs(hit.f.x) < 0.15 && hit.f.z > gz + 0.15);
        res.push({ k, S, good, hit });
        for (let j = 0; j < 120 && (p.atkCd > 0 || p.atkT > 0); j++) tick();
      }
      const names = res.map(r => r.k).join('、'), sides = res.map(r => r.S).join('');
      ok('四連拳：左刺拳→右直拳→左勾拳→右擺拳，左右手輪流出', names === 'jab、cross、hook、hookR' && sides === 'LRLR', names + '（' + sides + '）');
      ok('打中的那一刻：直拳伸到最遠、勾拳已經橫掃過身體中線，另一隻手護在下巴前', res.every(r => r.good), res.map(r => r.k + (r.hit ? ' ' + r.hit.t.toFixed(2) + ' 秒 前伸 ' + r.hit.f.z.toFixed(2) + ' m' : ' 沒打')).join('、'));
      const fist = res[0].hit ? res[0].hit.c : 9;
      ok('出拳時手指握成拳頭（不是張開的手掌）', fist < open * 0.6, '指尖到手腕 ' + (open * 100).toFixed(1) + ' → ' + (fist * 100).toFixed(1) + ' 公分');
      G.sim(0.4); const gL = kn('L'), gR = kn('R'); G.sim(2.2); const dL = kn('L');
      ok('打完雙拳留在下巴前護著，一陣子不打才放下', gL.y > 1.3 && gR.y > 1.3 && gL.z > 0.08 && gR.z > 0.08 && dL.y < 1.1, '護架 ' + gL.y.toFixed(2) + '／' + gR.y.toFixed(2) + ' m，放下 ' + dL.y.toFixed(2) + ' m');
    }
    { /* 打路人：按下去不會馬上扣血 */
      setup(); const n = E.spawnNPC({ type: 'civ', name: '沙包', x: p.x, z: p.z + 1.2, state: 'idle', hp: 300 }); n.noDrop = true; n.pause = 60;
      const hold = () => { n.x = p.x; n.z = p.z + 1.2; n.vx = n.vz = 0; }; hold(); G.sim(0.1); hold(); const h0 = n.hp; T.click(); const early = n.hp === h0; let tt = 1 / 60;
      while (n.hp === h0 && tt < 1) { hold(); tick(); tt += 1 / 60; }
      ok('拳頭打路人：按下去不會馬上扣血，拳頭伸到最長（約 0.15 秒）才打中', early && n.hp < h0 && tt > 0.12 && tt < 0.22, tt.toFixed(2) + ' 秒');
      E.removeNPC(n);
    }
    { /* 第一人稱 */
      setup(); T.tap('KeyV'); G.sim(0.6); const AR = G.fpv.on && G.fpv.dbg && G.fpv.dbg.AV.arms;
      if (!AR) ok('第一人稱出拳（手臂模型沒載入）', false);
      else {
        const hp = S => AR[S].hand.getWorldPosition(new V3()), r = []; p.lastAtk = -9; p.combo = 0;
        for (let c = 0; c < 2; c++) {
          p.atkCd = 0; const g = { L: hp('L'), R: hp('R') }; T.click(); const S = p.atkKind === 'jab' || p.atkKind === 'hook' ? 'L' : 'R', O = S === 'L' ? 'R' : 'L'; let n0 = 0;
          while (p.pendHit && n0++ < 60) tick();
          r.push({ S, d: hp(S).sub(g[S]), o: hp(O).distanceTo(g[O]) }); for (let j = 0; j < 120 && (p.atkCd > 0 || p.atkT > 0); j++) tick();
        }
        ok('第一人稱：左刺拳、右直拳都往前打向畫面中間，另一隻手留在下巴前', r[0].S === 'L' && r[1].S === 'R' && r.every(q => q.d.z < -0.14 && q.d.x * (q.S === 'L' ? 1 : -1) > 0.03 && q.o < 0.1), r.map(q => q.S + ' 往前 ' + (-q.d.z * 100).toFixed(0) + ' 公分、另一手動 ' + (q.o * 100).toFixed(0) + ' 公分').join('；'));
      }
      if (G.fpv.on) T.tap('KeyV');
    }
    { /* 路人打你：一樣的護架和拳，拳頭伸到最長才打到；踢腿照舊 */
      setup(); const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const m = E.spawnNPC({ type: 'civ', name: '打手', x: p.x + fx * 1.3, z: p.z + fz * 1.3, state: 'fight', hp: 300 }); m.aggr = true; m.weapon = null; m.cd = 0.3; m.noDrop = true;
      const seen = {}, lag = [], kick = [], grd = []; let st = -1, kd = null;
      for (let i = 0; i < 60 * 8; i++) {
        p.hp = Math.max(p.hp, 60); m.x = p.x + fx * 1.3; m.z = p.z + fz * 1.3; const was = m.atkT > 0, h0 = p.hp; tick();
        if (!was && m.atkT > 0) { st = G.t; kd = m.atkKind; seen[kd] = 1; }
        if (p.hp < h0 && st > 0 && ATK[kd]) { lag.push(G.t - st - ATK[kd].dur * ATK[kd].hit); st = -1; }
        if (m.atkT > 0 && m.atkKind === 'kick' && m.atkT < m.atkDur * 0.6) kick.push(!!m.h.fikOn);
        if (!(m.atkT > 0) && i > 30) grd.push(!!m.h.fikOn);
      }
      E.removeNPC(m); const punches = ['jab', 'cross', 'hook', 'hookR'].filter(k => seen[k]).length, gp = grd.filter(Boolean).length / Math.max(1, grd.length);
      ok('路人打架：雙拳護架、出刺拳直拳勾拳（踢腿照舊），拳頭伸到最長那一刻才打到你', punches >= 2 && lag.length >= 3 && lag.every(d => d > -0.005 && d < 0.04) && gp > 0.8 && !kick.some(Boolean),
        '出了 ' + Object.keys(seen).join('、') + '；打中時間誤差 ' + lag.map(d => (d * 1000).toFixed(0)).join('/') + ' 毫秒；護架 ' + (gp * 100).toFixed(0) + '%');
      p.hp = 100; fresh(); E.clearWanted(); T.tp(ST.x, ST.z, ST.yaw);
    }
  }
  // 29. 真人 NPC（韋辰、三元）：站在天晟醫院旁邊、不擋急診和老K 的店、按 E 聊天、挨打跑開會走回來、倒下過一陣子在原位重新出現、半夜也在、走遠再回來還在
  if (G.realnpc) {
    const RN = G.realnpc, IDS = ['weichen', 'sanyuan'], ck0 = G.clock, h = A.hospital, hs = RN.homes(), NM = { weichen: '韋辰', sanyuan: '三元' }, at = id => RN.npc[id] && !RN.npc[id].removed ? RN.npc[id] : null;
    const off = id => { const n = at(id); return n ? U.dist(n.x, n.z, hs[id].x, hs[id].z) : 99; }, home = id => !!at(id) && at(id).hp > 0 && off(id) < 0.5 && at(id).state === 'idle', settle = (ids, s) => { let t = 0; for (; t < s && !ids.every(home); t += 0.5) { E.clearWanted(); E.clearPolice(); G.sim(0.5); } return t; };
    try {
      fresh(); G.clock = 12; T.tp(h.cx, h.cz); G.sim(2); settle(IDS, 20);
      const bm = G.blackmkt && G.blackmkt.rm, dH = IDS.map(id => U.dist(hs[id].x, hs[id].z, h.cx, h.cz)), dB = bm ? IDS.map(id => U.dist(hs[id].x, hs[id].z, bm.x, bm.z)) : [99, 99];
      ok('韋辰、三元站在天晟醫院旁邊，不擋急診入口、不擋老K 的店、沒有站在車道上', IDS.every(id => home(id) && at(id).name === NM[id] && !W.hitsSolid(hs[id].x, hs[id].z, 0.3) && !W.onRoad(hs[id].x, hs[id].z)) && dH.every(d => d > 5 && d < 25) && dB.every(d => d > 15),
        '離急診 ' + dH.map(d => d.toFixed(0)).join('、') + ' m、離老K ' + dB.map(d => d.toFixed(0)).join('、') + ' m');
      const rdy = !!G.looks && !!G.people && G.people.ready && IDS.every(id => G.looks.ready(RN.DEF[id].rb));
      if (rdy) { for (const id of IDS) if (!RN.av[id]) RN.build(id, null); G.sim(0.5); }
      const belly = id => { const P = RN.av[id].geo.attributes.position.array; let m = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 2] > 98 && P[i + 2] < 122 && Math.abs(P[i]) < 16) m = Math.max(m, -P[i + 1]); return m; }; // 模型的綁定空間：z 往上、-y 往前（公分）
      const acc = id => RN.av[id].rnAcc ? RN.av[id].rnAcc.children.length : 0, bl = rdy ? IDS.map(belly) : [0, 0];
      ok('韋辰、三元的真人模型：各自的臉、頭髮（三元多眼鏡、兩耳耳機），韋辰肚子明顯比較大', !rdy || (IDS.every(id => at(id).h.sk && at(id).h.sk.av.name === 'RN:' + id) && acc('weichen') === 1 && acc('sanyuan') === 4 && bl[0] > bl[1] + 5), rdy ? '肚子往前 ' + bl.map(v => v.toFixed(0)).join('／') + ' 公分' : '模型還沒載完，略過');
      const talk = IDS.map(id => { const o = hs[id === 'weichen' ? 'sanyuan' : 'weichen'], q = hs[id], dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz) || 1, x = q.x + dx / l * 0.8 + Math.sin(q.yaw) * 0.7, z = q.z + dz / l * 0.8 + Math.cos(q.yaw) * 0.7;
        T.tp(x, z, Math.atan2(q.x - x, q.z - z)); G.sim(0.3); T.tap('KeyE'); const nm = G.busy ? UI.el.dname.textContent : '', who = nm.indexOf(NM[id]) === 0 && at(id).state === 'talk', nc = UI.D && UI.D.o.choices ? UI.D.o.choices.length : 0; toEnd(); T.tap(pickC('打招呼')); const hi = !!UI.D && UI.D.o.lines[0] === RN.DEF[id].hi; let k = 0; while (G.busy && k++ < 8) T.tap('KeyE'); UI.closeAll(); G.sim(0.3); return who && nc >= 5 && hi && at(id).state === 'idle' ? nm : '✘' + nm; });
      ok('站到韋辰、三元旁邊按 E 可以聊天（各自的台詞、三元標明是遊戲作者）', talk[0] === '韋辰' && /三元.*作者/.test(talk[1]), talk.join('、'));
      G.god = true; const w = at('weichen'); E.hurtNPC(w, 15, 'player', 'fist', 0.7, 0.7); G.sim(0.3); const ran = w.state; G.sim(2); T.tp(h.cx, h.cz); const far = off('weichen'), tb = settle(IDS, 120);
      ok('打韋辰一拳：會跑開，過一陣子自己走回原位', ran !== 'idle' && far > 1 && IDS.every(home), '挨打後 ' + ran + '、跑開 ' + far.toFixed(1) + ' m、' + tb.toFixed(0) + ' 秒後回到原位（差 ' + off('weichen').toFixed(2) + ' m）');
      const y0 = at('sanyuan'); E.hurtNPC(y0, 999, null, 'gun'); G.sim(1); const dead = y0.hp <= 0 && at('sanyuan') === y0; let tr = 0; for (; tr < 70 && (at('sanyuan') === y0 || !at('sanyuan')); tr++) G.sim(1); settle(IDS, 60); // 旁邊的人會被嚇跑，等走回來
      ok('三元被打倒：過一陣子在原位重新出現', dead && at('sanyuan') !== y0 && IDS.every(home), '倒下 ' + tr + ' 秒後回來、離原位 ' + off('sanyuan').toFixed(2) + ' m');
      G.clock = 2.5; G.sim(2); settle(IDS, 20); const night = IDS.every(home); G.clock = 12; T.tp(ST.x, ST.z, ST.yaw); G.sim(1); const gone = IDS.every(id => !at(id)); T.tp(h.cx, h.cz); G.sim(2); settle(IDS, 20);
      ok('半夜也站在那邊；走到很遠的地方再回來，兩個人都還在', night && gone && IDS.every(home), '半夜 ' + night + '、走遠收起來 ' + gone);
    } catch (e) { ok('第 29 段（真人 NPC）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { G.god = false; G.clock = ck0; fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
  }
  // 31. 真人 NPC 成蓉、王芳：站在醫院前那條路對面的人行道（隔著馬路跟韋辰、三元相望，兩人中間隔一棵行道樹、各離樹 2～4 公尺，不擋店門口和公車站、老K 的店）、一片片的長髮（手機少一半左右）、成蓉高領毛衣、王芳草莓髮夾、按 E 聊天、挨打跑開會回來、倒下在原位重新出現、半夜也在
  if (G.realnpc && G.realnpc.DEF.chengrong) {
    const RN = G.realnpc, IDS = ['chengrong', 'wangfang'], ALL = ['weichen', 'sanyuan', 'chengrong', 'wangfang'], ck0 = G.clock, h = A.hospital, hs = RN.homes(), NM = { chengrong: '成蓉', wangfang: '王芳' }, at = id => RN.npc[id] && !RN.npc[id].removed ? RN.npc[id] : null;
    const off = id => { const n = at(id); return n ? U.dist(n.x, n.z, hs[id].x, hs[id].z) : 99; }, home = id => !!at(id) && at(id).hp > 0 && off(id) < 0.5 && at(id).state === 'idle', settle = (ids, s) => { let t = 0; for (; t < s && !ids.every(home); t += 0.5) { E.clearWanted(); E.clearPolice(); G.sim(0.5); } return t; };
    const dd = (a, b) => U.dist(hs[a].x, hs[a].z, hs[b].x, hs[b].z);
    const wc = hs.weichen, tm = ((hs.chengrong.x + hs.wangfang.x) / 2 - wc.x) * wc.tx + ((hs.chengrong.z + hs.wangfang.z) / 2 - wc.z) * wc.tz, ob = W.safeCurb(wc.x + wc.tx * tm - wc.nx, wc.z + wc.tz * tm - wc.nz, 30, -1.6) /* 觀察點：韋辰這側人行道、正對兩個女生（離四個人都不到 45 公尺，不會換成遠處的簡化人形、也不會隔格才更新） */;
    try {
      fresh(); G.clock = 12; T.tp(ob.x, ob.z); G.sim(2); settle(ALL, 20);
      const bm = G.blackmkt && G.blackmkt.rm, dH = IDS.map(id => U.dist(hs[id].x, hs[id].z, h.cx, h.cz)), dB = bm ? IDS.map(id => U.dist(hs[id].x, hs[id].z, bm.x, bm.z)) : [99, 99], dW = IDS.map(id => dd(id, 'weichen')), sep = dd('chengrong', 'wangfang'), cross = IDS.every(id => W.onRoad((hs[id].x + hs.weichen.x) / 2, (hs[id].z + hs.weichen.z) / 2)), door = Math.min(...IDS.map(id => Math.min(...(W.rooms || []).filter(r => r.dx !== undefined && U.dist(hs[id].x, hs[id].z, r.dx, r.dz) < 4).map(r => Math.abs((hs[id].x - r.dx) * hs[id].tx + (hs[id].z - r.dz) * hs[id].tz)), 99))) /* 4 公尺內的店門：跟門口錯開多少（不站在門口正前方） */, g1 = hs.chengrong, g2 = hs.wangfang, gl = dd('chengrong', 'wangfang') || 1, tree = W.colliders.find(c => { if (!c.thin || c.h !== 3) return false; const x = (c.x0 + c.x1) / 2 - g1.x, z = (c.z0 + c.z1) / 2 - g1.z, u = (x * (g2.x - g1.x) + z * (g2.z - g1.z)) / (gl * gl), d = Math.abs(x * (g2.z - g1.z) - z * (g2.x - g1.x)) / gl; return u > 0.2 && u < 0.8 && d < 1.5; }) /* 兩人連線中間的行道樹（細碰撞框、3 公尺高） */, tD = tree ? IDS.map(id => U.dist(hs[id].x, hs[id].z, (tree.x0 + tree.x1) / 2, (tree.z0 + tree.z1) / 2)) : [0, 0], sc = G.vehicles.filter(v => v.parked && IDS.some(id => U.dist(v.x, v.z, hs[id].x, hs[id].z) < 1.3)).length /* 站的地方沒有停機車 */, bus = Math.min(...IDS.map(id => Math.min(...(W.busStops || []).map(b => U.dist(hs[id].x, hs[id].z, b.x, b.z)), 99)));
      ok('成蓉、王芳站在馬路對面的人行道（隔著馬路對著韋辰、三元，兩人中間隔一棵行道樹），不在車道上、不卡進房子、不站在店門口正前方、站的地方沒停機車、不擋公車站、離老K 的店遠', IDS.every(id => home(id) && at(id).name === NM[id] && !W.hitsSolid(hs[id].x, hs[id].z, 0.3) && !W.onRoad(hs[id].x, hs[id].z)) && cross && dW.every(d => d > 8 && d < 45) && !!tree && tD.every(d => d > 1.8 && d < 4.3) && door > 0.9 && sc === 0 && bus > 5 && dB.every(d => d > 15),
        '離韋辰 ' + dW.map(d => d.toFixed(1)).join('、') + ' m（中間是馬路 ' + cross + '）、兩人相距 ' + sep.toFixed(1) + ' m、中間的行道樹 ' + (tree ? '離兩人 ' + tD.map(d => d.toFixed(1)).join('、') + ' m' : '沒有') + '、跟店門口錯開 ' + (door > 50 ? '（4 m 內沒有門）' : door.toFixed(1) + ' m') + '、腳下停的機車 ' + sc + ' 台、離公車站 ' + bus.toFixed(0) + ' m、離老K ' + dB.map(d => d.toFixed(0)).join('、') + ' m');
      const rdy = !!G.looks && !!G.people && G.people.ready && IDS.every(id => G.looks.ready(RN.DEF[id].rb));
      if (rdy) { for (const id of IDS) if (!RN.av[id]) RN.build(id, null); G.sim(0.5); }
      const hairT = id => RN.av[id].geo.groups.filter(g => g.materialIndex === 2 || g.materialIndex === 3).reduce((a, g) => a + g.count / 3, 0), hn = rdy ? IDS.map(hairT) : [0, 0], fem = id => /^Female_/.test(RN.DEF[id].rb.face) && /^Female_/.test(RN.DEF[id].rb.cut);
      ok('成蓉、王芳的真人模型：女性的臉（Female 頭變形，不是男性頭）、Rocketbox 女性頭髮網格重新上色（不是程式長的髮片）、成蓉高領毛衣的領子、王芳頭上的草莓髮夾', !rdy || (IDS.every(id => at(id).h.sk && at(id).h.sk.av.name === 'RN:' + id && fem(id) && !RN.av[id].rnHairM) && hn.every(v => v > 300) && (RN.av.chengrong.rnExtra || []).length === 1 && !!RN.av.wangfang.rnAcc && RN.av.wangfang.rnAcc.children.length === 1),
        rdy ? '臉 ' + IDS.map(id => RN.DEF[id].rb.face).join('／') + '、頭髮 ' + IDS.map(id => RN.DEF[id].rb.cut).join('／') + '（髮片三角形 ' + hn.join('／') + '）、高領 ' + (RN.av.chengrong.rnExtra || []).length + '、髮夾 ' + (RN.av.wangfang.rnAcc ? RN.av.wangfang.rnAcc.children.length : 0) : '模型還沒載完，略過');
      { const hl = rdy ? IDS.map(id => RN.av[id].rnHairLen || { bot: 0, fl: 0, fr: 0 }) : [];
        ok('成蓉、王芳的長髮：後面垂到背上（頭骨頭以下 28 公分以上）、胸前左右各一束垂到胸口（18 公分以上）', !rdy || hl.every(h => h.bot < -28 && h.fl < -18 && h.fr < -18), rdy ? IDS.map((id, k) => NM[id] + ' 最低 ' + hl[k].bot + '、胸前左 ' + hl[k].fl + '／右 ' + hl[k].fr).join('；') + '（公分）' : '模型還沒載完，略過'); }
      const talk = IDS.map(id => { const o = hs[id === 'chengrong' ? 'wangfang' : 'chengrong'], q = hs[id], dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz) || 1, x = q.x + dx / l * 0.9, z = q.z + dz / l * 0.9; // 站在人行道上她旁邊（不要站到路邊，E 會變成上車）；路上有事嚇跑了就先等她走回來（之前看到有人被打、正要報警的話，靠近會跑掉，先把報警取消）
        settle([id], 40); { const n0 = at(id); if (n0 && n0.report && E.cancelCall) E.cancelCall(n0); } if (p.clean !== undefined) p.clean = 100; /* 玩家太久沒洗澡，女生靠近會嫌臭跑掉 */ T.tp(x, z, Math.atan2(q.x - x, q.z - z)); G.sim(0.3); T.tap('KeyE'); const nm = G.busy ? UI.el.dname.textContent : '', who = nm.indexOf(NM[id]) === 0 && at(id).state === 'talk', nc = UI.D && UI.D.o.choices ? UI.D.o.choices.length : 0; if (!UI.D) { const n = at(id), r = '✘' + NM[id] + '（沒有開對話：' + (n ? n.state + ' 距離 ' + U.dist(p.x, p.z, n.x, n.z).toFixed(1) : '不在') + (p.veh || p.car ? ' 在車上' : '') + (G.busy ? ' busy' : '') + '）'; UI.closeAll(); return r; } toEnd(); T.tap(pickC('打招呼')); const hi = !!UI.D && UI.D.o.lines[0] === RN.DEF[id].hi; let k = 0; while (G.busy && k++ < 8) T.tap('KeyE'); UI.closeAll(); G.sim(0.3); return who && nc >= 5 && hi && at(id).state === 'idle' ? nm : '✘' + nm; });
      ok('站到成蓉、王芳旁邊按 E 可以聊天（各自的台詞）', talk[0] === '成蓉' && talk[1] === '王芳', talk.join('、'));
      G.god = true; const c = at('chengrong'); E.hurtNPC(c, 15, 'player', 'fist', 0.7, 0.7); G.sim(0.3); const ran = c.state; G.sim(2); T.tp(ob.x, ob.z); const far = off('chengrong'), tb = settle(ALL, 180), nh = ALL.filter(id => !home(id)).map(id => NM[id] || id);
      ok('打成蓉一拳：會跑開（要過馬路回來），過一陣子自己走回原位', ran !== 'idle' && far > 1 && ALL.every(home), '挨打後 ' + ran + '、跑開 ' + far.toFixed(1) + ' m、' + tb.toFixed(0) + ' 秒後回到原位（差 ' + off('chengrong').toFixed(2) + ' m）' + (nh.length ? '、還沒回來：' + nh.join('、') + ' ' + nh.map(n => { const id = Object.keys(NM).find(k => NM[k] === n) || n, q = at(id); return q ? q.state + ' ' + off(id).toFixed(1) + 'm hp ' + q.hp : '不在'; }).join('／') : ''));
      { const w = at('wangfang'); G.sim(1); const hb = w && w.h.sk && w.h.sk.bones && w.h.sk.bones.head, idleW = w ? w.tiltW || 0 : 0, idleOn = !!hb && !!hb.userData.rnTq && hb.quaternion.equals(hb.userData.rnTq); if (w) w.x += 3; G.sim(1.5); const walkSt = w ? w.state : '', walkW = w ? w.tiltW || 0 : 1; settle(ALL, 40);
        ok('王芳站著的時候頭微微歪一邊（照片的神韻），走回原位的時候頭不歪', idleW > 0.9 && idleOn && walkSt !== 'idle' && walkW < 0.3 && ALL.every(home), '站著 ' + idleW.toFixed(2) + '、走路（' + walkSt + '）' + walkW.toFixed(2)); }
      const y0 = at('wangfang'); E.hurtNPC(y0, 999, null, 'gun'); G.sim(1); const dead = y0.hp <= 0 && at('wangfang') === y0; let tr = 0; for (; tr < 70 && (at('wangfang') === y0 || !at('wangfang')); tr++) G.sim(1); settle(ALL, 60);
      ok('王芳被打倒：過一陣子在原位重新出現', dead && at('wangfang') !== y0 && ALL.every(home), '倒下 ' + tr + ' 秒後回來、離原位 ' + off('wangfang').toFixed(2) + ' m');
      G.clock = 2.5; G.sim(2); settle(ALL, 20); const night = IDS.every(home), glw = id => RN.av[id] ? RN.av[id].mats[1].emissive.g : 0, glN = IDS.map(glw); G.clock = 12; G.sim(1); const glD = IDS.map(glw); T.tp(ST.x, ST.z, ST.yaw); G.sim(1); const gone = IDS.every(id => !at(id)); T.tp(ob.x, ob.z); G.sim(2); settle(ALL, 20);
      ok('成蓉、王芳半夜也站在那邊（臉有補光，不會被橘色燈照成又橘又暗）；走到很遠的地方再回來，兩個人都還在', night && gone && IDS.every(home) && (!rdy || (glN.every(v => v > 0.15) && glD.every(v => v < 0.08))), '半夜 ' + night + '、走遠收起來 ' + gone + '、臉的補光 半夜 ' + glN.map(v => v.toFixed(2)).join('／') + ' 中午 ' + glD.map(v => v.toFixed(2)).join('／'));
      { /* 這四個人不另外提示：走到醫院附近沒有字幕、地圖上不標「人」字和名字，靠近本人時按鍵提示才有名字；模型組好前有一般路人模型可以先站 */
        const NMS = ['韋辰', '三元', '成蓉', '王芳'], has = s => NMS.some(k => String(s).includes(k)), said = [], drew = [], sub0 = UI.sub, ft = CanvasRenderingContext2D.prototype.fillText; let pm = [];
        UI.sub = function (s) { said.push(String(s)); return sub0.apply(this, arguments); }; CanvasRenderingContext2D.prototype.fillText = function (s) { drew.push(String(s)); return ft.apply(this, arguments); };
        try {
          T.tp(ST.x, ST.z, ST.yaw); G.sim(1); T.tp(ob.x, ob.z); G.sim(3); settle(ALL, 20); UI.drawMaps(); const mo = UI.mapOpen; if (!mo) UI.toggleMap(true); const v = UI.bv, o = { cx: v.cx, cz: v.cz, s: v.s }; v.cx = ob.x; v.cz = ob.z; v.s = 1.5; UI.drawBig(); Object.assign(v, o); if (!mo) UI.toggleMap(false);
          pm = ALL.map(id => { const q = at(id); if (!q) return '不在'; T.tp(q.x + Math.sin(q.yaw) * 1.2, q.z + Math.cos(q.yaw) * 1.2, q.yaw + Math.PI); G.sim(0.3); return UI.el.prompt.textContent; });
        } finally { UI.sub = sub0; CanvasRenderingContext2D.prototype.fillText = ft; }
        const dummy = { h: { avFix: 'RN:x', sk: null } }, st = RN._stand ? RN._stand(dummy, 'chengrong') : false, bad = said.concat(drew).filter(has);
        ok('韋辰、三元、成蓉、王芳沒有另外的提示：走到醫院附近沒有字幕、小地圖和大地圖不標他們；靠近本人時按鍵提示才寫名字，可以交談', !bad.length && !drew.includes('人') && drew.length > 20 && pm.length === 4 && pm.every((s, i) => s.includes('交談') && s.includes(NMS[i])), '字幕 ' + said.length + ' 句、地圖上的字 ' + drew.length + ' 個、提到他們 ' + bad.length + ' 次；按鍵提示 ' + pm.join('／'));
        ok('模型組好前先用一般路人模型站著', st && /Female/.test(dummy.h.avFix), st ? dummy.h.avFix : '沒有替身'); }
    } catch (e) { ok('第 31 段（真人 NPC 成蓉、王芳）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { G.god = false; G.clock = ck0; fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
  }
  // 26. 車流不疊車、不插進房子：沒有紅綠燈的路口兩台同時到（一台等另一台過）、紅燈排隊不往前擠、熱鬧路口一分鐘取樣、停車位不壓房子
  { const NT = E.N_TRAFFIC, NC = E.N_CIV, Q = W.geo;
    const pen = (a, b) => { const fa = Math.sin(a.yaw), ga = Math.cos(a.yaw), fb = Math.sin(b.yaw), gb = Math.cos(b.yaw), dx = b.x - a.x, dz = b.z - a.z; let m = 1e9; for (const [ax, az] of [[fa, ga], [ga, -fa], [fb, gb], [gb, -fb]]) { const R = a.spec.len / 2 * Math.abs(fa * ax + ga * az) + a.spec.wid / 2 * Math.abs(ga * ax - fa * az) + b.spec.len / 2 * Math.abs(fb * ax + gb * az) + b.spec.wid / 2 * Math.abs(gb * ax - fb * az), q = R - Math.abs(dx * ax + dz * az); if (q <= 0) return 0; m = Math.min(m, q); } return m; };
    const inBld = v => { const f = [Math.sin(v.yaw), Math.cos(v.yaw)], hl = v.spec.len / 2 - 0.3, hw = v.spec.wid / 2 - 0.3; let hit = false; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0], [1, 0], [-1, 0]]) { const x = v.x + f[0] * hl * a + f[1] * hw * b, z = v.z + f[1] * hl * a - f[0] * hw * b; W.eachPoly(x - 0.01, z - 0.01, x + 0.01, z + 0.01, (poly, h) => { if (h >= 1 && Q.pip(poly, x, z)) { hit = true; return false; } }); if (hit) return true; } return false; };
    const aiAt = (type, e, fwd, s, cruise) => { const off = e.o ? 0 : Math.max(1.4, Math.min(e.w / 4, 3.4)), q = W.edgePt(e, s, off * (fwd ? 1 : -1)), v = E.spawnVehicle(type, q.x, q.z, Math.atan2(q.dx * (fwd ? 1 : -1), q.dz * (fwd ? 1 : -1)), { fuel: 1 }); v.ai = { e, fwd, s, off, cruise, next: null, stuck: 0, mode: 'lane' }; v.hwRi = -1; return v; };
    try {
      // 沒有紅綠燈的十字路口（巷子也算，車子本來就會開進巷子）：兩條路互相垂直，兩台車同時從兩邊開過來、都直走；挑離車站最近的
      let X = null, Xd = 1e9;
      for (let ji = 0; ji < W.junctions.length; ji++) {
        const J = W.junctions[ji]; if (!J || J.sig || !J.gnd || !J.e || J.e.length < 4) continue; const dj = U.dist(J.x, J.z, ST.x, ST.z); if (dj > 3000 || dj >= Xd) continue;
        const D = J.e.map(id => { const e = W.edges[id], toJ = e.b === ji, q = W.edgePt(e, toJ ? e.len - 1 : 1, 0); return { e, toJ, dx: q.dx * (toJ ? 1 : -1), dz: q.dz * (toJ ? 1 : -1) }; });
        const okA = d => !d.e.o && !d.e.mw && !d.e.market && d.e.c <= 9 && d.e.w >= 4;
        for (const a of D) for (const b of D) { if (a === b || Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.3) continue; const ao = D.find(o => o.dx * a.dx + o.dz * a.dz < -0.85), bo = D.find(o => o.dx * b.dx + o.dz * b.dz < -0.85); if (ao && bo && dj < Xd && [a, b, ao, bo].every(okA) && a.e.len >= J.r + 40 && b.e.len >= J.r + 40 && ao.e.len >= J.r + 30 && bo.e.len >= J.r + 30) { X = { J, ji, a, b, ao, bo }; Xd = dj; } }
      }
      if (X) {
        fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; G.god = true; const J = X.J; T.tp(J.x + 25, J.z + 25); clearAround(J.x, J.z, 160); for (const v of G.vehicles.slice()) if (v !== p.veh && !v.keep && U.dist(v.x, v.z, J.x, J.z) < 60) E.removeVeh(v);
        const put = (d, o) => { const s = d.toJ ? d.e.len - J.r - 22 : J.r + 22, v = aiAt('sedan', d.e, d.toJ, s, 11); v.speed = 8; return { v, nx: { e: o.e, fwd: o.e.a === X.ji, turn: false }, ex: o.e }; };
        const A1 = put(X.a, X.ao), B1 = put(X.b, X.bo), CS = [A1, B1]; let mx = 0, t = 0;
        for (; t < 20 && !(A1.dn && B1.dn); t += 0.1) { for (const c of CS) if (!c.dn && c.v.ai.e !== c.ex) c.v.ai.next = c.nx; G.sim(0.1); mx = Math.max(mx, pen(A1.v, B1.v)); for (const c of CS) if (c.v.ai.e === c.ex && U.dist(c.v.x, c.v.z, J.x, J.z) > J.r + 6) c.dn = true; }
        ok('沒有紅綠燈的路口兩台車同時到：一台停下來等另一台過去，不會交錯穿過對方', mx < 0.05 && t < 20, '最深重疊 ' + mx.toFixed(2) + ' m、兩台都過路口花 ' + t.toFixed(1) + ' 秒');
        E.removeVeh(A1.v); E.removeVeh(B1.v);
      } else ok('沒有紅綠燈的路口兩台車同時到（找不到測試路口）', false);
      // 紅燈排隊：前車停 25 秒，後面三台跟著停好，不會往前擠進前車
      let road = null; for (const e of W.edges) { if (e.c > 5 || e.mw || e.o || e.market || e.len < 140) continue; const a0 = W.edgePt(e, 20, 0), a1 = W.edgePt(e, 120, 0); if (U.dist(a0.x, a0.z, a1.x, a1.z) > 99 && U.dist(a0.x, a0.z, ST.x, ST.z) < 2500) { road = e; break; } }
      if (road) {
        fresh(); E.N_TRAFFIC = 0; E.N_CIV = 0; const q0 = W.edgePt(road, 80, 0); T.tp(q0.x, q0.z); clearAround(q0.x, q0.z, 200);
        const lead = aiAt('sedan', road, true, 110, 0.001), fl = [aiAt('hatch', road, true, 92, 11), aiAt('scooter', road, true, 80, 11), aiAt('suv', road, true, 68, 11)]; let mx = 0;
        for (let t = 0; t < 25; t += 0.25) { lead.speed = 0; lead.ai.s = 110; G.sim(0.25); const all = [lead, ...fl]; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) mx = Math.max(mx, pen(all[i], all[j])); }
        const gap = fl[0].ai.s < 110 && fl[0].ai.s > 110 - 12;
        ok('排隊等很久（25 秒）後面的車也不會往前擠進前車', mx < 0.05 && gap, '最深重疊 ' + mx.toFixed(2) + ' m、第二台停在前車後 ' + (110 - fl[0].ai.s - (lead.spec.len + fl[0].spec.len) / 2).toFixed(1) + ' m');
        [lead, ...fl].forEach(v => E.removeVeh(v));
      } else ok('排隊不往前擠（找不到測試道路）', false);
      // 車站前熱鬧路口：傍晚車流取樣一分鐘
      fresh(); E.N_TRAFFIC = NT; E.N_CIV = NC; G.god = true; G.clock = 17.5; T.tp(ST.x, ST.z, ST.yaw); E.repopulate(); G.sim(15);
      const lane = v => { const o = v.tow || v; return !!(o.ai && o.ai.mode !== 'free'); }, stopT = new Map(); // 只算車流裡的車（停著的、撞爛的車彼此不算）
      let nS = 0, cc = 0, cb = 0, spd = 0, nv = 0;
      for (let t = 0; t < 60; t += 0.5) { G.sim(0.5); nS++; const V = G.vehicles.filter(v => !v.removed && U.dist(v.x, v.z, p.x, p.z) < 150);
        for (let i = 0; i < V.length; i++) { const a = V[i]; if (a.ai && a.ai.mode !== 'free' && !a.ai.police) { nv++; spd += a.speed; stopT.set(a, a.speed < 0.5 ? (stopT.get(a) || 0) + 0.5 : 0); if (!(a.hwRi >= 0 && a.y > 0.6) && inBld(a)) cb++; } for (let j = i + 1; j < V.length; j++) { const b = V[j]; if (a.trl === b || b.trl === a || !(lane(a) || lane(b)) || Math.abs(a.y - b.y) > 2.5 || Math.abs(a.x - b.x) > 16 || Math.abs(a.z - b.z) > 16) continue; if (pen(a, b) > 0.25) cc++; } } }
      const live = [...stopT].filter(([v]) => !v.removed), jam = live.filter(([, s]) => s >= 45).length; // 一直停著超過 45 秒（紅燈最多 23 秒）＝卡死
      ok('車站前傍晚車流一分鐘：車子不疊在一起、沒有插進房子，車流照常在跑、沒有卡死不動的車', cc / nS < 0.15 && cb === 0 && jam <= Math.max(2, live.length * 0.1), '平均每刻重疊 ' + (cc / nS).toFixed(2) + ' 組、插進房子 ' + cb + ' 次、停超過 45 秒 ' + jam + '/' + live.length + ' 台、車流平均 ' + (spd / Math.max(1, nv) * 3.6).toFixed(0) + ' 公里');
      // 路邊停車位：放出來的車不壓到房子、牆、路燈
      let pk = 0, pb = 0; for (const s of E.parkSpots) { if (!s.v || s.v.removed) continue; pk++; if (!E.bodyClear(s.v.x, s.v.z, s.v.yaw, s.v.spec, true)) pb++; }
      ok('路邊停的車沒有壓到房子、牆、路燈、樹', pk >= 4 && pb === 0, pk + ' 台、壓到 ' + pb);
    } finally { E.N_TRAFFIC = NT; E.N_CIV = NC; G.god = false; if (p.veh) G.exitVehicle(true); T.tp(ST.x, ST.z); E.repopulate(); }
  }
  { /* 27. 火箭筒連發、警察火力弱化、裝備欄、警察掉防彈衣、常駐戰車（數字鍵 0） */
    const EQ = G.equip, AR = G.arms, VF = G.vfx, w0 = Object.assign({}, p.weapons), a0 = Object.assign({}, p.ammo), drop0 = EQ ? EQ.vestDrop : 0.3, ia = G.infAmmo;
    const tick = () => { G.tick(1 / 60); Input.endFrame(); };
    try {
      if (!EQ) throw new Error('沒有 G.equip（equip.js 沒載入）');
      // 27-1 火箭筒：按住一直發射，不用換彈匣；連發 3 秒畫面不會卡（粒子在上限內）
      fresh(); E.clearWanted(); E.clearPolice(); G.infAmmo = true; G.god = true; const S = W.spot('park'); T.tp(S.x, S.z, S.yaw); clearAround(p.x, p.z, 80); for (const v of G.vehicles.slice()) if (v !== p.veh && !v.keep && U.dist(v.x, v.z, p.x, p.z) < 80) E.removeVeh(v);
      p.weapons.rpg = true; G.fillAmmo(); AR.rl = null; AR.kickP = 0; G.setWeapon('rpg'); G.sim(0.3);
      const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), tg = { x: p.x + fx * 32, y: W.groundY(p.x + fx * 32, p.z + fz * 32), z: p.z + fz * 32 };
      let shots = 0, rl = false, worst = 0, sum = 0, maxPj = 0, maxP = 0; const sp0 = AR.spent; AR.spent = function (id) { if (id === 'rpg') shots++; return sp0.apply(this, arguments); };
      const b0 = AR.booms;
      try { for (let i = 0; i < 180; i++) { T.aimAt(tg, 0); Input.mb[0] = true; const t0 = performance.now(); tick(); const ms = performance.now() - t0; sum += ms; worst = Math.max(worst, ms); rl = rl || !!AR.rl; maxPj = Math.max(maxPj, AR.pj.length); const c = VF && VF.count ? VF.count() : null; if (c) maxP = Math.max(maxP, c.alpha + c.add); if (i % 30 === 0) { E.clearWanted(); E.clearPolice(); } } }
      finally { Input.mb[0] = false; AR.spent = sp0; }
      for (let i = 0; i < 40 && AR.pj.length; i++) G.sim(0.1);
      const booms = AR.booms - b0, hud = AR.hud();
      ok('火箭筒沒有間隔時間：按住 3 秒一直連發、不用換彈匣，爆炸照樣有，畫面不會卡（粒子在上限內）', shots >= 25 && !rl && booms >= 20 && maxP <= 1900 && sum / 180 < 45 && /連發/.test(hud),
        '3 秒發射 ' + shots + ' 發、爆炸 ' + booms + ' 次、換彈匣 ' + rl + '、天上最多 ' + maxPj + ' 顆、粒子最多 ' + maxP + '、每格平均 ' + (sum / 180).toFixed(1) + ' ms（最久 ' + worst.toFixed(0) + '）、畫面「' + hud + '」');
      G.god = false;
      // 27-2 警察火力弱化：兩顆星三個警察圍住、站著不動要撐比較久（改之前平均 3.8 秒），特勤也是；但還是會被打死
      const ttk = (stars, nCop, swat) => {
        fresh(); E.clearWanted(); E.clearPolice(); G.setWeapon('fist'); T.tp(ST.x, ST.z, Math.PI); for (const q of G.npcs.slice()) if (!q.keep && !q.mission && U.dist(q.x, q.z, p.x, p.z) < 80) E.removeNPC(q);
        p.hp = 100; p.armor = 0; const H = [0, 1, 5, 12, 24, 42][stars]; p.heat = H; p.wanted = stars; p.seen = true; p.lastSeen = { x: p.x, z: p.z }; E.dispatched = true;
        const cops = []; for (let i = 0; i < nCop; i++) { let x, z; for (let r = 20; r > 6; r -= 2) { const a = i / nCop * 6.283 + 0.3; x = p.x + Math.sin(a) * r; z = p.z + Math.cos(a) * r; if (!W.blocked(x, z, 0.5) && !W.segHit(x, z, p.x, p.z)) break; } const c = E.spawnCop(x, z, swat); c.state = 'fight'; cops.push(c); }
        let t = 0; for (; t < 90 && !p.dead; t += 0.25) { E.polT = 999; p.wanted = stars; p.heat = Math.max(p.heat, H); p.evadeT = 0; G.sim(0.25); }
        for (const c of cops) if (!c.removed) E.removeNPC(c); const r = p.dead ? t : 90; if (p.dead) G.sim(6); E.clearWanted(); E.clearPolice(); return r;
      };
      const t2 = [ttk(2, 3, false), ttk(2, 3, false)], t4 = [ttk(4, 5, true), ttk(4, 5, true)], av = a => a.reduce((x, y) => x + y, 0) / a.length, K = E.COPK;
      ok('警察火力弱化：傷害、準度、射速、射程都降低；兩顆星三個警察圍住站著不動要撐約 3 倍久，霹靂小組也慢一點，但還是會被打死', K.dmg < 1 && K.acc < 1 && K.rof > 1 && K.rng < 1 && av(t2) >= 7.5 && av(t2) < 60 && av(t4) >= 4 && av(t4) < 40,
        '兩顆星三個警察 ' + t2.map(x => x.toFixed(1)).join('、') + ' 秒（改之前約 3.8）、四顆星五個特勤 ' + t4.map(x => x.toFixed(1)).join('、') + ' 秒（改之前約 2.1）');
      // 27-3 裝備欄：手上的武器、身上的武器（縮圖）、防彈衣、戰車格都看得到；開槍時面板不會整個重畫（只改數字）
      fresh(); T.tp(ST.x, ST.z, ST.yaw); for (const w of ['pistol', 'smg', 'shotgun', 'rifle', 'rpg']) p.weapons[w] = true; G.fillAmmo(); p.armor = 60; G.setWeapon('rifle'); for (let i = 0; i < 40; i++) tick();
      const bar = EQ.el(), vis = !!bar && bar.style.display !== 'none' && bar.getBoundingClientRect().width > 100, txt = bar ? bar.textContent : '', imgs = bar ? bar.querySelectorAll('img').length : 0;
      const first = bar && bar.firstChild; Input.mb[0] = true; for (let i = 0; i < 40; i++) { tick(); if (i % 10 === 0) { E.clearWanted(); E.clearPolice(); } } Input.mb[0] = false; const same = bar && bar.firstChild === first;
      G.setWeapon('pistol'); for (let i = 0; i < 8; i++) tick(); const txt2 = bar ? bar.textContent : '';
      const r = bar ? bar.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 }, mm = document.getElementById('mapwrap').getBoundingClientRect(), noOverlap = r.left >= mm.right - 1 || r.bottom <= mm.top || r.top >= mm.bottom - 1; /* 手機放在小地圖下面 */
      ok('裝備欄：一直看得到手上的武器（彈匣／∞）、身上的武器（真的槍縮圖）、防彈衣剩多少、戰車（0）；開槍時面板不重畫、換槍會更新；不壓到小地圖', vis && /步槍/.test(txt) && /身上武器/.test(txt) && /60 \/ 100/.test(txt) && /戰車/.test(txt) && imgs >= 4 && same && /手槍/.test(txt2) && noOverlap,
        '看得到 ' + vis + '、縮圖 ' + imgs + ' 張、開槍時沒重畫 ' + same + '、內容「' + txt.replace(/\s+/g, ' ').slice(0, 60) + '…」、換手槍後「' + txt2.slice(0, 12) + '」');
      // 27-4 警察死掉掉防彈衣（約三成）：細緻的背心模型，撿到護甲補滿
      fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 40); for (const pk of G.pickups.slice()) if (pk.kind === 'armor' && pk.cop) E.removePickup(pk);
      let nd = 0; EQ.vestDrop = drop0; for (let i = 0; i < 30; i++) { const c = E.spawnCop(p.x + 6, p.z + 6, false); const n0 = G.pickups.filter(q => q.kind === 'armor' && q.cop).length; E.hurtNPC(c, 9999, null, 'gun'); if (G.pickups.filter(q => q.kind === 'armor' && q.cop).length > n0) nd++; E.removeNPC(c); }
      for (const pk of G.pickups.slice()) if (pk.kind === 'armor' && pk.cop) E.removePickup(pk);
      EQ.vestDrop = 1; const cop = E.spawnCop(p.x + 4, p.z, false); E.hurtNPC(cop, 9999, 'player', 'gun'); E.clearWanted(); E.clearPolice(); const pk = EQ.lastVest; let verts = 0, meshes = 0; if (pk && pk.g) pk.g.traverse(o => { if (o.isMesh) { meshes++; verts += o.geometry.attributes.position.count; } });
      p.armor = 10; if (pk) { p.x = pk.x; p.z = pk.z; } tick(); tick(); const got = p.armor === 100 && !!pk && pk.taken;
      ok('警察死掉約三成會掉防彈衣，是細緻的背心模型（不是方塊），撿到護甲補滿', nd >= 3 && nd <= 18 && verts > 3000 && meshes >= 3 && got, '打倒 30 個掉了 ' + nd + ' 件、模型 ' + verts + ' 個頂點 ' + meshes + ' 個物件、撿到後護甲 ' + p.armor);
      EQ.vestDrop = drop0;
      // 27-5 常駐戰車：按 0 叫到附近空的路面（不卡進房子、車子），再按一次開過來（只有一台），被打爆 45 秒後才能再叫
      fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); G.sim(0.5);
      const mine = () => G.vehicles.filter(v => v.mine && !v.removed && !v.dead);
      T.tap('Digit0'); G.sim(0.2); const v1 = EQ.tank.v, d1 = v1 ? U.dist(v1.x, v1.z, p.x, p.z) : -1, clear1 = !!v1 && E.bodyClear(v1.x, v1.z, v1.yaw, v1.spec, true) && EQ.freeAt(v1.x, v1.z, v1.yaw, v1.spec, v1) !== undefined && W.nearestEdge(v1.x, v1.z, 4, null) !== null;
      let carHit = 0; if (v1) for (const v of G.vehicles) if (v !== v1 && !v.removed && U.dist(v.x, v.z, v1.x, v1.z) < (v1.spec.len + v.spec.len) / 2 - 0.3 && U.dist(v.x, v.z, v1.x, v1.z) < 3.2) carHit++;
      const q = W.nearestEdge(p.x + 60, p.z + 40, 40); if (q) T.tp(q.x, q.z, 0); G.sim(0.5); T.tap('Digit0'); G.sim(0.2); const v2 = EQ.tank.v, d2 = v2 ? U.dist(v2.x, v2.z, p.x, p.z) : -1, one = mine().length;
      if (v2) { G.enterVehicle(v2); G.sim(0.2); } const inT = p.veh === v2; T.tap('Digit0'); G.sim(0.1); const stay = p.veh === v2; G.exitVehicle(true); G.sim(0.3);
      G.god = true; /* 站在爆炸的戰車旁邊，不要被炸死 */ if (v2) { E.damageVeh(v2, 1e6, false); G.sim(5.2); } const dead = !!v2 && v2.dead; T.tap('Digit0'); G.sim(0.2); const refused = EQ.tank.v === v2 && mine().length === 0; const al = p.wanted;
      G.sim(46); T.tap('Digit0'); G.sim(0.2); const v3 = EQ.tank.v, again = !!v3 && v3 !== v2 && !v3.dead && mine().length === 1;
      ok('常駐戰車：按 0 叫到附近空的路面（沒有卡進房子、車子），換個地方再按 0 同一台開過來（同時只有一台），被打爆後要等 45 秒才能再叫', !!v1 && d1 > 6 && d1 < 70 && clear1 && carHit === 0 && v2 === v1 && d2 > 6 && d2 < 70 && one === 1 && inT && stay && dead && refused && again && al === 0,
        '第一次 ' + d1.toFixed(1) + ' m、第二次同一台 ' + (v2 === v1) + ' ' + d2.toFixed(1) + ' m、只有 ' + one + ' 台、壓到車 ' + carHit + '、坐在上面再按不會動 ' + stay + '、打爆後馬上叫 ' + (refused ? '不行' : '可以') + '、45 秒後 ' + (again ? '叫到新的' : '沒叫到'));
      G.god = false; if (v3) E.removeVeh(v3); if (v2 && !v2.removed) E.removeVeh(v2); EQ.tank.v = null; EQ.tank.deadAt = -1e9;
    } catch (e) { ok('第 27 段（火箭連發、警察弱化、裝備欄、防彈衣、戰車）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { Input.mb[0] = false; G.god = false; G.infAmmo = ia; if (EQ) EQ.vestDrop = drop0; for (const k in p.weapons) if (!w0[k]) delete p.weapons[k]; Object.assign(p.weapons, w0); Object.assign(p.ammo, a0); if (p.veh) G.exitVehicle(true); fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
  }
  { /* 28. 常駐直升機：叫出、起飛、飛行、撞房子、屋頂降落、飛彈、導彈、被打爆 */
    const EQ = G.equip, HL = G.heli, AR = G.arms, w0 = Object.assign({}, p.weapons), KS = Input.keys; let v = null; const clr = () => { for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyC']) KS[k] = false; Input.mb[0] = false; };
    const fly = (keys, sec) => { for (const k of keys) KS[k] = true; for (let t = 0; t < sec; t += 0.25) { G.sim(0.25); E.clearWanted(); E.clearPolice(); p.hp = 100; } clr(); };
    const boom = x => { x.burn = 0; x.hp = 0; };
    try {
      if (!HL || !E.VSPEC.heli) throw new Error('沒有 G.heli（heli.js 沒載入）');
      fresh(); E.clearWanted(); E.clearPolice(); const S = W.spot('park'); T.tp(S.x, S.z, S.yaw); G.sim(0.4);
      // 28-1 按「-」叫出來、只有一台、上機、起飛、上升、前進、平移、轉向、下降、降落下機
      T.tap('Minus'); G.sim(0.3); v = EQ.heli.v; const d1 = v ? U.dist(v.x, v.z, p.x, p.z) : -1, free = !!v && !HL.blocked(v, v.x, v.z, v.y + 0.05); if (!v) throw new Error('按 - 沒有叫出直升機');
      const x0 = v.x; T.tap('Minus'); G.sim(0.2); const one = G.vehicles.filter(q => q.hl && !q.dead && !q.removed).length;
      let vt = 0, ms = 0; v.g.traverse(o => { if (o.isMesh) { ms++; vt += o.geometry.attributes.position.count; } });
      G.enterVehicle(v); const y0 = v.y; fly([], 2.2); fly(['Space'], 3); const y1 = v.y, air = v.hl.air; T.tap('KeyF'); G.sim(0.1); const noExit = p.veh === v;
      fly(['Space'], 3.5); G.cam.yaw = v.yaw; const a = { x: v.x, z: v.z, yaw: v.yaw }; fly(['KeyW'], 2); const fwd = (v.x - a.x) * Math.sin(a.yaw) + (v.z - a.z) * Math.cos(a.yaw); fly([], 5);
      const e = { x: v.x, z: v.z }; fly(['KeyD'], 2); const rt = (v.x - e.x) * -Math.cos(a.yaw) + (v.z - e.z) * Math.sin(a.yaw); fly([], 4);
      G.cam.yaw = U.angDiff(0, v.yaw + 1.5); const yw = v.yaw; fly([], 2.5); const turn = U.angDiff(yw, v.yaw), y2 = v.y; fly([], 1); const hover = Math.abs(v.y - y2);
      fly(['KeyC'], 25); const landed = !v.hl.air, spin = v.hl.rpm; if (landed) { T.tap('KeyF'); G.sim(0.3); } const out1 = !p.veh, onG = Math.abs(p.y - W.groundY(p.x, p.z)) < 0.6 || !!p.roof;
      ok('常駐直升機：按 - 叫到附近空地（只有一台），上機起飛、上升、前進、平移、機頭跟著鏡頭轉、放開會停在空中，天上不能下機，降落後可以下機', d1 > 5 && d1 < 85 && free && one === 1 && air && y1 > y0 + 5 && noExit && fwd > 20 && rt > 8 && turn > 1.1 && hover < 0.5 && landed && out1 && onG && vt > 8000,
        '叫到 ' + d1.toFixed(0) + ' m 外、' + one + ' 台、模型 ' + vt + ' 頂點／' + ms + ' 個物件、上升 ' + (y1 - y0).toFixed(1) + ' m、前進 ' + fwd.toFixed(0) + ' m、右移 ' + rt.toFixed(0) + ' m、轉 ' + turn.toFixed(2) + '、懸停晃動 ' + hover.toFixed(2) + '、降落 ' + landed + '、下機 ' + out1);
      // 28-2 撞房子：對著大樓全速飛 → 機身、旋翼都不會穿進去；從上面下來停在屋頂上，下機站在屋頂、可以再上機
      if (p.roof) { p.roof = null; } let b = null; const bl = []; for (const q of W.bldsNear(ST.x, ST.z, 520)) { if (q.t === 6 || q.m || q.h < 12 || q.h > 60) continue; const d = U.dist(q.cx, q.cz, ST.x, ST.z), w = Math.min(q.bb[2] - q.bb[0], q.bb[3] - q.bb[1]); if (d > 500 || w < 22 || q.a < 600 || !W.geo.pip(q.p, q.cx, q.cz)) continue; let mn = 1e9; for (let i = 0, n = q.p.length, j = n - 2; i < n; j = i, i += 2) mn = Math.min(mn, W.geo.near(q.cx, q.cz, q.p[j], q.p[j + 1], q.p[i], q.p[i + 1])[3]); if (mn < 64) continue; bl.push([mn - d, q]); }
      bl.sort((x, y) => y[0] - x[0]); for (let i = 0; i < Math.min(12, bl.length) && !b; i++) if (HL.spotOn(bl[i][1], bl[i][1].cx, bl[i][1].cz, 0)) b = bl[i][1];
      if (!b) throw new Error('找不到測試用的大樓'); T.tp(b.cx, b.bb[3] + 30, 0); if (v.removed || v.dead) throw new Error('直升機不見了'); Object.assign(v, { x: b.cx, z: b.cz - 70 - (b.bb[3] - b.bb[1]) / 2, yaw: 0, y: b.h * 0.6 }); let k = 0; while (HL.blocked(v, v.x, v.z, v.y, 0) && k++ < 30) v.z -= 4; Object.assign(v.hl, { vx: 0, vy: 0, vz: 0, rpm: 1, air: true }); p.x = v.x; p.z = v.z; W.ensure(v.x, v.z); v.y = b.h * 0.6; G.enterVehicle(v); G.cam.yaw = 0; let pen = 0, far = -1e9; const hp0 = v.hp;
      KS.KeyW = true; for (let i = 0; i < 360; i++) { G.cam.yaw = 0; G.tick(1 / 60); Input.endFrame(); if (W.geo.pip(b.cp || b.p, v.x, v.z) || HL.blocked(v, v.x, v.z, v.y - 0.02)) pen++; far = Math.max(far, v.z); } clr();
      const before = far < b.cz; fly(['KeyS'], 1); fly(['Space'], 7); const rs = HL.spotOn(b, b.cx, b.cz, v.yaw) || HL.spotOn(b, b.cx, b.cz, 0); Object.assign(v, { x: rs.x, z: rs.z, yaw: rs.yaw, y: b.h + 9 }); G.cam.yaw = rs.yaw; Object.assign(v.hl, { vx: 0, vy: 0, vz: 0, air: true, rpm: 1 }); fly(['KeyC'], 16); const onRoof = !v.hl.air && Math.abs(v.y - b.h) < 1.5; T.tap('KeyF'); G.sim(0.4);
      const rf = !!p.roof && Math.abs(p.y - b.h) < 0.5 && !p.veh; fly([], 1); const stand = Math.abs(p.y - b.h) < 0.5; G.enterVehicle(v); G.sim(2.6); const back = p.veh === v && !p.roof; fly(['Space'], 2); const up2 = v.y > b.h + 3;
      ok('直升機不會穿過房子：全速撞大樓會被擋在外面；可以降落在屋頂上、下機站在屋頂、再上機飛走', pen === 0 && before && onRoof && rf && stand && back && up2, '大樓高 ' + b.h.toFixed(0) + ' m、穿進去 ' + pen + ' 格、撞擊扣血 ' + Math.round(hp0 - v.hp) + '、屋頂降落 ' + onRoof + '、站在屋頂 ' + rf + '、再上機 ' + back + '、飛走 ' + up2);
      // 28-3 飛彈連發、導彈鎖定追蹤打爆車子（目標會動、不在正前方也追得到）
      fresh(); E.clearWanted(); G.god = true; v.hp = v.spec.hp; v.burn = 0; T.tp(S.x, S.z, S.yaw); EQ.summon('heli'); G.sim(0.2); clearAround(p.x, p.z, 120); G.enterVehicle(v); fly([], 2.2); fly(['Space'], 4.5);
      const tgt = E.spawnVehicle('sedan', 0, 0, 0, { fuel: 1 }); const aim = t => { const cp = G.camera.position; for (let i = 0; i < 3; i++) { const ex = t.x - cp.x, ez = t.z - cp.z; G.cam.yaw = Math.atan2(t.x - v.x, t.z - v.z); G.cam.pitch = Math.atan2(v.y + v.spec.camY - 0.8, Math.hypot(t.x - v.x, t.z - v.z)); G.tick(1 / 60); Input.endFrame(); } };
      let sx = v.x, sz = v.z; for (let r = 60; r < 140; r += 10) { let hit = false; for (let i = 0; i < 24 && !hit; i++) { const a0 = i / 24 * 6.283, x = v.x + Math.sin(a0) * r, z = v.z + Math.cos(a0) * r, dy = 0.8 - v.y - 1.6, L = Math.hypot(r, dy); if (W.blocked(x, z, 2) || W.obstacleH(x, z, 3) > 0.3) continue; if (W.rayHit(v.x, v.y + 1.6, v.z, (x - v.x) / L, dy / L, (z - v.z) / L, L, true) < L - 2) continue; sx = x; sz = z; hit = true; } if (hit) break; }
      T.place(tgt, sx, sz, 0.7); fly([], 0.1); const r0 = HL.stats.rockets, m0 = HL.stats.missiles; for (let i = 0; i < 100; i++) aim(tgt); Input.mb[0] = false; const L = HL.lock, locked = !!L && L.k >= 1 && L.t === tgt, bx = document.getElementById('hlLock'), seeBox = !!bx && bx.style.display !== 'none' && bx.className === 'ok';
      Input.mpressed[2] = true; G.tick(1 / 60); Input.endFrame(); const pj = HL.lastMissile, fired = HL.stats.missiles === m0 + 1, homed = !!pj && pj.home === tgt; let minD = 1e9; tgt.speed = 0; for (let i = 0; i < 600 && pj && AR.pj.indexOf(pj) >= 0; i++) { if (!tgt.dead) { tgt.x += Math.sin(0.7) * 6 / 60; tgt.z += Math.cos(0.7) * 6 / 60; } G.tick(1 / 60); Input.endFrame(); minD = Math.min(minD, Math.hypot(pj.x - tgt.x, pj.y - tgt.y - 0.8, pj.z - tgt.z)); } const killed = tgt.dead || tgt.hp <= 0;
      G.cam.pitch = 0.5; Input.mb[0] = true; for (let i = 0; i < 120; i++) { G.tick(1 / 60); Input.endFrame(); if (i % 30 === 0) { E.clearWanted(); E.clearPolice(); } } Input.mb[0] = false; const rk = HL.stats.rockets - r0; for (let i = 0; i < 30 && AR.pj.length; i++) G.sim(0.2);
      ok('直升機武器：按住左鍵飛彈連發；準心對著車子會出現鎖定框（變紅＝鎖定），右鍵導彈會自己追著移動的目標打爆', locked && seeBox && fired && homed && killed && minD < 5 && rk >= 12 && v.hp > 0, '鎖定 ' + locked + '、框 ' + seeBox + '、導彈最近離目標 ' + minD.toFixed(1) + ' m、車子打爆 ' + killed + '、2 秒飛彈 ' + rk + ' 發、直升機 hp ' + Math.round(v.hp));
      if (!tgt.removed) E.removeVeh(tgt);
      // 28-4 被打爆：冒火打轉往下掉（落地前不會炸），爆炸後馬上叫不到、45 秒後可以再叫
      if (p.veh !== v) G.enterVehicle(v); const hh = v.y; E.damageVeh(v, 1e6, false); G.sim(0.6); const alive = !v.dead && v.burn > 0; for (let i = 0; i < 80 && v.hl.air; i++) G.sim(0.25); const ground = !v.hl.air && !v.dead; T.tap('KeyF'); G.sim(0.2); const jump = !p.veh; G.sim(4); const dead = v.dead; T.tap('Minus'); G.sim(0.2); const ref = EQ.heli.v === v; G.sim(46); T.tap('Minus'); G.sim(0.2); const v2 = EQ.heli.v, again = !!v2 && v2 !== v && !v2.dead;
      ok('直升機被打爆：冒火往下掉、落地後來得及跳出去才爆炸；馬上叫不到，45 秒後可以再叫一台', alive && ground && jump && dead && ref && again, '從 ' + hh.toFixed(0) + ' m 掉下來、落地還沒爆 ' + ground + '、跳出去 ' + jump + '、爆炸 ' + dead + '、馬上叫 ' + (ref ? '不行' : '可以') + '、之後 ' + again);
      if (v2 && v2 !== v) E.removeVeh(v2); if (!v.removed) E.removeVeh(v); EQ.heli.v = null; EQ.heli.deadAt = -1e9;
    } catch (e) { ok('第 28 段（直升機）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { clr(); G.god = false; for (const k in p.weapons) if (!w0[k]) delete p.weapons[k]; Object.assign(p.weapons, w0); if (p.veh) G.exitVehicle(true); if (p.roof) { p.roof = null; if (W.roofDoor) G.scene.remove(W.roofDoor); } for (const q of G.vehicles.slice()) if (q.hl) E.removeVeh(q); if (EQ) EQ.heli.v = null; fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
  }
  { /* 32. 五星通緝：警方出動戰車、直升機（警方塗裝、威力兩成、最多各 1 台、星數降下來就撤走、打得爆、坐在自己的戰車裡也會被打、手機減量） */
    const CH = G.copHeavy, HL = G.heli, AR = G.arms, q0 = G.quality, L0 = AR.launch, rec = []; let own = null;
    const noCops = () => { E.polT = 999; for (const n of G.npcs.slice()) if (n.type === 'cop' && n.temp) E.removeNPC(n); for (const v of G.vehicles.slice()) if (v.police && v.ai) E.removeVeh(v); };
    try {
      if (!CH) throw new Error('沒有 G.copHeavy（copheavy.js 沒載入）');
      fresh(); E.clearWanted(); E.clearPolice(); const ST = W.spot('station'); T.tp(ST.x, ST.z, ST.yaw); G.sim(0.5);
      AR.launch = function (id, x, y, z, dx, dy, dz, cp, owner, o) { if (owner === 'police') rec.push({ kind: o.kind, D: o.D, R: o.R, vel: o.vel }); return L0.apply(this, arguments); };
      CH.on = true; G.god = true; p.wanted = 5; p.seen = true; E.polT = 0; const s0 = Object.assign({}, CH.stats);
      const hold5 = (sec, x, z) => { for (let t = 0; t < sec; t += 0.25) { E.wave.over = 0; /* 測試裡一直是五星 */ p.wanted = 5; p.evadeT = 0; p.seen = true; p.x = x === undefined ? ST.x : x; p.z = z === undefined ? ST.z : z; p.hp = Math.max(p.hp, 60); G.sim(0.25); } };
      // 32-1 五星：出動戰車和直升機、警方塗裝、沿路開過來、不穿房子、一直叫也最多各 1 台
      let tIn = -1, hIn = -1, bad = 0, maxT = 0, maxH = 0, minTD = 1e9, tk = null, hl = null;
      for (let t = 0; t < 60; t += 0.25) {
        hold5(0.25); if (CH.tank) tk = CH.tank; if (CH.heli) hl = CH.heli; if (tIn < 0 && CH.tank) tIn = t; if (hIn < 0 && CH.heli) hIn = t;
        const us = CH.units().filter(v => !v.dead); maxT = Math.max(maxT, us.filter(v => v.copUnit === 'tank').length); maxH = Math.max(maxH, us.filter(v => v.copUnit === 'heli').length);
        if (CH.tank) { minTD = Math.min(minTD, U.dist(CH.tank.x, CH.tank.z, p.x, p.z)); if (W.collide({ x: CH.tank.x, z: CH.tank.z }, 0.8)) bad++; }
        if (CH.heli && HL.blocked(CH.heli, CH.heli.x, CH.heli.z, CH.heli.y, CH.heli.yaw)) bad++;
        if (t > 30 && t < 31) for (let i = 0; i < 8; i++) CH.update(0.02);
      }
      const look = v => !!(v && v.gopt.police && v.cop && v.cop.dec.length >= 4 && v.cop.bars.length >= 1), lit = v => !!(v && v.cop.bars.some(b => b.L.some(q => q.m.material.isMeshBasicMaterial)));
      ok('五星通緝：警方出動戰車和直升機（深藍警方塗裝、「警察 POLICE」字樣、紅藍警示燈會閃），戰車沿著馬路開過來，兩台都不會穿進房子，一直叫也最多各 1 台', tIn >= 0 && hIn >= 0 && look(tk) && look(hl) && lit(tk) && lit(hl) && minTD < 100 && bad === 0 && maxT === 1 && maxH === 1,
        '戰車 ' + tIn + ' 秒到、最近 ' + Math.round(minTD) + ' m、直升機 ' + hIn + ' 秒到、塗裝 ' + look(tk) + '/' + look(hl) + '、警示燈 ' + lit(tk) + '/' + lit(hl) + '、穿房子 ' + bad + ' 格、最多 ' + maxT + '／' + maxH + ' 台');
      // 32-2 威力：主砲 0.2 倍、直升機飛彈 0.3 倍、導彈 0.25 倍，都比玩家的弱；真的有開砲、射飛彈、發導彈
      const by = k => rec.filter(q => q.kind === k), sh = by('shell'), rk = rec.filter(q => q.kind === 'rocket' && q.vel > 50), ms = rec.filter(q => q.kind === 'rocket' && q.vel <= 50), eq = (a, b) => Math.abs(a - b) < 0.01;
      const pw = sh.length && rk.length && ms.length && sh.every(q => eq(q.D, 430 * 0.2) && eq(q.R, 8.5 * 0.6)) && rk.every(q => eq(q.D, 170 * 0.3) && eq(q.R, 5.5 * 0.7)) && ms.every(q => eq(q.D, 520 * 0.25) && eq(q.R, 7.5 * 0.6));
      ok('警方戰車、直升機的威力比玩家版弱（主砲 430→86、飛彈 170→51、導彈 520→130，爆炸範圍也比較小）', !!pw, '主砲 ' + sh.length + ' 發（' + (sh[0] ? sh[0].D : '-') + '）、飛彈 ' + rk.length + ' 發（' + (rk[0] ? rk[0].D : '-') + '）、導彈 ' + ms.length + ' 枚（' + (ms[0] ? ms[0].D : '-') + '）');
      // 32-3 手機、省電畫質：直升機一次射 3 發（電腦 4 發）
      const burst = () => { const c = CH.heli && CH.heli.copAI; if (!c) return -1; for (let k = 0; k < 12; k++) { c.rk = 0; c.burst = 0; const r0 = CH.stats.rockets; hold5(1); if (CH.stats.rockets > r0) return CH.stats.rockets - r0; } return -1; };
      const bPC = burst(); G.quality = 0; const bLow = burst(); G.quality = q0;
      ok('手機／省電畫質：警方直升機一次射的飛彈比電腦少（4 發對 5 發），主砲的火光煙霧也減量', bPC === 5 && bLow === 4, '電腦 ' + bPC + ' 發、手機 ' + bLow + ' 發');
      // 32-4 導彈閃得掉：站著不動會被打中；往旁邊跑就閃掉
      const park = W.spot('park'), mis = run => {
        E.clearPolice(); noCops(); T.tp(park.x, park.z, park.yaw); G.sim(0.3); CH.cdT = 999; const h = CH.spawnHeli(park.x + 70, park.z, W.groundY(park.x, park.z) + 30); const c = h.copAI; c.rk = 999; c.ms = 999; c.R = 70;
        for (let i = 0; i < 16; i++) { hold5(0.25, park.x, park.z); noCops(); } const m0 = CH.stats.missiles; let px = park.x, pz = park.z, hp0 = 0, bm = null;
        for (let i = 0; i < 12 && CH.stats.missiles === m0; i++) { c.ms = 0; c.los = true; hold5(0.25, px, pz); noCops(); }
        hp0 = p.hp; const pj = CH.lastMissile, b0 = AR.lastBoom; const dx = -(h.z - pz), dz = h.x - px, dl = Math.hypot(dx, dz) || 1;
        for (let i = 0; i < 60 && AR.pj.includes(pj); i++) { if (run) { px += dx / dl * 7.4 / 12; pz += dz / dl * 7.4 / 12; } G.god = false; p.hp = 100; hp0 = 100; p.wanted = 5; p.x = px; p.z = pz; G.sim(1 / 12); noCops(); }
        bm = AR.lastBoom !== b0 ? AR.lastBoom : null; const hurt = 100 - p.hp; G.god = true; p.hp = 100; if (!h.removed) E.removeVeh(h);
        return { fired: CH.stats.missiles > m0, d: bm ? Math.hypot(bm.x - px, bm.z - pz) : -1, hurt };
      };
      const st = mis(false), rn = mis(true);
      ok('警方導彈閃得掉：站著不動會被打中受傷；往旁邊跑（轉彎慢、最後一段不修正）就閃掉', st.fired && rn.fired && st.hurt > 5 && st.hurt < 100 && rn.hurt === 0 && rn.d > 3, '站著：離爆點 ' + st.d.toFixed(1) + ' m、扣 ' + Math.round(st.hurt) + ' 血；跑開：離爆點 ' + rn.d.toFixed(1) + ' m、扣 ' + Math.round(rn.hurt) + ' 血');
      // 32-5 打得爆：戰車變殘骸、直升機冒火掉下來才爆；警方的不能上；之後 60 秒內不會再派
      E.clearPolice(); noCops(); T.tp(ST.x, ST.z, ST.yaw); G.sim(0.3);
      const t2 = CH.spawnTank(ST.x + 40, ST.z, 0), h2 = CH.spawnHeli(ST.x - 40, ST.z), noRide = E.reachDist(t2, p.x, p.z) > 1e8 && E.reachDist(h2, p.x, p.z) > 1e8, sT = CH.stats.spawnT, sH = CH.stats.spawnH;
      E.damageVeh(t2, 1e6, true); E.damageVeh(h2, 1e6, true); G.sim(0.5); const falling = !h2.dead && h2.hl.air && h2.burn > 0, hy0 = h2.y;
      for (let i = 0; i < 60 && !(t2.dead && h2.dead); i++) { hold5(0.25); noCops(); }
      const fl = HL.floorAt(h2.x, h2.z, h2.y + 1, h2.yaw), down = h2.dead && h2.y - fl < 1.5; hold5(20); noCops();
      ok('警方戰車、直升機打得爆：戰車變燒黑的殘骸，直升機冒火打轉掉下來、落地才爆；警方的不能搶來開；打爆後 60 秒內不再派', noRide && t2.dead && falling && down && CH.stats.spawnT === sT && CH.stats.spawnH === sH && CH.cdT > 0 && CH.cdH > 0,
        '不能上 ' + noRide + '、戰車殘骸 ' + t2.dead + '、直升機從 ' + Math.round(hy0 - fl) + ' m 掉下來 ' + falling + '／落地 ' + down + '、冷卻 ' + Math.round(CH.cdT) + ' 秒、新派 ' + (CH.stats.spawnT - sT) + '／' + (CH.stats.spawnH - sH));
      // 32-6 坐在自己的戰車裡也會被打，但撐得住
      E.clearPolice(); noCops(); CH.cdT = CH.cdH = 0; T.tp(ST.x, ST.z, ST.yaw); G.sim(0.3); own = G.tank.spawn(ST.x, ST.z, ST.yaw); own.mine = true; own.stolen = true; G.enterVehicle(own); G.god = false; p.hp = 100; p.armor = 0;
      const ot = CH.spawnTank(ST.x + 60, ST.z + 10, -1.5), oh = CH.spawnHeli(ST.x - 50, ST.z), vh0 = own.hp, sh0 = CH.stats.shells + CH.stats.rockets + CH.stats.missiles;
      for (let t = 0; t < 40 && !p.dead; t += 0.25) { p.wanted = 5; p.evadeT = 0; p.seen = true; G.sim(0.25); noCops(); }
      const hitN = CH.stats.shells + CH.stats.rockets + CH.stats.missiles - sh0;
      ok('坐在自己的戰車裡，警方戰車、直升機一樣會開火打你（車子會受損），但撐得住', hitN > 5 && (own.hp < vh0 || p.hp < 100) && !p.dead && !own.dead, '40 秒打了 ' + hitN + ' 發、戰車 ' + Math.round(vh0) + '→' + Math.round(own.hp) + '、人 ' + Math.round(p.hp) + ' 血');
      G.god = true; if (p.veh) G.exitVehicle(true); E.removeVeh(own); own = null;
      // 32-7 星數降到 5 以下：撤走（直升機飛走、戰車開走後收掉），也不會再派
      E.clearPolice(); noCops(); CH.cdT = CH.cdH = 0; p.wanted = 5; hold5(1); const lt = CH.spawnTank(ST.x + 60, ST.z, 0), lh = CH.spawnHeli(ST.x - 60, ST.z); hold5(2);
      E.clearWanted(); p.wanted = 4; const sT3 = CH.stats.spawnT + CH.stats.spawnH; let gone = -1; for (let t = 0; t < 60; t += 0.5) { p.wanted = 4; G.sim(0.5); noCops(); if (gone < 0 && lt.removed && lh.removed) gone = t; }
      ok('星數降到 5 顆以下：警方戰車、直升機撤走（離開後收掉），不再補', gone >= 0 && CH.stats.spawnT + CH.stats.spawnH === sT3 && CH.units().length === 0, (gone >= 0 ? gone + ' 秒後都走了' : '還在') + '、新派 ' + (CH.stats.spawnT + CH.stats.spawnH - sT3));
    } catch (e) { ok('第 32 段（警方戰車、直升機）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { AR.launch = L0; G.quality = q0; G.god = false; if (p.veh) G.exitVehicle(true); if (own && !own.removed) E.removeVeh(own); if (CH) { CH.clear(); CH.on = false; } E.clearWanted(); E.clearPolice(); p.hp = 100; }
  }
  // 30. 背包、身上的武器：每把沒拿在手上的武器都看得到、拿起來的那把從身上消失、不擋第一人稱、坐躺放旁邊；警察和幫派身上的武器
  if (G.gear) {
    const GR = G.gear, w30 = Object.assign({}, p.weapons), a30 = Object.assign({}, p.ammo), ck30 = G.clock, made = [];
    const BACK = ['rpg', 'machete', 'bat', 'sniper', 'dbarrel', 'lmg', 'shotgun', 'ashotgun', 'gl', 'smg', 'rifle', 'micro', 'knife', 'pdw'], HOL = ['pistol', 'revolver', 'hpistol', 'mpistol'], ALL = BACK.concat(HOL).filter(id => WEAPONS[id]);
    const seen = o => { let q = o, top = null; for (; q; q = q.parent) { if (!q.visible) return false; top = q; } return top === G.scene; }, step = n => { for (let i = 0; i < n; i++) { G.tick(1 / 60); Input.endFrame(); } };
    const settle30 = () => { for (let i = 0; i < 6; i++) { step(2); GR.flush(); } step(3); }, gunOf = (r, id) => r && (r.items[id] || r.hol[id]), here = (r, id) => { const q = gunOf(r, id); return !!q && seen(q.gun) && q.gun.geometry.attributes.position.count > 20; };
    const loose = () => { let n = 0; G.scene.traverse(o => { if (o.isMesh && seen(o)) for (let q = o; q; q = q.parent) if (q.name && (q.name === 'gear:skin' || q.name.indexOf('gear:Bip') === 0)) { let pl = false; for (let z = q; z; z = z.parent) if ((p.h.sk && z === p.h.sk.root) || z === p.h.g) pl = true; /* 第一人稱、坐在車裡時主角沒有真人模型；旁邊揹裝備的警察、幫派不算 */ if (pl) n++; break; } }); return n; };
    try {
      fresh(); E.clearWanted(); E.clearPolice(); G.clock = 12; T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 25); for (let i = 0; i < 20 && !p.h.sk; i++) G.sim(0.25);
      p.weapons = { fist: true }; G.setWeapon('fist'); settle30(); const r0 = GR.player();
      ok('一開始就背著背包（蒙皮的肩帶、腰帶跟著身體的骨頭）', !!r0 && r0.inst === p.h.sk && seen(r0.pack) && Object.keys(r0.skins).length === 4 && seen(r0.skins.sf) && r0.skins.sf.skeleton.bones.length > 40 && r0.S.B.pk.fab.attributes.position.count > 2000, r0 ? '背包 ' + r0.S.B.pk.fab.attributes.position.count + ' 個頂點' : '沒有背包' + (GR.err ? '：' + GR.err : ''));
      for (const id of ALL) p.weapons[id] = true; if (G.fillAmmo) { const ia = G.infAmmo; G.infAmmo = true; G.fillAmmo(); G.infAmmo = ia; } settle30(); const r1 = GR.player();
      const miss = ALL.filter(id => !here(r1, id)), dim = r1 ? r1.S.back.list.filter(q => q.vis < 0.3).map(q => q.id) : ALL; const bx = new THREE.Box3(), pt = new THREE.Vector3(), far = []; if (r1) for (const id of ALL) { const q = gunOf(r1, id); if (!q) continue; q.gun.updateWorldMatrix(true, false); bx.setFromBufferAttribute(q.gun.geometry.attributes.position).applyMatrix4(q.gun.matrixWorld).getCenter(pt); if (Math.hypot(pt.x - p.x, pt.z - p.z) > 1 || pt.y < p.y + 0.3 || pt.y > p.y + 2.4) far.push(id); }
      ok('身上 ' + ALL.length + ' 把武器每一把都看得到（長槍刀棍在背上、手槍在腰間槍套），沒有被擋住', !!r1 && !miss.length && !dim.length && !far.length, miss.length ? '沒有：' + miss.join(',') : dim.length ? '被擋住：' + dim.join(',') : far.length ? '位置怪：' + far.join(',') : '最少露出 ' + Math.round(Math.min(...r1.S.back.list.map(q => q.vis)) * 100) + '%');
      const bad = []; for (const id of ALL) { G.setWeapon(id); step(6); const r = GR.player(); if (p.h.heldId !== id || here(r, id) || ALL.some(o => o !== id && !here(r, o))) bad.push(id); } G.setWeapon('fist'); step(4);
      ok('切換武器：拿在手上的那把從身上消失，收起來就回到原位', !bad.length && ALL.every(id => here(GR.player(), id)), bad.join(',') || ALL.length + ' 把都試過');
      { // 各種動作：身體沒有跑進背包、武器裡面
        let mx = 0, at = '', n = 0; const chk = k => { const c = GR.clip(5); if (!c) return; n++; const v = c.pack + Object.keys(c.items).reduce((s, q) => s + c.items[q], 0); if (v > mx) { mx = v; at = k + ' ' + JSON.stringify(c.items) + ' 背包 ' + c.pack; } };
        const keys = (ks, k, m, f) => { for (const q of ks) Input.keys[q] = true; for (let i = 0; i < m; i++) { step(f); chk(k); } for (const q of ks) Input.keys[q] = false; };
        step(20); chk('站著'); keys(['KeyW'], '走路', 5, 6); keys(['KeyW', 'ShiftLeft'], '跑步', 10, 5); step(30); T.tap('Space'); for (let i = 0; i < 12; i++) { step(5); chk('跳'); } step(30); G.toggleCrouch(); for (let i = 0; i < 4; i++) { step(8); chk('蹲'); } G.toggleCrouch(); step(30);
        for (let i = 0; i < 6; i++) { Input.mpressed[0] = true; step(1); for (let k = 0; k < 4; k++) { step(4); chk('揮拳'); } } G.setWeapon('rifle'); Input.mb[2] = true; step(30); chk('瞄準'); Input.mb[2] = false; step(20); G.setWeapon('fist'); step(5);
        ok('站、走、跑、跳、蹲、揮拳、瞄準：身體不會穿進背包和背上的武器', n > 30 && mx <= 3, n + ' 個姿勢，最多 ' + mx + ' 個點' + (mx ? '（' + at + '）' : ''));
      }
      { G.startAct('sitf'); step(50); const r = GR.player(), dn = r && r.drop && seen(r.drop) && Math.hypot(r.drop.position.x - p.x, r.drop.position.z - p.z) > 0.3 && Math.abs(r.drop.position.y - p.y) < 0.6 && !r.skins.sf.visible; G.stopAct(); step(40); G.startAct('lie'); step(60); const dn2 = !!(GR.player().drop && seen(GR.player().drop)); G.stopAct(); step(40); const r2 = GR.player();
        ok('坐在地上、躺下：背包放在旁邊的地上，起來又背回去', dn && dn2 && !r2.drop && here(r2, 'rpg') && r2.skins.sf.visible); }
      { if (G.fpv.on) T.tap('KeyV'); const n0 = loose(); T.tap('KeyV'); step(10); const n1 = loose(); G.setWeapon('rifle'); step(10); const n2 = loose(); T.tap('KeyV'); step(10); const n3 = loose(); let n4 = 0, sc = true; if (G.arms && G.arms.scoped && WEAPONS.sniper) { G.setWeapon('sniper'); Input.mb[2] = true; step(40); sc = !!G.arms.scoped(); n4 = loose(); Input.mb[2] = false; step(10); } G.setWeapon('fist'); step(4);
        const v = E.spawnVehicle('sedan', p.x + 3, p.z, p.yaw, { fuel: 1 }); G.enterVehicle(v); step(10); const n5 = loose(); G.exitVehicle(true); step(10); E.removeVeh(v); const n6 = loose();
        ok('第一人稱、狙擊鏡、開車：背包和武器不會擋到畫面', n0 > 10 && n1 === 0 && n2 === 0 && n3 > 10 && n4 === 0 && n5 === 0 && n6 > 10, '第三人稱 ' + n0 + '、第一人稱 ' + n1 + '/' + n2 + '、狙擊鏡 ' + n4 + (sc ? '' : '（沒開鏡）') + '、開車 ' + n5); }
      { delete p.weapons.rpg; delete p.weapons.pistol; settle30(); const r = GR.player(); ok('丟掉、被沒收的武器：身上也跟著不見', !!r && !gunOf(r, 'rpg') && !gunOf(r, 'pistol') && here(r, 'sniper')); }
      { // 警察、幫派
        p.wanted = 0; fresh(); T.tp(ST.x, ST.z, ST.yaw); clearAround(p.x, p.z, 30); const at30 = (i) => ({ x: p.x + Math.sin(ST.yaw) * 4 + Math.cos(ST.yaw) * (i - 1.5) * 1.3, z: p.z + Math.cos(ST.yaw) * 4 - Math.sin(ST.yaw) * (i - 1.5) * 1.3 });
        const c1 = E.spawnCop(at30(0).x, at30(0).z, false), c2 = E.spawnCop(at30(1).x, at30(1).z, true), g1 = E.spawnNPC({ type: 'civ', name: '小弟', x: at30(2).x, z: at30(2).z, state: 'idle' }), g2 = E.spawnNPC({ type: 'civ', name: '小弟二', x: at30(3).x, z: at30(3).z, state: 'idle' }); made.push(c1, c2, g1, g2); g1.gw = 'bat'; g2.gw = 'pistol';
        const pin = () => made.forEach((q, i) => { q.x = at30(i).x; q.z = at30(i).z; q.hp = Math.max(q.hp, 100); }), cut = i => { for (let k = 0; k < i; k++) { pin(); step(4); GR.flush(); } };
        cut(20); const rdy = made.filter(q => q.h && q.h.sk), on = (q, id) => { const r = GR.npcRigs.get(q.h), m = r && r.parts.find(z => z.id === id); return !!m && seen(m.gun); };
        const bad2 = []; for (const q of rdy) { const ws = q.type === 'cop' ? [q.weapon, 'pistol'] : [q.gw]; for (const id of ws) if (id && q.h.heldId !== id && !on(q, id)) bad2.push((q.name || q.type) + ':' + id); }
        ok('警察的槍在腰間槍套或背上、幫派的刀棍手槍在身上看得到', rdy.length === 0 || !bad2.length, rdy.length ? (bad2.join(',') || rdy.length + ' 個人都有') : '真人模型還沒載入，略過');
        const c = [c2, c1].find(q => rdy.includes(q) && !(q.gear && q.gear.shield)); /* 拿盾牌的槍一直在手上 */ let calm = true, fight = true; if (c) { calm = !c.h.heldId && on(c, c.weapon); p.wanted = 2; c.state = 'fight'; GR.tick(1 / 60); GR.tick(1 / 60); GR.tick(1 / 60); GR.tick(1 / 60); GR.tick(1 / 60); fight = c.h.heldId === c.weapon && !on(c, c.weapon); }
        ok('警察沒事時槍收著，要動手才拔出來（身上那把就不見）', calm && fight, c ? (calm ? '' : '沒有收起來 ') + (fight ? '' : '沒有拔出來 ' + c.h.heldId) : '真人模型還沒載入，略過');
        p.wanted = 0; T.tp(p.x + 150, p.z); step(12); ok('走遠以後路人身上的武器就不畫（省效能）', made.every(q => !GR.npcRigs.has(q.h)));
        const t0 = performance.now(); for (let i = 0; i < 300; i++) GR.tick(1 / 60); const ms = (performance.now() - t0) / 300; ok('背包每格的計算很輕', ms < 0.6, ms.toFixed(3) + ' 毫秒');
      }
    } catch (e) { ok('第 30 段（背包和武器）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); }
    finally { for (const q of made) if (q && !q.removed) E.removeNPC(q); G.stopAct(); if (G.fpv.on) T.tap('KeyV'); Input.mb[2] = false; p.crouch = false; p.weapons = w30; p.ammo = a30; G.setWeapon('fist'); G.clock = ck30; fresh(); E.clearWanted(); E.clearPolice(); T.tp(ST.x, ST.z, ST.yaw); }
  }
  }
  /* 33 段以後：js/tests/*.js 用 G.tests.push({ n, name, run(c) {} }) 登記。c 裡有 ok、fresh、civ、clearAround、ST、SG、p、E、W、MS、A、T */
  for (const q of G.tests.slice().sort((a, b) => a.n - b.n)) { if (only && !only.includes(q.n)) continue;
    try { q.run({ ok, fresh, civ, clearAround, ST, SG, p, E, W, MS, A, T: window.T, out }); } catch (e) { ok('第 ' + q.n + ' 段（' + q.name + '）中斷：' + e.message, false, String(e.stack || '').split(String.fromCharCode(10))[1]); } }
  } catch (e) { out.push('✘ 測試中斷：' + e.message + '  ' + String(e.stack || '').split(String.fromCharCode(10))[1]); G.slot = slot0; }
  if (G.inc) G.inc.off = false; G.infAmmo = ia0; if (G.copHeavy) G.copHeavy.on = true; if (G.undead) G.undead.on = true;
  const fails = out.filter(q => q[0] === '✘').length;
  out.push((fails ? '✘ 有 ' + fails + ' 項失敗' : '✔ 全部 ' + out.length + ' 項通過'));
  return out.join('\n');
};
