'use strict';
/* 開場：標題畫面、選角色（5 位，可以取名字）、三格存檔／讀檔、暫停選單 */
(function () {
/* 五位主角：真人模型（Rocketbox）＋遠處用的拼裝外觀＋各自的開局條件 */
const CHARS = G.CHARS = [
  { id: 'jie', name: '阿傑', title: '在地混混', av: 'Male_Adult_09', age: 24,
    desc: '在中壢後站長大，國中畢業就在街頭混。認識的人多，惹的麻煩更多。',
    perks: ['開局帶一根球棒', '起始現金 $500'], money: 500, weapons: ['bat'],
    look: { shirt: 0x1c1c1e, top: 'tee', pants: 0x5b7fa8, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', shoes: 'sneaker', shoe: 0xf0f0f0, hat: null } },
  { id: 'mei', name: '小美', title: '前外送員', av: 'Female_Adult_12', age: 23,
    desc: '跑了三年外送，中壢每條巷子都鑽過。最近被平台停權，只好另謀生路。',
    perks: ['跑步比較快（＋10%）', '開局有雨傘、兩份報紙', '起始現金 $800'], money: 800, runMul: 1.1, items: { umb: true, paper: 2 },
    look: { female: true, shirt: 0x1c1c1e, top: 'jacket', inner: 0x6a2c8a, pants: 0x2a3f5a, bottom: 'shorts', skin: 0xf1c9a5, hair: 0x141414, hairStyle: 'long', shoes: 'sneaker', shoe: 0x2e7d32 } },
  { id: 'xiong', name: '大熊', title: '退伍阿兵哥', av: 'Male_Adult_06', age: 31,
    desc: '志願役退伍，體格壯、話不多。退伍金被朋友騙光，回中壢重新開始。',
    perks: ['開局穿著防彈背心', '起始現金 $300'], money: 300, armor: 100,
    look: { shirt: 0xc0392b, top: 'long', pants: 0x2a3340, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', shoes: 'sneaker', shoe: 0xdddddd, build: 1.12 } },
  { id: 'hao', name: '阿豪', title: '落魄業務', av: 'Business_Male_01', age: 35,
    desc: '以前在站前賣房子，業績很好。景氣一差就被裁員，西裝還在，存款不多了。',
    perks: ['起始現金 $3000', '開局有雨傘'], money: 3000, items: { umb: true },
    look: { shirt: 0x1a1a1e, top: 'jacket', inner: 0xffffff, pants: 0x1a1a1c, skin: 0xe0ac69, hair: 0x141414, hairStyle: 'short', shoes: 'leather' } },
  { id: 'wen', name: '小雯', title: '中原大學生', av: 'Female_Adult_03', age: 20,
    desc: '中原大學大三，學貸壓力大，晚上在夜市打工。好奇心比膽子大。',
    perks: ['跑步比較快（＋6%）', '起始現金 $1200', '一大早就出門'], money: 1200, runMul: 1.06, clock: 7.5, items: { paper: 1 },
    look: { female: true, shirt: 0xc2187a, top: 'tank', pants: 0x1a1a1c, skin: 0xf1c9a5, hair: 0x141414, hairStyle: 'long', shoes: 'sneaker', shoe: 0xffffff, scale: 0.96 } },
];
G.charOf = id => CHARS.find(c => c.id === id) || null;
if (G.people) G.people.first = CHARS.map(c => c.av); // 先載入可選角色的模型

const $ = id => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NSLOT = 3;
function slotInfo(n) {
  const s = G.readSlot(n); if (!s) return null;
  const m = s.meta || {}, c = G.charOf(s.char), d = new Date(m.at || 0);
  return { s, name: s.pname || (c ? c.name : '？'), cname: c ? c.title : '', money: m.money || 0, date: m.date || '', time: m.time || '', area: m.area || '', done: m.done || 0,
    saved: (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') };
}
function latestSlot() { let best = 0, bt = -1; for (let n = 1; n <= NSLOT; n++) { const s = G.readSlot(n); if (s && s.meta && s.meta.at > bt) { bt = s.meta.at; best = n; } } return best; }

/* ---------- 標題畫面 ---------- */
const T = G.title = { mode: 'title', ci: 0 };
T.init = function () {
  const ov = $('overlay');
  T.menu = el('div', '', ''); T.menu.id = 'ovmenu'; ov.insertBefore(T.menu, $('keys'));
  T.sel = el('div', 'ui'); T.sel.id = 'charsel'; document.body.appendChild(T.sel);
  T.slots = el('div', 'ui'); T.slots.id = 'slotsel'; document.body.appendChild(T.slots);
  T.credit = el('div', '', '地圖資料 © OpenStreetMap contributors（ODbL）・人物模型 Microsoft Rocketbox（MIT）'); T.credit.id = 'ovcredit'; ov.appendChild(T.credit);
  const rs = $('reset'); if (rs) rs.remove();
  window.addEventListener('keydown', e => {
    if (T.mode !== 'select' || document.activeElement === $('cname')) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { T.pick(T.ci - 1); e.preventDefault(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { T.pick(T.ci + 1); e.preventDefault(); }
    else if (e.code === 'Enter') T.start();
  });
  T.showTitle();
};
T.showTitle = function () {
  T.mode = 'title'; G.selCam = false;
  T.sel.style.display = 'none'; T.slots.style.display = 'none';
  const ov = $('overlay'); ov.style.display = 'flex'; ov.classList.remove('paused');
  $('ovtitle').textContent = '桃園風雲'; $('ovsub').textContent = '中壢之夜 ── 真實的中壢，隨你怎麼闖';
  $('go').style.display = 'none';
  T.menu.innerHTML = '';
  const last = latestSlot();
  if (last) { const i = slotInfo(last); const b = el('button', 'big', '繼續遊戲<small>存檔 ' + last + '：' + esc(i.name) + '（' + esc(i.cname) + '）・' + esc(i.date) + ' ' + esc(i.time) + '・' + esc(i.area) + '</small>'); b.onclick = () => G.loadSlot(last); T.menu.appendChild(b); }
  const nb = el('button', last ? '' : 'big', '新遊戲<small>選角色、取名字，從中壢車站出發</small>'); nb.onclick = () => T.showSelect(); T.menu.appendChild(nb);
  const lb = el('button', '', '讀取存檔<small>三個存檔格</small>'); lb.onclick = () => T.showSlots('load'); T.menu.appendChild(lb);
  if (G.touch && G.touch.on && document.documentElement.requestFullscreen && !document.fullscreenElement) { // 手機：全螢幕＋橫向
    const fb = el('button', '', '全螢幕（建議）<small>隱藏瀏覽器網址列，畫面比較大</small>');
    fb.onclick = () => { document.documentElement.requestFullscreen().then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* 有些手機不支援鎖定方向 */ } fb.remove(); }).catch(() => fb.remove()); };
    T.menu.appendChild(fb);
  }
};
/* 暫停選單：繼續、存檔、回標題 */
T.showPause = function () {
  T.mode = 'pause';
  const ov = $('overlay'); ov.classList.add('paused');
  $('ovtitle').textContent = '遊戲暫停'; $('ovsub').textContent = (G.player.pname ? G.player.pname + '・' : '') + '存檔 ' + (G.slot || '-') + '・' + G.life.dateStr() + ' ' + G.life.hhmm();
  $('go').style.display = ''; $('go').textContent = '點擊畫面繼續';
  T.menu.innerHTML = '';
  const sv = el('button', '', '儲存遊戲<small>存到存檔 ' + (G.slot || '-') + '（每 20 秒也會自動存）</small>'); sv.onclick = e => { e.stopPropagation(); const ok = G.save(); sv.innerHTML = ok ? '已儲存 ✔<small>' + G.life.dateStr() + ' ' + G.life.hhmm() + '・' + esc(G.world.areaName(G.player.x, G.player.z)) + '</small>' : '存檔失敗（瀏覽器不允許儲存）'; }; T.menu.appendChild(sv);
  const bt = el('button', '', '回到標題畫面<small>會先自動存檔</small>'); bt.onclick = e => { e.stopPropagation(); G.save(); location.reload(); }; T.menu.appendChild(bt);
};

/* ---------- 選角色 ---------- */
T.showSelect = function () {
  T.mode = 'select'; $('overlay').style.display = 'none'; T.slots.style.display = 'none'; G.selCam = true;
  T.slot = T.slot || (() => { for (let n = 1; n <= NSLOT; n++) if (!G.readSlot(n)) return n; return 1; })();
  T.render(); T.pick(T.ci, true);
};
T.pick = function (i, force) {
  i = (i + CHARS.length) % CHARS.length; if (i === T.ci && !force) return;
  const keep = $('cname') ? $('cname').value.trim() : '', old = CHARS[T.ci];
  T.ci = i; const c = CHARS[i];
  G.applyChar(c); G.player.yaw = (G.world.anchors.station ? G.world.anchors.station.cyaw : 0) + Math.PI;
  T.render(keep && keep !== old.name ? keep : c.name);
};
T.render = function (nm) {
  const c = CHARS[T.ci];
  let h = '<div class="cs-h">選擇角色 <span>' + (T.ci + 1) + ' / ' + CHARS.length + '</span></div>';
  h += '<div class="cs-row">' + CHARS.map((q, k) => '<button class="cs-chip' + (k === T.ci ? ' on' : '') + '" data-k="' + k + '">' + q.name + '<small>' + q.title + '</small></button>').join('') + '</div>';
  h += '<div class="cs-main"><button class="cs-arr" data-d="-1">◀</button><div class="cs-who"><div class="cs-name">' + c.name + '</div><div class="cs-title">' + c.title + '・' + c.age + ' 歲</div></div><button class="cs-arr" data-d="1">▶</button></div>';
  h += '<div class="cs-desc">' + c.desc + '</div><ul class="cs-perks">' + c.perks.map(p => '<li>' + p + '</li>').join('') + '</ul>';
  h += '<label class="cs-lab">你的名字</label><input id="cname" maxlength="8" autocomplete="off" spellcheck="false" value="' + esc(nm || c.name) + '">';
  h += '<label class="cs-lab">存到哪一格</label><div class="cs-slots">';
  for (let n = 1; n <= NSLOT; n++) { const i = slotInfo(n); h += '<button class="cs-slot' + (n === T.slot ? ' on' : '') + '" data-s="' + n + '">存檔 ' + n + '<small>' + (i ? esc(i.name) + '・' + esc(i.date) + '<br><b>會覆蓋</b>' : '空的') + '</small></button>'; }
  h += '</div><div class="cs-foot"><button class="cs-back">返回</button><button class="cs-go">開始遊戲</button></div><div class="cs-hint">← → 換角色・Enter 開始</div>';
  T.sel.innerHTML = h; T.sel.style.display = 'block';
  T.sel.querySelectorAll('.cs-chip').forEach(b => b.onclick = () => T.pick(+b.dataset.k));
  T.sel.querySelectorAll('.cs-arr').forEach(b => b.onclick = () => T.pick(T.ci + +b.dataset.d));
  T.sel.querySelectorAll('.cs-slot').forEach(b => b.onclick = () => { T.slot = +b.dataset.s; const v = $('cname').value; T.render(v); });
  T.sel.querySelector('.cs-back').onclick = () => T.showTitle();
  T.sel.querySelector('.cs-go').onclick = () => T.start();
  const inp = $('cname'); inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.code === 'Enter') T.start(); });
};
T.start = function () {
  const c = CHARS[T.ci]; let nm = ($('cname') ? $('cname').value : '').replace(/[<>]/g, '').trim(); if (!nm) nm = c.name;
  if (G.readSlot(T.slot) && !T.confirmed) { T.confirmed = true; const b = T.sel.querySelector('.cs-go'); b.textContent = '確定覆蓋存檔 ' + T.slot + '？再按一次'; b.classList.add('warn'); return; }
  T.confirmed = false; T.mode = 'game'; G.selCam = false; T.sel.style.display = 'none';
  G.newGame(c, nm, T.slot);
};

/* ---------- 存檔格列表（讀檔） ---------- */
T.showSlots = function () {
  T.mode = 'slots'; $('overlay').style.display = 'none'; G.selCam = false;
  let h = '<div class="cs-h">讀取存檔</div>';
  for (let n = 1; n <= NSLOT; n++) {
    const i = slotInfo(n);
    h += '<div class="sl-row">' + (i ? '<div class="sl-info"><b>存檔 ' + n + '：' + esc(i.name) + '</b>（' + esc(i.cname) + '）<br>' + esc(i.date) + ' ' + esc(i.time) + '・在' + esc(i.area) + '<br>現金＋存款 $' + i.money + '・完成任務 ' + i.done + ' 項・存於 ' + i.saved + '</div><div class="sl-btn"><button data-load="' + n + '">讀取</button><button class="del" data-del="' + n + '">刪除</button></div>'
      : '<div class="sl-info"><b>存檔 ' + n + '</b>：空的</div>') + '</div>';
  }
  h += '<div class="cs-foot"><button class="cs-back">返回</button></div>';
  T.slots.innerHTML = h; T.slots.style.display = 'block';
  T.slots.querySelectorAll('[data-load]').forEach(b => b.onclick = () => { T.mode = 'game'; T.slots.style.display = 'none'; G.loadSlot(+b.dataset.load); });
  T.slots.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (b.dataset.sure) { G.deleteSlot(+b.dataset.del); T.showSlots(); } else { b.dataset.sure = 1; b.textContent = '確定刪除？'; } });
  T.slots.querySelector('.cs-back').onclick = () => T.showTitle();
};
})();
