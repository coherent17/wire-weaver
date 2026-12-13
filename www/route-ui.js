// Route screen: drag wires between matching pins, dive through vias to cross under other wires,
// then race the machine router.
const RouteUI = (function () {
  const COLORS = ['#ff6b8b', '#5eead4', '#fbbf24', '#818cf8', '#fb923c', '#c084fc', '#4ade80', '#e2e8f0', '#38bdf8', '#a3e635'];
  let A, $, cv, ctx, stage, puzzle, st, active = -1, selected = -1, cell = 0, N = 0, level = 1, daily = false;
  let solvedShown = false, raf = 0, running = false, ripples = [], wasLinked = [], nextLayer = 0, tint = 0, blockedFlash = null, replay = null, lastWin = null, last = 0, duel = null, demo = null, reviewing = false;
  let view3d = false, rotateMode = false, lastPt = null, prefer3d = false, lock = [], holdT = 0, holdPt = null, holdDone = false, useOff = false, rawNow = null;   // lock[id]: wire held on the bottom layer because the player chose Bottom
  let eco = false, ecoDone = false, ecoFlash = null, shake = 0, power = null, bursts = [], lastAction = 0, lastCutSay = 0, said = {}, sayT = 0, startT = 0;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  // Short plain messages in the coaching line. No characters: only things the player actually needs to know.
  let noticeUntil = 0;   // a notice stays up for its full time even if the screen refreshes
  const say = (text, ms) => flashTip(text, ms);
  // ---- race + hints ----
  let rush = null;
  let raceT0 = 0, raceLost = false, hinted = false, hintShow = null, raceText = '';
  const RACE = [null, { name: 'Relaxed', a: 12, b: 1.4 }, { name: 'Fair', a: 8, b: 0.9 }, { name: 'Fast', a: 5, b: 0.55 }];
  const raceMode = () => (duel || replay || rush ? 0 : (A.save.race | 0));
  const raceBudget = () => { const r = RACE[raceMode()]; return r ? r.a + puzzle.par * r.b : 0; };   // seconds the machine takes to draw its whole routing
  const raceP = () => (raceT0 ? Math.min(1.5, (performance.now() - raceT0) / 1000 / raceBudget()) : 0);
  const hintsLeft = () => (A.save.hints == null ? 3 : A.save.hints);
  const startRace = () => { if (!missionT0 && !solvedShown) missionT0 = performance.now(); if (raceMode() && !raceT0 && !solvedShown) { raceT0 = performance.now(); raceLost = false; } };
  // Bonus goal (one optional goal per level from level 3). Every goal is built from the machine's own routing, so it is always achievable.
  let mission = null, missionT0 = 0, missionTold = false;
  const wireLen = p => Math.max(0, p.length - 1);
  const divesOf = p => { let n = 0; for (let i = 1; i < p.length; i++) if (Math.floor(p[i] / N) !== Math.floor(p[i - 1] / N)) n++; return n; };
  const colorName = id => ['Pink', 'Teal', 'Yellow', 'Blue', 'Orange', 'Purple', 'Green', 'White', 'Sky', 'Lime'][id % 10];
  function pickMission() {
    if (duel || rush || daily || level < 3 || !puzzle.machine || !puzzle.machine.length) return null;
    const opts = [];
    if (puzzle.layers === 2) {
      let dv = puzzle.machine.reduce((a, p) => a + divesOf(p), 0);
      if (puzzle.dragPlan && puzzle.dragPlan.length) dv = Math.max(dv, WW.replayPlan(puzzle, puzzle.dragPlan).paths.reduce((a, p) => a + divesOf(p), 0));   // reachable by dragging alone
      opts.push({ k: 'dives', max: dv });
    }
    opts.push({ k: 'speed', secs: Math.round(10 + puzzle.par * 0.8) });
    let best = null; const m = puzzle.machine;
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) {
      const d = Math.abs(wireLen(m[i]) - wireLen(m[j]));
      if (d <= 1 && wireLen(m[i]) >= 3 && (!best || d < best.tol)) best = { k: 'match', a: i, b: j, tol: d };
    }
    if (best) opts.push(best);
    return opts[level % opts.length];
  }
  function missionState() {   // { text, ok (met so far / at the end), bad (can no longer be met) }
    if (!mission) return null;
    if (mission.k === 'dives') {
      const n = st.paths.reduce((a, p) => a + divesOf(p), 0), m = mission.max;
      return { text: m === 0 ? `Bonus: no dives (${n ? 'you dived' : 'none yet'})` : `Bonus: at most ${m} dive${m > 1 ? 's' : ''} (${n} so far)`, ok: n <= m, bad: n > m };
    }
    if (mission.k === 'speed') {
      const t = missionT0 ? (performance.now() - missionT0) / 1000 : 0;
      return { text: `Bonus: finish in ${mission.secs}s` + (missionT0 ? ` (${Math.min(999, Math.floor(t))}s)` : ''), ok: t <= mission.secs, bad: t > mission.secs };
    }
    const la = wireLen(st.paths[mission.a]), lb = wireLen(st.paths[mission.b]), c = (a, b) => Math.abs(a - b) <= mission.tol;
    return { text: `Bonus: ${colorName(mission.a)} & ${colorName(mission.b)} ${mission.tol ? 'within 1 step' : 'same length'}` + (la || lb ? ` \u00b7 ${la} vs ${lb}` : ''), ok: c(la, lb), bad: false };
  }
  function missionTick() {
    const el = $('r-mission'), ms = missionState();
    el.style.display = ms && !reviewing ? '' : 'none';
    if (ms) { el.textContent = ms.text; el.className = 'mission' + (ms.bad ? ' bad' : ''); }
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
    $('r-race').onclick = () => { if (duel || replay) return; A.save.race = ((A.save.race | 0) + 1) % 4; A.persist(); FX.tick(); reset(); };
    $('r-hint').onclick = () => useHint();
    // pointerdown (not click) so a second thumb can press it while the first finger is still dragging
    // the layer panel (pointerdown, so a second thumb can use it while the first finger is still dragging)
    [$('r-up'), $('r-down')].forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); chooseLayer(+b.dataset.l); }));
    window.addEventListener('keydown', e => { if (running && e.code === 'Space') { e.preventDefault(); chooseLayer(1 - layerNow()); } });
    $('r-3d').addEventListener('pointerdown', e => { e.preventDefault(); set3D(!view3d, true); FX.tick(); });
    $('r-pad').querySelectorAll('button').forEach(b => {   // arrows: one cell per tap, repeating while held
      let t1 = 0, t2 = 0; const stop = () => { clearTimeout(t1); clearInterval(t2); b.classList.remove('held'); };
      b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); b.classList.add('held'); stepArrow(b.dataset.d); t1 = setTimeout(() => { t2 = setInterval(() => stepArrow(b.dataset.d), 150); }, 380); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => b.addEventListener(n, stop));
    });
    $('r-result').addEventListener('pointerdown', e => { e.preventDefault(); if (lastWin) A.win(Object.assign({}, lastWin, { quiet: true, delay: 80 })); });
    $('r-nextrev').addEventListener('pointerdown', e => { e.preventDefault(); if (lastWin && lastWin.next) lastWin.next(); });
    $('r-rotate').addEventListener('pointerdown', e => { e.preventDefault(); rotateMode = !rotateMode; cam.touched = performance.now(); syncButtons(); hud(); FX.tick(); });
    $('r-chip').onclick = () => A.picker({ title: 'Route levels', unlocked: A.save.level, best: A.save.best, current: level, onPick: load });
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);
    window.addEventListener('resize', layout);
  }

  function open(o) {
    duel = o.duel || null; rush = null;
    daily = duel ? duel.token[0] === 'D' : !!o.daily;
    level = Math.min(Math.max(1, A.save.level | 0), 9999);
    const today = String(WW.dailySeed()); if (A.save.hintDay !== today) { A.save.hintDay = today; A.save.hints = Math.max(hintsLeft(), 2); A.persist(); }   // free hints top up to 2 every day
    $('r-chip').style.display = daily || duel || o.rush ? 'none' : '';
    $('r-sub').textContent = daily ? 'Daily' : '';
    if (duel) { level = daily ? 0 : +duel.token.slice(1); puzzle = duel.puzzle; reset(); if (o.watch) replay = { shown: 0, paths: duel.paths, label: duel.name }; }
    else if (daily) { puzzle = WW.dailyLevel(); reset(); } else if (o.rush) startRush(); else load(level);
    running = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { rush = null; running = false; cancelAnimationFrame(raf); replay = null; if (duel) { duel = null; Duel.clear(); } $('win').classList.remove('show'); A.stats && A.stats.leave('route'); }

  // ---- Rush: five small boards back to back; points for tidy wiring plus a speed bonus ----
  function startRush() {
    const pool = []; for (let l = 1; l <= 40; l++) if (WW.levelFor(l).size <= 5) pool.push(l);
    const levels = []; while (levels.length < 5 && pool.length) levels.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    levels.sort((a, b) => a - b);
    rush = { levels, i: 0, total: 0, t0: performance.now(), t1: performance.now() };
    loadRush();
  }
  function loadRush() { level = rush.levels[rush.i]; puzzle = WW.levelFor(level); reset(); rush.t1 = performance.now(); say(`Board ${rush.i + 1} of ${rush.levels.length}. Go!`, 1500); }
  function rushWin() {
    const tok = rush, cost = WW.cost(st), secs = (performance.now() - rush.t1) / 1000;
    const pts = Math.round(100 * Math.min(1.2, puzzle.par / cost)) + Math.max(0, Math.round(40 - secs * 2));
    rush.total += pts; power = { t0: performance.now() / 1000 }; FX.note(2 + rush.i);
    say(`+${pts} points  (${cost} wire, machine ${puzzle.par}, ${secs.toFixed(0)}s)`, 1500);
    rush.i++; hud();
    if (rush.i >= rush.levels.length) setTimeout(() => { if (rush === tok) rushEnd(); }, 1300);
    else setTimeout(() => { if (rush === tok) loadRush(); }, 1400);
  }
  function rushEnd() {
    const total = rush.total, secs = Math.round((performance.now() - rush.t0) / 1000), prev = A.save.rushBest | 0, newBest = total > prev, stars = total >= 520 ? 3 : total >= 400 ? 2 : 1;
    if (newBest) A.save.rushBest = total; A.persist();
    const text = `Wire Weaver Rush: ${total} points in ${secs}s ${'\u2605'.repeat(stars)}\nCan you beat it?\n${location.href.split('#')[0]}`;
    A.win({ title: newBest && prev ? 'New best!' : 'Rush complete!', stars, msg: `${total} points in ${secs} seconds.` + (prev && !newBest ? ` Your best is ${prev}.` : ''), delay: 300,
      retryLabel: 'Home', retry: () => A.show('home'), nextLabel: 'Rush again', next: () => A.show('route', { rush: true }), share: text, shareLabel: 'Share score' });
  }
  function load(l) {
    level = Math.max(1, Math.min(l, A.save.level));
    puzzle = WW.levelFor(level);
    reset();
  }
  function reset() {
    st = WW.newState(puzzle); N = puzzle.size * puzzle.size;
    active = -1; selected = -1; solvedShown = false; reviewing = false; ripples = []; replay = null; lastWin = null; nextLayer = 0; tint = 0; blockedFlash = null; lock = puzzle.pairs.map(() => false);
    // layered boards open in 3D (you route directly on the stacked layers); big boards default to flat 2D
    view3d = puzzle.layers === 2 && (prefer3d || (A.save.viewV === 2 && A.save.view === '3d')); rotateMode = false;   // 3D is opt-in: tilted cells are only 14-27 px apart on a phone
    cam.yaw = -0.6; cam.tilt = 0.95; cam.vyaw = 0; cam.drag = null;
    wasLinked = puzzle.pairs.map(() => false);
    raceT0 = 0; raceLost = false; hinted = false; hintShow = null; missionT0 = 0; mission = pickMission(); missionTold = false;
    ecoDone = false; ecoFlash = null; shake = 0; power = null; bursts = []; said = {}; lastAction = performance.now(); lastCutSay = 0;
    eco = !duel && !rush && (daily || level >= 8) && WW.rng((puzzle.seed | 0) + 99)() < 0.75;   // never in a duel: both players must face the same board   // some levels get a surprise change request mid-way
    ecoFlash = null; if (eco) placeBlock();   // the extra block is on the board from the start, never dropped in mid-run
    clearTimeout(startT);
    startT = setTimeout(() => {
      const seen = A.save.demoSeen = A.save.demoSeen || {};
      if (puzzle.blocked.length && !seen.blocked) { seen.blocked = 1; A.persist(); say('Striped blocks are in the way. No wire can pass through them.', 6000); return; }
      if (mission && !(A.save.demoSeen || {}).mission) { (A.save.demoSeen = A.save.demoSeen || {}).mission = 1; A.persist(); say('New: levels now have a Bonus goal in the yellow bar. Meet it to earn a badge. It never changes your stars.', 7000); return; }
      if (st.blockedNodes.size) say(puzzle.layers === 2 ? 'One spot is blocked on one layer. Plan around it.' : 'One spot is blocked. Plan around it.', 4500);
    }, 450);
    $('r-dots').innerHTML = puzzle.pairs.map(p => `<u style="--c:${COLORS[p.id % COLORS.length]}"></u>`).join('');
    $('win').classList.remove('show');
    demo = demoFor();
    syncButtons(); layout(); hud();
    if (A.stats) A.stats.start('route', duel ? 'duel' : daily ? 'daily' : level);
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
  // The layer the player is working on: the tip of the wire they touched last (so automatic tunnels show up live),
  // otherwise the layer chosen for the next wire.
  function layerNow() {
    const sid = active >= 0 ? active : selected;
    if (sid >= 0 && st.paths[sid].length && !WW.isConnected(st, sid)) return layerOf(st.paths[sid][st.paths[sid].length - 1]);
    return nextLayer;
  }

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
            if (layer === 1) { ctx.globalAlpha = 0.32; ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = cell * 0.5; trace(); ctx.globalAlpha = 1; }   // violet halo: this wire is under
            ctx.shadowColor = col; ctx.shadowBlur = cell * 0.45; ctx.strokeStyle = col; ctx.lineWidth = cell * 0.34; trace();
            ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = cell * 0.07; trace();
          } else { ctx.globalAlpha = 0.6; ctx.strokeStyle = col; ctx.lineWidth = cell * 0.15; ctx.setLineDash([cell * 0.2, cell * 0.14]); trace(); ctx.setLineDash([]); ctx.globalAlpha = 1; }   // tunnels run dashed underneath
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
    const n = puzzle.size, W = cv.width, two = puzzle.layers === 2, vl = two ? layerNow() : 0;
    ctx.clearRect(0, 0, W, W);
    if (shake > 0) { ctx.save(); ctx.translate((Math.random() - 0.5) * cell * 0.22 * shake, (Math.random() - 0.5) * cell * 0.22 * shake); }
    if (two && tint > 0.01) { ctx.fillStyle = `rgba(120,100,255,${0.15 * tint})`; ctx.fillRect(0, 0, W, W); }   // the whole board tints violet while you are on the bottom layer
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    for (let i = 0; i < n * n; i++) { const [x, y] = ctr(i); ctx.beginPath(); ctx.arc(x, y, cell * 0.045, 0, 7); ctx.fill(); }
    st.blocked.forEach(b => {   // a keep-out block: dark slab with amber hazard stripes (no X: that reads as a close button)
      const [x, y] = ctr(b), s = cell * 0.8, h = s / 2;
      ctx.save(); ctx.beginPath(); ctx.roundRect(x - h, y - h, s, s, cell * 0.16); ctx.clip();
      ctx.fillStyle = 'rgba(8,12,28,.9)'; ctx.fillRect(x - h, y - h, s, s);
      ctx.strokeStyle = 'rgba(251,191,36,.3)'; ctx.lineWidth = cell * 0.07;
      for (let k = -s; k < s * 2; k += cell * 0.2) { ctx.beginPath(); ctx.moveTo(x - h + k, y + h); ctx.lineTo(x - h + k + s, y - h); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(251,191,36,.5)'; ctx.lineWidth = cell * 0.035; ctx.beginPath(); ctx.roundRect(x - h, y - h, s, s, cell * 0.16); ctx.stroke();
    });

    st.blockedNodes.forEach(nd => {
      const [x, y] = ctr(cellOf(nd)), sz = cell * 0.8, here = !two || layerOf(nd) === vl;
      ctx.globalAlpha = here ? 1 : 0.35;
      ctx.fillStyle = 'rgba(255,107,107,.16)'; ctx.strokeStyle = 'rgba(255,107,107,.75)'; ctx.lineWidth = cell * 0.04;
      ctx.beginPath(); ctx.roundRect(x - sz / 2, y - sz / 2, sz, sz, cell * 0.16); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - sz * 0.2, y - sz * 0.2); ctx.lineTo(x + sz * 0.2, y + sz * 0.2); ctx.moveTo(x + sz * 0.2, y - sz * 0.2); ctx.lineTo(x - sz * 0.2, y + sz * 0.2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    if (ecoFlash && t - ecoFlash.t0 < 4) {   // the change request lands here
      const [x, y] = ctr(ecoFlash.cell), p = (t - ecoFlash.t0), pulse = 0.5 + 0.5 * Math.sin(p * 9);
      ctx.strokeStyle = `rgba(255,107,107,${Math.max(0, Math.min(0.9, (4 - p) / 2))})`; ctx.lineWidth = cell * 0.07; ctx.beginPath(); ctx.arc(x, y, cell * (0.5 + 0.12 * pulse), 0, 7); ctx.stroke();
      ctx.font = `800 ${cell * 0.22}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255,140,140,${Math.max(0, Math.min(1, 4 - p))})`; ctx.fillText(ecoLabel(), Math.max(ctx.measureText(ecoLabel()).width / 2 + 6, Math.min(W - ctx.measureText(ecoLabel()).width / 2 - 6, x)), Math.max(cell * 0.3, y - cell * 0.62));
    }
    if (blockedFlash && t - blockedFlash.t0 < 1.3) {   // the cell that stopped a layer change
      const [x, y] = ctr(blockedFlash.cell), p = (t - blockedFlash.t0) / 1.3;
      ctx.strokeStyle = `rgba(251,191,36,${1 - p})`; ctx.lineWidth = cell * 0.07; ctx.beginPath(); ctx.arc(x, y, cell * (0.3 + 0.45 * p), 0, 7); ctx.stroke();
    }
    const paths = replay ? replayPaths() : st.paths;
    const connected = paths.map((p, id) => replay ? p.length === replaySrc()[id].length : WW.isConnected(st, id));
    if (two) drawLayer(paths, 1 - vl, false);
    drawLayer(paths, vl, true);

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
    ctx.globalAlpha = two && vl === 1 ? 0.45 : 1;
    puzzle.pairs.forEach(pr => {
      const col = COLORS[pr.id % COLORS.length], linked = connected[pr.id];
      [pr.a, pr.b].forEach(c => {
        const [x, y] = ctr(c), r = cell * 0.31 * (active === pr.id ? 1.1 : 1);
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
    drawGhost(nd => ctr(cellOf(nd)), cell);
    drawHold(t, nd => ctr(cellOf(nd)), cell);
    drawDemo(t, c => ctr(c), cell);
    if (shake > 0) ctx.restore();
    drawLoupe();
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
    view3d = on; rotateMode = false; cam.drag = null; cam.touched = performance.now();
    prefer3d = on;   // remembered for this visit only
    syncButtons(); hud();
  }
  function syncButtons() {
    const two = puzzle.layers === 2;
    $('r-3d').style.display = two ? '' : 'none'; $('r-3d').textContent = view3d ? '2D' : '3D';
    $('r-elev').style.display = two || reviewing ? '' : 'none';
    $('r-pad').style.display = two && view3d && !reviewing ? '' : 'none';
    $('r-up').style.display = $('r-down').style.display = reviewing ? 'none' : '';
    $('r-result').style.display = $('r-nextrev').style.display = reviewing ? '' : 'none';
    $('r-rotate').style.display = two && view3d ? '' : 'none';
    $('r-rotate').classList.toggle('on', rotateMode); $('r-rotate').textContent = rotateMode ? 'Draw' : 'Rotate';
  }
  // Arrow pad (3D): moves the selected wire's tip one cell in the direction the arrow points ON SCREEN, however the chip is rotated.
  function stepArrow(dir) {
    if (!view3d || replay || solvedShown || reviewing) return;
    const id = active >= 0 ? active : selected;
    startRace();
    if (id < 0 || !st.paths[id].length) { FX.nope(); flashTip('Tap a pin first, then use the arrows.', 2200); return; }
    const n = puzzle.size, P = proj(), p = st.paths[id], tc = cellOf(p[p.length - 1]), [wx, wy] = P.wc(tc), z = P.zOf(layerOf(p[p.length - 1])), s = 2 * P.HALF / n;
    const o = P.pr(wx, wy, z), vec = (dx, dy) => { const q = P.pr(wx + dx, wy + dy, z); return [q[0] - o[0], q[1] - o[1]]; };
    const want = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }[dir];
    const cands = [[1, 0, vec(s, 0)], [-1, 0, vec(-s, 0)], [0, 1, vec(0, s)], [0, -1, vec(0, -s)]];   // board step (dcol, drow) and where it points on screen
    let best = null, bs = -2;
    cands.forEach(([dc, dr, v]) => { const sc = (v[0] * want[0] + v[1] * want[1]) / (Math.hypot(v[0], v[1]) || 1); if (sc > bs) { bs = sc; best = [dc, dr]; } });
    const col = tc % n + best[0], row = Math.floor(tc / n) + best[1];
    if (col < 0 || row < 0 || col >= n || row >= n) { FX.tick(); return; }
    const lensBefore = st.paths.map(q => q.length), viasBefore = WW.viaCount(st), prev = active; lastAction = performance.now(); active = id; selected = id;
    const ok = WW.drag(st, id, row * n + col, { stay: lock[id] });
    if (!ok) { FX.nope(); blockedFlash = { cell: row * n + col, t0: performance.now() / 1000 }; }
    afterStep(lensBefore, viasBefore); if (!solvedShown) active = prev;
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
    // inverse of pr for a point known to lie on the plane at height z: where on the board is this screen pixel?
    const unproject = (sx, sy, z) => {
      const c0 = W / 2 + W * 0.03, sc = (F + sn * (sy - c0) / ct) / (D - z / ct);
      const X = (sx - W / 2) / sc, Y = ((sy - c0) / sc + z * sn) / ct;
      return [X * cyaw + Y * syaw, -X * syaw + Y * cyaw];
    };
    return { n, W, base, HALF, zOf, pr, wc, nodeXY, unproject };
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
        ctx.fillStyle = 'rgba(251,191,36,.32)'; ctx.fill(); ctx.strokeStyle = 'rgba(251,191,36,.7)'; ctx.lineWidth = base * 0.03; ctx.stroke();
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
        const done = replay ? paths[pr2.id].length === replaySrc()[pr2.id].length : WW.isConnected(st, pr2.id);
        if (done) { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = base * 0.045; ctx.beginPath(); ctx.arc(p[0], p[1], r + base * 0.08 * p[2], 0, 7); ctx.stroke(); }
      });
    });
    // glowing head on the wire you are drawing
    const gid = active >= 0 ? active : (selected >= 0 && !reviewing && !WW.isConnected(st, selected) ? selected : -1);
    if (!replay && !power && gid >= 0 && st.paths[gid].length) {
      const q = P.nodeXY(st.paths[gid][st.paths[gid].length - 1]);
      ctx.fillStyle = '#fff'; ctx.shadowColor = COLORS[gid % COLORS.length]; ctx.shadowBlur = base * 0.6;
      ctx.beginPath(); ctx.arc(q[0], q[1], base * q[2] * (0.13 + 0.02 * Math.sin(t * 10)), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      if (layerOf(st.paths[gid][st.paths[gid].length - 1]) === 1) { const tx = 'UNDER', w = ctx.measureText(tx).width; ctx.font = `800 ${base * 0.24}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const ww = ctx.measureText(tx).width + base * 0.3; ctx.fillStyle = 'rgba(167,139,250,.95)'; ctx.beginPath(); ctx.roundRect(q[0] + base * 0.2, q[1] - base * 0.45, ww, base * 0.36, base * 0.18); ctx.fill(); ctx.fillStyle = '#1a1040'; ctx.fillText(tx, q[0] + base * 0.35, q[1] - base * 0.27); }
    }
    // effects on top of the boards
    if (ecoFlash && t - ecoFlash.t0 < 4) {
      const q = P.nodeXY(ecoFlash.node), p = t - ecoFlash.t0, pulse = 0.5 + 0.5 * Math.sin(p * 9), u = base * q[2];
      ctx.strokeStyle = `rgba(255,107,107,${Math.max(0, Math.min(0.9, (4 - p) / 2))})`; ctx.lineWidth = base * 0.07; ctx.beginPath(); ctx.arc(q[0], q[1], u * (0.5 + 0.12 * pulse), 0, 7); ctx.stroke();
      ctx.font = `800 ${base * 0.24}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255,140,140,${Math.max(0, Math.min(1, 4 - p))})`; ctx.fillText(ecoLabel(), Math.max(ctx.measureText(ecoLabel()).width / 2 + 6, Math.min(W - ctx.measureText(ecoLabel()).width / 2 - 6, q[0])), Math.max(base * 0.3, q[1] - u * 0.7));
    }
    bursts = bursts.filter(b => t - b.t0 < 0.8);
    bursts.forEach(b => { const q = P.nodeXY(b.cell); b.parts.forEach(pt => { const age = t - b.t0, d = pt.s * base * age * 1.5;
      ctx.globalAlpha = Math.max(0, 1 - age / 0.8); ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(q[0] + Math.cos(pt.a) * d, q[1] + Math.sin(pt.a) * d + age * age * base * 1.3, base * 0.055, 0, 7); ctx.fill(); }); });
    ctx.globalAlpha = 1;
    drawPulses(t, nd => P.nodeXY(nd), base, W);
    ripples = ripples.filter(r => t - r.t0 < 0.75);
    ripples.forEach(r => { const q = P.nodeXY(r.cell), p = (t - r.t0) / 0.75; ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.9; ctx.lineWidth = base * 0.07 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(q[0], q[1], base * q[2] * (0.3 + 0.9 * p), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; });
    drawGhost(nd => P.nodeXY(nd), base);
    drawHold(t, nd => P.nodeXY(nd), base);
    drawDemo(t, c => P.nodeXY(c), base); drawLoupe();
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
  const replaySrc = () => (replay && replay.paths) || puzzle.machine;
  function replayPaths() {
    let budget = Math.floor(replay.shown);
    return replaySrc().map(p => { const k = Math.max(0, Math.min(p.length, budget)); budget -= p.length; return p.slice(0, k); });
  }
  function loop(ms) {
    if (!running) return;
    const t = ms / 1000, dt = last ? Math.min(0.05, t - last) : 0.016; last = t;
    shake = Math.max(0, shake - dt * 2.2);
    if (puzzle && puzzle.layers === 2 && st) tint += ((layerNow() === 1 ? 1 : 0) - tint) * (1 - Math.exp(-dt * 9));
    if (view3d && rotateMode && !cam.drag) {   // in Rotate mode: coast after a flick, then drift slowly when left alone
      cam.yaw += cam.vyaw * dt; cam.vyaw *= Math.pow(0.04, dt);
      if (!FX.reduced && performance.now() - cam.touched > 2500) cam.yaw += 0.22 * dt;
    }
    if (replay) {
      const total = replaySrc().reduce((s, p) => s + p.length, 0);
      replay.shown += dt * 26;
      if (replay.shown >= total + 26 * 1.3) { replay = null; hud(); if (lastWin) A.win(Object.assign({}, lastWin, { quiet: true })); }
    }
    raceTick();
    if (mission && mission.k === 'speed' && missionT0 && !solvedShown) missionTick();
    draw(t); raf = requestAnimationFrame(loop);
  }

  function raceTick() {
    const m = raceMode(), btn = $('r-race');
    $('r-tools').style.display = duel || rush ? 'none' : '';
    let txt, w = 0;
    if (!m) txt = 'Race the machine?  Tap to try';
    else if (!raceT0) txt = `Race (${RACE[m].name}): starts when you touch the board`;
    else {
      const p = raceP(); w = Math.min(1, p) * 100;
      if (!solvedShown && !raceLost && p >= 1) { raceLost = true; FX.nope(); say('The machine finished first. Keep going for your stars!', 3200); }
      txt = solvedShown ? (raceLost ? 'The machine won this race' : 'You won the race!') : raceLost ? 'The machine finished first' : `Machine ${Math.round(w)}% done`;
    }
    if (txt !== raceText) { raceText = txt; $('r-race-t').textContent = txt; }
    $('r-race-f').style.width = w + '%'; btn.classList.toggle('on', !!m); btn.classList.toggle('lost', !!m && raceLost);
  }
  function useHint() {
    if (!puzzle || replay || solvedShown || reviewing || duel || rush) return;
    if (hintsLeft() <= 0) {
      if (window.Ads && Ads.canReward()) Ads.rewarded(ok => { if (ok) { A.save.hints = hintsLeft() + 2; A.persist(); say('+2 hints. Tap Hint again.', 2400); hud(); } else say('No ad available right now. Try again soon.', 2400); });
      else say('Out of hints. You get free ones every day.', 2800);
      return;
    }
    const id = puzzle.pairs.map(q => q.id).find(i => !WW.isConnected(st, i));
    if (id == null) return;
    A.save.hints = hintsLeft() - 1; A.persist(); hinted = true; hintShow = { id, t0: performance.now() };
    say('Hint: here is the machine\u2019s route for one wire. (This level can earn 2 stars max.)', 3600); FX.tick(); hud();
  }
  // the machine's ghost routing (race) and the hint route, drawn under everything else
  function drawGhost(xy, unit) {
    const line = (path, col, w, alpha, dash) => {
      const pts = path.map(xy).filter((q, i, a) => i === 0 || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.5);
      if (pts.length < 2) return pts[0] || null;
      ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = unit * w; if (dash) ctx.setLineDash([unit * 0.18, unit * 0.16]);
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => ctx.lineTo(q[0], q[1])); ctx.stroke(); ctx.restore(); return pts[pts.length - 1];
    };
    if (raceMode() && raceT0 && !replay) {
      let budget = Math.floor((solvedShown ? 0 : Math.min(1, raceP())) * puzzle.machine.reduce((s, p) => s + p.length, 0)); if (solvedShown) budget = 0;
      puzzle.machine.forEach((p, id) => { const k = Math.max(0, Math.min(p.length, budget)); budget -= p.length; if (k > 1) { const tip = line(p.slice(0, k), COLORS[id % COLORS.length], 0.13, 0.5, true); if (tip && k < p.length) { ctx.save(); ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(tip[0], tip[1], unit * 0.11, 0, 7); ctx.fill(); ctx.restore(); } } });
    }
    if (hintShow) {
      const age = (performance.now() - hintShow.t0) / 1000;
      if (age > 4) hintShow = null; else line(puzzle.machine[hintShow.id], COLORS[hintShow.id % COLORS.length], 0.2, Math.min(1, (4 - age)) * (0.55 + 0.25 * Math.sin(age * 8)), false);
    }
  }

  function hud() {
    missionTick();
    $('r-hint-n').textContent = hintsLeft();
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
    const two = puzzle.layers === 2;
    $('r-sub').textContent = rush ? `Rush ${Math.min(rush.i + 1, rush.levels.length)}/${rush.levels.length} \u00b7 ${rush.total} pts` : replay ? (replay.label ? replay.label + '\u2019s routing' : 'The machine\u2019s routing') : duel ? 'Duel vs ' + duel.name + ' \u00b7 ' + duel.cost : view3d ? (rotateMode ? '3D \u00b7 rotating' : '3D routing') : two ? (daily ? 'Daily \u00b7 ' : '') + (layerNow() === 0 ? 'Top layer' : 'Bottom layer') : daily ? 'Daily' : '';
    let tip = 'Drag from a pin to its partner.';
    if (puzzle.layers === 2) tip = level === 6 && !duel && !daily ? 'Drag across the other wire. Yours tunnels under it.' : 'Drag across a wire to tunnel under it.';
    if (puzzle.layers === 2 && active >= 0 && !replay) tip = 'Hold still to dive down or come back up.';
    if (view3d && !reviewing && !replay && active < 0 && puzzle.layers === 2) tip = selected >= 0 && !WW.isConnected(st, selected) ? 'Use the arrows to move the wire.' : 'Tap a pin, then use the arrows.';
    if (view3d && rotateMode) tip = 'Drag to spin the chip.';
    if (demo) tip = level === 1 ? 'Watch the hand, then drag from a pin to its partner.' : 'Watch the hand: drag across the other wire.';
    if (puzzle.layers === 2) {   // the layer panel mirrors where the wire is, including automatic tunnels
      const ln = layerNow(), sid = active >= 0 ? active : selected, held = sid >= 0 && lock[sid] && ln === 1;
      $('r-up').classList.toggle('on', ln === 0); $('r-down').classList.toggle('on', ln === 1);
      $('r-up').querySelector('small').textContent = ln === 1 ? 'tap to go up' : 'wire is here';
      $('r-down').querySelector('small').textContent = held ? 'held down' : ln === 1 ? 'wire is here' : 'tap to go down';
      $('r-elev').style.visibility = replay ? 'hidden' : '';
    }
    if (reviewing) tip = puzzle.layers === 2 ? (view3d ? 'Reviewing your wiring. Tap Rotate to look around.' : 'Reviewing your wiring. Tap 3D to see both layers.') : 'Reviewing your wiring.';
    if (performance.now() >= noticeUntil) $('r-tip').textContent = tip;
  }
  function flashTip(msg, ms) { $('r-tip').textContent = msg; noticeUntil = performance.now() + (ms || 2600); clearTimeout(sayT); sayT = setTimeout(() => { if (running) hud(); }, (ms || 2600) + 20); }

  // The layer panel. Tap Top (go up) or Bottom (go down): the wire you are drawing moves there through a via at its tip
  // and stays there until you choose again. With no wire selected it picks the layer the next wire starts on.
  // Normal play never needs it: dragging across a wire tunnels automatically.
  function chooseLayer(l) {
    if (!puzzle || puzzle.layers < 2 || replay || solvedShown) return;
    const id = active >= 0 ? active : selected;
    if (id >= 0 && st.paths[id].length && !WW.isConnected(st, id)) {
      const p = st.paths[id], tip = p[p.length - 1], tl = layerOf(tip), tc = cellOf(tip);
      if (tl === l) { lock[id] = l === 1; FX.tick(); hud(); return; }                  // already there: just hold / release
      const target = l * N + tc;
      // never cut someone else's wire just to change layer: the spot must be free (or be this wire's own via, which undoes it)
      if ((p.includes(target) || WW.openNode(st, target, id)) && WW.extend(st, id, target)) { lock[id] = l === 1; FX.flip(); hud(); return; }
      FX.nope(); blockedFlash = { cell: tc, t0: performance.now() / 1000 };
      flashTip(l === 0 ? 'Can\u2019t go up here: the top layer is taken. Move a bit further.' : 'Can\u2019t go down here: the bottom layer is taken. Move a bit further.');
      const btn = $(l === 0 ? 'r-up' : 'r-down'); btn.classList.remove('hint'); void btn.offsetWidth; btn.classList.add('hint');
      return;
    }
    nextLayer = l; FX.tick(); hud();
  }

  // Some levels carry one extra blocked spot (a cell on ONE layer). It is placed when the level loads, so the player sees it
  // before drawing anything. It avoids every node the machine's routing and the drag-only solution use, so the level stays
  // solvable and par stays fair.
  const ecoLabel = () => ecoFlash && layerOf(ecoFlash.node) === 1 && puzzle.layers === 2 ? 'BLOCKED UNDER' : 'BLOCKED';
  function placeBlock() {
    const used = new Set(); puzzle.machine.forEach(p => p.forEach(nd => used.add(nd)));
    if (puzzle.dragPlan && puzzle.dragPlan.length) WW.replayPlan(puzzle, puzzle.dragPlan).paths.forEach(p => p.forEach(nd => used.add(nd)));
    const cands = [];
    for (let l = 0; l < puzzle.layers; l++) for (let c = 0; c < N; c++) {
      const nd = l * N + c;
      if (used.has(nd) || puzzle.pinAt.has(c) || st.blocked.has(c) || st.blockedNodes.has(nd)) continue;
      cands.push(nd);
    }
    if (!cands.length) return;
    const node = cands[Math.floor(WW.rng((puzzle.seed | 0) + 7)() * cands.length)];
    st.blockedNodes.add(node);
    ecoFlash = { node, cell: cellOf(node), t0: performance.now() / 1000 + 0.3 };
  }

  // A ghost hand performs the first drag(s) on the opening levels and loops until the player touches the board.
  function demoFor() {
    const seen = A.save.demoSeen = A.save.demoSeen || {};
    if (duel || daily || seen[level]) return null;
    const cells = m => m.map(n => n % N).filter((c, i, a) => i === 0 || c !== a[i - 1]);
    const t0 = performance.now() / 1000;
    if (level === 1) return { segs: [{ id: 0, cells: cells(puzzle.machine[0]) }], t0 };
    if (level === 6) return { segs: [{ id: 0, cells: [4, 5, 6, 7] }, { id: 1, cells: [2, 6, 10, 14] }], t0 };   // the second drag crosses the first
    return null;
  }
  function drawDemo(t, xy, unit) {
    if (!demo || solvedShown || active >= 0 || replay || power) return;
    const per = 0.42, pause = 0.8, segT = demo.segs.map(s => (s.cells.length - 1) * per), total = segT.reduce((a, b) => a + b + pause, 0) + 0.9;
    let tt = (t - demo.t0) % total; if (tt < 0) tt += total;
    let acc = 0, finger = null;
    ctx.lineCap = ctx.lineJoin = 'round';
    demo.segs.forEach((s, i) => {
      const pts = s.cells.map(xy), local = tt - acc;
      if (local >= 0) {
        const upto = local >= segT[i] ? pts.length - 1 : local / per, kk = Math.floor(upto);
        let end = pts[kk]; if (kk < pts.length - 1) { const f = upto - kk, nx = pts[kk + 1]; end = [pts[kk][0] + (nx[0] - pts[kk][0]) * f, pts[kk][1] + (nx[1] - pts[kk][1]) * f]; }
        ctx.globalAlpha = local >= segT[i] ? 0.35 : 0.6; ctx.strokeStyle = COLORS[s.id % COLORS.length]; ctx.lineWidth = unit * 0.26;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let j = 1; j <= kk; j++) ctx.lineTo(pts[j][0], pts[j][1]); ctx.lineTo(end[0], end[1]); ctx.stroke(); ctx.globalAlpha = 1;
        if (local < segT[i]) finger = end;
      }
      acc += segT[i] + pause;
    });
    if (finger) {
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.shadowColor = '#fff'; ctx.shadowBlur = unit * 0.4; ctx.beginPath(); ctx.arc(finger[0], finger[1], unit * 0.2, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = unit * 0.05; ctx.beginPath(); ctx.arc(finger[0], finger[1], unit * (0.32 + 0.04 * Math.sin(t * 8)), 0, 7); ctx.stroke();
    }
  }

  // One-finger layer change: hold still on the wire's tip and it dives (or comes back up). A ring fills to show it is coming.
  const HOLD_SHOW = 180, HOLD_FIRE = 600;
  function drawHold(t, xy, unit) {
    if (active < 0 || replay || power || solvedShown || puzzle.layers < 2 || !holdT || holdDone) return;
    const p = st.paths[active]; if (!p.length || WW.isConnected(st, active)) return;
    const age = performance.now() - holdT;
    if (age >= HOLD_FIRE) { holdDone = true; chooseLayer(1 - layerNow()); return; }
    if (age < HOLD_SHOW) return;
    const q = xy(p[p.length - 1]), k = (age - HOLD_SHOW) / (HOLD_FIRE - HOLD_SHOW), r = unit * 0.5 * (q[2] || 1);
    ctx.strokeStyle = layerNow() === 0 ? '#a78bfa' : '#5eead4'; ctx.lineWidth = unit * 0.1; ctx.lineCap = 'round'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.arc(q[0], q[1], r, -Math.PI / 2, -Math.PI / 2 + k * 6.283); ctx.stroke(); ctx.globalAlpha = 1;
  }

  // ---- input ----
  // Everything below works in canvas pixels, for both the flat and the 3D view.
  function fingerCanvas(ev) { const q = cv.getBoundingClientRect(), k = cv.width / q.width; return [(ev.clientX - q.left) * k, (ev.clientY - q.top) * k]; }
  function cellAtCanvas(x, y) {
    const n = puzzle.size;
    if (view3d) {   // the finger touches the TOP board, so unproject onto it (the wire tunnels below by itself)
      const P = proj(), [wx, wy] = P.unproject(x, y, P.zOf(0));
      const col = Math.floor((wx + P.HALF) / (2 * P.HALF) * n), row = Math.floor((wy + P.HALF) / (2 * P.HALF) * n);
      return col < 0 || row < 0 || col >= n || row >= n ? -1 : row * n + col;
    }
    const col = Math.floor(x / cell), row = Math.floor(y / cell);
    return x < 0 || y < 0 || col >= n || row >= n ? -1 : row * n + col;
  }
  // where a cell sits under the finger (the top board), and how many pixels one cell is there
  function centerCanvas(c) {
    if (!view3d) { const [x, y] = ctr(c); return [x, y, cell]; }
    const P = proj(), [wx, wy] = P.wc(c), q = P.pr(wx, wy, P.zOf(0));
    return [q[0], q[1], P.base * q[2]];
  }
  const touchCell = e => { const [x, y] = fingerCanvas(e); return cellAtCanvas(x, y); };

  function down(e) {
    FX.unlock(); lastAction = performance.now();
    if (demo && !replay) { demo = null; (A.save.demoSeen = A.save.demoSeen || {})[level] = 1; A.persist(); hud(); }   // the hand has done its job
    if (view3d && rotateMode) { cv.setPointerCapture(e.pointerId); cam.drag = { x: e.clientX, y: e.clientY, t: performance.now() }; cam.vyaw = 0; cam.touched = performance.now(); return; }
    if (replay || solvedShown) return;
    startRace();
    cv.setPointerCapture(e.pointerId);
    lastPt = fingerCanvas(e); rawNow = lastPt; useOff = e.pointerType === 'touch' || e.pointerType === 'pen'; holdPt = lastPt; holdT = performance.now(); holdDone = false;
    const c = touchCell(e); if (c < 0) return;
    active = WW.begin(st, c);          // a pin, or any wire passing through this cell on either layer
    if (active >= 0) {
      selected = active; FX.tick();
      const p = st.paths[active];
      if (p.length === 1) {                                   // a fresh wire starts at its pin; Bottom chosen first = dive right there
        lock[active] = false;
        if (puzzle.layers === 2 && nextLayer === 1 && WW.extend(st, active, N + cellOf(p[0]))) lock[active] = true;
      }
      nextLayer = 0;
    }
    hud();
  }

  // a step of routing finished: links, sparks, notices, the dropped block, win
  function afterStep(lensBefore, viasBefore) {
    if (active >= 0 && lock[active]) { const p = st.paths[active]; if (p.length && layerOf(p[p.length - 1]) === 0) lock[active] = false; }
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
        if (linkedNow < puzzle.pairs.length && puzzle.machine && puzzle.machine[pr.id]) {   // live score against the machine, wire by wire
          const netCost = q => q.reduce((s, nd, i) => s + (i === 0 ? 0 : (nd % N === q[i - 1] % N ? WW.VIA : 1)), 0), mine = netCost(st.paths[pr.id]), theirs = netCost(puzzle.machine[pr.id]), d = mine - theirs;
          say(d < 0 ? `Linked! ${-d} less wire than the machine used.` : d === 0 ? 'Linked! Same wire as the machine.' : `Linked! ${d} more wire than the machine used.`, 2200);
        }
      }
      wasLinked[pr.id] = now;
    });
    if (WW.viaCount(st) > viasBefore) FX.flip();   // it just tunnelled
    if (st.paths.some((q, id) => id !== active && q.length < lensBefore[id]) && performance.now() - lastCutSay > 7000) { lastCutSay = performance.now(); say('That crossing cut another wire. Draw it again.', 3200); }
    hud(); checkWin();
  }

  function move(e) {
    if (view3d && rotateMode) {
      if (!cam.drag) return;
      const dx = e.clientX - cam.drag.x, dy = e.clientY - cam.drag.y, now = performance.now(), dt = Math.max(8, now - cam.drag.t) / 1000;
      // turntable feel: the near edge of the chip follows the finger sideways, and dragging down tips the chip toward top-down
      cam.yaw -= dx * 0.009; cam.tilt = Math.max(0.08, Math.min(1.45, cam.tilt - dy * 0.006));
      cam.vyaw = Math.max(-6, Math.min(6, -(dx * 0.009) / dt)); cam.drag = { x: e.clientX, y: e.clientY, t: now }; cam.touched = now; return;
    }
    if (active < 0) return;
    const lensBefore = st.paths.map(p => p.length), viasBefore = WW.viaCount(st); lastAction = performance.now();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;   // the browser may batch several finger samples into one event
    for (const ev of (evs && evs.length ? evs : [e])) { const [x, y] = leadPoint(fingerCanvas(ev)); followFinger(x, y); }
    if (lastPt && holdPt && Math.hypot(lastPt[0] - holdPt[0], lastPt[1] - holdPt[1]) > cell * 0.45) { holdPt = lastPt; holdT = performance.now(); holdDone = false; }   // moved: restart the hold timer
    afterStep(lensBefore, viasBefore);
  }

  // The wire follows the line the finger actually travelled, sampled finely so nothing is skipped, one cell at a time.
  // It never completes a route by itself: if the finger gets far from the tip (a lag spike, a jump), the wire waits
  // until the finger is back near it, and it grows at most 3 cells per touch sample.
  const LEASH = 2.3;   // in cells
  function followFinger(x, y) {
    const from = lastPt || [x, y]; lastPt = [x, y];
    const n = puzzle.size, tipOf = () => { const p = st.paths[active]; return cellOf(p[p.length - 1]); };
    const [, , unit0] = centerCanvas(tipOf()), dist = Math.hypot(x - from[0], y - from[1]);
    const steps = Math.max(1, Math.ceil(dist / (unit0 * 0.25)));
    let grown = 0;
    for (let i = 1; i <= steps && grown < 3; i++) {
      const sx = from[0] + (x - from[0]) * i / steps, sy = from[1] + (y - from[1]) * i / steps, c = cellAtCanvas(sx, sy), tc = tipOf();
      if (c < 0 || c === tc) continue;
      const [tx, ty, unit] = centerCanvas(tc);
      if (Math.hypot(sx - tx, sy - ty) > unit * LEASH) continue;                     // too far from the wire: it waits for the finger
      const tr = Math.floor(tc / n), tcol = tc % n, cr = Math.floor(c / n), ccol = c % n, dr = cr - tr, dc = ccol - tcol;
      const go = cellId => WW.drag(st, active, cellId, { stay: lock[active] });
      if (Math.abs(dr) + Math.abs(dc) === 1) { if (!go(c)) break; grown++; }
      else if (Math.abs(dr) === 1 && Math.abs(dc) === 1) {                          // a diagonal crossing: go round whichever corner the finger passed nearer
        const m1 = tr * n + ccol, m2 = cr * n + tcol, d = m => { const [mx, my] = centerCanvas(m); return Math.hypot(sx - mx, sy - my); };
        const [first, second] = d(m1) <= d(m2) ? [m1, m2] : [m2, m1];
        if (go(first) || go(second)) { if (!go(c)) break; grown += 2; } else break;
      }
      // anything farther than a diagonal means the finger raced ahead of the wire: ignore it, the wire catches up
    }
  }
  // Steering is 1:1: the wire goes exactly where the finger goes (an offset cursor made the next step unpredictable).
  // A thumb hides what it touches, so touch players also get a magnifier bubble above the thumb (drawLoupe).
  function leadPoint(raw) { rawNow = raw; return raw; }
  function drawLoupe() {
    if (view3d || !useOff || !rawNow || active < 0 || replay || power || solvedShown) return;   // 2D only: in 3D it just hides the board
    const k = cv.width / cv.getBoundingClientRect().width, R = 40 * k, Z = 2.2, m = 8 * k, [fx, fy] = rawNow;
    // parked in the board corner farthest from the thumb, so it never covers the cells you are about to draw through
    const cx = fx > cv.width / 2 ? m + R : cv.width - m - R, cy = fy > cv.height / 2 ? m + R : cv.height - m - R, sr = R / Z;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = '#0b1020'; ctx.fill(); ctx.clip();
    ctx.drawImage(cv, fx - sr, fy - sr, sr * 2, sr * 2, cx - R, cy - R, R * 2, R * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.strokeStyle = COLORS[active % COLORS.length]; ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.arc(cx, cy, 5 * k, 0, 7); ctx.stroke();               // the exact point under the thumb
  }
  function up() {
    if (view3d && rotateMode) { cam.drag = null; cam.touched = performance.now(); return; }
    active = -1; lastPt = null; holdT = 0; rawNow = null; hud();
  }

  const linkable = () => puzzle.pairs && !(level > 100 && !daily);   // pack levels and the daily can be challenged
  function checkWin() {
    if (solvedShown || !WW.isSolved(st)) return;
    solvedShown = true; active = -1;
    if (rush) { rushWin(); return; }
    const firstThree = !daily && !duel && WW.stars(st) === 3 && !hinted && (A.save.best[level] || 0) < 3;
    const s = hinted ? Math.min(2, WW.stars(st)) : WW.stars(st), cost = WW.cost(st), par = puzzle.par, key = WW.dailySeed();
    const raceOn = !!raceMode() && !!raceT0, raceWon = raceOn && raceP() < 1, raceSecs = raceOn ? ((performance.now() - raceT0) / 1000).toFixed(1) : 0;
    if (raceWon) A.save.raceWins = (A.save.raceWins | 0) + 1;
    if (firstThree && hintsLeft() < 9) { A.save.hints = hintsLeft() + 1; }
    const beat = cost < par, matched = cost === par, token = Duel.tokenOf(level, daily);
    if (!duel) {
      if (daily) A.save.daily[key] = Math.max(A.save.daily[key] || 0, s);
      else {
        if (!A.save.best[level] || s > A.save.best[level]) A.save.best[level] = s;
        A.save.level = Math.max(A.save.level, level + 1);
      }
      if (beat) A.save.beats = (A.save.beats | 0) + 1;
    }
    let bonus = '';
    if (mission && !duel) {
      const ms = missionState(), done = ms.ok;
      const badges = A.save.badges = A.save.badges || {};
      if (done) { const was = badges[level]; badges[level] = 1; bonus = was ? ' Bonus goal met again.' : ' Bonus goal met: badge earned!'; }
      else bonus = mission.k === 'speed' ? ' Bonus goal missed: too slow.' : mission.k === 'dives' ? ' Bonus goal missed: too many dives.' : ' Bonus goal missed: the two wires differ in length.';
    }
    A.persist(); hud();
    if (A.stats) A.stats.win('route', duel ? 'duel' : daily ? 'daily' : level, { stars: s, score: cost, par });
    power = { t0: performance.now() / 1000 };
    puzzle.pairs.forEach((pr, i) => setTimeout(() => FX.note(i + 2), 150 + i * 140));
    const pct = Math.round(WW.percentile(puzzle, cost) * 100);     // vs simulated players, until real players exist
    const star = '\u2605'.repeat(s) + '\u2606'.repeat(3 - s);
    const mySolution = st.paths.map(p => p.slice());
    const link = () => Duel.make(token, mySolution, A.save.name);
    const common = { stars: s, feel: !duel && !daily && (level === 3 || level === 6) ? level : 0, delay: 1500 + puzzle.pairs.length * 120, retryLabel: 'Retry', retry: reset, review: () => { reviewing = true; syncButtons(); hud(); } };
    if (duel) {
      const mine = cost, theirs = duel.cost, res = mine < theirs ? 'win' : mine > theirs ? 'lose' : 'tie';
      lastWin = Object.assign({}, common, {
        title: res === 'win' ? 'You win the duel!' : res === 'tie' ? 'A tie!' : duel.name + ' wins this one',
        msg: `You ${mine} \u00b7 ${duel.name} ${theirs} \u00b7 machine ${par}. ` + (res === 'win' ? 'Cheaper wiring wins.' : res === 'tie' ? 'Dead even. Beat it by one next time.' : `You were ${mine - theirs} behind. Rematch?`),
        nextLabel: 'Rematch', next: () => A.askName(() => A.shareText(`Wire Weaver rematch vs ${duel.name}: I routed ${duel.label} for ${mine}. Beat that:\n${link()}`)),
        extra: { label: 'Watch ' + duel.name, fn: () => { replay = { shown: 0, paths: duel.paths, label: duel.name }; $('win').classList.remove('show'); hud(); } },
        makeShare: () => ({ text: `Wire Weaver duel on ${duel.label}: me ${mine}, ${duel.name} ${theirs}. ${res === 'win' ? 'I won!' : res === 'tie' ? 'Tie!' : 'Rematch?'}\n${link()}`, card: { mode: 'DUEL', headline: `${mine} vs ${theirs}`, sub: res === 'win' ? 'I won the duel' : res === 'tie' ? 'a tie' : 'rematch?', stars: s, canvas: () => cv } }),
        shareLabel: 'Share result', needName: true,
      });
      if (A.stats) A.stats.win('duel', 'route', { stars: s, score: mine, par: theirs });
    } else {
      lastWin = Object.assign({}, common, {
        title: raceWon ? 'You won the race!' : beat ? 'You beat the machine!' : matched ? 'You matched the machine!' : 'Connected!',
        msg: (beat ? `You used ${cost} wire. The machine used ${par}.`
          : matched ? `Same wire as the machine: ${cost}. A perfect match!`
          : `You used ${cost} wire. The machine used ${par}. Match it for 3 stars.`) + (raceOn ? (raceWon ? ` Finished in ${raceSecs}s, before the machine.` : ` The machine finished first (${raceSecs}s).`) : '') + (hinted ? ' Hint used: 2 stars max.' : '') + (firstThree ? ' +1 hint for a perfect run!' : '') + (!raceOn && pct >= 60 ? ` Better than ${pct}% of simulated players.` : '') + bonus,
        nextLabel: daily ? 'Home' : 'Next level', next: async () => { if (daily) return A.show('home'); const n = level + 1; if (window.Ads) await Ads.interstitial(level, A.save.noAds); load(n); },
        extra: { label: 'Watch the machine', fn: () => { replay = { shown: 0 }; $('win').classList.remove('show'); hud(); } },
        card: { mode: 'ROUTE', headline: `${cost} vs ${par}`, sub: beat ? 'beat the machine' : 'wire used vs the machine', stars: s, canvas: () => cv },
      });
      if (linkable()) { lastWin.shareLabel = 'Challenge'; lastWin.needName = true;
        lastWin.makeShare = () => ({ text: `Wire Weaver ${daily ? 'Daily ' + key : 'Route L' + level}: ${cost} (machine ${par}) ${star}\nBeat me on the same board:\n${link()}`, card: lastWin.card }); }
      else lastWin.share = `Wire Weaver Route L${level}: ${cost} vs machine ${par} ${star}\n${location.href.split('#')[0]}`;
    }
    A.win(lastWin);
  }

  return { init, open, close, debug: () => ({ st, puzzle, curLayer: layerNow(), N, lock, view3d, rotateMode, cam, forceCheck: checkWin, mission: () => mission && Object.assign({}, mission, missionState()), load,
    screen: nd => { const q = proj().nodeXY(nd), r = cv.getBoundingClientRect(), k = r.width / cv.width; return [r.left + q[0] * k, r.top + q[1] * k]; } }) };
})();
