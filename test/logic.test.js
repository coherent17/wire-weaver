const assert = require('assert');
const W = require('../www/logic.js');

// ---- 1. every level is valid; the machine's routing and the planted routing both replay through the real input API
function replay(P, paths) {
  const st = W.newState(P), N = P.size * P.size;
  paths.forEach((path, id) => {
    assert.strictEqual(W.begin(st, path[0], 0), id, `begin wire ${id}`);
    for (let i = 1; i < path.length; i++) assert(W.extend(st, id, path[i]), `extend wire ${id} step ${i} (${path[i - 1]}->${path[i]})`);
  });
  assert(W.isSolved(st), 'solved');
  // no node used twice, never on a blocked cell, pin shafts closed on layer 1
  const seen = new Set();
  st.paths.forEach(p => p.forEach(n => { assert(!seen.has(n), 'overlap'); assert(!P.blocked.includes(n % N), 'on block'); seen.add(n); }));
  // a pin post belongs to its own net: nobody else may use either end of it
  P.pairs.forEach(pr => st.paths.forEach((p, id) => { if (id !== pr.id) p.forEach(n => assert(n % N !== pr.a && n % N !== pr.b, 'foreign pin post used')); }));
  return st;
}
let t0 = Date.now(), withVias = 0, machineWins = 0, layered = 0, forced = 0;
for (let L = 1; L <= 60; L++) {
  const P = W.levelFor(L);
  assert.strictEqual(P.layers, L >= 6 ? 2 : 1, `L${L} layers`);
  assert(P.par > 0 && P.par < 1e9, `L${L} par`);
  const st = replay(P, P.machine);
  assert.strictEqual(W.cost(st), P.machine.reduce((s, p) => s + W.pathCost(p, P.size * P.size), 0));
  assert.strictEqual(W.stars(st), 3, `L${L} machine routing earns 3 stars`);
  if (L < 6) assert.strictEqual(W.viaCount(st), 0, `L${L} single layer has no vias`);
  if (P.solution) replay(P, P.solution);
  if (P.layers === 2) { layered++; if (P.vias > 0) withVias++; if (W.needsLayers(P)) forced++; }
  if (P.router !== null && P.planted !== null && P.router < P.planted) machineWins++;
  assert.deepStrictEqual(W.levelFor(L).pairs, P.pairs, 'deterministic');
}
console.log(`60 levels ok in ${Date.now() - t0} ms; vias required (machine cannot do it on one layer) on ${forced}/${layered} layered levels; machine uses a via on ${withVias}; router beat the generator on ${machineWins}`);
assert(forced / layered >= 0.9, 'at least 90% of layered levels must require vias');

// ---- 2. tutorial boards really need the second layer: exhaustive single-layer search finds nothing
function singleLayerSolvable(P) {
  const n = P.size, N = n * n, occ = new Array(N).fill(-1);
  P.blocked.forEach(c => (occ[c] = -2));
  P.pairs.forEach(p => { occ[p.a] = p.id; occ[p.b] = p.id; });
  const dfs = (id) => {
    if (id === P.pairs.length) return true;
    const { a, b } = P.pairs[id];
    const go = (cur) => {
      if (cur === b) return dfs(id + 1);
      const r = Math.floor(cur / n), c = cur % n;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc; if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const v = nr * n + nc;
        if (v === b) { if (go(v)) return true; continue; }
        if (occ[v] !== -1) continue;
        occ[v] = id; const ok = go(v); occ[v] = -1; if (ok) return true;
      }
      return false;
    };
    return go(a);
  };
  return dfs(0);
}
for (const L of [6, 7]) {
  const P = W.levelFor(L);
  assert(!singleLayerSolvable(P), `L${L} must be impossible on one layer`);
  assert(P.router !== null && P.vias >= 1, `L${L} machine solves it with vias`);
}
// sanity: the exhaustive checker does find a solution on an easy one-layer board
assert(singleLayerSolvable(W.levelFor(1)), 'checker finds level 1 solvable');
console.log('tutorial levels 6 and 7 are provably impossible on one layer, solved by the machine with vias');

