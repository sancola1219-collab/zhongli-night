'use strict';
/* 自我測試第 38 段：樓梯怪、地獄三頭犬、惡靈戰馬、超大觸手殭屍（beasts.js、beastmdl.js；模型在 assets/undead/） */
G.tests.push({ n: 38, name: '樓梯怪與三種新怪物', run(c) {
  const { ok, fresh, clearAround, ST, p, E, W, T } = c, UD = G.undead, BS = G.beasts, BM = G.beastMdl, US = G.undeadSnd, hyp = Math.hypot; if (!UD || !BS || !BM) { ok('新怪物模組有載入', false); return; }
  const want0 = UD.want, hd0 = G.horde && G.horde.on, ck = G.clock, inc0 = G.inc ? G.inc.off : false, made = [];
  /* 自我測試不能等非同步載入：網格同步讀進來，貼圖先用一個灰點 */
  const load = id => { const L = BM.defs[id]; if (L && L.def) return L.def; const x = new XMLHttpRequest(); x.open('GET', BM.base + id + '.bin?v=' + BM.ver, false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.send(); const s = x.responseText, b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i) & 255; const px = v => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }; const d = BM.build(b.buffer, px([120, 110, 100, 255]), px([128, 128, 255, 255]), px([0, 0, 0, 255])); BM.defs[id] = { id, def: d, fail: false, p: Promise.resolve(d) }; return d; };
  const until = (sec, f) => { for (let i = 0; i < sec * 60; i++) { G.tick(1 / 60); Input.endFrame(); if (f(i / 60)) return (i + 1) / 60; } return -1; };
  const PE = { id: 'x', react: 'flee', lines: ['…'], nice: '', mean: '' }, civAt = (x, z) => { const o = E.spawnNPC({ type: 'civ', persona: PE, name: '路人', x, z, state: 'idle', temp: true }); o.y = W.groundY(x, z); return o; };
  const heal = () => { p.hp = 100; p.dead = false; p.downT = 0; }, mk = (id, x, z, yaw, o) => { const n = BS.make(id, x, z, yaw, o); if (n) made.push(n); return n; };
  const spotOpen = (r) => { let best = null; for (let k = 0; k < 60; k++) { const a = k * 2.4, d = 40 + k * 7, q = W.curbNear(ST.x + Math.sin(a) * d, ST.z + Math.cos(a) * d, 60, 3); if (!q.road || UD.nearReal(q.x, q.z, 90) || (W.hwAt && W.hwAt(q.x, q.z, undefined, 4))) continue; let free = 0; for (let j = 0; j < 12; j++) if (!W.hitsSolid(q.x + Math.sin(q.yaw) * (j - 3) * 2, q.z + Math.cos(q.yaw) * (j - 3) * 2, r || 1.2)) free++; if (!best || free > best.free) best = { x: q.x, z: q.z, yaw: q.yaw, free }; if (free === 12) break; } return best; };
  const setup = (S) => { fresh(); UD.clear(); G.god = false; T.tp(S.x, S.z, S.yaw); G.clock = 22.5; clearAround(p.x, p.z, 70); heal(); p.armor = 0; G.sim(0.1); };
  if (G.inc) { G.inc.clear(); G.inc.off = true; } UD.want = true; UD.on = true; UD.manual = true; UD.force = false; if (G.horde) G.horde.on = false; /* 這一段測單隻的；一大群在第 41 段 */ UD.errN = 0; UD.err = null; const S = spotOpen(1.6);
  try {
    /* 模型 */
    const ids = ['stair', 'hound', 'steed', 'titan'], D = ids.map(load), bad = D.filter(d => { const A = d.A, n = A.pos.length / 4; if (A.idx.length < 9000 || A.sw.length !== n * 4) return true; for (let i = 0; i < n; i += 37) { let s = 0; for (let k = 0; k < 4; k++) { s += A.sw[i * 4 + k]; if (A.si[i * 4 + k] >= d.nb) return true; } if (Math.abs(s - 255) > 3) return true; } for (let i = 0; i < A.idx.length; i += 11) if (A.idx[i] >= n) return true; return false; });
    ok('四種新怪物的模型完整（每個頂點都綁好骨頭）', !bad.length, bad.map(d => d.id).join() || D.map((d, i) => ids[i] + ' ' + Math.round(d.A.idx.length / 3)).join('、') + ' 個三角形');
    const H = {}; for (const id of ids) { const n = BS.make(id, S.x, S.z, 0); H[id] = n.und.def.H * n.und.rig.s; UD.remove(n); }
    ok('超大觸手殭屍大約是一般人的五倍高（8～9.5 公尺）', H.titan >= 8 && H.titan <= 9.5, H.titan.toFixed(2) + ' 公尺');
    ok('三頭犬 1.6～2.4 公尺、戰馬 2.6～3.4 公尺、樓梯 1.1～1.5 公尺', H.hound >= 1.6 && H.hound <= 2.4 && H.steed >= 2.6 && H.steed <= 3.4 && H.stair >= 1.1 && H.stair <= 1.5, Object.keys(H).map(k => k + ' ' + H[k].toFixed(2)).join('、'));
    if (US) { const ks = ['hgrowl', 'hhowl', 'hbite', 'fire', 'neigh', 'hoof', 'troar', 'slurp', 'crack', 'sshriek'], bads = ks.filter(k => { const q = Sfx.ctx ? US.buf[k] || US.make(k) : US.make(k); if (!q) return true; const a = q.getChannelData ? q.getChannelData(0) : q; let s = 0; for (let i = 0; i < a.length; i += 3) { if (!isFinite(a[i])) return true; s += a[i] * a[i]; } return Math.sqrt(s / (a.length / 3)) < 0.02; }); ok('新聲音（三重低吼、嚎叫、噴火、馬嘶、馬蹄、巨吼、觸手、水泥碎裂、尖叫）都算得出來', !bads.length, bads.join() || ks.length + ' 種'); }

    /* 樓梯怪：位置 */
    { if (W.bldsNear) W.bldsNear(ST.x, ST.z, 2600); /* 地圖分區載入：先拆開附近 2.6 公里 */ for (let i = 0; i < 400 && !BS.sitesDone; i++) BS.genSites(4000); const L = (BS.sites || []).filter(q => !q.night) /* 白天就有的；晚上才有的另外算 */, near = L.map(q => ({ q, d: hyp(q.x - ST.x, q.z - ST.z) })).sort((a, b) => a.d - b.d).slice(0, 40); for (const o of near) if (o.q.ok === undefined) BS.validate(o.q); const V = near.filter(o => o.q.ok).map(o => o.q);
      let badS = V.filter(q => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw); for (const lz of [-1.2, 0, 1]) { const x = q.x + s * lz, z = q.z + c * lz; if (W.onRoad(x, z) || W.roomAt(x, z) || W.waterBlock(x, z, 0.3)) return true; } return UD.nearReal(q.x, q.z, 45); }).length, gap = 1e9; for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) gap = Math.min(gap, hyp(V[i].x - V[j].x, V[i].z - V[j].z));
      ok('城裡很多處有樓梯怪：靠著房子的牆、在人行道上（不在車道、水裡、室內，離真人 NPC 遠），彼此隔開', L.length >= 300 && V.length >= 15 && !badS && gap >= 100, (W.bldsNear ? '已載入的地方 ' : '全地圖 ') + L.length + ' 處候選、車站附近 40 處有 ' + V.length + ' 處放得下、不合格 ' + badS + '、最近兩處隔 ' + gap.toFixed(0) + ' 公尺');
      c.site = V.find(q => hyp(q.x - ST.x, q.z - ST.z) > 30 && !G.vehicles.some(v => hyp(v.x - q.x, v.z - q.z) < 6)) || V[0]; }
    const site = c.site; let st = null;
    if (site) {
      const fx = Math.sin(site.yaw), fz = Math.cos(site.yaw), at = d => ({ x: site.x + fx * d, z: site.z + fz * d }), tpAt = d => { const q = at(d); T.tp(q.x, q.z, site.yaw + Math.PI); };
      fresh(); UD.clear(); G.god = false; tpAt(14); G.clock = 13; clearAround(site.x, site.z, 40); heal(); G.sim(0.1); UD.manual = true;
      if (site.n && !site.n.removed) UD.remove(site.n); /* 遊戲自己剛好先放了一隻：拿掉，不然兩隻疊在一起 */ st = mk('stair', site.x, site.z, site.yaw, { site }); site.n = st; const u = st.und, r = u.rig; until(1, () => false);
      let pe = 0, re = 0; { const J = u.def.J, b = u.def.bones; for (let i = 0; i < u.def.nb; i++) { if (/^(fem|tib)/.test(b[i])) continue; const w = r.pt(b[i], {}), c0 = Math.cos(site.yaw), s0 = Math.sin(site.yaw), lx = J[i * 3], ly = J[i * 3 + 1], lz = J[i * 3 + 2]; pe = Math.max(pe, hyp(w.x - (site.x + c0 * lx + s0 * lz), w.y - (r.y + ly), w.z - (site.z - s0 * lx + c0 * lz))); } }
      const m = u.inst.mat.userData.u, marks = []; { const mk0 = { mini: true, mark: (x, z, col, rad, txt) => marks.push(txt) }; for (const f of G.mapMarks || []) try { f(null, () => [0, 0], mk0); } catch (e) { /* 別的標記要畫布，不管 */ } }
      ok('平常就是一座水泥樓梯：姿勢跟樓梯一模一樣、不發光、沒有怪物的補光，小地圖上沒有標記，白天也在', u.hide && pe < 0.01 && m.uFillK.value === 0 && m.uEmK.value === 0 && !marks.includes('怪') && (u.cols || []).length >= 3, '骨頭最大偏差 ' + pe.toFixed(4) + ' 公尺、碰撞盒 ' + (u.cols || []).length);
      { const cop = E.spawnCop ? E.spawnCop(at(5).x, at(5).z) : civAt(at(5).x, at(5).z), f = UD._.foeOf(cop, 30); ok('警察、幫派不會把裝成樓梯的怪物當敵人（不會對著樓梯開槍）', f !== st, f ? '把 ' + f.name + ' 當敵人' : '沒有敵人'); E.removeNPC(cop); }
      /* 玩家走近：變身 */
      const w = [], hp0 = p.hp; tpAt(2.8); let barEarly = 0, barOn = 0; const t1 = until(4, t => { w.push(r.st.wake); const bb = BS.bar() === st; if (bb && r.st.wake < 0.3) barEarly++; if (bb) barOn++; return r.st.wake >= 1; }), w05 = w[30] || 0;
      ok('玩家走近就變身：踏階裂開、眼睛張開、扶手抬起變手臂、六隻腳把樓梯撐起來（有過程，大約 2～3 秒）；還像樓梯時不出血條', !barEarly && barOn > 0 && t1 > 1.6 && t1 < 3.4 && w05 > 0.05 && w05 < 0.45 && !u.hide && !(u.cols || []).length && r.st.eyeK > 0.9 && r.st.h > 0.3, '變身 ' + t1.toFixed(2) + ' 秒、0.5 秒時 ' + w05.toFixed(2) + '、身體抬高 ' + (r.st.h || 0).toFixed(2) + ' 公尺、眼睛 ' + (r.st.eyeK || 0).toFixed(2) + '、碰撞盒 ' + (u.cols || []).length + '、血條 ' + barOn + ' 格、還像樓梯時有血條 ' + barEarly + ' 格');
      let hurt = 0, acts = {}; until(8, () => { if (p.hp < 100) { hurt++; heal(); } if (u.atk) acts[u.atk.k] = 1; return false; });
      ok('變身後會追玩家，用扶手的尖爪刺、撲咬', hurt >= 2 && (acts.stab || acts.bite), '受傷 ' + hurt + ' 次、招式 ' + Object.keys(acts).join('、'));
      /* 玩家走遠：爬回原位、縮回去 */
      { const q = at(100); T.tp(q.x, q.z, 0); } const back = until(45, () => u.hide); let pe2 = hyp(st.x - site.x, st.z - site.z), ye = Math.abs(U.angDiff(st.yaw, site.yaw));
      ok('沒人了就爬回原來的位置，慢慢縮回去，又變成一座樓梯', back > 0 && pe2 < 0.01 && ye < 0.01 && m.uFillK.value === 0 && (u.cols || []).length >= 3, back.toFixed(1) + ' 秒、位置誤差 ' + pe2.toFixed(3) + '、角度誤差 ' + ye.toFixed(3) + (back > 0 ? '' : '、狀態 ' + u.st + '、目標 ' + (u.tgt ? (u.tgt === 'player' ? '玩家' : u.tgt.name || u.tgt.type || '?') : '無') + '、原位旁最近的車 ' + Math.min(99, ...G.vehicles.filter(v => !v.removed).map(v => hyp(v.x - site.x, v.z - site.z))).toFixed(1) + ' 公尺、最近的人 ' + Math.min(99, ...G.npcs.filter(n => n !== st && !n.removed).map(n => hyp(n.x - st.x, n.z - st.z))).toFixed(1) + ' 公尺'));
      /* 路人走近：醒來把人吃掉 */
      tpAt(22); u.calm = 0; G.sim(0.2); const o = civAt(at(2).x, at(2).z), e0 = BS.stats.eaten, w0 = BS.stats.wake; let woke = -1; const ft = at(1.6); const t2 = until(14, t => { if (woke < 0 && !u.hide) woke = t; if (u.hide && !o.removed) { o.x = ft.x; o.z = ft.z; o.indoor = false; if (o.h && o.h.g) o.h.g.position.set(o.x, o.y, o.z); } return o.removed; }); /* 路人站在樓梯口（不然瀏覽器裡路人會自己走開、走進店裡） */
      ok('路人走近也會變身，抓住路人吃掉', woke >= 0 && t2 > 0 && BS.stats.eaten > e0, (woke < 0 ? '路人離樓梯 ' + hyp(o.x - st.x, o.z - st.z).toFixed(1) + ' 公尺、' + (o.removed ? '已移除、' : '') + (o.indoor ? '在室內、' : '') + '狀態 ' + o.state + '、冷靜還有 ' + ((u.calm || 0) - G.t).toFixed(1) + ' 秒、玩家離 ' + hyp(p.x - st.x, p.z - st.z).toFixed(0) + ' 公尺；' : '') + '變身 ' + woke.toFixed(1) + ' 秒、吃掉 ' + (t2 > 0 ? t2.toFixed(1) + ' 秒' : '沒有'));
      /* 打牠：先打偽裝的（醒來、傷害打折），再打死 */
      { let k = 0; until(30, () => { if (!(k++ % 30)) clearAround(site.x, site.z, 40); /* 一直有路人經過，牠就不會縮回去 */ return u.hide; }); } const hpA = st.hp; u.hitTick = -1; E.hurtNPC(st, 100, 'player', 'gun', 1, 0); const dA = hpA - st.hp;
      ok('開槍打裝成樓梯的：牠會醒過來，水泥擋掉大部分傷害', !u.hide && dA > 5 && dA < 60, '扣 ' + dA.toFixed(0) + ' 血');
      for (let i = 0; i < 40 && st.hp > 0; i++) E.hurtNPC(st, 120, 'player', 'gun', 1, 0); until(4, () => false);
      ok('樓梯怪打得死：倒下、留下錢和急救包，那個位置過一陣子才會再有', st.hp <= 0 && r.mode === 'rag' && site.dead > G.t - 10 && G.pickups.some(q => hyp(q.x - st.x, q.z - st.z) < 8), '血 ' + st.hp.toFixed(0));
    } else ok('找得到放樓梯怪的位置', false);

    /* 三頭犬 */
    { setup(S); G.god = false; const h = mk('hound', p.x + Math.sin(p.yaw) * 16, p.z + Math.cos(p.yaw) * 16, p.yaw + Math.PI), u = h.und, r = u.rig; u.tgt = 'player'; let slide = 0, last = null, hurt = 0, maxV = 0, x0 = h.x, z0 = h.z; const acts = {};
      until(14, () => { const air = (r.st.air || 0) > 0.01 || (u.atk && u.atk.k === 'pounce'); for (const f of r.feet) { if (!air && !f.sw && f.lx !== undefined && f.lon) slide = Math.max(slide, hyp(f.x - f.lx, f.z - f.lz)); f.lx = f.x; f.lz = f.z; f.lon = !f.sw; } maxV = Math.max(maxV, u.spd || 0); if (u.atk) acts[u.atk.k] = 1; if (p.hp < 100) { hurt++; heal(); } return false; });
      ok('三頭犬跑得比人快，三顆頭輪流咬、會撲倒人、中間那顆頭噴火，踩在地上的腳不滑', maxV > 6.5 && hurt >= 3 && Object.keys(acts).length >= 2 && slide < 0.05, '最快每秒 ' + maxV.toFixed(1) + ' 公尺、受傷 ' + hurt + ' 次、招式 ' + Object.keys(acts).join('、') + '、腳滑 ' + slide.toFixed(3));
      const civs = [0, 1, 2].map(i => civAt(h.x + 6 + i, h.z + 3)); u.howlT = 0; u.tgt = 'player'; T.tp(h.x + Math.sin(h.yaw) * 20, h.z + Math.cos(h.yaw) * 20, h.yaw + Math.PI); until(3, () => false); const fled = civs.filter(o => o.removed || o.state === 'flee' || o.state === 'panic').length;
      ok('三頭犬嚎叫時附近的路人會逃', fled >= 2, fled + '/3 逃跑'); }

    /* 惡靈戰馬 */
    { setup(S); const sd = mk('steed', p.x + Math.sin(p.yaw) * 24, p.z + Math.cos(p.yaw) * 24, p.yaw + Math.PI), u = sd.und; u.chgT = 0; u.tgt = 'player'; const v = E.spawnVehicle('sedan', p.x + Math.cos(p.yaw) * 3, p.z - Math.sin(p.yaw) * 3, p.yaw + 0.3), vhp = v.hp; const o = civAt(p.x - Math.cos(p.yaw) * 2, p.z + Math.sin(p.yaw) * 2); let hurt = 0; const c0 = BS.stats.charge, t0 = BS.stats.trample;
      until(12, () => { if (p.hp < 100) { hurt++; heal(); } return false; });
      ok('惡靈戰馬低頭衝過來，撞到的人、車都被撞飛', BS.stats.charge > c0 && BS.stats.trample > t0 && (hurt > 0 || o.hp < 100 || v.hp < vhp), '衝 ' + (BS.stats.charge - c0) + ' 次、撞到 ' + (BS.stats.trample - t0) + '、玩家受傷 ' + hurt + '、車血 ' + vhp + '→' + Math.round(v.hp));
      const s0 = BS.stats.stomp, k0 = BS.stats.kick; u.chgT = 99; u.cd = 0; u.tgt = 'player'; T.tp(sd.x + Math.sin(sd.yaw) * 3.4, sd.z + Math.cos(sd.yaw) * 3.4, sd.yaw + Math.PI); until(4, () => BS.stats.stomp > s0); u.cd = 0; T.tp(sd.x - Math.sin(sd.yaw) * 2.6, sd.z - Math.cos(sd.yaw) * 2.6, sd.yaw); until(3, () => BS.stats.kick > k0);
      ok('戰馬在前面會人立起來踏地（震波）、在後面會被後腳踢飛', BS.stats.stomp > s0 && BS.stats.kick > k0, '踏地 ' + (BS.stats.stomp - s0) + '、踢 ' + (BS.stats.kick - k0)); E.removeVeh(v); }

    /* 超大觸手殭屍 */
    { setup(S); const ti = mk('titan', p.x + Math.sin(p.yaw) * 30, p.z + Math.cos(p.yaw) * 30, p.yaw + Math.PI), u = ti.und, r = u.rig, cv = [];
      for (let i = 0; i < 6; i++) cv.push(civAt(p.x + Math.sin(p.yaw) * (20 + i) + Math.cos(p.yaw) * (i - 3), p.z + Math.cos(p.yaw) * (20 + i) - Math.sin(p.yaw) * (i - 3)));
      const far = civAt(p.x + Math.sin(p.yaw) * 55, p.z + Math.cos(p.yaw) * 55); until(3, () => false); const fled = cv.concat([far]).filter(o => o.removed || o.state === 'flee' || o.state === 'panic').length;
      ok('附近的人看到超大觸手殭屍都會逃', fled >= 5, fled + '/7 逃跑');
      for (const o of cv) if (!o.removed) { o.x = ti.x + Math.sin(ti.yaw) * 7 + (Math.random() - 0.5) * 3; o.z = ti.z + Math.cos(ti.yaw) * 7 + (Math.random() - 0.5) * 3; o.state = 'idle'; o.air = false; }
      T.tp(ti.x + Math.sin(ti.yaw) * 40, ti.z + Math.cos(ti.yaw) * 40, ti.yaw + Math.PI); const g0 = BS.stats.grabs - u.jobs.filter(j => j.k === 'grab').length, e0 = BS.stats.eaten; /* 開始計數前已經在捲的也算（不然先捲好的被吃掉時會記成捲 0 次） */ let hiY = 0; until(22, () => { for (const o of cv) if (!o.removed && o.hp > 0 && !(o.undHeld > G.t) && hyp(o.x - ti.x, o.z - ti.z) > 11) { o.x = ti.x + Math.sin(ti.yaw) * 7; o.z = ti.z + Math.cos(ti.yaw) * 7; } /* 跑遠的人放回來（被逼到牆角），只測捲和吃 */ for (const j of u.jobs) if (j.held && j.o !== 'player') hiY = Math.max(hiY, j.o.y - W.groundY(j.o.x, j.o.z)); return BS.stats.eaten - e0 >= 2; });
      ok('觸手把人捲起來（舉到半空）、送進肚子上的嘴吃掉', BS.stats.grabs > g0 && BS.stats.eaten - e0 >= 1 && hiY > 2.5, '捲 ' + (BS.stats.grabs - g0) + '、吃掉 ' + (BS.stats.eaten - e0) + '、舉高 ' + hiY.toFixed(1) + ' 公尺');
      const v = E.spawnVehicle('sedan', ti.x + Math.sin(ti.yaw) * 6, ti.z + Math.cos(ti.yaw) * 6 + 2, ti.yaw), vhp = v.hp, l0 = BS.stats.lash; until(12, () => BS.stats.lash > l0 && v.hp < vhp);
      ok('觸手會砸車', BS.stats.lash > l0 && v.hp < vhp, '車血 ' + vhp + '→' + Math.round(v.hp)); E.removeVeh(v);
      /* 捲住玩家：不掙扎會被咬一口甩出去；一直按鍵可以掙脫 */
      for (const j of u.jobs.slice()) j.T.cd = 0; heal(); G.god = false; T.tp(ti.x + Math.sin(ti.yaw) * 8, ti.z + Math.cos(ti.yaw) * 8, ti.yaw + Math.PI); u.pgT = 0; let hy = 0, held = -1, rel = -1; const tg = until(8, t => { if (UD.hold && held < 0) held = t; if (UD.hold) hy = Math.max(hy, p.y - W.groundY(p.x, p.z)); if (held >= 0 && !UD.hold) { rel = t; return true; } if (p.hp < 30) p.hp = 60; return false; });
      ok('觸手捲住玩家舉起來，不掙扎就被咬一口甩出去', held >= 0 && rel > held && hy > 3 && (p.downT > 0 || p.hp < 100), '捲住 ' + held.toFixed(1) + ' 秒、放開 ' + rel.toFixed(1) + ' 秒、舉高 ' + hy.toFixed(1) + ' 公尺');
      heal(); until(9, () => false); heal(); u.pgT = 0; for (const T2 of r.st.tent) T2.cd = 0; T.tp(ti.x + Math.sin(ti.yaw) * 8, ti.z + Math.cos(ti.yaw) * 8, ti.yaw + Math.PI); held = -1; rel = -1; const b0 = UD.broke || 0;
      until(8, t => { if (UD.hold) { Input.keys.KeyW = true; if (held < 0) held = t; } else if (held >= 0) { rel = t; return true; } if (p.hp < 30) p.hp = 60; return false; }); Input.keys.KeyW = false;
      ok('被捲住時一直按鍵（推搖桿）可以掙脫', held >= 0 && rel > held && rel - held < 3.5 && (UD.broke || 0) > b0, '捲住 ' + held.toFixed(1) + ' 秒、掙脫 ' + rel.toFixed(1) + ' 秒');
      /* 打觸手、打死 */
      const TT = r.st.tent[2], tp = r.pt(u.def.bones[TT.ids[5]], {}); for (let i = 0; i < 8 && !TT.sev; i++) { u.hitTick = G.tickN; u.hit = { part: 'tent', x: tp.x, y: tp.y, z: tp.z }; E.hurtNPC(ti, 130, 'player', 'gun', 1, 0); }
      ok('觸手打夠了會軟掉（捲著的東西掉下來），過一陣子再長回來', TT.sev && TT.limp > 0.5 && !TT.job, '觸手 ' + TT.nm + ' 血 ' + TT.hp.toFixed(2));
      const hw = ti.hp; u.hitTick = G.tickN; u.hit = { part: 'weak', x: ti.x, y: 5, z: ti.z }; r.st.maw = 1; E.hurtNPC(ti, 100, 'player', 'gun', 1, 0); const dw = hw - ti.hp, hb = ti.hp; u.hitTick = G.tickN; u.hit = { part: 'torso', x: ti.x, y: 5, z: ti.z }; E.hurtNPC(ti, 100, 'player', 'gun', 1, 0); const dt0 = hb - ti.hp;
      ok('肚子上的嘴張開時是弱點（傷害加倍）', dw > dt0 * 2, '嘴 ' + dw.toFixed(0) + '、身體 ' + dt0.toFixed(0));
      for (let i = 0; i < 600 && ti.hp > 0; i++) E.hurtNPC(ti, 200, 'player', 'gun', 1, 0); /* 打到死為止：血量改過 */ let low = 9; until(10, () => r.frozen); for (let i = 0; i < u.def.nb; i++) low = Math.min(low, r.p[i * 3 + 1] - W.groundY(r.p[i * 3], r.p[i * 3 + 2]));
      ok('打死後整個倒下來，躺在地上（沒有浮著、沒有陷進地裡）', ti.hp <= 0 && r.frozen && r.p[1] - W.groundY(r.p[0], r.p[2]) < 3 && low > -0.25, '身體離地 ' + (r.p[1] - W.groundY(r.p[0], r.p[2])).toFixed(2) + '、最低的骨頭 ' + low.toFixed(2)); }

    /* 真人 NPC：不會被攻擊、不會被吃，怪物走不進那一圈 */
    { const rn = G.realnpc, hs = rn && rn.homes ? rn.homes() : null, k = hs && Object.keys(hs)[0], h0 = k && hs[k];
      if (h0) { fresh(); UD.clear(); T.tp(h0.x + 30, h0.z, 0); G.sim(0.5); const ti = mk('titan', h0.x + 22, h0.z, -Math.PI / 2), hd = mk('hound', h0.x + 20, h0.z + 3, -Math.PI / 2); let minD = 1e9, held = false; const N0 = Object.values(rn.npc || {}).filter(Boolean);
        const HS = Object.values(hs).filter(q => q && q.x !== undefined); until(14, () => { for (const n of [ti, hd]) for (const q of N0.concat(HS)) minD = Math.min(minD, hyp(n.x - q.x, n.z - q.z)); if (N0.some(q => q.undHeld > G.t || q.hp < (q.hpMax || 100))) held = true; return false; });
        ok('韋辰、三元、成蓉、王芳不會被攻擊、被捲、被吃，怪物走不進他們那一圈', !held && minD > 12 && N0.every(q => !q.removed), N0.length + ' 人在場、' + HS.length + ' 個位置、怪物最近 ' + minD.toFixed(1) + ' 公尺'); }
      else ok('真人 NPC 附近的檢查', true, '這張地圖沒有'); }

    /* 晚上：每晚抽、出現前警告、小地圖紅色標記；天亮化成灰，樓梯怪不受影響 */
    { setup(S); UD.manual = false; UD.night = null; BS.night = null; G.clock = 22; const q = BS.newNight(); q.ev = [{ id: 'hound', h: 22.05 }, { id: 'titan', h: 22.1 }]; const b0 = UI.lastBanner; let marks = [];
      const big = () => list().filter(n => !n.und.mimic); /* 晚上樓梯怪變多了：這裡只數街上的大型怪物 */ until(20, () => big().length >= 2); const L = big(); { const mk0 = { mini: true, mark: (x, z, col, rad, txt) => marks.push(txt) }; for (const f of G.mapMarks || []) try { f(null, () => [0, 0], mk0); } catch (e) { /* 別的標記要畫布 */ } }
      ok('晚上會出現（出現前有警告，小地圖上有紅色「怪」）', L.length >= 2 && UI.lastBanner !== b0 && marks.filter(t => t === '怪').length >= 2 && L.every(n => hyp(n.x - p.x, n.z - p.z) > 50), L.map(n => n.und.id + ' ' + hyp(n.x - p.x, n.z - p.z).toFixed(0) + ' 公尺').join('、'));
      const s2 = { x: p.x + Math.sin(p.yaw + 1.6) * 16, z: p.z + Math.cos(p.yaw + 1.6) * 16, yaw: p.yaw, n: null, dead: -1e9, ok: true }, sm = mk('stair', s2.x, s2.z, s2.yaw, { site: s2 }); s2.n = sm; /* 放在玩家旁邊：離太遠的樓梯本來就會收起來，這裡只看天亮 */ G.clock = 4.99; until(1.2, () => G.clock >= 5); until(25, () => !list().some(n => !n.und.mimic));
      ok('天亮時三種大型怪物化成灰，樓梯怪還在（白天也會出現）', !list().some(n => !n.und.mimic) && (!sm || !sm.removed), '剩 ' + list().map(n => n.und.id).join('、')); UD.manual = true; }

    /* 暫停選單關掉夜間怪物：樓梯怪也一起不見 */
    { UD.manual = true; G.clock = 13; if (site && !list().some(n => n.und.mimic)) mk('stair', site.x, site.z, site.yaw, { site }); const before = list().length; UD.set(false); G.sim(0.5); const off = !list().length; UD.set(true); ok('暫停選單關掉夜間怪物時，樓梯怪也一起關掉', before > 0 && off, '關之前 ' + before + ' 隻'); }

    /* 效能 */
    { setup(S); G.god = true; const ms = []; mk('hound', p.x + 25, p.z, 0); mk('steed', p.x - 25, p.z, 0); mk('titan', p.x, p.z + 30, 0); if (site) mk('stair', site.x, site.z, site.yaw, { site }); until(2, () => false); const u0 = E.update; E.update = function () { UD.msA = 0; const r = u0.apply(this, arguments); ms.push(UD.msA); return r; }; until(3, () => false); E.update = u0; ms.sort((a, b) => a - b);
      ok('效能：四種新怪物同時在場，每格計算不到 2 毫秒', ms[ms.length >> 1] < 2, '中位數 ' + ms[ms.length >> 1].toFixed(2) + ' 毫秒、樓梯位置和晚上的安排 ' + (BS.ms || 0).toFixed(3) + ' 毫秒'); }
    ok('過程中沒有錯誤', !UD.errN, UD.err ? String(UD.err).split('\n').slice(0, 2).join(' ') : '');
  } finally { if (G.horde) G.horde.on = hd0;
    for (const n of made) if (!n.removed) UD.remove(n); UD.clear(); Input.keys.KeyW = false; UD.want = want0; UD.manual = false; UD.force = false; G.clock = ck; G.god = false; if (G.inc) G.inc.off = inc0; BS.night = null;
  }
  function list() { return UD.list.filter(n => n.und.beast && n.hp > 0); }
} });
