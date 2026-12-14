// The book: envelope intro, sections, stories, people, lightbox and music.
// Guests leave wishes (wish.js) and the editor edits in place (studio.js) on this same page.
const music = $('bg-music');
let bookData = null;
let memShow = null, resumeShow = false;

// ---------- Lightbox (photos and videos, swipe through all) ----------
// items: [{ src, type?, caption?, box?: [x, y, w, h] }] — box highlights a face.
let gallery = [], index = 0, lightbox = null;

function openLightbox(items, i) {
  gallery = items;
  index = i;
  if (!lightbox) {
    lightbox = el('div', { class: 'lightbox hidden', onclick: (e) => e.target === lightbox && closeLightbox() },
      el('button', { class: 'back-btn', type: 'button', onclick: () => closeLightbox() }, '← Back'),
      el('div', { class: 'lb-count' }),
      el('a', { class: 'lb-dl hidden', href: '#', download: '', title: 'Download full quality' }, '⬇ Download'),
      el('button', { class: 'prev', 'aria-label': 'Previous', onclick: () => step(-1) }, '‹'),
      el('div', { class: 'media' }),
      el('div', { class: 'cap' }),
      el('button', { class: 'next', 'aria-label': 'Next', onclick: () => step(1) }, '›'));
    document.body.append(lightbox);
    let x0 = null; // swipe on phones
    lightbox.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
    lightbox.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      x0 = null;
    });
  }
  // The phone's Back button/gesture closes the viewer instead of leaving the book.
  if (lightbox.classList.contains('hidden')) pushOverlay(hideLightbox);
  lightbox.classList.remove('hidden');
  document.body.classList.add('no-scroll');
  show();
}
function show() {
  const item = gallery[index];
  let media;
  if (item.type === 'video') {
    media = el('video', { src: item.src, controls: true, autoplay: true, playsinline: true, onplay: () => duckMusic(true), onpause: () => duckMusic(false), onended: () => duckMusic(false) });
  } else {
    media = el('div', { class: 'lb-frame' }, el('img', { src: item.src, alt: item.caption || '' }),
      item.box ? el('span', { class: 'face-box', style: `left:${item.box[0] * 100}%;top:${item.box[1] * 100}%;width:${item.box[2] * 100}%;height:${item.box[3] * 100}%` }) : null);
  }
  lightbox.querySelector('.media').replaceChildren(media);
  lightbox.querySelector('.cap').textContent = item.caption || '';
  const dl = lightbox.querySelector('.lb-dl');
  dl.classList.toggle('hidden', !item.download);
  if (item.download) dl.href = item.download;
  const many = gallery.length > 1;
  lightbox.querySelector('.lb-count').textContent = many ? `${index + 1} / ${gallery.length}` : '';
  lightbox.querySelector('.prev').classList.toggle('hidden', !many);
  lightbox.querySelector('.next').classList.toggle('hidden', !many);
  const nxt = gallery[(index + 1) % gallery.length];
  if (nxt && nxt.type !== 'video') new Image().src = nxt.src;
}
function step(d) { index = (index + d + gallery.length) % gallery.length; show(); }
function closeLightbox() { closeOverlay(hideLightbox); }
function hideLightbox() {
  lightbox.querySelector('.media').replaceChildren();
  duckMusic(false);
  lightbox.classList.add('hidden');
  if (resumeShow && memShow) { resumeShow = false; memShow.play(); }
  if (!document.querySelector('.studio.open, .sheet-wrap:not(.hidden), .gallery:not(.hidden)')) document.body.classList.remove('no-scroll');
}
document.addEventListener('keydown', (e) => {
  if (!lightbox || lightbox.classList.contains('hidden')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});

// ---------- Music ----------
let musicWanted = false;
function fadeTo(target, ms = 600) {
  const from = music.volume, t0 = performance.now();
  cancelAnimationFrame(fadeTo.raf);
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    music.volume = from + (target - from) * k;
    if (k < 1) fadeTo.raf = requestAnimationFrame(tick);
  };
  fadeTo.raf = requestAnimationFrame(tick);
}
function playMusic() {
  if (!music.src) return;
  musicWanted = true;
  music.volume = 0;
  music.play().then(() => fadeTo(0.6, 1500)).catch(() => {});
  updateMusicBtn();
}
function toggleMusic() {
  if (!music.src) return;
  if (music.paused) playMusic();
  else { musicWanted = false; music.pause(); updateMusicBtn(); }
}
// Quieten the music while a video or voice note plays.
function duckMusic(on) { if (musicWanted && !music.paused) fadeTo(on ? 0.06 : 0.6, 400); }
function updateMusicBtn() {
  const b = $('dock-music');
  b.classList.toggle('playing', !music.paused);
  b.title = music.paused ? 'Play music' : 'Pause music';
}
music.addEventListener('play', updateMusicBtn);
music.addEventListener('pause', updateMusicBtn);
window.bookMusic = { play: playMusic, toggle: toggleMusic, duck: duckMusic, el: music, get wanted() { return musicWanted; } };

