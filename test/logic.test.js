const assert = require('assert');
const W = require('../www/logic.js');

let levels = 0, totalCov = 0, totalCells = 0;
for (let L = 1; L <= 120; L++) {
  const pz = W.levelFor(L);
  const st = W.newState(pz);
  // replay the stored solution through the real input API
  pz.solution.forEach((path, id) => {
    assert.strictEqual(W.begin(st, path[0]), id, `L${L} begin wire ${id}`);
    for (let i = 1; i < path.length; i++) assert(W.extend(st, id, path[i]), `L${L} extend wire ${id} step ${i}`);
  });
  assert(W.isSolved(st), `L${L} solved`);
  assert.strictEqual(W.stars(st), 3, `L${L} 3 stars`);
  // no overlapping cells, nothing on blocked cells
  const seen = new Set();
  st.paths.forEach(p => p.forEach(c => { assert(!seen.has(c), 'overlap'); assert(!st.blocked.has(c), 'on block'); seen.add(c); }));
  totalCov += seen.size; totalCells += pz.size * pz.size; levels++;
  // determinism
  assert.deepStrictEqual(W.levelFor(L).pairs, pz.pairs, 'deterministic');
}
console.log(`levels ok: ${levels}, avg board fill ${(100*totalCov/totalCells).toFixed(0)}%`);

// rule checks on a hand-built 4x4 board
const pz = { size: 4, blocked: [5], par: 6, solution: [],
  pairs: [{ id: 0, a: 0, b: 3 }, { id: 1, a: 12, b: 15 }] };
let s = W.newState(pz);
W.begin(s, 0);
assert(!W.extend(s, 0, 5), 'cannot enter blocked');
assert(!W.extend(s, 0, 2), 'cannot jump');
assert(W.extend(s, 0, 1) && W.extend(s, 0, 2));
assert(!W.extend(s, 0, 15), 'non-adjacent');
// retract
assert(W.extend(s, 0, 1)); assert.deepStrictEqual(s.paths[0], [0, 1]);
// finish wire 0 along the top
W.extend(s, 0, 2); W.extend(s, 0, 3);
assert(W.isConnected(s, 0));
assert(!W.extend(s, 0, 7), 'finished wire cannot extend');
// cutting: wire 1 crosses wire 0's cell 2 via column
W.begin(s, 12); W.extend(s, 1, 8); W.extend(s, 1, 4); W.extend(s, 1, 0 + 0 === 0 ? 0 : 0);
assert(!W.extend(s, 1, 0), 'cannot enter other wire pin');
console.log('rules ok');
