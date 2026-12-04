'use strict';
/* 自動測試小工具：在瀏覽器主控台輸入 TestKit() 後，可用 T.tp()、T.tap()、G.sim() 快轉驗證。遊戲本身不會載入這個檔案的功能，除非手動呼叫。 */
window.TestKit = function () {
  G.resume(); G.paused = true;
  window.T = {
    tap(code) { Input.pressed[code] = true; G.tick(1 / 60); Input.endFrame(); },
    click() { Input.mpressed[0] = true; G.tick(1 / 60); Input.endFrame(); },
    hold(codes, sec) { for (const c of [].concat(codes)) Input.keys[c] = true; G.sim(sec); for (const c of [].concat(codes)) Input.keys[c] = false; },
    tp(x, z, yaw) { const p = G.player; if (p.veh) G.exitVehicle(true); if (G.world.ensure) G.world.ensure(x, z); p.x = x; p.z = z; p.vx = p.vz = 0; p.y = G.world.groundY(x, z); p.vy = 0; if (yaw !== undefined) { p.yaw = yaw; G.cam.yaw = yaw; } G.sim(0.05); },
    place(v, x, z, yaw) { v.x = x; v.z = z; v.yaw = yaw; v.vdir = yaw; v.speed = 0; v.steer = 0; G.sim(0.05); },
    reset() { const p = G.player; G.ent.clearWanted(); G.ent.clearPolice(); p.hp = 100; p.bustT = 0; p.atkCd = 0; if (G.cam && G.cam.want !== undefined) G.cam.want = 5; }, /* 鏡頭距離回到預設（玩家用滾輪調過也一樣） */
    render() { UI.drawMaps(); G.renderer.shadowMap.needsUpdate = true; G.renderer.render(G.scene, G.camera); },
    view(x, z, yaw, pitch, hour) { // 把鏡頭擺到某個地點拍照
      const p = G.player; if (p.veh) G.exitVehicle(true);
      p.x = x; p.z = z; p.vx = p.vz = 0; p.y = G.world.groundY(x, z); p.yaw = yaw; G.cam.yaw = yaw; G.cam.pitch = pitch === undefined ? 0.24 : pitch;
      if (hour !== undefined) G.clock = hour;
      G.sim(0.5); this.render();
    },
    /* 近拍：把鏡頭直接擺在 (cx,cy,cz) 看向 (tx,ty,tz)，不經過跟隨鏡頭 */
    shot(cx, cy, cz, tx, ty, tz, hour) {
      if (hour !== undefined) G.clock = hour;
      G.sim(0.1);
      G.camera.position.set(cx, cy, cz); G.camera.lookAt(tx, ty, tz); G.camera.updateMatrixWorld();
      G.gfx.update(0, G.player); G.models.updateWheels(0);
      UI.drawMaps(); G.renderer.shadowMap.needsUpdate = true; G.renderer.render(G.scene, G.camera);
      G.freezeCam = true;
    },
    /* 走到任務人物旁邊、把對話按完、接下任務 */
    startM(gx, gz) {
      UI.el.dchoices.textContent = ''; // 清掉上一段對話殘留的選項
      let sx = gx, sz = gz; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = gx + Math.cos(a) * 1.3, z = gz + Math.sin(a) * 1.3; if (!G.world.hitsSolid(x, z, 0.4)) { sx = x; sz = z; break; } } // 站在任務人物旁邊（不要疊在他身上）
      this.tp(sx, sz); G.sim(0.1); this.tap('KeyE');
      for (let i = 0; i < 8 && !UI.el.dchoices.textContent; i++) this.tap('KeyE');
      const last = UI.el.dtext.textContent; this.tap('Digit1'); G.sim(0.1);
      return { last, active: G.missions.active ? G.missions.active.id : null };
    },
    /* 鍵盤式自動駕駛：只會按 W/S/A/D，沿著路徑點開 */
    drive(v, wps, maxT) {
      let i = 0, t = 0; const K = Input.keys;
      while (i < wps.length && t < maxT && !G.player.dead && G.player.veh === v) {
        const w = wps[i], dx = w[0] - v.x, dz = w[1] - v.z, d = Math.hypot(dx, dz);
        if (d < (w[2] || 6)) { i++; continue; }
        const diff = U.angDiff(v.yaw, Math.atan2(dx, dz)), st = U.clamp(-diff * 2.5, -1, 1);
        const lim = Math.abs(diff) > 0.5 ? 7 : (d < 28 && i < wps.length - 1) ? 11 : 99, thr = v.speed > lim ? -1 : 1;
        K.KeyW = thr > 0; K.KeyS = thr < 0; K.KeyD = st > 0.12; K.KeyA = st < -0.12;
        G.tick(1 / 60); Input.endFrame(); t += 1 / 60;
      }
      K.KeyW = K.KeyS = K.KeyA = K.KeyD = false;
      return { reached: i >= wps.length, sec: +t.toFixed(1) };
    },
    /* 近戰自動打手：面向最近的敵人、靠近、出手 */
    brawl(targets, maxT) {
      let t = 0; const K = Input.keys, p = G.player;
      while (t < maxT && !p.dead && targets.some(n => n.hp > 0)) {
        let b = null, bd = 1e9;
        for (const n of targets) if (n.hp > 0) { const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; b = n; } }
        G.cam.yaw = Math.atan2(b.x - p.x, b.z - p.z);
        const rng = WEAPONS[p.cur].range; K.KeyW = bd > rng - 0.4; K.ShiftLeft = bd > 4;
        if (bd < rng && p.atkCd <= 0) Input.mpressed[0] = true;
        G.tick(1 / 60); Input.endFrame(); t += 1 / 60;
      }
      K.KeyW = K.ShiftLeft = false;
      return +t.toFixed(1);
    },
    /* 槍戰自動瞄準：把準心對到目標身上再開槍（模擬玩家用滑鼠瞄準） */
    aimAt(n, height) {
      const p = G.player, cam = G.cam; let yaw = Math.atan2(n.x - p.x, n.z - p.z);
      for (let k = 0; k < 4; k++) { // 肩射鏡頭有橫向位移，疊代幾次修正
        const tx = p.x - Math.cos(yaw) * 0.55, tz = p.z + Math.sin(yaw) * 0.55; yaw = Math.atan2(n.x - tx, n.z - tz);
      }
      const tx = p.x - Math.cos(yaw) * 0.55, tz = p.z + Math.sin(yaw) * 0.55, d = Math.hypot(n.x - tx, n.z - tz);
      cam.yaw = yaw; cam.pitch = Math.atan2(p.y + 1.65 - (n.y + (height || 1.0)), d);
    },
    st() {
      const p = G.player, M = G.missions;
      return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), hp: Math.round(p.hp), armor: p.armor, money: p.money, bank: p.bank, wanted: p.wanted, heat: +p.heat.toFixed(1), seen: p.seen, cur: p.cur,
        veh: p.veh ? p.veh.type : null, dead: p.dead, busy: G.busy, obj: UI._c.objective, sub: UI.lastSub, banner: UI.lastBanner, mission: M.active ? M.active.id + ':' + M.idx : null, timer: +M.timer.toFixed(1) };
    },
  };
  return 'TestKit ready';
};
