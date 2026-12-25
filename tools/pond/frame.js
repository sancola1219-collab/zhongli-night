/* 龍潭大池的座標：x 沿著吊橋（0 在西岸廣場、往島上 +），z 往右手邊（南），單位公尺。
   原點和角度跟 js/kitdata.js 的 ltpond 一樣；P(遊戲x, 遊戲z) → 地標自己的 [x, z] */
const O = [-1742, 10152], RY = Math.atan2(82, 149), c = Math.cos(RY), s = Math.sin(RY);
module.exports = { O, RY, P: (x, z) => { x -= O[0]; z -= O[1]; return [x * c - z * s, x * s + z * c]; }, W: (x, z) => [x * c + z * s + O[0], -x * s + z * c + O[1]] };