// ---------- Scroll-in animations ----------
const revealer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealer.unobserve(e.target); }
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }) : null;
function watchReveals(root = document) {
  root.querySelectorAll('.reveal:not(.in)').forEach((n) => (revealer ? revealer.observe(n) : n.classList.add('in')));
}

// ---------- Render (safe to call again after every edit) ----------
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function render(data) {
  const { settings: s, wishes, memories } = data;
  const bride = firstName(s.brideName) || 'You';
  document.title = `A memory book for ${bride}`;
  $('b-title').textContent = bride; // the book is just for her
  $('b-date').textContent = formatDate(s.weddingDate);
  $('b-sub').textContent = wishes.length
    ? `${plural(wishes.length, 'person', 'people')} came together to make this for you. 💛`
    : 'Made with love by your family and friends. 💛';
  Hero.render(data);
  $('cd-card').classList.toggle('hidden', !s.weddingDate);
  document.querySelectorAll('.quote-band').forEach((q) => {
    const words = Quotes.ofDay(s, Number(q.dataset.q)).split(' ');
    const line = el('p', {}, ...words.flatMap((w, i) => [el('span', { class: 'qw', style: `--i:${i}` }, w), i < words.length - 1 ? ' ' : '']));
    q.replaceChildren(el('span', { class: 'q-mark', 'aria-hidden': 'true' }, '❝'), line, el('span', { class: 'q-orn', 'aria-hidden': 'true' }, '✦'));
  });

  $('b-letter').textContent = s.letter || '';
  $('b-sign').textContent = s.letterFrom ? `— ${s.letterFrom}` : '';
  $('sec-letter').classList.toggle('hidden', !s.letter && !document.body.classList.contains('editing'));
  $('b-story').textContent = s.story || '';
  $('sec-story').classList.toggle('hidden', !s.story);

  $('b-wish-count').textContent = wishes.length
    ? 'Blessings, memories and love, from near and far'
    : 'Be the first to leave a wish.';
  $('b-wishes').replaceChildren(...wishes.map((w, n) => {
    const photos = w.photos.map((p) => ({ src: `/uploads/${p}`, caption: `From ${w.name}` }));
    return el('article', { class: 'wish reveal', id: `wish-${w.id}`, style: `--d:${(n % 3) * 80}ms` },
      photos.length ? el('div', { class: `wish-photos${photos.length === 1 ? ' single' : ''}` },
        photos.map((p, i) => el('img', { src: thumb(p.src, 900), alt: '', loading: 'lazy', onclick: () => openLightbox(photos, i) }))) : null,
      w.message ? el('div', { class: 'text' }, w.message) : null,
      w.voice ? [el('div', { class: 'voice-label' }, '🎙️ Voice note'), el('audio', {
        controls: true, preload: 'none', src: `/uploads/${w.voice}`,
        onplay: () => duckMusic(true), onpause: () => duckMusic(false), onended: () => duckMusic(false),
      })] : null,
      el('div', { class: 'from' }, w.name),
      w.relation ? el('div', { class: 'rel' }, w.relation) : null);
  }));

  if (memShow) { memShow.destroy(); memShow = null; }
  document.querySelectorAll('.bride-first').forEach((n) => (n.textContent = firstName(s.brideName) || 'her'));
  if (memories.length) {
    const v = memories.filter((m) => m.type === 'video').length, p = memories.length - v;
    $('b-mem-sub').textContent = [p && plural(p, 'photo'), v && plural(v, 'video')].filter(Boolean).join(' · ');
    const all = memories.map((m) => ({ src: `/uploads/${m.file}`, type: m.type, caption: m.chapter, chapter: m.chapter }));
    $('mem-show').classList.remove('hidden');
    memShow = createMemShow($('mem-show'), all, {
      onOpen: (k) => { memShow.pause(); resumeShow = true; openLightbox(all, k); },
      onFull: () => { memShow.pause(); resumeShow = true; openLightbox(all, memShow.index); },
    });
    $('mem-all').textContent = `🖼️ Open the shared album · ${plural(memories.length, 'photo & video', 'photos & videos')}`;
  } else {
    $('b-mem-sub').textContent = 'No photos yet. Be the first to add one!';
    $('mem-show').replaceChildren();
    $('mem-show').classList.add('hidden');
    $('mem-all').textContent = '🖼️ Open the shared album';
  }
  if (typeof Album !== 'undefined') Album.refresh();

  renderPeople(data.people || [], s);
  Stories.render($('stories'), data);

  if (s.music) {
    if (!music.src.endsWith(s.music)) music.src = `/uploads/${s.music}`;
    $('dock-music').classList.remove('hidden');
  } else {
    if (music.src) { music.pause(); music.removeAttribute('src'); }
    $('dock-music').classList.add('hidden');
  }
  watchReveals();
}


