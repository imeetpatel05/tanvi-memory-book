// Magic: the small touches that make opening the book feel special.
//  - fireflies: soft golden lights drifting on a canvas
//  - intro: a candlelit "Dear Tanvi..." moment after the envelope opens
//  - sparkles: a little gold burst wherever someone taps
//  - risingHearts: hearts that float up when the end of the book is reached
const Magic = (() => {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Fireflies ----------
  function fireflies(canvas, { count = 40, alpha = 1, hearts = 0.15, glow = '255, 226, 160', core = '255, 244, 214' } = {}) {
    if (reduce || !canvas.getContext) return { stop() {} };
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, raf = 0, stopped = false;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener('resize', fit);
    const dots = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.00012, vy: -0.00004 - Math.random() * 0.00012,
      ph: Math.random() * Math.PI * 2, sp: 0.6 + Math.random() * 1.4, heart: Math.random() < hearts,
    }));
    let last = performance.now();
    function heart(x, y, s) {
      ctx.beginPath();
      ctx.moveTo(x, y + s * 0.35);
      ctx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.45, y - s * 1.1, x, y - s * 0.45);
      ctx.bezierCurveTo(x + s * 0.45, y - s * 1.1, x + s, y - s * 0.4, x, y + s * 0.35);
      ctx.fill();
    }
    function tick(now) {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      if (document.hidden) { last = now; return; }
      const dt = Math.min(now - last, 60); last = now;
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.x += d.vx * dt + Math.sin(now / 2400 + d.ph) * 0.00006 * dt;
        d.y += d.vy * dt;
        if (d.y < -0.03) { d.y = 1.03; d.x = Math.random(); }
        if (d.x < -0.03) d.x = 1.03; else if (d.x > 1.03) d.x = -0.03;
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now / 1000 * d.sp + d.ph));
        const x = d.x * w, y = d.y * h, R = d.r * 5;
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, `rgba(${glow}, ${0.55 * tw * alpha})`);
        g.addColorStop(1, `rgba(${glow}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = d.heart ? `rgba(240, 150, 165, ${0.9 * tw * alpha})` : `rgba(${core}, ${0.95 * tw * alpha})`;
        if (d.heart) heart(x, y, d.r * 2.6);
        else { ctx.beginPath(); ctx.arc(x, y, d.r * 0.7, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    raf = requestAnimationFrame(tick);
    return { stop() { stopped = true; cancelAnimationFrame(raf); window.removeEventListener('resize', fit); } };
  }

  // ---------- Candlelit intro ----------
  // Lines appear word by word, then the screen blooms into light.
  // The first visit gets the full message; later visits a shorter one.
  // A tap anywhere skips it.
  function intro({ bride, people }, done) {
    if (reduce) { done(); return; }
    let seen = false;
    try { seen = !!localStorage.getItem('mb_intro_seen'); localStorage.setItem('mb_intro_seen', '1'); } catch { /* private mode */ }
    const who = people >= 2 ? `${people} people who love you` : 'everyone who loves you';
    const lines = seen
      ? [`Welcome back, ${bride}`, 'your memories missed you ♥']
      : [`Dear ${bride},`, 'some moments are too precious to let fade…', `so ${who}`, 'kept a little piece of their heart here.', '♥'];
    const canvas = el('canvas', { class: 'intro-fx', 'aria-hidden': 'true' });
    const box = el('div', { class: 'intro-lines' });
    const skip = el('div', { class: 'intro-skip' }, 'Tap to skip');
    const root = el('div', { class: 'intro', role: 'presentation' }, canvas, el('div', { class: 'intro-glow' }), box, skip);
    document.body.append(root);
    const fx = fireflies(canvas, { count: 55, hearts: 0.2 });

    let t = 500, finished = false;
    const timers = [];
    lines.forEach((text, li) => {
      const words = text.split(' ');
      const line = el('p', { class: `intro-line${li === 0 ? ' first' : ''}${text === '♥' ? ' heart' : ''}` },
        ...words.flatMap((word, wi) => [el('span', { style: `--wd:${wi * 130}ms` }, word), wi < words.length - 1 ? ' ' : '']));
      box.append(line);
      timers.push(setTimeout(() => line.classList.add('in'), t));
      t += 450 + words.length * 130 + (li === 0 ? 600 : 750);
    });
    t += seen ? 500 : 900;
    requestAnimationFrame(() => root.classList.add('on'));
    timers.push(setTimeout(finish, t));
    root.addEventListener('pointerdown', finish);

    function finish() {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      root.classList.add('bloom');
      done();
      setTimeout(() => { fx.stop(); root.remove(); }, 1500);
    }
  }

  // ---------- Tap / cursor sparkles ----------
  function sparkles(scope) {
    if (reduce) return;
    const make = (x, y, n, spread) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = spread * (0.4 + Math.random() * 0.6);
        const s = el('span', {
          class: `spark${Math.random() < 0.25 ? ' h' : ''}`, 'aria-hidden': 'true',
          style: `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 10}px;--sz:${0.6 + Math.random() * 0.8}`,
        }, Math.random() < 0.25 ? '♥' : '');
        document.body.append(s);
        setTimeout(() => s.remove(), 1000);
      }
    };
    document.addEventListener('pointerdown', (e) => {
      if (!scope.contains(e.target)) return;
      make(e.clientX, e.clientY, 9, 46);
    }, { passive: true });
    let lastMove = 0;
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !scope.contains(e.target)) return;
      const now = performance.now();
      if (now - lastMove < 70) return;
      lastMove = now;
      make(e.clientX, e.clientY, 1, 18);
    }, { passive: true });
  }

  // ---------- Hearts rising at the end of the book ----------
  function risingHearts(target) {
    if (reduce || !('IntersectionObserver' in window)) return;
    let lastRun = 0;
    new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting) || Date.now() - lastRun < 8000) return;
      lastRun = Date.now();
      const layer = el('div', { class: 'rise-hearts', 'aria-hidden': 'true' });
      for (let i = 0; i < 18; i++) {
        layer.append(el('span', {
          style: `left:${5 + Math.random() * 90}%;--dur:${3.5 + Math.random() * 3}s;--delay:${Math.random() * 1.6}s;--sz:${14 + Math.random() * 18}px;--sway:${(Math.random() - 0.5) * 80}px`,
        }, Math.random() < 0.3 ? '💛' : '♥'));
      }
      document.body.append(layer);
      setTimeout(() => layer.remove(), 9000);
    }, { threshold: 0.6 }).observe(target);
  }

  return { reduce, fireflies, intro, sparkles, risingHearts };
})();
