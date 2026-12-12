// Route screen: drag wires between matching pins.
const RouteUI = (function () {
  const COLORS = ['#ff6b8b', '#5eead4', '#fbbf24', '#818cf8', '#fb923c', '#c084fc', '#4ade80', '#e2e8f0', '#38bdf8', '#a3e635'];
  let A, $, cv, ctx, stage, puzzle, st, active = -1, cell = 0, level = 1, daily = false;
  let solvedShown = false, raf = 0, running = false, ripples = [], wasLinked = [], dragTip = null;

  function init(app) {
    A = app; $ = app.$;
    cv = $('r-board'); ctx = cv.getContext('2d'); stage = $('r-stage');
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    $('r-reset').onclick = () => reset();
    $('r-prev').onclick = () => load(level - 1);
    $('r-next').onclick = () => load(level + 1);
    $('r-chip').onclick = () => A.picker({ title: 'Route levels', unlocked: A.save.level, best: A.save.best, current: level, onPick: load });
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);
    window.addEventListener('resize', layout);
  }

  function open(o) {
    daily = !!o.daily;
    level = Math.min(Math.max(1, A.save.level | 0), 9999);
    $('r-chip').style.display = daily ? 'none' : '';
    $('r-sub').textContent = daily ? 'Daily challenge' : 'Connect the pins';
    if (daily) { puzzle = WW.dailyLevel(); reset(); } else load(level);
    running = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { running = false; cancelAnimationFrame(raf); $('win').classList.remove('show'); }

  function load(l) {
    level = Math.max(1, Math.min(l, A.save.level));
    puzzle = WW.levelFor(level);
    reset();
  }
  function reset() {
    st = WW.newState(puzzle); active = -1; solvedShown = false; ripples = [];
    wasLinked = puzzle.pairs.map(() => false); dragTip = null;
    $('r-dots').innerHTML = puzzle.pairs.map(p => `<u style="--c:${COLORS[p.id % COLORS.length]}"></u>`).join('');
    $('win').classList.remove('show');
    layout(); hud();
  }

  function layout() {
    if (!puzzle) return;
    const box = stage.getBoundingClientRect();
    const side = Math.floor(Math.min(box.width, box.height));
    if (side < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.style.width = cv.style.height = side + 'px';
    cv.width = cv.height = Math.floor(side * dpr);
    cell = cv.width / puzzle.size;
  }
  const ctr = i => [((i % puzzle.size) + 0.5) * cell, (Math.floor(i / puzzle.size) + 0.5) * cell];

  function draw(t) {
    if (!cell) return;
    const n = puzzle.size, W = cv.width;
    ctx.clearRect(0, 0, W, W);
    // soft dots mark every cell centre
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    for (let i = 0; i < n * n; i++) { const [x, y] = ctr(i); ctx.beginPath(); ctx.arc(x, y, cell * 0.045, 0, 7); ctx.fill(); }
    // blocked cells look like solid silicon
    puzzle.blocked.forEach(b => {
      const [x, y] = ctr(b), s = cell * 0.8;
      ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = cell * 0.03;
      ctx.beginPath(); ctx.roundRect(x - s / 2, y - s / 2, s, s, cell * 0.16); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.beginPath();
      ctx.moveTo(x - s * 0.22, y - s * 0.22); ctx.lineTo(x + s * 0.22, y + s * 0.22);
      ctx.moveTo(x + s * 0.22, y - s * 0.22); ctx.lineTo(x - s * 0.22, y + s * 0.22); ctx.stroke();
    });
    // wires: coloured glow tube with a bright core
    ctx.lineCap = ctx.lineJoin = 'round';
    st.paths.forEach((p, id) => {
      if (p.length < 2) return;
      const col = COLORS[id % COLORS.length];
      const trace = () => { ctx.beginPath(); p.forEach((c, i) => { const [x, y] = ctr(c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); };
      ctx.shadowColor = col; ctx.shadowBlur = cell * 0.45; ctx.strokeStyle = col; ctx.lineWidth = cell * 0.3; trace();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = cell * 0.07; trace();
    });
    // glowing head while dragging
    if (active >= 0 && st.paths[active].length) {
      const [x, y] = ctr(st.paths[active][st.paths[active].length - 1]);
      ctx.fillStyle = '#fff'; ctx.shadowColor = COLORS[active % COLORS.length]; ctx.shadowBlur = cell * 0.6;
      ctx.beginPath(); ctx.arc(x, y, cell * (0.12 + 0.02 * Math.sin(t * 10)), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    }
    // pins
    puzzle.pairs.forEach(pr => {
      const col = COLORS[pr.id % COLORS.length], linked = WW.isConnected(st, pr.id);
      [pr.a, pr.b].forEach(c => {
        const [x, y] = ctr(c), r = cell * 0.27 * (active === pr.id ? 1.1 : 1);
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, '#fff'); g.addColorStop(0.25, col); g.addColorStop(1, col);
        ctx.shadowColor = col; ctx.shadowBlur = cell * (linked ? 0.55 : 0.3);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
        if (linked) {
          ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = cell * 0.045;
          ctx.beginPath(); ctx.arc(x, y, r + cell * (0.07 + 0.02 * Math.sin(t * 3)), 0, 7); ctx.stroke();
        }
      });
    });
    // connection ripples
    ripples = ripples.filter(r => t - r.t0 < 0.75);
    ripples.forEach(r => {
      const p = (t - r.t0) / 0.75;
      ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.9; ctx.lineWidth = cell * 0.07 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, cell * (0.3 + 0.9 * p), 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    });
  }
  function loop(ms) { if (!running) return; draw(ms / 1000); raf = requestAnimationFrame(loop); }

  function hud() {
    $('r-lvl').textContent = level;
    const b = A.save.best[level];
    $('r-best').textContent = !daily && b ? '★'.repeat(b) : '';
    const len = WW.wireLength(st);
    $('r-len').textContent = len;
    $('r-len').className = len > puzzle.par ? 'bad' : '';
    $('r-par').textContent = puzzle.par;
    const linked = puzzle.pairs.map(p => WW.isConnected(st, p.id));
    $('r-conn').textContent = linked.filter(Boolean).length + '/' + puzzle.pairs.length;
    [...$('r-dots').children].forEach((d, i) => d.classList.toggle('on', linked[i]));
    $('r-prev').disabled = daily || level <= 1;
    $('r-next').disabled = daily || level >= A.save.level;
  }

  // ---- input ----
  function cellAt(e) {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return -1;
    return Math.floor(y * puzzle.size) * puzzle.size + Math.floor(x * puzzle.size);
  }
  function down(e) {
    FX.unlock(); cv.setPointerCapture(e.pointerId);
    const c = cellAt(e); if (c < 0) return;
    active = WW.begin(st, c);
    if (active >= 0) FX.tick();
    hud();
  }
  function move(e) {
    if (active < 0) return;
    const c = cellAt(e); if (c < 0) return;
    const n = puzzle.size;
    // Walk cell by cell so a fast swipe cannot skip over a neighbour.
    for (let guard = 0; guard < 24; guard++) {
      const p = st.paths[active], cur = p[p.length - 1];
      if (cur === c) break;
      const cr = Math.floor(cur / n), cc = cur % n, tr = Math.floor(c / n), tc = c % n;
      const next = Math.abs(tr - cr) >= Math.abs(tc - cc) ? (cr + Math.sign(tr - cr)) * n + cc : cr * n + cc + Math.sign(tc - cc);
      if (!WW.extend(st, active, next)) break;
    }
    // react to newly completed wires
    puzzle.pairs.forEach(pr => {
      const now = WW.isConnected(st, pr.id);
      if (now && !wasLinked[pr.id]) {
        const t = performance.now() / 1000, col = COLORS[pr.id % COLORS.length];
        [pr.a, pr.b].forEach(cc => { const [x, y] = ctr(cc); ripples.push({ x, y, c: col, t0: t }); });
        FX.link();
      }
      wasLinked[pr.id] = now;
    });
    hud(); checkWin();
  }
  function up() { active = -1; hud(); }

  function checkWin() {
    if (solvedShown || !WW.isSolved(st)) return;
    solvedShown = true; active = -1;
    const s = WW.stars(st), key = WW.dailySeed();
    if (daily) A.save.daily[key] = Math.max(A.save.daily[key] || 0, s);
    else {
      if (!A.save.best[level] || s > A.save.best[level]) A.save.best[level] = s;
      A.save.level = Math.max(A.save.level, level + 1);
    }
    A.persist(); hud();
    A.win({
      title: s === 3 ? 'Perfect routing!' : 'Connected!', stars: s,
      msg: s === 3 ? `All wires linked with ${WW.wireLength(st)} units of wire.`
        : `You used ${WW.wireLength(st)} units of wire. Par is ${puzzle.par}. Shorter wiring earns more stars.`,
      retryLabel: 'Retry', nextLabel: daily ? 'Home' : 'Next level',
      retry: reset, next: () => (daily ? A.show('home') : load(level + 1)),
    });
  }

  return { init, open, close };
})();
