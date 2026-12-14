// Auto-playing slideshow at the top of the Memories section.
// Crossfades photos with slow pan-and-zoom, plays videos silently, shows the
// chapter name, a progress line and a thumbnail strip. Plays only while it is
// on screen, pauses on hover, and supports swipe, arrows and tapping to enlarge.
// createMemShow(root, items, { onOpen(i), onFull() }) — items: [{ src, type, chapter }]
function createMemShow(root, items, { onOpen = () => {}, onFull = null } = {}) {
  const PHOTO_MS = 5200, VIDEO_MAX_MS = 25000;
  const KB = ['kb-in', 'kb-out', 'kb-left', 'kb-right', 'kb-up', 'kb-down'];
  let i = 0, elapsed = 0, dur = PHOTO_MS, last = 0, playing = true, visible = false, hovering = false;
  let layer = null, video = null, destroyed = false, io = null;

  const stage = el('div', { class: 'ms-stage', onclick: () => onOpen(i) });
  const fill = el('div', { class: 'ms-fill' });
  const chapter = el('div', { class: 'ms-chapter' });
  const count = el('div', { class: 'ms-count' });
  const playBtn = el('button', { type: 'button', class: 'ms-btn', 'aria-label': 'Pause slideshow', onclick: () => setPlaying(!playing) }, '❚❚');
  const thumbs = el('div', { class: 'ms-thumbs' }, items.map((m, k) => el('button', {
    type: 'button', class: 'ms-thumb', 'aria-label': `Show memory ${k + 1}`, onclick: () => go(k),
  }, m.type === 'video' ? [lazyVideo(m.src), el('span', { class: 'ms-thumb-play' }, '▶')] : el('img', { src: thumb(m.src, 200), alt: '', loading: 'lazy' }))));

  root.replaceChildren(
    el('div', { class: 'ms-frame' },
      stage,
      el('div', { class: 'ms-shade' }),
      el('button', { type: 'button', class: 'ms-arrow prev', 'aria-label': 'Previous', onclick: (e) => { e.stopPropagation(); go(i - 1); } }, '‹'),
      el('button', { type: 'button', class: 'ms-arrow next', 'aria-label': 'Next', onclick: (e) => { e.stopPropagation(); go(i + 1); } }, '›'),
      el('div', { class: 'ms-info' },
        el('div', {}, chapter, count),
        el('div', { class: 'row', style: 'gap:8px' },
          playBtn,
          onFull ? el('button', { type: 'button', class: 'ms-btn wide', onclick: onFull }, '⛶ Full screen') : null)),
      el('div', { class: 'ms-bar' }, fill)),
    thumbs);

  function go(n) {
    i = (n + items.length) % items.length;
    elapsed = 0;
    const m = items[i];
    if (video) { video.pause(); video = null; }

    let media;
    if (m.type === 'video') {
      media = el('video', { class: 'ms-media', src: m.src, muted: true, playsinline: true, preload: 'auto' });
      media.muted = true;
      dur = VIDEO_MAX_MS;
      media.addEventListener('loadedmetadata', () => { if (isFinite(media.duration)) dur = Math.min(media.duration * 1000, VIDEO_MAX_MS); });
      media.addEventListener('ended', () => { if (video === media) go(i + 1); });
      media.addEventListener('error', () => { if (video === media) dur = 1500; });
      video = media;
      if (playing && visible) media.play().catch(() => {});
    } else {
      dur = PHOTO_MS;
      media = el('img', { class: `ms-media ${KB[i % KB.length]}`, src: m.src, alt: m.chapter || '', style: `animation-duration:${PHOTO_MS + 1800}ms` });
    }
    const next = el('div', { class: 'ms-layer' }, el('div', { class: 'ms-blur', style: `background-image:url("${m.type === 'video' ? '' : m.src}")` }), media);
    stage.append(next);
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.add('on')));
    const old = layer;
    layer = next;
    if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), 1300); }

    chapter.textContent = m.chapter || 'Memories';
    count.textContent = `${i + 1} / ${items.length}`;
    thumbs.querySelectorAll('.ms-thumb').forEach((t, k) => t.classList.toggle('active', k === i));
    const t = thumbs.children[i];
    if (t) thumbs.scrollTo({ left: t.offsetLeft - thumbs.clientWidth / 2 + t.clientWidth / 2, behavior: 'smooth' });
    const nxt = items[(i + 1) % items.length];
    if (nxt.type !== 'video') new Image().src = nxt.src;
    paint();
  }

  const running = () => playing && visible && !hovering && !document.hidden;

  function setPlaying(p) {
    playing = p;
    playBtn.textContent = p ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', p ? 'Pause slideshow' : 'Play slideshow');
    sync();
  }

  // Keep pan-and-zoom and video in step with whether we're running.
  function sync() {
    root.classList.toggle('ms-paused', !running());
    if (video) running() ? video.play().catch(() => {}) : video.pause();
  }

  function loop(t) {
    if (destroyed) return;
    const dt = last ? t - last : 0;
    last = t;
    if (running() && items.length > 1) {
      if (video && isFinite(video.duration) && video.duration) elapsed = video.currentTime * 1000;
      else elapsed += dt;
      if (elapsed >= dur) go(i + 1);
      paint();
    }
    requestAnimationFrame(loop);
  }
  function paint() { fill.style.width = `${Math.min(100, (elapsed / dur) * 100)}%`; }

  // Only play while on screen; pause on hover (desktop).
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.35 });
    io.observe(root);
  } else visible = true;
  root.addEventListener('mouseenter', () => { hovering = true; sync(); });
  root.addEventListener('mouseleave', () => { hovering = false; sync(); });
  document.addEventListener('visibilitychange', sync);

  let x0 = null;
  stage.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 45) { go(i + (dx < 0 ? 1 : -1)); e.preventDefault(); }
  });

  go(0);
  requestAnimationFrame(loop);
  function destroy() {
    destroyed = true;
    if (video) video.pause();
    if (io) io.disconnect();
    document.removeEventListener('visibilitychange', sync);
  }
  return { go, destroy, pause: () => setPlaying(false), play: () => setPlaying(true), get index() { return i; } };
}
