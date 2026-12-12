// Split screen: seat guests at two tables; friendships across the divider are "broken".
const SplitUI = (function () {
  const C0 = [94, 234, 212], C1 = [167, 139, 250], RED = '#ff6b6b', FOE = '#ffb020';
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] || '');
  const QUIPS = {
    foe: ['{n}: \u201cSeriously? {f} is at MY table?\u201d', '{n} just spotted {f}. The cold war begins.', '{n}: \u201cI\u2019d rather sit with the DJ than {f}.\u201d',
          'Awkward. {n} and {f} are making eye contact.', '{n} whispers: \u201cThey put me with {f}\u2026\u201d', '{n} is pretending {f} does not exist.'],
    relief: ['{n}: \u201cPhew. Away from {f} at last.\u201d', '{n} exhales. {f} is across the room.', '{n}: \u201cI can finally enjoy my soup.\u201d'],
    friend: ['{n}: \u201cFinally, {a}! Ours is the fun table.\u201d', '{n} and {a} are already gossiping.', '{n}: \u201c{a}! Save me a dance.\u201d', '{n} found {a}. Everyone is thriving.'],
    lonely: ['{n}: \u201cDoes anyone here speak my language?\u201d', '{n} stares at the bread basket. Alone.', '{n}: \u201cI know absolutely nobody here.\u201d'],
    locked: ['{n}: \u201cI\u2019m reserved. I RSVP\u2019d. Seriously.\u201d', '{n} has been here since 4pm. Not moving.', '{n} clutches the name card. \u201cMine.\u201d'],
  };
  const bubbles = [];
  let A, $, cv, ctx, stage, puzzle, st, nodes = [], level = 1, daily = false, moves = 0;
  let W = 1, H = 1, Hn = 1, rad = 0.05, raf = 0, running = false, last = 0, drag = null, hint = { i: -1, until: 0 };
  let finished = false;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => `rgb(${(a[0] + (b[0] - a[0]) * t) | 0},${(a[1] + (b[1] - a[1]) * t) | 0},${(a[2] + (b[2] - a[2]) * t) | 0})`;

  function init(app) {
    A = app; $ = app.$;
    cv = $('s-board'); ctx = cv.getContext('2d'); stage = $('s-stage');
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', () => { drag = null; });
    $('s-reset').onclick = () => reset();
    $('s-hint').onclick = giveHint;
    $('s-done').onclick = () => finish();
    $('s-chip').onclick = () => A.picker({ title: 'Split levels', unlocked: A.save.split.level, best: A.save.split.best, current: level, onPick: load });
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);
    window.addEventListener('resize', layout);
  }

  function open(o) {
    daily = !!o.daily;
    level = Math.max(1, A.save.split.level | 0);
    $('s-chip').style.display = daily ? 'none' : '';
    $('s-sub').textContent = daily ? 'Daily challenge' : 'Seat the guests';
    if (daily) { puzzle = SP.dailyLevel(); reset(true); } else load(level);
    running = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { running = false; cancelAnimationFrame(raf); $('win').classList.remove('show'); A.stats && A.stats.leave('split'); }

  function load(l) {
    level = Math.max(1, Math.min(l, A.save.split.level));
    puzzle = SP.levelFor(level);
    reset(true);
  }
  function reset() {
    st = SP.newState(puzzle); moves = 0; finished = false; drag = null; hint = { i: -1, until: 0 }; bubbles.length = 0;
    nodes = puzzle.positions.map(() => ({ x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, c: 0, pop: 0, shake: 0 }));
    $('win').classList.remove('show');
    layout(true); hud();
    if (A.stats) A.stats.start('split', daily ? 'daily' : level);
  }

  // ---- layout: each table is laid out separately with a force-directed pass ----
  function layout(cold) {
    if (!puzzle) return;
    const box = stage.getBoundingClientRect();
    const w = Math.floor(Math.min(box.width, box.height / 1.02));
    if (w < 60) return;
    const h = Math.floor(Math.min(box.height, w * 1.5));
    const dpr = window.devicePixelRatio || 1;
    const oldHn = Hn;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr);
    W = cv.width; H = cv.height; Hn = H / W;
    rad = puzzle.n > 14 ? 0.047 : 0.055;
    if (!cold && oldHn > 0 && Math.abs(oldHn - Hn) > 1e-6) nodes.forEach(n => { n.y *= Hn / oldHn; n.ty *= Hn / oldHn; });
    relayout(cold);
    if (cold) nodes.forEach((n, i) => { n.x = n.tx; n.y = n.ty; n.c = st.sides[i]; });
  }

  function relayout(cold) {
    const n = puzzle.n, m = 0.115, half = Hn / 2;
    const boxes = [
      { x0: m, x1: 1 - m, y0: m + 0.045, y1: half - m * 0.85 },
      { x0: m, x1: 1 - m, y0: half + m * 0.85, y1: Hn - m - 0.08 },   // extra room: names hang below the guests
    ];
    const cutW = new Array(n).fill(0);
    puzzle.edges.forEach(e => { if (st.sides[e.a] !== st.sides[e.b]) { cutW[e.a] += e.w; cutW[e.b] += e.w; } });
    for (let s = 0; s < 2; s++) {
      const ids = []; for (let i = 0; i < n; i++) if (st.sides[i] === s) ids.push(i);
      if (!ids.length) continue;
      const b = boxes[s], bw = b.x1 - b.x0, bh = b.y1 - b.y0;
      const k = Math.sqrt(bw * bh / ids.length) * 0.8;
      const idx = new Map(ids.map((id, j) => [id, j]));
      const P = ids.map(i => cold
        ? [b.x0 + puzzle.positions[i][0] * bw, b.y0 + puzzle.positions[i][1] * bh]
        : [clamp(nodes[i].tx, b.x0, b.x1), clamp(nodes[i].ty, b.y0, b.y1)]);
      const inner = puzzle.edges.filter(e => idx.has(e.a) && idx.has(e.b));
      const iters = cold ? 280 : 100; let temp = cold ? 0.1 : 0.05;
      for (let it = 0; it < iters; it++) {
        const d = P.map(() => [0, 0]);
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
          let dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1];
          const dist = Math.max(0.002, Math.hypot(dx, dy)), f = (k * k) / dist;
          dx /= dist; dy /= dist; d[i][0] += dx * f; d[i][1] += dy * f; d[j][0] -= dx * f; d[j][1] -= dy * f;
        }
        inner.forEach(e => {
          const i = idx.get(e.a), j = idx.get(e.b);
          let dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1];
          const dist = Math.max(0.002, Math.hypot(dx, dy)), f = (dist * dist) / k * (0.5 + 0.25 * e.w);
          dx /= dist; dy /= dist; d[i][0] -= dx * f; d[i][1] -= dy * f; d[j][0] += dx * f; d[j][1] += dy * f;
        });
        ids.forEach((id, j) => { d[j][1] += (s === 0 ? 1 : -1) * 0.08 * k * Math.min(cutW[id], 4); }); // guests with broken ties drift to the divider
        for (let j = 0; j < P.length; j++) {
          const len = Math.max(1e-4, Math.hypot(d[j][0], d[j][1])), sc = Math.min(len, temp) / len;
          P[j][0] = clamp(P[j][0] + d[j][0] * sc, b.x0, b.x1); P[j][1] = clamp(P[j][1] + d[j][1] * sc, b.y0, b.y1);
        }
        temp *= 0.96;
      }
      for (let pass = 0; pass < 40; pass++) { // final de-overlap
        let moved = false;
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
          const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], dist = Math.hypot(dx, dy), minD = rad * 2.5;
          if (dist < minD) {
            const push = (minD - dist) / 2, ux = dist > 1e-4 ? dx / dist : 1, uy = dist > 1e-4 ? dy / dist : 0;
            P[i][0] = clamp(P[i][0] + ux * push, b.x0, b.x1); P[i][1] = clamp(P[i][1] + uy * push, b.y0, b.y1);
            P[j][0] = clamp(P[j][0] - ux * push, b.x0, b.x1); P[j][1] = clamp(P[j][1] - uy * push, b.y0, b.y1);
            moved = true;
          }
        }
        if (!moved) break;
      }
      ids.forEach((id, j) => { nodes[id].tx = P[j][0]; nodes[id].ty = P[j][1]; });
    }
  }

  // ---- drawing ----
  function loop(ms) {
    if (!running) return;
    const t = ms / 1000, dt = last ? Math.min(0.05, t - last) : 0.016; last = t;
    nodes.forEach((n, i) => {
      if (!(drag && drag.i === i && drag.live)) {
        const k = 1 - Math.exp(-dt * 11);
        n.x += (n.tx - n.x) * k; n.y += (n.ty - n.y) * k;
      }
      n.c += (st.sides[i] - n.c) * (1 - Math.exp(-dt * 14));
      n.pop = Math.max(0, n.pop - dt * 3.2); n.shake = Math.max(0, n.shake - dt * 3);
    });
    draw(t); raf = requestAnimationFrame(loop);
  }

  function draw(t) {
    if (!W) return;
    const s = W, half = Hn / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = 'round';
    // the two tables
    const tint = [[94, 234, 212], [167, 139, 250]];
    [[0.02, half - 0.012, 0], [half + 0.012, Hn - 0.02, 1]].forEach(([y0, y1, k]) => {
      const g = ctx.createLinearGradient(0, y0 * s, 0, y1 * s);
      const a = k === 0 ? [0.13, 0.03] : [0.03, 0.14];
      g.addColorStop(0, `rgba(${tint[k]},${a[0]})`); g.addColorStop(1, `rgba(${tint[k]},${a[1]})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(0.02 * s, y0 * s, 0.96 * s, (y1 - y0) * s, 0.06 * s); ctx.fill();
    });
    // table labels with live head count
    const cnt = SP.counts(st), bal = cnt[0] === cnt[1], target = puzzle.n / 2;
    ctx.font = `800 ${0.032 * s}px ui-rounded, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    [['TABLE A', cnt[0], 0.056, 0, 0], ['TABLE B', cnt[1], 0.056, Hn - 0.066, 1]].forEach(([name, c, x, y, k]) => {
      ctx.fillStyle = `rgba(${tint[k]},.85)`; ctx.textAlign = 'left'; ctx.fillText(name, x * s, (k === 0 ? 0.066 : y) * s);
      ctx.textAlign = 'right'; ctx.fillStyle = c === target ? `rgba(${tint[k]},.85)` : 'rgba(255,107,107,.95)';
      ctx.fillText(`${c}/${target}`, (1 - x) * s, (k === 0 ? 0.066 : y) * s);
    });
    // divider
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 0.004 * s; ctx.setLineDash([0.02 * s, 0.018 * s]);
    ctx.beginPath(); ctx.moveTo(0.05 * s, half * s); ctx.lineTo(0.95 * s, half * s); ctx.stroke(); ctx.setLineDash([]);

    // friendships: calm in colour when kept together, hot red and flowing when split apart.
    // feuds: dormant when the pair sits apart, crackling amber lightning when they share a table.
    const hurt = new Array(puzzle.n).fill(0), angry = new Array(puzzle.n).fill(0);
    const bolt = (a, b, amp) => {
      const ax = a.x * s, ay = a.y * s, bx = b.x * s, by = b.y * s, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, segs = 8;
      ctx.beginPath(); ctx.moveTo(ax, ay);
      for (let k = 1; k < segs; k++) { const f = k / segs, off = (k % 2 ? 1 : -1) * amp * (0.7 + 0.3 * Math.sin(t * 22 + k * 1.7)); ctx.lineTo(ax + dx * f + nx * off, ay + dy * f + ny * off); }
      ctx.lineTo(bx, by);
    };
    puzzle.edges.filter(e => !e.foe).forEach(e => {
      const a = nodes[e.a], b = nodes[e.b], cutE = st.sides[e.a] !== st.sides[e.b], lw = (0.0035 + 0.0035 * e.w) * s;
      if (cutE) { hurt[e.a]++; hurt[e.b]++; }
      ctx.beginPath(); ctx.moveTo(a.x * s, a.y * s); ctx.lineTo(b.x * s, b.y * s);
      if (cutE) {
        ctx.setLineDash([0.022 * s, 0.016 * s]); ctx.lineDashOffset = -t * 0.06 * s;
        ctx.shadowColor = RED; ctx.shadowBlur = 0.03 * s; ctx.strokeStyle = RED; ctx.lineWidth = lw * 1.15; ctx.stroke();
        ctx.shadowBlur = 0; ctx.setLineDash([]);
      } else {
        const g = ctx.createLinearGradient(a.x * s, a.y * s, b.x * s, b.y * s);
        g.addColorStop(0, mix(C0, C1, a.c)); g.addColorStop(1, mix(C0, C1, b.c));
        ctx.globalAlpha = 0.5; ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.stroke(); ctx.globalAlpha = 1;
      }
    });
    puzzle.edges.filter(e => e.foe).forEach(e => {
      const a = nodes[e.a], b = nodes[e.b], together = st.sides[e.a] === st.sides[e.b], lw = (0.003 + 0.0025 * e.w) * s;
      if (together) {
        hurt[e.a]++; hurt[e.b]++; angry[e.a]++; angry[e.b]++;
        bolt(a, b, 0.013 * s); ctx.shadowColor = FOE; ctx.shadowBlur = 0.035 * s; ctx.strokeStyle = FOE; ctx.lineWidth = lw * 1.3; ctx.stroke(); ctx.shadowBlur = 0;
        ctx.strokeStyle = '#fff4d1'; ctx.lineWidth = lw * 0.45; ctx.stroke();
      } else {
        ctx.setLineDash([0.006 * s, 0.014 * s]); ctx.strokeStyle = 'rgba(255,176,32,.28)'; ctx.lineWidth = lw * 0.7;
        ctx.beginPath(); ctx.moveTo(a.x * s, a.y * s); ctx.lineTo(b.x * s, b.y * s); ctx.stroke(); ctx.setLineDash([]);
      }
    });

    // guests (dragged guest on top)
    const order = nodes.map((_, i) => i).sort((a, b) => (drag && drag.i === a ? 1 : 0) - (drag && drag.i === b ? 1 : 0));
    order.forEach(i => drawGuest(i, t, hurt[i] > 0, angry[i] > 0));
    drawNames(); drawBubbles();

    // broken-ties badge on the divider
    const c = SP.cut(st), good = bal && c === puzzle.opt;
    const label = `${c} drama`, bw = 0.2 * s, bh = 0.058 * s;
    ctx.fillStyle = 'rgba(8,12,30,.92)'; ctx.strokeStyle = good ? '#5eead4' : c === 0 ? '#5eead4' : RED; ctx.lineWidth = 0.004 * s;
    ctx.beginPath(); ctx.roundRect(s / 2 - bw / 2, half * s - bh / 2, bw, bh, bh / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `800 ${0.031 * s}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText(label, s / 2, half * s + 0.002 * s);
  }

  function drawGuest(i, t, worried, mad) {
    const n = nodes[i], s = W, locked = puzzle.locks[i] !== undefined;
    let x = n.x * s + Math.sin(n.shake * 30) * n.shake * 0.012 * s, y = n.y * s;
    const r = rad * s * (1 + 0.28 * Math.sin(Math.min(1, n.pop) * Math.PI)) * (drag && drag.i === i && drag.live ? 1.12 : 1);
    const col = mix(C0, C1, clamp(n.c, 0, 1));
    // hint halo
    if (hint.i === i && performance.now() < hint.until) {
      const p = (Math.sin(t * 7) + 1) / 2;
      ctx.strokeStyle = `rgba(251,191,36,${0.5 + 0.5 * p})`; ctx.lineWidth = 0.008 * s;
      ctx.beginPath(); ctx.arc(x, y, r * (1.35 + 0.2 * p), 0, 7); ctx.stroke();
    }
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, col); g.addColorStop(1, col);
    ctx.shadowColor = col; ctx.shadowBlur = r * 0.9; ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    if (locked) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = r * 0.13; ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, 7); ctx.stroke(); }
    // little face: smiles when all its ties are intact, frowns when one is broken
    ctx.fillStyle = '#0b1226'; ctx.strokeStyle = '#0b1226'; ctx.lineWidth = r * 0.12;
    const blink = (Math.sin(t * 0.9 + i * 2.1) > 0.985) ? 0.15 : 1;
    [-1, 1].forEach(sx => { ctx.beginPath(); ctx.ellipse(x + sx * r * 0.3, y - r * 0.14, r * 0.1, r * 0.13 * blink, 0, 0, 7); ctx.fill(); });
    if (mad) { // angry brows
      ctx.lineWidth = r * 0.13;
      [-1, 1].forEach(sx => { ctx.beginPath(); ctx.moveTo(x + sx * r * 0.52, y - r * 0.42); ctx.lineTo(x + sx * r * 0.12, y - r * 0.28); ctx.stroke(); });
    }
    ctx.lineWidth = r * 0.12; ctx.beginPath();
    if (mad) { ctx.moveTo(x - r * 0.26, y + r * 0.42); ctx.lineTo(x + r * 0.26, y + r * 0.42); }
    else if (worried) ctx.arc(x, y + r * 0.5, r * 0.26, 1.15 * Math.PI, 1.85 * Math.PI);
    else ctx.arc(x, y + r * 0.02, r * 0.34, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
    if (locked) { // padlock badge
      const bx = x + r * 0.78, by = y - r * 0.78, br = r * 0.36;
      ctx.fillStyle = '#0b1226'; ctx.beginPath(); ctx.arc(bx, by, br, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = br * 0.2; ctx.beginPath(); ctx.arc(bx, by - br * 0.12, br * 0.3, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(bx - br * 0.4, by - br * 0.1, br * 0.8, br * 0.55, br * 0.12); ctx.fill();
    }
  }

  function drawNames() {
    const s = W; ctx.font = `700 ${0.025 * s}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    nodes.forEach((n, i) => {
      const x = n.x * s, y = n.y * s + rad * s * 1.12, name = puzzle.names[i].name;
      ctx.lineWidth = 0.007 * s; ctx.strokeStyle = 'rgba(7,11,26,.9)'; ctx.strokeText(name, x, y);
      ctx.fillStyle = 'rgba(238,241,255,.9)'; ctx.fillText(name, x, y);
    });
  }
  function wrap(text, maxW) {
    const words = text.split(' '), lines = []; let cur = '';
    words.forEach(w => { const test = cur ? cur + ' ' + w : w; if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test; });
    if (cur) lines.push(cur); return lines;
  }
  function drawBubbles() {
    const s = W, now = performance.now();
    for (let k = bubbles.length - 1; k >= 0; k--) if (now - bubbles[k].t0 > bubbles[k].dur) bubbles.splice(k, 1);
    ctx.font = `700 ${0.03 * s}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    bubbles.forEach(b => {
      const n = nodes[b.i], age = (now - b.t0) / b.dur, al = Math.min(1, age * 9, (1 - age) * 5);
      const lines = wrap(b.text, 0.56 * s), lh = 0.04 * s, pad = 0.022 * s;
      const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + pad * 2, h = lines.length * lh + pad * 1.2;
      const x = clamp(n.x * s - w / 2, 0.02 * s, s - w - 0.02 * s), above = n.y * s - rad * s * 1.5 - h > 0.01 * s;
      const y = above ? n.y * s - rad * s * 1.5 - h : n.y * s + rad * s * 1.9;
      ctx.save(); ctx.globalAlpha = al; ctx.translate(0, (1 - al) * 6);
      ctx.fillStyle = 'rgba(255,255,255,.97)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 0.03 * s); ctx.fill();
      const tx = clamp(n.x * s, x + 0.04 * s, x + w - 0.04 * s);
      ctx.beginPath(); if (above) { ctx.moveTo(tx - 0.015 * s, y + h - 1); ctx.lineTo(tx, y + h + 0.02 * s); ctx.lineTo(tx + 0.015 * s, y + h - 1); }
      else { ctx.moveTo(tx - 0.015 * s, y + 1); ctx.lineTo(tx, y - 0.02 * s); ctx.lineTo(tx + 0.015 * s, y + 1); }
      ctx.fill();
      ctx.fillStyle = '#12182f'; lines.forEach((l, j) => ctx.fillText(l, x + pad, y + pad * 0.6 + lh * (j + 0.5)));
      ctx.restore();
    });
  }

  function hud() {
    $('s-lvl').textContent = level;
    const b = A.save.split.best[level]; $('s-best').textContent = !daily && b ? '★'.repeat(b) : '';
    const cut = SP.cut(st), cnt = SP.counts(st), bal = cnt[0] === cnt[1];
    $('s-cut').textContent = cut; $('s-cut').className = bal && cut === puzzle.opt ? 'good' : '';
    $('s-goal').textContent = puzzle.opt;
    $('s-bal').textContent = cnt[0] + '·' + cnt[1]; $('s-bal').className = bal ? 'good' : 'bad';
    $('s-done').disabled = !bal || moves === 0 || finished;
    $('s-tip').textContent = !bal ? 'Move one more guest so both tables match'
      : cut === 0 ? 'Not a single incident!'
      : level === 4 && !daily ? 'New: amber lightning is a feud. Keep those two at different tables!'
      : 'Sad = split from a friend. Angry = stuck with a feud.';
  }

  // ---- input ----
  function pt(e) {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, ((e.clientY - r.top) / r.height) * Hn];
  }
  function hit(x, y) {
    let best = -1, bd = rad * 1.7;
    nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function down(e) {
    FX.unlock(); if (finished) return;
    cv.setPointerCapture(e.pointerId);
    const [x, y] = pt(e), i = hit(x, y);
    if (i < 0) return;
    if (puzzle.locks[i] !== undefined) { nodes[i].shake = 1; FX.nope(); say(i, fill(pick(QUIPS.locked), { n: puzzle.names[i].name })); return; }
    drag = { i, sx: x, sy: y, live: false, side: st.sides[i] };
  }
  function move(e) {
    if (!drag) return;
    const [x, y] = pt(e);
    if (!drag.live && Math.hypot(x - drag.sx, y - drag.sy) > 0.025) drag.live = true;
    if (!drag.live) return;
    const n = nodes[drag.i]; n.x = x; n.y = y;
    // crossing the divider drops the guest at the other table
    if ((drag.side === 0 && y > Hn / 2 + rad * 0.5) || (drag.side === 1 && y < Hn / 2 - rad * 0.5)) { const i = drag.i; drag = null; flip(i, true); }
  }
  function up() {
    if (!drag) return;
    const i = drag.i, wasDrag = drag.live; drag = null;
    if (!wasDrag) flip(i, false);
  }

  function ties(i) {   // who is at my table right now?
    let foe = -1, friend = -1;
    puzzle.edges.forEach(e => {
      if (e.a !== i && e.b !== i) return;
      const o = e.a === i ? e.b : e.a;
      if (st.sides[o] !== st.sides[i]) return;
      if (e.foe) foe = foe < 0 ? o : foe; else friend = friend < 0 ? o : friend;
    });
    return { foe, friend };
  }
  function say(i, text, dur) { bubbles.push({ i, text, t0: performance.now(), dur: dur || 3200 }); while (bubbles.length > 2) bubbles.shift(); }
  function react(i, before) {
    const nm = puzzle.names, t = ties(i), v = { n: nm[i].name };
    if (t.foe >= 0) { v.f = nm[t.foe].name; say(i, fill(pick(QUIPS.foe), v)); }
    else if (before.foe >= 0) { v.f = nm[before.foe].name; say(i, fill(pick(QUIPS.relief), v)); }
    else if (t.friend >= 0) { v.a = nm[t.friend].name; say(i, fill(pick(QUIPS.friend), v)); }
    else say(i, fill(pick(QUIPS.lonely), v));
  }

  function flip(i, fromDrag) {
    const before = ties(i);
    SP.toggle(st, i); moves++;
    const n = nodes[i]; n.pop = 1;
    if (!fromDrag) n.ty = Hn - n.ty; // start the glide from the mirrored spot
    else n.ty = clamp(n.y, 0, Hn);
    n.tx = n.x;
    relayout(false);
    FX.flip(); hud(); react(i, before);
    if (SP.solved(st)) finish();
  }

  function giveHint() {
    if (finished) return;
    const o = puzzle.optSides, lockKeys = Object.keys(puzzle.locks);
    const compOK = lockKeys.every(k => puzzle.locks[k] === 1 - o[k]);
    const diff = (sides) => st.sides.map((v, i) => (v !== sides[i] && puzzle.locks[i] === undefined ? i : -1)).filter(i => i >= 0);
    const a = diff(o), b = compOK ? diff(o.map(v => 1 - v)) : null;
    const pick = (b && b.length < a.length ? b : a);
    if (!pick.length) { $('s-tip').textContent = 'Balance the tables to match the goal'; return; }
    hint = { i: pick[Math.floor(Math.random() * pick.length)], until: performance.now() + 3000 };
    st.usedTidy = true; FX.tick();
    $('s-tip').textContent = 'Hint used: this level can earn at most 2 stars';
  }

  // one line of gossip about how the evening went
  function recap() {
    const nm = i => puzzle.names[i].name, sd = st.sides;
    const broken = puzzle.edges.filter(e => (e.foe ? sd[e.a] === sd[e.b] : sd[e.a] !== sd[e.b])).sort((x, y) => y.w - x.w);
    if (broken.length) {
      const e = broken[0], more = broken.length > 1 ? ` (And ${broken.length - 1} more incident${broken.length > 2 ? 's' : ''}.)` : '';
      return (e.foe ? pick([`${nm(e.a)} and ${nm(e.b)} glared at each other over the bread basket.`, `${nm(e.a)} and ${nm(e.b)} are no longer speaking. Again.`])
        : pick([`${nm(e.a)} and ${nm(e.b)} got split up and texted each other under the table.`, `${nm(e.a)} kept waving at ${nm(e.b)} across the room.`])) + more;
    }
    const f = puzzle.edges.filter(e => !e.foe && sd[e.a] === sd[e.b]).sort((x, y) => y.w - x.w)[0];
    const g = puzzle.edges.filter(e => e.foe && sd[e.a] !== sd[e.b])[0];
    if (g && f) return `${nm(g.a)} and ${nm(g.b)} never even made eye contact. ${nm(f.a)} and ${nm(f.b)} were inseparable.`;
    if (f) return `${nm(f.a)} and ${nm(f.b)} talked all night. Best reception ever.`;
    return 'Nobody argued. Suspicious.';
  }

  function finish() {
    if (finished || !SP.balanced(st)) return;
    finished = true; drag = null;
    const s = SP.stars(st), cut = SP.cut(st), key = WW.dailySeed();
    if (daily) A.save.split && (A.save.dailySplit[key] = Math.max(A.save.dailySplit[key] || 0, s));
    else {
      const sp = A.save.split;
      if (!sp.best[level] || s > sp.best[level]) sp.best[level] = s;
      sp.level = Math.max(sp.level, level + 1);
    }
    A.persist(); hud();
    if (A.stats) A.stats.win('split', daily ? 'daily' : level, { stars: s, score: cut, par: puzzle.opt, hint: st.usedTidy });
    A.win({
      title: s === 3 ? 'Perfectly seated!' : 'Nicely done!', stars: s,
      msg: (s === 3 ? `${cut === 0 ? 'No drama at all' : cut + ' incident' + (cut === 1 ? '' : 's')}, and that’s the best possible.`
        : `${cut} incident${cut === 1 ? '' : 's'}. The best possible is ${puzzle.opt}. Try again for more stars.`) + (st.usedTidy && s === 2 ? ' (Hints cap the score at 2 stars.)' : ''),
      quote: recap(),
      retryLabel: 'Retry', nextLabel: daily ? 'Home' : 'Next level',
      retry: reset, next: () => (daily ? A.show('home') : load(level + 1)),
      card: { mode: 'SPLIT', headline: `${cut} drama`, sub: s === 3 ? 'the best possible seating' : `best possible: ${puzzle.opt}`, stars: s, canvas: () => cv },
      share: `Wire Weaver ${daily ? 'Daily Split ' + key : 'Split L' + level}: ${cut} broken ties (best ${puzzle.opt}) ${'★'.repeat(s)}${'☆'.repeat(3 - s)}\n${location.href.split('#')[0]}`,
    });
  }

  return { init, open, close, debug: () => ({ nodes, Hn, st, puzzle, level }) };
})();
