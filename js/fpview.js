'use strict';
/* 第一人稱視角（按 V 切換）：鏡頭在眼睛的位置，看得到自己拿槍的手；右鍵瞄準會把槍舉到正中間並放大視野，開槍有後座力。
   手跟槍另外用一個小場景畫在最上層（相機的近裁切面很近），才不會穿進牆壁、也不會被路面擋住。 */
(function () {
const FPV = G.fpv = { on: false };
let vmScene, vmCam, hemi, sun, root, wpn, handR, handL, curKey = '', kick = 0, punchArm = 1, ads = 0, lastVis = null;
const P = () => G.player;
FPV.active = () => FPV.on && !P().veh && !P().dead && !P().skip && !P().roofTp;
FPV.toggle = function () {
  FPV.on = !FPV.on;
  UI.sub(FPV.on ? '第一人稱視角（再按 V 切回第三人稱）。右鍵瞄準、左鍵開槍。' : '第三人稱視角', 2.5);
  if (!FPV.on && G.camera) { G.camera.fov = 62; G.camera.updateProjectionMatrix(); }
};
function init() {
  vmScene = new THREE.Scene(); vmCam = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
  hemi = new THREE.HemisphereLight(0xffffff, 0x6a6658, 0.9); vmScene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(0.6, 1, 0.4); vmScene.add(sun);
  root = new THREE.Group(); vmScene.add(root);
}
const mat = c => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, c, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x || 0, y || 0, z || 0); return m; }
/* 一隻手：手掌、握起來的手指、大拇指、手腕上的袖口、前臂往後下方伸出畫面 */
function hand(skin, sleeve, side) {
  const g = new THREE.Group(), sk = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.7, metalness: 0 }), sl = new THREE.MeshStandardMaterial({ color: sleeve, roughness: 0.9, metalness: 0 });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), sk); palm.scale.set(0.85, 1.05, 1.2); g.add(palm);
  for (let k = 0; k < 4; k++) { // 握起來的四根手指（指節一節一節彎進去）
    const x = -0.024 + k * 0.016, len = k === 0 || k === 3 ? 0.022 : 0.028;
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, len, 4, 8), sk); a.rotation.x = Math.PI / 2; a.position.set(x, -0.012, -0.048); g.add(a);
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.0088, 0.018, 4, 8), sk); b.position.set(x, -0.034, -0.066); g.add(b);
  }
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.034, 4, 8), sk); th.rotation.set(Math.PI / 2, 0, side * 0.5); th.position.set(side * 0.034, 0.016, -0.035); g.add(th);
  const fore = new THREE.Group(); fore.rotation.set(0.55, side * 0.28, 0); fore.position.set(side * 0.004, -0.008, 0.035); // 前臂往後下方、往外側伸出畫面
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.031, 0.17, 6, 12), sk); arm.rotation.x = Math.PI / 2; arm.scale.set(1, 1, 0.85); arm.position.z = 0.115; fore.add(arm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.3, 14), sl); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.34; fore.add(cuff);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 16), sl); rim.position.z = 0.19; fore.add(rim); // 袖口的反摺
  g.add(fore); return g;
}
function build() {
  const p = P(), id = p.cur, L = p.look || {}, key = id + '|' + (L.skin || 0) + '|' + (L.shirt || 0);
  if (key === curKey) return; curKey = key;
  while (root.children.length) root.remove(root.children[0]);
  const skin = L.skin || 0xe0ac69, sleeve = L.shirt || 0x2b2f38, w = WEAPONS[id];
  wpn = null; handR = hand(skin, sleeve, 1); handL = null;
  if (id === 'fist') { // 兩個拳頭
    handR.position.set(0.16, -0.16, -0.36); root.add(handR);
    handL = hand(skin, sleeve, -1); handL.position.set(-0.16, -0.16, -0.36); root.add(handL);
    return;
  }
  // 武器模型是照「前臂座標」做的（槍管朝 -y），轉成朝前方（-z）、握把朝下
  wpn = new THREE.Group(); wpn.rotation.order = 'ZYX'; wpn.rotation.set(Math.PI / 2, 0, Math.PI);
  const m = new THREE.Mesh(G.models.weaponGeo(id), G.mat.vc); m.position.set(0, 0.3, 0.03); wpn.add(m);
  const holder = new THREE.Group(); holder.add(wpn); handR.position.set(0, -0.045, 0.01); holder.add(handR);
  if (id === 'smg' || id === 'shotgun') { handL = hand(skin, sleeve, -1); handL.position.set(-0.012, -0.045, id === 'shotgun' ? -0.3 : -0.2); handL.rotation.y = -0.35; holder.add(handL); }
  if (w.melee) holder.rotation.set(0.5, 0, -0.35); // 球棒、刀：斜斜地拿著
  root.add(holder); root.userData.holder = holder;
}
FPV.kick = function () { kick = 1; };
FPV.update = function (dt) {
  const act = FPV.active(), p = P();
  if (act !== lastVis) { lastVis = act; if (p.h) p.h.g.visible = !act; }
  if (!act) return;
  if (!root) init(); build();
  const w = WEAPONS[p.cur], gun = !w.melee, aim = gun && Input.mb[2] && !G.busy;
  ads = U.lerp(ads, aim ? 1 : 0, Math.min(1, dt * 12)); kick = Math.max(0, kick - dt * 7);
  const bob = p.speed > 0.5 ? Math.min(1, p.speed / 7) : 0, ph = p.phase || 0;
  const bx = Math.sin(ph) * 0.012 * bob * (1 - ads * 0.8), by = -Math.abs(Math.cos(ph)) * 0.014 * bob * (1 - ads * 0.8);
  if (gun) {
    const hip = [0.17, -0.17, -0.46], sight = [0, -0.083, -0.46];
    root.position.set(U.lerp(hip[0], sight[0], ads) + bx, U.lerp(hip[1], sight[1], ads) + by, U.lerp(hip[2], sight[2], ads) + kick * 0.06);
    root.rotation.set(kick * 0.14, 0, 0);
  } else if (p.cur === 'fist') {
    root.position.set(bx, by, 0); root.rotation.set(0, 0, 0);
    const t = p.atkT > 0 ? 1 - p.atkT / (p.atkDur || 0.4) : 0, s = Math.sin(Math.min(1, t * 1.6) * Math.PI);
    const right = p.atkKind !== 'jab'; // 刺拳出左手，直拳出右手
    handR.position.set(0.16, -0.16 + (right ? s * 0.06 : 0), -0.36 - (right && p.atkKind !== 'kick' ? s * 0.32 : 0));
    handL.position.set(-0.16, -0.16 + (!right ? s * 0.06 : 0), -0.36 - (!right ? s * 0.32 : 0));
  } else { // 球棒、刀：揮的時候由右上往左下
    const t = p.atkT > 0 ? 1 - p.atkT / (p.atkDur || 0.7) : 0, s = Math.sin(Math.min(1, t * 1.3) * Math.PI);
    root.position.set(0.2 + bx - s * 0.3, -0.2 + by + s * 0.05, -0.45 - s * 0.15); root.rotation.set(-s * 0.8, s * 0.6, s * 0.9);
  }
  const day = G.dayF === undefined ? 1 : G.dayF; hemi.intensity = 0.35 + 0.55 * day; sun.intensity = 0.25 + 0.7 * day;
  if (G.scene && G.scene.environment) vmScene.environment = G.scene.environment;
};
/* 在主畫面畫完之後，清掉深度再畫手和槍 */
FPV.render = function (renderer, camera) {
  if (!FPV.active() || !root) return;
  vmCam.fov = camera.fov; vmCam.aspect = camera.aspect; vmCam.updateProjectionMatrix();
  const ac = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = ac;
};
})();
