// Place: put chip blocks on a grid so the connecting wires are as short as possible.
// Cost = total half-perimeter wirelength (HPWL), the standard estimate real placers minimise.
// Par comes from a machine placer (simulated annealing + greedy polish). Pure logic, no DOM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.PL = factory(root.WW);
})(typeof self !== 'undefined' ? self : this, function (WW) {
  'use strict';

  const NAMES = ['CPU', 'RAM', 'GPU', 'DSP', 'ADC', 'DAC', 'PLL', 'USB', 'I2C', 'PCIe', 'WiFi', 'LED', 'ROM', 'NPU', 'SPI', 'DMA'];

  function params(level) {
    const n = Math.min(7, 4 + Math.floor((level - 1) / 8));
    const blocks = Math.min(Math.floor(n * n * 0.42), 3 + Math.floor((level - 1) / 2) % 8 + Math.floor((level - 1) / 8) * 2);
    return { n, blocks: Math.max(3, blocks), pads: Math.min(6, 2 + Math.floor(level / 6)), weighted: level >= 10 };
  }

  // ---- geometry ----
  const rc = (n, c) => [Math.floor(c / n), c % n];
  // Where is an item? Items 0..k-1 are movable blocks, k.. are fixed pads.
  function itemCell(P, pos, item) { return item < P.k ? pos[item] : P.padCells[item - P.k]; }
  function netCost(P, pos, net) {
    let r0 = 1e9, r1 = -1, c0 = 1e9, c1 = -1;
    for (const it of net.items) {
      const [r, c] = rc(P.n, itemCell(P, pos, it));
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c;
    }
    return ((r1 - r0) + (c1 - c0)) * net.w;
  }
  function totalCost(P, pos) { let s = 0; for (const net of P.nets) s += netCost(P, pos, net); return s; }

  // ---- machine placer ----
  function randomPlacement(P, rand) {
    const free = P.freeCells.slice();
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    return free.slice(0, P.k);
  }
  function anneal(P, rand, iters) {
    const pos = randomPlacement(P, rand), occ = new Map(pos.map((c, b) => [c, b]));
    let cost = totalCost(P, pos), best = cost, bestPos = pos.slice();
    const T0 = Math.max(2, P.nets.length * 0.25);
    for (let i = 0; i < iters; i++) {
      const T = T0 * (1 - i / iters) + 0.02;
      const a = Math.floor(rand() * P.k), target = P.freeCells[Math.floor(rand() * P.freeCells.length)], from = pos[a];
      if (target === from) continue;
      const b = occ.has(target) ? occ.get(target) : -1, touched = new Set(P.netsOf[a]); if (b >= 0) P.netsOf[b].forEach(x => touched.add(x));
      let before = 0; touched.forEach(ni => (before += netCost(P, pos, P.nets[ni])));
      pos[a] = target; if (b >= 0) pos[b] = from;
      let after = 0; touched.forEach(ni => (after += netCost(P, pos, P.nets[ni])));
      const d = after - before;
      if (d <= 0 || rand() < Math.exp(-d / T)) {
        cost += d; occ.set(target, a); if (b >= 0) occ.set(from, b); else occ.delete(from);
        if (cost < best) { best = cost; bestPos = pos.slice(); }
      } else { pos[a] = from; if (b >= 0) pos[b] = target; }
    }
    return { cost: best, pos: bestPos };
  }
  // greedy polish: apply any single move or swap that helps until none does
  function polish(P, pos) {
    pos = pos.slice(); let improved = true;
    while (improved) {
      improved = false; const cur = totalCost(P, pos), occ = new Map(pos.map((c, b) => [c, b]));
      for (let a = 0; a < P.k && !improved; a++) for (const t of P.freeCells) {
        if (t === pos[a]) continue;
        const b = occ.has(t) ? occ.get(t) : -1, from = pos[a];
        pos[a] = t; if (b >= 0) pos[b] = from;
        if (totalCost(P, pos) < cur) { improved = true; break; }
        pos[a] = from; if (b >= 0) pos[b] = t;
      }
    }
    return { cost: totalCost(P, pos), pos };
  }
  function machine(P) {
    const rand = WW.rng((P.seed | 0) ^ 0x2545f491);
    let best = null;
    for (let r = 0; r < 14; r++) {
      const res = polish(P, anneal(P, rand, 2200 + P.k * 150).pos);
      if (!best || res.cost < best.cost) best = res;
    }
    return best;
  }

  // ---- generation ----
  function generate(seed, n, k, nPads, weighted) {
    const rand = WW.rng(seed), N = n * n;
    const border = []; for (let c = 0; c < N; c++) { const [r, cc] = rc(n, c); if (r === 0 || cc === 0 || r === n - 1 || cc === n - 1) border.push(c); }
    for (let i = border.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [border[i], border[j]] = [border[j], border[i]]; }
    const padCells = border.slice(0, nPads), isPad = new Set(padCells);
    const freeCells = []; for (let c = 0; c < N; c++) if (!isPad.has(c)) freeCells.push(c);
    // a hidden good arrangement: nets join items that sit near each other in it, so a short layout really exists
    const hid = freeCells.slice(); for (let i = hid.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [hid[i], hid[j]] = [hid[j], hid[i]]; }
    const hidden = hid.slice(0, k);
    const where = it => (it < k ? hidden[it] : padCells[it - k]);
    const dist = (a, b) => { const [r1, c1] = rc(n, where(a)), [r2, c2] = rc(n, where(b)); return Math.abs(r1 - r2) + Math.abs(c1 - c2); };
    const total = k + nPads, nets = [], seen = new Set();
    const add = (items, w) => { const key = items.slice().sort((a, b) => a - b).join(','); if (seen.has(key)) return; seen.add(key); nets.push({ items: items.slice(), w }); };
    const wt = () => (weighted && rand() < 0.22 ? 2 : 1);
    for (let a = 0; a < k; a++) {                       // every block gets a near neighbour
      const order = Array.from({ length: total }, (_, i) => i).filter(i => i !== a).sort((x, y) => dist(a, x) - dist(a, y));
      add([a, order[0]], wt());
      if (rand() < 0.55) add([a, order[0], order[1]], wt());
    }
    for (let p = 0; p < nPads; p++) { let best = 0, bd = 1e9; for (let a = 0; a < k; a++) { const d = dist(a, k + p); if (d < bd) { bd = d; best = a; } } add([best, k + p], 1); }
    const extra = Math.max(1, Math.floor(k / 3));     // a few long-range nets keep it from being trivial
    for (let e = 0; e < extra; e++) { const a = Math.floor(rand() * k); let b = Math.floor(rand() * total); if (a !== b) add([a, b], wt()); }
    const ns = WW.rng(seed ^ 0x77); const roster = NAMES.slice();
    for (let i = roster.length - 1; i > 0; i--) { const j = Math.floor(ns() * (i + 1)); [roster[i], roster[j]] = [roster[j], roster[i]]; }
    const P = { n, k, padCells, freeCells, nets, hidden, seed, names: Array.from({ length: k }, (_, i) => roster[i] || 'IP' + i) };
    P.netsOf = Array.from({ length: k }, () => []); nets.forEach((net, ni) => net.items.forEach(it => { if (it < k) P.netsOf[it].push(ni); }));
    const m = machine(P), hiddenCost = totalCost(P, hidden);
    P.machine = hiddenCost < m.cost ? { cost: hiddenCost, pos: hidden.slice() } : m;
    P.par = P.machine.cost;
    // starting arrangement: random but clearly worse than par
    let start = null; const sr = WW.rng(seed ^ 0x99);
    for (let t = 0; t < 60; t++) { const s = randomPlacement(P, sr); if (totalCost(P, s) > P.par * 1.3 + 1) { start = s; break; } start = s; }
    P.start = start;
    return P;
  }

  const cache = new Map();
  function levelFor(level) {
    if (cache.has(level)) return cache.get(level);
    const p = params(level), P = generate(level * 6007 + 11, p.n, p.blocks, p.pads, p.weighted);
    cache.set(level, P); if (cache.size > 30) cache.delete(cache.keys().next().value);
    return P;
  }
  const dailyLevel = date => generate(WW.dailySeed(date) * 13 + 7, 6, 9, 4, true);

  // ---- play ----
  function newState(P) { return { puzzle: P, pos: P.start.slice(), usedHint: false, moves: 0 }; }
  // Drop block `b` on `cell`: moves there, or swaps with the block already there. Pads are fixed.
  function move(state, b, cell) {
    const P = state.puzzle;
    if (cell < 0 || cell >= P.n * P.n || P.padCells.includes(cell) || state.pos[b] === cell) return false;
    const other = state.pos.indexOf(cell);
    if (other >= 0) state.pos[other] = state.pos[b];
    state.pos[b] = cell; state.moves++;
    return true;
  }
  const cost = s => totalCost(s.puzzle, s.pos);
  const solved = s => cost(s) <= s.puzzle.par;
  function stars(s) {
    const c = cost(s), par = s.puzzle.par;
    let r = c <= par ? 3 : c <= par + Math.max(1, Math.round(par * 0.25)) ? 2 : 1;
    if (s.usedHint) r = Math.min(r, 2);
    return r;
  }
  // the single move or swap that shortens the wiring most
  function hint(s) {
    const P = s.puzzle; let best = null; const cur = cost(s);
    for (let b = 0; b < P.k; b++) for (const t of P.freeCells) {
      if (t === s.pos[b]) continue;
      const other = s.pos.indexOf(t), from = s.pos[b];
      s.pos[b] = t; if (other >= 0) s.pos[other] = from;
      const c = totalCost(P, s.pos);
      s.pos[b] = from; if (other >= 0) s.pos[other] = t;
      if (c < cur && (!best || c < best.cost)) best = { block: b, cell: t, cost: c, gain: cur - c };
    }
    return best;
  }

  return { NAMES, params, generate, levelFor, dailyLevel, machine, anneal, polish, totalCost, netCost, itemCell,
           newState, move, cost, solved, stars, hint };
});
