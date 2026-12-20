'use strict';
/* 手機、平板的觸控操作：
   左半邊任何地方按下去就出現虛擬搖桿（推到底是奔跑）；右半邊滑動轉視角（兩指捏合／張開＝鏡頭拉遠／拉近）；右下是攻擊／瞄準／跳，上方一排是地圖、換武器、視角等。
   按鈕直接寫進 Input（跟鍵盤滑鼠同一套），所以遊戲其他部分不用改。網址加 ?mobile=1 可以在電腦上測試。 */
(function () {
const TC = G.touch = { on: false, init() {}, update() {} }; // 電腦版：空的，主程式照樣可以呼叫
TC.detect = () => /[?&]mobile=1/.test(location.search) || (!/[?&]mobile=0/.test(location.search) && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && matchMedia('(pointer: coarse)').matches);
if (!TC.detect()) return;
TC.on = true;
// 手機效能：人車少一點、真人模型少一點、載入範圍小一點（畫質在 main.js 調）
G.ent.N_CIV = 55; G.ent.N_TRAFFIC = 30;
if (G.people) G.people.MAX = 8;
if (G.world.setRange) G.world.setRange(380, 520);

const $ = id => document.getElementById(id);
let root, stick, knob, btn = {}, stickId = null, stickO = null, lookId = null, lookLast = null, aimOn = false, pinchId = null, pinchLast = null, pinchD = 0;
const R = 58; // 搖桿半徑（像素）
function key(code, down) { if (down) { Input.keys[code] = true; Input.pressed[code] = true; } else Input.keys[code] = false; }
function setMove(x, y) { // x,y：-1..1（y 往上是負）
  const m = Math.hypot(x, y);
  // 只設「按住」，不設「剛按下」（W/S/A/D 只看按住；Q 之類的單發鍵不會被搖桿誤觸）
  Input.keys.KeyW = y < -0.32; Input.keys.KeyS = y > 0.32; Input.keys.KeyA = x < -0.32; Input.keys.KeyD = x > 0.32;
  Input.keys.ShiftLeft = m > 0.93 && !G.player.veh; // 推到底：奔跑
  Input.axis = { x, y, on: true }; // 類比數值：開車時推多少轉多少
}
function clearMove() { for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft']) Input.keys[k] = false; Input.axis = null; }

TC.init = function () {
  document.body.classList.add('touch');
  root = document.createElement('div'); root.id = 'tc'; root.className = 'tc';
  root.innerHTML =
    '<div id="tcStick" class="tc-stick"><div class="tc-knob"></div></div>' +
    '<div class="tc-top">' +
      '<button data-k="pause" class="tc-s">⏸</button><button data-k="KeyM" class="tc-s">地圖</button><button data-k="wpn" class="tc-s" id="tcWpn">換武器</button>' +
      '<button data-k="KeyV" class="tc-s" id="tcView">第一人稱</button><button data-k="KeyT" class="tc-s" id="tcTaxi">計程車</button><button data-k="KeyZ" class="tc-s" id="tcSleep">睡覺</button>' +
      '<button data-k="KeyC" class="tc-s" id="tcCrouch">蹲下</button><button data-k="KeyX" class="tc-s" id="tcAct">動作</button>' +
    '</div>' +
    '<button data-k="KeyE" class="tc-b tc-e" id="tcE">互動</button>' +
    '<button data-k="KeyF" class="tc-b tc-f" id="tcF">上車</button>' +
    '<button data-k="fire" class="tc-b tc-fire" id="tcFire">攻擊</button>' +
    '<button data-k="aim" class="tc-b tc-aim" id="tcAim">瞄準</button>' +
    '<button data-k="Space" class="tc-b tc-jump" id="tcJump">跳</button>' +
    '<button data-k="KeyH" class="tc-b tc-horn" id="tcHorn">喇叭</button>' +
    '<button data-k="KeyC" class="tc-b tc-horn" id="tcDown">下降</button>' + // 直升機
    '<button data-k="KeyX" class="tc-b tc-mis" id="tcMis">導彈</button>' +
    '<button data-k="KeyG" class="tc-b tc-eat" id="tcEat">吃</button>';
  document.body.appendChild(root);
  stick = $('tcStick'); knob = stick.firstChild;
  for (const b of root.querySelectorAll('button')) { btn[b.id || b.dataset.k] = b; bindBtn(b); }
  // 搖桿、轉視角：按在空白的地方（不是按鈕、不是選單）
  const isFree = e => !e.target.closest('button, #dialog, #menu, #timing, #bigmap, #overlay, #charsel, #slotsel, #bqsel, #wpick, input, #prompt'); // 服飾店試穿清單要能用手指上下滑
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && !/[?&]mobile=1/.test(location.search)) return;
    if (!isFree(e) || !G.started || G.paused) return;
    if (e.clientX < innerWidth * 0.42 && stickId === null) { stickId = e.pointerId; stickO = [e.clientX, e.clientY]; stick.style.left = (e.clientX - R) + 'px'; stick.style.top = (e.clientY - R) + 'px'; stick.classList.add('on'); knob.style.transform = ''; e.preventDefault(); }
    else if (lookId === null) { lookId = e.pointerId; lookLast = [e.clientX, e.clientY]; e.preventDefault(); }
    else if (pinchId === null) { pinchId = e.pointerId; pinchLast = [e.clientX, e.clientY]; pinchD = Math.hypot(pinchLast[0] - lookLast[0], pinchLast[1] - lookLast[1]); e.preventDefault(); } // 轉視角的手指之外再一根：兩指捏合縮放鏡頭
  }, { passive: false });
  addEventListener('pointermove', e => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - stickO[0], dy = e.clientY - stickO[1]; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; setMove(dx / R, dy / R);
    } else if (e.pointerId === lookId && pinchId === null) {
      const k = G.fpv && G.fpv.active() ? 1.15 : 1.5; Input.mdx += (e.clientX - lookLast[0]) * k; Input.mdy += (e.clientY - lookLast[1]) * k; lookLast = [e.clientX, e.clientY];
    } else if (e.pointerId === lookId || e.pointerId === pinchId) { // 兩指捏合：手指張開＝拉近、合起來＝拉遠（捏的時候不轉視角）
      if (e.pointerId === lookId) lookLast = [e.clientX, e.clientY]; else pinchLast = [e.clientX, e.clientY];
      const d = Math.hypot(pinchLast[0] - lookLast[0], pinchLast[1] - lookLast[1]); if (d > 24 && pinchD > 24 && G.camZoom) G.camZoom(pinchD / d); pinchD = d;
    }
  });
  const up = e => { if (e.pointerId === stickId) { stickId = null; stick.classList.remove('on'); clearMove(); } if (e.pointerId === pinchId) pinchId = null; if (e.pointerId === lookId) { lookId = pinchId; lookLast = pinchLast; pinchId = null; } }; // 捏合放開一根：剩下那根繼續轉視角
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('blur', () => { stickId = lookId = pinchId = null; stick.classList.remove('on'); clearMove(); Input.mb = {}; });
  // 點一下操作說明的提示也能互動
  const pr = $('prompt'); if (pr) pr.addEventListener('pointerdown', e => { e.preventDefault(); key('KeyE', true); setTimeout(() => key('KeyE', false), 60); });
};
function bindBtn(b) {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (er) { /* 有些瀏覽器不讓抓 */ } b.classList.add('down');
    if (k === 'fire') { Input.mb[0] = true; Input.mpressed[0] = true; }
    else if (k === 'aim') { aimOn = !aimOn; Input.mb[2] = aimOn; b.classList.toggle('lit', aimOn); }
    else if (k === 'pause') { if (G.pause) G.pause(); }
    else if (k === 'wpn') { if (G.arms && G.arms.pick) G.arms.pick(); else key('KeyQ', true); } // 打開武器選單（直接點要哪一把）
    else key(k, true);
  });
  const rel = e => { b.classList.remove('down'); if (k === 'fire') Input.mb[0] = false; else if (k === 'wpn') key('KeyQ', false); else if (k !== 'aim' && k !== 'pause') key(k, false); };
  b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel); b.addEventListener('lostpointercapture', rel);
  b.addEventListener('contextmenu', e => e.preventDefault());
}
const show = (b, on) => { if (b && b._on !== on) { b._on = on; b.style.display = on ? '' : 'none'; } };
const label = (b, t) => { if (b && b._t !== t) { b._t = t; b.textContent = t; } };
/* 每格：依照現在的狀態顯示需要的按鈕 */
TC.update = function () {
  if (!TC.on || !root) return;
  const p = G.player, busy = G.busy || UI.mapOpen || !G.started || G.paused, veh = !!p.veh;
  root.style.display = busy ? 'none' : '';
  if (busy) { if (stickId !== null) { stickId = null; stick.classList.remove('on'); clearMove(); } Input.mb[0] = false; return; }
  const w = WEAPONS[p.cur], pr = UI._c._p || '', eM = pr.match(/\[E\]\s*([^　]+)/), fM = pr.match(/\[F\]\s*(\S+)/), eT = eM ? eM[1] : '';
  show(btn.tcE, !!eT); label(btn.tcE, eT.length > 9 ? eT.slice(0, 9) + '…' : eT);
  label(btn.tcF, fM ? fM[1].slice(0, 6) : veh ? (p.veh.spec && p.veh.spec.boat ? '下船' : '下車') : '上車'); show(btn.tcF, veh || !!fM);
  const tank = veh && p.veh.spec && p.veh.spec.turret; // 開戰車：「開砲」按鈕
  const heli = veh && p.veh.spec && p.veh.spec.heli; show(btn.tcDown, heli); /* 直升機：上升、下降、飛彈、導彈 */
  const boat = veh && p.veh.spec && p.veh.spec.boat; show(btn.tcMis, heli || boat); /* 快艇：機槍、導彈、急停、駕駛座視角 */
  show(btn.tcFire, !veh || tank || heli || boat); label(btn.tcFire, boat ? '機槍' : heli ? '飛彈' : tank ? '開砲' : w.melee ? (p.cur === 'fist' ? '揍' : '揮') : '開槍');
  show(btn.tcAim, !veh && !w.melee); if ((w.melee || veh) && aimOn) { aimOn = false; Input.mb[2] = false; btn.tcAim.classList.remove('lit'); }
  show(btn.tcJump, true); label(btn.tcJump, boat ? '急停' : heli ? '上升' : veh ? '手煞車' : p.swim ? '上岸' : '跳'); // 游泳時：游到矮岸邊按這個爬上去
  show(btn.tcHorn, veh && !heli); show(btn.tcWpn, !veh); label(btn.tcWpn, w.name); show(btn.tcTaxi, !veh); show(btn.tcSleep, !veh);
  show(btn.tcEat, !veh && !!(G.meal && G.meal.carry && !p.sit && !p.eatWalk)); label(btn.tcEat, G.meal && G.meal.carry && /cup|can/.test(G.meal.carry.kind) ? '喝' : '吃');
  show(btn.tcView, !veh || boat || (G.cockpit && G.cockpit.can(p.veh))); label(btn.tcView, (boat ? G.boat.fp : G.fpv && G.fpv.on) ? '第三人稱' : '第一人稱'); // 按一下切換第一人稱（開車、騎車時是駕駛座視角；戰車、直升機沒有）
  show(btn.tcCrouch, !veh && !p.act && !p.sit); label(btn.tcCrouch, p.crouch ? '站起來' : '蹲下'); show(btn.tcAct, !veh && !p.sit); label(btn.tcAct, p.act ? '起來' : '動作'); // 蹲下、動作選單（坐地上、躺、跳舞）
};
})();
