// Meta systems: local playtest stats, the share-card image, and "your chip" power-up progress.
// Nothing here talks to a network. Stats stay in localStorage until a tester chooses to copy/share a report.

// ---------------------------------------------------------------- playtest stats (local only)
const Stats = (function () {
  const KEY = 'wireweaver.stats.v1';
  let d = { v: 1, first: Date.now(), sessions: 0, days: [], rating: 0, games: {} };
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.v === 1) d = o; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} };
  const today = () => new Date().toISOString().slice(0, 10);
  d.sessions++; if (!d.days.includes(today())) d.days.push(today()); save();

  const g = m => (d.games[m] = d.games[m] || { started: 0, won: 0, abandoned: 0, secs: 0, hints: 0, levels: {} });
  let cur = null;
  function start(mode, key) { cur = { mode, key: String(key), t0: Date.now(), done: false }; g(mode).started++; save(); }
  function win(mode, key, info) {
    const m = g(mode), secs = cur && cur.key === String(key) ? Math.round((Date.now() - cur.t0) / 1000) : 0;
    if (cur) cur.done = true;
    m.won++; m.secs += secs; if (info && info.hint) m.hints++;
    const lv = (m.levels[key] = m.levels[key] || { tries: 0, wins: 0, best: 0, secs: 0 });
    lv.tries++; lv.wins++; lv.secs += secs; lv.best = Math.max(lv.best, (info && info.stars) || 0);
    save();
  }
  function leave(mode) {   // left a puzzle without solving it
    if (cur && cur.mode === mode && !cur.done) { g(mode).abandoned++; const lv = (g(mode).levels[cur.key] = g(mode).levels[cur.key] || { tries: 0, wins: 0, best: 0, secs: 0 }); lv.tries++; save(); }
    cur = null;
  }
  function setRating(n) { d.rating = n; save(); }
  // "How did that feel?" prompts: one record per prompt (rating 1-4, 0 = skipped, plus an optional one-tap reason)
  const feel = () => (d.feel = d.feel || {});
  function setFeel(key, rating, why) { feel()[key] = { r: rating, why: why || '', t: Date.now() }; save(); }
  const hasFeel = key => !!feel()[key];
  const platform = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iOS' : /Android/.test(navigator.userAgent) ? 'Android' : 'desktop';
  // A short, human-readable report a tester can paste into a message. No personal data.
  function report(extra) {
    const out = { app: 'Wire Weaver', report: 1, platform: platform(), screen: `${innerWidth}x${innerHeight}`, rating: d.rating || null,
      sessions: d.sessions, daysPlayed: d.days.length, minutesSinceFirst: Math.round((Date.now() - d.first) / 60000), games: {} };
    Object.keys(d.games).forEach(m => {
      const x = d.games[m], lv = Object.keys(x.levels).filter(k => k !== 'daily');
      out.games[m] = { started: x.started, won: x.won, abandoned: x.abandoned, hintsUsed: x.hints,
        avgSecsPerWin: x.won ? Math.round(x.secs / x.won) : null, levelsPlayed: lv.length,
        threeStarLevels: Object.values(x.levels).filter(l => l.best === 3).length,
        hardest: lv.sort((a, b) => x.levels[b].tries - x.levels[a].tries).slice(0, 3).map(k => `L${k}:${x.levels[k].tries}tries`) };
    });
    out.feel = Object.fromEntries(Object.entries(feel()).map(([k, v]) => [k, v.r + (v.why ? ' (' + v.why + ')' : '')]));
    if (extra) out.note = extra;
    return JSON.stringify(out);
  }
  async function send(text) {
    try { if (navigator.share) { await navigator.share({ text }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    try { await navigator.clipboard.writeText(text); return 'copied'; } catch (e) {}
    return 'failed';
  }
  return { start, win, leave, setRating, setFeel, hasFeel, report, send, get data() { return d; } };
})();

// ---------------------------------------------------------------- share card (an image, not just text)
const Share = (function () {
  const W = 1080, H = 1350;
  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  // opts: { mode, headline, sub, stars, canvas: () => HTMLCanvasElement, quote?, tag? }
  function render(opts) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b1226'); bg.addColorStop(1, '#241a52'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(94,234,212,.12)'; c.beginPath(); c.arc(140, 160, 320, 0, 7); c.fill();
    c.fillStyle = 'rgba(167,139,250,.14)'; c.beginPath(); c.arc(W - 80, H - 200, 380, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.07)'; for (let x = 60; x < W; x += 60) for (let y = 60; y < H; y += 60) { c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill(); }
    // logo
    c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#5eead4'; c.lineWidth = 16; c.beginPath(); c.moveTo(80, 120); c.lineTo(80, 70); c.lineTo(122, 70); c.lineTo(122, 118); c.lineTo(160, 118); c.lineTo(160, 62); c.stroke();
    c.fillStyle = '#ff6b8b'; [[80, 120], [160, 62]].forEach(p => { c.beginPath(); c.arc(p[0], p[1], 16, 0, 7); c.fill(); });
    c.fillStyle = '#fff'; c.font = '900 64px ui-rounded, system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText('Wire Weaver', 200, 98);
    // mode pill
    c.font = '900 40px ui-rounded, system-ui, sans-serif'; const pill = opts.mode || 'PUZZLE', pw = c.measureText(pill).width + 64;
    c.fillStyle = '#fbbf24'; rr(c, W - pw - 70, 62, pw, 72, 36); c.fill(); c.fillStyle = '#1f1500'; c.textAlign = 'center'; c.fillText(pill, W - pw / 2 - 70, 99);
    // board snapshot, contained in a rounded frame
    const fx = 90, fy = 190, fw = W - 180, fh = 800;
    c.fillStyle = 'rgba(255,255,255,.06)'; rr(c, fx, fy, fw, fh, 48); c.fill(); c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 3; c.stroke();
    try {
      const src = opts.canvas && opts.canvas();
      if (src && src.width) { const k = Math.min((fw - 40) / src.width, (fh - 40) / src.height), w = src.width * k, h = src.height * k; c.save(); rr(c, fx + 20, fy + 20, fw - 40, fh - 40, 36); c.clip(); c.drawImage(src, fx + (fw - w) / 2, fy + (fh - h) / 2, w, h); c.restore(); }
    } catch (e) {}
    // result
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '900 140px ui-rounded, system-ui, sans-serif'; c.fillText(opts.headline || '', W / 2, 1065);
    c.fillStyle = '#98a2cc'; c.font = '700 42px ui-rounded, system-ui, sans-serif'; c.fillText(opts.sub || '', W / 2, 1160);
    c.fillStyle = '#fbbf24'; c.font = '900 72px ui-rounded, system-ui, sans-serif'; c.fillText('★'.repeat(opts.stars || 0) + '☆'.repeat(3 - (opts.stars || 0)), W / 2, 1243);
    c.fillStyle = 'rgba(238,241,255,.75)'; c.font = '700 32px ui-rounded, system-ui, sans-serif'; c.fillText('Can you beat the machine?  ·  ' + location.host + location.pathname.replace(/index\.html$/, ''), W / 2, 1306);
    return cv;
  }
  async function blob(opts) { const cv = render(opts); return new Promise(res => cv.toBlob(b => res(b), 'image/png')); }
  // Share the image where the browser allows files, else download it; always keeps the text on the clipboard as a fallback.
  async function send(opts, text) {
    const b = await blob(opts); if (!b) return 'failed';
    try {
      const file = new File([b], 'wire-weaver.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return 'shared'; }
    } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wire-weaver.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } catch (e) {}
    try { await navigator.clipboard.writeText(text); } catch (e) {}
    return 'saved';
  }
  return { render, blob, send };
})();

