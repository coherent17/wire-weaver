// Wire Weaver core logic. Pure functions, no DOM, so it can be tested in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WW = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  // Difficulty curve: bigger board and more wires as the level number rises.
  function params(level) {
    const size = Math.min(9, 4 + Math.floor((level - 1) / 10));
    const step = (level - 1) % 10;
    const pairs = Math.min(size + 1, 2 + Math.floor(size / 2) + Math.floor(step / 3));
    const blocked = level > 20 ? Math.floor(size * size * 0.06) : 0;
    return { size, pairs, blocked };
  }

  // Build a puzzle that is solvable by construction: carve non-overlapping
  // random walks, then keep only each walk's two end points as pins.
  function generate(seed, size, pairs, blocked) {
    const rand = rng(seed);
    const n = size * size;
    for (let attempt = 0; attempt < 400; attempt++) {
      const want = pairs - (attempt > 200 ? 1 : 0);
      const used = new Array(n).fill(-1); // -1 free, -2 blocked, >=0 wire id
      let blockedCells = [];
      while (blockedCells.length < blocked) {
        const c = Math.floor(rand() * n);
        if (used[c] === -1) { used[c] = -2; blockedCells.push(c); }
      }
      const solution = [];
      let ok = true;
      for (let w = 0; w < want && ok; w++) {
        let made = null;
        for (let t = 0; t < 60 && !made; t++) {
          const free = [];
          for (let i = 0; i < n; i++) if (used[i] === -1) free.push(i);
          if (!free.length) break;
          const start = free[Math.floor(rand() * free.length)];
          const target = 3 + Math.floor(rand() * Math.max(2, size * 1.5));
          const path = [start];
          const seen = new Set(path);
          while (path.length < target) {
            const cur = path[path.length - 1];
            const r = Math.floor(cur / size), c = cur % size;
            const opts = [];
            for (const [dr, dc] of DIRS) {
              const nr = r + dr, nc = c + dc;
              if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
              const ni = nr * size + nc;
              if (used[ni] === -1 && !seen.has(ni)) opts.push(ni);
            }
            if (!opts.length) break;
            const nx = opts[Math.floor(rand() * opts.length)];
            path.push(nx); seen.add(nx);
          }
          if (path.length >= 3) made = path;
        }
        if (!made) { ok = false; break; }
        made.forEach(i => (used[i] = w));
        solution.push(made);
      }
      if (!ok) continue;
      // Reject boards that are too empty: they play like trivial puzzles.
      const covered = solution.reduce((s, p) => s + p.length, 0);
      if (covered < n * 0.55 && attempt < 300) continue;
      return {
        size,
        blocked: blockedCells,
        pairs: solution.map((p, i) => ({ id: i, a: p[0], b: p[p.length - 1] })),
        solution,
        par: solution.reduce((s, p) => s + p.length - 1, 0),
      };
    }
    throw new Error('could not generate level');
  }

  function levelFor(level) {
    const p = params(level);
    return generate(level * 7919 + 13, p.size, p.pairs, p.blocked);
  }

  function dailySeed(date) {
    const d = date || new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
  function dailyLevel(date) {
    const seed = dailySeed(date);
    return generate(seed, 8, 7, 5);
  }

  // ---- play state ----
  function newState(puzzle) {
    const pinAt = new Map();
    puzzle.pairs.forEach(p => { pinAt.set(p.a, p.id); pinAt.set(p.b, p.id); });
    return {
      puzzle,
      size: puzzle.size,
      blocked: new Set(puzzle.blocked),
      pinAt,
      paths: puzzle.pairs.map(() => []), // path[id] = list of cell indices
    };
  }

  function adjacent(size, a, b) {
    const ar = Math.floor(a / size), ac = a % size;
    const br = Math.floor(b / size), bc = b % size;
    return Math.abs(ar - br) + Math.abs(ac - bc) === 1;
  }

  function isConnected(state, id) {
    const p = state.paths[id];
    const pr = state.puzzle.pairs[id];
    if (p.length < 2) return false;
    const first = p[0], last = p[p.length - 1];
    return (first === pr.a && last === pr.b) || (first === pr.b && last === pr.a);
  }

  // Begin a drag on a pin or on the tip of an existing wire. Returns the wire id or -1.
  function begin(state, cell) {
    if (state.pinAt.has(cell)) {
      const id = state.pinAt.get(cell);
      state.paths[id] = [cell]; // restart this wire from the tapped pin
      return id;
    }
    for (let id = 0; id < state.paths.length; id++) {
      const p = state.paths[id];
      const i = p.indexOf(cell);
      if (i >= 0) {
        if (isConnected(state, id) && i !== p.length - 1) return -1;
        state.paths[id] = p.slice(0, i + 1); // resume from this cell
        return id;
      }
    }
    return -1;
  }

  // Move the dragged wire onto a neighbouring cell. Returns true if state changed.
  function extend(state, id, cell) {
    const p = state.paths[id];
    if (!p.length) return false;
    const tip = p[p.length - 1];
    if (cell === tip) return false;
    // Dragging back over our own wire retracts it.
    const own = p.indexOf(cell);
    if (own >= 0) { state.paths[id] = p.slice(0, own + 1); return true; }
    if (isConnected(state, id)) return false; // finished, must retract to change
    if (!adjacent(state.size, tip, cell)) return false;
    if (state.blocked.has(cell)) return false;
    if (state.pinAt.has(cell) && state.pinAt.get(cell) !== id) return false;
    // Crossing another wire cuts it back to the cell before the crossing.
    for (let o = 0; o < state.paths.length; o++) {
      if (o === id) continue;
      const q = state.paths[o];
      const j = q.indexOf(cell);
      if (j >= 0) state.paths[o] = q.slice(0, j);
    }
    p.push(cell);
    return true;
  }

  function wireLength(state) {
    return state.paths.reduce((s, p) => s + Math.max(0, p.length - 1), 0);
  }
  function isSolved(state) {
    return state.paths.every((_, id) => isConnected(state, id));
  }
  // 3 stars for matching or beating the generator's own wiring, fewer if longer.
  function stars(state) {
    const len = wireLength(state), par = state.puzzle.par;
    if (len <= par) return 3;
    if (len <= par * 1.3) return 2;
    return 1;
  }

  return { rng, params, generate, levelFor, dailyLevel, dailySeed, newState, begin, extend,
           isConnected, isSolved, wireLength, stars, adjacent };
});
