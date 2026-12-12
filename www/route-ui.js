// Route screen: drag wires between matching pins, dive through vias to cross under other wires,
// then race the machine router.
const RouteUI = (function () {
  const COLORS = ['#ff6b8b', '#5eead4', '#fbbf24', '#818cf8', '#fb923c', '#c084fc', '#4ade80', '#e2e8f0', '#38bdf8', '#a3e635'];
  let A, $, cv, ctx, stage, puzzle, st, active = -1, selected = -1, cell = 0, N = 0, level = 1, daily = false;
  let solvedShown = false, raf = 0, running = false, ripples = [], wasLinked = [], curLayer = 0, replay = null, lastWin = null, last = 0;
  let view3d = false, rotateMode = false, tap = null, holdNear = false;
  let eco = false, ecoDone = false, ecoFlash = null, shake = 0, power = null, bursts = [], lastAction = 0, lastCutSay = 0, said = {}, sayT = 0, startT = 0;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  // Your manager: the comedy of a chip deadline
  const BOSS = {
    start: ['Quick one. Should take five minutes.', 'Tape-out is Friday. No pressure.', 'I need this by EOD. (Which EOD? Yes.)', 'Just connect the dots. How hard can it be?',
            'The client loves it already. They haven\u2019t seen it.', 'Make it work. Make it short. Make it yesterday.'],
    layers: ['Use the bottom layer. It\u2019s free! (It is not free.)', 'Vias are cheap. Until the invoice arrives.'],
    first: ['One down. Only {k} to go!', 'Nice. Keep that energy.', 'Great. Now do the rest.'],
    via: ['Ah, vias. Because 2D wasn\u2019t hard enough.', 'A tunnel! Very 3D. Very expensive.'],
    cut: ['Careful. You just ripped up someone\u2019s wire.', 'That wire was working. Past tense.', 'Did you just delete a colleague\u2019s work?'],
    idle: ['Just checking in. Any update?', 'Quick sync? It\u2019ll take two hours.', 'Is it done? Asking for me.', 'No rush. (Rush.)'],
    eco: ['Small change request\u2026 should be trivial.', 'ECO! The memory block moved. Surprise!', 'Marketing wants a block right there. Just there.', 'Quick tweak from the client. Don\u2019t panic.'],
    win3: ['Ship it! I\u2019ll tell the VP it was my idea.', 'Perfect. I knew you could do it. (I didn\u2019t.)', 'Flawless. Please don\u2019t ask for a raise.'],
    win2: ['Good enough. Barely.', 'It works. Mostly. Ship it.'],
    win1: ['It\u2019s\u2026 long. Did the wire get lost?', 'The machine did it shorter. Just saying.'],
    beat: ['You beat the machine?! Don\u2019t tell HR.', 'Better than the tool. I\u2019m putting that in your review.'],
  };
  function say(text, ms) {
    const box = $('r-boss'); if (!box) return;
    $('r-bosstext').textContent = text; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(sayT); sayT = setTimeout(() => box.classList.remove('show'), ms || 4300);
  }
  const cam = { yaw: -0.6, tilt: 1.0, vyaw: 0, drag: null, touched: 0 };

  function init(app) {
    A = app; $ = app.$;
    cv = $('r-board'); ctx = cv.getContext('2d'); stage = $('r-stage');
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    $('r-reset').onclick = () => reset();
    // pointerdown (not click) so a second thumb can press it while the first finger is still dragging
    $('r-via').addEventListener('pointerdown', e => { e.preventDefault(); doVia(); });
    $('r-layer').addEventListener('pointerdown', e => { e.preventDefault(); setLayer(1 - curLayer); FX.tick(); });
    window.addEventListener('keydown', e => { if (running && e.code === 'Space') { e.preventDefault(); doVia(); } });
    $('r-3d').addEventListener('pointerdown', e => { e.preventDefault(); set3D(!view3d, true); FX.tick(); });
    $('r-rotate').addEventListener('pointerdown', e => { e.preventDefault(); rotateMode = !rotateMode; cam.touched = performance.now(); syncButtons(); hud(); FX.tick(); });
    $('r-chip').onclick = () => A.picker({ title: 'Route levels', unlocked: A.save.level, best: A.save.best, current: level, onPick: load });
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);
    window.addEventListener('resize', layout);
  }

  function open(o) {
    daily = !!o.daily;
    level = Math.min(Math.max(1, A.save.level | 0), 9999);
    $('r-chip').style.display = daily ? 'none' : '';
    $('r-sub').textContent = daily ? 'Daily challenge' : 'Beat the machine';
    if (daily) { puzzle = WW.dailyLevel(); reset(); } else load(level);
    running = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { running = false; cancelAnimationFrame(raf); replay = null; $('win').classList.remove('show'); }

  function load(l) {
    level = Math.max(1, Math.min(l, A.save.level));
    puzzle = WW.levelFor(level);
    reset();
  }
  function reset() {
    st = WW.newState(puzzle); N = puzzle.size * puzzle.size;
    active = -1; selected = -1; solvedShown = false; ripples = []; replay = null; curLayer = 0; tap = null; holdNear = false;
    // layered boards open in 3D (you route directly on the stacked layers); big boards default to flat 2D
    const pref = A.save.view;
    view3d = puzzle.layers === 2 && (pref ? pref === '3d' : puzzle.size <= 6); rotateMode = false;
    cam.yaw = -0.6; cam.tilt = 0.95; cam.vyaw = 0; cam.drag = null;
    wasLinked = puzzle.pairs.map(() => false);
    ecoDone = false; ecoFlash = null; shake = 0; power = null; bursts = []; said = {}; lastAction = performance.now(); lastCutSay = 0;
    eco = (daily || level >= 8) && WW.rng((puzzle.seed | 0) + 99)() < 0.75;   // some levels get a surprise change request mid-way
    clearTimeout(startT);
    startT = setTimeout(() => say(puzzle.layers === 2 && !daily && level <= 7 ? pick(BOSS.layers) : pick(BOSS.start)), 450);
    $('r-dots').innerHTML = puzzle.pairs.map(p => `<u style="--c:${COLORS[p.id % COLORS.length]}"></u>`).join('');
    $('win').classList.remove('show');
    syncButtons(); layout(); hud();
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
  const layerOf = n => Math.floor(n / N), cellOf = n => n % N;

  // ---- drawing ----
  function drawLayer(paths, layer, emph) {
    ctx.lineCap = ctx.lineJoin = 'round';
    paths.forEach((p, id) => {
      if (!p.length) return;
      const col = COLORS[id % COLORS.length];
      let run = [];
      const flush = () => {
        if (run.length >= 1) {
          const trace = () => { ctx.beginPath(); run.forEach((c, i) => { const [x, y] = ctr(c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); };
          if (run.length === 1) { const [x, y] = ctr(run[0]); ctx.fillStyle = col; ctx.globalAlpha = emph ? 1 : 0.3; ctx.beginPath(); ctx.arc(x, y, cell * (emph ? 0.15 : 0.08), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
          else if (emph) {
            ctx.shadowColor = col; ctx.shadowBlur = cell * 0.45; ctx.strokeStyle = col; ctx.lineWidth = cell * 0.3; trace();
            ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = cell * 0.07; trace();
          } else { ctx.globalAlpha = 0.3; ctx.strokeStyle = col; ctx.lineWidth = cell * 0.14; trace(); ctx.globalAlpha = 1; }
        }
        run = [];
      };
      p.forEach(n => { if (layerOf(n) === layer) run.push(cellOf(n)); else flush(); });
      flush();
    });
  }

  function draw(t) {
    if (!cell) return;
    if (view3d) return draw3D(t);
    const n = puzzle.size, W = cv.width, two = puzzle.layers === 2;
    ctx.clearRect(0, 0, W, W);
    if (shake > 0) { ctx.save(); ctx.translate((Math.random() - 0.5) * cell * 0.22 * shake, (Math.random() - 0.5) * cell * 0.22 * shake); }
    if (two && curLayer === 1) { ctx.fillStyle = 'rgba(80,110,255,.11)'; ctx.fillRect(0, 0, W, W); }
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    for (let i = 0; i < n * n; i++) { const [x, y] = ctr(i); ctx.beginPath(); ctx.arc(x, y, cell * 0.045, 0, 7); ctx.fill(); }
    st.blocked.forEach(b => {
      const [x, y] = ctr(b), s = cell * 0.8;
      ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = cell * 0.03;
      ctx.beginPath(); ctx.roundRect(x - s / 2, y - s / 2, s, s, cell * 0.16); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.beginPath();
      ctx.moveTo(x - s * 0.22, y - s * 0.22); ctx.lineTo(x + s * 0.22, y + s * 0.22);
      ctx.moveTo(x + s * 0.22, y - s * 0.22); ctx.lineTo(x - s * 0.22, y + s * 0.22); ctx.stroke();
    });

    st.blockedNodes.forEach(nd => {
      const [x, y] = ctr(cellOf(nd)), sz = cell * 0.8, here = !two || layerOf(nd) === curLayer;
      ctx.globalAlpha = here ? 1 : 0.35;
      ctx.fillStyle = 'rgba(255,107,107,.16)'; ctx.strokeStyle = 'rgba(255,107,107,.75)'; ctx.lineWidth = cell * 0.04;
      ctx.beginPath(); ctx.roundRect(x - sz / 2, y - sz / 2, sz, sz, cell * 0.16); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - sz * 0.2, y - sz * 0.2); ctx.lineTo(x + sz * 0.2, y + sz * 0.2); ctx.moveTo(x + sz * 0.2, y - sz * 0.2); ctx.lineTo(x - sz * 0.2, y + sz * 0.2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    if (ecoFlash && t - ecoFlash.t0 < 2.4) {   // the change request lands here
      const [x, y] = ctr(ecoFlash.cell), p = (t - ecoFlash.t0), pulse = 0.5 + 0.5 * Math.sin(p * 9);
      ctx.strokeStyle = `rgba(255,107,107,${0.9 - p / 3})`; ctx.lineWidth = cell * 0.07; ctx.beginPath(); ctx.arc(x, y, cell * (0.5 + 0.12 * pulse), 0, 7); ctx.stroke();
      ctx.font = `800 ${cell * 0.22}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255,140,140,${1 - p / 2.6})`; ctx.fillText(two && layerOf(ecoFlash.node) === 1 ? 'ECO \u00b7 L2' : 'ECO', Math.max(cell * 0.7, Math.min(W - cell * 0.7, x)), Math.max(cell * 0.3, y - cell * 0.62));
    }
    const paths = replay ? replayPaths() : st.paths;
    const connected = paths.map((p, id) => replay ? p.length === puzzle.machine[id].length : WW.isConnected(st, id));
    if (two) drawLayer(paths, 1 - curLayer, false);
    drawLayer(paths, curLayer, true);

    // vias: a ring where a wire passes between layers
    if (two) paths.forEach((p, id) => {
      for (let i = 1; i < p.length; i++) if (layerOf(p[i]) !== layerOf(p[i - 1])) {
        const [x, y] = ctr(cellOf(p[i])), col = COLORS[id % COLORS.length];
        ctx.fillStyle = '#0b1226'; ctx.strokeStyle = '#fff'; ctx.lineWidth = cell * 0.06;
        ctx.beginPath(); ctx.arc(x, y, cell * 0.2, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, cell * 0.09, 0, 7); ctx.fill();
      }
    });
    // glowing head while dragging
    if (active >= 0 && st.paths[active].length && !replay) {
      const tip = st.paths[active][st.paths[active].length - 1], [x, y] = ctr(cellOf(tip));
      ctx.fillStyle = '#fff'; ctx.shadowColor = COLORS[active % COLORS.length]; ctx.shadowBlur = cell * 0.6;
      ctx.beginPath(); ctx.arc(x, y, cell * (0.12 + 0.02 * Math.sin(t * 10)), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    } else if (selected >= 0 && st.paths[selected].length && !replay && two && !WW.isConnected(st, selected)) {
      const tip = st.paths[selected][st.paths[selected].length - 1], [x, y] = ctr(cellOf(tip));
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = cell * 0.05;
      ctx.beginPath(); ctx.arc(x, y, cell * (0.2 + 0.05 * Math.sin(t * 6)), 0, 7); ctx.stroke();
    }
    // pins (on the surface layer; dimmed when looking at the bottom layer)
    ctx.globalAlpha = two && curLayer === 1 ? 0.45 : 1;
    puzzle.pairs.forEach(pr => {
      const col = COLORS[pr.id % COLORS.length], linked = connected[pr.id];
      [pr.a, pr.b].forEach(c => {
        const [x, y] = ctr(c), r = cell * 0.27 * (active === pr.id ? 1.1 : 1);
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, '#fff'); g.addColorStop(0.25, col); g.addColorStop(1, col);
        ctx.shadowColor = col; ctx.shadowBlur = cell * (linked ? 0.55 : 0.3);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
        if (linked) { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = cell * 0.045; ctx.beginPath(); ctx.arc(x, y, r + cell * (0.07 + 0.02 * Math.sin(t * 3)), 0, 7); ctx.stroke(); }
      });
    });
    ctx.globalAlpha = 1;
    bursts = bursts.filter(b => t - b.t0 < 0.8);
    bursts.forEach(b => b.parts.forEach(pt => {
      const age = t - b.t0, d = pt.s * cell * age * 1.5;
      ctx.globalAlpha = Math.max(0, 1 - age / 0.8); ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(b.x + Math.cos(pt.a) * d, b.y + Math.sin(pt.a) * d + age * age * cell * 1.3, cell * 0.055, 0, 7); ctx.fill();
    }));
    ctx.globalAlpha = 1;
    drawPulses(t, nd => ctr(cellOf(nd)), cell, W);
    ripples = ripples.filter(r => t - r.t0 < 0.75);
    ripples.forEach(r => {
      const p = (t - r.t0) / 0.75;
      ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.9; ctx.lineWidth = cell * 0.07 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, cell * (0.3 + 0.9 * p), 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    });
    if (shake > 0) ctx.restore();
  }

  // POWER ON: a signal pulse races down every wire (toXY maps a routing node to the screen, so 2D and 3D share this)
  function drawPulses(t, toXY, unit, W) {
    if (!power || replay) return;
    const age = t - power.t0;
    ctx.fillStyle = `rgba(94,234,212,${0.05 + 0.04 * Math.sin(age * 8)})`; ctx.fillRect(0, 0, W, W);
    puzzle.pairs.forEach((pr, i) => {
      const p = st.paths[pr.id]; if (p.length < 2) return;
      const f = (age - 0.15 - i * 0.14) * 0.85; if (f <= 0) return;
      const pts = p.map(toXY), seg = [0];
      for (let k = 1; k < pts.length; k++) seg.push(seg[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const total = seg[seg.length - 1], at = d => { let k = 1; while (k < seg.length - 1 && seg[k] < d) k++; const u = (d - seg[k - 1]) / Math.max(1e-6, seg[k] - seg[k - 1]); return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * u, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * u]; };
      const head = Math.min(1, f) * total, tail = Math.max(0, head - total * 0.3);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = unit * 0.2; ctx.shadowColor = COLORS[pr.id % COLORS.length]; ctx.shadowBlur = unit * 0.7; ctx.beginPath();
      for (let k = 0; k <= 10; k++) { const q = at(tail + (head - tail) * k / 10); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
      ctx.stroke(); ctx.shadowBlur = 0;
      if (f >= 1 && f < 1.5) { const [x, y] = toXY(pr.b), q = (f - 1) / 0.5; ctx.strokeStyle = `rgba(255,255,255,${1 - q})`; ctx.lineWidth = unit * 0.08; ctx.beginPath(); ctx.arc(x, y, unit * (0.3 + 0.7 * q), 0, 7); ctx.stroke(); }
    });
  }

  // ---- 3D: both layers as stacked boards. You can route directly on them; Rotate spins the chip ----
  function set3D(on, user) {
    if (puzzle.layers < 2 || (on && active >= 0)) return;
    view3d = on; rotateMode = false; cam.drag = null; cam.touched = performance.now(); tap = null;
    if (user) { A.save.view = on ? '3d' : '2d'; A.persist(); }
    syncButtons(); hud();
  }
  function syncButtons() {
    const two = puzzle.layers === 2;
    $('r-3d').style.display = two ? '' : 'none'; $('r-3d').textContent = view3d ? '2D' : '3D';
    $('r-via').style.display = two ? '' : 'none';
    $('r-layer').style.display = two && !view3d ? '' : 'none';
    $('r-rotate').style.display = two && view3d ? '' : 'none';
    $('r-rotate').classList.toggle('violet', rotateMode); $('r-rotate').textContent = rotateMode ? 'Draw' : 'Rotate';
  }
  function proj() {
    const n = puzzle.size, W = cv.width;
    const cyaw = Math.cos(cam.yaw), syaw = Math.sin(cam.yaw), ct = Math.cos(cam.tilt), sn = Math.sin(cam.tilt);
    const D = 3.7, F = W * 1.1, SEP = 0.72, HALF = 0.8, base = (2 * HALF / n) * (F / D);
    const zOf = l => (l === 0 ? SEP / 2 : -SEP / 2);
    const pr = (x, y, z) => {
      const X = x * cyaw - y * syaw, Y = x * syaw + y * cyaw;
      const ys = Y * ct - z * sn, d = Y * sn + z * ct, sc = F / (D - d);
      return [W / 2 + X * sc, W / 2 + ys * sc + W * 0.03, sc / (F / D)];
    };
    const wc = c => [((c % n) + 0.5) / n * 2 * HALF - HALF, (Math.floor(c / n) + 0.5) / n * 2 * HALF - HALF];
    const nodeXY = nd => { const [x, y] = wc(cellOf(nd)); return pr(x, y, zOf(layerOf(nd))); };
    return { n, W, base, HALF, zOf, pr, wc, nodeXY };
  }
  // where a wire's tip could dive to (the same cell on the other layer), or null when a via is not possible there
  function diveNode(id) {
    const p = st.paths[id]; if (puzzle.layers < 2 || !p.length || WW.isConnected(st, id)) return null;
    const tip = p[p.length - 1], tc = cellOf(tip), other = (1 - layerOf(tip)) * N + tc;
    if (puzzle.pinAt.has(tc) || st.blocked.has(tc) || st.blockedNodes.has(other)) return null;
    return { node: other, undo: p.length > 1 && p[p.length - 2] === other };
  }
  function draw3D(t) {
    const P = proj(), n = P.n, W = P.W, base = P.base, HALF = P.HALF, zOf = P.zOf, pr = P.pr, wc = P.wc;
    ctx.clearRect(0, 0, W, W);
    if (shake > 0) { ctx.save(); ctx.translate((Math.random() - 0.5) * base * 0.22 * shake, (Math.random() - 0.5) * base * 0.22 * shake); }
    const paths = replay ? replayPaths() : st.paths;
    const tint = [[94, 234, 212], [129, 140, 248]], labels = [];
    ctx.lineCap = ctx.lineJoin = 'round';

    const plane = l => {
      const z = zOf(l), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => pr(a * 0.96, b * 0.96, z));
      ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      ctx.fillStyle = `rgba(${tint[l]},${l === 0 ? 0.08 : 0.15})`; ctx.fill();
      ctx.strokeStyle = `rgba(${tint[l]},.6)`; ctx.lineWidth = base * 0.05; ctx.stroke();
      for (let c = 0; c < n * n; c++) { const [x, y] = wc(c), p = pr(x, y, z); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(p[0], p[1], base * 0.04 * p[2], 0, 7); ctx.fill(); }
      st.blocked.forEach(b => {
        const [x, y] = wc(b), h = HALF / n * 0.78;
        const bq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c2]) => pr(x + a * h, y + c2 * h, z));
        ctx.beginPath(); bq.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill();
      });
      labels.push([l, l === 0 ? pr(0, -1.12, z) : pr(0, 1.12, z)]);
    };
    const ecoBlocks = l => st.blockedNodes.forEach(nd => {
      if (layerOf(nd) !== l) return;
      const [x, y] = wc(cellOf(nd)), h = HALF / n * 0.78, z = zOf(l);
      const bq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c2]) => pr(x + a * h, y + c2 * h, z));
      ctx.beginPath(); bq.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      ctx.fillStyle = 'rgba(255,107,107,.35)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,107,107,.9)'; ctx.lineWidth = base * 0.04; ctx.stroke();
    });
    const wires = l => {
      const z = zOf(l);
      paths.forEach((p, id) => {
        const col = COLORS[id % COLORS.length]; let run = [];
        const flush = () => {
          if (run.length >= 2) {
            const trace = () => { ctx.beginPath(); run.forEach((c, i) => { const [x, y] = wc(c), q = pr(x, y, z); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); };
            ctx.shadowColor = col; ctx.shadowBlur = base * 0.4; ctx.strokeStyle = col; ctx.lineWidth = base * 0.26; trace();
            ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = base * 0.06; trace();
          }
          run = [];
        };
        p.forEach(nd => { if (layerOf(nd) === l) run.push(cellOf(nd)); else flush(); });
        flush();
      });
    };
    // far board first, then posts, then the near board over them
    plane(1); ecoBlocks(1); wires(1);
    // pin shafts (pins run through both layers) and vias (a wire diving from one layer to the other)
    puzzle.pairs.forEach(pr2 => [pr2.a, pr2.b].forEach(c => {
      const [x, y] = wc(c), a = pr(x, y, zOf(0)), b = pr(x, y, zOf(1));
      ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = base * 0.08; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }));
    paths.forEach((p, id) => {
      for (let i = 1; i < p.length; i++) if (layerOf(p[i]) !== layerOf(p[i - 1])) {
        const [x, y] = wc(cellOf(p[i])), a = pr(x, y, zOf(0)), b = pr(x, y, zOf(1)), col = COLORS[id % COLORS.length];
        ctx.shadowColor = col; ctx.shadowBlur = base * 0.35; ctx.strokeStyle = col; ctx.lineWidth = base * 0.2;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.shadowBlur = 0;
        [a, b].forEach(q => { ctx.fillStyle = '#0b1226'; ctx.strokeStyle = '#fff'; ctx.lineWidth = base * 0.05; ctx.beginPath(); ctx.arc(q[0], q[1], base * 0.17 * q[2], 0, 7); ctx.fill(); ctx.stroke(); });
      }
    });
    plane(0); ecoBlocks(0); wires(0);
    puzzle.pairs.forEach(pr2 => {
      const col = COLORS[pr2.id % COLORS.length];
      [pr2.a, pr2.b].forEach(c => {
        const [x, y] = wc(c), p = pr(x, y, zOf(0)), r = base * 0.27 * p[2];
        const g = ctx.createRadialGradient(p[0] - r * 0.35, p[1] - r * 0.4, r * 0.1, p[0], p[1], r);
        g.addColorStop(0, '#fff'); g.addColorStop(0.25, col); g.addColorStop(1, col);
        ctx.shadowColor = col; ctx.shadowBlur = base * 0.3; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
        const done = replay ? paths[pr2.id].length === puzzle.machine[pr2.id].length : WW.isConnected(st, pr2.id);
        if (done) { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = base * 0.045; ctx.beginPath(); ctx.arc(p[0], p[1], r + base * 0.08 * p[2], 0, 7); ctx.stroke(); }
      });
    });
    // the wire you are drawing: glowing head, a dashed post to the layer below/above, and a handle to tap
    if (!replay && !power) {
      if (active >= 0 && st.paths[active].length) {
        const q = P.nodeXY(st.paths[active][st.paths[active].length - 1]);
        ctx.fillStyle = '#fff'; ctx.shadowColor = COLORS[active % COLORS.length]; ctx.shadowBlur = base * 0.6;
        ctx.beginPath(); ctx.arc(q[0], q[1], base * q[2] * (0.13 + 0.02 * Math.sin(t * 10)), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      }
      const sid = active >= 0 ? active : selected, dv = sid >= 0 ? diveNode(sid) : null;
      if (dv) {
        const tipNode = st.paths[sid][st.paths[sid].length - 1], a = P.nodeXY(tipNode), b = P.nodeXY(dv.node), pulse = 0.5 + 0.5 * Math.sin(t * 5);
        ctx.setLineDash([base * 0.1, base * 0.1]); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = base * 0.05;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(255,255,255,${0.6 + 0.4 * pulse})`; ctx.lineWidth = base * 0.05;
        ctx.beginPath(); ctx.arc(a[0], a[1], base * a[2] * (0.24 + 0.05 * pulse), 0, 7); ctx.stroke();
        const down = layerOf(dv.node) === 1, r2 = base * b[2] * 0.3;
        ctx.fillStyle = 'rgba(8,12,30,.92)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = base * 0.05;
        ctx.beginPath(); ctx.arc(b[0], b[1], r2, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath();   // arrow: down = dive, up = surface/undo
        const dy = down ? 1 : -1; ctx.moveTo(b[0] - r2 * 0.45, b[1] - dy * r2 * 0.25); ctx.lineTo(b[0] + r2 * 0.45, b[1] - dy * r2 * 0.25); ctx.lineTo(b[0], b[1] + dy * r2 * 0.5); ctx.closePath(); ctx.fill();
        ctx.font = `800 ${base * 0.24}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff'; ctx.fillText(dv.undo ? 'UNDO' : down ? 'DIVE' : 'SURFACE', b[0] + r2 * 1.25, b[1]);
      }
    }
    // effects on top of the boards
    if (ecoFlash && t - ecoFlash.t0 < 2.4) {
      const q = P.nodeXY(ecoFlash.node), p = t - ecoFlash.t0, pulse = 0.5 + 0.5 * Math.sin(p * 9), u = base * q[2];
      ctx.strokeStyle = `rgba(255,107,107,${0.9 - p / 3})`; ctx.lineWidth = base * 0.07; ctx.beginPath(); ctx.arc(q[0], q[1], u * (0.5 + 0.12 * pulse), 0, 7); ctx.stroke();
      ctx.font = `800 ${base * 0.24}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255,140,140,${1 - p / 2.6})`; ctx.fillText(layerOf(ecoFlash.node) === 1 ? 'ECO \u00b7 L2' : 'ECO', Math.max(base * 0.7, Math.min(W - base * 0.7, q[0])), Math.max(base * 0.3, q[1] - u * 0.7));
    }
    bursts = bursts.filter(b => t - b.t0 < 0.8);
    bursts.forEach(b => { const q = P.nodeXY(b.cell); b.parts.forEach(pt => { const age = t - b.t0, d = pt.s * base * age * 1.5;
      ctx.globalAlpha = Math.max(0, 1 - age / 0.8); ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(q[0] + Math.cos(pt.a) * d, q[1] + Math.sin(pt.a) * d + age * age * base * 1.3, base * 0.055, 0, 7); ctx.fill(); }); });
    ctx.globalAlpha = 1;
    drawPulses(t, nd => P.nodeXY(nd), base, W);
    ripples = ripples.filter(r => t - r.t0 < 0.75);
    ripples.forEach(r => { const q = P.nodeXY(r.cell), p = (t - r.t0) / 0.75; ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.9; ctx.lineWidth = base * 0.07 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(q[0], q[1], base * q[2] * (0.3 + 0.9 * p), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; });
    // board names on small pills, drawn last so wires never hide them
    ctx.font = `800 ${base * 0.28}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    labels.forEach(([l, p]) => {
      const text = l === 0 ? 'LAYER 1 \u00b7 TOP' : 'LAYER 2 \u00b7 BOTTOM', w = ctx.measureText(text).width + base * 0.4, h = base * 0.46;
      ctx.fillStyle = 'rgba(8,12,30,.85)'; ctx.beginPath(); ctx.roundRect(p[0] - w / 2, p[1] - h / 2, w, h, h / 2); ctx.fill();
      ctx.fillStyle = `rgba(${tint[l]},1)`; ctx.fillText(text, p[0], p[1] + 1);
    });
    if (shake > 0) ctx.restore();
  }

  // the machine's wiring, revealed node by node
  function replayPaths() {
    let budget = Math.floor(replay.shown);
    return puzzle.machine.map(p => { const k = Math.max(0, Math.min(p.length, budget)); budget -= p.length; return p.slice(0, k); });
  }
  function loop(ms) {
    if (!running) return;
    const t = ms / 1000, dt = last ? Math.min(0.05, t - last) : 0.016; last = t;
    shake = Math.max(0, shake - dt * 2.2);
    if (!solvedShown && !replay && !rotateMode && performance.now() - lastAction > 17000) { lastAction = performance.now(); say(pick(BOSS.idle)); }
    if (view3d && rotateMode && !cam.drag) {   // in Rotate mode: coast after a flick, then drift slowly when left alone
      cam.yaw += cam.vyaw * dt; cam.vyaw *= Math.pow(0.04, dt);
      if (!FX.reduced && performance.now() - cam.touched > 2500) cam.yaw += 0.22 * dt;
    }
    if (replay) {
      const total = puzzle.machine.reduce((s, p) => s + p.length, 0);
      replay.shown += dt * 26;
      if (replay.shown >= total + 26 * 1.3) { replay = null; hud(); if (lastWin) A.win(Object.assign({}, lastWin, { quiet: true })); }
    }
    draw(t); raf = requestAnimationFrame(loop);
  }

  function setLayer(l) { curLayer = l; hud(); }
  function hud() {
    $('r-lvl').textContent = level;
    const b = A.save.best[level];
    $('r-best').textContent = !daily && b ? '★'.repeat(b) : '';
    const cost = WW.cost(st);
    $('r-len').textContent = cost;
    $('r-len').className = cost > puzzle.par ? 'bad' : (WW.isSolved(st) ? 'good' : '');
    $('r-par').textContent = puzzle.par;
    const linked = puzzle.pairs.map(p => WW.isConnected(st, p.id));
    $('r-conn').textContent = linked.filter(Boolean).length + '/' + puzzle.pairs.length;
    [...$('r-dots').children].forEach((d, i) => d.classList.toggle('on', linked[i]));
    $('r-layer').textContent = 'Layer ' + (curLayer + 1);
    const two = puzzle.layers === 2;
    $('r-sub').textContent = replay ? 'The machine\u2019s routing' : view3d ? (rotateMode ? '3D \u00b7 rotating' : '3D routing') : two ? (daily ? 'Daily \u00b7 ' : '') + (curLayer === 0 ? 'Layer 1 \u00b7 top' : 'Layer 2 \u00b7 bottom') : daily ? 'Daily challenge' : 'Beat the machine';
    let tip = 'Drag from a pin to its partner';
    if (puzzle.layers === 2) tip = level === 6 && !daily ? 'Pins block each other on one layer. Tap VIA to dive under a wire (costs 2).'
      : 'Tap VIA while dragging to switch layers. A via costs 2.';
    if (view3d) tip = rotateMode ? 'Drag to rotate the chip. Tap Draw to go back to routing.'
      : level === 6 && !daily ? 'Pins block each other on one layer. Tap the glowing tip to dive to the layer below (costs 2).'
      : 'Drag from a pin. Tap the glowing tip to dive to the other layer. A via costs 2.';
    $('r-tip').textContent = tip;
  }
  function flashTip(msg) { $('r-tip').textContent = msg; setTimeout(() => { if (running) hud(); }, 2200); }

  // Switch the selected wire's tip to the other layer (or undo a via it just made).
  function doVia() {
    if (!puzzle || puzzle.layers < 2 || replay || solvedShown) return;
    const id = active >= 0 ? active : selected;
    if (id >= 0 && st.paths[id].length && !WW.isConnected(st, id)) {
      const tip = st.paths[id][st.paths[id].length - 1], tl = layerOf(tip);
      if (WW.extend(st, id, (1 - tl) * N + cellOf(tip))) { curLayer = 1 - tl; if (view3d && active >= 0) holdNear = true; FX.flip(); hud(); if (!said.via) { said.via = 1; say(pick(BOSS.via)); } return; }
      FX.nope(); flashTip('No via here. Pins and blocked cells cannot hold one.'); return;
    }
    setLayer(1 - curLayer); FX.tick();
  }

  // A change request lands mid-level. It blocks one routing node (a cell on ONE layer) that the machine's own
  // routing does not use, so the level stays solvable and par stays fair. It may cut a wire you already drew.
  function triggerEco() {
    ecoDone = true;
    const used = new Set(); puzzle.machine.forEach(p => p.forEach(nd => used.add(nd)));
    const cands = [];
    for (let l = 0; l < puzzle.layers; l++) for (let c = 0; c < N; c++) {
      const nd = l * N + c;
      if (used.has(nd) || puzzle.pinAt.has(c) || st.blocked.has(c) || st.blockedNodes.has(nd)) continue;
      cands.push(nd);
    }
    if (!cands.length) return;
    const hit = cands.filter(nd => st.paths.some(p => p.includes(nd))), pool = hit.length ? hit : cands;
    const node = pool[Math.floor(WW.rng((puzzle.seed | 0) + 7)() * pool.length)];
    st.blockedNodes.add(node);
    st.paths.forEach((p, id) => { const i = p.indexOf(node); if (i >= 0) st.paths[id] = p.slice(0, i); });
    puzzle.pairs.forEach(pr => { wasLinked[pr.id] = WW.isConnected(st, pr.id); });
    ecoFlash = { node, cell: cellOf(node), t0: performance.now() / 1000 };
    if (active < 0 && puzzle.layers === 2) curLayer = layerOf(node);   // show the player where it landed
    shake = 1; FX.nope(); say(pick(BOSS.eco), 5200); hud();
  }

  // ---- input ----
  function cellAt(e) {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return -1;
    return Math.floor(y * puzzle.size) * puzzle.size + Math.floor(x * puzzle.size);
  }
  function down(e) {
    FX.unlock(); lastAction = performance.now();
    if (view3d && rotateMode) { cv.setPointerCapture(e.pointerId); cam.drag = { x: e.clientX, y: e.clientY, t: performance.now() }; cam.vyaw = 0; cam.touched = performance.now(); return; }
    if (replay || solvedShown) return;
    if (view3d) return down3(e);
    cv.setPointerCapture(e.pointerId);
    const c = cellAt(e); if (c < 0) return;
    active = WW.begin(st, c, curLayer);
    if (active >= 0) { selected = active; const p = st.paths[active]; curLayer = layerOf(p[p.length - 1]); FX.tick(); }
    hud();
  }

  // a step of routing finished: update layer view, links, sparks, manager lines, ECO, win
  function afterStep(lensBefore) {
    const p = active >= 0 ? st.paths[active] : []; if (p.length) curLayer = layerOf(p[p.length - 1]);
    const linkedNow = puzzle.pairs.filter(pr => WW.isConnected(st, pr.id)).length;
    puzzle.pairs.forEach(pr => {
      const now = WW.isConnected(st, pr.id);
      if (now && !wasLinked[pr.id]) {
        const t = performance.now() / 1000, col = COLORS[pr.id % COLORS.length];
        [pr.a, pr.b].forEach(cc => {
          const [x, y] = ctr(cc); ripples.push({ x, y, c: col, t0: t, cell: cc });
          bursts.push({ x, y, c: col, t0: t, cell: cc, parts: Array.from({ length: 9 }, () => ({ a: Math.random() * 6.283, s: 0.7 + Math.random() * 1.3 })) });
        });
        FX.note(linkedNow - 1);   // each wire you link plays the next note up the scale
        if (linkedNow === 1 && !said.first && linkedNow < puzzle.pairs.length) { said.first = 1; say(pick(BOSS.first).replace('{k}', puzzle.pairs.length - 1)); }
      }
      wasLinked[pr.id] = now;
    });
    if (st.paths.some((q, id) => id !== active && q.length < lensBefore[id]) && performance.now() - lastCutSay > 7000) { lastCutSay = performance.now(); say(pick(BOSS.cut)); }
    if (eco && !ecoDone && linkedNow >= Math.ceil(puzzle.pairs.length / 2) && linkedNow < puzzle.pairs.length) triggerEco();
    hud(); checkWin();
  }

  function move(e) {
    if (view3d && rotateMode) {
      if (!cam.drag) return;
      const dx = e.clientX - cam.drag.x, dy = e.clientY - cam.drag.y, now = performance.now(), dt = Math.max(8, now - cam.drag.t) / 1000;
      cam.yaw += dx * 0.009; cam.tilt = Math.max(0.08, Math.min(1.45, cam.tilt + dy * 0.006));
      cam.vyaw = Math.max(-6, Math.min(6, (dx * 0.009) / dt)); cam.drag = { x: e.clientX, y: e.clientY, t: now }; cam.touched = now; return;
    }
    if (view3d) return move3(e);
    if (active < 0) return;
    const c = cellAt(e); if (c < 0) return;
    const n = puzzle.size, lensBefore = st.paths.map(p => p.length); lastAction = performance.now();
    for (let guard = 0; guard < 24; guard++) {   // walk cell by cell so a fast swipe cannot skip a neighbour
      const p = st.paths[active], tip = p[p.length - 1], tl = layerOf(tip), cur = cellOf(tip);
      if (cur === c) break;
      const cr = Math.floor(cur / n), cc = cur % n, tr = Math.floor(c / n), tc = c % n;
      const next = Math.abs(tr - cr) >= Math.abs(tc - cc) ? (cr + Math.sign(tr - cr)) * n + cc : cr * n + cc + Math.sign(tc - cc);
      if (!WW.extend(st, active, tl * N + next)) break;
    }
    afterStep(lensBefore);
  }
  function up() {
    if (view3d && rotateMode) { cam.drag = null; cam.touched = performance.now(); return; }
    if (view3d) return up3();
    active = -1; hud();
  }

  // ---- routing on the 3D view: nodes are picked by where they appear on screen ----
  const fingerPx = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
  function down3(e) {
    cv.setPointerCapture(e.pointerId);
    holdNear = false;
    const P = proj(), [fx, fy] = fingerPx(e), R = P.base * 0.55, near = nd => { const q = P.nodeXY(nd); return Math.hypot(fx - q[0], fy - q[1]) / q[2]; };
    tap = null;
    if (selected >= 0 && st.paths[selected].length && !WW.isConnected(st, selected)) {
      const tip = st.paths[selected][st.paths[selected].length - 1], dv = diveNode(selected);
      if (dv && near(dv.node) < R * 0.9) { tap = { x: fx, y: fy, t: performance.now(), marker: true }; return; }   // the dive handle: a tap dives
      if (near(tip) < R) tap = { x: fx, y: fy, t: performance.now() };                                          // the tip: a tap dives, a drag continues
    }
    let best = null, bd = 1e9;
    puzzle.pairs.forEach(pr => [pr.a, pr.b].forEach(c => { const d = near(c); if (d < bd) { bd = d; best = { cell: c, layer: 0 }; } }));
    st.paths.forEach(p => p.forEach(nd => { const d = near(nd); if (d < bd) { bd = d; best = { cell: cellOf(nd), layer: layerOf(nd) }; } }));
    if (!best || bd >= R) { tap = null; return; }
    active = WW.begin(st, best.cell, best.layer);
    if (active >= 0) { selected = active; FX.tick(); } else tap = null;
    hud();
  }
  function move3(e) {
    const P = proj(), [fx, fy] = fingerPx(e);
    if (tap && Math.hypot(fx - tap.x, fy - tap.y) > P.base * 0.3) tap = null;   // moved: it is a drag, not a tap
    if (active < 0) return;
    lastAction = performance.now();
    if (holdNear) {   // a dive just moved the tip to the other layer; ignore the finger until it gets there (else it would undo the via)
      const tq = P.nodeXY(st.paths[active][st.paths[active].length - 1]);
      if (Math.hypot(fx - tq[0], fy - tq[1]) / tq[2] < P.base * 0.5) holdNear = false; else return;
    }
    const n = puzzle.size, lensBefore = st.paths.map(p => p.length);
    for (let guard = 0; guard < 8; guard++) {
      const p = st.paths[active], tip = p[p.length - 1], tl = layerOf(tip), tc = cellOf(tip), r = Math.floor(tc / n), c = tc % n, cands = [];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => { const nr = r + dr, nc = c + dc; if (nr >= 0 && nc >= 0 && nr < n && nc < n) cands.push(tl * N + nr * n + nc); });
      // no via here on purpose: dragging past a neighbour on the way to the other layer would be ambiguous, so diving is a deliberate tap
      if (p.length > 1) cands.push(p[p.length - 2]);                                       // dragging back retracts (also undoes a via)
      const dist = nd => { const q = P.nodeXY(nd); return Math.hypot(fx - q[0], fy - q[1]) / q[2]; }, tipD = dist(tip);
      const ranked = [...new Set(cands)].map(nd => [dist(nd), nd]).sort((a, b) => a[0] - b[0]);
      let moved = false;
      for (const [d, nd] of ranked) { if (d >= P.base * 0.62 || d >= tipD * 0.95) break; if (WW.extend(st, active, nd)) { moved = true; break; } }
      if (!moved) break;
    }
    afterStep(lensBefore);
  }
  function up3() {
    const wasTap = tap && performance.now() - tap.t < 650; tap = null; active = -1; holdNear = false;
    if (wasTap) doVia();
    hud();
  }

  function checkWin() {
    if (solvedShown || !WW.isSolved(st)) return;
    solvedShown = true; active = -1;
    const s = WW.stars(st), cost = WW.cost(st), par = puzzle.par, key = WW.dailySeed();
    const beat = cost < par, matched = cost === par;
    if (daily) A.save.daily[key] = Math.max(A.save.daily[key] || 0, s);
    else {
      if (!A.save.best[level] || s > A.save.best[level]) A.save.best[level] = s;
      A.save.level = Math.max(A.save.level, level + 1);
    }
    if (beat) A.save.beats = (A.save.beats | 0) + 1;
    A.persist(); hud();
    power = { t0: performance.now() / 1000 };
    puzzle.pairs.forEach((pr, i) => setTimeout(() => FX.note(i + 2), 150 + i * 140));
    const verdict = pick(beat ? BOSS.beat : s === 3 ? BOSS.win3 : s === 2 ? BOSS.win2 : BOSS.win1);
    const star = '★'.repeat(s) + '☆'.repeat(3 - s);
    lastWin = {
      title: beat ? 'You beat the machine!' : matched ? 'You matched the machine!' : 'Connected!', stars: s,
      msg: beat ? `Your wiring cost ${cost}. The machine router needed ${par}.`
        : matched ? `Same cost as the machine router: ${cost}. Can you find something even shorter?`
        : `Your wiring cost ${cost}. The machine router managed ${par}. Match it for 3 stars.`,
      quote: `\u201c${verdict}\u201d \u2014 your manager`, delay: 1500 + puzzle.pairs.length * 120,
      retryLabel: 'Retry', nextLabel: daily ? 'Home' : 'Next level',
      retry: reset, next: () => (daily ? A.show('home') : load(level + 1)),
      extra: { label: 'Watch the machine', fn: () => { replay = { shown: 0 }; $('win').classList.remove('show'); hud(); } },
      share: `Wire Weaver ${daily ? 'Daily ' + key : 'Route L' + level}: ${cost} vs machine ${par} ${star}\n${location.href.split('#')[0]}`,
    };
    A.win(lastWin);
  }

  return { init, open, close, debug: () => ({ st, puzzle, curLayer, N, view3d, rotateMode, cam,
    screen: nd => { const q = proj().nodeXY(nd), r = cv.getBoundingClientRect(), k = r.width / cv.width; return [r.left + q[0] * k, r.top + q[1] * k]; } }) };
})();
