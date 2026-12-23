// 相鄰難度對打：node test/ladder.js [局數] [時間倍率] [只測第幾級對上一級]
const { CELLS, chooseMove, winningLine } = require('../js/ai.js');
const games = +process.argv[2] || 10, scale = +process.argv[3] || 0.1;
const only = +process.argv[4];
for (let lv = only ? only - 1 : 1; lv < (only || 10); lv++) {
  let hi = 0, lo = 0, draw = 0, worst = 0;
  for (let g = 0; g < games; g++) {
    const b = Array(CELLS).fill(0), side = [0, g % 2 ? lv : lv + 1, g % 2 ? lv + 1 : lv];
    // 隨機開局，避免每局相同；兩局一組使用不同先手
    for (let p = 1; p <= 2; p++) { let c; do c = (5 + Math.floor(Math.random() * 5)) * 15 + 5 + Math.floor(Math.random() * 5); while (b[c]); b[c] = p; }
    let p = 1, n = 2;
    for (; n < CELLS; n++, p = 3 - p) {
      const t = Date.now(), c = chooseMove(b, p, side[p], scale);
      worst = Math.max(worst, Date.now() - t);
      if (b[c] !== 0) throw new Error('illegal ' + c);
      b[c] = p;
      if (winningLine(b, c)) break;
    }
    if (n === CELLS) draw++; else if (side[p] > lv) hi++; else lo++;
  }
  console.log(`Lv${lv + 1} vs Lv${lv}: ${hi} 勝 ${lo} 負 ${draw} 和  最長 ${worst}ms`);
}
