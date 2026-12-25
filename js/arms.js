'use strict';
/* 槍的玩法（guns.js 是模型）：
   彈匣與換彈匣（R、打空自動換）、換武器（數字鍵 1～8 選分類、再按同一鍵換下一把、9 換回上一把、Q 輪換、手機的武器選單；滾輪改成拉近拉遠鏡頭）、
   第三人稱後座力與連射散布、每把槍不同的槍聲、狙擊鏡（第一、第三人稱都會換成鏡內視角）、
   會飛的彈體：火箭（尾煙）、榴彈（拋物線）、戰車砲彈（曳光），
   爆炸：閃光、火球、濃煙、地面衝擊波、碎片、焦痕、範圍傷害（人會被炸飛、車會被炸翻起火、自己太近也會受傷），會被通緝。 */
(function () {
const W = G.world, E = G.ent, FX = G.fx, FPV = G.fpv, MD = G.models;
const A = G.arms = { kickP: 0, mag: {}, rl: null, last: 'fist', bloomN: 0, pj: [], booms: 0 };
const P = () => G.player;
const V = new THREE.Vector3();

/* ================= 槍聲（每把不同） ================= */
const SND = {
  pistol: (s, v) => { s.noise(0.16, 0.9 * v, 2200); s.tone(160, 0.08, 0.25 * v, 'square', 60); },
  mpistol: (s, v) => { s.noise(0.09, 0.72 * v, 2700); s.tone(260, 0.045, 0.2 * v, 'square', 100); },
  revolver: (s, v) => { s.noise(0.32, 1.0 * v, 1400); s.tone(118, 0.15, 0.34 * v, 'square', 45); s.tone(2400, 0.28, 0.03 * v, 'sine'); },
  hpistol: (s, v) => { s.noise(0.4, 1.0 * v, 1050); s.tone(82, 0.22, 0.45 * v, 'sawtooth', 30); s.noise(0.05, 0.35 * v, 4000, 'highpass'); },
  smg: (s, v) => { s.noise(0.16, 0.9 * v, 2200); s.tone(220, 0.08, 0.25 * v, 'square', 60); },
  micro: (s, v) => { s.noise(0.065, 0.7 * v, 3100); s.tone(330, 0.04, 0.18 * v, 'square', 130); },
  pdw: (s, v) => { s.noise(0.06, 0.3 * v, 1100, 'bandpass'); s.tone(720, 0.025, 0.05 * v, 'square', 300); s.noise(0.03, 0.16 * v, 5200, 'highpass'); }, // 滅音：「噗」一聲＋槍機聲
  shotgun: (s, v) => { s.noise(0.35, 0.9 * v, 900); s.tone(160, 0.08, 0.25 * v, 'square', 60); },
  dbarrel: (s, v) => { s.noise(0.48, 1.0 * v, 680); s.tone(66, 0.26, 0.5 * v, 'sawtooth', 28); },
  ashotgun: (s, v) => { s.noise(0.3, 0.95 * v, 1000); s.tone(110, 0.12, 0.3 * v, 'square', 40); s.noise(0.04, 0.2 * v, 3500, 'highpass'); },
  rifle: (s, v) => { s.noise(0.2, 1.0 * v, 1800); s.tone(140, 0.1, 0.3 * v, 'square', 50); s.noise(0.05, 0.42 * v, 5200, 'highpass'); },
  sniper: (s, v) => { s.noise(0.6, 1.0 * v, 900); s.tone(58, 0.42, 0.55 * v, 'sawtooth', 24); s.noise(0.08, 0.6 * v, 6000, 'highpass'); setTimeout(() => s.noise(0.8, 0.2 * v, 480), 230); }, // 槍響＋遠處回音
  lmg: (s, v) => { s.noise(0.18, 1.0 * v, 1350); s.tone(118, 0.09, 0.32 * v, 'square', 44); },
  rpg: (s, v) => { s.noise(0.9, 0.85 * v, 700); s.tone(200, 0.5, 0.25 * v, 'sawtooth', 90); s.noise(1.5, 0.35 * v, 2600, 'bandpass'); },
  gl: (s, v) => { s.tone(150, 0.12, 0.6 * v, 'sine', 55); s.noise(0.12, 0.5 * v, 620); },                                                  // 「咚」
  cannon: (s, v) => { s.noise(1.3, 1.0 * v, 380); s.tone(42, 0.9, 0.8 * v, 'sawtooth', 18); s.noise(0.18, 0.9 * v, 3000, 'highpass'); setTimeout(() => s.noise(1.2, 0.3 * v, 300), 260); },
};
const baseShot = Sfx.shot;
Sfx.shot = function (k, v) { const f = SND[k]; if (!f) return baseShot.call(this, k, v); if (!this.ctx) return; f(this, v === undefined ? 1 : v); };
const RS = { // 換彈匣的聲音：彈匣拔出、插入、拉槍機
  out: s => { s.tone(900, 0.03, 0.12, 'square'); s.noise(0.06, 0.16, 3000, 'highpass'); },
  in: s => { s.tone(480, 0.04, 0.2, 'square'); s.noise(0.05, 0.22, 1800); },
  rack: s => { s.noise(0.08, 0.26, 2500, 'bandpass'); setTimeout(() => s.tone(700, 0.04, 0.15, 'square'), 90); },
};

/* ================= 彈匣、換彈匣 ================= */
const cap = id => (WEAPONS[id] && WEAPONS[id].mag) || 1;
function magOf(id) { const p = P(), tot = p.ammo[id] | 0; if (A.mag[id] === undefined || A.mag[id] > tot) A.mag[id] = Math.min(cap(id), tot); return A.mag[id]; }
A.magOf = magOf;
A.ready = function (id) { // 能不能開這一槍（彈匣空了就開始換）
  const p = P(); if (WEAPONS[id] && WEAPONS[id].noMag) return (p.ammo[id] | 0) > 0; /* 火箭筒：不用換彈匣、沒有冷卻，按住連發 */ if (A.rl) return false;
  if (magOf(id) > 0) return true;
  if ((p.ammo[id] | 0) > 0) A.reload(id);
  return false;
};
A.spent = function (id) { if (WEAPONS[id] && WEAPONS[id].noMag) { A.lastNoMag = G.t; return; } A.mag[id] = Math.max(0, magOf(id) - 1); if (A.mag[id] === 0 && (P().ammo[id] | 0) > 0) A.autoRl = 0.22; };
A.reload = function (id) {
  const p = P(); id = id || p.cur; const wd = WEAPONS[id]; if (!wd || wd.melee || wd.noMag || A.rl || p.veh) return false;
  const tot = p.ammo[id] | 0, m = magOf(id); if (tot <= m || m >= cap(id)) return false;
  A.rl = { id, t: 0, dur: wd.rl || 1.5, s: 0 }; return true;
};
A.reloadK = () => A.rl ? Math.sin(Math.min(1, A.rl.t / A.rl.dur) * Math.PI) : 0;
function tickReload(dt) {
  const p = P();
  if (A.autoRl > 0) { A.autoRl -= dt; if (A.autoRl <= 0) A.reload(p.cur); }
  const r = A.rl; if (!r) return;
  if (p.cur !== r.id || p.dead || p.veh) { A.rl = null; return; }
  r.t += dt; const u = r.t / r.dur;
  if (r.s === 0 && u > 0.18) { r.s = 1; if (Sfx.ctx) RS.out(Sfx); }
  if (r.s === 1 && u > 0.62) { r.s = 2; if (Sfx.ctx) RS.in(Sfx); }
  if (r.s === 2 && u > 0.86) { r.s = 3; if (Sfx.ctx) RS.rack(Sfx); }
  if (u >= 1) { A.mag[r.id] = Math.min(cap(r.id), p.ammo[r.id] | 0); A.rl = null; }
}
// 第一人稱：換彈匣時彈匣真的拔下來再插回去；火箭筒發射後前面的彈頭不見，裝填時從前面推回去；開槍時左輪、榴彈轉輪會轉
for (const id in FPV.extra) {
  const build = FPV.extra[id];
  FPV.extra[id] = function (L, i) {
    const info = build(L, i), a0 = info.anim, m = info.mag, m0 = m ? m.position.clone() : null;
    info.anim = function (dt, kick, rk) {
      if (a0) a0(dt, kick, rk);
      const u = A.rl && A.rl.id === id ? A.rl.t / A.rl.dur : -1;
      if (m && id === 'rpg') { const loaded = (WEAPONS.rpg.noMag ? (P().ammo.rpg | 0) > 0 && !(G.t - (A.lastNoMag || -9) < 0.06) : A.mag.rpg === undefined ? (P().ammo.rpg | 0) > 0 : A.mag.rpg > 0) && u < 0; const k2 = u >= 0.35 ? U.clamp((u - 0.35) / 0.5, 0, 1) : 0; m.visible = loaded || k2 > 0; m.position.set(m0.x, m0.y - (1 - k2) * (u >= 0 ? 0.08 : 0), m0.z - (u >= 0 ? (1 - k2) * 0.35 : 0)); }
      else if (m) { const off = u < 0 ? 0 : u < 0.2 ? u / 0.2 : u < 0.55 ? 1 : u < 0.75 ? 1 - (u - 0.55) / 0.2 : 0; m.position.y = m0.y - off * 0.22; m.visible = off < 0.97; }
    };
    return info;
  };
}
const kick0 = FPV.kick; FPV.kick = function () { kick0(); const r = FPV.dbg && FPV.dbg.rig(); if (r && r.gun && r.gun.onShot) r.gun.onShot(); };

/* ================= 後座力、散布 ================= */
A.recoil = function (wd, fp) { if (!fp) A.kickP = Math.min(0.28, A.kickP + (wd.rec || 0.02) * 0.75); };
let lastShot = -9;
A.bloom = function (wd) { // 連射越久越散；右鍵瞄準時集中一點
  A.bloomN = G.t - lastShot < wd.cd * 2.2 ? Math.min(A.bloomN + 1, 10) : 0; lastShot = G.t;
  return (Input.mb[2] ? 0.75 : 1) * (1 + A.bloomN * (wd.auto ? 0.09 : 0.05));
};

/* ================= 換武器 ================= */
A.owned = () => WORDER.filter(w => P().weapons[w]);
A.equip = function (id) {
  const p = P(); if (!p.weapons[id]) return false;
  if (id !== p.cur) { A.last = p.cur; A.rl = null; G.setWeapon(id); Sfx.tone(WEAPONS[id].melee ? 520 : 380, 0.05, 0.12, 'square'); if (!WEAPONS[id].melee) setTimeout(() => Sfx.noise(0.05, 0.18, 2600, 'highpass'), 80); }
  A.showSel(); return true;
};
A.selCat = function (c) {
  const own = A.owned().filter(w => WEAPONS[w].cat === c);
  if (!own.length) { UI.sub('你沒有' + WCAT[c] + (c > 1 ? '（醫院旁邊的黑市有賣）' : '') + '。', 1.6); A.showSel(); return; }
  const i = own.indexOf(P().cur); A.equip(own[(i + 1) % own.length]);
};
A.cycle = function (d) { const own = A.owned(), i = own.indexOf(P().cur); A.equip(own[(i + d + own.length * 4) % own.length]); };
A.keys = function () {
  for (let c = 1; c <= 8; c++) if (Input.hit('Digit' + c) || Input.hit('Numpad' + c)) A.selCat(c);
  if (Input.hit('Digit9') || Input.hit('Numpad9')) { if (P().weapons[A.last] && A.last !== P().cur) A.equip(A.last); }
  if (Input.hit('KeyQ')) A.cycle(1);
  if (Input.hit('KeyR') && !A.reload()) { const p = P(), wd = WEAPONS[p.cur]; if (!wd.melee && (p.ammo[p.cur] | 0) <= magOf(p.cur)) UI.sub((p.ammo[p.cur] | 0) ? '沒有多的彈匣了。' : '沒子彈了！', 1.2); }
};
A.hud = function () {
  const p = P(), wd = WEAPONS[p.cur]; if (wd.melee) return wd.name;
  const tot = p.ammo[p.cur] | 0, m = Math.min(magOf(p.cur), tot);
  if (wd.noMag) return wd.name + '　連發 ' + (G.infAmmo ? '∞' : tot);
  return wd.name + '　' + (A.rl ? '換彈匣…' : m + ' / ' + (G.infAmmo ? '∞' : tot - m)); /* 子彈無限：備用顯示 ∞ */
};

/* ---------- 畫面：換武器時的分類列、手機的武器選單、狙擊鏡 ---------- */
let css = false, selEl = null, selT = 0, pickEl = null, scopeEl = null;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent =
    '#wsel{left:50%;bottom:118px;transform:translateX(-50%);display:flex;gap:4px;opacity:0;transition:opacity .25s;}' +
    '#wsel .c{width:86px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:4px 5px;font-size:11px;line-height:1.35;min-height:46px}' +
    '#wsel .c b{display:block;font-size:12px;color:#ffd24d}#wsel .c i{display:block;font-style:normal;opacity:.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#wsel .c i.on{opacity:1;color:#fff;font-weight:700}#wsel .c.on{border-color:#ffd24d;background:rgba(40,30,0,.7)}#wsel .am{position:absolute;left:0;right:0;top:-22px;text-align:center;font-size:13px;color:#ffe9a8}' +
    '#wpick{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;z-index:30}' +
    '#wpick .bx{background:rgba(18,18,22,.95);border:1px solid #555;border-radius:12px;padding:10px 12px;max-width:94vw;max-height:88vh;overflow:auto}' +
    '#wpick h3{margin:2px 0 8px;font-size:16px}#wpick .row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;align-items:center}#wpick .row span{width:54px;font-size:12px;color:#ffd24d}' +
    '#wpick button{font:inherit;font-size:14px;padding:8px 10px;border-radius:8px;border:1px solid #666;background:#2a2b30;color:#fff;min-width:84px}#wpick button.on{border-color:#ffd24d;background:#4a3d10}' +
    '#wpick button small{display:block;font-size:10px;opacity:.7}#wpick button{position:relative}#wpick button img{display:block;width:78px;height:26px;object-fit:contain;margin:-3px auto 2px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.8))}#wpick button u{display:block;height:25px}' +
    '#wpick button em{position:absolute;right:4px;top:4px;font-style:normal;font-size:10px;line-height:13px;width:13px;text-align:center;font-weight:900;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.45)}' +
    '#scope{position:fixed;inset:0;pointer-events:none;display:none;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 36vmin,rgba(0,0,0,.85) 36.4vmin,#000 37vmin)}' +
    '#scope i{position:absolute;background:rgba(0,0,0,.9)}#scope .h{left:calc(50% - 37vmin);right:calc(50% - 37vmin);top:50%;height:1.5px;margin-top:-.75px}#scope .v{top:calc(50% - 37vmin);bottom:calc(50% - 37vmin);left:50%;width:1.5px;margin-left:-.75px}' +
    '#scope .hb{left:calc(50% - 37vmin);width:22vmin;top:50%;height:5px;margin-top:-2.5px}#scope .hb.r{left:auto;right:calc(50% - 37vmin)}#scope .vb{left:50%;width:5px;margin-left:-2.5px;top:calc(50% + 15vmin);height:22vmin}' +
    '#scope b{position:absolute;width:4px;height:4px;border-radius:50%;background:#000;margin:-2px 0 0 -2px}#scope .rd{position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:#ff2a20}' +
    '#rlbar{left:50%;top:calc(50% + 22px);width:56px;height:4px;margin-left:-28px;background:rgba(0,0,0,.5);border-radius:2px;display:none;overflow:hidden}#rlbar i{display:block;height:100%;width:0;background:#ffd24d}';
  document.head.appendChild(s);
}
A.showSel = function () {
  if (G.touch && G.touch.on) return; // 手機：用武器選單
  addCss();
  if (!selEl) { selEl = document.createElement('div'); selEl.id = 'wsel'; selEl.className = 'ui'; document.body.appendChild(selEl); }
  const p = P(); let h = '';
  for (let c = 1; c <= 8; c++) {
    const ws = WORDER.filter(w => WEAPONS[w].cat === c), own = ws.filter(w => p.weapons[w]), on = WEAPONS[p.cur].cat === c;
    h += '<div class="c' + (on ? ' on' : '') + '"><b>' + c + ' ' + WCAT[c] + '</b>' + (own.length ? own.map(w => '<i class="' + (w === p.cur ? 'on' : '') + '">' + WEAPONS[w].name + '</i>').join('') : '<i>—</i>') + '</div>';
  }
  const wd = WEAPONS[p.cur]; h += '<div class="am">' + (wd.melee ? wd.name : wd.noMag ? wd.name + '　' + wd.ammo + '　連發 ' + (G.infAmmo ? '∞' : p.ammo[p.cur] | 0) : wd.name + '　' + wd.ammo + '　' + Math.min(magOf(p.cur), p.ammo[p.cur] | 0) + ' / ' + (G.infAmmo ? '∞' : p.ammo[p.cur] | 0)) + '　（9：換回上一把）</div>';
  selEl.innerHTML = h; selEl.style.opacity = 1; selT = 2.2;
};
A.pick = function () { // 手機：點「武器」打開選單，直接點要拿哪一把
  addCss();
  if (!pickEl) {
    pickEl = document.createElement('div'); pickEl.id = 'wpick'; document.body.appendChild(pickEl);
    const tap = e => { const b = e.target.closest('button'); e.preventDefault(); e.stopPropagation(); if (!b) { if (e.target === pickEl) A.pick(false); return; }
      if (b.dataset.w) A.equip(b.dataset.w); else if (b.dataset.r) A.reload(); A.pick(false); };
    pickEl.addEventListener('pointerdown', tap);
  }
  if (arguments[0] === false) { pickEl.style.display = 'none'; G.busy = !!(UI.D || UI.M || UI.T); return; }
  let miss = 0; const EQ = G.equip, pic = w => { if (w === 'fist' || !EQ || !EQ.thumb) return ''; const t = EQ.thumb(w); if (!t) miss++; return (t && t !== 'x' ? '<img src="' + t + '">' : '<u></u>') + (EQ.elTag ? EQ.elTag(w) : ''); }; // 小圖跟裝備列同一張；還沒畫好的先空著，畫好再補
  const p = P(); let h = '<div class="bx"><h3>換武器</h3>';
  for (let c = 1; c <= 8; c++) { const own = WORDER.filter(w => WEAPONS[w].cat === c && p.weapons[w]); if (!own.length) continue; h += '<div class="row"><span>' + WCAT[c] + '</span>' + own.map(w => '<button data-w="' + w + '" class="' + (w === p.cur ? 'on' : '') + '">' + pic(w) + WEAPONS[w].name + (WEAPONS[w].melee ? '' : '<small>' + (G.infAmmo ? '∞' : (p.ammo[w] | 0) + ' 發') + '</small>') + '</button>').join('') + '</div>'; }
  h += '<div class="row"><span></span><button data-r="1">換彈匣</button><button>關閉</button></div></div>';
  pickEl.innerHTML = h; pickEl.style.display = 'flex'; G.busy = true; clearTimeout(A._pk); if (miss && (A._pn = (arguments[1] || 0) + 1) < 12) A._pk = setTimeout(() => { if (pickEl.style.display === 'flex') A.pick(true, A._pn); }, 200);
};
A.scoped = function () { const p = P(), wd = WEAPONS[p.cur]; return !!(wd.scope && Input.mb[2] && !p.veh && !p.dead && !G.busy && !A.rl && !p.skip && !p.sit); };
A.adsFov = function () { const p = P(), wd = WEAPONS[p.cur]; return wd.scope && Input.mb[2] && !A.rl ? wd.scope : 0; };
let scWas = false;
function tickScope() {
  const sc = A.scoped();
  if (sc !== scWas) {
    scWas = sc; addCss();
    if (!scopeEl) { scopeEl = document.createElement('div'); scopeEl.id = 'scope'; scopeEl.innerHTML = '<i class="h"></i><i class="v"></i><i class="hb"></i><i class="hb r"></i><i class="vb"></i>' + [-12, -8, -4, 4, 8, 12].map(k => '<b style="left:calc(50% + ' + k + 'vmin);top:50%"></b><b style="left:50%;top:calc(50% + ' + k + 'vmin)"></b>').join('') + '<span class="rd"></span>'; const c = document.getElementById('c'); if (c && c.after) c.after(scopeEl); else document.body.appendChild(scopeEl); }
    scopeEl.style.display = sc ? 'block' : 'none'; FPV.hideVM = sc;
    const p = P(); if (p.h && !(FPV.active && FPV.active())) p.h.g.visible = !sc; // 第三人稱瞄準時鏡頭在眼睛，自己的身體先藏起來
    if (sc) Sfx.noise(0.08, 0.12, 2200, 'bandpass');
  }
}

/* ================= 槍、彈體的「烤好」幾何（地上撿的、黑市牆上的展示） ================= */
const BAKE = {};
function bakeTris(id) {
  if (BAKE[id]) return BAKE[id];
  const info = FPV.gunModel(id), g = info.g; g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), parts = [], box = new THREE.Box3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const skip = new Set(); if (info.flash) info.flash.traverse(o => skip.add(o));
  g.traverse(o => {
    if (!o.isMesh || skip.has(o)) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m), geo = o.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index, mat = o.material;
    let hex = mat.color ? mat.color.getHex() : 0x808080; if (mat.map) hex = mat.bumpMap && mat.bumpMap !== mat.map ? 0x6a4224 : 0x7a4a26; if (mat.transparent) hex = 0x1d2a36;
    const Ps = [], Ns = [], cnt = idx ? idx.count : pos.count;
    for (let i = 0; i < cnt; i++) { const k = idx ? idx.getX(i) : i; v.fromBufferAttribute(pos, k).applyMatrix4(m); n.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); Ps.push(v.x, v.y, v.z); Ns.push(n.x, n.y, n.z); box.expandByPoint(v); }
    parts.push({ Ps, Ns, hex, r: mat.roughness === undefined ? 0.5 : mat.roughness, mt: mat.metalness || 0, em: mat.isMeshBasicMaterial ? 1 : 0 });
  });
  g.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  return (BAKE[id] = { parts, box });
}
A.bakeInto = function (b, id, m) { // 把一把槍（槍的座標）用矩陣 m 加進一個 Batch
  const T = bakeTris(id); b.setM(m);
  for (const q of T.parts) { b.pbr(q.r, q.mt, q.em); const col = Batch.rgb(q.hex), P2 = q.Ps, N2 = q.Ns; for (let i = 0; i < P2.length; i += 9) b.tri([P2[i], P2[i + 1], P2[i + 2]], [P2[i + 3], P2[i + 4], P2[i + 5]], [P2[i + 6], P2[i + 7], P2[i + 8]], [N2[i], N2[i + 1], N2[i + 2]], [N2[i + 3], N2[i + 4], N2[i + 5]], [N2[i + 6], N2[i + 7], N2[i + 8]], col); }
  b.setM(null); b.pbr(0.85, 0, 0); return T.box;
};
A.gunBox = id => bakeTris(id).box;
const baseWG = MD.weaponGeo, WGC = {};
MD.weaponGeo = function (id) { // 新槍掉在地上：用真的模型（橫躺著轉），不是方塊
  if (!FPV.extra[id]) return baseWG(id);
  if (WGC[id]) return WGC[id];
  const c = bakeTris(id).box.getCenter(new THREE.Vector3()), b = new Batch(); A.bakeInto(b, id, new THREE.Matrix4().makeTranslation(-c.x, -c.y - 0.5, -c.z));
  return (WGC[id] = b.geo());
};

