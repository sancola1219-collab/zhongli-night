'use strict';
/* 每一間房子都能進去搜刮（執行的部分）。
   門在 lootdoor.js、模型工具和打光在 lootkit.js、家具在 lootfur.js、格局在 lootroom.js、屋主和警察在 lootppl.js。
   - 走到門口按 E：畫面暗一下，把這間房子的室內蓋出來；出門就整個收掉（同一間每次進去長得一樣）
   - 室內蓋在房子原本的位置（同樣的 x、z），但是分兩次畫：先畫外面的街道，清掉深度，再畫室內和屋子裡的人。
     窗戶是真的洞，看得到外面；外面的牆、車子不會插進屋子裡，室內比房子外殼大一點也沒關係
   - 在屋子裡的時候，玩家和屋子裡的人只跟室內的牆、家具碰撞；街上的人和車碰不到玩家（它們看到的玩家位置是門裡面一點點） */
(function () {
const E = G.ent, W = G.world, LT = G.loot, D = G.doors, FX = G.fx; if (!W || !W.ready || !E || !D || !LT || !LT.build) return;
const ST = LT.ST, HC = LT.HC, HP = Math.PI / 2, UN = LT.un, TX = LT.tex, V3 = THREE.Vector3;
const P = () => G.player, MOB = () => !!(G.touch && G.touch.on), clamp = (x, a, b) => x < a ? a : x > b ? b : x;
let IN = null;           // 現在在哪一間屋子裡
let grp = null;          // 室內的模型
let sc = 0;              // 正在算「屋子裡」的事（碰撞、子彈、鏡頭都用室內的）
let outW = false;        // 正在算街上的事
LT.inside = () => !!IN; LT.cur = () => IN; LT.REFILL = 6; LT.stats = { in: 0, out: 0, loot: 0 };

/* ================= 室內的碰撞、射線、高度 ================= */
/* 世界座標 → 屋子裡（u 沿門口的牆、v 往屋裡） */
const L2 = (x, z) => LT.toL(IN, x, z);
const inUV = (u, v, m) => u > -m && u < IN.w + m && v > IN.vmin - m && v < IN.len + m;
const in3 = (x, y, z) => { if (!IN) return false; const q = L2(x, z); return inUV(q[0], q[1], 0.25) && y > IN.base - 0.4 && y < IN.base + (IN.nf - 1) * ST + IN.rooms[0].h + 0.4; };
LT.in3 = in3;
/* 站在這裡（腳的高度 y）地板多高：樓梯是斜坡，樓梯口上面是洞 */
function floorY(u, v, y) {
  let best = IN.base; const r = y - IN.base + 0.6, s = IN.stair;
  for (let f = IN.nf - 1; f > 0; f--) { const h = f * ST; if (h > r) continue; if (s && u > s.u0 - 0.02 && u < s.u1 + 0.02 && v > s.vS + 0.9 && v < s.vE) continue; best = IN.base + h; break; }
  if (IN.ramps) for (const q of IN.ramps) if (u > q.u0 - 0.06 && u < q.u1 + 0.06 && v > q.v0 && v < q.v1 + 0.02) { const h = q.y0 + (q.y1 - q.y0) * (v - q.v0) / (q.v1 - q.v0); if (h <= r && IN.base + h > best) best = IN.base + h; }
  return best;
}
LT.floorY = (x, z, y) => { const q = L2(x, z); return floorY(q[0], q[1], y); };
const floorOf = y => clamp(Math.floor((y - IN.base + 0.9) / ST), 0, IN.nf - 1);
LT.floorOf = floorOf;
/* 圓（半徑 r）跟牆、家具：往外推；矮的東西（15 公分以下）直接踩過去 */
function collide(p, r) {
  const q = L2(p.x, p.z); let u = q[0], v = q[1], hu = 0, hv = 0, hit = false; const y0 = p.y - IN.base + 0.3, y1 = p.y - IN.base + 1.6;
  for (let k = 0; k < 3; k++) { let any = false;
    for (const b of IN.boxes) {
      if (b.y1 <= y0 || b.y0 >= y1) continue; if (u + r <= b.u0 || u - r >= b.u1 || v + r <= b.v0 || v - r >= b.v1) continue;
      const cu = clamp(u, b.u0, b.u1), cv = clamp(v, b.v0, b.v1), du = u - cu, dv = v - cv, d2 = du * du + dv * dv; if (d2 >= r * r) continue; any = hit = true;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); u = cu + du / d * r; v = cv + dv / d * r; hu = du / d; hv = dv / d; }
      else { const a = u - b.u0, c = b.u1 - u, e = v - b.v0, g = b.v1 - v, m = Math.min(a, c, e, g); if (m === a) { u = b.u0 - r; hu = -1; hv = 0; } else if (m === c) { u = b.u1 + r; hu = 1; hv = 0; } else if (m === e) { v = b.v0 - r; hu = 0; hv = -1; } else { v = b.v1 + r; hu = 0; hv = 1; } }
    }
    if (!any) break; }
  if (u < 0.1) { u = 0.1; hit = true; } if (u > IN.w - 0.1) { u = IN.w - 0.1; hit = true; } if (v < IN.vmin + 0.1) { v = IN.vmin + 0.1; hit = true; } if (v > IN.len - 0.1) { v = IN.len - 0.1; hit = true; }
  if (!hit) return null; const a = LT.toW(IN, u, v), o = LT.toW(IN, 0, 0), n = LT.toW(IN, hu, hv); p.x = a[0]; p.z = a[1]; return { x: n[0] - o[0], z: n[1] - o[1] };
}
/* 射線（世界座標、方向是單位向量）：打到牆、家具、地板、天花板的距離。cam：鏡頭用，欄杆、椅子這類小東西不擋 */
function ray(ox, oy, oz, dx, dy, dz, maxT, cam, wo) { /* wo：只算牆 */
  const a = L2(ox, oz), b = L2(ox + dx, oz + dz), u = a[0], v = a[1], du = b[0] - u, dv = b[1] - v, y = oy - IN.base; let best = maxT;
  for (const q of IN.boxes) { if (q.nc || (wo && !q.wall) || (cam && q.fur && q.y1 - Math.floor(q.y0 / ST) * ST < 1.25)) continue;
    let t0 = -1e9, t1 = 1e9, p, w, t;
    if (Math.abs(du) < 1e-9) { if (u < q.u0 || u > q.u1) continue; } else { p = (q.u0 - u) / du; w = (q.u1 - u) / du; if (p > w) { t = p; p = w; w = t; } if (p > t0) t0 = p; if (w < t1) t1 = w; if (t0 > t1) continue; }
    if (Math.abs(dv) < 1e-9) { if (v < q.v0 || v > q.v1) continue; } else { p = (q.v0 - v) / dv; w = (q.v1 - v) / dv; if (p > w) { t = p; p = w; w = t; } if (p > t0) t0 = p; if (w < t1) t1 = w; if (t0 > t1) continue; }
    if (Math.abs(dy) < 1e-9) { if (y < q.y0 || y > q.y1) continue; } else { p = (q.y0 - y) / dy; w = (q.y1 - y) / dy; if (p > w) { t = p; p = w; w = t; } if (p > t0) t0 = p; if (w < t1) t1 = w; if (t0 > t1) continue; }
    if (t1 < 0) continue; if (t0 < 0) t0 = 0; if (t0 < best) best = t0; }
  if (Math.abs(dy) > 1e-6) for (let f = 0; f < IN.nf; f++) for (const top of [0, 1]) { const h = f * ST + (top ? roofH(f, u, v) : 0); if (top ? dy <= 0 : dy >= 0) continue; const t = (h - y) / dy; if (t < 0 || t >= best) continue; const s = IN.stair, uu = u + du * t, vv = v + dv * t; if (s && uu > s.u0 && uu < s.u1 && vv > s.vS + 0.9 && vv < s.vE && (top ? f < IN.nf - 1 : f > 0)) continue; best = t; }
  return best;
}
const roofH = (f, u, v) => { if (IN.nf > 1) return HC; for (const r of IN.rooms) if (u > r.u0 - 0.1 && u < r.u1 + 0.1 && v > r.v0 - 0.1 && v < r.v1 + 0.1) return r.h; return IN.rooms[0].h; };
LT.ray = ray;
/* 兩點之間有沒有牆（同一層樓看 1.4 公尺高的地方） */
LT.see = function (x0, y0, z0, x1, y1, z1, wo) { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.hypot(dx, dy, dz); if (d < 0.05) return true; return ray(x0, y0, z0, dx / d, dy / d, dz / d, d, true, wo) >= d - 0.06; };

/* 世界的函式包一層：算屋子裡的事用室內的，其他照舊 */
const mine = p => IN && (p === P() || p.lootN) && !outW;
{ const c0 = W.collide; W.collide = function (p, r) { return mine(p) ? collide(p, p === P() ? Math.min(r, 0.27) : Math.min(r, 0.25)) : c0.call(this, p, r); };
  const b0 = W.blocked; W.blocked = function (x, z, r) { if (IN && sc) { const q = { x, z, y: P().y }; collide(q, r); return Math.abs(q.x - x) > 1e-4 || Math.abs(q.z - z) > 1e-4; } return b0.call(this, x, z, r); };
  const g0 = W.groundY; W.groundY = function (x, z, y) { if (IN && sc) { const q = L2(x, z); if (inUV(q[0], q[1], 0.3)) return floorY(q[0], q[1], y === undefined ? P().y : y); } return g0.call(this, x, z, y); };
  const r0 = W.rayHit; W.rayHit = function (ox, oy, oz, dx, dy, dz, maxT, skip) { if (IN && sc && in3(ox, oy, oz)) return ray(ox, oy, oz, dx, dy, dz, maxT, skip !== undefined && skip !== false || sc === 2); return r0.call(this, ox, oy, oz, dx, dy, dz, maxT, skip); };
  const s0 = W.segHit; W.segHit = function (ax, az, bx, bz, low) { if (IN && sc) { const y = P().y + 1.4; return !LT.see(ax, y, az, bx, y, bz); } return s0.call(this, ax, az, bx, bz, low); };
  const h0 = W.hwFoot; W.hwFoot = function (p, r) { return mine(p) ? false : h0.call(this, p, r); };
  const a0 = W.roomAt; W.roomAt = function (x, z) { return IN && sc ? IN.rm : a0.call(this, x, z); };
  const w0 = W.waterBlock; if (w0) W.waterBlock = function (x, z, r) { return IN && sc ? false : w0.call(this, x, z, r); }; }

