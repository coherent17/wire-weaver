const assert = require('assert');
const PL = require('../www/place.js');
const WW = require('../www/logic.js');

// exact optimum by exhaustive search (small boards only)
function exact(P) {
  let best = Infinity; const pos = new Array(P.k), used = new Set();
  const go = b => {
    if (b === P.k) { best = Math.min(best, PL.totalCost(P, pos)); return; }
    for (const c of P.freeCells) { if (used.has(c)) continue; used.add(c); pos[b] = c; go(b + 1); used.delete(c); }
  };
  go(0); return best;
}

let t0 = Date.now(), exactChecked = 0, startWorse = 0;
for (let L = 1; L <= 40; L++) {
  const P = PL.levelFor(L), p = PL.params(L);
  assert(P.k <= P.freeCells.length, `L${L} blocks fit`);
  assert(P.padCells.length === p.pads && new Set(P.padCells).size === p.pads, `L${L} pads distinct`);
  P.padCells.forEach(c => { const [r, cc] = [Math.floor(c / P.n), c % P.n]; assert(r === 0 || cc === 0 || r === P.n - 1 || cc === P.n - 1, 'pads on the edge'); });
  assert.strictEqual(new Set(P.start).size, P.k, `L${L} start placement is valid`);
  P.start.forEach(c => assert(!P.padCells.includes(c)));
  assert.strictEqual(new Set(P.names).size, P.k, `L${L} unique names`);
  P.nets.forEach(net => { assert(net.items.length >= 2 && new Set(net.items).size === net.items.length); });
  for (let b = 0; b < P.k; b++) assert(P.netsOf[b].length >= 1, `L${L} every block is wired`);
  assert.strictEqual(PL.totalCost(P, P.machine.pos), P.par, `L${L} par is reproducible from the machine's placement`);
  assert(PL.totalCost(P, P.start) >= P.par, `L${L} start no better than par`);
  if (PL.totalCost(P, P.start) > P.par) startWorse++;
  assert.deepStrictEqual(PL.levelFor(L).nets, P.nets, 'deterministic');
  if (P.k <= 5) { assert.strictEqual(P.par, exact(P), `L${L}: machine placer must find the exact optimum`); exactChecked++; }
}
console.log(`40 levels ok in ${Date.now() - t0} ms; machine matches the exact optimum on ${exactChecked} small levels; start is worse than par on ${startWorse}/40`);

// the machine is not beaten by fresh independent annealing runs on bigger boards
for (const L of [12, 20, 30]) {
  const P = PL.levelFor(L); let bestOther = Infinity; const r = WW.rng(L * 31 + 5);
  for (let i = 0; i < 10; i++) bestOther = Math.min(bestOther, PL.polish(P, PL.anneal(P, r, 4000).pos).cost);
  assert(P.par <= bestOther, `L${L}: machine ${P.par} should be <= independent runs ${bestOther}`);
}
console.log('machine is at least as good as 10 independent annealing runs on levels 12, 20, 30');

// rules
{
  const P = PL.levelFor(3), s = PL.newState(P);
  assert(!PL.move(s, 0, P.padCells[0]), 'cannot drop on a pad');
  const a = s.pos[0], b = s.pos[1];
  assert(PL.move(s, 0, b) && s.pos[0] === b && s.pos[1] === a, 'dropping on another block swaps them');
  assert(!PL.move(s, 0, b), 'same cell is a no-op');
  const free = P.freeCells.find(c => !s.pos.includes(c));
  assert(PL.move(s, 0, free) && s.pos[0] === free);
  assert.strictEqual(new Set(s.pos).size, P.k, 'blocks never overlap');
  assert(!PL.move(s, 0, -1) && !PL.move(s, 0, P.n * P.n));
  // hint always helps, and following hints reaches par-or-better
  const h = PL.newState(P); let guard = 0;
  while (!PL.solved(h) && guard++ < 60) { const hh = PL.hint(h); if (!hh) break; const before = PL.cost(h); PL.move(h, hh.block, hh.cell); assert(PL.cost(h) < before, 'hint reduces cost'); }
  assert(PL.cost(h) <= Math.round(P.par * 1.5), 'hint chain ends at or near par');
  // stars
  const m = PL.newState(P); m.pos = P.machine.pos.slice(); assert.strictEqual(PL.stars(m), 3);
  m.usedHint = true; assert.strictEqual(PL.stars(m), 2, 'hints cap at 2 stars');
}
const d = PL.dailyLevel(new Date(2026, 11, 13)); assert.deepStrictEqual(PL.dailyLevel(new Date(2026, 11, 13)).nets, d.nets);
console.log('rules, hints, stars and daily ok');
