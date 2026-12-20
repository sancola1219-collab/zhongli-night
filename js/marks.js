'use strict';
/* 任務人物的光環：腳下發光的旋轉光圈、頭上的光環和符號、遠處看得到的光柱。
   金黃＝可以接任務的人、藍綠＝任務要找／談／護送／載的人、紅＝要打的敵人（綠＝設成導航點的國道入口）。
   被房子擋住時，符號會淡淡地穿透顯示，旁邊有距離。
   全部用 6 個「一次畫很多個」的網格（instancing），不管幾個人都只多 6 次繪製；大小、遠近淡出都在著色器裡算。
   其他系統要加標記：G.marks.extra.push(() => ({ n: NPC 或 null, x, y, z, kind: 0～3, icon: 'enemy', main: true, key: 固定的物件或字串, name: 大地圖上的字 }) 或陣列)。 */
(function () {
const W = G.world, MS = G.missions; if (!W.ready || !MS) return;
const JOB = 0, FIND = 1, ENEMY = 2, ROAD = 3;
const COL = [[1, 0.77, 0.13], [0.13, 0.92, 0.82], [1, 0.2, 0.15], [0.16, 0.86, 0.42]]; // 直接是螢幕顏色（不經過色調映射，白天晚上都一樣鮮明）
const HEX = ['#ffc521', '#22ebd1', '#ff4a3a', '#1fb864'];
const touch = () => !!(G.touch && G.touch.on);
const MK = G.marks = { on: true, extra: [], list: [], JOB, FIND, ENEMY, ROAD, HEX, max: 14, jobs: 3, range: 650, near: 85, ms: 0 };

/* ================= 1. 現在要標哪些人 ================= */
/* 回傳 [{ n, key, kind, icon, main, x, y, z, d }]；main＝這一步的主角（遠處有光柱） */
MK.collect = function () {
  const out = [], p = G.player, c = MS.ctx, def = MS.active, s = def && def.steps[MS.idx], g0 = k => k && !k.removed && k.hp > 0;
  let hide = false;
  if (def && c) {
    for (const n of c.targets) if (g0(n)) out.push({ n, key: n, kind: ENEMY, icon: 'enemy', main: true });
    const who = s && s.who ? c[s.who] : null;
    for (const n of c.ents) { if (!g0(n) || n === c.thx || c.targets.indexOf(n) >= 0 || (n.type === 'gang' && !who)) continue;
      const main = !who || n === who; out.push({ n, key: n, kind: FIND, icon: n === who ? s.role || 'talk' : n === c.pass ? 'ride' : 'talk', main }); }
    if (MS.target && s && s.t === 'goto') for (const g of MS.givers) if (g0(g.npc) && U.dist(g.npc.x, g.npc.z, MS.target.x, MS.target.z) < 3.2) { out.push({ n: g.npc, key: g.npc, kind: FIND, icon: 'reward', main: true }); hide = true; } // 回去找委託人領賞
  }
  // 原本的黃色光柱：標的就是人的話整個收起來，人在附近（例如公園裡的阿嬤）只收光柱、留地上的範圍
  if (MS.marker) { MS.marker.visible = !hide; const b = MS.marker.children[1], t = MS.target; if (b) b.visible = !(t && out.some(q => q.kind === FIND && q.main && U.dist(q.n.x, q.n.z, t.x, t.z) < 30)); }
  for (const g of MS.givers) if (g0(g.npc) && MS.hasJob(g)) out.push({ n: g.npc, key: g.npc, kind: JOB, icon: 'job', main: true, giver: g });
  for (const f of MK.extra) { const q = f(); if (Array.isArray(q)) out.push(...q); else if (q) out.push(q); }
  for (const q of out) { if (q.n) { q.x = q.n.x; q.z = q.n.z; } q.d = U.dist(q.x, q.z, p.x, p.z); }
  return out;
};

/* ================= 2. 圖示和數字（一張貼圖） ================= */
const CELL = 128, TW = 1024, TH = 512, UV = {};
function atlas() {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH; const x = cv.getContext('2d'); x.lineJoin = x.lineCap = 'round';
  const cell = (id, i, j, w, h) => { UV[id] = [i / TW, 1 - (j + h) / TH, w / TW, h / TH]; return [i, j]; };
  // 水滴形的牌子：深色外框、白色細邊、漸層底，尖端朝下指著頭
  const pin = (id, n, c0, c1, dark, draw) => {
    const [X, Y] = cell(id, n * CELL, 0, CELL, CELL); x.save(); x.translate(X + 64, Y + 50);
    const path = () => { const r = 42, a = 0.62; x.beginPath(); x.arc(0, 0, r, Math.PI / 2 + a, Math.PI / 2 - a + Math.PI * 2); x.quadraticCurveTo(12, 50, 0, 68); x.quadraticCurveTo(-12, 50, -Math.sin(a) * r, Math.cos(a) * r); x.closePath(); };
    path(); x.lineWidth = 13; x.strokeStyle = dark; x.stroke(); x.lineWidth = 6; x.strokeStyle = '#fff'; x.stroke();
    const g = x.createRadialGradient(-12, -20, 6, 0, 0, 58); g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.fill();
    x.fillStyle = x.strokeStyle = '#fff'; draw(); x.restore();
  };
  const rr = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
  const GOLD = ['#ffe68a', '#f0a500', '#3a2300'], TEAL = ['#7ff7e6', '#0aa596', '#03302c'], RED = ['#ff9a86', '#d81e12', '#3a0502'];
  pin('job', 0, ...GOLD, () => { // 驚嘆號
    x.fillStyle = '#3a2300'; x.beginPath(); x.moveTo(-9, -27); x.quadraticCurveTo(0, -33, 9, -27); x.lineTo(5, 6); x.quadraticCurveTo(0, 11, -5, 6); x.closePath(); x.fill(); x.beginPath(); x.arc(0, 20, 7, 0, 7); x.fill(); });
  pin('talk', 1, ...TEAL, () => { // 對話泡泡
    rr(-25, -22, 50, 34, 12); x.fill(); x.beginPath(); x.moveTo(-10, 9); x.lineTo(-13, 25); x.lineTo(6, 10); x.closePath(); x.fill(); x.fillStyle = '#078577'; for (const a of [-12, 0, 12]) { x.beginPath(); x.arc(a, -5, 4.2, 0, 7); x.fill(); } });
  pin('escort', 2, ...TEAL, () => { // 盾牌加打勾：保護他
    x.beginPath(); x.moveTo(0, -28); x.quadraticCurveTo(12, -20, 24, -20); x.quadraticCurveTo(25, 12, 0, 26); x.quadraticCurveTo(-25, 12, -24, -20); x.quadraticCurveTo(-12, -20, 0, -28); x.fill(); x.strokeStyle = '#078577'; x.lineWidth = 7; x.beginPath(); x.moveTo(-10, -2); x.lineTo(-2, 7); x.lineTo(12, -11); x.stroke(); });
  pin('ride', 3, ...TEAL, () => { // 汽車正面
    x.beginPath(); x.moveTo(-17, -5); x.lineTo(-11, -22); x.quadraticCurveTo(0, -26, 11, -22); x.lineTo(17, -5); x.closePath(); x.fill(); rr(-25, -7, 50, 22, 7); x.fill(); rr(-22, 11, 11, 12, 3); x.fill(); rr(11, 11, 11, 12, 3); x.fill();
    x.fillStyle = '#078577'; x.beginPath(); x.moveTo(-11, -8); x.lineTo(-8, -18); x.quadraticCurveTo(0, -20, 8, -18); x.lineTo(11, -8); x.closePath(); x.fill(); for (const a of [-16, 16]) { x.beginPath(); x.arc(a, 3, 4, 0, 7); x.fill(); } });
  pin('enemy', 4, ...RED, () => { // 準星
    x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 18, 0, 7); x.stroke(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); x.beginPath(); x.moveTo(c * 12, s * 12); x.lineTo(c * 28, s * 28); x.stroke(); } x.beginPath(); x.arc(0, 0, 4.5, 0, 7); x.fill(); });
  pin('reward', 5, ...TEAL, () => { x.font = '900 50px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', 0, 2); });
  pin('hw', 6, '#4fd58a', '#08743a', '#02240f', () => { // 匝道：直的主線加一條岔上去的箭頭
    x.lineWidth = 8; x.beginPath(); x.moveTo(11, 24); x.lineTo(11, -12); x.stroke(); x.beginPath(); x.moveTo(-15, 24); x.quadraticCurveTo(-14, 8, 8, 1); x.stroke(); x.beginPath(); x.moveTo(11, -29); x.lineTo(24, -9); x.lineTo(-2, -9); x.closePath(); x.fill(); });
  { const [X, Y] = cell('glow', 7 * CELL, 0, CELL, CELL), g = x.createRadialGradient(X + 64, Y + 64, 0, X + 64, Y + 64, 63); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.18, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(X, Y, CELL, CELL); }
  // 距離的字：0～9、小數點、公尺、公里（深色描邊，白天晚上都看得清楚）
  const glyph = (id, t, i, j, w) => { const [X, Y] = cell(id, i, j, w, 80); x.font = '900 ' + (t.length > 1 ? 46 : 60) + 'px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 13; x.strokeStyle = 'rgba(8,10,14,.92)'; x.strokeText(t, X + w / 2, Y + 42); x.fillStyle = '#fff'; x.fillText(t, X + w / 2, Y + 42); };
  for (let k = 0; k < 10; k++) glyph('' + k, '' + k, k * 56, 160, 54);
  glyph('.', '.', 560, 160, 34); glyph('m', '公尺', 600, 160, 120); glyph('k', '公里', 730, 160, 120);
  const t = new THREE.CanvasTexture(cv); t.premultiplyAlpha = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t;
}

