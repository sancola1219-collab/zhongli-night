'use strict';
/* 路人對話：每次都隨機組出來。
   會影響說什麼、怎麼說的：個性（膽小、暴躁、豪爽、親切、愛八卦、隨和）、當下心情（開心、普通、累、煩、難過、緊張）與原因、
   跟你的交情（記得你對他好或壞）、身分（阿伯、學生、上班族…）、自己的背景（老家、愛吃什麼、在煩惱什麼）、時間、天氣、附近剛發生的事、你身上的狀態。 */
(function () {
const E = G.ent, T = G.talk = {};
const P = () => G.player;
const pick = a => a[Math.floor(Math.random() * a.length)];
const TRAIT = { timid: '膽小', grumpy: '暴躁', brave: '豪爽', friendly: '親切', nosy: '愛八卦', chill: '隨和' };
const FEEL = { happy: '心情很好', ok: '心情普通', tired: '很累', annoyed: '有點煩', sad: '心情低落', anxious: '很緊張' };
const WHY = {
  happy: ['今天發薪水', '剛剛刮刮樂中了兩百塊', '等一下要去約會', '孫子今天要回來吃飯', '期中考終於考完了', '老闆請全公司喝飲料', '今天天氣難得這麼好', '追的劇終於更新了'],
  ok: ['就普通的一天', '還不就那樣', '沒什麼特別的'],
  tired: ['加班加到現在', '昨天追劇追到三點', '小孩半夜一直哭', '送了一整天外送', '早上五點就起來擺攤', '連續上了十二個小時的班'],
  annoyed: ['剛剛被開了一張罰單', '機車又被拖吊了', '房東說要漲房租', '在公司被老闆罵', '下雨鞋子整雙都濕了', '排隊排了半小時還沒買到', '手機摔破了'],
  sad: ['跟另一半吵架了', '養了十年的狗上個月走了', '面試又沒上', '股票賠了一大筆', '家裡長輩生病住院'],
  anxious: ['最近治安好像不太好', '明天要考試', '剛剛看到有人在打架', '錢包好像掉了', '下禮拜要開刀'],
};
const FROM = ['平鎮', '楊梅', '龍潭', '新屋', '觀音', '八德', '大溪', '台北', '新竹', '苗栗', '台中', '高雄', '花蓮', '越南', '印尼', '泰國'];
const LIKE = ['大雞排', '客家粄條', '牛肉麵', '珍珠奶茶', '臭豆腐', '滷肉飯', '鹹酥雞', '豆花', '地瓜球', '炒米粉'];
const WORRY = { abei: ['膝蓋', '血壓', '孫子的功課'], ayi: ['菜價', '小孩的學費', '老公的身體'], student: ['期中考', '學測', '補習費'], office: ['業績', '房貸', '老闆'], tough: ['欠的錢', '地盤的事', '老大交代的事'], tourist: ['回去的車票', '迷路', '行李'],
  delivery: ['油錢', '單太少', '評分'], ama: ['孫子', '腳痛', '一個人住'], cop: ['最近的案子', '輪班', '上級'], def: ['房租', '工作', '錢不夠用'] };
const ROLE = { abei: '退休', ayi: '家庭主婦', student: '學生', office: '上班族', tough: '在道上混', tourist: '來玩的', delivery: '跑外送', ama: '退休', cop: '員警' };

/* ---------- 每個人的狀態 ---------- */
T.init = function (n) {
  if (n.bio) return;
  const id = n.persona ? n.persona.id : 'def';
  n.bio = { from: pick(FROM), like: pick(LIKE), worry: pick(WORRY[id] || WORRY.def), role: ROLE[id] || (n.keeper ? '開店的' : '上班族') };
  if (!n.feel) {
    const h = G.clock, t = n.trait || 'chill', w = { happy: 2, ok: 4, tired: 1, annoyed: 1, sad: 0.6, anxious: 0.4 };
    if (h < 5 || h >= 23) w.tired += 3; else if (h < 9) w.tired += 1.5;
    if (G.rain > 0.3) w.annoyed += t === 'grumpy' ? 3 : 1.5;
    if (G.life && G.life.weekend()) w.happy += 1.5;
    if (t === 'friendly') w.happy += 2; if (t === 'grumpy') w.annoyed += 2; if (t === 'timid') w.anxious += 1.2; if (t === 'chill') w.ok += 2;
    let s = 0; for (const k in w) s += w[k]; let r = Math.random() * s;
    for (const k in w) { r -= w[k]; if (r <= 0) { n.feel = k; break; } }
  }
  if (!n.why || n.whyFeel !== n.feel) { n.why = pick(WHY[n.feel] || WHY.ok); n.whyFeel = n.feel; }
};
/* 依個性與心情幫一句話加語氣 */
function say(n, s) {
  const t = n.trait || 'chill', f = n.feel, r = Math.random();
  if (t === 'grumpy' && r < 0.35) s = s.replace(/[。！]$/, '') + '啦。';
  else if (t === 'timid' && r < 0.4) s = '那個……' + s;
  else if (t === 'friendly' && r < 0.35) s = s.replace(/。$/, '～');
  else if (t === 'brave' && r < 0.3) s = '欸，' + s;
  if (f === 'tired' && Math.random() < 0.25) s = '（打哈欠）' + s;
  else if (f === 'annoyed' && Math.random() < 0.25) s = '（嘆氣）' + s;
  else if (f === 'sad' && Math.random() < 0.2) s = '（低著頭）' + s;
  return s;
}
const fill = (n, s) => s.replace(/\{from\}/g, n.bio.from).replace(/\{like\}/g, n.bio.like).replace(/\{worry\}/g, n.bio.worry).replace(/\{role\}/g, n.bio.role).replace(/\{why\}/g, n.why)
  .replace(/\{area\}/g, G.world.areaName(n.x, n.z)).replace(/\{tod\}/g, G.life ? G.life.tod() : '');
const rel = n => n.mood || 0;

/* ---------- 開場 ---------- */
function greet(n, met) {
  const h = G.clock, r = rel(n), t = n.trait, f = n.feel;
  const me = G.player.pname;
  if (met && r >= 3) return pick(me ? ['欸！' + me + '！最近好嗎？', '又遇到你了，' + me + '，真巧！', '嘿，' + me + '！'] : ['欸！是你啊！最近好嗎？', '又遇到你了，真巧！', '嘿，朋友！']);
  if (met && r >= 1) return pick(me ? ['喔，' + me + '，又是你。', '嗨，我記得你，你叫' + me + '對吧？', '你又來啦。'] : ['喔，又是你。', '嗨，我記得你。', '你又來啦。']);
  if (r <= -2) return pick(['又是你？幹嘛？', '……有什麼事嗎？', '你離我遠一點。']);
  if (met) return pick(['怎麼了，還有事嗎？', '又見面了。']);
  if (f === 'annoyed' && (t === 'grumpy' || Math.random() < 0.4)) return pick(['幹嘛？', '有事快說。', '嗯？什麼事？']);
  if (f === 'tired') return pick(['（打哈欠）嗯？', '……嗯？有事嗎？']);
  if (f === 'anxious') return pick(['你、你要做什麼？', '呃……有什麼事嗎？']);
  if (h < 5 || h >= 23) return pick(['這麼晚了，有事嗎？', '……你好？']);
  if (h < 11) return pick(['早安！', '早～', '早啊。']);
  if (h < 14) return pick(['午安。', '吃飽沒？', '你好。']);
  if (h < 18) return pick(['你好。', '嗨。', '午安～']);
  return pick(['晚安。', '你好。', '晚上好。']);
}

/* ---------- 話題：每次都依當下狀況挑 ---------- */
const PER = {
  abei: ['我年輕的時候這附近都是稻田啦。', '我每天早上都去老街溪那邊散步。', '現在的年輕人喔，都在滑手機。', '我在中壢住了五十年囉。', '騎車要戴安全帽捏，我孫子就是不聽。'],
  ama: ['阿嬤跟你說，晚上不要太晚回家。', '我孫子在台北上班，很少回來。', '你吃飽了沒？阿嬤這裡有橘子。', '仁海宮的媽祖很靈，有空去拜拜。'],
  ayi: ['今天市場的高麗菜一顆要一百。', '我兒子快考試了，我比他還緊張。', '這附近哪一間便當最好吃，問我就對了。', '我老公又忘記倒垃圾。'],
  student: ['等一下還要去補習班，好累。', '我{worry}爆炸了啦。', '放學去夜市吃{like}是我唯一的快樂。', '我們班有人說這附近晚上有飆車族。'],
  office: ['又要加班了，今天第三天。', '我{worry}壓力好大。', '火車又誤點，我差點遲到。', '下班只想回家躺平。'],
  tough: ['這條街是豹哥在顧的，你知道吧？', '最近條子巡得很勤。', '要不要買檳榔？算你便宜。', '少管閒事，日子比較好過。'],
  tourist: ['中壢的客家菜好好吃！', '請問車站怎麼走？我好像走錯了。', '這裡的招牌好多好熱鬧。', '我從{from}來玩的。'],
  delivery: ['今天單爆多，晚餐都沒時間吃。', '管理員又不讓我上樓。', '下雨天送餐最痛苦。', '我{worry}很煩惱。'],
  cop: ['最近這一帶不太平靜，晚上小心一點。', '騎車記得戴安全帽。', '有看到什麼可疑的人，記得打 110。'],
  hotel: ['我們這裡住一晚九百，有熱水。', '昨天有個客人退房忘了拿手機。'], lottery: ['昨天有人在我們這裡刮中一萬！', '頭獎累積好幾億了喔。'],
  netcafe: ['包夜比較划算啦。', '最近大家都在打那款新遊戲。'], laundry: ['下雨天烘衣機都被搶光。', '有人把衣服忘在這裡三天了。'],
  grocery: ['今天雞蛋又缺貨了。', '我這間店開三十年了。'], eatery: ['今天的滷肉滷得特別入味。', '早上五點就要起來備料。'], drinks: ['最近大家都點無糖。', '珍珠剛煮好的最好喝。'],
  clothes: ['這件是新款喔。', '最近流行寬鬆的。'], scooter: ['你機車多久沒換機油了？', '這附近的機車十台有八台是我修過的。'], pharmacy: ['換季很多人感冒。', '要多喝水喔。'], home: ['這裡是我家，你懂嗎？'],
};
const GEN = ['我是{from}人，搬來中壢好幾年了。', '我最愛吃{like}，每個禮拜都要吃。', '最近在煩惱{worry}的事。', '{area}這邊晚上很熱鬧。', '中壢的路真的很容易塞車。', '老街溪晚上散步很舒服。', '仁海宮的籤很準喔。', '中正公園假日人超多。', '車站前面又在施工了。', '夜市那攤大雞排真的有臉那麼大。'];
const RUMOR = ['聽說豹哥那群人最近在找人幫忙討債。', '倉庫那邊晚上好像有人在賣來路不明的東西，叫什麼阿龍的。', '彩券行昨天有人刮中一萬塊！', '阿義的修車廠什麼車都能烤漆，你懂我意思。', '運將老陳說最近缺人開計程車。', '夜市的阿珠姨雞排店在找人送外賣。', '小馬那群飆仔晚上都在河堤那邊比賽。', '聽說中壢分局最近一直在抓搶劫的。', '站前那間旅社很便宜，一晚九百。', '仁海宮拜完再去買刮刮樂，聽說比較會中。', '自助洗衣那邊半夜都沒人，可以去吹冷氣。'];
function context(n) { // 跟現在、跟你、跟附近發生的事有關的話
  const p = P(), out = [], h = G.clock;
  if (G.rain > 0.3) out.push(pick(['這雨一下就停不了。', '雨好大，我鞋子都濕了。', '午後雷陣雨又來了，煩。']));
  else if (h >= 11 && h < 16) out.push(pick(['今天好熱喔。', '太陽好大，要記得喝水。']));
  else if (h >= 22 || h < 5) out.push(pick(['這麼晚了你還在外面喔？', '晚上涼快多了。', '這時間只剩便利商店有開了。']));
  else if (h < 9) out.push(pick(['一大早的，要去上班嗎？', '早餐吃了沒？']));
  const lc = G.lastCrime; if (lc && G.t - lc.t < 120 && U.dist(lc.x || 0, lc.z || 0, n.x, n.z) < 90) out.push(pick(['剛剛那邊是不是出事了？好可怕。', '我剛剛有聽到很大的聲音耶……', '最近治安真的越來越差。']));
  if (p.wanted > 0) out.push(pick(['外面警察好多，在抓誰啊？', '你……你長得好像新聞上那個人……']));
  if (p.clean !== undefined && p.clean < 30) out.push(pick(['你……是不是很久沒洗澡了？', '你身上的味道……有點重喔。']));
  if (p.energy !== undefined && p.energy < 20) out.push(pick(['你臉色好差，是不是沒睡飽？', '你看起來快睡著了耶。']));
  if (p.food !== undefined && p.food < 20) out.push(pick(['你肚子在叫耶，哈哈。', '你是不是餓了？前面有在賣吃的。']));
  if (p.cur !== 'fist') out.push(pick(['你手上拿那個是要幹嘛……', '把那個收起來好不好……']));
  return out;
}
T.topic = function (n) {
  T.init(n);
  const id = n.persona ? n.persona.id : 'def', pool = [], cx = context(n);
  for (const s of (PER[id] || [])) pool.push(s, s);
  for (const s of GEN) pool.push(s);
  for (const s of cx) pool.push(s, s, s);
  if (n.feel !== 'ok') pool.push('今天' + (n.feel === 'happy' ? '心情超好，因為' : n.feel === 'tired' ? '累死了，' : n.feel === 'annoyed' ? '有夠煩，' : n.feel === 'sad' ? '有點難過，' : '有點不安，') + '{why}。');
  return say(n, fill(n, pick(pool)));
};
/* 路人跟路人之間的閒聊：一個人開話題，另一個人依自己的個性接話 */
const PAIRS = [
  [['晚餐要吃什麼？', '等一下吃什麼？'], ['夜市那攤{like}啦。', '隨便啦，你決定。', '我想吃{like}。']],
  [['你昨天有看那齣劇嗎？', '你有追最新那部嗎？'], ['有啊，結局超扯。', '還沒，不要爆雷！', '那個我看不下去。']],
  [['最近菜價漲好多。', '什麼都在漲。'], ['對啊，薪水都沒漲。', '只有薪水不漲。', '我都改吃泡麵了。']],
  [['等一下要不要去喝飲料？'], ['好啊，我要半糖少冰。', '我在減肥……好啦，喝一杯。', '你請客我就去。']],
  [['我老闆今天又發神經。', '我上司又在找麻煩。'], ['辭職啦，哈哈。', '忍一下，快發年終了。', '每個老闆都一樣啦。']],
  [['週末要不要去石門水庫？', '假日去大溪老街好不好？'], ['好啊，順便吃活魚。', '人會很多吧……', '我要加班啦。']],
  [['最近治安好像不太好。', '聽說這附近有人被搶。'], ['晚上少出門啦。', '真的假的？好可怕。', '警察都在幹嘛啦。']],
  [['捷運到底什麼時候通車？'], ['問了十年了啦。', '等我們老了吧。', '聽說快了……每年都聽說快了。']],
  [['這個月電費嚇死人。'], ['冷氣不要開整天啊。', '我家也是，熱到受不了。', '換變頻的啦。']],
  [['我{worry}好煩。'], ['別想太多了啦。', '會好起來的。', '走，我請你喝飲料。']],
];
const FEELPAIR = { happy: ['跟你說，{why}！', ['真的假的！恭喜啊！', '好好喔～', '那你要請客喔！']], tired: ['好累喔，{why}。', ['早點回家睡啦。', '辛苦了。', '我也好累……']],
  annoyed: ['煩死了，{why}。', ['真的很扯。', '別氣了啦。', '換作是我也會生氣。']], sad: ['唉……{why}。', ['別難過了，我陪你。', '會過去的。', '想哭就哭吧。']], anxious: ['我有點怕……{why}。', ['不要怕，我在。', '我們快點回家吧。', '應該沒事啦。']] };
E.chatPair = function (a, b) {
  T.init(a); T.init(b);
  let q, ans;
  if (a.feel !== 'ok' && FEELPAIR[a.feel] && Math.random() < 0.35) { q = FEELPAIR[a.feel][0]; ans = FEELPAIR[a.feel][1]; }
  else { const pr = pick(PAIRS); q = pick(pr[0]); ans = pr[1]; }
  let r = pick(ans);
  if (b.trait === 'grumpy' && Math.random() < 0.3) r = pick(['嗯。', '隨便。', '你很煩耶。']);
  if (b.trait === 'nosy' && Math.random() < 0.3) r = pick(['真的嗎？然後呢然後呢？', '你聽誰說的？']);
  return [say(a, fill(a, q)), say(b, fill(b, r))];
};

/* ---------- 你可以問他的問題，與他的反應 ---------- */
const QS = [
  { q: '你覺得中壢好住嗎？', a: [['很好啊，什麼都有。', { friendly: [1, '對嘛！我也這麼覺得。'], nosy: [1, '對吧！你住哪一區？'], def: [0.5, '嗯，還不錯。'] }],
    ['太吵了，到處都在施工。', { grumpy: [1, '對！吵死了！'], nosy: [0.5, '對啊，尤其車站那邊。'], friendly: [-0.2, '會嗎？我覺得還好啊。'], def: [0, '是有點吵啦。'] }],
    ['我才剛搬來。', { friendly: [1, '歡迎歡迎！有空去夜市逛逛。'], nosy: [1, '真的？從哪裡搬來的？'], def: [0.3, '喔，那慢慢會習慣的。'] }]] },
  { q: '你喜歡吃{like}嗎？', a: [['超愛！', { def: [1, '對吧！我就知道你識貨。'] }], ['沒吃過耶。', { friendly: [0.5, '一定要吃吃看！夜市就有。'], grumpy: [0, '那你白來了。'], def: [0.3, '有機會吃吃看啦。'] }], ['不太喜歡。', { grumpy: [-1, '……你不懂。'], def: [-0.3, '好吧，人各有所好。'] }]] },
  { q: '你是做什麼的？', a: [['跑外送。', { def: [0.5, '辛苦耶，最近單多嗎？'] }], ['自由業啦。', { nosy: [0, '自由業是做什麼？說清楚嘛。'], def: [0, '喔～感覺很自由。'] }], ['這不方便說。', { nosy: [-0.5, '神神秘秘的……'], timid: [-0.3, '喔……好、好。'], def: [0, '好啦，不問了。'] }]] },
  { q: '你相信算命嗎？', a: [['相信。', { def: [0.5, '仁海宮的籤真的很準，你去抽抽看。'] }], ['不信。', { def: [0, '鐵齒喔。'] }], ['看心情。', { friendly: [0.5, '哈哈，好答案。'], def: [0.3, '也是啦。'] }]] },
  { q: '你週末都在做什麼？', a: [['在家睡覺。', { def: [0.3, '我也是！睡飽最重要。'] }], ['出去玩。', { def: [0.5, '去哪玩？推薦一下。'] }], ['工作啊。', { def: [0.3, '假日也工作，辛苦了。'] }]] },
];
const reactOf = (n, map) => map[n.trait] || map.def;
const JOKES = ['我昨天想減肥，所以雞排只吃一半……另一半今天吃。', '我去算命，算命的說我四十歲以前會很窮。我問那之後呢？他說：之後你就習慣了。', '我的機車超省油，因為它一直都停在機車行。', '颱風天最開心的人是誰？是終於不用上班的我。', '你知道珍珠奶茶為什麼受歡迎嗎？因為它很「Q」引人。', '我每天都很早起……的那天就會遲到。', '我手機的電比我還有精神。'];

/* ---------- 對話主選單 ---------- */
function header(n) {
  const r = rel(n);
  return n.name + '（' + (TRAIT[n.trait] || '隨和') + '・' + FEEL[n.feel] + (r >= 3 ? '・跟你很熟' : r >= 1 ? '・對你有好感' : r <= -2 ? '・討厭你' : '') + '）';
}
function back(n, lines, extra) { UI.dialog({ name: header(n), lines, onEnd: () => menu(n, true) }); if (extra) extra(); }
function nearest(kind) {
  const p = P(), W = G.world; let best = null, bd = 1e9;
  const add = (x, z, name) => { const d = U.dist(x, z, p.x, p.z); if (d < bd && d > 4) { bd = d; best = { x, z, name, d }; } };
  if (kind === 'food') { for (const q of W.pois) if ((q.c === 'food' || q.c === 'convenience' || q.c === 'drink') && Math.abs(q.x - p.x) < 600 && Math.abs(q.z - p.z) < 600) add(q.x, q.z, q.name); for (const s of W.shops) if (s.id === 'food' || s.id === 'cvs') add(s.x, s.z, s.name); for (const r of W.rooms) if (r.type === 'eatery' || r.type === 'drinks' || r.type === 'grocery') add(r.x, r.z, r.name); }
  if (kind === 'sleep') { for (const r of W.rooms) if (r.type === 'hotel' || r.type === 'netcafe') add(r.x, r.z, r.name); }
  if (kind === 'hospital') for (const s of W.shops) if (s.id === 'hospital') add(s.x, s.z, s.name);
  if (kind === 'police' && W.anchors.police) add(W.anchors.police.cx, W.anchors.police.cz, '中壢分局');
  if (kind === 'bus') for (const b of (W.busStops || [])) add(b.x, b.z, '公車站');
  if (kind === 'wash') for (const r of W.rooms) if (r.type === 'laundry' || r.type === 'hotel') add(r.x, r.z, r.name);
  return best;
}
function menu(n, again) {
  T.init(n); const met = !!n.talked; n.talked = true;
  const p = P(), t = n.trait, f = n.feel, r = rel(n), ps = n.persona, armed = p.cur !== 'fist' && p.cur !== 'bat';
  if (n.hp <= 0 || n.removed) return;
  n.state = 'talk';
  // 心情很差又不熟：不想聊
  if (!again && ((f === 'annoyed' && (t === 'grumpy' || r < 0) && Math.random() < 0.6) || r <= -4)) {
    UI.dialog({ name: header(n), lines: [say(n, pick(['我現在沒心情聊天。', '可以不要煩我嗎？', '我很忙。']))], choices: [
      { text: '不好意思，打擾了', fn: () => { n.mood += 0.3; } },
      { text: '道歉（「剛剛是我不好」）', fn: () => { if (r < -1) { n.mood += 1.5; back(n, [say(n, pick(['……算了啦。', '好啦，知道就好。']))]); } else back(n, [say(n, '你又沒做什麼，道什麼歉？')]); } },
      { text: '嗆聲', fn: () => taunt(n) }, { text: '離開' }] });
    return;
  }
  const opts = [];
  opts.push({ text: '閒聊', fn: () => chat(n) });
  opts.push({ text: '問他今天過得怎樣', fn: () => howAreYou(n) });
  const more = [
    { text: '問路', fn: () => askWay(n) },
    { text: '問最近有什麼消息', fn: () => { n.mood += 0.2; back(n, [say(n, t === 'nosy' ? pick(['跟你說喔，' , '偷偷告訴你，']) + pick(RUMOR) : pick(RUMOR))]); } },
    { text: '稱讚對方', fn: () => praise(n) },
    { text: '開個玩笑', fn: () => joke(n) },
    { text: '請他喝飲料（$50）', fn: () => treat(n) },
    { text: '借點錢', fn: () => borrow(n) },
  ];
  for (let k = more.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); const q = more[k]; more[k] = more[j]; more[j] = q; }
  for (const o of more.slice(0, again ? 3 : 4)) opts.push(o);
  if (r < -0.5) opts.push({ text: '道歉', fn: () => { n.mood += t === 'grumpy' ? 0.8 : 1.5; if (n.feel === 'annoyed') n.feel = 'ok'; back(n, [say(n, pick(['……好啦，原諒你。', '知道就好。', '下次不要這樣了。']))]); } });
  if (n.keeper && G.roomMenu) opts.unshift({ text: '買東西', fn: () => G.roomMenu(n.room, n) });
  if (n.keeper && n.room && G.life && G.life.JOBS[n.room.type]) opts.splice(1, 0, { text: '問有沒有打工', fn: () => { const it = G.life.jobItem(n.room.type); UI.menu({ title: n.room.name + '　打工', note: say(n, '缺人啊，你要做嗎？做完當天領錢。'), items: [it] }); } });
  opts.push({ text: '嗆聲', fn: () => taunt(n) });
  if (armed) opts.push({ text: '搶劫（亮出' + WEAPONS[p.cur].name + '）', fn: () => E.robNPC(n) });
  opts.push({ text: '離開', fn: () => { E.say(n, say(n, pick(r >= 1 ? ['掰掰～', '下次見！', '保重喔。'] : ['嗯，掰。', '好。', '……'])), 2); } });
  while (opts.length > 9) opts.splice(opts.length - 3, 1);
  const first = again ? say(n, pick(['還有什麼事嗎？', '嗯？', '然後呢？', '還有呢？'])) : say(n, greet(n, met));
  const lines = again ? [first] : [first, T.topic(n)];
  UI.dialog({ name: header(n), lines, choices: opts });
}
function chat(n) {
  const t = n.trait;
  if (Math.random() < 0.45) { // 他反問你一個問題
    const q = pick(QS);
    UI.dialog({ name: header(n), lines: [T.topic(n), say(n, fill(n, q.q))], choices: q.a.map(a => ({ text: a[0], fn: () => { const rr = reactOf(n, a[1]); n.mood += rr[0]; if (rr[0] > 0.6 && n.feel === 'ok') n.feel = 'happy'; back(n, [say(n, rr[1])]); } })) });
    return;
  }
  n.mood += t === 'grumpy' ? 0.1 : 0.4;
  back(n, [T.topic(n), say(n, T.topic(n))]);
}
function howAreYou(n) {
  const f = n.feel, w = n.why;
  const L = { happy: ['很好啊！' + w + '。', '超開心的，' + w + '！'], ok: ['還好啦，' + w + '。', '就那樣囉。'], tired: ['累死了，' + w + '。', '很累……' + w + '。'], annoyed: ['很煩，' + w + '。', '別提了，' + w + '。'], sad: ['不太好……' + w + '。', '唉，' + w + '。'], anxious: ['有點不安……' + w + '。', '我有點怕，' + w + '。'] }[f];
  const ch = [];
  if (f === 'sad' || f === 'annoyed' || f === 'anxious' || f === 'tired') ch.push({ text: '安慰他', fn: () => { const ok = n.trait !== 'grumpy' || Math.random() < 0.5; n.mood += ok ? 1.2 : 0.3; if (ok) n.feel = 'ok'; back(n, [say(n, ok ? pick(['謝謝你，聽你這樣說好多了。', '你人真好。', '嗯……謝謝。']) : '你又不懂。')]); } });
  if (f === 'happy') ch.push({ text: '恭喜他', fn: () => { n.mood += 1; back(n, [say(n, pick(['謝啦！', '哈哈，下次請你。', '對吧！今天真的很讚。']))]); } });
  ch.push({ text: '那很好啊', fn: () => { n.mood += f === 'happy' ? 0.5 : -0.3; back(n, [say(n, f === 'happy' ? '對啊！' : pick(['……你有在聽嗎？', '哪裡好？']))]); } });
  ch.push({ text: '喔', fn: () => { n.mood -= 0.2; back(n, [say(n, '……喔。')]); } });
  UI.dialog({ name: header(n), lines: [say(n, pick(L))], choices: ch });
}
function askWay(n) {
  const go = (kind, label) => () => {
    const b = nearest(kind), t = n.trait;
    if (!b) { back(n, [say(n, '這個我也不知道耶。')]); return; }
    const p = P(), d = Math.round(b.d / 10) * 10, dir = E.dirName(b.x - p.x, b.z - p.z);
    G.waypoint = { x: b.x, z: b.z, name: b.name };
    n.mood += 0.2;
    const line = t === 'timid' && Math.random() < 0.5 ? '我、我也不太確定……好像往' + dir + '走，大概 ' + d + ' 公尺，有一間' + b.name + '。'
      : '往' + dir + '走大概 ' + d + ' 公尺，' + (label === '公車站' ? '就有公車站' : '有一間' + b.name) + '。';
    back(n, [say(n, line), '（已在地圖上標出位置）']);
  };
  UI.dialog({ name: header(n), lines: [say(n, '你要去哪？')], choices: [
    { text: '想吃東西', fn: go('food') }, { text: '找地方睡覺', fn: go('sleep') }, { text: '想洗衣服、洗澡', fn: go('wash') }, { text: '公車站', fn: go('bus', '公車站') }, { text: '醫院', fn: go('hospital') }, { text: '警察局', fn: go('police') }, { text: '算了', fn: () => menu(n, true) }] });
}
function praise(n) {
  const old = n.persona && (n.persona.id === 'abei' || n.persona.id === 'ama');
  const res = kind => () => {
    const t = n.trait, f = n.feel; let d = 1, line;
    if (kind === 'young' && old) { d = 2; line = pick(['哎唷，都七十幾了啦，哈哈哈！', '你這囝仔嘴巴真甜！']); }
    else if (t === 'grumpy') { d = f === 'happy' ? 0.6 : 0; line = d ? '……哼，算你有眼光。' : '少來，想幹嘛直說。'; }
    else if (t === 'timid') line = pick(['真、真的嗎？謝謝……', '（臉紅）沒有啦……']);
    else if (t === 'nosy') line = pick(['真的嗎？你是在哪裡學會講話這麼好聽的？', '哈哈，你很會喔。']);
    else if (t === 'brave') line = pick(['哈哈，那當然！', '有眼光！']);
    else if (t === 'friendly') { d = 1.5; line = pick(['哎唷～你嘴巴真甜！', '謝謝你～你人也很好！']); }
    else { d = 0.5; line = '謝啦。'; }
    n.mood += d; if (d >= 1 && n.feel !== 'sad') n.feel = 'happy';
    back(n, [say(n, line)]);
  };
  UI.dialog({ name: header(n), lines: ['（你想稱讚他什麼？）'], choices: [{ text: '「你的衣服很好看。」', fn: res('clothes') }, { text: '「你看起來好年輕。」', fn: res('young') }, { text: '「你人真好。」', fn: res('nice') }] });
}
function joke(n) {
  const t = n.trait, f = n.feel, j = pick(JOKES);
  let ch = { friendly: 0.8, nosy: 0.7, brave: 0.55, chill: 0.5, timid: 0.5, grumpy: 0.25 }[t] || 0.5;
  if (f === 'happy') ch += 0.2; if (f === 'annoyed' || f === 'sad') ch -= 0.3;
  const ok = Math.random() < ch;
  n.mood += ok ? 1 : -0.5; if (ok && f !== 'sad') n.feel = 'happy';
  back(n, ['（你：' + j + '）', say(n, ok ? pick(['哈哈哈哈！你很好笑耶！', '噗……好啦算你厲害。', '哈哈，這個我要拿去跟同事講。']) : pick(['……不好笑。', '（沉默）', '你這個很冷耶。', '我現在沒心情笑。']))]);
}
function treat(n) {
  const p = P(), t = n.trait;
  if (p.money < 50) { back(n, ['（你身上的錢不夠）']); return; }
  const no = (t === 'timid' && Math.random() < 0.4) ? '不、不用了啦，謝謝你。' : (t === 'grumpy' && Math.random() < 0.3) ? '我不喝甜的。' : null;
  if (no) { n.mood += 0.5; back(n, [say(n, no)]); return; }
  p.money -= 50; Sfx.cash(); n.mood += 2; n.feel = 'happy';
  back(n, [say(n, pick(['哇，謝謝你！我要半糖少冰。', '你人太好了吧！', '那我不客氣囉～'])), say(n, '下次換我請你。')]);
}
function borrow(n) {
  const p = P(), t = n.trait, r = rel(n);
  if (n.lent) { back(n, [say(n, '剛剛不是才給過你嗎？')]); return; }
  let give = 0;
  if (r >= 3) give = U.randi(100, 200); else if (t === 'friendly' && n.feel !== 'annoyed') give = 30; else if (t === 'timid' && Math.random() < 0.5) give = 20;
  if (give) { n.lent = true; p.money += give; Sfx.cash(); back(n, [say(n, r >= 3 ? '朋友一場，這 $' + give + ' 拿去吧。' : t === 'timid' ? '我、我只有這些……（給你 $' + give + '）' : '來，這 $' + give + ' 拿去買便當。')]); }
  else { n.mood -= 0.5; back(n, [say(n, pick(t === 'grumpy' ? ['有手有腳，自己去賺！', '我看起來像提款機嗎？'] : ['我身上也沒什麼錢……', '不好意思，我沒有零錢。', '你是怎麼了？被騙錢喔？']))]); }
}
function taunt(n) {
  const ps = n.persona;
  UI.dialog({ name: header(n), lines: ['（你想說什麼？）'], choices: [
    { text: '「看三小？」', fn: go }, { text: '「你很礙眼耶。」', fn: go }, { text: '「滾開啦。」', fn: go }, { text: '算了', fn: () => menu(n, true) }] });
  function go() {
    n.mood -= 3; n.feel = 'annoyed';
    const mean = ps && ps.mean ? ps.mean : '你有事嗎？';
    const line = n.trait === 'timid' ? pick(['對、對不起……', '你不要這樣……']) : n.trait === 'brave' || n.trait === 'grumpy' ? pick([mean, '你再說一次試試看！', '找死喔！']) : pick([mean, '神經病。', '你很沒禮貌耶。']);
    UI.dialog({ name: header(n), lines: [say(n, line)], onEnd: () => E.provoke(n) });
  }
}
E.talkTo = function (n) {
  if (!n.persona) return;
  n.prev = (n.state === 'talk' || n.state === 'react' || n.state === 'watch' || n.state === 'call') ? 'walk' : n.state;
  menu(n, false);
};
})();
