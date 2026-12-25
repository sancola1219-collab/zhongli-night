/* 龍潭大池用的圖（吊橋橋面的字、南天宮的匾和對聯）。接在老街的圖下面，不動老街原本的位置 */
(function (G) {
  const f = ({ add, text, base, edge, drip, blot, speck }) => {
    /* 橋面上磨平的淺色石子拼成的字：字以外是透明的 */
    add('brTxt', 640, 104, (c, w, h, R) => { c.clearRect(0, 0, w, h); text(c, '龍潭觀光大橋', 8, 6, w - 16, h - 12, { f: 'h', b: 2, col: 0xe6e3d9 }); c.save(); c.globalCompositeOperation = 'source-atop'; speck(c, w, h, R, 2600, 0x8f8a7d, 0.55, 1.8); speck(c, w, h, R, 1400, 0xffffff, 0.4, 1.4); c.restore(); }, { leaf: true });
    /* 廟的匾、對聯（自己編的） */
    add('nMain', 384, 104, (c, w, h, R) => { base(c, w, h, 0x7c1c18, R, 0.5); c.strokeStyle = '#c9982f'; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10); text(c, '宮天南', 26, 12, w - 52, h - 24, { f: 'k', b: 2, col: 0xe3bb55 }); edge(c, w, h, 0.2); });
    ['湖光照殿千燈燦', '橋影迎人萬福臨', '水繞仙洲春不老', '雲開寶座月長圓'].forEach((s, i) => add('nC' + i, 304, 48, (c, W, H, R) => { const w = H, h = W; c.translate(W, 0); c.rotate(Math.PI / 2); /* 橫著放，用的時候再轉直 */ base(c, w, h, 0x231f1d, R, 0.6); text(c, s, 7, 14, w - 14, h - 28, { f: 'k', v: true, b: 2, col: 0xd9b04a }); edge(c, w, h, 0.15); }));
  };
  if (typeof module !== 'undefined') module.exports = f; else G.ATLAS5 = f;
})(this);
