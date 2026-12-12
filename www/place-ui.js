// Place screen: drag chip blocks around so the wires between them get short. Race the machine placer.
const PlaceUI = (function () {
  const COLORS = ['#ff6b8b', '#5eead4', '#fbbf24', '#818cf8', '#fb923c', '#c084fc', '#4ade80', '#38bdf8', '#a3e635', '#f472b6'];
  let A, $, cv, ctx, stage, puzzle, st, level = 1, daily = false, cell = 0, raf = 0, running = false, last = 0;
  let vis = [], drag = null, hover = -1, hint = null, replay = null, finished = false, lastWin = null;
  let said = {}, sayT = 0, startT = 0, lastAction = 0, lastQuip = 0, shake = 0;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const BOSS = {
    start: ['Put the CPU near the RAM. It’s called locality. Look it up.', 'Long wires are slow. Physics is rude.', 'Whatever you do, don’t put the LED in the middle.', 'Quick floorplan. Five minutes. Maybe ten.', 'The die is tiny and the wires are expensive. No pressure.'],
    good: ['That’s shorter. I felt that.', 'Now we’re talking.', 'Fewer picoseconds wasted. Nice.', 'The timing report just smiled.'],
    bad: ['Hmm. That wire just got longer.', 'The timing report is crying.', 'Bold choice. Wrong, but bold.', 'Physics called. It’s disappointed.'],
    crit: ['See the thick net? Timing-critical. Short, please.', 'Double-weight nets count twice. Keep those tight.'],
    idle: ['Just checking in. Any update?', 'I have a meeting about this meeting. Done yet?', 'No rush. (Rush.)'],
    hint: ['Fine, here’s a tip. You’re welcome.', 'Psst. Try that one.'],
    win3: ['Shortest wires in the building. Don’t tell the other teams.', 'Ship it! I’ll say it was a team effort. Mine.', 'Flawless floorplan. Suspicious.'],
    win2: ['Good enough for the demo.', 'It’ll tape out. Probably.'],
    win1: ['It’s… placed. Technically.', 'The wires are long, but they’re there.'],
    beat: ['You out-placed the tool?! Don’t tell HR.', 'Better than the tool. Putting that in your review.'],
  };
  function say(text, ms) {
    const box = $('pl-boss'); if (!box) return;
    $('pl-bosstext').textContent = text; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(sayT); sayT = setTimeout(() => box.classList.remove('show'), ms || 4200);
  }

  function init(app) {
    A = app; $ = app.$;
    cv = $('pl-board'); ctx = cv.getContext('2d'); stage = $('pl-stage');
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', () => { drag = null; hover = -1; });
    $('pl-reset').onclick = () => reset();
    $('pl-hint').onclick = giveHint;
    $('pl-done').onclick = () => finish();
    $('pl-chip').onclick = () => A.picker({ title: 'Place levels', unlocked: A.save.place.level, best: A.save.place.best, current: level, onPick: load });
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);
    window.addEventListener('resize', layout);
  }

  function open(o) {
    daily = !!o.daily;
    level = Math.max(1, A.save.place.level | 0);
    $('pl-chip').style.display = daily ? 'none' : '';
    $('pl-sub').textContent = daily ? 'Daily challenge' : 'Shorten the wires';
    if (daily) { puzzle = PL.dailyLevel(); reset(); } else load(level);
    running = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { running = false; cancelAnimationFrame(raf); replay = null; $('win').classList.remove('show'); A.stats && A.stats.leave('place'); }

  function load(l) { level = Math.max(1, Math.min(l, A.save.place.level)); puzzle = PL.levelFor(level); reset(); }
  function reset() {
    st = PL.newState(puzzle); finished = false; drag = null; hover = -1; hint = null; replay = null; said = {}; shake = 0;
    lastAction = performance.now();
    $('win').classList.remove('show');
    layout(true); hud();
    clearTimeout(startT); startT = setTimeout(() => say(pick(BOSS.start)), 450);
    if (A.stats) A.stats.start('place', daily ? 'daily' : level);
  }

  function layout(cold) {
    if (!puzzle) return;
    const box = stage.getBoundingClientRect(), side = Math.floor(Math.min(box.width, box.height));
    if (side < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.style.width = cv.style.height = side + 'px'; cv.width = cv.height = Math.floor(side * dpr);
    cell = cv.width / puzzle.n;
    if (cold || vis.length !== puzzle.k) vis = st.pos.map(c => ({ x: ctrX(c), y: ctrY(c) }));
  }
  const ctrX = c => ((c % puzzle.n) + 0.5) * cell, ctrY = c => (Math.floor(c / puzzle.n) + 0.5) * cell;
  const itemXY = it => (it < puzzle.k ? [vis[it].x, vis[it].y] : [ctrX(puzzle.padCells[it - puzzle.k]), ctrY(puzzle.padCells[it - puzzle.k])]);

  function loop(ms) {
    if (!running) return;
    const t = ms / 1000, dt = last ? Math.min(0.05, t - last) : 0.016; last = t;
    const goal = replay ? puzzle.machine.pos : st.pos, k = 1 - Math.exp(-dt * 13);
    vis.forEach((v, i) => { if (drag && drag.id === i) return; v.x += (ctrX(goal[i]) - v.x) * k; v.y += (ctrY(goal[i]) - v.y) * k; });
    shake = Math.max(0, shake - dt * 2.5);
    if (!finished && !replay && performance.now() - lastAction > 17000) { lastAction = performance.now(); say(pick(BOSS.idle)); }
    draw(t); raf = requestAnimationFrame(loop);
  }

  function draw(t) {
    if (!cell) return;
    const n = puzzle.n, W = cv.width; ctx.clearRect(0, 0, W, W);
    if (shake > 0) { ctx.save(); ctx.translate((Math.random() - 0.5) * cell * 0.15 * shake, (Math.random() - 0.5) * cell * 0.15 * shake); }
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    for (let c = 0; c < n * n; c++) { ctx.beginPath(); ctx.arc(ctrX(c), ctrY(c), cell * 0.04, 0, 7); ctx.fill(); }
    if (hover >= 0 && drag) { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = cell * 0.05; ctx.setLineDash([cell * 0.12, cell * 0.1]); ctx.beginPath(); ctx.roundRect(ctrX(hover) - cell * 0.44, ctrY(hover) - cell * 0.44, cell * 0.88, cell * 0.88, cell * 0.16); ctx.stroke(); ctx.setLineDash([]); }
    // nets: a box around everything the net touches, plus spokes to its centre. A long box = a long wire.
    const order = puzzle.nets.map((_, i) => i);
    order.forEach(ni => {
      const net = puzzle.nets[ni], pts = net.items.map(itemXY), col = COLORS[ni % COLORS.length];
      const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
      const pad = cell * (0.2 + 0.03 * ni % 3), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      ctx.globalAlpha = 0.06; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, cell * 0.18); ctx.fill();
      ctx.globalAlpha = 0.6; ctx.strokeStyle = col; ctx.lineWidth = cell * (net.w > 1 ? 0.06 : 0.028);
      if (net.w === 1) ctx.setLineDash([cell * 0.14, cell * 0.1]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 0.45; ctx.lineWidth = cell * 0.035;
      pts.forEach(p => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p[0], p[1]); ctx.stroke(); });
      ctx.globalAlpha = 1;
      const len = ((x1 - x0) + (y1 - y0)) / cell;   // this net's current wirelength, in cells
      if (len > 0.5) { ctx.font = `800 ${cell * 0.2}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = col;
        ctx.fillText(Math.round(len) + (net.w > 1 ? '×2' : ''), cx, cy); }
    });
    // pads: fixed connectors on the edge
    puzzle.padCells.forEach(c => {
      const x = ctrX(c), y = ctrY(c), r = cell * 0.26;
      ctx.fillStyle = 'rgba(251,191,36,.95)'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = cell * 0.25;
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#3b2a00'; ctx.font = `900 ${cell * 0.17}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('IO', x, y + 1);
    });
    // blocks
    const idxs = vis.map((_, i) => i).sort((a, b) => (drag && drag.id === a ? 1 : 0) - (drag && drag.id === b ? 1 : 0));
    idxs.forEach(i => {
      const v = vis[i], col = COLORS[(i * 3) % COLORS.length], s = cell * 0.78 * (drag && drag.id === i ? 1.12 : 1);
      if (hint && hint.block === i && performance.now() < hint.until) { const p = (Math.sin(t * 8) + 1) / 2; ctx.strokeStyle = `rgba(251,191,36,${0.5 + 0.5 * p})`; ctx.lineWidth = cell * 0.06; ctx.beginPath(); ctx.roundRect(v.x - s / 2 - 5, v.y - s / 2 - 5, s + 10, s + 10, cell * 0.2); ctx.stroke(); }
      const g = ctx.createLinearGradient(v.x, v.y - s / 2, v.x, v.y + s / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.18, col); g.addColorStop(1, col);
      ctx.shadowColor = col; ctx.shadowBlur = cell * (drag && drag.id === i ? 0.6 : 0.28); ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(v.x - s / 2, v.y - s / 2, s, s, cell * 0.17); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(11,18,38,.35)'; ctx.lineWidth = cell * 0.025; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(v.x + k * s * 0.22, v.y - s / 2); ctx.lineTo(v.x + k * s * 0.22, v.y - s / 2 - cell * 0.05); ctx.moveTo(v.x + k * s * 0.22, v.y + s / 2); ctx.lineTo(v.x + k * s * 0.22, v.y + s / 2 + cell * 0.05); ctx.stroke(); }   // chip pins
      ctx.fillStyle = '#0b1226'; ctx.font = `900 ${cell * (puzzle.names[i].length > 3 ? 0.23 : 0.27)}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(puzzle.names[i], v.x, v.y + 1);
    });
    if (hint && performance.now() < hint.until) { const x = ctrX(hint.cell), y = ctrY(hint.cell); ctx.strokeStyle = 'rgba(251,191,36,.9)'; ctx.setLineDash([cell * 0.1, cell * 0.08]); ctx.lineWidth = cell * 0.05; ctx.beginPath(); ctx.roundRect(x - cell * 0.42, y - cell * 0.42, cell * 0.84, cell * 0.84, cell * 0.16); ctx.stroke(); ctx.setLineDash([]); }
    if (replay) { ctx.font = `800 ${cell * 0.24}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const w = ctx.measureText('THE MACHINE').width + cell * 0.4, h = cell * 0.42;
      ctx.fillStyle = 'rgba(251,191,36,.95)'; ctx.beginPath(); ctx.roundRect(cell * 0.1, cell * 0.08, w, h, h / 2); ctx.fill(); ctx.fillStyle = '#0b1226'; ctx.fillText('THE MACHINE', cell * 0.3, cell * 0.08 + h / 2 + 1); }
    if (shake > 0) ctx.restore();
  }

  function hud() {
    const c = drag && hover >= 0 ? tentativeCost() : PL.cost(st);
    $('pl-lvl').textContent = daily ? 'D' : level;
    const b = A.save.place.best[level]; $('pl-best').textContent = !daily && b ? '★'.repeat(b) : '';
    $('pl-cost').textContent = c; $('pl-cost').className = c <= puzzle.par ? 'good' : c > puzzle.par * 1.6 ? 'bad' : '';
    $('pl-par').textContent = puzzle.par; $('pl-moves').textContent = st.moves;
    $('pl-done').disabled = finished || st.moves === 0;
    $('pl-tip').textContent = puzzle.nets.some(n => n.w > 1) && level === 10 && !daily ? 'New: thick solid nets are timing-critical and count double.'
      : 'Drag blocks. Drop on another block to swap. Boxes show each net; numbers are wire length.';
  }
  function tentativeCost() {
    const s = { puzzle, pos: st.pos.slice() }, from = s.pos[drag.id], other = s.pos.indexOf(hover);
    if (hover === from || puzzle.padCells.includes(hover)) return PL.cost(st);
    if (other >= 0) s.pos[other] = from; s.pos[drag.id] = hover; return PL.cost(s);
  }

  // ---- input ----
  function cellAt(e) {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return -1;
    return Math.floor(y * puzzle.n) * puzzle.n + Math.floor(x * puzzle.n);
  }
  const px = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
  function down(e) {
    FX.unlock(); lastAction = performance.now();
    if (finished || replay) return;
    const c = cellAt(e); if (c < 0) return;
    const b = st.pos.indexOf(c); if (b < 0) return;
    cv.setPointerCapture(e.pointerId); const [x, y] = px(e);
    drag = { id: b, from: c, dx: vis[b].x - x, dy: vis[b].y - y }; hover = c; hint = null; FX.tick();
    if (puzzle.nets.some(n => n.w > 1 && n.items.includes(b)) && !said.crit) { said.crit = 1; say(pick(BOSS.crit)); }
  }
  function move(e) {
    if (!drag) return;
    const [x, y] = px(e); vis[drag.id].x = x + drag.dx; vis[drag.id].y = y + drag.dy;
    const c = cellAt(e); hover = c; hud();
  }
  function up(e) {
    if (!drag) return;
    const id = drag.id, target = hover; drag = null; hover = -1;
    const before = PL.cost(st);
    if (target >= 0 && PL.move(st, id, target)) {
      FX.flip(); const after = PL.cost(st), delta = after - before;
      if (performance.now() - lastQuip > 3500) { lastQuip = performance.now(); if (delta < 0) say(pick(BOSS.good)); else if (delta > 0) say(pick(BOSS.bad)); }
      lastAction = performance.now(); hud();
      if (PL.solved(st)) finish();
    } else { shake = 0.4; hud(); }
  }

  function giveHint() {
    if (finished || replay) return;
    const h = PL.hint(st); if (!h) { $('pl-tip').textContent = 'No single move helps. Try a bigger rearrangement.'; return; }
    hint = { block: h.block, cell: h.cell, until: performance.now() + 3200 }; st.usedHint = true; FX.tick();
    say(pick(BOSS.hint)); $('pl-tip').textContent = 'Hint used: this level can earn at most 2 stars.';
  }

  function finish() {
    if (finished) return; finished = true; drag = null;
    const s = PL.stars(st), c = PL.cost(st), par = puzzle.par, key = WW.dailySeed(), beat = c < par;
    if (daily) A.save.dailyPlace[key] = Math.max(A.save.dailyPlace[key] || 0, s);
    else { const pl = A.save.place; if (!pl.best[level] || s > pl.best[level]) pl.best[level] = s; pl.level = Math.max(pl.level, level + 1); }
    if (beat) A.save.beats = (A.save.beats | 0) + 1;
    A.persist(); hud();
    const verdict = pick(beat ? BOSS.beat : s === 3 ? BOSS.win3 : s === 2 ? BOSS.win2 : BOSS.win1);
    const star = '★'.repeat(s) + '☆'.repeat(3 - s);
    if (A.stats) A.stats.win('place', daily ? 'daily' : level, { stars: s, score: c, par, hint: st.usedHint, moves: st.moves });
    lastWin = {
      title: beat ? 'You beat the machine!' : s === 3 ? 'Shortest wires!' : 'Placed!', stars: s,
      msg: beat ? `Total wire length ${c}. The machine placer needed ${par}.` : s === 3 ? `Wire length ${c}, same as the machine placer.`
        : `Wire length ${c}. The machine placer found ${par}. Match it for 3 stars.` + (st.usedHint && s === 2 ? ' (Hints cap the score at 2 stars.)' : ''),
      quote: `“${verdict}” — your manager`,
      retryLabel: 'Retry', nextLabel: daily ? 'Home' : 'Next level', retry: reset, next: () => (daily ? A.show('home') : load(level + 1)),
      extra: { label: 'Watch the machine', fn: () => { replay = true; $('win').classList.remove('show'); $('pl-sub').textContent = 'The machine’s placement'; setTimeout(() => { replay = null; $('pl-sub').textContent = daily ? 'Daily challenge' : 'Shorten the wires'; if (lastWin) A.win(Object.assign({}, lastWin, { quiet: true })); }, 3600); } },
      share: `Wire Weaver ${daily ? 'Daily Place ' + key : 'Place L' + level}: wire ${c} vs machine ${par} ${star}\n${location.href.split('#')[0]}`,
      card: { mode: 'PLACE', headline: `${c} vs ${par}`, sub: beat ? 'beat the machine' : 'wire length vs machine', stars: s, canvas: () => cv },
    };
    A.win(lastWin);
  }

  return { init, open, close, debug: () => ({ st, puzzle, vis, cell, level }) };
})();
