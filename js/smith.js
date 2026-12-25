'use strict';
/* 鑄刀師父（smith.js）：仁海宮旁邊的「岳家鍛刀」，師父岳鐵山。主角一出場就帶著水、炎、雷三把日輪刀；師父把炎、雷兩把重新淬火（威力多三成），再打風、岩、霞三把給你。過一關才開下一關；商店、黑市都買不到。
   - 任務沿用 missions.js 的任務引擎（goto／pickup／kill／custom 步驟），和闖關任務（quests.js）一樣在接任務的人頭上有光環（marks.js）。
   - 師父是細緻的真人模型（cast.js 的 SPEC／WEAR）：灰白頭髮、深藍色作務衣上有白色刺子繡、皮革圍裙（燒焦的痕跡、鉚釘、「岳」字烙印）、脖子上掛著手巾、背後「岳家鍛刀」的家紋。
   - 鍛刀攤：木頭地板、四根柱子、鐵皮屋頂、爐子裡燒紅的炭、風箱、鐵砧、水槽、磨刀石、牆上掛著刀、招牌和門簾；走近會看到師父敲鐵的火花。
   - 幫派「鏽刀會」是虛構的。 */
(function () {
const MS = G.missions, E = G.ent, W = G.world, BL = G.blades, CA = G.cast; if (!MS || !BL) return;
const FX = G.fx, P = () => G.player, TAU = Math.PI * 2, V3 = THREE.Vector3;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), nm = id => { const a = W.anchors[id]; return a ? (a.label || a.name) : id; };
const SM = G.smith = { id: 'smith', name: '鑄刀師 岳鐵山', icon: '刀', idle: '六把刀都交給你了。好好用，別讓刀生鏽。', x: 0, z: 0, yaw: 0, built: false, stats: { sparks: 0 } };

/* ---------- 師父的樣子（cast.js） ---------- */
if (CA && CA.SPEC && CA.WEAR) {
  CA.SPEC.smith = Object.assign({}, CA.SPEC.chen, { g: 'm', body: 'Male_Adult_01', face: 'Male_Adult_09', cut: 'Male_Adult_09', hair: 0x9c9a94, skin: 0xa87650, shirt: 0x1d2946, pants: 0x26272c, shoe: 0x2a1e14, glass: null, hat: null, hatC: null });
  CA.WEAR.smith = { pat: 'sashiko', patS: 4.2, smithApron: true, towel: true, crest: true };
  const GK = G.gangs; if (GK) GK.PAT = Object.assign(GK.PAT || {}, {
    sashiko(x, N) { // 刺子繡：白色的短針腳排成格子，交叉的地方是小十字
      x.strokeStyle = 'rgba(236,232,218,.62)'; x.lineWidth = 2; x.setLineDash([7, 5]); const s = N / 8;
      for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(0, i * s + s / 2); x.lineTo(N, i * s + s / 2); x.stroke(); x.beginPath(); x.moveTo(i * s + s / 2, 0); x.lineTo(i * s + s / 2, N); x.stroke(); }
      x.setLineDash([]); x.lineWidth = 1.6; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const cx = i * s, cy = j * s; x.beginPath(); x.moveTo(cx - 3, cy - 3); x.lineTo(cx + 3, cy + 3); x.moveTo(cx + 3, cy - 3); x.lineTo(cx - 3, cy + 3); x.stroke(); }
    },
  });
  const K = CA.kit, MK = CA.MAKE;
  if (K && MK) {
    const { sheet, pol, patch, canvasTex, cloth, rad, over, FONT } = K;
    MK.smithApron = function (B) { // 皮革圍裙：胸前一片到膝蓋、兩條肩帶、腰帶；燒焦的小洞、鉚釘、「岳」字烙印
      const yW = 0.98, yT = 1.33, yB = 0.52, NR = 16, NC = 30, half = 1.05, R = [];
      for (let j = 0; j <= NR; j++) { const y = yW + (yB - yW) * j / NR, row = []; for (let i = 0; i <= NC; i++) { const th = (i / NC - 0.5) * 2 * half; let r = rad(B, Math.max(y, 0.62), th) + 0.016 + 0.012 * j / NR; if (j) r = Math.max(r, R[j - 1][i] - 0.002); row.push(r); } R.push(row); }
      const tu = a => 0.5 + a / 1.0, tv = y => (y - 0.45) / 0.95, PL = [0.03, 0.97];
      const skirt = { cols: NC, rows: NR, hang: y => Math.min(1, Math.max(0, (0.93 - y) / 0.16)), at: (u, v) => { const j = Math.round(v * NR), i = Math.round(u * NC), th = (u - 0.5) * 2 * half, r = R[j][i] + Math.sin(th * 5 + 0.4) * 0.006 * v; return [Math.sin(th) * r, yW + (yB - yW) * v, Math.cos(th) * r]; }, uv: (u, v) => [tu((u - 0.5) * 2 * half * 0.24), tv(yW + (yB - yW) * v)] };
      const bib = { cols: 14, rows: 12, at: (u, v) => { const y = yW + (yT - yW) * v, w = 0.36 - 0.1 * v; return pol(B, (u - 0.5) * w / rad(B, y, 0), y, 0.016); }, uv: (u, v) => [tu((u - 0.5) * (0.36 - 0.1 * v)), tv(yW + (yT - yW) * v)] };
      const band = { cols: 48, rows: 2, at: (u, v) => pol(B, (u - 0.5) * TAU, yW - 0.02 + 0.04 * v, 0.019), uv: () => PL };
      const strap = s => ({ cols: 2, rows: 26, at: (u, v) => { const x = s * 0.115, ps = 1.2 - v * 3.3, r = over(B, x, ps) + 0.012; return [x + (u - 0.5) * 0.038, 1.12 + Math.cos(ps) * r, Math.sin(ps) * r]; }, uv: () => PL });
      const tex = canvasTex(640, 640, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#6e4528'); g.addColorStop(0.5, '#5c3820'); g.addColorStop(1, '#4a2c18'); x.fillStyle = g; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 2600; i++) { const a = (i * 97) % w, b = (i * 61 + (i >> 3) * 13) % h; x.fillStyle = i % 2 ? 'rgba(255,220,180,.05)' : 'rgba(20,10,4,.08)'; x.fillRect(a, b, 2 + (i % 3), 1); } // 皮革的毛孔
        for (let i = 0; i < 16; i++) { const a = ((i * 41) % 100) / 100 * w, b = 0.25 * h + ((i * 67) % 100) / 100 * 0.7 * h, r = 4 + (i * 7) % 9; const q = x.createRadialGradient(a, b, 0, a, b, r * 2.6); q.addColorStop(0, 'rgba(8,4,2,.95)'); q.addColorStop(0.35, 'rgba(30,14,6,.7)'); q.addColorStop(1, 'rgba(30,14,6,0)'); x.fillStyle = q; x.beginPath(); x.arc(a, b, r * 2.6, 0, TAU); x.fill(); } // 火星燙出來的焦痕
        const X = a => w * (0.5 + a / 1.0), Y = y => h * (1 - (y - 0.45) / 0.95);
        x.strokeStyle = 'rgba(230,200,150,.55)'; x.lineWidth = 2; x.setLineDash([7, 5]); x.strokeRect(X(-0.16), Y(1.31), X(0.16) - X(-0.16), Y(0.56) - Y(1.31)); x.setLineDash([]); // 縫線
        for (const [a, y] of [[-0.15, 1.3], [0.15, 1.3], [-0.15, 0.99], [0.15, 0.99]]) { const q = x.createRadialGradient(X(a) - 2, Y(y) - 2, 1, X(a), Y(y), 8); q.addColorStop(0, '#fff4d0'); q.addColorStop(0.5, '#b08a40'); q.addColorStop(1, '#4a3410'); x.fillStyle = q; x.beginPath(); x.arc(X(a), Y(y), 7, 0, TAU); x.fill(); } // 鉚釘
        x.fillStyle = 'rgba(25,12,5,.8)'; x.font = '900 70px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('岳', X(0), Y(1.17)); x.strokeStyle = 'rgba(25,12,5,.7)'; x.lineWidth = 5; x.beginPath(); x.arc(X(0), Y(1.17), 46, 0, TAU); x.stroke(); // 烙印
        x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X(-0.12), Y(0.86), X(0.12) - X(-0.12), Y(0.7) - Y(0.86)); x.strokeStyle = 'rgba(230,200,150,.5)'; x.setLineDash([6, 4]); x.strokeRect(X(-0.12), Y(0.86), X(0.12) - X(-0.12), Y(0.7) - Y(0.86)); x.setLineDash([]); // 口袋
        x.fillStyle = '#2a1a0e'; x.fillRect(0, h - 36, 50, 36); });
      return [{ geo: sheet(B, [skirt, bib, band, strap(1), strap(-1)]), mat: cloth(tex, { alphaTest: 0 }) }];
    };
    MK.towel = function (B) { // 脖子上掛的手巾：從背後繞過肩膀垂在胸前，白底藍色的麻葉紋
      const loop = s => ({ cols: 3, rows: 18, at: (u, v) => { const x = s * 0.072, ps = -0.95 + v * 2.15, r = over(B, x, ps) + 0.012; return [x + (u - 0.5) * 0.07, 1.12 + Math.cos(ps) * r, Math.sin(ps) * r]; }, uv: (u, v) => [u * 0.3, v * 0.5] });
      const hang = s => ({ cols: 3, rows: 10, at: (u, v) => { const y = 1.36 - v * 0.27, th = s * 0.2 + (u - 0.5) * 0.07 / rad(B, y, s * 0.2); return pol(B, th, y, 0.016 + 0.003 * Math.sin(v * 3) + 0.01 * v * v); }, uv: (u, v) => [u * 0.3, 0.5 + v * 0.5] });
      const tex = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#f2f0ea'; x.fillRect(0, 0, w, h); x.strokeStyle = '#2b4a86'; x.lineWidth = 2; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const cx = (i + 0.5) * w / 6, cy = (j + 0.5) * h / 6, r = w / 14; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); x.stroke(); } } x.fillStyle = '#2b4a86'; x.fillRect(0, h - 10, w, 10); });
      return [{ geo: sheet(B, [loop(1), loop(-1), hang(1), hang(-1)]), mat: cloth(tex, { alphaTest: 0 }) }];
    };
    MK.crest = function (B) { // 背後的家紋：圓裡兩把交叉的刀＋「岳家鍛刀」
      const tex = canvasTex(512, 512, (x, w) => { x.clearRect(0, 0, w, w); const c = w / 2; x.strokeStyle = '#f2efe4'; x.lineWidth = 12; x.beginPath(); x.arc(c, c - 40, 150, 0, TAU); x.stroke();
        x.save(); x.translate(c, c - 40); for (const s of [-1, 1]) { x.save(); x.rotate(s * 0.62); x.fillStyle = '#f2efe4'; x.beginPath(); x.moveTo(-9, 120); x.quadraticCurveTo(-12, -40, 4, -128); x.quadraticCurveTo(14, -40, 9, 120); x.fill(); x.fillRect(-26, 80, 52, 10); x.fillRect(-7, 90, 14, 46); x.restore(); } x.restore();
        x.fillStyle = '#f2efe4'; x.font = '900 82px ' + FONT(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('岳家鍛刀', c, w - 72); });
      return [{ geo: sheet(B, [patch(B, Math.PI, 0.27, 1.02, 1.4, 0.012, 16)]), mat: cloth(tex) }];
    };
  }
  const PP = G.people; if (PP && PP.first) for (const n of [CA.SPEC.smith.body, CA.SPEC.smith.face]) if (PP.first.indexOf(n) < 0) PP.first.splice(Math.min(PP.first.length, 8), 0, n);
}

