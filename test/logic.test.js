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
  P.pairs.forEach(pr => { assert(!seen.has(N + pr.a) && !seen.has(N + pr.b), 'pin shaft used'); });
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
  assert(!W.extend(s, 0, N + 0), 'no via on a pin cell');
  assert(W.extend(s, 0, 1) && W.extend(s, 0, 2));
  assert(!W.extend(s, 0, N + 3), 'cannot jump to layer 1 elsewhere');
  assert(W.extend(s, 0, N + 2), 'via at cell 2');
  assert.strictEqual(W.cost(s), 1 + 1 + W.VIA);
  assert(!W.extend(s, 0, 3), 'cannot step from layer 1 to layer 0 pin');
  assert(W.extend(s, 0, N + 6) && W.extend(s, 0, N + 7) && W.extend(s, 0, N + 11), 'run along layer 1');
  // wire 1 runs across layer 0 straight through where wire 0 sits on layer 1: no interaction
  W.begin(s, 12, 0); [8, 4, 0].forEach(n => W.extend(s, 1, n));   // 0 is a foreign pin
  assert.deepStrictEqual(s.paths[1], [12, 8, 4], 'foreign pin is closed');
  W.begin(s, 12, 0); assert(W.extend(s, 1, 13) && W.extend(s, 1, 14) && W.extend(s, 1, 15));
  assert(W.isConnected(s, 1));
  // layer-0 crossing cuts: wire 0 has a layer-0 stretch 0,1,2; wire 1 drags a new route over cell 1 on layer 0
  W.begin(s, 12, 0); [8, 4].forEach(n => W.extend(s, 1, n));
  assert(W.extend(s, 1, 5) === false, 'blocked cell');
  // pins' layer-1 shaft is closed
  W.begin(s, 12, 0); assert(!W.extend(s, 1, N + 12), 'pin shaft closed');
  // retract by dragging back
  assert(W.extend(s, 1, 8) && s.paths[1].length === 2, 'retract');
  // cutting on the same layer
  const s2 = W.newState(P); W.begin(s2, 0, 0); W.extend(s2, 0, 1); W.extend(s2, 0, 2);
  W.begin(s2, 12, 0); W.extend(s2, 1, 8); W.extend(s2, 1, 9);
  W.extend(s2, 1, 10); W.extend(s2, 1, 6); assert(W.extend(s2, 1, 2), 'entering a layer-0 cell used by wire 0 is allowed and cuts it');
  assert.deepStrictEqual(s2.paths[0], [0, 1], 'wire 0 was cut back before cell 2');
  // via claims the other layer too: a layer-1 crossing of that cell cuts the via wire
  const s3 = W.newState(P); W.begin(s3, 0, 0); W.extend(s3, 0, 1); W.extend(s3, 0, N + 1);
  W.begin(s3, 12, 0); W.extend(s3, 1, 8); W.extend(s3, 1, 4);
  assert.strictEqual(W.viaCount(s3), 1);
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

// ---- 4. daily is deterministic and uses two layers
const d = W.dailyLevel(new Date(2026, 11, 13)); assert.strictEqual(d.layers, 2);
assert.deepStrictEqual(W.dailyLevel(new Date(2026, 11, 13)).pairs, d.pairs);
replay(d, d.machine);
console.log('daily ok, par', d.par);
