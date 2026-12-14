// Stories: Instagram-style circles near the top of the book.
// One story per chapter (an event, a trip…) and one per named person.
// Each story is a short hand-picked set (about 10 photos/videos spread across
// the chapter, at most 2 videos), not every upload.
// Tap right/left to move, hold to pause, swipe down (or Back) to close.
const Stories = (() => {
  const MAX_ITEMS = 10, MAX_VIDEOS = 2, PHOTO_MS = 5000, VIDEO_MAX_MS = 15000;
  const SEEN_KEY = 'memorybook-stories-seen';
  let stories = [], container = null;
  let root, bars, mediaBox, headName, headSub, headAvatar;
  let si = 0, ii = 0, elapsed = 0, dur = PHOTO_MS, last = 0, raf = 0, paused = false, media = null;
  let holdTimer = 0, held = false;

  // ---------- Choosing what goes in a story ----------
  function spread(list, n) {
    if (list.length <= n) return list.slice();
    const out = new Set();
    for (let k = 0; k < n; k++) out.add(list[Math.round((k * (list.length - 1)) / (n - 1))]);
    return [...out];
  }
  function curate(items) {
    const vids = spread(items.filter((m) => m.type === 'video'), MAX_VIDEOS);
    const pics = spread(items.filter((m) => m.type !== 'video'), MAX_ITEMS - vids.length);
    const keep = new Set([...vids, ...pics]);
    return items.filter((m) => keep.has(m)); // keep the original order
  }

  function build(data) {
    const out = [];
    const bride = firstName(data.settings.brideName) || 'You';
    const named = data.memories.filter((m) => m.chapter);
    for (const g of groupByChapter(named)) {
      if (g.items.length < 2) continue;
      const items = curate(g.items.map((m) => ({ src: `/uploads/${m.file}`, type: m.type })));
      const cover = items.find((m) => m.type !== 'video') || items[0];
      out.push({ id: `c:${g.chapter}`, title: g.chapter, sub: `${g.items.length} memories`, cover: cover.src, coverIsVideo: cover.type === 'video', items });
    }
    for (const p of data.people || []) {
      if (p.photos.length < 2) continue;
      out.push({
        id: `p:${p.id}`, title: p.name, sub: p.relation ? `${bride} & ${p.name} · ${p.relation}` : `${bride} & ${p.name}`,
        cover: `/uploads/${p.cover}`, person: true,
        items: curate(p.photos.map((f) => ({ src: `/uploads/${f}`, type: 'image' }))),
      });
    }
    return out;
  }

  // ---------- Seen / unseen rings ----------
  const sig = (s) => `${s.id}|${s.items.length}`; // new photos light the ring up again
  const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); } };
  function markSeen(s) {
    const set = seenSet();
    set.add(sig(s));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...set].slice(-300))); } catch {}
  }

  function render(box, data) {
    container = box;
    stories = build(data);
    box.classList.toggle('hidden', !stories.length);
    paintRings();
  }
  function paintRings() {
    if (!container) return;
    const seen = seenSet();
    container.replaceChildren(...stories.map((s, k) => el('button', {
      type: 'button', class: `story${seen.has(sig(s)) ? ' seen' : ''}`, onclick: () => open(k), 'aria-label': `Story: ${s.title}`,
    },
    el('span', { class: 'story-ring' },
      s.coverIsVideo ? lazyVideo(s.cover, { class: 'story-img' }) : el('span', { class: 'story-img', style: `background-image:url("${thumb(s.cover, 200)}")` })),
    el('span', { class: 'story-label' }, s.title))));
  }

  // ---------- Player ----------
  function open(k, startAt = 0) {
    if (!root) buildPlayer();
    si = k;
    if (root.classList.contains('hidden')) pushOverlay(hide);
    showStory(startAt);
    document.body.classList.add('no-scroll');
    root.classList.remove('hidden');
    requestAnimationFrame(() => root.classList.add('open'));
    last = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function buildPlayer() {
    bars = el('div', { class: 'sv-bars' });
    mediaBox = el('div', { class: 'sv-media' });
    headAvatar = el('span', { class: 'sv-avatar' });
    headName = el('div', { class: 'sv-name' });
    headSub = el('div', { class: 'sv-sub' });
    const zone = (dir) => el('div', { class: `sv-zone ${dir}` });
    root = el('div', { class: 'story-viewer hidden', role: 'dialog', 'aria-label': 'Story' },
      el('button', { type: 'button', class: 'sv-side prev', 'aria-label': 'Previous story', onclick: () => jumpStory(-1) }, '‹'),
      el('div', { class: 'sv-frame' },
        mediaBox,
        el('div', { class: 'sv-top' }, bars,
          el('div', { class: 'sv-head' }, headAvatar, el('div', { class: 'sv-titles' }, headName, headSub),
            el('button', { type: 'button', class: 'sv-close', 'aria-label': 'Close', onclick: () => close() }, '×'))),
        el('div', { class: 'sv-zones' }, zone('left'), zone('right'))),
      el('button', { type: 'button', class: 'sv-side next', 'aria-label': 'Next story', onclick: () => jumpStory(1) }, '›'));
    document.body.append(root);

    // Tap left/right to move; press and hold anywhere to pause.
    root.querySelectorAll('.sv-zone').forEach((z) => {
      z.addEventListener('pointerdown', () => { held = false; holdTimer = setTimeout(() => { held = true; setPaused(true); }, 200); });
      z.addEventListener('pointerup', () => {
        clearTimeout(holdTimer);
        if (held) { held = false; setPaused(false); return; }
        z.classList.contains('left') ? prevItem() : nextItem();
      });
      z.addEventListener('pointerleave', () => { clearTimeout(holdTimer); if (held) { held = false; setPaused(false); } });
    });
    // Swipe down to close, sideways to change story.
    let x0 = 0, y0 = 0;
    root.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close();
      else if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) jumpStory(dx < 0 ? 1 : -1);
    });
    document.addEventListener('keydown', (e) => {
      if (!root || root.classList.contains('hidden')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') nextItem();
      else if (e.key === 'ArrowLeft') prevItem();
      else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
    });
  }

  function showStory(startAt) {
    const s = stories[si];
    headName.textContent = s.title;
    headSub.textContent = s.sub || '';
    headAvatar.style.backgroundImage = s.coverIsVideo ? '' : `url("${s.cover}")`;
    bars.replaceChildren(...s.items.map(() => el('span', { class: 'sv-bar' }, el('i'))));
    root.querySelector('.sv-frame').classList.remove('switch'); void root.offsetWidth;
    root.querySelector('.sv-frame').classList.add('switch');
    root.querySelector('.sv-side.prev').classList.toggle('hidden', si === 0);
    root.querySelector('.sv-side.next').classList.toggle('hidden', si === stories.length - 1);
    showItem(startAt);
  }

  function showItem(n) {
    const s = stories[si];
    ii = n;
    elapsed = 0;
    stopMedia();
    const m = s.items[ii];
    let node;
    if (m.type === 'video') {
      node = el('video', { class: 'sv-video', src: m.src, playsinline: true, preload: 'auto' });
      dur = VIDEO_MAX_MS;
      node.addEventListener('loadedmetadata', () => { if (isFinite(node.duration)) dur = Math.min(node.duration * 1000, VIDEO_MAX_MS); });
      node.addEventListener('ended', () => { if (media === node) nextItem(); });
      node.addEventListener('error', () => { if (media === node) dur = 1200; });
      media = node;
      if (window.bookMusic) window.bookMusic.duck(true);
      if (!paused) node.play().catch(() => { node.muted = true; node.play().catch(() => {}); });
      node = [el('div', { class: 'sv-blur dark' }), node];
    } else {
      dur = PHOTO_MS;
      node = [el('div', { class: 'sv-blur', style: `background-image:url("${m.src}")` }),
        el('img', { class: 'sv-img', src: m.src, alt: '', style: `animation-duration:${PHOTO_MS + 1500}ms` })];
    }
    mediaBox.replaceChildren(...[node].flat());
    bars.querySelectorAll('.sv-bar').forEach((b, k) => { b.firstChild.style.width = k < ii ? '100%' : '0%'; });
    const nxt = s.items[ii + 1] || (stories[si + 1] && stories[si + 1].items[0]);
    if (nxt && nxt.type !== 'video') new Image().src = nxt.src;
  }

  function stopMedia() {
    if (media) { media.pause(); media = null; if (window.bookMusic) window.bookMusic.duck(false); }
  }

  function nextItem() {
    if (ii < stories[si].items.length - 1) showItem(ii + 1);
    else { markSeen(stories[si]); si < stories.length - 1 ? (si++, showStory(0)) : close(); }
  }
  function prevItem() {
    if (ii > 0) showItem(ii - 1);
    else if (si > 0) { si--; showStory(0); }
    else showItem(0);
  }
  function jumpStory(d) {
    const k = si + d;
    if (k < 0 || k >= stories.length) return d > 0 ? close() : null;
    if (d > 0) markSeen(stories[si]);
    si = k;
    showStory(0);
  }

  function setPaused(p) {
    paused = p;
    root.classList.toggle('paused', p);
    if (media) p ? media.pause() : media.play().catch(() => {});
  }

  function loop(t) {
    if (!root || root.classList.contains('hidden')) return;
    const dt = last ? t - last : 0;
    last = t;
    if (!paused) {
      if (media && isFinite(media.duration) && media.duration) elapsed = media.currentTime * 1000;
      else elapsed += dt;
      const bar = bars.children[ii];
      if (bar) bar.firstChild.style.width = `${Math.min(100, (elapsed / dur) * 100)}%`;
      if (elapsed >= dur) nextItem();
    }
    raf = requestAnimationFrame(loop);
  }

  function close() {
    if (root && !root.classList.contains('hidden')) closeOverlay(hide);
  }
  function hide() {
    stopMedia();
    setPaused(false);
    cancelAnimationFrame(raf);
    root.classList.remove('open');
    setTimeout(() => { root.classList.add('hidden'); mediaBox.replaceChildren(); }, 250);
    if (!document.querySelector('.studio.open, .sheet-wrap:not(.hidden)')) document.body.classList.remove('no-scroll');
    paintRings();
  }

  return { render, open };
})();