/* ================= 特效：火球、煙、衝擊波、碎片、焦痕（實作在 vfx.js：GPU 粒子、貼花、分層爆炸） ================= */
const puff = (kind, o) => G.vfx ? G.vfx.puff(kind, o) : null;
const BT = [];
function fxBoom(x, y, z, R, o) { /* 連發時短時間很多爆炸：後面的粒子減量（畫面不會卡） */ while (BT.length && G.t - BT[0] > 0.6) BT.shift(); BT.push(G.t); if (BT.length > 3) o = Object.assign({}, o, { lite: true }); if (G.vfx) G.vfx.boom(x, y, z, R, o); A.booms++; }
A.fxBoom = fxBoom; A.puff = puff; A.toss = toss;
A.impact = function (x, y, z, wd) { if ((wd.dmg || 0) * (wd.pellets || 1) < 25) return; puff('dust', { x, y, z, vx: U.rand(-0.4, 0.4), vy: U.rand(0.4, 1.2), vz: U.rand(-0.4, 0.4), life: U.rand(0.35, 0.7), s0: 0.25, s1: wd.dmg > 80 ? 1.6 : 0.9, a0: 0.55, a1: 0, c0: 0xb0a690, c1: 0xc8c0b0, drag: 2 }); };

/* ================= 爆炸的傷害：人被炸飛、車被炸翻、會被通緝 ================= */
const TOSS = [];
function toss(v, x, z, k) {
  const dx = v.x - x, dz = v.z - z, d = Math.hypot(dx, dz) + 0.5, big = !!v.spec.big;
  v.toss = { y: v.y, vy: (big ? 2.5 : 5) + (big ? 3 : 8) * k, vx: dx / d * (big ? 1 : 4) * k, vz: dz / d * (big ? 1 : 4) * k, rx: 0, rz: 0, wx: U.rand(-2.6, 2.6) * k * (big ? 0.3 : 1), wz: (Math.random() < 0.5 ? -1 : 1) * U.rand(1.5, 4) * k * (big ? 0.3 : 1), done: false };
  if (!TOSS.includes(v)) TOSS.push(v);
}
function tickToss(dt) {
  for (let i = TOSS.length - 1; i >= 0; i--) {
    const v = TOSS[i], t = v.toss; if (!t || v.removed) { TOSS.splice(i, 1); continue; }
    if (!t.done) {
      t.vy -= 13 * dt; t.y += t.vy * dt; v.x += t.vx * dt; v.z += t.vz * dt; t.rx += t.wx * dt; t.rz += t.wz * dt;
      const gy = W.groundY(v.x, v.z);
      if (t.y <= gy) { t.y = gy; if (t.vy < -2.5) { t.vy *= -0.28; t.vx *= 0.45; t.vz *= 0.45; t.wx *= 0.35; t.wz *= 0.35; Sfx.crash(Sfx.vol(v.x, v.z) * 0.8); FX.part(v.x, gy + 0.3, v.z, 'spark', 8, 4); } else { t.done = true; t.fz = Math.abs(((t.rz % 6.283) + 9.42) % 6.283 - 3.14) < 1.2 ? Math.PI : 0; t.fx = 0; } }
    } else { t.rz += (U.angDiff(t.rz, t.fz) || 0) * Math.min(1, dt * 8); t.rx += (0 - t.rx) * Math.min(1, dt * 8); t.y = W.groundY(v.x, v.z) + (t.fz ? 0.35 : 0); if (Math.abs(U.angDiff(t.rz, t.fz)) < 0.01 && Math.abs(t.rx) < 0.01) { t.rz = t.fz; t.rx = 0; v.toss = t.fz ? t : null; if (!t.fz) TOSS.splice(i, 1); t.fixed = true; } }
    v.y = t.y; v.g.position.set(v.x, t.y, v.z); v.g.rotation.set(t.rx, v.yaw, t.rz);
  }
}
const baseUW = MD.updateWheels; // 被炸飛、翻過來的車：輪子炸掉了，不畫
MD.updateWheels = function (dt) { const hid = []; for (const v of TOSS) if (v.toss && v.g.visible) { v.g.visible = false; hid.push(v); } baseUW.call(this, dt); for (const v of hid) v.g.visible = true; };
/* x,y,z 爆炸中心；R 半徑；D 中心傷害；owner 'player' 表示玩家造成的（會被通緝） */
A.blast = function (x, y, z, R, D, owner, o) {
  o = o || {}; fxBoom(x, y, z, R, o);
  const p = P(), byP = owner === 'player'; let hitN = 0, hitV = 0;
  for (const n of G.npcs.slice()) {
    if (n.hp <= 0 || n.removed || o.skip && o.skip(n)) continue; /* skip：日輪刀打怪物時不炸旁邊的人和車 */
    const dx = n.x - x, dz = n.z - z, big = n.und && n.und.big ? n.und : null, dy = big ? U.clamp(y, n.y, n.y + big.def.H * 0.9) - y /* 很高的怪物：離身體最近的高度算 */ : (n.y + 1) - y, d = big ? Math.hypot(Math.max(0, Math.hypot(dx, dz) - big.rad), dy * 0.8) : Math.hypot(dx, dy * 0.8, dz); if (d > R) continue;
    if (d > R * 0.35 && W.segHit(x, z, n.x, n.z)) continue; // 牆後面擋住了
    const k = 1 - d / R, dd = Math.hypot(dx, dz) + 0.15;
    if (n.type !== 'giver') { n.vx = dx / dd * (5 + 11 * k); n.vz = dz / dd * (5 + 11 * k); n.vy = 4 + 8 * k; n.air = true; n.y += 0.05; }
    E.hurtNPC(n, D * (0.22 + 0.78 * k), byP ? 'player' : null, 'car'); hitN++;
  }
  for (const v of G.vehicles.slice()) {
    if (v.dead || v.removed || v === o.ignore || o.skip && o.skip(v)) continue;
    const d0 = Math.max(0, U.dist(v.x, v.z, x, z) - v.spec.r * 0.9), dy = Math.max(0, y - (v.y + 2.2)), d = Math.hypot(d0, dy); if (d > R + 1) continue;
    const k = 1 - d / (R + 1), arm = v.spec.armor || 1; // 戰車有裝甲
    E.damageVeh(v, D * 1.15 * (0.28 + 0.72 * k) / arm, byP); hitV++;
    const own = v.tow || v;
    if (v.hp <= 0 && !v.dead && !v.tow && k > 0.25 && arm === 1) { E.explode(v); toss(v, x, z, k); }   // 直接命中：當場爆炸、整台翻起來
    else if (!own.ai && own.driver !== 'player' && !v.spec.big && arm === 1 && !v.dead) { v.vdir = Math.atan2(v.x - x, v.z - z); v.speed = 6 * k; v.slideT = 0.5; } // 停著的車被震開
  }
  if (!p.dead && !o.noPlayer) {
    const d = Math.hypot(p.x - x, (p.y + 1) - y, p.z - z);
    if (d < R) { const k = 1 - d / R;
      if (p.veh) G.hurtPlayer(D * 0.45 * k, null);
      else { G.hurtPlayer(D * 0.5 * k, null); if (k > 0.3 && G.throwPlayer && !p.dead) G.throwPlayer((p.x - x) / (d + 0.1), (p.z - z) / (d + 0.1), 6 + 10 * k); } }
  }
  if (byP) G.crime(6, x, z, { loud: true, kind: 'boom' });
  E.panic(x, z, 55, null, 'gun');
  return { npcs: hitN, vehs: hitV };
};

