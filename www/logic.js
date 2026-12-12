// Wire Weaver "Route": core logic. Pure functions, no DOM, so it can be tested in Node.
//
// The board has 1 or 2 layers. A routing node is (cell, layer) stored as layer * N + cell, so
// layer-0 nodes equal their cell index. Pins sit on layer 0 and block their cell on every layer.
// A via joins (cell, 0) and (cell, 1): both nodes belong to the wire, so it occupies the cell
// on both layers. Cost = 1 per step, VIA per via. Par is set by a machine router.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WW = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VIA = 2;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function adjacent(size, a, b) {
    const ar = Math.floor(a / size), ac = a % size, br = Math.floor(b / size), bc = b % size;
    return Math.abs(ar - br) + Math.abs(ac - bc) === 1;
  }

  function pathCost(path, N) {
    let c = 0;
    for (let i = 1; i < path.length; i++) c += (Math.floor(path[i] / N) === Math.floor(path[i - 1] / N)) ? 1 : VIA;
    return c;
  }
  const viasIn = (path, N) => { let v = 0; for (let i = 1; i < path.length; i++) if (Math.floor(path[i] / N) !== Math.floor(path[i - 1] / N)) v++; return v; };

  // ---------------------------------------------------------------- machine router
  // Shortest path on the layered grid for one net, avoiding blocked cells, foreign pins and other wires.
  function shortest(P, src, dst, occ, id) {
    const N = P.size * P.size, L = P.layers, V = N * L;
    const dist = new Int32Array(V).fill(1e9), prev = new Int32Array(V).fill(-1);
    const heap = [[0, src]]; dist[src] = 0; let end = -1;
    const push = it => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const free = (node) => {
      const c = node % N, l = (node / N) | 0;
      if (P.blockedSet.has(c)) return false;
      const owner = P.pinAt.get(c);
      if (owner !== undefined && owner !== id) return false;          // another net's pin is a post through both layers
      return occ[node] === -1 || occ[node] === id;
    };
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      if (u === dst || (L === 2 && u === dst + N)) { end = u; break; }   // reaching either end of the partner pin's post connects
      const c = u % N, l = (u / N) | 0, r = Math.floor(c / P.size), cc = c % P.size;
      for (const [dr, dc] of DIRS) {
        const nr = r + dr, nc = cc + dc; if (nr < 0 || nc < 0 || nr >= P.size || nc >= P.size) continue;
        const v = l * N + nr * P.size + nc;
        if (!free(v) || d + 1 >= dist[v]) continue;
        dist[v] = d + 1; prev[v] = u; push([d + 1, v]);
      }
      if (L === 2 && (!P.pinAt.has(c) || P.pinAt.get(c) === id)) {
        const v = (1 - l) * N + c;
        if (free(v) && d + VIA < dist[v]) { dist[v] = d + VIA; prev[v] = u; push([d + VIA, v]); }
      }
    }
    if (end < 0) return null;
    const path = []; for (let n = end; n !== -1; n = prev[n]) path.push(n);
    return path.reverse();
  }

  function routeOrder(P, order) {
    const N = P.size * P.size, occ = new Int16Array(N * P.layers).fill(-1), paths = new Array(P.pairs.length);
    for (const id of order) {
      const pr = P.pairs[id], p = shortest(P, pr.a, pr.b, occ, id);
      if (!p) return null;
      paths[id] = p; p.forEach(n => (occ[n] = id));
    }
    // rip-up and reroute: take each wire out and see if it fits shorter with the others fixed
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const id of order) {
        paths[id].forEach(n => (occ[n] = -1));
        const pr = P.pairs[id], p = shortest(P, pr.a, pr.b, occ, id);
        if (p && pathCost(p, N) < pathCost(paths[id], N)) { paths[id] = p; changed = true; }
        paths[id].forEach(n => (occ[n] = id));
      }
      if (!changed) break;
    }
    return paths;
  }

  // Try many net orders; keep the cheapest complete routing. Returns { cost, paths } or null.
  function route(P, tries) {
    const N = P.size * P.size, n = P.pairs.length, rand = rng((P.seed | 0) ^ 0x5bd1e995);
    const man = id => { const a = P.pairs[id].a % P.size, b = P.pairs[id].b % P.size; return Math.abs(Math.floor(P.pairs[id].a / P.size) - Math.floor(P.pairs[id].b / P.size)) + Math.abs(a - b); };
    const base = Array.from({ length: n }, (_, i) => i);
    const orders = [base.slice().sort((x, y) => man(x) - man(y)), base.slice().sort((x, y) => man(y) - man(x))];
    for (let t = 0; t < (tries || 120); t++) { const o = base.slice(); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } orders.push(o); }
    let best = null;
    for (const o of orders) {
      const paths = routeOrder(P, o); if (!paths) continue;
      const cost = paths.reduce((s, p) => s + pathCost(p, N), 0);
      if (!best || cost < best.cost) best = { cost, paths };
    }
    return best;
  }

  function prep(P) {
    P.N = P.size * P.size;
    P.blockedSet = new Set(P.blocked);
    P.pinAt = new Map(); P.pairs.forEach(p => { P.pinAt.set(p.a, p.id); P.pinAt.set(p.b, p.id); });
    return P;
  }
  function finish(P) {
    prep(P);
    const m = route(P);
    P.router = m ? m.cost : null;
    if (!P.solution && m) P.solution = m.paths;
    P.planted = P.solution ? P.solution.reduce((s, p) => s + pathCost(p, P.N), 0) : null;
    P.par = Math.min(P.router === null ? 1e9 : P.router, P.planted === null ? 1e9 : P.planted);
    // the machine's own routing is what the replay shows; fall back to the planted one if that is cheaper
    P.machine = (m && (P.planted === null || m.cost <= P.planted)) ? m.paths : P.solution;
    P.vias = (P.machine || []).reduce((s, p) => s + viasIn(p, P.N), 0);
    return P;
  }
  // True when the machine cannot connect everything on a single layer, so vias are genuinely required.
  function needsLayers(P) {
    const flat = prep(Object.assign({}, P, { layers: 1, solution: null }));
    return route(flat, 40) === null;
  }

  // ---------------------------------------------------------------- level generation
  function params(level) {
    const size = Math.min(9, 4 + Math.floor((level - 1) / 10));
    const step = (level - 1) % 10;
    const layers = level >= 6 ? 2 : 1;
    let pairs = 2 + Math.floor(size / 2) + Math.floor(step / 3) + (layers === 2 ? 1 : 0);
    pairs = Math.min(size + 1, pairs);
    const blocked = level > 20 ? Math.floor(size * size * 0.06) : 0;
    return { size, pairs, blocked, layers };
  }

  // Hand-made lessons: pins interleave around the edge, so one layer can never connect them.
  const cell = (s, r, c) => r * s + c;
  const HAND = {
    6: { size: 4, layers: 2, blocked: [], pairs: [[cell(4, 1, 0), cell(4, 1, 3)], [cell(4, 0, 2), cell(4, 3, 2)]] },
    7: { size: 5, layers: 2, blocked: [], pairs: [[cell(5, 2, 0), cell(5, 2, 4)], [cell(5, 0, 2), cell(5, 4, 2)], [cell(5, 0, 0), cell(5, 4, 4)]] },
  };

  // Solvable by construction: carve non-overlapping random walks through the layered grid and
  // keep only each walk's two ends as pins.
  function generate(seed, size, pairs, blocked, layers) {
    const rand = rng(seed), N = size * size, L = layers;
    const pVia = L === 2 ? 0.2 : 0;
    for (let attempt = 0; attempt < 600; attempt++) {
      const want = pairs - (attempt > 300 ? 1 : 0);
      const used = new Int16Array(N * L).fill(-1);
      const blk = [];
      while (blk.length < blocked) { const c = Math.floor(rand() * N); if (used[c] === -1) { for (let l = 0; l < L; l++) used[l * N + c] = -2; blk.push(c); } }
      const solution = []; let ok = true;
      for (let w = 0; w < want && ok; w++) {
        let made = null;
        for (let t = 0; t < 80 && !made; t++) {
          const freeCells = []; for (let c = 0; c < N; c++) if (used[c] === -1 && (L === 1 || used[N + c] === -1)) freeCells.push(c);
          if (!freeCells.length) break;
          const start = freeCells[Math.floor(rand() * freeCells.length)];
          const target = 3 + Math.floor(rand() * Math.max(2, size * 1.6));
          const path = [start], seen = new Set(path);
          while (path.length < target) {
            const cur = path[path.length - 1], l = Math.floor(cur / N), c = cur % N, r = Math.floor(c / size), cc = c % size;
            const opts = [];
            for (const [dr, dc] of DIRS) { const nr = r + dr, nc = cc + dc; if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue; const v = l * N + nr * size + nc; if (used[v] === -1 && !seen.has(v)) opts.push(v); }
            if (L === 2 && path.length > 1 && rand() < pVia) { const v = (1 - l) * N + c; if (used[v] === -1 && !seen.has(v)) { opts.length = 0; opts.push(v); } }
            if (!opts.length) break;
            const nx = opts[Math.floor(rand() * opts.length)]; path.push(nx); seen.add(nx);
          }
          // the walk must finish on the surface layer, not straight out of a via
          while (path.length >= 2 && (Math.floor(path[path.length - 1] / N) !== 0 || path[path.length - 1] % N === path[path.length - 2] % N)) path.pop();
          const a = path[0], b = path[path.length - 1];
          if (path.length < 3 || a === b) continue;
          if (L === 2 && (seen.has(N + a) || seen.has(N + b) || used[N + b] !== -1)) continue;
          made = path;
        }
        if (!made) { ok = false; break; }
        made.forEach(n => (used[n] = w));
        if (L === 2) { used[N + made[0]] = w; used[N + made[made.length - 1]] = w; } // pin shafts are closed on layer 1
        solution.push(made);
      }
      if (!ok) continue;
      const cellsUsed = new Set(); solution.forEach(p => p.forEach(n => cellsUsed.add(n % N)));
      if (cellsUsed.size < N * 0.5 && attempt < 450) continue;
      if (L === 2 && solution.reduce((s, p) => s + viasIn(p, N), 0) === 0 && attempt < 450) continue;
      return { size, layers: L, blocked: blk, seed,
               pairs: solution.map((p, i) => ({ id: i, a: p[0], b: p[p.length - 1] })), solution };
    }
    throw new Error('could not generate level');
  }

  // Keep drawing boards until one really needs the second layer (falls back to the last one).
  function generateLayered(seed, size, pairs, blocked) {
    let P;
    for (let k = 0; k < 60; k++) { P = generate(seed + k * 104729, size, pairs, blocked, 2); if (needsLayers(P)) return P; }
    return P;
  }

  // The shipped level pack (tools/gen-route-pack.js): boards chosen for a measured difficulty curve, with the machine's routing.
  function getPack() {
    if (typeof ROUTE_PACK !== 'undefined') return ROUTE_PACK;
    if (typeof require === 'function') { try { return require('./route-pack.js'); } catch (e) {} }
    return null;
  }
  function fromPack(e, extra) {
    const P = { size: e.size, layers: e.layers, blocked: e.blocked.slice(), seed: e.seed, pairs: e.pairs.map((p, i) => ({ id: i, a: p[0], b: p[1] })), solution: e.machine.map(p => p.slice()) };
    prep(P);
    P.router = e.par; P.planted = e.par; P.par = e.par; P.machine = P.solution; P.vias = e.vias;
    P.meta = { naiveSolve: e.naiveSolve, naiveThree: e.naiveThree }; P.dragPlan = e.plan || [];
    return Object.assign(P, extra || {});
  }

  const cache = new Map();
  function levelFor(level) {
    if (cache.has(level)) return cache.get(level);
    let P;
    const pack = getPack(), entry = pack && pack[level - 1];
    if (!HAND[level] && entry) P = fromPack(entry);
    else if (HAND[level]) {
      const h = HAND[level];
      P = { size: h.size, layers: h.layers, blocked: h.blocked.slice(), seed: level, pairs: h.pairs.map((p, i) => ({ id: i, a: p[0], b: p[1] })) };
    } else {
      const p = params(level);
      P = p.layers === 2 ? generateLayered(level * 7919 + 13, p.size, p.pairs, p.blocked)
                         : generate(level * 7919 + 13, p.size, p.pairs, p.blocked, 1);
    }
    if (!P.par) finish(P);
    cache.set(level, P); if (cache.size > 40) cache.delete(cache.keys().next().value);
    return P;
  }

  function dailySeed(date) { const d = date || new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  // The daily puzzle is a pack level (mid-to-hard band) mirrored/rotated and re-coloured by the date, so it looks fresh
  // but keeps the pack's measured difficulty. Falls back to generating one if the pack is missing.
  function dailyLevel(date) {
    const seed = dailySeed(date), pack = getPack();
    if (!pack) return finish(generateLayered(seed * 17 + 3, 8, 7, 4));
    const pool = []; for (let l = 30; l <= Math.min(95, pack.length); l++) if (pack[l - 1]) pool.push(l);
    const e = pack[pool[(seed * 7919) % pool.length] - 1], n = e.size, N = n * n, t = seed % 8, rand = rng(seed ^ 0x5eed);
    const cellMap = c => { let r = Math.floor(c / n), k = c % n; if (t & 1) { const x = r; r = k; k = x; } if (t & 2) r = n - 1 - r; if (t & 4) k = n - 1 - k; return r * n + k; };
    const nodeMap = nd => Math.floor(nd / N) * N + cellMap(nd % N);
    const perm = Array.from({ length: e.pairs.length }, (_, i) => i);
    for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    return fromPack({ size: n, layers: e.layers, seed: e.seed ^ seed, blocked: e.blocked.map(cellMap), par: e.par, vias: e.vias,
      pairs: perm.map(i => e.pairs[i].map(cellMap)), machine: perm.map(i => e.machine[i].map(nodeMap)), naiveSolve: e.naiveSolve, naiveThree: e.naiveThree,
      plan: (e.plan || []).map(st => ({ id: perm.indexOf(st.id), cells: st.cells.map(cellMap) })) }, { daily: true });
  }

  // ---------------------------------------------------------------- play state
  function newState(puzzle) {
    return { puzzle, size: puzzle.size, N: puzzle.size * puzzle.size, layers: puzzle.layers,
      blocked: new Set(puzzle.blocked), blockedNodes: new Set(), pinAt: puzzle.pinAt || new Map(puzzle.pairs.flatMap(p => [[p.a, p.id], [p.b, p.id]])),
      paths: puzzle.pairs.map(() => []) };
  }
  function isConnected(state, id) {
    const p = state.paths[id], pr = state.puzzle.pairs[id], N = state.N;
    if (p.length < 2) return false;
    const first = p[0] % N, last = p[p.length - 1] % N;   // a pin is a post through both layers: reaching either end connects
    return (first === pr.a && last === pr.b) || (first === pr.b && last === pr.a);
  }

  // Start a drag on a pin (always on layer 0) or resume from a wire's node on the given layer.
  // Returns the wire id, or -1.
  // `layer` may be left out: the wire is then found on whichever layer it passes through the cell (top layer first).
  function begin(state, cellIdx, layer) {
    if (state.pinAt.has(cellIdx)) { const id = state.pinAt.get(cellIdx); state.paths[id] = [cellIdx]; return id; }
    const nodes = layer == null ? [cellIdx, state.N + cellIdx] : [layer * state.N + cellIdx];
    for (const node of nodes) for (let id = 0; id < state.paths.length; id++) {
      const p = state.paths[id], i = p.indexOf(node);
      if (i >= 0) { if (isConnected(state, id) && i !== p.length - 1) return -1; state.paths[id] = p.slice(0, i + 1); return id; }
    }
    return -1;
  }

  // Move the dragged wire to a neighbouring node (same layer) or through a via (same cell, other layer).
  function extend(state, id, node) {
    const p = state.paths[id], N = state.N;
    if (!p.length) return false;
    const tip = p[p.length - 1];
    if (node === tip) return false;
    const own = p.indexOf(node);
    if (own >= 0) { state.paths[id] = p.slice(0, own + 1); return true; }   // dragging back retracts
    if (isConnected(state, id)) return false;
    const tc = tip % N, tl = Math.floor(tip / N), nc = node % N, nl = Math.floor(node / N);
    if (nl >= state.layers) return false;
    if (nc === tc) {                                    // via
      if (nl === tl || state.layers < 2) return false;
    } else if (nl !== tl || !adjacent(state.size, tc, nc)) return false;
    if (state.blocked.has(nc) || state.blockedNodes.has(node)) return false;   // blockedNodes: mid-level change requests (one layer only)
    if (state.pinAt.has(nc) && state.pinAt.get(nc) !== id) return false;   // own pins are open on both layers
    for (let o = 0; o < state.paths.length; o++) {      // crossing on the same layer cuts the other wire
      if (o === id) continue;
      const j = state.paths[o].indexOf(node);
      if (j >= 0) state.paths[o] = state.paths[o].slice(0, j);
    }
    p.push(node);
    return true;
  }

  // Can wire `id` step onto this node without disturbing anyone?
  function openNode(state, node, id) {
    const c = node % state.N;
    if (state.blocked.has(c) || state.blockedNodes.has(node)) return false;
    const owner = state.pinAt.get(c);
    if (owner !== undefined && owner !== id) return false;
    for (let o = 0; o < state.paths.length; o++) if (state.paths[o].includes(node)) return false;
    return true;
  }
  // Drag wire `id` one cell toward `target`, handling layers by itself:
  //  - free on the current layer: just step
  //  - blocked by another wire: dive (a via), run underneath, and surface again as soon as the top is free
  //  - already on this wire: retract
  //  - nothing works: the classic move, which cuts the wire in the way (or is refused)
  // opt.stay keeps a wire on the bottom layer (manual dive) instead of surfacing automatically.
  function drag(state, id, target, opt) {
    const p = state.paths[id], N = state.N;
    if (!p.length) return false;
    const tip = p[p.length - 1], tl = Math.floor(tip / N), tc = tip % N;
    if (target === tc || !adjacent(state.size, tc, target)) return false;
    const idx = p.findIndex(nd => nd % N === target);
    if (idx >= 0) { state.paths[id] = p.slice(0, idx + 1); return true; }      // back over the wire: retract (removes tunnels too)
    if (isConnected(state, id)) return false;
    const canVia = state.layers === 2, open = nd => openNode(state, nd, id), stay = !!(opt && opt.stay);
    if (tl === 1) {
      if (!stay && canVia && open(tc) && open(target)) { extend(state, id, tc); return extend(state, id, target); }   // surface, then step
      if (open(N + target)) return extend(state, id, N + target);
    } else {
      if (open(target)) return extend(state, id, target);
      if (canVia && open(N + tc) && open(N + target)) { extend(state, id, N + tc); return extend(state, id, N + target); }   // tunnel under
    }
    return extend(state, id, tl * N + target);
  }

  // Play a recorded drag-only plan ([{ id, cells }]) through the real drag rules; returns the resulting state.
  function replayPlan(P, plan) {
    const s = newState(P);
    for (const step of plan) { begin(s, step.cells[0]); for (let i = 1; i < step.cells.length; i++) drag(s, step.id, step.cells[i]); }
    return s;
  }

  // ---------------------------------------------------------------- solutions as shareable, verifiable data
  // A solution is the final node path of every wire. It packs into bytes (a node index is < 256) and base64url.
  function encodePaths(paths) {
    const bytes = [paths.length]; paths.forEach(p => { bytes.push(p.length); p.forEach(n => bytes.push(n)); });
    let bin = ''; bytes.forEach(b => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePaths(str) {
    try {
      const bin = atob(String(str).replace(/-/g, '+').replace(/_/g, '/')), b = Array.from(bin, ch => ch.charCodeAt(0));
      let i = 0; const n = b[i++], paths = [];
      if (!(n >= 1 && n <= 12)) return null;
      for (let w = 0; w < n; w++) { const len = b[i++]; if (!(len >= 2) || i + len > b.length) return null; paths.push(b.slice(i, i + len)); i += len; }
      return i === b.length ? paths : null;
    } catch (e) { return null; }
  }
  // Replay a claimed solution through the real rules. Nothing in a link is trusted: cost and validity are recomputed here.
  function verifyPaths(P, paths) {
    if (!Array.isArray(paths) || paths.length !== P.pairs.length) return { ok: false };
    const s = newState(P);
    for (let id = 0; id < paths.length; id++) {
      const p = paths[id]; if (!p || p.length < 2 || p[0] >= s.N || begin(s, p[0], 0) !== id) return { ok: false };
      for (let j = 1; j < p.length; j++) if (!extend(s, id, p[j])) return { ok: false };
    }
    if (!isSolved(s)) return { ok: false };
    return { ok: true, cost: cost(s), stars: stars(s), paths: s.paths.map(p => p.slice()) };
  }
  // Fingerprint of the level pack, so a challenge made on one version of the levels is not opened on another.
  function packVersion() {
    const pk = getPack(); if (!pk) return '0';
    let h = 2166136261; const feed = str => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
    pk.forEach(e => { if (e) feed(e.size + ':' + e.layers + ':' + e.pairs.join(',') + ':' + e.blocked.join(',') + ';'); });
    return h.toString(36).slice(0, 6);
  }
  // How good is this cost? Share of simulated players (random net order, shortest paths, no planning) you beat.
  // Failures count as beaten; ties count half. A stand-in for a leaderboard that needs no server.
  function percentile(P, myCost, trials) {
    trials = trials || 160; const n = P.pairs.length, N = P.N, rand = rng((P.seed | 0) ^ 0x5ca1e); let beaten = 0;
    for (let t = 0; t < trials; t++) {
      const order = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const occ = new Int16Array(N * P.layers).fill(-1); let c = 0, ok = true;
      for (const id of order) { const pr = P.pairs[id], p = shortest(P, pr.a, pr.b, occ, id); if (!p) { ok = false; break; } p.forEach(nd => (occ[nd] = id)); c += pathCost(p, N); }
      if (!ok || c > myCost) beaten++; else if (c === myCost) beaten += 0.5;
    }
    return beaten / trials;
  }

  const cost = state => state.paths.reduce((s, p) => s + pathCost(p, state.N), 0);
  const viaCount = state => state.paths.reduce((s, p) => s + viasIn(p, state.N), 0);
  const isSolved = state => state.paths.every((_, id) => isConnected(state, id));
  // 3 stars for matching or beating the machine router, fewer if longer.
  function stars(state) {
    const c = cost(state), par = state.puzzle.par;
    return c <= par ? 3 : c <= par * 1.3 ? 2 : 1;
  }

  return { VIA, rng, params, generate, levelFor, dailyLevel, dailySeed, route, finish, needsLayers, pathCost,
           newState, begin, extend, drag, replayPlan, encodePaths, decodePaths, verifyPaths, packVersion, percentile, openNode, shortest, routeOrder, prep, viasIn, isConnected, isSolved, cost, wireLength: cost, viaCount, stars, adjacent };
});
