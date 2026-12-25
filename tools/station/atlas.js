/* 車站自己的圖集：樹葉、污漬、玻璃後面的樣子用老街畫好的，其他在 atlasS.js。畫：node tools/oldstreet/mkatlas.js --set station → assets/tystation/atlas.webp */
const KEEP = /^(lf|s(Drp|Mld|Pat|Wsh|Run|Spl|Crk|Blt|Edg)$|p\d$|pFr|pShop|pDark|cart|gal|tag$|notice$|menu|cR1$)/;
module.exports = require('../oldstreet/atlas').sub(id => KEEP.test(id), require('./atlasS'));
