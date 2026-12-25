'use strict';
/* 自我測試第 48 段：桃園車站和站前廣場（模型在 assets/tystation/，tools/station/ 做的） */
if (navigator.webdriver && window.KITP && KITP.load) { KITP.keep = true; const f = () => { const K = KITP.list.find(k => k.name === 'tystation'); if (!K) return; if (G.scene) KITP.load(K); else setTimeout(f, 100); }; f(); }
G.tests.push({ n: 48, name: '桃園車站廣場', run(c) {
  const { ok, fresh, clearAround, ST, p, W, T } = c, K = window.KITP && KITP.list.find(k => k.name === 'tystation'); if (!K) { ok('桃園車站有登記', false); return; }
  if (!K.S) { ok('桃園車站的模型下載好了', false, KITP.err || '還沒下載好'); return; } const S = K.S, go = (s, q, a) => { const w = K.world(s, q), b = K.world(s + Math.sin(a), q + Math.cos(a)); T.tp(w[0], w[1], Math.atan2(b[0] - w[0], b[1] - w[1])); G.cam.yaw = p.yaw; };
  const walk = (s, q, a, sec) => { fresh(); go(s, q, a); clearAround(p.x, p.z, 40); go(s, q, a); G.sim(0.3); let top = -9; Input.keys.KeyW = true; for (let t = 0; t < sec; t += 0.25) { G.sim(0.25); top = Math.max(top, p.y); } Input.keys.KeyW = false; G.sim(0.3); return { l: K.local(p.x, p.z), y: p.y - K.pos[1], top: top - K.pos[1] }; }, say = r => '走到 ' + r.l.map(v => v.toFixed(1)) + '、高 ' + r.y.toFixed(2);
  fresh(); go(2, 21, Math.PI); G.sim(0.6); ok('桃園車站的模型下載好了', S.meshes.length > 40 && S.solids.length > 40, S.meshes.length + ' 塊模型、' + S.solids.length + ' 面牆');
  ok('舊的方塊站房、原本的百貨拿掉了', !W.bldsNear(K.pos[0], K.pos[2], 110).some(b => /臨時站|百貨$/.test(W.name(b.n)) && K.at(b.p[0], b.p[1])), '');
  { const r = walk(2.6, 20.5, Math.PI, 5); ok('從馬路走台階進大廳', r.top > 0.4 && r.l[1] < 10.5, say(r)); }
  { const r = walk(0, 9, Math.PI, 4), q = walk(-25, 13, Math.PI, 2.5), g = walk(-41, 30, -Math.PI / 2, 3); ok('剪票口、捲門、施工圍籬擋得住人', r.l[1] > 4.5 && q.l[1] > 10.8 && g.l[0] > -44.3, say(r) + '；' + say(q) + '；' + say(g)); }
  { const st = G.train.stations.find(s => s.id === 'taoyuan'), l = K.local(st.front.x, st.front.z); fresh(); T.tp(st.front.x, st.front.z); G.sim(0.3); const it = G.train.interact ? G.train.interact() : null, lab = it && it.label || UI._c && UI._c._p || ''; ok('新站房的雨遮下可以買車票', l[1] > 11 && l[1] < 17 && /車票/.test(lab) && !W.hitsSolid(st.front.x, st.front.z, 0.3), l.map(v => v.toFixed(1)) + ' ' + lab); }
  { let bad = 0, n = 0; for (const r of K.roads) for (let i = 0; i + 3 < r.p.length; i += 2) for (let k = 0; k <= 6; k++) { const x = r.p[i] + (r.p[i + 2] - r.p[i]) * k / 6, z = r.p[i + 1] + (r.p[i + 3] - r.p[i + 1]) * k / 6; for (const e of [-1.2, 0, 1.2]) { const t = K.local(x, z), v = K.world(t[0] + e, t[1]); n++; if (W.hitsSolid(v[0], v[1], 0.4)) bad++; } } ok('站前的單行圈車子開得過去', K.roads.length === 1 && n > 500 && !bad, '擋住 ' + bad + '／' + n); }
  { const pl = G.train.plats.filter(q => q.st.id === 'taoyuan'); let bad = 0; for (const q of pl) for (let i = 0; i < q.poly.length; i += 2) if (K.S.solids.some(s => W.geo.pip(s[0].flatMap(v => K.world(v[0], v[1])), q.poly[i], q.poly[i + 1]))) bad++; ok('站房沒有壓到月台', pl.length > 0 && !bad, bad); }
  fresh(); T.tp(ST.x, ST.z, ST.yaw);
} });
