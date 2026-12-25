'use strict';
/* 自我測試第 47 段：桃園景福宮和廟埕（模型在 assets/jingfu/，tools/jingfu/ 做的） */
if (navigator.webdriver && window.KITP && KITP.load) { KITP.keep = true; const f = () => { const K = KITP.list.find(k => k.name === 'jingfu'); if (!K) return; if (G.scene) KITP.load(K); else setTimeout(f, 100); }; f(); }
G.tests.push({ n: 47, name: '桃園景福宮', run(c) {
  const { ok, fresh, clearAround, ST, p, W, T } = c, K = window.KITP && KITP.list.find(k => k.name === 'jingfu'); if (!K) { ok('桃園景福宮有登記', false); return; }
  if (!K.S) { ok('桃園景福宮的模型下載好了', false, KITP.err || '還沒下載好'); return; } const S = K.S, go = (s, q, a) => { const w = K.world(s, q), b = K.world(s + Math.sin(a), q + Math.cos(a)); T.tp(w[0], w[1], Math.atan2(b[0] - w[0], b[1] - w[1])); G.cam.yaw = p.yaw; };
  const walk = (s, q, a, sec) => { fresh(); go(s, q, a); clearAround(p.x, p.z, 40); go(s, q, a); G.sim(0.3); let top = -9; Input.keys.KeyW = true; for (let t = 0; t < sec; t += 0.25) { G.sim(0.25); top = Math.max(top, p.y); } Input.keys.KeyW = false; G.sim(0.3); return { l: K.local(p.x, p.z), y: p.y - K.pos[1], top: top - K.pos[1] }; }, say = r => '走到 ' + r.l.map(v => v.toFixed(1)) + '、高 ' + r.y.toFixed(2);
  fresh(); go(0, 9.5, Math.PI); G.sim(0.6); ok('桃園景福宮的模型下載好了', S.meshes.length > 60 && S.solids.length > 30, S.meshes.length + ' 塊模型、' + S.solids.length + ' 面牆');
  ok('舊的方塊廟拿掉了', !W.bldsNear(K.pos[0], K.pos[2], 60).some(b => W.name(b.n) === '景福宮'), '');
  { const r = walk(1.4, 52, Math.PI, 3.2); ok('從南門樓走進廟埕', r.l[1] < 44, say(r)); }
  { const r = walk(-9, 7.5, -Math.PI / 2, 2.6), q = walk(9, 31.5, Math.PI / 2, 2.6); ok('東西兩邊的圓洞門走得出去', r.l[0] < -13 && q.l[0] > 13, say(r) + '；' + say(q)); }
  { const r = walk(9.5, 5, Math.PI / 2, 0.1), q = walk(-10.5, 14, -Math.PI / 2, 2.5); ok('石欄杆擋得住人', q.l[0] > -11.9, say(q)); void r; }
  { const r = walk(3.4, 5, Math.PI, 4); ok('走台階上到廟前', r.top > 0.5 && r.l[1] < 0, say(r)); }
  { const r = K.room; ok('桃園景福宮可以拜拜', !!r && !!r.pray && !W.hitsSolid(r.pray.x, r.pray.z, 0.3), r ? '' : '沒有廟'); }
  { let bad = 0, n = 0; for (const r of K.roads) for (let i = 0; i + 3 < r.p.length; i += 2) for (let k = 0; k <= 10; k++) { const x = r.p[i] + (r.p[i + 2] - r.p[i]) * k / 10, z = r.p[i + 1] + (r.p[i + 3] - r.p[i + 1]) * k / 10; for (const e of [-1, 0, 1]) { const t = K.local(x, z), v = K.world(t[0] + e, t[1]); n++; if (W.hitsSolid(v[0], v[1], 0.4)) bad++; } } ok('廟埕兩邊的路車子開得過去', K.roads.length === 2 && n > 200 && !bad, '擋住 ' + bad + '／' + n); }
  ok('地圖原本的步道沒有疊在廟埕上', W.roads.filter(r => r.c >= 10 && !r.b && !r.kit).every(r => { let k = 0; for (let i = 0; i < r.p.length; i += 2) if (K.at(r.p[i], r.p[i + 1])) k++; return k * 4 < r.p.length; }), '');
  fresh(); T.tp(ST.x, ST.z, ST.yaw);
} });
