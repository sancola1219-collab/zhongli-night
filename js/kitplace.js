'use strict';
/* 細緻地標（二）：走近才下載模型放進場景、走遠收掉；碰撞、地面高度、門、停的車、椅子、拜拜。
   擺在哪裡、佔多大一塊地在 kitdata.js，模型怎麼畫在 kit.js。 */
(function () {
const W = G.world; if (!W || !W.ready || !window.KITP || !KITP.list.length) return;
const E = G.ent, D = G.doors, phone = () => !!(G.touch && G.touch.on);
/* 每個地標自己的事：廟、椅子、賣東西的櫃台（座標是地標自己的：s、高度、q） */
const EXTRA = { oldstreet: { temple: '永福宮' }, ltpond: { temple: '南天宮' }, jingfu: { temple: '桃園景福宮' } };
const distK = (K, x, z) => Math.hypot(Math.max(K.bb[0] - x, 0, x - K.bb[2]), Math.max(K.bb[1] - z, 0, z - K.bb[3]));
KITP.near = 560; KITP.nearPhone = 380;

/* 門（lootdoor.js 的 D.compute 會呼叫）：門畫在模型裡，這裡只算站的位置 */
if (D) D.kitDoors = function (b, mk) {
  const K = b.kit.K, out = []; if (!K.S) return out;
  K.d.doors.forEach((q, id) => {
    if (q[4] !== b.kit.k) return; const w = K.world(q[0], q[2]), yaw = q[3] + K.ry, nx = Math.sin(yaw), nz = Math.cos(yaw), e = q[5] || {}, p = b.p, n = p.length / 2; let f = null, bs = 1e9;
    for (let k = 0; k < n; k++) { const g = D.edgeF(p, k), c = g.nx * nx + g.nz * nz; if (c < 0.8 || g.L < 1.2) continue; const u = g.U(w[0], w[1]), s = Math.abs(u[1]) + Math.max(0, -u[0], u[0] - g.L) * 2; if (s < bs) { bs = s; f = g; } }
    if (!f || bs > 2.5) { const tx = nz, tz = -nx; f = D.frame(w[0] + tx * 2.4, w[1] + tz * 2.4, w[0] - tx * 2.4, w[1] - tz * 2.4); }
    const u = f.U(w[0], w[1]); let st = null;
    for (const [o, v] of [[0.95, 0], [0.75, 0], [1.2, 0], [0.6, 0], [0.95, 0.35], [0.95, -0.35], [1.4, 0], [1.3, 0.5], [1.3, -0.5], [1.7, 0], [1.9, 0.5], [1.9, -0.5], [0.8, 0.9], [0.8, -0.9], [0.95, 1.4], [0.95, -1.4], [2.4, 0], [2.4, 0.9], [2.4, -0.9]]) { const x = w[0] + nx * o + nz * v, z = w[1] + nz * o - nx * v; if (D.standOK(x, z, o < 0.7 ? 0.36 : undefined)) { st = [x, z, o]; break; } }
    if (!st) { (K.badDoors = K.badDoors || []).push([q[0], q[2]]); return; }
    const d = mk(b, id, f, u[0], -u[1], e.st || 'wood', { kind: e.kind || 'home', kit: true, out: st[2] }); if (e.nm) d.nm = e.nm; d.x = w[0]; d.z = w[1]; d.sx = st[0]; d.sz = st[1]; out.push(d);
  });
  return out;
};

/* 洗衣池的水：一層會反光、有波紋的水面（底下的池底是模型） */
function poolWater(K) {
  const o = K.o.pool; if (!o || !W.mat || !W.mat.waterF) return; const at = (L, s) => { for (let i = 0; i + 1 < L.length; i++) if (s <= L[i + 1][0]) return U.lerp(L[i][1], L[i + 1][1], (s - L[i][0]) / (L[i + 1][0] - L[i][0])); return L[L.length - 1][1]; };
  const s0 = o.b[0][0], s1 = o.b[o.b.length - 1][0], n = 52, p = [], uv = [], c = [], ix = []; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; for (const L of [o.b, o.f]) { const q = at(L, s); p.push(s, o.y, q); uv.push(s / 1.6, q / 1.6); c.push(0.16, 0.19, 0.15); } if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals();
  const m = W.mat.waterF.clone(); m.opacity = 0.62; m.roughness = 0.12; m.normalScale.set(0.5, 0.5); const w = K.pool = new THREE.Mesh(g, m); w.name = 'kitpool'; w.receiveShadow = true; K.S.group.add(w);
}
function place(K) { // 模型下載好了：放進世界
  const S = K.S, own = K.own = { kit: K.name }, flat = p => { const o = []; for (const q of p) o.push(...K.world(q[0], q[1])); return o; }, y0 = K.pos[1];
  for (const s of S.solids) W.addPoly(flat(s[0]), s[1] + y0, own);
  for (const t of S.thins) { const c = K.world(t[0], t[1]); W.addCollider(c[0] - t[2], c[1] - t[2], c[0] + t[2], c[1] + t[2], t[3] + y0, true, own); }
  G.scene.add(S.group); if (!hooked) { hooked = true; const h0 = G.scene.onBeforeRender; G.scene.onBeforeRender = function (r, s, cam) { if (h0) h0.apply(this, arguments); KITP.frame(r, s, cam); }; } if (D) { D.clearReach(); D.forget(b => b.kit && b.kit.K === K); }
  for (const k of ['car', 'truck', 'scooter', 'taxi']) for (const q of K.d[k] || []) { const w = K.world(q[0], q[1]); E.parkSpots.push({ x: w[0], z: w[1], yaw: q[2] + K.ry, car: k !== 'scooter', big: k === 'truck' || k === 'taxi' ? k : false, T: own, v: null, ok: true, near: true }); }
  for (const s of S.seats || []) { const w = K.world(s.x, s.z), yaw = (s.yaw || 0) + K.ry; W.seats.push({ x: w[0], z: w[1], yaw, tx: w[0] + Math.sin(yaw) * 0.6, tz: w[1] + Math.cos(yaw) * 0.6, tyRel: 0.75, tile: own }); }
  const al = S.marks && S.marks.altar && S.marks.altar[0], X = EXTRA[K.name];
  if (al && X && X.temple) { // 廟：站在香爐前面拜（流程在 life.js）
    const yaw = al.yaw + K.ry, w = K.world(al.p[0], al.p[2]), sx = Math.sin(yaw), cz = Math.cos(yaw), c = (u, v) => [w[0] + cz * u + sx * v, w[1] - sx * u + cz * v], st = (() => { for (let v = 1.25; v < 3; v += 0.15) { const q = c(0, v); if (!W.hitsSolid(q[0], q[1], 0.36)) return q; } return c(0, 1.6); })(), ks = c(2.6, 1.6), dr = c(0, 5.2), a = [c(-4.6, -0.6), c(4.6, -0.6), c(4.6, 5), c(-4.6, 5)];
    W.rooms.push(K.room = { type: 'temple', name: X.temple, poly: a.flat(), x: st[0], z: st[1], kx: ks[0], kz: ks[1], kyaw: yaw, dx: dr[0], dz: dr[1], tile: own, furnish() { this.fm = []; }, pray: { x: st[0], z: st[1], yaw: yaw + Math.PI, bx: w[0], by: al.p[1] + y0, bz: w[1] } });
  }
  poolWater(K); KITP.ready++;
}
function unplace(K) {
  const S = K.S, own = K.own; K.S = null; if (!S) return; W.removePolys(own); W.removeColliders(own); if (D) { D.clearReach(); D.forget(b => b.kit && b.kit.K === K); }
  for (let i = E.parkSpots.length - 1; i >= 0; i--) { const s = E.parkSpots[i]; if (s.T !== own) continue; if (s.v && !s.v.removed && G.player.veh !== s.v && !s.v.ai && !s.v.mission && s.v.parked && U.dist(s.v.x, s.v.z, s.x, s.z) < 3) E.removeVeh(s.v); E.parkSpots.splice(i, 1); }
  W.seats = W.seats.filter(s => s.tile !== own); for (const r of W.rooms) if (r.tile === own && r.npc && !r.npc.removed) E.removeNPC(r.npc); W.rooms = W.rooms.filter(r => r.tile !== own); S.dispose(); KITP.ready--;
}
/* 標題畫面的鏡頭：在街上兩公尺半高，從街頭慢慢走到廟前再走回來 */
W.titleCam = (cam, t) => { const K = KITP.list.find(k => k.name === 'oldstreet'); if (!K || !K.S || G.started || !W.startAt || U.dist(G.player.x, G.player.z, W.startAt[0], W.startAt[1]) > 5) return false; const s = 40 - 33 * Math.cos(t * 0.035), a = K.world(s, -2.5), b = K.world(s + 16, -3), y = K.pos[1]; cam.position.set(a[0], y + 2.5, a[1]); cam.lookAt(b[0], y + 3.1, b[1]); return true; };
KITP.ready = 0; KITP.err = null; let near = [], hooked = false; const V3 = new THREE.Vector3();
/* 地面高度：地標裡看模型的（台階、廟埕、戲台）；在屋子裡照舊 */
{ const g0 = W.groundY; W.groundY = function (x, z, y) { if (near.length && !(G.loot && G.loot.inside && G.loot.inside())) for (const K of near) { const B = K.bb; if (x < B[0] || x > B[2] || z < B[1] || z > B[3]) continue; const h = K.S.floorAt(x, z); if (h !== null) return h; } return g0.call(this, x, z, y); }; }
function load(K) {
  if (K.busy || K.S || (K.failT && G.t < K.failT)) return K.busy; const small = phone();
  return K.busy = KIT.open(K.name, { pos: K.pos, ry: K.ry, small, atlas: K.o.atlas, hurry: () => !G.started ? 100 : distK(K, G.player.x, G.player.z) < 60 ? 45 : 0 }).then(S => { K.busy = null; K.S = S; place(K); near = KITP.list.filter(k => k.S); }).catch(e => { K.busy = null; K.failT = G.t + 15; KITP.err = String(e && e.message || e); console.error('地標 ' + K.name + ' 載入失敗：' + KITP.err); });
}
/* 是不是在地標的街上（地標自己座標的範圍 street；more 多算幾公尺） */
KITP.onStreet = (x, z, more) => { more = more || 0; for (const K of near) { const b = K.o.street; if (!b || !K.S) continue; const q = K.S.local(x, z); if (q[0] > b[0] - more && q[1] > b[1] - more && q[0] < b[2] + more && q[1] < b[3] + more) return true; } return false; };
KITP.load = load; // 測試用：馬上載入
G.onTick.push(KITP.tick = () => {
  const p = G.player, R = phone() ? KITP.nearPhone : KITP.near; if (!G.scene || !p) return; KITP.loading = KITP.list.some(k => k.busy && distK(k, p.x, p.z) < 60);
  for (const K of KITP.list) { const d = distK(K, p.x, p.z); if (d < R) { if (!K.S) load(K); } else if (K.S && d > R + 160 && !KITP.keep) { // keep：測試用，走遠也不收掉
      unplace(K); near = KITP.list.filter(k => k.S); } }
});
/* 走在街上時，別的街區大多被房子擋住：清單（assets/<名字>/hide.js，用 tools/oldstreet/hide.js 量出來的）裡的塊不畫。用圖層關，不動 visible（別的地方在用） */
let hidS = null, hidN = 0; KITP.hide = true; W.onTile.push(() => { hidN = -1; });
const hideTiles = K => { const L = K && K.o.hide && KITP.hide ? K.o.hide : null; if (L === hidS && W.tiles.size === hidN) return; if (hidS || L) for (const t of W.tiles.values()) for (const m of t.meshes) m.layers.mask = L && L.has(m.userData.tk) ? 0 : 1; hidS = L; hidN = W.tiles.size; };
/* 每次畫圖前：看得到哪些段、遠近用哪一種材質、晚上的燈、下雨 */
KITP.frame = function (r, s, cam) {
  if (!near.length || !cam) { hideTiles(null); return; } const c = V3.setFromMatrixPosition(cam.matrixWorld), z = Math.tan(25 * Math.PI / 180) / Math.max(0.05, Math.tan((cam.fov || 50) * Math.PI / 360));
  KIT.uNight.value = 1 - (G.dayF === undefined ? 1 : G.dayF); KIT.uT.value = G.t; if (W.uWet) KIT.uWet.value = W.uWet.value; if (G.scene.fog) KIT.uSky.value.copy(G.scene.fog.color);
  for (const K of near) { const d = distK(K, c.x, c.z), f = G.scene.fog && G.scene.fog.far, on = !f || d < f; K.S.group.visible = on; if (on) { K.S.zoom = Math.max(1, z); K.S.update(c.x, c.y, c.z); } }
  hideTiles(near.find(K => K.S.low && K.S.group.visible));
};
})();
