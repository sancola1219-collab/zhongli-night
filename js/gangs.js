'use strict';
/* 街頭幫派：中壢街頭四個原創、虛構的幫派（參考台灣黑道的穿著和行為）
   赤鯉會（紅）：花襯衫、手臂刺青、白色布希鞋、愛嚼檳榔，在車站、河邊一帶
   黑鴉堂（黑）：一身黑西裝、墨鏡、開黑頭車，在 SOGO、加油站一帶
   青蛇社（青綠）：染頭髮、整條手臂刺青、戴黑口罩的少年仔，傍晚到半夜在夜市角落
   金蟾會（金）：廟口的老大哥們，金項鍊、玉珮、花襯衫，開黑色休旅車，在廟口、公園
   - 每個幫派在地盤上有堂口：一群人站著、蹲在騎樓抽菸、嚼檳榔吐檳榔汁、聊天，老大站中間；有車的幫派旁邊停一台黑頭車
   - 惹到他們（站旁邊一直盯著看、撞人、拿槍指、動手、在旁邊開槍、偷他們的車、嗆聲）：整群拿出傢伙圍上來，還會打電話叫人來支援
   - 敵對的幫派會帶傢伙殺過來火拼（棍棒、西瓜刀、手槍），路人嚇得跑走，小地圖上會閃
   - 跟他們說話（E）：繳保護費（這陣子不找你麻煩）、說想跟他們混（先去收拾敵對幫派三個人）、嗆聲
   成員是 type 'gang' 的 NPC（n.crew）：entities.js 的 updateNPC 看到 n.crew 就交給 GK.drive()；被惹火時改成 'fight'，交給原本的打鬥 AI 追殺玩家。
   外型用 looks.js 的路人合成模型（h.lkSpec 指定身體、臉、髮型、顏色），身體材質再疊上花襯衫的花紋和手臂刺青（著色器），脖子上掛金項鍊、手上夾菸。 */