// Re-fetch and re-draw after an edit (studio) or a new wish.
let refreshTimer = 0;
function refreshBook() {
  clearTimeout(refreshTimer);
  return new Promise((resolve) => {
    refreshTimer = setTimeout(async () => {
      try { bookData = await api('/api/book'); render(bookData); } catch {}
      resolve();
    }, 250);
  });
}

// ---------- People ("You & Meet") ----------
let personShow = null, activePerson = null;
function renderPeople(people, s) {
  const bride = firstName(s.brideName) || 'You';
  const editing = document.body.classList.contains('editing');
  $('sec-people').classList.toggle('hidden', !people.length && !editing);
  $('b-people').replaceChildren(...people.map((p) => el('button', {
    type: 'button', class: `person${p.id === activePerson ? ' active' : ''}`, 'data-id': p.id, onclick: () => openPerson(p, bride),
  },
  el('span', { class: 'avatar', style: `background-image:url("/uploads/${p.cover}")` }),
  el('span', { class: 'p-name' }, p.name),
  el('span', { class: 'p-rel' }, p.relation || plural(p.photos.length, 'photo')))));
  if (!people.length && editing) $('b-people').replaceChildren(el('p', { class: 'muted small' }, 'Open the studio → People to find and name the faces in your photos.'));
  // Keep an open person in sync after edits, or close it if they're gone.
  const open = people.find((p) => p.id === activePerson);
  if (activePerson && !open) closePerson();
  else if (open) { activePerson = null; openPerson(open, bride, false); }
}

function closePerson() {
  if (personShow) { personShow.destroy(); personShow = null; }
  activePerson = null;
  $('b-person').classList.add('hidden');
  document.querySelectorAll('#b-people .person').forEach((b) => b.classList.remove('active'));
}