// ---------------------------------------------------------------- your chip: stars become a die that gets taped out
const Chip = (function () {
  const TOTAL = 90, COLS = 10, ROWS = 9;
  const MILESTONES = [[0.25, 'First sparks'], [0.5, 'Lights on'], [0.75, 'Booting up'], [1, 'It\u2019s alive!']];
  const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
  function stars(save) { return sum(save.best) + sum(save.split && save.split.best) + sum(save.place && save.place.best); }
  function progress(save) { const s = stars(save), f = Math.min(1, s / TOTAL); return { stars: s, total: TOTAL, frac: f, pct: Math.round(f * 100), milestone: MILESTONES.filter(m => f >= m[0]).pop(), next: MILESTONES.find(m => f < m[0]) }; }
  // an SVG die: one tile per 1 star, lit in a spiral from the centre so it looks like a floorplan filling in
  function svg(save) {
    const p = progress(save), cx = (COLS - 1) / 2, cy = (ROWS - 1) / 2, tiles = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) tiles.push({ r, c, d: Math.hypot(c - cx, (r - cy) * 1.1) });
    tiles.sort((a, b) => a.d - b.d || a.r - b.r || a.c - b.c);
    const lit = new Set(tiles.slice(0, Math.min(TOTAL, p.stars)).map(t => t.r * COLS + t.c)), cols = ['#5eead4', '#a78bfa', '#fbbf24', '#ff6b8b'];
    let out = `<svg viewBox="0 0 ${COLS * 22 + 24} ${ROWS * 22 + 24}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Your chip is ${p.pct}% powered up"><rect x="2" y="2" width="${COLS * 22 + 20}" height="${ROWS * 22 + 20}" rx="14" fill="#0b1226" stroke="rgba(255,255,255,.25)" stroke-width="2"/>`;
    for (let i = 0; i < 8; i++) { const x = 18 + i * ((COLS * 22 - 16) / 7); out += `<rect x="${x}" y="-1" width="6" height="8" fill="#fbbf24" opacity=".7"/><rect x="${x}" y="${ROWS * 22 + 17}" width="6" height="8" fill="#fbbf24" opacity=".7"/>`; }
    tiles.forEach(t => { const id = t.r * COLS + t.c, on = lit.has(id), q = Math.floor(t.c / (COLS / 2)) + 2 * Math.floor(t.r / (ROWS / 2));
      out += `<rect x="${12 + t.c * 22}" y="${12 + t.r * 22}" width="18" height="18" rx="4" fill="${on ? cols[q % 4] : 'rgba(255,255,255,.07)'}"${on ? ' opacity=".92"' : ''}/>`; });
    return out + '</svg>';
  }
  return { progress, svg, MILESTONES, TOTAL };
})();