// ---- 3. rules on a hand-built 4x4 board with 2 layers
{
  const P = W.finish({ size: 4, layers: 2, blocked: [5], seed: 1, pairs: [{ id: 0, a: 0, b: 3 }, { id: 1, a: 12, b: 15 }] });
  const N = 16, s = W.newState(P);
  assert.strictEqual(W.begin(s, 0, 0), 0);
  assert(!W.extend(s, 0, 5), 'blocked cell');
  assert(!W.extend(s, 0, 2), 'cannot jump');
  assert(W.extend(s, 0, N + 0), 'a wire may dive at its own pin (pins are posts through both layers)');
  assert(W.extend(s, 0, 0), 'and come back up (retract)');
  assert(W.extend(s, 0, 1) && W.extend(s, 0, 2));
  assert(!W.extend(s, 0, N + 3), 'cannot jump to layer 1 elsewhere');
  assert(W.extend(s, 0, N + 2), 'via at cell 2');
  assert.strictEqual(W.cost(s), 1 + 1 + W.VIA);
  assert(W.extend(s, 0, N + 6) && W.extend(s, 0, N + 7) && W.extend(s, 0, N + 11), 'run along layer 1');
  // foreign pin is closed on both layers
  W.begin(s, 12, 0); [8, 4].forEach(n => W.extend(s, 1, n));
  assert(!W.extend(s, 1, 0) && !W.extend(s, 1, N + 0), 'foreign pin closed on both layers');
  W.begin(s, 12, 0); assert(W.extend(s, 1, 13) && W.extend(s, 1, 14) && W.extend(s, 1, 15));
  assert(W.isConnected(s, 1));
  // reaching the partner pin from the bottom layer connects too
  const s4 = W.newState(P); W.begin(s4, 12, 0); W.extend(s4, 1, N + 12); W.extend(s4, 1, N + 13); W.extend(s4, 1, N + 14); W.extend(s4, 1, N + 15);
  assert(W.isConnected(s4, 1), 'arriving at the partner pin on layer 1 connects');
  // cutting on the same layer
  const s2 = W.newState(P); W.begin(s2, 0, 0); W.extend(s2, 0, 1); W.extend(s2, 0, 2);
  W.begin(s2, 12, 0); W.extend(s2, 1, 8); W.extend(s2, 1, 9);
  W.extend(s2, 1, 10); W.extend(s2, 1, 6); assert(W.extend(s2, 1, 2), 'entering a layer-0 cell used by wire 0 is allowed and cuts it');
  assert.deepStrictEqual(s2.paths[0], [0, 1], 'wire 0 was cut back before cell 2');
  // begin() finds a wire on either layer when no layer is given
  const s5 = W.newState(P); W.begin(s5, 0, 0); W.extend(s5, 0, 1); W.extend(s5, 0, N + 1); W.extend(s5, 0, N + 2);
  assert.strictEqual(W.begin(s5, 2), 0, 'resume by cell from a layer-1 node'); assert.strictEqual(s5.paths[0].length, 4);
}
// ---- 3b. automatic tunnelling (drag): the UI's single gesture
{
  // wire 0 runs along row 1 (cells 4..7). Wire 1 starts at cell 1 and is dragged straight down column 1 to cell 13.
  const P = W.finish({ size: 4, layers: 2, blocked: [], seed: 6, pairs: [{ id: 0, a: 4, b: 7 }, { id: 1, a: 1, b: 13 }] });
  const N = 16, fresh = () => { const s = W.newState(P); W.begin(s, 4, 0); [5, 6, 7].forEach(c => assert(W.drag(s, 0, c))); assert(W.isConnected(s, 0)); W.begin(s, 1, 0); return s; };
  let s = fresh();
  assert(W.drag(s, 1, 5), 'dragging onto wire 0 tunnels under it instead of cutting it');
  assert.deepStrictEqual(s.paths[1], [1, N + 1, N + 5], 'dives at its own pin post and runs under cell 5');
  assert.deepStrictEqual(s.paths[0], [4, 5, 6, 7], 'wire 0 is untouched');
  assert(W.drag(s, 1, 9));
  assert.deepStrictEqual(s.paths[1], [1, N + 1, N + 5, N + 9], 'still under: cell 5 above it is occupied, so it cannot surface yet');
  assert(W.drag(s, 1, 13));
  assert.deepStrictEqual(s.paths[1], [1, N + 1, N + 5, N + 9, 9, 13], 'surfaces at cell 9 as soon as the top is free, then reaches its pin');
  assert(W.isConnected(s, 1) && W.isSolved(s));
  assert.strictEqual(W.cost(s), 3 + 7, 'wire 0: 3 steps; wire 1: two vias (2 each) + 3 steps');
  assert(W.drag(s, 1, 9) && W.drag(s, 1, 5), 'dragging back retracts, tunnel and all');
  assert.deepStrictEqual(s.paths[1], [1, N + 1, N + 5]);
  assert(W.drag(s, 1, 1) && s.paths[1].length === 1, 'back to the pin removes the whole tunnel');
  // when a tunnel is impossible the old behaviour remains: cut the wire in the way
  s = fresh(); s.blockedNodes.add(N + 5);
  assert(W.drag(s, 1, 5)); assert.deepStrictEqual(s.paths[1], [1, 5]); assert.deepStrictEqual(s.paths[0], [4], 'no room underneath: wire 0 is cut');
  // a manual dive (stay) keeps the wire on the bottom layer even where the top is free
  s = fresh(); assert(W.drag(s, 1, 5) && W.drag(s, 1, 9));
  s = W.newState(P); W.begin(s, 1, 0); W.extend(s, 1, N + 1); assert(W.drag(s, 1, 5, { stay: true }) && W.drag(s, 1, 9, { stay: true }));
  assert.deepStrictEqual(s.paths[1], [1, N + 1, N + 5, N + 9]);
  assert(W.drag(s, 1, 13, { stay: true }) && W.isConnected(s, 1), 'stays below and still connects at the partner pin post');
  // a layer change must never be allowed to cut someone else's wire: openNode is how the UI checks first
  s = fresh(); assert(W.drag(s, 1, 5));                                          // wire 1 is now under wire 0 at cell 5
  assert(!W.openNode(s, 5, 1), 'cell 5 on the top layer is wire 0, so wire 1 may not surface there');
  assert(W.openNode(s, N + 9, 1) && W.openNode(s, 9, 1), 'free cells are open');
  assert(!W.openNode(s, 6, 1) && !W.openNode(s, 4, 1), 'every cell wire 0 occupies is closed to wire 1');
  // pins of other nets cannot be tunnelled through
  s = fresh(); W.begin(s, 1, 0); assert(!W.drag(s, 1, 3), 'cell 3 is two steps away: not adjacent');
  const Q = W.finish({ size: 3, layers: 2, blocked: [], seed: 7, pairs: [{ id: 0, a: 0, b: 2 }, { id: 1, a: 4, b: 8 }] });
  const sq = W.newState(Q); W.begin(sq, 0, 0); W.drag(sq, 0, 1); assert(!W.drag(sq, 0, 4), 'the pin of another net is a wall on both layers');
}
// a change request blocks one node on one layer only
{
  const P = W.finish({ size: 4, layers: 2, blocked: [], seed: 3, pairs: [{ id: 0, a: 0, b: 3 }] });
  const s = W.newState(P); s.blockedNodes.add(1);                       // cell 1, layer 0
  W.begin(s, 0, 0); assert(!W.extend(s, 0, 1), 'blocked node refused');
  W.begin(s, 0, 0); assert(W.extend(s, 0, 4) && W.extend(s, 0, 16 + 4), 'via elsewhere still fine');
  assert(W.extend(s, 0, 16 + 5) && W.extend(s, 0, 16 + 1), 'same cell on layer 1 is still open');
}
// a one-layer board refuses vias
{
  const P = W.finish({ size: 3, layers: 1, blocked: [], seed: 2, pairs: [{ id: 0, a: 0, b: 2 }] });
  const s = W.newState(P); W.begin(s, 0, 0); W.extend(s, 0, 1);
  assert(!W.extend(s, 0, 9 + 1), 'no layer 1 on a one-layer board');
}
console.log('rules ok');