function openPerson(p, bride, scroll = true) {
  if (activePerson === p.id) return closePerson(); // tap again to close
  closePerson();
  activePerson = p.id;
  document.querySelectorAll('#b-people .person').forEach((b) => b.classList.toggle('active', b.dataset.id === p.id));
  const title = `${bride} & ${p.name}`;
  const items = p.photos.map((f) => ({ src: `/uploads/${f}`, type: 'image', chapter: title, caption: title }));
  const showBox = el('div', { class: 'mem-show' });
  const panel = $('b-person');
  panel.replaceChildren(
    el('div', { class: 'person-head' },
      el('span', { class: 'avatar big', style: `background-image:url("/uploads/${p.cover}")` }),
      el('div', {},
        el('h3', {}, title),
        el('div', { class: 'muted' }, [p.relation, `${plural(p.photos.length, 'photo')} together`].filter(Boolean).join(' · '))),
      el('button', { type: 'button', class: 'btn ghost small', style: 'margin-left:auto', onclick: closePerson }, '← Back')),
    showBox,
    el('div', { class: 'album' }, items.map((m, i) => el('figure', { onclick: () => openLightbox(items, i) },
      el('img', { src: thumb(m.src), alt: '', loading: 'lazy' })))));
  panel.classList.remove('hidden');
  personShow = createMemShow(showBox, items, { onOpen: (k) => openLightbox(items, k) });
  if (scroll) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Opening envelope ----------
function setupEnvelope(s) {
  const bride = firstName(s.brideName);
  $('env-name').textContent = bride || 'You';
  $('env-seal').textContent = (bride[0] || '♥').toUpperCase();
  $('env-for').textContent = bride ? `For ${bride}, with love` : 'A little something for you';
  if (!envFx) envFx = Magic.fireflies($('env-fx'), { count: 34, hearts: 0.25, glow: '214, 160, 70', core: '190, 130, 50' });
}
let envFx = null, magicOn = false;

// Page-wide touches, started once the book is shown.
function startMagic() {
  if (magicOn) return;
  magicOn = true;
  const dust = $('page-dust');
  dust.classList.remove('hidden');
  Magic.fireflies(dust, { count: 22, alpha: 0.7, hearts: 0.2, glow: '214, 160, 70', core: '200, 140, 60' });
  Magic.sparkles($('book'));
  Magic.risingHearts($('book-end'));
}

function showBook() {
  $('book').classList.remove('hidden');
  $('dock').classList.remove('hidden');
  document.body.classList.remove('locked-scroll');
  // The hero arrives one line after another.
  document.querySelectorAll('.book-hero .reveal').forEach((n, i) => n.style.setProperty('--d', `${250 + i * 140}ms`));
  document.body.classList.add('hero-enter');
  watchReveals();
  startMagic();
}

// The opening plays once per visit: a reload in the same tab skips it,
// opening the link again (a new tab, or from WhatsApp) plays it again.
function openedThisVisit() {
  try { return sessionStorage.getItem('mb_opened') === '1'; } catch { return false; }
}

function openEnvelope() {
  const screen = $('envelope-screen');
  if (!screen || screen.classList.contains('opening')) return;
  screen.classList.add('opening');
  try { sessionStorage.setItem('mb_opened', '1'); } catch { /* private mode */ }
  playMusic();
  petals();
  const s = bookData ? bookData.settings : {};
  const people = bookData ? new Set(bookData.wishes.map((w) => (w.name || '').trim().toLowerCase()).filter(Boolean)).size : 0;
  // The card rises, then the room dims for a candlelit message, then the
  // book opens in a bloom of light.
  setTimeout(() => {
    Magic.intro({ bride: firstName(s.brideName) || 'you', people }, () => {
      if (envFx) { envFx.stop(); envFx = null; }
      screen.remove();
      showBook();
      window.scrollTo(0, 0);
      if (location.hash === '#slideshow') startReel();
    });
  }, 2100);
}

function skipEnvelope() {
  const screen = $('envelope-screen');
  if (screen) screen.remove();
  if (envFx) { envFx.stop(); envFx = null; }
  showBook();
}

function petals(count = 28) {
  const layer = el('div', { class: 'petals', 'aria-hidden': 'true' });
  for (let i = 0; i < count; i++) {
    layer.append(el('span', {
      style: `left:${Math.random() * 100}%; --dur:${4 + Math.random() * 4}s; --delay:${Math.random() * 1.5}s; --drift:${(Math.random() - 0.5) * 200}px; --rot:${Math.random() * 360}deg; --s:${0.6 + Math.random() * 0.8}`,
    }));
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 10000);
}

function startReel() {
  if (!bookData) return;
  Reel.open(bookData, window.bookMusic);
}

$('envelope').addEventListener('click', openEnvelope);
$('play-reel').addEventListener('click', startReel);
$('dock-reel').addEventListener('click', startReel);
$('dock-music').addEventListener('click', toggleMusic);
$('cd-card').addEventListener('click', () => bookData && CountdownCard.open(bookData.settings));
$('countdown').addEventListener('click', () => bookData && bookData.settings.weddingDate && CountdownCard.open(bookData.settings));
$('dock-top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
document.querySelectorAll('[data-studio]').forEach((b) => b.addEventListener('click', () => openStudio(b.dataset.studio)));

// ---------- Shared album (album.js), opened from the Memories section ----------
$('mem-all').addEventListener('click', () => Album.open());
$('mem-add').addEventListener('click', () => openStudio('album'));

// ---------- Start ----------
document.body.classList.add('locked-scroll');
Promise.all([api('/api/book'), api('/api/admin/me').then((r) => !!r.editor, () => false)])
  .then(([data, isEditor]) => {
    bookData = data;
    setupEnvelope(data.settings);
    if (isEditor) enableEditing(false);
    render(data);
    const hash = location.hash;
    // Everyone gets the envelope once per visit (the owner too); links straight
    // to "Leave a wish", the Studio or the album skip it.
    const [hashName, hashEvent] = hash.split('=');
    if (hash === '#wish' || hash === '#studio' || hashName === '#album' || hashName === '#upload') {
      skipEnvelope();
      const event = (() => { try { return decodeURIComponent(hashEvent || '').trim(); } catch { return ''; } })();
      if (hashName === '#album' || hashName === '#upload') {
        history.replaceState(null, '', location.pathname);
        Album.open({ album: event });
        if (hashName === '#upload') Album.add();
      }
      if (hash === '#wish') openWish();
      if (hash === '#studio') openStudio();
      if (hash === '#slideshow') startReel();
    } else if (openedThisVisit()) {
      // Reloading the page: the envelope and the intro already played in this
      // visit, so go straight to the book.
      skipEnvelope();
    } else {
      $('envelope-screen').classList.add('ready');
    }
  })
  .catch(() => {
    $('env-hint').textContent = "Couldn't load the book. Please refresh the page.";
  });