(function () {
const E = G.ent, W = G.world, FX = G.fx; if (!E || !E.spawnNPC) return;
const GK = G.gangs = { off: false, crews: [], hits: [], war: null, warT: 75, job: null, rep: {}, seen: {}, tickT: 0, stats: { wars: 0, provoked: 0, backups: 0 } };
const MOB = () => !!(G.touch && G.touch.on); // touch.js 比這個檔案晚載入：用到時才判斷
const P = () => G.player, alive = n => !!n && !n.removed && n.hp > 0, V3 = THREE.Vector3, Q4 = THREE.Quaternion, _q = new Q4(), _v = new V3(), TAUp = Math.PI * 2;

/* ================= 四個幫派 ================= */
// pairs：[身體, 臉, 髮型] 的組合（髮型只挑換到那張臉上看起來自然的）
const GANGS = [
  { id: 'li', name: '赤鯉會', ch: '鯉', css: '#ff4a36', hall: '紅鯉堂', turf: ['station', 'river'], hours: [11, 29], fee: 300, boss: '紅鯉仔', rivals: ['ya', 'she'],
    desc: '花襯衫、手臂刺青、白色布希鞋，嘴裡嚼著檳榔',
    pairs: [['Male_Adult_09', 'Male_Adult_09', 'Male_Adult_12'], ['Male_Adult_01', 'Male_Adult_01', 'Male_Adult_12'], ['Male_Adult_09', 'Male_Adult_06', 'Male_Adult_01'], ['Male_Adult_01', 'Male_Adult_12', 'Male_Adult_12']],
    bossP: ['Male_Adult_01', 'Male_Adult_06', 'Male_Adult_01'],
    shirts: [0xb3201b, 0x161616, 0xe9e4da, 0x9c1a16], pat: 'hibiscus', pats: 0.85, pants: [0x1d1f25, 0x2b3b57, 0x7a6b50], shoe: [0xf1f0ea], hair: [0x121212, 0x121212, 0x2a1a10],
    tat: 0.8, chain: 0.6, sun: 0.45, mask: 0, weapons: ['knife', 'knife', 'bat', 'pistol', null], bossW: 'pistol', car: null },
  { id: 'ya', name: '黑鴉堂', ch: '鴉', css: '#c4c9d2', hall: '烏鴉堂口', turf: ['sogo', 'gas'], hours: [0, 24], fee: 500, boss: '鴉哥', rivals: ['li', 'chan'],
    desc: '一身黑西裝、戴墨鏡，開黑頭車',
    pairs: [['Business_Male_01', 'Business_Male_01', 'Business_Male_01'], ['Business_Male_01', 'Male_Adult_01', 'Business_Male_01'], ['Business_Male_01', 'Male_Adult_09', 'Business_Male_01'], ['Business_Male_01', 'Male_Adult_06', 'Male_Adult_01']],
    bossP: ['Business_Male_01', 'Male_Adult_09', 'Business_Male_01'],
    shirts: [0x0f1012], pat: null, pants: [0x0f1012], shoe: [0x0b0b0c, 0x0b0b0c, 0xf1f0ea], hair: [0x0e0e0e],
    tat: 0.2, chain: 0.25, sun: 0.8, mask: 0, weapons: ['pistol', 'mpistol', 'knife', 'pistol'], bossW: 'hpistol', car: { type: 'sedan', color: 0x0a0a0c } },
  { id: 'she', name: '青蛇社', ch: '蛇', css: '#27d0ad', hall: '青蛇窟', turf: ['market', 'market2'], hours: [15, 29], fee: 250, boss: '蛇哥', rivals: ['chan', 'li'],
    desc: '染頭髮、整條手臂刺青、戴黑口罩的少年仔',
    pairs: [['Male_Adult_09', 'Male_Adult_09', 'Male_Adult_12'], ['Male_Adult_09', 'Male_Adult_01', 'Male_Adult_06'], ['Male_Adult_01', 'Male_Adult_12', 'Male_Adult_06'], ['Male_Adult_09', 'Male_Adult_06', 'Male_Adult_06']],
    bossP: ['Male_Adult_12', 'Male_Adult_12', 'Male_Adult_12'],
    shirts: [0x1b6d64, 0x113b37, 0x18191b, 0x2f8f7e], pat: null, pants: [0x141518, 0x26364f], shoe: [0xf1f0ea], hair: [0x8a5a2b, 0xb8913f, 0x5a1e2a, 0x121212, 0x6a3c22],
    tat: 1, chain: 0.3, sun: 0.2, mask: 0.45, maskC: 0x141416, weapons: ['bat', 'knife', 'bat', 'machete', 'knife'], bossW: 'pistol', car: null },
  { id: 'chan', name: '金蟾會', ch: '蟾', css: '#ffc43d', hall: '金蟾堂', turf: ['temple', 'park'], hours: [7, 26], fee: 400, boss: '蟾爺', rivals: ['she', 'ya'],
    desc: '廟口的老大哥們：金項鍊、玉珮、花襯衫',
    pairs: [['Male_Adult_01', 'Male_Adult_01', 'Male_Adult_01'], ['Male_Adult_09', 'Male_Adult_09', 'Male_Adult_01'], ['Male_Adult_03', 'Male_Adult_03', 'Male_Adult_03'], ['Male_Adult_01', 'Business_Male_01', 'Male_Adult_12']],
    bossP: ['Male_Adult_03', 'Male_Adult_03', 'Male_Adult_03'], bossHair: 0x9a9890,
    shirts: [0xc79a2c, 0x7c1d1d, 0xe6dcc0, 0x1d3d2a], pat: 'aloha', pats: 0.8, pants: [0x5f6369, 0x7a6b50, 0x1d1f25], shoe: [0xf1f0ea, 0x2a1c14], hair: [0x121212, 0x2a2420],
    tat: 0.4, chain: 0.95, sun: 0.4, mask: 0, weapons: ['pistol', 'bat', 'knife', 'shotgun', 'bat'], bossW: 'shotgun', car: { type: 'suv', color: 0x111214 } },
];
const GBY = {}; for (const g of GANGS) GBY[g.id] = g;
GK.GANGS = GANGS; GK.GBY = GBY;
const NAMES = ['阿龍', '阿彪', '黑狗', '阿豪', '小強', '阿賓', '阿傑', '大頭', '瘦皮', '阿財', '猴仔', '阿峰', '阿慶', '土豆', '肉圓', '阿興', '阿雄', '番薯', '阿忠', '老三'];

/* ================= 台詞 ================= */
const CHAT = [
  ['欸，昨天那攤的錢收了沒？', '收了啦，老闆還請我們喝一手。'], ['檳榔再丟一顆過來。', '自己去買啦，你欠我三包了。'], ['最近條子巡得很勤喔。', '低調一點，大仔有交代。'],
  ['晚上去哪喝？', '老地方啊，熱炒店。'], ['聽說對面的又在亂。', '敢過來就給他好看。'], ['大仔今天心情怎樣？', '別問，問就是叫你去跑腿。'],
  ['菸借一支。', '一支十塊，兄弟價。'], ['你那個刺青什麼時候刺的？', '當兵前啊，痛到靠北。'], ['廟會那天要出陣頭喔。', '我扛轎，你負責放炮。'],
  ['那個新來的靠得住嗎？', '再看看，先讓他顧場子。'], ['這禮拜的帳對好了沒？', '對好了，少一千是阿財拿去喝的。'], ['下雨天生意都很差。', '那就去收帳啊，收帳不看天氣。'],
];
const GCHAT = {
  li: [['紅鯉堂這個月的帳要對一下。', '數字等一下拿給大仔。'], ['檳榔攤阿姨說今天的比較新鮮。', '紅灰的給我，我不吃白灰。']],
  ya: [['鴉哥說今天要去看場子。', '西裝穿好一點，別丟臉。'], ['車打蠟了沒？', '亮到可以照鏡子了。']],
  she: [['夜市那攤雞排今天還沒繳。', '晚一點過去找他聊聊。'], ['頭髮要不要再染一次？', '這次染金的，比較兇。']],
  chan: [['蟾爺要去廟裡擲筊。', '順便問一下這禮拜的明牌啦。'], ['這條金鍊子幾兩？', '五兩，不要亂摸。']],
};
const L = {
  warn: ['看三小？', '少年仔，眼睛放亮一點。', '你哪裡來的？', '這裡不是你逗留的地方。', '有事嗎？沒事滾遠一點。'],
  warn2: ['再看啊，再看一次試試看。', '你是聽不懂人話喔？', '我數到三。', '兄弟們，這個人很欠揍。'],
  bump: ['撞三小？走路不長眼喔？', '欸！你撞到我了！', '你是在找麻煩是不是？'],
  stare: ['兄弟們，給他死！', '敢在我們的地盤撒野？', '圍起來！'], bump2: ['又撞？今天讓你躺著出去！', '找死嘛，圍起來！'],
  hit: ['幹！敢動手？兄弟們，上！', '傢伙拿出來！', '打我兄弟？你死定了！'], aim: ['敢拿槍指我們？兄弟們，上！', '拿槍了不起喔？傢伙拿出來！'],
  gun: ['誰在開槍！給我找出來！', '有人在鬧！傢伙拿出來！'], car: ['幹！敢偷我們的車！', '那是大仔的車！給我攔下來！'],
  taunt: ['你說什麼？再說一次！', '好膽！兄弟們，教他做人！'], again: ['又是你！這次不會放過你！', '還敢回來？圍起來！'], kill: ['兄弟！！你死定了！', '幹！叫人來！'],
  backup: ['（講電話）喂，這邊有人在鬧，帶兄弟過來！', '（講電話）快點叫人，傢伙帶著！'],
  warIn: ['今天來算帳了！', '誰的地盤，今天就分清楚！', '給我砍！', '衝啊！'], warSee: ['幹！他們殺過來了！', '傢伙拿出來！有人來踢館！'],
  win: ['滾回去啦！', '下次再來試試看啊！', '就這點能耐？'], lose: ['撤！快撤！', '先走！這筆帳下次算！'],
  friend: ['兄弟，最近好嗎？', '唷，自己人。', '有事報我們的名字就好。'], spit: ['（呸）', '（嚼檳榔）'],
};
const say = (n, t, s) => { if (alive(n)) E.say(n, t, s || 2.6); };
const pick = U.pick;

/* ================= 外觀 ================= */
function mineFace() { const ph = P() && P().h, pp = G.people; if (!ph || !pp) return null; const pf = pp.avs[ph.avFix]; return pf && pf.uses ? pf.uses[1] : ph.avFix; }
function specOf(g, boss) {
  const lite = !!(G.looks && G.looks.npc && G.looks.npc.lite), mine = mineFace();
  let pr = boss ? g.bossP : pick(g.pairs); for (let i = 0; i < 4 && !boss && pr[1] === mine; i++) pr = pick(g.pairs); // 不要跟主角撞臉
  return { body: pr[0], face: pr[1], cut: lite ? pr[1] : pr[2], hair: boss && g.bossHair ? g.bossHair : pr[1] === 'Male_Adult_03' ? 0x3c3a36 : pick(g.hair),
    skin: pick([0xc79474, 0xb88160, 0xb88160, 0x9a6545]), shirt: pick(g.shirts), pants: pick(g.pants), g: 'm', shoe: pick(g.shoe), hat: null, hatC: null, pom: false,
    glass: Math.random() < (boss ? 0.85 : g.sun) ? 'sun' : null, mask: !boss && Math.random() < (g.mask || 0), maskC: g.maskC || 0x141416 };
}
function farLook(sp) { // 遠處的拼裝人物：顏色跟近處的真人模型一樣
  const L0 = E.randLook(), suit = sp.body === 'Business_Male_01';
  return Object.assign(L0, { female: false, old: false, shirt: sp.shirt, top: suit ? 'suit' : sp.body === 'Male_Adult_12' ? 'jacket' : 'tee', inner: suit ? 0xe8e8e8 : sp.shirt, pants: sp.pants, hair: sp.hair, hairStyle: 'short', glasses: sp.glass, chain: false, hat: null, carry: null, mask: sp.mask, build: U.rand(1.04, 1.16) });
}

/* 花襯衫的花紋：一張可以無縫重複的小圖（透明底，底色就是襯衫顏色） */
const PATT = {};
function patTex(kind) {
  if (PATT[kind]) return PATT[kind];
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
  const rnd = (() => { let s = kind === 'aloha' ? 7 : 3; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const wrap = (fn, px, py, r) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (px + dx > -r && px + dx < S + r && py + dy > -r && py + dy < S + r) fn(px + dx, py + dy); };
  const leaf = (cx, cy, len, wid, ang, col, vein) => { x.save(); x.translate(cx, cy); x.rotate(ang); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.5, -wid, len, 0); x.quadraticCurveTo(len * 0.5, wid, 0, 0); x.fill(); x.strokeStyle = vein; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, 0); x.lineTo(len * 0.92, 0); x.stroke(); x.restore(); };
  const palm = (cx, cy, len, ang, col, vein) => { x.save(); x.translate(cx, cy); x.rotate(ang); x.strokeStyle = vein; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.5, -len * 0.08, len, 0); x.stroke(); for (let i = 1; i < 11; i++) { const t = i / 11, px = len * t, py = -len * 0.08 * 4 * t * (1 - t), l2 = len * 0.28 * (1 - t * 0.6); for (const s of [-1, 1]) leaf(px, py, l2, l2 * 0.17, s * 1.0 + 0.25, col, vein); } x.restore(); };
  const hibiscus = (cx, cy, r, ang, petal, edge, core) => { x.save(); x.translate(cx, cy); x.rotate(ang);
    for (let i = 0; i < 5; i++) { x.save(); x.rotate(i / 5 * TAUp); const g = x.createRadialGradient(0, r * 0.55, r * 0.05, 0, r * 0.5, r * 0.62); g.addColorStop(0, petal); g.addColorStop(1, edge); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-r * 0.62, r * 0.35, -r * 0.5, r * 1.05, 0, r * 0.98); x.bezierCurveTo(r * 0.5, r * 1.05, r * 0.62, r * 0.35, 0, 0); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 1; x.stroke(); x.restore(); }
    x.fillStyle = core; x.beginPath(); x.arc(0, 0, r * 0.2, 0, TAUp); x.fill(); x.strokeStyle = '#f2d24a'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.lineTo(r * 0.62, -r * 0.18); x.stroke(); x.fillStyle = '#f7d84c'; for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(r * (0.5 + k * 0.03), -r * (0.14 + (k % 2) * 0.06), 2, 0, TAUp); x.fill(); } x.restore(); };
  if (GK.PAT && GK.PAT[kind]) GK.PAT[kind](x, S, rnd, wrap); // 任務人物的花紋（cast.js）
  else if (kind === 'hibiscus') { // 赤鯉會：大朵扶桑花＋葉子
    for (let i = 0; i < 9; i++) { const px = rnd() * S, py = rnd() * S, a = rnd() * TAUp; wrap((u, v) => leaf(u, v, 46, 15, a, '#2f6b3a', '#1d4526'), px, py, 60); }
    const P0 = [[40, 50], [170, 30], [110, 140], [230, 160], [30, 200], [160, 235]];
    for (const [px, py] of P0) { const a = rnd() * TAUp, r = 26 + rnd() * 9, w = rnd() < 0.5; wrap((u, v) => hibiscus(u, v, r, a, w ? '#f6f1e6' : '#f7b4b8', w ? '#e3d6c0' : '#e06c78', '#c2283a'), px, py, r + 4); }
  } else { // 金蟾會：熱帶棕櫚葉＋紅花（夏威夷襯衫）
    for (let i = 0; i < 6; i++) { const px = rnd() * S, py = rnd() * S, a = rnd() * TAUp; wrap((u, v) => palm(u, v, 92, a, '#2d5c33', '#1a3a20'), px, py, 100); }
    for (let i = 0; i < 6; i++) { const px = rnd() * S, py = rnd() * S, a = rnd() * TAUp, r = 18 + rnd() * 7; wrap((u, v) => hibiscus(u, v, r, a, '#e2462e', '#9e1c16', '#5a0e0e'), px, py, r + 4); }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; // 不設 sRGB：直接拿來在 sRGB 空間換色
  return (PATT[kind] = t);
}
/* 手臂刺青：照身體貼圖上「手臂、而且是皮膚」的那些格子畫（青海波、鯉魚鱗片、黑色刷底），存成跟遮罩一樣上下顛倒的 DataTexture */
const fr = v => v - Math.floor(v), sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hh = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u0 = x - xi, v0 = y - yi, u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0); const a = hh(xi, yi), b = hh(xi + 1, yi), c = hh(xi, yi + 1), d = hh(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
let BLANK = null;
function blank() { if (!BLANK) { BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat); BLANK.needsUpdate = true; } return BLANK; }
function tatTex(body) {
  const I = G.looks && G.looks.info[body], S = I && I.bs; if (!S) return null;
  if (I.gkTat) return I.gkTat;
  const Wd = S.W, d = new Uint8Array(Wd * Wd * 4); let n = 0;
  for (let y = 0; y < Wd; y++) for (let x = 0; x < Wd; x++) {
    const j = y * Wd + x; if (S.lab[j] !== 2 || S.mSkin[j] < 50) continue;
    const reg = vn(x / 34, y / 34); let ink = 0, red = 0;
    if (reg < 0.48) { // 青海波：一排排同心圓弧
      const Pp = 11, cy = Math.floor(y / Pp), sx = x + (cy & 1) * Pp / 2, cx = Math.floor(sx / Pp), dd = Math.hypot(sx - (cx + 0.5) * Pp, y - (cy + 1) * Pp), ring = Math.abs(fr(dd / 4.2) - 0.5) * 4.2;
      ink = dd < Pp * 0.72 ? sm(0.85, 0.3, ring) : 0; if (dd < 1.6) ink = 0.9;
    } else if (reg < 0.8) { // 鯉魚鱗片：外框黑線、裡面填紅
      const Pp = 8, cy = Math.floor(y / Pp), sx = x + (cy & 1) * Pp / 2, cx = Math.floor(sx / Pp), dd = Math.hypot(sx - (cx + 0.5) * Pp, (y - cy * Pp) * 1.15);
      const edge = sm(1.2, 0.4, Math.abs(dd - Pp * 0.55)); ink = edge; red = dd < Pp * 0.5 ? 0.85 * (1 - edge) : 0;
    } else { // 黑色刷底（風切線）
      const st = Math.abs(fr((x * 0.7 + y * 0.35) / 9 + vn(x / 12, y / 12) * 0.8) - 0.5); ink = 0.35 + 0.5 * sm(0.16, 0.04, st);
    }
    if (Math.abs(reg - 0.48) < 0.012 || Math.abs(reg - 0.8) < 0.012) ink = Math.max(ink, 0.85); // 不同圖案交界：一條粗黑線
    const a = Math.max(ink, red) * (S.mSkin[j] / 255) * 0.85; if (a < 0.02) continue;
    const o = ((Wd - 1 - y) * Wd + x) * 4, k = red > ink ? 1 : 0;
    d[o] = k ? 214 : 60; d[o + 1] = k ? 70 : 76; d[o + 2] = k ? 60 : 98; d[o + 3] = Math.round(a * 255); n++;
  }
  const t = new THREE.DataTexture(d, Wd, Wd, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  t.gkN = n; return (I.gkTat = t);
}
GK.tatTex = tatTex; GK.patTex = patTex; GK.dress = dress; GK.wearGear = wearGear;
/* 把這個成員的身體材質加上花紋、刺青（接在 looks.js 換色著色器的最後面） */
const GDECL = 'uniform sampler2D gkPat, gkTat; uniform float gkPatS, gkPatOn, gkTatOn;\n';
const GBODY = 'if (gkPatOn > 0.5) { vec4 pt = texture2D(gkPat, vUv * gkPatS); float ps = clamp(pow((lkL + 0.031) / (lkTopK.x + 0.031), lkTopK.y), 0.0, 1.5); o = mix(o, pt.rgb * ps, pt.a * lkm.g); }\n'
  + '    if (gkTatOn > 0.5) { vec4 tt = texture2D(gkTat, vUv); o = mix(o, o * tt.rgb * 1.15, tt.a); }\n    ';
const TAIL = 'diffuseColor.rgb = pow(clamp(o, 0.0, 1.0), vec3(2.2)); }';
function dress(n) {
  const lm = n.h.lkMats, sp = n.h.lkSpec; if (!lm || lm.gk || !sp) return !!(lm && lm.gk);
  const tat = n.tat ? tatTex(sp.body) : null; if (n.tat && !tat) return false; // 身體的分析還沒好
  const m = lm.m[0], ob = m.onBeforeCompile, U0 = { gkPat: { value: n.pat ? patTex(n.pat) : blank() }, gkPatS: { value: n.patS || (n.pat === 'aloha' ? 6 : 7.5) }, gkPatOn: { value: n.pat ? 1 : 0 }, gkTat: { value: tat || blank() }, gkTatOn: { value: tat ? 1 : 0 } };
  m.onBeforeCompile = function (sh, r) { ob.call(this, sh, r); Object.assign(sh.uniforms, U0); sh.fragmentShader = sh.fragmentShader.replace('uniform sampler2D lkMask;', () => GDECL + 'uniform sampler2D lkMask;').replace(TAIL, () => GBODY + TAIL); };
  m.customProgramCacheKey = () => 'lk-recolor-gang-1'; m.needsUpdate = true; lm.gk = U0; n.dressed = true;
  return true;
}

/* 金項鍊（脊椎骨頭座標：+y 上、+z 前、+x 左）：一圈粗金鍊繞脖子垂到胸口，前面掛玉珮或金牌；香菸（夾在右手指間，菸頭會發亮） */
const GEO = {};
function chainGeo(jade) {
  const k = jade ? 'cj' : 'cg'; if (GEO[k]) return GEO[k];
  const b = new Batch(), N = 54, GD = 0xd9a934, pt = t => { const f = Math.max(0, Math.cos(t)); return [Math.sin(t) * 0.082, 0.356 - 0.112 * Math.pow(f, 1.5), 0.046 + 0.092 * Math.cos(t)]; };
  b.pbr(0.22, 1, 0); for (let i = 0; i < N; i++) { const a = pt(i / N * TAUp), c = pt((i + 1) / N * TAUp); b.tube(a, c, 0.0042, 0.0042, 6, { color: GD, round: false }); if (i % 2 === 0) b.ell(a[0], a[1], a[2], 0.0058, 0.0058, 0.0058, { color: 0xe8bd48, w: 8, h: 5 }); } // 一節一節的金鍊
  const f = pt(0); b.ell(f[0], f[1] - 0.006, f[2] + 0.002, 0.005, 0.007, 0.004, { color: GD, w: 8, h: 5 }); // 墜頭
  if (jade) { b.pbr(0.12, 0.05, 0); b.ell(0, f[1] - 0.03, f[2] + 0.004, 0.015, 0.02, 0.0045, { color: 0x2f9a62, w: 16, h: 8 }); b.pbr(0.2, 1, 0); b.ell(0, f[1] - 0.03, f[2] + 0.0075, 0.006, 0.006, 0.0015, { color: GD, w: 10, h: 4 }); } // 玉珮
  else { b.pbr(0.2, 1, 0.05); b.ell(0, f[1] - 0.028, f[2] + 0.004, 0.016, 0.016, 0.0035, { color: 0xe8bd48, w: 18, h: 6 }); b.pbr(0.3, 1, 0); b.ell(0, f[1] - 0.028, f[2] + 0.0075, 0.009, 0.009, 0.0015, { color: 0xb88a24, w: 12, h: 4 }); } // 金牌
  return (GEO[k] = b.geo());
}
function cigGeo() {
  if (GEO.cig) return GEO.cig;
  const b = new Batch(); b.pbr(0.8, 0, 0); b.tube([0, 0, 0], [0, 0, 0.024], 0.0046, 0.0046, 8, { color: 0xc98a3c }); b.tube([0, 0, 0.024], [0, 0, 0.074], 0.0044, 0.0044, 8, { color: 0xf2f0ea }); b.tube([0, 0, 0.074], [0, 0, 0.079], 0.0044, 0.004, 8, { color: 0x6e6a66 });
  return (GEO.cig = b.geo());
}
let EMBER = null;
function gearOf(n) {
  if (n.gear) return n.gear;
  const sc = G.scene, g = n.gear = {};
  if (n.chainOn) { g.chain = new THREE.Mesh(chainGeo(!!n.gang && n.gang.id === 'chan'), G.mat.pbr); g.chain.castShadow = false; sc.add(g.chain); }
  if (n.smoker) { g.cig = new THREE.Mesh(cigGeo(), G.mat.pbr); if (!EMBER) EMBER = new THREE.MeshBasicMaterial({ color: 0xff5a1a, toneMapped: false }); g.ember = new THREE.Mesh(new THREE.SphereGeometry(0.0048, 8, 6), EMBER); g.ember.position.set(0, 0, 0.08); g.cig.add(g.ember); sc.add(g.cig); }
  return g;
}
function dropGear(n) { const g = n.gear; if (!g) return; for (const k in g) if (g[k] && g[k].parent && g[k].isObject3D) g[k].parent.remove(g[k]); n.gear = null; }
function follow(m, bone, ref, off) { bone.updateWorldMatrix(true, false); bone.getWorldPosition(m.position); bone.getWorldQuaternion(m.quaternion); m.quaternion.multiply(_q.copy(ref).invert()); if (off) m.position.add(_v.set(off[0], off[1], off[2]).applyQuaternion(m.quaternion)); m.visible = true; }
const CIGO = [0.012, -0.082, 0.026];

/* 菸：細細的白煙從菸頭飄上去（全部共用一個 Points，一次畫完） */
const SMK = { n: 0, max: 180, list: [], pts: null };
function smokeInit() {
  if (SMK.pts) return SMK.pts; if (MOB()) SMK.max = 60;
  const g = new THREE.BufferGeometry(), pos = new Float32Array(SMK.max * 3), a = new Float32Array(SMK.max), s = new Float32Array(SMK.max);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('alpha', new THREE.BufferAttribute(a, 1)); g.setAttribute('size', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { sc: { value: 520 } },
    vertexShader: 'attribute float alpha; attribute float size; varying float va; uniform float sc; void main() { va = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * sc / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float va; void main() { vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard; gl_FragColor = vec4(vec3(0.82), va * (1.0 - d) * (1.0 - d)); }' });
  SMK.pts = new THREE.Points(g, m); SMK.pts.frustumCulled = false; SMK.pts.renderOrder = 3; G.scene.add(SMK.pts);
  return SMK.pts;
}
function puff(x, y, z, big) { if (SMK.list.length >= SMK.max) SMK.list.shift(); SMK.list.push({ x, y, z, vx: U.rand(-0.04, 0.04), vy: big ? 0.28 : U.rand(0.14, 0.24), vz: U.rand(-0.04, 0.04), t: 0, life: big ? 2.2 : U.rand(1.6, 2.6), s: big ? 0.09 : 0.025, a: big ? 0.3 : 0.22 }); }
function smokeTick(dt) {
  if (!SMK.list.length && !SMK.pts) return; const pts = smokeInit(), g = pts.geometry, P0 = g.attributes.position.array, A0 = g.attributes.alpha.array, S0 = g.attributes.size.array;
  let k = 0; for (let i = SMK.list.length - 1; i >= 0; i--) { const q = SMK.list[i]; q.t += dt; if (q.t > q.life) { SMK.list.splice(i, 1); continue; } q.x += (q.vx + Math.sin(q.t * 2.3 + i) * 0.05) * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
  for (const q of SMK.list) { const u = q.t / q.life; P0[k * 3] = q.x; P0[k * 3 + 1] = q.y; P0[k * 3 + 2] = q.z; A0[k] = q.a * Math.min(1, u * 6) * (1 - u); S0[k] = q.s * (1 + u * 3.5); k++; }
  for (let i = k; i < SMK.max; i++) A0[i] = 0;
  g.attributes.position.needsUpdate = g.attributes.alpha.needsUpdate = g.attributes.size.needsUpdate = true; g.setDrawRange(0, Math.max(1, k));
}
GK.smoke = SMK;

/* ================= 堂口地點 ================= */
let SITES = null;
function anchorXZ(a) { return { x: a.cx !== undefined ? a.cx : a.x, z: a.cz !== undefined ? a.cz : a.z }; }
function ensureSites() {
  if (SITES) return SITES; const A = W.anchors; if (!A || !A.station || !W.nearestEdge) return null;
  SITES = []; const pol = A.police ? anchorXZ(A.police) : null, st0 = anchorXZ(A.station); // 開新遊戲站的車站前廣場旁邊不要有堂口
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // 每次開遊戲堂口都在同一個地方
  for (const g of GANGS) for (const id of g.turf) {
    const a = A[id]; if (!a) continue; const c0 = anchorXZ(a); let got = null;
    for (let i = 0; i < 160 && !got; i++) { // 先找人行道、騎樓（不在車道上）；找不到才站在小巷子的路邊（台灣很多路沒有人行道）
      const tier = i < 110 ? 0 : 1, r = 16 + rnd() * 62, an = rnd() * TAUp, px = c0.x + Math.cos(an) * r, pz = c0.z + Math.sin(an) * r;
      const ne = W.nearestEdge(px, pz, 26); if (!ne || ne.e.mw) continue; const rd = W.roads[ne.e.ri]; if (!rd || (tier && rd.w > 7.5)) continue;
      const q0 = W.edgePt(ne.e, ne.s, 0), side = ((px - ne.x) * -q0.dz + (pz - ne.z) * q0.dx) >= 0 ? 1 : -1, off = tier ? rd.w / 2 - 0.7 : rd.sw ? rd.w / 2 + Math.min(rd.sw - 0.5, 2.3) : rd.w / 2 + 1.3;
      const q = W.edgePt(ne.e, ne.s, side * off); if (W.hitsSolid(q.x, q.z, tier ? 1.0 : 1.3) || (!tier && onRd(q.x, q.z))) continue;
      if ((pol && U.dist(q.x, q.z, pol.x, pol.z) < 90) || U.dist(q.x, q.z, st0.x, st0.z) < 45) continue;
      if (SITES.some(s => U.dist(s.x, s.z, q.x, q.z) < 40)) continue;
      const rx = q0.x, rz = q0.z; got = { x: q.x, z: q.z, yaw: Math.atan2(rx - q.x, rz - q.z), gid: g.id, turf: id, tname: a.name || id, e: ne.e, s: ne.s, side, rx, rz, cool: 0, road: tier };
    }
    if (got) SITES.push(got);
  }
  return SITES;
}
GK.sites = () => ensureSites() || [];
function onRd(x, z) { if (W.onRoad(x, z)) return true; const ne = W.nearestEdge(x, z, 12); return !!ne && ne.d < W.roads[ne.e.ri].w / 2 + 0.4; } // 路口、轉角 onRoad 有時判斷不到：再看離路中心多遠
function makeSlots(s, k) { // 老大站在靠房子那邊面向馬路，其他人圍一圈
  const out = [], bx = s.x - Math.sin(s.yaw) * 0.55, bz = s.z - Math.cos(s.yaw) * 0.55; out.push({ x: bx, z: bz, yaw: s.yaw });
  for (let i = 1; i < k; i++) {
    const a = s.yaw + Math.PI * 0.15 + (i - 1) / Math.max(1, k - 1) * Math.PI * 1.7; let r = 1.55 + (i % 2) * 0.35, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
    for (let t = 0; t < 4 && (W.hitsSolid(x, z, 0.4) || (!s.road && onRd(x, z))); t++) { r *= 0.75; x = s.x + Math.sin(a) * r; z = s.z + Math.cos(a) * r; }
    out.push({ x, z, yaw: Math.atan2(s.x - x, s.z - z) });
  }
  return out;
}

/* ================= 成員、整群 ================= */
function member(c, slot, boss, o) {
  const g = c.g, sp = specOf(g, boss), s = slot || c.site, w = boss ? g.bossW : (c.armed ? pick(g.weapons.filter(Boolean)) : pick(g.weapons));
  const used = c.list.map(m => m.name), nm = boss ? g.boss : pick(NAMES.filter(x => used.indexOf(x) < 0));
  const n = E.spawnNPC(Object.assign({ type: 'gang', name: nm, x: s.x, z: s.z, yaw: s.yaw || 0, hp: boss ? 170 : U.randi(110, 140), state: 'gang', look: farLook(sp), keep: true, umb: false, speed: 1.4 }, o || {}));
  n.y = W.groundY(n.x, n.z); n.h.lkSpec = sp; n.crew = c; n.gang = g; n.boss = !!boss; n.gw = w || null; n.slot = s;
  n.tat = sp.body !== 'Business_Male_01' && Math.random() < g.tat; n.pat = g.pat && sp.body !== 'Business_Male_01' && Math.random() < (g.pats || 0) ? g.pat : null;
  n.chainOn = sp.body !== 'Business_Male_01' && Math.random() < (boss ? 0.95 : g.chain); n.smoker = Math.random() < (boss ? 0.6 : 0.45); n.betel = Math.random() < 0.6;
  n.ga = { k: 'stand', t: 0, dur: U.rand(3, 10) }; n.cd = U.rand(0.3, 1);
  c.list.push(n); return n;
}
function parkCar(s, spec) {
  const rd = W.roads[s.e.ri]; if (!rd) return null;
  for (const ds of [5, -5, 9, -9]) {
    const q = W.edgePt(s.e, s.s + ds, s.side * (rd.w / 2 - 1.25)), yaw = Math.atan2(q.dx, q.dz) + (s.side > 0 ? Math.PI : 0);
    if (W.hitsSolid(q.x, q.z, 1.2) || G.vehicles.some(v => U.dist(v.x, v.z, q.x, q.z) < 5.5)) continue;
    const v = E.spawnVehicle(spec.type, q.x, q.z, yaw, { color: spec.color, fuel: 0.9 }); v.gangCar = true; return v;
  }
  return null;
}
function spawnCrew(s, o) {
  o = o || {}; const g = GBY[s.gid], k = o.k || (MOB() ? 3 : U.randi(4, 6));
  const c = { g, site: s, slots: makeSlots(s, k + 1), list: [], mode: 'hang', heat: 0, stare: 0, warn: 0, bumps: 0, t: 0, gabT: U.rand(2, 6), id: (GK.nid = (GK.nid || 0) + 1) };
  member(c, c.slots[0], true); for (let i = 1; i <= k; i++) member(c, c.slots[i], false);
  if (g.car && o.car !== false) c.car = parkCar(s, g.car);
  if (!GK.lkUp && !MOB() && G.looks && G.looks.npc) { GK.lkUp = true; G.looks.npc.max += 8; } // 多留幾個合成模型（幫派的組合）
  GK.crews.push(c); return c;
}
function removeCrew(c) {
  for (const n of c.list) { dropGear(n); if (!n.removed) E.removeNPC(n); }
  if (c.car && !c.car.removed && P().veh !== c.car && U.dist(c.car.x, c.car.z, P().x, P().z) > 25 && !c.car.dead) E.removeVeh(c.car);
  const i = GK.crews.indexOf(c); if (i >= 0) GK.crews.splice(i, 1);
  if (GK.war && (GK.war.a === c || GK.war.d === c)) GK.war = null;
}
GK.spawnCrew = spawnCrew; GK.removeCrew = removeCrew;
GK.clear = function () { for (const c of GK.crews.slice()) removeCrew(c); GK.crews.length = 0; GK.war = null; GK.hits.length = 0; SMK.list.length = 0; };
const living = c => c.list.filter(alive);
const friend = g => (GK.rep[g.id] || 0) > G.t;

/* ================= 惹到他們 ================= */
const PSTART = { hit: 1, car: 1, aim: 1, gun: 1, taunt: 1 }; // 玩家先動手的：之後打傷、打死算犯罪
function arm(m) { if (m.gw && m.weapon !== m.gw) { m.weapon = m.gw; E.setHeld(m.h, m.gw); } }
function toFight(m) { arm(m); m.state = 'fight'; m.aggr = true; m.cd = U.rand(0.25, 0.9); m.losT = 0; m.ga = null; m.tgt = null; }
function holster(m) { m.weapon = null; E.setHeld(m.h, null); m.aggr = false; m.state = 'gang'; m.ga = { k: 'home', t: 0 }; m.tgt = null; }
function provoke(c, why, who) {
  if (GK.off || c.mode === 'hostile' || !living(c).length) return false;
  c.mode = 'hostile'; c.hT = 0; c.heat = G.t + 90; c.warn = 0; c.stare = 0; c.bumps = 0; c.why = why; c.pStart = !!PSTART[why]; GK.stats.provoked++;
  const lead = alive(who) && who.state !== 'down' ? who : living(c)[0]; if (lead) say(lead, pick(L[why] || L.stare), 2.8);
  for (const m of c.list) if (alive(m) && !m.air && m.state !== 'down') toFight(m);
  if (!c.backed && !c.attacker) c.backupAt = G.t + U.rand(8, 13);
  if (GK.rep[c.g.id] && GK.rep[c.g.id] < 1e9) GK.rep[c.g.id] = 0; // 繳過保護費也一樣，動手就翻臉
  if (U.dist(c.site.x, c.site.z, P().x, P().z) < 140) UI.sub('【' + c.g.name + '】的人拿出傢伙圍上來了！', 3);
  return true;
}
GK.provoke = provoke;
function backup(c) { // 叫人來：從玩家看不到的地方跑過來（三到四個，帶槍的比較多）
  c.backupAt = 0; c.backed = true; const p = P(), lead = living(c).find(m => m.state !== 'down'); if (lead) say(lead, pick(L.backup), 3);
  const k = MOB() ? 2 : U.randi(3, 4); let made = 0;
  for (let t = 0; t < 30 && made < k; t++) {
    const a = Math.random() * TAUp, r = U.rand(34, 50), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (W.hitsSolid(x, z, 0.6) || inView(x, z, 0.35) || !W.nearestEdge(x, z, 14)) continue;
    const m = member(c, { x, z, yaw: Math.atan2(p.x - x, p.z - z) }, false); m.gw = pick(['pistol', 'pistol', 'mpistol', 'knife', c.g.bossW]); m.slot = pick(c.slots); toFight(m); m.backup = true; made++;
  }
  if (made) { GK.stats.backups++; UI.sub('【' + c.g.name + '】叫來了支援！', 3); }
  return made;
}
GK.backup = backup;
function inView(x, z, cosLim) { const cam = G.camera; if (!cam) return false; cam.getWorldDirection(_v); const dx = x - cam.position.x, dz = z - cam.position.z, l = Math.hypot(dx, dz) || 1, fl = Math.hypot(_v.x, _v.z) || 1; return (dx * _v.x + dz * _v.z) / l / fl > (cosLim || 0.5); }
function watchPlayer(c, dt) { // 盯著看、撞人、偷車、剛鬧過事又回來
  const p = P(); if (p.dead || c.mode !== 'hang' || c.war) { c.stare = 0; return; }
  let near = null, nd = 1e9; for (const m of c.list) if (alive(m) && m.state === 'gang') { const d = U.dist(m.x, m.z, p.x, p.z); if (d < nd) { nd = d; near = m; } }
  if (!near) return;
  if (c.car && !c.car.removed && p.veh === c.car) { provoke(c, 'car', near); return; }
  if (nd < 30 && !(GK.seen[c.g.id] > G.t) && !friend(c.g)) { GK.seen[c.g.id] = G.t + 300; UI.sub('這一帶是【' + c.g.name + '】的地盤（' + c.g.desc + '）。別惹事。', 4.5); }
  if (p.veh || G.busy) { c.stare = Math.max(0, c.stare - dt); return; }
  const fr0 = friend(c.g);
  if (c.heat > G.t && nd < 9 && !fr0) { provoke(c, 'again', near); return; }
  if (nd < 0.8 && (p.speed || 0) > 2.6 && !(c.bumpT > G.t)) { // 撞到
    c.bumpT = G.t + 1.8; near.hitT = 0.6;
    if (fr0) say(near, '小心點啦，兄弟。', 2); else if (++c.bumps >= 2) { provoke(c, 'bump2', near); return; } else { say(near, pick(L.bump), 2.4); near.ga = { k: 'face', t: 0, dur: 4 }; }
  }
  if (nd < 2.5 && !fr0) { // 站很近一直盯著看
    c.stare += dt;
    if (c.stare > 2.4 && !(c.warnT > G.t)) {
      c.warnT = G.t + 2.7; c.warn++;
      if (c.warn >= 3) { provoke(c, 'stare', near); return; }
      say(near, pick(c.warn === 1 ? L.warn : L.warn2), 2.5); for (const m of c.list) if (alive(m) && m.state === 'gang' && U.dist(m.x, m.z, p.x, p.z) < 7) m.ga = { k: 'face', t: 0, dur: 4.5 };
      if (c.warn === 2) for (const m of living(c)) if (m.gw && WEAPONS[m.gw] && WEAPONS[m.gw].melee && m.state === 'gang') { m.weapon = m.gw; E.setHeld(m.h, m.gw); m.showW = G.t + 6; } // 第二次警告：亮出西瓜刀、球棒
    }
  } else { c.stare = Math.max(0, c.stare - dt * 0.6); if (nd > 10 && c.warn > 0 && !(c.warnT > G.t - 15)) c.warn = 0; }
}
GK.aimed = function (n) { // 拿槍指著他們
  const c = n.crew; if (!c || GK.off || c.mode === 'hostile') return;
  if (friend(c.g) && !(c.aimWarn > G.t - 6)) { c.aimWarn = G.t; say(n, '欸欸，自己人，槍放下！', 2.2); return; }
  provoke(c, 'aim', n);
};
GK.heard = function (x, z, r) { // 附近有人開槍、爆炸
  if (GK.off || GK.self) return; const p = P(), byP = U.dist(x, z, p.x, p.z) < 3;
  for (const c of GK.crews) { if (c.mode === 'hostile') continue; const d = U.dist(c.site.x, c.site.z, x, z); if (d > Math.min(r, 40)) continue;
    if (byP && d < 26) provoke(c, 'gun', null);
    else for (const m of living(c)) if (m.state === 'gang') { arm(m); m.showW = G.t + 10; m.ga = { k: 'face', t: 0, dur: 6, at: { x, z } }; }
  }
};

/* ================= 每個人的動作（entities.js 的 updateNPC 交過來） ================= */
GK.drive = function (n, dt, dP) {
  const c = n.crew; if (!c || GK.off) return false;
  const st = n.state; if (n.air || st === 'down') return false;
  if (st === 'fight') { // 原本的打鬥 AI 在追玩家
    if (c.mode === 'hostile') return false;
    if (n.lastBy === 'player') { provoke(c, 'hit', n); return false; }
    holster(n); // 被別的東西撞倒爬起來（不是玩家）：回堂口
  } else if (st !== 'gang') { // 打鬥 AI 放棄追了（太遠、玩家死了）
    if (c.mode === 'hostile' && dP < 70 && !P().dead) { toFight(n); return false; }
    holster(n);
  }
  act(n, dt, dP); return true;
};
function stepTo(n, tx, tz, sp, dt) { const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz); if (d < 0.03) return 0; const s = Math.min(sp, d / dt); n.x += dx / d * s * dt; n.z += dz / d * s * dt; W.collide(n, 0.35); n.yaw = U.angLerp(n.yaw, Math.atan2(dx, dz), Math.min(1, 9 * dt)); return s; }
function goTo(n, tx, tz, sp, dt) { // 直線走得到就直走，被房子擋住用 A* 繞路
  n.pT = (n.pT || 0) - dt;
  if (n.pT <= 0) { n.pT = 0.8 + Math.random() * 0.5; if (W.segHit(n.x, n.z, tx, tz, true)) { n.path = W.findPath(n.x, n.z, tx, tz, 3000); n.pi = 1; if (!n.path) n.pT = 2; } else n.path = null; }
  if (n.path) { while (n.pi < n.path.length - 1 && U.dist(n.x, n.z, n.path[n.pi][0], n.path[n.pi][1]) < 1.4) n.pi++; if (n.pi < n.path.length) return stepTo(n, n.path[n.pi][0], n.path[n.pi][1], sp, dt); }
  return stepTo(n, tx, tz, sp, dt);
}
const face = (n, x, z, k, dt) => { n.yaw = U.angLerp(n.yaw, Math.atan2(x - n.x, z - n.z), Math.min(1, k * dt)); };
function pickAct(n) {
  const c = n.crew; let k = n.boss ? pick(['stand', 'phone', 'talk', 'stand', 'look']) : pick(['stand', 'stand', 'talk', 'squat', 'squat', 'look']);
  if (k === 'squat' && c.list.filter(m => alive(m) && m.ga && m.ga.k === 'squat').length >= 2) k = 'stand';
  return { k, t: 0, dur: U.rand(7, 18) };
}
function act(n, dt, dP) {
  const c = n.crew, h = n.h, p = P(); let a = n.ga || (n.ga = pickAct(n)); a.t += dt;
  let sp = 0; const po = {};
  if (n.showW && G.t > n.showW && c.mode !== 'hostile' && a.k !== 'brawl' && a.k !== 'march') { n.showW = 0; n.weapon = null; E.setHeld(h, null); }
  switch (a.k) {
    case 'home': { const s = n.slot || c.site, d = U.dist(n.x, n.z, s.x, s.z); if (d < 0.4) { n.ga = pickAct(n); break; } if (d > 150 && !h.g.visible) { n.x = s.x; n.z = s.z; break; } sp = goTo(n, s.x, s.z, d > 12 ? 2.8 : 1.4, dt); break; }
    case 'march': { const t = a.to, d = U.dist(n.x, n.z, t.x, t.z); if (d > 1.5) sp = goTo(n, t.x + (n.h.seed - 2.5) * 0.8, t.z + (n.h.seed % 1 - 0.5) * 2, a.run ? 4.4 : 2.1, dt); break; }
    case 'brawl': sp = brawl(n, dt, a); po.aim = !!a.aim; break;
    case 'leave': { const t = a.to; sp = goTo(n, t.x, t.z, a.run ? 4.6 : 1.8, dt); break; }
    case 'cheer': face(n, a.at.x, a.at.z, 4, dt); po.wave = Math.sin(a.t * 3) > 0 ? 1 : 0; po.talk = true; if (a.t > a.dur) n.ga = { k: 'home', t: 0 }; break;
    case 'face': { const t = a.at || p; face(n, t.x, t.z, 7, dt); po.talk = n.sayT > G.t; if (a.t > a.dur) n.ga = pickAct(n); break; }
    default: { // 在堂口：站著、蹲著、聊天、講電話、看著馬路
      const s = n.slot || c.site; if (U.dist(n.x, n.z, s.x, s.z) > 0.7) { sp = goTo(n, s.x, s.z, 1.3, dt); break; }
      const tg = dP < 6 && !p.veh ? p : a.k === 'look' ? { x: c.site.rx, z: c.site.rz } : (a.k === 'stand' && n.boss) ? { x: c.site.rx, z: c.site.rz } : c.site;
      if (U.dist(n.x, n.z, tg.x, tg.z) > 0.3) face(n, tg.x, tg.z, 2.5, dt);
      if (a.k === 'squat') po.cower = true; else if (a.k === 'phone') po.phone = true; else if (a.k === 'talk') po.talk = true; else po.habit = true;
      if (a.t > a.dur) n.ga = pickAct(n);
    }
  }
  if (n.removed) return;
  n.y = W.groundY(n.x, n.z); n.phase += dt * sp * 2.3;
  let look = 0; if (dP < 6 && sp < 0.1 && a.k !== 'face' && a.k !== 'brawl') { look = Math.atan2(p.x - n.x, p.z - n.z) - n.yaw; while (look > Math.PI) look -= TAUp; while (look < -Math.PI) look += TAUp; if (Math.abs(look) > 1.9) look = 0; }
  const melee = n.weapon && WEAPONS[n.weapon] && WEAPONS[n.weapon].melee;
  E.pose(h, { phase: n.phase, spd: sp, amp: sp > 0.05 ? (sp > 3 ? 1 : 0.5) : 0, attack: n.atkT / (n.atkDur || 0.3), kind: melee ? 'swing' : (n.atkKind || 'cross'), aim: !!po.aim, hit: n.hitT,
    habit: !!po.habit, talk: sp < 0.05 && (!!po.talk || n.sayT > G.t), phone: !!po.phone, cower: !!po.cower && sp < 0.05, wave: po.wave || 0, guard: a.k === 'brawl' && !n.weapon && sp < 3 ? 1 : 0, look });
  h.g.rotation.set(0, n.yaw, 0); h.g.position.set(n.x, n.y, n.z);
}
/* 火拼：找最近的敵人，近戰揮刀、揮棍、出拳，有槍的保持距離開槍 */
function foeOf(n) { const w = GK.war; if (!w) return null; const other = n.crew === w.a ? w.d : w.a; let best = null, bd = 1e9; for (const m of other.list) { if (!alive(m) || m.air || (m.state !== 'gang' && m.state !== 'down')) continue; const d = U.dist(n.x, n.z, m.x, m.z) + (m.state === 'down' ? 6 : 0) + (m.ga && m.ga.k === 'leave' ? 25 : 0); if (d < bd) { bd = d; best = m; } } return best; }
function brawl(n, dt, a) {
  let o = n.tgt; if (!alive(o) || (o.state !== 'gang' && o.state !== 'down') || (n.tgtT || 0) < G.t) { o = n.tgt = foeOf(n); n.tgtT = G.t + 3; }
  a.aim = false; if (!o) return 0;
  const d = U.dist(n.x, n.z, o.x, o.z), w = n.weapon, wd = w && WEAPONS[w]; let sp = 0;
  if (wd && !wd.melee) {
    n.losT = (n.losT || 0) - dt; if (n.losT <= 0) { n.losT = 0.4; n.sees = !W.segHit(n.x, n.z, o.x, o.z); }
    if (d > 20 || !n.sees) sp = goTo(n, o.x, o.z, 3.8, dt);
    else { a.aim = true; face(n, o.x, o.z, 10, dt); n.cd -= dt; if (n.cd <= 0) shootNPC(n, o, d); if (d < 5) { const y = n.yaw; sp = stepTo(n, n.x - (o.x - n.x) / d, n.z - (o.z - n.z) / d, 1.4, dt); n.yaw = y; } }
  } else {
    if (d > 1.05 && !(n.atkT > 0) && !(n.hitT > 0.5)) sp = goTo(n, o.x, o.z, d > 3 ? 4.6 : 2.2, dt);
    face(n, o.x, o.z, 10, dt); n.cd -= dt;
    if (d < 1.45 && n.cd <= 0 && !(n.atkT > 0) && !(n.hitT > 0.55)) {
      const k = wd ? 'swing' : pick(['jab', 'cross', 'hook', 'kick', 'hookR', 'cross']), A = (G.models.ATK && G.models.ATK[k]) || { dur: 0.5, hit: 0.5 };
      n.atkKind = k; n.atkDur = A.dur; n.atkT = A.dur; n.cd = U.rand(0.8, 1.5);
      GK.hits.push({ t: G.t + A.dur * A.hit, src: n, tgt: o, dmg: wd ? wd.dmg * U.rand(0.35, 0.55) : U.rand(5, 10), wpn: !!wd });
      if (Sfx.vol(n.x, n.z) > 0.2) Sfx.swing();
      if (Math.random() < 0.25) say(n, pick(['砍死你！', '來啊！', '幹！', '給我倒！']), 1.4);
    }
  }
  return sp;
}
function shootNPC(n, o, d) {
  const w = n.weapon, ng = E.NPCGUN && E.NPCGUN[w];
  n.cd = (ng ? U.rand(ng.cd[0], ng.cd[1]) : U.rand(0.6, 1.2)) * 1.3;
  if (ng && ng.burst) { n.bn = (n.bn || 0) + 1; if (n.bn >= ng.burst) { n.bn = 0; n.cd = U.rand(ng.pause[0], ng.pause[1]) * 1.4; } }
  Sfx.shot((WEAPONS[w] && WEAPONS[w].snd) || w, Sfx.vol(n.x, n.z));
  const mx = n.x + Math.sin(n.yaw) * 0.5, mz = n.z + Math.cos(n.yaw) * 0.5, my = n.y + 1.35; FX.part(mx, my, mz, 'spark', 2, 1.5);
  const ux = (o.x - n.x) / (d || 1), uz = (o.z - n.z) / (d || 1);
  if (Math.random() < U.clamp(0.62 - d / 45, 0.14, 0.6)) { FX.tracer(mx, my, mz, o.x, o.y + 1.15, o.z); const dmg = ng ? (ng.near && d < ng.near ? ng.dmgN : ng.dmg) : 10; E.hurtNPC(o, dmg * 1.5, n, 'gun', ux, uz); }
  else { const ex = o.x + U.rand(-1.6, 1.6), ez = o.z + U.rand(-1.6, 1.6); FX.tracer(mx, my, mz, ex, o.y + U.rand(0.3, 2.2), ez); stray(n, mx, mz, ex, ez); }
  if (!(GK.panT > G.t)) { GK.panT = G.t + 1.5; GK.self = true; E.panic(n.x, n.z, 40, null, 'gun'); GK.self = false; }
  GK.shots = (GK.shots || 0) + 1;
}
function stray(n, ax, az, bx, bz) { // 流彈：玩家站在火線上會被打到
  const p = P(); if (p.dead || p.veh) return; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = U.clamp(((p.x - ax) * dx + (p.z - az) * dz) / L2, 0, 1.8);
  if (U.dist(ax + dx * t, az + dz * t, p.x, p.z) < 0.45 && Math.random() < 0.5) G.hurtPlayer(U.rand(5, 9), n);
}
function hitTick() {
  for (let i = GK.hits.length - 1; i >= 0; i--) {
    const q = GK.hits[i]; if (G.t < q.t) continue; GK.hits.splice(i, 1);
    const n = q.src, o = q.tgt; if (!alive(n) || !alive(o) || n.state === 'down' || n.air) continue;
    const d = U.dist(n.x, n.z, o.x, o.z); if (d > 1.9) continue;
    Sfx.punch(Sfx.vol(o.x, o.z) * (q.wpn ? 1.2 : 0.9)); E.hurtNPC(o, q.dmg, n, 'melee', (o.x - n.x) / (d || 1), (o.z - n.z) / (d || 1));
    if (alive(o) && o.hp < 30 && o.state === 'gang' && Math.random() < 0.3) { o.state = 'down'; o.downT = U.rand(2, 4); } // 被砍倒在地上
  }
}

