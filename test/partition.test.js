const assert = require('assert');
const SP = require('../www/partition.js');
const WW = require('../www/logic.js');

// 1. solver agrees with an independent exhaustive search over assignments (small random graphs)
for (let t = 0; t < 40; t++) {
  const r = WW.rng(t + 1), n = 8, edges = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (r() < 0.4) edges.push({ a: i, b: j, w: 1 + Math.floor(r() * 3) });
  const locks = t % 2 ? { 0: 1, 3: 0 } : {};
  let best = Infinity;
  const recur = (i, sides, ones) => {
    if (i === n) { if (ones === n / 2) best = Math.min(best, SP.cutOf(edges, sides)); return; }
    for (const v of [0, 1]) { if (locks[i] !== undefined && locks[i] !== v) continue; sides[i] = v; recur(i + 1, sides, ones + v); }
  };
  recur(0, new Array(n), 0);
  assert.strictEqual(SP.solve(n, edges, locks).cut, best, `solver mismatch t=${t}`);
}
console.log('solver matches exhaustive search');

// 2. every level is valid, solvable, balanced start is not already optimal
let t0 = Date.now(), minOpt = 99, maxOpt = 0;
for (let L = 1; L <= 60; L++) {
  const pz = SP.levelFor(L);
  assert.strictEqual(pz.start.reduce((a, v) => a + v, 0), pz.n / 2, `L${L} balanced start`);
  for (const k in pz.locks) assert.strictEqual(pz.start[k], pz.locks[k], `L${L} lock respected at start`);
  assert(SP.cutOf(pz.edges, pz.start) > pz.opt, `L${L} start not optimal`);
  assert.strictEqual(SP.cutOf(pz.edges, pz.optSides), pz.opt, `L${L} optSides realises opt`);
  assert(pz.opt <= SP.cutOf(pz.edges, pz.planted), `L${L} opt <= planted`);
  pz.edges.forEach(e => assert(e.a < e.b && e.w >= 1 && e.w <= 3));
  assert.deepStrictEqual(SP.levelFor(L).edges, pz.edges, 'deterministic');
  // play it: toggle from start into optimum through the real API
  const st = SP.newState(pz);
  pz.optSides.forEach((v, i) => { if (st.sides[i] !== v) assert(SP.toggle(st, i) || pz.locks[i] !== undefined, `L${L} toggle`); });
  assert(SP.solved(st), `L${L} solvable via API`);
  assert.strictEqual(SP.stars(st), 3);
  minOpt = Math.min(minOpt, pz.opt); maxOpt = Math.max(maxOpt, pz.opt);
}
console.log(`60 levels ok in ${Date.now() - t0} ms, optimum range ${minOpt}-${maxOpt}`);

// 3. rules
const pz = SP.levelFor(1), st = SP.newState(pz);
assert(SP.balanced(st));
const i = st.sides.findIndex(v => v === 0); SP.toggle(st, i); assert(!SP.balanced(st) && SP.stars(st) === 0, 'unbalanced gives 0 stars');
const pl = SP.levelFor(25), s2 = SP.newState(pl), lk = +Object.keys(pl.locks)[0];
assert(!SP.toggle(s2, lk), 'locked guest cannot move');
const L = SP.forceLayout(pl.n, pl.edges, 1); assert(L.length === pl.n && L.every(p => p[0] >= 0 && p[0] <= 1));
const daily = SP.dailyLevel(new Date(2026, 11, 13)); assert.deepStrictEqual(SP.dailyLevel(new Date(2026, 11, 13)).edges, daily.edges);
console.log('rules ok');
