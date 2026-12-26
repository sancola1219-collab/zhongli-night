'use strict';
/* 真人模型：Microsoft Rocketbox（MIT 授權）的人物與動作捕捉。
   近處的人換成有骨架的真人模型，走、跑、站、講話等用動作捕捉；打鬥、瞄準、舉手這些資料庫裡沒有的動作，
   用原本程式算出來的關節角度疊到真人骨架上。載入失敗（例如直接雙擊 index.html）時，遊戲照舊用拼裝人物。 */
(function () {
const PP = G.people = { ready: false, avs: {}, clips: {}, active: new Map(), pool: {}, MAX: 26, R2: 50 * 50 };
const MEN = ['Male_Adult_01', 'Male_Adult_03', 'Male_Adult_06', 'Male_Adult_09', 'Male_Adult_12'], WOMEN = ['Female_Adult_01', 'Female_Adult_03', 'Female_Adult_06', 'Female_Adult_09', 'Female_Adult_12'];
const ALL = MEN.concat(WOMEN, ['Business_Male_01', 'Business_Female_01', 'Police_Male_01', 'Delivery_Male_01']);
const CLIPS = { idle: 'm_idle_neutral_01', idle2: 'm_idle_look_around_01', idle3: 'm_idle_breathe_02', idleF: 'f_idle_neutral_01', walk: 'm_walk_neutral_01', walk2: 'm_walk_stroll_01', walkF: 'f_walk_neutral_01', run: 'm_run_neutral_01', run2: 'm_run_fast_01',
  talk: 'm_gestic_talk_neutral_01', talk2: 'm_gestic_talk_relaxed_01', listen: 'm_gestic_listen_neutral_01', phone: 'm_cell_phone_textmessage', wave: 'm_wave_01', film: 'm_take_picture', crouch: 'm_crouch_idle', angry: 'm_idle_angry_01' };
const BN = { spine: 'Bip01_Spine1', head: 'Bip01_Head', armL: 'Bip01_L_UpperArm', armR: 'Bip01_R_UpperArm', foreL: 'Bip01_L_Forearm', foreR: 'Bip01_R_Forearm', legL: 'Bip01_L_Thigh', legR: 'Bip01_R_Thigh', shinL: 'Bip01_L_Calf', shinR: 'Bip01_R_Calf', handR: 'Bip01_R_Hand', pelvis: 'Bip01_Pelvis', clavL: 'Bip01_L_Clavicle', clavR: 'Bip01_R_Clavicle' };
const QC = new THREE.Quaternion(), QCi = new THREE.Quaternion(), QD = new THREE.Quaternion(), QE = new THREE.Quaternion(), VY = new THREE.Vector3(0, 1, 0), VZ = new THREE.Vector3(0, 0, 1);
const Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), QT = new THREE.Quaternion(), QA = new THREE.Quaternion(), QR = new THREE.Quaternion(), QX = new THREE.Quaternion(), QY = new THREE.Quaternion(), QZ = new THREE.Quaternion(), EU = new THREE.Euler(), V1 = new THREE.Vector3();

/* ---------- 頭髮材質（主角、路人、自訂髮型都用這個） ----------
   原本是「透明度 0.45 以下整塊剪掉」的硬邊，加上 Lambert 沒有高光，黑頭髮看起來像一片黑色貼在頭上。改成：
   1. 髮尾用 alpha-to-coverage（4 倍抗鋸齒的取樣點）照透明度一根根淡出；沒有抗鋸齒的機器照舊剪邊。
   2. 沿著髮絲方向的高光（Kajiya-Kay）：帶髮色的柔和亮帶，被陰影擋住就沒有（原本還有一道偏白的細亮帶，在瀏海往內捲的折邊會亮成一條白線，拿掉了）。
   3. 髮絲細節：貼圖跟自己模糊後的版本比亮暗（一根根的明暗），高光的亮度、位置跟著變，才看得出是一絲一絲。
   4. 漫射用包覆打光（法線往上偏一點，背光面也透一點光）：頭髮是一束束半透光的，瀏海卡片垂在額頭前面、法線朝前下方，
      照一般 Lambert 會比頭頂暗很多，跟額頭上畫的頭髮接起來變成眼睛上面一條黑帶（looks.js 的頭髮影子也改成畫的頭髮上少壓一點）。 */
const HAIR_LIGHT = `
vec3 hairT = vec3( 0.0 ), hairC = vec3( 0.0 ), hairUpV = vec3( 0.0, 1.0, 0.0 ); float hairS = 0.0, hairN = 1.0, hairU = 0.0;
void RE_Direct_Hair( const in IncidentLight directLight, const in GeometricContext geometry, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  { /* 漫射：頭髮會透光、一層層互相反射，用「包覆」的打光（側面、背光也有一點光），法線再往上偏一點（像整頭頭髮的外形）。
       不然垂在額頭前面的瀏海卡片朝前、太陽在上面，瀏海會比頭頂畫的頭髮暗很多，變成眼睛上面一條黑帶 */
    vec3 Nd = normalize( geometry.normal + hairUpV * ( 0.6 * hairK.x ) );
    float dNL = saturate( ( dot( Nd, directLight.direction ) + hairK.x ) / ( 1.0 + hairK.x ) );
    reflectedLight.directDiffuse += dNL * directLight.color * BRDF_Lambert( material.diffuseColor ); }
  if ( hairS <= 0.0 ) return;
  vec3 H = normalize( directLight.direction + geometry.viewDir ), N = geometry.normal;
  float sh = ( hairN - 1.0 ) * 0.07;
  vec3 T2 = normalize( hairT + N * ( -0.14 + sh ) );
  float b = dot( T2, H ), s2 = pow( max( 0.0, 1.0 - b * b ), 16.0 );
  float lit = smoothstep( 0.0, 0.55, dot( N, directLight.direction ) ) * smoothstep( -0.25, 0.25, hairU ); // 朝下的面（瀏海往內捲的折邊、髮尾底下）沒有高光，不然會變成一條白線
  reflectedLight.directDiffuse += directLight.color * ( lit * hairS ) * ( s2 * hairK.y * hairC );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
PP.hairK = new THREE.Vector3(0.6, 0.12, 0.4); // 漫射包覆多少（0＝一般 Lambert）、高光強度、髮絲明暗加強多少（調整用）
/* 畫面有沒有開多重取樣（MSAA）：開場就決定、不會變。只問顯示卡一次：getParameter 會等顯示卡把手上的工作全部做完，每多一個路人就問一次，畫面會停住一、兩秒 */
let aaOn = null; function hasAA() { if (aaOn === null) { const gl = G.renderer && G.renderer.getContext(); if (!gl) return false; aaOn = gl.getParameter(gl.SAMPLES) > 0 || !!(gl.getContextAttributes() || {}).antialias; } return aaOn; }
PP.hairify = function (m) {
  if (m.userData.hair) return m;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey.bind(m), a2c = hasAA();
  m.userData.hair = true; m.alphaTest = m.alphaTest || 0.45; m.side = THREE.DoubleSide; m.extensions = Object.assign({}, m.extensions, { derivatives: true });
  if (a2c) { m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; } // 不能是 OPAQUE（three 會把 alpha 設成 1），用「直接蓋上去」的混合
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.hairK = { value: PP.hairK };
    sh.fragmentShader = (a2c ? '#define HAIR_A2C\n' : '') + sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 hairK;')
      .replace('#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>\n' + HAIR_LIGHT)
      .replace('#include <map_fragment>', `#include <map_fragment>
  #ifdef USE_MAP
  { vec4 hb4 = texture2D( map, vUv, 3.0 ); /* 模糊版本會混到旁邊透明的黑底：除以模糊後的不透明度，邊緣的髮尾才不會被當成特別亮 */
    float hL = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ), hB = dot( hb4.rgb * diffuse, vec3( 0.299, 0.587, 0.114 ) ) / max( hb4.a, 0.15 ); hairN = clamp( ( hL + 0.003 ) / ( hB + 0.003 ), 0.3, 1.8 ); diffuseColor.rgb *= mix( 1.0, hairN, hairK.z ); }
  #endif`)
      .replace('#include <alphatest_fragment>', `#ifdef HAIR_A2C
  { diffuseColor.a *= clamp( 0.7 + 0.3 * hairN, 0.0, 1.0 ); /* 邊緣附近暗的髮絲先透明：瀏海下緣散成一根根的髮尾，不是一條直線 */
    float aw = max( fwidth( diffuseColor.a ), 1e-3 ); diffuseColor.a = clamp( ( diffuseColor.a - alphaTest ) / ( aw + 0.2 ) + 0.5, 0.0, 1.0 ); if ( diffuseColor.a < 0.04 ) discard; }
  #else
  if ( diffuseColor.a < alphaTest ) discard;
  #endif`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), t = upV - normal * dot( normal, upV ); float tl = length( t );
    hairT = t / max( tl, 1e-4 ); hairU = dot( normal, upV ); hairUpV = upV; hairS = smoothstep( 0.12, 0.45, tl ) * pow( hairN, 1.5 ); /* 頭頂（髮絲往四面八方）高光淡掉 */
    hairC = clamp( diffuseColor.rgb / ( dot( diffuseColor.rgb, vec3( 0.3333 ) ) + 0.03 ) * 0.25, 0.0, 1.0 ); }`);
  };
  m.customProgramCacheKey = () => prevKey() + '|hair3' + (a2c ? 'a' : '');
  m.needsUpdate = true;
  return m;
};
PP.hairMat = map => PP.hairify(new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }));

/* ---------- 載入 ---------- */
PP.load = function () {
  if (!THREE.FBXLoader || !THREE.SkeletonUtils || location.protocol === 'file:') return;
  fetch('assets/anim.json').then(r => r.json()).then(js => {
    for (const k in CLIPS) if (js[CLIPS[k]]) { const c = PP.clips[k] = THREE.AnimationClip.parse(js[CLIPS[k]]); c.tracks = c.tracks.filter(t => t.name.indexOf('Bip01') === 0); } // 只留骨架本身的軌道
    if (!PP.clips.idle || !PP.clips.walk) return;
    const L = new THREE.FBXLoader(), TL = new THREE.TextureLoader(), first = PP.first || [], list = first.concat(ALL.filter(n => first.indexOf(n) < 0)); // 可選角色先載
    const next = () => {
      const name = list.shift(); if (!name) return;
      L.load('assets/people/' + name + '.fbx', fbx => { try { prep(name, fbx, TL); } catch (e) { console.warn('avatar', name, e); } setTimeout(next, 30); }, undefined, () => setTimeout(next, 30));
    };
    next();
  }).catch(() => {});
};
/* 這張臉（阿伯）閉眼時，眼皮裡面那一圈會露出來，貼圖上是一塊咖啡色：改成接著上下眼皮的膚色，下緣留一道睫毛的影子 */
function sealEyes(img) {
  const w = img.naturalWidth || img.width, cv = document.createElement('canvas'); cv.width = cv.height = w; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, w);
  for (const [u0, u1] of [[0.392, 0.472], [0.534, 0.612]]) {
    const X0 = Math.round(u0 * w), Y0 = Math.round(0.25 * w), n = Math.round((u1 - u0) * w), m = Math.round(0.065 * w), D = x.getImageData(X0, Y0, n, m), d = D.data, hole = (i, j) => { const k = (j * n + i) * 4; return d[k + 1] < 88 && d[k] - d[k + 1] > 30 && d[k] < 150; }, R = [];
    for (let i = 0; i < n; i++) { let a = -1, b = -1; for (let j = Math.round(m * 0.2); j < m * 0.85; j++) if (hole(i, j)) { if (a < 0) a = j; b = j; } R.push(b - a > 2 ? [a, b] : null); }
    const avg = (i, j0, j1) => { let r = 0, g = 0, b = 0, c = 0; for (let q = Math.max(0, i - 2); q <= Math.min(n - 1, i + 2); q++) for (let j = j0; j <= j1; j++) { const k = (j * n + q) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; c++; } return [r / c, g / c, b / c]; };
    const P = R.map((r, i) => r && [avg(i, Math.max(0, r[0] - 9), Math.max(1, r[0] - 6)), avg(i, Math.min(m - 2, r[1] + 6), Math.min(m - 1, r[1] + 9))]);
    for (let i = 0; i < n; i++) { if (!R[i]) continue; const a = R[i][0] - 3, b = R[i][1] + 2, [p, q] = P[i]; for (let j = Math.max(0, a); j <= Math.min(m - 1, b); j++) { const t = (j - a) / (b - a), s = (t > 0.84 ? 1 - 0.5 * Math.min(1, (t - 0.84) / 0.1) : 1 + 0.05 * Math.sin(t * 3)) * (0.985 + 0.03 * ((i * 7 + j * 13) % 5) / 5), k = (j * n + i) * 4; for (let c = 0; c < 3; c++) d[k + c] = Math.min(255, (p[c] + (q[c] - p[c]) * t * 0.6) * s); } }
    x.putImageData(D, X0, Y0);
  }
  cv.complete = true; cv.naturalWidth = cv.naturalHeight = w; cv.src = img.src; return cv; /* looks.js 會看這幾個欄位 */
}
function prep(name, fbx, TL) {
  let mesh = null; fbx.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  for (const c of fbx.children.slice()) if (c.isLight || c.isCamera) fbx.remove(c); // 檔案裡附的燈不要
  let left = 1, av = null; const done = () => { if (--left) return; PP.avs[name] = av; PP.pool[name] = []; PP.ready = true; }; // 貼圖下載完才換上真人模型：不然網路慢的時候會看到全黑的人
  const tex = k => { left++; const t = TL.load('assets/people/' + name + '_' + k + '.png', () => { if (k === 'head' && name === 'Male_Adult_03') { try { t.image = sealEyes(t.image); } catch (e) { /* 畫不了就用原圖 */ } } done(); }, undefined, done); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
  mesh.material = [].concat(mesh.material).map(m => {
    const nm = m.name || '';
    if (/opacity/i.test(nm)) return PP.hairMat(tex('opacity'));
    return new THREE.MeshLambertMaterial({ map: tex(/head/i.test(nm) ? 'head' : 'body') });
  });
  mesh.frustumCulled = false; mesh.castShadow = true;
  fbx.animations = [];
  // 量身高、確認面向，並記下「雙手自然下垂站好」時各骨頭的方向當基準
  const bb = new THREE.Box3().setFromObject(fbx), female = /Female/.test(name), sc = (female ? 1.63 : 1.74) / (bb.max.y - bb.min.y);
  const mixer = new THREE.AnimationMixer(fbx); mixer.clipAction(PP.clips.idle).play(); mixer.setTime(0.01); fbx.updateMatrixWorld(true);
  const bones = {}; for (const k in BN) bones[k] = fbx.getObjectByName(BN[k]);
  const toe = fbx.getObjectByName('Bip01_L_Toe0'), foot = fbx.getObjectByName('Bip01_L_Foot');
  const flip = toe.getWorldPosition(new THREE.Vector3()).z < foot.getWorldPosition(new THREE.Vector3()).z; // 臉朝 -z 的話要轉半圈
  const ref = {}; QR.setFromAxisAngle(V1.set(0, 1, 0), flip ? Math.PI : 0);
  for (const k in bones) { bones[k].getWorldQuaternion(Q1); ref[k] = QR.clone().multiply(Q1); }
  for (const s of ['L', 'R']) { const b = fbx.getObjectByName('Bip01_' + s + '_Foot'); if (b) { b.getWorldQuaternion(Q1); ref['foot' + s] = QR.clone().multiply(Q1); } } // 站著時腳掌的方向：蹲下時腳掌照這個放平
  const hp = bones.head.getWorldPosition(new THREE.Vector3()).multiplyScalar(sc), ankH = foot.getWorldPosition(new THREE.Vector3()).y * sc; // ankH：站著時腳踝離地多高
  mixer.stopAllAction(); mixer.uncacheRoot(fbx);
  av = { name, fbx, sc, flip, ref, female, headY: hp.y, ankH }; done();
}
function make(av) {
  const root = new THREE.Group(), inner = THREE.SkeletonUtils.clone(av.fbx);
  inner.scale.setScalar(av.sc); inner.rotation.set(0, av.flip ? Math.PI : 0, 0); root.add(inner);
  const bones = {}; for (const k in BN) bones[k] = inner.getObjectByName(BN[k]);
  let mesh = null; inner.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const hand = new THREE.Group(), head = new THREE.Group(); root.add(hand); root.add(head);
  return { av, root, inner, bones, mesh, hand, head, mixer: new THREE.AnimationMixer(inner), acts: {}, cur: null, wU: 0, wL: 0, wR: 0 };
}
/* 這個人該用哪個真人模型（決定後就固定） */
PP.pick = function (h, hint) {
  if (h.avFix) return PP.avs[h.avFix] ? (h.av = h.avFix) : null; // 玩家選的角色：還沒載入就先用拼裝模型
  if (h.av && PP.avs[h.av]) return h.av;
  if (G.looks && G.looks.npcPick) { const r = G.looks.npcPick(h, hint); if (r !== undefined) return r || (h.vip ? standIn(h) : null); } // 路人：照自己的外觀組一個真人模型（looks.js），還沒組好先用拼裝人物（任務人物：先用原版真人模型頂著）
  const L = h.look, have = a => a.filter(n => PP.avs[n]);
  let c = hint === 'cop' ? ['Police_Male_01'] : hint === 'office' ? [L.female ? 'Business_Female_01' : 'Business_Male_01'] : hint === 'delivery' ? ['Delivery_Male_01'] : hint === 'player' ? ['Male_Adult_12'] : null;
  const pf = G.player && G.player.h && G.player.h !== h ? G.player.h.avFix : null, mine = pf ? (PP.avs[pf] && PP.avs[pf].uses) || [pf] : []; // 路人不要跟主角撞臉、撞衫（自訂外觀：身體、臉、髮型來源都避開）
  const notMine = a => a.filter(n => mine.indexOf(n) < 0);
  c = have(c || []); if (!c.length) c = notMine(have(L.female ? WOMEN : MEN)); if (!c.length) c = notMine(have(ALL)); if (!c.length) return null;
  return (h.av = c[Math.floor(h.seed * 7.3) % c.length]);
};
/* 任務人物（cast.js 標 h.vip）的模型還沒組好：先用同一種身體、或同性別的原版真人模型，不讓人看到拼裝人物；組好的下一格就換掉 */
function standIn(h) {
  const want = h.lkSpec && h.lkSpec.body, c = [want].concat(h.look && h.look.female ? WOMEN : MEN).filter(n => n && PP.avs[n]); if (!c.length) return null;
  h.stand = true; return (h.av = c[0] === want ? want : c[Math.floor(h.seed * 7.3) % c.length]);
}
function attach(h, name) {
  const av = PP.avs[name], inst = PP.pool[name].pop() || make(av);
  if (av.npcMats) inst.mesh.material = av.npcMats(h, inst); // 路人的組合模型：每個人自己的顏色、帽子眼鏡口罩
  h.g.add(inst.root); h.torso.visible = false; h.legL.visible = false; h.legR.visible = false;
  inst.cur = null; inst.wU = inst.wL = inst.wR = 0; inst.mixer.stopAllAction(); inst.acts = {};
  PP.active.set(h, inst); h.sk = inst;
  if (h.umb) { inst.root.add(h.umb); h.umb.position.set(-0.19, 1.24, 0.37); }
}
function detach(h) {
  const inst = PP.active.get(h); if (!inst) return;
  if (h.held && h.held.parent === inst.hand) h.foreR.add(h.held);
  if (h.helmet.parent === inst.head) { h.head.add(h.helmet); h.helmet.position.set(0, -0.55, 0); }
  if (h.umb && h.umb.parent === inst.root) { h.torso.add(h.umb); h.umb.position.set(-0.19, 0.317, 0.373); }
  h.g.remove(inst.root); h.torso.visible = true; h.legL.visible = true; h.legR.visible = true;
  if (inst.lidK > 0) lids(inst, 0, 1); PP.active.delete(h); h.sk = null; PP.pool[inst.av.name].push(inst);
}
PP.release = detach;

/* ---------- 每格：決定誰用真人模型 ---------- */
let wants = [];
PP.want = function (h, d2, hint) { if (PP.ready && d2 < PP.R2 * (h.sk ? 1.15 : 1)) wants.push({ h, d2, hint }); };
PP.update = function (dt) {
  if (!PP.ready) { wants.length = 0; return; }
  const pri = w => w.hint === 'player' ? 2 : w.h.vip === 2 ? 1 : 0;
  wants.sort((a, b) => pri(b) - pri(a) || a.d2 - b.d2); // 主角、任務人物先排：旁邊人再多也一定用真人模型
  const keep = new Set();
  for (let i = 0; i < wants.length && i < PP.MAX; i++) { const w = wants[i]; if (w.h.stand && G.looks) { const nm = G.looks.npcPick(w.h, null); if (nm) { if (w.h.sk) detach(w.h); w.h.av = nm; w.h.stand = false; } } if (!w.h.sk) { const nm = PP.pick(w.h, w.hint); if (!nm) continue; attach(w.h, nm); } keep.add(w.h); w.h.sk.d2 = w.d2; }
  for (const h of Array.from(PP.active.keys())) if (!keep.has(h)) detach(h);
  wants.length = 0;
  PP.active.forEach((inst, h) => { roadLift(inst, h, dt); sync(h, inst, dt); });
  try { footShade(); } catch (e) { PP.shErr = e; }
};
/* 路面畫得比走路用的高度（W.groundY）高 5 公分：不把人墊高的話，鞋底和褲管會陷進柏油裡 */
function roadLift(inst, h, dt) {
  const W = G.world, g = h.g, a = g && g.position; let t = 0; if (W && a && g.parent === G.scene && W.groundY) { if (inst.rlx === undefined || Math.abs(a.x - inst.rlx) + Math.abs(a.z - inst.rlz) > 0.25 || Math.abs(a.y - inst.rly) > 0.1) { inst.rlx = a.x; inst.rlz = a.z; inst.rly = a.y; const y = W.groundY(a.x, a.z, a.y + 0.3); inst.rlt = y < 0.05 && y > -0.05 && Math.abs(a.y - y) < 0.3 ? 0.052 : 0; } t = inst.rlt; } inst.rl = inst.rl === undefined ? t : inst.rl + (t - inst.rl) * Math.min(1, (dt || 0.016) * 14);
}
/* 腳底下的暗影：兩隻腳各一塊；太陽影子關著的時候（手機、省電）濃一點，再加身體底下一塊淡的，腳抬高就變淡。一次畫完，不多花時間 */
let FS = null, SUNL = null; const FM = new THREE.Matrix4(), FV = new THREE.Vector3(), FC = new THREE.Color(), FW = new THREE.Vector3();
function footShade() {
  const W = G.world; if (!G.scene || !W) return; if (!SUNL) G.scene.traverse(o => { if (!SUNL && o.isDirectionalLight && o.shadow && o.shadow.mapSize.x >= 1024) SUNL = o; }); const off = !!(SUNL && G.gfx && G.gfx.shadowOn()); /* 真的有影子的時候 */
  if (!FS) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,.62)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    FS = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({ uniforms: { t: { value: new THREE.CanvasTexture(c) } }, vertexShader: 'varying vec2 vU; varying float vA; void main(){ vU = uv; vA = instanceColor.r; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 vU; varying float vA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.01, texture2D(t, vU).a * vA); }', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }), 120); FS.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(360), 3); FS.name = 'footShade'; FS.frustumCulled = false; FS.renderOrder = 1; G.scene.add(FS); }
  let n = 0; const put = (x, y, z, w, l, yaw, a) => { if (n >= 120 || a < 0.02) return; const c = Math.cos(yaw), s = Math.sin(yaw); FM.set(w * c, 0, l * s, x, 0, 1, 0, y, -w * s, 0, l * c, z, 0, 0, 0, 1); FS.setMatrixAt(n, FM); FS.setColorAt(n, FC.setRGB(a, a, a)); n++; };
  /* 太陽的影子從腳邊差不多半公尺才開始（影子貼圖的誤差），中間用一條長長的暗影接起來，人才不會像浮著 */
  let sx = 0, sz = 0, sl = 0; if (off) { const a = SUNL.position, b = SUNL.target.position, h = Math.hypot(a.x - b.x, a.z - b.z) || 1; sx = (b.x - a.x) / h; sz = (b.z - a.z) / h; sl = Math.min(1.1, 0.5 * h / Math.max(20, a.y - b.y)); } const syw = Math.atan2(sx, sz);
  const lit = 0.55 + 0.45 * Math.min(1, G.dayF === undefined ? 1 : G.dayF);
  PP.active.forEach((inst, h) => { if (n > 114 || inst.d2 > 900 || !h.g.visible || inst.root && !inst.root.visible || h.g.parent !== G.scene || h === (G.player && G.player.h) && G.fpv && G.fpv.active()) return; const a = h.g.position, gy = W.groundY(a.x, a.z, a.y + 0.5), sy = gy + (gy < 0.05 && gy > -0.05 ? 0.055 : 0) + 0.01, up = a.y - gy; if (up > 5 || up < -0.4) return; const air = Math.max(0, 1 - up / 5), o = h.po || {}; if (o.sit || o.swim >= 0) return;
    if (!inst.ftJ) inst.ftJ = ['L', 'R'].map(s => inst.inner.getObjectByName('Bip01_' + s + '_Foot')); let mx = 0, mz = 0, k = 0; for (const b of inst.ftJ) { if (!b) continue; b.getWorldPosition(FV); FW.set(0, 1, 0).transformDirection(b.matrixWorld); mx += FV.x; mz += FV.z; k++; const hi = Math.max(0, FV.y - sy - 0.1), t = Math.max(0, 1 - hi / 0.4), yw = h.g.rotation.y; put(FV.x + Math.sin(yw) * 0.06, sy, FV.z + Math.cos(yw) * 0.06, 0.33 + hi * 0.4, 0.6 + hi * 0.4, yw, (off ? 0.8 : 1) * t * lit * air); if (sl) put(FV.x + sx * (sl * 0.5 + 0.02), sy - 0.001, FV.z + sz * (sl * 0.5 + 0.02), 0.26, sl + 0.4, syw, 0.75 * t * lit * air); }
    if (k && !off) put((mx / k + a.x) / 2, sy - 0.002, (mz / k + a.z) / 2, 1.2, 1.2, 0, 0.85 * lit * air); });
  FS.count = n; FS.visible = n > 0; if (n) { FS.instanceMatrix.needsUpdate = true; FS.instanceColor.needsUpdate = true; }
}

/* 拜拜用的香：三炷香、點著的紅點，香頭上有幾縷往上飄的煙 */
let smokeTex = null;
function incenseProp() {
  const g = new THREE.Group(), stG = new THREE.CylinderGeometry(0.0028, 0.0028, 0.32, 5), stM = new THREE.MeshLambertMaterial({ color: 0x8a3a1a }), tipM = new THREE.MeshBasicMaterial({ color: 0xff5a1e });
  if (!smokeTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(230,230,230,0.6)'); gr.addColorStop(1, 'rgba(230,230,230,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); smokeTex = new THREE.CanvasTexture(cv); }
  g.smoke = [];
  for (let k = 0; k < 3; k++) {
    const ox = (k - 1) * 0.018, st = new THREE.Mesh(stG, stM), tip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 4), tipM); st.position.set(ox, 0.16, 0); st.rotation.z = (k - 1) * 0.06; tip.position.set(ox + (k - 1) * 0.01, 0.32, 0); g.add(st); g.add(tip);
    for (let j = 0; j < 3; j++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.5 })); sp.userData = { ox: ox + (k - 1) * 0.01, ph: j / 3 + k * 0.17 }; g.add(sp); g.smoke.push(sp); }
  }
  return g;
}
function animSmoke(g) { for (const sp of g.smoke) { const u = (G.t * 0.55 + sp.userData.ph) % 1; sp.position.set(sp.userData.ox + Math.sin(G.t * 2 + sp.userData.ph * 9) * 0.02 * u, 0.33 + u * 0.35, Math.cos(G.t * 1.7 + sp.userData.ph * 5) * 0.015 * u); sp.scale.setScalar(0.03 + u * 0.09); sp.material.opacity = 0.45 * (1 - u); } }
/* ---------- 每格：動作 ---------- */
function play(inst, key, fade) {
  if (inst.cur === key) return;
  const clip = PP.clips[key] || PP.clips.idle; let a = inst.acts[key]; if (!a) { a = inst.acts[key] = inst.mixer.clipAction(clip); }
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.time = (inst.av.sc * 7 + inst.root.id) % clip.duration; a.play();
  const p = inst.cur && inst.acts[inst.cur]; if (p) p.crossFadeTo(a, fade, false); inst.cur = key;
}
/* 把某根骨頭轉到「角色座標裡的目標方向」，w 是和動作捕捉混合的比例 */
function aim(inst, k, qChar, w) {
  const b = inst.bones[k]; if (!b || w <= 0.01) return;
  QX.copy(qChar); // 傳進來的可能就是下面要用的暫存變數，先抄一份
  b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(QY); inst.root.getWorldQuaternion(QZ);
  QY.invert().multiply(QZ).multiply(QX);
  if (w >= 0.99) b.quaternion.copy(QY); else b.quaternion.slerp(QY, w);
}
/* 在角色座標裡把骨頭繞 ax 多轉 ang（疊在動作捕捉上，子骨頭跟著動）：出拳時轉胯、肩膀往前送 */
function turnChar(inst, b, ax, ang) {
  if (!b || Math.abs(ang) < 1e-4) return;
  inst.root.getWorldQuaternion(QC); b.getWorldQuaternion(QD); QE.setFromAxisAngle(ax, ang);
  QD.premultiply(QCi.copy(QC).invert()).premultiply(QE).premultiply(QC); b.parent.getWorldQuaternion(QE); b.quaternion.copy(QE.invert().multiply(QD));
}
/* 眼皮：上眼皮往下拉、下眼皮往上一點點（眼皮骨頭在頭骨頭座標裡，x 是往上、y 是往前，公分） */
function lids(inst, want, dt) {
  if (!inst.lidB) { inst.lidB = []; for (const s of ['L', 'R']) for (const [n, x, y] of [['EyeBlinkTop', -1.3, 0.2], ['EyeBlinkBottom', 0.28, 0.06], ['Eye', 0, -0.55]]) { const b = inst.inner.getObjectByName('Bip01_' + s + n); if (b) inst.lidB.push([b, b.position.clone(), x, y]); } inst.lidK = 0; }
  inst.lidK = want ? Math.min(1, inst.lidK + (dt || 0.016) * 8) : Math.max(0, inst.lidK - (dt || 0.016) * 5); for (const [b, p0, x, y] of inst.lidB) b.position.set(p0.x + x * inst.lidK, p0.y + y * inst.lidK, p0.z);
}
/* 兩腳踩實：o.plant 是地板的高度，o.feet＝[[x,z],[x,z]] 指定左、右腳踩哪裡（沒給就在原地往下踩）。
   o.feetUp／feetPit／feetToe＝每隻腳抬高多少、腳跟抬起的角度、腳尖往左轉多少（揮刀跨步用，bladefx.js）。
   兩節 IK：太高搆不到地板時整個人往下沉一點，膝蓋往前彎，腳掌放平；放開時慢慢回到原本的動作 */
const PA = new THREE.Vector3(), PB = new THREE.Vector3(), PC = new THREE.Vector3(), PD = new THREE.Vector3(), PF = new THREE.Vector3();
function swingTo(b, child, to) { // 轉骨頭，讓它的下一節指向 to（世界座標）
  b.getWorldPosition(PC); child.getWorldPosition(PD); PD.sub(PC).normalize(); PC.subVectors(to, PC).normalize(); QX.setFromUnitVectors(PD, PC); b.getWorldQuaternion(QY); QX.multiply(QY); b.parent.getWorldQuaternion(QY); b.quaternion.copy(QY.invert().multiply(QX)); b.updateMatrixWorld(true);
}
function plant(inst, o, dt) {
  const on = o.plant !== undefined; inst.wP = U.clamp((inst.wP || 0) + (on ? 1 : -1) * (dt || 0.016) * 6, 0, 1); inst.plD = 0; if (on) { inst.plY = o.plant + (inst.rl || 0); inst.plF = o.feet || null; inst.plX = o.feetUp ? o : null; } const X = inst.plX, w = inst.wP * inst.wP * (3 - 2 * inst.wP); if (w < 0.01) return;
  if (!inst.ftJ) inst.ftJ = ['L', 'R'].map(s => inst.inner.getObjectByName('Bip01_' + s + '_Foot')); const B = inst.bones, J = inst.ftJ, ah = inst.av.ankH || 0.085, T = inst.plT || (inst.plT = [new THREE.Vector3(), new THREE.Vector3()]); if (!J[0] || !J[1] || !B.legL) return;
  inst.root.updateWorldMatrix(true, false); inst.inner.updateMatrix(); inst.inner.updateMatrixWorld(true); inst.root.getWorldQuaternion(QZ); PF.set(0, 0, 1).applyQuaternion(QZ); let yaw = Math.atan2(PF.x, PF.z); if (o.feetYaw !== undefined) inst.plA = o.feetYaw; else if (on) inst.plA = undefined; if (inst.plA !== undefined) yaw = inst.plA; PF.set(Math.sin(yaw), 0, Math.cos(yaw));
  let drop = 0; const L = []; for (const i of [0, 1]) { const up = i ? B.legR : B.legL, lo = i ? B.shinR : B.shinL, ft = J[i], t = T[i]; up.getWorldPosition(PA); lo.getWorldPosition(PB); ft.getWorldPosition(t); const a = PA.distanceTo(PB), b = PB.distanceTo(t), F = inst.plF && inst.plF[i]; if (F) { t.x = F[0]; t.z = F[1]; } t.y = inst.plY + ah + (X ? X.feetUp[i] + Math.sin(X.feetPit[i]) * 0.125 : 0); const h2 = (PA.x - t.x) ** 2 + (PA.z - t.z) ** 2, m = (a + b) * 0.992, need = t.y + Math.sqrt(Math.max(0.02, m * m - h2)) - PA.y; if (need < drop) drop = need; L.push([up, lo, ft, a, b]); }
  if (drop < 0) { inst.plD = -Math.max(-0.6, drop) * w; inst.inner.position.y -= inst.plD; inst.inner.updateMatrix(); inst.inner.updateMatrixWorld(true); }
  for (const i of [0, 1]) { const [up, lo, ft, a, b] = L[i], t = T[i], q0 = up.quaternion.clone(), q1 = lo.quaternion.clone(), q2 = ft.quaternion.clone(); up.getWorldPosition(PA); const ux = t.x - PA.x, uy = t.y - PA.y, uz = t.z - PA.z, d0 = Math.hypot(ux, uy, uz) || 1, d = Math.min((a + b) * 0.998, Math.max(Math.abs(a - b) + 0.02, d0)), ca = U.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca), dx = ux / d0, dy = uy / d0, dz = uz / d0, ty = X ? X.feetToe[i] : (i ? -0.2 : 0.2), ox = X ? Math.sin(yaw + ty * 0.7) - PF.x : Math.cos(yaw) * ty, oz = X ? Math.cos(yaw + ty * 0.7) - PF.z : -Math.sin(yaw) * ty; /* 膝蓋往前、稍微往外 */
    let px = PF.x + ox, py = 0, pz = PF.z + oz; const k = px * dx + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const pl = Math.hypot(px, py, pz) || 1; PB.set(PA.x + dx * a * ca + px / pl * a * sa, PA.y + dy * a * ca + py / pl * a * sa, PA.z + dz * a * ca + pz / pl * a * sa); swingTo(up, lo, PB); PB.set(PA.x + dx * d, PA.y + dy * d, PA.z + dz * d); swingTo(lo, ft, PB);
    QX.setFromAxisAngle(V1.set(0, 1, 0), yaw + ty); if (X) QX.multiply(Q1.setFromAxisAngle(V1.set(1, 0, 0), X.feetPit[i])); QX.multiply(i ? inst.av.ref.footR : inst.av.ref.footL); ft.parent.getWorldQuaternion(QY); ft.quaternion.copy(QY.invert().multiply(QX)); if (w < 0.99) { const a1 = up.quaternion.clone(), a2 = lo.quaternion.clone(), a3 = ft.quaternion.clone(); up.quaternion.copy(q0.slerp(a1, w)); lo.quaternion.copy(q1.slerp(a2, w)); ft.quaternion.copy(q2.slerp(a3, w)); } up.updateMatrixWorld(true); }
}
function sync(h, inst, dt) {
  const o = h.po || {}, p = h.pv, av = inst.av, hs = Math.floor(h.seed) % 3;
  // 基本動作：動作捕捉
  const amp = o.amp || 0, spd = o.spd || (amp > 0.75 ? 7 : amp > 0 ? 1.5 : 0);
  let key;
  if (o.dead || o.sit || o.hands || o.aim || o.lie || o.sitf || o.dance >= 0 || o.swim >= 0 || o.ledge) key = 'idle';
  else if (spd > 5.6) key = 'run2';
  else if (spd > 2.3) key = 'run';
  else if (amp > 0) key = av.female ? 'walkF' : (hs === 1 ? 'walk2' : 'walk');
  else if (o.cower) key = 'crouch';
  else if (o.call) key = 'idle';
  else if (o.film) key = 'film';
  else if (o.wave > 0) key = 'wave';
  else if (o.talk) key = hs === 1 ? 'talk2' : 'talk';
  else if (o.phone) key = 'phone';
  else key = av.female ? 'idleF' : (hs === 0 ? 'idle' : hs === 1 ? 'idle2' : 'idle3');
  play(inst, key, 0.28);
  const a = inst.acts[inst.cur]; if (a) a.timeScale = key === 'run2' ? U.clamp(spd / 5.84, 0.8, 1.5) : key === 'run' ? U.clamp(spd / 2.9, 0.8, 1.7) : key === 'walkF' ? U.clamp(spd / 1.21, 0.7, 1.7) : key === 'walk2' ? U.clamp(spd / 0.69, 0.7, 2.2) : key === 'walk' ? U.clamp(spd / 1.01, 0.7, 1.9) : 1;
  inst.mixer.update(dt);
  inst.mesh.castShadow = inst.d2 < 500; const rl = inst.rl || 0;
  if (!p) { inst.inner.position.y = rl; return; }
  // 疊加：打鬥、瞄準、舉手投降、受擊、倒地、坐著（騎機車）用程式算的關節角度
  const atk = o.attack > 0, full = (o.dead || o.sit || o.lie || o.sitf || o.dance >= 0 || o.swim >= 0 || o.ledge || o.vault >= 0) ? 1 : 0, hit = (o.hit || 0) * 0.85, jmp = (o.jump !== null && o.jump !== undefined) || o.land > 0 || o.prep > 0 || o.climb > 0 || o.pray > 0 || o.seat || o.crouch || o.rum || o.stair ? 1 : 0; // 跳躍、落地：全身用程式算的姿勢
  const grd = o.guard > 0 && !o.aim && !o.hands, tU = Math.max(full, atk || grd || o.aim || o.hands ? 1 : 0, hit, jmp && !o.aim && !atk ? 0.85 : 0, o.carry && !atk && !o.aim ? 1 : 0), tL = Math.max(full, (atk || grd) && (amp === 0 || o.kind === 'kick') ? 1 : 0, hit * 0.5, jmp && !atk ? 1 : 0), tR = ((o.umbrella || o.call) && !atk) ? 1 : 0;
  const k = full ? 1 : jmp ? 0.55 : 0.4; inst.wU += (tU - inst.wU) * k; inst.wL += (tL - inst.wL) * k; inst.wR += (tR - inst.wR) * 0.3;
  inst.inner.position.y = (p ? p[3] : 0) * inst.wL + rl; // 蹲下、落地緩衝：整個人往下（腳才不會懸空）
  const R = av.ref, wU = inst.wU, wL = inst.wL, wR = Math.max(wU, inst.wR), px = h.pvx;
  if (px && wL > 0.01) turnChar(inst, inst.bones.pelvis, VY, px[0] * wL); // 出拳：胯部跟著轉（站著時；走路時腳照動作捕捉，不轉）
  if (wU > 0.01 || wR > 0.01) {
    QT.setFromEuler(EU.set(p[0], p[1], p[2], 'XYZ')); aim(inst, 'spine', Q1.copy(QT).multiply(R.spine), wU * 0.9);
    if (px && (px[3] > 0.01 || px[4] > 0.01)) { turnChar(inst, inst.bones.clavL, VY, -0.32 * px[3] * wU); turnChar(inst, inst.bones.clavL, VZ, 0.1 * px[3] * wU); turnChar(inst, inst.bones.clavR, VY, 0.32 * px[4] * wU); turnChar(inst, inst.bones.clavR, VZ, -0.1 * px[4] * wU); } // 出拳那邊的肩膀往前送、微微聳起來護住下巴
    QA.copy(QT).multiply(Q1.setFromEuler(EU.set(p[4], p[5], p[6], 'XYZ'))); const qaL = QA.clone(); aim(inst, 'armL', Q1.copy(qaL).multiply(R.armL), wU);
    aim(inst, 'foreL', Q1.copy(qaL).multiply(Q2.setFromEuler(EU.set(p[10], 0, 0))).multiply(R.foreL), wU);
    QA.copy(QT).multiply(Q1.setFromEuler(EU.set(p[7], p[8], p[9], 'XYZ'))); const qaR = QA.clone(); aim(inst, 'armR', Q1.copy(qaR).multiply(R.armR), wR);
    aim(inst, 'foreR', Q1.copy(qaR).multiply(Q2.setFromEuler(EU.set(p[11], 0, 0))).multiply(R.foreR), wR);
    aim(inst, 'head', Q1.copy(QT).multiply(Q2.setFromEuler(EU.set(p[20], p[19], p[21], 'YXZ'))).multiply(R.head), wU * 0.8);
    if (px && G.fpv && G.fpv.tpFist && (px[1] > 0.01 || px[2] > 0.01)) { // 護架、出拳：拳頭用骨架本身的兩節 IK 對準目標（位置、拳心方向、手肘方向，models.js 的 fistPose），再握拳
      const ik = h.fikOn && h.fik && G.fpv.tpReach; if (ik) { G.fpv.tpReach(inst, 'L', h.fik.L, px[1] * wU); if (!h.heldId) G.fpv.tpReach(inst, 'R', h.fik.R, px[2] * wR); }
      G.fpv.tpFist(inst, 'L', px[1] * wU, ik); if (!h.heldId) G.fpv.tpFist(inst, 'R', px[2] * wR, ik);
    }
  }
  if (wL > 0.01) {
    for (const s of ['L', 'R']) { const i = s === 'L' ? 12 : 13; Q3.setFromEuler(EU.set(p[i], 0, p[i + 4], 'XYZ')); const qt = Q3.clone(); aim(inst, 'leg' + s, Q1.copy(qt).multiply(R['leg' + s]), wL); aim(inst, 'shin' + s, Q1.copy(qt).multiply(Q2.setFromEuler(EU.set(p[i + 2], 0, 0))).multiply(R['shin' + s]), wL); }
  }
  if (wL > 0.2 && (o.flat || o.rum === 2) && R.footL) { if (!inst.ftJ) inst.ftJ = ['L', 'R'].map(s => inst.inner.getObjectByName('Bip01_' + s + '_Foot')); for (const i of [0, 1]) { const b = inst.ftJ[i]; if (!b) continue; b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(QY); inst.root.getWorldQuaternion(QZ); b.quaternion.slerp(QY.invert().multiply(QZ).multiply(i ? R.footR : R.footL), Math.min(1, wL)); } } // 蹲著翻東西、彎腰抓球棒：腳掌平放在地上，不要腳尖朝下
  if (R.footL && (o.plant !== undefined || inst.wP > 0.01)) plant(inst, o, dt); // 兩腳踩實在地板上（揮球棒、彎腰、下床）
  if (wU < 0.5 && amp > 0 && Math.abs(o.acc || 0) > 0.03 && inst.bones.spine) { // 起跑：上身往前彎；急停：上身往後頓（疊在走路、跑步的動作上）
    const b = inst.bones.spine; b.parent.updateWorldMatrix(true, false); b.getWorldQuaternion(Q1); inst.root.getWorldQuaternion(Q2);
    Q3.copy(Q2).invert().multiply(Q1); QA.setFromAxisAngle(V1.set(1, 0, 0), o.acc > 0 ? 0.2 * o.acc : 0.12 * o.acc).multiply(Q3); aim(inst, 'spine', QA, 1 - wU);
  }
  if (wU < 0.5 && (Math.abs(o.look || 0) > 0.08 || Math.abs(o.lookP || 0) > 0.03)) { // 沒在出招時：轉頭看人（玩家：頭跟著鏡頭左右看、抬頭低頭）
    const b = inst.bones.head; b.parent.updateWorldMatrix(true, false); b.getWorldQuaternion(Q1); inst.root.getWorldQuaternion(Q2);
    Q3.copy(Q2).invert().multiply(Q1); QA.setFromAxisAngle(V1.set(0, 1, 0), U.clamp(o.look || 0, -1.2, 1.2) * 0.7).multiply(Q2.setFromAxisAngle(V1.set(1, 0, 0), o.lookP || 0)).multiply(Q3); aim(inst, 'head', QA, 1 - wU);
  }
  // 手上拿的東西、安全帽：跟著真人骨架的前臂與頭
  if (h.held || (h.helmet && h.helmet.visible)) inst.inner.updateMatrixWorld(true);
  if ((o.carry || (o.seat && o.eat >= 0)) && G.fpv && G.fpv.tpCurl) G.fpv.tpCurl(inst, o.seat ? 'R' : 'L', o.seat); // 拿食物的手、拿筷子的手要握起來
  // 拜拜：兩手中間拿著三炷點著的香，冒著細細的煙（插進香爐之後就不見了）
  if (o.pray > 0.35 && o.pray < 5.15) {
    if (!h.incense) h.incense = incenseProp();
    const L = inst.handL || (inst.handL = inst.inner.getObjectByName('Bip01_L_Hand')), Rb = inst.bones.handR; if (h.incense.parent !== inst.root) inst.root.add(h.incense);
    if (L && Rb) { inst.inner.updateMatrixWorld(true); const a = Rb.getWorldPosition(new THREE.Vector3()), c = L.getWorldPosition(new THREE.Vector3()); a.add(c).multiplyScalar(0.5); inst.root.worldToLocal(a); h.incense.position.copy(a).add(V1.set(0, 0.04, 0.06)); h.incense.rotation.set(0.25, 0, 0); h.incense.visible = true; animSmoke(h.incense); }
  } else if (h.incense) h.incense.visible = false;
  if (o.sleep || inst.lidK > 0) lids(inst, o.sleep && !(o.bedUp > 0.12) ? 1 : 0, dt); // 睡著：眼皮闔起來
  // 槍、刀、球棒：放進右手掌、手指包住（fpview.js），瞄準時手轉到槍口朝前；處理不了的才用舊的掛前臂方式
  const tp = G.fpv && G.fpv.tpHold ? G.fpv.tpHold(h, inst, o.aim ? inst.wU : 0) : false;
  if (tp && h.held && h.held.parent === inst.hand) h.foreR.add(h.held); // 舊的拼裝武器放回拼裝人物身上（已經隱藏）
  if (h.held && !tp) {
    if (h.held.parent !== inst.hand) inst.hand.add(h.held);
    const b = inst.bones.foreR; b.getWorldPosition(V1); inst.root.worldToLocal(V1); inst.hand.position.copy(V1);
    b.getWorldQuaternion(Q1); inst.root.getWorldQuaternion(Q2); inst.hand.quaternion.copy(Q2).invert().multiply(Q1).multiply(Q3.copy(R.foreR).invert());
  }
  if (h.helmet) {
    if (o.helmet) {
      if (h.helmet.parent !== inst.head) { inst.head.add(h.helmet); h.helmet.position.set(0, -0.63, 0.01); }
      const b = inst.bones.head; b.getWorldPosition(V1); inst.root.worldToLocal(V1); inst.head.position.copy(V1);
      b.getWorldQuaternion(Q1); inst.root.getWorldQuaternion(Q2); inst.head.quaternion.copy(Q2).invert().multiply(Q1).multiply(Q3.copy(R.head).invert());
      inst.head.visible = true;
    } else inst.head.visible = false;
  }
  if (h.umb && h.umb.parent !== inst.root) { inst.root.add(h.umb); h.umb.position.set(-0.19, 1.24, 0.37); }
}
})();
