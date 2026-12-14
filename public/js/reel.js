// The big slideshow: every wish, full screen, one after another. Wishes show as
// handwritten notes with their photo; voice-only wishes play aloud while the
// background music dips under them.
// Usage: Reel.open(bookData, music)  — music is window.bookMusic (optional).
const Reel = (() => {
  const T = { title: 5500, letter: 9000, chapter: 3800, photo: 4800, collage: 6500, end: Infinity };
  const KB = ['kb-in', 'kb-out', 'kb-left', 'kb-right', 'kb-up', 'kb-down'];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clip = (s, n) => (s.length > n ? s.slice(0, s.lastIndexOf(' ', n) > n * 0.6 ? s.lastIndexOf(' ', n) : n).trim() + '…' : s);

  let root, stage, fill, counter, label, ticks, pauseFlash, hintBox;
  let slides = [], i = 0, elapsed = 0, paused = false, last = 0, raf = 0, hideTimer = 0;
  let current = null, media = null, music = null, musicWasOn = false, pushed = false;

  // ---------- Build the running order ----------
  // Just the wishes: a title card, every wish one after another, and the end.
  // (Photos and videos live in the Memories section of the book.)
  function build(data) {
    const s = data.settings;
    const bride = firstName(s.brideName) || 'You';
    const wishes = data.wishes.filter((w) => w.message || w.photos.length || w.voice);
    const list = [{ kind: 'title', dur: T.title, chapter: '', bride, date: formatDate(s.weddingDate), people: wishes.length }];
    // A little quote for her after every few wishes.
    let q = 0;
    if (wishes.length) wishes.forEach((w, k) => {
      list.push(wishSlide(w));
      if (k % 3 === 1 && k < wishes.length - 1) list.push({ kind: 'quote', dur: 5500, chapter: 'For you', text: Quotes.ofDay(s, 10 + q++) });
    });
    else list.push({ kind: 'chapter', dur: T.chapter, chapter: 'Wishes', num: null, title: 'No wishes yet', sub: 'Be the first to leave one 💌' });
    list.push({ kind: 'end', dur: T.end, chapter: '', bride, people: wishes.length });
    return list;
  }

  function wishSlide(w) {
    const voiceOnly = w.voice && !w.message;
    const text = w.message ? clip(w.message, 280) : '';
    return {
      kind: 'wish', chapter: 'Wishes', name: w.name, relation: w.relation, text,
      photo: w.photos[0] ? `/uploads/${w.photos[0]}` : null,
      voice: voiceOnly ? `/uploads/${w.voice}` : null,
      dur: voiceOnly ? 15000 : Math.min(12000, 5000 + text.length * 30),
      tilt: (Math.random() * 6 - 3).toFixed(1),
    };
  }

  // ---------- Slide views ----------
  function view(sl) {
    switch (sl.kind) {
      case 'title':
        return el('div', { class: 'r-card r-title' },
          el('div', { class: 'r-eyebrow' }, 'Wishes for'),
          el('h1', {}, sl.bride),
          sl.date ? el('div', { class: 'r-date' }, sl.date) : null,
          el('div', { class: 'r-orn' }, '✦ ✦ ✦'),
          sl.people ? el('p', {}, `from ${sl.people} ${sl.people === 1 ? 'person' : 'people'} who love you`) : null);
      case 'letter':
        return el('div', { class: 'r-card r-letter' },
          el('div', { class: 'r-paper' }, el('p', {}, sl.text), sl.from ? el('div', { class: 'r-sign' }, `— ${sl.from}`) : null));
      case 'chapter':
        return el('div', { class: 'r-card r-chapter' },
          sl.num ? el('div', { class: 'r-num' }, `Chapter ${toWords(sl.num)}`) : el('div', { class: 'r-num' }, '♥'),
          el('h2', {}, sl.title),
          el('div', { class: 'r-line' }),
          sl.sub ? el('div', { class: 'r-sub' }, sl.sub) : null);
      case 'photo': {
        const img = el('img', { class: `r-photo ${sl.kb}`, src: sl.src, alt: '', style: `animation-duration:${sl.dur + 1500}ms` });
        img.onload = () => {
          // Fill the screen when the shapes are close; otherwise show it whole over a soft blur.
          const ar = img.naturalWidth / img.naturalHeight, sr = innerWidth / innerHeight;
          img.classList.toggle('cover', Math.abs(Math.log(ar / sr)) < 0.28);
        };
        return el('div', { class: 'r-media' }, el('div', { class: 'r-blur', style: `background-image:url("${sl.src}")` }), img);
      }
      case 'collage':
        return el('div', { class: 'r-collage' },
          el('div', { class: 'r-blur', style: `background-image:url("${sl.srcs[1]}")` }),
          sl.srcs.map((src, k) => el('figure', { class: `polaroid p${k + 1}` }, el('img', { src, alt: '' }))));
      case 'video':
        return el('div', { class: 'r-media r-video' }, el('video', { src: sl.src, playsinline: true, preload: 'auto' }));
      case 'wish':
        return el('div', { class: `r-wish${sl.photo ? '' : ' no-photo'}` },
          sl.photo ? el('figure', { class: 'polaroid big', style: `--tilt:${sl.tilt}deg` }, el('img', { src: sl.photo, alt: '' }),
            el('figcaption', {}, sl.name)) : null,
          el('div', { class: 'r-note', style: `--tilt:${-sl.tilt / 2}deg` },
            sl.voice ? [el('div', { class: 'r-voice' }, el('span'), el('span'), el('span'), el('span'), el('span')),
              el('p', {}, 'a voice note for you')] : el('p', {}, `“${sl.text}”`),
            el('div', { class: 'r-from' }, sl.name),
            sl.relation ? el('div', { class: 'r-rel' }, sl.relation) : null,
            sl.voice ? el('audio', { src: sl.voice, preload: 'auto' }) : null));
      case 'quote':
        return el('div', { class: 'r-card r-quote' },
          el('div', { class: 'r-orn' }, '❝'),
          el('p', {}, sl.text),
          el('div', { class: 'r-line' }));
      case 'end':
        return el('div', { class: 'r-card r-end' },
          el('div', { class: 'r-eyebrow' }, 'Made with love'),
          el('h2', {}, sl.people ? `by ${sl.people} ${sl.people === 1 ? 'person' : 'people'}, for ${sl.bride}` : `for ${sl.bride}`),
          el('div', { class: 'r-orn' }, '♥'),
          el('div', { class: 'row', style: 'justify-content:center' },
            el('button', { type: 'button', class: 'btn', onclick: (e) => { e.stopPropagation(); go(0); } }, '↺ Watch again'),
            el('button', { type: 'button', class: 'btn ghost light', onclick: (e) => { e.stopPropagation(); close(); } }, 'Back to the book')));
    }
    return el('div');
  }

  const toWords = (n) => ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] || String(n);
  const FX = { quote: 'fx-zoom', title: 'fx-fade', letter: 'fx-rise', chapter: 'fx-zoom', photo: ['fx-fade', 'fx-slide', 'fx-fade'], collage: 'fx-fade', video: 'fx-fade', wish: 'fx-rise', end: 'fx-fade' };

  // ---------- Playback ----------
  function go(n) {
    if (n < 0 || n >= slides.length) return;
    stopMedia();
    i = n;
    elapsed = 0;
    const sl = slides[i];
    const fx = Array.isArray(FX[sl.kind]) ? pick(FX[sl.kind]) : FX[sl.kind];
    const next = el('div', { class: `r-slide ${fx}` }, view(sl));
    stage.append(next);
    const prev = current;
    current = next;
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.add('on')));
    if (prev) { prev.classList.add('off'); setTimeout(() => prev.remove(), 1200); }

    media = next.querySelector('video, audio');
    if (media) startMedia(sl);
    label.textContent = sl.chapter || '';
    counter.textContent = `${i + 1} / ${slides.length}`;
    preload(i + 1); preload(i + 2);
    paint();
  }

  function startMedia(sl) {
    const m = media;
    m.addEventListener('loadedmetadata', () => { if (isFinite(m.duration)) sl.dur = Math.min(m.duration * 1000 + 600, 180000); });
    m.addEventListener('ended', () => { if (media === m) next(); });
    m.addEventListener('error', () => { if (media === m) { sl.dur = 1500; } });
    if (music) music.duck(true);
    if (!paused) m.play().catch(() => { m.muted = true; m.play().catch(() => {}); });
  }

  function stopMedia() {
    if (media) { media.pause(); media = null; if (music) music.duck(false); }
  }

  function preload(n) {
    const sl = slides[n];
    if (!sl) return;
    for (const src of [sl.src, sl.photo, ...(sl.srcs || [])]) if (src && sl.kind !== 'video') new Image().src = src;
  }

  function next() { if (i < slides.length - 1) go(i + 1); }
  function prev() { go(Math.max(0, i - 1)); }

  function setPaused(p) {
    paused = p;
    root.classList.toggle('paused', p);
    if (media) p ? media.pause() : media.play().catch(() => {});
    pauseFlash.textContent = p ? '❚❚' : '▶';
    pauseFlash.classList.remove('flash'); void pauseFlash.offsetWidth; pauseFlash.classList.add('flash');
  }

  function loop(t) {
    const dt = last ? t - last : 0;
    last = t;
    if (!paused && current) {
      const sl = slides[i];
      // Videos and voice notes move on when they end ('ended' event); this is the safety net.
      if (media && isFinite(media.duration) && media.duration) elapsed = media.currentTime * 1000;
      else elapsed += dt;
      if (elapsed >= sl.dur) next();
      paint();
    }
    raf = requestAnimationFrame(loop);
  }

  function paint() {
    const sl = slides[i];
    const frac = sl.dur === Infinity ? 1 : Math.min(1, elapsed / sl.dur);
    fill.style.width = `${((i + frac) / slides.length) * 100}%`;
  }

  // ---------- Open / close ----------
  function open(data, bookMusic) {
    if (root) return;
    music = bookMusic || null;
    slides = build(data);
    paused = false; last = 0; current = null;

    fill = el('div', { class: 'r-fill' });
    ticks = el('div', { class: 'r-ticks' }, slides.map((s, k) => s.kind === 'chapter' ? el('span', { style: `left:${(k / slides.length) * 100}%` }) : null));
    label = el('div', { class: 'r-label' });
    counter = el('div', { class: 'r-counter' });
    pauseFlash = el('div', { class: 'r-pause' });
    stage = el('div', { class: 'r-stage' });
    const musicBtn = el('button', { type: 'button', title: 'Music (M)', class: music && music.el.src ? '' : 'hidden', onclick: (e) => { e.stopPropagation(); music.toggle(); } }, '♪');
    hintBox = el('div', { class: 'r-hint' }, 'Tap the sides to skip · tap the middle to pause');

    root = el('div', { class: 'reel', role: 'dialog', 'aria-label': 'Slideshow' },
      stage,
      el('div', { class: 'r-zones' },
        el('div', { class: 'z-prev', onclick: prev }), el('div', { class: 'z-mid', onclick: () => setPaused(!paused) }), el('div', { class: 'z-next', onclick: next })),
      el('div', { class: 'r-chrome' },
        el('div', { class: 'r-bar' }, fill, ticks),
        el('div', { class: 'r-top' },
          el('div', { class: 'r-left' },
            el('button', { type: 'button', class: 'r-back', onclick: (e) => { e.stopPropagation(); close(); } }, '← Back'),
            el('div', {}, label, counter)),
          el('div', { class: 'r-btns' },
            musicBtn,
            document.fullscreenEnabled ? el('button', { type: 'button', title: 'Full screen (F)', onclick: (e) => { e.stopPropagation(); toggleFs(); } }, '⛶') : null,
            el('button', { type: 'button', title: 'Close (Esc)', onclick: (e) => { e.stopPropagation(); close(); } }, '✕')))),
      pauseFlash, hintBox);

    document.body.append(root);
    document.body.style.overflow = 'hidden';
    if (music) { musicWasOn = !music.el.paused; if (!musicWasOn) music.play(); }
    if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    document.addEventListener('keydown', onKey);
    root.addEventListener('mousemove', wake);
    root.addEventListener('touchstart', wake, { passive: true });
    wake();
    setTimeout(() => hintBox.classList.add('gone'), 4500);
    requestAnimationFrame(() => root.classList.add('open'));
    go(0);
    raf = requestAnimationFrame(loop);
    // Back button/gesture on phones closes the reel instead of leaving the book.
    pushed = location.hash !== '#slideshow';
    if (pushed) history.pushState({ reel: true }, '', '#slideshow');
  }
  window.addEventListener('popstate', () => { if (root && location.hash !== '#slideshow') close(true); });

  function close(fromHistory) {
    if (!root) return;
    stopMedia();
    cancelAnimationFrame(raf);
    clearTimeout(hideTimer);
    document.removeEventListener('keydown', onKey);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (music && !musicWasOn && !music.el.paused) music.toggle();
    root.classList.remove('open');
    const r = root;
    root = null;
    setTimeout(() => r.remove(), 400);
    document.body.style.overflow = '';
    if (!fromHistory) pushed ? history.back() : history.replaceState(null, '', location.pathname);
  }

  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else root.requestFullscreen().catch(() => {});
  }

  function wake() {
    if (!root) return;
    root.classList.remove('idle');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => root && root.classList.add('idle'), 2800);
  }

  function onKey(e) {
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
    else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
    else if (e.key === 'Escape' && !document.fullscreenElement) close();
    else if (e.key.toLowerCase() === 'm' && music) music.toggle();
    else if (e.key.toLowerCase() === 'f') toggleFs();
    else return;
    wake();
  }

  return { open, close };
})();
