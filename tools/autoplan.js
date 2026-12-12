const W = require('../www/logic.js');
// Certificate that a level can be beaten by DRAGGING ALONE (no Dive): a simulated planner picks a cell route for each net
// (crossings allowed but expensive), plays it through the game's real drag rules, and we see whether everything connects.
function autoPlan(P, trials, rand) {
  const n = P.size, N = P.N; let best = null;
  const neighbors = c => { const r = Math.floor(c / n), k = c % n, out = []; if (r > 0) out.push(c - n); if (r < n - 1) out.push(c + n); if (k > 0) out.push(c - 1); if (k < n - 1) out.push(c + 1); return out; };
  for (let t = 0; t < trials; t++) {
    const order = Array.from({ length: P.pairs.length }, (_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const s = W.newState(P); let ok = true;
    const plan = [];
    for (const id of order) {
      const pr = P.pairs[id], dist = new Array(N).fill(1e9), prev = new Array(N).fill(-1), done = new Array(N).fill(false); dist[pr.a] = 0;
      for (let it = 0; it < N; it++) {
        let u = -1; for (let c = 0; c < N; c++) if (!done[c] && (u < 0 || dist[c] < dist[u])) u = c;
        if (u < 0 || dist[u] >= 1e9) break; done[u] = true; if (u === pr.b) break;
        for (const v of neighbors(u)) {
          if (s.blocked.has(v) || (P.pinAt.has(v) && v !== pr.b)) continue;
          const crossing = s.paths.some((p, o) => o !== id && p.includes(v)) ? 4 : 0, w = 1 + crossing + rand() * 0.3;
          if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
        }
      }
      if (dist[pr.b] >= 1e9) { ok = false; break; }
      const cells = []; for (let c = pr.b; c !== -1; c = prev[c]) cells.push(c); cells.reverse();
      plan.push({ id, cells }); W.begin(s, cells[0]);
      for (let i = 1; i < cells.length; i++) if (!W.drag(s, id, cells[i])) { ok = false; break; }
      if (!ok || !W.isConnected(s, id)) { ok = false; break; }
    }
    if (ok && W.isSolved(s)) { const c = W.cost(s); if (best === null || c < best.cost) best = { cost: c, plan }; }
  }
  return best;   // { cost, plan: [{ id, cells }] } for the cheapest drag-only solution found, or null if it never solved the level
}

module.exports = autoPlan;
