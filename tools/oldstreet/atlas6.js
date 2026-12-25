/* 桃園景福宮用的圖（匾、對聯、圓洞門的門額、公告）。接在前面的圖下面，字都是自己編的（廟名除外） */
(function (G) {
  const f = ({ add, text, base, edge, drip, speck }) => {
    add('jMain', 300, 84, (c, w, h, R) => { base(c, w, h, 0x1d1917, R, 0.5); c.strokeStyle = '#b98a2c'; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10); text(c, '宮福景', 22, 10, w - 44, h - 20, { f: 'k', b: 2, col: 0xe3bb55 }); speck(c, w, h, R, 300, 0x000000, 0.2, 1.4); edge(c, w, h, 0.2); });
    ['香煙直上通霄漢', '鐘鼓齊鳴護市街', '廟前燈火千家近', '庭外榕陰百歲涼'].forEach((s, i) => add('jC' + i, 232, 40, (c, W, H, R) => { const w = H, h = W; c.translate(W, 0); c.rotate(Math.PI / 2); base(c, w, h, 0x2b2e2d, R, 0.6); text(c, s, 5, 9, w - 10, h - 18, { f: 'k', v: true, b: 2, col: 0xd9b04a }); edge(c, w, h, 0.15); }));
    ['門陽朝', '門霞映', '門安迎', '門和納'].forEach((s, i) => add('jM' + i, 160, 40, (c, w, h, R) => { base(c, w, h, 0x231d1a, R, 0.5); text(c, s, 12, 5, w - 24, h - 10, { f: 'k', b: 2, col: 0xd9b04a }); edge(c, w, h, 0.2); }));
    [['平安燈登記', 0xa9231c, 0xf4e6c0], ['廟埕請勿停車', 0xe9dfc4, 0xa9231c]].forEach((q, i) => add('jNt' + i, 56, 84, (c, w, h, R) => { base(c, w, h, q[1], R, 0.5); text(c, q[0], w / 2 - 9, 5, 18, h * 0.72, { f: 'k', v: true, b: 2, col: q[2] }); for (let k = 0; k < 4; k++) { c.fillStyle = 'rgba(60,40,20,.45)'; c.fillRect(10, h * 0.8 + k * 4, w - 20 - R.r(0, 12), 1.5); } drip(c, w, h, R, 4, 0x6a4c20, 0.2); edge(c, w, h, 0.25); }));
  };
  if (typeof module !== 'undefined') module.exports = f; else G.ATLAS6 = f;
})(this);
