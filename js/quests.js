/* 闖關任務：中壢車站前的「任務仲介 阿德」，十關，過一關才開下一關（打敵人、找東西、幫助別人）。
   沿用 missions.js 的任務引擎（goto／getin／kill／pickup／custom 步驟），這裡另外做：
   護送（有人跟著你走）、搜尋（只給範圍，靠「很遠／近了／就在附近」的提示找東西）、載人（停到他旁邊他會上車）、追扒手 */
(function () {
  const W = G.world, E = G.ent, MS = G.missions, FX = G.fx;
  const P = () => G.player;
  const nm = id => { const a = W.anchors[id]; return a ? (a.label || a.name) : id; };
  const spot = (id, dx, dz) => W.spot(id, dx, dz);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  /* ---------- 小工具 ---------- */
  function freeNear(c0, rMin, rMax) { // 附近可以站人的地方：先找不在馬路、建築、水裡、店裡的；找不到就放寬（可以在路邊、範圍大一點）
    for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax * (1 + pass * 0.6) - rMin), x = c0.x + Math.cos(a) * r, z = c0.z + Math.sin(a) * r;
      if (!W.hitsSolid(x, z, 0.9) && !(W.waterBlock && W.waterBlock(x, z, 1.2)) && !W.roomAt(x, z) && (pass > 0 || !W.onRoad(x, z))) return { x, z };
    }
    const q = MS.freeSpot(c0, 40); return { x: q.x + (Math.random() - 0.5) * 3, z: q.z + (Math.random() - 0.5) * 3 };
  }
  const look = o => Object.assign(E.randLook(), o || {});
  function person(c, q, o) { const n = E.spawnNPC(Object.assign({ type: 'civ', state: 'idle', x: q.x, z: q.z, mission: true, name: '路人', hp: 100 }, o)); n.pause = 9999; c.ents.push(n); return n; }
  const THUG = () => look({ female: false, bottom: 'pants', shirt: U.pick([0x151515, 0x2a2a2e, 0x3a1a1a]), top: U.pick(['tank', 'tee', 'jacket']), inner: 0x8e2a2a, pants: U.pick([0x222226, 0x2c3e50]), hair: 0x141414, hairStyle: U.pick(['buzz', 'short', 'spiky']), chain: Math.random() < 0.5, glasses: Math.random() < 0.4 ? 'sun' : null, hat: null, bag: null });
  function foe(c, q, o) { const n = E.spawnNPC(Object.assign({ type: 'gang', state: 'idle', x: q.x, z: q.z, mission: true, name: '混混', hp: 110, look: THUG() }, o)); c.ents.push(n); c.targets.push(n); return n; }
  function attack(c) { for (const n of c.targets) if (n.hp > 0) { n.state = 'fight'; n.aggr = true; n.cd = U.rand(0.4, 1.3); } }
  const alive = c => c.targets.filter(n => n.hp > 0).length;
  function say(n, line, sec) { if (!n || n.removed) return; E.say(n, line, sec || 3.2); UI.sub(n.name + '：' + line, sec || 3.2); }
  // 地上的標記圈（任務結束、失敗都會收掉）
  function mark(c, x, z, r, color) { const m = FX.marker(x, z, color || 0xffe14d, r); (c.marks = c.marks || []).push(m); MS.target = { x, z }; return m; }
  function ring(c, x, z, r, color) { // 地上的範圍圈：外圈一條亮邊、裡面淡淡一層
    const grp = new THREE.Group(), y = W.groundY(x, z) + 0.06;
    const edge = new THREE.Mesh(new THREE.RingGeometry(r - 0.35, r, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
    const fill = new THREE.Mesh(new THREE.CircleGeometry(r - 0.35, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    for (const m of [edge, fill]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 3; grp.add(m); } grp.position.set(x, y, z); G.scene.add(grp);
    (c.rings = c.rings || []).push(grp); MS.target = { x, z }; return grp;
  }
  function clearMarks(c) { if (!c) return; if (c.marks) { for (const m of c.marks) FX.unmark(m); c.marks = []; } if (c.rings) { for (const g of c.rings) { G.scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } c.rings = []; } }
  const failLater = (c, msg) => { c.failMsg = msg; return false; }; // 在 update 裡直接 fail 會被同一格的任務文字蓋掉：下一格再失敗

  /* ---------- 任務物品的模型（細緻一點：縫線、扣子、紙紋） ---------- */
  const GEO = {};
  function geo(k) {
    if (GEO[k]) return GEO[k];
    const b = new Batch();
    if (k === 'wallet') { // 咖啡色皮夾：兩片皮、縫線、露出一角的鈔票和卡片
      b.box(0, 0, 0, 0.2, 0.025, 0.12, { color: 0x6a3f22, bottom: true }); b.box(0, 0.02, 0, 0.2, 0.02, 0.12, { color: 0x7a4a28, bottom: true });
      b.box(0, 0.031, 0, 0.19, 0.003, 0.11, { color: 0xc8a070 }); b.box(0.02, 0.012, 0.055, 0.14, 0.018, 0.03, { color: 0x6fbf73 }); b.box(-0.07, 0.04, 0, 0.04, 0.01, 0.06, { color: 0xd4af37 });
    } else if (k === 'bag') { // 女用手提包：包身、提把、金屬扣
      b.box(0, 0.11, 0, 0.3, 0.2, 0.12, { color: 0xb03a5b, bottom: true }); b.box(0, 0.215, 0, 0.31, 0.02, 0.13, { color: 0x8a2a46 });
      b.tube([-0.09, 0.22, 0], [0, 0.33, 0], 0.012, 0.012, 6, { color: 0x5a1a2e }); b.tube([0, 0.33, 0], [0.09, 0.22, 0], 0.012, 0.012, 6, { color: 0x5a1a2e });
      b.box(0, 0.17, 0.062, 0.05, 0.03, 0.01, { color: 0xd4af37 });
    } else if (k === 'incense') { // 一把香：紅色香腳、褐色香身、綁紅紙
      for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * 0.012, z = (Math.floor(i / 3) - 1) * 0.012; b.tube([x, 0, z], [x * 1.4, 0.22, z * 1.4], 0.004, 0.004, 4, { color: 0xc0392b, round: false }); b.tube([x * 1.4, 0.22, z * 1.4], [x * 1.6, 0.42, z * 1.6], 0.005, 0.004, 4, { color: 0x8a5a34, round: false }); }
      b.cyl(0, 0.12, 0, 0.032, 0.032, 0.05, 10, { color: 0xd02a2a });
    } else if (k === 'gold') { // 一疊金紙：黃色紙、中間金箔、綁紅繩
      for (let i = 0; i < 6; i++) b.box(0, 0.01 + i * 0.012, 0, 0.2, 0.01, 0.14, { color: i % 2 ? 0xe8c25a : 0xf0d070 });
      b.box(0, 0.077, 0, 0.09, 0.002, 0.07, { color: 0xd4af37 }); b.box(0, 0.04, 0, 0.21, 0.08, 0.012, { color: 0xc0392b });
    } else if (k === 'charm') { // 平安符：紅色錦囊、金色字、掛繩
      b.box(0, 0.08, 0, 0.09, 0.13, 0.02, { color: 0xc0392b, bottom: true }); b.box(0, 0.09, 0.011, 0.05, 0.06, 0.002, { color: 0xd4af37 });
      b.tube([0, 0.145, 0], [0, 0.22, 0], 0.004, 0.004, 4, { color: 0xd4af37 });
    } else if (k === 'case') { // 黑色硬殼槍箱：箱體、邊條、兩個金屬扣、提把
      b.box(0, 0.1, 0, 0.9, 0.18, 0.36, { color: 0x1c1c1e, bottom: true }); b.box(0, 0.1, 0, 0.92, 0.03, 0.38, { color: 0x3a3a3e });
      for (const x of [-0.25, 0.25]) b.box(x, 0.1, 0.19, 0.07, 0.06, 0.02, { color: 0xb8b8b0 });
      b.box(0, 0.2, 0, 0.18, 0.03, 0.04, { color: 0x2a2a2e }); b.box(0, 0.23, 0, 0.12, 0.02, 0.03, { color: 0x111111 });
    } else if (k === 'usb') { // 證據隨身碟
      b.box(0, 0.02, 0, 0.06, 0.02, 0.025, { color: 0x2a5fa8, bottom: true }); b.box(0.04, 0.02, 0, 0.025, 0.012, 0.016, { color: 0xc8c8c8 });
    }
    return (GEO[k] = b.geo());
  }
  function hideItem(c, center, rMin, rMax, k, label) { // 藏一樣東西在範圍裡：走近 8 公尺才看得到
    const q = freeNear(center, rMin, rMax), pk = E.spawnPickup('quest', q.x, q.z, { geo: geo(k), label });
    pk.g.children[0].scale.setScalar(2.2); pk.g.visible = false; pk.quest = true; c.pks.push(pk); return pk;
  }
  function dropItem(c, at, k, label) { const q = { x: at.x + 0.5, z: at.z + 0.4 }; W.collide(q, 0.6); const pk = E.spawnPickup('quest', q.x, q.z, { geo: geo(k), label }); pk.g.children[0].scale.setScalar(2.2); c.pks.push(pk); return pk; }
  /* 阿嬤家：附近（50～220 m）民宅門口外面「站得到」的地方（門口剛好有柱子、圍牆的就換一間） */
  function homeDoor(a) {
    const rs = W.rooms.filter(r => r.type === 'home' && r.dx !== undefined).map(r => ({ r, d: dist(r, a) })).filter(o => o.d > 50 && o.d < 220).sort((x, y) => Math.abs(x.d - 120) - Math.abs(y.d - 120));
    for (const { r } of rs.slice(0, 12)) { const fx = r.dx - r.x, fz = r.dz - r.z, fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
      for (const k of [1.4, 2.2, 3.0, 0.8]) for (const sd of [0, 0.8, -0.8, 1.6, -1.6]) { const x = r.dx + ux * k - uz * sd, z = r.dz + uz * k + ux * sd; if (!W.hitsSolid(x, z, 0.45) && !W.roomAt(x, z) && !W.onRoad(x, z)) return { x, z }; } }
    return freeNear(a, 80, 140);
  }
  const hint = d => d > 30 ? '還很遠' : d > 15 ? '有點近了' : d > 6 ? '很近了！' : '就在附近，看看地上！';

  /* ---------- 步驟產生器 ---------- */
  // 走到某個人旁邊和他說話
  const meet = (who, line, txt) => ({ t: 'custom', text: txt, exit: clearMarks,
    enter(c) { const n = c[who]; if (n) ring(c, n.x, n.z, 1.3, 0x5ab0ff); },
    update(c) { const n = c[who], p = P(); if (!n || n.removed) return true; if (n.hp <= 0) return failLater(c, n.name + '出事了！');
      if (c.rings && c.rings[0]) c.rings[0].position.set(n.x, W.groundY(n.x, n.z) + 0.06, n.z); MS.target = { x: n.x, z: n.z };
      if (!p.veh && dist(p, n) < 2.8) { n.yaw = Math.atan2(p.x - n.x, p.z - n.z); if (line) say(n, typeof line === 'function' ? line(c) : line, 4); return true; } } });
  // 護送：他跟著你走到目的地（不能開車；他死了就失敗）。ambush(c, k) 可以在走到一半時觸發伏擊
  const escort = (who, dest, r, txt, ambush) => ({ t: 'custom', text: c => { const n = c[who], p = P(); if (p.veh) return '下車陪' + (n ? n.name : '他') + '走路（他跟不上車子）'; return (typeof txt === 'function' ? txt(c) : txt) + (n && dist(n, p) > 9 ? '（他跟不上了，走慢一點）' : ''); }, exit: clearMarks,
    enter(c) { const n = c[who], d = dest(c); c.dest = d; c.d0 = dist(n, d); mark(c, d.x, d.z, r); n.state = 'follow'; n.leader = P(); n.slot = 1; n.pause = 0; },
    update(c, dt) { const n = c[who], p = P(), d = c.dest; if (n.hp <= 0) return failLater(c, n.name + '死了……');
      if (p.veh) { n.state = 'idle'; n.lookT = G.t + 1; } else if (n.state !== 'follow') { n.state = 'follow'; n.leader = p; n.slot = 1; }
      if (ambush) ambush(c, 1 - dist(n, d) / Math.max(1, c.d0), dt);
      MS.target = { x: d.x, z: d.z };
      if (dist(n, d) < r) { n.state = 'idle'; n.leader = null; return true; } } });
  // 搜尋：範圍裡藏著一樣東西，越近提示越明確，走近 8 m 才看得到
  const search = (center, R, k, label, txt, keep) => ({ t: 'custom', keep, text: c => (typeof txt === 'function' ? txt(c) : txt) + '（' + (c.find && !c.find.removed ? hint(dist(P(), c.find)) : '…') + '）', exit: clearMarks,
    enter(c) { const q = center(c); c.find = hideItem(c, q, 3, R, k, label); ring(c, q.x, q.z, R, 0xc77dff); },
    update(c) { const pk = c.find, p = P(); if (!pk || pk.removed) return !!(pk && pk.taken); pk.g.visible = dist(p, pk) < 8; return !!pk.taken; } });
  // 載人：開一台車（可以搶車）停到他旁邊，他就會上車
  const pickUp = (who, txt) => ({ t: 'custom', exit: clearMarks,
    text: c => P().veh ? (Math.abs(P().veh.speed) > 2 ? '在' + c[who].name + '旁邊停車' : '把車開到' + c[who].name + '旁邊') : (typeof txt === 'function' ? txt(c) : txt),
    enter(c) { const n = c[who]; ring(c, n.x, n.z, 2.0, 0x5ab0ff); },
    update(c) { const n = c[who], p = P(); if (n.hp <= 0) return failLater(c, n.name + '死了……');
      if (p.veh && p.veh.type !== 'scooter' && dist(p.veh, n) < 5.5 && Math.abs(p.veh.speed) < 2) { c.paxName = n.name; c.paxLook = n.look; E.removeNPC(n); c.aboard = true; UI.sub(n.name + '上車了。', 2); Sfx.pickup(); return true; }
      if (p.veh && p.veh.type === 'scooter' && dist(p.veh, n) < 6) UI.sub('機車載不了，換一台汽車！', 1.2); } });
  const dropOff = (dest, txt, sp, extra, thanks) => ({ t: 'goto', at: dest, r: 10, veh: true, stop: true, time: c => Math.round(dist(P(), dest(c)) * 1.45 / sp + extra), text: txt,
    exit(c) { const v = P().veh, q = v ? { x: v.x + Math.cos(v.yaw) * 2.3, z: v.z - Math.sin(v.yaw) * 2.3 } : { x: P().x + 1.5, z: P().z }; W.collide(q, 0.4); c.thx = person(c, q, { name: c.paxName || '乘客', look: c.paxLook }); say(c.thx, thanks, 4); } });

  /* ---------- 十關 ---------- */
  const LV = [
    { id: 'q1', kind: '幫助', name: '第 1 關：迷路的阿嬤', reward: 600,
      intro: ['歡迎來到「闖關任務」。我這裡的委託，有打架的、找東西的，也有幫人的。', '第一關簡單：中正公園有個阿嬤迷路了，家人拜託我們找人。', '找到她，陪她走回家。阿嬤走得慢，你也別跑太快。'],
      steps: [
        { t: 'goto', at: () => spot('park'), r: 22, text: () => '前往【' + nm('park') + '】找迷路的阿嬤',
          enter(c) { c.ama = person(c, freeNear(spot('park'), 6, 18), { name: '阿嬤', look: look({ female: true, old: true, hairStyle: 'bun', hair: 0xd8d8d8, top: 'long', shirt: 0x8e2a6a, bottom: 'pants', pants: 0x3a3a46, shoes: 'slipper', hat: null, bag: null, scale: 0.88 }), hp: 80 }); } },
        meet('ama', '少年欸……我出來散步，找不到回家的路了。我家就在附近的巷子裡。', '找到阿嬤（地圖上的藍點），走過去跟她說話'),
        escort('ama', c => homeDoor(c.ama), 3.5, '陪阿嬤走回家（黃圈是她家門口）'),
        { t: 'do', fn(c) { say(c.ama, '到了到了！真是好孩子，這個紅包你拿去喝飲料。', 4); } },
      ] },
    { id: 'q2', kind: '找東西', name: '第 2 關：老街溪的錢包', reward: 900, req: ['q1'],
      intro: ['有位小姐在老街溪邊慢跑，錢包掉了，裡面有她媽媽的照片。', '她只記得掉在河邊步道附近。', '我給你範圍，東西自己找——越靠近，你的直覺會越清楚。'],
      steps: [
        { t: 'goto', at: () => spot('river'), r: 14, text: () => '前往【' + nm('river') + '】找失主',
          enter(c) { c.owner = person(c, freeNear(spot('river'), 2, 6), { name: '慢跑的小姐', look: look({ female: true, top: 'tee', shirt: 0xe84a7a, bottom: 'shorts', shoes: 'sneaker', hairStyle: 'pony', hat: null, bag: null }) }); } },
        meet('owner', '拜託你！錢包是咖啡色的，應該掉在這附近的步道邊。', '跟慢跑的小姐說話'),
        search(() => spot('river'), 24, 'wallet', '咖啡色皮夾', '在紫色圈圈裡找咖啡色皮夾'),
        meet('owner', '就是這個！照片還在……謝謝你，真的謝謝你。', '把錢包還給慢跑的小姐'),
      ] },
    { id: 'q3', kind: '打倒', name: '第 3 關：夜市扒手', reward: 1300, req: ['q2'],
      intro: ['中壢觀光夜市最近有個扒手，專搶阿姨的包包。', '你去夜市晃晃，他一出手就追上去把他撂倒，把包包拿回來。', '別讓他跑掉——他跑得很快，騎車追也可以。'],
      steps: [
        { t: 'goto', at: () => spot('market'), r: 16, text: () => '前往【' + nm('market') + '】',
          enter(c) { const q = freeNear(spot('market'), 2, 8); c.vic = person(c, q, { name: '王阿姨', look: look({ female: true, old: true, hairStyle: 'perm', top: 'tee', shirt: 0x2a6a8e, bottom: 'pants', hat: null, bag: null }) }); c.thief = foe(c, freeNear(q, 3, 6), { name: '扒手', hp: 60, look: look({ female: false, bottom: 'pants', top: 'jacket', shirt: 0x2a2a2e, inner: 0x2a2a2e, pants: 0x1c1c1e, hat: 'cap', hatColor: 0x111111, mask: true, bag: null }) }); } },
        { t: 'custom', text: c => '追上扒手把他撂倒！（他離你 ' + Math.round(dist(P(), c.thief)) + ' m）', exit: clearMarks,
          enter(c) { say(c.vic, '搶劫啊！！我的包包！', 3); c.thief.fast = 5.4; },
          update(c) { const n = c.thief, p = P(); if (n.hp <= 0) return true; if (dist(p, n) > 160) return failLater(c, '扒手跑掉了……');
            n.state = 'flee'; n.fleeT = 5; n.fx = p.x; n.fz = p.z; n.aggr = false; MS.target = { x: n.x, z: n.z }; } },
        { t: 'pickup', text: '撿起被搶的包包', enter(c) { c.pk = dropItem(c, c.thief, 'bag', '王阿姨的包包'); UI.sub('扒手被撂倒了，包包掉在地上。', 2.5); } },
        meet('vic', '我的包包！少年欸，你是好人！', '把包包還給王阿姨'),
      ] },
    { id: 'q4', kind: '幫助', name: '第 4 關：送醫急救', reward: 1600, req: ['q3'],
      intro: ['全家便利商店門口有個大叔中暑昏倒了，救護車塞在路上。', '找一台車——借的、搶的都行——把他送到天晟醫院。', '時間很趕，路上別撞車。'],
      steps: [
        { t: 'goto', at: () => spot('cvs'), r: 14, text: () => '前往【' + nm('cvs') + '】',
          enter(c) { c.sick = person(c, freeNear(spot('cvs'), 2, 6), { name: '中暑的大叔', look: look({ female: false, bottom: 'pants', old: true, top: 'tank', shirt: 0xf2f2f2, bottom: 'shorts', shoes: 'slipper', hat: null, bag: null }) }); c.sick.state = 'down'; c.sick.downT = 9999; } },
        pickUp('sick', '找一台汽車（可以搶車），開到大叔旁邊'),
        dropOff(() => W.spotRoad('hospital'), () => '快把大叔送到【' + nm('hospital') + '】！', 10, 40, '醫生說還好送得快……謝謝你救了我一命。'),
      ] },
    { id: 'q5', kind: '打倒', name: '第 5 關：收保護費的混混', reward: 2200, req: ['q4'],
      intro: ['中油加油站的老闆被一群混混勒索，每個月要交「清潔費」。', '他不敢報警，怕被報復。', '去把那四個人教訓一頓。他們有棍子，小心。'],
      steps: [
        { t: 'goto', at: () => spot('gas'), r: 20, text: () => '前往【' + nm('gas') + '】',
          enter(c) { const q = spot('gas'); c.boss = person(c, freeNear(q, 2, 5), { name: '加油站老闆', look: look({ female: false, bottom: 'pants', top: 'vest', inner: 0x2e7d32, shirt: 0x2e7d32, bottom: 'pants', hat: 'cap', hatColor: 0x2e7d32, bag: null }) });
            for (let i = 0; i < 4; i++) foe(c, freeNear(q, 3, 9), { name: i ? '混混' : '帶頭的阿明', hp: i ? 110 : 160, weapon: ['bat', 'bat', 'knife', null][i] || undefined }); } },
        { t: 'kill', text: c => '教訓收保護費的混混（剩 ' + alive(c) + ' 人）', enter(c) { const lead = c.targets[0]; say(lead, '看三小？想幫他出頭喔？', 3); attack(c); } },
        meet('boss', '他們以後應該不敢再來了……這點心意你收下。', '跟加油站老闆說一聲'),
      ] },
    { id: 'q6', kind: '找東西', name: '第 6 關：拜拜的三樣東西', reward: 2800, req: ['q5'],
      intro: ['仁海宮的廟公今晚要辦法會，三樣東西被風吹得到處都是。', '一把香在中正公園、金紙在老街溪邊、平安符掉在廟附近。', '九分鐘內找齊送回廟裡，晚了法會就趕不上了。'],
      steps: [
        search(() => spot('park'), 20, 'incense', '一把香', '第一樣：在中正公園找一把香', false),
        search(() => spot('river'), 20, 'gold', '一疊金紙', '第二樣：在老街溪邊找一疊金紙', true),
        search(() => spot('temple'), 18, 'charm', '平安符', '第三樣：在仁海宮附近找平安符', true),
        { t: 'goto', at: () => spot('temple'), r: 6, keep: true, text: '把三樣東西送回【仁海宮】',
          enter(c) { c.keeper = person(c, freeNear(spot('temple'), 1, 3), { name: '廟公', look: look({ female: false, bottom: 'pants', old: true, top: 'long', shirt: 0xd8c27a, bottom: 'pants', hat: null, bag: null, glasses: 'clear' }) }); },
          exit(c) { say(c.keeper, '都找齊了！神明會保佑你的。', 4); } },
      ],
      start(c) { MS.timer = 540; } },
    { id: 'q7', kind: '幫助', name: '第 7 關：趕考的學生', reward: 3500, req: ['q6'],
      intro: ['有個高中生睡過頭，等一下要去中央大學考試。', '公車已經開走了，他在中壢車站前急得快哭了。', '載他過去，一定要在開考前到。'],
      steps: [
        { t: 'goto', at: () => spot('station', 6, -4), r: 14, text: '前往【中壢車站】前找考生',
          enter(c) { c.stu = person(c, freeNear(spot('station', 6, -4), 2, 6), { name: '考生小宇', look: look({ female: false, bottom: 'pants', top: 'long', shirt: 0xf2f2f2, bottom: 'pants', pants: 0x2a3a5a, bag: 'backpack', hat: null }) }); } },
        pickUp('stu', '找一台汽車（可以搶車），開到考生旁邊'),
        dropOff(() => W.spotRoad('ncu'), () => '在開考前把考生送到【' + nm('ncu') + '】', 13, 45, '趕上了！考完請你喝珍奶！'),
      ] },
    { id: 'q8', kind: '打倒＋找東西', name: '第 8 關：搶回軍火', reward: 5000, req: ['q7'],
      intro: ['醫院旁邊老K的店被偷了一箱貨，聽說藏在振宇五金後面。', '那群人有槍。我建議你先去老K那裡買把像樣的傢伙。', '把箱子拿回來還給老K，他不會虧待你。'],
      steps: [
        { t: 'goto', at: () => spot('hardware'), r: 26, text: () => '前往【' + nm('hardware') + '】附近',
          enter(c) { const q = spot('hardware'), W5 = ['pistol', 'pistol', 'smg', 'smg', 'shotgun'];
            for (let i = 0; i < 5; i++) foe(c, freeNear(q, 6, 18), { name: '偷貨的', hp: 120, weapon: W5[i] });
            c.gboss = foe(c, freeNear(q, 8, 14), { name: '大頭', hp: 220, weapon: 'rifle', look: look({ female: false, bottom: 'pants', top: 'jacket', shirt: 0x1a1a1a, inner: 0x8e2a2a, pants: 0x1c1c1e, glasses: 'sun', chain: true, hairStyle: 'buzz', bag: null }) }); } },
        { t: 'kill', text: c => '幹掉偷貨的人（剩 ' + alive(c) + ' 人）', enter(c) { say(c.gboss, '老K派你來的？想得美！開火！', 3); attack(c); } },
        { t: 'pickup', text: '拿起被偷的槍箱', enter(c) { c.pk = dropItem(c, c.gboss, 'case', '老K的槍箱'); } },
        { t: 'goto', at: () => { const s = W.shops.find(o => /老K/.test(o.name || '')); return s ? { x: s.x, z: s.z } : spot('hospital'); }, r: 5, text: '把槍箱送回醫院旁的【老K 地下槍店】',
          exit() { const p = P(); p.weapons.rifle = true; if (p.ammo.rifle !== undefined) p.ammo.rifle += 90; UI.sub('老K：有種。這把步槍和子彈送你。', 4); } },
      ] },
    { id: 'q9', kind: '幫助＋打倒', name: '第 9 關：保護證人', reward: 6500, req: ['q8'],
      intro: ['有個證人看到鱷魚幫殺人，要去中壢分局作證。', '鱷魚幫一定會派殺手堵他。他不敢坐車，怕被認出來。', '陪他走到分局，路上會有人找麻煩——他死了，案子就沒了。'],
      steps: [
        { t: 'goto', at: c => (c.wpos = freeNear(spot('police'), 230, 380)), r: 6, text: '前往證人躲的地方（黃圈）',
          enter(c) { c.wit = person(c, c.wpos, { name: '證人老周', hp: 150, look: look({ female: false, bottom: 'pants', top: 'suit', shirt: 0x3a3f4a, pants: 0x3a3f4a, inner: 0xf2f2f2, glasses: 'clear', hat: null, bag: null }) }); } },
        meet('wit', '你就是阿德找來的？好……我們快走，他們一定在找我。', '跟證人老周會合'),
        escort('wit', () => spot('police'), 7, () => '陪證人走到【' + nm('police') + '】',
          (c, prog) => { if (c.amb && !c.self && alive(c) === 0) { c.self = true; if (P().wanted > 0) { E.clearWanted(); UI.sub('附近的員警：我們都看到了，是他們先開槍的——你是正當防衛。', 4); } } // 殺手都倒了：正當防衛，不用被通緝
            if (c.amb || prog < 0.35) return; c.amb = true; const w = c.wit, d = c.dest, l = Math.max(1, dist(w, d)), ux = (d.x - w.x) / l, uz = (d.z - w.z) / l;
            for (let i = 0; i < 4; i++) { const q = freeNear({ x: w.x + ux * (18 + i * 4) - uz * (i % 2 ? 8 : -8), z: w.z + uz * (18 + i * 4) + ux * (i % 2 ? 8 : -8) }, 0, 6); foe(c, q, { name: '鱷魚幫殺手', hp: 130, weapon: i === 3 ? 'smg' : 'pistol' }); }
            UI.sub('老周：是鱷魚幫的人！救命啊！', 3); attack(c); }),
        { t: 'do', fn(c) { say(c.wit, '到了……謝謝你，我會好好作證的。', 4); } },
      ] },
    { id: 'q10', kind: '打倒', name: '第 10 關：鱷魚王', reward: 15000, req: ['q9'],
      intro: ['最後一關。證人作證以後，鱷魚幫老大「鱷魚王」躲進城外的鐵皮倉庫區。', '他身邊都是拿長槍的人。這件防彈衣和步槍給你。', '把鱷魚王打倒，你就是中壢的闖關王。'],
      steps: [
        { t: 'do', fn() { const p = P(); p.weapons.rifle = true; if (p.ammo.rifle !== undefined) p.ammo.rifle += 150; p.armor = 100; UI.sub('阿德給了你步槍（150 發）和防彈衣。', 3.5); } },
        { t: 'goto', at: () => spot('ware'), r: 28, text: () => '前往【' + nm('ware') + '】',
          enter(c) { const q = spot('ware'), WP = ['rifle', 'rifle', 'smg', 'smg', 'shotgun', 'ashotgun', 'lmg'];
            for (let i = 0; i < 7; i++) foe(c, freeNear(q, 8, 26), { name: '鱷魚幫', hp: 140, weapon: WP[i] });
            c.king = foe(c, freeNear(q, 14, 22), { name: '鱷魚王', hp: 700, weapon: 'lmg', look: look({ female: false, bottom: 'pants', top: 'suit', shirt: 0x1a3a1a, pants: 0x1a1a1c, inner: 0x2e7d32, glasses: 'sun', chain: true, hairStyle: 'short', bag: null, hat: null }) }); } },
        { t: 'kill', text: c => '打倒鱷魚王和他的手下（剩 ' + alive(c) + ' 人，鱷魚王 ' + Math.max(0, Math.round(c.king.hp)) + ' 血）', enter(c) { say(c.king, '一個人就敢闖進來？給我轟成蜂窩！', 3.5); attack(c); } },
        { t: 'goto', at: () => giverPos(), r: 3.5, text: '回中壢車站找【任務仲介 阿德】領賞' },
      ],
      after(first) { if (first) setTimeout(() => UI.banner('闖關全破！', '你是中壢的闖關王', '#ffe14d', 6), 4800); } },
  ];

  /* ---------- 接到任務引擎 ---------- */
  const QG = { id: 'quest', name: '任務仲介 阿德', icon: '關', idle: '十關都破了，厲害！之後有新委託再找你。', at: () => spot('station', -16, 2),
    look: { female: false, bottom: 'pants', shirt: 0x2c3e50, top: 'jacket', inner: 0xd4af37, pants: 0x1c1c1e, hair: 0x141414, hairStyle: 'short', glasses: 'clear', hat: null, bag: null, chain: true } };
  const giverPos = () => ({ x: QG.x, z: QG.z });
  const FRIENDS = ['ama', 'owner', 'vic', 'sick', 'stu', 'wit', 'boss', 'keeper', 'thx'];
  function releaseFriends(c) { for (const k of FRIENDS) { const n = c[k]; if (!n || n.removed || n.hp <= 0) continue; const i = c.ents.indexOf(n); if (i >= 0) c.ents.splice(i, 1); n.mission = false; n.temp = true; n.leader = null; n.state = 'react'; n.reactT = 5; n.prevS = 'return'; n.rt = null; n.pause = 0; } }
  for (const d of LV) { d.giver = 'quest'; d.quest = true; d.steps.push({ t: 'do', fn: releaseFriends }); MS.defs.push(d); }
  const avail = d => MS.avail(d);
  const cleared = () => LV.filter(d => MS.done[d.id]).length;
  MS.quests = LV; MS.questGiver = QG;

  const init0 = MS.init;
  MS.init = function () {
    init0.apply(this, arguments);
    const q = QG.at(); QG.x = q.x; QG.z = q.z; QG.yaw = (q.yaw || 0) + Math.PI / 2;
    QG.npc = E.spawnNPC({ type: 'giver', state: 'idle', name: QG.name, x: QG.x, z: QG.z, yaw: QG.yaw, look: Object.assign(E.randLook(), QG.look), hp: 9999, mission: true, keep: true });
    MS.givers.push(QG);
  };
  const has0 = MS.hasJob;
  MS.hasJob = g => g.id === 'quest' ? (!MS.active && LV.some(d => !MS.done[d.id] && avail(d))) : has0(g);
  // 和阿德說話：闖關看板（十關的狀態），下一關直接挑戰，過了的可以重玩
  function board(g, page) {
    const nextLv = LV.find(d => !MS.done[d.id] && avail(d)), done = LV.filter(d => MS.done[d.id]);
    const lines = LV.map(d => (MS.done[d.id] ? '✔ ' : avail(d) ? '▶ ' : '🔒 ') + d.name + '（' + d.kind + '）').join('<br>');
    const items = [];
    if (nextLv) items.push({ label: '挑戰 ' + nextLv.name + '（$' + nextLv.reward + '）', close: true, fn: () => intro(g, nextLv) });
    if (done.length) { const pg = page || 0, sl = done.slice(pg * 6, pg * 6 + 6); for (const d of sl) items.push({ label: '重玩 ' + d.name, close: true, fn: () => intro(g, d) }); if (done.length > (pg + 1) * 6) items.push({ label: '更多已過的關卡…', close: true, fn: () => setTimeout(() => board(g, pg + 1), 0) }); }
    UI.menu({ title: '闖關任務（' + cleared() + ' / 10 關）', note: lines, items });
  }
  function intro(g, d) { UI.dialog({ name: g.name, lines: d.intro.concat(['（' + d.name + '　報酬 $' + d.reward + '）']), choices: [{ text: '開始挑戰', fn: () => { MS.start(d); if (d.start) d.start(MS.ctx); } }, { text: '再想想' }] }); }
  const talk0 = MS.talk;
  MS.talk = function (g) {
    if (g.id !== 'quest') return talk0.apply(this, arguments);
    if (MS.active) { UI.dialog({ name: g.name, lines: [MS.active.quest ? '關卡還沒過喔，加油！' : '你手上還有別的事，先辦完再來找我。'] }); return; }
    board(g);
  };
  MS.questBoard = () => board(QG);
  // 在 update 裡要失敗：下一格才失敗（不然會被同一格的任務文字蓋掉）；失敗時把地上的標記圈收掉
  const upd0 = MS.update;
  MS.update = function (dt) { const c = MS.ctx; if (MS.active && c && c.failMsg) { const m = c.failMsg; c.failMsg = null; MS.fail(m); return; } return upd0.apply(this, arguments); };
  const fail0 = MS.fail;
  MS.fail = function () { clearMarks(MS.ctx); return fail0.apply(this, arguments); };
  // 小地圖：護送、載人的對象是藍點，搜尋範圍是紫點
  const blips0 = MS.blips;
  MS.blips = function () {
    const out = blips0.apply(this, arguments), c = MS.ctx;
    if (MS.active && MS.active.quest && c) for (const k of ['ama', 'owner', 'vic', 'sick', 'stu', 'wit', 'boss', 'keeper']) { const n = c[k]; if (n && !n.removed && n.hp > 0) out.push({ x: n.x, z: n.z, color: '#5ab0ff', r: 4, edge: true }); }
    return out;
  };
})();
