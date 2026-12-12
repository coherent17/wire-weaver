// Older iPhones (Safari < 16) lack roundRect; the whole UI draws with it, so provide a fallback.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.max(0, Math.min(Array.isArray(r) ? r[0] : r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  };
}

// Sound, haptics and confetti. Everything is synthesised, so there are no asset files.
const FX = (function () {
  let ctx = null, soundOn = true, reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function audio() {
    if (!soundOn) return null;
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, dur, opts) {
    const c = audio(); if (!c) return;
    const o = Object.assign({ type: 'sine', vol: 0.07, delay: 0, to: 0 }, opts);
    const t0 = c.currentTime + o.delay;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type; osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(c.destination); osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

  const S = {
    tick() { tone(620, 0.07, { vol: 0.05 }); buzz(8); },
    link() { tone(523, 0.14, { vol: 0.06 }); tone(784, 0.2, { vol: 0.06, delay: 0.07 }); buzz(18); },
    note(i) { const sc = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], k = sc[Math.min(Math.max(0, i), sc.length - 1)]; tone(523.25 * Math.pow(2, k / 12), 0.24, { vol: 0.06 }); buzz(14); },
    flip() { tone(330, 0.16, { vol: 0.06, to: 560, type: 'triangle' }); buzz(10); },
    nope() { tone(180, 0.14, { vol: 0.05, type: 'square', to: 130 }); buzz([12, 40, 12]); },
    win(stars) {
      [523, 659, 784, 1047].slice(0, 2 + (stars || 1)).forEach((f, i) => tone(f, 0.35, { vol: 0.06, delay: i * 0.11 }));
      buzz([20, 40, 40]);
    },
  };

  // ---- confetti ----
  let parts = [], raf = 0;
  function confetti(n) {
    if (reduced) return;
    const cv = document.getElementById('fx'), c = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    const cols = ['#5eead4', '#a78bfa', '#fbbf24', '#f472b6', '#60a5fa', '#ffffff'];
    for (let i = 0; i < (n || 90); i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, sp = (9 + Math.random() * 11) * dpr;
      parts.push({ x: cv.width / 2, y: cv.height * 0.55, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        s: (5 + Math.random() * 6) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        c: cols[i % cols.length], life: 1 });
    }
    if (raf) return;
    (function frame() {
      c.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(p => {
        p.vy += 0.38 * dpr; p.vx *= 0.992; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= 0.009;
        c.save(); c.globalAlpha = Math.max(0, p.life); c.translate(p.x, p.y); c.rotate(p.r);
        c.fillStyle = p.c; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); c.restore();
      });
      parts = parts.filter(p => p.life > 0 && p.y < cv.height + 40);
      if (parts.length) raf = requestAnimationFrame(frame);
      else { raf = 0; c.clearRect(0, 0, cv.width, cv.height); }
    })();
  }

  return Object.assign({ confetti, unlock: () => { const was = soundOn; if (was) audio(); },
    setSound(v) { soundOn = !!v; }, get sound() { return soundOn; }, reduced }, S);
})();
