// App shell: saved progress, screen navigation, shared dialogs, home screen.
const App = (function () {
  const $ = id => document.getElementById(id);
  const KEY = 'wireweaver.v1';
  // Focus: Route only for now. Split and Place stay in the code (tested, working) and come back by flipping these.
  const all = /[?&]modes=all/.test(location.search);   // ?modes=all brings Split and Place back (used by the tests)
  const FEATURES = { split: all, place: all };
  const routeOnly = !FEATURES.split && !FEATURES.place;
  if (routeOnly) {
    $('app').classList.add('route-only');
    document.querySelector('.brand p').textContent = 'Route the wires. Beat the machine.';
    document.querySelector('#about .help').innerHTML = "<b>Drag</b> from a pin to its matching partner. Wires can't touch, but if you drag straight across another wire it <b>tunnels underneath</b> automatically (a tunnel costs 4, so cross sparingly).<br><br>A <b>machine</b> sets the target: use no more wire than it does for 3 stars, and beat it if you can. On layered levels the <b>Top / Bottom</b> panel shows which layer your wire is on and lets you go up or down yourself (tap it, even with a second thumb while dragging). Hold your finger still on the wire's tip to dive or come back up. Tap <b>3D</b> to see both layers and <b>Rotate</b> to spin the chip (3D also has arrow buttons).<br><br><b>Race</b> makes the machine draw its own wires while you play: finish before it does. <b>Hint</b> shows the machine's route for one wire (that level then earns 2 stars at most). <b>Rush</b> is five small boards in a row: points for tidy wiring plus a speed bonus.<br><br>From level 3 each board has a yellow <b>Bonus goal</b> (few dives, finish fast, or make two wires the same length). Meet it to earn a badge. It never changes your stars.";
  }

  // ---- saved progress (localStorage; older single-game saves are upgraded in place) ----
  const save = { level: 1, best: {}, daily: {}, split: { level: 1, best: {} }, dailySplit: {}, place: { level: 1, best: {} }, dailyPlace: {}, name: '', sound: true };
  try {
    const old = JSON.parse(localStorage.getItem(KEY) || '{}');
    Object.assign(save, old);
    save.split = Object.assign({ level: 1, best: {} }, old.split);
    save.place = Object.assign({ level: 1, best: {} }, old.place);
  } catch (e) {}
  if (save.viewV !== 2) { delete save.view; save.viewV = 2; }   // an old remembered 3D choice is dropped: 3D is a per-visit peek now
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };
  FX.setSound(save.sound);

  const starText = (n, total) => '★'.repeat(n || 0) + (total ? '☆'.repeat(total - (n || 0)) : '');
  const sum = best => Object.values(best).reduce((a, b) => a + b, 0);

  // ---- screens ----
  const screens = { home: $('home'), route: $('route'), split: $('split'), place: $('place') };
  const modules = { route: RouteUI, split: SplitUI, place: PlaceUI };
  let current = 'home';
  function show(name, arg) {
    if (modules[current] && modules[current].close) modules[current].close();
    Object.entries(screens).forEach(([k, el]) => el.classList.toggle('active', k === name));
    current = name;
    if (name === 'home') refreshHome();
    else modules[name].open(arg || {});
  }

  // ---- shared dialogs ----
  const STAR = '<svg class="star %C" style="--i:%I" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8z"/></svg>';
  function win(o) {
    $('w-title').textContent = o.title;
    $('w-msg').textContent = o.msg;
    $('w-quote').textContent = o.quote || '';
    $('w-quote').style.display = o.quote ? '' : 'none';
    $('w-stars').innerHTML = [0, 1, 2].map(i => STAR.replace('%C', i < o.stars ? 'on' : 'off').replace('%I', i)).join('');
    $('w-retry').textContent = o.retryLabel || 'Retry';
    $('w-next').textContent = o.nextLabel || 'Next';
    $('w-retry').onclick = () => { closeModal('win'); o.retry(); };
    $('w-next').onclick = () => { closeModal('win'); o.next(); if (o.feel) setTimeout(() => askFeel(o.feel), 600); };   // ask after the next screen is up
    $('w-review').style.display = o.review ? '' : 'none';
    $('w-review').onclick = () => { closeModal('win'); o.review(); };
    $('w-extra').style.display = o.extra ? '' : 'none';
    $('w-share').style.display = o.share || o.makeShare ? '' : 'none';
    $('w-extra').textContent = o.extra ? o.extra.label : '';
    $('w-extra').onclick = () => { closeModal('win'); o.extra.fn(); };
    const shareLabel = o.shareLabel || 'Share';
    $('w-share').textContent = shareLabel;
    $('w-share').onclick = () => {
      // an image card where the browser can share files (phones), otherwise it downloads the card and copies the text
      const go = async () => {
        const s = o.makeShare ? o.makeShare() : { text: o.share, card: o.card };
        let r = 'failed';
        try { r = s.card ? await Share.send(s.card, s.text) : await Stats.send(s.text); } catch (e) {}
        $('w-share').textContent = r === 'shared' ? 'Shared!' : r === 'saved' ? 'Saved + link copied!' : r === 'copied' ? 'Link copied!' : shareLabel;
        setTimeout(() => ($('w-share').textContent = shareLabel), 2600);
      };
      if (o.needName && !save.name) askName(go); else go();
    };
    setTimeout(() => {
      $('win').classList.add('show');
      if (!o.quiet && o.stars >= 1) { FX.win(o.stars); FX.confetti(o.stars === 3 ? 110 : 45); }
    }, o.quiet ? 80 : (o.delay || 380));
  }
  // "How did that feel?": one tap, asked once after the first levels, stored on the device and added to the playtest report.
  const FEEL = {
    3: ['How did the first levels feel?', ['Didn\u2019t know what to do', 'Hard to touch', 'Too easy', 'Boring']],
    6: ['How was going under a wire?', ['Didn\u2019t get how it works', 'Layer buttons confusing', 'Hard to touch', 'Too hard']],
  };
  function askFeel(level) {
    const f = FEEL[level], key = 'L' + level; if (!f || Stats.hasFeel(key) || $('duelm').classList.contains('show')) return;
    $('feelTitle').textContent = f[0];
    $('feelFaces').style.display = ''; $('feelWhy').style.display = 'none'; $('feelThanks').style.display = 'none'; $('feelSkip').textContent = 'Skip';
    $('feelChips').innerHTML = f[1].map(t => `<button>${t}</button>`).join('');
    const thanks = () => { $('feelFaces').style.display = 'none'; $('feelWhy').style.display = 'none'; $('feelThanks').style.display = ''; $('feelSkip').textContent = 'Close'; FX.tick(); };
    let rating = 0;
    $('feelFaces').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; rating = +b.dataset.r; Stats.setFeel(key, rating);
      if (rating <= 2) { $('feelFaces').style.display = 'none'; $('feelWhy').style.display = ''; } else thanks();   // happy answers finish in one tap
    };
    $('feelChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; Stats.setFeel(key, rating, b.textContent); thanks(); };
    $('feelSkip').onclick = () => { if (!Stats.hasFeel(key)) Stats.setFeel(key, 0, 'skipped'); closeModal('feelm'); };
    $('feelSend').onclick = async () => { const r = await Stats.send(Stats.report()); $('feelSend').textContent = r === 'copied' ? 'Copied! Paste it to the developer' : r === 'shared' ? 'Thanks!' : 'Send to the developer'; };
    openModal('feelm');
  }

  // Challenges carry the sender's chosen name (a nickname, nothing else). Asked once.
  function askName(cb) {
    if (save.name) { cb(); return; }
    $('nameInput').value = '';
    const done = () => { save.name = Duel.clean($('nameInput').value || 'A friend'); persist(); closeModal('namem'); cb(); };
    $('nameOk').onclick = done; $('nameInput').onkeydown = e => { if (e.key === 'Enter') done(); };
    openModal('namem'); setTimeout(() => $('nameInput').focus(), 250);
  }
  const shareText = async text => { const r = await Stats.send(text); return r; };
  function openModal(id) { $(id).classList.add('show'); }
  function closeModal(id) { $(id).classList.remove('show'); }

  function picker(o) {
    $('p-title').textContent = o.title;
    const shown = Math.min(o.unlocked + 3, 150);
    let html = '';
    for (let i = 1; i <= shown; i++) {
      const locked = i > o.unlocked, cls = 'tile' + (i === o.current ? ' cur' : '') + (locked ? ' lock' : '');
      html += `<button class="${cls}" data-l="${i}">${i}<i>${locked ? '' : starText(o.best[i] || 0)}</i></button>`;
    }
    $('p-grid').innerHTML = html;
    $('p-grid').onclick = e => {
      const t = e.target.closest('.tile'); if (!t) return;
      closeModal('picker'); o.onPick(+t.dataset.l);
    };
    openModal('picker');
    const cur = $('p-grid').querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'center' });
  }
  $('picker').addEventListener('click', e => { if (e.target === $('picker')) closeModal('picker'); });
  $('about').addEventListener('click', e => { if (e.target === $('about')) closeModal('about'); });

  // ---- home ----
  function refreshHome() {
    const nb = Object.keys(save.badges || {}).length;
    $('routeMeta').textContent = `Level ${save.level} · ${sum(save.best)} ★` + (nb ? ` · ${nb} badge${nb > 1 ? 's' : ''}` : '');
    $('splitMeta').textContent = `Level ${save.split.level} · ${sum(save.split.best)} ★`;
    $('placeMeta').textContent = `Level ${save.place.level} · ${sum(save.place.best)} ★`;
    const key = WW.dailySeed(), dr = save.daily[key], ds = save.dailySplit[key], dp = save.dailyPlace[key];
    $('rushSt').textContent = save.rushBest ? 'Best ' + save.rushBest : 'Play ›';
    $('dailyRouteSt').textContent = dr ? starText(dr, 3) : 'Play ›';
    $('dailySplitSt').textContent = ds ? starText(ds, 3) : 'Play ›';
    $('dailyPlaceSt').textContent = dp ? starText(dp, 3) : 'Play ›';
    $('soundBtn').textContent = save.sound ? 'Sound on' : 'Sound off';
    const p = Chip.progress(save);
    $('chipTitle').textContent = `Your chip: ${p.pct}% powered up`;
    $('chipNext').textContent = p.next ? `Next: ${p.next[1]} at ${Math.ceil(p.next[0] * p.total)} \u2605 \u00b7 ${p.stars} so far` : `${p.stars} \u2605 \u00b7 shipped!`;
    $('chipFill').style.width = Math.max(2, p.pct) + '%';
  }
  // "Your chip": every star lights a tile on the die; milestones are real tape-out stages
  function showChip() {
    const p = Chip.progress(save);
    $('die').innerHTML = Chip.svg(save);
    $('chipmTitle').textContent = p.pct >= 100 ? 'IT\u2019S ALIVE!' : `Your chip: ${p.pct}%`;
    $('chipmText').textContent = `${p.stars} of ${p.total} stars. Earn stars in Split, Place and Route to light up the die.`;
    $('miles').innerHTML = Chip.MILESTONES.map(m => `<li class="${p.frac >= m[0] ? 'done' : ''}">${m[1]} \u00b7 ${Math.ceil(m[0] * p.total)} \u2605</li>`).join('');
    openModal('chipm');
  }
  $('chipBar').onclick = showChip; $('chipClose').onclick = () => closeModal('chipm');
  $('chipm').addEventListener('click', e => { if (e.target === $('chipm')) closeModal('chipm'); });

  // playtest report: counts only, nothing is sent unless the tester taps Send
  function showFeedback() {
    [...$('rating').children].forEach(b => b.classList.toggle('on', +b.dataset.r === Stats.data.rating));
    closeModal('about'); openModal('feedback');
  }
  $('rating').onclick = e => { const b = e.target.closest('button'); if (!b) return; Stats.setRating(+b.dataset.r); [...$('rating').children].forEach(x => x.classList.toggle('on', x === b)); FX.tick(); };
  $('feedbackBtn').onclick = showFeedback; $('feedbackClose').onclick = () => closeModal('feedback');
  $('feedbackSend').onclick = async () => { const r = await Stats.send(Stats.report()); $('feedbackSend').textContent = r === 'copied' ? 'Copied! Paste it to me' : r === 'shared' ? 'Thanks!' : 'Send report'; setTimeout(() => ($('feedbackSend').textContent = 'Send report'), 3000); };
  $('feedback').addEventListener('click', e => { if (e.target === $('feedback')) closeModal('feedback'); });
  $('goRush').onclick = () => { FX.unlock(); show('route', { rush: true }); };
  $('goRoute').onclick = () => { FX.unlock(); show('route', {}); };
  $('goSplit').onclick = () => { FX.unlock(); show('split', {}); };
  $('dailyRoute').onclick = () => { FX.unlock(); show('route', { daily: true }); };
  $('dailySplit').onclick = () => { FX.unlock(); show('split', { daily: true }); };
  $('goPlace').onclick = () => { FX.unlock(); show('place', {}); };
  $('dailyPlace').onclick = () => { FX.unlock(); show('place', { daily: true }); };
  document.querySelectorAll('[data-home]').forEach(b => (b.onclick = () => show('home')));
  $('soundBtn').onclick = () => { save.sound = !save.sound; FX.setSound(save.sound); persist(); refreshHome(); if (save.sound) FX.tick(); };
  $('aboutBtn').onclick = () => openModal('about');
  $('aboutClose').onclick = () => closeModal('about');

  const app = { save, persist, show, win, picker, starText, openModal, closeModal, $, stats: Stats, askName, shareText };
  RouteUI.init(app); SplitUI.init(app); PlaceUI.init(app);
  refreshHome();

  // ---- incoming challenge links: #duel=... ----
  function showIncoming(inc) {
    if (!inc) return;
    const ok = !inc.error;
    $('duelTitle').textContent = ok ? `${inc.name} challenges you!` : 'Challenge problem';
    $('duelText').textContent = ok ? `${inc.name} routed ${inc.label} for ${inc.cost} (machine ${inc.puzzle.par}). Same board, cheaper wiring wins. Can you beat it?` : inc.error;
    $('duelAccept').style.display = $('duelWatch').style.display = ok ? '' : 'none';
    $('duelAccept').onclick = () => { closeModal('duelm'); FX.unlock(); show('route', { duel: inc }); };
    $('duelWatch').onclick = () => { closeModal('duelm'); FX.unlock(); show('route', { duel: inc, watch: true }); };
    $('duelClose').onclick = () => { closeModal('duelm'); Duel.clear(); };
    openModal('duelm');
  }
  showIncoming(Duel.fromLocation());
  window.addEventListener('hashchange', () => showIncoming(Duel.fromLocation()));

  if (window.Ads) Ads.init();   // native app only; a no-op on the web

  // Works offline and installs to the home screen.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  return app;
})();
