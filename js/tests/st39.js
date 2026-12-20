'use strict';
/* 自我測試第 39 段：日輪刀（blades.js 模型與刀鞘、bladefx.js 連段劍氣招式、smith.js 鑄刀師父任務） */
G.tests.push({ n: 39, name: '日輪刀', run(c) {
  const { ok, fresh, clearAround, ST, p, E, W, MS, T } = c, BL = G.blades, BX = G.bladefx, SM = G.smith, FPV = G.fpv, UD = G.undead, UM = G.undeadMdl, A = G.arms, hyp = Math.hypot;
  if (!BL || !BX || !SM) { ok('日輪刀模組有載入（blades.js、bladefx.js、smith.js）', false); return; }
  const w0 = p.weapons, a0 = p.ammo, own0 = Object.assign({}, BL.owned), last0 = BL.last, allow0 = BL.allowTest, done0 = Object.assign({}, MS.done), ck0 = G.clock, made = [], cars = [];
  const until = (sec, f) => { for (let i = 0; i < sec * 60; i++) { G.tick(1 / 60); Input.endFrame(); if (f && f(i / 60)) return (i + 1) / 60; } return -1; };
  const since = m0 => BX.log.slice(Math.max(0, BX.log.length - (BX.stats.moves - m0))); /* 紀錄只留最後 40 筆：用招式計數找出這段之後的招式 */
  const press = () => { Input.mpressed[0] = true; G.tick(1 / 60); Input.endFrame(); };
  const load = id => { if (!UM) return null; const L = UM.defs[id]; if (L && L.def) return L.def; const x = new XMLHttpRequest(); x.open('GET', UM.base + id + '.bin?v=' + UM.ver, false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.send(); const s = x.responseText, b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i) & 255; const px = v => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }; const d = UM.build(b.buffer, px([120, 110, 100, 255]), px([128, 128, 120, 255])); UM.defs[id] = { id, def: d, fail: false, p: Promise.resolve(d) }; return d; };
  const fwd = (f, s) => { const a = p.yaw; return { x: p.x + Math.sin(a) * f + Math.cos(a) * (s || 0), z: p.z + Math.cos(a) * f - Math.sin(a) * (s || 0) }; };
  const dummy = (f, s, o) => { const q = fwd(f, s), n = E.spawnNPC(Object.assign({ type: 'gang', state: 'idle', name: '木樁', x: q.x, z: q.z, hp: 4000, temp: true }, o)); n.pause = 9999; n.cd = 99; made.push(n); return n; };
  const civAt = (f, s) => { const q = fwd(f, s), n = E.spawnNPC({ type: 'civ', persona: { id: 'x', react: 'flee', lines: ['…'], nice: '', mean: '' }, name: '路人', x: q.x, z: q.z, state: 'idle', temp: true }); n.pause = 9999; made.push(n); return n; };
  const tris = g => { let t = 0, m = 0; g.traverse(o => { if (o.isMesh) { m++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return { t: Math.round(t), m }; };
  const spotOpen = () => { let best = null; for (let k = 0; k < 70; k++) { const a = k * 2.4, d = 40 + k * 7, q = W.curbNear(ST.x + Math.sin(a) * d, ST.z + Math.cos(a) * d, 60, 3); if (!q.road || (UD && UD.nearReal(q.x, q.z, 90)) || (W.hwAt && W.hwAt(q.x, q.z, undefined, 4))) continue; let free = 0; for (let j = 0; j < 14; j++) if (!W.hitsSolid(q.x + Math.sin(q.yaw) * (j - 2) * 2, q.z + Math.cos(q.yaw) * (j - 2) * 2, 1.4)) free++; if (!best || free > best.free) best = { x: q.x, z: q.z, yaw: q.yaw, free }; if (free === 14) break; } return best; };
  const S0 = spotOpen(), setup = (yaw) => { fresh(); if (FPV.on) FPV.on = false; /* 這一段量的是第三人稱的身體 */ BX.clear(); G.god = true; T.tp(S0.x, S0.z, yaw === undefined ? S0.yaw : yaw); clearAround(p.x, p.z, 60); p.hp = 100; G.clock = 11; G.cam.yaw = p.yaw; G.sim(0.1); };
  const errs = () => [BX.err, BL.err, SM.err].filter(Boolean).map(e => String(e.message || e)).join('；');
  if (G.inc) { G.inc.clear(); G.inc.off = true; } if (UD) { UD.on = false; UD.manual = true; } BL.allowTest = false;
  try {
    /* ---------- 模型 ---------- */
    { const ids = BL.ids, wi = WORDER.indexOf('machete'), good = ids.length === 6 && ids.every((id, i) => WEAPONS[id] && WEAPONS[id].blade && WEAPONS[id].cat === 1 && WEAPONS[id].melee && WORDER[wi + 1 + i] === id);
      ok('六把日輪刀（水、炎、雷、風、岩、霞）都登記成近戰武器，排在開山刀後面', good, ids.map(id => WEAPONS[id] ? WEAPONS[id].name : id).join('、')); }
    { const st = BL.ids.map(id => Object.assign({ id }, tris(BL.model(id).g))), sy = BL.ids.map(id => tris(BL.sayaModel(BL.byId[id]).g || BL.sayaModel(BL.byId[id])));
      ok('每把刀的模型都很細（刀身、刃紋、鎺、鐔、切羽、柄捲、目貫、柄頭，上萬個面），刀鞘也有', st.every(s => s.t >= 8000 && s.m >= 6) && sy.every(s => s.t >= 2500), st.map(s => s.t).join('、') + ' 面；刀鞘 ' + sy.map(s => s.t).join('、'));
      const d = BL.list, uniq = k => new Set(d.map(q => q[k])).size === 6; ok('每把刀的顏色、刃紋、鐔的樣子、刀鞘花紋都不一樣，名字和招式都是原創的', uniq('color') && uniq('hamon') && uniq('tsuba') && uniq('sayaPat') && new Set(d.flatMap(q => q.forms)).size === 18, d.map(q => q.name + '：' + q.hamon + '／' + q.tsuba).join('、'));
      const bb = new THREE.Box3().setFromObject(BL.model('nb_water').bladeMesh || BL.model('nb_water').g), sz = bb.getSize(new THREE.Vector3()), mid = BL.at(0.5, 1), a0 = BL.at(0, 1), a1 = BL.at(1, 1), sori = Math.abs(mid.z - (a0.z + a1.z) / 2);
      ok('刀身長 72 公分、有弧度（反り）、刀刃薄', sz.y > 0.68 && sz.y < 1.1 && sori > 0.01 && Math.min(sz.x, sz.z) < 0.05, '長 ' + sz.y.toFixed(2) + ' m、反り ' + (sori * 100).toFixed(1) + ' cm');
      ok('雙手握法（右手在鐔下面、左手在柄尾）', BL.ids.every(id => FPV.GRIPS[id] && FPV.GRIPS[id].R && FPV.GRIPS[id].L)); }
    /* ---------- 怎麼拿到 ---------- */
    fresh(); G.saveExt.blades.set(undefined); p.weapons = { fist: true, machete: true }; G.sim(0.1);
    { const st = BL.count() === 1 && BL.has(BL.START) && !!p.weapons[BL.START]; p.weapons.nb_flame = true; G.sim(0.1); const gone = !p.weapons.nb_flame, sw = G.setWeapon('nb_flame');
      ok('新遊戲一出場就帶著水之刀「瀾青」；其他刀不解任務直接塞給自己會被收回、換不到', st && gone && !sw && p.cur !== 'nb_flame', '一開始有 ' + BL.ids.filter(id => BL.owned[id]).join('、')); }
    { const m = G.life && G.life.menus && G.life.menus.black, items = m ? (typeof m().items === 'function' ? m().items() : m().items) : [], txt = items.map(q => q.label).join('|'); let sub = ''; for (const q of items) if (q.fn && /手槍|衝鋒|霰彈|步槍|火箭|機槍/.test(q.label)) { const o = UI.menu; let got = null; UI.menu = x => { got = x; }; try { q.fn(); } catch (e) { /* 子選單 */ } UI.menu = o; if (got) sub += (typeof got.items === 'function' ? got.items() : got.items).map(z => z.label).join('|'); }
      ok('商店、黑市都買不到日輪刀（只能找鑄刀師父解任務）', !/日輪刀/.test(txt + sub) && BL.ids.every(id => !WEAPONS[id].price && !WEAPONS[id].aprice), items.length + ' 個分類'); }
    { const n = SM.npc, tA = W.anchors.temple, dT = tA ? hyp(SM.x - (tA.x !== undefined ? tA.x : tA.cx), SM.z - (tA.z !== undefined ? tA.z : tA.cz)) : -1, jobs = (G.marks && G.marks.collect ? G.marks.collect() : []).filter(q => q.giver === SM);
      ok('鑄刀師父岳鐵山站在仁海宮旁邊的鍛刀攤，頭上有接任務的光環、地圖上是「刀」', n && !n.removed && n.type === 'giver' && MS.givers.includes(SM) && dT >= 0 && dT < 110 && MS.hasJob(SM) && SM.icon === '刀' && jobs.length === 1, '離仁海宮 ' + Math.round(dT) + ' m');
      const cols = W.colliders.filter(q => q.owner === 'smith').length, a = SM.anvil, q = { x: a.x, z: a.z }; W.collide(q, 0.4); const pushed = hyp(q.x - a.x, q.z - a.z);
      if (SM.model) SM.model(); ok('鍛刀攤有爐子、鐵砧、水槽、刀架、招牌，人走不進爐子和鐵砧', !!SM.g && SM.g.children.length >= 8 && cols >= 9 && pushed > 0.3, cols + ' 個碰撞框'); }
    { const L = SM.LV, av = L.map(d => MS.avail(d)); ok('六關一關一關開：只有第一關能接；第一關是打刀的砂鐵，後面五關一關給一把刀', av[0] && av.slice(1).every(x => !x) && !L[0].blade && L.slice(1).map(d => d.blade).join() === BL.ids.filter(id => id !== BL.START).join()); }
    /* 第一關：老街溪找砂鐵 → 拿回去 → 拿到瀾青 */
    { fresh(); MS.start(SM.LV[0]); const C = MS.ctx; T.tp(W.spot('river').x, W.spot('river').z); until(1, () => MS.idx >= 1); const pk = C.find; let got = false;
      if (pk) { T.tp(pk.x, pk.z); until(1, () => pk.taken); got = pk.taken; } const st = MS.idx; T.tp(SM.x + 1.4, SM.z + 0.4); until(2, () => !MS.active);
      ok('第一關：在老街溪的紫圈裡找到砂鐵、拿回鍛刀攤，師父開爐、第二關打開', got && st === 2 && !MS.active && !!MS.done.sm1 && BL.has('nb_water') && p.weapons.nb_water && MS.avail(SM.LV[1]), '步驟 ' + st); }
    /* 第三關：雷擊木限時 */
    { fresh(); MS.done.sm2 = 1; MS.start(SM.LV[2]); const C = MS.ctx; const s = W.spot('ncu'); T.tp(s.x, s.z); until(1, () => MS.idx >= 1); const pk = C.pk; if (pk) { T.tp(pk.x, pk.z); until(1, () => pk.taken); }
      const tm = MS.timer, txt = UI.el.objective ? UI.el.objective.textContent : ''; MS.timer = 0.02; until(0.3, () => !MS.active);
      ok('第三關：中央大學撿雷擊木，要在時間內送回去，時間到就失敗、拿不到刀', !!pk && pk.taken && tm > 60 && !MS.active && !BL.has('nb_thunder'), '限時 ' + Math.round(tm) + ' 秒'); }
    /* 第四關：追小偷 */
    { fresh(); MS.done.sm3 = 1; T.tp(SM.x + Math.sin(SM.yaw) * 1.6, SM.z + Math.cos(SM.yaw) * 1.6, SM.yaw + Math.PI); G.sim(0.1); MS.start(SM.LV[3]); const C = MS.ctx, th = C.thief, t0 = th && { x: th.x, z: th.z }; until(1.5, () => false); const ran = th && hyp(th.x - t0.x, th.z - t0.z); if (th) E.hurtNPC(th, 999, 'player', 'blade', 0, 1); until(1, () => MS.idx >= 2); const pk = C.pk; if (pk) { T.tp(pk.x, pk.z); until(1, () => pk.taken); } T.tp(SM.x + 1.4, SM.z + 0.4); until(2, () => !MS.active);
      ok('第四關：搶刀鐔的小偷會跑，追上撂倒、撿回刀鐔，拿到風之刀「嵐翠」', ran > 4 && !!pk && !MS.active && BL.has('nb_wind') && !!MS.done.sm4, '小偷跑了 ' + (ran || 0).toFixed(1) + ' m'); }
    /* 第二關：護送徒弟，鏽刀會半路搶炭 */
    { fresh(); MS.start(SM.LV[1]); const C = MS.ctx; const s = W.spot('hardware'); T.tp(s.x, s.z); until(1, () => MS.idx >= 1); const k = C.kid; if (k) { T.tp(k.x + 1.2, k.z); until(1, () => MS.idx >= 2); }
      const d = C.dest; if (k && d) { k.x = (k.x + d.x) / 2; k.z = (k.z + d.z) / 2; W.collide(k, 0.4); T.tp(k.x + 1, k.z); until(1, () => C.amb); }
      const foes = C.targets.filter(n => n.name === '鏽刀會'); ok('第二關：陪徒弟小鍛走回鍛刀攤，走到一半虛構的幫派「鏽刀會」拿球棒、刀衝出來', !!k && C.amb && foes.length === 4 && foes.every(n => n.weapon === 'bat' || n.weapon === 'knife'), foes.length + ' 人'); MS.fail('測試', true); }
    /* 第五關：鐵皮倉庫區的鐵頭 */
    { fresh(); MS.done.sm2 = 1; MS.done.sm3 = 1; MS.start(SM.LV[4]); const C = MS.ctx; const s = W.spot('ware'); T.tp(s.x, s.z); until(1, () => MS.idx >= 1);
      ok('第五關：鐵皮倉庫區有鐵頭（1500 血、霰彈槍）和六個手下', !!C.boss && C.boss.name === '鐵頭' && C.boss.hp >= 1500 && C.targets.length === 7); MS.fail('測試', true); }
    /* 第六關：晚上才能去，公園的大傢伙 */
    { fresh(); MS.done.sm5 = 1; G.clock = 15; if (UD) { UD.on = true; UD.want = true; UD.manual = true; load('brute'); } MS.start(SM.LV[5]); until(0.5, () => false); const wait = MS.idx === 0 && /晚上/.test(UI.el.objective ? UI.el.objective.textContent : '');
      G.clock = 21; until(0.5, () => MS.idx >= 1); const s = W.spot('park'); T.tp(s.x, s.z); until(1, () => MS.idx >= 2); const C = MS.ctx, b = C && C.boss, mon = !!(b && b.und && b.und.big);
      if (b) { for (let i = 0; i < 12 && b.hp > 0; i++) E.hurtNPC(b, 900, 'player', 'blade', 0, 1); } until(4, () => MS.idx >= 3); T.tp(SM.x + 1.4, SM.z + 0.4); until(2, () => !MS.active);
      ok('第六關：白天先等，晚上 8 點以後公園出現大型怪物，斬倒後拿到霞之刀「朧霞」', wait && !!b && !MS.active && BL.has('nb_mist'), (mon ? '大型怪物 ' + b.name : '人形頭目') + (wait ? '' : '、白天沒有等')); if (UD) { UD.clear(); UD.on = false; } G.clock = 11; }
    { const sv = G.saveExt.blades.get(), had = sv.owned.slice(); G.saveExt.blades.set(undefined); const none = BL.count() === 1 && BL.has(BL.START); G.saveExt.blades.set(JSON.parse(JSON.stringify(sv))); G.sim(0.05);
      ok('拿到的刀會存檔，讀檔後還在；新遊戲只有一開始的瀾青', none && had.length >= 3 && had.every(id => BL.has(id) && p.weapons[id]), had.join('、')); }
    { delete p.weapons.nb_water; G.sim(0.05); ok('被警察抓去關（武器被沒收）之後，日輪刀還在（刀是師父給的）', !!p.weapons.nb_water); }
    /* ---------- 劍氣 ---------- */
    for (const id of BL.ids) BL.give(id, true);
    ok('劍氣的威力跟玩家的導彈一樣（520），範圍招式的爆炸半徑也一樣（7.5 公尺）', BX.D === 520 && BX.R === 7.5);
    setup(); G.setWeapon('nb_water'); until(0.3); { const civ = civAt(10), h0 = civ.hp; press(); let at = -1, q0 = BX.stats.qi; for (let i = 0; i < 60; i++) { G.tick(1 / 60); Input.endFrame(); if (at < 0 && BX.stats.qi > q0) at = i; if (civ.hp < h0) break; }
      const m = BX.lastHit; ok('揮一刀就放出一道劍氣，飛過去打中 10 公尺外的人（傷害 520）', civ.hp <= 0 && m && m.raw === 520, '出刀後第 ' + at + ' 格放出劍氣'); }
    setup(); G.setWeapon('nb_water'); until(0.3); { const q = fwd(14), v = E.spawnVehicle('sedan', q.x, q.z, p.yaw + Math.PI / 2); cars.push(v); const h0 = v.hp; G.sim(0.05); press(); until(1, () => v.hp < h0); const L = BX.lastVeh, d1 = L && L.v === v ? L.dmg : 0, boom = v.hp <= 0 && (v.dead || v.burn > 0); until(1.5);
      const q2 = fwd(16, 3), b = E.spawnVehicle('bus', q2.x, q2.z, p.yaw + Math.PI / 2); cars.push(b); const hb = b.hp; G.sim(0.05); p.yaw = G.cam.yaw = Math.atan2(b.x - p.x, b.z - p.z); press(); until(1, () => b.hp < hb);
      ok('劍氣打車：一刀 598 傷害（跟導彈直接命中一樣），轎車、公車都一刀炸掉', Math.abs(d1 - 598) < 2 && boom && b.hp <= 0, '轎車 ' + h0 + ' 血吃 ' + Math.round(d1) + '；公車 ' + hb + '→' + Math.round(b.hp)); }
    if (UD && UM) { setup(); load('office_m'); load('brute'); UD.on = true; UD.want = true; UD.manual = true; G.setWeapon('nb_wind'); until(0.3);
      const q = fwd(9), z = UD.make('office_m', q.x, q.z, p.yaw + Math.PI); made.push(z); z.und.still = true; until(0.2); press(); until(1.2, () => z.hp <= 0); const zd = z.hp <= 0;
      until(1.2); const q2 = fwd(13), b = UD.make('brute', q2.x, q2.z, p.yaw + Math.PI); made.push(b); b.und.still = true; const hb = b.hp; until(0.2); press(); until(1.2, () => b.hp < hb);
      ok('劍氣打得到殭屍（一刀倒）和大型怪物（走原本的受傷流程）', zd && b.hp < hb && b.hp > 0, '怪物 ' + hb + '→' + Math.round(b.hp)); UD.clear(); UD.on = false; }
    /* 跟新怪物（beasts.js）合在一起：四種都打得到；裝成樓梯的會被打醒；被觸手捲住時按攻擊是掙扎，不揮刀 */
    const BS = G.beasts, BM = G.beastMdl; if (UD && BS && BM) {
      const load2 = id => { const L = BM.defs[id]; if (L && L.def) return L.def; const x = new XMLHttpRequest(); x.open('GET', BM.base + id + '.bin?v=' + BM.ver, false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.send(); const s = x.responseText, b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i) & 255; const px = v => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }; const d = BM.build(b.buffer, px([120, 110, 100, 255]), px([128, 128, 255, 255]), px([0, 0, 0, 255])); BM.defs[id] = { id, def: d, fail: false, p: Promise.resolve(d) }; return d; };
      const R = [], NM = { stair: '樓梯怪', hound: '三頭犬', steed: '戰馬', titan: '觸手巨怪' }; let held = true;
      for (const id of Object.keys(NM)) { setup(); load2(id); UD.clear(); UD.on = true; UD.want = true; UD.manual = true; G.setWeapon('nb_water'); until(0.3); const q = fwd(id === 'titan' ? 12 : 8), b = BS.make(id, q.x, q.z, p.yaw + Math.PI); if (!b) { R.push({ id, d: 0 }); continue; } made.push(b); const h0 = b.hp, hid = b.und.hide; until(0.05); G.cam.yaw = p.yaw = Math.atan2(b.x - p.x, b.z - p.z); press(); until(1.5, () => b.hp < h0); R.push({ id, d: h0 - b.hp, w: !hid || !b.und.hide });
        if (id === 'titan') { until(1, () => !BX.st.mv); UD.hold = { n: b, k: 0, t: G.t, beast: true }; BX.press(); held = !BX.st.mv; UD.hold = null; } UD.clear(); BX.clear(); }
      ok('劍氣打得到樓梯怪（裝成樓梯時會被打醒）、三頭犬、戰馬、觸手巨怪', R.length === 4 && R.every(r => r.d > 5 && r.w !== false), R.map(r => NM[r.id] + ' 扣 ' + Math.round(r.d)).join('、'));
      ok('被觸手捲住時，攻擊鍵只用來掙扎，不會同時揮刀', held); UD.clear(); UD.on = false; p.downT = 0; p.hp = 100; }
    { setup(); let best = null; for (let k = 0; k < 16 && !best; k++) { const a = k / 16 * Math.PI * 2, d = W.rayHit(p.x, p.y + 1, p.z, Math.sin(a), 0, Math.cos(a), 12, true); if (d > 3 && d < 9) best = { a, d }; }
      if (best) { p.yaw = G.cam.yaw = best.a; G.setWeapon('nb_rock'); until(0.3); const q0 = BX.stats.qi; press(); until(1.5, () => BX.qi.length === 0 && BX.stats.qi > q0); const q = BX.stats.qi > q0 ? BX.lastQi : null; ok('牆擋得住劍氣（撞到牆就散開，不會穿過建築）', q && q.dist < best.d + 0.5, '牆 ' + best.d.toFixed(1) + ' m、劍氣飛 ' + (q ? q.dist.toFixed(1) : '?') + ' m'); } else ok('牆擋得住劍氣', false, '附近找不到牆'); }
    /* ---------- 連段 ---------- */
    setup(); G.setWeapon('nb_water'); until(0.3);
    { const L0 = BX.stats.moves; for (let i = 0; i < 360 && BX.stats.moves - L0 < 5; i++) { if (i % 5 === 0) Input.mpressed[0] = true; G.tick(1 / 60); Input.endFrame(); } until(2.5, () => !BX.st.mv); const names = since(L0).slice(0, 5).map(q => q.name), ban = document.getElementById('bladeBan');
      ok('連按攻擊：第 1、2 下斜斬、橫斬，第 3、4、5 下放出一式、二式、三式（畫面上出現招式名）', names.join() === ['斜斬', '橫斬'].concat(BL.byId.nb_water.forms).join() && !!ban && !!BX.banner && BX.banner.text === '萬頃潮', names.join('→'));
      until(1.2); press(); ok('停一下再按，連段從第一刀重來', BX.st.mv && BX.st.mv.i === 0); until(1.5, () => !BX.st.mv); }
    /* 每把刀三招：動作、範圍、效果都不一樣，而且都打得到人 */
    { const rep = [], bad = [], dis = {}; let fails = 0; const blastN = { n: 0 }, bl0 = A.blast; A.blast = function () { blastN.n++; return bl0.apply(this, arguments); };
      for (const id of BL.ids) {
        const d = BL.byId[id], sig = [];
        for (let f = 0; f < 3; f++) {
          setup(); G.setWeapon(id); until(0.3); BX.st.chain = 2 + f; BX.st.lastEnd = G.t; const t = dummy(6.5, 0.4), h0 = t.hp, x0 = p.x, z0 = p.z, y0 = p.y, s0 = { qi: BX.stats.qi, area: BX.stats.area, fx: BX.fx.length, bl: blastN.n, sp: SPKN() }; let yMax = y0, dMax = 0, fxMax = 0, spin = 0, yaw0 = p.yaw, lyaw = p.yaw;
          press(); const nm = BX.st.mv && BX.st.mv.def.name; for (let i = 0; i < 200 && (BX.st.mv || i < 10); i++) { G.tick(1 / 60); Input.endFrame(); yMax = Math.max(yMax, p.y); dMax = Math.max(dMax, hyp(p.x - x0, p.z - z0)); fxMax = Math.max(fxMax, BX.fx.length); spin += Math.abs(U.angDiff(lyaw, p.yaw)); lyaw = p.yaw; }
          until(1.6, () => BX.fx.length === 0 && BX.qi.length === 0);
          const r = { nm, dmg: Math.round(h0 - Math.max(0, t.hp)), qi: BX.stats.qi - s0.qi, area: BX.stats.area - s0.area, fx: fxMax, bl: blastN.n - s0.bl, up: +(yMax - y0).toFixed(1), mv: +dMax.toFixed(1), spin: +(spin / Math.PI * 180).toFixed(0), sp: SPKN() - s0.sp };
          sig.push(r); if (!(r.dmg > 0) || nm !== d.forms[f]) { fails++; bad.push(id + ' ' + d.forms[f] + '（' + nm + '，傷害 ' + r.dmg + '）'); }
        }
        const key = s => [s.qi > 1 ? 'q' + Math.min(s.qi, 4) : s.qi, s.area > 0, s.fx > 2, s.bl > 0, s.up > 1.2, s.mv > 4, s.spin > 200, s.sp > 0].join(); if (new Set(sig.map(key)).size < 3) bad.push(id + ' 三招太像');
        rep.push(d.name + '：' + sig.map(s => s.nm + '(' + s.dmg + (s.qi ? '、劍氣' + s.qi : '') + (s.area ? '、範圍' + s.area : '') + (s.up > 1.2 ? '、跳' + s.up : '') + (s.mv > 4 ? '、衝' + s.mv : '') + (s.spin > 200 ? '、轉' + s.spin + '°' : '') + (s.sp ? '、岩刺' + s.sp : '') + ')').join(' ')); dis[id] = sig;
      }
      A.blast = bl0; const D = dis, chk = [D.nb_water[1].spin > 300, D.nb_water[2].fx > 0, D.nb_flame[1].up > 1.5 && D.nb_flame[1].bl > 0, D.nb_thunder[0].mv > 6, D.nb_thunder[2].area >= 7, D.nb_wind[0].qi === 2, D.nb_wind[2].qi >= 15, D.nb_rock[0].sp > 8 && D.nb_rock[1].sp > 15, D.nb_rock[2].up > 1.5, D.nb_mist[0].qi === 3, D.nb_mist[2].area > 0];
      ok('每把刀三個招式（共 18 招），動作、範圍、效果都不一樣，每一招都打得到前面的敵人', !bad.length && chk.every(Boolean), bad.join('；') || 'OK');
      ok('招式細節：迴潮輪轉一圈、炎爆落跳起來砸地爆炸、閃步斬衝出去、九天鼓落七道雷、千刃颯十幾道劍氣、岩牙陣冒出岩刺、崩山墜跳砸', chk.every(Boolean), chk.map(x => x ? '✔' : '✘').join(''));
      c.out.push('　　' + rep.join('\n　　')); }
    function SPKN() { let n = 0; BX.fx.forEach(() => 0); const m = G.scene.children.find(o => o.isInstancedMesh && o.name === 'bladeSpikes'); if (!m) return 0; const e = new THREE.Matrix4(), s = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, e); e.decompose(v, q, s); if (s.y > 0.3) n++; } return n; }
    /* ---------- 動作 ---------- */
    setup(); G.setWeapon('nb_water'); until(0.6);
    { const inst = p.h.sk, ok2 = inst && inst.bones && inst.bones.handR && inst.tpGun; if (!ok2) ok('第三人稱的人物模型有載入（量揮刀動作用）', false);
      else { const IK = FPV.ik, spec = FPV.GRIPS.nb_water, tip = () => inst.tpGun.localToWorld(new THREE.Vector3(0, BL.tipY, 0)), gErr = S => { const o = IK.arm(inst, S); inst.tpGun.updateMatrixWorld(true); return o.hand.getWorldPosition(new THREE.Vector3()).distanceTo(IK.handTarget(o, spec[S], inst.tpGun.matrixWorld).wrist); };
        G.sim(0.05); const two = BX.tpW, dR = gErr('R'), dL = gErr('L');
        const pts = [], q0 = BX.stats.qi; let at = -1; press(); for (let i = 0; i < 40; i++) { G.tick(1 / 60); Input.endFrame(); pts.push(tip().sub(new THREE.Vector3(p.x, p.y + 1.25, p.z))); if (at < 0 && BX.stats.qi > q0) at = i; }
        let span = 0; for (const a of pts) for (const b of pts) span = Math.max(span, a.angleTo(b)); const spd = pts.map((v, i) => i ? v.angleTo(pts[i - 1]) : 0), mx = Math.max(...spd), atS = at > 0 ? Math.max(spd[at], spd[at - 1], spd[Math.min(at + 1, spd.length - 1)]) : 0;
        ok('第三人稱：站著時雙手握柄架刀（右手在鐔下、左手在柄尾）', two > 0.9 && dR < 0.03 && dL < 0.03, '右手離該握的位置 ' + (dR * 100).toFixed(1) + ' cm、左手 ' + (dL * 100).toFixed(1) + ' cm');
        ok('第三人稱揮刀：先舉刀蓄力，刀尖畫出一大道弧線，劍氣在刀揮得最快的那一刻出去', span * 180 / Math.PI > 110 && at > 3 && atS > mx * 0.6, '刀尖掃過 ' + (span * 180 / Math.PI).toFixed(0) + '°、第 ' + at + ' 格出劍氣、那時刀速是最快的 ' + (atS / mx * 100).toFixed(0) + '%'); }
      until(1.2); T.hold('KeyW', 1.0); const wk = BX.tpW; G.sim(0.8); const st = BX.tpW; ok('走路時一手提刀，停下來雙手架刀', wk < 0.35 && st > 0.9, wk.toFixed(2) + ' → ' + st.toFixed(2)); }
    { G.setWeapon('pistol') || (p.weapons.pistol = true, G.setWeapon('pistol')); G.sim(0.1); const H = BL.hip, o = H.obj, inst = p.h.sk; let pos = null; if (o && inst) { pos = o.g.getWorldPosition(new THREE.Vector3()); inst.root.worldToLocal(pos); }
      const a = !!o && o.g.visible && o.hilt.visible && pos && pos.x > 0.05 && pos.y > 0.6 && pos.y < 1.2; G.setWeapon(BL.last); G.sim(0.1); const b = !!H.obj && H.obj.g.visible && !H.obj.hilt.visible;
      ok('刀不在手上時插在左腰的刀鞘裡（拔出來時是空鞘），背包不會多一把', a && b && !G.gear.ids().some(id => WEAPONS[id].blade), pos ? '鞘口 ' + pos.x.toFixed(2) + ',' + pos.y.toFixed(2) + ',' + pos.z.toFixed(2) : '沒有刀鞘'); }
    { G.setWeapon('machete'); let seq = []; for (let i = 0; i < 7; i++) { A.selCat(1); seq.push(p.cur); } const all = BL.ids.every(id => seq.includes(id));
      const eq = document.querySelector('.eq.arms'), th = eq ? eq.innerHTML : ''; ok('數字鍵 1 輪流換到每一把日輪刀，裝備列有日輪刀的圖', all && BL.ids.every(id => th.indexOf(BL.byId[id].name) >= 0), seq.map(id => WEAPONS[id].short || WEAPONS[id].name).join('→')); }
    /* 刀刃上的劍氣 */
    { setup(); G.setWeapon('nb_flame'); until(0.5); const tb = BX.tpBlade, has = !!tb && tb.children.some(o => o.userData.aura), am = BL.auraMat('nb_flame'), i0 = am.uniforms.uI.value; press(); until(0.2); const i1 = am.uniforms.uI.value; until(2.5, () => !BX.st.mv);
      const ck = G.clock; G.clock = 22.5; until(0.6); const sp = BX.spot, ga = sp && sp.visible ? sp.material.uniforms.uA.value : 0; G.clock = ck; until(0.3);
      ok('刀刃上燒著屬性的劍氣，揮刀時燒得更旺；晚上照亮腳邊的地面', has && i1 > i0 + 0.15 && ga > 0.2, '劍氣 ' + (has ? '有' : '沒有') + '、亮度 ' + i0.toFixed(2) + '→' + i1.toFixed(2) + '、晚上地上的光 ' + ga.toFixed(2)); }
    /* 第一人稱 */
    setup(); G.setWeapon('nb_flame'); until(0.3); FPV.on = true; until(0.4);
    { const vm = FPV.vm(); let rig = vm.rig, ar = rig && rig.arms; const r0 = vm.root.position.clone(); press(); until(0.18); const r1 = vm.root.position.clone(); let dR = 9, dL = 9;
      if (ar && rig.gun && rig.spec) { rig.gun.g.updateMatrixWorld(true); const M = rig.gun.g.matrixWorld, ge = S => ar[S].hand.getWorldPosition(new THREE.Vector3()).distanceTo(FPV.ik.handTarget(ar[S], FPV.ik.rotGrip(rig.spec[S], (rig.bg && rig.bg[S]) || 0), M).wrist); dR = ge('R'); dL = ge('L'); }
      ok('第一人稱：畫面裡兩隻手握著日輪刀，揮刀時刀跟著揮', !!rig && rig.id === 'nb_flame' && !!ar && ar.body.visible && r0.distanceTo(r1) > 0.08 && dR < 0.03 && dL < 0.03, '手離該握的位置 ' + (dR * 100).toFixed(1) + '／' + (dL * 100).toFixed(1) + ' cm、刀移動 ' + (r0.distanceTo(r1) * 100).toFixed(0) + ' cm'); until(2.5, () => !BX.st.mv);
      /* 六把刀各連揮五下（三招都放完），每一格看手腕彎多少：真人的手腕握刀最多約 60°，超過看起來像骨折 */
      let bm = 0, bn = 0, bw = '', b45 = 0, dg = 0, dgw = ''; const cam = vm.cam, hv = new THREE.Vector3(); const smp = () => { if (!rig.bend) return; bn++;
        if (rig.gun && rig.spec) { rig.gun.g.updateMatrixWorld(true); const M = rig.gun.g.matrixWorld; for (const S of ['R', 'L']) { const d = ar[S].hand.getWorldPosition(new THREE.Vector3()).distanceTo(FPV.ik.handTarget(ar[S], FPV.ik.rotGrip(rig.spec[S], (rig.bg && rig.bg[S]) || 0), M).wrist); if (d > dg) { dg = d; dgw = (S === 'R' ? '右手' : '左手') + (BX.st.mv ? '、' + BX.st.mv.def.name + ' ' + (BX.st.mv.t / BX.st.mv.dur * 100).toFixed(0) + '%' : ''); } } } for (const S of ['R', 'L']) { const b = rig.bend[S] || 0; ar[S].hand.getWorldPosition(hv); hv.project(cam); if (hv.z > 1 || Math.abs(hv.x) > 1.05 || Math.abs(hv.y) > 1.05) continue; /* 畫面外的手看不到，不算 */ if (b > 45) b45++; if (b > bm) { const dq = BX.fpW && BX.fpW.dbg; bm = b; bw = (S === 'R' ? '右手' : '左手') + (BX.st.mv ? '、' + BX.st.mv.def.name + ' ' + (BX.st.mv.t / BX.st.mv.dur * 100).toFixed(0) + '%' : '') + (dq ? '；刀要轉 ' + dq.need.toFixed(0) + '°、實轉 ' + dq.cur.toFixed(0) + '°、退回 ' + dq.cut + ' 次' : ''); } } }; let worst = []; for (const id of BL.ids) { const b0 = bm; bm = 0; BX.clear(); p.downT = 0; T.tp(S0.x, S0.z, S0.yaw); G.cam.yaw = p.yaw; G.setWeapon(id); until(0.5); rig = FPV.vm().rig; ar = rig && rig.arms; const n0 = BX.stats.moves; for (let k = 0; k < 5; k++) { press(); smp(); const me = BX.st.mv; until(2.5, () => { smp(); const q = BX.st.mv; return !q || q !== me || q.t / q.dur > q.def.cancel + 0.02; }); } until(2.5, () => (smp(), !BX.st.mv)); worst.push([bm, BL.byId[id].name + ' ' + bm.toFixed(0) + '°' + (BX.stats.moves - n0 < 5 ? '（只揮了 ' + (BX.stats.moves - n0) + ' 下）' : ''), bw, BX.stats.moves - n0]); bm = Math.max(b0, bm); } { const q = worst.slice().sort((a, b) => b[0] - a[0])[0]; bw = q[2]; }
      ok('第一人稱：揮刀時手腕不會折成怪角度（手繞著刀柄轉、手肘跟著動）', bn > 60 && bm < 62 && worst.every(q => q[3] >= 5), '畫面裡的手最大彎 ' + bm.toFixed(0) + '°（' + bw + '）；' + worst.map(q => q[1]).join('、') + '；超過 45° 的 ' + b45 + ' 格／' + bn + ' 格');
      ok('第一人稱：連揮的每一格兩隻手都握在刀柄上（不會脫手）', bn > 60 && dg < 0.04, '手離刀柄最遠 ' + (dg * 100).toFixed(1) + ' cm（' + dgw + '）'); FPV.on = false; until(0.2); }
    /* 手機：連點攻擊鈕 */
    { const b = document.getElementById('tcFire'); if (G.touch && G.touch.on && b) { setup(); G.setWeapon('nb_thunder'); until(0.3); const L0 = BX.stats.moves;
        for (let i = 0; i < 260 && BX.stats.moves - L0 < 3; i++) { if (i % 6 === 0) { b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true })); } G.tick(1 / 60); Input.endFrame(); if (i % 6 === 2) b.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, bubbles: true })); }
        const names = since(L0).slice(0, 3).map(q => q.name); UI.sub('（測試）字幕和招式名不可以疊在一起', 2); for (let k = 0; k < 3; k++) { G.tick(1 / 60); Input.endFrame(); } if (UI.placeNotes) { UI.noteT = 0; UI.placeNotes(0); } G.tick(1 / 60); Input.endFrame();
        const bb = document.getElementById('bladeBan'), sb = document.getElementById('sub'); let ov = false; if (bb && sb && bb.classList.contains('on')) { const q1 = bb.getBoundingClientRect(), q2 = sb.getBoundingClientRect(); ov = q1.left < q2.right && q1.right > q2.left && q1.top < q2.bottom && q1.bottom > q2.top; }
        ok('手機：連點攻擊鈕也能連段，第三下放出一式（招式名不會蓋住字幕）', names[2] === BL.byId.nb_thunder.forms[0] && !ov, names.join('→') + (ov ? '、招式名和字幕疊在一起' : '')); until(2.5, () => !BX.st.mv); }
      else ok('手機：連點攻擊鈕也能連段（電腦版沒有攻擊鈕，用 ?mobile=1 測）', true, '略過'); }
    ok('日輪刀、劍氣、鑄刀師父都沒有出錯', !errs(), errs() || '無');
  } finally {
    BX.clear(); for (const n of made) if (!n.removed) { if (n.und && UD) UD.remove(n); else E.removeNPC(n); } for (const v of cars) if (!v.removed) E.removeVeh(v);
    if (MS.active) MS.fail('測試', true); FPV.on = false; if (UD) { UD.clear(); UD.on = false; UD.manual = false; } if (G.inc) G.inc.off = false;
    BL.owned = own0; BL.last = last0; BL.allowTest = allow0; MS.done = done0; p.weapons = w0; p.ammo = a0; G.setWeapon('fist'); G.clock = ck0; G.god = false;
  }
} });