/* ================= 會飛的彈體 ================= */
function tex(draw, n) { const c = document.createElement('canvas'); c.width = c.height = n || 128; draw(c.getContext('2d'), c.width); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; } /* 尾焰的光暈貼圖 */
let PG = null;
function projGeo() {
  if (PG) return PG; const b = n => n;
  const S = o => new THREE.MeshStandardMaterial(o);
  const olive = S({ color: 0x59663f, metalness: 0.3, roughness: 0.5 }), green = S({ color: 0x3d4a2e, metalness: 0.3, roughness: 0.55 }), steel = S({ color: 0x8b8e93, metalness: 0.85, roughness: 0.3 }), brass = S({ color: 0xd2a948, metalness: 0.9, roughness: 0.25 }), dark = S({ color: 0x151515, roughness: 0.6 });
  const glowT = tex((x, n) => { const h = n / 2, g = x.createRadialGradient(h, h, 0, h, h, h); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.3, 'rgba(255,200,90,.85)'); g.addColorStop(1, 'rgba(255,90,10,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); }, 64);
  PG = { olive, green, steel, brass, dark, glowT };
  return PG;
}
const PTPL = {};
function makeProj(kind) { /* 同一種彈體共用一份模型（clone 共用幾何、材質），連發時不會一直建新的幾何 */
  let t = PTPL[kind]; if (!t) { t = PTPL[kind] = buildProj(kind); t.userData.gi = t.userData.glow ? t.children.indexOf(t.userData.glow) : -1; delete t.userData.glow; }
  const g = t.clone(); g.userData.shared = true; g.userData.glow = t.userData.gi >= 0 ? g.children[t.userData.gi] : null; return g;
}
function buildProj(kind) {
  const R = projGeo(), g = new THREE.Group(), M = (geo, m, z) => { const o = new THREE.Mesh(geo, m); o.position.z = z || 0; g.add(o); return o; };
  const cyl = (r0, r1, L, m, z, sg) => { const o = M(new THREE.CylinderGeometry(r1, r0, L, sg || 14), m, z); o.rotation.x = -Math.PI / 2; return o; }; // 沿 -z（往前）
  let glow = null;
  if (kind === 'rocket') { // 火箭：推進段、彈頭、引信、四片尾翼、尾焰
    cyl(0.03, 0.03, 0.26, R.green, 0.13); const ln = new THREE.LatheGeometry([[0.031, 0], [0.046, -0.08], [0.046, -0.14], [0.034, -0.2], [0.018, -0.27], [0.006, -0.292], [0.0001, -0.295]].map(q => new THREE.Vector2(q[0], q[1])), 22); ln.rotateX(-Math.PI / 2); ln.scale(1, 1, -1); M(ln, R.olive, 0);
    cyl(0.005, 0.005, 0.03, R.steel, -0.31, 8);
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.07, 0.09), R.dark); const a = i / 4 * Math.PI * 2; f.position.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.22); f.rotation.z = a + Math.PI / 2; g.add(f); }
    glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: R.glowT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); glow.position.z = 0.32; glow.scale.setScalar(0.7); g.add(glow);
  } else if (kind === 'grenade') { // 40mm 榴彈：彈頭（橄欖綠、黃色帶）＋鋁色彈殼
    const ln = new THREE.LatheGeometry([[0.0205, 0], [0.0205, -0.03], [0.017, -0.045], [0.008, -0.055], [0.0001, -0.057]].map(q => new THREE.Vector2(q[0], q[1])), 18); ln.rotateX(-Math.PI / 2); ln.scale(1, 1, -1); M(ln, R.olive, 0);
    cyl(0.0205, 0.0205, 0.05, R.steel, 0.025);
  } else { // 戰車砲彈：長長的彈體＋曳光
    cyl(0.06, 0.06, 0.5, R.brass, 0.25, 16); const ln = new THREE.LatheGeometry([[0.06, 0], [0.06, -0.08], [0.04, -0.2], [0.012, -0.3], [0.0001, -0.31]].map(q => new THREE.Vector2(q[0], q[1])), 18); ln.rotateX(-Math.PI / 2); ln.scale(1, 1, -1); M(ln, R.dark, 0);
    glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: R.glowT, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); glow.position.z = 0.55; glow.scale.setScalar(1.3); g.add(glow);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  g.userData.glow = glow; return g;
}
/* 發射：從槍口 (mx,my,mz) 飛向準心那條線（相機位置 cp、方向 d）打到的地方 */
A.launch = function (id, mx, my, mz, dx, dy, dz, cp, owner, o) {
  o = o || {}; const wd = o.wd || WEAPONS[id], kind = o.kind || wd.proj, p = P(), ign = o.ignore || (owner === 'player' ? p.veh : null);
  if (owner === 'player' && !p.veh && !(FPV.active && FPV.active()) && !o.wd) { // 第三人稱：火箭筒在右肩上
    const yw = p.yaw; my = p.y + (wd.heavy ? 1.6 : 1.42); mx = p.x + Math.sin(yw) * 0.8 - Math.cos(yw) * 0.18; mz = p.z + Math.cos(yw) * 0.8 + Math.sin(yw) * 0.18;
  }
  let tx = mx + dx * 200, ty = my + dy * 200, tz = mz + dz * 200;
  if (cp) { const h = E.fireRay(cp.x, cp.y, cp.z, dx, dy, dz, 320, (G.cam && G.cam.cur || 3) * 0.9, ign); const t = Math.min(h.t, 320); tx = cp.x + dx * t; ty = cp.y + dy * t; tz = cp.z + dz * t; }
  let ux = tx - mx, uy = ty - my, uz = tz - mz; const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const sp = wd.spread || 0; ux += U.rand(-1, 1) * sp; uy += U.rand(-1, 1) * sp; uz += U.rand(-1, 1) * sp;
  const vel = o.vel || wd.vel || 60, pj = { kind, x: mx, y: my, z: mz, vx: ux * vel, vy: uy * vel, vz: uz * vel, t: 0, owner, ign, R: o.R || wd.blastR || 6, D: o.D || wd.blastD || 150, life: kind === 'grenade' ? 9 : 7, tr: 0, mesh: makeProj(kind) };
  G.scene.add(pj.mesh); orient(pj); A.pj.push(pj);
  if (kind === 'rocket') { // 後方噴焰、煙
    const bx = mx - ux * 1.1, by = my - uy * 1.1, bz = mz - uz * 1.1;
    const rapid = G.t - (A.lastLaunch || -9) < 0.4; A.lastLaunch = G.t; for (let i = 0; i < (rapid ? 3 : 6); i++) puff('smoke', { x: bx, y: by, z: bz, vx: -ux * U.rand(5, 12) + U.rand(-1.5, 1.5), vy: -uy * 6 + U.rand(0, 1.5), vz: -uz * U.rand(5, 12) + U.rand(-1.5, 1.5), drag: 2.4, life: U.rand(1.2, 2.2), s0: 0.5, s1: U.rand(2, 3.2), a0: 0.55, a1: 0, c0: 0xcfc8bc, c1: 0xe0dcd4 });
    puff('fire', { x: bx, y: by, z: bz, vx: -ux * 6, vy: -uy * 6, vz: -uz * 6, drag: 6, life: 0.18, s0: 0.8, s1: 2.2, a0: 1, a1: 0, c0: 0xffffff, c1: 0xff7020 });
  }
  return pj;
};
function orient(pj) { const m = pj.mesh; m.position.set(pj.x, pj.y, pj.z); V.set(pj.x + pj.vx, pj.y + pj.vy, pj.z + pj.vz); m.lookAt(V); m.rotateY(Math.PI); } // lookAt 讓 +z 朝前；模型的前面是 -z
function tickProj(dt) {
  for (let i = A.pj.length - 1; i >= 0; i--) {
    const pj = A.pj[i];
    const gk = pj.kind === 'rocket' ? (pj.t < 1.1 ? 0.9 : 6) : pj.kind === 'grenade' ? 9.8 : 3.2; pj.vy -= gk * dt;
    if (pj.kind === 'rocket' && pj.t < 1.1) { const s = Math.hypot(pj.vx, pj.vy, pj.vz); if (s < 105) { const f = 1 + dt * 0.9; pj.vx *= f; pj.vy *= f; pj.vz *= f; } } // 火箭馬達還在燒：越飛越快
    const nx = pj.x + pj.vx * dt, ny = pj.y + pj.vy * dt, nz = pj.z + pj.vz * dt, sl = Math.hypot(nx - pj.x, ny - pj.y, nz - pj.z) || 1e-6;
    const ddx = (nx - pj.x) / sl, ddy = (ny - pj.y) / sl, ddz = (nz - pj.z) / sl;
    const h = E.fireRay(pj.x, pj.y, pj.z, ddx, ddy, ddz, sl, 0, pj.ign); let ht = h.t < sl ? h.t : Infinity;
    const gy1 = W.groundY(nx, nz); if (ny <= gy1 + 0.04) { const gy0 = W.groundY(pj.x, pj.z), a = pj.y - gy0, b = ny - gy1; ht = Math.min(ht, U.clamp(a / Math.max(1e-6, a - b), 0, 1) * sl); }
    if (pj.owner !== 'player') { const p = P(); if (!p.dead) { const ex = p.x - pj.x, ez = p.z - pj.z, ey = p.y + 1 - pj.y, t = ex * ddx + ey * ddy + ez * ddz; if (t > 0 && t < sl && Math.hypot(ex - ddx * t, ey - ddy * t, ez - ddz * t) < 0.6) ht = Math.min(ht, t); } }
    if (ht < Infinity && pj.t > 0.015) { const t = Math.max(0, ht - 0.25); detonate(pj, pj.x + ddx * t, pj.y + ddy * t, pj.z + ddz * t); A.pj.splice(i, 1); continue; }
    pj.x = nx; pj.y = ny; pj.z = nz; pj.t += dt; orient(pj);
    if (pj.kind === 'rocket') { pj.mesh.rotateZ(pj.t * 14); pj.tr -= dt; if (pj.tr <= 0) { pj.tr = 0.022 * Math.max(1, A.pj.length / 6); /* 連發時天上很多顆：尾煙跟著變稀 */ puff('smoke', { x: pj.x - ddx * 0.45, y: pj.y - ddy * 0.45, z: pj.z - ddz * 0.45, vx: U.rand(-0.3, 0.3), vy: U.rand(0.1, 0.5), vz: U.rand(-0.3, 0.3), drag: 1.5, life: U.rand(1.6, 2.6), s0: 0.35, s1: U.rand(1.6, 2.4), a0: 0.6, a1: 0, c0: 0xd8d2c8, c1: 0xeeebe6, fadeIn: 0.05 }); }
      if (pj.mesh.userData.glow) pj.mesh.userData.glow.scale.setScalar(0.55 + Math.random() * 0.35); }
    else if (pj.kind === 'grenade') { pj.mesh.rotateZ(pj.t * 30); pj.tr -= dt; if (pj.tr <= 0) { pj.tr = 0.05; puff('smoke', { x: pj.x, y: pj.y, z: pj.z, life: 0.6, s0: 0.12, s1: 0.5, a0: 0.35, a1: 0, c0: 0xcfcac2, c1: 0xdedad4, drag: 1 }); } }
    if (pj.t > pj.life) { detonate(pj, pj.x, pj.y, pj.z); A.pj.splice(i, 1); }
  }
}
function detonate(pj, x, y, z) {
  G.scene.remove(pj.mesh); if (!pj.mesh.userData.shared) pj.mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  A.lastBoom = { x, y, z, kind: pj.kind, t: G.t, res: A.blast(x, y, z, pj.R, pj.D, pj.owner, { kind: pj.kind }) };
}

/* ================= 每格更新 ================= */
const baseFxU = FX.update;
FX.update = function (dt) {
  baseFxU.call(this, dt);
  tickReload(dt); tickProj(dt); tickToss(dt); tickScope();
  A.kickP *= Math.exp(-dt * 9); if (A.kickP < 1e-4) A.kickP = 0;
  const p = P(); if (p && A.cur !== p.cur) { if (A.cur && A.cur !== p.cur && P().weapons[A.cur]) A.last = A.cur; A.cur = p.cur; }
  if (selEl && selT > 0) { selT -= dt; if (selT <= 0) selEl.style.opacity = 0; }
  // 換彈匣進度條（準心下面）
  addCss(); let bar = document.getElementById('rlbar'); if (!bar) { bar = document.createElement('div'); bar.id = 'rlbar'; bar.className = 'ui'; bar.innerHTML = '<i></i>'; document.body.appendChild(bar); }
  const on = !!A.rl; if (bar._on !== on) { bar._on = on; bar.style.display = on ? 'block' : 'none'; } if (on) bar.firstChild.style.width = Math.round(A.rl.t / A.rl.dur * 100) + '%';
};
})();