/* ================= 火拼 ================= */
function warFrom(c) { // 從玩家看不到的地方、離堂口 45～60 m 出發
  const p = P(); let best = null;
  for (let t = 0; t < 40; t++) {
    const a = Math.random() * TAUp, r = U.rand(44, 60), x = c.site.x + Math.cos(a) * r, z = c.site.z + Math.sin(a) * r;
    if (W.hitsSolid(x, z, 1.2) || W.onRoad(x, z) || !W.nearestEdge(x, z, 16)) continue;
    if (U.dist(x, z, p.x, p.z) < 25) continue; const vis = inView(x, z, 0.3);
    if (!best || (best.vis && !vis)) best = { x, z, vis }; if (!vis) break;
  }
  return best;
}
function startWar(c, rid) {
  if (GK.war || !c || c.mode !== 'hang' || c.attacker || living(c).length < 2) return null;
  const rg = GBY[rid || pick(c.g.rivals)], from = warFrom(c); if (!rg || !from) return null;
  const k = MOB() ? 3 : U.randi(4, 6), a = { g: rg, site: { x: from.x, z: from.z, yaw: 0, rx: from.x, rz: from.z }, slots: [], list: [], mode: 'war', attacker: true, armed: true, war: true, t: 0, id: (GK.nid = (GK.nid || 0) + 1) };
  for (let i = 0; i < k; i++) {
    const x = from.x + U.rand(-2, 2), z = from.z + U.rand(-2, 2), m = member(a, { x, z, yaw: Math.atan2(c.site.x - x, c.site.z - z) }, i === 0 && Math.random() < 0.5);
    W.collide(m, 0.35); if (!m.gw) m.gw = pick(['knife', 'bat', 'knife']); arm(m); m.ga = { k: 'march', t: 0, to: { x: c.site.x, z: c.site.z } };
  }
  GK.crews.push(a); c.war = true; GK.war = { a, d: c, t: 0, phase: 'march', x: c.site.x, z: c.site.z }; GK.stats.wars++;
  if (U.dist(c.site.x, c.site.z, P().x, P().z) < 160) UI.sub('（遠處傳來叫囂）【' + rg.name + '】的人帶著傢伙往【' + c.g.name + '】的' + c.g.hall + '殺過去了！', 4.5);
  return GK.war;
}
GK.startWar = startWar;
function endWar(w, win) {
  w.phase = 'end'; w.t2 = 0; w.win = win; w.d.war = false; w.d.warCool = G.t + U.rand(240, 420); GK.warT = Math.max(GK.warT, U.rand(90, 150) * (MOB() ? 1.6 : 1)); /* 剛打完：這個堂口一陣子不會再被打，下一場也隔久一點 */ const lose = win === w.a ? w.d : win === w.d ? w.a : null;
  for (const m of w.d.list) if (alive(m) && (m.state === 'gang' || m.state === 'down')) { if (m.state === 'down') continue; m.weapon = null; E.setHeld(m.h, null); m.ga = win === w.d ? { k: 'cheer', t: 0, dur: U.rand(3, 5), at: { x: w.a.site.x, z: w.a.site.z } } : { k: 'home', t: 0 }; }
  for (const m of w.a.list) if (alive(m) && m.state === 'gang') { m.ga = { k: 'leave', t: 0, to: { x: w.a.site.x, z: w.a.site.z }, run: win !== w.a }; }
  const sh = win ? living(win).find(m => m.state === 'gang') : null, sl = lose ? living(lose).find(m => m.state === 'gang') : null;
  if (sh) say(sh, pick(L.win), 3); if (sl) say(sl, pick(L.lose), 2.5);
  if (U.dist(w.x, w.z, P().x, P().z) < 160) UI.sub(win ? '【' + win.g.name + '】打贏了這場火拼。' : '火拼不了了之，兩邊各自撤退。', 3.5);
}
function warTick(dt) {
  const w = GK.war; if (!w) return; w.t += dt;
  const A = living(w.a), D = living(w.d), p = P();
  if (w.phase === 'march') {
    const lead = A.find(m => m.state === 'gang'); if (!lead) { endWar(w, w.d); return; }
    const d = U.dist(lead.x, lead.z, w.x, w.z);
    if (d < 32 && !w.seen) { w.seen = true; const dl = D.find(m => m.state === 'gang'); if (dl) say(dl, pick(L.warSee), 2.6); for (const m of D) if (m.state === 'gang') { arm(m); m.ga = { k: 'face', t: 0, dur: 20, at: lead }; } for (const m of A) if (m.ga && m.ga.k === 'march') m.ga.run = true; say(lead, pick(L.warIn), 2.6); }
    if (d < 12 || w.t > 55) {
      w.phase = 'fight'; w.t = 0;
      for (const m of A.concat(D)) if (m.state === 'gang') { arm(m); m.ga = { k: 'brawl', t: 0 }; m.tgt = null; m.cd = U.rand(0.1, 0.7); }
      GK.self = true; E.panic(w.x, w.z, 30, null, 'hit'); GK.self = false;
      if (U.dist(w.x, w.z, p.x, p.z) < 160) UI.sub('【' + w.a.g.name + '】和【' + w.d.g.name + '】火拼起來了！', 3);
    }
  } else if (w.phase === 'fight') {
    const fled = m => m.ga && m.ga.k === 'leave', a1 = A.filter(m => (m.state === 'gang' || m.state === 'down') && !fled(m)), d1 = D.filter(m => m.state === 'gang' || m.state === 'down'); /* 打不過跑掉的不算（也不會再被叫回來打） */
    if (!a1.length || !d1.length || w.t > 140) { endWar(w, !a1.length && d1.length ? w.d : !d1.length && a1.length ? w.a : null); return; }
    for (const m of a1.concat(d1)) if (m.state === 'gang' && m.ga && m.ga.k !== 'brawl') { arm(m); m.ga = { k: 'brawl', t: 0 }; }
    if (w.t > 25) for (const m of a1) if (m.hp < 35 && m.state === 'gang' && Math.random() < dt * 0.3) { m.ga = { k: 'leave', t: 0, to: { x: w.a.site.x, z: w.a.site.z }, run: true }; say(m, pick(L.lose), 2); } // 打不過的先跑
  } else if (w.phase === 'end') {
    w.t2 += dt;
    for (const m of w.a.list) if (alive(m) && m.state === 'gang' && (U.dist(m.x, m.z, p.x, p.z) > 70 || (!m.h.g.visible && w.t2 > 6) || w.t2 > 40)) { dropGear(m); E.removeNPC(m); }
    if (!w.a.list.some(m => !m.removed && alive(m)) && w.t2 > 4) { const a = w.a; GK.war = null; if (!living(a).length) for (const m of a.list) if (!m.removed && U.dist(m.x, m.z, p.x, p.z) > 60) { dropGear(m); E.removeNPC(m); } a.mode = 'gone'; }
  }
}

