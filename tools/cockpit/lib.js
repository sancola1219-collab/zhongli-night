/* 駕駛座工具的共用部分（只在電腦上用 node 跑）：在假的瀏覽器裡載入遊戲的車身尺寸，再用 js/cockpitgeo.js 長出車內。 */
const L = require('../undead/lib'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = L.ROOT;
const ctx = { console, performance: { now: () => Date.now() }, setTimeout, navigator: { userAgent: '' }, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, innerWidth: 1280, innerHeight: 800 }; ctx.window = ctx; ctx.self = ctx;
const c2d = new Proxy({}, { get: (t, k) => /Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : /ImageData/.test(String(k)) ? () => ({ data: new Uint8ClampedArray(4 * 512 * 512) }) : k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true });
ctx.document = { createElement: () => ({ getContext: () => c2d, style: {}, width: 0, height: 0, appendChild() {} }), createElementNS: () => ({ style: {} }), getElementById: () => null, head: { appendChild() {} }, body: { appendChild() {} }, addEventListener() {} };
vm.createContext(ctx); for (const f of ['lib/three.min.js', 'js/core.js', 'js/models.js', 'js/trucks.js', 'js/sportscars.js', 'js/cockpitgeo.js']) vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), ctx, { filename: f });
const MD = vm.runInContext('G.models', ctx), CG = ctx.CockpitGeo;
module.exports = { L, MD, CG, spec: t => CG.spec(t, MD._car, MD.BIG) };
