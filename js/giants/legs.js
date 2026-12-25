'use strict';
/* 很多隻腳的怪物共用的走路（legs.js）：6～8 隻腳。鋼筋屍蛛（js/giants/spider.js）、公車寄居怪用。
   參數名字已經定了，要加新的可以，舊的不要改名、不要改意思。

   ■ 骨頭名字：每隻腳四節 cox（腳根，左右轉）→ fem（往上往外）→ tib（往外往下）→ tar（踩在地上的那一節，meta.tip 一定要有腳尖）。
     後面接 L0、R0（最前面那一對）、L1、R1…。cox 的父骨頭是身體。沒有這樣取名字就不會動。

   ■ 它自己會做的
   - 每隻腳自己決定什麼時候跨：分兩組交替、由後往前一隻接一隻；離該在的位置太遠就不等輪到自己、馬上跨。踩定了就完全不動。
   - 跨出去：抬高、往前、最後直直刺下來；落地時身體沉一下。原地轉身也一樣踏步。沒事時偶爾換一下腳。
   - 身體的高度、前後左右的傾斜跟著腳踩到的地面走；重心往還踩著的腳那邊移。
   - 被打到會晃（react）；踉蹌（A.k 'stagger'）、頭暈（'dizzy'、st.dizzy）的姿勢已經有了，不用自己寫。
   - 掛著的東西（meta.ropes）自動甩。
   - 死掉：腳一隻一隻軟掉、身體砸下去彈一下，最後腳往內蜷起來，膝蓋不會插進地裡。

   ■ 用法
     BM.reg('buscrab', { ctl: BM.legs({
       root: 'pelvis', f: v => 0.4 + 0.16 * v, lift: 0.8, bob: 0.07, deadH: 1.6,          // 只寫跟預設不一樣的
       act(r, A, X, dt) {                                                                     // 每一招的姿勢；A.k 招式名、A.u 進度 0～1、A.t 秒、A.side ±1、A.aim 瞄準的 {x,y,z}（可能是 null）
         if (A.k === 'slam') { const q = sin(PI * A.u); X.h -= 0.6 * q; X.pit += 0.12 * q; }   // 身體壓低、往前傾
         if (A.k === 'kick') { const L = BM.legLocal(r, 0.9, 1.5, 4.0); L.w = smooth(0, 0.2, A.u) * (1 - smooth(0.7, 0.9, A.u)); X.leg = { L0: L }; } // 借左前腳去攻擊，放開後自己走回去
         if (A.k === 'hide') { const q = smooth(0, 0.2, A.u) * (1 - smooth(0.85, 1, A.u)); X.air = q; X.h -= 1.8 * q; }   // 腳收進身體底下、整隻坐下去
       },
       extra(r, X, dt, chain, b) {                                                            // 腳以外的骨頭（頭、螯、眼柄、門…）自己動
         r.loc[b.head * 3] += 0.3; r.loc[b.head * 3 + 1] += 0.1;                               // 最簡單：在父骨頭的座標裡轉 [左右, 低頭抬頭, 歪頭]
         chain[b.clawL] = () => { r.inherit(b.clawL); r.ik2(b.clawL, b.foreL, b.handL, x, y, z, px, py, pz); r.done[b.clawL] = r.done[b.foreL] = 1; };   // 要伸到世界座標的，寫在 chain 裡
       } }), light: [['lampL', 0xffe0a0, 4, 0.6]] });
     遊戲那一半：BS.add({ …, onMake(n, u) { BS.legWall(u.rig); } });                         // 腳不會踩進房子裡

   ■ BM.legs(P) 的參數（括號裡是預設值）
     root 身體的骨頭（'pelvis'）      home [[x, z], …] 每一對腳平常踩在哪裡，只寫左邊（不寫＝雕塑時的腳尖）
     f(v) 每秒幾個來回步，v 是腳在地上的速度（0.34 + 0.15 v）      duty 踩在地上的時間比例（0.6）      rip 同一組裡前後差多少（0.045）
     lift 抬多高（0.95 公尺）      stride 跨多大（1）      settle 站著時離多遠才換腳（0.45）      far 離多遠就不等了（2.1）      vmax 算步子時最快當作多快（12）
     bob 走路上下起伏（0.08）      thud 腳落地時身體沉多少（0.55）      shift 重心移多少（0.16）      lean 走路前傾（0.03）      breath 呼吸多快（0.9）      reactK 被打時晃多少（1）
     tar [最後一節平常往內傾幾弧度, 腳踩得越遠多傾多少]（[0.12, 0.1]；0＝直直插在地上）      pole 膝蓋往外張多少，0＝正上方（0.35）      coxK、coxMax 腳根跟著轉多少、最多轉幾弧度（0.7、0.8）
     fidget [最短, 最長] 沒事時幾秒換一次腳（[1.4, 3.4]）      tuck [往外, 往下, 往前] 跳起來時腳收在哪裡（[0.62, 0.5, 0]）
     fallT 死掉後撐幾秒身體才往下砸（0.28）
     deadH 倒下後 root 離地多高（1.0；量 root 到身體最低的地方）      deadPit、deadRol 躺著的傾斜（0.05、0.12）      curl 蜷起來時腳尖離腳根多遠（1.5）      limp 膝蓋往旁邊倒多少弧度（1.25）      kneeR 膝蓋多粗，倒在地上不會插進去（0.3）
     sprawl [[方位, 多遠, 最後一節往後彎多少, 膝蓋倒幾弧度], …] 每一對腳倒下後攤在地上的樣子（方位 0＝正前、π/2＝正旁邊；不寫＝照舊往內蜷）。整隻腳平躺在地上，落地彈一下，之後偶爾抽一下
     init(r)、idle(r, X, dt) 平常的小動作、act(r, A, X, dt) 招式、extra(r, X, dt, chain, b) 其他骨頭、late(r, X, dt, b) 全部算完以後（發光、聲音用的位置）、react(r, 部位, dx, dz, 力道)
   ■ X（idle、act 裡改，每格都從 0 開始，用 += 加上去）
     h 身體高低（公尺）、fwd side 往前往左移、pit rol yaw 前傾（正的＝頭低）右歪 左轉（弧度）
     lift 整隻離地幾公尺、air 0～1 腳收起來（大於 0.35 就算離地，落地時全部一起踩定）
     leg { L0: { x, y, z, w, lean } } 借腳：腳尖要到的世界座標、w 0～1、lean 最後一節多傾幾弧度（正的＝尖端往外刺）
     tuck 這一格的收腳位置、tuckF(腳) 每隻腳自己的收腳位置（回傳 [往外, 往下, 往前, 往旁邊轉幾弧度]）、hold true＝不要走路換腳、jaw 嘴張多大（0.1，自己在 extra 裡拿去用，已經有慣性的在 r.st.jaw）
     只能看的：dead 0～1 死掉的進度、tl 身體落地後幾秒、v 速度、wk 走路的程度 0～1、dt
   ■ r.st 裡可以拿來用的：t 秒、v 速度、yr 每秒轉多少、ph 步子進度、jaw、dead、deadT 死掉幾秒、landed 身體落地了沒、fk 步頻倍率（預設 1）。r.feet[]：nm（'L0'）、x y z 現在踩在哪、sw 正在跨。 */