/* ================= 跟他們說話 ================= */
GK.interact = function () {
  if (GK.off) return null; const p = P(); if (p.veh || p.dead) return null;
  let best = null, bd = 2.4; for (const c of GK.crews) { if (c.mode !== 'hang' || c.attacker || c.war) continue; for (const m of c.list) { if (!alive(m) || m.state !== 'gang') continue; const d = U.dist(m.x, m.z, p.x, p.z); if (d < bd) { bd = d; best = m; } } }
  if (!best) return null; const m = best; return { label: '和' + m.gang.name + '的' + m.name + '說話', act: () => GK.talk(m) };
};
function turfName(g) { const s = ensureSites() || [], t = s.find(q => q.gid === g.id); return t ? t.tname : '那一帶'; }
GK.talk = function (m) {
  const c = m.crew, g = c.g, p = P(), who = g.name + '・' + m.name; m.ga = { k: 'face', t: 0, dur: 8 };
  if (friend(g)) return UI.dialog({ name: who, lines: [pick(L.friend)], choices: [{ text: '最近有什麼消息？', fn: () => UI.sub(m.name + '：' + pick(['聽說【' + GBY[g.rivals[0]].name + '】最近在' + turfName(GBY[g.rivals[0]]) + '那邊很囂張。', '條子最近查很嚴，身上別帶太多傢伙。', '夜市那邊晚上比較亂，小心點。', '有人找你麻煩就報' + g.name + '的名字。']), 4.5) }, { text: '沒事，路過。', fn: () => {} }] });
  const lines = [m.boss ? '少年仔，這裡是' + g.name + '的地盤。有什麼事？' : '你誰啊？這裡是' + g.name + '的，有事去找我們' + g.boss + '。'];
  UI.dialog({ name: who, lines, choices: [
    { text: '繳保護費（$' + g.fee + '）', fn: () => {
      if (p.money < g.fee) { say(m, '沒錢還敢來？滾！', 2.4); c.warn = Math.max(c.warn, 1); return; }
      p.money -= g.fee; if (Sfx.cash) Sfx.cash(); GK.rep[g.id] = G.t + 900; say(m, '算你識相。', 2.4); UI.sub('你繳了保護費給【' + g.name + '】，這陣子他們不會找你麻煩。', 4); } },
    { text: '我想跟你們混', fn: () => {
      if (GK.job) { say(m, '先把上次交代的事情辦好再說。', 2.6); return; }
      const rv = g.rivals.map(id => GBY[id]); GK.job = { g, rivals: g.rivals.slice(), need: 3, got: 0 };
      UI.sub(g.boss + '：想進' + g.name + '？先去把【' + rv.map(r => r.name).join('】或【') + '】的人收拾三個，再回來找我。（' + rv.map(r => r.name + '在' + turfName(r)).join('、') + '）', 6); } },
    { text: '嗆聲：這條街什麼時候變你們的？', fn: () => provoke(c, 'taunt', m) },
    { text: '沒事，路過。', fn: () => say(m, '沒事就滾遠一點。', 2) },
  ] });
};
function jobKill(n) {
  const j = GK.job; if (!j || !n.gang || j.rivals.indexOf(n.gang.id) < 0) return;
  j.got++; if (j.got < j.need) { UI.sub('【' + j.g.name + '】交代的事：' + j.got + ' / ' + j.need, 2.5); return; }
  GK.job = null; GK.rep[j.g.id] = 1e12; P().money += 1200; if (Sfx.cash) Sfx.cash();
  UI.sub(j.g.boss + '（電話）：好，有你的！以後就是【' + j.g.name + '】的自己人了。（+$1200，他們的人不會再找你麻煩）', 6);
}