/* ================= 3. 六個網格 ================= */
const uni = { uT: { value: 0 }, uN: { value: 0 }, uV: { value: new THREE.Vector2(1280, 800) }, uK: { value: 660 }, uMin: { value: 30 } };
const L = {}; let group = null;
const NMAX = 16, SMAX = NMAX * 9;
const BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, toneMapped: false };
const HEAD = 'uniform float uT;uniform float uN;uniform vec2 uV;uniform float uK;uniform float uMin;\n';
function layer(name, base, n, attrs, vs, fs, order, extra) {
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); if (base.attributes.normal) g.setAttribute('normal', base.attributes.normal);
  const A = {}; let decl = ''; for (const k in attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * attrs[k]), attrs[k]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); A[k] = a; decl += 'attribute vec' + attrs[k] + ' ' + k + ';\n'; }
  g.instanceCount = 0; const mat = k => { const o = Object.assign({ uniforms: Object.assign({}, uni, k && k.uni), vertexShader: HEAD + decl + vs, fragmentShader: HEAD + fs, extensions: { derivatives: true } }, BLEND, k); delete o.uni; return new THREE.ShaderMaterial(o); };
  const m = new THREE.Mesh(g, mat(extra)); m.frustumCulled = false; m.renderOrder = order; m.castShadow = m.receiveShadow = false; group.add(m);
  m.onBeforeRender = (r, s, cam) => { r.getSize(uni.uV.value); uni.uK.value = cam.projectionMatrix.elements[5] * uni.uV.value.y / 2; }; // 用當下的鏡頭算「1 公尺在畫面上幾像素」
  return (L[name] = { g, A, m, mat, i: 0, n });
}
function build() {
  group = MK.group = new THREE.Group(); group.name = 'marks'; G.scene.add(group);
  const P1 = new THREE.PlaneGeometry(2, 2);
  // 腳下的光圈：外圈亮線、一段一段像彗星尾巴在轉的弧、反方向轉的刻度、往外擴散的波；敵人是四個往內指的箭頭
  const pf = new THREE.PlaneGeometry(2, 2); pf.rotateX(-Math.PI / 2);
  layer('ring', pf, NMAX, { iP: 4, iC: 4, iK: 2 }, `varying vec2 vP;varying vec4 vC;varying vec2 vK;
void main(){vP=position.xz;vC=iC;vK=iK;gl_Position=projectionMatrix*viewMatrix*vec4(iP.xyz+position*iP.w,1.);}`, `varying vec2 vP;varying vec4 vC;varying vec2 vK;
float ln(float d,float w){float a=fwidth(d)*1.3+.002;return 1.-smoothstep(w,w+a,abs(d));}
void main(){
  float r=length(vP);if(r>1.)discard;float an=atan(vP.y,vP.x)/6.2831853,k=vK.x;
  float o=ln(r-.84,.022);
  float n=k<.5?3.:k<1.5?2.:k<2.5?4.:1.,dir=k>1.5&&k<2.5?-1.:1.;
  float f=fract(an*n-uT*.28*dir+vK.y);if(dir<0.)f=1.-f;
  float arc=ln(r-.69,.045)*f*f*(1.-smoothstep(.965,1.,f));
  float t=fract(an*40.+uT*.5*dir),tick=ln(r-.55,.035)*smoothstep(0.,.12,t)*(1.-smoothstep(.34,.46,t))*.75;
  float q=fract(uT*.42+vK.y),pulse=ln(r-q*.84,.014)*(1.-q)*.55;
  float glow=exp(-abs(r-.84)*11.)*.5+smoothstep(.1,.84,r)*step(r,.84)*.2;
  float chev=0.;
  if(k>1.5&&k<2.5){float a=fract(an*4.+uT*.08)-.5;float b=a*1.5707963;vec2 c=vec2(r*cos(b),r*sin(b));float e=abs(c.y)-(c.x-.2)*.5,w=fwidth(e)*1.2;chev=(1.-smoothstep(0.,w,e))*(1.-smoothstep(.44,.45,c.x))*smoothstep(.0,.02,c.x-.2);tick=0.;}
  float a=clamp(o+arc+tick+pulse+glow+chev*.95,0.,1.),wh=clamp(o*.55+arc*f*.6+chev*.25,0.,.85);
  float shade=exp(-abs(r-.84)*16.)*.42*(1.-uN)*(1.-a);
  vec3 c=mix(vC.rgb,vec3(1.),wh)*a;
  gl_FragColor=vec4(c,max(a*mix(.94,.5,uN),shade+a*.5))*vC.a;
}`, 4, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
  // 光圈邊緣往上散的光
  const cy = new THREE.CylinderGeometry(1, 1.05, 1, 48, 1, true); cy.translate(0, 0.5, 0);
  layer('wall', cy, NMAX, { iP: 4, iC: 4, iK: 2 }, `varying vec3 vP;varying vec4 vC;varying vec2 vK;varying float vF;
void main(){vP=position;vec2 w=cameraPosition.xz-iP.xz-position.xz*iP.w;vF=abs(dot(normalize(position.xz),w/max(.01,length(w))));vC=iC;vK=iK;vec3 q=vec3(position.x*iP.w,position.y*.95,position.z*iP.w);gl_Position=projectionMatrix*viewMatrix*vec4(iP.xyz+q,1.);}`, `varying vec3 vP;varying vec4 vC;varying vec2 vK;varying float vF;
void main(){float an=atan(vP.z,vP.x),y=clamp(vP.y,0.,1.);
  float w=.62+.38*sin(an*3.-uT*2.4+vK.y*6.)+.2*sin(an*11.+uT*1.7);
  float a=pow(1.-y,2.6)*clamp(w,0.,1.2)*.58*smoothstep(.02,.6,vF);vec3 c=mix(vC.rgb,vec3(1.),pow(1.-y,9.)*.4)*a;
  gl_FragColor=vec4(c,a*mix(.85,.35,uN))*vC.a;}`, 5);
  // 頭上的光環：圓管，慢慢搖晃，有一道亮光繞著跑
  const to = new THREE.TorusGeometry(1, 0.085, 14, 72); to.rotateX(Math.PI / 2);
  layer('halo', to, NMAX, { iP: 4, iC: 4, iK: 2 }, `varying vec3 vN;varying vec3 vE;varying float vA;varying vec4 vC;
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
void main(){vC=iC;mat3 m=rx(.2*sin(uT*1.25+iK.y*6.3))*rz(.2*cos(uT*1.05+iK.y*9.));vA=atan(position.z,position.x);
  vec4 e=viewMatrix*vec4(iP.xyz+m*position*iP.w,1.);vE=-e.xyz;vN=mat3(viewMatrix)*(m*normal);gl_Position=projectionMatrix*e;}`, `varying vec3 vN;varying vec3 vE;varying float vA;varying vec4 vC;
void main(){float f=abs(dot(normalize(vN),normalize(vE)));float s=pow(max(0.,cos(vA-uT*2.6)),10.)+pow(max(0.,cos(vA-uT*2.6+3.1416)),10.);
  vec3 c=mix(vC.rgb,vec3(1.),clamp(pow(f,2.)*.55+s*.6,0.,1.));c*=mix(mix(.45,1.,smoothstep(0.,.45,f)),1.,uN);gl_FragColor=vec4(c,1.)*vC.a;}`, 6, { side: THREE.FrontSide, depthWrite: true });
  // 光柱：永遠面向鏡頭的一片，中間白、兩邊柔；遠的時候加寬，至少幾個像素
  const pb = new THREE.PlaneGeometry(2, 1); pb.translate(0, 0.5, 0);
  layer('beam', pb, NMAX, { iP: 4, iC: 4 }, `varying vec2 vP;varying vec4 vC;
void main(){vP=vec2(position.x,position.y);vC=iC;vec4 e=viewMatrix*vec4(iP.xyz,1.);float d=max(1.,-e.z),hw=max(.5,d/uK*uMin*.5);
  vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vC.a*=smoothstep(7.,34.,d);
  gl_Position=projectionMatrix*viewMatrix*vec4(iP.xyz+r*position.x*hw+vec3(0.,position.y*iP.w,0.),1.);}`, `varying vec2 vP;varying vec4 vC;
void main(){float x=vP.x*vP.x,y=vP.y;float core=exp(-x*42.),soft=exp(-x*5.5)*(1.-x);
  float f=pow(1.-y,1.15)*smoothstep(0.,.012,y)*(.88+.12*sin(y*70.-uT*5.));
  float a=clamp(core*.85+soft*.5,0.,1.)*f;vec3 c=mix(vC.rgb,vec3(1.),core*mix(.45,.75,uN))*a;gl_FragColor=vec4(c,a*mix(.95,.45,uN))*vC.a;}`, 5);
  // 圖示、光暈、距離的字：先畫一次不管遮擋的（淡），再畫一次正常的
  const tex = atlas();
  const VS = `varying vec2 vU;varying vec4 vC;varying float vG;varying float vT;
void main(){vec4 e=viewMatrix*vec4(iP.xyz,1.);float d=max(.5,-e.z),s=clamp(iP.w*uK/d,uMin,uMin*2.1);
  vC=iC;vG=iG.x;vT=iG.y;vC.a*=mix(1.,smoothstep(13.,19.,d),iG.y);if(iG.z>0.)s=max(iG.z*uK/d,iG.w);
  vec4 q=projectionMatrix*e;q.xy+=(iO.xy+position.xy*.5*iO.zw)*s/uV*2.*q.w;vU=iU.xy+(position.xy*.5+.5)*iU.zw;gl_Position=q;}`;
  const FS = `uniform sampler2D map;uniform float uGh;varying vec2 vU;varying vec4 vC;varying float vG;varying float vT;
void main(){vec4 t=texture2D(map,vU);if(t.a<.004)discard;float gh=uGh>0.?mix(uGh,.88,vT)*(1.-vG):1.;gl_FragColor=vec4(t.rgb*vC.rgb,t.a*(1.-vG*mix(.35,.9,uN)))*vC.a*gh;}`;
  const S = layer('sprite', P1, SMAX, { iP: 4, iO: 4, iU: 4, iC: 4, iG: 4 }, VS, FS, 9, { uni: { map: { value: tex }, uGh: { value: 0 } } });
  const gm = new THREE.Mesh(S.g, S.mat({ uni: { map: { value: tex }, uGh: { value: 0.58 } }, depthTest: false })); gm.frustumCulled = false; gm.renderOrder = 8; gm.onBeforeRender = S.m.onBeforeRender; group.add(gm); MK.ghost = gm;
}

/* 原本的目標圈、店家圈是一個上下一樣濃的半透明圓桶，看起來方方的：換成從地面往上淡出的光。
   大圈從旁邊看，左右兩側是圓桶的輪廓，會有一條切得很整齊的直線：越側面的地方越淡；底下再鋪一圈往裡往外都慢慢淡掉的光暈，邊緣就糊開了 */
let fade = null;
const GLOW = { vertexShader: 'varying vec2 vP;void main(){vP=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform vec3 c;uniform float R,W;varying vec2 vP;void main(){float d=(length(vP)-R)/W;float a=d>0.?exp(-d*d*3.2)*(1.-smoothstep(.75,1.,d)):exp(-d*d*1.6)*.85+.15*exp(d*.35);gl_FragColor=vec4(c,a*.5);}' };
function glow(g, ring, m) { // 地上的光暈：往外最多 4 公尺，小圈照比例縮小
  const R = ring.geometry.parameters && ring.geometry.parameters.radiusTop; if (!R || R < 1.2) return; const w = Math.min(4, R * 0.5), ge = new THREE.CircleGeometry(R + w, 56); ge.rotateX(-Math.PI / 2);
  const k = new THREE.Mesh(ge, new THREE.ShaderMaterial(Object.assign({ uniforms: { c: { value: m.color }, R: { value: R }, W: { value: w } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 }, GLOW)));
  k.position.y = 0.17 - ring.position.y; k.renderOrder = 3; k.userData.glow = true; ring.add(k);
}
function soften(g) {
  g.userData.soft = true; const ring = g.children[0], m = ring && ring.material; if (!m || m.alphaMap) return;
  if (!fade) { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const x = cv.getContext('2d'); for (let y = 0; y < 64; y++) { const v = 1 - (y + 0.5) / 64, a = Math.round(255 * Math.min(1, Math.pow(1 - v, 2.3) * 0.9)); x.fillStyle = 'rgb(' + a + ',' + a + ',' + a + ')'; x.fillRect(0, y, 4, 1); } fade = new THREE.CanvasTexture(cv); fade.generateMipmaps = false; fade.minFilter = THREE.LinearFilter; }
  m.alphaMap = fade; m.opacity = 0.62;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', () => '#include <common>\nvarying float vSil;').replace('#include <project_vertex>', () => '#include <project_vertex>\n{ vec2 wn = normalize((mat3(modelMatrix) * normal).xz), wd = cameraPosition.xz - (modelMatrix * vec4(transformed, 1.0)).xz; vSil = abs(dot(wn, wd / max(0.01, length(wd)))); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', () => '#include <common>\nvarying float vSil;').replace('#include <alphamap_fragment>', () => '#include <alphamap_fragment>\ndiffuseColor.a *= smoothstep(0.03, 0.8, vSil);');
  };
  m.customProgramCacheKey = () => 'mark-soft'; m.needsUpdate = true; glow(g, ring, m);
}

/* ================= 4. 每格更新 ================= */
const ST = new Map(); // 每個標記的狀態：淡入淡出、頭的高度
const V3 = new THREE.Vector3();
/* 頭頂離腳多高（蹲、坐、躺在地上都跟著；不受走路的晃動影響） */
function headUp(n) {
  const h = n.h; if (!h || !h.g) return 1.75;
  const sc = (h.look && h.look.scale) || 1; if (!h.g.visible) return n.state === 'down' ? 0.5 : 1.74 * sc;
  const b = (h.sk && h.sk.bones && h.sk.bones.head) || h.head; if (!b) return 1.74 * sc;
  const y = b.matrixWorld.elements[13] - h.g.matrixWorld.elements[13]; return y > 0.02 && y < 2.4 ? y + 0.2 * sc : n.state === 'down' ? 0.5 : 1.74 * sc; // 頭的骨頭在下巴那裡
}
const put = (A, k, a, b, c, d) => { const q = A.array; k *= 4; q[k] = a; q[k + 1] = b; q[k + 2] = c; q[k + 3] = d; };
function sprite(p, m, ox, oy, w, h, id, c, al, add, fade, gm, gp) { // ox、oy、w、h 以圖示大小為單位；gm>0 時改用公尺算大小（光暈）
  const S = L.sprite, k = S.i; if (k >= S.n) return; S.i++; const u = UV[id], A = S.A;
  put(A.iP, k, p[0], p[1], p[2], m); put(A.iO, k, ox, oy, w, h); put(A.iU, k, u[0], u[1], u[2], u[3]); put(A.iC, k, c[0], c[1], c[2], al); put(A.iG, k, add, fade, gm || 0, gp || 0);
}
const WHITE = [1, 1, 1];
MK.fmt = d => d >= 1000 ? (d / 1000).toFixed(1) + 'k' : Math.max(5, d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 10) * 10) + 'm';
MK.tick = function (dt) {
  if (!G.scene || !G.renderer) return; if (!group) build();
  for (const g of G.fx.markers) if (!g.userData.soft) soften(g);
  const t0 = performance.now(), mob = touch(), p = G.player, night = 1 - (G.dayF === undefined ? 1 : G.dayF);
  uni.uT.value = G.t % 3600; uni.uN.value = U.clamp(night + (G.rain || 0) * 0.25, 0, 1); uni.uMin.value = mob ? 25 : 31;
  const all = MK.on && G.started !== false && !p.skip ? MK.collect() : [], cap = mob ? 8 : MK.max, nJob = mob ? 2 : MK.jobs, near = mob ? 50 : MK.near;
  // 先任務、再接任務的人；各自近的優先
  all.sort((a, b) => ((a.kind === JOB) + (a.main ? 0 : 0.5) - (b.kind === JOB) - (b.main ? 0 : 0.5)) || a.d - b.d);
  const list = []; let jb = 0, en = 0; for (const q of all) { if (list.length >= cap) break; if (q.kind === JOB && (q.d > MK.range || ++jb > nJob)) continue; if (q.kind === ENEMY) q.first = en++ === 0; list.push(q); }
  MK.list = list; MK.all = all; for (const s of ST.values()) s.live = false;
  for (const q of list) { let s = ST.get(q.key); if (!s) ST.set(q.key, s = { a: 0, hy: q.n ? headUp(q.n) : q.h || 0, sd: (ST.size * 0.37 + 0.13) % 1 }); s.live = true; s.q = q; }
  for (const k in L) L[k].i = 0;
  for (const [key, s] of ST) {
    s.a = U.clamp(s.a + (s.live ? dt * 4 : -dt * 4.5), 0, 1); const q = s.q, n = q.n; if (n && n.removed) s.a = 0; if (s.a <= 0 && !s.live) { ST.delete(key); continue; }
    if (n) { s.hy += (headUp(n) - s.hy) * Math.min(1, dt * 7); q.x = n.x; q.z = n.z; q.y = n.y; if (n.veh) { q.x = n.veh.x; q.z = n.veh.z; q.y = (n.veh.y || 0); } }
    const x = q.x, z = q.z, y = q.y || 0, c = COL[q.kind], d = U.dist(x, z, p.x, p.z), top = y + (n ? s.hy : q.h || 0.4);
    let al = s.a; if (G.busy && d < 4) al *= 0.3; // 正在講話：淡一點，不擋臉
    if (d < near && n) {
      const f = al * U.clamp((near - d) / 12, 0, 1), k = L.ring.i, r = q.kind === ENEMY ? 0.95 : q.main ? 1.2 : 0.9, rr = r * (1 + 0.03 * Math.sin(G.t * 2.2 + s.sd * 6));
      if (k < NMAX) {
        L.ring.i = L.wall.i = L.halo.i = k + 1;
        put(L.ring.A.iP, k, x, y + 0.05, z, rr); put(L.wall.A.iP, k, x, y + 0.04, z, rr * 0.84); put(L.halo.A.iP, k, x, top + 0.2 + Math.sin(G.t * 1.8 + s.sd * 6) * 0.025, z, q.kind === ENEMY ? 0.21 : 0.26);
        for (const nm of ['ring', 'wall', 'halo']) { put(L[nm].A.iC, k, c[0], c[1], c[2], nm === 'wall' ? f * (q.main ? 1 : 0.6) : f); const a = L[nm].A.iK.array; a[2 * k] = q.kind; a[2 * k + 1] = s.sd; }
      }
      if (d < 40) sprite([x, top + 0.2, z], 1, 0, 0, 1, 0.55, 'glow', c, f * (0.35 + 0.4 * night), 1, 0, 1.25, 1);
    }
    const bob = Math.sin(G.t * 2.4 + s.sd * 6) * 0.04, pos = [x, top + (n ? 0.42 : 0.6) + bob, z], far = q.kind === JOB ? 1 - 0.35 * U.clamp((d - 150) / 450, 0, 1) : 1, ia = al * far * (q.main ? 1 : 0.75);
    sprite(pos, q.kind === ENEMY ? 0.36 : 0.46, 0, 0.47, q.kind === ENEMY ? 0.86 : 1, q.kind === ENEMY ? 0.86 : 1, q.icon, WHITE, ia, 0, 0);
    if (q.kind !== ENEMY || q.first || d > 60) { // 距離
      const t = MK.fmt(d), gw = ch => UV[ch][2] * TW / 80 * 0.5; let w = 0; for (const ch of t) w += gw(ch) * 0.8; let ox = -w / 2; for (const ch of t) { const g = gw(ch); sprite(pos, 0.46, ox + g * 0.4, 1.2, g, 0.5, ch, WHITE, ia, 0, 1); ox += g * 0.8; }
    }
    if (q.main && (q.kind !== ENEMY || q.first)) { const k = L.beam.i; if (k < NMAX) { L.beam.i++; put(L.beam.A.iP, k, x, top + 0.9, z, 75); put(L.beam.A.iC, k, c[0], c[1], c[2], al * (q.kind === JOB ? far * 0.9 : 1)); } }
  }
  for (const k in L) { const l = L[k]; l.g.instanceCount = l.i; l.m.visible = l.i > 0; if (l.i) for (const a in l.A) { const b = l.A[a]; b.updateRange.offset = 0; b.updateRange.count = l.i * b.itemSize; b.needsUpdate = true; } }
  MK.ghost.visible = L.sprite.i > 0; MK.ms = MK.ms * 0.95 + (performance.now() - t0) * 0.05;
};
MK.layers = L; MK.state = ST; MK.headUp = headUp;
G.onTick.push(dt => MK.tick(dt));