/* 只看屋子裡的人：打架、開槍、瞄準、對話都不會隔著牆碰到街上的人和車 */
let sw = null;
function unswap() { if (!sw) return; const s = sw; sw = null; const sub = G.npcs, sv = G.vehicles; G.npcs = s.n; G.vehicles = s.v; for (const n of sub) if (!s.set.has(n) && !s.n.includes(n)) s.n.push(n); for (const n of s.set) if (n.removed) { const i = s.n.indexOf(n); if (i >= 0) s.n.splice(i, 1); } for (const v of sv) if (!s.v.includes(v)) s.v.push(v); }
LT.scope = function (fn, a, b, cam) {
  if (!IN) return fn(a, b); if (sw) return fn(a, b);
  const sub = G.npcs.filter(n => n.lootN); sw = { n: G.npcs, v: G.vehicles, set: new Set(sub) }; G.npcs = sub; G.vehicles = []; const s1 = sc; sc = cam ? 2 : 1;
  try { return fn(a, b); } finally { sc = s1; unswap(); if (!IN) sc = 0; }
};
/* 人在屋子裡，而且現在算的不是屋子裡的事 */
LT.safe = () => !!IN && !sw;
/* 街上的系統更新時，玩家的位置當成在門裡面：警察會來到門口，車子不會撞到屋子裡的人 */
function world(fn, self, args) { const p = P(), x = p.x, z = p.z, d = IN.d, qx = d.x - d.nx * 0.7, qz = d.z - d.nz * 0.7; p.x = qx; p.z = qz; outW = true; const s = sc; sc = 0; try { return fn.apply(self, args); } finally { outW = false; sc = s; if (IN && p.x === qx && p.z === qz) { p.x = x; p.z = z; } } }
{ const u0 = E.update; E.update = function (dt) { if (!IN) return u0.apply(this, arguments); const X = G.bladefx; if (X && X.preIn) { LT.scope(X.preIn, dt); if (!IN) return u0.apply(this, arguments); } /* 日輪刀的招式照屋子裡的位置和牆算，不是從大門口出去 */ return world(u0, this, arguments); };
  const f0 = E.fireRay; E.fireRay = function (ox, oy, oz) { if (IN && !sw && in3(ox, oy, oz) && !outW) { const a = arguments, t = this; return LT.scope(() => f0.apply(t, a)); } return f0.apply(this, arguments); };
  const b0 = E.bubbles; E.bubbles = function () { return IN ? LT.scope(() => b0.call(E)) : b0.apply(this, arguments); };
  const x0 = FX.update; FX.update = function (dt) { if (!IN) return x0.apply(this, arguments); const s = sc, t = this, a = arguments; sc = 1; try { return x0.apply(t, a); } finally { sc = s; } };
  if (G.arms && G.arms.blast) { const l0 = G.arms.blast; G.arms.blast = function (x, y, z, R, Dm, owner, o) { if (!IN) return l0.apply(this, arguments); const t = this; if (in3(x, y, z)) { if (LT.ppl) LT.ppl.noise(x, z, y, 9); return LT.scope(() => l0.call(t, x, y, z, R, Dm, owner, o)); } return l0.call(t, x, y, z, R, Dm, owner, Object.assign({}, o, { noPlayer: true })); }; }
  if (G.equip && G.equip.summon) { const s0 = G.equip.summon; G.equip.summon = function () { if (IN) { UI.sub('在屋子裡叫不了，先出去。', 1.8); Sfx.click(); return false; } return s0.apply(this, arguments); }; }
  if (G.life && G.life.trySleep) { const t0 = G.life.trySleep; G.life.trySleep = function () { if (IN) { UI.sub('這是別人家，睡著了就完了。要睡回自己的地方睡。', 2.6); return false; } return t0.apply(this, arguments); }; } }
/* 牆外的人打不到屋子裡的玩家。main.js 比這個檔案晚載入，所以第一次進屋才包 */
function wrapHurt() { const h0 = G.hurtPlayer; if (!h0 || h0.loot) return; const hf = function (d, src) { if (IN && (outW || (src && typeof src === 'object' && src !== P() && !src.lootN))) return; return h0.apply(this, arguments); }; Object.assign(hf, h0); hf.loot = true; G.hurtPlayer = hf; const t0 = G.throwPlayer; if (t0) G.throwPlayer = function () { if (LT.safe()) return; return t0.apply(this, arguments); }; } /* 外面的車、爆炸、怪物也撞不飛 */
/* 在屋子裡，外面的聲音變小（雨聲、風聲、街上的車） */
let muf = 1; { const n0 = Sfx.noise, v0 = Sfx.vol; Sfx.noise = function (d, v, f, t) { return n0.call(this, d, v * muf, f, t); }; Sfx.vol = function (x, z) { const v = v0.call(this, x, z); if (!IN) return v; const q = L2(x, z); return inUV(q[0], q[1], 0.3) ? v : v * 0.4; };
  if (G.weather && G.weather.update) { const w0 = G.weather.update; G.weather.update = function () { if (!IN) return w0.apply(this, arguments); muf = 0.28; const sh = G.shake; try { return w0.apply(this, arguments); } finally { muf = 1; G.shake = Math.min(G.shake, sh + 0.02); } }; } }
/* 窗外那一小段有沒有別的房子（有的話窗戶用毛玻璃）；自己這棟往外 1 公尺以內不算 */
LT.inBld = function (x, z, y, b, k) { for (const q of nearB(x, z)) { const bb = q.bb; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue; if (q === b) { if (k >= 1 && W.geo.pip(q.p, x, z)) return true; continue; } if ((q.h || 6) > y - 0.5 && W.geo.pip(q.p, x, z)) return true; } return false; };
let nbK = '', nbL = []; function nearB(x, z) { const T = W.TILE, i = Math.floor(x / T), j = Math.floor(z / T), k = i + ',' + j; if (k !== nbK) { nbK = k; nbL = []; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const s = W.bTile.get(W.key(i + a, j + c)); if (s) nbL.push(...s); } } return nbL; }

/* ================= 進門、出門 ================= */
let tr = null; // 進出門的轉場：{ t, to:'in'|'out', d }
const busyOn = () => { G.busy = true; }, busyOff = () => { G.busy = !!(UI.D || UI.M || UI.T); };
LT.trans = () => !!tr;
/* 按 E 進門：鐵捲門拉下來的先撬開 */
LT.go = function (d) {
  const p = P(); if (IN || tr || act || p.dead || p.veh) return false;
  if (d.pry && !pried.has(keyOf(d))) { startAct({ kind: 'pry', d, dur: 2.6, x: p.x, z: p.z, yaw: Math.atan2(-d.nx, -d.nz), label: '撬鐵捲門' }); return true; }
  tr = { t: 0, to: 'in', d }; busyOn(); UI.prompt(''); UI.fade(1, 0.22); Sfx.noise(0.12, 0.16, 900); Sfx.tone(210, 0.07, 0.1, 'square', 150); return true;
};
LT.goOut = function () { if (!IN || tr || act) return false; tr = { t: 0, to: 'out' }; busyOn(); UI.prompt(''); UI.fade(1, 0.2); Sfx.noise(0.12, 0.16, 700); return true; };
const keyOf = LT.keyOf = d => W.bldKey(d.b) + ':' + d.id;
const pried = new Set();
/* 真的進去（測試也用這個，沒有轉場） */
LT.enter = function (d) {
  if (IN) LT.leave(); const p = P(), bx = W.groundY(d.sx, d.sz); if (p.roof) return false; wrapHurt();
  const t0 = performance.now(), q = LT.build(d); q.vmin = Math.min(0, ...q.rooms.map(r => r.v0)); q.rm = { type: 'loot', loot: true, name: q.name, ex: d.sx, ez: d.sz }; IN = q; q.bx = bx; LT.stats.in++;
  stock(q); lights(q); mesh(q); q.ms = performance.now() - t0;
  const a = LT.toW(q, q.entry.u, q.entry.v); p.x = a[0]; p.z = a[1]; p.y = q.base; p.vx = p.vz = p.vy = 0; p.speed = 0; p.jumpT = undefined; p.onVeh = null; p.swim = null; p.vault = p.climb = null; p.yaw = Math.atan2(-d.nx, -d.nz); G.cam.yaw = p.yaw; G.cam.pitch = 0.16; p.lmx = p.x; p.lmz = p.z; p.room = q.rm; if (p.act) G.stopAct();
  q.pk = []; q.seenIn = p.wanted > 0 && p.seen; hookRender(); if (LT.ppl) LT.ppl.enter(q); uniforms(0, true); bar.mk(); if (typeof document !== 'undefined' && document.body && document.body.classList) document.body.classList.add('inloot'); return q;
};
/* 離開：o.stay 人已經被移到別的地方（送醫院、計程車…），只收掉室內 */
LT.leave = function (o) {
  if (!IN) return; const q = IN, p = P(), d = q.d; stopAct(); if (LT.ppl) LT.ppl.leave(q, o || {}); IN = null; sc = 0; unswap(); tr = null; if (G.vfx && G.vfx.wipe) { const v1 = Math.max(...q.rooms.map(r => r.v1)) + 0.3; G.vfx.wipe(e => { const c = LT.toL(q, e.x, e.z); return c[0] > -0.3 && c[0] < q.w + 0.3 && c[1] > -0.1 && c[1] < v1; }); }
  if (grp) { G.scene.remove(grp); grp.traverse(m => { if (m.geometry) m.geometry.dispose(); }); grp = null; } if (p.room === q.rm) p.room = null; cs = null; LT.stats.out++;
  if (!(o && o.stay)) { p.x = d.sx; p.z = d.sz; p.y = W.groundY(d.sx, d.sz, d.gy === undefined ? undefined : d.gy + 0.3); p.vx = p.vz = p.vy = 0; p.speed = 0; p.yaw = Math.atan2(d.nx, d.nz); G.cam.yaw = p.yaw; G.cam.pitch = 0.2; p.lmx = p.x; p.lmz = p.z; p.hwTop = p.y; p.jumpT = undefined; p.room = W.roomAt(p.x, p.z); }
  D.dirty = true; UI.prompt(''); toast.clear(); if (typeof document !== 'undefined' && document.body && document.body.classList) document.body.classList.remove('inloot'); return q;
};
/* 被送到別的地方（醫院、讀檔、計程車、火車）：main.js 的 placeAt 一開始就會叫這個 */
LT.placeHook = () => { if (IN) LT.leave({ stay: true }); if (tr) { tr = null; busyOff(); UI.fade(0, 0.4); } };
/* 在屋子裡存檔：讀檔時要站在門口，不是卡在牆裡 */
LT.savePos = () => IN ? { x: IN.d.sx, z: IN.d.sz, yaw: Math.atan2(IN.d.nx, IN.d.nz) } : null;
function trans(dt) {
  if (!tr) return; tr.t += dt; const p = P(); p.speed = 0; if (p.dead) { tr = null; busyOff(); return; }
  if (tr.t < 0.26) return; const q = tr; tr = null; busyOff();
  if (q.to === 'in') { const I = LT.enter(q.d); UI.fadeA = 1; UI.fade(0, 0.35); if (I) { const a = D.addr(q.d), n = I.loots.length, s = I.loots.filter(L => L.got).length; UI.sub('走進' + I.name + '（' + a.road + ' ' + a.num + '）' + (s >= n ? '，這裡已經被搜光了。' : s ? '，已經搜過 ' + s + '／' + n + ' 個地方。' : '。'), 2.6); if (!LT.told) { LT.told = true; setTimeout(() => { if (IN) UI.sub(MOB() ? '走到櫃子、抽屜、冰箱前面點綠色按鈕搜。蹲著走比較不會吵醒人。' : '走到櫃子、抽屜、冰箱前面按 E 搜。按 C 蹲著走比較不會吵醒人。', 5); }, 2700); } } }
  else { LT.leave(); UI.fadeA = 1; UI.fade(0, 0.3); }
}

