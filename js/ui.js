'use strict';
/* 介面：HUD、字幕、對話、商店選單、小遊戲、小地圖 */
const UI = {
  el: {}, D: null, M: null, T: null, subT: 0, banT: 0, areaT: 0, lastArea: '', hurtA: 0, fadeA: 0, fadeTo: 0, fadeRate: 1, mapOpen: false, _c: {},
  IDS: ['hud', 'ckD', 'ckT', 'money', 'bank', 'hp', 'armor', 'stars', 'weapon', 'vehhud', 'speed', 'fuel', 'fuelL', 'objective', 'timer', 'area', 'sub', 'prompt', 'banner', 'b1', 'b2',
    'dialog', 'dname', 'dtext', 'dchoices', 'dhint', 'menu', 'timing', 'ttitle', 'tzone', 'tmark', 'minimap', 'bigmap', 'bigc', 'cross', 'hurt', 'fade', 'food', 'energy', 'clean', 'st_food', 'st_energy', 'st_clean', 'callhint', 'tired', 'overlay', 'ovtitle', 'ovsub', 'go', 'gps', 'gpsI', 'gpsM', 'gpsS'],
  init() {
    for (const id of this.IDS) this.el[id] = document.getElementById(id);
    this.mm = this.el.minimap.getContext('2d'); this.bm = this.el.bigc.getContext('2d');
    // 對話、商店、小遊戲都可以直接用手指（或滑鼠）點：點選項＝按數字鍵，點其他地方＝按 E 繼續
    const tap = (el, fn) => el.addEventListener('pointerup', e => { if (e.button > 0) return; e.preventDefault(); fn(e); });
    tap(this.el.dialog, e => { const c = e.target.closest('[data-k]'); if (c) Input.pressed['Digit' + c.dataset.k] = true; else Input.pressed.KeyE = true; });
    tap(this.el.menu, e => { const c = e.target.closest('[data-k]'); if (c) Input.pressed['Digit' + c.dataset.k] = true; else if (e.target.closest('[data-close]')) Input.pressed.KeyQ = true; });
    tap(this.el.timing, () => { Input.pressed.KeyE = true; });
  },
  isTouch() { return !!(G.touch && G.touch.on); },
  set(id, v) { if (this._c[id] !== v) { this._c[id] = v; this.el[id].textContent = v; } },
  show(id, on, mode) { const k = '_d' + id, v = on ? (mode || 'block') : 'none'; if (this._c[k] !== v) { this._c[k] = v; this.el[id].style.display = v; } },
  subH(h) { if (this._c._sh !== h) { this._c._sh = h; document.body.style.setProperty('--subh', h + 'px'); } }, /* 字幕現在多高（沒有字幕是 0）：「[E] …」提示站在字幕上面，兩行、三行都不會被蓋住 */
  sub(text, dur) { if (this.el.sub.textContent !== text || !(this._c._sh > 0)) { this.el.sub.textContent = text; this.subH(text && !(G.touch && G.touch.on) ? this.el.sub.offsetHeight : 0); } this.el.sub.style.opacity = 1; this.subT = dur || 2.5; this.lastSub = text; },
  banner(t1, t2, color, dur) {
    const e = this.el; e.b1.textContent = t1; e.b2.textContent = t2 || ''; e.b1.style.color = color || '#fff';
    e.banner.style.opacity = 1; this.banT = dur || 3; this.lastBanner = t1;
  },
  objective(text) { this.set('objective', text || ''); },
  timer(t) {
    if (t < 0) { this.show('timer', false); return; }
    this.show('timer', true);
    const s = Math.ceil(t); this.set('timer', '⏱ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
    const low = t < 10 ? 'low' : ''; if (this._c._tl !== low) { this._c._tl = low; this.el.timer.className = 'ui ' + low; }
  },
  prompt(text) { if (this._c._p !== text) { this._c._p = text; this.el.prompt.textContent = text; this.el.prompt.style.display = text ? 'block' : 'none'; } },
  hurt() { this.hurtA = 0.7; },
  fade(to, dur) { this.fadeTo = to; this.fadeRate = 1 / Math.max(0.01, dur || 1); },
  closeAll() {
    this.D = null; this.M = null; this.T = null; G.busy = false;
    this.el.dialog.style.display = 'none'; this.el.menu.style.display = 'none'; this.el.timing.style.display = 'none';
  },

  /* ---- 對話 ---- o: {name, lines[], choices[{text, fn}], onEnd} */
  dialog(o) {
    this.M = null; this.el.menu.style.display = 'none';
    this.D = { o, i: 0, t0: G.tickN }; G.busy = true;
    this.el.dialog.style.display = 'block'; this.renderDialog();
  },
  renderDialog() {
    const D = this.D, o = D.o, e = this.el, last = D.i >= o.lines.length - 1;
    e.dname.textContent = o.name || ''; e.dtext.textContent = o.lines[D.i];
    if (last && o.choices) { e.dchoices.innerHTML = o.choices.map((c, k) => '<div data-k="' + (k + 1) + '">' + (this.isTouch() ? '' : '[' + (k + 1) + '] ') + c.text + '</div>').join(''); e.dhint.textContent = this.isTouch() ? '點選一個' : '按數字鍵選擇'; }
    else { e.dchoices.innerHTML = ''; e.dhint.textContent = this.isTouch() ? '點一下繼續' : '[E] 繼續'; }
  },
  closeDialog() { this.D = null; this.el.dialog.style.display = 'none'; G.busy = !!(this.M || this.T); },
  updateDialog() {
    const D = this.D; if (!D) return;
    if (D.t0 === G.tickN) return; // 開啟的那一格不吃按鍵
    const o = D.o, last = D.i >= o.lines.length - 1;
    if (last && o.choices) {
      for (let k = 0; k < o.choices.length; k++) if (Input.hit('Digit' + (k + 1)) || Input.hit('Numpad' + (k + 1))) {
        const c = o.choices[k]; this.closeDialog(); Sfx.click(); if (c.fn) c.fn(); return;
      }
    } else if (Input.hit('KeyE') || Input.hit('Enter') || Input.hit('Space')) {
      Sfx.click();
      if (last) { this.closeDialog(); if (o.onEnd) o.onEnd(); } else { D.i++; this.renderDialog(); }
    }
  },

  /* ---- 選單 ---- o: {title, note, items | ()=>items}；item: {label, price, ok, why, fn, close} */
  menu(o) {
    this.M = { o, t0: G.tickN, items: [] }; G.busy = true;
    this.el.menu.style.display = 'block'; this.renderMenu();
  },
  renderMenu() {
    const M = this.M, o = M.o, p = G.player;
    const items = M.items = (typeof o.items === 'function' ? o.items() : o.items);
    let h = '<h3>' + o.title + '</h3>';
    const note = typeof o.note === 'function' ? o.note() : o.note; if (note) h += '<p>' + note + '</p>';
    items.forEach((it, k) => {
      const dis = it.ok && !it.ok();
      h += '<div class="it' + (dis ? ' dis' : '') + '" data-k="' + (k + 1) + '"><b>[' + (k + 1) + ']</b> ' + it.label + (it.price ? '<span>$' + it.price + '</span>' : '') + '</div>';
    });
    h += '<div class="foot">身上現金 $' + p.money + '　　' + (this.isTouch() ? '<br><b data-close="1">離開</b>' : '<span data-close="1">[Q] 離開</span>') + '</div>';
    this.el.menu.innerHTML = h;
  },
  closeMenu() { this.M = null; this.el.menu.style.display = 'none'; G.busy = !!(this.D || this.T); },
  updateMenu() {
    const M = this.M; if (!M) return;
    if (M.t0 === G.tickN) return;
    if (Input.hit('KeyQ') || Input.hit('Escape') || Input.hit('Backspace')) { this.closeMenu(); return; }
    const items = M.items, p = G.player;
    for (let k = 0; k < items.length && k < 9; k++) if (Input.hit('Digit' + (k + 1)) || Input.hit('Numpad' + (k + 1))) {
      const it = items[k];
      if (it.ok && !it.ok()) { Sfx.click(); this.sub((typeof it.why === 'function' ? it.why() : it.why) || '現在不能選這個。', 1.8); return; }
      if (it.price && p.money < it.price) { Sfx.click(); this.sub('錢不夠！', 1.5); return; }
      if (it.price) { p.money -= it.price; Sfx.cash(); } else Sfx.click();
      const bf = { food: p.food, energy: p.energy, hp: p.hp }; if (it.fn) it.fn(); if (it.price && G.meal) G.meal.bought(it.label, bf); // 買到吃的：拿在手上
      if (this.M === M) { if (it.close) this.closeMenu(); else this.renderMenu(); }
      return;
    }
  },

  /* ---- 時機小遊戲 ---- o: {title, zone:[a,b], speed, onDone(ok)} */
  timing(o) {
    this.M = null; this.el.menu.style.display = 'none';
    this.T = { o, x: 0, dir: 1, t0: G.tickN }; G.busy = true;
    const e = this.el; e.timing.style.display = 'block'; e.ttitle.textContent = o.title; const th = document.getElementById('thint'); if (th) th.textContent = this.isTouch() ? '指針進到綠色區域時點一下' : '指針進到綠色區域時按 [E]';
    e.tzone.style.left = (o.zone[0] * 100) + '%'; e.tzone.style.width = ((o.zone[1] - o.zone[0]) * 100) + '%';
  },
  updateTiming(dt) {
    const T = this.T; if (!T) return;
    T.x += T.dir * T.o.speed * dt; if (T.x > 1) { T.x = 1; T.dir = -1; } else if (T.x < 0) { T.x = 0; T.dir = 1; }
    this.el.tmark.style.left = (T.x * 100) + '%';
    if (T.t0 === G.tickN) return;
    if (Input.hit('KeyE') || Input.hit('Space') || Input.hit('Enter')) {
      const ok = T.x >= T.o.zone[0] && T.x <= T.o.zone[1];
      this.T = null; this.el.timing.style.display = 'none'; G.busy = !!(this.D || this.M);
      T.o.onDone(ok);
    }
  },

  update(dt) {
    this.updateDialog(); this.updateMenu(); this.updateTiming(dt); this.updateGPS();
    const p = G.player, e = this.el, W = G.world;
    this.set('money', '$' + p.money);
    this.set('bank', p.bank > 0 ? 'ATM 存款 $' + p.bank : '');
    const hp = Math.max(0, Math.round(p.hp)), ar = Math.round(p.armor);
    if (this._c._hp !== hp) { this._c._hp = hp; e.hp.style.width = hp + '%'; }
    if (this._c._ar !== ar) { this._c._ar = ar; e.armor.style.width = ar + '%'; }
    let s = ''; for (let i = 0; i < 5; i++) s += i < p.wanted ? '★' : '☆';
    this.set('stars', s);
    const sc = p.wanted > 0 ? (p.seen ? 'on' : 'search') : '';
    if (this._c._sc !== sc) { this._c._sc = sc; e.stars.className = sc; }
    const wd = WEAPONS[p.cur];
    this.set('weapon', G.arms ? G.arms.hud() : wd.name + (wd.melee ? '' : '　' + (G.infAmmo ? '∞' : p.ammo[p.cur] + ' 發'))); // 彈匣 / 備用子彈（guns.js）
    const LF = G.life;
    this.set('ckD', LF.dateStr()); this.set('ckT', LF.tod() + ' ' + LF.hhmm() + ' ' + (G.rain > 0.3 ? '☔' : G.dayF > 0.4 ? '☀' : '🌙')); // 兩段：窄的時候折成兩行，不會被切掉
    for (const k of ['food', 'energy', 'clean']) {
      const v = Math.round(p[k] === undefined ? 100 : p[k]); if (this._c['_' + k] !== v) { this._c['_' + k] = v; e[k].style.width = v + '%'; }
      const low = v < 25 ? 'stat low' : 'stat'; if (this._c['_l' + k] !== low) { this._c['_l' + k] = low; e['st_' + k].className = low; }
    }
    const ta = p.energy !== undefined && p.energy < 25 ? (25 - p.energy) / 25 * 0.75 * (0.8 + 0.2 * Math.sin(G.t * 1.3)) : 0; if (Math.abs((this._c._ta || 0) - ta) > 0.02) { this._c._ta = ta; e.tired.style.opacity = ta; }
    // 報警與出勤提示
    let calling = 0; for (const n of G.npcs) if (n.report && !n.report.inc.done && n.hp > 0) calling++;
    let ch = '';
    if (calling) ch = '📞 有 ' + calling + ' 個目擊者正在報警！（阻止他，或快點離開）';
    else if (p.wanted > 0 && !G.ent.dispatched) ch = '🚓 警察正從分局趕來' + (G.ent.eta ? '（約 ' + Math.max(1, Math.ceil(G.ent.eta - G.t)) + ' 秒）' : '');
    this.set('callhint', ch); const cc = calling ? 'blink' : ''; if (this._c._cc !== cc) { this._c._cc = cc; e.callhint.className = cc; }
    this.show('vehhud', !!p.veh);
    if (p.veh) {
      this.set('speed', String(Math.round(Math.abs(p.veh.speed) * 3.6)));
      this.set('fuelL', p.veh.type === 'ev' ? '電量' : '油量'); const f = Math.round(p.veh.fuel * 100); if (this._c._fu !== f) { this._c._fu = f; e.fuel.style.width = f + '%'; }
    }
    this.show('cross', !(G.arms && G.arms.scoped()) && ((G.fpv && G.fpv.active()) || (!wd.melee && !p.veh && !p.dead) || !!(p.veh && (p.veh.spec.turret || p.veh.spec.heli || p.veh.spec.boat)))); // 狙擊鏡有自己的十字線；開戰車時要看準心
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) { e.sub.style.opacity = 0; this.subH(0); } }
    if (this.banT > 0) { this.banT -= dt; if (this.banT <= 0) e.banner.style.opacity = 0; }
    if (this.hurtA > 0) { this.hurtA = Math.max(0, this.hurtA - dt * 1.4); e.hurt.style.opacity = this.hurtA; }
    if (this.fadeA !== this.fadeTo) {
      const d = this.fadeRate * dt; this.fadeA = this.fadeA < this.fadeTo ? Math.min(this.fadeTo, this.fadeA + d) : Math.max(this.fadeTo, this.fadeA - d);
      e.fade.style.opacity = this.fadeA;
    }
    const an = W.areaName(p.x, p.z);
    if (an !== this.lastArea) { this.lastArea = an; e.area.textContent = an; e.area.style.opacity = 1; this.areaT = 3.5; }
    if (this.areaT > 0) { this.areaT -= dt; if (this.areaT <= 0) e.area.style.opacity = 0; }
    if (this.isTouch()) this.placeNotes(dt);
  },
  /* 手機：地名放左邊（小地圖、任務文字下面），字幕、大標題放在畫面上方沒有東西的地方（地平線以上）。主角在中間偏下、路人和任務人物在地平線以下、按鈕在右下角，都不會被蓋到。
     上方的按鈕、狀態欄、導航、任務文字、裝備欄各種尺寸排法不同，所以量出它們現在的位置再往下找空位 */
  markBoxes() { // 站在附近的人頭上那個任務標記（「！」和幾公尺）在畫面上佔的地方
    const p = G.player, c = G.camera, R = []; if (!c || !G.marks) return R; const v = this._mv || (this._mv = new THREE.Vector3());
    for (const q of G.marks.all || []) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 90) continue; v.set(q.x, (p.y || 0) + 2.7, q.z).project(c); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue; const X = (v.x + 1) / 2 * innerWidth, Y = (1 - v.y) / 2 * innerHeight; R.push({ left: X - 26, right: X + 26, top: Y - 34, bottom: Y + 12 }); }
    return R;
  },
  placeNotes(dt) {
    this.noteT = (this.noteT || 0) - dt; const e = this.el, on = this.subT > 0 || this.areaT > 0 || this.banT > 0; if (!on) return; const key = e.sub.textContent + '|' + e.b1.textContent + '|' + e.area.textContent + '|' + (this.subT > 0) + (this.areaT > 0) + (this.banT > 0) + innerWidth + (G.undead && G.undead.barOn ? 'b' : '') + e.banner.className;
    if (this.noteT > 0 && key === this._nk) return; this.noteT = 0.25; this._nn = key !== this._nk ? 0 : (this._nn || 0) + 1; if (this._nn < 4 || !this._mb || !this._mb.length) { /* 剛開場鏡頭還在動、標記還沒出來：第一秒多看幾次，沒看到標記就繼續看 */ this._mb = this.markBoxes(); /* 直拿的手機：字幕一長就會從左到右蓋住任務標記，改成只佔標記旁邊那一塊、折成兩行 */ const s = e.sub.style; s.maxWidth = s.left = ''; if (innerWidth < innerHeight && !e.sub.classList.contains('undh')) for (const m of this._mb) { const x = (m.left + m.right) / 2, wd = innerWidth; if (m.bottom < 200 || m.top > innerHeight * 0.55) continue; if (x > wd * 0.62) { s.maxWidth = (m.left - 14) + 'px'; s.left = (m.left / 2 + 1) + 'px'; m.bottom += 60; break; } if (x < wd * 0.38) { s.maxWidth = (wd - m.right - 14) + 'px'; s.left = ((m.right + wd) / 2 - 1) + 'px'; m.bottom += 60; break; } } } this._nk = key; // 任務標記只在字幕換的那一刻看一次：標記會跟著人走，每次都算字幕會跳來跳去
    const box = this._mb.slice(), add = el => { if (!el || (el.classList.contains('eq') && document.body.classList.contains('ckpit'))) return; /* 駕駛座看不到裝備欄 */ const s = el.style; if (s.display === 'none' || s.opacity === '0') return; const r = el.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && r.top < innerHeight * 0.6) box.push(r); };
    for (const id of ['hud', 'gps', 'mapwrap', 'callhint', 'timer', 'undbar']) add(e[id] || document.getElementById(id)); if (e.objective.textContent) add(e.objective); for (const b of document.querySelectorAll('.tc-top button, #eqbar .eq')) add(b);
    const put = (el, top, show) => { if (!show) return; const r = el.getBoundingClientRect(), x0 = r.left, x1 = r.right, h = r.height; let y = top; for (let k = 0; k < 12; k++) { const hit = box.find(q => q.left < x1 && q.right > x0 && q.top < y + h + 2 && q.bottom > y - 2); if (!hit) break; y = hit.bottom + 4; } el.style.top = Math.round(y) + 'px'; box.push({ left: x0, right: x1, top: y, bottom: y + h }); };
    put(e.area, 142, this.areaT > 0 || +getComputedStyle(e.area).opacity > 0.08); /* 淡出中的地名也算，字幕不會疊上去 */ put(e.sub, 40, this.subT > 0); put(e.banner, 40, this.banT > 0); // 左邊的地名先，再來字幕，大標題排在字幕下面
  },

  /* ---- 地圖 ---- */
  /* 大地圖放大到多少才畫這個地點：拉遠只留重要的（醫院、加油站；車站、分局在下面另外畫），中等看得到主要商店，小攤販、廁所、水龍頭放大才出現 */
  shopAt(s) { return s.noBig ? 1.2 : s.id === 'toilet' ? 0.75 : s.small || s.stall ? 0.6 : s.id === 'hospital' || s.id === 'gas' ? 0 : s.id === 'home' ? 0.1 : 0.2; },
  arrow(c, X, Y, yaw, size) {
    const fx = Math.sin(yaw), fy = Math.cos(yaw);
    c.beginPath(); c.moveTo(X + fx * size, Y + fy * size);
    c.lineTo(X - fx * size * 0.7 - fy * size * 0.65, Y - fy * size * 0.7 + fx * size * 0.65);
    c.lineTo(X - fx * size * 0.25, Y - fy * size * 0.25);
    c.lineTo(X - fx * size * 0.7 + fy * size * 0.65, Y - fy * size * 0.7 - fx * size * 0.65);
    c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.5; c.stroke();
  },
  /* 小地圖：真實中壢的路網，北朝上；開車越快看得越遠。黃線是導航路線 */
  drawMaps() {
    const W = G.world, p = G.player, MS = G.missions; if (!W.drawMini || !this.mm) return;
    const c = this.mm, S = 210, H = S / 2, pulse = 1 + Math.sin(performance.now() / 180) * 0.25;
    const want = p.veh ? U.clamp(150 + Math.abs(p.veh.speed) * 7, 150, 330) : 115; this.mmR = this.mmR ? U.lerp(this.mmR, want, 0.03) : want;
    const R = this.mmR, sc = S / (R * 2);
    c.fillStyle = '#1d2024'; c.fillRect(0, 0, S, S);
    W.drawMini(c, p.x, p.z, R, S);
    const toPx = (x, z) => [H + (x - p.x) * sc, H + (z - p.z) * sc], MK = G.marks, HM = G.hwmap;
    if (HM) HM.mini(c, toPx, S, sc); // 國道：粗線畫在所有道路上面（hwmap.js）
    if (G.nav && G.nav.route) G.nav.drawRoute(c, toPx, 4.5);
    const B = (x, z, color, r, ch, edge) => {
      let dx = (x - p.x) * sc, dy = (z - p.z) * sc; const d = Math.hypot(dx, dy), lim = H - 9;
      if (d > lim) { if (!edge) return; dx *= lim / d; dy *= lim / d; }
      const X = H + dx, Y = H + dy;
      c.fillStyle = color; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 1; c.stroke();
      if (ch) { c.fillStyle = '#000'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, X, Y + 0.5); }
    };
    if (p.wanted > 0 && !p.seen && p.lastSeen) { // 警方搜索範圍
      c.beginPath(); c.arc(H + (p.lastSeen.x - p.x) * sc, H + (p.lastSeen.z - p.z) * sc, G.ent.searchRadius() * sc, 0, 7);
      c.fillStyle = 'rgba(255,60,60,.16)'; c.fill(); c.strokeStyle = 'rgba(255,80,80,.85)'; c.lineWidth = 2; c.stroke();
    }
    const FR = { eatery: 1, breakfast: 1, drinks: 1, grocery: 1, cvs: 1 };
    for (const r of W.rooms) if (FR[r.type]) B(r.x, r.z, '#ffb347', 2.6, null, false); // 吃的店（橘色小點）
    for (const s of W.shops) if (!s.noMarker || s.room || s.stall || s.mini) B(s.x, s.z, s.color, s.stall ? 3 : s.small ? 4 : 7, s.small || s.stall ? null : s.icon, false);
    for (const f of G.mapMarks) f(c, toPx, { mini: true, S, sc, pulse, mark: B }); // 後來加的系統要畫在地圖上的標示
    if (HM) HM.miniIcons(c, toPx, S); // 匝道入口；附近沒有的話，邊緣有箭頭指向最近的入口
    if (G.waypoint) B(G.waypoint.x, G.waypoint.z, '#7dd3ff', 6 * pulse, '★', true);
    if (Math.floor(performance.now() / 300) % 2) for (const n of G.npcs) if (n.report && !n.report.inc.done && n.hp > 0) B(n.x, n.z, '#ff3030', 4, null, true); // 正在報警的人
    for (const b of MS.blips()) if (!MK || !(b.npc || (b.pulse && MK.covers(b.x, b.z)))) B(b.x, b.z, b.color, b.r * (b.pulse ? pulse : 1), b.ch || null, b.edge);
    if (MK) MK.mini(c, toPx, S); // 可接任務的人、任務要找的人、敵人（marks.js）
    if (p.wanted > 0) {
      const fl = Math.floor(performance.now() / 250) % 2 ? '#ff4040' : '#4080ff';
      for (const v of G.vehicles) if (v.police && v.ai && v.ai.police && !v.dead) B(v.x, v.z, fl, 5, null, false);
      for (const n of G.npcs) if (n.type === 'cop' && n.hp > 0 && n.state === 'fight') B(n.x, n.z, '#4080ff', 3.5, null, false);
    }
    c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.arc(H, 12, 9, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', H, 12.5);
    this.arrow(c, H, H, p.veh ? p.veh.yaw : p.yaw, 8);
    if (this.mapOpen) this.drawBig();
  },
  /* 畫面上方的導航提示：下一個轉彎、路名、剩多遠 */
  updateGPS() {
    const N = G.nav && G.nav.info, el = this.el.gps; if (!el) return;
    if (!N || G.busy) { this.show('gps', false); return; }
    this.show('gps', true, 'flex');
    const fmt = d => d >= 1000 ? (d / 1000).toFixed(1) + ' 公里' : Math.max(5, Math.round(d / 5) * 5) + ' 公尺';
    const ICON = { '左轉': '↰', '右轉': '↱', '左前方': '↖', '右前方': '↗', '迴轉': '↶' };
    let icon = '↑', main, sub;
    if (N.left < 30) { icon = '◎'; main = '快到了'; sub = N.name || ''; }
    else if (N.turn && N.d < 400) { icon = ICON[N.turn] || '↑'; main = fmt(N.d) + '後 ' + N.turn; sub = N.road ? '進入 ' + N.road : ''; }
    else { main = (N.cur ? '沿 ' + N.cur + ' ' : '') + '直走 ' + fmt(N.turn ? N.d : N.left); sub = N.turn ? '然後' + N.turn + (N.road ? '進入 ' + N.road : '') : ''; }
    this.set('gpsI', icon); this.set('gpsM', main); this.set('gpsS', (sub ? sub + '　' : '') + '｜目的地 ' + fmt(N.left));
  },
  /* 大地圖的字：畫布 760 像素，手機上縮成一半寬，字要放大才看得清楚 */
  bigFs() { const cv = this.el.bigc, w = cv.clientWidth || cv.width; return U.clamp(cv.width / w, 1, 1.9); },
  bigK() { const fs = this.bigFs(); return fs > 1.3 ? fs : 1; }, /* 手機的大地圖顯示得比畫布小很多：固定大小的字、圖示要照比例放大；電腦不變 */
  bigMin() { const b = G.world.bounds; return Math.min(0.05, this.el.bigc.width * 0.96 / Math.max(b[2] - b[0], b[3] - b[1])); }, /* 縮到最小：剛好看得到整張地圖 */
  mapHit(occ, x, y, w, h) { for (const o of occ) if (x < o[0] + o[2] && x + w > o[0] && y < o[1] + o[3] && y + h > o[1]) return true; return false; },
  /* 在 (X,Y) 旁邊放一個標籤：下、上、右、左、四個角、再遠一點，挑第一個不會壓到別的字的位置；都壓到就不畫（must：還是畫在下面）。回傳位置 */
  mapLabel(c, o, X, Y, gap, text, s) {
    c.save(); c.font = '800 ' + s.size + 'px ' + G.world.FONT; const w = c.measureText(text).width + s.size * 0.8, h = s.size * 1.45, S = o.S; let at = null;
    for (const k of s.must || s.wide ? [1, 1.7, 2.6, 3.8, 5.2] : [1, 1.7, 2.6]) { const g = gap * k; for (const q of [[-w / 2, g], [-w / 2, -g - h], [g, -h / 2], [-g - w, -h / 2], [g * 0.7, g * 0.7], [-g * 0.7 - w, g * 0.7], [g * 0.7, -g * 0.7 - h], [-g * 0.7 - w, -g * 0.7 - h]]) { const x = X + q[0], y = Y + q[1]; if (x < 3 || y < 3 || x + w > S - 3 || y + h > S - 3 || this.mapHit(o.occ, x - 1, y - 1, w + 2, h + 2)) continue; at = [x, y, w, h]; break; } if (at) break; }
    if (!at) { if (!s.must) { c.restore(); return null; } at = [U.clamp(X - w / 2, 3, S - w - 3), U.clamp(Y + gap, 3, S - h - 3), w, h]; }
    o.occ.push(at); const [x, y] = at, r = h * 0.28; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    c.fillStyle = s.bg; c.fill(); if (s.border) { c.strokeStyle = s.border; c.lineWidth = Math.max(1, s.size * 0.09); c.stroke(); } c.fillStyle = s.color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x + w / 2, y + h / 2 + 0.5); c.restore(); return at;
  },
  /* 大地圖上點一下：點到匝道入口、任務人物就設在他身上；點在國道的線上就導航到最近的入口；其他地方照點的位置 */
  pickMap(X, Y, w) {
    const HM = G.hwmap, MK = G.marks, fs = this.bigFs(), q = HM && HM.hit(X, Y, w.x, w.z, fs); if (q) return HM.go(q);
    const m = MK && MK.hit(X, Y, fs); if (m) { if (m.grp) UI.sub('這裡有 ' + m.grp + ' 個人可以接任務，先導航到最近的【' + m.name + '】。把地圖放大可以選別人。', 5); return (G.waypoint = m); }
    const bk = G.boat && G.boat.hit(X, Y, fs); if (bk) return G.boat.go(bk); // 快艇碼頭
    const l = HM && this.bv.s >= 0.12 && HM.onLine(w.x, w.z); if (l) { HM.go(l); UI.sub('國道要從匝道口開上去：先導航到最近的入口【' + l.ic + ' ' + l.dir + '】', 5); return G.waypoint; }
    return (G.waypoint = { x: w.x, z: w.z, name: G.world.areaName(w.x, w.z) });
  },
  /* 大地圖：中壢、桃園、八德、龍潭、平鎮。滾輪縮放、拖曳移動、左鍵點一下設導航點、右鍵清除 */
  toggleMap(force) {
    this.mapOpen = force === undefined ? !this.mapOpen : force;
    this.el.bigmap.style.display = this.mapOpen ? 'block' : 'none';
    const p = G.player;
    if (this.mapOpen) {
      this.bv = { cx: p.x, cz: p.z, s: 0.3 };
      if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
      if (!this._bigInit) this.initBig();
    } else { G.world.dropMapCache(); if (G.lock && G.started && !G.paused) G.lock(); }
  },
  initBig() {
    this._bigInit = true; const cv = this.el.bigc, V = () => this.bv;
    const toW = (ev) => { const r = cv.getBoundingClientRect(), k = cv.width / r.width, X = (ev.clientX - r.left) * k, Y = (ev.clientY - r.top) * k, v = V(); return { x: v.cx + (X - cv.width / 2) / v.s, z: v.cz + (Y - cv.height / 2) / v.s }; };
    const zoomAt = (cxp, cyp, f) => { const v = V(), a = toW({ clientX: cxp, clientY: cyp }); v.s = U.clamp(v.s * f, this.bigMin(), 3); const b = toW({ clientX: cxp, clientY: cyp }); v.cx += a.x - b.x; v.cz += a.z - b.z; };
    cv.addEventListener('wheel', ev => { ev.preventDefault(); zoomAt(ev.clientX, ev.clientY, ev.deltaY < 0 ? 1.25 : 0.8); }, { passive: false });
    const pts = new Map(); let drag = null, pinch = 0;
    cv.addEventListener('pointerdown', ev => { ev.preventDefault(); try { cv.setPointerCapture(ev.pointerId); } catch (er) { /* ignore */ } pts.set(ev.pointerId, [ev.clientX, ev.clientY]); if (pts.size === 1) drag = { x: ev.clientX, y: ev.clientY, moved: 0, btn: ev.button }; else { drag = null; const q = [...pts.values()]; pinch = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]); } });
    cv.addEventListener('pointermove', ev => {
      if (!this.mapOpen || !pts.has(ev.pointerId)) return; pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (pts.size >= 2) { const q = [...pts.values()], d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]); if (pinch > 0) zoomAt((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, d / pinch); pinch = d; return; }
      if (!drag) return; const r = cv.getBoundingClientRect(), k = cv.width / r.width, v = V(); const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); v.cx -= dx * k / v.s; v.cz -= dy * k / v.s; drag.x = ev.clientX; drag.y = ev.clientY;
    });
    const end = ev => {
      pts.delete(ev.pointerId); if (pts.size < 2) pinch = 0;
      if (!drag || !this.mapOpen) { drag = null; return; }
      if (drag.moved < 8) { if (drag.btn === 2) G.waypoint = null; else { const w = toW(ev), v = V(); this.pickMap(cv.width / 2 + (w.x - v.cx) * v.s, cv.height / 2 + (w.z - v.cz) * v.s, w); Sfx.tone && Sfx.tone(660, 0.08, 0.15, 'sine'); } }
      drag = null;
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', ev => { pts.delete(ev.pointerId); drag = null; pinch = 0; });
    cv.addEventListener('contextmenu', ev => ev.preventDefault());
    for (const b of document.querySelectorAll('[data-bm]')) b.addEventListener('pointerup', ev => { ev.preventDefault(); ev.stopPropagation(); const v = V(), r = cv.getBoundingClientRect(), k = b.dataset.bm;
      if (k === 'close') this.toggleMap(false); else if (k === 'in') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.5); else if (k === 'out') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 0.67);
      else if (k === 'me') { v.cx = G.player.x; v.cz = G.player.z; } else if (k === 'clear') { G.waypoint = null; this.sub('已清除導航點', 1.5); } });
  },
  drawBig() {
    const W = G.world, p = G.player, MS = G.missions, b = this.bm, cv = this.el.bigc, S = cv.width, v = this.bv, pulse = 1 + Math.sin(performance.now() / 180) * 0.25;
    v.s = Math.max(v.s, this.bigMin()); const fs = this.bigFs(), lk = this.bigK(), es = v.s / lk, F13 = 'bold ' + 13 * lk + 'px ' + W.FONT; // lk：手機上字和圖示放大幾倍；es：換算成電腦畫面的比例（決定哪些東西要標）
    const bts = []; if (G.touch && G.touch.on) { const r0 = cv.getBoundingClientRect(), k = S / (r0.width || S); for (const e of document.querySelectorAll('.bm-btns button')) { const r = e.getBoundingClientRect(); if (r.width) bts.push([(r.left - r0.left) * k, (r.top - r0.top) * k, r.width * k, r.height * k]); } } // 手機右邊那排按鈕：字和地圖都不要跑到底下
    const rIn = bts.length ? U.clamp(S - Math.min(...bts.map(q => q[0])) + 4, 0, S * 0.35) : 0; // 右邊被按鈕佔掉多寬
    const bb = W.bounds, hw = (bb[2] - bb[0]) / 2, mg = Math.max(0, S / 2 / v.s - 600), mx = Math.min(mg, hw), mz = Math.min(mg, (bb[3] - bb[1]) / 2), full = mx / hw; v.cx = U.clamp(v.cx, bb[0] + mx + full * rIn / 2 / v.s, bb[2] - mx + (1 - full / 2) * rIn / v.s); v.cz = U.clamp(v.cz, bb[1] + mz, bb[3] - mz); // 縮到最小時整張地圖在正中間（手機是按鈕左邊那一塊的正中間）
    const toPx = (x, z) => [S / 2 + (x - v.cx) * v.s, S / 2 + (z - v.cz) * v.s];
    b.fillStyle = '#1d2024'; b.fillRect(0, 0, S, S);
    if (v.s < 0.55) { // 遠看：整區縮圖
      W.drawFar(b, v.cx, v.cz, v.s, S);
    } else { // 近看：每 256 公尺一塊的細圖
      b.save(); b.translate(S / 2, S / 2); b.scale(v.s, v.s); b.translate(-v.cx, -v.cz);
      const T = W.TILE, r = S / 2 / v.s;
      for (let i = Math.floor((v.cx - r) / T); i <= Math.floor((v.cx + r) / T); i++) for (let j = Math.floor((v.cz - r) / T); j <= Math.floor((v.cz + r) / T); j++) b.drawImage(W.mapTile(i, j), i * T, j * T, T + 0.5, T + 0.5);
      b.restore();
    }
    const HM = G.hwmap, MK = G.marks, vr = S / 2 / v.s, mo = { mini: false, S, sc: v.s, fs, k: lk, far: v.s / fs < 0.0215, occ: bts.concat([[0, S - (lk > 1 ? 32 : 26), lk > 1 ? 430 : 340, 40], [S - 190, S - (lk > 1 ? 46 : 34), 190, 50]]), x0: v.cx - vr, z0: v.cz - vr, x1: v.cx + vr, z1: v.cz + vr }; // occ：已經有字的地方，後面的標籤會避開。far：縮得很小（手機看整個五區），只留圖示和區名
    mo.grp = mo.far || es < 0.045; // 接任務的人擠在一起時合成一個
    mo.under = (x, y) => bts.some(q => x > q[0] - 7 * lk && x < q[0] + q[2] + 7 * lk && y > q[1] - 7 * lk && y < q[1] + q[3] + 7 * lk); // 剛好在手機按鈕底下的圖示不畫（地圖拖一下就出來）
    this.bigO = mo; mo.toPx = toPx; mo.rIn = rIn; if (HM) HM.lines(b, toPx, Object.assign({ min: 5.5 * Math.sqrt(fs), rmin: 2.6 * Math.sqrt(fs) }, mo));
    if (G.nav && G.nav.route) G.nav.drawRoute(b, toPx, 4 * Math.sqrt(fs));
    b.font = F13; b.textAlign = 'center'; b.textBaseline = 'middle';
    // 地名：地標
    if (HM) HM.prep(toPx, mo); // 國道入口的圖示先佔位子，後面的名字都會避開
    const pp = toPx(p.x, p.z), hm = W.anchors.home; mo.occ.push([pp[0] - 12 * lk, pp[1] - 12 * lk, 24 * lk, 24 * lk]); for (const k of ['station', 'nlStation', 'tyStation'].concat(hm && es >= this.shopAt({ id: 'home' }) ? ['home'] : [])) { const a = W.anchors[k]; if (a) { const q = toPx(a.cx !== undefined ? a.cx : a.x, a.cz !== undefined ? a.cz : a.z); mo.occ.push([q[0] - 9 * lk, q[1] - 9 * lk, 18 * lk, 18 * lk]); } }
    const shopB = []; if (!mo.far) for (const s of W.shops) if (!s.room && !s.noBig && this.shopAt(s) <= 0.2 && es >= this.shopAt(s)) { const q = toPx(s.x, s.z); if (q[0] > -10 && q[1] > -10 && q[0] < S + 10 && q[1] < S + 10) shopB.push([q[0] - 8 * lk, q[1] - 8 * lk, 16 * lk, 16 * lk]); }
    mo.occ.push(...shopB); mo.shopB = shopB; const labs = mo.labs = []; // 加油站、醫院、廟這些店的圖示：名字不要寫在上面
    mo.occ.push(...W.placeBoxes(toPx, mo)); // 大大的區名：避開國道入口、車站、自己的位置
    if (MK) MK.prep(toPx, mo); // 接任務的人的圖示先排好，車站、地標的名字才不會被蓋住
    // 重要的（車站、醫院、分局、加油站）有圖示、名字寫在圖示下面，先排；其他地標跟別人擠在一起時就先不寫，放大才出現
    const ov = R => mo.occ.some(o => o[0] < R[0] + R[2] && o[0] + o[2] > R[0] && o[1] < R[1] + R[3] && o[1] + o[3] > R[1]);
    const ST = ['站', '#9fdcff'], PO = ['警', '#7fb0ff'], AI = { station: ST, nlStation: ST, tyStation: ST, hospital: null, tyHosp: null, ltHosp: null, pzHosp: null, police: PO, pzPolice: PO, gas: null }, AK = Object.keys(AI).filter(k => W.anchors[k]), icons = [];
    for (const k of AK.concat(Object.keys(W.anchors).filter(k => !(k in AI)))) {
      const a = W.anchors[k], im = k in AI; if (!a || (!a.label && !im)) continue; const q = toPx(im && a.cx !== undefined ? a.cx : a.x, im && a.cz !== undefined ? a.cz : a.z); if (q[0] < -40 || q[1] < -20 || q[0] > S + 40 || q[1] > S + 20) continue;
      if (im && !(mo.far && AI[k] !== ST)) { mo.occ.push([q[0] - 9 * lk, q[1] - 9 * lk, 18 * lk, 18 * lk]); if (AI[k] && !mo.under(...q)) icons.push([q, AI[k]]); }
      if (!a.label || !W.labelOk(k, a, es) || (mo.far && AI[k] !== ST)) continue; /* 縮到很小只留區名和車站 */ const w = b.measureText(a.label).width + 8 * lk, g = w / 2 + 14 * lk, at = im || (a.icon && es >= 0.2) ? [[0, 19], [0, -19], [g, 0], [-g, 0], [0, 34], [0, -34], [g + 14 * lk, 16], [0, 50]] : [[0, 0], [0, 19], [0, -19]]; let R = null; // 重要的：圖示下面放不下就換上面、旁邊
      for (const [dx, dy] of at) { const T = [q[0] + dx - w / 2, q[1] + dy * lk - 9 * lk, w, 18 * lk]; if (T[0] > 2 && T[1] > 2 && T[0] + w < S - 2 && T[1] + T[3] < S - 2 && !ov(T)) { R = T; break; } } /* 會被地圖邊緣切掉的就不寫 */ if (!R) continue;
      mo.occ.push(R); labs.push(R); b.fillStyle = 'rgba(0,0,0,.65)'; b.fillRect(...R); b.fillStyle = '#fff'; b.fillText(a.label, R[0] + w / 2, R[1] + 10 * lk);
    }
    // 近看時標主要路名
    if (v.s >= 0.55) { b.font = 11 * lk + 'px ' + W.FONT; const seen = new Set(), rn = [], rh = 14 * lk; for (const r of W.roads) { if (r.c > 5 || r.c <= 2 || r.n < 0 || r.tu) continue; const nmx = W.name(r.n); if (seen.has(nmx)) continue; const m = Math.floor(r.p.length / 4) * 2, q = toPx(r.p[m], r.p[m + 1]); if (q[0] < 20 || q[1] < 20 || q[0] > S - 20 || q[1] > S - 20) continue; const w = b.measureText(nmx).width + 6 * lk, R = [q[0] - w / 2, q[1] - rh / 2, w, rh]; if (this.mapHit(rn, ...R) || this.mapHit(mo.occ, ...R)) continue; /* 跟別的字疊在一起就換這條路的下一段 */ rn.push(R); seen.add(nmx); b.fillStyle = 'rgba(20,20,20,.7)'; b.fillRect(...R); b.fillStyle = '#e8e8e8'; b.fillText(nmx, q[0], q[1] + 1); } b.font = F13; }
    const hid = (q, r) => (mo.jobs || []).some(a => !a.en && Math.hypot(a.X - q[0], a.Y - q[1]) < a.r + r - 4 * lk); // 會被任務人物的圖示蓋掉一塊的小圖示：先不畫，放大才出現
    const BB = (x, z, color, r0, ch) => { const r = (ch ? Math.max(r0, 7.5) : r0) * lk; // 有字的至少比字大一圈，才看得到底色
      const q = toPx(x, z); if (q[0] < -10 || q[1] < -10 || q[0] > S + 10 || q[1] > S + 10 || mo.under(...q)) return;
      b.fillStyle = color; b.beginPath(); b.arc(q[0], q[1], r, 0, 7); b.fill(); b.strokeStyle = '#000'; b.lineWidth = 1; b.stroke();
      if (ch) { b.fillStyle = '#000'; b.font = 'bold ' + 11 * lk + 'px sans-serif'; b.fillText(ch, q[0], q[1] + 0.5); b.font = F13; }
    };
    if (!mo.far) for (const s of W.shops) if (!s.room && es >= this.shopAt(s) && !hid(toPx(s.x, s.z), (s.noBig ? 4 : 8) * lk) && !icons.some(([o]) => { const t = toPx(s.x, s.z); return Math.hypot(o[0] - t[0], o[1] - t[1]) < 13 * lk; })) BB(s.x, s.z, s.color, s.noBig ? 4 : 8, s.noBig ? null : s.icon); // 攤販、廁所、水龍頭太多，放大才畫
    for (const [q, i] of icons) { if (hid(q, 9 * lk)) continue; b.fillStyle = i[1]; b.beginPath(); b.arc(q[0], q[1], 9 * lk, 0, 7); b.fill(); b.strokeStyle = '#000'; b.lineWidth = 1.2 * lk; b.stroke(); b.fillStyle = '#000'; b.font = 'bold ' + 12 * lk + 'px ' + W.FONT; b.fillText(i[0], q[0], q[1] + 0.5); b.font = F13; }
    for (const f of G.mapMarks) f(b, toPx, { mini: false, S, sc: v.s, pulse, mark: BB, occ: mo.occ, k: lk, far: mo.far, places: mo.places, under: mo.under });
    for (const o of mo.places || []) labs.push(o.box); const stB = []; for (const k of ['station', 'nlStation', 'tyStation']) { const a = W.anchors[k]; if (a) { const q = toPx(a.cx, a.cz); stB.push([q[0] - 9 * lk, q[1] - 9 * lk, 18 * lk, 18 * lk]); } }
    const tr = q => { const t = toPx(q.x, q.z); return q.train && this.mapHit(labs.concat(stB), t[0] - 8 * lk, t[1] - 8 * lk, 16 * lk, 16 * lk); }; // 火車開到名字、車站圖示底下時先不畫
    for (const q of MS.blips()) if (!tr(q) && !(mo.far && (q.train || q.ch === '黑')) && (!MK || !(q.npc || (q.pulse && MK.covers(q.x, q.z))))) BB(q.x, q.z, q.color, q.r * (q.train ? 1 : pulse), q.ch || null); // 縮得很小時不標火車、黑市（會蓋住車站和自己的位置）
    if (MK) MK.big(b, toPx, mo); // 可接任務的人（加名字）、任務要找的人、敵人
    if (HM) HM.labels(b, toPx, mo); // 匝道入口、交流道名稱、國道編號
    for (const f of G.mapLabels || []) f(b, toPx, mo); // 最後排的名字（快艇碼頭）：避開上面所有的字、按鈕
    if (G.waypoint) BB(G.waypoint.x, G.waypoint.z, '#7dd3ff', 9 * pulse * (lk > 1 ? 1 : Math.sqrt(fs)), '★');
    this.arrow(b, pp[0], pp[1], p.veh ? p.veh.yaw : p.yaw, 12 * lk);
    { const t = W.credit || '地圖資料 © OpenStreetMap contributors', h = lk > 1 ? 24 : 18; b.font = (lk > 1 ? 17 : 11) + 'px ' + W.FONT; const w = lk > 1 ? b.measureText(t).width + 8 : 330; b.fillStyle = 'rgba(0,0,0,.6)'; b.fillRect(6, S - h - 4, w, h); b.fillStyle = '#ddd'; b.textAlign = 'left'; b.fillText(t, 10, S - h / 2 - 3); b.textAlign = 'center'; }
    // 比例尺
    const m = v.s > 1 ? 50 : v.s > 0.3 ? 200 : v.s > 0.12 ? 500 : v.s > 0.05 ? 1000 : 5000, L = m * v.s, hk = lk > 1 ? 1.5 : 1; b.fillStyle = 'rgba(0,0,0,.6)'; b.fillRect(S - L - 26, S - 6 - 24 * hk, L + 20, 24 * hk); b.fillStyle = '#fff'; b.fillRect(S - L - 16, S - 12, L, 3); b.font = 11 * hk + 'px sans-serif'; b.fillText(m >= 1000 ? m / 1000 + ' 公里' : m + ' 公尺', S - 16 - L / 2, S - 12 - 9 * hk);
  },
};
