// Split: balanced two-way graph partitioning ("seat the guests at two tables").
// Pure logic, no DOM, tested in Node. Exact optimum by brute force (n <= 18).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.SP = factory(root.WW);
})(typeof self !== 'undefined' ? self : this, function (WW) {
  'use strict';


  // Guests for the reception. [first name, what they are known for]
  const GUESTS = [
    ['Dave', 'pitching his startup'], ['Priya', 'who hates small talk'], ['Marcus', 'the self-appointed DJ'],
    ['Lena', 'allergic to everything'], ['Gus', 'who brought his own chair'], ['Mei', 'with strong opinions about fonts'],
    ['Omar', 'the human spreadsheet'], ['Bianca', 'a plus-one of a plus-one'], ['Tom', 'still wearing the lanyard'],
    ['Zoe', 'the group-chat historian'], ['Raj', 'here only for the cake'], ['Ines', 'whose toast never ends'],
    ['Felix', 'fresh off a breakup'], ['Noor', 'who corrects grammar'], ['Hugo', 'the uncle with a magic trick'],
    ['Sam', 'who does not really do weddings'], ['Kai', 'per my last email'], ['Ana', 'the designated driver'],
    ['Leo', 'with one more story'], ['Yuki', 'with notes on the seating'], ['Carl', 'who talks over everyone'],
    ['Mara', 'the plant whisperer'], ['Ben', 'who invented reply-all'], ['Ruth', 'who brought a casserole'],
    ['Paolo', 'the karaoke menace'], ['Dina', 'who reads everyone\u2019s horoscope'], ['Otis', 'who never RSVP\u2019d'],
    ['Vera', 'sharp tongue, soft heart'], ['Nico', 'the ex-whisperer'], ['Ella', 'hiding in the bathroom'],
    ['Jun', 'keeper of grudges'], ['Cleo', 'queen of the dance floor'], ['Abe', 'dad jokes only'],
    ['Rosa', 'knows all the gossip'], ['Theo', 'arrived three hours early'], ['Iris', 'with her emotional-support laptop'],
    ['Walt', 'asleep in the soup'], ['Maya', 'still waiting for the vegan option'], ['Ravi', 'asking for the Wi-Fi password'],
    ['Sue', 'the bride\u2019s frenemy'],
  ];

  function params(level) {
    const n = Math.min(18, 10 + 2 * Math.floor((level - 1) / 6));
    const tier = Math.floor((level - 1) / 5);
    return {
      n,
      pIn: Math.max(0.3, 0.55 - tier * 0.02),
      cross: 3 + Math.min(6, tier),
      weighted: level > 12,
      locks: level > 18 ? Math.floor(n / 6) : 0,
      foes: level >= 4 ? Math.min(5, Math.floor(level / 4)) : 0,   // feuds: pairs that must NOT share a table
      foeNoise: level >= 16 ? 1 : 0,
    };
  }

  // Exact minimum balanced cut. Enumerates every split with n/2 on each side that
  // respects locked guests. Returns { cut, mask } where bit i set means side 1.
  function solve(n, edges, locks) {
    const half = n / 2;
    let lockOne = 0, lockZero = 0;
    for (const k in locks) { if (locks[k] === 1) lockOne |= 1 << k; else lockZero |= 1 << k; }
    const ea = edges.map(e => e.a), eb = edges.map(e => e.b), ew = edges.map(e => e.w), ef = edges.map(e => (e.foe ? 1 : 0));
    let best = Infinity, bestMask = 0;
    const total = 1 << n;
    for (let m = 0; m < total; m++) {
      if ((m & lockOne) !== lockOne || (m & lockZero) !== 0) continue;
      let c = m - ((m >>> 1) & 0x55555555);
      c = (c & 0x33333333) + ((c >>> 2) & 0x33333333);
      c = (((c + (c >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
      if (c !== half) continue;
      let cut = 0;
      for (let i = 0; i < ea.length; i++) { const differ = ((m >>> ea[i]) & 1) !== ((m >>> eb[i]) & 1); if (ef[i] ? !differ : differ) cut += ew[i]; }
      if (cut < best) { best = cut; bestMask = m; }
    }
    return { cut: best, mask: bestMask };
  }

  // A tie is "broken" when friends end up at different tables, or feuding guests end up at the same one.
  function cutOf(edges, sides) {
    let c = 0;
    for (const e of edges) if (e.foe ? sides[e.a] === sides[e.b] : sides[e.a] !== sides[e.b]) c += e.w;
    return c;
  }

  // Scatter nodes with a minimum spacing so the starting picture looks tangled.
  function scatter(rand, n) {
    const pts = [];
    let minD = 0.26;
    while (pts.length < n) {
      let placed = false;
      for (let t = 0; t < 200; t++) {
        const p = [0.08 + rand() * 0.84, 0.08 + rand() * 0.84];
        if (pts.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > minD)) { pts.push(p); placed = true; break; }
      }
      if (!placed) { pts.length = 0; minD *= 0.9; }
    }
    return pts;
  }

  // Force-directed layout (Fruchterman-Reingold). Pulls friends together so groups show up.
  function forceLayout(n, edges, seed) {
    const rand = WW.rng(seed ^ 0x9e3779b9);
    const p = Array.from({ length: n }, () => [rand(), rand()]);
    const k = Math.sqrt(1 / n) * 0.9;
    let temp = 0.12;
    for (let it = 0; it < 220; it++) {
      const d = p.map(() => [0, 0]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        let dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1];
        const dist = Math.max(0.001, Math.hypot(dx, dy)), f = (k * k) / dist;
        dx /= dist; dy /= dist;
        d[i][0] += dx * f; d[i][1] += dy * f; d[j][0] -= dx * f; d[j][1] -= dy * f;
      }
      for (const e of edges) {
        let dx = p[e.a][0] - p[e.b][0], dy = p[e.a][1] - p[e.b][1];
        const dist = Math.max(0.001, Math.hypot(dx, dy)), f = (dist * dist) / k * (0.6 + 0.4 * e.w);
        dx /= dist; dy /= dist;
        d[e.a][0] -= dx * f; d[e.a][1] -= dy * f; d[e.b][0] += dx * f; d[e.b][1] += dy * f;
      }
      for (let i = 0; i < n; i++) {
        const len = Math.max(0.0001, Math.hypot(d[i][0], d[i][1])), s = Math.min(len, temp) / len;
        p[i][0] += d[i][0] * s; p[i][1] += d[i][1] * s;
      }
      temp *= 0.975;
    }
    // normalise into the board with a margin
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return p.map(q => [0.1 + 0.8 * (q[0] - x0) / Math.max(1e-6, x1 - x0), 0.1 + 0.8 * (q[1] - y0) / Math.max(1e-6, y1 - y0)]);
  }

  function generate(seed, opt) {
    const { n, pIn, cross, weighted, locks: nLocks, foes: nFoes = 0, foeNoise = 0 } = opt;
    const rand = WW.rng(seed);
    // random hidden grouping
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const planted = new Array(n);
    order.forEach((node, idx) => (planted[node] = idx < n / 2 ? 0 : 1));
    const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
    const have = new Map();
    const add = (a, b, foe) => {
      if (a === b || have.has(key(a, b))) return;
      have.set(key(a, b), { a: Math.min(a, b), b: Math.max(a, b), w: weighted ? 1 + Math.floor(rand() * 3) : 1, foe: !!foe });
    };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (planted[i] === planted[j] && rand() < pIn) add(i, j);
    for (let i = 0; i < n; i++) { // nobody is left without friends
      const same = [];
      for (let j = 0; j < n; j++) if (j !== i && planted[j] === planted[i]) same.push(j);
      const deg = [...have.values()].filter(e => e.a === i || e.b === i).length;
      if (deg === 0) add(i, same[Math.floor(rand() * same.length)]);
    }
    let guard = 0;
    for (let c = 0; c < cross && guard++ < 500;) {
      const a = Math.floor(rand() * n), b = Math.floor(rand() * n);
      if (planted[a] === planted[b] || have.has(key(a, b))) continue;
      add(a, b); c++;
    }
    // feuds mostly sit across the hidden grouping (so the neat answer keeps rivals apart); a rare one sits inside a group
    guard = 0;
    for (let c = 0; c < nFoes && guard++ < 800;) {
      const a = Math.floor(rand() * n), b = Math.floor(rand() * n);
      if (a === b || have.has(key(a, b)) || planted[a] === planted[b]) continue;
      add(a, b, true); c++;
    }
    guard = 0;
    for (let c = 0; c < foeNoise && guard++ < 800;) {
      const a = Math.floor(rand() * n), b = Math.floor(rand() * n);
      if (a === b || have.has(key(a, b)) || planted[a] !== planted[b]) continue;
      add(a, b, true); c++;
    }
    const edges = [...have.values()];
    const locks = {};
    const pool = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5);
    for (let i = 0; i < nLocks; i++) locks[pool[i]] = planted[pool[i]];
    const best = solve(n, edges, locks);
    const positions = scatter(rand, n);
    // starting arrangement: random balanced split that honours the locks and is not already optimal
    let start;
    for (let t = 0; t < 50; t++) {
      const zeros = [], ones = [];
      const free = [];
      for (let i = 0; i < n; i++) if (locks[i] === undefined) free.push(i);
      free.sort(() => rand() - 0.5);
      const lockedOnes = Object.values(locks).filter(v => v === 1).length;
      const needOnes = n / 2 - lockedOnes;
      start = new Array(n);
      for (let i = 0; i < n; i++) if (locks[i] !== undefined) start[i] = locks[i];
      free.forEach((node, idx) => (start[node] = idx < needOnes ? 1 : 0));
      if (cutOf(edges, start) > best.cut) break;
    }
    const nr = WW.rng(seed ^ 0xa5a5a5), roster = GUESTS.slice();
    for (let i = roster.length - 1; i > 0; i--) { const j = Math.floor(nr() * (i + 1)); [roster[i], roster[j]] = [roster[j], roster[i]]; }
    const names = roster.slice(0, n).map(g => ({ name: g[0], tag: g[1] }));
    return { n, edges, locks, names, opt: best.cut, optSides: Array.from({ length: n }, (_, i) => (best.mask >>> i) & 1),
             positions, start, seed, planted };
  }

  function levelFor(level) { return generate(level * 104729 + 7, params(level)); }
  function dailyLevel(date) { return generate(WW.dailySeed(date) * 31 + 5, { n: 14, pIn: 0.45, cross: 6, weighted: true, locks: 2, foes: 3, foeNoise: 0 }); }

  // ---- play state ----
  function newState(puzzle) {
    return { puzzle, sides: puzzle.start.slice(), usedTidy: false };
  }
  function toggle(state, i) {
    if (state.puzzle.locks[i] !== undefined) return false;
    state.sides[i] = 1 - state.sides[i];
    return true;
  }
  const cut = s => cutOf(s.puzzle.edges, s.sides);
  function counts(s) { const b = s.sides.reduce((a, v) => a + v, 0); return [s.sides.length - b, b]; }
  const balanced = s => { const c = counts(s); return c[0] === c[1]; };
  const solved = s => balanced(s) && cut(s) === s.puzzle.opt;
  function stars(s) {
    if (!balanced(s)) return 0;
    const c = cut(s), o = s.puzzle.opt;
    let r = c === o ? 3 : c <= o + Math.max(1, Math.round(o * 0.3)) ? 2 : 1;
    if (s.usedTidy) r = Math.min(r, 2);
    return r;
  }

  return { GUESTS, params, solve, cutOf, scatter, forceLayout, generate, levelFor, dailyLevel,
           newState, toggle, cut, counts, balanced, solved, stars };
});
