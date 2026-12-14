// The opening page, made alive:
// - floating polaroids of real memories on both sides (a fan on phones), swapping every few seconds
// - a ticking countdown (days · hours · minutes · seconds)
// - live counts of wishes, photos and videos
// - "● 3 people here now" and a ticker of the latest wishes and uploads
// - a little toast + petals when someone adds a wish or photos while you're looking
// - soft golden sparkles drifting up behind everything
const Hero = (() => {
  const POLL_MS = 20000, SWAP_MS = 4500;
  const visitorId = (() => {
    try {
      let id = sessionStorage.getItem('memorybook-visitor');
      if (!id) { id = Math.random().toString(36).slice(2, 12); sessionStorage.setItem('memorybook-visitor', id); }
      return id;
    } catch { return Math.random().toString(36).slice(2, 12); }
  })();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let data = null, known = null, tickTimer = 0, swapTimer = 0, tickerTimer = 0, pollTimer = 0;
  let photos = [], slots = [], events = [], tickerIndex = 0;

  // ---------- Helpers ----------
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function ago(iso) {
    const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 172800) return 'yesterday';
    if (s < 30 * 86400) return `${Math.floor(s / 86400)} days ago`;
    return formatDate(iso.slice(0, 10));
  }
  function countUp(node, to) {
    const from = Number(node.dataset.n || 0);
    node.dataset.n = to;
    if (reduceMotion || from === to) { node.textContent = to; return; }
    const t0 = performance.now(), dur = 1200;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      node.textContent = Math.round(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- Countdown ----------
  function renderCountdown() {
    const box = $('countdown');
    clearInterval(tickTimer);
    const date = data.settings.weddingDate;
    if (!date) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const [y, m, d] = date.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const unit = (key, label) => el('span', { class: 'cd-unit' }, el('b', { 'data-k': key }, '0'), el('i', {}, label));
    const left = CountdownCard.daysLeft(date);
    if (left < 0) {
      box.classList.remove('today'); box.classList.add('live-count', 'married');
      box.replaceChildren(el('span', { class: 'cd-married' }, '💍 Happily married for ', el('b', {}, -left), -left === 1 ? ' day' : ' days'));
      return;
    }
    if (left === 0) {
      box.classList.remove('married'); box.classList.add('live-count', 'today');
      box.replaceChildren(el('span', { class: 'cd-married' }, el('b', {}, 'Today'), ' is the day! 🎉'));
      return;
    }
    box.classList.remove('married', 'today'); box.classList.add('live-count');
    box.title = "Tap for today's countdown card";
    box.replaceChildren(unit('d', 'days'), el('span', { class: 'cd-sep' }, ':'), unit('h', 'hours'), el('span', { class: 'cd-sep' }, ':'), unit('m', 'min'), el('span', { class: 'cd-sep' }, ':'), unit('s', 'sec'));
    const tick = () => {
      let ms = Math.max(0, target - new Date());
      const parts = { d: Math.floor(ms / 86400000), h: Math.floor(ms / 3600000) % 24, m: Math.floor(ms / 60000) % 60, s: Math.floor(ms / 1000) % 60 };
      for (const [k, v] of Object.entries(parts)) {
        const b = box.querySelector(`[data-k="${k}"]`);
        const txt = k === 'd' ? String(v) : String(v).padStart(2, '0');
        if (b && b.textContent !== txt) {
          b.textContent = txt;
          b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip');
        }
      }
      if (ms === 0) renderCountdown();
    };
    tick();
    tickTimer = setInterval(tick, 1000);
  }

  // ---------- Floating polaroids ----------
  function pickPhotos() {
    const mem = data.memories.filter((m) => m.type === 'image').map((m) => ({ src: `/uploads/${m.file}`, cap: m.chapter || '' }));
    const wish = data.wishes.flatMap((w) => w.photos.map((p) => ({ src: `/uploads/${p}`, cap: `from ${w.name}` })));
    return shuffle([...mem, ...wish]);
  }
  function renderPhotos() {
    photos = pickPhotos();
    clearInterval(swapTimer);
    const boxes = [$('hero-photos-l'), $('hero-photos-r'), $('hero-fan')];
    if (!photos.length) { boxes.forEach((b) => b.replaceChildren()); slots = []; return; }
    slots = [];
    let k = 0;
    const make = (cls) => {
      const p = photos[k++ % photos.length];
      const img = el('img', { src: thumb(p.src, 600), alt: '', loading: 'lazy' });
      const cap = el('figcaption', {}, p.cap);
      const fig = el('figure', { class: `hp ${cls}`, onclick: () => openAll(img.getAttribute('src')) }, img, cap);
      slots.push({ fig, img, cap });
      return fig;
    };
    $('hero-photos-l').replaceChildren(make('a'), make('b'), make('c'));
    $('hero-photos-r').replaceChildren(make('a'), make('b'), make('c'));
    $('hero-fan').replaceChildren(make('a'), make('b'), make('c'));
    if (photos.length > slots.length / 2 && !reduceMotion) {
      let next = k;
      swapTimer = setInterval(() => {
        const s = slots[Math.floor(Math.random() * slots.length)];
        if (!s.fig.offsetParent) return; // hidden on this screen size
        const p = photos[next++ % photos.length];
        s.fig.classList.add('swap');
        setTimeout(() => {
          s.img.src = thumb(p.src, 600); s.cap.textContent = p.cap;
          s.img.onload = () => s.fig.classList.remove('swap');
          setTimeout(() => s.fig.classList.remove('swap'), 900);
        }, 450);
      }, SWAP_MS);
    }
  }
  function openAll(src) {
    const items = [
      ...data.memories.filter((m) => m.type === 'image').map((m) => ({ src: `/uploads/${m.file}`, caption: m.chapter })),
      ...data.wishes.flatMap((w) => w.photos.map((p) => ({ src: `/uploads/${p}`, caption: `From ${w.name}` }))),
    ];
    const plain = src.split('?')[0];
    openLightbox(items, Math.max(0, items.findIndex((i) => i.src === plain)));
  }

  // ---------- Stats & activity ----------
  function renderStats() {
    const v = data.memories.filter((m) => m.type === 'video').length;
    const p = data.memories.length - v + data.wishes.reduce((n, w) => n + w.photos.length, 0);
    const box = $('hero-stats');
    if (!box.children.length) {
      const stat = (key, emoji, label) => el('span', { class: 'hs' }, emoji, ' ', el('b', { 'data-s': key }, '0'), ' ', el('span', { 'data-l': key }, label));
      box.replaceChildren(stat('w', '💌', 'wishes'), stat('p', '📸', 'photos'), stat('v', '🎬', 'videos'));
    }
    const set = (k, n, one, many) => { countUp(box.querySelector(`[data-s="${k}"]`), n); box.querySelector(`[data-l="${k}"]`).textContent = n === 1 ? one : many; };
    set('w', data.wishes.length, 'wish', 'wishes');
    set('p', p, 'photo', 'photos');
    set('v', v, 'video', 'videos');
    box.querySelectorAll('.hs')[2].classList.toggle('hidden', !v);
  }

  function buildEvents() {
    const out = data.wishes.map((w) => ({ at: w.createdAt, text: `💌 ${w.name} left a wish` }));
    // Group uploads by who + chapter + day, so 40 photos read as one line.
    const groups = new Map();
    for (const m of data.memories) {
      const key = `${m.by || ''}|${m.chapter || ''}|${(m.createdAt || '').slice(0, 10)}`;
      const g = groups.get(key) || { at: m.createdAt, by: m.by, chapter: m.chapter, p: 0, v: 0 };
      if (m.createdAt > g.at) g.at = m.createdAt;
      m.type === 'video' ? g.v++ : g.p++;
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      const what = [g.p && `${g.p} photo${g.p > 1 ? 's' : ''}`, g.v && `${g.v} video${g.v > 1 ? 's' : ''}`].filter(Boolean).join(' & ');
      out.push({ at: g.at, text: `${g.v && !g.p ? '🎬' : '📸'} ${g.by || 'Someone'} added ${what}${g.chapter ? ` to ${g.chapter}` : ''}` });
    }
    return out.filter((e) => e.at).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12);
  }
  function renderTicker() {
    events = buildEvents();
    const box = $('activity');
    clearInterval(tickerTimer);
    box.classList.toggle('hidden', !events.length);
    if (!events.length) return;
    tickerIndex = 0;
    const show = () => {
      const e = events[tickerIndex % events.length];
      const line = el('span', { class: 'act-line' }, e.text, el('em', {}, ` · ${ago(e.at)}`));
      const old = box.querySelector('.act-line');
      if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 500); }
      box.append(line);
      tickerIndex++;
    };
    box.querySelectorAll('.act-line').forEach((n) => n.remove());
    show();
    if (events.length > 1) tickerTimer = setInterval(show, 4200);
  }

  // ---------- Live: people here now + new arrivals ----------
  async function poll() {
    try {
      const live = await api(`/api/live?id=${visitorId}`);
      const pill = $('live-pill');
      pill.classList.remove('hidden');
      $('live-text').textContent = live.online > 1 ? `${live.online} people here now` : 'Live';
      if (known && (live.wishes > known.wishes || live.memories > known.memories)) {
        const newWishes = live.wishes - known.wishes, newMem = live.memories - known.memories;
        await refreshBook();
        const latest = buildEvents()[0];
        toast(latest ? latest.text : newWishes > 0 ? '💌 A new wish just arrived' : `📸 ${newMem} new memories just arrived`);
      }
      known = live;
    } catch {}
  }
  function toast(text) {
    const t = el('div', { class: 'live-toast', role: 'status' }, el('span', { class: 'live-dot' }), text, el('em', {}, ' · just now'));
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    if (typeof petals === 'function') petals(10);
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 500); }, 5200);
  }
  function startPolling() {
    if (pollTimer) return;
    poll();
    pollTimer = setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  }

  // ---------- Sparkles ----------
  function startSparkles() {
    const cv = $('hero-sparkles');
    if (!cv || reduceMotion) return;
    const ctx = cv.getContext('2d');
    let w = 0, h = 0, dots = [], visible = true, raf = 0;
    const resize = () => {
      const r = cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(60, (w * h) / 22000));
      dots = Array.from({ length: n }, () => newDot(true));
    };
    const newDot = (anywhere) => ({
      x: Math.random() * w, y: anywhere ? Math.random() * h : h + 10, r: 1 + Math.random() * 3.2,
      vy: 8 + Math.random() * 22, sway: Math.random() * 6, a: 0.25 + Math.random() * 0.55, heart: Math.random() < 0.12,
      hue: Math.random() < 0.7 ? '201,160,80' : '196,90,124',
    });
    let last = 0;
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (!visible || document.hidden) { last = t; return; }
      const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.y -= d.vy * dt;
        const x = d.x + Math.sin(t / 1400 + d.sway) * 10;
        const tw = 0.6 + 0.4 * Math.sin(t / 500 + d.sway * 3);
        if (d.y < -10) Object.assign(d, newDot(false));
        ctx.fillStyle = `rgba(${d.hue},${d.a * tw})`;
        if (d.heart) { ctx.font = `${8 + d.r * 3}px serif`; ctx.fillText('♥', x, d.y); }
        else {
          ctx.beginPath(); ctx.arc(x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `rgba(${d.hue},${d.a * tw * 0.18})`;
          ctx.beginPath(); ctx.arc(x, d.y, d.r * 3.2, 0, Math.PI * 2); ctx.fill();
        }
      }
    };
    new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(cv.parentElement);
    addEventListener('resize', resize);
    resize();
    raf = requestAnimationFrame(draw);
  }

  // ---------- Entry ----------
  let started = false;
  function render(d) {
    data = d;
    renderCountdown();
    renderPhotos();
    renderStats();
    renderTicker();
    if (!started) {
      started = true;
      known = { wishes: d.wishes.length, memories: d.memories.length };
      startSparkles();
      startPolling();
    } else {
      known = { ...(known || {}), wishes: d.wishes.length, memories: d.memories.length };
    }
  }
  return { render, toast };
})();