(function () {
const BM = G.beastMdl; if (!BM || !BM.ropes) return;
const { clamp, lerp, sat, smooth, angd, frac, rnd } = BM.u, { eul } = BM.m, spr = BM.spr;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, PI = Math.PI, hyp = Math.hypot, atan2 = Math.atan2, sqrt = Math.sqrt, acos = Math.acos;
const F = new Float64Array(9);

BM.legs = function (P) {
  P = Object.assign({ root: 'pelvis', f: v => 0.34 + 0.15 * v, duty: 0.6, rip: 0.045, lift: 0.95, stride: 1, settle: 0.45, far: 2.1, vmax: 12, bob: 0.08, thud: 0.55, shift: 0.16, lean: 0.03, tar: [0.12, 0.1], pole: 0.35, coxK: 0.7, coxMax: 0.8, breath: 0.9, reactK: 1, fidget: [1.4, 3.4], tuck: [0.62, 0.5, 0], deadH: 1.0, deadPit: 0.05, deadRol: 0.12, curl: 1.5, limp: 1.25 }, P);
  const C = {
    P,
    init(r) {
      const d = r.def, b = d.bi, st = r.st, J = d.J, tip = d.meta.tip || {}; Object.assign(st, { t: rnd(0, 9), v: 0, yr: 0, ph: Math.random(), svx: 0, svz: 0, sx: 0, sz: 0, gp: 0, gr: 0, gh: 0, air: 0, jaw: 0, fid: rnd(P.fidget[0], P.fidget[1]) });
      const nm = d.bones.filter(n => /^fem[LR]\d$/.test(n)).map(n => n.slice(3)).sort((p, q) => p[1] - q[1] || (p[0] < q[0] ? -1 : 1)), kn = max(...nm.map(n => +n[1]));
      r.feet = nm.map(n => { const sd = n[0] === 'L' ? 1 : -1, k = +n[1], cx = b['cox' + n], fe = b['fem' + n], tb = b['tib' + n], ta = b['tar' + n], tp = tip['tar' + n], H = P.home && P.home[k], home = H ? [sd * H[0], H[1]] : [tp[0], tp[2]], c3 = cx * 3, f3 = fe * 3;
        return { nm: n, sd, k, cx, fe, tb, ta, tp, home, grp: (k + (sd > 0 ? 0 : 1)) % 2, off: ((k + (sd > 0 ? 0 : 1)) % 2) * 0.5 + (kn - k) * P.rip, az0: atan2(home[0] - J[c3], home[1] - J[c3 + 2]), d0: hyp(home[0] - J[f3], home[1] - J[f3 + 2]), l1: d.bl[fe], l2: d.bl[tb], l3: d.bl[ta], x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, tx: 0, tz: 0, sw: false, u: 0, s: 0, armed: true, bw: 0, B: { x: 0, y: 0, z: 0, lean: 0 }, cy: 0, jx: 0, jz: 0, wall: 1 }; });
      const n = r.feet.length; st.hm = [0, 0]; for (const f of r.feet) { st.hm[0] += f.home[0] / n; st.hm[1] += f.home[1] / n; } st.ropes = BM.ropes(r); if (P.init) P.init(r);
    },
    home(r, f, o, yaw) { const a = yaw === undefined ? r.yaw : yaw, c = cos(a), s = sin(a), hx = (f.home[0] + f.jx) * r.s, hz = (f.home[1] + f.jz) * r.s; o.x = r.x + c * hx + s * hz; o.z = r.z - s * hx + c * hz; if (r.wallAt) { const k = r.wallAt(r.x, r.z, o.x, o.z); if (k < 1) { o.x = lerp(r.x, o.x, k); o.z = lerp(r.z, o.z, k); } } o.y = r.gy(o.x, o.z); return o; },
    place(r) { const st = r.st; st.lx = r.x; st.lz = r.z; st.lyaw = r.yaw; st.svx = st.svz = 0; for (const f of r.feet) { C.home(r, f, f); f.sw = false; f.bw = 0; } for (const t of st.ropes) t.init = false; st.gh = 0; },
    react(r, part, dx, dz, pow) { const st = r.st, c = cos(r.yaw), s = sin(r.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c, k = pow * P.reactK; st.piV = (st.piV || 0) - lz * 0.55 * k; st.roV = (st.roV || 0) - lx * 0.6 * k; st.yoV = (st.yoV || 0) - 0.7 * k; st.jawV = (st.jawV || 0) + 1.6 * k; if (P.react) P.react(r, part, dx, dz, pow); },
    die(r, o) {
      const st = r.st, c = cos(r.yaw), s = sin(r.yaw), vx = (o && o.vx) || 0, vz = (o && o.vz) || 0, lx = vx * c - vz * s; st.dead = true; st.deadT = 0; st.landed = false; st.tl = 0; st.fs = lx >= 0 ? 1 : -1; st.dh = null;
      // 先軟掉的是倒下去那一邊、還有正在抬起來的腳
      const L = r.feet.slice().sort((p, q) => (q.sw ? 3 : 0) + (q.sd === st.fs ? 1.4 : 0) + Math.random() - ((p.sw ? 3 : 0) + (p.sd === st.fs ? 1.4 : 0) + Math.random())); L.forEach((f, i) => { f.t0 = 0.04 + 0.1 * i + rnd(0, 0.05); f.cT = 0.1 + 0.16 * i + rnd(0, 0.12); f.al = 0; f.lz = rnd(0.86, 1.08); f.da = rnd(-0.1, 0.1); f.tw = i === L.length - 1 ? 1.35 : i === 3 ? 2.0 : 0; if (f.bw > 0.01) { const w = smooth(0, 1, f.bw); f.x = lerp(f.x, f.B.x, w); f.y = lerp(f.y, f.B.y, w); f.z = lerp(f.z, f.B.z, w); f.bw = 0; } f.sx = f.x; f.sy = f.y; f.sz = f.z; f.sw = false; });
    },
    pose(r, dt) {
      const d = r.def, b = d.bi, st = r.st, s = r.s, J = d.J, FT = r.feet; if (r.first) C.place(r); st.t += dt; const DD = st.dead ? (st.deadT += dt) : 0; if (st.landed) st.tl += dt;
      const idt = 1 / max(dt, 1e-3); let vx = (r.x - st.lx) * idt, vz = (r.z - st.lz) * idt; const jump = hyp(r.x - st.lx, r.z - st.lz) > 6; st.lx = r.x; st.lz = r.z; if (jump) { C.place(r); vx = vz = 0; } const yr = clamp(angd(r.yaw - st.lyaw) * idt, -3, 3); st.lyaw = r.yaw; st.yr += (yr - st.yr) * min(1, dt * 5);
      st.svx += (vx - st.svx) * min(1, dt * 7); st.svz += (vz - st.svz) * min(1, dt * 7); const sp = min(hyp(vx, vz), P.vmax); st.v += (sp - st.v) * min(1, dt * 4); const v = st.v, c = cos(r.yaw), sn = sin(r.yaw), A = r.act, wk = smooth(0.05, 0.9, v);
      const X = { h: 0, fwd: 0, side: 0, pit: P.lean * smooth(0, 3, v), rol: 0, yaw: 0, lift: 0, air: 0, leg: null, tuck: P.tuck, jaw: 0.1 + 0.05 * sin(st.t * 1.4), look: r.look, hold: false, dead: 0, tl: st.tl || 0, v, wk, dt }; X.wk = wk;
      if (!st.dead) { if (P.idle) P.idle(r, X, dt); if (A) { if (P.act) P.act(r, A, X, dt); if (A.k === 'stagger') { const q = sin(PI * sat(A.u)); X.pit -= 0.13 * q * (A.back || 1); X.rol += (A.side || 1) * 0.1 * q; X.h -= 0.5 * q; X.fwd -= 0.35 * q * (A.back || 1); X.jaw += 0.4 * q; } } if (st.dizzy || (A && A.k === 'dizzy')) { X.rol += sin(st.t * 2.2) * 0.05; X.pit += sin(st.t * 1.6) * 0.03; X.h -= 0.35; } }
      if (st.air > 0.35 && X.air <= 0.35 && !st.dead) { for (const t of r.feet) { C.home(r, t, t); t.sw = false; r.landed.push(t); } r.stepped = 1; } st.air = X.air; // 跳完落地：全部的腳一起踩定

      /* ---------- 腳：什麼時候跨、跨到哪裡 ---------- */
      const foot = v + abs(st.yr) * 4 * s, f = P.f(foot / s) * (st.fk || 1), duty = P.duty, swT = clamp((1 - duty) / f, 0.26, 0.75), stT = duty / f; let far = 0, up = 0; for (const t of FT) if (t.sw) up++;
      if (!st.dead) {
        const o = C.tmp; for (const t of FT) { if (t.bw > 0 || X.air > 0.35) continue; C.home(r, t, o); t.df = hyp(t.x - o.x, t.z - o.z) / s; if (!t.sw) far = max(far, t.df); }
        const moving = !X.hold && X.air < 0.35 && (v > 0.12 || abs(st.yr) > 0.1 || far > P.settle || up > 0); if (moving) st.ph += f * dt; r.ph = st.ph;
        // 站著沒事：偶爾挪一隻腳
        if (!moving && !A && X.air < 0.01 && (st.fid -= dt) <= 0) { st.fid = rnd(P.fidget[0], P.fidget[1]); const t = FT[Math.random() * FT.length | 0]; if (t.bw <= 0) { t.jx = rnd(-0.35, 0.35); t.jz = rnd(-0.35, 0.35); t.sw = true; t.u = 0; t.fx = t.x; t.fy = t.y; t.fz = t.z; t.slow = 1.5; t.low = 0.6; } }
        for (const t of FT) {
          if (t.bw > 0 || (X.leg && X.leg[t.nm])) { t.sw = false; C.home(r, t, t); continue; } if (X.air > 0.35) { t.sw = true; t.u = 0; C.home(r, t, t); continue; } /* 在空中：不算踩著地 */
          const q = frac(st.ph - t.off); if (q < duty) t.armed = true; const due = moving && q >= duty && t.armed && !X.hold && (v > 0.12 || t.df > 0.16), must = !t.sw && !X.hold && t.df > P.far && up < FT.length / 2;
          if (!t.sw && (due || must)) { t.sw = true; t.armed = false; t.u = 0; t.fx = t.x; t.fy = t.y; t.fz = t.z; t.slow = must && !due ? 0.7 : 1; t.low = 1; if (v > 0.12) { t.jx *= 0.4; t.jz *= 0.4; } up++; }
          if (t.sw) {
            t.u += dt / (swT * t.slow); const u = min(1, t.u), rem = (1 - u) * swT * t.slow, py = r.yaw + clamp(st.yr * (rem + min(0.7, stT * 0.5)), -0.5, 0.5), pc = cos(py), ps = sin(py), hx = (t.home[0] + t.jx) * s, hz = (t.home[1] + t.jz) * s, ah = min(v * stT * 0.5 * P.stride, 1.5 * s), vv = max(0.2, hyp(st.svx, st.svz)); let tx = r.x + st.svx * rem + pc * hx + ps * hz + st.svx / vv * ah, tz = r.z + st.svz * rem - ps * hx + pc * hz + st.svz / vv * ah;
            if (r.wallAt) { if (t.u - dt / (swT * t.slow) <= 0 || (u > 0.6 && !t.wc)) { t.wc = u > 0.6; t.wall = r.wallAt(r.x, r.z, tx, tz); } if (t.wall < 1) { tx = lerp(r.x, tx, t.wall); tz = lerp(r.z, tz, t.wall); } }
            if (u >= 1) { t.sw = false; t.s = 0; t.wc = false; t.x = tx; t.z = tz; t.y = r.gy(tx, tz); r.landed.push(t); r.stepped = t.k + 1; st.yoV = (st.yoV || 0) - P.thud * (0.45 + 0.55 * wk) * s; st.roV = (st.roV || 0) - t.sd * 0.05 * wk; }
            else { const e = smooth(0.06, 0.88, u), arc = u < 0.5 ? smooth(0, 0.5, u) : 1 - Math.pow((u - 0.5) / 0.5, 2.4); t.x = lerp(t.fx, tx, e); t.z = lerp(t.fz, tz, e); t.y = lerp(t.fy, r.gy(tx, tz), e) + P.lift * t.low * s * arc; t.s = u; }
          }
        }
      }

      /* ---------- 身體跟著腳 ---------- */
      st.yo = spr(st, 'yo', 0, 70, 9, dt); st.pi = spr(st, 'pi', 0, 34, 7, dt); st.ro = spr(st, 'ro', 0, 34, 7, dt); st.jaw = spr(st, 'jaw', X.jaw, 46, 9, dt); const gy0 = r.gy(r.x, r.z); r.y = gy0;
      if (!st.dead) { let ya = 0, nn = 0, yf = 0, nf = 0, yb = 0, nb = 0, yl = 0, nl = 0, y2 = 0, n2 = 0, mx = 0, mz = 0, mn = 0; for (const t of FT) { const g = t.sw ? r.gy(t.x, t.z) : t.y, w = t.sw ? 0.4 : 1; ya += g * w; nn += w; if (t.home[1] > st.hm[1]) { yf += g; nf++; } else { yb += g; nb++; } if (t.sd > 0) { yl += g; nl++; } else { y2 += g; n2++; } const wm = t.sw || t.bw > 0.3 ? 0 : 1; mx += t.home[0] * wm; mz += t.home[1] * wm; mn += wm; }
        const k = min(1, dt * 5); st.gh += ((X.air > 0.3 ? 0 : clamp(ya / nn - gy0, -0.8, 0.8)) - st.gh) * (r.first ? 1 : k); st.gp += (clamp(-atan2(yf / max(1, nf) - yb / max(1, nb), 5 * s), -0.3, 0.3) - st.gp) * k; st.gr += (clamp(atan2(yl / max(1, nl) - y2 / max(1, n2), 7 * s), -0.3, 0.3) - st.gr) * k; const q = min(1, dt * 4.5); if (mn) { st.sx += ((mx / mn - st.hm[0]) * P.shift - st.sx) * q; st.sz += ((mz / mn - st.hm[1]) * P.shift - st.sz) * q; } }
      const bob = -cos(4 * PI * (st.ph - 0.06)) * P.bob * wk, br = sin(st.t * P.breath) * 0.03;
      let h = st.gh + (X.h + bob + br + st.yo + X.lift) * s, pit = X.pit + st.gp + st.pi + sin(4 * PI * st.ph) * 0.012 * wk, rol = X.rol + st.gr + st.ro + sin(2 * PI * st.ph) * 0.022 * wk - st.yr * v * 0.012, fw = X.fwd + st.sz, sd = X.side + st.sx; const root = b[P.root], jx = J[root * 3], jy = J[root * 3 + 1], jz = J[root * 3 + 2];
      if (st.dead) { // 身體往下砸：先往下沉一點，撐不住了才整個掉下去，落地彈一下
        if (st.dh === null) { st.dh = { h: st.lh || 0, p: st.lp || 0, r: st.lr || 0, x: st.sx, z: st.sz }; } const D = st.dh, lo = P.deadH - jy, G0 = 8.2, t1 = max(0, DD - (P.fallT || 0.28)); let y = D.h / s - 0.4 * smooth(0, 0.3, DD) - 0.5 * G0 * t1 * t1; if (y <= lo) { y = lo; if (!st.landed) { st.landed = true; st.tl = 0; if (r.rag) r.rag.hit = 4; } } const tl = st.tl || 0, bn = st.landed ? Math.exp(-tl * 5) * abs(sin(tl * 9)) * 0.22 : 0, e = smooth(0.1, 1.05, DD), ov = st.landed ? 1 + Math.exp(-tl * 4) * cos(tl * 10) * 0.6 : 1.6 * smooth(0.2, 1.1, DD);
        h = (y + bn) * s; pit = lerp(D.p, P.deadPit * ov, e); rol = lerp(D.r, st.fs * -P.deadRol * ov, e); sd = D.x + st.fs * 0.45 * e; fw = D.z; X.dead = smooth(0, 1.25, DD); X.tl = tl; X.jaw = 0.5; if (P.sprawl) h -= 0.08 * smooth(0.5, 2.4, tl) * s; if (DD > 7.5) r.frozen = true;
      } else { st.lh = h; st.lp = pit; st.lr = rol; }
      eul(F, 0, r.yaw + X.yaw, pit, rol); const RX = r.x + (c * (jx + sd) + sn * (jz + fw)) * s, RY = gy0 + jy * s + h, RZ = r.z + (-sn * (jx + sd) + c * (jz + fw)) * s; X.body = F;

      /* ---------- 腳的骨頭 ---------- */
      const chain = {}, R = r.R, Q = r.p;
      for (const t of FT) chain[t.cx] = () => {
        const T = X.leg && X.leg[t.nm], want = T ? (T.w === undefined ? 1 : T.w) : 0, b0 = t.bw; t.bw += clamp(want - t.bw, -dt * 2.4, dt * 6); if (T) { t.B.x = T.x; t.B.y = T.y; t.B.z = T.z; t.B.lean = T.lean || 0; } if (b0 > 0 && t.bw <= 0) { t.bw = 0; r.landed.push(t); r.stepped = t.k + 1; st.yoV -= P.thud * 0.6 * s; }
        let tx = t.x, ty = t.y, tz = t.z, lean = 0, al = 0, fold = 0; if (t.bw > 0) { const w = smooth(0, 1, t.bw); tx = lerp(tx, t.B.x, w); ty = lerp(ty, t.B.y, w) + (T ? 0 : sin(PI * w) * 0.8 * s); tz = lerp(tz, t.B.z, w); lean = t.B.lean * w; }
        r.inheritRaw(t.cx); const pr = d.par[t.cx] * 9, c3 = t.cx * 3, f3 = t.fe * 3;
        if (X.air > 0) { // 收在身體旁邊（身體座標）：腳根往外、往下
          const q = X.tuckF ? X.tuckF(t) : X.tuck, a = t.az0 + (q[3] || 0), lx = J[f3] + sin(a) * t.d0 * q[0], ly = J[f3 + 1] - (t.l1 + t.l3) * q[1] * 0.6, lz = J[f3 + 2] + cos(a) * t.d0 * q[0] + q[2], x = (lx - jx) * s, y = (ly - jy) * s, z = (lz - jz) * s, w = smooth(0, 1, X.air); tx = lerp(tx, RX + F[0] * x + F[1] * y + F[2] * z, w); ty = lerp(ty, RY + F[3] * x + F[4] * y + F[5] * z, w); tz = lerp(tz, RZ + F[6] * x + F[7] * y + F[8] * z, w); }
        const lx0 = tx - Q[c3], lz0 = tz - Q[c3 + 2], ly0 = ty - Q[c3 + 1], bx = R[pr] * lx0 + R[pr + 3] * ly0 + R[pr + 6] * lz0, bz = R[pr + 2] * lx0 + R[pr + 5] * ly0 + R[pr + 8] * lz0; const cw = hyp(bx, bz) > 0.8 * s ? clamp(angd(atan2(bx, bz) - t.az0), -P.coxMax, P.coxMax) * P.coxK : t.cy; t.cy += (cw - t.cy) * min(1, dt * 16); r.rot(t.cx, t.cy, 0, 0); r.inheritRaw(t.fe);
        const Hx = Q[f3], Hy = Q[f3 + 1], Hz = Q[f3 + 2]; let ox = sin(t.az0 + t.cy) , oz = cos(t.az0 + t.cy); { const x = R[pr] * ox + R[pr + 2] * oz, z = R[pr + 6] * ox + R[pr + 8] * oz, l = hyp(x, z) || 1; ox = x / l; oz = z / l; } // 往外（世界座標、水平）
        let sp = 0, sx = 0, sy = 0, sz = 0; if (P.sprawl && st.dead && DD > t.t0) { // 軟掉往外攤：身體落地後整隻腳倒平在地上，彈一下、晃一下
          const S = P.sprawl[min(t.k, P.sprawl.length - 1)], q = DD - t.t0, tl = st.landed ? st.tl || 0 : 0, q2 = max(0, tl - 0.45 * t.cT), T2 = 0.55, e = min(1, q2 / T2), fall = e * e, bt = max(0, q2 - T2), bn = bt > 0 ? 0.16 * Math.exp(-bt * 4.5) * abs(sin(bt * 11)) : 0, wob = bt > 0 ? 0.09 * Math.exp(-bt * 2.6) * sin(bt * 15 + t.k) : 0; let kick = 0; if (t.tw && tl > t.tw) { const z = tl - t.tw; kick = 0.34 * max(0, sin(min(PI, z * 7))) + 0.2 * max(0, sin(clamp((z - 0.62) * 8, 0, PI))); }
          const a = r.yaw + t.sd * (S[0] + t.da), ax = sin(a), az = cos(a), a2 = a + t.sd * S[2], out = smooth(0, 0.8, q) * 0.5 * s, L = S[1] * t.lz * s, kx = Hx + ax * L, kz = Hz + az * L, ex = kx + sin(a2) * t.l3 * s * 0.985, ez = kz + cos(a2) * t.l3 * s * 0.985, x0 = t.sx + ox * out, z0 = t.sz + oz * out; tx = lerp(x0, ex, fall); tz = lerp(z0, ez, fall); const gt = r.gy(tx, tz) + 0.05 * s; ty = lerp(max(gt, t.sy - 6 * q * q), gt, fall) + kick * 0.3 * s; sp = fall; const ky = r.gy(kx, kz) + (0.24 + bn + kick) * s, l = t.l3 * s; sx = (kx - ex) / l; sz = (kz - ez) / l; sy = (ky - gt) / l; al = min(1, q / 0.9) * lerp(0.35, S[3], fall) + wob - kick * 0.5; }
        else if (st.dead && DD > t.t0) { // 這隻腳軟掉了：先往外滑、身體落地後慢慢往內蜷
          const q = DD - t.t0, out = smooth(0, 0.8, q) * 0.75 * s, cu = st.landed ? smooth(0, 1.25, (st.tl || 0) - t.cT) : 0, g = r.gy(tx, tz) + 0.06 * s; tx = lerp(t.sx + ox * out, Hx + ox * P.curl * t.lz * s + oz * t.sd * 0 , cu); tz = lerp(t.sz + oz * out, Hz + oz * P.curl * t.lz * s, cu); ty = lerp(max(g, t.sy - 6 * q * q), g + 0.12 * s, cu); if (cu > 0 && cu < 1) ty += sin(PI * cu) * 0.5 * s; fold = cu; al = P.limp * smooth(0.05, 1.15, q); }
        // 最後一節：平常幾乎直直插在地上，腳踩得越遠越往內傾；蜷起來時往外翻
        let hx = tx - Hx, hz = tz - Hz, dh = hyp(hx, hz); let ux = dh > 0.3 ? hx / dh : ox, uz = dh > 0.3 ? hz / dh : oz; if (dh <= 1.2 * s) { const w = smooth(0.3 * s, 1.2 * s, dh); ux = lerp(ox, ux, w); uz = lerp(oz, uz, w); const l = hyp(ux, uz) || 1; ux /= l; uz /= l; }
        const l1 = t.l1 * s, l2 = t.l2 * s, l3 = t.l3 * s, mxD = (l1 + l2) * 0.985, mnD = abs(l1 - l2) + 0.12 * (l1 + l2); let an = clamp(P.tar[0] + P.tar[1] * (dh / s - t.d0), -0.35, 0.8) + lean, wx = -ux * sin(an), wy = cos(an), wz = -uz * sin(an); if (fold > 0) { const a2 = lerp(PI / 2 - an, PI - 0.22 - 0.1 * (t.k % 2), fold); wx = -ux * cos(a2); wy = sin(a2); wz = -uz * cos(a2); } if (sp > 0) { wx = lerp(wx, sx, sp); wy = lerp(wy, sy, sp); wz = lerp(wz, sz, sp); const l = hyp(wx, wy, wz) || 1; wx /= l; wy /= l; wz /= l; }
        let kx = tx + wx * l3, ky = ty + wy * l3, kz = tz + wz * l3, D = hyp(kx - Hx, ky - Hy, kz - Hz);
        if (D > mxD) { let ax = Hx - tx, ay = Hy - ty, az = Hz - tz; const al2 = hyp(ax, ay, az) || 1; ax /= al2; ay /= al2; az /= al2; for (let i = 1; i <= 6 && D > mxD; i++) { const w = i / 6; let x = lerp(wx, ax, w), y = lerp(wy, ay, w), z = lerp(wz, az, w); const l = hyp(x, y, z) || 1; kx = tx + x / l * l3; ky = ty + y / l * l3; kz = tz + z / l * l3; D = hyp(kx - Hx, ky - Hy, kz - Hz); } }
        else if (D < mnD) for (let i = 1; i <= 6 && D < mnD; i++) { const w = i / 6 * 0.9; let x = lerp(wx, ux, w), y = lerp(wy, 0.35, w), z = lerp(wz, uz, w); const l = hyp(x, y, z) || 1; kx = tx + x / l * l3; ky = ty + y / l * l3; kz = tz + z / l * l3; D = hyp(kx - Hx, ky - Hy, kz - Hz); }
        // 膝蓋：往上往外；軟掉後往旁邊倒，但不會低於地面
        let px = ox * P.pole, py = 1, pz = oz * P.pole; if (al > 0.01) { const Dx = (kx - Hx) / D, Dy = (ky - Hy) / D, Dz = (kz - Hz) / D, k = py * Dy + px * Dx + pz * Dz; let ax = px - Dx * k, ay = py - Dy * k, az = pz - Dz * k; const l = hyp(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const D1 = min(D, (l1 + l2) * 0.999), ca = clamp((l1 * l1 + D1 * D1 - l2 * l2) / (2 * l1 * D1), -1, 1), hh = l1 * sqrt(1 - ca * ca), by = Hy + Dy * l1 * ca, kg = r.gy(Hx + Dx * l1 * ca, Hz + Dz * l1 * ca) + (P.kneeR || 0.3) * s, lim = acos(clamp((kg - by) / max(1e-3, hh * ay), -1, 1)), a = min(al, lim) * (t.home[1] >= st.hm[1] ? 1 : -1) * t.sd; const vx2 = Dy * az - Dz * ay, vy2 = Dz * ax - Dx * az, vz2 = Dx * ay - Dy * ax; px = ax * cos(a) + vx2 * sin(a); py = ay * cos(a) + vy2 * sin(a); pz = az * cos(a) + vz2 * sin(a); }
        r.ik2(t.fe, t.tb, t.ta, kx, ky, kz, px, py, pz); r.aim(t.ta, tx, ty, tz); r.done[t.cx] = r.done[t.fe] = r.done[t.tb] = r.done[t.ta] = 1; t.ex = tx; t.ey = ty; t.ez = tz;
      };
      for (const T of st.ropes) chain[T.ids[0]] = () => BM.rope(r, T, dt);
      r.loc.fill(0); if (P.extra) P.extra(r, X, dt, chain, b);
      r.pass(i => { for (let q = 0; q < 9; q++) R[i * 9 + q] = F[q]; const x = (J[i * 3] - jx) * s, y = (J[i * 3 + 1] - jy) * s, z = (J[i * 3 + 2] - jz) * s; Q[i * 3] = RX + F[0] * x + F[1] * y + F[2] * z; Q[i * 3 + 1] = RY + F[3] * x + F[4] * y + F[5] * z; Q[i * 3 + 2] = RZ + F[6] * x + F[7] * y + F[8] * z; }, chain);
      if (P.late) P.late(r, X, dt, b);
    }, tmp: { x: 0, y: 0, z: 0 }
  };
  return C;
};
/* 身體上的一點（雕塑時的座標）現在在世界的哪裡 */
BM.onBody = (r, bone, p, o) => r.at(bone, p, o || {});
/* 站著時的座標（左、上、前）→ 世界座標；y 從那裡的地面算起 */
BM.legLocal = (r, x, y, z, o) => { const c = cos(r.yaw), s = sin(r.yaw); o = o || {}; o.x = r.x + (c * x + s * z) * r.s; o.z = r.z + (-s * x + c * z) * r.s; o.y = r.gy(o.x, o.z) + y * r.s; return o; };

/* ---------- 遊戲裡才用得到的 ---------- */
const BS = G.beasts, W = G.world; if (!BS || !BS.add || !W) return;
/* 腳不要踩進房子裡：從身體中間往腳的方向看，被牆擋住就縮回來。用法：onMake(n, u) { BS.legWall(u.rig); } */
BS.legWall = r => { r.wallAt = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, l = hyp(dx, dz); if (l < 0.5) return 1; const t = W.rayHit(x0, r.y + 1.6, z0, dx / l, 0, dz / l, l + 0.4, true); return t < l + 0.4 ? max(0.25, (t - 0.45) / l) : 1; }; };
})();
