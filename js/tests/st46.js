'use strict';
/* 自我測試第 46 段：龍潭大池的吊橋、九曲橋、南天宮（模型在 assets/ltpond/，tools/pond/ 做的） */
if (navigator.webdriver && window.KITP && KITP.load) { KITP.keep = true; const f = () => { const K = KITP.list.find(k => k.name === 'ltpond'); if (!K) return; if (G.scene) KITP.load(K); else setTimeout(f, 100); }; f(); }
G.tests.push({ n: 46, name: '龍潭大池', run(c) {
  const { ok, fresh, clearAround, ST, p, W, T } = c, K = window.KITP && KITP.list.find(k => k.name === 'ltpond'); if (!K) { ok('龍潭大池有登記', false); return; }
  if (!K.S) { ok('龍潭大池的模型下載好了', false, KITP.err || '還沒下載好'); return; } const S = K.S, go = (s, q, a) => { const w = K.world(s, q), b = K.world(s + Math.sin(a), q + Math.cos(a)); T.tp(w[0], w[1], Math.atan2(b[0] - w[0], b[1] - w[1])); G.cam.yaw = p.yaw; };
  const walk = (s, q, a, sec) => { fresh(); go(s, q, a); clearAround(p.x, p.z, 40); go(s, q, a); G.sim(0.3); let top = -9, wet = false; Input.keys.KeyW = true; for (let t = 0; t < sec; t += 0.25) { G.sim(0.25); top = Math.max(top, p.y); wet = wet || !!p.swim; } Input.keys.KeyW = false; G.sim(0.3); return { l: K.local(p.x, p.z), y: p.y - K.pos[1], top: top - K.pos[1], wet }; };
  fresh(); go(-4, 3, Math.PI / 2); G.sim(0.6); ok('龍潭大池的模型下載好了', S.meshes.length > 60 && S.solids.length > 30, S.meshes.length + ' 塊模型、' + S.solids.length + ' 面牆');
  ok('舊的紅色吊橋拿掉了', !W.landmarks.bridges.some(b => b.k === 'sus'), '');
  { const r = walk(0.5, 0.45, Math.PI / 2, 7); ok('從廣場走半圓階梯上吊橋', r.l[0] > 12 && Math.abs(r.y - 2.1) < 0.45 && !r.wet, '走到 ' + r.l.map(v => v.toFixed(1)) + '、高 ' + r.y.toFixed(2)); }
  { const r = walk(60, 0, Math.PI / 2, 8); ok('在吊橋上往島走，不會掉下去、也不會被擋住', r.l[0] > 70 && Math.abs(r.l[1]) < 1.1 && r.y > 2 && !r.wet, '走到 ' + r.l.map(v => v.toFixed(1)) + '、高 ' + r.y.toFixed(2)); }
  { const r = walk(80, 0, 0, 3); ok('吊橋的欄杆擋得住人', Math.abs(r.l[1]) < 1.3 && r.y > 2 && !r.wet, '離中線 ' + r.l[1].toFixed(2)); }
  { const r = walk(152, 0, Math.PI / 2, 8); ok('從吊橋走下斜坡到島上', r.l[0] > 165 && r.y < 0.4 && !r.wet, '走到 ' + r.l.map(v => v.toFixed(1)) + '、高 ' + r.y.toFixed(2)); }
  { const R = W.roads.find(r => r.kit && /九曲橋/.test(W.name(r.n))); let bad = 0, n = 0, dry = 0; if (R) for (let i = 0; i + 3 < R.p.length; i += 2) for (let k = 0; k <= 10; k++) { const x = R.p[i] + (R.p[i + 2] - R.p[i]) * k / 10, z = R.p[i + 1] + (R.p[i + 3] - R.p[i + 1]) * k / 10; n++; if (W.hitsSolid(x, z, 0.33)) bad++; if (W.waterBlock(x, z, 0.3)) dry++; } ok('九曲橋整條走得過去，腳下是橋面', n > 80 && !bad && !dry, '擋住 ' + bad + '、落水 ' + dry + '／' + n); }
  { const r = K.room; ok('南天宮可以拜拜', !!r && !!r.pray && !W.hitsSolid(r.pray.x, r.pray.z, 0.3), r ? '' : '沒有廟'); if (r) { fresh(); T.tp(r.pray.x, r.pray.z, r.pray.yaw); G.sim(0.4); ok('廟的台基高度對，站在香爐前面算在廟裡', W.roomAt(p.x, p.z) === r && p.y > 0.9 && p.y < 1.3, '高度 ' + p.y.toFixed(2)); } }
  { const a = 0.3666 + Math.PI, w = (x, z) => [214.94 + x * Math.cos(a) + z * Math.sin(a), 6.2 - x * Math.sin(a) + z * Math.cos(a)], q = w(4, 6), r = walk(q[0], q[1], a + Math.PI, 4); ok('從前庭走台階上到廟前', r.top > 0.95 && !r.wet, '最高 ' + r.top.toFixed(2)); }
  { ok('吊橋兩頭的地面接得起來', [[-2, 4], [168.5, 0], [244.5, -29.5]].every(q => { const w = K.world(q[0], q[1]); return !W.hitsSolid(w[0], w[1], 0.33) && !W.waterBlock(w[0], w[1], 0.3); }), ''); }
  fresh(); T.tp(ST.x, ST.z, ST.yaw);
} });