/* ================= 模型 ================= */
function mesh(q) {
  grp = new THREE.Group(); grp.name = 'loot'; grp.position.set(q.o[0], q.base, q.o[1]); grp.rotation.y = q.d.f.ry; grp.updateMatrixWorld(true); q.fg = []; let nv = 0;
  for (let f = 0; f < q.nf; f++) { const g = new THREE.Group(); grp.add(g); q.fg.push(g); const M = q.B.mb[f] || {}; for (const k in M) { const b = M[k]; if (!b.size) continue; const m = new THREE.Mesh(b.geo(), LT.mat(k)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = k === 'shadow' || k === 'stain' ? 1 : k === 'glass' ? 3 : 0; g.add(m); nv += b.nv; } const hm = LT.haloMesh(q, f); if (hm) g.add(hm); } sunT = -9;
  LT.heights(q); UN.uAge.value = q.old ? 1 : 0; UN.uInd.value = q.kind === 'factory' || q.kind === 'site' || q.kind === 'shed' ? 1 : 0; for (let i = 0; i < LT.NR; i++) UN.uS.value[i].w = 0;
  for (const p of q.parts) { if (!p.m.size) continue; const m = p.o = new THREE.Mesh(p.m.geo(), LT.mat(p.k, true)); m.position.set(p.x, p.y, p.z); m.rotation.set(0, p.a, 0, 'YXZ'); q.fg[Math.min(p.f, q.nf - 1)].add(m); nv += p.m.nv; p.t = 0; p.want = 0; pose(p); }
  for (const L of q.loots) if (L.got) for (const p of L.parts) { p.t = p.want = L.keep ? 0 : 1; pose(p); }
  if (LT.bedQuilts) nv += LT.bedQuilts(q); if (LT.messInit) LT.messInit(q); q.nv = nv; q.B = null; for (const p of q.parts) p.m = null; G.scene.add(grp); UN.uInv.value.copy(grp.matrixWorld).invert();
}
/* 抽屜滑出來、櫃門轉開 */
const _s = new V3(); function pose(p) { if (!p.o) return; const m = p.mo, e = p.t * p.t * (3 - 2 * p.t); if (m.s) { _s.set(m.s[0] * e, m.s[1] * e, m.s[2] * e).applyAxisAngle(THREE.Object3D.DefaultUp || THREE.Object3D.DEFAULT_UP, p.a); p.o.position.set(p.x + _s.x, p.y + _s.y, p.z + _s.z); } p.o.rotation.set((m.rx || 0) * e, p.a + (m.r || 0) * e, 0, 'YXZ'); }
function parts(dt) {
  const p = P(), q = L2(p.x, p.z), f = floorOf(p.y); for (const a of IN.autos) { if (a.f !== f) continue; let near = Math.hypot(a.u - q[0], a.v - q[1]) < 1.35; if (!near) for (const n of IN.ppl || []) if (n.lf === f && Math.hypot(a.u - n.lu, a.v - n.lv) < 1.1 && !n.still) near = true; if (near && !a.p.want) { a.p.want = 1; a.p.sp = 3.2; Sfx.tone(170, 0.1, 0.035, 'sine', 120); } }
  for (const a of IN.parts) if (a.t !== a.want) { a.t = a.want > a.t ? Math.min(a.want, a.t + dt * (a.sp || 2.6)) : Math.max(a.want, a.t - dt * (a.sp || 2.6)); pose(a); }
}

/* ================= 燈 ================= */
/* 每個房間的窗戶、燈有沒有開、從哪個門透光過來 */
function lights(q) {
  const day = G.dayF === undefined ? 1 : G.dayF, hr = G.clock, night = hr >= 23 || hr < 6, eve = hr >= 17.5 && hr < 23, R = LT.rng(q.key + '/' + G.day + '/' + Math.floor(hr / 3));
  for (const r of q.rooms) { r.win = null; let A = 0; for (const o of r.ops) { const w = o.q; if (w.kind !== 'win') continue; const ar = (w.a1 - w.a0) * (w.y1 - w.y0) * (w.real ? 1 : 0.6); A += ar; if (!r.win || ar > r.win.ar) { const c = (w.a0 + w.a1) / 2, S = o.side; r.win = { ar, u: w.ax === 'v' ? c : w.at, v: w.ax === 'v' ? w.at : c, y: r.f * ST + (w.y0 + w.y1) / 2, n: S === 'L' ? [1, 0, 0] : S === 'R' ? [-1, 0, 0] : S === 'F' ? [0, 0, -1] : [0, 0, 1] }; } } if (r.win) r.win.k = clamp(A * (q.kind === 'site' ? 1.5 : q.kind === 'school' ? 0.75 : 0.42) / Math.sqrt(Math.max(1, (r.u1 - r.u0) * (r.v1 - r.v0) / 14)), 0.18, q.kind === 'site' || q.kind === 'school' ? 1.9 : 1.35); }
  for (const r of q.rooms) { r.nb = []; for (const o of r.ops) if (o.q.kind === 'door' || o.q.kind === 'arch') for (const t of q.rooms) if (t !== r && t.f === r.f && t.ops.some(x => x.q === o.q)) r.nb.push({ r: t, q: o.q, k: o.q.kind === 'arch' ? 0.42 : 0.2 }); if (q.stair && (r.k === 'hall' || r.k === 'stair')) for (const t of q.rooms) if (Math.abs(t.f - r.f) === 1 && (t.k === 'hall' || t.k === 'stair')) r.nb.push({ r: t, q: { ax: 'v', at: (t.f > r.f ? q.stair.vE - 0.3 : q.stair.vS + 1.1), a0: q.stair.u0, a1: q.stair.u1 }, k: 0.36 }); }
  const work = ['office', 'factory', 'school', 'clinic', 'shop', 'temple'].includes(q.kind), open = hr >= 8 && hr < 18;
  for (const r of q.rooms) { const dark = !r.win || day < 0.25; let on = false; if (work) on = open ? !r.win || q.kind === 'temple' || q.kind === 'factory' || R() < 0.5 : R() < (q.kind === 'temple' && r.k === 'side' ? 0.6 : 0.05); /* 廟裡、廠房白天也點著燈 */ else if (q.kind === 'home') on = night ? (r.k === 'hall' || r.k === 'stair') && R() < 0.3 : eve ? (r.k === 'living' || r.k === 'stair' ? R() < 0.85 : R() < 0.4) : dark && R() < 0.35; else on = open && R() < 0.4; r.on = on; r.lv = on ? 1 : 0; }
}
LT.toggle = function (r) { r.on = !r.on; r.ft = r.on && r.lamp.t === 'tube' ? 0.5 : 0; Sfx.tone(r.on ? 900 : 620, 0.03, 0.12, 'square'); if (LT.ppl) LT.ppl.light(r); };
const _v = new V3(), _m = new THREE.Matrix4();
/* 這個點有多亮（0 全黑～1）：決定要不要開手電筒 */
const bright = r => Math.max(r.lv || 0, r.win ? r.win.k * (G.dayF || 0) * 1.4 : 0, ...r.nb.map(n => (n.r.lv || 0) * n.k * 0.8 + (n.r.win ? n.r.win.k * (G.dayF || 0) * n.k : 0)), 0);
const roomAt = LT.roomIn = (u, v, f) => { let b = null, bd = 1e9; for (const r of IN.rooms) { if (r.f !== f) continue; const du = Math.max(r.u0 - u, 0, u - r.u1), dv = Math.max(r.v0 - v, 0, v - r.v1), d = du * du + dv * dv; if (d < bd) { bd = d; b = r; } } return b; };
let torch = 0;
function uniforms(dt, now) {
  const q = IN, p = P(), day = G.dayF === undefined ? 1 : G.dayF, rn = G.rain || 0, sk = day * (1 - rn * 0.45), nt = 1 - day; if (q.fg) { sunPatch(q); LT.halSee(q, dt, now); }
  UN.uDay.value.set(0.96 * sk + 0.026 * nt, 0.99 * sk + 0.028 * nt, 1.06 * sk + 0.04 * nt); const am = { factory: 2, shed: 2.1, site: 2.1, temple: 1.7 }[q.kind] || 1.15; /* 又高又大、窗戶少的地方：白天不要整片黑 */ UN.uAmb.value.set(0.08 * sk * am + 0.008 + 0.007 * nt, 0.085 * sk * am + 0.0095 + 0.0078 * nt, 0.094 * sk * am + 0.0145 + 0.0105 * nt); { let b = null, bk = 0; for (const L of q.loots) if (L.t === 'fridge' && L.parts.length && L.parts[0].t > 0.05 && L.f === floorOf(p.y)) { const c = L2(p.x, p.z), k = L.parts[0].t / (0.5 + Math.hypot(L.u - c[0], L.v - c[1])); if (k > bk) { bk = k; b = L; } } if (b) { const l = Math.hypot(b.su - b.u, b.sv - b.v) || 1; UN.uP.value.set(b.u + (b.su - b.u) / l * 0.12, b.y + 0.15, -(b.v + (b.sv - b.v) / l * 0.12), 0.34 * b.parts[0].t); } else UN.uP.value.w = 0; } /* 冰箱打開會亮 */
  for (const r of q.rooms) { const i = r.id; if (i >= LT.NR) break; const w = r.on ? 1 : 0; r.lv = now ? w : r.lv + clamp(w - r.lv, -dt * 9, dt * 6); if (r.ft > 0) r.ft -= dt; const fl = r.ft > 0 ? (Math.sin(G.t * 61) > 0.2 ? 0.9 : 0.15) : 1, a = r.lamp, c = UN.uLC.value[i]; UN.uB0.value[i].set(r.u0, r.f * ST, -r.v1); UN.uB1.value[i].set(r.u1, r.f * ST + r.h, -r.v0);
    if (r.lv > 0.02) { UN.uL.value[i].set(a.u, a.y, -a.v, r.lv * fl); c.set(a.c[0] * a.k, a.c[1] * a.k, a.c[2] * a.k); }
    else { let b = null; for (const n of r.nb) if (n.r.lv > 0.02 && (!b || n.k > b.k)) b = n; if (b) { const o = b.q, m = (o.a0 + o.a1) / 2; UN.uL.value[i].set(o.ax === 'v' ? m : o.at, r.f * ST + 1.5, -(o.ax === 'v' ? o.at : m), -b.k * b.r.lv); const l = b.r.lamp; c.set(l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k); } else UN.uL.value[i].set(a.u, a.y, -a.v, 0); }
    let W1 = r.win, k = W1 ? W1.k : 0; if (!W1) for (const n of r.nb) if (n.r.win && n.k * n.r.win.k > k) { const o = n.q, m = (o.a0 + o.a1) / 2, uu = o.ax === 'v' ? m : o.at, vv = o.ax === 'v' ? o.at : m; k = n.k * n.r.win.k * 0.9; W1 = { u: uu, v: vv, y: r.f * ST + 1.3, n: o.ax === 'v' ? [0, 0, (r.v0 + r.v1) / 2 > vv ? -1 : 1] : [(r.u0 + r.u1) / 2 > uu ? 1 : -1, 0, 0] }; }
    if (W1) { UN.uW.value[i].set(W1.u, W1.y, -W1.v, k); UN.uWN.value[i].set(W1.n[0], W1.n[1], W1.n[2]); } else UN.uW.value[i].set(0, 0, 0, 0);
    const s = q.sl && q.sl[i]; if (s) { UN.uS.value[i].set(s.u, s.y, s.z, s.k * (s.fo ? r.lv : s.tv ? 0.8 + 0.2 * Math.sin(G.t * 7.3) * Math.sin(G.t * 2.9 + 1) : 1)); UN.uSC.value[i].set(s.c.r, s.c.g, s.c.b); } }
  const c = L2(p.x, p.z), f = floorOf(p.y), r = roomAt(c[0], c[1], f); q.pr = r; q.pu = c[0]; q.pv = c[1]; q.pf = f; const br = r ? bright(r) : 1, want = br < 0.2 && !LT.noTorch ? 1 : br > 0.3 ? 0 : torch > 0.5 ? 1 : 0; torch = now ? want : torch + clamp(want - torch, -dt * 5, dt * 5); q.br = br; LT.torch = torch;
}
/* ================= 白天從窗戶照進來、落在地上的陽光 =================
   太陽的方向和街上一樣（render.js）：照得到的那一面才有。每一扇窗的四個角順著陽光投到地板上，窗框、鐵窗的影子也在裡面；毛玻璃的比較淡、邊緣比較糊。
   畫法是把底下的地板調亮（不是蓋一張白的），所以磁磚、木紋都還看得到；每 0.1 小時重算一次。 */
let sunT = -9, sunMat = null;
function sunPatch(q) {
  const el = Math.sin((G.clock - 6) / 12 * Math.PI), ce = Math.cos((G.clock - 6) / 12 * Math.PI), rn = G.rain || 0, K = clamp((el - 0.12) * 3, 0, 1) * Math.pow(1 - clamp(rn, 0, 1), 2); if (sunMat) sunMat.uniforms.uK.value = K * 0.62;
  if (Math.abs(sunT - G.clock) < 0.1) return; sunT = G.clock;
  if (!sunMat) sunMat = new THREE.ShaderMaterial({ uniforms: { uK: { value: K * 0.62 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    vertexShader: 'attribute vec4 wi; attribute vec4 bd; varying vec2 vU; varying vec4 vW; varying vec4 vB; varying vec2 vP; void main() { vU = uv; vW = wi; vB = bd; vP = vec2(position.x, -position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uK; varying vec2 vU; varying vec4 vW; varying vec4 vB; varying vec2 vP; float bar(float d, float w, float s) { return 1.0 - smoothstep(w, w + s, abs(d)); } void main() { float s = vW.w > 0.5 ? 0.22 : 0.035 + 0.05 * vU.y; vec2 p = vU * vW.xy, e = min(p, vW.xy - p); float k = smoothstep(0.0, s, e.x) * smoothstep(0.0, s, e.y); if (vW.z > 1.5) k *= 1.0 - 0.75 * bar(p.x - vW.x * 0.5, 0.03, s * 0.7); if (vW.w < 0.5) { float g = abs(fract(p.x / 0.13 + 0.5) - 0.5) * 0.13; k *= 1.0 - 0.34 * (1.0 - smoothstep(0.004, 0.03 + 0.03 * vU.y, g)); } k *= smoothstep(0.0, 0.03, min(min(vP.x - vB.x, vB.y - vP.x), min(vP.y - vB.z, vB.w - vP.y))); gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * (uK * k * (vW.w > 0.5 ? 0.42 : 1.0)), 1.0); }' });
  for (const g of q.fg) { const o = g.userData.sun; if (o) { g.remove(o); o.geometry.dispose(); g.userData.sun = null; } } if (K <= 0.01) return;
  const o0 = LT.toW(q, 0, 0), ux = LT.toW(q, 1, 0), vx = LT.toW(q, 0, 1), Lx = ce * 90, Ly = Math.max(0.25, Math.abs(el)) * 150, Lz = 70, su = -(Lx * (ux[0] - o0[0]) + Lz * (ux[1] - o0[1])) / Ly, sv = -(Lx * (vx[0] - o0[0]) + Lz * (vx[1] - o0[1])) / Ly;
  for (let f = 0; f < q.nf; f++) {
    const P = [], U = [], A = [], D = [], I = []; for (const r of q.rooms) { if (r.f !== f) continue; for (const o of r.ops) { const w = o.q; if (w.kind !== 'win') continue; const S = o.side, into = S === 'L' ? su : S === 'R' ? -su : S === 'F' ? sv : -sv; if (into < 0.04) continue;
      const t = (w.t || 0.12) / 2, at = w.at + (S === 'L' || S === 'F' ? t : -t), n = P.length / 3, W0 = w.a1 - w.a0, H0 = w.y1 - w.y0, y = f * ST + 0.013; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const c = w.a0 + a * W0, h = w.y0 + b * H0, u = (w.ax === 'v' ? c : at) + su * h, v = (w.ax === 'v' ? at : c) + sv * h; P.push(u, y, -v); U.push(a, b); A.push(W0, H0, W0 > 1 ? 2 : 1, w.real ? 0 : 1); D.push(r.u0, r.u1, r.v0, r.v1); } I.push(n, n + 1, n + 2, n, n + 2, n + 3); } }
    if (!I.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('wi', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('bd', new THREE.Float32BufferAttribute(D, 4)); g.setIndex(I);
    sunMat.side = THREE.DoubleSide; const m = new THREE.Mesh(g, sunMat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 2; q.fg[f].add(m); q.fg[f].userData.sun = m; }
}
/* 兩次畫：先街道、再室內 */
const fxSet = () => { const a = [], s = new Set(FX.pool.map(q => q.m).concat(FX.tr.map(q => q.l))); for (const o of G.scene.children) if (o.userData.lootFx || s.has(o)) a.push(o); return a; };
let fxL = null, _cp = new V3(), _cd = new V3(), hooked = false;
function seeOut(cam) { // 鏡頭看得到外面嗎（真的窗戶在畫面裡、中間沒有牆）：看不到回傳 0，不畫街道、省一半；看得到回傳窗戶離鏡頭多遠，街道從那裡開始畫（窗戶和鏡頭之間的東西不會跑進窗框裡）
  cam.updateMatrixWorld(); cam.getWorldDirection(_cd); const cp = cam.position, f = floorOf(P().y); let D0 = 1e9; wOut = null;
  for (const o of IN.ops) {
    if (o.kind !== 'win' || !o.real || Math.abs(o.f - f) > 1) continue; const c = (o.a0 + o.a1) / 2, h = (o.a1 - o.a0) / 2 - 0.06, at = o.at + (o.ax === 'v' ? 1 : -1) * (o.out > 0 ? 0.12 : -0.12); let see = false, m = 1e9;
    for (const [e, y] of [[0, 0.5], [-1, 0.06], [1, 0.06], [-1, 0.94], [1, 0.94]]) { const a = c + e * h, w = o.ax === 'v' ? LT.toW(IN, a, at) : LT.toW(IN, at, a), yy = IN.base + o.f * ST + o.y0 + (o.y1 - o.y0) * y, dp = (w[0] - cp.x) * _cd.x + (yy - cp.y) * _cd.y + (w[1] - cp.z) * _cd.z; m = Math.min(m, dp); if (see || dp < 0) continue; _v.set(w[0], yy, w[1]).project(cam); if (Math.abs(_v.x) > 1.3 || Math.abs(_v.y) > 1.3) continue; if (LT.see(cp.x, cp.y, cp.z, w[0], yy, w[1], true)) see = true; }
    if (see) { D0 = Math.min(D0, m); const k = o.ax + (o.out > 0 ? 1 : 0) + Math.round(o.at * 4); wOut = wOut === null || wOut.k === k ? { k, ax: o.ax, at: o.at, s: (o.ax === 'v' ? 1 : -1) * (o.out > 0 ? 1 : -1), c } : { k: 'x' }; } }
  return D0 > 1e8 ? 0 : clamp(D0 - 0.05, 0.25, 20);
}
/* 斜的近平面：只畫外牆外面 35 公分以後的東西（兩面牆的窗戶同時看得到時才用原本的） */
let wOut = null; const _c4 = new THREE.Vector4(), _q4 = new THREE.Vector4();
function oblique(cam) {
  const w = wOut; if (!w || w.k === 'x') return; const pt = k => w.ax === 'v' ? LT.toW(IN, w.c, w.at + w.s * k) : LT.toW(IN, w.at + w.s * k, w.c), a = pt(0.35), b = pt(1.35), nx = b[0] - a[0], nz = b[1] - a[1], e = cam.matrixWorldInverse.elements; cam.updateMatrixWorld();
  _v.set(a[0], cam.position.y, a[1]).applyMatrix4(cam.matrixWorldInverse); const x = e[0] * nx + e[8] * nz, y = e[1] * nx + e[9] * nz, z = e[2] * nx + e[10] * nz; _c4.set(x, y, z, -(x * _v.x + y * _v.y + z * _v.z)); if (_c4.w > -0.12) return;
  const P = cam.projectionMatrix.elements; _q4.set((Math.sign(_c4.x) + P[8]) / P[0], (Math.sign(_c4.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); _c4.multiplyScalar(2 / _c4.dot(_q4)); P[2] = _c4.x; P[6] = _c4.y; P[10] = _c4.z + 1; P[14] = _c4.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
function hookRender() {
  const R = G.renderer; if (hooked || !R) return; hooked = true; const r0 = R.render; LT.r0 = r0;
  R.render = function (s, cam) { if (!IN || !grp || s !== G.scene || cam !== G.camera) return r0.call(R, s, cam); draw(r0, R, s, cam); };
}
/* 手電筒看得到的深度（電腦才有；省電畫質不做） */
let tR = null, tS = null, tC = null, tM = null; const _hid = [];
function torchMap(r0, R, men) {
  UN.uTK.value = 0; const F = UN.uF.value; if (LT.lite || G.quality === 0 || !(F.w > 0.02) || LT.noTS) return;
  if (!tR) { tR = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType) }); tS = new THREE.Scene(); tC = new THREE.PerspectiveCamera(87, 1, 0.16, 24); tM = [0, 1].map(() => new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); UN.uTS.value = tR.depthTexture; }
  tC.position.set(F.x, F.y, F.z).applyMatrix4(grp.matrixWorld); _v.copy(UN.uFD.value).transformDirection(grp.matrixWorld).add(tC.position); tC.lookAt(_v); tC.updateMatrixWorld(); UN.uTM.value.multiplyMatrices(tC.projectionMatrix, tC.matrixWorldInverse).multiply(grp.matrixWorld);
  _hid.length = 0; grp.traverse(o => { if (o.visible && (o.isSprite || o.isPoints || (o.material && o.material.transparent))) { o.visible = false; _hid.push(o); } }); const old = R.getRenderTarget(), ac = R.autoClear; R.autoClear = false;
  try { R.setRenderTarget(tR); R.clear(true, true, true); tS.children = [grp]; tS.overrideMaterial = tM[0]; r0.call(R, tS, tC); const m = men.filter(n => n.h.g.visible); if (m.length) { tS.children = m.map(n => n.h.g); tS.overrideMaterial = tM[1]; r0.call(R, tS, tC); } UN.uTK.value = 1; } finally { tS.children = []; R.setRenderTarget(old); R.autoClear = ac; for (const o of _hid) o.visible = true; }
}
/* 正在看的那個抽屜、櫃子：上面一個小圈，知道按 E 會搜哪一個 */
let mk = null; LT.markAt = null;
function marker() {
  const a = LT.markAt, L = a && G.t - a.t < 0.25 ? a.L : null, on = !!L && !L.got && !act && !tr && !LT.noMark; if (!mk) { if (!on || typeof document === 'undefined') return; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = 'rgba(10,14,18,.55)'; x.lineWidth = 9; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.stroke(); x.strokeStyle = '#fff4d0'; x.lineWidth = 4.5; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.stroke(); x.fillStyle = 'rgba(10,14,18,.5)'; x.beginPath(); x.arc(32, 32, 8, 0, 7); x.fill(); x.fillStyle = '#ffcf5a'; x.beginPath(); x.arc(32, 32, 5.5, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); mk.renderOrder = 30; }
  if (mk.parent !== grp) { if (mk.parent) mk.parent.remove(mk); if (grp) grp.add(mk); } mk.visible = on; if (!on) return; const c = L2(P().x, P().z), du = c[0] - L.u, dv = c[1] - L.v, l = Math.hypot(du, dv) || 1, k = Math.min(0.28, l * 0.4), z = (0.085 + 0.008 * Math.sin(G.t * 5)); mk.position.set(L.u + du / l * k, L.y + 0.04, -(L.v + dv / l * k)); mk.scale.set(z, z, 1);
}
function draw(r0, R, s, cam) {
  const p = P(), all = s.children, n0 = cam.near, gx = G.gfx || {}, ppl = G.npcs.filter(n => n.lootN), hs = [p.h.g, grp, ...ppl.map(n => n.h.g), ...IN.pk.map(k => k.g)], vis = hs.map(o => o.visible), out = LT.out = LT.forceOut || seeOut(cam), ac = R.autoClear, sn = R.shadowMap.needsUpdate; if (!fxL || G.frameN % 120 === 0) fxL = fxSet();
  const lg = all.filter(o => o.isLight), hemi = lg.find(l => l.isHemisphereLight && l !== gx.flash), sun = gx.sun, keep = lg.map(l => l.intensity);
  const ar = R.info.autoReset, bg = s.background; R.info.autoReset = false; R.info.reset();
  if (out) { for (const o of hs) o.visible = false; cam.near = LT.forceOut ? 0.3 : out; cam.updateProjectionMatrix(); if (!LT.forceOut) oblique(cam); r0.call(R, s, cam); hs.forEach((o, i) => { o.visible = vis[i]; }); }
  else R.clear(true, true, true);
  // 第二次：室內、玩家、屋子裡的人、血和火花
  if (G.cam.cur < 0.52 && !(G.fpv && G.fpv.active())) p.h.g.visible = false; // 鏡頭貼到背上：先不畫自己
  const fr = IN, f = floorOf(cam.position.y - 1.2); fr.fg.forEach((g, i) => { g.visible = Math.abs(i - f) <= 1 || Math.abs(i - fr.pf) <= 1; });
  if (sun) sun.intensity = 0; light(lg, keep, hemi, sun, p); camUni(cam); const men = ppl.filter((n, i) => vis[i + 2] && (fr.pf === n.lf || Math.abs(fr.pf - n.lf) <= 1)), hs2 = men.length ? hs.filter(o => !ppl.some(n => n.h.g === o)) : hs;
  s.background = null; s.children = men.length ? hs2.concat(lg) : hs2.concat(lg, fxL); if (sun && sun.target) s.children.push(sun.target); cam.near = 0.06; cam.updateProjectionMatrix(); R.autoClear = false; R.shadowMap.needsUpdate = false; if (out) R.clearDepth(); torchMap(r0, R, men); marker();
  try { r0.call(R, s, cam); for (let i = 0; i < men.length; i++) { npcLight(lg, hemi, men[i]); s.children = [men[i].h.g].concat(lg, i === men.length - 1 ? fxL : []); r0.call(R, s, cam); } } finally { s.children = all; s.background = bg; R.info.autoReset = ar; R.autoClear = ac; R.shadowMap.needsUpdate = out ? false : sn; lg.forEach((l, i) => { l.intensity = keep[i]; }); if (hs0) { hs0[0].color.copy(hs0[1]); hs0[0].groundColor.copy(hs0[2]); hs0 = null; } if (pl0) { const pl = pl0; pl.l.position.copy(pl.p); pl.l.color.copy(pl.c); pl0 = null; } cam.near = n0; cam.updateProjectionMatrix(); hs.forEach((o, i) => { o.visible = vis[i]; }); }
}
let pl0 = null;
/* 人物身上的光：用原本的環境光和跟著玩家的那盞燈，照房間的亮度調 */
let hs0 = null;
function light(lg, keep, hemi, sun, p) {
  const r = IN.pr, day = G.dayF || 0, b = r ? clamp(IN.br, 0, 1.1) : 0.5, on = r ? Math.max(0, r.lv) : 0; if (hemi) { hs0 = [hemi, hemi.color.clone(), hemi.groundColor.clone()]; const q = r && on > 0.1 ? r.lamp.c : null, m = Math.min(1, on); hemi.color.setRGB(1 + (q ? (q[0] - 1) * 0.5 * m : 0), 1 + (q ? (q[1] - 1) * 0.5 * m : 0), 1 + (q ? (q[2] - 1) * 0.5 * m : 0)).multiplyScalar(0.92); hemi.groundColor.setRGB(0.62, 0.59, 0.55); hemi.intensity = 0.08 + 0.66 * b + torch * 0.24 + (1 - Math.min(1, on)) * (1 - torch) * (1 - day) * 0.12; } /* 只靠隔壁房間的燈：背影不要全黑 */ const pl = lg.find(l => l.isPointLight && l.distance === 34); if (!pl) return;
  pl0 = { l: pl, p: pl.position.clone(), c: pl.color.clone() }; if (on > 0.1) { const a = r.lamp, w = LT.toW(IN, a.u, a.v); pl.position.set(w[0], IN.base + a.y - 0.25, w[1]); pl.color.setRGB(a.c[0], a.c[1], a.c[2]); pl.intensity = 0.95 * on; }
  else if (torch > 0.3) { const y = G.cam.yaw; pl.position.set(p.x - Math.sin(y) * 1.5 + Math.cos(y) * 0.9, p.y + 2.2, p.z - Math.cos(y) * 1.5 - Math.sin(y) * 0.9); pl.color.setRGB(1, 0.96, 0.88); pl.intensity = 0.62 * torch; } /* 手電筒的反光：從鏡頭這一側淡淡照回來，看得出衣服和背包 */
  else if (r && r.win && day > 0.1) { const w = LT.toW(IN, r.win.u + r.win.n[0] * 0.4, r.win.v - r.win.n[2] * 0.4); pl.position.set(w[0], IN.base + r.win.y + 0.2, w[1]); pl.color.setRGB(0.95, 0.98, 1); pl.intensity = 0.9 * r.win.k * day; } else pl.intensity = 0;
}
/* 屋子裡其他人身上的光：看他站的那間房亮不亮、手電筒有沒有照到他（不會房間全黑、人卻自己發亮） */
function npcLight(lg, hemi, n) {
  const r = roomAt(n.lu || 0, n.lv || 0, n.lf || 0), b = r ? clamp(bright(r), 0, 1.1) : 0.4, on = r ? Math.max(0, r.lv) : 0, day = G.dayF || 0, F = UN.uF.value; const lie = n.st === 'sleep' || n.st === 'wake'; let k = 0; if (F.w > 0) { _cp.set(n.x, n.y + (n.st === 'sleep' || n.st === 'wake' ? 0.8 : 1.1), n.z).applyMatrix4(UN.uInv.value); const dx = _cp.x - F.x, dy = _cp.y - F.y, dz = _cp.z - F.z, d = Math.hypot(dx, dy, dz) || 1, c = (dx * UN.uFD.value.x + dy * UN.uFD.value.y + dz * UN.uFD.value.z) / d, s = clamp((c - 0.74) / 0.245, 0, 1); k = F.w * s * s * (3 - 2 * s) / (1.05 + 0.125 * d * d); if (k > 0.02) { const p = P(); if (!LT.see(p.x, p.y + 1.3, p.z, n.x, n.y + 1.0, n.z)) k = 0; } }
  if (hemi) { const q = on > 0.1 ? r.lamp.c : null, m = Math.min(1, on); hemi.color.setRGB(1 + (q ? (q[0] - 1) * 0.5 * m : 0), 1 + (q ? (q[1] - 1) * 0.5 * m : 0), 1 + (q ? (q[2] - 1) * 0.5 * m : 0)).multiplyScalar(0.92); hemi.groundColor.setRGB(0.62, 0.59, 0.55); hemi.intensity = (0.022 + 0.7 * b + 0.3 * k) * (lie ? 0.86 : 1); }
  const pl = lg.find(l => l.isPointLight && l.distance === 34); if (!pl) return; if (k > 0.05 && on < 0.5) { _v.set(F.x, F.y, F.z).applyMatrix4(grp.matrixWorld); pl.position.copy(_v); pl.color.setRGB(1, 0.97, 0.9); pl.intensity = (lie ? 0.8 : 1.15) * k; } else if (on > 0.1) { const a = r.lamp, w = LT.toW(IN, a.u, a.v); pl.position.set(w[0], IN.base + a.y - 0.25, w[1]); pl.color.setRGB(a.c[0], a.c[1], a.c[2]); pl.intensity = 0.95 * on; } else if (r && r.win && day > 0.1) { const w = LT.toW(IN, r.win.u + r.win.n[0] * 0.4, r.win.v - r.win.n[2] * 0.4); pl.position.set(w[0], IN.base + r.win.y + 0.2, w[1]); pl.color.setRGB(0.95, 0.98, 1); pl.intensity = 0.9 * r.win.k * day; } else pl.intensity = 0;
}
function camUni(cam) {
  const p = P(), inv = UN.uInv.value; _cp.copy(cam.position).applyMatrix4(inv); UN.uEye.value.copy(_cp); UN.uNr.value = G.fpv && G.fpv.active() || G.freezeCam ? 0 : 1; { let i = 0; const CH = UN.uCh.value, ad = (x, y, z, k) => { if (i < 5) { _cp.set(x, y, z).applyMatrix4(inv); CH[i++].set(_cp.x, _cp.y, _cp.z, k); } }; ad(p.x, p.y, p.z, 1); for (const n of G.npcs) if (n.lootN && !n.removed && n.st !== 'sleep') ad(n.x, n.y, n.z, 1); while (i < 5) CH[i++].w = 0; } /* 腳下的影子 */
  if (torch > 0.02) { const fp = G.fpv && G.fpv.active(), y = G.cam.yaw, pt = fp ? G.cam.pitch : clamp(G.cam.pitch * 0.6 - 0.05, -0.6, 0.6), cp = Math.cos(pt); _cd.set(Math.sin(y) * cp, -Math.sin(pt), Math.cos(y) * cp); _v.set(p.x - Math.cos(y) * 0.2 + Math.sin(y) * 0.22, p.y + (fp ? 1.45 : 1.25) - (p.eyeDrop || 0) * 0.7, p.z + Math.sin(y) * 0.2 + Math.cos(y) * 0.22).applyMatrix4(inv); UN.uF.value.set(_v.x, _v.y, _v.z, torch * 1.5); _cd.transformDirection(inv); UN.uFD.value.copy(_cd); } else UN.uF.value.w = 0;
}

/* ================= 搜刮：每個地方有什麼 =================
   先決定這間房子總共有多少東西，再分到各個抽屜、櫃子裡，所以一間房子拿到的錢不會差太多，也不會一間就發財。
   同一間房子、同一輪（被搜過幾天後屋主會再補東西）結果固定，讀檔重來也一樣。 */
const VAL = LT.VAL = [['金戒指', 620], ['銀手鍊', 260], ['金項鍊', 950], ['機械錶', 720], ['舊手機', 240], ['平板電腦', 480], ['筆記型電腦', 820], ['相機', 520], ['掌上型遊戲機', 420], ['郵票冊', 180], ['玉鐲', 680], ['名牌皮夾', 360], ['紀念金幣', 560], ['限量公仔', 160], ['黑膠唱片', 130], ['銀湯匙組', 190], ['電動起子組', 280], ['一捆銅線', 210], ['萬用電表', 150], ['示波器', 640], ['投影機', 460], ['舊字畫', 540], ['聽診器', 170], ['老茶壺', 390]]; // 名稱、能賣多少
const VT = { home: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 23], office: [3, 4, 5, 6, 7, 11, 20], factory: [16, 17, 18, 19, 3], shed: [16, 17, 14], site: [16, 17, 18], school: [4, 5, 6, 20, 18], clinic: [4, 5, 22, 3, 11], temple: [10, 12, 21, 23], shop: [4, 7, 8, 13, 14] };
const FOOD = [['泡麵', { food: 26, hp: 6 }], ['罐頭鮪魚', { food: 22, hp: 8 }], ['餅乾', { food: 16, hp: 4 }], ['茶葉蛋', { food: 12, hp: 5 }], ['隔夜便當', { food: 34, hp: 12 }], ['麵包', { food: 20, hp: 6 }], ['蘋果', { food: 12, hp: 8 }], ['鳳梨酥', { food: 14, hp: 5 }]], DRINK = [['冰紅茶', { food: 5, energy: 10, hp: 4 }], ['罐裝咖啡', { energy: 18, hp: 2 }], ['運動飲料', { energy: 14, food: 4, hp: 6 }], ['鮮奶', { food: 12, energy: 5, hp: 6 }], ['礦泉水', { energy: 6, hp: 3 }]];
const AID = [['OK 繃和藥膏', 25], ['止痛藥', 15], ['急救包', 60]];
const JUNK = { any: ['一把橡皮筋', '過期的發票', '沒電的電池', '一串不知道開哪裡的鑰匙', '斷水的原子筆', '一疊塑膠袋', '迴紋針', '舊電話簿', '褪色的收據', '一顆鈕扣'], home: ['單隻襪子', '小孩的蠟筆', '過期的眼藥水', '舊相簿', '一包樟腦丸', '沒用完的春聯', '老花眼鏡', '牙籤罐'], office: ['一盒釘書針', '去年的行事曆', '員工旅遊照片', '一疊影印紙'], factory: ['生鏽的螺絲', '一雙破手套', '油膩的抹布', '斷掉的鑽頭'], school: ['考卷（38 分）', '沒寫的聯絡簿', '一截粉筆', '沒收的漫畫'], clinic: ['一包棉花棒', '口罩', '空藥袋', '衛教傳單'], temple: ['一包香', '籤詩（中平）', '紅蠟燭', '平安符'], shop: ['標價貼紙', '空紙箱', '舊招牌的字'], site: ['空的飲料罐', '捲尺的殼', '半包水泥'] };
/* 哪種容器比較會有哪種東西（數字越大越可能） */
const AFF = { money: { drawer: 3, night: 4, desk: 3, dresser: 3, altar: 2, sofa: 3, bag: 4, book: 1.5, register: 8, cashb: 6, donate: 8, wardrobe: 2, bed: 2, shoe: 0.6, scooter: 2, locker: 2, filing: 0.6, cabinet: 1, box: 0.5, tool: 0.5, crate: 0.3, goods: 0.6, cover: 1, washer: 1.2, fridge: 0.2, rack: 0.3, med: 0.2, water: 0 },
  val: { dresser: 6, night: 4, wardrobe: 3, desk: 4, drawer: 2, book: 1.5, altar: 1, box: 1.5, locker: 2, bag: 2, filing: 1, cabinet: 1.2, tool: 2, crate: 2, rack: 2, cover: 3, goods: 1, bed: 1, scooter: 0.5, med: 0.4 },
  food: { fridge: 10, cabinet: 5, rack: 3, goods: 5, altar: 2, bag: 1.5, desk: 0.8, drawer: 0.5, water: 3, locker: 0.8, crate: 1, box: 0.6 }, aid: { med: 10, night: 2, drawer: 1, cabinet: 1, desk: 0.8, locker: 1, rack: 0.5, bag: 0.6, tool: 0.6 }, ammo: { drawer: 1, desk: 2, wardrobe: 2, box: 2, locker: 2, night: 1, tool: 1, crate: 2 }, arm: { wardrobe: 3, locker: 3, box: 1, scooter: 2, crate: 1 } };
const RICH = { home: [1, 5], office: [1, 4], factory: [0.8, 3], shed: [0.35, 1], site: [0.35, 1], school: [0.5, 2], clinic: [0.8, 3], temple: [0.9, 2], shop: [0.6, 2] };
function stock(q) {
  const R = LT.rng(q.key + '#' + (entry(q.key, true) ? entry(q.key, true).n : 0)), Ls = q.loots, K = q.kind, rich = RICH[K] || [0.6, 2], small = Ls.length < 10 ? 0.55 : 1; for (const L of Ls) { L.it = []; L.got = false; L.keep = false; }
  const pick = (aff, n, mk) => { for (let i = 0; i < n; i++) { let tot = 0; const c = Ls.map(L => { const w = L.t === 'safe' ? 0 : (AFF[aff][L.t] || 0.05) / (1 + L.it.length * 3); tot += w; return w; }); if (tot <= 0) return; let x = R() * tot, k = 0; while (k < c.length - 1 && (x -= c[k]) > 0) k++; Ls[k].it.push(mk(i)); } };
  const cash = R.r(160, 520) * rich[0] * (q.poor ? 0.55 : 1) * (R() < 0.08 ? 1.9 : 1) * small, nm = Math.max(2, Math.round(Ls.length * 0.2)), sh = []; let ts = 0; for (let i = 0; i < nm; i++) { const w = 0.25 + R() * R() * 2.2; sh.push(w); ts += w; }
  pick('money', nm, i => ({ k: 'money', n: Math.max(5, Math.round(cash * sh[i] / ts / 5) * 5) }));
  pick('val', R.i(0, Math.min(3, rich[1])) * (q.poor && R() < 0.6 ? 0 : 1), () => { const v = VAL[R.pk(VT[K] || VT.home)]; return { k: 'val', v: v[0] }; });
  pick('food', Math.round((K === 'home' ? R.i(3, 6) : K === 'shop' ? R.i(2, 5) : R.i(0, 2)) * small), () => ({ k: 'food', i: R.pk(R() < 0.55 ? FOOD : DRINK) }));
  pick('aid', K === 'clinic' ? R.i(3, 5) : R() < 0.75 ? R.i(1, 2) : 0, () => ({ k: 'aid', i: K === 'clinic' ? R.pk(AID) : AID[R() < 0.12 ? 2 : R.i(0, 1)] }));
  if (R() < (K === 'site' || K === 'shed' ? 0.12 : 0.3)) pick('ammo', 1, () => ({ k: 'ammo', w: R.pk(['pistol', 'pistol', 'shotgun', 'smg']), n: R.i(8, 24) }));
  if (R() < 0.1) pick('arm', 1, () => ({ k: 'armor', n: R.pk([25, 35, 50]) })); if (R() < 0.16) pick('arm', 1, () => ({ k: 'gun', w: R() < 0.82 ? R.pk(['bat', 'knife', 'bat']) : 'pistol' })); if (R() < 0.04) pick('arm', 1, () => ({ k: 'umb' }));
  for (const L of Ls) if (L.t === 'safe') { L.keep = true; L.it.push({ k: 'money', n: Math.round(R.r(700, 2600) * (q.poor ? 0.6 : 1) * (K === 'school' || K === 'temple' ? 0.6 : 1) / 50) * 50 }); if (R() < 0.6) { const v = VAL[R.pk([0, 2, 3, 10, 12])]; L.it.push({ k: 'val', v: v[0] }); } if (R() < 0.14) L.it.push({ k: 'gun', w: R.pk(['pistol', 'revolver', 'hpistol']) }); }
  const J = JUNK.any.concat(JUNK[K] || JUNK.home); for (const L of Ls) if (!L.it.length && R() < 0.34) L.it.push({ k: 'junk', v: R.pk(J) });
  const e = entry(q.key, true); q.flag = e ? e.f : 0; if (e) Ls.forEach((L, i) => { if (bit(e, i)) L.got = true; }); q.n0 = Ls.filter(L => L.got).length;
}
LT.worth = q => { let m = 0, v = 0; for (const L of q.loots) for (const i of L.it) { if (i.k === 'money') m += i.n; if (i.k === 'val') v += VAL.find(a => a[0] === i.v)[1]; } return { money: m, val: v }; };

/* ---------- 存檔：只記房子編號、哪天搜的、第幾輪、屋主狀態、搜過哪些格子；最多記 400 間，超過就把最舊的忘掉 ---------- */
let H = new Map(), bag = null; const CAP = 400, newBag = () => ({ v: {}, food: 0, aid: 0 }); bag = newBag(); LT.bag = () => bag;
const bit = (e, i) => !!(e.b[Math.floor(i / 30)] & (1 << (i % 30)));
/* 這間的紀錄；過了幾天東西會補回來：n 加一、全部清掉 */
function entry(k, look) { let e = H.get(k); if (e && G.day - e.d >= LT.REFILL) { e = { d: G.day, n: (e.n + 1) % 1000, f: 0, b: [] }; H.set(k, e); } if (!e && !look) { H.set(k, e = { d: G.day, n: 0, f: 0, b: [] }); if (H.size > CAP) { let o = null; for (const [q, v] of H) if (q !== k && (!o || v.d < o[1].d)) o = [q, v]; if (o) H.delete(o[0]); } } return e; }
LT.entry = entry; LT.mark = (q, f) => { const e = entry(q.key); e.f = q.flag = f; };
function setBit(q, i) { const e = entry(q.key), k = Math.floor(i / 30); while (e.b.length <= k) e.b.push(0); e.b[k] |= 1 << (i % 30); }
G.saveExt.loot = {
  get() { const h = []; for (const [k, e] of H) h.push(k + '|' + e.d + '.' + e.n + '.' + e.f + '.' + e.b.map(x => (x >>> 0).toString(36)).join('.')); return h.length || Object.keys(bag.v).length || bag.food || bag.aid ? { h, bag } : undefined; },
  set(o) { H = new Map(); bag = newBag(); pried.clear(); LT.told = false; if (LT.ppl) LT.ppl.reset(); if (!o) return; for (const s of o.h || []) { const i = s.lastIndexOf('|'), a = s.slice(i + 1).split('.'); if (i < 1) continue; H.set(s.slice(0, i), { d: +a[0] || 0, n: +a[1] || 0, f: +a[2] || 0, b: a.slice(3).filter(Boolean).map(x => parseInt(x, 36) | 0) }); } if (o.bag) bag = Object.assign(newBag(), o.bag); }
};

/* ---------- 動手搜：走過去按 E，要花一點時間；走開就停手 ---------- */
const NM = { sofa: '沙發縫', drawer: '抽屜', cabinet: '櫃子', altar: '神桌抽屜', shoe: '鞋櫃', fridge: '冰箱', bed: '床墊底下', night: '床頭櫃', wardrobe: '衣櫃', desk: '書桌抽屜', book: '書櫃', dresser: '梳妝台', safe: '保險箱', box: '紙箱', scooter: '機車置物箱', med: '藥櫃', washer: '洗衣機', rack: '置物架', tool: '工具箱', filing: '檔案櫃', water: '飲水機下面', bag: '書包', register: '收銀機', cashb: '零用金盒', locker: '置物櫃', crate: '木箱', goods: '貨架', cover: '蓋著布的東西', donate: '香油錢箱' };
const DUR = { safe: 1.2, wardrobe: 2.2, box: 2.0, crate: 2.4, bed: 1.8, book: 1.9, filing: 1.9, goods: 1.9, cover: 1.8, donate: 2.6, sofa: 1.6, rack: 1.8 };
let act = null; LT.act = () => act;
function startAct(a) { act = Object.assign({ t: 0, s: 0 }, a); P().speed = 0; P().vx = P().vz = 0; bar.show(a.label || '搜' + NM[a.L.t]); }
function stopAct() { if (!act) return; const a = act; act = null; bar.hide(); if (a.L && !a.done) for (const p of a.L.parts) p.want = 0; }
/* 矮的抽屜、櫃子：離櫃子 0.8 公尺才蹲得下去（近了膝蓋會穿過拉開的抽屜）；後面沒地方就站原來的位置 */
function standOff(L, p) { const c = L2(p.x, p.z), dx = L.su - L.u, dz = L.sv - L.v, l = Math.hypot(dx, dz) || 1; if (Math.hypot(c[0] - L.u, c[1] - L.v) > 0.78) return null; for (const r of [0.82, 0.76, 0.7]) { const u = L.u + dx / l * r, v = L.v + dz / l * r, k = LT.near(IN, u, v, L.f, 0.16); if (k >= 0 && IN.nav.g[k] === 2) { const w = LT.toW(IN, u, v); return [w[0], w[1]]; } } return null; }
/* 蹲著搜比較慢、比較小聲 */
LT.search = function (L) {
  const p = P(), q = IN; if (!q || act || tr || L.got) return false; const a = LT.toW(q, L.u, L.v), yaw = Math.atan2(a[0] - p.x, a[1] - p.z);
  if (L.t === 'safe' && !L.ok) { p.yaw = yaw; UI.timing({ title: '聽轉盤的聲音，對到刻度！', zone: [0.42, 0.56], speed: 1.45 + (L.miss || 0) * 0.2, onDone: ok => { if (!IN || IN !== q) return; if (ok) { L.ok = true; Sfx.tone(520, 0.05, 0.2, 'square'); Sfx.noise(0.16, 0.3, 500); UI.sub('喀——保險箱開了！', 1.6); LT.search(L); } else { L.miss = (L.miss || 0) + 1; Sfx.tone(150, 0.12, 0.2, 'square'); if (LT.ppl) LT.ppl.noise(p.x, p.z, p.y, 1.3); UI.sub(L.miss > 2 ? '又錯了，卡得很緊……轉盤越來越難對。' : '沒對準，轉盤發出好大的聲音。', 1.8); } } }); return true; }
  startAct({ kind: 'search', L, dur: (DUR[L.t] || 1.4) * (p.crouch ? 1.25 : 1), x: p.x, z: p.z, yaw, low: L.y - L.f * ST < 0.62, to: L.y - L.f * ST < 0.62 ? standOff(L, p) : null }); for (const o of L.parts) { o.want = 1; o.sp = 2.3; } LT.snd('open', L.t, p.crouch); return true;
};
function tickAct(dt) {
  const a = act, p = P(); if (!a) return; if (p.dead || p.veh || p.downT > 0 || Math.hypot(p.x - a.x, p.z - a.z) > 0.45) { if (a.kind === 'pry') UI.sub('停手了。', 1); stopAct(); return; }
  if (a.to) { const k = Math.min(1, dt * 7); p.x += (a.to[0] - p.x) * k; p.z += (a.to[1] - p.z) * k; a.x = p.x; a.z = p.z; p.lmx = p.x; p.lmz = p.z; if (a.t > 0.7) a.to = null; } p.yaw = U.angLerp(p.yaw, a.yaw, Math.min(1, dt * 9)); a.t += dt; a.s -= dt; bar.set(a.t / a.dur);
  if (a.s <= 0) { a.s = 0.32 + Math.random() * 0.2; if (a.kind === 'pry') { Sfx.noise(0.12, 0.3, 1800, 'bandpass'); Sfx.tone(240 + Math.random() * 120, 0.06, 0.1, 'sawtooth', 120); } else { LT.snd('rum', a.L.t, p.crouch); if (LT.ppl) LT.ppl.noise(p.x, p.z, p.y, p.crouch ? 0.1 : 0.26); } }
  if (a.L && a.t > 0.5) LT.messStart(IN, a.L); if (a.t < a.dur) return; a.done = true; act = null; bar.hide();
  if (a.kind === 'pry') { pried.add(keyOf(a.d)); Sfx.crash(0.35); G.crime(1, p.x, p.z, { kind: 'burglary' }); LT.go(a.d); return; }
  take(a.L);
}
const ITEM = { money: '$', food: '食物', aid: '急救用品' };
/* 拿東西：寫出名字和數量（一樣的合在一起） */
function take(L) {
  const p = P(), q = IN, rows = [], out = { push(a) { const o = rows.find(r => r[0] === a[0] && r[2] === a[2]); if (o) o[3] += a[3] || 1; else rows.push([a[0], a[1], a[2] || '', a[3] || 1]); } }; if (L.got) return []; if (LT.messStart) LT.messStart(q, L); L.got = true; LT.stats.loot++; setBit(q, L.id); let best = 0;
  for (const i of L.it) {
    if (i.k === 'money') { p.money += i.n; out.push(['現金 $', '#6dff9a', '', i.n]); best = 2; }
    else if (i.k === 'val') { bag.v[i.v] = (bag.v[i.v] || 0) + 1; out.push([i.v, '#ffd24d', '可以賣 $' + VAL.find(a => a[0] === i.v)[1]]); best = 3; }
    else if (i.k === 'food') { const o = i.i[1]; if ((o.food && p.food < 92) || (!o.food && o.energy && p.energy < 90)) { G.life.consume(Object.assign({}, o)); out.push([i.i[0], '#ffc48a', i.i[1].food > 8 ? '吃掉了' : '喝掉了']); } else { bag.food = Math.min(30, bag.food + 1); out.push([i.i[0], '#ffc48a', '收進背包']); } best = Math.max(best, 1); }
    else if (i.k === 'aid') { if (p.hp < 96) { p.hp = Math.min(100, p.hp + i.i[1]); out.push([i.i[0], '#ff9a9a', '用掉，生命 +' + i.i[1]]); } else { bag.aid = Math.min(20, bag.aid + (i.i[1] > 50 ? 2 : 1)); out.push([i.i[0], '#ff9a9a', '收進背包']); } best = Math.max(best, 1); }
    else if (i.k === 'armor') { p.armor = Math.min(100, p.armor + i.n); out.push(['防彈背心', '#7ab8ff', '護甲 +' + i.n]); best = 3; }
    else if (i.k === 'ammo') { if (G.infAmmo) { const n = 30 + i.n * 5; p.money += n; out.push(['一盒子彈', '#ffe08a', '用不到，折現 $' + n]); } else { p.ammo[i.w] = (p.ammo[i.w] | 0) + i.n; out.push([(WEAPONS[i.w] ? WEAPONS[i.w].name : '') + '子彈', '#ffe08a', '', i.n]); } best = 2; }
    else if (i.k === 'gun') { const w = WEAPONS[i.w] ? i.w : 'bat', had = p.weapons[w]; if (had) { const n = WEAPONS[w].melee ? 80 : 400; p.money += n; out.push([WEAPONS[w].name, '#ffd24d', '已經有了，折現 $' + n]); } else { p.weapons[w] = true; if (!WEAPONS[w].melee) p.ammo[w] = Math.max(p.ammo[w] | 0, 24); out.push([WEAPONS[w].name, '#ffd24d', '拿到新武器']); } best = 3; }
    else if (i.k === 'umb') { p.items.umb = true; out.push(['一把雨傘', '#9fd0ff']); best = 1; } else { out.push([i.v, '#b9b9b9']); }
  }
  const txt = rows.map(o => [o[0].endsWith('$') ? o[0] + o[3] : o[0] + (/^[一半]/.test(o[0]) && o[3] === 1 ? '' : ' ×' + o[3]) + (o[2] ? '（' + o[2] + '）' : ''), o[1]]); if (!txt.length) txt.push([NM[L.t] + '：什麼都沒有', '#9a9a9a']); txt.forEach((o, k) => toast.add(o[0], o[1], k)); if (best >= 3) Sfx.win(); else if (best === 2) Sfx.cash(); else if (best) Sfx.pickup(); else Sfx.click();
  const n = q.loots.filter(x => x.got).length; toast.count(n, q.loots.length); if (n === q.loots.length && q.n0 < n) UI.sub('這間全部搜完了。過幾天屋主會再補東西。', 3); L.out = txt; if (LT.ppl) LT.ppl.took(L); return txt;
}
LT.take = take;
/* 現在按 E 會做什麼 */
LT.interact = function () {
  const q = IN; if (!q || tr || act) return null; const p = P(), c = L2(p.x, p.z), u = c[0], v = c[1], f = floorOf(p.y), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); if (Math.abs(p.y - q.base - f * ST) > 0.5) return null; let best = null, bs = 1e9;
  if (LT.ppl) { const a = LT.ppl.interact(u, v, f); if (a) return a; }
  const see = (a, b) => { const w = LT.toW(q, a, b), dx = w[0] - p.x, dz = w[1] - p.z, d = Math.hypot(dx, dz) || 1; return { d, k: (dx * fx + dz * fz) / d }; };
  for (const L of q.loots) { if (L.f !== f || L.got) continue; const a = Math.hypot(L.su - u, L.sv - v), s = see(L.u, L.v); if (a > 0.95 || s.d > 1.7) continue; const k = a + (1 - s.k) * 0.55; if (k < bs) { bs = k; best = { label: (L.t === 'safe' ? (L.ok ? '搜' : '打開') : '搜') + NM[L.t], act: () => LT.search(L), L }; } }
  for (const s of q.sws) { if (s.f !== f) continue; const a = see(s.u, s.v); if (a.d > 1.05) continue; const k = a.d + (1 - a.k) * 0.75 + 0.12; if (k < bs) { bs = k; const r = q.rooms[s.r]; best = { label: (r.on ? '關燈' : '開燈') + '（' + r.name + '）', act: () => LT.toggle(r), sw: s }; } }
  if (f === 0) { const a = Math.hypot(u - q.du, v - 0.1); if (a < 1.15) { const s = see(q.du, -0.1), k = a * 0.7 + (1 - s.k) * 0.6 - 0.1; if (k < bs) { bs = k; best = { label: '出去', act: () => LT.goOut(), out: true }; } } }
  LT.markAt = best && best.L ? { L: best.L, t: G.t } : null; return best;
};
/* 門口：進去 */
const KN = { home: '民宅', office: '辦公室', factory: '工廠', shed: '倉庫', school: '教室', clinic: '診所', site: '工地', temple: '廟的廂房', shop: '店面' };
G.interacts.push(() => { const p = P(); if (IN || tr || act || p.veh || p.roof || p.dead || p.swim) return null; const d = D.at(p.x, p.z, p.y); if (!d) return null; const a = D.addr(d), nm = d.up && d.kind !== 'office' ? '樓上住家' : KN[d.kind] || '屋子', n = pried.has(keyOf(d)); return { label: (d.pry && !n ? '撬開鐵捲門' : '進去') + '：' + nm + '（' + a.num + '）', act: () => LT.go(d), door: d }; });

/* ================= 背包：值錢的東西拿去賣，吃的和藥之後再用 ================= */
LT.bagSum = () => { let n = 0, m = 0; for (const k in bag.v) { const v = VAL.find(a => a[0] === k); if (v && bag.v[k] > 0) { n += bag.v[k]; m += v[1] * bag.v[k]; } } return { n, m }; };
LT.sell = function (rate) { const s = LT.bagSum(); if (!s.n) return 0; const m = Math.round(s.m * (rate || 1) / 10) * 10; P().money += m; bag.v = {}; Sfx.cash(); UI.sub('賣掉 ' + s.n + ' 件東西，拿到 $' + m + '。', 3); return m; };
LT.bagMenu = function () {
  UI.menu({ title: '背包（搜刮來的東西）', note: () => { const s = LT.bagSum(), l = Object.keys(bag.v).filter(k => bag.v[k] > 0).map(k => k + (bag.v[k] > 1 ? '×' + bag.v[k] : '')); return s.n ? '值錢的：' + l.join('、') + '。拿去賣大約 $' + s.m + '（黑市全價收、便利商店和雜貨店老闆六折收）。' : '沒有值錢的東西。去民宅、辦公室的抽屜和衣櫃找找看。'; }, items: () => [
    { label: '吃點東西（剩 ' + bag.food + ' 份）', ok: () => bag.food > 0 && (P().food < 97 || P().hp < 100), why: () => bag.food > 0 ? '你現在吃不下。' : '背包裡沒有吃的。', fn: () => { bag.food--; G.life.consume({ food: 24, energy: 4, hp: 8 }); } },
    { label: '擦藥（剩 ' + bag.aid + ' 份）', ok: () => bag.aid > 0 && P().hp < 100, why: () => bag.aid > 0 ? '你沒有受傷。' : '背包裡沒有藥。', fn: () => { bag.aid--; P().hp = Math.min(100, P().hp + 30); Sfx.pickup(); } }] });
};
LT.bagItem = () => ({ label: '背包：' + (() => { const s = LT.bagSum(); return s.n + bag.food + bag.aid ? '值錢的 ' + s.n + ' 件、食物 ' + bag.food + '、藥 ' + bag.aid : '空的'; })(), fn: () => setTimeout(() => LT.bagMenu(), 0), close: true });
{ const m0 = UI.menu; UI.menu = function (o) { // 黑市、便利商店、雜貨店的選單多一項「賣東西」
  const r = LT.shopK; if (r && o && Array.isArray(o.items) && LT.bagSum().n) { const s = LT.bagSum(), k = r === 'black' ? 1 : 0.6; o.items.push({ label: '賣掉搜刮來的 ' + s.n + ' 件東西（$' + Math.round(s.m * k / 10) * 10 + '）', ok: () => LT.bagSum().n > 0, why: '已經賣掉了。', fn: () => LT.sell(k) }); } return m0.apply(this, arguments); };
  const rm0 = G.roomMenu; const f = function (room) { LT.shopK = room && ({ black: 'black', cvs: 'cvs', grocery: 'cvs' })[room.type] || null; try { return rm0.apply(this, arguments); } finally { LT.shopK = null; } }; Object.assign(f, rm0); G.roomMenu = f; }

/* ================= 畫面上的小東西：進度條、拿到什麼 ================= */
const bar = (() => { let el, fi, tx; const mk = () => { if (el || typeof document === 'undefined') return; const st = document.createElement('style'); st.textContent = 'body.inloot #hud{background:rgba(10,13,18,.46);box-shadow:0 0 0 8px rgba(10,13,18,.46);border-radius:6px}body.inloot #area{background:rgba(10,13,18,.4);box-shadow:0 0 0 5px rgba(10,13,18,.4);border-radius:5px}#lootbar{position:fixed;left:50%;top:58%;transform:translate(-50%,0);width:190px;padding:7px 12px 9px;border-radius:12px;background:rgba(12,14,18,.72);border:1px solid rgba(255,255,255,.22);color:#fff;font-size:14px;text-align:center;z-index:24;display:none;pointer-events:none}#lootbar i{display:block;height:7px;border-radius:4px;background:rgba(255,255,255,.16);margin-top:6px;overflow:hidden}#lootbar b{display:block;height:100%;width:0;border-radius:4px;background:linear-gradient(90deg,#f2b84b,#ffe08a)}#loottoast{position:fixed;left:50%;top:56%;transform:translateX(-50%);z-index:24;pointer-events:none;text-align:center;width:min(420px,78vw)}#loottoast div{display:table;margin:4px auto;padding:4px 13px;border-radius:13px;background:rgba(12,14,18,.74);font-size:16px;font-weight:700;text-shadow:0 1px 2px #000;animation:lootin .22s ease-out;transition:opacity .4s}#loottoast small{display:table;margin:5px auto;padding:2px 11px;border-radius:11px;background:rgba(12,14,18,.6);font-size:12.5px;color:#dfe6ee}@keyframes lootin{from{transform:translateY(12px);opacity:0}}@media (max-height:520px){#loottoast{top:55%;width:min(300px,38vw)}#loottoast div{font-size:14px;padding:3px 11px}#lootbar{top:60%}}'; document.head.appendChild(st); el = document.createElement('div'); el.id = 'lootbar'; el.className = 'ui'; tx = document.createElement('span'); el.appendChild(tx); const i = document.createElement('i'); fi = document.createElement('b'); i.appendChild(fi); el.appendChild(i); document.body.appendChild(el); };
  return { mk, show(t) { mk(); if (!el) return; tx.textContent = t + '……'; fi.style.width = '0'; el.style.display = 'block'; }, set(k) { if (fi) fi.style.width = (clamp(k, 0, 1) * 100).toFixed(1) + '%'; }, hide() { if (el) el.style.display = 'none'; } }; })();
const toast = (() => { let box, sm; const L = []; const mk = () => { if (box || typeof document === 'undefined') return; bar.mk(); box = document.createElement('div'); box.id = 'loottoast'; box.className = 'ui'; sm = document.createElement('small'); sm.style.display = 'none'; box.appendChild(sm); document.body.appendChild(box); };
  return { add(t, c, k) { mk(); if (!box) return; const e = document.createElement('div'); e.textContent = t; e.style.color = c; box.insertBefore(e, sm); L.push({ e, t: G.t + 2.2 + (k || 0) * 0.35 }); while (L.length > 4) L.shift().e.remove(); }, count(a, b) { mk(); if (!sm) return; sm.textContent = '搜過 ' + a + '／' + b; sm.style.display = 'table'; this.ct = G.t + 2.4; }, tick() { for (let i = L.length - 1; i >= 0; i--) if (G.t > L[i].t) { L[i].e.remove(); L.splice(i, 1); } if (sm && this.ct && G.t > this.ct) { sm.style.display = 'none'; this.ct = 0; } }, clear() { for (const q of L) q.e.remove(); L.length = 0; if (sm) sm.style.display = 'none'; } }; })();
LT.toast = toast;

/* ================= 每一格 ================= */
/* 走路：main.js 的 updateFoot 在屋子裡改叫這個 */
LT.foot = function (ox, oz) { const p = P(); W.collide(p, 0.27); if (act && act.kind === 'search') { p.x = act.x + clamp(p.x - act.x, -0.5, 0.5); } p.room = IN.rm; void ox; void oz; };
/* 搜東西時的鏡頭：轉到側後方、拉近、對著抽屜，看得到手在翻什麼；搜完轉回來。玩家自己轉鏡頭或走開就不搶 */
let cs = null; LT.camOn = () => !!cs;
LT.cam = function (dt, cam, T) { // T：看的點和距離；第一人稱沒有 T，只把視線帶到抽屜
  const p = P(), a = act && act.kind === 'search' ? act : null; if (a && (!cs || cs.a !== a)) { const w = LT.toW(IN, a.L.u, a.L.v), n = cs || { k: 0, y0: cam.yaw, p0: cam.pitch, live: cam.idle > 0.25 }; cs = n; n.a = a; n.hold = 0.65; n.t = [w[0], IN.base + a.L.y, w[1]]; const e = p.y + 1.5; let bs = -1e9; n.yaw = cam.yaw; for (const s of [1, -1]) for (const g of [0.62, 0.95, 1.3]) { const y = a.yaw + s * g, cp = Math.cos(0.46), h = Math.min(2, W.rayHit(p.x, e, p.z, -Math.sin(y) * cp, Math.sin(0.46), -Math.cos(y) * cp, 2.1, true)), k = h * 1.2 - g * 0.5 - Math.abs(U.angDiff ? U.angDiff(cam.yaw, y) : Math.atan2(Math.sin(y - cam.yaw), Math.cos(y - cam.yaw))) * 0.12; if (k > bs) { bs = k; n.yaw = y; } } n.pitch = 0.46; if (!T) { n.yaw = a.yaw; n.pitch = clamp(Math.atan2(p.y + 1.5 - (p.eyeDrop || 0) - n.t[1], Math.max(0.35, Math.hypot(w[0] - p.x, w[1] - p.z))), -0.3, 1.05); } }
  if (T) { const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw), s0 = (T.x - p.x) * rx + (T.z - p.z) * rz, as = G.camera.aspect, pt = as < 0.8, cd = Math.max(0.8, cam.cur || 2), hw = pt ? 0.6 * as * cd * 0.5 : 9, w = (pt ? Math.min(Math.max(s0, 0.46), hw) - s0 : Math.max(0, 0.46 - s0)) * (1 - (cs ? cs.k : 0)), k = w > 0.01 ? Math.max(0, Math.min(w, W.rayHit(T.x, T.y, T.z, rx, 0, rz, w + 0.28, true) - 0.28)) : pt ? w : 0; LT.sho = (LT.sho || 0) + (k - (LT.sho || 0)) * Math.min(1, dt * 7); const m = Math.min(LT.sho, k + 0.04); T.x += rx * m; T.z += rz * m;
    if (pt) { const q = 1 - (cs ? cs.k : 0), u = clamp((2.3 - cd) / 1.3, 0, 1) * 0.34 * q; LT.up = (LT.up || 0) + (u - (LT.up || 0)) * Math.min(1, dt * 5); T.y += LT.up; T.d *= 1 + 0.3 * q; } } /* 手機直拿畫面很窄：人留在左半邊看得到整個背影，鏡頭退遠一點；背後是牆退不了就抬高，從頭頂上看進屋裡 */
  if (!cs) return; if (cam.idle === 0 || (!a && p.speed > 0.3)) cs.live = false; if (!a && cs.hold > 0) cs.hold -= dt; const on = a || (cs.hold > 0 && cs.live); cs.k = clamp(cs.k + (on ? dt * 3.2 : -dt * 2.6), 0, 1);
  if (cs.live) { const e = Math.min(1, dt * 5.5); cam.yaw = U.angLerp(cam.yaw, on ? cs.yaw : cs.y0, e); cam.pitch += ((on ? cs.pitch : cs.p0) - cam.pitch) * e; } if (T && cs.live) { const e = cs.k * cs.k * (3 - 2 * cs.k), m = 0.42 * e; T.x += (cs.t[0] - T.x) * m; T.y += (Math.min(cs.t[1] + 0.25, T.y) - T.y) * m; T.z += (cs.t[2] - T.z) * m; T.d += (Math.min(T.d, 1.9) - T.d) * e; } if (!on && cs.k <= 0) cs = null;
};
/* 翻找的動作：0 沒有、1 站著、2 蹲低的櫃子 */
LT.rum = () => act ? (act.low ? 2 : 1) : 0;
let warmT = 0, warmW = 0, warmF = 0.02, warmN = 0; // 剛進遊戲那半分鐘要載人物、街景，已經很忙：等遊戲順了才開始畫屋裡的貼圖，而且隔一格畫一點點
G.onTick.push(dt => {
  trans(dt); D.update(dt); tickAct(dt); toast.tick(); const p = P();
  if (!IN) { if (warmT <= 0 && G.started && !G.simming) { warmW += dt; warmF += (dt - warmF) * 0.08; if (warmW > 22 && (warmF < 0.036 || warmW > 60) && dt < warmF * 1.4 && (warmN ^= 1) && D.act.length && !TX.warm(MOB() ? 1 : 1.4)) warmT = 1; } return; } /* 畫完就不再問 */
  if (p.veh || p.roof) { LT.leave({ stay: true }); return; } // 不管被什麼系統搬走：馬上收掉室內，不會卡住
  const c = L2(p.x, p.z); if (!inUV(c[0], c[1], 2.5)) { LT.leave({ stay: true }); return; }
  if (p.y < IN.base - 2) p.y = IN.base; parts(dt); if (LT.messTick) LT.messTick(IN, dt); uniforms(dt); if (LT.ppl) LT.ppl.tick(dt);
});
})();