/* ---------- 鍛刀攤的位置：仁海宮附近一塊空地（不在馬路、建築、水裡） ---------- */
function findSpot() {
  const A = W.anchors.temple, s0 = W.spot('temple'); if (!A) return { x: s0.x + 8, z: s0.z + 8, yaw: 0 };
  const cx = A.x !== undefined ? A.x : s0.x, cz = A.z !== undefined ? A.z : s0.z, ok = (x, z) => {
    if (W.hitsSolid(x, z, 3.4) || W.onRoad(x, z) || (W.roomAt && W.roomAt(x, z)) || (W.waterBlock && W.waterBlock(x, z, 4))) return false;
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; if (W.onRoad(x + Math.cos(a) * 3.2, z + Math.sin(a) * 3.2) || W.hitsSolid(x + Math.cos(a) * 3.2, z + Math.sin(a) * 3.2, 0.6)) return false; }
    return true; };
  let best = null;
  for (let r = 10; r < 70 && !best; r += 3) for (let k = 0; k < 24; k++) { const a = k / 24 * TAU + r * 0.13, x = s0.x + Math.cos(a) * r, z = s0.z + Math.sin(a) * r; if (Math.hypot(x - cx, z - cz) < 14) continue; if (ok(x, z)) { best = { x, z }; break; } }
  if (!best) { const q = MS.freeSpot({ x: s0.x + 10, z: s0.z + 10 }, 40); best = { x: q.x, z: q.z }; }
  let ry = 0, rd = 1e9; for (let k = 0; k < 32; k++) { const a = k / 32 * TAU; for (let d = 3; d < 30; d += 1.5) if (W.onRoad(best.x + Math.sin(a) * d, best.z + Math.cos(a) * d)) { if (d < rd) { rd = d; ry = a; } break; } } // 攤子正面朝最近的馬路
  if (rd > 1e8) ry = Math.atan2(s0.x - best.x, s0.z - best.z);
  return { x: best.x, z: best.z, yaw: ry };
}

