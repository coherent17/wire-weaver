// Offline level generator for Route. Draws random boards, measures how hard each is for a naive player
// (shortest paths, random net order, no rip-up) and keeps only boards that hit the target difficulty curve.
// Usage: node tools/gen-route-pack.js [levels=100]   -> writes www/route-pack.js
const fs = require('fs'), path = require('path');
const W = require('../www/logic.js');
const COUNT = +process.argv[2] || 100;

const size = L => Math.min(8, 4 + Math.floor((L - 1) / 14));
const pairsFor = L => Math.min(size(L) + 1, 3 + Math.floor((L - 1) / 9));
// target: share of naive players who reach 3 stars (1 = trivial, ~0.15 = needs real planning); a breather every 5th level
function target(L) {
  const t = Math.min(1, Math.max(0, (L - 3) / 70)); let three = 0.95 - 0.8 * t;
  if (L % 5 === 0) three = Math.min(0.95, three + 0.25);
  return { three: L <= 2 ? 1 : three, tol: L <= 2 ? 0.01 : 0.14, minVias: L >= 8 ? 1 + Math.floor((L - 8) / 30) : 0, layers: L >= 6 ? 2 : 1 };
}
function naive(P, order) {
  const N = P.N, occ = new Int16Array(N * P.layers).fill(-1); let cost = 0;
  for (const id of order) { const pr = P.pairs[id], p = W.shortest(P, pr.a, pr.b, occ, id); if (!p) return null; p.forEach(n => (occ[n] = id)); cost += W.pathCost(p, N); }
  return cost;
}
function stats(P, par, trials, rand) {
  const n = P.pairs.length; let ok = 0, three = 0;
  for (let t = 0; t < trials; t++) {
    const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    const c = naive(P, o); if (c === null) continue; ok++; if (c <= par) three++;
  }
  return { solve: ok / trials, three: three / trials };
}
const autoPlan = require('./autoplan.js');
function candidate(L, seed, tg) {
  const rand = W.rng(seed), n = size(L), N = n * n, k = pairsFor(L), cells = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const blockedN = L > 20 ? Math.floor(N * 0.06) : 0, blocked = cells.slice(0, blockedN), pins = cells.slice(blockedN, blockedN + 2 * k), pairs = [];
  for (let i = 0; i < k; i++) {
    const a = pins[2 * i], b = pins[2 * i + 1];
    if (Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs((a % n) - (b % n)) < 2) return null;   // no pairs side by side
    pairs.push({ id: i, a, b });
  }
  return W.prep({ size: n, layers: tg.layers, blocked, seed, pairs });
}
const pack = [], t0 = Date.now(), report = [];
for (let L = 1; L <= COUNT; L++) {
  if (L === 6 || L === 7) { pack.push(null); continue; }          // hand-made lessons stay in logic.js
  const tg = target(L); let best = null;
  for (let a = 0; a < 4000; a++) {
    const seed = L * 1000003 + a, P = candidate(L, seed, tg); if (!P) continue;
    const m = W.route(P, 40); if (!m) continue;
    if (tg.layers === 2 && !W.needsLayers(P)) continue;           // tunnels must be necessary
    const vias = m.paths.reduce((s, p) => s + W.viasIn(p, P.N), 0); if (vias < tg.minVias) continue;
    const st = stats(P, m.cost, 60, W.rng(seed ^ 0xabc)), dist = Math.abs(st.three - tg.three);
    const ap = tg.layers === 2 ? autoPlan(P, 60, W.rng(seed ^ 0x77)) : { cost: 0 }, auto = ap ? ap.cost : null;
    if (auto === null && a < 3500) continue;                      // every layered level must be beatable by dragging alone
    if (st.solve < 0.04 && L > 2 && a < 2500) continue;           // naive players should at least sometimes succeed (solvable by thought); relaxed if the board is too dense to find one
    if (!best || dist < best.dist) best = { P, seed, dist, st, m, auto };
    if (dist <= tg.tol) break;
  }
  if (!best) throw new Error('no candidate for level ' + L);
  // final: a stronger machine pass and a bigger sample for the recorded stats
  const P = best.P, m = W.route(P, 250), st = stats(P, m.cost, 300, W.rng(best.seed ^ 0xdef)), vias = m.paths.reduce((s, p) => s + W.viasIn(p, P.N), 0);
  const ap2 = tg.layers === 2 ? autoPlan(P, 150, W.rng(best.seed ^ 0x99)) : { cost: 0 }, autoBest = ap2 ? ap2.cost : null;   // best cost reachable without Dive
  pack.push({ size: P.size, layers: P.layers, seed: best.seed, blocked: P.blocked, pairs: P.pairs.map(p => [p.a, p.b]), par: m.cost, machine: m.paths, vias, naiveSolve: +st.solve.toFixed(2), naiveThree: +st.three.toFixed(2), autoOk: autoBest !== null, autoRatio: autoBest ? +(autoBest / m.cost).toFixed(2) : 1, plan: ap2 && ap2.plan ? ap2.plan.map(x => ({ id: x.id, cells: x.cells })) : [] });
  report.push([L, P.size, P.pairs.length, m.cost, vias, Math.round(st.solve * 100), Math.round(st.three * 100), Math.round(tg.three * 100), autoBest === null ? 'NO' : (autoBest ? (autoBest / m.cost).toFixed(2) : '-')]);
  if (L % 10 === 0) process.stderr.write(`  ...level ${L} done (${Math.round((Date.now() - t0) / 1000)}s)\n`);
}
console.log('L size nets par vias | naive-solve% 3★% (target) | drag-only best cost / par');
report.forEach(r => console.log(String(r[0]).padStart(3), String(r[1]).padStart(3), String(r[2]).padStart(3), String(r[3]).padStart(4), String(r[4]).padStart(3), '|', String(r[5]).padStart(6), String(r[6]).padStart(5), `(${r[7]})`, '|', r[8]));
const out = '// Generated by tools/gen-route-pack.js. Do not edit by hand. Each level: board + machine routing + measured difficulty.\n' +
  'const ROUTE_PACK = ' + JSON.stringify(pack) + ';\nif (typeof module === \'object\' && module.exports) module.exports = ROUTE_PACK;\n';
fs.writeFileSync(path.join(__dirname, '../www/route-pack.js'), out);
const okAuto = pack.filter(e => e && e.autoOk !== false).length, three = pack.filter(e => e && e.autoRatio <= 1).length;
console.log(`levels beatable by dragging alone: ${okAuto}/${pack.filter(Boolean).length}; of those, 3-star reachable WITHOUT Dive: ${three}`);
console.log(`wrote www/route-pack.js: ${COUNT} levels, ${(out.length / 1024).toFixed(0)} KB, ${Math.round((Date.now() - t0) / 1000)}s`);
