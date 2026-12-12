// App shell: saved progress, screen navigation, shared dialogs, home screen.
const App = (function () {
  const $ = id => document.getElementById(id);
  const KEY = 'wireweaver.v1';

  // ---- saved progress (localStorage; older single-game saves are upgraded in place) ----
  const save = { level: 1, best: {}, daily: {}, split: { level: 1, best: {} }, dailySplit: {}, sound: true };
  try {
    const old = JSON.parse(localStorage.getItem(KEY) || '{}');
    Object.assign(save, old);
    save.split = Object.assign({ level: 1, best: {} }, old.split);
  } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };
  FX.setSound(save.sound);

  const starText = (n, total) => '★'.repeat(n || 0) + (total ? '☆'.repeat(total - (n || 0)) : '');
  const sum = best => Object.values(best).reduce((a, b) => a + b, 0);

  // ---- screens ----
  const screens = { home: $('home'), route: $('route'), split: $('split') };
  const modules = { route: RouteUI, split: SplitUI };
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
    $('w-next').onclick = () => { closeModal('win'); o.next(); };
    $('w-extra').style.display = o.extra ? '' : 'none';
    $('w-share').style.display = o.share ? '' : 'none';
    $('w-extra').textContent = o.extra ? o.extra.label : '';
    $('w-extra').onclick = () => { closeModal('win'); o.extra.fn(); };
    $('w-share').textContent = 'Share';
    $('w-share').onclick = async () => {
      try {
        if (navigator.share) await navigator.share({ text: o.share });
        else { await navigator.clipboard.writeText(o.share); $('w-share').textContent = 'Copied!'; }
      } catch (e) {}
    };
    setTimeout(() => {
      $('win').classList.add('show');
      if (!o.quiet && o.stars >= 1) { FX.win(o.stars); FX.confetti(o.stars === 3 ? 110 : 45); }
    }, o.quiet ? 80 : (o.delay || 380));
  }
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
    $('routeMeta').textContent = `Level ${save.level} · ${sum(save.best)} ★`;
    $('splitMeta').textContent = `Level ${save.split.level} · ${sum(save.split.best)} ★`;
    const dr = save.daily[WW.dailySeed()], ds = save.dailySplit[WW.dailySeed()];
    $('dailyRouteSt').textContent = dr ? starText(dr, 3) : 'Play ›';
    $('dailySplitSt').textContent = ds ? starText(ds, 3) : 'Play ›';
    $('soundBtn').textContent = save.sound ? 'Sound on' : 'Sound off';
  }
  $('goRoute').onclick = () => { FX.unlock(); show('route', {}); };
  $('goSplit').onclick = () => { FX.unlock(); show('split', {}); };
  $('dailyRoute').onclick = () => { FX.unlock(); show('route', { daily: true }); };
  $('dailySplit').onclick = () => { FX.unlock(); show('split', { daily: true }); };
  document.querySelectorAll('[data-home]').forEach(b => (b.onclick = () => show('home')));
  $('soundBtn').onclick = () => { save.sound = !save.sound; FX.setSound(save.sound); persist(); refreshHome(); if (save.sound) FX.tick(); };
  $('aboutBtn').onclick = () => openModal('about');
  $('aboutClose').onclick = () => closeModal('about');

  const app = { save, persist, show, win, picker, starText, openModal, closeModal, $ };
  RouteUI.init(app); SplitUI.init(app);
  refreshHome();

  // Works offline and installs to the home screen.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  return app;
})();