/* ---------- 鍛刀攤的模型 ---------- */
function signTex(text, sub, w, h, bg, fg) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), FONT = (W && W.FONT) || 'serif';
  x.fillStyle = bg; x.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(0,0,0,' + (0.03 + (i % 5) * 0.01) + ')'; x.fillRect(0, (i * 37) % h, w, 1 + (i % 3)); } // 木紋
  x.strokeStyle = 'rgba(0,0,0,.5)'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 ' + Math.round(h * 0.5) + 'px ' + FONT; x.fillText(text, w / 2, h * (sub ? 0.42 : 0.52), w - 36); /* 字太長就壓窄，不會被切掉 */
  if (sub) { x.font = '700 ' + Math.round(h * 0.15) + 'px ' + FONT; x.fillText(sub, w / 2, h * 0.82, w - 36); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
function buildStall() {
  if (SM.built) return; SM.built = true;
  /* 模型（js/smithstall.js）走近才做：貼圖要畫零點幾秒，遊戲一開始不用等 */
  // 碰撞：柱子、爐子、水槽、後牆、風箱、鐵砧
  const cs = Math.cos(SM.syaw), sn = Math.sin(SM.syaw), wp = (x, z) => ({ x: SM.sx + x * cs + z * sn, z: SM.sz - x * sn + z * cs });
  const box = (x, z, hw, hd, h) => { const c = [wp(x - hw, z - hd), wp(x + hw, z - hd), wp(x - hw, z + hd), wp(x + hw, z + hd)]; W.addCollider(Math.min(...c.map(q => q.x)), Math.min(...c.map(q => q.z)), Math.max(...c.map(q => q.x)), Math.max(...c.map(q => q.z)), h, false, 'smith'); };
  for (const [x, z] of [[-2.25, -1.8], [2.25, -1.8], [-2.25, 1.8], [2.25, 1.8]]) box(x, z, 0.1, 0.1, 2.7); box(-1.25, -1.25, 0.6, 0.48, 1.2); box(1.55, -1.25, 0.5, 0.3, 0.6); box(0, -1.86, 2.3, 0.06, 2.6); box(-1.95, 0.05, 0.25, 0.45, 0.7); box(0.2, 0.25, 0.25, 0.25, 0.85); box(1.6, 0.6, 0.55, 0.25, 0.6); box(-2.85, 2.55, 0.32, 0.25, 0.9); box(2.75, -1.0, 0.3, 0.38, 0.4); /* 立牌、木柴 */
  SM.anvil = wp(0.2, 0.25);
  /* 攤子的木地板比人行道高 14 公分：人站上去要踩在地板上（不然腳會陷進地板） */
  const g0 = W.groundY; SM.gy = g0.call(W, SM.sx, SM.sz);
  W.groundY = function (x, z, y) { const h = g0.apply(this, arguments), dx = x - SM.sx, dz = z - SM.sz; if (dx * dx + dz * dz > 9.5) return h; const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return Math.abs(lx) < 2.36 && Math.abs(lz) < 1.9 ? Math.max(h, SM.gy + 0.14) : h; };
  if (SM.npc) SM.npc.y = W.groundY(SM.npc.x, SM.npc.z);
}
SM.model = function () {
  if (SM.g || !SM.built || !G.smithStall) return SM.g;
  try { const r = G.smithStall.build({ signTex }), g = SM.g = r.g; SM.near = r.near; SM.coalM = r.coalM; SM.lanM = r.lanM; SM.glowH = r.glowH; SM.glowL = r.glowL; SM.spr = [r.lanSpr, r.lampSpr]; SM.fire = r.fireSpr || []; SM.flames = r.flames || []; SM.tris = r.tris;
    g.position.set(SM.sx, SM.gy !== undefined ? SM.gy : W.groundY(SM.sx, SM.sz), SM.sz); g.rotation.y = SM.syaw; G.scene.add(g); } catch (e) { SM.err = e; console.warn('smith stall', e); }
  return SM.g;
};

/* ---------- 接任務的人 ---------- */
const init0 = MS.init;
MS.init = function () {
  init0.apply(this, arguments);
  try { const s = findSpot(); SM.sx = s.x; SM.sz = s.z; SM.syaw = s.yaw; const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw); SM.x = s.x + 0.72 * sn + 0.25 * cs; SM.z = s.z + 0.72 * cs - 0.25 * sn; SM.yaw = s.yaw; // 站在鐵砧前面，面向馬路
    SM.npc = E.spawnNPC({ type: 'giver', state: 'idle', name: SM.name, x: SM.x, z: SM.z, yaw: SM.yaw, look: Object.assign(E.randLook(), { female: false, bottom: 'pants', top: 'tee', shirt: 0x1d2946, pants: 0x26272c, hair: 0x9c9a94, hairStyle: 'short', hat: null, bag: null, glasses: null, shoes: 'leather', old: true }), hp: 9999, mission: true, keep: true });
    MS.givers.push(SM); buildStall(); } catch (e) { SM.err = e; console.warn('smith', e); }
};
const smithPos = () => ({ x: SM.x, z: SM.z });