/* ================= 包住 entities.js 的幾個函式 ================= */
{ const h0 = E.hurtNPC; E.hurtNPC = function (n, dmg, by, kind) {
    const c = n && n.crew, was = c && n.hp > 0; if (c && !GK.off) { n.lastBy = by; if (by === 'player' && n.hp > 0) provoke(c, kind === 'car' ? 'car' : 'hit', n); }
    const r = h0.apply(this, arguments);
    if (was && n.hp <= 0 && !GK.off) { if (by === 'player') { jobKill(n); if (c.pStart) G.crime(3, n.x, n.z, { kind: 'kill' }); const m = living(c).find(q => q.state !== 'down'); if (m) say(m, pick(L.kill), 2.4); } }
    else if (was && by === 'player' && c.pStart && !GK.off && !(c.crT > G.t)) { c.crT = G.t + 4; G.crime(1, n.x, n.z, { kind: kind === 'gun' ? 'gun' : 'hit' }); }
    return r; }; }
{ const i0 = E.intimidate; E.intimidate = function (n) { if (n && n.crew) { if (alive(n) && !GK.off) GK.aimed(n); return false; } return i0.apply(this, arguments); }; }
{ const p0 = E.panic; E.panic = function (x, z, r, except, kind) { if (!GK.self && (kind === 'gun' || (!kind && r >= 30))) GK.heard(x, z, r); return p0.apply(this, arguments); }; }
{ const MS0 = G.missions; if (MS0 && MS0.blips) { const b0 = MS0.blips; MS0.blips = function () { const a = b0.apply(this, arguments); if (!GK.off) blips(a); return a; }; } }
function blips(out) {
  const p = P();
  for (const c of GK.crews) {
    if (c.attacker) { if (GK.war && GK.war.a === c) for (const m of living(c)) out.push({ x: m.x, z: m.z, color: c.g.css, r: 3, edge: false }); continue; }
    if (U.dist(c.site.x, c.site.z, p.x, p.z) > 320) continue;
    out.push({ x: c.site.x, z: c.site.z, color: c.g.css, r: 4.5, edge: false, pulse: c.mode === 'hostile' || !!c.war, ch: c.g.ch });
    if (c.mode === 'hostile') for (const m of living(c)) if (m.state === 'fight') out.push({ x: m.x, z: m.z, color: '#ff4d4d', r: 3, edge: false });
  }
  if (GK.job) for (const c of GK.crews) if (!c.attacker && GK.job.rivals.indexOf(c.g.id) >= 0) out.push({ x: c.site.x, z: c.site.z, color: '#ffe14d', r: 6, edge: true, pulse: true });
}
GK.dmgK = 0.6; // 幫派的人打玩家（刀棍、開槍）傷害打六折：一整群圍上來時才有幾秒可以反應（跑、還手）
function wrapHurt() { // main.js 比這個檔案晚載入：載入完再包 G.hurtPlayer
  const h0 = G.hurtPlayer; if (typeof h0 !== 'function' || h0.gk) return;
  const f = function (d, src) { if (src && src.crew && !GK.off) { const a = Array.prototype.slice.call(arguments); a[0] = d * GK.dmgK; return h0.apply(this, a); } return h0.apply(this, arguments); }; f.gk = true; G.hurtPlayer = f;
}
function wrapST() { // 自我檢查跑的時候先把幫派收掉（不然別的測試會被打擾）；幫派自己的那段檢查會再打開
  wrapHurt(); const st = window.SelfTest; if (typeof st !== 'function' || st.gk) return;
  const f = function () { GK.clear(); GK.off = true; try { return st.apply(this, arguments); } finally { GK.off = false; } }; f.gk = true; window.SelfTest = f;
}
if (typeof window !== 'undefined') window.addEventListener('load', wrapST);

