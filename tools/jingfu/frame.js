/* 桃園景福宮的座標：原點在廟前台階最上面的正中央，z 往廟埕、南門樓那邊（+），x 是面向廟時的右手邊（東），單位公尺。跟 js/kitdata.js 的 jingfu 一樣 */
const O = [8546.9, -4609.3], RY = 0.5097, c = Math.cos(RY), s = Math.sin(RY);
module.exports = { O, RY, P: (x, z) => { x -= O[0]; z -= O[1]; return [x * c - z * s, x * s + z * c]; }, W: (x, z) => [x * c + z * s + O[0], -x * s + z * c + O[1]] };