/* ---------- 任務的小工具（跟 quests.js 一樣的做法） ---------- */
/* 在攤子（含前面的立牌、旁邊的木柴，多留 1 公尺）裡面嗎：任務的人不要生在攤子裡被東西卡住 */
function inStall(x, z) { if (SM.sx === undefined) return false; const dx = x - SM.sx, dz = z - SM.sz, cs = Math.cos(SM.syaw), sn = Math.sin(SM.syaw), lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return lx > -4.4 && lx < 4.2 && lz > -2.9 && lz < 3.7; }
function freeNear(c0, rMin, rMax) { for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 60; k++) { const a = Math.random() * TAU, r = rMin + Math.random() * (rMax * (1 + pass * 0.6) - rMin), x = c0.x + Math.cos(a) * r, z = c0.z + Math.sin(a) * r; if (!inStall(x, z) && !W.hitsSolid(x, z, 0.9) && !(W.waterBlock && W.waterBlock(x, z, 1.2)) && !W.roomAt(x, z) && (pass > 0 || !W.onRoad(x, z))) return { x, z }; } const q = MS.freeSpot(c0, 40); return { x: q.x, z: q.z }; }
const look = o => Object.assign(E.randLook(), o || {});
const RUST = () => look({ female: false, bottom: 'pants', shirt: U.pick([0x3a1f14, 0x2a2a2e, 0x4a2a18]), top: U.pick(['jacket', 'tee', 'tank']), inner: 0xb8501a, pants: U.pick([0x222226, 0x2c2420]), hair: 0x141414, hairStyle: U.pick(['buzz', 'spiky', 'short']), chain: Math.random() < 0.4, glasses: Math.random() < 0.3 ? 'sun' : null, hat: Math.random() < 0.3 ? 'cap' : null, bag: null });
function person(c, q, o) { const n = E.spawnNPC(Object.assign({ type: 'civ', state: 'idle', x: q.x, z: q.z, mission: true, name: '路人', hp: 100 }, o)); n.pause = 9999; c.ents.push(n); return n; }
/* 小偷沿著街道逃：先找一個離玩家越來越遠的路邊點，用找路繞過房子；flee 的方向是「背對 fx,fz」，所以把 fx,fz 放在下一個路點的反方向 */
function escape(c, n, p) {
  const E2 = c.esc || (c.esc = { path: null, i: 0, t: 0 });
  E2.t -= 1 / 60;
  const end = E2.path && E2.path[E2.path.length - 1];
  if (!E2.path || E2.t <= 0 && (!end || Math.hypot(end[0] - n.x, end[1] - n.z) < 8)) {
    E2.t = 1.5; let best = null;
    for (let k = 0; k < 14; k++) { const a = Math.atan2(n.x - p.x, n.z - p.z) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.32, r = 95 + (k % 3) * 15, q = W.curbNear(n.x + Math.sin(a) * r, n.z + Math.cos(a) * r, 40, 1.2); if (!q || !q.road) continue; const pa = W.findPath(n.x, n.z, q.x, q.z, 6000); if (pa && pa.length > 1) { best = pa; break; } }
    if (best) { E2.path = best; E2.i = 1; }
  }
  let tx = n.x + (n.x - p.x), tz = n.z + (n.z - p.z);
  if (E2.path) { while (E2.i < E2.path.length - 1 && Math.hypot(E2.path[E2.i][0] - n.x, E2.path[E2.i][1] - n.z) < 1.6) E2.i++; const w = E2.path[Math.min(E2.i, E2.path.length - 1)]; tx = w[0]; tz = w[1]; }
  n.state = 'flee'; n.fleeT = 5; n.fx = n.x - (tx - n.x); n.fz = n.z - (tz - n.z);
}
function foe(c, q, o) { const n = E.spawnNPC(Object.assign({ type: 'gang', state: 'idle', x: q.x, z: q.z, mission: true, name: '鏽刀會', hp: 120, look: RUST() }, o)); c.ents.push(n); c.targets.push(n); return n; }
function attack(c) { for (const n of c.targets) if (n.hp > 0 && !n.und) { n.state = 'fight'; n.aggr = true; n.cd = U.rand(0.4, 1.3); } }
const alive = c => c.targets.filter(n => n.hp > 0).length;
function say(n, line, sec) { if (!n || n.removed) return; E.say(n, line, sec || 3.4); UI.sub(n.name + '：' + line, sec || 3.4); }
function mark(c, x, z, r, color) { const m = FX.marker(x, z, color || 0xffe14d, r); (c.marks = c.marks || []).push(m); MS.target = { x, z }; return m; }
function ring(c, x, z, r, color) { const grp = new THREE.Group(), y = W.groundY(x, z) + 0.06;
  const edge = new THREE.Mesh(new THREE.RingGeometry(r - 0.35, r, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })), fill = new THREE.Mesh(new THREE.CircleGeometry(r - 0.35, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
  for (const m of [edge, fill]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 3; grp.add(m); } grp.position.set(x, y, z); G.scene.add(grp); (c.rings = c.rings || []).push(grp); MS.target = { x, z }; return grp; }
function clearMarks(c) { if (!c) return; if (c.marks) { for (const m of c.marks) FX.unmark(m); c.marks = []; } if (c.rings) { for (const g of c.rings) { G.scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } c.rings = []; } }
const failLater = (c, msg) => { c.failMsg = msg; return false; };
const hint = d => d > 30 ? '還很遠' : d > 15 ? '有點近了' : d > 6 ? '很近了！' : '就在附近，看看地上！';
/* 任務物品：砂鐵、雷擊木、刀鐔、玄鐵 */
const GEO = {};
function geo(k) {
  if (GEO[k]) return GEO[k]; const b = new Batch();
  if (k === 'ore') { b.pbr(1, 0); b.ell(0, 0.13, 0, 0.17, 0.15, 0.14, { color: 0xb09a6a, bottom: true }); b.cyl(0, 0.29, 0, 0.05, 0.07, 0.06, 8, { color: 0x9a845a }); b.tube([-0.04, 0.3, 0], [0.05, 0.33, 0.02], 0.008, 0.008, 4, { color: 0x6a3a1a }); b.pbr(0.4, 0.8); for (let i = 0; i < 6; i++) b.ell(-0.12 + i * 0.05, 0.03, 0.15 - (i % 2) * 0.05, 0.03, 0.025, 0.03, { color: 0x2a2a2c }); }
  else if (k === 'wood') { b.pbr(0.95, 0); b.tube([0, 0.05, -0.3], [0, 0.08, 0.3], 0.06, 0.05, 9, { color: 0x3a2416 }); for (let i = 0; i < 5; i++) b.tube([0, 0.05 + 0.01 * i, -0.28 + i * 0.12], [0.04, 0.11, -0.24 + i * 0.12], 0.008, 0.004, 4, { color: 0x1a0c06 }); b.pbr(0.5, 0, 1); b.tube([0.01, 0.12, -0.25], [0.01, 0.12, 0.25], 0.006, 0.006, 4, { color: 0xfff27a }); }
  else if (k === 'tsuba') { b.pbr(0.4, 0.85); b.cyl(0, 0.04, 0, 0.09, 0.09, 0.012, 24, { color: 0x2f5a3c }); b.cyl(0, 0.047, 0, 0.096, 0.096, 0.004, 24, { color: 0xc8a040 }); b.box(0, 0.05, 0, 0.03, 0.006, 0.012, { color: 0x111111 }); }
  else if (k === 'ingot') { b.pbr(0.35, 0.9); b.box(0, 0.06, 0, 0.32, 0.1, 0.14, { color: 0x1a1a1e, bottom: true }); b.box(0, 0.12, 0, 0.28, 0.02, 0.1, { color: 0x2a2a30 }); b.pbr(0.6, 0.2); b.box(0, 0.135, 0, 0.12, 0.004, 0.06, { color: 0x8a1a1a }); }
  return (GEO[k] = b.geo());
}
function dropItem(c, at, k, label) { const q = { x: at.x + 0.5, z: at.z + 0.4 }; W.collide(q, 0.6); const pk = E.spawnPickup('quest', q.x, q.z, { geo: geo(k), label }); pk.g.children[0].scale.setScalar(2.2); c.pks.push(pk); c.pk = pk; return pk; }
function hideItem(c, center, rMin, rMax, k, label) { const q = freeNear(center, rMin, rMax), pk = E.spawnPickup('quest', q.x, q.z, { geo: geo(k), label }); pk.g.children[0].scale.setScalar(2.2); pk.g.visible = false; pk.quest = true; c.pks.push(pk); return pk; }
const meet = (who, line, txt) => ({ t: 'custom', who, role: 'talk', text: txt, exit: clearMarks, update(c) { const n = c[who], p = P(); if (!n || n.removed) return true; if (n.hp <= 0) return failLater(c, n.name + '出事了！'); MS.target = { x: n.x, z: n.z }; if (!p.veh && dist(p, n) < 2.8) { n.yaw = Math.atan2(p.x - n.x, p.z - n.z); if (line) say(n, line, 4); return true; } } });
const escort = (who, dest, r, txt, ambush) => ({ t: 'custom', who, role: 'escort', text: c => { const n = c[who], p = P(); if (p.veh) return '下車陪' + (n ? n.name : '他') + '走路（他跟不上車子）'; return txt + (n && dist(n, p) > 9 ? '（他跟不上了，走慢一點）' : ''); }, exit: clearMarks,
  enter(c) { const n = c[who], d = dest(c); c.dest = d; c.d0 = dist(n, d); mark(c, d.x, d.z, r); n.state = 'follow'; n.leader = P(); n.slot = 1; n.pause = 0; },
  update(c, dt) { const n = c[who], p = P(), d = c.dest; if (n.hp <= 0) return failLater(c, n.name + '受了重傷……'); if (p.veh) { n.state = 'idle'; n.lookT = G.t + 1; } else if (n.state !== 'follow') { n.state = 'follow'; n.leader = p; n.slot = 1; }
    if (ambush) ambush(c, 1 - dist(n, d) / Math.max(1, c.d0), dt); MS.target = { x: d.x, z: d.z }; if (dist(n, d) < r) { n.state = 'idle'; n.leader = null; return true; } } });
const search = (center, R, k, label, txt) => ({ t: 'custom', text: c => txt + '（' + (c.find && !c.find.removed ? hint(dist(P(), c.find)) : '…') + '）', exit: clearMarks,
  enter(c) { const q = center(c); c.find = hideItem(c, q, 3, R, k, label); ring(c, q.x, q.z, R, 0xc77dff); },
  update(c) { const pk = c.find, p = P(); if (!pk || pk.removed) return !!(pk && pk.taken); pk.g.visible = dist(p, pk) < 8; return !!pk.taken; } });
const back = txt => ({ t: 'goto', at: smithPos, r: 3.6, text: txt || '回仁海宮旁的【岳家鍛刀】找岳師父' });
/* 師父打刀：鐵砧上一陣火花、叮叮噹噹，刀就給你 */
function forge(c, id) {
  const d = BL.byId[id], up = !!BL.TEMPER[id] && BL.has(id); say(SM.npc, up ? '刀給我。（滋——叮——噹——叮——）' : '好……看我的。（叮——噹——叮——）', 3.2); hammer(10);
  BL.give(id); SM.stats.given = (SM.stats.given || 0) + 1; c.blade = id; BL.last = id; const p = P(); if (!p.veh && !p.dead) { if (G.arms && G.arms.equip) G.arms.equip(id); else G.setWeapon(id); } /* 直接拿在手上 */
  if (up) { setTimeout(() => { UI.banner('「' + d.name + '」重新淬火', d.el + '之刀　威力多三成，' + (d.el === '炎' ? '火燒得更旺' : '電打得更響'), '#' + d.glow.toString(16).padStart(6, '0'), 5); }, 1200); return; }
  setTimeout(() => { UI.banner('得到日輪刀「' + d.name + '」', d.el + '之刀　' + d.forms.join('・'), '#' + d.glow.toString(16).padStart(6, '0'), 5); UI.sub(G.touch && G.touch.on ? '點「武器」可以換成日輪刀；連點攻擊鈕，第三下開始放出招式。' : '按 1（近戰武器）可以換成日輪刀；連按攻擊鍵，第三下開始放出招式。', 6); }, 1200);
}
function hammer(n) { const V = G.vfx, a = SM.anvil; if (!a) return; for (let k = 0; k < (n || 1); k++) setTimeout(() => { if (V && V.puff) for (let i = 0; i < 14; i++) V.puff('spark', { x: a.x + U.rand(-0.1, 0.1), y: W.groundY(a.x, a.z) + 0.95, z: a.z + U.rand(-0.1, 0.1), vx: U.rand(-3, 3), vy: U.rand(1.5, 5), vz: U.rand(-3, 3), life: U.rand(0.25, 0.6), s0: 0.06, s1: 0.02, a0: 1, a1: 0, c0: 0xfff2b0, c1: 0xff7a1a, grav: 9, stretch: 0.8 }); SM.stats.sparks++; const v = Sfx.vol ? Sfx.vol(a.x, a.z) : 1; Sfx.tone(1800 + Math.random() * 300, 0.25, 0.08 * v, 'triangle', 1500); Sfx.noise(0.05, 0.2 * v, 4000, 'highpass'); }, k * 260); }
SM.hammer = hammer;

/* ---------- 六關 ---------- */
const BLADE = ['nb_water', 'nb_flame', 'nb_thunder', 'nb_wind', 'nb_rock', 'nb_mist'];
const LV = [
  { id: 'sm1', blade: null, name: '鑄刀一：溪底的砂鐵', reward: 1200, mat: '打刀的砂鐵',
    intro: ['等等——你身上那三把刀，是「瀾青」「赫焰」「鳴霆」？那是我年輕時打的，怎麼會在你手上……', '我是岳鐵山，祖上三代都在打刀。這種刀叫「日輪刀」：揮一刀就有刀氣飛出去，跟飛彈一樣猛；連著揮，刀會自己帶你出招；抬頭揮，連天上飛的都砍得到。', '刀既然認了你，剩下的三把也該交給你。先幫我一個忙——老街溪底有一種砂鐵，打刀少不了它，替我撈一袋回來。', '撈回來我就開爐。我先把你的炎之刀、雷之刀重新淬火，再打三把新的給你。'],
    steps: [
      { t: 'goto', at: () => W.spot('river'), r: 18, text: () => '前往【' + nm('river') + '】' },
      search(() => W.spot('river'), 22, 'ore', '一袋砂鐵', '在紫色圈圈裡找一袋砂鐵'),
      back('把砂鐵帶回【岳家鍛刀】'),
      { t: 'do', fn(c) { say(SM.npc, '好砂鐵！爐子可以開了。先弄你那把炎之刀。', 3.5); hammer(4); } },
    ] },
  { id: 'sm2', blade: 'nb_flame', name: '鑄刀二：護送炭火', reward: 1500, req: ['sm1'],
    intro: ['打刀要好炭。我徒弟小鍛去五金行搬一袋備長炭。', '最近有一夥叫「鏽刀會」的人，專搶我們打鐵的材料。你去陪他走回來。', '你那把炎之刀「赫焰」，火已經弱了——護好小鍛，我用這袋炭重新淬火，威力多三成。'],
    steps: [
      { t: 'goto', at: () => W.spot('hardware'), r: 14, text: () => '前往【五金行】找徒弟小鍛', enter(c) { c.kid = person(c, freeNear(W.spot('hardware'), 2, 6), { name: '徒弟小鍛', hp: 160, look: look({ female: false, top: 'tee', shirt: 0xe8e4d8, bottom: 'pants', pants: 0x1d2946, hairStyle: 'buzz', hair: 0x141414, hat: null, bag: 'back', glasses: null }) }); } },
      meet('kid', '師父叫你來的？太好了……這袋炭有夠重。', '找到徒弟小鍛（頭上有藍綠色光環），跟他說話'),
      escort('kid', () => smithPos(), 4.5, '陪小鍛走回【岳家鍛刀】',
        (c, prog) => { if (c.amb || prog < 0.35) return; c.amb = true; const k = c.kid, d = c.dest, l = Math.max(1, dist(k, d)), ux = (d.x - k.x) / l, uz = (d.z - k.z) / l;
          for (let i = 0; i < 4; i++) foe(c, freeNear({ x: k.x + ux * (14 + i * 3) - uz * (i % 2 ? 7 : -7), z: k.z + uz * (14 + i * 3) + ux * (i % 2 ? 7 : -7) }, 0, 5), { name: '鏽刀會', hp: 130, weapon: i < 2 ? 'bat' : 'knife' });
          UI.sub('小鍛：是鏽刀會！他們要搶炭！', 3); attack(c); }),
      { t: 'do', fn(c) { say(c.kid, '師父，炭來了！', 3); forge(c, 'nb_flame'); } },
    ] },
  { id: 'sm3', blade: 'nb_thunder', name: '鑄刀三：雷擊木', reward: 2200, req: ['sm2'],
    intro: ['雷之刀「鳴霆」的刀柄舊了，電傳不上去。要換一支用被雷打過的木頭做的。', '中央大學裡有一棵老樹，前幾天被雷劈了。去撿一段雷擊木回來。', '雷擊木離開樹幹，靈氣散得很快——撿到就趕快回來，開車也行，越快越好！換好刀柄再淬一次火，威力多三成。'],
    steps: [
      { t: 'goto', at: () => W.spot('ncu'), r: 30, text: () => '前往【' + nm('ncu') + '】找被雷劈過的老樹' },
      { t: 'pickup', text: '撿起地上發光的雷擊木', enter(c) { const q = freeNear(W.spot('ncu'), 6, 18); dropItem(c, q, 'wood', '雷擊木'); UI.sub('樹下有一段還在冒火花的木頭。', 2.5); } },
      { t: 'goto', at: smithPos, r: 4, time: c => Math.round(dist(P(), smithPos()) * 1.5 / 10 + 40), text: '在時間內把雷擊木送回【岳家鍛刀】（可以開車）' },
      { t: 'do', fn(c) { forge(c, 'nb_thunder'); } },
    ] },
  { id: 'sm4', blade: 'nb_wind', name: '鑄刀四：搶走刀鐔的人', reward: 3000, req: ['sm3'],
    intro: ['你看這片鐔，三片葉子像風車——風之刀「嵐翠」就靠它。', '……喂！那個戴帽子的！他把鐔搶走了！', '快追！別讓他跑了！'],
    steps: [
      { t: 'do', fn(c) { const q = freeNear(smithPos(), 3, 5); c.thief = foe(c, q, { name: '鏽刀會小偷', hp: 70, look: look({ female: false, top: 'jacket', shirt: 0x2a2a2e, inner: 0x2a2a2e, pants: 0x1c1c1e, hat: 'cap', hairStyle: 'short', bag: null, glasses: null }) }); c.thief.fast = 5.6; } },
      { t: 'custom', text: c => '追上小偷把他撂倒！（他離你 ' + Math.round(dist(P(), c.thief)) + ' m）', exit: clearMarks,
        update(c) { const n = c.thief, p = P(); if (n.hp <= 0) return true; if (dist(p, n) > 170) return failLater(c, '小偷跑掉了……'); n.aggr = false; MS.target = { x: n.x, z: n.z }; if (n.air || n.state === 'down') return; escape(c, n, p); } },
      { t: 'pickup', text: '撿起被搶走的刀鐔', enter(c) { dropItem(c, c.thief, 'tsuba', '嵐翠的刀鐔'); UI.sub('小偷倒下了，刀鐔掉在地上。', 2.5); } },
      back('把刀鐔拿回去給岳師父'),
      { t: 'do', fn(c) { forge(c, 'nb_wind'); } },
    ] },
  { id: 'sm5', blade: 'nb_rock', name: '鑄刀五：鐵頭', reward: 5000, req: ['sm4'],
    intro: ['鏽刀會的老大叫「鐵頭」，聽說頭比鐵還硬。', '他們把我要打岩之刀「玄岩」的玄鐵，搶到鐵皮倉庫區去了。', '把玄鐵拿回來。他們人多、有槍，小心。'],
    steps: [
      { t: 'goto', at: () => W.spot('ware'), r: 28, text: () => '前往【' + nm('ware') + '】',
        enter(c) { const q = W.spot('ware'), WP = ['pistol', 'smg', 'bat', 'pistol', 'shotgun', 'knife']; for (let i = 0; i < 6; i++) foe(c, freeNear(q, 8, 24), { name: '鏽刀會', hp: 140, weapon: WP[i] });
          c.boss = foe(c, freeNear(q, 12, 20), { name: '鐵頭', hp: 1500, weapon: 'shotgun', look: look({ female: false, bottom: 'pants', top: 'tank', shirt: 0x1a1a1a, pants: 0x2a2420, hairStyle: 'buzz', hair: 0x0e0e0e, chain: true, glasses: 'sun', hat: null, bag: null }) }); } },
      { t: 'kill', text: c => '打倒鐵頭和鏽刀會（剩 ' + alive(c) + ' 人，鐵頭 ' + Math.max(0, Math.round(c.boss.hp)) + ' 血）', enter(c) { say(c.boss, '打鐵的找來的？我的頭可是鐵做的！', 3.5); attack(c); } },
      { t: 'pickup', text: '撿起玄鐵', enter(c) { dropItem(c, c.boss, 'ingot', '玄鐵'); } },
      back('把玄鐵帶回【岳家鍛刀】'),
      { t: 'do', fn(c) { forge(c, 'nb_rock'); } },
    ] },
  { id: 'sm6', blade: 'nb_mist', name: '鑄刀六：月下的霧', reward: 8000, req: ['sm5'],
    intro: ['最後一把，霞之刀「朧霞」。這把刀要在起霧的夜裡試斬才會醒。', '晚上中正公園起霧的時候，會有大東西出來吃人。', '用你這幾把刀斬了牠——牠一倒，霞的刀就是你的。'],
    start() { const UM = G.undeadMdl; if (UM && UM.load && !UM.ready('brute')) UM.load('brute').catch(() => {}); },
    steps: [
      { t: 'custom', text: () => { const h = G.clock, hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return '等到晚上 8 點以後再去中正公園（現在 ' + hh + ':' + String(mm).padStart(2, '0') + '，可以回家睡覺）'; }, update() { return G.clock >= 20 || G.clock < 5; } },
      { t: 'goto', at: () => W.spot('park'), r: 26, text: () => '前往起霧的【' + nm('park') + '】',
        enter(c) { const UM = G.undeadMdl; if (UM && UM.load && !UM.ready('brute')) UM.load('brute').catch(() => {}); },
        exit(c) { const q = freeNear(W.spot('park'), 10, 18), UD = G.undead, UM = G.undeadMdl, p = P(); let n = null;
          if (UD && UD.make && UD.on && UD.want && UM && UM.ready('brute')) { n = UD.make('brute', q.x, q.z, Math.atan2(p.x - q.x, p.z - q.z)); if (n) { n.und.woke = true; n.mission = true; c.mon = n; if (UD.warn) UD.warn(n); } }
          if (!n) n = foe(c, q, { name: '霧中的巨漢', hp: 2400, weapon: 'machete', look: look({ female: false, top: 'tank', shirt: 0x3a3a3a, bottom: 'pants', pants: 0x1a1a1a, hairStyle: 'buzz', hat: null, bag: null, scale: 1.25 }) }); else c.targets.push(n);
          c.boss = n; attack(c); } },
      { t: 'kill', text: c => '斬倒霧裡的大傢伙（還有 ' + Math.max(0, Math.round(c.boss.hp)) + ' 血）', enter(c) { c.fogT = 0; } },
      back('回【岳家鍛刀】，霞之刀要醒了'),
      { t: 'do', fn(c) { forge(c, 'nb_mist'); } },
    ],
    after(first) { if (first) setTimeout(() => UI.banner('六把日輪刀全部到手', '瀾青・赫焰・鳴霆・嵐翠・玄岩・朧霞', '#ffd24d', 6), 6500); } },
];
for (const d of LV) { d.giver = 'smith'; d.smith = true; MS.defs.push(d); d.steps.push({ t: 'do', fn: c => { if (c.kid && !c.kid.removed && c.kid.hp > 0) { const i = c.ents.indexOf(c.kid); if (i >= 0) c.ents.splice(i, 1); c.kid.mission = false; c.kid.temp = true; c.kid.leader = null; c.kid.state = 'walk'; c.kid.pause = 0; } } }); }
SM.LV = LV; SM.BLADE = BLADE;
const avail = d => MS.avail(d), cleared = () => LV.filter(d => MS.done[d.id]).length;
const has0 = MS.hasJob;
MS.hasJob = g => g.id === 'smith' ? (!MS.active && LV.some(d => !MS.done[d.id] && avail(d))) : has0(g);
function board(g) {
  if (UI.banT > 0 && UI.el && UI.el.banner) { UI.banT = 0; UI.el.banner.style.opacity = 0; } /* 打開看板時先收掉畫面上的大標題（不然會疊在看板上） */
  const nx = LV.find(d => !MS.done[d.id] && avail(d)), lines = ['✔ 一開始就帶著的：' + BL.STARTS.map(id => BL.byId[id].el + '之刀「' + BL.byId[id].name + '」').join('、')].concat(LV.map(d => { const b = BL.byId[d.blade]; return (MS.done[d.id] ? '✔ ' : avail(d) ? '▶ ' : '🔒 ') + d.name + '（' + (b ? b.el + '之刀「' + b.name + '」' + (BL.TEMPER[d.blade] ? '重新淬火' : '') : d.mat) + '）'; })).join('<br>'), items = [];
  if (nx) items.push({ label: '接下 ' + nx.name + '（$' + nx.reward + (nx.blade ? BL.TEMPER[nx.blade] ? '＋重新淬火' : '＋日輪刀' : '') + '）', close: true, fn: () => intro(g, nx) });
  const lost = LV.filter(d => d.blade && MS.done[d.id] && !BL.has(d.blade)); if (lost.length) items.push({ label: '把以前的刀拿回來（' + lost.map(d => BL.byId[d.blade].name).join('、') + '）', close: true, fn: () => { for (const d of lost) BL.give(d.blade, true); UI.sub('岳師父：刀收好，別再弄丟了。', 3); } });
  items.push({ label: '看看刀架上的六把刀', close: true, fn: () => setTimeout(() => gallery(g), 0) });
  UI.menu({ title: '岳家鍛刀（' + BL.count() + ' / 6 把）', note: lines, items });
}
function gallery(g) { UI.dialog({ name: g.name, lines: BL.list.map(d => '「' + d.name + '」' + d.el + '之刀：' + d.desc + '　招式：' + d.forms.join('、')) }); }
function intro(g, d) { UI.dialog({ name: g.name, lines: d.intro.concat(['（' + d.name + '　報酬 $' + d.reward + (d.blade ? BL.TEMPER[d.blade] ? '＋「' + BL.byId[d.blade].name + '」重新淬火' : '＋日輪刀「' + BL.byId[d.blade].name + '」' : '') + '）']), choices: [{ text: '接下任務', fn: () => { MS.start(d); if (d.start) d.start(MS.ctx); } }, { text: '下次再說' }] }); }
const talk0 = MS.talk;
MS.talk = function (g) {
  if (g.id !== 'smith') return talk0.apply(this, arguments);
  if (MS.active) { UI.dialog({ name: g.name, lines: [MS.active.smith ? '刀還沒打好，你那邊的事先辦完。' : '你手上還有別的事，先辦完再來找我。'] }); return; }
  board(g);
};
SM.board = () => board(SM);
const fail0 = MS.fail;
MS.fail = function () { const c = MS.ctx; clearMarks(c); if (c && c.mon && !c.mon.removed && G.undead) { c.mon.mission = false; } return fail0.apply(this, arguments); };
const upd0 = MS.update;
MS.update = function (dt) { const c = MS.ctx; if (MS.active && MS.active.smith && c && c.failMsg) { const m = c.failMsg; c.failMsg = null; MS.fail(m); return; }
  if (MS.active && MS.active.id === 'sm6' && c && c.boss && c.boss.hp > 0 && G.vfx && Math.random() < 0.5) { const b = c.boss, a = Math.random() * TAU, r = U.rand(2, 14); G.vfx.puff('mist', { x: b.x + Math.cos(a) * r, y: W.groundY(b.x, b.z) + U.rand(0.2, 1.4), z: b.z + Math.sin(a) * r, vx: U.rand(-0.3, 0.3), vy: 0.1, vz: U.rand(-0.3, 0.3), life: 3, s0: 2.5, s1: 5, a0: 0.18, a1: 0, c0: 0xdcd8f0, c1: 0xb8b4d0, drag: 1, unlit: true }); } // 公園起霧
  return upd0.apply(this, arguments); };
const blips0 = MS.blips;
MS.blips = function () { const out = blips0.apply(this, arguments), c = MS.ctx; if (MS.active && MS.active.smith && c && c.kid && !c.kid.removed && c.kid.hp > 0) out.push({ x: c.kid.x, z: c.kid.z, color: '#22ebd1', r: 4, edge: true, npc: c.kid }); return out; };

/* 走近鍛刀攤：師父有空的時候敲鐵（火花、叮噹聲），爐火一閃一閃 */
let ht = 0;
G.onTick.push(function smithTick(dt) {
  if (!SM.built) return; const p = P(), d = Math.hypot(p.x - SM.sx, p.z - SM.sz); if (!SM.g) { if (d < 300 && (!G.smithStall || !G.smithStall.prep || G.smithStall.prep())) SM.model(); if (!SM.g) return; } /* 走近時先一格畫一張貼圖，畫完才蓋攤子 */
  if (SM.coalM) { const f = 0.75 + 0.25 * Math.sin(G.t * 7.3) * Math.sin(G.t * 3.1 + 1); const k = 0.8 + 0.3 * f; SM.coalM.color.setRGB(k, k * 0.92, k * 0.85); } /* 炭的顏色在模型裡（每塊不同），這裡只讓亮度一閃一閃 */
  const night = 1 - (G.dayF === undefined ? 1 : G.dayF), fl = 0.85 + 0.15 * Math.sin(G.t * 7.3) * Math.sin(G.t * 3.1 + 1);
  if (SM.lanM) SM.lanM.emissiveIntensity = 0.25 + 0.75 * night;
  if (SM.glowH) SM.glowH.opacity = (0.3 + 0.7 * night) * fl; if (SM.glowL) SM.glowL.opacity = 0.62 * night;
  if (SM.spr) { if (SM.spr[0]) SM.spr[0].material.opacity = 0.15 + 0.75 * night; if (SM.spr[1]) SM.spr[1].material.opacity = 0.9 * night; } if (SM.fire) for (const sp of SM.fire) sp.material.opacity = (0.25 + 0.4 * night) * fl; if (SM.flames) for (const sp of SM.flames) { const k = sp.userData.k, w = 0.5 + 0.5 * Math.sin(G.t * (9 + k * 2.3) + k * 1.7) * Math.sin(G.t * (5.3 + k) + k); sp.scale.set(0.07 + 0.03 * w, 0.1 + 0.12 * w, 1); sp.position.y = 1.12 + 0.05 * w; sp.material.opacity = (0.55 + 0.35 * w) * fl; }
  SM.g.visible = d < 160; if (SM.near) SM.near.visible = d < 45; /* 小東西遠了就不畫 */
  if (d < 28 && !G.busy && !(MS.active && MS.active.smith)) { ht -= dt; if (ht <= 0) { ht = U.rand(1.6, 2.8); hammer(Math.random() < 0.5 ? 2 : 3); } }
});
/* 大地圖：鍛刀攤的「刀」字（接任務的人本來就有，這裡不另外標） */
})();