// ---- 3c. the shipped pack: valid, solvable, and following the difficulty curve it was generated for
{
  const pack = require('../www/route-pack.js'); assert(pack.length >= 100, 'pack has 100 levels');
  let early = [], late = [];
  for (let L = 1; L <= 100; L++) {
    const P = W.levelFor(L); assert(P.par > 0 && P.machine, `L${L} loaded`);
    if (L > 7) { const e = pack[L - 1]; assert(e, `L${L} in pack`); assert(e.autoOk, `L${L} must be beatable by dragging alone`); { const ds = W.replayPlan(P, P.dragPlan); assert(W.isSolved(ds), `L${L} stored drag-only plan really solves it`); assert(W.cost(ds) <= P.par * 1.3, `L${L} drag-only plan reaches 2 stars`); } assert(e.autoRatio <= 1.3, `L${L} drag-only play reaches 2 stars`); const st = replay(P, P.machine); assert.strictEqual(W.cost(st), P.par, `L${L} stored par is the cost of the stored routing`); assert.strictEqual(P.layers, L >= 6 ? 2 : 1); if (P.layers === 2) assert(W.needsLayers(P), `L${L} must need tunnels`); }
    if (P.meta) { if (L <= 12) early.push(P.meta.naiveThree); if (L >= 70) late.push(P.meta.naiveThree); }
  }
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  assert(avg(early) >= 0.85, 'early levels are gentle for a naive player'); assert(avg(late) <= 0.3, 'late levels need real planning');
  console.log(`pack ok: naive-player 3-star rate falls from ${(avg(early) * 100).toFixed(0)}% (levels 1-12) to ${(avg(late) * 100).toFixed(0)}% (levels 70-100)`);
}

