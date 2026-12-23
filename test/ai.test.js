// 執行：node --test test/
const test = require('node:test'), assert = require('node:assert');
const { N, CELLS, LEVELS, chooseMove, winningLine, threats } = require('../js/ai.js');
const at = (x, y) => y * N + x;
const board = (black, white) => {
  const b = Array(CELLS).fill(0);
  black.forEach(([x, y]) => (b[at(x, y)] = 1));
  white.forEach(([x, y]) => (b[at(x, y)] = 2));
  return b;
};
test('共有 10 個難度', () => assert.equal(LEVELS.length, 10));
test('四個方向與邊界的勝負判定', () => {
  for (const [dx, dy, x, y] of [[1, 0, 0, 0], [0, 1, 14, 10], [1, 1, 10, 10], [1, -1, 0, 4]]) {
    const s = [0, 1, 2, 3, 4].map((k) => [x + dx * k, y + dy * k]);
    assert.equal(winningLine(board(s, []), at(...s[2])).length, 5);
    assert.equal(winningLine(board(s.slice(1), []), at(...s[2])), null);
  }
  // 不可跨行相連
  assert.equal(winningLine(board([[12, 0], [13, 0], [14, 0], [0, 1], [1, 1]], []), at(14, 0)), null);
});
test('4 級以上：能贏就贏、會擋四、會擋活三', () => {
  for (let lv = 4; lv <= 10; lv++) {
    const win = board([[3, 3], [4, 3], [5, 3], [6, 3]], [[3, 8], [4, 8], [5, 8], [6, 8]]);
    assert.ok([at(2, 8), at(7, 8)].includes(chooseMove(win, 2, lv, 0.1)), `win ${lv}`);
    const block = board([[3, 3], [4, 3], [5, 3], [6, 3]], [[2, 3], [9, 9], [5, 8]]);
    assert.equal(chooseMove(block, 2, lv, 0.1), at(7, 3), `block ${lv}`);
    if (lv > 4) {
      const three = board([[6, 7], [7, 7], [8, 7]], [[7, 8], [3, 3]]);
      assert.ok([4, 5, 9, 10].map((x) => at(x, 7)).includes(chooseMove(three, 2, lv, 0.1)), `three ${lv}`);
    }
  }
});
test('滿盤前最後一格也能下，且不更動輸入', () => {
  const b = Array.from({ length: CELLS }, (_, c) => ((((c % N) >> 1) + ((c / N) | 0)) % 2) + 1);
  b[100] = 0;
  const copy = b.slice();
  for (const lv of [1, 5, 10]) assert.equal(chooseMove(b, 1, lv, 0.1), 100);
  assert.deepEqual(b, copy);
});
test('威脅判斷：活三、衝四、活四', () => {
  assert.deepEqual(threats(board([[7, 7]], []), 1), { fives: 0, opens: 0 });
  assert.ok(threats(board([[6, 7], [7, 7], [8, 7]], []), 1).opens > 0);
  assert.equal(threats(board([[5, 7], [6, 7], [7, 7], [8, 7]], [[4, 7]]), 1).fives, 1);
  assert.equal(threats(board([[5, 7], [6, 7], [7, 7], [8, 7]], []), 1).fives, 2);
});