/* ================= 每格 ================= */
function crewTick(c, dt) {
  c.t += dt; const p = P(), dS = U.dist(c.site.x, c.site.z, p.x, p.z);
  if (c.mode === 'hostile') {
    c.hT += dt; let act0 = 0; for (const m of c.list) if (alive(m) && (m.state === 'fight' || m.state === 'down')) act0++;
    if (c.backupAt && G.t > c.backupAt && act0 && dS < 200) backup(c);
    if (p.dead || (act0 === 0 && c.hT > 2) || (dS > 130 && c.hT > 8)) { c.mode = 'hang'; c.backupAt = 0; for (const m of c.list) if (alive(m) && m.state !== 'down') holster(m); }
  } else if (c.mode === 'hang') {
    watchPlayer(c, dt);
    c.gabT -= dt; if (c.gabT <= 0 && dS < 34) { // 聊天
      c.gabT = U.rand(5, 10); const ms = living(c).filter(m => m.state === 'gang' && m.ga && m.ga.k !== 'home'); if (ms.length >= 2) { const a = pick(ms), b = pick(ms.filter(m => m !== a)), ln = Math.random() < 0.3 ? pick(GCHAT[c.g.id]) : pick(CHAT); say(a, ln[0], 2.8); c.reply = { m: b, t: G.t + 2.6, s: ln[1], to: a }; }
    }
    if (c.reply && G.t > c.reply.t) { const r = c.reply; c.reply = null; if (alive(r.m) && r.m.state === 'gang') { say(r.m, r.s, 2.8); if (r.m.ga && r.m.ga.k !== 'squat') r.m.ga = { k: 'face', t: 0, dur: 3, at: r.to }; } }
  }
  for (const m of c.list) if (!alive(m) && !m.removed && m.deadT > 30 && (!m.h.g.visible || m.deadT > 60)) { dropGear(m); E.removeNPC(m); } // 屍體（keep 不會被 entities.js 收掉）
  if (dS < 45 && c.mode === 'hang') for (const m of c.list) if (alive(m) && m.betel && m.state === 'gang' && Math.random() < dt * 0.025 && G.vfx && G.vfx.decal) { // 吐檳榔汁
    const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw); G.vfx.decal('splat', m.x + fx * 0.9, 0, m.z + fz * 0.9, { size: U.rand(0.1, 0.16), life: 150, fade: 30, alpha: 0.85, tint: [0.62, 0.3, 0.26] }); GK.spits = (GK.spits || 0) + 1;
    if (Math.random() < 0.4) say(m, pick(L.spit), 1.4);
  }
}
function gearTick(dt) {
  for (const c of GK.crews) for (const n of c.list) {
    if (n.removed) { dropGear(n); continue; }
    if (n.h.sk && !n.dressed) dress(n);
    wearGear(n, dt);
  }
}
function wearGear(n, dt) { // 一個人的金項鍊、香菸跟著骨架（任務人物豹哥也用這個）
  {
    const inst = n.h.sk, vis = !!inst && n.h.g.visible && n.hp > 0 && !n.air && n.state !== 'down';
    if (!vis) { if (n.gear) for (const k in n.gear) if (n.gear[k] && n.gear[k].isObject3D && n.gear[k].parent === G.scene) n.gear[k].visible = false; return; }
    const g = gearOf(n), av = inst.av;
    if (g.chain) follow(g.chain, inst.bones.spine, av.ref.spine);
    if (g.cig) {
      const busy = !!n.weapon || n.state === 'fight' || (n.ga && (n.ga.k === 'brawl' || n.ga.k === 'march' || n.ga.k === 'phone'));
      if (busy || !inst.bones.handR) g.cig.visible = false;
      else {
        follow(g.cig, inst.bones.handR, av.ref.handR, CIGO);
        const drag = (G.t + n.h.seed * 3) % 9; g.ember.scale.setScalar(drag < 1.2 ? 1.5 : 1);
        n.smT = (n.smT || 0) - dt; if (n.smT <= 0) { n.smT = drag < 1.2 ? 0.09 : 0.32; g.ember.getWorldPosition(_v); puff(_v.x, _v.y + 0.01, _v.z); }
        if (drag > 2.2 && drag < 2.2 + dt * 1.01 && inst.bones.head) { inst.bones.head.getWorldPosition(_v); puff(_v.x + Math.sin(n.yaw) * 0.12, _v.y + 0.02, _v.z + Math.cos(n.yaw) * 0.12, true); } // 吐一口煙
      }
    }
  }
}
/* 晚上（怪物出沒的時間）街上的人只剩十分之一：十個堂口只有一個還有人站著，其他的趁沒人看到時散掉 */
const home = s => !!(E.isNight && E.isNight()) && W.hash(Math.round(s.x) + 5, Math.round(s.z) - 3) > (E.NIGHTK || 0.1);
function spawnTick() {
  const S = ensureSites(); if (!S) return; const p = P(), max = MOB() ? 2 : 3, hr = G.clock;
  for (const c of GK.crews.slice()) { if (c.attacker) { const war = GK.war && GK.war.a === c; if (!c.list.some(m => !m.removed) || (!war && c.mode !== 'hostile' && c.list.every(m => m.removed || U.dist(m.x, m.z, p.x, p.z) > 110))) removeCrew(c); continue; } /* 火拼完：活著的走掉時收掉、屍體 crewTick 收 */ const d = U.dist(c.site.x, c.site.z, p.x, p.z); if (c.mode !== 'hostile' && !c.war && (d > 250 || (home(c.site) && d > 35 && !inView(c.site.x, c.site.z, 0.4)))) removeCrew(c); else if (!living(c).length && d > 90) { c.site.cool = G.t + 600; removeCrew(c); } } // 被滅掉的堂口 10 分鐘後才會再有人
  if (GK.crews.filter(c => !c.attacker).length >= max) return;
  const cand = S.filter(s => !GK.crews.some(c => c.site === s) && !(s.cool > G.t)).map(s => ({ s, d: U.dist(s.x, s.z, p.x, p.z) })).filter(o => o.d < 190 && o.d > 32).sort((a, b) => a.d - b.d);
  for (const o of cand) { const g = GBY[o.s.gid], on = (hr >= g.hours[0] && hr < g.hours[1]) || (hr + 24 >= g.hours[0] && hr + 24 < g.hours[1]); if (!on || home(o.s)) continue; if (o.d < 75 && inView(o.s.x, o.s.z, 0.45)) continue; spawnCrew(o.s); break; }
}
GK.update = function (dt) {
  if (GK.off) { if (GK.crews.length) GK.clear(); return; }
  if (!G.started || !G.player) return;
  GK.tickT -= dt; if (GK.tickT <= 0) { GK.tickT = 1; spawnTick(); wrapST();
    for (const c of GK.crews) if (U.dist(c.site.x, c.site.z, P().x, P().z) < 130 && G.looks && G.looks.npcPick) for (const m of c.list) if (alive(m) && !m.h.sk) G.looks.npcPick(m.h, null); // 先把真人模型組好，走近時就換上
    GK.warT -= 1; if (GK.warT <= 0) { GK.warT = U.rand(110, 210) * (MOB() ? 1.6 : 1); const c = GK.crews.filter(q => !q.attacker && q.mode === 'hang' && !(q.warCool > G.t) && living(q).length >= 3).map(q => ({ q, d: U.dist(q.site.x, q.site.z, P().x, P().z) })).filter(o => o.d < 115 && o.d > 12).sort((a, b) => a.d - b.d)[0]; if (!c || !startWar(c.q)) GK.warT = 25; }
  }
  for (const c of GK.crews) crewTick(c, dt);
  warTick(dt); hitTick(); gearTick(dt); smokeTick(dt);
};
{ const f0 = FX.update; FX.update = function (dt) { f0.call(this, dt); try { GK.update(dt); } catch (e) { if (!GK.err) { GK.err = String(e && e.stack || e); console.warn('gangs', e); } } }; }
})();