// the drag-only certificate is real: rerun the planner on a sample of shipped boards through the actual drag rules
{
  const autoPlan = require('../tools/autoplan.js');
  for (const L of [8, 20, 35, 50, 65, 80, 95]) { const P = W.levelFor(L), r = autoPlan(P, 80, W.rng(L)); assert(r, `L${L}: planner beats the level by dragging alone`); assert(r.cost <= P.par * 1.3, `L${L} 2 stars by dragging alone`); }
  console.log('drag-only certificate re-verified on 7 sample levels');
}

// ---- 4. daily is deterministic and uses two layers
for (let k = 0; k < 40; k++) {   // every day's mirrored/rotated pack level is valid and solvable
  const day = new Date(2026, 0, 1 + k * 3), dd = W.dailyLevel(day); assert.strictEqual(dd.layers, 2); const s = replay(dd, dd.machine); assert.strictEqual(W.cost(s), dd.par, 'daily par matches its routing');
  assert(W.isSolved(W.replayPlan(dd, dd.dragPlan)), 'the mirrored daily keeps its drag-only plan valid');
  dd.pairs.forEach(p => { assert(p.a !== p.b && p.a < dd.size * dd.size && p.b < dd.size * dd.size); });
}
const d = W.dailyLevel(new Date(2026, 11, 13)); assert.strictEqual(d.layers, 2);
assert.deepStrictEqual(W.dailyLevel(new Date(2026, 11, 13)).pairs, d.pairs);
replay(d, d.machine);
console.log('daily ok, par', d.par);