/* ================= 5. 地圖上的標示（ui.js 的小地圖、大地圖呼叫） ================= */
/* 這個位置的任務黃點要不要省略：那裡已經標了一個人 */
MK.covers = (x, z) => MK.list.some(q => q.n && q.kind !== JOB && U.dist(q.n.x, q.n.z, x, z) < 3.2);
/* 小地圖：範圍內是圓牌，範圍外貼在邊上、外側有小箭頭指方向；最近的一個加距離 */
MK.edge = function (c, toPx, S, x, z, pad) { const q = toPx(x, z), H = S / 2, dx = q[0] - H, dy = q[1] - H, d = Math.hypot(dx, dy), lim = H - pad; return d > lim ? { X: H + dx * lim / d, Y: H + dy * lim / d, a: Math.atan2(dy, dx), out: true } : { X: q[0], Y: q[1], out: false }; };
MK.disc = function (c, e, r, color, ch, o) {
  o = o || {}; c.save(); c.translate(e.X, e.Y);
  if (e.out) { c.save(); c.rotate(e.a); c.beginPath(); c.moveTo(r + 6.5, 0); c.lineTo(r - 1, -5.5); c.lineTo(r - 1, 5.5); c.closePath(); c.fillStyle = color; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1.6; c.stroke(); c.fill(); c.restore(); }
  else if (o.pulse) { const k = performance.now() / 1300 % 1; c.globalAlpha = 1 - k; c.strokeStyle = color; c.lineWidth = 2.2; c.beginPath(); c.arc(0, 0, r + 1 + k * 8, 0, 7); c.stroke(); c.globalAlpha = 1; }
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 4; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.stroke(); c.fillStyle = color; c.fill();
  if (ch) { c.fillStyle = o.ink || '#2a1800'; c.font = '900 ' + Math.round(r * 1.35) + 'px "Microsoft JhengHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 0, r * 0.06); }
  c.restore();
};
/* 貼邊的距離字：先記下來，圓牌都畫好再一起排。兩個方向差不多時字不能疊在一起（1.9公里 和 580公尺 會看成 1580公尺）：
   先放圓牌往圓心的那一側，被佔了就繞著圓牌找空的地方；重要的先放（任務要找的人 > 可接任務、敵人 > 國道），真的放不下就只留重要的 */
let TQ = []; MK.tag = (e, r, txt, color, pri) => TQ.push({ e, r, txt, color, pri: pri || 0 });
const DA = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8];
function tags(c, S, L) {
  const H = S / 2, fs = touch() ? 17 : 12, h = fs + 2, put = MK.miniTags = [], discs = L.map(a => [a.e, a.r]); for (const q of TQ) if (!discs.some(d => d[0] === q.e)) discs.push([q.e, q.r]);
  c.save(); c.font = '900 ' + fs + 'px "Microsoft JhengHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3.5; c.lineJoin = 'round';
  for (const q of TQ.sort((a, b) => b.pri - a.pri)) {
    const w = c.measureText(q.txt).width + 4, a0 = Math.atan2(H - q.e.Y, H - q.e.X); let best = null;
    for (let strict = 1; strict >= 0 && !best; strict--) for (const da of DA) {
      const a = a0 + da, X = q.e.X + Math.cos(a) * (q.r + 3 + w / 2), Y = q.e.Y + Math.sin(a) * (q.r + h / 2 + 2), x = X - w / 2, y = Y - h / 2;
      if (put.some(b => x < b.x + b.w && b.x < x + w && y < b.y + b.h && b.y < y + h)) continue;
      if (Math.max(Math.hypot(x - H, y - H), Math.hypot(x + w - H, y - H), Math.hypot(x - H, y + h - H), Math.hypot(x + w - H, y + h - H)) > H + (strict ? 0 : 6)) continue;
      if (strict && discs.some(([e, r]) => e !== q.e && Math.hypot(e.X - Math.max(x, Math.min(e.X, x + w)), e.Y - Math.max(y, Math.min(e.Y, y + h))) < r + 1)) continue;
      best = { txt: q.txt, x, y, w, h, X, Y }; break;
    }
    if (!best) continue; put.push(best); c.strokeStyle = 'rgba(0,0,0,.85)'; c.strokeText(q.txt, best.X, best.Y); c.fillStyle = q.color; c.fillText(q.txt, best.X, best.Y);
  }
  c.restore(); TQ = [];
}
const dist = d => d >= 1000 ? (d / 1000).toFixed(1) + '公里' : Math.round(d / 10) * 10 + '公尺'; MK.dist = dist;
const ICH = { talk: '找', escort: '護', ride: '載', reward: '$' };
/* 小地圖上每個圓牌的位置和大小（國道箭頭也要先知道，才閃得開）。近的排後面，畫在最上面 */
MK.plan = function (toPx, S) {
  const k = touch() ? 1.4 : 1, all = MK.all || [], L = [];
  const add = (q, r, ch, tag, ink) => L.push({ q, r, ch, tag, ink, e: MK.edge(null, toPx, S, q.x, q.z, r + 8) });
  const J = all.filter(q => q.kind === JOB).sort((a, b) => b.d - a.d); J.forEach((q, i) => add(q, (i === J.length - 1 ? 9.5 : 7) * k, q.giver ? q.giver.icon : '!', i === J.length - 1));
  const En = all.filter(q => q.kind === ENEMY).sort((a, b) => b.d - a.d); En.forEach((q, i) => { const last = i === En.length - 1, e = MK.edge(null, toPx, S, q.x, q.z, 14); if (!e.out || last) add(q, (last ? 6 : 5) * k, null, last); });
  const Fr = all.filter(q => q.kind === FIND).sort((a, b) => (a.main - b.main) || b.d - a.d); Fr.forEach((q, i) => add(q, (q.main ? 9 : 6.5) * k, q.main ? ICH[q.icon] || '找' : null, i === Fr.length - 1, '#00332e'));
  return L;
};
MK.mini = function (c, toPx, S) {
  const L = MK.plan(toPx, S); MK.miniN = L.length;
  for (const { q, r, ch, tag, ink, e } of L) { MK.disc(c, e, r, HEX[q.kind], ch, { pulse: q.main, ink }); if (e.out && tag) MK.tag(e, r, dist(q.d), HEX[q.kind], q.kind === FIND ? 3 : 2); }
  MK.miniDrawn = L.map(a => ({ kind: a.q.kind, out: a.e.out, X: a.e.X, Y: a.e.Y, r: a.r, name: a.q.n && a.q.n.name })); tags(c, S, L);
};
const nameOf = q => (q.giver && q.giver.name) || q.name || (q.n && q.n.name) || ''; // 標地點（沒有人）的話用 q.name
/* 靠在一起的點合成一群（d：多近算同一群） */
const groups = (L, d) => { const G0 = []; for (const a of L) { const hit = G0.filter(g => g.some(b => Math.hypot(a.x0 - b.x0, a.y0 - b.y0) < d)), g = [a]; for (const h of hit) { g.push(...h); G0.splice(G0.indexOf(h), 1); } G0.push(g); } return G0; };
/* 縮到很小的大地圖上，可接任務的人佔的地方（大大的區名要避開） */
MK.jobBoxes = (L, k) => groups(L.map(q => ({ x0: q[0], y0: q[1] })), 26 * k).map(g => { const x = g.reduce((s, a) => s + a.x0, 0) / g.length, y = g.reduce((s, a) => s + a.y0, 0) / g.length; return [x - 15 * k, y - 15 * k, 30 * k, 30 * k]; });
/* 大地圖：圓牌加名字。靠太近的會互相推開，用一條細線連回真正的位置。縮到很小時（o.far）靠在一起的人合成一個「！」，寫幾個人 */
MK.big = function (c, toPx, o) {
  const k = o.fs || 1, P = o.jobs || MK.prep(toPx, o);
  for (const a of P) if (Math.hypot(a.X - a.x0, a.Y - a.y0) > 4) { c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 4; c.beginPath(); c.moveTo(a.x0, a.y0); c.lineTo(a.X, a.Y); c.stroke(); c.strokeStyle = HEX[a.q.kind]; c.lineWidth = 2; c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(a.x0, a.y0, 2.6, 0, 7); c.fill(); }
  for (const a of P.slice().reverse()) MK.disc(c, { X: a.X, Y: a.Y }, a.r, HEX[a.q.kind], a.en ? null : a.grp ? '！' : a.q.giver ? a.q.giver.icon : ICH[a.q.icon] || '找', { pulse: a.q.main, ink: a.q.kind === FIND ? '#00332e' : undefined });
  const names = new Set();
  for (const a of P) { const nm = a.grp ? '可接任務 ' + a.grp.length + ' 人' : nameOf(a.q); if (!nm || (a.en && names.has(nm))) continue; names.add(nm); const t = a.q.kind === JOB && o.sc >= 0.22 && k < 1.3 ? nm + '（可接任務）' : nm; a.label = UI.mapLabel(c, o, a.X, a.Y, a.r + 3, t, { size: 13 * k, color: HEX[a.q.kind], bg: 'rgba(10,12,18,.88)', border: HEX[a.q.kind], must: !a.en && (a.q.kind === FIND || o.sc >= 0.12) }); } /* 縮小時放不下的名字就不寫（圖示還在） */
};
/* 先算好圓牌的位置、佔住地方：車站、地標的名字才不會被蓋住 */
MK.prep = function (toPx, o) {
  const all = (MK.all || []).filter(q => q.kind !== ROAD), k = o.fs || 1, S = o.S, P = [], J = []; MK.bigDrawn = P;
  for (const q of all) { const t = toPx(q.x, q.z); if (t[0] < -10 || t[1] < -10 || t[0] > S + 10 || t[1] > S + 10) continue; const en = q.kind === ENEMY; ((o.far || o.grp) && q.kind === JOB ? J : P).push({ q, x0: t[0], y0: t[1], X: t[0], Y: t[1], r: (en ? 6 : 11) * k, en }); }
  for (const g of groups(J, 26 * k)) { const a = g[0]; if (g.length > 1) { a.x0 = g.reduce((s, b) => s + b.x0, 0) / g.length; a.y0 = g.reduce((s, b) => s + b.y0, 0) / g.length; a.grp = g.map(b => b.q); a.r = 12 * k; a.X = a.x0; a.Y = a.y0; for (let i = 0, n = 0; i < 220; i++) { const t = i * 2.4, d = 3.2 * k * Math.sqrt(i), x = a.x0 + Math.cos(t) * d, y = a.y0 + Math.sin(t) * d; if (!UI.mapHit(o.occ, x - a.r, y - a.r, 2 * a.r, 2 * a.r)) { a.X = x; a.Y = y; n = 1; } if (n) break; } } P.push(a); } /* 合成一群：放在正中間，壓到國道入口就往旁邊挪 */
  for (let it = 0; it < 14; it++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; if (a.en || b.en) continue; let dx = b.X - a.X, dy = b.Y - a.Y, d = Math.hypot(dx, dy); const w = a.r + b.r + 5; if (d >= w) continue; if (d < 0.5) { dx = 1; dy = 0.2; d = 1; } const s = (w - d) / 2 / d; a.X -= dx * s; a.Y -= dy * s; b.X += dx * s; b.Y += dy * s; }
  for (const a of P) o.occ.push([a.X - a.r - 2, a.Y - a.r - 2, a.r * 2 + 4, a.r * 2 + 4]); return (o.jobs = P);
};
/* 大地圖上點到誰：回傳 { x, z, name }（點圖示就把導航點設在他身上） */
MK.hit = function (X, Y, fs) { let b = null, bd = 1e9; for (const a of MK.bigDrawn || []) { if (a.en) continue; const d = Math.hypot(a.X - X, a.Y - Y); if (d < a.r + 6 * (fs || 1) && d < bd) { bd = d; b = a; } } if (!b) return null; const p = G.player, q = b.grp ? b.grp.slice().sort((u, v) => U.dist(u.x, u.z, p.x, p.z) - U.dist(v.x, v.z, p.x, p.z))[0] : b.q; return { x: q.x, z: q.z, name: nameOf(q) || W.areaName(q.x, q.z), grp: b.grp ? b.grp.length : 0 }; };
})();
